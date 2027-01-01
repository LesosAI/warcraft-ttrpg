/**
 * **WHAT 08 §5's ENCHANTMENTS DO** (release 0.23.0; the lead: *"fix the three oils and enchantments
 * found like Farshot"*). Pure: no Foundry import (CLAUDE.md §3).
 *
 * 08 §5 prints a Lesser and a Greater line for every Craft and School enchantment and one line for every
 * Bound one. Fifteen of them had no reader. This module holds their numbers, and the Vitest reads each one
 * off the chapter; the doors are the ones that already existed - the traits a hit fires
 * (`weapon-traits.mjs`), the roll dialog's lines, the riders, the laid Bane, the light a token sheds.
 *
 * **ONLY A GRADED NAME FIRES A CRAFT OR SCHOOL CLAUSE.** A creature's attack row in 14 prints the bare word
 * (*Flaming*, *Storm-called*), and that converts the blow's damage type and does nothing more
 * (`damage-spec.mjs#schoolOfTraits`), as it always has. A Bound enchantment has no grade.
 *
 * **ONE LIST FOR A THING**: `enchantmentsOn` reads the traits it carries (`system.traits`, which a coating's
 * traits are part of) and the sentences its affixes and its Signature grant (`grants.mjs#grantsOn`), and keeps
 * one row an enchantment at its higher grade. 08 §13: an oil does not stack with an affix of the same name.
 *
 * **SCHOOL AT GREATER GRADE REPLACES ITS LESSER LINE** (08 §5: *At Lesser grade one of these adds to what the
 * weapon already does; at Greater grade it replaces it*), and Craft at Greater grade keeps it (*Also*).
 */

import { grantsOn } from "./grants.mjs";
import { isUnarmed } from "./unarmed.mjs";
import { traitKey } from "./weapon-traits.mjs";

const row = data => Object.freeze(data);

/**
 * The roster, by `traitKey`'s key. `on` is what may carry it; `lesser`, `greater` and `bound` hold the
 * numbers the doors here read. An enchantment another module carries is named with no number: its census
 * rows say where it is read.
 */
export const ENCHANTMENTS = Object.freeze({
  keen: row({ name: "Keen", family: "craft" }),
  balanced: row({ name: "Balanced", family: "craft", lesser: row({ parryBoons: 1 }), greater: row({ parryBoons: 1, riposte: 2 }) }),
  everbright: row({ name: "Everbright", family: "craft", lesser: row({ light: row({ bright: 0, dim: 10 }) }), greater: row({ light: row({ bright: 20, dim: 40 }) }) }),
  suregrip: row({ name: "Sure-grip", family: "craft", lesser: row({ noDisarm: true }), greater: row({ noDisarm: true }) }),
  whispering: row({ name: "Whispering", family: "craft" }),
  muffled: row({ name: "Muffled", family: "craft" }),
  hushed: row({ name: "Hushed", family: "craft", lesser: row({ boon: row({ skills: ["stealth"] }) }), greater: row({ boon: row({ skills: ["stealth"] }) }) }),
  anchored: row({ name: "Anchored", family: "craft", lesser: row({ unmoved: true }), greater: row({ unmoved: true, noProne: true }) }),
  tempered: row({ name: "Tempered", family: "craft", lesser: row({ noSunder: true }), greater: row({ noSunder: true }) }),
  deflecting: row({ name: "Deflecting", family: "craft" }),
  buoyant: row({ name: "Buoyant", family: "craft", lesser: row({ asked: row({ skills: ["athletics"] }) }), greater: row({ asked: row({ skills: ["athletics"] }), swims: true }) }),
  quilted: row({ name: "Quilted", family: "craft", lesser: row({ body: ["frost", "fire"] }), greater: row({ body: ["frost", "fire"] }) }),
  gleaming: row({ name: "Gleaming", family: "craft", lesser: row({ boon: row({ skills: ["leadership", "intimidation"] }) }), greater: row({ boon: row({ skills: ["leadership", "intimidation"] }), asked: row({ skills: ["barter"] }) }) }),
  barbed: row({ name: "Barbed", family: "craft", lesser: row({ pullDC: 2, tear: 1 }), greater: row({ pullDC: 4, tear: 2 }) }),
  swift: row({ name: "Swift", family: "craft" }),
  farshot: row({ name: "Farshot", family: "craft", lesser: row({ noLongBane: true, range: 1 }), greater: row({ noLongBane: true, range: 2 }) }),
  flaming: row({ name: "Flaming", family: "school", lesser: row({ sl: 2, tick: 1, light: row({ bright: 10, dim: 20 }) }), greater: row({ sl: 2, tick: 2, light: row({ bright: 20, dim: 40 }) }) }),
  frostbound: row({ name: "Frostbound", family: "school", lesser: row({ sl: 2, speedDrop: 10 }), greater: row({ sl: 2, slowed: true }) }),
  blessed: row({ name: "Blessed", family: "school", greater: row({ toll: 1, tracks: ["fel", "undeath"] }) }),
  shadowed: row({ name: "Shadowed", family: "school", lesser: row({ boon: row({ skills: ["stealth"] }) }), greater: row({ sl: 2, bane: row({ kind: "resilience", resilience: "spirit" }) }) }),
  stormcalled: row({ name: "Storm-called", family: "school", lesser: row({ armored: row({ ap: 4, damage: 1 }) }), greater: row({ armored: row({ ap: 4, damage: 2 }), sl: 2, loseReaction: true }) }),
  arcanum: row({ name: "Arcanum", family: "school", lesser: row({ spend: 1, damage: 1 }), greater: row({ spend: 1, damage: 2 }) }),
  plaguebound: row({ name: "Plaguebound", family: "school", lesser: row({ sl: 2, fatigue: 1, dc: 12 }), greater: row({ sl: 2, fatigue: 1, dc: 12 }) }),
  feltouched: row({ name: "Fel-touched", family: "school" }),
  thirsting: row({ name: "Thirsting", family: "bound", bound: row({ healsTier: true, fatigue: 1 }) }),
  soulbound: row({ name: "Soulbound", family: "bound", bound: row({ noDisarm: true, noGift: true }) }),
  runed: row({ name: "Runed", family: "bound", bound: row({ ward: 2 }) }),
  sundering: row({ name: "Sundering", family: "bound" })
});

const SCHOOLS = Object.freeze(["arcane", "fel", "fire", "frost", "holy", "nature", "shadow"]);
const GRADE_ORDER = Object.freeze({ bound: 0, lesser: 1, greater: 2 });

/**
 * One name read as an enchantment, or null: a trait that is not one, a Craft or School name with no grade
 * (a creature row's bare word), or a *Runed* that names no school.
 *
 * @param {string} name
 * @returns {{key: string, grade: "lesser"|"greater"|"bound", name: string, school: string|null}|null}
 */
export function readEnchantment(name) {
  const { key, grade } = traitKey(name);
  if (!Object.hasOwn(ENCHANTMENTS, key)) return null;
  const def = ENCHANTMENTS[key];
  if (def.family !== "bound") return grade ? { key, grade, name: String(name), school: null } : null;
  if (key !== "runed") return { key, grade: "bound", name: String(name), school: null };
  const school = [...String(name).matchAll(/\(([^)]*)\)/g)].map(m => m[1].trim().toLowerCase()).find(w => SCHOOLS.includes(w)) ?? null;
  return school ? { key, grade: "bound", name: String(name), school } : null;
}

/** What an enchantment does at the grade it was read at: the roster's own row, or an empty one. */
export const clausesOf = ench => ENCHANTMENTS[ench?.key ?? ""]?.[ench?.grade ?? ""] ?? Object.freeze({});

/** The enchantments in a list of names, one row a key at the higher grade, in the order first named. */
export function enchantmentsIn(names = []) {
  const kept = new Map();
  for (const name of names ?? []) {
    const read = readEnchantment(name);
    if (!read) continue;
    const held = kept.get(read.key);
    if (!held || GRADE_ORDER[read.grade] > GRADE_ORDER[held.grade]) kept.set(read.key, read);
  }
  return [...kept.values()];
}

/**
 * **EVERY ENCHANTMENT ON ONE THING**: the traits it carries, an oil's and a coating's included, and what its
 * affixes and its Signature grant.
 *
 * @param {object} item            a document or a plain snapshot
 * @param {object|null} [state]    the bearer, as `grants.mjs#grantsOn` takes it
 */
export function enchantmentsOn(item, state = null) {
  if (!item) return [];
  return enchantmentsIn([...(item.system?.traits ?? []), ...grantsOn(item, state)]);
}

/** An actor's items as a list, a plain snapshot's array included. */
const itemsOf = actor => (typeof actor?.items?.[Symbol.iterator] === "function" ? [...actor.items] : []);

/** The names `enchantmentsOn` finds that a list of trait names does not already hold. */
export function grantedTraitNames(item, held = []) {
  const keys = new Set(enchantmentsIn(held).map(e => e.key));
  return enchantmentsOn(item).filter(e => !keys.has(e.key)).map(e => e.name);
}

/**
 * **WHAT AN ACTOR HAS IN HAND AND ON**: its ready weapons (`readyWeapons`, so a weapon melded into a shape is
 * in nobody's hand) and every suit, shield and worn thing that is equipped. A suit melded into a shape keeps
 * its affixes, so it keeps its enchantments.
 *
 * @param {object} actor
 * @returns {Array<{item: object, key: string, grade: string, name: string, school: string|null}>}
 */
export function equippedEnchantments(actor) {
  const items = itemsOf(actor);
  const weapons = typeof actor?.readyWeapons === "function"
    ? actor.readyWeapons()
    : items.filter(i => i.type === "weapon" && i.system?.equipped === true);
  const worn = items.filter(i => (i.type === "armor" || i.type === "gear") && i.system?.equipped === true);
  return [...(weapons ?? []), ...worn].flatMap(item => enchantmentsOn(item).map(e => ({ item, ...e })));
}

/** One row an enchantment over everything equipped, at its higher grade: two of a name are one Boon. */
function strongest(rows) {
  const kept = new Map();
  for (const r of rows) {
    const held = kept.get(r.key);
    if (!held || GRADE_ORDER[r.grade] > GRADE_ORDER[held.grade]) kept.set(r.key, r);
  }
  return [...kept.values()];
}

/* -------------------------------------------------------------------- the roll dialog */

const LINE_LABELS = Object.freeze({
  balanced: "AZEROTH.Enchantment.Line.Balanced",
  hushed: "AZEROTH.Enchantment.Line.Hushed",
  shadowed: "AZEROTH.Enchantment.Line.Shadowed",
  gleaming: "AZEROTH.Enchantment.Line.Gleaming",
  barter: "AZEROTH.Enchantment.Line.Barter",
  buoyant: "AZEROTH.Enchantment.Line.Buoyant",
  quilted: "AZEROTH.Enchantment.Line.Quilted"
});

/**
 * **THE LINES ENCHANTMENTS PUT ON A TEST** (08 §5): a Boon each, ticked where the sheet knows it bears and
 * unticked where the table says so.
 *
 * - *Hushed*, and *Shadowed (Lesser)* while the weapon is in hand: Stealth, ticked.
 * - *Gleaming*: Leadership and Intimidation, ticked; Barter at Greater, *wherever the make is recognized*, asked.
 * - *Buoyant*: Athletics, asked, because the Boon is to swim.
 * - *Quilted*: a Body Resilience Test, asked, and ticked where the Test is known to be against Frost or Fire.
 * - *Balanced*: a Parry made with that weapon, ticked.
 *
 * @param {object} o
 * @param {string|null} o.kind        the Test's kind: `skill`, `resilience`, `attack`
 * @param {string|null} o.skill       the skill key, on a skill Test
 * @param {string|null} o.resilience  the Resilience key, on a Resilience Test
 * @param {string|null} o.school      the damage type the Resilience Test is known to be against
 * @param {boolean} o.parry           is this attack Test a Parry
 * @param {object|null} o.weapon      the weapon a Parry is made with
 * @param {Array} o.equipped          `equippedEnchantments(actor)`
 * @returns {Array<{id: string, label: string, name: string, item: object|null, boons: number, banes: number, modifier: number, checked: boolean}>}
 */
export function enchantmentLines({ kind = null, skill = null, resilience = null, school = null, parry = false, weapon = null, equipped = [] } = {}) {
  const out = [];
  const line = (e, label, checked, boons = 1) => out.push({
    id: `enchantment-${label}`, label: LINE_LABELS[label], name: e.name, item: e.item ?? null, boons, banes: 0, modifier: 0, checked
  });
  if (kind === "attack" && parry === true && weapon) {
    for (const e of enchantmentsOn(weapon)) {
      const n = clausesOf(e).parryBoons ?? 0;
      if (n > 0) line({ ...e, item: weapon }, "balanced", true, n);
    }
    return out;
  }
  const held = strongest(equipped);
  if (kind === "skill" && skill) {
    for (const e of held) {
      const does = clausesOf(e);
      if (does.boon?.skills.includes(skill)) line(e, e.key, true);
      if (does.asked?.skills.includes(skill)) line(e, skill === "barter" ? "barter" : e.key, false);
    }
  }
  if (kind === "resilience" && resilience === "body") {
    for (const e of held) {
      const against = clausesOf(e).body;
      if (against) line(e, e.key, against.includes(String(school ?? "")));
    }
  }
  return out;
}

/* ------------------------------------------------------------------------- the attack */

/**
 * **WHAT A GRADED SCHOOL ENCHANTMENT WAITS FOR ON A HIT** (08 §5: *On SL 2, ...*), as the row
 * `weapon-traits.mjs#weaponTraitEffects` puts beside the Effect traits, or null. Its property names are its
 * own: `condition`, `sunder` and `extraDamage` belong to rows other doors read.
 */
export function enchantmentHitRow(name) {
  const e = readEnchantment(name);
  if (!e) return null;
  const does = clausesOf(e);
  if (!(Number(does.sl) > 0)) return null;
  return {
    key: e.key, name: e.name, enchantment: true, grade: e.grade, sl: does.sl,
    ...(does.tick ? { laysTick: { amount: does.tick, type: "fire" } } : {}),
    ...(does.speedDrop ? { laysSpeedDrop: does.speedDrop } : {}),
    ...(does.slowed ? { laysSlowed: true } : {}),
    ...(does.bane ? { laysBane: does.bane } : {}),
    ...(does.loseReaction ? { loseReaction: true } : {}),
    ...(does.fatigue ? { fatigueTest: { fatigue: does.fatigue, dc: does.dc } } : {})
  };
}

/** What a fired enchantment row lands on a creature struck, in the order the door lands it. */
export function enchantmentLandings(fired) {
  if (fired?.enchantment !== true) return [];
  const out = [];
  if (fired.laysTick) out.push({ kind: "tick", amount: fired.laysTick.amount, type: fired.laysTick.type });
  if (fired.laysSpeedDrop > 0) out.push({ kind: "speedDrop", feet: fired.laysSpeedDrop });
  if (fired.laysSlowed === true) out.push({ kind: "slowed" });
  if (fired.laysBane) out.push({ kind: "bane", bane: fired.laysBane });
  if (fired.loseReaction === true) out.push({ kind: "reaction" });
  return out;
}

/** The sentence a fired row opens on, a key under `AZEROTH.Enchantment.Fired`, or the trait's own. */
export const firedTextKey = f => (f?.enchantment === true
  ? `AZEROTH.Enchantment.Fired.${f.key}${f.grade === "greater" ? "Greater" : "Lesser"}`
  : `AZEROTH.Trait.Fired.${f?.key}`);

/**
 * **STORM-CALLED** (08 §5: *Add 1 damage against Armor Points 4 or more*; Greater adds 2): the damage a blow
 * with these traits adds where the location it strikes holds that many Armor Points, and the name it is for.
 *
 * @param {string[]} names           the traits the attack is made with
 * @param {number|null} armorPoints  the struck location's, before Pierce
 * @returns {{damage: number, name: string|null}}
 */
export function armoredDamage(names = [], armorPoints = null) {
  const e = enchantmentsIn(names).find(r => clausesOf(r).armored);
  if (!e || armorPoints === null || armorPoints === undefined) return { damage: 0, name: null };
  const { ap, damage } = clausesOf(e).armored;
  return Number(armorPoints) >= ap ? { damage, name: e.name } : { damage: 0, name: null };
}

/**
 * **FARSHOT** (08 §5: *No Bane for shooting past this weapon's Range*; Greater: *Also its Range is doubled*).
 * The names are the launcher's and the nocked bundle's together. A shot past twice the Range is still no
 * attack (06), and at Greater that is twice the doubled one.
 *
 * @returns {{noLongBane: boolean, range: number|null}}  `range` is the Range the shot is measured against
 */
export function farshot(names = [], range = null) {
  const e = enchantmentsIn(names).find(r => clausesOf(r).noLongBane);
  if (!e) return { noLongBane: false, range };
  const printed = Number(range);
  const has = range !== null && range !== undefined && Number.isFinite(printed) && printed > 0;
  return { noLongBane: true, range: has ? printed * clausesOf(e).range : range };
}

/** The pools 08's *Power* never means here: runes are spent by the rune's own law, Vitae by the Sovereign's. */
const NOT_POWER = Object.freeze(["runes", "vitae"]);

/** The pool Arcanum spends: the first Power pool the wielder holds that is paid as Power is, or null. */
export function powerPoolFor(pools = []) {
  return (pools ?? []).find(p => p?.kind === "power" && !NOT_POWER.includes(String(p.name ?? "").toLowerCase())) ?? null;
}

/**
 * **ARCANUM, AS A RIDER ON THE ATTACK** (08 §5: *Spend 1 Power on a hit to add 1 damage*; Greater: *Add 2
 * instead. A wielder with no Power pool gains nothing*): the talent-shaped row and the rider
 * `riders.mjs#ridersFor` draws, prices and greys, paid only where the blow lands.
 *
 * @param {string[]} names   the traits the attack is made with
 * @param {Array} pools      `AzerothActor#riderPools`
 * @param {string|null} [shownAs]  what an unidentified weapon's line is called instead
 * @returns {{talent: object, row: object}|null}
 */
export function arcanumRider(names = [], pools = [], shownAs = null) {
  const e = enchantmentsIn(names).find(r => clausesOf(r).spend);
  if (!e) return null;
  const { spend, damage } = clausesOf(e);
  return {
    talent: { className: "", identifier: "enchantment-arcanum", name: shownAs ?? e.name, taken: 1 },
    row: { rider: { cost: { pool: powerPoolFor(pools)?.name ?? "power", amount: spend }, pays: "hit", onHit: { damage: String(damage) } } }
  };
}

/**
 * **BLESSED (GREATER)'S TOLL** (08 §5: *A wielder carrying Fel or Undeath Corruption takes 1 damage per attack
 * made with it*): what the wielder loses for this Attack, or 0.
 *
 * @param {string[]} names
 * @param {object|null} corruption  the wielder's tracks; a creature holds none
 */
export function blessedToll(names = [], corruption = null) {
  const e = enchantmentsIn(names).find(r => clausesOf(r).toll);
  if (!e || !corruption) return 0;
  const { toll, tracks } = clausesOf(e);
  return tracks.some(t => (Number(corruption[t]) || 0) > 0) ? toll : 0;
}

/**
 * **BARBED** (08 §5: *The Strength DC to free this weapon's Impale rises by 2*; Greater: *Rises by 4, and a
 * failed pull tears for 2 rather than 1*): what freeing the weapon takes, for the card that lodges it.
 * Null where the weapon's Impale names no DC.
 *
 * @param {string} impale    the fired trait's name, *Impale (12)*
 * @param {string[]} names   every trait the attack is made with
 * @returns {{dc: number, tear: number}|null}
 */
export function impalePull(impale, names = []) {
  const printed = Number(/\((\d+)\)/.exec(String(impale ?? ""))?.[1] ?? NaN);
  if (!Number.isFinite(printed)) return null;
  const e = enchantmentsIn(names).find(r => clausesOf(r).pullDC);
  const does = e ? clausesOf(e) : { pullDC: 0, tear: 1 };
  return { dc: printed + does.pullDC, tear: does.tear };
}

/* --------------------------------------------------------------- what is refused or given */

/** The names of the two enchantments a Disarm cannot take a weapon from: Sure-grip and Soulbound. */
export const gripOf = item => enchantmentsOn(item).find(e => clausesOf(e).noDisarm === true) ?? null;

/**
 * Is everything this creature could be Disarmed of beyond taking? A creature with attack rows in its block holds
 * those too, and a fist, a claw and a form's own attack are nobody's to take and are not counted.
 */
export function heldBeyondDisarm(actor) {
  if (actor?.type === "npc" && (actor.system?.attacks ?? []).length) return false;
  const held = (actor?.readyWeapons?.() ?? []).filter(i => !i.natural && !isUnarmed(i));
  return held.length > 0 && held.every(i => gripOf(i) !== null);
}

/** Is this one of the things a Sunder and a failed weapon cannot break: a Tempered one? */
export const temperedOf = item => enchantmentsOn(item).find(e => clausesOf(e).noSunder === true) ?? null;

/** A shield holds no Armor Points of its own, so its Tempered is not the suit's. */
const isSuit = item => item?.type === "armor" && item.system?.equipped === true
  && item.system?.shield !== true;

/** The worn suit whose Armor Points cannot be reduced, with its enchantment, or null. */
export function temperedSuit(actor) {
  for (const item of itemsOf(actor)) {
    if (!isSuit(item)) continue;
    const e = temperedOf(item);
    if (e) return { item, ...e };
  }
  return null;
}

/** What of a worn thing's Anchored bears: Shove and Hook at either grade, Prone at Greater. Null where none is worn. */
export function anchoredBy(actor) {
  const e = strongest(equippedEnchantments(actor)).find(r => r.key === "anchored");
  return e ? { ...e, noProne: clausesOf(e).noProne === true } : null;
}

/** Does the wearer swim at full Speed (Buoyant at Greater grade)? */
export const swimsFreely = actor => equippedEnchantments(actor).some(e => clausesOf(e).swims === true);

/** The Ward each weapon in hand gives by its runes (08 §5: *the wielder gains Ward 2 against it*), by school. */
export function runedWards(weapons = []) {
  const out = {};
  for (const w of weapons ?? []) {
    for (const e of enchantmentsOn(w)) {
      if (e.key !== "runed") continue;
      out[e.school] = (out[e.school] ?? 0) + clausesOf(e).ward;
    }
  }
  return out;
}

/** Does this weapon drink: 08's Thirsting. */
export const thirstingOf = item => enchantmentsOn(item).find(e => e.key === "thirsting") ?? null;

/** The Thirsting blades a creature has in hand. */
export const thirstingHeld = actor => (actor?.readyWeapons?.() ?? []).filter(i => !i.natural && thirstingOf(i));

/** Is this a thing its bearer cannot give away: 08's Soulbound. */
export const isSoulbound = item => enchantmentsOn(item).some(e => clausesOf(e).noGift === true);

/* ------------------------------------------------------------------------------ light */

/** What each enchantment's light looks like: a flame, or a steady pale glow. */
const GLOW = Object.freeze({
  flaming: row({ color: "#ff9a3d", animation: "torch" }),
  everbright: row({ color: "#cfe4ff", animation: null })
});

/**
 * **THE LIGHT AN EQUIPPED THING SHEDS** (08 §5: Everbright's *Dim light to 10 feet* and *Light to 20 feet*,
 * Flaming's *Light to 10 feet* and *20*), in the shape `light-sources.mjs#litLights` hands the token. *Light to
 * N* is Bright to N and Dim for as far again, as 08 §11's own light table is read (09 §3).
 *
 * @returns {Array<{item: object, key: string, source: {bright: number, dim: number, color: string, animation: string|null}}>}
 */
export function enchantmentLights(actor) {
  return equippedEnchantments(actor)
    .filter(e => clausesOf(e).light)
    .map(e => ({ item: e.item, key: `enchantment-${e.key}-${e.grade}`, source: { ...clausesOf(e).light, ...GLOW[e.key] } }));
}

/** Does this thing shed light while it is equipped, whatever it is doing now? */
export const shedsLight = item => enchantmentsOn(item).some(e => Boolean(clausesOf(e).light));

/* ---------------------------------------------------------------- the day a blade drinks */

/** 08's *any day*, in seconds of the world's clock. */
export const DAY_SECONDS = 86400;

/**
 * **THE END OF THIS DAY** (08 §5's Thirsting: *At the end of any day it has not killed, you take 1 Fatigue*), at
 * midnight on the world's clock. A kill settles the day it is made in, and so does the day a blade is first
 * held, so the stamp is this moment and the next day owed is the one that starts there
 * (`trait-corruption.mjs#clockTestsDue`).
 */
export const dayEnd = now => (Math.floor((Math.trunc(Number(now)) || 0) / DAY_SECONDS) + 1) * DAY_SECONDS;

/* ----------------------------------------------------------------------------- the census */

const LAW = "module/rules/enchantments.mjs";
const WRITE = "module/effects/enchantments.mjs";
const TRAITS = "module/rules/weapon-traits.mjs";
const FLOW = "module/dice/workflows.mjs";
const CARD = "module/dice/chat.mjs";
const DIALOG = "module/applications/roll-dialog.mjs";
const ACTIONS = "module/applications/actions.mjs";
const ACTOR = "module/documents/actor.mjs";
const CHARACTER = "module/data/actor/character.mjs";
const NPC = "module/data/actor/npc.mjs";
const SCHOOL = "module/rules/damage-spec.mjs";
const CLOCK = "module/effects/trait-clock.mjs";
const LIGHT = "module/rules/light-sources.mjs";
const TOKEN = "module/canvas/token-light.mjs";

const door = (file, fn, call) => Object.freeze({ file, fn, call });
/** One clause of 08's own words with the doors that carry it. */
const built = (grade, clause, ...doors) => Object.freeze({ grade, clause, doors: Object.freeze(doors) });
/** One clause no door carries, and why. */
const table = (grade, clause, reason) => Object.freeze({ grade, clause, reason });

const LINES = door(DIALOG, "prepareRoll", "enchantmentLines(");
const FORGED_RATING = door("module/rules/forge.mjs", "build", 'affix.name === "Fel-touched"');
const CONVERTS = door(SCHOOL, "schoolOfTraits", "CONVERTING_GRADE");
const LANDS = door(FLOW, "rollTest", "landEnchantment(l");
const SHEDS = [door(LIGHT, "litLights", "enchantmentLights(actor)"), door(TOKEN, "registerTokenLightHooks", "shedsLight(item)")];
const DISARM = [
  door(WRITE, "enchantmentManeuverRefusal", "heldBeyondDisarm"), door(FLOW, "useManeuver", "enchantmentManeuverRefusal("),
  door("module/effects/npc-disarm-use.mjs", "npcDisarmQueryHandler", "gripOf(heldItem("),
  door("module/effects/npc-disarm-apply.mjs", "layNpcDisarm", "gripOf("),
  door("module/effects/npc-disarm.mjs", "disarmedAttack", "gripOf(item)")
];
const UNSUNDERED = [
  door(CARD, "applySunderedFromCard", "temperedHolds(actor)"), door(WRITE, "enchantmentManeuverRefusal", "temperedSuit(t)"),
  door("module/effects/boss-doors.mjs", "bossFailLands", "temperedSuit(actor)"), door("module/effects/hit-marks.mjs", "layHitMark", "temperedHolds(victim)"),
  door("module/effects/rogue-rework.mjs", "landExpose", "temperedHolds(victim)"), door("module/effects/flamewaker-use.mjs", "flamewakerQueryHandler", "temperedSuit(victim)")
];

/**
 * **EVERY CLAUSE 08 §5 PRINTS FOR AN ENCHANTMENT**, in the chapter's words, each with the door that carries it or
 * the reason none does. The grade is the line it stands on; `both` is a sentence printed under the two. The
 * Vitest reads the chapter for the words, strips each door's file of comments for its call, and holds the reasons
 * under `ENCHANTMENT_REASON_CEILING`.
 */
export const ENCHANTMENT_DOORS = Object.freeze({
  keen: [
    built("lesser", "Critical Injury on a 19 as well as a 20", door(TRAITS, "weaponTraitEffects", "craft.criticalOn")),
    built("greater", "Critical Injury on an 18, 19, or 20", door(TRAITS, "weaponTraitEffects", "craft.criticalOn"))
  ],
  balanced: [
    built("lesser", "Boon on Parry with this weapon", LINES, door(LAW, "enchantmentLines", "parryBoons")),
    built("greater", "Boon on Parry", LINES, door(LAW, "enchantmentLines", "parryBoons")),
    built("greater", "Riposte costs 2 Momentum", door("module/rules/maneuvers.mjs", "maneuverCost", "clausesOf(balanced).riposte"), door(ACTOR, "maneuverContext", "enchantmentsOn(i)"))
  ],
  everbright: [
    table("lesser", "Never rusts or dulls", "nothing in the system rusts or dulls a thing"),
    built("lesser", "Dim light to 10 feet", ...SHEDS),
    table("greater", "proof against corrosion and curses", "nothing in the system corrodes or curses a thing"),
    built("greater", "Light to 20 feet", ...SHEDS),
    table("both", "cost the weapon its Concealable trait at either grade", "Concealable is the table's: no Test reads it")
  ],
  suregrip: [
    built("lesser", "Cannot be Disarmed", ...DISARM),
    table("lesser", "Numbed does not make you drop it", "nothing makes a Numbed creature drop what it holds"),
    table("greater", "returns to your hand from 30 feet as a Reaction", "the Lesser line already keeps it from being Disarmed, and nothing tracks a weapon lying out of reach")
  ],
  whispering: [
    built("lesser", "Direction of the nearest named creature within 100 feet", door("module/effects/witch-hunter-features.mjs", "whisperingSources", "whisperingOf(")),
    built("greater", "Within 300 feet, and roughly how many", door("module/effects/witch-hunter-features.mjs", "whisperingSources", "whisperingOf("))
  ],
  muffled: [
    built("lesser", "Encumbering imposes no Bane on Stealth Tests", door(CHARACTER, "prepareDerivedData", "encumberingBanes("), door(CHARACTER, "prepareDerivedData", "grants: suitWords")),
    built("greater", "no Speed penalty from Encumbering", door("module/rules/speed.mjs", "speedParts", "GREATER_MUFFLED.test("), door(CHARACTER, "prepareDerivedData", "grants: suitWords"))
  ],
  hushed: [
    built("lesser", "Boon on Stealth Tests", LINES, door(LAW, "enchantmentLines", "does.boon?.skills.includes(skill)")),
    table("greater", "no Bane for moving at full Speed while hidden", "no door lays that Bane, so there is none to lift")
  ],
  anchored: [
    built("lesser", "Shove and Hook do not move you", door(FLOW, "rollTest", "anchoredBy(victim)"), door(CARD, "applyConditionFromCard", "anchoredBy(actor)")),
    built("greater", "nothing knocks you Prone against your will", door("module/effects/inflict.mjs", "inflictHere", "anchoredBy(victim)?.noProne"), door(CARD, "applyConditionFromCard", "anchored.noProne"))
  ],
  tempered: [
    built("lesser", "Its Armor Points cannot be reduced", ...UNSUNDERED),
    built("lesser", "Sundering does not break it", door(CARD, "applySunderedFromCard", "temperedHolds(actor)")),
    built("greater", "it never needs repair", door("module/effects/equipment-repair.mjs", "prepareUnreliableDamage", "temperedOf(weapon)")),
    table("greater", "no ordinary means destroys it", "nothing in the system destroys a thing; a GM who deletes one is not ordinary means")
  ],
  deflecting: [
    built("lesser", "Block reduces damage by 6 rather than 4", door("module/rules/blocks.mjs", "blockFor", "deflectingBase(")),
    built("greater", "Block reduces damage by 8", door("module/rules/blocks.mjs", "blockFor", "deflectingBase(")),
    table("greater", "works against an attack you cannot see", "Block is never refused for an unseen attacker, so there is no refusal to lift")
  ],
  buoyant: [
    built("lesser", "Boon on Athletics Tests to swim, whatever you are wearing", LINES, door(LAW, "enchantmentLines", "does.asked?.skills.includes(skill)")),
    built("greater", "you swim at full Speed", door("module/canvas/behaviors.mjs", "movementFactsOf", "swimsFreely(actor)")),
    table("greater", "your armor cannot drown you", "no door drowns anybody")
  ],
  quilted: [
    built("lesser", "Boon on Body Resilience Tests against cold, heat and exposure", LINES, door(LAW, "enchantmentLines", "clausesOf(e).body"), door(CARD, "rollResists", "castSchool")),
    table("greater", "a night without shelter costs you no Fatigue", "nothing tracks shelter or charges for a night without it")
  ],
  gleaming: [
    built("lesser", "Boon on Leadership and Intimidation Tests while worn openly", LINES, door(LAW, "enchantmentLines", "does.boon?.skills.includes(skill)")),
    built("greater", "Boon on Barter wherever the make is recognized", LINES, door(LAW, "enchantmentLines", "does.asked?.skills.includes(skill)"))
  ],
  barbed: [
    built("lesser", "The Strength DC to free this weapon's Impale rises by 2", door(FLOW, "rollTest", "impalePull(")),
    built("greater", "Rises by 4", door(FLOW, "rollTest", "impalePull(")),
    built("greater", "a failed pull tears for 2 rather than 1", door(FLOW, "rollTest", "impalePull("))
  ],
  swift: [
    built("lesser", "Reload (X) falls by 1, to a minimum of 0", door("module/rules/reload.mjs", "reloadCost", "Math.max(swift, 1)")),
    built("greater", "Falls by 2, to a minimum of 0", door("module/rules/reload.mjs", "reloadCost", "Math.max(swift, 2)"))
  ],
  farshot: [
    built("lesser", "No Bane for shooting past this weapon's Range", door(TRAITS, "weaponTraitEffects", "farshot([name]).noLongBane"), door(DIALOG, "prepareRoll", "weaponEffects?.cancelsBane")),
    built("greater", "its Range is doubled", door(ACTIONS, "attackWithDialog", "farshot(traitNames"))
  ],
  flaming: [
    built("lesser", "On SL 2, 1 Fire damage at the start of its next turn", LANDS, door(WRITE, "landEnchantment", "layTickBy(")),
    built("lesser", "Light to 10 feet", ...SHEDS),
    built("greater", "Damage becomes Fire", CONVERTS),
    built("greater", "On SL 2, 2 instead", LANDS, door(WRITE, "landEnchantment", "layTickBy(")),
    built("greater", "Light to 20 feet", ...SHEDS),
    table("greater", "cannot be hidden", "whether a light can be hidden is the table's")
  ],
  frostbound: [
    built("lesser", "On SL 2, the target's Speed drops 10 feet until their next turn", LANDS, door(WRITE, "landEnchantment", "laySpeedDrop(")),
    built("greater", "Damage becomes Frost", CONVERTS),
    built("greater", "On SL 2, the target is Slowed instead", LANDS, door(WRITE, "landEnchantment", "inflictCondition("))
  ],
  blessed: [
    built("lesser", "Boon on attacks against the undead", door(DIALOG, "prepareRoll", "typeBoonLines(")),
    built("greater", "Damage becomes Holy", CONVERTS),
    built("greater", "A wielder carrying Fel or Undeath Corruption takes 1 damage per attack made with it", door(FLOW, "rollTest", "blessedToll("), door(WRITE, "payBlessedToll", "loseHealth("))
  ],
  shadowed: [
    built("lesser", "Boon on Stealth Tests while it is drawn", LINES, door(LAW, "enchantmentLines", "does.boon?.skills.includes(skill)")),
    built("greater", "Damage becomes Shadow", CONVERTS),
    built("greater", "On SL 2, a Bane on the target's next Spirit Resilience Test", LANDS, door(WRITE, "landEnchantment", "resilience: l.bane.resilience"), door("module/rules/banes.mjs", "baneSpentBy", "row.resilience !== resilience"))
  ],
  stormcalled: [
    built("lesser", "Add 1 damage against Armor Points 4 or more", door(FLOW, "rollTest", "armoredDamage(")),
    built("greater", "Damage becomes Nature", CONVERTS),
    built("greater", "Add 2 instead", door(FLOW, "rollTest", "armoredDamage(")),
    built("greater", "On SL 2, the target loses their next Reaction", door(LAW, "enchantmentLandings", 'kind: "reaction"'), door(FLOW, "rollTest", "loseReaction("))
  ],
  arcanum: [
    built("lesser", "Spend 1 Power on a hit to add 1 damage", door(ACTOR, "riderLines", "arcanumRider(")),
    built("greater", "Damage becomes Arcane", CONVERTS),
    built("greater", "Add 2 instead", door(ACTOR, "riderLines", "arcanumRider(")),
    built("greater", "A wielder with no Power pool gains nothing", door(LAW, "arcanumRider", "powerPoolFor("))
  ],
  plaguebound: [
    built("lesser", "On SL 2, Body Resilience at DC 12 or 1 Fatigue", door(FLOW, "rollTest", "f.fatigueTest.dc"), door(CARD, "rollResists", "plagueboundFailed(")),
    built("lesser", "Once a month, a living wielder makes a Body Resilience Test at DC 12 plus twice their tier", door(CLOCK, "advanceTraitClocks", "traitExposures(")),
    built("lesser", "they gain 1 Undeath Corruption", door(CLOCK, "advanceTraitClocks", "corruptionExposure(")),
    built("greater", "Damage becomes Shadow", CONVERTS),
    table("greater", "The Fatigue clears only with treatment", "Fatigue is one number with no record of what gave it, so what a rest may clear is the table's"),
    built("greater", "the Corruption Test comes weekly", door(CLOCK, "advanceTraitClocks", "traitExposures("))
  ],
  feltouched: [
    // On the item as it is made, so the blow reads it off the item's own Rating and never adds it twice.
    built("lesser", "Damage Rating +1", FORGED_RATING),
    built("lesser", "On a natural 1, make a Spirit Resilience Test at DC 12 plus twice your tier", door(FLOW, "rollTest", "traitExposures(")),
    built("lesser", "gain 1 Fel Corruption", door(FLOW, "rollTest", "corruptionExposure(")),
    built("greater", "Damage becomes Fel", CONVERTS),
    built("greater", "Damage Rating +2", FORGED_RATING),
    built("greater", "make that Test each time an attack or effect of yours reduces a creature to 0 Health", door(ACTOR, "_legendaryAfterBlow", 'traitExposuresOn(killer, "kill")')),
    built("greater", "gain 1 Fel Corruption", door(ACTOR, "_legendaryAfterBlow", "corruptionExposure("))
  ],
  thirsting: [
    built("bound", "When it reduces a living creature to 0 Health, by an attack or by an effect of yours, recover Health equal to your tier", door(ACTOR, "_legendaryAfterBlow", "thirstAfterKill("), door(WRITE, "thirstAfterKill", "applyHealing(")),
    built("bound", "At the end of any day it has not killed, you take 1 Fatigue", door(CLOCK, "advanceTraitClocks", "thirstUnfed("))
  ],
  soulbound: [
    built("bound", "It cannot be Disarmed", ...DISARM),
    table("bound", "taken from you", "nothing takes a held thing but a Disarm; the GM who moves one has decided it"),
    table("bound", "returns to your hand at the start of your turn", "a thrown or dropped weapon never leaves the hand on the sheet, so there is nothing to return"),
    built("bound", "You cannot give it away willingly", door("module/rules/trade.mjs", "tradeRefusal", "isSoulbound(item)"))
  ],
  runed: [
    table("bound", "The school is chosen when the runes are cut and cannot be changed", "the school is part of the trait's name, and nothing but the GM's edit changes it"),
    built("bound", "The weapon deals that school's damage", door(SCHOOL, "schoolOfTraits", "readEnchantment(text)?.school")),
    built("bound", "the wielder gains Ward 2 against it", door(CHARACTER, "prepareDerivedData", "runedWards("), door(NPC, "prepareDerivedData", "runedWards("))
  ],
  sundering: [
    built("bound", "On a Critical Injury you inflict, the target's armor breaks", door(CARD, "applySunderedFromCard", "sunderedChanges(")),
    built("bound", "Reduce its Armor Points by 2 until somebody repairs it", door(CARD, "applySunderedFromCard", "sunderedChanges("))
  ]
});

/** How many clauses may stand on a reason. It may only fall. */
export const ENCHANTMENT_REASON_CEILING = 15;
