/**
 * AzerothCombat and AzerothCombatant — the group-based tracker (D2 §7).
 *
 * Core assumes a per-combatant initiative order and sorts on a rolled number.
 * This system has neither: **initiative is never rolled** (D-256) and **a round
 * is played in four turn groups** (D-2529, replacing D-256's alternating sides):
 * hostile Bosses, hostile Elites, the friendly side, every other hostile, each
 * group by descending Initiative. So the sort is replaced, not merely configured.
 *
 * The arithmetic lives in `rules/initiative.mjs`; this is the Foundry wrapper.
 */

import { petrifiedRefusal } from "../rules/petrification.mjs";
// Shadowform's mark, cleared at the end of the holder's own turn (D-774).
import { SECOND_REACTION_MARK } from "../rules/signatures.mjs";
// R4's holds at 1, by regime (the class talent audit; D-1863).
import { HOLD_MARK_FLAG, holdMarked, holdReleased, lastingHoldEnds } from "../rules/blow-doors.mjs";
import { clearLightUsed } from "../effects/shadowform.mjs";
import { LUNAR_DAMAGE_FLAG, advanceLunarDamage } from "../rules/lunar-guidance.mjs";
import { iceBlockFor } from "../rules/ice-block.mjs";
import { restoreCombatEffectTracking } from "../effects/combat-effect-registry.mjs";
import {
  freshTurn, roundStartBudget,
  gainHalfActions,
  giveReaction,
  givenKept,
  grantAtOnce,
  groupOf,
  initiativeFor,
  loseTurn,
  restore,
  spend,
  turnOrder,
  withReactionBack,
  withoutReaction
} from "../rules/initiative.mjs";
import { decaysIdle, drainAtRoundEnd, fightStart, idleDecay, leaveFightPools } from "../rules/momentum.mjs";
import { TEMPO } from "../rules/tempo.mjs";
// 04's Fanaticism since the class talent audit (class agent A, D-1874): 2 Zeal per rank at a fight's start.
import { fanaticismZeal } from "../rules/audit-martial.mjs";
// 04's Second Chance: the last moment a given Reaction may be spent (stage 2b).
import { givenReactionUntil } from "../rules/chronomancer.mjs";
import { bleedTick, scorchTick, sustainLimit, upkeep } from "../rules/turn-effects.mjs";
import { sustainEntryTransferPending } from "../rules/sustain-entry-transfer.mjs";
import { buffetStacks } from "../rules/flame-buffet.mjs";
import { liftSpellEffects } from "../dice/workflows.mjs";
import { AZEROTH } from "../config.mjs";
import { reactionBarReason, reactionBarred, REACTION_BAR_REASON } from "../rules/reaction-bar.mjs";
import { elementalTurnSlots, matchingTurnSlot } from "../rules/elemental-turns.mjs";
import { MIND_CONTROL_SCHEDULE, mindControlScheduledSlots } from "../rules/mind-control-schedule.mjs";
import { prepareMindControlRound } from "../effects/mind-control-round.mjs";
import { endMindControlTurn } from "../effects/mind-control-turn-end.mjs";
import { gateHolds } from "../rules/ability-automation.mjs";
import { bondOf, boundOf, endBoundEncounter } from "./bound.mjs";
// 06 §5's departure and 06 §6's Reaction (D-694).
import { canReact, provokes } from "../rules/reactions.mjs";
import { attackSlowedFor } from "../rules/chilled.mjs";
import { despairRefusal } from "../rules/ancient-despair.mjs";
import { phaseShiftRefusal } from "../rules/phase-shift.mjs";
import { seductionRefusal } from "../effects/seduction-refusal.mjs";
import { sleepRefusal } from "../rules/dreadlord-sleep.mjs";
import { projectionRefusal } from "../rules/image-projection.mjs";
import { permittedDespairWalk } from "../effects/despair-walk-permission.mjs";
import { consumeRocketJump } from "../effects/rocket-jump-permission.mjs";
// The Warrior's turn-start Health (04's Blood Craze) and a heal Mortal Strike
// blocks (D-772).
import { fleetFootedFor, turnStartHealFor } from "../rules/class-talents.mjs";
// D-779: 04's Bracing, laid at the end of a turn without a move.
import { bracingFor } from "../rules/class-talents.mjs";
import { bracingAmount } from "../rules/class-answers.mjs";
import { layBracing } from "../effects/class-answers.mjs";
// The Mage's and the Warlock's (D-775): a Sustain held for free, and Siphon's
// Health at the turn's start.
import { SIPHON_FLAG, siphonFor, siphonHeal, upkeepFor } from "../rules/class-talents.mjs";
// 04's Fleet Footed (D-773): the Defense a walk of ten feet lays, until the
// mover's next turn.
import { layFleetFooted } from "../effects/talent-states.mjs";
import { untilNextTurn } from "../effects/durations.mjs";
import { healingAfterBlock } from "../rules/no-healing.mjs";
// Where a departure is measured from: the nearest spaces, never the centres,
// in three dimensions (D-732); and the one reading of a threatener's reach.
import { feetBetweenFootprints, footprintOf } from "../canvas/footprints.mjs";
// 07 §15's Unnatural Agility, Hunting Ground and Nether Snare at the move (D-1546, D-1550): pure reads, static.
import { dhSparesOpportunity } from "../effects/demon-hunter-sight.mjs";
import { snaredFrom } from "../rules/demon-hunter-spells.mjs";
import { reachOfActor } from "../canvas/engaged.mjs";
// 04's Relentless Advance at rank 2 in two hands (D-1017): an Opportunity Attack's reach, 5 feet further.
import { relentlessOpportunityReach } from "../effects/death-knight-talents.mjs";
// THE LEGACY BRANCHES' DOORS (B1): 02's Focus after a still turn (door 9), 04's
// Unmoved on Bracing's measure (door 26), Hold the Hall's moving provocation and
// its free Opportunity Attack (door 22), and no Reaction against the unanswered (door 14).
// Engaged is measured in the combatant's own fight, off the token documents (the B1 review).
import { engagedInFight } from "../canvas/engaged.mjs";
import { FOCUS_POOL, focusRefills, turnMoved } from "../rules/rest.mjs";
// 02's Aspect of the Cheetah (the Ranger rework): the Focus even after a move, and the loss's end.
import { aspectTurnStart, cheetahKeepsFocus } from "../effects/ranger-aspects.mjs";
import { movingProvokesFor, stoodFor } from "../rules/class-talents.mjs";
import { unansweredBy } from "../rules/reactions.mjs";
// What a turn's Half-Actions pay for in feet (05 §10, D-718), charged at core's
// measured COST so Difficult ground, a climb and a swim cost two feet a foot
// (D-757) - step by step, and never by a creature whose Speed is held at 0.
// The charge worked out whole and written once (D-761), and what the same
// judgement still allows a move to spend (D-762). On a grid a step is charged
// by the squares it enters (D-764).
import {
  MOVEMENT_UNMETERED, actionOf, askedAction, chargeMoves, creatureMoved, measuredStep, meteredFeet, movementAllowed, movementLeft, movesNeeded,
  paceFor, pacedByNature, squareFeet, stoppedBy, unmetered
} from "../rules/movement.mjs";
// Whether a creature swims by nature, and how fast (the final review of D-757).
import { movementFactsOf } from "../canvas/behaviors.mjs";
import { equipmentMovementPlan } from "../rules/equipment-travel.mjs";
import { movementLimited } from "../settings.mjs";
// Hiding ends when the fight does (D-717).
import { reveal } from "../effects/stealth.mjs";
import { manaPool } from "../rules/pools.mjs";
// A poison's minute (08 §12, D-719).
import { coatingAfter, coatingEndsWithFight, coatingExpired, coatingStartsIn } from "../rules/consumables.mjs";
import { reactionStateOf, shownWith } from "../applications/actions.mjs";
// An area that strikes at the start of a turn (D-756): the law, what the
// creature is, who it is to the caster, what the caster stands on, and the
// sweep that takes an area away when its spell has gone.
import { checksFor, hasAreaTick, holdsPoint, shapeCentre, tickFor, tickRating } from "../rules/area-ticks.mjs";
import { hasNoMind } from "../rules/voidcaller-features.mjs";
import { halfOnlyTurn } from "../rules/voidcaller-spells.mjs";
// 04's Marked by Dread: *it will not willingly come within 60 feet of you* (agent VC-B2, O-913).
import { MARKED_BY_DREAD, markedBy, markedKeepsAway } from "../rules/voidcaller-talents.mjs";
// Starweave's Slow waits on the ONE Starfall cast its Region is linked to (the spell audit; D-1710).
import { starweaveGateHolds } from "../rules/starweave.mjs";
import { spellAreaFor } from "../rules/talent-effects.mjs";
import { feetApart } from "../canvas/footprints.mjs";
// The Sovereign's leash (the plan's C7), its turn-end predicate and Sovereign Will's penalty: pure.
import { brokenLeash, leashesOn } from "../rules/leash.mjs";
// 05's *Moving through a space* and the permissions that lift it (FIXC, O-476): pure.
import { MOVE_THROUGH_REFUSALS, footprintsAlong, moveThroughOf, moveThroughRefusal } from "../rules/move-through.mjs";
import { VEIL_FLAG } from "../rules/sovereign-spells.mjs";
import { ETHEREAL_FLAG } from "../rules/spirit-realm.mjs";
import { sovereignTurnDue, sovereignWillPenalty } from "../rules/sovereign-talents.mjs";
import {
  actorOf, areaRecord, armAreas, casterTokenOn, growAreas, isDown, scenesOfFight, staleIn, sweepFightAreas, worldClock
} from "../canvas/sustained-areas.mjs";
// What an area does to a creature (D-756, D-757): the one door its damage and
// healing land through, the Resist card its Tests post, and the one reading of
// what a creature is and who it is to the caster.
import { casterTurnTests, kindsOfActor, postAreaTest, relationTo, strikeFromArea } from "../effects/area-strikes.mjs";
import { castSlForStrike, potentForStrike, recordAreaMark, recordSustainSl, strikeLanded, sustainSlForStrike } from "../effects/empower-areas.mjs";
// Damage or healing laid on the creature itself, at the start of its turn (D-770).
import { advanceAfflictionsInFight } from "../effects/affliction-clock.mjs";
import { landTicks } from "../effects/ticks.mjs";
import { advanceVekniss } from "../effects/vekniss.mjs";
import { advanceBloodpetal } from "../effects/bloodpetal.mjs";
import { advanceDredgePoison } from "../effects/dredge-poison.mjs";
import { advanceVirulentPoison } from "../effects/virulent-poison.mjs";
import { advanceFireguardBurn } from "../effects/fireguard-burn.mjs";
import { advanceFleshRot } from "../effects/flesh-rot.mjs";
import { advanceToxicPoison } from "../effects/toxic-horror.mjs";
import { advanceWildRegeneration } from "../effects/wild-regeneration.mjs";
import { advanceSentinelMending } from "../effects/sentinel-mending.mjs";
import { advanceMindFlay } from "../effects/qiraji-mind-flay-clock.mjs";
// The round's record of the riders spent and paid before the blow (D-770).
import { roundHurt, roundOnce, roundRelease, roundRiders, roundStruck } from "../rules/riders.mjs";
// Whether a creature and an area are still in the world after the turn's awaits.
import { regionInWorld, tokenInWorld } from "../canvas/in-world.mjs";
import { auraEndsAtTurn, halvedHealing } from "../rules/auras.mjs";
// Which combatant writes may leave the fight's turn alone (D-765).
import { leavesTurnAlone } from "../rules/turn-stamp.mjs";
// 02's Sprint, spent and shown (the Rogue rework, 0.20.0).
import { sprintSpent } from "../rules/rogue-rework.mjs";
import { SPRINT_CUE_OPTION } from "../rules/rdr-feature-animations.mjs";
// The budget's writes one at a time, never held behind one that does not answer
// (D-761; the final review).
import { WRITE_PATIENCE_MS, writeQueue } from "../rules/write-queue.mjs";
// THE CROSS-CLASS RULINGS (D-778): a Sustain's upkeep by its entry, Void Rift's pull
// at a turn's start, and the Test 07 gives a held or Stunned creature.
import { upkeepCost, upkeepOf } from "../rules/upkeep.mjs";
// An upkeep short of Vitae takes Health (02 §7; the San'layn and Sovereign plan's V4). Static, never a
// turn-start dynamic import (O-419's lesson).
import { afterOverflowToZero, upkeepOverflowOptions } from "../effects/sovereign-core.mjs";
import { cleanForced } from "../rules/forced-movement.mjs";
import { forceMove, forcedWords, regionCentreOf } from "../effects/forced-movement.mjs";
import { SHED_DC_FLAG, cleanShedDc, escapesDue, escapeAction } from "../rules/escapes.mjs";
// The tinker's constructs share one turn (04's The Bench; the Legacy branches' door 6).
import { constructsFor, ownAfterShared, sharedAllowance, sharedSpent, sharedTurnAfter, sharedTurnGranted, sharedTurnLeft, sharedTurnRefunded, sharedView } from "../rules/constructs.mjs";
// THE LEGACY BRANCHES' B3 (doors 10 and 25): a turn in the Spirit Realm (06 §10) - its
// Half-Actions, no Reaction, its prompt and its body held still - the one prompt
// writer and a construct's Cutting Gear (the lead's ruling). A thrall acts on its
// owner's Initiative through its bond (`bondOf`), as every bound creature does.
import { SPIRIT_REALM, realmTurnOffers } from "../rules/spirit-realm.mjs";
import { dyingNow, realmRefusalFor, realmStateFor, realmTurnText } from "../effects/spirit-realm.mjs";
// 02's Claimed, the Soulwarden's (agent SW-A): no Death Step Test while it stands.
import { claimedOfActor, claimedTurnTest } from "../rules/claimed.mjs";
import { postPrompt } from "../effects/prompts.mjs";
import { CUTTING_GEAR, holdsCuttingGear } from "../rules/escapes.mjs";
// 14 §1's Boss Actions (D-809): the points' one writer, a grip that strikes at the
// holder's turn, and a turn that passes while a creature is away or not yet arrived.
import { refreshBossPoints } from "../effects/boss-points.mjs";
import { secondsLeftAfterFight } from "../rules/fight-spans.mjs";
import { advanceBossGrips, bossRoundStart, bossTurnSkip } from "../effects/boss-doors.mjs";
// 02 §7's Command the Dead: the horde's shared turn, its lead and its surge (the Necromancer plan's door 3).
import { collapsingNow, hordeTurnFor, hordeTurnStart, leadTaken, surgeTaken } from "../effects/necromancer-horde.mjs";
// 07 §17's Contagion: whether a turn's end can meet a blight, asked before its door is imported.
import { blightCanReach } from "../rules/necromancer-spells.mjs";
import { endTurnDamageCanReach } from "../rules/end-turn-damage.mjs";
import { compelRepairDue, escapeLabelKey } from "../rules/escapes.mjs";
// The Sovereign spells' turn start, asked before its module loads (O-419; `rules/sovereign-scope.mjs`).
import { sovereignTurnStartDue } from "../rules/sovereign-scope.mjs";
// 02's Beyond Limits' spared threatener (the Demon Hunter plan's Phase 4a).
import { sparesOpportunity } from "../rules/demon-hunter-features.mjs";
// 07 §14's N'Zoth's Maw (*no creature can see, target or affect it*; VC-C3): no area ticks on a creature under the ground.
import { unreachable } from "../effects/maw-shield.mjs";

/** An area's forced move at a turn's start (07's Void Rift; D-778), off the Region's own record. */
function turnForced(region) {
  const forced = cleanForced(region?.flags?.["azeroth-rpg"]?.forced ?? null);
  return forced?.on === "turn" ? forced : null;
}

/**
 * **EVERY TURN-BUDGET WRITE THIS CLIENT MAKES FOR A COMBATANT, ONE AT A TIME**
 * (D-761; the lead, 2026-09-29: *Fix it in the system*).
 *
 * A write reads the budget, works out the next one and sends it, and until the
 * server answers, the document still holds the OLD budget. `spendMovement`
 * awaited a Half-Action for each Move and wrote the Moves paid after it, so a
 * second move whose charge began between the two read the Half-Action as spent
 * and the Move as unpaid, and paid again: two quick steps - a keyboard's on a
 * slow connection, or a 3D view's - cost two Half-Actions for ten feet. A Guard
 * or an attack spent beside a charge in flight read the budget the charge was
 * about to replace, and was lost with it.
 *
 * So the movement charge, a Half-Action or Reaction spent, a Half-Action put
 * back, Disengage's Move and a lost turn each wait for the one before them on
 * this client to have LANDED, and each reads the budget afresh when its turn
 * comes. **A turn's reset is not among them** (`resetBudget`): it is one write,
 * and it stays the turn boundary it always was. Keyed by the combatant's uuid,
 * in memory, on this client alone: the
 * charge runs on the mover's own client (`onMoveToken`), and two users writing
 * one combatant at the same moment is the table's to sort out, as it always
 * was. A task that throws hands its error to its own caller and the next task
 * still runs.
 *
 * **AND A WRITE THAT NEVER ANSWERS HOLDS THE REST FOR TEN SECONDS, NOT FOR
 * EVER** (the final review of D-761, 2026-09-30). Core's socket request has no
 * timeout and the socket.io client it ships drops a plain acknowledgement when
 * the connection closes, while core reloads only after an outage of five
 * seconds or more: a shorter blip during a budget write left that write's
 * promise pending for good, and every later charge, spend, restore and lost
 * turn for the combatant - an attack waiting on `spendAction` among them - hung
 * behind it until F5. The queue (`rules/write-queue.mjs`) waits on each write
 * for `WRITE_PATIENCE_MS` from the moment it starts, then lets the next one go
 * and says so, once, in words; the stalled write's own caller is left waiting
 * exactly as core leaves it.
 */
const budgetWrites = writeQueue({
  patienceMs: WRITE_PATIENCE_MS,
  onStall: combatant => {
    const seconds = WRITE_PATIENCE_MS / 1000;
    console.warn(`azeroth-rpg | a turn budget write for ${combatant?.uuid ?? "a combatant"} had no answer from the server in ${seconds}s; the next goes ahead without it (D-761)`);
    ui.notifications?.warn(game.i18n.format("AZEROTH.Combat.BudgetWriteStalled", { name: combatant?.name ?? "", seconds }));
  }
});

/**
 * Run a budget write after every one queued before it for this combatant has
 * landed, thrown, or gone ten seconds without an answer.
 *
 * @param {Combatant} combatant
 * @param {() => Promise<*>} task  reads the budget itself, when it runs
 * @returns {Promise<*>}  what the task returns
 */
function oneAtATime(combatant, task) {
  return budgetWrites.run(combatant?.uuid ?? combatant?.id ?? "", task, combatant);
}

export class AzerothCombatant extends Combatant {
  /**
   * **A LATE BOOKKEEPING WRITE NEVER PUTS THE TURN BACK** (D-765; the lead,
   * 2026-09-30: *Fix it*).
   *
   * Core stamps every combatant update with `combatTurn`, the index of the
   * creature whose turn it is as THIS client sees it when the write is prepared
   * (`client/documents/combatant.mjs` L249-259, 14.367); the server writes that
   * index into the fight and every client applies it with no turn event. A
   * move's charge prepared as the GM clicks Next Turn, or a turn's reset still
   * in flight when the next click lands, arrives after the turn has moved and
   * puts the tracker back on the creature before - on the 2D board too.
   *
   * So the stamp core just added is taken off a write that touches nothing but
   * the system's fight bookkeeping (the budget, the Moves paid, `acted`, the
   * round's record: `rules/turn-stamp.mjs#BOOKKEEPING_FLAGS`) AND lands on a
   * fight whose standing order is the one a set-up would make now
   * (`leavesTurnAlone`). Such a write cannot reorder the turns, so the stamp
   * only ever restated the turn, and a stale one restated the wrong turn.
   * **Everything else keeps it**: `initiative`, the `side` flag, `defeated`,
   * `hidden`, any core field, a write on a fight whose live order moved under
   * it (a mid-round Initiative change, which core re-sorts on the next
   * combatant write), and a turn the caller named itself.
   *
   * The write itself is untouched: D-761's single write and its queue run
   * exactly as before, and core's `turnEvents: false` stays on it.
   *
   * @override
   */
  static async _preUpdateOperation(documents, operation, user) {
    // A turn the CALLER named (core's `rollInitiative` with `updateTurn: false`)
    // is the caller's, and never ours to take off.
    const named = operation?.combatTurn !== undefined;
    const allowed = await super._preUpdateOperation(documents, operation, user);
    if (allowed === false || named || !operation || !("combatTurn" in operation)) return allowed;
    const combat = operation.parent ?? null;
    const standing = Array.isArray(combat?.turns) ? combat.turns.map(t => t?.id ?? null) : null;
    const live = typeof combat?._order === "function" ? combat._order() : null;
    // DELETED, never set to undefined: the server asks `"combatTurn" in operation`.
    if (leavesTurnAlone(operation.updates, { standing, live })) delete operation.combatTurn;
    else AzerothCombatant._preserveExtraSlot(operation, "update", documents);
    return allowed;
  }

  /** Core 14.367 preserves a combatant by its first occurrence. Preserve an
   * Elemental Mastery occurrence by its slot key instead when the order changes. */
  static _preserveExtraSlot(operation, kind, documents) {
    const combat = operation.parent;
    const slot = combat?.turnSlots?.[combat.turn];
    if (!slot?.extra) return;
    const copy = combat.clone();
    if (kind === "delete") for (const id of operation.ids ?? []) copy.combatants.delete(id);
    else copy.updateSource({combatants: kind === "create" ? documents.map(d => d.toObject()) : operation.updates});
    const index = matchingTurnSlot(copy._turnSlots(), slot.key);
    if (index >= 0) { operation.combatTurn = index; operation.turnEvents = false; }
  }

  static async _preCreateOperation(documents, operation, user) {
    const allowed = await super._preCreateOperation(documents, operation, user);
    if (allowed !== false) AzerothCombatant._preserveExtraSlot(operation, "create", documents);
    return allowed;
  }

  static async _preDeleteOperation(documents, operation, user) {
    const allowed = await super._preDeleteOperation(documents, operation, user);
    if (allowed !== false) AzerothCombatant._preserveExtraSlot(operation, "delete", documents);
    return allowed;
  }

  /**
   * Which side this combatant fights on. Token disposition is the honest
   * source: FRIENDLY and SECRET act with the party, HOSTILE against it, and
   * NEUTRAL is the GM's call — defaulted to hostile so a neutral creature
   * never silently joins the players' side.
   */
  get side() {
    // A GM override wins: 06 leaves a NEUTRAL creature's side to the table,
    // and a summoned ally or a turncoat mid-fight has to be movable without
    // editing its token.
    const override = this.getFlag("azeroth-rpg", "side");
    if (override === "friendly" || override === "hostile") return override;

    // The Party fights with the party whatever its token says (2026-09-06),
    // and so does a creature bound to one of them (D-643).
    const actor = this.actor;
    if (actor?.isParty) return "friendly";
    const bondOwner = actor?.getFlag?.("azeroth-rpg", "bond")?.ownerUuid;
    if (bondOwner && game.actors.get(bondOwner.split(".").pop())?.isParty) return "friendly";

    const d = this.token?.disposition ?? CONST.TOKEN_DISPOSITIONS.HOSTILE;
    return d === CONST.TOKEN_DISPOSITIONS.FRIENDLY ? "friendly" : "hostile";
  }

  /**
   * **THE TURN GROUP THIS COMBATANT ACTS IN** (D-2529): `boss`, `elite`, `players`
   * or `others`, derived from the side above and the actor's weight class through
   * `rules/initiative.mjs#groupOf` and never stored. `this.actor` is the token's
   * synthetic actor for an unlinked token, so its own weight class is read.
   */
  get group() {
    return groupOf({ side: this.side, weightClass: this.actor?.system?.weightClass ?? null });
  }

  /** Put this combatant on a side, or clear the override. */
  async setSide(side) {
    if (side === null) return this.unsetFlag("azeroth-rpg", "side");
    return this.setFlag("azeroth-rpg", "side", side);
  }

  /**
   * Initiative is DERIVED, not rolled: `10 + Dex modifier + talents`.
   * Overriding `getInitiativeRoll` would still produce a roll; this produces a
   * number and nothing else.
   */
  get derivedInitiative() {
    const system = this.actor?.system;
    if (!system) return 10;
    if (this.actor.type === "npc") {
      // A bound creature acts on its owner's Initiative (D2 §7, D-643) - and so does a
      // THRALL (04's Thrall of the Banshee: *acts on your Initiative*; the lead,
      // 2026-10-22: *"... set to bound to the player by GM"*), whose bond is its own
      // token's (`documents/bound.mjs#bondOf`), so it is this combatant's alone.
      const bond = bondOf(this.actor);
      const owner = bond?.ownerUuid ? fromUuidSync(bond.ownerUuid) : null;
      if (owner?.system?.abilities) return owner.system.initiative ?? initiativeFor({ dexMod: owner.system.abilities.dex?.mod ?? 0 });
      return system.initiative ?? 10;
    }
    // **THE MODEL'S OWN NUMBER, NOT A SECOND SUM** (2026-09-10).
    // `CharacterData#prepareDerivedData` computes `system.initiative` through
    // the same `initiativeFor`, with whatever a worn thing grants (08 §20's
    // `+N Initiative`); recomputing it here off the Dex modifier alone threw
    // that bonus away and the tracker disagreed with the sheet. The fallback
    // is for a character whose data has not been prepared.
    return system.initiative ?? initiativeFor({ dexMod: system.abilities?.dex?.mod ?? 0 });
  }

  /**
   * The turn budget: two Half-Actions plus one Reaction (D-012).
   *
   * **There is no Attack counter to build** (05 §10, D-711): each Half-Action
   * may be an Attack, so a Boss needs no exemption and the weight class no
   * longer travels with the budget. What does travel is the free Move a
   * feature grants (D-712), because only the combatant knows whether this is
   * its first turn of the fight.
   */
  get budget() {
    const own = this._ownBudget();
    // **A CONSTRUCT'S TURN IS SHARED** (04's The Bench: *between them take one
    // Half-Action and one Reaction each turn*; Remote Control's two; the Legacy
    // branches' door 6): its own budget, each Half-Action and the Reaction no more
    // than the tinker's constructs have left between them this round
    // (`rules/constructs.mjs#sharedView`). Every reader - the tracker, the movement
    // limit, a Use's refusal - reads this one view.
    const shared = this._sharedTurn();
    return shared ? sharedView(own, shared.left) : own;
  }

  async resetBudget({ ownTurn = false, roundStart = false } = {}) {
    // The turn's movement starts over with its budget (2026-09-06) - in the
    // SAME write (D-761): between the two it used to take, the limit read the
    // old turn's Half-Actions left beside no Moves paid and refused a move the
    // new turn could pay for.
    //
    // **AND NOT QUEUED** (D-761), deliberately: the reset is the turn boundary,
    // written the moment the turn's events reach it and diffed against the
    // turn as it stands then, as it always was. Queued behind a Half-Action
    // spent while the fight's first turn was still opening, it landed after
    // that spend and wiped it - three batches spend exactly then - which is a
    // turn-boundary rule the lead did not ask to change.
    // Whether this is the creature's OWN turn, for the horde's lead and surge (`_turnFacts`).
    this._azerothOwnTurn = ownTurn === true;
    const flags = { budget: freshTurn(this._turnFacts()) };
    this._azerothOwnTurn = false;
    // **A ROUND'S START REFRESHES NO REACTION** (05: *The Reaction refreshes at the start of
    // your turn*; the lead, D-915): the round's reset carries the Reaction as it stands
    // (`rules/initiative.mjs#roundStartBudget`) - the first round excepted - and only the
    // creature's own turn (`ownTurn`) or a full reset makes it fresh.
    if (roundStart && !ownTurn) flags.budget = roundStartBudget(flags.budget, this.getFlag("azeroth-rpg", "budget") ?? null, { firstRound: (this.combat?.round ?? 0) <= 1 });
    // **A REACTION GIVEN OUTLIVES THE RESET** (04's Second Chance: *which it may use until the
    // end of its next turn*; stage 2b): the ones still standing at the turn now starting.
    const kept = this._givenKept?.() ?? [];
    if (kept.length) flags.budget.given = kept;
    // **THE SECOND REACTION COMES BACK AT THIS CREATURE'S OWN TURN** (08 §20's Ten Thousand
    // Years of Practice; the lead, D-913: *"The Mage's own turn"*). The write MERGES into the
    // stored budget, so a key `freshTurn` does not name survives it: the mark stood for good
    // and the Signet gave its second Reaction once a fight (the second live pass). Cleared
    // at the turn's own reset alone, never at a round's (`_onStartRound`), where the merge
    // keeps it.
    if (ownTurn && this.getFlag("azeroth-rpg", "budget")?.[SECOND_REACTION_MARK] === true) flags.budget[SECOND_REACTION_MARK] = false;
    if (this.getFlag("azeroth-rpg", "moveHalves")) flags.moveHalves = foundry.data.operators.ForcedDeletion.create();
    // Clear on every budget reset, including a GM rewind to the same round/turn.
    if (this.getFlag("azeroth-rpg", "swimMovement")) flags.swimMovement = foundry.data.operators.ForcedDeletion.create();
    // **A HORDE CREATURE'S OWN TURN READ ITS LEAD AND ITS SURGE** (02 §7): a lead named at a cast
    // leads from this turn, and Command the Dead's surge is spent by it - each written once the
    // budget above has read it. **The budget is written FIRST** (the 4b review's S4): the reset is
    // deliberately unqueued (D-761), so no actor write may stand between the read above and this
    // update - the horde's two writes follow it.
    const hordeTurn = ownTurn && this.actor?.type === "npc" && hordeTurnFor(this.actor);
    const written = await this.update({ flags: { "azeroth-rpg": flags } });
    if (hordeTurn) {
      try {
        await leadTaken(this.actor.isToken ? (game.actors.get(this.actor.id) ?? this.actor) : this.actor);
        await surgeTaken(this.actor);
      } catch (err) {
        console.warn("azeroth-rpg | horde turn", err);
      }
    }
    return written;
  }

  /** The Reactions given that still stand at the turn now starting (04's Second Chance; stage 2b). */
  _givenKept() {
    return givenKept(this.getFlag("azeroth-rpg", "budget") ?? null, this.combat ? { round: this.combat.round, turn: this.combat.turn } : null);
  }

  /** What `freshTurn` reads off the creature: 02 §6's feature and 02 §7's free Move. */
  _turnFacts() {
    // **A TURN IN THE SPIRIT REALM** (06 §10: *Take **one Half-Action** in the Spirit
    // Realm. You cannot touch the living world*; 04's The Crossing at rank 2, *two
    // Half-Actions a turn in the Spirit Realm rather than one, there and while you are
    // Dying*; the Legacy branches' door 10): a character Dying or stepped across takes
    // the realm's Half-Actions, no Reaction and no free Move - the realm's walk is the
    // GM's, and the body does not move (`rules/spirit-realm.mjs#realmStateOf`).
    const realm = this.actor?.type === "character" ? realmStateFor(this.actor) : null;
    if (realm?.in) {
      const own = this._ownHalfActions();
      return {
        extraAttack: this._hasExtraAttack(),
        freeMove: 0,
        halfActions: Math.min(Number.isInteger(own) ? own : 2, realm.halfActions),
        reactions: realm.reactions
      };
    }
    // **THE HORDE'S SHARED TURN** (02 §7's Command the Dead: *Your lead takes its own turn. Each
    // other creature in your horde ... takes one Half-Action. It takes no Reaction unless the spell
    // that raised it says it keeps its Reaction*): off the Necromancer's `hordeLead` flag and the
    // creature's own bond (`effects/necromancer-horde.mjs#hordeTurnFor`), the surge included.
    const horde = this.actor?.type === "npc" ? hordeTurnFor(this.actor, { ownTurn: this._azerothOwnTurn === true }) : null;
    if (horde) return { extraAttack: this._hasExtraAttack(), freeMove: this._freeMoves(), halfActions: horde.halfActions, reactions: horde.reactions };
    return {
      extraAttack: this._hasExtraAttack(),
      freeMove: this._freeMoves(),
      // **THE HALF-ACTIONS A CALLED CREATURE TAKES OF ITS OWN** (04's Pocket Factory:
      // *each takes one Half-Action a turn of its own*; the Legacy branches' door 6):
      // the bond's number, else 05's two - and one where 07 §14's Voice That Breaks marked it (*takes only one
      // Half-Action on its next turn*; `rules/voidcaller-spells.mjs#halfOnlyTurn`).
      halfActions: halfOnlyTurn(this.actor?.effects ?? [], this._ownHalfActions())
    };
  }

  /** This combatant's own turn as stored, before any shared turn clamps it (door 6). */
  _ownBudget() {
    return this.getFlag("azeroth-rpg", "budget") ?? freshTurn(this._turnFacts());
  }

  /**
   * **WHY A CONSTRUCT'S SPEND WAS REFUSED, WHERE THE SHARED TURN IS WHY** (04's The
   * Bench; the Legacy branches' door 6): the shared turn's own words where the
   * construct's own budget would have paid, so the refusal says the constructs have
   * spent it between them rather than that this one has nothing left. Null where
   * nothing is shared or its own budget refuses too.
   *
   * @param {"half"|"action"|"full"|"reaction"} cost
   * @param {object} [options]  `spend`'s
   * @returns {string|null}  a lang key
   */
  _sharedRefusal(cost, options = {}) {
    if (!this._sharedTurn()) return null;
    if (!spend(this._ownBudget(), cost, { ...options, onTurn: options.onTurn ?? this.isCurrentTurn }).ok) return null;
    return cost === "reaction" ? "AZEROTH.Construct.SharedReaction" : "AZEROTH.Construct.SharedHalves";
  }

  /**
   * The Half-Actions this creature's bond gives it a turn, or null for 05's two (door 6).
   * **A CONSTRUCT WHOSE TINKER IS NOT IN THE FIGHT** (the B2 review) takes the shared
   * allowance as its own - one Half-Action, two with Remote Control - never 05's two:
   * the tinker's talents say what the constructs take between them, and one alone is
   * still between them.
   */
  _ownHalfActions() {
    const bond = this.actor?.type === "npc" ? bondOf(this.actor) : null;
    const n = bond?.halfActions;
    if (Number.isInteger(n)) return n;
    if (bond?.kind === "construct" && bond.ownerUuid && !this._sharedOwner()) {
      let tinker = null;
      try {
        tinker = fromUuidSync(bond.ownerUuid);
      } catch {
        tinker = null;
      }
      return sharedAllowance(constructsFor(tinker?.takenTalents?.() ?? [], { tier: tinker?.system?.tier ?? 1 })).halfActions;
    }
    return null;
  }

  /** The tinker's combatant in this fight, for a construct; null otherwise (door 6). */
  _sharedOwner() {
    const actor = this.actor ?? null;
    if (actor?.type !== "npc") return null;
    const bond = bondOf(actor);
    if (bond?.kind !== "construct" || !bond.ownerUuid) return null;
    const fight = this.combat ?? this.parent ?? null;
    if (!fight?.combatants) return null;
    const ownerId = String(bond.ownerUuid).split(".").pop();
    return fight.combatants.find(c => c.actorId === ownerId) ?? null;
  }

  /**
   * **THE SHARED TURN THIS COMBATANT SPENDS FROM** (04's The Bench; the Legacy
   * branches' door 6): for a construct whose tinker fights in this same fight, the
   * tinker's combatant, the allowance the tinker's talents give (`sharedAllowance`:
   * one Half-Action and one Reaction, Remote Control's two) and what is left of it
   * this round. Null for anything else - and for a construct whose tinker is not in
   * the fight, which then spends its own turn alone (MY READING, for the lead).
   *
   * @returns {{owner: Combatant, allowance: {halfActions: number, reactions: number}, left: {halfActions: number, reactions: number}}|null}
   */
  _sharedTurn() {
    const owner = this._sharedOwner();
    if (!owner) return null;
    const tinker = owner.actor ?? null;
    const allowance = sharedAllowance(constructsFor(tinker?.takenTalents?.() ?? [], { tier: tinker?.system?.tier ?? 1 }));
    // The record standing since the tinker's own turn began (the B2 review): no round key.
    return { owner, allowance, left: sharedTurnLeft(owner.getFlag("azeroth-rpg", "constructTurn") ?? null, allowance) };
  }

  /**
   * **WHAT A CONSTRUCT'S SPEND TOOK OF THE SHARED TURN, RECORDED FIRST** (door 6):
   * the Half-Actions and the Reaction between the view the spend was judged on and
   * the one it would write, handed to the tinker's own queued door
   * (`spendConstructTurn`), which reads the record when its turn comes - so two
   * constructs spending at once cannot both take the last Half-Action. Answers the
   * tinker's verdict, or null where nothing is shared or nothing was taken. A
   * different combatant's queue, so it never waits on this one's (D-761).
   *
   * @param {object} before  the view the spend was judged on
   * @param {object} after   what the spend would write
   * @param {{force?: boolean}} [o]
   */
  async _spendShared(before, after, { force = false } = {}) {
    const shared = this._sharedTurn();
    if (!shared) return null;
    const spent = sharedSpent(before, after);
    if (!spent.halves && !spent.reactions) return null;
    // **A RECORD THIS CLIENT CANNOT WRITE REFUSES THE SPEND IN WORDS** (the B2 review):
    // it went through unrecorded, so a second construct could take the same Half-Action.
    // A walk already made (`force`) cannot be refused, and is left unrecorded as before.
    if (!shared.owner.isOwner) return force ? null : { ok: false, record: null, refusal: "AZEROTH.Construct.SharedNotYours" };
    return shared.owner.spendConstructTurn(spent, { allowance: shared.allowance, force });
  }

  /**
   * **WHAT THE TINKER'S CONSTRUCTS HAVE SPENT OF THEIR SHARED TURN** (04's The
   * Bench; the Legacy branches' door 6): the round's record on THIS - the tinker's -
   * combatant (`constructTurn`, one of `turn-stamp.mjs#BOOKKEEPING_FLAGS`), queued
   * with this combatant's other bookkeeping (D-761) and read when its turn comes.
   * Refused, with nothing written, past the allowance - unless `force`, a walk
   * already made.
   *
   * @param {{halves?: number, reactions?: number}} spent
   * @param {{allowance?: {halfActions: number, reactions: number}|null, force?: boolean}} [o]
   * @returns {Promise<{ok: boolean, record: object, refusal: string|null}>}
   */
  async spendConstructTurn({ halves = 0, reactions = 0 } = {}, { allowance = null, force = false } = {}) {
    return oneAtATime(this, async () => {
      const next = sharedTurnAfter(this.getFlag("azeroth-rpg", "constructTurn") ?? null, this.combat?.round ?? 0, { halves, reactions }, allowance ?? sharedAllowance({}), { force });
      if (!next.ok) return next;
      await this.setFlag("azeroth-rpg", "constructTurn", next.record);
      return next;
    });
  }

  /**
   * **ONE MORE HALF-ACTION ON THE SHARED TURN** (04's Remote Control at rank 2: *one
   * of your constructs within 60 feet takes a Half-Action at once*; door 6), on this -
   * the tinker's - combatant's record, queued like the rest. The construct's own
   * Half-Action is its own door's (`grantHalfActions`).
   *
   * @param {number} [n]
   */
  async grantConstructHalf(n = 1) {
    return oneAtATime(this, async () => {
      const record = sharedTurnGranted(this.getFlag("azeroth-rpg", "constructTurn") ?? null, this.combat?.round ?? 0, n);
      await this.setFlag("azeroth-rpg", "constructTurn", record);
      return record;
    });
  }

  /**
   * **THE SHARED TURN STARTS OVER WITH THE TINKER'S OWN** (04's The Bench: *between them
   * take one Half-Action and one Reaction each turn*; the B2 review): this - the tinker's
   * - combatant's record cleared as its turn begins (`AzerothCombat#_onStartTurn`),
   * queued behind any construct's spend still landing, so that spend counts against the
   * turn it was made in. Answers whether a record went.
   *
   * @returns {Promise<{reset: boolean}>}
   */
  async resetConstructTurn() {
    return oneAtATime(this, async () => {
      if (this.getFlag("azeroth-rpg", "constructTurn") === undefined) return { reset: false };
      await this.unsetFlag("azeroth-rpg", "constructTurn");
      return { reset: true };
    });
  }

  /**
   * **A CONSTRUCT'S SPEND GIVEN BACK ON THE SHARED TURN** (the B2 review): the GM's undo
   * (`restoreAction`) on a construct puts its Half-Action or its Reaction back on this -
   * the tinker's - record as well, queued like the rest.
   *
   * @param {{halves?: number, reactions?: number}} refunded
   * @returns {Promise<object|null>}  the record as it stands
   */
  async refundConstructTurn(refunded = {}) {
    return oneAtATime(this, async () => {
      const record = sharedTurnRefunded(this.getFlag("azeroth-rpg", "constructTurn") ?? null, refunded);
      if (record) await this.setFlag("azeroth-rpg", "constructTurn", record);
      return record;
    });
  }

  /**
   * Moves this turn that cost no Half-Action (02 §7's Sprint, D-712):
   * *on your first turn of a fight you may Move once without spending a
   * Half-Action.*
   *
   * **The first turn is the one before `acted` is set** — the flag lands at
   * `_onEndTurn` and `_leaveFight` clears it with the rest — so this is true
   * for exactly one turn of each fight, and the assumption the lead may
   * overturn is that a Sprint unspent is a Sprint lost.
   *
   * The number comes off the FEATURES the actor holds, never off a class
   * name: `rules/class-features.mjs` stamps `freeMove` and the sync writes it,
   * so a talent that ever grants one is read here without a second branch.
   */
  _freeMoves() {
    if (this.getFlag("azeroth-rpg", "acted") === true) return 0;
    let most = 0;
    for (const item of this.actor?.items ?? []) {
      if (item.type !== "feature") continue;
      const n = Math.trunc(Number(item.system?.freeMove ?? 0)) || 0;
      if (n > most) most = n;
    }
    return most;
  }

  /**
   * A token's movement spends the turn's Half-Actions (06 §6; the lead,
   * 2026-09-06): the first Speed's worth of feet this turn is one Move, the
   * next another. Read off core's movement history, which it clears at the
   * start of each turn (verified at 14.367:
   * Combat#_clearMovementHistoryOnStartTurn), so the distance is the turn's
   * whole and not this drag's alone. Only on the mover's own turn, and only on
   * the moving user's client.
   *
   * **THE DRAG ITSELF IS REFUSED NOW** (D-718): `onPreMoveToken` below stops a
   * move the budget cannot pay for before it happens, so the warning here is
   * the backstop for a move that got through - the world setting off, a forced
   * move, a drag the pre-hook did not see - and not the rule any more.
   *
   * **THE PACE IS THE MOVE'S OWN** (14 §1, D-718): a creature that flies has
   * two, and v14 names which one is being used on every waypoint, so
   * `rules/movement.mjs#paceFor` reads it off the movement rather than off a
   * guess. A ground Speed of 30 charged a dragon two Half-Actions for one beat
   * of its wings before this.
   *
   * **THE FEET ARE CORE'S COST, NOT ITS DISTANCE** (D-757): 05 §10 charges two
   * feet for every one crossed on Difficult ground, and a climb, a swim and a
   * crawl the same. `rules/movement.mjs#meteredFeet` reads core's measured
   * `cost` STEP BY STEP (`movementSteps`, the final review of D-757), and **on a
   * grid a step is the squares it enters** (D-764; the lead: *squares entered*):
   * a step inside one square is free, drawn or not, and where core measured no
   * cost (an unrendered token, a waypoint recorded with no cost) the squares
   * entered are charged at the scene's grid distance, never the distance walked.
   * A gridless scene has no squares and is charged the distance, as before.
   *
   * **A pace brought to 0 buys nothing** (the final review of D-757): an
   * Entangled creature's move that got past the limit - the world setting off -
   * is said and charged nothing, since no Move carries it a foot. A creature
   * with no pace by nature (a totem) is charged nothing and told nothing.
   *
   * **ONE CHARGE AT A TIME, WRITTEN ONCE** (D-761; the lead, 2026-09-29: *Fix
   * it in the system*). The move is measured now, at its own pace, off the
   * movement core handed over; what it costs is worked out when the charge
   * before it on this client has landed (`oneAtATime`), off the budget and the
   * Moves paid as they are THEN, and the two are written in one update. The
   * turn's history is inside every move's own `meteredFeet`, so a second
   * overlapping move owes only what the whole walk needs beyond what the first
   * paid, and two quick steps of ten feet cost one Half-Action, not two.
   *
   * @param {TokenMovementOperation} movement
   * @returns {Promise<number|null>}  the Moves the turn has paid for once this
   *   move is charged; null for a creature with no pace by nature
   */
  async spendMovement(movement) {
    const actor = this.actor;
    if (!this._pacedByNature()) return null;
    const speed = this._pace(movement);
    const steps = movementSteps(this.token, movement);
    let movementPlan = this._equipmentMovementPlan(movement, steps);
    let total = movementPlan.feet;
    const charged = await oneAtATime(this, async () => {
      movementPlan = this._equipmentMovementPlan(movement, steps);
      total = movementPlan.feet;
      const paid = this.getFlag("azeroth-rpg", "moveHalves") ?? 0;
      if (!(speed > 0)) {
        if (total > 0) ui.notifications?.warn(game.i18n.format("AZEROTH.Combat.MovedPast", { name: actor.name, feet: Math.round(total), speed: 0 }));
        return paid;
      }
      // **THE CEILING IS THE ONE THE LIMIT USES** (D-718), so a drag the rule
      // allows is a drag the budget pays for. It was a flat two, which is 05
      // §10's Half-Actions and not the count of MOVES a turn can hold: 02 §7's
      // Sprint adds one that costs no Half-Action, so a Rogue's first turn holds
      // three - and a flat two charged two of them and left the third free.
      const needed = movesNeeded({ spent: total, pace: speed, halves: this.movementVerdict(movement, steps).halves });
      // `isMove` inside `chargeMoves` is what lets Sprint's free Move pay for the
      // first one (D-712); without it the free Move on the budget would be
      // written and never read.
      // The view the charge is judged on, read once more for the shared turn's
      // record (door 6) - nothing is awaited between the two reads.
      const before = this.budget;
      const charge = chargeMoves(this.budget, { paid, needed, onTurn: this.isCurrentTurn });
      const movementLedger={round:this.parent.round,turn:this.parent.turn,...movementPlan.ledger};
      if (charge.refusal) ui.notifications?.warn(game.i18n.format(charge.refusal.reason, charge.refusal.params ?? {}));
      // A fight ended under the move has no budget left to write to.
      if (charge.paid !== paid && this.parent?.combatants?.has(this.id) && game.combats?.has(this.parent.id)) {
        // A construct's walk is the shared turn's too (door 6), recorded whatever is
        // left: the walk is made, and the limit before it is the rule.
        await this._spendShared(before, charge.budget, { force: true });
        // The walk's Half-Actions off the construct's own budget, the view the clamp (B8b).
        if (this._sharedTurn()) charge.budget = ownAfterShared(this._ownBudget(), before, charge.budget);
        // **SPRINT'S MOVE PLAYS ON THE WRITE THAT SPENDS IT** (02's Sprint; `rules/rdr-feature-animations.mjs`): the
        // cue rides this update's options to every client's `updateCombatant` hook.
        const sprinted = sprintSpent({ sprint: this._freeMoves(), paid, before, after: charge.budget });
        await this.update({ flags: { "azeroth-rpg": { budget: charge.budget, moveHalves: charge.paid,
          swimMovement:movementLedger } } }, sprinted ? { [SPRINT_CUE_OPTION]: { sceneId: this.sceneId ?? null, tokenId: this.tokenId ?? null } } : {});
      } else if (movementPlan.ledger && this.parent?.combatants?.has(this.id) && game.combats?.has(this.parent.id)) {
        await this.setFlag('azeroth-rpg','swimMovement',movementLedger);
      }
      if (total > speed * Math.max(charge.paid, 1) && charge.paid < needed) {
        ui.notifications?.warn(game.i18n.format("AZEROTH.Combat.MovedPast", { name: actor.name, feet: Math.round(total), speed }));
      }
      return charge.paid;
    });
    // **04's FLEET FOOTED** (*While you have moved at least 10 feet this turn,
    // your Defense rises by 1 per rank until your next turn*; D-773): the turn's
    // metered feet, on the mover's own actor, AFTER the queue has answered (the
    // architect's review): the budget's queue holds budget writes alone, and an
    // actor write awaited inside it held every later spend behind it.
    // `layFleetFooted` keeps two walks landing together from laying two.
    if (this.isCurrentTurn && actor?.type === "character" && actor.isOwner) {
      const fleet = fleetFootedFor(actor.takenTalents?.() ?? [], { feet: meteredFeet(movement, steps) });
      if (fleet) await layFleetFooted(actor, { defense: fleet.defense, name: fleet.name, span: untilNextTurn(actor) });
      // **04's LEAPING STRIKE** (the Witch Hunter's Cat: *When you have moved at least 10 feet this turn, your next
      // attack this turn deals 1 more damage per rank*; the Witch Hunter plan's wave 2b): the same metered feet, after the
      // queue has answered, laid as a promise to the next attack (`effects/witch-hunter-talents.mjs#layLeapingStrike`).
      if (actor.items?.some?.(i => i.type === "class" && i.system?.identifier === "witch-hunter")) {
        const { layLeapingStrike } = await import("../effects/witch-hunter-talents.mjs");
        await layLeapingStrike(actor, { combatant: this, feet: meteredFeet(movement, steps) });
      }
    }
    return charged;
  }

  /**
   * The pace this move is made at (05 §10, 14 §1; D-718): the ground Speed, or
   * the flying one where the move's own action says `fly` and the creature has
   * one. A character's `system.flyingSpeed` is stored and nullable; a
   * creature's is derived from its tier (`rules/size.mjs#flyingPace`).
   *
   * **And the swimming one** (the final review of D-757): a creature that swims
   * at its Speed or twice it (`movementFactsOf`'s `swims`) swims at that, off
   * the Speed as it stands now. **Nothing at all** while Entangled or Prone
   * hold its Speed at 0 (A1; `rules/movement.mjs#STOPPING_CONDITIONS`), on the
   * ground, in the air or in the water.
   * @param {object} movement
   */
  _pace(movement) {
    const actor = this.actor ?? null;
    const system = actor?.system ?? {};
    return paceFor({
      speed: system.speed ?? 0,
      flyingSpeed: system.flyingSpeed ?? null,
      swims: movementFactsOf(actor).swims,
      aquaticOnly: movementFactsOf(actor).aquaticOnly,
      // **THE BODY IN THE SPIRIT REALM DOES NOT MOVE** (06 §9; the B3 review): a Dying
      // character at 0 by Bleeding, a tick or the sheet is never Prone, and walked on
      // the realm's Half-Action. Its pace is held at 0 as Prone's is, so the limit
      // refuses every foot (`movementAllowed`'s `stopped`); The Crossing's Speed 0 says
      // the same for a body stepped across.
      stopped: stoppedBy(actor?.statuses ?? []) || (actor?.type === "character" && realmStateFor(actor).in === true)
    }, actionOf(movement));
  }

  /**
   * Whether this creature has a pace by its own nature: its race's or its
   * block's Speed (`rules/movement.mjs#pacedByNature`). A totem has none and
   * is never judged; a creature brought to 0 has one and cannot use it.
   */
  _pacedByNature() {
    return pacedByNature(this.actor?.system?.speedParts ?? []);
  }

  /**
   * Whether the turn's Half-Actions pay for this drag (05 §10, D-718).
   *
   * The judgement is `rules/movement.mjs#movementAllowed` and this only reads
   * the state: what moving has already cost this turn, what the budget still
   * holds, 02 §7's free Move, and whether the creature has a pace by nature.
   * @param {object} movement
   * @param {object|null} [steps]  `movementSteps`, where the caller measured them already
   */
  movementVerdict(movement, steps = movementSteps(this.token, movement)) {
    return movementAllowed(this._movementFacts(movement, steps));
  }

  /**
   * **WHAT THE LIMIT JUDGES A MOVE BY** (05 §10; D-718, D-757): the feet the
   * turn has spent with this move included, the pace the move is made at, and
   * the Moves the turn holds - paid, still in the budget, and free.
   *
   * The one gathering both the verdict and the feet-left door read
   * (`remainingMovement`, D-762), so the two cannot judge different turns. The
   * budget and the Moves paid are written in ONE update (D-761), so no read
   * here sees a Half-Action spent beside a Move not yet paid for.
   *
   * @param {object} movement
   * @param {object|null} steps  `movementSteps`, or null to meter each section whole
   */
  _movementFacts(movement, steps) {
    const budget = this.budget;
    return {
      // The feet of movement SPENT, at core's cost (D-757), never the distance.
      distance: this._equipmentMovementFeet(movement, steps),
      pace: this._pace(movement),
      unpaced: !this._pacedByNature(),
      paid: this.getFlag("azeroth-rpg", "moveHalves") ?? 0,
      halfActionsLeft: budget.halfActions ?? 0,
      freeMove: budget.freeMove ?? 0
    };
  }

  _equipmentMovementFeet(movement,steps){
    return this._equipmentMovementPlan(movement,steps).feet;
  }
  _equipmentMovementPlan(movement,steps){
    const saved=this.getFlag('azeroth-rpg','swimMovement');
    const ledger=saved?.round===this.parent?.round&&saved?.turn===this.parent?.turn?saved:null;
    return equipmentMovementPlan(movement,steps,{pace:this._pace(movement),groundSpeed:this.actor?.system?.speed??0,effects:this.actor?.effects??[],now:game.time?.worldTime??0,ledger});
  }

  /** Whether the fight is standing on this combatant's turn right now. */
  get isCurrentTurn() {
    const current = this.combat?.combatant ?? null;
    return Boolean(current) && current.id === this.id;
  }

  /**
   * Spend from the budget, refusing with a reason rather than silently.
   *
   * **The rule returns an i18n key and its params** (D-711); this is where they
   * become a sentence. They were raw English toasts until then, which is a
   * hardcoded user-facing string in the one place the reader always sees.
   *
   * **WHOSE TURN IT IS COMES FROM HERE** (06 §1). The budget is pure and knows
   * only what it is handed, and the one thing on it that outlives the turn is
   * the fact an Attack was made - so an Off-Hand Attack pressed from an old
   * card rode a blow struck two turns ago until the combatant said which turn
   * this is. A caller may override it, and nothing does.
   *
   * **AFTER EVERY WRITE QUEUED BEFORE IT** (D-761): the budget is read when the
   * spend's turn comes, so a Guard beside a move whose charge is still landing
   * spends off what the charge left rather than off what it replaced.
   *
   * @param {"half"|"action"|"full"|"reaction"} cost
   */
  async spendAction(cost, options = {}) {
    return oneAtATime(this, async () => {
      const before = this.budget;
      if (iceBlockFor(this.actor)) {
        const reason = "AZEROTH.IceBlock.Protected";
        ui.notifications?.warn(game.i18n.localize(reason));
        return { ok: false, reason, params: {}, budget: before };
      }
      if (cost === "reaction" && reactionBarred(this.actor)) {
        const reason = reactionBarReason(this.actor) ?? REACTION_BAR_REASON;
        ui.notifications?.warn(game.i18n.format(reason, { name: this.actor?.name ?? "" }));
        return { ok: false, reason, params: { name: this.actor?.name ?? "" }, budget: before };
      }
      const projection = projectionRefusal(this.actor, "action");
      if (projection) {
        ui.notifications?.warn(game.i18n.localize(projection));
        return { ok: false, reason: projection, params: {}, budget: before };
      }
      const sleeping = sleepRefusal(this.actor, "action");
      if (sleeping) {
        ui.notifications?.warn(game.i18n.localize(sleeping));
        return { ok: false, reason: sleeping, params: {}, budget: before };
      }
      const despair = despairRefusal(this.actor, "action");
      if (despair) {
        ui.notifications?.warn(game.i18n.localize(despair));
        return { ok: false, reason: despair, params: {}, budget: before };
      }
      const phaseShift = phaseShiftRefusal(this.actor, "action");
      if (phaseShift) {
        ui.notifications?.warn(game.i18n.localize(phaseShift));
        return { ok: false, reason: phaseShift, params: {}, budget: before };
      }
      const seduction = seductionRefusal(this.actor, "action");
      if (seduction) {
        ui.notifications?.warn(game.i18n.localize(seduction));
        return { ok: false, reason: seduction, params: {}, budget: before };
      }
      // The fight's moment, for a Reaction given that may have lapsed (04's Second Chance; stage 2b).
      options = { now: this.combat ? { round: this.combat.round, turn: this.combat.turn } : null, ...options };
      const result = spend(before, cost, { ...options, attackSlowed: attackSlowedFor(this.actor, options), onTurn: options.onTurn ?? this.isCurrentTurn });
      if (!result.ok) {
        // A construct the SHARED turn refuses says so (door 6).
        const sharedWhy = this._sharedRefusal(cost, options);
        if (sharedWhy) {
          const params = { name: this.name ?? "" };
          ui.notifications?.warn(game.i18n.format(sharedWhy, params));
          return { ...result, reason: sharedWhy, params };
        }
        ui.notifications?.warn(game.i18n.format(result.reason, result.params ?? {}));
        return result;
      }
      // **A CONSTRUCT SPENDS THE SHARED TURN FIRST** (04's The Bench; the Legacy
      // branches' door 6): refused here, with nothing written, where another of the
      // tinker's constructs took it meanwhile.
      const shared = await this._spendShared(before, result.budget);
      if (shared && !shared.ok) {
        const params = { name: this.name ?? "" };
        ui.notifications?.warn(game.i18n.format(shared.refusal, params));
        return { ok: false, reason: shared.refusal, params, budget: before };
      }
      // **THE VIEW IS THE CLAMP, NEVER THE STORE** (door 6; B8b): a construct's spend
      // comes off its own budget, or a Half-Action granted later reaches nothing.
      if (this._sharedTurn()) result.budget = ownAfterShared(this._ownBudget(), before, result.budget);
      // Carry the cause with the same write. A decreased budget can also be
      // an enemy taking a Reaction; channel interruption needs an actual spend.
      await this.update({ "flags.azeroth-rpg.budget": result.budget }, { azerothActionSpent: cost });
      return result;
    });
  }

  /**
   * **A HALF-ACTION PAID AS A MOVE, BEFORE THE WALK IT BUYS** (05, D-694):
   * Disengage's. The budget and the Moves paid are written in ONE update
   * (D-761), queued with every other budget write, so the limit never reads
   * the Half-Action spent and the Move unpaid.
   *
   * **The Move is counted whatever the turn already holds** (D-761). It was
   * capped at 05 §10's two, which is D-718's flat two in a second writer: a
   * Sprinting Rogue who had walked sixty feet and then Disengaged paid a
   * Half-Action for a Move the count dropped, and could not take the step the
   * Disengage bought. `paid + halfActionsLeft + freeMove` is the turn's Moves
   * and a Move bought with a Half-Action moves one from the second to the first.
   *
   * @returns {Promise<{ok: boolean, reason: string|null, params: object|null, budget: object}>}
   */
  async spendMoveAction() {
    return oneAtATime(this, async () => {
      const before = this.budget;
      if (iceBlockFor(this.actor)) {
        const reason = "AZEROTH.IceBlock.Protected";
        ui.notifications?.warn(game.i18n.localize(reason));
        return { ok: false, reason, params: {}, budget: before };
      }
      const projection = projectionRefusal(this.actor, "move");
      if (projection) {
        ui.notifications?.warn(game.i18n.localize(projection));
        return { ok: false, reason: projection, params: {}, budget: before };
      }
      const sleeping = sleepRefusal(this.actor, "action");
      if (sleeping) {
        ui.notifications?.warn(game.i18n.localize(sleeping));
        return { ok: false, reason: sleeping, params: {}, budget: before };
      }
      const despair = despairRefusal(this.actor, "action");
      if (despair) {
        ui.notifications?.warn(game.i18n.localize(despair));
        return { ok: false, reason: despair, params: {}, budget: before };
      }
      const phaseShift = phaseShiftRefusal(this.actor, "movement");
      if (phaseShift) {
        ui.notifications?.warn(game.i18n.localize(phaseShift));
        return { ok: false, reason: phaseShift, params: {}, budget: before };
      }
      const result = spend(before, "half", { onTurn: this.isCurrentTurn });
      if (!result.ok) {
        const sharedWhy = this._sharedRefusal("half");
        if (sharedWhy) {
          const params = { name: this.name ?? "" };
          ui.notifications?.warn(game.i18n.format(sharedWhy, params));
          return { ...result, reason: sharedWhy, params };
        }
        ui.notifications?.warn(game.i18n.format(result.reason, result.params ?? {}));
        return result;
      }
      // A construct's Disengage spends the shared turn first (door 6).
      const shared = await this._spendShared(before, result.budget);
      if (shared && !shared.ok) {
        const params = { name: this.name ?? "" };
        ui.notifications?.warn(game.i18n.format(shared.refusal, params));
        return { ok: false, reason: shared.refusal, params, budget: before };
      }
      // And off its own budget, the view being the clamp (door 6; B8b).
      if (this._sharedTurn()) result.budget = ownAfterShared(this._ownBudget(), before, result.budget);
      const paid = this.getFlag("azeroth-rpg", "moveHalves") ?? 0;
      await this.update({ flags: { "azeroth-rpg": { budget: result.budget, moveHalves: paid + 1 } } });
      return result;
    });
  }

  /**
   * **THE REST OF THE TURN LOST** (07's area Tests, D-757): every Half-Action
   * and free Move gone, the Reaction kept (`rules/initiative.mjs#loseTurn`).
   * Queued with every other budget write (D-761).
   */
  async loseTurn() {
    return oneAtATime(this, () => this.setFlag("azeroth-rpg", "budget", loseTurn(this.budget)));
  }

  /**
   * **ONE MOVE THIS TURN THAT COSTS NO HALF-ACTION** (04's Feral Charge, D-770):
   * *spend 2 Ferocity to move up to your Speed*, granted when the attack that
   * paid for it rolls. D-712's door - the `freeMove` 02 §7's Sprint carries - so
   * the walk is charged, metered and judged as every walk is, and the turn's
   * reset takes an unspent one away with the turn. Queued with every other
   * budget write and read when its turn comes (D-761).
   *
   * @param {number} [n]
   */
  async grantFreeMove(n = 1) {
    return oneAtATime(this, async () => {
      const budget = this.budget;
      const held = Math.max(0, Math.trunc(Number(budget?.freeMove)) || 0);
      return this.setFlag("azeroth-rpg", "budget", { ...budget, freeMove: held + Math.max(0, Math.trunc(Number(n)) || 0) });
    });
  }

  /**
   * **A HALF-ACTION GAINED** (04's Rampage: *When an attack or effect of yours
   * reduces a target to 0 Health, gain a Half-Action*; Follow Through at rank 2;
   * D-772). The talent's own, not the GM's undo (`restoreAction`), so it is
   * anybody's to write who owns the combatant and it may take the turn past two
   * (`rules/initiative.mjs#gainHalfActions`); the turn's reset takes an unspent
   * one away. Queued with every other budget write and read when its turn comes
   * (D-761): the combatant's eighth budget door.
   *
   * `uncapped` is Master of Hours' own stack and gifts, which no cap of six binds (D-877).
   *
   * @param {number} [n]
   * @param {{uncapped?: boolean}} [o]
   */
  async grantHalfActions(n = 1, { uncapped = false } = {}) {
    return oneAtATime(this, async () => this.setFlag("azeroth-rpg", "budget", gainHalfActions(this.budget, n, uncapped ? { cap: null } : {})));
  }

  /**
   * **A HALF-ACTION GIVEN TO BE TAKEN AT ONCE** (the lead: *"Refuse off-turn
   * Half-Actions"*): 04's Remote Control's *one of your constructs takes a Half-Action
   * at once*, and the Half-Action 05's Ready paid for, handed back when the trigger's
   * Reaction is spent - each the one a door may spend outside this creature's own turn
   * (`rules/initiative.mjs#grantAtOnce`). Off the creature's OWN budget, which a
   * construct's shared view is clamped from (door 6, B8b). Queued with every other
   * budget write and read when its turn comes (D-761): the combatant's eleventh budget
   * door.
   *
   * @param {number} [n]
   */
  async grantAtOnce(n = 1) {
    return oneAtATime(this, async () => this.setFlag("azeroth-rpg", "budget", grantAtOnce(this._ownBudget(), n)));
  }

  /**
   * **A REACTION GIVEN, HELD UNTIL THE END OF THE CREATURE'S NEXT TURN** (04's Second Chance:
   * *An ally within 30 feet gains an extra Reaction, which it may use until the end of its
   * next turn*; the plan's door 9). The last moment it may be spent is worked out off the
   * fight as it stands when the write's turn comes (`chronomancer.mjs#givenReactionUntil`),
   * written on the budget (`rules/initiative.mjs#giveReaction`), kept through the turn's
   * reset and spent before the creature's own Reaction. Queued with every other budget write
   * (D-761): the combatant's twelfth budget door. `restoreAction` stays the GM's undo.
   *
   * @returns {Promise<{given: boolean, until: object|null}>}
   */
  async giveReaction() {
    return oneAtATime(this, async () => {
      const fight = this.combat ?? null;
      if (!fight?.started) return { given: false, until: null };
      const allyTurn = fight.turns.findIndex(c => c.id === this.id);
      if (allyTurn < 0) return { given: false, until: null };
      const until = givenReactionUntil({ round: fight.round, turn: fight.turn ?? 0, allyTurn });
      await this.setFlag("azeroth-rpg", "budget", giveReaction(this.budget, until));
      return { given: true, until };
    });
  }

  /**
   * **THE REACTION LOST** (04's Concussive Shot at rank 2, Waylay, Paralytic;
   * D-773): the one this combatant holds, spent, and nothing else
   * (`rules/initiative.mjs#withoutReaction`). 06 §6's Reaction refreshes at the
   * start of the creature's own turn, so the loss holds until then. Queued with
   * every other budget write and read when its turn comes (D-761): the
   * combatant's ninth budget door. Answers whether a Reaction went.
   *
   * @returns {Promise<{lost: boolean}>}
   */
  async loseReaction() {
    return oneAtATime(this, async () => {
      const budget = this.budget;
      if (!((Number(budget?.reactions) || 0) > 0)) return { lost: false };
      await this.setFlag("azeroth-rpg", "budget", withoutReaction(budget));
      return { lost: true };
    });
  }

  /**
   * **THE REACTION A WITHDRAWN HIT TOOK, GIVEN BACK** (the Legacy branches' door 13:
   * a hit a Parry or Afterimage turned into a miss withdraws everything it laid -
   * Bash's, Concussive Shot's lost Reaction; `rules/miss.mjs#missUndoes`). Back to
   * one, never past it (`rules/initiative.mjs#withReactionBack`). Queued with every
   * other budget write and read when its turn comes (D-761): the combatant's tenth
   * budget door. Answers whether a Reaction came back.
   *
   * @returns {Promise<{regained: boolean}>}
   */
  async regainReaction() {
    return oneAtATime(this, async () => {
      const budget = this.budget;
      if ((Number(budget?.reactions) || 0) >= 1) return { regained: false };
      await this.setFlag("azeroth-rpg", "budget", withReactionBack(budget));
      return { regained: true };
    });
  }

  /**
   * **WHAT THE TURN JUST ENDED DID, FOR THE NEXT ONE'S FOCUS** (02: *It refills at 2
   * at the start of any turn in which you have neither moved nor been Engaged*; the
   * Legacy branches' door 9): whether the turn moved - a Move paid, or a cast a
   * talent counts as moving (Shadowcraft's Shadow Walk) - and whether the creature
   * stood Engaged as it ended, written at `_onEndTurn` because the round's reset
   * takes the Moves paid before the creature's next turn starts. Queued like the
   * budget's own writes (D-761), never a `setFlag` beside them; `lastTurn` is one
   * of `turn-stamp.mjs#BOOKKEEPING_FLAGS` and `_leaveFight` clears it.
   *
   * @param {{moved?: boolean, engaged?: boolean, round?: number|null}} o  `round` the
   *   round the turn was in (core's `context.round`), else the fight's now
   * @returns {Promise<object>}  the record as it stands
   */
  async recordTurnEnd({ moved = false, engaged = false, round = null } = {}) {
    return oneAtATime(this, async () => {
      const next = { round: Number.isFinite(Number(round)) && round !== null ? Number(round) : (this.combat?.round ?? 0), moved: moved === true, engaged: engaged === true };
      const held = this.getFlag("azeroth-rpg", "lastTurn") ?? null;
      if (held && held.round === next.round && held.moved === next.moved && held.engaged === next.engaged) return held;
      await this.setFlag("azeroth-rpg", "lastTurn", next);
      return next;
    });
  }

  /**
   * **A RIDER'S ONCE-A-ROUND MARK** (04's Feral Charge, D-770), written into
   * the round's own record beside 08 §5's Fast and a Signature's `per` rows,
   * which `_onStartRound` clears. Queued with the budget's writes (D-761) and
   * read when its turn comes (`rules/riders.mjs#roundRiders`), so two doors in
   * flight cannot each find the round unspent: what it ANSWERS is the riders
   * this write marked that were not marked before, and a door whose rider is
   * missing from it lost to the other (the lead, 2026-10-03: *"Either order"* -
   * whichever is used first pays). Sorted, once each.
   *
   * `prime` marks them paid before the blow (the Combat tab's control);
   * `consume` takes the ones an attack has just made its charge.
   *
   * @param {string[]} identifiers  the riders spent
   * @param {{prime?: boolean, consume?: string[]}} [o]
   * @returns {Promise<{added: string[], round: object}|null>}
   */
  async markRoundRiders(identifiers = [], { prime = false, consume = [] } = {}) {
    const ids = [...new Set((identifiers ?? []).filter(id => typeof id === "string" && id))];
    const gone = [...new Set((consume ?? []).filter(id => typeof id === "string" && id))];
    if (!ids.length && !gone.length) return null;
    return oneAtATime(this, async () => {
      const next = roundRiders(this.getFlag("azeroth-rpg", "round") ?? null, this.combat?.round ?? 0, { mark: ids, prime, consume: gone });
      if (next.changed) await this.setFlag("azeroth-rpg", "round", next.round);
      return { added: next.added, round: next.round };
    });
  }

  /**
   * **A ONCE-A-ROUND MARK ON THE ROUND'S RECORD** (D-771): 04's Savage Shift
   * (*Once a round, your Shapeshift class feature costs no action*) and Primal
   * Fury (*Once during your turn*). Queued with the budget's writes (D-761) and
   * read when its turn comes (`rules/riders.mjs#roundOnce`), so two doors in
   * flight cannot each find it unspent: it answers whether THIS write made the
   * mark. `round` is already one of `turn-stamp.mjs#BOOKKEEPING_FLAGS`.
   *
   * @param {string} key
   * @returns {Promise<{added: boolean, round: object}>}
   */
  async markRoundOnce(key) {
    return oneAtATime(this, async () => {
      const next = roundOnce(this.getFlag("azeroth-rpg", "round") ?? null, this.combat?.round ?? 0, key);
      if (next.changed) await this.setFlag("azeroth-rpg", "round", next.round);
      return { added: next.added, round: next.round };
    });
  }

  /**
   * **AN ON-HIT SIGNATURE ROW'S ONCE AN ENCOUNTER, CLAIMED** (08 §20's `onHit.per: "encounter"`,
   * the Hammer of the Lightbringer's Verdict; D-910): `markRoundOnce`'s shape over the fight's
   * own record (`signatureEncounter`, one of `turn-stamp.mjs#BOOKKEEPING_FLAGS`), queued with
   * every other write to this combatant (D-761) and read when its turn comes, so two hits in
   * flight cannot both find it unspent. Answers whether THIS write claimed it.
   *
   * @param {string} key
   * @returns {Promise<{added: boolean}>}
   */
  async markEncounterOnce(key) {
    return oneAtATime(this, async () => {
      const had = this.getFlag("azeroth-rpg", "signatureEncounter") ?? [];
      const list = Array.isArray(had) ? had.filter(k => typeof k === "string" && k) : [];
      if (typeof key !== "string" || !key || list.includes(key)) return { added: false };
      await this.setFlag("azeroth-rpg", "signatureEncounter", [...list, key]);
      return { added: true };
    });
  }

  /**
   * **AN ENCOUNTER'S ONCE GIVEN BACK** (the Rogue, Druid and Ranger rework's fix pass, S2): the mark
   * `markEncounterOnce` claimed comes off the fight's record, queued with the claim, where the Use
   * that claimed it was refused before it landed (`effects/ranger-rework.mjs#releaseDisengageFree`).
   * Answers whether THIS write took it off.
   *
   * @param {string} key
   * @returns {Promise<{removed: boolean}>}
   */
  async releaseEncounterOnce(key) {
    return oneAtATime(this, async () => {
      const had = this.getFlag("azeroth-rpg", "signatureEncounter") ?? [];
      const list = Array.isArray(had) ? had.filter(k => typeof k === "string" && k) : [];
      if (typeof key !== "string" || !key || !list.includes(key)) return { removed: false };
      await this.setFlag("azeroth-rpg", "signatureEncounter", list.filter(k => k !== key));
      return { removed: true };
    });
  }

  /**
   * **A HOLD AT 1 CLAIMED ON THIS CREATURE'S FIGHT RECORD** (the class talent audit's R4; D-1863):
   * a `granted` hold (another creature's) once an encounter, an `identity` hold (Unkillable) once
   * a round. Queued with every other write to this combatant (D-761) and read when its turn comes
   * (`rules/blow-doors.mjs#holdMarked`), so two blows in flight cannot both find it unspent: it
   * answers whether THIS write claimed it. `heldAtOne` is one of `turn-stamp.mjs
   * #BOOKKEEPING_FLAGS` and goes with the fight (`AzerothCombat#_leaveFight`).
   *
   * @param {"granted"|"identity"|"self"|"lasting"|null} regime
   * @returns {Promise<{added: boolean}>}
   */
  async markHold(regime) {
    return oneAtATime(this, async () => {
      const next = holdMarked(this.getFlag("azeroth-rpg", HOLD_MARK_FLAG) ?? null, { regime, round: this.combat?.round ?? 0 });
      if (next.changed) await this.setFlag("azeroth-rpg", HOLD_MARK_FLAG, next.record);
      return { added: next.added };
    });
  }

  /**
   * **A CLAIMED HOLD GIVEN BACK** (R4; the wave 1 review): the granter said no, so the claim
   * `markHold` made before asking comes off. Queued with every other write to this combatant.
   *
   * @param {"granted"|"identity"|null} regime
   * @returns {Promise<{released: boolean}>}
   */
  async releaseHold(regime) {
    return oneAtATime(this, async () => {
      const next = holdReleased(this.getFlag("azeroth-rpg", HOLD_MARK_FLAG) ?? null, { regime });
      if (next.changed) await this.setFlag("azeroth-rpg", HOLD_MARK_FLAG, next.record);
      return { released: next.changed };
    });
  }

  /**
   * **THE ONCE-A-ROUND MARKS A WITHDRAWN HIT SPENT, GIVEN BACK** (door 13; the lead's
   * *"Yes, take it back"* and O-171's *"No."*): the further gains' marks and a Fast
   * weapon's point the hit took off the round's record (`rules/riders.mjs#roundRelease`),
   * only while the record is still the round the hit was made in. Queued with the
   * budget's and the record's other writes (D-761); `round` is one of
   * `turn-stamp.mjs#BOOKKEEPING_FLAGS`.
   *
   * @param {{round: number, once?: string[], fast?: boolean}} o
   * @returns {Promise<{released: boolean}>}
   */
  async releaseRoundMarks({ round, once = [], fast = false } = {}) {
    return oneAtATime(this, async () => {
      const next = roundRelease(this.getFlag("azeroth-rpg", "round") ?? null, Number(round), { once, fast });
      if (next.changed) await this.setFlag("azeroth-rpg", "round", next.round);
      return { released: next.changed };
    });
  }

  /**
   * **STRUCK THIS ROUND** (05 §11: the Rage a round's blow keeps; D-627): the
   * round's record marked from the damage door (`AzerothActor#_struckBy`), queued
   * with the budget's and the record's other writes (D-761) and read when its turn
   * comes (`rules/riders.mjs#roundStruck`), so a record of an older round is never
   * carried into this one (the final review of D-768 to D-775). `round` is one of
   * `turn-stamp.mjs#BOOKKEEPING_FLAGS`.
   *
   * @returns {Promise<object>}  the round's record as written
   */
  async markStruck() {
    return oneAtATime(this, async () => {
      const next = roundStruck(this.getFlag("azeroth-rpg", "round") ?? null, this.combat?.round ?? 0);
      if (next.changed) await this.setFlag("azeroth-rpg", "round", next.round);
      return next.round;
    });
  }

  /**
   * **THE SECOND REACTION, SPENT** (08 §20's Ten Thousand Years of Practice; the lead,
   * D-913: *"The Mage's own turn"*): written on the turn's budget, which the turn's own
   * reset makes fresh at the start of this combatant's turn - so it refreshes with the
   * first Reaction and never on a round's turn. Queued with every other budget write
   * (D-761). Answers whether this call spent it.
   *
   * @returns {Promise<{added: boolean}>}
   */
  async markSecondReaction() {
    return oneAtATime(this, async () => {
      const budget = this.budget ?? null;
      if (!budget || budget[SECOND_REACTION_MARK] === true) return { added: false };
      await this.update({ flags: { "azeroth-rpg": { budget: { ...budget, [SECOND_REACTION_MARK]: true } } } });
      return { added: true };
    });
  }

  /**
   * **THE HEALTH THIS CREATURE BEGAN ITS TURN WITH** (08 §20's Staghelm's Regret, D-912),
   * through the one queue; a bookkeeping flag (`turn-stamp.mjs#BOOKKEEPING_FLAGS`).
   *
   * @param {number} value
   */
  async markTurnStartHealth(value) {
    return oneAtATime(this, async () => {
      const v = Math.max(0, Math.trunc(Number(value)) || 0);
      if (this.getFlag("azeroth-rpg", "turnStartHealth") !== v) await this.setFlag("azeroth-rpg", "turnStartHealth", v);
      return v;
    });
  }

  /**
   * **THE ROUND'S FIRST ATTACK THAT REDUCED THIS CREATURE'S HEALTH** (08 §20's The
   * Destroyer's Temper, D-911): true the first time a round, and the mark kept on
   * the round's own record (`rules/riders.mjs#roundHurt`), through the one queue.
   *
   * @returns {Promise<boolean>}
   */
  async markHurtByAttack() {
    return oneAtATime(this, async () => {
      const next = roundHurt(this.getFlag("azeroth-rpg", "round") ?? null, this.combat?.round ?? 0);
      if (next.changed) await this.setFlag("azeroth-rpg", "round", next.round);
      return next.first;
    });
  }

  /**
   * Put a Half-Action or the Reaction back (D-718). **The GM's alone**: it is
   * an undo for a spend the table decided did not happen, and a player holding
   * their own combatant must not be able to refund their turn.
   *
   * The turn's Attack count goes back only where the Half-Action put back paid for an Attack, which the
   * budget's own `paidFor` says (R6; the class talent audit's final review).
   *
   * @param {"half"|"reaction"} cost
   */
  async restoreAction(cost) {
    if (!game.user.isGM) {
      const reason = game.i18n.localize("AZEROTH.Combat.RestoreGMOnly");
      ui.notifications?.warn(reason);
      return { ok: false, reason, params: {}, budget: this.budget };
    }
    // Queued with every other budget write (D-761).
    const done = await oneAtATime(this, async () => {
      const before = this.budget;
      const result = restore(before, cost);
      if (!result.ok) {
        ui.notifications?.warn(game.i18n.format(result.reason, result.params ?? {}));
        return result;
      }
      // A construct's undo goes back on its own budget, no higher than its fresh turn (B8b).
      if (this._sharedTurn()) result.budget = ownAfterShared(this._ownBudget(), before, result.budget, { cap: freshTurn(this._turnFacts()) });
      await this.setFlag("azeroth-rpg", "budget", result.budget);
      return result;
    });
    // **AND ON THE TINKER'S SHARED RECORD** (the B2 review): a construct's undone spend is
    // given back there too, through the tinker's own queued door - outside this queue, so
    // neither waits on the other (D-761).
    const shared = done?.ok ? this._sharedTurn() : null;
    if (shared?.owner?.isOwner) await shared.owner.refundConstructTurn(cost === "reaction" ? { reactions: 1 } : { halves: 1 });
    return done;
  }

  /**
   * Every enemy whose reach this move left (06 §5, D-694): *Leaving an
   * enemy's reach without using **Disengage** provokes an **Opportunity
   * Attack**.*
   *
   * **The whole passed path is measured, not the two ends.** A run that starts
   * outside a halberdier's ten feet, cuts through them and finishes outside
   * has left that reach; reading only the origin would let anybody stroll past
   * a polearm for nothing. `provokes` is the judgement and this is the
   * measuring.
   *
   * **The positions come off the MOVEMENT, never off the document.** v14
   * interpolates a travelling token's own x and y, so a distance read here
   * would be wherever the animation had got to (D-669) - `movement.origin` and
   * the passed waypoints are exact and already final.
   *
   * A threatener with no Reaction left, one on its own side, one that is down
   * and one on another scene are all passed over: an offer nobody could take
   * is a card everybody has to read. **Unless its first Opportunity Attack this
   * round costs no Reaction** (04's Hold the Hall at rank 2; the Legacy branches'
   * door 22), which `canReact` reads off the state's `free`. **And a mover no
   * creature may take a Reaction against** (04's Wind Walk, Bladestorm; door 14)
   * provokes nobody at all.
   *
   * **A threatener holding Hold the Hall** (*An enemy within your reach that moves
   * provokes an Opportunity Attack from you, whether or not it leaves your reach*;
   * door 22) is provoked by a move made within its reach: the closest the mover
   * stood WHILE it moved - every measured position but the last - is handed to
   * `provokes` as `moving`.
   *
   * **Measured between the nearest spaces, never the centres, and in three
   * dimensions** (D-732). A 3×3 boss's centre is ten feet from a rogue standing
   * against it, so the rogue was never inside its reach and walked away for
   * free; the footprint is laid at each passed position, since a Large mover's
   * squares move with it, and each carries its elevation - a Harpy twenty feet
   * up passing over a Warrior leaves nobody's reach.
   *
   * **The threateners are settled BEFORE anything is measured** (D-732's
   * review): an enemy with a Reaction and something to strike with, on this
   * scene. A move nobody could answer lays no path out at all.
   *
   * @param {TokenMovementOperation} movement
   * @returns {Array<object>} one row per enemy left behind
   */
  opportunities(movement) {
    const combat = this.combat;
    const mover = this.token;
    const scene = mover?.parent ?? null;
    if (!combat || !mover || !scene || !scene.grid) return [];
    const disengaged = this.actor?.statuses?.has("disengaging") === true;
    if (unansweredBy((this.actor?.effects ?? []).filter(e => e.active !== false).map(e => e.flags?.["azeroth-rpg"] ?? {})).length) return [];
    // 07 §15's Unnatural Agility (*you provoke no Opportunity Attacks*) and Hunting Ground (*Inside the area you ...
    // provoke no Opportunity Attacks*, a move that stays inside the caster's circle; D-1546).
    if (dhSparesOpportunity(this.actor, mover, pathPoints(movement))) return [];
    const threats = [];
    // **02's BEYOND LIMITS** (*one Move provokes no Opportunity Attack from one creature you choose*; the Demon
    // Hunter plan's Phase 4a): the creature the mover's laid choice names is no threatener this turn.
    const moverFlags = (this.actor?.effects ?? []).filter(e => e.active !== false).map(e => e.flags?.["azeroth-rpg"] ?? {});
    for (const other of combat.combatants) {
      if (other.id === this.id || other.side === this.side || other.isDefeated) continue;
      if (sparesOpportunity(moverFlags, { actorUuid: other.actor?.uuid ?? null, tokenId: other.tokenId ?? null })) continue;
      const threat = other.token;
      if (!threat || threat.parent?.id !== scene.id) continue;
      // What it would be struck with, so the button can say so; a threatener
      // holding nothing is refused here rather than on a dead button. A spent
      // Reaction refuses it there too, unless its first Opportunity Attack this
      // round is free (Hold the Hall at rank 2).
      // Its OWN combatant in THIS fight (the B1 review): never the actor's other fight.
      const may = canReact("opportunityAttack", reactionStateOf(other.actor, { combatant: other }));
      if (!may.ok) continue;
      threats.push({ other, threat, may, holds: Boolean(movingProvokesFor(other.actor?.takenTalents?.() ?? [])) });
    }
    if (!threats.length) return [];
    const points = pathPoints(movement);
    const end = movement?.passed?.waypoints?.at?.(-1) ?? movement?.destination ?? null;
    if (!points.length || !end) return [];
    // The mover's footprint at every passed position and at the end, laid out
    // once and measured against every threatener.
    const passed = points.map(p => footprintOf(mover, p));
    const after = footprintOf(mover, end);
    // Where the mover stood WHILE it moved: every measured position but the end.
    const during = points.at(-1) === end ? passed.slice(0, -1) : passed;
    const rows = [];
    for (const { other, threat, may, holds } of threats) {
      const from = footprintOf(threat);
      // The threatener's reach, and what a talent adds to it for an Opportunity Attack alone
      // (04's Relentless Advance in two hands, D-1017) - the door that strikes it reads the same.
      const reach = reachOfActor(other.actor) + relentlessOpportunityReach(other.actor);
      const nearest = list => list.reduce((least, footprint) => {
        const d = feetBetweenFootprints(from, footprint, scene.grid);
        return d === null ? least : Math.min(least, d);
      }, Infinity);
      const closest = nearest(passed);
      const moving = holds ? nearest(during) : Infinity;
      const verdict = provokes({
        before: Number.isFinite(closest) ? closest : null,
        after: feetBetweenFootprints(from, after, scene.grid),
        reach,
        // 04's Anchor (D-772): *moving away from you provokes as normal* - a
        // Disengage does not spare the mover the reach of an Anchor's holder.
        disengaged: disengaged && !((other.actor?.talentRanks?.("Anchor") ?? 0) > 0),
        // 04's Hold the Hall (door 22): a move made within the reach provokes.
        holds, moving: Number.isFinite(moving) ? moving : null
      });
      if (!verdict.provoked) continue;
      rows.push({
        combatantId: other.id,
        actorUuid: other.actor.uuid,
        name: other.actor.name,
        with: may.with,
        reach,
        distance: Number.isFinite(closest) ? closest : reach
      });
    }
    return rows;
  }

  /**
   * Extra Attack arrives at level 5 (D-160), superseding D-012's "level 11".
   *
   * **The reading itself is the ACTOR's** (D-704): a character's feature, a
   * creature's ability, Boss Action, trait or the GM's flag, all in
   * `AzerothActor#hasExtraAttack` — because the attack door has to ask the
   * same question to know how many Tests one Attack rolls, and a second
   * reading of one question is how two of them come to disagree.
   */
  _hasExtraAttack() {
    return this.actor?.hasExtraAttack === true;
  }
}

/**
 * Whether a creature holds 02's Focus pool (the Legacy branches' door 9): only its
 * turns are recorded and measured for the refill, since measuring the enemies
 * around a token is not free.
 *
 * @param {Actor|null} actor
 */
function holdsFocus(actor) {
  return (actor?.poolSnapshot?.() ?? []).some(p => p?.kind === "power" && p.name === FOCUS_POOL);
}

/**
 * The positions to measure a departure against: where the move began and the
 * waypoints it passed, capped so a long drag over rough ground cannot turn
 * one step into a hundred grid measurements per enemy. The first and the last
 * are always in.
 */
function pathPoints(movement, cap = 24) {
  const waypoints = movement?.passed?.waypoints ?? [];
  const all = [movement?.origin, ...waypoints].filter(Boolean);
  if (all.length <= cap) return all;
  const stride = Math.ceil(all.length / (cap - 1));
  const out = all.filter((_, i) => i % stride === 0);
  if (out.at(-1) !== all.at(-1)) out.push(all.at(-1));
  return out;
}

/**
 * Offer the Opportunity Attacks a departure provoked, one card each (06 §6,
 * D-694).
 *
 * **Nothing is ever swung automatically.** 06 gives the attack to the creature
 * that was left and the timing with it, so this posts an offer and stops. The
 * card is made by the MOVER's client - it is the one the hook ran on - and
 * `dice/chat.mjs` shows the button only to whoever owns the threatener.
 *
 * The distance travels on the card because the mover is out of reach by the
 * time anybody reads it, and D-669 refuses a melee blow outside reach.
 */
export async function offerOpportunities(combatant, movement) {
  const rows = combatant.opportunities(movement);
  if (!rows.length) return [];
  const { renderTemplate } = foundry.applications.handlebars;
  const mover = combatant.token;
  const made = [];
  for (const row of rows) {
    const content = await renderTemplate("systems/azeroth-rpg/templates/chat/reaction-card.hbs", {
      cardClass: "azeroth-card-attack",
      title: game.i18n.localize("AZEROTH.Reaction.OpportunityAttack"),
      name: row.name,
      text: game.i18n.format("AZEROTH.Reaction.OpportunityText", { mover: combatant.name, name: row.name }),
      note: game.i18n.localize("AZEROTH.Reaction.OpportunityNote"),
      ownerUuid: row.actorUuid,
      opportunity: true,
      // The card is public: the weapon is named as a player would see it (D-1435).
      weapon: shownWith(combatant.combat?.combatants?.get(row.combatantId)?.actor ?? null, row.with, "parry"),
      tokenId: mover?.id ?? "",
      sceneId: mover?.parent?.id ?? "",
      distance: row.distance
    });
    made.push(await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: combatant.actor }),
      content,
      flags: { "azeroth-rpg": { kind: "reaction", reaction: "opportunityAttack", actorUuid: row.actorUuid } }
    }));
  }
  return made;
}

/**
 * The `moveToken` hook (verified at 14.367: TokenDocument#_onUpdateMovement
 * fires it with the movement, the operation and the user, on every connected
 * client): a combatant's move on its own turn, in a started fight, spends
 * Move (2026-09-06) - and leaving an enemy's reach offers them the blow
 * (06 §5, D-694).
 *
 * Both are scoped to the MOVER'S OWN TURN, which is what 06's sentence
 * describes. Forced movement on somebody else's turn - a Drive Back, a shove -
 * provokes nothing here, and whether it should is the table's.
 */
export function onMoveToken(document, movement, operation, user) {
  if (!user?.isSelf) return;
  const { combatant } = turnMover(document);
  if (!combatant) return;
  // **A TOKEN PUT SOMEWHERE LEAVES NOBODY'S REACH** (D-769): a displacement -
  // a GM's reposition, a shape's resize with its centre held - is no creature
  // moving (`rules/movement.mjs#creatureMoved`, the reading areas already take),
  // so it offers no Opportunity Attack. Its feet are metered as before: nothing.
  // Check the private walking permission synchronously, while token.move is
  // still running. The later budget queue must not outlive that permission.
  const rocketJump = consumeRocketJump(document, movement);
  const paid = permittedDespairWalk(document, movement)
    ? Promise.resolve(null) : combatant.spendMovement(movement);
  return paid
    .then(() => (!rocketJump && creatureMoved(movement, operation) ? offerOpportunities(combatant, movement) : []))
    // **04's TEMPORAL LOOP** (*As a Reaction when a creature you can see within 60 feet ends a
    // move*; stage 2b): an offer to each holder near the mover's new space, once the move ends.
    .then(async () => {
      if (rocketJump || !creatureMoved(movement, operation)) return;
      const { offerTemporalLoop } = await import("../effects/chronomancer.mjs");
      await offerTemporalLoop(combatant, movement);
    })
    .catch(err => console.error("azeroth-rpg | opportunity attack", err));
}

/**
 * **WHOSE MOVE THE TURN BUDGET JUDGES** (05 §10; D-718, D-762): the combatant
 * standing on this token in a started fight, on its own turn. The one reading
 * the charge (`onMoveToken`), the refusal (`onPreMoveToken`) and the feet-left
 * door (`remainingMovement`) share, so none of them meters a move another
 * leaves alone.
 *
 * @param {TokenDocument|null} document
 * @returns {{combatant: AzerothCombatant|null, reason: string|null}}  the
 *   combatant, or why there is none (`rules/movement.mjs#MOVEMENT_UNMETERED`)
 */
function turnMover(document) {
  if (!document) return { combatant: null, reason: MOVEMENT_UNMETERED.NO_TOKEN };
  const fight = document.actor?.activeFight?.() ?? null;
  if (!fight?.started) return { combatant: null, reason: MOVEMENT_UNMETERED.NO_FIGHT };
  const combatant = fight.combatants.find(c => c.tokenId === document.id) ?? null;
  if (!combatant) return { combatant: null, reason: MOVEMENT_UNMETERED.NOT_COMBATANT };
  if (fight.combatant?.id !== combatant.id) return { combatant: null, reason: MOVEMENT_UNMETERED.NOT_TURN };
  return { combatant, reason: null };
}

/**
 * **WHAT THIS TOKEN MAY STILL MOVE, NOW** (D-762; the lead, 2026-09-29: *Add a
 * read-only door*): `game.system.azeroth.movement.remaining`, for a view that
 * shows *20 ft left* and stops a walker at the limit rather than learning it by
 * being refused. The system still does the charging and the refusing; this
 * reads the same turn, through the same gate (`turnMover`), the same facts
 * (`AzerothCombatant#_movementFacts`) and the same judgement
 * (`rules/movement.mjs#movementAllowed`, inside `movementLeft`), and WRITES
 * NOTHING.
 *
 * The turn so far is core's own recorded movement history, shaped as the next
 * move's `preMoveToken` will be handed it (`historyProbe`), so `spentFeet` is
 * the history the limit will meter and `feetLeft` the most the next move may
 * spend at that action's pace. **Feet are core's movement COST** (D-757): on
 * Difficult ground, or climbing, swimming or crawling, a foot crossed spends
 * two. **On a grid they are the squares entered** (D-764): the scene's grid
 * distance a square, nothing for a step inside one.
 *
 * **Not metered is said, never numbered.** A token whose move the budget does
 * not judge - no started fight, not a combatant, not its turn, no pace by
 * nature - answers `metered: false` with the `reason` and every number null.
 * `limited: false` is the world setting's (D-718): the move past `feetLeft` is
 * then let through, charged what the turn holds and warned about.
 *
 * A snapshot: read it again after the token moves, the combatant or its actor
 * changes, or the turn does.
 *
 * @param {TokenDocument|Token|null} token  a TokenDocument, or a placeable Token
 * @param {{action?: string|null}} [options]
 *   `action` the movement action to read the pace for, a key of
 *   `CONFIG.Token.movement.actions`; left out, the token's own `movementAction`.
 *   One that is not a key throws a `TypeError`, whatever the token (`askedAction`).
 * @returns {{metered: boolean, reason: string|null, combatantId: string|null,
 *   limited: boolean|null, action: string|null, pace: number|null, stopped: boolean,
 *   spentFeet: number|null, allowedFeet: number|null, feetLeft: number|null,
 *   feetBeforeNextMove: number|null,
 *   halves: {paid: number, left: number, free: number, total: number}|null}}
 */
export function remainingMovement(token, { action = null } = {}) {
  // An action the board does not know is refused whoever the token is, metered
  // or not (D-762; the final review): asked before the turn is looked at.
  const asked = askedAction(action, CONFIG.Token.movement.actions);
  const document = tokenDocumentOf(token);
  const { combatant, reason } = turnMover(document);
  if (!combatant) return { ...unmetered(reason), combatantId: null };
  const moving = asked ?? askedAction(document.movementAction ?? CONFIG.Token.movement.defaultAction, CONFIG.Token.movement.actions);
  const probe = historyProbe(document, moving);
  const left = movementLeft(combatant._movementFacts(probe, movementSteps(document, probe)));
  if (!left.metered) return { ...left, combatantId: combatant.id };
  return { ...left, limited: movementLimited(), action: moving, combatantId: combatant.id };
}

/** A TokenDocument, handed over as itself or as its placeable, or null. */
function tokenDocumentOf(token) {
  const TokenDocument = foundry.documents.TokenDocument;
  if (token instanceof TokenDocument) return token;
  if (token?.document instanceof TokenDocument) return token.document;
  return null;
}

/**
 * **THE TURN SO FAR, AS THE NEXT MOVE WILL SEE IT** (D-762). Verified at
 * 14.367 (`client/documents/token.mjs`, `#preUpdateMovement`):
 *
 * - a move's RECORDED history is the token's stored `_movementHistory`, a cost
 *   stored as null read back as `Infinity` (unmeasured);
 * - its UNRECORDED history, in a started fight, is at most one waypoint where
 *   the token stands - the path's first, or a `displace` one after a GM moved
 *   the token unrecorded - and both measure no distance and cost 0.
 *
 * So the probe is the stored history and a passed path of ONE waypoint: the
 * action asked about, where the token already stands (a waypoint naming no
 * position is measured from the one before it), costing nothing. The facts then
 * read the turn's feet at that action's pace with none added.
 *
 * A stored `terrain` is handed over as stored: the meter reads only whether its
 * difficulty is 0 (`rules/movement.mjs#stepFeet`), which the stored shape and
 * core's `TerrainData` answer alike. The probe's steps are measured by
 * `movementSteps` exactly as a move's are, so on a grid the door reads the
 * squares the turn has entered (D-764), as the charge and the refusal do.
 */
function historyProbe(document, action) {
  const waypoints = (document._source?._movementHistory ?? []).map(w => ({ ...w, cost: w.cost ?? Infinity }));
  let distance = 0;
  if (waypoints.length) {
    try {
      distance = Number(document.measureMovementPath(waypoints.map(({ cost, ...w }) => w))?.distance) || 0;
    } catch {
      distance = 0;
    }
  }
  const cost = waypoints.reduce((sum, w) => sum + w.cost, 0);
  return {
    history: {
      recorded: { waypoints, distance, cost },
      unrecorded: { waypoints: [], distance: 0, cost: 0 }
    },
    passed: { waypoints: [{ action, cost: 0 }], distance: 0, cost: 0 }
  };
}

/**
 * **THE FIRST LEASH A WILLING MOVE BREAKS**, or null (the plan's C7; `rules/leash.mjs`): every leash the mover
 * carries, its holder - a token, or an actor's token on this scene - measured footprint to footprint
 * (D-732) to where the move ends. Synchronous, as `preMoveToken` must be; a holder off the scene measures
 * nothing and refuses nothing.
 *
 * @param {TokenDocument} document
 * @param {object} movement  core's `preMoveToken` movement
 * @returns {object|null}  the leash broken, with `limit` and `toFeet`
 */
export function leashRefusalFor(document, movement) {
  const leashes = leashesOn([...(document?.actor?.effects ?? [])]);
  if (!leashes.length) return null;
  const scene = document?.parent ?? null;
  const waypoints = movement?.passed?.waypoints ?? [];
  const pending = movement?.pending?.waypoints ?? [];
  const to = movement?.destination ?? pending.at(-1) ?? waypoints.at(-1) ?? null;
  if (!scene || !to || !Number.isFinite(Number(to.x)) || !Number.isFinite(Number(to.y))) return null;
  const measure = holder => {
    let held = null;
    try {
      held = fromUuidSync(holder);
    } catch {
      held = null;
    }
    const token = held?.documentName === "Token" ? held
      : held?.documentName === "Actor" ? ([...(scene.tokens ?? [])].find(t => t.actor === held || (t.actorLink && t.actorId === held.id)) ?? null) : null;
    if (!token || token.parent?.id !== scene.id || token.id === document.id) return null;
    return feetApart(token, document, { to: { x: Number(to.x), y: Number(to.y), ...(Number.isFinite(Number(to.elevation)) ? { elevation: Number(to.elevation) } : {}) } });
  };
  return brokenLeash(leashes, measure);
}

/**
 * **THE VOIDCALLER A MARKED CREATURE'S WILLING MOVE WOULD CLOSE ON**, or null (04's Marked by Dread: *until your next
 * Long Rest it will not willingly come within 60 feet of you*; agent VC-B2, O-913; `rules/voidcaller-talents.mjs
 * #markedKeepsAway`). Every Voidcaller whose mark the mover carries, standing on this scene, measured footprint to
 * footprint (D-732) where the mover stands and where the move ends. Synchronous, as `preMoveToken` must be; a
 * Voidcaller off the scene measures nothing and refuses nothing.
 *
 * @param {TokenDocument} document
 * @param {object} movement  core's `preMoveToken` movement
 * @returns {{name: string, feet: number}|null}
 */
export function markedKeepAwayFor(document, movement) {
  const markers = markedBy([...(document?.actor?.effects ?? [])]);
  if (!markers.length) return null;
  const scene = document?.parent ?? null;
  const pending = movement?.pending?.waypoints ?? [];
  const to = movement?.destination ?? pending.at(-1) ?? (movement?.passed?.waypoints ?? []).at(-1) ?? null;
  if (!scene || !to || !Number.isFinite(Number(to.x)) || !Number.isFinite(Number(to.y))) return null;
  const end = { x: Number(to.x), y: Number(to.y), ...(Number.isFinite(Number(to.elevation)) ? { elevation: Number(to.elevation) } : {}) };
  const start = movement?.origin && Number.isFinite(Number(movement.origin.x)) && Number.isFinite(Number(movement.origin.y))
    ? { x: Number(movement.origin.x), y: Number(movement.origin.y), ...(Number.isFinite(Number(movement.origin.elevation)) ? { elevation: Number(movement.origin.elevation) } : {}) }
    : {};
  for (const uuid of markers) {
    let marker = null;
    try {
      marker = fromUuidSync(uuid);
    } catch {
      marker = null;
    }
    if (marker?.documentName !== "Actor") continue;
    const token = [...(scene.tokens ?? [])].find(t => t.actor === marker || (t.actorLink && t.actorId === marker.id)) ?? null;
    if (!token || token.id === document.id) continue;
    const fromFeet = feetApart(token, document, { to: start });
    const toFeet = feetApart(token, document, { to: end });
    if (markedKeepsAway({ fromFeet, toFeet })) return { name: marker.name, feet: toFeet };
  }
  return null;
}

/**
 * **THE MOVER'S FOOTPRINT AT EACH SQUARE IT ENTERS** (FIXC, O-476): the origin, then every passed waypoint and, where
 * the move stops with nothing pending, every pending one - each segment walked square by square along core's own
 * direct path (`BaseGrid#getDirectPath`, 14.367 `common/grid/square.mjs`), the footprint laid out at each anchor
 * square. A blink adds only the footprint it lands on. Null where the scene is not a square grid or core threw.
 *
 * @param {TokenDocument} document
 * @param {object} movement  core's `preMoveToken` movement
 * @returns {{path: Array<object>, stops: boolean}|null}
 */
function moveThroughPath(document, movement) {
  const scene = document?.parent ?? null;
  const grid = scene?.grid ?? null;
  if (!grid?.isSquare) return null;
  const origin = movement?.origin ?? null;
  const passed = movement?.passed?.waypoints ?? [];
  const pending = movement?.pending?.waypoints ?? [];
  const stops = pending.length === 0;
  const points = [origin, ...passed];
  if (!origin || points.length < 2) return null;
  try {
    const at = point => footprintOf(document, point);
    const first = at(origin);
    if (first?.kind !== "squares") return null;
    const span = { rows: first.i1 - first.i0 + 1, cols: first.j1 - first.j0 + 1 };
    const path = [{ i0: first.i0, i1: first.i1, j0: first.j0, j1: first.j1, elevation: first.elevation }];
    let prev = first;
    for (const w of points.slice(1)) {
      const next = at(w);
      if (next?.kind !== "squares") return null;
      const steps = w.action === "blink"
        ? [{ i: next.i0, j: next.j0 }]
        : grid.getDirectPath([{ i: prev.i0, j: prev.j0 }, { i: next.i0, j: next.j0 }]).slice(1);
      path.push(...footprintsAlong(steps, span, next.elevation));
      prev = next;
    }
    return { path, stops };
  } catch {
    return null;
  }
}

/**
 * **THE FIRST CREATURE A WILLING MOVE MAY NOT PASS OR STOP ON**, or null (05 §Size, *Moving through a space*; 07's
 * Veil of Mist; FIXC, O-476; `rules/move-through.mjs`). Asked only of a player's move, on the mover's own turn in a
 * started fight, on a square grid, by a mover with a size; every other token with an actor, not hidden, not defeated
 * and above 0 Health is in the way. Synchronous, as `preMoveToken` must be.
 *
 * @param {TokenDocument} document
 * @param {object} movement  core's `preMoveToken` movement
 * @param {{user?: User}} [o]  who made the move: the hook's own client (`game.user`); the live batch hands a player
 *   with a movement core built, since a Quench run is a GM's
 * @returns {{kind: string, id: string, name: string}|null}
 */
export function moveThroughRefusalFor(document, movement, { user = game.user } = {}) {
  if (user?.isGM) return null;
  if (!creatureMoved(movement)) return null;
  const { combatant } = turnMover(document);
  if (!combatant) return null;
  const actor = document.actor ?? null;
  const moverSize = actor?.system?.size ?? null;
  if (!actor || !moverSize) return null;
  const laid = moveThroughPath(document, movement);
  if (!laid) return null;
  const defeated = CONFIG.specialStatusEffects?.DEFEATED ?? "dead";
  const others = [];
  for (const t of document.parent?.tokens ?? []) {
    if (t.id === document.id || t.hidden || !t.actor) continue;
    if (t.actor.statuses?.has?.(defeated) || (Number(t.actor.system?.health?.value) || 0) <= 0) continue;
    const fp = footprintOf(t);
    if (fp?.kind !== "squares") continue;
    others.push({ id: t.id, name: t.name ?? t.actor.name, size: t.actor.system?.size ?? null, i0: fp.i0, i1: fp.i1, j0: fp.j0, j1: fp.j1, elevation: fp.elevation });
  }
  others.sort((a, b) => a.id.localeCompare(b.id));
  const through = moveThroughOf({
    effects: [...(actor.effects ?? [])].map(e => ({ active: e.active, disabled: e.disabled, description: e.description ?? "", flags: e.flags })),
    texts: [
      // A race's trait and a class feature (02's Underfoot), and a creature's abilities (14's Unstoppable).
      ...actor.items.filter(i => i.type === "feature").map(i => i.system?.description ?? ""),
      ...actor.items.filter(i => i.type === "race").map(i => i.system?.trait?.description ?? ""),
      ...(actor.system?.creatureAbilities ?? []).map(a => `${a?.name ?? ""}. ${a?.description ?? ""}`)
    ],
    veilFlag: VEIL_FLAG,
    etherealFlag: ETHEREAL_FLAG
  });
  return moveThroughRefusal({ moverSize, through, path: laid.path, others, stops: laid.stops, height: Number(document.parent?.grid?.distance) || 5 });
}

/**
 * The `preMoveToken` hook (D-718): a drag is REFUSED where the turn's
 * Half-Actions do not pay for it.
 *
 * 05 §10 says *a Move Half-Action carries you up to your Speed; two of them
 * carry you twice as far*, and until this the system only said so after the
 * fact - `spendMovement` charged what it could and printed a notice for the
 * rest, so a token could be dragged the length of a scene and the rule had no
 * teeth at all (the lead's item 23).
 *
 * **Verified at 14.367** (`client/documents/token.mjs`): core calls
 * `Hooks.call("preMoveToken", this, move, options)` inside `_preUpdateMovement`
 * and DELETES every movement field from the update when a handler returns
 * false. The hook fires **only on the client that initiated the move**, and it
 * is SYNCHRONOUS - nothing may be awaited here, which is why the verdict reads
 * flags and derived data and writes nothing. The system sets no
 * `CONFIG.Token.documentClass`, so the hook is the door rather than an
 * override of `_preUpdateMovement`.
 *
 * Gated exactly as `onMoveToken` is: a started fight, the mover's own turn.
 * Forced movement on somebody else's turn, a GM repositioning between fights
 * and a token with no combatant are all none of this rule's business.
 *
 * **The GM is bound by it too**, deliberately: the limit is the table's
 * agreement and the world setting is the one place to relax it, with the
 * tracker's own Restore as the undo for a Half-Action spent wrongly (D-718).
 */
export function onPreMoveToken(document, movement) {
  if (permittedDespairWalk(document, movement)) return true;
  // **THE LEASH** (04's Bound to the Court, 02 §7's *Latched*, 07's Captivating Gaze; the plan's C7): *it cannot
  // willingly move to a space more than N feet from you*. A willing move alone - a displacement is no willing
  // move - measured footprint to footprint at the destination, and refused in words; asked before the
  // movement limit, which a table may switch off while a leash still holds.
  if (creatureMoved(movement)) {
    // **08 §12's POTION OF PETRIFICATION** (*cannot ... move*; D-2553): the creature's own move, in a fight or out,
    // refused in words. A displacement is somebody else moving it and is never refused here.
    if (petrifiedRefusal(document.actor?.effects ?? [], "move", game.time?.worldTime ?? null)) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.Petrified.Move", { name: document.actor?.name ?? document.name }));
      return false;
    }
    const leash = leashRefusalFor(document, movement);
    if (leash) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.Sovereign.Leash.Refused", { name: document.actor?.name ?? document.name, source: leash.source, feet: leash.limit }));
      return false;
    }
    // **04's MARKED BY DREAD** (agent VC-B2, O-913): *it will not willingly come within 60 feet of you* - a willing move
    // that ends inside the 60 feet nearer the Voidcaller than it began, refused in words; a displacement never is.
    const marked = markedKeepAwayFor(document, movement);
    if (marked) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.VcTalent.Marked.KeepAway", { name: document.actor?.name ?? document.name, by: marked.name, feet: MARKED_BY_DREAD.feet }));
      return false;
    }
  }
  // **07 §15's NETHER SNARE** (*cannot teleport ... for the duration*; D-1550): a snared creature's own move made as a
  // blink - core's teleport action - is refused in words, whoever drags it.
  const snared = snaredFrom([...(document.actor?.effects ?? [])]);
  if (snared?.teleport === true && [...(movement?.passed?.waypoints ?? []), ...(movement?.pending?.waypoints ?? [])].some(w => w?.action === "blink")) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.DhSpell.Snare.NoTeleport", { name: document.actor?.name ?? document.name, spell: snared.source ?? "" }));
    return false;
  }
  // **05's MOVING THROUGH A SPACE** (FIXC, O-476): a player's willing move on its own turn may not pass through a
  // creature fewer than two sizes apart, unless a permission it holds covers it (07's Veil of Mist, Windwalk, 04's
  // Ethereal Form, 02's Underfoot, 14's Unstoppable), and may never stop in another creature's space. Asked before
  // the movement limit, which a table may switch off while 05 still holds.
  const blocked = moveThroughRefusalFor(document, movement);
  if (blocked) {
    ui.notifications?.warn(game.i18n.format(MOVE_THROUGH_REFUSALS[blocked.kind], { name: document.actor?.name ?? document.name, other: blocked.name }));
    return false;
  }
  if (!movementLimited()) return true;
  // **A DISPLACEMENT SPENDS NO FEET, SO THE LIMIT NEVER REFUSES ONE** (D-769):
  // the turn's history is in the metered sum too, so a creature that had
  // already walked its Speed - or one Entangled - had its shape's resize
  // refused although the resize spends nothing.
  if (!creatureMoved(movement)) return true;
  const { combatant } = turnMover(document);
  if (!combatant) return true;
  const actor = document.actor;
  // **THE TURN READ HERE IS NEVER HALF WRITTEN** (D-761): the budget and the
  // Moves paid land in one update, so a move made while the charge before it
  // is still landing is judged against the whole turn - a Half-Action spent
  // beside a Move not yet paid for refused a move the turn could pay for.
  const steps = movementSteps(document, movement);
  const verdict = combatant.movementVerdict(movement, steps);
  if (verdict.ok) return true;
  // A Speed held at 0 is not a budget spent, and says so in its own words
  // (the final review of D-757): *Your Speed is 0* (A1).
  if (verdict.stopped) {
    // The Spirit Realm's body says so in its own words (the B3 review).
    ui.notifications?.warn(realmRefusalFor(actor, "move") ?? game.i18n.format("AZEROTH.Combat.MoveStopped", { name: actor.name }));
    return false;
  }
  ui.notifications?.warn(game.i18n.format("AZEROTH.Combat.MoveRefused", {
    name: actor.name,
    feet: Math.round(meteredFeet(movement, steps)),
    allowed: verdict.allowedFeet
  }));
  return false;
}

/**
 * **EVERY STEP OF A MOVE, AS CORE'S GRID MEASURES IT** (the final review of
 * D-757; D-764): the turn's recorded history, its unrecorded history and the
 * passed path laid end to end and measured once through
 * `TokenDocument#measureMovementPath` (14.367, `client/documents/token.mjs`
 * L1094-1186), the measure core took each section's distance with - so the
 * scene's alternating diagonals run along the whole turn, as core's own costing
 * runs them. Each step is its `backward` segment read by
 * `rules/movement.mjs#measuredStep`: the DISTANCE walked, and the SQUARES it
 * entered in feet - the scene's grid distance a space, by its diagonal rule,
 * because every waypoint's own cost is stripped and `squareFeet` measures in its
 * place - or no squares at all on a gridless scene. The first step starts the
 * path and is a step of nothing. `rules/movement.mjs#meteredFeet` meters each
 * step (`stepFeet`): nothing inside a square, core's cost for one entered where
 * core measured one, and the squares where it did not.
 *
 * Null where nothing can be measured - no document, or core threw - and the
 * meter then reads each section whole, as it always did.
 *
 * @param {TokenDocument|null} document
 * @param {object} movement  a TokenMovementOperation or TokenPreMovementOperation
 * @returns {{recorded: object[], unrecorded: object[], passed: object[]}|null}
 *   `{distance, squares}` per waypoint, index for index
 */
function movementSteps(document, movement) {
  const recorded = movement?.history?.recorded?.waypoints ?? [];
  const unrecorded = movement?.history?.unrecorded?.waypoints ?? [];
  const passed = movement?.passed?.waypoints ?? [];
  const path = [...recorded, ...unrecorded, ...passed];
  if (typeof document?.measureMovementPath !== "function" || !path.length) return null;
  try {
    // The grid `measureMovementPath` itself measures on (L1096).
    const gridless = Boolean((document.parent?.grid ?? foundry.documents.BaseScene.defaultGrid)?.isGridless);
    const measured = document.measureMovementPath(path.map(({ cost, ...waypoint }) => waypoint), { cost: squareFeet }).waypoints ?? [];
    const steps = path.map((_, i) => measuredStep(i === 0 ? null : measured[i]?.backward, { gridless }));
    return {
      recorded: steps.slice(0, recorded.length),
      unrecorded: steps.slice(recorded.length, recorded.length + unrecorded.length),
      passed: steps.slice(recorded.length + unrecorded.length)
    };
  } catch {
    return null;
  }
}

export class AzerothCombat extends Combat {
  async _preUpdate(changed, options, user) {
    const allowed = await super._preUpdate(changed, options, user);
    if (allowed === false) return false;
    const prepared = prepareMindControlRound(this, changed, options);
    if (!prepared.ok) {
      ui.notifications?.warn(game.i18n.localize("AZEROTH.MindControl.ScheduleUnresolved"));
      return false;
    }
    return allowed;
  }

  /** Core 14.367 only rebuilds populated turns for combatant updates. A saved
   * control schedule is a Combat flag, so refresh its slots explicitly while
   * leaving the old current state for core's normal transition bookkeeping. */
  _onUpdate(changed, options, userId) {
    const flags = changed.flags?.["azeroth-rpg"];
    const scheduleChanged = flags && (Object.hasOwn(flags, MIND_CONTROL_SCHEDULE)
      || Object.hasOwn(flags, `-=${MIND_CONTROL_SCHEDULE}`));
    if (scheduleChanged || (Object.hasOwn(changed, "round") && this.getFlag("azeroth-rpg", MIND_CONTROL_SCHEDULE))) {
      const prior = this.current;
      this.setupTurns();
      this.current = prior;
    }
    return super._onUpdate(changed, options, userId);
  }

  /**
   * @inheritDoc
   *
   * Replaces core's ordering entirely. Core orders combatant by combatant;
   * this orders **group by group** (D-2529): Bosses, Elites, players, other
   * enemies, so a slower player still acts before a faster Standard enemy and a
   * slow Boss before everybody. Mind Control's saved schedule and Elemental
   * Mastery's extra turns are laid over that order (`_turnSlots`).
   *
   * THIS CANNOT BE DONE IN `_sortCombatants`. Core calls it as a bare
   * comparator — `this.combatants.contents.sort(this._sortCombatants)` — so
   * `this` inside it is undefined and an order built from slots and schedules
   * cannot reach what it needs. Core's own comparator only ever looks at its two
   * arguments, which is why it works there and this one would not.
   */
  setupTurns() {
    this.turns ||= [];

    this.turnSlots = this._turnSlots();
    const turns = this.turnSlots.map(slot => this.combatants.get(slot.id));

    if (this.turn !== null) {
      if (this.turn < 0) this.turn = 0;
      else if (this.turn >= turns.length) {
        this.turn = 0;
        this.round++;
      }
      turns.forEach((c, i) => (c.turnNumber = i));
    }

    this.current = this._getCurrentState(turns[this.turn]);
    if (!this.previous) this.previous = this.current;

    return (this.turns = turns);
  }

  /**
   * The round's turn order, from the pure rule.
   *
   * NOT A PRIVATE METHOD. Core's `prepareDerivedData` calls `setupTurns()`
   * whenever combatants exist, and data preparation runs inside the base
   * constructor - before this class's own constructor body has installed
   * its private brand. Constructing a populated Combat, which every update
   * does for its clone, then threw "Receiver must be an instance of class
   * AzerothCombat" from inside `_safePrepareData` (2026-09-02). The same
   * holds for anything reachable from a getter core reads early.
   */
  _order() {
    return this._turnSlots().map(slot => slot.id);
  }

  _turnSlots() {
    return mindControlScheduledSlots(this._baseTurnSlots(), this.getFlag("azeroth-rpg", MIND_CONTROL_SCHEDULE), this.round);
  }

  /**
   * Unmodified group/extra-turn ordering for control placement and restoration.
   * `turnOrder` stamps each row's `group` off `side` and `weightClass` (D-2529),
   * the same law `AzerothCombatant#group` reads; `elementalTurnSlots` carries it
   * onto every slot, an extra turn taking its owner's.
   */
  _baseTurnSlots() {
    const shaped = this.combatants.map((c, sourceOrder) => ({
      id: c.id,
      sourceOrder,
      name: c.name,
      side: c.side,
      weightClass: c.actor?.system?.weightClass ?? null,
      initiative: c.derivedInitiative,
      actorUuid: c.actor?.isToken && c.actorId ? `Actor.${c.actorId}` : c.actor?.uuid,
      talents: c.actor?.takenTalents?.() ?? [],
      bond: bondOf(c.actor)
    }));
    return elementalTurnSlots(turnOrder(shaped));
  }

  /**
   * Put The Party into this fight (2026-09-06): every character marked as
   * one of the party, by its tokens on the viewed scene where it has any,
   * else by the actor alone. One already in the fight is left as it is.
   * @returns {Promise<Combatant[]>}
   */
  async addParty() {
    const party = game.actors.filter(a => a.isParty);
    const scene = this.scene ?? canvas.scene ?? null;
    const rows = [];
    for (const actor of party) {
      const tokens = scene ? scene.tokens.filter(t => t.actorId === actor.id) : [];
      if (tokens.length) {
        for (const token of tokens) {
          if (this.combatants.some(c => c.tokenId === token.id)) continue;
          rows.push({ actorId: actor.id, tokenId: token.id, sceneId: scene.id });
        }
      } else if (!this.combatants.some(c => c.actorId === actor.id)) {
        rows.push({ actorId: actor.id });
      }
    }
    if (!rows.length) return [];
    return this.createEmbeddedDocuments("Combatant", rows);
  }

  /**
   * @inheritDoc
   *
   * Initiative is never rolled: every combatant is given its derived number,
   * and every pool is set as 02 SS7 says a fight begins - Momentum at 0,
   * Energy and Focus full - before the first turn (D-627). Awaited here, so
   * the GM's click and a test both see it land; the lifecycle methods below
   * are core's and are not.
   */
  async startCombat() {
    // A reused Combat document is a new fight; injury provenance must not
    // classify an earlier encounter's injuries as belonging to this one.
    const injuryEncounter = foundry.utils.randomID();
    await this.setFlag('azeroth-rpg','injuryEncounter',injuryEncounter);
    if (this.getFlag('azeroth-rpg','injuryEncounter') !== injuryEncounter) {
      throw new Error('Combat start could not confirm its injury encounter identity.');
    }
    await this._assignInitiative();
    for (const combatant of this.combatants) await this._fightStart(combatant);
    return super.startCombat();
  }

  /** A combatant's pools as a fight begins. */
  async _fightStart(combatant) {
    const actor = combatant.actor;
    if (!actor?.poolSnapshot) return;
    // **AND ITS ENCOUNTER USES** (02 §7's Charge, the lead's item 13). They
    // were refilled only at `_leaveFight` and at a rest, so a use struck by
    // hand - or one left over from a fight that ended some other way - stayed
    // struck into the next fight, and Charge's free Sunder never came back.
    // *Once per encounter* has to be true at the START of one as well as at
    // the end of the last: a late joiner comes through `_onEnter`, which calls
    // this, so both doors are covered by the one line.
    await actor.resetUses?.("encounter");
    // **AND THE POISON ON A BLADE COATED BEFORE INITIATIVE** (08 §12, D-719).
    // Its minute could not start: `coatingExpired` has no round to count from
    // and 08 no longer takes a poison off with the blow, so a dagger prepared
    // in the corridor laid its poison on every hit for the rest of the session.
    // The clock starts when the blade enters its first fight.
    await this._coatingClocksStart(actor);
    // **04's FANATICISM** (the class talent audit, D-1874: *You begin every fight holding 2 Zeal per
    // rank*): the start's Zeal, read by name; the Zeal no longer carries between fights.
    const fanaticism = actor.talentRanks?.("Fanaticism") ?? 0;
    const zealStart = fanaticismZeal(fanaticism);
    const updates = fightStart(actor.poolSnapshot(), { zealStart, keepsZeal: false });
    if (updates.length) await actor.updatePool(updates);
    // **WHERE TEMPO'S IDLE COUNT STARTS** (the Witch Hunter's final architect review, finding 3): the round this
    // combatant entered the fight - floored at 1, since `startCombat` runs before core moves round 0 to 1 - so a
    // Witch Hunter who joins at round N with no hit yet reads its last hit as round N - 1 (`momentum.mjs#idleDecay`),
    // never the round before the fight's first. Written for a Tempo holder alone; Combo Points keep their reading.
    if (combatant.isOwner && actor.poolSnapshot().some(p => p.kind === "momentum" && p.name === TEMPO)) {
      await combatant.setFlag("azeroth-rpg", "enteredRound", Math.max(1, Math.trunc(Number(this.round)) || 1));
    }
  }

  /**
   * Hand the fight's clock to every coating that was waiting for one
   * (08 §12, D-719).
   *
   * The judgement is `rules/consumables.mjs#coatingStartsIn` and this only
   * writes. The round is this fight's own, floored at 1 because `startCombat`
   * runs before core advances round 0 to round 1 - a poison stamped at round 0
   * would come off a round early. A coating already carrying a LIVE fight is
   * left alone, so nothing re-starts a minute that is already running.
   *
   * **AND A STAMP NAMING A DEAD FIGHT IS RESTARTED HERE** (the final review,
   * 2026-09-13). `_coatingsEndWithFight` takes a poison off when its own fight
   * ends and this is the net under it: a fight deleted while no GM was active,
   * or one reset to round 0, would otherwise leave a `combatId` that
   * `coatingExpired` can never match, and the poison would land on every hit
   * for the rest of the session. The fight the coating names is looked up
   * here, because the rule is pure and `game.combats` is not.
   */
  async _coatingClocksStart(actor) {
    for (const item of actor?.items ?? []) {
      const coating = item.getFlag("azeroth-rpg", "coating") ?? null;
      const named = coating?.laid?.combatId ?? null;
      const laidFightLive = named ? Boolean(game.combats.get(named)?.started) : false;
      if (!coatingStartsIn(coating, { laidFightLive })) continue;
      const laid = { combatId: this.id, round: Math.max(1, this.round ?? 1) };
      // 02's Poisoner's second poison (D-1880) starts its minute beside the first.
      const alsoLaid = coating.also && coatingStartsIn(coating.also, { laidFightLive }) ? { also: { ...coating.also, laid } } : {};
      await item.setFlag("azeroth-rpg", "coating", { ...coating, laid, ...alsoLaid });
    }
  }

  /*
   * The lifecycle (D-627), on v14's own methods. Each runs on the active
   * GM's client only, after the update that moved the turn, and the click
   * that moved it does not await it. `_onExit` also fires for every
   * combatant when the combat is deleted, which is how a fight closed from
   * the sidebar still empties its Momentum and restores its encounter uses.
   */

  /** Resolve landing effects on the designated GM, from the tokens' own scene. */
  async _infernalArrivals(combatants) {
    if (!combatants.some(c => c.actor?.system?.creatureAbilities?.some(a => a.name === "Arrival"))) return;
    try {
      const { advanceInfernalArrivals } = await import("../effects/infernal-arrival.mjs");
      const result = await advanceInfernalArrivals(this, combatants);
      if (!result?.ok || result.results?.some(row => row.feedbackError)) {
        ui.notifications?.warn(game.i18n.localize("AZEROTH.Infernal.ArrivalUnconfirmed"));
      }
    } catch (error) {
      console.warn("azeroth-rpg | Infernal Arrival", error);
      ui.notifications?.warn(game.i18n.localize("AZEROTH.Infernal.ArrivalUnconfirmed"));
    }
  }

  /** @inheritDoc */
  async _onEnter(combatant) {
    await super._onEnter(combatant);
    // A late joiner enters as the others began (02 SS7).
    if (this.started) await this._fightStart(combatant);
    if (this.started) await this._infernalArrivals([combatant]);
    // A character's bound creatures on the scene join beside it (D2 §7, D-643) - on every
    // scene the fight stands on (O-294): core makes a fight unlinked, so `this.scene` is null
    // at the table and the bound creatures never joined (`rules/fight-scenes.mjs`).
    const owner = combatant.actor;
    if (owner?.type === "character") {
      const bound = new Set(boundOf(owner).map(a => a.id));
      const joining = [];
      for (const scene of scenesOfFight(this)) {
        for (const t of scene.tokens) {
          if (bound.has(t.actorId) && !this.combatants.some(c => c.tokenId === t.id && (c.sceneId ?? scene.id) === scene.id)) {
            joining.push({ tokenId: t.id, sceneId: scene.id, actorId: t.actorId });
          }
        }
      }
      if (joining.length) await this.createEmbeddedDocuments("Combatant", joining);
    }
  }

  /** @inheritDoc */
  async _onExit(combatant) {
    await super._onExit(combatant);
    // **WHETHER THE FIGHT ENDED, OR ONE COMBATANT LEFT IT** (the final review,
    // 2026-09-13). Core calls `#onExit` for every combatant when the combat is
    // DELETED and for one when it is removed, and the two want different
    // answers about a poison's minute: the fight ending takes the minute with
    // it, a fighter walking out does not end everybody else's. A deleted
    // combat is gone from the collection by the time `_onDelete` runs, which
    // is the same test `_leaveFight` already uses to decide whether its flags
    // are still writable.
    await this._leaveFight(combatant, { ended: !game.combats.has(this.id) });
  }

  /** A Boss's points full again, the turn's record cleared (14 §1, D-809). */
  async _refreshBossPoints(actor) {
    return refreshBossPoints(actor);
  }

  /** What a Boss's grips strike at the start of its turn (14's Grab, D-809). */
  async _bossGrips(actor) {
    return advanceBossGrips(actor, this);
  }

  /** A creature Sent to a Room back at the round after next (D-809). */
  async _bossRoundStart() {
    return bossRoundStart(this).catch(err => {
      console.warn("azeroth-rpg | a Boss Action's round start", err);
      return null;
    });
  }

  /** A turn that passes, in words, or null (a body arriving next round, a creature away; D-809). */
  _bossTurnSkip(combatant) {
    return bossTurnSkip(combatant, this);
  }

  /** @inheritDoc */
  async _onStartRound(context) {
    await super._onStartRound(context);
    // Core awaits round-start before the first turn. Tracker preparation alone
    // must never trigger a landing; the combat ledger prevents rewind/re-entry.
    if (context.round === 1 && !context.skipped) await this._infernalArrivals([...this.combatants]);
    // The order is re-derived each round, so a Dexterity or a level that
    // moved mid-fight counts, whoever advanced the round; every budget is
    // fresh, the off hand's one blow being per ROUND (06 SS2).
    await this._assignInitiative();
    for (const combatant of this.combatants) {
      // The Reaction is carried, not refreshed: it comes back at the creature's own turn (D-915).
      await combatant.resetBudget({ roundStart: true });
      if (combatant.getFlag("azeroth-rpg", "round") !== undefined) await combatant.unsetFlag("azeroth-rpg", "round");
      // 14 §1: *they refresh at the top of the round and unspent ones are
      // lost.* Full again, whatever is left (D-691), and the turn's record of
      // the last press cleared - through the points' one writer (D-809).
      await this._refreshBossPoints?.(combatant.actor);
    }
    // A creature Sent to a Room comes back at the start of the round after next (D-809).
    await this._bossRoundStart?.();
    // **02's HEALING STREAM HEALS EVERY ALLY IN REACH AT THE ROUND'S START** (D-2539; the lead:
    // *"Healing stream totem should heal every friendly target in the radius for 1 at the start of
    // each round"*): from the round's start and never from a turn, once a round a totem.
    if (!context.skipped) {
      try {
        await (await import("../effects/restorative-totems.mjs")).healingStreamRound(this, context.round);
      } catch (err) {
        console.warn("azeroth-rpg | Healing Stream round", err);
      }
    }
  }

  /** @inheritDoc */
  async _onStartTurn(combatant, context) {
    restoreCombatEffectTracking(combatant, {...context, combat: this});
    await super._onStartTurn(combatant, context);
    await import("../effects/school-expansion.mjs").then(m=>m.turn(combatant.actor));
    // **A TURN THAT PASSES** (14 §1, D-809): a body a Boss Action called *acts on his
    // side from the next round*, and a creature Sent to a Room is out of the fight
    // until the round after next. Said in words, and the tracker moves on.
    const skip = this._bossTurnSkip?.(combatant) ?? null;
    if (skip) {
      await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: combatant.actor }), content: `<p class="azeroth-drain">${skip}</p>`, flags: { "azeroth-rpg": { kind: "tick" } } });
      await this.nextTurn();
      return;
    }
    const lunarDamage = combatant.getFlag("azeroth-rpg", LUNAR_DAMAGE_FLAG);
    if (lunarDamage !== undefined) await combatant.setFlag("azeroth-rpg", LUNAR_DAMAGE_FLAG, advanceLunarDamage(lunarDamage));
    // **02's FOCUS REFILLS ONLY AFTER A STILL TURN** (*It refills at 2 at the start of
    // any turn in which you have neither moved nor been Engaged*; the Legacy branches'
    // door 9): the creature's last turn's record, read BEFORE the reset below, and
    // Engaged measured as this turn starts. It refilled on every turn before.
    // **ENGAGED IS MEASURED IN THE COMBATANT'S OWN FIGHT** (the B1 review): its token
    // and every other combatant's, on their scene's own grid (`engagedInFight`), never
    // the viewed canvas - the active GM may be looking at another scene.
    const still = holdsFocus(combatant.actor) ? focusRefills({
      // 02's Aspect of the Cheetah: *you gain your Focus even if you moved during your last turn, if
      // you were not Engaged* - judged before the loss below is taken off (O-971: a hit taken since
      // blocks it, as the sentence reads).
      moved: combatant.getFlag("azeroth-rpg", "lastTurn")?.moved === true && !cheetahKeepsFocus(combatant.actor),
      engaged: combatant.getFlag("azeroth-rpg", "lastTurn")?.engaged === true || engagedInFight(combatant)
    }) : true;
    // **THE CHEETAH'S LOSS ENDS** (*until the start of your next turn*): the mark comes off.
    try {
      await aspectTurnStart(combatant.actor);
    } catch (err) {
      console.warn("azeroth-rpg | the Cheetah's turn start", err);
    }
    // Reactions refresh at the start of your turn (06 SS6), and so does Energy
    // (05 SS12: "refills 3 a turn"); Focus as above ("refills 2 a turn"). The combatant's
    // OWN turn: what refreshes only then (Ten Thousand Years' second Reaction) is cleared.
    await combatant.resetBudget({ ownTurn: true });
    // **THE NECROMANCER'S TURN** (02 §7; 07's Plague of Undeath): a plague ghoul queued is offered,
    // and the raised dead still at 0 Health with no offer standing collapse.
    if (combatant.actor?.type === "character") {
      try {
        await hordeTurnStart(combatant.actor);
      } catch (err) {
        console.warn("azeroth-rpg | horde turn start", err);
      }
    }
    // **08 §20's THE DARKMASTER'S ROD** (*Each of your raised dead within 30 feet of you ... ends
    // **Frightened** at the start of its turn*; D-2158): the conditions a laid aura names on this
    // creature (`rules/auras.mjs#auraEndsAtTurn`), ended here where the other turn-start work runs.
    try {
      const ending = auraEndsAtTurn(combatant.actor?.effects ?? []).filter(id => combatant.actor?.statuses?.has?.(id));
      for (const id of ending) {
        await combatant.actor.toggleStatusEffect(id, { active: false });
        await ChatMessage.create({
          speaker: ChatMessage.getSpeaker({ actor: combatant.actor }),
          content: `<p class="azeroth-drain">${foundry.utils.escapeHTML(game.i18n.format("AZEROTH.Aura.EndsAtTurn", { name: combatant.actor.name, condition: game.i18n.localize(AZEROTH.conditions[id] ?? id) }))}</p>`,
          flags: { "azeroth-rpg": { kind: "tick" } }
        });
      }
    } catch (err) {
      console.warn("azeroth-rpg | an aura's turn-start ending", err);
    }
    // **04's REGENERATING TISSUE AND UNHOLY FERVOR** (Phase 4c-T): a ghoul's or an Abomination's
    // mending at its own turn's start, and the Health a fervent ally loses at its next one.
    try {
      const { necroTalentTurnStart } = await import("../effects/necromancer-talents.mjs");
      await necroTalentTurnStart(combatant);
    } catch (err) {
      console.warn("azeroth-rpg | Necromancer talents' turn start", err);
    }
    // **04's LATCH ON** (the Sovereign: *At the start of each of your turns while you are latched on, your prey
    // takes Shadow damage equal to your tier, and you regain that much Health*): only a Sovereign who holds it.
    if (combatant.actor?.type === "character" && combatant.actor.talentRanks?.("Latch On") > 0) {
      try {
        const { sovereignTurnStart } = await import("../effects/sovereign-features.mjs");
        await sovereignTurnStart(this, combatant);
      } catch (err) {
        console.warn("azeroth-rpg | Latch On's turn start", err);
      }
    }
    // **04's PLAGUE BLADDER** (*Each enemy that starts its turn within 5 feet of it makes a Body
    // Resilience Test against your Spell DC*; the lead's Q7 of the 4b review: *"auto"*): each grafted
    // enemy within 5 feet asks the creature starting its turn (`effects/graft-riders.mjs`).
    try {
      const { bladderTurnStart } = await import("../effects/graft-riders.mjs");
      await bladderTurnStart(combatant);
    } catch (err) {
      console.warn("azeroth-rpg | Plague Bladder", err);
    }
    // **08 §13's GOBLIN BOMB DISPENSER** (*Drops a Big Iron Bomb at your feet each turn for a minute*; Phase 10):
    // the bomb its carrier owes at the start of the user's own turn (`effects/gear-devices.mjs`).
    try {
      const { dispenserTurnStart } = await import("../effects/gear-devices.mjs");
      await dispenserTurnStart(this, combatant);
    } catch (err) {
      console.warn("azeroth-rpg | Goblin Bomb Dispenser", err);
    }
    // **A TINKER'S CONSTRUCTS START THEIR SHARED TURN WITH THE TINKER'S OWN** (04's The
    // Bench, *each turn*; the B2 review), not with the round.
    if (combatant.getFlag("azeroth-rpg", "constructTurn") !== undefined) await combatant.resetConstructTurn();
    await combatant.actor?.refillTurn?.({ still });
    // **THE VOIDCALLER'S MURMUR RISES 2 AS ITS TURN STARTS IN A FIGHT** (02 §7; D-2254): the named `turn` gain
    // through the one pool door (`effects/murmur.mjs#murmurTurnStart`). A fault is said and the turn goes on.
    // **AND WHAT THE VOIDCALLER'S FEATURES DO AS A TURN STARTS** (02 §7; slice VC-A): Brimming's Test where the gain
    // spilled (`effects/voidcaller-features.mjs#brimmingAfterGain`), the Brimmed chip cleared on the Voidcaller's own
    // turn, and the Face Beneath's and A Thousand Eyes' Spirit Test for an enemy starting its turn in reach.
    let murmurGained = null;
    try {
      const { murmurTurnStart } = await import("../effects/murmur.mjs");
      murmurGained = await murmurTurnStart(combatant.actor);
    } catch (err) {
      console.warn("azeroth-rpg | Murmur's turn gain", err);
    }
    try {
      const { brimmingAfterGain, voidcallerTurnStart } = await import("../effects/voidcaller-features.mjs");
      await voidcallerTurnStart(combatant);
      await brimmingAfterGain(combatant.actor, murmurGained);
    } catch (err) {
      console.warn("azeroth-rpg | the Voidcaller's turn", err);
    }
    // **07 §14's LURE OF THE DEEP AND N'ZOTH'S MAW** (VC-C2): the Lure's walk toward its point and the Maw's lost turn
    // (`effects/voidcaller-spell-states.mjs#vcSpellsTurnStart`).
    await import("../effects/voidcaller-spell-states.mjs").then(m => m.vcSpellsTurnStart(combatant)).catch(err => console.warn("azeroth-rpg | a Voidcaller spell's turn start", err));
    // Guard holds until your next turn (05 SS10).
    const actor = combatant.actor;
    if (actor?.statuses?.has("guarded")) await actor.toggleStatusEffect("guarded", { active: false });
    // **07's DEVOUR THE SPELL, BEFORE THE UPKEEP** (*Cast this at the start of the turn of a creature ... that is
    // Sustaining a spell of tier 3 or lower, before it pays that spell's upkeep*; D-1717, D-1726): an in-flight gate
    // on the active GM's client, awaited before `_turnTicks` pays the upkeep. A fault is said and the turn goes on.
    try {
      const { devourTurnStart } = await import("../effects/devour-the-spell-reaction.mjs");
      await devourTurnStart(this, combatant);
    } catch (err) {
      console.warn("azeroth-rpg | Devour the Spell's turn start", err);
    }
    await this._turnTicks(combatant);
    try {
      const { advanceInfernalImmolation } = await import("../effects/infernal-immolation.mjs");
      const immolation = await advanceInfernalImmolation(this, combatant);
      if (!immolation.ok || immolation.results.some(row => row.feedbackError)) {
        ui.notifications?.warn(game.i18n.localize("AZEROTH.Infernal.TickUnconfirmed"));
      }
    } catch (error) {
      console.warn("azeroth-rpg | Infernal Immolation turn", error);
      ui.notifications?.warn(game.i18n.localize("AZEROTH.Infernal.TickUnconfirmed"));
    }
    // Resolve the next-turn command after start-of-turn harm, which may have
    // ended the charm. Claim it before posting so a repeated lifecycle call
    // cannot instruct the creature to take another compelled turn.
    try {
      const { beginSeductionTurn } = await import("../effects/seduction-turn.mjs");
      const commands = await beginSeductionTurn(this, combatant);
      for (const effect of commands) {
        await this._prompt(actor, { purpose: "seduction", noTest: true, ownerSees: true, seduction: true,
          effectId: effect.id, title: "Seduction",
          text: "Spend this turn moving toward the succubus that Charmed you. Use normal movement limits and a legal path. The charm ends at the end of this turn, or if the succubus or one of its allies harms you." });
      }
    } catch (error) {
      console.warn("azeroth-rpg | Seduction turn could not be confirmed", error);
      ui.notifications?.warn("Seduction's turn instruction could not be confirmed. Check the target's effect before resolving its turn.");
    }
    // **AN ESCAPE ON THE CREATURE'S OWN ACTION** (07's Frost Nova: *Entangled until it
    // spends an action and passes another Reflex Resilience Test*; D-778): offered as
    // its turn begins, the action spent only by a Test it makes.
    await this._escapePrompts(combatant, "action").catch(err => console.warn("azeroth-rpg | an escape prompt", err));
  }

  /**
   * A prompt card at a turn's boundary (D-628, D-629): one Test button naming
   * its actor, and Stabilized where the track is the dying one. **And the Test 07
   * gives a held or Stunned creature** (D-778): its Resilience, the effect it would
   * end, and the escape on the card's own flag, which its one press is recorded under.
   */
  async _prompt(actor, options) {
    // **THE ONE PROMPT WRITER** (the Legacy branches' B3): `effects/prompts.mjs#postPrompt`,
    // which the Death Step's own door posts 06 §10's offer through as well.
    return postPrompt(actor, options);
  }

  /**
   * **THE TEST 07 GIVES A HELD OR STUNNED CREATURE, OFFERED ON ITS TURN** (D-778;
   * the lead, 2026-10-03, on O-159: *"Yes."*): one prompt for each condition it
   * carries whose escape is offered on this beat - `action` as its turn begins (Frost
   * Nova, Ice Shackles, Entangling Vines), `turnEnd` as it ends (Absolute Zero's Stun,
   * Rimebind's and Thornguard's Entangled). The button is the Resist door's
   * (`dice/chat.mjs#rollResists`, purpose `escape`), at the caster's Spell DC the
   * cast recorded, with the talents' Banes on it.
   *
   * @param {Combatant} combatant
   * @param {"action"|"turnEnd"} on
   */
  async _escapePrompts(combatant, on) {
    const actor = combatant?.actor ?? null;
    if (!actor || combatant.isDefeated) return;
    // **ONLY WHERE A COMPEL CARRIER LACKS ITS REPEAT TEST** (team IMP, after fix run MC-R): the
    // repair's own first filter, asked before the `import()` that alone cost about 1 s a turn.
    if (on === "turnEnd" && compelRepairDue(actor.effects)) {
      const { repairCompelEscapes } = await import("../effects/compel.mjs");
      const repaired = await repairCompelEscapes(actor);
      if (repaired.unresolved) ui.notifications?.warn(game.i18n.format("AZEROTH.Compel.RepeatUnresolved", { name: actor.name }));
    }
    const plain = (actor.effects ?? []).map(e => ({
      id: e.id, statuses: [...(e.statuses ?? [])], flags: e.flags ?? {}, disabled: e.disabled === true || e.active === false
    }));
    // **CUTTING GEAR, OFFERED AS THE TURN BEGINS** (the lead, 2026-10-22: *"Give
    // constructs a trait or ability that allows them to end one Entangled condition per
    // turn no action required."*): a creature whose block names it, Entangled as its
    // turn opens, is offered the free end on a prompt its owner sees - pressed through
    // `effects/legacy-uses.mjs#useCuttingGear`, once a turn. The escape prompts below
    // stand beside it.
    if (on === "action" && holdsCuttingGear(actor.system?.creatureAbilities ?? [])) {
      const held = plain.find(e => !e.disabled && e.statuses.includes(CUTTING_GEAR.condition));
      if (held) {
        const condition = game.i18n.localize(AZEROTH.conditions[CUTTING_GEAR.condition] ?? CUTTING_GEAR.condition);
        await this._prompt(actor, {
          purpose: "cuttingGear", noTest: true, cuttingGear: true, ownerSees: true, effectId: held.id,
          title: game.i18n.localize("AZEROTH.CuttingGear.Title"),
          text: game.i18n.format("AZEROTH.CuttingGear.Prompt", { name: actor.name, condition })
        });
      }
    }
    for (const { id, escape } of escapesDue(plain, on)) {
      const resilience = game.i18n.localize(AZEROTH.resiliences[escape.resilience] ?? escape.resilience);
      const condition = game.i18n.localize(escapeLabelKey(escape) ?? AZEROTH.conditions[escape.condition] ?? escape.condition);
      // **04's SOVEREIGN WILL** (*When a creature repeats a Resilience Test to end one of your blood curses, it
      // takes a −1 penalty per rank on that Test*): on an escape riding a blood curse's effect, the curser's
      // rank laid on the DC the prompt rolls at - the same arithmetic as the penalty, said on the card.
      const curseTag = plain.find(e => e.id === id)?.flags?.["azeroth-rpg"]?.bloodCurse ?? null;
      let willRank = 0;
      if (curseTag) {
        try {
          willRank = fromUuidSync(curseTag.source ?? escape.by ?? "")?.talentRanks?.("Sovereign Will") ?? 0;
        } catch {
          willRank = 0;
        }
      }
      const will = sovereignWillPenalty(willRank);
      const dcNow = Number.isFinite(escape.dc) ? escape.dc + will : escape.dc;
      await this._prompt(actor, {
        purpose: "escape", ownerSees: true, resilience: escape.resilience, effectId: id, escape, dc: dcNow,
        title: game.i18n.format("AZEROTH.Escape.Title", { condition }),
        text: game.i18n.format(on === "action"
          ? (escapeAction(actor.takenTalents?.() ?? [], escape) === "half" ? "AZEROTH.Escape.PromptHalf" : "AZEROTH.Escape.PromptAction")
          : "AZEROTH.Escape.PromptTurnEnd", {
          name: actor.name, condition, source: escape.source, resilience, dc: dcNow ?? "—", banes: escape.banes
        }) + (will ? ` ${game.i18n.format("AZEROTH.Sovereign.WillPenalty", { n: will, talent: "Sovereign Will" })}` : ""),
        testLabel: game.i18n.format("AZEROTH.Card.ResistTest", { resilience, dc: dcNow ?? "—" })
      });
    }
  }

  /**
   * The start of a turn's ticks (D-628): Bleeding takes its Health, armor and
   * Ward not applying; a Sustain pays its Power or ends. One card line each.
   */
  async _turnTicks(combatant) {
    const actor = combatant.actor;
    if (!actor) return;
    const lines = [];
    // The dying track (06 SS8, D-629): at 0 Health and not stabilized, the
    // turn opens with a DC 12 Body Resilience Test - the table's roll, from
    // a card - and a failure takes a Death Step.
    // 02's Claimed makes *no Body Resilience Test for Death Steps* (the Soulwarden; agent SW-A): it is not Dying.
    if (actor.type === "character" && (actor.system?.health?.value ?? 0) <= 0 && !actor.getFlag("azeroth-rpg", "stabilized")
      && claimedTurnTest({ claimed: claimedOfActor(actor) !== null })
      && (actor.system?.deathSteps ?? 0) < (actor.system?.deathStepLimit ?? AZEROTH.DEATH_STEPS)) {
      await this._prompt(actor, {
        purpose: "deathStep",
        cardClass: "azeroth-card-critical",
        title: game.i18n.localize("AZEROTH.Sheet.Dying"),
        text: game.i18n.format("AZEROTH.Combat.DyingPrompt", { name: actor.name, steps: actor.system.deathSteps ?? 0, max: actor.system?.deathStepLimit ?? AZEROTH.DEATH_STEPS }),
        testLabel: game.i18n.format("AZEROTH.Card.ResistTest", { resilience: game.i18n.localize(AZEROTH.resiliences.body), dc: AZEROTH.DEATH_STEP_DC }),
        dc: AZEROTH.DEATH_STEP_DC,
        stabilize: true
      });
    }
    // **THE TURN IN THE SPIRIT REALM** (06 §10: *On your turn, in this order: 1. Make the
    // Body Resilience Test at DC 12 ... 2. Take one Half-Action in the Spirit Realm*; the
    // Legacy branches' door 10): after the Death Step's own prompt, one card its owner
    // sees - the Half-Actions the turn holds, Look, Speak, Walk and Refuse the GM's to
    // answer, **Reach**'s Test (*Spirit Resilience at DC 18*) and, from the second Death
    // Step, the offer (*The offer stands until you die or leave*), taken on the card.
    const realm = actor.type === "character" ? realmStateFor(actor) : null;
    const offers = realm ? realmTurnOffers(realm, { dying: dyingNow(actor), steps: actor.system?.deathSteps ?? 0 }) : { reach: false, offer: false };
    if (offers.reach) {
      await this._prompt(actor, {
        purpose: "reach", resilience: SPIRIT_REALM.reach.resilience, dc: SPIRIT_REALM.reach.dc, cardClass: "azeroth-card-critical",
        title: game.i18n.localize("AZEROTH.Spirit.Title"), text: realmTurnText(actor, realm),
        testLabel: game.i18n.format("AZEROTH.Spirit.ReachTest", { resilience: game.i18n.localize(AZEROTH.resiliences[SPIRIT_REALM.reach.resilience]), dc: SPIRIT_REALM.reach.dc }),
        offer: offers.offer, ownerSees: true
      });
    }
    const bleeding = actor.effects.filter(e => e.statuses?.has("bleeding")).map(e => e.getFlag("azeroth-rpg", "value") ?? 1);
    if (bleeding.length) {
      const health = actor.system?.health?.value ?? 0;
      const tick = bleedTick({ bleeding, health, dying: health <= 0 });
      if (tick.bled > 0) {
        // *You lose X Health* (A1): no temporary Health is touched (05), and 07's
        // Aegis floor - *by any source* - still holds (D-777).
        await actor.loseHealth(tick.bled);
        lines.push(game.i18n.format("AZEROTH.Combat.Bled", { name: actor.name, amount: tick.bled }));
      } else if (tick.deathStep && actor.takeDeathStep) {
        await actor.takeDeathStep();
        lines.push(game.i18n.format("AZEROTH.Combat.BledStep", { name: actor.name }));
      }
    }
    // SCORCHED (A1, D-695): Bleeding's twin, beside it because it is the same
    // beat of the turn. The difference is that it is FIRE, so 05 §15's Immune
    // and Vulnerable answer it - the pure rule routes the total through
    // `mitigation.mjs` with the school named, passing no Armor Point and Ward 0
    // because A1's entry says neither applies. Nothing decays: A1 gives it
    // "values from separate sources add together" and no ceiling, exactly as
    // Bleeding has since D-628.
    const scorched = actor.effects.filter(e => e.statuses?.has("scorched")).map(e => e.getFlag("azeroth-rpg", "value") ?? 1);
    if (scorched.length) {
      const health = actor.system?.health?.value ?? 0;
      const burn = scorchTick({
        scorched, health, dying: health <= 0,
        fireTakenBonus: buffetStacks([...(actor.effects ?? [])], game.time?.worldTime),
        immune: actor.system?.immune ?? [],
        vulnerable: actor.system?.vulnerable ?? [],
        school: AZEROTH.SCORCHED_SCHOOL
      });
      if (burn.burned > 0) {
        // Past armor and Ward, as A1 says, and never through `applyDamage`'s struck
        // door, which would roll a Critical Injury - but DAMAGE, so 05's temporary
        // Health takes it first (D-777).
        await actor.takeStraightDamage(burn.burned);
        // THE TYPE IS RECORDED (D-691's own flag): 14's Regeneration is
        // withheld *unless it has taken Fire damage since the end of its last
        // turn*, and a creature burning at the start of its turn has. Written
        // here rather than through `applyDamage`, which drops the type on any
        // call that is not a blow.
        if (combatant?.isOwner) {
          const taken = combatant.getFlag("azeroth-rpg", "damageTypes") ?? [];
          if (!taken.includes(AZEROTH.SCORCHED_SCHOOL)) {
            await combatant.setFlag("azeroth-rpg", "damageTypes", [...taken, AZEROTH.SCORCHED_SCHOOL]);
          }
        }
        lines.push(game.i18n.format(burn.vulnerable ? "AZEROTH.Combat.ScorchedVulnerable" : "AZEROTH.Combat.Scorched",
          { name: actor.name, amount: burn.burned }));
      } else if (burn.immune) {
        lines.push(game.i18n.format("AZEROTH.Combat.ScorchedImmune", { name: actor.name }));
      }
    }
    // AN AREA THAT STRIKES AT THE START OF A TURN (D-756): Consecration's Holy,
    // Rain of Fire's Fire, Healing Rain's Health. Beside Scorched because it is
    // the same beat, and BEFORE the regeneration below, so a Fire tick withholds
    // this turn's mending as 14 says it does.
    // **07 §12's DILATION, THE HALF PUT OFF** (D-866; the 2a review, M2): landed FIRST, before any
    // of this turn's ticks, so a tick taken under Dilation now - put off in its turn - waits for
    // the next turn rather than landing in this same pass. **04's Unmade Wound is asked first**
    // (O-274, D-880): the turn's Half-Actions are fresh here, so the Guardian may erase what
    // Borrowed Time put off before it lands (`turnStart`).
    if (!combatant?.isDefeated && !(actor.type === "npc" && (actor.system?.health?.value ?? 0) <= 0)) {
      for (const line of (await this._landDeferred?.(actor, { turnStart: true })) ?? []) lines.push(line);
    }
    for (const line of await this._areaTicks(combatant)) lines.push(line);
    // **AND WHAT IS LAID ON THE CREATURE ITSELF** (D-770; the lead: *"Build
    // the tick now"*): Rejuvenation's Health, Immolate's Fire, a poison's
    // damage a turn - the same beat as the area's, after it, and before the
    // regeneration below for the same reason.
    for (const line of await this._effectTicks(combatant)) lines.push(line);
    // A poison carried until it is cured lands its turn beat (D12), beside the other ticks laid on the creature.
    if (combatant?.actor && !combatant.isDefeated) for (const line of await advanceAfflictionsInFight(combatant.actor)) lines.push(line);
    // Burning (10 §4, 2026-09-06): 1 damage at the start of each turn that
    // nothing mitigates - straight to Health, no armor, no Ward.
    for (const tick of actor.system?.corruptionEffects?.ticks ?? []) {
      if (!(tick.damage > 0) || (actor.system?.health?.value ?? 0) <= 0) continue;
      // *1 damage* (10 §4): damage, so 05's temporary Health takes it first (D-777).
      await actor.takeStraightDamage(tick.damage);
      lines.push(game.i18n.format("AZEROTH.Combat.Burned", { name: actor.name, amount: tick.damage, rung: tick.name }));
    }
    // A CREATURE'S REGENERATION (14, D-691): Health at the start of each of
    // its turns, withheld where it has taken the named damage since the end
    // of its last one - which is what the round flag's `damageTypes` records.
    // A creature at 0 Health is down and stops mending itself.
    for (const line of this._regeneration(actor, combatant)) {
      if (line.healed > 0) await actor.adjustHealth(line.healed);
      lines.push(line.text);
    }
    // **WHAT THE SIGNATURES ON WHAT IS WORN GIVE BACK** (08 §20, D-692): 95
    // Classic finds say *at the start of each of your turns, regain 1 Mana* or
    // the same in Health, and nothing read one. It sits beside the creature's
    // regeneration because it is the same beat of the turn; the difference is
    // that a character's comes off the things they are wearing.
    for (const line of await this._signatureTicks(actor)) lines.push(line);
    // **08 §20's PYLON TETHER AND STAGHELM'S REGRET** (D-912): the Warlock's tether at
    // the Warlock's own turn start, and the Health this creature begins its turn with.
    // Guarded: neither stops the turn.
    try {
      const { landTethers, recordTurnStartHealth } = await import("../effects/legendary-doors.mjs");
      for (const line of await landTethers(combatant)) lines.push(line);
      await recordTurnStartHealth(combatant);
    } catch (err) {
      console.warn("azeroth-rpg | a Legendary at the turn start", err);
    }
    // **THE CHRONOMANCER'S TURN-START DOORS** (02 §7, 04; stage 2b): Master of Hours' stacking
    // Half-Actions, and what Recurrence and Echoing Sands land again at the caster's turn
    // start (`effects/chronomancer.mjs#chronoTurnStart`). Guarded: none stops the turn.
    try {
      const { chronoTurnStart } = await import("../effects/chronomancer.mjs");
      for (const line of await chronoTurnStart(combatant)) lines.push(line);
    } catch (err) {
      console.warn("azeroth-rpg | a Chronomancer's turn start", err);
    }
    // **THE DEATH KNIGHT'S TURN-START DOORS** (04's Remorseless Winter and Frozen Desecration; run
    // F4a): an enemy starting its turn inside a knight's winter or Desecration
    // (`effects/death-knight-talents.mjs#dkTurnStart`). Guarded: neither stops the turn.
    try {
      const { dkTurnStart } = await import("../effects/death-knight-talents.mjs");
      for (const line of await dkTurnStart(combatant)) lines.push(line);
    } catch (err) {
      console.warn("azeroth-rpg | a Death Knight's turn start", err);
    }
    // **THE CHAMPION'S TURN-START DOORS** (04; stage 3B): the Half-Action a Hasten gave this
    // creature for this turn, given now that the budget is reset (`takeHastened`), and the
    // Blue Drake's Mana to each ally within 30 feet as the drake's own turn starts. Guarded:
    // neither stops the turn.
    try {
      const { blueDrakeTurn, takeHastened } = await import("../effects/chromatic-flights.mjs");
      for (const line of await takeHastened(combatant)) lines.push(line);
      for (const line of await blueDrakeTurn(combatant)) lines.push(line);
    } catch (err) {
      console.warn("azeroth-rpg | a Champion's turn start", err);
    }
    // **AND WHAT A TALENT GIVES BACK** (04's Blood Craze: *While you hold more
    // than 7 Rage, recover 1 Health per rank at the start of each of your
    // turns*; D-772), at the same beat.
    for (const line of await this._talentTicks(actor)) lines.push(line);
    // **A POISON'S MINUTE IS UP** (08 §12, D-719): *it lasts for one minute and
    // lands on every hit the weapon makes in that time.* Ten rounds, counted
    // from the round it was laid in, at the COATER's own turn - the clock is
    // theirs and nobody else's turn should take it off their blade.
    for (const line of await this._coatingsWornOff(actor)) lines.push(line);
    const sustaining = actor.getFlag?.("azeroth-rpg", "sustaining") ?? [];
    if (sustaining.length && actor.poolSnapshot) {
      // **EACH SUSTAIN PAYS ITS OWN ENTRY'S UPKEEP** (the lead, 2026-10-03, on O-163:
      // *"cost by the entry or 1 Power if not mentioned."*; D-778): the number the
      // cast wrote on the entry (07's *While sustaining this spell you pay N Mana* -
      // and Health, for Felfire Aura and Felstep), else the held spell's own words,
      // else 05's 1. **A TALENT TAKES ITS SHARE OFF THE MANA** (`upkeepFor`): Mana
      // Shield at rank 2 and Soul Reaper hold theirs free (D-775), Arcane
      // Concentration takes its rank off each to a minimum of 1, and Netherwind -
      // while Shape the Weave is held - the count held as the turn starts. The
      // Health is the caster's own, never below 1 (05, *Spending Health*).
      const holdTalents = actor.type === "character" ? (actor.takenTalents?.() ?? []) : [];
      const weave = actor.hasFeature?.("Shape the Weave") === true;
      const activeHeld = sustaining.filter(entry => !sustainEntryTransferPending(entry)).length;
      // **FOR A NUMBER OF EFFECTS** (04's Arcane Concentration, the class talent audit: *for a number
      // of effects equal to your rank*; D-1890): each Sustain's place among the held ones that pay
      // Mana, in the order the caster holds them, which `upkeepFor`'s `index` reads.
      const manaOrder = sustaining.filter(entry => !sustainEntryTransferPending(entry)
        && (upkeepOf(entry, actor.items?.get?.(entry?.spellId)?.system ?? null)?.mana ?? 0) > 0);
      const costOf = entry => upkeepCost(
        upkeepOf(entry, actor.items?.get?.(entry?.spellId)?.system ?? null),
        upkeepFor(holdTalents, { name: entry?.name ?? "", held: activeHeld, weave, index: manaOrder.indexOf(entry) })
      );
      const r = upkeep(sustaining, actor.poolSnapshot(), { costOf, health: actor.system?.health?.value ?? null });
      // **AN UPKEEP SHORT OF VITAE TAKES HEALTH** (02 §7; the San'layn and Sovereign plan's V4): the drain
      // pulse rides the same write (`sovereign-core.mjs#upkeepOverflowOptions`), and 0 Health so paid
      // leaves the Sovereign Prone and Dying with no Critical Injury.
      const vitaeOptions = upkeepOverflowOptions(actor, r);
      if (r.updates.length) await actor.updatePool(r.updates, r.health !== null ? { "system.health.value": r.health } : {}, vitaeOptions);
      else if (r.health !== null) await actor.update({ "system.health.value": r.health }, vitaeOptions);
      if (vitaeOptions.azerothVitaeOverflow && r.health === 0) await afterOverflowToZero(actor);
      if (r.ended.length) {
        await actor.setFlag("azeroth-rpg", "sustaining", r.kept);
        for (const e of r.ended) {
          lines.push(game.i18n.format("AZEROTH.Combat.SustainEnded", { name: actor.name, spell: e.name }));
          // What the Sustain held goes with it (D-657; closes O-93).
          await liftSpellEffects(actor, actor.items.get(e.spellId)?.uuid ?? e.uuid ?? null, e.cast ?? null);
        }
      }
      // What the upkeep came to, in words (D-778): the Mana and the Health paid -
      // Felstep's is Health alone, Felfire Aura's both.
      // Only the Sustains paid in Mana or Health (the 1B review, item 3): one a talent's
      // pool paid is said on its own line below and is not in this count.
      const paidCount = r.paidCount ?? 0;
      // A pool a talent named (the Champion's Rage, Shadowcraft's Focus) is said by
      // its own name; the Mana line below counts Mana alone (the Chromatic Champion
      // plan, finding 2).
      for (const [poolName, amount] of Object.entries(r.paidIn ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
        lines.push(game.i18n.format("AZEROTH.Combat.SustainPaidPool", {
          name: actor.name, amount, pool: game.i18n.localize(AZEROTH.poolTypes[poolName] ?? poolName)
        }));
      }
      if (paidCount > 0 && (r.paid.mana > 0 || r.paid.health > 0)) {
        const paidKey = r.paid.health > 0
          ? (r.paid.mana > 0 ? "AZEROTH.Combat.SustainPaidBoth" : "AZEROTH.Combat.SustainPaidHealth")
          : "AZEROTH.Combat.SustainPaidMana";
        lines.push(game.i18n.format(paidKey, {
          name: actor.name, count: paidCount, mana: r.paid.mana, health: r.paid.health
        }));
      }
      for (const e of r.free) lines.push(game.i18n.format("AZEROTH.Combat.SustainFree", { name: actor.name, spell: e.name }));
      for (const e of r.suspended) lines.push(game.i18n.format("AZEROTH.Spellsteal.UpkeepSuspended", { name: actor.name, spell: e.name }));
    }
    // **04's EYE OF THE STORM AND TIDE OF THE ANCESTORS** (the class talent audit's B7 and B8,
    // D-1886, D-1887), after the upkeep: an Eye whose Sustain went unpaid strikes nothing.
    if (actor.type === "character") {
      const shamanLines = await import("../effects/audit-cunning.mjs").then(m => m.shamanTurnStart(actor)).catch(err => { console.warn("azeroth-rpg | a shaman capstone's turn", err); return []; });
      for (const line of shamanLines) lines.push(line);
    }
    // **HOARFROST GROWS** at the start of each of its caster's turns (07,
    // D-757), after the upkeep: an area whose Sustain went unpaid is swept by
    // the flag's own hook, which is queued ahead of this.
    const scene = combatant.token?.parent ?? null;
    // Capture Starfall only after upkeep. Later placement/movement cannot
    // manufacture a missed start-of-turn strike through the player query.
    if (scene) {
      const { beginStarfallTurn } = await import("../effects/starfall-turn.mjs");
      const starfall = await beginStarfallTurn(this, combatant);
      if (!starfall.ok) console.warn("azeroth-rpg | Starfall turn snapshot unconfirmed", starfall.reason);
      else {
        const { postStarfallOffers } = await import("../effects/starfall-offers.mjs");
        await postStarfallOffers(this).catch(error => {
          console.warn("azeroth-rpg | Starfall offer", error);
          ui.notifications?.warn(game.i18n.localize("AZEROTH.Starfall.Unavailable"));
        });
      }
    }
    if (scene) await growAreas(scene, actor, combatant.token).catch(err => console.warn("azeroth-rpg | an area did not grow", err));
    // **NETHER RIFT'S TEST AT THE CASTER'S TURN** (the B9a pass; the lead: *"Build the
    // triggers"*), after the upkeep as the growth is: every creature within the area's
    // reach of its centre is posted its Test card, the failure the pull toward it.
    if (scene) await casterTurnTests(scene, actor, combatant.token).catch(err => console.warn("azeroth-rpg | a caster's-turn Test was not posted", err));
    if (lines.length) {
      await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: lines.map(l => `<p class="azeroth-drain">${l}</p>`).join(""), flags: { "azeroth-rpg": { kind: "tick" } } });
    }
  }

  /**
   * **AN AREA THAT STRIKES AT THE START OF A TURN** (D-756; the lead's
   * play-test, 2026-09-25): *An enemy takes 2 Holy damage when it starts its
   * turn inside the area, and an undead creature takes 3 instead.* The cast
   * deals none of it (`area-ticks.mjs#castDealsDamage`); this is where it lands.
   *
   * Two kinds of source, each ticked ONCE PER CAST:
   *
   * - **A Region placed from a spell's card** carrying `areaTick`
   *   (`dice/chat.mjs#regionFlagsFromCard`), that still stands - its Sustain
   *   held, its caster not down, its span not over (`staleIn`) - and that holds the token,
   *   through `TokenDocument#testInsideRegion` (14.367,
   *   `client/documents/token.mjs:3236`) on the DOCUMENT, never
   *   `TokenDocument#regions`, which core rewrites asynchronously.
   * - **A caster's own token** (`centre: "self"`): Immolation while its
   *   Sustain is held, Tree of Life while its laid effect stands, measured
   *   between the nearest spaces through `canvas/footprints.mjs` (D-732). The
   *   caster is never in their own - *within 5 feet of you* is somebody else.
   *
   * Who is struck is 07's subject read literally (`relationOf`, `tickFor`);
   * what the creature is, `creature-kinds.mjs`. **What lands goes through
   * `effects/area-strikes.mjs#strikeFromArea`** (D-757), the one door an
   * area's damage and healing take - the tick, an entry and a failed Test:
   * `resolveDamage` at SL 0 - Ward, Immune, Vulnerable and an ally's aura
   * after the Ward (D-755) - with what the caster STANDS on added
   * (`standingSpellBonus`, read now, where the caster stands now), then
   * `applyDamage` as a blow of that type, so 06 §8's Prone and 14's withheld
   * Regeneration follow - **and never as an ATTACK** (the review, S1): a mark
   * that halves *one attack* is not spent by the ground, and a dying character
   * takes no Death Step from it (06 §9 counts an attack). Healing goes through
   * `applyHealing` from the caster, as a spell's. One line each for the turn's
   * card.
   *
   * **And the area's Tests and riders at the same beat** (D-757): a Test made
   * at the start of a turn in a placed area posts the creature's own Resist
   * card AFTER its ticks land (`postAreaTest`), and a rider held *once it has
   * started its turn there* is armed on the area for the aura door
   * (`armAreas`). This is the ONE place turn-start area work happens.
   *
   * **Damage lands before healing** where one tick carries both for one
   * creature (the review, S5): a dying character is not stood up and knocked
   * down again, and a creature at full Health nets the difference. After the
   * lead's Hallowed Ground ruling no spell in 07 carries both, so this is a
   * guard.
   *
   * **Nobody out of the fight is ticked** (the orchestrator's call,
   * 2026-09-26): a combatant marked defeated, and a creature at 0 Health, whose
   * part in the fight is over (05). A dying CHARACTER still is - Healing Rain is
   * one of 06 §9's ways back. A hidden enemy is still an enemy (`relationOf`).
   *
   * @param {Combatant} combatant
   * @returns {Promise<string[]>}
   */
  async _areaTicks(combatant) {
    const lines = [];
    const actor = combatant?.actor ?? null;
    const token = combatant?.token ?? null;
    const scene = token?.parent ?? null;
    if (!actor || !token || !scene) return lines;
    // The turn boundary is where a timed area's span is judged (D-756): the
    // fight's clock goes on an area laid before it, and what has gone is swept.
    await sweepFightAreas(this).catch(err => console.warn("azeroth-rpg | an area sweep did not finish", err));
    if (combatant.isDefeated || (actor.type === "npc" && (actor.system?.health?.value ?? 0) <= 0)) return lines;
    // **07 §14's N'ZOTH'S MAW** (VC-C3): no area's tick and no area's Test reach a creature under the ground.
    if (unreachable(actor)) return lines;
    // What the creature is and who it is to each caster: the ONE reading the
    // entry, the rider and the ground read too (`effects/area-strikes.mjs`),
    // each creature's combatant found by its token first.
    const kinds = kindsOfActor(actor);
    const tests = [];
    for (const source of tickSources(scene, token, worldClock())) {
      // A creature one source has just killed takes nothing more from the
      // next - neither a blow on the dead nor a heal that stands it up (14).
      if (actor.type === "npc" && (actor.system?.health?.value ?? 0) <= 0) break;
      const caster = source.caster;
      const relation = relationTo({ caster, casterToken: source.casterToken, actor, token, fight: this });
      // THE TESTS MADE AT THE START OF A TURN IN THE AREA (D-757): Thornguard,
      // Starweave, Blackout, The Deep, Firelands, Entangling Vines, Glacier,
      // Deep Winter, Hailstorm, Nether Collapse, Void Rift - each the creature's
      // own Resist card, through the spell card's door, after its ticks land.
      if (source.region) {
        // The Sustains the caster holds, Starweave's Starfall counted only while the cast its link
        // names is held (`rules/starweave.mjs#starweaveGateHolds`, D-1710).
        const holds = starweaveGateHolds(source.region.flags?.["azeroth-rpg"], caster?.getFlag?.("azeroth-rpg", "sustaining") ?? []);
        // Blackout's and The Deep's *You and any creature you name as you cast* (the B9a
        // pass): a creature the cast named makes no Test.
        const namedHere = source.region.flags?.["azeroth-rpg"]?.named;
        const named = Array.isArray(namedHere) && namedHere.includes(actor.uuid);
        // 07 §14's *A creature with no mind is unaffected* and Gaze of C'Thun's *can see the eye*.
        const voidSpares = { mindless: hasNoMind(actor.system ?? {}), blinded: actor.statuses?.has?.("blinded") === true };
        for (const check of checksFor(source.tick, "turn", { relation, atCentre: atCentreOf(token, source.region), holds, named, immune: [...(actor.system?.immune ?? [])], ...voidSpares })) {
          tests.push({ region: source.region, check, caster });
        }
      }
      const bare = tickFor(source.tick, { relation, kinds });
      if (!bare) continue;
      // **02 §7's POTENT ON AN AREA** (the 4a review's MUST-FIX 2): the area's first strike on each
      // creature rises by the caster's tier (`rules/essence.mjs#potentAreaRise`), on every door -
      // the plain strike and a Signature's alike (O-413) - and the Region records the creature only
      // once the strike has LANDED (`recordAreaMark` below), so a strike that dealt or restored
      // nothing leaves the rise for the next.
      // **AND THE CAST'S SUCCESS LEVEL** (07 §9; D-2219: *A spell that deals damage over time adds
      // the Success Level once, when its damage first lands*): the area's `castSl` rides this
      // creature's first landing from the cast (`castSlForStrike`), recorded once it dealt damage.
      // A self-centred area (Immolation, Immolation Aura, Shroud of Sorrow) has no Region: its
      // Sustain entry keeps the SL and the caster names who has taken it (`sustainSlForStrike`).
      const slFor = damage => source.region
        ? castSlForStrike(source.region, actor, { damage })
        : sustainSlForStrike(caster, source.cast ?? null, actor, { damage });
      const risen = (current, tick) => {
        const p = tickFor(tick, current);
        if (!p) return p;
        const r = potentForStrike(source.region, actor, p);
        const s = slFor(r.damage);
        return { ...p, damage: s.damage, heal: r.heal };
      };
      const rise = potentForStrike(source.region, actor, bare);
      const withSl = slFor(rise.damage);
      const payload = { ...bare, damage: withSl.damage, heal: rise.heal };
      const markPotent = async (landed, dealt = landed) => {
        if (rise.rose > 0 && landed && source.region) await recordAreaMark(source.region, "potentStruck", actor.uuid);
        if (withSl.added > 0 && dealt) {
          if (source.region) await recordAreaMark(source.region, "slStruck", actor.uuid);
          else await recordSustainSl(caster, source.cast ?? null, actor.uuid);
        }
      };
      // The ONE door an area's damage and healing land through (D-757): the
      // tick, an entry and a failed Test all strike through it.
      const healingSignatures=payload.heal>0?await import('../effects/signature-healing-areas.mjs'):null;
      const damageSignatures=payload.damage?await import('../effects/signature-damage-areas.mjs'):null;
      if(damageSignatures&&(source.signatureDamageCast||source.region?.flags?.['azeroth-rpg']?.signatureDamageCast||damageSignatures.signatureDamageCardFor(source))){
        const snapshot=JSON.stringify({tick:source.tick,payload});
        const result=await damageSignatures.landSignatureAreaDamage({combat:this,combatant,source,payload,validate:()=>
          tickSources(scene,token,worldClock()).some(current=>current.region===source.region&&current.caster===caster
            &&current.cast===source.cast&&current.casterToken===source.casterToken
            &&JSON.stringify({tick:current.tick,payload:risen({kinds:kindsOfActor(actor),
              relation:relationTo({caster,casterToken:current.casterToken,actor,token,fight:this})},current.tick)})===snapshot)});
        if(!result.ok){console.warn('azeroth-rpg | signature area damage unresolved',result.reason);continue;}
        await markPotent(true);
        lines.push(...result.lines);
      }else if(healingSignatures&&(source.region?.flags?.['azeroth-rpg']?.signatureHealingCast||healingSignatures.signatureHealingCardFor(source))){
        const {landSignatureAreaHealing}=healingSignatures;
        const snapshot=JSON.stringify({tick:source.tick,payload});
        const result=await landSignatureAreaHealing({combat:this,combatant,source,payload,validate:()=>
          tickSources(scene,token,worldClock()).some(current=>current.region===source.region&&current.caster===caster
            &&current.cast===source.cast&&current.casterToken===source.casterToken
            &&JSON.stringify({tick:current.tick,payload:risen({kinds:kindsOfActor(actor),
              relation:relationTo({caster,casterToken:current.casterToken,actor,token,fight:this})},current.tick)})===snapshot)});
        if(!result.ok){console.warn('azeroth-rpg | signature area healing unresolved',result.reason);continue;}
        await markPotent(true);
        lines.push(...result.lines);
      }else{
        const damageOutcome = {}, healingOutcome = {};
        if (payload.damage || (payload.heal !== null && payload.heal !== undefined)) {
          for (const line of await strikeFromArea({ actor, caster, spell: source.spell ?? {}, damage: payload.damage, heal: payload.heal, damageOutcome, healingOutcome })) lines.push(line);
          await markPotent(strikeLanded({ damageOutcome, healingOutcome }), damageOutcome.dealtDamage === true);
          // **07 §17's SHROUD OF SORROW'S DRAIN** (*You regain 1 Health for each enemy that takes damage from this
          // spell*; D-1367): only where the tick names one, so no other area loads the door.
          if (Number(source.tick?.damage?.drain) > 0 && caster && damageOutcome.dealtDamage === true && relation === "enemy") {
            lines.push(...await import("../effects/sovereign-spells.mjs").then(m => m.shroudDrain({ caster, victim: actor, per: source.tick.damage.drain, spell: source.spell ?? {} }))
              .catch(err => { console.warn("azeroth-rpg | Shroud of Sorrow's drain", err); return []; }));
          }
        }
      }
      // **TEMPORARY HEALTH AT THE START OF A TURN** (04's Circle of the Damned: *Each ally that starts
      // its turn in your circle gains temporary Health equal to your rank*; Phase 4c-T): `tickFor`'s
      // `temp`, granted through 05's one door, which refreshes rather than piles up.
      if (Number(payload.temp) > 0 && !(actor.type === "npc" && (actor.system?.health?.value ?? 0) <= 0)) {
        const span = this.started ? "encounter" : "longRest";
        const granted = await actor.grantTemporaryHealth?.(payload.temp, { source: source.spell?.name ?? source.region?.name ?? "", span, combatId: this.started ? this.id : null });
        if (granted?.landed) lines.push(game.i18n.format("AZEROTH.NecroTalent.CircleTemp", { name: actor.name, n: granted.temp, area: source.spell?.name ?? "" }));
      }
      // **MOONWELL'S OTHER HALF** (07: *an ally that starts its turn in the area regains
      // 4 Health, and one poison or one disease on it ends*; D12 Phase 6). The GM's
      // client lands the tick and shows no chooser: the first by urgency ends.
      if (payload.heal > 0 && source.spell?.name) {
        const { cureOnTick } = await import("../effects/cures.mjs");
        for (const line of await cureOnTick(actor, caster, source.spell.name)) lines.push(line);
      }
      // **AND THE PULL BESIDE IT** (07's Void Rift: *takes 4 Shadow damage at the
      // start of each of its turns and is pulled 10 feet toward the center*; D-778,
      // the lead on O-158: *"Yes."*): toward the area's own centre, through the one
      // door - a displacement, never metered, never an Opportunity Attack, entering
      // nothing - on the creature the tick struck, and never one it has just killed.
      const forced = source.region ? turnForced(source.region) : null;
      if (forced && !(actor.type === "npc" && (actor.system?.health?.value ?? 0) <= 0)) {
        const r = await forceMove({ token, from: regionCentreOf(source.region), feet: forced.feet, toward: forced.toward, by: caster, name: token.name ?? actor.name });
        lines.push(forcedWords(r, { toward: forced.toward, source: source.spell?.name ?? source.region.name ?? "" }));
      }
    }
    // A creature that has STARTED a turn in an area carries what the area lays
    // *while it remains* from now (D-757): Insect Swarm's Bane, Hallowed
    // Ground's Ward, Hoarfrost's Speed. The aura door lays it.
    await armAreas(scene, token, "turn").catch(err => console.warn("azeroth-rpg | an area rider did not arm", err));
    // Dead creatures make no Test (14): one the ticks above put at 0 is spared.
    // Nor does a creature, or an area, that has left the world while this
    // turn's work awaited (the full-suite fix of D-757): the strike door asks
    // the same of the creature.
    if (!(actor.type === "npc" && (actor.system?.health?.value ?? 0) <= 0)) {
      for (const { region, check, caster } of tests) {
        if (tokenInWorld(token) && regionInWorld(region)) await postAreaTest({ actor, token, region, check, trigger: "turn", caster });
      }
    }
    return lines;
  }

  /**
   * **DAMAGE OR HEALING LAID ON THE CREATURE ITSELF** (D-770; O-144, O-114):
   * every tick its own effects carry, through `effects/ticks.mjs#landTicks` -
   * typed damage and healing through the area's one door, an untyped poison's
   * printed number, damage before healing, each counted down and gone at its
   * last. On the active GM's client, as all of a turn's work is (D-627).
   *
   * **Nobody out of the fight is ticked** (D-756's rule for an area): a
   * defeated combatant, and a creature at 0 Health. A dying CHARACTER still is
   * - Rejuvenation is one of 06 §9's ways back - and a tick is no attack, so it
   * costs the dying no Death Step.
   *
   * @param {Combatant} combatant
   * @returns {Promise<string[]>}
   */
  async _effectTicks(combatant) {
    const actor = combatant?.actor ?? null;
    if (!actor) return [];
    if (combatant.isDefeated || (actor.type === "npc" && (actor.system?.health?.value ?? 0) <= 0)) return [];
    // 04's Herald of the Void (the class talent audit's B7, D-1885): what a sustained Shadow
    // tick dealt this beat, offered to spread on its own card.
    const heraldBefore = actor.system?.health?.value ?? 0;
    const lines = await landTicks(actor, {combat:this,combatant});
    lines.push(...await import("../effects/audit-cunning.mjs").then(m => m.heraldSpreadAfterTicks(actor, heraldBefore)).catch(err => { console.warn("azeroth-rpg | Herald of the Void's spread", err); return []; }));
    // 07 §12's Dilation's half lands before this turn's ticks (`_onStartTurn`, the 2a review, M2).
    lines.push(...await advanceVekniss(actor, this));
    lines.push(...await advanceBloodpetal(actor, this));
    lines.push(...await advanceDredgePoison(actor, this));
    lines.push(...await advanceVirulentPoison(actor, this));
    lines.push(...await advanceFireguardBurn(actor, this));
    lines.push(...await advanceFleshRot(actor, this));
    lines.push(...await advanceToxicPoison(actor, this));
    lines.push(...await advanceWildRegeneration(actor, this));
    // 08 §12's Troll's Blood and Mageblood: a restore at the start of each of the drinker's turns (D-1945).
    lines.push(...await import("../effects/consumable-regen.mjs").then(m => m.advanceRegen(actor)).catch(err => { console.warn("azeroth-rpg | a consumable's turn restore", err); return []; }));
    // 02's Blessing of Wisdom: 1 Mana, 2 with Greater Blessing, at the start of each of the blessed creature's turns (D-2634).
    lines.push(...await import("../effects/class-pass.mjs").then(m => m.wisdomAtTurnStart(actor)).catch(err => { console.warn("azeroth-rpg | Blessing of Wisdom at the turn", err); return []; }));
    lines.push(...await advanceSentinelMending(actor, this));
    lines.push(...await advanceMindFlay(actor, this));
    // 07 §17's Frenzy of the Dead's Health and Drain Life's drain at the caster's turn start (run 4c-S).
    lines.push(...await import("../effects/necromancer-spells.mjs").then(m => m.advanceNecroSpells(actor, this)).catch(err => { console.warn("azeroth-rpg | a Necromancer spell's turn", err); return []; }));
    // 07 §17's Bleed for Me's Health back to its caster, and Overawe's Bane on the cursed creature's first
    // Attack Test this turn (D-1240).
    // Asked first, off what the creatures carry, so a fight with no Sovereign loads nothing (O-419).
    if (sovereignTurnStartDue({ uuid: actor.uuid, own: actor.effects, others: [...(this.combatants ?? [])].map(c => c.actor?.effects ?? []) })) {
      lines.push(...await import("../effects/sovereign-spells.mjs").then(m => m.advanceSovereignSpells(actor, this)).catch(err => { console.warn("azeroth-rpg | a Sovereign spell's turn", err); return []; }));
    }
    // 14's Grab (D-809): *takes 5 damage at the start of each of Stitches's turns* -
    // the HOLDER's turn, so it is this creature's grips on the others that strike.
    lines.push(...((await this._bossGrips?.(actor)) ?? []));
    return lines;
  }

  /**
   * **07 §12's DILATION, WHAT WAS PUT OFF, LANDED** (D-866): each pending row through
   * `AzerothActor#_landPutOff` - not reduced again, never put off a second time, through
   * `takeStraightDamage` (the 2a review, M1) - at the start of the creature's turn, before
   * that turn's ticks (`_onStartTurn`), and at the fight's end (`_leaveFight`). Answers the lines.
   * `turnStart` asks 04's Unmade Wound first (O-274, D-880); the fight's end asks nothing.
   *
   * @param {Actor} actor
   * @param {{turnStart?: boolean}} [o]
   * @returns {Promise<string[]>}
   */
  async _landDeferred(actor, { turnStart = false } = {}) {
    const { landDeferred } = await import("../effects/deferred-damage.mjs");
    return landDeferred(actor, { turnStart });
  }

  /**
   * The coatings whose time is up, wiped off what this actor carries
   * (08 §12, D-719).
   *
   * The judgement is `rules/consumables.mjs#coatingExpired` and this only
   * writes; a coating laid outside a fight, or in another one, is left alone,
   * because the fight's rounds are the only clock this system counts.
   */
  async _coatingsWornOff(actor) {
    const lines = [];
    for (const item of actor?.items ?? []) {
      const coating = item.getFlag("azeroth-rpg", "coating") ?? null;
      // Each poison its own minute (02's Poisoner's second, D-1880): `coatingAfter`.
      const after = coatingAfter(coating, c => coatingExpired(c, { combatId: this.id, round: this.round }));
      if (!after.changed) continue;
      await item.unsetFlag("azeroth-rpg", "coating");
      if (after.kept) await item.setFlag("azeroth-rpg", "coating", after.kept);
      for (const gone of after.ended) lines.push(game.i18n.format("AZEROTH.Combat.CoatingWornOff", {
        name: actor.name, coating: gone.name ?? "", item: item.name
      }));
    }
    return lines;
  }

  /**
   * The poisons whose fight is over, wiped off what this actor carries
   * (08 §12, D-719; the final review, 2026-09-13).
   *
   * **THE MINUTE DOES NOT OUTLIVE THE FIGHT IT WAS USED IN.** `_coatingsWornOff`
   * counts ten rounds at the coater's own turn, and a fight that ends at round
   * five never reaches the tenth: the stamp then names a fight nothing is
   * counting, `coatingExpired` refuses to judge it against any other fight's
   * round number, and the poison landed on every hit of every later fight until
   * a rest. This is the other end of the clock.
   *
   * The judgement is `rules/consumables.mjs#coatingEndsWithFight` and this only
   * writes. It is said in words, in the tick's own shape, because a poison
   * silently leaving a blade between fights is a number a Rogue would go on
   * expecting.
   */
  async _coatingsEndWithFight(actor) {
    const lines = [];
    for (const item of actor?.items ?? []) {
      const coating = item.getFlag("azeroth-rpg", "coating") ?? null;
      const after = coatingAfter(coating, c => coatingEndsWithFight(c, this.id));
      if (!after.changed) continue;
      await item.unsetFlag("azeroth-rpg", "coating");
      if (after.kept) await item.setFlag("azeroth-rpg", "coating", after.kept);
      for (const gone of after.ended) lines.push(game.i18n.format("AZEROTH.Combat.CoatingWornOff", {
        name: actor.name, coating: gone.name ?? "", item: item.name
      }));
    }
    if (lines.length) {
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor }),
        content: lines.map(l => `<p class="azeroth-drain">${l}</p>`).join(""),
        flags: { "azeroth-rpg": { kind: "tick" } }
      });
    }
    return lines;
  }

  /**
   * What the Signatures on what is WORN give back at the start of the turn
   * (08 §20, D-692): *at the start of each of your turns, regain 1 Mana*, and
   * the same in Health. 95 Classic finds carry one.
   *
   * The aggregate is the model's own `system.signatureEffects`, so the gate is
   * judged once, in `prepareDerivedData`, and the tick reads the same answer
   * the Overview column does.
   *
   * **A CREATURE COMPOSES THE SAME FIELD** (Phase 4b): `NpcData` sets it too,
   * so a creature carrying a Classic ring regains its Mana here exactly as a
   * character does. It had the widened Critical Injury from the day the roll
   * door was merged and none of the standing half, which is the missing-caller
   * shape all over again (D-681). 14's own regeneration is a different thing
   * and stays `_regeneration` above.
   *
   * **AND FOR TWO DAYS THAT LAST PARAGRAPH WAS FALSE** (2026-09-10). The line
   * below read `p.name === "mana"`, and a creature's block names no pool type
   * at all — `poolSnapshot()` hands back `name: null` for all 164 of them — so
   * the Mana half was skipped on every creature in the game, in silence, while
   * the docblock four lines above asserted the opposite. It is CLAUDE.md §15's
   * own entry, *a pool is held by its value, never by its name* (D-637), come
   * back. `rules/pools.mjs#manaPool` is the one reading now: a Power pool named
   * `mana` if there is one, else the ONLY Power pool, else nothing.
   *
   * **Neither is topped up past its maximum**, and Health at 0 is not mended:
   * the same two rules the creature's own regeneration keeps. Mana is a POOL,
   * so it goes through `updatePool` and lands on the class entry that owns it;
   * a character with no Mana pool takes none rather than growing one.
   */
  async _signatureTicks(actor) {
    const tick = actor?.system?.signatureEffects?.tick ?? null;
    const lines = [];
    if (!tick) return lines;
    const health = actor.system?.health ?? { value: 0, max: 0 };
    if (tick.health > 0 && health.value > 0 && health.value < health.max) {
      // Halved inside an area that halves what it receives (07's Graveblight,
      // D-757), and nothing where a blow left it recovering none (04's Mortal
      // Strike, D-772).
      const healed = Math.min(healingAfterBlock(halvedHealing(tick.health, actor.system?.healingHalved === true), actor.system?.healingBlocked === true), health.max - health.value);
      if (healed > 0) {
        await actor.adjustHealth(healed);
        lines.push(game.i18n.format("AZEROTH.Combat.SignatureHealth", { name: actor.name, amount: healed }));
      }
    }
    if (tick.mana > 0) {
      const pool = manaPool(actor.poolSnapshot?.() ?? []);
      if (pool && pool.value < pool.max) {
        const gained = Math.min(tick.mana, pool.max - pool.value);
        await actor.updatePool({ itemId: pool.itemId, kind: "power", value: pool.value + gained });
        lines.push(game.i18n.format("AZEROTH.Combat.SignatureMana", { name: actor.name, amount: gained }));
      }
    }
    return lines;
  }

  /**
   * What a creature's regeneration does at the start of its turn (14, D-691).
   *
   * The gate and the withholding are the pure rule's - `gateHolds` and the
   * damage type the ability names - and the damage the creature has taken
   * *since the end of its last turn* is the combatant's own round flag, which
   * `_onEndTurn` clears.
   */
  _regeneration(actor, combatant) {
    const out = [];
    const health = actor.system?.health ?? { value: 0, max: 0 };
    if (actor.type !== "npc" || health.value <= 0 || health.value >= health.max) return out;
    const taken = combatant?.getFlag("azeroth-rpg", "damageTypes") ?? [];
    for (const row of [...(actor.system.creatureAbilities ?? []), ...(actor.system.bossActions ?? [])]) {
      const tick = row?.automation?.tick ?? null;
      if (!(tick?.heal > 0)) continue;
      if (!gateHolds(tick.when ?? null, { health }, null)) continue;
      if (tick.unless && taken.includes(tick.unless)) {
        out.push({ healed: 0, text: game.i18n.format("AZEROTH.Combat.RegrowthWithheld", {
          name: actor.name, ability: row.name,
          type: game.i18n.localize(AZEROTH.damageTypes[tick.unless] ?? tick.unless)
        }) });
        continue;
      }
      // **A BLOW THAT LEFT IT RECOVERING NONE** (04's Mortal Strike: *recovers
      // no Health from any source*; D-772): withheld, and said.
      if (actor.system?.healingBlocked === true) {
        out.push({ healed: 0, text: game.i18n.format("AZEROTH.Combat.RegrowthBlocked", { name: actor.name, ability: row.name, by: (actor.system?.healingBlockedBy ?? []).join(", ") }) });
        continue;
      }
      // Halved inside an area that halves what it receives (07's Graveblight, D-757).
      const healed = Math.min(halvedHealing(tick.heal, actor.system?.healingHalved === true), health.max - health.value);
      if (healed <= 0) continue;
      out.push({ healed, text: game.i18n.format("AZEROTH.Combat.Regrowth", { name: actor.name, amount: healed, ability: row.name }) });
    }
    return out;
  }

  /**
   * **WHAT A TALENT GIVES BACK AT THE START OF THE TURN** (04's Blood Craze:
   * *While you hold more than 7 Rage, recover 1 Health per rank at the start of
   * each of your turns*; D-772): read off the pools as the turn starts, through
   * the one healing door - so Mortal Strike's block and Graveblight's halving
   * reach it - from the character themself. A character at 0 Health is dying
   * and mends nothing by it (MY READING, for the lead: Blood Craze is no way
   * back from 06 §9's dying track).
   *
   * @param {Actor} actor
   * @returns {Promise<string[]>}
   */
  async _talentTicks(actor) {
    const lines = [];
    if (actor?.type !== "character" || typeof actor.takenTalents !== "function") return lines;
    // **SIPHON** (04: *At the start of your turn, if any target lost Health to
    // Shadow or Fel damage from you since the start of your last turn, you restore
    // Health equal to the highest amount a single target lost, to a maximum of
    // twice your rank*; D-775): the record the damage door kept, read and cleared
    // at every one of the warlock's turn starts, whatever it heals.
    for (const line of await this._siphon(actor)) lines.push(line);
    // **04's DARK HARVEST** (the class talent audit, D-1891: *At the start of your turn, each creature
    // within 60 feet carrying two or more of your ongoing effects takes Shadow damage equal to your
    // tier*): at the same beat, guarded so it never stops the turn (`effects/dark-harvest.mjs`).
    try {
      const { darkHarvest } = await import("../effects/dark-harvest.mjs");
      for (const line of await darkHarvest(actor, this)) lines.push(line);
    } catch (err) {
      console.warn("azeroth-rpg | Dark Harvest", err);
    }
    const health = actor.system?.health ?? { value: 0, max: 0 };
    if (!(health.value > 0) || health.value >= health.max) return lines;
    const due = turnStartHealFor(actor.takenTalents(), { pools: actor.poolSnapshot?.() ?? [] });
    if (!(due.heal > 0)) return lines;
    const before = health.value;
    await actor.applyHealing(due.heal, { from: actor });
    const healed = Math.max(0, (actor.system?.health?.value ?? before) - before);
    lines.push(game.i18n.format("AZEROTH.Combat.TalentHeal", { name: actor.name, amount: healed, talent: due.by.join(", ") }));
    return lines;
  }

  /**
   * Siphon's Health at the warlock's turn start, off the highest single Shadow or
   * Fel loss its damage door recorded since the last one (D-775). The record goes
   * either way; a warlock at 0 Health is dying and mends nothing by it (Blood
   * Craze's reading, D-772).
   *
   * @param {Actor} actor
   * @returns {Promise<string[]>}
   */
  async _siphon(actor) {
    const record = actor.getFlag?.("azeroth-rpg", SIPHON_FLAG) ?? null;
    if (!record) return [];
    const row = siphonFor(actor.takenTalents());
    const heal = siphonHeal(record, row, { fight: this.id });
    if (actor.isOwner) await actor.unsetFlag("azeroth-rpg", SIPHON_FLAG);
    const health = actor.system?.health ?? { value: 0, max: 0 };
    if (!(heal > 0) || !(health.value > 0) || health.value >= health.max) return [];
    const before = health.value;
    await actor.applyHealing(heal, { from: actor });
    const healed = Math.max(0, (actor.system?.health?.value ?? before) - before);
    return [game.i18n.format("AZEROTH.Siphon.Line", { name: actor.name, amount: healed, talent: row?.name ?? "" })];
  }

  /** @inheritDoc */
  async _onEndRound(context) {
    await super._onEndRound(context);
    // The round's drains (02 SS7, D-627): Rage after a quiet round, Combo
    // Points after two idle rounds. One line in chat per actor that moved.
    for (const combatant of this.combatants) {
      const actor = combatant.actor;
      if (!actor?.poolSnapshot) continue;
      const round = combatant.getFlag("azeroth-rpg", "round") ?? {};
      const health = actor.system?.health ?? { value: 0, max: 0 };
      const belowHalf = (health.value ?? 0) < (health.max ?? 0) / 2;
      // **NOTHING KEEPS THE RAGE BELOW HALF ANY MORE** (the class talent audit, D-1870, D-1871): 04's Frenzy
      // gives Rage the first time each encounter below half, and 02's Deathwish Damage Rating and Rage off a
      // hit (`effects/audit-martial.mjs`); neither stops the drain, which they both did.
      const holds = false;
      const updates = [];
      const lines = [];
      for (const pool of actor.poolSnapshot().filter(p => p.kind === "momentum")) {
        let value = pool.value;
        if (pool.name === "rage") value = drainAtRoundEnd(pool, { struck: round.struck === true, wasStruck: round.wasStruck === true, belowHalf, holdsBelowHalf: holds });
        // Combo Points and the Witch Hunter's Tempo (`momentum.mjs#IDLE_DECAY_POOLS`): two rounds without a hit
        // empty them. `firstRound` reads *no hit yet* as a last hit the round before the creature ENTERED the fight
        // (`enteredRound`, written by `_fightStart`; round 1 where none was written), so a Tempo built with no hit
        // (04's Bear's Wrath, Steel Guard) empties too (wave 1b's MY READING), and a late joiner is counted from its
        // own entry (the final architect review, finding 3). Combo Points keep their old reading: no `firstRound`,
        // so a pool with no hit yet stands.
        if (decaysIdle(pool.name)) value = idleDecay(pool, { round: context?.round ?? this.round, lastHitRound: combatant.getFlag("azeroth-rpg", "lastHitRound") ?? null, firstRound: pool.name === TEMPO ? (Math.trunc(Number(combatant.getFlag("azeroth-rpg", "enteredRound"))) || 1) : null });
        if (value === pool.value) continue;
        updates.push({ itemId: pool.itemId, kind: "momentum", value });
        lines.push(game.i18n.format("AZEROTH.Combat.PoolDrained", { name: actor.name, pool: game.i18n.localize(AZEROTH.momentumTypes[pool.name] ?? pool.name), value }));
      }
      if (updates.length) await actor.updatePool(updates);
      if (lines.length) {
        await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: lines.map(l => `<p class="azeroth-drain">${l}</p>`).join(""), flags: { "azeroth-rpg": { kind: "drain" } } });
      }
    }
  }

  /** @inheritDoc */
  async _onEndTurn(combatant, context) {
    restoreCombatEffectTracking(combatant, {...context, combat: this});
    await super._onEndTurn(combatant, context);
    // Core re-records `previous` from the current state on EVERY combatant
    // write (`#onModifyCombatants`), and the turnEnd expiry refresh that runs
    // right after this method keys on `previous.combatantId`. A flag written
    // here left it naming the new turn's actor, and nothing "until the end of
    // your next turn" ever ended (D-628). Hold the ended turn across the writes.
    const previous = this.previous ? foundry.utils.deepClone(this.previous) : null;
    try {
      await import("../effects/school-expansion.mjs").then(m=>m.turn(combatant.actor,true));
      // **04's PULLED UNDER** (agent VC-B: *At the end of its next turn it returns Prone*; `vcTalentsTurnEnd`).
      await import("../effects/voidcaller-talents.mjs").then(m => m.vcTalentsTurnEnd(combatant)).catch(err => console.warn("azeroth-rpg | Pulled Under's return", err));
      // **07 §14's N'ZOTH'S MAW** (VC-C2: *it takes 8 Shadow damage at the end of each of its turns*; `vcSpellsTurnEnd`).
      await import("../effects/voidcaller-spell-states.mjs").then(m => m.vcSpellsTurnEnd(combatant)).catch(err => console.warn("azeroth-rpg | N'Zoth's Maw's damage", err));
      // "A target that has not yet acted" (Opening, 02 SS7) reads this.
      if (!combatant.getFlag("azeroth-rpg", "acted")) await combatant.setFlag("azeroth-rpg", "acted", true);
      // *Since the end of his last turn* (14's Regeneration, D-691): the
      // record starts over here, so what lands before this creature's next
      // turn is what withholds its mending.
      if (combatant.getFlag("azeroth-rpg", "damageTypes") !== undefined) await combatant.unsetFlag("azeroth-rpg", "damageTypes");
      const actor = combatant.actor;
      // Disengage bought a Move THIS turn and nothing more (05, D-694), so
      // the state goes at the end of it. Guard's is lifted at the start of
      // the next turn instead, because that is how long Guard lasts.
      if (actor?.statuses?.has("disengaging")) await actor.toggleStatusEffect("disengaging", { active: false });
      // **SHADOWFORM'S MARK** (04: *since your last turn*; D-774): a Holy blow
      // or a heal made before this turn ended no longer bars the next turn's
      // line. The actor's own flag, never a combatant write.
      await clearLightUsed(actor).catch(err => console.warn("azeroth-rpg | Shadowform's mark", err));
      // **04's BRACING** (*If you do not move by the end of your turn, your Armor
      // Points increase by 1 per rank*; the lead, 2026-10-03, on O-174: *"Next move"*;
      // D-779): a turn that paid for no Move lays the Armor Points on the warrior's
      // own actor - never a combatant write - and the next move lifts them
      // (`effects/class-answers.mjs`).
      const bracing = actor?.type === "character" ? bracingFor(actor.takenTalents?.() ?? []) : null;
      if (bracing && bracingAmount({ moved: (combatant.getFlag("azeroth-rpg", "moveHalves") ?? 0) > 0, rank: bracing.amount }) > 0) {
        await layBracing(actor, { amount: bracing.amount, name: bracing.name }).catch(err => console.warn("azeroth-rpg | Bracing", err));
      }
      // **WHETHER THIS TURN MOVED** (the Legacy branches' doors 9 and 26): a Move
      // paid, or a cast a talent counts as moving (Shadowcraft's Shadow Walk).
      const roundRecord = combatant.getFlag("azeroth-rpg", "round") ?? {};
      const paidMoves = combatant.getFlag("azeroth-rpg", "moveHalves") ?? 0;
      // **THE ROUND THE TURN WAS IN** (the B1 review): core hands the ended turn's own
      // round as `context.round`, and on the turn that ends a round `this.round` is
      // already the next one - so a Shadow Walk's MOVED_MARK, written under the round
      // that ended, was read as an older round's and the turn as still. `idleDecay`
      // reads the same context in `_onEndRound`.
      const turnRound = context?.round ?? this.round;
      const turnDidMove = turnMoved({ paid: paidMoves, roundOnce: roundRecord.number === turnRound ? (roundRecord.once ?? []) : [] });
      // **04's UNMOVED** (*When you end your turn without having moved, gain 2 Rage*):
      // Bracing's own measure, into the pool, never past its maximum - the actor's
      // own write, never the combatant's.
      const stood = !turnDidMove && actor?.type === "character" ? stoodFor(actor.takenTalents?.() ?? []) : [];
      for (const gain of stood) {
        const pool = (actor.poolSnapshot?.() ?? []).find(p => p.name === gain.pool) ?? null;
        if (!pool) continue;
        const value = Math.min(pool.max, pool.value + gain.amount);
        if (value > pool.value) await actor.updatePool({ itemId: pool.itemId, kind: pool.kind, value }).catch(err => console.warn("azeroth-rpg | Unmoved", err));
      }
      // **AND THE RECORD THE NEXT TURN'S FOCUS READS** (door 9): moved, and Engaged
      // as the turn ends - for a creature holding Focus, where it can matter.
      if (holdsFocus(actor)) {
        await combatant.recordTurnEnd({ moved: turnDidMove, engaged: engagedInFight(combatant), round: turnRound }).catch(err => console.warn("azeroth-rpg | the turn's record", err));
      }
      // *A creature that ends its turn there* (07's Slagfall, D-757): what the
      // area lays from the end of a turn inside it is armed now, on the area's
      // own flag - never a combatant write, which would move `previous`.
      const token = combatant.token ?? null;
      // **ONLY WHERE END-TURN DAMAGE IS ARMED** (team IMP, after fix run MC-R): Firewalk's,
      // Pyroclasm's and Everburn's door is imported only where a Region or another token's
      // effect on this token's scene carries the row its own loop asks for first, since the
      // `import()` alone cost about 1 s a turn on the test machine, ahead of Mind Control's repeat.
      if (endTurnDamageCanReach(token)) {
        const {deliverEndTurnDamage}=await import('../effects/end-turn-damage.mjs');
        const endDamage=await deliverEndTurnDamage(this,combatant,{
          round:context?.round??previous?.round??this.round,turn:context?.turn??previous?.turn??this.turn});
        if(endDamage.some(result=>!result.ok))console.warn('azeroth-rpg | end-turn damage requires review',endDamage);
      }
      if (token?.parent) await armAreas(token.parent, token, "turnEnd").catch(err => console.warn("azeroth-rpg | an area rider did not arm", err));
      // Poisoned (A1): a Body Resilience Test at the end of each of your turns
      // against the poison's DC; a success sheds a stack. The Test is a card
      // button - the table's roll, at the DC the table knows (D-628).
      if (actor?.statuses?.has("poisoned")) {
        const poison = actor.effects.find(e => e.active !== false && e.disabled !== true && e.statuses?.has("poisoned")) ?? null;
        const stacks = poison?.getFlag("azeroth-rpg", "value") ?? 1;
        // **THE DC TO SHED IT, WHERE ITS LAYER NAMED ONE** (04's Serpent Ward: *the DC
        // to shed it is your Spell DC*; the Legacy branches' door 20), else the table's.
        const shed = cleanShedDc(poison?.getFlag("azeroth-rpg", SHED_DC_FLAG) ?? null);
        await this._prompt(actor, {
          purpose: "poisoned",
          effectId: poison?.id ?? null,
          title: game.i18n.localize(AZEROTH.conditions.poisoned),
          text: shed
            ? game.i18n.format("AZEROTH.Combat.PoisonedPromptDc", { name: actor.name, stacks, dc: shed.dc, source: shed.source })
            : game.i18n.format("AZEROTH.Combat.PoisonedPrompt", { name: actor.name, stacks }),
          testLabel: game.i18n.localize("AZEROTH.Combat.PoisonedTest"),
          ...(shed ? { dc: shed.dc } : {})
        });
      }
      // **THE TEST REPEATED AT THE END OF EACH OF ITS TURNS** (07's Absolute Zero,
      // Rimebind, Thornguard ...; D-778): Poisoned's shape, a card and no combatant
      // write, so `previous` stands.
      await this._escapePrompts(combatant, "turnEnd").catch(err => console.warn("azeroth-rpg | an escape prompt", err));
      // **THE SOVEREIGN'S TURN-END DOORS** (02 §7's Blood Prison, 04's Bound to the Court, *Latched*; the plan's
      // C8, C10): only where the creature carries a curse, a leash or a latch - a pure predicate guards the
      // `import()` (O-419's lesson).
      if (sovereignTurnDue(combatant.actor?.effects ?? [])) await import("../effects/sovereign-features.mjs").then(m => m.sovereignTurnEnd(this, combatant)).catch(err => console.warn("azeroth-rpg | a Sovereign's turn end", err));
      // 07 §17's Contagion: a creature ending its turn in the blight makes its Test (run 4c-S).
      // **ONLY WHERE A BLIGHT STANDS** (fix run MC-R): the `import()` alone cost 1.2 s a turn on the
      // test machine, ahead of Mind Control's repeat below, and pushed its dialog past the spec's wait.
      if (blightCanReach(combatant.token)) await import("../effects/necromancer-spells.mjs").then(m => m.necroTurnEnd(combatant)).catch(err => console.warn("azeroth-rpg | Contagion", err));
      const controls = await endMindControlTurn(this, combatant, context)
        .catch(error => { console.warn("azeroth-rpg | Mind Control repeat", error); return [{ok:false,reason:"pending"}]; });
      if (controls.some(result => !result.ok && result.reason !== "resolved"))
        ui.notifications?.warn(game.i18n.localize("AZEROTH.MindControl.RepeatUnresolved"));
    } finally {
      if (previous && this.previous) Object.assign(this.previous, previous);
    }
  }

  /**
   * What leaves with a combatant (05 SS11, D-612): its Momentum, its
   * encounter uses and its fight flags. The flags go only while the combat
   * and the combatant still exist - `_onExit` fires after a deletion too.
   *
   * @param {Combatant} combatant
   * @param {{ended?: boolean}} [options]  whether the FIGHT ended, as against
   *   one combatant leaving a fight that carries on. A poison's minute is the
   *   fight's and goes with it (08 §12, D-719); everything else here leaves
   *   with the combatant either way.
   */
  async _leaveFight(combatant, { ended = false } = {}) {
    const actor = combatant.actor;
    // **ONE OF THE RAISED DEAD COLLAPSING TAKES NOTHING WITH IT** (fix run 4-T): the collapse is
    // deleting its world actor, and a write on it here lands after that delete - the server refuses
    // an update of an actor it no longer holds. Its flags go with its combatant.
    if (collapsingNow(actor)) return;
    // **EVERY MOMENTUM POOL GOES** - a fanatic's Zeal too, since the class talent audit's Fanaticism
    // (D-1874) begins each fight with Zeal rather than keeping it between them.
    const momenta = leaveFightPools(actor?.poolSnapshot?.() ?? [], { keepsZeal: false });
    if (momenta.length) await actor.updatePool(momenta);
    await actor?.resetUses?.("encounter");
    // **A TALENT'S DAMAGE BUFF BOUGHT FOR THE FIGHT LAPSES WITH IT** (04,
    // D-711 phase 2): Seal of Command is *until the encounter ends*, which is
    // not a duration core can count. Arcane Power's *until the end of your next
    // turn* carries a real duration and expires through core (D-628).
    const lapsed = (actor?.effects ?? [])
      .filter(e => e.getFlag("azeroth-rpg", "talentBuff") && e.getFlag("azeroth-rpg", "until") === "encounter")
      .map(e => e.id);
    // **AND A HOLD AT 1 THAT LASTS ENDS WITH THE ENCOUNTER** (the class talent audit's R4, rule 4;
    // D-1863): 07's Aegis floor, 04's Big Bad Voodoo and Beacon of Hope (`lastingHoldEnds`). Only
    // where the fight itself is over; a creature walking out of a fight that carries on keeps it.
    if (ended) for (const e of actor?.effects ?? []) if (!lapsed.includes(e.id) && lastingHoldEnds(e.flags?.["azeroth-rpg"] ?? null)) lapsed.push(e.id);
    if (lapsed.length) await actor.deleteEmbeddedDocuments("ActiveEffect", lapsed);
    // **AND TEMPORARY HEALTH BOUGHT FOR THE FIGHT** (04's Last Stand and Living
    // Seed: *until the encounter ends*; D-777): what is left of it goes.
    await actor?.endTemporaryHealth?.({ kind: "encounterEnd", combatId: this.id });
    // **07 §12's DILATION, A HALF STILL PUT OFF** (D-866; the 2a review, M2): the turn it waited
    // for will never come, so it lands now - D-866's own reading of a blow out of a fight - and
    // the list is cleared by the landing.
    if (actor) for (const line of (await this._landDeferred?.(actor)) ?? []) ui.notifications?.info(line);
    // The buffs bought for the fight lapse and the creatures called for it go (D-643).
    if (actor?.type === "character") await endBoundEncounter(actor).catch(err => console.error("azeroth-rpg | bound encounter", err));
    // **A WITCH HUNTER'S OIL COMES OFF WITH THE FIGHT** (08 §12: *coats one weapon until the fight ends or 1 hour
    // passes*): every oil on this creature's weapons (`effects/witch-hunter-brews.mjs#clearOils`).
    if (actor?.type === "character") await import("../effects/witch-hunter-brews.mjs").then(m => m.clearOils(actor)).catch(err => console.warn("azeroth-rpg | Witch Hunter oils", err));
    // The fight's states go with the fight (05, D-694): a Disengage bought a
    // Move in a round that no longer exists.
    if (actor?.statuses?.has("disengaging")) await actor.toggleStatusEffect("disengaging", { active: false });
    // And a Hide is a fight's state too (D-717). Only a Hide: `reveal` clears
    // core's `invisible` where the system's own flag says the system set it,
    // so a GM's wraith keeps the invisibility it was given.
    await reveal(actor);
    // **AND THE POISON'S MINUTE, WHERE THE FIGHT ITSELF IS OVER** (08 §12,
    // D-719; the final review, 2026-09-13). A poison laid at round 3 of a
    // fight that ends at round 5 has four rounds of its minute left and no
    // clock to spend them on: `coatingExpired` judges nothing outside the
    // fight that laid it, so the blade kept its poison into the next fight
    // and the one after. A combatant walking out of a fight that carries on
    // keeps theirs - the minute is still running in there.
    if (ended) await this._coatingsEndWithFight(actor);
    // **AND A SPAN OF TURNS THE FIGHT WAS COUNTING GOES ON THE WORLD'S CLOCK** (the sweep's
    // stage 2, D-891; narrowed by O-289, D-893): a span in rounds is core's, reframed through
    // `CONFIG.time.roundTime`; *until the end of your next turn* has no length core can reframe
    // and would end at the clock's next tick, so it is one round of the clock.
    if (ended) await this._spansToClock(actor);
    // **A BOSS'S POINTS ARE FULL AGAIN WHEN ITS FIGHT ENDS** (the lead's ruling on Q18,
    // D-809): out of a fight it spends as in one, and starts the next one full.
    if (ended) await this._refreshBossPoints?.(actor);
    if (!game.combats.has(this.id) || !this.combatants.has(combatant.id)) return;
    // `ready` is the trigger and the action a Ready named (06 SS6, D-694);
    // `moveHalves` is what the turn's movement has paid for.
    // `damaged` is who this creature has hurt in the fight (04's Elemental Fury
    // and Lunar Guidance, D-711 phase 2). `lastTurn` is what its last turn did,
    // for 02's Focus (the Legacy branches' door 9).
    // `constructTurn` is what a tinker's constructs have spent of their shared turn
    // (the Legacy branches' door 6).
    // `signatureEncounter` is the on-hit Signature rows fired once this fight
    // (D-910).
    for (const key of ["budget", "round", "lastHitRound", "acted", "heldPosition", "marked", "damageTypes", "ready", "moveHalves", "damaged", LUNAR_DAMAGE_FLAG, "lastTurn", "constructTurn", "signatureEncounter", "turnStartHealth"]) {
      if (combatant.getFlag("azeroth-rpg", key) !== undefined) await combatant.unsetFlag("azeroth-rpg", key);
    }
    // The holds at 1 this fight counted (R4, D-1863) go with it too.
    if (combatant.getFlag("azeroth-rpg", HOLD_MARK_FLAG) !== undefined) await combatant.unsetFlag("azeroth-rpg", HOLD_MARK_FLAG);
    // And the round Tempo's idle count started from (the Witch Hunter's final architect review, finding 3).
    if (combatant.getFlag("azeroth-rpg", "enteredRound") !== undefined) await combatant.unsetFlag("azeroth-rpg", "enteredRound");
  }

  /**
   * **WHAT IS LEFT OF A FIGHT'S SPANS OF TURNS, ON THE WORLD'S CLOCK** (the sweep's stage 2,
   * D-891; O-289, D-893): each effect on this actor that THIS fight was counting in turns - its
   * `start.combat`, read off the stored source because the live field resolves to a document and
   * the fight is gone - rewritten as the seconds `rules/fight-spans.mjs#secondsLeftAfterFight`
   * leaves it, started now, keyed on no fight. A span in rounds is left as it is: core reframes
   * it through `CONFIG.time.roundTime`. Run on the active GM's client as the fight ends
   * (`_onExit`), before any clock tick.
   *
   * @param {Actor} actor
   */
  async _spansToClock(actor) {
    const now = Math.trunc(Number(game.time?.worldTime) || 0);
    const updates = [];
    for (const effect of actor?.effects ?? []) {
      const start = effect._source?.start ?? null;
      if (!start || start.combat !== this.id) continue;
      const seconds = secondsLeftAfterFight(effect._source.duration);
      if (seconds === null) continue;
      updates.push({
        _id: effect.id,
        "duration.value": seconds, "duration.units": "seconds", "duration.expiry": null,
        "start.combat": null, "start.combatant": null, "start.round": null, "start.turn": null, "start.time": now
      });
    }
    if (updates.length) await actor.updateEmbeddedDocuments("ActiveEffect", updates).catch(err => console.warn("azeroth-rpg | a fight's spans to the clock", err));
    return updates.length;
  }

  /**
   * @inheritDoc
   *
   * Core V14 confirms before deleting the combat. Encounter cleanup belongs
   * to _onExit, which runs after that deletion (including sidebar deletion).
   * Never spend resources or expire benefits merely by opening the prompt.
   */
  async endCombat() {
    return super.endCombat();
  }

  async _assignInitiative() {
    const updates = this.combatants
      .filter(c => c.initiative !== c.derivedInitiative)
      .map(c => ({ _id: c.id, initiative: c.derivedInitiative }));
    if (updates.length) await this.updateEmbeddedDocuments("Combatant", updates);
  }
}

/* -------------------------------------------- */
/*  What strikes a creature at its turn (D-756)  */
/* -------------------------------------------- */

/**
 * Whether a token stands at an area's centre (Void Rift, D-757): the space it
 * occupies holds the centre of the Region's shape (`rules/area-ticks.mjs`),
 * read off the token's DOCUMENT.
 *
 * @param {TokenDocument} token
 * @param {RegionDocument} region
 */
function atCentreOf(token, region) {
  const shape = region?.shapes?.[0] ?? null;
  const centre = shapeCentre(typeof shape?.toObject === "function" ? shape.toObject() : shape);
  if (!centre || !token) return false;
  try {
    const size = token.getSize();
    return holdsPoint({ x: token.x, y: token.y, width: size.width, height: size.height }, centre);
  } catch {
    return false;
  }
}

/** What a tick's standing bonuses are keyed by (`regionFlagsFromCard`'s `spell`), off an owned spell. */
function tickSpellOf(item, name = "") {
  return item
    ? { name: item.name, school: item.system?.school ?? null, tier: item.system?.tier ?? null, takesSpellpower: item.system?.takesSpellpower === true }
    : { name: name ?? "", school: null, tier: null, takesSpellpower: false };
}

/**
 * The self-centred ticks one actor stands at the heart of: a SUSTAINED spell
 * whose tick is `centre: "self"` while its Sustain is held (Immolation), and a
 * TIMED one while its laid effect is on them (Tree of Life, whose effect core
 * expires). Each with the cast it belongs to, where one was recorded.
 *
 * **THE ENTRY'S OWN COPY FIRST** (the review, S6): a spell cast by name from
 * the pack - a creature's Spells line - or through an item is on no actor, so
 * its Sustain entry and its laid effect carry the tick and what it is keyed by
 * (`castSpell`, `applySpellEffectFromCard`). An owned spell is the fallback for
 * an entry written before they did.
 */
function selfTicksOf(actor) {
  const out = [];
  // **A NUMBER THAT IS THE CARRIER'S, READ NOW** (07 §17's Shroud of Sorrow, *half your Charisma modifier*; D-1367):
  // the live modifier, so a Charisma that moved since the cast deals what it is now.
  const live = tick => (tick?.damage?.ratingFrom === "halfCha"
    ? { ...tick, damage: { ...tick.damage, rating: tickRating("halfCha", { cha: actor.system?.abilities?.cha?.mod ?? 0 }) } }
    : tick);
  const itemOf = (id, uuid) => actor.items?.get?.(id) ?? actor.items?.find?.(i => i.type === "spell" && i.uuid === uuid) ?? null;
  for (const entry of actor.getFlag?.("azeroth-rpg", "sustaining") ?? []) {
    if (sustainEntryTransferPending(entry, actor.uuid)) continue;
    const item = entry?.areaTick && entry?.tickSpell ? null : itemOf(entry?.spellId, entry?.uuid);
    const tick = entry?.areaTick ?? item?.system?.areaTick;
    if (!hasAreaTick(tick) || tick.centre !== "self") continue;
    out.push({ tick: live(tick), cast: entry.cast ?? null, signatureDamageCast:entry.signatureDamageCast??null, spell: entry.tickSpell ?? tickSpellOf(item, entry.name) });
  }
  for (const effect of actor.effects ?? []) {
    if (effect.active === false) continue;
    const f = effect.flags?.["azeroth-rpg"] ?? {};
    if (!f.spell) continue;
    const item = f.areaTick && f.tickSpell
      ? null
      : actor.items?.find?.(i => i.type === "spell" && (i.uuid === f.spell || (f.identifier && i.system?.identifier === f.identifier))) ?? null;
    const tick = f.areaTick ?? item?.system?.areaTick;
    // A Sustain answers to its entry above; only a TIMED tick answers to its effect.
    if (!hasAreaTick(tick) || tick.centre !== "self" || !(Number(tick.lasts?.rounds) > 0)) continue;
    out.push({ tick: live(tick), cast: f.cast ?? null, signatureDamageCast:f.signatureDamageCast??null, spell: f.tickSpell ?? tickSpellOf(item, f.spellName) });
  }
  return out;
}

/**
 * **EVERY TICK THAT REACHES THIS TOKEN NOW**, once per cast (D-756): the
 * Regions on its scene that still stand and hold it, and the self-centred ticks
 * of every other token on the scene within their reach.
 *
 * @param {Scene} scene
 * @param {TokenDocument} victim
 * @param {{time: number, fights: object}} now  `canvas/sustained-areas.mjs#worldClock`
 * @returns {Array<{tick: object, caster: Actor|null, casterToken: TokenDocument|null,
 *   spell: {name?: string, school?: string|null, tier?: number|null, takesSpellpower?: boolean},
 *   region: RegionDocument|null}>}  `region` is the placed area, null for a self-centred tick
 */
function tickSources(scene, victim, now) {
  const out = [];
  const seen = new Set();
  for (const region of scene.regions ?? []) {
    const f = region.flags?.["azeroth-rpg"] ?? {};
    if (!hasAreaTick(f.areaTick) || f.areaTick.centre === "self") continue;
    const row = areaRecord(region);
    const key = row?.cast ?? region.id;
    if (seen.has(key)) continue;
    // A Region whose Sustain has gone, whose caster is down, or whose span is
    // over strikes nobody even in the moment before the sweep takes it away -
    // the sweep's own judgement (`staleIn`), so the two cannot disagree.
    if (row && (row.transferPending === true || staleIn(scene, [row], now).length)) continue;
    let inside = false;
    try {
      inside = victim.testInsideRegion(region);
    } catch {
      inside = false;
    }
    if (!inside) continue;
    seen.add(key);
    const caster = actorOf(f.caster);
    out.push({ tick: f.areaTick, caster, casterToken: casterTokenOn(scene, f.source ?? null, caster), spell: f.spell ?? { name: region.name }, region });
  }
  for (const other of scene.tokens ?? []) {
    // **THE HOLDER STANDS IN ITS OWN RING WHERE THE TICK SAYS SO** (04's Hearthfire: *each
    // ally that starts its turn within 5 feet of you* - and the Champion counts as an ally,
    // D-755; stage 3A): the caster's own token takes a self-centred tick marked
    // `includesHolder`, and no other.
    if (other.id === victim.id) {
      const self = other.actor ?? null;
      if (!self || isDown(self)) continue;
      for (const { tick, cast, spell, signatureDamageCast } of selfTicksOf(self)) {
        if (tick.includesHolder !== true) continue;
        const key = cast ?? `${self.uuid}:${spell.name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ tick, cast, signatureDamageCast, caster: self, casterToken: other, spell, region: null });
      }
      continue;
    }
    const carrier = other.actor ?? null;
    if (!carrier) continue;
    // A carrier that is down holds no Sustain and stands at the heart of
    // nothing (the review, M1); its laid effect's minute is core's to end.
    const carrierDown = isDown(carrier);
    for (const { tick, cast, spell, signatureDamageCast } of selfTicksOf(carrier)) {
      if (carrierDown && !(Number(tick.lasts?.rounds) > 0)) continue;
      const key = cast ?? `${carrier.uuid}:${spell.name}`;
      if (seen.has(key)) continue;
      // Tree of Life's talent: *Its radius is 40 feet* (`spellAreaFor`).
      const widen = spellAreaFor(carrier.takenTalents?.() ?? [], { name: spell.name }).widen;
      const feet = feetApart(other, victim);
      if (feet === null || feet > (Number(tick.feet) || 0) + widen) continue;
      seen.add(key);
      out.push({ tick, cast, signatureDamageCast, caster: carrier, casterToken: other, spell, region: null });
    }
  }
  return out;
}
