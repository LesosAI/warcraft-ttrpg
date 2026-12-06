/**
 * **WHAT A DOOR PAID IS GIVEN BACK WHERE THE GM'S WRITE AFTER IT FAILED** (O-789; the lead: *"it
 * should, doesn't need to post a card"*). Pure: no Foundry.
 *
 * Dismiss (`documents/bound.mjs#dismissBound`) spends the warlock's Half-Action and then asks the
 * GM's client to take the demon's tokens off; Bound Demon summoning a held demon again
 * (`dice/workflows.mjs#useFeature`) pays the Full Action and the Mana and then asks the GM's client
 * to place it. Where that write fails - the query throws, no GM answers, nothing came off or nothing
 * was placed - what was paid goes back, and the notification or the card says so.
 *
 * Two judgements, both read before the write is asked and again after it:
 *
 * - `turnPaidStamp`: the turn the action was paid in, or null where none was spent (no fight, no
 *   combatant, a GM acting out of the creature's turn, or a Use whose action another door paid).
 * - `turnRefund`: whether to give it back, and through which door. **Only on the turn it was paid
 *   in** (a refund landing on a later turn would buy a Half-Action that turn never spent), and
 *   through the combatant's own queued doors (D-761): the GM's undo `restoreAction` on a GM's
 *   client, since it puts back exactly what was spent; `grantHalfActions` on an owning player's,
 *   since `restoreAction` is the GM's alone (D-2136's `giveBackUse` shape).
 */

/** Half-Actions an action costs: 05 §10's ladder. A Reaction or nothing costs none. */
export const HALVES_FOR = Object.freeze({ half: 1, action: 2, full: 2 });

/**
 * The turn an action was paid in, or null where nothing was spent.
 *
 * @param {{action?: string|null, fight?: {id?: string, started?: boolean, round?: number, turn?: number}|null,
 *   combatantId?: string|null, gmFree?: boolean}} o
 * @returns {{combatId: string, round: number, turn: number, combatantId: string, halves: number}|null}
 */
export function turnPaidStamp({ action = null, fight = null, combatantId = null, gmFree = false } = {}) {
  const halves = HALVES_FOR[action] ?? 0;
  if (!halves || !fight?.started || !combatantId || gmFree === true) return null;
  return {
    combatId: String(fight.id ?? ""), round: Math.trunc(Number(fight.round) || 0),
    turn: Math.trunc(Number(fight.turn) || 0), combatantId: String(combatantId), halves
  };
}

/**
 * Whether what a door paid goes back now, and how.
 *
 * @param {{paid?: object|null, now?: object|null, landed?: boolean, isGM?: boolean, owns?: boolean}} o
 *   `paid` is `turnPaidStamp` at the spend and `now` the same read now; `landed` whether the GM's
 *   write happened after all (the world read again: a query can time out after the GM wrote)
 * @returns {{refund: "restore"|"grant"|null, halves: number, reason: "landed"|"unspent"|"turnMoved"|"cannot"|null}}
 */
export function turnRefund({ paid = null, now = null, landed = false, isGM = false, owns = false } = {}) {
  if (landed === true) return { refund: null, halves: 0, reason: "landed" };
  if (!paid) return { refund: null, halves: 0, reason: "unspent" };
  const same = now && now.combatId === paid.combatId && now.round === paid.round && now.turn === paid.turn
    && now.combatantId === paid.combatantId;
  if (!same) return { refund: null, halves: 0, reason: "turnMoved" };
  if (isGM === true) return { refund: "restore", halves: paid.halves, reason: null };
  if (owns === true) return { refund: "grant", halves: paid.halves, reason: null };
  return { refund: null, halves: 0, reason: "cannot" };
}

/**
 * Whether a held demon's placement landed after all, read off the world once the door answered
 * nothing: a token of it standing on the warlock's scene, and the demon not down. Step 1b refuses a
 * LIVING demon already there (`rules/bound.mjs#resummonPlan`), so a living one there now was placed;
 * a body still down there means the revival and the placement never ran.
 *
 * @param {{onScene?: boolean, down?: boolean}} o
 */
export function resummonLanded({ onScene = false, down = false } = {}) {
  return onScene === true && down !== true;
}

/**
 * The Mana a summoning's refund puts back: what the pool write took, never more, and none where
 * the placement landed.
 *
 * @param {{paid?: number, landed?: boolean}} o
 */
export function manaBack({ paid = 0, landed = false } = {}) {
  if (landed === true) return 0;
  return Math.max(0, Math.trunc(Number(paid)) || 0);
}
