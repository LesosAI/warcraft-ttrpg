/**
 * **THE SOULWARDEN'S DOORS** (02 §7, the Soulwarden; the three-classes plan, agent SW-A). The law is
 * `rules/soulwarden-features.mjs`, `rules/claimed.mjs` and `rules/flight.mjs`; this module is every door that
 * writes, and each is called from the one place the rule happens:
 *
 * - **Worthy Foe**: `useFeature`'s judge and land (`onUse.sw.foe`), the flag on the Soulwarden; cleared by the death
 *   watch (`foeDown`) and the fight's end (`foeFightOver`), on the active GM's client.
 * - **Valor**: a hit or an Opposed Test against the Worthy Foe (`valorFromAttack`, `rollTest`'s Momentum step); a hit
 *   taken for an ally (`valorForMove`, D-777's move door); an ally within 30 feet dropping to 0 (`allyDownValor`,
 *   the death watch and **Stay the Fall**'s own ask, once between them through `fallStamp`).
 * - **Stay the Fall and Claimed**: asked IN the blow that drops the ally (`soulwardenFall`, from
 *   `AzerothActor#_struckBy`) through `SW_FALL_QUERY` on whoever answers for the Soulwarden; the carrier's end
 *   (`claimedEnded`) on every path that deletes it; Health regained ends it (`endClaimed`, from `applyHealing`).
 * - **Take the Blow**: a move row in `effects/blow-doors.mjs#movesOf` (`takeTheBlowFor`).
 * - **Eyir's Wings, Stormfall, Thunderfall, Eyir's Chosen**: `useFeature`'s judge and land (`onUse.sw`), the flight a
 *   displacement in waypoints, Stormfall and Judgment of Valor on the attack door's on-hit (`soulwardenOnHit`).
 * - **Measure of the Worthy**: the attack door's per-target row (`soulwardenBlow`).
 * - **The Halls Can Wait**: asked at a third Death Step (`hallsAtThirdStep`, from `AzerothActor#takeDeathStep`).
 */

import { AZEROTH } from "../config.mjs";
import {
  CHOSEN_FLAG, CLAIMED_SINCE_FLAG, EYIRS_CHOSEN, EYIRS_WINGS, HALLS_CAN_WAIT, JUDGMENT_OF_VALOR, STAY_THE_FALL, STORMFALL,
  SW_FEATURES, SW_REFUSALS, THUNDERFALL, WINGS_FLAG, WORTHY_FOE_FLAG, WORTHY_FOE_TURN_MARK,
  chosenRefusal, chosenRounds, fallStamp, flightTurnKey, foeDropped, hallsLanding, hallsRefusal, isWorthyFoe,
  judgmentDamage, measureFor, soulwardenPanel, stayCost, stayReach, stayTheFallRefusal, stormfallDamage, stormfallDue, takeTheBlowRow,
  thunderfallRefusal, valorOnAttack, valorWithheld, wardLessMeasure, wingsPrice, wingsRefusal, worthyFoeOf, worthyFoeRefusal,
  allyFallGivesValor, borneClearRefusal, hallsSettle, nearRowStands, wingsSettle
} from "../rules/soulwarden-features.mjs";
import { CLAIMED_END_OPTION, CLAIMED_FLAG, claimedEnded, claimedOfActor } from "../rules/claimed.mjs";
import { flightFeet, flightPeak, flightReach, landingElevation, topLeftFor, GROUND_ELEVATION } from "../rules/flight.mjs";
import { SOULWARDEN, VALOR, VALOR_ALLY_DOWN_FEET, valorFromTrigger } from "../rules/valor.mjs";
import { turnMark } from "../rules/class-answers.mjs";
import { cleanMark } from "../rules/marks.mjs";
import { feetApart } from "../canvas/footprints.mjs";
// The talents' patches on the features (agent SW-B; `rules/soulwarden-talents.mjs`), read through `patchRowsOf` (D-773).
import { patchRowsOf } from "../rules/class-talents.mjs";
import {
  ROOTED_STAND, SECOND_CLAIM, SHIELDMATE_OATH, carriesShield, searingMore, sentBackHeal, shieldOnWingsCost, stayWithTalents, swPatchRanks,
  takeTheBlowReach, thunderousMore, wingsWithTalents
} from "../rules/soulwarden-talents.mjs";
import { meldsGear } from "../rules/shapes.mjs";
// What the flight, Stormfall and the claim's end record for their pictures (the three-classes plan, slice SW-D).
import { STORMFALL_KEY } from "../rules/soulwarden-feature-animations.mjs";
import { stepRecord } from "../rules/animation-records.mjs";

const SCOPE = "azeroth-rpg";
const int = v => Math.trunc(Number(v)) || 0;
const t = (key, params = {}) => game.i18n.format(key, params);
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

/** Whoever answers for the Soulwarden is asked **Stay the Fall** through this. */
export const SW_FALL_QUERY = "azeroth-rpg.soulwardenFall";
/** Whoever answers for the Soulwarden is asked **The Halls Can Wait** through this. */
export const SW_HALLS_QUERY = "azeroth-rpg.soulwardenHalls";
/** The active GM gives a fall's Valor and moves a creature the asker does not own through this. */
export const SW_GM_QUERY = "azeroth-rpg.soulwardenGM";

/** How long the asker waits on an answer, and the dialog stands (the blow doors' own times). */
const ASK_MS = 30000;
const ANSWER_MS = 25000;

/** The fall stamps a Soulwarden keeps, newest last, so the death watch and the ask give one fall's Valor once. */
const FALL_STAMPS_FLAG = "swFallStamps";
const FALL_STAMPS_KEPT = 24;

/* ------------------------------------------------------------------ */
/*  Reading                                                             */
/* ------------------------------------------------------------------ */

/** Whether a character holds the Soulwarden class. */
export function isSoulwarden(actor) {
  return actor?.type === "character" && (actor.items ?? []).some(i => i.type === "class" && i.system?.identifier === SOULWARDEN);
}

/** Whether an actor holds a feature by its page name. */
export function holdsFeature(actor, name) {
  return (actor?.items ?? []).some(i => i.type === "feature" && i.name === name);
}

/** A held feature item by its page name, or null. */
export function featureItem(actor, name) {
  return (actor?.items ?? []).find(i => i.type === "feature" && i.name === name) ?? null;
}

/** The Valor pool as it stands, or null. */
export function valorPool(actor) {
  return (actor?.poolSnapshot?.() ?? []).find(p => p.kind === "momentum" && p.name === VALOR) ?? null;
}

/** The Valor held now. */
export function valorHeld(actor) {
  return Math.max(0, int(valorPool(actor)?.value));
}

/** Whether **Eyir's Chosen** stands on the Soulwarden. */
export function chosenStands(actor) {
  return [...(actor?.effects ?? [])].some(e => e.active !== false && e.disabled !== true && e.flags?.[SCOPE]?.[CHOSEN_FLAG]);
}

/** The Worthy Foe the Soulwarden holds, cleaned, or null. */
export function worthyFoeFor(actor) {
  return worthyFoeOf(actor?.getFlag?.(SCOPE, WORTHY_FOE_FLAG) ?? null);
}

/** A creature as a mark reads it: its token where it stands, and its actor. */
export function snapOf(actor, token = null) {
  if (!actor) return null;
  const doc = token?.document ?? token ?? actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? null;
  return { tokenId: doc?.id ?? null, sceneId: doc?.parent?.id ?? null, actorId: actor.id ?? null, name: doc?.name ?? actor.name ?? "" };
}

/** Whether a target snapshot or a striker actor is the Soulwarden's Worthy Foe. */
export function againstWorthyFoe(actor, target) {
  if (!actor || !target) return false;
  const snap = target.documentName === "Actor" ? snapOf(target) : target;
  return isWorthyFoe(actor.getFlag?.(SCOPE, WORTHY_FOE_FLAG) ?? null, snap);
}

/** The Soulwarden's tier. */
export const tierOf = actor => Math.max(1, int(actor?.system?.tier) || 1);

/** The Soulwarden's token on the board, or null. */
export function boardToken(actor) {
  return actor?.getActiveTokens?.(true)?.[0] ?? null;
}

/** The started fight an actor stands in, or null. */
export function fightOf(actor) {
  const fight = actor?.activeFight?.() ?? null;
  return fight?.started ? fight : null;
}

/** The turn key now, for the Soulwarden's fight or the world's clock. */
export function turnKeyNow(actor) {
  const fight = fightOf(actor);
  return flightTurnKey({ combatId: fight?.id ?? null, round: fight?.round ?? null, turn: fight?.turn ?? null, time: game.time?.worldTime ?? 0 });
}

/** The round's record of the Soulwarden's combatant, and the mark free this turn for a key, or null out of a fight. */
export function turnMarkFor(actor, key) {
  const fight = fightOf(actor);
  const mine = fight ? (fight.getCombatantsByActor?.(actor)?.[0] ?? null) : null;
  if (!mine) return { mine: null, mark: null, inFight: false };
  const record = mine.getFlag?.(SCOPE, "round") ?? {};
  const used = record.number === fight.round ? (record.once ?? []) : [];
  return { mine, mark: turnMark(key, fight.turn, used), inFight: true };
}

/** Whether two token documents are allies (the tracker's sides in a fight, the Party out of one, else two friendly tokens). */
async function alliesOf(aDoc, bDoc) {
  if (!aDoc || !bDoc) return false;
  try {
    const { allyStandingOf } = await import("../canvas/engaged.mjs");
    const { countsAsAlly } = await import("../rules/distance.mjs");
    const fight = aDoc.actor?.activeFight?.() ?? bDoc.actor?.activeFight?.() ?? null;
    const cOf = d => {
      try {
        return fight?.getCombatantsByToken?.(d)?.[0] ?? null;
      } catch {
        return null;
      }
    };
    if (countsAsAlly(allyStandingOf({ token: aDoc, actor: aDoc.actor, combatant: cOf(aDoc), fight }),
      allyStandingOf({ token: bDoc, actor: bDoc.actor, combatant: cOf(bDoc), fight }))) return true;
  } catch (err) {
    console.warn("azeroth-rpg | the Soulwarden's ally reading", err);
  }
  // MY READING: two friendly tokens are allies where neither the tracker nor the Party says otherwise.
  const friendly = CONST.TOKEN_DISPOSITIONS?.FRIENDLY ?? 1;
  return aDoc.disposition === friendly && bDoc.disposition === friendly;
}

/** The token document of a creature on its own scene (the death holds' reading), or null. */
export async function ownDoc(actor) {
  const { ownTokenOf } = await import("./death-holds.mjs");
  return ownTokenOf(actor);
}

/** The Soulwardens standing on a creature's scene, each with its token and the feet between them, sorted by name. */
export async function soulwardensNear(target) {
  const origin = await ownDoc(target);
  const scene = origin?.parent ?? null;
  if (!origin || !scene?.tokens) return { origin: null, rows: [] };
  const rows = [];
  const seen = new Set();
  for (const doc of scene.tokens) {
    const holder = doc.actor;
    if (!holder || !isSoulwarden(holder) || seen.has(holder.uuid)) continue;
    // A Soulwarden at 0 Health or hidden from the players is not standing there to answer (FIX-2, the R2 review's m7).
    if (!nearRowStands({ self: holder.uuid === target.uuid, health: holder.system?.health?.value ?? null, hidden: doc.hidden === true })) continue;
    seen.add(holder.uuid);
    const distance = doc.id === origin.id ? 0 : feetApart(origin, doc);
    rows.push({ holder, doc, distance, self: holder.uuid === target.uuid, friendly: holder.uuid === target.uuid ? true : await alliesOf(doc, origin) });
  }
  rows.sort((a, b) => String(a.holder.name).localeCompare(String(b.holder.name)) || a.holder.uuid.localeCompare(b.holder.uuid));
  return { origin, rows };
}

/** Whoever answers for an actor: an active owning player, else the active GM (`blow-doors.mjs#answererOf`). */
export async function answererFor(actor) {
  const { answererOf } = await import("./blow-doors.mjs");
  return answererOf(actor);
}

/** Whether this client is the active GM. */
export const isActiveGM = () => Boolean(game.user?.isGM) && game.users?.activeGM?.id === game.user?.id;

/** The ranks of the Soulwarden's talents patching one feature (agent SW-B): `swPatchRanks` over `patchRowsOf`. */
export function swRanks(actor, feature) {
  return swPatchRanks(patchRowsOf(actor?.patchSources?.() ?? [], feature));
}

/** Whether a round's mark for a key is still free on the actor's combatant (`markRoundOnce`'s record), and the combatant. */
export function roundMarkFor(actor, key) {
  const fight = fightOf(actor);
  const mine = fight ? (fight.getCombatantsByActor?.(actor)?.[0] ?? null) : null;
  if (!mine) return { mine: null, free: false, inFight: false };
  const record = mine.getFlag?.(SCOPE, "round") ?? {};
  const used = record.number === fight.round ? (record.once ?? []) : [];
  return { mine, free: !used.includes(key), inFight: true };
}

/** **STAY THE FALL WITH THE TALENTS** for one holder (`rules/soulwarden-talents.mjs#stayWithTalents`). */
export function stayTalentsOf(holder) {
  return stayWithTalents(swRanks(holder, SW_FEATURES.stayTheFall), {
    reach: stayReach({ halls: holdsFeature(holder, SW_FEATURES.halls) }), allyDownFeet: VALOR_ALLY_DOWN_FEET,
    cost: stayCost({ chosen: chosenStands(holder) }), borneFeet: STAY_THE_FALL.borneFeet, tier: tierOf(holder)
  });
}

/* ------------------------------------------------------------------ */
/*  Valor                                                               */
/* ------------------------------------------------------------------ */

/**
 * **VALOR GIVEN BY ONE TRIGGER** through the one named-gain door (`named-gains.mjs`, `valorGain`), on this client,
 * which must own the Soulwarden. **Eyir's Chosen** withholds it (*you gain no Valor*). Answers the Valor gained.
 *
 * @param {Actor} actor
 * @param {string} trigger  `foeHit`, `foeOpposed`, `takeHit` or `allyDown`
 * @param {{sl?: number}} [o]
 */
export async function giveValor(actor, trigger, { sl = 0 } = {}) {
  if (!actor?.isOwner || !valorPool(actor) || valorWithheld({ chosen: chosenStands(actor) })) return 0;
  const amount = valorFromTrigger({ trigger, sl });
  if (!(amount > 0)) return 0;
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const moved = await adjustPool(actor, { kind: "momentum", name: VALOR }, amount, { options: { valorGain: trigger } });
  return Math.max(0, int(moved?.after) - int(moved?.before));
}

/**
 * **VALOR ON AN ATTACK TEST** (`rollTest`'s Momentum step): a hit or a won Opposed Test against the Worthy Foe, in a
 * started fight, read through `valorOnAttack`. Answers what was built, for the card's line and a withdrawal.
 *
 * @returns {Promise<{gained: number, trigger: string|null, itemId: string|null}>}
 */
export async function valorFromAttack({ actor, first = null, parry = false, success = false, gainsMomentum = true, offHand = false, damage = true, sl = 0, inFight = false } = {}) {
  if (!isSoulwarden(actor)) return { gained: 0, trigger: null, itemId: null };
  const read = valorOnAttack({
    inFight, attack: true, parry, success, gainsMomentum, offHand, damage, sl,
    againstFoe: againstWorthyFoe(actor, first), chosen: chosenStands(actor)
  });
  if (!read) return { gained: 0, trigger: null, itemId: null };
  const gained = await giveValor(actor, read.trigger, { sl });
  return { gained, trigger: read.trigger, itemId: valorPool(actor)?.itemId ?? null };
}

/**
 * **A HIT MEANT FOR AN ALLY, TAKEN** (*You also gain 1 Valor when you take a hit meant for an ally, with **Take the
 * Blow** or any feature or talent that moves a hit to you*): D-777's move door calls it on the holder's client once
 * the blow has moved, whatever moved it.
 */
export async function valorForMove(holder, target) {
  if (!holder || !target || holder.uuid === target.uuid || !isSoulwarden(holder)) return 0;
  return giveValor(holder, "takeHit");
}

/**
 * **AN ALLY'S FALL GIVES 2 VALOR, ONCE** (*2 when an ally within 30 feet of you drops to 0 Health*): on the active GM's
 * client, inside the Soulwarden's pool queue, so the death watch and **Stay the Fall**'s ask (which runs first in the
 * blow) give one fall's Valor once between them (`fallStamp`). Where this client is not the active GM it asks it
 * through `SW_GM_QUERY`; with no GM online the owner gives it here.
 */
export async function allyDownValor(holder, fallen) {
  if (!holder || !fallen || holder.uuid === fallen.uuid || !isSoulwarden(holder)) return 0;
  const fight = fightOf(fallen);
  const stamp = fallStamp({ fallenUuid: fallen.uuid, combatId: fight?.id ?? null, round: fight?.round ?? null, turn: fight?.turn ?? null, time: game.time?.worldTime ?? 0 });
  if (isActiveGM() || (!game.users?.activeGM && holder.isOwner)) return giveFallValor(holder, stamp);
  const gm = game.users?.activeGM ?? null;
  if (!gm) return 0;
  try {
    const answer = await gm.query(SW_GM_QUERY, { act: "fallValor", holderUuid: holder.uuid, fallenUuid: fallen.uuid, stamp }, { timeout: ASK_MS });
    return int(answer?.gained);
  } catch (err) {
    console.warn("azeroth-rpg | a fall's Valor", err);
    return 0;
  }
}

/** The fall's Valor written once, inside the holder's pool queue, here. */
async function giveFallValor(holder, stamp) {
  if (!valorPool(holder) || valorWithheld({ chosen: chosenStands(holder) })) return 0;
  const { poolWrite } = await import("../documents/pool-writes.mjs");
  return poolWrite(holder, async () => {
    const had = holder.getFlag?.(SCOPE, FALL_STAMPS_FLAG) ?? [];
    const stamps = Array.isArray(had) ? had.filter(s => typeof s === "string") : [];
    if (stamps.includes(stamp)) return 0;
    const pool = valorPool(holder);
    if (!pool) return 0;
    const before = Math.max(0, int(pool.value));
    const after = Math.min(Math.max(int(pool.max), before), before + valorFromTrigger({ trigger: "allyDown" }));
    await holder.setFlag(SCOPE, FALL_STAMPS_FLAG, [...stamps, stamp].slice(-FALL_STAMPS_KEPT));
    if (after > before) await holder.writePoolsNow([{ itemId: pool.itemId, kind: "momentum", value: after }], {}, { valorGain: "allyDown" });
    return Math.max(0, int(valorPool(holder)?.value) - before);
  });
}

/**
 * The death watch's door: every Soulwarden within 30 feet of an ally that drops to 0 gains its 2 Valor - a character
 * off `onCharacterDown`, a creature the GM runs off `onDeath`'s `healthFell` (FIX-2, the R1 review's minor: the page
 * says *an ally*; `rules/soulwarden-features.mjs#allyFallGivesValor`).
 */
async function fallOnTheWatch(event = {}) {
  const fallen = event.actor ?? null;
  if (!fallen || !isActiveGM()) return;
  const { rows } = await soulwardensNear(fallen);
  for (const row of rows) {
    // 04's Wide Claim: *and so does the 2 Valor that **Valor** gives you when an ally drops to 0 Health* (agent SW-B).
    if (!allyFallGivesValor({ type: fallen.type, self: row.self, friendly: row.friendly, distance: row.distance, reach: stayTalentsOf(row.holder).allyDownFeet })) continue;
    await allyDownValor(row.holder, fallen);
  }
}

/* ------------------------------------------------------------------ */
/*  Worthy Foe                                                          */
/* ------------------------------------------------------------------ */

/** The death watch's door: a Worthy Foe that drops to 0 Health is no longer anybody's (*until it drops to 0 Health*). */
async function foeDown(event = {}) {
  const fallen = event.actor ?? null;
  if (!fallen || !isActiveGM()) return;
  const tokenIds = [fallen.token?.id, ...(fallen.getActiveTokens?.(false, true) ?? []).map(tk => tk.id)].filter(Boolean);
  const read = { tokenIds, actorId: fallen.id, after: typeof event.after === "number" ? event.after : (fallen.system?.health?.value ?? null), died: event.died === true };
  for (const actor of game.actors ?? []) {
    if (actor.type !== "character") continue;
    const flag = actor.getFlag?.(SCOPE, WORTHY_FOE_FLAG) ?? null;
    if (!flag || !foeDropped(flag, read)) continue;
    await actor.update({ [`flags.${SCOPE}.${WORTHY_FOE_FLAG}`]: foundry.data.operators.ForcedDeletion.create() });
    // 04's Valor Rewarded (*When your **Worthy Foe** drops to 0 Health, gain 1 Valor per rank*; agent SW-B).
    if (read.died || (typeof read.after === "number" && read.after <= 0)) await (await import("./soulwarden-talents.mjs")).valorRewardedFor(actor);
  }
}

/** The fight's end ends every Worthy Foe its characters held (*or the encounter ends*), and the fight's free flight. */
async function foeFightOver(combat) {
  if (!isActiveGM()) return;
  const seen = new Set();
  for (const c of combat?.combatants ?? []) {
    const actor = c.actor;
    if (!actor || actor.type !== "character" || seen.has(actor.uuid)) continue;
    seen.add(actor.uuid);
    if (!actor.getFlag?.(SCOPE, WORTHY_FOE_FLAG)) continue;
    await actor.update({ [`flags.${SCOPE}.${WORTHY_FOE_FLAG}`]: foundry.data.operators.ForcedDeletion.create() });
  }
}

/* ------------------------------------------------------------------ */
/*  A Use, judged and landed                                            */
/* ------------------------------------------------------------------ */

/** A refusal said in words, and null. */
function refuse(key, params = {}) {
  ui.notifications?.warn(t(key, params));
  return null;
}

/**
 * **WHAT A SOULWARDEN'S USE NEEDS, ASKED BEFORE ANYTHING IS PAID** (D-768's order). Null refuses it in words.
 *
 * @param {{actor: Actor, item: Item, onUse?: object, list?: Array}} o
 * @returns {Promise<object|null>}  the plan `landSoulwardenUse` lands
 */
export async function judgeSoulwardenUse({ actor, item, onUse = {}, list = [], rank = 1 } = {}) {
  const sw = onUse?.sw ?? {};
  const name = item?.name ?? "";
  // 04's Soulwarden talents that grant a Use (agent SW-B): Shieldmate Oath's naming, Call to Combat, Eyir's Shield and
  // Wings Unfurled's descent (`effects/soulwarden-talents.mjs`).
  if (sw.talent) return (await import("./soulwarden-talents.mjs")).judgeSwTalentUse({ actor, item, sw, list, rank });
  if (sw.foe) return judgeFoe(actor, item, list);
  if (sw.wings) return judgeWings(actor, item);
  if (sw.thunderfall) return judgeThunderfall(actor, item, list);
  if (sw.chosen) {
    const refusal = chosenRefusal({ valor: valorHeld(actor), stands: chosenStands(actor) });
    if (refusal) return refuse(refusal, { name, feature: name, cost: EYIRS_CHOSEN.min, held: valorHeld(actor) });
    return { key: "chosen" };
  }
  return refuse("AZEROTH.Soulwarden.Refuse.Unknown", { name });
}

/** **WORTHY FOE**, judged: one creature, never the Soulwarden, once a turn in a fight. */
async function judgeFoe(actor, item, list) {
  const { targetActorOf } = await import("../dice/annotate.mjs");
  const named = (list ?? []).map(x => ({ x, actor: targetActorOf(x) })).filter(r => r.actor);
  const { mark, inFight } = turnMarkFor(actor, WORTHY_FOE_TURN_MARK);
  const self = named.length === 1 && named[0].actor.uuid === actor.uuid;
  const refusal = worthyFoeRefusal({ named: named.length, self, inFight, turnMarkFree: Boolean(mark) });
  if (refusal) return refuse(refusal, { name: actor.name, feature: item?.name ?? "" });
  const one = named[0];
  const target = cleanMark({ tokenId: one.x?.tokenId ?? null, sceneId: one.x?.sceneId ?? null, actorId: one.x?.actorId ?? one.actor.id, name: one.x?.name ?? one.actor.name });
  return { key: "foe", target, mark };
}

/**
 * **EYIR'S WINGS**, judged: the price (*the first time each fight ... out of a fight once per Short Rest*), the
 * token, the space picked on the board (*to a space you can see*), the feet through the air and no wall across it -
 * every refusal before the Half-Action the Move is.
 */
async function judgeWings(actor, item) {
  const token = boardToken(actor);
  const doc = token?.document ?? null;
  const state = actor.getFlag?.(SCOPE, WINGS_FLAG) ?? {};
  const fight = fightOf(actor);
  // The talents on the wings (agent SW-B): Long Wings, Sky-Born and Rise on Wings on the reach, Updraft's free uses,
  // Wings Unfurled's price, Rise on Wings' take-off while Prone, Hang on the Wind's height and Bear Aloft's carry.
  const wt = wingsWithTalents(swRanks(actor, SW_FEATURES.eyirsWings), { base: EYIRS_WINGS.feet, slowed: actor.statuses?.has?.("slowed") === true, freePerFight: EYIRS_WINGS.freePerFight });
  const price = wingsPrice({
    inFight: Boolean(fight), fightFreeUsed: fight && state.combatId === fight.id ? int(state.fightFree) : 0,
    restFreeUsed: int(state.restFree), chosen: chosenStands(actor), freePerFight: wt.freePerFight, noCost: wt.noCost
  });
  const prone = actor.statuses?.has?.("prone") === true;
  const reach = wt.reach;
  const before = wingsRefusal({ token: Boolean(doc), prone, whileProne: wt.whileProne, valor: valorHeld(actor), cost: price.cost, reach });
  if (before) return refuse(before, { name: actor.name, feature: item?.name ?? "", cost: price.cost, held: valorHeld(actor), feet: reach });
  const { pickPoint } = await import("../canvas/place.mjs");
  const point = await pickPoint({ hint: t("AZEROTH.Soulwarden.Wings.Pick", { name: actor.name, feet: reach }), sceneId: doc.parent?.id ?? null });
  if (!point) return null;
  const talents = await import("./soulwarden-talents.mjs");
  const hangHeight = await talents.pickHeight(actor, wt.hangCap);
  if (hangHeight === null) return null;
  const route = flightRoute(doc, point, { hangHeight, hangCap: wt.hangCap });
  const refusal = wingsRefusal({ token: true, prone, whileProne: wt.whileProne, valor: valorHeld(actor), cost: price.cost, feet: route.feet, reach, wall: route.wall });
  if (refusal) return refuse(refusal, { name: actor.name, feature: item?.name ?? "", cost: price.cost, held: valorHeld(actor), feet: reach, flown: route.feet });
  const carry = await talents.pickCarried(actor, wt.carry);
  if (carry === null) return null;
  return {
    key: "wings", price, route, reach, wt: { standsOnTakeOff: wt.standsOnTakeOff, wingbeat: wt.wingbeat, hangCap: wt.hangCap }, carry,
    // The Half-Action the Move is, given back where the flight does not arrive (`wingsSettle`).
    half: item?.system?.action === "half"
  };
}

/**
 * **THE FLIGHT'S ROUTE**: the top-left the token lands at, its ground feet measured footprint to footprint
 * (`canvas/footprints.mjs#feetApart` at the landing), the height climbed, and whether a wall stands across the line.
 */
export function flightRoute(doc, point, { hangHeight = 0, hangCap = 0 } = {}) {
  const scene = doc.parent;
  const size = scene?.grid?.type === CONST.GRID_TYPES?.GRIDLESS ? 0 : (scene?.grid?.size ?? 100);
  const to = topLeftFor({ point, width: doc.width, height: doc.height, size });
  const startElevation = Number(doc.elevation ?? 0) || 0;
  const endElevation = landingElevation({ ground: GROUND_ELEVATION, hangHeight, hangCap });
  const ground = feetApart(doc, doc, { to: { x: to.x, y: to.y, elevation: startElevation } }) ?? 0;
  const feet = flightFeet({ ground, startElevation, endElevation });
  let wall = false;
  try {
    const w = (doc.width ?? 1) * (scene?.grid?.size ?? 100) / 2;
    const h = (doc.height ?? 1) * (scene?.grid?.size ?? 100) / 2;
    const backend = CONFIG.Canvas?.polygonBackends?.move ?? null;
    wall = Boolean(backend?.testCollision?.({ x: doc.x + w, y: doc.y + h }, { x: to.x + w, y: to.y + h }, { type: "move", mode: "any" }));
  } catch {
    wall = false;
  }
  return { x: to.x, y: to.y, startElevation, endElevation, peak: flightPeak({ startElevation, endElevation }), ground, feet, wall };
}

/** **THUNDERFALL**, judged: a landing with Eyir's Wings this turn, once a turn, 4 Valor; the enemies within 10 feet. */
async function judgeThunderfall(actor, item, list) {
  const flight = actor.getFlag?.(SCOPE, WINGS_FLAG)?.last ?? null;
  const landed = Boolean(flight && flight.turnKey === turnKeyNow(actor) && flight.landed === true);
  const { mark } = turnMarkFor(actor, THUNDERFALL.mark);
  const inFight = Boolean(fightOf(actor));
  const refusal = thunderfallRefusal({ landed, turnMarkFree: !inFight || Boolean(mark), valor: valorHeld(actor) });
  if (refusal) return refuse(refusal, { name: actor.name, feature: item?.name ?? "", cost: THUNDERFALL.cost, held: valorHeld(actor) });
  const enemies = await enemiesWithin(actor, THUNDERFALL.feet);
  list.splice(0, list.length, ...enemies);
  return { key: "thunderfall", mark };
}

/** The enemies within some feet of the Soulwarden, as target snapshots. */
export async function enemiesWithin(actor, feet) {
  const { creaturesWithin } = await import("../canvas/engaged.mjs");
  const { targetSnapshots } = await import("../applications/roll-dialog.mjs");
  const near = creaturesWithin(actor, feet, { who: "enemy" }).map(r => r.token).filter(Boolean);
  return targetSnapshots(near);
}

/**
 * **A SOULWARDEN'S USE, LANDED ONCE ITS BUDGET IS PAID**: the lines its card prints.
 *
 * @returns {Promise<string[]>}
 */
export async function landSoulwardenUse({ actor, item, plan, list = [] } = {}) {
  switch (plan?.key) {
    case "foe": return landFoe(actor, item, plan);
    case "wings": return landWings(actor, item, plan);
    case "thunderfall": return landThunderfall(actor, plan);
    case "chosen": return landChosen(actor, item);
    case "talent": return (await import("./soulwarden-talents.mjs")).landSwTalentUse({ actor, item, plan, list });
    default: return [];
  }
}

/** The Worthy Foe named: the turn's mark claimed, then the flag. */
async function landFoe(actor, item, plan) {
  const { mine } = turnMarkFor(actor, WORTHY_FOE_TURN_MARK);
  if (mine && plan.mark) {
    const marked = await mine.markRoundOnce(plan.mark);
    if (marked?.added !== true) return [t(SW_REFUSALS.turnSpent, { name: actor.name, feature: item?.name ?? "" })];
  }
  await actor.update({ [`flags.${SCOPE}.${WORTHY_FOE_FLAG}`]: plan.target });
  // 04's Weigh the Worthy (*you learn whether it is above or below half its Health, and every Immune and Vulnerable
  // keyword it carries*; agent SW-B): whispered to the Soulwarden's owners and the GM, never on the public card.
  await (await import("./soulwarden-talents.mjs")).weighLine(actor, plan.target);
  return [t("AZEROTH.Soulwarden.Foe.Named", { name: actor.name, target: plan.target.name })];
}

/**
 * **THE FLIGHT**: the price (1 Valor, or the free use recorded), then one displacement in three waypoints - up, across,
 * down to where it lands - so core meters nothing, D-757's ground and D-1412's move-through judge nothing, and no
 * Opportunity Attack is offered; then the turn's flight recorded for **Stormfall** and **Thunderfall**.
 */
async function landWings(actor, item, plan) {
  const lines = [];
  const fight = fightOf(actor);
  const state = foundry.utils.deepClone(actor.getFlag?.(SCOPE, WINGS_FLAG) ?? {});
  if (plan.price.cost > 0) {
    const { adjustPool } = await import("../documents/pool-writes.mjs");
    const paid = await adjustPool(actor, { kind: "momentum", name: VALOR }, -plan.price.cost, { need: true });
    if (!paid.ok) return [t(SW_REFUSALS.short, { name: actor.name, feature: item?.name ?? "", cost: plan.price.cost, held: valorHeld(actor) })];
  }
  const doc = boardToken(actor)?.document ?? null;
  // The talents before the take-off and after the landing (agent SW-B): Rise on Wings' stand and Wingbeat's enemies at
  // the take-off point; Bear Aloft's carried allies, Wingbeat's card and Hang on the Wind's aloft after.
  const swt = await import("./soulwarden-talents.mjs");
  const pre = await swt.swBeforeFlight({ actor, plan });
  // **WHERE IT TOOK OFF AND WHERE IT LANDS, TAKEN BEFORE IT FLIES** (door 2; slice SW-D): the Use's card plays the
  // take-off and the landing off this step (`workflows.useFeature` puts it on the card), never off where the token
  // stands once the card arrives.
  const takeOff = doc ? stepRecord({
    sceneId: doc.parent?.id ?? null, tokenId: doc.id, kind: "self", from: { x: doc.x, y: doc.y }, to: { x: plan.route.x, y: plan.route.y },
    width: doc.width ?? 1, height: doc.height ?? 1, sizeX: doc.parent?.grid?.sizeX ?? 100, sizeY: doc.parent?.grid?.sizeY ?? 100
  }) : null;
  const flown = doc ? await flyToken(doc, plan.route) : false;
  if (flown && takeOff) plan.step = takeOff;
  lines.push(...await swt.swAfterFlight({ actor, plan, flown, pre }));
  // **THE PRICE, SETTLED ON WHAT THE FLIGHT DID** (FIX-2, the R2 review's m6; `rules/soulwarden-features.mjs
  // #wingsSettle`): a free use counts only once the token has flown; a flight that did not arrive gives back its Valor
  // and the Half-Action the Move was.
  const settle = wingsSettle({ flown, cost: plan.price.cost, free: plan.price.free });
  if (settle.countFree === "fight") {
    state.combatId = fight?.id ?? null;
    state.fightFree = (state.combatId === fight?.id ? int(state.fightFree) : 0) + 1;
  } else if (settle.countFree === "rest") {
    state.restFree = int(state.restFree) + 1;
  }
  let gaveBack = false;
  if (settle.refund > 0) {
    const { adjustPool } = await import("../documents/pool-writes.mjs");
    const back = await adjustPool(actor, { kind: "momentum", name: VALOR }, settle.refund, { options: { valorGain: "refund" } });
    gaveBack = int(back?.after) > int(back?.before);
  }
  if (settle.halfBack && plan.half === true) {
    const mine = fight?.started ? (fight.getCombatantsByActor?.(actor)?.[0] ?? null) : null;
    if (mine?.isOwner) {
      await mine.grantHalfActions(1);
      gaveBack = true;
    }
  }
  const turnKey = turnKeyNow(actor);
  state.last = { turnKey, feet: flown ? plan.route.feet : 0, landed: flown && plan.route.endElevation <= GROUND_ELEVATION };
  await actor.setFlag(SCOPE, WINGS_FLAG, state);
  lines.push(t(flown ? "AZEROTH.Soulwarden.Wings.Flown" : (gaveBack ? "AZEROTH.Soulwarden.Wings.NotFlownBack" : "AZEROTH.Soulwarden.Wings.NotFlown"), {
    name: actor.name, feet: plan.route.feet,
    paid: plan.price.cost > 0 ? t("AZEROTH.Soulwarden.Wings.Paid", { n: plan.price.cost }) : t(`AZEROTH.Soulwarden.Wings.Free.${plan.price.free ?? "fight"}`)
  }));
  if (flown && plan.route.feet >= STORMFALL.minFeet && holdsFeature(actor, SW_FEATURES.stormfall)) lines.push(t("AZEROTH.Soulwarden.Stormfall.Ready", { name: actor.name, n: tierOf(actor) }));
  return lines;
}

/** A token flown along its route as one displacement: up, across, down. Answers whether it arrived. */
export async function flyToken(doc, route) {
  try {
    const done = await doc.move([
      { elevation: route.peak, action: "displace" },
      { x: route.x, y: route.y, action: "displace" },
      { elevation: route.endElevation, action: "displace" }
    ]);
    return done !== false;
  } catch (err) {
    console.warn("azeroth-rpg | the Soulwarden's flight", err);
    return false;
  }
}

/** Thunderfall's turn mark claimed; the card's own damage and Resist rows do the rest. */
async function landThunderfall(actor, plan) {
  const { mine } = turnMarkFor(actor, THUNDERFALL.mark);
  if (mine && plan.mark) await mine.markRoundOnce(plan.mark);
  return [t("AZEROTH.Soulwarden.Thunderfall.Line", { name: actor.name, n: tierOf(actor) })];
}

/**
 * **EYIR'S CHOSEN** (*spend all your Valor, at least 1. For 1 round for each Valor you spent, you have a flying Speed of
 * 120 feet ... you add 2 to your Damage Rating*): every Valor off as one delta, then the carrier for the rounds it
 * bought (`durations.mjs#roundsOrClock`), its flying Speed a stored base (`initial`) and its Damage Rating on the
 * attack lane every blow reads. Its end lands the Soulwarden (`registerSoulwardenFeatures`).
 */
async function landChosen(actor, item) {
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const paid = await adjustPool(actor, { kind: "momentum", name: VALOR }, 0, { empty: true });
  const spent = Math.max(0, int(paid?.before) - int(paid?.after));
  if (spent < EYIRS_CHOSEN.min) return [t(SW_REFUSALS.noValor, { name: actor.name, feature: item?.name ?? "" })];
  const rounds = chosenRounds(spent);
  const { roundsOrClock } = await import("./durations.mjs");
  await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: item?.name ?? SW_FEATURES.chosen, img: item?.img ?? "icons/svg/wing.svg", origin: actor.uuid,
    description: `<p>${esc(t("AZEROTH.Soulwarden.Chosen.EffectText", { feet: EYIRS_CHOSEN.flyingSpeed, n: EYIRS_CHOSEN.damageRating }))}</p>`,
    showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS,
    system: { changes: [
      { key: "system.flyingSpeed", type: "override", value: String(EYIRS_CHOSEN.flyingSpeed), phase: "initial" },
      { key: "system.damageBonus.attack.all", type: "add", value: String(EYIRS_CHOSEN.damageRating), phase: "initial" }
    ] },
    ...(roundsOrClock(actor, rounds) ?? {}),
    flags: { [SCOPE]: { [CHOSEN_FLAG]: { by: actor.uuid, rounds, spent } } }
  }]);
  return [t("AZEROTH.Soulwarden.Chosen.Line", { name: actor.name, n: spent, rounds })];
}

/**
 * **AFTER THE CARD**: a landing with Eyir's Wings offers **Thunderfall** where it may be spent (*Once a turn, when you
 * land ... you may spend 4 Valor*), asked of the Soulwarden's own client and used through `useFeature`'s own door,
 * which judges it again, pays it and posts its card.
 */
export async function afterSoulwardenCard({ actor, plan } = {}) {
  if (plan?.key !== "wings" || !holdsFeature(actor, SW_FEATURES.thunderfall)) return;
  const flight = actor.getFlag?.(SCOPE, WINGS_FLAG)?.last ?? null;
  if (!flight?.landed) return;
  const { mark } = turnMarkFor(actor, THUNDERFALL.mark);
  if (thunderfallRefusal({ landed: true, turnMarkFree: !fightOf(actor) || Boolean(mark), valor: valorHeld(actor) })) return;
  const { confirmHere } = await import("./blow-doors.mjs");
  const yes = await confirmHere(actor, { title: SW_FEATURES.thunderfall, text: esc(t("AZEROTH.Soulwarden.Thunderfall.Ask", { name: actor.name, cost: THUNDERFALL.cost, held: valorHeld(actor) })) });
  if (!yes) return;
  const item = featureItem(actor, SW_FEATURES.thunderfall);
  if (item) await game.system.azeroth.workflows.useFeature({ actor, item, targets: [] });
}

/* ------------------------------------------------------------------ */
/*  On the attack door                                                  */
/* ------------------------------------------------------------------ */

/**
 * **MEASURE OF THE WORTHY, A ROW A TARGET** (*Your weapon attacks against your **Worthy Foe** ignore 1 Armor Point and
 * 1 Ward*): read once by `rollTest` and laid on each target's own resolution. Null where the feature is not held.
 */
export function soulwardenBlow(actor, { list = [], weaponAttack = true } = {}) {
  if (!isSoulwarden(actor) || !holdsFeature(actor, SW_FEATURES.measure)) return null;
  const rows = (list ?? []).map(target => {
    const row = measureFor({ held: true, weaponAttack, againstFoe: againstWorthyFoe(actor, target) });
    return row ? { ...row, wardBySchool: map => wardLessMeasure(map, row) } : null;
  });
  return rows.length ? rows : [null];
}

/**
 * **WHAT THE SOULWARDEN'S WEAPON ATTACK ADDS ON A HIT** (fired rows of their own type, D-777): **Judgment of Valor**
 * where its line was paid (*extra Holy damage equal to your Wisdom modifier, at least 1*), and **Stormfall** on the
 * turn's first weapon attack after a flight of 10 feet or more (*extra Nature damage equal to your tier*), spent by
 * that first attack hit or miss.
 */
export async function soulwardenOnHit({ actor, hit = false, riderRows = [], list = [], weaponAttack = true, weaponId = null, strike = null } = {}) {
  const fired = [];
  if (!isSoulwarden(actor) || !weaponAttack) return fired;
  const first = list?.[0]?.name ?? "";
  const judged = (riderRows ?? []).find(p => p.identifier === JUDGMENT_OF_VALOR.identifier) ?? null;
  if (judged && hit) {
    // 04's Searing Verdict: *1 more Holy damage per rank* (agent SW-B).
    const n = judgmentDamage(actor.system?.abilities?.wis?.mod ?? 0) + searingMore(swRanks(actor, SW_FEATURES.judgment)["searing-verdict"] ?? 0);
    fired.push({ key: "rider", name: SW_FEATURES.judgment, text: t("AZEROTH.Soulwarden.Judgment.Damage", { n, target: first }), extraDamage: n, extraType: JUDGMENT_OF_VALOR.type });
  }
  if (holdsFeature(actor, SW_FEATURES.stormfall)) {
    const state = actor.getFlag?.(SCOPE, WINGS_FLAG) ?? {};
    const turnKey = turnKeyNow(actor);
    const flight = state.last ?? null;
    const spent = state.stormfallSpent === turnKey;
    if (stormfallDue({ flight, turnKey, spent }) && actor.isOwner) {
      await actor.setFlag(SCOPE, WINGS_FLAG, { ...state, stormfallSpent: turnKey });
      // 04's Thunderous Dive: *1 more Nature damage per rank* (agent SW-B).
      const n = stormfallDamage({ flight, turnKey, spent: false, weaponAttack, hit, tier: tierOf(actor), more: thunderousMore(swRanks(actor, SW_FEATURES.stormfall)["thunderous-dive"] ?? 0) });
      if (n > 0) fired.push({ key: "feature", name: SW_FEATURES.stormfall, text: t("AZEROTH.Soulwarden.Stormfall.Damage", { n, target: first }), extraDamage: n, extraType: STORMFALL.type, animKey: STORMFALL_KEY });
      // 04's Charged Descent: the struck creature's Body Test and the Nature around it (agent SW-B).
      if (n > 0) fired.push(...await (await import("./soulwarden-talents.mjs")).swStormfallHit({ actor, list }));
    }
  }
  // The talents on a weapon hit (agent SW-B): Stormspear, Reclaimer and Searing Verdict's mark.
  fired.push(...await (await import("./soulwarden-talents.mjs")).swTalentsOnHit({ actor, hit, list, weaponId, strike, judged: Boolean(judged) }));
  return fired;
}

/* ------------------------------------------------------------------ */
/*  Take the Blow                                                       */
/* ------------------------------------------------------------------ */

/** **TAKE THE BLOW**'s row for D-777's move door, where the striker is the holder's Worthy Foe. */
export function takeTheBlowFor(holder, by, target = null, distance = null) {
  if (!isSoulwarden(holder) || !by || !holdsFeature(holder, SW_FEATURES.takeTheBlow)) return null;
  const foe = Boolean(takeTheBlowRow({ held: true, foe: holder.getFlag?.(SCOPE, WORTHY_FOE_FLAG) ?? null, by: snapOf(by) }));
  // The talents on Take the Blow (agent SW-B): Shieldmate Oath's Shieldmate from any creature (10 feet at rank 2),
  // Shield on Wings' 30 feet and its 1 Valor past 5, and Rooted Stand's first a round with no Reaction.
  const ranks = swRanks(holder, SW_FEATURES.takeTheBlow);
  const mate = holder.getFlag?.(SCOPE, SHIELDMATE_OATH.flag) ?? null;
  const shieldmate = Boolean(target?.uuid && mate?.uuid === target.uuid);
  const onWings = (ranks["shield-on-wings"] ?? 0) > 0;
  const feet = takeTheBlowReach({ foe, shieldmate, oathRank: ranks["shieldmate-oath"] ?? 0, onWings });
  if (feet === null) return null;
  const fly = shieldOnWingsCost({ onWings, distance });
  const melded = Boolean(holder.shape && meldsGear(holder.shape.kind));
  const rooted = (ranks["rooted-stand"] ?? 0) > 0 && carriesShield(holder.items ?? [], { melded }) && roundMarkFor(holder, ROOTED_STAND.mark).free;
  return {
    kind: "takeTheBlow", name: SW_FEATURES.takeTheBlow, feet, cost: fly > 0 ? { pool: VALOR, amount: fly } : null, regross: true,
    ...(fly > 0 ? { flyBeside: true } : {}), ...(rooted ? { freeReaction: true } : {})
  };
}

/* ------------------------------------------------------------------ */
/*  Stay the Fall and Claimed                                           */
/* ------------------------------------------------------------------ */

/** The creatures a Soulwarden holds Claimed now, each with its flag: world characters, then unlinked tokens' actors. */
function claimedHeldBy(holder) {
  const out = [];
  for (const actor of game.actors ?? []) {
    if (actor.type !== "character") continue;
    const flag = claimedOfActor(actor);
    if (flag?.by === holder.uuid) out.push({ actor, flag });
  }
  for (const scene of game.scenes ?? []) {
    for (const doc of scene.tokens ?? []) {
      if (doc.actorLink || !doc.actor) continue;
      const flag = claimedOfActor(doc.actor);
      if (flag?.by === holder.uuid) out.push({ actor: doc.actor, flag });
    }
  }
  return out;
}

/**
 * The facts **Stay the Fall** is judged on, for one holder and one fall. *You hold one Claimed creature at a time* is
 * `holdsClaimed`, two with Second Claim's rank (agent SW-B; `stayWithTalents`' `holds`).
 */
function stayFacts(holder, target, distance, mode = "fightOn") {
  const halls = holdsFeature(holder, SW_FEATURES.halls);
  const people = target.raceItem?.system?.identifier ?? target.raceItem?.name ?? null;
  // The talents on Stay the Fall (agent SW-B): Wide Claim's reach, Keeper of the Threshold's price, Second Claim's
  // two held and its free Reaction once a round.
  const st = stayWithTalents(swRanks(holder, SW_FEATURES.stayTheFall), {
    reach: stayReach({ halls }), allyDownFeet: VALOR_ALLY_DOWN_FEET, cost: stayCost({ chosen: chosenStands(holder) }), borneFeet: STAY_THE_FALL.borneFeet, tier: tierOf(holder)
  });
  return {
    self: holder.uuid === target.uuid, holderUp: (holder.system?.health?.value ?? 0) > 0, friendly: true,
    after: target.system?.health?.value ?? 0, undead: target.system?.undead === true, people, distance,
    reach: st.reach, valor: valorHeld(holder), cost: st.cost,
    reactionLeft: game.system.azeroth.workflows.turnBudgetRefusal(holder, "reaction") === null
      || (st.freeReaction && roundMarkFor(holder, SECOND_CLAIM.mark).free),
    claimedSince: holder.getFlag?.(SCOPE, CLAIMED_SINCE_FLAG) ?? [], targetKey: target.uuid,
    holdsClaimed: claimedHeldBy(holder).length >= st.holds, mode
  };
}

/**
 * **STAY THE FALL, IN THE BLOW** (*when an ally you can see within 30 feet of you drops to 0 Health*): called by
 * `AzerothActor#_struckBy` at the drop, before the Prone and the Critical Injury. Every Soulwarden on the creature's
 * scene within 30 feet gains its fall's 2 Valor first (*You gain the 2 Valor ... before you choose*); then each that
 * could answer is asked in turn by name, and the first that answers lays what it chose here, on the client that wrote
 * the blow. A tick, a fall from Health lost and a creature that is no character are not offered (MY READING: the box
 * speaks of a fall the ally takes from damage, and Claimed's Death Steps are a character's).
 *
 * @param {Actor} target
 * @param {{location?: string, injuries?: number}} [o]
 * @returns {Promise<{mode: string|null, holder?: Actor}>}
 */
export async function soulwardenFall(target, { location = "body", injuries = 1 } = {}) {
  if (target?.type !== "character" || (target.system?.health?.value ?? 1) > 0) return { mode: null };
  const { rows } = await soulwardensNear(target);
  const others = rows.filter(r => !r.self && r.friendly && typeof r.distance === "number");
  if (!others.length) return { mode: null };
  for (const r of others) if (r.distance <= stayTalentsOf(r.holder).allyDownFeet) await allyDownValor(r.holder, target);
  for (const r of others) {
    if (!holdsFeature(r.holder, SW_FEATURES.stayTheFall)) continue;
    const refusal = stayTheFallRefusal({ ...stayFacts(r.holder, target, r.distance), mode: "borneClear" });
    if (refusal && refusal !== SW_REFUSALS.holdsClaimed) continue;
    const answer = await askHolder(r.holder, SW_FALL_QUERY, { holderUuid: r.holder.uuid, targetUuid: target.uuid, distance: r.distance });
    if (answer?.mode === "fightOn") {
      // 04's Sent Back (*the ally also regains Health equal to twice your tier. Claimed ends at once, and it takes no
      // Critical Injury for that fall*; agent SW-B): no Claimed is laid, the Health is given, and the fall's injury is
      // never rolled, because Fight on was chosen and the injury waited.
      if (answer.sendBack === true) {
        await (await import("./soulwarden-talents.mjs")).sendBack(r.holder, target);
        return { mode: "fightOn", holder: r.holder };
      }
      await layClaimed(target, r.holder, { location, injuries });
      await postFallCard(r.holder, target, "fightOn");
      return { mode: "fightOn", holder: r.holder };
    }
    if (answer?.mode === "borneClear") {
      if (!target.getFlag?.(SCOPE, "stabilized")) await target.setFlag(SCOPE, "stabilized", true);
      await postFallCard(r.holder, target, "borneClear");
      return { mode: "borneClear", holder: r.holder };
    }
  }
  return { mode: null };
}

/** Ask a holder through a query on whoever answers for it, or here where this user does. */
async function askHolder(holder, query, payload) {
  const who = await answererFor(holder);
  if (!who) return { mode: null, reason: "nobody" };
  const handler = query === SW_HALLS_QUERY ? hallsQueryHandler : fallQueryHandler;
  if (who.id === game.user.id) return handler(payload, { user: game.user });
  try {
    return await who.query(query, payload, { timeout: ASK_MS });
  } catch (err) {
    ui.notifications?.warn(t("AZEROTH.BlowDoor.NoAnswer", { name: holder.name, reason: err.message }));
    return { mode: null, reason: "error" };
  }
}

/** The fall's card: who claimed whom, and how. */
async function postFallCard(holder, target, mode) {
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: holder }),
    content: `<p class="azeroth-drain">${esc(t(`AZEROTH.Soulwarden.Stay.${mode === "fightOn" ? "FightOn" : "BorneClear"}`, { holder: holder.name, name: target.name }))}</p>`,
    flags: { [SCOPE]: { kind: "stayTheFall", mode, holderUuid: holder.uuid, targetUuid: target.uuid } }
  });
}

/**
 * **CLAIMED, LAID** (*The ally is **Claimed** until the end of its next turn*): one effect, no status, no change but
 * Valiant End's Damage Rating where the Soulwarden holds it, the
 * Soulwarden and the fall's waiting injuries on its flag; spanned to the ally's next turn's end, or a round of the
 * world's clock out of a fight (D-778).
 */
export async function layClaimed(target, holder, { location = "body", injuries = 1 } = {}) {
  const { untilEndOfNextTurnOrRound } = await import("./durations.mjs");
  // 04's Valiant End (*adds 1 to its Damage Rating per rank, to no more than your tier*) and Soul's Reprieve (*stays
  // Claimed 1 round longer per rank*; agent SW-B): a change on the carrier, and its span lengthened by whole rounds.
  const st = stayTalentsOf(holder);
  const span = foundry.utils.deepClone(untilEndOfNextTurnOrRound(target) ?? {});
  const more = Math.max(0, int(st.rounds) - 1);
  if (more > 0 && span.duration) span.duration.value = (Number(span.duration.value) || 0) + (span.duration.units === "seconds" ? more * 6 : more);
  const [made] = await target.createEmbeddedDocuments("ActiveEffect", [{
    name: t("AZEROTH.Soulwarden.Claimed.Name"), img: "icons/svg/angel.svg", origin: holder.uuid,
    description: `<p>${esc(t("AZEROTH.Soulwarden.Claimed.EffectText", { holder: holder.name }))}</p>`,
    showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS,
    system: { changes: st.damage > 0 ? [{ key: "system.damageBonus.attack.all", type: "add", value: String(st.damage), phase: "initial" }] : [] },
    ...span,
    flags: { [SCOPE]: { [CLAIMED_FLAG]: { by: holder.uuid, waiting: Math.max(0, int(injuries)), location } } }
  }]);
  return made ?? null;
}

/** **CLAIMED ENDED BY A DOOR** (`healed`: *When it regains Health, Claimed ends*; `died`: the third Death Step). */
export async function endClaimed(actor, how = "healed") {
  const carriers = [...(actor?.effects ?? [])].filter(e => e.flags?.[SCOPE]?.[CLAIMED_FLAG]);
  if (!carriers.length) return false;
  await actor.deleteEmbeddedDocuments("ActiveEffect", carriers.map(e => e.id), { [CLAIMED_END_OPTION]: how });
  return true;
}

/**
 * **CLAIMED ENDING ANY OTHER WAY** (*it falls. It takes the Critical Injury that was waiting and is **Dying**, with the
 * Death Steps it holds*): on the client that deleted the carrier - its span's end, a hand, a rest - read through
 * `claimedEnded`. Dying needs no write: a character at 0 with no carrier and no stabilized mark is Dying.
 */
async function claimedGone(effect, options = {}, userId = null) {
  const flag = effect?.flags?.[SCOPE]?.[CLAIMED_FLAG] ?? null;
  if (!flag || userId !== game.user?.id) return;
  const actor = effect.parent;
  if (actor?.documentName !== "Actor") return;
  const out = claimedEnded({
    how: options?.[CLAIMED_END_OPTION] ?? null, health: actor.system?.health?.value ?? 0, steps: actor.system?.deathSteps ?? 0,
    limit: actor.system?.deathStepLimit ?? AZEROTH.DEATH_STEPS, waiting: flag.waiting
  });
  if (out.prone && !actor.statuses?.has?.("prone")) await actor.toggleStatusEffect("prone", { active: true });
  // 04's Borne Gently (*When **Claimed** ends and the creature falls, it is stabilized as well. At rank 2 it rolls its
  // Critical Injury twice and takes the lower roll*; agent SW-B), read off the Soulwarden who claimed it.
  const holder = flag.by ? fromUuidSync(flag.by) : null;
  const st = holder?.documentName === "Actor" ? stayTalentsOf(holder) : null;
  if (out.dying && st?.stabilizes && !actor.getFlag?.(SCOPE, "stabilized")) await actor.setFlag(SCOPE, "stabilized", true);
  for (let i = 0; i < out.injuries; i++) {
    try {
      await game.system.azeroth.workflows.rollCriticalInjury({ actor, location: flag.location ?? "body", twiceLower: st?.lowerInjury === true ? "Borne Gently" : null });
    } catch (err) {
      ui.notifications?.warn(t("AZEROTH.Soulwarden.Claimed.InjuryFailed", { name: actor.name }));
      console.warn("azeroth-rpg | Claimed's waiting critical injury", err);
    }
  }
  if (out.dying) {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<p class="azeroth-drain">${esc(t("AZEROTH.Soulwarden.Claimed.Ended", { name: actor.name, n: out.injuries }))}</p>`,
      flags: { [SCOPE]: { kind: "claimedEnded", targetUuid: actor.uuid } }
    });
  }
}

/**
 * **A DEATH STEP ON A CLAIMED CREATURE** (*Each attack that damages it gives it one Death Step ... At three Death Steps
 * it dies*): the damage door's own step, then Claimed ends quietly where the step was the last.
 */
export async function claimedStruck(actor, { attack = false, amount = 0 } = {}) {
  const { claimedBlow } = await import("../rules/claimed.mjs");
  const limit = actor.system?.deathStepLimit ?? AZEROTH.DEATH_STEPS;
  const read = claimedBlow({ attack, damage: amount, steps: actor.system?.deathSteps ?? 0, limit });
  if (!read.step) return false;
  await actor.takeDeathStep();
  if (int(actor.system?.deathSteps) >= limit) await endClaimed(actor, "died");
  return true;
}

/**
 * **STAY THE FALL ON THE SOULWARDEN'S OWN CLIENT**: judged, the choice asked, judged again for the choice, then the
 * Reaction, the Valor and the creature's mark - D-768's order. A Borne clear's flight is picked and made after the
 * answer, through the GM where this client does not own the creature.
 */
export async function fallQueryHandler(payload = {}, { user = null } = {}) {
  const holder = payload.holderUuid ? await fromUuid(payload.holderUuid) : null;
  const target = payload.targetUuid ? await fromUuid(payload.targetUuid) : null;
  if (holder?.documentName !== "Actor" || target?.documentName !== "Actor") throw new Error(t("AZEROTH.Card.TargetGone"));
  if (!holder.isOwner) throw new Error(t("AZEROTH.Reaction.Refuse.NotYours", { name: holder.name }));
  // The answer's whole time - the choice and Borne clear's space both - ends before the asker stops waiting (ASK_MS).
  const deadline = Date.now() + ANSWER_MS;
  const distance = typeof payload.distance === "number" ? payload.distance : null;
  const judgeFor = mode => stayTheFallRefusal(stayFacts(holder, target, distance, mode));
  const fightOn = judgeFor("fightOn");
  const borne = judgeFor("borneClear");
  if (fightOn && borne) return { mode: null, reason: borne };
  const swt = await import("./soulwarden-talents.mjs");
  const sentBack = swt.sentBackOpen(holder);
  const picked = await chooseStay(holder, target, { fightOn, borne, sentBack, deadline });
  const sendBack = picked === "sendBack";
  const mode = sendBack ? "fightOn" : picked;
  if (!mode) return { mode: null, reason: "declined" };
  const again = judgeFor(mode);
  if (again) {
    ui.notifications?.warn(t(again, { name: holder.name, feature: SW_FEATURES.stayTheFall, target: target.name, cost: stayFacts(holder, target, distance, mode).cost, held: valorHeld(holder) }));
    return { mode: null, reason: again };
  }
  // **BORNE CLEAR'S SPACE, PICKED AND JUDGED BEFORE ANYTHING IS PAID** (FIX-2, the R2 review's m4;
  // `rules/soulwarden-features.mjs#borneClearRefusal`): a pick put away, run out of time, past the reach or across a
  // wall refuses Borne clear in words with the Reaction and the Valor still held.
  let point = null;
  if (mode === "borneClear") {
    const borneFeet = stayTalentsOf(holder).borneFeet;
    // MY READING: an ally with no token on the board is stabilized and carried nowhere (*up to 30 feet*).
    const doc = await ownDoc(target);
    if (doc) {
      point = payload.to ?? await pickBorneSpace(holder, target, borneFeet, deadline);
      const route = point ? flightRoute(doc, point) : null;
      const refusal = borneClearRefusal({ point: Boolean(point), feet: route?.feet ?? null, reach: borneFeet, wall: route?.wall === true });
      if (refusal) {
        ui.notifications?.warn(t(refusal, { name: target.name, feet: borneFeet, flown: route?.feet ?? 0 }));
        return { mode: null, reason: refusal };
      }
    }
    // The judgement again, with nothing awaited between it and the claims that follow.
    const late = judgeFor(mode);
    if (late) {
      ui.notifications?.warn(t(late, { name: holder.name, feature: SW_FEATURES.stayTheFall, target: target.name, cost: stayFacts(holder, target, distance, mode).cost, held: valorHeld(holder) }));
      return { mode: null, reason: late };
    }
  }
  // 04's Second Claim: *Once a round, **Stay the Fall** costs no Reaction* (agent SW-B), claimed before the Reaction.
  const free = await swt.claimSecondClaim(holder);
  if (!free && !(await game.system.azeroth.workflows.spendTurnBudget(holder, STAY_THE_FALL.action))) return { mode: null, reason: "noReaction" };
  // 04's Keeper of the Threshold: *costs 1 Valor less*.
  const price = stayFacts(holder, target, distance, mode).cost;
  if (price > 0) {
    const { adjustPool } = await import("../documents/pool-writes.mjs");
    const paid = await adjustPool(holder, { kind: "momentum", name: VALOR }, -price, { need: true });
    if (!paid.ok) return { mode: null, reason: "short" };
  }
  const since = holder.getFlag?.(SCOPE, CLAIMED_SINCE_FLAG) ?? [];
  await holder.setFlag(SCOPE, CLAIMED_SINCE_FLAG, [...new Set([...(Array.isArray(since) ? since : []), target.uuid])].sort());
  if (mode === "borneClear") bearClear(holder, target, point).catch(err => console.warn("azeroth-rpg | Borne clear", err));
  // 04's Sent Back's once an encounter, struck once it is chosen and paid for.
  if (sendBack && !(await swt.spendSentBack(holder))) return { mode };
  return { mode, ...(sendBack ? { sendBack: true } : {}) };
}

/** The two ways and a no, in one window, each greyed with its reason in words; it closes itself before the asker gives up. */
async function chooseStay(holder, target, { fightOn = null, borne = null, sentBack = false, deadline = null } = {}) {
  const { DialogV2 } = foundry.applications.api;
  const cost = stayFacts(holder, target, null).cost;
  const why = key => (key ? `<p class="azeroth-sw-why">${esc(t(key, { name: holder.name, feature: SW_FEATURES.stayTheFall, target: target.name, cost, held: valorHeld(holder) }))}</p>` : "");
  let dialog = null;
  const answer = DialogV2.wait({
    id: `azeroth-sw-stay-${holder.id}-${foundry.utils.randomID(6)}`,
    classes: ["azeroth", "azeroth-roll-dialog", "azeroth-blow-ask", "azeroth-sw-stay"],
    window: { title: SW_FEATURES.stayTheFall },
    content: `<p>${esc(t("AZEROTH.Soulwarden.Stay.Ask", { holder: holder.name, name: target.name, cost, held: valorHeld(holder) }))}</p>${why(fightOn)}${why(borne)}`,
    buttons: [
      { action: "fightOn", label: t("AZEROTH.Soulwarden.Stay.FightOnButton"), disabled: Boolean(fightOn) },
      { action: "borneClear", label: t("AZEROTH.Soulwarden.Stay.BorneClearButton"), disabled: Boolean(borne) },
      // 04's Sent Back, once an encounter: Fight on with the Health given (agent SW-B).
      ...(sentBack ? [{ action: "sendBack", label: t("AZEROTH.SwTalent.SentBack.Button", { n: sentBackHeal(tierOf(holder)) }), disabled: Boolean(fightOn) }] : []),
      { action: "no", label: t("AZEROTH.Soulwarden.Stay.NoButton"), default: true }
    ],
    rejectClose: false,
    render: (event, d) => { dialog = d; }
  });
  let timer = null;
  const wait = typeof deadline === "number" ? Math.max(0, deadline - Date.now()) : ANSWER_MS;
  const late = new Promise(resolve => { timer = setTimeout(() => resolve("late"), wait); });
  const result = await Promise.race([answer, late]);
  clearTimeout(timer);
  if (result === "late") {
    await dialog?.close?.();
    ui.notifications?.info(t("AZEROTH.BlowDoor.Late", { name: holder.name }));
    return null;
  }
  return result === "fightOn" || result === "borneClear" || result === "sendBack" ? result : null;
}

/**
 * **BORNE CLEAR'S SPACE, PICKED ON THE SOULWARDEN'S CLIENT INSIDE THE ANSWER'S TIME** (FIX-2, the R2 review's m4): the
 * board's one pick (`canvas/place.mjs#pickPoint`), put away through Escape's own path (`cancelPick`) when the time the
 * asker waits runs out. Null where nothing was picked.
 */
async function pickBorneSpace(holder, target, feet, deadline) {
  const doc = await ownDoc(target);
  if (!doc) return null;
  const left = Math.max(0, (typeof deadline === "number" ? deadline : Date.now() + ANSWER_MS) - Date.now());
  if (!(left > 0)) return null;
  const { pickPoint, cancelPick } = await import("../canvas/place.mjs");
  let timer = null;
  const late = new Promise(resolve => {
    timer = setTimeout(() => {
      cancelPick();
      resolve(null);
    }, left);
  });
  const point = await Promise.race([pickPoint({ hint: t("AZEROTH.Soulwarden.Stay.Pick", { name: target.name, feet }), sceneId: doc.parent?.id ?? null }), late]);
  clearTimeout(timer);
  return point ?? null;
}

/**
 * **BORNE CLEAR'S FLIGHT** (*it moves up to 30 feet through the air to a space you can see. The move provokes no
 * Opportunity Attacks*): the space picked on the Soulwarden's client, then a displacement - here where this client
 * owns the creature, else on the active GM's client, judged again there.
 */
export async function bearClear(holder, target, to = null) {
  const doc = await ownDoc(target);
  if (!doc) return false;
  // 04's Ferry the Fallen (*the ally moves 15 feet farther per rank. At rank 2 you may also fly with **Eyir's Wings** to
  // a space beside where it lands*; agent SW-B).
  const st = stayTalentsOf(holder);
  let point = to;
  if (!point) {
    const { pickPoint } = await import("../canvas/place.mjs");
    point = await pickPoint({ hint: t("AZEROTH.Soulwarden.Stay.Pick", { name: target.name, feet: st.borneFeet }), sceneId: doc.parent?.id ?? null });
  }
  if (!point) return false;
  const route = flightRoute(doc, point);
  if (route.feet > st.borneFeet || route.wall) {
    ui.notifications?.warn(t(route.wall ? SW_REFUSALS.wall : SW_REFUSALS.flightTooFar, { name: target.name, feet: st.borneFeet, flown: route.feet }));
    return false;
  }
  const ferry = () => (st.ferryFlies ? import("./soulwarden-talents.mjs").then(m => m.ferryFlight(holder, route, doc)) : Promise.resolve(false));
  if (doc.isOwner) {
    const ok = await flyToken(doc, route);
    if (ok) await ferry();
    return ok;
  }
  const gm = game.users?.activeGM ?? null;
  if (!gm) {
    ui.notifications?.warn(t("AZEROTH.Soulwarden.NoGM", { name: target.name }));
    return false;
  }
  const answer = await gm.query(SW_GM_QUERY, { act: "bear", holderUuid: holder.uuid, tokenUuid: doc.uuid, point }, { timeout: ASK_MS });
  if (answer?.ok === true) await ferry();
  return answer?.ok === true;
}

/* ------------------------------------------------------------------ */
/*  The Halls Can Wait                                                  */
/* ------------------------------------------------------------------ */

/**
 * **THE HALLS CAN WAIT, AT THE THIRD STEP** (*Once in your lifetime, when an ally you can see within 60 feet of you
 * takes its third Death Step, it does not die*): called by `AzerothActor#takeDeathStep` before it writes the third
 * step. Asked of each Soulwarden who could (MY READING: a choice, as every once-in-a-lifetime price is), the first yes
 * writes the ally at 1 Health, every step cleared, Prone, and the Soulwarden's lifetime spent.
 *
 * @returns {Promise<{saved: boolean, holder?: Actor}>}
 */
export async function hallsAtThirdStep(target, { due = () => true } = {}) {
  if (target?.type !== "character") return { saved: false };
  const { rows } = await soulwardensNear(target);
  for (const r of rows) {
    if (!holdsFeature(r.holder, SW_FEATURES.halls)) continue;
    if (hallsRefusal({ used: r.holder.getFlag?.(SCOPE, HALLS_CAN_WAIT.flag) === true, self: r.self, holderUp: (r.holder.system?.health?.value ?? 0) > 0, friendly: r.friendly, distance: r.distance })) continue;
    const answer = await askHolder(r.holder, SW_HALLS_QUERY, { holderUuid: r.holder.uuid, targetUuid: target.uuid, distance: r.distance });
    // **SETTLED ON WHAT THE ANSWER FOUND** (FIX-2, the R2 review's m5 and the R1 review's M3;
    // `rules/soulwarden-features.mjs#hallsSettle`): a yes claimed the lifetime; an ally no longer due its third step
    // when the answer came, or a landing that did not write, gives the lifetime back.
    let settle = hallsSettle({ saidYes: answer?.saved === true, due: due() === true });
    if (settle.giveBack) await giveBackHalls(r.holder, target);
    if (!settle.land) {
      if (answer?.saved === true) return { saved: false };
      continue;
    }
    const land = hallsLanding();
    let landed = true;
    try {
      await endClaimed(target, "healed");
      await target.update({ "system.health.value": land.health, "system.deathSteps": land.deathSteps });
    } catch (err) {
      console.warn("azeroth-rpg | The Halls Can Wait's landing", err);
      landed = false;
    }
    settle = hallsSettle({ saidYes: true, due: true, landed });
    if (settle.giveBack) {
      await giveBackHalls(r.holder, target);
      return { saved: false };
    }
    if (target.getFlag?.(SCOPE, "stabilized")) await target.unsetFlag(SCOPE, "stabilized");
    if (land.prone && !target.statuses?.has?.("prone")) await target.toggleStatusEffect("prone", { active: true });
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: r.holder }),
      content: `<p class="azeroth-drain">${esc(t("AZEROTH.Soulwarden.Halls.Saved", { holder: r.holder.name, name: target.name }))}</p>`,
      flags: { [SCOPE]: { kind: "hallsCanWait", holderUuid: r.holder.uuid, targetUuid: target.uuid } }
    });
    return { saved: true, holder: r.holder };
  }
  return { saved: false };
}

/**
 * **THE LIFETIME GIVEN BACK** (FIX-2, the R2 review's m5): the Soulwarden's flag taken off here where this client owns
 * it, else by the active GM (`SW_GM_QUERY`'s `hallsGiveBack`), and said in words where nobody can.
 */
async function giveBackHalls(holder, target) {
  let back = false;
  try {
    if (holder.isOwner) {
      await holder.unsetFlag(SCOPE, HALLS_CAN_WAIT.flag);
      back = true;
    } else if (game.users?.activeGM) {
      back = (await game.users.activeGM.query(SW_GM_QUERY, { act: "hallsGiveBack", holderUuid: holder.uuid, targetUuid: target.uuid }, { timeout: ASK_MS }))?.ok === true;
    }
  } catch (err) {
    console.warn("azeroth-rpg | The Halls Can Wait given back", err);
  }
  ui.notifications?.info(t(back ? "AZEROTH.Soulwarden.Halls.GivenBack" : "AZEROTH.Soulwarden.Halls.NotGivenBack", { holder: holder.name, name: target.name }));
  return back;
}

/** **THE HALLS CAN WAIT ON THE SOULWARDEN'S OWN CLIENT**: judged, asked, judged again, then the lifetime spent. */
export async function hallsQueryHandler(payload = {}, { user = null } = {}) {
  const holder = payload.holderUuid ? await fromUuid(payload.holderUuid) : null;
  const target = payload.targetUuid ? await fromUuid(payload.targetUuid) : null;
  if (holder?.documentName !== "Actor" || target?.documentName !== "Actor") throw new Error(t("AZEROTH.Card.TargetGone"));
  if (!holder.isOwner) throw new Error(t("AZEROTH.Reaction.Refuse.NotYours", { name: holder.name }));
  const judge = () => hallsRefusal({
    used: holder.getFlag?.(SCOPE, HALLS_CAN_WAIT.flag) === true, self: holder.uuid === target.uuid,
    holderUp: (holder.system?.health?.value ?? 0) > 0, friendly: true, distance: typeof payload.distance === "number" ? payload.distance : null
  });
  if (judge()) return { saved: false, reason: judge() };
  const { confirmHere } = await import("./blow-doors.mjs");
  const yes = await confirmHere(holder, { title: SW_FEATURES.halls, text: esc(t("AZEROTH.Soulwarden.Halls.Ask", { holder: holder.name, name: target.name })) });
  if (!yes || judge()) return { saved: false, reason: yes ? judge() : "declined" };
  await holder.setFlag(SCOPE, HALLS_CAN_WAIT.flag, true);
  return { saved: true };
}

/* ------------------------------------------------------------------ */
/*  The GM's writes                                                     */
/* ------------------------------------------------------------------ */

/**
 * **THE ACTIVE GM'S HALF** (`SW_GM_QUERY`): a fall's Valor given once (`fallValor`), and Borne clear's flight of a
 * creature the asker does not own (`bear`), judged again here: the asker must own the Soulwarden, the Soulwarden must
 * hold **Stay the Fall**, and the flight must stay inside its 30 feet.
 */
export async function soulwardenGMHandler(payload = {}, { user = null } = {}) {
  if (!game.user?.isGM) throw new Error(t("AZEROTH.Soulwarden.NoGM", { name: "" }));
  const holder = payload.holderUuid ? await fromUuid(payload.holderUuid) : null;
  if (holder?.documentName !== "Actor") throw new Error(t("AZEROTH.Card.TargetGone"));
  if (payload.act === "fallValor") {
    const fallen = payload.fallenUuid ? await fromUuid(payload.fallenUuid) : null;
    if (fallen?.documentName !== "Actor" || (fallen.system?.health?.value ?? 1) > 0) return { gained: 0 };
    return { gained: await giveFallValor(holder, String(payload.stamp ?? "")) };
  }
  // The Halls Can Wait's lifetime given back (FIX-2, m5), asked by the client that wrote the third step. MY READING: the
  // asker must own the ally whose step it was; whether the ally was saved is that client's to judge (a heal during the
  // ask leaves the ally at 1 Health with every step cleared, the same state the Halls' landing writes).
  if (payload.act === "hallsGiveBack") {
    const target = payload.targetUuid ? await fromUuid(payload.targetUuid) : null;
    if (target?.documentName !== "Actor") return { ok: false };
    if (user && !target.testUserPermission(user, "OWNER")) throw new Error(t("AZEROTH.Reaction.Refuse.NotYours", { name: target.name }));
    if (!holdsFeature(holder, SW_FEATURES.halls) || holder.getFlag?.(SCOPE, HALLS_CAN_WAIT.flag) !== true) return { ok: false };
    await holder.unsetFlag(SCOPE, HALLS_CAN_WAIT.flag);
    return { ok: true };
  }
  if (payload.act === "bear") {
    if (user && !holder.testUserPermission(user, "OWNER")) throw new Error(t("AZEROTH.Reaction.Refuse.NotYours", { name: holder.name }));
    if (!holdsFeature(holder, SW_FEATURES.stayTheFall)) return { ok: false };
    const doc = payload.tokenUuid ? await fromUuid(payload.tokenUuid) : null;
    if (doc?.documentName !== "Token" || !payload.point) return { ok: false };
    const route = flightRoute(doc, payload.point);
    if (route.feet > stayTalentsOf(holder).borneFeet || route.wall) return { ok: false };
    return { ok: await flyToken(doc, route) };
  }
  return { ok: false };
}

/* ------------------------------------------------------------------ */
/*  Rests, flights flown, and the hooks                                 */
/* ------------------------------------------------------------------ */

/**
 * **A REST** (`AzerothActor#shortRest` and `longRest`): the Short Rest's free flight back (*once per Short Rest at no
 * cost*), and at a Long Rest the creatures claimed since the last (*You may claim a creature once per Long Rest*).
 * The Worthy Foe goes with the rest too (MY READING: a rest is no encounter). **The Halls Can Wait** is never reset.
 */
export async function soulwardenRest(actor, kind = "short") {
  if (!isSoulwarden(actor) || !actor.isOwner) return;
  const patch = {};
  const state = actor.getFlag?.(SCOPE, WINGS_FLAG) ?? null;
  if (state && int(state.restFree) > 0) patch[`flags.${SCOPE}.${WINGS_FLAG}.restFree`] = 0;
  if (actor.getFlag?.(SCOPE, WORTHY_FOE_FLAG)) patch[`flags.${SCOPE}.${WORTHY_FOE_FLAG}`] = foundry.data.operators.ForcedDeletion.create();
  if (kind === "long" && (actor.getFlag?.(SCOPE, CLAIMED_SINCE_FLAG) ?? []).length) patch[`flags.${SCOPE}.${CLAIMED_SINCE_FLAG}`] = [];
  // 04's Shieldmate Oath (*When you finish a Short or Long Rest, name one ally as your Shieldmate until your next rest*;
  // agent SW-B): the rest ends the last oath and opens the naming.
  if (swRanks(actor, SW_FEATURES.takeTheBlow)["shieldmate-oath"] > 0) {
    if (actor.getFlag?.(SCOPE, SHIELDMATE_OATH.flag)) patch[`flags.${SCOPE}.${SHIELDMATE_OATH.flag}`] = foundry.data.operators.ForcedDeletion.create();
    patch[`flags.${SCOPE}.${SHIELDMATE_OATH.openFlag}`] = true;
  }
  if (Object.keys(patch).length) await actor.update(patch);
}

/**
 * **A MOVE FLOWN UNDER EYIR'S CHOSEN COUNTS AS EYIR'S WINGS FOR STORMFALL** (*a Move you fly counts as **Eyir's
 * Wings** for **Stormfall***): core's own `fly` movement, recorded on the mover's client as the turn's flight.
 */
async function chosenFlight(doc, movement, user) {
  if (user?.id !== game.user?.id) return;
  const actor = doc?.actor ?? null;
  if (!actor?.isOwner || !chosenStands(actor)) return;
  const flew = (movement?.passed?.waypoints ?? []).some(w => w?.action === "fly") || movement?.action === "fly";
  if (!flew) return;
  const feet = Number(movement?.passed?.distance) || 0;
  const state = foundry.utils.deepClone(actor.getFlag?.(SCOPE, WINGS_FLAG) ?? {});
  const turnKey = turnKeyNow(actor);
  const had = state.last?.turnKey === turnKey ? Number(state.last.feet) || 0 : 0;
  state.last = { turnKey, feet: had + feet, landed: (Number(doc.elevation) || 0) <= GROUND_ELEVATION };
  await actor.setFlag(SCOPE, WINGS_FLAG, state);
}

/** **EYIR'S CHOSEN ENDS** (*When it ends, you descend to the ground beneath you and land standing*). */
async function chosenEnded(effect, options, userId) {
  if (!effect?.flags?.[SCOPE]?.[CHOSEN_FLAG] || userId !== game.user?.id) return;
  const actor = effect.parent;
  const doc = actor?.documentName === "Actor" ? boardToken(actor)?.document ?? null : null;
  if (doc && (Number(doc.elevation) || 0) > GROUND_ELEVATION) {
    try {
      await doc.move({ elevation: GROUND_ELEVATION, action: "displace" });
    } catch (err) {
      console.warn("azeroth-rpg | Eyir's Chosen's landing", err);
    }
  }
}

/**
 * **THE COMBAT TAB'S SOULWARDEN PANEL** (`rules/soulwarden-features.mjs#soulwardenPanel`, formatted here): the Worthy
 * Foe with Name a foe, Eyir's Wings with Fly and the price of the next flight, Stay the Fall ready or the Valor it
 * needs, and on any Claimed character the chip naming its holder. Null where none applies. Every control is the
 * Core tab's own `useFeature` button on the feature's item, so the door is the one `useFeature` judges.
 */
export function soulwardenPanelFor(actor) {
  if (actor?.type !== "character") return null;
  const soulwarden = isSoulwarden(actor);
  const claimed = claimedOfActor(actor);
  let claimedBy = null;
  if (claimed?.by) {
    try {
      claimedBy = fromUuidSync(claimed.by)?.name ?? null;
    } catch {
      claimedBy = null;
    }
    claimedBy ??= game.i18n.localize("AZEROTH.Soulwarden.Claimed.Name");
  }
  const state = actor.getFlag?.(SCOPE, WINGS_FLAG) ?? {};
  const fight = fightOf(actor);
  const pool = soulwarden ? valorPool(actor) : null;
  const claimedAllies = soulwarden ? claimedHeldBy(actor).map(({ actor: ally, flag }) => ({
    id: ally.uuid, name: ally.token?.name ?? ally.name, steps: ally.system?.deathSteps ?? 0, waiting: flag.waiting ?? 0
  })) : [];
  const view = soulwardenPanel({
    valorMax: pool ? int(pool.max) : null, claimedAllies,
    soulwarden, foe: worthyFoeFor(actor)?.name || null,
    foeId: featureItem(actor, SW_FEATURES.worthyFoe)?.id ?? null, wingsId: featureItem(actor, SW_FEATURES.eyirsWings)?.id ?? null,
    stayHeld: holdsFeature(actor, SW_FEATURES.stayTheFall), valor: valorHeld(actor), inFight: Boolean(fight),
    fightFreeUsed: fight && state.combatId === fight.id ? int(state.fightFree) : 0, restFreeUsed: int(state.restFree),
    chosen: chosenStands(actor), claimedBy, halls: holdsFeature(actor, SW_FEATURES.halls)
  });
  if (!view) return null;
  const fmt = v => !v ? null : v.text ?? t(v.key, { name: actor.name, ...(v.params ?? {}) });
  return {
    soulwarden: view.soulwarden,
    claimed: view.claimed ? t(view.claimed.key, { holder: view.claimed.by }) : null,
    // The chip names the holder; the rule is a sentence beneath it (a chip never wraps, and the first shot clipped it).
    claimedRule: view.claimed ? t("AZEROTH.Soulwarden.Claimed.ChipRule") : null,
    rows: view.rows.map(row => ({
      key: row.key, itemId: row.itemId, available: row.available,
      label: row.labelKey ? game.i18n.localize(row.labelKey) : (featureItem(actor, row.label)?.name ?? row.label),
      value: fmt(row.value), state: fmt(row.state), why: fmt(row.why), note: fmt(row.note),
      button: row.button ? game.i18n.localize(row.button) : null
    }))
  };
}

/** Register the doors' hooks once at init: the death watch's two, the fight's end, the carriers' ends, a flown Move. */
export function registerSoulwardenFeatures() {
  import("./death-watch.mjs").then(m => {
    // A creature the GM runs that falls on the Soulwarden's side gives its 2 Valor too (FIX-2; `allyFallGivesValor`).
    m.onDeath(event => foeDown(event).then(() => (event.healthFell ? fallOnTheWatch(event) : null)));
    m.onCharacterDown(event => foeDown(event).then(() => fallOnTheWatch(event)));
  }).catch(err => console.warn("azeroth-rpg | the Soulwarden on the death watch", err));
  Hooks.on("deleteCombat", combat => {
    foeFightOver(combat).catch(err => console.warn("azeroth-rpg | the Worthy Foe at the fight's end", err));
  });
  Hooks.on("deleteActiveEffect", (effect, options, userId) => {
    claimedGone(effect, options, userId).catch(err => console.warn("azeroth-rpg | Claimed's end", err));
    chosenEnded(effect, options, userId).catch(err => console.warn("azeroth-rpg | Eyir's Chosen's end", err));
  });
  Hooks.on("moveToken", (doc, movement, operation, user) => {
    chosenFlight(doc, movement, user).catch(err => console.warn("azeroth-rpg | a flight under Eyir's Chosen", err));
  });
}
