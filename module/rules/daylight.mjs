/**
 * **DAY AND NIGHT ON A SCENE THAT FOLLOWS THE CLOCK** (D-2589, D-2590). Pure: no Foundry import.
 *
 * The world's clock already moves with a rest, a fight and the GM's Advance Time macro (D-2241).
 * This file says how dark each second of the day is, which part of the day it is, whether a step is
 * worth writing, and what an update to a scene means for a scene that follows the clock.
 *
 * The hours are the tool's reading (D-2589): 05 and 09 print no sunrise or sunset.
 *
 * A scene's record is one flag, `flags.azeroth-rpg.clock`:
 *   - `follows`  the GM ticked the box
 *   - `held`     the darkness was changed by hand since, and stays as it is until the clock is resumed
 *   - `lit`      Global Illumination was written once and is the GM's from then on
 */

const HOUR = 3600;
const DAY = 24 * HOUR;

/** Dawn fades the dark out and dusk brings it in, in seconds of a day of 24 hours. */
export const DAWN = Object.freeze({ from: 5 * HOUR, to: 7 * HOUR });
export const DUSK = Object.freeze({ from: 19 * HOUR, to: 21 * HOUR });

/** The smallest change of darkness worth a write: a fight moves the clock six seconds a round. */
export const DARKNESS_STEP = 0.02;

/** The darkest a scene may be and still be lit everywhere: what the first tick writes. */
export const DAYLIGHT_LIMIT = 0.5;

/** How long the light takes to change on every client that is looking, in milliseconds. */
export const FADE_MS = 4000;

/** Core's own darkness slider rounds to this step, so a form hands back a rounded number. */
const SLIDER_STEP = 0.05;

export const PHASES = Object.freeze(["dawn", "day", "dusk", "night"]);

const clamp01 = n => Math.min(1, Math.max(0, n));
const wrap = s => ((Number(s) % DAY) + DAY) % DAY;
const along = (s, span) => clamp01((s - span.from) / (span.to - span.from));

/**
 * The second of a 24-hour day a clock reading stands at. A calendar with other hours is scaled, so
 * its noon is noon.
 *
 * @param {{hour?: number, minute?: number, second?: number}} time
 * @param {{hoursPerDay?: number, minutesPerHour?: number, secondsPerMinute?: number}} [days]
 */
export function secondsOfDay(time, { hoursPerDay = 24, minutesPerHour = 60, secondsPerMinute = 60 } = {}) {
  const whole = hoursPerDay * minutesPerHour * secondsPerMinute;
  const at = ((time?.hour ?? 0) * minutesPerHour + (time?.minute ?? 0)) * secondsPerMinute + (time?.second ?? 0);
  return whole > 0 ? wrap((at / whole) * DAY) : 0;
}

/** How dark it is outside, 0 (day) to 1 (night). */
export function darknessAt(seconds) {
  const s = wrap(seconds);
  if (s < DAWN.from || s >= DUSK.to) return 1;
  if (s < DAWN.to) return 1 - along(s, DAWN);
  return along(s, DUSK);
}

/** Which part of the day it is, one of `PHASES`. */
export function phaseOf(seconds) {
  const s = wrap(seconds);
  if (s < DAWN.from || s >= DUSK.to) return "night";
  if (s < DAWN.to) return "dawn";
  return s < DUSK.from ? "day" : "dusk";
}

/** Is a scene this dark a dark one? Half dark and more, where the first tick puts the daylight out. */
export const isDark = darkness => Number(darkness) >= DAYLIGHT_LIMIT;

/** Does the sun stand in the sky? The dial draws the sun or the moon off this. */
export const sunIsUp = seconds => !isDark(darknessAt(seconds));

/**
 * Is this change of darkness worth writing? A small step waits for the next one, but full day and
 * full night are always reached: a scene that stopped at 0.99 would keep a grey night until dawn.
 */
export function needsWrite(old, next) {
  if (!Number.isFinite(next)) return false;
  if (!Number.isFinite(old)) return true;
  if (old === next) return false;
  if (next === 0 || next === 1) return true;
  return Math.abs(next - old) >= DARKNESS_STEP - 1e-9;
}

/** A clean copy of a scene's record, everything off where it is absent. */
export function clockOf(flag) {
  return { follows: flag?.follows === true, held: flag?.held === true, lit: flag?.lit === true };
}

/** Does the clock write this scene's darkness now? A locked darkness is core's own answer. */
export const clockDrives = (flag, { locked = false } = {}) => {
  const clock = clockOf(flag);
  return clock.follows && !clock.held && !locked;
};

/** Did a form hand back the number the scene already holds, rounded to its slider's step? */
function isEcho(proposed, stored) {
  if (!Number.isFinite(proposed) || !Number.isFinite(stored)) return false;
  const rounded = Math.round(stored / SLIDER_STEP) * SLIDER_STEP;
  return Math.abs(proposed - stored) < 1e-6 || Math.abs(proposed - rounded) < 1e-6;
}

/**
 * What an open Scene Configuration holds and the scene does not: the environment fields whose value is
 * more than the stored one handed back rounded. Every one is a preview nobody has saved.
 *
 * @param {object} form    `{field: value}`, the form's environment, flat
 * @param {object} stored  the scene's own, flat
 * @returns {object}
 */
export function unsavedFields(form = {}, stored = {}) {
  return Object.fromEntries(Object.entries(form).filter(([key, value]) => {
    const was = stored[key];
    if (typeof value === "number" && typeof was === "number") return !(isEcho(value, was) || Math.abs(value - was) < 1e-3);
    return String(value ?? "") !== String(was ?? "");
  }));
}

const has = (o, k) => o !== null && typeof o === "object" && Object.hasOwn(o, k);

/**
 * What Global Illumination becomes the first time a scene follows the clock: on, and off again past
 * half dark. A value the same save changes by hand is the GM's and is left alone.
 *
 * @param {{enabled?: boolean, max?: number}} stored
 * @param {{enabled?: boolean, max?: number}} [asked]  what the same update names
 * @returns {{enabled?: boolean, max?: number}}
 */
export function firstLight(stored = {}, asked = {}) {
  const out = {};
  if (!has(asked, "enabled") || asked.enabled === stored.enabled) out.enabled = true;
  if (!has(asked, "max") || asked.max === stored.max) out.max = DAYLIGHT_LIMIT;
  return out;
}

/**
 * **WHAT AN UPDATE TO A SCENE MEANS FOR THE CLOCK.** Judged on the client that asks, before the
 * write, so what follows rides the same update.
 *
 * - **Ticking the box** starts the scene unheld, lights it the first time, and drops the darkness the
 *   form carried: the clock writes that next.
 * - **Unticking it** forgets the hold and leaves the darkness as it stands.
 * - **On a scene that already follows**, any darkness is a hand on the dial and holds the scene,
 *   whoever sent it and however near the stored one it is: core's day and night buttons, a macro.
 *   **The config form is the one exception**, because it sends its slider with every save, rounded: a
 *   write that names the box or the lock is the form's, and the number it only hands back is dropped.
 * - **Resuming** names `held: false` itself and is taken at its word.
 *
 * @param {object} o
 * @param {object} o.clock      the stored flag
 * @param {number} o.darkness   the stored darkness
 * @param {object} o.light      the stored `{enabled, max}` of Global Illumination
 * @param {object} o.changes    `{clock, darkness, light, locks}`: what the update names, absent where it does not
 * @returns {{clock: object|null, light: object|null, dropDarkness: boolean}}  what to merge into the update
 */
export function judgeSceneUpdate({ clock, darkness, light = {}, changes = {} } = {}) {
  const was = clockOf(clock);
  const asked = changes.clock ?? {};
  const follows = has(asked, "follows") ? asked.follows === true : was.follows;
  const nothing = { clock: null, light: null, dropDarkness: false };

  if (!follows) return was.follows ? { ...nothing, clock: { held: false } } : nothing;

  if (!was.follows) {
    return {
      clock: { held: false, lit: true },
      light: was.lit ? null : firstLight(light, changes.light),
      dropDarkness: has(changes, "darkness") && changes.locks !== true
    };
  }

  if (!has(changes, "darkness")) return nothing;
  if (has(asked, "held")) return nothing;
  const form = has(asked, "follows") || has(changes, "locks");
  if (form && isEcho(changes.darkness, darkness)) return { ...nothing, dropDarkness: true };
  return { ...nothing, clock: { held: true } };
}
