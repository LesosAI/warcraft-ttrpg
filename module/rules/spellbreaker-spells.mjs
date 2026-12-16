/**
 * **THE SPELLBREAKER'S EIGHT SPELLS, AS LAW** (07, Arcane, *Restricted Spellbreaker*; the three-classes plan,
 * slice SB-C). Pure: no Foundry imports (CLAUDE.md §3). The doors are `effects/spellbreaker-spells.mjs`.
 *
 * The Necromancer's, the Sovereign's and the Demon Hunter's shape (D-1099, D-1243, D-1540): a spell the
 * Spellbreaker ALONE holds is carried by the Spellbreaker doors for any caster, a creature's Spells line included
 * (`spellbreakerCaster`); a spell it SHARES with the Mage, the Druid or the Chronomancer (Amplify Magic, Detect
 * Magic, Dampen Magic, Mana Lattice, Nullify) is carried only where the caster holds the class - and none of the
 * five has a Spellbreaker door, so every class casts them exactly as before.
 *
 * Every number the doors use is read off the entry's own words (`read*`), and the census
 * (`spellbreaker-spells.test.mjs`) reads the pack: `SB_SPELL_AUTOMATION` is a row for each spell naming the doors
 * that carry it, a `table` clause the table keeps or a `reason` under a ceiling that may only fall, and
 * `SB_SPELL_DOORS` names each door's call site BY FUNCTION, found with the comments blanked.
 *
 * What a generic door already does is not done twice: Mana Pulse's and Mana Rebuke's Arcane damage are the card's
 * (`system.damage`), Mana Void's Silenced is the area's tick (`system.areaTick`, `rules/area-ticks.mjs`), Ley
 * Circle's ally Ward is the area's remains row (the aura door), Shared Ward's Ward is the named-school Apply
 * (`rules/named-school.mjs`), and both Sustains' upkeep is `rules/upkeep.mjs`'s.
 */
import { damageSchoolOf } from "./schools.mjs";
import { chargeSchool } from "./spellcharge.mjs";
import { resolveRecordedDamage } from "./damage-record.mjs";

/** The class's name as 07's Restricted line and `system.classes` write it. */
export const SPELLBREAKER = "Spellbreaker";

/**
 * **THE EIGHT SPELLS 07 RESTRICTS TO THE SPELLBREAKER** (3 at tier 1, 3 at tier 2, 2 at tier 3), by identifier.
 * The census holds this list to the pack both ways.
 */
export const SB_OWN_SPELLS = Object.freeze([
  "mana-fetter", "quick-ward", "mana-pulse",
  "ley-circle", "sapping-thread", "mana-rebuke",
  "shared-ward", "mana-void"
]);

/** The five Arcane spells 07 shares with the Spellbreaker: each keeps the doors it already had. */
export const SB_SHARED_SPELLS = Object.freeze(["amplify-magic", "detect-magic", "dampen-magic", "mana-lattice", "nullify"]);

/** The card flag a Spellbreaker cast's plan rides (the Resist door's guard). */
export const SB_CARD_FLAG = "sbSpell";
/** Mana Fetter's carrier on the creature that failed: `{more, by, cast, messageId}`. */
export const FETTER_FLAG = "sbFetter";
/** Quick Ward's laid Ward: `{by, school, amount, gain, messageId, index, gained}`. */
export const SPELL_WARD_FLAG = "sbSpellWard";
/** The gains a caster has been given by a card, by claim key (one gain a key). */
export const GAINS_FLAG = "sbSpellGains";
/** The cards whose Resist landed on a creature, by message id (one landing a creature a card). */
export const LANDED_FLAG = "sbSpellLanded";
/** The named source a spell's Spellcharge gain carries (`rules/named-gains.mjs#SPELLCHARGE_GAIN_SOURCES`). */
export const SPELL_GAIN_SOURCE = "spell";

const int = v => Math.max(0, Math.trunc(Number(v)) || 0);

/** HTML to flat text. */
function flat(text) {
  return String(text ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
}

const WORDS = Object.freeze({ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 });

/* ------------------------------------------------------------------ */
/*  Scope                                                               */
/* ------------------------------------------------------------------ */

/**
 * Whether the Spellbreaker doors carry this cast.
 *
 * @param {string[]} spellClasses   the spell's `system.classes`
 * @param {string[]} casterClasses  the caster's class names (`AzerothActor#classNames`); none for a creature
 */
export function spellbreakerCaster(spellClasses = [], casterClasses = []) {
  const classes = Array.isArray(spellClasses) ? spellClasses : [];
  if (!classes.includes(SPELLBREAKER)) return false;
  if (classes.every(c => c === SPELLBREAKER)) return true;
  return (casterClasses ?? []).includes(SPELLBREAKER);
}

/**
 * **THE CAST IS ONE A SPELLBREAKER DOOR CARRIES**: in scope and one of the eight. A shared spell never loads the
 * module (the lessons' *dynamic import costs about 1.2 s* finding).
 *
 * @param {{classes?: string[], identifier?: string}} sys
 * @param {string[]} casterClasses
 */
export function sbSpellCast(sys = {}, casterClasses = []) {
  return SB_OWN_SPELLS.includes(sys?.identifier) && spellbreakerCaster(sys?.classes ?? [], casterClasses);
}

/** Whether a spell card's flags carry a Spellbreaker plan (read before any import). */
export function sbCardFlags(flags = {}) {
  return Boolean(flags && flags.kind === "spell" && flags[SB_CARD_FLAG] && typeof flags[SB_CARD_FLAG] === "object");
}

/* ------------------------------------------------------------------ */
/*  The readers: every number off the entry's own words                 */
/* ------------------------------------------------------------------ */

/** Mana Fetter: *each spell it casts costs 2 more Mana or Power for the duration, and it may repeat the Test at the end of each of its turns*. */
export function readFetter(effect = "") {
  const s = flat(effect);
  const m = /\beach spell it casts costs (\d+) more Mana or Power for the duration\b/.exec(s);
  if (!m) return null;
  return { more: Number(m[1]), repeat: /\bit may repeat the Test at the end of each of its turns\b/.test(s) ? "turnEnd" : null };
}

/** Quick Ward: *gains Ward 2 against that spell's school* and *The first time this Ward reduces damage ... you gain 1 Spellcharge*. */
export function readQuickWard(effect = "") {
  const s = flat(effect);
  const ward = /\bThe target gains Ward (\d+) against that spell's school for the duration, and the Ward applies to that spell\b/.exec(s);
  const gain = /\bThe first time this Ward reduces damage or a Success Level, you gain (\d+) Spellcharge of that school\b/.exec(s);
  if (!ward) return null;
  return { amount: Number(ward[1]), gain: gain ? Number(gain[1]) : 0 };
}

/** Mana Pulse: *On a failure it takes 2 Arcane damage and loses 1 Power, and on a success ... loses no Power*. */
export function readPulse(effect = "") {
  const s = flat(effect);
  const m = /\bOn a failure it takes (\d+) ([A-Z][a-z]+) damage and loses (\d+) Power, and on a success it takes half of that, rounded down, and loses no Power\b/.exec(s);
  if (!m) return null;
  return { damage: Number(m[1]), type: m[2].toLowerCase(), power: Number(m[3]), passPower: 0, who: /^Each enemy in the area\b/.test(s) ? "enemy" : "creature" };
}

/** A self-centred area's radius: *A 10 ft radius centered on you*. */
export function readSelfRadius(target = "") {
  const m = /^A (\d+) ft radius centered on you$/.exec(String(target ?? "").trim());
  return m ? Number(m[1]) : null;
}

/** Ley Circle: *Each ally inside the circle has Ward 2 against that school. An enemy inside the circle pays 2 more ...*. */
export function readCircle(effect = "") {
  const s = flat(effect);
  const ward = /\bEach ally inside the circle has Ward (\d+) against that school\b/.exec(s);
  const more = /\bAn enemy inside the circle pays (\d+) more Mana or Power for each spell of that school it casts\b/.exec(s);
  if (!ward || !more) return null;
  return { ward: Number(ward[1]), more: Number(more[1]) };
}

/** Sapping Thread: the Power lost and the Spellcharge gained, on a failure and on a success. */
export function readSapping(effect = "") {
  const s = flat(effect);
  const fail = /\bOn a failure it loses (\d+) Power, and you gain (\d+) Spellcharge of the school of the spell it cast most recently\b/.exec(s);
  const pass = /\bOn a success it loses (\d+) Power, and you gain (\d+) Spellcharge of that school\b/.exec(s);
  if (!fail || !pass) return null;
  return { fail: { power: Number(fail[1]), charge: Number(fail[2]) }, pass: { power: Number(pass[1]), charge: Number(pass[2]) } };
}

/** Mana Rebuke: *It takes 5 Arcane damage. At SL 2, its Casting Test takes a Bane.* */
export function readRebuke(effect = "") {
  const s = flat(effect);
  const hit = /\bIt takes (\d+) ([A-Z][a-z]+) damage\b/.exec(s);
  const bane = /\bAt SL (\d+), its Casting Test takes a Bane\b/.exec(s);
  if (!hit || !bane) return null;
  return { damage: Number(hit[1]), type: hit[2].toLowerCase(), sl: Number(bane[1]), banes: 1 };
}

/** Shared Ward: *Each target gains Ward 3 against that school ... Once a round, when one of these Wards reduces damage, you gain 1 Spellcharge*. */
export function readSharedWard(effect = "", target = "") {
  const s = flat(effect);
  const ward = /\bEach target gains Ward (\d+) against that school for the duration\b/.exec(s);
  const gain = /\bOnce a round, when one of these Wards reduces damage, you gain (\d+) Spellcharge of that school\b/.exec(s);
  const most = /^Up to (\w+) allies$/.exec(String(target ?? "").trim());
  if (!ward) return null;
  return { ward: Number(ward[1]), gain: gain ? Number(gain[1]) : 0, perRound: Boolean(gain), max: most ? (WORDS[most[1].toLowerCase()] ?? (Number(most[1]) || null)) : null };
}

/** The reaction spells' triggers, read so the census holds the words: Quick Ward's and Mana Rebuke's. */
export function readReactionTrigger(effect = "") {
  const s = flat(effect);
  if (/^Cast as a Reaction when a spell is about to affect a creature within range\b/.test(s)) return "spellAboutToAffect";
  if (/^Cast as a Reaction when a creature you can see within range makes a Casting Test, before it rolls\b/.test(s)) return "castingTest";
  return null;
}

/* ------------------------------------------------------------------ */
/*  The law                                                             */
/* ------------------------------------------------------------------ */

/**
 * **WHAT MANA FETTER ADDS TO A SPELL'S PRICE** off a creature's effects: the highest fetter standing (MY READING: two
 * fetters on one creature do not stack, as two castings of one spell never do; a second casting by the same caster
 * replaces the first).
 *
 * @param {Iterable<{disabled?: boolean, active?: boolean, flags?: object}>} effects
 */
export function fetterMoreOf(effects = []) {
  let most = 0;
  for (const e of effects ?? []) {
    if (!e || e.disabled === true || e.active === false) continue;
    const f = e.flags?.["azeroth-rpg"]?.[FETTER_FLAG];
    if (f && typeof f === "object") most = Math.max(most, int(f.more));
  }
  return most;
}

/**
 * **WHAT LEY CIRCLE ADDS** for a creature casting a spell of `school`: the highest circle of that school it stands in
 * as the circle-caster's enemy (`circles` is `[{school, more}]`, already judged inside and enemy). A Death spell is a
 * Shadow spell here, as every school-keyed reading takes it (`schools.mjs#damageSchoolOf`; MY READING). Two circles
 * of one school do not stack (MY READING).
 *
 * @param {Array<{school: string, more: number}>} circles
 * @param {string|null} school  the spell's own school
 */
export function circleMoreFor(circles = [], school = null) {
  const s = damageSchoolOf(school);
  if (!s) return 0;
  let most = 0;
  for (const c of circles ?? []) if (c?.school === s) most = Math.max(most, int(c.more));
  return most;
}

/**
 * **THE SPELLBREAKER'S ADDITION TO A CAST'S PRICE**: Mana Fetter's and Ley Circle's, added together (MY READING: two
 * spells, two prices), before the caster's discounts, as Curse of Tongues' is.
 */
export function sbCostMore({ effects = [], circles = [], school = null } = {}) {
  return fetterMoreOf(effects) + circleMoreFor(circles, school);
}

/** Whether a creature might pay more: it carries a fetter, or a circle stands on its scene (the cheap guard before any import). */
export function sbCostMayRise({ effects = [], regions = [] } = {}) {
  if (fetterMoreOf(effects) > 0) return true;
  for (const r of regions ?? []) if (r?.flags?.["azeroth-rpg"]?.identifier === "ley-circle") return true;
  return false;
}

/** Mana Pulse's Power lost: the failure's, none on a success. */
export function pulseLoss(read, passed = false) {
  return read && !passed ? int(read.power) : 0;
}

/** Sapping Thread's outcome: `{power, charge}` for a failure or a success. */
export function sappingOutcome(read, passed = false) {
  if (!read) return { power: 0, charge: 0 };
  const row = passed ? read.pass : read.fail;
  return { power: int(row?.power), charge: int(row?.charge) };
}

/** Mana Rebuke's Bane: one where the cast's SL reaches the entry's. */
export function rebukeBanes(read, sl = 0) {
  return read && Number(sl) >= Number(read.sl) ? int(read.banes) : 0;
}

/**
 * **THE SPELL QUICK WARD ANSWERS**: the most recent successful spell card (newest first) that names the creature and
 * whose row on it has not landed yet, cast by someone other than the Spellbreaker. Pure: the caller hands the cards
 * newest first as `{id, flags}`, `rowIs(row)` saying whether a target row is the creature and `landed(flags, index)`
 * whether that row's Apply has run.
 *
 * @returns {{messageId: string, index: number, school: string|null}|null}
 */
export function incomingSpell(cards = [], { casterUuid = null, rowIs = () => false, landed = () => false } = {}) {
  for (const card of cards ?? []) {
    const f = card?.flags ?? {};
    if (f.kind !== "spell" || f.success === false || (casterUuid && f.caster === casterUuid)) continue;
    const rows = Array.isArray(f.targets) ? f.targets : [];
    const index = rows.findIndex(row => rowIs(row));
    if (index < 0 || landed(f, index)) continue;
    return { messageId: String(card.id), index, school: incomingSchool(f, index) };
  }
  return null;
}

/**
 * *That spell's school*: the damage school the card's row resolved for the creature where it deals damage, else the
 * spell's own school as a damage school (a Death spell is Shadow, `schools.mjs#damageSchoolOf`; MY READING, since a
 * Ward is held against one of the seven damage schools).
 */
export function incomingSchool(flags = {}, index = 0) {
  const input = flags?.damageByTarget?.[index]?.mitigationSource?.input ?? null;
  if (input?.kind === "magical" && typeof input.school === "string" && input.school) return input.school;
  return damageSchoolOf(flags?.castSchool ?? flags?.spellSchool ?? null) ?? damageSchoolOf(flags?.damageSchool ?? null);
}

/**
 * **QUICK WARD APPLIED TO THE SPELL IT ANSWERS** (*the Ward applies to that spell*): the card's row for the creature
 * resolved again with the Ward added, off the resolver inputs the row recorded (`rules/damage-record.mjs`), so the
 * Ward meets the blow exactly where every other Ward does (after Armor Points, before the SL). Null where the row
 * recorded no inputs or meets no Ward of that school.
 *
 * @param {object} row  a card's `damageByTarget` (or `passedByTarget`) row
 * @param {{school: string, amount: number}} ward
 * @returns {object|null}  the row as it now lands, `quickWardPrevented` beside it
 */
export function quickWardRow(row, { school = null, amount = 0 } = {}) {
  const source = row?.mitigationSource;
  if (!school || school === "physical" || int(amount) < 1 || source?.version !== 1 || !source.input || typeof source.input !== "object") return null;
  if (!Number.isFinite(Number(row.damage))) return null;
  const input = structuredClone(source.input);
  input.wardBySchool = { ...(input.wardBySchool ?? {}), [school]: int(input.wardBySchool?.[school]) + int(amount) };
  if (input.kind === "magical" && input.school === school) input.ward = int(input.ward) + int(amount);
  const resolution = resolveRecordedDamage(input, { shrink: source.shrink ?? 0 });
  const prevented = Math.max(0, int(row.damage) - int(resolution.damage));
  return { ...row, ...resolution, quickWardPrevented: prevented };
}

/**
 * **WHETHER ONE OF THESE WARDS REDUCED THE BLOW** (Quick Ward's *reduces damage*, Shared Ward's): the blow's type is
 * the Ward's school and the Ward took more than every other Ward of that school could (this Ward counts last, the
 * priest's Ward's reading, `class-talents.mjs#wardPrevented`).
 *
 * @param {{school: string, amount: number}} ward
 * @param {{type?: string|null, wardTook?: number, wardTotal?: number}} blow
 */
export function spellWardReduced(ward, { type = null, wardTook = 0, wardTotal = 0 } = {}) {
  if (!ward?.school || type !== ward.school || int(ward.amount) < 1) return false;
  return int(wardTook) > Math.max(0, int(wardTotal) - int(ward.amount));
}

/** The once-a-round key a gain is claimed under: the fight's round, else a 6-second step of the world's clock. */
export function roundKey({ combatId = null, round = null, worldTime = 0 } = {}) {
  if (combatId && Number.isInteger(round)) return `${combatId}:${round}`;
  return `clock:${Math.floor((Number(worldTime) || 0) / 6)}`;
}

/** A claim map trimmed to its last `keep` keys with `key` added; null where `key` is already claimed. */
export function claimed(map = {}, key = "", keep = 40) {
  const held = map && typeof map === "object" ? map : {};
  if (!key || held[key]) return null;
  return { ...Object.fromEntries(Object.entries(held).slice(-(keep - 1))), [key]: true };
}

/** The school a gain lands in, one of the Spellcharge schools. */
export function gainSchool(school) {
  return chargeSchool(school);
}

/* ------------------------------------------------------------------ */
/*  The census                                                          */
/* ------------------------------------------------------------------ */

/**
 * **THE CENSUS**: every spell the Spellbreaker alone casts, with the doors that carry it. A door label is a pack
 * descriptor the generic doors read (`card:damage`, `card:resist`, `areaTick`, `remains:ward`, `namedSchool`,
 * `upkeep`) or a key of `SB_SPELL_DOORS`. A `table` clause names what the table keeps, under a ceiling that may only
 * fall; no row carries a reason.
 */
export const SB_SPELL_AUTOMATION = Object.freeze({
  /* ---- tier 1 ---- */
  "mana-fetter": { doors: ["card:resist", "sb:fetterLay", "sb:fetterCost", "sb:fetterEscape"] },
  "quick-ward": {
    doors: ["sb:quickWardJudge", "sb:quickWardLay", "sb:quickWardApply", "sb:spellWardGain"],
    table: "a Success Level a Ward lowers is the table's to judge: only the damage a Ward takes is recorded (07's Quick Ward: \"The first time this Ward reduces damage or a Success Level\")"
  },
  "mana-pulse": { doors: ["card:damage", "card:resist", "sb:pulseEnemies", "sb:powerLoss"] },
  /* ---- tier 2 ---- */
  "ley-circle": { doors: ["namedSchool", "remains:ward", "sb:circleWard", "sb:circleCost", "upkeep"] },
  "sapping-thread": { doors: ["card:resist", "sb:powerLoss", "sb:sappingGain"] },
  "mana-rebuke": {
    doors: ["card:damage", "sb:rebukeBane"],
    table: "the moment before the creature rolls is the table's to call: the Spellbreaker casts it as the creature makes its Casting Test, and the Bane waits on that creature's next Casting Test (07's Mana Rebuke: \"makes a Casting Test, before it rolls\")"
  },
  /* ---- tier 3 ---- */
  "shared-ward": { doors: ["namedSchool", "sb:sharedWardTargets", "sb:spellWardGain"] },
  "mana-void": { doors: ["areaTick", "upkeep"] }
});

/** The most spells that may carry a `table` clause. May only fall. */
export const SB_SPELL_TABLE_CEILING = 2;
/** The most spells that may carry a `reason`. May only fall. */
export const SB_SPELL_REASON_CEILING = 0;

/** The pack descriptors a door label may name. */
export const SB_DESCRIPTOR_PREFIXES = Object.freeze(["card:damage", "card:resist", "areaTick", "remains:ward", "namedSchool", "upkeep"]);

const FX = "module/effects/spellbreaker-spells.mjs";
const WF = "module/dice/workflows.mjs";
const CHAT = "module/dice/chat.mjs";

/**
 * **EACH DOOR'S CALL SITE, BY FUNCTION**, found with the comments blanked: right code with no caller is this
 * system's commonest fault (D-681).
 */
export const SB_SPELL_DOORS = Object.freeze({
  "sb:fetterLay": [
    { file: CHAT, fn: "rollResists", contains: "sbSpellAfterResist({ message, actor, passed })" },
    { file: FX, fn: "sbSpellAfterResist", contains: "await layManaFetter(actor, {" },
    { file: FX, fn: "layManaFetter", contains: "[FETTER_FLAG]: {" }
  ],
  "sb:fetterCost": [
    { file: WF, fn: "castSpell", contains: "sbCostMayRise({ effects: actor.effects ?? []" },
    { file: WF, fn: "castSpell", contains: "spellbreakerCostMore(actor, { school })" },
    { file: FX, fn: "spellbreakerCostMore", contains: "sbCostMore({ effects: actor.effects ?? [], circles, school })" }
  ],
  "sb:fetterEscape": [
    { file: FX, fn: "layManaFetter", contains: "[ESCAPE_FLAG]: escapeRecord({ condition: SPELL_ESCAPE, on: read.repeat" },
    { file: "module/rules/escapes.mjs", fn: "escapeOfEffect", contains: "if (escape?.condition === SPELL_ESCAPE)" }
  ],
  "sb:quickWardJudge": [
    { file: WF, fn: "castSpell", contains: "judgeSbSpell({ actor, spell, list, source })" },
    { file: FX, fn: "judgeSbSpell", contains: "incomingSpell(" }
  ],
  "sb:quickWardLay": [
    { file: WF, fn: "castSpell", contains: "sbSpellAfterCast({ actor, spell, plan: sbPlan, sl, cast })" },
    { file: FX, fn: "sbSpellAfterCast", contains: "await layQuickWard(" },
    { file: FX, fn: "quickWardHere", contains: "[SPELL_WARD_FLAG]: {" }
  ],
  "sb:quickWardApply": [
    { file: CHAT, fn: "applyDamageToTargets", contains: "quickWardOnApply(actor, message, passedRow ?? row)" },
    { file: FX, fn: "quickWardOnApply", contains: "quickWardRow(dealt, { school: ward.school, amount: ward.amount })" }
  ],
  "sb:spellWardGain": [
    { file: "module/documents/actor.mjs", fn: "applyDamage", contains: "sbSpellWardsAfterBlow(this, { type, wardTook:" },
    { file: FX, fn: "sbSpellWardsAfterBlow", contains: "spellWardReduced(" },
    { file: FX, fn: "gainHere", contains: "spellchargeGain: SPELL_GAIN_SOURCE" }
  ],
  "sb:pulseEnemies": [
    { file: FX, fn: "judgeSbSpell", contains: "creaturesWithin(actor, feet, { who: \"enemy\" })" }
  ],
  "sb:powerLoss": [
    { file: FX, fn: "sbSpellAfterResist", contains: "await losePower(actor, " },
    { file: FX, fn: "losePower", contains: "feedbackPlan(victim.poolSnapshot?.() ?? [], { burn: amount })" }
  ],
  "sb:sappingGain": [
    { file: FX, fn: "sbSpellAfterResist", contains: "sappingOutcome(read, passed)" },
    { file: FX, fn: "sbSpellAfterResist", contains: "schoolNamingNoSpell({" },
    { file: FX, fn: "gainHere", contains: "spellchargeGain: SPELL_GAIN_SOURCE" }
  ],
  "sb:rebukeBane": [
    { file: FX, fn: "sbSpellAfterCast", contains: "rebukeBanes(read, sl)" },
    { file: FX, fn: "sbSpellAfterCast", contains: "layBane({ victim, kind: REBUKE_BANE_KIND" }
  ],
  "sb:circleWard": [
    { file: CHAT, fn: "regionFlagsFromCard", contains: "namedAreaTick(" },
    { file: "module/rules/named-school.mjs", fn: "namedAreaTick", contains: "row?.wardNamed && row.ward" }
  ],
  "sb:circleCost": [
    { file: FX, fn: "spellbreakerCostMore", contains: "identifier !== \"ley-circle\"" },
    { file: FX, fn: "spellbreakerCostMore", contains: "relationTo({ caster, casterToken, actor, token: doc })" }
  ],
  "sb:sharedWardTargets": [
    { file: FX, fn: "judgeSbSpell", contains: "list.length > read.max" }
  ]
});
