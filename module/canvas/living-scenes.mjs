/**
 * **LIVING SCENES ON THE BOARD** (the immersion plan's Phase 6). `rules/living-scenes.mjs` is the law.
 *
 * A source is the scene's own set (`flags.azeroth-rpg.living`) or one viewed Region's **Living scene**
 * behavior. **`sync` is the one door**: it reads what the scene holds, starts what is new and stops what
 * is gone, so a create, a delete, a hidden Region, a level and a setting need no code of their own.
 *
 * Every client draws its own. Nothing is written and nothing is sent.
 *
 * Verified on disk at 14.367:
 * - `foundry.canvas.animation.ParticleGenerator` drifts the pieces. Its ambient `count` is multiplied by the
 *   share of the ground in view, so the count is set here instead (`LivingGenerator`). `stop({hard: true})` frees every sprite it made.
 * - `canvas.primary` sorts by elevation, then `sortLayer`: tiles 500, tokens 700, weather 1000. What sits on
 *   the ground is drawn under the tokens and what flies over them; names and bars are in `canvas.interface`,
 *   above both.
 * - The canvas's own ticker hands over the whole time a hidden tab was away in one step, so the pieces run
 *   on a ticker of their own that never steps more than a tenth of a second, and is not run while paused.
 * - `canvas.rendered` does not destroy a child added to it when the scene is torn down: ours are taken out by hand.
 */

import { stillMotion } from "../animation/availability.mjs";
import { viewedSceneIsDark } from "../effects/daylight.mjs";
import { LIVING_SETTING } from "../settings.mjs";
import {
  LIVING_BEHAVIOR, LIVING_FLAG, LIVING_SETS, allocate, blinkOf, canStartle, cellsIn, drawnAt, driftOf, flyAt, growthOf,
  isFree, livingArt, livingCaps, livingOf, newAnimal, perchesOf, poseAt, pushFrom, rejoin, scaredBy, scatter, scatterSquares, seatOrder, stepAnimal,
  swarmOf, tooSmall, wanted, windAt
} from "../rules/living-scenes.mjs";

const NS = "azeroth-rpg";
const ART = `systems/${NS}/assets/art/ambient/`;

const { ParticleGenerator } = foundry.canvas.animation;
const { PrimaryCanvasContainer } = foundry.canvas.primary;
const { SpriteMesh } = foundry.canvas.containers;

/** Where each thing lies among core's layers of `canvas.primary`. */
const GROUND = 650;
const AIR = 800;
/** How much of the view's own width is filled on each side of it, so nothing is seen to start. */
const PADDING = 0.2;
/** How far a bird's shadow darkens the ground. */
const SHADOW = 0.22;

const BLEND = { normal: PIXI.BLEND_MODES.NORMAL, add: PIXI.BLEND_MODES.ADD };

/** What is drawn now, by key: `scene`, or the behavior's id. */
const sources = new Map();
let caps = livingCaps("full");
let ticker = null;
let clock = 0;
let wind = { x: 0, y: 0 };
let tokens = [];
/** The viewed Regions that suppress weather, and the ground of each as last read. */
let suppressed = [];
let suppressedGround = [];
let untilTokens = 0;
let untilShares = 0;
let pending = null;

/* -------------------------------------------- */
/*  What everything reads                       */
/* -------------------------------------------- */

const animalsDrawn = () => [...sources.values()].reduce((n, s) => n + s.flock.size, 0);
/** Everything on the board now: the pieces and the animals of every source. */
const held = () => [...sources.values()].reduce((n, s) => n + (s.generator?.particles.length ?? 0) + s.flock.size, 0);

/** The board in view, padded, in scene pixels. The renderer's own size is what core's generator measures by. */
function viewRect() {
  const { width, height } = canvas.app.renderer;
  const from = canvas.primary.toLocal({ x: 0, y: 0 }), to = canvas.primary.toLocal({ x: width, y: height });
  const w = to.x - from.x, h = to.y - from.y;
  return new PIXI.Rectangle(from.x - (w * PADDING), from.y - (h * PADDING), w * (1 + (2 * PADDING)), h * (1 + (2 * PADDING)));
}

/**
 * The tokens THIS user can see, in squares. A token the GM hid, one out of sight and a false perception this
 * user is not shown are all left out, so nothing on the board gives them away. `z` is its height.
 */
const readTokens = unit => canvas.tokens.placeables.filter(t => t.visible && !t.document.hidden)
  .map(t => ({ x: t.center.x / unit, y: t.center.y / unit, z: heightOf(t.document.elevation), r: Math.max(t.w, t.h) / 2 / unit }));

/** An elevation as squares of this scene's grid. */
const heightOf = elevation => elevation / (canvas.grid.distance || 1);

/** Whether this user sees a place. With no token vision in force everything is seen. */
const canSee = (x, y) => canvas.visibility.visible === false || canvas.visibility.testVisibility({ x, y }, { tolerance: 0 });

/** Whether a glow at a place is in an unbroken line of one of this user's tokens, lit or not. */
const inLineOfSight = (x, y) => canvas.visibility.visible === false
  || canvas.effects.visionSources.some(s => s.active && !s.isBlinded && s.los?.contains(x, y));

/* -------------------------------------------- */
/*  The pictures                                */
/* -------------------------------------------- */

/**
 * The system's own copies, by set: core unloads a texture it has not seen used for a quarter of an hour, and
 * a leaf that comes back after that would be drawn from nothing.
 */
const art = new Map();

function openArt(set) {
  let entry = art.get(set);
  if (!entry) {
    entry = { users: 0, textures: [] };
    entry.ready = Promise.all(livingArt(set).map(async file => {
      const image = new Image();
      // A host such as The Forge serves a system's files from another origin. Without CORS the image is
      // tainted, WebGL refuses it in the middle of a frame, and the whole board stops on its grey ground.
      image.crossOrigin = "anonymous";
      image.src = foundry.utils.getRoute(ART + file);
      await image.decode();
      return image;
    })).then(images => {
      if (!entry.users) return false;
      if (images.some(isTainted)) {
        console.warn(`${NS} | the pictures for "${set}" came from another origin without leave to draw them; the living scene is not shown.`);
        return false;
      }
      entry.textures = images.map(image => new PIXI.Texture(new PIXI.BaseTexture(image, { mipmap: PIXI.MIPMAP_MODES.ON })));
      return true;
    }).catch(error => { console.warn(`${NS} | the pictures for "${set}" did not load.`, error); return false; });
    art.set(set, entry);
  }
  entry.users++;
  return entry;
}

/** Whether the browser would refuse an image to WebGL: reading one pixel of a tainted image throws. */
function isTainted(image) {
  try {
    const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0, 1, 1);
    context.getImageData(0, 0, 1, 1);
    return false;
  } catch {
    return true;
  }
}

function closeArt(set) {
  const entry = art.get(set);
  if (!entry || --entry.users > 0) return;
  for (const texture of entry.textures) texture.destroy(true);
  art.delete(set);
}

/* -------------------------------------------- */
/*  One source                                  */
/* -------------------------------------------- */

/** Core's generator, holding what the allocator gives it and never taking the screen past its cap. */
class LivingGenerator extends ParticleGenerator {
  source = null;

  /** @override */
  _calculateGeneratorProperties() {
    super._calculateGeneratorProperties();
    const room = this.particles.length + Math.max(0, caps.pieces - held());
    this.adjustedMaxParticles = Math.min(this.adjustedMaxParticles, this.source?.allotted ?? 0, room);
  }
}

class LivingSource {
  constructor(key, { set, density, region }) {
    const unit = canvas.grid.size, { sceneRect } = canvas.dimensions;
    const bounds = region ? region.bounds : sceneRect;
    Object.assign(this, { key, set, density, region, unit, spec: LIVING_SETS[set], allotted: 0, asked: 0, stopped: false });
    this.bounds = new PIXI.Rectangle(bounds.x, bounds.y, bounds.width, bounds.height);
    /** Its ground in squares, and that ground's own corner on the board. */
    this.ground = { width: bounds.width / unit, height: bounds.height / unit };
    this.corner = { x: bounds.x / unit, y: bounds.y / unit };
    this.seed = `${canvas.scene.id}.${key}`;
    this.cells = new Map();
    const bottom = region?.elevation.bottom;
    this.elevation = Number.isFinite(bottom) ? bottom : canvas.level.elevation.base;
    /** Every animal met since the scene opened, and those with a sprite now. */
    this.known = new Map();
    this.flock = new Map();
    this.fresh = true;
    this.art = openArt(set);
  }

  /** The tokens, each with how far above or below this source's own height it is. */
  get near() {
    if (this.read !== tokens) {
      this.read = tokens;
      const own = heightOf(this.elevation);
      this.risen = tokens.map(t => ({ ...t, up: Math.abs(t.z - own) }));
    }
    return this.risen;
  }

  /** The ground is a new shape: animals whose own place is gone or elsewhere go, and the rest stay as they are. */
  reground() {
    this.cells = new Map();
    this.measured = null;
    for (const [key, { beast }] of this.known) {
      const [column, row] = key.split(".").map(Number);
      const home = this.#cell({ column, row }).find(p => p.key === key);
      if (home && home.x === beast.home.x && home.y === beast.home.y) { beast.home = home; continue; }
      const drawn = this.flock.get(key);
      drawn?.sprite.destroy();
      drawn?.shadow.destroy();
      this.flock.delete(key);
      this.known.delete(key);
    }
  }

  /** Whether a place in scene pixels is this source's own ground. */
  inside(x, y) {
    if (!this.bounds.contains(x, y)) return false;
    if (this.region) return this.region.polygonTree.testPoint({ x, y });
    return !suppressed.some(region => region.polygonTree.testPoint({ x, y }));
  }

  async start() {
    const ready = await this.art.ready;
    if (this.stopped) return;
    // Let go, so the next `sync` asks for the pictures again.
    if (!ready) return stopOne(this.key);
    this.textures = this.art.textures;
    const layer = sortLayer => {
      const container = new PrimaryCanvasContainer();
      Object.assign(container, { elevation: this.elevation, sortLayer });
      return canvas.primary.addChild(container);
    };
    this.low = layer(GROUND);
    this.high = layer(AIR);
    if (this.spec.kind === "piece") this.generator = this.#generator();
    shareOut();
    this.generator?.start();
    // Core lays out the first batch without its own update; a paused game would show it bare.
    for (const p of this.generator?.particles ?? []) this.#dress(p, 0);
    this.fresh = false;
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    this.generator?.stop({ hard: true });
    this.flock.clear();
    for (const container of [this.low, this.high, this.glow]) {
      if (!container || container.destroyed) continue;
      container.removeFromParent();
      container.destroy({ children: true, texture: false, baseTexture: false });
    }
    closeArt(this.set);
  }

  /* -------------------------------------------- */

  /**
   * How many it would show of its ground in view, before the cap.
   * @param {PIXI.Rectangle} view
   */
  ask(view) {
    const box = this.bounds.intersects(view) ? this.bounds.clone().fit(view) : null;
    if (!box || tooSmall(this.set, this.unit * canvas.stage.scale.x)) {
      this.places = [];
      return this.asked = 0;
    }
    const rect = { x: (box.x / this.unit) - this.corner.x, y: (box.y / this.unit) - this.corner.y, width: box.width / this.unit, height: box.height / this.unit };
    const cells = () => cellsIn(rect, this.ground).flatMap(cell => this.#cell(cell));
    if (this.spec.kind === "animal") {
      this.places = cells().filter(p => box.contains(p.x * this.unit, p.y * this.unit) || this.flock.has(p.key));
      return this.asked = this.places.length;
    }
    if (this.spec.swarm) this.places = cells();
    if (this.spec.dark && !viewedSceneIsDark()) return this.asked = 0;
    return this.asked = wanted({ set: this.set, density: this.density, squares: rect.width * rect.height * this.#share(box), swarms: this.places?.length ?? 0 });
  }

  /** What one cell holds, in the board's own squares, worked out once. */
  #cell(cell) {
    const name = `${cell.column}.${cell.row}`;
    if (!this.cells.has(name)) {
      const { x: ox, y: oy } = this.corner;
      const shape = {
        seed: this.seed, set: this.set, density: this.density, cell, ground: this.ground, always: this.region !== null,
        inside: (x, y) => this.inside((x + ox) * this.unit, (y + oy) * this.unit)
      };
      const move = p => ({ ...p, x: p.x + ox, y: p.y + oy });
      const swarm = this.spec.swarm ? swarmOf(shape) : null;
      this.cells.set(name, this.spec.swarm ? (swarm ? [move(swarm)] : [])
        : perchesOf(shape).map(perch => ({ ...move(perch), spots: perch.spots.map(move) })));
    }
    return this.cells.get(name);
  }

  /** How much of a box is this source's ground, off a grid of points and kept while the view stands still. */
  #share({ x, y, width, height }) {
    if (!this.region && !suppressed.length) return 1;
    const name = [x, y, width, height].map(Math.round).join();
    if (this.measured?.name !== name) {
      const steps = 12;
      let hits = 0;
      for (let i = 0; i < steps * steps; i++) {
        if (this.inside(x + (((i % steps) + 0.5) * width / steps), y + ((Math.floor(i / steps) + 0.5) * height / steps))) hits++;
      }
      this.measured = { name, share: Math.max(hits, 1) / (steps * steps) };
    }
    return this.measured.share;
  }

  /** Take what the allocator gave. */
  take(allotted, view) {
    this.allotted = allotted;
    if (this.spec.kind === "animal") return this.#seat(view);
    if (!this.generator) return;
    // An odd shape refuses most of the places it is offered, so it is offered more.
    this.generator.spawnRate = Math.max(20, allotted) / (this.measured?.share ?? 1);
    const pieces = this.generator.particles;
    const leaving = pieces.filter(p => p.elapsedTime >= p.lifetime - p.fadeOutDuration).length;
    let over = pieces.length - leaving - allotted;
    for (const p of pieces) {
      if (over <= 0) break;
      const out = p.lifetime - p.fadeOutDuration;
      if (p.elapsedTime >= out) continue;
      p.elapsedTime = out;
      over--;
    }
  }

  /* -------------------------------------------- */
  /*  Pieces                                      */
  /* -------------------------------------------- */

  #generator() {
    const { spec, unit, textures } = this;
    const width = textures[0].width;
    const squares = range => range.map(n => (n * unit) / width);
    if (spec.layer === "glow") {
      // Above the darkness and the fog, so a firefly shows on ground no lamp lights. `inLineOfSight` stands in for the fog.
      this.glow = new PIXI.Container();
      this.glow.eventMode = "none";
      canvas.rendered.addChildAt(this.glow, canvas.rendered.getChildIndex(canvas.interface));
    }
    const generator = new LivingGenerator({
      mode: "ambient", ticker, container: this.glow ?? (spec.layer === "ground" ? this.low : this.high),
      bounds: this.bounds, textures, blend: BLEND[spec.blend], count: 1e9, initial: 1, spawnRate: 20,
      viewPadding: PADDING, clip: { enabled: false }, constraintMode: spec.swarm ? "none" : "kill",
      positionTest: spec.swarm ? null : (x, y) => this.inside(x, y),
      lifetime: spec.life.map(s => s * 1000), fade: { in: spec.fade, out: spec.fade },
      alpha: spec.alpha, scale: squares(spec.size), rotation: { speed: [-spec.spin, spec.spin], initial: 0, spread: spec.spread },
      velocity: spec.swarm ? { x: 0, y: 0 } : { fn: (p, dt, out) => this.#drift(p, out) },
      onSpawn: p => this.#spawned(p),
      onUpdate: p => this.#dress(p, ticker.deltaMS / 1000)
    });
    generator.source = this;
    return generator;
  }

  /** What the generator's own particle carries of ours. Its velocity is asked for before `onSpawn`. */
  #own(p) {
    return p.living ??= { phase: Math.random() * 2 * Math.PI, next: 0, here: true, shown: 1, spot: null };
  }

  #spawned(p) {
    Object.assign(this.#own(p), { next: 0, shown: null, spot: this.spec.swarm ? this.places[Math.floor(Math.random() * this.places.length)] : null });
  }

  #drift(p, out) {
    const { spec, unit, bounds } = this;
    driftOf(spec, { age: p.elapsedTime / 1000, phase: this.#own(p).phase }, wind, out);
    if (spec.shy && tokens.length) {
      const push = pushFrom((p.x + bounds.x) / unit, (p.y + bounds.y) / unit, this.near);
      out.x += push.x;
      out.y += push.y;
    }
    out.x *= unit;
    out.y *= unit;
  }

  /** Everything about a piece that core's generator does not do: its edges, its light, its size and its wings. */
  #dress(p, dt) {
    const { spec, unit, bounds, textures } = this;
    const own = this.#own(p), age = p.elapsedTime / 1000;
    if (spec.swarm) {
      if (!own.spot) return void (p.alpha = 0);
      const at = flyAt(age, own.phase);
      p.position.set(((own.spot.x + at.x) * unit) - bounds.x, ((own.spot.y + at.y) * unit) - bounds.y);
      p.rotation = at.facing;
      const first = own.phase > Math.PI ? 1 : 0;
      p.texture = textures[poseAt([first, first + 2], age, spec.flip)];
    }
    own.next -= dt;
    if (own.next <= 0) {
      own.next = 0.12 + (Math.random() * 0.06);
      const x = p.x + bounds.x, y = p.y + bounds.y;
      // Half a second ahead, so it has faded by the time it is off its ground.
      own.here = spec.swarm || this.inside(x + (p.movementSpeed.x / 2), y + (p.movementSpeed.y / 2));
      own.seen = own.here && (spec.layer !== "glow" || inLineOfSight(x, y));
    }
    own.shown = own.shown === null ? Number(own.seen) : Math.min(1, Math.max(0, own.shown + (own.seen ? dt * 2.5 : -dt * 2.5)));
    p.alpha *= own.shown * (spec.blink ? blinkOf(age, own.phase) : 1);
    p.scale.set(p._baseScale * growthOf(spec, p.time));
    // Off its ground and out of sight: its place goes to another.
    if (!own.here && own.shown === 0) p.elapsedTime = p.lifetime;
  }

  /* -------------------------------------------- */
  /*  Animals                                     */
  /* -------------------------------------------- */

  #seat(view) {
    if (!this.low) return;
    const middle = { x: (view.x + (view.width / 2)) / this.unit, y: (view.y + (view.height / 2)) / this.unit };
    const { near } = this, far = reach();
    const seated = seatOrder(this.places ?? [], { held: p => this.flock.has(p.key), free: p => isFree(p.x, p.y, near, far), middle }).slice(0, this.allotted);
    const names = new Set(seated.map(p => p.key));
    for (const [key, row] of this.flock) row.kept = names.has(key);
    for (const perch of seated) {
      if (this.flock.has(perch.key) || animalsDrawn() >= caps.animals || held() >= caps.pieces) continue;
      this.#enter(perch);
    }
  }

  #enter(perch) {
    const known = this.known.get(perch.key);
    const beast = known?.beast ?? newAnimal(perch, { random: Math.random, free: isFree(perch.x, perch.y, this.near, reach()) });
    if (known) rejoin(beast, clock - known.left, { random: Math.random });
    const sprite = new SpriteMesh(this.textures[0]), shadow = new SpriteMesh(this.textures[0]);
    for (const mesh of [shadow, sprite]) mesh.anchor.set(0.5, 0.5);
    shadow.tint = 0x000000;
    shadow.visible = false;
    this.low.addChild(shadow, sprite);
    const row = { beast, sprite, shadow, kept: true, shown: this.fresh ? 1 : 0, sight: null, next: 0 };
    this.flock.set(perch.key, row);
    this.known.set(perch.key, { beast, left: clock });
    this.#place(row, 0);
  }

  step(dt, startle) {
    const { near } = this, far = reach();
    const world = { random: Math.random, free: (x, y) => isFree(x, y, near, far) };
    for (const [key, row] of this.flock) {
      const { beast } = row;
      if (startle && canStartle(beast)) {
        const from = scaredBy(beast, near, far);
        if (from) scatter(beast, this.spec, from, { random: Math.random, open: (a, b) => this.#open(a, b) });
      }
      stepAnimal(beast, this.spec, dt, world);
      // One in flight is let go once it is out of sight.
      const flying = beast.mode === "go" || beast.mode === "back";
      row.shown = Math.min(1, Math.max(0, row.shown + (row.kept || flying ? dt * 2 : -dt * 2)));
      this.#place(row, dt);
      if (row.kept || (row.shown > 0 && beast.alpha > 0)) continue;
      row.sprite.destroy();
      row.shadow.destroy();
      this.flock.delete(key);
      this.known.get(key).left = clock;
    }
  }

  /** Whether a run between two places, in squares, meets no wall. */
  #open(from, to) {
    const at = p => ({ x: p.x * this.unit, y: p.y * this.unit });
    return !CONFIG.Canvas.polygonBackends.move.testCollision(at(from), at(to), { type: "move", mode: "any", level: canvas.level });
  }

  #place(row, dt) {
    const { beast, sprite, shadow } = row;
    const x = beast.x * this.unit, y = beast.y * this.unit;
    row.next -= dt;
    if (row.next <= 0) {
      row.next = 0.2;
      row.seen = canSee(x, y);
    }
    row.sight = row.sight === null ? Number(row.seen) : Math.min(1, Math.max(0, row.sight + (row.seen ? dt * 4 : -dt * 4)));
    const drawn = drawnAt(beast, this.spec);
    const layer = drawn.shadow ? this.high : this.low;
    if (sprite.parent !== layer) layer.addChild(sprite);
    const scale = (drawn.size * this.unit) / this.textures[0].width;
    const alpha = beast.alpha * row.shown * row.sight;
    for (const mesh of [sprite, shadow]) {
      mesh.texture = this.textures[beast.pose];
      mesh.rotation = beast.facing;
      mesh.scale.set(scale);
    }
    sprite.position.set(x, y);
    sprite.alpha = alpha;
    shadow.visible = drawn.shadow !== null;
    if (!drawn.shadow) return;
    shadow.position.set(x + (drawn.shadow.x * this.unit), y + (drawn.shadow.y * this.unit));
    shadow.alpha = alpha * SHADOW;
  }
}

/** How near a token may come, in squares, on this scene's grid. */
const reach = () => scatterSquares(canvas.scene.grid);

/* -------------------------------------------- */
/*  The one beat                                */
/* -------------------------------------------- */

/** Share the screen's cap between every source, by what each has in view. */
function shareOut() {
  const view = viewRect();
  const areas = canvas.scene.regions.filter(r => r.behaviors.some(b => b.type === "suppressWeather" && b.viewed));
  // A Region that was moved or reshaped has a new ground of its own (14.367, `RegionDocument#polygonTree`).
  const ground = areas.map(r => r.polygonTree);
  if (ground.length !== suppressedGround.length || ground.some((g, i) => g !== suppressedGround[i])) {
    suppressed = areas;
    suppressedGround = ground;
    for (const source of sources.values()) if (!source.region) source.reground();
  }
  const live = [...sources.values()].filter(s => s.low);
  const shares = allocate(live.map(s => ({ key: s.key, animal: s.spec.kind === "animal", want: s.ask(view) })), caps);
  for (const source of live) source.take(shares.get(source.key), view);
}

function step() {
  const dt = ticker.deltaMS / 1000;
  clock += dt;
  wind = windAt(clock);
  const look = (untilTokens -= dt) <= 0;
  if (look) {
    untilTokens = 0.1;
    tokens = readTokens(canvas.grid.size);
  }
  if ((untilShares -= dt) <= 0) {
    untilShares = 0.25;
    shareOut();
  }
  for (const source of sources.values()) if (source.flock.size) source.step(dt, look);
}

/** The board's own frame. Everything holds still while the game is paused or the tab is hidden. */
function beat() {
  if (!canvas.ready || game.paused || document.hidden) return;
  ticker.update(performance.now());
}

/* -------------------------------------------- */
/*  Starting and stopping                       */
/* -------------------------------------------- */

/** What this client should be drawing, by key. */
function wantedSources() {
  const out = new Map();
  if (!canvas.ready || !caps.pieces || stillMotion()) return out;
  const whole = livingOf(canvas.scene.flags[NS]?.[LIVING_FLAG]);
  if (whole) out.set("scene", { ...whole, region: null });
  for (const region of canvas.scene.regions) {
    for (const behavior of region.behaviors) {
      const own = behavior.type === LIVING_BEHAVIOR && behavior.viewed ? livingOf(behavior.system) : null;
      if (own) out.set(behavior.id, { ...own, region });
    }
  }
  return out;
}

function stopOne(key) {
  const source = sources.get(key);
  sources.delete(key);
  source?.stop();
}

function sync() {
  pending = null;
  caps = livingCaps(game.settings.get(NS, LIVING_SETTING));
  const want = wantedSources();
  for (const [key, source] of sources) {
    const next = want.get(key);
    if (!next || next.set !== source.set || next.density !== source.density) stopOne(key);
  }
  if (!want.size) return stopBeat();
  if (!ticker) {
    ticker = new PIXI.Ticker();
    ticker.autoStart = false;
    ticker.minFPS = 10;
    ticker.add(step, null, PIXI.UPDATE_PRIORITY.HIGH);
    canvas.app.ticker.add(beat);
    tokens = readTokens(canvas.grid.size);
  }
  for (const [key, row] of want) {
    if (sources.has(key)) continue;
    const source = new LivingSource(key, row);
    sources.set(key, source);
    source.start().catch(error => {
      console.warn(`${NS} | the living scene "${row.set}" did not start.`, error);
      if (sources.get(key) === source) stopOne(key);
    });
  }
}

function stopBeat() {
  if (!ticker) return;
  canvas.app.ticker.remove(beat);
  ticker.destroy();
  ticker = null;
  tokens = [];
  suppressed = [];
  suppressedGround = [];
  untilTokens = untilShares = 0;
}

/** Ask for one `sync` once the hooks and events of this moment are done. */
export function queueLiving() {
  pending ??= setTimeout(sync, 0);
}

/** Draw one source again from nothing: its Region has a new shape or height. */
export function redrawLiving(behaviorId) {
  stopOne(behaviorId);
  queueLiving();
}

function stopAll() {
  clearTimeout(pending);
  pending = null;
  for (const key of [...sources.keys()]) stopOne(key);
  stopBeat();
}

/** Let `seconds` of the board's own time go by at once, a tenth at a step: a test's minute. */
export function passLivingTime(seconds, every = 0.1) {
  if (!ticker) return;
  for (let t = 0; t < seconds; t += every) ticker.update(ticker.lastTime + (every * 1000));
  ticker.lastTime = performance.now();
}

/** What is on the board now, for a test and for a GM's console. */
export function livingReport() {
  return {
    held: held(), cap: caps.pieces, animals: animalsDrawn(), textures: [...art.values()].reduce((n, a) => n + a.textures.length, 0), running: ticker !== null,
    sources: [...sources.values()].map(s => ({
      key: s.key, set: s.set, density: s.density, drawn: s.low !== undefined, asked: s.asked, allotted: s.allotted,
      held: (s.generator?.particles.length ?? 0) + s.flock.size,
      shown: (s.generator?.particles ?? []).filter(p => p.alpha > 0.02).map(p => ({ x: p.x + s.bounds.x, y: p.y + s.bounds.y })),
      animals: [...s.flock].map(([key, { beast, sprite }]) => ({
        key, mode: beast.mode, x: beast.x * s.unit, y: beast.y * s.unit, home: { x: beast.home.x * s.unit, y: beast.home.y * s.unit }, alpha: sprite.alpha
      }))
    }))
  };
}

export function registerLivingScenes() {
  Hooks.on("canvasReady", queueLiving);
  Hooks.on("canvasTearDown", stopAll);
  // The player's setting changed: every source starts again under its new cap.
  Hooks.on("azerothLivingScenes", () => { stopAll(); queueLiving(); });
  Hooks.on("updateScene", (scene, changes) => { if (scene === canvas.scene && LIVING_FLAG in (changes.flags?.[NS] ?? {})) queueLiving(); });
  globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.addEventListener("change", queueLiving);
}
