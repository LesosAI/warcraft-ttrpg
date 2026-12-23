/**
 * **WHAT A TALENT SPENDS AS PART OF AN ATTACK** (04-TALENTS; D-770; the lead,
 * 2026-10-03: *"Lines on attack dialog"*). Pure: no Foundry imports.
 *
 * Fourteen talents in 04 read *As part of an attack, spend N <pool>* - Mangle,
 * Rip, Feral Charge, Mortal Strike, Crusader Strike, Shield Slam, Piercing
 * Shot, Stormstrike and their kin - and not one had a door: the spend and the
 * blow are one act, so a Use button paid the pool onto a card of its own and
 * the attack it belonged to never saw it (the Finisher's lesson, the lead's
 * item 11). Each is a LINE on the attack's own roll dialog now, beside the
 * called shot's Momentum and the Finisher:
 *
 * - **unticked**, because spending a pool is the player's call and never the
 *   tool's (D2 §12);
 * - **priced**, in the pool it is paid from;
 * - **greyed, with the reason in words**, where the pool is short or a
 *   once-a-round use is spent - never greyed alone (D5);
 * - **paid when the attack rolls**, judged before anything is spent (D-768's
 *   order: judgement, budget, reveal, payment), and paid off the pools as they
 *   stand AFTER the budget and the reveal (`settleRiders`), never off a number
 *   read before an await;
 * - and what it does **on a hit lands with the blow**: a condition laid on the
 *   card's targets with no button pressed, through the Inflict button's own
 *   door (`effects/inflict.mjs`; the lead, 2026-10-03: *"Lands
 *   automatically"*), the card saying what landed; damage in the blow's Rating.
 *
 * **A rider that buys a move may be paid BEFORE the blow** (the lead,
 * 2026-10-03, on Feral Charge: *"Either order"*): the Combat tab's control pays
 * it on the character's own turn in a fight, grants the free Move, and marks it
 * PRIMED on the round's record; the next attack that turn is the charge - no
 * second payment, its hit lands what the rank says, its dialog line drawn as
 * already paid. Whichever door is used first pays, and the round's record is
 * the one gate both read (`roundRiders`).
 *
 * ## The row: `rider` in `talent-effects.mjs`
 *
 *   cost      `{pool, amount}`: a pool name (`AZEROTH.poolTypes`) and a number,
 *             or `"all"` for *spend all your Ferocity* (Rip)
 *   once      `"round"` where 04 says *Once a round*, else null; the mark is the
 *             combatant's round flag, beside 08 §5's Fast
 *   form      true where 04 says *in a Shapeshift form*. Out of one the line
 *             is not drawn at all - D-711 phase 2's rule for a damage line
 *             that can never hold - and the Avatar is not a Shapeshift form
 *             (D-251, D-769)
 *   weapon    `"melee"` | `"ranged"` | null: which blows it rides
 *   move      `"speed"` for *spend 2 Ferocity to move up to your Speed*:
 *             what the SPEND buys, hit or miss, so it sits beside `onHit`
 *             rather than inside it (the brief's shape, refined)
 *   onHit     `{condition, value, damage, prone}`: an A1 condition id and its
 *             value as an expression (`rules/expressions.mjs` - `rank`,
 *             `spent`, `tier`), damage added to the blow's Rating as an
 *             expression, and Prone
 *   atRank    `[{rank, onHit}]`: what a rank reaches, laid over `onHit` - the
 *             `modifies` patch's own `atRank` shape (Feral Charge's *At rank 2
 *             a hit also knocks the target Prone*)
 *   discount  `{pool, amount, min}`: **a rider that changes the rule rather
 *             than adding one** (Berserk's *your attacks in a Shapeshift form
 *             cost 1 less Ferocity, to a minimum of 1*). While it is switched
 *             on - an Active Effect flagged `riderDiscount: {identifier}`,
 *             which Berserk's Use lays with its damage buff, for the buff's
 *             own span (D-771) - every other rider in that pool costs
 *             `amount` less, never below `min`. A rider of `"all"` is never
 *             discounted: all is all (Rip; a reading of D-770's, for the lead).
 *
 * **THE WARRIOR'S AND THE PALADIN'S** (D-772) added four keys:
 *
 *   pays      `"hit"` where 04 makes the HIT the trigger of the spend (Bloodthirst:
 *             *When one of your attacks hits, spend 6 Rage*): the line is ticked
 *             before the roll and judged with the rest, and paid only when the
 *             blow lands - a miss spends nothing (MY READING, for the lead: the
 *             lead's *"Lines on attack dialog"* and 04's *when ... hits* read
 *             together). Null is D-770's own: paid when the attack rolls.
 *   needs     `"shield"`: the blow is struck WITH a shield (Shield Slam), so the
 *             line is not drawn where no shield is held or the shield is melded
 *   strike    `{rating}`: what the blow is struck with replaces the weapon's own
 *             Damage Rating (Shield Slam's *strike with your shield at Damage
 *             Rating 4*); what stands on the striker still adds
 *   onHit     gained `heal` (Health the STRIKER recovers on a hit - Bloodthirst),
 *             `noHealing` (the target recovers none until the end of the
 *             striker's next turn - Mortal Strike) and `sl` (the condition and
 *             Prone land only on a hit at that SL or better - Shield Slam's
 *             rank 2 *a hit at SL 2 also applies Stun*)
 *
 * **THE RANGER'S AND THE ROGUE'S** (D-773) added to `onHit`:
 *
 *   pierce        Armor Points the blow ignores, an expression (Piercing Shot's
 *                 *Pierce equal to your rank*); it rides the blow whether or not
 *                 it lands, since a miss deals nothing for it to pierce
 *   forced        the Success Level the attack counts as, hitting WITHOUT a roll
 *                 (Trueshot: *SL 2, or SL 3 at rank 2*): judged before the die,
 *                 since it changes what the die is for
 *   until         the span of the condition it lays: `strikerTurnStart` (Concussive
 *                 Shot's and Wing Clip's *until your next turn* - the STRIKER's)
 *   loseReaction  the target loses its Reaction (Concussive Shot at rank 2)
 *   speedDrop     feet off the target's Speed for the span (Wing Clip's *10 feet
 *                 per rank*), an expression
 *   noCasting     the Bleeding it lays carries *cannot cast while that Bleeding
 *                 lasts* (Garrote)
 *
 * and `needs: "opening"`: the blow is struck at a target under 02's Opening
 * (Garrote's *As part of an attack against a target affected by your Opening*),
 * so the line is not drawn at one that is not.
 *
 * **THE SHAMAN'S** (D-774) added `onHit.bane`: `{kind, banes}`, a Bane laid on
 * the TARGET's next Test of that kind (Stormstrike's *takes a Bane on its next
 * attack. At rank 2 it takes two Banes*), landing with the blow through 06 §6's
 * door (`effects/banes.mjs#layBane`), as a rider's condition lands.
 *
 * `spent` is what was ACTUALLY paid - for a rider of `"all"`, whatever the pool
 * held when the attack rolled.
 *
 * **THE LEGACY BRANCHES'** (B1) added, each named only where a rider carries it:
 *
 *   weapon    gained `"thrown"`: the blow is THROWN (04's Storm Bolt: *As part of an
 *             attack with a Thrown weapon*), read off the strike record's own way
 *   ammo      `false`: the shot spends no ammunition (Black Arrow: *The attack
 *             spends no ammunition*) - `rollTest` marks nothing off the bundle
 *   throwAs   `{types, feet, ability}`: for this attack a weapon of one of those
 *             08 §7 types counts as `Thrown (feet ft)` and is thrown with that
 *             ability (Storm Bolt's hammer or mace, on Strength) -
 *             `wield.mjs#throwAsWeapon` adds the throw at the attack door, and
 *             `rollTest` refuses that throw unless this line is ticked
 *
 * and a talent's `riderCost` row - `{riders, free, when, minRank}` - makes another
 * talent's rider free while its gate holds against the target (Cursed Prey at
 * rank 2: *your Jinx costs no Mana against it*; door 17), read here through the
 * `facts` the door measured. And an `onHit` expression may name an ability
 * modifier (door 16), from the `abilities` the door hands in.
 *
 * **PHASE B6** added `onHit.also`: `[{condition, value, until}]`, a SECOND condition the
 * hit lays on a span of its own (04's Shadow Strike: *the target gains Bleeding equal to
 * your rank and is Slowed until the start of your next turn* - the Bleeding is A1's own
 * count and keeps no span, the Slowed the striker's next turn). `riderConditions` lists
 * it last, marked `also`, and `riderConditionSpan` is the one reading of its span.
 */

import { talentEffect } from "./talent-effects.mjs";
import { evaluateExpression } from "./expressions.mjs";
// ONE reading of a gate (doors 15 and 17): Cursed Prey's *against it*.
import { gateHolds } from "./talent-gates.mjs";
// The highest SL a hit could reach, 05 §2's cap (10 since O-699).
import { SL_CAP } from "./resolution.mjs";

/** The effect flag a switched-on discount rider is read off (Berserk's Use lays it, D-771). */
export const RIDER_DISCOUNT_FLAG = "riderDiscount";

/** What `once` may say. */
export const RIDER_ONCE = Object.freeze(["round"]);

/** What a rider's spend may buy beside the blow. */
export const RIDER_MOVES = Object.freeze(["speed"]);

/** Which blows a rider may ride: a throw is a ranged blow, and `thrown` asks for one (B1, Storm Bolt). */
export const RIDER_WEAPONS = Object.freeze(["melee", "ranged", "thrown"]);

/** When a rider is paid (D-772): null is when the attack rolls, `hit` only once it lands. */
export const RIDER_PAYS = Object.freeze(["hit"]);

/** What a rider's blow needs: a shield in hand (D-772), a target under the Opening (D-773). */
export const RIDER_NEEDS = Object.freeze(["shield", "opening"]);

/**
 * How long a rider's condition and Speed drop last (D-773): until the striker's next
 * turn starts - or, for a condition, until the end of the creature's OWN next turn
 * (04's Storm Bolt: *the target is Stunned until the end of its next turn*; the Legacy
 * branches' B6), keyed on its own combatant at the landing (D-628).
 */
export const RIDER_UNTIL = Object.freeze(["strikerTurnStart", "endOfNextTurn"]);

/** How long a rider's `noHealing` lasts (D-772): Mortal Strike's *until the end of your next turn*. */
export const RIDER_NO_HEALING = Object.freeze(["strikerTurnEnd"]);

/** The refusals a line or a plan may carry, as `lang/en.json` keys. */
export const RIDER_REFUSALS = Object.freeze({
  noPool: "AZEROTH.Rider.Refused.NoPool",
  short: "AZEROTH.Rider.Refused.Short",
  empty: "AZEROTH.Rider.Refused.Empty",
  once: "AZEROTH.Rider.Refused.Once",
  gone: "AZEROTH.Rider.Refused.Gone",
  // Paid before the blow from the Combat tab: drawn checked and greyed, and the
  // next attack takes it without a second payment.
  primed: "AZEROTH.Rider.Refused.Primed",
  // Two lines of one choice ticked together (02's Plague: *your Frost Fever OR your Blood
  // Plague*; the Death Knight plan's door 7).
  exclusive: "AZEROTH.Rider.Refused.Exclusive",
  // A blow at a target its row's gate does not name (02's Kill Shot at the marked target; D-1872).
  gate: "AZEROTH.Rider.Refused.Gate"
});

/** Why the Combat tab's control cannot pay a rider before the blow, as `lang/en.json` keys. */
export const RIDER_PRIME_REFUSALS = Object.freeze({
  fight: "AZEROTH.Rider.Prime.NeedsFight",
  turn: "AZEROTH.Rider.Prime.NotYourTurn",
  move: "AZEROTH.Rider.Prime.NoMove"
});

/**
 * Whether a rider row is one a door can use: a cost it pays, or a discount it
 * lays on the others. The census reads this - a `rider: {}` clears nothing.
 *
 * @param {object|null|undefined} rider
 */
export function isRider(rider) {
  if (!rider || typeof rider !== "object") return false;
  const cost = rider.cost ?? null;
  const pays = Boolean(cost && typeof cost.pool === "string" && cost.pool
    && (cost.amount === "all" || (Number.isInteger(cost.amount) && cost.amount > 0)));
  const discounts = Boolean(rider.discount && typeof rider.discount.pool === "string" && Number(rider.discount.amount) > 0);
  return pays || discounts;
}

/** What a rider does on a hit at a rank: `onHit`, with every clause the rank has reached laid over it. */
export function onHitAt(rider, rank = 1) {
  const base = { condition: null, value: null, damage: null, prone: false, heal: null, noHealing: null, sl: null, ...(rider?.onHit ?? {}) };
  // The Ranger's and the Rogue's keys (D-773) are named only where a rider
  // carries one, so every rider before them reads back the shape it always did.
  for (const clause of rider?.atRank ?? []) {
    if ((Number(rank) || 0) >= (Number(clause?.rank) || Infinity)) Object.assign(base, clause.onHit ?? {});
  }
  return base;
}

/**
 * **THE SL ONE EFFECT OF A HIT WAITS ON, OFF THE CLAUSE THAT GAVE IT** (04's Bash: *On
 * a hit the target loses its Reaction. At rank 2 a hit at SL 2 also knocks it Prone*;
 * the Legacy branches' B6). `onHitAt` lays a rank's clause over the row, so its `sl`
 * would gate the row's own Reaction too: here the row's `onHit.sl` gates the keys the
 * row's `onHit` names, and a rank's clause's `sl` - or its want of one - the keys THAT
 * clause names, the latest clause the rank reached winning. A line handed in for a row
 * (no `atRank`) reads its merged `onHit` as it always did.
 *
 * @param {object} rider  the row's `rider`, or a line's merged copy
 * @param {number} rank
 * @param {string} key  an `onHit` key: `condition`, `prone`, `loseReaction`, `speedDrop`, `bane`
 * @returns {number|null}  the SL, or null where nothing gates it
 */
export function slFor(rider, rank = 1, key = "condition") {
  const own = rider?.onHit && Object.hasOwn(rider.onHit, key) ? (rider.onHit.sl ?? null) : null;
  let gate = own;
  for (const clause of rider?.atRank ?? []) {
    if ((Number(rank) || 0) < (Number(clause?.rank) || Infinity)) continue;
    if (clause?.onHit && Object.hasOwn(clause.onHit, key)) gate = clause.onHit.sl ?? null;
  }
  return gate;
}

/**
 * A price in a pool, with the discounts switched on laid over it: never below
 * a discount's `min`, and never below 1 - a rider that costs nothing is not a
 * spend. `"all"` is never discounted.
 *
 * @param {number|"all"} amount
 * @param {string} pool
 * @param {Array<{pool: string, amount: number, min?: number}>} discounts
 * @returns {number|"all"}
 */
export function discountedCost(amount, pool, discounts = []) {
  if (amount === "all") return "all";
  let cost = Math.max(0, Math.trunc(Number(amount)) || 0);
  for (const d of discounts ?? []) {
    if (!d || d.pool !== pool) continue;
    const floor = Math.max(1, Math.trunc(Number(d.min)) || 1);
    cost = Math.max(Math.min(cost, floor), cost - (Math.trunc(Number(d.amount)) || 0));
  }
  return cost;
}

/**
 * The identifiers of the discount riders switched on, off the flags of the
 * actor's ACTIVE effects (`RIDER_DISCOUNT_FLAG`). Sorted, once each.
 *
 * @param {Array<object>} flagsList  each effect's `flags["azeroth-rpg"]`
 * @returns {string[]}
 */
export function riderDiscountsOf(flagsList = []) {
  const out = new Set();
  for (const flags of flagsList ?? []) {
    const id = flags?.[RIDER_DISCOUNT_FLAG]?.identifier ?? null;
    if (typeof id === "string" && id) out.add(id);
  }
  return [...out].sort();
}

/** The family a blow belongs to for a rider's `weapon` gate: a throw and a shot ride `ranged`. */
function weaponFamily(rangeKind) {
  if (!rangeKind) return null;
  return rangeKind === "melee" ? "melee" : "ranged";
}

/** The talents taken that carry a rider row, each with its rank. */
function takenRiders(talents = [], rowOf = talentEffect) {
  const out = [];
  for (const t of talents ?? []) {
    const rank = Math.trunc(Number(t?.taken) || 0);
    if (rank < 1) continue;
    const rider = rowOf(t.className, t.identifier, t.race ?? null)?.rider ?? null;
    if (isRider(rider)) out.push({ talent: t, rider, rank });
  }
  return out;
}

/**
 * What a rider does when the blow it rode lands - or does not.
 *
 * The move is bought by the SPEND and comes whether the blow lands or not; the
 * condition, Prone and the damage come on a hit alone. A condition whose value
 * works out at nothing lays nothing: *Bleeding 0* is not a condition (the rule
 * `firedCondition` keeps for Sulfuron Hammer).
 *
 * @param {object} rider  the row's `rider`
 * @param {{hit?: boolean, spent?: number, rank?: number, tier?: number, sl?: number}} o
 * @returns {{move: string|null, condition: {id: string, value: number|null}|null, prone: boolean, damage: number}}
 */
export function riderOutcome(rider, { hit = false, spent = 0, rank = 1, tier = 1, sl = 0, abilities = {} } = {}) {
  const on = onHitAt(rider, rank);
  // The striker's ability modifiers (door 16), as `expressions.mjs#abilityScope` hands them.
  const scope = { ...(abilities ?? {}), rank, tier, spent, sl };
  // **A CONDITION AT AN SL** (Shield Slam's rank 2, D-772: *a hit at SL 2 also
  // applies Stun*): the condition and Prone land only where the hit reached it.
  // **EACH CLAUSE'S SL GATES WHAT THAT CLAUSE ADDS** (04's Bash: *On a hit the target
  // loses its Reaction. At rank 2 a hit at SL 2 also knocks it Prone*; Storm Bolt: *On a
  // hit at SL 2 the target is Stunned ... At rank 2 any hit also costs the target its
  // Reaction*; the Legacy branches' B6): `slFor` reads the SL off the clause that gave
  // the key, so a rank's `sl` never holds the row's own effects to it, nor the row's
  // `sl` a rank's.
  const reachedFor = key => {
    const gate = slFor(rider, rank, key);
    return gate === null || gate === undefined || (Math.trunc(Number(sl)) || 0) >= Number(gate);
  };
  const reached = reachedFor("condition");
  let condition = null;
  if (hit && reached && on.condition) {
    if (on.value === null || on.value === undefined) condition = { id: on.condition, value: null };
    else {
      const n = Math.trunc(evaluateExpression(on.value, scope) ?? 0);
      condition = n > 0 ? { id: on.condition, value: n } : null;
    }
  }
  const damage = hit && on.damage ? Math.max(0, Math.trunc(evaluateExpression(on.damage, scope) ?? 0)) : 0;
  const out = { move: rider?.move ?? null, condition, prone: hit && reachedFor("prone") && on.prone === true, damage };
  // **THE TYPE THE DAMAGE IS, WHERE THE ROW NAMES ONE** (04's Stormstrike: *the
  // target takes Nature damage equal to your tier*; D-777, the lead: *"Different
  // damage types in one attack are possible"*): a second amount on the blow, met
  // by its own Ward. Named only where carried; a rider naming none rides the
  // blow's own type (Crusader Strike's *add your tier to its damage*).
  if (on.type) out.damageType = on.type;
  // The Warrior's two (D-772), named only where a rider carries them, so every
  // rider before them reads back exactly the four keys it always did.
  // Bloodthirst: Health the STRIKER recovers on a hit.
  if (on.heal !== null && on.heal !== undefined) out.heal = hit ? Math.max(0, Math.trunc(evaluateExpression(on.heal, scope) ?? 0)) : 0;
  // Mortal Strike: the target recovers no Health until the striker's turn ends.
  if (on.noHealing) out.noHealing = hit ? on.noHealing : null;
  // **02's DEATH STRIKE** (the Death Knight plan's door 4): on a hit, Health equal to the
  // damage taken since the start of the striker's last turn, to no more than this cap - the
  // ledger is read by the door (`rules/recent-damage.mjs`), the cap here.
  if (on.recentHeal) out.recentHeal = hit ? Math.max(0, Math.trunc(evaluateExpression(on.recentHeal, scope) ?? 0)) : 0;
  // **02's PLAGUE** (door 7): the disease a hit lays on the creature struck.
  if (on.plague) out.plague = hit ? on.plague : null;
  // **02's FEL LASH AND MANA REND** (the Demon Hunter's two riders; D-1520): what the hit does is the door's
  // (`effects/demon-hunter-features.mjs#demonHunterOnHit`), named here only where a rider carries it.
  if (on.felLash) out.felLash = hit;
  if (on.manaRend) out.manaRend = hit;
  // **THE RANGER'S AND THE ROGUE'S** (D-773), each named only where carried.
  // Piercing Shot's Pierce rides the blow, landed or not (a miss pierces nothing).
  if (on.pierce !== null && on.pierce !== undefined) out.pierce = Math.max(0, Math.trunc(evaluateExpression(on.pierce, scope) ?? 0));
  // Trueshot's SL: what the attack counts as, hit without a roll.
  if (on.forced !== null && on.forced !== undefined) out.forced = Math.max(0, Math.trunc(Number(on.forced)) || 0);
  // Concussive Shot's and Wing Clip's span, and what lands with the hit.
  if (on.until) out.until = on.until;
  if (on.loseReaction === true) out.loseReaction = hit && reachedFor("loseReaction");
  if (on.speedDrop !== null && on.speedDrop !== undefined) out.speedDrop = hit && reachedFor("speedDrop") ? Math.max(0, Math.trunc(evaluateExpression(on.speedDrop, scope) ?? 0)) : 0;
  // Garrote's *cannot cast while that Bleeding lasts*, on the Bleeding it laid.
  if (on.noCasting === true) out.noCasting = hit && reached && condition !== null;
  // Stormstrike's Bane on the target's next attack (D-774), named only where carried.
  if (on.bane?.kind) {
    const banes = Math.max(0, Math.trunc(evaluateExpression(on.bane.banes ?? 1, scope) ?? 0));
    // And its span where the row names one (the class talent audit's Shield Slam: *the target's next
    // attack before the end of your next turn takes a Bane*; D-1870), named only where carried.
    out.bane = hit && reachedFor("bane") && banes > 0 ? { kind: on.bane.kind, banes, ...(on.bane.until === "strikerTurnEnd" ? { until: "strikerTurnEnd" } : {}) } : null;
  }
  // **A SECOND CONDITION THE HIT LAYS, ON ITS OWN SPAN** (04's Shadow Strike: *the target
  // gains Bleeding equal to your rank and is Slowed until the start of your next turn*;
  // the Legacy branches' phase B6): `onHit.also`, each `{condition, value, until}`, named
  // only where a rider carries one. Its value reads as the first condition's does - a
  // number at nothing lays nothing - and its span is its own, never the first one's.
  if (Array.isArray(on.also) && on.also.length) {
    out.also = !(hit && reachedFor("also")) ? [] : on.also
      .filter(a => a && typeof a.condition === "string" && /^[a-z]+$/.test(a.condition))
      .map(a => {
        const until = RIDER_UNTIL.includes(a.until) ? a.until : null;
        if (a.value === null || a.value === undefined) return { id: a.condition, value: null, until };
        const n = Math.trunc(evaluateExpression(a.value, scope) ?? 0);
        return n > 0 ? { id: a.condition, value: n, until } : null;
      })
      .filter(Boolean);
  }
  return out;
}

/**
 * **TRUESHOT'S SUCCESS LEVEL** (04: *The attack hits without a roll and counts as
 * SL 2, or SL 3 at rank 2*; D-773): the highest a paid or primed rider forces,
 * or null where none does. Judged before the die.
 *
 * @param {Array<{line?: object}>} paid  the riders this attack paid for
 * @returns {number|null}
 */
export function forcedSl(paid = []) {
  let sl = null;
  for (const p of paid ?? []) {
    const n = p?.line?.onHit?.forced;
    if (n === null || n === undefined || !Number.isFinite(Number(n))) continue;
    sl = sl === null ? Number(n) : Math.max(sl, Number(n));
  }
  return sl;
}

/**
 * **THE ARMOR POINTS THE PAID RIDERS PIERCE** (Piercing Shot, D-773), summed.
 *
 * @param {Array<{line?: object, spent?: number}>} paid
 * @param {{tier?: number}} [o]
 */
export function riderPierce(paid = [], { tier = 1 } = {}) {
  let n = 0;
  for (const p of paid ?? []) {
    if (!p?.line?.row) continue;
    n += riderOutcome(p.line.row, { hit: true, spent: p.spent ?? 0, rank: p.line.rank ?? 1, tier }).pierce ?? 0;
  }
  return n;
}

/**
 * **WHAT A LINE'S RIDER DOES, READ OFF ITS ROW** (the D-770 review, item C).
 * A line carries `onHit` already merged at its rank and no `atRank` of its
 * own, so handing the LINE to `riderOutcome` read correctly only at that one
 * rank and would drop every clause of a higher one. This reads the row the line
 * was built from, at the line's rank, which is the one way a door asks.
 *
 * @param {object} line  a `ridersFor` line
 * @param {{hit?: boolean, spent?: number, tier?: number, sl?: number}} [o]
 */
export function outcomeOfLine(line, { hit = false, spent = 0, tier = 1, sl = 0, abilities = {} } = {}) {
  return riderOutcome(line?.row ?? line, { hit, spent, rank: line?.rank ?? 1, tier, sl, abilities });
}

/**
 * **WHAT A RIDER LAYS ON THE TARGET** (the lead, 2026-10-03: *"Lands
 * automatically"*): the condition an outcome names, then Prone, once each, in
 * the order they land. Nothing on a miss - `riderOutcome` names none there.
 *
 * @param {{condition: {id: string, value: number|null}|null, prone: boolean}|null} outcome
 * @returns {Array<{id: string, value: number|null}>}
 */
export function riderConditions(outcome) {
  const out = [];
  if (outcome?.condition?.id) out.push({ id: outcome.condition.id, value: outcome.condition.value ?? null });
  if (outcome?.prone === true && !out.some(c => c.id === "prone")) out.push({ id: "prone", value: null });
  // The second condition a hit lays (Shadow Strike's Slowed; phase B6), last, once
  // each, marked `also` with its own span - which the landing door lays it under.
  for (const a of Array.isArray(outcome?.also) ? outcome.also : []) {
    if (a?.id && !out.some(c => c.id === a.id)) out.push({ id: a.id, value: a.value ?? null, until: a.until ?? null, also: true });
  }
  return out;
}

/**
 * **THE SPAN ONE LANDED CONDITION TAKES** (phase B6's `onHit.also`): the rider's own
 * span for its first condition and Prone - the old rule, unchanged - and an `also`
 * condition's own, `strikerTurnStart` the striker's next turn's start, or none.
 *
 * @param {{also?: boolean, until?: string|null}} condition  `riderConditions`' row
 * @param {object|null} riderSpan  the span the rider's `until` gave its first condition
 * @param {object|null} strikerTurnSpan  the striker's next turn's span, as the door reads it
 * @returns {object|null}
 */
export function riderConditionSpan(condition, riderSpan = null, strikerTurnSpan = null) {
  if (condition?.also !== true) return riderSpan;
  return condition.until === "strikerTurnStart" ? strikerTurnSpan : null;
}

/**
 * **WHETHER A RIDER WRITES ON THE CREATURE STRUCK** (the architect's review of
 * D-774): a condition or Prone, a lost Reaction, a Speed drop, no healing, or a
 * Bane on its next Test (Stormstrike's) - each written on the target, through the
 * GM's client where the striker's does not own it. The attack door asks it before
 * anything is paid, so a rider whose landing needs a GM is refused with nothing
 * spent when none is online. Read at the line's rank on a hit at the best SL a
 * blow can reach, since what is asked is whether it COULD land.
 *
 * @param {object} line  a `ridersFor` line
 * @param {{tier?: number}} [o]
 * @returns {boolean}
 */
export function riderWritesOnTarget(line, { tier = 1 } = {}) {
  if (!line) return false;
  const done = outcomeOfLine(line, { hit: true, spent: Math.max(1, Math.trunc(Number(line.cost)) || 1), tier, sl: SL_CAP });
  return riderConditions(done).length > 0 || done.loseReaction === true || (Number(done.speedDrop) || 0) > 0
    || Boolean(done.noHealing) || Boolean(done.bane) || Boolean(done.plague)
    // Mana Rend takes Power off the creature struck (02 §7; D-1520).
    || Boolean(done.manaRend);
}

/**
 * **THE LINES THE ATTACK DIALOG DRAWS** (D-770): one a rider the character
 * holds, priced at the pool it pays from, `available` or refused with its
 * reason, and what it would do on a hit as it stands now. Sorted by name, so
 * a list a person reads never wobbles between renders.
 *
 * @param {Array<{identifier: string, className: string, race?: string|null, name: string, taken: number}>} talents
 *   the talents taken, as `AzerothActor#takenTalents` hands them
 * @param {object} o
 * @param {Array<{itemId: string|null, kind: string, name: string, value: number, max: number}>} o.pools
 * @param {boolean} [o.form]            a Shapeshift form is worn
 * @param {string|null} [o.weapon]      the blow's range kind: melee, thrown or a shot
 * @param {string[]} [o.usedThisRound]  the once-a-round riders already spent this round
 * @param {string[]} [o.primed]  the riders paid before the blow from the Combat
 *   tab THIS turn and not yet taken by an attack: drawn as already paid
 * @param {string[]} [o.activeDiscounts] the discount riders switched on
 * @param {number} [o.tier]
 * @param {Function} [o.rowOf]  the table lookup, injectable so a test can hand
 *   in a row the table does not hold yet (`talentCensus`'s own pattern)
 * @returns {Array<object>}  each line carries its `row`, the rider it was built
 *   from, so what it does is read off the row and never off the line
 *   (`outcomeOfLine`)
 */
export function ridersFor(talents = [], { pools = [], form = false, weapon = null, shield = false, opening = null, usedThisRound = [], primed = [], activeDiscounts = [], tier = 1, facts = null, abilities = {}, rowOf = talentEffect, classPool = null, aspectCosts = {} } = {}) {
  const rows = takenRiders(talents, rowOf);
  const discounts = rows
    .filter(r => r.rider.discount && activeDiscounts.includes(r.talent.identifier))
    .map(r => r.rider.discount);
  const frees = freeRiderCosts(talents, facts, rowOf);
  // **04's ADRENALINE** (*Your Rogue features and talents cost 1 less Energy per rank, to a
  // minimum of 1*; decision 13, D-1881): a taken `classDiscount` row, laid on the rider of
  // a talent of its class as `discountedCost` lays any discount.
  const classOffs = (talents ?? []).filter(t => (Math.trunc(Number(t?.taken)) || 0) > 0)
    .map(t => ({ rank: Math.trunc(Number(t.taken)) || 0, row: rowOf(t.className, t.identifier, t.race ?? null)?.classDiscount ?? null }))
    .filter(r => r.row?.pool && r.row.className)
    .map(r => ({ pool: r.row.pool, className: r.row.className, amount: Math.max(0, Math.trunc(evaluateExpression(String(r.row.amount ?? "rank"), { rank: r.rank }) ?? 0)), min: r.row.min ?? 1 }));
  const family = weaponFamily(weapon);
  const out = [];
  for (const { talent, rider, rank } of rows) {
    if (!rider.cost) continue;
    if (rider.form === true && form !== true) continue;
    // **AS PART OF AN ATTACK WITH A THROWN WEAPON** (04's Storm Bolt; B1): the blow's
    // own way is `thrown`; a melee or a ranged gate reads the family as before.
    if (rider.weapon === "thrown") {
      if (weapon !== "thrown") continue;
    } else if (rider.weapon && family && rider.weapon !== family) continue;
    // **A BLOW STRUCK WITH A SHIELD NEEDS ONE** (Shield Slam, D-772): with none
    // held - or one melded into a shape - the line can never hold, and is not
    // drawn (D-711 phase 2's rule for a line that can never hold).
    if (rider.needs === "shield" && shield !== true) continue;
    // **A BLOW AT A TARGET UNDER THE OPENING** (Garrote, D-773): drawn where the
    // door found the target under it, and where it could not tell (`null`: no
    // target, no fight) left for the table to tick - never drawn at a target the
    // door knows is not.
    if (rider.needs === "opening" && opening === false) continue;
    // **WHOSE POOL, WHERE TWO CLASSES HOLD ONE BY THIS NAME** (the Demon Hunter review's M2): the pool of the class
    // the row names (`classPool(className)`, the class item's id), else the first by name. A Rogue and a Demon Hunter
    // hold ONE merged Energy pool (02 §10, D-1723), so their Energy lines find one row and name no item. The line names the pool's item only where two pools share the
    // name (`poolItemId`), so `riderPlan` and `settleRiders` pay that one and every single-pool line is unchanged.
    const named = (pools ?? []).filter(p => p?.name === rider.cost.pool);
    const prefer = typeof classPool === "function" ? (classPool(talent.className) ?? null) : null;
    const pool = named.find(p => prefer && p.itemId === prefer) ?? named[0] ?? null;
    const poolItemId = named.length > 1 && pool ? (pool.itemId ?? null) : null;
    const all = rider.cost.amount === "all";
    // **FREE AGAINST THIS TARGET** (Cursed Prey at rank 2; B1): a talent's
    // `riderCost` naming this rider, its gate held - *all* is never made free.
    const freeBy = !all ? (frees.get(talent.identifier) ?? null) : null;
    // **A PRICE A RANK LOWERS** (the class talent audit's Crusader Strike: *At rank 2 it costs 3 Zeal*;
    // D-1874): the last `atRank` clause the rank reached that names `cost.amount`, else the row's.
    const rankAmount = (rider.atRank ?? []).reduce((a, cl) => (rank >= (Number(cl?.rank) || Infinity) && Number.isInteger(cl?.cost?.amount) ? cl.cost.amount : a), rider.cost.amount);
    // **A PRICE AN ASPECT SETS** (04's Wing Clip: *While you hold the Aspect of the Monkey, it costs 1 Focus*; the
    // Ranger rework): the clause's price in place of the row's, read off the Aspect held (`aspectCosts`, by identifier).
    const amountAt = !all && Number.isInteger(aspectCosts?.[talent.identifier]) ? aspectCosts[talent.identifier] : rankAmount;
    const cost = all ? null : (freeBy ? 0 : discountedCost(amountAt, rider.cost.pool, [...discounts, ...classOffs.filter(d => d.className === talent.className)]));
    const value = Math.max(0, Math.trunc(Number(pool?.value) || 0));
    // **SPEND UP TO A NUMBER** (04's Void Surge: *spend up to your tier in Void
    // Corruption*; stage 3A of the Chromatic Champion plan): a rider of `"all"` with a
    // `cap` takes what the pool holds, never more than the cap at the rank and tier.
    const cap = all && rider.cap !== undefined && rider.cap !== null
      ? Math.max(0, Math.trunc(evaluateExpression(rider.cap, { rank, tier }) ?? 0)) : null;
    const spend = all ? (cap !== null ? Math.min(value, cap) : value) : cost;
    const params = { name: talent.name, pool: rider.cost.pool, cost: cost ?? value, value };
    const isPrimed = (primed ?? []).includes(talent.identifier);
    let reason = null;
    if (!pool) reason = { key: RIDER_REFUSALS.noPool, params };
    // Paid before the blow: the round is marked as well, so this comes first.
    else if (isPrimed) reason = { key: RIDER_REFUSALS.primed, params };
    else if (rider.once === "round" && (usedThisRound ?? []).includes(talent.identifier)) reason = { key: RIDER_REFUSALS.once, params };
    else if (all && value < 1) reason = { key: RIDER_REFUSALS.empty, params };
    else if (!all && value < cost) reason = { key: RIDER_REFUSALS.short, params };
    // **A BLOW AT ONE TARGET ALONE** (02's Kill Shot: *As part of an attack against your marked target*;
    // the class talent audit, D-1872): a row's `gate`, read through the one predicate off the facts the
    // door measured - greyed in words wherever it does not hold, an unmeasured target included.
    else if (rider.gate && gateHolds(rider.gate, facts ?? {}) !== true) reason = { key: RIDER_REFUSALS.gate, params };
    out.push({
      id: `rider-${talent.identifier}`,
      identifier: talent.identifier,
      name: talent.name,
      rank,
      pool: rider.cost.pool,
      ...(poolItemId ? { poolItemId } : {}),
      all,
      cost,
      spend,
      // The most a rider of `"all"` may take (Void Surge's tier), named only where carried.
      ...(cap !== null ? { cap } : {}),
      once: rider.once ?? null,
      move: rider.move ?? null,
      // When it is paid, and what the blow is struck with (D-772).
      pays: rider.pays ?? null,
      strike: rider.strike ?? null,
      // What the blow needs (D-772, D-773), so the roll can judge it again.
      needs: rider.needs ?? null,
      // The choice it is one of, where it is (02's Plague, D-770's door; run F2).
      ...(rider.exclusive ? { exclusive: String(rider.exclusive) } : {}),
      onHit: onHitAt(rider, rank),
      // What it would do on a hit that reached every SL a clause asks for, so
      // the line can say *at SL 2, Stunned* rather than nothing.
      does: riderOutcome(rider, { hit: true, spent: spend ?? 0, rank, tier, sl: SL_CAP, abilities }),
      available: reason === null,
      primed: Boolean(pool) && isPrimed,
      reason,
      row: rider,
      // **B1's KEYS, NAMED ONLY WHERE CARRIED**: the shot spent or not (Black Arrow),
      // the throw the rider makes possible (Storm Bolt), and whose talent made it free.
      ...(rider.ammo === false ? { ammo: false } : {}),
      ...(rider.throwAs ? { throwAs: { ...rider.throwAs, identifier: talent.identifier } } : {}),
      ...(freeBy ? { freeBy } : {})
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name) || a.identifier.localeCompare(b.identifier));
}

/** The kinds a `riderCost` row frees. */
export const RIDER_COSTS = Object.freeze(["free"]);

/**
 * **WHICH RIDERS A TALENT MAKES FREE AGAINST THIS TARGET** (04's Cursed Prey at rank
 * 2: *your Jinx costs no Mana against it* - *a creature suffering a condition that
 * you or one of your totems laid*; the Legacy branches' door 17): a taken row's
 * `riderCost {riders, free, when, minRank}`, at its rank, its gate held against the
 * facts the door measured (`talent-gates.mjs#gateHolds`; never where it could not
 * tell). A map of the rider's identifier to the talent's name.
 *
 * @param {Array} talents
 * @param {object|null} facts  `{target, wield, ...}`, or null where none was measured
 * @param {Function} [rowOf]
 * @returns {Map<string, string>}
 */
export function freeRiderCosts(talents = [], facts = null, rowOf = talentEffect) {
  const out = new Map();
  if (!facts) return out;
  for (const t of talents ?? []) {
    const rank = Math.trunc(Number(t?.taken) || 0);
    if (rank < 1) continue;
    const row = rowOf(t.className, t.identifier, t.race ?? null)?.riderCost ?? null;
    if (!row || row.free !== true || rank < (Number(row.minRank) || 1)) continue;
    if (row.when && gateHolds(row.when, facts) !== true) continue;
    for (const id of row.riders ?? []) if (typeof id === "string" && id && !out.has(id)) out.set(id, t.name);
  }
  return out;
}

/**
 * **THE THROW A TICKED RIDER MAKES POSSIBLE** (04's Storm Bolt: *For this attack a
 * weapon of the hammer or mace type counts as Thrown (20 ft)*; B1): the `throwAs`
 * of the first rider line that carries one and is AVAILABLE, so the attack door
 * offers the throw only while the rider could be paid - `rollTest` then refuses
 * the throw unless that line is ticked.
 *
 * @param {Array<object>} lines  `ridersFor`'s
 * @returns {{identifier: string, types: string[], feet: number, ability: string|null}|null}
 */
export function throwAsOffer(lines = []) {
  const line = (lines ?? []).find(l => l?.throwAs && l.available === true) ?? null;
  return line ? { ...line.throwAs } : null;
}

/**
 * **WHETHER A THROW IS REFUSED FOR WANT OF ITS RIDER** (Storm Bolt's *For this
 * attack*): a blow struck by a throw `throwAsWeapon` made, whose rider is not among
 * the ones this attack pays or primed. The talent's name for the words, or null.
 *
 * @param {{throwAs?: string|null}|null} strike  the variant's own record of the throw
 * @param {string[]} paying  the rider identifiers this attack pays or primed
 * @param {Array<object>} lines  `ridersFor`'s, for the name
 * @returns {string|null}
 */
export function throwRefusedFor(strike, paying = [], lines = []) {
  const id = strike?.throwAs ?? null;
  if (!id || (paying ?? []).includes(id)) return null;
  return (lines ?? []).find(l => l?.identifier === id)?.name ?? id;
}

/**
 * **WHETHER THIS ATTACK SPENDS ITS SHOT** (04's Black Arrow: *The attack spends no
 * ammunition*; B1): false where a rider it pays or primed says `ammo: false`.
 *
 * @param {Array<{line?: object}>} paid
 */
export function spendsShot(paid = []) {
  return !(paid ?? []).some(p => p?.line?.ammo === false);
}

/**
 * **THE PAYMENT, JUDGED WHOLE BEFORE ANYTHING IS SPENT** (D-768's order).
 *
 * The ticked riders against the pools as they will stand once the roll has
 * paid what it pays first (the caller hands them in already less the called
 * shot's Momentum and the Finisher): the fixed prices in the lines' own order,
 * then each rider of `"all"` taking what is left. One that cannot pay refuses
 * the WHOLE roll with its reason, and nothing is written.
 *
 * @param {Array<object>} lines   `ridersFor`'s lines, as they stand now
 * @param {string[]} chosen       the identifiers the roller ticked
 * @param {{pools: Array<{itemId: string|null, kind: string, name: string, value: number}>}} o
 * @returns {{ok: true, paid: Array<{identifier: string, name: string, pool: string, spent: number, line: object}>,
 *   writes: Array<{itemId: string|null, kind: string, value: number}>, once: string[], move: boolean}
 *   | {ok: false, reason: {key: string, params: object}}}
 */
export function riderPlan(lines = [], chosen = [], { pools = [] } = {}) {
  const ids = [...new Set((chosen ?? []).filter(id => typeof id === "string" && id))];
  const empty = { ok: true, paid: [], writes: [], once: [], move: false };
  if (!ids.length) return empty;
  const byId = new Map((lines ?? []).map(l => [l.identifier, l]));
  for (const id of ids) {
    if (!byId.has(id)) return { ok: false, reason: { key: RIDER_REFUSALS.gone, params: { name: id } } };
  }
  const left = new Map();
  // A line naming its pool's item (`poolItemId`: two classes hold a pool by this name) is keyed by both.
  const keyOf = line => (line?.poolItemId ? `${line.pool}#${line.poolItemId}` : line?.pool);
  const poolOf = key => {
    const [name, itemId] = String(key ?? "").split("#");
    return (pools ?? []).find(p => p?.name === name && (!itemId || p.itemId === itemId)) ?? null;
  };
  const have = key => (left.has(key) ? left.get(key) : Math.max(0, Math.trunc(Number(poolOf(key)?.value) || 0)));
  const picked = (lines ?? []).filter(l => ids.includes(l.identifier));
  // **ONE OF A CHOICE** (02's Plague: *your Frost Fever or your Blood Plague*): two lines of
  // one `exclusive` group ticked together refuse the roll in words, nothing spent.
  const groups = new Map();
  for (const l of picked) if (l.exclusive) groups.set(l.exclusive, [...(groups.get(l.exclusive) ?? []), l.name]);
  for (const names of groups.values()) {
    if (names.length > 1) return { ok: false, reason: { key: RIDER_REFUSALS.exclusive, params: { name: names.join(", "), pool: "", cost: 0, value: 0 } } };
  }
  const paid = [];
  for (const line of [...picked.filter(l => !l.all), ...picked.filter(l => l.all)]) {
    if (!line.available) return { ok: false, reason: line.reason };
    const pool = poolOf(keyOf(line));
    if (!pool) return { ok: false, reason: { key: RIDER_REFUSALS.noPool, params: { name: line.name, pool: line.pool, cost: line.cost ?? 0, value: 0 } } };
    const now = have(keyOf(line));
    const spent = line.all ? (Number.isFinite(line.cap) ? Math.min(now, line.cap) : now) : line.cost;
    if (line.all && now < 1) return { ok: false, reason: { key: RIDER_REFUSALS.empty, params: { name: line.name, pool: line.pool, cost: 0, value: now } } };
    if (!line.all && now < spent) return { ok: false, reason: { key: RIDER_REFUSALS.short, params: { name: line.name, pool: line.pool, cost: spent, value: now } } };
    left.set(keyOf(line), now - spent);
    paid.push({ identifier: line.identifier, name: line.name, pool: line.pool, spent, line });
  }
  const writes = [...left.entries()].map(([name, value]) => {
    const pool = poolOf(name);
    return { itemId: pool.itemId ?? null, kind: pool.kind, value };
  });
  return {
    ok: true,
    paid,
    writes,
    once: paid.filter(p => p.line.once === "round").map(p => p.identifier).sort(),
    move: paid.some(p => p.line.move === "speed")
  };
}

/**
 * **THE PAYMENT, OFF THE POOLS AS THEY STAND WHEN IT IS MADE** (the D-770
 * review, item D). `riderPlan` judged against the pools as they stood when the
 * attack was asked for, and the writes it worked out were written after two
 * awaits - the budget's queued spend and the reveal - so a pool that moved in
 * between (a hit landing on another card, a Momentum write at the turn's
 * start) had the move written over. This settles the same picks against the
 * pools read AFTER those awaits: the fixed prices first, then *all* taking what
 * is left NOW, each pool written once from its fresh value.
 *
 * **A pool that fell below a price in between pays what it holds**, floored at
 * nothing, the Finisher's rule (*a pool that has moved since the dialog opened
 * pays what is in it*): the attack was judged payable and its Half-Action is
 * already spent, so it is never refused here (D-768). A pool that is gone pays
 * nothing. What was actually paid is what the outcome reads - Rip's Bleeding is
 * half of THAT.
 *
 * @param {{paid: Array<{identifier: string, name: string, pool: string, spent: number, line: object}>}|null} plan
 * @param {{pools: Array<{itemId: string|null, kind: string, name: string, value: number}>}} o  the pools now
 * @returns {{paid: Array<{identifier: string, name: string, pool: string, spent: number, line: object}>,
 *   writes: Array<{itemId: string|null, kind: string, value: number}>}}
 */
export function settleRiders(plan, { pools = [] } = {}) {
  // Keyed as `riderPlan` keys it: by the pool's item where the line names one (the review's M2).
  const keyOf = p => (p?.line?.poolItemId ? `${p.pool}#${p.line.poolItemId}` : p?.pool);
  const poolOf = key => {
    const [name, itemId] = String(key ?? "").split("#");
    return (pools ?? []).find(x => x?.name === name && (!itemId || x.itemId === itemId)) ?? null;
  };
  const left = new Map();
  const have = name => (left.has(name) ? left.get(name) : Math.max(0, Math.trunc(Number(poolOf(name)?.value) || 0)));
  const order = plan?.paid ?? [];
  const settled = new Map();
  for (const p of [...order.filter(x => !x.line?.all), ...order.filter(x => x.line?.all)]) {
    if (!poolOf(keyOf(p))) {
      settled.set(p, { ...p, spent: 0 });
      continue;
    }
    const now = have(keyOf(p));
    const price = Math.max(0, Math.trunc(Number(p.spent)) || 0);
    const spent = p.line?.all ? (Number.isFinite(p.line?.cap) ? Math.min(now, p.line.cap) : now) : Math.min(now, price);
    left.set(keyOf(p), now - spent);
    settled.set(p, { ...p, spent });
  }
  const writes = [...left.entries()].map(([name, value]) => {
    const pool = poolOf(name);
    return { itemId: pool.itemId ?? null, kind: pool.kind, value };
  });
  return { paid: order.map(p => settled.get(p)), writes };
}

/**
 * **THE ROUND'S RECORD OF RIDERS, WRITTEN ONCE** (D-770; the lead, 2026-10-03:
 * *"Either order"*). Pure: what `AzerothCombatant#markRoundRiders` writes, worked
 * out from the record as it stands when the queued write's turn comes.
 *
 * `riders` is every once-a-round rider spent this round - the ONE gate the
 * attack's dialog and the Combat tab's control both read; `primed` the ones
 * paid before the blow and not yet taken by an attack. A record from an older
 * round is a new round's and starts empty.
 *
 * @param {{number?: number, riders?: string[], primed?: string[]}|null} round  the combatant's `round` flag
 * @param {number} number  the fight's round now
 * @param {{mark?: string[], prime?: boolean, consume?: string[]}} [o]
 *   `mark` the riders to mark spent, `prime` whether those are paid before the
 *   blow, `consume` the primed riders an attack has just taken
 * @returns {{round: object, added: string[], changed: boolean}}  `added` the
 *   riders this write marked that were not marked before - one already there was
 *   spent by the other door first
 */
export function roundRiders(round, number, { mark = [], prime = false, consume = [] } = {}) {
  const clean = list => [...new Set((list ?? []).filter(id => typeof id === "string" && id))];
  const same = round?.number === number;
  const held = same ? clean(round?.riders) : [];
  const primedHeld = same ? clean(round?.primed) : [];
  const added = clean(mark).filter(id => !held.includes(id)).sort();
  const riders = [...new Set([...held, ...added])].sort();
  const gone = clean(consume);
  const primed = [...new Set([...primedHeld.filter(id => !gone.includes(id)), ...(prime ? added : [])])].sort();
  const changed = !same || added.length > 0 || primed.length !== primedHeld.length || primed.some(id => !primedHeld.includes(id));
  return { round: { ...(same ? round : {}), number, riders, primed }, added, changed };
}

/**
 * **WHETHER THE ROUND'S RECORD ALREADY HOLDS A ONCE-A-ROUND MARK** (the class talent
 * audit's once-a-round clauses, D-1880 to D-1887): Death Mark's free Finisher, Combat
 * Reflexes' free Riposte, Miracle's Reaction, Shadowform's line. False for a record of
 * an older round, which is a new round's.
 *
 * @param {{number?: number, once?: string[]}|null} round
 * @param {number} number
 * @param {string} key
 * @returns {boolean}
 */
export function roundHolds(round, number, key) {
  return Boolean(round) && round.number === number && typeof key === "string" && (round.once ?? []).includes(key);
}

/**
 * **A ONCE-A-ROUND MARK ON THE ROUND'S RECORD** (D-771): Savage Shift's free
 * shift (*Once a round*) and Primal Fury's further Ferocity (*Once during your
 * turn* - a combatant takes one turn a round, so the round is the turn's
 * clock). The record's `once` list, beside the riders' own, written by the
 * queued combatant door `markRoundOnce` (D-761) and read when its turn comes,
 * so two doors in flight cannot each find the mark unspent. A record from an
 * older round is a new round's and starts empty.
 *
 * @param {{number?: number, once?: string[]}|null} round  the combatant's `round` flag
 * @param {number} number  the fight's round now
 * @param {string} key
 * @returns {{round: object, added: boolean, changed: boolean}}  `added` false
 *   where the mark was already spent this round
 */
export function roundOnce(round, number, key) {
  const same = round?.number === number;
  const held = same ? [...new Set((round?.once ?? []).filter(k => typeof k === "string" && k))] : [];
  if (typeof key !== "string" || !key) return { round: { ...(same ? round : {}), number, once: held.sort() }, added: false, changed: !same };
  if (held.includes(key)) return { round: { ...round, once: held.sort() }, added: false, changed: false };
  return { round: { ...(same ? round : {}), number, once: [...held, key].sort() }, added: true, changed: true };
}

/**
 * **THE ONCE-A-ROUND MARKS A WITHDRAWN HIT SPENT, GIVEN BACK** (door 13; the lead's
 * *"Yes, take it back"* and O-171's *"No."* - a hit that gains nothing spends no once):
 * the further gains' marks the hit took (`once`) come off the round's record, and a
 * Fast weapon's point the hit had (`fast`) is had no longer, so a later hit this round
 * may take them. Only the record of the round the hit was made in: a record of a later
 * round is that round's, and nothing in it is this hit's. Written by the queued
 * combatant door `releaseRoundMarks` (D-761).
 *
 * @param {{number?: number, once?: string[], fast?: boolean}|null} round  the combatant's `round` flag
 * @param {number} number  the round the hit was made in
 * @param {{once?: string[], fast?: boolean}} [o]
 * @returns {{round: object|null, changed: boolean}}
 */
export function roundRelease(round, number, { once = [], fast = false } = {}) {
  if (!round || round.number !== number) return { round: round ?? null, changed: false };
  const freed = new Set((once ?? []).filter(k => typeof k === "string" && k));
  const held = (round.once ?? []).filter(k => typeof k === "string" && k);
  const kept = held.filter(k => !freed.has(k)).sort();
  const unFast = fast === true && round.fast === true;
  if (kept.length === held.length && !unFast) return { round, changed: false };
  return { round: { ...round, once: kept, ...(unFast ? { fast: false } : {}) }, changed: true };
}

/**
 * **THE ROUND'S WAS-STRUCK MARK** (05 §11: Rage is kept through a round in which
 * you were struck; D-627), written by the queued combatant door `markStruck`
 * (D-761) and read when its turn comes. **A record from an older round is a new
 * round's and starts empty** - the final review of D-768 to D-775 found the damage
 * door spreading a stale record under the new round's number, which re-stamped
 * last round's `once` and riders marks as this round's, and leaving a stale
 * `wasStruck` standing so this round's was never written.
 *
 * @param {{number?: number, wasStruck?: boolean}|null} round  the combatant's `round` flag
 * @param {number} number  the fight's round now
 * @returns {{round: object, changed: boolean}}
 */
export function roundStruck(round, number) {
  const same = round?.number === number;
  if (same && round.wasStruck === true) return { round, changed: false };
  return { round: { ...(same ? round : {}), number, wasStruck: true }, changed: true };
}

/**
 * **THE ROUND'S FIRST ATTACK THAT HURT** (08 §20's The Destroyer's Temper,
 * D-911): `roundStruck`'s twin, on its own key, so a blow that was no attack never
 * spends it. `first` is whether this is the round's first.
 *
 * @param {object|null} round  the combatant's round record
 * @param {number} number      the fight's round
 * @returns {{round: object, changed: boolean, first: boolean}}
 */
export function roundHurt(round, number) {
  const same = round?.number === number;
  if (same && round.hurtByAttack === true) return { round, changed: false, first: false };
  return { round: { ...(same ? round : {}), number, hurtByAttack: true }, changed: true, first: true };
}

/**
 * **WHETHER THE COMBAT TAB MAY PAY A RIDER BEFORE THE BLOW** (the lead,
 * 2026-10-03: *"Either order"*). Only a rider whose spend buys a move - the
 * thing that has to happen before the blow - and only in a fight, on the
 * character's own turn, where the attack's dialog would offer the same line
 * (`line.available`): the pool, the form and the once-a-round gate are the
 * line's own. **On the character's own turn** is the tool's (D-770): a charge
 * paid on somebody else's turn would buy a Move the turn's start takes away.
 *
 * @param {object|null} line  a `ridersFor` line
 * @param {{inFight?: boolean, onTurn?: boolean}} [o]
 * @returns {{ok: boolean, reason: {key: string, params: object}|null}}
 */
export function primeJudgement(line, { inFight = false, onTurn = false } = {}) {
  if (!line) return { ok: false, reason: { key: RIDER_REFUSALS.gone, params: { name: "" } } };
  const params = { name: line.name, pool: line.pool, cost: line.cost ?? 0, value: line.spend ?? 0 };
  if (!line.move) return { ok: false, reason: { key: RIDER_PRIME_REFUSALS.move, params } };
  if (!inFight) return { ok: false, reason: { key: RIDER_PRIME_REFUSALS.fight, params } };
  if (line.primed) return { ok: false, reason: line.reason ?? { key: RIDER_REFUSALS.primed, params } };
  if (!line.available) return { ok: false, reason: line.reason };
  if (!onTurn) return { ok: false, reason: { key: RIDER_PRIME_REFUSALS.turn, params } };
  return { ok: true, reason: null };
}

/**
 * The Combat tab's controls: one a rider that buys a move, each judged as its
 * press will be. Sorted as the lines are.
 *
 * @param {Array<object>} lines  `ridersFor`'s
 * @param {{inFight?: boolean, onTurn?: boolean}} [o]
 * @returns {Array<{line: object, ok: boolean, reason: object|null}>}
 */
export function chargeLines(lines = [], o = {}) {
  return (lines ?? []).filter(l => l?.move).map(line => ({ line, ...primeJudgement(line, o) }));
}
