import { claimHasAftermath, spellLockBanes, spellLockAftermath } from "../rules/spell-lock.mjs";
import { sweptWindows, WINDOW_DONE_STAGES, deadCollectingRow, owedClaims } from "../rules/cast-window.mjs";
import { SPELL_LOCK_RECEIPTS } from "./spell-lock-state.mjs";

export const SPELL_LOCK_WINDOWS = "spellLockWindows";
const busy = new Set();
/** The casts whose collector is running on this client, by caster (D-2239): never closed as dead. */
const live = new Map();
const identity = value => typeof value === "string" && value.trim().length > 0;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const writer = actor => globalThis.game?.user?.isGM === true
  && game.users?.activeGM?.id === game.user.id && fromUuidSync(actor?.uuid) === actor;
const refuse = reason => ({ ok: false, reason });
/** The GM's clock a row is stamped with and swept by: the server's where the world has one. */
const clock = () => Number(globalThis.game?.time?.serverTime) || Date.now();

/** The network adapter supplies ownership, cast-evidence and geometry checks.
 * This ledger owns ordering and replay protection on the active GM. In-flight
 * records survive reload; uncertain writes require reconciliation.
 *
 * **A STUCK ROW IS SWEPT FIRST** (O-788): before any work, on the active GM inside the actor's busy guard, every
 * row `rules/cast-window.mjs#windowRowFate` clears is written out of the caster's windows, so an earlier
 * window whose request has long timed out no longer refuses this one as `reconcile`. `now` is injected for tests. */
async function transact({ actor, castId, requesterId, validate, now = clock }, work) {
  if (!identity(actor?.uuid) || !identity(castId) || !identity(requesterId)
    || typeof validate !== "function" || !writer(actor)) return refuse("invalid");
  if (busy.has(actor.uuid)) return refuse("busy");
  busy.add(actor.uuid);
  const read = () => actor.getFlag("azeroth-rpg", SPELL_LOCK_WINDOWS) ?? [];
  try {
    let expected = structuredClone(read());
    if (!Array.isArray(expected)) return refuse("windows");
    const stamp = Number(typeof now === "function" ? now() : now);
    const swept = sweptWindows(expected, stamp);
    if (swept.cleared.length) {
      await actor.setFlag("azeroth-rpg", SPELL_LOCK_WINDOWS, swept.rows);
      if (!writer(actor) || !same(read(), swept.rows)) throw Error("Spell Lock sweep unconfirmed");
      console.warn(`azeroth-rpg | Spell Lock: cleared ${swept.cleared.length} stuck reaction window(s) on ${actor.name ?? actor.uuid}`);
      expected = structuredClone(swept.rows);
    }
    const unchanged = () => writer(actor) && same(read(), expected);
    const valid = () => unchanged() && validate() === true && unchanged();
    const current = () => expected;
    const tick = () => Number(typeof now === "function" ? now() : now);
    const save = async (index, record) => {
      if (!unchanged()) throw Error("Spell Lock window changed");
      const next = structuredClone(expected);
      next[index] = structuredClone(record);
      await actor.setFlag("azeroth-rpg", SPELL_LOCK_WINDOWS, next);
      if (!writer(actor) || !same(read(), next)) throw Error("Spell Lock window unconfirmed");
      expected = next;
    };
    if (!valid()) return refuse("changed");
    return await work({ rows: expected, valid, unchanged, save, stamp, current, tick });
  } catch { return refuse("writeUncertain"); }
  finally { busy.delete(actor.uuid); }
}

/** The default give-back for a paid claim, on the GM's client (`spell-lock-reactions.mjs#refundSpellLockReaction`). */
const defaultRefund = async args => {
  const { refundSpellLockReaction } = await import("./spell-lock-reactions.mjs");
  return refundSpellLockReaction(args);
};

/**
 * **A ROW CLOSED AND WHAT IT OWES GIVEN BACK** (D-2239; `cancelSpellLockWindow`'s write-ahead shape): the row is
 * written `cancelling` with the claims it owes before any give, each give is recorded `refunded` as it lands, and
 * only then is the row `cancelled`, which blocks nothing. A give that cannot be confirmed leaves the row
 * `cancelling` for the sweep; a claim's receipt answers a second give as already given, so nothing is given twice.
 *
 * @returns {Promise<{ok: boolean, refunded: number}>}
 */
async function giveBackRow({ index, record, owed, save, refund, at }) {
  record.stage = "cancelling";
  record.stageAt = at;
  record.claims = structuredClone(owed);
  record.banes = null;
  record.aftermath = owed.map(claim => ({ reactorUuid: claim.reactorUuid, stage: "pending" }));
  await save(index, record);
  let refunded = 0;
  for (let i = 0; i < owed.length; i += 1) {
    const result = await refund({ claim: structuredClone(owed[i]) });
    if (result?.ok !== true) return { ok: false, refunded };
    const given = { reaction: result.reaction === true, use: result.use === true };
    if (given.reaction || given.use) refunded += 1;
    record.aftermath[i] = { reactorUuid: owed[i].reactorUuid, stage: "refunded", ...given };
    await save(index, record);
  }
  record.stage = "cancelled";
  await save(index, record);
  return { ok: true, refunded };
}

/** Await every admitted reaction before returning a frozen Bane count. The
 * collector is a trusted GM callback, not client-supplied claims. It receives
 * the exact open cast to pass into claimSpellLock. Each returned claim is
 * checked against the reactor's persisted payment receipt before sealing.
 * Multiple ready windows are allowed for nested Tests within one operation.
 *
 * **NO REFUSAL AFTER THE ROW IS WRITTEN LEAVES IT OPEN** (D-2239; the lead: *"If a user closes out of a reaction
 * use window it locks up"*). The collector gives up when the scene changes under a GM's prompt (a token moved, a
 * Blink among them), and every such exit used to leave the row `collecting`, which refused every later cast as
 * `reconcile` until the sweep three minutes on. Now each one closes the row through `giveBackRow`: the claims the
 * collector reported paid (`paid`, written on the row as each lands) are given back and the row ends `cancelled`,
 * so the caster may cast again at once. The collector says why it gave up through `progress.reason`
 * (`sceneChanged`), and the refusal carries it. A window the reactors answered after the caster's client stopped
 * waiting (`answerWithinMs`, measured on the ledger's clock) is closed the same way rather than sealed `ready`
 * for a roll nobody will make. The caster's own `collecting` row with no live collector is closed by its next
 * open (`rules/cast-window.mjs#deadCollectingRow`). Only a write that cannot be confirmed, or a row another
 * writer moved, is left to the sweep. */
export async function openSpellLockWindow({ actor, castId, requesterId, validate, collect, refund = null,
  answerWithinMs = null, now } = {}) {
  refund ??= defaultRefund;
  if (typeof collect !== "function" || typeof refund !== "function") return refuse("invalid");
  return transact({ actor, castId, requesterId, validate, now }, async ({ rows, valid, unchanged, save, stamp, current, tick }) => {
    if (rows.some(row => row?.castId === castId)) return refuse("alreadyClaimed");
    // The caster's own rows whose collector is gone are closed first, each giving back what it recorded paid.
    const running = live.get(actor.uuid) ?? new Set();
    for (let i = 0; i < current().length; i += 1) {
      const row = current()[i];
      if (!deadCollectingRow(row, { casterUuid: actor.uuid, requesterId, live: running })) continue;
      const dead = structuredClone(row);
      const closed = await giveBackRow({ index: i, record: dead, save, refund, at: tick(),
        owed: owedClaims(dead.claims, [], { id: dead.castId, casterUuid: actor.uuid }) });
      if (!closed.ok) return refuse("reconcile");
      console.warn(`azeroth-rpg | Spell Lock: closed a reaction window left collecting on ${actor.name ?? actor.uuid} (${dead.castId})`);
    }
    if (current().some(row => row?.stage !== "ready" && !WINDOW_DONE_STAGES.includes(row?.stage))) return refuse("reconcile");
    const index = current().length;
    // `at` is when the window opened, which the sweep reads (O-788).
    const record = { castId, casterUuid: actor.uuid, requesterId, stage: "collecting", claims: [], banes: null, aftermath: [], at: stamp };
    await save(index, record);
    let claims = null;
    const abandon = async reason => {
      const owed = owedClaims(record.claims, claims, { id: castId, casterUuid: actor.uuid });
      try {
        if (!unchanged()) return refuse(reason);
        const closed = await giveBackRow({ index, record, owed, save, refund, at: tick() });
        // A give-back that could not be confirmed leaves the row `cancelling` for the sweep, and is said so.
        return { ok: false, reason: closed.ok ? reason : "notClosed", refunded: closed.refunded, closed: closed.ok };
      } catch { return refuse(reason); }
    };
    if (!valid()) return abandon("changed");
    const cast = { id: castId, casterUuid: actor.uuid, phase: "open" };
    // **EACH PAYMENT IS WRITTEN ON THE ROW AS IT LANDS** (D-2239), so a give-up or a reload still knows what it owes.
    const paid = async claim => {
      if (cast.phase !== "open" || claim?.castId !== castId || claim.casterUuid !== actor.uuid) return false;
      if (record.claims.some(row => row?.reactorUuid === claim.reactorUuid)) return true;
      record.claims = [...record.claims, structuredClone(claim)];
      try { await save(index, record); return true; } catch { return false; }
    };
    const progress = { reason: null };
    let threw = false;
    if (!live.has(actor.uuid)) live.set(actor.uuid, new Set());
    live.get(actor.uuid).add(castId);
    try { claims = await collect({ cast, valid, paid, progress }); }
    catch { threw = true; }
    finally {
      cast.phase = "closed";
      live.get(actor.uuid)?.delete(castId);
      if (!live.get(actor.uuid)?.size) live.delete(actor.uuid);
    }
    if (threw) return abandon("writeUncertain");
    if (!Array.isArray(claims)) return abandon(progress.reason ?? "claimsUncertain");
    if (!valid()) return abandon("changed");
    // The caster's client stopped waiting: nobody will roll this window, so it is closed, never sealed.
    if (Number.isFinite(answerWithinMs) && tick() > stamp + answerWithinMs) return abandon("late");
    const snapshot = spellLockBanes(claims, { id: castId, casterUuid: actor.uuid, phase: "open" });
    // Invalid or duplicate claims must not silently turn a paid reaction into
    // zero Banes: the window is closed and what was paid is given back.
    if (snapshot.reactors.length !== claims.length) return abandon("claimsUncertain");
    for (const claim of claims) {
      const reactor = fromUuidSync(claim.reactorUuid);
      const receipts = reactor?.getFlag("azeroth-rpg", SPELL_LOCK_RECEIPTS);
      if (!Array.isArray(receipts) || !receipts.some(row => same(row, claim))) return abandon("claimsUncertain");
    }
    record.claims = structuredClone(claims);
    record.banes = snapshot.banes;
    record.aftermath = claims.map(claim => ({ reactorUuid: claim.reactorUuid, stage: "pending" }));
    record.stage = "ready";
    await save(index, record);
    if (!valid()) return abandon("changed");
    return { ok: true, castId, banes: record.banes };
  });
}

/** Called after the enclosing cast operation resolves, not immediately after
 * its die roll. validate must verify that operation's completion evidence.
 * The resolver performs Spirit resistance and any resulting Silence, returning
 * their confirmed outcome. A failed or uncertain resolver is never replayed.
 * Already-ready nested windows may be completed independently by their owner. */
export async function finishSpellLockWindow({ actor, castId, requesterId, validate, resolve = null, now } = {}) {
  resolve ??= async args => {
    const { resolveSpellLockAftermath } = await import("./spell-lock-aftermath.mjs");
    return resolveSpellLockAftermath({ ...args, actor });
  };
  if (typeof resolve !== "function") return refuse("invalid");
  return transact({ actor, castId, requesterId, validate, now }, async ({ rows, valid, save, stamp }) => {
    const index = rows.findIndex(row => row?.castId === castId);
    if (index < 0) return refuse("missing");
    const record = structuredClone(rows[index]);
    if (record.casterUuid !== actor.uuid || record.requesterId !== requesterId) return refuse("owner");
    if (record.stage === "complete") return refuse("alreadyResolved");
    if (record.stage === "cancelled") return refuse("cancelled");
    if (record.stage !== "ready") return refuse("reconcile");
    const cast = { id: castId, casterUuid: actor.uuid, phase: "resolved" };
    record.stage = "resolving";
    record.stageAt = stamp;
    await save(index, record);
    for (let i = 0; i < record.claims.length; i += 1) {
      if (!valid()) return refuse("changed");
      // **A REACTOR THAT LAYS NOTHING AFTER THE CAST** (Axe Toss): its Bane is spent, and its row closes with no Test.
      if (!claimHasAftermath(record.claims[i])) {
        record.aftermath[i] = { reactorUuid: record.claims[i].reactorUuid, stage: "complete", none: true,
          resistancePassed: null, silenceImmune: null, effectId: null };
        await save(index, record);
        continue;
      }
      record.aftermath[i].stage = "applying";
      await save(index, record);
      if (!valid()) return refuse("changed");
      const result = await resolve({ cast: structuredClone(cast), claim: structuredClone(record.claims[i]), valid });
      if (!valid()) return refuse("changed");
      if (result?.ok !== true || typeof result.resistancePassed !== "boolean" || typeof result.silenceImmune !== "boolean") return refuse("aftermathUncertain");
      const outcome = spellLockAftermath(record.claims[i], cast, result);
      if (!outcome || (outcome.silence && !identity(result.effectId))) return refuse("aftermathUncertain");
      record.aftermath[i] = { reactorUuid: record.claims[i].reactorUuid, stage: "complete",
        resistancePassed: result.resistancePassed, silenceImmune: result.silenceImmune,
        effectId: outcome.silence ? result.effectId : null };
      await save(index, record);
    }
    if (!valid()) return refuse("changed");
    record.stage = "complete";
    await save(index, record);
    return { ok: true, castId, aftermath: structuredClone(record.aftermath) };
  });
}

/**
 * **A WINDOW WHOSE CAST NEVER HAPPENED, CLOSED AND GIVEN BACK** (O-788; D-768's order). The caster's door opened
 * this window and then refused the cast before its Casting Test was built (Bone Shield's deadline passed while the
 * reactors answered, the Essence was spent meanwhile, a coordinator's claim moved, the budget was spent by another
 * door). Each paid claim is given back through `refund` (`spell-lock-reactions.mjs#refundSpellLockReaction`), its
 * aftermath row marked `refunded`, and the row ends `cancelled`, which blocks nothing. Write-ahead like a finish: the
 * row is `cancelling` while the gives run, so a give that cannot be confirmed leaves it for the sweep and never
 * gives twice. A cancelled row asked again answers as done; a resolved one is refused.
 *
 * @returns {Promise<{ok: boolean, reason?: string, castId?: string, refunded?: number, already?: boolean}>}
 *   `refunded` counts the reactors given anything back
 */
export async function cancelSpellLockWindow({ actor, castId, requesterId, validate, refund = null, now } = {}) {
  refund ??= defaultRefund;
  if (typeof refund !== "function") return refuse("invalid");
  return transact({ actor, castId, requesterId, validate, now }, async ({ rows, valid, save, stamp }) => {
    const index = rows.findIndex(row => row?.castId === castId);
    if (index < 0) return refuse("missing");
    const record = structuredClone(rows[index]);
    if (record.casterUuid !== actor.uuid || record.requesterId !== requesterId) return refuse("owner");
    if (record.stage === "cancelled") return { ok: true, castId, refunded: 0, already: true };
    if (record.stage === "complete") return refuse("alreadyResolved");
    if (record.stage !== "ready") return refuse("reconcile");
    record.stage = "cancelling";
    record.stageAt = stamp;
    await save(index, record);
    let refunded = 0;
    for (let i = 0; i < record.claims.length; i += 1) {
      if (!valid()) return refuse("changed");
      const result = await refund({ claim: structuredClone(record.claims[i]) });
      if (!valid()) return refuse("changed");
      if (result?.ok !== true) return refuse("refundUncertain");
      const given = { reaction: result.reaction === true, use: result.use === true };
      if (given.reaction || given.use) refunded += 1;
      record.aftermath[i] = { reactorUuid: record.claims[i].reactorUuid, stage: "refunded", ...given };
      await save(index, record);
    }
    if (!valid()) return refuse("changed");
    record.stage = "cancelled";
    await save(index, record);
    return { ok: true, castId, refunded };
  });
}
