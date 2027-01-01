/**
 * The loot generator's law (D-666, 2026-09-06). Pure, no Foundry imports
 * (CLAUDE.md §3).
 *
 * THE BOOK PUBLISHES NO LOOT TABLE AND THAT IS DELIBERATE. D-552 is locked:
 * *treasure is provenance, not quantity; no items-per-arc rate exists
 * anywhere and none was invented.* 13 §8 owns where a thing came from and
 * who wants it back. So every number below is THE TOOL'S, shown to the GM
 * as a dial and labelled as such in the window - never printed as a rule of
 * the chapter. What the book does own, this reads rather than restates:
 *
 * - **The ceiling is the tier's**, from D1 §4.6's *Quality* column. It
 *   budgets +0 / +1 / +2 / +3 Damage Rating across tiers 1 to 4, and at 08
 *   §4's two points a Rating that is a spend of 0 / 2 / 4 / 6 - Common,
 *   Rare, Epic, and past Epic. Tier 1 admits Uncommon because a one-point
 *   affix (an attribute, Fortitude) buys no Rating at all.
 * - **The leaning is the scenario's**, from 08 §3's availability bands:
 *   what is found in a place resembles what its band sells, one rung up
 *   because it is taken rather than bought. Wilderness is a Village,
 *   Outpost a Town, Dungeon a City and its commissions, and a Site (12 §8:
 *   *nobody lives here; something is here*) or a Boss is 08 §3's *Nowhere*,
 *   where Epic and Legendary are *taken off something, dug out of
 *   somewhere*.
 * - **Legality is 08 §4 to §6 and it is not re-implemented here.** Every
 *   affixed row goes through `rules/forge.mjs#plan`, so a row the chapter
 *   refuses never reaches the window.
 * - **The purse is 08 §2's wage.** Twelve copper is a day of unskilled
 *   labour, and 13 §8 asks the GM to work a purse out in days before
 *   handing it over. So the dial IS days, and the coin follows.
 *
 * A Legendary is never rolled: 08 §20 makes it one in the world, and that
 * is a decision at the table rather than a draw.
 *
 * **THE CLASSIC FINDS ARE DRAWN TOO** (D-702, the lead: *the Loot Generator
 * needs to have the Classic Items we created added to the relevant dungeons
 * loot table when selected; items that do not belong to a dungeon, add them
 * to the other loot tables*). D-685 put 1,772 of them in the weapons, armor
 * and gear packs and **every one was excluded from every pool in silence**,
 * because `kindOf` read a leading section NUMBER and a find's section is
 * `Classic · <Zone>`. They are a third pool, `found`, beside the book's own
 * `fixed`, and `findsFor` is the one place the scoping lives: a dungeon
 * named draws that dungeon's, and no dungeon named draws the whole tier's.
 * That is the lead's second sentence and it needs no second rule.
 *
 * **A DUNGEON IS THE WHOLE DUNGEON, AND A BOSS IS ONE BOSS** (D-703, the
 * lead: *Dungeon should be loot from the entire dungeon, not just the last
 * boss. The boss scenario should have a sub menu where the specific boss is
 * selected*). The draw was already the whole dungeon and the LABEL was what
 * said otherwise: 14 §14 gives each of its 41 dungeons exactly one Boss, the
 * select was built off those rows, and every option read `<dungeon> · <its one
 * Boss>` — so Naxxramas' 436 finds read as Kel'Thuzad's 36. The dungeon pool is
 * unchanged and `findsFor` gained a third, narrower rung for a boss named off
 * the CLASSIC record, which holds 269 of them where the book holds 41.
 * `foldAtPlace` is the other half: a named place's own contents are a better
 * authority on what it drops than the scenario's generic weights.
 *
 * **A find prefers a base whose forged price lands in its rarity's own
 * band** (08 §4: an Uncommon usually 1 to 30 silver, a Rare 40 to 90, an
 * Epic 2 gold and up). The multiplier is the rule and the band is what it
 * usually comes to, so the band cannot be enforced - but a roller that
 * ignores it makes an Uncommon half-plate at 120 silver as readily as an
 * Uncommon dagger at 12, and the first reads as a fortune paid for nothing
 * (the lead, 2026-09-06). The chapter's own exemption is honoured: **armor
 * runs above the band**, so a suit is judged by the band's floor alone.
 *
 * Randomness is injected. `random()` returns [0, 1); Vitest passes a seeded
 * one and the window passes `CONFIG.Dice.randomUniform`, so a Quench test
 * pins it the way it pins a die.
 */

import { AZEROTH } from "../config.mjs";
import { gadgetByKey, GADGET_UUID_PREFIX, isGadgetEntry } from "./gadgets.mjs";
import { canGoOn, priceFor } from "./affixes.mjs";
// 08 §4's two usual bands, equipment's and a consumable's (D-2550).
import { CONSUMABLE_PRICE_BAND, EQUIPMENT_PRICE_BAND, priceBandFor } from "./price-bands.mjs";
import { ZONES, zoneWings } from "./classic-tables.mjs";
import { affixCost, bandFor, build, plan } from "./forge.mjs";
// A Whispering find names a creature type drawn with the row (D-2533).
import { resolveAffixTypes } from "./typed-traits.mjs";
import { tierForLevel } from "./progression.mjs";
// An unarmed strike is never a find (the San'layn and Sovereign plan, C15, B.12 finding 10; D-1162).
import { isUnarmed } from "./unarmed.mjs";
import { isLearnedDesign } from "./learned-recipes.mjs";

/** The five scenarios (D-666), keyed as `config.mjs` names them. */
export const SCENARIOS = Object.freeze(["wilderness", "site", "outpost", "dungeon", "boss"]);
export const TIERS = Object.freeze([1, 2, 3, 4]);
export const RARITIES = Object.freeze(["common", "uncommon", "rare", "epic"]);

/** 08 §2, D-422: a day of unskilled labour, in copper. */
export const DAY_WAGE = 12;

/** The rarity a tier reaches, from D1 §4.6's Quality column read at 08 §4's rate. */
export const CEILING = Object.freeze({ 1: "uncommon", 2: "rare", 3: "epic", 4: "epic" });

/** How many tries `rollRow` gives a rarity before it falls back to a Common row. */
const TRIES = 8;

/**
 * THE NAMED SHARE, AT UNCOMMON, IS HALF THE DIAL. The dial (default 50%) says
 * how many Rare and Epic rows are one of the book's named things, which are a
 * dozen or two each against a forged rung of hundreds. The named Uncommon is
 * seven trade kits, and at the full dial they were 12% of every tier 1 row and
 * about two rolls in five (measured over 3,000 rolls); at half they are about
 * one roll in five at tier 1 and one in seven at a deeper tier, which keeps the
 * Common / Fine / Superior / Masterwork ladder in order in an ordinary dungeon
 * (Fine more often than Superior; a Boss leans to Rare, so there it is the
 * other way) without a kit in every chest. The GM's dial still rules: 100% is
 * half of Uncommon noncombat rows, 0% is none.
 */
export const UNCOMMON_NAMED = 0.5;

/**
 * The scenario's leaning, before the tier folds it (08 §3's bands). Weights
 * are per cent and sum to 100; `count` is the number of finds; `combat` and
 * `named` are shares in [0, 1]; `days` is the purse at tier 1.
 */
export const LEANING = Object.freeze({
  wilderness: { weights: { common: 85, uncommon: 15, rare: 0, epic: 0 }, count: [1, 2], combat: 0.3, named: 0.5, days: 2 },
  site: { weights: { common: 60, uncommon: 25, rare: 12, epic: 3 }, count: [2, 3], combat: 0.4, named: 0.5, days: 5 },
  outpost: { weights: { common: 70, uncommon: 25, rare: 5, epic: 0 }, count: [2, 4], combat: 0.6, named: 0.5, days: 10 },
  dungeon: { weights: { common: 50, uncommon: 30, rare: 15, epic: 5 }, count: [3, 5], combat: 0.5, named: 0.5, days: 20 },
  boss: { weights: { common: 20, uncommon: 30, rare: 35, epic: 15 }, count: [3, 4], combat: 0.7, named: 0.5, days: 30 }
});

/**
 * 08 §4's price bands in copper - *usually 1 to 30 silver*, *40 to 90*, *2
 * gold and up*. Guidance, not a rule: the multiplier is what is charged. This
 * is EQUIPMENT's band; a consumable, a food or a drink has its own
 * (`CONSUMABLE_PRICE_BAND`, *30 copper to 15 silver*, *60 copper to 30
 * silver*, *3 silver to 5 gold*; D-2550), and `inPriceBand` reads whichever
 * the base takes through `price-bands.mjs#priceBandFor`.
 */
export const PRICE_BAND = EQUIPMENT_PRICE_BAND;
export { CONSUMABLE_PRICE_BAND };

/**
 * Whether a base's forged price lands in the rarity's band. A price the
 * catalogue does not state (an Augment that is issued) cannot be judged and
 * passes; **armor is exempt from the ceiling**, which 08 §4 says in as many
 * words. A consumable, a food or a drink is judged against its own band at its
 * own multiplier (D-2550).
 */
export function inPriceBand(base, rarity) {
  const [lo, hi] = priceBandFor(base, rarity);
  const price = priceFor({ base, rarity });
  if (price === null || price === undefined) return true;
  if (price < lo) return false;
  if (hi !== null && price > hi && base?.type !== "armor") return false;
  return true;
}

/** The purse's step by tier, tracking the Quality column's own. */
const PURSE_STEP = Object.freeze({ 1: 1, 2: 2.5, 3: 5, 4: 10 });

/**
 * THE CEILING AT A NAMED PLACE: the tier's, or the rarity the place's own finds
 * reach, whichever is higher (the lead, 2026-12-17: *the tier ceiling should be
 * fixed to have the items match the tier of the dungeon*).
 *
 * The record files Ragefire Chasm's six Rares under tier 1, whose ceiling is
 * Uncommon, and the Scarlet Monastery's six Epics under tier 2, whose ceiling is
 * Rare. A dial folded at the tier's ceiling can never draw them, so a dungeon's
 * own loot was unreachable at the dungeon's own tier - 12 finds, none by
 * accident of the GM's settings. The tier's ceiling is what the BOOK's pools
 * and the forge may reach (D1 §4.6's Quality column); a find the conversion
 * filed under a dungeon is that dungeon's own, so naming the dungeon lifts the
 * ceiling to it.
 *
 * Three limits, each one a way the lift could do more than it says:
 * - **A place must be named.** With no dungeon the pool is the tier's at large
 *   and the ceiling is the tier's, so a Site or an Outpost never lifts.
 * - **Only finds at or below the roll's own tier lift it.** A GM who names
 *   Naxxramas and rolls tier 1 has said otherwise, and gets tier 1's ceiling.
 * - **It is a ceiling and not a weight.** It moves where the dial folds, so a
 *   place whose finds are all Epic still draws a Rare row as often as the
 *   leaning says, and `foldAtPlace` moves that row to the Epic shelf.
 *
 * Read off the pools rather than a list, so a find a later system update adds
 * above a place's ceiling lifts it with no code change.
 *
 * @param {object} pools  `poolsFrom`'s
 * @param {object} p
 * @param {string|null} [p.dungeon]  14 §14's own name for the place
 * @param {string|null} [p.boss]     the CLASSIC record's boss, inside it
 * @param {number|null} [p.tier]
 * @returns {"common"|"uncommon"|"rare"|"epic"}
 */
export function ceilingAt(pools, { dungeon = null, boss = null, tier = null } = {}) {
  const own = CEILING[Number(tier)] ?? "epic";
  if (!dungeon) return own;
  let top = RARITIES.indexOf(own);
  for (const rarity of ["rare", "epic"]) {
    if (RARITIES.indexOf(rarity) <= top) continue;
    const reached = ["combat", "noncombat"].some(kind => findsFor(pools, { rarity, kind, dungeon, boss, tier })
      .some(base => Number(base.found?.tier) <= Number(tier)));
    if (reached) top = RARITIES.indexOf(rarity);
  }
  return RARITIES[top];
}

/** Weight above the ceiling moves onto the ceiling rung: the tier's, or the named place's (`ceilingAt`). */
function foldAtCeiling(weights, tier, rung = null) {
  const ceiling = rung ?? CEILING[tier] ?? "epic";
  const top = RARITIES.indexOf(ceiling);
  const out = { common: 0, uncommon: 0, rare: 0, epic: 0 };
  RARITIES.forEach((rarity, i) => {
    const at = i <= top ? rarity : ceiling;
    out[at] += weights[rarity] ?? 0;
  });
  return out;
}

/**
 * The dials a scenario and a tier open on. A fresh object every call: the
 * window writes to it.
 *
 * @param {string} scenario
 * @param {number} tier
 * @param {object} [options]
 * @param {string|null} [options.ceiling]  the rung to fold at where a named place lifts it (`ceilingAt`); the tier's where absent
 * @returns {{count: number[], weights: object, combat: number, named: number, days: number}}
 */
export function tableFor(scenario, tier, { ceiling = null } = {}) {
  const lean = LEANING[scenario] ?? LEANING.dungeon;
  const t = TIERS.includes(Number(tier)) ? Number(tier) : 1;
  return {
    count: [...lean.count],
    weights: foldAtCeiling(lean.weights, t, RARITIES.includes(ceiling) ? ceiling : null),
    combat: lean.combat,
    named: lean.named,
    days: Math.round(lean.days * PURSE_STEP[t])
  };
}

/** Every scenario × tier, precomputed, for the tests and a macro. */
export const DEFAULT_TABLE = Object.freeze(Object.fromEntries(
  SCENARIOS.map(scenario => [scenario, Object.freeze(Object.fromEntries(
    TIERS.map(tier => [tier, Object.freeze(tableFor(scenario, tier))])
  ))])
));

/** 14 §14's party-level band to a tier: `"5–10"` → 2. Takes an en dash or a hyphen. */
export function tierForPartyLevel(band) {
  const m = /(\d+)/.exec(String(band ?? ""));
  return m ? tierForLevel(Number(m[1])) : null;
}

/* -------------------------------------------- */
/*  What a thing is                              */
/* -------------------------------------------- */

/** The leading section number of `system.source.section`, or null. */
export function sectionNumber(section) {
  const m = /^\s*(\d+)/.exec(String(section ?? ""));
  return m ? Number(m[1]) : null;
}

/** Sections whose things are used in a fight, and those that are not (D-666: the tool's axis, not 08's). */
const COMBAT_SECTIONS = new Set([7, 8, 9, 10, 13]);
const NONCOMBAT_SECTIONS = new Set([11, 14, 15, 17]);

/** The `source.document` of an index entry or a base. */
function sourceDocument(item) {
  return String(item?.system?.source?.document ?? item?.source?.document ?? "");
}

/** Whether a thing came off the vendored Classic record rather than a chapter (D-685). */
export function isClassicFind(item) {
  return sourceDocument(item) === "Classic";
}

/**
 * Combat or non-combat. **08 draws no such line** - the chapter files by
 * section, not by use - so this is the tool's reading of the sections, and
 * §12 is the one that splits: a poison is a fight's, a restorative is not.
 *
 * **A CLASSIC FIND IS ALWAYS `combat`** (D-702), and it is keyed on
 * `source.document` rather than on the section, because a find's section is
 * `Classic · <Zone>` and carries no number at all - which is why every one
 * of the 1,772 fell out of every pool here in silence. The answer is not a
 * guess: every slot the conversion emits is a worn or wielded fighting
 * thing (a weapon, a suit, a shield, or gear at Head, Neck, Shoulder, Back,
 * Wrist, Hands, Waist, Legs, Feet, Finger, Trinket or a Relic), and there
 * is no bag, no consumable and no tool among them.
 *
 * @param {{type: string, system?: object, source?: object}} item  An index entry or a base.
 * @returns {"combat"|"noncombat"|null}
 */
export function kindOf(item) {
  if (isClassicFind(item)) return "combat";
  const section = item?.system?.source?.section ?? item?.source?.section ?? "";
  const n = sectionNumber(section);
  if (n === 20) return item?.type === "gear" ? "noncombat" : "combat";
  // 08 §18: a recipe is read at a table and never in a fight; what a Learned design is worn or swung in is.
  if (n === 18) return recipeTierOf(item) ? "noncombat" : isLearnedDesign({ system: { source: { section } } }) ? "combat" : null;
  if (n === 12) return /·\s*Poisons\s*$/.test(String(section)) ? "combat" : "noncombat";
  if (COMBAT_SECTIONS.has(n)) return "combat";
  if (NONCOMBAT_SECTIONS.has(n)) return "noncombat";
  return null;
}

/**
 * A living mount or a wagon is 13 §8's decision, not a chest's contents
 * (D-666, reversible in one line). Harness and barding stay.
 */
// A Witch Hunter's brew is brewed and never sold (08 §12: *A Witch Hunter brews these, and none is sold*),
// so no chest holds one.
const EXCLUDED = [/·\s*Working animals\s*$/, /·\s*Trained mounts\s*$/, /·\s*War mounts\s*$/, /·\s*Vehicles\s*$/, /·\s*Witch hunter's brews\s*$/];

/** The tier of the recipe a thing teaches (08 §18), or null where it is no recipe. Reads an index entry and a base alike. */
export function recipeTierOf(item) {
  const r = item?.system?.recipe ?? item?.recipe ?? null;
  const tier = Number(r?.tier);
  return r && Number.isInteger(tier) && tier > 0 ? tier : null;
}

/**
 * What no chest holds, whatever its rarity: an affix document, an unarmed
 * strike, a living mount, a wagon, a brew, and 08 §18's Learned designs, which are
 * made from a recipe and no other way (a chest holds the recipe). `lootable` and the named Uncommon
 * shelf both ask it, so a later system update's Uncommon mount is refused by
 * the rule that refuses the Common one.
 */
function neverFound(item) {
  if (!item || item.affix) return true;
  // 08 §7's Unarmed and the Sovereign's Claws are never looted or sold (C15; D-1162).
  if (isUnarmed(item) || isLearnedDesign({ system: { source: item.system?.source ?? item.source } })) return true;
  const section = String(item.system?.source?.section ?? item.source?.section ?? "");
  return EXCLUDED.some(re => re.test(section));
}

/** Whether a pack item may be drawn as a Common find. */
export function lootable(item) {
  if (neverFound(item)) return false;
  const rarity = item.system?.rarity ?? item.rarity ?? "common";
  if (rarity !== "common") return false;
  const section = String(item.system?.source?.section ?? item.source?.section ?? "");
  if (sectionNumber(section) === 20) return false;
  return kindOf(item) !== null;
}

/* -------------------------------------------- */
/*  Where a Classic find came from (D-702)       */
/* -------------------------------------------- */

/** A find's section, which the parser writes as `Classic · <Zone>` (D-685). */
const CLASSIC_SECTION = /^\s*Classic\s*·\s*(.+?)\s*$/;

/**
 * The Classic zone a find came out of, off its own section line, or null.
 * ONE READER: nothing else in this module takes a zone apart.
 *
 * @param {{system?: object, source?: object}} item
 * @returns {string|null}
 */
export function classicZone(item) {
  if (!isClassicFind(item)) return null;
  const section = String(item?.system?.source?.section ?? item?.source?.section ?? "");
  const m = CLASSIC_SECTION.exec(section);
  return m ? m[1] : null;
}

/** What `classic-loot.mjs#provenanceFor` writes in front of a boss's name. */
const OFF = "Off ";

/**
 * The Classic boss a find came off, or null where it is a zone drop - trash,
 * a quest hand-over, a vendor (D-703).
 *
 * **TWO READINGS OF ONE FACT, and they are asserted against each other over
 * all 1,772 finds in `loot.test.mjs`.** `flags.azeroth-rpg.classic.boss` is
 * the structure the conversion recorded (D-685) and it is read first; but a
 * compendium INDEX carries only the fields it was asked for, and nothing in
 * this system had ever indexed a `flags.` path before this. `system.provenance`
 * is a plain `system` field that indexes beyond doubt and names the boss in all
 * 1,366 boss drops, so it is the fallback and the live behaviour is safe
 * whichever way the projection goes.
 *
 * **The provenance is parsed EXACTLY, never loosely.** A boss drop reads
 * `Off <Boss> in <Zone>`, and a boss's name may itself hold ` in ` - so the
 * trailing ` in <Zone>` is stripped using the zone this find is ALREADY known
 * to belong to, rather than matched by a greedy `Off (.*) in (.*)` that would
 * be guessing. A line that does not open on `Off ` is a zone drop and answers
 * null: `Found in <Zone>` and `Handed over in <Zone>` are the other two shapes
 * the conversion writes.
 *
 * @param {{type?: string, system?: object, source?: object, flags?: object}} item  An index entry or a base.
 * @returns {string|null}
 */
export function classicBoss(item) {
  if (!isClassicFind(item)) return null;
  const flagged = item?.flags?.["azeroth-rpg"]?.classic?.boss;
  if (flagged) return String(flagged);
  const provenance = String(item?.system?.provenance ?? item?.provenance ?? "");
  if (!provenance.startsWith(OFF)) return null;
  const zone = classicZone(item);
  const tail = zone ? ` in ${zone}` : "";
  if (tail && !provenance.endsWith(tail)) return null;
  const name = provenance.slice(OFF.length, provenance.length - tail.length).trim();
  return name || null;
}

/**
 * **14 §14's DUNGEONS, ONE ROW EACH** (D-1823), off the bestiary's Boss entries.
 * Until the 2026-11 bestiary every dungeon held one Boss, so a row per Boss was a
 * row per dungeon; now Naxxramas holds eighteen, and a list built a row per Boss
 * offered the GM eighteen *Naxxramas* options. A dungeon is as deep as the worst
 * thing in it, so its tier is the highest of its Bosses'; its `uuid` is its first
 * Boss by name, which keeps the select's value still from one load to the next.
 *
 * @param {Array<{uuid: string, name: string, weightClass?: string, dungeon?: string|null, tier?: number}>} bestiary
 * @returns {Array<{uuid: string, dungeon: string, tier: number, bosses: string[]}>}  sorted by dungeon
 */
export function dungeonRoster(bestiary = []) {
  const byDungeon = new Map();
  const ordered = [...bestiary].filter(b => b?.weightClass === "boss" && b.dungeon)
    .sort((a, b) => String(a.name).localeCompare(String(b.name)) || String(a.uuid).localeCompare(String(b.uuid)));
  for (const b of ordered) {
    const tier = Number(b.tier) || 1;
    const row = byDungeon.get(b.dungeon);
    if (!row) byDungeon.set(b.dungeon, { uuid: b.uuid, dungeon: b.dungeon, tier, bosses: [b.name] });
    else {
      row.tier = Math.max(row.tier, tier);
      row.bosses.push(b.name);
    }
  }
  return [...byDungeon.values()].sort((a, b) => a.dungeon.localeCompare(b.dungeon));
}

/**
 * Every Classic zone, bound to the dungeon 14 §14 names for it and to the
 * tier that dungeon sits at.
 *
 * **`classic-tables.mjs#ZONES` is the one vocabulary and it is imported
 * rather than re-derived.** A zone name is not the dungeon's name — 14 §14
 * filed Nefarian under *The mountain's peak*, which is Blackwing Lair, and
 * no amount of string normalising finds that. The binding is a hand row and
 * `classic-tables.test.mjs` holds it against the chapter.
 *
 * **THE INDEX IS THE SOURCE WHEREVER IT SPEAKS**, and since the 2026-11
 * bestiary it speaks for all 26: Ragefire Chasm's hand `tier` went last
 * (D-1837, closing O-650). A zone's
 * tier is the deepest of the Dungeon cells it covers (`zoneWings`), and the
 * entry carries those `wings` so naming any one of them draws the zone (D-1823).
 * A zone that resolves to neither is `unresolved` and is reported rather
 * than dropped, because a zone that silently stopped resolving would take
 * its whole shelf of finds out of the generator without a word (D-681).
 *
 * @param {Array<{dungeon: string, tier: number}>} dungeons  the runtime index
 * @returns {{zones: Map<string, {zone: string, dungeon: string|null, tier: number}>, unresolved: string[]}}
 */
export function zoneTiers(dungeons = []) {
  // A dungeon is as deep as the worst thing in it, as `tierForDungeon` has it.
  const byDungeon = new Map();
  for (const row of dungeons) {
    const name = row?.dungeon;
    const tier = Number(row?.tier);
    if (!name || !TIERS.includes(tier)) continue;
    byDungeon.set(name, Math.max(byDungeon.get(name) ?? 0, tier));
  }
  const zones = new Map();
  const unresolved = [];
  for (const zone of ZONES) {
    const wings = zoneWings(zone);
    const read = wings.map(w => byDungeon.get(w)).filter(t => t !== undefined);
    const tier = (read.length ? Math.max(...read) : null) ?? zone.tier ?? null;
    if (tier === null || tier === undefined) {
      unresolved.push(zone.name);
      continue;
    }
    zones.set(zone.name, { zone: zone.name, dungeon: zone.dungeon ?? null, wings, tier });
  }
  return { zones, unresolved };
}

/**
 * A flat index entry to the `{name, type, system}` shape the Forge reads.
 *
 * `flags` is lifted OUT rather than swept into `system` with the rest: it is
 * not a system field, and `classicBoss` reads the conversion's own record off
 * it (D-703).
 */
function asBase(entry) {
  const { uuid, name, img, type, affix, flags, ...system } = entry;
  return { uuid, name, img: img ?? null, type, flags: flags ?? null, system };
}

/** An empty `{<rarity>} × {combat, noncombat}` shelf for each rarity named. */
function emptyNamed(rarities = ["rare", "epic"]) {
  return Object.fromEntries(rarities.map(rarity => [rarity, { combat: [], noncombat: [] }]));
}

/**
 * The pools one roll draws from.
 *
 * `fixed` is **the BOOK's own** named Rares and Epics — 08 §20's entries and
 * §10's warded gear — and it keeps that meaning exactly. `found` is D-685's
 * Classic finds (D-702), each tagged with the place it came out of, and a
 * find is never in `fixed`: they are scoped differently and a reader that
 * could not tell them apart would draw a Naxxramas blade in the Deadmines.
 *
 * **With no `zones` argument `found` is empty and a Classic find is simply
 * skipped**, so every caller that does not know about zones behaves exactly
 * as it did before this (the parser's own tools among them).
 *
 * @param {object} p
 * @param {object[]} p.weapons  index entries: `{uuid, name, img, type, ...system}`
 * @param {object[]} p.armor
 * @param {object[]} p.gear
 * @param {object[]} p.affixes  `affixOf` shapes
 * @param {Map<string, {zone, dungeon, tier}>} [p.zones]  `zoneTiers().zones`
 * @returns {{bases: object, affixable: object, fixed: object, found: object, recipes: object[], prefixes: object[], suffixes: object[], unplaced: object[]}}
 */
export function poolsFrom({ weapons = [], armor = [], gear = [], affixes = [], zones = null } = {}) {
  const prefixes = affixes.filter(a => a?.kind === "prefix");
  const suffixes = affixes.filter(a => a?.kind === "suffix");
  const bases = { combat: [], noncombat: [] };
  const affixable = { combat: [], noncombat: [] };
  // The book's named things run Uncommon to Epic (the Fine, Superior and
  // Masterwork trade kits are one each); a Classic find is Rare or Epic only.
  const fixed = emptyNamed(["uncommon", "rare", "epic"]);
  const found = emptyNamed();
  // WHAT THE POOLS LEFT OUT, AND WHY (the intake census). Every `continue`
  // below used to be silent, so an item a later system update added - in a
  // section number nothing here names, with no section at all, or a Classic
  // find whose zone `ZONES` lacks - vanished from every draw with nothing
  // anywhere to say so. `UNPLACED_FAULTS` names the reasons that are that
  // fault; the others are rules (08 §20's Legendary, a living mount, a brew).
  const unplaced = [];
  // 08 §18's recipes, on a shelf of their own: a roll draws one at the party's tier or below.
  const recipes = [];
  const leave = (base, reason) => unplaced.push({
    uuid: base.uuid, name: base.name, reason,
    rarity: base.system.rarity ?? "common",
    section: String(base.system.source?.section ?? "")
  });
  const every = [...weapons, ...armor, ...gear];
  for (const entry of every) {
    const base = asBase(entry);
    const kind = kindOf(base);
    if (!kind) {
      leave(base, "unclassified");
      continue;
    }
    const rarity = base.system.rarity ?? "common";
    if (recipeTierOf(base)) {
      recipes.push(base);
      continue;
    }
    if (isClassicFind(base)) {
      // A find is Rare or Epic by construction (`SUPPORTED_QUALITIES`), so a
      // rarity outside the named shelf is a conversion that has changed shape
      // and is skipped rather than filed somewhere it does not belong.
      // `found.boss` is the Classic boss it came off, null for a zone drop
      // (D-703). Nothing else about `found` moves.
      const where = zones?.get?.(classicZone(base) ?? "") ?? null;
      if (where && found[rarity]) found[rarity][kind].push({ ...base, found: { ...where, boss: classicBoss(base) } });
      // With no `zones` the shelf is empty on purpose, so nothing is reported.
      else if (zones) leave(base, where ? "classicShelf" : "classicZone");
      continue;
    }
    if (rarity === "rare" || rarity === "epic") {
      // No such thing stands at Rare or Epic today; the refusal is asked at every rarity all the same.
      if (neverFound(base)) leave(base, "held");
      else fixed[rarity][kind].push(base);
      continue;
    }
    // A NAMED UNCOMMON (08 §11's Fine trade kits) is the book's own, drawn as a
    // Rare one is. No pool drew one before - `lootable` takes only Common - so
    // the Fine rung of the Common / Fine / Superior / Masterwork ladder was the
    // one rung a chest never held. What no chest holds at any rarity is still
    // refused (`neverFound`), and a Legendary falls through to `rarity` below.
    if (rarity === "uncommon") {
      if (neverFound(base)) leave(base, "held");
      else fixed.uncommon[kind].push(base);
      continue;
    }
    if (!lootable(base)) {
      leave(base, rarity === "common" ? "held" : "rarity");
      continue;
    }
    bases[kind].push(base);
    // A base worth affixing is one at least one affix goes on.
    if (prefixes.some(a => canGoOn(a, base)) || suffixes.some(a => canGoOn(a, base))) affixable[kind].push(base);
  }
  const byName = (a, b) => a.name.localeCompare(b.name);
  for (const kind of ["combat", "noncombat"]) {
    bases[kind].sort(byName);
    affixable[kind].sort(byName);
    fixed.uncommon[kind].sort(byName);
    for (const rarity of ["rare", "epic"]) {
      fixed[rarity][kind].sort(byName);
      found[rarity][kind].sort(byName);
    }
  }
  recipes.sort(byName);
  return { bases, affixable, fixed, found, recipes, prefixes, suffixes, unplaced };
}

/** How often a Common find that is not used in a fight is a recipe. The TOOL'S number, as every weight here is (D-552). */
export const RECIPE_SHARE = 0.2;

/** The recipes a place at this tier may hold: the tier and below (08 §18). */
export function recipesAt(pools, tier) {
  return (pools?.recipes ?? []).filter(r => recipeTierOf(r) <= Number(tier));
}

/**
 * The `unplaced` reasons that are FAULTS IN WAITING rather than rules, which
 * the window says aloud at load (the way it already says an unresolved zone)
 * and `loot.test.mjs` fails on:
 *
 * - `unclassified`: no section `kindOf` knows, or none at all. A section
 *   number added to 08 after this file was written lands here, and so does
 *   anything a module or a GM puts in a pack with no `source.section`.
 * - `classicZone`: a Classic find whose zone `ZONES` does not hold.
 * - `classicShelf`: a Classic find whose rarity is not Rare or Epic.
 *
 * The rest are decisions and are held by their own tests: `rarity` (08 §20's
 * Legendary, and the Uncommon named gear no pool draws) and `held` (a living
 * mount, a vehicle, a brew, an unarmed strike: `lootable`'s refusals).
 */
export const UNPLACED_FAULTS = Object.freeze(["unclassified", "classicZone", "classicShelf"]);

/**
 * The Classic finds a place admits, and THE ONE PLACE THE SCOPING LIVES.
 * Three rungs, narrowest first:
 *
 * - a **boss** named draws that boss's drops in that dungeon and **only**
 *   those. A zone drop is trash rather than a boss drop - the record files it
 *   under the zone with no `source.name` at all - so it is excluded, which is
 *   the whole point of naming a boss (D-703).
 * - a **dungeon** named draws **every** find of that dungeon, its boss drops
 *   and its zone drops alike. That is the lead's first sentence -- *dungeon
 *   should be loot from the entire dungeon, not just the last boss* -- and it
 *   was already true before D-703: `found.dungeon` comes off the ZONE binding,
 *   so naming Naxxramas has always reached all 436 of its finds rather than
 *   Kel'Thuzad's 36. **Do not narrow it.**
 * - **neither** named draws the whole tier's, so a find whose zone is bound
 *   to no dungeon - none since Ragefire Chasm read the index (D-1837) -
 *   is drawn there and nowhere else. That is *items that do not belong to a
 *   dungeon, add them to the other loot tables* (D-702). A dungeon named
 *   matches any wing its zone covers (`foundIn`, D-1823).
 */
/** Whether a find's place covers a 14 §14 Dungeon cell: any of its zone's wings (D-1823). */
function foundIn(found, dungeon) {
  if (!found || !dungeon) return false;
  return (Array.isArray(found.wings) && found.wings.length ? found.wings : [found.dungeon]).includes(dungeon);
}

function findsFor(pools, { rarity, kind, dungeon = null, boss = null, tier = null }) {
  const finds = pools?.found?.[rarity]?.[kind] ?? [];
  if (!finds.length) return [];
  if (boss) return finds.filter(b => foundIn(b.found, dungeon) && b.found?.boss === boss);
  if (dungeon) return finds.filter(b => foundIn(b.found, dungeon));
  return finds.filter(b => b.found?.tier === Number(tier));
}

/**
 * The named things one row may draw: **always the book's own** — 08 §20's
 * entries and §10's warded gear, drawn wherever the party is — plus the
 * Classic finds this place admits, by `findsFor` above (D-702, D-703).
 *
 * @param {object} pools
 * @param {object} p
 * @param {"rare"|"epic"} p.rarity
 * @param {"combat"|"noncombat"} p.kind
 * @param {string|null} [p.dungeon]  14 §14's own name for the place
 * @param {string|null} [p.boss]     the CLASSIC record's boss, inside that dungeon
 * @param {number|null} [p.tier]
 * @returns {object[]}
 */
export function namedPool(pools, { rarity, kind, dungeon = null, boss = null, tier = null } = {}) {
  const book = pools?.fixed?.[rarity]?.[kind] ?? [];
  return [...book, ...findsFor(pools, { rarity, kind, dungeon, boss, tier })];
}

/**
 * The distinct Classic bosses recorded for a dungeon, with a drop count each,
 * for the window's Boss select (D-703). Sorted by count descending, then by
 * name, so the boss the record knows most about is offered first.
 *
 * **14 §14 gives each of its 41 dungeons exactly one Boss**, so the book's own
 * vocabulary could never furnish a submenu; these are the CLASSIC record's,
 * 269 of them across 26 zones, and where 14 also holds the creature the two
 * agree by name (22 of the 41).
 *
 * @param {object} pools
 * @param {string|null} dungeon
 * @returns {Array<{boss: string, count: number}>}  `[]` for a dungeon with no finds
 */
export function bossesIn(pools, dungeon) {
  if (!dungeon) return [];
  const counts = new Map();
  for (const rarity of ["rare", "epic"]) {
    for (const kind of ["combat", "noncombat"]) {
      for (const base of pools?.found?.[rarity]?.[kind] ?? []) {
        if (!foundIn(base.found, dungeon) || !base.found?.boss) continue;
        counts.set(base.found.boss, (counts.get(base.found.boss) ?? 0) + 1);
      }
    }
  }
  return [...counts]
    .map(([boss, count]) => ({ boss, count }))
    .sort((a, b) => b.count - a.count || a.boss.localeCompare(b.boss));
}

/**
 * WHERE A PLACE IS NAMED, ITS OWN CONTENTS OUTRANK THE DIAL (D-703). One
 * function, one call site, and the lead can delete both in a line if the feel
 * is wrong.
 *
 * The fault it cures: Naxxramas holds **436 Epics and no Rare at all**, and the
 * Boss table weights Rare 35 against Epic 15 - so every Rare draw fell through
 * to the book's twelve, and **the book's dozen came out of Naxxramas three
 * times as often as Naxxramas' own 436**. That is the dial saying one thing and
 * the place holding another. This is `foldAtCeiling`'s idea applied to the place
 * instead of the tier: weight that cannot be honoured moves to the rung that
 * can.
 *
 * Measured at the defaults over 400 rolls a cell, the same seeds both sides,
 * as the share of every rolled row that is a Classic find:
 *
 * | Where | Its finds | before | after |
 * |---|---|---|---|
 * | Naxxramas, *A dungeon*, t4 | R0 E436 | 1.6% | **4.6%** |
 * | Naxxramas, *A Boss*, t4 | R0 E436 | 5.3% | **16.9%** |
 * | Ahn'Qiraj, *A Boss*, t4 | R0 E108 | 4.6% | **14.8%** |
 * | The Molten Core, *A Boss*, t4 | R0 E56 | 3.9% | **12.9%** |
 * | Blackrock Depths, *A Boss*, t4 | R120 E9 | 13.0% | 13.0% |
 * | Stratholme, *A Boss*, t4 | R88 E2 | 11.4% | 11.4% |
 * | The Deadmines, *A Boss*, t2 | R22 E0 | 12.3% | 12.3% |
 * | Karazhan, *A Boss*, t4 | R0 E0 | 0.0% | 0.0% |
 *
 * **A place that holds both rungs does not move at all**, which is the shape
 * the rule wants: it is a fallback for a shelf that is empty, never a thumb on
 * the scale. With a boss named it is the same rule one rung narrower — Nefarian
 * (R0/E12) goes 2.1% to 6.2%, Baron Rivendare (R12/E1) does not move.
 *
 * Four things it will not do:
 *
 * - **It fires only where a place is named.** With no dungeon the tier's pool
 *   holds both rarities and there is nothing to fold; the whole rule is about
 *   a named place's own shelf.
 * - **It moves between Rare and Epic only**, and never turns a Common or an
 *   Uncommon row into either.
 * - **The ceiling still binds.** A fold to Epic at tier 1 or 2 is refused
 *   because `CEILING` says so, exactly as `foldAtCeiling` refuses the weight -
 *   **unless the place's own finds reach that rung** (`ceilingAt`), which is the
 *   same lift the weights took.
 * - **It touches the NAMED branch alone.** A Rare row that finds no Classic
 *   Rare must still be able to become a forged Rare out of the affix pools:
 *   the forge path is about the item, not the place.
 *
 * @param {object} pools
 * @param {object} p
 * @param {"common"|"uncommon"|"rare"|"epic"} p.rarity  the rarity the dial drew
 * @param {"combat"|"noncombat"} p.kind
 * @param {string|null} [p.dungeon]
 * @param {string|null} [p.boss]
 * @param {number|null} [p.tier]
 * @returns {string} the rarity the NAMED draw should read - `rarity` unless it folded
 */
export function foldAtPlace(pools, { rarity, kind, dungeon = null, boss = null, tier = null } = {}) {
  if (rarity !== "rare" && rarity !== "epic") return rarity;
  if (!dungeon) return rarity;
  const other = rarity === "rare" ? "epic" : "rare";
  // The place's own ceiling, which is the tier's unless its finds reach higher (`ceilingAt`).
  const ceiling = ceilingAt(pools, { dungeon, boss, tier });
  if (RARITIES.indexOf(other) > RARITIES.indexOf(ceiling)) return rarity;
  const here = findsFor(pools, { rarity, kind, dungeon, boss, tier });
  if (here.length) return rarity;
  return findsFor(pools, { rarity: other, kind, dungeon, boss, tier }).length ? other : rarity;
}

/* -------------------------------------------- */
/*  Drawing                                      */
/* -------------------------------------------- */

/** One of a list, or null. */
export function pick(list, random) {
  if (!list?.length) return null;
  return list[Math.min(list.length - 1, Math.floor(random() * list.length))];
}

/** A key by its share of the weights. Raw numbers: the GM may type 3/2/1/0. */
export function weighted(weights = {}, random) {
  const entries = Object.entries(weights).filter(([, n]) => Number(n) > 0);
  const total = entries.reduce((sum, [, n]) => sum + Number(n), 0);
  if (!total) return "common";
  let roll = random() * total;
  for (const [key, n] of entries) {
    roll -= Number(n);
    if (roll < 0) return key;
  }
  return entries[entries.length - 1][0];
}

/** An integer in [lo, hi]. */
function between(lo, hi, random) {
  const a = Math.min(lo, hi);
  const b = Math.max(lo, hi);
  return a + Math.floor(random() * (b - a + 1));
}

/**
 * How many of a thing a find holds: a bundle of shot, a dose or two, a few
 * bars of ore. A weapon that is not ammunition carries no count at all
 * (`quantity` is nullable on `WeaponData` and the sheet draws the dash).
 */
export function quantityFor(base, random) {
  const section = String(base?.system?.source?.section ?? "");
  if (base?.type === "weapon") return (base.system?.fits ?? []).length ? between(10, 20, random) : null;
  if (sectionNumber(section) === 12) return between(1, 3, random);
  if (sectionNumber(section) === 17) return between(1, 5, random);
  return 1;
}

/** The purse: a figure in days, and what that is in copper (08 §2). */
export function purseFor(days) {
  const d = Math.max(0, Math.trunc(Number(days) || 0));
  return { days: d, copper: d * DAY_WAGE };
}

/** Every legal single affix for a base under a budget. */
function singles(pools, base, ceiling) {
  return [...pools.prefixes, ...pools.suffixes]
    .filter(a => !a.minimumRarity && affixCost(a) <= ceiling && canGoOn(a, base));
}

/** Every legal prefix-and-suffix pair for a base whose spend lands inside [lo, hi]. */
function pairs(pools, base, lo, hi, { greater = false } = {}) {
  const out = [];
  const ps = pools.prefixes.filter(a => canGoOn(a, base));
  const ss = pools.suffixes.filter(a => canGoOn(a, base));
  for (const prefix of ps) {
    for (const suffix of ss) {
      for (const asGreater of greater && prefix.enchantment ? [false, true] : [false]) {
        const spend = affixCost(prefix, { greater: asGreater }) + affixCost(suffix);
        if (spend >= lo && spend <= hi) out.push({ prefix, suffix, greater: asGreater ? [prefix.name] : [] });
      }
    }
  }
  return out;
}

let nextId = 0;
const rowId = () => `loot-${++nextId}`;

/**
 * One find. The caller may fix the rarity and the kind (a re-roll of one
 * row keeps both); otherwise both are drawn.
 *
 * `dungeon` is 14 §14's own name for the place, where the scenario names one
 * (D-702), and `boss` the Classic record's boss inside it, where one is named
 * (D-703). They scope the Classic finds and nothing else: the book's own named
 * things are drawn wherever the party is.
 *
 * @returns {object|null} a row, or null where the pools hold nothing at all
 */
export function rollRow({ tier = 1, table, pools, random, rarity = null, kind = null, dungeon = null, boss = null, taken = new Set() } = {}) {
  const t = TIERS.includes(Number(tier)) ? Number(tier) : 1;
  const want = rarity ?? weighted(table.weights, random);
  const asked = kind ?? (random() < (table.combat ?? 0.5) ? "combat" : "noncombat");
  const notes = [];
  const free = list => list.filter(b => !taken.has(b.uuid));
  // 08 §4's band where the pools can meet it, everything legal where they cannot.
  const banded = (list, rarity) => {
    const inside = list.filter(b => inPriceBand(b, rarity));
    return inside.length ? inside : list;
  };

  const row = (fields) => ({
    id: rowId(), rarity: want, kind: asked, prefix: null, suffix: null, greater: [], types: {},
    fixedUuid: null, quantity: null, notes, accepted: true, locked: false, ...fields
  });

  // A named thing out of the packs: 08 §20's Epics, §10's warded gear, and
  // the Classic finds this place admits (D-702). THE FOLD'S ONE CALL SITE
  // (D-703): where a place is named and its own shelf is empty at the rarity
  // drawn, the NAMED draw takes the other rung - and the row is stamped at the
  // rarity it actually drew, because the thing IS that rarity.
  const drawn = foldAtPlace(pools, { rarity: want, kind: asked, dungeon, boss, tier: t });
  const fixedPool = drawn === "epic" || drawn === "rare" || drawn === "uncommon"
    ? free(namedPool(pools, { rarity: drawn, kind: asked, dungeon, boss, tier: t }))
    : [];
  if (fixedPool.length && random() < (table.named ?? 0.5) * (drawn === "uncommon" ? UNCOMMON_NAMED : 1)) {
    const found = pick(fixedPool, random);
    if (found) {
      return row({ rarity: drawn, base: found, fixedUuid: found.uuid, name: found.name, price: found.system.cost ?? null, spent: found.system.budget ?? null });
    }
  }

  if (want === "common") {
    // A recipe (08 §18), half the time one of the party's own tier, so a tier 4 chest is not all tier 1 pages.
    const pages = asked === "noncombat" ? free(recipesAt(pools, t)) : [];
    if (pages.length && random() < (table.recipes ?? RECIPE_SHARE)) {
      const own = pages.filter(r => recipeTierOf(r) === t);
      const page = pick(own.length && random() < 0.5 ? own : pages, random);
      // At the page's own rarity, which is its product's; above Common it is the pack's own document, as a named thing is.
      const rarity = page.system.rarity ?? "common";
      return row({ rarity, base: page, fixedUuid: rarity === "common" ? null : page.uuid, name: page.name, price: page.system.cost ?? null, spent: 0, quantity: 1 });
    }
    const base = pick(free(pools.bases[asked]), random);
    if (!base) return null;
    const made = plan({ base, rarity: "common" });
    return row({ base, name: made.name, price: made.price, spent: made.spent, quantity: quantityFor(base, random) });
  }

  // An unnamed Epic is arms: only a weapon, a suit or a shield carries the
  // enchantments a spend of four needs.
  const from = want === "epic" ? (pools.affixable.combat.length ? "combat" : asked) : asked;
  const band = bandFor(want);
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const base = pick(banded(free(pools.affixable[from]), want), random);
    if (!base) break;
    let choice = null;
    if (want === "uncommon") {
      const one = pick(singles(pools, base, band.hi), random);
      if (one) choice = one.kind === "prefix" ? { prefix: one, suffix: null, greater: [] } : { prefix: null, suffix: one, greater: [] };
    } else {
      // Tier 3 keeps an Epic at exactly four: D1 §4.6 budgets +2 there.
      const hi = want === "epic" && t === 3 ? 4 : band.hi;
      choice = pick(pairs(pools, base, band.lo, hi, { greater: want === "epic" && t === 4 }), random);
    }
    if (!choice) continue;
    // **A TYPED PREFIX DRAWS ITS TYPE WITH THE ROW** (D-2533): Whispering senses one of 14 §1's eight,
    // drawn here so the window's name, the item's trait and its record all agree.
    const types = resolveAffixTypes(choice.prefix ? [choice.prefix] : [], {}, random);
    const proposal = { base, rarity: want, prefixes: choice.prefix ? [choice.prefix] : [], suffix: choice.suffix, greater: choice.greater, types };
    const made = plan(proposal);
    if (!made.ok) continue;
    const rowNotes = want === "epic" ? [{ code: "unnamedEpic", params: { name: made.name } }] : [];
    return row({
      base, prefix: choice.prefix, suffix: choice.suffix, greater: choice.greater, types,
      kind: want === "epic" ? from : asked,
      name: made.name, price: made.price, spent: made.spent, notes: rowNotes
    });
  }

  // Nothing legal at that rarity: a Common find, and the window says why.
  const base = pick(free(pools.bases[asked]), random);
  if (!base) return null;
  const made = plan({ base, rarity: "common" });
  return row({
    rarity: "common", base, name: made.name, price: made.price, spent: made.spent,
    quantity: quantityFor(base, random), notes: [{ code: "noLegalRow", params: { rarity: want } }]
  });
}

/**
 * A whole find: the rows, the purse, and what the window should say. Locked
 * rows keep their place and their content.
 *
 * @returns {{rows: object[], coin: {days: number, copper: number}, count: number}}
 */
export function rollLoot({ tier = 1, table, pools, random, dungeon = null, boss = null, locked = [] } = {}) {
  const count = between(table.count[0], table.count[1], random);
  const held = new Map(locked.filter(r => r && Number.isInteger(r.index)).map(r => [r.index, r.row]));
  const rows = [];
  const taken = new Set([...held.values()].map(r => r.base?.uuid).filter(Boolean));
  const total = Math.max(count, held.size ? Math.max(...held.keys()) + 1 : 0);
  for (let i = 0; i < total; i++) {
    if (held.has(i)) {
      rows.push(held.get(i));
      continue;
    }
    const row = rollRow({ tier, table, pools, random, dungeon, boss, taken });
    if (!row) continue;
    if (row.base?.uuid) taken.add(row.base.uuid);
    rows.push(row);
  }
  return { rows, coin: purseFor(table.days), count: rows.length };
}

/* -------------------------------------------- */
/*  Review and payload                           */
/* -------------------------------------------- */

/**
 * What the window prints beside Create: refusals first, then the notes a
 * row carries. Nothing here is 08's - the chapter's refusals were spent in
 * `plan` before a row existed.
 */
export function reviewRows(rows = []) {
  const reasons = [];
  const notes = [];
  const accepted = rows.filter(r => r?.accepted);
  if (!accepted.length) reasons.push({ code: "noRows", params: {} });
  for (const row of accepted) {
    if (!row.base) {
      reasons.push({ code: "rowIllegal", params: { name: row.name ?? "", why: "" } });
      continue;
    }
    for (const note of row.notes ?? []) notes.push(note);
  }
  return { ok: reasons.length === 0, reasons, notes };
}

/** Only the sixteen source references can become blueprint loot; learned features cannot. */
export function gadgetBlueprintOf(document) {
  const uuid = String(document?.uuid ?? "");
  if (document?.type !== "feature" || !uuid.startsWith(GADGET_UUID_PREFIX)
    || !/^[A-Za-z0-9]{16}$/.test(uuid.slice(GADGET_UUID_PREFIX.length))
    || !isGadgetEntry(document) || document.system?.source?.document !== "04-TALENTS"
    || document.system?.source?.section !== "Gadgets") return null;
  const gadget = gadgetByKey(document.system?.identifier);
  return gadget?.name === document.name ? gadget : null;
}

/** An explicit GM pick is an exact physical item, or an inert gadget blueprint. */
export function catalogueRow(document, { blueprintName = null } = {}) {
  const blueprint = gadgetBlueprintOf(document);
  if (!document?.uuid || (!["weapon", "armor", "gear"].includes(document.type) && !blueprint)
    || document.flags?.["azeroth-rpg"]?.affix) return null;
  // An unarmed strike (08 §7's Unarmed, the Sovereign's Claws) is never offered as loot (C15; D-1162):
  // the claws' own guard refuses them on a sheet without Blood-Forged Claws, so the offer would land nothing.
  if (isUnarmed(document)) return null;
  const system = document.system ?? {};
  const rarity = blueprint ? "common" : system.rarity ?? "common";
  const base = {
    uuid: document.uuid, name: document.name, img: document.img,
    type: document.type, system: structuredClone(system)
  };
  return {
    base, rarity, kind: kindOf(base) ?? "noncombat", fixedUuid: document.uuid,
    catalogue: true, blueprint: Boolean(blueprint), catalogueSource: catalogueSource(document), prefix: null, suffix: null, greater: [], quantity: null,
    name: blueprint ? (blueprintName ?? `${document.name} blueprint`) : document.name,
    price: blueprint ? null : system.cost ?? null, spent: blueprint ? null : system.budget ?? null,
    notes: [], accepted: true, locked: true
  };
}

/** Only the source item's visible rules and presentation, not document timestamps. */
function catalogueSource(document) {
  return structuredClone({ name: document.name, type: document.type, img: document.img ?? null,
    system: document.system ?? {}, flags: document.flags ?? {}, effects: document.effects ?? [] });
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}

/** Copy a resolved source document without Forge normalization or class grants. */
export function catalogueItemData(row, document, { blueprint = {} } = {}) {
  if (!row?.catalogue || row.fixedUuid !== row.base?.uuid
    || !catalogueRow({ ...document, uuid: row.fixedUuid })
    || JSON.stringify(canonical(row.catalogueSource)) !== JSON.stringify(canonical(catalogueSource(document)))) return null;
  const gadget = gadgetBlueprintOf({ ...document, uuid: row.fixedUuid });
  if (Boolean(row.blueprint) !== Boolean(gadget)) return null;
  if (gadget) {
    const notice = blueprint.notice ?? "Reference blueprint only. Learning, building and use follow the linked gadget's existing class/talent rules; this blueprint grants no ability or prerequisite exemption.";
    const requirements = blueprint.requirements ?? "Normal source path: Gnome, Rogue, Tinker Legacy, Gadgeteer. Other existing explicit talent permissions retain their own rules.";
    const reference = blueprint.reference ?? "Gadget reference rules; this blueprint does not activate them.";
    const provenance = blueprint.provenance ?? `Blueprint reference: ${document.name} (04-TALENTS, Gadgets)`;
    return {
      name: row.name, type: "gear", img: document.img, effects: [],
      system: {
        identifier: `blueprint-${gadget.key}`,
        description: `<p>${notice}</p><p>${requirements}</p><p>@UUID[${row.fixedUuid}]{${document.name}}</p><p><strong>${reference}</strong></p>${document.system.description ?? ""}`,
        source: { document: "04-TALENTS", section: "Gadget blueprints" },
        traits: [], slot: null, provision: null, rarity: "common", budget: 0,
        cost: null, weight: null, provenance, quantity: 1, equipped: false, container: null,
        use: { kind: "none" }, charges: { value: null, max: null, unit: null }
      },
      flags: { "azeroth-rpg": { lootBlueprint: {
        version: 1, sourceUuid: row.fixedUuid, sourceName: document.name, gadgetKey: gadget.key,
        source: structuredClone(document.system.source), sourceClass: document.system.className ?? null,
        requirementsReference: { document: "04-TALENTS", className: "Rogue", people: "Gnome", legacy: "Tinker", talent: "Gadgeteer" }
      } } }
    };
  }
  const data = structuredClone(document);
  delete data._id;
  delete data._key;
  return data;
}

/**
 * The item data one accepted row becomes.
 *
 * The flags are the FORGE'S shape (`applications/forge.mjs`), not the affix
 * dialog's: `generated.base` carries the whole base system, so the Forge
 * opens on a generated item and re-forges it from what it was. A row the
 * chapter would refuse comes back null and the caller says `rowIllegal`.
 *
 * @param {object} row
 * @param {{name: string, type: string, system: object}} base  the FULL base, off the document
 * @returns {{name: string, type: string, system: object, flags: object}|null}
 */
export function itemDataFor(row, base) {
  if (!row || !base) return null;
  const rarity = row.rarity ?? "common";
  const prefixes = row.prefix ? [row.prefix] : [];
  const proposal = { base, rarity, prefixes, suffix: row.suffix ?? null, greater: [...(row.greater ?? [])], types: { ...(row.types ?? {}) } };
  const checked = plan(proposal);
  if (!checked.ok) return null;
  const made = build(proposal);
  const system = { ...made.system };
  if (row.quantity !== null && row.quantity !== undefined && system.quantity !== undefined) system.quantity = row.quantity;
  return {
    name: made.name,
    type: base.type,
    system,
    flags: {
      "azeroth-rpg": {
        grants: made.grants,
        generated: {
          base,
          prefixes: prefixes.map(a => a.id ?? null).filter(Boolean),
          prefix: row.prefix?.id ?? null,
          suffix: row.suffix?.id ?? null,
          greater: [...(row.greater ?? [])],
          signatureKind: null,
          rarity,
          types: made.types ?? {}
        }
      }
    }
  };
}

/** Every pool name AZEROTH knows, so a caller can label a row without the window. */
export const KINDS = Object.freeze({ combat: "AZEROTH.Loot.Kind.Combat", noncombat: "AZEROTH.Loot.Kind.Noncombat" });

/** The scenarios as `config.mjs` holds them, for a select. */
export function scenarioLabels() {
  return Object.fromEntries(SCENARIOS.map(key => [key, AZEROTH.lootScenarios?.[key] ?? key]));
}
