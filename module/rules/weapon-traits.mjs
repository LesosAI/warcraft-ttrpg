/**
 * What a weapon's traits do to the attack (08 §5, 2026-09-06). Pure, no
 * Foundry imports (CLAUDE.md §3).
 *
 * The lead swung a Fast weapon and no Momentum came of it: the card defined
 * the trait (D-649) and nothing read it. This is the hand-reviewed table
 * over 08 §5's Form and Effect traits and the one Craft enchantment that
 * touches the die, in the vocabulary the attack workflow consumes; the
 * Vitest reads the traits pack and fails on a name the pack lacks or a
 * threshold the pack states otherwise.
 *
 * - A Form trait is always on: Fast's Momentum on a hit once a round,
 *   Heavy's Bane below Strength 13, Unreliable's natural 1, Encumbering's
 *   Speed and Stealth. Pierce is the mitigation's (D-641). The rest are the
 *   table's - Reach, Slow, Brace, Cleave, Versatile, Flexible, Concealable,
 *   Loud, Light, Thrown, Reload - and print as notes where they bear on the
 *   blow.
 * - An Effect trait fires on a Success Level threshold (08 §5): Minor at SL
 *   1, Standard at SL 2, Severe on the Critical Injury. A fired trait that
 *   names a condition offers it on the card; Nick's extra damage joins the
 *   damage; Maim moves the Critical Injury to the Limb table; Rattle, Snag,
 *   Shove and Daze land on every creature the card records (`traitLandings`,
 *   D-812); Hook's choice is the table's and prints as fired.
 * - Keen (Craft) widens the Critical Injury: 19 at Lesser, 18 at Greater.
 */

import { enchantmentHitRow, enchantmentLandings, farshot, readEnchantment } from "./enchantments.mjs";

/** Form traits: always on. */
export const FORM = Object.freeze({
  fast: Object.freeze({ momentum: 1, oncePerRound: true }),
  heavy: Object.freeze({ strength: 13 }),
  unreliable: Object.freeze({ fumble: true }),
  encumbering: Object.freeze({ speed: -5, banes: ["stealth"] }),
  // The table's, printed as a note on the attack where they bear on it.
  reach: Object.freeze({ note: true }),
  slow: Object.freeze({ note: true }),
  brace: Object.freeze({ note: true }),
  cleave: Object.freeze({ note: true }),
  versatile: Object.freeze({ note: true }),
  flexible: Object.freeze({ note: true }),
  light: Object.freeze({}),
  concealable: Object.freeze({}),
  loud: Object.freeze({}),
  thrown: Object.freeze({}),
  reload: Object.freeze({}),
  pierce: Object.freeze({}),
  // **DEFT** (08 §5; the lead, R15: *"new weapon trait - Deft"*): in the hand, the
  // higher of Strength and Dexterity (`ammunition.mjs#attackAbility`, D-1160).
  deft: Object.freeze({ dexterity: true })
});

/** Effect traits: fire on SL 1 (Minor), SL 2 (Standard), or the Critical Injury (Severe). */
export const EFFECT = Object.freeze({
  nick: Object.freeze({ sl: 1, extraDamage: 1 }),
  // **WHAT FOUR EFFECT TRAITS LAND ON A HIT** (D-812; the lead: *"complete them"*):
  // each on every creature the card records, as a rider's condition lands (D-770),
  // through the door that already writes it - Rattle's point off a Momentum pool and
  // Snag's mark through `effects/hit-marks.mjs`, Shove through
  // `effects/forced-movement.mjs#forceMove`, Daze through
  // `effects/reaction-loss.mjs#loseReaction` (Paralytic's *loses its next Reaction*).
  rattle: Object.freeze({ sl: 1, momentumLoss: 1 }),
  snag: Object.freeze({ sl: 1, noOpportunity: true }),
  shove: Object.freeze({ sl: 1, push: 5 }),
  bleed: Object.freeze({ sl: 2, condition: { id: "bleeding", value: 1 } }),
  daze: Object.freeze({ sl: 2, loseReaction: true }),
  hook: Object.freeze({ sl: 2, condition: { id: "prone" }, note: true }),
  entangle: Object.freeze({ sl: 2, condition: { id: "entangled" } }),
  maim: Object.freeze({ critical: true, location: "limb" }),
  rend: Object.freeze({ critical: true, condition: { id: "bleeding", value: 2 } }),
  impale: Object.freeze({ critical: true, condition: { id: "entangled" } })
});

/** The one Craft enchantment on the die: the Critical Injury's threshold. */
export const CRAFT = Object.freeze({
  keen: Object.freeze({ criticalOn: { lesser: 19, greater: 18 } })
});

/**
 * The one Bound enchantment that fires off the roll (08 §5): *on a Critical
 * Injury you inflict, the target's armor breaks. Reduce its Armor Points by 2
 * until somebody repairs it.*
 *
 * It is an Enchantment rather than an Effect trait, so it cannot live in
 * `EFFECT` - the pack's kinds are what that table is held to - but it fires
 * the same way and joins the same list. Archaedas' stone fists are
 * `Heavy · Sundering` and neither word did anything until D-691.
 */
export const BOUND = Object.freeze({
  sundering: Object.freeze({ critical: true, sunder: 2 })
});

/**
 * **THE TRAITS WHOSE PRICE NO READER CHARGES YET** (08 §5, 10 §3; D-909's
 * rulings, D-910). Fel-touched, Plaguebound and Felwrought charge Corruption
 * only on a failed Resilience Test *at DC 12 plus twice your tier* - Spirit,
 * Body and Spirit - on a natural 1, a kill, a month, a week or a Long Rest.
 *
 * **ALL THREE ARE READ NOW** (D-911): `rules/trait-corruption.mjs` is the law and
 * its doors are the attack's natural 1 (`workflows.rollTest`), the damage door's
 * kill (`AzerothActor#_legendaryAfterBlow`), the world's clock
 * (`effects/trait-clock.mjs`) and the Long Rest (`AzerothActor#longRest`). A
 * worklist the census in `weapon-traits.test.mjs` holds to the pack, under a
 * ceiling that may only fall - and it is empty.
 */
export const TRAIT_READERS_OWED = Object.freeze({});

/** `Impale (X)` → `impale`, `Keen (Greater)` → `keen` with the grade, `Pierce 2` → `pierce`. */
export function traitKey(name) {
  const raw = String(name ?? "").trim();
  const grade = /\((Lesser|Greater)\)/i.exec(raw)?.[1]?.toLowerCase() ?? null;
  const key = raw.replace(/\s*\(.*\)\s*$/, "").replace(/\s+\d+$/, "").replace(/\s+X$/i, "").trim().toLowerCase().replace(/[^a-z]/g, "");
  return { key, grade };
}

/**
 * What the traits do to this attack, before the die: the Momentum Fast may
 * add, the Bane Heavy lays below Strength 13, Unreliable's fumble, the
 * Critical Injury's threshold, and the Effect traits waiting on the roll.
 *
 * @param {string[]} names
 * @param {{strength?: number}} [o]  The attacker's Strength total.
 */
export function weaponTraitEffects(names = [], { strength = 10 } = {}) {
  const out = { fastMomentum: 0, heavyBane: false, unreliable: false, criticalOn: 20, effects: [], notes: [] };
  for (const name of names) {
    const { key, grade } = traitKey(name);
    const form = FORM[key];
    if (form?.momentum) out.fastMomentum += form.momentum;
    if (form?.strength && strength < form.strength) out.heavyBane = true;
    if (form?.fumble) out.unreliable = true;
    if (form?.note) out.notes.push({ key, name: String(name) });
    const effect = EFFECT[key] ?? BOUND[key];
    if (effect) out.effects.push({ key, name: String(name), ...effect });
    // **WHAT A GRADED ENCHANTMENT WAITS FOR** (08 §5's *On SL 2, ...*; `rules/enchantments.mjs`): its row beside
    // the Effect traits, and its name for the doors that read it before or after the die. A creature row's bare
    // word is no enchantment here, so neither is ever there for one.
    const waits = enchantmentHitRow(name);
    if (waits) out.effects.push(waits);
    if (readEnchantment(name)) (out.enchantments ??= []).push(String(name));
    // Farshot: *No Bane for shooting past this weapon's Range*, by the dialog's own line.
    if (farshot([name]).noLongBane) out.cancelsBane = ["longRange"];
    const craft = CRAFT[key];
    if (craft?.criticalOn) out.criticalOn = Math.min(out.criticalOn, craft.criticalOn[grade === "greater" ? "greater" : "lesser"]);
  }
  return out;
}

/**
 * The Effect traits the roll fired (08 §5): by Success Level on a hit, or
 * on the Critical Injury. Nothing fires on a miss.
 * @param {ReturnType<typeof weaponTraitEffects>} effects
 * @param {{sl: number, success: boolean, critical: boolean}} outcome
 */
export function firedTraits(effects, { sl = 0, success = false, critical = false } = {}) {
  if (!success) return [];
  return (effects?.effects ?? []).filter(e => (e.critical ? critical : sl >= (e.sl ?? Infinity)));
}

/** What a fired trait row lands on a creature struck, in the order the door lands them. */
export const TRAIT_LANDING_KINDS = Object.freeze(["momentum", "noOpportunity", "push", "reaction", "tick", "speedDrop", "slowed", "bane"]);

/**
 * **WHAT ONE FIRED TRAIT LANDS ON EACH CREATURE STRUCK** (D-812): Rattle's
 * `momentum` (the points lost), Snag's `noOpportunity`, Shove's `push` (the feet,
 * straight away from the striker) and Daze's `reaction`. Empty for any other row -
 * a Signature's `onHit` row rides the same `fired` list and is never read here
 * (its `key` is `signature`). A graded School enchantment's row answers its own
 * (`enchantments.mjs#enchantmentLandings`): Flaming's `tick`, Frostbound's `speedDrop` or
 * `slowed`, Shadowed's `bane` and Storm-called's `reaction`.
 *
 * @param {{key?: string, momentumLoss?: number, noOpportunity?: boolean, push?: number, loseReaction?: boolean}|null} row
 * @returns {Array<{kind: string, amount?: number, feet?: number}>}
 */
export function traitLandings(row) {
  if (row?.enchantment === true) return enchantmentLandings(row);
  if (!row || !Object.hasOwn(EFFECT, row.key ?? "")) return [];
  const out = [];
  if ((Number(row.momentumLoss) || 0) > 0) out.push({ kind: "momentum", amount: Math.trunc(Number(row.momentumLoss)) });
  if (row.noOpportunity === true) out.push({ kind: "noOpportunity" });
  if ((Number(row.push) || 0) > 0) out.push({ kind: "push", feet: Math.trunc(Number(row.push)) });
  if (row.loseReaction === true) out.push({ kind: "reaction" });
  return out;
}

/** What the worn weapons do to the body (08 §5): Encumbering's Speed and Stealth. */
export function wornWeaponEffects(traitLists = []) {
  let speed = 0;
  const banes = [];
  for (const names of traitLists) {
    for (const name of names ?? []) {
      const form = FORM[traitKey(name).key];
      if (form?.speed) speed += form.speed;
      for (const skill of form?.banes ?? []) if (!banes.includes(skill)) banes.push(skill);
    }
  }
  return { speed, banes };
}
