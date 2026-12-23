/**
 * **THE SOULWARDEN'S SHIELD OF VALOR, WINGS OF EYIR AND BEARER OF THE FALLEN** (04-TALENTS; the three-classes plan,
 * agent SW-B). Every number the thirty-six talents state, held to 04's own text at every rank by
 * `soulwarden-talents.test.mjs`, and the pure law the doors in `effects/soulwarden-talents.mjs` and the seams in
 * `effects/soulwarden-features.mjs` ask. A talent that changes one of 02's class features rides that feature's
 * `mod(...)` patch in `talent-effects.mjs`, marked `sw: {talent}`, and is read through
 * `class-talents.mjs#patchRowsOf` (D-773); the rest are rows of their own. No Foundry import.
 */
import { flightReach } from "./flight.mjs";
import { LOCATIONS } from "./mitigation.mjs";
import { hitRecordRow, missUndoes } from "./miss.mjs";

export const SW_CLASS = "Soulwarden";

const talent = (identifier, name, numbers = {}) => Object.freeze({ identifier, name, ...numbers });
const whole = v => Math.max(0, Math.trunc(Number(v)) || 0);
const tierOf = v => Math.min(5, Math.max(1, Math.trunc(Number(v)) || 1));

/* ---- Shield of Valor ---- */
export const LINKED_SHIELDS = talent("linked-shields", "Linked Shields", { feet: 5, defense: 1 });
export const SPEAR_AND_SHIELD = talent("spear-and-shield", "Spear and Shield", { perRank: 1 });
export const SHIELDMATE_OATH = talent("shieldmate-oath", "Shieldmate Oath", { feet: Object.freeze([5, 10]), flag: "swShieldmate", openFlag: "swShieldmateOpen" });
export const GUARD_AND_ANSWER = talent("guard-and-answer", "Guard and Answer", { moreRank: 2, more: 2 });
export const CALL_TO_COMBAT = talent("call-to-combat", "Call to Combat", { valor: 2, banesPerRank: 1, flag: "swCallToCombat" });
export const OATHBOUND = talent("oathbound", "Oathbound", { feet: 10, valor: 1, armorRank: 2, armor: 1, mark: "oathbound" });
export const STORMSHIELD = talent("stormshield", "Stormshield", { feet: 5, type: "nature", amount: "rank+floor(wis/2)" });
export const SPEARWALL = talent("spearwall", "Spearwall", { entangledRank: 2, condition: "entangled" });
export const VALORS_REBUKE = talent("valors-rebuke", "Valor's Rebuke", { boons: 1, perRank: 1 });
export const EYIRS_SHIELD = talent("eyirs-shield", "Eyir's Shield", { valor: 2, feet: 10, moreRank: 2, more: 1, flag: "swEyirsShield" });
export const ROOTED_STAND = talent("rooted-stand", "Rooted Stand", { mark: "rooted-stand", refuses: Object.freeze(["prone"]) });
export const SHIELD_ON_WINGS = talent("shield-on-wings", "Shield on Wings", { feet: 30, near: 5, valor: 1 });

/* ---- Wings of Eyir ---- */
export const LONG_WINGS = talent("long-wings", "Long Wings", { perRank: 10 });
export const UPDRAFT = talent("updraft", "Updraft", { perRank: 1 });
export const RISE_ON_WINGS = talent("rise-on-wings", "Rise on Wings", {});
export const BEAR_ALOFT = talent("bear-aloft", "Bear Aloft", { feet: 5, carry: Object.freeze([1, 2]) });
export const THUNDEROUS_DIVE = talent("thunderous-dive", "Thunderous Dive", { perRank: 1 });
export const WINGBEAT = talent("wingbeat", "Wingbeat", { feet: 5, perRank: 5, resilience: "body" });
export const HANG_ON_THE_WIND = talent("hang-on-the-wind", "Hang on the Wind", { height: 30, flag: "swAloft" });
export const CHARGED_DESCENT = talent("charged-descent", "Charged Descent", { resilience: "body", condition: "prone", splashRank: 2, feet: 10, min: 1, type: "nature" });
export const SNATCH_FROM_THE_FRAY = talent("snatch-from-the-fray", "Snatch from the Fray", { feet: 30, valor: Object.freeze([2, 1]), carry: 30 });
export const STORMSPEAR = talent("stormspear", "Stormspear", { type: "nature", min: 1, leapRank: 2, feet: 10, mark: "stormspear" });
export const SKY_BORN = talent("sky-born", "Sky-Born", { factor: 2 });
export const WINGS_UNFURLED = talent("wings-unfurled", "Wings Unfurled", { height: 60 });

/* ---- Bearer of the Fallen ---- */
export const WIDE_CLAIM = talent("wide-claim", "Wide Claim", { perRank: 15 });
export const WEIGH_THE_WORTHY = talent("weigh-the-worthy", "Weigh the Worthy", {});
export const VALIANT_END = talent("valiant-end", "Valiant End", { perRank: 1 });
export const SOULS_REPRIEVE = talent("souls-reprieve", "Soul's Reprieve", { perRank: 1 });
export const VALOR_REWARDED = talent("valor-rewarded", "Valor Rewarded", { perRank: 1 });
export const FERRY_THE_FALLEN = talent("ferry-the-fallen", "Ferry the Fallen", { perRank: 15, flyRank: 2 });
export const SECOND_CLAIM = talent("second-claim", "Second Claim", { holds: 2, mark: "second-claim" });
export const SEARING_VERDICT = talent("searing-verdict", "Searing Verdict", { perRank: 1, noHealRank: 2 });
export const RECLAIMER = talent("reclaimer", "Reclaimer", { perRank: 1, type: "holy", kind: "undead" });
export const BORNE_GENTLY = talent("borne-gently", "Borne Gently", { twiceRank: 2 });
export const KEEPER_OF_THE_THRESHOLD = talent("keeper-of-the-threshold", "Keeper of the Threshold", { less: 1 });
export const SENT_BACK = talent("sent-back", "Sent Back", { perTier: 2 });

/** Every talent, by identifier. */
export const SW_TALENTS = Object.freeze(Object.fromEntries([
  LINKED_SHIELDS, SPEAR_AND_SHIELD, SHIELDMATE_OATH, GUARD_AND_ANSWER, CALL_TO_COMBAT, OATHBOUND, STORMSHIELD, SPEARWALL,
  VALORS_REBUKE, EYIRS_SHIELD, ROOTED_STAND, SHIELD_ON_WINGS,
  LONG_WINGS, UPDRAFT, RISE_ON_WINGS, BEAR_ALOFT, THUNDEROUS_DIVE, WINGBEAT, HANG_ON_THE_WIND, CHARGED_DESCENT,
  SNATCH_FROM_THE_FRAY, STORMSPEAR, SKY_BORN, WINGS_UNFURLED,
  WIDE_CLAIM, WEIGH_THE_WORTHY, VALIANT_END, SOULS_REPRIEVE, VALOR_REWARDED, FERRY_THE_FALLEN, SECOND_CLAIM,
  SEARING_VERDICT, RECLAIMER, BORNE_GENTLY, KEEPER_OF_THE_THRESHOLD, SENT_BACK
].map(t => [t.identifier, t])));

/**
 * A Soulwarden talent's rank off an actor's items, by identifier AND class (the Witch Hunter's way): a talent of
 * another class with the same identifier is never read.
 */
export function swRankOfItems(items = [], identifier) {
  let n = 0;
  for (const i of items ?? []) {
    if (i?.type !== "talent") continue;
    const s = i.system ?? {};
    if (s.identifier === identifier && s.className === SW_CLASS) n += whole(s.taken);
  }
  return n;
}

/**
 * **THE RANKS THE PATCHES ON ONE FEATURE NAME** (`patchRowsOf`'s rows, `{talent, patch, rank}`): the rank of each
 * talent whose patch carries `sw.talent`, by identifier. Sorted input, so the answer never wobbles (D-773).
 *
 * @param {Array<{talent: object, patch: object, rank: number}>} rows
 * @returns {Record<string, number>}
 */
export function swPatchRanks(rows = []) {
  const out = {};
  for (const { talent: t, patch, rank } of rows ?? []) {
    const id = patch?.sw?.talent ?? null;
    if (!id || t?.className !== SW_CLASS) continue;
    out[id] = Math.max(out[id] ?? 0, whole(rank));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  Shield of Valor                                                     */
/* ------------------------------------------------------------------ */

/**
 * **TAKE THE BLOW'S REACH, WITH THE TALENTS** (02: *when your **Worthy Foe** hits an ally within 5 feet of you*;
 * **Shieldmate Oath**: *answers a hit on your Shieldmate from any creature ... At rank 2 ... within 10 feet of you,
 * rather than 5*; **Shield on Wings**: *reaches an ally within 30 feet of you*). Null where the blow is not one Take the
 * Blow answers; else the feet it reaches.
 *
 * @param {{foe?: boolean, shieldmate?: boolean, oathRank?: number, onWings?: boolean}} o
 */
export function takeTheBlowReach({ foe = false, shieldmate = false, oathRank = 0, onWings = false } = {}) {
  const oath = whole(oathRank) > 0 && shieldmate === true;
  if (!foe && !oath) return null;
  if (onWings === true) return SHIELD_ON_WINGS.feet;
  return oath ? SHIELDMATE_OATH.feet[Math.min(SHIELDMATE_OATH.feet.length, whole(oathRank)) - 1] : SHIELDMATE_OATH.feet[0];
}

/** **SHIELD ON WINGS**' price: *When the ally is more than 5 feet away, spend 1 Valor* - and the flight beside it. */
export function shieldOnWingsCost({ onWings = false, distance = null } = {}) {
  return onWings === true && typeof distance === "number" && distance > SHIELD_ON_WINGS.near ? SHIELD_ON_WINGS.valor : 0;
}

/** **GUARD AND ANSWER**'s Block: the Block's own reduction, 2 more at rank 2; nothing without a shield. */
export function guardBlockReduction({ rank = 0, shield = false, base = 0 } = {}) {
  if (!(whole(rank) > 0) || shield !== true) return 0;
  return whole(base) + (whole(rank) >= GUARD_AND_ANSWER.moreRank ? GUARD_AND_ANSWER.more : 0);
}

// **STORMSHIELD**'s damage is the row's own expression (`STORMSHIELD.amount`), read by the Block's door
// (`actions.mjs#retortOf` over `class-talents.mjs#blockRetortFor`); `soulwarden-talents.test.mjs` holds it to 04's
// sentence at every rank and Wisdom. There is no second copy of the number here (the R2 review's no-caller list).

/** **CALL TO COMBAT**: *a Bane per rank*. */
export const callToCombatBanes = rank => CALL_TO_COMBAT.banesPerRank * whole(rank);

/**
 * Whether Call to Combat's Banes fall on THIS attack: the roller carries the mark, and the attack's target is not the
 * Soulwarden who laid it (*on attacks against anyone but you*).
 */
export function callToCombatHolds({ mark = null, targets = [] } = {}) {
  if (!mark?.by || !(whole(mark.banes) > 0)) return 0;
  const named = (targets ?? []).filter(Boolean);
  if (!named.length) return 0;
  return named.every(t => t === mark.by) ? 0 : whole(mark.banes);
}

/** **OATHBOUND**: once a round, a hit on the Shieldmate within 10 feet gives 1 Valor. */
export function oathboundDue({ rank = 0, shieldmate = false, distance = null, attack = false, markFree = true } = {}) {
  if (!(whole(rank) > 0) || shieldmate !== true || attack !== true || markFree !== true) return 0;
  return typeof distance === "number" && distance <= OATHBOUND.feet ? OATHBOUND.valor : 0;
}

/** **EYIR'S SHIELD**: *Ward equal to your Wisdom modifier, plus 1 at rank 2* (never below 0). */
export const eyirsShieldAmount = (wisMod, rank) => Math.max(0, (Math.trunc(Number(wisMod)) || 0) + (whole(rank) >= EYIRS_SHIELD.moreRank ? EYIRS_SHIELD.more : 0));

/**
 * **EYIR'S SHIELD'S CHANGES**: Ward against the school of the spell's damage, or Armor Points on every location
 * against a spell that deals Physical damage. Final phase, so they land over the derived Ward and Armor Points. The
 * Armor Points go on 06 §2's three locations, and only on those the creature HAS (`locations`), as an aura's do (D-755).
 */
export function eyirsShieldChanges(school, amount, { locations = LOCATIONS } = {}) {
  const n = whole(amount);
  if (!n || !school) return [];
  if (school === "physical") return LOCATIONS.filter(l => (locations ?? []).includes(l)).map(l => ({ key: `system.ap.${l}`, type: "add", value: String(n), phase: "final" }));
  return [{ key: `system.ward.${school}`, type: "add", value: String(n), phase: "final" }];
}

/** **ROOTED STAND**: whether it holds now (*While you carry a shield*). */
export const rootedHolds = ({ rank = 0, shield = false } = {}) => whole(rank) > 0 && shield === true;

/** Whether the items carry a shield: an equipped shield (08 §8), and not melded into a shape. */
export const carriesShield = (items = [], { melded = false } = {}) =>
  !melded && [...(items ?? [])].some(i => i?.type === "armor" && i.system?.equipped === true && i.system?.shield === true);

/**
 * **ROOTED STAND'S REFUSAL** (*you cannot be moved or knocked **Prone** against your will*): the conditions it refuses
 * while it holds, for `CharacterData`'s `conditionImmunities`. MY READING, as 04's Unyielding is read: the refusal is
 * the condition's, so a Soulwarden who means to drop Prone first takes off the shield.
 */
export function rootedImmune({ items = [], melded = false } = {}) {
  return rootedHolds({ rank: swRankOfItems(items, ROOTED_STAND.identifier), shield: carriesShield(items, { melded }) }) ? [...ROOTED_STAND.refuses] : [];
}

// **SPEARWALL** at rank 2 lays its Entangled through its `hitLays` row's `atRank` clause (`talent-effects.mjs`),
// read by `class-talents.mjs#hitConditionsFor`; `soulwarden-talents.test.mjs` asks that reader at both ranks.

/* ------------------------------------------------------------------ */
/*  Wings of Eyir                                                       */
/* ------------------------------------------------------------------ */

/**
 * **EYIR'S WINGS WITH THE TALENTS**: the reach (**Long Wings**' 10 feet a rank, **Sky-Born**'s doubling, **Rise on
 * Wings**' full distance while Slowed), the free uses a fight (**Updraft**), the price (**Wings Unfurled**: *costs no
 * Valor*), whether it may be used Prone (**Rise on Wings**), how high it may end aloft (**Hang on the Wind** 30 feet,
 * **Wings Unfurled** 60), how many it carries (**Bear Aloft**) and **Wingbeat**'s push.
 *
 * @param {Record<string, number>} ranks  `swPatchRanks` over the Eyir's Wings patches
 * @param {{base?: number, slowed?: boolean, freePerFight?: number}} o
 */
export function wingsWithTalents(ranks = {}, { base = 60, slowed = false, freePerFight = 1 } = {}) {
  const r = id => whole(ranks?.[id]);
  return {
    reach: flightReach({ base, more: LONG_WINGS.perRank * r("long-wings"), doubled: r("sky-born") > 0, slowed, slowedFull: r("rise-on-wings") > 0 }),
    freePerFight: Math.max(0, whole(freePerFight) + UPDRAFT.perRank * r("updraft")),
    noCost: r("wings-unfurled") > 0,
    whileProne: r("rise-on-wings") > 0,
    standsOnTakeOff: r("rise-on-wings") > 0,
    hangCap: r("wings-unfurled") > 0 ? WINGS_UNFURLED.height : (r("hang-on-the-wind") > 0 ? HANG_ON_THE_WIND.height : 0),
    carry: r("bear-aloft") > 0 ? BEAR_ALOFT.carry[Math.min(BEAR_ALOFT.carry.length, r("bear-aloft")) - 1] : 0,
    wingbeat: r("wingbeat") > 0 ? WINGBEAT.perRank * r("wingbeat") : 0
  };
}

/** The heights a flight may end at, in 5-foot steps up to the cap (0 is the ground). */
export function hangHeights(cap = 0) {
  const out = [0];
  for (let h = 5; h <= whole(cap); h += 5) out.push(h);
  return out;
}

/**
 * **A SPACE BESIDE A CREATURE** (**Shield on Wings**' *to a space beside it*, **Bear Aloft**'s *lands in a space beside
 * you*, **Snatch from the Fray** and **Ferry the Fallen**): every top-left, in squares, where a mover of its size touches
 * the anchor's footprint on a side or a corner and overlaps neither the anchor nor anything occupied, nearest the
 * mover's own place first, then by row and column so the answer never wobbles. MY READING: the nearest free space is
 * taken without a pick, since the talent names no choice.
 *
 * @param {{anchor: {x: number, y: number, w?: number, h?: number}, mover?: {w?: number, h?: number}, from?: {x: number, y: number}|null, occupied?: Array<{x: number, y: number, w?: number, h?: number}>}} o
 * @returns {Array<{x: number, y: number}>}  in squares
 */
export function besideSpaces({ anchor, mover = {}, from = null, occupied = [] } = {}) {
  if (!anchor) return [];
  const sz = v => Math.max(1, Math.round(Number(v) || 1));
  const a = { x: Math.round(Number(anchor.x) || 0), y: Math.round(Number(anchor.y) || 0), w: sz(anchor.w), h: sz(anchor.h) };
  const mw = sz(mover.w);
  const mh = sz(mover.h);
  const overlaps = (r, s) => r.x < s.x + s.w && s.x < r.x + r.w && r.y < s.y + s.h && s.y < r.y + r.h;
  const taken = (occupied ?? []).map(o => ({ x: Math.round(Number(o.x) || 0), y: Math.round(Number(o.y) || 0), w: sz(o.w), h: sz(o.h) }));
  const out = [];
  for (let y = a.y - mh; y <= a.y + a.h; y++) {
    for (let x = a.x - mw; x <= a.x + a.w; x++) {
      const r = { x, y, w: mw, h: mh };
      if (overlaps(r, a) || taken.some(o => overlaps(r, o))) continue;
      out.push({ x, y });
    }
  }
  const fx = Number(from?.x);
  const fy = Number(from?.y);
  const d = p => (Number.isFinite(fx) && Number.isFinite(fy) ? Math.max(Math.abs(p.x - fx), Math.abs(p.y - fy)) : 0);
  return out.sort((p, q) => d(p) - d(q) || p.y - q.y || p.x - q.x);
}

/**
 * **WINGS UNFURLED'S WINDOW** (*Until the start of your next turn, you may descend ... whenever you choose*): open in a
 * fight until the turn order reaches the Soulwarden's own place again, and out of one for a round of the world's clock
 * (MY READING, D-778's round). `laid` and `now` carry the fight's id, round and turn index and the world's time.
 *
 * @param {{laid: object|null, now: object|null, own?: number|null, roundSeconds?: number}} o
 */
export function unfurledOpen({ laid = null, now = null, own = null, roundSeconds = 6 } = {}) {
  if (!laid || !now) return false;
  if (laid.combatId) {
    if (now.combatId !== laid.combatId) return false;
    const r = Math.trunc(Number(laid.round)) || 0;
    const tn = Math.trunc(Number(laid.turn)) || 0;
    const o = Number.isInteger(own) ? own : tn;
    const next = o > tn ? [r, o] : [r + 1, o];
    const nr = Math.trunc(Number(now.round)) || 0;
    const nt = Math.trunc(Number(now.turn)) || 0;
    return nr < next[0] || (nr === next[0] && nt < next[1]);
  }
  return (Number(now.time) || 0) <= (Number(laid.time) || 0) + Math.max(0, Number(roundSeconds) || 0);
}

/**
 * **SNATCH FROM THE FRAY, JUDGED** (*As a Reaction, when an enemy ends a move within reach of an ally within 30 feet of
 * you, spend 2 Valor*): the refusal's key, or null. `reach` is the enemy's own (5 feet, 10 with a Reach weapon; MY
 * READING).
 */
export function snatchRefusal({ rank = 0, reactionLeft = true, valor = 0, allyFeet = null, enemyFeet = null, reach = 5, holderUp = true } = {}) {
  if (!(whole(rank) > 0)) return "AZEROTH.SwTalent.Refuse.NotHeld";
  if (!holderUp) return "AZEROTH.SwTalent.Refuse.Down";
  if (typeof allyFeet !== "number" || allyFeet > SNATCH_FROM_THE_FRAY.feet) return "AZEROTH.SwTalent.Refuse.TooFar";
  if (typeof enemyFeet !== "number" || enemyFeet > whole(reach)) return "AZEROTH.SwTalent.Refuse.NotInReach";
  if (!reactionLeft) return "AZEROTH.SwTalent.Refuse.NoReaction";
  if (whole(valor) < snatchCost(rank)) return "AZEROTH.SwTalent.Refuse.Short";
  return null;
}

/** **THUNDEROUS DIVE**: *1 more Nature damage per rank* on Stormfall. */
export const thunderousMore = rank => THUNDEROUS_DIVE.perRank * whole(rank);

/** **CHARGED DESCENT** at rank 2: *half your Wisdom modifier, rounded down, and at least 1*. */
export const chargedSplash = wisMod => Math.max(CHARGED_DESCENT.min, Math.floor((Math.trunc(Number(wisMod)) || 0) / 2));

/** **SNATCH FROM THE FRAY**'s price: 2 Valor, 1 at rank 2. */
export const snatchCost = rank => SNATCH_FROM_THE_FRAY.valor[Math.min(SNATCH_FROM_THE_FRAY.valor.length, Math.max(1, whole(rank))) - 1];

/** **STORMSPEAR**: *extra Nature damage equal to your Wisdom modifier, at least 1*. */
export const stormspearDamage = wisMod => Math.max(STORMSPEAR.min, Math.trunc(Number(wisMod)) || 0);

/**
 * Whether Stormspear's Nature is owed on this blow: a thrown spear, a hit, and the turn's mark free (*Once a turn*).
 */
export const stormspearDue = ({ rank = 0, thrown = false, spear = false, hit = false, markFree = true } = {}) =>
  whole(rank) > 0 && thrown === true && spear === true && hit === true && markFree === true;

/* ------------------------------------------------------------------ */
/*  Bearer of the Fallen                                                */
/* ------------------------------------------------------------------ */

/**
 * **STAY THE FALL WITH THE TALENTS**: the reach and the ally-down Valor's reach (**Wide Claim**, 15 feet a rank), the
 * price (**Keeper of the Threshold**, 1 less), the Claimed rounds (**Soul's Reprieve**), the Damage Rating a Claimed
 * creature adds (**Valiant End**, to no more than the tier), Borne clear's feet (**Ferry the Fallen**), how many
 * Claimed creatures are held (**Second Claim**) and whether a Reaction is free this round.
 *
 * @param {Record<string, number>} ranks  `swPatchRanks` over the Stay the Fall patches
 * @param {{reach?: number, allyDownFeet?: number, cost?: number, borneFeet?: number, tier?: number}} o
 */
export function stayWithTalents(ranks = {}, { reach = 30, allyDownFeet = 30, cost = 3, borneFeet = 30, tier = 1 } = {}) {
  const r = id => whole(ranks?.[id]);
  return {
    reach: whole(reach) + WIDE_CLAIM.perRank * r("wide-claim"),
    allyDownFeet: whole(allyDownFeet) + WIDE_CLAIM.perRank * r("wide-claim"),
    cost: Math.max(0, whole(cost) - (r("keeper-of-the-threshold") > 0 ? KEEPER_OF_THE_THRESHOLD.less : 0)),
    rounds: 1 + SOULS_REPRIEVE.perRank * r("souls-reprieve"),
    damage: Math.min(VALIANT_END.perRank * r("valiant-end"), tierOf(tier)),
    borneFeet: whole(borneFeet) + FERRY_THE_FALLEN.perRank * r("ferry-the-fallen"),
    ferryFlies: r("ferry-the-fallen") >= FERRY_THE_FALLEN.flyRank,
    holds: r("second-claim") > 0 ? SECOND_CLAIM.holds : 1,
    freeReaction: r("second-claim") > 0,
    stabilizes: r("borne-gently") > 0,
    lowerInjury: r("borne-gently") >= BORNE_GENTLY.twiceRank,
    sentBack: r("sent-back") > 0
  };
}

/** **SENT BACK**: *Health equal to twice your tier*. */
export const sentBackHeal = tier => SENT_BACK.perTier * tierOf(tier);

/** **VALOR REWARDED**: *1 Valor per rank*. */
export const valorRewarded = rank => VALOR_REWARDED.perRank * whole(rank);

/** **SEARING VERDICT**: *1 more Holy damage per rank*, and at rank 2 the no-healing mark. */
export const searingMore = rank => SEARING_VERDICT.perRank * whole(rank);
export const searingNoHeal = rank => whole(rank) >= SEARING_VERDICT.noHealRank;

/** **RECLAIMER**: *extra Holy damage equal to your rank* against an undead. */
export const reclaimerDamage = ({ rank = 0, kinds = [], weaponAttack = true } = {}) =>
  whole(rank) > 0 && weaponAttack === true && [...(kinds ?? [])].includes(RECLAIMER.kind) ? RECLAIMER.perRank * whole(rank) : 0;

/**
 * **WEIGH THE WORTHY**: what the Soulwarden learns - above or below half Health (exactly half reads as not above, MY
 * READING), and every Immune and Vulnerable keyword, sorted.
 */
export function weighTheWorthy({ value = 0, max = 0, immune = [], vulnerable = [] } = {}) {
  const half = whole(max) / 2;
  return {
    above: whole(max) > 0 && whole(value) > half,
    immune: [...new Set((immune ?? []).map(String))].sort(),
    vulnerable: [...new Set((vulnerable ?? []).map(String))].sort()
  };
}

/* ------------------------------------------------------------------ */
/*  Take the Blow moves the attack's conditions (O-868)                 */
/* ------------------------------------------------------------------ */

/**
 * The card flag that names, by the card's target row, the Soulwarden a **Take the Blow** moved that row's blow to
 * (the lead on O-868: *"conditions are applied via attack. if the attack moves so does the condition be applied."*).
 */
export const MOVED_BLOW_FLAG = "swMoved";

/**
 * **WHO A CARD ROW'S BLOW WAS MOVED TO**: `{uuid, name}` where Take the Blow moved the blow on that row, else null. A
 * condition button on that row lands on the Soulwarden (`dice/chat.mjs#applyConditionFromCard`), never on the
 * creature first struck.
 *
 * @param {object|null} flags  the card's `flags["azeroth-rpg"]`
 * @param {number|string|null|undefined} index  the row, as a button's `data-target-index` carries it
 */
export function blowMovedTo(flags, index) {
  if (index === null || index === undefined || index === "") return null;
  const i = Number(index);
  if (!Number.isInteger(i) || i < 0) return null;
  const row = flags?.[MOVED_BLOW_FLAG]?.[String(i)] ?? null;
  return row && typeof row.uuid === "string" && row.uuid ? { uuid: row.uuid, name: String(row.name ?? "") } : null;
}

/**
 * **WHAT THE MOVED BLOW TAKES OFF THE CREATURE FIRST STRUCK, AND LAYS ON THE SOULWARDEN**: off the card's landing
 * record (`landedOnHit`, every condition the hit laid with no button pressed), `missUndoes`' own reading of what comes
 * off - so a condition the creature had before is kept, put back to its old value, or has the striker's layer struck
 * from it - and, for each condition the hit laid, what lands on the Soulwarden:
 *
 * - a condition the creature did not have before: at the value it holds now (null for one with no value);
 * - one it had, with a value the hit raised: the rise;
 * - one it had, the hit adding no value: the condition bare (MY READING: the attack still laid it, so the move lays it).
 *
 * @param {Array<object>} record  the card's `landedOnHit`
 * @param {number} index  the row the blow was moved off
 * @param {Object<string, number|null>} [current]  the first creature's value of each condition now (null: no value)
 * @returns {{off: ReturnType<typeof missUndoes>, lays: Array<{id: string, value: number|null}>}}
 */
export function movedConditions(record = [], index = null, current = {}) {
  const undo = missUndoes(record, { index });
  const off = { conditions: undo.conditions, strips: undo.strips };
  const byId = new Map();
  for (const row of (record ?? []).map(hitRecordRow)) {
    if (!row || row.index !== index || row.kind !== "condition" || !row.landed) continue;
    if (!byId.has(row.id)) byId.set(row.id, row);
  }
  const lays = [];
  for (const [id, row] of [...byId.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const now = Number.isInteger(current?.[id]) && current[id] > 0 ? current[id] : null;
    if (row.had !== true) lays.push({ id, value: now });
    else if (now !== null && Number.isInteger(row.prior) && now > row.prior) lays.push({ id, value: now - row.prior });
    else lays.push({ id, value: null });
  }
  return { off, lays };
}

/**
 * **THE RESIST ROWS A HIT OFFERS GO WITH THE BLOW** (the lead on O-868: *"conditions are applied via attack. if the
 * attack moves so does the condition be applied."*; the R1 review's M1). The attack card offers two Tests on a hit
 * whose failure lays something through the attack: a weapon's poison coating (`purpose: "poison"`) and 04's
 * Intimidation and its kin (`purpose: "intimidation"`). On a row whose blow Take the Blow moved, that Test is the
 * Soulwarden's to make and what its failure lays lands on the Soulwarden.
 */
// And 02's Kidney Shot (the Rogue rework, 0.20.0): a finisher's Test the hit offers, its failure laid through the attack.
export const MOVED_RESIST_PURPOSES = Object.freeze(["poison", "intimidation", "kidney"]);

/**
 * **WHO MAKES A HIT'S RESIST ON A MOVED ROW**: `{uuid, name}` of the Soulwarden where the button's purpose is one of
 * `MOVED_RESIST_PURPOSES` and Take the Blow moved that row's blow, else null (the row's own creature makes it).
 *
 * @param {object|null} flags  the card's `flags["azeroth-rpg"]`
 * @param {number|string|null|undefined} index  the button's `data-target-index`
 * @param {string|null|undefined} purpose  the button's `data-purpose`
 */
export function movedResister(flags, index, purpose) {
  return MOVED_RESIST_PURPOSES.includes(purpose) ? blowMovedTo(flags, index) : null;
}

/**
 * The flag on an effect that a hit's Resist failure laid (`dice/chat.mjs#rollResists`): which card and which row, so
 * a Take the Blow made AFTER the Test can take it off the creature first struck (*the first target keeps none*).
 */
export const HIT_RESIST_FLAG = "swHitResist";

/**
 * **THE STAMP A HIT'S RESIST FAILURE PUTS ON WHAT IT LAID**: `{messageId, index, purpose}` for a row a Take the Blow
 * could still move, else null (a Test with no row, a purpose no blow carries, no card).
 *
 * @param {{messageId?: string|null, index?: number|string|null, purpose?: string|null}} o
 */
export function hitResistStamp({ messageId = null, index = null, purpose = null } = {}) {
  if (!MOVED_RESIST_PURPOSES.includes(purpose) || typeof messageId !== "string" || !messageId) return null;
  if (index === null || index === undefined || index === "") return null;
  const i = Number(index);
  return Number.isInteger(i) && i >= 0 ? { messageId, index: i, purpose } : null;
}

/**
 * The ids of the effects a hit's Resist failure laid on one card row (`HIT_RESIST_FLAG`), sorted.
 *
 * @param {Array<{id: string, flags?: object}>} effects
 * @param {{messageId: string, index: number}} row
 * @returns {string[]}
 */
export function laidByHitResist(effects = [], { messageId = null, index = null } = {}) {
  if (!messageId || !Number.isInteger(index)) return [];
  return [...(effects ?? [])]
    .filter(e => {
      const s = e?.flags?.["azeroth-rpg"]?.[HIT_RESIST_FLAG] ?? null;
      return s && s.messageId === messageId && s.index === index && typeof e.id === "string";
    })
    .map(e => e.id)
    .sort();
}

/** The ids present after a landing that were not there before it, sorted: what one Test's failure created. */
export function newlyLaid(before = [], after = []) {
  const had = new Set(before ?? []);
  return [...new Set(after ?? [])].filter(id => typeof id === "string" && !had.has(id)).sort();
}

/**
 * **TAKE THE BLOW'S ROW, JUDGED BEFORE ANYTHING IS PAID** (the R1 review's M2; D-774's rule that a write through
 * `CONFIG.queries` is judged before the payment): the row's conditions and its Resist rows move with the blow, and the
 * card is the striker's, so the move needs the active GM unless this client owns the card, the creature first struck
 * and the Soulwarden. And one move a row (the R1 review's m2): a row Take the Blow already moved is refused in words,
 * because its conditions and its Tests already follow the first Soulwarden; a second move would take the damage again
 * with nothing to carry.
 *
 * @param {{moved?: {uuid: string, name: string}|null, owned?: boolean[], isGM?: boolean, gmActive?: boolean}} o
 * @returns {{reason: string, params: object}|null}
 */
export function takeTheBlowRowRefusal({ moved = null, owned = [], isGM = false, gmActive = false } = {}) {
  if (moved?.uuid) return { reason: "AZEROTH.SwTalent.Refuse.AlreadyMoved", params: { holder: moved.name ?? "" } };
  if (isGM !== true && gmActive !== true && (owned ?? []).some(o => o !== true)) return { reason: "AZEROTH.SwTalent.Refuse.NoGM", params: {} };
  return null;
}

/**
 * **WHAT A TAKE THE BLOW WHOSE CONDITION MOVE FAILED GIVES BACK** (the R1 review's M2): the price in Valor, Rooted
 * Stand's round mark where that paid for the Reaction, and the Reaction itself where it was spent - restored by a GM's
 * own client (`AzerothCombatant#restoreAction` is the GM's alone), else by the active GM on the asker's behalf, and
 * said in words where no GM can.
 *
 * @param {{price?: number, rooted?: boolean, reactionSpent?: boolean, isGM?: boolean, gmActive?: boolean}} o
 * @returns {{valor: number, mark: boolean, reaction: "here"|"gm"|"cannot"|null}}
 */
export function takeTheBlowGiveBack({ price = 0, rooted = false, reactionSpent = false, isGM = false, gmActive = false } = {}) {
  const reaction = reactionSpent !== true ? null : isGM === true ? "here" : gmActive === true ? "gm" : "cannot";
  return { valor: whole(price), mark: rooted === true, reaction };
}

/* ------------------------------------------------------------------ */
/*  Every talent's call site                                            */
/* ------------------------------------------------------------------ */

const door = (file, fn, call) => Object.freeze({ file, fn, call });
const FX = "module/effects/soulwarden-talents.mjs";
const SWF = "module/effects/soulwarden-features.mjs";
const BLOW = "module/effects/blow-doors.mjs";
const ACT = "module/applications/actions.mjs";
const CT = "module/rules/class-talents.mjs";
const TE = "module/rules/talent-effects.mjs";
const WIELD = "module/rules/wield.mjs";
const FORCED = "module/effects/forced-movement.mjs";
const CHAR = "module/data/actor/character.mjs";
const DIALOG = "module/applications/roll-dialog.mjs";
const WF = "module/dice/workflows.mjs";
const ACTOR = "module/documents/actor.mjs";

/**
 * **EVERY TALENT'S CALL SITE**, sliced by function with the comments blanked (`soulwarden-talents.test.mjs`). A
 * talent with no door here has no row either: the census holds the two to each other.
 */
export const SOULWARDEN_TALENT_DOORS = Object.freeze({
  "linked-shields": [door(TE, "talentAurasFor", "defense: amount(entry.aura.defense)")],
  "spear-and-shield": [door(TE, "damageRowsFor", "entry.damage"), door(WIELD, "wieldFacts", "isSpear(main)")],
  "shieldmate-oath": [door(FX, "judgeSwTalentUse", "SHIELDMATE_OATH.openFlag"), door(SWF, "takeTheBlowFor", "takeTheBlowReach("), door(SWF, "soulwardenRest", "SHIELDMATE_OATH.flag")],
  "guard-and-answer": [door(BLOW, "moveHere", "swTakeTheBlowLanded("), door(FX, "swTakeTheBlowLanded", "guardBlockReduction(")],
  "call-to-combat": [door(FX, "landSwTalentUse", "layCallToCombat("), door(FX, "layCallToCombat", "CALL_TO_COMBAT.flag"), door(DIALOG, "prepareRoll", "callToCombatLine("), door(FX, "callToCombatLine", "callToCombatHolds(")],
  "oathbound": [door(ACTOR, "_struckBy", "shieldmateStruck("), door(FX, "oathboundHere", "oathboundDue("), door(TE, "talentAurasFor", "entry.aura")],
  "stormshield": [door(ACT, "retortOf", "blockRetortFor("), door(CT, "blockRetortFor", "row.feet"), door(FX, "swTakeTheBlowLanded", "retortOf(holder, messageId)")],
  "spearwall": [door(TE, "damageRowsFor", "entry.damage"), door(ACT, "attackWithDialog", "opportunity: opportunity === true"), door(CT, "hitConditionsFor", "atRankOf(")],
  "valors-rebuke": [door(FX, "swTakeTheBlowLanded", "VALORS_REBUKE.boons")],
  "eyirs-shield": [door(FX, "judgeSwTalentUse", "EYIRS_SHIELD"), door(FX, "landSwTalentUse", "layEyirsShield("), door(FX, "layEyirsShield", "eyirsShieldChanges(")],
  "rooted-stand": [door(FORCED, "moveHere", "rootedStandHolds("), door(CHAR, "prepareDerivedData", "rootedImmune("), door(SWF, "takeTheBlowFor", "ROOTED_STAND.mark"), door(BLOW, "moveHere", "claimRootedReaction(")],
  "shield-on-wings": [door(SWF, "takeTheBlowFor", "onWings"), door(FX, "swTakeTheBlowLanded", "shieldOnWingsCost(")],
  "long-wings": [door(SWF, "judgeWings", "wingsWithTalents(")],
  "updraft": [door(SWF, "judgeWings", "freePerFight: wt.freePerFight")],
  "rise-on-wings": [door(SWF, "judgeWings", "whileProne: wt.whileProne"), door(FX, "swBeforeFlight", "standsOnTakeOff")],
  "bear-aloft": [door(SWF, "judgeWings", "pickCarried("), door(FX, "pickCarried", "carried("), door(FX, "swAfterFlight", "landCarried(")],
  "thunderous-dive": [door(SWF, "soulwardenOnHit", "thunderousMore(")],
  "wingbeat": [door(FX, "swAfterFlight", "postWingbeat("), door(FX, "postWingbeat", "WINGBEAT.resilience")],
  "hang-on-the-wind": [door(SWF, "judgeWings", "pickHeight("), door(FX, "swAfterFlight", "layAloft("), door(FX, "aloftEnded", "descendHere(")],
  "charged-descent": [door(SWF, "soulwardenOnHit", "swStormfallHit("), door(FX, "swStormfallHit", "CHARGED_DESCENT.resilience"), door(FX, "swStormfallHit", "chargedSplash(")],
  "snatch-from-the-fray": [door(FX, "snatchWatch", "postSnatchOffer("), door(FX, "snatchPress", "snatchCost("), door(FX, "snatchPress", "landCarried(")],
  "stormspear": [door(FX, "swTalentsOnHit", "stormspearDue("), door(FX, "swTalentsOnHit", "STORMSPEAR.leapRank")],
  "sky-born": [door(SWF, "judgeWings", "wingsWithTalents(")],
  "wings-unfurled": [door(SWF, "judgeWings", "noCost: wt.noCost"), door(FX, "landSwTalentUse", "descendHere(")],
  "wide-claim": [door(SWF, "stayFacts", "stayWithTalents("), door(SWF, "fallOnTheWatch", "allyDownFeet")],
  "weigh-the-worthy": [door(SWF, "landFoe", "weighLine("), door(FX, "weighLine", "weighTheWorthy(")],
  "valiant-end": [door(SWF, "layClaimed", "st.damage")],
  "souls-reprieve": [door(SWF, "layClaimed", "st.rounds")],
  "valor-rewarded": [door(SWF, "foeDown", "valorRewardedFor("), door(FX, "valorRewardedFor", "valorRewarded(")],
  "ferry-the-fallen": [door(SWF, "bearClear", "st.borneFeet"), door(SWF, "bearClear", "ferryFlight(")],
  "second-claim": [door(SWF, "stayFacts", "st.holds"), door(SWF, "fallQueryHandler", "claimSecondClaim(")],
  "searing-verdict": [door(SWF, "soulwardenOnHit", "searingMore("), door(FX, "swTalentsOnHit", "searingNoHeal(")],
  "reclaimer": [door(FX, "swTalentsOnHit", "reclaimerDamage(")],
  "borne-gently": [door(SWF, "claimedGone", "st?.stabilizes"), door(WF, "rollCriticalInjury", "Boolean(twiceLower)"), door(SWF, "claimedGone", "st?.lowerInjury")],
  "keeper-of-the-threshold": [door(SWF, "stayFacts", "st.cost")],
  "sent-back": [door(SWF, "chooseStay", "sentBack"), door(SWF, "soulwardenFall", "sendBack(")]
});

/**
 * **TAKE THE BLOW'S CONDITIONS, EVERY CALL SITE** (O-868): the move door hands the moved blow to the condition move,
 * which reads the card's landing record and writes the moved row, and the card's condition buttons (a trait's
 * condition, Sundered, a card's `inflicts`) read that row for whom they land on.
 */
export const MOVED_CONDITION_DOORS = Object.freeze([
  door(BLOW, "moveHere", "swMoveConditions("),
  door(FX, "swMoveConditions", "moveConditionsHere("),
  door(FX, "soulwardenTalentsQueryHandler", "moveConditionsHere("),
  door(FX, "moveConditionsHere", "movedConditions("),
  door(FX, "moveConditionsHere", "MOVED_BLOW_FLAG"),
  door("module/dice/chat.mjs", "movedActorsFor", "blowMovedTo("),
  door("module/dice/chat.mjs", "applyConditionFromCard", "movedActorsFor("),
  door("module/dice/chat.mjs", "applySunderedFromCard", "movedActorsFor("),
  // FIX-2 (the R1 review's M1 and M2): the hit's Tests go with the blow, the move is judged before it is paid for, and
  // a move that fails gives back what was paid.
  door(BLOW, "moveHere", "conditionMoveRefusal("),
  door(BLOW, "redirectCandidates", "takeTheBlowRowTaken("),
  door(FX, "takeTheBlowRowTaken", "blowMovedTo("),
  door(BLOW, "moveHere", "giveBackTakeTheBlow("),
  door(FX, "conditionMoveRefusal", "takeTheBlowRowRefusal("),
  door(FX, "giveBackTakeTheBlow", "takeTheBlowGiveBack("),
  door(FX, "moveConditionsHere", "laidByHitResist("),
  door("module/dice/chat.mjs", "resistersOf", "movedResister("),
  door("module/dice/chat.mjs", "rollResists", "stampHitResist("),
  door("module/dice/chat.mjs", "stampHitResist", "hitResistStamp("),
  door("module/dice/chat.mjs", "showMovedResists", "movedResister(")
]);
