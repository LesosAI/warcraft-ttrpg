/**
 * **WHAT ANOTHER CREATURE DOES TO A BLOW, AT THE ONE DAMAGE DOOR** (D-777; the
 * lead, 2026-10-03). Pure: no Foundry imports (CLAUDE.md §3).
 *
 * Three rulings, one door (`AzerothActor#applyDamage`), and this module the
 * law of each:
 *
 * - **THE HOLD AT 1** (O-156; *"Yes."*): a blow that would take a creature from
 *   above 0 to 0 or below is held at 1 - by 07's Aegis of the Light laid on it,
 *   by the creature's own Unkillable or Cauterize, or by another creature's
 *   talent, asked IN the blow: 04's Intervention, Spirit Shell and Guardian
 *   Spirit. `heldAt` is the ONE judgement every one of them reads -
 *   `momentum.mjs#unkillableFloor` and `class-talents.mjs#cauterizes` read it too
 *   now, so there is no second hold - and `HOLD_ORDER` the order they are
 *   tried in: the free floor first, then the creature's own, then another's,
 *   each asked in turn until one says yes.
 * - **THE MOVE** (O-155; *"If the talent moves damage it should just move the
 *   damage as directed."*): 04's Guardian (*take a hit aimed at a friendly target
 *   within 5 feet. You take the damage in full*) and 02's Shield of the
 *   Righteous (*change the target of a spell or attack to yourself within 5
 *   feet*; 20 feet with Guardian of the Weak) are asked of their holder as the
 *   blow lands, and a yes moves it whole. MY READING, for the lead: the blow
 *   moves as the number it would have dealt the creature it was aimed at - what
 *   that creature's Armor Points, Ward and own Parry or Block left of it - and
 *   the holder's own temporary Health, standing reduction and holds take it
 *   from there; Shield of the Righteous's *Ward 1 against a school of your
 *   choice for this attack* takes 1 off a blow of a school (`movedAmount`), the
 *   school chosen being the blow's own.
 * - **THE DIVISION** (O-155): 04's Spirit Link Totem - *damage taken by any
 *   friendly target within 20 feet of it is divided evenly among all of them* -
 *   `divideEvenly`, the remainder staying with the creature struck (MY READING:
 *   no damage is lost to the rounding).
 *
 * Sacrifice's *You may have one more Critical Injury before dying* was NOT
 * answered (CLARIFY in the rulings) and nothing here builds it.
 */

import { extraPart } from "./mitigation.mjs";

/**
 * The order the holds are tried in: 07's Aegis floor (free), the creature's
 * own Unkillable and Cauterize (automatic, as built since D-768 and D-775), then
 * another creature's talent, asked in turn.
 */
// **08 §20's UNDYING** (D-911) is the creature's own too, a Signature press that fires
// itself (`signature`), after Borrowed Hour and before another's is asked.
// **04's LIFE FOR A LIFE** (the Necromancer's Damned, Phase 4c-T: *Once a round, when an ally in your
// circle would drop to 0 Health, you may collapse one of your raised dead within 30 feet of that ally*)
// is asked last: its price is a servant, not a use, and its judgement is the circle's
// (`effects/necromancer-talents.mjs#lifeForALifeJudged`), handed in as `life`.
export const HOLD_ORDER = Object.freeze(["aegis", "unkillable", "cauterize", "borrowedHour", "signature", "intervention", "guardianSpirit", "lifeForALife"]);

/** The holds a holder is ASKED for: another creature's talent and its use. */
// Spirit Shell held no one at 1 after the class talent audit (B13, R4; D-1884), and its kind is gone.
export const ASKED_HOLDS = Object.freeze(["intervention", "guardianSpirit", "lifeForALife"]);

/**
 * The moves a holder is asked for. `burden` is 04's Shared Burden (the Legacy branches'
 * phase B6): *As a Reaction when an attack or spell damages a friendly target within 30
 * feet, spend 2 Mana. Half the damage that gets past its Armor Points and Ward, rounded
 * down, is dealt to you instead, or all of it at rank 2* - a SHARE moved, the rest
 * staying where it was aimed (`movedAmount`'s `share`, `keptAmount`).
 */
// `gauntlet` is 08 §20's The Raised Gauntlet (D-912): *as a Reaction when an attack hits an
// ally within 15 feet of you, the attack hits you instead, and your Armor Points apply* - a
// Signature's press, its use the press's own.
// `graveGuard` is 02 §7's Grave Guard (the Necromancer plan's door 8): the creature STRUCK moves the
// blow onto one of its own raised dead within 10 feet, judged by `necromancer-features.mjs
// #graveGuardJudgement` and landed by `effects/grave-guard.mjs` - never by `moveJudgement`, which
// refuses a move onto oneself's own blow.
// `takeTheBlow` is 02's Take the Blow (the Soulwarden, agent SW-A): *As a Reaction, when your Worthy
// Foe hits an ally within 5 feet of you with an attack, the attack hits you instead. Your own Armor
// Points or Ward apply* - re-resolved against the Soulwarden as the gauntlet's is, no price.
export const MOVE_KINDS = Object.freeze(["guardian", "righteous", "burden", "interposed", "sentinel", "gauntlet", "graveGuard", "shieldOthers", "takeTheBlow"]);

/** What a burden move takes: half the blow, rounded down, or all of it. */
export const MOVE_SHARES = Object.freeze(["half", "all"]);

const whole = v => Math.max(0, Math.trunc(Number(v)) || 0);

/**
 * Whether a blow would take a creature from above 0 Health to 0 or below.
 *
 * @param {{before?: number, amount?: number}} o
 */
export function wouldDrop({ before = 0, amount = 0 } = {}) {
  const b = Math.trunc(Number(before)) || 0;
  return b > 0 && b - whole(amount) <= 0;
}

/**
 * **THE ONE HOLD** (D-777): what a blow that would drop a creature to 0 leaves of
 * itself where the creature stays at `stay` instead - and nothing changed where
 * it would not drop. Every hold in the system reads this: 02's Unkillable
 * (`momentum.mjs#unkillableFloor`), 04's Cauterize (`class-talents.mjs
 * #cauterizes`), Intervention, Spirit Shell, Guardian Spirit and 07's Aegis.
 *
 * @param {{before?: number, amount?: number, stay?: number}} o
 * @returns {{saved: boolean, amount: number}}
 */
export function heldAt({ before = 0, amount = 0, stay = 1 } = {}) {
  const b = Math.trunc(Number(before)) || 0;
  const a = whole(amount);
  if (!wouldDrop({ before: b, amount: a })) return { saved: false, amount: a };
  return { saved: true, amount: Math.max(0, b - Math.max(1, Math.trunc(Number(stay)) || 1)) };
}

/**
 * **WHETHER A HOLDER MAY HOLD THIS CREATURE** (04, D-777), judged before the
 * holder is asked and again on the holder's own client before the use is struck.
 *
 * - `intervention`: *A friendly target within 30 feet* - friendly, and in reach;
 * - `guardianSpirit`: *A target you can see* - the seeing is the table's (D2
 *   §12), so the holder is asked wherever the two stand on one scene; MY
 *   READING, for the lead: a creature the priest counts as an ally, since
 *   asking at every enemy's fall is noise.
 *
 * Every one needs a use left and a holder still standing.
 *
 * @param {{kind?: string, feet?: number|null}} row  the holder's hold
 * @param {{attack?: boolean, friendly?: boolean, distance?: number|null, usesLeft?: number, holderUp?: boolean}} o
 * @returns {{ok: boolean, reason: string|null}}  `reason` an `AZEROTH.BlowDoor.Refuse.*` key's tail
 */
export function holdJudgement(row = {}, { friendly = false, distance = null, usesLeft = 0, holderUp = true, life = null } = {}) {
  if (!row?.kind || !ASKED_HOLDS.includes(row.kind)) return { ok: false, reason: "unknown" };
  // Life for a Life: no use to count; the circle's own judgement, made by the door that reads the board.
  if (row.kind === "lifeForALife") return life && typeof life === "object" ? { ok: life.ok === true, reason: life.ok === true ? null : (life.reason ?? "unknown") } : { ok: false, reason: "unknown" };
  if (holderUp !== true) return { ok: false, reason: "down" };
  if (!(whole(usesLeft) > 0)) return { ok: false, reason: "noUses" };
  if (friendly !== true) return { ok: false, reason: "notFriendly" };
  if (row.kind === "intervention") {
    if (typeof distance !== "number" || distance > (Number(row.feet) || 0)) return { ok: false, reason: "tooFar" };
  }
  return { ok: true, reason: null };
}

/**
 * **WHETHER A HOLDER MAY TAKE THIS BLOW ONTO ITSELF** (04's Guardian, 02's Shield
 * of the Righteous; D-777), judged before the holder is asked and again on its
 * own client before anything is paid (D-768's order):
 *
 * - Guardian: *a hit* - an ATTACK that landed - *aimed at a friendly target
 *   within 5 feet* (10 at rank 2);
 * - Shield of the Righteous: *a spell or attack* - a card's blow - *within 5
 *   feet* (20 with Guardian of the Weak).
 *
 * Both are a Reaction (one held, in a fight) and a price (6 Rage; 6 Zeal less
 * what Ardent Defender takes off), and neither moves a blow aimed at the holder
 * itself, nor a blow that is already a share or already moved.
 *
 * @param {{kind?: string, feet?: number, cost?: {pool: string, amount: number}}} row
 * @param {{attack?: boolean, spell?: boolean, amount?: number, self?: boolean, friendly?: boolean, distance?: number|null,
 *   poolValue?: number|null, reactionLeft?: boolean, holderUp?: boolean, fromCard?: boolean}} o
 * @returns {{ok: boolean, reason: string|null}}
 */
export function moveJudgement(row = {}, {
  attack = false, spell = false, amount = 0, self = false, friendly = false, distance = null,
  poolValue = null, reactionLeft = true, holderUp = true, fromCard = true
} = {}) {
  if (!row?.kind || !MOVE_KINDS.includes(row.kind)) return { ok: false, reason: "unknown" };
  if (!(whole(amount) > 0)) return { ok: false, reason: "nothing" };
  // A burden's half of 1 is nothing to take (the Legacy branches' B6: Shared Burden).
  if (row.kind === "burden" && !(movedAmount({ kind: "burden", amount, share: row.share }) > 0)) return { ok: false, reason: "nothing" };
  if (self === true) return { ok: false, reason: "self" };
  // 04's Interposed Moment (*when a creature you can see attacks an ally*) and Timeless
  // Sentinel (*every attack against an ally*) are an attack's, as Guardian's is (stage 2c).
  // 14's Shield the Others (*when an ally within 5 feet of Olaf is hit by an attack*; O-793) too.
  if (["guardian", "interposed", "sentinel", "gauntlet", "shieldOthers", "takeTheBlow"].includes(row.kind) && attack !== true) return { ok: false, reason: "notAttack" };
  // Shield of the Righteous's *a spell or attack*, and Shared Burden's *an attack or spell*.
  if ((row.kind === "righteous" || row.kind === "burden") && !(attack === true || spell === true)) return { ok: false, reason: "notAttack" };
  if (fromCard !== true) return { ok: false, reason: "notAttack" };
  if (holderUp !== true) return { ok: false, reason: "down" };
  // A press counted by a rest (The Raised Gauntlet, D-912) needs a use left.
  if (row.kind === "gauntlet" && row.counted !== false && !(whole(row.usesLeft) > 0)) return { ok: false, reason: "noUses" };
  if (friendly !== true) return { ok: false, reason: "notFriendly" };
  if (typeof distance !== "number" || distance > (Number(row.feet) || 0)) return { ok: false, reason: "tooFar" };
  // **TIMELESS SENTINEL TAKES NOTHING** (04: *every attack against an ally within 30 feet of
  // you targets you instead*; stage 2c): no Sand and no Reaction for each blow it draws.
  if (row.free === true) return { ok: true, reason: null };
  const price = whole(row.cost?.amount);
  if (price > 0 && !(whole(poolValue) >= price)) return { ok: false, reason: "short" };
  if (reactionLeft !== true) return { ok: false, reason: "noReaction" };
  return { ok: true, reason: null };
}

/**
 * **THE RAISED GAUNTLET'S BLOW, RE-RESOLVED AGAINST THE BEARER** (08 §20: *the attack hits
 * you instead, and your Armor Points apply*; the lead, D-913: *"Re-resolve against the
 * bearer only"*). The attack card records the blow before any target met it
 * (`blowSpec`: its Rating, SL, kind and school, location, Pierce and the rest
 * `resolveDamage` takes), and this meets it with the BEARER's Armor Points and Ward
 * alone - the ally's drop out. Null where the card recorded none, which the door
 * refuses in words rather than reducing a blow twice.
 *
 * These are the resolver's inputs; the resolution is `blow-records.mjs#regrossRecorded`, which the
 * door calls and which takes the striker's Shrink Ray once (run close-F2). The bare resolve that
 * stood here (`regrossFor`) had no runtime caller and left the shrink out, so a test that computed
 * its expected number through it compared against the wrong one (the close review's finding 9).
 * This module imports the resolver alone, because the talent tables read `heldAt` here and
 * `gadgets.mjs` reads the talent tables.
 *
 * @param {object|null} spec  the card's `blowSpec`
 * @param {{apByLocation?: object, wardBySchool?: object, schoolArmorBySchool?: object, fireTakenBonus?: number,
 *   immune?: string[], vulnerable?: string[]}} bearer
 *
 * @param {object|null} spec
 * @param {object} bearer
 * @returns {object|null}
 */
export function regrossInput(spec, bearer = {}) {
  if (!spec || !Number.isFinite(Number(spec.rating))) return null;
  const location = spec.location ?? "body";
  const ap = bearer.apByLocation ?? {};
  const armor = bearer.schoolArmor ?? bearer.schoolArmorBySchool ?? {};
  const pierce = Math.max(0, Math.trunc(Number(spec.penetration)) || 0);
  return {
    ...(spec.sourceDamageBonus ? { sourceDamageBonus: spec.sourceDamageBonus } : {}),
    fireTakenBonus: bearer.fireTakenBonus ?? 0,
    rating: Number(spec.rating),
    sl: Number(spec.sl) || 0,
    kind: spec.kind ?? "physical",
    school: spec.school ?? null,
    location,
    apByLocation: ap,
    penetration: spec.slIgnoresArmor === true ? Math.max(pierce, Math.trunc(Number(ap[location])) || 0) : pierce,
    ward: spec.school ? (bearer.wardBySchool?.[spec.school] ?? 0) : 0,
    schoolArmor: spec.school ? (bearer.schoolArmor?.[spec.school] ?? armor[spec.school] ?? 0) : 0,
    immune: bearer.immune ?? [],
    vulnerable: bearer.vulnerable ?? [],
    multiplier: spec.multiplier ?? 1,
    extras: Array.isArray(spec.extras) ? spec.extras : [],
    wardBySchool: bearer.wardBySchool ?? {},
    schoolArmorBySchool: armor,
    dealtHalved: spec.dealtHalved ?? null,
    immuneHalf: Array.isArray(spec.immuneHalf) ? spec.immuneHalf : []
  };
}

/**
 * **WHAT A MOVED BLOW COMES TO ON ITS NEW BEARER** (D-777). Guardian's *You take
 * the damage in full*: all of it. Shield of the Righteous's *You have Ward 1
 * against a school of your choice for this attack*: 1 off a blow of a school -
 * its school is the one chosen (MY READING, for the lead) - and nothing off a
 * physical one, which no Ward meets.
 *
 * @param {{kind?: string, amount?: number, type?: string|null, ward?: number, schools?: string[]}} o
 *   `schools` the seven school keys
 * @returns {number}
 */
export function movedAmount({ kind = "guardian", amount = 0, type = null, ward = 1, schools = [], share = "half" } = {}) {
  const a = whole(amount);
  // **SHARED BURDEN'S SHARE** (the Legacy branches' B6): *Half the damage that gets past
  // its Armor Points and Ward, rounded down, ... or all of it at rank 2* - the amount the
  // damage door is handed is already past them (`AzerothActor#applyDamage`).
  if (kind === "burden") return share === "all" ? a : Math.floor(a / 2);
  if (kind !== "righteous" || !type || !(schools ?? []).includes(type)) return a;
  return Math.max(0, a - whole(ward));
}

/**
 * **WHAT THE CREATURE A BLOW WAS AIMED AT STILL TAKES, ONCE A SHARE OF IT MOVED** (the
 * Legacy branches' B6: Shared Burden): the blow less what moved, never below nothing.
 * Guardian and Shield of the Righteous move the whole blow, so it keeps none.
 *
 * @param {{kind?: string, amount?: number, moved?: number}} o
 * @returns {number}
 */
export function keptAmount({ kind = "guardian", amount = 0, moved = 0 } = {}) {
  if (kind !== "burden") return 0;
  return Math.max(0, whole(amount) - whole(moved));
}

/**
 * **WHAT THE HOLDER TAKES OF A SHARED BURDEN** (04's Shared Burden; the plan's *As
 * read*: *the share lands through your own damage door ... so your own Armor Points and
 * Ward reduce it*; the Legacy branches' B6b): the share met by the HOLDER's own
 * mitigation as one amount of the blow's type, through `mitigation.mjs#extraPart` - the
 * Armor Points where the blow landed for a physical blow (or one of no type, MY
 * READING, as Ethereal Form reads a creature's claws), the Ward of its school once for
 * a magical one, an ally's aura after it, and the holder's own Immune and Vulnerable.
 * **Guardian and Shield of the Righteous are untouched**: their whole blow moves as
 * the number it would have dealt (*"just move the damage as directed"*, D-777).
 *
 * A HALF moves as the blow's own type and carries none of its second amounts, which
 * stay on the creature struck; ALL of it (rank 2) moves with them, each met by its own
 * type (`parts`, `resolveDamage`'s), the blow's own type the rest. The parts handed
 * back carry what the HOLDER's mitigation took, for the holder's door to record.
 *
 * @param {{share?: number, type?: string|null, location?: string, parts?: Array<object>|null,
 *   holder?: {apByLocation?: object, wardBySchool?: object|null, schoolArmorBySchool?: object|null,
 *   immune?: string[], vulnerable?: string[], fireTakenBonus?: number}}} o
 * @returns {{damage: number, wardTook: number, parts: Array<object>|null}}
 */
export function burdenMet({ share = 0, type = null, location = "body", holder = {}, parts = null } = {}) {
  const maps = {
    immune: holder?.immune ?? [], vulnerable: holder?.vulnerable ?? [], wardBySchool: holder?.wardBySchool ?? null,
    fireTakenBonus: holder?.fireTakenBonus ?? 0,
    schoolArmorBySchool: holder?.schoolArmorBySchool ?? null, apByLocation: holder?.apByLocation ?? {}, location
  };
  const typeOf = t => (typeof t === "string" && t ? t : "physical");
  let left = whole(share);
  let damage = 0;
  let wardTook = 0;
  const carried = Array.isArray(parts) ? [] : null;
  for (const p of Array.isArray(parts) ? parts : []) {
    if (!p || typeof p !== "object") continue;
    const amount = Math.min(left, whole(p.damage));
    left -= amount;
    const met = extraPart({ type: typeOf(p.type), amount }, maps);
    damage += whole(met.damage);
    wardTook += whole(met.wardTook);
    carried.push({ ...p, damage: whole(met.damage), wardTook: whole(met.wardTook) });
  }
  const main = extraPart({ type: typeOf(type), amount: left }, maps);
  damage += whole(main.damage);
  wardTook += whole(main.wardTook);
  return { damage, wardTook, parts: carried };
}

/**
 * **THE SECOND AMOUNTS A MOVED BLOW CARRIES** (D-777's review): each part's type
 * and what it came to, for the new bearer's door to record - and none of what
 * the struck creature's Ward took off it. The holder's Ward never met the blow,
 * so a priest's Ward on the holder (04's Atonement and Absorption,
 * `effects/wards.mjs#afterWardedBlow`) must not read that Ward's work as its
 * own - the blow's own lane moves with no `wardTook` either.
 *
 * @param {Array<object>|null} parts  `mitigation.mjs#resolveDamage`'s `parts`
 * @returns {Array<object>|null}  copies, never the parts handed in
 */
export function movedParts(parts) {
  if (!Array.isArray(parts)) return null;
  return parts.filter(p => p && typeof p === "object").map(p => ({ ...p, wardTook: 0 }));
}

/**
 * **DIVIDED EVENLY AMONG ALL OF THEM** (04's Spirit Link Totem; D-777): each
 * creature's share, the creature struck first, the remainder with it (MY
 * READING, for the lead: rounding loses no damage).
 *
 * @param {number} amount
 * @param {number} count  every creature linked, the one struck included
 * @returns {{each: number, remainder: number, shares: number[]}}
 */
export function divideEvenly(amount = 0, count = 1) {
  const a = whole(amount);
  const n = Math.max(1, whole(count));
  const each = Math.floor(a / n);
  const remainder = a - each * n;
  const shares = Array.from({ length: n }, (_, i) => each + (i === 0 ? remainder : 0));
  return { each, remainder, shares };
}

/** The effect flag 07's Aegis of the Light's floor stands under, on the creature it holds. */
export const FLOOR_FLAG = "floor";

/**
 * **07's FLOOR, READ OFF THE ENTRY** (Aegis of the Light: *Until the end of your
 * next turn no target may be reduced below 1 Health by any source ... A creature
 * held at 1 Health this way does not begin dying, and every Critical Injury it
 * would have taken it does not take*), or null where the words lay none.
 *
 * @param {string} text  HTML or plain
 * @returns {{stay: number, until: "casterTurnEnd", noCritical: boolean}|null}
 */
export function readFloor(text = "") {
  const flat = String(text ?? "").replace(/<[^>]+>/g, " ").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  const m = /\bUntil the end of your next turn no target may be reduced below (\d+) Health by any source\b/i.exec(flat);
  if (!m) return null;
  return { stay: Math.max(1, Number(m[1]) || 1), until: "casterTurnEnd", noCritical: /\bevery Critical Injury it would have taken it does not take\b/i.test(flat) };
}

/**
 * The floor that holds a creature, off the flags of the effects it carries:
 * the first active one, or null.
 *
 * @param {Array<object>} flagsList  each effect's `flags["azeroth-rpg"]`
 * @returns {{stay: number, by: string|null, name: string, held: boolean, noCritical: boolean}|null}
 */
export function floorOf(flagsList = []) {
  for (const f of flagsList ?? []) {
    const floor = f?.[FLOOR_FLAG];
    if (floor && typeof floor === "object") {
      return {
        stay: Math.max(1, Math.trunc(Number(floor.stay)) || 1), by: typeof floor.by === "string" ? floor.by : null,
        name: typeof floor.name === "string" ? floor.name : "", held: floor.held === true, noCritical: floor.noCritical === true
      };
    }
  }
  return null;
}

/**
 * **EVERY FLOOR ON A CREATURE** (the B3 review): each effect's floor, cleaned, in the
 * order the effects stand, with its `index` there. `floorOf` reads the first alone,
 * and with 04's Big Bad Voodoo's aura floor laid FIRST a later Aegis of the Light was
 * never marked as having held - so it lost its Critical Injury refusal and its heal
 * at its end.
 *
 * @param {Array<object>} flagsList  each effect's `flags["azeroth-rpg"]`
 * @returns {Array<{index: number, stay: number, by: string|null, name: string, held: boolean, noCritical: boolean}>}
 */
export function floorsOf(flagsList = []) {
  const out = [];
  (flagsList ?? []).forEach((f, index) => {
    const one = floorOf([f]);
    if (one) out.push({ index, ...one });
  });
  return out;
}

/**
 * **WHAT THE FLOORS ON A CREATURE HOLD OF A BLOW** (07: *no target may be reduced below
 * N Health by any source*; the B3 review): a blow that would drop the creature is held
 * at the highest floor's number, and EVERY floor standing has held it - each is
 * marked, so each keeps its own words (Aegis's Critical Injury refusal and its end's
 * heal) whichever was laid first.
 *
 * @param {{before?: number, amount?: number, floors?: Array<{index: number, stay: number}>}} o
 * @returns {{saved: boolean, amount: number, held: number[]}}  `held` the floors' indexes
 */
export function floorsHolding({ before = 0, amount = 0, floors = [] } = {}) {
  const list = Array.isArray(floors) ? floors : [];
  if (!list.length) return { saved: false, amount: whole(amount), held: [] };
  const stay = Math.max(...list.map(f => Math.max(1, Math.trunc(Number(f.stay)) || 1)));
  const saved = heldAt({ before, amount, stay });
  return saved.saved ? { saved: true, amount: saved.amount, held: list.map(f => f.index) } : { saved: false, amount: saved.amount, held: [] };
}

/**
 * Whether a creature takes no Critical Injury now: an Aegis floor that has held
 * it stands on it (07: *every Critical Injury it would have taken it does not
 * take*) - ANY such floor, never the first floor alone (the B3 review).
 *
 * @param {Array<object>} flagsList
 */
export function floorRefusesCritical(flagsList = []) {
  return floorsOf(flagsList).some(f => f.held && f.noCritical);
}

/* -------------------------------------------- */
/*  R4: holds at 1, by regime (D-1863)           */
/* -------------------------------------------- */

/**
 * **WHICH LIMIT A HOLD AT 1 OBEYS** (the class talent audit's R4, the lead's *"6 - okay"*;
 * D-1863, overturning D-793's repeating Unkillable):
 *
 * 1. a creature is held at 1 by **one effect a blow** - `_holdAtOne` returns at the first
 *    hold that saves, as built;
 * 2. `granted`: a hold **another creature grants** works on a given creature **once per
 *    encounter**, whoever grants it (Intervention, Spirit Shell, Guardian Spirit, and the
 *    class agents' new rows);
 * 3. `self`: a hold **on yourself** is once per Long Rest - the row's own counter
 *    (`counter(1, "long")`) is that limit, so the record asks nothing more (Cauterize, an
 *    Undying Signature);
 * 4. `identity`: a hold on yourself that is the class's identity is **once per round**
 *    (02's Unkillable);
 * 5. `lasting`: a hold that lasts (07's Aegis floor, 04's Big Bad Voodoo, Beacon of Hope) holds
 *    while it stands and **ends with the encounter** at most (`lastingHoldEnds`, read by
 *    `AzerothCombat#_leaveFight`).
 *
 * A row names its regime as `regime` beside its `kind`; a kind already built takes
 * `HOLD_REGIME_OF`'s. A kind with no regime (the newer classes' Borrowed Hour, Too Beautiful
 * to Die, Life for a Life, Unfading Glory - out of the audit's scope) is limited by nothing
 * here, as before.
 */
export const HOLD_REGIMES = Object.freeze(["granted", "self", "identity", "lasting"]);

/** The regime of each hold kind already built (R4, D-1863). */
export const HOLD_REGIME_OF = Object.freeze({
  aegis: "lasting",
  unkillable: "identity",
  cauterize: "self",
  signature: "self",
  intervention: "granted",
  guardianSpirit: "granted"
});

/** The combatant flag that records which once-limited holds a creature has had this fight (D-1863). */
export const HOLD_MARK_FLAG = "heldAtOne";

/**
 * A hold row's regime: its own `regime`, else its kind's, else null (unlimited here).
 *
 * @param {{kind?: string, regime?: string}|null} row
 * @returns {"granted"|"self"|"identity"|"lasting"|null}
 */
export function holdRegimeOf(row) {
  const r = row?.regime ?? HOLD_REGIME_OF[row?.kind] ?? null;
  return HOLD_REGIMES.includes(r) ? r : null;
}

/**
 * **A GRANTED HOLD THAT LASTS** (06 §9 rule 2: *... once per encounter, whoever grants it, unless it
 * lasts, in which case it holds while it lasts*; the wave 1 review): a row may be `granted` AND carry
 * `holdLasting: true` (Beacon of Hope: laid on an ally once an encounter, holding while it stands).
 * A `lasting` regime lasts by definition. A lasting hold is never refused blow by blow; the
 * granter's door claims the `granted` mark once when it LAYS the hold, and the fight's end takes it.
 *
 * @param {{kind?: string, regime?: string, holdLasting?: boolean}|null} row
 * @returns {boolean}
 */
export function holdLasts(row) {
  return holdRegimeOf(row) === "lasting" || (row?.holdLasting === true && holdRegimeOf(row) !== null);
}

/** A hold record, cleaned: `{granted: boolean, identityRound: number|null}`. */
function cleanHoldRecord(record) {
  const r = record && typeof record === "object" ? record : {};
  const round = Math.trunc(Number(r.identityRound));
  return { granted: r.granted === true, identityRound: Number.isFinite(round) && r.identityRound !== null ? round : null };
}

/**
 * **WHY A HOLD OF THIS REGIME MAY NOT HOLD THIS CREATURE NOW**, or null. Only inside a started
 * fight is anything refused: out of one there is no encounter or round to count, and the row's
 * own counter (a `self` hold's Long Rest) still binds.
 *
 * @param {{regime?: string|null, record?: object|null, round?: number, inFight?: boolean}} o
 * @returns {"grantedSpent"|"identitySpent"|null}  a reason word; `identitySpent` is an
 *   `AZEROTH.BlowDoor.Refuse.*` tail `_holdAtOne` says aloud, a spent granted hold is simply not asked
 */
export function holdRegimeRefusal({ regime = null, record = null, round = 0, inFight = false, lasting = false } = {}) {
  if (!inFight || lasting === true) return null;
  const r = cleanHoldRecord(record);
  if (regime === "granted" && r.granted) return "grantedSpent";
  if (regime === "identity" && r.identityRound === (Math.trunc(Number(round)) || 0)) return "identitySpent";
  return null;
}

/**
 * The record after a hold of this regime has held, read when its turn comes in the
 * combatant's queue (`AzerothCombatant#markHold`): `added` says whether THIS write claimed it,
 * so two blows in flight cannot both find it unspent. `self` and `lasting` write nothing.
 *
 * @param {object|null} record
 * @param {{regime?: string|null, round?: number}} o
 * @returns {{changed: boolean, added: boolean, record: {granted: boolean, identityRound: number|null}}}
 */
export function holdMarked(record, { regime = null, round = 0 } = {}) {
  const r = cleanHoldRecord(record);
  const now = Math.trunc(Number(round)) || 0;
  if (regime === "granted") return r.granted ? { changed: false, added: false, record: r } : { changed: true, added: true, record: { ...r, granted: true } };
  if (regime === "identity") return r.identityRound === now ? { changed: false, added: false, record: r } : { changed: true, added: true, record: { ...r, identityRound: now } };
  return { changed: false, added: true, record: r };
}

/**
 * The record after a claimed hold is given back (the granter declined, or its own judgement refused
 * after the claim): the claim this write made comes off, so no use is lost to a no.
 *
 * @param {object|null} record
 * @param {{regime?: string|null}} o
 * @returns {{changed: boolean, record: {granted: boolean, identityRound: number|null}}}
 */
export function holdReleased(record, { regime = null } = {}) {
  const r = cleanHoldRecord(record);
  if (regime === "granted" && r.granted) return { changed: true, record: { ...r, granted: false } };
  if (regime === "identity" && r.identityRound !== null) return { changed: true, record: { ...r, identityRound: null } };
  return { changed: false, record: r };
}

/**
 * Whether an effect is a lasting hold that ends with the encounter (R4's rule 4): a floor
 * (`FLOOR_FLAG`: 07's Aegis, 04's Big Bad Voodoo) or an effect a row flags `holdLasting`.
 *
 * @param {object|null} flags  an effect's `flags["azeroth-rpg"]`
 * @returns {boolean}
 */
export function lastingHoldEnds(flags) {
  return Boolean(flags && typeof flags === "object" && (flags[FLOOR_FLAG] || flags.holdLasting === true));
}
