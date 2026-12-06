/**
 * **ONE BOSS ACTION THAT MOVES AND RELOADS** (O-792; the lead: *"These need to be fixed"*). The
 * Southsea Captain's **Cut and Reload**: *The captain moves up to half its Speed without provoking an
 * Opportunity Attack and reloads the flintlock pistol.* The press's plan is the Disengage door, which
 * `effects/boss-doors.mjs` lands after the card; this is the reload half, and it is the press's OWN
 * claim of its Boss point.
 *
 * Run inside the points' writer (`effects/boss-points.mjs#claimPress`), on the active GM's client
 * for a player's press: the label is checked against the creature's own Boss Actions and read off
 * `rules/boss-reloads.mjs#BOSS_ACTION_RELOADS`, the row's reload state is read here, and the whole
 * press is judged before the point is spent (D-768):
 *
 * - Half-Actions owed: the weapon door's own lock, receipt and Review (`payWeaponReload` with
 *   `by: "boss"`, D-2207) take the payment, and the payment IS the press's claim - ONE point, the
 *   row loaded in full. A second point is never spent.
 * - Nothing owed (or no such row): the point is claimed as for any press, the move still happens,
 *   and the card says nothing was reloaded.
 * - A payment or a shot waiting on a GM's Review: the whole press is refused, nothing spent.
 * - A reload owed with no active GM to hold the weapon's lock: refused, nothing spent.
 *
 * No flag from the asking client says anything was paid: the point is spent here, by this claim.
 */

import { payWeaponReload, RELOAD_PAYMENT } from "./reload-payment.mjs";
import { reloadRefForRowName, weaponReloadState } from "./reload-state.mjs";
import { bossActionReloadOf, pressReloadPlan } from "../rules/boss-reloads.mjs";
import { bossPressJudgement } from "../rules/boss-actions.mjs";

/**
 * @param {Actor} actor  the creature pressing
 * @param {{cost?: number, pressId?: string|null, name?: string|null, user?: User|null,
 *   claim: (o: {cost: number, pressId: string|null}) => Promise<object>,
 *   turnFacts: (actor: Actor) => {turnKey: string|null, lastTurnKey: string|null},
 *   prior?: object|null}} o
 *   `claim` is the points' own queued judge-and-write; `prior` the creature's last press record
 * @param {{game?: object, resolve?: Function}} [deps]
 * @returns {Promise<{ok: boolean, reason: string|null, held: number, left: number, cost: number,
 *   reloaded?: {ok: boolean, reason: string|null, row: string}}>}
 */
export async function claimPressWithReload(actor, { cost = 1, pressId = null, name = null, user = null, claim, turnFacts, prior = null } = {}, deps = {}) {
  const game = deps.game ?? globalThis.game;
  const plan = bossActionReloadOf(name);
  const row = plan ? (actor?.system?.bossActions ?? []).find(r => r?.name === name) ?? null : null;
  // A label this creature does not hold is an ordinary press: nothing is reloaded.
  if (!row) return claim({ cost, pressId });
  // The row's own price, never the asker's (14 marks a ×2 on the row).
  const price = Math.max(1, Math.trunc(Number(row.cost)) || 1);
  // The same press asked again: the claim answers what it answered, and nothing is paid twice.
  if (pressId && prior?.id === pressId) return claim({ cost: price, pressId });
  const held = Math.max(0, Math.trunc(Number(actor.system?.bossPoints?.value)) || 0);
  const refuse = reason => ({ ok: false, reason, held, left: held, cost: price });
  const ref = reloadRefForRowName(actor, plan.row);
  const current = ref ? weaponReloadState(actor, ref) : null;
  const judged = pressReloadPlan({ current, receipt: current?.weapon?.getFlag?.("azeroth-rpg", RELOAD_PAYMENT) ?? null });
  if (judged.act === "refuse") return refuse("reloadPending");
  const withoutReload = async reason => {
    const verdict = await claim({ cost: price, pressId });
    return verdict?.ok ? { ...verdict, reloaded: { ok: false, reason, row: plan.row } } : verdict;
  };
  if (judged.act === "none") return withoutReload(judged.reason);
  // Only the active GM holds the weapon's lock (D-2207's door).
  if (!(game?.user?.isGM && game.users?.activeGM === game.user)) return refuse("noGM");
  let verdict = null;
  const result = await payWeaponReload({ actor, weaponId: ref, expected: structuredClone(current.state), user, by: "boss" }, {
    game, resolve: deps.resolve ?? globalThis.fromUuidSync,
    judge: async a => {
      const j = bossPressJudgement({ points: a.system?.bossPoints ?? {}, cost: price, ...turnFacts(a) });
      return j.ok ? null : j.reason;
    },
    pay: async () => {
      verdict = await claim({ cost: price, pressId });
      return verdict?.ok === true;
    }
  });
  if (result?.ok) return { ...verdict, reloaded: { ok: true, reason: null, row: plan.row } };
  if (verdict === null) {
    // Nothing was spent. Loaded since the judgement: the press goes on without the reload.
    if (result?.reason === "loaded") return withoutReload("loaded");
    if (["none", "short", "turnTaken"].includes(result?.reason)) return refuse(result.reason);
    return refuse("reloadPending");
  }
  if (!verdict.ok) return verdict;
  // The point is spent and the reload was not confirmed: the receipt waits on the GM's Review.
  return { ...verdict, reloaded: { ok: false, reason: "pending", row: plan.row } };
}
