/**
 * **THE VOIDCALLER'S MURMUR** (02 §7, the Voidcaller's *Murmur and the Void* section; the signed-off review
 * page of 2026-12-15, D-2254). Pure: no Foundry imports (CLAUDE.md §3).
 *
 * The page, verbatim:
 *
 * > **Gaining Murmur.** At the start of each of your turns in a fight, gain 2 Murmur, whether or not you
 * > act. You gain Murmur in no other way unless a feature or talent says so. Hitting, scoring SL 2 and
 * > winning an Opposed Test give you none.
 * >
 * > **Your cap.** Your Murmur is capped at 6.
 * >
 * > **Losing Murmur.** Your Murmur empties when you take a Critical Injury, when you finish a Short Rest or
 * > a Long Rest, and when you take the **Guard** action; you keep it from one fight to the next.
 * >
 * > **Spending Murmur.** You spend Murmur only where a feature or talent says to spend it. It never pays
 * > for a spell, for **Parry** or for a maneuver.
 * >
 * > **Brimming.** When a gain would take your Murmur past its cap, it rises to the cap and the rest is
 * > lost. Then make a Spirit Resilience Test against DC 10 plus twice your tier. On a failure, you have no
 * > Reaction until the start of your next turn. Brimming asks for this Test once a round at most.
 * >
 * > **Listening Too Long.** When you finish a Long Rest, if you failed a Test **Brimming** asked for since
 * > your last Long Rest, make a Spirit Resilience Test against DC 12 plus the number of those failures. On
 * > a failure, gain 1 Void for each of those failures. On a success, gain none.
 *
 * Where each rule lives:
 *
 * - **Kept between fights; emptied by a Critical Injury, both rests and Guard**: `kept-pools.mjs
 *   #EMPTIED_BY.murmur` names all four, so a fight's start and end leave it and `momentumAfter` and
 *   `lossOnGuard` empty it. It is NOT in `momentum.mjs#GUARD_KEEPS`.
 * - **Named gains only**: `named-gains.mjs#MURMUR_GAIN_SOURCES` (`turn`, `voicesFeed`, `devouringDark`,
 *   `hand`, `refund`); `runes.mjs#NO_UNIVERSAL_GAINS` keeps 05 §11's hit, SL 2 and Opposed gains off it.
 * - **Pays nothing by kind**: `essence.mjs#paysByKind` answers false for every kind, as it does for
 *   Essence, so Parry, a maneuver and *any Momentum* never reach it; a feature or talent that names
 *   Murmur still finds it by name.
 * - **Brimming**: `murmurGain` says how much was lost past the cap; `documents/pool-writes.mjs#adjustPool`
 *   puts `overflow` and `brimming` in its result, and the class team's door asks the Spirit Test
 *   (`brimmingDC`), once a round (`BRIMMING_MARK` on the round's record).
 */

/** The Momentum pool's key (`AZEROTH.momentumTypes`). */
export const MURMUR = "murmur";

/** The class's identifier (`CLASS_ORDER`). */
export const VOIDCALLER = "voidcaller";

/** *Your Murmur is capped at 6.* */
export const MURMUR_CAP = 6;

/** *At the start of each of your turns in a fight, gain 2 Murmur*. */
export const MURMUR_TURN_GAIN = 2;

/** *DC 10 plus twice your tier*. */
export const BRIMMING_DC_BASE = 10;
export const BRIMMING_DC_PER_TIER = 2;

/** *DC 12 plus the number of those failures*. */
export const LISTENING_DC_BASE = 12;

/** The once-a-round mark Brimming's Test takes on the round's record (`identifier:N`'s shape). */
export const BRIMMING_MARK = "brimming";

/** The actor flag the failures since the last Long Rest are counted under (Listening Too Long). */
export const BRIMMING_FAILURES_FLAG = "brimmingFailures";

const int = v => Math.trunc(Number(v)) || 0;

/**
 * **A MURMUR GAIN AND WHAT SPILLS** (*When a gain would take your Murmur past its cap, it rises to the cap
 * and the rest is lost*). `value` is what the pool holds after the gain, `lost` what went past the cap, and
 * `brimming` whether the gain would have taken the pool past its cap - true even where the pool already
 * stood at the cap, since a gain of 2 at 6 is a gain past it. A gain of 0 or less spills nothing.
 *
 * @param {{held?: number, gain?: number, cap?: number}} o
 * @returns {{value: number, gained: number, lost: number, brimming: boolean}}
 */
export function murmurGain({ held = 0, gain = 0, cap = MURMUR_CAP } = {}) {
  const h = Math.max(0, int(held));
  const g = Math.max(0, int(gain));
  const c = Math.max(0, int(cap));
  const raised = h + g;
  const value = g > 0 ? Math.max(h, Math.min(c, raised)) : h;
  const lost = g > 0 ? Math.max(0, raised - Math.max(c, h)) : 0;
  return { value, gained: value - h, lost, brimming: lost > 0 };
}

/**
 * **WHAT A GAIN SPILLS PAST A CAP**, for any pool: the points a rise of `delta` from `before` would put
 * above `cap` (never above what is already held, so a pool above its cap spills the whole gain). 0 for a
 * fall or no change. `documents/pool-writes.mjs#adjustPool` reports it on every write; only Murmur's
 * Brimming reads it today.
 *
 * @param {{before?: number, delta?: number, cap?: number}} o
 * @returns {number}
 */
export function overflowOf({ before = 0, delta = 0, cap = null } = {}) {
  const d = int(delta);
  if (d <= 0) return 0;
  const c = Number.isFinite(Number(cap)) && cap !== null ? int(cap) : Infinity;
  const b = Math.max(0, int(before));
  return Math.max(0, b + d - Math.max(c, b));
}

/** Brimming's Spirit Resilience Test DC: 10 plus twice the tier (12, 14, 16, 18). */
export function brimmingDC(tier = 1) {
  const t = Math.max(1, Math.min(4, int(tier) || 1));
  return BRIMMING_DC_BASE + BRIMMING_DC_PER_TIER * t;
}

/**
 * **WHETHER BRIMMING ASKS FOR ITS TEST NOW** (*once a round at most*): a gain that spilled, and no Test
 * asked this round. Out of a fight there is no round, so each spill asks (`round` null).
 *
 * @param {{brimming?: boolean, askedThisRound?: boolean}} o
 * @returns {boolean}
 */
export function brimmingAsks({ brimming = false, askedThisRound = false } = {}) {
  return brimming === true && askedThisRound !== true;
}

/**
 * **LISTENING TOO LONG** (at the end of a Long Rest): with one or more Brimming failures since the last
 * Long Rest, a Spirit Resilience Test against DC 12 plus the failures, and on a failure 1 Void for each.
 * With none, no Test.
 *
 * @param {number} failures
 * @returns {{asks: boolean, dc: number|null, voidOnFailure: number}}
 */
export function listeningTooLong(failures = 0) {
  const n = Math.max(0, int(failures));
  if (!n) return { asks: false, dc: null, voidOnFailure: 0 };
  return { asks: true, dc: LISTENING_DC_BASE + n, voidOnFailure: n };
}
