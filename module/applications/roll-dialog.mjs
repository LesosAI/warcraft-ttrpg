/**
 * The roll dialog: one `DialogV2.wait` per Test, pre-filled with what the
 * rules already settle and editable for what they do not.
 *
 *   DC          the target's Defense for an attack or a spell at a creature,
 *               else a Standard Test at the roller's tier (05 §3), else what
 *               the caller gave;
 *   Boons/Banes the automatic lines checked, the judgement lines unchecked
 *               (D2 §12), and a free count of each beside them;
 *   location    Body unless the attacker pays for somewhere else (06 §2), with
 *               the 2-Momentum cancel that removes the Bane and never the -2;
 *   preview     the formula the card will carry, live.
 *
 * The dialog is the authority on every one of those; the sheet supplies only
 * defaults. Everything the two paths share - with the dialog and without -
 * lives in `prepareRoll`, so a skipped dialog rolls exactly what the dialog
 * would have opened on.
 */

import { eachTargetFor, spellAimsAtTier } from "../canvas/engaged.mjs";
// 07 §15's Demon Hunter spells on the target (D-1544, D-1550): who sees through it, and Nether Snare's Boon.
import { dhRevealTo } from "../effects/demon-hunter-sight.mjs";
import { seesThrough, snareBoon, snaredFrom } from "../rules/demon-hunter-spells.mjs";
import { isUnarmedStrike } from "../rules/unarmed.mjs";
// O-307: a DC field's text read the one way, per target and on the single field.
import { typedDcValue } from "../rules/casting.mjs";
// The Necromancer's Essence pays no called shot (the Necromancer plan).
import { paysByKind } from "../rules/essence.mjs";
import { drawnManaPrice } from "../rules/necromancer-lines.mjs";
import { AZEROTH } from "../config.mjs";
import { mirrorImageBanes } from "../rules/mirror-image.mjs";
import { untrainedForRoll } from "../rules/equipment-training.mjs";
import { equipmentModifiers, pendingEquipmentTest } from "../rules/special-equipment.mjs";
import {drinkTestBenefits} from "../rules/provision-benefits.mjs";
import { signatureSkillChoices, signatureHiddenChoices } from "../rules/signature-skill-choices.mjs";
import { militiaDrillChoice, militiaDrillSelection, MILITIA_DRILL_FLAG } from "../rules/militia-drill.mjs";
import { symbiosisSkillPartners } from "../effects/symbiosis-skills.mjs";
import { innerFireHitSnapshot } from "../effects/inner-fire-hit.mjs";
import { buffetStacks } from "../rules/flame-buffet.mjs";
import { npcBackstabLines } from "../rules/npc-backstab.mjs";
import { TALENT_CANCELLED, calledShotCost, countModifiers, previewFormula, situationalModifiers, standardDC } from "../rules/modifiers.mjs";
import { conditionValues } from "../effects/conditions.mjs";
import { corruptionLines } from "../rules/corruption-effects.mjs";
import { laidBanesOn, laidBoonsOn } from "../rules/banes.mjs";
// The Warrior's and the Paladin's lines (D-772): a Boon off the target's
// Health (Hammer of Wrath), Reckless on the roller and its exposure on the
// target, and the next attack's promise.
import { EXPOSED_FLAG, calledShotFor, exposedBoonsOn, exposuresAgainst, recklessFor } from "../rules/class-talents.mjs";
// The Ranger's and the Rogue's lines (D-773): Careful Shot's cancelled Banes, a
// Boon off the target's Health or a measured fact (Hammer of Wrath, Master
// Duellist), the Opening measured, and the Finisher the talents reshape.
import { roundHolds } from "../rules/riders.mjs";
import { DEATH_MARK_ROUND } from "../rules/class-talents.mjs";
import { DEATH_MARK_FLAG, cancelledBanesFor, castingTestSchool, castsEngagedFor, finisherOffer as finisherOfferOf, finisherOptionsFor, namesTarget, openingGate, targetBoonsWith } from "../rules/class-talents.mjs";
// The Rogue rework (0.20.0): the Finishers table's lines, one tickable (`rules/rogue-rework.mjs#finisherLines`).
import { finishersKnown } from "../rules/finishers.mjs";
import { finisherLines } from "../rules/rogue-rework.mjs";
// What stands on the target (Deterrence) and whether the roller is hidden.
import { deterrencesOf, flaggedEffects } from "../effects/talent-states.mjs";
// The Mage's and the Warlock's (D-775): Shatter's fact, Demonic Knowledge's and
// Icy Veins' Boon on a Casting Test, and 07's Archmage's.
import { ARCHMAGE, VEINS_FLAG, archmageBoons, castingBoonsFor, speedReducedFact, veinsStates } from "../rules/class-talents.mjs";
import { boundOf } from "../documents/bound.mjs";
import { isHiddenFor } from "../effects/stealth.mjs";
import { lesserInvisibilityActive } from "../rules/lesser-invisibility.mjs";
import { invisibilityActive } from "../rules/equipment-travel.mjs";
import { dispersionFor } from "../rules/dispersion.mjs";
import { featureReminders } from "../rules/class-features.mjs";
// The Damage lines kept, one function for this dialog and the feature door (D-768).
import { damageChosen, talentEffect } from "../rules/talent-effects.mjs";
// The Chromatic Champion's guise lines (stage 3A).
import { courtGuiseBanes, silverTongueFor, weightOfAgesBanes } from "../rules/chromatic-talents.mjs";
import { wearsCourtGuise } from "../effects/chromatic-talents.mjs";
import { targetActorOf } from "../dice/annotate.mjs";
import { extraAttackSelection, secondAttackChoice } from "../rules/second-attack-choice.mjs";
import { wardBySchool } from "../rules/ward.mjs";
// What an ally's aura lays on the roller and on the target (D-755): a Boon on a
// Test, and Armor Points after the Ward.
import { auraBanesOn, auraBoonsOn, schoolArmorBySchool } from "../rules/auras.mjs";
// What the blow is about to meet (06 §4, the lead's item 29): the type and the
// lane it will be mitigated on, before the die.
import { describeDamage } from "../rules/mitigation.mjs";
// Which token is acting, as a card records it (D-724).
import { chooseSource } from "../rules/records.mjs";
// In the hand or thrown (D-731): the variant a spec rolls, and what a switch keeps.
import { carriedLines, usableAttackModes, withAttackMode } from "../rules/attack-modes.mjs";
import { AFFLICTION_FLAG, afflictionBanes, turnKeyOf } from "../rules/afflictions.mjs";
// Every distance between tokens, between the nearest squares they occupy (D-732).
import { feetApart } from "../canvas/footprints.mjs";
// What a talent spends as part of an attack, in words (D-770).
import { riderDoes, riderPrice, riderReason } from "../helpers/rider-words.mjs";
// Rockbiter's rise against the first attack each round (D-774), and whether a
// shield is held - not melded into a shape (D-769).
import { FIRST_ATTACK_MARK, apWith, damagedTypeKey, firstAttackFor } from "../rules/class-talents.mjs";
import { isEquippedShield } from "../rules/armor.mjs";
import { meldsGear } from "../rules/shapes.mjs";
// THE LEGACY BRANCHES' DOORS (B1): what a target is and who laid what it suffers
// (door 17), read into every snapshot.
import { creatureSnapshot, kindsOf } from "../rules/creature-kinds.mjs";
import { typeOf } from "../rules/tome.mjs";
// The Witch Hunter's brews on the dialog (wave 2a-A): overdose's −1 a point and a brew's Boon.
import { brewLines } from "../rules/witch-hunter-standing.mjs";
import { DEMONSLAYING, typeBoonLines } from "../rules/type-boons.mjs";
import { enchantmentLines, equippedEnchantments } from "../rules/enchantments.mjs";
import { cardName, unidentifiedSource } from "../helpers/identify-words.mjs";
import { consumableBoonLines } from "../rules/consumable-boons.mjs";
import { utilityCapability } from "../rules/utility-draughts.mjs";
import { REFINED_DECOCTIONS, SEASONED_BLOOD } from "../rules/toxicity.mjs";
// 04's Night Eyes and Unbowed: the table's lines on a Stealth and a Resilience Test (wave 2b).
import { IRON_STOMACH, NIGHT_EYES, UNBOWED, ironStomachBoons, whDialogLines, whRankOfItems } from "../rules/witch-hunter-talents.mjs";
// 04's Dead Zone (agent SB-B): the Bane a nearby Spellbreaker lays on an enemy's Casting Test.
import { deadZoneLine } from "../effects/spellbreaker-talents.mjs";
import { callToCombatLine } from "../effects/soulwarden-talents.mjs";
// 02's Lull Sign's calm on the hunter's Persuasion and Deception Tests (wave 2a-B).
import { lullBoons } from "../effects/witch-hunter-signs.mjs";
// 07 §14's False Friend Boon (VC-C): pure, read against the target's own effects.
import { falseFriendBoon } from "../rules/voidcaller-spells.mjs";
// 07 §14's Lidless Watch (VC-C2): its Boon on noticing a hidden creature, the table's line.
import { lidlessLine } from "../rules/voidcaller-spell-states.mjs";
import { laidByMap } from "../rules/talent-gates.mjs";
import { cursedBy } from "../rules/sovereign-spells.mjs";
// A throw a ticked rider makes on its own ability (04's Storm Bolt; the B6 review).
import { riderThrowModifiers } from "../rules/wield.mjs";
import { groupLines } from "../rules/line-groups.mjs";
// Well Fed's +1 SL, a ticked automatic line on every Test (D-1922).
import { wellFedLine } from "../rules/well-fed.mjs";
// The Ranger rework (0.20.0): the Monkey's Defense, and the Aspects' dialog lines.
import { monkeyDefense } from "../effects/ranger-aspects.mjs";
import { applyRangerLines, rangerDialogLines } from "../effects/ranger-lines.mjs";

const TEMPLATE = "systems/azeroth-rpg/templates/dialog/roll-test.hbs";

/** The dialog's element id for an actor - fixed, so a second click focuses the first. */
export function dialogId(actor) {
  return `azeroth-roll-${actor.id}`;
}

/**
 * What the user targets, as plain data the roll pipeline and the card can
 * carry: Defense for the DC, armour by location and Ward for the damage,
 * conditions for the Boons. Snapshotted at the click; a target that moves
 * or changes afterwards is not this roll's business.
 */
export function targetSnapshots(targets = game.user?.targets ?? []) {
  const out = [];
  for (const token of targets) {
    const actor = token.actor;
    if (!actor) continue;
    const s = actor.system ?? {};
    out.push({
      tokenId: token.id,
      sceneId: token.scene?.id ?? token.document?.parent?.id ?? null,
      actorId: actor.id,
      name: token.name ?? actor.name,
      defense: s.defense ?? null,
      // 02's Aspect of the Monkey: *your Defense rises by 1 against melee attacks* while a melee weapon is in hand.
      meleeDefense: monkeyDefense(actor),
      invisible: invisibilityActive(actor.effects, game.time?.worldTime),
      // **WHO SEES THROUGH IT** (07 §15's Hunter's Brand on a demon, Hunting Ground and Gaze of the Sightless; D-1544):
      // the uuids of the hunters for whom it cannot be invisible, read by `snapshotOf`'s invisible lines.
      revealTo: dhRevealTo(actor, token),
      // 07 §15's Nether Snare on it: *Banish and Soulchains against it gain a Boon* (D-1550), read by `prepareRoll`.
      netherSnared: snaredFrom(actor.effects ?? []),
      lesserInvisible: lesserInvisibilityActive(actor.effects, actor.uuid, game.time?.worldTime)
        && isHiddenFor(actor, { tokenId: token.id, sceneId: token.scene?.id ?? token.document?.parent?.id ?? null }),
      // **AND ROCKBITER'S RISE AGAINST THE FIRST ATTACK EACH ROUND** (04, D-774):
      // the target's own talent, while it holds a shield and no attack has marked
      // its round yet (`rules/class-talents.mjs#firstAttackFor`).
      apByLocation: apWith({ body: s.ap?.body ?? 0, head: s.ap?.head ?? 0, limb: s.ap?.limb ?? 0 }, firstAttackApOf(actor)),
      innerFire: innerFireHitSnapshot(actor),
      fireTakenBonus: buffetStacks([...(actor.effects ?? [])], game.time?.worldTime),
      absent: ["body", "head", "limb"].filter(k => s.ap && (s.ap[k] === null || s.ap[k] === undefined)),
      // A creature's map and a character's table are one shape (D-607, D-644).
      wardBySchool: wardBySchool(s.ward),
      // WHAT AN ALLY'S AURA ADDS AFTER THE WARD (04's Avenging Bulwark, D-755),
      // by school. Carried here because a spell's card records no damage type
      // for `applyDamage` to read, so `resolveDamage` is the only place it can
      // come off - and every magical caller of it reads this.
      schoolArmor: schoolArmorBySchool(s.schoolArmor),
      immune: s.immune ?? [],
      vulnerable: s.vulnerable ?? [],
      statuses: [...(actor.statuses ?? [])],
      // WHAT THE VALUED THREE ARE AT (A1 §1, D-696). `statuses` says which
      // conditions are on the target and never how much: Perdition's Blade
      // deals *additional damage equal to that creature's Scorched value*, and
      // `signatureEffects` resolves it off this.
      conditions: conditionValues(actor),
      // For Overbear's size note (D-626).
      size: s.size ?? null,
      // The size it resists being moved at: 08 §20's King's Frame steps it (D-912, D-914).
      resistSize: s.resistSize ?? s.size ?? null,
      // A swarm has no Critical Injury table (13 §4, D-646).
      swarm: s.isSwarm === true,
      // What a Signature gated on the creature STRUCK needs (08 §20, D-692):
      // its kind, and whether it has taken a turn yet. A character has neither
      // - `creatureType` is an NPC field - and both fail their gate closed.
      creatureType: s.creatureType ?? null,
      // The same flag Opening reads (02 §7), off the combatant in the fight
      // this token is in. `false` is *has not acted*; null is *not in a
      // fight*, which no gate can judge.
      acted: actedFlagOf(actor),
      // **HOW HURT IT IS, AT THE CLICK** (D-772): 04's Hammer of Wrath and
      // Executioner both turn on *a target below half Health*.
      health: { value: Number(s.health?.value ?? 0) || 0, max: Number(s.health?.max ?? 0) || 0 },
      // And what its own Reckless has left it open to (04: *Until your next
      // turn, attacks against you gain one too*; D-772).
      exposed: exposuresOf(actor),
      // And what its own Deterrence lays on attacks against it (04: *Attacks
      // against you take a Bane per rank until the start of your next turn*; D-773).
      deterred: deterrencesOf(actor),
      // And 04's The Crimson Throne (the Sovereign: *While you have 5 or more Tribute, weapon attacks against
      // you take a Bane*) and 02 §7's Withering Contempt (*A Casting Test for a spell that targets you takes a
      // Bane*; R27, any caster): the target's own, derived on its character (`CharacterData`), the first beside
      // its Deterrence on an attack, the second on a Casting Test (`castingTalentLines`).
      sovDeterred: s.sovereignDeterred ?? [],
      castDeterred: s.castDeterred ?? [],
      // And whose creature it is, for 04's Insolence Repaid's Boon against the one that missed.
      actorUuid: actor.uuid,
      mirrorImageBanes: s.health?.value>0 ? mirrorImageBanes(actor.getFlag("azeroth-rpg","sustaining")) : 0,
      // What this target wears that a member of a faction attacks at a Bane (08 §20's
      // Scarlet Reckoning, D-912).
      attackerBane: s.signatureEffects?.attackerBane ?? [],
      // **WHETHER ITS SPEED IS OTHERWISE REDUCED** (04's Shatter, D-775): a laid
      // effect lowering `system.speed` - a blow's drop, an area's (MY READING).
      speedDropped: speedDroppedOf(actor),
      // **WHAT IT IS, AND WHO LAID WHAT IT SUFFERS** (the Legacy branches' door 17):
      // D-753's kinds - 04's Laid to Rest's *an undead creature. A Forsaken counts as
      // undead* - and each condition's `laidBy` (Cursed Prey's *a condition that you
      // or one of your totems laid*; None Escape's *that you have Entangled*).
      kinds: [...kindsOf(creatureSnapshot({ type: actor.type, system: s, race: actor.type === "character" ? (actor.items?.find?.(i => i.type === "race")?.name ?? null) : null }))].sort(),
      // **AND ITS 14 §1 TYPE** (the Witch Hunter plan; D-2041: a type is not a kind): `tome.mjs#typeOf`, the one reader -
      // a creature's block type, a character Humanoid unless its people or its class or feature makes it undead - for the Tome and Studied at the
      // attack door and `talent-gates.mjs#targetFactsOf`'s type facts.
      types: [typeOf({ type: actor.type, system: s, race: actor.type === "character" ? (actor.items?.find?.(i => i.type === "race")?.name ?? null) : null })].filter(Boolean),
      laidBy: laidByMap((actor.effects ?? []).map(e => ({ statuses: [...(e.statuses ?? [])], flags: e.flags ?? {}, disabled: e.active === false }))),
      // Whose blood curses it is under (02 §7; D-1241): the Sovereigns' uuids, for `targetFactsOf`'s `cursedBy`.
      cursedBy: cursedBy((actor.effects ?? []).map(e => ({ flags: e.flags ?? {}, active: e.active !== false })))
    });
  }
  return out;
}

/**
 * **ROCKBITER'S ARMOR POINTS, NOW** (04: *While you carry a shield, your Armor
 * Points rise by 1 per rank against the first attack each round*; D-774): the
 * rise where the creature holds the talent and a shield (melded into a shape it
 * holds none, D-769), and its round's record carries no first attack yet. Out of a
 * fight there is no round, and every attack is the first (MY READING, for the
 * lead: the ruling every once-a-round thing here makes).
 *
 * @param {Actor} actor  the TARGET
 * @returns {number}
 */
export function firstAttackApOf(actor) {
  if (actor?.type !== "character") return 0;
  const shield = (actor.items ?? []).some(i => isEquippedShield(i)) && !(actor.shape && meldsGear(actor.shape.kind));
  const row = firstAttackFor(actor.takenTalents?.() ?? [], { shield });
  if (!row) return 0;
  const fight = actor.activeFight?.() ?? null;
  const combatant = fight ? (fight.getCombatantsByActor(actor)?.[0] ?? null) : null;
  if (!combatant) return row.ap;
  const round = combatant.getFlag("azeroth-rpg", "round") ?? {};
  const used = round.number === fight.round ? (round.once ?? []) : [];
  return used.includes(FIRST_ATTACK_MARK) ? 0 : row.ap;
}

/**
 * **A SPEED DROPPED BY AN EFFECT** (04's Shatter: *or whose Speed is otherwise
 * reduced*; D-775): an active effect on the creature carrying a change that lowers
 * `system.speed` - `effects/speed-drop.mjs`'s, an area's - read off the changes
 * themselves. A suit's own Speed cost is a part of the Speed and no effect.
 *
 * @param {Actor} actor
 * @returns {boolean}
 */
export function speedDroppedOf(actor) {
  return (actor?.effects ?? []).some(e => e.active !== false && (e.system?.changes ?? [])
    .some(c => c?.key === "system.speed" && (c.type ?? "add") === "add" && Number(c.value) < 0));
}

/**
 * The exposures standing on a creature (04's Reckless, D-772): each active
 * effect's flag, as `rules/class-talents.mjs#exposedBoonsOn` reads them.
 *
 * @param {Actor} actor
 * @returns {Array<{boons: number, ranged: boolean, source: string}>}
 */
/**
 * The side an attacker fights on (D-809): its combatant's in its own fight, else its
 * token's disposition - what a side-bound exposure is read against.
 *
 * @param {Actor} actor
 * @returns {"friendly"|"hostile"}
 */
function attackerSide(actor) {
  const fight = actor?.activeFight?.() ?? null;
  const combatant = fight?.getCombatantsByActor?.(actor)?.[0] ?? null;
  if (combatant?.side) return combatant.side;
  const token = actor?.isToken ? actor.token : actor?.getActiveTokens?.(false, true)?.[0] ?? null;
  return (token?.disposition ?? actor?.prototypeToken?.disposition) === CONST.TOKEN_DISPOSITIONS.FRIENDLY ? "friendly" : "hostile";
}

export function exposuresOf(actor) {
  const out = [];
  for (const effect of actor?.effects ?? []) {
    if (effect.active === false) continue;
    const raw = effect.flags?.["azeroth-rpg"]?.[EXPOSED_FLAG] ?? null;
    // A side, where only one side's attacks take it (14's Sell Them Out: *every creature
    // on his side takes Boon on attack Tests against it*; D-809).
    // And a namer, where only ONE creature's attacks take it (14's Named Quarry: *Its attack
    // Tests against that creature take Boon*; D-811).
    if (raw && typeof raw === "object") out.push({ boons: Number(raw.boons) || 0, ranged: raw.ranged === true, source: String(raw.source ?? ""),
      ...(raw.side === "friendly" || raw.side === "hostile" ? { side: raw.side } : {}),
      ...(typeof raw.by === "string" && raw.by ? { by: raw.by } : {}) });
  }
  return out;
}

/**
 * WHO IS ACTING, as plain data a card can carry beside who is aimed at
 * (D-724): `{sceneId, tokenId}`, or null.
 *
 * Taken where the targets are, at the click and before any dialog opens, so
 * a selection that moves while the dialog is up is not this roll's business
 * either. `rules/records.mjs#chooseSource` is the rule - a caller's own
 * source, a synthetic actor's own token, then exactly one controlled, one
 * token or one linked token on the viewed scene - and it answers null rather
 * than guess among five unlinked Kobolds, which core's speaker does not.
 *
 * @param {Actor} actor
 * @param {{sceneId?: string|null, tokenId?: string|null}|null} [given]  a caller's `spec.source`
 */
export function sourceOf(actor, given = null) {
  const own = actor?.isToken ? (actor.token ?? null) : null;
  const tokens = actor?.getActiveTokens?.(false, true) ?? [];
  return chooseSource({
    given,
    synthetic: own ? { sceneId: own.parent?.id ?? null, tokenId: own.id } : null,
    tokens: tokens.map(t => ({
      sceneId: t.parent?.id ?? null,
      tokenId: t.id,
      controlled: t.object?.controlled === true,
      linked: t.actorLink === true
    }))
  });
}

/**
 * Whether this actor has already taken a turn in the fight it is in, or null
 * where it is in none. `activeFight` is the actor's own encounter and not
 * whichever one the tracker is looking at (D-627).
 */
function actedFlagOf(actor) {
  const fight = actor?.activeFight?.() ?? null;
  const combatant = fight?.getCombatantsByActor?.(actor)?.[0] ?? null;
  if (!combatant) return null;
  return combatant.getFlag("azeroth-rpg", "acted") === true;
}

/**
 * How far apart two actors' tokens are, in feet, or null where either is not
 * on the viewed scene.
 *
 * **Between the nearest spaces they occupy, never between their centres, and
 * in three dimensions** (D-732, `canvas/footprints.mjs#feetApart`): a 3×3 boss's
 * token is convention on the map, 05 §Size says size does not change reach, and
 * a creature twenty feet up is twenty feet away.
 */
export function distanceBetween(a, b) {
  const from = a?.getActiveTokens?.(true)[0] ?? null;
  const to = b?.getActiveTokens?.(true)[0] ?? null;
  if (!from || !to || !canvas?.grid) return null;
  return feetApart(from, to);
}

/**
 * The enemies around the roller, as distances (06's Engaged). **Who is an enemy
 * is `rules/distance.mjs#countsAsEnemy`'s and the reading is
 * `canvas/engaged.mjs`'s** (D-732's review); it is re-exported here because the
 * attack door and the live batches have always imported it from this module.
 */
export { enemyDistances } from "../canvas/engaged.mjs";


/** The roller, as the pure rule wants it. */
/**
 * The Banes the roller's carried poisons and diseases lay on this Test (D12). Reads
 * the carriers off the actor's effects; the once-a-turn mark is spent by the roll
 * workflow after the die (`markFirstTestBane`), never here.
 */
function afflictionBanesFor(actor, { kind, skill = null, resilience = null, ability = null }) {
  const rows = [...(actor.effects ?? [])]
    .map(e => ({ id: e.id, aff: e.flags?.["azeroth-rpg"]?.[AFFLICTION_FLAG] }))
    .filter(r => r.aff?.kind);
  if (!rows.length) return null;
  const fight = actor.activeFight?.() ?? null;
  const found = afflictionBanes(rows, { kind, skill, resilience, ability, turnKey: turnKeyOf(fight), abilityOf: AZEROTH.skillAbility });
  return found.banes > 0 ? found : null;
}

function snapshotOf(actor, { kind, skill, targets, resilience = null, ability = null, heavy = false, rangeBand = null, engaged = false, range = null, cancelsBane = [], parry = false, gathering = false, against = null, facts = {} }) {
  const s = actor.system ?? {};
  // Poisoned stacks live on the effect (A1: "Poisoned X"); a bare status is one.
  const poisoned = actor.effects?.find?.(e => e.statuses?.has("poisoned"));
  // **WHICH TESTS A WORN GRANT SPEAKS OF** (08 §20, 2026-09-10). A Parry IS an
  // Attack Test (06 §6), so a thing granting a Boon on Attack Tests helps it -
  // and `parry` is the NARROWING, so a thing that names only the Parry helps
  // nothing else. `AZEROTH.grantTests` is the vocabulary and `grantsFor` fills
  // the bag; nothing else in this file has to know Parry exists.
  // **AND A GATHERING TEST** (03-PROFESSIONS; 08 §18's Gathering Signature): the profession roll a
  // gather, a harvest or a Disenchant makes, never a Craft Test, so a worn Boon on Gathering Tests
  // reaches it through the same automatic line and nothing else.
  const wornOn = parry ? [kind, "parry"] : gathering ? [kind, "gathering"] : [kind];
  const wornNames = bag => wornOn.flatMap(k => bag?.[k] ?? []);
  return {
    kind,
    skill,
    fatigue: s.fatigue ?? 0,
    statuses: [...(actor.statuses ?? [])],
    poisoned: poisoned ? (poisoned.getFlag?.("azeroth-rpg", "value") ?? 1) : 0,
    armorBanes: s.armorBanes ?? [],
    targetStatuses: targets[0]?.statuses ?? [],
    // Not for a hunter who sees through it (07 §15; D-1544): *cannot be invisible to you or hidden from you*.
    targetLesserInvisible: targets[0]?.lesserInvisible === true && !seesThrough(actor?.uuid ?? null, targets[0]?.revealTo ?? []),
    targetInvisible: targets[0]?.invisible === true && !seesThrough(actor?.uuid ?? null, targets[0]?.revealTo ?? []),
    invisible: invisibilityActive(actor.effects, game.time?.worldTime),
    targetMirrorImages: (targets[0]?.mirrorImageBanes??0)>0,
    // Scarlet Reckoning (D-912): the roller's factions against what the target wears.
    attackerBane: actor.attackerBanesAgainst?.(targets[0]?.attackerBane ?? []) ?? 0,
    lesserInvisible: facts.lesserInvisible === true,
    // 06: what the distance costs, where the tokens let it be measured (D-669).
    range,
    rangeBand,
    // How far the target is and what the weapon reaches, in words (D-716).
    // The pure rule decides whether the line is raised; this is the sentence
    // it carries, composed here because `rules/` holds no English.
    outOfReachNote: rangeBand?.warn === true
      ? game.i18n.format("AZEROTH.Modifier.OutOfReachAt", {
          distance: Math.round(rangeBand.distance ?? 0), reach: rangeBand.max ?? 0
        })
      : null,
    engaged,
    // A swarm's own state (13 §4, D-646): the roller's, so automatic.
    swarm: s.isSwarm === true,
    swarmThinned: s.thinned === true,
    // What is worn grants a Boon on this skill (08 §6, 2026-09-06): the items by name.
    gearBoons: kind === "skill" && skill ? (s.skillBoons?.[skill] ?? []) : [],
    // A spell of the roller's own grants a Boon on this skill against creatures it names (07 §17's Air of
    // Majesty, Read the Supplicant): whether the creature qualifies is the table's, so a judgement line.
    spellSkillBoons: kind === "skill" && skill ? (s.spellSkillBoons?.[skill] ?? []) : [],
    // A creature's own standing passive (14, D-691): the ability by name where
    // it Banes this skill, and the count where it names a KIND of Test.
    standingBanes: kind === "skill" && skill ? (s.skillBanes?.[skill] ?? []) : [],
    standingTestBoons: s.testBoons?.[kind] ?? 0,
    standingTestBanes: s.testBanes?.[kind] ?? 0,
    // D12: the Banes a carried poison or disease lays on this Test (named, automatic).
    afflictionBanes: afflictionBanesFor(actor, { kind, skill, resilience, ability }),
    // And what a thing being WORN grants on this kind of Test, by name (08 §20,
    // 2026-09-10). `system.grants` is `rules/grants.mjs#grantsFor`'s own output,
    // computed once on the model, so this is a read and never a second sum.
    // The PUBLIC names (D-1435): a line's label is the card's provenance, and a card is public,
    // so a hidden thing reads *an unidentified item* whoever rolls (`CharacterData` derives both).
    gearTestBoons: wornNames(s.grants?.public?.testBoonSources ?? s.grants?.testBoonSources),
    gearTestBanes: wornNames(s.grants?.public?.testBaneSources ?? s.grants?.testBaneSources),
    // What SOMEBODY ELSE laid on this Test (06 §6's Pummel, 08 §20's
    // Gorehowl; D-693). The Active Effect on the roller is the carrier and the
    // clock; `effects/banes.mjs#spendLaidBanes` deletes it after the die,
    // because *the next Casting Test it makes* is a count and not a span.
    // A Bane that spares one creature (04's Taunt and Judgement, D-772) is read
    // against the creature this Test is at.
    laidBanes: laidBanesOn(s.laidBaneRows ?? [], kind, { target: targets[0] ?? null, targets, resilience: resilience ?? null }),
    // **A BOON SOMEBODY ELSE LAID** (04's Blessing, D-772): the Bane's twin.
    // A Boon naming one Resilience reaches that Resilience's Test alone (08 §12's Chimaerok Heart Roast; D-2552).
    laidBoons: laidBoonsOn(s.laidBoonRows ?? [], kind, { resilience: resilience ?? null }),
    // **WHAT THE TALENTS GIVE AN ATTACK** (D-772), never a Parry (06 §6: not an
    // attack): Hammer of Wrath against a target below its share of Health,
    // Reckless on every attack, the Boon Follow Through promised the next one,
    // and what the target's own Reckless left it open to.
    ...(kind === "attack" && !parry ? attackTalentLines(actor, targets[0] ?? null, range, facts) : {}),
    // **A BOON A TALENT GIVES A CASTING TEST** (04's Twisted Faith: *Casting Tests
    // against a target dealt Shadow damage by you gain a Boon*; D-774).
    ...(kind === "casting" ? castingTalentLines(actor, targets[0] ?? null, kind, targets, facts.castSchool ?? null) : {}),
    // **THE ENGAGED BANE A TALENT TAKES OFF A CASTING TEST OF ITS SCHOOL** (04's Zealotry and its six kin; D-2636),
    // asked only where the caster was measured as Engaged, so a cast from a clear square says nothing about it.
    ...(kind === "casting" && engaged ? engagedCastingCancel(actor, facts.testSchool ?? null) : {}),
    // And 04's Insolence Repaid at rank 2 on a skill Test at the creature that missed (*your next Test of any kind
    // against that creature*), the one Boon named.
    // And 02's Lull Sign's calm out of a fight (*you have a Boon on **Persuasion** and **Deception** Tests against it*;
    // the Witch Hunter plan's wave 2a-B), off the calm this roller laid on the creature: both into the one named line.
    // And the Boon the door that opened the skill Test hands in (04's Field Notes on the Tome's learning Test; wave 4's
    // live run found it handed in and never drawn), named in the same line.
    ...(kind === "skill" ? skillTargetBoons(actor, targets[0] ?? null, skill, kind, facts.talentBoons ?? null) : {}),
    // The Banes a talent of whoever forced this Test lays on it (04's Vile
    // Concoction, D-773), as the door that opened it measured them.
    talentBanes: facts.talentBanes ?? null,
    // And the Boon one gives the creature resisting (04's Drawn Across: *A Boss makes the
    // Test with a Boon*; the Legacy branches' door 25), on a Resilience Test alone.
    ...(kind === "resilience" && facts.talentBoons?.boons > 0 ? { talentBoons: facts.talentBoons } : {}),
    // And the Boon the door that opened a profession Test hands in (04's Master Poisoner on 02's Poison Test, the
    // Rogue rework's fix pass): the live run found it handed in and never drawn, the Field Notes fault again.
    ...(kind === "profession" && facts.talentBoons?.boons > 0 ? { talentBoons: facts.talentBoons } : {}),
    // What an ALLY'S AURA gives this Test (02 §7's Aura of Resolve, D-755): the
    // flag on the effect the aura door laid, never a change, and never spent.
    // Named the way the effect is, *Aura of Resolve (Uther)*; the Resilience is
    // the door's own `resilience`, and a Resilience Test that names none makes
    // it the table's line. A Boon against a CONDITION (07's Hallowed Ground,
    // D-757) reaches a Test whose door says it resists that condition
    // (`against`), and is the table's line where the door says nothing.
    auraBoons: auraLine(auraBoonsOn(s.auraBoonRows ?? [], kind, resilience, against, { skill }), "boons"),
    // And what an AREA lays on this Test while the roller stands in it (07's
    // Insect Swarm, Rimebind; D-757): a flag, never spent, and the table's
    // line where only the table can say whether it holds (Crucible's metal).
    // A Bane naming its Resilience (04's Loa Drum, *Spirit Resilience Tests*; the
    // Legacy branches' door 20) is the door's `resilience`, as the aura Boon's is.
    auraBanes: auraLine(auraBanesOn(s.auraBaneRows ?? [], kind, resilience), "banes"),
    // The rungs that bear on this Test (10 §4, §5): the table's call, so judgement lines.
    // A bare ability Test reads its own ability, so 10's Bane on *Charisma
    // Tests* reaches a bare Charisma Test too (D-810's F4).
    corruption: corruptionLines(s.corruptionEffects, { kind, skill, skillAbility: skill ? (AZEROTH.skillAbility[skill] ?? null) : ability }),
    // A Heavy weapon below Strength 13 (08 §5): the roller's own state, automatic.
    heavy,
    // What a Signature takes back off this roll (08 §20, D-692). It rides on
    // the same `weaponEffects` object 08 §5's traits do, so the merge in
    // `actions.mjs` is the only place that had to know.
    cancelsBane,
    resilience
  };
}

/**
 * **THE BOONS A SKILL TEST TAKES AGAINST THE CREATURE IT IS AT**: 04's Insolence Repaid at rank 2 (*your next Test of any
 * kind against that creature*) and 02's Lull Sign's calm (`effects/witch-hunter-signs.mjs#lullBoons`), each named, in
 * the one `talentBoons` line. Nothing where neither holds.
 */
function skillTargetBoons(actor, target, skill, kind, given = null) {
  const names = [...(Number(given?.boons) > 0 ? (given.names ?? []) : [])];
  let boons = Number(given?.boons) > 0 ? Math.trunc(Number(given.boons)) : 0;
  if ((actor?.insolenceBoons?.(targetActorUuid(target), kind) ?? 0) > 0) {
    boons += 1;
    names.push(game.i18n.localize("AZEROTH.Sovereign.InsolenceName"));
  }
  const uuid = targetActorUuid(target);
  const lull = uuid ? lullBoons(actor, fromUuidSync(uuid), skill) : null;
  if (lull) {
    boons += lull.boons;
    names.push(...lull.names);
  }
  // 07 §14's False Friend: *While it is Charmed, you have a Boon on Persuasion and Deception Tests* against it.
  const friend = uuid ? falseFriendBoon(fromUuidSync(uuid)?.effects ?? [], actor?.uuid ?? null, skill) : null;
  if (friend) {
    boons += friend.boons;
    names.push(game.i18n.localize("AZEROTH.VcSpell.FalseFriend.Name"));
  }
  return boons > 0 ? { talentBoons: { boons, names } } : {};
}

/**
 * **WHOSE CREATURE A TARGET IS** (04's Insolence Repaid, keyed on the creature that missed; D-1292): the
 * snapshot's own `actorUuid` where `targetSnapshots` wrote one, else the token's actor or the world actor a
 * bare reference names. An attack door hands the dialog references without `actorUuid`, and the Boon read
 * `undefined` there, so a rank 1 promise was never drawn on the attack it was made for.
 */
function targetActorUuid(target) {
  if (!target) return null;
  if (typeof target.actorUuid === "string" && target.actorUuid) return target.actorUuid;
  const scene = (target.sceneId && game.scenes?.get(target.sceneId)) || canvas?.scene || null;
  const token = target.tokenId ? scene?.tokens?.get(target.tokenId) : null;
  return token?.actor?.uuid ?? (target.actorId ? game.actors?.get(target.actorId)?.uuid : null) ?? null;
}

/**
 * **THE LINES D-772's TALENTS PUT ON AN ATTACK**, as the modifier rule takes
 * them - each a fact the door read off the roller, the target or the next
 * attack's promise, so automatic and named:
 *
 * - `talentBoons`: 04's Hammer of Wrath, off the target's Health at the click;
 * - `reckless`: 04's Reckless on the roller's every attack;
 * - `nextAttackBoons`: the Boon Follow Through promised the next attack;
 * - `targetExposed`: what the TARGET's own Reckless left it open to.
 *
 * And D-773's, each measured by the attack door or read off the target:
 *
 * - `talentBoons` also carries Master Duellist's Boon where the door measured
 *   the one enemy Engaged as the target (`facts.engagedOne`);
 * - `talentCancels`: the Banes Careful Shot takes off a ranged attack;
 * - `packFlank`: 06 §5's flanking, measured for Pack Tactics;
 * - `targetDeterred`: what the target's own Deterrence lays on the attack;
 * - `opening`: 02's Opening, measured against the target.
 *
 * @param {Actor} actor
 * @param {object|null} target  the first target snapshot
 * @param {"melee"|"ranged"|null} range
 * @param {{engagedOne?: boolean, packFlank?: object|null, hidden?: boolean}} [facts]
 */
function attackTalentLines(actor, target, range, facts = {}) {
  const talents = actor?.takenTalents?.() ?? [];
  // **AND WHAT A LEGACY'S BOON GATES ON** (the Legacy branches' doors 15, 17, 18): the
  // target's conditions and kinds, what the user laid on it, the user's marks, what
  // the user wields - the actor's one fact-builder - and the blow's own way (Cursed
  // Prey's *Your melee attacks*).
  const legacy = actor?.gateFacts?.(target) ?? {};
  const wrath = targetBoonsWith(talents, {
    kind: "attack", health: target?.health ?? null,
    facts: { ...legacy, melee: range === "melee", ranged: range === "ranged", engagedOne: facts.engagedOne === true, riposte: facts.riposte === true, shadowDamaged: shadowDamagedBy(actor, target) }
  });
  const reckless = recklessFor(talents);
  // At a creature, the promises held to that creature as well (04's Overpower; D-1870); with none, the rest.
  const promiseKey = target?.tokenId ?? target?.actorId ?? null;
  const promised = (promiseKey ? actor?.pendingNextAttack?.({ targetKey: promiseKey, targetStatuses: target?.statuses ?? [] }) : actor?.pendingNextAttack?.({ targetStatuses: target?.statuses ?? [] })) ?? { boons: 0, live: [] };
  const cancels = cancelledBanesFor(talents, { range });
  // And the Sovereign's own on a weapon attack at it (04's The Crimson Throne), derived on its character.
  const deterred = [...(target?.deterred ?? []), ...(target?.sovDeterred ?? [])];
  const deterBanes = deterred.reduce((n, d) => n + (Number(d.banes) || 0), 0);
  const opening = target ? (actor?.openingState?.(target, { hidden: facts.hidden === true }) ?? null) : null;
  // A Boon the card's Use gave this attack (04's Fan of Knives at rank 2; door 26),
  // on the talent line with its name.
  const carded = Math.max(0, Math.trunc(Number(facts.cardBoons?.boons)) || 0);
  return {
    // And 04's Insolence Repaid (the Sovereign: *your next attack or spell against that creature ... takes a Boon*).
    talentBoons: ((ins) => ({ boons: wrath.boons + carded + ins, names: [...wrath.by, ...(carded ? (facts.cardBoons?.names ?? []) : []), ...(ins ? [game.i18n.localize("AZEROTH.Sovereign.InsolenceName")] : [])] }))(actor?.insolenceBoons?.(targetActorUuid(target), "attack") ?? 0),
    reckless: reckless ? { boons: reckless.boons, names: [reckless.name] } : null,
    nextAttackBoons: { boons: promised.boons, names: promised.live.filter(e => (e.boons ?? 0) > 0).map(e => e.name).filter(Boolean) },
    targetExposed: exposedBoonsOn(exposuresAgainst(target?.exposed ?? [], { side: attackerSide(actor), uuid: actor?.uuid ?? null }), { range }),
    talentCancels: cancels.ids.length ? { ids: cancels.ids, names: cancels.by } : null,
    packFlank: facts.packFlank?.names?.length ? { names: [...facts.packFlank.names] } : null,
    targetDeterred: deterBanes > 0 ? { banes: deterBanes, names: [...new Set(deterred.map(d => d.source).filter(Boolean))].sort() } : null,
    opening: opening?.applies ? { boons: 1, names: [game.i18n.localize("AZEROTH.Opening.Feature"), ...(opening.by ?? [])] } : null
  };
}

/**
 * **WHETHER THIS ROLLER HAS DEALT THE TARGET SHADOW DAMAGE** (04's Twisted Faith,
 * D-774): the roller's own `damaged` map, keyed by the target's token (else its
 * actor) and the type, as `effects/after-blow.mjs#markDamaged` writes it - this
 * fight's, cleared with the fight's flags. Nothing measured is not dealt.
 *
 * @param {Actor} actor
 * @param {object|null} target  a target snapshot
 */
function shadowDamagedBy(actor, target) {
  const key = target?.tokenId ?? target?.actorId ?? null;
  if (!key) return false;
  const fight = actor?.activeFight?.() ?? null;
  const combatant = fight?.getCombatantsByActor?.(actor)?.[0] ?? null;
  return combatant?.getFlag?.("azeroth-rpg", "damaged")?.[damagedTypeKey(key, "shadow")] === true;
}

/**
 * The Boon a talent gives a Casting Test against this target (04's Twisted Faith,
 * D-774), as the modifier rule takes it: an automatic line, named.
 *
 * @param {Actor} actor
 * @param {object|null} target
 */
function castingTalentLines(actor, target, kind, targets = [target], school = null) {
  const talents = actor?.takenTalents?.() ?? [];
  // And 04's Shatter (*Your spells gain a Boon against a target that is Entangled
  // or Slowed, or whose Speed is otherwise reduced*; D-775) on the same line.
  const faith = targetBoonsWith(talents, {
    kind, health: target?.health ?? null,
    facts: { shadowDamaged: shadowDamagedBy(actor, target), slowedTarget: speedReducedFact({ statuses: target?.statuses ?? [], speedDropped: target?.speedDropped === true }) }
  });
  // **A BOON ON EVERY CASTING TEST** (04's Demonic Knowledge at rank 2: *while you
  // control a Bound Demon*; Icy Veins' state; D-775), and **07's ARCHMAGE** (*a Boon
  // for each spell you are sustaining, to a maximum of three*; 04's Archmage: *four
  // Boons rather than three*), built with the talent, while its laid effect stands.
  const every = castingBoonsFor(talents, {
    // 04's Master of the Weave (the class talent audit, D-1890: *While you Sustain three or more effects*).
    facts: { boundDemon: boundOf(actor, "demon").length > 0, sustainingThree: (actor?.getFlag?.("azeroth-rpg", "sustaining") ?? []).length >= 3 },
    states: veinsStates(flaggedEffects(actor, VEINS_FLAG).map(r => r.flag)),
    // The spell's own school, for a state whose Boon names schools (07's Celestial Alignment; D-2534).
    school
  });
  const archmage = archmageBoons({
    standing: (actor?.effects ?? []).some(e => e.active !== false && e.getFlag?.("azeroth-rpg", "identifier") === ARCHMAGE.identifier),
    sustaining: (actor?.getFlag?.("azeroth-rpg", "sustaining") ?? []).length
  }, talents);
  // And 04's Insolence Repaid (the Sovereign): a spell at the creature that missed takes the Boon.
  const ins = actor?.insolenceBoons?.(targetActorUuid(target), kind) ?? 0;
  const boons = faith.boons + every.boons + archmage.boons + ins;
  const names = [...faith.by, ...every.by, ...(archmage.boons > 0 ? [game.i18n.localize("AZEROTH.Archmage.Label"), ...archmage.by] : []), ...(ins ? [game.i18n.localize("AZEROTH.Sovereign.InsolenceName")] : [])];
  // **02 §7's WITHERING CONTEMPT ON THE CASTING TEST** (*A Casting Test for a spell that targets you takes a
  // Bane*): each target's own feature, automatic and named - every creature the spell targets, never the
  // first alone (the review's N7; MY READING: a Bane for each targeted creature that holds it).
  const cast = (targets ?? []).filter(Boolean).flatMap(row => row?.castDeterred ?? []);
  const castBanes = cast.reduce((n, d) => n + (Number(d.banes) || 0), 0);
  return {
    ...(boons > 0 ? { talentBoons: { boons, names } } : {}),
    ...(castBanes > 0 ? { targetCastBanes: { banes: castBanes, names: [...new Set(cast.map(d => d.source).filter(Boolean))].sort() } } : {})
  };
}

/** The `talentCancels` a Casting Test of this school takes from the caster's talents (D-2636), or nothing. */
function engagedCastingCancel(actor, school) {
  const held = castsEngagedFor(actor?.takenTalents?.() ?? [], school);
  return held.ids.length ? { talentCancels: { ids: held.ids, names: held.by } } : {};
}

/**
 * An aura's Boons (D-755) or an area's Banes (D-757) as the modifier rule takes
 * them: the count under `key` ("boons" or "banes"), and each source named as
 * its effect is (`AZEROTH.Aura.EffectName`). The rule is pure and holds no
 * English; the names are composed here, once for both (the final review).
 *
 * @param {{sources: object[], judged: {sources: object[]}}} on  `auraBoonsOn` or `auraBanesOn`
 * @param {"boons"|"banes"} key
 */
function auraLine(on, key) {
  const name = ({ source, owner, condition }) => {
    const label = owner ? game.i18n.format("AZEROTH.Aura.EffectName", { source, owner }) : source;
    return condition ? game.i18n.format("AZEROTH.Aura.ConditionalSource", { source: label, condition: game.i18n.localize(condition) }) : label;
  };
  return {
    [key]: on[key],
    names: on.sources.map(name).filter(Boolean),
    judged: { [key]: on.judged[key], names: on.judged.sources.map(name).filter(Boolean) }
  };
}

/**
 * Everything the dialog and the no-dialog path share.
 * @param {Actor} actor
 * @param {object} spec  { kind, skill, dc, location, modifiers, targets }
 */
export function prepareRoll(actor, given) {
  // A variant that names its own roller (the Medicine Test's Healer select, D12) is
  // prepared for THAT creature: its Fatigue, its conditions, its Banes.
  actor = withAttackMode(given, given?.mode ?? null).actor ?? actor;
  // **ONE WAY OF STRIKING AT A TIME** (D-731). A weapon that may be struck in
  // the hand or thrown carries a variant per way; everything below reads the
  // chosen one, so the lines, the modifiers and the preview are one blow.
  const spec = withAttackMode(given, given?.mode ?? null);
  const test = spec.testProfile ? {...spec,...spec.testProfile,kind:"attack"} : spec;
  const targets = spec.targets ?? targetSnapshots();
  // And who is acting, beside who is aimed at and before `DialogV2.wait`
  // (D-724): both the dialog and a skipped one carry this into the workflow.
  const source = sourceOf(actor, spec.source ?? null);
  const situational = situationalModifiers({ ...snapshotOf(actor, {
    kind: test.kind, skill: spec.skill ?? null, targets, resilience: spec.resilience ?? null,
    // A bare ability Test names its ability and no skill (05 §1, D-810's F4).
    ability: test.kind === "skill" && !spec.skill ? (spec.ability ?? null) : null,
    heavy: test.heavyBane === true,
    // 06's reach and range (D-669): measured at the door and passed through.
    range: test.rangeKind ?? null, rangeBand: test.rangeBand ?? null, engaged: test.engaged === true,
    // 08 §20 (D-692): the Banes an equipped Signature cancels on this roll.
    cancelsBane: test.weaponEffects?.cancelsBane ?? [],
    // 06 §6: this Attack Test is a Parry, so a worn Boon that names the Parry
    // reaches it as well as one that names Attack Tests.
    parry: spec.parry === true,
    // A Gathering Test (03-PROFESSIONS), so a worn Boon on Gathering Tests reaches it (08 §18).
    gathering: spec.gathering === true,
    // The conditions this Resilience Test resists, where its door knows them
    // (a spell card's Resist, an area's Test; D-757), else null.
    against: Array.isArray(spec.against) ? spec.against : null,
    // **WHAT THE DOOR MEASURED FOR THE TALENTS** (D-773): the one enemy Engaged
    // as the target (Master Duellist), Pack Tactics' flanking, whether the roller
    // is hidden now (Cheap Shot's Opening), and a talent's Banes on this Test.
    facts: {
      // The school of the spell a Casting Test is for, where the door names a spell (D-2534).
      castSchool: test.kind === "casting" ? (spec.spell?.system?.school ?? null) : null,
      // And the school a talent's Engaged line reads, a class feature's Casting Test included (D-2636).
      testSchool: test.kind === "casting" ? castingTestSchool({ spell: spec.spell, item: spec.item }) : null,
      lesserInvisible: lesserInvisibilityActive(actor.effects, actor.uuid, game.time?.worldTime) && isHiddenFor(actor, source),
      engagedOne: test.engagedOne === true,
      // 06 §7's Riposte (04's Combat Reflexes' Boon at rank 2; the class talent audit, D-1882).
      riposte: test.riposte === true || spec.riposte === true,
      packFlank: test.packFlank ?? null,
      hidden: test.kind === "attack" && isHiddenFor(actor, source),
      talentBanes: spec.talentBanes?.banes > 0 ? spec.talentBanes : null,
      talentBoons: spec.talentBoons?.boons > 0 ? spec.talentBoons : null,
      // The Boon a card's Use gives each of its attacks (04's Fan of Knives; the
      // Legacy branches' door 26).
      cardBoons: spec.cardBoons?.boons > 0 ? spec.cardBoons : null
    }
  }), untrained: untrainedForRoll(actor, test) });
  const equipment = equipmentModifiers({
    actor,rangeKind:test.rangeKind??spec.rangeKind??null,
    items: dispersionFor(actor) ? [] : actor.items ?? [], effects: actor.effects ?? [], kind: test.kind,
    skill: spec.skill ?? null,
    ability: test.ability ?? AZEROTH.skillAbility?.[spec.skill] ?? AZEROTH.resilienceAbility?.[spec.resilience] ?? null,
    resilience: spec.resilience ?? null, now: game.time?.worldTime
  });
  situational.automatic.push(...equipment.automatic);
  situational.judgement.push(...equipment.judgement);
  // **WELL FED** (D-1922; the plan's M9): *"Well Fed: +1 SL"*, ticked, on every Test the roller
  // makes while it holds the carrier. It counts no Boon, Bane or modifier: the roll adds it to the
  // SL after the die (`AzerothRoll#outcome`), and an unticked line is the roller's choice.
  const fed = wellFedLine(actor.effects ?? []);
  if (fed) situational.automatic.push({ id: fed.key, label: fed.label, name: "", boons: 0, banes: 0, modifier: 0, checked: true, sl: fed.sl });
  // **THE WITCH HUNTER'S BREWS** (02's Field Brews: *you take −1 on every Test for each point* of overdose; 08 §12's
  // Boons): overdose is the roller's own state, automatic and ticked, on every Test; a brew's Boon is ticked where it
  // names the Test and a judgement line where what the Test is FOR is the table's (`witch-hunter-standing.mjs#brewLines`).
  if (actor?.type === "character") {
    for (const line of brewLines({
      effects: actor.effects ?? [], conMod: actor.system?.abilities?.con?.mod ?? 0,
      seasonedBlood: actor.talentRanks?.(SEASONED_BLOOD) ?? 0, refinedDecoctions: actor.talentRanks?.(REFINED_DECOCTIONS) ?? 0,
      kind: test.kind, skill: spec.skill ?? null, resilience: spec.resilience ?? null, parry: spec.parry === true
    })) (line.checked ? situational.automatic : situational.judgement).push(line);
  }
  // **A BOON AGAINST A TYPE** (08 §6's Blessed (Lesser), *Boon on attacks against the undead*; 08 §12's Elixir of
  // Demonslaying, *A Boon on Attack Tests against demons*; the Witch Hunter plan's Finding 2, wave 2c): through the one
  // type gate, ticked where the first target is of the type, unticked where its type could not be read
  // (`rules/type-boons.mjs#typeBoonLines`).
  for (const line of typeBoonLines({
    kind: test.kind, parry: spec.parry === true,
    weaponTraits: test.weaponId ? [...(actor.items?.get?.(test.weaponId)?.system?.traits ?? [])] : [],
    draughts: utilityCapability(actor.effects ?? [], DEMONSLAYING, game.time?.worldTime ?? null) ? [DEMONSLAYING] : [],
    target: targets[0] ?? null
  })) (line.checked ? situational.automatic : situational.judgement).push(line);
  // **WHAT AN ENCHANTMENT GIVES A TEST** (08 §5's Balanced, Hushed, Shadowed, Gleaming, Buoyant and Quilted;
  // `rules/enchantments.mjs#enchantmentLines`): a Boon each, ticked where the sheet knows it bears. An unidentified
  // thing's line says so and no more (D-1435).
  for (const { item, ...line } of enchantmentLines({
    kind: test.kind, skill: spec.skill ?? null, resilience: spec.resilience ?? null, school: spec.againstSchool ?? null,
    parry: spec.parry === true, weapon: test.weaponId ? (actor.items?.get?.(test.weaponId) ?? null) : null,
    equipped: test.kind === "skill" || test.kind === "resilience" ? equippedEnchantments(actor) : []
  })) {
    if (item && cardName(item) !== item.name) line.name = unidentifiedSource();
    (line.checked ? situational.automatic : situational.judgement).push(line);
  }
  // **A DRINK'S BOON ON A NAMED SKILL** (08 section 12's Catseye Elixir and the three Detect elixirs; D-2552):
  // ticked where the roll's own facts read the gate (the first target's type and distance, its lesser
  // invisibility), unticked where the gate is the table's (D2 section 12), and no line where the facts say
  // the gate fails (`rules/consumable-boons.mjs#consumableBoonLines`).
  if (test.kind === "skill" && spec.skill) {
    const first = targets[0] ?? null;
    for (const line of consumableBoonLines({
      effects: actor.effects ?? [], kind: test.kind, skill: spec.skill, target: first,
      feet: first ? distanceBetween(actor, targetActorOf(first)) : null
    })) (line.checked ? situational.automatic : situational.judgement).push(line);
  }
  for (const partner of symbiosisSkillPartners(actor, { kind: test.kind, skill: spec.skill, source })) {
    situational.automatic.push({
      id: `symbiosis-${partner.uuid}`, label: "AZEROTH.Symbiosis.SkillBoon",
      name: partner.name, boons: 1, banes: 0, modifier: 0, checked: true
    });
  }
  // **07 §15's NETHER SNARE** (*Banish and Soulchains against it gain a Boon*; D-1550): an automatic line on the
  // Casting Test of either spell at a snared creature, whoever casts it.
  if (test.kind === "casting" && snareBoon(targets[0]?.netherSnared ?? null, spec.spell?.system?.identifier ?? null)) {
    situational.automatic.push({
      id: "nether-snare", label: "AZEROTH.DhSpell.Snare.Boon",
      name: targets[0]?.netherSnared?.source ?? "", boons: 1, banes: 0, modifier: 0, checked: true
    });
  }
  // **A BANE A TALENT TAKES OFF IS SAID WITH ITS NAME** (04's Careful Shot,
  // D-773): the pure rule raises the warning's key; the names are composed here.
  if (situational.warnings.includes(TALENT_CANCELLED)) {
    const held = actor?.takenTalents?.() ?? [];
    const by = test.kind === "casting"
      ? castsEngagedFor(held, castingTestSchool({ spell: spec.spell, item: spec.item })).by
      : cancelledBanesFor(held, { range: test.rangeKind ?? null }).by;
    situational.warnings = situational.warnings.map(w => (w === TALENT_CANCELLED ? game.i18n.format(TALENT_CANCELLED, { names: by.join(", ") }) : w));
  }
  const target = targets[0] ?? null;
  // 07 §2: a spell aimed at an area, at an ally or at nothing rolls against 10 + 2 a tier, never
  // the Defense of a creature that happens to be targeted (D-892; `spellAimsAtTier`).
  const usesDefense = (spec.kind === "attack" || (spec.kind === "casting" && !spellAimsAtTier(actor, spec.spell, target))) && target?.defense != null;
  // **EACH TARGET ON ITS OWN NUMBER** (O-301; the lead: *"o301 - each target needs to be rolled
  // against it's defense or make it's own resilence test if relevant."*): a spell at two or more
  // creatures, not an area, with no DC of its own, lists every target's number and hands the cast
  // no single DC, so `castSpell` reads the one total against each (`canvas/engaged.mjs#eachTargetFor`).
  const eachTarget = test.kind === "casting" ? eachTargetFor(actor, spec.spell, targets, { given: spec.dc ?? null }) : null;
  let dc, dcSource;
  if (eachTarget) { dc = null; dcSource = "each"; }
  // A DC the rule fixes (08 §4's Identify, by quality) is drawn read-only and said so (`dcLocked`).
  else if (spec.dc != null) { dc = spec.dc; dcSource = spec.dcLocked === true ? (test.kind === "profession" ? "work" : "ruled") : "given"; }
  // The Aspect of the Monkey's +1 against a melee attack (the Ranger rework), named in the DC's source.
  else if (usesDefense && spec.kind === "attack" && test.rangeKind === "melee" && Number(target.meleeDefense) > 0) {
    dc = target.defense + Number(target.meleeDefense); dcSource = "defenseAspect";
  }
  else if (usesDefense) { dc = target.defense; dcSource = "defense"; }
  else if (spec.fallbackDC != null) { dc = spec.fallbackDC; dcSource = spec.fallbackSource ?? "given"; }
  else { dc = standardDC(actor.system?.tier ?? 1); dcSource = "standard"; }
  // The pool a called shot pays from: the roller's own, or - a companion whose owner
  // holds 04's Shared Quarry - the owner's Quarry (D-779; `AzerothActor#momentumPayer`).
  const calledPayer = actor.momentumPayer?.({ amount: AZEROTH.CALLED_SHOT_MOMENTUM }) ?? null;
  const momentum = calledPayer?.pool ?? (actor.system?.momenta ?? []).find(p => paysByKind(p?.name, "maneuver")) ?? null;
  // The called shot's price: 06 §7's 2, or what Runic Discipline sets (02 §7, run F2).
  const calledShotCost = calledPayer?.price ?? AZEROTH.CALLED_SHOT_MOMENTUM;
  // D-613: the passives that could bear on this roll. One with a Boon or
  // Bane of its own joins the Situational lines, unchecked; the rest are
  // notes. Taken talents that speak of a Boon or Bane are notes as well.
  const reminders = featureReminders(
    (actor.items ?? []).filter(i => i.type === "feature").map(i => ({ name: i.name, reminder: i.system?.reminder ?? null })),
    (actor.items ?? []).filter(i => i.type === "talent").map(i => ({ name: i.name, taken: i.system?.taken ?? 0, effect: i.system?.effect ?? "" })),
    test.kind ?? "skill",
    { skill: spec.skill ?? null }
  );
  situational.judgement.push(...reminders.lines);
  // **04's SILVER TONGUE AND COURT GUISE** (stage 3A of the Chromatic Champion plan): a Boon
  // on the Champion's own Deception or Persuasion while a Court Guise is worn (the lead,
  // 2026-11-08: *"only work with the court guise"* - never the mortal guise), and a Bane on
  // an Arcana or Investigation Test at a creature wearing a Court Guise - automatic lines, named.
  if (test.kind === "skill" && spec.skill) {
    const tongue = silverTongueFor(actor.takenTalents?.() ?? [], { skill: spec.skill, courtGuise: wearsCourtGuise(actor) }, talentEffect);
    if (tongue) situational.automatic.push({ id: "silver-tongue", label: "AZEROTH.SilverTongue.Line", name: tongue.name, boons: tongue.boons, banes: 0, modifier: 0, checked: true });
    const guisedTarget = (targets ?? []).some(t => wearsCourtGuise(targetActorOf(t)));
    const guiseBanes = courtGuiseBanes({ skill: spec.skill, targetGuised: guisedTarget });
    if (guiseBanes) situational.automatic.push({ id: "court-guise", label: "AZEROTH.CourtGuise.Line", name: "", boons: 0, banes: guiseBanes, modifier: 0, checked: true });
  }
  // **04's NIGHT EYES AND UNBOWED** (the Witch Hunter plan's wave 2b): *In dim light or darkness, you have a Boon on
  // **Stealth** Tests*; *a Boon on Resilience Tests against being knocked **Prone** or moved* - the table's lines,
  // unticked (D2 §12: the light, and what a Test is against). A Resist the card says moves or knocks Prone already
  // carries Unbowed's Boon as an automatic line (`effects/witch-hunter-tome.mjs#resistLinesFor`), so no second line.
  {
    const unbowedNamed = (spec.talentBoons?.names ?? []).includes(UNBOWED.name);
    situational.judgement.push(...whDialogLines({ kind: test.kind ?? "skill", skill: spec.skill ?? null,
      nightEyes: whRankOfItems(actor.items ?? [], NIGHT_EYES.identifier), unbowed: unbowedNamed ? 0 : whRankOfItems(actor.items ?? [], UNBOWED.identifier) }));
    // **04's IRON STOMACH** (*a Boon on Body Resilience Tests; at rank 2 on Spirit Resilience Tests too*): automatic, named.
    if (test.kind === "resilience") {
      const stomach = ironStomachBoons({ rank: whRankOfItems(actor.items ?? [], IRON_STOMACH.identifier), resilience: spec.resilience ?? null });
      if (stomach > 0) situational.automatic.push({ id: "iron-stomach", label: "AZEROTH.WhTalent.IronStomach.Line", name: IRON_STOMACH.name, boons: stomach, banes: 0, modifier: 0, checked: true });
    }
  }
  // **07 §14's LIDLESS WATCH** (*You have a Boon on Tests to notice a creature that is hiding*; VC-C2): a Perception
  // Test while the spell stands, unticked - whether this Test is to notice a hidden creature is the table's (D2 §12).
  {
    const lidless = lidlessLine([...(actor.effects ?? [])], { kind: test.kind ?? "skill", skill: spec.skill ?? null });
    if (lidless) situational.judgement.push({ ...lidless, label: "AZEROTH.VcSpell.Lidless.Line" });
  }
  // **04's DEAD ZONE** (*An enemy within 10 feet of you makes its Casting Tests with a Bane*; agent SB-B): an
  // automatic line on the caster's own dialog, read off the board (`effects/spellbreaker-talents.mjs#deadZoneLine`).
  if (test.kind === "casting") {
    const zone = deadZoneLine(actor, feetApart);
    if (zone) situational.automatic.push({ ...zone, label: "AZEROTH.SbTalent.DeadZone.Line" });
  }
  // **02's BLESSING OF KINGS** is a row of the Test's own modifiers (`workflows.mjs#resilienceModifiers`, the
  // cleanup's review), so it reaches every Resilience Test from one place and is never a second line here.
  // **04's WEIGHT OF AGES** (*A creature you have Slowed takes a Bane on Attack Tests against
  // you. At rank 2 the Bane applies to its Attack Tests against anyone*; stage 3B): read off
  // who laid the attacker's Slowed, an automatic line, named.
  if (test.kind === "attack" && typeof actor.weightOfAgesLayers === "function") {
    const weight = weightOfAgesBanes(actor.weightOfAgesLayers(), { targetUuids: (targets ?? []).map(t => targetActorOf(t)?.uuid).filter(Boolean) });
    if (weight.banes) situational.automatic.push({ id: "weight-of-ages", label: "AZEROTH.WeightOfAges.Line", name: weight.names.join(", "), boons: 0, banes: weight.banes, modifier: 0, checked: true });
  }
  // **04's CALL TO COMBAT** (*your **Worthy Foe** takes a Bane per rank on attacks against anyone but you*): read
  // off the mark the Soulwarden laid on the roller (`effects/soulwarden-talents.mjs#callToCombatLine`), never a Parry.
  if (test.kind === "attack" && spec.parry !== true) {
    const call = callToCombatLine(actor, (targets ?? []).map(t => targetActorOf(t)?.uuid).filter(Boolean));
    if (call) situational.automatic.push(call);
  }
  situational.judgement.push(...militiaDrillChoice(actor.getFlag?.('azeroth-rpg', MILITIA_DRILL_FLAG), test.kind));
  situational.judgement.push(...signatureSkillChoices({kind:test.kind,skill:spec.skill,
    signatures:actor.system?.signatureEffects?.scalingHitDamage??[]}));
  situational.judgement.push(...signatureHiddenChoices({...spec,kind:test.kind,
    targets:spec.targets??(spec.target?[spec.target]:[]),signatures:actor.system?.signatureEffects?.scalingHitDamage??[]}));
  // **THE RANGER'S ASPECTS** (02's Aspect of the Beast; 04's Steady Aim and Longshot clauses; the Ranger rework).
  applyRangerLines(situational, rangerDialogLines(actor, { kind: test.kind ?? null, skill: spec.skill ?? null,
    rangeKind: test.rangeKind ?? null, parry: spec.parry === true, resilience: spec.resilience ?? null,
    boonNames: spec.talentBoons?.names ?? [] }));
  // **THE OPENING, MEASURED** (02 §7, D-773): where the door found the target
  // under it, the line is automatic and named, and the feature's own reminder -
  // the table's line - is not raised beside it to be ticked twice.
  if (situational.automatic.some(l => l.id === "opening")) {
    situational.judgement = situational.judgement.filter(l => l.id !== "feature-opening");
  }
  return {
    targets,
    calledShotCost,
    provisionTestIds: drinkTestBenefits(actor.effects??[],{kind:test.kind,resilience:spec.resilience??null}).map(e=>e.id??e._id),
    equipmentTestIds: pendingEquipmentTest(actor.effects ?? [], {
      kind: test.kind, ability: test.ability ?? AZEROTH.skillAbility?.[spec.skill] ?? null,
      now: game.time?.worldTime
    }),
    source,
    extraWeapons: spec.extraWeapons ?? null,
    // The way this blow is struck, where the weapon offers a choice (D-731).
    mode: spec.modes ? (spec.mode ?? null) : null,
    situational,
    reminders: reminders.notes,
    dc,
    dcSource,
    dcLocked: spec.dcLocked === true && !eachTarget,
    // Every target's number where each is judged on its own (O-301), else null.
    eachTarget,
    momentum,
    casting: spec.casting ?? null,
    location: spec.kind === "attack" ? (spec.location ?? "body") : null,
    // 04's Heavy Hand (D-772): the Head's modifier, where a talent changes it,
    // so the preview folds the called shot in as the roll will.
    headModifier: spec.kind === "attack" ? calledShotFor(actor?.takenTalents?.() ?? []).headModifier : null,
    // What the blow will deal and what it will meet (06 §4). The location is
    // the one the dialog opens on; a called shot changes which Armor Points
    // answer and the card is where that lands.
    damageLine: describeDamage(spec.damage ?? null, targets[0] ?? null, { location: spec.location ?? "body" }),
    // What a talent adds to the damage, per rank (04, D-711 phase 2). The door
    // decided which rows could apply and which facts hold; this only carries
    // them, so a skipped dialog takes the same auto-checked set.
    damageLines: [...(spec.damageLines ?? []), ...npcBackstabLines(actor, spec)],
    // **FINISHER** (02 §7, the lead's item 11): *spend all your Combo Points
    // and add that many to the damage of one attack.* A checkbox on the
    // attack's own dialog, because the spending and the blow are one act - as
    // a Use button it spent the pool onto a card of its own and the attack it
    // belonged to never saw the points. It comes UNCHECKED: how many points a
    // blow is worth is the player's call and never the tool's.
    finisher: finisherOffer(actor, spec, targets[0] ?? null),
    // **WHAT A TALENT SPENDS AS PART OF THIS ATTACK** (04, D-770; the lead:
    // *"Lines on attack dialog"*): Mangle, Rip, Feral Charge and their kin, the
    // Finisher's shape - unticked, priced, greyed with the reason in words.
    riders: riderOffer(actor, spec, targets[0] ?? null),
    // **WHAT A TALENT'S COUNTER OR CHARGE BUYS ON THIS ROLL** (D-774): Inner
    // Focus's free Mana, Lava Burst's Ward ignored, Static Charge's tier - the
    // door's offer as it stood when the dialog opened; the workflow judges the
    // ticked ones again.
    talentLines: Array.isArray(spec.talentLineOffer) ? spec.talentLineOffer : []
  };
}

/**
 * The rider lines this blow offers (D-770), as the actor reads them now
 * (`AzerothActor#riderLines`), or none.
 *
 * **On every attack that is an attack**: the Finisher's gate is narrower
 * because 02 says *one attack*, while 04 says *as part of an attack*, which an
 * off-hand blow, an Opportunity Attack and a Riposte all are. A Parry is not an
 * attack (06 §6), a maneuver's Opposed Test deals no blow (06 §7's Disarm), and
 * the second roll of an Extra Attack opens no dialog - its rider was paid with
 * the first (`actions.mjs#secondRollOverrides`).
 */
function riderOffer(actor, spec, target = null) {
  if (spec.kind !== "attack" || spec.damage == null || spec.parry === true) return [];
  // A rider that needs the Opening (04's Garrote, D-773) is drawn where the
  // target is measured under it, left to the table where nothing was measured,
  // and not drawn where it is measured not to be.
  const opening = openingGate(actor?.openingState?.(target, { hidden: isHiddenFor(actor, spec.source) }) ?? null, target);
  // The blow's OWN way off its strike record - a throw is `thrown`, where the
  // variant's range kind says `ranged` - so a rider *as part of an attack with a
  // Thrown weapon* rides a throw alone (04's Storm Bolt; the Legacy branches' B1);
  // and the target, for a rider made free against it (Cursed Prey, door 17).
  // An unarmed strike draws no Demon Hunter weapon rider (the review's M3; `rules/unarmed.mjs` decides).
  return actor?.riderLines?.({ weapon: spec.strike?.rangeKind ?? spec.rangeKind ?? null, opening, target, unarmed: isUnarmedStrike(spec.strike), effects: spec.weaponEffects ?? null }) ?? [];
}

/**
 * The Finisher offer, or null where there is nothing to spend.
 *
 * **Not on an off-hand blow, a Parry or the second roll of an Extra Attack**:
 * 02 says *one attack*, and each of those three is either not the attack that
 * bought the Half-Action or not an attack at all. `budget: "none"` covers the
 * Parry and the second roll, which is the same door D-704 already used.
 *
 * **WITH THE TALENTS LAID OVER IT** (D-773), read off their `mod("Finisher")`
 * patches through `rules/class-talents.mjs#finisherOffer`: Death Mark against
 * the target it named spends nothing and counts five, and Rupture offers its
 * Bleeding in place of the added damage.
 */
function finisherOffer(actor, spec, target = null) {
  if (spec.kind !== "attack" || spec.damage == null) return null;
  if (spec.offHand === true || spec.parry === true) return null;
  if (spec.budget === "none" || spec.budget === "reaction") return null;
  // **WHOSE FINISHER** (04's Supercharge: *Your Finisher class feature may be spent
  // on an attack one of your constructs makes*; the Legacy branches' door 6): the
  // striker's, or - a construct's blow - its tinker's (`AzerothActor#finisherPayer`,
  // which `rollTest`'s payment reads too), with the tinker's talents laid over it.
  const payer = actor?.finisherPayer?.() ?? actor;
  if (!(payer?.items ?? []).some(i => i.type === "feature" && i.name === "Finisher")) return null;
  const pool = (payer.system?.momenta ?? []).find(p => p.name === "comboPoints") ?? null;
  // Death Mark once a round (B15, D-1880): spent where the round's record holds it.
  const markFight = payer.activeFight?.() ?? null;
  const markRound = markFight ? (markFight.getCombatantsByActor?.(payer)?.[0]?.getFlag?.("azeroth-rpg", "round") ?? null) : null;
  const marked = namesTarget(payer.getFlag?.("azeroth-rpg", DEATH_MARK_FLAG) ?? null, target)
    && !roundHolds(markRound, markFight?.round ?? 0, DEATH_MARK_ROUND);
  // **ONE LINE A FINISHER OF THE TABLE** (02: *spend all your Combo Points on one finisher you know*; 0.20.0): every
  // line drawn, the unknown and the pointless greyed in words, so the offer stands even at 0 Combo Points.
  const options = finisherOptionsFor(payer.takenTalents?.() ?? []);
  const known = finishersKnown({ features: (payer.items ?? []).filter(i => i.type === "feature").map(i => i.name), talents: (payer.takenTalents?.() ?? []).map(t => t.identifier) });
  const value = Math.max(0, Math.trunc(Number(pool?.value)) || 0);
  const offer = finisherOfferOf(pool, options, { marked }) ?? { value, max: Math.max(value, Math.trunc(Number(pool?.max)) || 0), spends: 0, counts: 0, free: null, bleeding: options.bleeding ?? null, shackle: options.shackle ?? null, back: options.back ?? null };
  return { ...offer, lines: finisherLines(pool, known, { mark: options.mark, marked }) };
}

// The Damage lines the roller left ticked, summed, with their names, are
// `rules/talent-effects.mjs#damageChosen`: a class feature that opens no dialog
// counts them through the same function (D-768).

/**
 * The Damage row as the dialog prints it: *Damage 4 Fire · vs Ward 1*,
 * *Damage 6 Physical · vs AP 3 (− Pierce 2)*.
 *
 * The rule is pure and hands back keys and numbers; the words are here
 * (CLAUDE.md §11).
 */
function damageRow(described) {
  if (!described) return null;
  const type = game.i18n.localize(AZEROTH.damageTypes[described.type] ?? described.type);
  const against = described.against;
  let note = null;
  if (against?.kind === "ward") {
    note = game.i18n.format("AZEROTH.Card.VsWard", { ward: against.ward });
    // An ally's aura after the Ward (D-755), named beside it.
    if (against.schoolArmor) note += ` · ${game.i18n.format("AZEROTH.Card.VsAuraArmor", { ap: against.schoolArmor })}`;
  } else if (against?.kind === "armor") {
    note = game.i18n.format("AZEROTH.Card.VsAP", { ap: against.ap });
    if (against.pierce > 0) note += ` ${game.i18n.format("AZEROTH.Card.PierceNote", { pierce: against.pierce })}`;
  } else if (against?.kind === "immune") note = game.i18n.localize("AZEROTH.Card.Immune");
  else if (against?.kind === "vulnerable") note = game.i18n.localize("AZEROTH.Sheet.Vulnerable");
  return { text: game.i18n.format("AZEROTH.Dialog.Damage", { n: described.rating, type }), note };
}

/** The choice a skipped dialog makes: the prepared DC, the automatic lines on, nothing paid. */
export function defaultChoice(actor, spec) {
  const p = prepareRoll(actor, spec);
  const { boons, banes, modifier } = countModifiers(p.situational.automatic);
  // A skipped dialog takes the Damage lines the door could measure and leaves
  // the table's judgements off, exactly as the automatic Boons are taken.
  const damage = damageChosen(p.damageLines);
  return {
    equipmentPrepared: true,
    equipmentTestIds: p.equipmentTestIds,
    provisionTestIds: p.provisionTestIds,
    ...damage,
    damageChoices: p.damageLines.filter(line => line.checked).map(line => line.id),
    // A skipped dialog spends no Combo Points: how many a blow is worth is the
    // player's call, and a skip is not a decision to empty the pool.
    finisherSpent: 0,
    finisherFree: null,
    finisherMode: "damage",
    // Nor any rider (D-770): spending a pool is the player's call (D2 §12).
    riders: [],
    dc: p.dc,
    boons,
    banes,
    modifier,
    location: p.location,
    // Heavy Hand's Head, for the preview (D-772); the roll reads its own.
    headModifier: p.headModifier ?? null,
    momentumSpent: 0,
    overchannel: 0,
    // A skipped dialog still casts through what is in hand (07 §3, D-674):
    // the Augment is a rule, not a judgement, so it is on by default.
    augment: p.casting?.augment?.value ?? 0,
    // Nor a use of Nature's Swiftness (D-771): spending a use is the player's call.
    swift: false,
    // Nor a talent's counter or charge (D-774), for the same reason - save a free
    // cast once per rest (the Chromatic Champion plan), whose line opens TICKED.
    talentLines: (p.talentLines ?? []).filter(l => l.available && l.checked === true).map(l => l.identifier),
    occasion: spec.occasions?.[0]?.key ?? null,
    targets: p.targets,
    // Who is acting, as `prepareRoll` found it (D-724).
    source: p.source,
    // The way the distance opened it on (D-731): a skipped dialog asked nobody.
    mode: p.mode,
    // A skipped dialog asked nobody, so both rolls go at the same target.
    secondTargets: null,
    chosen: p.situational.automatic.map(l => l.id),
    provenanceExtra: circumstanceRow(p.situational.automatic, 0, 0)
  };
}

/** One provenance row naming what was counted, or none when nothing was. */
function circumstanceRow(lines, extraBoons, extraBanes) {
  const names = lines.filter(l => l.checked).map(l => game.i18n.localize(l.label));
  if (extraBoons > 0) names.push(game.i18n.format("AZEROTH.Dialog.ExtraBoons", { n: extraBoons }));
  if (extraBanes > 0) names.push(game.i18n.format("AZEROTH.Dialog.ExtraBanes", { n: extraBanes }));
  if (!names.length) return [];
  return [{ label: "AZEROTH.Dialog.Circumstance", value: null, formula: names.join(", ") }];
}

/** Rebuild the second roll's automatic facts and the words explaining them. */
export function refreshedSecondAttackChoice(actor, spec, previous, choice) {
  const next = prepareRoll(actor, spec);
  const refreshed = secondAttackChoice(previous, next, choice);
  return { ...refreshed.choice,
    provenanceExtra: circumstanceRow(refreshed.lines, refreshed.extraBoons, refreshed.extraBanes) };
}

/** The name of one target's DC field (O-307): its index in the dialog's own list. */
const eachDcName = index => `dcTarget-${index}`;

/**
 * **WHAT EACH TARGET'S FIELD HOLDS** (O-307), by target key: only the fields that hold a usable
 * number (`rules/casting.mjs#typedDcValue`), so a field cleared is no override at all.
 *
 * @param {HTMLFormControlsCollection} f
 * @param {Array<{key: string}>} rows  `prepareRoll`'s `eachTarget`
 * @returns {Record<string, number>}
 */
function eachTypedDcs(f, rows) {
  const out = {};
  for (const [i, r] of rows.entries()) {
    const n = typedDcValue(f[eachDcName(i)]?.value);
    if (n !== null && typeof r?.key === "string") out[r.key] = n;
  }
  return out;
}

/** Every target field's text as it stands, by target key (O-307) - what a switch or a render puts back. */
function eachFieldTexts(form) {
  return new Map([...form.querySelectorAll("input[data-target-key]")].map(el => [el.dataset.targetKey, el.value]));
}

/** Put each target field's text back by target key (O-307): typed numbers survive a render or a switch. */
function restoreFieldTexts(form, texts) {
  for (const el of form.querySelectorAll("input[data-target-key]")) {
    if (texts?.has?.(el.dataset.targetKey)) el.value = texts.get(el.dataset.targetKey);
  }
}

/** Read the form into a choice. Shared by the live preview and the Roll button. */
function readForm(form, p) {
  const f = form.elements;
  // **A TICKED RIDER THAT TAKES A LINE OFF** (02's Aimed Shot: *It ignores cover and long-range Banes*;
  // the class talent audit, D-1872): the lines every ticked rider's row `cancels` count for nothing.
  const cancelled = new Set((p.riders ?? []).filter(l => l.available && f[`rider-${l.identifier}`]?.checked).flatMap(l => l.row?.cancels ?? []));
  const lines = [...p.situational.automatic, ...p.situational.judgement]
    .map(l => ({ ...l, checked: !cancelled.has(l.id) && (f[`line-${l.id}`]?.checked ?? false) }));
  const extraBoons = Math.max(0, Math.trunc(Number(f.extraBoons?.value)) || 0);
  const extraBanes = Math.max(0, Math.trunc(Number(f.extraBanes?.value)) || 0);
  const { boons, banes, modifier } = countModifiers(lines, { extraBoons, extraBanes });
  const location = p.location ? (f.location?.value || p.location) : null;
  const canPay = Boolean(p.momentum && p.momentum.value >= (p.calledShotCost ?? AZEROTH.CALLED_SHOT_MOMENTUM));
  const paid = canPay && location !== null && location !== "body" && Boolean(f.momentum?.checked);
  // A DC field cleared returns to the prepared number (O-307's rule, on the single field too:
  // `Number("")` is 0, which read an emptied field as DC 0).
  const dcRaw = typedDcValue(f.dc?.value) ?? NaN;
  // Each target's own field (O-307), by target key: what is typed there, read against its own
  // number by `castSpell` (`rules/casting.mjs#typedTargetDCs`); a cleared field is its default.
  const dcByTarget = p.eachTarget ? eachTypedDcs(f, p.eachTarget) : null;
  // Casting: Overchannel points, clamped to what the Health can pay; a manual Augment.
  const maxPoints = p.casting?.maxPoints ?? 0;
  const overchannel = Math.min(maxPoints, Math.max(0, Math.trunc(Number(f.overchannel?.value)) || 0));
  const augment = p.casting?.noAugment ? 0 : Math.trunc(Number(f.augment?.value)) || 0;
  // Nature's Swiftness (D-771): ticked, and only where the line is live.
  const swift = Boolean(p.casting?.swift?.available) && f.swift?.checked === true;
  // The Damage lines still ticked (04, D-711 phase 2).
  const damage = damageChosen(p.damageLines, new Set(p.damageLines.filter(l => f[`line-${l.id}`]?.checked).map(l => l.id)));
  // Finisher: every Combo Point, or none (02 §7's *spend all your Combo Points*),
  // or nothing at all against Death Mark's target (D-773), which then counts five;
  // and Rupture's Bleeding in place of the added damage where it was chosen.
  // The Finishers table's one line ticked (0.20.0): a greyed line cannot be ticked, and the roll judges it again.
  const finisherPick = (p.finisher?.lines ?? []).find(l => l.available && l.key === (f.finisherPick?.value ?? "")) ?? null;
  const finisherSpent = finisherPick ? finisherPick.spends : 0;
  const finisherFree = finisherPick?.free ?? null;
  const finisherMode = finisherPick?.key ?? "damage";
  // The riders left ticked (D-770). A greyed line cannot be ticked; the roll
  // judges the rest again against the pools as they stand.
  const riders = (p.riders ?? []).filter(l => l.available && f[`rider-${l.identifier}`]?.checked).map(l => l.identifier);
  // A talent's counter or charge (D-774): ticked, and only where the line is live.
  const talentLines = (p.talentLines ?? []).filter(l => l.available && f[`tline-${l.identifier}`]?.checked).map(l => l.identifier);
  return {
    equipmentPrepared: true,
    equipmentTestIds: p.equipmentTestIds,
    provisionTestIds: p.provisionTestIds,
    ...damage,
    damageChoices: p.damageLines.filter(line => f[`line-${line.id}`]?.checked).map(line => line.id),
    finisherSpent,
    finisherFree,
    finisherMode,
    riders,
    talentLines,
    conflagrateBurning: p.casting?.conflagrate === true && f.conflagrateBurning?.checked === true,
    // A DC the rule fixes is drawn read-only, and the form is never trusted with it (D-1435).
    dc: p.dcLocked ? p.dc : (Number.isFinite(dcRaw) ? dcRaw : p.dc),
    ...(dcByTarget ? { dcByTarget } : {}),
    boons,
    banes,
    modifier,
    location,
    headModifier: p.headModifier ?? null,
    momentumSpent: paid ? (p.calledShotCost ?? AZEROTH.CALLED_SHOT_MOMENTUM) : 0,
    overchannel,
    augment,
    swift,
    occasion: f.occasion?.value ?? null,
    targets: p.targets,
    // Who is acting, as `prepareRoll` found it before the dialog opened (D-724):
    // the dialog has no control for it, so nothing typed into the form moves it.
    source: p.source,
    // The way this form is showing (D-731). The select is read by the switch,
    // which puts the matching variant in front of this reader, so the lines
    // counted above and the way returned can never disagree.
    mode: p.mode,
    // Where the second roll of an Extra Attack goes (02 §6, D-704).
    secondTargets: secondTargetsFrom(f, p),
    extraWeapon: extraAttackSelection(p.extraWeapons, f.extraWeapon?.value)?.id ?? null,
    chosen: lines.filter(l => l.checked).map(l => l.id),
    provenanceExtra: circumstanceRow(lines, extraBoons, extraBanes)
  };
}

/**
 * The second Extra Attack roll's target (D-704, the lead's L3: *they may
 * split*). `same` - the default - returns null, so the second roll inherits the
 * first's targets and every row resolved against them unchanged. Anything else
 * is one of the tokens the user has targeted, by its token id.
 *
 * The control is absent on every other Test and on a dialog that was skipped,
 * and both read as *the same target*.
 */
function secondTargetsFrom(f, p) {
  const id = f.secondTarget?.value ?? "";
  if (!id || id === "same") return null;
  const pick = p.targets.find(t => t.tokenId === id) ?? null;
  return pick ? [pick] : null;
}

/** `+3` / `−2` / `+0`, as the template's own `azerothSigned` writes it. */
function signed(value) {
  const n = Number(value) || 0;
  return n < 0 ? `−${Math.abs(n)}` : `+${n}`;
}

/**
 * **THE LINES THE DIALOG LISTS ARE THE LINES THE ROLL TAKES** (04's Storm Bolt on a hammer
 * that throws already: *an attack made with one uses Strength*; the B8a pass). The preview
 * and the roll swap the way's Dexterity for the rider's Strength where the line is ticked
 * (`rules/wield.mjs#riderThrowModifiers`), and the list beneath kept naming Dexterity. It
 * is rewritten in place from the same lines the preview reads - the label localised, the
 * value signed as the template writes it - and only where they differ from what is drawn.
 *
 * @param {HTMLFormElement} form
 * @param {Array<{label: string, value: number}>} modifiers
 */
function drawModifiers(form, modifiers = []) {
  const list = form?.querySelector?.(".azeroth-dialog-modifiers");
  if (!list) return;
  const lines = Array.isArray(modifiers) ? modifiers : [];
  const key = JSON.stringify(lines.map(m => [m.label, Number(m.value) || 0]));
  if (list.dataset.lines === key) return;
  list.dataset.lines = key;
  list.replaceChildren(...lines.flatMap(m => {
    const dt = document.createElement("dt");
    dt.textContent = game.i18n.localize(m.label);
    const dd = document.createElement("dd");
    dd.textContent = signed(m.value);
    return [dt, dd];
  }));
}

/** The formula for a choice, with the called shot folded in as the roll will fold it. */
function formulaFor(choice, modifiers) {
  // Heavy Hand's Head (04, D-772) rides the choice, as the roll reads it.
  const shot = calledShotCost(choice.location, { paid: choice.momentumSpent > 0, headModifier: choice.headModifier ?? null });
  const mods = [...modifiers];
  if (shot.modifier) mods.push({ label: "AZEROTH.Card.CalledShotPenalty", value: shot.modifier });
  if (choice.augment) mods.push({ label: "AZEROTH.Cast.Augment", value: choice.augment });
  // A line with a flat number rather than a die (a rung's +1, 10 §4).
  if (choice.modifier) mods.push({ label: "AZEROTH.Dialog.Circumstance", value: choice.modifier });
  return previewFormula({ boons: choice.boons, banes: choice.banes + shot.banes, modifiers: mods });
}

/**
 * The ways the dialog's select offers (D-731), or null where the weapon has one.
 *
 * A refused way stays in the list, greyed, with its reason printed beside the
 * control: removed, it would read as the weapon having no such way, when what
 * is true is that this target is too far for it (D5).
 */
function attackModeOptions(spec, chosen) {
  const modes = spec?.modes;
  if (!modes || typeof modes !== "object") return null;
  if (spec.castTestChoices) return Object.entries(spec.castTestChoices).map(([mode,label])=>({mode,label,selected:mode===chosen,refused:modes[mode]?.refused?.text ?? null}));
  const keys = Object.keys(modes).filter(key => Object.hasOwn(modes, key) && Object.hasOwn(AZEROTH.attackModes, key));
  if (keys.length < 2) return null;
  return keys.map(key => ({
    mode: key,
    label: AZEROTH.attackModes[key],
    selected: key === chosen,
    refused: modes[key].refused
      ? game.i18n.format("AZEROTH.Dialog.AttackMode.TooFar", {
          way: game.i18n.localize(AZEROTH.attackModes[key]),
          distance: Math.round(modes[key].refused.distance ?? 0),
          max: modes[key].refused.max ?? 0
        })
      : null
  }));
}

/**
 * One way's dialog, prepared and rendered: the prepared roll, the modifier lines,
 * whether the called shot can be paid for, and the body's markup.
 */
async function dialogVariant(actor, spec) {
  const { renderTemplate } = foundry.applications.handlebars;
  const p = prepareRoll(actor, spec);
  const resolved = withAttackMode(spec, p.mode);
  const modifiers = (resolved.modifiers ?? []).map(m => ({ label: m.label, value: m.value }));
  const canPay = Boolean(p.momentum && p.momentum.value >= (p.calledShotCost ?? AZEROTH.CALLED_SHOT_MOMENTUM));
  const initial = {
    ...countModifiers(p.situational.automatic),
    location: p.location,
    headModifier: p.headModifier ?? null,
    momentumSpent: 0,
    // The preview opens showing the Augment the box opens carrying (D-674).
    augment: p.casting?.augment?.value ?? 0
  };
  // A target with no head cannot be shot in one (06 SS2): the option is not offered.
  const absent = p.targets[0]?.absent ?? [];
  const locations = Object.fromEntries(Object.entries(AZEROTH.locations).filter(([k]) => !absent.includes(k)));

  const context = {
    // **IN THE HAND OR THROWN** (D-731): drawn only where the weapon has both,
    // bound on `change` in `promptRoll` with no `data-action` (an action fires
    // on click alone).
    attackModes: attackModeOptions(resolved, p.mode),
    castTestChoices: spec.castTestChoices ?? null,
    // The select's own label where a caller names one (the Medicine Test's Healer, D12).
    choiceLabel: spec.choiceLabel ?? null,
    title: spec.title,
    kind: spec.kind,
    dc: p.dc,
    dcLocked: p.dcLocked === true,
    dcSource: `AZEROTH.Dialog.DC.${p.dcSource[0].toUpperCase()}${p.dcSource.slice(1)}`,
    // **ONE DC FIELD PER TARGET** (O-307; the lead, 2026-11-11: *"307 - one field per target"*):
    // each target named, its own 07 §2 number in the field and the reason beside it in words, the
    // field's `id` and `name` its index (core restores focus across a render only for those).
    eachTarget: p.eachTarget ? p.eachTarget.map((r, index) => ({
      index, key: r.key, name: r.name, dc: r.default ?? r.dc,
      id: `azeroth-dialog-dc-${index}`, input: eachDcName(index),
      reason: game.i18n.format(r.willing ? "AZEROTH.Dialog.DC.EachWilling" : "AZEROTH.Dialog.DC.EachDefense", { name: r.name, dc: r.default ?? r.dc })
    })) : null,
    targetName: p.targets[0]?.name ?? null,
    automatic: p.situational.automatic,
    judgement: p.situational.judgement,
    reminders: p.reminders ?? [],
    warnings: p.situational.warnings,
    isAttack: spec.kind === "attack",
    location: p.location,
    locations,
    // What this blow deals and what it will meet (06 §4, the lead's item 29).
    damageLine: damageRow(p.damageLine),
    // What a talent adds to it, per rank (04, D-711 phase 2). Auto-checked
    // where the door measured the fact; the table's calls come unticked.
    damageLines: p.damageLines,
    // 02 §7's Finisher (the lead's item 11), unchecked.
    finisher: p.finisher,
    // The riders (04, D-770), unchecked, each priced and, where refused, greyed
    // with its reason beside it in words. Everything a row draws is ON the row
    // (D-609: a bare name inside `#each` resolves against the row).
    // A line paid before the blow from the Combat tab (the lead, 2026-10-03:
    // *"Either order"*) is drawn TICKED and greyed, its words saying it is paid:
    // this attack is the charge whatever is ticked, and `rollTest` takes it.
    riders: (p.riders ?? []).map(l => ({
      identifier: l.identifier,
      name: l.name,
      price: riderPrice(l),
      does: riderDoes(l),
      available: l.available,
      primed: l.primed === true,
      reason: riderReason(l.reason)
    })),
    // **WHAT A TALENT'S COUNTER OR CHARGE BUYS** (D-774), unticked, each saying in
    // words what it does and how many are left, and greyed WITH its reason (D5).
    talentLines: (p.talentLines ?? []).map(l => ({
      identifier: l.identifier,
      name: l.name,
      // The line's kind, for the template's layout alone: Fel Surge's points draw as a row of chips (D-1581).
      kind: l.kind ?? null,
      // A line may name its own words (04's Grit of Ages: damage or SL, and the Sand it costs).
      does: game.i18n.format(l.doesKey ?? `AZEROTH.TalentLine.Does.${l.kind}`, {
        n: l.amount, price: l.price ?? l.amount, feet: l.feet ?? 0, pool: game.i18n.localize(AZEROTH.poolTypes[l.pool ?? "mana"] ?? l.pool ?? "mana")
      }),
      // A line with no count (04's Iron Will, a standing bonus) prints none.
      left: l.left === null ? "" : game.i18n.format(l.kind === "charge" ? "AZEROTH.TalentLine.Charges" : "AZEROTH.TalentLine.Left", { n: l.left }),
      available: l.available,
      // A free cast once per rest opens ticked (the Chromatic Champion plan).
      checked: l.available && l.checked === true,
      reason: l.reason ? game.i18n.format(l.reason, { name: l.name }) : null
    })),
    // **THE SECOND ROLL'S TARGET** (02 §6, D-704; the lead's L3). Drawn only
    // where the door settled on two rolls, so every other Test is untouched.
    // *The same target* first, then each token the user has targeted - which is
    // the whole of what can be aimed at, since a snapshot is what the roll
    // carries. Every bounded choice is a `<select>`; the dialog reads its form
    // on change, so the control needs no `data-action` and would be dead with
    // one (an action fires on click alone).
    second: (spec.rolls ?? 1) > 1
      ? { targets: p.targets.map(t => ({ tokenId: t.tokenId, name: t.name })) }
      : null,
    extraWeapons: spec.extraWeapons ?? null,
    casting: p.casting,
    occasions: spec.occasions ?? null,
    momentum: p.momentum
      ? { name: p.momentum.name, value: p.momentum.value, max: p.momentum.max, canPay, cost: p.calledShotCost ?? AZEROTH.CALLED_SHOT_MOMENTUM }
      : null,
    modifiers,
    preview: formulaFor(initial, modifiers)
  };
  // A throw a ticked rider makes on its own ability (04's Storm Bolt; the B6 review):
  // the lines the preview takes once that rider is ticked (`promptRoll`'s update).
  const riderModifiers = resolved.riderModifiers?.identifier && Array.isArray(resolved.riderModifiers.modifiers)
    ? { identifier: resolved.riderModifiers.identifier, modifiers: resolved.riderModifiers.modifiers.map(m => ({ label: m.label, value: m.value })) }
    : null;
  // **EACH KIND OF SPEND LINE UNDER ITS OWN NAME** (the lead, 2026-11-23: *"Just label it what it is"*): the
  // template draws a fieldset a group, its legend `AZEROTH.TalentLine.Group.<group>`. The lines keep their
  // `tline-<identifier>` names, so `readForm` reads them as it always has.
  context.talentGroups = groupLines(context.talentLines).map(g => ({
    group: g.group, legend: game.i18n.localize(`AZEROTH.TalentLine.Group.${g.group}`), lines: g.lines
  }));
  return { p, modifiers, canPay, riderModifiers, html: await renderTemplate(TEMPLATE, context) };
}

/**
 * **SWITCH THE WAY THE BLOW IS STRUCK** (D-731), in place and at once.
 *
 * Every way was prepared and rendered before the dialog opened, so the switch
 * is synchronous: the body is replaced with the other way's markup and nothing
 * can read the form half-switched. **What means the same in either way is
 * carried across**: the DC as typed, the extra Boons and Banes, the location
 * and its Momentum, the Finisher, the second roll's target and a talent's
 * damage lines. **The situational lines follow `carriedLines`**: a line the new
 * way raises in the same list with the same cost keeps the roller's tick, and
 * every other line - the thrown blow's automatic Engaged Bane, a stab's
 * out-of-reach line - takes the new way's default. A line of the old way alone
 * is simply not in the new markup.
 *
 * **It never writes the dialog's `options`**: ApplicationV2 freezes them, so
 * `dialog.options.content = ...` throws in a module, and it threw here after the
 * body was swapped and before the way was recorded - the live batch found a
 * dialog showing a throw while it believed it was a stab. A re-render is
 * `promptRoll`'s to answer.
 *
 * @returns {boolean} whether the body now shows `key`; false leaves it as it was
 */
function switchAttackMode(form, variants, state, key) {
  const from = variants.get(state.key);
  const to = variants.get(key);
  if (!from || !to) return false;
  const f = form.elements;
  const allFrom = [...from.p.situational.automatic, ...from.p.situational.judgement];
  const kept = {
    dc: f.dc?.value ?? null,
    // Each target's field as typed (O-307), by target key.
    targetDcs: eachFieldTexts(form),
    extraBoons: f.extraBoons?.value ?? null,
    extraBanes: f.extraBanes?.value ?? null,
    location: f.location?.value ?? null,
    momentum: f.momentum?.checked === true,
    finisherPick: f.finisherPick?.value ?? "",
    // A rider ticked is the same spend whichever way the blow is struck (D-770).
    riders: new Set((from.p.riders ?? []).filter(l => f[`rider-${l.identifier}`]?.checked).map(l => l.identifier)),
    secondTarget: f.secondTarget?.value ?? null,
    extraWeapon: f.extraWeapon?.value ?? null,
    overchannel: f.overchannel?.value ?? null,
    swift: f.swift?.checked === true,
    conflagrateBurning: f.conflagrateBurning?.checked === true,
    talentLines: new Set((from.p.talentLines ?? []).filter(l=>f[`tline-${l.identifier}`]?.checked).map(l=>l.identifier)),
    damage: new Set(from.p.damageLines.filter(l => f[`line-${l.id}`]?.checked).map(l => l.id)),
    lines: carriedLines(from.p.situational, to.p.situational, allFrom.filter(l => f[`line-${l.id}`]?.checked).map(l => l.id))
  };
  const body = form.querySelector(".dialog-content");
  if (!body) return false;
  // Cleaned exactly as DialogV2 cleans the content it opens on.
  body.innerHTML = foundry.utils.cleanHTML(to.html);
  state.key = key;
  const g = form.elements;
  if (g.dc && kept.dc !== null) g.dc.value = kept.dc;
  restoreFieldTexts(form, kept.targetDcs);
  if (g.extraBoons && kept.extraBoons !== null) g.extraBoons.value = kept.extraBoons;
  if (g.extraBanes && kept.extraBanes !== null) g.extraBanes.value = kept.extraBanes;
  if (g.location && kept.location !== null && [...g.location.options].some(o => o.value === kept.location)) g.location.value = kept.location;
  if (g.momentum) g.momentum.checked = kept.momentum;
  for (const radio of form.querySelectorAll('input[name="finisherPick"]')) radio.checked = !radio.disabled && radio.value === kept.finisherPick;
  for (const line of to.p.riders ?? []) {
    const box = g[`rider-${line.identifier}`];
    if (box) box.checked = line.primed === true || (line.available && kept.riders.has(line.identifier));
  }
  if (g.secondTarget && kept.secondTarget !== null) g.secondTarget.value = kept.secondTarget;
  if (g.extraWeapon && kept.extraWeapon !== null) g.extraWeapon.value = kept.extraWeapon;
  if (g.overchannel && kept.overchannel !== null) g.overchannel.value = kept.overchannel;
  if (g.swift) g.swift.checked = kept.swift;
  if (g.conflagrateBurning) g.conflagrateBurning.checked = kept.conflagrateBurning;
  for (const line of to.p.talentLines ?? []) {
    const box=g[`tline-${line.identifier}`];if (box) box.checked=line.available && kept.talentLines.has(line.identifier);
  }
  for (const line of [...to.p.situational.automatic, ...to.p.situational.judgement]) {
    const box = g[`line-${line.id}`];
    if (box) box.checked = kept.lines.has(line.id);
  }
  for (const line of to.p.damageLines) {
    const box = g[`line-${line.id}`];
    if (box) box.checked = kept.damage.has(line.id);
  }
  form.querySelector("[data-attack-mode]")?.focus();
  return true;
}

/**
 * Open the dialog and wait. Resolves to the choice, or null when dismissed.
 * @param {Actor} actor
 * @param {object} spec  { kind, title, skill, dc, location, modifiers, targets, mode, modes }
 */
export async function promptRoll(actor, spec) {
  const { DialogV2 } = foundry.applications.api;
  // One prepared dialog per way the blow may be struck (D-731); every other
  // Test has exactly one, keyed null.
  const ways = usableAttackModes(spec);
  const variants = new Map();
  if (ways.length > 1) {
    for (const way of ways) variants.set(way, await dialogVariant(actor, { ...spec, mode: way }));
  } else {
    variants.set(null, await dialogVariant(actor, spec));
  }
  // `typedDcs`: each target's DC field as typed, by target key (O-307) - kept HERE, in the closure,
  // because a render draws `content` again and ApplicationV2 freezes `options` (D-731).
  const state = { key: ways.length > 1 ? withAttackMode(spec, spec.mode ?? null).mode : null, typedDcs: new Map() };
  // The way `content` below draws, and so the way every render of the dialog draws.
  const opened = state.key;
  const current = () => variants.get(state.key);

  return DialogV2.wait({
    id: dialogId(actor),
    classes: ["azeroth", "azeroth-roll-dialog"],
    window: { title: spec.title || game.i18n.localize("AZEROTH.Card.Test"), icon: "fa-solid fa-dice-d20" },
    position: { width: 440 },
    content: current().html,
    rejectClose: false,
    buttons: [{
      action: "roll",
      label: "AZEROTH.Dialog.Roll",
      icon: "fa-solid fa-dice-d20",
      default: true,
      callback: (event, button) => {
        const choice = readForm(button.form, current().p);
        if (!militiaDrillSelection(actor.getFlag?.('azeroth-rpg', MILITIA_DRILL_FLAG), choice.chosen, spec.kind).ok) return null;
        return current().p.extraWeapons && !choice.extraWeapon ? null : choice;
      }
    }],
    render: (event, dialog) => {
      const form = dialog.element.querySelector("form");
      // Every control is re-read on each update: a switch replaces the body.
      const update = () => {
        const shown = current();
        const choice = readForm(form, shown.p);
        const rollButton = form.querySelector('button[data-action="roll"]');
        if (rollButton) rollButton.disabled = (Boolean(shown.p.extraWeapons) && !choice.extraWeapon)
          || !militiaDrillSelection(actor.getFlag?.('azeroth-rpg', MILITIA_DRILL_FLAG), choice.chosen, spec.kind).ok;
        const preview = form.querySelector(".azeroth-dialog-preview");
        // Storm Bolt ticked on a hammer that throws already: the preview AND the list of
        // lines beneath it on Strength - the lines the roll takes (the B8a pass).
        const lines = riderThrowModifiers({ riderModifiers: shown.riderModifiers ?? null }, choice.riders ?? []) ?? shown.modifiers;
        if (preview) preview.textContent = formulaFor(choice, lines);
        drawModifiers(form, lines);
        const momentumBox = form.elements.momentum;
        if (momentumBox) momentumBox.disabled = !shown.canPay || !choice.location || choice.location === "body";
        // **THE PRICE DRAWN FOLLOWS A TICKED FLESH OFFERING** (O-412): the number above the lines is
        // what `castSpell` will charge (`rules/necromancer-lines.mjs#drawnManaPrice`).
        const price = form.querySelector("[data-mana-base]");
        if (price) price.textContent = String(drawnManaPrice(Number(price.dataset.manaBase), shown.p.talentLines ?? [], choice.talentLines ?? []));
      };
      // A target's DC field typed (O-307): kept by target key, so a render puts it back and no
      // other target's field ever reads it.
      const keepTyped = event => {
        const el = event.target;
        if (el?.matches?.("input[data-target-key]")) state.typedDcs.set(el.dataset.targetKey, el.value);
      };
      form.addEventListener("input", keepTyped);
      form.addEventListener("change", changed => {
        keepTyped(changed);
        const control = changed.target;
        // An occasion carries its DC (10 SS3); choosing one writes it, and a
        // null DC leaves whatever is typed.
        if (control?.name === "occasion") {
          const dc = control.selectedOptions?.[0]?.dataset.dc;
          if (dc !== undefined && dc !== "" && form.elements.dc) form.elements.dc.value = dc;
        }
        // The way the blow is struck (D-731): bound here, on `change`, because
        // the select carries no `data-action` - an action fires on click alone.
        // **A SWITCH THAT DID NOT HAPPEN PUTS THE SELECT BACK** (D-731's review):
        // a way with no variant - refused, or not this weapon's - left the
        // select reading *Thrown* over a form that was still the stab's.
        if (control?.matches?.("[data-attack-mode]") && control.value !== state.key) {
          const switched = variants.has(control.value) && switchAttackMode(form, variants, state, control.value);
          if (!switched) control.value = current().p.mode ?? state.key ?? "";
        }
        update();
      });
      form.addEventListener("input", update);
      // A render draws `content` again, which is the way the dialog OPENED on:
      // the options are frozen and cannot follow a switch. Put the chosen way
      // back over it, from what the fresh form holds, before anything reads it.
      if (state.key !== opened && variants.has(state.key)) {
        const chosen = state.key;
        state.key = opened;
        switchAttackMode(form, variants, state, chosen);
      }
      // And each target's DC as typed before the render (O-307).
      restoreFieldTexts(form, state.typedDcs);
      update();
    }
  });
}
