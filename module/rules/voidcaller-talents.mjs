/**
 * **THE VOIDCALLER'S TERROR, MADNESS AND THE THING BENEATH** (04-TALENTS; the three-classes plan, agent VC-B). Every
 * number the thirty-six talents state, held to 04's own text at every rank by `voidcaller-talents.test.mjs`, and the
 * pure law the doors in `effects/voidcaller-talents.mjs` ask. A talent that changes one of 02's class features (Dread
 * Gaze, The Voices Turn, Hear the Dark) rides that feature's `mod(...)` patch in `talent-effects.mjs` and is read
 * through `class-talents.mjs#patchRowsOf` (D-773); the rest are their own rows. No Foundry import.
 */

import { VOIDCALLER_RULES } from "./voidcaller-features.mjs";

export const VC_CLASS = "Voidcaller";

/** 02's Dread Gaze reach (*within 30 feet*), from slice VC-A's one home: what Never Out of Sight's rank 2 widens. */
export const DREAD_GAZE_FEET = VOIDCALLER_RULES.dreadGaze.feet;

const talent = (identifier, name, numbers = {}) => Object.freeze({ identifier, name, ...numbers });
const whole = v => Math.max(0, Math.trunc(Number(v)) || 0);
const rankOfN = v => Math.max(1, Math.trunc(Number(v)) || 1);
/** A per-rank list read at a rank: the last entry past its end. */
export const atRankOf = (list, rank) => list[Math.min(list.length, rankOfN(rank)) - 1];

/* ---- Terror ---- */
export const CREEPING_HORROR = talent("creeping-horror", "Creeping Horror", { feet: 60, type: "shadow", perRank: 1 });
export const HEADLONG_FLIGHT = talent("headlong-flight", "Headlong Flight", { flag: "vcFlight" });
export const SPREADING_GAZE = talent("spreading-gaze", "Spreading Gaze", { perRank: 1 });
export const FROZEN_IN_TERROR = talent("frozen-in-terror", "Frozen in Terror", { stunRank: 2, mark: "frozen-in-terror" });
export const LASTING_TERROR = talent("lasting-terror", "Lasting Terror", { perRank: 1, resilience: "spirit" });
export const WHAT_IT_SEES_IN_YOU = talent("what-it-sees-in-you", "What It Sees in You", { murmur: 4, feet: Object.freeze([10, 20]) });
export const BLIND_PANIC = talent("blind-panic", "Blind Panic", { feet: Object.freeze([10, 20]), mark: "blind-panic" });
export const NEVER_OUT_OF_SIGHT = talent("never-out-of-sight", "Never Out of Sight", { reachRank: 2, reach: 60 });
export const TREMBLING_HANDS = talent("trembling-hands", "Trembling Hands", { momentumRank: 2 });
export const MARKED_BY_DREAD = talent("marked-by-dread", "Marked by Dread", { mana: 4, feet: 60, flag: "vcMarked" });
export const ROUT = talent("rout", "Rout", { murmur: 4, feet: Object.freeze([30, 60]), flag: "vcRouted" });
export const TERROR_INCARNATE = talent("terror-incarnate", "Terror Incarnate", { murmur: 6, feet: 60, banes: 1 });

/* ---- Madness ---- */
export const INNER_VOICE = talent("inner-voice", "Inner Voice", { feet: 120 });
export const TURNED_BLADE = talent("turned-blade", "Turned Blade", { perRank: 1, boonRank: 2 });
export const VOICES_FEED = talent("voices-feed", "Voices Feed", { murmur: 1, mana: Object.freeze([0, 1, 2]), mark: "voices-feed" });
export const A_FRIENDS_VOICE = talent("a-friends-voice", "A Friend's Voice", { murmur: 3, feet: 30, minuteRank: 2 });
export const LOST_THREAD = talent("lost-thread", "Lost Thread", { murmur: 2, barRank: 2 });
export const SEED_OF_MADNESS = talent("seed-of-madness", "Seed of Madness", { mana: 4, hours: 8, flag: "vcSeed" });
export const GRUDGE = talent("grudge", "Grudge", { boonRank: 2, flag: "vcGrudge" });
export const HEAR_EVERYTHING = talent("hear-everything", "Hear Everything", { perRank: 1, twiceRank: 2 });
export const LOST_TO_THE_VOICES = talent("lost-to-the-voices", "Lost to the Voices", { murmur: Object.freeze([4, 3]), feet: 30 });
export const CHORUS = talent("chorus", "Chorus", { cost: 2, freeRank: 2 });
export const SPILL_OVER = talent("spill-over", "Spill Over", { feet: 30, murmur: 2, perTier: 2, type: "shadow" });
export const BEDLAM = talent("bedlam", "Bedlam", { murmur: 6, feet: 60, chain: 10, flag: "vcBedlam" });

/* ---- The Thing Beneath ---- */
export const EYES_IN_THE_WALLS = talent("eyes-in-the-walls", "Eyes in the Walls", { perRank: 15, invisibleRank: 2 });
export const GRASPING_DARK = talent("grasping-dark", "Grasping Dark", { murmur: 2, feet: 30, pull: Object.freeze([10, 20, 20]), entangleRank: 3 });
export const MOUTH_BELOW = talent("mouth-below", "Mouth Below", { murmur: 3, feet: 30, never: Object.freeze(["diseased", "fatigued"]) });
export const HELD_BELOW = talent("held-below", "Held Below", { damageRank: 2, type: "shadow" });
export const MOUTHS_IN_THE_GROUND = talent("mouths-in-the-ground", "Mouths in the Ground", { mana: 4, radius: 10, range: 60, perRank: 1, flag: "vcMouths", type: "shadow" });
export const OLD_GODS_TRICKS = talent("old-gods-tricks", "Old God's Tricks", { murmur: Object.freeze([2, 1]), mark: "old-gods-tricks" });
export const DEEP_PULL = talent("deep-pull", "Deep Pull", { perRank: 1 });
export const EYE_OF_CTHUN = talent("eye-of-cthun", "Eye of C'Thun", { mana: 2, perRank: 1, flag: "vcEyeOfCthun" });
export const SWALLOW_THE_SPELL = talent("swallow-the-spell", "Swallow the Spell", { murmur: 4, feet: 30, dcBase: 10, perTier: 2, restoreRank: 2, flag: "vcSwallowed" });
export const FORM_OF_NZOTH = talent("form-of-nzoth", "Form of N'Zoth", { murmur: 4, feet: 30, banes: 1, stunRank: 2, flag: "vcNzoth", mark: "form-of-nzoth", type: "shadow" });
export const PULLED_UNDER = talent("pulled-under", "Pulled Under", { murmur: 4, feet: 60, perTier: 2, flag: "vcUnder", type: "shadow" });
export const THE_SLEEPER_STIRS = talent("the-sleeper-stirs", "The Sleeper Stirs", { murmur: 6, radius: 30, range: 60, pull: 20, type: "shadow" });

/** Every talent, by identifier. */
export const VC_TALENTS = Object.freeze(Object.fromEntries([
  CREEPING_HORROR, HEADLONG_FLIGHT, SPREADING_GAZE, FROZEN_IN_TERROR, LASTING_TERROR, WHAT_IT_SEES_IN_YOU, BLIND_PANIC,
  NEVER_OUT_OF_SIGHT, TREMBLING_HANDS, MARKED_BY_DREAD, ROUT, TERROR_INCARNATE,
  INNER_VOICE, TURNED_BLADE, VOICES_FEED, A_FRIENDS_VOICE, LOST_THREAD, SEED_OF_MADNESS, GRUDGE, HEAR_EVERYTHING,
  LOST_TO_THE_VOICES, CHORUS, SPILL_OVER, BEDLAM,
  EYES_IN_THE_WALLS, GRASPING_DARK, MOUTH_BELOW, HELD_BELOW, MOUTHS_IN_THE_GROUND, OLD_GODS_TRICKS, DEEP_PULL,
  EYE_OF_CTHUN, SWALLOW_THE_SPELL, FORM_OF_NZOTH, PULLED_UNDER, THE_SLEEPER_STIRS
].map(t => [t.identifier, t])));

/* ------------------------------------------------------------------ */
/*  Ranks, by identifier and class (never by name)                      */
/* ------------------------------------------------------------------ */

/** The rank of a talent among an actor's items. */
export function vcRankOfItems(items = [], identifier) {
  const id = typeof identifier === "string" ? identifier : identifier?.identifier;
  for (const i of items ?? []) {
    if (i?.type !== "talent") continue;
    const s = i.system ?? {};
    if (s.className === VC_CLASS && s.identifier === id) return whole(s.taken);
  }
  return 0;
}

/* ------------------------------------------------------------------ */
/*  The numbers, at a rank and a tier                                   */
/* ------------------------------------------------------------------ */

/** Creeping Horror: *Shadow damage equal to your rank, to no more than your tier*. */
export const creepingDamage = ({ rank = 0, tier = 1 } = {}) => Math.min(whole(rank), Math.max(1, whole(tier)));

/** Dread Gaze under Spreading Gaze and Never Out of Sight: how many it names and how far it reaches. */
export function gazeShape({ more = 0, reach = null, base = DREAD_GAZE_FEET } = {}) {
  return { max: 1 + whole(more), feet: Number(reach) > 0 ? Number(reach) : base };
}

/** Lasting Terror's rounds and its repeated Test. */
export const lastingRounds = rank => whole(rank) * LASTING_TERROR.perRank;

/** What It Sees in You: whether this creature starting its turn is asked. */
export function whatItSeesAsks({ rank = 0, murmur = 0, feet = null, enemy = false, mindless = false } = {}) {
  if (!(whole(rank) > 0) || !enemy || mindless) return false;
  if (whole(murmur) < WHAT_IT_SEES_IN_YOU.murmur) return false;
  return feet !== null && feet !== undefined && Number(feet) <= atRankOf(WHAT_IT_SEES_IN_YOU.feet, rank);
}

/** Frozen in Terror: Slowed, or Stunned at rank 2 where the round's mark is still free. */
export function frozenOutcome({ rank = 0, markFree = false } = {}) {
  if (!(whole(rank) > 0)) return null;
  return whole(rank) >= FROZEN_IN_TERROR.stunRank && markFree ? "stunned" : "slowed";
}

/** Voices Feed's gain at a rank. */
export const voicesFeedGain = rank => ({ murmur: VOICES_FEED.murmur, mana: atRankOf(VOICES_FEED.mana, rank) });

/** Hear Everything: questions asked and uses on one creature between Long Rests. */
export const hearEverything = rank => ({ questions: 1 + whole(rank) * HEAR_EVERYTHING.perRank, times: whole(rank) >= HEAR_EVERYTHING.twiceRank ? 2 : 1 });

/** How many times one creature stands on Hear the Dark's list. */
export const heardCount = (heard = [], id = null) => (heard ?? []).filter(h => h === id).length;

/** Spill Over's damage: twice the tier. */
export const spillDamage = tier => SPILL_OVER.perTier * Math.max(1, whole(tier));
/** Pulled Under's damage: twice the tier. */
export const pulledUnderDamage = tier => PULLED_UNDER.perTier * Math.max(1, whole(tier));
/** Held Below's damage at rank 2: half the Charisma modifier, rounded down, at least 1. */
export const heldBelowDamage = cha => Math.max(1, Math.floor((Math.trunc(Number(cha)) || 0) / 2));
/** Form of N'Zoth's damage: the Charisma modifier, at least 1. */
export const nzothDamage = cha => Math.max(1, Math.trunc(Number(cha)) || 0);
/** The Sleeper Stirs: half the Charisma modifier, rounded down, plus the tier. */
export const sleeperDamage = ({ cha = 0, tier = 1 } = {}) => Math.max(0, Math.floor((Math.trunc(Number(cha)) || 0) / 2)) + Math.max(1, whole(tier));
/** Swallow the Spell's DC: 10 plus twice the spell's tier. */
export const swallowDC = tier => SWALLOW_THE_SPELL.dcBase + SWALLOW_THE_SPELL.perTier * Math.max(1, whole(tier));
/** Grasping Dark's pull at a rank. */
export const graspPull = rank => atRankOf(GRASPING_DARK.pull, rank);
/** Blind Panic's reach at a rank. */
export const blindPanicFeet = rank => atRankOf(BLIND_PANIC.feet, rank);
/** Rout's reach at a rank. */
export const routFeet = rank => atRankOf(ROUT.feet, rank);

/** Mouth Below's choices: every condition held but Diseased and Fatigued, sorted. */
export const mouthBelowChoices = (held = []) => [...new Set((held ?? []).filter(id => typeof id === "string" && !MOUTH_BELOW.never.includes(id)))].sort();

/** Eye of C'Thun: the eyes kept after one more opens, oldest closed first. */
export function eyesAfterOpening(eyes = [], eye = null, rank = 1) {
  const max = Math.max(1, whole(rank) * EYE_OF_CTHUN.perRank);
  return [...(eyes ?? []).filter(Boolean), ...(eye ? [eye] : [])].slice(-max);
}

/* ------------------------------------------------------------------ */
/*  The bars a talent lays (no Reaction, no Momentum)                   */
/* ------------------------------------------------------------------ */

/** The flag a Voidcaller talent's bar rides: `{reaction: true, momentum?: true, source}`. */
export const VC_BAR_FLAG = "vcBar";
/** The prompt purpose every Voidcaller talent's own Test is posted under. */
export const VC_TALENT_PURPOSE = "vcTalent";

/** Whether any live effect bars the creature's Reactions (`kind` "reaction") or Momentum (`kind` "momentum"). */
export function vcBarred(effects = [], kind = "reaction") {
  return [...(effects ?? [])].some(e => {
    if (!e || e.disabled === true || e.active === false || e.isSuppressed === true || e.duration?.expired === true) return false;
    const bar = e.flags?.["azeroth-rpg"]?.[VC_BAR_FLAG];
    if (!bar || bar[kind] !== true) return false;
    // A bar Trembling Hands rides on a Frightened stands only while the Frightened does.
    return bar.onFear !== true || [...(e.statuses ?? [])].includes("frightened");
  });
}

/** Marked by Dread: whether an attack by `attacker` on `targetUuid` is refused. */
export function markedRefuses(effects = [], targetUuid = null) {
  if (!targetUuid) return false;
  return [...(effects ?? [])].some(e => e?.disabled !== true && e?.flags?.["azeroth-rpg"]?.[MARKED_BY_DREAD.flag]?.by === targetUuid);
}

/** The Voidcallers whose Marked by Dread a creature carries, by uuid, sorted (live marks only). */
export function markedBy(effects = []) {
  return [...new Set([...(effects ?? [])].filter(e => e && e.disabled !== true)
    .map(e => e.flags?.["azeroth-rpg"]?.[MARKED_BY_DREAD.flag]?.by).filter(u => typeof u === "string" && u))].sort();
}

/**
 * **MARKED BY DREAD'S KEEP-AWAY** (04: *it will not willingly come within 60 feet of you*; agent VC-B2, O-913). Whether
 * a willing move is refused: it ends within the 60 feet AND nearer the Voidcaller than it began (MY READING, D-2521: a
 * creature already within 60 feet may step away or keep its distance, and may not close). An unmeasured end refuses
 * nothing; an unmeasured start refuses any end inside the 60 feet.
 *
 * @param {{fromFeet?: number|null, toFeet?: number|null, feet?: number}} o
 * @returns {boolean}
 */
export function markedKeepsAway({ fromFeet = null, toFeet = null, feet = MARKED_BY_DREAD.feet } = {}) {
  const to = toFeet === null || toFeet === undefined ? NaN : Number(toFeet);
  if (!Number.isFinite(to) || to > feet) return false;
  const from = fromFeet === null || fromFeet === undefined ? NaN : Number(fromFeet);
  if (!Number.isFinite(from)) return true;
  return to < from;
}

/**
 * **MARKED BY DREAD'S END** (04: *The effect ends if you or an ally harms it*; agent VC-B2, O-913). Harm is damage that
 * takes Health or temporary Health (MY READING, D-2521), dealt by the Voidcaller who laid the mark or by an ally of it.
 */
export function markedEndsOnHarm({ marker = null, harmer = null, ally = false, dealt = 0 } = {}) {
  if (!marker || !harmer || !(Number(dealt) > 0)) return false;
  return marker === harmer || ally === true;
}

/* ------------------------------------------------------------------ */
/*  Mouths in the Ground's area (O-912)                                 */
/* ------------------------------------------------------------------ */

/** The rounds a minute holds (05: a round is six seconds). */
const MINUTE_ROUNDS = 10;

/**
 * **MOUTHS IN THE GROUND'S BITE, AS THE AREA PIPELINE READS IT** (04: *an enemy that starts its turn in it takes 1
 * Shadow damage per rank*): the area tick a placed Region carries (`AzerothCombat#_areaTicks`), handed the empty shape
 * (`area-ticks.mjs#emptyAreaTick`) so this module imports no area reader.
 */
export function mouthsTick({ base = {}, rank = 1 } = {}) {
  return { ...base, who: "enemy", damage: { rating: Math.max(1, whole(rank)) * MOUTHS_IN_THE_GROUND.perRank, school: MOUTHS_IN_THE_GROUND.type },
    lasts: { rounds: MINUTE_ROUNDS }, reason: "" };
}

/**
 * **MOUTHS IN THE GROUND'S GROUND** (04: *For 1 minute the area is Difficult ground for your enemies*): the
 * `areaGround` the GM's `reconcileGround` lays a `difficultFor` behavior from, for the caster's enemies alone (D-757),
 * handed the empty shape (`area-ground.mjs#emptyAreaGround`).
 */
export function mouthsGround({ base = {} } = {}) {
  return { ...base, difficult: true, who: "enemy", lasts: { rounds: MINUTE_ROUNDS } };
}

/* ------------------------------------------------------------------ */
/*  Every door, by function (D-681)                                     */
/* ------------------------------------------------------------------ */

const door = (file, fn, call) => Object.freeze({ file, fn, call });
const FX = "module/effects/voidcaller-talents.mjs";
const VCF = "module/effects/voidcaller-features.mjs";
const WF = "module/dice/workflows.mjs";
const CHAT = "module/dice/chat.mjs";
const INF = "module/effects/inflict.mjs";
const BAR = "module/rules/reaction-bar.mjs";
const ACT = "module/documents/actor.mjs";
const CT = "module/rules/class-talents.mjs";
const SBF = "module/effects/spellbreaker-features.mjs";
const COMBAT = "module/documents/combat.mjs";

/**
 * **EVERY TALENT'S CALL SITE**, sliced by function with the comments blanked (`voidcaller-talents.test.mjs`). A talent
 * with no door here has no row either: the census holds the two to each other.
 */
export const VOIDCALLER_TALENT_DOORS = Object.freeze({
  "creeping-horror": [door(VCF, "voidcallerTurnStart", "vcTalentsTurnStart("), door(FX, "vcTalentsTurnStart", "creepingDamage(")],
  "headlong-flight": [door(FX, "judgeDreadGaze", "HEADLONG_FLIGHT"), door(FX, "gazeFailed", "HEADLONG_FLIGHT.flag"), door(FX, "vcTalentsTurnStart", "fleeFrom(")],
  "spreading-gaze": [door(VCF, "judgeVoidcallerUse", "judgeDreadGaze("), door(FX, "judgeDreadGaze", "gazeShape(")],
  "frozen-in-terror": [door(CHAT, "rollResists", "vcTalentsAfterResist("), door(FX, "vcTalentsAfterResist", "frozenOutcome(")],
  "lasting-terror": [door(FX, "judgeDreadGaze", "LASTING_TERROR"), door(FX, "gazeFailed", "rec.lasting"), door(FX, "judgeDreadGaze", "lastingRounds(")],
  "what-it-sees-in-you": [door(FX, "vcTalentsTurnStart", "whatItSeesAsks(")],
  "blind-panic": [door(FX, "registerVoidcallerTalentHooks", "blindPanicOnDeath"), door(FX, "blindPanicOnDeath", "blindPanicFeet("), door(FX, "blindPanicOnDeath", "seesToken(")],
  "never-out-of-sight": [door(FX, "judgeDreadGaze", "NEVER_OUT_OF_SIGHT.reach"), door(WF, "useFeature", "reachWidenFor(actor.takenTalents")],
  "trembling-hands": [door(INF, "inflictHere", "vcStampFear("), door(FX, "vcStampFear", "TREMBLING_HANDS.momentumRank"), door(BAR, "reactionBarReason", "vcBarred("), door(ACT, "momentumPayer", "vcBarred(")],
  "marked-by-dread": [door(FX, "judgeVcTalentUse", "MARKED_BY_DREAD"), door(FX, "talentFailed", "MARKED_BY_DREAD.flag"), door(WF, "rollTest", "markedRefuses("),
    // *will not willingly come within 60 feet of you* and *ends if you or an ally harms it* (agent VC-B2, O-913).
    door(COMBAT, "onPreMoveToken", "markedKeepAwayFor("), door(COMBAT, "markedKeepAwayFor", "markedKeepsAway("),
    door(ACT, "applyDamage", "markedHarmed("), door(FX, "markedHarmed", "markedEndsOnHarm(")],
  "rout": [door(FX, "judgeVcTalentUse", "routFeet("), door(FX, "talentFailed", "ROUT.flag"), door(FX, "vcTalentsTurnStart", "fleeFrom(")],
  "terror-incarnate": [door(FX, "judgeVcTalentUse", "TERROR_INCARNATE.banes"), door(FX, "talentFailed", "fearBefore"), door(FX, "judgeVcTalentUse", "seesToken(row.token, own)")],
  "inner-voice": [door(FX, "judgeVcTalentUse", "INNER_VOICE.feet"), door(FX, "landVcTalentUse", "InnerVoice")],
  "turned-blade": [door(FX, "vcTalentsAfterResist", "turnedBlade("), door(FX, "turnedBlade", "layNextAttack(")],
  "voices-feed": [door(FX, "vcTalentsAfterResist", "voicesFeedGain(")],
  "a-friends-voice": [door(FX, "judgeVcTalentUse", "A_FRIENDS_VOICE"), door(FX, "talentFailed", "A_FRIENDS_VOICE.minuteRank")],
  "lost-thread": [door(FX, "vcTalentsAfterResist", "LOST_THREAD"), door(FX, "vcTalentPress", "HALF_ONLY_FLAG")],
  "seed-of-madness": [door(FX, "judgeVcTalentUse", "SEED_OF_MADNESS"), door(FX, "talentFailed", "SEED_OF_MADNESS.flag")],
  "grudge": [door(WF, "rollTest", "vcTalentsOnHit("), door(FX, "vcTalentsOnHit", "GRUDGE"), door(FX, "promptFailed", "GRUDGE.flag")],
  "hear-everything": [door(VCF, "judgeVoidcallerUse", "hearEverythingFor("), door(FX, "hearEverythingFor", "hearEverything(")],
  "lost-to-the-voices": [door(FX, "judgeVcTalentUse", "LOST_TO_THE_VOICES")],
  "chorus": [door(VCF, "judgeVoidcallerUse", "chorusFree("), door(CT, "freeActionFor", "minRank")],
  "spill-over": [door(VCF, "brimmingAfterGain", "spillOverOffer("), door(FX, "vcTalentPress", "SPILL_OVER.murmur"), door(FX, "promptFailed", "spillDamage(")],
  "bedlam": [door(FX, "judgeVcTalentUse", "BEDLAM"), door(FX, "talentFailed", "bedlamLands("), door(FX, "promptFailed", "bedlamLands("), door(FX, "bedlamLands", "barOnFear(")],
  "eyes-in-the-walls": [door(FX, "vcTalentsTurnStart", "eyesInTheWalls("), door(FX, "eyesInTheWalls", "EYES_IN_THE_WALLS.perRank")],
  "grasping-dark": [door(FX, "judgeVcTalentUse", "GRASPING_DARK"), door(FX, "talentFailed", "graspPull(")],
  "mouth-below": [door(FX, "judgeVcTalentUse", "mouthBelowChoices("), door(FX, "landVcTalentUse", "endOn("), door(FX, "vcTalentsQueryHandler", "MOUTH_BELOW.never")],
  "held-below": [door(FX, "judgeVcTalentUse", "heldBelowDamage("), door(FX, "talentFailed", "HELD_BELOW.name")],
  // A placed Region since agent VC-B2 (O-912): the bite rides the area tick, the ground the GM's `difficultFor`.
  "mouths-in-the-ground": [door(FX, "judgeVcTalentUse", "seesPoint("), door(FX, "landVcTalentUse", "placeMouths("), door(FX, "placeMouths", "mouthsTick("),
    door(FX, "placeMouths", "mouthsGround("), door(FX, "placeMouths", "dropMouths(")],
  "old-gods-tricks": [door(FX, "judgeVcTalentUse", "OLD_GODS_TRICKS.mark")],
  "deep-pull": [door(FX, "judgeVcTalentUse", "DEEP_PULL.perRank")],
  "eye-of-cthun": [door(FX, "judgeVcTalentUse", "eyesAfterOpening("), door(FX, "landVcTalentUse", "EYE_OF_CTHUN.flag")],
  "swallow-the-spell": [door(SBF, "recordCastFromCard", "swallowOffers("), door(FX, "vcTalentPress", "swallowDC("), door(SBF, "spellStoppedAt", "swallowedFor(")],
  "form-of-nzoth": [door(FX, "judgeVcTalentUse", "FORM_OF_NZOTH.flag"), door(FX, "vcTalentsOnHit", "FORM_OF_NZOTH.mark"), door(FX, "promptFailed", "nzothDamage("), door(CHAT, "rollResists", "vcResistLines("), door(FX, "vcResistLines", "FORM_OF_NZOTH.banes"), door(FX, "vcResistLines", "seesToken(mine, vcToken)")],
  "pulled-under": [door(FX, "judgeVcTalentUse", "PULLED_UNDER"), door(FX, "talentFailed", "PULLED_UNDER.flag"), door(COMBAT, "_onEndTurn", "vcTalentsTurnEnd("), door(FX, "vcTalentsTurnEnd", "pulledUnderDamage(")],
  "the-sleeper-stirs": [door(FX, "judgeVcTalentUse", "sleeperDamage("), door(FX, "talentFailed", "THE_SLEEPER_STIRS.pull"), door(FX, "landVcTalentUse", "seesPoint(r.token, centre)"), door(FX, "promptFailed", "THE_SLEEPER_STIRS.name"),
    door(FX, "judgeVcTalentUse", "seesPoint(own, c)"),
    // The router hands the Use's creatures on (the live run, VC-B-2: without them the area had no centre and asked nobody).
    door(VCF, "landVoidcallerUse", "landVcTalentUse({ actor, item, plan, list })")]
});
