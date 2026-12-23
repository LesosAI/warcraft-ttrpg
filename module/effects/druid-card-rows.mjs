/**
 * **02's OAKSKIN, A ROW ON THE INCOMING CARD** (0.20.0; the Druid rework's Phase 4): *As a Reaction when an attack
 * or a spell deals damage to you, spend 3 Mana.* An attack's or a spell's card is drawn on every client, and this
 * adds, at render time and before `dice/chat.mjs` strips what a client may not press, one row for every target row
 * whose creature holds Oakskin and which the law would let it answer (`effects/druid-rework.mjs#oakskinCardRefusal`).
 * The row carries `data-reaction-owner`, so only a client owning that creature keeps it (D-693, D-779); its button
 * is `druidOakskin`, which presses the feature's own door with the card and the row as its answers.
 *
 * Kept apart from `effects/druid-rework.mjs` so the render hook imports nothing that reaches the workflows.
 */

import { classFeatureOnUse } from "../rules/class-features.mjs";
import { OAKSKIN, oakskinAmount, oakskinRefusal } from "../rules/druid-rework.mjs";

/** The creature a card's target row names, or null (the token's own actor first). */
function rowActorOf(row) {
  if (!row) return null;
  if (row.sceneId && row.tokenId) {
    const doc = game.scenes?.get(row.sceneId)?.tokens?.get(row.tokenId) ?? null;
    if (doc?.actor) return doc.actor;
  }
  return row.actorId ? game.actors?.get(row.actorId) ?? null : null;
}

/** The Oakskin feature a creature holds, or null. */
export function oakskinFeatureOf(actor) {
  return (actor?.items ?? []).find(i => i.type === "feature"
    && classFeatureOnUse(i.system?.className ?? "", i.name)?.druid?.kind === "oakskin") ?? null;
}

/**
 * Add Oakskin's rows to a card being drawn. Nothing for a card that is neither an attack's nor a spell's.
 *
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
export function showOakskin(message, html) {
  const flags = message?.flags?.["azeroth-rpg"] ?? {};
  if (!OAKSKIN.kinds.includes(flags.kind) || flags.notAttack === true || flags.parry) return;
  const card = html?.querySelector?.(".azeroth-card");
  if (!card) return;
  const targets = Array.isArray(flags.targets) ? flags.targets : [];
  targets.forEach((row, index) => {
    const actor = rowActorOf(row);
    const feature = oakskinFeatureOf(actor);
    if (!feature) return;
    const refused = oakskinRefusal({
      named: true, kind: flags.kind, notAttack: false, own: true,
      row: flags.damageByTarget?.[index] ?? null, stage: flags.attackResolution?.targets?.[index]?.stage ?? null
    });
    if (refused) return;
    if (actor.getFlag?.("azeroth-rpg", "mitigate")?.messageId === message.id) return;
    const block = document.createElement("div");
    block.className = "azeroth-card-actions azeroth-druid-oakskin";
    block.dataset.reactionOwner = actor.uuid;
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.action = "druidOakskin";
    button.dataset.targetIndex = String(index);
    button.dataset.featureId = feature.id;
    button.textContent = game.i18n.format("AZEROTH.Druid.Oakskin.Button", {
      feature: feature.name, name: row?.name ?? actor.name, n: oakskinAmount(actor.system?.tier ?? 1)
    });
    block.append(button);
    card.append(block);
  });
}
