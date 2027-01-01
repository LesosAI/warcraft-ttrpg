/**
 * **MAKE A RECIPE** (0.23.0; the lead: *"make sure to build a way to create a new recipe item that can be linked to
 * existing compendium or custom items made and held in items via the forge"*). The GM picks what the recipe makes,
 * the profession and tier that make it, and the materials; the window makes the recipe item, in the world or in a
 * character's bags. `rules/recipe-maker.mjs` is the law and the summary prints every reason it refuses.
 *
 * Doors: the Item directory's footer, and the Forge's own button, which opens this on the item being forged. GM only.
 */

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

import { AZEROTH } from "../config.mjs";
import { makerVerdict, productRefusal, recipeItem, recipePrice, suggestReagents, suggestTier, suggestTrade } from "../rules/recipe-maker.mjs";
import { CRAFTED_TYPES } from "../rules/recipes.mjs";
import { professionMaterials } from "../dice/profession-workflows.mjs";
import { coins, copperFrom } from "../helpers/coins.mjs";
import { rarityClass } from "../helpers/rarity.mjs";
import { bindPickers } from "./picker.mjs";

const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));
const TIERS = [1, 2, 3, 4];

export class AzerothRecipeMaker extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "azeroth-recipe-maker",
    classes: ["azeroth", "azeroth-roll-dialog", "azeroth-forge", "azeroth-generator", "azeroth-recipe-maker"],
    tag: "form",
    window: { title: "AZEROTH.RecipeMaker.Title", icon: "fa-solid fa-scroll", resizable: true },
    position: { width: 640, height: 760 },
    form: { handler: AzerothRecipeMaker.#onSubmit, submitOnChange: false, closeOnSubmit: false },
    actions: {
      recipeBrowse: AzerothRecipeMaker.#onBrowse,
      recipePick: AzerothRecipeMaker.#onPick,
      recipeClear: AzerothRecipeMaker.#onClear,
      recipeAddReagent: AzerothRecipeMaker.#onAddReagent,
      recipeRemoveReagent: AzerothRecipeMaker.#onRemoveReagent,
      recipeSuggest: AzerothRecipeMaker.#onSuggest,
      recipeCancel: AzerothRecipeMaker.#onCancel
    }
  };

  static PARTS = {
    body: { template: "systems/azeroth-rpg/templates/dialog/recipe-maker.hbs", scrollable: [".azeroth-generator-pane", ".azeroth-picker-list"] }
  };

  /** `{uuid, data}` of what the recipe makes. */
  #product = null;
  #materials = null;
  #busy = false;
  #state = { trade: "", tier: 1, reagents: [], cost: null, give: "", itemSearch: "", reagentSearch: "" };

  /** A copy of what the window holds, for the tests. */
  get state() {
    return { ...foundry.utils.deepClone(this.#state), product: this.#product ? { uuid: this.#product.uuid, name: this.#product.data.name } : null };
  }

  async #load() {
    this.#materials ??= await professionMaterials();
  }

  /* -------------------------------------------- */
  /*  What it makes                                */
  /* -------------------------------------------- */

  /** Every weapon, suit and piece of gear in the world and on a character, for the in-window list. */
  #owned() {
    const row = (item, where) => ({ uuid: item.uuid, name: item.name, img: item.img, where, rarityClass: rarityClass(item.system.rarity), search: `${item.name} ${where}`.toLowerCase() });
    const ok = item => CRAFTED_TYPES.includes(item.type) && !productRefusal(item);
    return [
      ...game.items.filter(ok).map(i => row(i, t("AZEROTH.RecipeMaker.InWorld"))),
      ...game.actors.filter(a => a.type === "character").flatMap(a => a.items.filter(ok).map(i => row(i, t("AZEROTH.RecipeMaker.HeldBy", { name: a.name }))))
    ].sort((a, b) => a.name.localeCompare(b.name) || a.where.localeCompare(b.where));
  }

  /**
   * Take an item as what the recipe makes, and open the rest of the window on what it suggests.
   *
   * @param {Item} doc  a pack's, the world's or a character's
   * @returns {Promise<boolean>}
   */
  async setProduct(doc) {
    await this.#load();
    const data = doc?.documentName === "Item" ? doc.toObject() : null;
    const bad = productRefusal(data);
    if (bad) {
      ui.notifications?.warn(t(`AZEROTH.RecipeMaker.Refuse.${bad}`, { name: doc?.name ?? "" }));
      return false;
    }
    this.#product = { uuid: doc.uuid, data };
    const trade = suggestTrade(data);
    const tier = suggestTier(data, trade);
    Object.assign(this.#state, { trade, tier, reagents: suggestReagents(data, { trade, tier, materials: this.#materials }), cost: null });
    if (this.rendered) await this.render();
    return true;
  }

  /** Take a dropped item, whatever it was dragged from. */
  async #onDropItem(event) {
    event.preventDefault();
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if (data?.type !== "Item" || !data.uuid) return;
    await this.setProduct(await fromUuid(data.uuid));
  }

  /* -------------------------------------------- */
  /*  Drawing                                      */
  /* -------------------------------------------- */

  #verdict() {
    const s = this.#state;
    return makerVerdict({ product: this.#product?.data ?? null, uuid: this.#product?.uuid ?? null, trade: s.trade, tier: s.tier, reagents: s.reagents, materials: this.#materials });
  }

  #suggestedCost() {
    return recipePrice({ tier: this.#state.tier, rarity: this.#product?.data.system?.rarity ?? "common", trade: this.#state.trade });
  }

  /** Two codes are notes the window prints and lets by; every other is a refusal. */
  static #NOTES = Object.freeze({ knownAlready: "AZEROTH.RecipeMaker.Note.knownAlready", level: "AZEROTH.RecipeMaker.Note.level" });

  #words({ code, rarity, ...params }) {
    const material = code === "unknownMaterial" ? { name: this.#materials[params.name]?.name ?? params.name } : {};
    return t(AzerothRecipeMaker.#NOTES[code] ?? `AZEROTH.RecipeMaker.Refuse.${code}`, {
      name: "", ...params, ...material, rarity: rarity ? t(AZEROTH.rarities[rarity] ?? rarity) : ""
    });
  }

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    await this.#load();
    const s = this.#state;
    const product = this.#product;
    const verdict = this.#verdict();
    const suggested = this.#suggestedCost();
    return Object.assign(context, {
      product: product ? {
        name: product.data.name, img: product.data.img, rarityClass: rarityClass(product.data.system?.rarity),
        detail: `${t(`TYPES.Item.${product.data.type}`)} \u00b7 ${t(AZEROTH.rarities[product.data.system?.rarity ?? "common"])}`,
        copied: !product.uuid.startsWith("Compendium.azeroth-rpg.")
      } : null,
      owned: product ? [] : this.#owned(),
      itemSearch: s.itemSearch, reagentSearch: s.reagentSearch,
      trades: [{ value: "", label: "\u2014", selected: !s.trade }, ...Object.entries(AZEROTH.professions).map(([value, label]) => ({ value, label: t(label), selected: value === s.trade }))],
      tiers: TIERS.map(value => ({ value, selected: value === s.tier })),
      reagents: s.reagents.map((r, index) => ({
        index, count: r.count, name: this.#materials[r.identifier]?.name ?? r.identifier, img: this.#materials[r.identifier]?.img ?? null,
        countLabel: t("AZEROTH.RecipeMaker.CountOf", { name: this.#materials[r.identifier]?.name ?? r.identifier })
      })),
      materials: Object.entries(this.#materials).filter(([, m]) => m.family).map(([id, m]) => ({ id, name: m.name, img: m.img, search: m.name.toLowerCase() }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      cost: s.cost === null ? "" : coins(s.cost), costHint: coins(suggested),
      givers: [{ value: "", label: t("AZEROTH.RecipeMaker.ToWorld"), selected: !s.give },
        ...game.actors.filter(a => a.type === "character").map(a => ({ value: a.id, label: a.name, selected: a.id === s.give })).sort((a, b) => a.label.localeCompare(b.label))],
      reasons: product || s.trade ? verdict.refusals.map(r => this.#words(r)) : [t("AZEROTH.RecipeMaker.Refuse.noProduct")],
      notes: verdict.ok ? verdict.notes.map(n => this.#words(n)) : [],
      ok: verdict.ok && !this.#busy
    });
  }

  /** @inheritDoc */
  _onRender(context, options) {
    super._onRender(context, options);
    for (const el of this.element.querySelectorAll("[data-recipe]")) el.addEventListener("change", () => this.#onChange(el));
    for (const el of this.element.querySelectorAll("input[data-picker]")) {
      el.addEventListener("input", () => { this.#state[el.dataset.picker === "products" ? "itemSearch" : "reagentSearch"] = el.value; });
    }
    bindPickers(this.element);
    const zone = this.element.querySelector("[data-recipe-drop]");
    zone?.addEventListener("dragover", event => event.preventDefault());
    zone?.addEventListener("drop", event => this.#onDropItem(event));
  }

  #onChange(el) {
    const s = this.#state;
    const what = el.dataset.recipe;
    const suggest = () => {
      if (this.#product) s.reagents = suggestReagents(this.#product.data, { trade: s.trade, tier: s.tier, materials: this.#materials });
    };
    if (what === "trade") {
      s.trade = el.value;
      if (this.#product && s.trade) s.tier = suggestTier(this.#product.data, s.trade);
      suggest();
    }
    else if (what === "tier") s.tier = Number(el.value);
    else if (what === "give") s.give = el.value;
    else if (what === "cost") s.cost = el.value.trim() ? copperFrom(el.value) : null;
    else if (what === "count") {
      const line = s.reagents[Number(el.dataset.index)];
      if (line) line.count = Math.max(1, Math.trunc(Number(el.value)) || 1);
    }
    return this.render();
  }

  /* -------------------------------------------- */
  /*  The buttons                                  */
  /* -------------------------------------------- */

  static async #onBrowse(event, target) {
    return game.system.azeroth.browser.browse({
      category: target.dataset.category, pick: { title: t("AZEROTH.RecipeMaker.BrowseTitle"), onPick: doc => this.setProduct(doc) }
    });
  }

  static async #onPick(event, target) { return this.setProduct(await fromUuid(target.dataset.uuid)); }

  static async #onClear() {
    this.#product = null;
    Object.assign(this.#state, { trade: "", tier: 1, reagents: [], cost: null, itemSearch: "" });
    return this.render();
  }

  static async #onAddReagent(event, target) {
    const s = this.#state;
    const identifier = target.dataset.identifier;
    const held = s.reagents.find(r => r.identifier === identifier);
    if (held) held.count += 1;
    else s.reagents.push({ identifier, count: 1 });
    s.reagentSearch = "";
    return this.render();
  }

  static async #onRemoveReagent(event, target) {
    this.#state.reagents.splice(Number(target.closest("[data-index]")?.dataset.index), 1);
    return this.render();
  }

  static async #onSuggest() {
    const s = this.#state;
    if (this.#product) s.reagents = suggestReagents(this.#product.data, { trade: s.trade, tier: s.tier, materials: this.#materials });
    if (!s.reagents.length) ui.notifications?.info(t("AZEROTH.RecipeMaker.ByHand"));
    return this.render();
  }

  static async #onCancel() { return this.close(); }

  static async #onSubmit() {
    if (this.#busy) return;
    this.#busy = true;
    try { await this.apply(); } finally {
      this.#busy = false;
      if (this.rendered) await this.render();
    }
  }

  /**
   * Make the recipe. Driven by the button, and by the batch with a partial state.
   *
   * @param {{product?: Item, trade?: string, tier?: number, reagents?: object[], cost?: number|null, give?: string}} [partial]
   * @returns {Promise<Item|null>}
   */
  async apply({ product = null, ...partial } = {}) {
    if (!game.user?.isGM) return null;
    await this.#load();
    if (product && !(await this.setProduct(product))) return null;
    Object.assign(this.#state, foundry.utils.deepClone(partial));
    const s = this.#state;
    const actor = s.give ? game.actors.get(s.give) ?? null : null;
    if (s.give && !actor) return null;
    const data = this.#product ? recipeItem({
      product: this.#product.data, uuid: this.#product.uuid, trade: s.trade, tier: s.tier, reagents: s.reagents,
      materials: this.#materials, cost: s.cost, id: foundry.utils.randomID()
    }) : null;
    if (!data) {
      const [first] = this.#product ? this.#verdict().refusals : [{ code: "noProduct" }];
      ui.notifications?.warn(this.#words(first));
      return null;
    }
    const made = actor
      ? (await actor.createEmbeddedDocuments("Item", [data]))[0] ?? null
      : await getDocumentClass("Item").create(data);
    // A full bag is refused in the bags' own words.
    if (!made) return null;
    ui.notifications?.info(t(actor ? "AZEROTH.RecipeMaker.Given" : "AZEROTH.RecipeMaker.Made", { name: made.name, who: actor?.name ?? "" }));
    return made;
  }
}

/** The GM's window, raised where it already stands, on an item where one is named. */
export async function openRecipeMaker(item = null) {
  if (!game.user?.isGM) return null;
  const app = foundry.applications.instances.get("azeroth-recipe-maker") ?? new AzerothRecipeMaker();
  if (item) await app.setProduct(item);
  return app.render({ force: true });
}

/* -------------------------------------------- */
/*  The Item directory's door                    */
/* -------------------------------------------- */

/** Marks our button so a re-render does not stack a second one. */
export const RECIPE_BUTTON_CLASS = "azeroth-new-recipe";

/** Put the button in the Item directory's footer, for a GM. No `data-action`, as `browser-button.mjs` says. */
export function addRecipeButton(element) {
  const footer = game.user?.isGM ? element?.querySelector("footer.directory-footer") : null;
  if (!footer || footer.querySelector(`.${RECIPE_BUTTON_CLASS}`)) return false;
  const button = document.createElement("button");
  button.type = "button";
  button.classList.add(RECIPE_BUTTON_CLASS);
  button.innerHTML = `<i class="fa-solid fa-scroll" inert></i><span>${t("AZEROTH.RecipeMaker.New")}</span>`;
  button.addEventListener("click", () => openRecipeMaker());
  footer.prepend(button);
  return true;
}

export function registerRecipeButton() {
  Hooks.on("renderItemDirectory", (app, element) => addRecipeButton(element));
}
