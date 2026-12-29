/**
 * THE GM'S AUCTION HOUSE, BEFORE IT OPENS: where it stands, what it carries, and the stock lot by lot,
 * each one the GM may keep, draw again, price or drop. Nothing is made until Open to players.
 *
 * The loot generator's shape and its own loader; the law is `rules/auction.mjs`. While a house stands
 * this window puts new stock in it, and the lots already sold stay on its list.
 */

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

import { AZEROTH } from "../config.mjs";
import {
  CATEGORIES, PLACES, SIZES, auctionRefusal, commonsOf, lotOf, lotOrder, lotPrice, priceOr, rollStock, selling, suggestedCost
} from "../rules/auction.mjs";
import { TIERS, catalogueRow } from "../rules/loot.mjs";
import { tierForLevel } from "../rules/progression.mjs";
import { NOT_SOLD, mayRun, openHouse } from "../documents/auction.mjs";
import { auctionHouse } from "../settings.mjs";
import { coins, copperFrom } from "../helpers/coins.mjs";
import { rarityClass } from "../helpers/rarity.mjs";
import { loadLootData, rowItemData } from "./loot-generator.mjs";

const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

export class AzerothAuctionSetup extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "azeroth-auction-setup",
    classes: ["azeroth", "azeroth-roll-dialog", "azeroth-forge", "azeroth-generator", "azeroth-loot", "azeroth-auction-setup"],
    tag: "form",
    window: { title: "AZEROTH.Auction.Setup.Title", icon: "fa-solid fa-gavel", resizable: true },
    position: { width: 760, height: 820 },
    form: { handler: AzerothAuctionSetup.#onSubmit, submitOnChange: false, closeOnSubmit: false },
    actions: {
      auctionRoll: AzerothAuctionSetup.#onRoll,
      auctionReroll: AzerothAuctionSetup.#onReroll,
      auctionLock: AzerothAuctionSetup.#onLock,
      auctionDrop: AzerothAuctionSetup.#onDrop,
      auctionAdd: AzerothAuctionSetup.#onAdd,
      auctionCancel: AzerothAuctionSetup.#onCancel
    }
  };

  static PARTS = {
    body: { template: "systems/azeroth-rpg/templates/dialog/auction-setup.hbs", scrollable: [".azeroth-generator-pane"] }
  };

  /** @param {{random?: () => number}} [options]  The draw, handed in so a test can pin it. */
  constructor({ random = null, ...options } = {}) {
    super(options);
    this.#random = random ?? (() => CONFIG.Dice.randomUniform());
  }

  #random;
  #state = null;
  #pools = null;
  #busy = false;

  /** A copy of what the window holds, for the tests. */
  get state() {
    return this.#state ? foundry.utils.deepClone(this.#state) : null;
  }

  /** Merge a partial state, the way the batch drives the window. */
  async setState(partial = {}) {
    await this.#load();
    Object.assign(this.#state, foundry.utils.deepClone(partial));
    if (this.rendered) await this.render();
    return this.state;
  }

  async #load() {
    this.#pools ??= (await loadLootData()).pools;
    if (this.#state) return;
    const house = auctionHouse();
    const levels = game.actors.filter(a => a.isParty).map(a => a.system?.level ?? 1);
    this.#state = {
      place: house?.place ?? "alliance",
      tier: house?.tier ?? tierForLevel(levels.length ? Math.max(...levels) : 1),
      size: house?.size ?? SIZES[0],
      kinds: house?.kinds ?? [], epic: house?.epic ?? false, lots: []
    };
  }

  /* -------------------------------------------- */
  /*  Drawing                                      */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    await this.#load();
    const s = this.#state;
    const house = auctionHouse();
    const choices = (map, selected) => Object.entries(map).map(([value, label]) => ({ value, label: t(label), selected: String(value) === String(selected) }));
    const priceless = s.lots.filter(l => !priceOr(l.price)).length;
    const reasons = [
      ...(s.lots.length ? [] : [t("AZEROTH.Auction.Refuse.NoStock")]),
      ...(priceless ? [t("AZEROTH.Auction.Setup.Priceless", { n: priceless })] : []),
      ...(selling(house) ? [t("AZEROTH.Auction.Refuse.Selling")] : [])
    ];
    return Object.assign(context, {
      places: choices(AZEROTH.auctionPlaces, s.place),
      placeNote: t(PLACES[s.place].house ? "AZEROTH.Auction.Setup.HouseNote" : "AZEROTH.Auction.Setup.SellerNote"),
      tiers: TIERS.map(value => ({ value, selected: value === s.tier })),
      sizes: choices(AZEROTH.auctionSizes, s.size),
      kinds: CATEGORIES.map(key => ({ key, label: t(AZEROTH.auctionCategories[key]), checked: s.kinds.includes(key) })),
      epic: s.epic,
      lots: s.lots.map((lot, index) => ({ lot, index })).sort((a, b) => lotOrder(a.lot, b.lot)).map(({ lot, index }) => ({
        index, name: lot.name, img: lot.img, rarityClass: rarityClass(lot.rarity), locked: lot.locked,
        quantity: lot.quantity > 1 ? t("AZEROTH.Loot.Quantity", { n: lot.quantity }) : null,
        detail: `${t(AZEROTH.auctionCategories[lot.category])} \u00b7 ${t(AZEROTH.rarities[lot.rarity])}`,
        price: priceOr(lot.price) ? coins(lot.price) : "",
        priceLabel: t("AZEROTH.Auction.PriceOf", { name: lot.name }),
        noPrice: !priceOr(lot.price)
      })),
      line: t("AZEROTH.Auction.Setup.Running", { n: s.lots.length }),
      reasons,
      ok: !reasons.length && !this.#busy,
      openLabel: t(house ? "AZEROTH.Auction.Setup.Restock" : "AZEROTH.Auction.Setup.Open")
    });
  }

  /** @inheritDoc */
  _onRender(context, options) {
    super._onRender(context, options);
    for (const el of this.element.querySelectorAll("[data-auction]")) el.addEventListener("change", () => this.#onChange(el));
  }

  #onChange(el) {
    const s = this.#state;
    const what = el.dataset.auction;
    if (what === "place") s.place = el.value;
    else if (what === "tier") s.tier = Number(el.value);
    else if (what === "size") s.size = Number(el.value);
    else if (what === "epic") s.epic = el.checked;
    else if (what === "kind") s.kinds = CATEGORIES.filter(k => (k === el.value ? el.checked : s.kinds.includes(k)));
    else if (what === "price") {
      const lot = s.lots[Number(el.dataset.index)];
      if (lot) Object.assign(lot, { price: priceOr(copperFrom(el.value)), typed: true });
    }
    // A place charges its own rate, and a price the GM typed is the GM's.
    if (what === "place") for (const lot of s.lots) if (!lot.typed) lot.price = lotPrice({ ...lot, place: s.place });
    return this.render();
  }

  /* -------------------------------------------- */
  /*  The stock                                    */
  /* -------------------------------------------- */

  /** Draw the stock, keeping the locked lots. */
  async roll() {
    await this.#load();
    const s = this.#state;
    s.lots = rollStock({ pools: this.#pools, ...this.#dials(), size: s.size, locked: s.lots.filter(l => l.locked) });
    if (s.lots.length < s.size) ui.notifications?.warn(t("AZEROTH.Auction.Setup.Short", { n: s.lots.length }));
    if (this.rendered) await this.render();
    return this.state.lots;
  }

  #dials() {
    const { place, tier, kinds, epic } = this.#state;
    return { place, tier, kinds, epic, random: this.#random };
  }

  static async #onRoll() { return this.roll(); }

  static async #onReroll(event, target) {
    const s = this.#state;
    const index = Number(target.closest("[data-index]")?.dataset.index);
    const others = s.lots.filter((_, i) => i !== index);
    const drawn = rollStock({ pools: this.#pools, ...this.#dials(), size: others.length + 1, locked: others });
    if (drawn.length > others.length) s.lots[index] = drawn.at(-1);
    return this.render();
  }

  static async #onLock(event, target) {
    const lot = this.#state.lots[Number(target.closest("[data-index]")?.dataset.index)];
    if (lot) lot.locked = !lot.locked;
    return this.render();
  }

  static async #onDrop(event, target) {
    this.#state.lots.splice(Number(target.closest("[data-index]")?.dataset.index), 1);
    return this.render();
  }

  static async #onAdd() {
    return game.system.azeroth.browser.browse({
      category: "gear", pick: { title: t("AZEROTH.Auction.Setup.AddTitle"), onPick: doc => this.addItem(doc) }
    });
  }

  /** Put one thing out of the packs in the stock, or say in words why no auction sells it. */
  async addItem(doc) {
    await this.#load();
    const s = this.#state;
    const data = doc?.documentName === "Item" ? { ...doc.toObject(), uuid: doc.uuid } : null;
    const row = data && doc.pack ? catalogueRow(data) : null;
    const bad = row ? auctionRefusal(data, { epic: s.epic }) : "notAThing";
    if (bad) {
      ui.notifications?.warn(t(NOT_SOLD[bad], { name: doc?.name ?? "" }));
      return false;
    }
    // An Epic with no recorded base has no price to suggest: the row waits for the GM to type one.
    s.lots.push(lotOf({ ...row, price: suggestedCost(data, commonsOf(this.#pools)) }, { place: s.place, random: this.#random }));
    if (this.rendered) await this.render();
    return true;
  }

  /* -------------------------------------------- */
  /*  Opening                                      */
  /* -------------------------------------------- */

  /** Make the lots and open the house to the players. */
  async open() {
    await this.#load();
    const { place, tier, size, kinds, epic, lots } = this.#state;
    const made = await Promise.all(lots.map(lot => rowItemData(lot.row, { plain: true })));
    const lost = lots.filter((_, i) => !made[i].data);
    if (lost.length) {
      ui.notifications?.warn(t("AZEROTH.Auction.Setup.Changed", { names: lost.map(l => l.name).join(", ") }));
      return { ok: false };
    }
    const done = await openHouse({
      place, tier, size, kinds, epic,
      lots: lots.map(({ name, category, rarity, quantity, price }, i) => ({ name, category, rarity, quantity, price, data: made[i].data }))
    });
    if (done.ok) await this.close();
    return done;
  }

  static async #onSubmit() {
    if (this.#busy) return;
    this.#busy = true;
    try { await this.open(); } finally {
      this.#busy = false;
      if (this.rendered) await this.render();
    }
  }

  static async #onCancel() { return this.close(); }
}

/** The GM's window, raised where it already stands. */
export function openAuctionSetup() {
  if (!mayRun()) return null;
  const standing = foundry.applications.instances.get("azeroth-auction-setup");
  return (standing ?? new AzerothAuctionSetup()).render({ force: true });
}
