/**
 * **07's PRISMATIC SHIELD, AT THE SPELL CONDITION DOORS** (D-2237: *you cannot gain a condition from
 * a spell of that school*). The judgement is pure (`rules/named-school.mjs#shieldRefusingSchool`, over
 * the caster's own Sustain entry, which records the school named at the cast); this is the one helper
 * each door that lays a condition FROM A SPELL asks before it lays one, saying the refusal in words.
 *
 * The doors that ask it: a spell's Resist failure and its SL rider (`dice/chat.mjs#rollResists`), its
 * Apply's statuses (`dice/chat.mjs#applySpellEffectFromCard`), the card's Inflict on a spell card, and
 * a placed area's Test failure (`effects/area-strikes.mjs#landCondition`).
 */

import { AZEROTH } from "../config.mjs";
import { shieldRefusingSchool } from "../rules/named-school.mjs";

/**
 * Whether a held Prismatic Shield refuses this condition from this spell. Says so where it does.
 *
 * @param {Actor} actor  the creature the condition would land on
 * @param {string|null} spellSchool  the spell's own school (a card's `castSchool`)
 * @param {string} id  the condition
 * @returns {boolean}
 */
export function prismaticRefuses(actor, spellSchool, id) {
  const entry = shieldRefusingSchool(actor?.getFlag?.("azeroth-rpg", "sustaining") ?? [], spellSchool ?? null);
  if (!entry) return false;
  ui.notifications?.info(game.i18n.format("AZEROTH.NamedSchool.ConditionRefused", {
    name: actor?.name ?? "", spell: entry.name ?? "",
    condition: game.i18n.localize(AZEROTH.conditions?.[id] ?? id),
    school: game.i18n.localize(AZEROTH.schools?.[entry.namedSchool] ?? entry.namedSchool ?? "")
  }));
  return true;
}
