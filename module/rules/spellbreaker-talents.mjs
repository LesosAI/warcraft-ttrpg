/**
 * **THE SPELLBREAKER'S MAGEBANE, NULLBLADE AND VIOLET WARDEN** (04-TALENTS; the three-classes plan, agent SB-B). Every
 * number the thirty-six talents state, held to 04's own text at every rank by `spellbreaker-talents.test.mjs`, and the
 * pure law the doors in `effects/spellbreaker-talents.mjs` ask. A talent that changes one of 02's class features rides
 * that feature's `mod(...)` patch in `talent-effects.mjs` and is read through `class-talents.mjs#patchRowsOf` (D-773);
 * the rest are their own rows. No Foundry import.
 */
import { SPELLCHARGE_SCHOOLS } from "./spellcharge.mjs";
import { CONTROL_MAGIC } from "./spellbreaker-features.mjs";

export const SB_CLASS = "Spellbreaker";

const talent = (identifier, name, numbers = {}) => Object.freeze({ identifier, name, ...numbers });
const whole = v => Math.max(0, Math.trunc(Number(v)) || 0);
const tierOf = v => Math.min(5, Math.max(1, Math.trunc(Number(v)) || 1));

/* ---- Magebane ---- */
export const DEEP_BURN = talent("deep-burn", "Deep Burn", { perRank: 1 });
export const HUNT_THE_CASTER = talent("hunt-the-caster", "Hunt the Caster", { perRank: 1 });
export const WEAVE_READER = talent("weave-reader", "Weave Reader", { feet: 60, boonRank: 2 });
export const SILENCING_STRIKE = talent("silencing-strike", "Silencing Strike", { spellcharge: 2, resilience: "spirit", condition: "silenced", baneRank: 2 });
export const MANA_TAP = talent("mana-tap", "Mana Tap", { perRank: 1 });
export const CASTERS_PURSUIT = talent("casters-pursuit", "Caster's Pursuit", { feet: 30, fullRank: 2 });
export const SPELL_SNATCH = talent("spell-snatch", "Spell Snatch", { mark: "spell-snatch" });
export const OVERDRAW = talent("overdraw", "Overdraw", { type: "arcane" });
// `widen` is the feet Bound Thrall adds over 02's Control Magic: the Use's own range door
// (`canvas/range.mjs#useRangeRefusal`, read through `class-talents.mjs#reachWidenFor`) judged the
// feature's 30 feet before `judgeSpellbreakerUse` was reached, so the 60 never held (agent SB-B2).
export const BOUND_THRALL = talent("bound-thrall", "Bound Thrall", { feet: 60, widen: 60 - CONTROL_MAGIC.feet, banes: 1, freeKeepRank: 2 });
export const RECOIL = talent("recoil", "Recoil", { type: "arcane" });
export const HUNGERING_STEEL = talent("hungering-steel", "Hungering Steel", { perRank: 1 });
export const BREAK_THE_CASTER = talent("break-the-caster", "Break the Caster", { spellcharge: 4, resilience: "spirit", condition: "silenced" });

/* ---- Nullblade ---- */
export const TURNED_MAGIC = talent("turned-magic", "Turned Magic", { perRank: 1 });
export const HARDENED_BY_MAGIC = talent("hardened-by-magic", "Hardened by Magic", { perRank: 1 });
export const PIERCING_RETURN = talent("piercing-return", "Piercing Return", { perRank: 1 });
export const NULL_PRESENCE = talent("null-presence", "Null Presence", { feet: 10, perRank: 1 });
export const READY_CATCH = talent("ready-catch", "Ready Catch", { perRank: 1 });
export const TWIN_SCHOOLS = talent("twin-schools", "Twin Schools", { schools: 2 });
export const MAGIC_EATER = talent("magic-eater", "Magic Eater", { perRank: 1 });
export const DEAD_ZONE = talent("dead-zone", "Dead Zone", { feet: 10, banes: 1 });
export const BRIMMING_STEEL = talent("brimming-steel", "Brimming Steel", { perRank: 1 });
export const SPELLPROOF_MIND = talent("spellproof-mind", "Spellproof Mind", { boons: 1, refusesRank: 2, refuses: Object.freeze(["charmed", "frightened"]) });
export const RELEASE_THE_HOARD = talent("release-the-hoard", "Release the Hoard", { spellcharge: 3, feet: 10, resilience: "reflex" });
export const EDGE_OF_NOTHING = talent("edge-of-nothing", "Edge of Nothing", { pierce: 99, gain: 1, mark: "edge-of-nothing" });

/* ---- Violet Warden ---- */
export const STEP_INTO_THE_SPELL = talent("step-into-the-spell", "Step Into the Spell", { feet: Object.freeze([10, 20]) });
export const STOLEN_WARD = talent("stolen-ward", "Stolen Ward", {});
export const WARDING_DRILL = talent("warding-drill", "Warding Drill", { spell: "Quick Ward", moreRank: 2, more: 1 });
export const BRACED_AGAINST_MAGIC = talent("braced-against-magic", "Braced Against Magic", { perRank: 2 });
export const CIRCLE_KEEPER = talent("circle-keeper", "Circle Keeper", { spell: "Ley Circle", twoRank: 2 });
export const WARDING_PRESENCE = talent("warding-presence", "Warding Presence", { feet: 10, ward: 1 });
export const ANSWERING_WARD = talent("answering-ward", "Answering Ward", { feet: 30, boons: 1, gainRank: 2, gain: 1, flag: "sbAnswered" });
export const ANCHOR_THE_CIRCLE = talent("anchor-the-circle", "Anchor the Circle", {});
export const LEND_THE_CHARGE = talent("lend-the-charge", "Lend the Charge", { feet: 30 });
export const BASTION_OF_DALARAN = talent("bastion-of-dalaran", "Bastion of Dalaran", { mana: 8, feet: 30, wardRank: 2, ward: 2, flag: "sbBastion" });
export const DEEP_WARDS = talent("deep-wards", "Deep Wards", { perRank: 1, spells: Object.freeze(["Quick Ward", "Ley Circle", "Shared Ward"]) });
export const SHIELD_OF_DALARAN = talent("shield-of-dalaran", "Shield of Dalaran", { mana: 12, feet: 20, minutes: 1, flag: "sbShield" });

/** Every talent, by identifier. */
export const SB_TALENTS = Object.freeze(Object.fromEntries([
  DEEP_BURN, HUNT_THE_CASTER, WEAVE_READER, SILENCING_STRIKE, MANA_TAP, CASTERS_PURSUIT, SPELL_SNATCH, OVERDRAW, BOUND_THRALL,
  RECOIL, HUNGERING_STEEL, BREAK_THE_CASTER, TURNED_MAGIC, HARDENED_BY_MAGIC, PIERCING_RETURN, NULL_PRESENCE, READY_CATCH,
  TWIN_SCHOOLS, MAGIC_EATER, DEAD_ZONE, BRIMMING_STEEL, SPELLPROOF_MIND, RELEASE_THE_HOARD, EDGE_OF_NOTHING,
  STEP_INTO_THE_SPELL, STOLEN_WARD, WARDING_DRILL, BRACED_AGAINST_MAGIC, CIRCLE_KEEPER, WARDING_PRESENCE, ANSWERING_WARD,
  ANCHOR_THE_CIRCLE, LEND_THE_CHARGE, BASTION_OF_DALARAN, DEEP_WARDS, SHIELD_OF_DALARAN
].map(t => [t.identifier, t])));

/**
 * A Spellbreaker talent's rank off an actor's items, by identifier AND class (the Witch Hunter's way): a talent of
 * another class with the same identifier is never read.
 */
export function sbRankOfItems(items = [], identifier) {
  let n = 0;
  for (const i of items ?? []) {
    if (i?.type !== "talent") continue;
    const s = i.system ?? {};
    if (s.identifier === identifier && s.className === SB_CLASS) n += whole(s.taken);
  }
  return n;
}

/* ------------------------------------------------------------------ */
/*  The patches' sums                                                   */
/* ------------------------------------------------------------------ */

/**
 * **WHAT THE PATCHES ON ONE FEATURE ADD UP TO** (`patchRowsOf`'s rows, `{talent, patch, rank}`): every key under the
 * patch's `sb` that is a number is multiplied by the rank and summed; a `true` is kept as the highest rank that holds
 * it (so `twin: 1` reads "held"). Sorted input, so the answer never wobbles (D-773).
 *
 * @param {Array<{patch: object, rank: number}>} rows
 * @returns {Record<string, number>}
 */
export function patchSums(rows = []) {
  const out = {};
  for (const { patch, rank } of rows ?? []) {
    const sb = patch?.sb;
    if (!sb || typeof sb !== "object") continue;
    const r = whole(rank);
    if (!r) continue;
    for (const [k, v] of Object.entries(sb)) {
      if (v === true) out[k] = Math.max(out[k] ?? 0, r);
      else if (Number.isFinite(Number(v))) out[k] = (out[k] ?? 0) + Number(v) * r;
      else if (typeof v === "object" && v && Number.isFinite(Number(v.atRank))) {
        if (r >= Number(v.atRank)) out[k] = Math.max(out[k] ?? 0, r);
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  Magebane                                                            */
/* ------------------------------------------------------------------ */

/**
 * **HUNT THE CASTER** (*... against a creature that cast a spell since the end of your last turn or is Sustaining a
 * spell*): the cast record against the Spellbreaker's own turn. In a fight a cast counts where it came after the
 * Spellbreaker's place in the round before (the end of their last turn), or anywhere in this round; out of a fight the
 * world's clock within one round (6 seconds). MY READING: a cast during the Spellbreaker's own current turn counts.
 *
 * @param {{record: object|null, sustaining?: boolean, fight?: {id: string, round: number, place: number}|null, now?: number}} o
 */
export function huntTheCasterHolds({ record = null, sustaining = false, fight = null, now = 0 } = {}) {
  if (sustaining) return true;
  if (!record?.school) return false;
  if (fight?.id) {
    if (record.combatId !== fight.id || record.round === null || record.turn === null) return false;
    const round = whole(fight.round);
    if (record.round >= round) return true;
    return record.round === round - 1 && record.turn > whole(fight.place);
  }
  const at = Number(record.time) || 0;
  return Number(now) >= at && Number(now) - at <= 6;
}

/** Hunt the Caster's damage: 1 a rank. */
export const huntDamage = rank => HUNT_THE_CASTER.perRank * whole(rank);

/** Caster's Pursuit's feet: half the Speed, rounded down to the 5-foot square; the whole Speed at rank 2. */
export function pursuitFeet(speed, rank) {
  const s = whole(speed);
  if (whole(rank) >= CASTERS_PURSUIT.fullRank) return s;
  return Math.floor(s / 2 / 5) * 5;
}

/**
 * **BREAK THE CASTER**'s outcome (*On a failure it loses all its Power ... On a success it loses half its Power,
 * rounded down. A Boss loses half its Power on a failure and none on a success*).
 *
 * @param {{held: number, passed: boolean, boss?: boolean}} o
 * @returns {{lost: number, ends: boolean, silenced: boolean}}
 */
export function breakOutcome({ held = 0, passed = false, boss = false } = {}) {
  const h = whole(held);
  if (boss) return { lost: passed ? 0 : Math.floor(h / 2), ends: false, silenced: false };
  if (passed) return { lost: Math.floor(h / 2), ends: false, silenced: false };
  return { lost: h, ends: true, silenced: true };
}

/** Recoil's damage: the tier a rank. */
export const recoilDamage = (tier, rank) => tierOf(tier) * whole(rank);

/** Mana Tap's Mana: 1 a rank, given only where Power was lost. */
export const manaTapGain = (lost, rank) => (whole(lost) > 0 ? MANA_TAP.perRank * whole(rank) : 0);

/** The Spellcharge every school holds, summed (Overdraw's *the Spellcharge you hold*). */
export const heldTotal = (record = {}) => SPELLCHARGE_SCHOOLS.reduce((n, s) => n + whole(record?.[s]), 0);

/* ------------------------------------------------------------------ */
/*  Nullblade                                                           */
/* ------------------------------------------------------------------ */

/**
 * **NULL PRESENCE**'s surcharge on one cast: the sum of the ranks of every Spellbreaker within 10 feet of the caster
 * who counts it an enemy (MY READING: two Spellbreakers' Presences add, as two Ley Circles' would).
 *
 * @param {Array<{rank: number, feet: number|null, enemy: boolean}>} near
 */
export function nullPresenceMore(near = []) {
  return (near ?? []).reduce((n, v) => n + (v?.enemy && v.feet !== null && v.feet <= NULL_PRESENCE.feet ? NULL_PRESENCE.perRank * whole(v.rank) : 0), 0);
}

/** **DEAD ZONE**: one Bane on a Casting Test where any Spellbreaker holding it stands within 10 feet as an enemy. */
export function deadZoneBanes(near = []) {
  return (near ?? []).some(v => v?.enemy && v.held && v.feet !== null && v.feet <= DEAD_ZONE.feet) ? DEAD_ZONE.banes : 0;
}

/** Release the Hoard's damage: the tier plus the rank, half (rounded down) on a success. */
export const hoardDamage = (tier, rank) => tierOf(tier) + whole(rank);

/** Spellproof Mind at rank 2: whether a spell may lay this condition on the holder. */
export const spellproofRefuses = (rank, condition) => whole(rank) >= SPELLPROOF_MIND.refusesRank && SPELLPROOF_MIND.refuses.includes(condition);

/* ------------------------------------------------------------------ */
/*  Violet Warden                                                       */
/* ------------------------------------------------------------------ */

/**
 * **STOLEN WARD** (*While you hold Spellcharge of a school, you have Ward against that school equal to the Spellcharge
 * of it you hold, to no more than your rank*): one Ward a school, derived.
 *
 * @param {Record<string, number>} record  Spellcharge by school
 * @param {number} rank
 * @returns {Record<string, number>}
 */
export function stolenWard(record = {}, rank = 0) {
  const r = whole(rank);
  const out = {};
  if (!r) return out;
  for (const s of SPELLCHARGE_SCHOOLS) {
    const n = Math.min(whole(record?.[s]), r);
    if (n > 0) out[s] = n;
  }
  return out;
}

/** Step Into the Spell's reach: 10 feet, 20 at rank 2. */
export const stepIntoFeet = rank => STEP_INTO_THE_SPELL.feet[Math.min(STEP_INTO_THE_SPELL.feet.length, Math.max(1, whole(rank))) - 1];

/** Braced Against Magic: 2 less damage a rank on a spell Step Into the Spell redirected. */
export const bracedLess = rank => BRACED_AGAINST_MAGIC.perRank * whole(rank);

/**
 * **THE ROW A SPELL CARD LANDS ON A SPELLBREAKER WHO STEPPED IN** (Step Into the Spell's *You become the spell's
 * target*; Braced Against Magic's *deals you 2 less damage per rank*): the ally's row resolved again against the
 * Spellbreaker's own Armor Points, Ward, Immune and Vulnerable (the recorded resolver inputs, `damage-record.mjs`), then
 * the Braced reduction off what is left, never below 0. Where the row recorded no inputs, its damage stands, less the
 * reduction. The identity fields are the Spellbreaker's snapshot's.
 *
 * @param {object} row       the ally's row on the spell card
 * @param {object} snap      the Spellbreaker's target snapshot (`roll-dialog.mjs#targetSnapshots`)
 * @param {number} less      Braced Against Magic's reduction
 * @param {Function} resolve `damage-record.mjs#resolveRecordedDamage`, injected
 */
export function steppedRow(row = {}, snap = {}, less = 0, resolve = null) {
  const keep = { ...row, ...snap };
  const source = row?.mitigationSource;
  let resolved = {};
  if (source?.version === 1 && source.input && typeof source.input === "object" && typeof resolve === "function") {
    const input = structuredClone(source.input);
    if (snap.apByLocation) input.apByLocation = snap.apByLocation;
    input.wardBySchool = snap.wardBySchool ?? {};
    if (input.kind === "magical") input.ward = whole(input.wardBySchool?.[input.school]);
    input.schoolArmorBySchool = snap.schoolArmor ?? {};
    input.immune = snap.immune ?? [];
    input.vulnerable = snap.vulnerable ?? [];
    resolved = resolve(input, { shrink: source.shrink ?? 0 });
  }
  const damage = Number.isFinite(Number(resolved.damage)) ? whole(resolved.damage) : whole(row?.damage);
  return { ...keep, ...resolved, damage: Math.max(0, damage - whole(less)), sbBraced: whole(less) };
}

/** Lend the Charge's Ward: what was spent plus the rank. */
export const lendWard = (spent, rank) => whole(spent) + whole(rank);

/** The Ward Quick Ward, Ley Circle or Shared Ward gives with Warding Drill (Quick Ward alone, rank 2) and Deep Wards. */
export function wardRaise(spell, { drill = 0, deep = 0 } = {}) {
  let n = 0;
  if (spell === WARDING_DRILL.spell && whole(drill) >= WARDING_DRILL.moreRank) n += WARDING_DRILL.more;
  if (DEEP_WARDS.spells.includes(spell)) n += DEEP_WARDS.perRank * whole(deep);
  return n;
}

/**
 * **SHIELD OF DALARAN**: whether a cast meets the shield (*a creature outside the shield casts a spell at a creature or
 * a point inside it*). MY READING: the targets the card names are what is "inside"; an area's point is judged by the
 * creatures it names, since a card records no point.
 *
 * @param {{casterInside: boolean, targetsInside: number}} o
 */
export const shieldMeets = ({ casterInside = false, targetsInside = 0 } = {}) => !casterInside && whole(targetsInside) > 0;

/* ------------------------------------------------------------------ */
/*  Every door, by function (D-681)                                     */
/* ------------------------------------------------------------------ */

const door = (file, fn, call) => Object.freeze({ file, fn, call });
const FX = "module/effects/spellbreaker-talents.mjs";
const SBF = "module/effects/spellbreaker-features.mjs";
const SBS = "module/effects/spellbreaker-spells.mjs";
const WF = "module/dice/workflows.mjs";
const CHAT = "module/dice/chat.mjs";
const CHAR = "module/data/actor/character.mjs";
const MOM = "module/rules/momentum.mjs";
const MIT = "module/rules/mitigation.mjs";
const DIALOG = "module/applications/roll-dialog.mjs";
const TE = "module/rules/talent-effects.mjs";
const NS = "module/rules/named-school.mjs";
const PLACE = "module/canvas/place.mjs";

/**
 * **EVERY TALENT'S CALL SITE**, sliced by function with the comments blanked (`spellbreaker-talents.test.mjs`). A
 * talent with no door here has no row either: the census holds the two to each other.
 */
export const SPELLBREAKER_TALENT_DOORS = Object.freeze({
  "deep-burn": [door(SBF, "feedbackStrike", "sbFeedbackTalents("), door(FX, "sbFeedbackTalents", "sums.burn")],
  "hunt-the-caster": [door(SBF, "spellbreakerOnHit", "sbHitTalents("), door(FX, "sbHitTalents", "huntTheCasterHolds(")],
  "weave-reader": [door(SBF, "recordCastFromCard", "sbTalentsOnCast("), door(FX, "sbTalentsOnCast", "sbsOnScene(WEAVE_READER)"), door(SBF, "siphonPress", "boons: tal.boons"), door(FX, "sbSiphonTalents", "sums.readerBoon")],
  "silencing-strike": [door(FX, "sbHitTalents", "silencingStrike("), door(FX, "silencingStrike", "useFeature("), door(FX, "landSbTalentUse", "SILENCING_STRIKE.spellcharge"), door(FX, "sbResistLines", "SILENCING_STRIKE.baneRank")],
  "mana-tap": [door(SBF, "feedbackStrike", "sbFeedbackAfter("), door(FX, "sbFeedbackAfter", "manaTapGain(")],
  "casters-pursuit": [door(FX, "sbTalentsOnCast", "sbsOnScene(CASTERS_PURSUIT)"), door(SBF, "sbCardPress", "pursuitPress("), door(FX, "pursuitPress", "forceMove(")],
  "spell-snatch": [door(FX, "sbHitTalents", "spellSnatch("), door(FX, "spellSnatch", "transferEffect(")],
  "overdraw": [door(FX, "sbFeedbackTalents", "sums.overdraw"), door(SBF, "burnHere", "overdraw")],
  "bound-thrall": [door(SBF, "judgeSpellbreakerUse", "sbControlTalents("), door(SBF, "keepPress", "sbControlTalents("), door(FX, "sbResistLines", "BOUND_THRALL.banes")],
  "recoil": [door(SBF, "siphonPress", "sbSiphonAfter("), door(FX, "sbSiphonAfter", "recoilDamage(")],
  "hungering-steel": [door(MOM, "capFor", "HUNGERING_STEEL.name")],
  "break-the-caster": [door(SBF, "judgeSpellbreakerUse", "judgeSbTalentUse("), door(FX, "judgeSbTalentUse", "BREAK_THE_CASTER.spellcharge"), door(SBF, "spellbreakerAfterResist", "sbTalentAfterResist("), door(FX, "sbTalentAfterResist", "breakOutcome(")],
  "turned-magic": [door(SBF, "spellstrike", "sbStrikeTalents("), door(FX, "sbStrikeTalents", "sums.plus")],
  "hardened-by-magic": [door(FX, "sbSiphonAfter", "sums.harden")],
  "piercing-return": [door(FX, "sbStrikeTalents", "sums.pierce"), door(MIT, "extraPart", "pierce"), door(WF, "rollTest", "extraPierce")],
  "null-presence": [door(WF, "castSpell", "nullPresenceFor("), door(FX, "nullPresenceFor", "nullPresenceMore(")],
  "ready-catch": [door(SBF, "siphonPress", "sbSiphonTalents("), door(FX, "sbSiphonTalents", "sums.cheaper")],
  "twin-schools": [door(SBF, "spellstrike", "tal.twin"), door(FX, "sbStrikeTalents", "sums.twin")],
  "magic-eater": [door(FX, "sbSiphonAfter", "sums.eat")],
  "dead-zone": [door(DIALOG, "prepareRoll", "deadZoneLine("), door(FX, "deadZoneLine", "deadZoneBanes(")],
  "brimming-steel": [door(FX, "sbStrikeTalents", "sums.more")],
  "spellproof-mind": [door(CHAT, "rollResists", "sbResistLines("), door(FX, "sbResistLines", "SPELLPROOF_MIND"), door(CHAT, "applyConditionFromCard", "spellproofRefusal("), door(CHAT, "rollResists", "spellproofRefusal(")],
  "release-the-hoard": [door(FX, "judgeSbTalentUse", "hoardDamage("), door(FX, "landSbTalentUse", "RELEASE_THE_HOARD.spellcharge")],
  "edge-of-nothing": [door(FX, "sbStrikeTalents", "sums.pierceAll"), door(FX, "sbHitTalents", "edgeOfNothing(")],
  "step-into-the-spell": [door(SBF, "postSiphonOffers", "sbStepOffers("), door(FX, "sbStepOffers", "stepIntoFeet("), door(SBF, "siphonPress", "sbStepRetarget("), door(SBF, "spellStoppedAt", "steppedFor(")],
  "stolen-ward": [door(CHAR, "afterFinalPhase", "stolenWard(")],
  "warding-drill": [door(SBS, "judgeSbSpell", "sbWardRaise("), door(FX, "sbWardRaise", "WARDING_DRILL")],
  "braced-against-magic": [door(FX, "sbTalentsQueryHandler", "bracedLess("), door(FX, "sbTalentsQueryHandler", "steppedRow(")],
  "circle-keeper": [door(WF, "castSpell", "sbCircleTalents("), door(CHAT, "regionFlagsFromCard", "also: flags.sbSecondSchool"), door(SBS, "spellbreakerCostMore", "f.sbSecondSchool")],
  "warding-presence": [door(TE, "talentAurasFor", "entry.aura.ward")],
  "answering-ward": [door(FX, "sbTalentsOnCast", "sbsOnScene(ANSWERING_WARD)"), door(SBF, "sbCardPress", "answerPress("), door(CHAT, "rollResists", "sbAfterResistTest(")],
  "anchor-the-circle": [door(CHAT, "placeAreaFromCard", "sbAnchorPick("), door(PLACE, "placeItemArea", "anchored")],
  "lend-the-charge": [door(FX, "landSbTalentUse", "lendWard(")],
  "bastion-of-dalaran": [door(WF, "castSpell", "sbBastionRetarget("), door(FX, "landSbTalentUse", "BASTION_OF_DALARAN.flag"), door(SBF, "siphonPress", "sbBastion")],
  "deep-wards": [door(FX, "sbWardRaise", "deep-wards"), door(CHAT, "regionFlagsFromCard", "sbWardRaise("), door(CHAT, "applySpellEffectFromCard", "sbWardRaise(")],
  // FIX-2 (R1 m3): the card's verdict word says what the shield made of the cast.
  "shield-of-dalaran": [door(WF, "castSpell", "sbShieldCheck("), door(WF, "castSpell", "AZEROTH.SbTalent.Shield.Verdict"), door(FX, "sbShieldCheck", "shieldMeets(")]
});
