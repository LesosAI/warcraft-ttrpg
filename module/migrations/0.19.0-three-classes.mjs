/**
 * Migration to 0.19.0 - the Spellbreaker, the Soulwarden and the Voidcaller, the seventeenth to nineteenth
 * classes (the three-classes plan; D-2250 to D-2261).
 *
 * Every document is read against its PACK COPY, never against `undefined` (D-665):
 *
 * 1. **A held race opens the classes 02 §3's matrix gives it.** A race item a character already holds keeps
 *    its own `classes` list, which `rules/guise.mjs#raceOpensClass` and the creator read, so a held race whose
 *    list is the pack's less one or more of the three takes the pack's list. A GM's own list (one that drops
 *    or adds any other class) is left alone. The matrix: the Spellbreaker to the Blood Elf, the Human and the
 *    Gnome; the Soulwarden to the Human, the Dwarf, the Night Elf, the Gnome, the Orc, the Tauren, the Troll,
 *    the Blood Elf, the Goblin and the Ogre; the Voidcaller to the Human, the Dwarf, the Gnome, the Orc, the
 *    Troll, the Ogre and the Forsaken.
 * 2. **The rules chapters the world already imported** are brought up to the book whose 02 §7 counts
 *    nineteen classes, as 0.18.0 did for sixteen.
 * 3. **A world's Spellbreaker creature takes 14's renamed ability labels** (FIX-2, R3 minor 4; D-2321): *Spell Steal*
 *    is *Arcane Siphon* and *Feedback* is *Feedback Strike*, the class's own names, which the creature animation
 *    table is keyed by. A row is renamed only where its description is still the pack copy's word for word, so a
 *    GM's own row keeps its label; a row already renamed is left, and a second run writes nothing.
 *
 * **Nothing is stored for the new Mana chart** (D-2250; the lead: *"the mana per level changes for full and
 * half casters should be built and applied to all classes as part of this class effort"*). A Mana maximum
 * is derived (`progression.mjs#powerMax`), never stored, and the per-level chart is never below the old
 * band at any level, so no stored current value stands above its new maximum. A character whose maximum
 * rose keeps its current Mana until its next rest refills it (MY READING: a migration tops nobody up).
 * **Nor for the three new pools**: `classes[].momentum.schools` is a schema field with an initial of 0 in
 * every school, so an old world reads an empty record, and a stored Spellcharge value with no record reads
 * as Arcane points (`rules/spellcharge.mjs#recordFor`, MY READING).
 *
 * **A RACES PACK BUILT BEFORE THE THREE CLASSES' BOOK DEFERS THE STEP** (the professions review's M1,
 * `index.mjs#migrationOutcome`): no race names one of the three, so the migration answers `{deferred: true}`,
 * writes nothing and leaves the world's setting where it was, and runs again on the next load once the packs
 * are rebuilt. 0.18.0 warned and stamped instead, which left a world loaded before the rebuild past the step
 * for good (MY READING: deferring is the safer of the two shapes the chain offers). A rules pack whose 02 §7
 * counts fewer than nineteen warns and stamps nothing (D-758's rule). Nothing throws. Every document touched is
 * logged by `walkWorld`; a second run writes nothing.
 */

import { packCopy, packSystems, rawSystem, walkWorld } from "./walk.mjs";

/** The classes this release adds (02 §7), in 02's order. */
export const THREE_CLASSES = Object.freeze(["Spellbreaker", "Soulwarden", "Voidcaller"]);

/** The class count of the book step 2 brings a world up to. */
export const THREE_CLASSES_CLASS_COUNT = 19;

/**
 * The Spellbreaker creature's two ability labels 14 renamed to the Spellbreaker class's feature names; every
 * number and every word after the label is unchanged. New label to old, by creature.
 */
export const THREE_CLASS_RENAMED_ABILITIES = Object.freeze({
  Spellbreaker: Object.freeze({ "Arcane Siphon": "Spell Steal", "Feedback Strike": "Feedback" })
});

/**
 * The update one held creature takes for 14's renamed labels, or null (step 3): a stored row under an old label
 * whose description is the pack copy's own row under the new label, and no row already under the new label.
 *
 * @param {object|null} raw   the creature's stored `system`
 * @param {object|null} pack  its pack copy's `system`
 * @param {Record<string, string>|null} renamed  new label to old
 * @returns {object|null}
 */
export function buildRenamedAbilitiesUpdate(raw, pack, renamed) {
  const rows = Array.isArray(raw?.creatureAbilities) ? raw.creatureAbilities : null;
  const packRows = Array.isArray(pack?.creatureAbilities) ? pack.creatureAbilities : null;
  if (!rows || !packRows || !renamed || typeof renamed !== "object") return null;
  let changed = false;
  const next = rows.map(row => {
    const pair = Object.entries(renamed).find(([fresh, old]) => row?.name === old && !rows.some(r => r?.name === fresh));
    if (!pair) return row;
    const packRow = packRows.find(p => p?.name === pair[0]);
    if (!packRow || String(packRow.description ?? "") !== String(row.description ?? "")) return row;
    changed = true;
    return { ...row, name: pair[0] };
  });
  return changed ? { "system.creatureAbilities": next } : null;
}

/** The rules compendium's key (`applications/rules-journals.mjs#RULES_PACK`). */
const RULES_PACK = "azeroth-rpg.rules";

/**
 * A held list widened to the pack's where the pack added one or more of the three classes and nothing else,
 * or null.
 *
 * @param {string[]|null} held
 * @param {string[]|null} pack
 * @returns {string[]|null}
 */
export function widenedForThree(held, pack) {
  if (!Array.isArray(held) || !Array.isArray(pack)) return null;
  const added = pack.filter(c => !held.includes(c));
  if (!added.length || !added.every(c => THREE_CLASSES.includes(c))) return null;
  const kept = held.every(c => pack.includes(c));
  return kept ? [...pack] : null;
}

/**
 * The update one held race takes, or null (step 1).
 *
 * @param {object|null} raw   the held race's stored `system`
 * @param {object|null} pack  its pack copy's `system`
 * @returns {object|null}
 */
export function buildThreeClassesRaceUpdate(raw, pack = null) {
  if (!raw || typeof raw !== "object" || !pack || typeof pack !== "object") return null;
  const classes = widenedForThree(raw.classes, pack.classes);
  return classes ? { "system.classes": classes } : null;
}

/** Whether the races pack opens any of the three: a race's list names one. */
export function racePackCarriesThree(table) {
  for (const sys of table?.byIdentifier?.values?.() ?? []) {
    if (Array.isArray(sys?.classes) && sys.classes.some(c => THREE_CLASSES.includes(c))) return true;
  }
  return false;
}

export async function migrate(log = console.log) {
  let touched = 0;
  const races = await packSystems("azeroth-rpg.races");
  const racesReady = racePackCarriesThree(races);
  if (!racesReady) return { deferred: true, reason: game.i18n.localize("AZEROTH.Migration.ThreeClassesPackStale") };
  {
    touched += await walkWorld({
      item: doc => {
        if (doc.type !== "race") return null;
        const raw = rawSystem(doc);
        const update = buildThreeClassesRaceUpdate(raw, packCopy(races, raw, doc.name));
        if (update) log(`azeroth-rpg | 0.19.0: ${doc.name} opens ${update["system.classes"].filter(c => THREE_CLASSES.includes(c)).join(", ")}`);
        return update;
      }
    }, log);
  }
  // 3. A world's Spellbreaker creature takes 14's renamed labels (FIX-2, R3 minor 4), against its pack copy.
  {
    const bestiary = await packSystems("azeroth-rpg.bestiary");
    touched += await walkWorld({
      actor: doc => {
        if (doc.type !== "npc") return null;
        const raw = rawSystem(doc);
        const pack = packCopy(bestiary, raw, doc.name);
        const renamed = THREE_CLASS_RENAMED_ABILITIES[doc.name] ?? null;
        const update = buildRenamedAbilitiesUpdate(raw, pack, renamed);
        if (update) log(`azeroth-rpg | 0.19.0: ${doc.name} takes 14's renamed ability labels`);
        return update;
      }
    }, log);
  }
  // 2. The rules chapters, keyed on the class COUNT (the Necromancer plan's finding 6).
  const { rulesPackCountsClasses } = await import("../rules/rules-journal-repair.mjs");
  const pack = game.packs.get(RULES_PACK);
  if (!pack) return touched;
  const documents = await pack.getDocuments();
  const chapters = documents.map(d => ({ name: d.name, pages: [...d.pages].map(p => ({ name: p.name })) }));
  if (!rulesPackCountsClasses(chapters, THREE_CLASSES_CLASS_COUNT)) {
    console.warn(`azeroth-rpg | ${RULES_PACK} predates the three classes' book (02 §7 counts fewer than nineteen classes), so no held chapter was brought up to it. `
      + "Run `npm run packs:parse` and `npm run packs:build`, restart the server, set `migrationVersion` back below 0.19.0 and reload.");
    return touched;
  }
  const { repairRulesJournals } = await import("../applications/rules-journals.mjs");
  const journals = await repairRulesJournals(log);
  return touched + (journals?.pages ?? 0);
}
