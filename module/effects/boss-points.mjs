/**
 * **THE ONE WRITER OF A BOSS'S BOSS ACTION POINTS** (14 §1, D-809).
 *
 * Every Boss Action press - a Test, a summon, an attack, a heal, a spell and a door,
 * an announcement included - spends its points HERE, once, after every refusal and
 * before anything else is paid or written (D-768's order). `rules/boss-actions.mjs
 * #bossPressJudgement` is the judgement; this is the write:
 *
 * - **Judged where it is written.** On the active GM's client through
 *   `azeroth-rpg.bossPoints` (`CONFIG.queries`), where one queue a creature runs the
 *   claims one at a time - read, judge, write `{value, bossPress}` in ONE update - so a
 *   double click and a GM and an owning player pressing together spend twice only if
 *   the points hold for two. A GM's own press, or an owner's press with no GM online,
 *   runs the same queue here (`rules/gm-writes.mjs#gmAbsentFor`).
 * - **Idempotent.** A press id is made once at the press; a claim that names an id the
 *   creature already holds answers what that claim answered and writes nothing.
 * - **One a turn.** The press records the fight's turn (`bossTurnKey`), and a second
 *   press after the same turn is refused in words. Out of a fight there are no turns
 *   and the count is not kept (the lead's rulings on Q17 and Q18).
 * - **The refresh**: full at the top of every round (`AzerothCombat#_onStartRound`) and
 *   at the fight's end (`refreshBossPoints`, from `_leaveFight`), the record cleared.
 */

import { bossPressJudgement, bossTurnKey } from "../rules/boss-actions.mjs";
import { gmAbsentFor } from "../rules/gm-writes.mjs";
// A Boss Action that reloads a row as well, by its label (O-792).
import { bossActionReloadOf } from "../rules/boss-reloads.mjs";

export const BOSS_POINTS_QUERY = "azeroth-rpg.bossPoints";
/** The actor flag the last press is recorded under. */
export const BOSS_PRESS_FLAG = "bossPress";

/** One queue a creature, keyed by uuid: a claim runs after the last one has landed. */
const QUEUES = new Map();

function queued(uuid, task) {
  const prior = QUEUES.get(uuid) ?? Promise.resolve();
  const next = prior.catch(() => null).then(task);
  QUEUES.set(uuid, next.finally(() => { if (QUEUES.get(uuid) === next) QUEUES.delete(uuid); }));
  return next;
}

/** The fight a creature stands in now, or null. */
function fightOf(actor) {
  return actor?.activeFight?.() ?? (game.combat?.started && game.combat.getCombatantsByActor?.(actor)?.length ? game.combat : null);
}

/**
 * Judge and write, here. The caller has established that this client may write the
 * creature.
 *
 * @returns {Promise<{ok: boolean, reason: string|null, held: number, left: number, cost: number, again?: boolean}>}
 */
async function claimHere(actor, { cost = 1, pressId = null } = {}) {
  return queued(actor.uuid, async () => {
    const prior = actor.getFlag("azeroth-rpg", BOSS_PRESS_FLAG) ?? null;
    if (pressId && prior?.id === pressId) return { ...(prior.result ?? { ok: true, reason: null }), again: true };
    const turnKey = bossTurnKey(fightOf(actor));
    const verdict = bossPressJudgement({
      points: actor.system?.bossPoints ?? {}, cost, turnKey,
      lastTurnKey: prior?.turnKey ?? null
    });
    if (!verdict.ok) return verdict;
    const result = { ok: true, reason: null, held: verdict.held, left: verdict.left, cost: verdict.cost };
    await actor.update({
      "system.bossPoints.value": verdict.left,
      [`flags.azeroth-rpg.${BOSS_PRESS_FLAG}`]: { id: pressId, turnKey, cost: verdict.cost, result }
    });
    return result;
  });
}

/**
 * The turn the fight stands on and the turn of the creature's last press: what
 * `bossPressJudgement` reads for *one a turn*. Read here, beside the claim, so a door
 * that judges a Boss Action before it claims one (the reload, 14 §1) reads it the
 * same way the claim does.
 *
 * @param {Actor} actor
 * @returns {{turnKey: string|null, lastTurnKey: string|null}}
 */
export function bossTurnFacts(actor) {
  return {
    turnKey: bossTurnKey(fightOf(actor)),
    lastTurnKey: actor?.getFlag?.("azeroth-rpg", BOSS_PRESS_FLAG)?.turnKey ?? null
  };
}

/**
 * **A BOSS ACTION SPENT WHERE THE WRITE IS ALREADY HELD** (14 §1's reload): the
 * active GM's reload door claims one point inside its own lock, through the same
 * queue, judgement and record as every press, and says nothing itself - the reload
 * door words the refusal. The caller has established that this client may write the
 * creature.
 *
 * @param {Actor} actor
 * @param {{cost?: number, pressId?: string|null}} [o]
 */
export function claimBossPointsHere(actor, { cost = 1, pressId = null } = {}) {
  return claimHere(actor, { cost, pressId });
}

/**
 * **THE PRESS'S OWN CLAIM, AND WHAT IT CARRIES** (O-792): a Boss Action whose label reloads a row
 * (`rules/boss-reloads.mjs#BOSS_ACTION_RELOADS`, the Southsea Captain's Cut and Reload) is judged
 * and paid through the weapon door here, its ONE point the reload's payment
 * (`effects/boss-press-reload.mjs`); every other label is the plain claim. `name` is only a label
 * the door checks against the creature's own Boss Actions, never a record that anything was paid.
 *
 * @param {Actor} actor
 * @param {{cost?: number, pressId?: string|null, name?: string|null, user?: User|null}} [o]
 */
async function claimPress(actor, { cost = 1, pressId = null, name = null, user = null } = {}) {
  if (!bossActionReloadOf(name)) return claimHere(actor, { cost, pressId });
  const { claimPressWithReload } = await import("./boss-press-reload.mjs");
  return claimPressWithReload(actor, {
    cost, pressId, name, user, claim: o => claimHere(actor, o), turnFacts: bossTurnFacts,
    prior: actor.getFlag("azeroth-rpg", BOSS_PRESS_FLAG) ?? null
  });
}

/**
 * The GM-side handler. Throws with the reason, which travels back as the refusal.
 */
export async function bossPointsQueryHandler({ actorUuid = null, cost = 1, pressId = null, name = null } = {}, { user = null } = {}) {
  const actor = actorUuid ? await fromUuid(actorUuid) : null;
  if (!actor || actor.documentName !== "Actor") throw new Error(game.i18n.localize("AZEROTH.Card.ActorGone"));
  if (user && !actor.testUserPermission(user, "OWNER")) throw new Error(game.i18n.format("AZEROTH.Reaction.Refuse.NotYours", { name: actor.name }));
  return claimPress(actor, { cost, pressId, name: typeof name === "string" ? name : null, user });
}

/**
 * The refusal in words: none held, too few, or one taken after this turn already.
 *
 * @param {Actor} actor
 * @param {{name: string, cost: number}} row
 * @param {{reason: string, held: number}} verdict
 */
export function bossRefusalWords(actor, row, verdict) {
  const key = verdict.reason === "none" ? "AZEROTH.Boss.NoPoints"
    : verdict.reason === "turnTaken" ? "AZEROTH.Boss.TurnTaken"
    // A press that reloads (O-792): a Review waiting, or no GM to hold the weapon's lock.
    : verdict.reason === "reloadPending" ? "AZEROTH.Boss.ReloadPending"
    : verdict.reason === "noGM" ? "AZEROTH.Boss.ReloadNoGM" : "AZEROTH.Boss.Short";
  return game.i18n.format(key, { name: row?.name ?? "", boss: actor?.name ?? "", cost: verdict.cost ?? row?.cost ?? 1, held: verdict.held ?? 0 });
}

/**
 * **CLAIM A BOSS ACTION'S POINTS** for one press: judged and written once, on the
 * active GM's client where there is one, else here where this client owns the
 * creature. A refusal is said in words and nothing is written.
 *
 * @param {Actor} actor  the Boss
 * @param {{name: string, cost?: number}} row  the Boss Action
 * @param {{pressId?: string}} [o]
 * @returns {Promise<{ok: boolean, reason: string|null, held: number, left: number, cost: number}>}
 */
export async function claimBossPoints(actor, row, { pressId = foundry.utils.randomID() } = {}) {
  const cost = Math.max(1, Math.trunc(Number(row?.cost)) || 1);
  const refuse = verdict => {
    ui.notifications?.warn(bossRefusalWords(actor, row, verdict));
    return verdict;
  };
  try {
    const gm = game.users?.activeGM ?? null;
    const name = typeof row?.name === "string" ? row.name : null;
    // A press that reloads is the active GM's to judge and write, a second GM's included (O-792):
    // only that client holds the weapon's lock.
    const local = !gm || gm === game.user || (game.user?.isGM && !bossActionReloadOf(name));
    let verdict;
    if (local) {
      if (gmAbsentFor({ owned: [actor?.isOwner === true], isGM: game.user?.isGM === true, gmActive: Boolean(gm) })) {
        ui.notifications?.warn(game.i18n.localize("AZEROTH.Boss.NoGM"));
        return { ok: false, reason: "noGM", held: 0, left: 0, cost };
      }
      verdict = await claimPress(actor, { cost, pressId, name, user: game.user });
    } else {
      verdict = await gm.query(BOSS_POINTS_QUERY, { actorUuid: actor.uuid, cost, pressId, name }, { timeout: 15000 });
    }
    return verdict?.ok ? verdict : refuse(verdict ?? { reason: "none", held: 0, cost });
  } catch (err) {
    ui.notifications?.warn(err?.message ?? String(err));
    return { ok: false, reason: "error", held: 0, left: 0, cost };
  }
}

/**
 * Full again, and the turn's record cleared: the top of a round and a fight's end.
 *
 * @param {Actor} actor
 */
export async function refreshBossPoints(actor) {
  const points = actor?.system?.bossPoints ?? null;
  if (actor?.type !== "npc" || !((points?.max ?? 0) > 0)) return false;
  const update = {};
  if (points.value !== points.max) update["system.bossPoints.value"] = points.max;
  // v14's operator, never the deprecated `-=key` (CLAUDE.md §15).
  if (actor.getFlag("azeroth-rpg", BOSS_PRESS_FLAG) !== undefined) update[`flags.azeroth-rpg.${BOSS_PRESS_FLAG}`] = foundry.data.operators.ForcedDeletion.create();
  if (!Object.keys(update).length) return false;
  await queued(actor.uuid, () => actor.update(update));
  return true;
}
