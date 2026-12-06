/**
 * **02's HEALING STREAM, ONE DOOR** (O-799; the lead: *"Yeah I agree on 799. It should print a card
 * each new round so everyone can use it without finding it in the chat"*). No Foundry dependencies.
 *
 * 02: *One target within 30 feet of the totem may recover 1 Health on your turn*; 04's Healing
 * Stream Totem talent: *restores 1 more Health per rank, and reaches a number of targets equal to
 * your rank*. Each new round of a started fight posts one public card for every standing Healing
 * Stream Totem (`effects/restorative-totem-offers.mjs#postHealingStreamCards`, from
 * `AzerothCombat#_onStartRound`), and the card's button and a Use of the totem block's own Healing
 * Stream ability are two faces of ONE press (`effects/restorative-totems.mjs#pressHealingStream`):
 * the same law, the same charges, claimed on the round's card before the heal.
 *
 * - **The charges** are `max(1, rank)` distinct creatures a round, first come first served, each
 *   at most once a round (`restorativeTotemSelection`, and the card's own record through
 *   `rules/gm-writes.mjs#pressClaim`'s `stream` kind).
 * - **The amount** is `1 + rank`, the rank capped at 2.
 * - **Who may press**: the GM, an owner of the shaman, and an owner of a creature within reach
 *   (`mayPressStream`). **MY READING**: a player picks among the creatures THEY own; the shaman's
 *   owner and the GM pick any creature in reach (`streamPickRefusal`).
 * - **When**: at any time in the round (MY READING: *everyone can use it* cannot mean the shaman's
 *   turn alone, where 02 says *on your turn*), and only on the round's own card (`streamCardState`).
 *
 * **MANA TIDE IS NOT HERE** (O-797): its Mana is the aura door's laid tick (`rules/totems.mjs`
 * `#totemAuraFor`), so nothing here can give it a second time.
 *
 * **THE KEY IS READ THROUGH `bareName`** (O-799): a live bond records the bestiary entry's name
 * (`documents/bound.mjs#createBoundActor`: `entryName: data.name`, so `Healing Stream Totem`),
 * and 02 prints `Healing Stream`.
 */
import {talentEffect} from "./talent-effects.mjs";
import {bareName} from "./totems.mjs";

const DEFINITIONS = Object.freeze({
  "Healing Stream": Object.freeze({identifier: "healing-stream-totem", amount: 1, range: 30})
});

/** The highest rank 04's Healing Stream Totem talent counts. */
export const HEALING_STREAM_MAX_RANK = 2;

/**
 * What a bound Healing Stream Totem restores, read off the bond and the shaman's taken talents,
 * or null for any other bond. Read the bound entry, not its editable actor display name.
 *
 * @param {{kind: string, entryName: string, ownerUuid: string}} bond
 * @param {Array<object>} [talents]  the shaman's `takenTalents()`
 */
export function restorativeTotem(bond, talents = []) {
  if (bond?.kind !== "totem" || !bond.ownerUuid) return null;
  const key = bareName(bond.entryName ?? "");
  const definition = Object.hasOwn(DEFINITIONS, key) ? DEFINITIONS[key] : null;
  if (!definition) return null;
  const rank = Math.max(0, ...(talents ?? []).filter(t => String(t?.className).toLowerCase() === "shaman"
    && t.identifier === definition.identifier && talentEffect(t.className,t.identifier)?.restorativeTotem===key)
    .map(t => Math.min(HEALING_STREAM_MAX_RANK, Math.max(0, Math.trunc(Number(t.taken)) || 0))));
  return {
    name: key, identifier: definition.identifier, ownerUuid: bond.ownerUuid,
    resource: "health", rank,
    amount: definition.amount + rank,
    range: definition.range,
    targets: Math.max(1, rank)
  };
}

/**
 * A round's card for one totem token: the durable identity a reload or a second hook cannot post
 * twice, and the key every press of that round claims under. Null where any part is missing.
 */
export function restorativeTotemRoundKey({combatId, round, sourceUuid} = {}) {
  if (!combatId || !sourceUuid || !Number.isInteger(round) || round < 1) return null;
  return JSON.stringify([combatId, round, sourceUuid]);
}

/** One press's receipt: the round's key and the creature that recovers. */
export function restorativeTotemPressKey(roundKey, actorUuid) {
  if (typeof roundKey !== "string" || !roundKey || typeof actorUuid !== "string" || !actorUuid) return null;
  return JSON.stringify([roundKey, actorUuid]);
}

/**
 * Source-scene facts supplied by the adapter; no assumption about the viewed scene. Any time in the
 * round (MY READING, O-799): no refusal keys on whose turn it is.
 */
export function restorativeTotemRefusal({restoration, source, target, distance} = {}) {
  if (!restoration || !source?.sceneId || !target?.sceneId) return "missing";
  if (source.defeated || !Number.isFinite(source.health) || source.health <= 0) return "sourceInactive";
  if (source.sceneId !== target.sceneId) return "scene";
  if (!Number.isFinite(distance) || distance < 0 || distance > restoration.range) return "range";
  // A creature at its Health maximum takes no charge (MY READING, O-799): the charges are shared by
  // everyone in reach, so one spent on nothing is one another creature loses. Only a stated `false`
  // refuses; a caller that names no `hurt` is not judged on it.
  if (target.hurt === false) return "unhurt";
  return null;
}

/**
 * The flag a round's card carries its offer under (`flags.azeroth-rpg.restorativeTotemOffer`): the
 * combat, the round and the totem's token it was posted for, the round's key, the totem and its
 * owner by name and uuid, the amount, the reach, the charges and whether it has expired.
 */
export const HEALING_STREAM_CARD = "restorativeTotemOffer";

/**
 * Whether an ability card is a Use of a Healing Stream Totem's own Healing Stream ability, which
 * presses through the round's card and never heals through the card's own Apply (O-799).
 *
 * @param {{kind?: string, title?: string}} flags  the ability card's `flags["azeroth-rpg"]`
 * @param {object|null} bond                      the speaker's bond (`documents/bound.mjs#bondOf`)
 */
export function isHealingStreamUse(flags = {}, bond = null) {
  const restoration = restorativeTotem(bond);
  return flags?.kind === "ability" && restoration !== null && bareName(String(flags.title ?? "")) === restoration.name;
}

/**
 * All-or-nothing validation before any target is restored. Repeated ids cannot spend the
 * allowance twice or multiply the recovery on one actor, and the creatures this round's card
 * already gave a charge (`taken`, actor uuids) count against it.
 */
export function restorativeTotemSelection(restoration, offered = [], selected = [], {taken = []} = {}) {
  if (!restoration || !Array.isArray(selected) || selected.length === 0) return {ok: false, reason: "empty", targets: []};
  if (new Set(selected).size !== selected.length) return {ok: false, reason: "duplicate", targets: []};
  const used = Array.isArray(taken) ? taken : [];
  if (selected.length > Math.max(0, restoration.targets - used.length)) return {ok: false, reason: "tooMany", targets: []};
  const rows = selected.map(id => offered.find(row => row.id === id));
  if (rows.some(row => !row || row.refusal)) return {ok: false, reason: "unavailable", targets: []};
  if (rows.some(row => used.includes(row.actorUuid ?? row.actor?.uuid))) return {ok: false, reason: "again", targets: []};
  return {ok: true, reason: null, targets: rows};
}

/**
 * Who may press a round's card at all: the GM, an owner of the shaman, or an owner of a creature
 * within reach of the totem (the lead: *"so everyone can use it"*). The door judges it at the
 * press; the card shows its button to every player (`data-open-to="all"`, D-779).
 */
export function mayPressStream({isGM = false, ownsShaman = false, ownsInReach = false} = {}) {
  return isGM === true || ownsShaman === true || ownsInReach === true;
}

/**
 * Whether this presser may pick this creature, or why not (MY READING, O-799): the GM and an owner
 * of the shaman pick any creature in reach, a player picks among the creatures they own.
 *
 * @returns {string|null}  `notYours`, or null
 */
export function streamPickRefusal({isGM = false, ownsShaman = false, ownsTarget = false} = {}) {
  return isGM === true || ownsShaman === true || ownsTarget === true ? null : "notYours";
}

/**
 * A round's card's standing: `expired` once its round is over (or its fight has ended), `spent`
 * once its charges are taken, else `live`. Judged at every press, never by the markup alone.
 */
export function streamCardState({cardRound, combatRound, started = true, expired = false, charges = 1, taken = []} = {}) {
  if (expired === true || started !== true || !Number.isInteger(cardRound) || cardRound !== combatRound) return "expired";
  const used = Array.isArray(taken) ? taken.length : 0;
  return used >= Math.max(0, Math.trunc(Number(charges)) || 0) ? "spent" : "live";
}

/** The charges a card has left. */
export function streamChargesLeft({charges = 1, taken = []} = {}) {
  return Math.max(0, (Math.trunc(Number(charges)) || 0) - (Array.isArray(taken) ? taken.length : 0));
}
