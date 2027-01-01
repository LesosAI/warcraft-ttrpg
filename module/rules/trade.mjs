/**
 * TRADING BETWEEN TWO CHARACTERS (D-2637 to D-2640). Pure, no Foundry imports (CLAUDE.md §3).
 *
 * Two characters, a side each: the items they give and the coin. Both accept, and everything changes
 * hands at once. Any change to either side clears both accepts, so nobody is given something they did
 * not see. `documents/trade.mjs` is the door that writes; every judgement in it is here.
 *
 * The stored trade holds ids and counts, never item data: both windows read the items themselves, so a
 * thing used or sold while the trade stands shows as it is.
 */

import { containerOf, isWorn } from "./containers.mjs";
import { isGadgetEntry } from "./gadgets.mjs";
import { isItemCustodyPending } from "./item-custody-guard.mjs";
import { spokenFor } from "./auction.mjs";
import { isServiceEntry } from "./services.mjs";
import { CARRIED_TYPES, unitsOf } from "./slots.mjs";
import { isUnarmed } from "./unarmed.mjs";
import { isSoulbound } from "./enchantments.mjs";

const SCOPE = "azeroth-rpg";

/** Where a character carries the last trade whose coin reached them, written with the coin in one update. */
export const TRADE_PAID_FLAG = "tradePaid";

/** MY READING: what one side may hold. WoW's window has six; a party sharing out a dungeon needs more. */
export const MAX_ROWS = 20;

const idOf = item => item?.id ?? item?._id ?? null;
const text = v => (typeof v === "string" && v ? v : null);
const whole = (v, least = 0) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) && n >= least ? n : null; };

/* -------------------------------------------- */
/*  The stored shape                             */
/* -------------------------------------------- */

function cleanSide(raw) {
  if (!text(raw?.uuid)) return null;
  const seen = new Set();
  const items = (Array.isArray(raw.items) ? raw.items : []).filter(r => text(r?.id) && text(r.newId) && !seen.has(r.id) && seen.add(r.id))
    .map(r => ({ id: r.id, newId: r.newId, quantity: whole(r.quantity, 1) ?? 1, ...(r.left === undefined ? {} : { left: whole(r.left, 1) }) }));
  return { uuid: raw.uuid, name: text(raw.name) ?? "", items, coin: whole(raw.coin) ?? 0, accepted: raw.accepted === true };
}

/** The open trades as a world stores them: whatever is not a trade is dropped. */
export function cleanTrades(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return list.map(t => {
    const sides = (Array.isArray(t?.sides) ? t.sides : []).map(cleanSide);
    if (!text(t?.id) || sides.length !== 2 || sides.some(s => !s) || sides[0].uuid === sides[1].uuid) return null;
    return { id: t.id, at: whole(t.at) ?? 0, rev: whole(t.rev) ?? 0, stage: t.stage === "settling" ? "settling" : "open", seen: text(t.seen), sides };
  }).filter(Boolean);
}

export const tradeIn = (trades, id) => trades.find(t => t.id === id) ?? null;
/** The trade a character stands in, or null. One at a time. */
export const tradeOf = (trades, uuid) => trades.find(t => t.sides.some(s => s.uuid === uuid)) ?? null;
/** Which side is this character's: 0, 1 or -1. */
export const sideOf = (trade, uuid) => (trade?.sides ?? []).findIndex(s => s.uuid === uuid);

/** The list with this trade put in or replaced; `null` for the trade takes it out. */
export function withTrade(trades, id, trade) {
  const rest = trades.filter(t => t.id !== id);
  return trade ? [...rest, trade] : rest;
}

/* -------------------------------------------- */
/*  What may be given                            */
/* -------------------------------------------- */

/**
 * Why this thing may not be given, as a code `documents/trade.mjs` has the sentence for, or null.
 *
 * @param {object} item   the item, or its stored data
 * @param {object} [o]
 * @param {Iterable<object>} [o.items]  everything the giver holds, for what is kept inside it
 * @param {boolean} [o.lit]             is it a light burning now, that would go out without it
 * @returns {string|null}
 */
export function tradeRefusal(item, { items = [], lit = false } = {}) {
  if (!item) return "gone";
  if (!CARRIED_TYPES.includes(item.type) || isUnarmed(item) || isGadgetEntry(item) || isServiceEntry(item)) return "notAThing";
  if (isItemCustodyPending(item)) return "custody";
  if (spokenFor(item)) return "spokenFor";
  const flags = item.flags?.[SCOPE] ?? {};
  if (flags.phylactery) return "bound";
  // 08 §5's Soulbound: *You cannot give it away willingly.*
  if (isSoulbound(item)) return "soulbound";
  if (flags.placedDevice?.placed === true) return "placed";
  if (lit) return "lit";
  const inside = [...items].some(o => containerOf(o) === idOf(item));
  if (inside) return "full";
  if (isWorn(item)) return "worn";
  return null;
}

/** Cyrb53: a short name for a long string. Nothing here is a secret. */
function hash(str) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  return JSON.stringify(value === undefined ? null : value);
}

/** Where a thing lies and how many are left in the giver's stack: neither changes what is given. */
const NOT_THE_THING = new Set(["container", "well", "quantity", "equipped"]);

/**
 * What both players are looking at, as one short string: the items themselves and not only their ids, so
 * a charge spent or a name changed after one accept is not handed over as what was accepted.
 *
 * @param {object} trade
 * @param {(side: number, id: string) => object|null} itemAt  the stored data of an item on a side
 */
export function fingerprint(trade, itemAt) {
  return hash(canonical(trade.sides.map((side, i) => [side.coin, side.items.map(row => {
    const item = itemAt(i, row.id);
    if (!item) return [row.id, null];
    const system = Object.fromEntries(Object.entries(item.system ?? {}).filter(([k]) => !NOT_THE_THING.has(k)));
    return [row.id, row.quantity, item.name, item.type, system, item.flags ?? {}, item.effects ?? []];
  })])));
}

/* -------------------------------------------- */
/*  The moves                                    */
/* -------------------------------------------- */

const no = (code, params = null) => ({ ok: false, code, params });
const yes = trade => ({ ok: true, trade });
const same = trade => ({ ok: true, noop: true, trade });

/** A trade that moved: a new number, and nobody has accepted what it now says. */
const moved = (trade, sides) => ({ ...trade, rev: trade.rev + 1, seen: null, sides: sides.map(s => ({ ...s, accepted: false })) });
const withSide = (trade, i, patch) => trade.sides.map((s, n) => (n === i ? { ...s, ...patch } : s));

/** Two characters begin. A character already in a trade is refused, and the same trade begun twice is one. */
export function startTrade(trades, { id, mine, partner, at = 0 } = {}) {
  const standing = tradeIn(trades, id);
  if (standing) return same(standing);
  if (!text(id) || !mine?.uuid || !partner?.uuid) return no("noCharacter");
  if (mine.uuid === partner.uuid) return no("self");
  for (const who of [mine, partner]) if (tradeOf(trades, who.uuid)) return no("busy", { who: who.name });
  const side = who => ({ uuid: who.uuid, name: who.name ?? "", items: [], coin: 0, accepted: false });
  return yes({ id, at, rev: 0, stage: "open", seen: null, sides: [side(mine), side(partner)] });
}

/**
 * Set how many of one item a side gives: the count asked for, held to what is there; nothing takes it
 * out. The count is absolute, so the same press arriving twice is one.
 */
export function putItem(trade, side, { id, newId, quantity = 1, held = 1 } = {}) {
  if (!trade || trade.stage !== "open" || !trade.sides[side]) return no("closed");
  const items = trade.sides[side].items;
  const at = items.findIndex(r => r.id === id);
  const n = Math.min(whole(quantity) ?? 1, Math.max(1, held));
  if (n < 1) return at < 0 ? same(trade) : yes(moved(trade, withSide(trade, side, { items: items.filter(r => r.id !== id) })));
  if (at >= 0) {
    if (items[at].quantity === n) return same(trade);
    return yes(moved(trade, withSide(trade, side, { items: items.map(r => (r.id === id ? { ...r, quantity: n } : r)) })));
  }
  if (!text(id) || !text(newId)) return no("gone");
  if (items.length >= MAX_ROWS) return no("tooMany", { n: MAX_ROWS });
  return yes(moved(trade, withSide(trade, side, { items: [...items, { id, newId, quantity: n }] })));
}

/** Set the coin a side gives, in copper, never more than it has. */
export function putCoin(trade, side, copper, purse = 0) {
  if (!trade || trade.stage !== "open" || !trade.sides[side]) return no("closed");
  const n = whole(copper);
  if (n === null) return no("noCoin");
  if (n > purse) return no("short", { who: trade.sides[side].name });
  return n === trade.sides[side].coin ? same(trade) : yes(moved(trade, withSide(trade, side, { coin: n })));
}

/**
 * One side accepts what it was shown. `rev` and `seen` are what its window drew and `now` is the
 * fingerprint of the world: where any differs, the trade moved under the press, and it is refused.
 */
export function acceptTrade(trade, side, { rev, seen, now } = {}) {
  if (!trade || trade.stage !== "open" || !trade.sides[side]) return no("closed");
  if (rev !== trade.rev || seen !== now) return no("changed");
  // What the other side accepted is no longer what is there: their accept is for something else.
  const stale = trade.seen !== null && trade.seen !== now;
  if (trade.sides[side].accepted && !stale) return same(trade);
  if (!trade.sides.some(s => s.items.length || s.coin)) return no("empty");
  const sides = trade.sides.map((s, i) => ({ ...s, accepted: i === side || (s.accepted && !stale) }));
  return yes({ ...trade, seen: now, sides });
}

/** A side thinks again. */
export function unacceptTrade(trade, side) {
  if (!trade || trade.stage !== "open" || !trade.sides[side]) return no("closed");
  if (!trade.sides[side].accepted) return same(trade);
  return yes({ ...trade, sides: withSide(trade, side, { accepted: false }) });
}

export const bothAccepted = trade => Boolean(trade) && trade.sides.every(s => s.accepted);

/* -------------------------------------------- */
/*  The settle                                   */
/* -------------------------------------------- */

/**
 * Whether both sides can still give what they offered, and the trade as it is settled: each row says how
 * many the giver keeps (`left`), null where the whole thing goes. **Absolute, so a settle done twice takes
 * once.**
 *
 * @param {object} trade
 * @param {Array<{items: Map<string, object>, coin: number, refuse: (item: object) => string|null}>} held  by side
 */
export function judgeTrade(trade, held) {
  const sides = [];
  for (const [i, side] of trade.sides.entries()) {
    const has = held[i];
    if (!has) return no("noCharacter");
    const rows = [];
    for (const row of side.items) {
      const item = has.items.get(row.id) ?? null;
      const code = has.refuse(item);
      if (code) return no(code, { id: row.id, who: side.name });
      const units = unitsOf(item);
      if (row.quantity > units) return no("fewer", { id: row.id, who: side.name });
      rows.push({ id: row.id, newId: row.newId, quantity: row.quantity, left: row.quantity < units ? units - row.quantity : null });
    }
    if (side.coin > has.coin) return no("short", { who: side.name });
    sides.push({ ...side, items: rows });
  }
  return yes({ ...trade, stage: "settling", sides });
}

/** What a giver still holds once their side has gone: what the room is judged against. */
export function afterGiving(rows, side) {
  const going = new Map(side.items.map(r => [r.id, r]));
  return rows.flatMap(item => {
    const row = going.get(idOf(item));
    if (!row) return [item];
    return row.left ? [{ ...item, system: { ...item.system, quantity: row.left } }] : [];
  });
}

/** What a side's purse holds after: what it gives out, what it is given in, never below nothing. */
export const purseAfter = (trade, side, purse) => Math.max(0, purse - trade.sides[side].coin + trade.sides[1 - side].coin);

/**
 * What a trade cut off halfway comes to. Coin is written only once every item has arrived, so a stamp on
 * either purse, or every item there, means finish; anything less is put back.
 *
 * @param {object} trade
 * @param {{arrived: Set<string>, paid: boolean[]}} found  the new ids that exist, and each side's stamp
 * @returns {"finish"|"back"}
 */
export function resumeTrade(trade, { arrived, paid }) {
  if (paid.some(Boolean)) return "finish";
  const ids = trade.sides.flatMap(s => s.items.map(r => r.newId));
  return ids.length && ids.every(id => arrived.has(id)) ? "finish" : "back";
}
