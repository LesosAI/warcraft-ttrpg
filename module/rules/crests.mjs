/**
 * The class crests behind the talent tree (D-758).
 *
 * Eleven 320x320 PNGs in `assets/art/classes/crest/`, TRACKED in git and read by
 * nothing until the tree took one as its watermark - WoW's talent frame draws
 * the class's art behind the icons, and these are this system's nearest thing.
 * **The Chromatic Champion's is a PLACEHOLDER** (O-250): WoW has no crest for a
 * class it never shipped, so it is the prismatic-scale icon
 * (`inv_tradeskill_skinning_prismaticscale`) set in a disc until real art lands.
 * **The Chronomancer's is one too** (O-261): `INV_Relics_Hourglass`, a WoW
 * hourglass, set in a disc the same way (the drafts' item 21, D-862).
 * **The Death Knight's is one too** (O-330): WoW does have a Death Knight crest, but
 * not in the icon set this repository vendors, so it is `Spell_DeathKnight_Festering
 * Strike` set in a disc the same way until real art lands (D-942).
 * **The Necromancer's is generated art** (the plan's Phase 0 item 13): WoW has no Necromancer
 * class, so the art team made one, framed as the Warlock's is (`assets/MANIFEST.md`).
 *
 * **A path is answered only for a crest that is on disk.** An `<img>` that
 * 404s is a console error, and the smoke run fails on one (CLAUDE.md §16), so
 * an identifier this list does not hold answers `null` and the tree draws no
 * crest at all rather than a broken one. `crests.test.mjs` holds the list
 * against the class pack and against the folder in both directions.
 *
 * Pure: no Foundry imports.
 */

/**
 * The nineteen class identifiers that have a crest, as `packs-src/classes` spells them. The Sovereign's
 * placeholder (D-1195) was replaced by generated art. **The Demon Hunter's is generated art** (the Demon
 * Hunter plan's Phase 0: two crossed warglaives over a horned demon skull with a fel-green blindfold
 * band; `docs/design/DEMON-HUNTER-ART-GENERATIONS-2026-11.json`). **The Witch Hunter's is generated art** (the
 * lead: *"The crest to use the witch hunter hat, sword, and potion"*; `docs/design/WITCH-HUNTER-ART-GENERATIONS-2026-11.json`). **The Spellbreaker's, the Soulwarden's and the Voidcaller's are
 * generated art** (the three-classes plan's art phase; `assets/MANIFEST.md`).
 */
export const CLASS_CRESTS = Object.freeze([
  "chromatic-champion", "chronomancer", "death-knight", "demon-hunter", "druid", "mage", "necromancer", "paladin", "priest", "ranger", "rogue", "shaman", "sovereign", "soulwarden", "spellbreaker", "voidcaller", "warlock", "warrior", "witch-hunter"
]);

/** Where the crests are served from, relative to Foundry's route root. */
export const CREST_ROOT = "systems/azeroth-rpg/assets/art/classes/crest";

/**
 * The crest image for a class identifier, or null.
 *
 * STRICT: the identifier is matched as the class pack spells it and nothing
 * is guessed. A caller holding only a display name slugs it first.
 *
 * @param {string|null|undefined} identifier  e.g. `"warrior"`
 * @returns {string|null}
 */
export function crestPath(identifier) {
  if (typeof identifier !== "string" || !CLASS_CRESTS.includes(identifier)) return null;
  return `${CREST_ROOT}/${identifier}.png`;
}
