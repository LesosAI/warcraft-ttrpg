/**
 * The Voidcaller's Murmur at the table (02 §7; D-2254): *At the start of each of your turns in a fight, gain 2
 * Murmur, whether or not you act.* The law is `rules/murmur.mjs`; the write is the one pool door
 * (`documents/pool-writes.mjs#adjustPool`), named `turn` so `writePoolsNow` lets it through
 * (`rules/named-gains.mjs#MURMUR_GAIN_SOURCES`).
 *
 * Called by `AzerothCombat#_onStartTurn` on the active GM's client after the turn's refill. The answer is
 * `adjustPool`'s, whose `brimming` says a gain spilled past the cap: the Voidcaller's feature phase asks the
 * Spirit Resilience Test off it here (02's **Brimming**, once a round at most; `murmur.mjs#brimmingAsks`).
 */

import { MURMUR, MURMUR_TURN_GAIN } from "../rules/murmur.mjs";

/**
 * Give a creature holding Murmur its turn's 2. Answers the pool write's result, or null where the creature
 * holds no Murmur.
 *
 * @param {Actor|null} actor
 * @returns {Promise<object|null>}
 */
export async function murmurTurnStart(actor) {
  const pools = actor?.poolSnapshot?.() ?? [];
  if (!pools.some(p => p?.kind === "momentum" && p.name === MURMUR)) return null;
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  return adjustPool(actor, { kind: "momentum", name: MURMUR }, MURMUR_TURN_GAIN, { options: { murmurGain: "turn" } });
}
