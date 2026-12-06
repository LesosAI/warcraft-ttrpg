/**
 * **HEALING STREAM'S ROUND CARD** (O-799; the lead: *"Yeah I agree on 799. It should print a card each
 * new round so everyone can use it without finding it in the chat"*).
 *
 * At the start of each new round of a started fight (`AzerothCombat#_onStartRound`, on the active
 * GM's client), one PUBLIC card for each standing Healing Stream Totem on a scene the fight stands
 * on: the totem and its owner, the reach, the amount and the charges, a line where nobody in reach
 * is hurt, and a button every player sees (`data-open-to="all"`, D-779) and the door judges at the
 * press (`restorative-totems.mjs#pressHealingStream`). It is posted every round, whoever is hurt,
 * once a round for a totem (the round's key), and the previous round's card for that totem is
 * written over as expired with no button. Nothing here restores anything.
 */
import {restorativeTotemContext,RESTORATIVE_TOTEM_FLAG} from "./restorative-totems.mjs";
// The scenes a fight stands on (O-294): core makes a fight unlinked, so `combat.scene` is null at the table.
import {fightScenes} from "../rules/fight-scenes.mjs";
import {HEALING_STREAM_CARD,streamCardState,streamChargesLeft} from "../rules/restorative-totems.mjs";
import {PRESS_FLAGS} from "../rules/gm-writes.mjs";

export const RESTORATIVE_TOTEM_OFFER = HEALING_STREAM_CARD;
const TEMPLATE = "systems/azeroth-rpg/templates/chat/restorative-totem.hbs";
const pending = new Set();
const gmHere = () => game.user?.isGM && game.users?.activeGM?.id === game.user.id;
const text = (key,data={}) => game.i18n.format(`AZEROTH.RestorativeTotem.${key}`,data);
const offerOf = message => message?.author?.isGM ? (message.flags?.["azeroth-rpg"]?.[RESTORATIVE_TOTEM_OFFER] ?? null) : null;
const takenOf = message => {
  const taken = message?.flags?.["azeroth-rpg"]?.[PRESS_FLAGS.streamed];
  return Array.isArray(taken) ? taken : [];
};
/** Every GM-authored round card the predicate keeps. */
const cardsWhere = predicate => game.messages.filter(message=>{
  const offer = offerOf(message);
  return Boolean(offer) && predicate(offer,message);
});
const roundCards = key => cardsWhere(offer=>offer.key===key);

/** A card's standing now: `live`, `spent` or `expired`, judged against its fight. */
export function cardStateOf(message, combat = game.combats?.get(offerOf(message)?.combatId)) {
  const offer = offerOf(message);
  if (!offer) return "expired";
  return streamCardState({cardRound:offer.round,combatRound:combat?.round,started:combat?.started === true,
    expired:offer.expired,charges:offer.targets,taken:takenOf(message)});
}

/** The receipts a round's card has gathered (`RESTORATIVE_TOTEM_FLAG` on the fight, by round key). */
const receiptsFor = (combat,key) => (combat?.getFlag?.("azeroth-rpg",RESTORATIVE_TOTEM_FLAG) ?? []).filter(row=>row.round===key);

export async function renderRestorativeTotemCard(offer, {state = "live", taken = [], receipts = [], nobodyHurt = false} = {}) {
  const results = receipts.flatMap(receipt=>(receipt.targets ?? []).filter(row=>row.stage==="done")
    .map(row=>({text:text("RecoveredBy",{name:row.name ?? "",amount:row.restored ?? 0})})));
  return foundry.applications.handlebars.renderTemplate(TEMPLATE,{
    title:offer.totemName,name:offer.ownerName,
    description:text("RoundOffer",offer),
    charges:text("ChargesLeft",{left:streamChargesLeft({charges:offer.targets,taken}),targets:offer.targets}),
    nobodyHurt:state==="live" && nobodyHurt ? text("NobodyHurt",offer) : null,
    live:state==="live",spent:state==="spent",expired:state==="expired",
    results,
    reviewed:receipts.some(row=>row.stage==="reviewed"),
    uncertain:receipts.some(row=>!["done","reviewed"].includes(row.stage))
  });
}

/** Write one card over with what it is now; an unchanged card is left alone. */
async function redraw(message, combat, {expire = false} = {}) {
  const offer = offerOf(message);
  if (!offer) return;
  const state = expire ? "expired" : cardStateOf(message,combat);
  let nobodyHurt = false;
  if (state === "live") {
    const context = restorativeTotemContext(offer,game.user);
    nobodyHurt = context.ok ? context.nobodyHurt : false;
  }
  const content = await renderRestorativeTotemCard(offer,{state,taken:takenOf(message),receipts:receiptsFor(combat,offer.key),nobodyHurt});
  const update = {};
  if (content !== message.content) update.content = content;
  if (state === "expired" && offer.expired !== true) update[`flags.azeroth-rpg.${RESTORATIVE_TOTEM_OFFER}.expired`] = true;
  if (Object.keys(update).length) await message.update(update);
}

/**
 * Post this round's card for every standing Healing Stream Totem in the fight. Called from the
 * round's start (`AzerothCombat#_onStartRound`), never from a turn: deduplicated by the round's key,
 * so a second call posts nothing, and the totem's earlier cards are expired first.
 *
 * @returns {Promise<ChatMessage[]>}  the cards posted
 */
export async function postHealingStreamCards(combat, round = combat?.round) {
  const posted = [];
  if (!gmHere() || !combat?.started || !Number.isInteger(round) || combat.round !== round) return posted;
  const tokens = fightScenes(combat,game.scenes).flatMap(scene=>[...scene.tokens.values()]);
  for (const token of tokens) {
    const payload = {combatId:combat.id,round,sourceUuid:token.uuid};
    const context = restorativeTotemContext(payload,game.user);
    if (!context.ok || !context.key || pending.has(context.key) || roundCards(context.key).length) continue;
    const {key,owner,restoration,source} = context;
    pending.add(key);
    try {
      for (const old of cardsWhere(offer=>offer.sourceUuid===token.uuid && offer.key!==key && offer.expired!==true)) {
        await redraw(old,game.combats?.get(offerOf(old).combatId),{expire:true});
      }
      const offer = {...payload,key,name:restoration.name,totemName:source.actor.name ?? source.name,totemUuid:source.actor.uuid,
        ownerUuid:owner.uuid,ownerName:owner.name,resource:restoration.resource,amount:restoration.amount,
        range:restoration.range,targets:restoration.targets,expired:false};
      const content = await renderRestorativeTotemCard(offer,{state:"live",nobodyHurt:context.nobodyHurt});
      if (!gmHere() || !combat.started || combat.round !== round || roundCards(key).length) continue;
      // PUBLIC: no whisper, so every player sees the round's card and its button.
      posted.push(await ChatMessage.create({speaker:ChatMessage.getSpeaker({token:source}),content,
        flags:{"azeroth-rpg":{kind:"prompt",actorUuid:owner.uuid,[RESTORATIVE_TOTEM_OFFER]:offer,[PRESS_FLAGS.streamed]:[]}}}));
    } catch(error) {
      console.warn("azeroth-rpg | Healing Stream round card",error);
      ui.notifications?.warn(text("OfferFailed"));
    } finally {pending.delete(key);}
  }
  return posted;
}

/** Redraw a round's cards after a press or a review (who recovered what, the charges left). */
export async function refreshRestorativeTotemCards(combat,key) {
  if (!gmHere()) return;
  for (const message of roundCards(key)) await redraw(message,combat);
}

/** Redraw every card not yet expired: a Health or a position moved, a fight ended, a world loaded. */
export async function refreshLiveTotemCards() {
  if (!gmHere()) return;
  for (const message of cardsWhere(offer=>offer.expired!==true)) {
    const combat = game.combats?.get(offerOf(message).combatId) ?? null;
    await redraw(message,combat,{expire:!combat});
  }
}

export function registerRestorativeTotemHooks() {
  const warn = error=>console.warn("azeroth-rpg | Healing Stream round cards",error);
  const debounce = foundry.utils?.debounce ?? (fn=>fn);
  const refresh = debounce(()=>{ if (gmHere()) void refreshLiveTotemCards().catch(warn); },250);
  // The round card is posted from `AzerothCombat#_onStartRound` alone; these only keep a card's
  // words true while its round lasts, and expire the cards of a fight that ends.
  Hooks.on("createToken",refresh);
  Hooks.on("updateToken",refresh);
  Hooks.on("deleteToken",refresh);
  Hooks.on("updateActor",refresh);
  Hooks.on("deleteCombat",refresh);
  Hooks.once("ready",refresh);
}
