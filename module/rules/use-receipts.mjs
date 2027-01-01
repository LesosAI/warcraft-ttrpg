/**
 * **AN UNFINISHED USE NEVER STOPS THE NEXT ONE** (0.21.3; the lead: *"make sure that players can use items given by
 * the GM so that this isn't blocked going forward for any type in this way"*).
 *
 * Every door that spends an item keeps a RECORD of the use in hand, so a failure halfway is known. Each of those doors
 * once refused every later use while its record stood open, for the GM to review. This is the one law they read now:
 *
 * - a record that is closed never matters to the next use;
 * - an open record whose use is RUNNING right now, on another connected client, asks the next one to wait, and for no
 *   more than a minute;
 * - any other open record is closed as `superseded` and the next use goes ahead. Nothing is repeated and nothing is
 *   refunded: what was spent stays spent.
 *
 * A device that is broken, placed or used up is a STATE of the thing and not a record of a use; its own door refuses
 * it. Pact Escrow's and Phoenix Courier's custody mark guards a real transfer and is never touched here.
 */

/** The stage a record takes when the next use goes past it. */
export const SUPERSEDED = "superseded";

/** The stages, and the states of a Test's claim, that close a record. */
export const CLOSED_STAGES = Object.freeze(["complete", "reviewed", "cancelled", "declined", SUPERSEDED,
  "consumed", "released", "retired"]);

/** How long a use on another client is believed to be running, in milliseconds. */
export const RUN_WINDOW_MS = 60000;

const stageOf = receipt => receipt?.stage ?? receipt?.state ?? null;

/** Whether a record stands open: there is one, and no stage has closed it. */
export function receiptOpen(receipt) {
  return Boolean(receipt) && typeof receipt === "object" && !CLOSED_STAGES.includes(stageOf(receipt));
}

/**
 * Whether the use a record belongs to is running now, somewhere the asking client cannot see.
 *
 * Only a record that names its user and its time can say so: a door that runs whole on the GM's client holds its own
 * in-memory lock and stamps neither. The same user asking again is not a second use, because that client's own lock
 * already refused it if the first were still going.
 */
export function receiptRunning(receipt, { userId = null, isActive = () => false, now = Date.now() } = {}) {
  if (!receiptOpen(receipt) || receipt.stopped === true) return false;
  const who = receipt.requester ?? receipt.userId ?? null;
  if (!who || who === userId || !Number.isFinite(receipt.at)) return false;
  const age = now - receipt.at;
  return age >= 0 && age < RUN_WINDOW_MS && isActive(who) === true;
}

/** What a record says was paid by the time it stopped: `none`, `action`, `dose`, or `unknown`. */
const PAID = Object.freeze({
  claimed: "unknown", reserved: "unknown", paying: "unknown", pending: "unknown", uncertain: "unknown",
  actionPaid: "action", reactionPaid: "action",
  dosePaid: "dose", paid: "dose", removed: "dose", rolled: "dose", placing: "dose", moving: "dose", moved: "dose",
  consuming: "dose", restored: "dose", firing: "dose"
});
export function receiptPaid(receipt) {
  return PAID[receipt?.holdStage ?? stageOf(receipt)] ?? "unknown";
}

/** A value with its keys in one order and its undefined fields gone, so two stored copies compare as what they say. */
function plain(value) {
  if (Array.isArray(value)) return value.map(v => plain(v) ?? null);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().filter(k => value[k] !== undefined).map(k => [k, plain(value[k])]));
}

/** Whether two records say the same thing, whatever order their keys were stored in. */
export function sameRecord(a, b) {
  return JSON.stringify(plain(a) ?? null) === JSON.stringify(plain(b) ?? null);
}

/**
 * The words for why a use did not go ahead: a key under `AZEROTH.Use.Refused`, or null where the door has better words
 * of its own.
 */
const REASONS = Object.freeze({
  noGM: "NoGM", running: "Running", busy: "Running", changed: "Changed", noAnswer: "NoAnswer", uncertain: "NoAnswer"
});
export function refusalKey(result) {
  const reason = result?.reason ?? null;
  return Object.hasOwn(REASONS, reason) ? `AZEROTH.Use.Refused.${REASONS[reason]}` : null;
}

/* -------------------------------------------- */
/*  A copy handed out                            */
/* -------------------------------------------- */

const SCOPE = "azeroth-rpg";

/** Item flags that count what a thing has already done: a GM's copy starts without them. */
export const SPENT_ITEM_FLAGS = Object.freeze(["specialEquipmentUses", "rocketBootsUse"]);
/** Item flags that say where the ORIGINAL stands in a scene: a copy never does. */
export const PLACED_ITEM_FLAGS = Object.freeze(["placedDevice"]);

const PHYSICAL = Object.freeze(["weapon", "armor", "gear"]);

/**
 * What a new copy of an item on an actor should drop, as a flat update, or null where there is nothing.
 *
 * `moved` is a thing changing hands rather than being copied (the auction house, a trade, a courier): it arrives
 * exactly as it left, so a trade never refills a spent use. `byGM` is the GM handing out a copy, which arrives with
 * its daily and per-rest uses whole.
 *
 * @param {{type?: string, flags?: object, system?: object}} data  the item's stored data
 * @param {{byGM?: boolean, moved?: boolean}} [how]
 * @returns {{flags: string[], system: object}|null}
 */
export function freshCopy(data = {}, { byGM = false, moved = false } = {}) {
  if (moved || !PHYSICAL.includes(data.type)) return null;
  const held = data.flags?.[SCOPE] ?? {};
  const flags = [...PLACED_ITEM_FLAGS, ...(byGM ? SPENT_ITEM_FLAGS : [])].filter(key => held[key] !== undefined && held[key] !== null);
  const system = {};
  const uses = data.system?.signatureEffect?.use?.uses;
  if (byGM && Number.isFinite(uses?.max) && uses.max > 0 && uses.value !== uses.max) system["signatureEffect.use.uses.value"] = uses.max;
  return flags.length || Object.keys(system).length ? { flags, system } : null;
}
