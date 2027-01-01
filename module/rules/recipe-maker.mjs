/**
 * **THE GM WRITES A RECIPE FOR ANYTHING** (08 §18: *A GM may write a recipe for anything else*; 13's *Recipes*;
 * 0.23.0). Pure, no Foundry imports. The window is `applications/recipe-maker.mjs`; what is learned and made from a
 * recipe is `learned-recipes.mjs` and the profession doors, which read the item this module builds.
 *
 * The product is any weapon, suit or piece of gear: a pack's, the world's, or one a character holds. A pack item of
 * this system is named by its uuid. Everything else is COPIED into the recipe, whole, so the recipe still works when
 * the original is changed, deleted or hidden from the player who learned it.
 */

import { emptyUse } from "./consumables.mjs";
import { ENCHANTER_FLAG } from "./enchanter-signatures.mjs";
import { PROFESSION_BY_ID, clampTier, rungFor } from "./professions.mjs";
import { FOOD_TRADE, isFoodOrDrink } from "./provisions.mjs";
import { CRAFTED_TYPES, CRAFTABLE_RARITIES, TRADE_DERIVE, craftOf, deriveReagents, mergeReagents, rarityTier } from "./recipes.mjs";
import { productKey, reagentLines, recipeName } from "./learned-recipes.mjs";
import { isServiceEntry } from "./services.mjs";
import { RECIPE_PAGE } from "./recipe-pages.mjs";
import { isBrew } from "./slots.mjs";
import { isUnarmed } from "./unarmed.mjs";

const SCOPE = "azeroth-rpg";

const PAGE_DIR = "systems/azeroth-rpg/assets/art/items";

/** Our own flags that are part of what an item IS. Every other one says what has happened to the original. */
export const PRODUCT_FLAGS = Object.freeze([
  "grants", "barding", "base", "classic", "medallion", "shotRider", "specialEquipment", "spellpowerPoints", "wardPoints",
  "generated", ENCHANTER_FLAG
]);

/** What a recipe costs by its tier, in copper, as 08 §18's tables print it. */
export const RECIPE_PRICE = Object.freeze({ 1: 400, 2: 1000, 3: 2500, 4: 6000 });
const RARITY_SHARE = Object.freeze({ common: 1, uncommon: 1, rare: 1.5, epic: 2 });

/** A recipe's price: its tier's, half as much again for a Rare, twice for an Epic, and half of that for Wilderness Survival. */
export function recipePrice({ tier = 1, rarity = "common", trade = null } = {}) {
  return Math.round(RECIPE_PRICE[clampTier(tier)] * (RARITY_SHARE[rarity] ?? 1) * (trade === FOOD_TRADE ? 0.5 : 1));
}

/** Whether a uuid names one of this system's own pack items, which every client can read. */
export const isBookUuid = uuid => /^Compendium\.azeroth-rpg\./.test(String(uuid ?? ""));

/**
 * The product as a recipe keeps it: a whole copy of the item, one of it, new, and out of every bag. Its name, its
 * effects, its Signature and its custom numbers all stay.
 *
 * @param {object} data  `Item#toObject()`
 * @returns {object|null}
 */
export function productData(data) {
  if (!data || !CRAFTED_TYPES.includes(data.type)) return null;
  const copy = structuredClone({ name: data.name, type: data.type, img: data.img ?? null, system: data.system ?? {}, effects: data.effects ?? [], flags: data.flags ?? {} });
  const sys = copy.system;
  if (sys.quantity !== undefined && sys.quantity !== null) sys.quantity = 1;
  for (const key of ["equipped", "nocked"]) if (sys[key] === true) sys[key] = false;
  for (const key of ["container", "well"]) if (key in sys) sys[key] = null;
  const uses = sys.signatureEffect?.use?.uses;
  if (Number.isFinite(uses?.max) && uses.max > 0) uses.value = uses.max;
  const own = copy.flags[SCOPE] ?? null;
  if (own) copy.flags[SCOPE] = Object.fromEntries(Object.entries(own).filter(([key]) => PRODUCT_FLAGS.includes(key)));
  for (const effect of copy.effects) for (const key of ["_id", "_stats", "origin", "start"]) delete effect[key];
  return copy;
}

/* -------------------------------------------- */
/*  What the window opens on                     */
/* -------------------------------------------- */

/** 08 §18: the launchers Engineering builds, and the shot for them; Leatherworking makes every other. */
const ENGINE = /crossbow|firearm/i;
const SUIT_TRADE = Object.freeze({ none: "tailoring", cloth: "tailoring", leather: "leatherworking", studded: "leatherworking" });
const SLOT_TRADE = Object.freeze({ neck: "enchanting", finger: "enchanting", trinket: "enchanting", back: "tailoring", shoulder: "tailoring", clothing: "tailoring", tabard: "tailoring" });

/** The profession an item looks like the work of: its own stamp's, a food's Wilderness Survival, else by its kind. */
export function suggestTrade(item) {
  const sys = item?.system ?? {};
  if (isFoodOrDrink(sys.provision ?? null)) return FOOD_TRADE;
  const stamp = craftOf(item);
  if (stamp) return stamp.trade;
  if (item?.type === "armor") return sys.shield ? "blacksmithing" : SUIT_TRADE[sys.category] ?? "blacksmithing";
  if (item?.type === "weapon") {
    if (!sys.launcher && !(sys.fits ?? []).length) return "blacksmithing";
    return ENGINE.test(`${sys.launcher ?? ""} ${(sys.fits ?? []).join(" ")}`) ? "engineering" : "leatherworking";
  }
  const section = String(sys.source?.section ?? "");
  if (/· (Devices|Explosives)$/.test(section)) return "engineering";
  if (sys.slot) return SLOT_TRADE[sys.slot] ?? "leatherworking";
  return ["elixir", "draught", "restore", "poison"].includes(sys.use?.kind) ? "alchemy" : "blacksmithing";
}

const stamped = (item, trade) => {
  const stamp = craftOf(item, trade);
  return stamp?.trade === trade ? stamp : null;
};

/** The item read as this profession's work at this tier, which is what the rarity's floor is asked of. */
const asCraft = (item, trade, tier = 1) => ({ ...item, system: { ...(item?.system ?? {}), craft: { trade, tier, reagents: [] } } });

/** The lowest tier a recipe for this item may stand at: its rarity's (08 §18), an Epic food or drink at 3. Null for a Legendary. */
export function tierFloor(item, trade) {
  return rarityTier(item?.system?.rarity ?? "common", asCraft(item, trade), trade) ?? null;
}

/** The tier the window opens on: the item's own stamp's where the profession makes it, never below its rarity's floor. */
export function suggestTier(item, trade) {
  return Math.max(stamped(item, trade)?.tier ?? 1, tierFloor(item, trade) ?? 1);
}

/**
 * The materials the window opens on: the item's own where its stamp names them, else the profession's ladder at the
 * tier for half the price. **A food is picked by hand**: the book prices no ladder of meat and fish.
 */
export function suggestReagents(item, { trade, tier, materials = {} } = {}) {
  const own = stamped(item, trade);
  if (own?.reagents.length) return reagentLines(own.reagents);
  if (isFoodOrDrink(item?.system?.provision ?? null)) return [];
  const derive = TRADE_DERIVE[trade];
  if (!derive) return [];
  return deriveReagents({
    price: item?.system?.cost, tier, materials,
    family: own?.family ?? derive.family, sundry: own?.family ? own.sundry : (own?.sundry ?? derive.sundry)
  });
}

/* -------------------------------------------- */
/*  The judgement                                */
/* -------------------------------------------- */

/** Why no recipe can make this thing, as a code, or null. Asked the moment it is picked. */
export function productRefusal(item) {
  if (!item) return "noProduct";
  const flags = item.flags?.[SCOPE] ?? {};
  if (!CRAFTED_TYPES.includes(item.type) || flags.affix || isServiceEntry(item) || isUnarmed(item) || isBrew(item)) return "notMade";
  if (item.system?.recipe) return "isRecipe";
  if (!CRAFTABLE_RARITIES.includes(item.system?.rarity ?? "common")) return "legendary";
  return null;
}

/**
 * **WHAT STOPS THIS RECIPE, AND WHAT THE GM SHOULD KNOW OF IT.** `refusals` and `notes` are `{code, ...params}`.
 *
 * @param {{product?: object|null, uuid?: string|null, trade?: string|null, tier?: number, reagents?: object[], materials?: object}} o
 *   `uuid` where the product was picked: a GM's own item keeps the stamp of the book item it was copied from, and is
 *   not what the profession makes already
 */
export function makerVerdict({ product = null, uuid = null, trade = null, tier = 1, reagents = [], materials = {} } = {}) {
  const refusals = [];
  const notes = [];
  const bad = productRefusal(product);
  if (bad) refusals.push({ code: bad, name: product?.name ?? "" });
  if (!PROFESSION_BY_ID[trade]) refusals.push({ code: "noTrade" });
  if (!bad && PROFESSION_BY_ID[trade]) {
    const floor = tierFloor(product, trade);
    if (floor && clampTier(tier) < floor) refusals.push({ code: "tierLow", tier: floor, rarity: product.system?.rarity ?? "common" });
    const own = stamped(product, trade);
    if (own && !own.learned && (!uuid || isBookUuid(uuid))) notes.push({ code: "knownAlready", name: product.name, tier: own.tier });
  }
  const lines = mergeReagents(reagentLines(reagents));
  if (!lines.length) refusals.push({ code: "noReagents" });
  for (const line of lines) if (!materials[line.identifier]) refusals.push({ code: "unknownMaterial", name: line.identifier });
  notes.push({ code: "level", tier: clampTier(tier), level: rungFor(clampTier(tier)).minLevel });
  return { ok: refusals.length === 0, refusals, notes, reagents: lines };
}

/* -------------------------------------------- */
/*  The item                                     */
/* -------------------------------------------- */

const same = (a, b) => JSON.stringify(mergeReagents(a)) === JSON.stringify(mergeReagents(b));

/**
 * The `system.recipe` row. Where the GM picked one of the book's own learned products for its own profession, tier and
 * materials, it is the book's recipe, so learning either copy is learning both. Anything else is the GM's own, keyed
 * by `id`.
 */
export function recipeRow({ product, uuid = null, trade, tier, reagents, id }) {
  const own = stamped(product, trade);
  const common = { trade, tier: clampTier(tier), name: product.name, img: product.img ?? null, type: product.type };
  if (isBookUuid(uuid)) {
    if (own?.learned && own.tier === clampTier(tier) && same(own.reagents, reagents)) {
      return { key: productKey(trade, product), ...common, uuid, data: null, reagents: [] };
    }
    return { key: `custom-${id}`, ...common, uuid, data: null, reagents: reagentLines(reagents) };
  }
  return { key: `custom-${id}`, ...common, uuid: uuid ?? null, data: productData(product), reagents: reagentLines(reagents) };
}

const escape = text => String(text ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[c]);

/**
 * The recipe as an item, ready to create. Judged first: a refused recipe is null.
 *
 * @param {object} o
 * @param {object} o.product      the whole item data
 * @param {string|null} o.uuid    where it came from
 * @param {string} o.trade
 * @param {number} o.tier
 * @param {object[]} o.reagents   `{identifier, count}`
 * @param {object} o.materials    `profession-door.mjs#materialsFrom`
 * @param {number|null} [o.cost]  copper, or null for the table's own price
 * @param {string} o.id           a fresh id for the GM's own key
 */
export function recipeItem({ product, uuid = null, trade, tier, reagents, materials = {}, cost = null, id }) {
  const verdict = makerVerdict({ product, trade, tier, reagents, materials });
  if (!verdict.ok || !id) return null;
  const t = clampTier(tier);
  const rarity = product.system?.rarity ?? "common";
  const row = recipeRow({ product, uuid, trade, tier: t, reagents: verdict.reagents, id });
  const named = row.data ? `<strong>${escape(product.name)}</strong>` : `@UUID[${uuid}]{${product.name}}`;
  const list = verdict.reagents.map(r => `${r.count} ${materials[r.identifier].name ?? r.identifier}`).join(", ");
  return {
    name: recipeName(product.name), type: "gear", img: `${PAGE_DIR}/${RECIPE_PAGE[trade]}.png`,
    system: {
      description: `<p>Teaches ${named}. Reading it uses it up.</p>`
        + `<p><strong>Profession.</strong> ${PROFESSION_BY_ID[trade].name}, tier ${t}</p>`
        + `<p><strong>Materials.</strong> ${escape(list)}</p>`,
      rarity, budget: 0, cost: Number.isFinite(cost) && cost !== null ? Math.max(0, Math.trunc(cost)) : recipePrice({ tier: t, rarity, trade }),
      quantity: 1, use: { ...emptyUse(), kind: "recipe" }, recipe: row
    }
  };
}
