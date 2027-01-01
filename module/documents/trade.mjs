/**
 * TRADING BETWEEN TWO CHARACTERS, ON THE WORLD'S SIDE (D-2637 to D-2640). `rules/trade.mjs` is the law and
 * writes nothing; this is the door every write goes through, in the auction house's shape.
 *
 * - **The open trades are one world setting.** A player can write neither it nor the other character, so
 *   every press is a query to the GM whose client runs the table's loot (`lootGM`), a second GM's included.
 * - **A query runs in every tab that GM has open** (14.367), so every id is made by the presser and every
 *   count and purse is written as what it comes to: the same press run twice writes the same thing twice,
 *   and the create of an item already there is refused by the server, which is the lock.
 * - **The settle's order is what loses nothing**: the trade is marked, every item is made on its new
 *   owner, the coin moves with a stamp on each purse, and only then are the originals taken. A browser
 *   closed anywhere in it is finished or put back at the next load (`resumeTrades`).
 */

import {
  TRADE_PAID_FLAG, acceptTrade, afterGiving, bothAccepted, cleanTrades, fingerprint, judgeTrade, purseAfter, putCoin,
  putItem, resumeTrade, sideOf, startTrade, tradeIn, tradeOf, tradeRefusal, unacceptTrade, withTrade
} from "../rules/trade.mjs";
import { admit, unitsOf } from "../rules/slots.mjs";
import { endsWithItem, lightSourceOf } from "../rules/light-sources.mjs";
import { openTrades, setTrades } from "../settings.mjs";
import { coins } from "../helpers/coins.mjs";
import { cardName } from "../helpers/identify-words.mjs";
import { carriedCopy, lootGM, serialised } from "./loot-offer.mjs";

const { renderTemplate } = foundry.applications.handlebars;
const SCOPE = "azeroth-rpg";

export const TRADE_QUERY = "azeroth-rpg.trade";
export const TRADE_CARD_TEMPLATE = "systems/azeroth-rpg/templates/chat/trade-card.hbs";

/** What a trade is refused for, by the law's code. */
export const REFUSALS = Object.freeze({
  closed: "AZEROTH.Trade.Refuse.Closed",
  notYours: "AZEROTH.Trade.Refuse.NotYours",
  noCharacter: "AZEROTH.Trade.Refuse.NoCharacter",
  self: "AZEROTH.Trade.Refuse.Self",
  busy: "AZEROTH.Trade.Refuse.Busy",
  tooMany: "AZEROTH.Trade.Refuse.TooMany",
  noCoin: "AZEROTH.Trade.Refuse.NoCoin",
  short: "AZEROTH.Trade.Refuse.Short",
  changed: "AZEROTH.Trade.Refuse.Changed",
  empty: "AZEROTH.Trade.Refuse.Empty",
  settling: "AZEROTH.Trade.Refuse.Settling",
  fewer: "AZEROTH.Trade.Refuse.Fewer",
  noRoom: "AZEROTH.Trade.Refuse.NoRoom",
  failed: "AZEROTH.Trade.Refuse.Failed",
  // Why one thing may not be given.
  gone: "AZEROTH.Trade.Item.Gone",
  notAThing: "AZEROTH.Trade.Item.NotAThing",
  custody: "AZEROTH.Trade.Item.Custody",
  spokenFor: "AZEROTH.Trade.Item.SpokenFor",
  bound: "AZEROTH.Trade.Item.Bound",
  soulbound: "AZEROTH.Enchantment.Refuse.Trade",
  placed: "AZEROTH.Trade.Item.Placed",
  lit: "AZEROTH.Trade.Item.Lit",
  full: "AZEROTH.Trade.Item.Full",
  worn: "AZEROTH.Trade.Item.Worn"
});

export const tradeWords = (code, params = {}) => game.i18n.format(REFUSALS[code] ?? REFUSALS.closed, { name: "", who: "", n: "", ...params });

/** Refuse by throwing: a query carries an error's message back to the presser and nothing else. */
function refuse(code, params) {
  throw new Error(tradeWords(code, params ?? {}));
}

/* -------------------------------------------- */
/*  Who, and what they hold                      */
/* -------------------------------------------- */

/** The world character an address names, never a token's own copy, whose bags are not the character's. */
export function traderAt(uuid) {
  const actor = uuid ? fromUuidSync(uuid) : null;
  return actor?.documentName === "Actor" && actor.type === "character" && !actor.isToken ? game.actors.get(actor.id) ?? null : null;
}

/** Whether a player who owns this character is here to answer for it. */
export const playerIsHere = actor => game.users.some(u => u.active && !u.isGM && actor?.testUserPermission(u, "OWNER"));

/** Whether this user answers for this character: its player, or a GM while none of its players is here. */
export function answersFor(user, actor) {
  if (!user || !actor) return false;
  return user.isGM ? !playerIsHere(actor) : actor.testUserPermission(user, "OWNER");
}

/** Every character this one could trade with: the Party first, then by name. */
export function partnersOf(actor) {
  return game.actors.filter(a => a.type === "character" && a.id !== actor?.id && (a.hasPlayerOwner || a.isParty === true))
    .sort((a, b) => Number(b.isParty === true) - Number(a.isParty === true) || a.name.localeCompare(b.name));
}

/** A purse off the STORED data: a derived or an effect's number is not coin. */
export const coinOf = actor => Math.max(0, Math.trunc(Number(actor?._source?.system?.coin) || 0));
const paidFor = (actor, id) => actor?._source?.flags?.[SCOPE]?.[TRADE_PAID_FLAG] === id;

/** The stored data of a thing with its id, and the one derived field the bag law reads (`item.mjs#rowsOf`). */
function rowOf(item) {
  const data = item.toObject();
  data.id = item.id;
  if (item.system?.augment) data.system = { ...data.system, augment: item.system.augment };
  return data;
}

/** Is this the light the character is carrying lit, which would go out without it? */
function isLit(actor, item) {
  const burning = actor.effects.some(e => e.flags?.[SCOPE]?.light?.itemId === item.id);
  return burning && endsWithItem({ source: lightSourceOf(item), flag: item.flags?.[SCOPE]?.light ?? null });
}

/** Why a character may not give this thing, as a code, or null. */
export function giveRefusal(actor, item) {
  if (!actor || !item) return "gone";
  return tradeRefusal(item, { items: actor.items, lit: isLit(actor, item) });
}

/** What both sides show now, for the press that accepts it and for the client that checks it. */
export function tradeSeen(trade) {
  const actors = trade.sides.map(s => traderAt(s.uuid));
  return fingerprint(trade, (i, id) => actors[i]?.items.get(id)?.toObject() ?? null);
}

/* -------------------------------------------- */
/*  Acting                                       */
/* -------------------------------------------- */

const ACTS = new Map(Object.entries({
  start: startHere, put: putHere, coin: coinHere, accept: acceptHere, unaccept: unacceptHere, cancel: cancelHere
}));

/** The GM-side handler (`module/queries.mjs`): core checks nothing but the right to ask, so this does. */
export async function tradeQueryHandler(payload = {}, { user = null } = {}) {
  return serialised(async () => {
    const { action, tradeId, ...what } = payload ?? {};
    const known = user ? game.users.get(user.id) : null;
    const act = ACTS.get(action);
    if (!act || !known) refuse("closed");
    const trade = tradeIn(openTrades(), tradeId);
    if (action === "start") return startHere({ ...what, tradeId }, known);
    if (!trade) refuse("closed");
    if (trade.stage !== "open") refuse("settling");
    return act(what, known, trade);
  });
}

/**
 * Do one thing: here where this client runs the trades, on that GM's client otherwise. A refusal is shown
 * and handed back, never thrown.
 *
 * @returns {Promise<{ok: boolean, noop?: boolean, done?: boolean, reason?: string}>}
 */
export async function tradeAct(action, what = {}) {
  const payload = { ...what, action };
  try {
    const gm = lootGM();
    if (!gm) throw new Error(game.i18n.localize("AZEROTH.Trade.NoGM"));
    if (gm.isSelf) return await CONFIG.queries[TRADE_QUERY](payload, { user: game.user });
    return await gm.query(TRADE_QUERY, payload, { timeout: 60000 });
  } catch (err) {
    // Core's own words for a GM whose browser went away while this waited.
    const reason = /timed out/i.test(err.message) ? game.i18n.localize("AZEROTH.Trade.NoAnswer") : err.message;
    ui.notifications?.warn(reason);
    return { ok: false, reason };
  }
}

/** Write what the law answered, or refuse in its words. */
async function write(verdict, params = {}, tag = "act") {
  if (!verdict.ok) refuse(verdict.code, { ...params, ...(verdict.params ?? {}) });
  if (!verdict.noop) await setTrades(withTrade(openTrades(), verdict.trade.id, verdict.trade), { tag, tradeId: verdict.trade.id });
  return { ok: true, tradeId: verdict.trade.id, ...(verdict.noop ? { noop: true } : {}) };
}

/** The side this user may move: the one named, and only where they answer for it. */
function sideFor(trade, uuid, user) {
  const side = sideOf(trade, uuid);
  if (side < 0 || !answersFor(user, traderAt(uuid))) refuse("notYours", { who: trade.sides[side]?.name ?? "" });
  return side;
}

async function startHere({ tradeId, mine, partner, itemId, newId }, user) {
  const [a, b] = [traderAt(mine), traderAt(partner)];
  if (!a || !b || !(b.hasPlayerOwner || b.isParty === true)) refuse("noCharacter");
  if (!answersFor(user, a)) refuse("notYours", { who: a.name });
  const begun = startTrade(openTrades(), { id: tradeId, mine: { uuid: a.uuid, name: a.name }, partner: { uuid: b.uuid, name: b.name }, at: Date.now() });
  if (!begun.ok || begun.noop || !itemId) return write(begun, {}, "start");
  const first = putOf(begun.trade, 0, a, { itemId, newId, quantity: unitsOf(a.items.get(itemId)) });
  if (!first.ok) return write(first, { name: nameOf(a, itemId), who: a.name });
  return write({ ok: true, trade: first.trade }, {}, "start");
}

const nameOf = (actor, itemId) => { const item = actor?.items.get(itemId); return item ? cardName(item) : ""; };

/** One item onto a side, or its count changed, judged against the character that holds it. */
function putOf(trade, side, actor, { itemId, newId, quantity }) {
  const item = actor.items.get(itemId) ?? null;
  // Taking a thing out is always allowed, whatever it has become since.
  const code = Number(quantity) > 0 ? giveRefusal(actor, item) : null;
  return code ? { ok: false, code } : putItem(trade, side, { id: itemId, newId, quantity, held: item ? unitsOf(item) : 1 });
}

async function putHere({ uuid, itemId, newId, quantity }, user, trade) {
  const actor = traderAt(uuid);
  return write(putOf(trade, sideFor(trade, uuid, user), actor, { itemId, newId, quantity }), { name: nameOf(actor, itemId), who: actor.name });
}

async function coinHere({ uuid, copper }, user, trade) {
  const side = sideFor(trade, uuid, user);
  return write(putCoin(trade, side, copper, coinOf(traderAt(uuid))));
}

async function unacceptHere({ uuid }, user, trade) {
  return write(unacceptTrade(trade, sideFor(trade, uuid, user)));
}

/** Either side may end it, and a GM any trade at all. */
async function cancelHere(what, user, trade) {
  if (!user.isGM && !trade.sides.some(s => answersFor(user, traderAt(s.uuid)))) refuse("notYours");
  await setTrades(withTrade(openTrades(), trade.id, null), { tag: "cancel", tradeId: trade.id });
  return { ok: true };
}

async function acceptHere({ uuid, rev, seen }, user, trade) {
  const verdict = acceptTrade(trade, sideFor(trade, uuid, user), { rev, seen, now: tradeSeen(trade) });
  if (!verdict.ok || !bothAccepted(verdict.trade)) return write(verdict, {}, "accept");
  return settleHere(verdict.trade);
}

/* -------------------------------------------- */
/*  The settle                                   */
/* -------------------------------------------- */

/**
 * Both have accepted: judge the whole swap as it stands, then make it. A refusal before anything is written
 * clears both accepts and says why, and the trade stays open.
 */
async function settleHere(accepted) {
  const actors = accepted.sides.map(s => traderAt(s.uuid));
  const fail = async (code, params) => {
    await setTrades(withTrade(openTrades(), accepted.id, { ...accepted, stage: "open", rev: accepted.rev + 1, seen: null, sides: accepted.sides.map(s => ({ ...s, accepted: false })) }),
      { tag: "act", tradeId: accepted.id });
    refuse(code, params);
  };
  const judged = judgeTrade(accepted, actors.map(actor => actor && { items: actor.items, coin: coinOf(actor), refuse: item => giveRefusal(actor, item) }));
  if (!judged.ok) return fail(judged.code, { ...judged.params, name: nameOf(actors.find(a => a?.items.has(judged.params?.id)), judged.params?.id) });
  const trade = judged.trade;

  // What each is given, made ready before anything moves, and a place found for it in the bags as they will be.
  const arriving = [[], []];
  for (const to of [0, 1]) {
    const from = actors[1 - to];
    const copies = trade.sides[1 - to].items.map(row => copyOf(from.items.get(row.id), row));
    const rows = afterGiving(actors[to].items.map(rowOf), trade.sides[to]);
    const verdicts = admit(rows, actors[to].system?.bagSlots?.base ?? 0, copies);
    if (verdicts.length !== copies.length || verdicts.some(v => !v.ok)) return fail("noRoom", { who: trade.sides[to].name });
    arriving[to] = copies.map(({ system: { augment, ...system }, ...copy }, n) => ({ ...copy, system: { ...system, ...(verdicts[n].judged ?? {}) } }));
  }
  const named = trade.sides.map((side, i) => side.items.map(row => ({ name: cardName(actors[i].items.get(row.id)), quantity: row.quantity })));
  await setTrades(withTrade(openTrades(), trade.id, trade), { tag: "act", tradeId: trade.id });

  try {
    for (const to of [0, 1]) {
      if (!arriving[to].length) continue;
      const made = await actors[to].createEmbeddedDocuments("Item", arriving[to],
        { keepId: true, azerothBags: "bypass", azerothMoved: true, azerothIdentify: "asIs" });
      if (made.length !== arriving[to].length) throw new Error("an item was refused on its new owner");
    }
  } catch (err) {
    // The GM's other tab is making this trade: nothing here is this tab's to undo.
    if (/already exists/i.test(err.message)) return { ok: true, noop: true };
    console.warn("azeroth-rpg | trade: the items did not all arrive, so they are put back", err);
    await takeBack(trade, actors);
    return fail("failed");
  }
  // The purses as they are now: a player may have spent coin while the items were being made.
  if (trade.sides.some((s, i) => s.coin > coinOf(actors[i]))) {
    const i = trade.sides.findIndex((s, n) => s.coin > coinOf(actors[n]));
    await takeBack(trade, actors);
    return fail("short", { who: trade.sides[i].name });
  }
  await finishHere(trade, actors, named);
  return { ok: true, done: true };
}

/** The copy a receiver is given: the thing as it is, this many of it, under the id the presser made. */
function copyOf(item, row) {
  const data = carriedCopy(item);
  data._id = row.newId;
  if (data.system.quantity !== undefined && data.system.quantity !== null) data.system.quantity = row.quantity;
  if ("well" in data.system) data.system.well = null;
  return item.system?.augment ? { ...data, system: { ...data.system, augment: item.system.augment } } : data;
}

/** Delete what has arrived: the trade did not happen. */
async function takeBack(trade, actors) {
  for (const to of [0, 1]) {
    const ids = trade.sides[1 - to].items.map(r => r.newId).filter(id => actors[to]?.items.has(id));
    if (ids.length) await actors[to].deleteEmbeddedDocuments("Item", ids, { azerothBags: "bypass" });
  }
}

/** Every item has arrived: the coin, then the originals, then the trade itself, then the card. */
async function finishHere(trade, actors, named) {
  if (trade.sides.some(s => s.coin)) {
    for (const [i, actor] of actors.entries()) {
      if (!actor || paidFor(actor, trade.id)) continue;
      await actor.update({ "system.coin": purseAfter(trade, i, coinOf(actor)), [`flags.${SCOPE}.${TRADE_PAID_FLAG}`]: trade.id });
    }
  }
  for (const [i, actor] of actors.entries()) {
    const rows = trade.sides[i].items.filter(r => actor?.items.has(r.id));
    const gone = rows.filter(r => r.left === null).map(r => r.id);
    // Never up: a stack used from while this stood half done stays used.
    const kept = rows.filter(r => r.left !== null && unitsOf(actor.items.get(r.id)) > r.left).map(r => ({ _id: r.id, "system.quantity": r.left }));
    if (kept.length) await actor.updateEmbeddedDocuments("Item", kept, { azerothBags: "bypass" });
    if (gone.length) await actor.deleteEmbeddedDocuments("Item", gone, { azerothBags: "bypass" });
  }
  await setTrades(withTrade(openTrades(), trade.id, null), { tag: "done", tradeId: trade.id });
  await postCard(trade, named).catch(err => console.warn("azeroth-rpg | trade: a trade was made and its card was not written", err));
}

/** At `ready`, on the client that runs the trades: end what a closed browser left half made. */
export async function resumeTrades() {
  if (!lootGM()?.isSelf || !openTrades().some(t => t.stage === "settling")) return;
  await serialised(async () => {
    for (const trade of openTrades().filter(t => t.stage === "settling")) {
      const actors = trade.sides.map(s => traderAt(s.uuid));
      const arrived = new Set(trade.sides.flatMap((s, i) => s.items.map(r => r.newId).filter(id => actors[1 - i]?.items.has(id))));
      const named = trade.sides.map((s, i) => s.items.map(r => {
        const item = actors[1 - i]?.items.get(r.newId) ?? actors[i]?.items.get(r.id);
        return { name: item ? cardName(item) : "", quantity: r.quantity };
      }).filter(r => r.name));
      if (resumeTrade(trade, { arrived, paid: actors.map(a => paidFor(a, trade.id)) }) === "finish") {
        await finishHere(trade, actors, named);
        continue;
      }
      await takeBack(trade, actors);
      await setTrades(withTrade(openTrades(), trade.id, null), { tag: "cancel", tradeId: trade.id });
      ui.notifications?.warn(game.i18n.format("AZEROTH.Trade.PutBack", { a: trade.sides[0].name, b: trade.sides[1].name }));
    }
  });
}

/* -------------------------------------------- */
/*  The card                                     */
/* -------------------------------------------- */

/** What changed hands, said to the table. Its id is the trade's, so a second tab's card is this one. */
async function postCard(trade, named) {
  const given = named.map((rows, i) => [
    ...rows.map(r => (r.quantity > 1 ? game.i18n.format("AZEROTH.Trade.Card.Count", r) : r.name)),
    ...(trade.sides[i].coin ? [coins(trade.sides[i].coin)] : [])
  ].join(", "));
  return ChatMessage.create({
    _id: trade.id,
    speaker: { alias: trade.sides[0].name },
    flags: { [SCOPE]: { kind: "trade", tradeId: trade.id } },
    content: await renderTemplate(TRADE_CARD_TEMPLATE, {
      kind: "trade",
      title: game.i18n.localize("AZEROTH.Trade.Title"),
      subtitle: game.i18n.format("AZEROTH.Trade.Between", { a: trade.sides[0].name, b: trade.sides[1].name }),
      lines: given.map((what, i) => ({ what, i })).filter(g => g.what)
        .map(g => game.i18n.format("AZEROTH.Trade.Card.Gave", { a: trade.sides[g.i].name, b: trade.sides[1 - g.i].name, what: g.what }))
    })
  }, { keepId: true });
}

/** The trade a character stands in, for the menu and the window. */
export const standingTrade = actor => tradeOf(openTrades(), actor?.uuid ?? "");
