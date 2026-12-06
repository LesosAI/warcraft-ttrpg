/**
 * **A GM IS NEVER HELD TO TURN ORDER** (the lead's playtest note, 2026-12: *"The GM should be able to attack
 * and cast spells outside of turn order if he wants to without being blocked."*).
 *
 * 05 keeps a turn's Half-Actions, actions and Full Actions to the creature's own turn, and
 * `rules/initiative.mjs#spend` refuses one outside it (the lead, 2026-10-23: *"Refuse off-turn
 * Half-Actions"*). That refusal is for the players. A GM running a creature out of its turn (a monster
 * that acts when the story says so, a fight set up out of order) is never refused for the turn, and the
 * action spends nothing from the creature's budget, because it is not that creature's turn (MY READING
 * for the budget, for the lead). On the creature's own turn the GM's action is charged exactly as a
 * player's is, so the turn's two Half-Actions and its two Attacks still bound it.
 *
 * **A PLAYER'S CHARACTER TOO** (O-787; the lead: *"Yes I agree"*): a GM acting for a creature a connected
 * player owns is free of the turn as well. What D-2195 excluded instead is the case that made the exclusion
 * necessary: **a player's own request answered on the GM's client**. A write through `CONFIG.queries` runs
 * its handler there, `game.user` is then the GM, and a handler that spends the budget would hand the player
 * a free action. So the pass is asked about the user who ASKED (`facts.isGM` is that user's), and it is
 * refused while this client is answering any player's request (`facts.answeringPlayer`,
 * `helpers/player-requests.mjs`), which fails closed: a GM's own press made while a player's request is in
 * flight is charged as usual.
 *
 * What the GM is NOT freed from, by this rule:
 * - **the Reaction.** A Reaction is taken off the turn by its nature and turn order never refuses it; a
 *   Reaction spent is still spent, so a GM's creature still parries once a round.
 * - **every bar that is not turn order**: Ice Block, sleep, Ancient Despair, a projection, Phase Shift,
 *   Seduction, a spirit's Reaction. Those are the creature's state, and the doors still ask them first.
 *
 * Pure: the caller hands in who is acting and the combatant's facts.
 */

/** The costs turn order refuses outside the turn (`spend`'s `offTurn`); a Reaction is never one. */
export const GM_FREE_COSTS = Object.freeze(["half", "action", "full"]);

/**
 * Whether this action is the GM's, out of the creature's turn, and so neither refused nor charged.
 *
 * @param {object} facts
 * @param {boolean} facts.isGM                the user the action is taken for is a GM (the asker, for a query)
 * @param {boolean} [facts.allowed]           the world's switch (`settings.mjs#gmOutOfTurnAllowed`); on by default
 * @param {boolean} facts.onTurn              the fight stands on this creature's turn
 * @param {string|null} facts.cost            `spend`'s cost: half, action, full or reaction
 * @param {boolean} [facts.answeringPlayer]   this client is answering a non-GM user's request right now
 * @returns {boolean}
 */
export function gmActsOutOfTurn({ isGM = false, allowed = true, onTurn = true, cost = null, answeringPlayer = false } = {}) {
  return isGM === true && allowed !== false && onTurn !== true && GM_FREE_COSTS.includes(cost) && answeringPlayer !== true;
}
