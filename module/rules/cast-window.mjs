/**
 * **WHY A CASTING REACTION WINDOW WAS REFUSED, IN WORDS** (the lead's playtest: *"One player tried to cast a
 * spell and got an error about reaction timing or something and it spent their mana"*).
 *
 * Every Casting Test opens a reaction window on the active GM's client first (`effects/spell-lock-query.mjs`),
 * so a Spell Lock can answer the cast. The window used to be opened after the cast was paid, and its refusal
 * was one hardcoded sentence whatever the cause. The doors open it before anything is paid now, and the
 * refusal says why, off the reason the window returns. Pure.
 */

import { REQUEST_AHEAD_MS } from "./request-clock.mjs";

/** The window's refusal reasons that have words of their own; anything else reads as `uncertain`. */
export const CAST_WINDOW_REFUSALS = Object.freeze({
  noGM: "AZEROTH.Cast.Window.NoGM",
  // D-2655: the GM's game judged the request's date or shape wrong (`rules/request-clock.mjs`).
  request: "AZEROTH.Cast.Window.Request",
  testOrSource: "AZEROTH.Cast.Window.CannotCast",
  owner: "AZEROTH.Cast.Window.CannotCast",
  reconcile: "AZEROTH.Cast.Window.Reconcile",
  busy: "AZEROTH.Cast.Window.Busy",
  // D-2239: the scene changed while the GM was answering a reactor's prompt (a token moved, a Blink among them).
  sceneChanged: "AZEROTH.Cast.Window.SceneChanged",
  // D-2239: a closed window whose give-back could not be confirmed, left `cancelling` for the sweep.
  notClosed: "AZEROTH.Cast.Window.NotClosed",
  uncertain: "AZEROTH.Cast.Window.Uncertain"
});

/**
 * The lang key for a refused window. Every key takes `{name}`, the spell's, feature's or ability's name.
 *
 * @param {string|null|undefined} reason  what `requestSpellLockWindow` answered with
 * @returns {string}
 */
export function castWindowRefusal(reason) {
  return Object.hasOwn(CAST_WINDOW_REFUSALS, reason ?? "") ? CAST_WINDOW_REFUSALS[reason] : CAST_WINDOW_REFUSALS.uncertain;
}

/**
 * **HOW LONG A CASTER'S CLIENT WAITS FOR ITS WINDOW** (`effects/spell-lock-query.mjs#request`): the query's own
 * timeout. Past it the caster has already been told the window could not be confirmed, so nothing waits on a row
 * that is still open.
 */
export const SPELL_LOCK_REQUEST_MS = 180000;
/** How old a request may be when the GM's client takes it (`spellLockQueryHandler`'s `issuedAt` check). */
export const SPELL_LOCK_REQUEST_LIFETIME_MS = 600000;
/** The margin past a deadline before a row is cleared, as the write queue's ten seconds (`rules/write-queue.mjs`). */
export const SPELL_LOCK_STUCK_GRACE_MS = 10000;

/** A window row's stages that end it: a resolved cast, or a cast refused after its window opened (O-788). */
export const WINDOW_DONE_STAGES = Object.freeze(["complete", "cancelled"]);

/**
 * **A STUCK WINDOW ROW IS CLEARED** (O-788): what the active GM's ledger does with one row of the caster's
 * `spellLockWindows` before it opens, finishes or cancels a window. Pure.
 *
 * - `ready` is kept: a Casting Test still to be rolled and finished, whose reactors have paid. It blocks
 *   nothing, and only its own cast finishes or cancels it.
 * - An open row (`collecting`, `resolving`, `cancelling`, or a stage this law does not know) is cleared ten
 *   seconds past its request's timeout, counted from when the stage began (`stageAt`, else `at`). It is the row
 *   that refuses every later window as `reconcile`.
 * - A done row (`complete`, `cancelled`) is cleared ten seconds past a request's lifetime, since no request can
 *   name it after that.
 * - A row with no time (written before this law existed) is cleared, unless it is `ready`.
 * - A row stamped AHEAD of now is cleared, unless it is `ready`: the server's clock counts from its start (D-2655),
 *   so the row was left by an earlier session and would otherwise block its caster until the server had been up as
 *   long again.
 *
 * @param {object|null} row  one entry of `flags.azeroth-rpg.spellLockWindows`
 * @param {number} now  the GM's clock in milliseconds (the server's, counted from its start, where there is one)
 * @returns {"keep"|"clear"}
 */
export function windowRowFate(row, now) {
  if (!Number.isFinite(now)) return "keep";
  if (row?.stage === "ready") return "keep";
  const done = WINDOW_DONE_STAGES.includes(row?.stage);
  const began = Number(done ? row?.at : (row?.stageAt ?? row?.at));
  if (!Number.isFinite(began) || began > now + REQUEST_AHEAD_MS) return "clear";
  const limit = (done ? SPELL_LOCK_REQUEST_LIFETIME_MS : SPELL_LOCK_REQUEST_MS) + SPELL_LOCK_STUCK_GRACE_MS;
  return now >= began + limit ? "clear" : "keep";
}

/**
 * **WHETHER THE CAST'S SOURCE TOKEN SPEAKS FOR THE CASTER** (the Quench repair pass, 2026-12; S3 of D-752's
 * play-test). The caster's client names a token (`applications/roll-dialog.mjs#sourceOf`), and for a WORLD
 * creature cast from the sidebar that is one of its unlinked tokens, whose `actor` is the token's own synthetic
 * copy. The window compared the token's `actor` to the caster alone, so every such cast was refused as
 * *its token could not be confirmed*. A token speaks for the caster when its actor is the caster, or when it is
 * an UNLINKED token of that world actor (`baseActor`). A linked token's `actor` is the world actor itself, so
 * the second clause never widens a linked one. Duck-typed and pure.
 *
 * @param {{actor?: object|null, baseActor?: object|null, actorLink?: boolean}|null} token
 * @param {object|null} actor  the caster the window was asked for
 * @returns {boolean}
 */
export function tokenSpeaksFor(token, actor) {
  if (!token || !actor) return false;
  if (token.actor === actor) return true;
  return token.actorLink !== true && token.baseActor === actor;
}

/**
 * **HOW LONG THE GM'S LEDGER MAY TAKE TO ANSWER AN OPEN** (D-2239): the caster's client gives up at
 * `SPELL_LOCK_REQUEST_MS`, counted from before the request reached the GM, so a window the reactors answered
 * later than this past its opening is one nobody will roll. The ledger gives back what was paid for it and ends
 * the row `cancelled` rather than sealing it `ready`. The grace is the margin for the request's travel.
 */
export const SPELL_LOCK_ANSWER_MS = SPELL_LOCK_REQUEST_MS - SPELL_LOCK_STUCK_GRACE_MS;

/**
 * **A ROW WHOSE COLLECTOR IS GONE** (D-2239; the lead: *"If a user closes out of a reaction use window it locks up
 * ... they get a reaction timing error 'that clears in 3 minutes'"*). The active GM's ledger holds one guard per
 * caster for the whole of an open, collector included, so a `collecting` row it finds while it holds that guard
 * has no collector on this client: a reload, or an earlier build that left it so. Such a row of the SAME
 * requester's, on the same caster, whose cast is not in `live`, is closed by that requester's next open (its
 * paid claims given back) instead of refusing it for three minutes. Another requester's row is left to the sweep.
 * Pure.
 *
 * @param {object|null} row  one entry of `flags.azeroth-rpg.spellLockWindows`
 * @param {{casterUuid: string, requesterId: string, live?: Set<string>|string[]}} o
 *   `live` the cast ids whose collector is still running on this client
 * @returns {boolean}
 */
export function deadCollectingRow(row, { casterUuid, requesterId, live = [] } = {}) {
  if (row?.stage !== "collecting" || typeof row.castId !== "string" || !row.castId) return false;
  if (row.casterUuid !== casterUuid || row.requesterId !== requesterId || typeof requesterId !== "string") return false;
  const running = live instanceof Set ? live.has(row.castId) : (Array.isArray(live) && live.includes(row.castId));
  return !running;
}

/**
 * **WHAT AN ABANDONED WINDOW OWES ITS REACTORS** (D-2239): the claims the collector reported as paid (written on
 * the row as each was paid) and any it returned, one per reactor, only those for THIS cast. Never two for one
 * reactor, so nothing is given back twice; a claim naming another cast is no debt of this row's. Pure; the
 * first of a reactor's claims is kept, in the order given.
 *
 * @param {object[]} recorded  the row's `claims`
 * @param {object[]} returned  what the collector returned, if anything
 * @param {{id: string, casterUuid: string}} cast
 * @returns {object[]}
 */
export function owedClaims(recorded = [], returned = [], cast = {}) {
  const owed = [], seen = new Set();
  for (const claim of [...(Array.isArray(recorded) ? recorded : []), ...(Array.isArray(returned) ? returned : [])]) {
    if (!claim || typeof claim.reactorUuid !== "string" || claim.castId !== cast.id || claim.casterUuid !== cast.casterUuid) continue;
    if (seen.has(claim.reactorUuid)) continue;
    seen.add(claim.reactorUuid);
    owed.push(claim);
  }
  return owed;
}

/**
 * The rows a sweep keeps, in their order, and the ones it clears. Pure; never reorders a kept row.
 *
 * @param {object[]} rows
 * @param {number} now
 * @returns {{rows: object[], cleared: object[]}}
 */
export function sweptWindows(rows, now) {
  const list = Array.isArray(rows) ? rows : [];
  const kept = [], cleared = [];
  for (const row of list) (windowRowFate(row, now) === "clear" ? cleared : kept).push(row);
  return { rows: kept, cleared };
}
