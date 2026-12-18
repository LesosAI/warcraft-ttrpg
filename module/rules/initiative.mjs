/**
 * Initiative and the turn budget. Pure functions, no Foundry imports.
 *
 * **INITIATIVE IS NEVER ROLLED** (D-256). It is `10 + Dex modifier + talents`.
 *
 * **A ROUND IS PLAYED IN FOUR TURN GROUPS** (D-2529, replacing D-256's
 * alternating sides; the lead, 2026-12-17: *"Bosses > elites > players > other
 * enemies. Initiative score still applies for order. But a boss always goes
 * first, then elites then players, then other enemies."*): every hostile Boss,
 * then every hostile Elite, then everybody on the friendly side, then every
 * other hostile. The group is DERIVED from the side and the actor's weight class
 * (`groupOf`), never stored. **Initiative orders the combatants inside a group
 * and never decides between two**: a hostile Standard at 25 acts after a
 * friendly at 5. A friendly Elite or Boss is in the Party group (the lead,
 * O-926: *"with players"*).
 *
 * A turn is **two Half-Actions plus one Reaction** (D-012, completed by D-255),
 * and **you may Attack once for each Half-Action you spend on it** (05 §10,
 * D-711) — so a turn holds at most two Attacks and there is no counter here at
 * all. The once-a-round limit is gone, for a character and for a creature
 * alike, which is why 14 §1's Boss and Elite exemption went with it: there is
 * nothing left to be exempt from.
 *
 * **Extra Attack is TWO ROLLS IN ONE ATTACK, never a second Attack** (02 §6:
 * *Two attacks each time you Attack*), which is `rollsPerAttack` below. An
 * **Off-Hand Attack RIDES the main-hand Attack** (06 §1, D-711): it costs no
 * Half-Action in a turn where an Attack has already been made, may be made
 * **once each round** (06 §2), and **Extra Attack does not double it**. A lone
 * off-hand blow — no main-hand Attack this turn — still costs its own
 * Half-Action, because there is nothing for it to ride. Either way it is made
 * **in your own turn** (06 §1: *in a turn in which you Attack*), so a blow
 * bought with the Reaction is nothing to ride and a press outside the turn is
 * refused rather than charged.
 *
 * **EVERY HALF-ACTION IS SPENT ON YOUR OWN TURN** (05: *On your turn you have two
 * Half-Actions and one Reaction*; the lead, 2026-10-23: *"Refuse off-turn
 * Half-Actions"*). Outside its owner's turn only the Reaction is open: a Use, an
 * attack, a cast, a Stand, a gadget priced in Half-Actions, an action or a Full
 * Action is refused in words - unless the Half-Action was given to be taken AT
 * ONCE (`grantAtOnce`: 04's Remote Control, *one of your constructs within 60 feet
 * takes a Half-Action at once*; 05's Ready, whose named action the Reaction takes
 * when the trigger fires). A turn's leftover Half-Actions used to pay for a Use
 * pressed on somebody else's turn, since the budget is reset only when the
 * creature's own turn comes round again.
 *
 * **Every refusal is an i18n key and its params**, never an English sentence
 * (CLAUDE.md §11): the tracker has to say why an action is unavailable, and
 * `AzerothCombatant#spendAction` is what localises it.
 */

import { AZEROTH } from "../config.mjs";
import { ancientDreadAction } from "./ancient-dread.mjs";
// 02 §7's Master of Hours: *Only Master of Hours raises a creature above 6 Half-Actions in a turn* (stage 2b; O-273, D-900).
import { HALF_ACTION_CAP } from "./chronomancer.mjs";

/** Two sides. Neutral acts with the side it is not hostile to; the GM decides. The
 * side decides friend or foe and so the turn group (`groupOf`, D-2529). */
export const SIDES = Object.freeze(["friendly", "hostile"]);

export const HALF_ACTIONS_PER_TURN = AZEROTH.HALF_ACTIONS_PER_TURN;
export const REACTIONS_PER_TURN = AZEROTH.REACTIONS_PER_TURN;

/** *You may make one each round* (06 §2). */
export const OFF_HAND_ATTACKS_PER_ROUND = 1;

/**
 * **TWO ATTACKS A TURN, AND A GRANTED HALF-ACTION NEVER BUYS A THIRD** (05 §10: *You may Attack
 * once for each Half-Action you spend on it*, of a turn's two; the class talent audit's R6, the
 * lead's *"All other propsals are approved"*; D-1864). D-711 counted nothing because two
 * Half-Actions could buy at most two; a Half-Action a feature or talent GRANTS (Rampage, Follow
 * Through, Bloodlust, Slipstream, Master of Hours) took the turn past two and bought a third.
 * `spend` counts the turn's main-hand Attacks on the budget (`attacks`) - an Attack paid with a
 * Half-Action or an action is ONE Attack (Lash of Pain beside a Resolve Half-Action is a legal
 * second Attack; the wave 1 review), one paid with a Full Action takes both - and refuses the one
 * that would pass this. The off hand rides and is not counted; a Reaction's blow, Extra Attack's
 * second roll and a blow somebody already paid for (`budget: "none"`) spend nothing here.
 */
export const ATTACKS_PER_TURN = 2;

/** One additional roll per Attack action; its weapon is explicitly chosen in the popup. */
export const ROLLS_PER_EXTRA_ATTACK = 2;

/** Every refusal `spend` and `restore` can return, as i18n keys. */
export const BUDGET_REFUSALS = Object.freeze({
  noSuchCost: "AZEROTH.Budget.Refuse.NoSuchCost",
  noReaction: "AZEROTH.Budget.Refuse.NoReaction",
  needsHalves: "AZEROTH.Budget.Refuse.NeedsHalves",
  fullTakesReaction: "AZEROTH.Budget.Refuse.FullTakesReaction",
  offHandSpent: "AZEROTH.Budget.Refuse.OffHandSpent",
  offHandNotYourTurn: "AZEROTH.Budget.Refuse.OffHandNotYourTurn",
  // Any Half-Action, action or Full Action outside its owner's turn (the lead:
  // *"Refuse off-turn Half-Actions"*), with the at-once allowance spent.
  notYourTurn: "AZEROTH.Budget.Refuse.NotYourTurn",
  nothingToRestore: "AZEROTH.Budget.Refuse.NothingToRestore",
  // R6 (D-1864): a third Attack in one turn, whatever Half-Actions are left.
  attackLimit: "AZEROTH.Budget.Refuse.AttackLimit"
});

/**
 * **DOES THE SECOND ROLL OF AN EXTRA ATTACK BUILD MOMENTUM?** 06 §1 step 7
 * grants 1 Momentum per attack and carves out only the off hand, so the honest
 * reading is that each roll that lands builds its own: 2 a round for a level-5
 * martial and 4 at SL 2 or better, against 1 and 2 under the other reading.
 * Against the code as it stood the RATE does not move - two Attack actions
 * already built twice - but it cost both Half-Actions and now costs one.
 *
 * **SETTLED: IT DOES NOT** (O-109 closed by the class talent audit's M1; the
 * lead's *"2 - Yes"*, 2026-11-22; D-1860). D-711 let a striker Attack twice a
 * turn, so a level-5 martial standing still made four rolls and built twice
 * D1 §9b's rate; with the second roll of each Attack building none, levels 5
 * to 20 sit on §9b's rate exactly. The second roll still hits, deals damage and
 * lands its Critical Injury: only the pool gain is withheld, through the one
 * reader (`actions.mjs#secondRollOverrides`, `gainsMomentum: false`), which
 * every pool's on-hit gain in `workflows.rollTest` is gated on.
 */
export const EXTRA_ATTACK_ROLLS_BUILD_MOMENTUM = false;

/**
 * How many Attack Tests one Attack action rolls (02 §6).
 *
 * - **Extra Attack is two rolls in one Attack**, not a second Attack action.
 * - It does not double the normal offhand attack. The extra roll may use an
 *   offhand weapon without spending that normal once-per-round attack (lead,
 *   2026-10-29); its weapon choice does not change the number of extra rolls.
 * - A blow struck as a **Reaction** is one attack and no more: 06 §6 gives the
 *   Opportunity Attack as *one attack against them at the moment they leave*,
 *   a Parry is not an attack at all, and 06 §7's Riposte is a Reaction's blow.
 * - An **Opposed Test that deals no damage** is one roll: 06 §7's Disarm takes
 *   a weapon rather than landing a blow, and rolling it twice would ask the
 *   table to resolve one maneuver two ways.
 *
 * The last two are the tool's rulings where 02 and 06 meet; the book says only
 * *two attacks each time you Attack*.
 */
export function rollsPerAttack({ extraAttack = false, isOffHand = false, reaction = false, opposed = false, triggered = false } = {}) {
  // **A TRIGGERED ATTACK IS ONE ROLL** (R6, D-1864): *an attack a talent grants on a trigger is one
  // attack, not doubled by Extra Attack* - Flurry, Beast Frenzy, Return Stroke, Sic 'Em.
  if (isOffHand || reaction || opposed || triggered) return 1;
  return extraAttack ? ROLLS_PER_EXTRA_ATTACK : 1;
}

/**
 * **HOW MANY CLAW ROLLS ONE OFF-HAND ATTACK MAKES** (04's Ravenous; the lead, R44: *"The
 * Ravenous talents should allow more claw attacks and to remove the penalty to do so"*,
 * R45: *"Fold into existing talents"*, offered as *"Blooded Claws rank 3 adds a second
 * claw roll, and Raking Claws rank 2 adds a third"*; the plan's C16; D-1166).
 *
 * Still ONE Off-Hand Attack a round, made on your own turn: the rolls sit inside it the
 * way Extra Attack's two sit inside one Attack. 1, plus 1 at Blooded Claws rank 3, plus 1
 * at Raking Claws rank 2 - **for the Sovereign's Claws alone** (`claws`, read by identity
 * through `rules/unarmed.mjs#isClaws`), never another off-hand weapon: a Warrior's dagger
 * stays at one roll. Raking Claws rank 2 adds its roll whether or not Blooded Claws is at
 * rank 3 (the plan's MY READING).
 *
 * @param {{claws?: boolean, bloodedClawsRank?: number, rakingClawsRank?: number}} [facts]
 * @returns {number}
 */
export function offHandRolls({ claws = false, bloodedClawsRank = 0, rakingClawsRank = 0 } = {}) {
  if (claws !== true) return 1;
  const blooded = Math.trunc(Number(bloodedClawsRank)) || 0;
  const raking = Math.trunc(Number(rakingClawsRank)) || 0;
  return 1 + (blooded >= 3 ? 1 : 0) + (raking >= 2 ? 1 : 0);
}

/** The actor flag that counts Blooded Claws' free claw attacks since the last rest (D-1166). */
export const CLAW_USES_FLAG = "clawUses";

/** Blooded Claws' free claw attacks a Short Rest: your tier (the lead, R52). */
export function clawUsesMax(tier = 1) {
  return Math.max(1, Math.min(4, Math.trunc(Number(tier)) || 1));
}

/**
 * **A CLAW ATTACK IN A TURN WITHOUT AN ATTACK, AT NO HALF-ACTION** (04's Blooded Claws:
 * *You may make your Off-Hand Attack with your claws in a turn in which you do not
 * Attack, and it costs no Half-Action. You can do this a number of times equal to your
 * tier, and you regain the uses when you finish a Short or Long Rest*; the lead, R45 and
 * R52: *"Set a limit to the out of turn attacks to a number of times per short rest equal
 * to tier"*; D-1166).
 *
 * Asked only of a LONE claw blow - no main-hand Attack this turn. A claw attack that rides
 * a main-hand Attack costs nothing already (06 §1) and spends no use (the plan's MY
 * READING of R52). **Red Feast's form spends none** (04's Red Feast: *the claw attacks of
 * Blooded Claws spend no uses*).
 *
 * @param {{claws?: boolean, bloodedClawsRank?: number, redFeastForm?: boolean, tier?: number, spent?: number}} facts
 * @returns {{eligible: boolean, free: boolean, spendsUse: boolean, left: number, max: number}}
 *   `eligible`: Blooded Claws held and the claws in the off hand; `free`: this lone blow
 *   costs no Half-Action; `spendsUse`: it marks one off; `left`/`max`: the uses.
 */
export function freeOffHand({ claws = false, bloodedClawsRank = 0, redFeastForm = false, tier = 1, spent = 0 } = {}) {
  const max = clawUsesMax(tier);
  const left = Math.max(0, max - Math.max(0, Math.trunc(Number(spent)) || 0));
  if (claws !== true || (Math.trunc(Number(bloodedClawsRank)) || 0) < 1) {
    return { eligible: false, free: false, spendsUse: false, left, max };
  }
  if (redFeastForm === true) return { eligible: true, free: true, spendsUse: false, left, max };
  return { eligible: true, free: left > 0, spendsUse: left > 0, left, max };
}

/** Off-Hand Attacks left this round; a budget written before D-704 has one. */
function offHandLeft(budget) {
  const n = budget?.offHandAttacks;
  return n === undefined || n === null ? OFF_HAND_ATTACKS_PER_ROUND : n;
}

/** Initiative: a static number, never a roll (D-256). */
export function initiativeFor({ dexMod = 0, bonus = 0 } = {}) {
  return 10 + dexMod + bonus;
}

/**
 * **THE FOUR TURN GROUPS, IN THE ORDER THEY ACT** (D-2529): `AZEROTH.turnGroups`'
 * keys, frozen. `boss` and `elite` are hostile creatures of that weight class,
 * `players` is the whole friendly side, `others` every other hostile.
 */
export const TURN_GROUPS = Object.freeze(Object.keys(AZEROTH.turnGroups));

/**
 * **WHICH TURN GROUP A COMBATANT ACTS IN** (D-2529). The side decides friend or
 * foe (`AzerothCombatant#side`: the token's disposition, the Party, a bond, the
 * GM's override); the weight class sorts the foes. Everybody friendly is in
 * `players`, a friendly Elite or Boss included (the lead, O-926). A hostile
 * with no weight class (a character-type actor) is in `others`.
 *
 * @param {{side?: string, weightClass?: string|null}} [row]
 * @returns {"boss"|"elite"|"players"|"others"}
 */
export function groupOf({ side = "hostile", weightClass = null } = {}) {
  if (side === "friendly") return "players";
  if (weightClass === "boss") return "boss";
  if (weightClass === "elite") return "elite";
  return "others";
}

/**
 * The round's turn order (D-2529): **the four groups in `TURN_GROUPS`' order**,
 * and inside a group descending Initiative, then name, so the tracker has a
 * stable default rather than a random one. Initiative never moves a combatant
 * out of its group. Each row comes back with its `group`; an empty group is
 * simply absent.
 *
 * @param {Array<{side?: string, weightClass?: string|null, initiative?: number, name?: string}>} combatants
 * @returns {Array<object>}  the rows, each with `group` added
 */
export function turnOrder(combatants = []) {
  const rank = row => TURN_GROUPS.indexOf(row.group);
  return combatants
    .map(c => ({ ...c, group: groupOf(c) }))
    .sort((a, b) => rank(a) - rank(b)
      || (b.initiative ?? 0) - (a.initiative ?? 0)
      || String(a.name).localeCompare(b.name));
}

/**
 * **THE SECTIONS THE TRACKER DRAWS** (D-2529; the lead: *"If there are no bosses
 * or elites their sections of the tracker should not be shown"*). Handed the
 * rows the tracker shows, in turn order, each carrying its slot's `group`, it
 * returns one section a group in `TURN_GROUPS`' order, `{key, label, turns}`.
 * `boss` and `elite` are left out where they hold no row; `players` and `others`
 * are always drawn (the lead, O-928: *"Yes"*; the request named only those two to hide).
 *
 * **A ROW IS NEVER DRAWN OUT OF ITS TURN** (MY READING, O-928; the lead has not ruled): a slot the
 * round put out of its group's place - a creature Mind Control places straight
 * after its caster (`rules/mind-control-turns.mjs`) - is drawn in the section of
 * the row before it, so the sections read top to bottom in the order the turns
 * are taken. An Elemental Mastery turn already carries its owner's group.
 *
 * @param {Array<{group?: string}>} rows  in turn order
 * @returns {Array<{key: string, label: string, turns: object[]}>}
 */
export function turnGroupSections(rows = []) {
  const shown = new Map(TURN_GROUPS.map(key => [key, []]));
  let reached = -1;
  for (const row of rows) {
    const own = TURN_GROUPS.indexOf(row?.group);
    // A group the order has already passed sits with the row before it. A row with
    // no group it knows (none reaches here from the tracker) is never dropped: it
    // sits with the row before it too, or opens the Party section.
    const at = own < 0 ? (reached >= 0 ? reached : TURN_GROUPS.indexOf("players")) : Math.max(own, reached);
    reached = at;
    shown.get(TURN_GROUPS[at]).push(row);
  }
  const HIDDEN_WHEN_EMPTY = ["boss", "elite"];
  return TURN_GROUPS
    .filter(key => shown.get(key).length || !HIDDEN_WHEN_EMPTY.includes(key))
    .map(key => ({ key, label: AZEROTH.turnGroups[key], turns: shown.get(key) }));
}

/** A free Move the turn holds (02 §7's Sprint, D-712); a budget without one has none. */
function freeMovesLeft(budget) {
  const n = budget?.freeMove;
  return typeof n === "number" && Number.isFinite(n) ? Math.max(0, n) : 0;
}

/**
 * The Half-Actions the budget holds TO BE TAKEN AT ONCE, whoever's turn it is
 * (`grantAtOnce`); a budget that never had one holds none. Never more than the
 * Half-Actions themselves: an at-once Half-Action is one of them.
 */
export function atOnceLeft(budget) {
  const n = budget?.atOnce;
  const held = typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
  return Math.min(held, Math.max(0, Math.trunc(Number(budget?.halfActions)) || 0));
}

/**
 * A fresh turn's budget. Reactions refresh at the start of your turn (06 §6),
 * and the off hand's one is per ROUND rather than per turn.
 *
 * **There is no Attack counter** (05 §10, D-711): *you may Attack once for each
 * Half-Action you spend on it*, so the Half-Actions are the only bound and a
 * Boss needs no exemption. `attacked` is not a counter — it is the fact the off
 * hand rides, and nothing else reads it.
 *
 * @param {object} [o]
 * @param {boolean} [o.extraAttack]  02 §6's feature, a creature's trait or flag.
 * @param {number} [o.freeMove]      Moves this turn that cost no Half-Action
 *                                   (02 §7's Sprint, D-712).
 * @param {number|null} [o.halfActions]  A turn of FEWER Half-Actions than 05's two,
 *   where the creature's own words say so (04's Pocket Factory: *each takes one
 *   Half-Action a turn of its own*; the Legacy branches' door 6). Never more than
 *   two; null or absent is 05's two.
 * @param {number|null} [o.reactions]  A turn with no Reaction, where the creature's
 *   state says so (06 §10's Spirit Realm: *You cannot touch the living world*; the
 *   Legacy branches' door 10). Never more than 06 §6's one; null or absent is it.
 */
export function freshTurn({ extraAttack = false, freeMove = 0, halfActions = null, reactions = null } = {}) {
  const halves = halfActions === null || halfActions === undefined
    ? HALF_ACTIONS_PER_TURN
    : Math.max(0, Math.min(HALF_ACTIONS_PER_TURN, Math.trunc(Number(halfActions)) || 0));
  const answers = reactions === null || reactions === undefined
    ? REACTIONS_PER_TURN
    : Math.max(0, Math.min(REACTIONS_PER_TURN, Math.trunc(Number(reactions)) || 0));
  return {
    halfActions: halves,
    reactions: answers,
    // 06 §2: *You may make one each round.* Nothing counted it before D-704,
    // so two Half-Actions bought two off-hand blows.
    offHandAttacks: OFF_HAND_ATTACKS_PER_ROUND,
    // **WHETHER AN ATTACK HAS BEEN MADE THIS TURN** (06 §1, D-711). The off
    // hand *rides the first*, so the one thing the budget has to remember about
    // attacking is whether there is anything to ride. It is not a limit and
    // nothing refuses on it.
    attacked: false,
    // **THE TURN'S MAIN-HAND ATTACKS** (R6, D-1864): `spend` refuses a third. Written 0 here
    // because the turn's reset MERGES into the stored budget (`AzerothCombatant#resetBudget`),
    // so a count `freshTurn` did not name would outlive the turn that made it.
    attacks: 0,
    // **WHAT EACH HALF-ACTION PAID FOR, IN ORDER** (the class talent audit's final review): one entry
    // for each Half-Action `spend` took (`PAID_KINDS`), so the GM's undo (`restore`) gives an Attack back
    // only where the Half-Action it puts back bought one. Written in the same budget write as the spend.
    paidFor: [],
    // Moves that cost no Half-Action. `AzerothCombatant#_freeMoves` is what
    // decides there is one, off the features the actor holds and whether the
    // combatant has acted yet; this only carries the number.
    freeMove: Math.max(0, Math.trunc(Number(freeMove)) || 0),
    // **HOW MANY TESTS ONE ATTACK ROLLS IS NOT STORED HERE**, deliberately.
    // `rollsPerAttack` above is the law and the attack door asks the ACTOR, so
    // a Druid whose Extra Attack is *while in a Shapeshift form* is read as it
    // stands rather than as it stood when the turn began. A copy on the budget
    // would be a second answer to one question with nothing reading it, which
    // is this system's commonest real fault (D-681).
    extraAttack
  };
}

/**
 * **THE REACTION REFRESHES AT THE START OF YOUR OWN TURN** (05: *The Reaction refreshes
 * at the start of your turn*; the lead, D-915: *"Yes"*). A round's start makes the rest
 * of the budget fresh - the off hand's one blow is per ROUND (06 §2) - but carries the
 * Reaction as it stands: one spent since the creature's last turn stays spent until its
 * own turn starts, so no creature holds a second, refreshed Reaction before then. The
 * FIRST round, and a creature with no budget yet (one joining the fight), take the fresh
 * turn whole: a creature that has not acted holds its Reaction for the turns before its
 * own, as it always did.
 *
 * @param {object} fresh   `freshTurn`'s budget
 * @param {object|null} stored  the budget the combatant holds now
 * @param {{firstRound?: boolean}} [o]
 * @returns {object}
 */
export function roundStartBudget(fresh, stored, { firstRound = false } = {}) {
  if (firstRound === true || !stored || typeof stored !== "object" || !Number.isFinite(Number(stored.reactions))) return fresh;
  const held = Math.max(0, Math.trunc(Number(stored.reactions)) || 0);
  return { ...fresh, reactions: Math.min(fresh.reactions, held) };
}

/**
 * **A TURN LOST** (07's Void Rift: *or loses its turn describing what it can
 * see*; D-757): the turn's Half-Actions and its free Move are gone, and nothing
 * else is - the Reaction is not the turn's, and a blow already struck stays
 * struck. The budget the combatant carries, spent to nothing; never a refusal,
 * since there is nothing left to refuse.
 *
 * @param {ReturnType<typeof freshTurn>} budget
 * @returns {ReturnType<typeof freshTurn>}
 */
export function loseTurn(budget) {
  const b = budget && typeof budget === "object" ? budget : freshTurn();
  return { ...b, halfActions: 0, freeMove: 0 };
}

/**
 * Spend from the budget. Returns the new budget, or a refusal naming what was
 * short — the tracker has to say why an action is unavailable, not merely grey
 * it out. **The reason is an i18n key and `params` are its format arguments**;
 * `AzerothCombatant#spendAction` localises them.
 *
 * @param {object} budget
 * @param {"half"|"action"|"full"|"reaction"} cost  D-255's ladder.
 * @param {object} [options]
 * @param {boolean} [options.isAttack]   An Attack, so it sets `attacked`.
 * @param {boolean} [options.isOffHand]  Rides an Attack already made this turn
 *                                       (06 §1, D-711) and is counted against
 *                                       its own one a round (06 §2).
 * @param {boolean} [options.isMove]     Draws on a free Move first (D-712).
 * @param {boolean} [options.onTurn]     Whether it is this creature's turn.
 *                                       The combatant is what knows (see
 *                                       below): outside it a Half-Action, an
 *                                       action and a Full Action are refused
 *                                       but for the at-once allowance, and the
 *                                       off hand by its own name.
 */
export function spend(budget, cost, { isAttack = false, isOffHand = false, isMove = false, onTurn = true, attackSlowed = false, now = null, freeOffHand = false } = {}) {
  cost = ancientDreadAction(cost, { affected: attackSlowed,
    attack: isAttack && !(isOffHand && budget.attacked === true) });
  const base = { half: 1, action: 2, full: 2, reaction: 0 }[cost];
  if (base === undefined) {
    return { ok: false, reason: BUDGET_REFUSALS.noSuchCost, params: { cost: String(cost) }, budget };
  }

  // **AND ONLY IN YOUR OWN TURN** (06 §1: *in a turn in which you Attack*).
  // `attacked` sits on the budget until the turn is reset, so the button on a
  // card the fight has moved past would have bought a free blow on somebody
  // else's turn - and a lone off-hand blow would have spent a Half-Action of a
  // turn that is not being taken. The card's own button is drawn only in the
  // attacker's turn now as well; this is the door, because a card is a record
  // of a moment and the press can come at any time (D-693).
  //
  // **SAVE AN OFF-HAND ATTACK PAID FOR WITH THE REACTION** (04's Vengeful Blood, D-1017: *you may
  // make your **Off-Hand Attack** for the round against it as a Reaction*): made on somebody
  // else's turn by its own words. It still spends the round's one Off-Hand Attack and the Reaction
  // below, and rides nothing. No other door prices an off-hand blow at the Reaction
  // (`rules/wield.mjs#attackOffHand` reads none from a Reaction's budget).
  if (isAttack && isOffHand && !onTurn && cost !== "reaction") {
    return { ok: false, reason: BUDGET_REFUSALS.offHandNotYourTurn, params: {}, budget };
  }

  // **THE OFF HAND RIDES THE ATTACK** (06 §1, D-711): *when you Attack with the
  // weapon in your main hand you may also make one attack with the weapon in
  // your off hand. It costs no Half-Action.* A lone off-hand blow in a turn
  // where nothing has been swung has nothing to ride, so it pays for itself —
  // the lead's ruling in the decision, and the only reading under which the off
  // hand is not simply a free extra attack every turn.
  const rides = isAttack && isOffHand && cost !== "reaction";
  // **A LONE CLAW BLOW BLOODED CLAWS MAKES FREE** (04; the lead, R45; D-1166): `freeOffHand`
  // is `freeOffHand(...).free`, judged by the door, and it still spends the round's one.
  const halves = rides ? (budget.attacked === true || freeOffHand === true ? 0 : attackSlowed ? base : 1) : base;

  // **ONE OFF-HAND ATTACK A ROUND** (06 §2: *You may make one each round*),
  // asked BEFORE the Half-Actions so a second one is refused by its own rule
  // rather than by whatever else is short.
  const offHand = offHandLeft(budget);
  if (isAttack && isOffHand && offHand < 1) {
    return { ok: false, reason: BUDGET_REFUSALS.offHandSpent, params: {}, budget };
  }

  // **NEVER A THIRD ATTACK** (05 §10; R6, D-1864): a main-hand Attack bought with the turn's
  // Half-Actions counts one for each Half-Action it costs, and the count stops at two whatever a
  // grant has added to the Half-Actions. Judged below, once the Half-Actions are known to be
  // there: a turn with none left is refused for want of them, as D-711 always was.
  const counts = isAttack && !isOffHand && cost !== "reaction";
  const slots = counts ? (cost === "full" ? 2 : 1) : 0;
  const made = attacksMade(budget);

  // A free Move is spent before the Half-Actions (02 §7's Sprint, D-712).
  const free = isMove ? Math.min(halves, freeMovesLeft(budget)) : 0;
  const owed = halves - free;

  // **OUTSIDE YOUR OWN TURN, ONLY THE REACTION** (05; the lead, 2026-10-23:
  // *"Refuse off-turn Half-Actions"*). The budget keeps a turn's unspent
  // Half-Actions until the creature's next turn resets it, so a Use pressed on
  // somebody else's turn spent them. Refused here - the one judgement every door
  // reaches (`AzerothCombatant#spendAction`, `workflows.turnBudgetRefusal`, the
  // walk's `chargeMoves`) - before anything is spent, unless the Half-Actions owed
  // were given to be taken AT ONCE (`grantAtOnce`). A Full Action is a turn's
  // whole and is never taken at once. Asked BEFORE the Half-Actions, so a turn with
  // none left says it is not this creature's turn rather than that it is short.
  const atOnce = atOnceLeft(budget);
  const offTurn = onTurn === false && cost !== "reaction";
  if (offTurn && (cost === "full" || owed < 1 || owed > atOnce)) {
    return { ok: false, reason: BUDGET_REFUSALS.notYourTurn, params: {}, budget };
  }

  // **A REACTION GIVEN IS SPENT FIRST** (04's Second Chance: *gains an extra Reaction, which
  // it may use until the end of its next turn*; the plan's door 9): one that still stands
  // NOW, before the creature's own.
  if (cost === "reaction" && givenReactionsLeft(budget, now) > 0) {
    // An Off-Hand Attack made as the Reaction (D-1017's riposte) is the round's one either way.
    return { ok: true, reason: null, params: null, budget: { ...budget, given: spendGiven(budget.given, now),
      ...(isAttack && isOffHand ? { offHandAttacks: Math.max(0, offHand - 1) } : {}) } };
  }
  if (cost === "reaction") {
    if (budget.reactions < 1) return { ok: false, reason: BUDGET_REFUSALS.noReaction, params: {}, budget };
  } else if (budget.halfActions < owed) {
    return { ok: false, reason: BUDGET_REFUSALS.needsHalves, params: { n: owed }, budget };
  }

  // A Full Action takes both Half-Actions AND the Reaction (D-255).
  if (cost === "full" && budget.reactions < 1) {
    return { ok: false, reason: BUDGET_REFUSALS.fullTakesReaction, params: {}, budget };
  }

  // R6 (D-1864): the Half-Actions are there, and only a grant put them there - a third Attack.
  if (counts && made + slots > ATTACKS_PER_TURN) {
    return { ok: false, reason: BUDGET_REFUSALS.attackLimit, params: { n: ATTACKS_PER_TURN }, budget };
  }

  return {
    ok: true,
    reason: null,
    params: null,
    budget: {
      ...budget,
      halfActions: budget.halfActions - owed,
      reactions: budget.reactions - (cost === "reaction" || cost === "full" ? 1 : 0),
      freeMove: freeMovesLeft(budget) - free,
      offHandAttacks: isAttack && isOffHand ? Math.max(0, offHand - 1) : offHand,
      // Only a MAIN-HAND blow is something to ride; an off-hand one is the
      // passenger and never becomes the thing that carries the next.
      //
      // **AND ONLY A BLOW BOUGHT WITH A HALF-ACTION.** 06 §1 gives the off hand
      // *in a turn in which you Attack*, and an Opportunity Attack or a Riposte
      // is struck on somebody else's turn with the Reaction: counting one as
      // something to ride handed a free off-hand blow to anybody who had been
      // walked past. The card draws no button for a Reaction's blow either, and
      // this is the rule behind that.
      attacked: budget.attacked === true || (isAttack && !isOffHand && cost !== "reaction"),
      // The turn's main-hand Attacks (R6, D-1864), written only where one was bought, so a budget
      // that has made none is written exactly as before.
      ...(counts ? { attacks: made + slots } : {}),
      // What each Half-Action owed paid for (the final review), where the budget holds the record.
      ...("paidFor" in (budget ?? {}) && owed > 0 && cost !== "reaction"
        ? { paidFor: [...paidList(budget), ...paidEntries(owed, slots, isAttack && isOffHand ? PAID_KINDS.offHand : isMove ? PAID_KINDS.move : PAID_KINDS.other)] }
        : {}),
      // The at-once allowance, where the budget holds the key: spent first by a
      // spend outside the turn, and never more than the Half-Actions left. A budget
      // that never had one is written exactly as before.
      ...("atOnce" in (budget ?? {}) ? {
        atOnce: Math.max(0, Math.min(atOnce - (offTurn ? owed : 0), budget.halfActions - owed))
      } : {})
    }
  };
}

/**
 * **WHAT A HALF-ACTION PAID FOR** (the class talent audit's final review), one entry a Half-Action on the
 * budget's `paidFor`: `attack` for each Half-Action an Attack COUNTED (`attacks`), `offHand` for a lone off-hand
 * blow that paid for itself, `move` for a Move, `other` for anything else - and for the Half-Action an Attack
 * bought with an action took beyond the one it counts.
 */
export const PAID_KINDS = Object.freeze({ attack: "attack", offHand: "offHand", move: "move", other: "other" });

/** The budget's `paidFor`, each entry a known kind. */
function paidList(budget) {
  const kinds = Object.values(PAID_KINDS);
  return (Array.isArray(budget?.paidFor) ? budget.paidFor : []).filter(k => kinds.includes(k));
}

/**
 * The entries one spend adds: `owed` Half-Actions, the last `slots` of them the Attack it counted.
 *
 * @param {number} owed   Half-Actions the spend took
 * @param {number} slots  Attacks it counted (`spend`'s `slots`)
 * @param {string} kind   what the rest paid for
 */
function paidEntries(owed, slots, kind) {
  const n = Math.max(0, Math.trunc(Number(owed)) || 0);
  const attacks = Math.min(n, Math.max(0, Math.trunc(Number(slots)) || 0));
  return [...Array(n - attacks).fill(kind), ...Array(attacks).fill(PAID_KINDS.attack)];
}

/**
 * The main-hand Attacks a turn's budget has bought (R6, D-1864): 0 where it holds no count.
 *
 * @param {object|null} budget
 * @returns {number}
 */
export function attacksMade(budget) {
  return Math.max(0, Math.trunc(Number(budget?.attacks)) || 0);
}

/**
 * **A READIED ATTACK PAST THE TURN'S TWO** (R6; the wave 1 review): a readied action the Ready door
 * recorded as an Attack (`entry.attack`, the readier's own tick in the Ready dialog,
 * `rules/reactions.mjs#readyEntry`) is judged as one before the Reaction is spent - on the readier's
 * budget with the readied Half-Action handed back at once, as `takeReadied` will hand it. The refusal
 * key, or null. **The words are never read for meaning** (the class talent audit's final review): an
 * entry not marked an Attack is never refused here, whatever it says, and one marked so is judged
 * whatever it says.
 *
 * @param {object|null} budget  the readier's budget now
 * @param {{attack?: boolean}|null} [entry]  the Ready's stored entry
 * @returns {string|null}
 */
export function readiedAttackRefusal(budget, entry = null) {
  if (entry?.attack !== true) return null;
  const judged = spend(grantAtOnce(budget ?? freshTurn(), 1), "half", { isAttack: true, onTurn: false });
  return judged.ok || judged.reason !== BUDGET_REFUSALS.attackLimit ? null : judged.reason;
}

/**
 * **A HALF-ACTION GIVEN TO BE TAKEN AT ONCE** (the lead's *"Refuse off-turn
 * Half-Actions"*, and its two exceptions): 04's Remote Control at rank 2, *one of
 * your constructs within 60 feet takes a Half-Action at once* - on the construct's
 * own budget, while the shared turn's record carries its `extra`
 * (`rules/constructs.mjs#sharedTurnGranted`); and 05's Ready, *When the trigger
 * occurs, spend your Reaction to take it* - the Half-Action the Ready paid for, on
 * the readier's budget once the trigger's Reaction is spent
 * (`applications/combat-actions.mjs#takeReadied`), so the doors the action is taken
 * through charge nothing more. A Half-Action gained, which `spend` lets a door take
 * outside the turn; the turn's reset takes an unspent one away with the turn.
 *
 * @param {object} budget
 * @param {number} [n]
 * @returns {object}  the budget with the Half-Actions added and marked
 */
export function grantAtOnce(budget, n = 1) {
  const add = Math.max(0, Math.trunc(Number(n)) || 0);
  const gained = gainHalfActions(budget, add);
  return { ...gained, atOnce: atOnceLeft(budget) + add };
}

/**
 * **A HALF-ACTION GAINED** (04's Rampage: *When an attack or effect of yours
 * reduces a target to 0 Health, gain a Half-Action*; Follow Through at rank 2;
 * D-772). Not `restore`, which is the GM's undo and capped at the turn's two: a
 * gain is the talent's own and may take the turn past two. The turn's reset
 * takes an unspent one away with the turn, as it takes a free Move (D-712).
 *
 * @param {object} budget
 * @param {number} [n]
 * @param {{cap?: number|null}} [o]  `cap: null` for a gain no cap binds
 * @returns {object}  the budget with the Half-Actions added
 */
export function gainHalfActions(budget, n = 1, { cap = HALF_ACTION_CAP } = {}) {
  const b = budget && typeof budget === "object" ? budget : freshTurn();
  const add = Math.max(0, Math.trunc(Number(n)) || 0);
  const held = Math.max(0, Math.trunc(Number(b.halfActions)) || 0);
  // **NO LIMIT FOR MASTER OF HOURS' OWN** (the lead, on Turn the Glass with Master of Hours:
  // *"the eight half actions a turn is fine because of the resource spend."*; D-877): the
  // stack's 1, 2 and 3 and its 2-Sand gifts pass `cap: null` and are never cut.
  if (cap === null || cap === undefined || cap === Infinity) return { ...b, halfActions: held + add };
  // **EVERY OTHER GAIN NEVER PAST SIX** (D-870's reading of 02 §7's *No creature holds more
  // than 6 Half-Actions in a turn*, kept for Slipstream, Hour of Haste, Bloodlust and the
  // rest; D-877, O-273). A turn already past it keeps what it holds.
  return { ...b, halfActions: Math.max(held, Math.min(cap, held + add)) };
}

/**
 * **A REACTION GIVEN TO A CREATURE** (04's Second Chance: *An ally within 30 feet gains an
 * extra Reaction, which it may use until the end of its next turn*; the plan's door 9): one
 * entry on the budget naming the last moment it may be spent - the round and the turn index
 * of the creature's next turn (`chronomancer.mjs#givenReactionUntil`). It is kept through the
 * turn's reset (`givenKept`) and spent before the creature's own (`spend`).
 *
 * @param {object} budget
 * @param {{round: number, turn: number}} until
 */
export function giveReaction(budget, until) {
  const b = budget && typeof budget === "object" ? budget : freshTurn();
  const u = cleanUntil(until);
  if (!u) return b;
  return { ...b, given: [...givenList(b.given), u] };
}

/** A `{round, turn}` moment, or null. */
function cleanUntil(until) {
  const round = Math.trunc(Number(until?.round));
  const turn = Math.trunc(Number(until?.turn));
  return Number.isFinite(round) && Number.isFinite(turn) && round >= 0 && turn >= 0 ? { round, turn } : null;
}

/** The given list, each entry well-formed. */
function givenList(given) {
  return (Array.isArray(given) ? given : []).map(cleanUntil).filter(Boolean);
}

/** Whether a moment still stands at `now` (`{round, turn}`); with no `now` every one does. */
function givenStands(entry, now) {
  const n = cleanUntil(now);
  if (!n) return true;
  return entry.round > n.round || (entry.round === n.round && entry.turn >= n.turn);
}

/** How many given Reactions stand now. */
export function givenReactionsLeft(budget, now = null) {
  return givenList(budget?.given).filter(e => givenStands(e, now)).length;
}

/** The list with the soonest-ending one that stands spent, and the lapsed dropped. */
function spendGiven(given, now) {
  const list = givenList(given).filter(e => givenStands(e, now))
    .sort((a, b) => a.round - b.round || a.turn - b.turn);
  return list.slice(1);
}

/**
 * **WHAT A TURN'S RESET KEEPS OF THE GIVEN REACTIONS**: the ones that still stand at the turn
 * now starting. A turn whose own end is the last moment keeps it for this turn.
 *
 * @param {object|null} budget  the budget before the reset
 * @param {{round: number, turn: number}|null} now
 * @returns {Array<{round: number, turn: number}>}
 */
export function givenKept(budget, now = null) {
  return givenList(budget?.given).filter(e => givenStands(e, now));
}

/**
 * **THE REACTION LOST** (04's Concussive Shot at rank 2, Waylay and Paralytic;
 * D-773): the Reaction the budget holds, spent to nothing - and nothing else. 06
 * §6's Reaction *refreshes at the start of your turn*, so the turn's own reset
 * gives it back. Never a refusal: a creature with none left loses none.
 *
 * @param {object} budget
 * @returns {object}
 */
export function withoutReaction(budget) {
  const b = budget && typeof budget === "object" ? budget : freshTurn();
  return { ...b, reactions: 0 };
}

/**
 * **THE REACTION A WITHDRAWN HIT TOOK, GIVEN BACK** (the Legacy branches' door 13:
 * a hit turned into a miss withdraws everything it laid - a Bash's, a Concussive
 * Shot's lost Reaction). 06 §6's *one Reaction per round*: back to one, never
 * past it. Whether one was taken by THIS blow is the card's record
 * (`rules/miss.mjs#missUndoes`); this only writes the number.
 *
 * @param {object} budget
 * @returns {object}
 */
export function withReactionBack(budget) {
  const b = budget && typeof budget === "object" ? budget : freshTurn();
  return { ...b, reactions: Math.max(1, Math.trunc(Number(b.reactions)) || 0) };
}

/**
 * Put a Half-Action or the Reaction back (D-718): the GM's undo on the tracker,
 * for a spend the table decided did not happen.
 *
 * Capped at the turn's own maximum, so a restore is never a way to buy a third
 * Half-Action, and it refuses rather than silently doing nothing — a control
 * that greys out with no words is the fault this system keeps fixing.
 *
 * **The Half-Action put back is the LAST one spent** (the class talent audit's final review): `paidFor` says
 * what it paid for, and only where that was an Attack does the turn's Attack count go back with it - an Attack
 * then a Move, undone once, undoes the Move and leaves the Attack made. A budget with no record (one written
 * before the record existed, until its next turn's reset) gives no Attack back.
 *
 * @param {object} budget
 * @param {"half"|"reaction"} cost
 */
export function restore(budget, cost) {
  if (cost === "half") {
    if ((budget?.halfActions ?? 0) >= HALF_ACTIONS_PER_TURN) {
      return { ok: false, reason: BUDGET_REFUSALS.nothingToRestore, params: {}, budget };
    }
    const paid = paidList(budget);
    const undone = paid.length ? paid[paid.length - 1] : null;
    const attacks = undone === PAID_KINDS.attack && attacksMade(budget) > 0 ? { attacks: attacksMade(budget) - 1 } : {};
    return {
      ok: true, reason: null, params: null,
      budget: {
        ...budget, halfActions: Math.min(HALF_ACTIONS_PER_TURN, (budget.halfActions ?? 0) + 1), ...attacks,
        ...("paidFor" in budget ? { paidFor: paid.slice(0, -1) } : {})
      }
    };
  }
  if (cost === "reaction") {
    if ((budget?.reactions ?? 0) >= REACTIONS_PER_TURN) {
      return { ok: false, reason: BUDGET_REFUSALS.nothingToRestore, params: {}, budget };
    }
    return {
      ok: true, reason: null, params: null,
      budget: { ...budget, reactions: Math.min(REACTIONS_PER_TURN, (budget.reactions ?? 0) + 1) }
    };
  }
  return { ok: false, reason: BUDGET_REFUSALS.noSuchCost, params: { cost: String(cost) }, budget };
}

// Momentum decay lives with the rest of the pool's rules (D-627); re-exported
// so the combat document and its tests keep their import.
export { momentumAfter } from "./momentum.mjs";

/**
 * A surprised combatant takes no turn in round one and holds no Reaction until
 * their group's turns in that round have ended (06; groups since D-2529).
 * Nothing in the system declares a creature surprised yet.
 */
export function isActingThisRound({ surprised = false, round = 1 } = {}) {
  return !(surprised && round === 1);
}
