/**
 * **RECIPES THAT ARE FOUND, BOUGHT AND LEARNED** (08 §18's *Recipes*; 0.23.0). Pure, no Foundry imports.
 *
 * A recipe is a gear item named *Recipe: X* that carries `system.recipe {key, trade, tier, uuid, name, img, type,
 * data, reagents}`. Using it teaches the reader what it makes and uses it up. What a character has learned is the
 * list at `flags.azeroth-rpg.recipesKnown`, one row a recipe, in the same shape less nothing: a row holds all it
 * needs, so the recipe item, the GM's original and the compendium it came from may all be gone.
 *
 * Two kinds of product:
 * - **the book's** (`data` null, no reagents of its own): the pack item at `uuid`, which carries `craft.learned`.
 *   Its key is `trade:type:identifier`, so the pack item and the row find each other.
 * - **the GM's**, made at the Forge (`data` a whole copy, or a uuid with the recipe's own reagents): the recipe's
 *   stamp is laid over the product's, and the sheet and the doors name it `recipe:<key>`.
 */

import { PROFESSION_BY_ID, clampTier, rungFor } from "./professions.mjs";
import { CRAFTED_TYPES, craftsOf } from "./recipes.mjs";

/** The actor flag the learned recipes stand on: a list, written whole. */
export const RECIPES_KNOWN_FLAG = "recipesKnown";

/** How a learned recipe of the GM's own is named where the book's is named by uuid. */
export const LEARNED_REF = "recipe:";

/** Whether an item is one of 08 §18's *Learned designs*: made from a recipe and no other way, so never found and never sold. */
export const isLearnedDesign = item => /^18\b.*Learned designs$/.test(String(item?.system?.source?.section ?? ""));

/** The name a recipe item takes. */
export const recipeName = product => `Recipe: ${String(product ?? "").trim()}`;

const text = v => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Reagent lines made valid: a named material and a whole count of at least 1. */
export function reagentLines(list) {
  return (Array.isArray(list) ? list : [])
    .filter(r => r && typeof r.identifier === "string" && r.identifier)
    .map(r => ({ identifier: r.identifier, count: Math.max(1, Math.trunc(Number(r.count)) || 1) }));
}

/** The key the book's own product is known by. */
export function productKey(trade, item) {
  const id = text(item?.system?.identifier);
  return trade && item?.type && id ? `${trade}:${item.type}:${id}` : null;
}

/**
 * A stored `recipe` made valid, ONLY where each key is present (CLAUDE.md §15). A recipe that is no object is none.
 * Mutates and returns `source`.
 */
export function cleanRecipe(source) {
  if (!source || typeof source !== "object" || !("recipe" in source)) return source;
  const r = source.recipe;
  if (!r || typeof r !== "object") { source.recipe = null; return source; }
  if ("trade" in r && !PROFESSION_BY_ID[r.trade]) r.trade = null;
  if ("tier" in r) r.tier = clampTier(r.tier);
  for (const k of ["key", "uuid", "name", "img"]) if (k in r) r[k] = text(r[k]);
  if ("type" in r && !CRAFTED_TYPES.includes(r.type)) r.type = null;
  if ("data" in r && (!r.data || typeof r.data !== "object")) r.data = null;
  if ("reagents" in r) r.reagents = reagentLines(r.reagents);
  return source;
}

/** What a recipe item teaches, whole, or null where it teaches nothing. */
export function recipeOf(item) {
  const r = item?.type === "gear" ? item.system?.recipe : null;
  return readRow(r);
}

/** One row, read closed: a trade, a key, a kind of product and somewhere to find it. */
function readRow(r) {
  if (!r || typeof r !== "object" || !PROFESSION_BY_ID[r.trade] || !text(r.key) || !CRAFTED_TYPES.includes(r.type)) return null;
  const data = r.data && typeof r.data === "object" && CRAFTED_TYPES.includes(r.data.type) ? r.data : null;
  if (!data && !text(r.uuid)) return null;
  return {
    key: text(r.key), trade: r.trade, tier: clampTier(r.tier), uuid: text(r.uuid), name: text(r.name) ?? text(data?.name) ?? "",
    img: text(r.img) ?? text(data?.img), type: r.type, data, reagents: reagentLines(r.reagents)
  };
}

/** Whether an item is a recipe somebody can read. */
export const isRecipe = item => recipeOf(item) !== null;

/** What a character has learned: the flag's rows, each read closed, one a key. */
export function knownRecipes(stored) {
  const out = [];
  for (const row of Array.isArray(stored) ? stored : []) {
    const r = readRow(row);
    if (r && !out.some(o => o.key === r.key)) out.push(r);
  }
  return out;
}

/** The keys learned, as a set. */
export const knownKeys = stored => new Set(knownRecipes(stored).map(r => r.key));

/** Whether a row is the GM's own (named by `recipe:<key>`) rather than the book's (named by its uuid). */
export const isCustomRow = row => Boolean(row) && (row.data !== null || row.reagents.length > 0);

/**
 * **WHETHER THIS TRADE MUST LEARN THIS ITEM FIRST, AND HAS NOT** (08 §18): the item's stamp for the trade says
 * `learned` and no row names it. An item a trade makes without learning is never barred.
 *
 * @param {string} trade
 * @param {object} item            a document, an index entry or plain data
 * @param {Set<string>} known      `knownKeys`
 */
export function unlearned(trade, item, known = new Set()) {
  const stamp = craftsOf(item).find(s => s.trade === trade);
  if (stamp?.learned !== true) return false;
  return !known.has(item.learnedKey ?? productKey(trade, item));
}

/**
 * **WHY THIS READER MAY NOT LEARN THIS RECIPE**, judged before anything is spent, or null: a creature keeps no
 * recipes; the recipe is another profession's; its tier is above the reader's; the reader knows it already.
 */
export function learnRefusal({ recipe = null, known = new Set(), profession = null, tier = 1, character = true } = {}) {
  if (!recipe) return { reason: "recipeEmpty" };
  if (character !== true) return { reason: "recipeNotCharacter" };
  if (known.has(recipe.key)) return { reason: "recipeKnown" };
  if (recipe.trade !== profession) return { reason: "recipeTrade", trade: recipe.trade };
  if (recipe.tier > clampTier(tier)) return { reason: "recipeTier", tier: recipe.tier, level: rungFor(recipe.tier).minLevel };
  return null;
}

/** The learned list with one more on it, sorted by key so two writes never disagree on the order. */
export function withLearned(stored, recipe) {
  const rows = knownRecipes(stored).filter(r => r.key !== recipe.key);
  return [...rows, recipe].sort((a, b) => a.key.localeCompare(b.key));
}

/** The learned list with one taken off it. */
export const withoutLearned = (stored, key) => knownRecipes(stored).filter(r => r.key !== key);

/** The reference a craft names a GM's recipe by, and the key it names, or null. */
export const learnedRef = key => `${LEARNED_REF}${key}`;
export const learnedRefKey = ref => (typeof ref === "string" && ref.startsWith(LEARNED_REF) ? ref.slice(LEARNED_REF.length) || null : null);

/**
 * **WHAT A GM's RECIPE MAKES, AS A CRAFT READS A RECIPE**: the product, with the recipe's own trade, tier and
 * reagents as its ONE stamp, and the reference the project keeps. `product` is the row's stored copy, or the
 * document its uuid found.
 *
 * @param {object} row        a `knownRecipes` row
 * @param {object} [product]  plain item data
 * @returns {{uuid: string, source: string|null, learnedKey: string, name: string, type: string, img: string, system: object, flags: object, effects: object[]}|null}
 */
export function learnedBase(row, product = row?.data) {
  if (!row || !product || !CRAFTED_TYPES.includes(product.type)) return null;
  const system = structuredClone(product.system ?? {});
  system.craft = { trade: row.trade, tier: row.tier, reagents: reagentLines(row.reagents), family: null, sundry: null, learned: true, alt: [] };
  if ("quantity" in system) system.quantity = 1;
  return {
    uuid: learnedRef(row.key), source: row.uuid, learnedKey: row.key,
    name: product.name ?? row.name, type: product.type, img: product.img ?? row.img, system, flags: structuredClone(product.flags ?? {}),
    effects: structuredClone(product.effects ?? [])
  };
}
