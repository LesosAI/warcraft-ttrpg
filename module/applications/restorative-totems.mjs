import {restorativeTotemContext,requestRestorativeTotem,pressHealingStream,RESTORATIVE_TOTEM_FLAG,STREAM_REFUSAL_WORDS} from "../effects/restorative-totems.mjs";
import {RESTORATIVE_TOTEM_OFFER,cardStateOf} from "../effects/restorative-totem-offers.mjs";
import {isHealingStreamUse,streamChargesLeft} from "../rules/restorative-totems.mjs";
import {PRESS_FLAGS} from "../rules/gm-writes.mjs";
import {bondOf,worldActorOf} from "../documents/bound.mjs";

const text=(key,data={})=>game.i18n.format(`AZEROTH.RestorativeTotem.${key}`,data);
const OUT_OF_REACH=["range","level","scene"];
const takenOf=message=>{
  const taken=message?.flags?.["azeroth-rpg"]?.[PRESS_FLAGS.streamed];
  return Array.isArray(taken)?taken:[];
};

/**
 * **THE ROUND CARD'S PRESS** (O-799): the presser picks ONE creature that recovers (MY READING: one
 * a press, so two players never race for one pick of two), and the door judges it whole again.
 * A player is offered the creatures they own; the shaman's owner and the GM any creature in reach
 * (MY READING). Identities only are sent; the GM's client reads every fact again.
 */
export async function chooseRestorativeTotem(message) {
  const offer=message?.flags?.["azeroth-rpg"]?.[RESTORATIVE_TOTEM_OFFER];
  if (!message?.author?.isGM || !offer) return null;
  const state=cardStateOf(message);
  if (state!=="live") {ui.notifications.warn(text(state==="spent"?"Spent":"Expired"));return null;}
  const context=restorativeTotemContext(offer,game.user);
  if (!context.ok) {
    ui.notifications.warn(context.reason==="permission"?text("NoneYours"):context.reason==="round"?text("Expired"):text("Unavailable"));
    return null;
  }
  const taken=takenOf(message), isGM=game.user.isGM===true;
  const targets=context.offered
    .filter(row=>!row.pick && (!OUT_OF_REACH.includes(row.refusal) || (row.ownsTarget && !isGM))
      && (isGM || row.ownsTarget || row.token.object?.isVisible===true))
    .map(row=>{
      const reasonKey=row.refusal?STREAM_REFUSAL_WORDS[row.refusal]:taken.includes(row.actorUuid)?"AZEROTH.RestorativeTotem.Again":null;
      return {id:row.id,name:row.name,disabled:Boolean(reasonKey),
        reason:reasonKey?game.i18n.format(reasonKey,{name:row.name,range:offer.range}):null};
    });
  const content=await foundry.applications.handlebars.renderTemplate("systems/azeroth-rpg/templates/dialog/restorative-totem.hbs",{
    targets,description:text("RoundOffer",offer),
    charges:text("ChargesLeft",{left:streamChargesLeft({charges:offer.targets,taken}),targets:offer.targets})
  });
  const read=form=>form.querySelector('input[name="target"]:checked')?.value ?? null;
  const valid=target=>typeof target==="string" && targets.some(row=>row.id===target && !row.disabled);
  const choice=await foundry.applications.api.DialogV2.wait({
    window:{title:offer.totemName ?? offer.name},classes:["azeroth","azeroth-restorative-totem"],position:{width:440},
    content,rejectClose:false,buttons:[
      {action:"restore",label:text("Restore"),default:true,callback:(_event,button)=>{const target=read(button.form);return valid(target)?{target}:false;}},
      {action:"cancel",label:text("Cancel"),callback:()=>false}
    ],render:(_event,dialog)=>{
      const form=dialog.element.querySelector("form");
      const update=()=>{form.querySelector('[data-action="restore"]').disabled=!valid(read(form));};
      form.addEventListener("change",update);update();
    }
  });
  if (!valid(choice?.target)) return null;
  const result=await pressHealingStream(message,choice.target);
  ui.notifications[result?.ok?"info":"warn"](game.i18n.format(result?.reason ?? "AZEROTH.RestorativeTotem.Unavailable",result?.data ?? {}));
  return result;
}

/**
 * **A USE OF THE BLOCK'S OWN HEALING STREAM PRESSES THE ROUND'S CARD** (O-799): its card's Apply
 * opens the same chooser over the same card, so the Use and the card share the round's charges.
 * Out of a started fight there is no round card and the Use restores nothing (MY READING).
 *
 * @returns {Promise<boolean>}  true where the card was a Healing Stream Use and was handled here
 */
export async function healingStreamUse(message) {
  const flags=message?.flags?.["azeroth-rpg"] ?? {};
  if (flags.kind!=="ability") return false;
  const speaker=ChatMessage.getSpeakerActor(message.speaker);
  if (!speaker || !isHealingStreamUse(flags,bondOf(speaker))) return false;
  const tokenUuid=message.speaker?.scene && message.speaker?.token ? `Scene.${message.speaker.scene}.Token.${message.speaker.token}` : null;
  const actorUuid=(worldActorOf(speaker) ?? speaker).uuid;
  const cards=game.messages.filter(card=>{
    const offer=card.author?.isGM ? card.flags?.["azeroth-rpg"]?.[RESTORATIVE_TOTEM_OFFER] : null;
    if (!offer || cardStateOf(card)==="expired") return false;
    return tokenUuid ? offer.sourceUuid===tokenUuid : offer.totemUuid===actorUuid;
  }).sort((a,b)=>(b.flags["azeroth-rpg"][RESTORATIVE_TOTEM_OFFER].round - a.flags["azeroth-rpg"][RESTORATIVE_TOTEM_OFFER].round)
    || ((b.timestamp ?? 0) - (a.timestamp ?? 0)));
  if (!cards.length) {ui.notifications.warn(text("NoRoundCard"));return true;}
  await chooseRestorativeTotem(cards[0]);
  return true;
}

/** Resolve uncertainty explicitly, after the GM inspects/adjusts the actors.
 * This door never heals, clears a claim, or offers a retry. */
export async function reviewRestorativeTotem(message) {
  const offer=message?.flags?.["azeroth-rpg"]?.[RESTORATIVE_TOTEM_OFFER];
  if (!game.user.isGM || !message?.author?.isGM || !offer) return null;
  const combat=game.combats.get(offer.combatId);
  const receipt=(combat?.getFlag("azeroth-rpg",RESTORATIVE_TOTEM_FLAG) ?? [])
    .find(row=>row.round===offer.key && !["done","reviewed"].includes(row.stage));
  if (!receipt) {ui.notifications.info(text("Already"));return null;}
  const expected=structuredClone(receipt);
  const content=await foundry.applications.handlebars.renderTemplate("systems/azeroth-rpg/templates/dialog/restorative-totem-review.hbs",{
    targets:receipt.targets.map((row,index)=>({uuid:row.actorUuid,name:fromUuidSync(row.actorUuid)?.name ?? text("TargetNumber",{n:index+1}),
      status:text(row.stage==="done"?"Confirmed":row.stage==="pending"?"NotStarted":"Unconfirmed"),restored:row.restored,confirmed:row.stage==="done"}))
  });
  const acknowledged=await foundry.applications.api.DialogV2.wait({
    window:{title:text("Review")},classes:["azeroth","azeroth-totem-review"],position:{width:480},content,rejectClose:false,
    buttons:[{action:"review",label:text("MarkReviewed"),default:true,callback:(_event,button)=>button.form.elements.acknowledged?.checked===true},
      {action:"cancel",label:text("Cancel"),callback:()=>false}],
    render:(_event,dialog)=>{
      const form=dialog.element.querySelector("form");
      const update=()=>{form.querySelector('[data-action="review"]').disabled=form.elements.acknowledged?.checked!==true;};
      form.addEventListener("change",update);update();
      for (const link of form.querySelectorAll("[data-totem-actor]")) link.addEventListener("click",event=>{
        event.preventDefault();fromUuidSync(link.dataset.totemActor)?.sheet?.render({force:true});
      });
    }
  });
  if (!acknowledged) return null;
  const result=await requestRestorativeTotem({operation:"review",combatId:combat.id,key:receipt.key,expected,acknowledged:true});
  ui.notifications[result?.ok?"info":"warn"](text(result?.ok?"Reviewed":"ReviewChanged"));
  return result;
}
