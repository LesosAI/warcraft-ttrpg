/**
 * **07's AEGIS AT THE CAST** (the Mage's; O-974; `rules/aegis.mjs` is the law). Called by `castSpell` once the Casting
 * Test has succeeded, on the caster's client: the caster's own Prismatic Shield ends through the one door that ends a
 * Sustain, and the caster alone takes no damage until the end of the current turn, on the carrier 08 §20's Uther's
 * Stand laid first, which `AzerothActor#applyDamage` asks before anything lands. With no Prismatic Shield up the spell
 * does nothing, said on the card, and the Mana stays spent: 07 prints that price, so this is no refusal.
 */

import { ownPrismaticShield } from "../rules/aegis.mjs";
import { SIGNATURE_SHIELD_FLAG } from "../rules/signatures.mjs";
import { untilEndOfCurrentTurnOrRound } from "./durations.mjs";

const SCOPE = "azeroth-rpg";

/**
 * @param {{actor: Actor, spell: Item}} o
 * @returns {Promise<{fizzled: boolean, lines: string[]}>}  `fizzled` where the spell does nothing
 */
export async function aegisAfterCast({ actor, spell }) {
  const say = (key, data = {}) => game.i18n.format(`AZEROTH.MageAegis.${key}`, { name: actor.name, spell: spell.name, ...data });
  const held = ownPrismaticShield(actor.getFlag(SCOPE, "sustaining"));
  const { endSustain } = await import("../dice/workflows.mjs");
  const ended = held ? await endSustain({ actor, cast: held.cast ?? null, uuid: held.uuid ?? null, spellId: held.spellId ?? null }) : null;
  if (!ended) return { fizzled: true, lines: [say("NoShield")] };
  // No `spell` key on this one: the Apply lifts every effect that names its spell before it lays the Ward, and would
  // take this with it.
  await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: say("EffectName"), img: spell.img, origin: actor.uuid, description: say("NoDamage"),
    ...untilEndOfCurrentTurnOrRound(actor),
    flags: { [SCOPE]: { [SIGNATURE_SHIELD_FLAG]: { source: spell.name } } }
  }]);
  return { fizzled: false, lines: [say("Ended", { shield: ended.name }), say("NoDamage")] };
}
