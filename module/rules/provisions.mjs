/**
 * What a Short Rest eats and drinks (05 §16, 08 §12; D-733). Pure, no Foundry
 * imports (CLAUDE.md §3).
 *
 * The lead, 2026-09-19: **a Short Rest needs a food or a drink item; food
 * restores the Health, drink restores the Mana.** Rest alone restores neither.
 *
 * 08 §12's *Food and drink* shelf publishes three tables and the pack could
 * not tell them apart: every row carried `use.kind: "none"` and the same
 * `source.section`, so nothing on a meal said it was a meal. The one place the
 * distinction exists is the table's own **first header cell** (D-405's
 * category) — `Meal`, `Provision`, `Drink` — which the gear parser already
 * holds, so `provisionFor` reads it there and `GearData.provision` stores the
 * answer exactly as `slot` stores §11's Slot column.
 *
 * **A food gives Health and a drink gives Mana by its price and its quality** (08 §12, *What a
 * provision restores*; D-2177, D-2546: the rarity moves the row, a drink's Mana included), and a
 * food's quality multiplies the Constitution modifier (D-2178):
 * `restoresOf` and `foodQualityOf` read them, and `restPicks` hands them to `rest.mjs#shortRest`.
 * The food's own recipe tier (O-702, D-2004, `foodTier`) is retired.
 *
 * Three kinds rather than two, because *Hot meal at an inn* and *Feast, for
 * six* give **Health equal to your tier again** on the rest they feed: one
 * enum keeps the item sheet to one select, the browser to one facet, and a
 * GM's hand-made stew to one pick.
 *
 * **The Waterskin is not a drink** (the lead's decision 3): only the Drink
 * table is drink, and the waterskin is a container with charges (D-671).
 */

import { AZEROTH } from "../config.mjs";

/**
 * The kinds 08 §12's shelf holds. `null` is everything else carried.
 *
 * **AND BLOOD** (02 §5's San'layn, 08 §12's fourth table; D-1141). A San'layn rests on a unit of
 * blood in place of food and drink, and a **Blood vial** is one unit. It is a kind of its own -
 * never food and never drink - so a Human's rest window never offers one and a San'layn's offers
 * nothing else.
 */
export const PROVISION_KINDS = Object.freeze(["food", "hotMeal", "drink", "blood", "foodAndDrink"]);

/**
 * The kinds that feed a rest. A hot meal is food that gives the tier again.
 *
 * **AND A DISH THAT COUNTS AS BOTH** (08 §12's *Counts as food and as drink for
 * a Short Rest*: Smoked Sagefish, Sagefish Delight, the Feast's soup; D-1963):
 * `foodAndDrink` is one pick that is the rest's food AND its drink.
 */
export const FOOD_KINDS = Object.freeze(["food", "hotMeal", "foodAndDrink"]);

/** The kinds that are drunk at a rest. */
export const DRINK_KINDS = Object.freeze(["drink", "foodAndDrink"]);

/** Whether this kind is eaten. */
export function isFood(kind) {
  return FOOD_KINDS.includes(kind);
}

/** Whether this kind is drunk. */
export function isDrink(kind) {
  return DRINK_KINDS.includes(kind);
}

/** Whether this kind is blood (a Blood vial: 1 unit, D-1141). */
export function isBlood(kind) {
  return kind === "blood";
}

/** Whether eating this adds the tier a second time (08 §12's Rule line). */
export function tierAgain(kind) {
  return kind === "hotMeal";
}

/** The trade that cooks: 03's Wilderness Survival (D-1919). Its food and drink may be made above Common (D-2178, D-2546). */
export const FOOD_TRADE = "wilderness-survival";

/* -------------------------------------------- */
/*  What a provision restores (08 §12; D-2177)   */
/* -------------------------------------------- */

/**
 * **08 §12's *What a provision restores***, as rows 0 to 8: a food's Health and a drink's Mana by the
 * item's COMMON price, in copper, *up to* each row's price (`upTo: null` is *More*), then moved down
 * the rows its quality gives (`QUALITY_ROWS`; D-2546). Rows 6 to 8 are `qualityOnly`: 08 prints
 * *Quality only* in their price cell, and **a price alone never reaches them**, so a Common provision
 * stays on rows 0 to 5. The Vitest reads the table off the chapter. **This retired a food's own
 * recipe tier as a Health source** (O-702, D-2004, `foodTier`): the price carries what the tier used
 * to, and a bought food gets it too.
 */
export const PROVISION_RESTORES = Object.freeze([
  Object.freeze({ upTo: 5, health: 1, mana: 1, qualityOnly: false }),
  Object.freeze({ upTo: 15, health: 2, mana: 2, qualityOnly: false }),
  Object.freeze({ upTo: 40, health: 3, mana: 3, qualityOnly: false }),
  Object.freeze({ upTo: 80, health: 5, mana: 4, qualityOnly: false }),
  Object.freeze({ upTo: 150, health: 7, mana: 5, qualityOnly: false }),
  Object.freeze({ upTo: null, health: 9, mana: 6, qualityOnly: false }),
  Object.freeze({ upTo: null, health: 11, mana: 7, qualityOnly: true }),
  Object.freeze({ upTo: null, health: 13, mana: 8, qualityOnly: true }),
  Object.freeze({ upTo: null, health: 15, mana: 9, qualityOnly: true })
]);

/**
 * **EACH ROW PAST THE TABLE'S LAST** (08 §12: *each row past 8 adds 2 Health or 1 Mana*; MY READING
 * R1 of the plan, recorded in D-2546): without it a 5s item already sits on the last priced row and
 * its quality would do nothing for it.
 */
export const PAST_TABLE = Object.freeze({ health: 2, mana: 1 });

/**
 * **08 §12's Quality table** (D-2546; the lead: *"Uncommon is 1 row down the price table, Rare 3
 * rows, Epic stops raising the number and carries a rider"*): how many rows a provision's rarity
 * moves it down the restoration table. The Vitest reads it off the chapter. Epic's rider is the
 * named entry's own and is never read here.
 */
export const QUALITY_ROWS = Object.freeze({ common: 0, uncommon: 1, rare: 3, epic: 3 });

/**
 * The rows a rarity moves a provision down. **A Legendary keeps Epic's 3** (MY READING: 08 §12's
 * table stops at Epic, and *Epic stops raising the number*; a Legendary provision exists only by the
 * GM's Forge, D-2188). Anything unknown is Common's 0.
 *
 * @param {string} [rarity]
 * @returns {number}
 */
export function qualityRows(rarity = "common") {
  if (rarity === "legendary") return QUALITY_ROWS.epic;
  return QUALITY_ROWS[rarity] ?? QUALITY_ROWS.common;
}

/** The kinds that read the table's Health: a food, and a dish that counts as both. **Never a hot meal**:
 * 08 §12 gives a hot meal or a feast *your tier again in place of its Health from this table*. */
export const TABLE_HEALTH_KINDS = Object.freeze(["food", "foodAndDrink"]);

/**
 * **08 §12's Constitution table** (D-2178; the lead: *".5, x1, x1.5 etc"*): what a food's rarity
 * multiplies the Constitution modifier by on the Short Rest it feeds. Read off the chapter by
 * the Vitest. A drink takes no Constitution term; its quality moves its row (`QUALITY_ROWS`, D-2546).
 */
export const QUALITY_MULTIPLIER = Object.freeze({ common: 0.5, uncommon: 1, rare: 1.5, epic: 2, legendary: 2.5 });

/** The multiplier a rarity gives a food; anything unknown is Common's. */
export function qualityMultiplier(rarity) {
  return QUALITY_MULTIPLIER[rarity] ?? QUALITY_MULTIPLIER.common;
}

/**
 * **THE CONSTITUTION TERM A FOOD GIVES** (08 §12: *A food's quality multiplies your Constitution
 * modifier ... Round the result down. A negative modifier counts once, whatever the quality*).
 * With no multiplier - the NPC rest, the blood rest, a character who needs no food - the
 * modifier counts once, as it always did.
 *
 * @param {number} conMod
 * @param {number|null} [multiplier]
 * @returns {number}
 */
export function conTerm(conMod, multiplier = null) {
  const mod = Math.trunc(Number(conMod)) || 0;
  const m = Number(multiplier);
  if (multiplier === null || multiplier === undefined || !Number.isFinite(m) || mod < 0) return mod;
  return Math.floor(mod * m);
}

/**
 * **THE PRICE THE TABLE READS IS THE COMMON PRICE** (the plan's B): a dish made Rare costs 4
 * times its Common price (08 §4's multiplier for a consumable or food, D-2550:
 * config's `CONSUMABLE_PRICE_MULTIPLIER`, x2, x4, x8, never arms' x5, x25, x100), and reading that
 * price would count its quality twice - once in the band and again in the multiplier. So the
 * consumable multiplier is stripped, exactly once. A Legendary is not priced (08 §4), so its price is
 * past every row (`Infinity`, the *More* row); any other missing price is null and reads nothing.
 *
 * @param {number|null} cost      the stored price, in copper
 * @param {string} [rarity]
 * @param {Record<string, number|null>} [multipliers]  08 §4's consumable multiplier
 * @returns {number|null}
 */
export function commonPrice(cost, rarity = "common", multipliers = AZEROTH.CONSUMABLE_PRICE_MULTIPLIER) {
  if (rarity === "legendary") return Infinity;
  const n = Number(cost);
  if (cost === null || cost === undefined || cost === "" || !Number.isFinite(n) || n < 0) return null;
  const m = Number(multipliers?.[rarity] ?? 1) || 1;
  return n / m;
}

/**
 * The row index a Common price reads, 0 to 5, or null where there is no price to read. **Never a
 * `qualityOnly` row**: a price alone stops at *More*.
 */
export function restoreRowIndex(price) {
  if (price === null || price === undefined || price === "" || Number.isNaN(Number(price))) return null;
  const n = Number(price);
  const at = PROVISION_RESTORES.findIndex(r => !r.qualityOnly && (r.upTo === null || n <= r.upTo));
  return at === -1 ? null : at;
}

/**
 * The row at an index, past the table's last by `PAST_TABLE` a step (D-2546, R1); null for none.
 *
 * @param {number|null} index
 * @returns {{health: number, mana: number}|null}
 */
export function rowAt(index) {
  if (index === null || index === undefined || !Number.isInteger(index) || index < 0) return null;
  const last = PROVISION_RESTORES.length - 1;
  if (index <= last) return PROVISION_RESTORES[index];
  const past = index - last;
  const end = PROVISION_RESTORES[last];
  return { upTo: null, health: end.health + PAST_TABLE.health * past, mana: end.mana + PAST_TABLE.mana * past, qualityOnly: true };
}

/** The table's row for a Common price at a quality, or null where there is no price to read. */
export function restoreRow(price, rarity = "common") {
  const at = restoreRowIndex(price);
  return at === null ? null : rowAt(at + qualityRows(rarity));
}

/**
 * **WHAT A FOOD OR A DRINK RESTORES, BY ITS COMMON PRICE AND ITS QUALITY** (08 §12, *What a
 * provision restores*; D-2177, D-2546): `{health, mana}`. The price reads a row, the rarity moves it
 * down the rows the Quality table gives, and a drink's Mana moves with it (R3). A food gives the
 * row's Health, a drink its Mana, a dish that counts as both gives both, and a hot meal, a Blood
 * vial and anything that is not a provision give 0. **A Common provision never leaves rows 0 to 5.**
 *
 * @param {number|null} costCopper  the item's COMMON price (`commonPrice`), never the price at its rarity
 * @param {string|null} kind        `system.provision`
 * @param {string} [rarity]         the item's rarity, its quality; Common where absent
 * @returns {{health: number, mana: number}}
 */
export function restoresFor(costCopper, kind, rarity = "common") {
  const row = restoreRow(costCopper, rarity);
  if (!row) return { health: 0, mana: 0 };
  return {
    health: TABLE_HEALTH_KINDS.includes(kind) ? row.health : 0,
    mana: DRINK_KINDS.includes(kind) ? row.mana : 0
  };
}

/**
 * **THE GM'S OVERRIDE, CLEANED FOR `migrateData`** (the plan's B; the lead: *"configurable through
 * the forge menu"*): `system.restore {health, mana}`, each a whole number from 0 or null (*read
 * off the price*). **Only the keys that are there** (D-671, CLAUDE.md §15): a partial update
 * naming one half leaves the other alone.
 *
 * @param {*} raw
 * @returns {{health?: number|null, mana?: number|null}}
 */
export function cleanRestore(raw) {
  if (!raw || typeof raw !== "object") return { health: null, mana: null };
  const one = v => {
    if (v === null || v === undefined || v === "") return null;
    const n = Math.trunc(Number(v));
    return Number.isFinite(n) && n >= 0 ? Math.min(n, RESTORE_MAX) : null;
  };
  const out = {};
  if ("health" in raw) out.health = one(raw.health);
  if ("mana" in raw) out.mana = one(raw.mana);
  return out;
}

/** The largest restoration the override takes: the schema's ceiling and the Forge's. */
export const RESTORE_MAX = 99;

/**
 * **WHAT THIS ITEM RESTORES, DERIVED** (CLAUDE.md §4): the override's own number where the Forge set
 * one, else 08 §12's table over the Common price, moved down the rows its rarity gives (D-2546).
 * `GearData#prepareDerivedData` stamps it on `system.restores`; nothing stores it. **The GM's
 * override still wins**, field by field (D-2187).
 *
 * `quality` is the rarity the rows are read at, the item's own where absent: the Forge asks what a
 * base WOULD restore at the rarity it is setting (`forge.mjs#provisionOf`), while the Common price is
 * always stripped at the rarity the stored cost was priced at, so a quality is never counted twice.
 *
 * @param {{provision?: string|null, cost?: number|null, rarity?: string, restore?: {health?: number|null, mana?: number|null}|null}} system
 * @param {string} [quality]
 * @returns {{health: number, mana: number}}
 */
export function derivedRestores(system = {}, quality = undefined) {
  const priced = system?.rarity ?? "common";
  const law = restoresFor(commonPrice(system?.cost, priced), system?.provision ?? null, quality ?? priced);
  const own = system?.restore ?? null;
  const pick = (v, fallback) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? fallback : Math.max(0, Math.trunc(Number(v))));
  return { health: pick(own?.health, law.health), mana: pick(own?.mana, law.mana) };
}

/**
 * **WHAT AN ITEM RESTORES**, the one reader the rest door and the window ask: the prepared
 * `system.restores` where the model derived it, else the same law over the stored data (a pack
 * source, a plain snapshot). `{health: 0, mana: 0}` for anything that is not gear.
 *
 * @param {{type?: string, system?: object}} item
 * @returns {{health: number, mana: number}}
 */
export function restoresOf(item) {
  if (!item || item.type !== "gear") return { health: 0, mana: 0 };
  const prepared = item.system?.restores;
  if (prepared && Number.isFinite(prepared.health) && Number.isFinite(prepared.mana)) return { health: prepared.health, mana: prepared.mana };
  return derivedRestores(item.system ?? {});
}

/**
 * **A FOOD'S QUALITY, AS THE REST READS IT** (D-2178): its rarity's multiplier, for anything eaten;
 * null for anything that is not food, so the rest keeps the plain modifier.
 *
 * @param {{type?: string, system?: object}} item
 * @returns {number|null}
 */
export function foodQualityOf(item) {
  if (!item || item.type !== "gear" || !FOOD_KINDS.includes(item.system?.provision ?? null)) return null;
  return qualityMultiplier(item.system?.rarity ?? "common");
}

/** Whether this kind is a food or a drink, the two 08 §18 lets Wilderness Survival make above Common. Never blood. */
export function isFoodOrDrink(kind) {
  return isFood(kind) || isDrink(kind);
}

/**
 * **WHETHER A PROVISION TAKES A QUALITY AT THE BENCH** (08 §18: *A food or a drink Wilderness
 * Survival makes may be made Uncommon, Rare or Epic*; D-2178, D-2546): a food, a hot meal, a dish
 * that counts as both or a drink whose craft stamp (or one of its `alt` stamps) is Wilderness
 * Survival's. **A drink takes one too** (MY READING R3, reversing D-2178's *Quality changes no
 * Mana*): its quality moves its row. Read by `recipes.mjs#forgeable` and `#takesAffixes`; it is no
 * affix and no budget. A Blood vial is never one.
 *
 * @param {{type?: string, system?: object}} item
 */
export function qualityProvision(item) {
  if (!item || item.type !== "gear" || !isFoodOrDrink(item.system?.provision ?? null)) return false;
  const craft = item.system?.craft;
  const stamps = craft && typeof craft === "object" ? [craft, ...(Array.isArray(craft.alt) ? craft.alt : [])] : [];
  return stamps.some(s => s && s.trade === FOOD_TRADE);
}

/**
 * The old name, kept as an alias until nothing reads it (the plan's D). It answers
 * `qualityProvision`, so a drink takes a quality through it too.
 *
 * @deprecated use `qualityProvision`
 */
export const qualityFood = qualityProvision;

/**
 * The shelf 08 §12 files food and drink on, as `folder.at(-1)` gives it.
 *
 * **The shelf is the GATE and the category is the answer.** The three header
 * cells are unique in 08 today, but a future `Drink` table somewhere else in
 * the chapter would otherwise be stamped as a provision; reading the shelf
 * first is what keeps this rule to the one shelf that carries it.
 */
export const PROVISION_SHELF = "Food and drink";

/**
 * The first header cell of each of §12's food tables (D-405's category).
 * **`Cooked food`** is Wilderness Survival's (D-1919, D-1940): food that makes
 * the eater Well Fed, which the Use descriptor carries (`use.wellFed`).
 */
export const FOOD_CATEGORIES = Object.freeze(["Meal", "Provision", "Cooked food"]);

/** 08 §12's two clauses that make a food a drink as well, or a drink alone (D-1963). */
export const COUNTS_AS_BOTH = /counts as food and as drink for a Short Rest/i;
export const COUNTS_AS_DRINK = /counts as drink for a Short Rest/i;
const DRINK_CATEGORIES = Object.freeze(["Drink"]);
/** 08 §12's fourth table, `| Blood | Effect | Cost |` (D-1141). Inside the same shelf gate. */
export const BLOOD_CATEGORIES = Object.freeze(["Blood"]);

/**
 * The Effect run that marks a hot meal (08 §12, after D-733's rewrite).
 *
 * Anchored at the start and open at the end, so *Health equal to your tier
 * again, for all six* on the Feast matches the same rule. **The name is never
 * read**: an inn's stew and a feast are the same mechanic and a third entry
 * with the same Effect would be stamped without touching this module.
 */
export const TIER_AGAIN_EFFECT = /^Health equal to your tier again\b/;

/**
 * Which provision a catalogue row is, or null.
 *
 * @param {object} o
 * @param {string} o.shelf     the last folder part — `folder.at(-1)`
 * @param {string} o.category  the table's first header cell (D-405)
 * @param {string|null} o.effect  the row's `**Effect.**` run, where it has one
 * @returns {"food"|"hotMeal"|"drink"|null}
 */
export function provisionFor({ shelf = "", category = "", effect = null } = {}) {
  if (String(shelf ?? "").trim() !== PROVISION_SHELF) return null;
  const cell = String(category ?? "").trim();
  if (FOOD_CATEGORIES.includes(cell)) {
    const said = String(effect ?? "").trim();
    if (TIER_AGAIN_EFFECT.test(said)) return "hotMeal";
    // A dish that counts as food AND drink is one pick for both (D-1963), and a
    // cooked tea that counts as drink alone is a drink.
    if (COUNTS_AS_BOTH.test(said)) return "foodAndDrink";
    if (COUNTS_AS_DRINK.test(said)) return "drink";
    return "food";
  }
  if (DRINK_CATEGORIES.includes(cell)) return "drink";
  if (BLOOD_CATEGORIES.includes(cell)) return "blood";
  return null;
}

/**
 * A stored kind outside the vocabulary is nulled, never refused.
 *
 * `choiceField` is `blank: false`, so an empty select would fail validation and
 * a document that fails validation is invisible to a world migration
 * (CLAUDE.md §15). The CALLER guards on the key being present, because
 * `migrateData` runs over partial update data too and a guard that writes
 * unconditionally empties the field on every update that does not name it
 * (D-671). This is `worn.mjs#cleanSlot`'s shape exactly.
 */
export function cleanProvision(kind) {
  return PROVISION_KINDS.includes(kind) ? kind : null;
}

/**
 * Whether an owned item may be eaten or drunk at a rest.
 *
 * @param {{type?: string, system?: object}} item
 * @param {string|string[]} [want]  the kind or kinds the pick has to be
 */
export function isProvision(item, want = PROVISION_KINDS) {
  if (!item || item.type !== "gear") return false;
  const kinds = Array.isArray(want) ? want : [want];
  const kind = item.system?.provision ?? null;
  if (!kinds.includes(kind)) return false;
  return (item.system?.quantity ?? 1) > 0;
}

/**
 * What the rest window offers, out of everything the character is carrying.
 *
 * **What is in a container counts** (D-671): Foundry has no item inside an
 * item, so a ration in a backpack is still an owned item naming its container
 * and is listed exactly like a loose one. Nothing is filtered on `equipped`
 * either — a meal is not worn.
 *
 * **Sorted by name**, because an embedded collection's order is not stable
 * across a re-sync and the two selects would otherwise swap rows between
 * renders (CLAUDE.md §15). The id breaks a tie so two of one thing keep a
 * fixed order.
 *
 * @param {Iterable<{id?: string, name?: string, type?: string, system?: object}>} items
 * @returns {{food: object[], drink: object[], blood: object[]}} rows of `{itemId, name, quantity, kind}`
 *   - and the Blood vials carried, which only a San'layn's window draws (D-1141)
 */
export function provisionOptions(items = []) {
  const all = [...(items ?? [])].filter(Boolean);
  const rows = matches => all
    .filter(item => isProvision(item) && matches(item.system?.provision ?? null))
    .map(item => ({
      itemId: item.id ?? null,
      name: String(item.name ?? ""),
      quantity: Math.trunc(Number(item.system?.quantity ?? 1)) || 0,
      kind: item.system?.provision ?? null
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || String(a.itemId).localeCompare(String(b.itemId)));
  return { food: rows(isFood), drink: rows(isDrink), blood: rows(isBlood) };
}

/**
 * The three flags `rules/rest.mjs#shortRest` takes, from what was picked.
 *
 * The defaults WITHHOLD there, so a caller that forgets the picks restores
 * nothing rather than everything; this is the one place that turns a pick into
 * a grant.
 *
 * **AND WHAT THE PICKS RESTORE** (08 §12, *What a provision restores*; D-2177, D-2178):
 * `foodHealth` is the eaten food's Health (`restoresOf(item).health`), passed through only where
 * the pick is a food that is not a hot meal, because a hot meal or a Feast gives the eater's tier
 * again IN PLACE of it; `foodQuality` is the food's multiplier (`foodQualityOf`), kept for a hot
 * meal too (the plan: *still takes the quality term*) and null where nothing was eaten;
 * `drinkMana` is the drink's Mana, passed only where something is drunk. Every one withholds.
 *
 * @param {{foodKind?: string|null, hasDrink?: boolean, foodHealth?: number, foodQuality?: number|null, drinkMana?: number}} o
 * @returns {{eats: boolean, drinks: boolean, tierAgain: boolean, foodHealth: number, foodQuality: number|null, drinkMana: number}}
 */
export function restPicks({ foodKind = null, hasDrink = false, foodHealth = 0, foodQuality = null, drinkMana = 0 } = {}) {
  const eats = isFood(foodKind);
  const again = eats && tierAgain(foodKind);
  const whole = v => Math.max(0, Math.trunc(Number(v)) || 0);
  // A dish that counts as food and as drink is the rest's drink as well (D-1963).
  const drinks = Boolean(hasDrink) || isDrink(foodKind);
  const q = Number(foodQuality);
  return {
    eats,
    drinks,
    tierAgain: again,
    foodHealth: eats && !again && TABLE_HEALTH_KINDS.includes(foodKind) ? whole(foodHealth) : 0,
    foodQuality: eats && foodQuality !== null && foodQuality !== undefined && Number.isFinite(q) ? q : null,
    drinkMana: drinks ? whole(drinkMana) : 0
  };
}

/**
 * **WHAT A SHORT REST MARKS OFF: ONE OF EACH THING PICKED, AND ONE DISH ONCE** (the final review's
 * M1). A dish that counts as food and as drink (`foodAndDrink`) may be named as the food AND as the
 * drink, and it is one dish that feeds both (D-1963): marking it off twice spent two where one fed
 * the rest, and at a quantity of 1 the second delete named a document already gone. The two picks
 * are the same thing where they are the same object or carry the same id.
 *
 * @template T
 * @param {T|null} eaten
 * @param {T|null} drunk
 * @returns {T[]} the distinct things to mark off, the food first
 */
export function restSpends(eaten, drunk) {
  const out = [];
  for (const item of [eaten, drunk]) {
    if (!item) continue;
    const id = item.id ?? null;
    if (out.some(seen => seen === item || (id !== null && seen.id === id))) continue;
    out.push(item);
  }
  return out;
}

/**
 * **THE DRINK THE REST WINDOW PRESELECTS** (the final review's M1). A drink is preselected for a
 * character who holds Mana, or who carries no food to rest on (D-733's rule), and never the dish
 * already preselected as the food: a dish that counts as food and as drink is the drink too, so
 * nothing more is preselected beside it, and a second row of the same item would spend it twice.
 *
 * @param {{food?: object[], drink?: object[], hasMana?: boolean}} o  `provisionOptions` rows
 * @returns {string|null} the drink row's `itemId`, or null for *Nothing*
 */
export function drinkPreselect({ food = [], drink = [], hasMana = false } = {}) {
  if (!hasMana && food.length) return null;
  const eaten = food[0] ?? null;
  if (eaten && isDrink(eaten.kind)) return null;
  return drink.find(row => !eaten || row.itemId !== eaten.itemId)?.itemId ?? null;
}
