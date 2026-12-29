/**
 * **WHETHER THIS CLIENT IS ANSWERING A PLAYER'S REQUEST** (O-787; the lead's ruling that a GM acting for a
 * player's character is free of turn order too).
 *
 * A player's action that writes what the player may not write goes through `CONFIG.queries` and runs its
 * handler on the active GM's client (CLAUDE.md §4). There `game.user` is the GM, so a handler that spends
 * the turn's budget would read as the GM's own action and take `rules/gm-turn.mjs`'s free pass: the
 * player would act out of turn for nothing. About a hundred handlers spend the budget that way. Rather than
 * thread the asking user through each of them, this counts the player requests core is dispatching on this
 * client, and `dice/workflows.mjs#gmFreeOfTurn` refuses the pass while any is in flight (fails closed).
 *
 * **It observes core's own dispatch and changes nothing in it.** v14 registers ONE listener for the
 * `userQuery` socket event (`client/documents/collections/users.mjs#_activateSocketListeners`, 14.367),
 * which looks the handler up in `CONFIG.queries`, awaits it and acknowledges. `watchPlayerRequests` takes
 * the listeners standing on the event and puts back one that calls each of them unchanged, holding the
 * count from before the call until the promise it returns has settled. Nothing is emitted and nothing is
 * written, so the rule that a write never goes through `game.socket` is untouched. Core activates its
 * listeners just before it calls the `ready` hooks, in the same tick, so the system installs this at the
 * top of its `ready` hook.
 *
 * No Foundry import: the socket and the user lookup are handed in, so Vitest drives it with fakes.
 */

/** The event core dispatches a user query on (14.367). */
export const USER_QUERY_EVENT = "userQuery";

const WATCHED = Symbol("azeroth-rpg.playerRequestWatch");
let inFlight = 0;
let standing = false;
/** When each player's request being answered now arrived, on `performance.now()`. */
const starts = [];

/**
 * Whether a non-GM user's query is being answered on this client right now. **CLOSED BY DEFAULT:** where
 * the watch is not standing (core's listener moved, so it could not be wrapped), every request is
 * treated as a player's and the GM's free pass is refused, because the alternative is a player acting
 * out of turn for nothing through a handler that runs on the GM's client.
 */
export function answeringPlayerRequest() {
  return inFlight > 0 || !standing;
}

/**
 * When the newest player's request being answered now arrived, or null where there is none. For a reader
 * that asks whether this user has done something of their own since: a request may wait minutes on a
 * dialog, and `answeringPlayerRequest` is true for all of it. Until the watch stands it answers
 * Infinity: nothing here is known to be the GM's own.
 */
export function newestPlayerRequestAt() {
  if (!standing) return Infinity;
  return starts.length ? Math.max(...starts) : null;
}

/** Whether the watch is installed on this client, for the ready hook's warning and the tests. */
export function playerWatchStanding() {
  return standing;
}

/** The count, for the tests. */
export function playerRequestsInFlight() {
  return inFlight;
}

/**
 * Wrap the `userQuery` listeners on a socket so the requests of non-GM users are counted while they run.
 * Idempotent: a socket already watched is left alone.
 *
 * @param {{listeners: Function, off: Function, on: Function}} socket  socket.io's client socket
 * @param {() => {get: Function}|null} users  the world's users, read at each request
 * @returns {boolean} whether the watch was installed now
 */
export function watchPlayerRequests(socket, users) {
  if (typeof socket?.listeners !== "function" || typeof socket.off !== "function" || typeof socket.on !== "function") return false;
  const listeners = [...(socket.listeners(USER_QUERY_EVENT) ?? [])];
  if (listeners.some(l => l?.[WATCHED] === true)) { standing = true; return false; }
  if (!listeners.length) return false;
  for (const listener of listeners) socket.off(USER_QUERY_EVENT, listener);
  const watched = async function (userId, ...rest) {
    // A user the world does not know is counted as a player: closed by default.
    const asker = users?.()?.get?.(userId) ?? null;
    const player = asker?.isGM !== true;
    const at = performance.now();
    if (player) { inFlight += 1; starts.push(at); }
    try {
      const results = await Promise.allSettled(listeners.map(listener => listener.call(this, userId, ...rest)));
      const failed = results.find(r => r.status === "rejected");
      // Core's own refusal (an unknown query or user) surfaces as it did without the watch.
      if (failed) throw failed.reason;
    } finally {
      if (player) { inFlight = Math.max(0, inFlight - 1); starts.splice(starts.indexOf(at), 1); }
    }
  };
  watched[WATCHED] = true;
  socket.on(USER_QUERY_EVENT, watched);
  standing = true;
  return true;
}
