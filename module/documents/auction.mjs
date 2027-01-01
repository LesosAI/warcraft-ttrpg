/**
 * THE AUCTION HOUSE, ON THE WORLD'S SIDE. `rules/auction.mjs` is the law and writes nothing; this is the
 * door every write goes through.
 *
 * - **The house is one world setting and its lots are world Items** (`flags.azeroth-rpg.auction`), so a
 *   player reads a lot on its own sheet. A player can write neither, so every act is a query to the GM
 *   whose client runs the house (`lootGM`), and a second GM's acts go the same way.
 * - **A query runs in every tab that GM has open** (14.367), so a claim written to the setting is a note
 *   and not a lock. **The lock is the embedded create**: the bought thing's id is made by the presser, and
 *   the server refuses an id the buyer already holds.
 * - **The coin and the sale's stamp are one actor update**, so nobody is charged twice for one sale.
 *
 * Every write joins the loot offer's own chain (`serialised`): its settle reads and writes a purse too.
 */

import {
  AUCTION_FLAG, PAID_FLAG, PLACES, ask, auctionRefusal, beginSale, clearSale, dropRequest, finishSale, isLotOf, lotIn,
  priceOr, removeLot, reprice, restock, resumeStep, selling
} from "../rules/auction.mjs";
import { UNIDENTIFIED_FLAG, knownBatch } from "../rules/identify.mjs";
import { AZEROTH } from "../config.mjs";
import { auctionHouse, setAuctionHouse } from "../settings.mjs";
import { coins } from "../helpers/coins.mjs";
import { cardName } from "../helpers/identify-words.mjs";
import { carriedCopy, characterFor, hasRoomFor, lootGM, serialised } from "./loot-offer.mjs";

const { renderTemplate } = foundry.applications.handlebars;

export const AUCTION_QUERY = "azeroth-rpg.auction";
export const AUCTION_CARD_TEMPLATE = "systems/azeroth-rpg/templates/chat/auction-card.hbs";

/** What the GM's client refuses, by the law's code. */
export const REFUSALS = Object.freeze({
  closed: "AZEROTH.Auction.Refuse.Closed",
  notGM: "AZEROTH.Auction.Refuse.NotGM",
  noLot: "AZEROTH.Auction.Refuse.NoLot",
  sold: "AZEROTH.Auction.Refuse.Sold",
  selling: "AZEROTH.Auction.Refuse.Selling",
  gone: "AZEROTH.Auction.Refuse.Gone",
  noCharacter: "AZEROTH.Auction.Refuse.NoCharacter",
  noBuyer: "AZEROTH.Auction.Refuse.NoBuyer",
  priceMoved: "AZEROTH.Auction.Refuse.PriceMoved",
  tooDear: "AZEROTH.Auction.Refuse.TooDear",
  noRoom: "AZEROTH.Auction.Refuse.NoRoom",
  noPrice: "AZEROTH.Auction.Refuse.NoPrice",
  noStock: "AZEROTH.Auction.Refuse.NoStock",
  notGiven: "AZEROTH.Auction.Refuse.NotGiven",
  halfway: "AZEROTH.Auction.Refuse.Halfway"
});

/** Why a thing may not be a lot, by `auctionRefusal`'s code. */
export const NOT_SOLD = Object.freeze({
  notAThing: "AZEROTH.Auction.NotSold.NotAThing",
  service: "AZEROTH.Auction.NotSold.Service",
  brew: "AZEROTH.Auction.NotSold.Brew",
  learned: "AZEROTH.Auction.NotSold.Learned",
  legendary: "AZEROTH.Auction.NotSold.Legendary",
  provision: "AZEROTH.Auction.NotSold.Provision",
  greater: "AZEROTH.Auction.NotSold.Greater",
  epic: "AZEROTH.Auction.NotSold.Epic"
});

const words = (code, params = {}) => game.i18n.format(REFUSALS[code] ?? REFUSALS.closed, { name: "", who: "", ...params });

/** Refuse by throwing: a query carries an error's message back to the presser and nothing else. */
function refuse(code, params) {
  throw new Error(words(code, params));
}

/** Whether this user may run the house: core lets nobody else write a world setting. */
export function mayRun(user = game.user) {
  return Boolean(user?.isGM && user.hasPermission("SETTINGS_MODIFY"));
}

/** A purse off the STORED data: a derived or an effect's number is not coin. */
const coinOf = actor => Math.max(0, Math.trunc(Number(actor?._source?.system?.coin) || 0));
const paidFor = (actor, saleId) => actor?._source?.flags?.["azeroth-rpg"]?.[PAID_FLAG] === saleId;

/** The world character an address names: never a token's own copy, whose purse is not the character's. */
async function buyerAt(uuid) {
  const actor = uuid ? await fromUuid(uuid) : null;
  return actor?.documentName === "Actor" && actor.type === "character" && !actor.isToken ? game.actors.get(actor.id) ?? null : null;
}

/** What a request or a sale would meet now, for the GM's row and for the judgement alike. */
export function standingOf(actor, lot) {
  const doc = lot ? game.items.get(lot.id) ?? null : null;
  return { there: Boolean(doc), coin: coinOf(actor), room: Boolean(actor && doc && hasRoomFor(actor, [doc])) };
}

/* -------------------------------------------- */
/*  Acting                                       */
/* -------------------------------------------- */

const GM_ACTS = new Map(Object.entries({
  open: openHere, close: closeHere, decline: declineHere, reprice: repriceHere, remove: removeHere, sell: sellHere, resolve: resolveHere
}));
const PLAYER_ACTS = new Map(Object.entries({ ask: askHere, withdraw: withdrawHere }));

/** The GM-side handler (`module/queries.mjs`): core checks nothing but the right to ask, so this does. */
export async function auctionQueryHandler(payload = {}, { user = null } = {}) {
  return serialised(() => actHere(payload ?? {}, user));
}

async function actHere({ action, auctionId, ...what }, user) {
  const known = user ? game.users.get(user.id) : null;
  if (GM_ACTS.has(action) && !mayRun(known)) refuse("notGM");
  const act = GM_ACTS.get(action) ?? PLAYER_ACTS.get(action);
  if (!act || !known) refuse("closed");
  const house = auctionHouse();
  // A press on a house that has closed since the window was drawn is not one on the next.
  if (action !== "open" && (!house || house.id !== auctionId)) refuse("closed");
  return act(what, known, house);
}

/**
 * Do one thing: here where this client runs the house, on that GM's client otherwise. A refusal is shown
 * and handed back, never thrown.
 *
 * @returns {Promise<{ok: boolean, noop?: boolean, reason?: string}>}
 */
export async function act(action, what = {}) {
  const payload = { auctionId: auctionHouse()?.id ?? null, ...what, action };
  try {
    const gm = lootGM();
    if (!gm) throw new Error(game.i18n.localize("AZEROTH.Auction.NoGM"));
    if (gm.isSelf) return await CONFIG.queries[AUCTION_QUERY](payload, { user: game.user });
    return await gm.query(AUCTION_QUERY, payload, { timeout: 30000 });
  } catch (err) {
    ui.notifications?.warn(err.message);
    return { ok: false, reason: err.message };
  }
}

/** Write what the law answered, or refuse in its words. */
async function put(verdict, params, tag = "act") {
  if (!verdict.ok) refuse(verdict.code, params);
  if (!verdict.noop) await setAuctionHouse(verdict.auction, tag);
  return { ok: true, ...(verdict.noop ? { noop: true } : {}) };
}

/* -------------------------------------------- */
/*  The players' two                             */
/* -------------------------------------------- */

async function askHere({ lotId, seen }, user, house) {
  const lot = lotIn(house, lotId);
  // The buyer is whoever this user plays, never an actor the request names.
  const { actor } = characterFor(user);
  const now = standingOf(actor, lot);
  if (lot && !lot.sold && !now.there) refuse("gone", { name: lot.name });
  return put(ask(house, { lotId, user, actor, seen, coin: now.coin, room: now.room, at: Date.now() }),
    { name: lot?.name ?? "", who: actor?.name ?? "" });
}

async function withdrawHere({ lotId }, user, house) {
  return put(dropRequest(house, { lotId, userId: user.id }));
}

/* -------------------------------------------- */
/*  The GM's                                     */
/* -------------------------------------------- */

async function declineHere({ lotId, userId }, user, house) {
  return put(dropRequest(house, { lotId, userId }));
}

async function repriceHere({ lotId, price }, user, house) {
  return put(reprice(house, { lotId, price }), { name: lotIn(house, lotId)?.name ?? "" });
}

async function removeHere({ lotId }, user, house) {
  const done = await put(removeLot(house, { lotId }), { name: lotIn(house, lotId)?.name ?? "" });
  await deleteLots(house.id, [lotId]);
  return done;
}

async function closeHere(what, user, house) {
  if (selling(house)) refuse("selling");
  await setAuctionHouse(null, "close");
  await deleteLots(house.id, house.lots.map(l => l.id));
  return { ok: true };
}

async function openHere({ auction }, user, house) {
  const verdict = restock(house, { ...auction, at: Date.now(), by: user.id });
  const done = await put(verdict, {}, "open");
  if (done.noop) return done;
  await deleteLots(verdict.auction.id, verdict.gone);
  await postCard({ house: verdict.auction, stock: Boolean(house) });
  return done;
}

/** Take these lots' world Items away: only the house's own, never a copy a GM made of one. */
async function deleteLots(auctionId, ids) {
  const mine = ids.filter(id => game.items.has(id) && isLotOf(game.items.get(id), auctionId));
  if (mine.length) await Item.deleteDocuments(mine);
}

/* -------------------------------------------- */
/*  The sale                                     */
/* -------------------------------------------- */

/**
 * One sale, whole: judge, claim, give, take the coin, finish. Each step's failure undoes the ones before
 * it, except where it cannot know what happened: then the claim stands and the window asks the GM.
 */
async function sellHere({ lotId, saleId, itemId, price, actorUuid }, user, house) {
  const actor = await buyerAt(actorUuid);
  const lot = lotIn(house, lotId);
  const said = { name: lot?.name ?? "", who: actor?.name ?? "" };
  const claimed = beginSale(house, { lotId, saleId, itemId, price, actor: actor && { uuid: actor.uuid, name: actor.name }, ...standingOf(actor, lot) });
  if (!claimed.ok) refuse(claimed.code, said);
  if (claimed.noop) return { ok: true, noop: true };
  const { sale } = lotIn(claimed.auction, lotId);
  await setAuctionHouse(claimed.auction, "act");

  let made;
  try {
    // No bag bypass: `_preCreateOperation` judges the room again, and a refused thing is not in `made`.
    [made] = await actor.createEmbeddedDocuments("Item", [{ ...carriedCopy(game.items.get(lotId)), _id: sale.itemId }], { keepId: true, azerothMoved: true });
  } catch (err) {
    // The GM's other tab has this sale: nothing here is this tab's to undo.
    if (actor.items.has(sale.itemId) || /already exists/i.test(err.message)) return { ok: true, noop: true };
    await setAuctionHouse(clearSale(auctionHouse(), { lotId, saleId }).auction, "act");
    throw err;
  }
  if (!made) {
    await setAuctionHouse(clearSale(auctionHouse(), { lotId, saleId }).auction, "act");
    refuse("notGiven", said);
  }

  let paid = false;
  try {
    paid = await takeCoin(actor, sale);
  } catch (err) {
    console.warn("azeroth-rpg | auction: the coin was not confirmed", err);
    refuse("halfway", said);
  }
  if (!paid) {
    await made.delete();
    await setAuctionHouse(clearSale(auctionHouse(), { lotId, saleId }).auction, "act");
    refuse("tooDear", said);
  }
  await finishHere(lotId, sale, actor);
  return { ok: true };
}

/** The price off the purse and the sale's stamp on it, in one write. False where the purse is short now. */
async function takeCoin(actor, sale) {
  if (paidFor(actor, sale.saleId)) return true;
  const coin = coinOf(actor);
  if (coin < sale.price) return false;
  await actor.update({ "system.coin": coin - sale.price, [`flags.azeroth-rpg.${PAID_FLAG}`]: sale.saleId });
  if (!paidFor(actor, sale.saleId)) throw new Error("the actor's update was refused");
  return true;
}

/** Given and paid for: mark the lot, take its Item away, say so. A fault here never undoes the sale. */
async function finishHere(lotId, sale, actor) {
  const house = auctionHouse();
  const name = lotIn(house, lotId)?.name ?? "";
  try {
    const done = finishSale(house, { lotId, saleId: sale.saleId, at: Date.now(), sale });
    if (done.auction && !done.noop) await setAuctionHouse(done.auction, "sold");
    if (house) await deleteLots(house.id, [lotId]);
    await postCard({ house, sale, actor, name });
  } catch (err) {
    console.warn("azeroth-rpg | auction: a sale was made and its card or its lot was not written", err);
  }
}

/**
 * What the GM says a stalled sale comes to: `finish` takes the coin and ends it, `back` takes the thing
 * off the sheet and puts the lot up again. A sale already paid for only ever finishes.
 */
async function resolveHere({ lotId, saleId, how }, user, house) {
  const lot = lotIn(house, lotId);
  const sale = lot?.sale;
  if (sale?.saleId !== saleId) return { ok: true, noop: true };
  const actor = await buyerAt(sale.actorUuid);
  const held = actor?.items.get(sale.itemId) ?? null;
  if (how === "finish" && (held || paidFor(actor, saleId))) {
    if (!await takeCoin(actor, sale)) refuse("tooDear", { name: lot.name, who: actor.name });
    await finishHere(lotId, sale, actor);
    return { ok: true };
  }
  if (paidFor(actor, saleId)) refuse("sold", { name: lot.name });
  await held?.delete();
  return put(clearSale(house, { lotId, saleId }));
}

/** At `ready`, on the client that runs the house: end what a closed browser left half made. */
export async function resumeSales() {
  if (!lootGM()?.isSelf || !selling(auctionHouse())) return;
  await serialised(async () => {
    for (const { id, name, sale } of auctionHouse()?.lots ?? []) {
      if (!sale) continue;
      const actor = await buyerAt(sale.actorUuid);
      const step = resumeStep({ hasItem: Boolean(actor?.items.has(sale.itemId)), paid: paidFor(actor, sale.saleId) });
      if (step === "finish") await finishHere(id, sale, actor);
      else if (step === "clear") await setAuctionHouse(clearSale(auctionHouse(), { lotId: id, saleId: sale.saleId }).auction, "act");
      else ui.notifications?.warn(words("halfway", { name, who: sale.actorName }), { permanent: true });
    }
  });
}

/* -------------------------------------------- */
/*  Opening                                      */
/* -------------------------------------------- */

/** The lots' folder in the Items directory, known by its mark, whatever a GM has called it since. */
async function lotFolder() {
  return game.folders.find(f => f.type === "Item" && f.getFlag("azeroth-rpg", AUCTION_FLAG))
    ?? await Folder.create({ name: game.i18n.localize("AZEROTH.Auction.Title"), type: "Item", flags: { "azeroth-rpg": { [AUCTION_FLAG]: true } } });
}

/**
 * Open the house, or put new stock in the one that stands. The lots' Items are made first, readable by
 * everybody, and taken away again where the house refuses them.
 *
 * @param {object} o
 * @param {Array<{data: object, name: string, category: string, rarity: string, quantity: number|null, price: number}>} o.lots
 *   the item data of each lot and what its row says
 * @returns {Promise<{ok: boolean, reason?: string}>}
 */
export async function openHouse({ lots = [], place = "alliance", tier = 1, size = 24, kinds = [], epic = false } = {}) {
  const no = (code, params) => {
    const reason = Object.hasOwn(NOT_SOLD, code) ? game.i18n.format(NOT_SOLD[code], params) : words(code, params);
    ui.notifications?.warn(reason);
    return { ok: false, reason };
  };
  if (!mayRun()) return no("notGM");
  const house = auctionHouse();
  if (selling(house)) return no("selling");
  if (!lots.length) return no("noStock");
  for (const lot of lots) {
    if (!priceOr(lot.price)) return no("noPrice", { name: lot.name });
    const bad = auctionRefusal(lot.data, { epic });
    if (bad) return no(bad, { name: lot.name });
  }

  const id = house?.id ?? foundry.utils.randomID();
  const folder = await lotFolder();
  const rows = lots.map(lot => ({ ...lot, id: foundry.utils.randomID() }));
  const made = await Item.createDocuments(rows.map(row => lotData(row, { auctionId: id, folder: folder?.id ?? null })), { keepId: true });
  const undo = () => Item.deleteDocuments(rows.map(r => r.id).filter(i => game.items.has(i)));
  if (made.length !== rows.length) {
    await undo();
    return no("notGiven", { name: rows.find(r => !game.items.has(r.id))?.name ?? "", who: folder?.name ?? "" });
  }
  const auction = {
    id, place, tier, size, kinds, epic,
    lots: rows.map(({ id: lotId, name, category, rarity, quantity, price, data }) => ({
      id: lotId, uuid: `Item.${lotId}`, name, img: data.img ?? null, rarity, category, quantity, price
    }))
  };
  const done = await act("open", { auction });
  // An answer that never came is not a refusal: the house itself says whether the stock is in it.
  if (!done.ok && !lotIn(auctionHouse(), rows[0].id)) await undo();
  return done;
}

/** One lot's world Item: marked, readable by everybody, and known for what it is. */
function lotData({ id, data }, { auctionId, folder }) {
  const copy = foundry.utils.deepClone(data);
  copy._id = id;
  copy.folder = folder;
  copy.ownership = { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER };
  foundry.utils.setProperty(copy, `flags.azeroth-rpg.${AUCTION_FLAG}`, { auctionId, lotId: id });
  // 08 §4 hides what is FOUND. A thing with an asking price is sold by its name, and stays known.
  if (knownBatch([copy]).length) foundry.utils.setProperty(copy, `flags.azeroth-rpg.${UNIDENTIFIED_FLAG}`, false);
  return copy;
}

/* -------------------------------------------- */
/*  The card                                     */
/* -------------------------------------------- */

/** The house is open, or something was sold in it: said to the table by the GM, as nobody's speech. */
async function postCard({ house, stock = false, sale = null, actor = null, name = "" }) {
  const place = game.i18n.localize(AZEROTH.auctionPlaces[house?.place] ?? AZEROTH.auctionPlaces.alliance);
  const bought = actor?.items.get(sale?.itemId) ?? null;
  const title = !sale ? (stock ? "AZEROTH.Auction.Card.Stock" : "AZEROTH.Auction.Card.Open") : "AZEROTH.Auction.Card.Sold";
  const n = (house?.lots ?? []).filter(l => !l.sold).length;
  return ChatMessage.create({
    speaker: { alias: game.user.name },
    flags: { "azeroth-rpg": { kind: sale ? "auctionSold" : "auctionOpen" } },
    content: await renderTemplate(AUCTION_CARD_TEMPLATE, {
      kind: sale ? "auctionSold" : "auctionOpen",
      title: game.i18n.localize(title),
      subtitle: place,
      text: sale ? null : game.i18n.format(PLACES[house.place]?.house ? "AZEROTH.Auction.Card.OpenText" : "AZEROTH.Auction.Card.SellerText", { n }),
      // The names are escaped here: the line carries a link core writes, so the template prints it raw.
      line: sale ? game.i18n.format("AZEROTH.Auction.Card.SoldText", {
        who: foundry.utils.escapeHTML(sale.actorName),
        name: bought ? `@UUID[${bought.uuid}]{${cardName(bought)}}` : foundry.utils.escapeHTML(name),
        coins: coins(sale.price)
      }) : null,
      open: !sale
    })
  });
}
