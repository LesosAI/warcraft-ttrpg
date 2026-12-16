/**
 * What the three-classes build (0.19.0: the Spellbreaker, the Soulwarden and the Voidcaller) ADDED to the packs,
 * for a frozen migration's test that reads the live pack.
 *
 * A migration is frozen at its own release: 0.12.26, 0.12.27, 0.15.3.1, 0.18.5.2 and 0.18.10 answer for the pack
 * as it stood when they shipped, so a spell, talent, class or creature label the three classes added is taken out
 * of what they are held to, the way `0.18.9-bestiary-rebalance.mjs#withoutRebalance`,
 * `0.16.2.4-bestiary-health.mjs#withoutRaise` and `0.18.4-bestiary-reload.mjs#withoutReload` put a later pass back.
 * Nothing at runtime imports this module, and no migration's behaviour reads it. The one table a migration does read,
 * the Spellbreaker creature's renamed labels, lives in `0.19.0-three-classes.mjs` (step 3) and is re-exported here.
 *
 * The lists are pinned by hand and held to the pack both ways by `0.19.0-three-classes.added.test.mjs`, so a spell
 * the three classes add later, or one this list names that the pack lost, fails there by name.
 */

import { THREE_CLASSES, THREE_CLASS_RENAMED_ABILITIES } from "./0.19.0-three-classes.mjs";

export { THREE_CLASS_RENAMED_ABILITIES };

/** The 36 spells 07 gained with the three classes: the Spellbreaker's eight Arcane, the Voidcaller's 28 Shadow. */
export const THREE_CLASS_SPELLS = Object.freeze([
  // The Spellbreaker (Arcane, tiers 1 to 3).
  "mana-fetter", "mana-pulse", "quick-ward", "ley-circle", "mana-rebuke", "sapping-thread", "mana-void", "shared-ward",
  // The Voidcaller (Shadow, tiers 1 to 5).
  "clutching-dark", "false-friend", "glimpse", "gnawing-whisper", "lidless-watch", "overheard-thoughts", "shudder",
  "unsound-word", "gibbering-chorus", "lure-of-the-deep", "night-terror", "pall-of-whispers", "seizing-dark",
  "voice-that-breaks", "what-the-walls-heard", "breaking-point", "devouring-dark", "drowning-dark", "hollow-calm",
  "riot-of-voices", "the-ground-opens", "between-the-walls", "lost-in-the-dark", "sight-of-the-deep", "the-deep-rises",
  "gaze-of-cthun", "madness-of-yogg-saron", "nzoths-maw"
]);

/** The nine talent branches 04 gained, three a class, in 04's order. */
export const THREE_CLASS_BRANCHES = Object.freeze([
  "Magebane", "Violet Warden", "Nullblade",
  "Shield of Valor", "Wings of Eyir", "Bearer of the Fallen",
  "Terror", "Madness", "The Thing Beneath"
]);


const SPELLS = new Set(THREE_CLASS_SPELLS);
const FOLDERS = new Set([...THREE_CLASSES, ...THREE_CLASS_BRANCHES]);

/**
 * Whether a pack document (a whole YAML source: `_key`, `name`, `type`, `system`) is one the three classes added.
 * A spell by identifier; a talent by its class; a class item by name; a talents folder by its class or branch name.
 *
 * @param {object} doc
 * @returns {boolean}
 */
export function addedByThreeClasses(doc) {
  if (!doc || typeof doc !== "object") return false;
  if (typeof doc._key === "string" && doc._key.startsWith("!folders!")) return FOLDERS.has(doc.name);
  if (doc.type === "spell") return SPELLS.has(doc.system?.identifier);
  if (doc.type === "talent") return THREE_CLASSES.includes(doc.system?.className);
  if (doc.type === "class") return THREE_CLASSES.includes(doc.name);
  return false;
}

/**
 * A pack's documents less the ones the three classes added.
 *
 * @param {object[]} docs
 * @returns {object[]}
 */
export function withoutThreeClasses(docs) {
  return (docs ?? []).filter(doc => !addedByThreeClasses(doc));
}

/**
 * A class list with the three classes taken out, in its own order (a race's `classes`, a spell's `classes`).
 *
 * @param {string[]} classes
 * @returns {string[]}
 */
export function withoutThreeClassNames(classes) {
  return (classes ?? []).filter(name => !THREE_CLASSES.includes(name));
}

/**
 * A creature's system with the three classes' label renames put back (a copy). A creature the build did not rename
 * is returned as a copy, unchanged.
 *
 * @param {object} system
 * @param {string} name  the creature's pack name
 * @returns {object}
 */
export function withoutThreeClassRenames(system, name) {
  const out = JSON.parse(JSON.stringify(system ?? {}));
  const renames = THREE_CLASS_RENAMED_ABILITIES[name];
  if (!renames) return out;
  for (const key of ["creatureAbilities", "bossActions"]) {
    for (const row of Array.isArray(out[key]) ? out[key] : []) {
      if (row && Object.hasOwn(renames, row.name)) row.name = renames[row.name];
    }
  }
  return out;
}
