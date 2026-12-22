/**
 * WHAT AN AREA DOES TO A CREATURE, WHERE IT TOUCHES THE BOARD (D-756, D-757).
 * `rules/area-ticks.mjs` is the law; this is the reading of the creature and
 * its caster, the writes, and the cards.
 *
 * - **`strikeFromArea`** is the ONE door an area's damage and healing land
 *   through: the start-of-turn tick (`AzerothCombat#_areaTicks`), the damage on
 *   entering, and a failed Test's damage. Damage goes through `resolveDamage`
 *   at SL 0, or at the cast's SL on a spell's first landing on the creature
 *   (07 §9, D-2219) - Ward, Immune, Vulnerable and an ally's aura after the Ward
 *   (D-755) - with what the caster STANDS on added (`standingSpellBonus`), then
 *   `applyDamage` as a blow of that type and never as an ATTACK (the review,
 *   S1). Healing goes through `applyHealing` from the caster, as a spell's.
 * - **`postAreaTest`** posts the creature's Resist card, and the SPELL CARD's
 *   own door rolls it (`dice/chat.mjs#resistTestFromCard`, purpose `area`):
 *   one door for a Resilience Test a spell forces, never a second.
 * - **`areaTestOutcome`** is what that door lands: the failure's damage and
 *   conditions, each with its span, a Bane, a lost turn - and The Deep's
 *   success.
 * - **`enterAreas`** is the active GM's reading of a move: damage and Tests on
 *   ENTERING, detected off the movement operation's own path through core's
 *   `TokenDocument#segmentizeRegionMovementPath` (14.367, token.mjs:3614) -
 *   never the interpolated document position (D-669).
 */

import { AZEROTH } from "../config.mjs";
import { hollowCalmRefuses } from "../rules/voidcaller-spell-states.mjs";
// 07 §14's N'Zoth's Maw (*no creature can see, target or affect it*; VC-C3): an area lands nothing on a creature under it.
import { refuseMaw } from "./maw-shield.mjs";
import {heldSpellRetaliations} from './spell-retaliation-sources.mjs';
import { areaTransferRefusal } from "./pending-area-transfer.mjs";
import { bindingOnArea, castSlForStrike, potentForStrike, recordAreaMark, strikeLanded, sustainSlForStrike } from "./empower-areas.mjs";
import { sustainEntryTransferPending } from "../rules/sustain-entry-transfer.mjs";
import {
  areaLapsed, checkOutcome, checksFor, enterFor, hasAreaTick, relationOf, tickFor
} from "../rules/area-ticks.mjs";
// The creatures standing in an area as it is placed (the lead's playtest of Rain of Chaos).
import { placeTestTargets } from "../rules/area-place.mjs";
import { creatureSnapshot, kindsOf } from "../rules/creature-kinds.mjs";
import { resolveDamage } from "../rules/mitigation.mjs";
import { resolveRecordedDamage } from "../rules/damage-record.mjs";
// A spell's Casting Test SL on its first landing (07 §9, D-2219).
import { castSlOf } from "../rules/spell-sl.mjs";
// A sand spell's Physical damage meets Armor Points at the Body, never a Ward (07 §9, D-864).
import { PHYSICAL, spellDamageLane } from "../rules/spell-damage-type.mjs";
import { bonusSchool } from "../rules/schools.mjs";
import { prismaticRefuses } from "./named-school.mjs";
import { buffetStacks } from "../rules/flame-buffet.mjs";
import { wardBySchool } from "../rules/ward.mjs";
import { schoolArmorBySchool } from "../rules/auras.mjs";
import { standingSpellBonus, typedLaneExtras } from "../rules/spell-bonus.mjs";
import { spellDamageFor } from "../rules/talent-effects.mjs";
// 04's Burning Soul (D-775): an immunity a spell reads as Ward.
import { immuneAsWardFor, immuneReadAsWard, retaliationsFor } from "../rules/class-talents.mjs";
// A creature moving, as against a token put somewhere (the final review of D-757).
import { creatureMoved } from "../rules/movement.mjs";
import { allyStandingOf, combatantIn } from "../canvas/engaged.mjs";
import {
  LEAVES_FLAG, actorOf, areaRecord, casterTokenOn, claimEntry, isDown, isWriter, staleIn, sweepLeavers, worldClock
} from "../canvas/sustained-areas.mjs";
import { arrived } from "../canvas/arrival.mjs";
// Whether a creature and its area are still in the world when a deferred
// strike lands (the full-suite fix of D-757).
import { actorInWorld, regionInWorld, sceneInWorld, tokenInWorld } from "../canvas/in-world.mjs";
import { applyCondition } from "./durations.mjs";
import { layBane } from "./banes.mjs";
// 07 §9's Decay a failed area Test lays (Withering Sands; D-865), through the one writer.
import { decayLine, layDecay } from "./decay.mjs";
// THE CROSS-CLASS RULINGS (D-778): Tempest's push on entering, the escape a Test's
// Entangled carries (Rimebind, Thornguard), Permafrost's feet on a Slowed it lays.
import { forcedCheck } from "../rules/area-ticks.mjs";
import { cleanForced } from "../rules/forced-movement.mjs";
import { forceMove, forcedWords, putBack, regionCentreOf } from "./forced-movement.mjs";
// THE LATER TESTS (the B9a pass; the lead: *"Build the triggers"*): a crossing of the
// edge (Ring of Fire, Stormwall) and Nether Rift's Test at the caster's turn.
import { casterTurnCheck, crossingOf, stopPoint } from "../rules/area-ticks.mjs";
import { feetToPoint } from "../canvas/footprints.mjs";
// 07's Nature's Grasp (the B9a pass): what its striker's failed Test lays.
import { NO_OPPORTUNITY_FLAG, STRUCK_OF_FLAG } from "../rules/struck-tests.mjs";
import { ESCAPE_FLAG, cleanEscape } from "../rules/escapes.mjs";
// A standing trap, sprung by the first enemy to enter it (04's Shadow Trap; the
// Legacy branches' door 26), and the one landing door that lays its condition.
import { TRAP_FLAG, cleanTrap, springs } from "../rules/traps.mjs";
import { inflictCondition } from "./inflict.mjs";
import { triggerSnareRegion } from "./snare-trigger.mjs";
import { landedText } from "../helpers/rider-words.mjs";
import { addSlowedFeet } from "./speed-drop.mjs";
// Drawn Across on a blow's source (the Legacy branches' door 25): the damage it deals, halved.
import { dealtHalvedBy } from "../rules/legacy-uses.mjs";
// The scenes a fight stands on (O-294): core makes a fight unlinked, so `combat.scene` is null at the table.
import { fightOnScene } from "../rules/fight-scenes.mjs";

const SCOPE = "azeroth-rpg";

/**
 * The hook fired on the active GM's client once a move's entering has been
 * judged, with the token and how many areas it entered: what the live batch
 * waits on rather than on a guess at a delay (the final review of D-757).
 */
export const AREAS_ENTERED_HOOK = "azerothAreasEntered";

/** The kinds a creature is (D-753): undead, fel, a demon. */
export function kindsOfActor(actor) {
  return kindsOf(creatureSnapshot({ type: actor?.type ?? null, system: actor?.system ?? null, race: actor?.raceItem?.name ?? null }));
}

/**
 * **WHO A CREATURE IS TO AN AREA'S CASTER**, in the fight either of them is in
 * or out of one (`rules/area-ticks.mjs#relationOf`, over `allyStandingOf`).
 *
 * @param {{caster: Actor|null, casterToken?: TokenDocument|null, actor: Actor, token?: TokenDocument|null, fight?: Combat|null}} o
 * @returns {"self"|"ally"|"enemy"|"other"}
 */
export function relationTo({ caster = null, casterToken = null, actor, token = null, fight = null } = {}) {
  const f = fight ?? actor?.activeFight?.() ?? caster?.activeFight?.() ?? null;
  const victim = allyStandingOf({ token, actor, combatant: combatantIn(f, actor, token), fight: f });
  const standing = allyStandingOf({ token: casterToken, actor: caster, combatant: combatantIn(f, caster, casterToken), fight: f });
  return relationOf(standing, victim);
}

/**
 * **WHAT AN AREA'S DAMAGE COMES TO ON ONE CREATURE**, written nowhere: the
 * entry's Rating with what the caster STANDS on added (`standingSpellBonus`,
 * read now), through `resolveDamage` at SL 0 - or at `damage.sl`, the cast's SL, where
 * this is the spell's first landing on the creature (07 §9, D-2219) - Ward, Immune, Vulnerable and an
 * ally's aura after the Ward (D-755). `strikeFromArea` lands it; Immolation's
 * retaliation prints it on the attacker's card (`applications/actions.mjs`).
 *
 * @param {{actor: Actor, caster?: Actor|null, spell?: {name?: string, school?: string|null,
 *   takesSpellpower?: boolean}, damage: {rating: number, school: string|null, sl?: number}}} o
 * @returns {ReturnType<typeof resolveDamage>}
 */
export function areaDamageOn({ actor, caster = null, spell = {}, damage, signatureExtras = [] } = {}) {
  const spellName = spell?.name ?? "";
  // **A SAND SPELL'S TICK, ENTRY OR FAILED TEST IS PHYSICAL** (07 §9, D-864): the
  // descriptor's damage word is `physical`, which meets the creature's Body Armor
  // Points and no Ward (`damageType`); what the caster stands on reads the spell's own
  // school, which is `school` below for a Physical blow.
  const damageType = damage?.school ?? null;
  const physical = damageType === PHYSICAL;
  const school = physical ? (spell?.school ?? null) : damageType;
  // **A DEATH SPELL'S BONUSES ARE SHADOW'S** (D-941): the one reading the cast takes too.
  const bonusKey = bonusSchool({ school: spell?.school ?? null, damageSchool: physical ? null : damageType });
  const talentRows = caster?.takenTalents ? spellDamageFor(caster.takenTalents(), { name: spellName, school: bonusKey, tier: caster.system?.tier ?? 1 }) : [];
  // An ITEM's tick (08 §20's Hand of Ragnaros, D-911) is no spell: nothing the
  // holder's spells add reaches it.
  const bonus = caster && spell?.item !== true
    ? standingSpellBonus(caster.system, { name: spellName, damageSchool: school, takesSpellpower: spell?.takesSpellpower === true }, talentRows).total
    : 0;
  const s = actor?.system ?? {};
  // **THE WARD THE CASTER'S SPELLS IGNORE** (04's Celestial Alignment: *while it
  // runs your Arcane and Nature spells ignore 2 Ward*; D-771), off the spell's
  // own school, read the same way the cast reads it.
  const pierce = Math.max(0, Math.trunc(Number(caster?.spellWardPierce?.(bonusKey)) || 0));
  // **AND AGAINST THIS CREATURE** (04's Pyromaniac and Lunar Guidance; the class talent audit, D-1890,
  // D-1892): the rows gated on the creature struck, read off it - a SPELL's blow alone.
  const pierceAt = spell?.item === true ? 0 : Math.max(0, Math.trunc(Number(caster?.spellWardPierceAt?.(bonusKey, actor)) || 0));
  // **AN IMMUNITY A SPELL READS AS WARD** (04's Burning Soul: *Your Fire spells
  // treat Immune (Fire) as Ward 3 instead*; D-775), on a SPELL's area or tick alone
  // - Ignite's and a feature's are no spell - as the cast reads it.
  const asWard = spellBlowOf(spell) && caster?.takenTalents ? immuneAsWardFor(caster.takenTalents(), { school }).ward : 0;
  const read = physical ? { immune: s.immune ?? [], ward: 0 }
    : immuneReadAsWard({ immune: s.immune ?? [], ward: Math.max(0, (wardBySchool(s.ward)[school] ?? 0) - pierce - pierceAt), school, asWard });
  const lane = spellDamageLane({
    type: damageType, spellSchool: spell?.school ?? null,
    apByLocation: { body: s.ap?.body ?? 0, head: s.ap?.head ?? 0, limb: s.ap?.limb ?? 0 }
  });
  // **WHAT THE CASTER ADDS TO EVERY SPELL AS ITS OWN TYPE** (04's Arcane Power;
  // D-777, the lead: *"Different damage types in one attack are possible"*): a
  // SPELL's tick carries it as the cast does, a second amount met by its own Ward;
  // a feature's tick and Ignite's are no spell and carry none.
  const typed = caster && spellBlowOf(spell) ? typedLaneExtras(caster.system, "spell") : [];
  // **THE RESOLVER'S INPUTS TRAVEL WITH THE RESULT** (the F4a review, S1): `mitigationSource` is
  // what a halving BEFORE Armor Points and Ward (04's Icebound Fortitude, the lead: *"before AP
  // or ward"*) resolves again at the damage door, as the card's Apply already hands it.
  // **THE CAST'S SUCCESS LEVEL, WHERE THIS LANDING CARRIES IT** (07 §9; D-2219): `damage.sl`,
  // handed in by the door that judged this the spell's first landing on the creature - the
  // area's own record (`empower-areas.mjs#castSlForStrike`) or a laid tick's
  // (`rules/spell-sl.mjs#tickSlLanding`). A SPELL's blow alone: a feature's, an ability's and
  // an item's tick add no Success Level.
  const castSl = spellBlowOf(spell) && spell?.item !== true ? castSlOf(damage?.sl) : 0;
  return resolveRecordedDamage({
    rating: (Number(damage?.rating) || 0) + bonus, sl: castSl, kind: "magical", school,
    // 07 §9's Physical lane over the magical one for a sand spell (D-864).
    ...(physical ? { kind: lane.kind, school: lane.school, location: lane.location, apByLocation: lane.apByLocation } : {}),
    fireTakenBonus: buffetStacks([...(actor?.effects ?? [])], game.time?.worldTime),
    ward: read.ward,
    schoolArmor: physical ? 0 : (schoolArmorBySchool(s.schoolArmor)[school] ?? 0),
    immune: read.immune, vulnerable: s.vulnerable ?? [],
    slAddsToDamage: false,
    addsCastSl: castSl > 0,
    extras: [...typed, ...signatureExtras], wardBySchool: wardBySchool(s.ward), schoolArmorBySchool: schoolArmorBySchool(s.schoolArmor),
    // 04's Drawn Across on the caster (*the damage it deals is halved*; door 25).
    dealtHalved: dealtHalvedBy(caster),
    // A placed area's Test passed (07's *and half of that, rounded down, on a success*;
    // `rules/area-place.mjs`): the worth halved before Armor Points and Ward, as the card's is.
    passedHalf: damage?.half === true
  });
}

/**
 * **WHETHER AN AREA'S OR A TICK'S BLOW IS A SPELL'S** (D-775): a laid tick says so
 * (`isSpell`, off the spell that stamped it), a Region placed from a FEATURE's card
 * says it is a feature's, and anything else an area carries is its spell's.
 * 04's Shadowburn and Burning Soul read it.
 *
 * @param {{isSpell?: boolean, feature?: boolean, ignite?: boolean}|null} spell
 */
export function spellBlowOf(spell = {}) {
  if (typeof spell?.isSpell === "boolean") return spell.isSpell;
  return spell?.feature !== true && spell?.ignite !== true;
}

/**
 * **LAND AN AREA'S DAMAGE AND HEALING ON ONE CREATURE** - the tick, an entry, a
 * failed Test (D-756, D-757). Damage lands before healing where both do (the
 * review, S5); a creature a blow has just put at 0 is not stood up (14).
 *
 * @param {{actor: Actor, caster?: Actor|null, spell?: {name?: string, school?: string|null,
 *   takesSpellpower?: boolean}, damage?: {rating: number, school: string|null}|null, heal?: number|null}} o
 * @returns {Promise<string[]>} the lines for the card
 */
export async function strikeFromArea({ actor, caster = null, spell = {}, damage = null, heal = null, signatureExtras = [], damageOutcome = null, healingOutcome = null, split = null } = {}) {
  const lines = [];
  // Preserve the historical lines return value. Signature delivery needs the
  // actual committed loss, including prevention at the Actor damage door.
  if (damageOutcome) Object.assign(damageOutcome, {complete:false, amount:0, dealtDamage:false, transferred:false, transfers:[]});
  if (healingOutcome) Object.assign(healingOutcome, {complete:false,restored:0});
  // Every caller strikes AFTER something it awaited - a turn's update, a move's
  // claim, a Resist's roll - and a creature whose token or scene went in the
  // meantime takes nothing: the server refuses a write into a deleted scene
  // however the promise is caught (the full-suite fix of D-757).
  if (!actor || !actorInWorld(actor)) return lines;
  // **07 §14's N'ZOTH'S MAW** (*no creature can see, target or affect it*; VC-C3): an area's tick, an entry, a failed
  // area Test, a laid tick or a burst lands nothing on a creature under the ground, said on the card - all but the
  // Maw's own 8 Shadow at the end of its turns (`spell.mawOwn`).
  if (refuseMaw(actor, { by: caster, own: spell?.mawOwn === true, quiet: true })) {
    if (damageOutcome) damageOutcome.complete = true;
    if (healingOutcome) healingOutcome.complete = true;
    lines.push(game.i18n.format("AZEROTH.VcSpell.Maw.Untouched", { name: actor.name, spell: spell?.name ?? "" }));
    return lines;
  }
  // **A SPELL THE SPELLBREAKER STOPPED** (02's Arcane Siphon and Spell Immunity; slice SB-A): an area's strike lands
  // nothing on it, said in words. Only a SPELL: a feature's, an item's or a Signature's strike is not one.
  if (actor.type === "character" && spell && !spell.feature && !spell.item && spell.isSpell !== false) {
    const { spellStoppedAt } = await import("./spellbreaker-features.mjs");
    if (await spellStoppedAt(actor, { kind: "spell", cast: spell.cast ?? null, caster: caster?.uuid ?? null, castSchool: spell.school ?? damage?.school ?? null, spellName: spell.name ?? "" })) {
      if (damageOutcome) damageOutcome.complete = true;
      if (healingOutcome) healingOutcome.complete = true;
      return lines;
    }
  }
  const spellName = spell?.name ?? "";
  if (damage) {
    const school = damage.school ?? null;
    const result = areaDamageOn({ actor, caster, spell, damage, signatureExtras });
    const type = game.i18n.localize(AZEROTH.damageTypes[school] ?? school ?? "");
    if (result.immune) {
      if (damageOutcome) damageOutcome.complete = true;
      lines.push(game.i18n.format("AZEROTH.Combat.AreaTickImmune", { name: actor.name, type, spell: spellName }));
    } else {
      // A Ward that takes it all leaves nothing to land: no Rage, no
      // was-struck mark, and the line still says the 0. The ground is not
      // an attack (S1): `attack: false` keeps a one-attack mark standing.
      // `by` is the caster: Killing Blow, a Paladin's Zeal and the caster's
      // damaged mark run inside the damage door for a tick as for a card's
      // Apply (D-768), where they used to reach only the card.
      // What a Ward took off it travels with it (04's Atonement and Absorption at
      // the one damage door, D-774): a tick a priest's Ward answers is a blow too.
      // And whether a SPELL struck it, and whether it is Ignite's own tick (D-775):
      // Shadowburn and Ruin read the first, Ignite the second.
      // **04's SMOLDERING LIFE** (*Each tick of your Smolder may be split as Lifebinder's
      // Flame splits a spell*; stage 3A): the tick's damage after its Ward halved, rounded
      // down, and the heal its cast recorded landed on the creatures picked
      // (`effects/chromatic-talents.mjs#landSplitTick`).
      if (split && result.damage > 0) {
        const { landSplitTick } = await import("./chromatic-talents.mjs");
        const splitDone = await landSplitTick({ dealt: result.damage, split });
        // The worked-out number is this door's own fresh object: what lands is the half.
        result.damage = splitDone.takes;
        result.parts = null;
        lines.push(...splitDone.lines);
      }
      if (result.damage > 0 && actorInWorld(actor)) {
        await actor.applyDamage(result.damage, {
          struck: true, attack: false, location: "body", type: school, by: caster, wardTook: result.wardTook ?? 0,
          spell: spellBlowOf(spell), ignite: spell?.ignite === true,
          // Each second amount of its own type (D-777), already in the damage.
          parts: result.parts ?? null, outcome: damageOutcome, healthFloor: damage?.healthFloor ?? null,
          // The Maw's own 8 Shadow reaches the creature under it (07 §14; VC-C3); nothing else does.
          mawOwn: spell?.mawOwn === true,
          // The resolver's inputs (S1): a halving before Armor Points and Ward resolves them again.
          // A split tick lands a share of the worked number, which the record no longer describes.
          mitigation: split ? null : (result.mitigationSource ?? null)
        });
      } else if (result.damage === 0 && actorInWorld(actor) && damageOutcome) {
        damageOutcome.complete = true;
      }
      lines.push(game.i18n.format(result.vulnerable ? "AZEROTH.Combat.AreaTickVulnerable" : "AZEROTH.Combat.AreaTick",
        { name: actor.name, amount: result.damage, type, spell: spellName }));
    }
  }
  if (heal !== null && heal !== undefined) {
    const health = actor.system?.health ?? { value: 0, max: 0 };
    // Read AFTER the damage above (S5): a creature that damage has just
    // put at 0 is down and is not stood up (14), and nobody at full has room.
    const down = actor.type === "npc" && (health.value ?? 0) <= 0;
    if (!down && (health.value ?? 0) < (health.max ?? 0) && actorInWorld(actor)) {
      // A Signature naming the spell restores more (08 §20, D-698), as the cast's does.
      // A class feature's tick (D-771) is no spell: it takes neither, and heals
      // as a feature, which is what 04's Gift of Nature reads.
      const feature = spell?.feature === true;
      const more = feature ? 0 : Math.max(0, Math.trunc(Number(caster?.system?.signatureEffects?.empowers?.[spellName]?.heal) || 0));
      const before = health.value ?? 0;
      // A tick's Divine Aegis schools and Miracle's unreduced heal ride to the door (D-779).
      // A Hearthfire ring heals as a Champion's branch spell (04's Kindling Heart; stage 3A).
      await actor.applyHealing(heal + more, { from: caster ?? null, givenBy: caster ? null : "other", school: spell?.castSchool ?? spell?.school ?? null, spell: !feature, feature, aegis: spell?.aegis ?? null, unreduced: spell?.unreduced === true, outcome:healingOutcome, branch: spell?.branch === true });
      const healed = (actor.system?.health?.value ?? before) - before;
      if (healed > 0) lines.push(game.i18n.format("AZEROTH.Combat.AreaTickHeal", { name: actor.name, amount: healed, spell: spellName }));
    } else if(healingOutcome&&actorInWorld(actor))healingOutcome.complete=true;
  }
  return lines;
}

/**
 * **IMMOLATION'S OTHER HALF** (07, D-757): *A creature that starts its turn
 * within 5 feet of you, or that hits you with a melee attack, takes 2 Fire
 * damage.* The start of the turn is the tick's (`AzerothCombat#_areaTicks`);
 * this is the blow. While the holder's Sustain is held, a creature striking
 * them is answered in the whenStruck row's shape (08 §20, D-692) - on the
 * ATTACKER's card, on a hit, and only a melee one (`melee`, which the roll
 * reads once the way the blow is struck is final) - with the damage the tick
 * would deal it, worked out now against the attacker's own Ward.
 *
 * @param {Actor} holder  the creature being struck
 * @param {Actor|null} attacker
 * @returns {Array<{name: string, text: string, melee: true,
 *   damage: {amount: number|null, type: string|null}, condition: object}>}
 */
export function retaliationRows(holder, attacker) {
  const out = [];
  if (!holder || !attacker || isDown(holder)) return out;
  for(const source of heldSpellRetaliations(holder)){
    const caster=fromUuidSync(source.casterUuid);
    const result=areaDamageOn({actor:attacker,caster,spell:source.spell,damage:source.damage});
    out.push({name:source.name,melee:true,
      text:game.i18n.format(result.immune?'AZEROTH.Card.AreaRetaliateImmune':'AZEROTH.Card.AreaRetaliate',{
        spell:source.name,name:holder.name,attacker:attacker.name,amount:result.damage,
        type:game.i18n.localize(AZEROTH.damageTypes[source.damage.school])}),
      signatureRetaliation:{cast:source.cast,casterUuid:source.casterUuid,holderUuid:holder.uuid,
        spellUuid:source.spellUuid,messageUuid:source.messageUuid,spellRetaliation:true},
      damage:{amount:result.immune?null:result.damage,type:source.damage.school},condition:{}});
  }
  for (const entry of holder.getFlag?.(SCOPE, "sustaining") ?? []) {
    if (sustainEntryTransferPending(entry, holder.uuid)) continue;
    const item = entry?.areaTick ? null : (holder.items?.get?.(entry?.spellId) ?? null);
    const tick = entry?.areaTick ?? item?.system?.areaTick ?? null;
    if (!hasAreaTick(tick) || tick.retaliate !== true) continue;
    const payload = tickFor(tick, { relation: relationTo({ caster: holder, actor: attacker }), kinds: kindsOfActor(attacker) });
    if (!payload?.damage) continue;
    const spell = entry.tickSpell ?? { name: entry.name ?? item?.name ?? "", school: item?.system?.school ?? null, takesSpellpower: item?.system?.takesSpellpower === true };
    const school = payload.damage.school ?? null;
    // **THE CAST'S SUCCESS LEVEL** (07 §9; D-2219): the blow back is a landing of the cast's damage,
    // so where it is this creature's first from the cast it carries the SL, shared with the tick and
    // an entry off the Sustain entry (`sustainSlForStrike`). The row keeps both numbers and the cast
    // (`spellSl`): the Apply asks again which one lands and records the creature once it has.
    const withSl = sustainSlForStrike(holder, entry.cast ?? null, attacker, { damage: payload.damage });
    const result = areaDamageOn({ actor: attacker, caster: holder, spell, damage: withSl.damage });
    const bare = withSl.added > 0 ? areaDamageOn({ actor: attacker, caster: holder, spell, damage: payload.damage }) : null;
    out.push({
      name: spell.name ?? "",
      text: game.i18n.format(result.immune ? "AZEROTH.Card.AreaRetaliateImmune" : "AZEROTH.Card.AreaRetaliate", {
        spell: spell.name ?? "", name: holder.name, attacker: attacker.name,
        amount: result.damage, type: game.i18n.localize(AZEROTH.damageTypes[school] ?? school ?? "")
      }),
      melee: true,
      ...(entry.signatureDamageCast===entry.cast&&entry.cast ? {signatureRetaliation:{cast:entry.cast,casterUuid:holder.uuid,spellUuid:entry.uuid??null}} : {}),
      ...(bare && entry.cast ? { spellSl: { cast: entry.cast, casterUuid: holder.uuid, sl: withSl.added, bare: bare.immune ? null : bare.damage } } : {}),
      damage: { amount: result.immune ? null : result.damage, type: school },
      condition: {}
    });
  }
  // **AND WHAT THE HOLDER'S TALENTS ANSWER WITH** (04's Molten Skin: *a creature that
  // hits you in melee takes Fire damage equal to your rank*; D-775), in the same
  // row's shape and on the same melee hit, worked out now against the attacker's
  // own Ward, Immune and Vulnerable. A talent's number, so no standing bonus of a
  // spell's rides it.
  for (const row of typeof holder.takenTalents === "function" ? retaliationsFor(holder.takenTalents()) : []) {
    const s = attacker.system ?? {};
    const result = resolveDamage({
      rating: row.amount, sl: 0, kind: "magical", school: row.type,
      fireTakenBonus: buffetStacks([...(attacker.effects ?? [])], game.time?.worldTime),
      ward: wardBySchool(s.ward)[row.type] ?? 0, schoolArmor: schoolArmorBySchool(s.schoolArmor)[row.type] ?? 0,
      immune: s.immune ?? [], vulnerable: s.vulnerable ?? [], slAddsToDamage: false,
      // The holder's own damage, Drawn Across on it halving it (door 25).
      dealtHalved: dealtHalvedBy(holder)
    });
    out.push({
      name: row.name,
      text: game.i18n.format(result.immune ? "AZEROTH.Card.AreaRetaliateImmune" : "AZEROTH.Card.AreaRetaliate", {
        spell: row.name, name: holder.name, attacker: attacker.name,
        amount: result.damage, type: game.i18n.localize(AZEROTH.damageTypes[row.type] ?? row.type ?? "")
      }),
      melee: row.melee === true,
      damage: { amount: result.immune ? null : result.damage, type: row.type },
      condition: {}
    });
  }
  return out;
}

/** Post the tick card's lines, in the tick's own shape. */
async function postLines(actor, lines) {
  if (!lines.length) return null;
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: lines.map(l => `<p class="azeroth-drain">${l}</p>`).join(""),
    flags: { [SCOPE]: { kind: "tick" } }
  });
}

/** A condition list in words: *Deafened, Blinded and Slowed*. */
function conditionWords(ids) {
  return game.i18n.getListFormatter().format(ids.map(id => game.i18n.localize(AZEROTH.conditions?.[id] ?? id)));
}

/** A span in words, for the card. */
function untilWords(until, casterName) {
  if (!until) return "";
  return game.i18n.format(`AZEROTH.AreaTest.Until.${until}`, { caster: casterName ?? "" });
}

/**
 * What a failure (or The Deep's success) lands on THIS creature, in words: the
 * damage, the conditions with their spans, a Bane, a lost turn. Composed off
 * `checkOutcome` for this creature's own kinds, so Nether Collapse's card says
 * *Frightened* to a demon and *Stunned, Numbed, Entangled and Prone* to anything
 * else.
 */
function outcomeWords(outcome, casterName) {
  const parts = [];
  if (outcome.damage) {
    parts.push(game.i18n.format(outcome.damage.half === true ? "AZEROTH.AreaTest.DamageHalf" : "AZEROTH.AreaTest.Damage", {
      rating: outcome.damage.rating, school: game.i18n.localize(AZEROTH.damageTypes[outcome.damage.school] ?? outcome.damage.school ?? "")
    }));
  }
  const bySpan = new Map();
  for (const { id, until } of outcome.statuses) bySpan.set(until, [...(bySpan.get(until) ?? []), id]);
  for (const [until, ids] of bySpan) parts.push([conditionWords(ids), untilWords(until, casterName)].filter(Boolean).join(" "));
  if (outcome.bane) {
    const test = outcome.bane.kind === "all"
      ? game.i18n.localize("AZEROTH.Aura.BaneAll")
      : game.i18n.format("AZEROTH.Aura.BoonKind", { kind: game.i18n.localize(AZEROTH.testKinds[outcome.bane.kind] ?? outcome.bane.kind) });
    parts.push(game.i18n.format("AZEROTH.AreaTest.Bane", { test, until: untilWords(outcome.bane.until, casterName) }));
  }
  // *It does not cross* (Ring of Fire, Stormwall; the B9a pass), said before its turn ending.
  if (outcome.stop) parts.push(game.i18n.localize("AZEROTH.AreaTest.Stop"));
  if (outcome.lose) parts.push(game.i18n.localize("AZEROTH.AreaTest.Lose"));
  // Tempest's push (D-778).
  if (outcome.forced) parts.push(game.i18n.format(outcome.forced.toward === "toward" ? "AZEROTH.AreaTest.Pulled" : "AZEROTH.AreaTest.Pushed", { feet: outcome.forced.feet }));
  return parts.join("; ");
}

/**
 * **POST A CREATURE'S RESIST CARD FOR AN AREA'S TEST** (D-757): at the start of
 * its turn in the area, or on entering it. The button is the spell card's own
 * `resistTest`, purpose `area`, naming the creature it belongs to, so its
 * owner and the GM see it and nobody else (`dice/chat.mjs`'s `data-resist-owner`
 * rule), at the caster's Spell DC as the card recorded it.
 *
 * **AND ON CROSSING ITS EDGE, AND AT ITS CASTER'S TURN** (the B9a pass; the lead:
 * *"Build the triggers"*): Ring of Fire's and Stormwall's crossing, whose card records
 * where a creature that does not cross is put back (`extra.stopAt`), and Nether Rift's
 * Test at the start of the caster's turns.
 *
 * @param {{actor: Actor, token?: TokenDocument|null, region: RegionDocument, check: object,
 *   trigger: "turn"|"enter"|"cross"|"casterTurn", caster?: Actor|null, extra?: object}} o
 * @returns {Promise<ChatMessage|null>}
 */
export async function postAreaTest({ actor, token = null, region, check, trigger, caster = null, extra = {} } = {}) {
  if (!actor || !region || !check?.resilience) return null;
  // **ONE TEST A TURN** (07's Mana Void: *starts its turn inside the area, or enters it, ... once each turn*; slice
  // SB-C): claimed in the one area queue against the turn the fight is on, so a creature that starts its turn inside
  // and steps out and back makes one Test. Out of a fight every Test is posted.
  if (check.once === "turn" && token?.id) {
    const fight = actor.activeFight?.() ?? null;
    if (fight?.started && !(await claimEntry(region, `${token.id}:test`, `${fight.id}.${fight.round}.${fight.turn}`))) return null;
  }
  const f = region.flags?.[SCOPE] ?? {};
  const spell = f.spell ?? { name: region.name };
  const dc = Number(f.dc) || null;
  const kinds = kindsOfActor(actor);
  const resilience = game.i18n.localize(AZEROTH.resiliences[check.resilience] ?? check.resilience);
  const failed = checkOutcome(check, { success: false, kinds });
  const fail = outcomeWords(failed, caster?.name ?? "");
  const pass = outcomeWords(checkOutcome(check, { success: true, kinds }), caster?.name ?? "");
  // **02 §7's BINDING ON THE AREA'S TEST** (the 4a review's MUST-FIX 3; O-411): the first Test the
  // spell asks of this creature takes the Bane. **SPENT ONLY WHEN THE CREATURE ROLLS IT** (the lead, on
  // the 4c review's Q6: *"6 - Only on creature's roll"*; D-1100): posting the card records nothing; the
  // roll records it (`dice/chat.mjs#rollResists`), so a Test posted and never rolled leaves the Bane owed.
  const binding = bindingOnArea(region, actor);
  const { renderTemplate } = foundry.applications.handlebars;
  const content = await renderTemplate("systems/azeroth-rpg/templates/chat/area-card.hbs", {
    title: spell.name ?? region.name,
    name: actor.name,
    text: game.i18n.format(AREA_TEST_WORDS[trigger] ?? AREA_TEST_WORDS.turn, {
      name: actor.name, spell: spell.name ?? region.name, resilience, dc: dc ?? "—", caster: caster?.name ?? ""
    }),
    fail: fail ? game.i18n.format("AZEROTH.AreaTest.OnFail", { outcome: fail }) : null,
    pass: pass ? game.i18n.format("AZEROTH.AreaTest.OnPass", { outcome: pass }) : null,
    testLabel: game.i18n.format("AZEROTH.Card.ResistTest", { resilience, dc: dc ?? "—" }),
    actorUuid: actor.uuid,
    resilience: check.resilience,
    dc,
    // The conditions this Test resists - what its failure lands on THIS
    // creature - so a Boon *against* one of them reaches it (07's Hallowed
    // Ground; `dice/chat.mjs#resistedBy`).
    against: failed.statuses.map(s => s.id).join(",")
  });
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor, token: token ?? undefined }),
    content,
    flags: { [SCOPE]: {
      kind: "areaTest",
      // What the cast laid on this Test (02 §7's Binding), read at the press (`dice/chat.mjs#rollResists`).
      ...(binding ? { resistBanes: [{ name: game.i18n.localize("AZEROTH.Essence.Empower.binding"), banes: 1, binding: true }] } : {}),
      area: {
        sceneId: region.parent?.id ?? null, regionId: region.id, cast: f.cast ?? null,
        ...(f.signatureDamageCast ? { signatureDamageCast: f.signatureDamageCast, signatureMessageId: f.messageId } : {}),
        caster: f.caster ?? null, source: f.source ?? null, spell, dc, trigger,
        check: foundry.utils.deepClone(check), actorUuid: actor.uuid,
        // The creature's own token, which the Test's link back to this card
        // names (the final review of D-757: a Test is made once, and recorded).
        tokenId: token?.id ?? null,
        // What a condition the failure lays carries (D-778): the escape 07 gives a
        // held creature (Rimebind, Thornguard) and the caster's Permafrost on a Slowed.
        escape: cleanEscape(f.escape ?? null),
        slowing: Number(f.slowing?.feet) > 0 ? { feet: Math.trunc(Number(f.slowing.feet)), source: String(f.slowing.source ?? "") } : null,
        // Where a creature that does not cross is put back (the B9a pass).
        ...(extra?.stopAt && Number.isFinite(Number(extra.stopAt.x)) && Number.isFinite(Number(extra.stopAt.y))
          ? { stopAt: { x: Math.round(Number(extra.stopAt.x)), y: Math.round(Number(extra.stopAt.y)) } } : {})
      }
    } }
  });
}

/** The words an area's Test card opens on, by the moment it is made at (D-757; the B9a pass). */
const AREA_TEST_WORDS = Object.freeze({
  turn: "AZEROTH.AreaTest.Turn",
  enter: "AZEROTH.AreaTest.Enter",
  cross: "AZEROTH.AreaTest.Cross",
  casterTurn: "AZEROTH.AreaTest.CasterTurn",
  // Standing in the area as it is placed (`placeAreaTests`).
  place: "AZEROTH.AreaTest.Place"
});

/**
 * **WHERE A CREATURE THAT DOES NOT CROSS IS PUT BACK** (07's Ring of Fire and Stormwall:
 * *on a failure it does not cross*; the B9a pass): the token's position at the start of
 * the crossing, snapped as core snaps a token, then that position as it stands, then the
 * move's own waypoints before the crossing walked back towards its origin - the first on
 * the side of the edge the creature crossed FROM, judged on the DOCUMENT
 * (`testInsideRegion`), through the law's own pick (`rules/area-ticks.mjs#stopPoint`).
 * Null where none is, and the card then says the creature could not be put back.
 *
 * @param {TokenDocument} document
 * @param {RegionDocument} region
 * @param {Array<{x: number, y: number}>} path  the move's origin and passed waypoints
 * @param {{type: "enter"|"exit", from: {x: number, y: number}|null}} crossed
 * @returns {{x: number, y: number}|null}
 */
function stopAtOf(document, region, path, crossed) {
  // An EXIT starts inside the area, an ENTER outside it (14.367's segment contract).
  const inside = crossed.type === "exit";
  const onSide = p => document.testInsideRegion(region, { x: p.x, y: p.y }) === inside;
  let snapped = null;
  try {
    snapped = crossed.from && typeof document.getSnappedPosition === "function" ? document.getSnappedPosition(crossed.from) : null;
  } catch {
    snapped = null;
  }
  const before = [];
  for (const p of path ?? []) {
    let same = false;
    try {
      same = onSide(p);
    } catch {
      same = false;
    }
    if (!same) break;
    before.push(p);
  }
  return stopPoint([snapped, crossed.from, ...before.reverse()], onSide);
}

/**
 * **POST A CREATURE'S TEST FOR A SPELL'S SPLASH AROUND ITS TARGET** (07's Stormfury:
 * *Every creature within 15 feet of it makes a Reflex Resilience Test against your Spell
 * DC or takes 10 Nature damage*; the B8a pass). The area Test card `postAreaTest` posts,
 * through the same template and the spell card's own Resist door (purpose `area`), so the
 * Test is made once, recorded on its card, and its failure's damage lands through
 * `strikeFromArea` (`areaTestOutcome`) - and a pass lands nothing. No Region carries it: the
 * card names the cast it came from, the caster and the target it splashed around.
 *
 * @param {{actor: Actor, token?: TokenDocument|null, check: object, caster?: Actor|null,
 *   spell?: object, dc?: number|null, cast?: string|null, source?: object|null, around?: string,
 *   feet?: number}} o
 * @returns {Promise<ChatMessage|null>}
 */
export async function postSplashTest({ actor, token = null, check, caster = null, spell = {}, dc = null, cast = null, source = null, around = "", feet = 0 } = {}) {
  if (!actor || !check?.resilience) return null;
  const kinds = kindsOfActor(actor);
  const resilience = game.i18n.localize(AZEROTH.resiliences[check.resilience] ?? check.resilience);
  const fail = outcomeWords(checkOutcome(check, { success: false, kinds }), caster?.name ?? "");
  const { renderTemplate } = foundry.applications.handlebars;
  const content = await renderTemplate("systems/azeroth-rpg/templates/chat/area-card.hbs", {
    title: spell?.name ?? "",
    name: actor.name,
    text: game.i18n.format("AZEROTH.Splash.Test", { name: actor.name, spell: spell?.name ?? "", around, feet, resilience, dc: dc ?? "—" }),
    fail: fail ? game.i18n.format("AZEROTH.AreaTest.OnFail", { outcome: fail }) : null,
    pass: game.i18n.localize("AZEROTH.Splash.OnPass"),
    testLabel: game.i18n.format("AZEROTH.Card.ResistTest", { resilience, dc: dc ?? "—" }),
    actorUuid: actor.uuid,
    resilience: check.resilience,
    dc,
    against: ""
  });
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor, token: token ?? undefined }),
    content,
    flags: { [SCOPE]: {
      kind: "areaTest",
      area: {
        sceneId: token?.parent?.id ?? null, regionId: null, cast: cast ?? null,
        caster: caster?.uuid ?? null, source: source ?? null, spell, dc: Number(dc) || null, trigger: "splash",
        check: foundry.utils.deepClone(check), actorUuid: actor.uuid,
        tokenId: token?.id ?? null, escape: null, slowing: null
      }
    } }
  });
}

/**
 * **A DEVICE'S TEST ON ONE CREATURE** (08 §13's Net-o-Matic, Salt Shaker and the Bomb Dispenser's bomb;
 * Phase 10): the splash card's shape, with the device's own words and both outcomes said, so the creature's
 * Resist runs through the one door (purpose `area`, `areaTestOutcome`): the failure's damage through
 * `strikeFromArea` as an item's (no spell bonus, Body Armor Points or Ward), its conditions with their
 * spans, a pass's half, and the escape a failure's Entangled carries.
 *
 * @param {{actor: Actor, token?: TokenDocument|null, check: object, caster?: Actor|null, device?: object,
 *   dc?: number|null, escape?: object|null, text?: string, record?: object|null}} o
 * @returns {Promise<ChatMessage|null>}
 */
export async function postDeviceTest({ actor, token = null, check, caster = null, device = {}, dc = null, escape = null, text = "", record = null } = {}) {
  if (!actor || !check?.resilience) return null;
  const kinds = kindsOfActor(actor);
  const resilience = game.i18n.localize(AZEROTH.resiliences[check.resilience] ?? check.resilience);
  const failed = checkOutcome(check, { success: false, kinds });
  const fail = outcomeWords(failed, caster?.name ?? "");
  const pass = outcomeWords(checkOutcome(check, { success: true, kinds }), caster?.name ?? "");
  const spell = { name: device?.name ?? "", school: null, item: true, isSpell: false };
  const { renderTemplate } = foundry.applications.handlebars;
  const content = await renderTemplate("systems/azeroth-rpg/templates/chat/area-card.hbs", {
    title: spell.name,
    name: actor.name,
    text,
    fail: fail ? game.i18n.format("AZEROTH.AreaTest.OnFail", { outcome: fail }) : null,
    pass: pass ? game.i18n.format("AZEROTH.AreaTest.OnPass", { outcome: pass }) : game.i18n.localize("AZEROTH.GearDevice.PassNothing"),
    testLabel: game.i18n.format("AZEROTH.Card.ResistTest", { resilience, dc: dc ?? "—" }),
    actorUuid: actor.uuid,
    resilience: check.resilience,
    dc,
    against: failed.statuses.map(st => st.id).join(",")
  });
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor, token: token ?? undefined }),
    content,
    flags: { [SCOPE]: {
      kind: "areaTest",
      // The device and who used it, for the animation phase (`rules/gear-devices.mjs#DEVICE_CARD_FLAG`).
      ...(record ? { gearDevice: record } : {}),
      area: {
        sceneId: token?.parent?.id ?? null, regionId: null, cast: null,
        caster: caster?.uuid ?? null, source: null, spell, dc: Number(dc) || null, trigger: "device",
        check: foundry.utils.deepClone(check), actorUuid: actor.uuid,
        tokenId: token?.id ?? null, escape: cleanEscape(escape ?? null), slowing: null
      }
    } }
  });
}

/**
 * The span the CASTER's next turn start gives a condition (Starweave's *until
 * the start of your next turn*): v14's `turnStart` expiry keyed on the caster's
 * own combatant (D-628's rule, the other creature's turn), or null out of a
 * fight, where it holds until it is taken off.
 */
function casterTurnStart(caster, fight) {
  if (!caster || !fight?.started) return null;
  const combatant = fight.getCombatantsByActor?.(caster)?.[0] ?? null;
  if (!combatant) return null;
  return {
    duration: { value: 1, units: "turns", expiry: "turnStart" },
    start: { combat: fight.id, combatant: combatant.id, round: fight.round, turn: fight.turn, time: game.time.worldTime }
  };
}

/**
 * One condition a Test landed, with its span: A1's own **Ends** (no clock), the
 * end of its next turn, the start of the caster's next, or *until it leaves* -
 * the area named on the effect, which the leavers' sweep reads
 * (`canvas/sustained-areas.mjs#sweepLeavers`). A condition the creature
 * already carried stands on its own and is not given the area's span.
 */
async function landCondition(actor, id, until, area, caster, { messageId = null } = {}) {
  if (!AZEROTH.conditions?.[id]) return null;
  // 07's Prismatic Shield: no condition from a spell of the school its caster named (D-2237).
  if (prismaticRefuses(actor, area?.spell?.school ?? null, id)) return null;
  // 07 §14's Hollow Calm (*cannot be Frightened by any creature but you*; VC-C2): the area's caster is who frightens.
  if (hollowCalmRefuses([...(actor.effects ?? [])], id, caster?.uuid ?? null)) return null;
  // 07 §14's N'Zoth's Maw (*no creature can ... affect it*; VC-C3): no area lays a condition on a creature under it.
  if (refuseMaw(actor, { by: caster, quiet: true })) return null;
  const had = actor.statuses?.has?.(id) === true;
  const fight = actor.activeFight?.() ?? null;
  // `turnStart` is the creature's own next turn start (07 §14's Pall of Whispers and The Deep Rises).
  const timing = until === "endOfNextTurn" ? "endOfNextTurn" : until === "endOfTurn" ? "endOfTurn"
    : until === "turnStart" ? "nextTurnOrRound"
    : until === "casterTurnStart" ? casterTurnStart(caster, fight) : null;
  const effect = await applyCondition(actor, id, { until: timing });
  if (effect && until === "leaves" && !had) {
    await effect.setFlag(SCOPE, LEAVES_FLAG, { sceneId: area.sceneId ?? null, regionId: area.regionId ?? null });
  }
  // **07's NATURE'S GRASP** (the B9a pass): *... or be **Entangled** and unable to make
  // Opportunity Attacks while it is held* - the bar rides the Entangled the Test laid
  // (`rules/struck-tests.mjs#barredFromOpportunity`), and the effect names the Test card,
  // so a hit turned into a miss takes it back off (`effects/struck-tests.mjs`). A
  // condition the creature already carried is its own, and is left unmarked.
  if (effect && area?.struck && !had) {
    const marks = { [`flags.${SCOPE}.${STRUCK_OF_FLAG}`]: messageId };
    if (area.struck.noOpportunity === true) marks[`flags.${SCOPE}.${NO_OPPORTUNITY_FLAG}`] = { condition: id, source: area.spell?.name ?? "" };
    await effect.update(marks);
  }
  // **THE TEST 07 GIVES A HELD CREATURE** (Rimebind's and Thornguard's *it may repeat
  // the Test at the end of each of its turns*; D-778, O-159): the escape the area's
  // cast recorded rides the Entangled it lands, for the prompt at the end of each of
  // the creature's turns (`AzerothCombat#_escapePrompts`).
  const escape = cleanEscape(area?.escape ?? null);
  if (effect && escape?.condition === id) await effect.setFlag(SCOPE, ESCAPE_FLAG, escape);
  // 04's Permafrost on a Slowed the caster's area lays (D-778, O-165).
  if (effect && id === "slowed" && Number(area?.slowing?.feet) > 0) await addSlowedFeet(effect, area.slowing);
  return effect;
}

/**
 * **WHAT AN AREA'S TEST LANDS** (D-757), from the spell card's own Resist door
 * (`dice/chat.mjs#resistTestFromCard`, purpose `area`): the outcome of the
 * check the card carries, for this creature's kinds, written by whoever pressed
 * the button - the creature's owner or the GM. Each part is said in a line.
 * **Landed once**: the door records the Test on the card first
 * (`dice/annotate.mjs#recordAreaTest`) and calls this only where that record
 * was written (the final review of D-757).
 *
 * @param {{actor: Actor, message: ChatMessage, result: ChatMessage|null}} o
 * @returns {Promise<object|null>}  the outcome landed
 */
export async function areaTestOutcome({ actor, message, result } = {}) {
  const area = message?.flags?.[SCOPE]?.area ?? null;
  if (!actor || !area?.check || !result || areaTransferRefusal(area)) return null;
  const success = result.rolls?.[0]?.outcome?.success === true;
  const outcome = checkOutcome(area.check, { success, kinds: kindsOfActor(actor) });
  const caster = actorOf(area.caster);
  const spellName = area.spell?.name ?? "";
  const lines = [];
  const landed = [];
  const describeLanded = () => {
    if (landed.length) lines.push(game.i18n.format("AZEROTH.AreaTest.Landed", { name: actor.name, conditions: conditionWords(landed), spell: spellName }));
    landed.length = 0;
  };
  const interrupted = async () => {
    describeLanded();
    lines.push(game.i18n.localize("AZEROTH.AreaTest.TransferInterrupted"));
    await postLines(actor, lines);
    return null;
  };
  // Signature damage was delivered on the GM while recording this save.
  // The owner's continuation handles only the remaining non-damage riders.
  // **02 §7's POTENT ON A FAILED AREA TEST** (the 4a review's MUST-FIX 2): the area's first strike on
  // this creature rises, off the Region the card names, and is recorded once it has landed.
  if (outcome.damage && !area.signatureDamageCast) {
    const region = area.regionId ? game.scenes?.get(area.sceneId ?? "")?.regions?.get(area.regionId) ?? null : null;
    const rise = potentForStrike(region, actor, { damage: outcome.damage });
    // **AND THE CAST'S SUCCESS LEVEL** on this creature's first landing from the area (07 §9; D-2219).
    const withSl = castSlForStrike(region, actor, { damage: rise.damage });
    const damageOutcome = {};
    lines.push(...await strikeFromArea({ actor, caster, spell: area.spell ?? {}, damage: withSl.damage, damageOutcome }));
    if (rise.rose > 0 && strikeLanded({ damageOutcome })) await recordAreaMark(region, "potentStruck", actor.uuid);
    if (withSl.added > 0 && damageOutcome.dealtDamage === true) await recordAreaMark(region, "slStruck", actor.uuid);
  }
  if (areaTransferRefusal(area)) return interrupted();
  // **THE ESCAPE A CHECK'S FAILURE CARRIES** (04's Anchor of Ages; the 3B review, M2): a
  // check row may name its own way out (`fail.escape`, stamped at the cast with the caster's
  // Spell DC), which a failure's condition takes before the area's - the area's is 07's
  // and names the spell's own Test.
  const checkEscape = success ? null : cleanEscape(area.check?.fail?.escape ?? null);
  const landingArea = checkEscape ? { ...area, escape: checkEscape } : area;
  for (const { id, until } of outcome.statuses) {
    if (await landCondition(actor, id, until, landingArea, caster, { messageId: message.id })) landed.push(id);
    if (areaTransferRefusal(area)) return interrupted();
  }
  // **THE POISON A ZONE'S TEST NAMES** (14's Vent the Section, D-809; D12): the carrier,
  // laid on a failure at the area's DC, which holds Poisoned itself - never the bare
  // condition beside it.
  if (!success && area.check?.afflict?.key) {
    const { afflictPoison } = await import("../dice/afflictions-workflows.mjs");
    await afflictPoison({ victim: actor, name: area.check.afflict.name ?? spellName, key: area.check.afflict.key, dc: area.dc ?? null,
      resilience: area.check.resilience ?? "body", carried: 1, by: caster });
    landed.push("poisoned");
  }
  describeLanded();
  // **07 §12's WITHERING SANDS** (*If it also fails ... it gains Decay 1*; D-865): the
  // failure's Decay, laid by the caster's hand through the one writer. No GM-absent refusal is
  // needed (the 2a review, L2): this lands on the client that rolled the creature's own Test
  // (`dice/chat.mjs`' Resist door, `data-resist-owner`), which owns the creature it writes.
  if (Number(outcome.decay) > 0) {
    const laid = await layDecay({ victim: actor, value: outcome.decay, by: caster, source: spellName });
    lines.push(decayLine(laid, { spell: spellName }));
  }
  if (areaTransferRefusal(area)) return interrupted();
  // **02's DESECRATION** (D-938: *its Ward against Shadow is reduced by your Charisma modifier,
  // to no lower than 0, until the start of its next turn*): one laid effect, through the
  // Death Knight's door (`effects/death-knight.mjs#layWardDrop`).
  // **AND A PLAGUE CONTRACTED** (D-962): the knight's own carrier, through Plague's one door.
  if (outcome.plague) {
    const { layPlague } = await import("./death-knight.mjs");
    lines.push(await layPlague({ victim: actor, kind: outcome.plague, by: caster }));
  }
  if (outcome.wardDrop) {
    const { layWardDrop } = await import("./death-knight.mjs");
    lines.push(await layWardDrop({ victim: actor, ...outcome.wardDrop, by: caster, source: spellName }));
  }
  // **07 §14's PALL OF WHISPERS** (*and has no Reaction until the start of its next turn*): the reaction bar `canReact`
  // and the budget read, keyed to this Test's card so a second failure replaces it.
  if (outcome.noReaction) {
    const { reactionBarEffect } = await import("../rules/reaction-bar.mjs");
    const { untilNextTurnOrRound } = await import("./durations.mjs");
    const prior = (actor.effects ?? []).filter(e => e.flags?.[SCOPE]?.reactionBar?.cardUuid === message.uuid).map(e => e.id);
    if (prior.length) await actor.deleteEmbeddedDocuments("ActiveEffect", prior);
    await actor.createEmbeddedDocuments("ActiveEffect", [reactionBarEffect({
      actorUuid: actor.uuid, cardUuid: message.uuid, timing: untilNextTurnOrRound(actor) ?? {},
      name: game.i18n.format("AZEROTH.SlRider.NoReactionName", { spell: spellName })
    })]);
    lines.push(game.i18n.format("AZEROTH.SlRider.NoReactionLanded", { name: actor.name, spell: spellName }));
  }
  if (outcome.bane) {
    // A Bane on this kind of Test UNTIL the end of its next turn - lasting,
    // never spent by the next roll (`rules/banes.mjs`' `lasting`).
    const laid = await layBane({ victim: actor, kind: outcome.bane.kind, banes: 1, source: spellName, by: caster, lasting: true });
    if (laid) lines.push(game.i18n.format("AZEROTH.AreaTest.BaneLaid", { name: actor.name, spell: spellName }));
  }
  if (areaTransferRefusal(area)) return interrupted();
  // **IT DOES NOT CROSS** (07's Ring of Fire and Stormwall: *on a failure it does not
  // cross and its turn ends*; the B9a pass): put back where the card recorded it stood
  // on its own side of the edge, through the one door that moves a creature it did not
  // walk - here, on the client that rolled its Test, which owns it - and then its turn.
  if (outcome.stop) {
    const scene = game.scenes?.get(area.sceneId ?? "") ?? null;
    const token = (area.tokenId ? scene?.tokens?.get(area.tokenId) : null) ?? actor.getActiveTokens?.(false, true)?.find(t => t.parent?.id === scene?.id) ?? null;
    const back = await putBack({ token, to: area.stopAt ?? null, name: actor.name });
    lines.push(game.i18n.format(back.moved ? "AZEROTH.AreaTest.PutBack" : "AZEROTH.AreaTest.NotPutBack", { name: actor.name, spell: spellName }));
  }
  if (areaTransferRefusal(area)) return interrupted();
  if (outcome.lose) {
    const fight = actor.activeFight?.() ?? null;
    const combatant = fight?.getCombatantsByActor?.(actor)?.[0] ?? null;
    if (combatant) {
      // Through the combatant's own door, queued with every other write to its
      // budget on this client (D-761), rather than a read-and-write beside them.
      await combatant.loseTurn();
      lines.push(game.i18n.format("AZEROTH.AreaTest.Lost", { name: actor.name, spell: spellName }));
    }
  }
  if (areaTransferRefusal(area)) return interrupted();
  // **THE FORCED MOVE A FAILURE MAKES** (07's Tempest: *is pushed 10 feet toward the
  // edge*; D-778, the lead on O-158: *"Yes."*): away from the area's own centre,
  // through the one door - the creature's token on the area's scene, here, on the
  // client that rolled the Test (the creature's owner, or the GM).
  if (outcome.forced) {
    const scene = game.scenes?.get(area.sceneId ?? "") ?? null;
    const region = scene?.regions?.get?.(area.regionId ?? "") ?? null;
    const token = (area.tokenId ? scene?.tokens?.get(area.tokenId) : null) ?? actor.getActiveTokens?.(false, true)?.find(t => t.parent?.id === scene?.id) ?? null;
    const r = await forceMove({ token, from: region ? regionCentreOf(region) : null, feet: outcome.forced.feet, toward: outcome.forced.toward, by: caster, name: actor.name });
    lines.push(forcedWords(r, { toward: outcome.forced.toward, source: spellName }));
  }
  await postLines(actor, lines);
  return outcome;
}

/**
 * **NETHER RIFT'S TEST AT ITS CASTER'S TURN** (07: *At the start of each of your turns
 * every creature within 30 feet of the center makes a Body Resilience Test against your
 * Spell DC or is pulled 15 feet toward it*; the B9a pass, the lead: *"Build the
 * triggers"*), on the active GM's client at the start of the caster's own turn - the
 * turn's work runs it after the upkeep, so an area whose Sustain went unpaid pulls
 * nobody. Every area on the scene this caster's cast placed whose forced move is made at
 * the caster's turn (`rules/area-ticks.mjs#casterTurnCheck`, off the Region's `forced`),
 * still standing, and every creature within the move's feet of its centre - measured to
 * the nearest of each creature's spaces (`canvas/footprints.mjs#feetToPoint`, D-732), the
 * caster among them, as *every creature* reads - is posted its Test card, the failure's
 * pull landed by the card's own door (`areaTestOutcome`). A creature that is down, and a
 * token the GM has hidden, makes no Test. Answers how many cards were posted.
 *
 * @param {Scene} scene
 * @param {Actor} caster  whose turn it is
 * @param {TokenDocument|null} [token]  the caster's token on this scene
 * @returns {Promise<number>}
 */
export async function casterTurnTests(scene, caster, token = null) {
  if (!isWriter() || !scene?.regions || !caster || !sceneInWorld(scene)) return 0;
  const now = worldClock();
  let posted = 0;
  for (const region of [...scene.regions].sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
    const f = region.flags?.[SCOPE] ?? {};
    if (!f.cast) continue;
    const source = f.source ?? null;
    // The caster is the card's (the review, S3), or the token it recorded as the source.
    const theirs = f.caster === caster.uuid
      || Boolean(token && source?.tokenId === token.id && (!source.sceneId || source.sceneId === scene.id));
    if (!theirs) continue;
    const forced = cleanForced(f.forced ?? null);
    const check = casterTurnCheck(forced);
    if (!check) continue;
    const row = areaRecord(region);
    if (row && (row.transferPending === true || staleIn(scene, [row], now).length)) continue;
    const centre = regionCentreOf(region);
    if (!centre) continue;
    const within = Number(forced.within) || 0;
    const reached = [...(scene.tokens ?? [])]
      .filter(t => t.actor && t.hidden !== true && !isDown(t.actor))
      .filter(t => (feetToPoint(t, centre) ?? Infinity) <= within + 1e-6)
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));
    for (const t of reached) {
      if (!tokenInWorld(t) || !regionInWorld(region)) continue;
      if (await postAreaTest({ actor: t.actor, token: t, region, check, trigger: "casterTurn", caster })) posted++;
    }
  }
  return posted;
}

/** The casts whose placement Tests this client has claimed, so two passes never post twice. */
const PLACE_CLAIMS = new Set();

/**
 * **THE TESTS OF THE CREATURES STANDING IN AN AREA AS IT IS PLACED** (07: *Every creature in
 * the area makes a Reflex Resilience Test against your Spell DC. On a failure it takes 3 Fel
 * damage, and half of that, rounded down, on a success*; the lead's playtest of Rain of Chaos),
 * on the active GM's client once the Region exists. The Region records the check and the
 * creatures the card already handles (`rules/area-place.mjs#placeTestPlan`, written by
 * `dice/chat.mjs#regionFlagsFromCard`); every other creature inside, standing and not hidden by
 * the GM, the caster included, is posted its Resist card, and the card's own door lands the
 * outcome (`areaTestOutcome`). **Once a cast**: the claim is written on the spell's card before
 * the first Test is posted, so an area taken off and put down again, or copied, posts nothing.
 * Answers how many cards were posted.
 *
 * @param {RegionDocument} region
 * @returns {Promise<number>}
 */
export async function placeAreaTests(region) {
  if (!isWriter()) return 0;
  const f = region?.flags?.[SCOPE] ?? {};
  const plan = f.placeTest ?? null;
  const scene = region?.parent ?? null;
  if (!f.cast || !plan?.check?.resilience || !scene?.tokens || !sceneInWorld(scene) || !regionInWorld(region)) return 0;
  if (PLACE_CLAIMS.has(f.cast)) return 0;
  const message = f.messageId ? game.messages?.get(f.messageId) ?? null : null;
  if (message?.flags?.[SCOPE]?.placeTested === true) return 0;
  PLACE_CLAIMS.add(f.cast);
  if (message) await message.setFlag(SCOPE, "placeTested", true);
  const caster = actorOf(f.caster);
  const rows = [...scene.tokens].map(t => {
    let inside = false;
    try {
      inside = Boolean(t.actor) && t.testInsideRegion(region) === true;
    } catch {
      inside = false;
    }
    return { id: t.id, actorUuid: t.actor?.uuid ?? null, inside, hidden: t.hidden === true, down: isDown(t.actor) };
  });
  let posted = 0;
  for (const id of placeTestTargets(rows, { covered: plan.covered ?? [] })) {
    const token = scene.tokens.get(id);
    if (!token?.actor || !tokenInWorld(token) || !regionInWorld(region)) continue;
    if (await postAreaTest({ actor: token.actor, token, region, check: plan.check, trigger: "place", caster })) posted++;
  }
  return posted;
}

/** The fight a move on this scene is judged in: the mover's own, else the scene's started one. */
function fightOn(scene, actor) {
  const own = actor?.activeFight?.() ?? null;
  if (own?.started) return own;
  return (game.combats ?? []).find(c => c.started && fightOnScene(c, scene, game.scenes)) ?? null;
}

/**
 * **WHAT ENTERING AN AREA DOES** (D-757), on the active GM's client, off the
 * move itself: every placed area on the scene whose descriptor strikes or
 * Tests a creature ENTERING it, entered on this move's own path - core's
 * `segmentizeRegionMovementPath` over the origin and the passed waypoints
 * (14.367), which is exact where the document's position is interpolated.
 *
 * - **Damage on entering** (Rain of Fire, Wall of Flame, Doomfall, Starfall:
 *   *the first time it enters the area on a turn*; Flamestrike and Rain of
 *   Chaos: every entry for a round after the cast) - the area remembers, per
 *   creature, the turn it last entered on (`firstEntry`).
 * - **A Test on entering** (Frozen Ground, Hailstorm, Thornguard, Entangling
 *   Vines, Rimebind) - the mover's Resist card.
 *
 * **Only in a started fight.** *On a turn* is a fight's word, and an area's
 * start-of-turn tick has no clock outside one either (the implementer's
 * reading, D-757). An area that no longer stands strikes nobody.
 *
 * **Once per cast on a move** (the final review of D-757): two Regions carrying
 * one cast - a card placed twice before its door refused that, or a Region
 * copied by hand - are one area to the creature entering them, as the tick
 * already reads them (`AzerothCombat`'s `tickSources`). **And the first entry
 * on a turn is claimed inside the one queue** (`claimEntry`), so two moves
 * judged at once cannot both strike.
 *
 * **Nothing is entered by a token PUT somewhere** (`rules/movement.mjs
 * #creatureMoved`): an undo, a paste, and a path displaced from end to end - a
 * GM's reposition from the token's sheet, a teleport Region's - are not a
 * creature moving, which is core's own reading for its Regions (14.367,
 * `teleport-token.mjs`: *Displacement does not trigger teleportation*). A
 * blink, a creature's own teleport, still enters.
 *
 * @param {TokenDocument} document
 * @param {object} movement  the TokenMovementOperation
 * @param {object} [operation]  the update operation `moveToken` hands over
 * @returns {Promise<number>} how many areas the move entered
 */
export async function enterAreas(document, movement, operation = {}) {
  if (!isWriter() || !creatureMoved(movement, operation)) return 0;
  const scene = document?.parent ?? null;
  const actor = document?.actor ?? null;
  if (!scene?.regions || !actor || !movement?.passed?.waypoints?.length || !sceneInWorld(scene)) return 0;
  const fight = fightOn(scene, actor);
  // **A STANDING TRAP SPRINGS OUTSIDE A FIGHT TOO** (the lead, 2026-10-22, on 04's
  // Shadow Trap: *"Also outside a fight"*): the trap is the one thing an area does on
  // entering with no fight running; everything else below waits for one.
  const inFight = Boolean(fight?.started);
  if (inFight && fight.combatants.some(c => c.tokenId === document.id && c.isDefeated)) return 0;
  const path = [movement.origin, ...movement.passed.waypoints];
  const now = worldClock();
  const turnKey = inFight ? `${fight.id}.${fight.round}.${fight.turn}` : null;
  const ENTER = CONST.REGION_MOVEMENT_SEGMENTS.ENTER;
  const seen = new Set();
  let entered = 0;
  for (const region of scene.regions) {
    const f = region.flags?.[SCOPE] ?? {};
    if(f.equipmentMine){
      if(await triggerEquipmentMine({region,document,path,enterType:ENTER}))entered++;
      continue;
    }
    if(f.endTurnDamage?.touch===true){
      const {deliverGroundTouchDamage}=await import('./end-turn-damage.mjs');
      const result=await deliverGroundTouchDamage({region,document,movement,path,enterType:ENTER});
      if(result.ok){
        entered++;
        if(result.lines?.length && tokenInWorld(document) && regionInWorld(region) && actorInWorld(actor)) await postLines(actor,result.lines);
      }
      else if(!['notContact','context'].includes(result.reason))console.warn('azeroth-rpg | ground touch damage unresolved',result.reason);
      continue;
    }
    if (f.featureKey === "snare") {
      if (await triggerSnareRegion({ region, document, path, enterType: ENTER, inflict: inflictCondition })) entered++;
      continue;
    }
    // **A STANDING TRAP, SPRUNG** (04's Shadow Trap: *The first enemy to come within 5
    // feet of it is **Entangled** until it spends an action and passes a Reflex
    // Resilience Test against your Spell DC*; the Legacy branches' door 26): the first
    // of the setter's enemies whose own move enters it, in a started fight. Claimed
    // once in the one area queue, so two moves judged together spring it once; the
    // condition lands through the one landing door with the escape the Use resolved,
    // and the trap is gone - *the first*.
    const trap = cleanTrap(f[TRAP_FLAG] ?? null);
    if (trap) {
      if (await springTrap({ region, trap, document, actor, path, fight: inFight ? fight : null, scene, ENTER })) entered++;
      continue;
    }
    const tick = f.areaTick;
    if (!f.cast || !hasAreaTick(tick)) continue;
    // **FROZEN RUNE WAITS WHETHER OR NOT A FIGHT DOES** (the B9a pass; the lead's ruling
    // on 04's Shadow Trap, *"Also outside a fight"*, read for the one spell of that
    // shape): a Test made by the FIRST creature ever to enter is a trap's, and is the one
    // thing below an area does with no fight running.
    const firstOnly = (tick.checks ?? []).some(c => c.first === true);
    if (!inFight && !firstOnly) continue;
    if (seen.has(f.cast)) continue;
    const striking = inFight && tick.enter?.rating !== null && tick.enter?.rating !== undefined;
    const testing = (tick.checks ?? []).some(c => (c.on === "enter" || c.on === "both") && (inFight || c.first === true));
    // **A CROSSING OF THE EDGE** (07's Ring of Fire and Stormwall; the B9a pass, the lead:
    // *"Build the triggers"*): in either direction, so an EXIT is one too.
    const crossing = inFight && (tick.checks ?? []).some(c => c.on === "cross");
    // Tempest's Test on entering, whose only outcome is the push (D-778).
    const pushing = inFight ? forcedCheck(cleanForced(f.forced ?? null)) : null;
    if (!striking && !testing && !pushing && !crossing) continue;
    const row = areaRecord(region);
    if (row && (row.transferPending === true || staleIn(scene, [row], now).length)) continue;
    let segments = [];
    try {
      segments = document.segmentizeRegionMovementPath(region, path);
    } catch {
      segments = [];
    }
    const into = segments.some(s => s.type === ENTER);
    const crossed = crossing ? crossingOf(segments, { enter: ENTER, exit: CONST.REGION_MOVEMENT_SEGMENTS.EXIT }) : null;
    if (!into && !crossed) continue;
    seen.add(f.cast);
    entered++;
    const caster = actorOf(f.caster);
    const casterToken = casterTokenOn(scene, f.source ?? null, caster);
    const relation = relationTo({ caster, casterToken, actor, token: document, fight: inFight ? fight : null });
    // The creatures the cast named, which a row that spares them lets be (the B9a pass).
    const named = Array.isArray(f.named) && f.named.includes(actor.uuid);
    if (crossed) {
      // *A creature crossing the ring in either direction makes a Reflex Resilience Test*:
      // once on this move, where it would be put back recorded on its card.
      const checks = checksFor(tick, "cross", { relation, named, immune: [...(actor.system?.immune ?? [])] });
      const stopAt = checks.some(c => c.fail?.stop === true) ? stopAtOf(document, region, path, crossed) : null;
      for (const check of checks) {
        if (tokenInWorld(document) && regionInWorld(region)) await postAreaTest({ actor, token: document, region, check, trigger: "cross", caster, extra: { stopAt } });
      }
    }
    if (!into) continue;
    if (striking) {
      const damage = enterFor(tick, { relation, sl: f.sl ?? null });
      const inSpan = !(Number(tick.enter.rounds) > 0) || !areaLapsed({ lasts: { rounds: tick.enter.rounds }, placedAt: f.placedAt ?? null }, now);
      // *The first time it enters the area on a turn*: claimed in the queue,
      // read and written as one (`sustained-areas.mjs#claimEntry`).
      const first = damage && inSpan && tick.enter.once ? await claimEntry(region, document.id, turnKey) : true;
      // The claim waited in the queue: the mover and the area are asked again
      // (the full-suite fix of D-757), as `strikeFromArea` asks of the creature.
      if (damage && inSpan && first && !isDown(actor) && tokenInWorld(document) && regionInWorld(region)) {
        if (f.signatureDamageCast) {
          const { deliverSignatureAreaDamage } = await import('./signature-area-delivery.mjs');
          const message = game.messages.get(f.messageId);
          // Snapshot after claimEntry, which itself changes the Region flags.
          const saved = JSON.stringify(region.flags?.[SCOPE]);
          const eventId = tick.enter.once ? turnKey : movement.id;
          const valid = () => isWriter() && tokenInWorld(document) && document.actor === actor
            && regionInWorld(region) && sceneInWorld(scene) && !isDown(actor)
            && fightOn(scene, actor) === fight && fight.started
            && `${fight.id}.${fight.round}.${fight.turn}` === turnKey
            && JSON.stringify(region.flags?.[SCOPE]) === saved
            && actorOf(f.caster) === caster && casterTokenOn(scene, f.source ?? null, caster) === casterToken
            && relationTo({ caster, casterToken, actor, token: document, fight }) === relation
            && !staleIn(scene, [areaRecord(region)], worldClock()).length
            && (!(Number(tick.enter.rounds) > 0)
              || !areaLapsed({ lasts: { rounds: tick.enter.rounds }, placedAt: f.placedAt ?? null }, worldClock()));
          // **02 §7's POTENT** rides the entry's strike too (the 4a review's MUST-FIX 2; O-413), and
          // the Region records the creature once the Signature's delivery has landed it.
          const rise = potentForStrike(region, actor, { damage });
          // And the cast's Success Level on the creature's first landing (07 §9; D-2219).
          const withSl = castSlForStrike(region, actor, { damage: rise.damage });
          const result = message && eventId && message.flags?.[SCOPE]?.cast === f.signatureDamageCast
            && f.signatureDamageCast === f.cast
            ? await deliverSignatureAreaDamage({ message, caster, actor, token: document,
              spell: f.spell ?? {}, damage: withSl.damage, event: `areaEnter:${f.cast}:${document.uuid}:${eventId}`, validate: valid })
            : { ok: false, reason: 'context' };
          if (result.ok) {
            if (rise.rose > 0) await recordAreaMark(region, "potentStruck", actor.uuid);
            if (withSl.added > 0) await recordAreaMark(region, "slStruck", actor.uuid);
            if (tokenInWorld(document) && regionInWorld(region) && actorInWorld(actor)) await postLines(actor, result.lines);
          } else console.warn('azeroth-rpg | signature area entry unresolved', result.reason);
        } else {
          // **02 §7's POTENT ON AN AREA'S ENTRY** (the 4a review's MUST-FIX 2): the first strike on
          // this creature, by whichever door, rises; recorded once it has landed.
          const rise = potentForStrike(region, actor, { damage });
          // And the cast's Success Level on the creature's first landing (07 §9; D-2219).
          const withSl = castSlForStrike(region, actor, { damage: rise.damage });
          const damageOutcome = {};
          const lines = await strikeFromArea({ actor, caster, spell: f.spell ?? {}, damage: withSl.damage, damageOutcome });
          if (rise.rose > 0 && strikeLanded({ damageOutcome })) await recordAreaMark(region, "potentStruck", actor.uuid);
          if (withSl.added > 0 && damageOutcome.dealtDamage === true) await recordAreaMark(region, "slStruck", actor.uuid);
          if (tokenInWorld(document) && regionInWorld(region) && actorInWorld(actor)) await postLines(actor, lines);
        }
      }
    }
    for (const check of checksFor(tick, "enter", { relation, named, immune: [...(actor.system?.immune ?? [])] })) {
      // Out of a fight only Frozen Rune's first entry is judged (above).
      if (!inFight && check.first !== true) continue;
      // **THE FIRST CREATURE TO ENTER, AND NO OTHER** (07's Frozen Rune; the B9a pass):
      // claimed once in the one area queue, ever, as a standing trap is.
      if (check.first === true && !(await claimEntry(region, "first", "entered"))) continue;
      if (tokenInWorld(document) && regionInWorld(region)) await postAreaTest({ actor, token: document, region, check, trigger: "enter", caster });
      // **AND AN AREA ITS FIRST ENTRY SPENDS GOES** (07 §12's Time Trap: *The glyph then fades*;
      // the sweep's stage 2, D-891): its Test is posted, so the Region is deleted - the card
      // carries everything the Test needs.
      if (check.first === true && check.spends === true && regionInWorld(region)) await region.delete().catch(err => console.warn("azeroth-rpg | a spent glyph", err));
    }
    // **TEMPEST'S PUSH** (*one that fails a Reflex Resilience Test against your Spell
    // DC when it first enters is pushed 10 feet toward the edge*; D-778): its Test,
    // posted the FIRST time this creature enters this cast's area - claimed in the
    // one queue as Rain of Fire's first entry is, keyed on no turn - and its failure
    // the push, landed by the card's own door (`areaTestOutcome`). A creature its own
    // push carried out is not entering when it next walks in: it entered once.
    if (pushing && !(tick.excludesCaster === true && relation === "self")) {
      const first = await claimEntry(region, document.id, "firstEntry");
      if (first && !isDown(actor) && tokenInWorld(document) && regionInWorld(region)) {
        await postAreaTest({ actor, token: document, region, check: pushing, trigger: "enter", caster });
      }
    }
  }
  return entered;
}

/**
 * **ONE TRAP, SPRUNG OR NOT** (04's Shadow Trap; the Legacy branches' door 26): the
 * move entered it on its own path, the mover is one of the setter's enemies
 * (`rules/traps.mjs#springs` over `relationTo`), the claim is this move's, and the
 * mover and the trap still stand - then the condition lands with its escape and the
 * Region is deleted. Answers whether it sprang. **In a fight or out of one** (the
 * lead: *"Also outside a fight"*): with no fight `relationTo` reads the tokens' sides,
 * FRIENDLY against HOSTILE, and the escape is offered at the creature's next turn
 * once a fight begins - its Test is on its own action.
 *
 * @returns {Promise<boolean>}
 */
async function springTrap({ region, trap, document, actor, path, fight, scene, ENTER }) {
  let segments = [];
  try {
    segments = document.segmentizeRegionMovementPath(region, path);
  } catch {
    segments = [];
  }
  if (!segments.some(s => s.type === ENTER)) return false;
  const setter = actorOf(trap.setter);
  const relation = setter ? relationTo({ caster: setter, casterToken: casterTokenOn(scene, null, setter), actor, token: document, fight }) : "other";
  // A GM-hidden token springs nothing, and its name is never said (the B3 review).
  if (!springs(trap, { relation, hidden: document.hidden === true })) return false;
  if (isDown(actor) || !tokenInWorld(document) || !regionInWorld(region)) return false;
  const first = await claimEntry(region, "trap", "sprung");
  if (!first || !tokenInWorld(document) || !regionInWorld(region)) return false;
  const escape = cleanEscape(trap.escape ?? null);
  const landed = await inflictCondition({ victim: actor, id: trap.condition, by: setter, name: document.name ?? actor.name, marks: escape ? { [ESCAPE_FLAG]: escape } : {} });
  if (regionInWorld(region)) await region.delete();
  if (actorInWorld(actor)) await postLines(actor, [game.i18n.format("AZEROTH.Trap.Sprung", { trap: trap.source, name: document.name ?? actor.name }), landedText(landed)]);
  return true;
}

/**
 * The hooks, registered at `init`, each acting on the active GM's client alone.
 *
 * - **`moveToken`**: what entering an area does, off the move's own path; and
 *   once the token has ARRIVED (`canvas/arrival.mjs`, the one wait), the
 *   conditions it held *until it leaves* and the riders armed on it are judged
 *   against where it now stands - an undo and a paste included, since they
 *   move a token out of an area as surely as a walk does.
 * - **`deleteRegion`** / **`updateRegion`**: an area that goes or grows takes
 *   its *until it leaves* with it, or keeps it on who is still inside.
 * - **`createRegion`**: the Tests of the creatures standing in an area as it is
 *   placed, where the Region records them (`placeAreaTests`).
 */
export function registerAreaStrikeHooks() {
  Hooks.on("moveToken", (document, movement, operation) => {
    if (!isWriter()) return;
    enterAreas(document, movement, operation)
      .then(entered => Hooks.callAll(AREAS_ENTERED_HOOK, document, entered))
      .catch(err => console.warn("azeroth-rpg | an area entry did not finish", err));
    arrived(document, movement).then(() => sweepLeavers({ scenes: [document.parent] })).catch(() => 0);
  });
  Hooks.on("deleteRegion", region => {
    if (!isWriter() || !region?.parent) return;
    sweepLeavers({ scenes: [region.parent] }).catch(() => 0);
  });
  // The Tests of the creatures standing in an area as it is placed (`placeAreaTests`).
  Hooks.on("createRegion", region => {
    if (!isWriter() || !region?.flags?.[SCOPE]?.placeTest) return;
    placeAreaTests(region).catch(err => console.warn("azeroth-rpg | an area's placement Tests did not finish", err));
  });
  Hooks.on("updateRegion", (region, changes) => {
    if (!isWriter() || !region?.parent || !("shapes" in (changes ?? {}))) return;
    sweepLeavers({ scenes: [region.parent] }).catch(() => 0);
  });
}
import {triggerEquipmentMine} from "./equipment-mine.mjs";
