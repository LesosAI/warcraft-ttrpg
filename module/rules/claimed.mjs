/**
 * **CLAIMED, AS LAW** (02 §7, the Soulwarden's rule box *Claimed*; the three-classes plan, agent SW-A). Pure: no
 * Foundry imports (CLAUDE.md §3). Every line of the box is a case in `claimed.test.mjs`, which reads the box off
 * the chapter.
 *
 * - *Claimed is a state that **Stay the Fall** gives. It is not a condition.* One Active Effect on the ally, flagged
 *   `CLAIMED_FLAG`, with no `statuses` and no changes, spanned to the end of the ally's next turn.
 * - *A Claimed creature is at 0 Health and fights on in its body. It is not **Dying** or **Prone**, it takes its
 *   turns as usual, and it makes no Body Resilience Test for Death Steps.* `claimedDying` is false, so
 *   `spirit-realm.mjs#dyingNow` and the turn's Death Step prompt pass it by.
 * - *The Critical Injury it takes for reaching 0 Health waits until Claimed ends. A Critical Injury from a natural 20
 *   lands as usual.* The fall's injury is recorded on the carrier (`waiting`); a natural 20's is the card's own.
 * - *Each attack that damages it gives it one Death Step, which it keeps when Claimed ends. Damage that temporary
 *   Health takes whole gives it none. At three Death Steps it dies.* The damage door's own step (`claimedBlow`).
 * - *When it regains Health, Claimed ends. It stands at the Health it regained, its Death Steps clear, and it takes
 *   no Critical Injury for that fall.* `AzerothActor#applyHealing` deletes the carrier as `healed` (`claimedEnded`'s
 *   quiet path: no injury) and its own `standUp` clears the steps, as for anybody back from 0.
 * - *When Claimed ends any other way, it falls. It takes the Critical Injury that was waiting and is **Dying**, with
 *   the Death Steps it holds.* (`claimedEnded`)
 * - *Claimed is not a hold at 1 Health.* A hold at 1 never drops the creature to 0 (`blow-doors.mjs#heldAt` holds
 *   only a creature above 0), so the fall that Stay the Fall answers never comes; and a hold at 1 asked of a Claimed
 *   creature does nothing, because it is already at 0 (MY READING). No reader of its own: `heldAt` is the one.
 */

const int = v => Math.trunc(Number(v)) || 0;

/** The effect flag Claimed stands under, on the ally. */
export const CLAIMED_FLAG = "claimed";

/** The deletion option that says how Claimed ended: `healed` takes no waiting injury, anything else falls. */
export const CLAIMED_END_OPTION = "azerothClaimedEnd";

/** The ways Claimed ends that are not a fall. */
export const CLAIMED_ENDS_QUIETLY = Object.freeze(["healed", "died"]);

/**
 * The carrier's flag as stored: the Soulwarden who claimed (`by`, an actor uuid), the location and count of the
 * Critical Injury waiting, and the fall's own location.
 *
 * @param {object|null} raw
 * @returns {{by: string|null, waiting: number, location: string}|null}
 */
export function cleanClaimed(raw) {
  if (!raw || typeof raw !== "object") return null;
  const location = ["body", "head", "limb"].includes(raw.location) ? raw.location : "body";
  return { by: typeof raw.by === "string" && raw.by ? raw.by : null, waiting: Math.max(0, int(raw.waiting)), location };
}

/** The Claimed carrier among a creature's effects' flags (`flags["azeroth-rpg"]` of each ACTIVE effect), or null. */
export function claimedIn(effectFlags = []) {
  for (const flags of effectFlags ?? []) {
    const c = cleanClaimed(flags?.[CLAIMED_FLAG] ?? null);
    if (c) return c;
  }
  return null;
}

/**
 * The Claimed carrier a creature holds, read off its ACTIVE effects, or null: the ONE reading `spirit-realm.mjs
 * #dyingNow`, the turn's Death Step prompt and the doors share.
 *
 * @param {{effects?: Iterable<object>}|null} actor
 */
export function claimedOfActor(actor) {
  const flags = [...(actor?.effects ?? [])]
    .filter(e => e && e.active !== false && e.disabled !== true)
    .map(e => e.flags?.["azeroth-rpg"] ?? {});
  return claimedIn(flags);
}

/** *It is not **Dying***: a Claimed creature is never Dying, whatever its Health. */
export function claimedDying({ claimed = false } = {}) {
  return claimed ? false : null;
}

/** *it makes no Body Resilience Test for Death Steps*: whether the turn's Death Step Test is asked. */
export function claimedTurnTest({ claimed = false } = {}) {
  return !claimed;
}

/**
 * **THE FALL THAT CLAIMED ANSWERS**: what the damage door does at 0 Health for a creature Claimed in the same blow -
 * no Prone, and the injury the fall would have rolled waits (`waiting`, one for the fall and one more for each the
 * blow's own rule adds, the Avatar's).
 *
 * @param {{claimed?: boolean, injuries?: number}} o
 * @returns {{prone: boolean, rollNow: number, waiting: number}}
 */
export function claimedFall({ claimed = false, injuries = 1 } = {}) {
  const n = Math.max(0, int(injuries));
  return claimed ? { prone: false, rollNow: 0, waiting: n } : { prone: true, rollNow: n, waiting: 0 };
}

/**
 * **AN ATTACK THAT DAMAGES A CLAIMED CREATURE** (*Each attack that damages it gives it one Death Step ... Damage that
 * temporary Health takes whole gives it none. At three Death Steps it dies*).
 *
 * @param {{attack?: boolean, damage?: number, tempTook?: number, steps?: number, limit?: number}} o
 * @returns {{step: boolean, steps: number, dies: boolean}}
 */
export function claimedBlow({ attack = false, damage = 0, tempTook = 0, steps = 0, limit = 3 } = {}) {
  const held = Math.max(0, int(steps));
  const reached = Math.max(0, int(damage)) - Math.max(0, int(tempTook));
  if (!attack || reached <= 0) return { step: false, steps: held, dies: false };
  const next = held + 1;
  return { step: true, steps: next, dies: next >= Math.max(1, int(limit) || 3) };
}

/**
 * **CLAIMED ENDING ANY OTHER WAY** (*it falls. It takes the Critical Injury that was waiting and is **Dying**, with the
 * Death Steps it holds*): what lands, for a creature still at 0 and alive. A creature healed (`healed`) or dead
 * (`died`) takes nothing.
 *
 * @param {{how?: string|null, health?: number, steps?: number, limit?: number, waiting?: number}} o
 * @returns {{injuries: number, prone: boolean, dying: boolean, steps: number}}
 */
export function claimedEnded({ how = null, health = 0, steps = 0, limit = 3, waiting = 1 } = {}) {
  const held = Math.max(0, int(steps));
  if (CLAIMED_ENDS_QUIETLY.includes(how) || int(health) > 0 || held >= Math.max(1, int(limit) || 3)) {
    return { injuries: 0, prone: false, dying: false, steps: held };
  }
  return { injuries: Math.max(0, int(waiting)), prone: true, dying: true, steps: held };
}
