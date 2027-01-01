/**
 * Migration to 0.23.1: the Skull of Gul'dan's Damage Rating and five dishes' materials (D-2650, D-2651).
 *
 * 1. A held Skull of Gul'dan still at 0.23.0's Rating of 2 takes the pack's 4. A GM's own number stays.
 * 2. A held copy of one of the five dishes takes the pack's craft stamp where it still holds 0.23.0's reagents.
 * 3. A held dish or its recipe takes the pack's description where it still names the old materials or the old words.
 *    What a recipe asks for is read off the pack, so it is right in every world before this runs.
 *
 * **A PACK BUILT BEFORE 0.23.1 DEFERS AND WRITES NOTHING** (D-758). Idempotent.
 */

import { packSystems, rawSystem, walkWorld } from "./walk.mjs";

export const VERSION = "0.23.1";

export const SKULL = "the-skull-of-guldan";
export const OLD_RATING = 2;
export const NEW_RATING = 4;

/** 0.23.0's reagents, by dish, and the words its recipe printed them in. */
export const OLD_DISHES = Object.freeze({
  "stranglethorn-jungle-feast": { reagents: { "tiger-meat": 2, "raptor-flesh": 1, "soothing-spices": 1, "spring-water": 1 },
    words: "2 Tiger meat, 1 Raptor flesh, 1 Soothing spices, 1 Spring water" },
  "searing-gorge-pepper-roast": { reagents: { "thunder-lizard-tail": 2, "hot-spices": 2, firebloom: 1, "small-flame-sac": 1 },
    words: "2 Thunder lizard tail, 2 Hot spices, 1 Firebloom, 1 Small flame sac" },
  "blessed-sunfruit-platter": { reagents: { sungrass: 1, "golden-sansam": 1, "shiny-red-apple": 4, "soothing-spices": 1, "ice-cold-milk": 1 },
    words: "1 Sungrass, 1 Golden sansam, 4 Shiny red apple, 1 Soothing spices, 1 Ice cold milk" },
  "plaguewood-hearth-pie": { reagents: { "giant-egg": 2, "red-wolf-meat": 2, plaguebloom: 1, "soothing-spices": 1 },
    words: "2 Giant egg, 2 Red wolf meat, 1 Plaguebloom, 1 Soothing spices", lore: "crust over red wolf and egg" },
  "winterspring-hunters-platter": { reagents: { "winter-squid": 2, "tender-wolf-meat": 2, icecap: 1, "soothing-spices": 1 },
    words: "2 Winter squid, 2 Tender wolf meat, 1 Icecap, 1 Soothing spices" }
});

const sameReagents = (list, old) => Array.isArray(list) && list.length === Object.keys(old).length
  && list.every(r => old[r?.identifier] === r?.count);
const flat = s => String(s ?? "").replace(/\s+/g, " ");

/** The `system` changes one held weapon or piece of gear takes, or null. */
export function changesFor(stored, pack) {
  if (!stored || !pack) return null;
  if (stored.identifier === SKULL) return stored.rating === OLD_RATING && pack.rating === NEW_RATING ? { rating: NEW_RATING } : null;
  const recipe = String(stored.identifier ?? "").startsWith("recipe-");
  const old = OLD_DISHES[String(stored.identifier ?? "").replace(/^recipe-/, "")];
  if (!old) return null;
  const out = {};
  if (!recipe && stored.craft?.trade === pack.craft?.trade && sameReagents(stored.craft.reagents, old.reagents) && !sameReagents(pack.craft.reagents, old.reagents)) {
    out.craft = structuredClone(pack.craft);
  }
  const said = recipe ? old.words : old.lore;
  if (said && flat(stored.description).includes(said) && !flat(pack.description).includes(said)) out.description = pack.description;
  return Object.keys(out).length ? out : null;
}

/** What the packs still hold from before this release, by identifier: an empty list is a pack this can read. */
export function staleInPacks({ weapons, gear }) {
  const stale = weapons.get(SKULL)?.rating === NEW_RATING ? [] : [SKULL];
  for (const [id, old] of Object.entries(OLD_DISHES)) {
    const pack = gear.get(id);
    if (!pack?.craft || sameReagents(pack.craft.reagents, old.reagents)) stale.push(id);
  }
  return stale;
}

export async function migrate(log = console.log) {
  const weapons = (await packSystems("azeroth-rpg.weapons")).byIdentifier;
  const gear = (await packSystems("azeroth-rpg.gear")).byIdentifier;
  const stale = staleInPacks({ weapons, gear });
  if (stale.length) {
    console.warn(`azeroth-rpg | ${VERSION}: the packs predate this release (${stale.join(", ")}), so nothing was changed.`);
    return { deferred: true, reason: game.i18n.localize("AZEROTH.Migration.SkullPackStale") };
  }
  return walkWorld({
    item: doc => {
      if (doc.type !== "weapon" && doc.type !== "gear") return null;
      const raw = rawSystem(doc);
      const changes = changesFor(raw, (doc.type === "weapon" ? weapons : gear).get(raw?.identifier));
      if (!changes) return null;
      log(`azeroth-rpg | ${VERSION}: ${doc.name} (${doc.id}) takes the book's new ${Object.keys(changes).join(" and ")}`);
      return Object.fromEntries(Object.entries(changes).map(([k, v]) => [`system.${k}`, v]));
    }
  }, log);
}
