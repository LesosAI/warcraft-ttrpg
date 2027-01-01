/**
 * Migration to 0.23.0: recipes, and the lead's numbers for the blessing that gives Mana (D-2641, D-2642).
 *
 * 1. A held Sharpening stone or Weightstone takes the pack's craft stamp: Blacksmithing makes both now, and Alchemy
 *    still does. Only where the held copy still holds the stamp 0.22.0 gave it.
 * 2. The Paladin's class item takes Blessing of Wisdom's new words, and a held Greater Blessing its own, **only
 *    where the held copy still holds 0.22.0's text**. What a blessing GIVES reads the system's own table, so it is
 *    right in every world before this runs. The held Blessing feature follows its class at world load (D-621).
 * 3. Learned recipes need nothing: no character has learned one yet.
 *
 * **A PACK BUILT BEFORE 0.23.0 DEFERS AND WRITES NOTHING** (D-758). Idempotent.
 */

import { packSystems, rawSystem, walkWorld } from "./walk.mjs";

export const VERSION = "0.23.0";

export const STONES = Object.freeze(["sharpening-stone", "weightstone"]);

/** The stamp both stones carried through 0.22.0. */
export const OLD_STAMP = Object.freeze({ trade: "alchemy", tier: 1, reagents: Object.freeze([]), family: "metal", sundry: "charcoal-and-flux", alt: Object.freeze([]) });

export const OLD_WISDOM = "the target regains 1 Mana, or 2 from tier 3. When";
export const NEW_WISDOM = "the target regains 1 Mana. When";

const KINGS = "<strong>Blessing of Kings</strong>";
const WISDOM = "<strong>Blessing of Wisdom</strong>";
export const OLD_GREATER = `${KINGS}, and your tier more with ${WISDOM}.`;
export const NEW_GREATER = `${KINGS}. ${WISDOM} gives 2 Mana at each turn instead of 1, and your tier more Mana at a Short Rest.`;

const oldStamp = craft => craft?.trade === OLD_STAMP.trade && craft.tier === 1 && !craft.reagents?.length
  && craft.family === OLD_STAMP.family && craft.sundry === OLD_STAMP.sundry && !craft.alt?.length;

/** The stone's new stamp, or null where this is no stone, holds a GM's own stamp, or is already right. */
export function stoneStamp(stored, pack) {
  if (!STONES.includes(stored?.identifier) || pack?.craft?.trade !== "blacksmithing" || !oldStamp(stored.craft)) return null;
  return structuredClone(pack.craft);
}

/** The Paladin's feature rows with Blessing of Wisdom's new words, or null. */
export function wisdomRows(stored) {
  if (stored?.identifier !== "paladin" || !Array.isArray(stored.features) || !stored.features.some(r => r?.description?.includes?.(OLD_WISDOM))) return null;
  return stored.features.map(r => (r?.description?.includes?.(OLD_WISDOM) ? { ...r, description: r.description.replace(OLD_WISDOM, NEW_WISDOM) } : r));
}

/** Greater Blessing's new text, or null where it is another talent, the GM's own words, or already right. */
export function greaterText(stored, pack) {
  if (stored?.className !== "Paladin" || stored.identifier !== "greater-blessing" || !pack?.effect?.includes(NEW_GREATER)) return null;
  return stored.effect === pack.effect.replace(NEW_GREATER, OLD_GREATER) ? pack.effect : null;
}

/** A talent's or a stone's `system` with this release's words taken out, for an earlier migration's frozen comparison. */
export function withoutRecipeWords(system) {
  if (system?.className === "Paladin" && system.identifier === "greater-blessing") return { ...system, effect: system.effect.replace(NEW_GREATER, OLD_GREATER) };
  if (STONES.includes(system?.identifier) && system.craft?.trade === "blacksmithing") return { ...system, craft: structuredClone(OLD_STAMP) };
  return system;
}

/** Whether a pack item is one this release added: a recipe, or a thing only a recipe teaches. */
export const addedByRecipes = system => Boolean(system?.recipe) || [system?.craft, ...(system?.craft?.alt ?? [])].some(c => c?.learned === true);

/** What the packs still lack, by name: an empty list is a pack this can read. */
export function missingFromPacks({ talents, classes, gear }) {
  const missing = STONES.filter(id => gear.get(id)?.craft?.trade !== "blacksmithing");
  if (!talents.get("greater-blessing")?.effect?.includes(NEW_GREATER)) missing.push("greater-blessing");
  if (!JSON.stringify(classes.get("paladin")?.features ?? []).includes(NEW_WISDOM)) missing.push("paladin");
  return missing;
}

export async function migrate(log = console.log) {
  const talents = (await packSystems("azeroth-rpg.talents")).byIdentifier;
  const classes = (await packSystems("azeroth-rpg.classes")).byIdentifier;
  const gear = (await packSystems("azeroth-rpg.gear")).byIdentifier;
  const missing = missingFromPacks({ talents, classes, gear });
  if (missing.length) {
    console.warn(`azeroth-rpg | ${VERSION}: the packs predate this release (${missing.join(", ")}), so nothing was changed.`);
    return { deferred: true, reason: game.i18n.localize("AZEROTH.Migration.RecipesPackStale") };
  }
  return walkWorld({
    item: doc => {
      const raw = rawSystem(doc);
      const update = doc.type === "gear" ? { key: "craft", value: stoneStamp(raw, gear.get(raw?.identifier)) }
        : doc.type === "class" ? { key: "features", value: wisdomRows(raw) }
          : doc.type === "talent" ? { key: "effect", value: greaterText(raw, talents.get(raw?.identifier)) } : null;
      if (!update?.value) return null;
      log(`azeroth-rpg | ${VERSION}: ${doc.name} (${doc.id}) takes the book's new ${update.key}`);
      return { [`system.${update.key}`]: update.value };
    }
  }, log);
}
