import {weaponReloadState} from "../effects/reload-state.mjs";
import {bossReloadOffer, reloadControl} from "../rules/reload.mjs";
import {bossTurnFacts} from "../effects/boss-points.mjs";
import {RELOAD_PAYMENT} from "../effects/reload-payment.mjs";
import {requestWeaponReload,requestWeaponReloadReview} from "../effects/reload-query.mjs";

const words = key => game.i18n.localize(`AZEROTH.Reload.${key}`);
export function pendingReload(weapon) {
  const receipt=weapon?.getFlag?.("azeroth-rpg",RELOAD_PAYMENT);
  return receipt?.version === 1 && ["paying","firing"].includes(receipt.stage) ? receipt : null;
}

/** Read-only text shared by character and NPC carried rows. */
export function reloadStatus(weapon) {
  // A weapon, or a creature's block row through its carrier (`reload-state.mjs`).
  if (weapon?.type !== "weapon" && weapon?.type !== "attackRow") return null;
  if (pendingReload(weapon)) return words("Pending");
  const current=weaponReloadState(weapon.parent,weapon.id);
  if (!current || current.cost === null) return null;
  if (current.remaining === null) return words("Pending");
  return current.remaining > 0
    ? game.i18n.format("AZEROTH.Reload.Progress",{remaining:current.remaining}) : null;
}

/**
 * **WHAT AN ATTACK ROW DRAWS FOR ITS RELOAD** (08 §5's Reload (X)): the status in
 * words, a Reload button where Half-Actions are owed and the viewer owns the weapon
 * or row, and a GM's Review where a payment or a shot was interrupted. Null where
 * nothing is owed. `carrier` is a weapon or a creature row's carrier.
 */
export function attackReloadView(carrier) {
  if (!carrier) return null;
  const pending = Boolean(pendingReload(carrier));
  const current = weaponReloadState(carrier.parent,carrier.id);
  const control = reloadControl(current,{pending});
  if (!control) return null;
  return {
    status:reloadStatus(carrier),
    canReload:control.canReload && carrier.isOwner === true,
    canReview:control.pending && game.user?.isGM === true,
    boss:control.canReload && carrier.isOwner === true ? bossReloadView(carrier,current) : null
  };
}

/**
 * **RELOAD WITH A BOSS ACTION** (14 §1; the lead: *"a boss may have a boss action to
 * reload"*): what the row's second button draws. Null for a creature that holds no Boss
 * Actions, so nothing is drawn; otherwise the button, greyed with the refusal in words
 * beside it where none is left or one was taken after this turn (`bossReloadOffer`).
 */
function bossReloadView(carrier,current) {
  const actor = carrier.parent;
  const offer = bossReloadOffer({current,points:actor?.system?.bossPoints ?? {},...bossTurnFacts(actor)});
  if (offer.reason === "none" || offer.reason === "loaded" || offer.reason === "pending") return null;
  return {open:offer.open,why:offer.open ? null : bossReloadWords(offer.reason,actor)};
}

/** The refusal in words for a Boss Action reload. */
function bossReloadWords(reason,actor) {
  const key = {short:"AZEROTH.Reload.BossShort",none:"AZEROTH.Reload.BossNone",
    turnTaken:"AZEROTH.Reload.BossTurnTaken",loaded:"AZEROTH.Reload.BossLoadedAlready",
    pending:"AZEROTH.Reload.Pending",running:"AZEROTH.Use.Refused.Running",permission:"AZEROTH.Reload.BossNoGM",
    unpaid:"AZEROTH.Reload.BossUnpaid"}[reason] ?? "AZEROTH.Reload.Refused";
  return game.i18n.format(key,{boss:actor?.name ?? ""});
}

/**
 * The second button's door: judged whole here first - a forced shape, nothing owed,
 * a Review waiting, no Boss Action left or one taken after this turn - and refused in
 * words with nothing spent; then the active GM's reload door judges again, spends ONE
 * Boss Action through the points' one writer and loads the weapon in full.
 */
export async function reloadWithBossActionFromSheet(weapon) {
  if (!weapon?.isOwner) return null;
  const actor = weapon.parent;
  if (actor?.refuseForcedShape?.("ability")) return null;
  const current = weaponReloadState(actor,weapon.id);
  const offer = bossReloadOffer({current,pending:Boolean(pendingReload(weapon)),
    points:actor?.system?.bossPoints ?? {},...bossTurnFacts(actor)});
  if (!offer.open) {
    ui.notifications.warn(bossReloadWords(offer.reason,actor));
    return {ok:false,reason:offer.reason};
  }
  const result = await requestWeaponReload(weapon,structuredClone(current.state),{by:"boss"});
  ui.notifications[result.ok ? "info" : "warn"](result.ok
    ? game.i18n.format("AZEROTH.Reload.BossLoaded",{boss:actor?.name ?? "",name:weapon.name})
    : bossReloadWords(result.reason,actor));
  return result;
}

/** NPCs use the same ownership, payment and recovery controls as characters. */
export function npcReloadMenu(sheet) {
  const itemOf=target=>sheet.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId)??null;
  return new foundry.applications.ux.ContextMenu.implementation(sheet.element,
    ".azeroth-carried-item[data-item-id], .azeroth-attack-held[data-item-id]",
    reloadMenuEntries(itemOf),{jQuery:false,fixed:true});
}

export async function reloadFromSheet(weapon) {
  if (!weapon?.isOwner) return null;
  const current=weaponReloadState(weapon.parent,weapon.id);
  // A shot or payment nobody finished is closed by this reload (0.21.3), so the press goes to the door either way.
  if (!current || !(current.remaining > 0 || pendingReload(weapon) && current.remaining !== null)) return null;
  const result=await requestWeaponReload(weapon,structuredClone(current.state));
  ui.notifications[result.ok ? "info" : "warn"](result.ok
    ? game.i18n.format("AZEROTH.Reload.Progress",{remaining:result.remaining})
    : result.reason === "running" ? game.i18n.localize("AZEROTH.Use.Refused.Running")
      : words(result.reason === "pending" ? "Pending" : "Refused"));
  return result;
}

export async function reviewReloadFromSheet(weapon) {
  if (!game.user?.isGM) return null;
  const receipt=pendingReload(weapon);
  if (!receipt) return null;
  const expected=structuredClone(receipt);
  const isShot=receipt.stage === "firing";
  const content=await foundry.applications.handlebars.renderTemplate(
    "systems/azeroth-rpg/templates/dialog/reload-review.hbs",{name:weapon.name,isShot,isBoss:!isShot && receipt.by === "boss"});
  const decision=await foundry.applications.api.DialogV2.wait({
    window:{title:words("Review")},classes:["azeroth","azeroth-ice-block-review"],
    position:{width:540},content,rejectClose:false,
    buttons:[{action:"review",label:words("Confirm"),callback:(_event,button)=>{
      const form=button.form;
      if (form.elements.acknowledged?.checked !== true || !["yes","no"].includes(form.elements.occurred?.value)) return false;
      return {acknowledged:true,[isShot ? "fired" : "paid"]:form.elements.occurred.value === "yes"};
    }},{action:"cancel",label:words("Cancel"),default:true,callback:()=>false}],
    render:(_event,dialog)=>{
      const form=dialog.element.querySelector("form");
      const update=()=>{form.querySelector('[data-action="review"]').disabled=
        form.elements.acknowledged?.checked !== true || !["yes","no"].includes(form.elements.occurred?.value);};
      form.addEventListener("change",update);update();
    }
  });
  if (decision?.acknowledged!==true || typeof decision[isShot?'fired':'paid']!=='boolean') return null;
  const result=await requestWeaponReloadReview(weapon,expected,decision);
  ui.notifications[result.ok ? "info" : "warn"](words(result.ok ? "Reviewed" : "Pending"));
  return result;
}

/** Same entries on carried rows and equipped weapon sockets. */
export function reloadMenuEntries(itemOf) {
  return [{label:"AZEROTH.Reload.Action",icon:"fa-solid fa-rotate-right",
    visible:target=>{
      const weapon=itemOf(target);
      const state=weapon?.isOwner ? weaponReloadState(weapon.parent,weapon.id) : null;
      return !!state && ((state.remaining ?? 0) > 0 || !!pendingReload(weapon) && state.remaining !== null && state.cost > 0);
    },onClick:(_event,target)=>reloadFromSheet(itemOf(target))},
  {label:"AZEROTH.Reload.Review",icon:"fa-solid fa-triangle-exclamation",
    visible:target=>!!game.user?.isGM && !!pendingReload(itemOf(target)),
    onClick:(_event,target)=>reviewReloadFromSheet(itemOf(target))}];
}
