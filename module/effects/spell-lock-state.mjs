export const SPELL_LOCK_RECEIPTS = "spellLockReceipts";
/** A receipt's stages that end it: paid, declined, or given back after the cast was refused (O-788). */
export const RECEIPT_DONE_STAGES = Object.freeze(["paid", "cancelled", "refunded"]);
const busy = new Set();
const identity = value => typeof value === "string" && value.trim().length > 0;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const writer = actor => globalThis.game?.user?.isGM === true
  && game.users?.activeGM?.id === game.user.id && fromUuidSync(actor?.uuid) === actor;

/** Claim one reactor's payment for one open Casting Test. The GM adapter must
 * validate requester ownership, the current cast, geometry and eligibility.
 * Its validate callback rechecks the cast and target throughout payment; the
 * payment callbacks independently check their remaining budgets. No callback
 * here rolls the cast or applies Silence: both belong to the cast lifecycle.
 *
 * Write-ahead stages deliberately survive lost acknowledgements. A partially
 * paid claim requires reconciliation, never an automatic second payment. */
export async function claimSpellLock({ actor, cast, validate, payReaction, payUse, fight = null, reactor = null } = {}) {
  const refuse = reason => ({ ok: false, reason });
  if (!identity(actor?.uuid) || !identity(cast?.id) || !identity(cast?.casterUuid)
    || actor.uuid === cast.casterUuid || cast.phase !== "open" || !writer(actor)
    || [validate, payReaction, payUse].some(fn => typeof fn !== "function")) return refuse("invalid");
  if (busy.has(actor.uuid)) return refuse("busy");
  busy.add(actor.uuid);
  const declared = { id: cast.id, casterUuid: cast.casterUuid };
  const read = () => actor.getFlag("azeroth-rpg", SPELL_LOCK_RECEIPTS) ?? [];
  let expected, record;
  try {
    expected = structuredClone(read());
    if (!Array.isArray(expected)) return refuse("receipts");
    if (expected.some(row => row?.castId === declared.id)) return refuse("alreadyClaimed");
    if (expected.some(row => !RECEIPT_DONE_STAGES.includes(row?.stage))) return refuse("reconcile");
    const index = expected.length;
    const unchanged = () => writer(actor) && same(read(), expected);
    const open = () => cast.id === declared.id && cast.casterUuid === declared.casterUuid && cast.phase === "open";
    const valid = () => unchanged() && open() && validate() === true && unchanged() && open();
    const save = async patch => {
      if (!unchanged()) throw Error("Spell Lock receipt changed");
      const next = structuredClone(expected);
      next[index] = structuredClone({ ...record, ...patch });
      await actor.setFlag("azeroth-rpg", SPELL_LOCK_RECEIPTS, next);
      if (!writer(actor) || !same(read(), next)) throw Error("Spell Lock receipt unconfirmed");
      expected = next; record = next[index];
    };
    if (!valid()) return refuse("changed");
    // The fight's round and turn the Reaction is paid in (`fight`), which a refund reads (O-788).
    await save({ castId: declared.id, casterUuid: declared.casterUuid, reactorUuid: actor.uuid,
      stage: "payingReaction", reactionPaid: null, usePaid: null, fight: identity(fight) ? fight : null,
      // Axe Toss names itself; Spell Lock's receipt keeps the shape it always had (`rules/spell-lock.mjs#castReactorOf`).
      ...(identity(reactor) && reactor !== "Spell Lock" ? { reactor } : {}) });
    if (!valid()) return refuse("changed");
    const reaction = await payReaction();
    if (reaction !== true) {
      await save({ stage: reaction === false ? "cancelled" : "unresolved", reactionPaid: reaction === false ? false : null });
      return refuse("reaction");
    }
    await save({ stage: "payingUse", reactionPaid: true });
    if (!valid()) return refuse("changed");
    const use = await payUse();
    if (use !== true) {
      await save({ stage: "unresolved", usePaid: use === false ? false : null });
      return refuse("useUncertain");
    }
    // A cast closing during payment must not receive a late Bane. Preserve
    // confirmed payment for reconciliation without publishing a paid claim.
    if (!valid()) {
      await save({ stage: "unresolved", usePaid: true });
      return refuse("changed");
    }
    await save({ stage: "paid", usePaid: true });
    if (!valid()) {
      await save({ stage: "unresolved" });
      return refuse("changed");
    }
    return { ok: true, claim: structuredClone(record) };
  } catch { return refuse("writeUncertain"); }
  finally { busy.delete(actor.uuid); }
}

/**
 * **A PAID CLAIM GIVEN BACK** (O-788): the cast it answered was refused after its window opened, so it never
 * happened. The two gives are the caller's (`spell-lock-reactions.mjs#refundSpellLockReaction`); this ledger
 * finds the paid receipt, runs them, and only then marks it `refunded`, in the same busy guard as a claim. A
 * give that fails leaves the receipt `paid`, which is the truth: nothing is given twice.
 *
 * @param {{actor: Actor, claim: object, giveReaction: () => Promise<boolean>, giveUse: () => Promise<boolean>,
 *   patch?: object}} o  `patch` is recorded on the receipt beside the stage
 * @returns {Promise<{ok: boolean, reason?: string, already?: boolean}>}
 */
export async function refundSpellLock({ actor, claim, giveReaction, giveUse, patch = {} } = {}) {
  const refuse = reason => ({ ok: false, reason });
  if (!identity(actor?.uuid) || claim?.reactorUuid !== actor.uuid || !identity(claim?.castId) || !writer(actor)
    || [giveReaction, giveUse].some(fn => typeof fn !== "function")) return refuse("invalid");
  if (busy.has(actor.uuid)) return refuse("busy");
  busy.add(actor.uuid);
  const read = () => actor.getFlag("azeroth-rpg", SPELL_LOCK_RECEIPTS) ?? [];
  try {
    const expected = structuredClone(read());
    if (!Array.isArray(expected)) return refuse("receipts");
    const index = expected.findIndex(row => same(row, claim));
    if (index < 0) {
      return expected.some(row => row?.castId === claim.castId && row.reactorUuid === actor.uuid && row.stage === "refunded")
        ? { ok: true, already: true } : refuse("missing");
    }
    if (expected[index].stage !== "paid") return refuse("stage");
    if (await giveReaction() !== true) return refuse("reactionUncertain");
    if (await giveUse() !== true) return refuse("useUncertain");
    // Marked on the receipts as they stand now: the gives awaited, and this claim's own row is what is marked.
    const now = structuredClone(read());
    const at = Array.isArray(now) ? now.findIndex(row => same(row, claim)) : -1;
    if (!writer(actor) || at < 0) return refuse("changed");
    const next = now;
    next[at] = { ...next[at], ...structuredClone(patch), stage: "refunded" };
    await actor.setFlag("azeroth-rpg", SPELL_LOCK_RECEIPTS, next);
    if (!writer(actor) || !same(read(), next)) return refuse("writeUncertain");
    return { ok: true };
  } catch { return refuse("writeUncertain"); }
  finally { busy.delete(actor.uuid); }
}
