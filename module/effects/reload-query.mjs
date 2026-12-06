import {payWeaponReload} from "./reload-payment.mjs";
import {reviewWeaponReload} from "./reload-review.mjs";
import {reloadCarrierFor, weaponReloadState} from "./reload-state.mjs";
import {gmAbsentFor} from "../rules/gm-writes.mjs";
import {bossReloadOffer} from "../rules/reload.mjs";

export const RELOAD_QUERY = "azeroth-rpg.reloadWeapon";
export const RELOAD_REVIEW_QUERY = "azeroth-rpg.reviewWeaponReload";

// An owned weapon, or a creature's block row through its carrier (`reload-state.mjs`).
const weaponFor = reloadCarrierFor;

export async function reloadQueryHandler({weaponUuid,expected,by = "half"} = {}, {user} = {}, deps = {}) {
  try {
    const weapon = await weaponFor(weaponUuid,deps.fromUuid ?? globalThis.fromUuid);
    if (!weapon) return {ok:false,reason:"invalid"};
    if (by === "boss") return await bossReloadHandler(weapon,{expected,user},deps);
    if (by !== "half") return {ok:false,reason:"invalid"};
    const pay = deps.pay ?? (async (actor,action) => {
      const {spendTurnBudget} = await import("../dice/workflows.mjs");
      return spendTurnBudget(actor,action);
    });
    return await payWeaponReload({actor:weapon.parent,weaponId:weapon.id,expected,user},{...deps,pay});
  } catch {return {ok:false,reason:"pending"};}
}

/**
 * **A BOSS ACTION TO RELOAD** (14 §1; the lead: *"a boss may have a boss action to
 * reload"*), on the active GM's client: the weapon door's own lock, receipt and Review,
 * paid with ONE Boss Action through the points' one writer (`effects/boss-points.mjs`)
 * instead of a Half-Action, and the weapon loaded in full. The Boss Action is judged
 * whole first - no points, too few, one already taken after this turn - and refused
 * with nothing written; it touches neither the turn's budget nor the Reaction.
 */
async function bossReloadHandler(weapon,{expected,user},deps) {
  const points = deps.bossPoints ?? await import("./boss-points.mjs");
  const judge = deps.judge ?? (async actor => {
    const offer = bossReloadOffer({current:weaponReloadState(actor,weapon.id),
      points:actor.system?.bossPoints ?? {},...points.bossTurnFacts(actor)});
    return offer.open ? null : offer.reason;
  });
  const pay = deps.payBoss ?? (async actor => {
    const claimed = await points.claimBossPointsHere(actor,{cost:1,pressId:deps.pressId ?? globalThis.foundry?.utils?.randomID?.() ?? null});
    return claimed?.ok === true;
  });
  return payWeaponReload({actor:weapon.parent,weaponId:weapon.id,expected,user,by:"boss"},{...deps,pay,judge});
}

export async function reloadReviewQueryHandler({weaponUuid,expected,acknowledged,paid,fired} = {}, {user} = {}, deps = {}) {
  try {
    const weapon = await weaponFor(weaponUuid,deps.fromUuid ?? globalThis.fromUuid);
    if (!weapon) return {ok:false,reason:"invalid"};
    return await reviewWeaponReload({actor:weapon.parent,weaponId:weapon.id,expected,user,acknowledged,paid,fired},deps);
  } catch {return {ok:false,reason:"pending"};}
}

/** Payload contains document identity and the displayed state, never a cost or
 * permission supplied by the player. Query context authenticates the requester.
 */
export async function requestWeaponReload(weapon,expected,{game = globalThis.game, by = "half"} = {}) {
  const gm = game?.users?.activeGM;
  // Only the active GM's client holds the reload lock, so no GM online is refused
  // here, before anything is spent (`rules/gm-writes.mjs#gmAbsentFor`).
  if (gmAbsentFor({owned:[false],isGM:game?.user?.isGM === true,gmActive:Boolean(gm)})) return {ok:false,reason:"permission"};
  if (!gm || !weapon?.isOwner) return {ok:false,reason:"permission"};
  const data = {weaponUuid:weapon.uuid,expected,...(by === "boss" ? {by} : {})};
  try {
    return gm === game.user ? await reloadQueryHandler(data,{user:game.user})
      : await gm.query(RELOAD_QUERY,data,{timeout:15000});
  } catch {return {ok:false,reason:"pending"};}
}

export async function requestWeaponReloadReview(weapon,expected,decision,{game = globalThis.game} = {}) {
  const gm = game?.users?.activeGM;
  if (!gm || !game.user?.isGM) return {ok:false,reason:"permission"};
  const data = {weaponUuid:weapon.uuid,expected,acknowledged:decision?.acknowledged === true,
    paid:decision?.paid,fired:decision?.fired};
  try {
    return gm === game.user ? await reloadReviewQueryHandler(data,{user:game.user})
      : await gm.query(RELOAD_REVIEW_QUERY,data,{timeout:15000});
  } catch {return {ok:false,reason:"pending"};}
}
