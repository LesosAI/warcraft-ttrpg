/**
 * **WHY A CASTING REACTION WINDOW WAS REFUSED, IN WORDS** (the lead's playtest: *"One player tried to cast a
 * spell and got an error about reaction timing or something and it spent their mana"*).
 *
 * Every Casting Test opens a reaction window on the active GM's client first (`effects/spell-lock-query.mjs`),
 * so a Spell Lock can answer the cast. The window used to be opened after the cast was paid, and its refusal
 * was one hardcoded sentence whatever the cause. The doors open it before anything is paid now, and the
 * refusal says why, off the reason the window returns. Pure.
 */

/** The window's refusal reasons that have words of their own; anything else reads as `uncertain`. */
export const CAST_WINDOW_REFUSALS = Object.freeze({
  noGM: "AZEROTH.Cast.Window.NoGM",
  testOrSource: "AZEROTH.Cast.Window.CannotCast",
  owner: "AZEROTH.Cast.Window.CannotCast",
  reconcile: "AZEROTH.Cast.Window.Reconcile",
  busy: "AZEROTH.Cast.Window.Busy",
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
 *
 * @param {object|null} row  one entry of `flags.azeroth-rpg.spellLockWindows`
 * @param {number} now  the GM's clock in milliseconds (the server's time where the world has one)
 * @returns {"keep"|"clear"}
 */
export function windowRowFate(row, now) {
  if (!Number.isFinite(now)) return "keep";
  if (row?.stage === "ready") return "keep";
  const done = WINDOW_DONE_STAGES.includes(row?.stage);
  const began = Number(done ? row?.at : (row?.stageAt ?? row?.at));
  if (!Number.isFinite(began)) return "clear";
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
