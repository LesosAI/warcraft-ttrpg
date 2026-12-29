/**
 * **WHAT LIVES AND DRIFTS ON A SCENE** (the immersion plan's Phase 6). Pure: no Foundry import.
 *
 * Nineteen sets in three families. An animal is four painted poses flipped through: 0 at rest, 1 at rest
 * again (a peck, a nibble, a turned head), 2 and 3 on the move. A piece is one of four stills that drifts,
 * and a fly is a piece that keeps to one spot.
 *
 * **Every length is in squares and every time in seconds**, so a set looks the same whatever a square
 * measures in pixels. `canvas/living-scenes.mjs` turns both into the board's own numbers and draws.
 *
 * Where an animal sits is worked out from a name and a place (`perchesOf`), so every screen puts the
 * same crow on the same roof. When it pecks, and which way it flies, is each screen's own.
 */

/** The scene flag, `{set, density}`, and the Region behavior's type. */
export const LIVING_FLAG = "living";
export const LIVING_BEHAVIOR = "livingScene";

/** The most one screen draws, and how many of those may be animals, by the player's own setting. */
export const LIVING_CAPS = Object.freeze({
  full: Object.freeze({ pieces: 150, animals: 12 }),
  reduced: Object.freeze({ pieces: 50, animals: 4 }),
  off: Object.freeze({ pieces: 0, animals: 0 })
});
export const livingCaps = level => LIVING_CAPS[level] ?? LIVING_CAPS.full;

/** How thick a density is laid, and how many animals keep together. */
export const LIVING_DENSITY = Object.freeze({ light: 0.5, medium: 1, heavy: 2 });
const GROUP = Object.freeze({ light: [1, 2], medium: [2, 3], heavy: [4, 5] });
/** How much of open ground has a group: this share of its cells. */
const SETTLED = Object.freeze({ light: 0.45, medium: 0.7, heavy: 0.9 });

/** A token this near scatters what sits, in feet, and in squares on a map that is not measured in feet. */
export const SCATTER_FEET = 15;
export const SCATTER_SQUARES = 3;

/** The ground is divided into cells this wide, each with its own group or none. */
export const CELL = 6;

/** Nothing is drawn smaller than this many screen pixels. */
export const LEAST_PIXELS = 3;

const animal = (family, row) => Object.freeze({ family, kind: "animal", flies: false, ...row });
const bird = row => animal("critters", { flies: true, move: 3.9, gather: 6.5, flip: 0.11, range: 13, wander: 0, ...row });
const piece = (family, row) => Object.freeze({
  family, kind: "piece", layer: "air", blend: "normal", flip: 0, wind: 0, rise: 0, sway: 0, period: 4, spin: 0,
  spread: Math.PI, grow: Object.freeze([1, 1]), fade: 0.2, most: Infinity, dark: false, blink: false, shy: false, swarm: false, ...row
});
const leaf = row => piece("wild", {
  size: [0.28, 0.44], per: 9, life: [7, 12], alpha: [0.75, 0.95], wind: 1, sway: 0.4, period: 3.4, spin: 45, ...row
});

/**
 * The sets, in the order the menus list them.
 *
 * An animal: `size` its square picture, `move` and `gather` its speed and how fast it gets there, `walk` its
 * pace when nothing scares it, `flip` how long each moving pose shows, `range` how far it goes before it is
 * out of sight, `wander` how far it strolls. A piece: `per` how many to a hundred squares at medium density,
 * `most` the most of it ever, `wind` its share of the wind, `rise` its drift up the map, `dark` after dusk
 * alone, `shy` away from tokens, `swarm` round one spot.
 */
export const LIVING_SETS = Object.freeze({
  crow: bird({ art: "crow", size: 0.62 }),
  gull: bird({ art: "gull", size: 0.66 }),
  parrot: bird({ art: "parrot", size: 0.6 }),
  rat: animal("critters", { art: "rat", size: 0.6, move: 3.4, gather: 12, walk: 1.3, flip: 0.08, range: 6, wander: 1.8 }),
  rabbit: animal("critters", { art: "rabbit", size: 0.62, move: 4.2, gather: 12, walk: 0.9, flip: 0.13, range: 8, wander: 1.6 }),
  frog: animal("critters", { art: "frog", size: 0.58, move: 2.4, gather: 9, walk: 0.8, flip: 0.2, range: 4, wander: 1.2 }),

  leafAutumn: leaf({ art: "leaf-autumn" }),
  leafJungle: leaf({ art: "leaf-jungle" }),
  leafViolet: leaf({ art: "leaf-violet" }),
  pollen: piece("wild", { art: "pollen", size: [0.13, 0.24], per: 18, life: [6, 11], alpha: [0.7, 1], wind: 0.35, sway: 0.15, period: 5, spin: 12 }),
  ember: piece("wild", {
    art: "ember", layer: "glow", size: [0.15, 0.3], per: 14, life: [3, 6], alpha: [0.8, 1], wind: 0.6, rise: 0.55, sway: 0.25, period: 2.2, spin: 60, grow: [1, 0.35]
  }),
  snow: piece("wild", { art: "snow", size: [0.16, 0.32], per: 30, life: [5, 9], alpha: [0.75, 1], wind: 0.8, rise: -0.45, sway: 0.18, period: 4, spin: 20, grow: [1.15, 0.6] }),
  mist: piece("wild", { art: "mist", layer: "ground", size: [5, 9], per: 2.4, most: 8, life: [16, 26], alpha: [0.5, 0.75], wind: 0.35, spread: 0.2, fade: 0.35, grow: [0.9, 1.15] }),
  firefly: piece("wild", { art: "firefly", layer: "glow", blend: "add", size: [0.26, 0.42], per: 14, life: [6, 11], alpha: [0.8, 1], wind: 0.05, sway: 0.42, period: 5, dark: true, blink: true }),

  spore: piece("corrupted", { art: "spore", layer: "glow", size: [0.2, 0.36], per: 14, life: [7, 12], alpha: [0.7, 0.95], wind: 0.2, rise: 0.22, sway: 0.16, period: 5, spin: 14, grow: [0.75, 1.1] }),
  emberFel: piece("corrupted", {
    art: "ember-fel", layer: "glow", size: [0.18, 0.34], per: 12, life: [3, 6], alpha: [0.8, 1], wind: 0.5, rise: 0.5, sway: 0.25, period: 2.2, spin: 50, grow: [1, 0.35]
  }),
  moteVoid: piece("corrupted", { art: "mote-void", layer: "glow", size: [0.28, 0.46], per: 9, life: [6, 11], alpha: [0.75, 1], wind: 0.1, rise: 0.2, sway: 0.2, period: 5, spin: 35, grow: [0.7, 1.1] }),
  wisp: piece("corrupted", { art: "wisp", layer: "glow", size: [0.6, 0.85], per: 2.5, most: 14, life: [9, 15], alpha: [0.7, 0.95], wind: 0.1, rise: 0.12, sway: 0.35, period: 6, spread: 0.2, shy: true }),
  fly: piece("corrupted", { art: "fly", size: [0.13, 0.19], per: 7, life: [5, 10], alpha: [0.85, 0.95], flip: 0.05, spread: 0, fade: 0.1, swarm: true })
});

/** The pictures of a set, under the ambient folder. */
export const livingArt = set => {
  const art = LIVING_SETS[set]?.art;
  if (!art) return [];
  return art === "mist" ? ["mist.webp"] : [0, 1, 2, 3].map(i => `${art}-${i}.webp`);
};

/** A stored record as one that can be used, or null for a scene with none. */
export function livingOf(stored) {
  const set = stored?.set;
  if (typeof set !== "string" || !Object.hasOwn(LIVING_SETS, set)) return null;
  return { set, density: Object.hasOwn(LIVING_DENSITY, stored.density ?? "") ? stored.density : "medium" };
}

/* -------------------------------------------- */
/*  Chance                                      */
/* -------------------------------------------- */

/** A run of numbers from 0 up to 1 that is the same wherever the same words are given (FNV-1a, mulberry32). */
export function seededRandom(...words) {
  let h = 2166136261;
  for (const ch of words.join("|")) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return () => {
    h = (h + 0x6D2B79F5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (random, low, high) => low + (random() * (high - low));

/* -------------------------------------------- */
/*  How many                                    */
/* -------------------------------------------- */

/** How many pieces a set asks for over `squares` of its ground in view. A small Region still shows three. */
export function wanted({ set, density, squares = 0, swarms = 0 }) {
  const spec = LIVING_SETS[set];
  if (spec?.kind !== "piece") return 0;
  const thick = LIVING_DENSITY[density] ?? 1;
  if (spec.swarm) return Math.round(spec.per * thick * swarms);
  if (!(squares > 0)) return 0;
  return Math.min(spec.most, Math.max(3, Math.round((spec.per * thick * squares) / 100)));
}

/** Split `cap` between what each asks for: one each while there is room, and the rest in proportion. */
function share(rows, cap) {
  const asked = rows.filter(row => row.want > 0);
  const sum = asked.reduce((n, row) => n + row.want, 0);
  if (sum <= cap) return new Map(asked.map(row => [row.key, row.want]));
  const served = asked.slice(0, cap);
  const left = cap - served.length;
  const over = served.reduce((n, row) => n + row.want - 1, 0);
  const due = served.map(row => ({ key: row.key, due: over ? ((row.want - 1) * left) / over : 0 }));
  const out = new Map(due.map(row => [row.key, 1 + Math.floor(row.due)]));
  let spare = cap - [...out.values()].reduce((n, v) => n + v, 0);
  for (const row of due.sort((a, b) => (b.due % 1) - (a.due % 1))) {
    if (spare-- <= 0) break;
    out.set(row.key, out.get(row.key) + 1);
  }
  return out;
}

/**
 * **HOW MANY EACH SOURCE MAY SHOW**, the scene's own set and every Region's together. The animals are served
 * first, and the pieces share what is left of the screen's cap.
 *
 * @param {{key: string, animal: boolean, want: number}[]} sources
 * @param {{pieces: number, animals: number}} caps
 * @returns {Map<string, number>}
 */
export function allocate(sources, caps) {
  const animals = share(sources.filter(s => s.animal), Math.min(caps.animals, caps.pieces));
  const used = [...animals.values()].reduce((n, v) => n + v, 0);
  const pieces = share(sources.filter(s => !s.animal), caps.pieces - used);
  return new Map(sources.map(s => [s.key, animals.get(s.key) ?? pieces.get(s.key) ?? 0]));
}

/** The largest a set is drawn, in squares, is too small to be worth drawing at this zoom. */
export function tooSmall(set, squarePixels) {
  const size = LIVING_SETS[set]?.size;
  return !((Array.isArray(size) ? size[1] : size) * squarePixels >= LEAST_PIXELS);
}

/* -------------------------------------------- */
/*  Where they keep to                          */
/* -------------------------------------------- */

/** How near a token must come, in squares, on a scene's own grid. */
export function scatterSquares({ units, distance } = {}) {
  const feet = /^\s*(ft|feet|foot|')/i.test(String(units ?? ""));
  return feet && Number(distance) > 0 ? SCATTER_FEET / Number(distance) : SCATTER_SQUARES;
}

/** The cells a rectangle touches, as columns and rows counted from the ground's own corner. */
export function cellsIn({ x, y, width, height }, ground) {
  const last = (from, span, all) => Math.min(Math.ceil(all / CELL), Math.ceil((from + span) / CELL)) - 1;
  const out = [];
  for (let row = Math.max(0, Math.floor(y / CELL)); row <= last(y, height, ground.height); row++) {
    for (let column = Math.max(0, Math.floor(x / CELL)); column <= last(x, width, ground.width); column++) out.push({ column, row });
  }
  return out;
}

/** One cell's box, cut to the ground. */
const boxOf = ({ column, row }, ground) => {
  const x = column * CELL, y = row * CELL;
  return { x, y, width: Math.min(CELL, ground.width - x), height: Math.min(CELL, ground.height - y) };
};

/** A place in a box that `inside` allows, near `at` where one is given, or null after a fair number of tries. */
function placeIn(box, random, inside, at = null, spread = 0) {
  for (let tries = 0; tries < 24; tries++) {
    const angle = random() * 2 * Math.PI, far = Math.sqrt(random()) * spread;
    const x = at ? at.x + (Math.cos(angle) * far) : box.x + (random() * box.width);
    const y = at ? at.y + (Math.sin(angle) * far) : box.y + (random() * box.height);
    if (x < box.x || y < box.y || x > box.x + box.width || y > box.y + box.height) continue;
    if (inside(x, y)) return { x, y };
  }
  return null;
}

/**
 * **WHERE THE ANIMALS OF ONE CELL SIT**, the same on every screen: a group with a middle, or none. A drawn
 * Region's cells all have one (`always`).
 *
 * @returns {{key: string, x: number, y: number, facing: number, spots: {x: number, y: number}[]}[]}
 */
export function perchesOf({ seed, set, density, cell, ground, always = false, inside = () => true }) {
  const spec = LIVING_SETS[set];
  const random = seededRandom(seed, set, cell.column, cell.row);
  if (random() > (SETTLED[density] ?? SETTLED.medium) && !always) return [];
  const box = boxOf(cell, ground);
  const middle = placeIn(box, random, inside);
  if (!middle) return [];
  const [low, high] = GROUP[density] ?? GROUP.medium;
  const many = Math.round(between(random, low, high));
  const out = [];
  for (let i = 0; i < many; i++) {
    const at = i === 0 ? middle : placeIn(box, random, inside, middle, 2.2);
    const facing = random() * 2 * Math.PI;
    if (!at || out.some(p => Math.hypot(p.x - at.x, p.y - at.y) < 0.6)) continue;
    const spots = [{ ...at }];
    for (let s = 0; s < 2 && spec.wander > 0; s++) {
      const next = placeIn(box, random, inside, at, spec.wander);
      if (next) spots.push(next);
    }
    out.push({ key: `${cell.column}.${cell.row}.${i}`, ...at, facing, spots });
  }
  return out;
}

/** The spot the flies of one cell keep to, or null. A Region that fits in one cell has them at its middle. */
export function swarmOf({ seed, cell, ground, always = false, inside = () => true }) {
  const random = seededRandom(seed, "fly", cell.column, cell.row);
  if (random() > 0.45 && !always) return null;
  const middle = { x: ground.width / 2, y: ground.height / 2 };
  if (always && ground.width <= CELL && ground.height <= CELL && inside(middle.x, middle.y)) return middle;
  return placeIn(boxOf(cell, ground), random, inside);
}

/* -------------------------------------------- */
/*  How a piece moves                           */
/* -------------------------------------------- */

/** The one wind, in squares a second: it gusts, and turns slowly about the south-east. */
export function windAt(seconds) {
  const angle = 0.35 + (0.5 * Math.sin(seconds / 37)) + (0.2 * Math.sin(seconds / 11));
  const force = 0.6 + (0.22 * Math.sin(seconds / 9)) + (0.12 * Math.sin(seconds / 3.7));
  return { x: Math.cos(angle) * force, y: Math.sin(angle) * force };
}

/** How far and which way the tokens near a shy piece push it, in squares a second. */
export function pushFrom(x, y, tokens, reach = 4) {
  let px = 0, py = 0;
  for (const token of tokens) {
    const dx = x - token.x, dy = y - token.y;
    const away = Math.hypot(dx, dy) || 1e-3;
    const near = 1 - (gapTo(x, y, token) / reach);
    if (near <= 0) continue;
    px += (dx / away) * near * 1.6;
    py += (dy / away) * near * 1.6;
  }
  return { x: px, y: py };
}

/** A piece's velocity at this age, written into `out`, in squares a second. `phase` is its own, 0 to a full turn. */
export function driftOf(spec, { age, phase }, wind, out) {
  const turn = ((age * 2 * Math.PI) / spec.period) + phase;
  out.x = (wind.x * spec.wind) + (Math.cos(turn) * spec.sway);
  out.y = (wind.y * spec.wind) - spec.rise + (Math.sin((turn * 0.8) + phase) * spec.sway * 0.6);
  return out;
}

/** A piece's size against the size it was made at, over its life from 0 to 1. */
export const growthOf = (spec, life) => spec.grow[0] + ((spec.grow[1] - spec.grow[0]) * Math.min(1, Math.max(0, life)));

/** How brightly a firefly is lit: a slow swell and a longer dark, each on its own time. */
export function blinkOf(age, phase) {
  const wave = Math.sin(((age * 2 * Math.PI) / (2.4 + (phase / 4))) + phase);
  return wave <= 0 ? 0 : Math.pow(wave, 1.4);
}

/** Where a fly is round its spot and which way its head points (0 is up the map). */
export function flyAt(age, phase) {
  const way = phase > Math.PI ? 1 : -1;
  const at = t => {
    const turn = phase + (way * t * (2.6 + (phase / 5)));
    const far = 0.34 + (0.2 * Math.sin((t * 1.7) + (phase * 3))) + (0.07 * Math.sin((t * 6.1) + phase));
    return { x: Math.cos(turn) * far, y: Math.sin(turn * 1.15) * far };
  };
  const here = at(age), next = at(age + 0.03);
  return { ...here, facing: Math.atan2(next.y - here.y, next.x - here.x) + (Math.PI / 2) };
}

/** Which picture a run of `frames` shows after `seconds`, each held for `every`. */
export const poseAt = (frames, seconds, every) => frames[Math.floor(Math.max(0, seconds) / every) % frames.length];

/* -------------------------------------------- */
/*  How an animal behaves                       */
/* -------------------------------------------- */

const REST = Object.freeze([0.2, 2.4]);
/** A bird pecks and is up again; a rat or a rabbit keeps its second pose a little longer. */
const PECK = Object.freeze([0.12, 0.3]);
const NIBBLE = Object.freeze([0.4, 1.2]);
const MOVING = Object.freeze([2, 3]);
/** How long a scattered animal stays away: about a minute. */
export const AWAY = Object.freeze([45, 75]);

/** An animal settled on its perch. One whose perch is not `free` starts out of sight, and comes when it is. */
export function newAnimal(perch, { random, free = true }) {
  return {
    x: perch.x, y: perch.y, home: perch, facing: perch.facing, mode: free ? "sit" : "away",
    wait: free ? between(random, 0, 3) : between(random, 4, 12), pose: 0, speed: 0, heading: random() * 2 * Math.PI, gone: 0, lift: 0,
    alpha: free ? 1 : 0, clock: random() * 10
  };
}

/** How far a token's edge is from a place, in squares. `up` is how far above or below that place it is. */
const gapTo = (x, y, token) => Math.hypot(Math.max(0, Math.hypot(x - token.x, y - token.y) - token.r), token.up ?? 0);

/** Whether every token is farther than `reach` from a place. */
export const isFree = (x, y, tokens, reach) => tokens.every(t => gapTo(x, y, t) > reach);

/**
 * Perches in the order they get a place on the screen: those that hold one, then those no token is near, then
 * the nearest to the middle of the view. Each is judged once, before the sort.
 */
export const seatOrder = (perches, { held, free, middle }) => perches
  .map(p => ({ p, rank: (held(p) ? 0 : free(p) ? 1e6 : 2e6) + Math.hypot(p.x - middle.x, p.y - middle.y) }))
  .sort((a, b) => a.rank - b.rank)
  .map(row => row.p);

/** The nearest token within `reach`, or null. */
export function scaredBy(beast, tokens, reach) {
  let best = null, least = reach;
  for (const token of tokens) {
    const far = gapTo(beast.x, beast.y, token);
    if (far > least) continue;
    [best, least] = [token, far];
  }
  return best;
}

/** Send an animal off, away from what scared it. One on the ground looks for a way that is `open`. */
export function scatter(beast, spec, from, { random, open = () => true }) {
  const away = Math.atan2(beast.y - from.y, beast.x - from.x);
  let heading = away + between(random, -0.5, 0.5);
  if (!spec.flies) {
    const ways = [heading, away + 0.9, away - 0.9, away + 1.5, away - 1.5];
    const clear = ways.find(way => open(beast, { x: beast.x + (Math.cos(way) * spec.range * 0.6), y: beast.y + (Math.sin(way) * spec.range * 0.6) }));
    heading = clear ?? null;
  }
  // With no way out it slips from sight where it stands.
  Object.assign(beast, { mode: heading === null ? "hide" : "go", heading: heading ?? beast.facing, wait: beast.mode === "back" ? 0 : random() * 0.25, speed: 0, gone: 0 });
}

/** A value against the length it climbs over, 0 to 1. */
const ramp = (value, over) => Math.min(1, Math.max(0, value / over));

/**
 * One step of one animal, `dt` in seconds. **It sits and pecks, strolls between its own spots, leaves when
 * scared, stays away about a minute, and comes home once no token is near its perch.**
 *
 * @param {object} beast  `newAnimal`'s, changed in place
 * @param {object} spec   its row of `LIVING_SETS`
 * @param {number} dt
 * @param {{random: () => number, free: (x: number, y: number) => boolean}} world
 */
export function stepAnimal(beast, spec, dt, { random, free }) {
  beast.clock += dt;
  beast.wait -= dt;
  const waiting = beast.wait > 0;
  const go = pace => {
    beast.x += Math.cos(beast.heading) * pace * dt;
    beast.y += Math.sin(beast.heading) * pace * dt;
    beast.facing = beast.heading + (Math.PI / 2);
    beast.pose = poseAt(MOVING, beast.clock, spec.flip);
  };
  const toward = to => Math.atan2(to.y - beast.y, to.x - beast.x);
  const left = to => Math.hypot(to.x - beast.x, to.y - beast.y);
  const settle = at => Object.assign(beast, { x: at.x, y: at.y, mode: "sit", wait: between(random, 0.6, 2), pose: 0, speed: 0, lift: 0 });

  switch (beast.mode) {
    case "sit": {
      beast.alpha = Math.min(1, beast.alpha + (dt * 2));
      if (waiting) return;
      if (beast.pose === 0) {
        beast.pose = 1;
        beast.wait = between(random, ...(spec.flies ? PECK : NIBBLE));
        return;
      }
      beast.pose = 0;
      beast.wait = between(random, ...REST);
      const spots = beast.home.spots ?? [];
      if (spec.wander > 0 && spots.length > 1 && random() < 0.16) {
        const elsewhere = spots.filter(spot => left(spot) > 0.1);
        beast.to = elsewhere[Math.floor(random() * elsewhere.length)];
        beast.mode = "stroll";
      } else if (random() < 0.25) beast.facing += between(random, -0.6, 0.6);
      return;
    }
    case "stroll": {
      if (left(beast.to) <= spec.walk * dt) return void settle(beast.to);
      beast.heading = toward(beast.to);
      return go(spec.walk);
    }
    case "hide": {
      beast.alpha = Math.max(0, beast.alpha - (dt * 2));
      if (beast.alpha === 0) Object.assign(beast, { mode: "away", wait: between(random, ...AWAY) });
      return;
    }
    case "go": {
      if (waiting) return;
      beast.speed = Math.min(spec.move, beast.speed + (spec.gather * dt));
      beast.gone += beast.speed * dt;
      beast.lift = spec.flies ? Math.max(beast.lift, ramp(beast.gone, 2.2)) : 0;
      beast.alpha = Math.min(beast.alpha, 1 - ramp(beast.gone - (spec.range * 0.65), spec.range * 0.35));
      if (beast.gone >= spec.range) return void Object.assign(beast, { mode: "away", wait: between(random, ...AWAY), alpha: 0 });
      return go(beast.speed);
    }
    case "away": {
      if (waiting) return;
      if (!free(beast.home.x, beast.home.y)) return void (beast.wait = between(random, 3, 7));
      // Back the way it went, so a flock does not come home out of one point.
      const far = spec.flies ? spec.range * 0.8 : spec.range * 0.6;
      const way = beast.heading + between(random, -0.6, 0.6);
      Object.assign(beast, { mode: "back", x: beast.home.x + (Math.cos(way) * far), y: beast.home.y + (Math.sin(way) * far), alpha: 0, speed: spec.move * 0.7 });
      return;
    }
    case "back": {
      const far = left(beast.home);
      beast.alpha = Math.min(1, beast.alpha + (dt * 1.5));
      beast.lift = spec.flies ? ramp(far, 2.5) : 0;
      // It slows as it comes down.
      const pace = Math.min(beast.speed, Math.max(spec.move * 0.25, far * 1.6));
      if (far <= pace * dt) return void settle(beast.home);
      beast.heading = toward(beast.home);
      return go(pace);
    }
  }
}

/** An animal nobody drew for `gap` seconds, as it is found again: on its perch, or still away for what is left of its minute. */
export function rejoin(beast, gap, { random }) {
  const gone = beast.mode === "go" || beast.mode === "hide";
  if (gone || beast.mode === "away") Object.assign(beast, { mode: "away", wait: (gone ? between(random, ...AWAY) : beast.wait) - gap, alpha: 0, lift: 0 });
  else Object.assign(beast, { x: beast.home.x, y: beast.home.y, mode: "sit", wait: between(random, 0, 3), pose: 0, speed: 0, lift: 0, alpha: 1 });
}

/** Whether an animal in this state takes fright: one already leaving, hiding or out of sight does not. */
export const canStartle = beast => beast.mode === "sit" || beast.mode === "stroll" || beast.mode === "back";

/** How an animal is drawn: its picture's width in squares, and where its shadow falls. A bird grows as it climbs. */
export function drawnAt(beast, spec) {
  const flying = spec.flies && (beast.mode === "go" || beast.mode === "back") && beast.pose > 1;
  return {
    size: spec.size * (flying ? 1.35 + (0.35 * beast.lift) : 1),
    shadow: flying ? { x: 0.3 * spec.size * beast.lift, y: 0.43 * spec.size * beast.lift } : null
  };
}
