/**
 * **02's HEALING STREAM, ONE DOOR** (O-799; the lead: *"Yeah I agree on 799. It should print a card
 * each new round so everyone can use it without finding it in the chat"*).
 *
 * The round's card (`restorative-totem-offers.mjs#postHealingStreamCards`) and a Use of the totem
 * block's own Healing Stream ability (`applications/restorative-totems.mjs#healingStreamUse`) both
 * press through `pressHealingStream`, the one function: judged whole, then the charge CLAIMED on
 * the round's card (`effects/card-presses.mjs#claimCardPress`, kind `stream`), then the heal
 * written on the active GM's client through `RESTORATIVE_TOTEM_QUERY`, whose handler reads every
 * fact again, requires the claim the card records, and gives the charge back where it refuses
 * before anything is restored. The law is `rules/restorative-totems.mjs`.
 */
import {HEALING_STREAM_CARD,restorativeTotem,restorativeTotemRoundKey,restorativeTotemPressKey,restorativeTotemRefusal,
  restorativeTotemSelection,mayPressStream,streamPickRefusal,streamCardState} from "../rules/restorative-totems.mjs";
import {PRESS_FLAGS,gmAbsentFor} from "../rules/gm-writes.mjs";
import {HEALING_REFUSAL_WORDS} from "../rules/undead.mjs";
import {bondOf} from "../documents/bound.mjs";
import {feetApart} from "../canvas/footprints.mjs";
import {projectionRefusal} from "../rules/image-projection.mjs";
import {realmRefusalFor,realmStateFor} from "./spirit-realm.mjs";
import {iceBlockFor} from "../rules/ice-block.mjs";
// The scenes a fight stands on (O-294): core makes a fight unlinked, so `combat.scene` is null at the table.
import {fightOnScene} from "../rules/fight-scenes.mjs";
import {claimCardPress,cardPressUnrecordable} from "./card-presses.mjs";

export const RESTORATIVE_TOTEM_QUERY = "azeroth-rpg.restorativeTotem";
export const RESTORATIVE_TOTEM_FLAG = "restorativeTotemUses";
let queue = Promise.resolve();
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const gmHere = () => game.user?.isGM && game.users?.activeGM?.id === game.user.id;
const physical = actor => actor && !iceBlockFor(actor) && !projectionRefusal(actor, "ability") && !realmRefusalFor(actor, "ability");
const owns = (actor,user) => Boolean(user?.isGM || actor?.testUserPermission?.(user,"OWNER"));
const position = token => JSON.stringify([token?.x,token?.y,token?.elevation,token?._source?.level]);
const hurtOf = actor => Number(actor?.system?.health?.value) < Number(actor?.system?.health?.max);
/** A refusal that says the creature is not standing within reach of the totem at all. */
const OUT_OF_REACH = Object.freeze(["range","level","scene"]);

/** The words a row's refusal is said in, one literal key each. */
export const STREAM_REFUSAL_WORDS = Object.freeze({
  range: "AZEROTH.RestorativeTotem.Refuse.Range",
  level: "AZEROTH.RestorativeTotem.Refuse.Level",
  scene: "AZEROTH.RestorativeTotem.Refuse.Range",
  iceBlock: "AZEROTH.RestorativeTotem.Refuse.IceBlock",
  unhurt: "AZEROTH.RestorativeTotem.Refuse.Unhurt",
  sourceInactive: "AZEROTH.RestorativeTotem.Refuse.Down",
  missing: "AZEROTH.RestorativeTotem.Unavailable",
  notYours: "AZEROTH.RestorativeTotem.Refuse.NotYours"
});

/** Read choices from live source-scene documents. No amount, rank or charge a player supplies is
 * trusted. Healing Stream alone (O-797): Mana Tide's Mana is the aura door's laid tick. Any time in
 * the round (MY READING, O-799); the round itself must still be the one asked about. */
export function restorativeTotemContext({combatId,round,sourceUuid} = {}, user = game.user) {
  const combat = game.combats.get(combatId), source = fromUuidSync(sourceUuid ?? "");
  const refuse = reason => ({ok:false,reason});
  if (!combat?.started || combat.round !== round) return refuse("round");
  if (source?.documentName !== "Token" || source.parent?.tokens?.get(source.id) !== source || !source.actor) return refuse("source");
  if (!fightOnScene(combat, source.parent, game.scenes)) return refuse("scene");
  const bond = bondOf(source.actor), owner = bond?.ownerUuid ? fromUuidSync(bond.ownerUuid) : null;
  const restoration = restorativeTotem(bond,owner?.takenTalents?.() ?? []);
  if (!owner || !restoration || !physical(source.actor)) return refuse("source");
  const sourceFacts = {sceneId:source.parent.id,health:source.actor.system?.health?.value,
    defeated:combat.combatants?.some(c=>c.token?.uuid===source.uuid&&c.defeated) === true};
  // A totem that is down stands for nothing: no card is posted for it and no press is taken.
  if (sourceFacts.defeated || !(Number(sourceFacts.health) > 0)) return refuse("source");
  const isGM = user?.isGM === true, ownsShaman = owns(owner,user);
  const offered = [], actors = new Set();
  for (const target of source.parent.tokens.values()) {
    const actor = target.actor;
    // An inability to act (for example a projecting caster's physical body)
    // does not prevent receiving recovery. Spirits are outside this scene's
    // physical restoration; the actor API handles ordinary healing restrictions.
    if (!actor || realmStateFor(actor).in) continue;
    const level = source._source?.level;
    const hurt = hurtOf(actor);
    let refusal = level !== target._source?.level || !source.parent.levels?.has(level) ? "level" : null;
    if (iceBlockFor(actor)) refusal = "iceBlock";
    refusal ??= restorativeTotemRefusal({restoration,source:sourceFacts,
      target:{sceneId:target.parent.id,tokenUuid:target.uuid,hurt},distance:feetApart(source,target)});
    const ownsTarget = actor.testUserPermission?.(user,"OWNER") === true;
    const row = {id:target.uuid,name:target.name,token:target,actor,actorUuid:actor.uuid,refusal,hurt,ownsTarget,
      pick:streamPickRefusal({isGM,ownsShaman,ownsTarget})};
    // Linked copies are one Health pool. Prefer an in-range copy and never
    // offer the same actor twice as two Healing Stream targets.
    const prior = offered.find(entry=>entry.actor===actor);
    if (actors.has(actor.uuid)) {
      if (prior?.refusal && !refusal) offered.splice(offered.indexOf(prior),1,row);
      continue;
    }
    actors.add(actor.uuid);offered.push(row);
  }
  const ownsInReach = offered.some(row=>row.ownsTarget && !OUT_OF_REACH.includes(row.refusal));
  if (!mayPressStream({isGM,ownsShaman,ownsInReach})) return refuse("permission");
  return {ok:true,combat,source,owner,restoration,offered,
    nobodyHurt:!offered.some(row=>row.hurt && !OUT_OF_REACH.includes(row.refusal)),
    key:restorativeTotemRoundKey({combatId,round,sourceUuid})};
}

/** The round's card a press names, or null: GM-authored, carrying this round's key. */
function roundCard(messageId, key) {
  const message = messageId ? game.messages?.get(messageId) : null;
  const offer = message?.flags?.["azeroth-rpg"]?.[HEALING_STREAM_CARD];
  return message?.author?.isGM && key && offer?.key === key ? message : null;
}
const takenOn = message => {
  const taken = message?.flags?.["azeroth-rpg"]?.[PRESS_FLAGS.streamed];
  return Array.isArray(taken) ? taken : [];
};

/** Give back a charge the GM's client refused before restoring anything. */
async function releaseClaim(message, actorUuid) {
  const taken = takenOn(message);
  if (!message || !taken.includes(actorUuid)) return;
  try { await message.update({[`flags.azeroth-rpg.${PRESS_FLAGS.streamed}`]:taken.filter(uuid=>uuid!==actorUuid)}); }
  catch (error) { console.warn("azeroth-rpg | Healing Stream charge release",error); }
}

/** Serialize claims on the active GM. A pending receipt never auto-replays. */
export async function restorativeTotemQueryHandler(payload = {}, {user = game.user} = {}) {
  let roundKey = null;
  const run = async () => {
    const refuse = reason => ({ok:false,reason});
    if (!gmHere()) return refuse("authority");
    if (payload.operation === "review") {
      if (!user?.isGM || payload.acknowledged !== true) return refuse("permission");
      const combat=game.combats.get(payload.combatId);
      const records=combat?.getFlag("azeroth-rpg",RESTORATIVE_TOTEM_FLAG);
      const receipt=Array.isArray(records)?records.find(row=>row.key===payload.key):null;
      if (!receipt) return refuse("record");
      roundKey = receipt.round ?? null;
      if (["done","reviewed"].includes(receipt.stage)) return {ok:true,already:true,receipt};
      if (!same(receipt,payload.expected)) return refuse("changed");
      const reviewed={...receipt,stage:"reviewed",reviewedBy:user.id,reviewedAt:Date.now()};
      const next=records.map(row=>row.key===receipt.key?reviewed:row);
      try {
        await combat.setFlag("azeroth-rpg",RESTORATIVE_TOTEM_FLAG,next);
        if (!same(combat.getFlag("azeroth-rpg",RESTORATIVE_TOTEM_FLAG),next)) return refuse("writeUncertain");
        return {ok:true,receipt:reviewed};
      } catch {return refuse("writeUncertain");}
    }
    roundKey = restorativeTotemRoundKey(payload);
    const message = roundCard(payload.messageId, roundKey);
    if (!message) return refuse("card");
    const offer = message.flags["azeroth-rpg"][HEALING_STREAM_CARD];
    const taken = takenOn(message);
    // The claim the card records for this creature, if any: nothing is restored without one, and a
    // refusal before anything is restored gives it back.
    const pressed = fromUuidSync(payload.target ?? "")?.actor?.uuid ?? null;
    const claimed = pressed && taken.includes(pressed) ? pressed : null;
    if (!claimed) return refuse("claim");
    const release = async reason => { await releaseClaim(message, claimed); return refuse(reason); };
    const context = restorativeTotemContext(payload,user);
    if (!context.ok) return release(context.reason);
    const {combat,source,owner,restoration} = context;
    if (streamCardState({cardRound:offer.round,combatRound:combat.round,started:combat.started,expired:offer.expired,charges:offer.targets,taken}) === "expired") return release("expired");
    // The card's word for the round's allowance and amount; the live talents decide neither mid-round.
    const allowance = {...restoration,amount:offer.amount,targets:offer.targets};
    const selected = restorativeTotemSelection(allowance,context.offered,[payload.target],{taken:taken.filter(uuid=>uuid!==claimed)});
    if (!selected.ok) return release(selected.reason);
    const [row] = selected.targets;
    if (row.actorUuid !== claimed) return release("claim");
    if (row.pick) return release(row.pick);
    const undead = row.actor._undeadHealingRefusal?.({from:owner,givenBy:null}) ?? null;
    if (undead) return release("undead");
    const key = restorativeTotemPressKey(roundKey,row.actorUuid);
    const plans = [{...row,position:position(row.token)}];
    let expected = structuredClone(combat.getFlag("azeroth-rpg",RESTORATIVE_TOTEM_FLAG) ?? []);
    if (!Array.isArray(expected)) return refuse("record");
    const prior = expected.find(entry=>entry.key===key);
    if (prior) return ["done","reviewed"].includes(prior.stage) ? {ok:true,already:true,receipt:prior} : refuse("reconcile");
    const sourcePosition = position(source);
    const unchanged = () => {
      if (!gmHere() || !same(combat.getFlag("azeroth-rpg",RESTORATIVE_TOTEM_FLAG) ?? [],expected)) return false;
      if (!takenOn(message).includes(claimed)) return false;
      const now = restorativeTotemContext(payload,user);
      return now.ok && now.combat===combat && now.source===source && now.owner===owner
        && same(now.restoration,restoration) && position(source)===sourcePosition
        && plans.every(plan=>now.offered.some(next=>next.id===plan.id && next.actor===plan.actor && !next.refusal && !next.pick
          && position(next.token)===plan.position));
    };
    if (!unchanged()) return release("changed");
    const save = async next => {
      if (!unchanged()) throw Error("Totem restoration changed");
      await combat.setFlag("azeroth-rpg",RESTORATIVE_TOTEM_FLAG,next);
      if (!same(combat.getFlag("azeroth-rpg",RESTORATIVE_TOTEM_FLAG),next)) throw Error("Totem restoration receipt unconfirmed");
      expected = next;
    };
    let receipt = {key,round:roundKey,messageId:message.id,stage:"pending",name:restoration.name,resource:restoration.resource,
      amount:offer.amount,ownerUuid:owner.uuid,
      targets:plans.map(plan=>({tokenUuid:plan.id,actorUuid:plan.actor.uuid,name:plan.name,stage:"pending"}))};
    try {
      await save([...expected,receipt]);
      for (const plan of plans) {
        if (!unchanged()) return refuse("changed");
        receipt = {...receipt,targets:receipt.targets.map(t=>t.tokenUuid===plan.id?{...t,stage:"applying"}:t)};
        await save(expected.map(r=>r.key===key?receipt:r));
        if (!unchanged()) return refuse("changed");
        // The claim write yields: another action may change Health meanwhile.
        // Read immediately before restoration, not before awaiting that write.
        const before = plan.actor.system.health.value;
        await plan.actor.applyHealing(offer.amount,{from:owner,feature:true,featureName:restoration.name});
        const after = plan.actor.system.health.value;
        // Combat flags are shared with players. Record the amount recovered,
        // not another creature's private current Health.
        receipt = {...receipt,targets:receipt.targets.map(t=>t.tokenUuid===plan.id?{...t,restored:Math.max(0,after-before),stage:"done"}:t)};
        await save(expected.map(r=>r.key===key?receipt:r));
      }
      receipt = {...receipt,stage:"done"};await save(expected.map(r=>r.key===key?receipt:r));
      return {ok:true,receipt};
    } catch { return refuse("writeUncertain"); }
  };
  const result = queue.then(run,run);queue = result.catch(()=>{});
  const outcome=await result;
  const combat=game.combats.get(payload.combatId);
  if (gmHere() && combat && roundKey) {
    try {await (await import("./restorative-totem-offers.mjs")).refreshRestorativeTotemCards(combat,roundKey);}
    catch {outcome.feedbackError=true;}
  }
  return outcome;
}

export async function requestRestorativeTotem(payload) {
  const gm = game.users?.activeGM;
  if (!gm) return {ok:false,reason:"authority"};
  if (gm.id === game.user.id) return restorativeTotemQueryHandler(payload,{user:game.user});
  try { return await gm.query(RESTORATIVE_TOTEM_QUERY,payload,{timeout:15000}); }
  catch { return {ok:false,reason:"writeUncertain"}; }
}

/** The words for what the GM's client answered. */
const OUTCOME_WORDS = Object.freeze({
  reconcile: "AZEROTH.RestorativeTotem.Uncertain",
  writeUncertain: "AZEROTH.RestorativeTotem.Uncertain",
  expired: "AZEROTH.RestorativeTotem.Expired",
  round: "AZEROTH.RestorativeTotem.Expired",
  notYours: "AZEROTH.RestorativeTotem.Refuse.NotYours",
  // Owns nothing in reach and is not the shaman's: said as such, never as the pick refused.
  permission: "AZEROTH.RestorativeTotem.NoneYours",
  authority: "AZEROTH.Card.PressNoGM"
});

/**
 * **THE ONE PRESS** (O-799): the round card's button and a Use of the block's own Healing Stream
 * ability both come here, so a round never restores more creatures than its card has charges.
 * Judged whole first (D-768): a GM to write it (`gmAbsentFor`), the round, the card's standing, the
 * creature's reach, Ice Block and level, whether this presser may pick it, and the undead healing
 * judgement. Then the charge is claimed on the card, then the heal is asked of the active GM.
 *
 * @param {ChatMessage} message  the round's card
 * @param {string} tokenUuid     the creature that recovers, one a press (MY READING)
 * @returns {Promise<{ok: boolean, reason: string|null, data: object, already?: boolean}>}  `reason`
 *   an i18n key to format with `data`, or a GM's refusal already in words
 */
export async function pressHealingStream(message, tokenUuid, {user = game.user} = {}) {
  const flags = message?.flags?.["azeroth-rpg"] ?? {};
  const offer = flags[HEALING_STREAM_CARD] ?? null;
  const no = (reason, data = {}) => ({ok:false,reason,data});
  if (!offer || !message?.author?.isGM) return no("AZEROTH.RestorativeTotem.Unavailable");
  if (gmAbsentFor({owned:[false],isGM:user?.isGM === true,gmActive:Boolean(game.users?.activeGM)}) || cardPressUnrecordable(message)) return no("AZEROTH.Card.PressNoGM");
  const context = restorativeTotemContext(offer,user);
  if (!context.ok) return no(OUTCOME_WORDS[context.reason] ?? "AZEROTH.RestorativeTotem.Unavailable");
  const taken = takenOn(message);
  const state = streamCardState({cardRound:offer.round,combatRound:context.combat.round,started:context.combat.started,
    expired:offer.expired,charges:offer.targets,taken});
  if (state === "expired") return no("AZEROTH.RestorativeTotem.Expired");
  if (state === "spent") return no("AZEROTH.RestorativeTotem.Spent");
  const row = context.offered.find(entry=>entry.id===tokenUuid) ?? null;
  const data = {name:row?.name ?? "",range:offer.range,from:context.owner.name};
  if (!row) return no("AZEROTH.RestorativeTotem.Unavailable",data);
  if (row.refusal) return no(STREAM_REFUSAL_WORDS[row.refusal] ?? "AZEROTH.RestorativeTotem.Unavailable",data);
  if (taken.includes(row.actorUuid)) return no("AZEROTH.RestorativeTotem.Again",data);
  if (row.pick) return no(STREAM_REFUSAL_WORDS[row.pick] ?? "AZEROTH.RestorativeTotem.Refuse.NotYours",data);
  const undead = row.actor._undeadHealingRefusal?.({from:context.owner,givenBy:null}) ?? null;
  if (undead) return no(HEALING_REFUSAL_WORDS[undead] ?? "AZEROTH.RestorativeTotem.Unavailable",data);
  const claimed = await claimCardPress(message,{kind:"stream",uuid:row.actorUuid,allowed:offer.targets});
  if (!claimed.ok) return no(claimed.reason ?? "AZEROTH.RestorativeTotem.Spent",data);
  const result = await requestRestorativeTotem({combatId:offer.combatId,round:offer.round,sourceUuid:offer.sourceUuid,
    target:row.id,messageId:message.id});
  if (result?.ok) {
    const restored = result.receipt?.targets?.[0]?.restored ?? 0;
    return {ok:true,reason:result.already ? "AZEROTH.RestorativeTotem.Already" : "AZEROTH.RestorativeTotem.RecoveredBy",
      data:{...data,amount:restored},already:result.already === true};
  }
  return no(OUTCOME_WORDS[result?.reason] ?? STREAM_REFUSAL_WORDS[result?.reason] ?? "AZEROTH.RestorativeTotem.Unavailable",data);
}
