/**
 * **THE RANGER'S ASPECTS, AT THE TABLE** (02's Aspects feature and table; 04's
 * ten Aspect clauses; the Rogue, Druid and Ranger rework, Phases 4 and 5).
 *
 * The law is `rules/aspects.mjs`. This module is the door and the readers:
 * - `changeAspect` is the ONE writer of the record (`flags.azeroth-rpg.aspects`):
 *   the Combat tab's control and the banner chip both press it. It judges
 *   (`aspectChange`), asks which to let go of at a full hold of two through the
 *   one chooser, claims the turn's change on the combatant's round record
 *   (`markRoundOnce`, a `turnMark`) and only then writes. Out of a fight it is
 *   free (02 says *Once a turn*, and out of a fight there is no turn).
 * - the readers every door asks: `aspectOn` (held and, for the Cheetah, not
 *   lost to damage), `clauseOn` (a talent's clause whose Aspect is on), and the
 *   payload helpers below, each read where its number lands.
 * - the Cheetah's loss: `cheetahStruck`, called by `AzerothActor#applyDamage`,
 *   writes the mark; `aspectTurnStart` and the GM's sweep take it off.
 *
 * It imports no effect or document module statically, so `combat.mjs`,
 * `actor.mjs` and `workflows.mjs` may import it without a cycle.
 */

import {
  ASPECT_FLAG, ASPECT_ORDER, aspectActive, aspectCapacity, aspectChange, aspectClock, aspectDamage,
  aspectFacts, aspectPanel, aspectsKnown, cheetahLossMark, cheetahLost, clauseActive, takenClauses, wildBoonBears
} from "../rules/aspects.mjs";
import { turnMark } from "../rules/class-answers.mjs";
import { meleeInHand } from "../rules/reactions.mjs";

/** The turn mark the change is claimed under, on the combatant's round record. */
export const ASPECT_TURN_MARK = "aspect";

/** The update option the Phase 6 picture reads: `{sceneId, tokenId, took, dropped}`. */
export const ASPECT_CUE_OPTION = "azerothAspectCue";

const t = (key, params) => (params ? game.i18n.format(key, params) : game.i18n.localize(key));

function refuse(key, params) {
  ui.notifications?.warn(t(key, params));
  return null;
}

/* ------------------------------------------------------------------ */
/*  Reading                                                             */
/* ------------------------------------------------------------------ */

/** The stored record, raw. */
export function aspectRaw(actor) {
  return actor?.getFlag?.("azeroth-rpg", ASPECT_FLAG) ?? null;
}

/** `{aspects, cheetahLoss}` off the actor. */
export function aspectFactsOf(actor) {
  return aspectFacts(aspectRaw(actor));
}

/** The actor's own fight as the pure clock reads it. */
function plainFight(actor) {
  const fight = actor?.activeFight?.() ?? null;
  if (!fight) return null;
  return {
    id: fight.id, round: fight.round, turn: fight.turn,
    turns: (fight.turns ?? []).map(c => ({ actorId: c.actorId ?? c.actor?.id ?? null }))
  };
}

/** The Cheetah's clock for this creature now. */
export function aspectClockOf(actor, { turnStarted = null } = {}) {
  const clock = aspectClock({ fight: plainFight(actor), actorId: actor?.id ?? null, worldTime: game.time?.worldTime ?? 0 });
  if (turnStarted !== null && clock.combatId) clock.turnStarted = turnStarted;
  return clock;
}

/** Whether an Aspect's benefits apply to this creature now. A character's alone. */
export function aspectOn(actor, key) {
  if (actor?.type !== "character") return false;
  return aspectActive(aspectFactsOf(actor), key, aspectClockOf(actor));
}

/** The ten clauses of the talents taken (`takenClauses`). */
export function clausesOf(actor) {
  return takenClauses(actor?.takenTalents?.() ?? []);
}

/** A talent's clause that bears now (its rank reached and its Aspect on), or null. */
export function clauseOn(actor, id) {
  if (actor?.type !== "character") return null;
  return clauseActive(clausesOf(actor), id, aspectFactsOf(actor), aspectClockOf(actor));
}

function featureNames(actor) {
  return [...(actor?.items ?? [])].filter(i => i.type === "feature").map(i => i.name);
}

/**
 * **THE PRICES AN ASPECT SETS ON A RIDER** (04's Wing Clip: *While you hold the Aspect of the Monkey, it costs 1
 * Focus*): `{identifier: amount}` for `rules/riders.mjs#ridersFor`'s `aspectCosts`. Sic 'Em's price is a Use's and is
 * set at `effects/ranger-rework.mjs#judgeRangerUse`.
 */
export function rangerAspectCosts(actor) {
  const out = {};
  if (actor?.type !== "character") return out;
  for (const c of clausesOf(actor)) {
    if (!c?.cost || c.id === "sic-em") continue;
    if (clauseOn(actor, c.id)?.cost) out[c.id] = Math.max(0, Math.trunc(Number(c.cost.amount)) || 0);
  }
  return out;
}

/** The Aspects this Ranger knows. */
export function knownOf(actor) {
  return aspectsKnown(featureNames(actor));
}

/** How many it may hold at once (Wild Bond: two). */
export function capacityOf(actor) {
  return aspectCapacity(featureNames(actor));
}

/**
 * The turn's change: in a fight the mark it would be claimed under, or null
 * where this turn's is spent. Out of a fight nothing is counted.
 */
export function aspectTurnState(actor) {
  const fight = actor?.activeFight?.() ?? null;
  if (!fight) return { fight: null, combatant: null, mark: null, used: false };
  const combatant = fight.getCombatantsByActor?.(actor)?.[0] ?? null;
  if (!combatant) return { fight, combatant: null, mark: null, used: false };
  const record = combatant.getFlag?.("azeroth-rpg", "round") ?? {};
  const used = record?.number === fight.round ? (record.once ?? []) : [];
  const mark = turnMark(ASPECT_TURN_MARK, fight.turn, used);
  return { fight, combatant, mark, used: !mark };
}

/* ------------------------------------------------------------------ */
/*  The payloads, each read where its number lands                      */
/* ------------------------------------------------------------------ */

/**
 * **THE HAWK'S DAMAGE** (*Your ranged weapon attacks deal 1 more damage*; 04's
 * Deadeye: *While your Quarry is full ... adds your tier ... in place of its
 * own number*). Read by `rollTest` beside its other talent Ratings for a
 * character's weapon attack at range, never a Parry.
 */
export function hawkRating(actor, { kind = null, parry = false, rangeKind = null } = {}) {
  if (kind !== "attack" || parry || rangeKind !== "ranged") return 0;
  if (!aspectOn(actor, "hawk")) return 0;
  const quarry = (actor.poolSnapshot?.() ?? []).find(p => p?.name === "quarry") ?? null;
  const quarryFull = Boolean(quarry && Number(quarry.max) > 0 && Number(quarry.value) >= Number(quarry.max));
  return aspectDamage("rangedDamage", { clauses: clausesOf(actor), tier: actor.system?.tier ?? 1, quarryFull });
}

/**
 * **THE MONKEY'S DEFENSE** (*While you wield a melee weapon, your Defense rises
 * by 1 against melee attacks*): 1 where the Monkey is on and a melee weapon is
 * in hand, read by the roll dialog's target snapshot for a melee attack.
 */
export function monkeyDefense(actor) {
  if (!aspectOn(actor, "monkey")) return 0;
  const weapons = (actor.readyWeapons?.() ?? []).map(i => ({ name: i.name, ...(i.system ?? {}) }));
  return meleeInHand(weapons).length ? 1 : 0;
}

/**
 * **THE MONKEY'S PARRY** (*a successful Parry gives you 1 Focus*): the gain
 * line a held Parry adds to what it builds, in `parryGainsFor`'s shape.
 */
export function monkeyParryGains(actor) {
  if (!aspectOn(actor, "monkey")) return [];
  return [{ pool: "focus", amount: 1, name: game.i18n.localize("AZEROTH.Aspect.Name.monkey") }];
}

/**
 * **THE BEAST'S DAMAGE ON THE COMPANION** (*Your companion's attacks deal 1
 * more damage*; Master of Wilds: *adds your tier ... in place of its own
 * number*), for `documents/bound.mjs#syncBoundFor`'s snapshot.
 */
export function beastDamageOf(owner) {
  if (!aspectOn(owner, "beast")) return 0;
  return aspectDamage("companionDamage", { clauses: clausesOf(owner), tier: owner.system?.tier ?? 1 });
}

/**
 * **THE CHEETAH'S FOCUS** (*At the start of your turn you gain your Focus even
 * if you moved during your last turn, if you were not Engaged*). Judged as the
 * turn starts and BEFORE the loss is taken off, so a hit taken since the last
 * turn blocks the gain (O-971 is open on that order; this is the sentence as it
 * reads: the benefits are lost *until the start of your next turn*, and the
 * gain is one of them). Engaged is still read by `focusRefills`.
 */
export function cheetahKeepsFocus(actor) {
  if (actor?.type !== "character") return false;
  return aspectActive(aspectFactsOf(actor), "cheetah", aspectClockOf(actor, { turnStarted: false }));
}

/** The Cheetah's Speed part (10 feet), or 0. Read by `CharacterData`. */
export function cheetahSpeedOf(raw, clock) {
  return aspectActive(aspectFacts(raw), "cheetah", clock) ? 10 : 0;
}

/** Whether the aura door's Aspect of the Wild stands on this creature. */
export function wildLaidOn(actor) {
  return [...(actor?.effects ?? [])].some(e => e.active !== false && !e.disabled
    && e.flags?.["azeroth-rpg"]?.aura?.group === "aspect:wild");
}

/**
 * **THE WILD'S BOON ON A RESILIENCE TEST** (*a Boon on Body Resilience Tests
 * against poison and disease*): 1 where the creature stands in a laid Aspect
 * of the Wild (the aura door's effect) and the Test is one it reaches.
 */
export function wildBoonOn(actor, facts = {}) {
  if (!wildLaidOn(actor)) return 0;
  return wildBoonBears(facts) ? 1 : 0;
}

/**
 * **THE BEAST'S TRAIL BOON** (*you have a Boon on Tests to follow a trail while
 * it is within 30 feet*): whether the companion stands within 30 feet, or
 * `null` where it cannot be measured (no token for one of them, or two scenes).
 */
export async function beastTrailReach(actor) {
  if (!aspectOn(actor, "beast")) return { on: false, near: false };
  const { boundOf } = await import("../documents/bound.mjs");
  const companion = boundOf(actor, "companion")?.[0] ?? null;
  if (!companion) return { on: true, near: false, none: true };
  const mine = actor.getActiveTokens?.()?.[0]?.document ?? null;
  const theirs = companion.getActiveTokens?.()?.[0]?.document ?? null;
  if (!mine || !theirs || mine.parent?.id !== theirs.parent?.id) return { on: true, near: null };
  const { feetBetweenFootprints, footprintOf } = await import("../canvas/footprints.mjs");
  const feet = feetBetweenFootprints(footprintOf(mine), footprintOf(theirs));
  return { on: true, near: typeof feet === "number" && feet <= 30, feet };
}

/* ------------------------------------------------------------------ */
/*  The door                                                            */
/* ------------------------------------------------------------------ */

/** The token the Ranger stands as, for the cue's record. */
function cueRecord(actor, took, dropped) {
  const token = actor.getActiveTokens?.()?.[0]?.document ?? null;
  return { sceneId: token?.parent?.id ?? null, tokenId: token?.id ?? null, took: took ?? null, dropped: dropped ?? [] };
}

/**
 * **TAKE OR DROP AN ASPECT** (02: *Once a turn, using no action, you may take
 * one Aspect you know or drop the one you hold*). The ONE writer.
 *
 * @param {Actor} actor
 * @param {{take?: string|null, drop?: string|null}} o
 * @returns {Promise<{aspects: string[]}|{unchanged: true}|null>}
 */
export async function changeAspect(actor, { take = null, drop = null } = {}) {
  if (!actor?.isOwner) return refuse("AZEROTH.Aspect.Refuse.NotOwner");
  const feature = [...(actor.items ?? [])].find(i => i.type === "feature" && i.name === "Aspects") ?? null;
  if (!feature) return refuse("AZEROTH.Aspect.Refuse.NoFeature");
  const judge = (dropping) => {
    const facts = aspectFactsOf(actor);
    const state = aspectTurnState(actor);
    return { facts, state, plan: aspectChange({ known: knownOf(actor), held: facts.aspects, take, drop: dropping,
      capacity: capacityOf(actor), usedThisTurn: state.used }) };
  };
  let { facts, state, plan } = judge(drop);
  if (plan.unchanged) return { unchanged: true };
  if (plan.refusal) return refuse(plan.refusal);
  let dropping = drop;
  if (plan.ask === "drop") {
    // 02 says nothing of which to let go of at a hold of two: the one chooser asks (the brief).
    const { chooseOption } = await import("../dice/workflows.mjs");
    const options = plan.choices.map(key => ({ key, name: t(`AZEROTH.Aspect.Name.${key}`), description: t(`AZEROTH.Aspect.Effect.${key}`) }));
    const pick = await chooseOption(feature, options, null, {
      label: "AZEROTH.Aspect.Drop",
      prompt: t("AZEROTH.Aspect.AskDrop", { name: t(`AZEROTH.Aspect.Name.${take}`) })
    });
    if (!pick?.key) return null;
    dropping = pick.key;
    // Judged again: the turn's change may have gone while the chooser stood.
    ({ facts, state, plan } = judge(dropping));
    if (plan.unchanged) return { unchanged: true };
    if (plan.refusal) return refuse(plan.refusal);
    if (plan.ask) return null;
  }
  // **THE TURN'S CHANGE IS CLAIMED BEFORE ANYTHING IS WRITTEN** (D-761's queue): two presses in
  // flight cannot both find it unspent.
  if (state.combatant && state.mark) {
    const claim = await state.combatant.markRoundOnce(state.mark);
    if (!claim?.added) return refuse("AZEROTH.Aspect.Refuse.OncePerTurn");
  }
  const before = facts.aspects;
  const after = plan.aspects;
  const dropped = before.filter(k => !after.includes(k));
  const took = after.find(k => !before.includes(k)) ?? null;
  // The Cheetah's loss is kept while the Cheetah is still held: dropping and taking it again
  // in one turn is not a way round *until the start of your next turn* (MY READING).
  const loss = after.includes("cheetah") ? facts.cheetahLoss : null;
  await actor.update({ [`flags.azeroth-rpg.${ASPECT_FLAG}`]: { held: after, loss } },
    { [ASPECT_CUE_OPTION]: cueRecord(actor, took, dropped) });
  // The Beast's damage rides the companion's bond effects (`syncBoundFor`).
  if (before.includes("beast") !== after.includes("beast")) {
    try {
      const { syncBoundFor } = await import("../documents/bound.mjs");
      await syncBoundFor(actor);
    } catch (err) {
      console.warn("azeroth-rpg | the Aspect of the Beast's companion sync", err);
    }
  }
  return { aspects: after, took, dropped };
}

/**
 * **THE SHEET'S ACTION** (`data-action="changeAspect"`, the Combat tab's panel): `data-aspect` the Aspect,
 * `data-aspect-op` `take` or `drop`. Bound to the sheet by the actions map, so `this` is the sheet.
 */
export async function changeAspectAction(event, target) {
  const actor = this?.actor ?? null;
  const key = target?.dataset?.aspect ?? null;
  if (!actor || !key) return null;
  return changeAspect(actor, target.dataset.aspectOp === "drop" ? { drop: key } : { take: key });
}

/** Every open sheet of a Ranger in this fight, drawn again (a new turn opens the change). */
function redrawRangers(combat) {
  for (const combatant of combat?.combatants ?? []) {
    const actor = combatant.actor;
    if (actor?.type !== "character" || !actor.hasFeature?.("Aspects")) continue;
    for (const app of Object.values(actor.apps ?? {})) if (app?.rendered) app.render?.();
  }
}

/**
 * The Aspect panel's context: every Aspect of 02's table in order, with its
 * name, its effect and the control's state.
 */
export function aspectPanelOf(actor) {
  if (actor?.type !== "character" || !actor.hasFeature?.("Aspects")) return null;
  const facts = aspectFactsOf(actor);
  const state = aspectTurnState(actor);
  const capacity = capacityOf(actor);
  const rows = aspectPanel({ known: knownOf(actor), facts, capacity, usedThisTurn: state.used, now: aspectClockOf(actor) })
    .map(row => ({
      ...row,
      name: t(`AZEROTH.Aspect.Name.${row.key}`),
      effect: t(`AZEROTH.Aspect.Effect.${row.key}`),
      whyText: row.why ? t(row.why, { level: row.level }) : "",
      lostText: row.lost ? t("AZEROTH.Aspect.Panel.Lost") : ""
    }));
  const held = rows.filter(r => r.held);
  return {
    rows, capacity, used: state.used, inFight: Boolean(state.fight),
    heldNames: held.map(r => r.name).join(", "),
    countText: t("AZEROTH.Aspect.Panel.Count", { n: held.length, max: capacity })
  };
}

/** The banner's chip: the Aspects held, or null. */
export function aspectChipOf(actor) {
  if (actor?.type !== "character" || !actor.hasFeature?.("Aspects")) return null;
  const facts = aspectFactsOf(actor);
  if (!facts.aspects.length) return null;
  const clock = aspectClockOf(actor);
  const names = ASPECT_ORDER.filter(k => facts.aspects.includes(k)).map(k => {
    const lost = !aspectActive(facts, k, clock);
    return lost ? t("AZEROTH.Aspect.Chip.Lost", { name: t(`AZEROTH.Aspect.Name.${k}`) }) : t(`AZEROTH.Aspect.Name.${k}`);
  });
  return { label: names.join(", "), title: t("AZEROTH.Aspect.Chip.Title", { names: names.join(", ") }) };
}

/* ------------------------------------------------------------------ */
/*  The Cheetah's loss                                                  */
/* ------------------------------------------------------------------ */

/** Whether the striker is held by this Ranger's Snare (04's Trapper clause reads it). */
function heldBySnareOf(striker, ranger) {
  if (!striker || !ranger) return false;
  return [...(striker.effects ?? [])].some(e => e.active !== false && !e.disabled
    && e.statuses?.has?.("entangled") && e.flags?.["azeroth-rpg"]?.snare?.source === ranger.uuid);
}

/**
 * **THE CHEETAH, STRUCK** (*When you take damage, you lose this Aspect's
 * benefits until the start of your next turn*). Called by `applyDamage` once
 * the Health (and any temporary Health) is written for a blow that took some;
 * a hit on temporary Health is damage taken (MY READING). 04's Trapper: *damage
 * from a creature held by your Snare does not take that Aspect's benefits from
 * you*.
 */
export async function cheetahStruck(actor, { by = null } = {}) {
  if (actor?.type !== "character") return false;
  const facts = aspectFactsOf(actor);
  if (!facts.aspects.includes("cheetah")) return false;
  const clock = aspectClockOf(actor);
  if (cheetahLost(facts.cheetahLoss, clock)) return false;
  const striker = typeof by === "string" ? (globalThis.fromUuidSync?.(by) ?? null) : by;
  if (striker && clauseActive(clausesOf(actor), "trapper", facts, clock) && heldBySnareOf(striker, actor)) return false;
  if (!actor.isOwner) return false;
  const mark = cheetahLossMark(clock);
  await actor.update({ [`flags.azeroth-rpg.${ASPECT_FLAG}.loss`]: mark });
  return true;
}

/**
 * **THE START OF THE RANGER'S TURN** (active GM, `AzerothCombat#_onStartTurn`):
 * a loss mark that has ended comes off, so the Speed is derived again.
 */
export async function aspectTurnStart(actor) {
  if (actor?.type !== "character") return;
  const raw = aspectRaw(actor);
  if (!raw?.loss) return;
  if (cheetahLost(raw.loss, aspectClockOf(actor))) return;
  await actor.update({ [`flags.azeroth-rpg.${ASPECT_FLAG}.loss`]: null });
}

/**
 * **THE GM'S SWEEP** (the world's clock and a fight's end): every character
 * whose loss mark has ended has it taken off.
 */
export async function sweepCheetahMarks() {
  if (!game.users?.activeGM?.isSelf) return;
  for (const actor of game.actors ?? []) {
    const raw = aspectRaw(actor);
    if (!raw?.loss) continue;
    if (cheetahLost(raw.loss, aspectClockOf(actor))) continue;
    try {
      await actor.update({ [`flags.azeroth-rpg.${ASPECT_FLAG}.loss`]: null });
    } catch (err) {
      console.warn("azeroth-rpg | the Cheetah's loss sweep", err);
    }
  }
}

/** Register at init. */
export function registerAspectHooks() {
  Hooks.on("updateWorldTime", () => { sweepCheetahMarks(); });
  Hooks.on("deleteCombat", () => { sweepCheetahMarks(); });
  // A new turn opens the turn's change again: the panel's controls are drawn anew.
  Hooks.on("updateCombat", (combat, changes) => {
    if ("turn" in (changes ?? {}) || "round" in (changes ?? {})) redrawRangers(combat);
  });
}
