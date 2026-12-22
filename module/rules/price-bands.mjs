/**
 * **TWO PRICE BANDS: ONE FOR WHAT IS USED UP, ONE FOR EVERYTHING ELSE** (08 §4; D-2550; the lead:
 * *"epic consumables and food should have their own cost band, separate from equipment. This is
 * because they are limited use items and would be purchased much more often"*, then *x2 / x4 / x8*
 * over the Common-equivalent price, for all three rarities).
 *
 * 08 §4 prints two tables. The first, config's `RARITY_PRICE_MULTIPLIER` (x5, x25, x100), prices arms,
 * armor and every other thing; the second, `CONSUMABLE_PRICE_MULTIPLIER` (x2, x4, x8), prices
 * a consumable, a food or a drink. `isConsumableGood` is the ONE reading of which is which, and every
 * reader of a multiplier that can meet a consumable asks `priceMultiplierFor` (`affixes.mjs#priceFor`,
 * so the Forge, a craft at the bench and the loot generator) or `priceBandFor` (`loot.mjs#inPriceBand`).
 *
 * WHAT COUNTS: every item on an 08 §12 shelf (Restoratives, Elixirs, Utility draughts, Poisons,
 * Bandages and dressings, Remedies, Food and drink, Special provisions and utility consumables, the
 * Witch hunter's brews), §13's Explosives and Stones and oils, and §20's Epic consumables that a button
 * uses (the flasks, the Free Action, Invulnerability and Restorative Potions, Thistle Tea). A food or a
 * drink is one wherever it was made (`system.provision`, `provisions.mjs#PROVISION_KINDS`), so a dish
 * the GM's Forge or a hand-made document carries counts with no section. §14's Manuals take a Use and
 * are not consumed in this sense, and an Epic shot under §20's same heading is a weapon: both are
 * equipment. No Foundry imports (CLAUDE.md §3).
 */

import { AZEROTH } from "../config.mjs";
import { hasUse, usableShelf } from "./consumables.mjs";
import { PROVISION_KINDS } from "./provisions.mjs";

/** 08 §12, every shelf. */
const SECTION_TWELVE = /^12\b/;
/** 08 §20: its consumables are the ones a button uses; its worn things and Augments are not. */
const SECTION_TWENTY = /^20\b/;
/** 08 §14's Manuals: a book `usableShelf` gives a Use to, and never a consumable. */
const MANUALS = /· Manuals$/;

/**
 * **WHETHER AN ITEM TAKES 08 §4's CONSUMABLE MULTIPLIER** (D-2550): a gear item that is a food or a
 * drink, or sits on an 08 §12 shelf, or on a shelf `consumables.mjs#usableShelf` gives a Use to other
 * than §14's Manuals (§13's Explosives and Stones and oils), or in §20 with a Use. Weapons, armor and
 * every other gear are equipment.
 *
 * @param {{type?: string, system?: object}} item  a document, an index entry or plain data
 * @returns {boolean}
 */
export function isConsumableGood(item) {
  if (!item || item.type !== "gear") return false;
  const sys = item.system ?? {};
  if (typeof sys.provision === "string" && PROVISION_KINDS.includes(sys.provision)) return true;
  const section = String(sys.source?.section ?? "").trim();
  if (!section) return false;
  if (SECTION_TWELVE.test(section)) return true;
  if (SECTION_TWENTY.test(section)) return hasUse(sys.use);
  return usableShelf(section) && !MANUALS.test(section);
}

/**
 * The multiplier table an item takes: the consumable one for a consumable, a food or a drink, the
 * equipment one for everything else (08 §4).
 *
 * @param {{type?: string, system?: object}} item
 * @returns {Record<string, number|null>}
 */
export function priceMultipliersFor(item) {
  return isConsumableGood(item) ? AZEROTH.CONSUMABLE_PRICE_MULTIPLIER : AZEROTH.RARITY_PRICE_MULTIPLIER;
}

/**
 * The multiplier an item takes at a rarity, or null where 08 §4 prices none (a Legendary, or a rarity
 * the table does not name).
 *
 * @param {{type?: string, system?: object}} item
 * @param {string} rarity
 * @returns {number|null}
 */
export function priceMultiplierFor(item, rarity) {
  const m = priceMultipliersFor(item)[rarity];
  return m === null || m === undefined ? null : m;
}

/**
 * 08 §4's usual bands in copper, `[low, high]` with `null` for *and up*. Guidance, not a rule: the
 * multiplier is what is charged. The equipment band is the first table's (*usually 1 to 30 silver*,
 * *40 to 90*, *2 gold and up*); the consumable band is the second's (*usually 30 copper to 15
 * silver*, *60 copper to 30 silver*, *3 silver to 5 gold*), which holds every named consumable and
 * provision the chapter prints at its rarity. The Vitest reads both off the chapter.
 */
export const EQUIPMENT_PRICE_BAND = Object.freeze({
  common: Object.freeze([0, null]), uncommon: Object.freeze([100, 3000]),
  rare: Object.freeze([4000, 9000]), epic: Object.freeze([20000, null])
});
export const CONSUMABLE_PRICE_BAND = Object.freeze({
  common: Object.freeze([0, null]), uncommon: Object.freeze([30, 1500]),
  rare: Object.freeze([60, 3000]), epic: Object.freeze([300, 50000])
});

/**
 * The usual band an item's price falls in at a rarity: the consumable band for a consumable, the
 * equipment band for anything else, `[0, null]` for a rarity neither names.
 *
 * @param {{type?: string, system?: object}} item
 * @param {string} rarity
 * @returns {readonly [number, number|null]}
 */
export function priceBandFor(item, rarity) {
  const table = isConsumableGood(item) ? CONSUMABLE_PRICE_BAND : EQUIPMENT_PRICE_BAND;
  return table[rarity] ?? [0, null];
}
