/**
 * **THE SOULWARDEN'S TALENTS, THE DOORS THAT WRITE** (04-TALENTS: Shield of Valor, Wings of Eyir and Bearer of the
 * Fallen; the three-classes plan, agent SW-B). The law is `rules/soulwarden-talents.mjs`; a talent that changes one of
 * 02's features is read in that feature's own door (`effects/soulwarden-features.mjs`, `effects/blow-doors.mjs`), which
 * calls the doors here at the one place the rule happens:
 *
 * - **A talent's own Use** (`useFeature`'s judge and land through `judgeSoulwardenUse`): Shieldmate Oath's naming, Call
 *   to Combat's mark on the Worthy Foe, Eyir's Shield's Ward and Wings Unfurled's descent.
 * - **Take the Blow, as it lands** (`swTakeTheBlowLanded`, from D-777's move door): Shield on Wings' flight, Guard and
 *   Answer's Block, Stormshield off that Block and Valor's Rebuke's promise.
 * - **The flight** (`swBeforeFlight`, `swAfterFlight`, `pickHeight`, `pickCarried`): Rise on Wings' stand, Bear
 *   Aloft's carried allies, Wingbeat's push and Hang on the Wind's height, and its descent at the carrier's end.
 * - **A weapon hit** (`swStormfallHit`, `swTalentsOnHit`): Charged Descent, Stormspear, Reclaimer, Searing Verdict.
 * - **The board** (`snatchWatch`): Snatch from the Fray's offer when an enemy ends a move beside an ally.
 * - **A blow on the Shieldmate** (`shieldmateStruck`, from `AzerothActor#_struckBy`): Oathbound's Valor.
 * - **The dialog** (`callToCombatLine`, from `roll-dialog.mjs#prepareRoll`): Call to Combat's Bane.
 *
 * Every door judges whole before it pays (D-768's order), and a write on a creature this client does not own goes to
 * the active GM through `SW_TALENTS_QUERY`, judged again there and built there from the holder, never the payload.
 */

import { AZEROTH } from "../config.mjs";
import { VALOR } from "../rules/valor.mjs";
import { SW_FEATURES, valorWithheld } from "../rules/soulwarden-features.mjs";
import {
  BEAR_ALOFT, CALL_TO_COMBAT, CHARGED_DESCENT, EYIRS_SHIELD, FERRY_THE_FALLEN, GUARD_AND_ANSWER, HANG_ON_THE_WIND, OATHBOUND, RECLAIMER,
  ROOTED_STAND, SEARING_VERDICT, SECOND_CLAIM, SENT_BACK, SHIELDMATE_OATH, SNATCH_FROM_THE_FRAY, STORMSHIELD, STORMSPEAR,
  SW_CLASS, VALORS_REBUKE, VALOR_REWARDED, WEIGH_THE_WORTHY, WINGBEAT, WINGS_UNFURLED,
  besideSpaces, callToCombatBanes, callToCombatHolds, carriesShield, chargedSplash, eyirsShieldAmount, eyirsShieldChanges, guardBlockReduction,
  hangHeights, oathboundDue, reclaimerDamage, searingNoHeal, sentBackHeal, shieldOnWingsCost, snatchCost, snatchRefusal, stormspearDamage,
  stormspearDue, swRankOfItems, unfurledOpen, valorRewarded, weighTheWorthy, wingsWithTalents,
  MOVED_BLOW_FLAG, blowMovedTo, movedConditions,
  laidByHitResist, takeTheBlowGiveBack, takeTheBlowRowRefusal
} from "../rules/soulwarden-talents.mjs";
import { conditionEffectOf } from "../rules/condition-carriers.mjs";
import { LAID_BY_FLAG, laidByWith, laidByWithout } from "../rules/talent-gates.mjs";
import { ESCAPE_FLAG, cleanEscape } from "../rules/escapes.mjs";
import { carried, GROUND_ELEVATION } from "../rules/flight.mjs";
import { meldsGear } from "../rules/shapes.mjs";
import { resolveDamage } from "../rules/mitigation.mjs";
import { dealtHalvedBy } from "../rules/legacy-uses.mjs";
import { resistKey } from "../rules/records.mjs";
import { gmAbsentFor } from "../rules/gm-writes.mjs";
import { cardTargetsLine } from "../helpers/card-targets.mjs";
import { feetApart, feetToPoint } from "../canvas/footprints.mjs";
import * as SWF from "./soulwarden-features.mjs";

const SCOPE = "azeroth-rpg";
const FEATURE_CARD = "systems/azeroth-rpg/templates/chat/feature-card.hbs";
const int = v => Math.trunc(Number(v)) || 0;
const t = (key, params = {}) => game.i18n.format(key, params);
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

/** The active GM writes what the asker may not, through this; every act is judged again there. */
export const SW_TALENTS_QUERY = "azeroth-rpg.soulwardenTalents";
/** The deletion option an aloft carrier's own landing carries, so its end does not descend a second time. */
export const ALOFT_LANDED = "azerothSwLanded";
/** How long the asker waits on the GM. */
const ASK_MS = 20000;

/** The Stormspear leaps in flight on this client, so a leap's own hit offers no second leap. */
const LEAPING = new Set();

/* ------------------------------------------------------------------ */
/*  Reading                                                             */
/* ------------------------------------------------------------------ */

/** A Soulwarden talent's rank on an actor, by identifier (the class's own items only). */
export function rankOf(actor, identifier) {
  return swRankOfItems(actor?.items ?? [], identifier);
}

/** A refusal said in words, and null. */
function refuse(key, params = {}) {
  ui.notifications?.warn(t(key, params));
  return null;
}

/** The token document an actor stands as on the board, or null. */
function docOf(actor) {
  return SWF.boardToken(actor)?.document ?? null;
}

/** The Soulwarden's Spell DC (02 §7: Wisdom), the derived one where it is drawn. */
export function spellDCOf(actor) {
  const s = actor?.system ?? {};
  return int(s.spellDC) || (10 + int(s.abilities?.wis?.mod) + int(s.proficiency));
}

/** Whether a shield is carried now, never one melded into a shape. */
function shieldCarried(actor) {
  const melded = Boolean(actor?.shape && meldsGear(actor.shape.kind));
  return carriesShield(actor?.items ?? [], { melded });
}

/** The grid's square size for a token's scene, 0 on a gridless one. */
function squareOf(doc) {
  const scene = doc?.parent ?? null;
  return scene?.grid?.type === CONST.GRID_TYPES?.GRIDLESS ? 0 : (scene?.grid?.size ?? 100);
}

/** The creature a Worthy Foe mark names, or null. */
function foeActorOf(mark) {
  if (!mark) return null;
  const scene = mark.sceneId ? game.scenes?.get(mark.sceneId) : null;
  return scene?.tokens?.get(mark.tokenId ?? "")?.actor ?? (mark.actorId ? game.actors?.get(mark.actorId) : null) ?? null;
}

/** The users who answer for an actor: its owners and every GM. */
function audienceOf(actor) {
  return (game.users ?? []).filter(u => u.isGM || actor?.testUserPermission?.(u, "OWNER")).map(u => u.id);
}

/**
 * **A SPACE BESIDE**: the top-left in pixels where a mover lands beside an anchor's footprint, nearest the mover first,
 * clear of every other token on the scene (`rules/soulwarden-talents.mjs#besideSpaces`), or null where none is free.
 *
 * @param {TokenDocument} mover
 * @param {{x: number, y: number, w: number, h: number}} anchor  in pixels (top-left) and squares (size)
 * @param {{exclude?: string[], also?: Array<object>}} [o]  token ids never in the way; spaces already promised
 */
function spaceBeside(mover, anchor, { exclude = [], also = [] } = {}) {
  const size = squareOf(mover);
  if (!(size > 0) || !mover?.parent) return null;
  const sq = r => ({ x: Math.round(r.x / size), y: Math.round(r.y / size), w: r.w ?? 1, h: r.h ?? 1 });
  const skip = new Set([mover.id, ...exclude]);
  const occupied = [...mover.parent.tokens].filter(d => !skip.has(d.id)).map(d => sq({ x: d.x, y: d.y, w: d.width, h: d.height }));
  for (const a of also) occupied.push(sq(a));
  const [best] = besideSpaces({ anchor: sq(anchor), mover: { w: mover.width, h: mover.height }, from: sq({ x: mover.x, y: mover.y }), occupied });
  return best ? { x: best.x * size, y: best.y * size } : null;
}

/** The route a token flies to a top-left in pixels, at ground level. */
function routeTo(doc, topLeft, { hangHeight = 0, hangCap = 0 } = {}) {
  const size = squareOf(doc) || 100;
  const centre = { x: topLeft.x + (doc.width ?? 1) * size / 2, y: topLeft.y + (doc.height ?? 1) * size / 2 };
  return SWF.flightRoute(doc, centre, { hangHeight, hangCap });
}

/** Wait until a token's document holds the place it was sent to (a v14 move resolves before it arrives). */
async function settled(doc, x, y, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (Math.round(doc.x) === Math.round(x) && Math.round(doc.y) === Math.round(y)) return true;
    await new Promise(r => setTimeout(r, 60));
  }
  return false;
}

/** Ask the active GM to write an act, or say why it cannot. */
async function askGM(payload) {
  const gm = game.users?.activeGM ?? null;
  if (!gm) return { ok: false, reason: "AZEROTH.SwTalent.Refuse.NoGM" };
  try {
    return await gm.query(SW_TALENTS_QUERY, payload, { timeout: ASK_MS });
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

/** The span *until the end of the turn*: the turn standing now in the fight, else a round of the world's clock. */
async function thisTurnSpan(actor) {
  const { clockRounds } = await import("./durations.mjs");
  // The Soulwarden's own fight only: a fight it is not in would key the span on a stranger's turn.
  const fight = SWF.fightOf(actor);
  const current = fight?.started ? fight.combatant ?? null : null;
  if (!fight || !current) return clockRounds(1);
  return {
    duration: { value: 0, units: "turns", expiry: "turnEnd" },
    start: { combat: fight.id, combatant: current.id, round: fight.round, turn: fight.turn, time: game.time.worldTime }
  };
}

/* ------------------------------------------------------------------ */
/*  A talent's own Use                                                  */
/* ------------------------------------------------------------------ */

/**
 * **WHAT A TALENT'S USE NEEDS, ASKED BEFORE ANYTHING IS PAID** (D-768's order): Shieldmate Oath's one ally while the
 * rest's naming is open, Call to Combat's Worthy Foe, Eyir's Shield's school, Wings Unfurled's open window aloft.
 *
 * @returns {Promise<object|null>}  the plan `landSwTalentUse` lands, or null refused in words
 */
export async function judgeSwTalentUse({ actor, item, sw = {}, list = [], rank = 1 } = {}) {
  const name = item?.name ?? "";
  const r = Math.max(1, int(rank) || rankOf(actor, sw.talent));
  switch (sw.talent) {
    case SHIELDMATE_OATH.identifier: {
      const { targetActorOf } = await import("../dice/annotate.mjs");
      const named = (list ?? []).map(x => ({ x, a: targetActorOf(x) })).filter(n => n.a);
      if (named.length !== 1) return refuse("AZEROTH.SwTalent.Refuse.OneAlly", { name: actor.name, talent: name });
      if (named[0].a.uuid === actor.uuid) return refuse("AZEROTH.SwTalent.Refuse.NotYou", { name: actor.name, talent: name });
      // *When you finish a Short or Long Rest, name one ally*: the rest opens the naming, and a Soulwarden who never
      // named one may name one now (MY READING: the talent taken between rests is not wasted until the next).
      const open = actor.getFlag?.(SCOPE, SHIELDMATE_OATH.openFlag) === true || !actor.getFlag?.(SCOPE, SHIELDMATE_OATH.flag);
      if (!open) return refuse("AZEROTH.SwTalent.Refuse.OathClosed", { name: actor.name, talent: name });
      return { key: "talent", talent: sw.talent, ally: { uuid: named[0].a.uuid, name: named[0].x?.name ?? named[0].a.name } };
    }
    case CALL_TO_COMBAT.identifier: {
      const foe = foeActorOf(SWF.worthyFoeFor(actor));
      if (!foe) return refuse("AZEROTH.SwTalent.Refuse.NoFoe", { name: actor.name, talent: name });
      if (gmAbsentFor({ owned: [foe.isOwner], isGM: game.user?.isGM, gmActive: Boolean(game.users?.activeGM) })) {
        return refuse("AZEROTH.SwTalent.Refuse.NoGM", { name: foe.name });
      }
      return { key: "talent", talent: sw.talent, foeUuid: foe.uuid, foeName: foe.name, rank: r };
    }
    case EYIRS_SHIELD.identifier: {
      const options = [...Object.keys(AZEROTH.schools), "physical"].map(k => ({
        name: game.i18n.localize(AZEROTH.damageTypes?.[k] ?? AZEROTH.schools[k] ?? k), description: "", key: k, available: true
      }));
      const picked = await game.system.azeroth.workflows.chooseOption(item, options, t("AZEROTH.SwTalent.Shield.Note", { n: eyirsShieldAmount(actor.system?.abilities?.wis?.mod ?? 0, r) }), { prompt: t("AZEROTH.SwTalent.Shield.Choose") });
      if (!picked) return null;
      const { creaturesWithin } = await import("../canvas/engaged.mjs");
      const near = creaturesWithin(actor, EYIRS_SHIELD.feet, { who: "ally" }).map(row => row.actor).filter(Boolean);
      const uuids = [...new Set([actor.uuid, ...near.map(a => a.uuid)])];
      const owned = near.map(a => a.isOwner);
      if (gmAbsentFor({ owned, isGM: game.user?.isGM, gmActive: Boolean(game.users?.activeGM) })) return refuse("AZEROTH.SwTalent.Refuse.NoGM", { name: actor.name });
      return { key: "talent", talent: sw.talent, school: picked.key, uuids, rank: r };
    }
    case WINGS_UNFURLED.identifier: {
      const doc = docOf(actor);
      const aloft = aloftOf(actor);
      if (!doc || !(Number(doc.elevation) > GROUND_ELEVATION) || !aloft) return refuse("AZEROTH.SwTalent.Refuse.NotAloft", { name: actor.name, talent: name });
      if (!aloft.flags?.[SCOPE]?.[HANG_ON_THE_WIND.flag]?.unfurled || !unfurledOpen(unfurledFacts(actor, aloft))) {
        return refuse("AZEROTH.SwTalent.Refuse.Closed", { name: actor.name, talent: name });
      }
      return { key: "talent", talent: sw.talent };
    }
    default:
      return refuse("AZEROTH.SwTalent.Refuse.Unknown", { name });
  }
}

/** **A TALENT'S USE, LANDED ONCE IT IS PAID**: the lines its card prints. */
export async function landSwTalentUse({ actor, item, plan } = {}) {
  switch (plan?.talent) {
    case SHIELDMATE_OATH.identifier: {
      await actor.update({
        [`flags.${SCOPE}.${SHIELDMATE_OATH.flag}`]: { uuid: plan.ally.uuid, name: plan.ally.name },
        [`flags.${SCOPE}.${SHIELDMATE_OATH.openFlag}`]: false
      });
      return [t("AZEROTH.SwTalent.Oath.Named", { name: actor.name, ally: plan.ally.name })];
    }
    case CALL_TO_COMBAT.identifier: {
      const foe = await fromUuid(plan.foeUuid);
      if (foe?.documentName !== "Actor") return [t("AZEROTH.Card.TargetGone")];
      const done = foe.isOwner ? await layCallToCombat(actor, foe) : await askGM({ act: "callToCombat", holderUuid: actor.uuid, foeUuid: foe.uuid });
      if (done?.ok === false) return [t(done.reason ?? "AZEROTH.SwTalent.Refuse.NoGM", { name: foe.name })];
      return [t("AZEROTH.SwTalent.Call.Laid", { name: actor.name, foe: foe.name, n: callToCombatBanes(plan.rank) })];
    }
    case EYIRS_SHIELD.identifier: {
      const names = [];
      for (const uuid of plan.uuids ?? []) {
        const target = await fromUuid(uuid);
        if (target?.documentName !== "Actor") continue;
        const done = target.isOwner ? await layEyirsShield(actor, target, plan.school) : await askGM({ act: "eyirsShield", holderUuid: actor.uuid, targetUuid: uuid, school: plan.school });
        if (done?.ok !== false) names.push(target.name);
      }
      const amount = eyirsShieldAmount(actor.system?.abilities?.wis?.mod ?? 0, rankOf(actor, EYIRS_SHIELD.identifier));
      return [t(plan.school === "physical" ? "AZEROTH.SwTalent.Shield.LaidArmor" : "AZEROTH.SwTalent.Shield.Laid", {
        n: amount, school: game.i18n.localize(AZEROTH.damageTypes?.[plan.school] ?? plan.school), names: names.join(", ")
      })];
    }
    case WINGS_UNFURLED.identifier: {
      const landed = await descendHere(actor, { carrier: aloftOf(actor) });
      return [t(landed ? "AZEROTH.SwTalent.Wings.Descended" : "AZEROTH.SwTalent.Wings.NotDescended", { name: actor.name })];
    }
    default:
      return [];
  }
}

/** Call to Combat's mark on the foe (any earlier one this Soulwarden laid replaced), here. */
async function layCallToCombat(holder, foe) {
  const rank = rankOf(holder, CALL_TO_COMBAT.identifier);
  if (!(rank > 0)) return { ok: false, reason: "AZEROTH.SwTalent.Refuse.NotHeld" };
  const { untilEndOfNextTurn, clockRounds } = await import("./durations.mjs");
  const old = [...(foe.effects ?? [])].filter(e => e.flags?.[SCOPE]?.[CALL_TO_COMBAT.flag]?.by === holder.uuid).map(e => e.id);
  if (old.length) await foe.deleteEmbeddedDocuments("ActiveEffect", old);
  const banes = callToCombatBanes(rank);
  await foe.createEmbeddedDocuments("ActiveEffect", [{
    name: CALL_TO_COMBAT.name, img: "icons/svg/sword.svg", origin: holder.uuid,
    description: `<p>${esc(t("AZEROTH.SwTalent.Call.Effect", { holder: holder.name, n: banes }))}</p>`,
    showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS, system: { changes: [] },
    // *Until the end of your next turn*: the Soulwarden's turn, so the span is keyed on its combatant.
    ...(untilEndOfNextTurn(holder) ?? clockRounds(1)),
    // `source` names the talent, which is the state the animation reconciler reads (`animation-records.mjs#stateEntriesOf`).
    flags: { [SCOPE]: { [CALL_TO_COMBAT.flag]: { by: holder.uuid, banes, name: holder.name, source: CALL_TO_COMBAT.name } } }
  }]);
  return { ok: true };
}

/** Eyir's Shield on one creature (an earlier one from this Soulwarden replaced), the amount worked out here. */
async function layEyirsShield(holder, target, school) {
  const rank = rankOf(holder, EYIRS_SHIELD.identifier);
  const amount = eyirsShieldAmount(holder.system?.abilities?.wis?.mod ?? 0, rank);
  const changes = eyirsShieldChanges(school, amount, { locations: Object.keys(target.system?.ap ?? {}) });
  if (!(rank > 0) || !changes.length) return { ok: false, reason: "AZEROTH.SwTalent.Refuse.NotHeld" };
  const old = [...(target.effects ?? [])].filter(e => e.flags?.[SCOPE]?.[EYIRS_SHIELD.flag]?.by === holder.uuid).map(e => e.id);
  if (old.length) await target.deleteEmbeddedDocuments("ActiveEffect", old);
  await target.createEmbeddedDocuments("ActiveEffect", [{
    name: EYIRS_SHIELD.name, img: "icons/svg/shield.svg", origin: holder.uuid,
    description: `<p>${esc(t("AZEROTH.SwTalent.Shield.Effect", { holder: holder.name, n: amount, school: game.i18n.localize(AZEROTH.damageTypes?.[school] ?? school) }))}</p>`,
    showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS, system: { changes },
    ...(await thisTurnSpan(holder)),
    flags: { [SCOPE]: { [EYIRS_SHIELD.flag]: { by: holder.uuid, school, amount } } }
  }]);
  return { ok: true };
}

/**
 * **CALL TO COMBAT'S BANE, ON THE FOE'S OWN DIALOG** (*your **Worthy Foe** takes a Bane per rank on attacks against
 * anyone but you*): an automatic line, named, for every mark the roller carries whose Soulwarden is not the attack's
 * target. Read synchronously by `roll-dialog.mjs#prepareRoll` for an attack that is no Parry.
 *
 * @param {Actor} actor  the roller
 * @param {string[]} targetUuids  the attack's targets' actor uuids
 */
export function callToCombatLine(actor, targetUuids = []) {
  let banes = 0;
  const names = [];
  for (const e of actor?.effects ?? []) {
    if (e.disabled || e.active === false) continue;
    const mark = e.flags?.[SCOPE]?.[CALL_TO_COMBAT.flag] ?? null;
    const n = callToCombatHolds({ mark, targets: targetUuids });
    if (n > 0) {
      banes += n;
      names.push(mark.name ?? "");
    }
  }
  return banes > 0 ? { id: "sw-call-to-combat", label: "AZEROTH.SwTalent.Call.Line", name: names.filter(Boolean).join(", "), boons: 0, banes, modifier: 0, checked: true } : null;
}

/* ------------------------------------------------------------------ */
/*  Oathbound                                                           */
/* ------------------------------------------------------------------ */

/**
 * **AN ATTACK HITS A SHIELDMATE** (*Once a round, when an attack hits your Shieldmate from **Shieldmate Oath** while it
 * is within 10 feet of you, gain 1 Valor*): every Soulwarden on the scene who named this creature and holds Oathbound,
 * judged here, and the Valor given where the round's mark is claimed - on this client where it owns the Soulwarden,
 * else on the active GM's. A fight only (MY READING: *once a round* names a round, as Valor's other gains do).
 */
export async function shieldmateStruck(target, { attack = false } = {}) {
  if (!target || attack !== true) return 0;
  const { rows } = await SWF.soulwardensNear(target);
  let gained = 0;
  for (const r of rows) {
    if (r.self) continue;
    const mate = r.holder.getFlag?.(SCOPE, SHIELDMATE_OATH.flag) ?? null;
    if (mate?.uuid !== target.uuid) continue;
    const rank = rankOf(r.holder, OATHBOUND.identifier);
    const { free, inFight } = SWF.roundMarkFor(r.holder, OATHBOUND.mark);
    if (!inFight || !oathboundDue({ rank, shieldmate: true, distance: r.distance, attack: true, markFree: free })) continue;
    if (r.holder.isOwner && (SWF.isActiveGM() || !game.user?.isGM)) gained += await oathboundHere(r.holder, { distance: r.distance });
    else {
      const done = await askGM({ act: "oathbound", holderUuid: r.holder.uuid, targetUuid: target.uuid });
      gained += int(done?.gained);
    }
  }
  return gained;
}

/** Oathbound's Valor, the round's mark claimed first, here. */
export async function oathboundHere(holder, { distance = 0 } = {}) {
  const { mine, free } = SWF.roundMarkFor(holder, OATHBOUND.mark);
  const due = oathboundDue({ rank: rankOf(holder, OATHBOUND.identifier), shieldmate: true, distance, attack: true, markFree: free });
  if (!mine || !(due > 0) || valorWithheld({ chosen: SWF.chosenStands(holder) })) return 0;
  if ((await mine.markRoundOnce(OATHBOUND.mark))?.added !== true) return 0;
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const moved = await adjustPool(holder, { kind: "momentum", name: VALOR }, due, { options: { valorGain: "talent" } });
  const n = Math.max(0, int(moved?.after) - int(moved?.before));
  if (n > 0) ui.notifications?.info(t("AZEROTH.SwTalent.Oathbound.Gained", { name: holder.name, n, talent: OATHBOUND.name }));
  return n;
}

/* ------------------------------------------------------------------ */
/*  Take the Blow                                                       */
/* ------------------------------------------------------------------ */

/** Rooted Stand's first Take the Blow a round with no Reaction: the round's mark, claimed. */
export async function claimRootedReaction(holder) {
  if (!shieldCarried(holder) || !(SWF.swRanks(holder, SW_FEATURES.takeTheBlow)[ROOTED_STAND.identifier] > 0)) return false;
  const { mine, free } = SWF.roundMarkFor(holder, ROOTED_STAND.mark);
  if (!mine || !free) return false;
  return (await mine.markRoundOnce(ROOTED_STAND.mark))?.added === true;
}

/** Second Claim's Stay the Fall with no Reaction, once a round (a fight only, MY READING): the round's mark, claimed. */
export async function claimSecondClaim(holder) {
  if (!(SWF.swRanks(holder, SW_FEATURES.stayTheFall)[SECOND_CLAIM.identifier] > 0)) return false;
  const { mine, free } = SWF.roundMarkFor(holder, SECOND_CLAIM.mark);
  if (!mine || !free) return false;
  return (await mine.markRoundOnce(SECOND_CLAIM.mark))?.added === true;
}

/**
 * **TAKE THE BLOW, AS IT LANDS ON THE SOULWARDEN** (D-777's move door, after the Reaction and the price, before the blow
 * is taken): Shield on Wings' flight to a space beside the ally (*before the attack hits you*), Guard and Answer's Block
 * on the blow (*without spending another Reaction*; 2 more at rank 2) with Stormshield off it where the attacker stands
 * within 5 feet, and Valor's Rebuke's promise against the attacker. Answers the amount the Soulwarden now takes.
 *
 * MY READING: Guard and Answer's Block asks no other talent that answers a Block; Stormshield names it by its Requires.
 */
export async function swTakeTheBlowLanded({ holder, target, by = null, row = {}, moved = 0, attack = false, messageId = null, feet = null } = {}) {
  let taken = Math.max(0, int(moved));
  const ranks = SWF.swRanks(holder, SW_FEATURES.takeTheBlow);
  // Shield on Wings: the flight beside the ally, paid with the move's own price (`takeTheBlowFor`'s cost).
  if (row.flyBeside === true && shieldOnWingsCost({ onWings: true, distance: feet }) > 0) {
    const flew = await flyBeside(holder, target);
    ui.notifications?.info(t(flew ? "AZEROTH.SwTalent.ShieldOnWings.Flown" : "AZEROTH.SwTalent.ShieldOnWings.NotFlown", { name: holder.name, ally: target?.name ?? "" }));
  }
  const lines = [];
  let retort = null;
  // Guard and Answer: the holder's own Block's reduction, while a shield is carried.
  const guard = int(ranks[GUARD_AND_ANSWER.identifier]);
  if (guard > 0 && shieldCarried(holder)) {
    const { blockOf, retortOf } = await import("../applications/actions.mjs");
    const off = guardBlockReduction({ rank: guard, shield: true, base: blockOf(holder).reduction });
    const before = taken;
    taken = Math.max(0, taken - off);
    lines.push(t("AZEROTH.SwTalent.Guard.Blocked", { name: holder.name, ally: target?.name ?? "", n: before - taken }));
    // Stormshield, off that Block: the retort the ordinary Block posts (`actions.mjs#retortOf`), at its own 5 feet.
    if (rankOf(holder, STORMSHIELD.identifier) > 0 && messageId) retort = retortOf(holder, messageId);
  }
  // Valor's Rebuke: the next attack against the attacker gains a Boon and adds the rank to its damage.
  const rebuke = int(ranks[VALORS_REBUKE.identifier]);
  if (rebuke > 0 && by) {
    const { layNextAttack } = await import("./next-attack.mjs");
    const speaker = messageId ? game.messages?.get(messageId)?.speaker ?? null : null;
    const targetKey = speaker?.token ?? by.token?.id ?? by.getActiveTokens?.(false, true)?.[0]?.id ?? by.id;
    const laid = await layNextAttack(holder, [{ source: VALORS_REBUKE.identifier, name: VALORS_REBUKE.name, boons: VALORS_REBUKE.boons, damage: VALORS_REBUKE.perRank * rebuke, lasts: "nextTurn", targetKey }], { quiet: true });
    if (laid.length) lines.push(t("AZEROTH.SwTalent.Rebuke.Laid", { name: holder.name, foe: by.name, n: VALORS_REBUKE.perRank * rebuke }));
  }
  if (lines.length || retort) await postTakeTheBlowCard(holder, { lines, retort });
  return taken;
}

/** The card for what Take the Blow's talents did: the lines, and Stormshield's Apply where it is owed. */
async function postTakeTheBlowCard(holder, { lines = [], retort = null } = {}) {
  const body = lines.map(l => `<p class="azeroth-drain">${esc(l)}</p>`);
  if (retort) {
    body.push(`<p class="azeroth-card-line azeroth-fired"><span>${esc(retort.name)}</span><em>${esc(t("AZEROTH.SwTalent.Stormshield.Line", { target: retort.target.name ?? "", n: retort.result.damage }))}</em></p>`);
    body.push(`<div class="azeroth-card-actions"><button type="button" data-action="applyDamage" data-target-index="0" data-damage="${int(retort.result.damage)}">${t("AZEROTH.Card.ApplyTo", { name: esc(retort.target.name ?? "") })} <strong>${int(retort.result.damage)}</strong></button></div>`);
  }
  const doc = docOf(holder);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: holder }),
    content: `<div class="azeroth azeroth-card azeroth-card-attack"><div class="azeroth-card-body">${body.join("")}</div></div>`,
    flags: { [SCOPE]: {
      // A talent's event no Use card records (`animation/records.mjs`): Stormshield's lightning at the attacker.
      kind: "featureEvent", featureKey: retort ? STORMSHIELD.identifier : GUARD_AND_ANSWER.identifier,
      source: doc ? { sceneId: doc.parent?.id ?? null, tokenId: doc.id } : null,
      targets: retort ? [retort.target] : [],
      // The blow back is no attack (the retaliation's ruling, S1), applied by the card's own Apply.
      ...(retort ? { damageByTarget: [retort.result], damageType: retort.type, location: "body", notAttack: true } : {})
    } }
  });
}

/** A Soulwarden flown to the nearest free space beside an ally (Shield on Wings, Snatch from the Fray's first leg). */
async function flyBeside(holder, ally) {
  const doc = docOf(holder);
  const allyDoc = ally ? await SWF.ownDoc(ally) : null;
  if (!doc || !allyDoc || allyDoc.parent?.id !== doc.parent?.id) return false;
  const size = squareOf(doc);
  if (!(size > 0)) return false;
  const spot = spaceBeside(doc, { x: allyDoc.x, y: allyDoc.y, w: allyDoc.width, h: allyDoc.height });
  if (!spot) return false;
  const route = routeTo(doc, spot);
  if (route.wall) return false;
  const ok = await SWF.flyToken(doc, route);
  if (ok) await settled(doc, route.x, route.y);
  return ok;
}

/* ------------------------------------------------------------------ */
/*  Take the Blow moves the attack's conditions (O-868)                 */
/* ------------------------------------------------------------------ */

/**
 * **THE CONDITIONS GO WHERE THE BLOW GOES** (the lead on O-868: *"conditions are applied via attack. if the attack
 * moves so does the condition be applied."*). Called by D-777's move door for **Take the Blow** alone, before the
 * blow lands on the Soulwarden: the card's row is marked moved, so every condition button pressed on it from now on
 * lands on the Soulwarden (`dice/chat.mjs#movedActorsFor`); every condition the hit already laid with no button
 * pressed comes off the creature first struck and lands on the Soulwarden through the Inflict door, with its
 * immunities and its own turn for a span; and a card says in words whom the blow and its conditions landed on.
 *
 * The card is the striker's and the creature struck may be anyone's, so the work runs on the active GM's client, or
 * here where this client owns all three (no GM online). MY READING: Guardian and Shield of the Righteous keep D-777's
 * behaviour; a Speed drop, a no-healing mark or a Bane the hit laid is not a condition and stays where it landed.
 *
 * **AND THE TESTS THE HIT OFFERS** (FIX-2, the R1 review's M1; `rules/soulwarden-talents.mjs#MOVED_RESIST_PURPOSES`): a
 * poison coating's and Intimidation's Resist on the moved row are the Soulwarden's to make from now on
 * (`dice/chat.mjs#resistersOf`), and what such a Test already laid on the creature first struck when it failed before
 * the blow moved (every effect it created carries `HIT_RESIST_FLAG`) comes off it, so the first target keeps none.
 * MY READING: the Test moves whole, so Intimidation's Bane goes with it as its condition does.
 *
 * Judged before anything is paid (`conditionMoveRefusal`, the R1 review's M2), and the moved row's flag is written
 * LAST, after the lifts and the lays: a move that fails answers `{ok: false}` and the move door gives back what it
 * paid (`giveBackTakeTheBlow`). A card that is gone, or a creature that is no row on it, has nothing to move:
 * `{ok: true}` with nothing landed.
 *
 * @param {{holder: Actor, target: Actor, messageId?: string|null}} o
 * @returns {Promise<{ok: boolean, landed?: Array, reason?: string}|null>}
 */
export async function swMoveConditions({ holder, target, messageId = null } = {}) {
  if (!holder || !target || !messageId) return null;
  const message = game.messages?.get(messageId) ?? null;
  if (!message) return null;
  const here = SWF.isActiveGM() || (!game.users?.activeGM && message.isOwner && target.isOwner && holder.isOwner);
  const done = here
    ? await moveConditionsHere(holder, target, messageId)
    : await askGM({ act: "moveConditions", holderUuid: holder.uuid, targetUuid: target.uuid, messageId });
  if (done?.ok === false && done.reason) ui.notifications?.warn(t(done.reason, { name: target.name, ...(done.params ?? {}) }));
  return done ?? { ok: false };
}

/** The creature a card's target row names: the token's own actor where it stands, else the world actor (`annotate.mjs#targetActorOf`). */
function rowActorOf(row) {
  const scene = (row?.sceneId && game.scenes?.get(row.sceneId)) || canvas?.scene || null;
  const token = row?.tokenId ? scene?.tokens?.get(row.tokenId) : null;
  return token?.actor ?? (row?.actorId ? game.actors?.get(row.actorId) : null) ?? null;
}

/** The card row that names a creature, or -1. */
function rowIndexOf(flags, target) {
  return (flags?.targets ?? []).findIndex(row => rowActorOf(row)?.uuid === target?.uuid);
}

/**
 * **A CARD ROW ANOTHER TAKE THE BLOW ALREADY MOVED IS NEVER OFFERED** (FIX-2, the R1 review's m2): D-777's
 * `redirectCandidates` asks this before the transfer chooser or the ask, so a blow already taken lands where it was
 * aimed with nothing offered, asked or paid. `conditionMoveRefusal` still judges the race at the move.
 *
 * @param {{target: Actor, messageId?: string|null}} o
 * @returns {boolean}
 */
export function takeTheBlowRowTaken({ target, messageId = null } = {}) {
  if (!target || !messageId) return false;
  const flags = game.messages?.get(messageId)?.flags?.[SCOPE] ?? null;
  if (!flags) return false;
  const index = rowIndexOf(flags, target);
  return index >= 0 && Boolean(blowMovedTo(flags, index)?.uuid);
}

/**
 * **TAKE THE BLOW'S ROW, JUDGED SYNCHRONOUSLY BEFORE THE REACTION OR THE VALOR IS PAID** (the R1 review's M2 and m2):
 * `rules/soulwarden-talents.mjs#takeTheBlowRowRefusal` over the card as it stands - a row already moved, or a move
 * that would need the GM's client with none online. Null where it may go ahead, or where there is no card or no row
 * (nothing to move). D-777's move door asks it with its own judgement, before the dialog and again after.
 *
 * @param {{holder: Actor, target: Actor, messageId?: string|null}} o
 * @returns {{reason: string, params: object}|null}
 */
export function conditionMoveRefusal({ holder, target, messageId = null } = {}) {
  if (!holder || !target || !messageId) return null;
  const message = game.messages?.get(messageId) ?? null;
  if (!message) return null;
  const flags = message.flags?.[SCOPE] ?? {};
  const index = rowIndexOf(flags, target);
  if (index < 0) return null;
  return takeTheBlowRowRefusal({
    moved: blowMovedTo(flags, index), owned: [message.isOwner, target.isOwner, holder.isOwner],
    isGM: SWF.isActiveGM(), gmActive: Boolean(game.users?.activeGM)
  });
}

/**
 * **A TAKE THE BLOW WHOSE CONDITIONS COULD NOT MOVE GIVES BACK WHAT IT PAID** (the R1 review's M2): the blow then lands
 * where it was aimed, so the price in Valor comes back through the pool door's `refund` source, Rooted Stand's round
 * mark is released where it paid for the Reaction, and the Reaction is restored - by this client where it is a GM's,
 * else by the active GM (`SW_TALENTS_QUERY`'s `giveBackReaction`), and said in words where nobody can.
 *
 * @param {Actor} holder
 * @param {{price?: number, rooted?: boolean, reactionSpent?: boolean}} o
 * @returns {Promise<{valor: number, mark: boolean, reaction: boolean}>}
 */
export async function giveBackTakeTheBlow(holder, { price = 0, rooted = false, reactionSpent = false } = {}) {
  const plan = takeTheBlowGiveBack({ price, rooted, reactionSpent, isGM: game.user?.isGM === true, gmActive: Boolean(game.users?.activeGM) });
  let valor = 0;
  if (plan.valor > 0) {
    const { adjustPool } = await import("../documents/pool-writes.mjs");
    const back = await adjustPool(holder, { kind: "momentum", name: VALOR }, plan.valor, { options: { valorGain: "refund" } });
    valor = Math.max(0, int(back?.after) - int(back?.before));
  }
  const fight = SWF.fightOf(holder);
  const mine = fight ? (fight.getCombatantsByActor?.(holder)?.[0] ?? null) : null;
  let mark = false;
  if (plan.mark && mine) mark = (await mine.releaseRoundMarks({ round: fight.round, once: [ROOTED_STAND.mark] }))?.released === true;
  // Out of a fight no Reaction was spent, so there is none to give back.
  let reaction = plan.reaction === null || !mine;
  if (!reaction && plan.reaction === "here") reaction = (await mine.restoreAction("reaction"))?.ok === true;
  else if (!reaction && plan.reaction === "gm") reaction = (await askGM({ act: "giveBackReaction", holderUuid: holder.uuid }))?.ok === true;
  ui.notifications?.warn(t(reaction ? "AZEROTH.SwTalent.Moved.Failed" : "AZEROTH.SwTalent.Moved.FailedKept", { name: holder.name, talent: SW_FEATURES.takeTheBlow }));
  return { valor, mark, reaction };
}

/** A condition's value on its own effect, or null for one with none. */
function conditionValueOf(effect) {
  const n = Math.trunc(Number(effect?.flags?.[SCOPE]?.value));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * The span a condition carried on the creature first struck, keyed on the Soulwarden: a turn-keyed span moves to the
 * Soulwarden's own combatant in the same fight (or a round of the clock where it has none there), any other span
 * stands as it was, and a condition with no span carries none.
 */
async function spanFor(effect, from, to) {
  // The STORED span, never the prepared one: core's prepared `duration` is reframed and can carry a value that is not
  // a whole number, and the live `start.combat` resolves to the Combat document (`combat.mjs#_spansToClock` reads
  // `_source` for the same reason). Written back as read, either one is refused at `updateSource`.
  const stored = effect?._source?.duration ?? null;
  const units = stored?.units ?? null;
  if (!effect || !units || units === "none" || !Number.isInteger(stored.value)) return null;
  const duration = { value: stored.value, units, expiry: stored.expiry ?? null };
  const start = { ...(effect._source.start ?? {}) };
  const fight = start.combat ? game.combats?.get(start.combat) ?? null : null;
  const fromCombatant = fight?.getCombatantsByActor?.(from)?.[0] ?? null;
  if (start.combatant && fromCombatant && start.combatant === fromCombatant.id) {
    const toCombatant = fight.getCombatantsByActor?.(to)?.[0] ?? null;
    if (!toCombatant) return (await import("./durations.mjs")).untilEndOfNextTurnOrRound(to);
    start.combatant = toCombatant.id;
  }
  return { duration, start };
}

/** The rows being moved on this client now (`${messageId}:${index}`), claimed with no await between the check and the claim. */
const MOVING = new Set();

/**
 * The condition move, here: off the creature first struck (what the hit laid, and what a hit's Test already laid),
 * then onto the Soulwarden, then the card's row marked moved, LAST (the R1 review's M2), then the card that says so.
 * One move a row (the R1 review's m2): a row already moved, or being moved on this client, is refused in words.
 */
async function moveConditionsHere(holder, target, messageId) {
  const message = game.messages?.get(messageId) ?? null;
  const flags = message?.flags?.[SCOPE] ?? null;
  if (!flags) return { ok: true, landed: [] };
  const index = rowIndexOf(flags, target);
  if (index < 0) return { ok: true, landed: [] };
  const key = `${messageId}:${index}`;
  const moved = blowMovedTo(flags, index);
  if (moved || MOVING.has(key)) return { ok: false, reason: "AZEROTH.SwTalent.Refuse.AlreadyMoved", params: { holder: moved?.name ?? holder.name } };
  MOVING.add(key);
  try {
    const record = Array.isArray(flags.landedOnHit) ? flags.landedOnHit : [];
    const current = {};
    const spans = {};
    const escapes = {};
    for (const row of record) {
      if (row?.index !== index || (row.kind ?? "condition") !== "condition" || typeof row.id !== "string" || row.id in current) continue;
      const effect = conditionEffectOf(target.effects ?? [], row.id);
      current[row.id] = conditionValueOf(effect);
      spans[row.id] = await spanFor(effect, target, holder);
      escapes[row.id] = cleanEscape(effect?.flags?.[SCOPE]?.[ESCAPE_FLAG] ?? null);
    }
    const { off, lays } = movedConditions(record, index, current);
    // Off the creature first struck: `rules/miss.mjs#missUndoes`' reading, written as `effects/miss.mjs#withdrawHit`
    // writes it, conditions alone.
    for (const u of off.conditions) {
      const effect = conditionEffectOf(target.effects ?? [], u.id);
      if (!effect) continue;
      if (u.remove) await target.toggleStatusEffect(u.id, { active: false });
      else await effect.setFlag(SCOPE, "value", u.value);
    }
    for (const s of off.strips) {
      const effect = conditionEffectOf(target.effects ?? [], s.id);
      if (!effect) continue;
      const held = effect.flags?.[SCOPE]?.[LAID_BY_FLAG] ?? [];
      const next = laidByWithout(held, s.uuid);
      if (next.length !== laidByWith(held, null).length) await effect.setFlag(SCOPE, LAID_BY_FLAG, next);
    }
    // Onto the Soulwarden, through the Inflict door: its immunities, its size against a Prone, its own span.
    const striker = ChatMessage.getSpeakerActor(message.speaker) ?? null;
    const { inflictCondition } = await import("./inflict.mjs");
    const landed = [];
    for (const lay of lays) {
      const landing = await inflictCondition({
        victim: holder, id: lay.id, value: lay.value, by: striker, name: holder.name, until: spans[lay.id] ?? null,
        marks: escapes[lay.id] ? { [ESCAPE_FLAG]: escapes[lay.id] } : {}
      });
      landed.push({ id: lay.id, value: lay.value, landed: landing?.landed === true });
    }
    // **WHAT A HIT'S TEST ALREADY LAID COMES OFF** (FIX-2, the R1 review's M1: *the first target keeps none*): a poison
    // coating's or Intimidation's Test failed before the blow moved, and every effect that failure created carries the
    // card and the row (`dice/chat.mjs#stampHitResist`). The Test is the Soulwarden's to make now. A poison's carrier
    // goes through the affliction door (D12: `effects/afflictions.mjs` is its one writer), anything else is deleted.
    const undone = [];
    const resistIds = laidByHitResist([...(target.effects ?? [])], { messageId, index });
    for (const id of resistIds) {
      const effect = target.effects?.get?.(id) ?? null;
      if (!effect) continue;
      undone.push(effect.name);
      if (effect.flags?.[SCOPE]?.affliction) await (await import("./afflictions.mjs")).endAffliction(target, id, { by: holder });
      else await target.deleteEmbeddedDocuments("ActiveEffect", [id]);
    }
    // **THE ROW, LAST** (the R1 review's M2): a condition button or a hit's Test on it lands on the Soulwarden from now
    // on (`dice/chat.mjs#movedActorsFor`, `#resistersOf`), written only once everything above has landed.
    await message.update({ [`flags.${SCOPE}.${MOVED_BLOW_FLAG}.${index}`]: { uuid: holder.uuid, name: holder.name } });
    const label = l => game.i18n.localize(AZEROTH.conditions?.[l.id] ?? l.id) + (l.value ? ` ${l.value}` : "");
    const took = landed.filter(l => l.landed).map(label);
    const kept = landed.filter(l => !l.landed).map(label);
    const lines = [t("AZEROTH.SwTalent.Moved.Blow", { ally: target.name, holder: holder.name })];
    if (took.length) lines.push(t("AZEROTH.SwTalent.Moved.Conditions", { ally: target.name, holder: holder.name, list: took.join(", ") }));
    if (kept.length) lines.push(t("AZEROTH.SwTalent.Moved.NotTaken", { holder: holder.name, list: kept.join(", ") }));
    // The hit's Tests, where the card offers one: the Soulwarden makes it, and what the first creature's failure laid is gone.
    const offersTest = (flags.poisons ?? []).length > 0 || (flags.intimidations ?? []).length > 0;
    if (offersTest) lines.push(t("AZEROTH.SwTalent.Moved.Resist", { ally: target.name, holder: holder.name }));
    if (undone.length) lines.push(t("AZEROTH.SwTalent.Moved.ResistUndone", { ally: target.name, list: [...new Set(undone)].join(", ") }));
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: holder }),
      content: `<div class="azeroth azeroth-card"><div class="azeroth-card-body">${lines.map(l => `<p class="azeroth-drain">${esc(l)}</p>`).join("")}</div></div>`,
      flags: { [SCOPE]: { kind: "swMovedBlow", swMovedBlow: { messageId, index, holderUuid: holder.uuid, targetUuid: target.uuid, landed }, swUndone: resistIds } }
    });
    return { ok: true, landed };
  } finally {
    MOVING.delete(key);
  }
}

/* ------------------------------------------------------------------ */
/*  Eyir's Wings                                                        */
/* ------------------------------------------------------------------ */

/**
 * **HOW HIGH THE FLIGHT ENDS** (**Hang on the Wind**: *up to 30 feet above the ground*; **Wings Unfurled**: *up to 60*):
 * the ground where neither is held, else a pick in 5-foot steps; null where the pick is put away (the Use is not made).
 */
export async function pickHeight(actor, cap = 0) {
  if (!(int(cap) > 0)) return 0;
  const item = SWF.featureItem(actor, SW_FEATURES.eyirsWings);
  if (!item) return 0;
  const options = hangHeights(cap).map(h => ({ name: h > 0 ? t("AZEROTH.SwTalent.Wings.Height", { n: h }) : t("AZEROTH.SwTalent.Wings.Ground"), description: "", height: h, available: true }));
  const picked = await game.system.azeroth.workflows.chooseOption(item, options, null, { prompt: t("AZEROTH.SwTalent.Wings.HeightPrompt", { n: cap }) });
  return picked ? int(picked.height) : null;
}

/**
 * **WHO RIDES ALONG** (**Bear Aloft**: *carry one ally within 5 feet of you who is willing or **Dying** ... At rank 2 you
 * may carry two*): the allies within 5 feet offered in the one chooser, the pick through `rules/flight.mjs#carried`.
 * Never null: nobody carried is an empty list. MY READING: an ally listed is willing - the table says otherwise.
 */
export async function pickCarried(actor, carry = 0) {
  if (!(int(carry) > 0)) return [];
  const item = SWF.featureItem(actor, SW_FEATURES.eyirsWings);
  if (!item) return [];
  const { creaturesWithin } = await import("../canvas/engaged.mjs");
  const near = creaturesWithin(actor, BEAR_ALOFT.feet, { who: "ally" }).filter(r => r.actor && r.actor.uuid !== actor.uuid);
  if (!near.length) return [];
  const offered = near.map(r => ({ uuid: r.actor.uuid, name: r.token.name ?? r.actor.name, tokenUuid: r.token.document.uuid }));
  const options = [
    ...offered.map(o => ({ name: o.name, description: "", offer: o, available: true })),
    ...(int(carry) === 1 ? [{ name: t("AZEROTH.SwTalent.Wings.CarryNone"), description: "", offer: null, available: true }] : [])
  ];
  const picked = await game.system.azeroth.workflows.chooseOption(item, options, null, { prompt: t("AZEROTH.SwTalent.Wings.CarryPrompt", { n: carry }), max: int(carry) });
  const chosen = (Array.isArray(picked) ? picked : (picked ? [picked] : [])).map(o => o.offer).filter(Boolean);
  return carried({ carry, offered: chosen, self: actor.uuid });
}

/**
 * **AT THE TAKE-OFF** (before the token moves): **Rise on Wings**' stand (*You stand as you take off, which costs no
 * Half-Action and no movement*), and **Wingbeat**'s enemies within 5 feet and the point they are pushed from.
 */
export async function swBeforeFlight({ actor, plan } = {}) {
  const out = { stood: false, wingbeat: null };
  if (plan?.wt?.standsOnTakeOff && actor.statuses?.has?.("prone")) {
    await actor.toggleStatusEffect("prone", { active: false });
    out.stood = true;
  }
  if (int(plan?.wt?.wingbeat) > 0) {
    const doc = docOf(actor);
    const targets = await SWF.enemiesWithin(actor, WINGBEAT.feet);
    if (doc && targets.length) out.wingbeat = { targets, point: doc.getCenterPoint?.() ?? { x: doc.x, y: doc.y }, feet: int(plan.wt.wingbeat) };
  }
  return out;
}

/**
 * **AFTER THE FLIGHT**: the old aloft carrier taken off, **Hang on the Wind**'s laid where the flight ended in the air,
 * **Bear Aloft**'s allies set down beside the landing, and **Wingbeat**'s Resist card. Answers the card's lines.
 */
export async function swAfterFlight({ actor, plan, flown = false, pre = {} } = {}) {
  const lines = [];
  if (pre?.stood) lines.push(t("AZEROTH.SwTalent.Wings.Stood", { name: actor.name }));
  if (!flown) return lines;
  const old = [...(actor.effects ?? [])].filter(e => e.flags?.[SCOPE]?.[HANG_ON_THE_WIND.flag]).map(e => e.id);
  if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old, { [ALOFT_LANDED]: true });
  if (plan.route.endElevation > GROUND_ELEVATION) {
    await layAloft(actor, { height: plan.route.endElevation, unfurled: int(plan.wt?.hangCap) >= WINGS_UNFURLED.height });
    lines.push(t("AZEROTH.SwTalent.Wings.Aloft", { name: actor.name, n: plan.route.endElevation }));
  }
  const doc = docOf(actor);
  const promised = [];
  for (const c of plan.carry ?? []) {
    const ally = await fromUuid(c.tokenUuid);
    if (!ally || !doc) continue;
    const anchor = { x: plan.route.x, y: plan.route.y, w: doc.width, h: doc.height };
    const placed = await landCarried(actor, ally, anchor, { also: promised, why: BEAR_ALOFT.identifier });
    if (placed) promised.push({ ...placed, w: ally.width, h: ally.height });
    lines.push(t(placed ? "AZEROTH.SwTalent.Wings.Carried" : "AZEROTH.SwTalent.Wings.NotCarried", { name: actor.name, ally: c.name }));
  }
  if (pre?.wingbeat) await postWingbeat(actor, pre.wingbeat);
  return lines;
}

/**
 * **AN ALLY SET DOWN BESIDE THE SOULWARDEN** (**Bear Aloft**: *It moves with you, provokes no Opportunity Attacks, and
 * lands in a space beside you*): a displacement to the nearest free space beside the anchor, here where this client
 * owns the token, else on the active GM's client. MY READING: it lands on the ground beneath, wherever the Soulwarden
 * ends. Answers the top-left it landed at, or null.
 */
export async function landCarried(holder, allyDoc, anchor, { also = [], why = BEAR_ALOFT.identifier } = {}) {
  const holderDoc = docOf(holder);
  if (!allyDoc || !holderDoc || allyDoc.parent?.id !== holderDoc.parent?.id) return null;
  const spot = spaceBeside(allyDoc, anchor, { exclude: [holderDoc.id], also: [{ ...anchor }, ...also] });
  if (!spot) return null;
  if (allyDoc.isOwner) {
    const route = routeTo(allyDoc, spot);
    return (await SWF.flyToken(allyDoc, route)) ? spot : null;
  }
  const done = await askGM({ act: "place", holderUuid: holder.uuid, tokenUuid: allyDoc.uuid, x: spot.x, y: spot.y, why });
  return done?.ok === true ? spot : null;
}

/** **WINGBEAT**'s card: each enemy's Body Resilience Test against the Spell DC, pushed from the take-off on a failure. */
export async function postWingbeat(actor, { targets = [], point = null, feet = 0 } = {}) {
  const resilience = WINGBEAT.resilience;
  return postResistCard(actor, {
    title: WINGBEAT.name, featureKey: WINGBEAT.identifier, targets, resilience,
    forced: { on: "fail", feet, toward: "away", from: "point", point },
    note: t("AZEROTH.SwTalent.Wingbeat.Note", { n: feet })
  });
}

/** One feature card carrying a Resist row a target (the creature ability card's shape), and what a failure lands. */
async function postResistCard(actor, { title, featureKey, targets = [], resilience = "body", forced = null, onFail = null, note = "" } = {}) {
  const { targetActorOf } = await import("../dice/annotate.mjs");
  const { sourceOf } = await import("../applications/roll-dialog.mjs");
  const lst = [...targets];
  const dc = spellDCOf(actor);
  const resist = { key: resilience, label: AZEROTH.resiliences?.[resilience] ?? resilience, dc };
  const inflicts = onFail ? [{ condition: onFail, label: game.i18n.localize(AZEROTH.conditions?.[onFail] ?? onFail), value: null, until: null, untilLabel: null, onFail: true }] : [];
  const resistRows = lst.map((tg, index) => ({ index, name: tg?.name ?? "", actorUuid: tg?.actorUuid ?? targetActorOf(tg)?.uuid ?? "", key: resistKey(tg), resilience, label: resist.label, dc }));
  const { renderTemplate } = foundry.applications.handlebars;
  const content = await renderTemplate(FEATURE_CARD, {
    config: AZEROTH, title, subtitle: actor.name, action: null, cost: null, uses: null, rolled: false, heal: null, speakerName: actor.name,
    damage: null, resist, resistRows, area: null, attack: false, inflicts, effect: null, note, provenance: [],
    targets: lst.map((tg, i) => ({ ...tg, index: i })), targetsLine: cardTargetsLine(actor, lst, title)
  });
  // The animation census's shape (`animation-records.test.mjs`): the user, the key and the cast each on a line.
  const cardSource = sourceOf(actor);
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content,
    flags: { [SCOPE]: {
      kind: "feature", itemId: null, title, targets: lst,
      source: cardSource ?? null,
      featureKey: featureKey ?? null,
      casting: false,
      damageByTarget: lst.map(() => null), heal: null, sl: 0, notAttack: true,
      ...(inflicts.length ? { onFailInflicts: inflicts.map(i => ({ condition: i.condition, value: i.value, until: i.until })) } : {}),
      ...(forced ? { forced } : {})
    } }
  });
}

/** Hang on the Wind's carrier on the Soulwarden: aloft until the end of its next turn, then it descends. */
async function layAloft(actor, { height = 0, unfurled = false } = {}) {
  const { untilEndOfNextTurnOrRound } = await import("./durations.mjs");
  const fight = SWF.fightOf(actor);
  await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: unfurled ? WINGS_UNFURLED.name : HANG_ON_THE_WIND.name, img: "icons/svg/wing.svg", origin: actor.uuid,
    description: `<p>${esc(t("AZEROTH.SwTalent.Wings.AloftEffect", { n: height }))}</p>`,
    showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS, system: { changes: [] },
    ...untilEndOfNextTurnOrRound(actor),
    flags: { [SCOPE]: { [HANG_ON_THE_WIND.flag]: {
      by: actor.uuid, height, unfurled, source: HANG_ON_THE_WIND.name,
      laid: { combatId: fight?.id ?? null, round: fight?.round ?? null, turn: fight?.turn ?? null, time: game.time?.worldTime ?? 0 }
    } } }
  }]);
}

/** The aloft carrier on a Soulwarden, or null. */
function aloftOf(actor) {
  return [...(actor?.effects ?? [])].find(e => e.flags?.[SCOPE]?.[HANG_ON_THE_WIND.flag]) ?? null;
}

/** Wings Unfurled's window's facts: when the carrier was laid, the fight now, and the Soulwarden's own turn index. */
function unfurledFacts(actor, aloft) {
  const fight = SWF.fightOf(actor);
  const mine = fight ? fight.getCombatantsByActor?.(actor)?.[0] ?? null : null;
  const own = mine ? fight.turns.findIndex(c => c.id === mine.id) : null;
  return {
    laid: aloft?.flags?.[SCOPE]?.[HANG_ON_THE_WIND.flag]?.laid ?? null,
    now: { combatId: fight?.id ?? null, round: fight?.round ?? null, turn: fight?.turn ?? null, time: game.time?.worldTime ?? 0 },
    own: Number.isInteger(own) && own >= 0 ? own : null
  };
}

/** **THE DESCENT** (*you descend to the ground beneath you and land standing*): the carrier off, then the token down. */
export async function descendHere(actor, { carrier = null, deleted = false } = {}) {
  if (carrier && !deleted && actor.effects?.get?.(carrier.id)) await actor.deleteEmbeddedDocuments("ActiveEffect", [carrier.id], { [ALOFT_LANDED]: true });
  const doc = docOf(actor);
  if (!doc || !(Number(doc.elevation) > GROUND_ELEVATION)) return false;
  try {
    await doc.move({ elevation: GROUND_ELEVATION, action: "displace" });
    return true;
  } catch (err) {
    console.warn("azeroth-rpg | Hang on the Wind's descent", err);
    return false;
  }
}

/** The aloft carrier's end by its span or by hand: the Soulwarden descends, unless the end was its own landing. */
async function aloftEnded(effect, options = {}, userId = null) {
  if (!effect?.flags?.[SCOPE]?.[HANG_ON_THE_WIND.flag] || userId !== game.user?.id || options?.[ALOFT_LANDED]) return;
  const actor = effect.parent;
  if (actor?.documentName !== "Actor") return;
  await descendHere(actor, { carrier: effect, deleted: true });
}

/* ------------------------------------------------------------------ */
/*  Snatch from the Fray                                                */
/* ------------------------------------------------------------------ */

/**
 * **AN ENEMY ENDS A MOVE BESIDE AN ALLY** (*As a Reaction, when an enemy ends a move within reach of an ally within 30
 * feet of you, spend 2 Valor*): on the active GM's client, in a started fight on the scene it is viewing, every
 * Soulwarden who could answer is offered a card whispered to its owners and the GM, its button the Soulwarden's own
 * (`data-reaction-owner`). The press judges again (`snatchPress`). MY READING: the enemy's reach is its own (5 feet, 10
 * with a Reach weapon), and the offer stands for the turn the move was made in.
 */
export async function snatchWatch(doc, movement) {
  if (!SWF.isActiveGM() || !doc?.actor || doc.parent?.id !== canvas?.scene?.id) return;
  // The fight the mover is in, by its own combatant: a fight made in the tracker names no scene (14.367's `scene` is
  // null for an unlinked Combat), so the scene alone misses it.
  const fight = game.combats?.find?.(c => c.started && c.combatants.some(cb => cb.tokenId === doc.id && (cb.sceneId ?? doc.parent.id) === doc.parent.id)) ?? null;
  if (!fight) return;
  const { creaturesWithin, reachOfActor } = await import("../canvas/engaged.mjs");
  const dest = movement?.destination ?? null;
  const reach = reachOfActor(doc.actor);
  const offers = [];
  for (const tok of canvas.tokens.placeables) {
    const holder = tok.actor;
    if (!holder || tok.document.id === doc.id || !SWF.isSoulwarden(holder)) continue;
    const rank = rankOf(holder, SNATCH_FROM_THE_FRAY.identifier);
    if (!(rank > 0)) continue;
    const enemy = creaturesWithin(holder, 1000, { who: "enemy" }).some(r => r.token.id === doc.id);
    if (!enemy) continue;
    const allies = [];
    for (const row of creaturesWithin(holder, SNATCH_FROM_THE_FRAY.feet, { who: "ally" })) {
      if (!row.actor || row.actor.uuid === holder.uuid) continue;
      const enemyFeet = feetApart(doc, row.token.document, dest ? { from: { x: dest.x, y: dest.y, elevation: dest.elevation } } : {});
      const refusal = snatchRefusal({
        rank, holderUp: (holder.system?.health?.value ?? 0) > 0, allyFeet: row.feet, enemyFeet, reach,
        reactionLeft: game.system.azeroth.workflows.turnBudgetRefusal(holder, "reaction") === null, valor: SWF.valorHeld(holder)
      });
      if (!refusal) allies.push({ uuid: row.actor.uuid, tokenUuid: row.token.document.uuid, name: row.token.name ?? row.actor.name });
    }
    if (allies.length) offers.push({ holder, allies, rank });
  }
  for (const o of offers) await postSnatchOffer(o, { doc, fight });
}

/** The offer card for one Soulwarden: a button an ally, its press the Soulwarden's. */
async function postSnatchOffer({ holder, allies, rank }, { doc, fight }) {
  const cost = snatchCost(rank);
  const buttons = allies.map((a, i) => `<button type="button" data-sw-talent-press="snatch" data-ally-index="${i}">${esc(t("AZEROTH.SwTalent.Snatch.Button", { ally: a.name, n: cost }))}</button>`).join("");
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: holder }),
    whisper: audienceOf(holder),
    content: `<div class="azeroth azeroth-card"><div class="azeroth-card-body"><p class="azeroth-drain">${esc(t("AZEROTH.SwTalent.Snatch.Offer", { name: holder.name, foe: doc.name, n: cost }))}</p>`
      + `<div class="azeroth-card-actions" data-reaction-owner="${holder.uuid}">${buttons}</div></div></div>`,
    flags: { [SCOPE]: { kind: "swSnatchOffer", swSnatch: {
      holderUuid: holder.uuid, moverUuid: doc.uuid, allies, combatId: fight.id, round: fight.round, turn: fight.turn
    } } }
  });
}

/**
 * **SNATCH FROM THE FRAY, PRESSED** (*You fly with **Eyir's Wings** to a space beside that ally at no further cost, then
 * carry it up to 30 feet, as **Bear Aloft** says*): judged again on the Soulwarden's client, the landing picked and
 * measured, the card's one press claimed, then the Reaction and the Valor, the flight beside the ally, the flight to
 * the point and the ally set down beside it - D-768's order.
 */
export async function snatchPress(message, button) {
  const offer = message?.flags?.[SCOPE]?.swSnatch ?? null;
  const ally = offer?.allies?.[int(button?.dataset?.allyIndex)] ?? null;
  const holder = offer?.holderUuid ? await fromUuid(offer.holderUuid) : null;
  const allyDoc = ally?.tokenUuid ? await fromUuid(ally.tokenUuid) : null;
  const mover = offer?.moverUuid ? await fromUuid(offer.moverUuid) : null;
  if (holder?.documentName !== "Actor" || !allyDoc || !mover) return refuse("AZEROTH.Card.TargetGone");
  if (!holder.isOwner) return refuse("AZEROTH.Reaction.Refuse.NotYours", { name: holder.name });
  const fight = game.combats?.get(offer.combatId) ?? null;
  if (!fight?.started || fight.round !== offer.round || fight.turn !== offer.turn) return refuse("AZEROTH.SwTalent.Refuse.Late", { name: holder.name, talent: SNATCH_FROM_THE_FRAY.name });
  const holderDoc = docOf(holder);
  if (!holderDoc) return refuse("AZEROTH.SwTalent.Refuse.NoToken", { name: holder.name });
  const { reachOfActor } = await import("../canvas/engaged.mjs");
  const rank = rankOf(holder, SNATCH_FROM_THE_FRAY.identifier);
  const judge = () => snatchRefusal({
    rank, holderUp: (holder.system?.health?.value ?? 0) > 0, allyFeet: feetApart(holderDoc, allyDoc), enemyFeet: feetApart(mover, allyDoc),
    reach: reachOfActor(mover.actor), reactionLeft: game.system.azeroth.workflows.turnBudgetRefusal(holder, "reaction") === null, valor: SWF.valorHeld(holder)
  });
  const first = judge();
  if (first) return refuse(first, { name: holder.name, talent: SNATCH_FROM_THE_FRAY.name, n: snatchCost(rank) });
  if (gmAbsentFor({ owned: [allyDoc.isOwner], isGM: game.user?.isGM, gmActive: Boolean(game.users?.activeGM) })) return refuse("AZEROTH.SwTalent.Refuse.NoGM", { name: ally.name });
  const { pickPoint } = await import("../canvas/place.mjs");
  const point = await pickPoint({ hint: t("AZEROTH.SwTalent.Snatch.Pick", { name: ally.name, n: SNATCH_FROM_THE_FRAY.carry }), sceneId: holderDoc.parent?.id ?? null });
  if (!point) return null;
  const carriedFeet = feetToPoint(allyDoc, point);
  if (typeof carriedFeet !== "number" || carriedFeet > SNATCH_FROM_THE_FRAY.carry) return refuse("AZEROTH.SwTalent.Refuse.TooFar", { name: ally.name, talent: SNATCH_FROM_THE_FRAY.name });
  const again = judge();
  if (again) return refuse(again, { name: holder.name, talent: SNATCH_FROM_THE_FRAY.name, n: snatchCost(rank) });
  const { claimCardPress } = await import("./card-presses.mjs");
  const claim = await claimCardPress(message, { kind: "once", press: "swSnatch" });
  if (!claim.ok) return refuse(claim.reason ?? "AZEROTH.TalentLine.Pressed", { name: holder.name });
  if (!(await game.system.azeroth.workflows.spendTurnBudget(holder, "reaction"))) return null;
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const paid = await adjustPool(holder, { kind: "momentum", name: VALOR }, -snatchCost(rank), { need: true });
  if (!paid.ok) return refuse("AZEROTH.SwTalent.Refuse.Short", { name: holder.name, talent: SNATCH_FROM_THE_FRAY.name, n: snatchCost(rank) });
  await flyBeside(holder, allyDoc.actor);
  const route = SWF.flightRoute(holderDoc, point);
  const flown = !route.wall && await SWF.flyToken(holderDoc, route);
  const spot = flown ? await landCarried(holder, allyDoc, { x: route.x, y: route.y, w: holderDoc.width, h: holderDoc.height }, { why: SNATCH_FROM_THE_FRAY.identifier }) : null;
  const { postFeatureEvent } = await import("./feature-events.mjs");
  await postFeatureEvent({
    actor: holder, token: holderDoc, featureKey: SNATCH_FROM_THE_FRAY.identifier, targets: [allyDoc],
    lines: [esc(t(spot ? "AZEROTH.SwTalent.Snatch.Done" : "AZEROTH.SwTalent.Snatch.NotDone", { name: holder.name, ally: ally.name }))]
  });
  return spot;
}

/* ------------------------------------------------------------------ */
/*  On a weapon hit                                                     */
/* ------------------------------------------------------------------ */

/**
 * **CHARGED DESCENT** (*A creature that **Stormfall** hits makes a Body Resilience Test against your Spell DC, and on a
 * failure it is knocked **Prone**. At rank 2, each other enemy within 10 feet of it takes Nature damage equal to half
 * your Wisdom modifier, rounded down, and at least 1*): the Resist card for the creature struck, and at rank 2 a damage
 * card with an Apply a creature. Answers the fired rows the attack card prints (text only; the damage is its own card).
 */
export async function swStormfallHit({ actor, list = [] } = {}) {
  const rank = int(SWF.swRanks(actor, SW_FEATURES.stormfall)[CHARGED_DESCENT.identifier]);
  const first = list?.[0] ?? null;
  if (!(rank > 0) || !first) return [];
  const fired = [];
  await postResistCard(actor, {
    title: CHARGED_DESCENT.name, featureKey: CHARGED_DESCENT.identifier, targets: [first], resilience: CHARGED_DESCENT.resilience, onFail: CHARGED_DESCENT.condition,
    note: t("AZEROTH.SwTalent.Charged.Note", { name: first.name ?? "" })
  });
  fired.push({ key: "rider", name: CHARGED_DESCENT.name, text: t("AZEROTH.SwTalent.Charged.Test", { name: first.name ?? "" }) });
  if (rank >= CHARGED_DESCENT.splashRank) {
    const scene = first.sceneId ? game.scenes?.get(first.sceneId) : null;
    const struck = scene?.tokens?.get(first.tokenId ?? "")?.object ?? null;
    if (struck) {
      const { creaturesWithin } = await import("../canvas/engaged.mjs");
      const { targetSnapshots } = await import("../applications/roll-dialog.mjs");
      const others = creaturesWithin(actor, CHARGED_DESCENT.feet, { from: struck, who: "enemy", except: [struck.id] }).map(r => r.token);
      if (others.length) {
        const n = chargedSplash(actor.system?.abilities?.wis?.mod ?? 0);
        await postDamageCard(actor, { title: CHARGED_DESCENT.name, featureKey: null, targets: targetSnapshots(others), amount: n, type: CHARGED_DESCENT.type });
        fired.push({ key: "rider", name: CHARGED_DESCENT.name, text: t("AZEROTH.SwTalent.Charged.Splash", { n, count: others.length }) });
      }
    }
  }
  return fired;
}

/** A damage card with an Apply a creature, each met by its own Armor Points and Ward. */
async function postDamageCard(actor, { title, featureKey = null, targets = [], amount = 0, type = "nature" } = {}) {
  const lst = [...targets];
  const dealtHalved = dealtHalvedBy(actor);
  const mitigate = tg => resolveDamage({
    rating: amount, sl: 0, kind: type === "physical" ? "physical" : "magical", school: type,
    apByLocation: tg?.apByLocation ?? {}, ward: tg?.wardBySchool?.[type] ?? 0, schoolArmor: tg?.schoolArmor?.[type] ?? 0,
    immune: tg?.immune ?? [], vulnerable: tg?.vulnerable ?? [], slAddsToDamage: false, fireTakenBonus: tg?.fireTakenBonus ?? 0,
    // Drawn Across on the Soulwarden halves what they deal (`legacy-spirits.test.mjs`' census, every resolve hands it).
    dealtHalved
  });
  const damageByTarget = lst.map(tg => mitigate(tg));
  const firstDamage = damageByTarget[0] ?? mitigate(null);
  const { sourceOf } = await import("../applications/roll-dialog.mjs");
  const { renderTemplate } = foundry.applications.handlebars;
  const content = await renderTemplate(FEATURE_CARD, {
    config: AZEROTH, title, subtitle: actor.name, action: null, cost: null, uses: null, rolled: false, heal: null, speakerName: actor.name,
    damage: { final: firstDamage.damage, explanation: t("AZEROTH.SwTalent.Damage", { n: amount, type: game.i18n.localize(AZEROTH.damageTypes?.[type] ?? type) }) },
    resist: null, resistRows: [], area: null, attack: false, inflicts: [], effect: null, note: "", provenance: [],
    targets: lst.map((tg, i) => ({ ...tg, index: i })), targetsLine: cardTargetsLine(actor, lst, title)
  });
  // The animation census's shape (`animation-records.test.mjs`): the user, the key and the cast each on a line.
  const cardSource = sourceOf(actor);
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content,
    flags: { [SCOPE]: {
      kind: "feature", itemId: null, title, targets: lst,
      source: cardSource ?? null,
      featureKey: featureKey ?? null,
      casting: false,
      damageByTarget, damageType: type, heal: null, sl: 0, notAttack: true, location: "body"
    } }
  });
}

/**
 * **WHAT THE TALENTS ADD TO A WEAPON HIT** (fired rows of their own type, D-777): **Stormspear**'s Nature on a thrown
 * spear once a turn and, at rank 2, the leap's offer; **Reclaimer**'s Holy against an undead; **Searing Verdict**'s
 * no-healing mark on a Worthy Foe the paid **Judgment of Valor** hit.
 */
export async function swTalentsOnHit({ actor, hit = false, list = [], weaponId = null, strike = null, judged = false } = {}) {
  const fired = [];
  if (!hit || !SWF.isSoulwarden(actor)) return fired;
  const first = list?.[0] ?? null;
  const { targetActorOf } = await import("../dice/annotate.mjs");
  const foe = first ? targetActorOf(first) : null;
  const weapon = weaponId ? actor.items?.get?.(weaponId) ?? null : null;
  // Stormspear.
  const spearRank = rankOf(actor, STORMSPEAR.identifier);
  if (spearRank > 0 && weapon) {
    const { isSpear } = await import("../rules/wield.mjs");
    const { mine, mark, inFight } = SWF.turnMarkFor(actor, STORMSPEAR.mark);
    const leaping = LEAPING.has(actor.uuid);
    const markFree = inFight ? Boolean(mark) : !leaping;
    if (stormspearDue({ rank: spearRank, thrown: strike?.rangeKind === "thrown", spear: isSpear(weapon), hit, markFree })) {
      const claimed = !inFight || (await mine.markRoundOnce(mark))?.added === true;
      if (claimed) {
        const n = stormspearDamage(actor.system?.abilities?.wis?.mod ?? 0);
        fired.push({ key: "rider", name: STORMSPEAR.name, text: t("AZEROTH.SwTalent.Stormspear.Damage", { n, target: first?.name ?? "" }), extraDamage: n, extraType: STORMSPEAR.type });
        await postStormspear(actor, { weapon, first, leap: spearRank >= STORMSPEAR.leapRank && !leaping });
      }
    }
  }
  // Reclaimer.
  const reclaim = rankOf(actor, RECLAIMER.identifier);
  if (reclaim > 0 && foe) {
    const { kindsOfActor } = await import("./area-strikes.mjs");
    const n = reclaimerDamage({ rank: reclaim, kinds: [...kindsOfActor(foe)], weaponAttack: true });
    if (n > 0) fired.push({ key: "rider", name: RECLAIMER.name, text: t("AZEROTH.SwTalent.Reclaimer.Damage", { n, target: first?.name ?? "" }), extraDamage: n, extraType: RECLAIMER.type });
  }
  // Searing Verdict at rank 2.
  const searing = int(SWF.swRanks(actor, SW_FEATURES.judgment)[SEARING_VERDICT.identifier]);
  if (judged && searingNoHeal(searing) && foe && SWF.againstWorthyFoe(actor, first)) {
    const { layNoHealing } = await import("./no-healing.mjs");
    const done = await layNoHealing({ victim: foe, striker: actor, source: SEARING_VERDICT.identifier, name: first?.name ?? foe.name, span: "striker" });
    fired.push({ key: "rider", name: SEARING_VERDICT.name, text: t(done?.landed ? "AZEROTH.SwTalent.Searing.NoHeal" : "AZEROTH.SwTalent.Searing.NotLaid", { target: first?.name ?? foe.name }) });
  }
  return fired;
}

/**
 * Stormspear's card: the lightning at the creature struck (a talent's event, `featureEvent`), and at rank 2 a button
 * a creature within 10 feet of it for the leap (*make one attack against it with the same spear. **Extra Attack** does
 * not double it*), one press a card.
 */
async function postStormspear(actor, { weapon, first, leap = false } = {}) {
  const { targetSnapshots } = await import("../applications/roll-dialog.mjs");
  const doc = docOf(actor);
  let candidates = [];
  if (leap && first?.tokenId) {
    const struck = game.scenes?.get(first.sceneId ?? "")?.tokens?.get(first.tokenId)?.object ?? null;
    if (struck) {
      const { creaturesWithin } = await import("../canvas/engaged.mjs");
      candidates = targetSnapshots(creaturesWithin(actor, STORMSPEAR.feet, { from: struck, who: "creature", except: [struck.id, doc?.id].filter(Boolean) }).map(r => r.token));
    }
  }
  const buttons = candidates.map((c, i) => `<button type="button" data-sw-talent-press="stormspear" data-candidate-index="${i}">${esc(t("AZEROTH.SwTalent.Stormspear.LeapButton", { target: c.name ?? "" }))}</button>`).join("");
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="azeroth azeroth-card"><div class="azeroth-card-body"><p class="azeroth-drain">${esc(t("AZEROTH.SwTalent.Stormspear.Line", { name: actor.name, target: first?.name ?? "" }))}</p>`
      + (buttons ? `<p class="azeroth-note">${esc(t("AZEROTH.SwTalent.Stormspear.Leap"))}</p><div class="azeroth-card-actions">${buttons}</div>` : "") + `</div></div>`,
    flags: { [SCOPE]: {
      kind: "featureEvent", featureKey: STORMSPEAR.identifier,
      source: doc ? { sceneId: doc.parent?.id ?? null, tokenId: doc.id } : null,
      targets: first ? [first] : [],
      ...(candidates.length ? { swStormspear: { weaponId: weapon.id, candidates } } : {})
    } }
  });
}

/** **THE LEAP, PRESSED**: the card's one press claimed, then one attack with the same spear at the creature picked. */
export async function stormspearPress(message, button) {
  const leap = message?.flags?.[SCOPE]?.swStormspear ?? null;
  const target = leap?.candidates?.[int(button?.dataset?.candidateIndex)] ?? null;
  const actor = ChatMessage.getSpeakerActor(message?.speaker ?? {});
  const weapon = actor?.items?.get?.(leap?.weaponId ?? "") ?? null;
  if (!actor || !weapon || !target) return refuse("AZEROTH.Card.TargetGone");
  if (!actor.isOwner) return refuse("AZEROTH.Reaction.Refuse.NotYours", { name: actor.name });
  const { claimCardPress } = await import("./card-presses.mjs");
  const claim = await claimCardPress(message, { kind: "once", press: "swStormspear" });
  if (!claim.ok) return refuse(claim.reason ?? "AZEROTH.TalentLine.Pressed", { name: actor.name });
  const { attackWithDialog } = await import("../applications/actions.mjs");
  LEAPING.add(actor.uuid);
  try {
    return await attackWithDialog(actor, weapon, null, { targets: [target], budget: "none", triggered: true });
  } finally {
    LEAPING.delete(actor.uuid);
  }
}

/* ------------------------------------------------------------------ */
/*  Worthy Foe and Stay the Fall                                        */
/* ------------------------------------------------------------------ */

/**
 * **WEIGH THE WORTHY** (*When you name your **Worthy Foe**, you learn whether it is above or below half its Health, and
 * every Immune and Vulnerable keyword it carries*): whispered to the Soulwarden's owners and the GM.
 */
export async function weighLine(actor, mark) {
  if (!(int(SWF.swRanks(actor, SW_FEATURES.worthyFoe)[WEIGH_THE_WORTHY.identifier]) > 0)) return null;
  const foe = foeActorOf(mark);
  if (!foe) return null;
  const s = foe.system ?? {};
  const w = weighTheWorthy({
    value: s.health?.value ?? 0, max: s.health?.max ?? 0,
    immune: [...(s.immune ?? []), ...(s.conditionImmunities ?? [])], vulnerable: [...(s.vulnerable ?? [])]
  });
  const label = k => game.i18n.localize(AZEROTH.damageTypes?.[k] ?? AZEROTH.conditions?.[k] ?? k);
  const none = t("AZEROTH.SwTalent.Weigh.None");
  const lines = [
    t(w.above ? "AZEROTH.SwTalent.Weigh.Above" : "AZEROTH.SwTalent.Weigh.Below", { foe: mark?.name ?? foe.name }),
    t("AZEROTH.SwTalent.Weigh.Immune", { list: w.immune.map(label).join(", ") || none }),
    t("AZEROTH.SwTalent.Weigh.Vulnerable", { list: w.vulnerable.map(label).join(", ") || none })
  ];
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    whisper: audienceOf(actor),
    content: `<div class="azeroth azeroth-card"><div class="azeroth-card-body">${lines.map(l => `<p class="azeroth-drain">${esc(l)}</p>`).join("")}</div></div>`,
    flags: { [SCOPE]: { kind: "swWeigh" } }
  });
}

/** **VALOR REWARDED** (*When your **Worthy Foe** drops to 0 Health, gain 1 Valor per rank*), on the death watch's client. */
export async function valorRewardedFor(actor) {
  const n = valorRewarded(int(SWF.swRanks(actor, SW_FEATURES.worthyFoe)[VALOR_REWARDED.identifier]));
  if (!(n > 0) || !actor?.isOwner || valorWithheld({ chosen: SWF.chosenStands(actor) })) return 0;
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const moved = await adjustPool(actor, { kind: "momentum", name: VALOR }, n, { options: { valorGain: "talent" } });
  const gained = Math.max(0, int(moved?.after) - int(moved?.before));
  if (gained > 0) ui.notifications?.info(t("AZEROTH.SwTalent.Rewarded.Gained", { name: actor.name, n: gained }));
  return gained;
}

/**
 * **FERRY THE FALLEN AT RANK 2** (*you may also fly with **Eyir's Wings** to a space beside where it lands, as part of
 * the Reaction, at no further cost*): the Soulwarden flown to the nearest free space beside the ally's landing, within
 * the wings' own reach (MY READING: *with Eyir's Wings* carries its reach).
 */
export async function ferryFlight(holder, route, allyDoc = null) {
  const doc = docOf(holder);
  if (!doc || !route) return false;
  const anchor = { x: route.x, y: route.y, w: allyDoc?.width ?? 1, h: allyDoc?.height ?? 1 };
  const spot = spaceBeside(doc, anchor, { exclude: allyDoc ? [allyDoc.id] : [] });
  if (!spot) return false;
  const reach = wingsWithTalents(SWF.swRanks(holder, SW_FEATURES.eyirsWings), { slowed: holder.statuses?.has?.("slowed") === true }).reach;
  const mine = routeTo(doc, spot);
  if (mine.wall || mine.feet > reach) {
    ui.notifications?.warn(t("AZEROTH.SwTalent.Ferry.TooFar", { name: holder.name, feet: reach }));
    return false;
  }
  const ok = await SWF.flyToken(doc, mine);
  if (ok) ui.notifications?.info(t("AZEROTH.SwTalent.Ferry.Flown", { name: holder.name, talent: FERRY_THE_FALLEN.name }));
  return ok;
}

/** Whether Sent Back may be chosen: the talent held, and its once an encounter unspent. */
export function sentBackOpen(holder) {
  if (!SWF.stayTalentsOf(holder).sentBack) return false;
  const talent = (holder.items ?? []).find(i => i.type === "talent" && i.system?.identifier === SENT_BACK.identifier && i.system?.className === SW_CLASS);
  const counter = talent ? holder.grantedFeature?.(talent.id) ?? null : null;
  return int(counter?.system?.uses?.value) > 0;
}

/** Sent Back's once an encounter struck off, once it is chosen and paid for. */
export async function spendSentBack(holder) {
  const talent = (holder.items ?? []).find(i => i.type === "talent" && i.system?.identifier === SENT_BACK.identifier && i.system?.className === SW_CLASS);
  const counter = talent ? holder.grantedFeature?.(talent.id) ?? null : null;
  const left = int(counter?.system?.uses?.value);
  if (!counter || !(left > 0)) return false;
  await counter.update({ "system.uses.value": left - 1 });
  return true;
}

/**
 * **SENT BACK** (*the ally also regains Health equal to twice your tier. Claimed ends at once, and it takes no Critical
 * Injury for that fall*): the Health given through the one heal door, and the event's card. No Claimed is laid.
 */
export async function sendBack(holder, target) {
  const n = sentBackHeal(SWF.tierOf(holder));
  try {
    await target.applyHealing(n, { from: holder, feature: true });
  } catch (err) {
    console.warn("azeroth-rpg | Sent Back", err);
  }
  const { postFeatureEvent } = await import("./feature-events.mjs");
  await postFeatureEvent({
    actor: holder, token: docOf(holder), featureKey: SENT_BACK.identifier, targets: [await SWF.ownDoc(target)].filter(Boolean),
    lines: [esc(t("AZEROTH.SwTalent.SentBack.Line", { holder: holder.name, name: target.name, n }))]
  });
  return n;
}

/* ------------------------------------------------------------------ */
/*  The GM's writes, the presses and the hooks                          */
/* ------------------------------------------------------------------ */

/**
 * **THE ACTIVE GM'S HALF** (`SW_TALENTS_QUERY`): the asker must own the Soulwarden, and each act is judged again here
 * and built from the Soulwarden, never from the payload - Call to Combat on its own Worthy Foe, Eyir's Shield within 10
 * feet, Oathbound's Valor on its own Shieldmate, and an ally set down (Bear Aloft, Snatch from the Fray) within the
 * wings' reach plus a square.
 */
export async function soulwardenTalentsQueryHandler(payload = {}, { user = null } = {}) {
  if (!game.user?.isGM) throw new Error(t("AZEROTH.SwTalent.Refuse.NoGM", { name: "" }));
  const holder = payload.holderUuid ? await fromUuid(payload.holderUuid) : null;
  if (holder?.documentName !== "Actor") throw new Error(t("AZEROTH.Card.TargetGone"));
  if (user && !user.isGM && !holder.testUserPermission(user, "OWNER")) throw new Error(t("AZEROTH.Reaction.Refuse.NotYours", { name: holder.name }));
  switch (payload.act) {
    case "callToCombat": {
      const foe = foeActorOf(SWF.worthyFoeFor(holder));
      if (!foe || foe.uuid !== payload.foeUuid) return { ok: false, reason: "AZEROTH.SwTalent.Refuse.NoFoe" };
      return layCallToCombat(holder, foe);
    }
    case "eyirsShield": {
      const target = payload.targetUuid ? await fromUuid(payload.targetUuid) : null;
      if (target?.documentName !== "Actor") return { ok: false, reason: "AZEROTH.Card.TargetGone" };
      const school = String(payload.school ?? "");
      if (school !== "physical" && !Object.hasOwn(AZEROTH.schools, school)) return { ok: false, reason: "AZEROTH.SwTalent.Refuse.Unknown" };
      const a = docOf(holder);
      const b = await SWF.ownDoc(target);
      const feet = a && b && a.parent?.id === b.parent?.id ? feetApart(a, b) : null;
      if (target.uuid !== holder.uuid && (typeof feet !== "number" || feet > EYIRS_SHIELD.feet)) return { ok: false, reason: "AZEROTH.SwTalent.Refuse.TooFar" };
      return layEyirsShield(holder, target, school);
    }
    case "oathbound": {
      const target = payload.targetUuid ? await fromUuid(payload.targetUuid) : null;
      if (holder.getFlag?.(SCOPE, SHIELDMATE_OATH.flag)?.uuid !== target?.uuid) return { gained: 0 };
      const a = docOf(holder);
      const b = target ? await SWF.ownDoc(target) : null;
      const feet = a && b && a.parent?.id === b.parent?.id ? feetApart(a, b) : null;
      return { gained: typeof feet === "number" ? await oathboundHere(holder, { distance: feet }) : 0 };
    }
    case "moveConditions": {
      // Take the Blow's conditions (O-868): only for a Soulwarden who holds Take the Blow, on a card that names the
      // creature first struck as one of its targets (`moveConditionsHere` reads the row off the card, never the payload).
      const target = payload.targetUuid ? await fromUuid(payload.targetUuid) : null;
      if (target?.documentName !== "Actor" || !SWF.featureItem(holder, SW_FEATURES.takeTheBlow)) return { ok: false };
      return moveConditionsHere(holder, target, String(payload.messageId ?? ""));
    }
    case "giveBackReaction": {
      // A Take the Blow whose conditions could not move (`giveBackTakeTheBlow`): the Soulwarden's Reaction restored by
      // the GM's own undo (`AzerothCombatant#restoreAction` is the GM's alone), only for a Soulwarden who holds Take the
      // Blow and only in the fight it stands in now. MY READING: the asker owns the Soulwarden (judged above), and the
      // restore refuses in words where no Reaction was spent.
      if (!SWF.featureItem(holder, SW_FEATURES.takeTheBlow)) return { ok: false };
      const fight = SWF.fightOf(holder);
      const mine = fight ? (fight.getCombatantsByActor?.(holder)?.[0] ?? null) : null;
      if (!mine) return { ok: true };
      return { ok: (await mine.restoreAction("reaction"))?.ok === true };
    }
    case "place": {
      const doc = payload.tokenUuid ? await fromUuid(payload.tokenUuid) : null;
      if (doc?.documentName !== "Token" || !Number.isFinite(Number(payload.x)) || !Number.isFinite(Number(payload.y))) return { ok: false };
      const held = payload.why === SNATCH_FROM_THE_FRAY.identifier ? rankOf(holder, SNATCH_FROM_THE_FRAY.identifier)
        : int(SWF.swRanks(holder, SW_FEATURES.eyirsWings)[BEAR_ALOFT.identifier]);
      if (!(held > 0)) return { ok: false };
      const route = routeTo(doc, { x: Number(payload.x), y: Number(payload.y) });
      const reach = wingsWithTalents(SWF.swRanks(holder, SW_FEATURES.eyirsWings), { slowed: false }).reach;
      if (route.wall || route.feet > Math.max(reach, SNATCH_FROM_THE_FRAY.carry) + 10) return { ok: false };
      return { ok: await SWF.flyToken(doc, route) };
    }
    default:
      return { ok: false };
  }
}

/** A card's `data-sw-talent-press` button, pressed: Snatch from the Fray and Stormspear's leap. */
async function onPress(message, button) {
  button.disabled = true;
  try {
    if (button.dataset.swTalentPress === "snatch") await snatchPress(message, button);
    else if (button.dataset.swTalentPress === "stormspear") await stormspearPress(message, button);
  } catch (err) {
    // Said in words by the notification below; a warning, never an error (`legacy-b8a-fixes.test.mjs`' census, D-681).
    console.warn("azeroth-rpg | a Soulwarden talent's press", err);
    ui.notifications?.warn(err.message);
  } finally {
    button.disabled = false;
  }
}

/** Register the hooks once at init: the aloft carrier's end, Snatch from the Fray's watch, the cards' presses. */
export function registerSoulwardenTalents() {
  Hooks.on("deleteActiveEffect", (effect, options, userId) => {
    aloftEnded(effect, options, userId).catch(err => console.warn("azeroth-rpg | Hang on the Wind's end", err));
  });
  Hooks.on("moveToken", (doc, movement) => {
    snatchWatch(doc, movement).catch(err => console.warn("azeroth-rpg | Snatch from the Fray's watch", err));
  });
  Hooks.on("renderChatMessageHTML", (message, html) => {
    for (const button of html.querySelectorAll?.("[data-sw-talent-press]") ?? []) {
      button.addEventListener("click", event => {
        event.preventDefault();
        onPress(message, button);
      });
    }
  });
}

