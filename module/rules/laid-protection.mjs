/**
 * **07's HAND OF PROTECTION, READ OFF ITS OWN WORDS** (D-2232; the lead, 2026-12-06: *"Replace the two
 * spells for the paladin with new utility or party buff options that fit the lore and do something
 * different than the blessings."*). Pure: no Foundry imports (CLAUDE.md §3).
 *
 * *For the duration the target takes no Physical damage and cannot attack or cast.* One clause rides a
 * door that already exists, laid as a flag on the effect the spell card's Apply lays (`dice/chat.mjs`),
 * so the effect's own end - *until the end of your next turn*, the caster's
 * (`spell-effects.mjs#effectDuration`) - ends it with no path of its own:
 *
 * - **The target takes no Physical damage** is 08's Invulnerability Potion's rule (*physical damage does
 *   not reduce your Health*), and its carrier flag is the ONE door for it
 *   (`invulnerability-potion.mjs#INVULNERABILITY_POTION_FLAG`): the actor's damage door, Soul Link and the
 *   damage transfer all read it, and the character's and the creature's data add `physical` to Immune
 *   while it stands. The flag names its `source`, so the actor's notification names the spell and not
 *   the potion.
 *
 * Every other damage type and every condition still land (the potion's carrier bars neither), which the
 * entry says in words.
 *
 * **What stays the table's** (`PROTECTION_REASONS`): *cannot attack or cast* is the GM's to police (the
 * lead, 2026-12-06: *"You don't need to code enforce the protection hard stop, the GM can police that."*),
 * so no attack door and no cast door asks it; *One willing ally* names who may be the target, and
 * nothing at the Apply judges willingness; *the target may end the spell on its turn* is the owner
 * deleting the laid effect, which ends the protection at once.
 */

import { flatText } from "./spell-effects.mjs";
import { INVULNERABILITY_POTION_FLAG } from "./invulnerability-potion.mjs";

/** The clauses, as 07 writes them. */
const PHYSICAL = /\bthe target takes no Physical damage\b/;
const RESTRICTION = /\bcannot attack or cast\b/;

/** What the reader leaves to the table, with why. */
export const PROTECTION_REASONS = Object.freeze({
  restriction: "Cannot attack or cast: the GM polices it, as the lead ruled, and no attack door or cast door refuses the target",
  willing: "One willing ally: who counts as willing is the table's, and nothing at the Apply judges it",
  endsEarly: "The target may end the spell on its turn: its owner deletes the laid effect, which ends the protection"
});

/**
 * **WHAT A SPELL'S WORDS LAY AS PROTECTION**, or null where they say no such clause. `restriction` says
 * the words carry the table's *cannot attack or cast*, which nothing enforces (`PROTECTION_REASONS`).
 *
 * @param {string} effect  the entry's effect, HTML or plain
 * @returns {{physical: boolean, restriction: boolean}|null}
 */
export function laidProtectionOf(effect = "") {
  const text = flatText(effect);
  if (!PHYSICAL.test(text)) return null;
  return { physical: true, restriction: RESTRICTION.test(text) };
}

/**
 * **THE FLAGS THE APPLY WRITES** on the laid effect for one protection, under `flags.azeroth-rpg`: the
 * potion's carrier with the spell named as its source. Empty where there is nothing to lay.
 *
 * @param {{physical?: boolean}|null} protection
 * @param {string} source  the spell's name
 * @returns {object}
 */
export function laidProtectionFlags(protection, source = "") {
  return protection?.physical ? { [INVULNERABILITY_POTION_FLAG]: { version: 1, source: String(source ?? "") } } : {};
}
