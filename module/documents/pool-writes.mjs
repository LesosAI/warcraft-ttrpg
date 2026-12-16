/**
 * **EVERY POOL WRITE FOR ONE ACTOR, ONE AT A TIME** (the F2 review's should-fix 4; D-761's
 * lesson, which `documents/combat.mjs#oneAtATime` keeps for the turn budget).
 *
 * `AzerothActor#updatePool` writes `system.classes` WHOLE: every class entry, every pool
 * on it. Two writes made at once each read the classes as they stood when they began, so
 * the second landed over the first and lost it - a rune's Runic Power beside a cast's
 * Mana, a feature's price beside the Long Rest, the GM-side Unholy Presence gain beside a
 * player's spend. Run on this client one after another, keyed by the actor's uuid, each
 * write reads the classes when its turn comes and keeps what the last one wrote.
 *
 * **ONE QUEUE FOR THE RUNE DOOR TOO** (`documents/runes.mjs`): a rune spend works out the
 * weapons and the Runic Power and writes both in one update, inside this same queue, so a
 * spend and a cast are ordered against each other as well as two spends. A task in this
 * queue must never await another queued write for the same actor - `updatePool` itself
 * among them - or it waits on itself until the queue's patience runs out
 * (`rules/write-queue.mjs#WRITE_PATIENCE_MS`); the queued writers call
 * `AzerothActor#writePoolsNow`, the unqueued write, instead.
 *
 * Another client's write is not ordered by this one's queue: a GM's client and a player's
 * each keep their own. What the queue closes is the race ONE client makes against itself.
 */

import { writeQueue } from "../rules/write-queue.mjs";
import { poolHeldBy } from "../rules/pools.mjs";
// Murmur's Brimming reads what spilled past the cap; Spellcharge writes a school on each point (D-2254, D-2255).
import { MURMUR, overflowOf } from "../rules/murmur.mjs";
import { SPELLCHARGE, SPELLCHARGE_SCHOOLS, emptyRecord, gainCharge, recordFor, recordTotal, spendCharge } from "../rules/spellcharge.mjs";
// The Spellcharge point's picture (the Spellbreaker, slice SB-D).
import { SPELLCHARGE_CUE_OPTION, spellchargeCue } from "../rules/spellbreaker-feature-animations.mjs";

/** One queue a client holds for every actor's pool writes, keyed by the actor's uuid. */
const QUEUE = writeQueue({
  onStall: actor => ui.notifications?.warn(game.i18n.format("AZEROTH.Runes.Stalled", { name: actor?.name ?? "" }))
});

/**
 * Run a pool write for this actor after every one queued before it has landed, and read
 * the actor when its turn comes.
 *
 * @template T
 * @param {Actor|null} actor
 * @param {() => Promise<T>|T} task
 * @returns {Promise<T>}
 */
export function poolWrite(actor, task) {
  return QUEUE.run(actor?.uuid ?? actor?.id ?? "none", task, actor);
}

/** Whether a pool write for this actor is queued or running on this client. */
export function poolWritePending(actor) {
  return QUEUE.pending(actor?.uuid ?? actor?.id ?? "none");
}

/**
 * **A POOL MOVED BY A NUMBER, INSIDE THE QUEUE** (the 4b review's last small item: an Essence spend
 * read the snapshot and wrote an absolute value outside the queue, so a gain landing between the
 * read and the write was written over). The pool is read when this task's turn comes, the delta is
 * applied - floored at nothing, capped at the pool's top on a rise - and written through
 * `AzerothActor#writePoolsNow`. With `need`, a spend the pool cannot cover writes nothing and says
 * so. A rise of Essence or Runic Power names its door through `options` (`essenceGain`, `runicGain`).
 *
 * **WHICH POOL** (the Demon Hunter review's M2; D-1723): `itemId` names the class item's pool - and on the ONE Energy
 * pool a Rogue and a Demon Hunter share (02 §10), any member names it and the write lands on the holder, mirrored
 * into the other (`AzerothActor#writePoolsNow`); without it, the first by kind and name, as before.
 * **`empty`** takes the whole pool off, read when the task's turn comes (I Have Prepared's *you lose all your
 * Hatred*, the review's L13), never a number read off a snapshot before it.
 *
 * **WHAT WAS WRITTEN, NOT WHAT WAS ASKED** (the review's C9): `writePoolsNow` may refuse a rise (a named gain, the
 * unleashed hunter's Hatred) or cap it, so the pool is read again after the write and `after` is what it holds;
 * a write that moved nothing it was asked to is `reason: "refused"` and `ok: false`. `wanted` is what was asked.
 *
 * **WHAT SPILLED PAST THE CAP** (the Voidcaller's Brimming, D-2254: *When a gain would take your Murmur past its
 * cap, it rises to the cap and the rest is lost. Then make a Spirit Resilience Test*): every result carries
 * `overflow`, the points a rise would have put above the cap (`rules/murmur.mjs#overflowOf`), and `brimming`,
 * true where the pool is Murmur and something spilled - so the class team's door asks the Test off the write's
 * own answer. A gain at the cap spills the whole gain and still reports it, though nothing is written.
 *
 * **SPELLCHARGE BY SCHOOL** (the Spellbreaker, D-2255): with `name: "spellcharge"`, a rise takes `school` (the
 * school every new point records, `spellcharge.mjs#chargeSchool`) and `release` (the schools the player lets go
 * of, in order, to keep a new point at the cap; without it a point gained at the cap is lost), and a fall takes
 * `school` (that one school's points) or `pick` (an exact `{school: count}`, *any points you choose*); a fall
 * with neither takes the fallback (`spellcharge.mjs#takeAny`). The record is written in the same update as the
 * value. The result adds `schools` (the record after), `gained`, `spent`, `released` and `lost`.
 *
 * @param {Actor} actor
 * @param {{kind: string, name: string, itemId?: string|null}} which
 * @param {number} delta
 * @param {{need?: boolean, empty?: boolean, options?: object, school?: string|null, release?: string[], pick?: object|null}} [o]
 * @returns {Promise<{ok: boolean, reason: null|"noPool"|"short"|"refused", before: number, after: number, wanted: number, overflow: number, brimming: boolean}>}
 */
export function adjustPool(actor, { kind, name, itemId = null } = {}, delta = 0, { need = false, empty = false, options = {}, school = null, release = [], pick = null } = {}) {
  return poolWrite(actor, async () => {
    // A merged Energy pool answers for every member (02 §10, D-1723): `poolHeldBy` matches `itemId` or `itemIds`.
    const find = () => {
      const pools = actor?.poolSnapshot?.() ?? [];
      if (itemId === null || itemId === undefined) return pools.find(p => p.kind === kind && p.name === name) ?? null;
      return poolHeldBy(pools, itemId, kind, name);
    };
    const pool = find();
    if (!pool) return { ok: false, reason: "noPool", before: 0, after: 0, wanted: 0, overflow: 0, brimming: false };
    if (kind === "momentum" && pool.name === SPELLCHARGE) return adjustSpellcharge(actor, pool, find, delta, { need, empty, options, school, release, pick });
    const before = Math.max(0, Math.trunc(Number(pool.value)) || 0);
    const d = empty === true ? -before : (Math.trunc(Number(delta)) || 0);
    const top = Math.trunc(Number(pool.max));
    const overflow = overflowOf({ before, delta: d, cap: Number.isFinite(top) && top >= 0 ? top : null });
    const brimming = pool.name === MURMUR && overflow > 0;
    if (need && d < 0 && before < -d) return { ok: false, reason: "short", before, after: before, wanted: before, overflow, brimming };
    const raised = before + d;
    const wanted = Math.max(0, d > 0 && Number.isFinite(top) && top >= 0 ? Math.min(Math.max(top, before), raised) : raised);
    if (wanted === before) return { ok: true, reason: null, before, after: before, wanted, overflow, brimming };
    await actor.writePoolsNow([{ itemId: pool.itemId, kind, value: wanted }], {}, options);
    const after = Math.max(0, Math.trunc(Number(find()?.value)) || 0);
    const refused = after === before;
    // A refused rise spilled nothing: Brimming asks only where the Murmur was gained.
    return { ok: !refused, reason: refused ? "refused" : null, before, after, wanted, overflow: refused ? 0 : overflow, brimming: refused ? false : brimming };
  });
}

/**
 * The Spellcharge half of `adjustPool`, already inside the actor's queue: the record read when the task's turn
 * comes, the pure law (`gainCharge`, `spendCharge`) applied, and the value and record written in one update.
 */
async function adjustSpellcharge(actor, pool, find, delta, { need, empty, options, school, release, pick }) {
  const before = Math.max(0, Math.trunc(Number(pool.value)) || 0);
  const record = recordFor(before, pool.schools ?? null);
  const top = Math.trunc(Number(pool.max));
  const cap = Number.isFinite(top) && top >= 0 ? top : before;
  const d = empty === true ? -before : (Math.trunc(Number(delta)) || 0);
  const base = { before, overflow: 0, brimming: false, gained: emptyRecord(), spent: emptyRecord(), released: emptyRecord(), lost: 0 };
  let next = null;
  if (d > 0) {
    const g = gainCharge({ record, school, n: d, cap, release });
    next = { record: g.record, extra: { gained: g.gained, released: g.released, lost: g.lost, overflow: g.lost } };
  } else if (d < 0 || (pick && typeof pick === "object")) {
    const s = pick ? spendCharge({ record, pick }) : spendCharge({ record, school, n: -d });
    if (!s.ok) {
      // A spend the record cannot cover: refused whole where the caller needs it, else the most it can take.
      if (need || pick || school) return { ...base, ok: false, reason: "short", after: before, wanted: before, schools: record };
      const all = spendCharge({ record, n: before });
      next = { record: all.record, extra: { spent: all.spent } };
    } else {
      next = { record: s.record, extra: { spent: s.spent } };
    }
  }
  if (!next) return { ...base, ok: true, reason: null, after: before, wanted: before, schools: record };
  const wanted = recordTotal(next.record);
  const same = SPELLCHARGE_SCHOOLS.every(s => record[s] === next.record[s]);
  if (same) return { ...base, ...next.extra, ok: true, reason: null, after: before, wanted, schools: record };
  // **THE POINT'S PICTURE RIDES THE WRITE THAT MOVES IT** (the Spellbreaker, slice SB-D; the Tempo's shape, D-2097): a
  // gain in the school gained, a spend, never an emptying; at the Spellbreaker's token on this client's board, read by
  // every client's `updateActor` hook (`animation/director.mjs`). A write with no token here records none.
  const tok = (actor.getActiveTokens?.(true) ?? []).find(t => t.document?.parent?.id === globalThis.canvas?.scene?.id) ?? null;
  const cue = spellchargeCue({ gained: next.extra.gained, spent: next.extra.spent, empty, token: tok ? { sceneId: tok.document.parent.id, tokenId: tok.document.id } : null });
  await actor.writePoolsNow([{ itemId: pool.itemId, kind: "momentum", value: wanted, schools: next.record }], {}, cue ? { ...options, [SPELLCHARGE_CUE_OPTION]: cue } : options);
  const now = find();
  const after = Math.max(0, Math.trunc(Number(now?.value)) || 0);
  const written = recordFor(after, now?.schools ?? null);
  const refused = SPELLCHARGE_SCHOOLS.every(s => record[s] === written[s]);
  return { ...base, ...next.extra, ok: !refused, reason: refused ? "refused" : null, after, wanted, schools: written };
}
