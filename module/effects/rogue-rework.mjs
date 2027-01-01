/**
 * **THE ROGUE'S DOORS** (02 *Rogue*: the Finishers table, Tricks of the Trade, Poison Craft and Poisoner; 04's
 * Master Poisoner, Ambidexterity, Death Mark, Ghostly Strike and Supercharge; the Rogue, Druid and Ranger rework,
 * Phases 4 and 5). The law is `rules/rogue-rework.mjs`, `rules/finishers.mjs` and `rules/poison-craft.mjs`; this
 * module is the write, judged before it pays (D-768's order):
 *
 * - `rogueOnHit`, called once by `dice/workflows.mjs#rollTest` after the hit's other landings: Slice and Dice's laid
 *   effect, Kidney Shot's Resist row, Expose Armor's laid effect on the creature struck, and Tricks of the Trade's
 *   paid button, each a row on the hit's card;
 * - `sliceSecondRollGain`: the second roll of Extra Attack builds Combo Points while Slice and Dice stands;
 * - `ambidexterityOffHand`: the off-hand -2 waived while Slice and Dice stands;
 * - `kidneyFailed`: the Resist row's failure, from `dice/chat.mjs#rollResists`;
 * - `rogueCardPress`: Tricks of the Trade's button on the hit's card;
 * - `rogueRest` and `poisonCraftUse`: Poison Craft's window at the end of a rest, and its one writer `makePoisons`.
 *
 * No static import of `dice/workflows.mjs` (it imports this module): the one chooser is reached by a dynamic import.
 */

import { AZEROTH } from "../config.mjs";
import { FINISHERS, finishersKnown } from "../rules/finishers.mjs";
import {
  EXPOSE_FLAG, KIDNEY_CARD_FLAG, MADE_DOSE_FLAG, POISONS_KNOWN_FLAG, POISON_WINDOW_FLAG, SLICE_FLAG, TRICKS, TRICKS_CARD_FLAG,
  TRICKS_ROUND, ambidexterityWaiver, dosesFit, exposeChanges, exposeFor, exposeRequested, ghostlyKidneyBanes, kidneyFailure,
  madeLineKey, madeLines, poisonCatalogue, poisonCraftHolding, poisonWindowClaimed, poisonWindowReopened, poisonsLearnRefusal, poisonsToLearn,
  secondRollBuilds, sliceAndDiceChanges, sunderedTotal, tricksGrant, tricksLayRefusal, tricksRefusal
} from "../rules/rogue-rework.mjs";
import { madeDoseUse, poisonCraftOutcome, poisonCraftPlan, poisonTestDC, secondBatchOptions, secondBatchPlan } from "../rules/poison-craft.mjs";
import { gainOnHit } from "../rules/momentum.mjs";
import { gmAbsentFor } from "../rules/gm-writes.mjs";
import { NEXT_ATTACK_FLAG, mergeNextAttack, nextAttackEntry } from "../rules/next-attack.mjs";
import { roundHolds } from "../rules/riders.mjs";
import { talentEffect } from "../rules/talent-effects.mjs";
import { classDiscountFor } from "../rules/class-talents.mjs";
import { layState } from "./talent-states.mjs";
import { inflictCondition } from "./inflict.mjs";
import { loseReaction } from "./reaction-loss.mjs";
import { claimCardPress } from "./card-presses.mjs";
import { minuteSpan, roundsOrClock, untilEndOfNextTurnOrRound } from "./durations.mjs";
import { adjustPool } from "../documents/pool-writes.mjs";
import { writeQueue } from "../rules/write-queue.mjs";
import { temperedHolds } from "./enchantments.mjs";

const SCOPE = "azeroth-rpg";
const int = v => Math.trunc(Number(v)) || 0;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

/** The GM's client's acts for a write on a creature this client does not own: `expose` and `tricks`. */
export const ROGUE_QUERY = "azeroth-rpg.rogueRework";

/** The gear pack 08's poisons are drawn from. */
export const GEAR_PACK = "azeroth-rpg.gear";

/** The chat card Poison Craft posts. */
const POISON_CARD = "systems/azeroth-rpg/templates/chat/rogue-poison-craft.hbs";

/** Whether the actor holds a class feature of this name. */
function holds(actor, name) {
  return (actor?.items ?? []).some(i => i.type === "feature" && i.name === name);
}

/** The finishers a Rogue knows (`rules/finishers.mjs#finishersKnown`), off the actor's features and taken talents. */
export function finishersKnownBy(actor) {
  if (!actor) return [];
  const features = (actor.items ?? []).filter(i => i.type === "feature").map(i => i.name);
  const talents = (actor.takenTalents?.() ?? []).map(t => t.identifier);
  return finishersKnown({ features, talents });
}

/** Whether a Slice and Dice of this creature's own stands (an active laid effect under `SLICE_FLAG`). */
export function sliceAndDiceStands(actor) {
  return (actor?.effects ?? []).some(e => e.active !== false && e.flags?.[SCOPE]?.[SLICE_FLAG]);
}

/**
 * **AMBIDEXTERITY'S HALF THAT WAITED ON SLICE AND DICE** (04: *While your Slice and Dice lasts, that attack takes no
 * −2 for a weapon without Light*): the striker's talents and whether its Slice and Dice stands.
 *
 * @returns {{waived: boolean, by: string[]}}
 */
export function ambidexterityOffHand(actor) {
  return ambidexterityWaiver(actor?.takenTalents?.() ?? [], { sliceAndDice: sliceAndDiceStands(actor) }, talentEffect);
}

/**
 * **SLICE AND DICE'S SECOND ROLL** (*the second roll of your Extra Attack builds Combo Points*): 05 §11's gain on a hit,
 * into the Combo Points alone, where the roll is Extra Attack's second and the striker's Slice and Dice stands. The
 * caller writes what this answers and records it for a withdrawal.
 *
 * @param {Actor} actor
 * @param {{secondRoll: boolean, sl: number}} o
 * @returns {Array<{itemId: string, kind: string, name: string, value: number, gained: number}>}
 */
export function sliceSecondRollGain(actor, { secondRoll = false, sl = 0 } = {}) {
  if (!secondRollBuilds({ secondRoll, sliceAndDice: sliceAndDiceStands(actor) })) return [];
  return gainOnHit({ pools: (actor.poolSnapshot?.() ?? []).filter(p => p.name === "comboPoints"), sl });
}

/* ------------------------------------------------------------------ */
/*  The finishers on the hit                                            */
/* ------------------------------------------------------------------ */

/**
 * **WHAT A ROGUE'S HIT LAYS AND OFFERS** (02's Finishers table and Tricks of the Trade). Called once by `rollTest` on an
 * attack (never a Parry), after Rupture's and Shackle's landings. `key` is the finisher the roll paid for (null where
 * none counted); Eviscerate's damage, Rupture and Shackle are the door's own.
 *
 * Writes the rows on `fired` and the card's flags on `roll.options.rogueCard` (`kidneyShots`, `tricks`), and records
 * each landing for a withdrawn hit through `recordHit`.
 *
 * @param {object} o
 * @returns {Promise<void>}
 */
export async function rogueOnHit({ actor, payer = null, key = null, x = 0, hit = false, hidden = false, list = [], targetActorOf, fired = [], roll, fight = null, recordHit = () => {} } = {}) {
  if (!actor || !hit) return;
  const who = payer ?? actor;
  const card = {};
  const n = int(x);
  if (key === "sliceAndDice" && n > 0) await landSlice(who, n, fired);
  if (key === "kidneyShot" && n > 0) landKidney(who, n, { hidden, list, targetActorOf, fired, card, recordHit });
  if (key === "exposeArmor" && n > 0) await landExpose(who, n, { list, targetActorOf, fired, recordHit });
  offerTricks(actor, { list, fired, card, fight });
  if (Object.keys(card).length && roll?.options) roll.options.rogueCard = { ...(roll.options.rogueCard ?? {}), ...card };
}

/** Slice and Dice: the laid effect on the Rogue, X rounds (the world's rounds out of a fight). */
async function landSlice(who, n, fired) {
  const name = L("AZEROTH.Finisher.Name.sliceAndDice");
  let laid = null;
  if (who.isOwner) {
    laid = await layState(who, {
      flag: SLICE_FLAG, data: { x: n, by: who.uuid }, name, img: "icons/svg/sword.svg",
      changes: sliceAndDiceChanges({ character: who.type === "character" }), span: roundsOrClock(who, n),
      description: F("AZEROTH.Rogue.Slice.Description", { n })
    });
  }
  fired.push({ key: "talent", name, text: laid ? F("AZEROTH.Rogue.Slice.Laid", { name: who.name, n }) : F("AZEROTH.Rogue.Slice.NotLaid", { name: who.name }) });
}

/**
 * Kidney Shot: a Resist row on the card for every creature struck, at the payer's Spell DC, with Ghostly Strike's Bane
 * recorded where the Rogue struck from hiding. The failure is `kidneyFailed`.
 */
function landKidney(who, n, { hidden, list, targetActorOf, fired, card, recordHit }) {
  const dc = int(who.system?.spellDC) || null;
  const ghostly = ghostlyKidneyBanes(who.takenTalents?.() ?? [], { hidden }, talentEffect);
  const rows = (list ?? []).map((t, index) => {
    const victim = targetActorOf?.(t) ?? null;
    return { index, name: t?.name ?? victim?.name ?? "", actorUuid: victim?.uuid ?? null };
  });
  card[KIDNEY_CARD_FLAG] = [{ x: n, dc, banes: ghostly.banes, banesBy: ghostly.names }];
  for (const r of rows) recordHit(r.index, { kind: "test", name: L("AZEROTH.Finisher.Name.kidneyShot") });
  fired.push({
    key: "talent", name: L("AZEROTH.Finisher.Name.kidneyShot"),
    text: F("AZEROTH.Rogue.Kidney.Card", { n, dc: dc ?? "-" }) + (ghostly.banes ? ` ${F("AZEROTH.Rogue.Kidney.Ghostly", { talent: ghostly.names.join(", ") })}` : ""),
    rogue: { kidney: { index: 0, dc, resilience: "body", label: AZEROTH.resiliences?.body ?? "body", rows } }
  });
}

/** Expose Armor on every creature struck: the laid effect, on the GM's client where this one does not own it. */
async function landExpose(who, n, { list, targetActorOf, fired, recordHit }) {
  const ap = exposeFor(n);
  const name = L("AZEROTH.Finisher.Name.exposeArmor");
  const lines = [];
  for (const [index, t] of (list ?? []).entries()) {
    const victim = targetActorOf?.(t) ?? null;
    if (!victim) continue;
    let effectId = null;
    try {
      // 08 §5's Tempered: the suit's Armor Points cannot be reduced, so the line below says it was not laid.
      if (temperedHolds(victim)) effectId = null;
      else if (victim.isOwner) effectId = (await layExposeHere(victim, { ap, by: who.uuid }))?.id ?? null;
      else {
        const gm = game.users?.activeGM ?? null;
        if (gm) effectId = (await gm.query(ROGUE_QUERY, { act: "expose", victimUuid: victim.uuid, ap, byUuid: who.uuid }, { timeout: 15000 }))?.effectId ?? null;
      }
    } catch (err) {
      console.warn("azeroth-rpg | Expose Armor", err);
    }
    if (effectId) recordHit(index, { kind: "mark", landed: true, effectId, source: name });
    lines.push(effectId ? F("AZEROTH.Rogue.Expose.Laid", { name: victim.name, n: ap }) : F("AZEROTH.Rogue.Expose.NotLaid", { name: victim.name }));
  }
  fired.push({ key: "talent", name, text: lines.length ? lines.join(" ") : F("AZEROTH.Rogue.Expose.Card", { n: ap }) });
}

/**
 * **EXPOSE ARMOR, LAID** on a creature this client owns (or the GM's client, through `ROGUE_QUERY`): one effect a
 * creature, replacing an earlier one, its change what it takes past the creature's Sunder (`exposeChanges`).
 */
export async function layExposeHere(victim, { ap, by = null } = {}) {
  const sundered = sunderedTotal((victim.effects ?? []).map(effectData));
  return layState(victim, {
    flag: EXPOSE_FLAG, data: { ap: int(ap), by }, name: L("AZEROTH.Finisher.Name.exposeArmor"), img: "icons/svg/downgrade.svg",
    changes: exposeChanges(ap, sundered), span: minuteSpan(victim, 1),
    description: F("AZEROTH.Rogue.Expose.Description", { n: int(ap) })
  });
}

/** An effect as the plain data `rules/rogue-rework.mjs#sunderedTotal` reads. */
function effectData(e) {
  return { active: e.active, disabled: e.disabled, flags: e.flags, changes: e.system?.changes ?? e.changes ?? [] };
}

/**
 * **EXPOSE ARMOR NEVER ADDS TO SUNDER, AS SUNDER COMES AND GOES**: on the active GM's client, a creature whose Sundered
 * effects changed has its Expose Armor's change worked out again.
 */
async function reconcileExposed(actor) {
  if (!actor || !game.users?.activeGM?.isSelf) return;
  const sundered = sunderedTotal((actor.effects ?? []).map(effectData));
  const updates = [];
  for (const e of actor.effects ?? []) {
    const raw = e.flags?.[SCOPE]?.[EXPOSE_FLAG];
    if (!raw) continue;
    const want = exposeChanges(raw.ap, sundered);
    const have = (e.system?.changes ?? []).map(c => ({ key: c.key, type: c.type, value: String(c.value), phase: c.phase }));
    if (JSON.stringify(have) !== JSON.stringify(want)) updates.push({ _id: e.id, "system.changes": want });
  }
  if (updates.length) await actor.updateEmbeddedDocuments("ActiveEffect", updates);
}

/** Tricks of the Trade's button, offered on a hit by a holder in a started fight who has not used it this round. */
function offerTricks(actor, { list, fired, card, fight }) {
  if (!holds(actor, TRICKS.feature) || !fight?.started || !(list ?? []).length) return;
  const combatant = fight.getCombatantsByActor?.(actor)?.[0] ?? null;
  if (!combatant) return;
  if (roundHolds(combatant.getFlag?.(SCOPE, "round") ?? null, fight.round, TRICKS_ROUND)) return;
  const t = list[0];
  const cost = tricksCost(actor);
  card[TRICKS_CARD_FLAG] = { combatId: fight.id, round: fight.round, targetKey: String(t?.tokenId ?? t?.actorId ?? ""), targetName: t?.name ?? "", tokenId: t?.tokenId ?? null, actorId: t?.actorId ?? null, sceneId: t?.sceneId ?? null };
  fired.push({ key: "talent", name: TRICKS.feature, text: F("AZEROTH.Rogue.Tricks.Card", { name: t?.name ?? "", n: cost }), rogue: { tricks: { energy: cost } } });
}

/** Tricks of the Trade's Energy, with Adrenaline's discount on a Rogue feature's Energy. */
function tricksCost(actor) {
  const off = classDiscountFor(actor?.takenTalents?.() ?? [], { pool: "energy", className: "Rogue", amount: TRICKS.energy });
  return Math.max(0, TRICKS.energy - int(off.discount));
}

/* ------------------------------------------------------------------ */
/*  Kidney Shot's failure                                               */
/* ------------------------------------------------------------------ */

/**
 * **KIDNEY SHOT'S FAILURE** (*it loses its Reaction and is Slowed until the end of its next turn. If X is 4 or more, it
 * is Stunned until the end of its next turn instead. A Boss is never Stunned by it.*): from `rollResists` on a failed
 * `kidney` Resist, through the one landing doors (a GM's client for a creature this one does not own).
 *
 * @param {{message: ChatMessage, button: HTMLElement, actor: Actor, maker: Actor|null}} o
 */
export async function kidneyFailed({ message, button, actor, maker = null } = {}) {
  const row = (message?.flags?.[SCOPE]?.[KIDNEY_CARD_FLAG] ?? [])[int(button?.dataset?.kidneyIndex)] ?? null;
  if (!row || !actor) return;
  const fail = kidneyFailure(row.x, { boss: actor.system?.weightClass === "boss" });
  await loseReaction({ victim: actor, by: maker, name: actor.name });
  const landed = await inflictCondition({ victim: actor, id: fail.condition, by: maker, name: actor.name, until: untilEndOfNextTurnOrRound(actor) });
  if (landed?.landed) ui.notifications?.info(F("AZEROTH.Rogue.Kidney.Failed", { name: actor.name, condition: L(AZEROTH.conditions?.[fail.condition] ?? fail.condition) }));
}

/* ------------------------------------------------------------------ */
/*  Tricks of the Trade's press                                         */
/* ------------------------------------------------------------------ */

/**
 * **TRICKS OF THE TRADE, PRESSED** (02: *Once a round, when your attack hits a creature, you may spend 2 Energy. One
 * ally you can see gains a Boon on its next attack against that creature before the start of your next turn.*): judged
 * whole, the ally chosen, the card claimed, the round marked, the Energy paid, the promise laid. No Half-Action (its
 * price is the Energy). A public card names the three for the pictures (Phase 6).
 *
 * @param {HTMLElement} button
 * @param {ChatMessage} message
 */
export async function rogueCardPress(button, message) {
  if (button?.dataset?.rogue !== "tricks") return null;
  const flags = message?.flags?.[SCOPE] ?? {};
  const row = flags[TRICKS_CARD_FLAG] ?? null;
  const rogue = ChatMessage.getSpeakerActor(message.speaker);
  if (!row || !rogue) { ui.notifications?.warn(L("AZEROTH.Card.ActorGone")); return null; }
  const fight = game.combats?.get(row.combatId) ?? null;
  const combatant = fight?.getCombatantsByActor?.(rogue)?.[0] ?? null;
  const energy = (rogue.poolSnapshot?.() ?? []).find(p => p.name === "energy") ?? null;
  const cost = tricksCost(rogue);
  const refusal = tricksRefusal({
    held: holds(rogue, TRICKS.feature), hit: true, inFight: Boolean(fight?.started && combatant),
    sameFight: Boolean(fight) && fight.round === row.round,
    marked: roundHolds(combatant?.getFlag?.(SCOPE, "round") ?? null, fight?.round ?? 0, TRICKS_ROUND),
    energy: int(energy?.value) + (TRICKS.energy - cost)
  });
  if (refusal) { ui.notifications?.warn(F(`AZEROTH.Rogue.Tricks.Refuse.${refusal}`, { name: rogue.name, n: cost })); return null; }
  // The ally: one the Rogue can see, never the Rogue nor the creature struck.
  const rogueToken = rogue.getActiveTokens?.()?.[0] ?? null;
  const allies = await alliesFor(rogue, rogueToken, row);
  if (!allies.length) { ui.notifications?.warn(F("AZEROTH.Rogue.Tricks.Refuse.noAlly", { name: rogue.name })); return null; }
  const { chooseOption } = await import("../dice/workflows.mjs");
  const item = (rogue.items ?? []).find(i => i.type === "feature" && i.name === TRICKS.feature) ?? { id: "tricks", name: TRICKS.feature };
  const picked = allies.length === 1 ? allies[0] : await chooseOption(item, allies.map(a => ({ name: a.name, description: F("AZEROTH.Rogue.Tricks.AllyLine", { name: a.name, target: row.targetName }), available: true, ally: a })), null, { label: "AZEROTH.Rogue.Tricks.Press", prompt: F("AZEROTH.Rogue.Tricks.Choose", { target: row.targetName }) });
  const ally = picked?.ally ?? picked ?? null;
  if (!ally?.actor) return null;
  if (gmAbsentFor({ owned: [ally.actor.isOwner === true], isGM: game.user?.isGM === true, gmActive: Boolean(game.users?.activeGM) })) {
    ui.notifications?.warn(L("AZEROTH.Rogue.Tricks.Refuse.noGM")); return null;
  }
  // Judged again after the chooser: the round, the Energy.
  const energyNow = (rogue.poolSnapshot?.() ?? []).find(p => p.name === "energy") ?? null;
  if (int(energyNow?.value) < cost) { ui.notifications?.warn(F("AZEROTH.Rogue.Tricks.Refuse.energy", { name: rogue.name, n: cost })); return null; }
  const claim = await claimCardPress(message, { kind: "once", press: TRICKS_CARD_FLAG });
  if (!claim.ok) { ui.notifications?.warn(claim.reason ? L(claim.reason) : L("AZEROTH.TalentLine.Pressed")); return null; }
  const marked = await combatant.markRoundOnce(TRICKS_ROUND);
  if (marked && marked.added === false) {
    await giveBackTricks({ rogue, message });
    ui.notifications?.warn(F("AZEROTH.Rogue.Tricks.Refuse.once", { name: rogue.name }));
    return null;
  }
  if (cost > 0) {
    const paid = await adjustPool(rogue, { kind: energyNow.kind, name: "energy", itemId: energyNow.itemId }, -cost, { need: true });
    if (paid?.ok === false) {
      await giveBackTricks({ rogue, combatant, round: fight.round, message });
      ui.notifications?.warn(F("AZEROTH.Rogue.Tricks.Refuse.energy", { name: rogue.name, n: cost }));
      return null;
    }
  }
  const own = fight.turns.findIndex(c => c?.id === combatant.id);
  const grant = tricksGrant({ name: TRICKS.feature, targetKey: row.targetKey });
  let laid = false;
  try {
    laid = ally.actor.isOwner
      ? await layTricksHere(ally.actor, grant, own)
      : (await game.users.activeGM.query(ROGUE_QUERY, { act: "tricks", allyUuid: ally.actor.uuid, rogueUuid: rogue.uuid, messageId: message.id }, { timeout: 15000 }))?.laid === true;
  } catch (err) {
    console.warn("azeroth-rpg | Tricks of the Trade", err);
    laid = false;
  }
  if (!laid) {
    // **NOTHING LAID, SO NOTHING KEPT** (D-2210's shape; the architect's review S4): the Energy, the round's use and
    // the card's press are given back, and a notification says so; no card is posted.
    await giveBackTricks({ rogue, combatant, round: fight.round, message, energy: energyNow, cost });
    ui.notifications?.warn(F("AZEROTH.Rogue.Tricks.Refunded", { name: ally.actor.name, rogue: rogue.name, n: cost }));
    return null;
  }
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: rogue }),
    content: `<p class="azeroth-drain">${F("AZEROTH.Rogue.Tricks.Given", { rogue: rogue.name, ally: ally.actor.name, target: row.targetName, n: cost })}</p>`,
    flags: { [SCOPE]: { kind: "rogueTricks", source: { actorUuid: rogue.uuid, tokenId: rogueToken?.id ?? null, sceneId: rogueToken?.document?.parent?.id ?? null }, ally: { actorUuid: ally.actor.uuid, tokenId: ally.token?.id ?? null }, target: { tokenId: row.tokenId, actorId: row.actorId, sceneId: row.sceneId } } }
  });
  return { ally: ally.actor, cost };
}

/**
 * **WHAT A TRICKS OF THE TRADE THAT LAID NOTHING GIVES BACK** (D-2210's shape): the Energy through the pool door, the
 * round's mark off the Rogue's round record (only the round it was made in), and the card's press where this client
 * may write the card. Where it may not, the card stays pressed and the notification is the record. Each step is its
 * own and never stops the next.
 */
async function giveBackTricks({ rogue, combatant = null, round = null, message = null, energy = null, cost = 0 } = {}) {
  if (energy && int(cost) > 0) {
    try { await adjustPool(rogue, { kind: energy.kind, name: "energy", itemId: energy.itemId }, int(cost)); } catch (err) { console.warn("azeroth-rpg | Tricks of the Trade's Energy back", err); }
  }
  if (combatant && round !== null) {
    try { await combatant.releaseRoundMarks({ round, once: [TRICKS_ROUND] }); } catch (err) { console.warn("azeroth-rpg | Tricks of the Trade's round back", err); }
  }
  if (message?.isOwner) {
    try { await message.update({ [`flags.${SCOPE}.pressed.${TRICKS_CARD_FLAG}`]: false }); } catch (err) { console.warn("azeroth-rpg | Tricks of the Trade's press back", err); }
  }
}

/** The allies Tricks of the Trade may reach: every token on the Rogue's scene that is an ally the Rogue can see. */
async function alliesFor(rogue, rogueToken, row) {
  const { allyOf } = await import("../canvas/engaged.mjs");
  const { seesToken } = await import("../canvas/sight-line.mjs");
  const scene = rogueToken?.document?.parent ?? canvas?.scene ?? null;
  const out = [];
  const seen = new Set();
  for (const doc of scene?.tokens ?? []) {
    const a = doc.actor;
    if (!a || a === rogue || a.uuid === rogue.uuid || seen.has(a.uuid)) continue;
    if (doc.id === row.tokenId || (!row.tokenId && a.id === row.actorId)) continue;
    if (!allyOf(rogue, a)) continue;
    if (rogueToken && doc.object && !seesToken(rogueToken, doc.object)) continue;
    seen.add(a.uuid);
    out.push({ actor: a, token: doc, name: doc.name ?? a.name });
  }
  return out.sort((x, y) => x.name.localeCompare(y.name));
}

/** Lay Tricks of the Trade's promise on the ally, held until the start of the Rogue's next turn (`own`). */
export async function layTricksHere(ally, grant, own) {
  const now = ally.fightTurnNow?.() ?? null;
  const entry = nextAttackEntry(grant, now ? { ...now, own } : null);
  if (!entry) return false;
  const held = ally.getFlag?.(SCOPE, NEXT_ATTACK_FLAG) ?? [];
  await ally.setFlag(SCOPE, NEXT_ATTACK_FLAG, mergeNextAttack(held, [entry]));
  return true;
}

/**
 * The GM-side handler (`ROGUE_QUERY`): `expose` lays Expose Armor on a creature the asker's Rogue struck; `tricks`
 * lays Tricks of the Trade's promise on an ally. The asker must own the Rogue named.
 */
export async function rogueQueryHandler({ act = null, victimUuid = null, allyUuid = null, ap = 0, byUuid = null, rogueUuid = null, messageId = null } = {}, { user = null } = {}) {
  const by = await fromUuid(byUuid ?? rogueUuid ?? "");
  if (!by || by.documentName !== "Actor") throw new Error(L("AZEROTH.Card.ActorGone"));
  if (user && !user.isGM && !by.testUserPermission?.(user, "OWNER")) throw new Error(L("AZEROTH.Card.NotYours"));
  if (act === "expose") {
    const victim = await fromUuid(victimUuid ?? "");
    if (victim?.documentName !== "Actor") throw new Error(L("AZEROTH.Card.ActorGone"));
    // Judged again here (D-982): the striker knows Expose Armor, and the request is clamped to what 5 Combo Points
    // can take (half of 5, rounded up), never the payload's number.
    if (!finishersKnownBy(by).includes("exposeArmor")) throw new Error(L("AZEROTH.Finisher.Line.unknown"));
    const made = await layExposeHere(victim, { ap: exposeRequested(ap), by: by.uuid });
    return { effectId: made?.id ?? null };
  }
  if (act === "tricks") {
    // Judged again off the card it answers (D-982): the row, the press, the round's mark, the ally. The promise's
    // creature and the Rogue's turn are read here, never off the payload.
    const ally = await fromUuid(allyUuid ?? "");
    if (ally?.documentName !== "Actor") throw new Error(L("AZEROTH.Card.ActorGone"));
    const message = game.messages?.get(messageId ?? "") ?? null;
    const flags = message?.flags?.[SCOPE] ?? {};
    const row = flags[TRICKS_CARD_FLAG] ?? null;
    const speaker = message ? ChatMessage.getSpeakerActor(message.speaker) : null;
    const fight = row ? (game.combats?.get(row.combatId) ?? null) : null;
    const combatant = fight?.getCombatantsByActor?.(by)?.[0] ?? null;
    if (!combatant) throw new Error(F("AZEROTH.Rogue.Tricks.Refuse.noFight", { name: by.name }));
    const struckToken = row?.tokenId ? (game.scenes?.get(row.sceneId ?? "")?.tokens?.get(row.tokenId) ?? null) : null;
    const struck = struckToken?.actor ?? (row?.actorId ? game.actors?.get(row.actorId) ?? null : null);
    const { allyOf } = await import("../canvas/engaged.mjs");
    const refusal = tricksLayRefusal({
      row, pressed: flags.pressed?.[TRICKS_CARD_FLAG] === true,
      speakerIsRogue: Boolean(speaker) && (speaker.uuid === by.uuid || speaker.id === by.id),
      marked: roundHolds(combatant?.getFlag?.(SCOPE, "round") ?? null, fight?.round ?? 0, TRICKS_ROUND),
      sameRound: Boolean(fight?.started) && fight.round === row?.round,
      ally: allyOf(by, ally), allyIsRogue: ally.uuid === by.uuid, allyIsStruck: Boolean(struck) && struck.uuid === ally.uuid
    });
    if (refusal) throw new Error(F(refusal, { name: by.name }));
    const own = fight.turns.findIndex(c => c?.id === combatant.id);
    const clean = tricksGrant({ name: TRICKS.feature, targetKey: row.targetKey ?? null });
    return { laid: await layTricksHere(ally, clean, own) };
  }
  throw new Error(L("AZEROTH.Card.ActorGone"));
}

/** The Sunder watch: Expose Armor's change worked out again as a Sundered effect comes, goes or changes. */
export function registerRogueRework() {
  const watch = effect => {
    if (!effect?.flags?.[SCOPE]?.sundered || effect.parent?.documentName !== "Actor") return;
    reconcileExposed(effect.parent).catch(err => console.warn("azeroth-rpg | Expose Armor and Sunder", err));
  };
  Hooks.on("createActiveEffect", watch);
  Hooks.on("deleteActiveEffect", watch);
  Hooks.on("updateActiveEffect", watch);
}

/* ------------------------------------------------------------------ */
/*  The sheet's Finishers                                               */
/* ------------------------------------------------------------------ */

/**
 * **THE FINISHERS KNOWN, FOR THE COMBAT TAB**: one row a finisher of the table's order, known or not, with what it does
 * in words and where it is learned. Null where the character holds no Finisher.
 */
export function roguePanelFor(actor) {
  if (!holds(actor, "Finisher")) return null;
  const known = new Set(finishersKnownBy(actor));
  const pool = (actor.system?.momenta ?? []).find(p => p.name === "comboPoints") ?? null;
  const rows = Object.keys(FINISHERS).map(key => ({
    key, known: known.has(key),
    name: L(`AZEROTH.Finisher.Name.${key}`),
    effect: L(`AZEROTH.Finisher.Effect.${key}`),
    source: FINISHERS[key].feature
      ? F("AZEROTH.Rogue.Panel.Level", { n: FINISHERS[key].level })
      : F("AZEROTH.Rogue.Panel.Talent", { name: L(`AZEROTH.Finisher.Name.${key}`) })
  }));
  return { rows, points: int(pool?.value), max: int(pool?.max), slice: sliceAndDiceStands(actor) };
}

/* ------------------------------------------------------------------ */
/*  Poison Craft                                                        */
/* ------------------------------------------------------------------ */

/**
 * **POISON CRAFT'S WINDOW OPENS AT THE END OF A REST** (02: *When you finish a Short or Long Rest with a Poisoner's
 * kit, choose one poison you know and make a Poison Test*): the window flag keyed by the rest's generation, and the
 * rest card's line. The sheet's rest opens the window as its second step (`openPoisonCraft`).
 */
export async function rogueRest(actor, kind, { generation = 0, gains = [] } = {}) {
  if (actor?.type !== "character" || !holds(actor, "Poison Craft")) return;
  await actor.setFlag(SCOPE, POISON_WINDOW_FLAG, { generation: int(generation), rest: kind, open: true, claim: null });
  gains.push({ kind: "poisonCraftOpen" });
}

/** The window as it stands now: open, for this rest's generation. */
export function poisonWindow(actor) {
  const w = actor?.getFlag?.(SCOPE, POISON_WINDOW_FLAG) ?? null;
  return w?.open === true && int(w.generation) === int(actor?.getFlag?.(SCOPE, "restGeneration")) ? w : null;
}

/** The poisons this Rogue knows, by identifier. */
export function poisonsKnownOf(actor) {
  const raw = actor?.getFlag?.(SCOPE, POISONS_KNOWN_FLAG);
  return Array.isArray(raw) ? raw.filter(id => typeof id === "string" && id) : [];
}

let catalogueCache = null;

/** 08's poisons off the gear pack, read once a session. */
export async function poisonCatalogueOf() {
  if (catalogueCache) return catalogueCache;
  const pack = game.packs?.get(GEAR_PACK);
  if (!pack) return [];
  const index = await pack.getIndex({ fields: ["system.identifier", "system.craft.tier", "system.source.section", "img"] });
  catalogueCache = poisonCatalogue([...index].map(d => ({ ...d, type: d.type ?? "gear" })));
  return catalogueCache;
}

/** The sheet's rest's second step: the window opened where this rest opened it. */
export async function afterRestStep(actor) {
  if (!actor?.isOwner || !poisonWindow(actor)) return null;
  return openPoisonCraft(actor);
}

/** Poison Craft's Use: the window, while a rest has opened it; refused in words otherwise. */
export async function poisonCraftUse({ actor } = {}) {
  if (!poisonWindow(actor)) { ui.notifications?.warn(F("AZEROTH.PoisonCraft.Closed", { name: actor?.name ?? "" })); return null; }
  return openPoisonCraft(actor);
}

/** Open the window (`applications/poison-craft.mjs`). */
export async function openPoisonCraft(actor) {
  const { AzerothPoisonCraft } = await import("../applications/poison-craft.mjs");
  const app = new AzerothPoisonCraft({ actor });
  await app.render({ force: true });
  return app;
}

/** The facts the window and the door read off the actor, in one place. */
export async function poisonCraftFacts(actor) {
  const catalogue = await poisonCatalogueOf();
  const knownIds = poisonsKnownOf(actor);
  const known = catalogue.filter(p => knownIds.includes(p.identifier));
  const items = [...(actor.items ?? [])].map(i => ({ ...i.toObject(), id: i.id }));
  const holding = poisonCraftHolding(items);
  const tier = int(actor.system?.tier) || 1;
  return {
    catalogue, known, knownIds, items, holding, tier,
    learn: poisonsToLearn(catalogue, knownIds, tier),
    // 04's Master Poisoner, by identifier off the taken talents (`talentRanks` reads a NAME).
    masterPoisoner: (actor.takenTalents?.() ?? []).some(t => t.identifier === "master-poisoner" && Math.trunc(Number(t.taken)) > 0),
    poisoner: holds(actor, "Poisoner"),
    base: int(actor.system?.bagSlots?.base) || 16,
    intMod: int(actor.system?.abilities?.int?.mod),
    spellDc: int(actor.system?.spellDC) || null
  };
}

/** A poison's pack document as plain data. */
async function poisonData(identifier) {
  const pack = game.packs?.get(GEAR_PACK);
  const row = [...(await pack.getIndex({ fields: ["system.identifier"] }))].find(d => d.system?.identifier === identifier);
  const doc = row ? await pack.getDocument(row._id) : null;
  return doc ? doc.toObject() : null;
}

/** The plan for one poison, the bags judged against the batch's worst case before anything is rolled. */
export async function judgePoison(actor, identifier, facts = null) {
  const f = facts ?? await poisonCraftFacts(actor);
  const poison = f.catalogue.find(p => p.identifier === identifier) ?? null;
  const plan = poisonCraftPlan({ known: f.knownIds, poison, poisoner: f.poisoner, kitRarity: f.holding.kitRarity, held: f.holding.held, tier: f.tier, intMod: f.intMod, masterPoisoner: f.masterPoisoner });
  if (plan.refusal) return { refusal: plan.refusal };
  const dose = await poisonData(identifier);
  if (!dose || !dosesFit(f.items, f.base, dose, plan.maxDoses)) return { refusal: "AZEROTH.PoisonCraft.Refuse.NoRoom" };
  return { plan, dose, poison, facts: f };
}

/**
 * **LEARN POISONS** (02: *You know two poisons of recipe tier 1 ... Each time you reach a new tier you learn three
 * more, of that tier or lower*): the one chooser over 08's whole Poisons shelf, the known and the too-high greyed in
 * words, the ticks capped at the picks open; the whole set judged before the one write. `picks` hands the choice in.
 *
 * @returns {Promise<string[]|null>}  the poisons known after, or null where nothing was written
 */
export async function learnPoisons(actor, { picks = null } = {}) {
  const f = await poisonCraftFacts(actor);
  if (!f.learn.open) { ui.notifications?.warn(F("AZEROTH.PoisonCraft.Learn.NoneOpen", { name: actor.name })); return null; }
  let chosen = picks;
  if (!chosen) {
    const { chooseOption } = await import("../dice/workflows.mjs");
    const item = (actor.items ?? []).find(i => i.type === "feature" && i.name === "Poison Craft") ?? { id: "poison-craft", name: "Poison Craft" };
    const options = f.learn.rows.map(r => ({
      name: r.name, tag: F("AZEROTH.PoisonCraft.Tier", { n: r.tier }), identifier: r.identifier, available: !r.refusal,
      description: r.refusal ? L(`AZEROTH.PoisonCraft.Learn.Row.${r.refusal}`) : F("AZEROTH.PoisonCraft.Learn.Row.open", { dc: poisonTestDC(r.tier) })
    }));
    const got = await chooseOption(item, options, F("AZEROTH.PoisonCraft.Learn.Note", { n: f.learn.open }), { label: "AZEROTH.PoisonCraft.Learn.Button", max: f.learn.open });
    if (!got) return null;
    chosen = (Array.isArray(got) ? got : [got]).map(o => o.identifier);
  }
  const refusal = poisonsLearnRefusal(f.catalogue, f.knownIds, chosen, f.tier);
  if (refusal) { ui.notifications?.warn(L(`AZEROTH.PoisonCraft.Learn.Refuse.${refusal}`)); return null; }
  const next = [...new Set([...f.knownIds, ...chosen])].sort();
  await actor.setFlag(SCOPE, POISONS_KNOWN_FLAG, next);
  return next;
}

/**
 * **ONE POISON CRAFT WRITE AT A TIME FOR EACH ROGUE** (the architect's review S1; `rules/write-queue.mjs`, the
 * profession doors' shape): the window's claim and its give-back run one after another on this client, each reading
 * the window when its turn comes. The roll dialog is never inside the queue: a claim waits for a write, never for a
 * person.
 */
const POISON_QUEUE = writeQueue({
  onStall: doc => ui.notifications?.warn(F("AZEROTH.PoisonCraft.Stalled", { name: doc?.name ?? "" }))
});

/** Run a Poison Craft window write for this actor after every one queued before it. */
function poisonWindowWrite(actor, task) {
  return POISON_QUEUE.run(`actor:${actor?.uuid ?? actor?.id ?? "none"}`, task, actor);
}

/**
 * **THE REST'S ONE TEST, CLAIMED** before the roll dialog opens (`rules/rogue-rework.mjs#poisonWindowClaimed`): the
 * window closed with this press's stamp, inside the queue, and read again after the write so a claim another write
 * put over it is not taken for this one's. Answers the claim, or null where the window was not open.
 */
async function claimPoisonWindow(actor) {
  return poisonWindowWrite(actor, async () => {
    const claim = foundry.utils.randomID();
    const next = poisonWindowClaimed(poisonWindow(actor), claim);
    if (!next) return null;
    await actor.setFlag(SCOPE, POISON_WINDOW_FLAG, next);
    return actor.getFlag(SCOPE, POISON_WINDOW_FLAG)?.claim === claim ? claim : null;
  });
}

/** **THE CLAIM GIVEN BACK** (a dismissed roll dialog, or a refusal judged after it): the window opened again. */
async function reopenPoisonWindow(actor, claim) {
  return poisonWindowWrite(actor, async () => {
    const back = poisonWindowReopened(actor.getFlag(SCOPE, POISON_WINDOW_FLAG) ?? null, claim);
    if (!back) return false;
    await actor.setFlag(SCOPE, POISON_WINDOW_FLAG, back);
    return true;
  });
}

/**
 * **MAKE POISON, THE ONE WRITER** (02's Poison Craft, Poisoner and 04's Master Poisoner). In order: the window open,
 * the plan judged whole (the kit, the poison known, the materials, the bags against the batch's most doses), the
 * rest's one Test CLAIMED (the window closed before the roll; the architect's review S1), the roll dialog (always
 * opened, Master Poisoner's Boon an automatic line; dismissed, the window opens again), the plan judged again, then
 * the doses CREATED before a sac is spent (D-745's order) and the sacs spent only where a dose was made, Poisoner's
 * second batch asked after a success and judged again, and the card.
 *
 * @param {Actor} actor
 * @param {{poison: string, second?: string|null}} state  `second` hands Poisoner's pick in (a batch)
 */
export async function makePoisons(actor, { poison = null, second = null } = {}) {
  const closed = () => { ui.notifications?.warn(F("AZEROTH.PoisonCraft.Closed", { name: actor?.name ?? "" })); return { ok: false }; };
  if (!poisonWindow(actor)) return closed();
  const judged = await judgePoison(actor, poison);
  if (judged.refusal) { ui.notifications?.warn(L(judged.refusal)); return { ok: false, refusal: judged.refusal }; }
  const { plan, dose, poison: row } = judged;
  // Every refusal has been asked: the rest's one Test is claimed now, before the roll.
  const claim = await claimPoisonWindow(actor);
  if (!claim) return closed();
  const { promptRoll } = await import("../applications/roll-dialog.mjs");
  const { AzerothRoll } = await import("../dice/azeroth-roll.mjs");
  const parts = plan.parts.map(p => ({ label: L(`AZEROTH.PoisonCraft.Part.${p.key}`), value: p.value, key: p.key }));
  const spec = {
    kind: "profession", title: F("AZEROTH.PoisonCraft.Title", { name: row.name }), dc: plan.dc, dcLocked: true, modifiers: parts,
    skill: null, ability: "int", targets: [], alwaysPrompt: true,
    ...(plan.boons ? { talentBoons: { boons: plan.boons, names: [L("AZEROTH.PoisonCraft.MasterPoisoner")] } } : {})
  };
  let choice = null;
  try {
    choice = await promptRoll(actor, spec);
  } catch (err) {
    await reopenPoisonWindow(actor, claim);
    throw err;
  }
  if (!choice) { await reopenPoisonWindow(actor, claim); return { ok: false }; }
  // Judged again after the dialog: the kit, the sacs and the bags may have moved while it stood open.
  const again = await judgePoison(actor, poison);
  if (again.refusal) {
    await reopenPoisonWindow(actor, claim);
    ui.notifications?.warn(L(again.refusal));
    return { ok: false, refusal: again.refusal };
  }
  const facts = again.facts;
  const modifiers = [...parts];
  if (int(choice.modifier)) modifiers.push({ label: "AZEROTH.Dialog.Circumstance", value: int(choice.modifier) });
  const r = AzerothRoll.build({ dc: plan.dc, modifiers, boons: choice.boons ?? 0, banes: choice.banes ?? 0, kind: "profession", rollData: actor.getRollData?.() ?? {}, roller: actor, chosen: choice.chosen ?? [] });
  r.options.provenance.push(...(choice.provenanceExtra ?? []));
  r.options.adjusted = true;
  await r.evaluate();
  const outcome = poisonCraftOutcome(plan, { success: r.outcome?.success === true, sl: r.outcome?.sl ?? 0 });
  const made = [];
  const first = await createDoses(actor, dose, outcome.doses, facts.spellDc);
  // **NO DOSE, NO SAC SPENT** (the architect's review N5): the materials go only where the batch made a dose.
  const spentFirst = first ? outcome.spent : [];
  if (first) {
    made.push({ identifier: row.identifier, name: row.name, doses: first });
    await spendMaterials(actor, spentFirst);
  }
  // **POISONER'S SECOND BATCH** (02: *a success makes a second batch of the same size, of the same poison or another
  // you know of that recipe tier or lower*; D-2583: of the first's tier or lower): asked after the roll where the first
  // batch made doses (MY READING: a first batch the bags refused leaves no batch to match), judged again against the
  // bags and the sacs.
  if (outcome.second && first) {
    const known = facts.known;
    const options = secondBatchOptions(plan, known, facts.holding.held);
    let pick = second ? options.find(o => o.identifier === second) ?? null : null;
    if (!second) {
      const { chooseOption } = await import("../dice/workflows.mjs");
      const item = (actor.items ?? []).find(i => i.type === "feature" && i.name === "Poisoner") ?? { id: "poisoner", name: "Poisoner" };
      const got = await chooseOption(item, options.map(o => {
        const k = known.find(p => p.identifier === o.identifier);
        return { name: k?.name ?? o.identifier, tag: F("AZEROTH.PoisonCraft.Tier", { n: o.tier }), identifier: o.identifier, available: !o.refusal, description: o.refusal ? L(o.refusal) : F("AZEROTH.PoisonCraft.Second.Row", { n: outcome.doses }) };
      }), null, { label: "AZEROTH.PoisonCraft.Second.Button", prompt: F("AZEROTH.PoisonCraft.Second.Prompt", { n: outcome.doses }) });
      pick = got ? options.find(o => o.identifier === got.identifier) ?? null : null;
    }
    if (second && !pick) ui.notifications?.warn(L("AZEROTH.PoisonCraft.Refuse.NotKnown"));
    if (pick) {
      const heldNow = poisonCraftHolding([...(actor.items ?? [])].map(i => i.toObject())).held;
      // The materials held before the first batch spent its own: what is held now, with what the first batch took added back.
      const heldBefore = { ...heldNow, ...Object.fromEntries(spentFirst.map(m => [m.identifier, (heldNow[m.identifier] ?? 0) + m.count])) };
      const sb = secondBatchPlan(plan, outcome, pick, { known, held: heldBefore });
      const secondDose = sb.refusal ? null : await poisonData(sb.batch.identifier);
      const items = [...(actor.items ?? [])].map(i => ({ ...i.toObject(), id: i.id }));
      if (sb.refusal) ui.notifications?.warn(L(sb.refusal));
      else if (!secondDose || !dosesFit(items, facts.base, secondDose, sb.batch.doses)) ui.notifications?.warn(L("AZEROTH.PoisonCraft.Refuse.NoRoom"));
      else {
        const n = await createDoses(actor, secondDose, sb.batch.doses, facts.spellDc);
        if (n) {
          made.push({ identifier: sb.batch.identifier, name: secondDose.name, doses: n });
          await spendMaterials(actor, sb.spent);
        }
      }
    }
  }
  await postPoisonCard(actor, { roll: r, plan, row, outcome, made });
  return { ok: true, outcome, made };
}

/** Create `n` doses of a poison as ONE new stack: an ordinary 08 poison, its Test at the Rogue's Spell DC where higher. */
async function createDoses(actor, dose, n, spellDc) {
  const count = Math.max(0, int(n));
  if (!count) return 0;
  const data = foundry.utils.deepClone(dose);
  delete data._id;
  data.system = { ...data.system, quantity: count, container: null, well: null, equipped: false, use: madeDoseUse(data.system?.use ?? null, spellDc) };
  data.flags = { ...(data.flags ?? {}), [SCOPE]: { ...(data.flags?.[SCOPE] ?? {}), [MADE_DOSE_FLAG]: { by: actor.uuid, spellDc } } };
  const made = await actor.createEmbeddedDocuments("Item", [data]);
  return made?.length ? count : 0;
}

/** Spend the materials a batch takes: a quantity off each sac carried, deleting one emptied. */
async function spendMaterials(actor, spent = []) {
  for (const m of spent ?? []) {
    let need = int(m.count);
    for (const item of (actor.items ?? []).filter(i => i.system?.identifier === m.identifier)) {
      if (need <= 0) break;
      const q = Math.max(0, int(item.system?.quantity ?? 1));
      const take = Math.min(q, need);
      need -= take;
      if (q - take <= 0) await item.delete();
      else await item.update({ "system.quantity": q - take });
    }
  }
}

/** The Poison Test's card: the roll, the verdict in words, what was made. */
async function postPoisonCard(actor, { roll, plan, row, outcome, made }) {
  const content = await foundry.applications.handlebars.renderTemplate(POISON_CARD, {
    title: F("AZEROTH.PoisonCraft.Title", { name: row.name }),
    total: roll.total, dc: plan.dc, sl: roll.outcome?.sl ?? 0,
    verdict: L(`AZEROTH.Roll.Outcome.${outcome.success ? "Success" : "Failure"}`),
    subtitle: actor.name,
    lines: madeLines(made).map(m => F(madeLineKey(m), { n: m.doses, name: m.name, batches: m.batches })),
    none: !made.length
  });
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }), content, rolls: [roll],
    flags: { [SCOPE]: { kind: "poisonCraft", poisonCraft: { made, success: outcome.success, second: made.length > 1 } } }
  });
}
