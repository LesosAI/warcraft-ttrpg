/**
 * **AN INSTANT AREA SPELL PLAYS ON THE CREATURES ITS CAST RECORDED** (D-2532; the lead:
 * *"cinderburst is missing animation and sound"*, then, asked whether the area was placed:
 * *"No, never placed it"*). Pure: no Foundry imports.
 *
 * An instant area spell's row cues only on its placed Region (`trigger: "region"`). The card
 * resolves an instant spell without a Region: the Resist rows and the Apply read the creatures
 * the cast recorded, and Place area changes nothing the rules read. So a table that resolves
 * Cinderburst from its card and never places the area saw and heard nothing.
 *
 * `withTargetsAtCast(row)` gives each such row a `cast` cue built from its own `region` cue:
 *
 * - **A cast that recorded targets plays the burst on them at cast**, a circle's picture on
 *   each creature and a cone's or a line's stretched from the caster to the first creature,
 *   with the row's own sound.
 * - **Its placed area then plays nothing** (`regionUnlessTargets`, read by
 *   `animation.mjs#planSpell` as `recorded-targets`), so the burst is never played twice. The
 *   rule is the `cast|effect` fallback's, turned round.
 * - **A cast that recorded no target plays at the placed area**, as it always did.
 *
 * A spell whose area lasts (a timed or sustained area, a tick, Difficult ground) is not on the
 * list: its Region is what the rules read, so the table places it and its cue already plays.
 * `instant-area-animations.test.mjs` holds the list to the spells pack both ways.
 */

/**
 * Every spell whose Target line is an area, whose duration is Instant, and whose row cues only
 * on its placed Region. Sorted. The census in the test fails a spell the pack adds to that shape
 * and this list lacks, and a name here that no longer has that shape.
 */
export const INSTANT_AREA_SPELLS = Object.freeze([
  "absolute-zero", "bloodboil", "carrion-swarm", "cinderburst", "condemnation", "cone-of-cold",
  "deliverance", "flame-burst", "flamestrike", "grave-tide", "gust-of-wind", "halt", "hellquake",
  "howling-blast", "ice-barrage", "icefall", "ley-rift", "ley-storm", "manastorm", "mass-dispel",
  "mind-sear", "necrotic-nova", "plague-wind", "rain-of-chaos", "restoration", "rimeburst",
  "sand-breath", "scour", "shadow-wave", "the-fifth-light", "void-eruption", "void-tide", "wildfire"
]);

/** The placements that draw on a placed Region, and nowhere else. */
const REGION_PLACES = Object.freeze(["region", "region-scatter", "region-cone", "region-line"]);

/** The keys that size or bind a picture to a Region; meaningless on a token. */
const REGION_ONLY_KEYS = Object.freeze(["area", "mask", "below", "travel", "count", "stagger"]);

/** A region step redrawn for the cast: on each target, or from the caster to the first one. */
function atTargets(step) {
  if (step?.kind !== "effect" || !REGION_PLACES.includes(step.place)) return step;
  const out = { ...step };
  for (const key of REGION_ONLY_KEYS) delete out[key];
  // A cone or a line spreads from the caster (07 §9): drawn as a stretch to the first creature.
  if (step.place === "region-cone" || step.place === "region-line") {
    return Object.freeze({ ...out, place: "source>target", travel: "stretch" });
  }
  return Object.freeze({ ...out, place: "targets", scale: 1 });
}

/**
 * The row with its `region` cue copied to a `cast` cue on the recorded targets, marked so a
 * placed area plays only where the cast recorded none. A row that already cues at cast, has no
 * `region` cue or carries a `reason` comes back unchanged.
 *
 * @param {{cues?: Array<{trigger: string, steps: object[]}>, reason?: string}} row
 */
export function withTargetsAtCast(row) {
  if (!row || row.reason) return row;
  const cues = row.cues ?? [];
  if (cues.some(c => String(c.trigger).split("|").includes("cast"))) return row;
  const region = cues.filter(c => c.trigger === "region");
  if (!region.length) return row;
  const cast = region.map(c => Object.freeze({ trigger: "cast", steps: Object.freeze(c.steps.map(atTargets)) }));
  return Object.freeze({ ...row, cues: Object.freeze([...cast, ...cues]), regionUnlessTargets: true });
}

/**
 * A spell table with every `INSTANT_AREA_SPELLS` row given its cast cue. A name the table lacks
 * is skipped here; the test catches it.
 */
export function withInstantAreaCasts(table) {
  const out = { ...table };
  for (const id of INSTANT_AREA_SPELLS) if (Object.hasOwn(out, id)) out[id] = withTargetsAtCast(out[id]);
  return out;
}
