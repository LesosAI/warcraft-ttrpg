/**
 * **THE TARGETS LINE A CARD BUILDER HANDS ITS TEMPLATE** (D-2238): `rules/card-targets.mjs`'s
 * line with its words read from `lang/en.json`. Every builder of an attack, spell, feature or
 * maneuver card that records targets passes `targetsLine: cardTargetsLine(...)`, and a census in
 * `rules/card-targets.test.mjs` fails a builder that renders `targets` without it.
 *
 * Reads `game` only when called, so it imports under Vitest.
 */

import { targetsLine } from "../rules/card-targets.mjs";

/** The localised words the pure line takes. */
export function cardTargetsBag() {
  const i18n = globalThis.game?.i18n;
  return {
    line: i18n?.localize("AZEROTH.Card.Targets.Line") ?? "{who} targets {targets} with {what}.",
    many: i18n?.localize("AZEROTH.Card.Targets.Many") ?? "{name} ×{count}",
    separator: i18n?.localize("AZEROTH.Card.Targets.Separator") ?? ", "
  };
}

/**
 * The line for a card, or null.
 *
 * @param {Actor|null} actor   who acted (`speakerName` is its name on every card)
 * @param {Array<object>} targets  the card's target snapshots (`name`, `tokenId`, `sceneId`, `actorId`)
 * @param {string} what  the weapon, row, spell, feature or item's name, as the card's title prints it
 */
export function cardTargetsLine(actor, targets, what) {
  const self = actor ? (actor.isToken ? { tokenId: actor.token?.id ?? null } : { actorId: actor.id ?? null }) : null;
  return targetsLine({ who: actor?.name ?? "", what, targets: targets ?? [], self }, cardTargetsBag());
}
