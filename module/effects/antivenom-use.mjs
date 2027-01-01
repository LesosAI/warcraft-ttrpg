import {AZEROTH} from '../config.mjs';
import {isCleanse,cleanseOf,antivenomJudgement} from '../rules/antivenom.mjs';
import {AFFLICTION_FLAG} from '../rules/afflictions.mjs';
import {spendOne} from '../rules/consumables.mjs';
import {plainEffect,archmageCasters,dispelGatesOn} from './dispel.mjs';
import {endNullifiedEffect} from './nullifier.mjs';
import {endCarrier} from './cures.mjs';
import {acquireConsumableUse} from './consumable-use-lock.mjs';
import {refuseDispersion} from './dispersion-protection.mjs';
import {refuseAncientDespair} from './ancient-despair-refusal.mjs';
import {realmRefusalFor} from './spirit-realm.mjs';
import {receiptOpen} from '../rules/use-receipts.mjs';
import {askGM,clearReceipt,warnUse,writeRecord} from './use-receipts.mjs';

export const ANTIVENOM_QUERY='azeroth-rpg.antivenom';
const FLAG='antivenomUse';
const words=key=>game.i18n.localize(`AZEROTH.Use.Antivenom.${key}`);
const itemState=item=>JSON.stringify({name:item.name,use:item.system.use,quantity:item.system.quantity});
const effectState=effect=>JSON.stringify(effect.toObject());
/**
 * **A CARRIED POISON'S TIER** (08 §12's Strong antivenom, *tier 2 or lower*; D-2553): the tier stamped
 * on the carrier where it was laid (a coating's recipe tier), else the tier of the creature whose
 * poison it is. A character's own tier is not its coating's, so a carrier laid by a character with
 * no stamp has no known tier, and MY READING (D-2553) is that it ends.
 */
export function poisonTierOf(effect){
  const aff=effect?.flags?.['azeroth-rpg']?.[AFFLICTION_FLAG];
  if(!aff||aff.kind!=='poison')return null;
  if(Number.isInteger(aff.tier)&&aff.tier>0)return aff.tier;
  const source=typeof aff.source?.uuid==='string'?globalThis.fromUuidSync?.(aff.source.uuid,{strict:false}):null;
  const tier=source?.type==='npc'?source.system?.tier:null;
  return Number.isInteger(tier)&&tier>0?tier:null;
}
const judgement=(effect,classification=null,cleanse=null)=>antivenomJudgement(plainEffect(effect),
  {classification,archmage:archmageCasters([plainEffect(effect)]),cleanse,tier:poisonTierOf(effect)});
const eligible=(actor,effect,classification=null,cleanse=null)=>!!effect&&judgement(effect,classification,cleanse).ok&&!dispelGatesOn(actor,[effect.id]).length;
/** The categories a draught's GM review may confirm: the ones its words end. */
const reviewCategories=cleanse=>['poison','disease','curse'].filter(k=>cleanse?.[k]);
/** Whether this draught's words reach past a poison (the Purification draught), which changes its card's words. */
const broad=cleanse=>reviewCategories(cleanse).length>1;
const barred=actor=>refuseDispersion(actor,'gear')||refuseAncientDespair(actor,'gear')||realmRefusalFor(actor,'gear');

export function antivenomReviewState(actor) {
  const receipt=actor?.getFlag('azeroth-rpg',FLAG)??null;
  const pending=receiptOpen(receipt);
  const item=actor?.items.get(receipt?.itemId),effect=actor?.effects.get(receipt?.effectId);
  const budget=actor?.activeFight?.()?.getCombatantsByActor(actor)?.[0]?.budget??null;
  const current={receipt,item:item?.toObject()??null,effect:effect?.toObject()??null,budget};
  return {pending,receipt,quantity:item?.system.quantity??0,effectPresent:!!effect,budget,
    expected:JSON.stringify(current)};
}

/** Review closes an uncertain attempt only after the GM settles its actual consequences. */
export async function reviewAntivenom(actor,{expected,acknowledged=false}={}) {
  if(!game.user?.isGM||game.users.activeGM?.id!==game.user.id||acknowledged!==true)return {ok:false,reason:'permission'};
  const release=acquireConsumableUse(actor);if(!release)return {ok:false,reason:'busy'};
  try{
    const state=antivenomReviewState(actor);
    if(!state.pending||state.expected!==expected)return {ok:false,reason:'changed'};
    const writer=state.receipt.writerId;
    if(writer&&writer!==game.user.id&&game.users.get(writer)?.active)return {ok:false,reason:'writerActive'};
    await writeRecord(actor,FLAG,{...state.receipt,stage:'reviewed',reviewedBy:game.user.id,reviewedAt:Date.now()});
    return {ok:true};
  }finally{release();}
}

/** The owner's chooser precedes every authoritative mutation. */
export async function useAntivenom(actor,item) {
  if(!actor?.isOwner||!isCleanse(item?.system?.use)||barred(actor))return null;
  const cleanse=cleanseOf(item.system.use);
  const release=acquireConsumableUse(actor);
  if(!release){ui.notifications.warn(game.i18n.localize('AZEROTH.Use.Busy'));return null;}
  let data;
  try{
    const state=itemState(item);
    let overTier=null;
    const options=[...actor.effects].flatMap(effect=>{
      const judged=judgement(effect,null,cleanse),review=judged.reason==='needsReview';
      // A poison above the draught's tier is not offered, and said in words where it is all there is (D-2553).
      if(judged.reason==='overTier')overTier??={effect:effect.name,poison:poisonTierOf(effect)};
      if((!judged.ok&&!review)||dispelGatesOn(actor,[effect.id]).length)return [];
      return [{key:effect.id,name:effect.name,description:review?words('NeedsClassification'):'',fingerprint:effectState(effect)}];
    });
    if(!options.length){
      ui.notifications.warn(overTier?game.i18n.format('AZEROTH.Use.Antivenom.OverTier',{name:item.name,tier:cleanse.tier,effect:overTier.effect,poison:overTier.poison})
        :broad(cleanse)?game.i18n.format('AZEROTH.Use.Antivenom.NoChoiceAny',{name:item.name}):words('NoChoice'));
      return null;
    }
    const {chooseOption}=await import('../dice/workflows.mjs');
    const pick=await chooseOption(item,options,null,{prompt:words(broad(cleanse)?'ChooseAny':'Choose')});
    if(!pick)return null;
    if(actor.items.get(item.id)!==item||itemState(item)!==state){ui.notifications.warn(game.i18n.localize('AZEROTH.Use.Changed'));return null;}
    data={requestId:foundry.utils.randomID(),actorUuid:actor.uuid,itemId:item.id,effectId:pick.key,
      itemState:state,effectState:pick.fingerprint};
  }finally{release();}
  const result=await askGM(ANTIVENOM_QUERY,data,antivenomQueryHandler);
  if(!result.ok){warnUse(result,words(result.pending?'Pending':'Refused'));return null;}
  return game.messages.get(result.messageId)??null;
}

/** One selected poison on an owned actor; the GM rechecks before payment. */
export async function antivenomQueryHandler(data={}, {user=null}={}) {
  const refuse=(reason,pending=false)=>({ok:false,reason,pending});
  if(!game.user?.isGM||(game.users.activeGM&&game.users.activeGM.id!==game.user.id)||!user?.active)return refuse('authority');
  if(typeof data.actorUuid!=='string'||typeof data.requestId!=='string'||!data.requestId||data.requestId.length>64)return refuse('request');
  const actor=await fromUuid(data.actorUuid);
  if(actor?.documentName!=='Actor'||!actor.testUserPermission(user,'OWNER'))return refuse('owner');
  const release=acquireConsumableUse(actor);
  if(!release)return refuse('busy');
  let claimed=false;
  try{
    const prior=actor.getFlag('azeroth-rpg',FLAG);
    if(prior?.requestId===data.requestId)return prior.stage==='complete'?{ok:true,messageId:prior.messageId}:refuse('reviewed');
    const item=actor.items.get(data.itemId),effect=actor.effects.get(data.effectId);
    const unchanged=()=>game.users.activeGM?.id===game.user.id&&user.active&&actor.testUserPermission(user,'OWNER')&&actor.items.get(data.itemId)===item
      &&item?.type==='gear'&&isCleanse(item.system.use)&&itemState(item)===data.itemState
      &&!!effect&&actor.effects.get(data.effectId)===effect&&effectState(effect)===data.effectState&&!barred(actor);
    if(!unchanged())return refuse('changed');
    if(dispelGatesOn(actor,[effect.id]).length)return refuse('gateRequired');
    const cleanse=cleanseOf(item.system.use);
    let classification=null;
    const first=judgement(effect,null,cleanse);
    if(first.reason==='needsReview'){
      const {chooseOption}=await import('../dice/workflows.mjs');
      const kinds=reviewCategories(cleanse);
      const pick=await chooseOption(item,[{key:'cancel',name:words('Cancel'),description:''},
        ...kinds.map(k=>({key:k,name:words(`Classify${k[0].toUpperCase()}${k.slice(1)}`),description:words('ClassificationEffect')}))],null,
      {prompt:game.i18n.format(broad(cleanse)?'AZEROTH.Use.Antivenom.ClassifyAny':'AZEROTH.Use.Antivenom.Classify',{actor:actor.name,effect:effect.name})});
      if(!kinds.includes(pick?.key))return refuse('cancelled');
      // Only this active-GM choice can supply classification; ignore client fields.
      classification={harmful:true,category:pick.key};
    }else if(first.ok&&first.category==='curse'){
      // A curse the system marks (`rules/curses.mjs#isCurse`) is classified by the mark, never by a client.
      classification={harmful:true,category:'curse'};
    }
    const valid=()=>unchanged()&&eligible(actor,effect,classification,cleanse);
    if(!valid())return refuse('changed');
    const held=item.system.quantity??1;
    if(held<=0)return refuse('empty');
    const receipt={requestId:data.requestId,stage:'claimed',userId:user.id,writerId:game.user.id,itemId:item.id,effectId:effect.id,
      itemName:item.name,effectName:effect.name,quantity:held,classification};
    // An earlier use left open never stops this one (`rules/use-receipts.mjs`, 0.21.3).
    const clear=await clearReceipt(actor,FLAG,{user});
    if(!clear.ok)return clear;
    if(!valid())return refuse('changed');
    await writeRecord(actor,FLAG,receipt);claimed=true;
    if(!valid()){
      await actor.unsetFlag('azeroth-rpg',FLAG);claimed=false;return refuse('changed');
    }
    const {spendTurnBudget}=await import('../dice/workflows.mjs');
    if(!await spendTurnBudget(actor,item.system.use.action)){
      await actor.unsetFlag('azeroth-rpg',FLAG);claimed=false;return refuse('action');
    }
    // From here an uncertain result remains visible on the actor for GM review;
    // never retry payment or choose a replacement poison automatically.
    await writeRecord(actor,FLAG,{...receipt,stage:'actionPaid'});
    if(!valid())return refuse('changedAfterPayment',true);
    const itemName=item.name,action=item.system.use.action,spend=spendOne(held);
    if(spend?.delete)await item.delete();
    else if(spend)await item.update({'system.quantity':spend.quantity});
    await writeRecord(actor,FLAG,{...receipt,stage:'dosePaid'});
    await (await import('./equipment-travel.mjs')).endEquipmentInvisibility(actor,{event:'consumable'});
    if(game.users.activeGM?.id!==game.user.id||!user.active||!actor.testUserPermission(user,'OWNER')
      ||actor.effects.get(data.effectId)!==effect||!eligible(actor,effect,classification,cleanse)||effectState(effect)!==data.effectState||barred(actor))return refuse('changedAfterPayment',true);
    // A carrier ends through the affliction writer (D12 Phase 6); anything else keeps its gates.
    const result=await endCarrier(actor,effect.id,{by:actor})??await endNullifiedEffect({dispeller:actor,target:actor,effectId:effect.id,classification});
    if(!result.ok)return refuse(result.reason,true);
    await writeRecord(actor,FLAG,{...receipt,stage:'removed',result});
    const content=await foundry.applications.handlebars.renderTemplate('systems/azeroth-rpg/templates/chat/feature-card.hbs',{
      config:AZEROTH,title:itemName,subtitle:actor.name,speakerName:actor.name,action,
      uses:{value:spend?.delete?0:spend?.quantity??held,max:held},rolled:false,targets:[],provenance:[],
      note:game.i18n.format(broad(cleanse)?'AZEROTH.Use.Antivenom.EndedAny':'AZEROTH.Use.Antivenom.Ended',{name:effect.name})
    });
    const card=await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),content,
      flags:{'azeroth-rpg':{kind:'gear',itemId:data.itemId,title:itemName,antivenom:{requestId:data.requestId,effectId:effect.id,result},cueActor:actor.uuid}}});
    await writeRecord(actor,FLAG,{...receipt,stage:'complete',messageId:card.id,result});
    return {ok:true,messageId:card.id};
  }catch(error){
    // Said in words on the requesting client (AZEROTH.Use.Antivenom.Pending or
    // Refused), so a warning here and never a console error (CLAUDE.md §16).
    console.warn('azeroth-rpg | Antivenom use did not finish',error);
    return refuse('interrupted',claimed);
  }finally{release();}
}
