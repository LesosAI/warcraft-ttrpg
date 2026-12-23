/**
 * **THE RANGER'S PACK AND WILD AS AURA SOURCES** (02's Aspect of the Pack and
 * Aspect of the Wild; 04's Pack Tactics and Master of the Land; the Rogue,
 * Druid and Ranger rework). `effects/auras.mjs#auraSourcesOf` reads these, so
 * the one aura door lays and lifts the Speed and the Ward, and nothing else
 * writes them. The law is `rules/aspects.mjs#aspectAuraSources`; this module
 * only reads the actor and names the source, and imports no effect module, so
 * the aura door may import it without a cycle.
 */

import { ASPECT_FLAG, aspectAuraSources, aspectFacts, takenClauses } from "../rules/aspects.mjs";

/** The two Aspects' pictures, from core's own icons. */
export const ASPECT_ICONS = Object.freeze({
  pack: "icons/creatures/mammals/wolf-howl-moon-gray.webp",
  wild: "icons/magic/nature/leaf-glow-green.webp"
});

/**
 * The sources a Ranger holding the Pack or the Wild offers, named for the
 * Aspect, in the Aspect's words.
 *
 * @param {Actor} actor
 * @returns {Array<object>}
 */
export function aspectAuraSourcesOf(actor) {
  if (!actor || actor.type !== "character") return [];
  const raw = actor.getFlag?.("azeroth-rpg", ASPECT_FLAG) ?? null;
  if (!raw) return [];
  const facts = aspectFacts(raw);
  if (!facts.aspects.includes("pack") && !facts.aspects.includes("wild")) return [];
  const clauses = takenClauses(actor.takenTalents?.() ?? []);
  const i18n = globalThis.game?.i18n;
  return aspectAuraSources({ uuid: actor.uuid, facts, clauses }).map(source => ({
    ...source,
    name: i18n?.localize?.(`AZEROTH.Aspect.Name.${source.aspect}`) ?? source.aspect,
    origin: actor.uuid,
    img: ASPECT_ICONS[source.aspect],
    text: i18n?.localize?.(`AZEROTH.Aspect.Effect.${source.aspect}`) ?? ""
  }));
}
