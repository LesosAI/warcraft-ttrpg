/**
 * THE AUCTION HOUSE'S LAW. Pure, no Foundry imports (CLAUDE.md §3).
 *
 * A stock of lots is rolled as a find is, off the loot generator's own pools (`rules/loot.mjs`), and
 * priced: the item's own cost, times what 08 §2 says the place charges, times a spread. The players ask
 * for a lot, the GM confirms, and the sale takes the coin and gives the thing
 * (`documents/auction.mjs`). What this module holds is every judgement in that and no write.
 *
 * What is never sold, by a roll or by hand (08 §3, §4, §5, §20): a Legendary, a service, a Greater
 * enchantment, a Rare or Epic food or drink, a Witch Hunter's brew, an unarmed strike, one of 08 §18's Learned
 * designs (its recipe is sold, at the party's tier or below); an Epic only where the GM allowed one. **The sizes, the spread and the weights by tier are the TOOL'S**, as the
 * loot generator's are (D-552).
 */

import { AZEROTH } from "../config.mjs";
import { priceFor } from "./affixes.mjs";
import { isLearnedDesign } from "./learned-recipes.mjs";
import { gadgetBlueprintOf, namedPool, pick, recipeTierOf, recipesAt, rollRow, sectionNumber, weighted } from "./loot.mjs";
import { underOffer } from "./loot-offer.mjs";
import { PROVISION_KINDS } from "./provisions.mjs";
import { isServiceEntry } from "./services.mjs";
import { isBrew } from "./slots.mjs";
import { isUnarmed } from "./unarmed.mjs";

/** Where a lot carries its mark: `{auctionId, lotId}`, with `lotId` the world Item's own id. */
export const AUCTION_FLAG = "auction";
/** Where a buyer carries the last sale they paid for, written with the coin in one update. */
export const PAID_FLAG = "auctionPaid";

export const SIZES = Object.freeze(Object.keys(AZEROTH.auctionSizes).map(Number));
export const CATEGORIES = Object.freeze(Object.keys(AZEROTH.auctionCategories));

/** The spread on a lot's price: an asking price is somebody's guess. */
export const SPREAD = Object.freeze([0.8, 1.2]);

/** What 08 §2's *arms* are: read as weapons, their shot, armor and shields. */
export const ARMS = Object.freeze(["weapons", "ammunition", "armor", "shields"]);

/** 08 §2's five rows: what each charges, what it charges on arms, and whether it keeps an auction house. */
export const PLACES = Object.freeze({
  alliance: Object.freeze({ rate: 1, arms: 1, house: true }),
  horde: Object.freeze({ rate: 1, arms: 1, house: true }),
  goblin: Object.freeze({ rate: 1.5, arms: 1.5, house: true }),
  frontier: Object.freeze({ rate: 1, arms: 1.5, house: false }),
  plaguelands: Object.freeze({ rate: 3, arms: 3, house: false })
});

/** How often a lot is each rarity, by tier. `epic` counts only where the GM allows one. */
export const WEIGHTS = Object.freeze({
  1: Object.freeze({ common: 70, uncommon: 25, rare: 5, epic: 4 }),
  2: Object.freeze({ common: 55, uncommon: 30, rare: 15, epic: 6 }),
  3: Object.freeze({ common: 45, uncommon: 30, rare: 25, epic: 8 }),
  4: Object.freeze({ common: 35, uncommon: 30, rare: 35, epic: 10 })
});

/** How often a lot comes off each shelf: arms and what is worn or drunk first, as an auction house reads. */
export const SHELF_WEIGHTS = Object.freeze({
  weapons: 16, ammunition: 5, armor: 12, shields: 4, worn: 14, augments: 3, consumables: 14,
  provisions: 7, tools: 8, containers: 3, writings: 2, recipes: 6, materials: 9, mounts: 3
});

/** How many draws a lot gets before the roll gives it up. */
const TRIES = 30;

/* -------------------------------------------- */
/*  What a thing is                              */
/* -------------------------------------------- */

const systemOf = item => item?.system ?? {};
const sectionOf = item => String(systemOf(item).source?.section ?? "");
const flagsOf = item => item?.flags?.["azeroth-rpg"] ?? {};

/** The shelf a thing is listed on, or null for what is not a thing. */
export function categoryOf(item) {
  const sys = systemOf(item);
  if (item?.type === "weapon") return (sys.fits ?? []).length ? "ammunition" : "weapons";
  if (item?.type === "armor") return sys.shield ? "shields" : "armor";
  if (item?.type !== "gear") return null;
  const section = sectionOf(item);
  const n = sectionNumber(section);
  if (PROVISION_KINDS.includes(sys.provision) || /·\s*Food and drink\s*$/.test(section)) return "provisions";
  if (n === 9) return "augments";
  if (n === 12 || (n === 13 && !/·\s*Devices\s*$/.test(section))) return "consumables";
  if (n === 14) return "writings";
  if (recipeTierOf(item)) return "recipes";
  if (n === 15) return "mounts";
  if (n === 17) return "materials";
  if (sys.slot || n === 10 || /·\s*Special designs\s*$/.test(section)) return "worn";
  if (/·\s*Storage and carry\s*$/.test(section)) return "containers";
  return "tools";
}

/** What a lot's price is multiplied by at a place. */
export function placeRate(place, category) {
  const row = PLACES[place] ?? PLACES.alliance;
  return ARMS.includes(category) ? row.arms : row.rate;
}

const GREATER = /\(Greater\)/;
const traitName = trait => String(typeof trait === "string" ? trait : trait?.name ?? "");

/**
 * Why a thing may not be a lot, or null. Asked of a rolled entry, of a thing the GM adds from the
 * browser and of the item data about to be made.
 *
 * @param {object} item  an index entry, a document or item data
 * @param {{epic?: boolean}} [options]
 * @returns {string|null} a key of `REFUSALS`
 */
export function auctionRefusal(item, { epic = false } = {}) {
  if (!item || categoryOf(item) === null || flagsOf(item).affix || gadgetBlueprintOf(item)) return "notAThing";
  if (isServiceEntry(item)) return "service";
  if (isUnarmed(item)) return "notAThing";
  if (isBrew(item)) return "brew";
  if (isLearnedDesign(item)) return "learned";
  const sys = systemOf(item);
  const rarity = sys.rarity ?? "common";
  if (rarity === "legendary") return "legendary";
  if ((rarity === "rare" || rarity === "epic") && categoryOf(item) === "provisions") return "provision";
  if ((sys.traits ?? []).some(t => GREATER.test(traitName(t)))) return "greater";
  // A page that teaches an Epic is not the Epic: 08 §18 sells every recipe at the party's tier.
  if (rarity === "epic" && !epic && !recipeTierOf(item)) return "epic";
  return null;
}

/* -------------------------------------------- */
/*  The mark, and what is spoken for             */
/* -------------------------------------------- */

/** Whether a thing is, or was copied from, a lot. Reads a document and `toObject()` data alike. */
export function isAuctionLot(data) {
  return Boolean(flagsOf(data)[AUCTION_FLAG]?.lotId);
}

/** Whether a world Item is this auction's own lot: a GM's duplicate carries the mark and not the id. */
export function isLotOf(item, auctionId) {
  const mark = flagsOf(item)[AUCTION_FLAG];
  return Boolean(mark && auctionId && mark.auctionId === auctionId && mark.lotId === (item.id ?? item._id));
}

/**
 * Whether a thing is already somebody's business: under a loot offer (D-721) or up for auction. A player
 * can read both, so a player could drag either onto a sheet. **The one question every door asks before
 * it puts a foreign thing on a character.**
 */
export function spokenFor(data) {
  return underOffer(data) || isAuctionLot(data);
}

/* -------------------------------------------- */
/*  Prices                                       */
/* -------------------------------------------- */

/** A price in copper off a stored cost: a whole number of 1 or more, or null. Zero is no price. */
export function priceOr(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Commons by lower-case name, for `suggestedCost`. */
export function commonsOf(pools) {
  const out = new Map();
  for (const kind of ["combat", "noncombat"]) {
    for (const base of pools.bases?.[kind] ?? []) if (priceOr(base.system.cost)) out.set(base.name.toLowerCase(), base);
  }
  return out;
}

/** The Common thing an Epic says it was made from: the Classic conversion's record, or the book's own line. */
function recordedBase(item, commons) {
  const flags = flagsOf(item);
  const said = (flags.classic?.how ?? []).find(h => h?.kind === "base")?.to ?? flags.base ?? null;
  if (!said) return null;
  const name = String(said).toLowerCase();
  return commons.get(name) ?? commons.get(name.split(",")[0].trim()) ?? null;
}

/**
 * What a thing costs before the place and the spread: its own price, else, for an Epic, 08 §4's
 * multiplier over the Common it is recorded as made from. **Null where neither is known, never 0.**
 */
export function suggestedCost(item, commons) {
  const own = priceOr(systemOf(item).cost);
  if (own) return own;
  if (systemOf(item).rarity !== "epic") return null;
  const base = recordedBase(item, commons);
  return base ? priceOr(priceFor({ base, rarity: "epic" })) : null;
}

/**
 * A lot's asking price.
 *
 * @param {object} o
 * @param {number|null} o.cost      the price of `per` of them
 * @param {number|null} [o.quantity] how many are in the lot
 * @param {number|null} [o.per]      how many `cost` buys (a bundle of shot is priced by the bundle)
 * @param {string} o.place
 * @param {string} o.category
 * @param {number} [o.spread]
 * @returns {number|null} copper, at least 1, or null where there is no cost
 */
export function lotPrice({ cost, quantity = null, per = null, place, category, spread = 1 }) {
  const each = priceOr(cost);
  if (!each) return null;
  const share = (Number(quantity) || Number(per) || 1) / (Number(per) || 1);
  return Math.max(1, Math.round(each * share * placeRate(place, category) * spread));
}

/* -------------------------------------------- */
/*  Rolling                                      */
/* -------------------------------------------- */

/** The rarity weights of a stock, with Epic at nothing unless the GM allowed it. */
export function weightsFor(tier, { epic = false } = {}) {
  const row = WEIGHTS[tier] ?? WEIGHTS[1];
  return { ...row, epic: epic ? row.epic : 0 };
}

/**
 * The loot pools cut into shelves, with everything no auction sells or prices left out.
 *
 * @param {object} pools  `loot.mjs#poolsFrom`, handed `zones` so the Classic finds are on it
 * @param {{kinds?: string[]|null, epic?: boolean, tier?: number}} [options]
 * @returns {Record<string, object>} pools by category, only the shelves with something on them
 */
export function shelvesOf(pools, { kinds = null, epic = false, tier = 4 } = {}) {
  const wanted = new Set(kinds?.length ? kinds : CATEGORIES);
  const commons = commonsOf(pools);
  const shelves = {};
  const shelf = category => (shelves[category] ??= {
    bases: { combat: [], noncombat: [] }, affixable: { combat: [], noncombat: [] },
    fixed: named(), found: named(), recipes: [], prefixes: pools.prefixes, suffixes: pools.suffixes
  });
  const put = (entry, into) => {
    const category = categoryOf(entry);
    if (!wanted.has(category) || auctionRefusal(entry, { epic })) return;
    const cost = suggestedCost(entry, commons);
    if (!cost) return;
    into(shelf(category)).push(cost === entry.system.cost ? entry : { ...entry, system: { ...entry.system, cost } });
  };
  // A recipe is sold at the party's tier or below it (08 §18), on its own shelf.
  for (const entry of recipesAt(pools, tier)) put(entry, s => s.recipes);
  for (const kind of ["combat", "noncombat"]) {
    for (const key of ["bases", "affixable"]) for (const entry of pools[key]?.[kind] ?? []) put(entry, s => s[key][kind]);
    for (const key of ["fixed", "found"]) {
      for (const rarity of ["uncommon", "rare", "epic"]) {
        for (const entry of pools[key]?.[rarity]?.[kind] ?? []) put(entry, s => s[key][rarity][kind]);
      }
    }
  }
  return shelves;
}

function named() {
  return Object.fromEntries(["uncommon", "rare", "epic"].map(r => [r, { combat: [], noncombat: [] }]));
}

/** What a row from `loot.mjs` becomes as a lot under review. `category` is what it is, not what was asked. */
export function lotOf(row, { place, random, spread = null }) {
  const item = { type: row.base.type, system: row.base.system, flags: row.base.flags ?? null };
  const category = categoryOf(item);
  const per = row.base.system.quantity ?? null;
  const s = spread ?? SPREAD[0] + random() * (SPREAD[1] - SPREAD[0]);
  return {
    row, category, locked: false, spread: s,
    name: row.name, img: row.base.img ?? null, rarity: row.rarity, cost: priceOr(row.price), per,
    quantity: row.quantity ?? per,
    price: lotPrice({ cost: row.price, quantity: row.quantity, per, place, category, spread: s })
  };
}

/** One lot off one shelf, or null where this draw came to nothing. */
function drawLot(shelves, { tier, rarity, weights, place, random, taken }) {
  const stocked = Object.fromEntries(Object.keys(shelves).map(k => [k, SHELF_WEIGHTS[k] ?? 1]));
  const shelf = weighted(stocked, random);
  const pools = shelves[shelf];
  if (shelf === "recipes") {
    const page = rollRow({ tier, pools, random, rarity: "common", kind: "noncombat", taken, table: { weights, recipes: 1, named: 0, combat: 0 } });
    const lot = page ? lotOf(page, { place, random }) : null;
    return lot?.price ? lot : null;
  }
  const want = rarity ?? weighted(weights, random);
  const kinds = ["combat", "noncombat"].filter(k => pools.bases[k].length || namedPool(pools, { rarity: want, kind: k, tier }).length);
  const kind = pick(kinds, random);
  if (!kind) return null;
  // An Epic has a name and no affix (08 §3), so it is one of the named ones or it is not drawn.
  const row = rollRow({ tier, pools, random, rarity: want, kind, taken, table: { weights, named: want === "epic" ? 1 : 0.5, combat: 0.5 } });
  if (!row || (row.rarity === "epic" && !row.fixedUuid) || row.greater?.length) return null;
  const lot = lotOf(row, { place, random });
  return lot.price ? lot : null;
}

/**
 * A stock of lots. Locked ones keep their place, and the draw is bounded: a shelf with less on it than
 * the stock asks for is drawn from again, and an empty one gives a short stock rather than a loop.
 *
 * @returns {object[]} `lotOf` shapes
 */
export function rollStock({ pools, place = "alliance", tier = 1, size = 24, kinds = null, epic = false, random, locked = [] } = {}) {
  const shelves = shelvesOf(pools, { kinds, epic, tier });
  const lots = [...locked];
  if (!Object.keys(shelves).length) return lots;
  const weights = weightsFor(tier, { epic });
  const taken = new Set(lots.map(l => l.row?.base?.uuid).filter(Boolean));
  for (let i = lots.length; i < size; i += 1) {
    let lot = null;
    for (let attempt = 0; attempt < TRIES && !lot; attempt += 1) {
      lot = drawLot(shelves, { tier, weights, place, random, taken: attempt < TRIES / 2 ? taken : new Set() });
    }
    if (!lot) continue;
    taken.add(lot.row.base.uuid);
    lots.push(lot);
  }
  return lots;
}

/** Shelf order, then the best rarity, then the name, then the id: how both windows list. */
export function lotOrder(a, b) {
  const rungs = Object.keys(AZEROTH.rarities);
  return CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category)
    || rungs.indexOf(b.rarity) - rungs.indexOf(a.rarity)
    || String(a.name).localeCompare(String(b.name))
    || String(a.id ?? "").localeCompare(String(b.id ?? ""));
}

/* -------------------------------------------- */
/*  The house's stored shape                     */
/* -------------------------------------------- */

const text = (v, fallback = null) => (typeof v === "string" && v ? v : fallback);
const count = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.trunc(Number(v)) : 0);

function cleanLot(raw) {
  const price = priceOr(raw?.price);
  if (!text(raw?.id) || !price) return null;
  const sale = raw.sale && text(raw.sale.saleId) && text(raw.sale.itemId) && text(raw.sale.actorUuid)
    ? { saleId: raw.sale.saleId, itemId: raw.sale.itemId, actorUuid: raw.sale.actorUuid, actorName: text(raw.sale.actorName, ""), price: priceOr(raw.sale.price) ?? price }
    : null;
  const sold = raw.sold && text(raw.sold.saleId)
    ? { saleId: raw.sold.saleId, actorUuid: text(raw.sold.actorUuid), actorName: text(raw.sold.actorName, ""), price: priceOr(raw.sold.price) ?? price, at: count(raw.sold.at) }
    : null;
  return {
    id: raw.id, uuid: text(raw.uuid, `Item.${raw.id}`), name: text(raw.name, ""), img: text(raw.img),
    rarity: Object.hasOwn(AZEROTH.rarities, raw.rarity) ? raw.rarity : "common",
    category: CATEGORIES.includes(raw.category) ? raw.category : "tools",
    quantity: count(raw.quantity) || null, price, sale: sold ? null : sale, sold
  };
}

/** The house as a world holds it, rebuilt whole, or null. **No item data and no purse**: every player can read it. */
export function cleanAuction(raw) {
  if (!raw || typeof raw !== "object" || !text(raw.id)) return null;
  const seen = new Set();
  const lots = (Array.isArray(raw.lots) ? raw.lots : []).map(cleanLot).filter(l => l && !seen.has(l.id) && seen.add(l.id));
  const asked = new Set();
  const requests = (Array.isArray(raw.requests) ? raw.requests : [])
    .filter(r => text(r?.userId) && text(r.actorUuid) && lots.some(l => l.id === r.lotId && !l.sold)
      && !asked.has(`${r.userId}|${r.lotId}`) && asked.add(`${r.userId}|${r.lotId}`))
    .map(r => ({
      userId: r.userId, userName: text(r.userName, ""), lotId: r.lotId, actorUuid: r.actorUuid,
      actorName: text(r.actorName, ""), price: priceOr(r.price) ?? 1, at: count(r.at)
    }));
  return {
    id: raw.id, at: count(raw.at), by: text(raw.by),
    place: Object.hasOwn(PLACES, raw.place) ? raw.place : "alliance",
    tier: Object.hasOwn(WEIGHTS, raw.tier) ? Number(raw.tier) : 1,
    size: SIZES.includes(Number(raw.size)) ? Number(raw.size) : SIZES[0],
    kinds: CATEGORIES.filter(k => (raw.kinds ?? []).includes(k)),
    epic: raw.epic === true, lots, requests
  };
}

export const lotIn = (auction, lotId) => auction?.lots?.find(l => l.id === lotId) ?? null;

const withLot = (auction, lotId, patch) => ({ ...auction, lots: auction.lots.map(l => (l.id === lotId ? { ...l, ...patch } : l)) });
const no = code => ({ ok: false, code });
const yes = auction => ({ ok: true, auction });
const same = auction => ({ ok: true, noop: true, auction });

/** A lot somebody may still act on, or why not. */
function standing(auction, lotId) {
  if (!auction) return "closed";
  const lot = lotIn(auction, lotId);
  if (!lot) return "noLot";
  if (lot.sold) return "sold";
  if (lot.sale) return "selling";
  return null;
}

/* -------------------------------------------- */
/*  What the players and the GM may do           */
/* -------------------------------------------- */

/**
 * A player asks for a lot. `seen` is the price on their screen: one that has moved refuses, so nobody
 * asks at a price they did not read. A second ask by the same player for the same lot changes nothing.
 */
export function ask(auction, { lotId, user, actor, seen, coin, room, at = 0 }) {
  const bad = standing(auction, lotId);
  if (bad) return no(bad);
  if (!actor) return no("noCharacter");
  const lot = lotIn(auction, lotId);
  if (auction.requests.some(r => r.userId === user.id && r.lotId === lotId)) return same(auction);
  if (priceOr(seen) !== lot.price) return no("priceMoved");
  if (coin < lot.price) return no("tooDear");
  if (!room) return no("noRoom");
  return yes({ ...auction, requests: [...auction.requests, {
    userId: user.id, userName: user.name, lotId, actorUuid: actor.uuid, actorName: actor.name, price: lot.price, at
  }] });
}

/** A request taken back by the player who made it, or turned down by the GM. */
export function dropRequest(auction, { lotId, userId }) {
  if (!auction) return no("closed");
  const requests = auction.requests.filter(r => !(r.userId === userId && r.lotId === lotId));
  return requests.length === auction.requests.length ? same(auction) : yes({ ...auction, requests });
}

/** The GM names another price. Those who asked keep the price they asked at, which the GM's row shows beside it. */
export function reprice(auction, { lotId, price }) {
  const bad = standing(auction, lotId);
  if (bad) return no(bad);
  const next = priceOr(price);
  if (!next) return no("noPrice");
  return next === lotIn(auction, lotId).price ? same(auction) : yes(withLot(auction, lotId, { price: next }));
}

/** The GM takes a lot out. A lot already gone is a repeat, not a fault. */
export function removeLot(auction, { lotId }) {
  const bad = standing(auction, lotId);
  if (bad === "noLot") return same(auction);
  if (bad) return no(bad);
  return yes({ ...auction, lots: auction.lots.filter(l => l.id !== lotId), requests: auction.requests.filter(r => r.lotId !== lotId) });
}

/** Whether any sale is half made, which holds every write that would delete a lot. */
export const selling = auction => auction?.lots?.some(l => l.sale) === true;

/**
 * Open the house, or put new stock in the one that stands. Sold lots stay on the list; every other lot
 * goes, and `gone` names them. The same stock arriving twice (a GM's second tab) changes nothing.
 */
export function restock(auction, next) {
  const fresh = cleanAuction(next);
  if (!fresh?.lots.length) return no("noStock");
  if (selling(auction)) return no("selling");
  if (auction && fresh.lots.every(l => lotIn(auction, l.id))) return { ...same(auction), gone: [] };
  if (auction && auction.id !== fresh.id) return no("closed");
  const sold = (auction?.lots ?? []).filter(l => l.sold);
  const gone = (auction?.lots ?? []).filter(l => !l.sold).map(l => l.id);
  return { ...yes({ ...fresh, lots: [...sold, ...fresh.lots], requests: [] }), gone };
}

/* -------------------------------------------- */
/*  The sale                                     */
/* -------------------------------------------- */

/**
 * Whether a sale may begin, judged off the world as it stands: `{ok, auction}` with the sale claimed on
 * the lot, or the reason with nothing changed. A repeat of the sale already standing on the lot is let
 * through, because the claim is only a note; what stops a second item is the embedded id it names.
 *
 * @param {object|null} auction
 * @param {object} o
 * @param {string} o.saleId
 * @param {string} o.itemId   the id the bought item will have on the buyer
 * @param {number} o.price    the price the GM saw
 * @param {{uuid: string, name: string}|null} o.actor
 * @param {boolean} o.there   whether the lot's world Item still stands
 * @param {number} o.coin     the buyer's purse in copper, off their stored data
 * @param {boolean} o.room    whether the thing fits in their bags
 */
export function beginSale(auction, { lotId, saleId, itemId, price, actor, there, coin, room }) {
  if (!auction) return no("closed");
  const lot = lotIn(auction, lotId);
  if (!lot) return no("noLot");
  if (lot.sold) return lot.sold.saleId === saleId ? same(auction) : no("sold");
  if (lot.sale) return lot.sale.saleId === saleId ? same(auction) : no("selling");
  if (!text(saleId) || !text(itemId)) return no("noLot");
  if (!there) return no("gone");
  if (!actor) return no("noBuyer");
  if (priceOr(price) !== lot.price) return no("priceMoved");
  if (coin < lot.price) return no("tooDear");
  if (!room) return no("noRoom");
  return yes(withLot(auction, lotId, { sale: { saleId, itemId, actorUuid: actor.uuid, actorName: actor.name, price: lot.price } }));
}

/** Put a claimed sale back: nothing was given and nothing was paid. */
export function clearSale(auction, { lotId, saleId }) {
  const lot = lotIn(auction, lotId);
  return lot?.sale?.saleId === saleId ? yes(withLot(auction, lotId, { sale: null })) : same(auction);
}

/**
 * The sale is made: the lot reads as sold and nobody is still asking for it. `sale` is what the caller
 * claimed, for a lot whose claim another tab's write has dropped since: the thing is given and paid for.
 */
export function finishSale(auction, { lotId, saleId, at = 0, sale = null }) {
  const lot = lotIn(auction, lotId);
  if (!lot || lot.sold) return same(auction);
  const made = lot.sale ?? sale;
  if (made?.saleId !== saleId) return same(auction);
  const { actorUuid, actorName, price } = made;
  return yes({
    ...withLot(auction, lotId, { sale: null, sold: { saleId, actorUuid, actorName, price, at } }),
    requests: auction.requests.filter(r => r.lotId !== lotId)
  });
}

/**
 * What a sale found half made comes to (a browser closed in the middle): paid for, it is finished;
 * nothing given, it is cleared; **the item given and not paid for, it is the GM's to say**, because the
 * buyer may have used it since.
 *
 * @returns {"finish"|"clear"|"ask"}
 */
export function resumeStep({ hasItem = false, paid = false } = {}) {
  if (paid) return "finish";
  return hasItem ? "ask" : "clear";
}

/* -------------------------------------------- */
/*  Reading the list                             */
/* -------------------------------------------- */

export const SORTS = Object.freeze(["name", "priceUp", "priceDown", "rarity"]);

/** The lots a window shows: its shelf, its search, its rarity, what the purse reaches, in its order. */
export function listed(lots = [], { category = "", search = "", rarity = "", afford = null, sort = "rarity" } = {}) {
  const term = String(search).trim().toLowerCase();
  const by = {
    name: (a, b) => a.name.localeCompare(b.name) || lotOrder(a, b),
    priceUp: (a, b) => a.price - b.price || lotOrder(a, b),
    priceDown: (a, b) => b.price - a.price || lotOrder(a, b),
    rarity: (a, b) => Object.keys(AZEROTH.rarities).indexOf(b.rarity) - Object.keys(AZEROTH.rarities).indexOf(a.rarity) || lotOrder(a, b)
  }[sort] ?? lotOrder;
  return lots.filter(l => (!category || l.category === category) && (!rarity || l.rarity === rarity)
    && (!term || l.name.toLowerCase().includes(term)) && (afford === null || l.price <= afford)).sort(by);
}
