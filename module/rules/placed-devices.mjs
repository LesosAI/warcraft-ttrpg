/** 08 §13: bounded device records, without invented target stats or climbing rules. */
export const PLACED_DEVICE="placedDevice";
export const PLACED_DEVICE_RECEIPT="placedDeviceReceipt";
export function placedDeviceKind(item){
  if(item?.type!=="gear"||item.system?.source?.document!=="08-EQUIPMENT"
    ||item.system.source.section!=="13 · Ordnance and devices · Devices")return null;
  return {"target-dummy":"dummy","advanced-target-dummy":"dummy","masterwork-target-dummy":"dummy","spring-loaded-grapple":"grapple"}[item.system.identifier]??null;
}
/**
 * **A TARGET DUMMY'S ROUNDS ARE ITS OWN ROW'S** (Phase 12, D-2558): *for three rounds*, *four*, *six*, stamped by the
 * parser at `system.use.device.draws.rounds` (`rules/gear-devices.mjs#readDevice`). A tracker laid before Phase 12
 * carries no `rounds` and was the plain Target dummy's three (`roundsOf`); an item with no stamp answers null here, and the
 * placed-device door then takes `LEGACY_DUMMY_ROUNDS`, as every dummy lasted before 0.19.5.
 */
export function dummyRounds(item){
  const n=Math.trunc(Number(item?.system?.use?.device?.draws?.rounds));
  return n>0?n:null;
}
export const LEGACY_DUMMY_ROUNDS=3;
export function roundsOf(state){
  const n=Math.trunc(Number(state?.rounds));
  return n>0?n:LEGACY_DUMMY_ROUNDS;
}
/**
 * **THE DUMMY CLEANER'S JUDGEMENT** (the 0.19.5 gear-devices run, 2026-12-21; the special-equipment cleaner's
 * rule, `special-equipment.mjs#cleanerTakes`, D-2556). A tracker is laid with core's round duration, so core's
 * expiry (14.367 `ActiveEffectRegistry#refresh`) deletes it too, and `Combat#nextRound` moves the world's clock, so
 * `updateCombat` AND `updateWorldTime` both run the cleaner: two deletes of one tracker were a page error
 * (*ActiveEffect "..." does not exist!*). The cleaner takes a tracker whose own rounds are over (`elapsed` at or past
 * `roundsOf`, or before its start) unless a delete of it is already in flight here (`pending`) or core has
 * already unregistered it to delete it (`coreTracks`, not `registered`, its `remaining` spent). One the cleaner
 * takes, it unregisters from core before its delete is sent, as core does with its own.
 *
 * @param {object|null} state  the tracker's `placedDevice` flag
 * @param {{elapsed?: number|null, coreTracks?: boolean, registered?: boolean, remaining?: number|null, pending?: boolean}} o
 */
export function dummyCleanerTakes(state,{elapsed=null,coreTracks=false,registered=false,remaining=null,pending=false}={}){
  if(state?.kind!=="dummy"||pending||elapsed===null||!Number.isFinite(elapsed))return false;
  if(coreTracks&&!registered&&remaining!==null&&Number(remaining)<=0)return false;
  return elapsed<0||elapsed>=roundsOf(state);
}
export function dummyElapsed(state,{combatUuid=null,round=null,time=0}={}){
  if(state?.version!==1||state.kind!=="dummy"||!Number.isFinite(state.time)||!Number.isInteger(state.startRound))return null;
  if(state.combatUuid&&state.combatUuid===combatUuid&&Number.isInteger(round))return round-state.startRound;
  return Math.max(state.manualRound??0,state.lastElapsed??0,Math.floor((time-state.time)/6));
}
export function dummyClaim(state,{requestId,...clock}={}){
  if(typeof requestId!=="string"||!requestId||!Array.isArray(state?.claims))return {ok:false};
  if(state.claims.some(c=>c.requestId===requestId))return {ok:true,already:true,state};
  const elapsed=dummyElapsed(state,clock);
  const rounds=roundsOf(state);
  if(elapsed===null||elapsed<0||elapsed>=rounds||state.claims.length>=rounds||state.claims.some(c=>c.round===elapsed))return {ok:false};
  return {ok:true,state:{...state,lastElapsed:elapsed,claims:[...state.claims,{round:elapsed,requestId}]}};
}
export function grappleDistanceAllowed(feet){return Number.isFinite(feet)&&feet>=0&&feet<=60;}
