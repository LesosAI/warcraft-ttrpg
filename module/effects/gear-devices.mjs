/**
 * **08 §13'S ATTACK AND AREA DEVICES: THE ONE DOOR** (Phase 10). `workflows.useGear` hands a gear item whose
 * Use is a Device (`rules/gear-devices.mjs#deviceOf`) here, after the refusals every gear Use meets.
 *
 * - A RAY (the Discombobulator, the Net-o-Matic, the Shrink Ray, the Death Ray) is an Attack Test through the
 *   attack door (`applications/actions.mjs#attackWithDialog`), which spends the Half-Action as an Attack and
 *   spends nothing on a refusal or a dismissed dialog; what the hit lays rides `landsOnHit`, a Test the hit asks
 *   is the creature's own Resist card (`area-strikes.mjs#postDeviceTest`), and the Shrink Ray's Strength is one
 *   effect on the creature.
 * - The SALT SHAKER is the creature's Resist card, for a Half-Action.
 * - The MORTAR and the two CONES are a Region placed through the one area door (`canvas/place.mjs#placeItemArea`),
 *   landed on the active GM's client on every creature inside it.
 * - The BOMB DISPENSER is a carrier on the user and a bomb at the user's feet now and at each of the user's turns
 *   for a minute: each creature within the blast makes its own Test.
 *
 * Every refusal is said in words and judged before anything is spent; a write on a creature this client does not
 * own goes through `CONFIG.queries` (`GEAR_DEVICE_QUERY`), with `rules/gm-writes.mjs#gmAbsentFor` asked first.
 */
import {
  DEFLECTOR_FLAG, DEVICE_CARD_FLAG, DISPENSER_FLAG, SETUP_FLAG, SHRINK_DEVICE_FLAG, STRUCK_CLAIMS_FLAG, TURN_SECONDS,
  blowLanded, breaksOnFace, cureRefusalAt, deflectorChange, deflectorSpan, deviceCheck, deviceEscape, deviceHasUse, deviceMode,
  deviceOf, deviceWeapon, dispenserDrops, dispenserMax, inflictSpan, lowersChange, mortarStep, usesAfterOne,
  GUARD_FLAG, GUARD_GONE_OPTION, MECHANICAL_WALL_FLAG, REMOTE_MOVES, doorAt, guardSpan, guardsReplaced, mendPlan,
  nearestOnSegment, remoteJudgement
} from "../rules/gear-devices.mjs";
import { DEVICE_UNTIL, deviceGuardBlock } from "../rules/bound.mjs";
import { UNRELIABLE_DAMAGE, unreliableDamage } from "../rules/equipment-repair.mjs";
import { gmAbsentFor } from "../rules/gm-writes.mjs";
import { DEVICE_BROKEN, deviceBroken } from "../rules/device-context.mjs";
import { SPECIAL_EQUIPMENT_FLAG } from "../rules/special-equipment.mjs";
import { reachHeld } from "../rules/distance.mjs";
import { feetBetweenTokens } from "../canvas/engaged.mjs";
import { guardPendingCustodyItem } from "../rules/item-custody-guard.mjs";
import { footprintOf, feetBetweenFootprints } from "../canvas/footprints.mjs";
import { realmRefusalFor } from "./spirit-realm.mjs";
import { applyCondition, minuteSpan, spellTiming } from "./durations.mjs";
import { postDeviceTest, strikeFromArea } from "./area-strikes.mjs";
import { cardName } from "../helpers/identify-words.mjs";
import { AZEROTH } from "../config.mjs";
// The pictures a Device plays (Phase 13): the ray's row, an area's shape, the Dragonling's collapse.
import { ITEM_GUARD_FALL_OPTION, deviceStrikeKey, regionShapeRecord } from "../rules/item-use-animations.mjs";
import { refuseFalseHold } from "./perceptions.mjs";

export const GEAR_DEVICE_QUERY = "azeroth-rpg.gearDevice";
const NS = "azeroth-rpg";
const busy = new Set();
const writer = () => game.user?.isGM === true && game.users?.activeGM?.id === game.user.id;
const words = (key, data = {}) => game.i18n.format(`AZEROTH.GearDevice.${key}`, data);
const warn = (key, data = {}) => { ui.notifications?.warn(words(key, data)); return null; };
const gmAbsent = owned => gmAbsentFor({ owned, isGM: game.user?.isGM === true, gmActive: Boolean(game.users?.activeGM) });
const escape = text => foundry.utils.escapeHTML(String(text ?? ""));

/** The user's token on the board being looked at, a placeable, or null. */
function tokenOf(actor) {
  return actor?.getActiveTokens?.(false, false)?.find(t => t.document?.parent?.id === canvas?.scene?.id) ?? null;
}

/** A query to the active GM, or the handler here where this client is that GM. A failure is said and logged. */
async function request(data) {
  try {
    return writer() ? await gearDeviceQueryHandler(data, { user: game.user })
      : await game.users?.activeGM?.query(GEAR_DEVICE_QUERY, data, { timeout: 30000 });
  } catch (err) {
    console.warn("azeroth-rpg | a gear device's GM write failed", err);
    return { ok: false, reason: "GmFailed" };
  }
}

/** A card of lines, carrying the device's record for the animation phase. */
async function postLines(actor, title, lines, record) {
  const body = [`<h3 class="azeroth-card-title">${escape(title)}</h3>`, ...lines.map(l => `<p class="azeroth-drain">${escape(l)}</p>`)].join("");
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: body,
    flags: { [NS]: { kind: "tick", [DEVICE_CARD_FLAG]: record } }
  });
}

/** The fight the actor stands in, its round and turn, or nulls out of one. */
function fightNow(actor) {
  const fight = actor?.activeFight?.() ?? null;
  return fight?.started ? { combat: fight.id, round: fight.round, turn: fight.turn } : { combat: null, round: null, turn: null };
}

/**
 * Use a Device (`workflows.useGear`'s dispatch). Answers the card the Use posted, or null where nothing was
 * spent.
 *
 * @param {{actor: Actor, item: Item, targets?: object[]}} o
 */
export async function useGearDevice({ actor, item } = {}) {
  const device = deviceOf(item);
  if (!actor || !device || !actor.isOwner) return null;
  const name = cardName(item);
  // Phase 11: a Device the user does not hold, or holds none of, and one used since its rest, refuse first.
  if (actor.items?.get?.(item.id) !== item || (item.system?.quantity !== null && item.system?.quantity !== undefined && item.system.quantity <= 0)) return warn("NotHeld", { name });
  if (!guardPendingCustodyItem(item).ok) return warn("Custody", { name });
  if (deviceBroken(item)) return warn("Broken", { name });
  if (deviceMode(device) === "standing") return warn("Standing", { name });
  if (!deviceHasUse(device)) return warn("UsedUp", { name });
  const spirit = realmRefusalFor(actor, "gear");
  if (spirit) { ui.notifications?.warn(spirit); return null; }
  const key = `${actor.uuid}:${item.id}`;
  if (busy.has(key)) return warn("Busy", { name });
  busy.add(key);
  try {
    switch (deviceMode(device)) {
      case "attack": return await useRay({ actor, item, device, name });
      case "test": return await useTestDevice({ actor, item, device, name });
      case "area": return await useAreaDevice({ actor, item, device, name });
      case "dispenser": return await useDispenser({ actor, item, device, name });
      case "ward": return await useDeflector({ actor, item, device, name });
      case "cure": return await useRecombobulator({ actor, item, device, name });
      case "cloak": return await useCloak({ actor, item, device, name });
      case "guard": return await useDragonling({ actor, item, device, name });
      case "mend": return warn("MendsAtRest", { name });
      case "remote": return await useRemote({ actor, item, device, name });
      default: return warn("Unread", { name });
    }
  } finally {
    busy.delete(key);
  }
}

/** The one creature targeted, or a refusal said in words. */
function oneTarget(name, actor) {
  if (refuseFalseHold(actor, name)) return null;
  const aimed = [...(game.user?.targets ?? [])].filter(t => t.actor);
  if (aimed.length !== 1) { warn("OneTarget", { name }); return null; }
  return aimed[0];
}

/** A Half-Action, refused in words before anything else is spent (`workflows.turnBudgetRefusal`). */
async function budgetRefused(actor, action) {
  const { turnBudgetRefusal } = await import("../dice/workflows.mjs");
  const refused = turnBudgetRefusal(actor, action);
  if (!refused) return false;
  ui.notifications?.warn(game.i18n.format(refused.reason, { name: actor.name, ...(refused.params ?? {}) }));
  return true;
}

async function payTurn(actor, action) {
  const { spendTurnBudget } = await import("../dice/workflows.mjs");
  return spendTurnBudget(actor, action);
}

/**
 * **A HALF-ACTION PAID, AND GIVEN BACK WHERE THE WRITE AFTER IT FAILED** (O-789, D-2210: *"it should,
 * doesn't need to post a card"*; the 0.19.5 final review). The stamp is read BEFORE the spend, as
 * `turn-refund.mjs` asks; the answer is null where the budget refused, else `{giveBack}`, which a door
 * calls on every path where nothing landed (a GM's write that failed, a carrier that was not laid). One
 * helper, so the doors that pay and then ask the GM cannot drift apart again.
 *
 * @param {Actor} actor
 * @param {"half"|"full"} action
 * @returns {Promise<{giveBack: () => Promise<object>}|null>}
 */
async function payTurnRefundable(actor, action) {
  const { paidStampFor, giveBackTurn } = await import("./turn-refund.mjs");
  const paid = paidStampFor(actor, action);
  if (!await payTurn(actor, action)) return null;
  return { giveBack: () => giveBackTurn(actor, { action, paid, landed: false }) };
}

/**
 * **A RAY** (08 §13: *A ranged attack ...*): one creature targeted, the Attack Test through the attack door, and
 * what the hit does after it. The Death Ray's 1 damage to the user lands on every shot made, hit or miss, through
 * the user's own damage door as Shadow (MY READING: *also deals 1 damage to you* is the ray's own damage).
 */
async function useRay({ actor, item, device, name }) {
  const target = oneTarget(name, actor);
  if (!target) return null;
  const victim = target.actor;
  // A Strength lowered on a creature this client does not own is the GM's write; the Net's Test card is not.
  if (device.lowers && gmAbsent([victim.isOwner === true])) return warn("NoGM", { name });
  const { attackWithDialog } = await import("../applications/actions.mjs");
  const landsOnHit = (device.inflicts ?? []).filter(i => i.condition && i.onFail !== true)
    .map(i => ({ condition: i.condition, until: inflictSpan(i.until), source: name }));
  const weapon = deviceWeapon(device, name);
  // The ray's row draws its beam (`rules/item-use-animations.mjs`); the Net-o-Matic keeps its net's own form.
  const deviceKey = deviceStrikeKey(item.system.identifier);
  const card = await attackWithDialog(actor, weapon && deviceKey ? { ...weapon, deviceKey: deviceKey } : weapon, null, {
    damage: Number(device.gadgetAttack?.damage) > 0,
    ...(landsOnHit.length ? { landsOnHit } : {})
  });
  if (!card) return null;
  const hit = card.rolls?.[0]?.outcome?.success === true;
  const record = { key: item.system.identifier, name, actorUuid: actor.uuid, mode: "attack", hit, target: victim.uuid,
    sceneId: target.document?.parent?.id ?? null, tokenId: target.document?.id ?? null };
  if (card.isOwner) await card.setFlag(NS, DEVICE_CARD_FLAG, record);
  if (hit && device.resist && deviceCheck(device)) {
    await postDeviceTest({ actor: victim, token: target.document ?? null, check: deviceCheck(device), caster: actor,
      device: { name }, dc: device.resist.dc, escape: deviceEscape(device), record,
      text: game.i18n.format("AZEROTH.GearDevice.Test.Hit", { name: victim.name, device: name, resilience: resilienceWord(device.resist.resilience), dc: device.resist.dc }) });
  }
  if (hit && device.lowers) {
    const laid = victim.isOwner ? await layLowers({ victim, by: actor, item, device })
      : await request({ op: "lower", actorUuid: actor.uuid, itemId: item.id, victimUuid: victim.uuid, messageUuid: card.uuid });
    if (!laid?.ok) warn("NotLaid", { name, target: victim.name });
  }
  if (Number(device.selfDamage) > 0) {
    // Through the one area-strike reading (Ward or Body Armor Points), as an item's damage: no spell bonus.
    const lines = await strikeFromArea({ actor, caster: actor, spell: { name, school: null, item: true, isSpell: false },
      damage: { rating: Number(device.selfDamage), school: device.gadgetAttack?.damageType ?? "physical" } });
    await postLines(actor, name, [words("SelfDamage", { name: actor.name, amount: device.selfDamage, device: name }), ...lines], { ...record, self: true });
  }
  return card;
}

function resilienceWord(key) {
  return game.i18n.localize(AZEROTH.resiliences?.[key] ?? key);
}

/** The Shrink Ray's lowered score: one effect, a new one replacing the last (08 §13: *for a minute*). */
async function layLowers({ victim, by, item, device }) {
  const change = lowersChange(device.lowers);
  if (!victim || !change) return { ok: false };
  const prior = [...victim.effects].filter(e => e.flags?.[NS]?.[SHRINK_DEVICE_FLAG]).map(e => e.id).filter(id => victim.effects.has(id));
  if (prior.length) await victim.deleteEmbeddedDocuments("ActiveEffect", prior);
  const [made] = await victim.createEmbeddedDocuments("ActiveEffect", [{
    name: cardName(item), img: item.img, origin: item.uuid, transfer: false, disabled: false,
    system: { changes: [change] },
    ...(minuteSpan(victim, device.lowers.minutes ?? 1) ?? {}),
    flags: { [NS]: { [SHRINK_DEVICE_FLAG]: { version: 1, ability: device.lowers.ability, amount: device.lowers.amount, by: by?.uuid ?? null, item: item.uuid } } }
  }]);
  return { ok: Boolean(made) };
}

/**
 * **THE SALT SHAKER** (*Turns a creature to salt: Body Resilience DC 18 or **Stunned** until their next turn*):
 * one creature targeted, a Half-Action, and the creature's own Resist card. 08 prints no range, so none is
 * judged (MY READING; O-958).
 */
async function useTestDevice({ actor, item, device, name }) {
  const target = oneTarget(name, actor);
  if (!target) return null;
  const check = deviceCheck(device);
  if (!check) return warn("Unread", { name });
  if (await budgetRefused(actor, "half")) return null;
  if (!await payTurn(actor, "half")) return null;
  const victim = target.actor;
  const record = { key: item.system.identifier, name, actorUuid: actor.uuid, mode: "test", target: victim.uuid,
    sceneId: target.document?.parent?.id ?? null, tokenId: target.document?.id ?? null };
  return postDeviceTest({ actor: victim, token: target.document ?? null, check, caster: actor, device: { name },
    dc: device.resist.dc, escape: deviceEscape(device), record,
    text: game.i18n.format("AZEROTH.GearDevice.Test.Used", { name: victim.name, device: name, user: actor.name, resilience: resilienceWord(device.resist.resilience), dc: device.resist.dc }) });
}

/**
 * **THE MORTAR AND THE TWO CONES**: the area placed through the one area door (a cone from the user's token, the
 * Mortar's circle at a point within its 300 feet), then landed on the active GM's client. The Mortar's first Use
 * sets it up where the user stands, for a Full Action; it fires on a later turn from the same place.
 */
async function useAreaDevice({ actor, item, device, name }) {
  const token = tokenOf(actor);
  if (!token) return warn("NoToken", { name });
  if (gmAbsent([false])) return warn("NoGM", { name });
  const now = { sceneId: token.document.parent.id, tokenId: token.document.id, x: token.document.x, y: token.document.y, ...fightNow(actor) };
  if (device.setUp) {
    const step = mortarStep(item.getFlag(NS, SETUP_FLAG) ?? null, now);
    if (step === "setUp") return setUpMortar({ actor, item, name, now });
    if (step !== "fire") { ui.notifications?.warn(game.i18n.format(step, { name })); return null; }
  }
  if (await budgetRefused(actor, "half")) return null;
  const { placeItemArea } = await import("../canvas/place.mjs");
  const { pointAccept } = await import("../canvas/range.mjs");
  const accept = Number(device.aim) > 0 ? pointAccept(token, { kind: "feet", feet: Number(device.aim) }, name) : null;
  const geometry = await placeItemArea({
    item, actor, areaText: device.area, name, token, guessToken: false,
    ...(accept ? { accept } : {}),
    createArea: ({ scene, origin, rotation }) => ({ sceneId: scene.id, origin: { x: origin.x, y: origin.y }, rotation: rotation ?? 0 })
  });
  if (!geometry) return null;
  const turn = await payTurnRefundable(actor, "half");
  if (!turn) return null;
  const result = await request({ op: "area", actorUuid: actor.uuid, itemId: item.id, tokenId: token.document.id, ...geometry });
  if (!result?.ok) {
    await turn.giveBack();
    return warn(result?.reason === "GmFailed" ? "GmFailed" : "NotLanded", { name });
  }
  return game.messages?.get(result.messageId) ?? null;
}

async function setUpMortar({ actor, item, name, now }) {
  if (await budgetRefused(actor, "full")) return null;
  if (!await payTurn(actor, "full")) return null;
  await item.setFlag(NS, SETUP_FLAG, { version: 1, ...now });
  return postLines(actor, name, [words("SetUp", { name: actor.name, device: name })],
    { key: item.system.identifier, name, actorUuid: actor.uuid, mode: "setUp", sceneId: now.sceneId, tokenId: now.tokenId });
}

/**
 * **THE BOMB DISPENSER** (*Drops a Big Iron Bomb at your feet each turn for a minute*): a Half-Action, then the
 * active GM lays the carrier and drops the first bomb; the rest drop at the start of the user's turns
 * (`dispenserTurnStart`) or on the world's clock out of a fight (`dispenserClock`).
 */
async function useDispenser({ actor, item, device, name }) {
  const token = tokenOf(actor);
  if (!token) return warn("NoToken", { name });
  if (gmAbsent([false])) return warn("NoGM", { name });
  if ([...actor.effects].some(e => e.flags?.[NS]?.[DISPENSER_FLAG]?.item === item.uuid)) return warn("Dispensing", { name });
  if (await budgetRefused(actor, "half")) return null;
  const turn = await payTurnRefundable(actor, "half");
  if (!turn) return null;
  const result = await request({ op: "dispense", actorUuid: actor.uuid, itemId: item.id, tokenId: token.document.id, sceneId: token.document.parent.id });
  if (!result?.ok) {
    await turn.giveBack();
    return warn(result?.reason === "GmFailed" ? "GmFailed" : "NotLanded", { name });
  }
  return game.messages?.get(result.messageId) ?? null;
}

/* ------------------------------------------------------------------ */
/*  Phase 11: the self and utility Devices                              */
/* ------------------------------------------------------------------ */

/**
 * Spend one of a Device's uses (*once a Short Rest*): the dotted path `cleanDevice` cleans present-key, so the
 * rest of the descriptor survives (D-671). Answers the value it stood at, for a give-back, or null.
 */
async function spendUse(item, device) {
  const after = usesAfterOne(device);
  if (after === null) return null;
  const was = Math.trunc(Number(device.uses.value)) || 0;
  await item.update({ "system.use.device.uses.value": after });
  return was;
}

/** Give a spent use back where what it paid for did not land. */
async function giveUseBack(item, was) {
  if (was === null || was === undefined || !item?.parent?.items?.has?.(item.id)) return;
  await item.update({ "system.use.device.uses.value": was });
}

/**
 * **THE DEVICE'S OWN d20** (*burns out on a natural 1*, *Breaks on a natural 1*): 08 names no roll, so the face is
 * a die the Use rolls, as Rocket boots' malfunction die (MY READING). Posted, and on the face the Device is broken
 * (`DEVICE_BROKEN`, the flag every gear door already refuses). Answers `{face, broken}`, or null for a Device that
 * never breaks.
 */
async function malfunctionDie(actor, item, device, name) {
  if (!(Number(device?.breaksOn) > 0)) return null;
  const roll = await new Roll("1d20").evaluate();
  const face = Number(roll.total);
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: words("Malfunction", { name, face: device.breaksOn }) });
  const broken = breaksOnFace(device, face);
  if (broken) await item.setFlag(NS, DEVICE_BROKEN, { version: 1, event: foundry.utils.randomID(16), natural: face });
  return { face, broken };
}

/**
 * **A DEFLECTOR** (*Ward 2 in Fire for an hour. It burns out on a natural 1*): a Half-Action, then one effect on the
 * user carrying the Ward as an `add` in the `final` phase (05: Ward from two sources adds, and stops at 10, which
 * `rules/ward.mjs#wardCap` holds after), spanning an hour of the world's clock. A second Use of the same Deflector
 * replaces its first effect. Then its own d20: on a natural 1 it burns out, after this hour's Ward is laid
 * (MY READING, Rocket boots' order).
 */
async function useDeflector({ actor, item, device, name }) {
  const change = deflectorChange(device.ward);
  const span = deflectorSpan(device.ward);
  if (!change || !span) return warn("Unread", { name });
  if (await budgetRefused(actor, "half")) return null;
  if (!await payTurn(actor, "half")) return null;
  const key = item.system.identifier;
  const prior = [...actor.effects].filter(e => e.flags?.[NS]?.[DEFLECTOR_FLAG]?.key === key).map(e => e.id).filter(id => actor.effects.has(id));
  if (prior.length) await actor.deleteEmbeddedDocuments("ActiveEffect", prior);
  const record = { version: 1, key, school: device.ward.school, amount: device.ward.amount, hours: device.ward.hours, item: item.uuid };
  const [carrier] = await actor.createEmbeddedDocuments("ActiveEffect", [{
    name, img: item.img, origin: item.uuid, transfer: false, disabled: false,
    system: { changes: [change] },
    ...(spellTiming(actor, span) ?? {}),
    flags: { [NS]: { [DEFLECTOR_FLAG]: record } }
  }]);
  const school = game.i18n.localize(AZEROTH.schools?.[device.ward.school] ?? device.ward.school);
  const lines = carrier ? [words("WardLaid", { name: actor.name, amount: device.ward.amount, school, hours: device.ward.hours, device: name })]
    : [words("NotLaid", { name, target: actor.name })];
  const die = await malfunctionDie(actor, item, device, name);
  if (die?.broken) lines.push(words("BurnedOut", { device: name, face: die.face }));
  return postLines(actor, name, lines, { key, name, actorUuid: actor.uuid, mode: "ward", school: device.ward.school,
    amount: device.ward.amount, effectId: carrier?.id ?? null, natural: die?.face ?? null, broken: die?.broken === true, ...tokenRecord(actor) });
}

/** Where the user stands, for the card's record (the animation phase reads it). */
function tokenRecord(actor) {
  const token = tokenOf(actor);
  return { sceneId: token?.document?.parent?.id ?? null, tokenId: token?.document?.id ?? null };
}

/**
 * **A RECOMBOBULATOR** (*Ends **Stunned** or **Charmed** on a creature within reach, once a Short Rest*; the Minor
 * also *Breaks on a natural 1*): the one creature targeted, else the user. Judged whole before anything is spent:
 * a condition it ends on the creature (`effects/legacy-uses.mjs#curableConditionsOn`, the gadget Recombobulator's
 * reading), inside the user's reach (05: five feet, ten with a Reach weapon held ready; `rules/distance.mjs#reachHeld`),
 * a GM online for a creature this client does not own, and the turn's Half-Action; then the condition chosen where
 * it holds both, the Half-Action and the use paid, the condition ended through the cure door (here, or on the GM's
 * client), and the Minor's own d20.
 */
async function useRecombobulator({ actor, item, device, name }) {
  if (refuseFalseHold(actor, name)) return null;
  const aimed = [...(game.user?.targets ?? [])].filter(t => t.actor);
  if (aimed.length > 1) return warn("OneTarget", { name });
  const token = aimed[0] ?? null;
  const target = token?.actor ?? actor;
  const self = !token || target === actor || target.uuid === actor.uuid;
  const legacy = await import("./legacy-uses.mjs");
  const open = legacy.curableConditionsOn(target, { only: device.cures?.only ?? [] });
  const own = tokenOf(actor);
  const feet = self ? 0 : (own && token ? feetBetweenTokens(own, token) : null);
  const reach = reachHeld((actor.readyWeapons?.() ?? []).map(w => ({ traits: w.system?.traits ?? [] })));
  const refused = cureRefusalAt({ open, feet, reach, self });
  if (refused) {
    const conditions = (device.cures?.only ?? []).map(c => game.i18n.localize(AZEROTH.conditions?.[c] ?? c)).join(", ");
    ui.notifications?.warn(game.i18n.format(refused, { target: token?.name ?? target.name, feet: Math.round(Number(feet) || 0), reach, device: name, conditions }));
    return null;
  }
  if (!self && gmAbsent([target.isOwner === true])) return warn("NoGM", { name });
  let id = open[0];
  if (open.length > 1) {
    const { chooseOption } = await import("../dice/workflows.mjs");
    const pick = await chooseOption(item, open.map(c => ({ key: c, name: game.i18n.localize(AZEROTH.conditions?.[c] ?? c), description: "" })), null,
      { label: "AZEROTH.Cure.End", prompt: words("ChooseCondition", { target: token?.name ?? target.name, device: name }) });
    if (!pick || !open.includes(pick.key)) return null;
    id = pick.key;
  }
  if (await budgetRefused(actor, "half")) return null;
  // Read again after the chooser: the item, its use and the condition may have moved while it stood open.
  if (actor.items.get(item.id) !== item || deviceBroken(item) || !deviceHasUse(deviceOf(item))) return warn("UsedUp", { name });
  if (!legacy.curableConditionsOn(target, { only: device.cures?.only ?? [] }).includes(id)) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.GearDevice.Refuse.NothingToEnd", { target: token?.name ?? target.name, device: name,
      conditions: game.i18n.localize(AZEROTH.conditions?.[id] ?? id) }));
    return null;
  }
  const turn = await payTurnRefundable(actor, "half");
  if (!turn) return null;
  const was = await spendUse(item, deviceOf(item));
  let ended = false;
  try {
    if (target.isOwner) ended = await legacy.cureHere(target, id);
    else {
      const done = await request({ op: "cure", actorUuid: actor.uuid, itemId: item.id, targetUuid: target.uuid, condition: id });
      ended = done?.ok === true && done.ended === true;
    }
  } catch (err) {
    console.warn("azeroth-rpg | a Recombobulator's cure", err);
  }
  const condition = game.i18n.localize(AZEROTH.conditions?.[id] ?? id);
  const targetName = token?.name ?? target.name;
  if (!ended) {
    await giveUseBack(item, was);
    await turn.giveBack();
    return warn("NotEnded", { name, target: targetName });
  }
  const lines = [words("Ended", { name: targetName, condition })];
  const die = await malfunctionDie(actor, item, device, name);
  if (die?.broken) lines.push(words("BurnedOut", { device: name, face: die.face }));
  return postLines(actor, name, lines, { key: item.system.identifier, name, actorUuid: actor.uuid, mode: "cure", condition: id,
    target: target.uuid, targetSceneId: token?.document?.parent?.id ?? null, targetTokenId: token?.document?.id ?? null,
    natural: die?.face ?? null, broken: die?.broken === true, ...tokenRecord(actor) });
}

/** The GM's side of a Recombobulator on a creature the user does not own: judged again, then ended. */
async function cureOnGM({ actor, item, device, data }) {
  const target = await fromUuid(data.targetUuid ?? "");
  const id = data.condition;
  if (target?.documentName !== "Actor" || !device.cures || !(device.cures.only ?? []).includes(id)) return { ok: false, reason: "Refused" };
  const legacy = await import("./legacy-uses.mjs");
  if (!legacy.curableConditionsOn(target, { only: device.cures.only }).includes(id)) return { ok: false, reason: "Refused" };
  return { ok: true, ended: await legacy.cureHere(target, id) };
}

/**
 * **THE GNOMISH CLOAKING DEVICE** (*Invisible for one minute, once a Short Rest*): a Half-Action and the use, then
 * the invisibility carrier the potions lay (`specialEquipment {key, state: "invisible"}`), so its lifecycle is
 * theirs (`effects/equipment-travel.mjs`): an attack, a cast or damage taken ends it, a newer invisibility replaces
 * it, and the world's clock ends it at its minute. Another consumable used leaves it standing, as it leaves the
 * Lesser Invisibility Potion's (MY READING: 08 gives the Device no such sentence).
 */
async function useCloak({ actor, item, device, name }) {
  const minutes = Math.trunc(Number(device.invisible?.minutes));
  if (!(minutes > 0)) return warn("Unread", { name });
  if (await budgetRefused(actor, "half")) return null;
  const turn = await payTurnRefundable(actor, "half");
  if (!turn) return null;
  const was = await spendUse(item, device);
  const seconds = minutes * 60;
  const key = item.system.identifier;
  let carrier = null;
  try {
    [carrier] = await actor.createEmbeddedDocuments("ActiveEffect", [{
      name, img: item.img, origin: item.uuid, transfer: false, disabled: false,
      description: item.system.description ?? "", system: { changes: [] },
      ...(spellTiming(actor, { value: seconds, units: "seconds" }) ?? {}),
      flags: { [NS]: { [SPECIAL_EQUIPMENT_FLAG]: { version: 1, key, result: null, expiresAt: (game.time?.worldTime ?? 0) + seconds,
        food: false, appearance: false, state: "invisible" } } }
    }]);
  } catch (err) {
    console.warn("azeroth-rpg | the Cloaking Device's carrier", err);
  }
  if (!carrier) {
    await giveUseBack(item, was);
    await turn.giveBack();
    return warn("NotLaid", { name, target: actor.name });
  }
  return postLines(actor, name, [words("Cloaked", { name: actor.name, minutes, device: name })],
    { key, name, actorUuid: actor.uuid, mode: "cloak", effectId: carrier.id, minutes, ...tokenRecord(actor) });
}

/* ------------------------------------------------------------------ */
/*  Phase 11: the Gyrofreeze Ice Reflector, when a blow lands             */
/* ------------------------------------------------------------------ */

/** The token row on an attack card that stands for this actor (the card's own `targets`). */
function rowActor(row) {
  return row?.sceneId && row?.tokenId ? game.scenes?.get(row.sceneId)?.tokens.get(row.tokenId)?.actor ?? null
    : row?.actorUuid ? fromUuidSync(row.actorUuid) : null;
}

/** The Gyrofreeze a creature carries that may answer a blow now: whole, held, unbroken, with a use, by id. */
export function standingReflector(actor) {
  return [...(actor?.items ?? [])]
    .filter(i => deviceOf(i)?.whenStruck?.condition && deviceHasUse(deviceOf(i)) && !deviceBroken(i)
      && (i.system?.quantity ?? 1) > 0 && guardPendingCustodyItem(i).ok)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))[0] ?? null;
}

/**
 * **WHEN A BLOW LANDS ON THE HOLDER** (*the attacker is **Slowed** until their next turn, once a Short Rest*):
 * asked from `effects/after-blow.mjs#afterBlow` by the client that wrote the blow, beside Frost Armor, and judged on
 * the active GM's client (`GEAR_DEVICE_QUERY`'s `struck`). With no GM online it says so and spends nothing. The
 * holder's own blow never answers itself. Answers the GM's answer, or null where nothing was asked.
 */
export async function requestReflector({ attacker, target, before, after, messageId } = {}) {
  if (!target?.isOwner || !attacker?.uuid || !messageId || attacker === target || attacker.uuid === target.uuid) return null;
  const item = standingReflector(target);
  if (!item) return null;
  if (gmAbsent([false])) {
    ui.notifications?.warn(words("StruckNoGM", { device: cardName(item), holder: target.name, attacker: attacker.name }));
    return null;
  }
  return request({ op: "struck", actorUuid: target.uuid, itemId: item.id, attackerUuid: attacker.uuid, before, after, messageId });
}

const struckQueues = new Map();

/** One answer a card at a time on the GM's client, so two Applies of one card cannot both claim it. */
async function struckOnGM({ actor, item, device, data }) {
  const key = String(data.messageId ?? "");
  const prior = struckQueues.get(key) ?? Promise.resolve();
  const task = prior.catch(() => {}).then(() => struckNow({ actor, item, device, data }));
  struckQueues.set(key, task);
  try { return await task; }
  finally { if (struckQueues.get(key) === task) struckQueues.delete(key); }
}

async function struckNow({ actor: holder, item, device, data }) {
  const attacker = await fromUuid(data.attackerUuid ?? "");
  const message = game.messages?.get(data.messageId ?? "");
  const flags = message?.flags?.[NS] ?? {};
  if (attacker?.documentName !== "Actor" || !message || !device.whenStruck?.condition) return { ok: false, reason: "Refused" };
  // The holder's own blow, a card the attacker did not speak, a row that is not the holder's: nothing answers.
  const sameCreature = attacker === holder || attacker.uuid === holder.uuid
    || (attacker.isToken !== true && holder.isToken !== true && attacker.id === holder.id);
  if (sameCreature || ChatMessage.getSpeakerActor(message.speaker)?.uuid !== attacker.uuid) return { ok: false, reason: "Refused" };
  const index = (flags.targets ?? []).findIndex(row => { const a = rowActor(row); return a === holder || a?.uuid === holder.uuid; });
  if (!blowLanded({ flags, index, before: Number(data.before), after: Number(data.after) })) return { ok: false, reason: "Refused" };
  if (!deviceHasUse(device) || deviceBroken(item)) return { ok: false, reason: "Refused" };
  const claims = Array.isArray(flags[STRUCK_CLAIMS_FLAG]) ? flags[STRUCK_CLAIMS_FLAG] : [];
  if (claims.some(c => c.holderUuid === holder.uuid && c.index === index)) return { ok: false, reason: "Claimed" };
  const name = cardName(item);
  const condition = device.whenStruck.condition;
  const record = { key: item.system.identifier, name, actorUuid: holder.uuid, mode: "whenStruck", holderUuid: holder.uuid,
    attackerUuid: attacker.uuid, messageUuid: message.uuid, index, condition, ...tokenRecord(holder) };
  // An attacker that cannot hold the condition takes nothing, and the use is kept (MY READING).
  if ((attacker.system?.conditionImmunities ?? []).includes(condition)) {
    await postLines(holder, name, [words("StruckImmune", { device: name, holder: holder.name, attacker: attacker.name })], { ...record, landed: false });
    return { ok: true, landed: false };
  }
  // The claim on the card first, then the use, then the condition; a condition that does not land gives the use back.
  await message.update({ [`flags.${NS}.${STRUCK_CLAIMS_FLAG}`]: [...claims, { holderUuid: holder.uuid, attackerUuid: attacker.uuid, index }] });
  const was = await spendUse(item, device);
  const { inflictCondition } = await import("./inflict.mjs");
  const landed = await inflictCondition({ victim: attacker, id: condition, by: holder, until: inflictSpan(device.whenStruck.until) });
  if (!landed?.landed) {
    await giveUseBack(item, was);
    await postLines(holder, name, [words("StruckImmune", { device: name, holder: holder.name, attacker: attacker.name })], { ...record, landed: false });
    return { ok: true, landed: false };
  }
  await postLines(holder, name, [words("Struck", { device: name, holder: holder.name, attacker: attacker.name })], { ...record, landed: true });
  return { ok: true, landed: true };
}

/* ------------------------------------------------------------------ */
/*  The active GM's side                                                */
/* ------------------------------------------------------------------ */

/** The token on a scene that stands for an actor (a linked token, or the unlinked one named). */
function tokenOn(scene, actor, tokenId = null) {
  if (!scene || !actor) return null;
  const named = tokenId ? scene.tokens.get(tokenId) : null;
  if (named && (named.actor === actor || named.actor?.uuid === actor.uuid || (named.actorLink && named.actorId === actor.id))) return named;
  return [...scene.tokens].find(t => t.actor === actor || t.actor?.uuid === actor.uuid || (t.actorLink && t.actorId === actor.id)) ?? null;
}

/** Each creature on the scene whose token stands inside the Region, by name then id. */
function creaturesInside(scene, region, { except = null } = {}) {
  return [...scene.tokens]
    .filter(t => t.actor && t.id !== except && t.testInsideRegion?.(region))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)) || String(a.id).localeCompare(String(b.id)));
}

/**
 * The GM's handler: `area` (the Mortar and the cones), `lower` (the Shrink Ray on a creature the user does not
 * own) and `dispense` (the Bomb Dispenser's carrier and first bomb). Each is judged again here before it writes.
 */
export async function gearDeviceQueryHandler(data = {}, { user } = {}) {
  if (!writer() || !user?.active) return { ok: false, reason: "Refused" };
  const actor = await fromUuid(data.actorUuid ?? "");
  const item = actor?.items?.get(data.itemId ?? "") ?? null;
  const device = deviceOf(item);
  if (!actor || !device || !actor.testUserPermission(user, "OWNER")) return { ok: false, reason: "Refused" };
  if (data.op === "lower") {
    const victim = await fromUuid(data.victimUuid ?? "");
    const message = await fromUuid(data.messageUuid ?? "");
    // The hit must be on a card the user made with this ray, at this creature.
    const rec = message?.flags?.[NS]?.[DEVICE_CARD_FLAG];
    if (!victim || !device.lowers || message?.author?.id !== user.id || rec?.hit !== true || rec?.target !== victim.uuid) return { ok: false, reason: "Refused" };
    return layLowers({ victim, by: actor, item, device });
  }
  if (data.op === "area") return landArea({ actor, item, device, data });
  if (data.op === "dispense") return startDispenser({ actor, item, device, data });
  if (data.op === "cure") return cureOnGM({ actor, item, device, data });
  if (data.op === "struck") return struckOnGM({ actor, item, device, data });
  if (data.op === "guard") return guardOnGM({ actor, item, device, data, user });
  if (data.op === "remote") return remoteOnGM({ actor, item, device, data });
  return { ok: false, reason: "Refused" };
}

async function landArea({ actor, item, device, data }) {
  const scene = game.scenes.get(data.sceneId ?? "");
  const token = tokenOn(scene, actor, data.tokenId);
  const origin = data.origin;
  if (!scene || !token || !device.area || !Number.isFinite(origin?.x) || !Number.isFinite(origin?.y)) return { ok: false, reason: "Refused" };
  // The Mortar again: set up where the token stands, not this turn, and the point inside its reach.
  if (device.setUp) {
    const now = { sceneId: scene.id, tokenId: token.id, x: token.x, y: token.y, ...fightNow(actor) };
    if (mortarStep(item.getFlag(NS, SETUP_FLAG) ?? null, now) !== "fire") return { ok: false, reason: "Refused" };
    const feet = feetBetweenFootprints(footprintOf(token), { kind: "points", points: [origin], elevation: token.elevation ?? 0 }, scene.grid);
    if (!Number.isFinite(feet) || feet > Number(device.aim) + 0.01) return { ok: false, reason: "Refused" };
  }
  const name = cardName(item);
  const { placeArea } = await import("../canvas/regions.mjs");
  const region = await placeArea({ item, areaText: device.area, name, scene, origin, rotation: Number(data.rotation) || 0, token, attach: false,
    color: device.damage?.type === "fire" ? "#c1440e" : device.inflicts?.length ? "#4a90d9" : "#8b6b3a",
    flags: { [DEVICE_CARD_FLAG]: { key: item.system.identifier, actorUuid: actor.uuid } } });
  if (!region) return { ok: false, reason: "Refused" };
  // A cone from the user does not catch the user (MY READING); a Mortar's blast catches whoever stands in it.
  const cone = /cone/i.test(device.area);
  const struck = creaturesInside(scene, region, { except: cone ? token.id : null });
  const lines = [];
  const spell = { name, school: null, item: true, isSpell: false };
  try {
    for (const t of struck) {
      const victim = t.actor;
      if (Number(device.damage?.amount) > 0) {
        lines.push(...await strikeFromArea({ actor: victim, caster: actor, spell, damage: { rating: Number(device.damage.amount), school: device.damage.type ?? "physical" } }));
      }
      for (const row of device.inflicts ?? []) {
        if (!row.condition || row.onFail === true) continue;
        const laid = await applyCondition(victim, row.condition, { until: inflictSpan(row.until) });
        if (laid) lines.push(words("Laid", { name: victim.name, condition: game.i18n.localize(AZEROTH.conditions?.[row.condition] ?? row.condition) }));
      }
    }
  } catch (err) {
    // A strike that threw leaves no area standing on the scene (the 0.19.5 final review); the error still goes up.
    if (scene.regions.has(region.id)) await region.delete().catch(() => {});
    throw err;
  }
  if (!struck.length) lines.push(words("NoneInside", { device: name }));
  const record = { key: item.system.identifier, name, actorUuid: actor.uuid, mode: "area", sceneId: scene.id, tokenId: token.id,
    origin: { x: origin.x, y: origin.y }, rotation: Number(data.rotation) || 0, area: device.area, struck: struck.map(t => t.actor.uuid),
    // Where the area lay, for the card's picture: the Region is taken away below (Phase 13).
    shape: regionShapeRecord(region.shapes?.[0] ?? null) };
  if (scene.regions.has(region.id)) await region.delete();
  const message = await postLines(actor, name, lines, record);
  return { ok: true, messageId: message?.id ?? null };
}

async function startDispenser({ actor, item, device, data }) {
  const scene = game.scenes.get(data.sceneId ?? "");
  const token = tokenOn(scene, actor, data.tokenId);
  if (!scene || !token || !device.dispenses) return { ok: false, reason: "Refused" };
  if ([...actor.effects].some(e => e.flags?.[NS]?.[DISPENSER_FLAG]?.item === item.uuid)) return { ok: false, reason: "Refused" };
  const record = { version: 1, item: item.uuid, name: cardName(item), sceneId: scene.id, tokenId: token.id,
    started: game.time.worldTime, lastStep: 0, dropped: 0, max: dispenserMax(device.dispenses.minutes ?? 1), lastKey: null, device: foundry.utils.deepClone(device) };
  const [carrier] = await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: record.name, img: item.img, origin: item.uuid, transfer: false, disabled: false, system: { changes: [] },
    ...(minuteSpan(actor, device.dispenses.minutes ?? 1) ?? {}),
    flags: { [NS]: { [DISPENSER_FLAG]: record } }
  }]);
  if (!carrier) return { ok: false, reason: "Refused" };
  const fight = fightNow(actor);
  const message = await dropFrom(actor, carrier, fight.combat ? `${fight.combat}.${fight.round}` : "t0", 1);
  return { ok: true, messageId: message?.id ?? null };
}

/**
 * Drop `drops` bombs at the user's feet: each creature within the blast of the token's centre, the user
 * included (MY READING: *at your feet*), takes the bomb's own Test card.
 */
async function dropFrom(actor, carrier, key, steps = 1) {
  const record = carrier?.flags?.[NS]?.[DISPENSER_FLAG];
  const { drops, next } = dispenserDrops(record, { key, steps });
  if (!drops) return null;
  await carrier.setFlag(NS, DISPENSER_FLAG, next);
  const scene = game.scenes.get(record.sceneId ?? "") ?? canvas?.scene ?? null;
  const token = tokenOn(scene, actor, record.tokenId);
  const device = record.device;
  const check = deviceCheck(device);
  if (!token || !check) return postLines(actor, record.name, [words("NoDrop", { device: record.name })], { key: "dispenser", mode: "drop", actorUuid: actor.uuid });
  const centre = token.getCenterPoint?.() ?? { x: token.x, y: token.y };
  const { placeArea } = await import("../canvas/regions.mjs");
  let message = null;
  for (let n = 0; n < drops; n++) {
    const region = await placeArea({ areaText: device.area, name: record.name, scene, origin: centre, rotation: 0, token, attach: false, color: "#8b6b3a",
      flags: { [DEVICE_CARD_FLAG]: { key: "dispenser", actorUuid: actor.uuid } } });
    if (!region) continue;
    const caught = creaturesInside(scene, region);
    const dropRecord = { key: "goblin-bomb-dispenser", name: record.name, actorUuid: actor.uuid, mode: "drop", sceneId: scene.id, tokenId: token.id,
      origin: { x: centre.x, y: centre.y }, area: device.area, drop: (record.dropped ?? 0) + n + 1, struck: caught.map(t => t.actor.uuid),
      shape: regionShapeRecord(region.shapes?.[0] ?? null) };
    if (scene.regions.has(region.id)) await region.delete();
    message = await postLines(actor, record.name, [words("Drop", { device: record.name, bomb: device.dispenses?.name ?? "", n: dropRecord.drop, max: record.max, count: caught.length })], dropRecord);
    for (const t of caught) {
      await postDeviceTest({ actor: t.actor, token: t, check, caster: actor, device: { name: device.dispenses?.name ?? record.name },
        dc: device.resist?.dc ?? null, escape: null, record: dropRecord,
        text: game.i18n.format("AZEROTH.GearDevice.Test.Bomb", { name: t.actor.name, bomb: device.dispenses?.name ?? "", resilience: resilienceWord(device.resist?.resilience), dc: device.resist?.dc ?? "—" }) });
    }
  }
  return message;
}

/**
 * Whether core's expiry registry has already taken this carrier off and is deleting it: tracked for expiry, no
 * longer registered, and its span run out (the special-equipment cleaner's own reading). A write on it then
 * races core's delete, so the dispenser leaves it alone: its minute is over and it drops nothing more.
 */
function coreDeleting(effect) {
  const registry = foundry.documents.ActiveEffect?.registry ?? CONFIG.ActiveEffect.documentClass.registry;
  return effect?.isExpiryTrackable === true && registry?.has?.(effect) !== true && Number(effect?.duration?.remaining) <= 0;
}

/** One dispenser pass at a time on this client, so two clock moves in a row never drop the same step twice. */
let dispensing = Promise.resolve();
function oneDispenserPass(task) {
  const run = dispensing.then(task, task);
  dispensing = run.catch(err => console.warn("azeroth-rpg | the Bomb Dispenser's drop failed", err));
  return run;
}

/** The start of the user's own turn in a fight (`AzerothCombat#_onStartTurn`, the active GM's client). */
export async function dispenserTurnStart(combat, combatant) {
  if (!writer() || !combatant?.actor) return;
  return oneDispenserPass(() => dispenserTurnStartNow(combat, combatant));
}

async function dispenserTurnStartNow(combat, combatant) {
  const actor = combatant.actor;
  for (const carrier of [...actor.effects].filter(e => e.flags?.[NS]?.[DISPENSER_FLAG])) {
    if (!actor.effects.has(carrier.id) || coreDeleting(carrier)) continue;
    await dropFrom(actor, carrier, `${combat.id}.${combat.round}`, 1);
  }
}

/**
 * Out of a fight, a bomb for each six seconds the world's clock passes. A carrier whose minute the clock has
 * already passed is being deleted by core and drops nothing more (MY READING: a clock moved past the minute's
 * end in one step ends the dispenser there).
 */
export async function dispenserClock() {
  if (!writer()) return;
  return oneDispenserPass(dispenserClockNow);
}

async function dispenserClockNow() {
  const actors = [...game.actors];
  for (const scene of game.scenes) for (const t of scene.tokens) if (!t.actorLink && t.actor) actors.push(t.actor);
  for (const actor of actors) {
    if (fightNow(actor).combat) continue;
    for (const carrier of [...actor.effects].filter(e => e.flags?.[NS]?.[DISPENSER_FLAG])) {
      const record = carrier.flags[NS][DISPENSER_FLAG];
      const step = Math.floor((game.time.worldTime - Number(record.started ?? 0)) / TURN_SECONDS);
      const last = Math.max(0, Math.trunc(Number(record.lastStep)) || 0);
      if (!(step > last) || !actor.effects.has(carrier.id) || coreDeleting(carrier)) continue;
      await carrier.setFlag(NS, DISPENSER_FLAG, { ...record, lastStep: step });
      await dropFrom(actor, actor.effects.get(carrier.id), `t${step}`, step - last);
    }
  }
}

export function registerGearDevices() {
  CONFIG.queries[GEAR_DEVICE_QUERY] = gearDeviceQueryHandler;
  Hooks.on("updateWorldTime", () => { if (writer()) void dispenserClock(); });
  // Phase 12: a Dragonling's carrier deleted for ANY reason (its hour, the Long Rest, a hand, a replacement) collapses
  // its creature; the creature deleted first (the banner's Dismiss) deletes its carrier.
  Hooks.on("deleteActiveEffect", (effect, options) => {
    if (!writer() || !effect?.flags?.[NS]?.[GUARD_FLAG] || options?.[GUARD_GONE_OPTION]) return;
    void collapseGuard(effect.flags[NS][GUARD_FLAG]).catch(err => console.warn("azeroth-rpg | a Dragonling's collapse", err));
  });
  Hooks.on("deleteActor", (actor, options) => {
    if (!writer() || options?.[GUARD_GONE_OPTION]) return;
    const bond = actor?.flags?.[NS]?.bond;
    if (bond?.until !== DEVICE_UNTIL) return;
    void carrierGone(actor.uuid, bond.ownerUuid).catch(err => console.warn("azeroth-rpg | a Dragonling's carrier", err));
  });
  // A GM marks a door wall mechanical on core's wall sheet (Phase 12): the Universal Remote works only such a door.
  Hooks.on("renderWallConfig", (app, element) => markMechanicalField(app, element));
}

/* ------------------------------------------------------------------ */
/*  Phase 12: the Dragonlings, the Repair Bot, the Universal Remote    */
/* ------------------------------------------------------------------ */

/**
 * **A DRAGONLING** (08 §13: *A clockwork fighter that guards you for an hour. It has 8 Health and attacks for 2*; MY
 * READING, D-2558): a creature bound to the user through the one bond door (`documents/bound.mjs#bindQueryHandler`,
 * kind `summon`, `until: "device"`), its block `rules/bound.mjs#deviceGuardBlock`, placed beside the user on the
 * user's side and in the user's fight through the summon door, acting on the user's Initiative
 * (`AzerothCombatant#derivedInitiative` reads the bond). Its CARRIER on the user (`GUARD_FLAG`) is its clock: the hour,
 * the user's Long Rest, the banner's Dismiss and a deletion for any reason collapse it. One a user: a second Use
 * replaces the first. Judged before anything is spent: the user's token on the board, a GM online (only a GM makes a
 * world actor), the turn's Half-Action; a failure on the GM's client gives the Half-Action back.
 */
async function useDragonling({ actor, item, device, name }) {
  const g = device.guards;
  if (!(Number(g?.health) > 0) || !guardSpan(g)) return warn("Unread", { name });
  const token = tokenOf(actor);
  if (!token) return warn("NoToken", { name });
  if (gmAbsent([false])) return warn("NoGMWorld", { name });
  if (await budgetRefused(actor, "half")) return null;
  const { paidStampFor, giveBackTurn } = await import("./turn-refund.mjs");
  const paid = paidStampFor(actor, "half");
  if (!await payTurn(actor, "half")) return null;
  const result = await request({ op: "guard", actorUuid: actor.uuid, itemId: item.id, sceneId: token.document.parent.id, tokenId: token.document.id });
  if (!result?.ok) {
    await giveBackTurn(actor, { action: "half", paid, landed: false });
    return warn("GuardNotMade", { name });
  }
  const lines = [words("GuardMade", { name: actor.name, device: name, health: g.health, damage: g.damage, hours: g.hours })];
  if (result.replaced) lines.push(words("GuardReplaced", { device: name }));
  return postLines(actor, name, lines, { key: item.system.identifier, name, actorUuid: actor.uuid, mode: "guard",
    creatureUuid: result.creatureUuid, creatureTokenId: result.creatureTokenId ?? null, effectId: result.effectId,
    health: g.health, damage: g.damage, hours: g.hours, replaced: result.replaced ?? 0, ...tokenRecord(actor) });
}

/** The GM's half of a Dragonling: judged again, the creature made and placed, the carrier laid, the old one dismissed. */
async function guardOnGM({ actor, item, device, data, user }) {
  const g = device.guards;
  const span = guardSpan(g);
  const scene = game.scenes.get(data.sceneId ?? "");
  const token = tokenOn(scene, actor, data.tokenId);
  if (!span || !(Number(g?.health) > 0) || !scene || !token || deviceBroken(item)) return { ok: false, reason: "Refused" };
  const prior = guardsReplaced([...actor.effects].map(e => ({ id: e.id, flags: e.flags })));
  const { bindQueryHandler } = await import("../documents/bound.mjs");
  const { summonQueryHandler } = await import("../documents/summon.mjs");
  const block = { name: item.name, img: item.img, system: deviceGuardBlock({ name: item.name, health: g.health, damage: g.damage }) };
  let creature = null;
  try {
    const made = await bindQueryHandler({ ownerUuid: actor.uuid, block, kind: "summon", until: DEVICE_UNTIL, sourceName: item.name }, { user });
    creature = made?.uuid ? await fromUuid(made.uuid) : null;
    if (!creature) return { ok: false, reason: "Refused" };
    await summonQueryHandler({ summonerUuid: actor.uuid, actorUuid: creature.uuid, sceneId: scene.id }, { user });
    const record = { version: 1, key: item.system.identifier, name: item.name, creatureUuid: creature.uuid, itemUuid: item.uuid,
      health: g.health, damage: g.damage, hours: g.hours };
    const [carrier] = await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: item.name, img: item.img, origin: item.uuid, transfer: false, disabled: false,
      system: { changes: [] }, ...(spellTiming(actor, span) ?? {}),
      flags: { [NS]: { [GUARD_FLAG]: record } }
    }]);
    if (!carrier) throw new Error("the Dragonling's carrier was not laid");
    const old = prior.filter(id => actor.effects.has(id));
    if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old);
    const placed = scene.tokens.find(t => t.actorId === creature.id) ?? null;
    return { ok: true, creatureUuid: creature.uuid, creatureTokenId: placed?.id ?? null, effectId: carrier.id, replaced: old.length };
  } catch (err) {
    console.warn("azeroth-rpg | a Dragonling was not made", err);
    if (creature) await collapseGuard({ creatureUuid: creature.uuid }).catch(() => null);
    return { ok: false, reason: "Refused" };
  }
}

/** A Dragonling taken off every scene and every fight, then deleted (its carrier is gone, or never stood). */
async function collapseGuard(record) {
  const creature = record?.creatureUuid ? await fromUuid(record.creatureUuid) : null;
  if (!creature || creature.documentName !== "Actor" || !game.actors?.has(creature.id)) return false;
  const { takeTokensOff } = await import("../documents/bound.mjs");
  // The token's delete carries the collapse's picture (`rules/item-use-animations.mjs#deviceGuardFallRecords`).
  await takeTokensOff(creature, { deleteOptions: { [ITEM_GUARD_FALL_OPTION]: true } });
  if (game.actors.has(creature.id)) await creature.delete({ [GUARD_GONE_OPTION]: true });
  return true;
}

/** A Dragonling deleted first (a Dismiss, a GM's hand): the carrier on its user goes with it. */
async function carrierGone(creatureUuid, ownerUuid) {
  const owner = ownerUuid ? await fromUuid(ownerUuid) : null;
  if (!owner?.effects) return;
  const ids = [...owner.effects].filter(e => e.flags?.[NS]?.[GUARD_FLAG]?.creatureUuid === creatureUuid).map(e => e.id);
  if (ids.length) await owner.deleteEmbeddedDocuments("ActiveEffect", ids, { [GUARD_GONE_OPTION]: true });
}

/**
 * **A DRAGONLING ENDS AT ITS USER'S LONG REST** (MY READING: *guards you for an hour*, and a Long Rest is eight): the
 * user's carriers are deleted here, on the resting client, and the GM's `deleteActiveEffect` hook collapses each.
 */
export async function endGuardsAtLongRest(actor) {
  if (!actor?.isOwner || !actor.effects) return 0;
  const ids = guardsReplaced([...actor.effects].map(e => ({ id: e.id, flags: e.flags }))).filter(id => actor.effects.has(id));
  if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  return ids.length;
}

/**
 * **THE FIELD REPAIR BOT 74A MENDS AT A REST** (08 §13: *A clockwork smith that mends gear you give it during a rest*;
 * MY READING, D-2558): at a Short or a Long Rest, a user holding a bot that is not broken has every held thing a door
 * has marked broken mended (`rules/gear-devices.mjs#mendPlan`): a Device's break (`deviceBroken`) and an Unreliable
 * weapon's damage. It has no Use of its own, and the mechanical leg keeps its own repair. Posts a card naming what
 * was mended; posts nothing where nothing was broken.
 *
 * @param {Actor} actor
 * @param {"short"|"long"} rest
 */
export async function mendAtRest(actor, rest = "short") {
  if (!actor?.isOwner || !actor.items) return null;
  const physical = [...actor.items].filter(i => ["gear", "weapon", "armor"].includes(i.type));
  const plan = mendPlan(physical.map(i => ({
    id: i.id, name: i.name, type: i.type, identifier: i.system?.identifier ?? "",
    broken: deviceBroken(i), unreliable: Boolean(unreliableDamage(i)), mends: deviceOf(i)?.mends === true
  })));
  if (!plan.bot || !plan.mend.length) return null;
  const mended = [];
  for (const row of plan.mend) {
    const item = actor.items.get(row.id);
    if (!item) continue;
    try {
      if (row.broken) await item.unsetFlag(NS, DEVICE_BROKEN);
      if (row.unreliable) await item.unsetFlag(NS, UNRELIABLE_DAMAGE);
      if (!deviceBroken(item) && !unreliableDamage(item)) mended.push(item);
    } catch (err) {
      console.warn("azeroth-rpg | the Repair Bot's mending", err);
    }
  }
  if (!mended.length) return null;
  const bot = actor.items.get(plan.bot.id);
  const name = cardName(bot);
  return postLines(actor, name, [words("Mended", { name: actor.name, device: name, items: mended.map(i => cardName(i)).join(", ") })],
    { key: bot?.system?.identifier ?? "", name, actorUuid: actor.uuid, mode: "mend", rest, items: mended.map(i => i.uuid), ...tokenRecord(actor) });
}

/**
 * **THE GNOMISH UNIVERSAL REMOTE** (08 §13: *Works a mechanical door, lift or lock at 100 feet*; MY READING, D-2558):
 * the user presses a door on the board (`canvas/place.mjs#pickPoint`), and the Remote opens, closes, locks or unlocks
 * it, a door the GM has marked mechanical on its wall sheet, within its feet of the user. Judged whole before anything
 * is spent (`rules/gear-devices.mjs#remoteJudgement`), the move chosen where two are open, then the Half-Action, then
 * the wall written on the GM's client (a wall is the GM's) and judged again there. A lift is not built (O-960).
 */
async function useRemote({ actor, item, device, name }) {
  const w = device.works;
  if (!(Number(w?.feet) > 0)) return warn("Unread", { name });
  const token = tokenOf(actor);
  if (!token) return warn("NoToken", { name });
  if (gmAbsent([false])) return warn("NoGMWorld", { name });
  if (await budgetRefused(actor, "half")) return null;
  const scene = token.document.parent;
  const { pickPoint } = await import("../canvas/place.mjs");
  const point = await pickPoint({ sceneId: scene.id, hint: words("PickDoor", { device: name, feet: w.feet }) });
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  const judged = judgeRemote({ scene, token: token.document, point, device });
  if (judged.refusal) { ui.notifications?.warn(game.i18n.format(judged.refusal, { device: name, feet: w.feet })); return null; }
  let move = judged.moves[0];
  if (judged.moves.length > 1) {
    const { chooseOption } = await import("../dice/workflows.mjs");
    const pick = await chooseOption(item, judged.moves.map(m => ({ key: m, name: game.i18n.localize(`AZEROTH.GearDevice.RemoteMove.${m}`), description: "" })), null,
      { label: "AZEROTH.GearDevice.RemoteWork", prompt: words("RemoteChoose", { device: name }) });
    if (!pick || !judged.moves.includes(pick.key)) return null;
    move = pick.key;
  }
  if (await budgetRefused(actor, "half")) return null;
  const { paidStampFor, giveBackTurn } = await import("./turn-refund.mjs");
  const paid = paidStampFor(actor, "half");
  if (!await payTurn(actor, "half")) return null;
  const result = await request({ op: "remote", actorUuid: actor.uuid, itemId: item.id, sceneId: scene.id, tokenId: token.document.id,
    wallId: judged.wall.id, point: { x: point.x, y: point.y }, move });
  if (!result?.ok) {
    await giveBackTurn(actor, { action: "half", paid, landed: false });
    return warn("RemoteFailed", { name });
  }
  return postLines(actor, name, [game.i18n.format(`AZEROTH.GearDevice.RemoteDid.${move}`, { name: actor.name, device: name })],
    { key: item.system.identifier, name, actorUuid: actor.uuid, mode: "remote", move, wallId: judged.wall.id,
      doorState: REMOTE_MOVES[move], feet: judged.feet, ...tokenRecord(actor),
      // The door pressed, for the card's picture (Phase 13): half a square about the point picked.
      cue: { x: point.x, y: point.y, radius: (Number(scene.grid?.size) || 100) / 2 } });
}

/** The Remote's judgement over a scene's walls, the same on both clients. */
function judgeRemote({ scene, token, point, device }) {
  const w = device.works;
  const size = Number(scene?.grid?.size) || 100;
  const walls = [...(scene?.walls ?? [])].map(d => ({ id: d.id, door: d.door, ds: d.ds, c: [...(d.c ?? [])], doc: d }));
  const wall = doorAt(walls, point, size);
  if (!wall) return { refusal: "AZEROTH.GearDevice.Refuse.NoDoorThere" };
  const centre = { x: token.x + ((token.width ?? 1) * size) / 2, y: token.y + ((token.height ?? 1) * size) / 2 };
  const near = nearestOnSegment(centre, wall.c);
  const from = footprintOf(token);
  const feet = from ? feetBetweenFootprints(from, { kind: "points", points: [near], elevation: token.elevation ?? 0 }, scene.grid) : null;
  const verdict = remoteJudgement({ door: wall.door, ds: wall.ds, mechanical: wall.doc.flags?.[NS]?.[MECHANICAL_WALL_FLAG] === true,
    feet, reach: w.feet, things: w.things ?? [] });
  return verdict.refusal ? verdict : { ...verdict, wall, feet };
}

/** The GM's half of the Remote: the same judgement, then the door's state written. */
async function remoteOnGM({ actor, item, device, data }) {
  const scene = game.scenes.get(data.sceneId ?? "");
  const token = tokenOn(scene, actor, data.tokenId);
  const point = data.point;
  if (!scene || !token || deviceBroken(item) || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return { ok: false, reason: "Refused" };
  const judged = judgeRemote({ scene, token, point, device });
  if (judged.refusal || judged.wall?.id !== data.wallId || !judged.moves.includes(data.move)) return { ok: false, reason: "Refused" };
  const ds = REMOTE_MOVES[data.move];
  await scene.walls.get(data.wallId)?.update({ ds });
  return scene.walls.get(data.wallId)?.ds === ds ? { ok: true } : { ok: false, reason: "Refused" };
}

/** The GM's *Mechanical door* box on core's wall sheet (WallConfig, 14.367), read by the Remote. */
function markMechanicalField(app, element) {
  const wall = app?.document;
  const root = element instanceof HTMLElement ? element : element?.[0];
  if (!game.user?.isGM || !wall || !root || root.querySelector("[data-azeroth-mechanical]")) return;
  const door = root.querySelector('[name="door"]')?.closest(".form-group");
  if (!door) return;
  const group = document.createElement("div");
  group.className = "form-group";
  group.dataset.azerothMechanical = "";
  const id = `${app.id}-azeroth-mechanical`;
  const label = document.createElement("label");
  label.htmlFor = id;
  label.textContent = game.i18n.localize("AZEROTH.GearDevice.MechanicalDoor");
  const fields = document.createElement("div");
  fields.className = "form-fields";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.id = id;
  box.name = `flags.${NS}.${MECHANICAL_WALL_FLAG}`;
  box.checked = wall.flags?.[NS]?.[MECHANICAL_WALL_FLAG] === true;
  fields.append(box);
  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = game.i18n.localize("AZEROTH.GearDevice.MechanicalDoorHint");
  group.append(label, fields, hint);
  door.after(group);
}
