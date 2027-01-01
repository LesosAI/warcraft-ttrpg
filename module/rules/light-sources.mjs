/**
 * **08 §11's LIGHT TABLE, AS WHAT A TOKEN SHEDS** (D-2591 to D-2593). Pure: no Foundry import.
 *
 * Eight rows of the table give light. Each is Bright to the radius 08 prints and Dim for the same
 * distance again (09 §3); a candle is Dim alone. The Vitest reads every radius and burning time off
 * the chapter.
 *
 * **A lit light is one Active Effect** carrying `flags.azeroth-rpg.light = {key, itemId, seconds,
 * shuttered}`, and it is lit while that effect stands and the thing that sheds it is still there: a
 * lamp, a bundle or a stone while it is on the actor, a torch, a candle or a flare whatever becomes of
 * the unlit ones it was drawn from. The item carries what is left of its fuel under the same flag name:
 *
 *   - `{oil}`   seconds of oil still in a lamp or a lantern, 0 while the effect is burning it
 *   - `{left}`  candles still in an opened bundle
 *   - `{last}`  the last of its stack, burning: it goes when its light does
 *
 * 08 and 09 print nothing about a light put out early, so three readings are the tool's (D-2592): a
 * torch, a candle or a flare put out is spent; a lamp keeps the oil it has left; a bundle is counted
 * by the candle.
 */

import { enchantmentLights } from "./enchantments.mjs";

const HOUR = 3600;

/** What a light source feeds on. */
export const FUEL = Object.freeze({ self: "self", bundle: "bundle", oil: "oil", none: "none" });

/** The gear item that fills a lamp or a lantern. */
export const OIL_IDENTIFIER = "flask-of-oil";

/** Candles in 08's bundle. */
export const BUNDLE_OF = 10;

/** 08's own section for the shelf, read off an item's `source.section`. */
const LIGHT_SECTION = /(?:^|·)\s*Light\s*$/i;

const row = data => Object.freeze(data);

/**
 * The eight, by the identifier the gear pack gives them. `bright` and `dim` are feet from the
 * holder's edge, `burns` is seconds (null burns for ever), `shutter` the radius a closed hood leaves.
 */
export const LIGHT_SOURCES = Object.freeze({
  "candle": row({ bright: 0, dim: 5, burns: HOUR, fuel: FUEL.self, color: "#ffb45c", animation: "flame" }),
  "torch": row({ bright: 20, dim: 40, burns: HOUR, fuel: FUEL.self, color: "#ff9a3d", animation: "torch" }),
  "candles-a-bundle-of-ten": row({ bright: 0, dim: 5, burns: HOUR, fuel: FUEL.bundle, color: "#ffb45c", animation: "flame" }),
  "oil-lamp": row({ bright: 30, dim: 60, burns: 6 * HOUR, fuel: FUEL.oil, color: "#ffc170", animation: "flame" }),
  "signal-flare": row({ bright: 40, dim: 80, burns: 60, fuel: FUEL.self, color: "#ff5a3c", animation: "torch" }),
  "lantern-hooded": row({ bright: 30, dim: 60, burns: 6 * HOUR, fuel: FUEL.oil, shutter: 5, color: "#ffc170", animation: "flame" }),
  "miners-lamp": row({ bright: 30, dim: 60, burns: 6 * HOUR, fuel: FUEL.oil, color: "#ffd9a0", animation: "flame" }),
  "everburning-stone": row({ bright: 20, dim: 40, burns: null, fuel: FUEL.none, color: "#cfe4ff", animation: null })
});

/** Why a light cannot be lit, each a key under `AZEROTH.Light.Refuse`. */
export const LIGHT_REFUSALS = Object.freeze(["NotALight", "AlreadyLit", "NoneLeft", "NoOil"]);

/** This gear's identifier where it is one of 08's own Light rows, or null. */
function shelfKey(item) {
  if (item?.type !== "gear") return null;
  if (!LIGHT_SECTION.test(String(item.system?.source?.section ?? ""))) return null;
  return item.system?.identifier ?? null;
}

/** The light source this item is, with its key, or null. */
export function lightSourceOf(item) {
  const key = shelfKey(item);
  return key && Object.hasOwn(LIGHT_SOURCES, key) ? { key, ...LIGHT_SOURCES[key] } : null;
}

/** Is this a flask of lamp oil with something in the stack? */
export const isLampOil = item => shelfKey(item) === OIL_IDENTIFIER && countOf(item.system?.quantity) > 0;

const countOf = n => (n === null || n === undefined ? 1 : Math.max(0, Math.trunc(Number(n)) || 0));
const secondsOf = n => Math.max(0, Math.floor(Number(n)) || 0);

/**
 * **WHAT LIGHTING IT TAKES**, judged before anything is written.
 *
 * @param {object} o
 * @param {object|null} o.source    `lightSourceOf(item)`
 * @param {number|null} o.quantity  how many the stack holds
 * @param {object|null} o.flag      the item's `light` flag
 * @param {boolean} o.lit           is this very item burning now
 * @param {boolean} o.oil           is there a flask of oil to pour
 * @returns {{refusal: string}|{refusal: null, seconds: number|null, flask: boolean, item: {quantity?: number, flag?: object|null}|null}}
 *   `item` is what to write on the light itself: `flag: null` clears it
 */
export function lightPlan({ source, quantity = 1, flag = null, lit = false, oil = false } = {}) {
  if (!source) return { refusal: "NotALight" };
  if (lit) return { refusal: "AlreadyLit" };
  const n = countOf(quantity);
  if (n < 1) return { refusal: "NoneLeft" };
  const burn = { refusal: null, seconds: source.burns, flask: false, item: null };

  if (source.fuel === FUEL.none) return burn;

  if (source.fuel === FUEL.oil) {
    // The oil leaves the record as the lamp is lit and the effect holds it, so a copy of a burning lamp
    // carries none. The 0 stays, because a lamp with a record never stacks with another.
    const item = { flag: { oil: 0 } };
    const left = Math.min(secondsOf(flag?.oil), source.burns);
    if (left > 0) return { ...burn, seconds: left, item };
    if (!oil) return { refusal: "NoOil" };
    return { ...burn, flask: true, item };
  }

  const after = n - 1;
  const spent = after > 0 ? { quantity: after, flag: null } : { quantity: 0, flag: { last: true } };
  if (source.fuel === FUEL.self) return { ...burn, item: after > 0 ? { quantity: after } : spent };

  const left = (secondsOf(flag?.left) || BUNDLE_OF) - 1;
  return { ...burn, item: left > 0 ? { flag: { left } } : spent };
}

/**
 * **WHAT IS LEFT WHEN THE LIGHT ENDS**, however it ended: burnt out, put out, or its effect deleted
 * by hand. Null where the item keeps standing as it is.
 *
 * @param {object} o
 * @param {number} o.remaining  seconds the light had left
 * @returns {{delete: true}|{flag: object|null}|null}
 */
export function settlePlan({ source, quantity = 1, flag = null, remaining = 0 } = {}) {
  if (!source) return null;
  if (source.fuel === FUEL.oil) {
    const oil = Math.min(secondsOf(remaining), source.burns);
    return { flag: oil > 0 ? { oil } : null };
  }
  if (flag?.last !== true) return null;
  return countOf(quantity) < 1 ? { delete: true } : { flag: null };
}

/**
 * **DOES THE LIGHT GO WITH THE THING IT WAS LIT FROM?** A lamp, a bundle and a stone take theirs along.
 * A torch, a candle or a flare was marked off its stack as it was lit, so the unlit rest may be dropped,
 * given away or stacked with others and the one in hand burns on; only the last of a stack IS the stack.
 */
export const endsWithItem = ({ source, flag = null } = {}) => Boolean(source) && (source.fuel !== FUEL.self || flag?.last === true);

/**
 * What a light may bring with it as it is copied onto a sheet or into the sidebar. A thing burnt down to
 * nothing is refused; the mark of a light burning somewhere else stays with that light.
 *
 * @returns {{refused: boolean, flag: object|null|undefined}}  `flag` undefined where nothing changes
 */
export function arrivingLight({ source, quantity = 1, flag = null } = {}) {
  if (!source) return { refused: false, flag: undefined };
  if (countOf(quantity) < 1) return { refused: true, flag: undefined };
  if (!flag || (flag.last !== true && !(source.fuel === FUEL.oil && secondsOf(flag.oil) === 0))) return { refused: false, flag: undefined };
  const { last, oil, ...rest } = flag;
  if (secondsOf(oil) > 0) rest.oil = oil;
  return { refused: false, flag: Object.keys(rest).length ? rest : null };
}

/** The seconds a light has left, never more than it was lit with: a clock wound back makes no oil. */
export function secondsLeft({ start, seconds, now } = {}) {
  if (!Number.isFinite(seconds)) return null;
  return Math.min(seconds, Math.max(0, (Number(start) || 0) + seconds - (Number(now) || 0)));
}

/** What one light sheds now, in feet, with its hood open or closed. */
export function radiiOf(source, { shuttered = false } = {}) {
  if (!source) return { bright: 0, dim: 0 };
  if (shuttered && source.shutter) return { bright: source.shutter, dim: source.shutter * 2 };
  return { bright: source.bright, dim: source.dim };
}

/**
 * The one light a token wears: the widest of what its bearer has lit. Two torches are not one
 * brighter torch, and the widest circle covers the rest.
 *
 * @param {Array<{key: string, shuttered?: boolean}>} lit
 * @returns {{key: string, bright: number, dim: number, color: string, animation: string|null}|null}
 */
export function widestLight(lit = []) {
  let best = null;
  for (const { key, shuttered, source: own = null } of lit) {
    const source = own ?? (Object.hasOwn(LIGHT_SOURCES, key ?? "") ? LIGHT_SOURCES[key] : null);
    if (!source) continue;
    const { bright, dim } = radiiOf(source, { shuttered });
    const wider = !best || dim > best.dim || (dim === best.dim && bright > best.bright)
      || (dim === best.dim && bright === best.bright && key < best.key);
    if (wider) best = { key, bright, dim, color: source.color, animation: source.animation };
  }
  return best;
}

/**
 * What an actor has lit, off its effects and its items: the effect stands, nobody switched it off,
 * and the thing itself is still carried. A torch, a candle or a flare burns on without the stack it was
 * drawn from (`endsWithItem`), so its `item` may be null.
 *
 * @param {{effects: Iterable, items: {get: Function}}} actor
 * @returns {Array<{effect: object, item: object|null, key: string, shuttered: boolean, seconds: number|null}>}
 */
export function litLights(actor) {
  const out = [];
  for (const effect of actor?.effects ?? []) {
    const flag = effect.flags?.["azeroth-rpg"]?.light;
    if (!flag?.key || effect.disabled) continue;
    const item = actor.items?.get?.(flag.itemId) ?? null;
    if (!item && LIGHT_SOURCES[flag.key]?.fuel !== FUEL.self) continue;
    out.push({ effect, item, key: flag.key, shuttered: flag.shuttered === true, seconds: flag.seconds ?? null });
  }
  // 08 §5's Everbright and Flaming: an equipped thing that sheds light sheds it for as long as it is out.
  for (const { item, key, source } of enchantmentLights(actor)) out.push({ effect: null, item, key, source, shuttered: false, seconds: null });
  return out;
}
