/**
 * THE AUCTION HOUSE AS THE TABLE READS IT: every lot, its price, and who has asked for it. A player asks
 * and the GM confirms, at the price the lot then shows; nothing is bought by asking.
 *
 * Drawn from the world setting on every render (`settings.mjs#auctionHouse`), as the loot offer's window
 * is, and holding nothing of it: only this reader's search, filters and last refusals. Every state is in
 * words, and a control that is off has its reason beside it.
 */

const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;

import { AZEROTH } from "../config.mjs";
import { CATEGORIES, PLACES, SORTS, listed, lotIn, priceOr, selling } from "../rules/auction.mjs";
import { REFUSALS, act, mayRun, resumeSales, standingOf } from "../documents/auction.mjs";
import { characterFor, lootGM } from "../documents/loot-offer.mjs";
import { auctionHouse } from "../settings.mjs";
import { chooseOption } from "../dice/workflows.mjs";
import { coins, copperFrom } from "../helpers/coins.mjs";
import { rarityClass } from "../helpers/rarity.mjs";
import { playUI, playWindow } from "../helpers/ui-sound.mjs";

const WINDOW_ID = "azeroth-auction-house";
const BUTTON_CLASS = "azeroth-auction-button";

const SORT_LABELS = Object.freeze({
  rarity: "AZEROTH.Auction.Sort.Rarity",
  name: "AZEROTH.Auction.Sort.Name",
  priceUp: "AZEROTH.Auction.Sort.PriceUp",
  priceDown: "AZEROTH.Auction.Sort.PriceDown"
});

const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

export class AzerothAuctionHouse extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: WINDOW_ID,
    tag: "div",
    classes: ["azeroth", "azeroth-roll-dialog", "azeroth-forge", "azeroth-generator", "azeroth-loot-offer", "azeroth-auction"],
    window: { title: "AZEROTH.Auction.Title", icon: "fa-solid fa-gavel", resizable: true },
    position: { width: 680, height: 720 },
    actions: {
      auctionView: AzerothAuctionHouse.#onView,
      auctionAsk: AzerothAuctionHouse.#onAsk,
      auctionWithdraw: AzerothAuctionHouse.#onWithdraw,
      auctionConfirm: AzerothAuctionHouse.#onConfirm,
      auctionDecline: AzerothAuctionHouse.#onDecline,
      auctionAssign: AzerothAuctionHouse.#onAssign,
      auctionRemove: AzerothAuctionHouse.#onRemove,
      auctionFinishSale: AzerothAuctionHouse.#onFinishSale,
      auctionUndoSale: AzerothAuctionHouse.#onUndoSale,
      auctionStock: AzerothAuctionHouse.#onStock,
      auctionClose: AzerothAuctionHouse.#onCloseHouse
    }
  };

  static PARTS = {
    body: { template: "systems/azeroth-rpg/templates/dialog/auction-house.hbs", scrollable: [".azeroth-generator-pane"] }
  };

  /** What this reader is looking for. */
  #filters = { category: "", search: "", rarity: "", afford: false, sort: "rarity" };

  /** The lot an act is travelling for, so its controls grey until the answer. */
  #pending = null;

  /** What was refused, by lot, printed under its row until the house moves. */
  #refusals = new Map();

  /** @inheritDoc  False, never a throw: core warns the reader of a throw on every render the house causes. */
  _canRender(options) {
    return auctionHouse() ? undefined : false;
  }

  /* -------------------------------------------- */
  /*  Drawing                                      */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const house = auctionHouse();
    const runs = mayRun();
    if (!house) return Object.assign(context, { empty: t("AZEROTH.Auction.Refuse.Closed") });

    const f = this.#filters;
    const buyer = runs ? null : characterFor(game.user).actor;
    const purse = buyer ? standingOf(buyer, null).coin : null;
    const shown = listed(house.lots, { ...f, search: "", afford: f.afford && purse !== null ? purse : null });
    const online = Boolean(lootGM());
    const rarities = Object.keys(AZEROTH.rarities).filter(r => house.lots.some(l => l.rarity === r));
    return Object.assign(context, {
      runs,
      empty: null,
      place: t(AZEROTH.auctionPlaces[house.place]),
      placeNote: t(PLACES[house.place].house ? "AZEROTH.Auction.HouseNote" : "AZEROTH.Auction.SellerNote"),
      purse: runs ? null : buyer ? t("AZEROTH.Auction.Purse", { name: buyer.name, coins: coins(purse) }) : t("AZEROTH.Auction.Refuse.NoCharacter"),
      noGM: online ? null : t("AZEROTH.Auction.NoGM"),
      asking: runs && house.requests.length ? t("AZEROTH.Auction.Asking", { n: house.requests.length }) : null,
      search: f.search,
      categories: [{ value: "", label: t("AZEROTH.Auction.AllShelves"), selected: !f.category },
        ...CATEGORIES.filter(k => house.lots.some(l => l.category === k)).map(k => ({ value: k, label: t(AZEROTH.auctionCategories[k]), selected: k === f.category }))],
      rarities: [{ value: "", label: t("AZEROTH.Auction.AllRarities"), selected: !f.rarity },
        ...rarities.map(r => ({ value: r, label: t(AZEROTH.rarities[r]), selected: r === f.rarity }))],
      sorts: SORTS.map(k => ({ value: k, label: t(SORT_LABELS[k]), selected: k === f.sort })),
      canAfford: purse !== null,
      afford: f.afford,
      lots: shown.map(lot => this.#lotContext(lot, house, { runs, buyer, purse, online })),
      nothing: !shown.length,
      canClose: runs && !selling(house)
    });
  }

  /** One lot as it is drawn. Everything a row reads is on the row. */
  #lotContext(lot, house, { runs, buyer, purse, online }) {
    const busy = this.#pending === lot.id;
    const here = game.items.has(lot.id);
    const open = !lot.sold && !lot.sale && here;
    const mine = house.requests.find(r => r.lotId === lot.id && r.userId === game.user.id) ?? null;
    let state = t("AZEROTH.Auction.State.Open");
    if (lot.sold) state = t("AZEROTH.Auction.State.Sold", { name: lot.sold.actorName, coins: coins(lot.sold.price) });
    else if (lot.sale) state = t("AZEROTH.Auction.State.Selling", { name: lot.sale.actorName });
    else if (!here) state = t("AZEROTH.Auction.State.Gone");
    else if (mine) state = t("AZEROTH.Auction.State.Asked", { coins: coins(mine.price) });
    const short = !runs && open && !mine && buyer && purse < lot.price;
    return {
      id: lot.id, uuid: lot.uuid, name: lot.name, img: lot.img, rarityClass: rarityClass(lot.rarity),
      hidden: !this.#matches(lot.name),
      detail: `${t(AZEROTH.auctionCategories[lot.category])} \u00b7 ${t(AZEROTH.rarities[lot.rarity])}`,
      quantity: lot.quantity > 1 ? t("AZEROTH.Loot.Quantity", { n: lot.quantity }) : null,
      price: coins(lot.price), priceLabel: t("AZEROTH.Auction.PriceOf", { name: lot.name }),
      viewLabel: t("AZEROTH.LootOffer.View", { name: lot.name }),
      canView: here, state, over: Boolean(lot.sold),
      canAsk: !runs && open && !mine, askOff: busy || short || !buyer || !online,
      canWithdraw: !runs && open && Boolean(mine),
      note: short ? t("AZEROTH.Auction.Short", { coins: coins(lot.price - purse) }) : null,
      runs: runs && open, canRemove: runs && !lot.sold && !lot.sale,
      stalled: runs && Boolean(lot.sale) && !busy,
      busy, off: busy || !online,
      requests: runs && !lot.sold ? house.requests.filter(r => r.lotId === lot.id).map(r => this.#requestContext(r, lot, busy || !open || !online)) : [],
      refusal: this.#refusals.get(lot.id) ?? null
    };
  }

  /** One player's ask, with what their purse and bags say now. */
  #requestContext(request, lot, off) {
    const actor = fromUuidSync(request.actorUuid);
    const now = standingOf(actor, lot);
    const params = { name: lot.name, who: request.actorName };
    const why = !actor ? "noBuyer" : now.coin < lot.price ? "tooDear" : !now.room ? "noRoom" : null;
    return {
      userId: request.userId, off, blocked: off || Boolean(why),
      line: t(request.price === lot.price ? "AZEROTH.Auction.Request" : "AZEROTH.Auction.RequestMoved", {
        who: request.actorName, player: request.userName, asked: coins(request.price), now: coins(lot.price), purse: coins(now.coin)
      }),
      why: why ? t(REFUSALS[why], params) : null
    };
  }

  #matches(name) {
    return String(name).toLowerCase().includes(this.#filters.search.trim().toLowerCase());
  }

  /** @inheritDoc */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    playWindow("auction-open", { opens: true });
  }

  /** @inheritDoc */
  _onClose(options) {
    super._onClose(options);
    playWindow("auction-close");
  }

  /** @inheritDoc */
  _onRender(context, options) {
    super._onRender(context, options);
    for (const el of this.element.querySelectorAll("[data-filter]")) {
      if (el.dataset.filter === "search") { el.addEventListener("input", () => this.#search(el.value)); continue; }
      el.addEventListener("change", () => {
        this.#filters[el.dataset.filter] = el.type === "checkbox" ? el.checked : el.value;
        this.render();
      });
    }
    for (const el of this.element.querySelectorAll("[data-price-of]")) {
      el.addEventListener("change", () => this.#act("reprice", el.dataset.priceOf, { price: priceOr(copperFrom(el.value)) }));
    }
    this.#search(this.#filters.search);
  }

  /** Narrow the drawn list in place: a render under a typing reader would take their caret. */
  #search(term) {
    this.#filters.search = term;
    let shown = 0;
    for (const li of this.element.querySelectorAll("[data-lot-id]")) {
      li.hidden = !this.#matches(li.dataset.lotName);
      if (!li.hidden) shown += 1;
    }
    const none = this.element.querySelector(".azeroth-auction-none");
    if (none) none.hidden = shown > 0;
  }

  /** A refusal is about the house as it stood. */
  forgetRefusals() {
    this.#refusals.clear();
  }

  /* -------------------------------------------- */
  /*  Acting                                       */
  /* -------------------------------------------- */

  /** Do one thing to a lot, its controls off until the answer, the refusal under its row. */
  async #act(action, lotId, what = {}) {
    if (!lotId || this.#pending) return { ok: false };
    this.#pending = lotId;
    await this.render();
    const done = await act(action, { lotId, ...what });
    this.#pending = null;
    if (!done?.ok && done?.reason) this.#refusals.set(lotId, done.reason);
    else this.#refusals.delete(lotId);
    await this.render();
    return done;
  }

  static #lotOf(target) { return target.closest("[data-lot-id]")?.dataset.lotId ?? null; }

  static async #onView(event, target) {
    return (await fromUuid(target.dataset.uuid))?.sheet?.render({ force: true });
  }

  static async #onAsk(event, target) {
    const lotId = AzerothAuctionHouse.#lotOf(target);
    const done = await this.#act("ask", lotId, { seen: lotIn(auctionHouse(), lotId)?.price });
    if (done?.ok) playUI("request");
  }

  static async #onWithdraw(event, target) {
    const lotId = AzerothAuctionHouse.#lotOf(target);
    asked.delete(lotId);
    return this.#act("withdraw", lotId);
  }

  static async #onDecline(event, target) {
    return this.#act("decline", AzerothAuctionHouse.#lotOf(target), { userId: target.closest("[data-user-id]")?.dataset.userId });
  }

  static async #onConfirm(event, target) {
    const lotId = AzerothAuctionHouse.#lotOf(target);
    const userId = target.closest("[data-user-id]")?.dataset.userId;
    const request = auctionHouse()?.requests.find(r => r.lotId === lotId && r.userId === userId);
    return request ? this.sell(lotId, request.actorUuid) : this.render();
  }

  /** Sell a lot to a character at the price it shows. The ids are made here, so every tab a GM has open names one sale. */
  async sell(lotId, actorUuid) {
    const price = lotIn(auctionHouse(), lotId)?.price;
    return this.#act("sell", lotId, { actorUuid, price, saleId: foundry.utils.randomID(), itemId: foundry.utils.randomID() });
  }

  /** Sell it to a character nobody asked for: a GM's own, or a player's who is not here. */
  static async #onAssign(event, target) {
    const lotId = AzerothAuctionHouse.#lotOf(target);
    const lot = lotIn(auctionHouse(), lotId);
    if (!lot) return null;
    const people = game.actors.filter(a => a.type === "character" && (a.isParty || a.hasPlayerOwner))
      .sort((a, b) => Number(b.isParty) - Number(a.isParty) || a.name.localeCompare(b.name));
    if (!people.length) return ui.notifications?.warn(t("AZEROTH.Auction.NoCharacters"));
    const options = people.map(actor => {
      const now = standingOf(actor, lot);
      const why = now.coin < lot.price ? "tooDear" : !now.room ? "noRoom" : null;
      return {
        key: actor.uuid, name: actor.name, available: !why,
        description: why ? t(REFUSALS[why], { name: lot.name, who: actor.name }) : t("AZEROTH.Auction.Purse", { name: actor.name, coins: coins(now.coin) })
      };
    });
    const picked = await chooseOption({ id: "auction-assign", name: lot.name }, options,
      t("AZEROTH.Auction.AssignNote", { name: lot.name, coins: coins(lot.price) }),
      { label: "AZEROTH.Auction.AssignPick", prompt: t("AZEROTH.Auction.AssignPrompt") });
    return picked ? this.sell(lotId, picked.key) : null;
  }

  static async #onRemove(event, target) {
    return this.#act("remove", AzerothAuctionHouse.#lotOf(target));
  }

  static async #onFinishSale(event, target) { return this.#resolve(target, "finish"); }

  static async #onUndoSale(event, target) { return this.#resolve(target, "back"); }

  #resolve(target, how) {
    const lotId = AzerothAuctionHouse.#lotOf(target);
    return this.#act("resolve", lotId, { how, saleId: lotIn(auctionHouse(), lotId)?.sale?.saleId });
  }

  static async #onStock() {
    return openSetup();
  }

  static async #onCloseHouse() {
    const sure = await DialogV2.confirm({
      window: { title: t("AZEROTH.Auction.CloseHouse") }, classes: ["azeroth", "azeroth-roll-dialog"],
      content: `<p>${t("AZEROTH.Auction.CloseAsk")}</p>`, rejectClose: false
    });
    return sure ? act("close") : null;
  }
}

/* -------------------------------------------- */
/*  The one window, and its doors                */
/* -------------------------------------------- */

let win = null;
const windowFor = () => (win ??= new AzerothAuctionHouse());

/** The lots this user has asked for, so one turned down can be said. */
let asked = new Set();
const asksOf = house => new Set((house?.requests ?? []).filter(r => r.userId === game.user.id).map(r => r.lotId));

/** The GM's window for the stock, fetched at the press: it stands on the loot generator, and the chat log on this file. */
const openSetup = async () => (await import("./auction-setup.mjs")).openAuctionSetup();

/** Open the house, or say that none is open. */
export function openAuctionHouse() {
  if (!auctionHouse()) {
    ui.notifications?.warn(t("AZEROTH.Auction.Refuse.Closed"));
    return null;
  }
  return windowFor().render({ force: true });
}

/** On every client, whenever the house moves (`settings.mjs`). */
function onHouseChanged(house, options = {}) {
  const tag = options?.azerothAuction;
  // The footer's button reads whether a house stands.
  if (tag === "open" || tag === "close") ui.items?.render();
  if (!house) {
    asked = new Set();
    win?.close();
    return;
  }
  const mine = asksOf(house);
  for (const lotId of asked) {
    const lot = lotIn(house, lotId);
    if (!mine.has(lotId) && lot && !lot.sold && !lot.sale) ui.notifications?.info(t("AZEROTH.Auction.TurnedDown", { name: lot.name }));
  }
  asked = mine;
  win?.forgetRefusals();
  // Opened and restocked, it is raised for everybody; any other write redraws a window already open.
  win = tag === "open" ? windowFor() : win;
  win?.render({ force: tag === "open" });
}

/** The Item directory's button: the house where one stands, the GM's window for a stock where none does. */
export function addAuctionButton(element) {
  const house = auctionHouse();
  if (!house && !mayRun()) return false;
  const footer = element?.querySelector("footer.directory-footer");
  if (!footer || footer.querySelector(`.${BUTTON_CLASS}`)) return false;
  const button = document.createElement("button");
  button.type = "button";
  button.classList.add(BUTTON_CLASS);
  button.innerHTML = `<i class="fa-solid fa-gavel" inert></i><span>${t("AZEROTH.Auction.Title")}</span>`;
  button.addEventListener("click", () => (auctionHouse() ? openAuctionHouse() : openSetup()));
  footer.prepend(button);
  return true;
}

export function registerAuctionHouseHooks() {
  Hooks.on("renderItemDirectory", (app, element) => addAuctionButton(element));
  Hooks.on("azerothAuctionHouse", (house, options) => onHouseChanged(house, options));
  Hooks.on("userConnected", () => { win?.render(); });
  // A purse that moves changes what a buyer may ask for and what the GM may confirm.
  Hooks.on("updateActor", (actor, changes) => { if (foundry.utils.hasProperty(changes, "system.coin")) win?.render(); });
  Hooks.once("ready", async () => {
    asked = asksOf(auctionHouse());
    await resumeSales().catch(err => console.warn("azeroth-rpg | auction: a half-made sale was not resumed", err));
  });
}
