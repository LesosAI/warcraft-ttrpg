/**
 * **THE LOOK OF A REGION, AS CORE'S OWN ENVIRONMENT FIELDS** (D-2595 to D-2598). Pure: no Foundry import.
 *
 * Twelve presets fill the ten numbers core's Environment tab holds, five by day (`environment.base`)
 * and five in the dark (`environment.dark`). Core's ambience filter draws them (14.367, read off
 * `client/canvas/rendering/filters/environment.mjs`), over the map and the tokens alike:
 *
 *   - `hue`         0 to 1 round the colour wheel; written in degrees here
 *   - `intensity`   0 to 1, how much of a pixel becomes that hue at its own brightness. **Squared**, so
 *                   0.5 is a quarter of the way and 1 is one flat colour
 *   - `luminosity`  -1 to 1; a gain on the brightness, 1.2 times the number above 0 and 0.8 below
 *   - `saturation`  -1 (grey) to 1 (double)
 *   - `shadows`     0 to 1; deepens what is already nearly black and touches nothing else
 *
 * The dark five are mixed in by how dark each spot is, where core's `cycle` box is ticked.
 *
 * **A preset is a starting point and never a rule.** Choosing one fills the open form; what the GM then
 * changes on the Environment tab is the GM's, and nothing here is read again until the GM chooses again.
 *
 * A scene's record is `flags.azeroth-rpg.mood`: `{preset, strength, was}`, where `was` is the
 * environment from before the first preset, for None to put back.
 */

/** Core's slider step on every field but the hue: a value off it would move on the next save. */
export const MOOD_STEP = 0.05;

/** What each field may hold, as core's schema has it. */
export const MOOD_RANGES = Object.freeze({
  hue: Object.freeze([0, 1]), intensity: Object.freeze([0, 1]), luminosity: Object.freeze([-1, 1]),
  saturation: Object.freeze([-1, 1]), shadows: Object.freeze([0, 1])
});
export const MOOD_FIELDS = Object.freeze(Object.keys(MOOD_RANGES));

/** A scene with no preset: core's own defaults. Strength works outward from here, so a light night stays a night. */
const PLAIN = Object.freeze({
  base: Object.freeze({ hue: 0, intensity: 0, luminosity: 0, saturation: 0, shadows: 0 }),
  dark: Object.freeze({ hue: 257 / 360, intensity: 0, luminosity: -0.25, saturation: 0, shadows: 0 })
});

/** How far a preset is taken from the plain scene. */
export const MOOD_STRENGTHS = Object.freeze({ light: 0.6, medium: 1, strong: 1.4 });
export const DEFAULT_STRENGTH = "medium";

const row = ([hue, intensity, luminosity, saturation, shadows]) =>
  Object.freeze({ hue: hue / 360, intensity, luminosity, saturation, shadows });
const mood = (base, dark) => Object.freeze({ base: row(base), dark: row(dark) });

/** At medium: `[hue in degrees, intensity, luminosity, saturation, shadows]`, by day and in the dark. */
export const SCENE_MOODS = Object.freeze({
  goldenWoods: mood([34, 0.6, 0.1, 0.2, 0.1], [38, 0.6, -0.15, 0.1, 0.1]),
  snowAndPine: mood([208, 0.6, 0.15, -0.55, 0], [212, 0.6, -0.1, -0.5, 0]),
  hauntedWood: mood([270, 0.4, -0.3, -0.6, 0.5], [262, 0.5, -0.45, -0.7, 0.5]),
  plaguedLand: mood([48, 0.6, -0.1, -0.4, 0.2], [60, 0.6, -0.3, -0.5, 0.2]),
  deepJungle: mood([140, 0.5, -0.25, 0.3, 0.7], [155, 0.6, -0.45, 0.2, 0.6]),
  redDust: mood([18, 0.6, 0.05, 0.1, 0.25], [16, 0.55, -0.25, 0, 0.3]),
  desertGlare: mood([44, 0.6, 0.25, -0.5, 0], [44, 0.4, -0.05, -0.6, 0]),
  ashAndEmber: mood([8, 0.55, -0.35, -0.25, 0.8], [4, 0.6, -0.5, -0.2, 0.8]),
  moonlitForest: mood([255, 0.55, -0.1, 0.1, 0.2], [246, 0.65, -0.2, 0.1, 0.2]),
  felTouched: mood([82, 0.7, -0.05, 0.2, 0.6], [92, 0.7, -0.25, 0.2, 0.5]),
  drownedMarsh: mood([180, 0.5, -0.15, -0.45, 0.25], [186, 0.6, -0.35, -0.45, 0.3]),
  underTheMountain: mood([30, 0.7, -0.45, -0.2, 1], [26, 0.7, -0.6, -0.1, 1])
});

const HALVES = Object.freeze(["base", "dark"]);
const has = (o, k) => o !== null && typeof o === "object" && Object.hasOwn(o, k);
const onStep = n => Number((Math.round(n / MOOD_STEP) * MOOD_STEP).toFixed(2));
const within = (field, n) => Math.min(MOOD_RANGES[field][1], Math.max(MOOD_RANGES[field][0], n));

/** One field at a strength. The hue is the region's own; intensity is drawn squared, so it moves by the root. */
function atStrength(field, value, plain, k) {
  if (field === "hue") return value;
  if (field === "intensity") return within(field, onStep(value * Math.sqrt(k)));
  return within(field, onStep(plain + (value - plain) * k));
}

/**
 * What a preset writes in core's fields, or null for None or a name nothing answers to. `cycle` comes
 * on with it, because core draws the dark five only while that box is ticked.
 *
 * @param {string} preset
 * @param {string} [strength]
 * @returns {{cycle: true, base: object, dark: object}|null}
 */
export function moodEnvironment(preset, strength = DEFAULT_STRENGTH) {
  if (!has(SCENE_MOODS, preset)) return null;
  const k = has(MOOD_STRENGTHS, strength) ? MOOD_STRENGTHS[strength] : MOOD_STRENGTHS[DEFAULT_STRENGTH];
  const half = side => Object.fromEntries(MOOD_FIELDS.map(f => [f, atStrength(f, SCENE_MOODS[preset][side][f], PLAIN[side][f], k)]));
  return { cycle: true, base: half("base"), dark: half("dark") };
}

/** The part of a scene's environment a preset writes over, copied. */
export function moodFieldsOf(environment = {}) {
  const half = side => Object.fromEntries(MOOD_FIELDS.map(f => [f, environment[side]?.[f] ?? PLAIN[side][f]]));
  return { cycle: environment.cycle !== false, base: half("base"), dark: half("dark") };
}

/**
 * The same picture. **A hue under no intensity is no colour**: core's Reset leaves that slider disabled,
 * a disabled field is never submitted, and the hue the preset wrote stays on the scene behind it.
 */
const same = (a, b) => HALVES.every(side => MOOD_FIELDS.every(f => Math.abs(a[side][f] - b[side][f]) < 1e-6
  || (f === "hue" && a[side].intensity === 0 && b[side].intensity === 0)));

/**
 * Which preset and strength the row shows: the stored ones. **None where every field stands at core's
 * default**: core's own Reset draws the form again over such fields with the flag still in place, and a
 * row that named a preset there would name one nobody can see, and save it.
 */
export function shownMood({ mood: flag, environment } = {}) {
  const strength = has(MOOD_STRENGTHS, flag?.strength) ? flag.strength : DEFAULT_STRENGTH;
  const named = has(SCENE_MOODS, flag?.preset) && !same(moodFieldsOf(environment), PLAIN);
  return { preset: named ? flag.preset : "", strength };
}

/**
 * **WHAT A SAVED PRESET LEAVES BEHIND.** The first one keeps a copy of the environment it writes over; a
 * second leaves that copy alone; None drops it, so the next first preset copies afresh.
 *
 * **None over fields core's Reset has cleared keeps it**: the row reads None there without anybody
 * having chosen it, and that copy is the only record of the scene's own colours. Choosing a preset and
 * then None still puts them back; colours set by hand over the cleared fields let it go.
 *
 * @param {object} o
 * @param {object} o.mood         the stored flag
 * @param {object} o.environment  the stored environment, before this write
 * @param {object} [o.saved]      the environment as this write leaves it
 * @param {object} o.asked        the flag the update names
 * @returns {{keep: object}|{forget: true}|null}
 */
export function judgeMoodUpdate({ mood: flag, environment, saved = environment, asked } = {}) {
  const chosen = has(asked, "preset");
  if (has(SCENE_MOODS, chosen ? asked.preset : flag?.preset)) return chosen && !flag?.was ? { keep: moodFieldsOf(environment) } : null;
  if (!flag?.was) return null;
  const cleared = same(moodFieldsOf(saved), PLAIN) && !same(flag.was, PLAIN);
  return cleared ? null : { forget: true };
}
