/**
 * **A REQUEST IS DATED BY THE SERVER'S CLOCK, NEVER ONE PC'S** (D-2655; the lead: *"A player was getting reaction
 * timing errors when trying to cast their spells for everything"*). A player's client sends a request to the GM's
 * client, and the GM's refuses one dated in the future or long ago. Each end used to read its own `Date.now()`, so
 * a player whose PC clock ran more than five seconds ahead of the GM's had every spell refused, while the same
 * cast made by the GM went through. Core keeps `game.time.serverTime` on every client, synced to the server's
 * clock, so both ends read the one clock whatever a PC is set to.
 *
 * **IT IS NOT A DATE** (14.367 `dist/components/activity.mjs`): it counts milliseconds since the server started, so
 * it answers *how old is this request* and nothing else. A stamp that is STORED and read after a restart stays on the
 * reading machine's own `Date.now()`; a stored stamp ahead of this clock was left by an earlier session.
 *
 * A stamp one client writes and another judges uses `serverNow()` at both ends. A deadline set and read on the
 * same client may stay on `Date.now()`.
 */

/** How far ahead of the judge's clock a request may be dated: the two clocks are estimates of the server's. */
export const REQUEST_AHEAD_MS = 60000;

/** How old a request may be when it is judged. */
export const REQUEST_LIFETIME_MS = 600000;

/** The server's clock in milliseconds, whole. This machine's own only where there is no game to ask. */
export function serverNow(game = globalThis.game) {
  const time = Number(game?.time?.serverTime);
  return Math.round(Number.isFinite(time) && time > 0 ? time : Date.now());
}

/** Whether a request's date is one the judge refuses: not a date, too far ahead, or too old. */
export function requestOutOfDate(issuedAt, now = serverNow(), lifetimeMs = REQUEST_LIFETIME_MS) {
  return !Number.isSafeInteger(issuedAt) || issuedAt > now + REQUEST_AHEAD_MS || now >= issuedAt + lifetimeMs;
}
