/**
 * **THE POTION OF PETRIFICATION'S REFUSALS, SAID IN WORDS** (08 §12; D-2553). The law is
 * `rules/petrification.mjs`; this is the one place a refusal is said, so every door that asks it
 * says the same words. Every caller asks BEFORE anything is spent.
 */
import { petrifiedRefusal } from "../rules/petrification.mjs";

/**
 * The refusal one operation meets on a petrified creature, said, or false.
 *
 * @param {Actor|null} actor
 * @param {string} op  `rules/petrification.mjs#PETRIFIED_OPS`
 * @param {{quiet?: boolean}} [options]
 * @returns {boolean}
 */
export function refusePetrified(actor, op, { quiet = false } = {}) {
  if (!actor?.effects) return false;
  const reason = petrifiedRefusal(actor.effects, op, globalThis.game?.time?.worldTime ?? null);
  if (!reason) return false;
  if (!quiet) globalThis.ui?.notifications?.warn(globalThis.game?.i18n?.format(reason, { name: actor.name ?? "" }) ?? reason);
  return true;
}
