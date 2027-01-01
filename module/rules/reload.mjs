/** 08 Reload/Swift and 02 Gun Drill. Pure: no document writes or turn clocks. */
import {bossPressJudgement} from "./boss-actions.mjs";

export function reloadCost(traits = [], {gunDrill = false} = {}) {
  let base = null;
  let swift = 0;
  for (const trait of traits) {
    const text = String(trait).trim();
    const reload = /^Reload\s*\((\d+)\)$/i.exec(text);
    if (reload) base = Math.max(base ?? 0, Number(reload[1]));
    if (/^Swift\s*\(Lesser\)$/i.test(text)) swift = Math.max(swift, 1);
    if (/^Swift\s*\(Greater\)$/i.test(text)) swift = Math.max(swift, 2);
  }
  if (base === null) return null;
  if (!Number.isSafeInteger(base)) return null;
  const effective = Math.max(0, base - swift);
  // Gun Drill cannot add a cost to a weapon Swift has made free to reload.
  return gunDrill && effective > 0 ? Math.max(1, effective - 1) : effective;
}

/**
 * **A CREATURE'S RELOAD FALLS WITH ITS WEIGHT CLASS** (O-786). The lead set the
 * principle: *"Generally higher difficulty NPCs like elites/bosses, etc should have
 * a lower reload number than a lower difficulty NPC."* The numbers are the tool's
 * reading of it, not the lead's: Chaff, Soldier and Standard print `Reload (2)`,
 * Elite and Boss `Reload (1)`. Every attack row in 14 that carries Reload prints
 * an X, never above its class's, and `reload-ladder.test.mjs` holds the bestiary
 * pack to it. A row may print less where 08 prices the weapon lower: the Light
 * crossbow is `Reload (1)`, so a Standard crossbow row keeps 1.
 */
export const RELOAD_BY_WEIGHT = Object.freeze({chaff: 2, soldier: 2, standard: 2, elite: 1, boss: 1});

/**
 * **NO CREATURE PRINTS A RELOAD BELOW 1** (the lead: *"the lowest it would go is 1.
 * a boss may have a boss action to reload"*). A Boss stays at `Reload (1)`; what
 * makes its reload quicker is a Boss Action (`bossReloadOffer`), never a lower X.
 */
export const RELOAD_FLOOR = 1;

/**
 * The first Reload trait on a creature's attack row that breaks the floor, or null:
 * `bare` for a Reload with no (X), whose cost nothing can read, and `floor` for an X
 * below `RELOAD_FLOOR`. The bestiary parser throws on either and
 * `reload-ladder.test.mjs` holds the pack to it.
 *
 * @param {string[]} traits
 * @returns {{trait: string, reason: "bare"|"floor"}|null}
 */
export function creatureReloadFault(traits = []) {
  for (const trait of traits ?? []) {
    const text = String(trait).trim();
    if (!/^Reload\b/i.test(text)) continue;
    const x = /^Reload\s*\((\d+)\)$/i.exec(text);
    if (!x) return {trait: text, reason: "bare"};
    if (Number(x[1]) < RELOAD_FLOOR) return {trait: text, reason: "floor"};
  }
  return null;
}

/** The X a creature of this weight class prints on a Reload row, or null for an unknown class. */
export function reloadForWeight(weightClass) {
  return Object.hasOwn(RELOAD_BY_WEIGHT, weightClass) ? RELOAD_BY_WEIGHT[weightClass] : null;
}

/** Progress is Half-Actions actually paid since the last shot, not turns passed.
 * Recompute cost from current equipment/talents without discarding paid work.
 * Missing state describes a weapon that has not fired; malformed state refuses.
 */
export function reloadRemaining(cost, state = null) {
  if (cost === null) return 0;
  if (!Number.isSafeInteger(cost) || cost < 0) return null;
  if (state === null) return 0;
  if (state?.version !== 1 || typeof state.fired !== "boolean"
    || typeof state.shotId !== "string" || !state.shotId.trim()
    || !Number.isSafeInteger(state.paid) || state.paid < 0) return null;
  return state.fired ? Math.max(0, cost - state.paid) : 0;
}

export function reloadAfterShot(shotId) {
  if (typeof shotId !== "string" || !shotId.trim()) return null;
  return {version: 1, shotId, fired: true, paid: 0};
}

/**
 * **A CREATURE'S OWN ATTACK ROW RELOADS TOO** (08 §5: *After firing, spend X
 * Half-Actions reloading before it can fire again*). 14's rows are no items, so a
 * row's progress is keyed by its name: the slug of the name, or null for a name
 * that gives none. Lowercase letters and digits, every other run one hyphen.
 */
export function rowReloadSlug(name) {
  const slug = String(name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || null;
}

/**
 * What a sheet draws for one weapon or row: null where nothing is owed or
 * pending, else how many Half-Actions are owed (null where the state is
 * unreadable), whether a shot or a payment never finished, and whether Reload may be
 * pressed: an unfinished one is closed by the next reload and never stops it (0.21.3).
 * `current` is `weaponReloadState`'s answer.
 */
export function reloadControl(current, { pending = false } = {}) {
  if (pending === true) return { owed: null, pending: true, canReload: Boolean(current) && current.remaining !== null && current.cost > 0 };
  if (!current || current.cost === null || current.cost === undefined) return null;
  if (current.remaining === null) return { owed: null, pending: true, canReload: false };
  if (!(current.remaining > 0)) return null;
  return { owed: current.remaining, pending: false, canReload: true };
}

/** Called only after the workflow confirms one Half-Action was spent. */
export function reloadAfterPayment(cost, state) {
  const remaining = reloadRemaining(cost, state);
  if (remaining === null || remaining === 0) return null;
  return {...state, paid: state.paid + 1};
}

/**
 * **A BOSS ACTION LOADS THE WEAPON IN FULL** (14 §1; the lead: *"a boss may have a
 * boss action to reload"*). Called only after the Boss Action is confirmed spent: the
 * state every owed Half-Action paid one at a time would leave, so the shot, the
 * review and a later change of cost read it exactly as they read a paid reload.
 * Null where nothing is owed or the state is unreadable.
 */
export function reloadAfterBossAction(cost, state) {
  const remaining = reloadRemaining(cost, state);
  if (remaining === null || remaining === 0) return null;
  return {...state, paid: state.paid + remaining};
}

/** How a reload is paid for: one Half-Action, or one Boss Action for the whole of it. */
export const RELOAD_PAID_BY = Object.freeze(["half", "boss"]);

/**
 * **WHETHER A CREATURE MAY RELOAD THIS WEAPON OR ROW WITH A BOSS ACTION NOW**, judged
 * whole before anything is spent (D-768's order). In order:
 *
 * - `loaded`: nothing is owed (or the state is unreadable, which the Review settles);
 * - `pending`: an interrupted payment or shot waits on a GM's Review;
 * - `none`, `short`, `turnTaken`: `rules/boss-actions.mjs#bossPressJudgement`'s own
 *   answers for one Boss Action, so the reload is refused exactly as any Boss Action
 *   is. `none` is a creature that holds no Boss Actions at all, and the sheet draws
 *   nothing for it.
 *
 * @param {{current?: {cost: number|null, remaining: number|null}|null, pending?: boolean,
 *   points?: {value?: number|null, max?: number|null}, turnKey?: string|null, lastTurnKey?: string|null}} o
 * @returns {{open: boolean, reason: "loaded"|"pending"|"none"|"short"|"turnTaken"|null, owed: number, held: number}}
 */
export function bossReloadOffer({current = null, pending = false, points = {}, turnKey = null, lastTurnKey = null} = {}) {
  const press = bossPressJudgement({points, cost: 1, turnKey, lastTurnKey});
  const held = press.held;
  // A creature with no Boss Actions is told nothing about them, owed or not.
  if (press.reason === "none") return {open: false, reason: "none", owed: 0, held};
  if (pending === true || (current && current.cost !== null && current.cost !== undefined && current.remaining === null))
    return {open: false, reason: "pending", owed: 0, held};
  const owed = current && current.cost !== null && current.cost !== undefined && current.remaining > 0 ? current.remaining : 0;
  if (!owed) return {open: false, reason: "loaded", owed: 0, held};
  if (!press.ok) return {open: false, reason: press.reason, owed, held};
  return {open: true, reason: null, owed, held};
}
