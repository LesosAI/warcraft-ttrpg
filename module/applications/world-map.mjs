/**
 * The world map (D-680). The Forge's shape over `rules/regions.mjs` and
 * `rules/map-geometry.mjs`: an `ApplicationV2` whose law is a pure module, a
 * private `#state` that survives renders, `#load()` reading its data once,
 * `_onRender` binding `change` on the window's `data-map` controls, and an
 * `apply(state)` a test drives without clicking. CLAUDE.md §5: copy that
 * before inventing a sixth pattern.
 *
 * **It is a window, not a scene.** Scene Regions were the obvious home and
 * cannot do this job: v14 hard-codes the highlight at `alpha = 0.5` on a
 * private field, hatches the fill for anyone not controlling it, renders a
 * flat tint that cannot animate, masks the whole layer behind a non-GM's
 * vision, and only accepts a click while the Regions control is active. An
 * inline canvas over the plate gives arbitrary opacity, animation, clicks
 * from anywhere, and no vision trap.
 *
 * **Who holds a region is a world setting, and that is the whole
 * synchronisation story.** A world setting is a real Setting document, so a
 * GM's write broadcasts and every client's `onChange` re-renders this window.
 * No socket, and no `CONFIG.queries` — only a GM changes control, and core
 * already refuses a player a world setting.
 *
 * The regions are not drawn. Each is a SEED POINT and the ground goes to
 * whichever seed is nearest, masked to the land the plate itself shows, so
 * the coastline is pixel-accurate and nobody had to trace it. See
 * `rules/map-geometry.mjs` for why, and `region-shapes.json` to move one.
 *
 * **A client never works the partition out** (D-2233). `npm run map:bake`
 * does it once, at the plate's full resolution, and writes a half-resolution
 * grid beside each plate (`rules/map-grid.mjs`); this window fetches that
 * file, and the template's `<img>` is the only decode of the plate. The two
 * overlay canvases are the grid's size, never the plate's, and survive a
 * render with the stage they sit in, so a GM's write that re-renders every
 * open map neither reallocates nor repaints them.
 */

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

import { AZEROTH } from "../config.mjs";
import { mapState, setMapState } from "../settings.mjs";
import { worldChapterNamed } from "./rules-journals.mjs";
import shapes from "../rules/region-shapes.json" with { type: "json" };
import { areaShares, ownerAtPoint } from "../rules/map-geometry.mjs";
import {
  decodeGrid, finishGrid, gridSize, gridStale, inflateGrid, partition, plateSeeds
} from "../rules/map-grid.mjs";
import {
  CONTINENTS, CONTROLS, FIELDS,
  controlOf, exposureFor, isFieldVisible, isOverridden, isRegionVisible,
  isSettlementVisible, linkOf, noteOf, partyExposure, pinnedSettlements,
  regionOf, regionsVisibleTo, setControl, setFieldVisible,
  setHideByDefault, setLink, setNote, setParty, setRegionVisible,
  setAllSettlementsVisible, setSettlementLink, setSettlementVisible, settlementLink, tally
} from "../rules/regions.mjs";

const TEMPLATE = "systems/azeroth-rpg/templates/map/world-map.hbs";

/**
 * NOTHING IS DRAWN ON THE PLATE AT REST (the lead, 2026-09-08). The art is
 * the point of it, and a permanent partition over the top competes with the
 * thing it is drawn on. Only the region under the cursor lights, and the
 * selected one stays lit; every other carrier of control is off the plate —
 * the flag on each row of the list, the word in the panel, the legend.
 */
const HOVER_ALPHA = 0.30;
const SELECTED_ALPHA = 0.42;

/*
 * The border's width is `rules/map-grid.mjs#borderFor`, a ratio of the grid's
 * own width (D-684), and is baked into the grid with it.
 */

/**
 * **A PLATE'S REGIONS ARE KEPT FOR THE SESSION, NOT FOR THE WINDOW** (2026-11-04),
 * and each continent is read ONCE however many windows ask at the same moment: the
 * cache holds the promise. What it holds is only what the window reads, at the half
 * grid's size: `owners`, `borders`, `bounds`, the seeds and the plate's entry in
 * `region-shapes.json`. No decoded image, no pixels and no scratch canvas are ever
 * kept (D-2233); the plate's one decode is the template's `<img>`.
 *
 * Before the bake each window decoded both plates afresh, 85 MB of pixels a canvas,
 * an 85 MB `ImageData` and two flood-fill arrays the size of the plate, and the
 * Quench world-map batch opens thirty windows in a minute: the renderer reached
 * 5 GB and the browser was killed.
 */
const PLATE_CACHE = new Map();

/**
 * A plate's baked grid, or why it cannot be used.
 *
 * The path is relative, exactly as the template's `<img>` is, so a server
 * behind a route prefix resolves both the same way.
 */
async function readBakedGrid(continent, meta, seeds) {
  if (!meta.grid) return { reason: "is not named in region-shapes.json" };
  let grid;
  try {
    const response = await fetch(meta.grid);
    if (!response.ok) return { reason: `could not be read (HTTP ${response.status})` };
    grid = decodeGrid(await inflateGrid(await response.arrayBuffer()));
  } catch (err) {
    return { reason: `could not be read (${err?.message ?? err})` };
  }
  const stale = gridStale(grid.header, { continent, meta, seeds });
  return stale ? { reason: stale } : { grid };
}

/** The plate as an image, or null where it will not load. */
function loadImage(src) {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * The regions worked out from the plate itself, at HALF resolution: only where
 * the baked grid is missing or stale, which is a GM who has moved a seed in the
 * boundary editor and not yet run `npm run map:bake`. The plate is drawn onto a
 * canvas the grid's size and the same pure geometry runs over that, so the
 * answer has the grid's shape and every reader takes it unchanged; it costs a
 * quarter of what the old full-resolution pass did, and it is let go at once.
 */
async function fallbackPlate(continent, meta, seeds) {
  const image = await loadImage(meta.src);
  // A missing plate must never be a broken window: the list and the panel
  // work without it, and the map area says what is wrong.
  if (!image) return { continent, meta, missing: true };
  const size = gridSize(meta);
  const scratch = document.createElement("canvas");
  scratch.width = size.width;
  scratch.height = size.height;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, size.width, size.height);
  const { data } = ctx.getImageData(0, 0, size.width, size.height);
  scratch.width = 0;
  scratch.height = 0;
  const owners = partition({ data, width: size.width, height: size.height }, { exclude: meta.exclude ?? [], seeds });
  return {
    continent, meta, seeds, width: size.width, height: size.height,
    ...finishGrid(owners, size.width, size.height, seeds.length),
    source: "fallback", missing: false
  };
}

/** Read one continent's regions: the baked grid, else the plate at half resolution. */
async function loadPlate(continent) {
  const meta = shapes.plates[continent];
  if (!meta) return null;
  const seeds = plateSeeds(continent, shapes);
  const baked = await readBakedGrid(continent, meta, seeds);
  if (baked.grid) {
    const { width, height, owners, borders, bounds } = baked.grid;
    return { continent, meta, seeds, width, height, owners, borders, bounds, source: "baked", missing: false };
  }
  console.warn(`azeroth-rpg | world map: the baked region grid for ${continent} ${baked.reason}; `
    + "working the regions out from the plate at half resolution. Run npm run map:bake.");
  return fallbackPlate(continent, meta, seeds);
}

/**
 * Zoom limits and the step a click of the wheel takes.
 *
 * There is no fixed floor: the plate is drawn at the frame's width, so a
 * continent taller than it is wide runs off the bottom at 1. The floor is
 * whatever shows the WHOLE plate, worked out per frame — which is also where
 * Fit goes, so the button does what it says.
 */
const ZOOM = { max: 8, step: 1.2 };

/** Fallbacks only. The colours themselves live in `styles/_tokens.scss`. */
const FALLBACK = { alliance: "#1c4587", horde: "#8b1a1a", neutral: "#4a443a" };

/** `#1c4587` to `[28, 69, 135]`. */
function rgbOf(css) {
  const hex = String(css ?? "").trim();
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (m) {
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const parts = /rgba?\(([^)]+)\)/i.exec(hex);
  if (parts) return parts[1].split(",").slice(0, 3).map(v => Number(v.trim()) || 0);
  return [0, 0, 0];
}

export class AzerothWorldMap extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "azeroth-world-map",
    classes: ["azeroth", "azeroth-world-map"],
    tag: "div",
    window: { title: "AZEROTH.Map.Title", resizable: true, icon: "fa-solid fa-map-location-dot" },
    // The plates are 3264px wide, so the art holds far more than any frame
    // shows at once: the window opens as large as it reasonably can and
    // `Wide` gives the whole of it to the plate (D-684).
    position: { width: 1400, height: 900 },
    actions: {
      mapContinent: AzerothWorldMap.#onContinent,
      mapSelect: AzerothWorldMap.#onSelect,
      mapSetControl: AzerothWorldMap.#onSetControl,
      mapMoveParty: AzerothWorldMap.#onMoveParty,
      mapClearParty: AzerothWorldMap.#onClearParty,
      mapReadEntry: AzerothWorldMap.#onReadEntry,
      mapReset: AzerothWorldMap.#onReset,
      mapZoomIn: AzerothWorldMap.#onZoomIn,
      mapZoomOut: AzerothWorldMap.#onZoomOut,
      mapZoomFit: AzerothWorldMap.#onZoomFit,
      mapToggleWide: AzerothWorldMap.#onToggleWide,
      mapToggleEdit: AzerothWorldMap.#onToggleEdit,
      mapTogglePreview: AzerothWorldMap.#onTogglePreview,
      mapShowRegion: AzerothWorldMap.#onShowRegion,
      mapShowField: AzerothWorldMap.#onShowField,
      mapShowSettlement: AzerothWorldMap.#onShowSettlement,
      mapShowAllSettlements: AzerothWorldMap.#onShowAllSettlements,
      mapMarkSettlement: AzerothWorldMap.#onMarkSettlement,
      mapClearPin: AzerothWorldMap.#onClearPin,
      mapOpenLink: AzerothWorldMap.#onOpenLink,
      mapOpenPin: AzerothWorldMap.#onOpenPin
    }
  };

  static PARTS = { body: { template: TEMPLATE, scrollable: [".azeroth-map-panel", ".azeroth-map-list"] } };

  /** What this client is looking at. Survives a render; never written to the world. */
  #local = {
    continent: "eastern-kingdoms",
    selected: null,
    hovered: null,
    // The GM's two switches: whether the configuration controls are
    // showing, and whether to look at the map as a player would.
    editing: false,
    preview: false,
    // Gives the whole window to the plate. The art carries more detail than
    // the frame can show, so every pixel the side columns give back is
    // detail the reader actually gets.
    wide: false,
    // The settlement waiting for a click on the plate to place its pin.
    placing: null
  };

  /**
   * Zoom and pan, per continent so switching back does not lose the view.
   * Applied as a transform in `_onRender` and mutated DIRECTLY on drag — a
   * re-render a frame would repaint the region layers for nothing.
   */
  #view = { "eastern-kingdoms": { zoom: 1, x: 0, y: 0 }, kalimdor: { zoom: 1, x: 0, y: 0 } };

  /** Per continent: who owns each cell of the grid, its borders and its boxes. */
  #plates = new Map();

  /**
   * The stage this window drew last, and the continent it shows. A render
   * writes a fresh stage and `#keepStage` puts this one back in its place, so
   * the plate's `<img>` and the two overlay canvases, their backing store and
   * what is painted on them, live as long as the continent is shown.
   */
  #stage = null;

  /** What each overlay canvas holds: `{sig, box}`, so a repaint clears only its own box. */
  #drawn = new WeakMap();

  /**
   * The stage's laid-out size and the frame's, read once per render or
   * resize. A pan reads them on every pointer move, and reading `offsetWidth`
   * there forced a layout a move.
   */
  #sizes = null;

  /** Drops `#sizes` when the frame or the stage changes size. */
  #observer = null;

  /**
   * The paint in flight. `_onRender` cannot await — core does not await it —
   * so a test that screenshots or measures straight after a render catches a
   * blank canvas. `ready()` is the seam; nothing else uses it.
   */
  #painting = Promise.resolve();

  /** True while a deferred `#applyView` is queued behind the plate's layout. */
  #awaitingLayout = false;

  /**
   * Resolves once the plate is decoded, the partition is on the canvas and the
   * pins are placed.
   *
   * **AWAITING `#painting` ONCE IS NOT ENOUGH.** Work scheduled while we are
   * waiting replaces it: a second render (a world setting's `onChange` reaches
   * this client a beat after the write) assigns a fresh paint AND replaces the
   * pin elements, and `#applyView` extends it again when the plate has not
   * laid out. Awaiting the promise we first read leaves all of that
   * uncovered — the markers were still unpositioned when the caller looked,
   * intermittently, which is the worst way for it to be wrong (D-684).
   *
   * So await until the promise stops changing. Bounded, because a window that
   * re-renders forever is a bug of its own and hanging on it helps nobody.
   */
  async ready() {
    for (let i = 0; i < 8; i++) {
      const seen = this.#painting;
      await seen;
      if (seen === this.#painting) break;
    }
    return this;
  }

  /**
   * How much of the continent each region took, worst first.
   *
   * The one number that says a seed is misplaced without anybody looking at
   * the map: a region holding NOTHING has its seed in the sea or inside
   * another region's ground. The boundary editor prints this and so does the
   * Quench batch, so a bad seed fails a test rather than waiting to be noticed.
   */
  async shares(continent = this.#local.continent) {
    const plate = await this.#plate(continent);
    if (!plate || plate.missing) return [];
    return areaShares(plate.owners, plate.seeds)
      .map(s => ({ ...s, name: regionOf(s.key)?.name ?? s.key }))
      .sort((a, b) => a.share - b.share);
  }

  /**
   * Where a continent's regions came from: `baked` (the grid `npm run
   * map:bake` wrote), `fallback` (worked out from the plate at half
   * resolution, because the grid is missing or stale) or `missing`. The
   * Quench batch asks it, because a stale grid still draws a working map.
   */
  async plateSource(continent = this.#local.continent) {
    const plate = await this.#plate(continent);
    if (!plate) return null;
    return plate.missing ? "missing" : plate.source;
  }

  /* -------------------------------------------- */
  /*  State                                        */
  /* -------------------------------------------- */

  /** The world's state — who holds what, where the company is, the log. */
  get world() {
    return mapState();
  }

  /** What this client is looking at, for a test. */
  get state() {
    return { ...this.#local };
  }

  /**
   * Drive the window without clicking, the way the other five are driven.
   * Local keys move the view; world keys are written to the setting.
   */
  async apply({
    continent = null, selected = null, control = null, party = undefined, note = null,
    editing = null, preview = null, wide = null, hideByDefault = null,
    showRegion = null, showField = null, showSettlement = null, link = null, settlement = null
  } = {}) {
    if (continent && CONTINENTS.includes(continent)) this.#local.continent = continent;
    if (selected !== null) this.#local.selected = regionOf(selected) ? selected : null;

    let world = null;
    if (control) world = setControl(world ?? this.world, control.key, control.control, { by: game.user?.id ?? null });
    if (party !== undefined) world = setParty(world ?? this.world, party);
    if (note) world = setNote(world ?? this.world, note.key, note.text);
    if (editing !== null) this.#local.editing = Boolean(editing);
    if (wide !== null) this.#local.wide = Boolean(wide);
    if (preview !== null) this.#local.preview = Boolean(preview);
    if (hideByDefault !== null) world = setHideByDefault(world ?? this.world, hideByDefault);
    if (showRegion) world = setRegionVisible(world ?? this.world, showRegion.key, showRegion.shown);
    if (showField) world = setFieldVisible(world ?? this.world, showField.key, showField.field, showField.shown);
    if (showSettlement) {
      world = setSettlementVisible(world ?? this.world, showSettlement.key, showSettlement.name, showSettlement.shown);
    }
    if (link) world = setLink(world ?? this.world, link.key, link.patch ?? {});
    if (settlement) {
      world = setSettlementLink(world ?? this.world, settlement.key, settlement.name, settlement.patch ?? {});
    }
    // ALWAYS render, and await it. Writing the setting fires `onChange`, which
    // renders every open map — but that call is not awaited and cannot be, so
    // relying on it makes `apply` a race: a call carrying both `selected` and
    // `party` was screenshotted with the party set and the selection missing,
    // while a call carrying `selected` alone (which took the awaited branch)
    // was correct. `apply` leaves the window showing what was applied.
    if (world) await setMapState(world);
    if (this.rendered) await this.render();
    // `wide` closes the side columns, which changes the frame the fit was
    // worked out against.
    // AFTER A PAINT, not straight after `render()`: the fit is measured off
    // the frame, and the new grid has not been laid out when the render's
    // promise resolves.
    if (wide !== null && this.rendered) {
      await this.ready();
      await new Promise(resolve => requestAnimationFrame(resolve));
      this.#refit();
    }
    return this.state;
  }

  /* -------------------------------------------- */
  /*  The plate                                    */
  /* -------------------------------------------- */

  /**
   * A continent's regions, read once a session: the baked grid, under 70 KB on
   * the wire and tens of milliseconds, and never a decode of the plate.
   */
  async #plate(continent) {
    if (this.#plates.has(continent)) return this.#plates.get(continent);
    let pending = PLATE_CACHE.get(continent);
    if (!pending) {
      pending = loadPlate(continent);
      PLATE_CACHE.set(continent, pending);
    }
    const plate = await pending;
    // A plate that could not be read is not kept for the session, so the next
    // window to open tries again.
    if ((!plate || plate.missing) && PLATE_CACHE.get(continent) === pending) PLATE_CACHE.delete(continent);
    this.#plates.set(continent, plate);
    return plate;
  }

  /** The faction colours, read off the stylesheet so `_tokens.scss` stays the source. */
  #colours() {
    const style = this.element ? getComputedStyle(this.element) : null;
    const read = (name, fallback) => {
      const value = style?.getPropertyValue(name)?.trim();
      return rgbOf(value || fallback);
    };
    return {
      alliance: read("--azeroth-alliance-blue", FALLBACK.alliance),
      horde: read("--azeroth-horde-red", FALLBACK.horde),
      neutral: read("--azeroth-ink-soft", FALLBACK.neutral)
    };
  }

  /* -------------------------------------------- */
  /*  Context                                      */
  /* -------------------------------------------- */

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const world = this.world;
    const continent = this.#local.continent;
    const isGM = Boolean(game.user?.isGM);
    // PREVIEW IS THE POINT of granular hiding: a GM cannot check what a player
    // sees by reading a list of switches. Everything below reads `asGM`, so
    // one toggle shows the map through a player's eyes.
    const asGM = isGM && !this.#local.preview;
    const editing = isGM && this.#local.editing;

    const list = regionsVisibleTo(world, { isGM: asGM, continent })
      .map(region => this.#row(region, world, { asGM, editing }));

    const chosen = this.#local.selected;
    const selected = (chosen && (asGM || isRegionVisible(world, chosen)))
      ? this.#row(regionOf(chosen), world, { full: true, asGM, editing })
      : null;

    const counts = tally(world);
    return {
      ...context,
      isGM,
      asGM,
      editing,
      preview: this.#local.preview,
      wide: this.#local.wide,
      hideByDefault: world.hideByDefault,
      placing: this.#local.placing,
      continent,
      continents: CONTINENTS.map(key => ({
        key,
        label: game.i18n.localize(`AZEROTH.Map.Continent.${key}`),
        active: key === continent
      })),
      plate: shapes.plates[continent],
      pins: pinnedSettlements(world, { continent, isGM: asGM }).map(pin => ({
        ...pin,
        classLabel: game.i18n.localize(AZEROTH.settlementClasses[pin.class] ?? pin.class),
        // Normalised; `#applyView` turns these into viewport pixels, because
        // the pins live outside the stage and do not travel with it on their
        // own.
        x: pin.pin[0],
        y: pin.pin[1]
      })),
      regions: list,
      selected,
      // Bounded choices, so a `<select>` rather than a search (the lead).
      scenes: game.scenes?.map(s => ({ uuid: s.uuid, name: s.name })) ?? [],
      journals: game.journal?.map(j => ({ uuid: j.uuid, name: j.name })) ?? [],
      controls: CONTROLS.map(key => ({ key, label: game.i18n.localize(AZEROTH.control[key]) })),
      legend: CONTROLS.map(key => ({
        key,
        label: game.i18n.localize(AZEROTH.control[key]),
        count: counts[key],
        holds: game.i18n.format("AZEROTH.Map.Holds", { n: counts[key] })
      })),
      party: this.#partyPanel(world, asGM),
      partyKey: world.party,
      history: asGM
        ? [...world.history].reverse().slice(0, 12).map(row => ({
          ...row,
          label: game.i18n.format("AZEROTH.Map.Changed", {
            name: row.name,
            from: game.i18n.localize(AZEROTH.control[row.from] ?? row.from),
            to: game.i18n.localize(AZEROTH.control[row.to] ?? row.to)
          })
        }))
        : []
    };
  }

  /**
   * Where the company is and what the ground is doing to them. This is the
   * one thing feeding config's EXPOSURE_OCCASIONS, which has been shaped to
   * take a region's taint grade since it was written and has never had a
   * region to take it from.
   */
  #partyPanel(world, asGM = true) {
    const exposure = partyExposure(world);
    if (!exposure) return null;
    // A player is not told what the ground is doing where the taint is hidden.
    if (!asGM && !isFieldVisible(world, exposure.region.key, "taint")) return null;
    const track = game.i18n.localize(AZEROTH.corruptionTracks[exposure.track] ?? exposure.track);
    return {
      ...exposure,
      trackLabel: track,
      label: exposure.where
        ? game.i18n.format("AZEROTH.Map.ExposureWhere", { dc: exposure.dc, track, where: exposure.where })
        : game.i18n.format("AZEROTH.Map.Exposure", { dc: exposure.dc, track })
    };
  }

  /** One region, for the list and for the panel. */
  #row(region, world, { full = false, asGM = true, editing = false } = {}) {
    if (!region) return null;
    const control = controlOf(world, region.key);
    const sees = field => asGM || isFieldVisible(world, region.key, field);
    const showControl = sees("control");

    const row = {
      key: region.key,
      name: region.name,
      control,
      showControl,
      controlLabel: game.i18n.localize(AZEROTH.control[control]),
      overridden: isOverridden(world, region.key),
      selected: region.key === this.#local.selected,
      here: region.key === world.party,
      hidden: !isRegionVisible(world, region.key),
      tier: sees("threat") ? region.threat.tier : null,
      threat: !sees("threat")
        ? ""
        : (region.threat.tier === null
          ? game.i18n.localize("AZEROTH.Map.Unrated")
          : game.i18n.format("AZEROTH.Map.Tier", { tier: region.threat.tier })),
      tainted: sees("taint") && region.taint.grades.length > 0
    };
    if (!full) return row;

    const exposure = exposureFor(region.key);
    const link = linkOf(world, region.key);
    const settlements = region.settlements
      .filter(s => asGM || isSettlementVisible(world, region.key, s.name))
      .map(s => {
        const mark = settlementLink(world, region.key, s.name);
        return {
          ...s,
          classLabel: game.i18n.localize(AZEROTH.settlementClasses[s.class] ?? s.class),
          trainersLabel: s.trainers.length ? s.trainers.join(", ") : game.i18n.localize("AZEROTH.Map.NoTrainers"),
          shown: isSettlementVisible(world, region.key, s.name),
          pinned: Boolean(mark.pin),
          placing: this.#local.placing?.key === region.key && this.#local.placing?.name === s.name,
          scene: mark.scene ?? "",
          journal: mark.journal ?? "",
          sceneName: mark.scene ? (fromUuidSync(mark.scene)?.name ?? null) : null,
          journalName: mark.journal ? (fromUuidSync(mark.journal)?.name ?? null) : null
        };
      });

    return {
      ...row,
      controlOptions: CONTROLS.map(key => ({
        key,
        label: game.i18n.localize(AZEROTH.control[key]),
        active: key === control
      })),
      hook: region.hook,
      showThreat: sees("threat"),
      showWeightClass: sees("weightClass"),
      showTaint: sees("taint"),
      showHeldBy: sees("heldBy"),
      showWaysIn: sees("waysIn"),
      threatText: region.threat.text,
      weightClass: region.weightClass.text,
      taintText: region.taint.text,
      heldByText: region.heldBy.text,
      taint: sees("taint")
        ? exposure.grades.map(g => ({
          ...g,
          trackLabel: game.i18n.localize(AZEROTH.corruptionTracks[g.track] ?? g.track),
          label: g.where
            ? game.i18n.format("AZEROTH.Map.ExposureWhere", {
              dc: g.dc, track: game.i18n.localize(AZEROTH.corruptionTracks[g.track] ?? g.track), where: g.where
            })
            : game.i18n.format("AZEROTH.Map.Exposure", {
              dc: g.dc, track: game.i18n.localize(AZEROTH.corruptionTracks[g.track] ?? g.track)
            })
        }))
        : [],
      roads: sees("waysIn")
        ? region.waysIn
          .filter(way => asGM || isRegionVisible(world, way.key))
          .map(way => ({
            ...way,
            control: controlOf(world, way.key),
            showControl: asGM || isFieldVisible(world, way.key, "control"),
            label: way.bearing ? `${way.name} — ${way.bearing}` : way.name
          }))
        : [],
      settlements,
      note: noteOf(world, region.key),
      // What the region itself opens.
      scene: link.scene ?? "",
      journal: link.journal ?? "",
      sceneName: link.scene ? (fromUuidSync(link.scene)?.name ?? null) : null,
      journalName: link.journal ? (fromUuidSync(link.journal)?.name ?? null) : null,
      // The per-field switches, only built when the GM is configuring.
      fieldSwitches: editing
        ? FIELDS.map(field => ({
          field,
          label: game.i18n.localize(`AZEROTH.Map.Field.${field}`),
          shown: isFieldVisible(world, region.key, field)
        }))
        : []
    };
  }

  /* -------------------------------------------- */
  /*  Render                                       */
  /* -------------------------------------------- */

  _onRender(context, options) {
    super._onRender(context, options);

    // Every `data-map` control emits `change` and re-renders. NO
    // `data-action` on an input: an action fires on click alone, so a
    // textarea wired that way would look connected and save nothing.
    for (const el of this.element.querySelectorAll("[data-map]")) {
      el.addEventListener("change", () => this.#readForm(el));
    }

    this.#keepStage();
    this.#bindPlate();
    this.#observe();
    // POSITION THE PINS NOW, not only inside the async paint. A render
    // replaces the pin elements with fresh ones carrying no inline position,
    // and `#paint` repositions them a tick later — so anything that looked
    // between the two saw every marker stacked in the plate's top-left
    // corner. `ready()` did not cover it, because the render that replaced
    // them was not the one being awaited. The stage is already laid out by
    // then on every render but the first, and `#applyView` defers itself when
    // it is not (D-684).
    // AFTER the paint is assigned, not before. `#applyView` defers itself by
    // chaining onto `#painting` when the stage has no height yet, and calling
    // it first meant the very next line threw that chain away — so `ready()`
    // stopped covering the reposition it was supposed to wait for.
    this.#painting = this.#paint();
    this.#applyView();
  }

  /**
   * Put the stage this window already drew back in place of the one the
   * render just wrote, while the continent is the same.
   *
   * A render replaces the whole part, so every render used to bring two fresh
   * overlay canvases that had to be sized (which allocates their backing
   * store) and repainted, and any GM's write to the map's setting re-renders
   * every open map. The stage carries nothing a render changes - the plate's
   * `<img>`, the two canvases and the base - so the old one is simply kept.
   */
  #keepStage() {
    const fresh = this.element.querySelector(".azeroth-map-stage");
    if (!fresh) return;
    const kept = this.#stage;
    if (kept && kept.el !== fresh) {
      if (kept.continent === this.#local.continent) {
        fresh.replaceWith(kept.el);
        return;
      }
      this.#release(kept.el);
    }
    this.#stage = { el: fresh, continent: this.#local.continent };
  }

  /** Give a stage's canvases their backing store back. */
  #release(stage) {
    for (const canvas of stage.querySelectorAll("canvas")) {
      canvas.width = 0;
      canvas.height = 0;
      this.#drawn.delete(canvas);
    }
  }

  /** Watch the frame and the stage, so a resize re-measures and re-places the pins. */
  #observe() {
    this.#sizes = null;
    if (typeof ResizeObserver === "undefined") return;
    this.#observer ??= new ResizeObserver(() => {
      this.#sizes = null;
      if (this.element) this.#applyView();
    });
    this.#observer.disconnect();
    for (const cls of [".azeroth-map-viewport", ".azeroth-map-stage"]) {
      const el = this.element.querySelector(cls);
      if (el) this.#observer.observe(el);
    }
  }

  _onClose(options) {
    super._onClose(options);
    this.#observer?.disconnect();
    this.#observer = null;
    if (this.#stage) this.#release(this.#stage.el);
    this.#stage = null;
    this.#sizes = null;
  }

  /**
   * Size the overlays to the grid, then light the selected region and the one
   * under the cursor. Each step is skipped where it is already done: a canvas
   * is only sized when its size differs (assigning a size clears it and
   * reallocates its backing store), and `#light` only repaints a layer whose
   * region, colour or continent has changed.
   */
  async #paint() {
    const continent = this.#local.continent;
    const plate = await this.#plate(continent);
    if (!plate || plate.missing || !this.element || continent !== this.#local.continent) return;

    // THE GRID'S SIZE, NEVER THE PLATE'S (`map-grid.test.mjs` holds it). The
    // CSS stretches the canvas over the plate; at the plate's own size the two
    // overlays held 170 MB of backing store a continent.
    const size = gridSize(plate.meta);
    for (const cls of [".azeroth-map-hot", ".azeroth-map-accent"]) {
      const canvas = this.element.querySelector(cls);
      if (!canvas?.getContext) continue;
      if (canvas.width !== size.width || canvas.height !== size.height) {
        canvas.width = size.width;
        canvas.height = size.height;
        this.#drawn.delete(canvas);
        canvas.classList.remove("is-lit");
      }
    }
    await this.#laidOut();
    this.#applyView();
    this.#light(".azeroth-map-accent", plate, this.#local.selected, SELECTED_ALPHA);
    this.#light(".azeroth-map-hot", plate, this.#local.hovered, HOVER_ALPHA);
  }

  /**
   * Wait until the plate's `<img>` has given the stage a height.
   *
   * **AN IMAGE THAT HAS NOT LOADED IS FULL WIDTH AND ZERO TALL.** The stage
   * takes its height from that image, and everything geometric here reads
   * `stage.offsetHeight`: `#applyView` puts every pin at `y * height`, which
   * is 0 for all of them, and `#fitZoom` gives up and returns 1. The pins then
   * sit in a row along the top of the plate — the horizontal half is right,
   * because the width is known from the moment the element exists (D-684).
   *
   * It was survivable at 0.2MB a plate and is not at 6.4MB. The `<img>` is the
   * plate's only decode (D-2233), so the first open of a continent waits here
   * for it; a kept stage's image is already complete and this is one frame.
   */
  async #laidOut() {
    const img = this.element?.querySelector(".azeroth-map-image");
    if (!img) return;
    if (!img.complete || !img.naturalHeight) {
      // BOUNDED. `ready()` awaits this through `#painting`, so a promise that
      // never settles is a test that hangs rather than fails. A missing plate
      // fires `error` at once, so the ceiling is only ever a stalled server.
      await new Promise(resolve => {
        const timer = setTimeout(done, 15000);
        function done() {
          clearTimeout(timer);
          img.removeEventListener("load", done);
          img.removeEventListener("error", done);
          resolve();
        }
        img.addEventListener("load", done);
        img.addEventListener("error", done);
      });
    }
    // `load` fires before the layout it causes, so give the box a frame to
    // exist before anything measures it.
    await new Promise(resolve => requestAnimationFrame(resolve));
  }

  /**
   * Paint ONE region onto a layer, and nothing else on it.
   *
   * Bounded to that region's own box, and a layer that already shows this
   * region in this colour is left alone. A repaint clears only the box it
   * painted last, never the whole canvas, since one region is all a layer ever
   * holds. The accent layer pulses only while it holds a region (`is-lit`).
   */
  #light(selector, plate, key, alpha) {
    const canvas = this.element?.querySelector(selector);
    if (!canvas?.getContext) return;
    const index = key ? plate.seeds.findIndex(seed => seed.key === key) : -1;
    const box = index >= 0 ? plate.bounds[index] : null;
    const colours = box ? this.#colours() : null;
    const [r, g, b] = box ? (colours[controlOf(this.world, key)] ?? colours.neutral) : [0, 0, 0];
    const sig = box ? `${plate.continent}|${key}|${r},${g},${b}|${alpha}` : null;
    const drawn = this.#drawn.get(canvas) ?? null;
    if ((drawn?.sig ?? null) === sig) return;

    const ctx = canvas.getContext("2d");
    if (drawn) {
      const was = drawn.box;
      ctx.clearRect(was.x0, was.y0, (was.x1 - was.x0) + 1, (was.y1 - was.y0) + 1);
      this.#drawn.delete(canvas);
    }
    canvas.classList.toggle("is-lit", Boolean(box));
    if (!box) return;

    const w = (box.x1 - box.x0) + 1;
    const h = (box.y1 - box.y0) + 1;
    const layer = ctx.createImageData(w, h);
    const flat = Math.round(255 * alpha);
    for (let y = box.y0; y <= box.y1; y++) {
      for (let x = box.x0; x <= box.x1; x++) {
        const p = (y * plate.width) + x;
        if (plate.owners[p] !== index) continue;
        const i = ((((y - box.y0) * w) + (x - box.x0))) * 4;
        layer.data[i] = r;
        layer.data[i + 1] = g;
        layer.data[i + 2] = b;
        // D5 §8: the edge is what survives a glance and greyscale, so a lit
        // region is outlined as well as washed.
        layer.data[i + 3] = plate.borders[p] === 1 ? 255 : flat;
      }
    }
    ctx.putImageData(layer, box.x0, box.y0);
    this.#drawn.set(canvas, { sig, box });
  }

  /* -------------------------------------------- */
  /*  Zoom and pan                                 */
  /* -------------------------------------------- */

  /** This continent's view. */
  get #v() {
    return (this.#view[this.#local.continent] ??= { zoom: 1, x: 0, y: 0 });
  }

  /**
   * The scale that shows the whole plate inside the frame.
   *
   * The stage is laid out at the frame's WIDTH, so a plate twice as tall as it
   * is wide is twice the frame's height at scale 1 and its foot is off the
   * bottom. Opening at 1 is deliberate — it is the most detail the art has to
   * give — and Fit goes here instead.
   */
  #fitZoom() {
    const sizes = this.#measure();
    if (!sizes?.h) return 1;
    return Math.min(1, sizes.frameH / sizes.h);
  }

  /**
   * The stage's laid-out size (`offsetWidth`, which the zoom's transform does
   * not touch) and the frame's, read once and kept until a render or a resize.
   *
   * A pan calls `#applyView` on every pointer move, and each read of
   * `offsetWidth` after the last move's write forced the browser to lay the
   * window out again. Only a laid-out stage is kept: an image that has not
   * loaded is zero tall, and a cached zero would stick.
   */
  #measure() {
    const stage = this.element?.querySelector(".azeroth-map-stage");
    const viewport = this.element?.querySelector(".azeroth-map-viewport");
    if (!stage || !viewport) return null;
    const cached = this.#sizes;
    if (cached && cached.stage === stage && cached.viewport === viewport) return cached;
    const frame = viewport.getBoundingClientRect();
    const sizes = {
      stage, viewport,
      w: stage.offsetWidth, h: stage.offsetHeight,
      frameW: frame.width, frameH: frame.height
    };
    if (sizes.h > 0 && sizes.frameH > 0) this.#sizes = sizes;
    return sizes;
  }

  /**
   * Push the view onto the stage as a transform.
   *
   * Written straight to the element rather than through a render: a render a
   * frame would repaint the lit region for nothing, and panning would crawl.
   */
  #applyView() {
    const sizes = this.#measure();
    if (!sizes) return;
    const { stage } = sizes;
    const v = this.#v;
    stage.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.zoom})`;
    // THE PINS ARE OUTSIDE THE STAGE, so nothing scales them and a marker is
    // the same size on screen at every zoom. The cost is that they do not
    // travel with the plate on their own, so their place is worked out here.
    //
    // They were inside it first, counter-scaled. That could not be made to
    // stick: `scale(calc(1 / var(--zoom)))` in CSS never re-resolved when the
    // property changed, and setting the same transform inline was accepted,
    // stored, serialised back correctly - and the computed matrix still came
    // out as the translate alone, at both zooms, to six decimal places. Two
    // probes said the same thing. Taking the pins out of the scaled box
    // removes the argument rather than winning it.
    //
    // A pin is placed by its TRANSFORM (`--pin-x`, `--pin-y`; the stylesheet
    // composes them with the dot's own anchor), never by `left` and `top`:
    // those are layout properties, so writing them on every pointer move of a
    // pan laid the window out again a move. A transform is composited.
    const w = sizes.w * v.zoom;
    const h = sizes.h * v.zoom;
    // A stage with no height means the plate has not laid out yet. Positioning
    // against it puts every pin at `y * 0`; SKIPPING leaves them with no
    // inline position at all, which stacks them in the container's corner
    // instead — the same fault wearing different clothes. So do neither:
    // come back when the image has arrived. `#paint` already waits, but
    // `#applyView` is called from the drag, the wheel, the zoom buttons and
    // the refit as well, and any one of them can be the last word before a
    // reader (or a test) looks.
    if (h > 0) {
      for (const pin of this.element.querySelectorAll(".azeroth-map-pin")) {
        pin.style.setProperty("--pin-x", `${v.x + (Number(pin.dataset.x) * w)}px`);
        pin.style.setProperty("--pin-y", `${v.y + (Number(pin.dataset.y) * h)}px`);
      }
    } else if (!this.#awaitingLayout) {
      this.#awaitingLayout = true;
      this.#painting = this.#painting
        .then(() => this.#laidOut())
        .then(() => {
          this.#awaitingLayout = false;
          if (this.element) this.#applyView();
        });
    }
    const out = this.element.querySelector('[data-action="mapZoomOut"]');
    const inn = this.element.querySelector('[data-action="mapZoomIn"]');
    if (out) out.disabled = v.zoom <= this.#fitZoom() + 0.001;
    if (inn) inn.disabled = v.zoom >= ZOOM.max - 0.001;
  }

  /**
   * Zoom about a point, so the plate grows under the cursor rather than away
   * from it. `at` is in viewport pixels; omit it to zoom about the centre.
   */
  #zoomBy(factor, at = null) {
    const viewport = this.element?.querySelector(".azeroth-map-viewport");
    if (!viewport) return;
    const v = this.#v;
    const next = Math.min(ZOOM.max, Math.max(this.#fitZoom(), v.zoom * factor));
    if (next === v.zoom) return;
    // The frame's corner is read per wheel event, because the window may
    // have been dragged; the layout is clean by then, since nothing a pan or
    // a zoom writes is a layout property.
    const box = at ? viewport.getBoundingClientRect() : null;
    const sizes = this.#measure();
    const px = at ? at.x - box.left : (sizes?.frameW ?? 0) / 2;
    const py = at ? at.y - box.top : (sizes?.frameH ?? 0) / 2;
    // Keep the point under the cursor fixed.
    v.x = px - (((px - v.x) / v.zoom) * next);
    v.y = py - (((py - v.y) / v.zoom) * next);
    v.zoom = next;
    this.#clampView();
    this.#applyView();
  }

  /** Never let the plate be dragged away from the frame entirely. */
  #clampView() {
    const sizes = this.#measure();
    if (!sizes) return;
    const v = this.#v;
    const frame = { width: sizes.frameW, height: sizes.frameH };
    const w = sizes.w * v.zoom;
    const h = sizes.h * v.zoom;
    v.x = w <= frame.width ? (frame.width - w) / 2 : Math.min(0, Math.max(frame.width - w, v.x));
    v.y = h <= frame.height ? Math.max(0, (frame.height - h) / 2) : Math.min(0, Math.max(frame.height - h, v.y));
  }

  /**
   * The frame has changed size, so the view goes back to the fit.
   *
   * `#fitZoom` is a ratio of the frame's height to a stage laid out at its
   * WIDTH, so a wider frame has a SMALLER fit — a zoom that showed the whole
   * plate a moment ago runs off the bottom the instant the side columns close.
   * Keeping the reader's zoom across that change was tried and does not
   * survive the layout not having happened yet when the arithmetic runs; going
   * back to the fit is one line, always right, and is what a reader opening
   * the map wide is asking for anyway.
   */
  #refit() {
    this.#resetView();
  }

  /** Back to the whole plate, all of it in the frame. */
  #resetView() {
    this.#view[this.#local.continent] = { zoom: this.#fitZoom(), x: 0, y: 0 };
    this.#clampView();
    this.#applyView();
  }

  /**
   * Which region a point on the plate falls in, or null for the sea.
   *
   * Public because the Quench batch asks it of every seed: a seed that does
   * not resolve to its own region has had the ground taken out from under it
   * by the sea mask, which is invisible on the painted map.
   */
  async regionAtPoint(event) {
    const plate = await this.#plate(this.#local.continent);
    if (!plate || plate.missing) return null;
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width || !box.height) return null;
    const owner = ownerAtPoint(
      plate.owners, plate.width, plate.height,
      (event.clientX - box.left) / box.width,
      (event.clientY - box.top) / box.height
    );
    return owner < 0 ? null : plate.seeds[owner].key;
  }

  /**
   * Wire the plate: hover lights a region, the wheel zooms about the cursor,
   * and a drag pans.
   *
   * A DRAG IS NOT A CLICK. Panning with the same button that selects would
   * otherwise change the selection every time the map is moved, so the
   * pointer's travel is measured and a click is only a click if it stayed
   * within a few pixels of where it went down.
   */
  #bindPlate() {
    const viewport = this.element.querySelector(".azeroth-map-viewport");
    const surface = this.element.querySelector(".azeroth-map-base");
    if (!viewport || !surface) return;

    viewport.addEventListener("wheel", event => {
      event.preventDefault();
      this.#zoomBy(event.deltaY < 0 ? ZOOM.step : 1 / ZOOM.step, { x: event.clientX, y: event.clientY });
    }, { passive: false });

    let drag = null;
    viewport.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      // A PIN HANDLES ITS OWN CLICK. The pins sit inside the viewport, so
      // without this a click on one would start a drag, end as a click, and
      // select the region underneath as well as opening what the pin points at.
      if (event.target.closest(".azeroth-map-pin")) return;
      drag = { x: event.clientX, y: event.clientY, ox: this.#v.x, oy: this.#v.y, moved: 0 };
      // Capture is an optimisation — it keeps a drag alive when the pointer
      // leaves the frame — and it THROWS for a pointer the browser has no
      // record of, which a synthesised event is. The release below was already
      // guarded; this one was not, so a test that drove the plate the way a
      // hand does took the handler down with a NotFoundError.
      try { viewport.setPointerCapture(event.pointerId); } catch { /* not a live pointer */ }
    });

    viewport.addEventListener("pointermove", event => {
      if (!drag) {
        this.#hoverAt(event);
        return;
      }
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      drag.moved = Math.max(drag.moved, Math.abs(dx) + Math.abs(dy));
      this.#v.x = drag.ox + dx;
      this.#v.y = drag.oy + dy;
      this.#clampView();
      this.#applyView();
    });

    viewport.addEventListener("pointerup", event => {
      if (!drag) return;
      const wasClick = drag.moved < 4;
      drag = null;
      try { viewport.releasePointerCapture(event.pointerId); } catch { /* already released */ }
      if (wasClick) this.#selectAt(event);
    });
    viewport.addEventListener("pointercancel", () => { drag = null; });

    // LEAVING CLEARS THE HOVER AND NOTHING ELSE. It used to run the whole
    // paint, which re-sized (and so reallocated) every overlay canvas each time
    // the pointer left the frame.
    viewport.addEventListener("pointerleave", () => {
      this.#local.hovered = null;
      this.#showHoverLabel(null);
      const plate = this.#plates.get(this.#local.continent);
      if (plate && !plate.missing) this.#light(".azeroth-map-hot", plate, null, HOVER_ALPHA);
    });

    // On the VIEWPORT, which a render replaces, never on the base: the base
    // sits in the kept stage (`#keepStage`), so a listener bound to it on
    // every render would pile up one reset a render.
    viewport.addEventListener("dblclick", event => {
      if (event.target.closest?.(".azeroth-map-base")) this.#resetView();
    });
  }

  /** A plate event, shaped the way `regionAtPoint` wants it. */
  #plateEvent(event) {
    return {
      clientX: event.clientX,
      clientY: event.clientY,
      currentTarget: this.element.querySelector(".azeroth-map-base")
    };
  }

  /** Light the region under the cursor and name it. */
  async #hoverAt(event) {
    const key = await this.regionAtPoint(this.#plateEvent(event));
    if (key === this.#local.hovered) return;
    this.#local.hovered = key;
    this.#showHoverLabel(key);
    const plate = await this.#plate(this.#local.continent);
    if (plate && !plate.missing) this.#light(".azeroth-map-hot", plate, key, HOVER_ALPHA);
  }

  #showHoverLabel(key) {
    const label = this.element?.querySelector(".azeroth-map-hover");
    if (!label) return;
    const region = regionOf(key);
    label.textContent = region ? region.name : "";
    label.hidden = !region;
  }

  async #selectAt(event) {
    // MARKING A SETTLEMENT TAKES THE CLICK. While a settlement is waiting for
    // a place, the next click on the plate is where it goes — anywhere at all,
    // including outside its own region, because a harbour or a watchpost is
    // not always inside the province that claims it.
    if (this.#local.placing) {
      await this.#placePin(event);
      return;
    }
    const key = await this.regionAtPoint(this.#plateEvent(event));
    if (!key) return;
    this.#local.selected = key;
    await this.render();
  }

  /** Drop the waiting settlement where the plate was clicked. */
  async #placePin(event) {
    const surface = this.element.querySelector(".azeroth-map-base");
    const box = surface?.getBoundingClientRect();
    if (!box?.width || !box?.height) return;
    const x = Number(((event.clientX - box.left) / box.width).toFixed(4));
    const y = Number(((event.clientY - box.top) / box.height).toFixed(4));
    if (x < 0 || y < 0 || x > 1 || y > 1) return;
    const { key, name } = this.#local.placing;
    this.#local.placing = null;
    await setMapState(setSettlementLink(this.world, key, name, { pin: [x, y] }));
    await this.render();
  }

  /**
   * Every `data-map` control, on `change`.
   *
   * NOT `data-action`: the actions map fires on click alone, so a select or a
   * textarea wired that way looks connected and saves nothing.
   */
  async #readForm(el) {
    if (!game.user?.isGM) return;
    const kind = el.dataset.map;
    const key = el.dataset.region;
    const name = el.dataset.settlement;

    if (kind === "note" && key) {
      await setMapState(setNote(this.world, key, el.value));
      return;
    }
    if (kind === "hideByDefault") {
      await setMapState(setHideByDefault(this.world, el.checked));
      await this.render();
      return;
    }
    if ((kind === "scene" || kind === "journal") && key) {
      const value = el.value || null;
      const world = name
        ? setSettlementLink(this.world, key, name, { [kind]: value })
        : setLink(this.world, key, { [kind]: value });
      await setMapState(world);
      await this.render();
    }
  }

  /* -------------------------------------------- */
  /*  Actions                                      */
  /* -------------------------------------------- */

  static async #onContinent(event, target) {
    this.#local.continent = target.dataset.continent;
    this.#local.selected = null;
    await this.render();
  }

  static async #onSelect(event, target) {
    this.#local.selected = target.dataset.region;
    await this.render();
  }

  static async #onSetControl(event, target) {
    if (!game.user?.isGM) return;
    const { region, control } = target.dataset;
    await setMapState(setControl(this.world, region, control, { by: game.user.id }));
  }

  static async #onMoveParty(event, target) {
    if (!game.user?.isGM) return;
    await setMapState(setParty(this.world, target.dataset.region));
  }

  static async #onClearParty() {
    if (!game.user?.isGM) return;
    await setMapState(setParty(this.world, null));
  }

  /**
   * Open the region's own page in the rules journal. Resolved by NAME rather
   * than by a stored id, so the two parsers stay independent — `rules-journal`
   * owns those ids and this window has no business knowing them.
   */
  static async #onReadEntry(event, target) {
    const region = regionOf(target.dataset.region);
    if (!region) return;

    // THE WORLD'S COPY FIRST. Once the book has been imported into the
    // Journals tab, opening the compendium copy instead would hand the reader
    // a second, read-only document that none of their notes are on.
    let journal = worldChapterNamed(region.chapter);
    if (!journal) {
      const pack = game.packs.get("azeroth-rpg.rules");
      const entry = pack?.index.find(e => e.name?.toUpperCase().includes(region.chapter));
      if (entry) journal = await pack.getDocument(entry._id);
    }
    if (!journal) return;

    const page = journal.pages?.find(p => p.name?.replace(/^\d+\.\s*/, "") === region.name);
    journal.sheet.render({ force: true, ...(page ? { pageId: page.id } : {}) });
  }

  static async #onToggleWide() {
    this.#local.wide = !this.#local.wide;
    await this.render();
    await new Promise(resolve => requestAnimationFrame(resolve));
    this.#refit();
  }

  static async #onToggleEdit() {
    if (!game.user?.isGM) return;
    this.#local.editing = !this.#local.editing;
    if (!this.#local.editing) this.#local.placing = null;
    await this.render();
  }

  /** Look at the map the way a player does, without changing anything. */
  static async #onTogglePreview() {
    if (!game.user?.isGM) return;
    this.#local.preview = !this.#local.preview;
    await this.render();
  }

  static async #onShowRegion(event, target) {
    if (!game.user?.isGM) return;
    const { region, shown } = target.dataset;
    await setMapState(setRegionVisible(this.world, region, shown === "true"));
    await this.render();
  }

  static async #onShowField(event, target) {
    if (!game.user?.isGM) return;
    const { region, field, shown } = target.dataset;
    await setMapState(setFieldVisible(this.world, region, field, shown === "true"));
    await this.render();
  }

  static async #onShowSettlement(event, target) {
    if (!game.user?.isGM) return;
    const { region, settlement, shown } = target.dataset;
    await setMapState(setSettlementVisible(this.world, region, settlement, shown === "true"));
    await this.render();
  }

  static async #onShowAllSettlements(event, target) {
    if (!game.user?.isGM) return;
    const { region, shown } = target.dataset;
    await setMapState(setAllSettlementsVisible(this.world, region, shown === "true"));
    await this.render();
  }

  /** Arm the next click on the plate to place this settlement. */
  static async #onMarkSettlement(event, target) {
    if (!game.user?.isGM) return;
    const { region, settlement } = target.dataset;
    const armed = this.#local.placing;
    this.#local.placing = (armed?.key === region && armed?.name === settlement)
      ? null
      : { key: region, name: settlement };
    await this.render();
  }

  static async #onClearPin(event, target) {
    if (!game.user?.isGM) return;
    const { region, settlement } = target.dataset;
    await setMapState(setSettlementLink(this.world, region, settlement, { pin: null }));
    await this.render();
  }

  /** Open whatever a region or a settlement is linked to. */
  static async #onOpenLink(event, target) {
    const doc = await fromUuid(target.dataset.uuid);
    if (!doc) return ui.notifications?.warn(game.i18n.localize("AZEROTH.Map.LinkGone"));
    // A Scene is VIEWED, not activated: activating pulls the whole table onto
    // it, which is the GM's call to make deliberately and never a side effect
    // of reading the map.
    if (doc instanceof Scene) await doc.view();
    else doc.sheet?.render({ force: true });
  }

  /** A pin on the plate opens its Scene, else its Journal, else its region. */
  static async #onOpenPin(event, target) {
    const { region, settlement } = target.dataset;
    const mark = settlementLink(this.world, region, settlement);
    const uuid = mark.scene ?? mark.journal ?? null;
    if (uuid) {
      const doc = await fromUuid(uuid);
      if (doc instanceof Scene) return doc.view();
      if (doc) return doc.sheet?.render({ force: true });
    }
    this.#local.selected = region;
    await this.render();
  }

  static #onZoomIn() { this.#zoomBy(ZOOM.step); }

  static #onZoomOut() { this.#zoomBy(1 / ZOOM.step); }

  static #onZoomFit() { this.#resetView(); }

  static async #onReset() {
    if (!game.user?.isGM) return;
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: game.i18n.localize("AZEROTH.Map.Reset") },
      content: `<p>${game.i18n.localize("AZEROTH.Map.ResetConfirm")}</p>`
    });
    if (!ok) return;
    const world = this.world;
    await setMapState({ ...world, control: {} });
  }

}
