/**
 * **THE DRUID REWORK'S DOORS** (0.20.0; Phases 4 and 5 of the Rogue / Druid / Ranger rework).
 * The law is `rules/druid-rework.mjs` and `rules/shapes.mjs`; this module only reads the world
 * and writes through the doors that already exist (forced movement, the shape writers, the
 * mitigation mark, the GM's queries).
 */

import { DIED_AT_FLAG, FORMS_TRADE_STATES, OAKSKIN_REFUSALS, druidPanel, SECOND_SPRING, cleanFailPush, deathOf, endsConditionsOf, oakskinChanges, oakskinMark,
  oakskinRefusal, secondSpringRefusal } from "../rules/druid-rework.mjs";
import { AZEROTH } from "../config.mjs";
import { THIRD_STEP_FLAG } from "../rules/death-holds.mjs";
import { standingMarkRefusal } from "../rules/reactions.mjs";
import { gmAbsentFor } from "../rules/gm-writes.mjs";
import { classFeatureOnUse, formsKnown } from "../rules/class-features.mjs";
import { allyOf, feetBetweenActors } from "../canvas/engaged.mjs";
import { cardPressUnrecordable } from "./card-presses.mjs";
import { untilNextTurnOrRound } from "./durations.mjs";
import { forceMove, forcedWords, regionCentreOf } from "./forced-movement.mjs";
import { SHAPE_KINDS, TRADE_REFUSALS, TRAVEL_KINDS, TRAVEL_REFUSALS, formTradeRefusal, isShapeshiftForm, tradedForms, travelKindsAt, travelRefusal } from "../rules/shapes.mjs";
import { writeQueue } from "../rules/write-queue.mjs";
import { secondaryLevel, tierForLevel } from "../rules/progression.mjs";

/**
 * **THE DRUID'S OWN LEVEL** (02 §10: a second class runs one tier behind): the character's level where the
 * Druid is the first class (or the item names none), else the second class's level. Read for the travel shapes'
 * *From level* column, the forms' tier and the trade, as the forms chooser reads it.
 *
 * @param {Actor} actor
 * @param {Item|null} [item]  the Shapeshift feature, whose flag names its class
 * @returns {number}
 */
export function druidLevelOf(actor, item = null) {
  const classes = actor?.classItems ?? [];
  const classId = item?.getFlag?.("azeroth-rpg", "feature")?.classId ?? null;
  const cls = classes.find(c => c.id === classId) ?? classes.find(c => c.system?.identifier === "druid" || c.name === "Druid") ?? null;
  const level = actor?.system?.level ?? 1;
  return classes.indexOf(cls) <= 0 ? level : secondaryLevel(level);
}

/** The Druid's own tier, off `druidLevelOf`. */
export function druidTierOf(actor, item = null) {
  return tierForLevel(druidLevelOf(actor, item));
}

/* -------------------------------------------- */
/*  Typhoon's push on a failed Test              */
/* -------------------------------------------- */

/**
 * The resisting creature's token on the card's scene: the card's own target row where it
 * names one, else the actor's own token (an unlinked token's actor carries it), else its first
 * active token.
 *
 * @param {ChatMessage} message
 * @param {Actor} actor
 * @returns {TokenDocument|null}
 */
export function resisterToken(message, actor) {
  const rows = message?.flags?.["azeroth-rpg"]?.targets ?? [];
  for (const row of rows) {
    if (!row || (row.actorUuid && row.actorUuid !== actor?.uuid && row.actorId !== actor?.id)) continue;
    const scene = game.scenes?.get(row.sceneId ?? "") ?? null;
    const doc = scene?.tokens?.get?.(row.tokenId ?? "") ?? null;
    if (doc && (doc.actor?.uuid === actor?.uuid || doc.actorId === actor?.id)) return doc;
  }
  if (actor?.token) return actor.token;
  return actor?.getActiveTokens?.(true, true)?.[0] ?? null;
}

/**
 * **04's TYPHOON, ON A FAILED BODY TEST** (*each creature in a 30-foot cone makes a Body
 * Resilience Test against your Spell DC or is pushed 10 feet per rank*), and its Hurricane
 * patch (*pushes and knocks down in the same way*): the creature that failed the card's Resist
 * is moved straight away from the user's token (Typhoon's cone is from you) or from the centre
 * of the area the card placed (Hurricane), through the forced-movement door - a displacement,
 * never metered and never an Opportunity Attack, on the GM's client where this one does not
 * own the token. The Prone at rank 2 is the card's own `onFailInflicts`, laid beside it.
 *
 * MY READING: where Hurricane's area has not been placed, the push is from the user's token.
 *
 * @param {{message: ChatMessage, actor: Actor, by?: Actor|null}} o  `by` the card's user
 * @returns {Promise<object|null>} the forced-movement result, or null where nothing was pushed
 */
export async function pushOnFail({ message, actor, by = null } = {}) {
  const push = cleanFailPush(message?.flags?.["azeroth-rpg"]?.failPush ?? null);
  if (!push || !actor) return null;
  const token = resisterToken(message, actor);
  if (!token) return null;
  let from = null;
  if (push.from === "area") {
    const region = (token.parent?.regions ?? []).find(r => r.flags?.["azeroth-rpg"]?.messageId === message.id) ?? null;
    if (region) from = regionCentreOf(region);
  }
  if (!from && push.source) {
    const source = fromUuidSync(push.source);
    if (source && source.parent?.id === token.parent?.id) from = source.getCenterPoint?.() ?? source.object?.center ?? null;
  }
  if (!from) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Druid.Typhoon.NoSource", { name: actor.name, talent: push.by }));
    return null;
  }
  const r = await forceMove({ token, from, feet: push.feet, toward: "away", by, name: token.name ?? actor.name });
  ui.notifications?.info(forcedWords(r, { toward: "away", source: push.by }));
  return r;
}

/* -------------------------------------------- */
/*  The travel shapes in Shapeshift's chooser    */
/* -------------------------------------------- */

/**
 * **02's TRAVEL SHAPES, AS ROWS IN SHAPESHIFT'S CHOOSER** (0.20.0: *As a Half-Action, you may ...
 * take a travel shape from Forms*): every row of 02's table, under its own heading, after the
 * forms. A row the Druid level has not reached, or every row while the Druid is in a started
 * fight, is listed and greyed with its reason in words (`travelRefusal`). Each carries its
 * `travel` kind and the bestiary block whose art the token wears; `learn` is never set, so a
 * travel shape is never a form learned (*does not count toward the forms you know*).
 *
 * @param {Actor} actor
 * @param {{entries?: Array<{uuid: string, name: string}>, level?: number}} o  the bestiary index rows and the Druid level
 * @returns {object[]}
 */
export function travelOptions(actor, { entries = [], level = 1 } = {}) {
  const inFight = Boolean(actor?.activeFight?.()?.started);
  const heading = game.i18n.localize("AZEROTH.Druid.Travel.Heading");
  return TRAVEL_KINDS.map((kind, i) => {
    const row = SHAPE_KINDS[kind];
    const entry = entries.find(e => e.name === row.entry) ?? null;
    const why = travelRefusal(kind, { inFight, druidLevel: level });
    const gives = game.i18n.localize(`AZEROTH.Druid.Travel.Gives.${kind}`);
    return {
      key: `travel:${kind}`, uuid: entry?.uuid ?? null, name: game.i18n.localize(`AZEROTH.Druid.Travel.Name.${kind}`),
      travel: kind, level: row.level, description: gives,
      tag: why ? game.i18n.format(why === TRAVEL_REFUSALS.level ? "AZEROTH.Druid.Travel.LevelTag" : "AZEROTH.Druid.Travel.FightTag", { level: row.level })
        : game.i18n.localize("AZEROTH.Druid.Travel.Tag"),
      ...(why ? { available: false, travelRefused: why } : {}),
      ...(i === 0 ? { heading } : {})
    };
  });
}

/**
 * **A TRAVEL SHAPE PICKED, JUDGED BEFORE ANYTHING IS PAID** (`useFeature`'s step 1b): one row
 * alone (a travel shape is never merged with a form, which Chimera's checklist would allow),
 * a block to wear, and `travelRefusal` asked AGAIN now - the chooser stood open while a fight
 * may have started. The refusal in words, or null.
 *
 * @param {Actor} actor
 * @param {object[]} picks  the chooser's rows
 * @param {{level?: number, itemName?: string}} [o]
 * @returns {string|null}
 */
export function travelJudgement(actor, picks = [], { level = 1, itemName = "" } = {}) {
  const travel = picks.filter(p => p?.travel);
  if (!travel.length) return null;
  if (picks.length !== 1) return game.i18n.format("AZEROTH.Druid.Travel.Alone", { name: itemName });
  const pick = travel[0];
  if (!pick.uuid) return game.i18n.format("AZEROTH.Shape.NoBlock", { name: itemName, form: pick.name ?? "" });
  const why = travelRefusal(pick.travel, { inFight: Boolean(actor?.activeFight?.()?.started), druidLevel: level });
  return why ? game.i18n.format(why, { level: SHAPE_KINDS[pick.travel]?.level ?? 1 }) : null;
}

/* -------------------------------------------- */
/*  The Long Rest trade                          */
/* -------------------------------------------- */

/** The actor flag the Long Rest's trade window stands under: `{generation, traded}`. */
export const TRADE_WINDOW_FLAG = "formTrade";

/** The Shapeshift feature a character holds, or null. */
export function shapeshiftItem(actor) {
  return (actor?.items ?? []).find(i => i.type === "feature" && i.system?.choice === "forms") ?? null;
}

/**
 * **THE LONG REST OPENS THE TRADE** (02's Shapeshift: *you may trade one for another when you finish a Long
 * Rest*): a Druid who knows a form has the window opened, keyed by the rest's generation, and the rest card says
 * so (`formTradeOpen`). It stands until the trade is made or the next rest (MY READING: *when you finish* is the
 * time after the rest, and nothing else in 02 closes it).
 *
 * @param {Actor} actor
 * @param {"short"|"long"} kind
 * @param {{generation?: number, gains?: object[]}} o
 */
export async function druidRest(actor, kind, { generation = 0, gains = [] } = {}) {
  if (kind !== "long" || actor?.type !== "character") return;
  const item = shapeshiftItem(actor);
  if (!item || !(item.system?.known ?? []).length) return;
  await actor.setFlag("azeroth-rpg", TRADE_WINDOW_FLAG, { generation: Math.trunc(Number(generation)) || 0, traded: false });
  gains.push({ kind: "formTradeOpen" });
}

/** The trade window as it stands now: this rest's, or null. */
export function tradeWindow(actor) {
  const w = actor?.getFlag?.("azeroth-rpg", TRADE_WINDOW_FLAG) ?? null;
  const generation = Math.trunc(Number(actor?.getFlag?.("azeroth-rpg", "restGeneration"))) || 0;
  return w && typeof w === "object" && (Math.trunc(Number(w.generation)) || 0) === generation ? w : null;
}

/** One queue for the trade window's writes, keyed by the actor (`rules/write-queue.mjs`). */
const TRADE_QUEUE = writeQueue({
  onStall: doc => ui.notifications?.warn(game.i18n.format("AZEROTH.Druid.Trade.Stalled", { name: doc?.name ?? "" }))
});

/**
 * **THE TRADE CLAIMED** (`tradeForm`, before the forms are written): this rest's window marked traded with this
 * press's stamp, inside the queue, and read back so a claim another write put over it is not taken for this one's.
 * Answers the claim, or null where the window is not this rest's or was already traded.
 */
async function claimTrade(actor) {
  return TRADE_QUEUE.run(`actor:${actor?.uuid ?? actor?.id ?? "none"}`, async () => {
    const w = tradeWindow(actor);
    if (!w || w.traded === true) return null;
    const claim = foundry.utils.randomID();
    await actor.setFlag("azeroth-rpg", TRADE_WINDOW_FLAG, { ...w, traded: true, claim });
    return actor.getFlag("azeroth-rpg", TRADE_WINDOW_FLAG)?.claim === claim ? claim : null;
  }, actor);
}

/** **THE TRADE GIVEN BACK** where the forms could not be written: the window open again, if this claim still holds it. */
async function giveBackTrade(actor, claim) {
  return TRADE_QUEUE.run(`actor:${actor?.uuid ?? actor?.id ?? "none"}`, async () => {
    const w = actor.getFlag("azeroth-rpg", TRADE_WINDOW_FLAG) ?? null;
    if (!w || w.claim !== claim) return false;
    await actor.setFlag("azeroth-rpg", TRADE_WINDOW_FLAG, { ...w, traded: false, claim: null });
    return true;
  }, actor);
}

/** 14's Beasts as the bestiary pack's index carries them, for the trade's chooser and its judgement. */
async function formEntries() {
  const pack = game.packs?.get("azeroth-rpg.bestiary");
  if (!pack) return [];
  const index = await pack.getIndex({ fields: ["system.creatureType", "system.weightClass", "system.tier", "system.description", "system.isBoss"] });
  return index.map(e => ({
    uuid: e.uuid, name: e.name, creatureType: e.system?.creatureType ?? null, weightClass: e.system?.weightClass ?? null,
    tier: e.system?.tier ?? 1, isBoss: e.system?.isBoss === true, description: e.system?.description ?? ""
  }));
}

/**
 * **TRADE ONE FORM FOR ANOTHER** (02's Shapeshift; `rules/shapes.mjs#formTradeRefusal`), the door the Forms
 * panel's **Trade a form** presses: two picks through the one chooser - the form given up, then the form taken
 * (02's forms alone: a Beast at Chaff or Standard weight, or the Mountain Lion, none above the Druid's tier, greyed
 * in words) - judged whole with the window read AGAIN after both choosers, and then ONE write of the Shapeshift
 * feature's `known` with the window marked traded. A form worn now stays worn until it is left (MY READING).
 * `give` and `take` (names) hand the picks in for a batch.
 *
 * @param {Actor} actor
 * @param {{give?: string|null, take?: string|null}} [o]
 * @returns {Promise<{give: string, take: string}|null>}
 */
export async function tradeForm(actor, { give = null, take = null } = {}) {
  const item = shapeshiftItem(actor);
  const warn = (key, data = {}) => { ui.notifications?.warn(game.i18n.format(key, { name: actor?.name ?? "", ...data })); return null; };
  if (!item) return warn("AZEROTH.Druid.Trade.NoShapeshift");
  const judge = (g, t, entry) => formTradeRefusal({
    known: (item.system?.known ?? []).map(k => k.name), give: g, take: t, takeEntry: entry,
    takeTier: entry?.tier ?? 1, druidTier: druidTierOf(actor, item),
    atLongRest: Boolean(tradeWindow(actor)), tradedThisRest: tradeWindow(actor)?.traded === true
  });
  // The window, asked before any chooser opens (and again in the whole judgement after them).
  const open = tradeWindow(actor);
  if (!open) return warn(TRADE_REFUSALS.notRest);
  if (open.traded === true) return warn(TRADE_REFUSALS.used);
  const entries = await formEntries();
  const flow = game.system.azeroth.workflows;
  const known = item.system?.known ?? [];
  let giveName = give;
  if (!giveName) {
    const pick = await flow.chooseOption(item, known.map(k => ({ key: k.uuid ?? k.name, name: k.name, description: "" })), null,
      { prompt: game.i18n.localize("AZEROTH.Druid.Trade.GivePrompt"), label: "AZEROTH.Druid.Trade.Next" });
    if (!pick) return null;
    giveName = pick.name;
  }
  let takeName = take;
  const tier = druidTierOf(actor, item);
  if (!takeName) {
    const names = new Set(known.map(k => k.name));
    const rows = entries.filter(e => isShapeshiftForm(e) && !names.has(e.name)).sort((a, b) => a.name.localeCompare(b.name)).map(e => {
      const over = (Number(e.tier) || 1) > tier;
      return {
        key: e.uuid, uuid: e.uuid, name: e.name, description: e.description,
        tag: over ? game.i18n.format("AZEROTH.Shape.FormTierTag", { tier: e.tier ?? 1, druid: tier }) : `${game.i18n.localize("AZEROTH.Sheet.Tier")} ${e.tier ?? 1}`,
        ...(over ? { available: false } : {})
      };
    });
    const pick = await flow.chooseOption(item, rows, game.i18n.format("AZEROTH.Druid.Trade.GivesUp", { form: giveName }),
      { prompt: game.i18n.localize("AZEROTH.Druid.Trade.TakePrompt"), label: "AZEROTH.Druid.Trade.Confirm" });
    if (!pick) return null;
    takeName = pick.name;
  }
  // Judged whole, AFTER both choosers: the window and the forms known are read again now.
  const entry = entries.find(e => e.name === takeName) ?? null;
  if (!entry) return warn("AZEROTH.Shape.NoBlock", { form: takeName });
  const why = judge(giveName, takeName, entry);
  if (why) return warn(why);
  // **THE TRADE CLAIMED BEFORE THE FORMS ARE WRITTEN** (the architect's review of Phases 4 and 5): the window is
  // marked traded first, inside the queue, so two presses cannot both trade; a forms write that fails gives the
  // window back and says so.
  const claim = await claimTrade(actor);
  if (!claim) return warn(TRADE_REFUSALS.used);
  const now = (item.system?.known ?? []).map(k => ({ uuid: k.uuid, name: k.name }));
  // `rules/shapes.mjs#tradedForms` is the trade's law over the names; each name is put back with its block.
  const next = tradedForms(now.map(k => k.name), giveName, entry.name)
    .map((name, i) => (name === now[i].name ? now[i] : { uuid: entry.uuid, name: entry.name }));
  try {
    await item.update({ "system.known": next });
  } catch (err) {
    console.warn("azeroth-rpg | a form trade could not be written", err);
    await giveBackTrade(actor, claim);
    return warn("AZEROTH.Druid.Trade.Failed");
  }
  const token = actor.getActiveTokens?.(true, true)?.[0] ?? null;
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p class="azeroth-drain">${foundry.utils.escapeHTML(game.i18n.format("AZEROTH.Druid.Trade.Done", { name: actor.name, give: giveName, take: entry.name }))}</p>`,
    // Phase 6's record: who traded, from which token, and the two forms.
    flags: { "azeroth-rpg": { kind: "formTrade", source: token?.uuid ?? null, give: giveName, take: entry.name } }
  });
  return { give: giveName, take: entry.name };
}

/* -------------------------------------------- */
/*  The Uses: Oakskin, Second Spring, Tranquillity */
/* -------------------------------------------- */

/** The query Second Spring's return and Tranquillity's ended conditions are written through on the active GM. */
export const DRUID_QUERY = "azeroth-rpg.druidRework";

/** The creature a card's target row names (the token's own actor for an unlinked one), or null. */
function rowActor(row) {
  if (!row) return null;
  if (row.sceneId && row.tokenId) {
    const doc = game.scenes?.get(row.sceneId)?.tokens?.get(row.tokenId) ?? null;
    if (doc?.actor) return doc.actor;
  }
  if (row.actorUuid) {
    try {
      const a = fromUuidSync(row.actorUuid);
      if (a?.documentName === "Actor") return a;
    } catch { /* a stale uuid names nobody */ }
  }
  return row.actorId ? game.actors?.get(row.actorId) ?? null : null;
}

/** No GM online to write on a creature this client does not own. */
const gmAbsent = actors => gmAbsentFor({ owned: (actors ?? []).filter(Boolean).map(a => a.isOwner === true), isGM: game.user?.isGM === true, gmActive: Boolean(game.users?.activeGM) });

/** Oakskin's judgement off the card and the row the press named: the refusal key, or null. */
export function oakskinCardRefusal(actor, message, index) {
  const flags = message?.flags?.["azeroth-rpg"] ?? {};
  const i = Number.isInteger(index) ? index : null;
  const struck = i !== null ? rowActor(flags.targets?.[i] ?? null) : null;
  return oakskinRefusal({
    named: Boolean(message) && i !== null,
    kind: flags.kind ?? null, notAttack: flags.notAttack === true || Boolean(flags.parry),
    own: Boolean(struck) && (struck.uuid === actor?.uuid || (!struck.isToken && struck.id === actor?.id)),
    row: i !== null ? (flags.damageByTarget?.[i] ?? null) : null,
    stage: i !== null ? (flags.attackResolution?.targets?.[i]?.stage ?? null) : null
  });
}

/** Whether, and when, a creature is dead (`rules/druid-rework.mjs#deathOf`), read off it now. */
export function deathOfActor(actor) {
  const defeated = CONFIG.specialStatusEffects?.DEFEATED ?? "dead";
  const third = actor?.getFlag?.("azeroth-rpg", THIRD_STEP_FLAG) ?? null;
  return deathOf({
    character: actor?.type === "character",
    steps: actor?.system?.deathSteps ?? 0, limit: actor?.system?.deathStepLimit ?? 3,
    thirdStepTime: third && typeof third === "object" && Number.isFinite(Number(third.time)) ? Number(third.time) : null,
    defeated: actor?.statuses?.has?.(defeated) === true,
    health: Number.isFinite(Number(actor?.system?.health?.value)) ? Number(actor.system.health.value) : null,
    diedAt: Number.isFinite(Number(actor?.getFlag?.("azeroth-rpg", DIED_AT_FLAG))) ? Number(actor.getFlag("azeroth-rpg", DIED_AT_FLAG)) : null
  });
}

/** Second Spring's judgement of one creature named, measured now: the refusal key, or null. */
export function secondSpringJudged(actor, target, { named = 1 } = {}) {
  const death = deathOfActor(target);
  return secondSpringRefusal({
    named, self: Boolean(target) && target.uuid === actor?.uuid,
    ally: Boolean(target) && allyOf(actor, target), dead: death.dead, at: death.at, now: game.time?.worldTime ?? 0,
    distance: target ? feetBetweenActors(actor, target) : null
  });
}

/**
 * **THE DRUID'S USES, JUDGED BEFORE ANYTHING IS PAID** (`useFeature`, beside the other classes' judgements; D-768's
 * order): Oakskin's card row (pressed from the incoming card, `oakskinFromCard`), Second Spring's one dead ally, and
 * Tranquillity's conditions carried on its card for the heal's Apply. Null where the Use is refused (said in words,
 * nothing spent); `{key: null}` where the Use is none of these.
 *
 * @param {{actor: Actor, item: Item, onUse: object|null, list?: object[], answers?: object|null}} o
 */
export async function judgeDruidUse({ actor, item, onUse = null, list = [], answers = null } = {}) {
  const warn = (key, data = {}) => {
    ui.notifications?.warn(game.i18n.format(key, { name: actor?.name ?? "", feature: item?.name ?? "", feet: SECOND_SPRING.feet, ...data }));
    return null;
  };
  const kind = onUse?.druid?.kind ?? null;
  if (kind === "oakskin") {
    const message = answers?.messageId ? (game.messages?.get(answers.messageId) ?? null) : null;
    const index = Number.isInteger(answers?.index) ? answers.index : null;
    const refused = oakskinCardRefusal(actor, message, index);
    if (refused) return warn(refused);
    // One mark lane (D-693): a mark standing for THIS card already answers it.
    const held = actor.getFlag("azeroth-rpg", "mitigate") ?? null;
    if (held?.messageId === message.id) return warn(OAKSKIN_REFUSALS.answered);
    const stands = standingMarkRefusal(held, { door: "reaction" });
    if (stands) return warn(stands.key, stands.params ?? {});
    // The card is the striker's: the row is annotated on the GM's client where this one may not write it.
    if (cardPressUnrecordable(message)) return warn("AZEROTH.Card.PressNoGM");
    return { key: "oakskin", messageId: message.id, index, tier: actor.system?.tier ?? 1, source: message.speaker?.alias ?? "" };
  }
  if (kind === "secondSpring") {
    const one = (list ?? [])[0] ?? null;
    const target = rowActor(one);
    const refused = secondSpringJudged(actor, target, { named: (list ?? []).length });
    if (refused) return warn(refused, { target: one?.name ?? target?.name ?? "" });
    if (gmAbsent([target])) return warn("AZEROTH.LegacyUse.NoGM");
    return { key: "secondSpring", target, name: one?.name ?? target.name };
  }
  const ends = endsConditionsOf(onUse?.endsConditions, Object.keys(AZEROTH.conditions ?? {}));
  if (ends.length) return { key: "tranquil", cardFlags: { endsConditions: ends } };
  return { key: null };
}

/**
 * **WHAT A DRUID USE LANDS** (`useFeature`): Oakskin once it is paid (`phase: "paid"`) - the mark on this card's row,
 * the row annotated, and the Armor Point effect until the start of the Druid's next turn (one round of the world's
 * clock out of a fight, D-778) - and Second Spring once its DC 20 Casting Test is made (`phase: "tested"`): the ally
 * back at 1 Health on a success, nothing on a failure. The card's lines.
 *
 * @param {object|null} plan  `judgeDruidUse`'s
 * @param {{actor: Actor, item: Item, phase: "paid"|"tested", success?: boolean}} o
 * @returns {Promise<string[]>}
 */
export async function landDruidUse(plan, { actor, item, phase = "paid", success = true } = {}) {
  const lines = [];
  if (plan?.key === "oakskin" && phase === "paid") {
    const mark = oakskinMark({ name: item.name, tier: plan.tier, messageId: plan.messageId });
    await actor.setFlag("azeroth-rpg", "mitigate", mark);
    const { annotateMitigation } = await import("../dice/annotate.mjs");
    await annotateMitigation({ messageId: plan.messageId, index: plan.index, mark, reaction: "oakskin" });
    const ap = actor.system?.ap ?? {};
    const locations = Object.keys(AZEROTH.locations ?? {}).filter(k => ap[k] !== null && ap[k] !== undefined);
    const span = untilNextTurnOrRound(actor) ?? {};
    await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: item.name, img: item.img, origin: actor.uuid, description: game.i18n.localize("AZEROTH.Druid.Oakskin.Effect"), ...span,
      system: { changes: oakskinChanges(locations) },
      flags: { "azeroth-rpg": { [OAKSKIN_FLAG]: { messageId: plan.messageId, index: plan.index } } }
    }]);
    lines.push(game.i18n.format("AZEROTH.Druid.Oakskin.Landed", { name: actor.name, n: mark.amount, source: plan.source }));
  }
  if (plan?.key === "secondSpring" && phase === "tested") {
    if (!success) {
      lines.push(game.i18n.format("AZEROTH.Druid.SecondSpring.Failed", { name: actor.name, target: plan.name }));
      return lines;
    }
    const done = await secondSpringReturn({ target: plan.target, by: actor, item });
    lines.push(game.i18n.format(done ? "AZEROTH.Druid.SecondSpring.Risen" : "AZEROTH.Druid.SecondSpring.NotRisen", { target: plan.name, n: SECOND_SPRING.health }));
  }
  return lines;
}

/** The flag Oakskin's Armor Point effect carries: the card and the row it answered. */
export const OAKSKIN_FLAG = "oakskin";

/**
 * The return, written here: Health 1, the Dying track cleared, the defeat taken off (the mark and the combatant), the
 * death's time forgotten. **Its Critical Injuries stay** (nothing here touches an injury effect), and it is not stood
 * up from Prone (MY READING: *returns to life* says nothing of standing, where 04's Ancestral Spirit says *stands*).
 */
async function returnHere(target) {
  await target.update({
    "system.health.value": SECOND_SPRING.health, "system.deathSteps": 0,
    [`flags.azeroth-rpg.${THIRD_STEP_FLAG}`]: null, [`flags.azeroth-rpg.${DIED_AT_FLAG}`]: null
  });
  if (target.getFlag?.("azeroth-rpg", "stabilized")) await target.unsetFlag("azeroth-rpg", "stabilized");
  const defeated = CONFIG.specialStatusEffects?.DEFEATED ?? "dead";
  if (target.statuses?.has?.(defeated)) await target.toggleStatusEffect(defeated, { active: false });
  const tokenIds = new Set((target.isToken ? [target.token] : (target.getDependentTokens?.() ?? [])).filter(Boolean).map(t => t.id));
  for (const fight of game.combats ?? []) {
    for (const c of fight.combatants ?? []) {
      if (c.defeated === true && c.isOwner && (tokenIds.has(c.tokenId) || (!c.tokenId && c.actorId === target.id))) await c.update({ defeated: false });
    }
  }
  return true;
}

/**
 * **SECOND SPRING'S RETURN**, here where this client owns the creature, else on the active GM's client, judged
 * there again off the Druid's own feature and the creature as it stands.
 *
 * @param {{target: Actor, by: Actor, item: Item}} o
 * @returns {Promise<boolean>}
 */
export async function secondSpringReturn({ target, by, item }) {
  if (!target) return false;
  try {
    if (target.isOwner) return await returnHere(target);
    const done = await game.users.activeGM.query(DRUID_QUERY, { act: "secondSpring", targetUuid: target.uuid, byUuid: by.uuid, featureId: item.id }, { timeout: 30000 });
    return done?.ok === true;
  } catch (err) {
    ui.notifications?.warn(err.message);
    return false;
  }
}

/**
 * **TRANQUILLITY'S CONDITIONS, ENDED ON A CREATURE ITS HEAL REACHES** (04: *... and Frightened and Charmed end on
 * it*): the card's Apply on one row (`dice/chat.mjs#applyHealingToTargets`) ends every condition the card carries
 * on that row's creature, here or on the GM's client. MY READING: they end with the heal's Apply, the card's own
 * door for the heal, whatever Health it restores.
 *
 * @param {ChatMessage} message
 * @param {Actor} target
 * @param {number} index
 * @returns {Promise<string[]>} the conditions ended
 */
export async function endConditionsOnHealed(message, target, index) {
  const ends = endsConditionsOf(message?.flags?.["azeroth-rpg"]?.endsConditions, Object.keys(AZEROTH.conditions ?? {}));
  if (!ends.length || !target) return [];
  try {
    const ended = target.isOwner ? await endHere(target, ends)
      : (await game.users.activeGM.query(DRUID_QUERY, { act: "tranquil", messageId: message.id, index }, { timeout: 30000 }))?.ended ?? [];
    if (ended.length) {
      ui.notifications?.info(game.i18n.format("AZEROTH.Druid.Tranquillity.Ended", {
        name: target.name, conditions: ended.map(c => game.i18n.localize(AZEROTH.conditions[c] ?? c)).join(", ")
      }));
    }
    return ended;
  } catch (err) {
    ui.notifications?.warn(err.message);
    return [];
  }
}

/** End each condition here: the ones the creature carried. */
async function endHere(target, ids) {
  const { cureHere } = await import("./legacy-uses.mjs");
  const ended = [];
  for (const id of ids) if (await cureHere(target, id)) ended.push(id);
  return ended;
}

/**
 * The GM-side handler (`CONFIG.queries[DRUID_QUERY]`, `module/queries.mjs`). Core checks only who may query, so
 * each act is judged again here: Second Spring against the Druid's own feature (held, a Second Spring) and the
 * creature as it stands; Tranquillity against the card (its conditions, the row's creature, an asker who owns the
 * healer or is a GM).
 */
export async function druidQueryHandler(payload = {}, { user = null } = {}) {
  if (!game.user?.isGM) throw new Error(game.i18n.localize("AZEROTH.LegacyUse.NoGM"));
  if (payload?.act === "secondSpring") {
    const by = await fromUuid(payload.byUuid ?? "");
    const target = await fromUuid(payload.targetUuid ?? "");
    const item = by?.items?.get?.(payload.featureId ?? "") ?? null;
    if (!by || !target || !item || (user && !by.testUserPermission(user, "OWNER"))) throw new Error(game.i18n.localize("AZEROTH.Card.TargetGone"));
    if (classFeatureOnUse(item.system?.className ?? "", item.name)?.druid?.kind !== "secondSpring") throw new Error(game.i18n.localize("AZEROTH.Card.TargetGone"));
    const refused = secondSpringJudged(by, target);
    if (refused) throw new Error(game.i18n.format(refused, { name: by.name, target: target.name, feet: SECOND_SPRING.feet }));
    return { ok: await returnHere(target) };
  }
  if (payload?.act === "tranquil") {
    const message = game.messages?.get(payload.messageId ?? "") ?? null;
    const index = Number(payload.index);
    const target = message && Number.isInteger(index) ? rowActor(message.flags?.["azeroth-rpg"]?.targets?.[index] ?? null) : null;
    const healer = message ? ChatMessage.getSpeakerActor(message.speaker) : null;
    if (!target || (user && !user.isGM && !healer?.testUserPermission?.(user, "OWNER"))) throw new Error(game.i18n.localize("AZEROTH.Card.TargetGone"));
    const ends = endsConditionsOf(message.flags["azeroth-rpg"].endsConditions, Object.keys(AZEROTH.conditions ?? {}));
    return { ended: await endHere(target, ends) };
  }
  throw new Error(`druidRework: no such act ${JSON.stringify(payload?.act)}`);
}

/**
 * **THE DEATH'S TIME, STAMPED** (Second Spring's *died within the last minute*, MY READING): the death watch hands
 * every creature that becomes a corpse (`died`) on the active GM's client, and its world time is written on it. A
 * character's last Death Step carries its own time (`thirdStep.time`), which `deathOfActor` reads beside this.
 */
export function registerDruidHooks() {
  import("./death-watch.mjs").then(({ onDeath }) => onDeath(event => {
    if (!event?.died || !event.actor) return undefined;
    return event.actor.setFlag("azeroth-rpg", DIED_AT_FLAG, game.time?.worldTime ?? 0);
  })).catch(err => console.warn("azeroth-rpg | Druid death watch", err));
}

/**
 * **OAKSKIN PRESSED FROM THE INCOMING CARD** (`dice/chat.mjs`' `druidOakskin`): the row's creature, owned here (the
 * row's own audience, `data-reaction-owner`), presses its Oakskin feature through the feature's own door, which
 * judges the card again before anything is paid.
 */
export async function oakskinFromCard(button, message) {
  const index = Number(button?.dataset?.targetIndex);
  const row = Number.isInteger(index) ? (message?.flags?.["azeroth-rpg"]?.targets?.[index] ?? null) : null;
  const defender = rowActor(row);
  if (!defender) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.TargetGone"));
    return null;
  }
  if (!defender.isOwner) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Reaction.Refuse.NotYours", { name: defender.name }));
    return null;
  }
  const feature = defender.items.get(button.dataset.featureId ?? "") ?? null;
  if (feature?.type !== "feature") {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.TargetGone"));
    return null;
  }
  const { useFeatureWithDialog } = await import("../applications/actions.mjs");
  return useFeatureWithDialog(defender, feature, null, { answers: { messageId: message.id, index } });
}

/* -------------------------------------------- */
/*  The Combat tab's Forms panel                 */
/* -------------------------------------------- */

/**
 * **THE FORMS PANEL** (the brief's *Forms and travel shapes on the Combat tab*): a Druid's alone - a character
 * holding Shapeshift. The forms known against 02's count (`formsKnown` at the Druid's level, the chooser's own
 * reading), the trade's state in words with **Trade a form** (`tradeForm`), Shapeshift's own Use button (the forms
 * and the travel shapes are rows in its one chooser, so the door pressed is the one `useFeature` judges) and the
 * shape worn now. Every word is a key; the law is `rules/druid-rework.mjs#druidPanel`.
 *
 * @param {Actor} actor
 * @returns {object|null}
 */
export function druidPanelFor(actor) {
  if (actor?.type !== "character") return null;
  const item = shapeshiftItem(actor);
  if (!item) return null;
  const L = key => game.i18n.localize(key);
  const F = (key, data) => game.i18n.format(key, data);
  const cls = actor.items.find(i => i.type === "class" && (i.system?.forms ?? []).length) ?? null;
  const level = druidLevelOf(actor, item);
  const max = formsKnown(cls?.system?.forms ?? [], level);
  const facts = druidPanel({
    known: (item.system?.known ?? []).map(k => k.name), max, window: tradeWindow(actor),
    shape: actor.shape, travelKinds: TRAVEL_KINDS
  });
  // `rules/shapes.mjs#travelKindsAt` is 02's *From level* column, the one reading of which shapes the level reaches.
  const reachedNow = new Set(travelKindsAt(level));
  const travelLevels = TRAVEL_KINDS.map(kind => ({
    kind, name: L(`AZEROTH.Druid.Travel.Name.${kind}`), gives: L(`AZEROTH.Druid.Travel.Gives.${kind}`),
    reached: reachedNow.has(kind),
    tag: reachedNow.has(kind) ? L("AZEROTH.Druid.Travel.Tag") : F("AZEROTH.Druid.Travel.LevelTag", { level: SHAPE_KINDS[kind]?.level ?? 1 })
  }));
  const current = facts.current
    ? F("AZEROTH.Druid.Travel.Current", { form: facts.current.travel ? L(`AZEROTH.Druid.Travel.Name.${facts.current.travel}`) : facts.current.name })
    : "";
  return {
    itemId: item.id,
    knownLine: F("AZEROTH.Druid.Forms.Known", { n: facts.count, max: facts.max }),
    forms: facts.known,
    none: facts.count ? "" : L("AZEROTH.Druid.Forms.None"),
    trade: facts.trade,
    tradeWords: L(`AZEROTH.Druid.Forms.${FORMS_TRADE_STATES[facts.trade]}`),
    canTrade: facts.canTrade,
    tradeLabel: L("AZEROTH.Druid.Forms.Trade"),
    useLabel: L("AZEROTH.Druid.Travel.Take"),
    travel: travelLevels,
    current
  };
}
