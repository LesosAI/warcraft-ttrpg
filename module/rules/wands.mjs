/**
 * WHAT A WAND IS AND WHAT ITS ATTACK DOES (08 §7; D-2657 to D-2659). Pure, no Foundry imports.
 *
 * A wand shoots at its Range with no ammunition. Its Attack Test adds the casting ability of a
 * class that is trained with wands, and Intelligence where the character has no such class. Its
 * damage is magical: the school its enchantment names, else the school of a Spellpower it grants,
 * else Arcane.
 */

import { abilityModifier } from "./abilities.mjs";
import { parseGrant } from "./grants.mjs";

const BASES = new Set(["wand", "skull-set-wand"]);
const NAMED = new Set([...BASES, "the-skull-of-guldan"]);

/** 08 §5's School enchantments and the school each names. */
export const ENCHANTMENT_SCHOOLS = Object.freeze({
  "flaming": "fire", "frostbound": "frost", "blessed": "holy", "shadowed": "shadow",
  "storm-called": "nature", "arcanum": "arcane", "plaguebound": "shadow", "fel-touched": "fel"
});

const slug = base => String(base ?? "").split(",")[0].trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");

/** Whether a weapon is a wand, off its identifier, the base it was made on, or a found item's own kind. */
export function isWand({ identifier = null, base = null, subclass = null } = {}) {
  return NAMED.has(identifier) || BASES.has(slug(base)) || subclass === "Wand";
}

/**
 * The school a wand's damage is. A Lesser enchantment names it as a Greater one does, and the
 * Greater is read first. An enchantment comes before a granted Spellpower.
 *
 * @param {{traits?: string[], grants?: string[]}} wand
 */
export function wandSchool({ traits = [], grants = [] } = {}) {
  const words = (traits ?? []).map(t => String(t).trim())
    .sort((a, b) => Number(/\(greater\)$/i.test(b)) - Number(/\(greater\)$/i.test(a)));
  for (const word of words) {
    const name = word.replace(/\s*\([^)]*\)$/, "").toLowerCase();
    if (Object.hasOwn(ENCHANTMENT_SCHOOLS, name)) return ENCHANTMENT_SCHOOLS[name];
  }
  for (const text of grants ?? []) {
    const grant = parseGrant(text);
    if (grant?.kind === "spellpower") return grant.school;
  }
  return "arcane";
}

/** Whether a class's Weapons row trains it with wands (02: a row that names them, or *Any*). */
const trainsWands = weapons => String(weapons ?? "").toLowerCase().split(",").map(s => s.trim())
  .some(w => w === "wands" || w === "any");

/**
 * The ability a character's wand attack adds: the best casting ability among the classes trained
 * with wands, else Intelligence.
 *
 * @param {Array<{weapons?: string, castingAbility?: string|null}>} classes
 * @param {Record<string, {mod?: number, score?: number}>} abilities
 */
export function wandAbility(classes = [], abilities = {}) {
  const mod = key => Number(abilities?.[key]?.mod ?? abilityModifier(abilities?.[key]?.score ?? 10)) || 0;
  const casting = (classes ?? []).filter(c => c?.castingAbility && trainsWands(c.weapons)).map(c => c.castingAbility);
  return casting.sort((a, b) => mod(b) - mod(a))[0] ?? "int";
}
