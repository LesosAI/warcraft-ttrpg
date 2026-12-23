/**
 * **07's AEGIS, THE MAGE'S** (O-974). Pure: no Foundry imports (CLAUDE.md §3). *You must be under your own **Prismatic
 * Shield**, or the spell does nothing and the Mana is spent. Your Prismatic Shield ends and each target gains Ward 2
 * against every school for the duration. You alone take no damage from any source until the end of the current turn.*
 *
 * The Ward is the Apply's (`spell-effects.mjs#seedApplies`); the gate, the shield's end and the turn without damage are
 * the cast's (`effects/aegis.mjs`). 07's Aegis of the Light is another spell and has none of these sentences.
 */

import { flatText } from "./spell-effects.mjs";

/** The Sustain the entry asks for, by its identifier. */
export const PRISMATIC_SHIELD = "prismatic-shield";

/** Whether the entry carries the gate, the end of the shield and the turn without damage, read off its own words. */
export function isAegis(effect) {
  const text = flatText(effect);
  return /\bYou must be under your own \*\*Prismatic Shield\*\*, or the spell does nothing\b/.test(text)
    && /\bYour Prismatic Shield ends\b/.test(text)
    && /\bYou alone take no damage from any source until the end of the current turn\b/.test(text);
}

/** The Prismatic Shield the caster is Sustaining (its own cast, which is what its list holds), or null. */
export function ownPrismaticShield(sustaining) {
  return (Array.isArray(sustaining) ? sustaining : []).find(s => s?.identifier === PRISMATIC_SHIELD) ?? null;
}
