/**
 * Migration to 0.19.4 - eleven classes gain weapon training from their lore (D-2543, D-2544).
 *
 * 02 §7's Weapons rows grew for the Paladin, Ranger, Rogue, Shaman, Mage, Warlock, Druid,
 * Necromancer, Demon Hunter, Witch Hunter and Voidcaller (the lead: *"Add all the strong ones"*).
 * `equipment-training.mjs#trainingProfile` reads `system.weapons` off the class items a character
 * HOLDS, and a held class item keeps the string it was embedded with, so every existing character
 * would keep its old training until it is repaired (CLAUDE.md §15). This is that repair.
 *
 * **THE GUARD IS THE PACK COPY AND THE FROZEN OLD STRING, NEVER `undefined`** (D-665): a held class
 * item is written only where it stores exactly the string its class shipped with before this
 * release (`OLD_WEAPONS`) and its pack copy - found by identifier, then by name - stores something
 * else. A string a GM changed by hand is kept and named in the log; a string already new writes
 * nothing, so a second run writes nothing. The eight classes whose rows did not move are not in the
 * table and are never touched.
 *
 * **A PACK BUILT BEFORE THIS RELEASE DEFERS** (0.17.0's shape, `deferred-migration.test.mjs`): a
 * class pack whose copy of any of the eleven classes still stores its old string, or which holds
 * none of them, answers `{deferred: true, reason}`. `runMigrations` warns once in those words,
 * leaves the world's setting where it was, and runs this again on the next load. It never throws.
 *
 * **THE RULES CHAPTERS A WORLD ALREADY IMPORTED ARE BROUGHT UP TO THE BOOK** (the Phase 3 review;
 * 0.18.3's and 0.19.0's step): `importRulesJournals` skips a held chapter, so a world holding 02 and
 * 08 kept §7's old Weapons rows and 08 §7's old Implements sentence. `repairRulesJournals` is the
 * one repair, over every held chapter: a held page is never written, and where it differs from the
 * pack the book's page is made beside it as `<page> (book)`; a second run makes nothing. It is
 * keyed on the rules pack's own text (`rulesPackCarriesTraining`): a rules pack whose 02 lacks any
 * of the eleven new rows the classes pack holds, or whose 08 still prints the old Implements
 * sentence, DEFERS the whole step before anything is written. A world with no rules pack has no
 * chapter to repair.
 */

import { packCopy, packSystems, rawSystem, walkWorld } from "./walk.mjs";

export const VERSION = "0.19.4";
const CLASSES = "azeroth-rpg.classes";

/**
 * **THE ELEVEN OLD WEAPONS STRINGS**, frozen, keyed by class identifier: each is the one string its
 * class's pack source ever held before 0.19.4 (`git show 2f429d816:packs-src/classes/<class>.yaml`,
 * every earlier revision agreeing). Exported so a test that compares a class source with an older
 * release can put the old row back (`withoutWeaponTraining`).
 */
export const OLD_WEAPONS = Object.freeze({
  paladin: "Blades, maces, hammers, polearms",
  ranger: "Bows, crossbows, firearms, one-handed melee, polearms",
  rogue: "Daggers, short blades, thrown, crossbows",
  shaman: "Maces, axes, staves, daggers",
  mage: "Daggers, staves, wands",
  warlock: "Daggers, staves, wands",
  druid: "Staves, maces, daggers, claws",
  necromancer: "Daggers, staves, wands, sickles, scythes",
  "demon-hunter": "Glaives, blades, daggers, fist weapons, scythes",
  "witch-hunter": "Swords, daggers, crossbows, thrown",
  voidcaller: "Daggers, staves, wands"
});

/** The class identifier a stored class item answers to: the pack copy's, then its own. */
function classKey(raw, pack) {
  return String(pack?.identifier ?? raw?.identifier ?? "");
}

/**
 * What the migration does with one held class item.
 *
 * - `write`: the stored string is the frozen old one and the pack copy's differs.
 * - `own`: one of the eleven classes, holding neither its old string nor the pack's (a GM's own).
 * - `none`: everything else - already new, no pack copy, or a class whose row did not move.
 *
 * @param {object} raw        the stored system
 * @param {object|null} pack  the pack copy's system
 * @returns {"write"|"own"|"none"}
 */
export function weaponsVerdict(raw, pack = null) {
  if (!raw || typeof raw !== "object" || !pack) return "none";
  const old = OLD_WEAPONS[classKey(raw, pack)];
  if (old === undefined) return "none";
  const stored = raw.weapons ?? null;
  if (stored === pack.weapons) return "none";
  if (stored === old) return typeof pack.weapons === "string" ? "write" : "none";
  return "own";
}

/**
 * The update for one held class item's raw system, or null.
 *
 * @param {object} raw        the stored system
 * @param {object|null} pack  the pack copy's system
 * @returns {object|null}
 */
export function buildWeaponsUpdate(raw, pack = null) {
  return weaponsVerdict(raw, pack) === "write" ? { "system.weapons": pack.weapons } : null;
}

/**
 * **WHETHER THE CLASS PACK CARRIES THE NEW ROWS**: a pack built before 0.19.4 stores the old string
 * on every one of the eleven classes, so a pass over it would write nothing and mark the world past
 * this version with every character on its old training. A pack holding none of the eleven has not
 * been read at all, and defers too.
 *
 * @param {{byIdentifier?: Map<string, object>}|null} table  `walk.mjs#packSystems`
 * @returns {boolean}
 */
export function packCarriesTraining(table) {
  let seen = 0;
  for (const [id, old] of Object.entries(OLD_WEAPONS)) {
    const system = table?.byIdentifier?.get?.(id);
    if (!system) continue;
    seen++;
    if (system.weapons === old) return false;
  }
  return seen > 0;
}

/**
 * A class source as it stood before 0.19.4: the old Weapons string put back on each of the eleven
 * classes, for a test that compares a class with an older release (0.18.5.2's PASS_CLASSES, as
 * `withoutRebalance` and `withoutThreeClasses` do for their own passes). Every other key, and every
 * other class, is left as it is.
 *
 * @param {object} system  a class item's system
 * @returns {object}
 */
export function withoutWeaponTraining(system) {
  const old = OLD_WEAPONS[system?.identifier];
  if (old === undefined) return system;
  return { ...system, weapons: old };
}

/**
 * **THE WALK'S ITEM BUILDER**: the update one stored document takes, or null, with a GM's own row named
 * in the log. Exported so the live batch can judge its own fixture with the code the walk runs, and
 * write nothing else in the test world (the code review).
 *
 * @param {object} doc      an Item document (world, embedded, token or pack)
 * @param {object} table    `walk.mjs#packSystems` of the classes pack
 * @param {Function} [log]
 * @returns {object|null}
 */
export function classItemUpdate(doc, table, log = console.log) {
  if (doc?.type !== "class") return null;
  const raw = rawSystem(doc);
  const pack = packCopy(table, raw, doc.name);
  const verdict = weaponsVerdict(raw, pack);
  if (verdict === "own") {
    log(`azeroth-rpg | ${VERSION}: ${doc.name} (${doc.id}) keeps its own Weapons row "${raw.weapons}"; the book now gives "${pack.weapons}"`);
    return null;
  }
  return verdict === "write" ? { "system.weapons": pack.weapons } : null;
}

/** The rules compendium's key (`applications/rules-journals.mjs#RULES_PACK`). */
const RULES_PACK = "azeroth-rpg.rules";

/** 08 §7's Implements sentence before 0.19.4 (D-2545), which a stale rules pack still prints. */
export const OLD_IMPLEMENTS_SENTENCE = "proficiency in staves and wands";

/** A chapter's pages' text run together, its tags stripped and its whitespace collapsed. */
function chapterText(chapters, name) {
  const chapter = (chapters ?? []).find(c => String(c?.name ?? "").toUpperCase() === name);
  if (!chapter) return null;
  return (chapter.pages ?? []).map(p => String(p?.text ?? "")).join(" ")
    .replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
}

/**
 * **WHETHER THE RULES PACK CARRIES THIS RELEASE'S 02 AND 08** (the Phase 3 review): 02's text holds
 * every new Weapons row the classes pack holds for the eleven classes, read off the classes pack and
 * never typed here, and 08's no longer prints the old Implements sentence. A pack missing either
 * chapter has not been read and does not carry it.
 *
 * @param {Array<{name: string, pages?: Array<{text?: string}>}>} chapters  the rules pack's entries,
 *   each page's `text` its HTML
 * @param {{byIdentifier?: Map<string, object>}|null} classes  `walk.mjs#packSystems` of the classes pack
 * @returns {boolean}
 */
export function rulesPackCarriesTraining(chapters, classes) {
  const options = chapterText(chapters, "02-CHARACTER-OPTIONS");
  const equipment = chapterText(chapters, "08-EQUIPMENT");
  if (options === null || equipment === null) return false;
  if (equipment.includes(OLD_IMPLEMENTS_SENTENCE)) return false;
  for (const id of Object.keys(OLD_WEAPONS)) {
    const row = classes?.byIdentifier?.get?.(id)?.weapons;
    if (typeof row !== "string" || !options.includes(row)) return false;
  }
  return true;
}

export async function migrate(log = console.log) {
  const table = await packSystems(CLASSES);
  // A pack that predates the new rows DEFERS: it never throws, because a throw is a console error on
  // every load, and it never answers 0, which would stamp the world past 0.19.4 untouched.
  if (!packCarriesTraining(table)) {
    return { deferred: true, reason: game.i18n.localize("AZEROTH.Migration.WeaponTrainingPackStale") };
  }
  // The rules pack is judged before anything is written, so a stale one defers the whole step.
  const rules = game.packs.get(RULES_PACK) ?? null;
  if (rules) {
    const documents = await rules.getDocuments();
    const chapters = documents.map(d => ({ name: d.name, pages: [...(d.pages ?? [])].map(p => ({ text: p.text?.content ?? "" })) }));
    if (!rulesPackCarriesTraining(chapters, table)) {
      return { deferred: true, reason: game.i18n.localize("AZEROTH.Migration.WeaponTrainingRulesStale") };
    }
  }
  const touched = await walkWorld({ item: doc => classItemUpdate(doc, table, log) }, log);
  if (!rules) return touched;
  const { repairRulesJournals } = await import("../applications/rules-journals.mjs");
  const journals = await repairRulesJournals(log);
  return touched + (journals?.pages ?? 0);
}
