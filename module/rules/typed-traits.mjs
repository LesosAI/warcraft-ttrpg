/**
 * **A TRAIT THAT NAMES A TYPE CARRIES ONE** (D-2533; the lead: *"Traits that are created by the roll
 * table or simliar that give traits like Whispering that have a type, are not created with a random
 * type. Fix this, also I need to be able to edit the type via forge menu for these traits"*).
 *
 * 08 §5 prints two traits whose name holds a placeholder: **Whispering (Type)**, a creature type, and
 * **Runed (School)**, a damage school. 08 §6: *Whispering names its quarry in the item's name.
 * Whispering (Undead) Longsword is the full name and the parenthesis is part of it.* The bench wrote
 * the affix as `Whispering (Lesser)`, which names no type, so `type-boons.mjs#whisperingOf` read
 * nothing and the weapon sensed nothing.
 *
 * This module is the law: which traits take a value, the values each takes, how a value is read out
 * of a trait's name and written into one, and a random value for a builder that is given none.
 * Randomness is injected, as the loot generator's is.
 */

import { AZEROTH } from "../config.mjs";

/** The traits whose name takes a value, keyed by the trait's bare name, and the kind of value each takes. */
export const TYPED_TRAITS = Object.freeze({ whispering: "type", runed: "school" });

/** The placeholder word 08 §5 prints for each kind. */
export const PLACEHOLDERS = Object.freeze({ type: "Type", school: "School" });

/** The values a kind takes: 14 §1's eight creature types, and the seven damage schools. */
export function choicesFor(kind) {
  if (kind === "type") return Object.keys(AZEROTH.creatureTypes ?? {});
  if (kind === "school") return Object.keys(AZEROTH.schools ?? {});
  return [];
}

/** The trait's bare name as a key: `Whispering (Undead) (Lesser)` is `whispering`. */
function bareKey(name) {
  return String(name ?? "").replace(/\(.*$/, "").trim().toLowerCase().replace(/[^a-z]/g, "");
}

/** The kind of value a trait or an affix grant takes, or null for a trait complete as named. */
export function typedKindOf(name) {
  return TYPED_TRAITS[bareKey(name)] ?? null;
}

/** The kind an affix's trait takes, read off its grant (`Whispering (Type) (Lesser)`) or its name. */
export function affixKindOf(affix) {
  if (!affix?.enchantment) return null;
  return typedKindOf(affix.grants) ?? typedKindOf(affix.name);
}

/** Whether a value is one the kind takes. */
export function isChoice(kind, value) {
  return typeof value === "string" && choicesFor(kind).includes(value);
}

/** A value as the name prints it: `undead` is `Undead`. */
export function labelOf(value) {
  const v = String(value ?? "");
  return v ? v.charAt(0).toUpperCase() + v.slice(1) : "";
}

/** The parenthesised words of a name, in order. */
function parens(name) {
  return [...String(name ?? "").matchAll(/\(([^)]*)\)/g)].map(m => m[1].trim());
}

/**
 * The value a trait's name holds, or null: `Whispering (Undead) (Lesser)` holds `undead`, and
 * `Whispering (Type) (Lesser)` and `Whispering (Lesser)` hold none.
 */
export function valueOf(name, kind = typedKindOf(name)) {
  if (!kind) return null;
  for (const word of parens(name)) {
    const v = word.toLowerCase();
    if (isChoice(kind, v)) return v;
  }
  return null;
}

/**
 * The trait's name holding `value`. The placeholder or a value already there is replaced, and a name
 * that holds neither takes the value straight after its bare name, before the grade:
 * `Whispering (Lesser)` becomes `Whispering (Undead) (Lesser)`. A value the kind does not take, or a
 * trait complete as named, comes back unchanged.
 */
export function withValue(name, value) {
  const text = String(name ?? "");
  const kind = typedKindOf(text);
  if (!kind || !isChoice(kind, value)) return text;
  const label = labelOf(value);
  const slot = new RegExp(`\\((?:${PLACEHOLDERS[kind]}|${choicesFor(kind).join("|")})\\)`, "i");
  if (slot.test(text)) return text.replace(slot, `(${label})`);
  const m = /^([^(]*?)(\s*\(.*)?$/.exec(text);
  return `${m[1].trimEnd()} (${label})${m[2] ?? ""}`;
}

/** A value of the kind drawn with `random()` in [0, 1). */
export function randomValue(kind, random = Math.random) {
  const list = choicesFor(kind);
  if (!list.length) return null;
  const r = Number(random());
  const i = Math.min(list.length - 1, Math.max(0, Math.floor((Number.isFinite(r) ? r : 0) * list.length)));
  return list[i];
}

/**
 * The value each typed prefix carries, keyed by the affix's name: the one `types` names where the kind
 * takes it, else one drawn at random. Untyped affixes take no row.
 *
 * @param {object[]} prefixes
 * @param {Record<string,string>} types
 * @param {() => number} random
 * @returns {Record<string,string>}
 */
export function resolveAffixTypes(prefixes = [], types = {}, random = Math.random) {
  const out = {};
  for (const affix of (prefixes ?? []).filter(Boolean)) {
    const kind = affixKindOf(affix);
    if (!kind) continue;
    const given = types?.[affix.name];
    out[affix.name] = isChoice(kind, given) ? given : randomValue(kind, random);
  }
  return out;
}

/** The prefix as the item's name prints it: `Whispering (Undead)`, or the bare prefix where none is set. */
export function typedPrefixName(affix, types = {}) {
  if (!affix) return "";
  const value = types?.[affix.name];
  return affixKindOf(affix) && isChoice(affixKindOf(affix), value) ? `${affix.name} (${labelOf(value)})` : affix.name;
}

/**
 * The typed traits a list carries, for the Forge's pickers: the index, the trait's name, its kind, the
 * value its name holds (null for a placeholder) and the choices.
 */
export function typedTraitsIn(traits = []) {
  const out = [];
  (traits ?? []).forEach((name, index) => {
    const kind = typedKindOf(name);
    if (kind) out.push({ index, name: String(name), kind, value: valueOf(name, kind), choices: choicesFor(kind) });
  });
  return out;
}

/**
 * The value a trait's name gives each typed prefix, keyed by the affix's name, read off a stored list
 * of traits. The Forge reopens on what the item already carries with this.
 */
export function affixTypesFromTraits(prefixes = [], traits = []) {
  const out = {};
  for (const affix of (prefixes ?? []).filter(Boolean)) {
    const kind = affixKindOf(affix);
    if (!kind) continue;
    const held = (traits ?? []).find(t => bareKey(t) === bareKey(affix.name));
    const v = held ? valueOf(held, kind) : null;
    if (v) out[affix.name] = v;
  }
  return out;
}
