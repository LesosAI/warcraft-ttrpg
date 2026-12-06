/**
 * **A HALF-ACTION GIVEN BACK WHERE THE GM'S WRITE AFTER IT FAILED** (O-789; the lead: *"it should,
 * doesn't need to post a card"*). The law is `rules/turn-refund.mjs`; this reads the fight and writes
 * through the combatant's own queued doors (D-761): `restoreAction` on a GM's client, the GM's undo
 * of exactly what was spent, and `grantHalfActions` on an owning player's, since `restoreAction` is
 * the GM's alone. Never a `setFlag` of its own on the budget.
 */

import { manaBack, resummonLanded, turnPaidStamp, turnRefund } from "../rules/turn-refund.mjs";

function combatantOf(actor) {
  const fight = actor?.activeFight?.() ?? null;
  return { fight, combatant: fight ? (fight.getCombatantsByActor?.(actor)?.[0] ?? null) : null };
}

/**
 * The turn an action is about to be paid in, read BEFORE the spend, or null where none will be
 * spent (no fight, or a GM acting out of the creature's turn, `workflows.gmFreeOfTurn`).
 *
 * @param {Actor} actor
 * @param {"half"|"action"|"full"|null} action
 */
export function paidStampFor(actor, action) {
  const { fight, combatant } = combatantOf(actor);
  const gmFree = combatant ? game.system.azeroth.workflows.gmFreeOfTurn?.(actor, combatant, action) === true : false;
  return turnPaidStamp({ action, fight, combatantId: combatant?.id ?? null, gmFree });
}

/**
 * Give back what was paid, where `rules/turn-refund.mjs#turnRefund` says so.
 *
 * @param {Actor} actor
 * @param {{action: string|null, paid: object|null, landed?: boolean}} o
 * @returns {Promise<{given: number, reason: string|null}>}
 */
export async function giveBackTurn(actor, { action = null, paid = null, landed = false } = {}) {
  const { fight, combatant } = combatantOf(actor);
  const now = turnPaidStamp({ action, fight, combatantId: combatant?.id ?? null });
  const judged = turnRefund({ paid, now, landed, isGM: game.user?.isGM === true, owns: combatant?.isOwner === true });
  if (!judged.refund || !combatant) return { given: 0, reason: judged.reason };
  let given = 0;
  if (judged.refund === "restore") {
    for (let i = 0; i < judged.halves; i++) {
      const back = await combatant.restoreAction("half");
      if (!back?.ok) break;
      given += 1;
    }
  } else {
    await combatant.grantHalfActions(judged.halves);
    given = judged.halves;
  }
  return { given, reason: given ? null : "cannot" };
}

/**
 * **A HELD DEMON NOT PLACED GIVES BACK ITS PRICE** (O-789, Bound Demon's summon again;
 * `dice/workflows.mjs#useFeature`). Called where `placeSummon` answered no token: the world is read
 * again (a query can time out after the GM wrote), and where nothing landed the action goes back
 * through `giveBackTurn` and the Mana through the pool queue (`documents/pool-writes.mjs#adjustPool`).
 *
 * @param {Actor} actor  the warlock
 * @param {{demon: Actor, sceneId: string|null, action: string|null, paid: object|null,
 *   mana: {pool: {kind: string, name: string, itemId?: string|null}, amount: number}|null}} o
 * @returns {Promise<{landed: boolean, halves: number, mana: number}>}
 */
export async function refundResummon(actor, { demon, sceneId = null, action = null, paid = null, mana = null } = {}) {
  const scene = sceneId ? game.scenes?.get(sceneId) ?? null : null;
  const worldId = demon?.id ?? null;
  const onScene = Boolean(scene && worldId && scene.tokens.some(t => t.actorId === worldId));
  const { creatureDown } = await import("../rules/bound.mjs");
  const down = creatureDown({
    health: demon?.system?.health ?? null, statuses: [...(demon?.statuses ?? [])],
    defeated: CONFIG.specialStatusEffects?.DEFEATED ?? "dead"
  });
  const landed = resummonLanded({ onScene, down });
  const turn = await giveBackTurn(actor, { action, paid, landed });
  let back = 0;
  const owed = manaBack({ paid: mana?.amount ?? 0, landed });
  if (owed > 0 && mana?.pool) {
    const { adjustPool } = await import("../documents/pool-writes.mjs");
    const wrote = await adjustPool(actor, { kind: mana.pool.kind, name: mana.pool.name, itemId: mana.pool.itemId ?? null }, owed);
    back = Math.max(0, (wrote?.after ?? 0) - (wrote?.before ?? 0));
  }
  return { landed, halves: turn.given, mana: back };
}
