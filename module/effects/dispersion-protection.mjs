import {dispersionRefusal} from '../rules/dispersion.mjs';
import {registerDispersionEndingHooks} from './dispersion-ending.mjs';
import {refusePetrified} from './petrification.mjs';

export function refuseDispersion(actor,operation) {
  // **THE POTION OF PETRIFICATION** (08 §12; D-2553) shares this door's attack, cast, gear and damage
  // sites: a petrified creature cannot act and cannot be harmed. A target or a forced move is no refusal.
  if(['attack','cast','gear','damage'].includes(operation)&&refusePetrified(actor,operation))return true;
  const reason=dispersionRefusal(actor,operation);
  if(reason)globalThis.ui?.notifications?.info(globalThis.game?.i18n?.localize(reason) ?? reason);
  return Boolean(reason);
}

/** Catch a form entered while an earlier damage operation awaited a write.
 * Manual Health edits and non-damage costs are not inferred to be damage. */
export function dispersionDamageUpdateBlocked(actor,change={},options={}) {
  if(!(options.azerothDamageApplied>0) || !dispersionRefusal(actor,'damage'))return false;
  return ['value','temp'].some(key=>{
    const path=`system.health.${key}`;
    const value=Object.hasOwn(change,path)?change[path]:change.system?.health?.[key];
    return typeof value==='number' && value<(actor.system?.health?.[key] ?? 0);
  });
}

export function registerDispersionProtectionHooks() {
  registerDispersionEndingHooks();
  Hooks.on('preUpdateActor',(actor,change,options)=>{
    if(dispersionDamageUpdateBlocked(actor,change,options)) {
      refuseDispersion(actor,'damage');return false;
    }
  });
}
