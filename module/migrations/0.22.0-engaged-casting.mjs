/**
 * Migration to 0.22.0: the words of Blessing of Wisdom and of the seven talents that now ignore the Bane for
 * being Engaged (D-2634, D-2636).
 *
 * 1. A talent takes its pack copy's text, and the Paladin's class item its Blessing row, **only where the held
 *    copy still holds the old pack text**. A GM's own words are kept. What the talents DO reads the system's own
 *    tables, so it is right in every world before this runs.
 * 2. The held Blessing feature follows its class at world load (`AzerothActor#syncClassFeatures`, D-621).
 * 3. Gathered materials two to a slot and trading need nothing here: bag slots are derived, and no trade stands.
 *
 * **A PACK BUILT BEFORE 0.22.0 DEFERS AND WRITES NOTHING** (D-758). Idempotent.
 */

import { packSystems, rawSystem, walkWorld } from "./walk.mjs";

export const VERSION = "0.22.0";

/** The seven, by class (as `className` stores it, the printed name) and identifier, and the schools each one's new sentence names. */
export const ENGAGED_TALENTS = Object.freeze({
  "Paladin/zealotry": "Holy",
  "Death Knight/crimson-coil": "Death and Shadow",
  "Death Knight/chill-of-the-grave": "Death and Frost",
  "Demon Hunter/demonic-visage": "Fel",
  "Spellbreaker/warding-drill": "Arcane",
  "Shaman/flametongue": "Fire",
  "Shaman/maelstrom": "Nature"
});

const sentence = schools => ` Your ${schools} Casting Tests ignore the Bane for being Engaged.`;

/** The words as they stand now: 0.23.0 took *or 2 from tier 3* out (D-2641), and a world still behind this step takes today's text. */
const NEW_WISDOM = "at the start of each of its turns in a fight, the target regains 1 Mana. When the target finishes a Short Rest, it also regains Mana equal to twice your tier,";
const OLD_WISDOM = "when the target finishes a Short Rest, it regains Mana equal to twice your tier,";

/** A talent's new text, or null where it is not one of the seven, is the GM's own, or is already right. */
export function talentText(stored, pack) {
  const schools = ENGAGED_TALENTS[`${stored?.className}/${stored?.identifier}`];
  const now = pack?.effect;
  if (!schools || typeof now !== "string" || !now.includes(sentence(schools))) return null;
  return stored.effect === now.replace(sentence(schools), "") ? now : null;
}

/** The Paladin's feature rows with Blessing's new words, or null. */
export function blessingRows(stored) {
  if (stored?.identifier !== "paladin" || !Array.isArray(stored.features)) return null;
  let moved = false;
  const rows = stored.features.map(row => {
    const was = row?.description;
    if (typeof was !== "string" || !was.includes(OLD_WISDOM)) return row;
    moved = true;
    return { ...row, description: was.replace(OLD_WISDOM, NEW_WISDOM) };
  });
  return moved ? rows : null;
}

/** A talent's or a class's `system` with this release's words taken out, for an earlier migration's frozen comparison. */
export function withoutEngagedWords(system) {
  const schools = ENGAGED_TALENTS[`${system?.className}/${system?.identifier}`];
  if (schools && typeof system.effect === "string") return { ...system, effect: system.effect.replace(sentence(schools), "") };
  if (system?.identifier !== "paladin" || !Array.isArray(system.features)) return system;
  return { ...system, features: system.features.map(r => typeof r?.description === "string" ? { ...r, description: r.description.replace(NEW_WISDOM, OLD_WISDOM) } : r) };
}

/** What the packs still lack, by name: an empty list is a pack this can read. */
export function missingFromPacks({ talents, classes }) {
  const missing = Object.entries(ENGAGED_TALENTS).filter(([key, schools]) => !talents.get(key.split("/")[1])?.effect?.includes(sentence(schools))).map(([key]) => key);
  if (!JSON.stringify(classes.get("paladin")?.features ?? []).includes(NEW_WISDOM)) missing.push("paladin");
  return missing;
}

export async function migrate(log = console.log) {
  const talents = (await packSystems("azeroth-rpg.talents")).byIdentifier;
  const classes = (await packSystems("azeroth-rpg.classes")).byIdentifier;
  const missing = missingFromPacks({ talents, classes });
  if (missing.length) {
    console.warn(`azeroth-rpg | ${VERSION}: the packs predate this release (${missing.join(", ")}), so nothing was changed.`);
    return { deferred: true, reason: game.i18n.localize("AZEROTH.Migration.EngagedPackStale") };
  }
  return walkWorld({
    item: doc => {
      const raw = rawSystem(doc);
      const update = doc.type === "talent" ? talentText(raw, talents.get(raw?.identifier)) : doc.type === "class" ? blessingRows(raw) : null;
      if (!update) return null;
      log(`azeroth-rpg | ${VERSION}: ${doc.name} (${doc.id}) takes the book's new words`);
      return doc.type === "talent" ? { "system.effect": update } : { "system.features": update };
    }
  }, log);
}
