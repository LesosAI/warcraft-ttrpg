/**
 * **THE SOULWARDEN'S FEATURES, AS LAW** (02 §7, the Soulwarden; the three-classes plan, agent SW-A). Pure: no
 * Foundry imports (CLAUDE.md §3). Every number is the page's, held to the class pack's own text by
 * `soulwarden-features.test.mjs`; the doors are `effects/soulwarden-features.mjs`.
 *
 * - **Worthy Foe** (level 1): *Once a turn, using no action, name a creature you can see as your **Worthy Foe**.
 *   You hold one at a time ... It stays your Worthy Foe until it drops to 0 Health, you name another, or the
 *   encounter ends.* A flag on the Soulwarden (`WORTHY_FOE_FLAG`), `marks.mjs#markOf`'s shape, matched through
 *   `marks.mjs#markNames`. *Once a turn* is once in each turn of the fight, whoever's turn it is (MY READING:
 *   the page says *a turn*, never *your turn*); out of a fight there is no turn to count.
 * - **Valor** (G's `valor.mjs`): a hit or a won Opposed Test against the Worthy Foe, through `valorOnAttack`.
 * - **Stay the Fall** (level 1): a Reaction, 3 Valor, two ways (`STAY_MODES`), judged by `stayTheFallRefusal`.
 * - **Take the Blow** (level 3): a move row for D-777's door (`takeTheBlowRow`).
 * - **Eyir's Wings**, **Stormfall**, **Judgment of Valor**, **Measure of the Worthy**, **Thunderfall**,
 *   **Eyir's Chosen** and **The Halls Can Wait**: their prices, reaches and refusals below.
 */

import { cleanMark, markNames } from "./marks.mjs";
import { peopleUndead } from "./peoples.mjs";
import { VALOR, valorFromTrigger } from "./valor.mjs";

const int = v => Math.trunc(Number(v)) || 0;

/** The class's display name, as `class-features.mjs` keys its rows. */
export const SOULWARDEN_NAME = "Soulwarden";

/** The features by their page names. */
export const SW_FEATURES = Object.freeze({
  worthyFoe: "Worthy Foe",
  stayTheFall: "Stay the Fall",
  takeTheBlow: "Take the Blow",
  eyirsWings: "Eyir's Wings",
  stormfall: "Stormfall",
  extraAttack: "Extra Attack",
  judgment: "Judgment of Valor",
  measure: "Measure of the Worthy",
  thunderfall: "Thunderfall",
  chosen: "Eyir's Chosen",
  halls: "The Halls Can Wait"
});

/** The actor flag the Worthy Foe stands under, on the Soulwarden. */
export const WORTHY_FOE_FLAG = "worthyFoe";

/** The round's-record mark *once a turn* spends (`class-answers.mjs#turnMark`). */
export const WORTHY_FOE_TURN_MARK = "worthy-foe";

/** *spend 3 Valor* ... *within 30 feet* ... *moves up to 30 feet*; 60 feet with **The Halls Can Wait**. */
export const STAY_THE_FALL = Object.freeze({ cost: 3, feet: 30, hallsFeet: 60, borneFeet: 30, action: "reaction" });

/** The two ways **Stay the Fall** answers a fall. */
export const STAY_MODES = Object.freeze(["fightOn", "borneClear"]);

/** The actor flag on the Soulwarden naming each creature claimed since its last Long Rest. */
export const CLAIMED_SINCE_FLAG = "swClaimedSince";

/** *when your **Worthy Foe** hits an ally within 5 feet of you*. The move kind D-777's door knows it by. */
export const TAKE_THE_BLOW = Object.freeze({ feet: 5, kind: "takeTheBlow", action: "reaction" });

/** *up to 60 feet through the air* ... *spend 1 Valor* ... *The first time each fight ... costs no Valor*. */
export const EYIRS_WINGS = Object.freeze({ feet: 60, cost: 1, freePerFight: 1, freePerShortRest: 1 });

/** The actor flag the flight's bookkeeping stands under: the fight's free flights used, the rest's, the last flight. */
export const WINGS_FLAG = "swWings";

/** *flown at least 10 feet* ... *extra Nature damage equal to your tier*. */
export const STORMFALL = Object.freeze({ minFeet: 10, type: "nature", mark: "stormfall" });

/** *spend 2 Valor* ... *extra Holy damage equal to your Wisdom modifier, at least 1*. */
export const JUDGMENT_OF_VALOR = Object.freeze({ identifier: "judgment-of-valor", cost: 2, type: "holy", min: 1 });

/** *ignore 1 Armor Point and 1 Ward*. */
export const MEASURE_OF_THE_WORTHY = Object.freeze({ pierce: 1, ward: 1 });

/** *Once a turn ... spend 4 Valor. Each enemy within 10 feet ... Nature damage equal to your tier ... Body ... Prone*. */
export const THUNDERFALL = Object.freeze({ cost: 4, feet: 10, type: "nature", resist: "body", condition: "prone", mark: "thunderfall" });

/** *spend all your Valor, at least 1 ... 1 round for each Valor ... flying Speed of 120 feet ... add 2 to your Damage Rating*. */
export const EYIRS_CHOSEN = Object.freeze({ min: 1, roundsPerValor: 1, flyingSpeed: 120, damageRating: 2, action: "half" });

/** The effect flag Eyir's Chosen's carrier stands under, on the Soulwarden. */
export const CHOSEN_FLAG = "swChosen";

/** *Once in your lifetime ... within 60 feet ... at 1 Health*. The actor flag that records it spent, never reset. */
export const HALLS_CAN_WAIT = Object.freeze({ feet: 60, health: 1, flag: "swHallsUsed" });

/** Why a Soulwarden's door refuses, as `lang/en.json` keys. */
export const SW_REFUSALS = Object.freeze({
  one: "AZEROTH.Soulwarden.Refuse.OneTarget",
  self: "AZEROTH.Soulwarden.Refuse.Self",
  turnSpent: "AZEROTH.Soulwarden.Refuse.TurnSpent",
  down: "AZEROTH.Soulwarden.Refuse.Down",
  undead: "AZEROTH.Soulwarden.Refuse.Undead",
  notZero: "AZEROTH.Soulwarden.Refuse.NotZero",
  tooFar: "AZEROTH.Soulwarden.Refuse.TooFar",
  short: "AZEROTH.Soulwarden.Refuse.Short",
  noReaction: "AZEROTH.Soulwarden.Refuse.NoReaction",
  claimedBefore: "AZEROTH.Soulwarden.Refuse.ClaimedBefore",
  holdsClaimed: "AZEROTH.Soulwarden.Refuse.HoldsClaimed",
  notFriendly: "AZEROTH.Soulwarden.Refuse.NotFriendly",
  prone: "AZEROTH.Soulwarden.Refuse.Prone",
  noToken: "AZEROTH.Soulwarden.Refuse.NoToken",
  flightTooFar: "AZEROTH.Soulwarden.Refuse.FlightTooFar",
  wall: "AZEROTH.Soulwarden.Refuse.Wall",
  noValor: "AZEROTH.Soulwarden.Refuse.NoValor",
  chosenStands: "AZEROTH.Soulwarden.Refuse.ChosenStands",
  hallsSpent: "AZEROTH.Soulwarden.Refuse.HallsSpent",
  notLanded: "AZEROTH.Soulwarden.Refuse.NotLanded",
  noPoint: "AZEROTH.Soulwarden.Refuse.NoPoint"
});

/* ------------------------------------------------------------------ */
/*  Worthy Foe                                                          */
/* ------------------------------------------------------------------ */

/**
 * **WHETHER A WORTHY FOE MAY BE NAMED NOW**: one creature, never the Soulwarden, and in a fight once in each turn
 * (the round's record holds the turn's mark). A lang key, or null.
 *
 * @param {{named?: number, self?: boolean, inFight?: boolean, turnMarkFree?: boolean}} o
 * @returns {string|null}
 */
export function worthyFoeRefusal({ named = 0, self = false, inFight = false, turnMarkFree = true } = {}) {
  if (int(named) !== 1) return SW_REFUSALS.one;
  if (self) return SW_REFUSALS.self;
  if (inFight && turnMarkFree !== true) return SW_REFUSALS.turnSpent;
  return null;
}

/** The Worthy Foe a flag records, cleaned, or null. */
export function worthyFoeOf(flag) {
  return cleanMark(flag);
}

/** Whether a target snapshot (`{tokenId, actorId}`) is the Worthy Foe a flag records. */
export function isWorthyFoe(flag, target) {
  const mark = worthyFoeOf(flag);
  return Boolean(mark) && markNames(mark, target);
}

/**
 * **WHETHER A DEATH-WATCH EVENT ENDS THE WORTHY FOE** (*until it drops to 0 Health*): the creature named fell to 0
 * or died, read by token where the mark has one and the event names the creature's tokens, else by actor.
 *
 * @param {object|null} flag
 * @param {{tokenIds?: string[], actorId?: string|null, after?: number|null, died?: boolean}} event
 */
export function foeDropped(flag, { tokenIds = [], actorId = null, after = null, died = false } = {}) {
  const mark = worthyFoeOf(flag);
  if (!mark) return false;
  if (!(died === true || (typeof after === "number" && after <= 0))) return false;
  if (mark.tokenId) return (tokenIds ?? []).includes(mark.tokenId);
  return Boolean(mark.actorId) && mark.actorId === actorId;
}

/* ------------------------------------------------------------------ */
/*  Valor on an attack                                                  */
/* ------------------------------------------------------------------ */

/**
 * **THE VALOR AN ATTACK TEST GIVES** (*1 for a hit with an Attack Test against it and 1 for winning an Opposed Test
 * against it, with 1 more for either at SL 2 or higher. A hit on any other creature gives you no Valor*), read as
 * 05 §11's own trigger is: a successful Attack Test in a started fight that builds Momentum (`gainsMomentum`: never
 * Extra Attack's second roll, never a blow a feature says builds none), never a Parry, never the off hand. An
 * attack row with no damage is the maneuver's Opposed Test (`foeOpposed`). **Eyir's Chosen**: *you gain no Valor*.
 *
 * @param {{inFight?: boolean, attack?: boolean, parry?: boolean, success?: boolean, gainsMomentum?: boolean,
 *   offHand?: boolean, damage?: boolean, againstFoe?: boolean, chosen?: boolean, sl?: number}} o
 * @returns {{trigger: "foeHit"|"foeOpposed", amount: number}|null}
 */
export function valorOnAttack({
  inFight = false, attack = false, parry = false, success = false, gainsMomentum = true,
  offHand = false, damage = true, againstFoe = false, chosen = false, sl = 0
} = {}) {
  if (!inFight || !attack || parry || !success || !gainsMomentum || offHand || !againstFoe || chosen) return null;
  const trigger = damage ? "foeHit" : "foeOpposed";
  const amount = valorFromTrigger({ trigger, sl });
  return amount > 0 ? { trigger, amount } : null;
}

/** Whether a gain of Valor from a trigger is withheld (**Eyir's Chosen**: *you gain no Valor*). */
export function valorWithheld({ chosen = false } = {}) {
  return chosen === true;
}

/**
 * **ONE FALL, ONE GAIN** (*2 when an ally within 30 feet of you drops to 0 Health*): the stamp a fall is given
 * Valor under, so the death watch and **Stay the Fall**'s own ask give it once between them. In a started fight
 * the fight, round and turn; out of one the world's second. MY READING: a creature that falls twice in one turn
 * gives it once.
 *
 * @param {{fallenUuid: string, combatId?: string|null, round?: number|null, turn?: number|null, time?: number}} o
 * @returns {string}
 */
export function fallStamp({ fallenUuid = "", combatId = null, round = null, turn = null, time = 0 } = {}) {
  const at = combatId ? `${combatId}.${int(round)}.${int(turn)}` : `t${int(time)}`;
  return `${fallenUuid}@${at}`;
}

/**
 * **WHICH SOULWARDEN ON THE SCENE MAY ANSWER ANOTHER CREATURE'S FALL** (FIX-2, the R2 review's m7): one at 0 Health or
 * whose token is hidden from the players is not standing there to answer, so it neither gains a fall's Valor nor is
 * asked for **Stay the Fall** or **The Halls Can Wait**. The creature's own row always stands (each door says no to
 * itself in words).
 *
 * @param {{self?: boolean, health?: number|null, hidden?: boolean}} o
 * @returns {boolean}
 */
export function nearRowStands({ self = false, health = null, hidden = false } = {}) {
  if (self === true) return true;
  return int(health) > 0 && hidden !== true;
}

/** The creatures whose drop to 0 Health gives a near Soulwarden its 2 Valor: *an ally*, a character or not (FIX-2). */
export const ALLY_DOWN_TYPES = Object.freeze(["character", "npc"]);

/**
 * **WHETHER A FALL GIVES THIS SOULWARDEN ITS 2 VALOR** (*2 when an ally within 30 feet of you drops to 0 Health*; FIX-2,
 * the R1 review's minor): an ally of either kind of actor, never the Soulwarden itself, within the reach (30 feet, more
 * with Wide Claim). MY READING (O-874): a creature the GM runs on the Soulwarden's side is an ally, as the page says
 * *ally* and never *character*; **Stay the Fall** stays a character's, because Claimed and Borne clear's stabilizing
 * are read off 06's Death Steps, which a creature never takes.
 *
 * @param {{type?: string|null, self?: boolean, friendly?: boolean, distance?: number|null, reach?: number}} o
 * @returns {boolean}
 */
export function allyFallGivesValor({ type = null, self = false, friendly = false, distance = null, reach = 30 } = {}) {
  if (!ALLY_DOWN_TYPES.includes(type) || self === true || friendly !== true) return false;
  return typeof distance === "number" && distance <= int(reach);
}

/**
 * **BORNE CLEAR'S SPACE, JUDGED BEFORE ANYTHING IS PAID** (FIX-2, the R2 review's m4: *it moves up to 30 feet through
 * the air to a space you can see*): no space picked (put away, or the answer's time ran out), a flight past the reach,
 * or a wall across the line refuses Borne clear in words, with the Reaction and the Valor still held. A lang key, or null.
 *
 * @param {{point?: boolean, feet?: number|null, reach?: number, wall?: boolean}} o
 * @returns {string|null}
 */
export function borneClearRefusal({ point = false, feet = null, reach = STAY_THE_FALL.borneFeet, wall = false } = {}) {
  if (point !== true) return SW_REFUSALS.noPoint;
  if (typeof feet !== "number" || feet > int(reach)) return SW_REFUSALS.flightTooFar;
  if (wall) return SW_REFUSALS.wall;
  return null;
}

/* ------------------------------------------------------------------ */
/*  Stay the Fall                                                       */
/* ------------------------------------------------------------------ */

/** The reach of **Stay the Fall**: 30 feet, 60 with **The Halls Can Wait** (*Stay the Fall reaches 60 feet*). */
export function stayReach({ halls = false } = {}) {
  return halls === true ? STAY_THE_FALL.hallsFeet : STAY_THE_FALL.feet;
}

/** The price of **Stay the Fall**: 3 Valor, none while **Eyir's Chosen** stands. */
export function stayCost({ chosen = false } = {}) {
  return chosen === true ? 0 : STAY_THE_FALL.cost;
}

/** Whether a people is one the mark has never held on (the Forsaken and the San'layn: `peoples.mjs#peopleUndead`). */
export function markNeverHolds({ people = null, undead = false } = {}) {
  return undead === true || peopleUndead(people);
}

/**
 * **WHETHER STAY THE FALL MAY ANSWER THIS FALL** (*As a Reaction, when an ally you can see within 30 feet of you
 * drops to 0 Health, spend 3 Valor ... You may claim a creature once per Long Rest, either way. You hold one
 * Claimed creature at a time, and you cannot use **Stay the Fall** on yourself*), in the order a refusal is said.
 * The Valor counted is what the fall has already given (*You gain the 2 Valor ... before you choose*). *Claimed is
 * not a hold at 1 Health*: a creature held at 1 never reaches the door (`after` above 0).
 *
 * @param {{self?: boolean, holderUp?: boolean, friendly?: boolean, after?: number, undead?: boolean, people?: string|null,
 *   distance?: number|null, reach?: number, valor?: number, cost?: number, reactionLeft?: boolean,
 *   claimedSince?: string[], targetKey?: string|null, holdsClaimed?: boolean, mode?: string}} o
 * @returns {string|null}
 */
export function stayTheFallRefusal({
  self = false, holderUp = true, friendly = true, after = 0, undead = false, people = null, distance = null,
  reach = STAY_THE_FALL.feet, valor = 0, cost = STAY_THE_FALL.cost, reactionLeft = true,
  claimedSince = [], targetKey = null, holdsClaimed = false, mode = "fightOn"
} = {}) {
  if (self) return SW_REFUSALS.self;
  if (!holderUp) return SW_REFUSALS.down;
  if (!friendly) return SW_REFUSALS.notFriendly;
  if (int(after) > 0) return SW_REFUSALS.notZero;
  if (markNeverHolds({ people, undead })) return SW_REFUSALS.undead;
  if (typeof distance !== "number" || distance > int(reach)) return SW_REFUSALS.tooFar;
  if (targetKey && (claimedSince ?? []).includes(targetKey)) return SW_REFUSALS.claimedBefore;
  // *You hold one Claimed creature at a time*: only Fight on makes a Claimed creature.
  if (mode === "fightOn" && holdsClaimed) return SW_REFUSALS.holdsClaimed;
  if (int(valor) < int(cost)) return SW_REFUSALS.short;
  if (!reactionLeft) return SW_REFUSALS.noReaction;
  return null;
}

/* ------------------------------------------------------------------ */
/*  Take the Blow                                                       */
/* ------------------------------------------------------------------ */

/**
 * **TAKE THE BLOW'S MOVE ROW** for D-777's door (`effects/blow-doors.mjs#movesOf`): offered only where the
 * striker is the holder's Worthy Foe (*when your **Worthy Foe** hits an ally within 5 feet of you*), a Reaction and
 * no price; the blow is met by the holder's own Armor Points and Ward (*Your own Armor Points or Ward apply to its
 * damage*), as the Raised Gauntlet's re-resolution meets it.
 *
 * @param {{held?: boolean, foe?: object|null, by?: {tokenId?: string|null, actorId?: string|null}|null, feet?: number}} o
 * @returns {object|null}
 */
export function takeTheBlowRow({ held = false, foe = null, by = null, feet = TAKE_THE_BLOW.feet } = {}) {
  if (!held || !by || !isWorthyFoe(foe, by)) return null;
  return { kind: TAKE_THE_BLOW.kind, name: SW_FEATURES.takeTheBlow, feet: int(feet) || TAKE_THE_BLOW.feet, cost: null, regross: true };
}

/* ------------------------------------------------------------------ */
/*  Eyir's Wings and flight                                             */
/* ------------------------------------------------------------------ */

/**
 * **WHAT A FLIGHT COSTS** (*The first time each fight you use **Eyir's Wings**, it costs no Valor. Out of a fight,
 * you may use it once per Short Rest at no cost*): `free` names which free use it takes, else it costs 1 Valor.
 * `freePerFight` is the seam for a talent's *one more time each fight per rank*; **Eyir's Chosen** pays nothing.
 *
 * @param {{inFight?: boolean, fightFreeUsed?: number, freePerFight?: number, restFreeUsed?: number, chosen?: boolean, noCost?: boolean}} o
 * @returns {{cost: number, free: "fight"|"rest"|"chosen"|null}}
 */
export function wingsPrice({ inFight = false, fightFreeUsed = 0, freePerFight = EYIRS_WINGS.freePerFight, restFreeUsed = 0, chosen = false, noCost = false } = {}) {
  if (chosen === true || noCost === true) return { cost: 0, free: "chosen" };
  if (inFight && int(fightFreeUsed) < Math.max(0, int(freePerFight))) return { cost: 0, free: "fight" };
  if (!inFight && int(restFreeUsed) < EYIRS_WINGS.freePerShortRest) return { cost: 0, free: "rest" };
  return { cost: EYIRS_WINGS.cost, free: null };
}

/**
 * **WHETHER A FLIGHT MAY BE TAKEN**: a token on the board, not Prone (a talent's seam lifts it), the Valor its price
 * names, the distance inside the reach and no wall across the line. A lang key, or null.
 *
 * @param {{token?: boolean, prone?: boolean, whileProne?: boolean, valor?: number, cost?: number, feet?: number|null, reach?: number, wall?: boolean}} o
 */
export function wingsRefusal({ token = true, prone = false, whileProne = false, valor = 0, cost = 0, feet = null, reach = EYIRS_WINGS.feet, wall = false } = {}) {
  if (!token) return SW_REFUSALS.noToken;
  if (prone && !whileProne) return SW_REFUSALS.prone;
  if (int(valor) < int(cost)) return SW_REFUSALS.short;
  if (typeof feet === "number" && feet > int(reach)) return SW_REFUSALS.flightTooFar;
  if (wall) return SW_REFUSALS.wall;
  return null;
}

/**
 * **STORMFALL'S DAMAGE, OWED** (*When you have flown at least 10 feet with **Eyir's Wings** this turn, the first
 * weapon attack you make before the end of the turn deals extra Nature damage equal to your tier if it hits*): the
 * extra, or 0. `flight` is the turn's flight record; `spent` whether this turn's first weapon attack was made.
 *
 * @param {{flight?: {feet?: number, turnKey?: string}|null, turnKey?: string|null, spent?: boolean, weaponAttack?: boolean, hit?: boolean, tier?: number, more?: number}} o
 */
export function stormfallDamage({ flight = null, turnKey = null, spent = false, weaponAttack = true, hit = true, tier = 1, more = 0 } = {}) {
  if (!flight || !turnKey || flight.turnKey !== turnKey || spent || !weaponAttack || !hit) return 0;
  if (!(Number(flight.feet) >= STORMFALL.minFeet)) return 0;
  return Math.max(0, int(tier)) + Math.max(0, int(more));
}

/** Whether this turn's first weapon attack is still to come after a flight (the mark that spends Stormfall). */
export function stormfallDue({ flight = null, turnKey = null, spent = false } = {}) {
  return Boolean(flight && turnKey && flight.turnKey === turnKey && !spent && Number(flight.feet) >= STORMFALL.minFeet);
}

/** The turn's key a flight is recorded under: the fight's id, round and turn, or the world's second out of one. */
export function flightTurnKey({ combatId = null, round = null, turn = null, time = 0 } = {}) {
  return combatId ? `${combatId}.${int(round)}.${int(turn)}` : `t${int(time)}`;
}

/* ------------------------------------------------------------------ */
/*  Judgment of Valor and Measure of the Worthy                         */
/* ------------------------------------------------------------------ */

/** *extra Holy damage equal to your Wisdom modifier, at least 1*. */
export function judgmentDamage(wisMod = 0) {
  return Math.max(JUDGMENT_OF_VALOR.min, int(wisMod));
}

/**
 * **THE SOULWARDEN'S RIDER ROWS** (D-770's shape, read by `riders.mjs#ridersFor` beside the talents', as the Demon
 * Hunter's are): **Judgment of Valor**, *As part of a weapon attack against your **Worthy Foe**, spend 2 Valor*,
 * drawn only where the feature is held, the blow is a weapon attack and the target is the Worthy Foe. What it does
 * on a hit is the door's (`effects/soulwarden-features.mjs#soulwardenOnHit`, keyed `judgment` on `onHit`).
 *
 * @param {string[]} featureNames
 * @param {{unarmed?: boolean, againstFoe?: boolean}} [o]
 * @returns {{talents: Array<object>, rowOf: (className: string, identifier: string) => object|null}}
 */
export function soulwardenRiders(featureNames = [], { unarmed = false, againstFoe = false } = {}) {
  const held = (featureNames ?? []).includes(SW_FEATURES.judgment) && unarmed !== true && againstFoe === true;
  const rider = Object.freeze({ cost: Object.freeze({ pool: VALOR, amount: JUDGMENT_OF_VALOR.cost }), onHit: Object.freeze({ judgment: true }) });
  const talents = held ? [{ className: SOULWARDEN_NAME, identifier: JUDGMENT_OF_VALOR.identifier, name: SW_FEATURES.judgment, taken: 1 }] : [];
  return { talents, rowOf: (className, identifier) => (identifier === JUDGMENT_OF_VALOR.identifier ? { rider } : null) };
}

/**
 * **MEASURE OF THE WORTHY** (*Your weapon attacks against your **Worthy Foe** ignore 1 Armor Point and 1 Ward*):
 * the row for one target, or null.
 */
export function measureFor({ held = false, weaponAttack = true, againstFoe = false } = {}) {
  if (!held || !weaponAttack || !againstFoe) return null;
  return { pierce: MEASURE_OF_THE_WORTHY.pierce, ward: MEASURE_OF_THE_WORTHY.ward };
}

/** A Ward map less what Measure of the Worthy ignores, never below 0, every school. */
export function wardLessMeasure(wardBySchool = {}, measure = null) {
  if (!measure) return wardBySchool ?? {};
  const less = int(measure.ward);
  return Object.fromEntries(Object.entries(wardBySchool ?? {}).map(([k, v]) => [k, Math.max(0, int(v) - less)]));
}

/* ------------------------------------------------------------------ */
/*  Thunderfall, Eyir's Chosen, The Halls Can Wait                      */
/* ------------------------------------------------------------------ */

// Thunderfall's *Nature damage equal to your tier* is the class feature row's own `damage: {amount: "tier"}`, read
// by `useFeature` as every feature's damage is; `soulwarden-features.test.mjs` holds the row to the page.

/**
 * **WHETHER THUNDERFALL MAY BE SPENT ON THIS LANDING** (*Once a turn, when you land with **Eyir's Wings**, you may
 * spend 4 Valor*). A lang key, or null.
 */
export function thunderfallRefusal({ landed = false, turnMarkFree = true, valor = 0 } = {}) {
  if (!landed) return SW_REFUSALS.notLanded;
  if (turnMarkFree !== true) return SW_REFUSALS.turnSpent;
  if (int(valor) < THUNDERFALL.cost) return SW_REFUSALS.short;
  return null;
}

/** **EYIR'S CHOSEN**, judged: *spend all your Valor, at least 1*, and never while it already stands. */
export function chosenRefusal({ valor = 0, stands = false } = {}) {
  if (stands) return SW_REFUSALS.chosenStands;
  if (int(valor) < EYIRS_CHOSEN.min) return SW_REFUSALS.noValor;
  return null;
}

/** *For 1 round for each Valor you spent*. */
export function chosenRounds(valor = 0) {
  return Math.max(0, int(valor)) * EYIRS_CHOSEN.roundsPerValor;
}

/**
 * **WHETHER THE HALLS CAN WAIT ANSWERS A THIRD DEATH STEP** (*Once in your lifetime, when an ally you can see within
 * 60 feet of you takes its third Death Step, it does not die*). The page says *an ally*, so never the Soulwarden
 * itself (MY READING). A lang key, or null.
 */
export function hallsRefusal({ used = false, self = false, holderUp = true, friendly = true, distance = null } = {}) {
  if (used) return SW_REFUSALS.hallsSpent;
  if (self) return SW_REFUSALS.self;
  if (!holderUp) return SW_REFUSALS.down;
  if (!friendly) return SW_REFUSALS.notFriendly;
  if (typeof distance !== "number" || distance > HALLS_CAN_WAIT.feet) return SW_REFUSALS.tooFar;
  return null;
}

/** What **The Halls Can Wait** writes on the ally: *1 Health with every Death Step cleared, conscious and Prone*. */
export function hallsLanding() {
  return { health: HALLS_CAN_WAIT.health, deathSteps: 0, prone: true };
}

/**
 * **THE HALLS CAN WAIT, SETTLED AFTER THE ANSWER** (FIX-2, the R2 review's m5): the Soulwarden's yes claims its lifetime
 * (the flag is the one claim every client sees, so two allies' third steps at once cannot both be saved by one
 * lifetime), and the claim is given back where nothing was saved - the ally no longer due its third step when the
 * answer came (healed, a Tether, an offer), or the landing write failing. `land` the landing, `giveBack` the lifetime.
 *
 * @param {{saidYes?: boolean, due?: boolean, landed?: boolean|null}} o  `landed` null before the landing is tried
 * @returns {{land: boolean, giveBack: boolean, saved: boolean}}
 */
export function hallsSettle({ saidYes = false, due = true, landed = null } = {}) {
  if (saidYes !== true) return { land: false, giveBack: false, saved: false };
  if (due !== true) return { land: false, giveBack: true, saved: false };
  if (landed === null) return { land: true, giveBack: false, saved: false };
  return landed === true ? { land: false, giveBack: false, saved: true } : { land: false, giveBack: true, saved: false };
}

/**
 * **EYIR'S WINGS, SETTLED AFTER THE FLIGHT** (FIX-2, the R2 review's m6): the price is paid before the token moves (judge,
 * budget, pay), and a flight that did not arrive gives it back - the Valor through the pool door's `refund`, the
 * Half-Action the Move was, and no free use counted - while one that arrived counts its free use.
 *
 * @param {{flown?: boolean, cost?: number, free?: string|null}} o
 * @returns {{refund: number, countFree: string|null, halfBack: boolean}}
 */
export function wingsSettle({ flown = false, cost = 0, free = null } = {}) {
  if (flown === true) return { refund: 0, countFree: free ?? null, halfBack: false };
  return { refund: Math.max(0, int(cost)), countFree: null, halfBack: true };
}

/* ------------------------------------------------------------------ */
/*  The Combat tab's panel                                              */
/* ------------------------------------------------------------------ */

/**
 * **THE SOULWARDEN PANEL, AS DATA** (the Combat tab; D11's colour rules: a refusal in words beside the grey). A
 * Soulwarden's rows - the Worthy Foe named and its Name a foe control, Eyir's Wings with what the next flight costs
 * and its Fly control, Stay the Fall ready or the Valor it needs - and, on ANY character Claimed now, the Claimed chip
 * naming the holder. Null where neither applies. Every string is a lang key with its params; the sheet formats.
 *
 * @param {{soulwarden?: boolean, foe?: string|null, foeId?: string|null, wingsId?: string|null, stayHeld?: boolean,
 *   valor?: number, inFight?: boolean, fightFreeUsed?: number, restFreeUsed?: number, chosen?: boolean,
 *   claimedBy?: string|null}} o
 */
export function soulwardenPanel({
  soulwarden = false, foe = null, foeId = null, wingsId = null, stayHeld = false, valor = 0, valorMax = null,
  inFight = false, fightFreeUsed = 0, restFreeUsed = 0, chosen = false, claimedBy = null, halls = false, claimedAllies = []
} = {}) {
  const claimed = typeof claimedBy === "string" && claimedBy ? { key: "AZEROTH.Soulwarden.Claimed.Chip", by: claimedBy } : null;
  if (soulwarden !== true && !claimed) return null;
  const rows = [];
  // D11 §2: *Reads n / cap ... with Kept between fights. A Short Rest, a Long Rest or a Critical Injury empties it.*
  if (soulwarden === true && typeof valorMax === "number") {
    rows.push({
      key: "valor", itemId: null, label: VALOR, labelKey: "AZEROTH.Soulwarden.Valor.Label", button: null, available: true, why: null,
      value: { key: "AZEROTH.Soulwarden.Valor.Count", params: { n: Math.max(0, int(valor)), max: Math.max(0, int(valorMax)) } },
      // A sentence, not a chip: a chip never wraps (`_sheet.scss`), and the first shot clipped this one.
      note: { key: "AZEROTH.Soulwarden.Valor.Kept" }
    });
  }
  if (soulwarden === true && foeId) {
    rows.push({
      key: "foe", itemId: foeId, label: SW_FEATURES.worthyFoe, labelKey: "AZEROTH.Soulwarden.Foe.Label",
      value: foe ? { text: foe } : { key: "AZEROTH.Soulwarden.Foe.None" },
      button: "AZEROTH.Soulwarden.Foe.Name", available: true, why: null
    });
  }
  if (soulwarden === true && wingsId) {
    const price = wingsPrice({ inFight, fightFreeUsed, restFreeUsed, chosen });
    const short = price.cost > Math.max(0, int(valor));
    rows.push({
      key: "wings", itemId: wingsId, label: SW_FEATURES.eyirsWings,
      value: price.free ? { key: `AZEROTH.Soulwarden.Wings.Free.${price.free}` } : { key: "AZEROTH.Soulwarden.Wings.Paid", params: { n: price.cost } },
      state: inFight ? { key: int(fightFreeUsed) > 0 ? "AZEROTH.Soulwarden.Wings.FirstUsed" : "AZEROTH.Soulwarden.Wings.FirstFree" } : null,
      button: "AZEROTH.Soulwarden.Wings.Fly", available: !short,
      why: short ? { key: "AZEROTH.Soulwarden.Wings.Needs", params: { cost: price.cost, held: Math.max(0, int(valor)) } } : null
    });
  }
  if (soulwarden === true && stayHeld) {
    const cost = stayCost({ chosen });
    const held = Math.max(0, int(valor));
    rows.push({
      key: "stay", itemId: null, label: SW_FEATURES.stayTheFall, button: null, available: held >= cost,
      value: held >= cost ? { key: "AZEROTH.Soulwarden.Stay.Ready", params: { cost, feet: stayReach({ halls }) } } : null,
      why: held >= cost ? null : { key: "AZEROTH.Soulwarden.Stay.Needs", params: { cost, held } }
    });
  }
  // D11 §2: *One row a Claimed ally: its name, 0 Health, the span ..., its Death Steps in numbers, and Critical Injury
  // waiting in words.* Sorted by name, so two renders draw the same order.
  if (soulwarden === true) {
    const allies = (Array.isArray(claimedAllies) ? claimedAllies : []).filter(a => a && typeof a.name === "string")
      .slice().sort((a, b) => a.name.localeCompare(b.name) || String(a.id ?? "").localeCompare(String(b.id ?? "")));
    for (const ally of allies) {
      rows.push({
        key: "claimed", itemId: null, label: ally.name, button: null, available: true, why: null,
        value: { key: "AZEROTH.Soulwarden.Claimed.Row", params: { steps: Math.max(0, int(ally.steps)) } },
        state: int(ally.waiting) > 0 ? { key: "AZEROTH.Soulwarden.Claimed.Waiting" } : null
      });
    }
  }
  return { soulwarden: soulwarden === true, claimed, rows };
}
