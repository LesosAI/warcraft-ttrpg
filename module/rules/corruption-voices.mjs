/**
 * **CORRUPTION VOICES** (D-2541): a corrupted player character says a line aloud, from a d100 table
 * for the track and the highest threshold it has crossed. Pure law, no Foundry: the clock and the
 * speech are `effects/corruption-voices.mjs`, the lines are `docs/design/CORRUPTION-VOICES.md`
 * rendered to the `corruption-voices` RollTable pack.
 *
 * The lead (2026-12-19): *"Randomly when the game is not paused, I'd like Players to say something in
 * the chat from a random d100 table"*, *"Each tier would have it's own table per corruption type"*, and
 * *"I think we should have one of these spoken after a player takes a short or long rest"*.
 *
 * Nine tables: 5, 10 and 15 on each of 10's three tracks. A track at 20 reads its 15 table, because
 * `highestThreshold(20)` is 15. Tracks are never summed (`rules/corruption.mjs`).
 */

import { TRACKS, highestThreshold } from "./corruption.mjs";

/** The pack the nine tables live in. */
export const VOICE_PACK = "azeroth-rpg.corruption-voices";

/** The flag a spoken line's message carries, so a hook or a test can find it. */
export const VOICE_KIND = "corruptionVoice";

/** How often the timer has a character speak: a mean wait in milliseconds, or null for never. */
export const FREQUENCIES = Object.freeze({
  off: null,
  rare: 10 * 60 * 1000,
  occasional: 5 * 60 * 1000,
  frequent: 2 * 60 * 1000
});
export const DEFAULT_FREQUENCY = "rare";

/** No two timer lines within this long of each other, across the whole party. */
export const QUIET_GAP_MS = 2 * 60 * 1000;

/** How often the clock looks. Only unpaused time is counted toward a line. */
export const TICK_MS = 15 * 1000;

/** The key a table is found by: `fel:10`. */
export function voiceKey(track, threshold) {
  return `${track}:${threshold}`;
}

/**
 * The tracks a character has crossed a threshold on, each at its highest threshold, in TRACKS order.
 *
 * @param {Record<string, number>} corruption  `{fel, void, undeath}`, Fel already read through `felFor`
 * @returns {Array<{track: string, threshold: number}>}
 */
export function voicesFor(corruption = {}) {
  const out = [];
  for (const track of TRACKS) {
    const threshold = highestThreshold(Number(corruption?.[track]) || 0);
    if (threshold !== null) out.push({ track, threshold });
  }
  return out;
}

/** The mean wait for a setting value, or null where the timer is off or the value is not known. */
export function meanWaitFor(setting) {
  return Object.hasOwn(FREQUENCIES, setting) ? FREQUENCIES[setting] : null;
}

/**
 * Whether a line is said in this slice of time: `1 - exp(-elapsed / mean)`, so the chance is fair
 * however long the slice, and a long stretch of unpaused time is a wait of `mean` on average.
 *
 * @param {{elapsedMs: number, meanMs: number|null, random?: () => number}} o
 */
export function speaksNow({ elapsedMs, meanMs, random = Math.random }) {
  const elapsed = Number(elapsedMs);
  const mean = Number(meanMs);
  if (!(elapsed > 0) || !(mean > 0)) return false;
  return random() < 1 - Math.exp(-elapsed / mean);
}

/** Whether the party-wide gap still holds: a line was said less than `gapMs` ago. */
export function quietHolds({ lastAt, now, gapMs = QUIET_GAP_MS }) {
  if (lastAt === null || lastAt === undefined || !Number.isFinite(Number(lastAt))) return false;
  return Number(now) - Number(lastAt) < gapMs;
}

/** One of the list, uniformly, or null for an empty list. */
export function pickOne(list, random = Math.random) {
  if (!list?.length) return null;
  const i = Math.min(list.length - 1, Math.floor(random() * list.length));
  return list[i];
}

/**
 * Whether a creature may speak at all: a character with a player owner, not hidden, and crossed on
 * at least one track. The timer also asks that it be above 0 Health; a rest does not, because a
 * character at 0 cannot rest.
 *
 * @param {{type: string, hasPlayerOwner: boolean, hidden?: boolean, health?: number|null,
 *   voices: Array, timer?: boolean}} o
 */
export function mayVoice({ type, hasPlayerOwner, hidden = false, health = null, voices, timer = false }) {
  if (type !== "character" || hasPlayerOwner !== true || hidden === true) return false;
  if (!voices?.length) return false;
  if (timer && health !== null && !(Number(health) > 0)) return false;
  return true;
}

/**
 * Whether a finished rest is followed by a line (the lead: *"after a player takes a short or long
 * rest"*). The rest's own setting decides, not the timer's frequency: a table that turns the timer off
 * may still want the rest line. MY READING: the pause and the timer's gap do not apply, since a table
 * is often paused to rest.
 */
export function restVoiceDue({ enabled, ...who }) {
  return enabled === true && mayVoice({ ...who, timer: false });
}
