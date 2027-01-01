/**
 * Chat card interaction.
 *
 * V14 passes a NATIVE HTMLElement to `renderChatMessageHTML`, not jQuery
 * (CLAUDE.md §5). Buttons are wired through `data-action` rather than ad-hoc
 * selectors, so a card's markup and its behaviour stay in step.
 */

import { farReach } from "../rules/necromancer-lines.mjs";
// Whether a blast card meets the struck creature's Body Armor Points (D-2553).
import { blastArmorTaken } from "../rules/consumables.mjs";
import { cardTargetsBag, cardTargetsLine } from "../helpers/card-targets.mjs";
import { membersAttr, parseMembers, visibleGroups } from "../rules/card-targets.mjs";
import { placeItemArea } from "../canvas/place.mjs";
// The Tests of the creatures standing in an area as it is placed, and how long an Instant area's entry lasts.
import { entrySpanRounds, placeTestPlan } from "../rules/area-place.mjs";
const EXPLOSIVE_DAMAGE_CAPABILITY=Symbol("equipment explosive damage");
import { abilityKeyOf, featurePrivacyKey } from "../rules/animation-records.mjs";
// A creature ability's area, IMPORTED rather than awaited inside `placeAreaFromCard`:
// that door must reach its pick with no await on an embedded item, or a press made
// straight after the call lands before the board listens and the pick waits for ever
// (the D-808 run: Blizzard's and Flamestrike's Place area timed out in Quench).
import { CREATURE_PRESENTATION_AREAS } from "../rules/creature-animation-table.mjs";
// A Breath's Region state (02's Chromatic Champion; stage 2B).
import { breathState } from "../rules/animation-table.mjs";
import { areaFor, isIntScaled } from "../rules/areas.mjs";
import {endTurnDamageStamp} from '../rules/end-turn-damage.mjs';
import { areaTransferRefusal } from "../effects/pending-area-transfer.mjs";
import { gadgetResistanceRequest, gadgetResistancePresses } from '../effects/gadget-resistance.mjs';
import { reviewGadgetResistance, showGadgetRecovery } from '../applications/gadget-resistance-review.mjs';
import { showConflagrateState, reviewConflagrate } from "../applications/conflagrate-review.mjs";
import {requestCannonballSave,showCannonballState} from '../effects/cannonball-resolution.mjs';
import {registerChatAuthorityHooks} from './chat-authority.mjs';
import {requestPiccoloSave,showPiccoloState} from '../effects/piccolo-resolution.mjs';
import {reviewPiccolo} from '../applications/piccolo-review.mjs';
import {showJangthrazeUse,useJangthraze} from '../applications/signature-hit-use.mjs';
import {showHelmetUse,useHelmet} from '../applications/helmet-hit-use.mjs';
import {showHelmetState,requestHelmetSave} from '../effects/helmet-resolution.mjs';
import {reviewCannonball} from '../applications/cannonball-review.mjs';
import {reviewHelmet} from '../applications/helmet-review.mjs';
import { showBloodPactSpellState, reviewBloodPactSpellCard } from "../applications/blood-pact-spell-card.mjs";
import { showSoulLinkCreationState, reviewSoulLinkCreationCard } from "../applications/soul-link-card.mjs";
import { showIceBlockCreationState, reviewIceBlockCreationCard } from "../applications/ice-block-card.mjs";
import { showDispersionCreationState, reviewDispersionCreationCard } from "../applications/dispersion-card.mjs";
import { requestLightningShieldApply } from "../effects/lightning-shield-apply.mjs";
import { requestLightningShieldHit } from "../effects/lightning-shield-hit-query.mjs";
import { requestFireShieldHit } from "../effects/fire-shield-hit-query.mjs";
import { requestTaintedBloodHit } from "../effects/tainted-blood-hit-query.mjs";
import { requestAttackApply } from "../effects/attack-resolution-apply.mjs";
import { showOakskin } from "../effects/druid-card-rows.mjs";
import { signatureApplyRows } from "../rules/signature-apply.mjs";
import { applyButtonState, rowStage } from "../rules/applied-rows.mjs";
import { ANSWERS_BLOW_FLAG, ANSWER_LOOK_BACK, answerStamp, answeredRow } from "../rules/answering-wards.mjs";
import { showForesightTiming } from "../applications/foresight-card.mjs";
import { reviewChainLightningDamage, showChainLightningHitReview } from "../applications/chain-lightning-hit-review.mjs";
import { reviewAttackReactionFromCard, showAttackReactionReview } from "../applications/attack-reaction-review.mjs";
import { reviewAttackTransferFromCard, showAttackTransferReview } from "../applications/attack-transfer-review.mjs";
import { reviewMindControlFromCard, showMindControlReview } from "../applications/mind-control-review.mjs";
import { mindControlSavesFromCard, showMindControlSaves } from "../applications/mind-control-saves.mjs";
import {reviewEarthShockFromCard,showEarthShockReview} from "../applications/earth-shock-review.mjs";
import { foresightAdmission } from "../effects/wards.mjs";
import { requestPhaseShift } from "../effects/phase-shift-use.mjs";
import { requestShieldAnswer } from "../effects/shield-walls.mjs";
import {showDispersionReactions,dispersionReactionFromCard} from "../applications/dispersion-reaction.mjs";
import { requestWalkingBombHit } from "../effects/walking-bomb-query.mjs";
import { requestMightyBlowApply } from "../effects/mighty-blow-apply.mjs";
import { requestViciousRendApply } from "../effects/vicious-rend-apply.mjs";
import { requestRendingClawsApply } from "../effects/rending-claws-apply.mjs";
import { requestFleshRotApply } from "../effects/flesh-rot-apply.mjs";
import { refuseProjectionTarget } from "../effects/image-projection-protection.mjs";
import { attackWithDialog, npcAttackWithDialog, reactWithDialog, resilienceWithDialog, takeOpportunity, useFeatureWithDialog } from "../applications/actions.mjs";
import { takeReadied } from "../applications/combat-actions.mjs";
// 07's Hex and 02's Polymorph: the form a failed Test lays (D-808).
import { forcedShapeFromTest, forcedShapeUnwritable } from "../documents/shapes.mjs";
import { SHAPE_KINDS, forcedKindForCard, meldsGear } from "../rules/shapes.mjs";
import { openLootOffer } from "../applications/loot-offer.mjs";
import { openAuctionHouse } from "../applications/auction-house.mjs";
import { layBane } from "../effects/banes.mjs";
import { conditionValues } from "../effects/conditions.mjs";
// The once-a-round mark an extra attack off a card spends (04's Flurry and
// Wide Swing, D-772).
import { VEINS_FLAG, classDiscountFor } from "../rules/class-talents.mjs";
import { spellCostStateFor } from "../rules/spell-cost-states.mjs";
import { PARALYTIC_FLAG, evadeFor, isPoisonTickBy, namesTarget, nextRoundMark, poisonFailFor, poisonTestBanesFor, snareEscapeFor } from "../rules/class-talents.mjs";
import { irradiatedMemory } from "../rules/irradiated-memory.mjs";
// A card that heals counts its presses (D-774), and a heal's reach is measured.
import { cardHealRefusal } from "../rules/class-talents.mjs";
// 04's Ruin on a spell's Critical Injury, and 02's Curse's Bane on a failed Test (D-775).
import { CURSE, resistTalentsOn } from "../rules/class-talents.mjs";
import { healAlly } from "../effects/gifts.mjs";
// A card's talent press recorded where this client may not write the card (the
// architect's review of D-774), and the judgement every door asks before a spend.
import { cardPressUnrecordable, claimCardPress } from "../effects/card-presses.mjs";
// A feature card's per-creature law (Whirlwind, Bladestorm, Rapid Fire; the class talent audit's wave-2 fix run).
import { cardTargetRefusal } from "../rules/audit-martial.mjs";
import { claimSnakeTrapCatch, finishSnakeTrapCatch, assertSnakeTrapDelivery } from "../effects/snake-trap-catches.mjs";
import { snakeTrapCatchPlan } from "../rules/snake-trap-catches.mjs";
import { snareOwnsCondition, snarePoisonEligible } from "../rules/snare-trigger.mjs";
import { placeSnareFromCard } from "../effects/snare-placement.mjs";
import { showSnarePlacementState, reviewSnarePlacementCard } from "../applications/snare-placement-review.mjs";
import { showExplosiveTrapState, resistExplosiveTrapCard } from "../applications/explosive-trap-card.mjs";
import { gmAbsentFor, pressClaim } from "../rules/gm-writes.mjs";
import { feetBetweenTokens } from "../canvas/engaged.mjs";
// Read without an await at Place area: an await before the pick arms lets a press land on no pick.
import { judgesPoint, rangeInText, readRange } from "../rules/range.mjs";
import { pointAccept } from "../canvas/range.mjs";
// 07 §11's Starweave and Skyfall (the spell audit; D-1710): where each may be placed.
import { castIntoAim } from "../effects/starweave-context.mjs";
// What the Ranger's and the Rogue's talents land from a card (D-773): a Reaction
// taken, a Snare's escape, and the creature a Test's failure entangles.
import { loseReaction, reactionLossText } from "../effects/reaction-loss.mjs";
import { SNARE, SNARE_FLAG, cardAttackRefusal, snareEscapeRefusal, snareHolds } from "../rules/class-features.mjs";
import { inflictCondition } from "../effects/inflict.mjs";
// 02's Take the Blow moves the attack's conditions with its damage (O-868): the creature a row's blow was moved to.
import { blowMovedTo, hitResistStamp, movedResister, newlyLaid, HIT_RESIST_FLAG } from "../rules/soulwarden-talents.mjs";
// 02's Kidney Shot (the Rogue rework, 0.20.0): Ghostly Strike's Bane the card recorded, on the Resist.
import { kidneyResistBanes } from "../rules/rogue-rework.mjs";
// 02's Evasion at the Apply and beside the recorded Test (the Rogue rework, 0.20.0).
import { evasionFor } from "../effects/evasion.mjs";
import { cleanFailRider, destroysCreature, riderSl, slRiderHolds } from "../rules/spell-sl-riders.mjs";
// 07 §9's Decay on a failed Resist (D-865), and 02 §7's Sand for the caster (D-848).
import { decayLine, layDecay } from "../effects/decay.mjs";
import { gainSandFromResist } from "../effects/sand.mjs";
// The Chronomancer's card doors (stage 2b): Heavy Hours' Bane, a failed Resist's landings,
// and what a spell's Apply records to land again.
import { afterSpellApply, chronoAfterResist, heavyHoursOn, layStasis } from "../effects/chronomancer.mjs";
// 04's Grinding Block (the Chronomancer's Guardian of Time, stage 2c): the attacker's Test on a Block's card.
import { grindAfterResist } from "../effects/guardian.mjs";
// What a sand spell's words lay beside its numbers (07 §12, D-864, D-866).
import { blocksMovement, blocksSight, failNoReaction, failSpan, readDeferral, targetRefuses } from "../rules/sand-spells.mjs";
import { resistLandsUntil, sustainedMark } from "../rules/spell-landings.mjs";
// O-303: a held cast's carriers say they hold the creature; the card says the Sustain ends.
import { HOLDS_FLAG, freedEndsSustain, holdMarkOf } from "../rules/held-sustains.mjs";
import { DEFERRAL_FLAG } from "../rules/deferred-damage.mjs";
import { IMMUNE_FLAG } from "../rules/legacy-uses.mjs";
// The undead healing judgement's words (D-946), asked by Lightwell's charge before it is claimed.
import { HEALING_REFUSAL_WORDS } from "../rules/undead.mjs";
import { reactionBarEffect } from "../rules/reaction-bar.mjs";
import { layFear } from "../effects/fear.mjs";
import { tickEffectsOf } from "../effects/ticks.mjs";
import { feetApart, feetToPoint } from "../canvas/footprints.mjs";
// The Legacy branches' B2: a gadget's own attack off its card (door 7).
import { gadgetWeapon, gadgetByKey, gadgetTargetRefusal, SHRINK_FLAG } from "../rules/gadgets.mjs";
import { bondOf, boundOf, worldActorOf } from "../documents/bound.mjs";
import { placeSummon } from "../documents/summon.mjs";
import { summonWaits, creatureAreaRange } from "../rules/creature-plans.mjs";
// 14 §1's Boss Actions (D-809): what a failed Test on a Boss Action's card lands.
import { BOSS_GRIP_FLAG, bossFailLands } from "../effects/boss-doors.mjs";
import { AZEROTH } from "../config.mjs";
import { sunderedChanges } from "../rules/maneuvers.mjs";
import { applyCondition, clockRounds, minuteSpan, roundsOrClock, spanOn, spanReadOf, spellTiming, untilEndOfNextTurn, untilEndOfNextTurnOrRound, untilNextTurn } from "../effects/durations.mjs";
import { conditionEffectOf } from "../rules/condition-carriers.mjs";
// A heal over time's Ward, asked as it is laid (04's Nature's Ward, D-771).
import { tickWardChanges, tickWardFor } from "../rules/talent-effects.mjs";
import { HEALING_AREA_WARD, healingAreaWardStamp, isHealingWardArea } from "../rules/healing-area-ward.mjs";
// 07 §12's Temporal Sanctuary and Bastion of Hours (O-265): the aura a sustained cast holds up.
import { SAND_AURA_FLAG, cleanSandAura } from "../rules/sand-auras.mjs";
// 07 §12's Never Was and Moment's Warning on the incoming card (O-264): the card's audience.
import { answersFor } from "../effects/sand-answers.mjs";
// Damage or healing laid on a creature at the start of each of its turns
// (D-770): a spell's rides its Apply, a poison's its failed Test.
import { hasTick, tickHasClock } from "../rules/ticks.mjs";
import { AFFLICTION_FLAG, weeklyPrompted } from "../rules/afflictions.mjs";
import { afflictDisease, afflictPoison } from "./afflictions-workflows.mjs";
import { TICK_FLAG, poisonTakesHold } from "../effects/ticks.mjs";
import { POOL_CHANGE_TYPE } from "../rules/pool-change.mjs";
import { areaResultWords, areaTestName, recordAreaTest, recordResist, resisterOf, targetActorOf } from "./annotate.mjs";
// Who acted (D-724) and who resisted (D-726), as the cards record them.
import { sourceOf } from "../applications/roll-dialog.mjs";
import { orderedResists, resistLink, resistKey } from "../rules/records.mjs";
import { potentAreaSeed } from "../rules/essence.mjs";
// A spell's Casting Test SL a placed area keeps for each creature's first landing (07 §9, D-2219).
import { castSlAreaFlags } from "../rules/spell-sl.mjs";
import { bindingOnArea, recordAreaMark, regionsOfCard } from "../effects/empower-areas.mjs";
// A timed area's span, counted in rounds (D-756).
import { roundsIn } from "../rules/area-ticks.mjs";
// What an area's Test lands, rolled through this card door (D-757), and the
// flag a laid spell carries where its target ignores Difficult ground - a word
// of the law's, not the board's (the final review).
import { areaTestOutcome, kindsOfActor } from "../effects/area-strikes.mjs";
import { IGNORES_GROUND_FLAG } from "../rules/area-ground.mjs";
// 07's Aegis of the Light's floor, laid by the Apply (D-777).
import { FLOOR_FLAG } from "../rules/blow-doors.mjs";
// THE CROSS-CLASS RULINGS (D-778): the mark no Dispel ends (Improved Moonfire), a
// forced move a failed Test or a placed area makes, the Test 07 gives a held or
// Stunned creature, and Permafrost's feet on a Slowed.
import { UNDISPELLABLE_FLAG } from "../rules/dispel.mjs";
// 07's Nature's Grasp (the B9a pass): the trigger the Apply lays, and a struck Test whose hit was withdrawn.
import { STRUCK_TEST_FLAG, cleanStruckTest, struckRefusal } from "../rules/struck-tests.mjs";
// 07's Hand of Protection (D-2232): its Physical clause laid as the flag the damage door already reads.
import { laidProtectionFlags, laidProtectionOf } from "../rules/laid-protection.mjs";
import { cleanForced } from "../rules/forced-movement.mjs";
import { forceFromRegion, forceMove, forcedWords, regionCentreOf } from "../effects/forced-movement.mjs";
import { ESCAPE_FLAG, SHED_DC_FLAG, cleanShedDc, cleanEscape, escapeRefusal, escapeAction, escapeOfEffect, escapeEffectMatches, higherShedDc, escapeLabelKey } from "../rules/escapes.mjs";
// 08 §20's Emerald Slumber's *until it takes damage* (D-911).
import { ENDS_ON_DAMAGE_FLAG, refusedFromSource, resistBanesOn } from "../rules/signatures.mjs";
// O-292: the last creature out of a held spell ends its Sustain (the GM's door), said on the card.
import { heldByCast } from "../effects/sustained-spells.mjs";
import { addSlowedFeet } from "../effects/speed-drop.mjs";
// THE B6 FIX (the lead: *"Build it everywhere"*, *"Land automatically"*): the half a
// passed Test leaves, what a card's Test governs, and Permafrost's feet on a Slowed a
// failure lays through the Inflict door.
import { SLOWED_FEET_FLAG } from "../rules/slowing.mjs";
// And who may make a cast's Test (Holy Wrath's undead, Earth Shock's Sustain; the B9a pass).
import { asksTestAtCast, castTestRefusal, halvesFor, inflictStands, passedHalf, recordsResist, resistRecordOn, sparedFor } from "../rules/resisted.mjs";
// The Witch Hunter's Resist lines and a bomb's failure (the plan's wave 2a-A).
import { resistLinesFor } from "../effects/witch-hunter-tome.mjs";
// 04's Deep Lull and Nine Lives (the Witch Hunter plan's wave 2b): the Charmed's span lengthened at the failed Test, and
// what the Apply lands on a creature that halves a Reflex Test's damage.
import { lengthenSpan } from "../rules/witch-hunter-talents.mjs";
import { nineLivesFor } from "../effects/witch-hunter-talents.mjs";
import { bombResisted } from "../effects/witch-hunter-brews.mjs";
import { BOMB_CARD_FLAG } from "../rules/witch-hunter-standing.mjs";
// The Witch Hunter's Medallion warning on a spell's Resist (wave 2a-B, D-2076).
import { medallionWarnedOn, spendMedallionWarning } from "../effects/witch-hunter-features.mjs";
import { bleedSourceMark } from "../rules/bleeding.mjs";
// D-779: the lead's class answers - Foresight's Ward from this card, Lightwell's
// charge, and 07's Barrier's Ward on the creatures chosen.
import { foresightFor } from "../rules/class-talents.mjs";
import { LIGHTWELL, lightwellRefusal } from "../rules/class-answers.mjs";
import { emptyAreaTick, hasAreaTick } from "../rules/area-ticks.mjs";
import { allyOf } from "../canvas/engaged.mjs";
// THE LEGACY BRANCHES' DOORS (B1): who laid a condition (door 17), so a condition
// pressed from a card names its layer as one landed with the blow does.
import { LAID_BY_FLAG, laidByWith } from "../rules/talent-gates.mjs";
// A hit turned into a miss (door 13): every press the hit offered is refused on its row.
import { everyRowWithdrawn, rowWithdrawn } from "../rules/miss.mjs";
import { markAnswers } from "../rules/reactions.mjs";
// THE LEGACY BRANCHES' B3 (doors 10 and 25): 06 §10's offer and Reach, a construct's
// Cutting Gear (the lead's ruling), Drawn Across's halving and a thrall on a failed Resist.
import { realmStateFor, takeOffer } from "../effects/spirit-realm.mjs";
import { thrallOn, useCuttingGear } from "../effects/legacy-uses.mjs";
// 02 §5's Open Vein: the unit a living creature's failed Resist gives the San'layn (D-1149).
import { bloodFromResist } from "../effects/blood.mjs";
import { HALVES_DEALT_FLAG, dealtHalvedBy, halvedAmount, namesCreature } from "../rules/legacy-uses.mjs";
import { layState } from "../effects/talent-states.mjs";
// The claw roll's turn (the review's S1), and the Sovereign's Resist and Apply doors asked before their
// modules load (O-419; `rules/sovereign-scope.mjs`).
import { clawRollStale } from "../rules/claws.mjs";
import { preyMarksOf, resistCanReachCore, sovereignCardFlags } from "../rules/sovereign-scope.mjs";
// The Demon Hunter's spell Resist door, asked before its module loads (07 §15; D-1540).
import { dhCardFlags } from "../rules/demon-hunter-scope.mjs";
import { mindlessSpares, vcCardFlags } from "../rules/voidcaller-spells.mjs";
// 07 §14's Hollow Calm (VC-C2): the Frightened it refuses and the Boon it gives, read against the creature's effects.
import { hollowCalmBoon, hollowCalmRefuses } from "../rules/voidcaller-spell-states.mjs";
// 07 §14's N'Zoth's Maw (*no creature can see, target or affect it*; VC-C3): no Resist and no condition reach it.
import { refuseMaw } from "../effects/maw-shield.mjs";
import { hasNoMind } from "../rules/voidcaller-features.mjs";
// The mark a Voidcaller feature card's failed Test lays on its condition, for its picture (slice VC-D).
import { vcCardDreadMarks } from "../rules/voidcaller-feature-animations.mjs";
// 04's Turn Their Fire (the Demon Hunter plan's Phase 5): the rank asked before its door loads.
import { dhRankOfItems } from "../rules/demon-hunter-talents.mjs";
import { SHIELD_WALL_FLAG } from "../rules/blocks.mjs";
import { NAMED_SCHOOL_FLAG, cleanNamedSchool, namedAreaTick, namedSchoolRow, namedSchoolWall } from "../rules/named-school.mjs";
import { prismaticRefuses } from "../effects/named-school.mjs";
// 04's Deep Wards on Ley Circle's named Ward (agent SB-B).
import { sbAnchorPick, sbCircleTalents, sbWardRaise } from "../effects/spellbreaker-talents.mjs";
// 02's Aspect of the Wild: the Boon on a Body Resilience Test against poison and disease (the Ranger rework).
import { wildBoonOn } from "../effects/ranger-aspects.mjs";
import { anchoredBy } from "../rules/enchantments.mjs";
import { plagueboundFailed, temperedHolds } from "../effects/enchantments.mjs";
import { refuseFalseHold } from "../effects/perceptions.mjs";

/**
 * Whether the card's row this button names was turned into a miss (the Legacy
 * branches' door 13): `dice/annotate.mjs` writes `withdrawn` on the row a Parry that
 * held or 04's Afterimage answered. A button naming no row was offered on no hit.
 *
 * @param {ChatMessage} message
 * @param {HTMLElement} button
 */
function hitWithdrawnOn(message, button) {
  return rowWithdrawn(message?.flags?.["azeroth-rpg"] ?? null, button?.dataset?.targetIndex);
}

/**
 * **WHAT A HIT'S TEST LAID, MARKED WITH ITS CARD AND ROW** (the lead on O-868; FIX-2, the R1 review's M1): a poison
 * coating's or Intimidation's Resist failed on a row whose blow no Take the Blow has moved yet. Every effect the
 * failure created on the creature (`before` is its effect ids before the failure landed) carries
 * `rules/soulwarden-talents.mjs#HIT_RESIST_FLAG`, so a Take the Blow made afterwards takes it off the creature first
 * struck (`effects/soulwarden-talents.mjs#moveConditionsHere`). A row already moved needs none: its Test was the
 * Soulwarden's. MY READING: an effect the failure only raised (a condition already held) is not marked and stays.
 *
 * @param {Actor} actor  the creature that failed
 * @param {ChatMessage} message  the attack card
 * @param {HTMLElement} button  the Resist button pressed
 * @param {string[]} before  the creature's effect ids before the failure's landings
 */
async function stampHitResist(actor, message, button, before) {
  const stamp = hitResistStamp({ messageId: message?.id ?? null, index: button?.dataset?.targetIndex, purpose: button?.dataset?.purpose ?? null });
  if (!stamp || !actor?.isOwner || blowMovedTo(message.flags?.["azeroth-rpg"] ?? null, stamp.index)) return;
  const ids = newlyLaid(before, [...(actor.effects ?? [])].map(e => e.id));
  if (!ids.length) return;
  try {
    await actor.updateEmbeddedDocuments("ActiveEffect", ids.map(_id => ({ _id, [`flags.azeroth-rpg.${HIT_RESIST_FLAG}`]: stamp })));
  } catch (err) {
    console.warn("azeroth-rpg | a hit's Test's effects were not marked", err);
  }
}

/**
 * **A PRESS THE WITHDRAWN HIT OFFERED, REFUSED IN WORDS** (door 13, the B1 review: the
 * Critical Injury and a trait's condition still landed off a hit a Parry had turned
 * into a miss). True where the row is withdrawn, and said; the caller presses nothing.
 *
 * @param {ChatMessage} message
 * @param {number|string|null|undefined} index  the row the press belongs to
 * @param {string} key  the words, taking `{name}` - the row's creature
 */
function refuseWithdrawn(message, index, key) {
  const flags = message?.flags?.["azeroth-rpg"] ?? {};
  if (!rowWithdrawn(flags, index)) return false;
  ui.notifications?.warn(game.i18n.format(key, { name: flags.targets?.[Number(index)]?.name ?? "" }));
  return true;
}

/**
 * **AN APPLY ON A ROW TURNED INTO A MISS** (the B1 review; door 13): nothing lands,
 * and the mark THIS card left on the defender - where it still stands and this
 * client may clear it - is spent as the Apply would have spent it, so it never
 * waits on a blow it can no longer answer. The one rule for the legacy Apply and
 * the tracked one (`applyDamageToTargets`).
 *
 * @param {ChatMessage} message  the attack's card
 * @param {number} index         the withdrawn row
 */
async function spendWithdrawnMark(message, index) {
  const target = message?.flags?.["azeroth-rpg"]?.targets?.[index] ?? null;
  const actor = target ? targetActorOf(target) : null;
  const held = actor?.getFlag?.("azeroth-rpg", "mitigate") ?? null;
  if (held?.messageId === message.id && markAnswers(held, message.id) && actor.isOwner) await actor.unsetFlag("azeroth-rpg", "mitigate");
  ui.notifications?.warn(game.i18n.format("AZEROTH.Miss.ApplyWithdrawn", { name: target?.name ?? actor?.name ?? "" }));
}

export function registerChatHooks() {
  registerChatAuthorityHooks();
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const card = html.querySelector(".azeroth-card");
    if (!card) return;
    const burn = message.flags?.["azeroth-rpg"];
    if (burn?.identifier === "mana-burn" && burn.kind === "spell") {
      const line = document.createElement("p");
      line.className = "azeroth-mana-burn-result";
      const applied = burn.manaBurnApplied;
      line.textContent = applied
        ? game.i18n.format(applied.state === "applied" ? "AZEROTH.ManaBurn.Applied" : "AZEROTH.ManaBurn.Claimed", applied)
        : game.i18n.localize("AZEROTH.ManaBurn.Pending");
      card.append(line);
    }

    // **A REACTION BELONGS TO THE CREATURE THAT WAS STRUCK** (06 §6, D-693),
    // and the card was posted by whoever swung. So a row carrying
    // `data-reaction-owner` is shown to the owner of that creature and to
    // nobody else - without this the attacker would be offered every
    // defender's Parry and the defender would be offered none, since the
    // message is the attacker's.
    // 02's Oakskin (the Druid rework): a row for each struck Druid who holds it, drawn here so the strip below
    // keeps it for the Druid's owner alone (`effects/druid-card-rows.mjs`).
    showOakskin(message, html);
    if (!game.user?.isGM) for (const el of html.querySelectorAll("[data-gm-only]")) el.remove();
    for (const el of html.querySelectorAll("[data-reaction-owner]")) {
      if (!ownsActor(el.dataset.reactionOwner)) el.remove();
    }
    const reactions = html.querySelector(".azeroth-card-reactions");
    if (reactions && !reactions.querySelector("[data-action]")) reactions.remove();
    // **D-779's AUDIENCES**: a Ward pressed from an incoming card is the priest's
    // who holds 04's Foresight, so it is shown to a client owning such a priest; a
    // Lightwell's charge is every player's (`data-open-to`), judged at the press.
    const foreseeing = html.querySelector("[data-foresight]") ? foresightPriests().length > 0 : false;
    for (const el of html.querySelectorAll("[data-foresight]")) {
      if (!foreseeing) el.remove();
    }
    // **07 §12's NEVER WAS AND MOMENT'S WARNING** (O-264): each button is a Chronomancer's who
    // knows the spell, so it is shown to a client owning such a caster, and a row left with no
    // button goes.
    if (html.querySelector("[data-sand-answer]")) {
      for (const button of html.querySelectorAll("[data-sand-answer] [data-spell-identifier]")) {
        if (!answersFor(button.dataset.spellIdentifier)) button.remove();
      }
      for (const el of html.querySelectorAll("[data-sand-answer]")) if (!el.querySelector("[data-action]")) el.remove();
    }

    // **AN OFFER OF LOOT IS THE INVITED PLAYERS' AND THE GM'S** (D-721). The
    // offered card is posted by the GM, so the ownership rule below would take
    // the Open button away from every player the find was actually offered to.
    // The block names its own audience - the offer's players, as ids - and
    // this is the rule that reads it. A block naming nobody reaches nobody but
    // a GM, which is what an offer with no players would be.
    for (const el of html.querySelectorAll("[data-offer-users]")) {
      const invited = (el.dataset.offerUsers ?? "").split(",").filter(Boolean);
      if (!game.user.isGM && !invited.includes(game.user.id)) el.remove();
    }

    // **A RESIST ROW IS THE TARGET'S** (07 §2, D-616, D-726), and the card is
    // the caster's, so a row carrying `data-resist-owner` is shown to the owner
    // of that creature and to the GM. D-616 always meant the target's owner to
    // press it; the whole block was stripped from everybody but the caster, so
    // it never worked. What the Tests came to is written first, above the rows
    // and outside them, so every reader keeps it whatever is stripped below.
    // Who the card's action went at, without a token hidden from this reader (D-2238).
    showTargetsLine(html);
    showResists(message, html);
    // What each recorded Test settles on the card's buttons (the B6 fix): a governed
    // condition's Inflict gone from its row, a passed creature's Apply at the half.
    showResolved(message, html);
    // A hit's Resist on a row Take the Blow moved names the Soulwarden who makes it (O-868; FIX-2).
    showMovedResists(message, html);
    // And an area's Test, which is made once (the final review of D-757): what
    // it came to, for every reader, in place of the button.
    showAreaResult(message, html);
    for (const el of html.querySelectorAll("[data-resist-owner]")) {
      if (!game.user.isGM && !ownsActor(el.dataset.resistOwner)) el.remove();
    }

    // **AN OFFER OR A GRAFT'S TEST ALREADY PRESSED SAYS SO** (the 4b review's MUST-FIX 3): a
    // Necromancer's rising, Unending Dead and a graft's Test take one press, recorded on the card;
    // the buttons give way to the words for every reader.
    showOncePressed(message, html);
    // Only the GM and the message's owner should see the rest of the buttons.
    if (!message.isOwner && !game.user.isGM) {
      for (const el of html.querySelectorAll(".azeroth-card-actions")) {
        // A block that named its own audience has already been judged above,
        // by its own rule: judging it twice would take it back off the very
        // players it was kept for.
        if (el.dataset.reactionOwner === undefined && el.dataset.offerUsers === undefined
          && el.dataset.resistOwner === undefined && el.dataset.foresight === undefined && el.dataset.openTo === undefined
          && el.dataset.sandAnswer === undefined) el.remove();
      }
    }
    // A Resist block left with nothing to press takes its note with it.
    for (const el of html.querySelectorAll(".azeroth-card-resists")) {
      if (!el.querySelector("[data-action]")) el.remove();
    }

    // **WHAT A REACTION ANSWERED, ON THE CARD IT ANSWERED** (06 §6, D-720).
    // The mark is spent inside `applyDamage`, so the button went on printing
    // the full number after a Block had taken four off it and the Reaction read
    // as doing nothing (the lead's item 8). Drawn from the message's own flag,
    // so every client sees it and a re-render keeps it.
    showMitigation(message, html);
    // **AND WHAT ITS APPLY HAS ALREADY DONE** (D-888; the lead's play-test): an applied row's
    // button greyed and naming the creature that took it, from the card's own record.
    showApplied(message, html);
    showCannonballState(message, html);
    showPiccoloState(message, html);
    showJangthrazeUse(message, html);
    showHelmetUse(message, html);
    showHelmetState(message, html);
    // And the Momentum a hit turned into a miss had built, taken back (the lead,
    // 2026-10-21: *"Yes, take it back"*), in words beside the gain it undoes.
    showTakenBack(message, html);
    showConflagrateState(message, html);
    showBloodPactSpellState(message, html);
    showSoulLinkCreationState(message, html);
    showIceBlockCreationState(message, html);
    showDispersionCreationState(message, html);
    showSnarePlacementState(message, html);
    showExplosiveTrapState(message, html);
    showForesightTiming(message, html, foresightPriests());
    showChainLightningHitReview(message, html);
    showAttackReactionReview(message, html);
    showAttackTransferReview(message, html);
    showMindControlReview(message, html);
    showMindControlSaves(message, html);
    showEarthShockReview(message, html);
    showDispersionReactions(message, html);

    const thematicFlags = message.flags?.["azeroth-rpg"];
    if (game.user?.isGM && Array.isArray(thematicFlags?.thematicResolutionPending)
      && thematicFlags.thematicResolutionPending.length && !card.querySelector('[data-action="recoverThematicCast"]')) {
      const block = document.createElement("div");
      block.className = "azeroth-card-actions";
      block.dataset.gmOnly = "";
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.action = "recoverThematicCast";
      button.textContent = game.i18n.localize("AZEROTH.ThematicCast.Recover");
      block.append(button);
      card.append(block);
    }

    for (const button of html.querySelectorAll("[data-action]")) {
      button.addEventListener("click", event => onCardAction(event, message));
    }
  });
}

/**
 * **SAY ON THE CARD WHAT ITS APPLY HAS DONE** (D-888; the lead's play-test, 2026-11-10:
 * *"damage button did not apply damage if the token was moved via failing the body
 * test"*). The lead's card had landed its 3 - the record and the creature's ledger both
 * say so - and nothing on the card did: the button stayed live, the press took seconds,
 * and a second press was told *not confirmed*. A tracked row (`flags.attackResolution`)
 * that is `applied` greys its button and names who took it, in words; one being written
 * says so and keeps its control for the GM's review. Drawn from the card's own flag, so
 * every client sees it and a re-render keeps it.
 */
function showApplied(message, html) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  for (const button of html.querySelectorAll('button[data-action="applyDamage"][data-target-index]:not([data-rider]):not([data-self])')) {
    const index = Number(button.dataset.targetIndex);
    const state = applyButtonState(rowStage(flags, index));
    if (!state) continue;
    const name = flags.targets?.[index]?.name ?? "";
    const n = button.querySelector("strong")?.textContent ?? button.dataset.damage ?? "";
    button.textContent = game.i18n.format(state.key, { name, n });
    if (state.disabled) button.disabled = true;
  }
}

/**
 * Patch the Apply buttons of a card a Parry or a Block answered, and say so in
 * words above them.
 *
 * `damageByTarget[i].damage` is left exactly as the roll worked it out -
 * `applyDamage` is still what spends the mark - so this is DISPLAY and never
 * the arithmetic; `to` is what `rules/reactions.mjs#mitigatedDamage` said the
 * blow would leave. **Never colour alone** (CLAUDE.md §12): the line names the
 * Reaction and the number.
 */
function showMitigation(message, html) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const rows = flags.damageByTarget ?? [];
  const answered = rows
    .map((row, index) => ({ row, index }))
    .filter(r => r.row?.reaction && r.row.to !== undefined && r.row.to !== null);
  if (!answered.length) return;
  for (const { row, index } of answered) {
    const button = html.querySelector(`button[data-action="applyDamage"][data-target-index="${index}"]`);
    if (!button) continue;
    button.dataset.damage = String(row.to);
    const strong = button.querySelector("strong");
    if (strong) strong.textContent = String(row.to);
  }
  // **ABOVE THE APPLY BUTTONS, NOT ABOVE THE FIRST BUTTONS ON THE CARD.**
  // `.azeroth-card-actions` is every button block a card carries, and on a
  // Rogue's card Opening's trade is the first of them - so the line explaining
  // a number the reader had not reached yet was printed above *Spend 2 Energy*.
  // The block the Apply buttons are in is the one this is about.
  const actions = html.querySelector('button[data-action="applyDamage"]')?.closest(".azeroth-card-actions") ?? null;
  const line = document.createElement("p");
  line.className = "azeroth-card-line azeroth-card-mitigated";
  const label = document.createElement("span");
  label.textContent = game.i18n.localize("AZEROTH.Card.Answered");
  const said = document.createElement("strong");
  said.textContent = answered
    // A hit 04's Afterimage turned into a miss (`negate`, the Legacy branches' door 13).
    .map(({ row, index }) => game.i18n.format(row.foresightPrevented > 0 && row.reaction !== "ward" && !row.withdrawn
      ? "AZEROTH.Card.WardedAndDefended"
      : row.reaction === "parry" ? "AZEROTH.Card.Parried" : row.reaction === "ward" ? "AZEROTH.Card.Warded"
      : row.reaction === "phaseShift" ? "AZEROTH.PhaseShift.Answered"
      : row.reaction === "dispersion" ? "AZEROTH.Dispersion.Answered"
      : row.reaction === "negate" ? "AZEROTH.Card.Negated"
      // 14's Shield Block (O-793): the hit stands and deals nothing.
      : row.reaction === "shieldBlock" ? "AZEROTH.ShieldDoor.Answered"
      // 07 §12's Moment's Warning, the SL the raised Defense took off (O-264).
      : row.reaction === "warning" ? "AZEROTH.SandAnswer.Answered" : "AZEROTH.Card.Blocked", {
      name: flags.targets?.[index]?.name ?? "", n: row.mitigated ?? 0, to: row.to,
      ward: row.foresightPrevented ?? 0, other: Math.max(0, (row.damage ?? 0) - row.to)
    }))
    .join(" · ");
  line.append(label, said);
  // A DEFENDER sees no Apply button at all - every block but their own
  // Reaction row is stripped above - and the line is still theirs to read, so
  // it goes at the end of the card's body rather than being dropped.
  if (actions) actions.parentElement?.insertBefore(line, actions);
  else (html.querySelector(".azeroth-card-body") ?? html).append(line);
}

/**
 * **THE MOMENTUM A WITHDRAWN HIT BUILT, TAKEN BACK, IN WORDS** (the lead, 2026-10-21:
 * *"Yes, take it back"*; door 13): *Taken back with the hit · Grom: 2 Rage*, after the
 * card's own gain lines, drawn off the card's `momentumWithdrawn` - which
 * `dice/annotate.mjs` writes in the update that settles the hit - so every reader sees
 * it and a re-render keeps it. Never colour alone: the line names the pool and the
 * number (CLAUDE.md §12).
 */
function showTakenBack(message, html) {
  const taken = message.flags?.["azeroth-rpg"]?.momentumWithdrawn ?? [];
  if (!Array.isArray(taken) || !taken.length) return;
  const line = document.createElement("p");
  line.className = "azeroth-card-line azeroth-momentum-back";
  const label = document.createElement("span");
  label.textContent = game.i18n.localize("AZEROTH.Miss.TakenBack");
  const said = document.createElement("strong");
  said.textContent = taken.map(t => game.i18n.format("AZEROTH.Miss.TakenBackPart", {
    name: t?.name ?? "", n: Math.max(0, Math.trunc(Number(t?.amount)) || 0),
    pool: game.i18n.localize(t?.pool === "health" ? "AZEROTH.Miss.Health" : AZEROTH.poolTypes[t?.pool] ?? AZEROTH.momentumTypes?.[t?.pool] ?? t?.pool ?? "")
  })).join(" · ");
  line.append(label, said);
  const gains = html.querySelectorAll(".azeroth-momentum-gain");
  if (gains.length) gains[gains.length - 1].after(line);
  else (html.querySelector(".azeroth-card-body") ?? html).append(line);
}

/**
 * Whether a record names a creature this client is not shown: a token the GM
 * has hidden, read to anybody but the GM. A record naming no token, or one
 * whose token has gone, is nobody's secret and is drawn.
 */
function hiddenFromReader(record) {
  if (game.user.isGM || !record?.tokenId) return false;
  const scene = (record.sceneId && game.scenes.get(record.sceneId)) || canvas?.scene || null;
  return scene?.tokens?.get(record.tokenId)?.hidden === true;
}

/**
 * **WHO THE CARD'S ACTION WAS AIMED AT, AS THIS READER MAY READ IT** (D-2238). The card stores
 * `rules/card-targets.mjs`'s line whole, every name its own element naming the tokens it stands
 * for (`data-members`). A token the GM has hidden is read to the GM alone, by the rule the Resist
 * lines take (`hiddenFromReader`): for anybody else each name is recounted without it, a name with
 * nobody left goes, and the line goes where nobody is left at all. Plain text, so no audience
 * strip reaches it.
 */
function showTargetsLine(html) {
  if (game.user?.isGM) return;
  const bag = cardTargetsBag();
  for (const line of html.querySelectorAll("[data-targets-line]")) {
    const list = line.querySelector(".azeroth-card-targets-list");
    if (!list) continue;
    const groups = [...list.querySelectorAll(".azeroth-card-target")]
      .map(el => ({ name: el.dataset.name ?? el.textContent ?? "", count: 1, members: parseMembers(el.dataset.members) }));
    const seen = visibleGroups(groups, hiddenFromReader, bag);
    if (!seen.changed) continue;
    if (!seen.groups.length) { line.remove(); continue; }
    const parts = [];
    seen.groups.forEach((g, i) => {
      if (i) parts.push(document.createTextNode(bag.separator));
      const span = document.createElement("span");
      span.className = "azeroth-card-target";
      span.dataset.name = g.name;
      span.dataset.members = membersAttr(g.members);
      span.textContent = g.label;
      parts.push(span);
    });
    list.replaceChildren(...parts);
  }
}

/**
 * Say what each Resilience Test recorded on a spell card came to (D-726), in
 * words: *Resist · Plagued Ghoul: Failure (9 vs DC 14)*.
 *
 * One line a record, in the order of the rows they answer
 * (`rules/records.mjs#orderedResists`), above the Resist block and outside it,
 * so a reader who is shown no row still reads every result. Drawn from the
 * message's own flag, so every client sees it and a re-render keeps it. **The
 * outcome is a word, never a tint** (CLAUDE.md §12).
 *
 * **WHAT THE TESTS CAME TO IS EVERYBODY'S, EXCEPT FOR A TARGET THIS READER
 * CANNOT SEE.** A GM Hexing a hidden ambusher would otherwise name it, and its
 * Spell DC, in every player's chat. A hidden token's line is dropped for
 * everybody but the GM - the rule a cue's anchor takes - and the block is not
 * gated on ownership, which would take the result off the table it is for.
 */
function showResists(message, html) {
  showGadgetRecovery(message, html);
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  // A spell's card, a feature's since its Test is recorded too (the B6 fix), and a creature's
  // ability's since the B8a2 pass - the one list (`rules/resisted.mjs#recordsResist`).
  if (!recordsResist(flags.kind)) return;
  const records = orderedResists(flags.resists).filter(r => !hiddenFromReader(r));
  if (!records.length) return;
  const dash = "—";
  const lines = records.map(record => {
    const line = document.createElement("p");
    line.className = "azeroth-card-line azeroth-card-resisted";
    line.dataset.resisted = record.key;
    const label = document.createElement("span");
    label.textContent = game.i18n.localize("AZEROTH.Card.Resist");
    const said = document.createElement("strong");
    said.textContent = game.i18n.format("AZEROTH.Card.ResistOutcome", {
      name: record.name ?? "",
      outcome: game.i18n.localize(record.success ? "AZEROTH.Roll.Outcome.Success" : "AZEROTH.Roll.Outcome.Failure"),
      total: record.total ?? dash,
      dc: record.dc ?? dash
    });
    line.append(label, said);
    if (game.user.isGM && resistedGadget(flags) && Number.isInteger(record.index)) {
      const original = html.querySelector('[data-action="resistTest"]');
      if (original) {
        const override = document.createElement('button'); override.type = 'button';
        Object.assign(override.dataset, original.dataset, {action:'overrideGadgetResist', targetIndex:String(record.index)});
        override.textContent = game.i18n.localize('AZEROTH.Card.GadgetResistOverride');
        line.append(override);
      }
    }
    // **WHAT THE TEST CAME TO, IN WORDS** (the B6 fix; the lead: *"Build it everywhere"*,
    // *"Land automatically"*): a pass on a card whose damage halves on one takes half; a
    // failure names the conditions it landed - read off the creature when the Test was
    // recorded (`dice/annotate.mjs#verifiedResist`) - never colour alone.
    const after = [];
    // 02's Evasion takes none where another creature takes half.
    if (record.success === true && flags.halfOnPass === true) {
      after.push(game.i18n.localize(evasionFor(targetActorOf(record), flags, record) ? "AZEROTH.Rogue.Evasion.Card" : "AZEROTH.Card.ResistHalf"));
    }
    // And a pass on a card whose damage is its failure's takes none (the B8a pass).
    if (record.success === true && flags.noneOnPass === true) after.push(game.i18n.localize("AZEROTH.Card.ResistNone"));
    const landed = Array.isArray(record.landed) ? record.landed.filter(id => AZEROTH.conditions?.[id]) : [];
    if (record.success !== true && landed.length) {
      after.push(game.i18n.format("AZEROTH.Card.ResistLanded", { conditions: landed.map(id => game.i18n.localize(AZEROTH.conditions[id])).join(", ") }));
    }
    if (after.length) {
      const em = document.createElement("em");
      em.textContent = after.join(" · ");
      line.append(em);
    }
    return line;
  });
  const block = html.querySelector(".azeroth-card-resists");
  if (block) block.before(...lines);
  else (html.querySelector(".azeroth-card-body") ?? html).append(...lines);
}

/**
 * **WHAT A RECORDED TEST SETTLES ON A CARD'S BUTTONS** (the B6 fix). A creature whose
 * Test the card recorded loses the Inflict buttons of the conditions that Test governs
 * (`data-on-fail`): they landed on its failure, or it resisted them (the lead: *"Land
 * automatically"*), so the button stays only for a creature with no Test recorded. And
 * where it passed on a card whose damage halves on a pass, its Apply names the half
 * (*"Build it everywhere"*) - the number `applyDamageToTargets` lands. Display only:
 * every door reads the card's own flags, so a re-render keeps it and a stale copy of the
 * card lands the same.
 */
function showResolved(message, html) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  if (!recordsResist(flags.kind) || !flags.resists) return;
  const emptied = new Set();
  for (const button of html.querySelectorAll('button[data-action="applyCondition"][data-on-fail][data-target-index]')) {
    const row = flags.targets?.[Number(button.dataset.targetIndex)] ?? null;
    if (!row || inflictStands({ onFail: true }, resistRecordOn(flags.resists, row))) continue;
    if (button.parentElement) emptied.add(button.parentElement);
    button.remove();
  }
  for (const block of emptied) if (!block.querySelector("[data-action]")) block.remove();
  // **A PASS TAKES NOTHING WHERE THE FAILURE DEALS THE DAMAGE** (07's Rimebind, 02's Shadow
  // Word: Death; the B8a pass): the Apply of a creature whose Test this card recorded as
  // passed is taken off - there is nothing to land - and its record's line says so in
  // words (`showResists`). A failure, and a row with no Test recorded, keep the whole.
  if (flags.noneOnPass === true) {
    const spared = new Set();
    for (const button of html.querySelectorAll('button[data-action="applyDamage"][data-target-index]:not([data-rider])')) {
      const row = flags.targets?.[Number(button.dataset.targetIndex)] ?? null;
      if (!row || !sparedFor(flags, row)) continue;
      if (button.parentElement) spared.add(button.parentElement);
      button.remove();
    }
    for (const block of spared) if (!block.querySelector("[data-action]")) block.remove();
  }
  if (flags.halfOnPass !== true) return;
  for (const button of html.querySelectorAll('button[data-action="applyDamage"][data-target-index]:not([data-rider])')) {
    const index = Number(button.dataset.targetIndex);
    const row = flags.targets?.[index] ?? null;
    const half = row && halvesFor(flags, row) ? (flags.passedByTarget?.[index] ?? null) : null;
    if (!half) continue;
    // And none where 02's Evasion spares the creature (`applyDamageToTargets` lands the same nothing).
    const n = evasionFor(targetActorOf(row), flags, row) ? 0 : Math.max(0, Math.trunc(Number(half.damage)) || 0);
    button.dataset.damage = String(n);
    const strong = button.querySelector("strong");
    if (strong) strong.textContent = String(n);
  }
}

/**
 * **A MOVED ROW'S RESIST NAMES WHO MAKES IT** (the lead on O-868; FIX-2, the R1 review's M1). On a row whose blow Take
 * the Blow moved, a poison coating's or Intimidation's Resist is the Soulwarden's (`resistersOf` reads
 * `rules/soulwarden-talents.mjs#movedResister`), so its button says the Soulwarden's name where it said the creature
 * first struck. Display only: the door reads the card's flags, never this text.
 */
function showMovedResists(message, html) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  for (const button of html.querySelectorAll('button[data-action="resistTest"][data-target-index][data-purpose]')) {
    const movedTo = movedResister(flags, button.dataset.targetIndex, button.dataset.purpose);
    if (!movedTo?.name) continue;
    const was = String(flags.targets?.[Number(button.dataset.targetIndex)]?.name ?? "");
    if (was && button.textContent.includes(was)) button.textContent = button.textContent.replace(was, movedTo.name).trim();
    button.dataset.movedTo = movedTo.uuid;
  }
}

/**
 * **WHAT AN AREA'S TEST CAME TO, ON ITS OWN CARD** (the final review of D-757):
 * *Resist · Plagued Ghoul: Failure (9 vs DC 14)*, in `showResists`' own words,
 * drawn off the card's `areaResult` for every reader - and the Resist button
 * taken off, since the Test is made once and there is nothing left to press.
 * A press on a copy of the card rendered before the record is refused at the
 * door in words (`resistTestFromCard`).
 */
function showAreaResult(message, html) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  if (flags.kind !== "areaTest" || !flags.areaResult) return;
  const line = document.createElement("p");
  line.className = "azeroth-card-line azeroth-card-resisted";
  const label = document.createElement("span");
  label.textContent = game.i18n.localize("AZEROTH.Card.Resist");
  const said = document.createElement("strong");
  said.textContent = game.i18n.format("AZEROTH.Card.ResistOutcome", areaResultWords(flags.areaResult));
  line.append(label, said);
  const block = html.querySelector('[data-purpose="area"]')?.closest(".azeroth-card-actions") ?? null;
  if (block) {
    block.before(line);
    block.remove();
  } else (html.querySelector(".azeroth-card-body") ?? html).append(line);
}

/** The one-press cards whose press is drawn in words once recorded: the press and its lang key. */
const ONCE_PRESSES = Object.freeze({
  necroOffer: Object.freeze({ hordeRise: "AZEROTH.Horde.PressedRise", unendingDead: "AZEROTH.Horde.PressedUnending" }),
  graftTest: Object.freeze({ graftTest: "AZEROTH.GraftRider.Pressed" })
});

/** A one-press card's buttons replaced by the press, in words, once the card records it. */
function showOncePressed(message, html) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const presses = ONCE_PRESSES[flags.kind] ?? null;
  if (!presses) return;
  for (const [press, key] of Object.entries(presses)) {
    if (!flags.pressed?.[press]) continue;
    for (const block of html.querySelectorAll(".azeroth-card-actions")) {
      const said = document.createElement("p");
      said.className = "azeroth-card-line";
      said.textContent = game.i18n.localize(key);
      block.replaceWith(said);
    }
  }
}

/** Whether this client owns the actor a uuid names. A missing one owns nothing. */
function ownsActor(uuid) {
  if (!uuid) return false;
  try {
    return fromUuidSync(uuid)?.isOwner === true;
  } catch {
    return false;
  }
}

/**
 * Every action a chat card may carry, keyed by its `data-action`.
 *
 * Exported so `module/actions.test.mjs` can audit the chat templates against
 * it the way it audits a sheet against its `actions` map. A card button whose
 * action is not a key here warns once in the console and does nothing, which
 * is exactly the silent no-op the audit exists to catch.
 */
export const CARD_ACTIONS = {
  // **THE NECROMANCER'S OFFERS** (02 §7; `templates/chat/necro-offer.hbs`): Claim the Fallen,
  // Unending Dead (and its *let it fall*), a Plague of Undeath ghoul's rising and a lich's return,
  // each judged again at the press (`effects/necromancer-horde.mjs`).
  claimTheFallen: async button => (await import("../effects/necromancer-horde.mjs")).claimFromCard(button),
  unendingDead: async (button, message) => (await import("../effects/necromancer-horde.mjs")).unendingFromCard(button, message),
  hordeRise: async (button, message) => (await import("../effects/necromancer-horde.mjs")).risingFromCard(button, message),
  lichReturn: async button => (await import("../effects/necromancer-horde.mjs")).lichReturnFromCard(button),
  // 07 §17's Grave Ward: the GM rules the grave disturbed, and the opener makes its Test (run 4c-S).
  necroGraveWard: async (button, message) => (await import("../effects/necromancer-spells.mjs")).graveWardFromCard(button, message),
  // And a Necromancer spell's own card (fix run 4-S): Contagion's Dismiss, Spirit Anchor's look, Mark of the Grave's direction.
  necroCard: async (button, message) => (await import("../effects/necromancer-spells.mjs")).necroCardPress(button, message),
  // The Sovereign's spells' presses (D-1240): Look, Broken, Command carried out and the GM's End the audience.
  sovereignCard: async (button, message) => (await import("../effects/sovereign-spells.mjs")).sovereignCardPress(button, message),
  // The Demon Hunter's spells' presses (D-1540): Hunter's Brand's Track and Agonizing Flames' Put out.
  demonHunterCard: async (button, message) => (await import("../effects/demon-hunter-spells.mjs")).dhCardPress(button, message),
  // **02's DEVOUR SOUL** (the Demon Hunter plan's Phase 4a; `templates/chat/dh-offer.hbs`): the death watch's
  // offer, judged again at the press (`effects/demon-hunter-features.mjs#devourFromCard`).
  devourSoul: async (button, message) => (await import("../effects/demon-hunter-features.mjs")).devourFromCard(button, message),
  // **THE WITCH HUNTER'S CARDS** (02 §7; wave 2a-B): the Medallion's Warn an ally and Read the Trail's GM-only Learn the
  // type, each judged again at the press (`effects/witch-hunter-features.mjs#whCardPress`).
  witchHunterCard: async (button, message) => (await import("../effects/witch-hunter-features.mjs")).whCardPress(button, message),
  voidcallerCard: async (button, message) => (await import("../effects/voidcaller-features.mjs")).vcCardPress(button, message),
  // **THE SPELLBREAKER'S CARDS** (02 §7): Arcane Siphon's offer and Control Magic's keep, each judged again at the
  // press (`effects/spellbreaker-features.mjs#sbCardPress`).
  spellbreakerCard: async (button, message) => (await import("../effects/spellbreaker-features.mjs")).sbCardPress(button, message),
  touchEverburn: async (_button,message) => {
    const {touchEverburn}=await import('../effects/everburn-touch.mjs');
    const result=await touchEverburn(message);
    if(!result.ok&&result.reason!=='cancelled')ui.notifications.warn(game.i18n.localize('AZEROTH.Everburn.TouchUnresolved'));
    return result;
  },
  dismissEverburn: async (_button,message) => {
    const {requestEverburnDismiss}=await import('../effects/everburn-dismiss.mjs');
    const result=await requestEverburnDismiss(message);
    if(!result.ok)ui.notifications.warn(game.i18n.localize('AZEROTH.Everburn.Unresolved'));
    return result;
  },
  cannonballSave: (_button,message) => requestCannonballSave(message),
  piccoloSave: (button,message) => requestPiccoloSave(message,Number(button.dataset.index)),
  reviewPiccolo: (button,message) => reviewPiccolo(message,Number(button.dataset.index)),
  jangthrazeUse: (button,message) => useJangthraze(message,Number(button.dataset.index)),
  helmetUse: (button,message) => useHelmet(message,Number(button.dataset.index),button.dataset.itemId),
  helmetSave: (_button,message) => requestHelmetSave(message),
  reviewCannonball: (_button,message) => reviewCannonball(message),
  reviewHelmet: (_button,message) => reviewHelmet(message),
  reviewChainLightningHit: (_button, message) => reviewChainLightningDamage(message),
  reviewAttackReaction: (_button, message) => reviewAttackReactionFromCard(message),
  reviewAttackTransfer: (_button, message) => reviewAttackTransferFromCard(message),
  reviewMindControl: (_button, message) => reviewMindControlFromCard(message),
  mindControlSaves: (_button, message) => mindControlSavesFromCard(message),
  reviewEarthShock: (_button, message) => reviewEarthShockFromCard(message),
  reviewConflagrate: (_button, message) => reviewConflagrate(message),
  reviewBloodPactSpell: (_button, message) => reviewBloodPactSpellCard(message),
  reviewSoulLinkCreation: (_button, message) => reviewSoulLinkCreationCard(message),
  reviewIceBlockCreation: (_button, message) => reviewIceBlockCreationCard(message),
  reviewDispersionCreation: (_button, message) => reviewDispersionCreationCard(message),
  reviewSnarePlacement: (_button, message) => reviewSnarePlacementCard(message),
  resistExplosiveTrap: (button, message) => resistExplosiveTrapCard(button, message),
  applyDamage: (button, message) => applyDamageToTargets(button, message),
  revealAttackDamage: (button, message) => requestAttackApply(message, Number(button.dataset.targetIndex), "reveal"),
  applyHealing: (button, message) => applyHealingToTargets(button, message),
  druidOakskin: async (button, message) => (await import("../effects/druid-rework.mjs")).oakskinFromCard(button, message),
  // 02's Tricks of the Trade (the Rogue rework, 0.20.0): the hit's paid button (`effects/rogue-rework.mjs#rogueCardPress`).
  rogueCard: async (button, message) => (await import("../effects/rogue-rework.mjs")).rogueCardPress(button, message),
  placeArea: (button, message) => placeAreaFromCard(message),
  // D-616: the target's Test with the DC on the button, and the attack a
  // feature makes, both through the dialog.
  resistTest: (button, message) => resistTestFromCard(button, message),
  reviewGadgetResistance: (button, message) => reviewGadgetResistance(message, button.dataset.claimKey),
  overrideGadgetResist: async (button, message) => {
    if (!game.user?.isGM || !resistedGadget(message.flags?.['azeroth-rpg'])) return null;
    const confirmed = await foundry.applications.api.DialogV2.wait({
      window:{title:game.i18n.localize('AZEROTH.Card.GadgetResistOverride')},
      classes:['azeroth','azeroth-gadget-resist-override'],
      content:`<p>${game.i18n.localize('AZEROTH.Card.GadgetResistOverrideHelp')}</p>`,rejectClose:false,
      buttons:[{action:'confirm',label:game.i18n.localize('AZEROTH.Card.GadgetResistOverride'),callback:()=>true},
        {action:'cancel',label:game.i18n.localize('AZEROTH.ChainLightning.Review.Cancel'),default:true,callback:()=>false}]
    });
    if (confirmed !== true || !game.user?.isGM) return null;
    return resistTestFromCard(button,message,{gadgetOverride:true});
  },
  attackFromCard: (button, message) => attackFromCard(button, message),
  // 06 §1's Off-Hand Attack, riding the blow this card records (D-711).
  offHandFromCard: (button, message) => offHandFromCard(button, message),
  // 04's Ravenous: the next claw roll of one Off-Hand Attack (D-1166).
  clawRollFromCard: (button, message) => clawRollFromCard(button, message),
  // An extra attack a talent offers off this blow (04's Flurry, Wide Swing; D-772).
  extraStrike: (button, message) => extraStrikeFromCard(button, message),
  // **THE RANGER'S AND THE ROGUE'S** (D-773): one more attack a kill gives (Killing
  // Spree, Beast Frenzy), half a blow on a second enemy (Blade Flurry), and a
  // Disengaged step off a blow that missed (Elusive).
  killStrike: (button, message) => killStrikeFromCard(button, message),
  blowShare: (button, message) => blowShareFromCard(button, message),
  evade: (button, message) => evadeFromCard(button, message),
  // A bound creature's attack from its owner's feature card (Sic 'Em, D-643).
  boundAttack: (button, message) => boundAttackFromCard(button, message),
  criticalInjury: (button, message) => criticalInjuryFromCard(message),
  sufferInjury: (button, message) => sufferInjuryFromCard(message),
  applySundered: (button, message) => applySunderedFromCard(button, message),
  applyCondition: (button, message) => applyConditionFromCard(button, message),
  // A lasting spell laid on its targets (2026-09-06).
  applySpellEffect: (button, message) => applySpellEffectFromCard(button, message),
  recoverThematicCast: async (_button, message) => {
    const result = await (await import("../effects/thematic-cast-recovery.mjs")).recoverThematicCastCard(message);
    if (!result?.ok) ui.notifications?.warn(game.i18n.localize("AZEROTH.ThematicCast.RecoveryFailed"));
    return result;
  },
  openingCombo: (button, message) => openingComboFromCard(message),
  stabilize: (button, message) => stabilizeFromCard(button),
  // What a creature's ability called up (D-691): the GM presses it and moves
  // the bodies where they belong.
  placeSummon: (button, message) => placeSummonFromCard(message),
  // A Bane laid on ANOTHER creature (06 SS6's Pummel, 08 SS20's Gorehowl and
  // its two kin; D-693). Nothing in this system carried one until now, so
  // every one of those rows printed its sentence and offered no control.
  layBane: (button, message) => layBaneFromCard(button, message),
  // 06 SS6's two defensive Reactions, pressed by the DEFENDER on the attack's
  // own card. Both refuse in words at their door.
  reactBlock: (button, message) => reactionFromCard(button, message, "block"),
  reactParry: (button, message) => reactionFromCard(button, message, "parry"),
  // The other two (D-694), each offered on a card of its own: the Opportunity
  // Attack a departure provoked, pressed by whoever was left; the Readied
  // action, pressed when the table says the trigger fired.
  opportunityAttack: (button, message) => opportunityFromCard(button, message),
  takeReadied: (button, message) => readiedFromCard(button, message),
  // The shared window a find is claimed in (D-721). The card outlives the
  // offer, so the door says *that offer has been settled* rather than raising
  // an empty frame.
  openLootOffer: button => openLootOffer(button.dataset.offerId),
  openAuctionHouse: () => openAuctionHouse(),
  // **THE PRIEST'S AND THE SHAMAN'S** (D-774): what a talent offers on a spell's
  // card after the die (Overload's second firing, Ancestral Knowledge's Mana
  // back), and Ancestral Guidance's heal on a friend beside the shaman.
  talentPress: (button, message) => talentPressFromCard(button, message),
  guidanceHeal: (button, message) => guidanceHealFromCard(button, message),
  // **D-779's** (the lead's class answers of 2026-10-03): a Ward pressed from an
  // incoming card by a priest holding 04's Foresight, and a charge taken from 04's
  // Lightwell for a Half-Action.
  foresightWard: (button, message) => foresightWardFromCard(button, message),
  // 04's Lifeblood (stage 3A): the holder's Reaction, pressed from the offer a blow posted.
  lifeblood: async button => (await import("../effects/chromatic-talents.mjs")).lifebloodFromCard(button),
  // 04's Rewind (stage 3B): the holder's Reaction, pressed from the offer a blow posted.
  rewind: async button => (await import("../effects/chromatic-flights.mjs")).rewindFromCard(button),
  // 04's Vengeful Blood in a one-handed weapon in each hand (D-1017): the knight's Off-Hand Attack
  // as a Reaction, pressed from the offer the blow's Apply posted.
  vengefulRiposte: async button => (await import("../effects/death-knight-talents.mjs")).vengefulRiposteFromCard(button),
  lightwellCharge: (button, message) => lightwellChargeFromCard(button, message),
  // **THE LEGACY BRANCHES'** (B1): 04's Afterimage pressed from the incoming card by
  // the creature struck - *The attack misses* (door 13).
  reactNegate: (button, message) => negateFromCard(button, message),
  // 08 §20's presses that answer an attack on their bearer (D-913).
  reactSignature: (button, message) => signatureAnswerFromCard(button, message),
  // **07 §12's NEVER WAS AND MOMENT'S WARNING** (O-264): a Chronomancer's Reaction spell cast
  // from the incoming card against the row it names, through the cast's own door.
  reactSpell: (button, message) => spellAnswerFromCard(button, message),
  phaseShift: (button, message) => requestPhaseShift(message, Number(button.dataset.targetIndex)),
  // 14's Shield Block and Mograine Shield Wall (O-793): the creature's own row, on this attack.
  shieldAnswer: (button, message) => requestShieldAnswer(message, Number(button.dataset.targetIndex), Number(button.dataset.abilityIndex)),
  dispersionReaction: (button, message) => dispersionReactionFromCard(message, Number(button.dataset.targetIndex)),
  // **AND B3'S**: 06 §10's offer, taken on its prompt by the Dying character's owner
  // (door 10), and a construct's Cutting Gear (the lead, 2026-10-22).
  takeOffer: button => takeOfferFromCard(button),
  cuttingGear: button => cuttingGearFromCard(button),
  seductionRoute: async (_button, message) => (await import("../effects/seduction-route.mjs")).chooseSeductionRoute(message),
  // **A RETIRED HEALING STREAM CARD** (D-2539): a world's chat may still hold a round card posted
  // before the heal became the round's own pulse, and its buttons say so in words rather than
  // reaching an unhandled action.
  restoreTotem: () => retiredHealingStreamCard(),
  chooseStarfall: async (_button, message) => (await import("../applications/starfall.mjs")).chooseStarfall(message),
  reviewTotem: () => retiredHealingStreamCard(),
  seductionEndHarm: async (_button, message) => (await import("../effects/seduction-end.mjs")).chooseEndSeductionForHarm(message),
  devourMagic: async (_button, message) => (await import("../effects/devour-magic-use.mjs")).chooseDevourMagic(message)
};

/**
 * **06 §10's OFFER, TAKEN FROM ITS PROMPT** (the Legacy branches' door 10): the creature
 * the prompt names, through the offer's own door (`effects/spirit-realm.mjs#takeOffer`),
 * which judges again whether the offer stands and whose turn it is.
 *
 * @param {HTMLElement} button
 */
async function takeOfferFromCard(button) {
  const actor = button.dataset.actorUuid ? await fromUuid(button.dataset.actorUuid) : null;
  if (actor?.documentName !== "Actor") {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.ActorGone"));
    return null;
  }
  return takeOffer(actor);
}

/**
 * **CUTTING GEAR, PRESSED FROM ITS PROMPT** (the lead, 2026-10-22): the construct the
 * prompt names and the Entangled it named, through the one door
 * (`effects/legacy-uses.mjs#useCuttingGear`), which judges again.
 *
 * @param {HTMLElement} button
 */
async function cuttingGearFromCard(button) {
  const actor = button.dataset.actorUuid ? await fromUuid(button.dataset.actorUuid) : null;
  if (actor?.documentName !== "Actor") {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.ActorGone"));
    return null;
  }
  return useCuttingGear(actor, { effectId: button.dataset.effectId ?? null });
}

/**
 * **A HIT TURNED INTO A MISS, PRESSED FROM ITS CARD** (04's Afterimage: *As a
 * Reaction when an attack hits you, spend 6 Rage. The attack misses*; the Legacy
 * branches' door 13): the creature the row names - owned here, the row's own
 * audience (`data-reaction-owner`) - uses the feature through its own door, which
 * judges the use, the Reaction and the Rage again, negates the blow on this card
 * and withdraws everything it laid (`workflows.useFeature`'s `answers`).
 */
async function negateFromCard(button, message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const index = Number(button.dataset.targetIndex);
  const row = Number.isInteger(index) ? (flags.targets?.[index] ?? null) : null;
  const defender = row ? targetActorOf(row) : null;
  if (!defender) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.TargetGone"));
    return null;
  }
  if (!defender.isOwner) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Reaction.Refuse.NotYours", { name: defender.name }));
    return null;
  }
  const feature = defender.items.get(button.dataset.featureId ?? "") ?? null;
  // **A SIGNATURE'S PRESS** (08 §20's Step Aside, D-912): the row names the press, and the
  // press's own door judges the use, the Reaction and the gate again and negates this row.
  if (button.dataset.press && feature && feature.type !== "feature") {
    return game.system.azeroth.workflows.useSignature({ actor: defender, item: feature, press: button.dataset.press, answers: { messageId: message.id, index } });
  }
  if (feature?.type !== "feature") {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.TargetGone"));
    return null;
  }
  return useFeatureWithDialog(defender, feature, null, { answers: { messageId: message.id, index } });
}

/**
 * **A SIGNATURE PRESS ANSWERING THE ATTACK ON THIS ROW** (08 §20's Uther's Stand and The
 * Wyrm's Roar; D-913): the creature the row names - owned here, the row's own audience -
 * presses the item's run through `workflows.useSignature`, which judges the card, the
 * gate, the use and the Reaction again.
 */
async function signatureAnswerFromCard(button, message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const index = Number(button.dataset.targetIndex);
  const row = Number.isInteger(index) ? (flags.targets?.[index] ?? null) : null;
  const defender = row ? targetActorOf(row) : null;
  if (!defender) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.TargetGone"));
    return null;
  }
  if (!defender.isOwner) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Reaction.Refuse.NotYours", { name: defender.name }));
    return null;
  }
  const item = defender.items.get(button.dataset.itemId ?? "") ?? null;
  if (!item || !button.dataset.press) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.TargetGone"));
    return null;
  }
  return game.system.azeroth.workflows.useSignature({ actor: defender, item, press: button.dataset.press, answers: { messageId: message.id, index } });
}

/**
 * **A REACTION SPELL CAST AGAINST THE ATTACK ON THIS ROW** (07 §12's Never Was: *Cast when an
 * attack hits a creature you can see*; Moment's Warning: *Cast when a creature you can see is
 * attacked*; O-264): the caster this client presses for (`effects/sand-answers.mjs
 * #answeringCaster`) casts the spell through the roll dialog and `castSpell`, handed the card's
 * row as `answers` - `castSpell` judges the row again before anything is paid, and lands what the
 * spell does on a success. The row's creature is the spell's target.
 */
async function spellAnswerFromCard(button, message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const index = Number(button.dataset.targetIndex);
  const row = Number.isInteger(index) ? (flags.targets?.[index] ?? null) : null;
  if (!row || !targetActorOf(row)) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.TargetGone"));
    return null;
  }
  const identifier = button.dataset.spellIdentifier ?? "";
  const { answerSpellsOf, answeringCaster } = await import("../effects/sand-answers.mjs");
  const caster = answeringCaster(identifier);
  if (!caster) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.SandAnswer.NoCaster"));
    return null;
  }
  const spell = answerSpellsOf(caster).find(s => (s.item.system?.identifier || s.item.name.slugify()) === identifier)?.item ?? null;
  if (!spell) return null;
  const answers = { messageId: message.id, index };
  const { castWithDialog } = await import("../applications/actions.mjs");
  return castWithDialog(caster, spell, null, {
    targets: [row],
    run: opts => game.system.azeroth.workflows.castSpell({ ...opts, answers })
  });
}

/**
 * **THE PRIESTS THIS CLIENT MAY PRESS A FORESIGHT WARD FOR** (04's Foresight; the
 * lead, 2026-10-03, on O-181: *"Yes"*; D-779): owned characters holding 02's Ward
 * and the talent, sorted so a choice never wobbles.
 *
 * @returns {Actor[]}
 */
function foresightPriests() {
  return (game.actors?.contents ?? [])
    .filter(a => a.type === "character" && a.isOwner && a.hasFeature?.("Ward") && foresightFor(a.takenTalents?.() ?? []))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/**
 * **A WARD PRESSED FROM THE INCOMING CARD** (04's Foresight: *You may spend a
 * Reaction to use your Ward class feature after an attack is rolled*; the lead,
 * 2026-10-03, on O-181: *"Yes"*; D-779): the priest - the token this user
 * controls, else their own character, else the only priest they own - uses 02's
 * Ward on the creature this row names, through the feature's own door, which
 * pays, lays the Ward and answers this blow (`effects/wards.mjs#layWard`).
 */
async function foresightWardFromCard(button, message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const index = Number(button.dataset.targetIndex);
  const row = Number.isInteger(index) ? (flags.targets?.[index] ?? null) : null;
  if (!row || !targetActorOf(row)) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.TargetGone"));
    return null;
  }
  const priests = foresightPriests();
  const controlled = (canvas.tokens?.controlled ?? []).map(t => t.actor).filter(Boolean);
  const priest = priests.find(p => controlled.some(c => c.id === p.id))
    ?? priests.find(p => p.id === game.user.character?.id)
    ?? (priests.length === 1 ? priests[0] : null);
  if (!priest) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Foresight.NoPriest"));
    return null;
  }
  const ward = priest.items.find(i => i.type === "feature" && i.name === "Ward") ?? null;
  if (!ward) return null;
  if (foresightAdmission({ priest, target: targetActorOf(row), answers: { messageId: message.id, index } })) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Foresight.CannotAnswer"));
    return null;
  }
  return useFeatureWithDialog(priest, ward, null, { targets: [row], foresight: { messageId: message.id, index } });
}

/**
 * **A CHARGE TAKEN FROM 04's LIGHTWELL** (the lead, 2026-10-03, on O-184: *"Other
 * players spend a half-action to expend a charge."*; D-779): the one token this
 * user controls, standing in the font, a friend of the priest's (the priest
 * included, D-755), with a Half-Action left - all judged before anything is spent
 * (`rules/class-answers.mjs#lightwellRefusal`). The charge is claimed on the card
 * first (`claimCardPress`'s `charge`), then the Half-Action is spent, then the
 * priest's tier is restored through the one healing door.
 */
async function lightwellChargeFromCard(button, message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const well = flags.lightwell ?? null;
  if (!well) return null;
  const controlled = canvas.tokens?.controlled ?? [];
  const token = controlled.length === 1 ? controlled[0] : null;
  const taker = token?.actor ?? null;
  let priest = null;
  try {
    priest = well.by ? fromUuidSync(well.by) : null;
  } catch {
    priest = null;
  }
  const scene = game.scenes?.get(well.sceneId) ?? null;
  const region = scene?.regions?.get(well.regionId) ?? null;
  let inside = false;
  try {
    inside = Boolean(region && token && token.document?.parent?.id === scene.id && token.document.testInsideRegion(region));
  } catch {
    inside = false;
  }
  const refused = lightwellRefusal({
    takers: controlled.length, standing: Boolean(region), taken: Math.trunc(Number(flags.lightwellTaken)) || 0, charges: well.charges,
    now: Number(game.time?.worldTime) || 0, expires: Number.isFinite(Number(well.expires)) ? Number(well.expires) : Infinity,
    inside, friendly: priest?.documentName === "Actor" && Boolean(taker) && allyOf(priest, taker)
  });
  if (refused) {
    ui.notifications?.warn(game.i18n.format(refused, { name: taker?.name ?? "", feet: LIGHTWELL.feet }));
    return null;
  }
  if (!taker.isOwner) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Reaction.Refuse.NotYours", { name: taker.name }));
    return null;
  }
  // **THE UNDEAD JUDGEMENT FIRST** (the F2 review's should-fix 7; D-946): a Death Knight is healed
  // by nothing another creature does but a Death spell, so a charge pressed by one is refused in
  // words before the charge is claimed or the Half-Action spent. The Priest is the giver, or -
  // the Priest gone - another creature this card cannot name.
  const wellGiver = priest?.documentName === "Actor" ? priest : null;
  const undeadRefused = taker._undeadHealingRefusal?.({ from: wellGiver, givenBy: wellGiver ? null : "other" }) ?? null;
  if (undeadRefused) {
    ui.notifications?.warn(game.i18n.format(HEALING_REFUSAL_WORDS[undeadRefused], { name: taker.name, from: wellGiver?.name ?? "" }));
    return null;
  }
  const short = game.system.azeroth.workflows.turnBudgetRefusal(taker, LIGHTWELL.action);
  if (short) {
    ui.notifications?.warn(game.i18n.format(short.reason, short.params ?? {}));
    return null;
  }
  const claimed = await claimCardPress(message, { kind: "charge", uuid: taker.uuid, allowed: well.charges });
  if (!claimed.ok) {
    ui.notifications?.warn(game.i18n.format(claimed.reason ?? "AZEROTH.Lightwell.Spent", { name: taker.name }));
    return null;
  }
  if (!(await game.system.azeroth.workflows.spendTurnBudget(taker, LIGHTWELL.action))) return null;
  const before = taker.system?.health?.value ?? 0;
  await taker.applyHealing(Math.max(1, Math.trunc(Number(well.heal)) || 1), { from: wellGiver, givenBy: wellGiver ? null : "other", feature: true, featureName: LIGHTWELL.talent });
  const left = Math.max(0, (Math.trunc(Number(well.charges)) || 0) - ((Math.trunc(Number(message.flags?.["azeroth-rpg"]?.lightwellTaken)) || 0)));
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: taker }),
    content: `<p class="azeroth-drain">${game.i18n.format("AZEROTH.Lightwell.Taken", { name: taker.name, n: Math.max(0, (taker.system?.health?.value ?? before) - before), left })}</p>`,
    flags: { "azeroth-rpg": { kind: "lightwellCharge" } }
  });
}

/**
 * **AN AREA'S RECORD WITH 07's BARRIER'S WARD ON THE CREATURES CHOSEN** (D-779):
 * the card's `remains` row laid beside whatever the spell's own area carries, the
 * area made a rider-bearing one where it carried none.
 *
 * @param {object|null} areaTick  the card's
 * @param {object|null} chosenWard  `rules/class-answers.mjs#chosenWardRemains`'
 */
function withChosenWard(areaTick, chosenWard) {
  if (!chosenWard) return areaTick;
  const base = hasAreaTick(areaTick) ? foundry.utils.deepClone(areaTick) : { ...emptyAreaTick(), who: "creature" };
  base.remains = [...(base.remains ?? []), foundry.utils.deepClone(chosenWard)];
  return base;
}

/** A retired Healing Stream round card's button (D-2539): words, and nothing written. */
function retiredHealingStreamCard() {
  ui.notifications?.info(game.i18n.localize("AZEROTH.HealingStream.Retired"));
  return null;
}

async function onCardAction(event, message) {
  event.preventDefault();
  const button = event.currentTarget;
  const handler = CARD_ACTIONS[button.dataset.action];
  if (!handler) {
    console.warn(`azeroth-rpg | unhandled chat card action: ${button.dataset.action}`);
    return;
  }
  return handler(button, message);
}

/**
 * Roll the Critical Injury an attack earned.
 *
 * 06 §8: a Critical Injury happens on a natural 20 on an attack, and on
 * reaching 0 Health. The card offers the button only in the first case - the
 * second arrives through damage, not through a roll - and the LOCATION COMES
 * OFF THE CARD, because it was chosen before the attack (D-411) and the table
 * drawn depends on it.
 *
 * The workflow existed and had tests from the day it was written; nothing had
 * ever called it.
 */
async function criticalInjuryFromCard(message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  // **A HIT TURNED INTO A MISS INFLICTS NO CRITICAL INJURY** (door 13, the B1 review):
  // the injury is the card's first target's, so a Parry that held or Afterimage on
  // row 0 refuses it in words, before anything is claimed or rolled.
  if (flags.targets?.[0] && refuseWithdrawn(message, 0, "AZEROTH.Miss.InjuryWithdrawn")) return;
  // The injury is the TARGET's, never the attacker's (the lead, 2026-09-06):
  // the card's first target, else the controlled tokens, and only with
  // nobody named the speaker - the case of a card rolled with no target.
  const injured = flags.targets?.[0] ? targetActorOf(flags.targets[0]) : null;
  const controlled = (canvas.tokens?.controlled ?? []).map(t => t.actor).filter(Boolean);
  const actors = injured ? [injured] : (controlled.length ? controlled : [ChatMessage.getSpeakerActor(message.speaker)].filter(Boolean));
  if (!actors.length) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.NoTargets"));
    return;
  }
  // **A SPELL'S CRITICAL INJURY** (04's Shatter at rank 2, D-775): the card's one
  // press, recorded on the card before anything is rolled (`claimCardPress`), so a
  // second press - here or on another client - rolls nothing and gives no Mana.
  const spellCard = flags.kind === "spell" && Boolean(flags.spellCritical);
  if (spellCard) {
    const claimed = await claimCardPress(message, { kind: "once", press: "spellCritical" });
    if (!claimed.ok) {
      ui.notifications?.warn(game.i18n.format(claimed.reason ?? "AZEROTH.TalentLine.Pressed", { name: flags.spellName ?? "" }));
      return;
    }
  }
  // 04's Ruin no longer touches a Critical Injury (the class talent audit, D-1891: *a natural 19
  // or 20 ... deals additional damage*), so the card rolls one die as any card does.
  // **08 §20's KINGSLAYER** (Garona's Leathers: *A Boss cannot ignore a Critical Injury
  // a Rogue wearing it inflicts with an attack made while hidden from that Boss*; D-911):
  // the attack card's own record of the moment - `hiddenAtRoll` - and the attacker's
  // Signature, gated at its sheet (`signatureEffects().bossCannotIgnore`).
  const striker = flags.kind === "attack" && flags.parry !== true ? ChatMessage.getSpeakerActor(message.speaker) : null;
  const kingslayer = flags.hiddenAtRoll === true ? (striker?.system?.signatureEffects?.bossCannotIgnore ?? [])[0] ?? null : null;
  for (const actor of actors) {
    await game.system.azeroth.workflows.rollCriticalInjury({ actor, location: flags.location ?? "body", unignorable: kingslayer });
  }
}

/**
 * Place the spell's area of effect on the canvas.
 *
 * The card carries the spell's id rather than its target line, so the area is
 * re-read from the item. A card is a record of a cast, and reparsing the text
 * off the card would mean two places that know 07 §9's grammar.
 */
async function placeAreaFromCard(message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  if(["goblin-land-mine","thermite-stick","smoke-bomb","blasting-charge","sappers-satchel"].includes(flags.equipmentExplosive?.key)||flags.equipmentExplosivePending)return null;
  if(flags.identifier==='everburn'&&flags.everburnDismissed===true)return null;
  if (flags.kind === "feature" && flags.featureKey === "snare"
    && (flags.snarePlacement != null || flags.snareTrigger != null)) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Snare.PlacementRefused"));
    return null;
  }
  // WHOEVER HOLDS THE CAST, which is not always the speaker (the review, S3).
  const actor = casterOf(message);
  // A spell's card names the spell; a feature's card names the feature
  // item (D-616), whose area is in 07 §9's phrasing on the item itself.
  const item = actor?.items?.get(flags.spellId ?? flags.itemId)
    ?? (flags.spellUuid ? await fromUuid(flags.spellUuid) : null);
  // Creature abilities live on the actor, not as embedded feature Items.
  // Re-read the exact row the card used before opening the existing picker.
  const abilityRow = flags.kind === "ability" && ["creatureAbilities", "bossActions"].includes(flags.list)
    ? actor?.system?.[flags.list]?.[flags.index] : null;
  const abilityAreaText = abilityRow && abilityKeyOf(abilityRow.name) === flags.featureKey
    ? (abilityRow.automation?.area || CREATURE_PRESENTATION_AREAS[flags.featureKey] || null) : null;

  if (!item && !abilityAreaText) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Area.SpellGone"));
    return;
  }
  // **A FAILED CASTING TEST PLACES NOTHING** (07 §8: *A failed Casting Test
  // costs the Mana and nothing else. The spell does not go off*). The review's
  // N1 refused a failed SUSTAINED spell, which wrote no Sustain and whose
  // outline would answer to nothing; **the lead, 2026-09-26: "Refuse Place area
  // on any failed cast"** - an Instant too, whose outline struck nobody and
  // which the animation layer already refused to draw (D-724). Refused in
  // words, before the Sustain's own check, whatever the spell's span.
  // A casting Use's card says so too (04's Firestorm burns *On success*; D-775).
  if ((flags.kind === "spell" || flags.kind === "feature" || flags.kind === "ability") && flags.success === false) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Area.FailedCast", { name: flags.spellName ?? abilityRow?.name ?? item?.name ?? flags.title }));
    return null;
  }
  if (flags.spellRelayAttemptTicket && !flags.spellRelayPlacement) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Area.NoArea"));
    return null;
  }
  // **A SUSTAIN THAT HAS ENDED PLACES NOTHING** (D-756). The card outlives the
  // cast: dropped, out-paid, over the limit or ended by a Critical Injury, the
  // spell is gone and an area placed now would stand for nothing - and the
  // active GM's sweep would delete it the moment it landed.
  if (flags.sustained === true && !castHeld(actor, flags.cast)) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Area.NotSustained", { name: flags.spellName ?? item.name }));
    return null;
  }
  // **ONE AREA A CAST** (the final review of D-757): a second press placed a
  // second Region carrying the same cast, and a creature walking through both
  // was struck by one spell twice. While that cast's Region stands on any
  // scene the card places nothing more, and says so. A timed area taken off by
  // hand may be put down again; **a sustained one may not, because taking it
  // off ENDS the Sustain** (D-760), and the refusal says that rather than
  // inviting the reader to end their own spell to move it.
  if ((flags.kind === "spell" || flags.kind === "feature") && castPlaced(flags.cast)) {
    const already = flags.sustained === true ? "AZEROTH.Area.AlreadyPlacedSustained" : "AZEROTH.Area.AlreadyPlaced";
    ui.notifications?.warn(game.i18n.format(already, { name: flags.spellName ?? item.name }));
    return null;
  }
  // **FROM THE CASTER'S OWN TOKEN, OR FROM NONE** (D-724, D-726). The card
  // recorded which token cast it; a card made before that recorded nothing,
  // and one cast on another scene names a token this board does not hold.
  // All three are answered the same way, by the rule the card itself was
  // recorded with, run over the caster's tokens here and now - and where that
  // names nobody the area takes the steps of a caster with no token (D-723).
  // `guessToken: false` is the point: the door used to fall back to whatever
  // token was SELECTED, which could be anybody's.
  const token = casterTokenOf(flags.source ?? null, actor);
  // **AN AREA AIMED FROM A CONSTRUCT** (04's Cluster Rockets: *One of your
  // constructs fires at a point within 60 feet of it*; the Legacy branches' door 6):
  // the point is held to the feet from the construct the Use named, and refused in
  // words past them - and a construct no longer standing on this board aims nothing.
  let aimAccept = null;
  const abilityRange = abilityAreaText ? creatureAreaRange(abilityRow) : null;
  if (abilityRange !== null) {
    if (!token) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.Construct.AimGone", { name: actor?.name ?? "", feature: abilityRow.name }));
      return null;
    }
    aimAccept = point => {
      const apart = feetToPoint(token, point);
      if (apart !== null && apart <= abilityRange) return true;
      ui.notifications?.warn(game.i18n.format("AZEROTH.Construct.AimTooFar", { name: actor.name, feet: abilityRange }));
      return false;
    };
  }
  // **A SPELL'S AREA IS PLACED INSIDE ITS RANGE** (07 §9: *Distances are in feet and measured
  // from the caster*; O-288, D-893): a radius, line or cube set at a point is held to the
  // Range from the caster's own token, and a point past it is refused in words while the
  // pick waits on. An area about the caster, a cone and a token-less caster are not judged.
  // A feature's area is held to the distance its own words place it at (02's Hurricane and
  // Earthquake: *a 20-foot area within 60 feet*; `rules/range.mjs#rangeInText`'s `point`).
  if (!aimAccept && (flags.kind === "spell" || flags.kind === "feature") && token && item?.system) {
    const placed = flags.kind === "feature" ? rangeInText(item.system.description ?? "") : null;
    const reach = flags.kind === "feature"
      ? (placed?.kind === "point" ? { kind: "feet", feet: placed.distance } : { kind: "none", feet: null })
      // 02 §7's Far-reaching doubles the range a point is held to (the card's `empower` record).
      : farReach(readRange(item.system.range), flags.empower?.farReaching === true);
    // The one point rule (`canvas/range.mjs#pointAccept`), which a point the cast recorded before
    // its payment is held to as well (`placeItemArea`'s recorded branch; stage 11, D-906).
    if (flags.kind === "feature" || judgesPoint(item.system.target)) aimAccept = pointAccept(token, reach, item.name);
  }
  if (flags.kind === "feature" && flags.aimFrom?.tokenUuid) {
    const from = fromUuidSync(flags.aimFrom.tokenUuid);
    if (!from || from.parent?.id !== canvas?.scene?.id) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.Construct.AimGone", { name: flags.aimFrom.name ?? "", feature: item.name }));
      return null;
    }
    const feet = Math.max(0, Number(flags.aimFrom.feet) || 0);
    aimAccept = point => {
      const apart = feetToPoint(from, point);
      if (apart !== null && apart <= feet) return true;
      ui.notifications?.warn(game.i18n.format("AZEROTH.Construct.AimTooFar", { name: flags.aimFrom.name ?? "", feet }));
      return false;
    };
  }
  // **CAST INTO A STARFALL, OR ONTO A STARWEAVE** (07 §11; the spell audit, D-1710): Starweave's
  // point must lie in a Starfall the caster is sustaining, Skyfall's in the caster's own live
  // Starweave - refused in words while the pick waits on, on top of the Range's own rule.
  const castInto = castIntoAim(actor, item, globalThis.canvas?.scene ?? null);
  if (castInto) {
    const within = aimAccept;
    aimAccept = point => (within ? within(point) : true) && castInto(point);
  }
  // **04's ANCHOR THE CIRCLE** (*You may center your Ley Circle on yourself as you cast it*; agent SB-B): asked through
  // the one chooser before the pick; a dismissed chooser places nothing. Asked ONLY of a caster who holds the talent
  // (read synchronously first), so every other card reaches its pick with nothing waited on (the D-808 run).
  const anchor = flags.kind === "spell" && flags.identifier === "ley-circle" && actor && sbCircleTalents(actor).anchor ? await sbAnchorPick(actor, item) : false;
  if (anchor === null) return null;
  const region = await placeItemArea({
    item, actor, token, guessToken: false, anchor,
    ...(abilityAreaText ? { areaText: abilityAreaText, name: abilityRow.name } : {}),
    ...(flags.kind === "feature" && flags.featureKey === "snare" ? { createArea: options => placeSnareFromCard(message, options) } : {}),
    ...(aimAccept ? { accept: aimAccept } : {}),
    // A talent's wider circle (D-756): Consecrated Ground's rank 2.
    widenFt: Number(flags.widen) || 0,
    // And a talent's longer cone (D-775): Cone of Cold's 5 feet a rank.
    lengthenFt: Number(flags.lengthen) || 0,
    // **TIME TRAP'S GLYPH** (07 §12: *a radius of 5 feet times your Intelligence modifier*; the
    // sweep's stage 2, D-891): the area the cast worked out and the card prints, never the Target
    // line's one space, which is what the door laid before.
    ...(flags.kind === "spell" && flags.area && isIntScaled(item?.system?.effect ?? "") ? { areaShape: flags.area } : {}),
    // **AND A NECROMANCER SPELL'S AREA THE CARD WORKED OUT** (07 §17's Bone Bridge, *A span up to 30 ft
    // long*, a line 5 feet wide; Unholy Renewal's point; run 4c-S), which the Target line names no shape for.
    ...(flags.kind === "spell" && flags.necroSpell && flags.area ? { areaShape: flags.area } : {}),
    // Relay records the selected alternate origin and facing before the Test.
    // The Region uses it verbatim and retains the card's real caster token.
    placementOverride: flags.spellRelayPlacement ?? null,
    // **MINDSTATIC'S AND HEAT MIRAGE'S POINT** (O-314): picked before the payment and recorded on
    // the card, so the Region goes where the boundary and the image stand, with no second click.
    ...(flags.kind === "spell" && flags.areaAt ? { atPoint: flags.areaAt } : {}),
    // Which cast placed it (D-724), and what it answers to (D-756): the Region
    // answers to the card and to the Sustain, and nothing is written back onto
    // the card.
    flags: regionFlagsFromCard(message, actor, item)
  });
  // **A CURE LAID OVER GROUND** (07's Restoration, Scour and Deliverance; D12 Phase 6): at
  // the moment the area is placed, every poison and disease on the creatures inside
  // ends (Deliverance only on the willing, and it leaves the caster Fatigued).
  if (region && flags.kind === "spell" && flags.success !== false && ["Restoration", "Scour", "Deliverance"].includes(item?.name)) {
    try {
      const { cureAreaOnPlace } = await import("../effects/cures.mjs");
      await cureAreaOnPlace(region, actor, item.name);
    } catch (error) {
      console.warn("azeroth-rpg | area cure", error);
    }
  }
  // **04's TYPHOON** (*Your Hurricane class feature also pushes everything in its
  // area 10 feet per rank*; D-778; the lead, 2026-10-03, on O-158: *"Yes."* to *away
  // from the area's centre*): once the area stands, every creature in it is moved
  // away from its centre through the forced-movement door - a displacement, never
  // metered and never an Opportunity Attack - on the GM's client where this one does
  // not own the token. *Everything* is read as written: a druid standing in their
  // own Hurricane is pushed with the rest.
  const push = flags.kind === "feature" && region ? cleanForced({ on: "turn", ...(flags.push ?? {}) }) : null;
  if (push && push.feet > 0) {
    const results = await forceFromRegion({ region, feet: push.feet, toward: "away", by: actor });
    const words = results.map(r => forcedWords(r, { toward: "away", source: flags.push.by ?? "" }));
    ui.notifications?.info(words.length
      ? game.i18n.format("AZEROTH.Forced.AreaPushed", { names: words.join(" "), talent: flags.push.by ?? "" })
      : game.i18n.format("AZEROTH.Forced.AreaEmpty", { talent: flags.push.by ?? "" }));
  }
  return region;
}

/**
 * **WHAT A REGION PLACED FROM A SPELL'S CARD CARRIES** (D-724, D-756), under
 * `flags.azeroth-rpg`:
 *
 * - `cast`, `messageId`, `identifier`, `source` - which cast placed it, from
 *   which card, and from the caster's own token (D-724); the animation layer's
 *   loops read the first and the third (D-729).
 * - `caster` - the uuid of whoever holds the Sustain, as `castSpell` recorded
 *   it on the card (the review, S3), else the actor handed in: a world actor
 *   cast from the sidebar while an unlinked token speaks for it holds the
 *   Sustain on the WORLD actor, and the speaker is the token's copy.
 * - `sustained` - whether the cast wrote a Sustain entry. The active GM's sweep
 *   (`canvas/sustained-areas.mjs`) deletes the Region when that entry goes,
 *   and a Region taken off by hand ends that entry (D-760).
 * - `areaTick` - the tick as it stood at the cast, **only where the Casting
 *   Test succeeded**. The card's own door places nothing for a failed cast
 *   (the lead, 2026-09-26); a record built off one by another hand strikes
 *   nobody.
 * - `areaGround` - whether the spell makes its area Difficult ground, off 07's
 *   own sentences (`rules/area-ground.mjs`, D-757); null where the Casting Test
 *   failed, like the tick.
 * - `ground`, `widen` - what a talent lays on the area (Consecrated Ground's
 *   Difficult ground) and how many feet it widened the circle. The reconciler
 *   (`canvas/sustained-areas.mjs#reconcileGround`) lays the behavior.
 * - `dc`, `sl` - the caster's Spell DC the area's Tests are made against, and
 *   the cast's Success Level (Rain of Chaos: *At SL 3 or better*).
 * - `spell` - the name, school and tier the tick's standing bonuses are keyed
 *   by, since a compendium spell cannot be read back synchronously, and the
 *   picture a rider it lays wears.
 * - `lasts` - a timed spell's span in rounds, or null.
 * - `placedAt` - the fight, round and TURN it went down in, and the world's
 *   time, from which a timed area's minute is counted to the same point in
 *   the order ten rounds on (`area-ticks.mjs#areaLapsed`, the review's N3).
 *
 * @param {ChatMessage} message  the spell's card
 * @param {Actor|null} actor     its speaker
 * @param {Item|null} item       the spell
 * @returns {object}
 */
/**
 * **WHAT A PLACED AREA KEEPS OF 02 §7's EMPOWER BENEFITS** (the 4a review's MUST-FIX 2 and 3):
 * `potent` and `potentStruck` (`rules/essence.mjs#potentAreaSeed` over the card's rows, where the
 * cast struck on its own), and `binding {spent}` (each creature whose Resist the card records).
 * Nothing where the Casting Test failed.
 *
 * @param {object} flags  the spell card's flags
 * @returns {object}
 */
function empowerAreaFlags(flags = {}) {
  const empower = flags.empower ?? null;
  if (!empower || flags.success === false) return {};
  const out = {};
  if (Number(empower.potent) > 0) {
    // A card written before the seed (4a's `potentOnArea`) struck nobody on its own.
    const strikes = empower.potentOnArea === true ? false : empower.strikes === true;
    const rows = Array.isArray(flags.targets) ? flags.targets : [];
    const verdicts = Array.isArray(flags.eachTarget) ? rows.map((_, i) => flags.eachTarget[i]?.success ?? null) : null;
    out.potent = Math.trunc(Number(empower.potent));
    out.potentStruck = potentAreaSeed({ strikes, success: flags.success, targets: rows.map(t => targetActorOf(t)?.uuid ?? null), verdicts });
    // Once per CAST (the lead, on the 4c review's Q4: *"4 - per cast"*; D-1100): an area put down again
    // carries every creature an earlier area of this cast already rose for (`markArea`'s card record).
    out.potentStruck = [...new Set([...out.potentStruck, ...(Array.isArray(flags.potentStruckCast) ? flags.potentStruckCast : [])])];
  }
  if (empower.binding === true) {
    const spent = [];
    for (const record of orderedResists(flags.resists)) {
      const uuid = resisterOf(record)?.actor?.uuid ?? null;
      if (uuid && !spent.includes(uuid)) spent.push(uuid);
    }
    out.binding = { spent };
  }
  return out;
}

/**
 * **WHAT A PLACED AREA KEEPS FOR THE CREATURES STANDING IN IT** (the lead's playtest of Rain of
 * Chaos): `placeTest {check, covered}` off the spell's own effect (`rules/area-place.mjs
 * #placeTestPlan`), where `covered` is every creature the card was cast at, which its own Resist
 * rows and Apply already handle. Nothing for a feature's card, a failed or sustained cast, or a
 * spell whose Test is not the damage-only shape.
 *
 * @param {object} flags  the spell card's flags
 * @param {Item|null} item  the spell
 * @returns {object}
 */
function placeTestFlags(flags = {}, item = null) {
  const sys = item?.system ?? {};
  const rows = Array.isArray(flags.targets) ? flags.targets : [];
  const plan = placeTestPlan({
    kind: flags.kind ?? null, success: flags.success ?? null, sustained: flags.sustained === true,
    instant: sys.duration?.kind === "instant", effect: sys.effect ?? "", bypass: sys.damage?.bypass === true,
    covered: rows.map(t => targetActorOf(t)?.uuid ?? null)
  });
  return plan ? { placeTest: plan } : {};
}

export function regionFlagsFromCard(message, actor, item) {
  const flags = message?.flags?.["azeroth-rpg"] ?? {};
  const token = casterTokenOf(flags.source ?? null, actor);
  const source = token ? { sceneId: token.parent?.id ?? null, tokenId: token.id } : null;
  const fight = actor?.activeFight?.() ?? null;
  const sys = item?.system ?? {};
  return {
    cast: flags.cast ?? null,
    messageId: message?.id ?? null,
    ...endTurnDamageStamp(flags,'area'),
    ...(flags.success===true&&flags.chosenHealingBonuses?.length?{signatureHealingCast:flags.cast}:{}),
    ...(flags.success===true&&flags.chosenSignatureBonuses?.length?{signatureDamageCast:flags.cast,signatureDamageSpellUuid:flags.spellUuid??item?.uuid??null}:{}),
    identifier: flags.identifier ?? null,
    source,
    caster: flags.caster ?? actor?.uuid ?? null,
    // **WHICH FEATURE PLACED IT** (the Legacy branches' door 2): the key the feature's
    // card names, and only where its Use did not fail - so a Region that carries one
    // is itself the proof the Use landed, and a loop standing on it needs no card.
    ...((flags.kind === "feature" || flags.kind === "ability") && typeof flags.featureKey === "string" && flags.featureKey && flags.success !== false
      ? { featureKey: flags.featureKey } : {}),
    sustained: flags.sustained === true,
    // **WHAT A BREATH BREATHED** (02's Chromatic Champion; stage 2B): the state its cone's
    // `region` cue is chosen by (`rules/animation-table.mjs#breathState`).
    ...(flags.success !== false && flags.breath?.school ? { breathState: breathStateOf(flags.breath) } : {}),
    // **AND 07's BARRIER'S WARD ON THE CREATURES CHOSEN** (D-779; the lead, 2026-10-03,
    // on O-182: *"Yes"*): a rider for the creatures the cast named, laid by the aura
    // door while each stays inside (`rules/class-answers.mjs#chosenWardRemains`).
    // **AND THE SCHOOL NAMED AT THE CAST, ON THE AREA** (07's Ley Circle; slice SB-C): its ally Ward is against that
    // school (`named-school.mjs#namedAreaTick`), and an enemy's price reads it off the Region.
    // 04's Deep Wards on Ley Circle (agent SB-B): the caster's talent raises the named Ward.
    areaTick: flags.success === false ? null : withChosenWard(flags.areaTick ?? null, flags.chosenWard ?? null),
    // The named school, where the cast named one, overrides the row just above (kept whole so the census anchors on it).
    ...(flags.success !== false && cleanNamedSchool(flags[NAMED_SCHOOL_FLAG] ?? null)
      ? { areaTick: namedAreaTick(withChosenWard(flags.areaTick ?? null, flags.chosenWard ?? null), flags[NAMED_SCHOOL_FLAG] ?? null, { more: flags.identifier === "ley-circle" ? sbWardRaise(actor, "Ley Circle") : 0, also: flags.sbSecondSchool ?? null }) }
      : {}),
    ...(flags.success !== false && cleanNamedSchool(flags[NAMED_SCHOOL_FLAG] ?? null) ? { [NAMED_SCHOOL_FLAG]: cleanNamedSchool(flags[NAMED_SCHOOL_FLAG]) } : {}),
    // 04's Circle Keeper (agent SB-B): the second school, read by an enemy's price inside the circle.
    ...(flags.success !== false && cleanNamedSchool(flags.sbSecondSchool ?? null) ? { sbSecondSchool: cleanNamedSchool(flags.sbSecondSchool) } : {}),
    // **THE CREATURES STANDING IN IT AS IT IS PLACED** (07's *Every creature in the area makes a
    // Reflex Resilience Test ...*; the lead's playtest of Rain of Chaos): the check and the
    // creatures the card already handles, for the active GM's `effects/area-strikes.mjs
    // #placeAreaTests` - only for a successful, unsustained spell whose entry is that shape.
    ...placeTestFlags(flags, item),
    // **02 §7's POTENT AND BINDING ON AN AREA** (the 4a review's MUST-FIX 2 and 3; O-411): every area
    // a Potent cast places carries the rise for each creature's first strike, seeded with the
    // creatures the cast's own blow or heal already reached; and every area a Binding cast places
    // carries the Bane for each creature's first Test, seeded with the creatures that have made
    // the card's own Resist (`effects/empower-areas.mjs`).
    ...empowerAreaFlags(flags),
    // **THE CAST'S SUCCESS LEVEL, FOR EACH CREATURE'S FIRST LANDING** (07 §9; D-2219): `castSl`
    // and `slStruck`, seeded with the creatures the cast's own blow struck, where it dealt one
    // (`rules/spell-sl.mjs#castSlAreaFlags`; `effects/empower-areas.mjs#castSlForStrike` reads it).
    ...castSlAreaFlags(flags, (Array.isArray(flags.targets) ? flags.targets : []).map(t => targetActorOf(t)?.uuid ?? null)),
    // **THE CREATURES NAMED AT THE CAST** (07's Ring of Fire, Blackout and The Deep; the
    // B9a pass): the ones a check row that spares them lets be (`rules/area-ticks.mjs
    // #checksFor`'s `named`), by uuid, only where the cast named any.
    ...(flags.success !== false && Array.isArray(flags.named) && flags.named.length ? { named: flags.named.filter(u => typeof u === "string" && u) } : {}),
    // Difficult ground (D-757): the spell's own, read off 07's sentences, and a
    // talent's - neither where the Casting Test failed.
    areaGround: flags.success === false ? null : (flags.areaGround ?? null),
    ground: flags.success === false ? null : (flags.ground ?? null),
    // **07 §12's SANDWALL** (*It blocks sight*; O-267): the Wall the active GM raises along the
    // placed line and takes down with it (`canvas/sand-walls.mjs`). Named only where it blocks.
    ...(flags.success !== false && blocksSight(flags.effectHTML ?? "") ? { blocksSight: true } : {}),
    // **07 §17's OSSUARY WALL** (*It blocks movement and sight*; run F4b): its Wall bars movement too.
    ...(flags.success !== false && blocksMovement(flags.effectHTML ?? "") ? { blocksMovement: true } : {}),
    widen: Number(flags.widen) || 0,
    // What the area's Tests are made against and what Rain of Chaos's *At SL
    // 3 or better* reads (D-757): the caster's Spell DC and the cast's SL.
    dc: Number.isFinite(Number(flags.spellDC)) && flags.spellDC !== null ? Number(flags.spellDC) : null,
    sl: Number.isFinite(Number(flags.sl)) && flags.sl !== null ? Number(flags.sl) : null,
    spell: {
      name: item?.name ?? flags.spellName ?? null,
      school: sys.school ?? null,
      tier: sys.tier ?? null,
      takesSpellpower: sys.takesSpellpower === true,
      // The picture a rider the area lays wears (D-757).
      img: item?.img ?? flags.spellImg ?? null,
      // An area a FEATURE's card placed (04's Firestorm, D-775) is no spell's:
      // Shadowburn and Burning Soul read it (`area-strikes.mjs#spellBlowOf`).
      ...(flags.kind === "feature" ? { feature: true } : {})
    },
    // A timed area's span (*Instant, 1 minute* is ten rounds), whether or not
    // it strikes anybody: the sweep takes it off when the span is over. A
    // feature's card names its own where it has one (04's Firestorm: *burns until
    // the end of your next turn*; D-775), since a feature carries no Duration.
    // **AN INSTANT AREA STANDS WHILE ITS ENTRY DOES** (07's Rain of Chaos and Flamestrike: *until
    // the end of your next turn*; `rules/area-place.mjs#entrySpanRounds`): the sweep takes it off
    // when the burning ends, rather than leaving it on the board for ever.
    lasts: { rounds: Number(flags.lasts?.rounds) > 0 ? Math.trunc(Number(flags.lasts.rounds))
      : (roundsIn(sys.duration ?? {}) ?? (sys.duration?.kind === "instant" && flags.sustained !== true && flags.success !== false ? entrySpanRounds(flags.areaTick ?? null) : null)),
      // A Boss Action's zone (D-809): *for the rest of the encounter*, *until the end of the round*.
      ...(flags.lasts?.encounter === true ? { encounter: true } : {}), ...(flags.lasts?.endOfRound === true ? { endOfRound: true } : {}) },
    // **WHAT THE AREA DOES THAT ITS TICK DOES NOT** (D-778): the forced move it
    // makes on a creature entering it or starting a turn there (Tempest's push,
    // Void Rift's pull; `effects/area-strikes.mjs`, `AzerothCombat#_areaTicks`), the
    // escape the Entangled its Test lays carries (Rimebind, Thornguard), and the
    // caster's Permafrost on a Slowed it lays - none where the Casting Test failed.
    forced: flags.success === false ? null : areaForced(flags.forced),
    escape: flags.success === false ? null : cleanEscape(flags.escape ?? null),
    slowing: flags.success === false || !(Number(flags.slowing?.feet) > 0) ? null : { feet: Math.trunc(Number(flags.slowing.feet)), source: String(flags.slowing.source ?? "") },
    placedAt: {
      combatId: fight?.id ?? null,
      round: fight ? (fight.round ?? null) : null,
      turn: fight ? (fight.turn ?? null) : null,
      time: game.time?.worldTime ?? 0
    }
  };
}

/**
 * A card's forced move as an area carries it: Tempest's on entering, Void Rift's at a
 * turn's start (D-778), and Nether Rift's at the start of the CASTER's turns (the B9a
 * pass), whose Test the turn's own door posts (`effects/area-strikes.mjs#casterTurnTests`).
 */
function areaForced(raw) {
  const forced = cleanForced(raw ?? null);
  return forced && (forced.on === "enter" || forced.on === "turn" || forced.on === "casterTurn") ? forced : null;
}

/** Whether a Region placed for this cast (D-724's key) stands on any scene. */
function castPlaced(cast) {
  if (!cast) return false;
  for (const scene of game.scenes ?? []) {
    if (scene.regions?.some?.(region => region.flags?.["azeroth-rpg"]?.cast === cast)) return true;
  }
  return false;
}

/** Whether a caster still holds the Sustain one cast wrote (D-724's key). */
function castHeld(actor, cast) {
  if (!actor || !cast) return false;
  return (actor.getFlag?.("azeroth-rpg", "sustaining") ?? []).some(entry => entry?.cast === cast);
}

/**
 * **WHOEVER HOLDS A CARD'S CAST** (the review, S3): the uuid `castSpell`
 * recorded as `caster`, else - a card written before it did - the speaker.
 * They differ for a world creature cast from the sidebar while an unlinked
 * token stands for it: core's `getSpeaker` names the token and
 * `getSpeakerActor` hands back the token's copy, while the Sustain was written
 * on the world actor, so the card's own Place area refused the Sustain it had
 * just begun and its Region was swept the moment it landed.
 *
 * @param {ChatMessage} message
 * @returns {Actor|null}
 */
function casterOf(message) {
  const uuid = message?.flags?.["azeroth-rpg"]?.caster ?? null;
  if (uuid) {
    try {
      const actor = fromUuidSync(uuid);
      if (actor) return actor;
    } catch {
      // A caster that is gone answers as the speaker does.
    }
  }
  return ChatMessage.getSpeakerActor(message.speaker);
}

/**
 * The caster's token on the board being viewed, or null (D-726).
 *
 * In order: the token the card recorded, where it stands on this board; else
 * `roll-dialog.mjs#sourceOf` over the caster's tokens now - one controlled,
 * one standing or one linked, never a guess among copies. **A token belonging
 * to any other creature is never the answer**: a synthetic caster is its own
 * token and nothing else, and a world actor is one of the tokens that stand for
 * it.
 *
 * @param {{sceneId?: string|null, tokenId?: string|null}|null} recorded  the card's `source`
 * @param {Actor|null} actor  the card's speaker
 * @returns {TokenDocument|null}
 */
function casterTokenOf(recorded, actor) {
  const scene = canvas?.scene ?? null;
  if (!scene || !actor) return null;
  const onBoard = ref => (ref?.tokenId && (!ref.sceneId || ref.sceneId === scene.id)
    ? scene.tokens.get(ref.tokenId) ?? null
    : null);
  const theirs = doc => Boolean(doc) && doc.actorId === actor.id && (!actor.isToken || doc.id === actor.token?.id);
  const named = onBoard(recorded);
  if (theirs(named)) return named;
  const found = onBoard(sourceOf(actor));
  return theirs(found) ? found : null;
}

/**
 * The target's Resilience Test, from the card (D-616): the Resilience the
 * entry names, against the caster's Spell DC on the button, through the
 * dialog, so the table's Boons and Banes apply.
 *
 * **WHO MAKES IT**, in order (D-726): the actor a turn's prompt names; the
 * creature a spell card's row names, refused in words to anybody who does not
 * own it; every controlled token's actor, each with its own token; the
 * clicker's own character. A spell card's Test is RECORDED on that card
 * (`dice/annotate.mjs#recordResist`), so who resisted is written down; a
 * prompt's, a maneuver's and a feature's are not.
 *
 * **A FAILED CAST OFFERS NO RESIST** (the lead, 2026-09-26; 07 §8: *the spell
 * does not go off*). The card draws none (`castSpell`), and a Resist pressed on
 * a card written before it did is refused here in words.
 *
 * **AN AREA'S TEST IS MADE ONCE** (the final review of D-757): refused in words
 * where its card records one or a press is still in flight, the button held
 * while this runs, the Test recorded on the area's card FIRST
 * (`dice/annotate.mjs#recordAreaTest`), and what it lands landed only where the
 * record was written - so a second press anywhere, on any client, lands nothing.
 */
async function resistTestFromCard(button, message, {gadgetOverride=false} = {}) {
  const resilience = button.dataset.resilience;
  const dc = Number(button.dataset.dc) || null;
  const flags0 = message.flags?.["azeroth-rpg"] ?? {};
  if (button.dataset.purpose === "spell" && flags0.kind === "spell" && flags0.success === false) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Card.ResistFailedCast", { name: flags0.spellName ?? "" }));
    return null;
  }
  // **A TEST 07 ASKS LATER IS NEVER THE CAST'S** (the B8a2 pass): a card written before the
  // rule offers Thornguard's, Hailstorm's or The Deep's Resist to whoever was targeted at
  // the cast. The press is refused in words, judged off the words the card itself recorded
  // (`effectHTML`) by the cast door's own reading (`rules/resisted.mjs#asksTestAtCast`).
  if (button.dataset.purpose === "spell" && flags0.kind === "spell" && typeof flags0.effectHTML === "string" && !asksTestAtCast(flags0.effectHTML)) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Card.ResistNotAtCast", { name: flags0.spellName ?? "" }));
    return null;
  }
  // A casting Use whose Test failed offers no Resist either (D-775), and a card written
  // before that rule is refused here in the same words (the B6 fix: the card records
  // its Test now, so a press on a dead card would record one).
  if (!button.dataset.purpose && flags0.kind === "feature" && flags0.success === false) {
    const feature = ChatMessage.getSpeakerActor(message.speaker)?.items?.get?.(flags0.itemId)?.name ?? "";
    ui.notifications?.warn(game.i18n.format("AZEROTH.Card.ResistFailedCast", { name: feature }));
    return null;
  }
  // And a creature's casting ability whose Test failed (the B8a2 pass: its card records the
  // Test now, so a press on an older card's Resist would record one).
  if (!button.dataset.purpose && flags0.kind === "ability" && flags0.casting === true && flags0.success === false) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Card.ResistFailedCast", { name: flags0.title ?? "" }));
    return null;
  }
  // 04's Grinding Block (stage 2c): the Block card's Test is made once.
  if (button.dataset.purpose === "grind" && flags0.pressed?.grind) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.TalentLine.Pressed"));
    return null;
  }
  // A graft's Test (the lead's Q7 of the 4b review) is made once: refused in words once recorded.
  if (button.dataset.purpose === "graft" && flags0.pressed?.graftTest) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.GraftRider.Already"));
    return null;
  }
  const area = button.dataset.purpose === "area";
  const gadget = !button.dataset.purpose && resistedGadget(flags0);
  if (gadget && GADGET_RESIST_PRESSES.has(message.id)) return null;
  if (area) {
    const refused = areaTestRefusal(message);
    if (refused) {
      ui.notifications?.warn(refused);
      return null;
    }
    AREA_PRESSES.add(message.id);
    button.disabled = true;
  }
  if (gadget) GADGET_RESIST_PRESSES.add(message.id);
  try {
    await rollResists(button, message, { resilience, dc, area, gadgetOverride:gadgetOverride && game.user?.isGM === true });
  } finally {
    if (gadget) GADGET_RESIST_PRESSES.delete(message.id);
    if (area) {
      AREA_PRESSES.delete(message.id);
      button.disabled = false;
    }
  }
}

/** The area cards a press is in flight on, on this client (`resistTestFromCard`). */
const AREA_PRESSES = new Set();
const GADGET_RESIST_PRESSES = gadgetResistancePresses;
const resistedGadget = flags => flags?.kind === 'feature'
  && ['discombobulator-ray','gnomish-universal-remote','gnomish-mind-control-cap'].some(key => flags.featureKey === key || flags.featureKey === `gadget:${key}`);

/**
 * **A SUSTAINED SPELL LOST TO A FAILED TEST** (07's Earth Shock: *If it is holding a
 * Sustained spell it must pass a Spirit Resilience Test against your Spell DC or lose it*;
 * the B9a pass): the one Sustain the creature holds, through the one door that ends one
 * (`workflows.endSustain`, matched on the cast it recorded); where 05 §12's limit was
 * raised and it holds more than one, the one the presser names through the one chooser -
 * dismissed, nothing ends and it is said. Here, on the client that rolled the Test, which
 * owns the creature.
 *
 * @param {Actor} actor
 * @param {string} spellName
 * @returns {Promise<object|null>} the Sustain entry ended
 */
async function loseHeldSustain(actor, spellName) {
  const held = actor?.getFlag?.("azeroth-rpg", "sustaining") ?? [];
  if (!held.length) return null;
  let entry = held[0];
  if (held.length > 1) {
    const answer = await game.system.azeroth.workflows.chooseOption(
      { id: `lose-sustain-${actor.id}`, name: spellName },
      held.map((e, i) => ({ key: String(i), name: e?.name ?? "", description: "" })),
      null,
      { prompt: game.i18n.format("AZEROTH.Card.TestGate.WhichLost", { name: actor.name, spell: spellName }) }
    );
    if (!answer) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.Card.TestGate.NoneLost", { name: actor.name, spell: spellName }));
      return null;
    }
    entry = held[Number(answer.key)] ?? null;
  }
  if (!entry) return null;
  return game.system.azeroth.workflows.endSustain({
    actor, cast: entry.cast ?? null, spellId: entry.spellId ?? null, uuid: entry.uuid ?? null, notice: "AZEROTH.Card.TestGate.Lost"
  });
}

/** The escape prompts a press is in flight on, on this client (D-778). */
const ESCAPE_PRESSES = new Set();

/**
 * **02 §7's BINDING, CLAIMED FROM ITS CHECK TO ITS RECORD** (the fix run 4 review): `area|creature`
 * keys whose first-Test Bane a roll on this client is carrying now. The check and the claim stand
 * together with no await between them, and the claim holds until the record has landed, so two Tests
 * for one creature rolled at once carry the Bane once - the second reads it as spent.
 */
const BINDING_CLAIMS = new Set();
const bindingKey = (region, actor) => `${region?.uuid ?? ""}|${actor?.uuid ?? ""}`;

/**
 * **A CONDITION HELD UNTIL THE END OF THE CREATURE'S OWN NEXT TURN** (stage 2B): the
 * feature cards whose `endOfNextTurn` is the creature's own turn, held to the world's
 * clock out of a fight (D-778) - 02's Dread Presence (*Frightened of you until the end
 * of its next turn*) and Breath under 04's Bronze Drake (*Slowed until the end of its
 * next turn*), by their feature keys (`rules/animation-records.mjs#featureKeyOf`).
 */
const CREATURE_TURN_SPANS = Object.freeze(["dread-presence", "breath", "lull-sign"]);

/** A Breath card's state for its Region: the school and the area's shape (stage 2B). */
function breathStateOf(breath) {
  const shape = areaFor(String(breath?.area ?? ""))?.shape === "line" ? "line" : "cone";
  return breathState(String(breath?.school ?? ""), shape);
}

/**
 * **WHAT A TEST TO BREAK FREE OR TO END A STUN LANDS** (D-778; the lead: *"Yes."*):
 * a pass ends the condition the escape rides - its own effect - and a failure keeps
 * it; 04's Deep Freeze then lays **Stunned** until the end of the CASTER's next turn
 * on a creature that failed its escape from Frost Nova (D-628's rule: the clock is
 * the caster's combatant's). Said in a card's lines, on the client that rolled the
 * Test, which owns the creature.
 *
 * @param {{actor: Actor, effect: ActiveEffect, escape: object, passed: boolean}} o
 */
function currentEscape(actor, effect, escape) {
  const current = actor.effects.get(effect?.id);
  const valid = current === effect && escapeEffectMatches(current, escape);
  if (!valid) ui.notifications?.warn(game.i18n.format("AZEROTH.Escape.NotHeld", { name: actor.name }));
  return valid;
}

async function escapeOutcome({ actor, effect, escape, passed }) {
  if (!currentEscape(actor, effect, escape)) return;
  const condition = game.i18n.localize(escapeLabelKey(escape) ?? AZEROTH.conditions[escape.condition] ?? escape.condition);
  const lines = [];
  if (passed) {
    // 07 §12's Sand Prison: *leaves the spell when it succeeds* - its other conditions too,
    // taken off FIRST, so the condition the escape rides goes last: the active GM's freed-creature
    // door (O-292, O-303, `effects/sustained-spells.mjs#endFreedSustains`) ends a Sustain that holds
    // nobody once this creature carries none of the cast's conditions. **ONLY THE CAST'S OWN**
    // (stage 11, D-906): a `toggleStatusEffect` off deleted every Blinded the creature carried, a
    // Flash Powder's among them; the conditions the cast laid carry its `cast`, and only those go,
    // in one delete.
    const holdMark = holdMarkOf(effect);
    const holdCast = holdMark?.cast ?? escape.cast ?? null;
    const also = new Set(escape.also ?? []);
    const castOwn = holdCast && also.size
      ? actor.effects.filter(e => e.id !== effect.id && e.flags?.["azeroth-rpg"]?.cast === holdCast && [...(e.statuses ?? [])].some(id => also.has(id))).map(e => e.id)
      : [];
    if (castOwn.length) await actor.deleteEmbeddedDocuments("ActiveEffect", castOwn);
    // Counted before the delete, on the board as it stands (the creature leaving excluded). Any
    // held cast, not Sand Prison's words alone (O-303: *"end it however the creature is freed"*).
    const holdCaster = actorAt(holdMark?.by ?? escape.by);
    const lastOut = Boolean(holdMark) && freedEndsSustain({
      casterHolds: (holdCaster?.getFlag?.("azeroth-rpg", "sustaining") ?? []).some(row => row?.cast === holdCast),
      othersHeld: heldByCast(holdCast, { except: actor.uuid })
    });
    if (actor.effects.has(effect.id)) await actor.deleteEmbeddedDocuments("ActiveEffect", [effect.id]);
    lines.push(game.i18n.format("AZEROTH.Escape.Freed", { name: actor.name, condition, source: escape.source }));
    // O-292 (the lead: *"292 - end when target escapes"*): the card says the Sustain ends.
    if (lastOut) lines.push(game.i18n.format("AZEROTH.Escape.SustainLeft", { name: actor.name, source: escape.source, caster: actorAt(escape.by)?.name ?? "" }));
    // **04's UNSTABLE AFFLICTION** (the class talent audit, D-1891: *A creature that ends one of your
    // ongoing effects early, by Dispel, by a Resilience Test or by any other means, takes Fel damage
    // equal to your tier per rank*): the Test that freed it is one such ending, answered by the hand
    // that laid it through Dispel's own door (`effects/dispel.mjs#unstableStrikes`).
    if (escape.by) {
      try {
        const { unstableStrikes } = await import("../effects/dispel.mjs");
        for (const line of await unstableStrikes({ dispeller: actor, ended: [{ id: effect.id, name: condition, owner: escape.by }] })) lines.push(line);
      } catch (err) {
        console.warn("azeroth-rpg | Unstable Affliction on an escape", err);
      }
    }
  } else {
    lines.push(game.i18n.format("AZEROTH.Escape.Held", { name: actor.name, condition, source: escape.source }));
    if (escape.failStun === "casterTurnEnd") {
      const caster = actorAt(escape.by);
      // The caster's next turn's end, or - with the caster in no fight, or gone - a
      // round of the world's clock (D-778's reading for O-161; the review of D-778):
      // a Stun laid with no span at all stood until a hand took it off.
      const span = caster ? untilEndOfNextTurnOrRound(caster) : clockRounds(1);
      const stunned = await applyCondition(actor, "stunned", { until: span });
      lines.push(game.i18n.format(stunned ? "AZEROTH.Escape.Stunned" : "AZEROTH.Escape.NotStunned", {
        name: actor.name, caster: caster?.name ?? "", talents: escape.talents.join(", ")
      }));
    }
  }
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: lines.map(l => `<p class="azeroth-drain">${l}</p>`).join(""), flags: { "azeroth-rpg": { kind: "escapeOutcome" } } });
}

/**
 * The token document a Test was made from (D-778): the row's, else the creature's
 * own on the board being viewed - what a forced move on a failure moves.
 *
 * @param {Actor} actor
 * @param {{sceneId?: string|null, tokenId?: string|null}|null} source
 * @returns {TokenDocument|null}
 */
function resisterToken(actor, source) {
  const scene = (source?.sceneId && game.scenes.get(source.sceneId)) || canvas?.scene || null;
  const named = source?.tokenId ? scene?.tokens?.get(source.tokenId) ?? null : null;
  if (named) return named;
  if (actor?.isToken) return actor.token ?? null;
  return actor?.getActiveTokens?.(false, true)?.find(t => t.parent?.id === scene?.id) ?? null;
}

/**
 * **WHAT A FORCED MOVE ON A FAILED TEST IS MEASURED FROM** (D-778): the caster's
 * token (Blast Wave, Gust of Wind: *away from you*), or the centre of the area this
 * card placed (Ley Rift: *toward the center*) - found by the cast's own key on the
 * scene, since the card records no Region (D-724). Null where neither stands.
 *
 * @param {ChatMessage} message  the spell's card
 * @param {{from: string}} forced
 * @param {Scene|null} scene  the moved creature's
 * @returns {{x: number, y: number}|null}
 */
function forcedFromOf(message, forced, scene) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  // A point the card recorded (04's Wingbeat's take-off point; agent SW-B).
  if (forced.from === "point") return forced.point ?? null;
  if (forced.from === "area") {
    const region = flags.cast ? (scene?.regions?.find?.(r => r.flags?.["azeroth-rpg"]?.cast === flags.cast) ?? null) : null;
    return region ? regionCentreOf(region) : null;
  }
  const caster = casterOf(message);
  const recorded = flags.source?.tokenId && (!flags.source.sceneId || flags.source.sceneId === scene?.id)
    ? scene?.tokens?.get(flags.source.tokenId) ?? null : null;
  const token = recorded ?? (caster ? (scene?.tokens?.find?.(t => t.actorId === caster.id && (!caster.isToken || t.id === caster.token?.id)) ?? null) : null);
  return token?.getCenterPoint?.() ?? null;
}

/**
 * Why an area's Test card refuses a press, in words, or null: a Test already
 * recorded on it (*... has already made this Test: Failure (9 vs DC 14)*), or a
 * press of it still in flight on this client.
 */
function areaTestRefusal(message) {
  const transferRefusal = areaTransferRefusal(message.flags?.["azeroth-rpg"]?.area);
  if (transferRefusal) return game.i18n.format(transferRefusal, { name: areaTestName(message) });
  const done = message.flags?.["azeroth-rpg"]?.areaResult ?? null;
  if (done) return game.i18n.format("AZEROTH.AreaTest.Already", areaResultWords(done));
  if (AREA_PRESSES.has(message.id)) return game.i18n.format("AZEROTH.AreaTest.Pending", { name: areaTestName(message) });
  // **A STRUCK TEST WHOSE HIT WAS TURNED INTO A MISS** (07's Nature's Grasp; the B9a pass,
  // door 13): the blow hit nobody, so there is no striker to grasp - refused in words,
  // judged off the attack card's own row as it stands now.
  const struck = message.flags?.["azeroth-rpg"]?.area?.struck ?? null;
  if (struck) {
    const blow = game.messages?.get(struck.messageId ?? "") ?? null;
    const why = struckRefusal({ withdrawn: rowWithdrawn(blow?.flags?.["azeroth-rpg"] ?? null, struck.index), undone: struck.undone === true });
    if (why) return game.i18n.format(why, { name: areaTestName(message), spell: message.flags["azeroth-rpg"].area.spell?.name ?? "" });
  }
  return null;
}

/**
 * The link an area's Test carries back to its card, as a Resist row's does
 * (`rules/records.mjs#resistLink`): the card, the creature, and the cast.
 */
function areaTestLink(message, actor) {
  const area = message.flags?.["azeroth-rpg"]?.area ?? {};
  return resistLink({
    messageId: message.id, sceneId: area.sceneId ?? null, tokenId: area.tokenId ?? null,
    actorId: actor?.id ?? null, cast: area.cast ?? null
  });
}

/** Roll the card's Test for each resister and land what it lands (`resistTestFromCard`). */
async function rollResists(button, message, { resilience, dc, area, gadgetOverride=false }) {
  if (!button.dataset.purpose && snareOwnsCondition(message.flags?.["azeroth-rpg"], "entangled")) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.ExplosiveTrap.Refused")); return;
  }
  const rollers = await resistersOf(button, message);
  if (!rollers.length) return;
  const against = resistedBy(button, message);
  const purpose = button.dataset.purpose ?? null;
  // Whoever posted the card: the Snare's maker, the poisoner, the companion's owner's hand.
  const maker = ChatMessage.getSpeakerActor(message.speaker);
  for (const { actor, link, source } of rollers) {
    // **07 §14's N'ZOTH'S MAW** (*no creature can see, target or affect it*; VC-C3): a card pressed after the Maw
    // takes no Test from a creature under the ground and lands nothing on it, said in words.
    if (refuseMaw(actor, { by: maker })) continue;
    const gadgetDelivery = !purpose && resistedGadget(message.flags?.['azeroth-rpg']);
    const gadgetPrevious = gadgetDelivery ? orderedResists(message.flags['azeroth-rpg'].resists)
      .find(record => resisterOf(record)?.actor?.uuid === actor.uuid)?.resultId
      ?? message.flags['azeroth-rpg'].gadgetResistClaims?.[resistKey(link)]?.resultId ?? null : null;
    if (gadgetDelivery && message.flags['azeroth-rpg'].gadgetResistClaims?.[resistKey(link)]?.state === 'pending') {
      ui.notifications?.warn(game.i18n.localize('AZEROTH.Card.GadgetResistPending'));
      continue;
    }
    if (!purpose && resistedGadget(message.flags?.['azeroth-rpg']) && !gadgetOverride
      && (message.flags['azeroth-rpg'].gadgetResistClaims?.[resistKey(link)]
        || orderedResists(message.flags['azeroth-rpg'].resists).some(record => resisterOf(record)?.actor?.uuid === actor.uuid))) {
      ui.notifications?.warn(game.i18n.localize('AZEROTH.Card.GadgetResistResolved'));
      continue;
    }
    const snakeTrap = purpose === "poison" && message.flags?.["azeroth-rpg"]?.kind === "feature"
      && message.flags["azeroth-rpg"].featureKey === "snare";
    if (snakeTrap && (!game.users?.activeGM || !actor.isOwner
      || !snarePoisonEligible(message.flags["azeroth-rpg"].snareTrigger, actor.uuid)
      || !snakeTrapCatchPlan(message.flags["azeroth-rpg"].snakeTrap, actor.uuid).ok)) {
      ui.notifications?.warn(game.i18n.localize("AZEROTH.SnakeTrap.CatchRefused"));
      continue;
    }
    // **A TEST THE HIT OFFERED IS WITHDRAWN WITH THE HIT** (the lead: *"Conditions only
    // apply on hit unless otherwise stated"*; the Legacy branches' door 13): a row a
    // Parry that held or Afterimage turned into a miss (`annotate.mjs`'s `withdrawn`)
    // offers its Intimidation, its poison and its Keening Arrows no longer.
    if ((purpose === "intimidation" || purpose === "poison" || purpose === "kidney") && hitWithdrawnOn(message, button)) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.Miss.TestWithdrawn", { name: actor.name }));
      continue;
    }
    // **07's HEX AND 02's POLYMORPH** (D-808): the form a failure lays, read off the
    // card - a spell card's Resist, or a feature card's own - and written on a GM's
    // client, because the bestiary is the GM's pack. With no GM to write it the Test
    // is refused in words BEFORE it is rolled: a roll would record a failure that
    // laid nothing.
    const forcedKind = purpose === "spell" || (!purpose && message.flags?.["azeroth-rpg"]?.kind === "feature")
      ? forcedKindForCard(message.flags?.["azeroth-rpg"])
      : null;
    if (forcedKind && forcedShapeUnwritable()) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.ForcedShape.NoGM", { name: actor.name, by: SHAPE_KINDS[forcedKind].by }));
      continue;
    }
    // **NOT THIS CREATURE'S TEST** (the B9a pass; 07 prints Holy Wrath's and Earth Shock's
    // **Test** now): Holy Wrath's living target, Earth Shock's target holding no Sustained
    // spell, Enslave Demon's and Compel's non-demon - judged off the creature as it stands,
    // since a card is a record of a moment, before anything is rolled.
    const gate = purpose === "spell" ? (message.flags?.["azeroth-rpg"]?.testGate ?? null) : null;
    if (gate) {
      const why = castTestRefusal(gate, { kinds: kindsOfActor(actor), sustaining: (actor.getFlag?.("azeroth-rpg", "sustaining") ?? []).length });
      if (why) {
        ui.notifications?.warn(game.i18n.format(why, { name: actor.name, spell: message.flags["azeroth-rpg"].spellName ?? "" }));
        continue;
      }
    }
    // **A SPELL THE SPELLBREAKER STOPPED** (02's Arcane Siphon and Spell Immunity; slice SB-A): no Test to make, said
    // in words (`effects/spellbreaker-features.mjs#spellStoppedAt`).
    if (purpose === "spell" && actor.type === "character") {
      const { spellStoppedAt } = await import("../effects/spellbreaker-features.mjs");
      if (await spellStoppedAt(actor, message.flags?.["azeroth-rpg"] ?? {})) continue;
    }
    // **04's SPELLBREAKER AND VOIDCALLER TALENTS ON A RESIST** (agents SB-B, VC-B): read here, BEFORE every claim this
    // loop takes in memory - the escape's and the poison's `ESCAPE_PRESSES`, and Binding's `BINDING_CLAIMS` (02 §7's
    // Binding; the fix run 4 review's Q6) - because each check and its claim are one step with no await between them.
    // Both reads are pure; their lines are merged where they always were.
    const sbResist = await (await import("../effects/spellbreaker-talents.mjs")).sbResistLines({ message, actor, purpose });
    const vcResist = await (await import("../effects/voidcaller-talents.mjs")).vcResistLines({ message, actor, purpose, resilience, maker });
    // **02's SNARE: THE ESCAPE** (D-773): *until it spends an action and passes a
    // Reflex Resilience Test against your Spell DC*. Judged before anything is
    // spent (D-768's order): a creature THIS Snare does not hold has nothing to
    // pull clear of, and a turn with no action left cannot pay - asked of the
    // budget without spending it. The action is spent once the Test is confirmed
    // (the architect's review), so a dismissed dialog costs nothing.
    let snareHeld = [];
    const currentSnare = () => snareHeld.filter(effect => actor.effects.get(effect.id) === effect
      && effect.active !== false && effect.flags?.['azeroth-rpg']?.[SNARE_FLAG]?.source === maker?.uuid);
    if (purpose === "snare") {
      const refused = snareEscapeRefusal({ entangled: snareHolds(activeFlagsOf(actor), maker?.uuid ?? null) });
      if (refused) {
        ui.notifications?.warn(game.i18n.format(refused, { name: actor.name }));
        continue;
      }
      snareHeld = (actor.effects ?? []).filter(effect => effect.active !== false
        && effect.flags?.['azeroth-rpg']?.[SNARE_FLAG]?.source === maker?.uuid);
      const short = game.system.azeroth.workflows.turnBudgetRefusal(actor, escapeAction(actor.takenTalents?.() ?? [], { condition: "entangled", action: SNARE.action }));
      if (short) {
        ui.notifications?.warn(game.i18n.format(short.reason, short.params ?? {}));
        continue;
      }
    }
    // **THE TEST TO BREAK FREE OR TO END A STUN** (D-778; the lead, 2026-10-03, on
    // O-159: *"Yes."*): judged before anything is spent - the creature is still held
    // by the effect the prompt names, an escape on its own action has an action left
    // (asked of the budget without spending it, the Snare's way), and the prompt has
    // not been answered already. The talents' Banes ride the Test (04's Frost Nova
    // at rank 2, Absolute Zero), as 07's own *with a Bane* does. **And only an owner
    // of the creature presses it, with the press recordable** (the review of D-778):
    // the prompt names its creature, so anyone else would roll on the wrong client,
    // and a card the GM posted needs a GM online to record the one press - both
    // refused here, before the Test and before the action.
    // **06 §10's REACH** (*Spirit Resilience at DC 18*; the Legacy branches' door 10): the
    // creature still in the Spirit Realm, and - in a fight - a Half-Action of the realm's
    // turn left, asked of the budget without spending it (the Snare's rule) and spent once
    // the Test is confirmed. What the touch moves is the table's.
    if (purpose === "reach") {
      if (realmStateFor(actor).in !== true) {
        ui.notifications?.warn(game.i18n.format("AZEROTH.Spirit.Reach.NotThere", { name: actor.name }));
        continue;
      }
      const short = game.system.azeroth.workflows.turnBudgetRefusal(actor, "half");
      if (short) {
        ui.notifications?.warn(game.i18n.format(short.reason, short.params ?? {}));
        continue;
      }
    }
    // **A FEEDING'S TEST IS ROLLED ONCE** (02 §7's The Blood Royal): a card already landed refuses in words
    // before anything is rolled.
    if (purpose === "feeding" && message.flags?.["azeroth-rpg"]?.feeding?.resolved === true) {
      ui.notifications?.warn(game.i18n.localize("AZEROTH.Feeding.Landed"));
      continue;
    }
    let poisonHeld = null;
    if (purpose === "poisoned") {
      const record = message.flags?.["azeroth-rpg"]?.poisoned;
      const effect = record?.effectId ? actor.effects.get(record.effectId) : null;
      if (!actor.isOwner || cardPressUnrecordable(message) || !effect || effect.active === false || effect.disabled === true
        || !effect.statuses?.has("poisoned") || message.flags?.["azeroth-rpg"]?.actorUuid !== actor.uuid
        || message.flags?.["azeroth-rpg"]?.pressed?.poisoned || ESCAPE_PRESSES.has(message.id)) {
        ui.notifications?.warn(game.i18n.localize("AZEROTH.DredgePoison.ShedUnavailable"));
        continue;
      }
      poisonHeld = { effect, value: effect.getFlag("azeroth-rpg", "value") ?? 1,
        dc: cleanShedDc(effect.getFlag("azeroth-rpg", SHED_DC_FLAG))?.dc ?? dc };
    }
    // **MARSH FEVER'S WEEKLY TEST** (D12): the prompt names the carrier it was posted for;
    // the creature still carries that disease with the prompt outstanding, and an owner presses.
    let relapseHeld = null;
    if (purpose === "relapse") {
      const effect = actor.effects.get(button.dataset.effectId ?? "") ?? null;
      const held = effect?.flags?.["azeroth-rpg"]?.[AFFLICTION_FLAG] ?? null;
      if (!actor.isOwner || cardPressUnrecordable(message) || !held?.kind || !weeklyPrompted(held)
        || message.flags?.["azeroth-rpg"]?.actorUuid !== actor.uuid || message.flags?.["azeroth-rpg"]?.pressed?.relapse) {
        ui.notifications?.warn(game.i18n.localize("AZEROTH.Afflictions.Relapse.Unavailable"));
        continue;
      }
      relapseHeld = { effectId: effect.id };
    }
    let escapeHeld = null;
    if (purpose === "escape") {
      const effect = actor.effects.get(button.dataset.effectId ?? "") ?? null;
      const escape = escapeOfEffect(effect);
      const held = Boolean(effect && escape);
      const short = held && escape.on === "action" ? game.system.azeroth.workflows.turnBudgetRefusal(actor, escapeAction(actor.takenTalents?.() ?? [], escape)) : null;
      const refused = escapeRefusal({
        held, on: escape?.on ?? "turnEnd", budgetShort: Boolean(short),
        owner: actor.isOwner === true, recordable: !cardPressUnrecordable(message)
      });
      if (refused) {
        ui.notifications?.warn(game.i18n.format(refused, { name: actor.name }));
        continue;
      }
      if (message.flags?.["azeroth-rpg"]?.pressed?.escape || ESCAPE_PRESSES.has(message.id)) {
        ui.notifications?.warn(game.i18n.format("AZEROTH.Escape.Already", { name: actor.name }));
        continue;
      }
      escapeHeld = { effect, escape };
    }
    // **04's VILE CONCOCTION** (D-773): *A target already suffering one of your
    // poisons takes a Bane per rank on Resilience Tests against your poisons* - read
    // off the poisoner's talents and the ticks of theirs the creature carries, before
    // this poison's own failure lands.
    let talentBanes = escapeHeld?.escape?.banes > 0
      ? { banes: escapeHeld.escape.banes, names: escapeHeld.escape.talents.length ? escapeHeld.escape.talents : [escapeHeld.escape.source] }
      : null;
    // **04's HEAVY HOURS** (*A creature carrying your Decay takes a Bane on Reflex Resilience
    // Tests against your spells*; stage 2b): the caster's talents and the Decay's own `by`.
    if (purpose === "spell" && !talentBanes) {
      const heavy = heavyHoursOn({ resister: actor, caster: casterOf(message), resilience });
      if (heavy) talentBanes = heavy;
    }
    // **WHAT THE CASTER'S ITEMS LAID ON THIS RESIST** (The Blade Hungers, The Fifth Pylon;
    // D-912): the card's record, a row naming a creature type reaching that type alone.
    // **AND 02 §7's BINDING** (the 4a review's MUST-FIX 3; O-411): on the card's own Resist, unless an
    // area this card placed has already asked this creature its first Test; on an area's Test card,
    // the row `postAreaTest` wrote for the creature's first.
    let bindingHere = false;
    let bindingArea = null;
    const bindingClaims = [];
    if (purpose === "spell" || purpose === "area") {
      let rows = message.flags?.["azeroth-rpg"]?.resistBanes ?? [];
      if (purpose === "spell") {
        const bindingLabel = game.i18n.localize("AZEROTH.Essence.Empower.binding");
        const isBinding = r => r?.binding === true || (message.flags?.["azeroth-rpg"]?.empower?.binding === true && r?.name === bindingLabel);
        if (rows.some(isBinding)) {
          const placed = regionsOfCard(message).filter(r => r.flags?.["azeroth-rpg"]?.binding);
          if (placed.some(r => !bindingOnArea(r, actor) || BINDING_CLAIMS.has(bindingKey(r, actor)))) rows = rows.filter(r => !isBinding(r));
          else {
            bindingHere = true;
            for (const r of placed) bindingClaims.push(bindingKey(r, actor));
          }
        }
      }
      // **AN AREA TEST'S BANE IS SPENT BY ITS ROLL** (the lead, on the 4c review's Q6: *"6 - Only on
      // creature's roll"*; D-1100): the row `postAreaTest` wrote stands only while the area still owes
      // this creature its first Bane, and the roll below records it as spent.
      if (purpose === "area" && rows.some(r => r?.binding === true)) {
        const at = message.flags?.["azeroth-rpg"]?.area ?? null;
        const region = game.scenes?.get(at?.sceneId ?? "")?.regions?.get(at?.regionId ?? "") ?? null;
        if (region && (!bindingOnArea(region, actor) || BINDING_CLAIMS.has(bindingKey(region, actor)))) rows = rows.filter(r => r?.binding !== true);
        else if (region) {
          bindingArea = region;
          bindingClaims.push(bindingKey(region, actor));
        }
      }
      const worn = resistBanesOn(rows, actor.system?.creatureType ?? null);
      if (worn) talentBanes = talentBanes ? { banes: talentBanes.banes + worn.banes, names: [...talentBanes.names, ...worn.names] } : worn;
    }
    // **WHAT THE CASTER'S TALENTS DO TO THIS RESIST** (the class talent audit; D-1890, D-1891): 04's
    // Shattering Cold's Bane on a Frost spell's Resist for a creature the caster has Slowed or
    // Entangled (its own effects' `laidBy`), and Malediction's -1 a rank on a curse that deals no
    // damage - a spell's card or 02's Curse's own feature card (`resistTalentsOn`).
    let talentModifiers = [];
    {
      const cardFlags = message.flags?.["azeroth-rpg"] ?? {};
      const featureUse = !purpose && cardFlags.kind === "feature";
      if (purpose === "spell" || featureUse) {
        const caster = purpose === "spell" ? casterOf(message) : maker;
        const featureName = featureUse ? (caster?.items?.get?.(cardFlags.itemId)?.name ?? null) : null;
        const read = caster?.type === "character" && typeof caster.takenTalents === "function"
          ? resistTalentsOn(caster.takenTalents(), {
            spell: purpose === "spell" ? (cardFlags.spellName ?? null) : null, feature: featureName,
            school: cardFlags.castSchool ?? null, damages: Array.isArray(cardFlags.damageByTarget) ? cardFlags.damageByTarget.some(r => Number(r?.damage) > 0) : Number(cardFlags.damage) > 0,
            caster: caster.uuid, effects: [...(actor.effects ?? [])].map(e => ({ active: e.active, statuses: [...(e.statuses ?? [])], flags: e.flags }))
          }) : null;
        if (read?.banes > 0) talentBanes = talentBanes ? { banes: talentBanes.banes + read.banes, names: [...talentBanes.names, ...read.banesBy] } : { banes: read.banes, names: read.banesBy };
        if (read?.modifiers?.length) talentModifiers = read.modifiers;
      }
    }
    // **02 §7's TOME OF SILVER AND ASH AND STUDIED** (the Witch Hunter plan's wave 2a-A): the weakness Bane a Sign's or
    // a bomb's card records, judged against this resister's own type (`WEAKNESS_CARD_FLAG`), and Studied's Boon where
    // the resister is a Witch Hunter and the card's maker is of a Studied type (`effects/witch-hunter-tome.mjs`).
    const whResist = resistLinesFor({ flags: message.flags?.["azeroth-rpg"] ?? {}, resister: actor, maker });
    if (whResist.banes) talentBanes = talentBanes ? { banes: talentBanes.banes + whResist.banes.banes, names: [...talentBanes.names, ...whResist.banes.names] } : whResist.banes;
    // **04's SPELLBREAKER TALENTS ON A RESIST** (agent SB-B): Spellproof Mind's and Answering Ward's Boon, Silencing
    // Strike's and Bound Thrall's Bane (`effects/spellbreaker-talents.mjs#sbResistLines`).
    if (sbResist.banes) talentBanes = talentBanes ? { banes: talentBanes.banes + sbResist.banes.banes, names: [...talentBanes.names, ...sbResist.banes.names] } : sbResist.banes;
    // **04's FORM OF N'ZOTH** (agent VC-B): its Bane on a Spirit Test against the Voidcaller (`vcResistLines`).
    if (vcResist.banes) talentBanes = talentBanes ? { banes: talentBanes.banes + vcResist.banes.banes, names: [...talentBanes.names, ...vcResist.banes.names] } : vcResist.banes;
    // 04's Ghostly Strike on a Kidney Shot made while hidden (the Rogue rework): the Bane the card recorded.
    talentBanes = kidneyResistBanes(talentBanes, message.flags?.["azeroth-rpg"], button.dataset.kidneyIndex, purpose);
    if (purpose === "poison" && maker && typeof maker.takenTalents === "function") {
      const vile = poisonTestBanesFor(maker.takenTalents());
      const suffering = vile.banes > 0 && tickEffectsOf(actor).some(e => isPoisonTickBy(e.flags?.["azeroth-rpg"]?.tick ?? null, maker.uuid));
      if (suffering) talentBanes = { banes: vile.banes, names: [vile.name] };
    }
    // **04's DRAWN ACROSS: *A Boss makes the Test with a Boon*** (the Legacy branches'
    // door 25): the feature card's own Resist, its halving on the card, a Boss resisting.
    const featureCard = !purpose && message.flags?.["azeroth-rpg"]?.kind === "feature";
    // **ONLY THE CREATURE THE USE NAMED RESISTS IT** (04's Thrall of the Banshee and Drawn
    // Across: *a creature within 30 feet makes a Spirit Resilience Test*; the B3 review):
    // the card records it, and anybody else pressing the Resist rolls nothing - it bound
    // or halved whoever the presser held selected, a Boss included.
    if (featureCard && refuseGadgetTarget(message, actor)) continue;
    const namedOnCard = featureCard ? (message.flags["azeroth-rpg"].thrall?.target ?? message.flags["azeroth-rpg"].halvesDealt?.target ?? null) : null;
    if (namedOnCard && !namesCreature(namedOnCard, actor.uuid)) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.Card.NotNamed", { name: actor.name, target: namedOnCard.name ?? "" }));
      continue;
    }
    const halving = featureCard ? (message.flags["azeroth-rpg"].halvesDealt ?? null) : null;
    const racialBoon = irradiatedMemory(actor.takenTalents?.() ?? [], { resilience, poison: purpose === "poison" });
    const bossBoon = halving?.bossBoon === true && actor.system?.isBoss === true;
    // **02 §7's MEDALLION WARNING** (*you may use your Reaction to give one ally you can see a Boon on its Resilience
    // Test against that spell*; wave 2a-B, D-2076): the one-shot Boon the warning laid on this creature, keyed to THIS
    // spell's card - an automatic line, spent once the Test is rolled (`effects/witch-hunter-features.mjs`).
    const warnedBoon = purpose === "spell" ? medallionWarnedOn(actor, message.id) : null;
    // **07 §14's HOLLOW CALM** (*a Boon on Spirit Resilience Tests against being Charmed*; VC-C2): where the card's
    // failure lays Charmed, read off the resister's own effects.
    const calmLays = [...(message.flags?.["azeroth-rpg"]?.onFail?.statuses ?? []), ...(message.flags?.["azeroth-rpg"]?.onFailInflicts ?? []).map(r => (typeof r === "string" ? r : r?.id ?? null))];
    const calmBoon = hollowCalmBoon([...(actor.effects ?? [])], { resilience, lays: calmLays });
    // **02's ASPECT OF THE WILD** (*a Boon on Body Resilience Tests against poison and disease*; the Ranger rework): the
    // aura door's laid effect on the resister, on a card whose Test is a poison's or a disease's.
    const wildBoon = wildBoonOn(actor, { resilience, purpose, afflict: message.flags?.["azeroth-rpg"]?.kind === "ability" ? (message.flags["azeroth-rpg"].afflict?.kind ?? null) : null });
    const talentBoons = racialBoon || bossBoon || whResist.boons || warnedBoon || sbResist.boons || calmBoon || wildBoon ? {
      boons: (racialBoon?.boons ?? 0) + (bossBoon ? 1 : 0) + (whResist.boons?.boons ?? 0) + (warnedBoon ? 1 : 0) + (sbResist.boons?.boons ?? 0) + calmBoon + wildBoon,
      names: [...(racialBoon?.names ?? []), ...(bossBoon ? [halving.name] : []), ...(whResist.boons?.names ?? []), ...(warnedBoon ? [warnedBoon.name] : []), ...(sbResist.boons?.names ?? []),
        ...(calmBoon ? [game.i18n.localize("AZEROTH.VcSpell.HollowCalm.Name")] : []),
        ...(wildBoon ? [game.i18n.localize("AZEROTH.Aspect.Name.wild")] : [])]
    } : null;
    const tie = link ?? (area ? areaTestLink(message, actor) : null);
    if (escapeHeld || poisonHeld) ESCAPE_PRESSES.add(message.id);
    // Binding's claim, taken with no await since its check above (one step with its record below).
    for (const k of bindingClaims) BINDING_CLAIMS.add(k);
    let result = null;
    try {
      result = await resilienceWithDialog(actor, resilience, null, { dc: poisonHeld?.dc ?? dc, link: tie, source, against, againstSchool: purpose === "spell" ? (message.flags?.["azeroth-rpg"]?.castSchool ?? null) : null, ...(talentBanes ? { talentBanes } : {}), ...(talentBoons ? { talentBoons } : {}), ...(talentModifiers.length ? { talentModifiers } : {}) });
      // **BINDING IS SPENT BY THE ROLL, RECORDED INSIDE ITS CLAIM** (D-1100; the fix run 4 review):
      // the card's own Resist was this creature's first Test, so every area the card placed records
      // it and the area's Test asks it with no second Bane (02 §7's Binding; O-411); an area Test
      // this creature rolled was its first, so the area records the Bane spent.
      if (bindingHere && result) {
        for (const region of regionsOfCard(message)) {
          if (region.flags?.["azeroth-rpg"]?.binding) await recordAreaMark(region, "binding", actor.uuid);
        }
      }
      if (bindingArea && result) await recordAreaMark(bindingArea, "binding", actor.uuid);
      // The Medallion's warning is one Boon on one Test: spent by the roll (D-2076).
      if (warnedBoon && result) await spendMedallionWarning(actor, message.id);
      // Answering Ward's Boon is one Boon on one Test, and at rank 2 its success gives the Warden a point (agent SB-B).
      if (result && actor.getFlag?.("azeroth-rpg", "sbAnswered")?.[message.id]) {
        await (await import("../effects/spellbreaker-talents.mjs")).sbAfterResistTest({ message, actor, passed: (result.rolls?.[0]?.outcome ?? result.outcome)?.success === true })
          .catch(err => console.warn("azeroth-rpg | Answering Ward", err));
      }
      if (snakeTrap && typeof result?.rolls?.[0]?.outcome?.success === "boolean"
        && !(await claimSnakeTrapCatch(message, actor, result))) {
        ui.notifications?.warn(game.i18n.localize("AZEROTH.SnakeTrap.CatchRefused"));
        continue;
      }
      if (relapseHeld && typeof result?.rolls?.[0]?.outcome?.success === "boolean") {
        const claimed = await claimCardPress(message, { kind: "once", press: "relapse" });
        if (!claimed.ok) {
          ui.notifications?.warn(game.i18n.localize("AZEROTH.Afflictions.Relapse.Unavailable"));
          continue;
        }
      }
      // **A GRAFT'S TEST IS MADE ONCE** (the lead's Q7 of the 4b review): the press claimed on the
      // card before anything lands, so a double press or two clients at once land once.
      if (purpose === "graft" && typeof result?.rolls?.[0]?.outcome?.success === "boolean") {
        const claimed = await claimCardPress(message, { kind: "once", press: "graftTest" });
        if (!claimed.ok) {
          ui.notifications?.warn(game.i18n.localize("AZEROTH.GraftRider.Already"));
          continue;
        }
      }
      if (poisonHeld && typeof result?.rolls?.[0]?.outcome?.success === "boolean") {
        const claimed = await claimCardPress(message, { kind: "once", press: "poisoned" });
        if (!claimed.ok) {
          ui.notifications?.warn(game.i18n.localize("AZEROTH.DredgePoison.ShedUnavailable"));
          continue;
        }
      }
      // **THE PRESS FIRST, THEN THE ACTION** (the review of D-778; D-768's order and
      // `claimCardPress`'s rule: a card's press is claimed on the card before
      // anything is spent). The prompt is answered ONCE: a press another client
      // recorded first refuses here with the action kept, and the in-flight mark
      // holds until the claim has landed. Then an escape on the creature's own
      // action spends it (the Snare's rule); a budget another door emptied in
      // between refuses in its own words, the press recorded and nothing landed.
      if (purpose === "escape" && result) {
        if (!currentEscape(actor, escapeHeld.effect, escapeHeld.escape)) continue;
        // The talent or budget may change while the popup is open. Refuse an
        // unaffordable new cost before consuming this prompt's one press.
        const action = escapeAction(actor.takenTalents?.() ?? [], escapeHeld.escape);
        const short = action ? game.system.azeroth.workflows.turnBudgetRefusal(actor, action) : null;
        if (short) {
          ui.notifications?.warn(game.i18n.format(short.reason, short.params ?? {}));
          continue;
        }
        const claimed = await claimCardPress(message, { kind: "once", press: "escape" });
        if (!claimed.ok) {
          const why = !claimed.reason || claimed.reason === "AZEROTH.TalentLine.Pressed" ? "AZEROTH.Escape.Already" : claimed.reason;
          ui.notifications?.warn(game.i18n.format(why, { name: actor.name }));
          continue;
        }
        if (!currentEscape(actor, escapeHeld.effect, escapeHeld.escape)) continue;
        if (escapeHeld.escape.on === "action" && !(await game.system.azeroth.workflows.spendTurnBudget(actor, escapeAction(actor.takenTalents?.() ?? [], escapeHeld.escape)))) continue;
      }
    } finally {
      if (escapeHeld || poisonHeld) ESCAPE_PRESSES.delete(message.id);
      for (const k of bindingClaims) BINDING_CLAIMS.delete(k);
    }
    if (gadgetDelivery) {
      if (!result) continue;
      const claimed = await gadgetResistanceRequest({ messageId: message.id, resultId: result.id,
        override: gadgetOverride, expected: gadgetPrevious });
      if (!claimed.ok) {
        ui.notifications?.warn(game.i18n.localize('AZEROTH.Card.GadgetResistPending'));
        continue;
      }
    }
    // The Snare's action, now that the Test is confirmed; a budget another press
    // emptied in the meantime refuses in its own words and nothing lands.
    if (purpose === "snare" && result) {
      if (!currentSnare().length) {
        ui.notifications?.warn(game.i18n.format('AZEROTH.Snare.NotCaught', {name:actor.name}));
        continue;
      }
      if (!(await game.system.azeroth.workflows.spendTurnBudget(actor, escapeAction(actor.takenTalents?.() ?? [], { condition: "entangled", action: SNARE.action })))) continue;
    }
    if (purpose === "reach" && result && !(await game.system.azeroth.workflows.spendTurnBudget(actor, "half"))) continue;
    // (02 §7's Binding is recorded inside its claim, straight after the roll above.)
    const passed = result?.rolls?.[0]?.outcome?.success === true;
    // **04's FROZEN IN TERROR AND TERROR INCARNATE** (agent VC-B: *already Frightened of you*): who the creature was
    // Frightened by before this Test landed anything.
    const fearBefore = [...(actor?.effects ?? [])].filter(e => !e.disabled && e.statuses?.has?.("frightened")).flatMap(e => e.flags?.["azeroth-rpg"]?.laidBy ?? []);
    // **02 §7's THE BLOOD ROYAL, LANDED** (the San'layn and Sovereign plan's F2): the creature's failure
    // takes its Health here, where it is owned, and the Sovereign's answerer writes the Vitae. One landing
    // a card. **AND THE SOVEREIGN'S WILL LANE** (R17: *"The target failing any resilience test from the
    // Sovereign should provide 1 tribute once per round"*, **"Your prey"**): a feeding's, a spell's, a
    // feature's or an escape's failure against the Sovereign whose prey this is. Guarded, so a throw never
    // skips what the Test lands next.
    if (result) {
      if (resistCanReachCore({ purpose, uuid: actor.uuid, tokenUuid: actor.token?.uuid ?? null, marks: preyMarksOf(game.actors) })) try {
        const { feedingAfterTest, tributeAfterResist } = await import("../effects/sovereign-core.mjs");
        if (purpose === "feeding") await feedingAfterTest({ message, actor, passed, result });
        await tributeAfterResist({ message, actor, maker, purpose, passed, result });
      } catch (err) {
        console.warn("azeroth-rpg | the Sovereign's Test", err);
      }
      // 07 §17's Gaze from the Throne: *On a success the spell ends and the target feels watched* (D-1240).
      if (purpose === "spell" && passed && sovereignCardFlags(message.flags?.["azeroth-rpg"])) {
        try {
          const { sovereignSpellAfterPass } = await import("../effects/sovereign-spells.mjs");
          await sovereignSpellAfterPass({ message, actor });
        } catch (err) {
          console.warn("azeroth-rpg | a Sovereign spell's passed Resist", err);
        }
      }
    }
    // **WHAT A GRAFT'S FAILED TEST LANDS** (the lead's Q7 of the 4b review: *"auto"*): Meat Hook's
    // pull, Grasping Arms' Entangled, Plague Bladder's Poisoned (`effects/graft-riders.mjs`).
    if (purpose === "graft" && result) {
      const { graftTestLanded } = await import("../effects/graft-riders.mjs");
      for (const line of await graftTestLanded({ actor, message, passed })) ui.notifications?.info(line);
    }
    // **WHO HAD SLOWED IT WHEN IT FAILED** (04's Arrested Moment: *when a creature you have
    // Slowed fails a Resilience Test*; the live fix): read BEFORE this Test's failure lays
    // anything, so a Slowed this very failure lays (Stutter's, Sand Breath's) is not one the
    // creature already had - the Stun is the second spell's, as *also* says.
    const slowedBefore = actor.effects.filter(e => e.active !== false && e.statuses?.has?.("slowed")).flatMap(e => e.flags?.["azeroth-rpg"]?.[LAID_BY_FLAG] ?? []);
    // The Snare's escape, landed (D-773): a pass ends the Entangled, and 04's
    // Entrapment deals its 5 as the creature pulls clear - untyped, as 08 §12's
    // *N damage* is (D-770), and no attack.
    if (purpose === "snare" && result && passed) {
      // Only the Entangled this Snare laid (the architect's review of D-773).
      const held = currentSnare().map(effect => effect.id);
      if (!held.length) continue;
      const removed = await actor.deleteEmbeddedDocuments("ActiveEffect", held);
      if (held.some(id => actor.effects.has(id) || !removed?.some(effect => effect.id === id))) {
        ui.notifications?.warn(game.i18n.localize('AZEROTH.Snare.EscapeUnconfirmed'));
        continue;
      }
      const trap = maker && typeof maker.takenTalents === "function" ? snareEscapeFor(maker.takenTalents()) : null;
      const lines = [game.i18n.format("AZEROTH.Snare.Escaped", { name: actor.name })];
      if (trap) {
        const before = actor.system?.health?.value ?? 0;
        // Halved where the Snare's maker is under 04's Drawn Across (the B3 review).
        await actor.applyDamage(halvedAmount(trap.damage, dealtHalvedBy(maker)), { struck: true, attack: false, location: "body", type: null, by: maker });
        lines.push(game.i18n.format("AZEROTH.Snare.Entrapment", { talent: trap.name, name: actor.name, n: Math.max(0, before - (actor.system?.health?.value ?? before)) }));
      }
      await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: lines.map(l => `<p class="azeroth-drain">${l}</p>`).join(""), flags: { "azeroth-rpg": { kind: "snareEscape" } } });
    }
    // **04's INTIMIDATION** (D-773): *... or takes a Bane for one round per rank* -
    // on every Test (MY READING), lasting, its span the creature's own rounds.
    if (purpose === "intimidation" && result && !passed) {
      const row = (message.flags?.["azeroth-rpg"]?.intimidations ?? [])[Number(button.dataset.intimidateIndex)] ?? null;
      // What this failure lays is marked with the card's row (O-868; FIX-2), for a Take the Blow made afterwards.
      const beforeLaid = [...(actor.effects ?? [])].map(e => e.id);
      if (row?.bane) {
        const span = spellTiming(actor, { value: row.bane.rounds, units: "rounds", expiry: "turnEnd" });
        const laid = await layBane({ victim: actor, kind: row.bane.kind, banes: row.bane.banes, source: row.name, by: maker, lasting: true, span });
        if (laid) ui.notifications?.info(game.i18n.format("AZEROTH.Intimidation.Laid", { name: actor.name, talent: row.name, n: row.bane.rounds }));
      }
      // **A CONDITION FOR ITS ROUNDS** (04's Keening Arrows: *or is Frightened of you for
      // one round per rank*; the Legacy branches' door 26), through the one landing
      // door, the striker its layer - out of a fight a round of the world's clock.
      if (row?.condition && AZEROTH.conditions?.[row.condition]) {
        const rounds = Math.max(1, Math.trunc(Number(row.rounds)) || 1);
        const span = roundsOrClock(actor, rounds);
        const landed = await inflictCondition({ victim: actor, id: row.condition, by: maker, name: actor.name, until: span });
        if (landed.landed) ui.notifications?.info(game.i18n.format("AZEROTH.HitTest.Laid", { name: actor.name, talent: row.name, condition: game.i18n.localize(AZEROTH.conditions[row.condition]), n: rounds }));
      }
      // 08 §5's Plaguebound: *On SL 2, Body Resilience at DC 12 or 1 Fatigue*.
      if (row?.fatigue > 0) await plagueboundFailed(actor, row);
      await stampHitResist(actor, message, button, beforeLaid);
    }
    // **02's KIDNEY SHOT** (the Rogue rework, 0.20.0): a failure loses the Reaction and is Slowed, or Stunned at X 4 or
    // more and never a Boss (`effects/rogue-rework.mjs#kidneyFailed`), marked with the card's row for a Take the Blow.
    if (purpose === "kidney" && result && !passed) {
      const beforeLaid = [...(actor.effects ?? [])].map(e => e.id);
      await (await import("../effects/rogue-rework.mjs")).kidneyFailed({ message, button, actor, maker });
      await stampHitResist(actor, message, button, beforeLaid);
    }
    // **02's CURSE** (*If they fail, all Tests they make have a Bane for 1 minute*;
    // D-775): the feature card's own Resist, a failure laying the Bane on every Test
    // for the minutes the card recorded - Malediction's and Everlasting
    // Affliction's added. Nothing laid it before; the Test was a bare roll.
    const curse = !purpose && message.flags?.["azeroth-rpg"]?.kind === "feature" ? (message.flags["azeroth-rpg"].curse ?? null) : null;
    if (curse && result && !passed) {
      const minutes = Math.max(1, Math.trunc(Number(curse.minutes)) || CURSE.minutes);
      const span = spellTiming(actor, actor.activeFight?.() ? { value: minutes * 10, units: "rounds", expiry: "turnEnd" } : { value: minutes, units: "minutes" });
      const laid = await layBane({ victim: actor, kind: CURSE.bane.kind, banes: CURSE.bane.banes, source: CURSE.feature, by: maker, lasting: true, span });
      if (laid) ui.notifications?.info(game.i18n.format("AZEROTH.Curse.Laid", { name: actor.name, n: minutes }));
    }
    // **04's DRAWN ACROSS** (*On a failure, the damage it deals is halved, rounded down,
    // until the end of its next turn*; door 25): a state on the creature that failed, its
    // own span, read by every damage door off the blow's source (`rules/legacy-uses.mjs
    // #dealtHalvedBy`) - an effect like any laid one, which Dispel may end.
    if (halving && result && !passed) {
      const laid = await layState(actor, {
        flag: HALVES_DEALT_FLAG, data: { source: halving.name, by: halving.by ?? null }, img: "icons/svg/downgrade.svg",
        span: untilEndOfNextTurnOrRound(actor),
        name: game.i18n.format("AZEROTH.HalvesDealt.Name", { source: halving.name }),
        description: `<p>${game.i18n.format("AZEROTH.HalvesDealt.Text", { source: halving.name })}</p>`,
        sameAs: raw => raw?.source === halving.name
      });
      if (laid) ui.notifications?.info(game.i18n.format("AZEROTH.HalvesDealt.Laid", { name: actor.name, source: halving.name }));
    }
    // **04's THRALL OF THE BANSHEE** (*or is **Charmed** by you for one minute, obeys your
    // spoken commands and acts on your Initiative*; door 25): bound on the GM's client
    // through D-643's bond on the creature's own token (the lead, 2026-10-22), and no
    // ownership granted; a refusal there (a Boss, a creature bound already) said in words.
    const thrallRec = featureCard ? (message.flags["azeroth-rpg"].thrall ?? null) : null;
    if (thrallRec && result && !passed) {
      const done = await thrallOn({ target: actor, message });
      if (done.refused) ui.notifications?.warn(game.i18n.format(done.refused, { name: thrallRec.source ?? "", target: actor.name, owner: thrallRec.ownerName ?? "" }));
      else ui.notifications?.info(game.i18n.format(done.bound ? "AZEROTH.Thrall.Bound" : "AZEROTH.Thrall.NotBound", { name: actor.name, owner: thrallRec.ownerName ?? "", n: thrallRec.minutes ?? 1 }));
    }
    // **A FAILED RESIST ON A FEATURE'S CARD LANDS WHAT ITS TEST GOVERNS, AT ONCE** (the
    // lead: *"Land automatically"*; the B6 fix): each condition the card marks `onFail`
    // (`rules/resisted.mjs#governed`) - 04's Thunder Clap's Prone, The Vault Opens'
    // Entangled, Bad Mojo's Stun - through the Inflict door (`effects/inflict.mjs`), with
    // the escape its Use recorded for it, Permafrost's feet on a Slowed and the span its
    // button gives it, the card's speaker its layer: here, on the client that rolled the
    // Test, which owns the creature. What the Test leaves alone (Thunder Clap's Slowed)
    // the Use laid at once on every creature it measured (`rules/area-gather.mjs
    // #landsAtOnce`), or keeps its button where it measured none; a governed one's
    // button goes once the Test is recorded.
    // A creature's ability's card lands its governed condition the same way (the B8a2 pass:
    // 14's Wild Kodo's *or takes 3 damage and is knocked **Prone***).
    const abilityCard = !purpose && message.flags?.["azeroth-rpg"]?.kind === "ability";
    const flash = featureCard && result && !passed ? gadgetByKey(message.flags["azeroth-rpg"].featureKey) : null;
    if (flash?.onUse?.nextAttackBane) {
      const laid = await layBane({ victim: actor, kind: "attack", banes: flash.onUse.nextAttackBane,
        source: flash.name, by: maker, lasting: false, span: untilEndOfNextTurnOrRound(actor) });
      if (laid) ui.notifications?.info(game.i18n.format("AZEROTH.Gadget.FlashLanded", { name: actor.name }));
    }
    if (flash?.onUse?.shrink) {
      const amount = Math.min(4, Math.max(1, Math.trunc(Number(message.flags["azeroth-rpg"].gadgetShrink?.amount)) || 1));
      const prior = actor.effects.filter(e => e.getFlag("azeroth-rpg", SHRINK_FLAG)?.by === maker?.uuid);
      if (prior.length) await actor.deleteEmbeddedDocuments("ActiveEffect", prior.map(e => e.id));
      await actor.createEmbeddedDocuments("ActiveEffect", [{
        name: flash.name, img: "systems/azeroth-rpg/assets/art/items/inv_gizmo_09.png",
        origin: maker?.uuid, description: game.i18n.format("AZEROTH.Gadget.ShrinkEffect", { n: amount }),
        ...untilEndOfNextTurnOrRound(actor),
        flags: { "azeroth-rpg": { [SHRINK_FLAG]: { amount, by: maker?.uuid ?? null } } }
      }]);
      ui.notifications?.info(game.i18n.format("AZEROTH.Gadget.ShrinkLanded", { name: actor.name, n: amount }));
    }
    // AND A SIGNATURE'S (08 §20, D-910): Gorehowl's Hellscream and the
    // Serpent-Fang's The Prophet's Command lay their condition on whoever
    // fails, through the same door. Only a card that recorded `onFailInflicts`
    // lands anything, so no Signature card before D-910 does.
    const signatureCard = !purpose && message.flags?.["azeroth-rpg"]?.kind === "signature";
    const failLands = (featureCard || abilityCard || signatureCard) && result && !passed ? (message.flags["azeroth-rpg"].onFailInflicts ?? []) : [];
    if (failLands.length) {
      const cardFlags = message.flags["azeroth-rpg"];
      const laid = [];
      for (const f of failLands) {
        if (!AZEROTH.conditions?.[f?.condition]) continue;
        // D12: where the ability names the carrier it lays, the carrier holds Poisoned / Diseased itself.
        if (cardFlags.afflict && (f.condition === "poisoned" || f.condition === "diseased")) continue;
        if (cardFlags.featureKey === "ability:seduction" && f.condition === "charmed") {
          const { requestSeduction } = await import("../effects/seduction-use.mjs");
          const delivery = await requestSeduction({ message, result });
          if (delivery?.ok) laid.push(game.i18n.localize(AZEROTH.conditions.charmed));
          else if (!delivery?.immune) ui.notifications?.warn("Seduction's charm could not be confirmed. Check the effect and card records before retrying.");
          continue;
        }
        const caster = f.until === "casterTurnStart" || f.until === "casterTurnEnd" ? casterOf(message) : null;
        // The Champion's Dread Presence and Bronze Drake Breath: the creature's own next turn (stage 2B).
        // *Until the end of its next turn* - the creature's own (04's Shadowfury; the class talent audit, D-1891).
        const until = f.until === "targetTurnEnd" ? untilEndOfNextTurnOrRound(actor)
          : f.until === "endOfNextTurn" && CREATURE_TURN_SPANS.includes(cardFlags.featureKey) ? untilEndOfNextTurnOrRound(actor)
          : f.until === "casterTurnStart" ? (caster ? (untilNextTurn(caster) ?? null) : null)
          // 04's Whisper of Madness: *until the end of your next turn*, the user's, held to the
          // world's clock out of a fight (D-778; stage 3A).
          : f.until === "casterTurnEnd" ? (caster ? untilEndOfNextTurnOrRound(caster) : null)
          : (f.until === "minute" ? minuteSpan(actor)
            : f.until === "endOfNextTurn" && (gadgetByKey(cardFlags.featureKey) || cardFlags.featureKey === "ability:seduction" || cardFlags.featureKey === "ability:frost-shock") ? untilEndOfNextTurnOrRound(actor) : (f.until || null));
        // **04's DEEP LULL** (*A creature your **Lull Sign** leaves **Charmed** stays Charmed 1 more round per rank*): the
        // rounds the card carries laid on the span, a fight's by a round of turns each (`lengthenSpan`).
        const lengthened = Number(f.moreRounds) > 0 && until && typeof until === "object"
          ? lengthenSpan(until, f.moreRounds, { turnsPerRound: actor.activeFight?.()?.turns?.length ?? 1 }) : until;
        const escape = cleanEscape(cardFlags.inflictEscapes?.[f.condition] ?? null);
        const marks = {
          ...(escape?.condition === f.condition ? { [ESCAPE_FLAG]: escape } : {}),
          ...(f.condition === "slowed" && Number(cardFlags.slowing?.feet) > 0 ? { [SLOWED_FEET_FLAG]: cardFlags.slowing } : {}),
          // 08 §20's Emerald Slumber (D-911): *until it takes damage*, which the damage door ends.
          ...(f.endsOnDamage === true ? { [ENDS_ON_DAMAGE_FLAG]: { source: cardFlags.title ?? "" } } : {}),
          // **A SCORCHED OR A BLEEDING THAT NAMES ITS SOURCE** (A1 adds them from separate sources; R8, D-1866): the
          // card's `failLayer` (02's Ember Sign, wave 2a-B), so two Ember Signs from one hunter keep the higher.
          ...((f.condition === "scorched" || f.condition === "bleeding") && typeof cardFlags.failLayer === "string" && cardFlags.failLayer ? bleedSourceMark(cardFlags.failLayer) : {}),
          // A Voidcaller's Dread Gaze and The Unbearable Truth name themselves on what they lay (slice VC-D).
          ...vcCardDreadMarks(cardFlags.featureKey, f.condition)
        };
        const landing = await inflictCondition({ victim: actor, id: f.condition, value: f.value ?? null, by: maker, name: actor.name, until: lengthened, marks });
        if (landing?.landed) laid.push(game.i18n.localize(AZEROTH.conditions[f.condition]));
      }
      if (laid.length) ui.notifications?.info(game.i18n.format("AZEROTH.Card.OnFailLanded", { name: actor.name, conditions: laid.join(", ") }));
    }
    // **04's TYPHOON AND ITS HURRICANE PATCH** (0.20.0): the push a FAILED Test makes (`effects/druid-rework.mjs#pushOnFail`).
    if (featureCard && result && !passed && message.flags?.["azeroth-rpg"]?.failPush) await (await import("../effects/druid-rework.mjs")).pushOnFail({ message, actor, by: maker });
    // **A WITCH HUNTER'S BOMB, BEYOND ITS CONDITIONS** (08 §12's Silver dust: *regains no Health and loses **Immune
    // (Physical)***, to the end of its next turn; wave 2a-A): on a failure, on this client, which owns the creature.
    if (featureCard && result && !passed && message.flags?.["azeroth-rpg"]?.[BOMB_CARD_FLAG]) await bombResisted({ message, actor, passed });
    // **08 §20's THE SUNWELL'S TORRENT** (*On a failure one spell it is sustaining ends, of
    // its choice*; D-912): the creature that failed - whoever pressed its Resist - picks one
    // of its Sustains through the one chooser, ended through `workflows.endSustain`, the one
    // door that ends a Sustain. One held is ended without asking.
    if (signatureCard && result && !passed && message.flags["azeroth-rpg"].onFailEnds === "sustain") {
      const held = (actor.getFlag?.("azeroth-rpg", "sustaining") ?? []).filter(s => s?.name);
      if (held.length) {
        const flow = game.system.azeroth.workflows;
        const owner = casterOf(message)?.items?.get?.(message.flags["azeroth-rpg"].itemId ?? "") ?? { id: message.id, name: message.flags["azeroth-rpg"].title ?? "" };
        const pick = held.length === 1 ? { index: 0 } : await flow.chooseOption(owner, held.map((s, i) => ({ key: String(i), index: i, name: s.name, description: "" })), null,
          { prompt: game.i18n.format("AZEROTH.Signature.SustainEndsPrompt", { name: actor.name }) });
        const entry = pick ? held[Number(pick.index ?? pick.key) || 0] : null;
        if (entry) {
          const ended = await flow.endSustain({ actor, spellId: entry.spellId ?? null, uuid: entry.uuid ?? null, cast: entry.cast ?? null, notice: "AZEROTH.Combat.SustainDropped" });
          if (ended !== null) ui.notifications?.info(game.i18n.format("AZEROTH.Signature.SustainEnded", { name: actor.name, spell: entry.name, source: message.flags["azeroth-rpg"].title ?? "" }));
        }
      }
    }
    // **A CREATURE'S POISON OR DISEASE** (D12): the ability named what it lays, and a failed
    // Test lays the carrier (`automation.afflict`), at the ability's own DC.
    const afflictRow = abilityCard && result && !passed ? message.flags?.["azeroth-rpg"]?.afflict ?? null : null;
    if (afflictRow) {
      if (afflictRow.kind === "disease") await afflictDisease({ victim: actor, key: afflictRow.key, by: maker });
      else await afflictPoison({ victim: actor, name: afflictRow.name, key: afflictRow.key, dc: afflictRow.dc, resilience: afflictRow.resilience ?? "body", carried: afflictRow.value ?? 1, by: maker });
    }
    // **WHAT A BOSS ACTION'S FAILED TEST LANDS** (D-809): its forced move through the
    // spell card's own record and door (Knock Aside's throw, Drag Under's pull), and
    // the rest of its plan - Mana lost, Armor Points, a Bane, a side, a mark - through
    // `effects/boss-doors.mjs#bossFailLands`, here, on the client that rolled the Test.
    // **AND A CLASS FEATURE'S** (02's Death Grip: *On a failure you pull it into an unoccupied
    // space within your reach*; the Death Knight plan's door 5): the pull the Use worked out at
    // the press, on the feature card, landed through the same door - and Death Grip's size rule
    // (`forcedIgnoresSize`: *ignores size limits unless the target is a Boss*) rides with it.
    const featureForced = !purpose && message.flags?.["azeroth-rpg"]?.kind === "feature";
    if ((abilityCard || featureForced) && result && !passed) {
      const forcedA = cleanForced(message.flags?.["azeroth-rpg"]?.forced ?? null);
      if (forcedA?.on === "fail") {
        const token = resisterToken(actor, source);
        const from = forcedFromOf(message, forcedA, token?.parent ?? null);
        // A feature card's pull names its feature, so the move writes the record its `arrive` cue
        // plays from (02's Death Grip; D-1015, O-383): the key the card was filed under, the user's
        // token it recorded and the (user, feature) pair its privacy was noted under.
        const fFlags = message.flags?.["azeroth-rpg"] ?? {};
        const pullCue = featureForced && fFlags.featureKey ? {
          key: fFlags.featureKey, by: fFlags.source ?? null, privacy: featurePrivacyKey(message.speaker?.actor ?? null, fFlags.featureKey)
        } : null;
        const r = await forceMove({ token, from, feet: forcedA.feet, toward: forcedA.toward, by: casterOf(message), name: actor.name,
          ignoreSize: message.flags?.["azeroth-rpg"]?.forcedIgnoresSize === "nonBoss" ? "nonBoss" : null, cue: pullCue });
        ui.notifications?.info(forcedWords(r, { toward: forcedA.toward, source: message.flags["azeroth-rpg"].title ?? "" }));
        // **04's ICY GRIP** (*A creature you pull with Death Grip is Slowed until the end of its next
        // turn*; run F4a): only a creature the pull moved, through the knight's Death Grip patch.
        if (featureForced && r?.moved === true && message.flags["azeroth-rpg"].forcedIgnoresSize === "nonBoss") {
          try {
            const { gripPulled } = await import("../effects/death-knight-talents.mjs");
            const said = await gripPulled({ victim: actor, knight: casterOf(message) });
            if (said) ui.notifications?.info(said);
          } catch (err) {
            globalThis.console?.warn("azeroth-rpg | Icy Grip", err);
          }
        }
      }
      if (abilityCard && message.flags?.["azeroth-rpg"]?.bossOnFail) await bossFailLands({ actor, message });
    }
    // **AN AREA'S TEST** (D-757): posted by `effects/area-strikes.mjs#postAreaTest`
    // at the start of a turn in the area or on entering it, and rolled HERE, the
    // spell card's own door - never a second one. What it lands is the area's,
    // and it lands only where its record was written on the card (the final
    // review): a second press lands nothing.
    if (area && result && await recordAreaTest({ message, result })) await areaTestOutcome({ actor, message, result });
    // The dying track (06 SS8): a failure at the turn's start takes a Death Step.
    if (button.dataset.purpose === "deathStep" && result?.rolls?.[0]?.outcome?.success === false) {
      if (!await import("../effects/school-expansion.mjs").then(m=>m.votive(actor))) await actor.takeDeathStep?.();
    }
    // A spell's failure lands the conditions its entry names (2026-09-06),
    // with the spell's own span on the fight's clock (D-628).
    if (button.dataset.purpose === "spell" && result && !result.rolls?.[0]?.outcome?.success) {
      const flags = message.flags?.["azeroth-rpg"] ?? {};
      const timing = spanOn(actor, flags.duration ?? null, casterOf(message));
      if (flags.identifier === "mind-soothe") {
        const { requestMindSoothe } = await import("../effects/mind-soothe.mjs");
        await requestMindSoothe(actor, message, result);
      }
      // **07's ENSLAVE THE DEAD AND PLAGUE OF UNDEATH ON A FAILURE** (the Necromancer plan's door 3):
      // the control laid through the active GM, the creature handed back when its hour ends; the
      // plague's diseases, its tick and the mark its death reads (`effects/necromancer-horde.mjs`).
      if (flags.identifier === "enslave-the-dead") {
        const { requestEnslave } = await import("../effects/necromancer-horde.mjs");
        await requestEnslave(actor, message);
      }
      if (flags.identifier === "plague-of-undeath") {
        const { plagueFailed } = await import("../effects/necromancer-horde.mjs");
        for (const line of await plagueFailed(actor, message)) ui.notifications?.info(line);
      }
      // **WHAT THE LANDED CONDITION CARRIES** (D-778): the escape 07 gives a held or
      // Stunned creature (Frost Nova's, Absolute Zero's ...; O-159), and 04's
      // Permafrost's feet on a Slowed the caster's spell laid (O-165).
      const escape = cleanEscape(flags.escape ?? null);
      let dominationConfirmed = true;
      // **WHAT THIS FAILURE LAID, AND WHAT STOOD BEFORE IT** (the F4b review, S4): by condition,
      // the effect the failure wrote and - where the creature already carried that condition - the
      // older effect's span and escape as they were, read before the shared door rewrites them.
      // The Death Knight's door below keeps the longer span and the older escape.
      const laidByFailure = {};
      // **07 §14's A CREATURE WITH NO MIND** (*is unaffected* / *takes the damage and nothing else*): a mindless
      // creature's failure of a Voidcaller spell lays no condition (`rules/voidcaller-spells.mjs#mindlessSpares`).
      const vcSpared = vcCardFlags(flags) ? mindlessSpares(flags.voidcallerSpell.mindless ?? null, hasNoMind(actor.system ?? {})) : null;
      for (const id of (vcSpared ? [] : (flags.onFail?.statuses ?? []))) {
        if (!AZEROTH.conditions?.[id]) continue;
        // 07's Prismatic Shield: no condition from a spell of the school its caster named (D-2237).
        if (prismaticRefuses(actor, flags.castSchool ?? null, id)) continue;
        // 07 §14's Hollow Calm (*cannot be Frightened by any creature but you*; VC-C2).
        if (hollowCalmRefuses([...(actor.effects ?? [])], id, casterOf(message)?.uuid ?? null)) {
          ui.notifications?.info(game.i18n.format("AZEROTH.VcSpell.HollowCalm.Refused", { name: actor.name }));
          continue;
        }
        // 04's Spellproof Mind at rank 2 on a FAILED Resist too (*a spell cannot make you Charmed or
        // Frightened*; agent SB-B2): the card's Inflict button was the only door that asked.
        if (["charmed", "frightened"].includes(id)) {
          const { spellproofRefusal } = await import("../effects/spellbreaker-talents.mjs");
          if (spellproofRefusal(actor, id)) {
            ui.notifications?.info(game.i18n.format("AZEROTH.SbTalent.Spellproof.Refused", { name: actor.name, condition: game.i18n.localize(AZEROTH.conditions[id]) }));
            continue;
          }
        }
        if (flags.identifier === "fear" && id === "frightened") {
          await layFear(actor, { escape, spellUuid: flags.spellUuid, spellImg: flags.spellImg, timing });
          continue;
        }
        if (["compel", "dominate", "enslave-demon"].includes(flags.identifier) && id === "charmed") {
          const { requestDomination } = await import("../effects/domination-delivery.mjs");
          dominationConfirmed = (await requestDomination(actor, message, result))?.ok === true;
          continue;
        }
        // A failure's own span where the entry names one (07 §12's Sand Breath and Stutter:
        // *until the end of its next turn*), else the spell's - and where the spell names none
        // and holds nothing up, A1's own end (07 §12's Epoch: *it is also Stunned*; D-892).
        const lands = resistLandsUntil({ id, named: failSpan(flags.effectHTML ?? ""), timed: Boolean(timing), sustained: flags.sustained === true });
        const failUntil = lands === "endOfNextTurn" ? untilEndOfNextTurnOrRound(actor) : timing;
        // The condition's OWN effect (D-997): a carrier holding the status (Frost Fever's Slowed)
        // is not the older Slowed, and the failure lays the condition beside it.
        const older = conditionEffectOf(actor.effects, id);
        const had = Boolean(older);
        // The older span is read the way the condition door reads it (`spanReadOf`, with where a
        // turn-counted span sits in its fight, O-384), so the two judgements cannot disagree.
        const prior = older ? {
          effectId: older.id, ...spanReadOf(older),
          duration: foundry.utils.deepClone(older._source?.duration ?? null), start: foundry.utils.deepClone(older._source?.start ?? null),
          escape: foundry.utils.deepClone(older.flags?.["azeroth-rpg"]?.[ESCAPE_FLAG] ?? null)
        } : null;
        const effect = await applyCondition(actor, id, { until: failUntil });
        // `own` is THIS failure's span: the condition door keeps a longer older one (the close
        // review's findings 1 and 2), so the effect alone no longer says what this spell gave it.
        if (effect) laidByFailure[id] = { effectId: effect.id, prior, own: failUntil ? foundry.utils.deepClone(failUntil) : null };
        // **A HELD SPELL'S CONDITION ENDS WITH ITS SUSTAIN** (07 §7; 07 §12's Sand Prison;
        // D-892): the mark every sustained carrier wears, which the active GM's sweep
        // (`effects/sustained-spells.mjs`) reads, on a condition this Test laid.
        // **AND WHETHER IT HOLDS THE CREATURE** (O-303): a cast aimed at creatures, never an area,
        // so the Sustain ends once nobody carries it (`rules/held-sustains.mjs`).
        const holdMark = effect ? sustainedMark({ sustained: flags.sustained === true, cast: flags.cast ?? null, casterUuid: casterOf(message)?.uuid ?? null, had, area: Boolean(flags.area) }) : null;
        if (holdMark) await effect.update({ origin: holdMark.origin, "flags.azeroth-rpg.sustained": holdMark.flags.sustained, "flags.azeroth-rpg.cast": holdMark.flags.cast,
          ...(holdMark.flags.holds === true ? { "flags.azeroth-rpg.holds": true } : {}) });
        // **WHO LAID IT** (the Legacy branches' door 17, which the condition button and
        // `effects/inflict.mjs` already stamp; the Chronomancer live fix): the caster, on the
        // condition's own effect. A spell's failed Resist laid its condition naming nobody, so
        // 04's Arrested Moment (*a creature you have Slowed*) never saw the caster's Slowed.
        if (effect && maker?.uuid) {
          const held = effect.flags?.["azeroth-rpg"]?.[LAID_BY_FLAG] ?? [];
          const next = laidByWith(held, maker.uuid);
          if (next.length !== laidByWith(held, null).length) await effect.setFlag("azeroth-rpg", LAID_BY_FLAG, next);
        }
        if (effect && escape?.condition === id) await effect.setFlag("azeroth-rpg", ESCAPE_FLAG, escape);
        if (effect && id === "slowed" && Number(flags.slowing?.feet) > 0) await addSlowedFeet(effect, flags.slowing);
      }
      // **07 §12's STUTTER** (*... and has no Reaction until the end of its next turn*): the
      // reaction bar `canReact` and the budget read, on the failure's own span.
      if (failNoReaction(flags.effectHTML ?? "")) {
        const prior = (actor.effects ?? []).filter(e => e.flags?.["azeroth-rpg"]?.reactionBar?.cardUuid === message.uuid).map(e => e.id);
        if (prior.length) await actor.deleteEmbeddedDocuments("ActiveEffect", prior);
        await actor.createEmbeddedDocuments("ActiveEffect", [reactionBarEffect({
          actorUuid: actor.uuid, cardUuid: message.uuid, timing: untilEndOfNextTurnOrRound(actor) ?? {},
          name: game.i18n.format("AZEROTH.SlRider.NoReactionName", { spell: flags.spellName ?? "" })
        })]);
        ui.notifications?.info(game.i18n.format("AZEROTH.SlRider.NoReactionLanded", { name: actor.name, spell: flags.spellName ?? "" }));
      }
      // **07's DEATH KNIGHT SPELLS ON A FAILED RESIST** (run F4b), once the failure's conditions have
      // landed: Soul Rend's no-healing mark, and the bars Blood Bind and Chains of Ice lay on the Slowed
      // this failure laid, with Chains of Ice's Slowed held to the spell's minute. Guarded.
      try {
        const { dkSpellAfterResist } = await import("../effects/death-knight-spells.mjs");
        await dkSpellAfterResist({ message, actor, maker: casterOf(message), laid: laidByFailure });
      } catch (err) {
        console.warn("azeroth-rpg | a Death Knight spell's failed Resist", err);
      }
      // **07 §17's NECROMANCER SPELLS ON A FAILED RESIST** (run 4c-S): Soul Lash's Bane, Cripple's drops,
      // Plague Wind's Poisoned at the Spell DC, Bone Prison's hold, Soul Rip's Essence, Reaping's Health,
      // Puppet of Flesh's control and the curses' riders. Guarded.
      try {
        const { necroSpellAfterResist } = await import("../effects/necromancer-spells.mjs");
        await necroSpellAfterResist({ message, actor, maker: casterOf(message), laid: laidByFailure, result });
      } catch (err) {
        console.warn("azeroth-rpg | a Necromancer spell's failed Resist", err);
      }
      // **07 §17's SOVEREIGN SPELLS ON A FAILED RESIST** (D-1240): the blood curse with its repeat, Bleeding
      // at its number, the lost damage, no healing, Overawe's Bane, Captivating Gaze's leash, Royal
      // Command's and Grant an Audience's ends, and the caster's heal for each failure. Guarded.
      if (sovereignCardFlags(message.flags?.["azeroth-rpg"])) try {
        const { sovereignSpellAfterResist } = await import("../effects/sovereign-spells.mjs");
        await sovereignSpellAfterResist({ message, actor, maker: casterOf(message), laid: laidByFailure, result });
      } catch (err) {
        console.warn("azeroth-rpg | a Sovereign spell's failed Resist", err);
      }
      // **07 §15's DEMON HUNTER SPELLS ON A FAILED RESIST** (D-1540): Eye Beam's Scorched 2, Shear's lowered maximum,
      // Draw Soul's heal, Inner Demon's torment, Nether Snare's snare, and the spell Spellsunder, Siphon the Weave or
      // Devour the Spell ends, with its Energy or its Hatred. Guarded.
      if (dhCardFlags(message.flags?.["azeroth-rpg"])) try {
        const { dhSpellAfterResist } = await import("../effects/demon-hunter-spells.mjs");
        await dhSpellAfterResist({ message, actor, maker: casterOf(message), laid: laidByFailure, result });
      } catch (err) {
        console.warn("azeroth-rpg | a Demon Hunter spell's failed Resist", err);
      }
      // **07 §14's VOIDCALLER SPELLS ON A FAILED RESIST** (VC-C): the failed Test's tick (Gnawing Whisper, Drowning
      // Dark), Breaking Point's Stunned, Voice That Breaks' one Half-Action and False Friend's Boon. Guarded.
      if (vcCardFlags(flags)) try {
        const { vcSpellAfterResist } = await import("../effects/voidcaller-spells.mjs");
        await vcSpellAfterResist({ message, actor, maker: casterOf(message), laid: laidByFailure, result });
      } catch (err) {
        console.warn("azeroth-rpg | a Voidcaller spell's failed Resist", err);
      }
      if (flags.onFail?.statuses?.length && dominationConfirmed && !vcSpared) {
        ui.notifications?.info(game.i18n.format("AZEROTH.Card.OnFailLanded", {
          name: actor.name, conditions: flags.onFail.statuses.map(id => game.i18n.localize(AZEROTH.conditions[id] ?? id)).join(", ")
        }));
      }
      // **WHAT THE FAILURE LANDS AT THE CAST'S SUCCESS LEVEL** (07; D-812; the lead:
      // *"complete them"*): the record the cast wrote (`rules/spell-sl-riders.mjs`),
      // judged again here at the SL this creature's own Ward left (07 SS8: *A Ward comes
      // off the Success Level as well as off the damage*), on the client that rolled
      // its Test, which owns it. Frostbite's Entangled for the first round (MY READING:
      // until the end of the creature's next turn, beside the Slowed already laid for
      // the rest) and Shadow Wave's Blinded through the landing door; Slow's *no Reaction
      // for the duration* as the reaction bar `canReact` and the budget already read,
      // on the spell's own span; Turn Undead's *destroyed outright* as its Health lost
      // to 0 through the one door for Health lost (MY READING).
      const slRider = cleanFailRider(flags.slRider ?? null);
      // This creature's own SL where each target was judged on its own number (O-301), else the cast's.
      const ownSl = Number.isInteger(link?.index) && Number.isFinite(Number(flags.slByTarget?.[link.index])) && flags.slByTarget?.[link.index] !== null
        ? Number(flags.slByTarget[link.index]) : flags.sl;
      // A spell with no Damage field meets this creature's Ward on its SL (07 SS9, 05 SS15;
      // O-262, D-905): the Ward the cast recorded for it (`slRiderWard`), 0 on an older card.
      const riderAt = riderSl(Number.isInteger(link?.index) ? (flags.damageByTarget?.[link.index] ?? null) : null, ownSl,
        Number.isInteger(link?.index) ? (flags.slRiderWard?.[link.index] ?? 0) : 0);
      if (slRider && slRiderHolds(slRider, { sl: riderAt, success: flags.success === true })) {
        const spellName = flags.spellName ?? "";
        if (slRider.kind === "failCondition") {
          const effect = prismaticRefuses(actor, flags.castSchool ?? null, slRider.status) ? null
            : await applyCondition(actor, slRider.status, { until: untilEndOfNextTurnOrRound(actor) });
          if (effect) ui.notifications?.info(game.i18n.format("AZEROTH.SlRider.FailLanded", { name: actor.name, spell: spellName, condition: game.i18n.localize(AZEROTH.conditions[slRider.status] ?? slRider.status) }));
        } else if (slRider.kind === "failNoReaction") {
          const prior = (actor.effects ?? []).filter(e => e.flags?.["azeroth-rpg"]?.reactionBar?.cardUuid === message.uuid).map(e => e.id);
          if (prior.length) await actor.deleteEmbeddedDocuments("ActiveEffect", prior);
          const [made] = await actor.createEmbeddedDocuments("ActiveEffect", [reactionBarEffect({
            actorUuid: actor.uuid, cardUuid: message.uuid, timing: timing ?? {},
            name: game.i18n.format("AZEROTH.SlRider.NoReactionName", { spell: spellName })
          })]);
          if (made) ui.notifications?.info(game.i18n.format("AZEROTH.SlRider.NoReactionLanded", { name: actor.name, spell: spellName }));
        } else if (slRider.kind === "failDestroy" && destroysCreature(slRider, { kinds: kindsOfActor(actor), tier: actor.system?.tier ?? null })) {
          await actor.loseHealth?.(Math.max(0, Math.trunc(Number(actor.system?.health?.value)) || 0));
          ui.notifications?.info(game.i18n.format("AZEROTH.SlRider.Destroyed", { name: actor.name, spell: spellName }));
        }
      }
      // **07 §9's DECAY ON A FAILED RESIST** (D-865): Sand Prison's *gains Decay 1*, Drag
      // of Ages' half the caster's Intelligence modifier - the number the cast recorded,
      // laid through the one writer by the caster's hand.
      const decayFail = flags.decayFail ?? null;
      if (decayFail && Number(decayFail.value) > 0) {
        const laid = await layDecay({ victim: actor, value: decayFail.value, by: casterOf(message), source: flags.spellName ?? "",
          until: decayFail.until === "shortRest" ? "shortRest" : "", adds: decayFail.adds === true, cap: decayFail.cap ?? null, scaled: true });
        ui.notifications?.info(decayLine(laid, { spell: flags.spellName ?? "" }));
      }
      // **EARTH SHOCK'S *OR LOSE IT*** (the B9a pass): the Sustained spell the creature
      // holds ends - the one it holds, or the one named where it holds more than one.
      if (flags.testGate?.loses === "sustain") await loseHeldSustain(actor, flags.spellName ?? "");
      // **THE FORCED MOVE A FAILURE MAKES** (07's Blast Wave and Gust of Wind: *On a
      // failure it ... is pushed 5 feet away from you*; Ley Rift's pull toward the
      // centre; 04's Blast Wave's feet on it; D-778, O-158): the creature that failed,
      // moved through the one door from the caster's token or the area the card
      // placed - here, on the client that rolled its Test, which owns it.
      const forced = cleanForced(flags.forced ?? null);
      if (forced?.on === "fail") {
        const token = resisterToken(actor, source);
        const from = forcedFromOf(message, forced, token?.parent ?? null);
        const r = await forceMove({ token, from, feet: forced.feet, toward: forced.toward, by: casterOf(message), name: actor.name });
        ui.notifications?.info(forcedWords(r, { toward: forced.toward, source: flags.spellName ?? "" }));
      }
      // **07 §12's STASIS** (*On a failure it cannot act, move, speak or be moved, it takes no damage
      // from any source, and nothing already affecting it advances while this runs. It may repeat the
      // Test at the end of each of its turns, and leaves the spell when it succeeds*; O-306, the lead:
      // *"306 - I agree"*): the creature that failed is held through Suspend's own door
      // (`effects/chronomancer.mjs#layStasis`, `rules/chronomancer.mjs#holdOutOfTime`), naming the
      // cast so O-303's door ends the Sustain once nobody is held. A failure lays it; a pass nothing.
      if (flags.identifier === "stasis") {
        const caster = casterOf(message);
        const held = caster ? await layStasis({ by: caster, target: actor, source: flags.spellName || "Stasis", cast: flags.cast ?? null, dc: dc ?? flags.spellDC ?? null }) : false;
        if (held) ui.notifications?.info(game.i18n.format("AZEROTH.Chrono.StasisLaid", { name: actor.name, source: flags.spellName || "Stasis" }));
      }
    }
    // **THE FORM A FAILED TEST LAYS** (07's Hex: *becomes a frog*; 02's Polymorph:
    // *becomes a rabbit*; D-808), on this creature, through the one writer - before the
    // Test is recorded, as every other failure's landing is. A pass lays nothing.
    if (forcedKind && result && !passed) await forcedShapeFromTest({ target: actor, kind: forcedKind, message, result });
    // **THE TEST, RECORDED ON ITS CARD ONCE WHAT IT LANDS HAS LANDED** (D-726; the B6
    // fix): a spell's card and a feature's, whose record says what the failure laid
    // (`dice/annotate.mjs#verifiedResist` reads it off the creature) - and is what the
    // card's Apply reads to land the half on a creature that passed.
    if (link && result) await recordResist({ message, result });
    // **04's TURN THEIR FIRE** (the Demon Hunter plan's Phase 5): *When you succeed on a Resilience Test against a
    // spell, gain 1 Energy per rank, and the spell's caster takes Fel damage equal to your rank.* A spell's card and
    // a passed Test, for a hunter who holds the talent; guarded, so the Test stands whatever the door does.
    if (link && result && passed && message.flags?.["azeroth-rpg"]?.kind === "spell" && dhRankOfItems(actor.items ?? [], "turn-their-fire") > 0) {
      try {
        const { turnTheirFireOn } = await import("../effects/demon-hunter-talents.mjs");
        const line = await turnTheirFireOn({ actor, caster: casterOf(message), spellName: message.flags["azeroth-rpg"].spellName ?? "" });
        if (line) ui.notifications?.info(line);
      } catch (err) {
        console.warn("azeroth-rpg | Turn Their Fire", err);
      }
    }
    // **SAND FOR THE CASTER** (02 §7: *Gain 1 when a creature fails a Resilience Test against
    // a spell or feature of yours, once a cast*; D-848): through the one door, once a cast.
    if (link && result && !passed) await gainSandFromResist(casterOf(message), { message, resister: actor });
    // **02 §5's OPEN VEIN: A LIVING CREATURE THAT FAILS GIVES THE SAN'LAYN 1 UNIT OF BLOOD** (D-1149):
    // read off the biter's own talent row, once a creature a card (`effects/blood.mjs`). Guarded:
    // the Test stands whatever the unit's write does.
    if (link && result && !passed && !purpose && message.flags?.["azeroth-rpg"]?.kind === "feature") {
      try {
        await bloodFromResist(casterOf(message), { message, resister: actor, passed, result });
      } catch (err) {
        console.warn("azeroth-rpg | Open Vein's unit", err);
      }
    }
    // **THE CHRONOMANCER'S FAILED RESISTS** (stage 2b): Suspend's hold, Temporal Loop's return
    // and Arrested Moment's Stun (`effects/chronomancer.mjs#chronoAfterResist`). Guarded: none
    // undoes the Test.
    if (result && !passed) {
      try {
        for (const line of await chronoAfterResist({ message, actor, passed, purpose, caster: casterOf(message), slowedBy: slowedBefore })) ui.notifications?.info(line);
      } catch (err) {
        console.warn("azeroth-rpg | a Chronomancer's Resist", err);
      }
    }
    // **THE SOVEREIGN'S RESISTS** (02 §7, 04; the San'layn and Sovereign plan's Phase 5): Look Upon Me's Bane,
    // Blood Prison's curse, Bound to the Court's leash, Kneel and Abject Obedience on a failure; Bound to the
    // Court's repeat, the latch's escape and a spread curse's Test; a blood curse thrown off by 07's escape -
    // read before that escape's own landing below deletes it (`effects/sovereign-features.mjs`). Guarded.
    if (result && (message.flags?.["azeroth-rpg"]?.sovereign || ["sovRepeat", "sovLatch", "sovSpread", "escape"].includes(purpose)
      || (purpose === "spell" && message.flags?.["azeroth-rpg"]?.bloodCurse === true))) {
      try {
        const { sovereignAfterResist } = await import("../effects/sovereign-features.mjs");
        for (const line of await sovereignAfterResist({ message, actor, passed, purpose, caster: casterOf(message), result })) ui.notifications?.info(line);
      } catch (err) {
        console.warn("azeroth-rpg | a Sovereign's Resist", err);
      }
    }
    // **THE WITCH HUNTER'S SIGNS** (02 §7; wave 2a-B): the Lull Sign's calm out of a fight on a failed Spirit Test
    // (`effects/witch-hunter-signs.mjs#signAfterResist`). Guarded: none undoes the Test.
    if (result && !passed && !purpose && message.flags?.["azeroth-rpg"]?.whSign) {
      try {
        const { signAfterResist } = await import("../effects/witch-hunter-signs.mjs");
        for (const line of await signAfterResist({ message, actor, passed })) ui.notifications?.info(line);
      } catch (err) {
        console.warn("azeroth-rpg | a Witch Hunter's Sign", err);
      }
    }
    // **THE SPELLBREAKER'S RESISTS** (02 §7; slice SB-A): Feedback Surge's Power lost and its damage, Control Magic's
    // Charm on a failure, Transference's harmful effect ended on a success
    // (`effects/spellbreaker-features.mjs#spellbreakerAfterResist`). Guarded: none undoes the Test.
    if (result && !purpose && message.flags?.["azeroth-rpg"]?.sb) {
      try {
        const { spellbreakerAfterResist } = await import("../effects/spellbreaker-features.mjs");
        for (const line of await spellbreakerAfterResist({ message, actor, passed })) ui.notifications?.info(line);
      } catch (err) {
        console.warn("azeroth-rpg | a Spellbreaker's Resist", err);
      }
    }
    // **THE SPELLBREAKER'S SPELLS' RESISTS** (07, Restricted Spellbreaker; slice SB-C): Mana Fetter's fetter, Mana
    // Pulse's Power and Sapping Thread's Power and Spellcharge (`effects/spellbreaker-spells.mjs#sbSpellAfterResist`),
    // only on a card a Spellbreaker door carries (`sbCardFlags`). Guarded: none undoes the Test.
    // A spell card's Resist row carries `purpose: "spell"` (the live run found the bare `!purpose` never fired).
    if (result && (purpose === "spell" || !purpose) && message.flags?.["azeroth-rpg"]?.kind === "spell" && message.flags["azeroth-rpg"].sbSpell) {
      try {
        const { sbSpellAfterResist } = await import("../effects/spellbreaker-spells.mjs");
        for (const line of await sbSpellAfterResist({ message, actor, passed })) ui.notifications?.info(line);
      } catch (err) {
        console.warn("azeroth-rpg | a Spellbreaker spell's Resist", err);
      }
    }
    // **THE VOIDCALLER'S RESISTS** (02 §7; slice VC-A): Brimming's own Test, the standing dread and Dread Spreads'
    // prompts, The Unbearable Truth's Frightened on a success, Hear the Dark's answer, The Voices Turn's failure and
    // Unspeakable's Dreadful on a spell card (`effects/voidcaller-features.mjs#voidcallerAfterResist`). Guarded.
    if (result && (purpose === "vcBrimming" || purpose === "vcDread" || message.flags?.["azeroth-rpg"]?.vcDreadful
      || (message.flags?.["azeroth-rpg"]?.kind === "feature" && message.flags["azeroth-rpg"].vc))) {
      try {
        const { voidcallerAfterResist } = await import("../effects/voidcaller-features.mjs");
        for (const line of await voidcallerAfterResist({ message, actor, passed, purpose: purpose ?? "", linked: Boolean(link) })) ui.notifications?.info(line);
      } catch (err) {
        console.warn("azeroth-rpg | a Voidcaller's Resist", err);
      }
    }
    // **07 §14's STATE SPELLS' OWN TESTS** (VC-C2): Between the Walls' Fatigue on a failure
    // (`effects/voidcaller-spell-states.mjs#vcSpellPromptAfter`).
    if (result && purpose === "vcSpellTest") {
      try {
        const { vcSpellPromptAfter } = await import("../effects/voidcaller-spell-states.mjs");
        for (const line of await vcSpellPromptAfter({ message, actor, passed })) ui.notifications?.info(line);
      } catch (err) {
        console.warn("azeroth-rpg | a Voidcaller spell's own Test", err);
      }
    }
    // **04's VOIDCALLER TALENTS ON A RESIST** (agent VC-B): a talent card's and prompt's failure, Voices Feed, Lost
    // Thread and Frozen in Terror on any Test against a Voidcaller (`effects/voidcaller-talents.mjs#vcTalentsAfterResist`).
    if (result) {
      try {
        const { vcTalentsAfterResist } = await import("../effects/voidcaller-talents.mjs");
        for (const line of await vcTalentsAfterResist({ message, actor, passed, purpose: purpose ?? "", linked: Boolean(link), resilience, fearBefore, maker })) ui.notifications?.info(line);
      } catch (err) {
        console.warn("azeroth-rpg | a Voidcaller talent's Resist", err);
      }
    }
    // **04's GRINDING BLOCK** (stage 2c): the attacker's Spirit Test on the Block's card, its one
    // press claimed either way and a failure landing Slowed (`effects/guardian.mjs#grindAfterResist`).
    if (result && purpose === "grind") {
      try {
        for (const line of await grindAfterResist({ message, actor, passed })) ui.notifications?.info(line);
      } catch (err) {
        console.warn("azeroth-rpg | Grinding Block's Test", err);
      }
    }
    if(link&&result&&message.flags?.["azeroth-rpg"]?.equipmentExplosive)
      await (await import("../effects/equipment-explosives.mjs")).requestExplosiveApply(message,link.index);
    if (gadgetDelivery && result) await gadgetResistanceRequest({
      action: 'complete', messageId: message.id, resultId: result.id
    });
    // **THE TEST 07 GIVES A HELD OR STUNNED CREATURE** (D-778; the lead: *"Yes."*):
    // the prompt a held creature's turn posted, rolled here. A pass ends the
    // condition the escape rides; a failure keeps it, and 04's Deep Freeze lays a
    // Stun until the end of the CASTER's next turn on a creature that fails its
    // escape from Frost Nova.
    if (purpose === "escape" && result && escapeHeld) await escapeOutcome({ actor, effect: escapeHeld.effect, escape: escapeHeld.escape, passed });
    // **08 §12's TICK POISON** (O-114, D-770): *Body Resilience DC 13 or 2
    // damage a turn for 3 turns*. A failure lays the poison's ticks on the
    // creature that failed - stamped on the card when the blow landed, with the
    // poisoner's hand - and a success leaves the weapon's damage alone. Its
    // span is the creature's own rounds in its fight; the count is the rule.
    // **04's PARALYTIC** (D-773): a failure loses the creature its Reaction, and at
    // rank 2 it is Entangled *until it passes a Resilience Test against your
    // poisons* - which the next passed Test of this poisoner's ends.
    let trapDeliveryState = 'complete';
    const checkTrapDelivery = () => { if (snakeTrap && result) assertSnakeTrapDelivery(message, actor, result); };
    try {
    checkTrapDelivery();
    if (purpose === "poison" && result && maker && typeof maker.takenTalents === "function") {
      const paralytic = poisonFailFor(maker.takenTalents());
      if (!passed && paralytic.loseReaction) {
        const lost = await loseReaction({ victim: actor, by: maker });
        checkTrapDelivery();
        if (snakeTrap && lost?.reason === 'error') trapDeliveryState = 'interrupted';
        ui.notifications?.info(reactionLossText(lost));
      }
      if (!passed && paralytic.entangle) {
        const landed = await inflictCondition({ victim: actor, id: "entangled", by: maker, name: actor.name, marks: { [PARALYTIC_FLAG]: { source: maker.uuid } } });
        checkTrapDelivery();
        if (snakeTrap && landed?.reason === 'error') trapDeliveryState = 'interrupted';
        if (landed.landed) ui.notifications?.info(game.i18n.format("AZEROTH.Paralytic.Entangled", { name: actor.name, talent: paralytic.name }));
      }
      if (passed) {
        const held = (actor.effects ?? []).filter(e => e.statuses?.has?.("entangled") && e.flags?.["azeroth-rpg"]?.[PARALYTIC_FLAG]?.source === maker.uuid);
        if (held.length && actor.isOwner) {
          await actor.deleteEmbeddedDocuments("ActiveEffect", held.map(e => e.id));
          checkTrapDelivery();
          ui.notifications?.info(game.i18n.format("AZEROTH.Paralytic.Freed", { name: actor.name }));
        }
      }
    }
    if (button.dataset.purpose === "poison" && result && !result.rolls?.[0]?.outcome?.success) {
      const poison = (message.flags?.["azeroth-rpg"]?.poisons ?? [])[Number(button.dataset.poisonIndex)] ?? null;
      // What this failure lays is marked with the card's row (O-868; FIX-2), for a Take the Blow made afterwards.
      const beforeLaid = [...(actor.effects ?? [])].map(e => e.id);
      // **A POISON'S CONDITIONS, WHERE THE CARD CARRIES THEM** (04's Snake Trap,
      // D-779): the Test resists the poison, so its failure lays what the poison
      // lays - a weapon's coating offers its conditions as buttons instead.
      // **A POISON CARRIED UNTIL IT IS CURED** (D12): the failed Test lays the carrier, which
      // holds the conditions itself - a coating laid before D12 has no `afflict` and takes the
      // paths below as it did.
      if (poison?.afflict) {
        const a = poison.afflict;
        await afflictPoison({ victim: actor, name: a.name, key: a.key, dc: a.dc, resilience: a.resilience ?? "body", carried: a.carried, by: maker, tier: a.tier ?? null });
      }
      // **04's SNAKE TRAP** (*... or is Poisoned equal to your rank*; the rework): A1's Poisoned at the card's value,
      // through the one condition door, so a creature the Ranger does not own is written on the GM's client.
      if (Number(poison?.poisoned) > 0) {
        const landed = await inflictCondition({ victim: actor, id: "poisoned", value: Number(poison.poisoned), by: maker, name: actor.name });
        checkTrapDelivery();
        if (snakeTrap && !landed?.landed && landed?.reason === 'error') trapDeliveryState = 'interrupted';
        if (landed?.landed) ui.notifications?.info(game.i18n.format("AZEROTH.Card.OnFailLanded", { name: actor.name, conditions: `${game.i18n.localize(AZEROTH.conditions.poisoned)} ${Number(poison.poisoned)}` }));
      }
      for (const id of poison?.statuses ?? []) {
        if (!AZEROTH.conditions?.[id]) continue;
        const effect = await applyCondition(actor, id, {});
        checkTrapDelivery();
        if (snakeTrap && !effect) trapDeliveryState = 'interrupted';
        if (effect) ui.notifications?.info(game.i18n.format("AZEROTH.Card.OnFailLanded", { name: actor.name, conditions: game.i18n.localize(AZEROTH.conditions[id]) }));
      }
      const rounds = poison?.tick?.rounds ?? null;
      // *For 3 turns* is counted at the creature's turn starts, and out of a
      // fight it has none: nothing would end it (the D-770 review, item A).
      // The ONE landing Coated Blades' no-Test poison shares (D-773).
      const held = hasTick(poison?.tick) ? await poisonTakesHold(actor, poison.tick) : null;
      checkTrapDelivery();
      if (snakeTrap && hasTick(poison?.tick) && !held?.landed) trapDeliveryState = 'interrupted';
      if (held?.reason === "noClock") {
        ui.notifications?.warn(game.i18n.format("AZEROTH.Tick.NoClockOn", { spell: poison.tick.name, name: actor.name }));
      } else if (held?.landed) {
        ui.notifications?.info(game.i18n.format("AZEROTH.Tick.PoisonLanded", {
          name: actor.name, poison: poison.tick.name, amount: poison.tick.amount, rounds: rounds ?? 0
        }));
      }
      await stampHitResist(actor, message, button, beforeLaid);
    }
    if (snakeTrap && result && !(await finishSnakeTrapCatch(message, actor, result, trapDeliveryState)))
      ui.notifications?.warn(game.i18n.localize("AZEROTH.SnakeTrap.CatchRefused"));
    } catch (error) {
      if (snakeTrap && result) await finishSnakeTrapCatch(message, actor, result, 'interrupted');
      throw error;
    }
    // Marsh fever's weekly Test (D12): a failure while recovering sends it back to carried.
    if (purpose === "relapse" && relapseHeld && result) {
      await game.system.azeroth.workflows.resolveRelapse({ actor, effectId: relapseHeld.effectId, success: passed });
    }
    // Poisoned (A1): each success sheds one stack.
    if (button.dataset.purpose === "poisoned" && result?.rolls?.[0]?.outcome?.success) {
      const effect = poisonHeld?.effect;
      if (!effect || actor.effects.get(effect.id) !== effect || effect.active === false || effect.disabled === true
        || !effect.statuses?.has("poisoned") || (effect.getFlag("azeroth-rpg", "value") ?? 1) !== poisonHeld.value
        || (cleanShedDc(effect.getFlag("azeroth-rpg", SHED_DC_FLAG))?.dc ?? dc) !== poisonHeld.dc) {
        ui.notifications?.warn(game.i18n.localize("AZEROTH.DredgePoison.ShedChanged"));
        continue;
      }
      if (effect) {
        const value = (effect.getFlag("azeroth-rpg", "value") ?? 1) - 1;
        // A CARRIED poison is never deleted by a shed (D12, R1): at 0 it drops the Poisoned
        // and keeps its flag, and its next beat lays the value again.
        const carrier = effect.getFlag("azeroth-rpg", "affliction");
        if (carrier?.kind) {
          await effect.update(value > 0 ? { "flags.azeroth-rpg.value": value }
            : { statuses: [...(effect.statuses ?? [])].filter(id => id !== "poisoned"), "flags.azeroth-rpg.value": 0 });
        }
        // End this dose alone. Toggling the status off removes every poison
        // carrier, including unrelated poisons and their ongoing damage.
        else if (value <= 0) await effect.delete();
        else await effect.setFlag("azeroth-rpg", "value", value);
        ui.notifications?.info(game.i18n.format("AZEROTH.Combat.PoisonShed", { name: actor.name, stacks: conditionValues(actor).poisoned ?? 0 }));
      }
    }
  }
}

/**
 * **WHICH CONDITIONS A CARD'S TEST RESISTS**, where the card knows them (D-757):
 * an area's Test names them on its button (its failure's, for the creature it
 * was posted for), a spell card's are the ones its failure lands, a Poisoned
 * prompt resists Poisoned, and a Death Step resists none. A card that knows
 * nothing answers null, and a Boon *against* a condition is then the table's
 * line (`rules/auras.mjs#auraBoonsOn`).
 *
 * @param {HTMLElement} button
 * @param {ChatMessage} message
 * @returns {string[]|null}
 */
function resistedBy(button, message) {
  if (button.dataset.against !== undefined) return button.dataset.against.split(",").filter(Boolean);
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  if (button.dataset.purpose === "spell" && flags.kind === "spell") return [...(flags.onFail?.statuses ?? [])];
  if (button.dataset.purpose === "poisoned") return ["poisoned"];
  // A tick poison's Test resists the POISON, which is no condition (A1: *A
  // poison is not the condition it inflicts*).
  if (button.dataset.purpose === "poison") return [];
  if (button.dataset.purpose === "deathStep") return [];
  // 06 §10's Reach resists nothing: it is a touch on the living world (door 10).
  if (button.dataset.purpose === "reach") return [];
  // The Snare's escape resists the Entangled it ends; Intimidation's Test, the Bane (D-773).
  if (button.dataset.purpose === "snare") return ["entangled"];
  // The Test 07 gives a held or Stunned creature resists the condition it ends (D-778).
  if (button.dataset.purpose === "escape") return [flags.escape?.condition].filter(Boolean);
  if (button.dataset.purpose === "intimidation") return [];
  return null;
}

/**
 * Who makes a card's Resilience Test, and what each Test carries (D-726):
 * `[{actor, link, source}]`, an empty list where nobody may, with the refusal
 * said.
 *
 * `link` is `rules/records.mjs#resistLink` on a spell card's button and null on
 * anything else, which is what keeps a prompt's Test unrecorded. `source` is the
 * token the Test is made from where the door knows it - the row's, or the
 * controlled one - and a source naming no token is no source at all, so the
 * roll dialog's own rule decides it instead (D-724).
 *
 * @returns {Promise<Array<{actor: Actor, link: object|null, source: object|null}>>}
 */
async function resistersOf(button, message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  // A spell card's Resist, and a feature card's own (the B6 fix): its Test is recorded on
  // the card, which the Apply's half and a failure's conditions read. A Test with a
  // purpose of its own on a feature's card - the Snare's escape, a poison - records nothing.
  // And a creature's ability's own (the B8a2 pass): 14's half on a pass, its spare and its
  // governed condition read the record exactly as a feature's do.
  const recorded = (button.dataset.purpose === "spell" && flags.kind === "spell")
    || (!button.dataset.purpose && (flags.kind === "feature" || flags.kind === "ability"));
  const explosiveRecorded=!button.dataset.purpose&&flags.kind==="gear"&&flags.equipmentExplosive;
  const linkOf = (ids, index = null) => (recorded||explosiveRecorded
    ? resistLink({ ...ids, index, messageId: message.id, spellUuid: flags.spellUuid ?? null, identifier: flags.identifier ?? null, cast: flags.cast ?? null })
    : null);
  const tokenSource = (sceneId, tokenId) => (tokenId ? { sceneId: sceneId ?? null, tokenId } : null);

  // 1. A prompt names its actor - the Poisoned Test at a turn's end (D-628),
  // the Death Step - and records nothing. A name that no longer resolves falls
  // through to the selection, as it always did.
  const named = button.dataset.actorUuid ? await fromUuid(button.dataset.actorUuid) : null;
  if (named) return [{ actor: named, link: null, source: null }];

  // 2. A spell card's row names its target, and the Test is that target's
  // owner's to make.
  const at = button.dataset.targetIndex;
  // **A HIT'S TEST ON A ROW TAKE THE BLOW MOVED IS THE SOULWARDEN'S** (the lead on O-868: *"conditions are applied via
  // attack. if the attack moves so does the condition be applied."*; FIX-2, the R1 review's M1): a poison coating's and
  // Intimidation's Resist roll for the Soulwarden and what a failure lays lands on it (`rules/soulwarden-talents.mjs
  // #movedResister`), whether it is pressed before the blow moved (`effects/soulwarden-talents.mjs#moveConditionsHere`
  // takes that failure's effects off) or after.
  const movedTo = movedResister(flags, at, button.dataset.purpose);
  if (movedTo) {
    const holder = await fromUuid(movedTo.uuid);
    if (holder?.documentName !== "Actor") {
      ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.TargetGone"));
      return [];
    }
    if (!holder.isOwner) {
      ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.NotYours"));
      return [];
    }
    const own = holder.token?.object ?? holder.getActiveTokens?.(true)?.[0] ?? null;
    return [{ actor: holder, link: null, source: own ? tokenSource(own.document?.parent?.id ?? null, own.id) : null }];
  }
  if (at !== undefined && at !== "") {
    const index = Number(at);
    const row = Number.isInteger(index) ? flags.targets?.[index] ?? null : null;
    // **A token that is not there is nobody** (`annotate.mjs#resisterOf`), and
    // `targetActorOf` is not that rule: it falls back to the row's actor, which
    // for an unlinked token is the BASE actor every other token off it shares.
    // The Test would roll on the world creature and land the condition on all
    // of them. This is also what makes the GM's press on a dead row say so.
    const who = row ? resisterOf(row) : null;
    const actor = who?.actor ?? null;
    if (!actor) {
      ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.TargetGone"));
      return [];
    }
    if (!actor.isOwner) {
      ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.NotYours"));
      return [];
    }
    return [{
      actor,
      link: linkOf({ sceneId: row.sceneId ?? null, tokenId: row.tokenId ?? null, actorId: row.actorId ?? null }, index),
      source: tokenSource(row.sceneId, row.tokenId)
    }];
  }

  // 3. Every controlled token's actor, each keeping its own token.
  const controlled = (canvas.tokens?.controlled ?? []).filter(t => t.actor);
  if (controlled.length) {
    return controlled.map(t => {
      const sceneId = t.document?.parent?.id ?? null;
      return { actor: t.actor, link: linkOf({ sceneId, tokenId: t.id, actorId: t.actor.id }), source: tokenSource(sceneId, t.id) };
    });
  }

  // 4. The clicker's own character, from whichever token the rule names.
  const character = game.user.character ?? null;
  if (character) return [{ actor: character, link: linkOf({ actorId: character.id }), source: null }];
  ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.NoTargets"));
  return [];
}

/**
 * The attack a feature makes (D-616), from its card: the speaker's equipped
 * weapon, else the first weapon carried, through the attack dialog.
 *
 * **A creature answers with its own block where its hands are empty** (the
 * lead's N2, 2026-09-10). This door has looked for an Item since D-616 and 14
 * prints no equipment (D3 §7), so the Opposed Attack on every creature's Disarm
 * and Riposte card - 06 §7's maneuvers, which the NPC sheet has offered since
 * 2026-09-06 - warned *no weapon* and stopped. A creature swings what a GM put
 * in its hands and row one otherwise; **what it is merely carrying is a loot
 * pile**, so the character's *else the first weapon carried* is the character's
 * alone.
 */
/** The feature cards whose Attack is being made on this client (the architect's review of D-773). */
const FEATURE_ATTACKS_IN_FLIGHT = new Set();

async function attackFromCard(button, message) {
  const actor = ChatMessage.getSpeakerActor(message.speaker);
  if (!actor) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.ActorGone"));
    return;
  }
  const flags0 = message.flags?.["azeroth-rpg"] ?? {};
  // A creature's ability card counts its Attack too where it records an allowance
  // (D-809, the audit's F4: Cleave the Line, Cut and Turn and Maul could be pressed for ever).
  const counted = flags0.kind === "feature" || (flags0.kind === "ability" && (Number(flags0.attacks?.allowed) || 0) > 0);
  if (!counted) return attackFromCardNow(button, message, actor, flags0);
  // **A FEATURE CARD'S ATTACKS ARE COUNTED** (the architect's review of D-773).
  // The Use paid the feature's action, so a press costs nothing more
  // (`data-budget="none"`) - and past the allowance the card records
  // (`class-features.mjs#cardAttackAllowance`) it is refused, in words, before
  // anything else happens. Evasion's shape: an in-flight set on this client and
  // the count on the message itself, read again at the write; a dismissed dialog
  // posts nothing and counts nothing.
  if (FEATURE_ATTACKS_IN_FLIGHT.has(message.id)) return null;
  const allowed = flags0.attacks?.allowed ?? null;
  const refused = cardAttackRefusal({ made: Number(message.getFlag("azeroth-rpg", "attacksMade")) || 0, allowed });
  if (refused) {
    ui.notifications?.warn(game.i18n.format(refused, { name: actor.items.get(flags0.itemId)?.name ?? flags0.title ?? "", n: Math.max(1, Math.trunc(Number(allowed)) || 1) }));
    return null;
  }
  // **THE COUNT IS THE CARD'S, AND A CARD IS ITS AUTHOR'S AND THE GM'S TO WRITE**
  // (the architect's review of D-774): an owner of the actor who did not post the
  // card made the attack and was refused the count, so the press was never
  // counted and could be made for ever. Asked here, before the attack: a card this
  // client may not write needs a GM online to count the press on it.
  if (cardPressUnrecordable(message)) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.PressNoGM"));
    return null;
  }
  // **SO MANY AT ONE CREATURE** (Whirlwind's and Bladestorm's two at each, Rapid Fire's sets of three at one
  // target each; the wave-2 fix run): the creatures this press aims at, judged against the card's own record of
  // presses by creature (`attacksAt`) before the attack, refused in words.
  const aimedAt = [...(game.user?.targets ?? [])].filter(t => t?.id).map(t => ({ key: t.id, name: t.name ?? t.actor?.name ?? "" }));
  const targetRefused = cardTargetRefusal({ attacksAt: message.getFlag("azeroth-rpg", "attacksAt") ?? {}, aimed: aimedAt, limit: flags0.attacks ?? null });
  if (targetRefused) {
    ui.notifications?.warn(game.i18n.format(targetRefused.key, { feature: actor.items.get(flags0.itemId)?.name ?? flags0.title ?? "", name: targetRefused.name, n: targetRefused.n }));
    return null;
  }
  FEATURE_ATTACKS_IN_FLIGHT.add(message.id);
  try {
    const card = await attackFromCardNow(button, message, actor, flags0);
    // Counted once the attack is made (a dismissed dialog counts nothing), on the
    // GM's client where this one may not write the card - with the creatures it struck where the card keeps a
    // per-creature law.
    if (card) {
      const struckKeys = (flags0.attacks?.perTarget || flags0.attacks?.maxTargets)
        ? (card.flags?.["azeroth-rpg"]?.targets ?? []).map(t => t?.tokenId ?? t?.actorId ?? null).filter(Boolean) : [];
      const counted = await claimCardPress(message, { kind: "count", flag: "attacksMade", ...(struckKeys.length ? { targets: struckKeys } : {}) });
      if (!counted.ok) ui.notifications?.warn(game.i18n.localize(counted.reason ?? "AZEROTH.Card.PressNoGM"));
    }
    return card;
  } finally {
    FEATURE_ATTACKS_IN_FLIGHT.delete(message.id);
  }
}

/** The attack a card's Attack button makes, once the press is allowed. */
async function attackFromCardNow(button, message, actor, flags0) {
  // **THE CARD THIS ATTACK IS MADE FROM** (the Legacy branches' door 2): a feature's or
  // an ability's Use, by the key its row is filed under, so the attack card records
  // what made it - its `hit` cue, and a strike the feature's row draws instead.
  const fromFeature = (flags0.kind === "feature" || flags0.kind === "ability") && typeof flags0.featureKey === "string" && flags0.featureKey
    ? { messageId: message.id, key: flags0.featureKey }
    : null;
  // A creature's ability that attacks (D-647): the descriptor's own numbers
  // through the NPC attack door.
  if (flags0.kind === "ability" && flags0.attack) {
    // 14 §1: *a Boss's Boss Actions are separate from both* - its turn's
    // Half-Actions and its Reaction - and the points were spent when the
    // action was used (D-691), so this blow is charged nothing here. The
    // once-per-round Attack limit it used to be an exception to no longer
    // exists (D-711).
    // **A BOSS ACTION'S ATTACK** (D-809): Maul's *the attack Test takes Boon* against a
    // creature already wounded (the target's Health below its maximum, read as the
    // attack is made) and its *Bleeding 2* landing with the hit.
    const bossAttack = flags0.bossAttack ?? null;
    const aimed = [...(game.user?.targets ?? [])].find(t => t.actor)?.actor ?? null;
    const gateHolds = !bossAttack?.boonGate || (bossAttack.boonGate === "wounded" && aimed
      && (aimed.system?.health?.value ?? 0) < (aimed.system?.health?.max ?? 0));
    const boons = bossAttack && gateHolds ? (bossAttack.boons ?? 0) : 0;
    // **COVERING FIRE** (O-792): the shot owes no Reload first, and it leaves the row unloaded
    // through the weapon door's own shot state, on the active GM's client - asked before the
    // attack, so with no GM online it is refused in words and nothing is rolled.
    const { coveringFireRow, requestCoveringFireMark } = await import("../effects/covering-fire.mjs");
    const covering = coveringFireRow(actor, flags0);
    if (covering && !game.users?.activeGM) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.Boss.CoveringFire.NoGM", { boss: actor.name, row: covering.row }));
      return null;
    }
    const card = await npcAttackWithDialog(actor, null, null, {
      attack: flags0.attack,
      title: flags0.title ?? flags0.attack.name ?? null,
      bossAction: flags0.bossAction === true,
      fromFeature,
      ...(boons > 0 ? { cardBoons: { boons, names: [bossAttack.name ?? flags0.title ?? ""] } } : {}),
      ...((bossAttack?.landsOnHit ?? []).length ? { landsOnHit: bossAttack.landsOnHit.map(l => ({ ...l, source: bossAttack.name ?? "" })) } : {})
    });
    // Cut and Turn: *moves up to his Speed without provoking and attacks at the end of
    // the move* - the Disengage the Use laid ends with the attack.
    if (card && flags0.bossDisengage && actor.statuses?.has("disengaging")) await actor.toggleStatusEffect("disengaging", { active: false });
    if (card && covering) {
      const marked = await requestCoveringFireMark({ weapon: covering.weapon, card });
      ui.notifications?.[marked?.ok ? "info" : "warn"](game.i18n.format(marked?.ok ? "AZEROTH.Boss.CoveringFire.Unloaded" : "AZEROTH.Boss.CoveringFire.NotMarked", { boss: actor.name, row: covering.row }));
    }
    return card;
  }
  // **A GADGET'S ATTACK IS MADE WITH THE GADGET** (04's Net-o-Matic Projector; the
  // Legacy branches' door 7): no weapon in hand is swung, the Use paid the action,
  // and the hit lays what the card records - each condition with its escape at the
  // striker's Spell DC (`workflows.rollTest`'s `landsOnHit`).
  if (flags0.kind === "feature" && flags0.gadgetAttack) {
    const g = flags0.gadgetAttack;
    if (flags0.gadgetTarget) {
      if (refuseFalseHold(actor, g.name)) return null;
      const aimed = [...(game.user.targets ?? [])].filter(t => t.actor);
      if (aimed.length !== 1) {
        ui.notifications?.warn(game.i18n.format("AZEROTH.Laid.OneTarget", { name: g.name }));
        return null;
      }
      if (refuseGadgetTarget(message, aimed[0].actor)) return null;
    }
    return attackWithDialog(actor, gadgetWeapon(g), null, {
      damage: Number(g.damage) > 0, budget: "none", gainsMomentum: button.dataset.noMomentum === undefined,
      landsOnHit: (g.inflicts ?? []).map(i => ({ ...i, source: g.name ?? "" })),
      fromFeature
    });
  }
  // **WHAT IS IN HAND IS `readyWeapons`** (D-769): a shifted character swings
  // its block's first row, and a melded sword is never the fallback.
  // A drake form melds too (02, *Drake form*), so its block's rows are the weapons and
  // no sword is the fallback.
  const weapons = actor.shape && meldsGear(actor.shape.kind) ? [] : actor.items.filter(i => i.type === "weapon");
  const ready = actor.readyWeapons?.() ?? weapons.filter(w => w.system?.equipped);
  const weapon = ready[0]
    ?? (actor.type === "npc" ? null : weapons[0] ?? null);
  // A maneuver's card may fix the DC (Disarm's Opposed Test at 12) and
  // ask for no damage line (D-626).
  const dc = Number(button.dataset.dc) || null;
  if (!weapon) {
    if (actor.type !== "npc" || !actor.system?.attacks?.length) {
      ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.NoWeapon"));
      return;
    }
    return npcAttackWithDialog(actor, 0, null, {
      dc, damage: button.dataset.noDamage === undefined, budget: button.dataset.budget ?? null,
      gainsMomentum: button.dataset.noMomentum === undefined,
      fromFeature
    });
  }
  return attackWithDialog(actor, weapon, null, {
    dc, damage: button.dataset.noDamage === undefined, budget: button.dataset.budget ?? null,
    gainsMomentum: button.dataset.noMomentum === undefined,
    fromFeature,
    // 06 §7's Riposte, so 04's Counterstrike line comes ticked (D-711 phase 2).
    riposte: button.dataset.riposte !== undefined,
    // The Boon each of the card's attacks gains (04's Fan of Knives at rank 2; the
    // Legacy branches' door 26), a ticked line on the dialog.
    ...(flags0.kind === "feature" && (Number(flags0.attackBoons?.boons) || 0) > 0 ? { cardBoons: { boons: Math.trunc(Number(flags0.attackBoons.boons)), names: [...(flags0.attackBoons.by ?? [])] } } : {})
  });
}

/**
 * 06 §1's Off-Hand Attack, from the main-hand card it rides (D-711).
 *
 * *When you Attack with the weapon in your main hand you may also make one
 * attack with the weapon in your off hand. It costs no Half-Action.* The button
 * names the weapon it was drawn for; a weapon taken out of that hand since is
 * refused here rather than swung with something else, and the budget's own
 * one-a-round refuses a second in its own words.
 */
async function offHandFromCard(button, message) {
  const actor = ChatMessage.getSpeakerActor(message.speaker);
  if (!actor) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.ActorGone"));
    return;
  }
  // Out of what the actor fights with NOW (`readyWeapons`, D-769): a weapon that
  // melded into a shape since the card was posted is in nobody's hand.
  const ready = actor.readyWeapons?.() ?? actor.items.filter(i => i.type === "weapon" && i.system?.equipped);
  const weapon = ready.find(w => w?.id && w.id === button.dataset.itemId) ?? null;
  if (!weapon || weapon.type !== "weapon" || weapon.system?.equipped !== true || weapon.system?.offHand !== true) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.NoOffHand"));
    return;
  }
  return attackWithDialog(actor, weapon, null, { offHand: true });
}

/** The claw rolls pressed and not yet rolled on this client (D-1166). */
const CLAW_ROLLS_IN_FLIGHT = new Set();

/**
 * **THE NEXT CLAW ROLL OF ONE OFF-HAND ATTACK** (04's Blooded Claws at rank 3: *your
 * Off-Hand Attack with your claws makes two attack rolls in place of one, and each roll may
 * target a different creature within your reach*; Raking Claws at rank 2: *each time you make
 * your Off-Hand Attack with your claws, you make one extra claw attack roll as part of it*;
 * the lead, R44, R45 and R53; the plan's C16; D-1166).
 *
 * The rolls sit inside the one Off-Hand Attack the first roll paid for, so each after it is
 * `budget: "none"` and spends nothing - the door Extra Attack's second roll uses. Refused in
 * words, before anything is rolled: a roll past the count (`offHandRolls` read NOW), a roll
 * outside the attacker's own turn, the claws no longer equipped, and a card already pressed.
 * The press is marked on the card once the roll's own card exists, so a dismissed dialog
 * spends nothing. Each roll aims at what the presser has targeted.
 */
async function clawRollFromCard(button, message) {
  const actor = ChatMessage.getSpeakerActor(message.speaker);
  if (!actor) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.ActorGone"));
    return null;
  }
  if (!actor.isOwner) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.NotYours"));
    return null;
  }
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const n = Math.trunc(Number(button.dataset.clawRoll)) || 0;
  if (flags.clawPressed === true || CLAW_ROLLS_IN_FLIGHT.has(message.id)) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Claws.Roll.Refuse.Pressed"));
    return null;
  }
  const ready = actor.readyWeapons?.() ?? [];
  const claws = ready.find(w => w?.id && w.id === button.dataset.itemId) ?? null;
  if (!claws) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Claws.Roll.Refuse.NoClaws", { name: actor.name }));
    return null;
  }
  const { offHandRolls } = await import("../rules/initiative.mjs");
  const of = offHandRolls(actor.clawFacts?.() ?? {});
  if (n < 2 || n > of) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Claws.Roll.Refuse.PastCount", { name: actor.name, of }));
    return null;
  }
  const fight = actor.activeFight?.() ?? null;
  if (fight && !(fight.getCombatantsByActor?.(actor) ?? []).some(c => c.id === fight.combatant?.id)) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Claws.Roll.Refuse.NotYourTurn", { name: actor.name }));
    return null;
  }
  // **THIS TURN'S CARD ALONE** (the review's S1): a roll left unpressed on an old card is no free attack later.
  // The card records the fight, round and turn it was made in (`rules/claws.mjs#clawRollStamp`).
  if (clawRollStale(flags.clawRoll ?? null, { fight: fight ? { id: fight.id, round: fight.round, turn: fight.turn } : null, worldTime: game.time?.worldTime ?? 0 })) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Claws.Roll.Refuse.Stale", { name: actor.name }));
    return null;
  }
  CLAW_ROLLS_IN_FLIGHT.add(message.id);
  try {
    const card = await attackWithDialog(actor, claws, null, { offHand: true, budget: "none", clawRoll: n });
    if (card) await message.update({ "flags.azeroth-rpg.clawPressed": true });
    return card;
  } finally {
    CLAW_ROLLS_IN_FLIGHT.delete(message.id);
  }
}

/** The extra attacks pressed and not yet rolled on this client, so a second press waits (D-772). */
const STRIKES_IN_FLIGHT = new Set();

/**
 * **AN EXTRA ATTACK OFF A CARD** (04's Flurry: *Once a round, when an attack
 * reaches SL 2, make one extra attack against the same target. At rank 2 this
 * may happen twice a round*; Wide Swing's Cleave: *one attack against another
 * target within reach at Damage Rating −2. Once per round*; D-772).
 *
 * The order is D-768's: refuse in words, attack, then mark. It costs no
 * Half-Action (`budget: "none"`, the door an Opportunity Attack and a Parry use)
 * and it is ONE attack - it rolls once, as a blow bought with nothing more
 * (`rollsPerAttack`). The round's record is the clock (`markRoundOnce`, D-761),
 * judged before the dialog opens and marked once the attack's card exists, so
 * a dismissed dialog spends nothing; a press already in flight on this client
 * waits.
 *
 * - **Flurry's same target**: the card's own first target, set for the presser
 *   and put back after, as an Opportunity Attack does (`takeOpportunity`).
 * - **Cleave's other target**: what the presser has targeted, and never the
 *   creature this blow struck.
 */
async function extraStrikeFromCard(button, message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const actor = ChatMessage.getSpeakerActor(message.speaker);
  if (!actor) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.ActorGone"));
    return null;
  }
  if (!actor.isOwner) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.NotYours"));
    return null;
  }
  const offer = (flags.extraStrikes ?? []).find(x => x.identifier === button.dataset.strike) ?? null;
  const ready = actor.readyWeapons?.() ?? actor.items.filter(i => i.type === "weapon" && i.system?.equipped);
  const weapon = ready.find(w => w?.id && w.id === (button.dataset.itemId ?? offer?.weaponId)) ?? null;
  if (!offer || !weapon) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.ExtraStrike.Gone", { name: offer?.name ?? "" }));
    return null;
  }
  const key = `${message.id}:${offer.identifier}`;
  if (STRIKES_IN_FLIGHT.has(key)) return null;
  // The round's record: one of the talent's marks still free, or refused.
  const fight = actor.activeFight?.() ?? null;
  const combatant = fight ? (fight.getCombatantsByActor(actor)?.[0] ?? null) : null;
  const round = combatant?.getFlag("azeroth-rpg", "round") ?? {};
  const used = combatant && round.number === fight.round ? (round.once ?? []) : [];
  const mark = combatant ? nextRoundMark(offer.identifier, offer.count, used) : null;
  if (combatant && !mark) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.ExtraStrike.Spent", { name: offer.name }));
    return null;
  }
  // Whom it strikes.
  const struck = flags.targets?.[0] ?? null;
  const onCanvas = canvas?.ready === true;
  const previous = onCanvas ? [...(game.user.targets ?? [])].map(t => t.id) : null;
  if (offer.target === "other") {
    const aimed = [...(game.user.targets ?? [])].map(t => t.id);
    if (struck?.tokenId && aimed.includes(struck.tokenId)) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.ExtraStrike.NotSame", { name: offer.name, target: struck.name ?? "" }));
      return null;
    }
    // **04's CAT'S DANCE** (*against a different creature within your reach*; the Witch Hunter plan's wave 2b): one
    // creature aimed at, inside the striker's reach between the nearest squares (D-732), where both stand on the board.
    if (offer.reach) {
      const aimedTokens = [...(game.user.targets ?? [])];
      if (aimedTokens.length !== 1) {
        ui.notifications?.warn(game.i18n.format("AZEROTH.ExtraStrike.OneOther", { name: offer.name }));
        return null;
      }
      const own = actor.getActiveTokens?.(true)?.[0] ?? null;
      const { feetBetweenTokens, reachOfActor } = await import("../canvas/engaged.mjs");
      const feet = own && own.document?.parent === aimedTokens[0].document?.parent ? feetBetweenTokens(own, aimedTokens[0]) : null;
      const reach = reachOfActor(actor);
      if (typeof feet === "number" && feet > reach) {
        ui.notifications?.warn(game.i18n.format("AZEROTH.ExtraStrike.OutOfReach", { name: offer.name, target: aimedTokens[0].name ?? "", feet: Math.round(feet), reach }));
        return null;
      }
    }
  }
  // **A PRICE PAID AT THE PRESS** (04's Second Cut and Cat's Dance: *you may spend 2 Tempo*; the Witch Hunter plan's
  // wave 2b): judged here before anything is spent, the pool's own delta paid once the round is claimed, and given
  // back with the round's mark where the attack's dialog is dismissed.
  const pool = offer.cost > 0 ? (actor.poolSnapshot?.() ?? []).find(p => p.name === offer.pool) ?? null : null;
  if (offer.cost > 0 && (!pool || (Number(pool.value) || 0) < offer.cost)) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.ExtraStrike.Short", { name: offer.name, n: offer.cost, held: Number(pool?.value) || 0 }));
    return null;
  }
  STRIKES_IN_FLIGHT.add(key);
  let claimed = false;
  let paid = false;
  let card = null;
  try {
    if (offer.cost > 0) {
      if (combatant?.isOwner && mark) {
        claimed = (await combatant.markRoundOnce(mark))?.added === true;
        if (!claimed) {
          ui.notifications?.warn(game.i18n.format("AZEROTH.ExtraStrike.Spent", { name: offer.name }));
          return null;
        }
      }
      const { adjustPool } = await import("../documents/pool-writes.mjs");
      paid = (await adjustPool(actor, { kind: pool.kind, name: pool.name, itemId: pool.itemId }, -offer.cost, { need: true }))?.ok === true;
      if (!paid) {
        ui.notifications?.warn(game.i18n.format("AZEROTH.ExtraStrike.Short", { name: offer.name, n: offer.cost, held: Number(pool?.value) || 0 }));
        return null;
      }
    }
    if (offer.target === "same" && struck?.tokenId && onCanvas && canvas.tokens?.get(struck.tokenId)) canvas.tokens.setTargets([struck.tokenId]);
    card = await attackWithDialog(actor, weapon, null, {
      budget: "none", ratingDelta: Math.trunc(Number(offer.rating)) || 0,
      ...(offer.triggered === true ? { triggered: true } : {}),
      ...(Number(offer.boons) > 0 ? { cardBoons: { boons: Math.trunc(Number(offer.boons)), names: [offer.name] } } : {})
    });
    if (card && combatant?.isOwner && mark && !claimed) await combatant.markRoundOnce(mark);
    // 04's Second Cut and Cat's Dance (wave 2b): the paid strike's own record, where the hunter stands and at whom.
    if (card && offer.cost > 0) {
      const { postFeatureEvent } = await import("../effects/feature-events.mjs");
      const at = (card.flags?.["azeroth-rpg"]?.targets ?? []).map(t => (t?.tokenId ? canvas?.tokens?.get?.(t.tokenId) ?? null : null)).filter(Boolean);
      await postFeatureEvent({ actor, token: actor.getActiveTokens?.(true)?.[0] ?? null, featureKey: offer.identifier, targets: at,
        lines: [game.i18n.format("AZEROTH.ExtraStrike.PaidLine", { name: actor.name, talent: offer.name, n: offer.cost, pool: game.i18n.localize(AZEROTH.poolTypes?.[offer.pool] ?? offer.pool ?? "") })] });
    }
    return card;
  } finally {
    STRIKES_IN_FLIGHT.delete(key);
    if (offer.target === "same" && previous && onCanvas) canvas.tokens.setTargets(previous);
    if (!card && paid) {
      const { adjustPool } = await import("../documents/pool-writes.mjs");
      await adjustPool(actor, { kind: pool.kind, name: pool.name, itemId: pool.itemId }, offer.cost);
    }
    if (!card && claimed) await combatant.releaseRoundMarks({ round: combatant.combat?.round ?? 0, once: [mark] });
  }
}

/** Each ACTIVE effect's system flags on an actor, as the pure readers take them. */
function activeFlagsOf(actor) {
  return (actor?.effects ?? []).filter(e => e.active !== false).map(e => e.flags?.["azeroth-rpg"] ?? {});
}

/** An actor by uuid, quietly. */
function actorAt(uuid) {
  if (!uuid) return null;
  try {
    const doc = fromUuidSync(uuid);
    return doc?.documentName === "Actor" ? doc : null;
  } catch {
    return null;
  }
}

/** The round record of a creature's combatant in its fight: `{combatant, used}`. */
function roundRecordOf(actor) {
  const fight = actor?.activeFight?.() ?? null;
  const combatant = fight ? (fight.getCombatantsByActor(actor)?.[0] ?? null) : null;
  const round = combatant?.getFlag("azeroth-rpg", "round") ?? {};
  return { combatant, used: combatant && round.number === fight.round ? (round.once ?? []) : [] };
}

/** The kill offers pressed and not yet rolled on this client (D-773). */
const KILL_STRIKES_IN_FLIGHT = new Set();

/**
 * **ONE MORE ATTACK A KILL GAVE** (04's Killing Spree: *make one attack
 * immediately against another target within reach*; Beast Frenzy: *Once a round
 * per rank ... it may attack again immediately*; D-773), from the card the damage
 * door posted (`effects/after-blow.mjs#offerKillStrikes`).
 *
 * D-768's order: refuse in words, attack, then mark. The attack costs no budget
 * (`budget: "none"`) and rolls once, as Flurry's does. **The clock**: Beast
 * Frenzy's *once a round per rank* is the striker's round record (`identifier:N`);
 * Killing Spree names no limit, so each offer is good for one attack, marked on
 * the same record under the offer's own card. A Killing Spree aimed at the
 * creature it just killed is refused: *another target*.
 */
async function killStrikeFromCard(button, message) {
  const offer = message.flags?.["azeroth-rpg"]?.killStrike ?? null;
  const striker = actorAt(offer?.strikerUuid);
  if (!offer || !striker) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.ExtraStrike.Gone", { name: offer?.name ?? "" }));
    return null;
  }
  if (!striker.isOwner) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.NotYours"));
    return null;
  }
  if (KILL_STRIKES_IN_FLIGHT.has(message.id)) return null;
  const { combatant, used } = roundRecordOf(striker);
  const key = offer.once ? offer.identifier : `${offer.identifier}@${message.id}`;
  const mark = combatant ? nextRoundMark(key, offer.once ? offer.count : 1, used) : null;
  if (combatant && !mark) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.ExtraStrike.Spent", { name: offer.name }));
    return null;
  }
  if (offer.target === "other") {
    const aimed = [...(game.user.targets ?? [])].map(t => ({ tokenId: t.id, actorId: t.actor?.id ?? null }));
    if (aimed.some(t => namesTarget(offer.killed, t))) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.ExtraStrike.NotSame", { name: offer.name, target: offer.killed?.name ?? "" }));
      return null;
    }
  }
  KILL_STRIKES_IN_FLIGHT.add(message.id);
  // **THE ROUND IS CLAIMED BEFORE THE ATTACK** (the wave 2 review): a second press in flight finds the
  // mark spent and is refused in words; a dismissed dialog gives the mark back (`releaseRoundMarks`).
  let claimed = false;
  if (combatant?.isOwner && mark) {
    claimed = (await combatant.markRoundOnce(mark))?.added === true;
    if (!claimed) {
      KILL_STRIKES_IN_FLIGHT.delete(message.id);
      ui.notifications?.warn(game.i18n.format("AZEROTH.ExtraStrike.Spent", { name: offer.name }));
      return null;
    }
  }
  let card = null;
  try {
    if (striker.type === "npc") card = await npcAttackWithDialog(striker, 0, null, { budget: "none" });
    else {
      const ready = striker.readyWeapons?.() ?? [];
      const weapon = ready.find(w => w?.system?.offHand !== true) ?? ready[0] ?? null;
      if (!weapon) {
        ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.NoWeapon"));
        return null;
      }
      // **KILLING SPREE'S STEP, THEN ITS ONE ATTACK** (*you may move up to 10 feet, provoking
      // nothing, and make one attack*; the class talent audit, D-1882): the space picked on
      // the board - Escape stays put - as a displacement, then R6's triggered attack, one roll.
      if (offer.step > 0) {
        const own = striker.getActiveTokens?.(true)?.[0]?.document ?? null;
        if (own?.parent && own.parent.id === canvas?.scene?.id) {
          const { pickStep, stepTo } = await import("../effects/steps.mjs");
          const picked = await pickStep(own, { feet: offer.step, sight: "seen", name: own.name ?? striker.name,
            hint: game.i18n.format("AZEROTH.KillStrike.StepHint", { name: own.name ?? striker.name, feet: offer.step }) });
          if (picked) await stepTo({ token: own, to: picked.to, feet: offer.step, by: striker, move: null });
        }
      }
      card = await attackWithDialog(striker, weapon, null, { budget: "none", triggered: true });
    }
    return card;
  } finally {
    if (!card && claimed) await combatant.releaseRoundMarks({ round: combatant.combat?.round ?? 0, once: [mark] });
    KILL_STRIKES_IN_FLIGHT.delete(message.id);
  }
}

/**
 * **HALF THE BLOW ON A SECOND ENEMY** (04's Blade Flurry: *Once a round per rank,
 * when you hit with an attack, a second enemy within 5 feet of the target takes
 * half the damage, rounded down*; D-773). The second creature is the one the
 * presser targets - never the creature struck - and where both stand on the
 * viewed scene it must be within the talent's feet of the target, measured
 * between the nearest squares (D-732); otherwise the distance is the table's.
 * **MY READING**: half of what the blow dealt the target, landing as it stands -
 * no second mitigation - and no attack, so it offers no Parry. Written by whoever
 * may write the creature (a GM, most often), and refused in words otherwise.
 */
async function blowShareFromCard(button, message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  // Half of what the blow DEALT (04's Blade Flurry): a first target's hit turned into a
  // miss dealt nothing to share (door 13).
  if (refuseWithdrawn(message, 0, "AZEROTH.Miss.PressWithdrawn")) return null;
  const offer = flags.blowShare ?? null;
  const striker = ChatMessage.getSpeakerActor(message.speaker);
  if (!offer || !striker) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.ExtraStrike.Gone", { name: offer?.name ?? "" }));
    return null;
  }
  if (refuseFalseHold(striker, offer.name)) return null;
  const aimed = [...(game.user.targets ?? [])];
  const struck = flags.targets?.[0] ?? null;
  const second = aimed.filter(t => !namesTarget(struck, { tokenId: t.id, actorId: t.actor?.id ?? null }));
  if (second.length !== 1 || !second[0].actor) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.BlowShare.OneTarget", { name: offer.name }));
    return null;
  }
  const token = second[0];
  const victim = token.actor;
  if (!victim.isOwner) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.BlowShare.NotYours", { name: victim.name }));
    return null;
  }
  const struckToken = struck?.tokenId ? canvas?.tokens?.get(struck.tokenId) ?? null : null;
  if (struckToken && canvas?.grid) {
    const feet = feetApart(struckToken, token);
    if (typeof feet === "number" && feet > (Number(offer.feet) || 0)) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.BlowShare.TooFar", { name: offer.name, target: victim.name, feet: Math.round(feet), max: offer.feet }));
      return null;
    }
  }
  const { combatant, used } = roundRecordOf(striker);
  const mark = combatant ? nextRoundMark(offer.identifier, offer.count, used) : null;
  if (combatant && !mark) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.ExtraStrike.Spent", { name: offer.name }));
    return null;
  }
  if (combatant?.isOwner && mark) {
    const marked = await combatant.markRoundOnce(mark);
    if (marked?.added !== true) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.ExtraStrike.Spent", { name: offer.name }));
      return null;
    }
  }
  const before = victim.system?.health?.value ?? 0;
  // **THE SHARE'S RECORD** (O-362; run close-F2): the first target's blow as the resolver met it,
  // moved and halved (`rules/blow-doors.mjs#resolveRecord`), so a knight taking the share halves
  // it under Icebound Fortitude before the Armor Points and Ward that met it. The door reads it
  // only where it resolves to exactly `offer.half`.
  const { withSteps } = await import("../rules/blow-records.mjs");
  const shareRecord = withSteps(flags.damageByTarget?.[0]?.mitigationSource ?? null, { moved: true }, { half: true });
  await victim.applyDamage(Number(offer.half) || 0, { struck: true, attack: false, location: "body", type: flags.damageType ?? null, by: striker, mitigation: shareRecord });
  const dealt = Math.max(0, before - (victim.system?.health?.value ?? before));
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: striker }),
    content: `<p class="azeroth-drain">${game.i18n.format("AZEROTH.BlowShare.Line", { talent: offer.name, name: victim.name, n: dealt })}</p>`,
    flags: { "azeroth-rpg": { kind: "blowShare" } }
  });
}

/** The evades pressed and not yet settled on this client (D-773). */
const EVADES_IN_FLIGHT = new Set();

/**
 * **A DISENGAGED STEP OFF A BLOW THAT MISSED** (04's Elusive: *When an attack
 * against you misses or deals no damage, you may spend 2 Energy and move 5 feet per
 * rank as though you had Disengaged*; D-773), pressed by the DEFENDER on the
 * attack's own card (`data-reaction-owner`). The price is paid, and the
 * `disengaging` state Disengage itself lays - which no departure provokes (D-694) -
 * holds until the end of the turn the attack was made in; the step is the
 * table's to walk. Once a card.
 */
async function evadeFromCard(button, message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const row = (flags.evades ?? []).find(r => r.actorUuid === button.dataset.actorUuid) ?? null;
  const actor = actorAt(row?.actorUuid);
  if (!row || !actor) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Reaction.Refuse.Gone"));
    return null;
  }
  if (!actor.isOwner) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Reaction.Refuse.NotYours", { name: actor.name }));
    return null;
  }
  const key = `${message.id}:${actor.uuid}`;
  if (EVADES_IN_FLIGHT.has(key) || actor.getFlag("azeroth-rpg", "evaded")?.messageId === message.id) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Evade.Already", { name: actor.name }));
    return null;
  }
  const evadeRow = evadeFor(actor.takenTalents?.() ?? []);
  // 04's Adrenaline takes its Energy off Elusive's price too (decision 13, D-1881).
  const evade = evadeRow ? { ...evadeRow, cost: evadeRow.pool ? evadeRow.cost - classDiscountFor(actor.takenTalents?.() ?? [], { pool: evadeRow.pool, className: "Rogue", amount: evadeRow.cost }).discount : 0 } : null;
  const pool = evade?.pool ? (actor.poolSnapshot?.() ?? []).find(p => p.name === evade.pool) ?? null : null;
  // 04's Tumble (the Witch Hunter's Cat; wave 2b) costs nothing: no pool is asked.
  if (!evade || (evade.pool && (!pool || (pool.value ?? 0) < evade.cost))) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Evade.Short", { name: actor.name, talent: evade?.name ?? "", n: evade?.cost ?? 0 }));
    return null;
  }
  // **AS THOUGH YOU HAD DISENGAGED - AND WHAT BARS A DISENGAGE BARS IT** (the F4b review, S5):
  // an Anchor, Heavy Hours, Relentless Advance and Chains of Ice, asked at the one door every
  // Disengage asks, before the Energy is spent - and before Tumble's once-a-round mark is
  // claimed, so a barred step keeps its round (judge, then claim; the Witch Hunter's final
  // architect review, finding 2). The bar says itself in words (`refuseDisengage`).
  const { refuseDisengage } = await import("../effects/disengage-bars.mjs");
  if (await refuseDisengage(actor)) return null;
  // **ONCE A ROUND** (Tumble: *Once a round, when a melee attack misses you*): the round's record of the creature that
  // steps, claimed after every refusal and before anything is spent (`markRoundOnce`), refused in words where it is spent.
  if (evade.once === "round") {
    const { combatant: mine, used } = roundRecordOf(actor);
    const onceMark = mine ? nextRoundMark(evade.identifier, 1, used) : null;
    if (mine && (!onceMark || !mine.isOwner || (await mine.markRoundOnce(onceMark))?.added !== true)) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.Evade.OncePerRound", { name: actor.name, talent: evade.name }));
      return null;
    }
  }
  EVADES_IN_FLIGHT.add(key);
  try {
    if (pool && evade.cost > 0) await actor.updatePool({ itemId: pool.itemId, kind: pool.kind, value: pool.value - evade.cost });
    await actor.setFlag("azeroth-rpg", "evaded", { messageId: message.id });
    const fight = actor.activeFight?.() ?? null;
    const span = fight?.started && fight.combatant
      ? { duration: { value: 0, units: "turns", expiry: "turnEnd" }, start: { combat: fight.id, combatant: fight.combatant.id, round: fight.round, turn: fight.turn, time: game.time.worldTime } }
      : null;
    await applyCondition(actor, "disengaging", { until: span });
    // 04's Tumble (the Witch Hunter plan's wave 2b): its own record, where the hunter stands, so its picture is Tumble's.
    // 04's Elusive (the rework's animation phase): a step paid in Energy is its own record too, keyed by the talent
    // taken, so its picture plays where the Rogue stands (`rules/rdr-feature-animations.mjs`).
    // `evadeFor` names a talent of this same list, so the lookup always answers.
    if (!evade.identifier) evade.identifier = (actor.takenTalents?.() ?? []).find(t => t.name === evade.name)?.identifier ?? null;
    const { postFeatureEvent } = await import("../effects/feature-events.mjs");
    return postFeatureEvent({ actor, token: actor.getActiveTokens?.(true)?.[0] ?? null, featureKey: evade.identifier,
      lines: [game.i18n.format(evade.pool ? "AZEROTH.Evade.Line" : "AZEROTH.Evade.LineFree", { name: actor.name, talent: evade.name, feet: evade.feet, n: evade.cost })] });
  } finally {
    EVADES_IN_FLIGHT.delete(key);
  }
}

/**
 * Apply damage to every selected token's actor.
 *
 * The arithmetic already happened in `rules/mitigation.mjs` when the card was
 * built; this only writes the result, so a card applied twice applies the same
 * number twice rather than recomputing a different one.
 */
/**
 * Who a no-target Apply must NOT reach (the lead's item 24): whoever struck
 * the blow, and - where they are a bound creature - the character they are
 * bound to. **The world actor's id both times**: a token's synthetic actor is
 * a copy and a bond is the world actor's (D-650).
 * @param {Actor|null} attacker
 * @returns {Set<string>}
 */
function excluded(attacker) {
  const out = new Set();
  if (!attacker) return out;
  const world = worldActorOf(attacker) ?? attacker;
  out.add(world.id);
  const ownerUuid = bondOf(world)?.ownerUuid ?? null;
  const owner = ownerUuid ? fromUuidSync(ownerUuid) : null;
  if (owner) out.add((worldActorOf(owner) ?? owner).id);
  return out;
}

// The resolver lives in `dice/annotate.mjs` now (D-720): the GM-side
// annotation has to land on exactly the document a Reaction's door wrote its
// mark on, so one function answers "which actor is this row" for both.

/**
 * Apply Damage. A button on a target row carries its index, and the damage
 * for that row was mitigated against that target's own armour and Ward when
 * the card was made. A button with no row falls back to the controlled
 * tokens, which is the pre-Phase-3 behaviour and the only one available to a
 * card that carried no targets.
 */
async function applyDamageToTargets(button, message, recordedAttack = false, transfer = null) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const recordedExplosive=flags.equipmentExplosive&&transfer===EXPLOSIVE_DAMAGE_CAPABILITY;
  if(recordedExplosive)transfer=null;
  if(flags.equipmentExplosivePending&&!flags.equipmentExplosive){
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Explosives.Pending"));return {ok:false,pending:true};
  }
  if(flags.equipmentExplosive&&!recordedExplosive){
    return (await import("../effects/equipment-explosives.mjs")).requestExplosiveApply(message,Number(button.dataset.targetIndex));
  }
  if (snareOwnsCondition(flags, "entangled")) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.ExplosiveTrap.Refused")); return;
  }
  // **A ROW TURNED INTO A MISS APPLIES NOTHING, ON A TRACKED CARD TOO** (the reactions
  // batch, 2026-11-06): a Parry that held writes the row `withdrawn` and leaves a mark
  // bound to this card, and the tracked Apply refuses a withdrawn row as *changed* -
  // so the mark was never spent, the press said *the attack operation was not
  // confirmed*, and the mark stood for good against a card that can never be applied,
  // where 04's Survival Instincts and a Signature's halving read it as standing. The
  // row's `withdrawn` is final (`annotate.mjs` never clears it), so this is judged
  // here, before any claim on the card, through the legacy path's own rule.
  if (button.dataset.self === undefined && !recordedAttack && rowWithdrawn(flags, button.dataset.targetIndex)) {
    await spendWithdrawnMark(message, Number(button.dataset.targetIndex));
    return;
  }
  if (flags.attackResolution && button.dataset.self === undefined && !recordedAttack) {
    return requestAttackApply(message, Number(button.dataset.targetIndex));
  }
  // **04's EYE OF THE STORM: ONE CREATURE, WITHIN 60 FEET, ONCE** (the wave 2 review): its card's Apply
  // is judged and written by the strike's own door (`effects/audit-cunning.mjs#eyeApply`).
  if (flags.kind === "feature" && flags.identifier === "eye-of-the-storm" && button.dataset.self === undefined) {
    const { eyeApply } = await import("../effects/audit-cunning.mjs");
    return eyeApply(message);
  }
  // **04's HERALD OF THE VOID: ONE OTHER CREATURE, WITHIN 10 FEET OF THE ONE STRUCK, ONCE** (the class talent
  // audit's final review): its card's Apply is judged and written by the spread's own door, never the
  // controlled-token fallback below, which struck every selected token as often as it was pressed.
  if (flags.kind === "feature" && flags.identifier === "herald-of-the-void" && button.dataset.self === undefined) {
    const { heraldApply } = await import("../effects/audit-cunning.mjs");
    return heraldApply(message);
  }
  if (flags.kind === "spell" && flags.identifier === "mana-burn") {
    const { applyManaBurn } = await import("../effects/mana-burn.mjs");
    try {
      const result = await applyManaBurn(message.id,
        button.dataset.targetIndex === undefined ? null : Number(button.dataset.targetIndex));
      if (!result?.ok) ui.notifications?.warn(game.i18n.localize(
        result?.claimed ? "AZEROTH.ManaBurn.Partial" : "AZEROTH.ManaBurn.Refused"));
    } catch (error) {
      console.warn("azeroth-rpg | Mana Burn request", error);
      ui.notifications?.warn(game.i18n.localize("AZEROTH.ManaBurn.Unknown"));
    }
    return;
  }
  if (flags.kind === "spell" && flags.identifier === "conflagrate") {
    const { conflagrateApplyReady, requestConflagrateDamage } = await import("../effects/conflagrate.mjs");
    if (message.getFlag("azeroth-rpg", "conflagrateReview")?.stage === "complete") return {ok:true,already:true,reviewed:true};
    if (!conflagrateApplyReady(message)) {
      ui.notifications?.warn(game.i18n.localize("AZEROTH.Conflagrate.Unresolved"));
      return {ok:false,reason:"conflagrate-unresolved"};
    }
    if (!recordedAttack) {
      const result = await requestConflagrateDamage(message);
      if (!result?.ok) ui.notifications?.warn(game.i18n.localize("AZEROTH.Conflagrate.Unresolved"));
      return result;
    }
  }
  // WHAT THE TARGET'S SIGNATURE TOOK BACK (08 SS20, D-692): the thorns land on
  // the SPEAKER, who is the one who swung. `applyHealing` has read `data-self`
  // since a drain heals its caster (D-625) and this is the same shape.
  //
  // **A RETALIATION IS A BLOW AND NO ATTACK** (the final review of D-757; the
  // tick's own ruling, S1): 08 §20's thorns and 07's Immolation answering a
  // melee hit spend no Parry or Block mark the swinger holds against an attack,
  // and add no Death Step to a dying swinger (06 §9 counts an attack).
  if (button.dataset.self !== undefined) {
    if(button.dataset.retaliationCast){
      const {requestSignatureRetaliation}=await import('../effects/signature-retaliation.mjs');
      const result=await requestSignatureRetaliation({message,index:Number(button.dataset.struckIndex),cast:button.dataset.retaliationCast});
      if(!result.ok)ui.notifications?.warn(game.i18n.localize('AZEROTH.Signature.RetaliationUnresolved'));
      return result;
    }
    // *A creature that hits you* (08 §20's thorns, 07's Immolation): a hit a Parry or
    // Afterimage turned into a miss struck nobody, so nothing answers it (door 13).
    if (refuseWithdrawn(message, button.dataset.struckIndex, "AZEROTH.Miss.StruckBackWithdrawn")) return;
    const self = ChatMessage.getSpeakerActor(message.speaker);
    if (!self) {
      ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.ActorGone"));
      return;
    }
    // What a blow does beyond its target - Killing Blow, a Paladin's Zeal, the
    // damaged mark - runs inside `applyDamage` for every door now (D-768); a
    // retaliation names no attacker, exactly as it always did. **It is DEALT by the
    // creature struck**, whose Signature answered, so 04's Drawn Across on that creature
    // halves it (the B3 review: no `resolveDamage` meets this number).
    const struckRow = button.dataset.struckIndex !== undefined ? (message.flags?.["azeroth-rpg"]?.targets?.[Number(button.dataset.struckIndex)] ?? null) : null;
    const answerer = struckRow ? targetActorOf(struckRow) : null;
    // The creature struck is named for 10 §3's exposure alone (`dealtBy`, D-1729): a creature whose thorns
    // drop its attacker reduced it to 0, and still nothing `by` drives runs on a retaliation.
    //
    // **IMMOLATION'S BLOW BACK CARRIES THE CAST'S SL ONCE** (07 §9; D-2219): a row naming its cast
    // (`data-sl-cast`) lands the card's recorded number with the SL where the attacker has not yet taken
    // the cast's SL from the tick, an entry or an earlier blow back, and the bare number where it has,
    // asked again here off the Sustain's record (`sustainSlForStrike`); the attacker is recorded
    // (`recordSustainSl`) once the SL-bearing blow has dealt damage.
    let amount = Number(button.dataset.damage) || 0;
    let slMark = null;
    if (button.dataset.slCast) {
      const record = (message.flags?.["azeroth-rpg"]?.spellSlRetaliations ?? [])
        .find(r => r?.cast === button.dataset.slCast && r.index === Number(button.dataset.struckIndex)) ?? null;
      if (record) {
        const { recordSustainSl, sustainSlForStrike } = await import("../effects/empower-areas.mjs");
        const { retaliationSlLanding } = await import("../rules/spell-sl.mjs");
        const holder = typeof record.casterUuid === "string" ? fromUuidSync(record.casterUuid) : null;
        const owed = sustainSlForStrike(holder, record.cast, self, { damage: {} }).added > 0;
        const landing = retaliationSlLanding(record, { owed });
        amount = landing.amount;
        if (landing.spend) slMark = () => recordSustainSl(holder, record.cast, self.uuid);
      }
    }
    const outcome = {};
    await self.applyDamage(halvedAmount(amount, dealtHalvedBy(answerer)), { struck: true, attack: false, location: "body", type: button.dataset.damageType || null, messageId: message.id, dealtBy: answerer, outcome });
    if (slMark && outcome.dealtDamage === true) await slMark();
    return;
  }
  const index = button.dataset.targetIndex;
  if (index !== undefined && flags.targets?.[Number(index)]) {
    const target = flags.targets[Number(index)];
    const effective = signatureApplyRows(flags, Number(index));
    if (!effective) return {ok:false,reason:"signatureChanged"};
    // **HALF ON A PASSED TEST** (the lead: *"Build it everywhere"*; the B6 fix): a creature
    // whose Resist on THIS card passed takes the half its row was worked out at - halved
    // before its own Ward, rounded down - where the card's damage halves on a pass
    // (`rules/resisted.mjs#halvesFor`). A creature with no Test recorded takes the whole.
    // **04's NINE LIVES** (the Witch Hunter's Cat: *you take no damage on a success and half on a failure*; T5; wave
    // 2b): a holder whose Reflex Test on THIS card halves its damage takes nothing on its success and the half on its
    // failure (`effects/witch-hunter-talents.mjs#nineLivesFor`).
    // **02's EVASION** (*On a successful Reflex Resilience Test from an attack or spell, you instead take no damage*):
    // nothing lands where the Reflex Test THIS card recorded passed (`effects/evasion.mjs#evasionFor`).
    if (button.dataset.rider === undefined && evasionFor(targetActorOf(target), flags, target)) {
      ui.notifications?.info(game.i18n.format("AZEROTH.Rogue.Evasion.None", { name: target.name ?? "" }));
      return;
    }
    const nine = button.dataset.rider === undefined ? nineLivesFor(targetActorOf(target), flags, target) : null;
    if (nine === "none") {
      ui.notifications?.info(game.i18n.format("AZEROTH.WhTalent.NineLives.None", { name: target.name ?? "" }));
      return;
    }
    const passedRow = button.dataset.rider === undefined && (nine === "half" || halvesFor(flags, target)) ? effective.passedRow : null;
    // A `let`: 07's Quick Ward resolves the row again below, where it answers this card (slice SB-C).
    let damage = passedRow
      ? Math.max(0, Math.trunc(Number(passedRow.damage)) || 0)
      : (effective.row?.damage ?? (Number(button.dataset.damage) || 0));
    const actor = targetActorOf(target);
    if (!actor) {
      ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.TargetGone"));
      return;
    }
    // **A SPELL THE SPELLBREAKER STOPPED** (02's Arcane Siphon and Spell Immunity; slice SB-A): the spell's damage
    // lands nothing on it, said in words (`effects/spellbreaker-features.mjs#spellStoppedAt`).
    if (button.dataset.rider === undefined && flags.kind === "spell" && actor.type === "character") {
      const { spellStoppedAt } = await import("../effects/spellbreaker-features.mjs");
      if (await spellStoppedAt(actor, flags)) return;
    }
    // **NOTHING ON A PASSED TEST, WHERE THE FAILURE DEALS IT** (07's Rimebind: *On a failure
    // it takes 2 Frost damage*; 02's Shadow Word: Death; the B8a pass): a creature whose
    // Resist on THIS card passed takes none of it, said in words - a press on a copy of the
    // card rendered before the record lands nothing (`rules/resisted.mjs#sparedFor`).
    if (button.dataset.rider === undefined && sparedFor(flags, target)) {
      ui.notifications?.info(game.i18n.format("AZEROTH.Card.PassedNone", { name: target.name ?? actor.name }));
      return;
    }
    // The kind of damage travels with it now (D-691): 14's Regeneration asks
    // whether it has taken Fire since the end of its last turn.
    // The card this Apply came from, so a Parry or a Block marked against THIS
    // attack is the one spent and a mark for another blow stands (D-720).
    // `by` is who struck it: `applyDamage` runs Killing Blow, the Zeal and the
    // damaged mark itself now, once, for every door (D-768).
    // A blow that is no ATTACK (04's Holy Shield answering a Block, D-772) says
    // so on its card, as a retaliation and a tick are no attack (S1).
    // And whether the blow was 06 §7's Riposte (04's Killing Spree, D-773).
    // **AND WHAT KIND, AND WHAT A WARD TOOK OFF IT** (D-774): a spell's card
    // records no `damageType` of its own and its row carries the school, which
    // 14's Regeneration, Vampiric Touch and a priest's Ward (Atonement,
    // Absorption) read at the damage door.
    let row = effective.row ?? null;
    // **A ROW TURNED INTO A MISS APPLIES NOTHING** (the B1 review): the Apply reads the
    // row's own `withdrawn`, not only the defender's mark - a second Parry on another
    // card writes over the mark this one left, and the full blow came back. The mark
    // this card left, where it still stands and this client may clear it, is spent here
    // as the Apply would have spent it, so it never waits on the next blow.
    if (row?.withdrawn === true) {
      await spendWithdrawnMark(message, Number(index));
      return;
    }
    // What the Ward took and the second amounts are the half's own where it landed.
    // **07's QUICK WARD ON THE SPELL IT ANSWERS** (*the Ward applies to that spell*; slice SB-C): where a Spellbreaker
    // laid one on this creature against THIS card, the row lands resolved again with the Ward added
    // (`effects/spellbreaker-spells.mjs#quickWardOnApply`), its Ward's credit and its amount the new row's.
    const warded = flags.kind === "spell" && button.dataset.rider === undefined
      && actor.effects?.some?.(e => e.flags?.["azeroth-rpg"]?.sbSpellWard?.messageId === message.id)
      ? await (await import("../effects/spellbreaker-spells.mjs")).quickWardOnApply(actor, message, passedRow ?? row) : null;
    // The warded number lands; a whole row is replaced so its Ward's credit and its amounts are the new row's (a
    // halved row keeps its own credit, the one limit: `passedRow` is the census's anchor and stays as read).
    if (warded) {
      damage = Math.max(0, Math.trunc(Number(warded.damage)) || 0);
      if (!passedRow) row = warded;
    }
    // **07's SOULSHIELD, AEGIS AND THEIR KIN ON THE BLOW THEY ANSWER** (*the Ward applies to that damage*; O-974): this
    // row was worked out before the Ward stood, so it is resolved again with what the laid effect says it added.
    const answered = button.dataset.rider === undefined ? answeredRow(warded ?? passedRow ?? row, actor.effects, message.id) : null;
    if (answered) {
      damage = Math.max(0, Math.trunc(Number(answered.row.damage)) || 0);
      if (!passedRow) row = answered.row;
      ui.notifications?.info(game.i18n.format("AZEROTH.AnswerWard.Applied", { spells: answered.names.join(", "), n: answered.prevented, name: target.name ?? actor.name }));
    }
    const dealt = passedRow ?? row;
    if (passedRow) ui.notifications?.info(game.i18n.format("AZEROTH.Card.PassedHalf", { name: target.name ?? actor.name, n: damage }));
    // **AN EXPLOSIVE'S BLAST MEETS THE BODY'S ARMOR POINTS** (06 §4: *Damage = Damage Rating + SL - Armor
    // Points, for physical damage*; D-2553, O-680), and 08 §13's Arcane Bomb (*and it ignores Armor Points*)
    // does not. The card's `blast` record says which; a card written before it lands as it always did.
    // MY READING (D-2553): a blast strikes the Body, as 06 §2 makes every blow that names no location.
    const blastArmor = button.dataset.rider === undefined ? blastArmorTaken(flags.blast, actor.system?.ap?.body, damage) : 0;
    if (blastArmor > 0) {
      damage = Math.max(0, damage - blastArmor);
      ui.notifications?.info(game.i18n.format("AZEROTH.Explosives.ArmorTook", { name: target.name ?? actor.name, ap: blastArmor, n: damage }));
    }
    const damageOutcome = {};
    await actor.applyDamage(damage, {
      transfer, outcome: damageOutcome,
      struck: true, attack: flags.notAttack !== true, location: flags.location ?? "body", type: flags.damageType ?? row?.type ?? null,
      messageId: message.id, by: ChatMessage.getSpeakerActor(message.speaker), riposte: flags.riposte === true,
      wardTook: Math.max(0, Math.trunc(Number(dealt?.wardTook)) || 0),
      // A spell's card (D-775): 04's Shadowburn and Ruin read whether a SPELL dealt it.
      spell: flags.kind === "spell",
      // **THE BLOW'S SECOND AMOUNTS, EACH OF ITS OWN TYPE** (D-777): already in the
      // row's damage; the door records each type dealt and each Ward's credit.
      parts: Array.isArray(dealt?.parts) ? dealt.parts : null,
      // **04's LIFE DRAIN** (*You recover Health equal to the damage it takes*; the Legacy
      // branches' door 25): the drainer the card names, healed by the damage door off what
      // this blow took, held there to this row's number.
      drain: flags.healsDealt?.by ? { by: flags.healsDealt.by, name: flags.healsDealt.name ?? "", messageId: message.id, index: Number(index) } : null,
      // **08 §18's LIFESTEALING** (*You regain Health equal to the damage it takes*; D-2169): the bearer
      // and this row's own Shadow amount after Ward, paid by the damage door off what the blow TOOK.
      lifesteal: flags.lifesteal?.by ? { by: flags.lifesteal.by, name: flags.lifesteal.name ?? "", messageId: message.id, index: Number(index), amount: Number(flags.lifesteal.amounts?.[Number(index)]) || 0 } : null,
      // **WHETHER THE CARD IS A BREATH'S** (08 §20's Foror's Lesson, D-912): its own record,
      // judged at the damage door by `rules/signatures.mjs#breathSource`.
      breath: { title: flags.title ?? null, featureKey: flags.featureKey ?? null, spellName: flags.spellName ?? null },
      // **THE RESOLVER'S INPUTS** (`rules/damage-record.mjs`): 04's Icebound Fortitude halves the
      // blow before Armor Points and Ward, so the door resolves it again with them (run F4a).
      mitigation: dealt?.mitigationSource ?? null
    });
    if (flags.schoolSpell === "sand-needle") await import("../effects/school-expansion.mjs").then(m=>m.afterNeedle(actor,message));
    // Resolve only after Apply has accepted the hit, including a zero-damage
    // hit. A withdrawn Parry returned above; the GM checks it again on receipt.
    // Contact detonation belongs to the successful hit, before retaliatory
    // damage could remove the bomb that landed it.
    // **WHAT LANDS AGAIN** (02's Recurrence, 04's Echoing Sands; stage 2b): what this row took,
    // recorded on the caster for its next turn start. Guarded.
    if (flags.chronoAgain && damageOutcome.amount > 0) {
      try {
        // The row's whole and its half (D-911): a Test made again decides between them.
        await afterSpellApply({ message, target: actor, amount: damageOutcome.amount, kind: "damage",
          full: row?.damage ?? damage, passed: effective.passedRow?.damage ?? null,
          // The row's resolver records (O-362; run close-F2): what lands again is halved by
          // Icebound Fortitude before the Armor Points and Ward that met it.
          records: { landed: dealt?.mitigationSource ?? null, full: row?.mitigationSource ?? null, passed: effective.passedRow?.mitigationSource ?? null } });
      } catch (err) {
        console.warn("azeroth-rpg | a spell landing again", err);
      }
    }
    // **THE ARC, WHEN THE HIT LANDS** (08 §20's Thunderfury and Magma Shot; D-913, the lead's
    // adopted recommendation): the card's recorded arcs, from the creature this Apply
    // struck, once a row - the press claimed on the card before anything lands - and never
    // where the hit was withdrawn (that Apply returned above). Guarded: the damage stands.
    if (Array.isArray(flags.arcs) && flags.arcs.length && flags.kind === "attack") {
      try {
        const { claimCardPress } = await import("../effects/card-presses.mjs");
        const claimed = await claimCardPress(message, { kind: "once", press: `arc-${Number(index)}` });
        if (claimed.ok) {
          const { landArcs } = await import("../effects/legendary-doors.mjs");
          const striker = ChatMessage.getSpeakerActor(message.speaker);
          const said = striker ? await landArcs({ actor: striker, rows: flags.arcs, struck: target }) : [];
          if (said.length) await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: striker }), content: said.map(l => `<p class="azeroth-drain">${foundry.utils.escapeHTML(l)}</p>`).join(""), flags: { "azeroth-rpg": { kind: "arc", messageId: message.id } } });
        }
      } catch (err) {
        globalThis.console?.warn("azeroth-rpg | an arc did not land", err);
      }
    }
    // **08 §20's BREATH OF THE NECROPOLIS** (*The first time each round a Frost spell of
    // yours deals damage, one creature it damaged makes a Body Resilience Test against your
    // Signature DC*; D-912): a spell's card whose Apply dealt damage, judged by the caster's
    // own rows (`workflows.signatureSpellDamageTest`). Guarded: the damage stands.
    if (flags.kind === "spell" && damageOutcome.dealtDamage === true) {
      try {
        await globalThis.game?.system?.azeroth?.workflows?.signatureSpellDamageTest?.({
          caster: ChatMessage.getSpeakerActor(message.speaker), victim: actor, target, school: flags.tickSpell?.school ?? null, messageId: message.id
        });
      } catch (err) {
        globalThis.console?.warn("azeroth-rpg | Breath of the Necropolis", err);
      }
    }
    // **THE DEATH KNIGHT'S TALENTS AT THE APPLY** (04's Mark of Blood, Vengeful Blood, Crimson
    // Coil, Chill of the Grave and Dancing Runeweapon; run F4a): what the blow just landed raises,
    // through the knight's one door (`effects/death-knight-talents.mjs`). Guarded: the blow stands.
    try {
      const dk = await import("../effects/death-knight-talents.mjs");
      await dk.dkAfterAttackApply({ message, index: Number(index), target: actor, amount: damageOutcome.amount });
      await dk.dkAfterSpellApply({ message, target: actor, amount: damageOutcome.amount, index: Number(index) });
      await dk.dancingAfterApply({ message, amount: damageOutcome.amount, index: Number(index) });
      // 07 §17's Pestilence: the carrier's diseases on each enemy the Apply damaged (run F4b).
      const dkSpells = await import("../effects/death-knight-spells.mjs");
      await dkSpells.dkSpellAfterApply({ message, target: actor, amount: damageOutcome.amount });
    } catch (err) {
      globalThis.console?.warn("azeroth-rpg | a Death Knight talent at the Apply", err);
    }
    // 07 §17's Sever the Soul: a creature this Apply dropped to 0 is severed (run 4c-S). Guarded.
    try {
      const necroSpells = await import("../effects/necromancer-spells.mjs");
      await necroSpells.necroSpellAfterApply({ message, target: actor, amount: damageOutcome.amount });
    } catch (err) {
      globalThis.console?.warn("azeroth-rpg | a Necromancer spell at the Apply", err);
    }
    // 07 §17's Sovereign spells at the Apply (D-1240): a hit's Bleeding, the prey's Tribute, Aortic
    // Unraveling's kill and Embrace of the Vampyr's feeding. Guarded.
    if (sovereignCardFlags(message.flags?.["azeroth-rpg"])) try {
      const sovSpells = await import("../effects/sovereign-spells.mjs");
      await sovSpells.sovereignSpellAfterApply({ message, target: actor, amount: damageOutcome.amount, index: Number(index) });
    } catch (err) {
      globalThis.console?.warn("azeroth-rpg | a Sovereign spell at the Apply", err);
    }
    await requestWalkingBombHit(message, Number(index));
    await requestLightningShieldHit(message, Number(index));
    await requestFireShieldHit(message, Number(index));
    await requestTaintedBloodHit(message, Number(index));
    await requestMightyBlowApply(message, Number(index));
    await requestViciousRendApply(message, Number(index));
    await requestRendingClawsApply(message, Number(index));
    await requestFleshRotApply(message, Number(index));
    return { ok: true, damageOutcome };
  }
  const damage = Number(button.dataset.damage) || 0;
  const attacker = ChatMessage.getSpeakerActor(message.speaker);
  const controlled = canvas.tokens?.controlled ?? [];
  // **A BLOW NEVER FALLS BACK ONTO WHOEVER STRUCK IT** (the lead's item 24).
  // With nothing targeted the fallback reaches the SELECTED tokens, and the
  // token a shaman has selected is their own - so rolling a Searing Totem's
  // attack from its sheet and pressing Apply took the damage off the shaman.
  // The totem is a bound creature, so its owner is excluded with it (D-643):
  // a thing bound to a character does not turn on that character.
  //
  // A card that really does hurt its own speaker carries `data-self` and was
  // answered above (08 §20's thorns, D-692). Anything else can still be
  // applied to the attacker by TARGETING them, which takes the indexed path.
  const skip = excluded(attacker);
  const targets = controlled.filter(t => t.actor && !skip.has(worldActorOf(t.actor)?.id ?? t.actor.id));
  if (!targets.length) {
    ui.notifications?.warn(game.i18n.localize(controlled.length ? "AZEROTH.Card.NoTargetsButSelf" : "AZEROTH.Card.NoTargets"));
    return;
  }
  for (const token of targets) {
    // **NOTHING ON A PASSED TEST, ON THE ONE BUTTON** (the B8a pass): a selected creature
    // whose Resist on this card passed, where the failure is what deals the damage.
    if (button.dataset.rider === undefined && token.actor && sparedFor(flags, { tokenId: token.id, actorId: token.actor.id })) {
      ui.notifications?.info(game.i18n.format("AZEROTH.Card.PassedNone", { name: token.name ?? token.actor.name }));
      continue;
    }
    // **HALF ON A PASSED TEST, ON THE CARD'S ONE BUTTON** (the B6 fix): a selected creature
    // whose Resist on this card passed - recorded under its token - takes the half.
    // 02's Evasion: nothing on a passed Reflex Test. 04's Nine Lives (wave 2b): nothing on its success, the half on its failure.
    if (button.dataset.rider === undefined && token.actor && evasionFor(token.actor, flags, { tokenId: token.id, actorId: token.actor.id })) {
      ui.notifications?.info(game.i18n.format("AZEROTH.Rogue.Evasion.None", { name: token.name ?? token.actor.name }));
      continue;
    }
    const nineHere = button.dataset.rider === undefined && token.actor ? nineLivesFor(token.actor, flags, { tokenId: token.id, actorId: token.actor.id }) : null;
    if (nineHere === "none") {
      ui.notifications?.info(game.i18n.format("AZEROTH.WhTalent.NineLives.None", { name: token.name ?? token.actor.name }));
      continue;
    }
    const halved = nineHere === "half" || (button.dataset.rider === undefined && token.actor && halvesFor(flags, { tokenId: token.id, actorId: token.actor.id }));
    const amount = halved ? (Number.isFinite(Number(flags.damagePassed)) && flags.damagePassed !== null ? Math.max(0, Math.trunc(Number(flags.damagePassed))) : passedHalf(damage)) : damage;
    if (halved) ui.notifications?.info(game.i18n.format("AZEROTH.Card.PassedHalf", { name: token.name ?? token.actor.name, n: amount }));
    await token.actor?.applyDamage(amount, { struck: true, location: flags.location ?? "body", type: flags.damageType ?? null, messageId: message.id, by: attacker, riposte: flags.riposte === true, spell: flags.kind === "spell",
      breath: { title: flags.title ?? null, featureKey: flags.featureKey ?? null, spellName: flags.spellName ?? null } });
  }
}

/** Internal GM query path: the durable claim must already be held. */
export async function applyRecordedExplosiveDamage(message,index){
  return applyDamageToTargets({dataset:{targetIndex:String(index)}},message,false,EXPLOSIVE_DAMAGE_CAPABILITY);
}
export async function applyRecordedAttackDamage(message, index, transfer = null) {
  const flags = message?.flags?.["azeroth-rpg"];
  if (!game.user?.isGM || game.users?.activeGM?.id !== game.user.id
    || fromUuidSync(message?.uuid) !== message || !Number.isInteger(index) || index < 0
    || flags?.attackResolution?.targets?.[index]?.stage !== "applying") return { ok: false };
  return applyDamageToTargets({ dataset: { targetIndex: String(index) } }, message, true, transfer);
}

/** Conflagrate's GM claim covers the same damage and on-hit path. */
export async function applyRecordedConflagrateDamage(message) {
  const { conflagrateDamageClaimValid } = await import("../effects/conflagrate.mjs");
  if (!conflagrateDamageClaimValid(message)) return {ok:false};
  return applyDamageToTargets({dataset:{targetIndex:"0"}},message,true);
}

/**
 * Apply a feature's healing (D-612): to the card's targets where it named
 * them, else to the controlled tokens, else - a self-heal like Second Wind -
 * to the speaker. Through `applyHealing`, so the number floats off the token.
 *
 * **WHETHER THIS WAS A SPELL IS THE CARD'S OWN FLAG** (2026-09-10). 08 §20's
 * Vestments of Transcendence add 2 Health *with every **spell** that restores
 * any*, and `applyHealing` used to add it to anything with a giver - a healing
 * draught, a Signature's Use, and Lay on Hands, which 02 owns as a class
 * feature and is not a spell at any tier (CLAUDE.md §20). `kind` is written by
 * `castSpell` and by nothing else, so it is the honest reading.
 */
async function applyHealingToTargets(button, message) {
  if(message.flags?.['azeroth-rpg']?.chosenHealingBonuses?.length){
    const {requestSignatureHealing}=await import('../effects/signature-healing-apply.mjs');
    const index=button.dataset.self!==undefined?-1:Number(button.dataset.targetIndex);
    const result=await requestSignatureHealing(message,index);
    if(!result.ok)ui.notifications?.warn(game.i18n.localize('AZEROTH.Signature.UseUnavailable'));
    return result;
  }
  // **02's HEALING STREAM HEALS AT THE ROUND'S START, AND ONLY THERE** (D-2539): the block's own
  // ability is passive now, so only a totem bound before the change still posts a Use card. Its
  // Apply refuses in words and heals nobody, or the round would heal twice.
  if (message.flags?.["azeroth-rpg"]?.kind === "ability") {
    const speaker = ChatMessage.getSpeakerActor(message.speaker);
    const { isHealingStreamUse } = await import("../rules/restorative-totems.mjs");
    const { bondOf } = await import("../documents/bound.mjs");
    if (speaker && isHealingStreamUse(message.flags["azeroth-rpg"], bondOf(speaker))) {
      ui.notifications?.warn(game.i18n.localize("AZEROTH.HealingStream.NoUse"));
      return;
    }
  }
  const amount = Number(button.dataset.heal) || 0;
  if (amount <= 0) return;
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  // A heal an attack's HIT gives somebody else (08 §20's Lawbringer Armor), refused once
  // every row of the card was turned into a miss (door 13): the blow landed on nobody.
  if (flags.kind === "attack" && everyRowWithdrawn(flags.damageByTarget ?? [])) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Miss.AttackWithdrawn"));
    return;
  }
  const spell = flags.kind === "spell";
  // A class feature's heal (D-771): what 04's Gift of Nature reaches beside a
  // spell's - *your healing spells and features* - and the Vestments do not.
  const feature = flags.kind === "feature";
  // Dreamstate already healed its Druid during Use; this card reaches the other resters.
  const canHeal = actor => {
    if (!flags.dreamstateHealed || actor?.uuid !== flags.dreamstateHealed) return true;
    ui.notifications?.info(game.i18n.localize("AZEROTH.Dreamstate.AlreadyHealed"));
    return false;
  };
  // A drain heals the caster and nobody else (D-625). **AND WHAT WOULD LAND ABOVE
  // THE MAXIMUM IS KEPT** where the entry says so (07's Grave Coil and
  // Exsanguinate: *any of it above your Health maximum is kept as temporary
  // Health*; D-777), the card's own flag.
  if (button.dataset.self !== undefined) {
    const self = ChatMessage.getSpeakerActor(message.speaker);
    if (!self) {
      ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.ActorGone"));
      return;
    }
    if (!canHeal(self)) return;
    return self.applyHealing(amount, { overflow: flags.healOverflow === true, overflowSource: flags.spellName ?? "" });
  }
  // The healer is the speaker: a rung reduces what another creature's healing does (10 §4).
  const from = ChatMessage.getSpeakerActor(message.speaker);
  // **WHICH FEATURE HEALS** (D-777): 04's Light's Grace reads *Casting Mend*.
  const featureName = feature ? (from?.items?.get?.(flags.itemId)?.name ?? null) : null;
  // **WHAT THE CARD CARRIES TO THE ONE HEALING DOOR** (D-779): the schools 04's Divine
  // Aegis was named for at the cast, and 04's Miracle's heal nothing reduces.
  const riders = { aegis: flags.aegis ?? null, unreduced: flags.miracle === true };
  // The spell's own school (D-946), for the undead healing judgement: a Death Knight is
  // healed by another creature's Death spell alone.
  if (spell) riders.school = flags.castSchool ?? null;
  const index = button.dataset.targetIndex;
  if (index !== undefined && flags.targets?.[Number(index)]) {
    const actor = targetActorOf(flags.targets[Number(index)]);
    if (!actor) {
      ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.TargetGone"));
      return;
    }
    if (!canHeal(actor)) return;
    const healOutcome = {};
    const healed = await actor.applyHealing(amount, { from, givenBy: from ? null : "other", spell, feature, featureName, ...riders, outcome: healOutcome, messageId: message.id });
    // 04's Tranquillity: *Frightened and Charmed end on it* (`effects/druid-rework.mjs#endConditionsOnHealed`).
    if (flags.endsConditions?.length) await (await import("../effects/druid-rework.mjs")).endConditionsOnHealed(message, actor, Number(index));
    // 02's Recurrence: *The damage and healing of the next spell ... land again* (stage 2b).
    if (flags.chronoAgain && healOutcome.restored > 0) {
      try {
        await afterSpellApply({ message, target: actor, amount: healOutcome.restored, kind: "heal" });
      } catch (err) {
        console.warn("azeroth-rpg | a heal landing again", err);
      }
    }
    return healed;
  }
  const controlled = canvas.tokens?.controlled ?? [];
  if (controlled.length) {
    for (const token of controlled) if (canHeal(token.actor)) await token.actor?.applyHealing(amount, { from, givenBy: from ? null : "other", spell, feature, featureName, ...riders, messageId: message.id });
    return;
  }
  const speaker = ChatMessage.getSpeakerActor(message.speaker);
  if (!speaker) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.NoTargets"));
    return;
  }
  // **A SELF-HEAL'S HEALER IS THE SPEAKER** (D-771, found on the way): this
  // passed no giver, so what the healer adds - Gift of Nature, and the
  // Vestments' *a Priest healing themselves is still the giver* - never reached
  // a heal that fell back to the one who gave it.
  if (!canHeal(speaker)) return;
  return speaker.applyHealing(amount, { from: speaker, spell, feature, featureName, ...riders, messageId: message.id });
}

/** The presses a card has taken on this client, so a double click is one (D-774). */
const TALENT_PRESSES_IN_FLIGHT = new Set();

/**
 * **WHAT A TALENT OFFERS ON A SPELL'S CARD AFTER THE DIE** (D-774):
 *
 * - **Overload** (04: *When a Casting Test you make for a spell that deals damage
 *   meets or exceeds SL 3, that spell fires a second time at half damage, rounded
 *   down, against the same target*): a card of its own with an Apply at each of
 *   the same targets, the half mitigated through each one's Ward as the first
 *   firing was;
 * - **Ancestral Knowledge** (*A Casting Test of yours that fails costs no Mana*):
 *   the Mana the failed Test paid, back into the pool it came from.
 *
 * Each strikes a use of the counter its talent grants, judged again at the press
 * (a use left), and each card takes ONE press of each - an in-flight set on this
 * client (the architect's review of D-773's shape) and **the press recorded on the
 * card BEFORE the use is struck** (the architect's review of D-774): a card may be
 * written by its author and a GM alone, so an owner of the caster who did not post
 * the card had the use struck and was then refused the write. The record goes
 * through `effects/card-presses.mjs`, on the GM's client where this one may not
 * write the card, and with no GM online it is refused in words with nothing spent.
 * The caster's own client presses.
 */
async function talentPressFromCard(button, message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const press = button.dataset.press;
  const row = press === "overload" ? flags.overload : press === "refund" ? flags.refund : null;
  const caster = casterOf(message) ?? ChatMessage.getSpeakerActor(message.speaker);
  if (!row || !caster) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.ActorGone"));
    return null;
  }
  if (!caster.isOwner) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.NotYours"));
    return null;
  }
  const key = `${message.id}:${press}`;
  if (TALENT_PRESSES_IN_FLIGHT.has(key)) return null;
  TALENT_PRESSES_IN_FLIGHT.add(key);
  try {
    // Every refusal first, and THE CARD'S OWN BEFORE THE CASTER'S: a card already
    // pressed is refused as one whatever the uses say. Read through the claim's own
    // judgement and written nothing; the claim below judges it again where it writes
    // (B8b: with the one use the first press struck, a second press said *no use
    // left*, and the rest that brought the use back brought the same card back).
    const pressedAlready = pressClaim(flags, { kind: "once", press });
    if (!pressedAlready.ok) {
      ui.notifications?.warn(game.i18n.format(pressedAlready.reason ?? "AZEROTH.TalentLine.Pressed", { name: row.name }));
      return null;
    }
    // Then a use left, read without striking it.
    const w = game.system.azeroth.workflows;
    if (w.talentUsesLeft(caster, row.identifier) < 1) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.TalentLine.NoUsesLeft", { name: row.name }));
      return null;
    }
    // Then the press, recorded on the card - the one write here that is not the caster's.
    const claimed = await claimCardPress(message, { kind: "once", press });
    if (!claimed.ok) {
      ui.notifications?.warn(game.i18n.format(claimed.reason ?? "AZEROTH.TalentLine.Pressed", { name: row.name }));
      return null;
    }
    // And only then the use. A use spent elsewhere in between leaves the press
    // recorded and nothing bought, said in words.
    if (!(await w.strikeTalentUse(caster, row.identifier))) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.TalentLine.NoUsesLeft", { name: row.name }));
      return null;
    }
    if (press === "refund") {
      const pool = (caster.poolSnapshot?.() ?? []).find(p => p.name === "mana" && (!row.itemId || p.itemId === row.itemId))
        ?? (caster.poolSnapshot?.() ?? []).find(p => p.name === "mana") ?? null;
      const value = pool ? Math.min(pool.max, pool.value + (Math.trunc(Number(row.mana)) || 0)) : null;
      if (pool && value > pool.value) await caster.updatePool({ itemId: pool.itemId, kind: pool.kind, value });
      ui.notifications?.info(game.i18n.format("AZEROTH.AncestralKnowledge.Done", { name: caster.name, n: pool ? value - pool.value : 0 }));
      return true;
    }
    // Overload: the second firing, on a card of its own.
    const targets = flags.targets ?? [];
    const byTarget = row.byTarget ?? [];
    const overloadTitle = game.i18n.format("AZEROTH.Overload.Title", { spell: flags.spellName ?? "" });
    const content = await foundry.applications.handlebars.renderTemplate("systems/azeroth-rpg/templates/chat/feature-card.hbs", {
      config: AZEROTH, title: overloadTitle, subtitle: row.name,
      damage: { final: byTarget[0]?.damage ?? row.rating, explanation: game.i18n.format("AZEROTH.Overload.Explanation", { n: row.rating }) },
      targets: targets.map((t, index) => ({ ...t, index })),
      // Who the second firing went at, in words, every reader's (D-2238).
      targetsLine: cardTargetsLine(caster, targets, overloadTitle),
      speakerName: caster.name
    });
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: caster }),
      content,
      flags: { "azeroth-rpg": { kind: "overload", targets, damageByTarget: byTarget, damageType: row.school ?? null } }
    });
  } finally {
    TALENT_PRESSES_IN_FLIGHT.delete(key);
  }
}

/**
 * **ANCESTRAL GUIDANCE** (04: *When your Earthliving triggers, one friendly target
 * within 10 feet restores the same amount. At rank 2 a second friendly target
 * within 10 feet does as well*; D-774): the shaman's attack card offers the heal
 * on a friend - the one the user targets, else the one selected - judged at the
 * press: friendly, not the shaman (Earthliving already healed them; MY READING,
 * for the lead), within the reach of the shaman measured where both stand, and
 * the card's presses under the rank's count (a card that heals counts its
 * presses, the architect's review of D-773), **never the same friend twice** (04:
 * *a second friendly target*; the architect's review of D-774) - the creatures
 * healed recorded on the card with the count, BEFORE the heal, through
 * `effects/card-presses.mjs`. The shaman's own client presses, as Overload's
 * does; a friend another player owns is healed on the active GM's client
 * (`effects/gifts.mjs#healAlly`, never `game.socket`), and with no GM online the
 * press is refused in words before anything is written.
 */
async function guidanceHealFromCard(button, message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const g = flags.guidance ?? null;
  const shaman = ChatMessage.getSpeakerActor(message.speaker);
  if (!g || !shaman) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.ActorGone"));
    return null;
  }
  if (!shaman.isOwner) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.NotYours"));
    return null;
  }
  const key = `${message.id}:guidance`;
  if (TALENT_PRESSES_IN_FLIGHT.has(key)) return null;
  // The count as the card stands, said before anything is chosen; judged again
  // where the press is recorded.
  const refused = cardHealRefusal({ made: Number(message.getFlag("azeroth-rpg", "guidanceMade")) || 0, allowed: g.count });
  if (refused) {
    ui.notifications?.warn(game.i18n.format(refused, { name: g.name, n: g.count }));
    return null;
  }
  if (refuseFalseHold(shaman, g.name)) return null;
  const token = [...(game.user?.targets ?? [])][0] ?? (canvas.tokens?.controlled ?? [])[0] ?? null;
  const friend = token?.actor ?? null;
  if (!friend || friend.uuid === shaman.uuid || worldActorOf(friend)?.uuid === worldActorOf(shaman)?.uuid) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Guidance.NoFriend", { name: g.name }));
    return null;
  }
  if (token.document?.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Laid.NotFriendly", { name: g.name, target: friend.name }));
    return null;
  }
  const apart = feetBetweenTokens(shaman.getActiveTokens?.(true)?.[0] ?? null, token);
  if (apart !== null && apart > g.feet) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Guidance.TooFar", { name: friend.name, feet: g.feet }));
    return null;
  }
  // A friend this client may not heal needs a GM to heal it: asked before the
  // press is recorded.
  if (gmAbsentFor({ owned: [friend.isOwner === true], isGM: game.user?.isGM === true, gmActive: Boolean(game.users?.activeGM) })) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Gift.NoGM"));
    return null;
  }
  TALENT_PRESSES_IN_FLIGHT.add(key);
  try {
    // The press and the friend, recorded on the card before the heal: a second
    // press at the same friend is refused in words.
    const claimed = await claimCardPress(message, { kind: "heal", uuid: friend.uuid, allowed: g.count });
    if (!claimed.ok) {
      ui.notifications?.warn(game.i18n.format(claimed.reason ?? "AZEROTH.Card.HealsSpent", { name: g.name, n: g.count, target: friend.name }));
      return null;
    }
    return await healAlly({ giver: shaman, recipient: friend, amount: Math.trunc(Number(g.heal)) || 0 });
  } finally {
    TALENT_PRESSES_IN_FLIGHT.delete(key);
  }
}

/** Suffer: the victim's owner or the GM puts the injury on the character. */
async function sufferInjuryFromCard(message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const actor = ChatMessage.getSpeakerActor(message.speaker);
  if (!actor) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.ActorGone"));
    return;
  }
  if (!actor.isOwner) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.NotYours"));
    return;
  }
  return game.system.azeroth.workflows.sufferInjury({
    actor, messageId: message.id, location: flags.location ?? "body", band: flags.band ?? null, result: flags.result ?? null
  });
}

/**
 * **WHO A CONDITION BUTTON ON A CARD ROW LANDS ON** (the lead on O-868: *"conditions are applied via attack. if the
 * attack moves so does the condition be applied."*): the Soulwarden a Take the Blow moved that row's blow to
 * (`rules/soulwarden-talents.mjs#blowMovedTo`), else the row's own creature as `actorsFor` reads it.
 */
async function movedActorsFor(button, message) {
  const moved = blowMovedTo(message.flags?.["azeroth-rpg"] ?? null, button?.dataset?.targetIndex);
  if (!moved) return actorsFor(button, message);
  const holder = await fromUuid(moved.uuid);
  if (holder?.documentName !== "Actor") {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.TargetGone"));
    return [];
  }
  return [holder];
}

/**
 * The actors a card's button reaches (D-626): the row's named target, else
 * every controlled token's actor. Warns where there is nobody.
 */
async function actorsFor(button, message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const index = button.dataset.targetIndex;
  if (index !== undefined && flags.targets?.[Number(index)]) {
    const actor = targetActorOf(flags.targets[Number(index)]);
    if (!actor) ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.TargetGone"));
    return actor ? [actor] : [];
  }
  const controlled = (canvas.tokens?.controlled ?? []).map(t => t.actor).filter(Boolean);
  if (!controlled.length) ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.NoTargets"));
  return controlled;
}

/**
 * The bound creature's attack (D-643), through the NPC attack door with its
 * bond's damage bonus on the Rating.
 *
 * **THE BUTTON NAMES WHICH CREATURE** (the lead's item 24). The card carries a
 * button per creature the feature acts on and each one says which - a shaman
 * standing four totems (D-710) had four rows and one button, and that button
 * swung `boundOf(owner, kind)[0]` whichever row was read. A card written
 * before the flag carries no `data-bound-uuid` and falls back to exactly what
 * it did before.
 */
async function boundAttackFromCard(button, message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const owner = ChatMessage.getSpeakerActor(message.speaker);
  const kind = flags.bound?.kind ?? null;
  const uuid = button?.dataset?.boundUuid ?? null;
  const named = uuid ? worldActorOf(fromUuidSync(uuid)) : null;
  const creature = named ?? (owner ? boundOf(owner, kind)[0] ?? null : null);
  if (!creature) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Bound.NoCreature", { name: owner?.name ?? "", kind: game.i18n.localize(AZEROTH.boundKinds[kind] ?? kind ?? "") }));
    return null;
  }
  // The feature card that commanded it (the Legacy branches' door 2), for the record.
  const fromFeature = typeof flags.featureKey === "string" && flags.featureKey ? { messageId: message.id, key: flags.featureKey } : null;
  return npcAttackWithDialog(creature, 0, null, { title: game.i18n.format("AZEROTH.Bound.Attack", { name: creature.name }), fromFeature });
}

/**
 * Sunder (05 SS11): an effect on the target taking the card's amount off
 * every location's Armor Points until the target's next Short Rest, which
 * `AzerothActor#clearSundered` honours. Each Sunder is its own effect.
 */
async function applySunderedFromCard(button, message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  // Sundering breaks armor ON THE CRITICAL INJURY (08 §5): refused with it, where a
  // Parry or Afterimage turned the first target's hit into a miss (door 13).
  if (flags.targets?.[0] && refuseWithdrawn(message, 0, "AZEROTH.Miss.PressWithdrawn")) return;
  // The maneuver's card carries the amount in its flags; Sundering's button
  // carries its own, because a blow may fire it on a card that is not one
  // (08 §5, D-691).
  const amount = Math.max(1, Number(button?.dataset?.sunder) || Number(flags.sunder) || 1);
  const speaker = ChatMessage.getSpeakerActor(message.speaker);
  for (const actor of await movedActorsFor(button, message)) {
    // 08 §5's Tempered: *Its Armor Points cannot be reduced, and Sundering does not break it.*
    if (temperedHolds(actor)) continue;
    await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: game.i18n.localize("AZEROTH.Effect.Sundered"),
      img: "icons/svg/hazard.svg",
      origin: speaker?.uuid ?? null,
      system: { changes: sunderedChanges(amount) },
      flags: { "azeroth-rpg": { sundered: true } }
    }]);
    ui.notifications?.info(game.i18n.format("AZEROTH.Card.SunderedApplied", { name: actor.name, amount }));
  }
}

/**
 * Place what the ability called up (D-691, decision 2): the count and the
 * block off the card's own flags, around the summoner, on its side. The
 * points were spent when the action was used.
 */
async function placeSummonFromCard(message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const summon = flags.summon ?? null;
  const summoner = ChatMessage.getSpeakerActor(message.speaker);
  if (!summon?.entry || !summoner) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.ActorGone"));
    return;
  }
  // **NOT BEFORE THEY ARRIVE** (D-811; 14's Calls the Watch: *Two more Town Guards arrive at
  // the start of the third round after it*): refused in words, nothing claimed, so the same
  // card places them when the round comes.
  const waits = summonWaits(summon, summoner.activeFight?.() ?? null);
  if (waits !== null) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Summon.NotYet", { name: summon.entry, round: waits }));
    return;
  }
  // **ONE PLACEMENT A CARD** (D-809, the audit's F3): claimed on the card before anything
  // is placed, on the GM's client where this one may not write it.
  const claimed = await claimCardPress(message, { kind: "once", press: "summon" });
  if (!claimed.ok) {
    ui.notifications?.warn(game.i18n.localize(claimed.reason === "AZEROTH.TalentLine.Pressed" ? "AZEROTH.Summon.AlreadyPlaced" : (claimed.reason ?? "AZEROTH.Card.PressNoGM")));
    return;
  }
  // On the scene the card was spoken on (the B2 review): the GM's viewed scene may be another.
  const done = await placeSummon({ summoner, entry: summon.entry, count: summon.count ?? 1, side: summon.side ?? "summoner", sceneId: message.speaker?.scene ?? null, from: summon.from ?? null });
  if (!done) return;
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: summoner }),
    content: `<p class="azeroth-drain">${game.i18n.format(
      summon.from === "now" || summon.from === "thirdRound" ? "AZEROTH.Summon.ArrivedNow" : "AZEROTH.Summon.Arrived",
      { count: done.count, name: done.name, summoner: summoner.name }
    )}</p>`,
    flags: { "azeroth-rpg": { kind: "summon", entry: done.name, count: done.count,
      // **WHAT ROSE, AND FOR WHICH ABILITY** (the Legacy branches' door 2): the tokens
      // placed and the key of the ability that called them, off its own card.
      featureKey: typeof flags.featureKey === "string" && flags.featureKey ? flags.featureKey : null,
      source: flags.source ?? null,
      risen: Array.isArray(done.tokenIds) && done.tokenIds.length ? [{ sceneId: done.sceneId ?? null, tokenIds: [...done.tokenIds] }] : [] } }
  });
}

/** A gadget card keeps its original target and rechecks type and Boss immunity. */
function refuseGadgetTarget(message, actor) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const gadget = flags.kind === "feature" ? gadgetByKey(flags.featureKey) : null;
  if (!gadget?.onUse?.aim && !gadget?.onUse?.nextAttackBane) return false;
  const named = flags.gadgetTargets ?? (flags.gadgetTarget ? [flags.gadgetTarget] : null);
  if (named && !named.some(row => namesCreature(row, actor.uuid))) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Card.NotNamed", { name: actor.name, target: named.map(row => row.name).join(", ") }));
    return true;
  }
  const refused = gadgetTargetRefusal(gadget, actor.system);
  if (!refused) return false;
  ui.notifications?.warn(game.i18n.format(refused, {
    name: gadget.name, target: actor.name,
    kind: (gadget.onUse.aim?.kinds ?? []).map(k => game.i18n.localize(AZEROTH.creatureTypes?.[k] ?? k)).join(", ")
  }));
  return true;
}

/** Put a condition the card names on the target (Overbear's Prone, D-626). */
async function applyConditionFromCard(button, message) {
  const id = button.dataset.condition;
  if (!id || !AZEROTH.conditions?.[id]) return;
  if (snareOwnsCondition(message.flags?.["azeroth-rpg"], id)) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Snare.AutomaticEntry"));
    return;
  }
  if (id === "charmed" && message.flags?.["azeroth-rpg"]?.featureKey === "ability:seduction") {
    ui.notifications?.warn("Roll the target's Spirit Resilience Test. Seduction applies its charm automatically on a failure.");
    return;
  }
  // **A HIT TURNED INTO A MISS LAYS NOTHING** (door 13, the B1 review): a trait's
  // condition on the row the press names, refused in words once a Parry or Afterimage
  // withdrew that row - and what the creature struck answers back (`data-struck-index`,
  // a Signature's *a creature that hits you*) refused on the row it answers.
  if (button.dataset.self === undefined && refuseWithdrawn(message, button.dataset.targetIndex, "AZEROTH.Miss.PressWithdrawn")) return;
  if (button.dataset.self !== undefined && refuseWithdrawn(message, button.dataset.struckIndex, "AZEROTH.Miss.StruckBackWithdrawn")) return;
  // **A CONDITION THE CARD'S TEST GOVERNS IS THE TEST'S ONCE IT IS RECORDED** (the lead:
  // *"Land automatically"*; the B6 fix): its failure landed it, or the creature resisted
  // it - so a press on a copy of the card rendered before the record lands nothing.
  if (button.dataset.onFail !== undefined && button.dataset.targetIndex !== undefined) {
    const cardFlags = message.flags?.["azeroth-rpg"] ?? {};
    const row = cardFlags.targets?.[Number(button.dataset.targetIndex)] ?? null;
    if (row && !inflictStands({ onFail: true }, resistRecordOn(cardFlags.resists ?? null, row))) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.Card.InflictResolved", { name: row.name ?? "", condition: game.i18n.localize(AZEROTH.conditions[id]) }));
      return;
    }
  }
  // A value and a duration where the card carries them (D-647), through
  // D-628's door so the condition expires with the fight's own clock.
  const value = button.dataset.value ? Number(button.dataset.value) : null;
  // *Until the start of YOUR next turn* (02's Hurricane, D-771) is the
  // CASTER's turn: the span is keyed on the card's caster's combatant, which
  // `untilNextTurn` builds where it is handed that actor.
  const caster = button.dataset.until === "casterTurnStart" || button.dataset.until === "casterTurnEnd" ? casterOf(message) : null;
  const until = button.dataset.until === "casterTurnStart"
    ? (caster ? (untilNextTurn(caster) ?? null) : null)
    // 04's Whisper of Madness (stage 3A): the user's next turn's end, or a round of the clock.
    : button.dataset.until === "casterTurnEnd" ? (caster ? untilEndOfNextTurnOrRound(caster) : null)
    : (button.dataset.until || null);
  // A Signature that answers the blow leaves its condition on the SPEAKER
  // (Stygian Buckler's Slowed, 08 SS20; D-692) - never on the creature that
  // was struck, which is what every other condition button reaches.
  const actors = button.dataset.self !== undefined
    ? [ChatMessage.getSpeakerActor(message.speaker)].filter(Boolean)
    : await movedActorsFor(button, message);
  // **04's PERMAFROST ON A SLOWED THE CARD LAYS** (02's Hurricane's Slowed; D-778,
  // O-165): the caster's feet, carried on the card at the Use, ride the Slowed's own
  // effect beside A1's halving - never a Signature's answer on its own speaker.
  const slowing = id === "slowed" && button.dataset.self === undefined ? (message.flags?.["azeroth-rpg"]?.slowing ?? null) : null;
  // **WHO LAID IT** (the Legacy branches' door 17: 04's Cursed Prey reads *a
  // condition that you or one of your totems laid*, None Escape *every creature
  // ... that you have Entangled*): the card's speaker, stamped on the condition's
  // own effect as the blow's landing stamps it (`effects/inflict.mjs`). A
  // Signature's answer on its own speaker was laid by nobody else.
  const layer = button.dataset.self === undefined ? ChatMessage.getSpeakerActor(message.speaker) : null;
  // **THE TEST TO END IT** (door 19: Bad Mojo's *Stunned until it passes the Test
  // again at the end of one of its turns*, The Vault Opens' *ending it takes an
  // action and a Reflex Resilience Test against your Spell DC*): the record the Use
  // wrote on its card for this condition, its DC resolved then (D-724).
  const escape = button.dataset.self === undefined
    ? cleanEscape(message.flags?.["azeroth-rpg"]?.inflictEscapes?.[id] ?? null) : null;
  for (const actor of actors) {
    if (refuseProjectionTarget(actor)) continue;
    if (refuseGadgetTarget(message, actor)) continue;
    // 07 §14's N'Zoth's Maw (VC-C3): no card lays a condition on a creature under the ground.
    if (refuseMaw(actor, { by: layer })) continue;
    // **08 §20's DRAGONSLAYER'S NERVE** (*A dragonkin cannot make you Frightened*; D-911):
    // a condition refused from one kind of source, the card's speaker its layer.
    const refusedBy = layer ? refusedFromSource(actor.system?.signatureEffects?.refusesFrom ?? [], id, layer.system?.creatureType ?? null) : null;
    if (refusedBy !== null) {
      ui.notifications?.info(game.i18n.format("AZEROTH.Signature.RefusedFrom", { name: actor.name, condition: game.i18n.localize(AZEROTH.conditions[id]), source: refusedBy }));
      continue;
    }
    // 08 §5's Anchored: *Shove and Hook do not move you*, and at Greater grade *nothing knocks you Prone against your
    // will* - never a Prone the creature laid on itself.
    if (id === "prone" && button.dataset.self === undefined && layer?.uuid !== actor.uuid) {
      const anchored = anchoredBy(actor);
      if (anchored && (anchored.noProne || button.dataset.fired === "hook")) {
        ui.notifications?.info(game.i18n.format(anchored.noProne ? "AZEROTH.Enchantment.Anchored.Prone" : "AZEROTH.Enchantment.Anchored.Hook", { name: actor.name }));
        continue;
      }
    }
    // 07's Prismatic Shield: no condition from a spell of the school its caster named (D-2237).
    if (button.dataset.self === undefined && message.flags?.["azeroth-rpg"]?.kind === "spell"
      && prismaticRefuses(actor, message.flags["azeroth-rpg"].castSchool ?? null, id)) continue;
    // 07 §14's Hollow Calm (VC-C2): the card's speaker is the creature that would frighten it.
    if (layer && hollowCalmRefuses([...(actor.effects ?? [])], id, layer.uuid ?? null)) {
      ui.notifications?.info(game.i18n.format("AZEROTH.VcSpell.HollowCalm.Refused", { name: actor.name }));
      continue;
    }
    // 04's Spellproof Mind at rank 2: *a spell cannot make you Charmed or Frightened* (agent SB-B).
    if (button.dataset.self === undefined && message.flags?.["azeroth-rpg"]?.kind === "spell" && ["charmed", "frightened"].includes(id)) {
      const { spellproofRefusal } = await import("../effects/spellbreaker-talents.mjs");
      if (spellproofRefusal(actor, id)) {
        ui.notifications?.info(game.i18n.format("AZEROTH.SbTalent.Spellproof.Refused", { name: actor.name, condition: game.i18n.localize(AZEROTH.conditions[id]) }));
        continue;
      }
    }
    // 02's Arcane Siphon and Spell Immunity: a spell the Spellbreaker stopped lays nothing on it (slice SB-A).
    if (button.dataset.self === undefined && message.flags?.["azeroth-rpg"]?.kind === "spell" && actor.type === "character") {
      const { spellStoppedAt } = await import("../effects/spellbreaker-features.mjs");
      if (await spellStoppedAt(actor, message.flags["azeroth-rpg"])) continue;
    }
    // *For one minute* (door 26): the fight's ten rounds, or the world's minute,
    // keyed on the creature the condition lands on.
    // *Until the end of its next turn* - this creature's own (04's Shadowfury; the class talent audit, D-1891).
    const span = until === "targetTurnEnd" ? untilEndOfNextTurnOrRound(actor)
      : until === "minute" ? minuteSpan(actor)
      : until === "endOfNextTurn" && (gadgetByKey(message.flags?.["azeroth-rpg"]?.featureKey) || message.flags?.["azeroth-rpg"]?.featureKey === "ability:seduction" || message.flags?.["azeroth-rpg"]?.featureKey === "ability:frost-shock") ? untilEndOfNextTurnOrRound(actor)
        // The Champion's Dread Presence and Bronze Drake Breath: the creature's own next turn (stage 2B).
        : until === "endOfNextTurn" && CREATURE_TURN_SPANS.includes(message.flags?.["azeroth-rpg"]?.featureKey) ? untilEndOfNextTurnOrRound(actor) : until;
    if (value !== null || span) await applyCondition(actor, id, { value, until: span });
    // The condition's own effect, laid beside a carrier holding the status (D-997), so the marks
    // below never land on a disease.
    else if (!conditionEffectOf(actor.effects, id)) await actor.toggleStatusEffect(id, { active: true, ownEffect: true });
    if (slowing?.feet > 0 && actor.isOwner) {
      const laid = conditionEffectOf(actor.effects, id);
      if (laid) await addSlowedFeet(laid, slowing);
    }
    const standing = actor.isOwner ? conditionEffectOf(actor.effects, id) : null;
    if (!standing) continue;
    const marks = {};
    if (layer?.uuid) {
      const held = standing.flags?.["azeroth-rpg"]?.[LAID_BY_FLAG] ?? [];
      const next = laidByWith(held, layer.uuid);
      if (next.length !== (Array.isArray(held) ? held.length : 0)) marks[`flags.azeroth-rpg.${LAID_BY_FLAG}`] = next;
    }
    if (escape?.condition === id) marks[`flags.azeroth-rpg.${ESCAPE_FLAG}`] = escape;
    // **A1's POISONED SHED AGAINST THE SOURCE'S DC** (08 §20's Soulflayer's Venom, *makes
    // its Test to shed it against your Signature DC*; D-911): the card's own record,
    // the highest DC a layer named kept (the lead: *"Highest DC wins"*).
    const shed = button.dataset.self === undefined ? cleanShedDc(message.flags?.["azeroth-rpg"]?.inflictShedDc?.[id] ?? null) : null;
    if (shed) {
      const kept = higherShedDc(standing.flags?.["azeroth-rpg"]?.[SHED_DC_FLAG] ?? null, shed);
      if (kept) marks[`flags.azeroth-rpg.${SHED_DC_FLAG}`] = kept;
    }
    // 14's Grab (D-809): the grip that strikes at the holder's turns rides the Entangled.
    const grip = message.flags?.["azeroth-rpg"]?.bossGrip ?? null;
    if (grip && id === "entangled" && button.dataset.self === undefined) marks[`flags.azeroth-rpg.${BOSS_GRIP_FLAG}`] = grip;
    if (Object.keys(marks).length) await standing.update(marks);
  }
}

/**
 * A lasting spell laid on an actor (2026-09-06): one Active Effect named for
 * the spell, carrying the entry's text, the changes its words state in the
 * `final` phase (D-596), the conditions it names, and the spell's span on
 * v14's own clock. A second casting replaces the first - the effect is
 * keyed by the spell's uuid on its flag - which is what 07's entries say of
 * themselves. The caster's own spell lands on the caster; a targeted one on
 * the card's targets, else the controlled tokens.
 */
async function applySpellEffectFromCard(button, message) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  if (flags.success === false) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Area.FailedCast", { name: flags.spellName ?? "" }));
    return;
  }
  // 07's Aegis cast under no Prismatic Shield does nothing (O-974): its card offers no Apply, and a press lays nothing.
  if (flags.noEffect === true) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.MageAegis.NoShield", { name: message.alias ?? "", spell: flags.spellName ?? "" }));
    return;
  }
  if (flags.identifier === "lightning-shield") return requestLightningShieldApply(message);
  if (flags.identifier === "mind-soothe") {
    ui.notifications?.info(game.i18n.localize("AZEROTH.Compel.MindSootheResistance"));
    return;
  }
  // Compel lands only with its failed resistance. A legacy generic Apply must
  // neither bypass that Test nor replace its identified Charmed carrier.
  if (["compel", "dominate", "enslave-demon"].includes(flags.identifier)) {
    ui.notifications?.info(game.i18n.localize("AZEROTH.Compel.DominationResistance"));
    return;
  }
  if (flags.identifier === "soul-link") {
    ui.notifications?.info(game.i18n.localize("AZEROTH.SoulLink.UseCasting"));
    return;
  }
  // **HEX LANDS WITH ITS FAILED TEST** (D-808): the frog is laid by the creature's own
  // Resist (`rollResists`), never by an Apply - a card posted before the form existed
  // offers one, and its press says so and lays nothing.
  if (forcedKindForCard({ kind: "spell", identifier: flags.identifier ?? null })) {
    ui.notifications?.info(game.i18n.localize("AZEROTH.ForcedShape.ApplyRefused"));
    return;
  }
  // A chat card survives its cast. It must not recreate a sustained effect
  // after Stop, failed upkeep or the caster's collapse removed it.
  if (flags.sustained === true && !castHeld(casterOf(message), flags.cast)) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Card.EffectNotSustained", { name: flags.spellName ?? "" }));
    return;
  }
  const speaker = ChatMessage.getSpeakerActor(message.speaker);
  const actors = button.dataset.self !== undefined ? [speaker].filter(Boolean) : await actorsFor(button, message);
  if (!actors.length) return;
  // The effect's origin is whoever HOLDS the cast (S3), because that is what
  // `liftSpellEffects` matches when the Sustain ends.
  const origin = casterOf(message)?.uuid ?? speaker?.uuid ?? null;
  // A self-centred tick rides the effect it is carried by (Tree of Life), with
  // what its standing bonuses are keyed by: a spell cast by name from the pack
  // is on no actor for the tick to read it back from (the review, S6).
  const selfTick = flags.areaTick?.centre === "self" ? { areaTick: flags.areaTick, tickSpell: flags.tickSpell ?? null,
    ...(flags.chosenSignatureBonuses?.length ? {signatureDamageCast:flags.cast} : {}) } : {};
  const spellUuid = flags.spellUuid ?? null;
  const applies = flags.applies ?? { changes: [], statuses: [] };
  // **THE TICK THE CAST STAMPED** (D-770): damage or healing at the start of
  // each of the creature's turns, which `AzerothCombat#_turnTicks` lands and
  // counts down. *Until the end of your next turn* is the CASTER's turn, so
  // that span is keyed on the caster's combatant rather than the target's.
  const tick = hasTick(flags.tick) ? flags.tick : null;
  // **07's FLOOR** (Aegis of the Light: *Until the end of your next turn no target
  // may be reduced below 1 Health by any source*; D-777): laid on each target and
  // held at the one damage door, *your next turn* the CASTER's, as a tick's is.
  const floor = flags.floor && typeof flags.floor === "object" ? flags.floor : null;
  const holder = tick?.until === "casterTurnEnd" || floor ? casterOf(message) : null;
  // **05's TEMPORARY HEALTH THE CARD CARRIES** (Power Word: Shield, Ice Barrier;
  // D-777): granted with the effect it rides, and gone when that effect goes.
  const temporary = flags.temporaryHealth && Number(flags.temporaryHealth.amount) > 0 ? flags.temporaryHealth : null;
  const casterFights = Boolean(casterOf(message)?.activeFight?.());
  // **A HEAL OVER TIME'S WARD** (04's Nature's Ward: *Your ongoing healing
  // effects also grant Ward 1 per rank against Nature or against Shadow, chosen
  // when the effect begins*; D-771): asked of whoever lays it, once a press,
  // and carried on the laid effect as its own `final` change.
  const wardArea = isHealingWardArea(flags.areaTick);
  const layer = tick?.kind === "heal" || wardArea ? casterOf(message) : null;
  const ward = layer?.takenTalents ? tickWardFor(layer.takenTalents()) : null;
  // Asked only where this press lays the heal on somebody: a creature this
  // client may write, whose tick has a clock to end on (the D-770 review, item A).
  const laysAHeal = Boolean(ward) && actors.some(a => a.isOwner
    && (wardArea || tickHasClock(tick, { duration: flags.duration ?? null, carrierInFight: Boolean(a.activeFight?.()), casterInFight: casterFights })));
  let wardSchool = null;
  if (laysAHeal) {
    const talent = layer.items?.get(ward.talentId) ?? null;
    const options = ward.schools.map(key => ({ key, name: game.i18n.localize(AZEROTH.schools[key] ?? key), description: "" }));
    const pick = talent
      ? await game.system.azeroth.workflows.chooseOption(talent, options, null, { prompt: game.i18n.format("AZEROTH.Tick.WardPrompt", { name: ward.name, n: ward.amount }) })
      : null;
    // Dismissed: the heal is laid and carries no Ward, said in words.
    if (!pick) ui.notifications?.info(game.i18n.format("AZEROTH.Tick.WardNone", { name: ward.name }));
    wardSchool = pick?.key ?? null;
  }
  const wardChanges = tickWardChanges(ward, wardSchool);
  const areaWard = healingAreaWardStamp(flags.areaTick, ward, wardSchool);
  for (const actor of actors) {
    if (refuseProjectionTarget(actor)) continue;
    if (flags.identifier === "mind-flay" && String(actor.system?.typeMarker ?? "").trim().toLowerCase() === "mindless") {
      ui.notifications?.info(game.i18n.format("AZEROTH.Card.MindlessUnaffected", { name: actor.name, spell: flags.spellName ?? "" }));
      continue;
    }
    // 02's Arcane Siphon and Spell Immunity: a spell the Spellbreaker stopped lays nothing on it (slice SB-A).
    if (flags.kind === "spell" && actor.type === "character") {
      const { spellStoppedAt } = await import("../effects/spellbreaker-features.mjs");
      if (await spellStoppedAt(actor, flags)) continue;
    }
    if (!actor.isOwner) {
      ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.NotYours"));
      continue;
    }
    // **A COUNTED TICK WITH NOTHING TO END IT IS NOT LAID** (the D-770 review,
    // item A), judged for THIS creature as the Apply is pressed: a card cast in
    // a fight and pressed after it, or pressed for a creature in none, would
    // lay a tick that never counts down. What else the spell lays still lands;
    // a spell that lays nothing else lays nothing.
    const tickClocked = tick && tickHasClock(tick, { duration: flags.duration ?? null, carrierInFight: Boolean(actor.activeFight?.()), casterInFight: casterFights }) ? tick : null;
  // **WHAT LANDS AGAIN OVER TIME** (02's Recurrence, 08 §20's Echo of the Infinite; the
  // lead, D-913: *"One extra landing of the tick"*): the tick carries one extra landing,
  // spent at the target's next turn start (`rules/ticks.mjs#tickLandings`); its count and
  // its span are the spell's own, and it is never laid a second time.
  const tickHere = tickClocked && flags.chronoAgain?.recurrence
    ? { ...tickClocked, extra: 1, extraSource: String(flags.chronoAgain.recurrence) } : tickClocked;
    if (tick && !tickHere) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.Tick.NoClockOn", { spell: tick.name || flags.spellName || "", name: actor.name }));
      const laysMore = (applies.changes ?? []).length > 0 || (applies.statuses ?? []).length > 0 || Boolean(selfTick.areaTick) || flags.areaGround?.ignores === true
        || Boolean(floor) || Boolean(temporary);
      if (!laysMore) continue;
    }
    // A floor *until the end of your next turn* has no turn to end on out of the
    // caster's fight, and is not laid where nothing would end it (the D-770
    // review's rule for a tick), said in words.
    const floorHere = floor && holder && untilEndOfNextTurn(holder) ? floor : null;
    if (floor && !floorHere) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.AegisLight.NoClock", { spell: flags.spellName ?? "", name: actor.name }));
      const laysMore = (applies.changes ?? []).length > 0 || (applies.statuses ?? []).length > 0 || Boolean(tickHere) || Boolean(temporary);
      if (!laysMore) continue;
    }
    // A second casting replaces the first, and a pool's cap raised by one
    // spell does not stack with another's on the same pool (07: Arcane
    // Brilliance *does not stack with Arcane Intellect*, 2026-09-06).
    const poolKeys = (applies.changes ?? []).filter(c => c.type === POOL_CHANGE_TYPE).map(c => c.key);
    const stale = actor.effects.filter(e => {
      if (!e.getFlag("azeroth-rpg", "spell")) return false;
      if (spellUuid && e.getFlag("azeroth-rpg", "spell") === spellUuid) return true;
      return (e.system?.changes ?? []).some(c => c.type === POOL_CHANGE_TYPE && poolKeys.includes(c.key));
    });
    // **WHICH CARDS WERE WAITING WHEN THE WARD WENT UP** (*Cast as a Reaction ... applies to that damage*; O-974), read
    // before the casting it replaces is lifted, so a second casting or a second press neither doubles the Ward nor drops it.
    const answers = answerStamp({
      effect: flags.effectHTML ?? "", changes: applies.changes ?? [],
      replaced: stale,
      cards: game.messages.contents.slice(-ANSWER_LOOK_BACK).map(m => ({ id: m.id, flags: m.flags?.["azeroth-rpg"] ?? null })),
      rowIs: row => targetActorOf(row)?.uuid === actor.uuid,
      landed: (f, i) => ["applied", "applying"].includes(rowStage(f, i))
    });
    if (stale.length) await actor.deleteEmbeddedDocuments("ActiveEffect", stale.map(e => e.id));
    const timing = (holder ? untilEndOfNextTurn(holder) : null) ?? spanOn(actor, flags.duration ?? null, casterOf(message)) ?? {};
    // A condition the body refuses stays off (10 §4, §6).
    const statuses = (applies.statuses ?? []).filter(id => AZEROTH.conditions?.[id] && !(actor.system?.conditionImmunities ?? []).includes(id)
      && !prismaticRefuses(actor, flags.castSchool ?? null, id));
    // **THE SCHOOL NAMED AT THE CAST** (D-2237): its name on the effect, and Prismatic Cascade's
    // once-only negation as a wall scoped to that school, which the one damage door spends.
    const namedSchool = cleanNamedSchool(flags[NAMED_SCHOOL_FLAG] ?? null);
    const namedWall = namedSchoolWall(namedSchoolRow(flags.identifier ?? null), namedSchool, flags.spellName ?? "");
    const {spellRetaliationCarrier} = await import('../rules/spell-retaliation-sources.mjs');
    // A Self spell's carrier on its own caster (07 §12's Scouring Veil; D-864).
    const retaliationCarrier = flags.spellRetaliation?.descriptor?.recipient === 'target'
      || (flags.spellRetaliation?.descriptor?.recipient === 'caster' && flags.sustained !== true && flags.spellRetaliation?.casterUuid === actor.uuid)
      ? spellRetaliationCarrier(flags,message.uuid,actor.uuid) : null;
    // 04's Deep Wards on Shared Ward (agent SB-B): *The Ward that ... Shared Ward give rises by 1 per rank*, off the caster.
    const deepMore = flags.identifier === "shared-ward" ? sbWardRaise(casterOf(message), "Shared Ward") : 0;
    // **WHAT THE CASTER'S OTHER SPELLS COST WHILE IT STANDS** (07's Rimeblood, Winterborn, Celestial
    // Alignment and Tree of Life; D-2534; the lead: *"Rimeblood spell did not discount Blizzard as it should
    // have"*): the state Icy Veins lays, on the caster's own effect alone, read at the cast's payment, the
    // dialog's price and the Casting Test's Boon line (`rules/spell-cost-states.mjs`).
    const casterUuid = casterOf(message)?.uuid ?? null;
    const costState = casterUuid && actor.uuid === casterUuid ? spellCostStateFor(flags.identifier ?? null, flags.spellName ?? "") : null;
    const [laid] = await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: namedSchool ? game.i18n.format("AZEROTH.NamedSchool.EffectName", { spell: flags.spellName ?? "", school: game.i18n.localize(AZEROTH.schools[namedSchool]) })
        : (flags.spellName ?? message.flavor ?? "Spell"),
      img: flags.spellImg ?? "icons/svg/aura.svg",
      origin,
      description: flags.effectHTML ?? "",
      statuses,
      system: { changes: [
        ...(applies.changes ?? []).map(c => ({ key: c.key, type: c.type ?? "add", value: String(deepMore > 0 && /^system\.ward\.[a-z]+$/.test(String(c.key)) ? (Number(c.value) || 0) + deepMore : (c.value ?? "")), phase: "final" })),
        // Nature's Ward rides a laid heal over time alone (D-771).
        ...(tickHere ? wardChanges : [])
      ] },
      ...timing,
      flags: { "azeroth-rpg": {
        spell: spellUuid, spellName: flags.spellName ?? null,
        // WHICH CAST LAID IT (D-724, D-726): the spell, the card's own cast key
        // and the card, so the effect answers to the cast that made it.
        identifier: flags.identifier ?? null, cast: flags.cast ?? null, messageId: message.id,
        ...(namedSchool ? { [NAMED_SCHOOL_FLAG]: namedSchool } : {}),
        ...(namedWall ? { [SHIELD_WALL_FLAG]: namedWall } : {}),
        ...(answers ? { [ANSWERS_BLOW_FLAG]: answers } : {}),
        ...(costState ? { [VEINS_FLAG]: costState } : {}),
        ...(flags.sustained === true ? { sustained: true } : {}),
        // A held cast's conditions laid by the Apply hold the creature too (O-303): its Sustain
        // ends once nobody carries one (`rules/held-sustains.mjs`); never an area's.
        ...(flags.sustained === true && !flags.area && statuses.length ? { [HOLDS_FLAG]: true } : {}),
        ...selfTick,
        ...(areaWard ? { [HEALING_AREA_WARD]: areaWard } : {}),
        ...endTurnDamageStamp(flags,'self'),
        ...(retaliationCarrier ? {spellRetaliation:retaliationCarrier} : {}),
        ...(tickHere ? { [TICK_FLAG]: foundry.utils.deepClone(tickHere) } : {}),
        // *You ignore **Difficult ground*** (Firewalk, Ghost Wolf, Blessing of
        // Freedom ...; D-757): the terrain door reads it for every source of
        // Difficult ground while the effect stands (`canvas/behaviors.mjs`).
        ...(flags.areaGround?.ignores === true ? { [IGNORES_GROUND_FLAG]: true } : {}),
        // **07 §12's DILATION** (D-866): the deferral the one damage door reads while this stands.
        ...(readDeferral(flags.effectHTML ?? "") ? { [DEFERRAL_FLAG]: { ...readDeferral(flags.effectHTML), by: casterOf(message)?.uuid ?? null, source: flags.spellName ?? "" } } : {}),
        // **07 §12's PRISTINE TIMELINE** (*Each target cannot be Slowed, Entangled, Stunned
        // or knocked Prone*): the conditions `toggleStatusEffect` refuses while this stands.
        ...(targetRefuses(flags.effectHTML ?? "") ? { [IMMUNE_FLAG]: targetRefuses(flags.effectHTML) } : {}),
        // **07 §12's TEMPORAL SANCTUARY AND BASTION OF HOURS** (O-265): the aura the cast holds
        // up, on the caster's own effect, which the aura door reads as a source while it stands.
        ...(cleanSandAura(flags.sandAura) && actor.uuid === casterOf(message)?.uuid ? { [SAND_AURA_FLAG]: cleanSandAura(flags.sandAura) } : {}),
        // 07's floor (D-777), whose caster the talent's heal reads when it goes.
        ...(floorHere ? { [FLOOR_FLAG]: { stay: Math.max(1, Math.trunc(Number(floorHere.stay)) || 1), by: casterOf(message)?.uuid ?? null, name: flags.spellName ?? "", held: false, noCritical: floorHere.noCritical === true } } : {}),
        // **NO DISPEL ENDS IT** (04's Improved Moonfire at rank 2: *it cannot be ended
        // by Dispel or similar effects*; D-778): the mark the cast read off the
        // caster's talents, which 02's Dispel lists greyed in the talent's name.
        ...(typeof flags.undispellable?.by === "string" && flags.undispellable.by ? { [UNDISPELLABLE_FLAG]: { by: flags.undispellable.by } } : {}),
        // **THE TEST THE NEXT BLOW ASKS** (07's Nature's Grasp; the B9a pass): the cast's
        // own record, which the active GM's door answers at the next melee hit on this
        // creature (`effects/struck-tests.mjs`) - the spell ending with it.
        ...(cleanStruckTest(flags.struckTest ?? null) ? { [STRUCK_TEST_FLAG]: cleanStruckTest(flags.struckTest) } : {}),
        // **07's HAND OF PROTECTION** (D-2232): *the target takes no Physical damage* is the Invulnerability
        // Potion's carrier, which the damage door reads, read off the entry's own words and ending with this
        // effect. *Cannot attack or cast* is the GM's to police (the lead: *"the GM can police that"*).
        ...laidProtectionFlags(laidProtectionOf(flags.effectHTML ?? ""), flags.spellName ?? "")
      } }
    }]);
    // **THE TEMPORARY HEALTH IT CARRIES** (D-777), riding the effect just laid: 05's
    // law decides whether it replaces what the creature holds.
    if (temporary && laid) await actor.grantTemporaryHealth(temporary.amount, { source: temporary.source, span: "effect", effectId: laid.id });
    // *The extra Mana is available at once* (07): the points land in the
    // pool as well as on its cap, through the actor's one door for a pool.
    for (const c of (applies.changes ?? []).filter(c => c.type === POOL_CHANGE_TYPE)) {
      const pool = actor.poolSnapshot?.().find(p => p.name === c.key) ?? null;
      const n = Number(c.value);
      if (!pool || !Number.isFinite(n) || n <= 0) continue;
      await actor.updatePool({ itemId: pool.itemId, kind: pool.kind, value: pool.value + n });
    }
    ui.notifications?.info(game.i18n.format("AZEROTH.Card.SpellEffectLaid", { spell: flags.spellName ?? "", name: actor.name }));
    // **WHAT THE SPELL DEALS OVER TIME, LANDED AGAIN** (02's Recurrence and 08 §20's Echo of
    // the Infinite: *damage or healing the spell deals over time lands again as well*;
    // D-911): the tick this Apply laid, recorded for the caster's next turn start.
    if (laid && tickHere && flags.chronoAgain?.recurrence) {
      ui.notifications?.info(game.i18n.format("AZEROTH.Chrono.AgainTickArmed", { name: actor.name, spell: flags.spellName ?? "", source: String(flags.chronoAgain.recurrence) }));
    }
  }
}

// What a blow that landed does beyond its target - Killing Blow, a Paladin's
// Zeal, the damaged mark - lived here as `afterBlow` and ran from this card's
// Apply alone. It is `effects/after-blow.mjs` now, called by `applyDamage`
// itself, so an area's tick reaches it too (D-768).

/** Opening (02 SS7): on a hit against a target that has not acted, 2 Energy buys a Combo Point. */
async function openingComboFromCard(message) {
  // 02's Opening trade rides the hit on the first target: refused once a Parry or
  // Afterimage turned that hit into a miss (door 13).
  if (refuseWithdrawn(message, 0, "AZEROTH.Miss.PressWithdrawn")) return;
  const actor = ChatMessage.getSpeakerActor(message.speaker);
  if (!actor) return;
  const pools = actor.poolSnapshot();
  const energy = pools.find(p => p.kind === "power" && p.name === "energy");
  const combo = pools.find(p => p.kind === "momentum" && p.name === "comboPoints");
  if (!energy || !combo) return;
  if (energy.value < 2 || combo.value >= combo.max) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.OpeningRefused"));
    return;
  }
  await actor.updatePool([
    { itemId: energy.itemId, kind: "power", value: energy.value - 2 },
    { itemId: combo.itemId, kind: "momentum", value: combo.value + 1 }
  ]);
  ui.notifications?.info(game.i18n.format("AZEROTH.Card.OpeningTaken", { name: actor.name }));
}

/**
 * Lay the Bane the card's row names (06 SS6, 08 SS20; D-693).
 *
 * On the row's own target where it names one - a blow that LANDED knows whom
 * it hit - and on the selected tokens otherwise, which is Gorehowl's case:
 * *every enemy within 30 feet that saw it* is the table's call and never the
 * tool's, so the GM selects and presses.
 */
async function layBaneFromCard(button, message) {
  // A Bane the hit offered on its row (Frightalon's), refused once the row was turned
  // into a miss (door 13, the B1 review).
  if (refuseWithdrawn(message, button.dataset.targetIndex, "AZEROTH.Miss.PressWithdrawn")) return;
  const kind = button.dataset.kind;
  const banes = Number(button.dataset.banes) || 1;
  const source = button.dataset.source || "";
  const by = ChatMessage.getSpeakerActor(message.speaker);
  const laid = [];
  for (const actor of await actorsFor(button, message)) {
    const done = await layBane({ victim: actor, kind, banes, source, by });
    if (done) laid.push(actor.name);
  }
  if (!laid.length) return;
  const what = game.i18n.format(banes === 1 ? "AZEROTH.Reaction.LaidBy" : "AZEROTH.Reaction.LaidBanes", {
    source: source || by?.name || "", n: banes,
    kind: game.i18n.localize(AZEROTH.testKinds[kind] ?? kind)
  });
  ui.notifications?.info(game.i18n.format("AZEROTH.Reaction.LaidOn", { what, names: laid.join(", ") }));
}

/**
 * A Parry or a Block, pressed by the defender on the attack's own card
 * (06 SS6, D-693).
 *
 * The row names WHICH target it belongs to, so the Reaction reaches the
 * creature that was struck rather than whoever happens to be selected; the
 * attacker's total comes off the card's own roll, which is a Parry's DC.
 */
async function reactionFromCard(button, message, reaction) {
  const flags = message.flags?.["azeroth-rpg"] ?? {};
  const index = Number(button.dataset.targetIndex);
  const snapshot = Number.isFinite(index) ? flags.targets?.[index] ?? null : null;
  const actor = snapshot ? targetActorOf(snapshot) : null;
  if (!actor) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Reaction.Refuse.Gone"));
    return null;
  }
  return reactWithDialog(actor, reaction, {
    attackTotal: message.rolls?.[0]?.total ?? null,
    messageId: message.id,
    // Which row it answered, so the Apply button's number can move (D-720).
    targetIndex: Number.isFinite(index) ? index : null
  });
}

/**
 * *One attack against them at the moment they leave* (06 SS6, D-694).
 *
 * The card names the threatener, the mover's token and the distance the
 * departure was measured at - the distance because by now the mover is out of
 * reach and D-669's refusal would eat every one of these.
 */
async function opportunityFromCard(button, message) {
  const actor = button.dataset.actorUuid ? await fromUuid(button.dataset.actorUuid) : null;
  const distance = Number(button.dataset.distance);
  return takeOpportunity(actor, {
    tokenId: button.dataset.tokenId || null,
    sceneId: button.dataset.sceneId || null,
    distance: Number.isFinite(distance) ? distance : null,
    messageId: message.id
  });
}

/** *The action you named, when the trigger fires* (06 SS6, D-694). */
async function readiedFromCard(button, message) {
  const actor = button.dataset.actorUuid ? await fromUuid(button.dataset.actorUuid) : null;
  return takeReadied(actor, { messageId: message.id });
}

/** Stabilized (06 SS8): a Medicine Test at DC 12 the table made; the mark stops the turn-start Test. */
async function stabilizeFromCard(button) {
  const actor = button.dataset.actorUuid ? await fromUuid(button.dataset.actorUuid) : null;
  if (!actor) return;
  if (!actor.isOwner) return;
  await actor.setFlag("azeroth-rpg", "stabilized", true);
  ui.notifications?.info(game.i18n.format("AZEROTH.Combat.Stabilized", { name: actor.name }));
}
