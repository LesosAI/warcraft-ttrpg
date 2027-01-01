import {weaponReloadState, RELOAD_FLAG} from "./reload-state.mjs";
import {RELOAD_PAID_BY, reloadAfterBossAction, reloadAfterPayment} from "../rules/reload.mjs";
import {dispersionRefusal} from "../rules/dispersion.mjs";
import {reloadAfterShot} from "../rules/reload.mjs";
import {receiptPending} from "../rules/boss-reloads.mjs";
import {SUPERSEDED,receiptRunning} from "../rules/use-receipts.mjs";
import {tellGM} from "./use-receipts.mjs";

export const RELOAD_PAYMENT = "reloadPayment";
const busy = new Set();
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);

/** Shared with firing: only the active GM may enter this document lock. */
export async function withReloadLock(weapon, operation) {
  if (!weapon?.uuid || busy.has(weapon.uuid)) return {ok:false,reason:"busy"};
  busy.add(weapon.uuid);
  try { return await operation(); }
  finally { busy.delete(weapon.uuid); }
}

/**
 * **A SHOT OR A RELOAD NOBODY FINISHED NEVER STOPS THE NEXT ONE** (0.21.3, `rules/use-receipts.mjs`), asked inside the
 * weapon's lock. An unfinished SHOT counts as fired, so the weapon is reloaded and goes on; an unfinished PAYMENT gives
 * no reload, and nothing is refunded. Only a shot being rolled right now asks to wait, for a minute at most: its claim
 * is held while the die is in the air, by this player's other dialog as much as by another client.
 *
 * @returns {Promise<{ok: true} | {ok: false, reason: "running"|"pending"}>}
 */
export async function settleReload(weapon, {game = globalThis.game, now = Date.now(), tell = tellGM} = {}) {
  const receipt = weapon.getFlag("azeroth-rpg",RELOAD_PAYMENT) ?? null;
  if (!receiptPending(receipt)) return {ok:true};
  if (receipt.stage === "firing" && receiptRunning(receipt,{now,isActive:id => game?.users?.get?.(id)?.active === true}))
    return {ok:false,reason:"running"};
  const fired = receipt.stage === "firing" ? reloadAfterShot(receipt.shotId) : null;
  const closed = {...receipt,version:1,stage:SUPERSEDED,previousStage:receipt.stage ?? null};
  await weapon.update({...(fired ? {[`flags.azeroth-rpg.${RELOAD_FLAG}`]:fired} : {}),
    [`flags.azeroth-rpg.${RELOAD_PAYMENT}`]:closed});
  if (weapon.getFlag("azeroth-rpg",RELOAD_PAYMENT)?.stage !== SUPERSEDED) return {ok:false,reason:"pending"};
  try { await tell(weapon.parent,{...receipt,itemName:weapon.name}); }
  catch (error) { console.warn("azeroth-rpg | the GM was not told of a closed weapon use",error); }
  return {ok:true};
}

/** Internal until firing and sheet controls share this coordinator. The caller
 * supplies the state it displayed; a second click cannot pay against new state.
 * The payment callback must return strict false only for confirmed nonpayment.
 *
 * `by` is how it is paid: `half` (one Half-Action, `pay(actor, "half")`) or `boss`
 * (14 §1's Boss Action, `pay(actor, "boss")`, which loads the weapon in full;
 * `rules/reload.mjs#reloadAfterBossAction`). A Boss Action reload is also handed a
 * `judge(actor)` that answers a refusal word or null, asked inside the lock before the
 * receipt is written, so a refused reload writes nothing and spends nothing (D-768).
 * The receipt records `by`, so a GM's Review completes what was being paid for.
 */
export async function payWeaponReload({actor, weaponId, expected, user, by = "half"} = {}, {
  game = globalThis.game, resolve = globalThis.fromUuidSync, pay, judge = null, now = Date.now, tell = tellGM
} = {}) {
  const authorized = () => game?.user?.isGM && game.users?.activeGM === game.user
    && user?.active && game.users.get(user.id) === user
    && resolve?.(actor?.uuid) === actor && actor.testUserPermission(user,"OWNER");
  const boss = by === "boss";
  if (!RELOAD_PAID_BY.includes(by) || (boss && typeof judge !== "function")) return {ok:false,reason:"invalid"};
  if (!authorized() || typeof pay !== "function") return {ok:false,reason:"invalid"};
  if (dispersionRefusal(actor,"gear")) return {ok:false,reason:"dispersion"};
  const first = weaponReloadState(actor,weaponId);
  if (!first || first.remaining === null) return {ok:false,reason:"invalid"};
  const weapon = first.weapon;
  return withReloadLock(weapon, async () => {
    if (dispersionRefusal(actor,"gear")) return {ok:false,reason:"dispersion"};
    let current = weaponReloadState(actor,weaponId);
    if (!authorized() || current?.weapon !== weapon || !same(current.state,expected))
      return {ok:false,reason:"changed"};
    const settled = await settleReload(weapon,{game,now:now(),tell});
    if (!settled.ok) return settled;
    current = weaponReloadState(actor,weaponId);
    if (!authorized() || current?.weapon !== weapon) return {ok:false,reason:"changed"};
    if (!current.remaining) return {ok:false,reason:"loaded"};
    const previous = weapon.getFlag("azeroth-rpg",RELOAD_PAYMENT);
    // The Boss Action is judged whole here, before the receipt: no points, too few,
    // or one already taken after this turn, and nothing is written.
    if (boss) {
      const refused = await judge(actor);
      if (refused) return {ok:false,reason:String(refused)};
    }
    // Foundry merges flag objects; retain prior fields so the expected receipt
    // matches the persisted object instead of mistaking retained fields for a race.
    // `by` is written every time, so a Boss Action receipt never leaks into the next one.
    const claim = {...previous,version:1,stage:"paying",writerId:game.user.id,
      state:structuredClone(current.state),cost:current.cost,by};
    const unchanged = () => authorized() && !dispersionRefusal(actor,"gear")
      && weaponReloadState(actor,weaponId)?.weapon === weapon
      && same(weaponReloadState(actor,weaponId)?.state,claim.state)
      && same(weapon.getFlag("azeroth-rpg",RELOAD_PAYMENT),claim);
    try {
      await weapon.setFlag("azeroth-rpg",RELOAD_PAYMENT,claim);
      if (!unchanged()) return {ok:false,reason:"pending"};
      const paid = await pay(actor,boss ? "boss" : "half");
      if (!unchanged()) return {ok:false,reason:"pending"};
      if (paid === false) {
        await weapon.setFlag("azeroth-rpg",RELOAD_PAYMENT,{...claim,stage:"refused"});
        return {ok:false,reason:"unpaid"};
      }
      if (paid !== true) return {ok:false,reason:"pending"};
      const next = (boss ? reloadAfterBossAction : reloadAfterPayment)(claim.cost,claim.state);
      if (!next) return {ok:false,reason:"pending"};
      // One update closes the receipt and records the paid Half-Action.
      await weapon.update({
        [`flags.azeroth-rpg.${RELOAD_FLAG}`]:next,
        [`flags.azeroth-rpg.${RELOAD_PAYMENT}`]:{...claim,stage:"paid"}
      });
      return authorized() && weaponReloadState(actor,weaponId)?.weapon === weapon
        && same(weaponReloadState(actor,weaponId)?.state,next)
        && weapon.getFlag("azeroth-rpg",RELOAD_PAYMENT)?.stage === "paid"
        ? {ok:true,remaining:weaponReloadState(actor,weaponId).remaining}
        : {ok:false,reason:"pending"};
    } catch { return {ok:false,reason:"pending"}; }
  });
}
