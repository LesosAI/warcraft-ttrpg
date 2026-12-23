/**
 * **THE RANGER'S DOORS** (02's Disengage; 04's Snake Trap, Sic 'Em and Deterrence clauses; the Rogue, Druid
 * and Ranger rework, Phases 4 and 5). `judgeRangerUse` runs inside `workflows.useFeature` BEFORE the payment is
 * worked out (D-768: judge, then budget, then pay), so a price it sets on the Use (`sys.cost`) is the one the
 * one payment pays; `landRangerUse` runs once the Use is paid. The Deterrence miss is the active GM's, off the
 * attack card as it is posted (`effects/guardian.mjs#turnedAsideOnMiss`'s shape).
 *
 * The Aspects themselves are `effects/ranger-aspects.mjs`; this module registers its hooks too.
 */

import { clauseOn, registerAspectHooks } from "./ranger-aspects.mjs";

/** The encounter mark Disengage's free use is claimed under (`AzerothCombatant#markEncounterOnce`). */
export const DISENGAGE_FREE_MARK = "ranger-disengage-free";

/** The round mark Deterrence's Focus is claimed under (*once a round*). */
export const DETERRENCE_ROUND_MARK = "ranger-deterrence-focus";

/** Out of a fight, *once a round* is a round of the world's clock (MY READING), kept on the Ranger. */
const DETERRENCE_CLOCK_FLAG = "rangerDeterrenceAt";

const t = (key, params) => (params ? game.i18n.format(key, params) : game.i18n.localize(key));

function refuse(key, params) {
  ui.notifications?.warn(t(key, params));
  return null;
}

/** The talent a granted feature item came from, by identifier, or null. */
function grantingTalent(actor, item) {
  const id = item?.getFlag?.("azeroth-rpg", "feature")?.talentId ?? null;
  return id ? (actor?.items?.get?.(id) ?? null) : null;
}

/** The Ranger's Focus pool as the snapshot holds it, or null. */
function focusOf(actor) {
  return (actor?.poolSnapshot?.() ?? []).find(p => p?.name === "focus") ?? null;
}

/** A price added to the one a Use already carries (same pool) or set (none). */
export function addedCost(cost, extra) {
  if (!extra) return cost ?? null;
  if (!cost?.pool) return { pool: extra.pool, amount: extra.amount };
  if (cost.pool !== extra.pool) return null;
  return { ...cost, amount: (Number(cost.amount) || 0) + (Number(extra.amount) || 0) };
}

/**
 * **04's SNAKE TRAP, ASKED AS THE SNARE IS SET** (*When you set a Snare, you may spend 2 Focus*): through the one
 * chooser, before anything is paid. Answers `{spend: boolean}`, or null where the chooser was dismissed. A Ranger
 * short of the 2 Focus is offered only the plain Snare, and told why in words.
 */
export async function askSnakeTrap(actor, item, snake) {
  const focus = focusOf(actor);
  const need = Number(snake?.cost?.amount) || 0;
  const can = Boolean(focus) && (Number(focus.value) || 0) >= need;
  const { chooseOption } = await import("../dice/workflows.mjs");
  const options = [
    { key: "spend", name: t("AZEROTH.SnakeTrap.Spend", { talent: snake.name, n: need }), available: can,
      description: can ? t("AZEROTH.SnakeTrap.SpendText", { reach: t(snake.reach === "all" ? "AZEROTH.SnakeTrap.Everyone" : "AZEROTH.SnakeTrap.First"), value: snake.value })
        : t("AZEROTH.SnakeTrap.Short", { n: need }) },
    { key: "plain", name: t("AZEROTH.SnakeTrap.Plain"), description: "" }
  ];
  const pick = await chooseOption(item, options, null, { prompt: t("AZEROTH.SnakeTrap.Prompt", { talent: snake.name }) });
  if (!pick) return null;
  return { spend: pick.key === "spend" && can };
}

/**
 * **THE RANGER'S USES, JUDGED BEFORE ANYTHING IS PAID.** Answers `{sys, plan}` - `sys` the Use's own data with the
 * price this judgement set - or null where refused in words with nothing spent.
 *
 * - Disengage (02, level 11: *As a Reaction, spend 1 Focus to Disengage. Once per encounter it costs no Focus. If
 *   you are Engaged when you do, gain 1 Focus*): judged by every bar a Disengage asks (`refuseDisengage`), in a
 *   fight only (MY READING: out of one there is no Opportunity Attack to avoid); the encounter's first is READ free
 *   here and claimed on the combatant's fight record just before the budget (`claimDisengageFree`).
 * - Sic 'Em under the Beast (*it costs 1 Focus*): the granted Reaction's price.
 * - Snake Trap's 2 Focus on the Snare (`askSnakeTrap`).
 */
export async function judgeRangerUse({ actor, item, sys, onUse = null, snake = null } = {}) {
  let next = sys;
  const plan = { key: null, lines: [] };
  // 04's Sic 'Em: *While you hold the Aspect of the Beast, it costs 1 Focus.*
  if (grantingTalent(actor, item)?.system?.identifier === "sic-em") {
    const clause = clauseOn(actor, "sic-em");
    if (clause?.cost) {
      next = { ...next, cost: { ...(next.cost ?? {}), pool: clause.cost.pool, amount: clause.cost.amount } };
      plan.lines.push(t("AZEROTH.Aspect.Clause.SicEm", { aspect: t("AZEROTH.Aspect.Name.beast"), n: clause.cost.amount }));
    }
  }
  if (snake) {
    const ask = await askSnakeTrap(actor, item, snake);
    if (!ask) return null;
    if (ask.spend) {
      const cost = addedCost(next.cost, snake.cost);
      if (!cost) return refuse("AZEROTH.SnakeTrap.CostClash", { talent: snake.name });
      next = { ...next, cost };
      plan.key ??= "snakeTrap";
      plan.snake = { ...snake, trapId: foundry.utils.randomID() };
    }
  }
  if (onUse?.ranger === "disengage") {
    const fight = actor.activeFight?.() ?? null;
    const combatant = fight?.getCombatantsByActor?.(actor)?.[0] ?? null;
    if (!fight || !combatant) return refuse("AZEROTH.Ranger.Disengage.NoFight", { name: item.name });
    const { refuseDisengage } = await import("./disengage-bars.mjs");
    if (await refuseDisengage(actor)) return null;
    const { turnBudgetRefusal } = await import("../dice/workflows.mjs");
    const short = turnBudgetRefusal(actor, "reaction");
    if (short) return refuse("AZEROTH.Ranger.Disengage.NoReaction", { name: item.name });
    const { engagedInFight } = await import("../canvas/engaged.mjs");
    const engaged = engagedInFight(combatant);
    // *Once per encounter it costs no Focus*: the judgement only READS the encounter's mark (the architect's review
    // of Phases 4 and 5, S2). The claim is written by `claimDisengageFree`, which `useFeature` calls after every
    // refusal and before the budget, so a Use refused here or later never spends the encounter's free Disengage.
    const free = disengageFreeOpen(combatant);
    if (free) next = { ...next, cost: null };
    plan.key = "disengage";
    plan.disengage = { free, engaged, ownTurn: fight.combatant?.id === combatant.id,
      combatId: fight.id, combatantId: combatant.id, claimed: false, kept: false };
  }
  return { sys: next, plan };
}

/** Whether the encounter's free Disengage is still unspent on this combatant's fight record. A read; writes nothing. */
export function disengageFreeOpen(combatant) {
  const had = combatant?.getFlag?.("azeroth-rpg", "signatureEncounter") ?? [];
  return !(Array.isArray(had) && had.includes(DISENGAGE_FREE_MARK));
}

function disengageCombatant(d) {
  return game.combats?.get(d?.combatId ?? "")?.combatants?.get(d?.combatantId ?? "") ?? null;
}

/**
 * **THE ENCOUNTER'S FREE DISENGAGE, CLAIMED** (S2): called by `workflows.useFeature` after every refusal and before
 * the budget (D-768's order). The claim is queued on the combatant (`markEncounterOnce`), so two presses in flight
 * cannot both be free; the press that loses is refused in words with nothing spent. Answers whether it holds.
 */
export async function claimDisengageFree({ actor, item, plan } = {}) {
  const d = plan?.disengage;
  if (!d?.free) return true;
  const combatant = disengageCombatant(d);
  const added = combatant ? (await combatant.markEncounterOnce(DISENGAGE_FREE_MARK))?.added === true : false;
  if (!added) {
    refuse("AZEROTH.Ranger.Disengage.FreeTaken", { name: item?.name ?? actor?.name ?? "" });
    return false;
  }
  d.claimed = true;
  return true;
}

/**
 * **THE FREE DISENGAGE GIVEN BACK** where the Use is refused after the claim (`useFeature`'s `undoBinds`): the mark
 * comes off the fight record, queued with the claim. A Use that landed (`landRangerUse` sets `kept`) keeps it.
 */
export async function releaseDisengageFree({ plan } = {}) {
  const d = plan?.disengage;
  if (!d?.claimed || d.kept) return;
  d.claimed = false;
  const combatant = disengageCombatant(d);
  try { await combatant?.releaseEncounterOnce?.(DISENGAGE_FREE_MARK); }
  catch (err) { console.warn("azeroth-rpg | the free Disengage could not be given back", err); }
}

/**
 * **WHAT A RANGER'S USE LANDS, ONCE IT IS PAID.** Answers the card's lines.
 */
export async function landRangerUse({ actor, item, plan } = {}) {
  const lines = [...(plan?.lines ?? [])];
  if (plan?.key === "disengage" && plan.disengage) {
    const d = plan.disengage;
    d.kept = true;
    const fight = actor.activeFight?.() ?? null;
    const combatant = fight?.getCombatantsByActor?.(actor)?.[0] ?? null;
    // On its own turn 05's Disengage *is* the Move (D-694): one free Move rides the Reaction. On another's turn the
    // creature moves when the table lets it, unmetered, and Disengaging ends with this turn (Evade's span).
    if (d.ownTurn && combatant) await combatant.grantFreeMove(1);
    const { applyCondition } = await import("./durations.mjs");
    // MY READING: off its own turn the Disengaging lasts to the end of the turn now playing, and the move itself is
    // the table's (core meters no move off the mover's turn).
    const span = d.ownTurn ? {} : { until: currentTurnSpan(fight) };
    await applyCondition(actor, "disengaging", span);
    lines.push(t(d.free ? "AZEROTH.Ranger.Disengage.Free" : "AZEROTH.Ranger.Disengage.Paid", { name: actor.name }));
    if (d.engaged) {
      const focus = focusOf(actor);
      if (focus) {
        const { adjustPool } = await import("../documents/pool-writes.mjs");
        const r = await adjustPool(actor, { kind: focus.kind, name: focus.name, itemId: focus.itemId }, 1);
        if ((r?.after ?? 0) > (r?.before ?? 0)) lines.push(t("AZEROTH.Ranger.Disengage.Engaged", { name: actor.name }));
      }
    }
  }
  if (plan?.key === "snakeTrap" && plan.snake) {
    lines.push(t("AZEROTH.SnakeTrap.Line", { talent: plan.snake.name, n: plan.snake.cost?.amount ?? 2 }));
  }
  return lines;
}

/** The span of the turn now playing: Evade's (`dice/chat.mjs`), where the creature's own does not apply. */
function currentTurnSpan(fight) {
  if (!fight?.started || !fight.combatant) return null;
  return { duration: { value: 0, units: "turns", expiry: "turnEnd" },
    start: { combat: fight.id, combatant: fight.combatant.id, round: fight.round, turn: fight.turn, time: game.time.worldTime } };
}

/**
 * **04's SNAKE TRAP ON THE SNARE'S CARD** (*The first creature it catches makes a Body Resilience Test against your
 * Spell DC or is Poisoned equal to your rank. At rank 2 every creature in the radius makes the Test*): the card's
 * poison record (`poisoned`, what a failure lays through `inflictCondition`) and its Test rows, one for each
 * creature the Use names as caught or one the table aims.
 */
export function snakeTrapCard({ actor, snake, catches = [] } = {}) {
  const dc = Number(actor?.system?.spellDC) || null;
  const poisons = [{ name: snake.name, poisoned: Math.max(1, Math.trunc(Number(snake.value)) || 1), statuses: [] }];
  const test = { resilience: snake.resilience, label: CONFIG.AZEROTH?.resiliences?.[snake.resilience] ?? snake.resilience, dc, poison: snake.name };
  const tests = catches.map(c => ({ ...test, named: true, index: c.index, name: c.name ?? "" }));
  if (!tests.length) tests.push({ ...test, named: false, index: null, name: t(snake.reach === "all" ? "AZEROTH.SnakeTrap.Everyone" : "AZEROTH.SnakeTrap.First") });
  return { poisons, tests, record: { version: 1, trapId: snake.trapId, reach: snake.reach, catches: [] } };
}

/* ------------------------------------------------------------------ */
/*  Deterrence under the Monkey                                         */
/* ------------------------------------------------------------------ */

function actorOfRow(row) {
  if (!row) return null;
  const scene = row.sceneId ? game.scenes?.get(row.sceneId) : null;
  const token = row.tokenId ? scene?.tokens?.get(row.tokenId) ?? null : null;
  return token?.actor ?? (row.actorId ? game.actors?.get(row.actorId) ?? null : null);
}

/** Whether Deterrence stands on this creature (its laid state, `effects/talent-states.mjs`). */
async function deterrenceStands(actor) {
  const { deterrencesOf } = await import("./talent-states.mjs");
  return deterrencesOf(actor).length > 0;
}

/**
 * **04's DETERRENCE UNDER THE MONKEY** (*While you hold the Aspect of the Monkey, a melee attack that misses you while
 * it lasts gives you 1 Focus, once a round*): on the active GM's client as a melee attack card that missed is posted,
 * every Ranger it targeted with Deterrence standing and the Monkey held gains 1 Focus, claimed on its round record
 * (out of a fight, once a round of the world's clock: MY READING).
 */
export async function deterrenceOnMiss(message) {
  const flags = message?.flags?.["azeroth-rpg"] ?? {};
  if (flags.kind !== "attack" || flags.parry === true || flags.notAttack) return 0;
  if (flags.strike?.rangeKind !== "melee") return 0;
  if (message.rolls?.[0]?.outcome?.success !== false) return 0;
  let gained = 0;
  const seen = new Set();
  for (const row of Array.isArray(flags.targets) ? flags.targets : []) {
    const actor = actorOfRow(row);
    if (!actor || actor.type !== "character" || seen.has(actor.uuid)) continue;
    seen.add(actor.uuid);
    const clause = clauseOn(actor, "deterrence");
    if (!clause?.missGain || !(await deterrenceStands(actor))) continue;
    const fight = actor.activeFight?.() ?? null;
    const combatant = fight?.getCombatantsByActor?.(actor)?.[0] ?? null;
    if (combatant) {
      const claim = await combatant.markRoundOnce(DETERRENCE_ROUND_MARK);
      if (!claim?.added) continue;
    } else {
      const now = Number(game.time?.worldTime) || 0;
      const at = Number(actor.getFlag("azeroth-rpg", DETERRENCE_CLOCK_FLAG));
      if (Number.isFinite(at) && now < at + 6) continue;
      await actor.setFlag("azeroth-rpg", DETERRENCE_CLOCK_FLAG, now);
    }
    const focus = focusOf(actor);
    if (!focus) continue;
    const { adjustPool } = await import("../documents/pool-writes.mjs");
    const r = await adjustPool(actor, { kind: focus.kind, name: focus.name, itemId: focus.itemId }, clause.missGain.amount ?? 1);
    if ((r?.after ?? 0) > (r?.before ?? 0)) {
      gained += 1;
      const { postFeatureEvent } = await import("./feature-events.mjs");
      const text = t("AZEROTH.Aspect.Clause.Deterrence", { name: actor.name, aspect: t("AZEROTH.Aspect.Name.monkey") });
      await postFeatureEvent({ actor, featureKey: "deterrence-focus", token: actor.getActiveTokens?.(true)?.[0] ?? null, lines: [text] });
    }
  }
  return gained;
}

/** Register at init: the Aspects' hooks and Deterrence's miss. */
export function registerRangerHooks() {
  registerAspectHooks();
  Hooks.on("createChatMessage", message => {
    if (game.users?.activeGM?.isSelf !== true) return;
    if (message?.flags?.["azeroth-rpg"]?.kind !== "attack") return;
    deterrenceOnMiss(message).catch(err => console.warn("azeroth-rpg | Deterrence under the Monkey", err));
  });
}
