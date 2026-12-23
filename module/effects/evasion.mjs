/**
 * **02's EVASION, READ OFF THE CARD THAT ASKED FOR THE TEST** (*On a successful Reflex Resilience Test from an attack
 * or spell, you instead take no damage*; the Rogue, Druid and Ranger rework, 0.20.0).
 *
 * One reading for three askers: the card's Apply (`dice/chat.mjs#applyDamageToTargets`, which lands nothing), the
 * card's own words beside the recorded Test, and the picture (`animation/records.mjs#evasionRecords`). The judgement is
 * `rules/rogue-rework.mjs#evasionSpares`; this reads the documents for it, and nothing here touches Foundry at import.
 */

import { resistRecordOn } from "../rules/resisted.mjs";
import { EVASION, evasionSpares } from "../rules/rogue-rework.mjs";

/**
 * Whether Evasion spares this creature the damage of this card: it holds the feature, the card's damage halves on a
 * pass, and the Reflex Test THIS card recorded for it passed. The Resilience is read off the Test's own roll
 * (`roll.options.resilience`), as Nine Lives reads it.
 *
 * @param {Actor|null} actor  the creature the damage would land on
 * @param {object} flags  the card's `flags["azeroth-rpg"]`
 * @param {object|null} ref  the card row, a recorded Test, or a token's ids
 * @returns {boolean}
 */
export function evasionFor(actor, flags = {}, ref = null) {
  if (actor?.hasFeature?.(EVASION.feature) !== true || flags?.halfOnPass !== true) return false;
  const record = resistRecordOn(flags.resists ?? null, ref);
  const result = record?.resultId ? globalThis.game?.messages?.get?.(record.resultId) ?? null : null;
  return evasionSpares({
    holds: true, halfOnPass: true, success: record?.success ?? null,
    resilience: result?.rolls?.[0]?.options?.resilience ?? null
  });
}
