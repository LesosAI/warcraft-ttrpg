/**
 * **A SCHOOL NAMED AS YOU CAST** (D-2237; the lead: *"Yes we need to build this"*). Pure: no
 * Foundry imports (CLAUDE.md §3).
 *
 * Four of 07's spells ask the caster to name a school at the cast, and nothing asked: Dampen Magic
 * laid no Ward at all, because `spell-effects.mjs#seedApplies` reads a Ward sentence that names its
 * school (*Ward 3 against Frost*) and *against that school* names none. The school is the CASTER'S
 * answer, so no reader of the sentence can supply it; it is asked once, through the one chooser,
 * at `workflows.castSpell` before anything is paid, recorded on the card (`NAMED_SCHOOL_FLAG`) and
 * read from there by each door below.
 *
 * **A HAND TABLE, NOT A PARSER STAMP.** What each spell does with the answer differs (a Ward laid,
 * a Ward and a once-only negation laid, a shield's rate and a condition refusal, the table's call),
 * and none of it is a number a sentence could restate wrongly; a field stamped on every spell would
 * be a schema change, a migration and a pack diff to carry a four-row table. `NAMED_SCHOOL_RE` is
 * what the census reads off 07, and it fails a spell that names a school at the cast with no row.
 *
 * - `ward`: the Ward the Apply lays against the school, as a `final` change on `system.ward.<school>`
 *   (05's cap of 10 still applies after it: `ward.mjs#wardCap` runs last in both models).
 * - `negate`: 07's Prismatic Cascade, *the first time each target would take damage of that school it
 *   takes none at all*: a once-only shield wall (`blocks.mjs#SHIELD_WALL_FLAG`) scoped to the school,
 *   riding the effect the Apply lays, read at the one damage door (`effects/shield-walls.mjs`).
 * - `shield`: 07's Prismatic Shield: the school rides the Sustain entry, which the Mana Shield door
 *   reads for its rate and the spell condition doors read for their refusal.
 * - `table`: 07's Unweave: *may not benefit from a spell of the school you name* is carried by no
 *   condition and stays the table's (D2 §12); the card says the school in words.
 */

import { AZEROTH } from "../config.mjs";
import { damageSchoolOf } from "./schools.mjs";

/** The card flag that records the school named at the cast. */
export const NAMED_SCHOOL_FLAG = "namedSchool";

/** 07's two wordings: *Name a school as you cast* and *the school you name as you cast*. */
export const NAMED_SCHOOL_RE = /\bName a school as you cast\b|\bthe school you name as you cast\b/i;

/** Every spell in 07 that names a school at the cast, by identifier, and what it does with it. */
export const NAMED_SCHOOL_SPELLS = Object.freeze({
  "dampen-magic": Object.freeze({ ward: 2 }),
  "prismatic-cascade": Object.freeze({ ward: 3, negate: true }),
  "prismatic-shield": Object.freeze({ shield: true }),
  "unweave": Object.freeze({ table: true }),
  // The Spellbreaker's two (07, Restricted Spellbreaker; slice SB-C): Ley Circle's ally Ward is the area's
  // remains row, given the school the cast named (`namedAreaTick`), and its enemy's price is the cast door's
  // (`effects/spellbreaker-spells.mjs#spellbreakerCostMore`); Shared Ward lays Ward 3 through the Apply.
  "ley-circle": Object.freeze({ area: true }),
  "shared-ward": Object.freeze({ ward: 3 })
});

/**
 * **AN AREA'S WARD AGAINST THE SCHOOL NAMED AT THE CAST** (07's Ley Circle: *Each ally inside the circle has Ward 2
 * against that school*): every remains row the reader marked `wardNamed` takes the named school, so the aura door
 * lays it as it lays Hallowed Ground's Ward. The descriptor as it was where the cast named no school.
 *
 * **And 04's Deep Wards** (*The Ward that Quick Ward, Ley Circle and Shared Ward give rises by 1 per rank*; agent
 * SB-B): `more` is added to the named row's Ward, worked out at the cast off the caster's talent.
 *
 * @param {object|null} areaTick  a card's `areaTick`
 * @param {string|null} school
 * **And 04's Circle Keeper** (*At rank 2 you name two schools as you cast it, and its Ward ... apply to both*): `also`
 * is the second school, which the named row's Ward takes beside the first.
 *
 * @param {{more?: number, also?: string|null}} [o]
 */
export function namedAreaTick(areaTick, school, { more = 0, also = null } = {}) {
  const key = cleanNamedSchool(school);
  if (!areaTick || !key || !Array.isArray(areaTick.remains)) return areaTick ?? null;
  if (!areaTick.remains.some(row => row?.wardNamed)) return areaTick;
  const raise = Math.max(0, Math.trunc(Number(more)) || 0);
  const second = cleanNamedSchool(also);
  const schools = second && second !== key ? [key, second] : [key];
  return { ...areaTick, remains: areaTick.remains.map(row => (row?.wardNamed && row.ward ? { ...row, ward: { ...row.ward, schools, ...(raise ? { amount: (Number(row.ward.amount) || 0) + raise } : {}) } } : row)) };
}

/** Whether an entry's effect names a school at the cast (HTML or plain). */
export function namesSchoolAtCast(effect = "") {
  return NAMED_SCHOOL_RE.test(String(effect ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " "));
}

/** The table's row for a spell identifier, or null. */
export function namedSchoolRow(identifier) {
  return typeof identifier === "string" && Object.hasOwn(NAMED_SCHOOL_SPELLS, identifier) ? NAMED_SCHOOL_SPELLS[identifier] : null;
}

/** The schools the chooser offers: the seven damage schools (`AZEROTH.schools`), never Death. */
export function namedSchoolKeys() {
  return Object.keys(AZEROTH.schools);
}

/** A school answer held to the seven, or null. */
export function cleanNamedSchool(school) {
  return typeof school === "string" && Object.hasOwn(AZEROTH.schools, school) ? school : null;
}

/** The Ward the row lays against the school, as the Apply's `final` changes. */
export function namedWardChanges(row, school) {
  const key = cleanNamedSchool(school);
  const n = Math.trunc(Number(row?.ward)) || 0;
  if (!key || n <= 0) return [];
  return [{ key: `system.ward.${key}`, type: "add", value: String(n) }];
}

/**
 * The once-only negation a row lays beside its Ward: a shield wall the damage door reads, scoped to
 * the school (`school`), never deleted when it is spent (`keep`) because the effect carries the Ward.
 *
 * @returns {{name: string, cut: "negate", scope: "every", count: 1, school: string, keep: true}|null}
 */
export function namedSchoolWall(row, school, name = "") {
  const key = cleanNamedSchool(school);
  if (row?.negate !== true || !key) return null;
  return { name: String(name ?? ""), cut: "negate", scope: "every", count: 1, school: key, keep: true };
}

/**
 * **HOW MUCH OF A BLOW IS OF ONE SCHOOL** (MY READING, for the lead): the blow's own type is its
 * main amount, and each second amount (`mitigation.mjs#resolveDamage`'s `parts`) is already inside
 * the total. What has been taken off the total since the parts were recorded comes off the main
 * amount first, so the school's share never exceeds what reaches the door.
 *
 * @param {{amount: number, type?: string|null, parts?: Array<{type: string, damage: number}>|null, school: string|null}} o
 * @returns {number}
 */
export function namedShare({ amount = 0, type = null, parts = null, school = null } = {}) {
  const total = Math.max(0, Math.trunc(Number(amount)) || 0);
  if (!school || total <= 0) return 0;
  const rows = Array.isArray(parts) ? parts.filter(p => p && typeof p === "object") : [];
  const dmg = p => Math.max(0, Math.trunc(Number(p.damage)) || 0);
  const partsAll = Math.min(total, rows.reduce((n, p) => n + dmg(p), 0));
  const partsNamed = Math.min(partsAll, rows.filter(p => p.type === school).reduce((n, p) => n + dmg(p), 0));
  const main = total - partsAll;
  return Math.min(total, partsNamed + (type === school ? main : 0));
}

/** A blow with that school's share taken out: the amount, and the parts with that school's emptied. */
export function withoutSchool({ amount = 0, type = null, parts = null, school = null } = {}) {
  const share = namedShare({ amount, type, parts, school });
  const total = Math.max(0, Math.trunc(Number(amount)) || 0);
  return {
    share,
    amount: total - share,
    parts: Array.isArray(parts) ? parts.map(p => (p && typeof p === "object" && p.type === school ? { ...p, damage: 0 } : p)) : parts
  };
}

/**
 * **WHICH OF THE CREATURE'S HELD SHIELDS REFUSES A CONDITION FROM A SPELL** (07's Prismatic Shield:
 * *you cannot gain a condition from a spell of that school*): the first Sustain entry of a shield row
 * whose named school is the spell's. A Death spell is a Shadow spell here (MY READING: the chooser
 * offers the seven damage schools, and a Death spell's damage is Shadow, `schools.mjs#damageSchoolOf`).
 *
 * @param {Array<object>} held  the creature's `sustaining` entries
 * @param {string|null} spellSchool  the spell's own school (its item's `system.school`)
 * @returns {object|null}
 */
export function shieldRefusingSchool(held = [], spellSchool = null) {
  const school = damageSchoolOf(spellSchool);
  if (!school) return null;
  return (held ?? []).find(e => e && e.sustainTransfer == null && namedSchoolRow(e.identifier)?.shield === true
    && e[NAMED_SCHOOL_FLAG] === school) ?? null;
}
