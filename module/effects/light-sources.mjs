/**
 * **LIGHT, PUT OUT AND SHUTTER** (08 §11, 09 §3; D-2591 to D-2593). `rules/light-sources.mjs` is the
 * law, `canvas/token-light.mjs` draws what is lit.
 *
 * A lit light is one Active Effect on its bearer, timed on the world's clock, so core's own expiry
 * puts a torch out when its hour has passed: in a fight, over a rest, or when the GM moves the time.
 *
 * **The effect is written before the fuel is spent**, and taken off again where the fuel cannot be:
 * a torch marked off that never lit is a loss nobody at the table can see.
 *
 * **Every way a light ends goes through one hook.** Put out, burnt down, or its effect deleted off the
 * sheet by hand, `deleteActiveEffect` on the client that deleted it writes back what is left. An item
 * dropped, given away or deleted takes its effect with it, but for a torch, a candle or a flare lit off
 * a stack: that one was marked off as it was lit and burns on (`rules/light-sources.mjs#endsWithItem`).
 *
 * Which hand holds it, and what lighting it costs in a fight, stay the table's call: no Half-Action
 * is spent here.
 */

import { actorInWorld } from "../canvas/in-world.mjs";
import { shownName } from "../helpers/identify-words.mjs";
import { spendOne } from "../rules/consumables.mjs";
import { dispersionRefusal } from "../rules/dispersion.mjs";
import {
  FUEL, arrivingLight, endsWithItem, isLampOil, lightPlan, lightSourceOf, secondsLeft, settlePlan
} from "../rules/light-sources.mjs";
import { acquireConsumableUse } from "./consumable-use-lock.mjs";
import { clockWords } from "./daylight.mjs";
import { spanWords } from "./world-clock.mjs";

const NS = "azeroth-rpg";
export const LIGHT_FLAG = "light";

/** On a delete the light's own fuel must not be read from: an undo, or the item itself is gone. */
const NO_SETTLE = "azerothLightNoSettle";

const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));
const warn = (key, data) => { ui.notifications?.warn(t(key, data)); return null; };
const recordOf = effect => effect?.flags?.[NS]?.[LIGHT_FLAG] ?? null;
const fuelOf = item => item?.flags?.[NS]?.[LIGHT_FLAG] ?? null;

/**
 * The effect this item burns under, switched off by hand or not. A torch whose stack was merged into
 * another, or dropped, is put out from the row of whatever stack of torches is still carried.
 */
export function lightEffectOf(actor, item) {
  if (!item?.id) return null;
  const effects = [...(actor?.effects ?? [])].filter(recordOf);
  const own = effects.find(e => recordOf(e).itemId === item.id);
  if (own) return own;
  const source = lightSourceOf(item);
  if (source?.fuel !== FUEL.self) return null;
  return effects.find(e => recordOf(e).key === source.key && !actor.items?.get(recordOf(e).itemId)) ?? null;
}

/** The flask a lamp is filled from: the first the actor holds, by id, so two clients choose alike. */
const flaskOf = actor => [...(actor?.items ?? [])].filter(isLampOil).sort((a, b) => (a.id < b.id ? -1 : 1))[0] ?? null;

const planFor = (actor, item) => lightPlan({
  source: lightSourceOf(item), quantity: item?.system?.quantity, flag: fuelOf(item),
  lit: lightEffectOf(actor, item) !== null, oil: flaskOf(actor) !== null
});

/** What to write under the item's light flag: the whole record, or its removal. */
const flagWrite = flag => ({
  [`flags.${NS}.${LIGHT_FLAG}`]: flag === null
    ? foundry.data.operators.ForcedDeletion.create()
    : foundry.data.operators.ForcedReplacement.create(flag)
});

/** Settlements still being written, by actor: a lamp lit again at once reads the oil it was left with. */
const settling = new Map();

/** Light it. Everything is judged before anything is written. */
export async function lightItem({ actor, item } = {}) {
  if (!actor?.isOwner || !item) return null;
  const dispersed = dispersionRefusal(actor, "gear");
  if (dispersed) return warn(dispersed);
  const release = acquireConsumableUse(actor);
  if (!release) return warn("AZEROTH.Use.Busy");
  try {
    await settling.get(actor.uuid);
    const source = lightSourceOf(item);
    const plan = planFor(actor, item);
    if (plan.refusal) return warn(`AZEROTH.Light.Refuse.${plan.refusal}`, { name: shownName(item) });
    const flask = plan.flask ? flaskOf(actor) : null;

    const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: t("AZEROTH.Light.EffectName", { name: shownName(item) }), img: item.img, origin: item.uuid,
      showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.NEVER,
      ...(plan.seconds === null ? {} : { duration: { value: plan.seconds, units: "seconds" }, start: { time: game.time.worldTime } }),
      flags: { [NS]: { [LIGHT_FLAG]: { key: source.key, itemId: item.id, seconds: plan.seconds, shuttered: false } } }
    }]);
    if (!effect) return null;

    if (!(await spendFuel(item, plan.item, flask))) {
      await effect.delete({ [NO_SETTLE]: true });
      return warn("AZEROTH.Light.Failed", { name: shownName(item) });
    }
    return effect;
  } finally {
    release();
  }
}

/**
 * Mark the fuel off, true where every write landed. **The light itself is written before the flask is
 * poured**, so a lamp whose own write fails has cost no oil; where the flask cannot be marked off the
 * lamp's record is put back as it was.
 */
export async function spendFuel(item, write, flask) {
  const before = fuelOf(item);
  let marked = false;
  try {
    if (write) {
      const update = {};
      if (write.quantity !== undefined) update["system.quantity"] = write.quantity;
      if (write.flag !== undefined) Object.assign(update, flagWrite(write.flag));
      marked = Boolean(await item.update(update));
      if (!marked) return false;
    }
    if (!flask) return true;
    const left = spendOne(flask.system.quantity);
    if (left?.delete ? await flask.delete() : await flask.update({ "system.quantity": left.quantity })) return true;
  } catch (error) {
    console.warn("azeroth-rpg | A light's fuel was not marked off.", error);
  }
  if (marked && flask) await item.update(flagWrite(before)).catch(() => {});
  return false;
}

/**
 * Put it out. What is left of its fuel is written by the one hook every ending goes through. Under the
 * lock Light takes, and the effect looked up inside it, so a second press finds nothing left to delete.
 */
export async function putOut({ actor, item } = {}) {
  if (!actor?.isOwner || !lightEffectOf(actor, item)) return null;
  const release = acquireConsumableUse(actor);
  if (!release) return warn("AZEROTH.Use.Busy");
  try {
    return await (lightEffectOf(actor, item)?.delete() ?? null);
  } finally {
    release();
  }
}

/** Close or open the hood of a lit lantern. */
export async function shutterLight({ actor, item } = {}) {
  const effect = lightEffectOf(actor, item);
  if (!actor?.isOwner || !effect || !lightSourceOf(item)?.shutter) return null;
  return effect.update({ [`flags.${NS}.${LIGHT_FLAG}.shuttered`]: recordOf(effect).shuttered !== true });
}

/** What an ended light leaves in the thing that shed it. */
async function settle(effect) {
  const record = recordOf(effect);
  const actor = effect.parent;
  const item = actor?.items?.get(record.itemId) ?? null;
  if (!item || !actorInWorld(actor)) return;
  const remaining = secondsLeft({ start: effect.start?.time, seconds: record.seconds, now: game.time.worldTime });
  const plan = settlePlan({ source: lightSourceOf(item), quantity: item.system.quantity, flag: fuelOf(item), remaining });
  if (plan?.delete) await item.delete();
  else if (plan && (plan.flag !== null || fuelOf(item))) await item.update(flagWrite(plan.flag));
}

/**
 * What the Gear row draws for a light, or null for anything else.
 *
 * @returns {{lit: boolean, refusal: string|null, status: string|null, shutter: {closed: boolean}|null}|null}
 */
export function lightRow(actor, item) {
  const source = lightSourceOf(item);
  if (!source) return null;
  const effect = lightEffectOf(actor, item);
  if (effect) {
    const { seconds, shuttered } = recordOf(effect);
    const until = seconds === null || seconds === undefined ? null : (effect.start?.time ?? 0) + seconds;
    return {
      lit: true, refusal: null,
      status: until === null ? t("AZEROTH.Light.Status.Lit") : t("AZEROTH.Light.Status.LitUntil", { time: clockWords(until) }),
      shutter: source.shutter ? { closed: shuttered === true } : null
    };
  }
  const plan = planFor(actor, item);
  const dispersed = dispersionRefusal(actor, "gear");
  const refusal = dispersed ? t(dispersed)
    : plan.refusal ? t(`AZEROTH.Light.Refuse.${plan.refusal}`, { name: shownName(item) }) : null;
  const fuel = fuelOf(item);
  const status = fuel?.oil > 0 ? t("AZEROTH.Light.Status.Oil", { span: spanWords(Math.max(60, Math.floor(fuel.oil / 60) * 60)) })
    : fuel?.left > 0 ? t("AZEROTH.Light.Status.Candles", { n: fuel.left }) : null;
  return { lit: false, refusal, status, shutter: null };
}

/**
 * Judge a light as it is copied somewhere: a drag between sheets hands over the item as it stands, and
 * the stack of a last torch stands at 0 while that torch burns on the other sheet.
 */
function onPreCreateLight(item, data, options, userId) {
  if (userId !== game.user.id) return undefined;
  const { refused, flag } = arrivingLight({ source: lightSourceOf(item), quantity: item.system?.quantity, flag: fuelOf(item) });
  if (refused) {
    warn("AZEROTH.Light.Refuse.BurntDown", { name: shownName(item) });
    return false;
  }
  if (flag !== undefined) item.updateSource(flagWrite(flag));
  return undefined;
}

export function registerLightSourceHooks() {
  Hooks.on("preCreateItem", onPreCreateLight);
  Hooks.on("deleteActiveEffect", (effect, options, userId) => {
    if (userId !== game.user.id || options?.[NO_SETTLE] || !recordOf(effect) || !(effect.parent instanceof Actor)) return;
    const uuid = effect.parent.uuid;
    const work = settle(effect)
      .catch(error => console.warn("azeroth-rpg | An ended light's fuel was not written back.", error))
      .finally(() => { if (settling.get(uuid) === work) settling.delete(uuid); });
    settling.set(uuid, work);
  });
  Hooks.on("deleteItem", (item, options, userId) => {
    if (userId !== game.user.id || !lightSourceOf(item) || !(item.parent instanceof Actor) || !actorInWorld(item.parent)) return;
    const effect = [...item.parent.effects].find(e => recordOf(e)?.itemId === item.id);
    if (effect && endsWithItem({ source: lightSourceOf(item), flag: fuelOf(item) })) void effect.delete({ [NO_SETTLE]: true });
  });
}
