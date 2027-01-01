/**
 * THE TRADE WINDOW (D-2637 to D-2640): two characters, a side each, as in WoW. Each player moves their own side;
 * both accept and everything changes hands at once.
 *
 * Drawn from the world setting on every render (`settings.mjs#openTrades`) and from the items themselves, so
 * what a player accepts is what stands. It keeps nothing of the trade: only which rows this reader has opened
 * and the last refusal. Every state is in words, and a control that is off has its reason beside it.
 */

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

import {
  answersFor, coinOf, giveRefusal, partnersOf, playerIsHere, resumeTrades, standingTrade, tradeAct, tradeSeen, tradeWords, traderAt
} from "../documents/trade.mjs";
import { lootGM } from "../documents/loot-offer.mjs";
import { sideOf, tradeIn } from "../rules/trade.mjs";
import { unitsOf } from "../rules/slots.mjs";
import { AZEROTH } from "../config.mjs";
import { openTrades } from "../settings.mjs";
import { chooseOption } from "../dice/workflows.mjs";
import { coins, copperFrom } from "../helpers/coins.mjs";
import { enrich } from "../helpers/enrich.mjs";
import { hiddenToViewer, shownName } from "../helpers/identify-words.mjs";
import { rarityClass } from "../helpers/rarity.mjs";
import { playUI } from "../helpers/ui-sound.mjs";

const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

export class AzerothTradeWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor({ tradeId, ...options } = {}) {
    super({ ...options, id: `azeroth-trade-${tradeId}` });
    this.tradeId = tradeId;
  }

  static DEFAULT_OPTIONS = {
    tag: "div",
    classes: ["azeroth", "azeroth-roll-dialog", "azeroth-forge", "azeroth-loot-offer", "azeroth-trade"],
    window: { title: "AZEROTH.Trade.Title", icon: "fa-solid fa-right-left", resizable: true },
    position: { width: 720, height: 520 },
    actions: {
      tradeView: AzerothTradeWindow.#onView,
      tradeAdd: AzerothTradeWindow.#onAdd,
      tradeRemove: AzerothTradeWindow.#onRemove,
      tradeAccept: AzerothTradeWindow.#onAccept,
      tradeUnaccept: AzerothTradeWindow.#onUnaccept,
      tradeCancel: AzerothTradeWindow.#onCancel
    }
  };

  static PARTS = { body: { template: "systems/azeroth-rpg/templates/dialog/trade.hbs", scrollable: [".azeroth-trade-rows"] } };

  /** The rows this reader has opened to read, by item id. */
  #open = new Set();
  /** An act is travelling, so the controls are off until its answer. */
  #busy = false;
  #refusal = null;
  /** The trade has ended, or is another's to answer now: closing the window does not cancel it. */
  #ended = false;

  get trade() { return tradeIn(openTrades(), this.tradeId); }

  /** @inheritDoc */
  get title() {
    const trade = this.trade;
    return trade ? t("AZEROTH.Trade.Between", { a: trade.sides[0].name, b: trade.sides[1].name }) : t("AZEROTH.Trade.Title");
  }

  /** @inheritDoc  False, never a throw: core warns the reader of a throw on every render. */
  _canRender(options) {
    return this.trade ? undefined : false;
  }

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const trade = this.trade;
    if (!trade) return context;
    const online = Boolean(lootGM());
    const settling = trade.stage !== "open";
    // The reader's own side is on the left; a GM who answers for both reads them as they stand.
    const order = !answersFor(game.user, traderAt(trade.sides[0].uuid)) && answersFor(game.user, traderAt(trade.sides[1].uuid)) ? [1, 0] : [0, 1];
    this.seen = { rev: trade.rev, seen: tradeSeen(trade) };
    const sides = [];
    for (const i of order) sides.push(await this.#sideContext(trade, i, { off: this.#busy || settling || !online }));
    return Object.assign(context, {
      sides,
      banner: settling ? t("AZEROTH.Trade.Settling") : online ? null : t("AZEROTH.Trade.NoGM"),
      refusal: this.#refusal,
      cancelOff: this.#busy || settling || !online
    });
  }

  async #sideContext(trade, i, { off }) {
    const side = trade.sides[i];
    const actor = traderAt(side.uuid);
    const mine = answersFor(game.user, actor);
    const rows = [];
    for (const row of side.items) {
      const item = actor?.items.get(row.id) ?? null;
      const hidden = item ? hiddenToViewer(item) : false;
      const code = item ? giveRefusal(actor, item) : "gone";
      const held = item ? unitsOf(item) : 0;
      const name = item ? shownName(item) : t("AZEROTH.Trade.GoneName");
      const why = code ?? (row.quantity > held ? "fewer" : null);
      const open = this.#open.has(row.id) && item !== null;
      rows.push({
        id: row.id, uuid: side.uuid, name, img: item?.img ?? null, rarityClass: item && !hidden ? rarityClass(item.system.rarity) : "",
        detail: item && !hidden && item.system.rarity ? t(AZEROTH.rarities[item.system.rarity]) : null,
        open, viewLabel: t("AZEROTH.Trade.View", { name }), canView: item !== null,
        html: !open ? null : hidden ? `<p>${t("AZEROTH.Identify.Note")}</p>` : await enrich(item.system.description, { relativeTo: item }),
        quantity: row.quantity, held, many: mine && held > 1, count: !mine && row.quantity > 1 ? t("AZEROTH.Loot.Quantity", { n: row.quantity }) : null,
        countLabel: t("AZEROTH.Trade.CountOf", { name, n: held }), mine, off,
        removeLabel: t("AZEROTH.Trade.Remove", { name }),
        note: why ? tradeWords(why, { name, who: side.name }) : null
      });
    }
    return {
      uuid: side.uuid, index: i, name: side.name, mine, off, rows, empty: !rows.length,
      away: !mine && !playerIsHere(actor) ? t("AZEROTH.Trade.Away") : null,
      coin: side.coin ? coins(side.coin) : "", coinText: side.coin ? coins(side.coin) : t("AZEROTH.Trade.NoneCoin"),
      purse: mine ? t("AZEROTH.Trade.Purse", { coins: coins(coinOf(actor)) }) : null,
      coinLabel: t("AZEROTH.Trade.CoinOf", { name: side.name }),
      accepted: side.accepted, state: t(side.accepted ? "AZEROTH.Trade.Accepted" : "AZEROTH.Trade.NotAccepted")
    };
  }

  /** @inheritDoc */
  _onRender(context, options) {
    super._onRender(context, options);
    for (const el of this.element.querySelectorAll("[data-trade-count]")) {
      el.addEventListener("change", () => this.#put(el.closest("[data-side]").dataset.side, el.dataset.tradeCount, Number(el.value) || 0));
    }
    for (const el of this.element.querySelectorAll("[data-trade-coin]")) {
      el.addEventListener("change", () => this.act("coin", { uuid: el.closest("[data-side]").dataset.side, copper: el.value.trim() ? copperFrom(el.value) : 0 }));
    }
    for (const el of this.element.querySelectorAll("[data-side].is-mine")) {
      el.addEventListener("dragover", event => { event.preventDefault(); el.classList.add("is-over"); });
      el.addEventListener("dragleave", event => { if (!el.contains(event.relatedTarget)) el.classList.remove("is-over"); });
      el.addEventListener("drop", event => this.#onDrop(event, el));
    }
  }

  /** @inheritDoc  Closing it is walking away, as it is in WoW, unless the trade has already ended. */
  _onClose(options) {
    super._onClose(options);
    windows.delete(this.tradeId);
    if (!this.#ended && this.trade?.stage === "open") void tradeAct("cancel", { tradeId: this.tradeId });
  }

  /** Close it without a word to anybody. */
  async end() {
    this.#ended = true;
    return this.close();
  }

  forgetRefusal() { this.#refusal = null; }

  /* -------------------------------------------- */
  /*  Acting                                       */
  /* -------------------------------------------- */

  /** Do one thing, the controls off until the answer and the refusal printed in the window. */
  async act(action, what = {}) {
    if (this.#busy) return { ok: false };
    this.#busy = true;
    await this.render();
    const done = await tradeAct(action, { tradeId: this.tradeId, ...what });
    this.#busy = false;
    this.#refusal = done?.ok ? null : done?.reason ?? null;
    if (this.trade && !this.#ended) await this.render();
    return done;
  }

  async #put(uuid, itemId, quantity) {
    return this.act("put", { uuid, itemId, quantity, newId: foundry.utils.randomID() });
  }

  async #onDrop(event, el) {
    event.preventDefault();
    event.stopPropagation();
    el.classList.remove("is-over");
    let data = null;
    try { data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event); } catch { return null; }
    const item = data?.type === "Item" && data.uuid ? await fromUuid(data.uuid) : null;
    const actor = traderAt(el.dataset.side);
    if (!item || item.parent !== actor) return ui.notifications?.warn(t("AZEROTH.Trade.NotTheirs", { who: actor?.name ?? "" }));
    return this.#put(actor.uuid, item.id, unitsOf(item));
  }

  static #sideAt(target) { return target.closest("[data-side]")?.dataset.side ?? null; }
  static #rowAt(target) { return target.closest("[data-row-id]")?.dataset.rowId ?? null; }

  static async #onView(event, target) {
    const id = AzerothTradeWindow.#rowAt(target);
    if (!this.#open.delete(id)) this.#open.add(id);
    return this.render();
  }

  /** Everything this character could give, listed: several at once. */
  static async #onAdd(event, target) {
    const uuid = AzerothTradeWindow.#sideAt(target);
    const actor = traderAt(uuid);
    const trade = this.trade;
    const given = new Set(trade?.sides[sideOf(trade, uuid)]?.items.map(r => r.id) ?? []);
    const options = (actor?.items.contents ?? []).filter(i => !given.has(i.id) && !giveRefusal(actor, i))
      .map(i => ({ key: i.id, name: unitsOf(i) > 1 ? t("AZEROTH.Trade.Card.Count", { name: shownName(i), quantity: unitsOf(i) }) : shownName(i), description: "" }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
    if (!options.length) return ui.notifications?.warn(t("AZEROTH.Trade.NothingToGive", { who: actor?.name ?? "" }));
    const picked = await chooseOption({ id: `trade-${this.tradeId}`, name: t("AZEROTH.Trade.Title") }, options, t("AZEROTH.Trade.AddNote"),
      { label: "AZEROTH.Trade.Add", prompt: t("AZEROTH.Trade.AddPrompt", { who: actor.name }), max: options.length > 1 ? options.length : 1 });
    for (const row of [picked].flat().filter(Boolean)) {
      const done = await this.#put(uuid, row.key, unitsOf(actor.items.get(row.key)));
      if (!done?.ok) break;
    }
    return null;
  }

  static async #onRemove(event, target) {
    return this.#put(AzerothTradeWindow.#sideAt(target), AzerothTradeWindow.#rowAt(target), 0);
  }

  static async #onAccept(event, target) {
    const done = await this.act("accept", { uuid: AzerothTradeWindow.#sideAt(target), ...this.seen });
    if (done?.ok && !done.done) playUI("request");
    return done;
  }

  static async #onUnaccept(event, target) {
    return this.act("unaccept", { uuid: AzerothTradeWindow.#sideAt(target) });
  }

  static async #onCancel() { return this.act("cancel"); }
}

/* -------------------------------------------- */
/*  The windows, and their doors                 */
/* -------------------------------------------- */

const windows = new Map();

/** Whether this user answers for a side of this trade. */
const inIt = trade => trade.sides.some(s => answersFor(game.user, traderAt(s.uuid)));

function show(trade) {
  if (!windows.has(trade.id)) windows.set(trade.id, new AzerothTradeWindow({ tradeId: trade.id }));
  return windows.get(trade.id).render({ force: true });
}

/**
 * Right-click, *Trade*: put the thing into the trade this character has open, or ask whom to trade with and
 * begin one. Everything the GM's client would refuse is said here first.
 */
export async function openTradeFor(actor, item = null) {
  const warn = text => { ui.notifications?.warn(text); return null; };
  const mine = traderAt(actor?.uuid);
  if (!mine) return warn(tradeWords("noCharacter"));
  if (!lootGM()) return warn(t("AZEROTH.Trade.NoGM"));
  if (!answersFor(game.user, mine)) return warn(tradeWords("notYours", { who: mine.name }));
  const code = item ? giveRefusal(mine, item) : null;
  if (code) return warn(tradeWords(code, { name: shownName(item), who: mine.name }));
  const standing = standingTrade(mine);
  if (standing) {
    const win = await show(standing);
    return item ? win.act("put", { uuid: mine.uuid, itemId: item.id, quantity: unitsOf(item), newId: foundry.utils.randomID() }) : win;
  }
  const partners = partnersOf(mine);
  if (!partners.length) return warn(t("AZEROTH.Trade.NoPartners"));
  const options = partners.map(a => {
    const busy = Boolean(standingTrade(a));
    return { key: a.uuid, name: a.name, available: !busy, description: busy ? tradeWords("busy", { who: a.name }) : t(playerIsHere(a) ? "AZEROTH.Trade.Here" : "AZEROTH.Trade.Away") };
  });
  const picked = await chooseOption({ id: `trade-with-${mine.id}`, name: t("AZEROTH.Trade.Title") }, options, null,
    { label: "AZEROTH.Trade.Title", prompt: t("AZEROTH.Trade.With", { who: mine.name }) });
  if (!picked) return null;
  return tradeAct("start", { tradeId: foundry.utils.randomID(), mine: mine.uuid, partner: picked.key, itemId: item?.id ?? null, newId: foundry.utils.randomID() });
}

/** On every client, whenever a trade moves (`settings.mjs`). */
function onTradesChanged(trades, { tag = "act", tradeId = null } = {}) {
  for (const [id, win] of [...windows]) {
    if (tradeIn(trades, id)) continue;
    windows.delete(id);
    if (tag === "cancel" && id === tradeId) ui.notifications?.info(t("AZEROTH.Trade.Cancelled"));
    void win.end();
  }
  const trade = tradeId ? tradeIn(trades, tradeId) : null;
  if (!trade) return;
  if (tag === "start" && inIt(trade)) {
    // Asked by somebody else: heard, as loot offered is.
    if (!answersFor(game.user, traderAt(trade.sides[0].uuid))) playUI("offer");
    void show(trade);
    return;
  }
  const win = windows.get(trade.id);
  win?.forgetRefusal();
  void win?.render();
}

export function registerTradeHooks() {
  Hooks.on("azerothTrades", (trades, options) => onTradesChanged(trades, options));
  const redraw = actor => {
    for (const win of windows.values()) if (win.trade?.sides.some(s => s.uuid === actor?.uuid)) void win.render();
  };
  // A thing used or a purse spent shows in the window as it is.
  Hooks.on("updateActor", (actor, changes) => { if (foundry.utils.hasProperty(changes, "system.coin")) redraw(actor); });
  for (const hook of ["updateItem", "deleteItem"]) Hooks.on(hook, item => redraw(item.parent));
  // A player who arrives takes their side back from the GM, and one who leaves hands it over.
  Hooks.on("userConnected", () => {
    for (const win of [...windows.values()]) {
      if (win.trade && !inIt(win.trade)) void win.end();
      else void win.render();
    }
  });
  Hooks.once("ready", async () => {
    await resumeTrades().catch(err => console.warn("azeroth-rpg | trade: a half-made trade was not resumed", err));
    for (const trade of openTrades()) if (trade.stage === "open" && inIt(trade)) void show(trade);
  });
}
