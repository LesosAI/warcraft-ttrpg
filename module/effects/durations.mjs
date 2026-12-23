/**
 * Durations on the conditions the system itself applies (A1, D-628), on
 * v14's own fields: `duration {value, units, expiry}` and `start {combat,
 * combatant, round, turn}`. Core's registry expires them at the event named
 * and, with `CONFIG.ActiveEffect.expiryAction` set to "delete" at init, the
 * document goes rather than lingering suppressed.
 *
 * Core keys "turnEnd" on `start.combatant` when `start.combat` is the running
 * fight, and fills both at creation with whoever's turn it is - the
 * attacker's. So the victim's own combatant is written here, and the effect
 * ends at the end of the VICTIM's next turn whichever side leads.
 *
 * Conditions toggled by hand carry no duration and never expire; injuries
 * carry one only where the result says "until the end of your next turn".
 *
 * And a scene deleted takes its tokens' timed effects out of core's registry
 * (`forgetSceneEffects`), which core does for a deleted token and forgets for
 * a deleted scene.
 */

// 05's *Round - ~6 seconds*, which the area law reads off the chapter (D-756).
import { ROUND_SECONDS } from "../rules/area-ticks.mjs";
import { conditionEffectOf } from "../rules/condition-carriers.mjs";
// The one law for which of two spans stands longer (D-1005, O-384).
import { keepLongerSpan } from "../rules/death-knight-spells.mjs";

/** Seconds in a span counted on the world's clock, by core's units. */
const CLOCK_UNIT_SECONDS = Object.freeze({ seconds: 1, minutes: 60, hours: 3600, days: 86400 });

/**
 * **WHAT A SPAN HAS LEFT, READ ONE WAY FOR EVERY DOOR** (the close review's findings 1 and 2):
 * the shape `rules/death-knight-spells.mjs#keepLongerSpan` reads, off a standing effect (what core
 * prepared on it: `secondsRemaining`, `remaining`, and no duration at all is a span that never
 * ends) or off a `{duration, start}` about to be laid (the clock's seconds, or the rounds or turns
 * it counts and where a turn sits in its fight). *For the rest of the encounter* (`combatEnd`)
 * reads as endless on both sides, because core prepares it as 0 rounds.
 *
 * @param {object|null} span  an ActiveEffect, or a `{duration, start}`
 * @returns {{temporary: boolean, secondsRemaining: number|null, remaining: number|null, units: string|null, turn: object|null}|null}
 */
export function spanReadOf(span) {
  if (!span) return null;
  const live = Boolean(span._source);
  const src = live ? span._source : span;
  const d = src.duration ?? {};
  const units = d.units ?? null;
  if (d.expiry === "combatEnd") return { temporary: true, secondsRemaining: Infinity, remaining: Infinity, units, turn: null };
  if (live) {
    return { temporary: span.isTemporary !== false, secondsRemaining: span.duration?.secondsRemaining ?? null,
      remaining: span.duration?.remaining ?? null, units, turn: turnPlaceOf(src) };
  }
  const has = d.value !== null && d.value !== undefined && Number.isFinite(Number(d.value));
  const per = CLOCK_UNIT_SECONDS[units] ?? null;
  return { temporary: Boolean(d.expiry) || has, secondsRemaining: has && per ? Number(d.value) * per : null,
    remaining: has ? Number(d.value) : null, units, turn: turnPlaceOf(src) };
}

/**
 * Whether the condition already standing keeps its own span against `timing` (the close
 * review's findings 1 and 2): it stands, it applies, and `keepLongerSpan` answers `"prior"` -
 * a standing copy with no duration (a GM's hand-laid one) never ends, so it is never shortened.
 *
 * @param {object|null} standing  the condition's effect as it stood before this laying
 * @param {{duration: object, start?: object}|null} timing
 */
export function keepsStandingSpan(standing, timing) {
  if (!standing || !timing || standing.active === false) return false;
  return keepLongerSpan(spanReadOf(standing), spanReadOf(timing), { roundSeconds: ROUND_SECONDS }) === "prior";
}

/**
 * **WHERE A TURN-COUNTED SPAN SITS IN ITS FIGHT** (O-384; run close-F2): the fight's turn now, the
 * keyed creature's place in its turns and how many turns a round holds, for
 * `rules/death-knight-spells.mjs#spanSeconds`; null for a span not counted in turns or a fight
 * that is gone or not started. Read off the span's own `start`, never the viewed fight.
 *
 * @param {{duration?: object, start?: object}|null} span  an effect's `_source` or a span to lay
 * @returns {{current: number, keyed: number, turns: number}|null}
 */
export function turnPlaceOf(span) {
  if (span?.duration?.units !== "turns") return null;
  const combat = globalThis.game?.combats?.get?.(span.start?.combat ?? null) ?? null;
  if (!combat?.started || !combat.turns?.length) return null;
  const keyed = combat.turns.findIndex(c => c.id === span.start?.combatant);
  if (keyed < 0) return null;
  return { current: Math.max(0, Math.trunc(Number(combat.turn)) || 0), keyed, turns: combat.turns.length };
}

/** `duration` and `start` for "until the end of your next turn", or null out of a started fight. */
export function untilEndOfNextTurn(actor, combat = actor.activeFight?.() ?? game.combat) {
  if (!combat?.started) return null;
  const combatant = combat.getCombatantsByActor(actor)?.[0] ?? null;
  if (!combatant) return null;
  return {
    duration: { value: 1, units: "turns", expiry: "turnEnd" },
    start: { combat: combat.id, combatant: combatant.id, round: combat.round, turn: combat.turn, time: game.time.worldTime }
  };
}

/**
 * `duration` and `start` for "until the end of THAT turn" (07 §12's Sandstorm, laid at the
 * start of the creature's own turn): it ends as the turn it was laid in ends, or null out
 * of a started fight. **Verified against 14.367's source** (`client/documents/active-effect.mjs`
 * `_prepareCombatBasedDuration`, `isExpiryEvent`; `client/helpers/active-effect-registry.mjs`
 * `refresh`): a `turns` span of 0 started on the current turn prepares `remaining` as
 * `0 - 0 = 0`, so the duration is reached at once; `isExpiryEvent` answers false for every
 * event but `turnEnd` (and for `updateWorldTime` while the actor is in combat), and true for
 * `turnEnd` only where `combat.previous.combatantId` is `start.combatant` - the creature's own
 * turn ending. So it ends as the turn it was laid in ends, and not before (the 2a review, L6).
 */
export function untilEndOfTurn(actor, combat = actor.activeFight?.() ?? game.combat) {
  const d = untilEndOfNextTurn(actor, combat);
  return d ? { ...d, duration: { ...d.duration, value: 0 } } : null;
}

/** `duration` and `start` for "until your next turn" - it ends as the victim's turn starts. */
export function untilNextTurn(actor, combat = actor.activeFight?.() ?? game.combat) {
  const d = untilEndOfNextTurn(actor, combat);
  return d ? { ...d, duration: { ...d.duration, expiry: "turnStart" } } : null;
}

/**
 * **A SPAN THAT WAITS ON A TURN, OUT OF A FIGHT** (D-778; the lead, 2026-10-03, on
 * O-161: *"Player can use them at anytime if selected."*). Fourteen Uses refused
 * out of a fight because nothing would end what they laid - Taunt, Judgement,
 * Deterrence, Cloak of Shadows, Shadow Dance, Overkill, 02's Ward, Silence,
 * Ascendance, Doom Winds, Spirit Walk, Icy Veins, Prismatic Ward and Soul Fire. Out
 * of a fight such a span is **one round of the world's clock**: 05's *Round - ~6
 * seconds* (`rules/area-ticks.mjs#ROUND_SECONDS`), a v14 span in `seconds` that
 * core's own registry ends when the clock passes it - the route a spell's minute
 * already takes out of a fight (`spellTiming`, `ticks.mjs#tickHasClock`'s *a span
 * the world's clock counts*). MY READING, for the lead: *until your next turn* and
 * *until the end of your next turn* are both one round there, since no turn has a
 * length out of a fight, and *N rounds* is N of them.
 *
 * @param {number} [rounds]
 * @param {number} [time]  the world's time now
 * @returns {{duration: {value: number, units: "seconds"}, start: {time: number}}}
 */
export function clockRounds(rounds = 1, time = globalThis.game?.time?.worldTime ?? 0) {
  const n = Math.max(1, Math.trunc(Number(rounds)) || 1);
  return { duration: { value: n * ROUND_SECONDS, units: "seconds" }, start: { time: Number(time) || 0 } };
}

/** *Until your next turn*: the fight's span, or one round of the world's clock out of one (D-778). */
export function untilNextTurnOrRound(actor) {
  return untilNextTurn(actor) ?? clockRounds(1);
}

/** *Until the end of your next turn*: the fight's span, or one round of the world's clock (D-778). */
export function untilEndOfNextTurnOrRound(actor) {
  return untilEndOfNextTurn(actor) ?? clockRounds(1);
}

/**
 * *Until the end of the CURRENT turn* (07's Aegis; O-974), whoever's turn it is: a Reaction is cast on somebody else's,
 * so the span is keyed on the fight's current combatant and never on the caster (`untilEndOfTurn` above, a span of 0
 * turns). MY READING, for the lead: out of a fight it is one round of the world's clock, D-778's reading.
 *
 * @param {Actor} actor  whose fight is asked
 */
export function untilEndOfCurrentTurnOrRound(actor, combat = actor?.activeFight?.() ?? game.combat) {
  const current = combat?.started ? combat.combatant : null;
  if (!current) return clockRounds(1);
  return {
    duration: { value: 0, units: "turns", expiry: "turnEnd" },
    start: { combat: combat.id, combatant: current.id, round: combat.round, turn: combat.turn, time: game.time.worldTime }
  };
}

/**
 * **UNTIL THE END OF THE ROUND** (14's Arcane Breath, Enfeeble, Sell Them Out, Amani Fury;
 * D-809): core's `roundEnd` expiry in the creature's started fight (14.367
 * `Combat#onEndRound` refreshes the registry with `roundEnd`; the shape `useGear` has
 * written since D-772 for a Boon that lasts the round), and one round of the world's
 * clock out of one (D-778's reading).
 *
 * @param {Actor} actor  the creature it lands on
 */
export function untilEndOfRound(actor, combat = actor?.activeFight?.() ?? game.combat) {
  if (!combat?.started) return clockRounds(1);
  const combatant = combat.getCombatantsByActor(actor)?.[0] ?? null;
  if (!combatant) return clockRounds(1);
  return {
    duration: { value: 0, units: "rounds", expiry: "roundEnd" },
    start: { combat: combat.id, combatant: combatant.id, round: combat.round, turn: combat.turn, time: game.time.worldTime }
  };
}

/**
 * **FOR THE REST OF THE ENCOUNTER** (14's Take the Mind; D-809): core's `combatEnd`
 * expiry in the creature's started fight, or null out of one - an encounter that has
 * not begun has no end the clock can name, and the condition is the table's to lift.
 *
 * @param {Actor} actor
 */
export function untilEncounterEnd(actor, combat = actor?.activeFight?.() ?? game.combat) {
  if (!combat?.started) return null;
  const combatant = combat.getCombatantsByActor(actor)?.[0] ?? null;
  if (!combatant) return null;
  return {
    duration: { value: 0, units: "rounds", expiry: "combatEnd" },
    start: { combat: combat.id, combatant: combatant.id, round: combat.round, turn: combat.turn, time: game.time.worldTime }
  };
}

/** *For N rounds*: the fight's rounds, or N rounds of the world's clock out of one (D-778). */
export function roundsOrClock(actor, rounds = 1) {
  return spellTiming(actor, { value: Math.max(1, Math.trunc(Number(rounds)) || 1), units: "rounds", expiry: "turnEnd" }) ?? clockRounds(rounds);
}

/**
 * *For one minute* (the Legacy branches' door 26: 04's The Vault Opens, Banshee's
 * Wail, Thrall of the Banshee): ten of the fight's rounds in the creature's started
 * fight - 05's *Round - ~6 seconds* - and the world's minute out of one, the span
 * 02's Curse has laid its Bane for since D-775.
 *
 * @param {Actor} actor  the creature the condition lands on
 * @param {number} [minutes]
 */
export function minuteSpan(actor, minutes = 1) {
  const n = Math.max(1, Math.trunc(Number(minutes)) || 1);
  return fightRounds(actor, n * 10) ?? spellTiming(actor, { value: n, units: "minutes" });
}

/** The fight's rounds where the creature has a started fight, else null. */
function fightRounds(actor, rounds) {
  return actor?.activeFight?.() ? spellTiming(actor, { value: rounds, units: "rounds", expiry: "turnEnd" }) : null;
}

/**
 * Put a condition on an actor with a duration (D-628): the status through
 * `toggleStatusEffect`, then the duration written onto the effect it made.
 * With no fight running the condition is applied and holds, as it would by
 * hand.
 */
export async function applyCondition(actor, id, { value = null, until = null } = {}) {
  // **NEVER A CARRIER** (D-997): a tick or affliction carrier holding the status (Frost Fever's
  // Slowed) is not the condition, and a span written onto it ends the disease. The condition's
  // own effect is laid beside it (`ownEffect`), through the actor's one toggle door so every
  // refusal still holds, and the span lands on that.
  const standing = conditionEffectOf(actor.effects, id);
  if (!standing) await actor.toggleStatusEffect(id, { active: true, ownEffect: true });
  const effect = conditionEffectOf(actor.effects, id);
  if (!effect) return null;
  const update = {};
  if (value !== null) update["flags.azeroth-rpg.value"] = value;
  // A ready-made `{duration, start}` (a spell's minute, 2026-09-06) rides as it is.
  const timing = until && typeof until === "object" ? until
    : until === "endOfNextTurn" ? untilEndOfNextTurn(actor) : until === "nextTurn" ? untilNextTurn(actor)
      // D-778's turn-keyed span that ends out of a fight too: one round of the world's clock there
      // (the close review's finding 2 - Frozen Edge's Slowed laid before the fight never ended).
      : until === "endOfNextTurnOrRound" ? untilEndOfNextTurnOrRound(actor) : until === "nextTurnOrRound" ? untilNextTurnOrRound(actor)
      : until === "endOfTurn" ? untilEndOfTurn(actor)
      // 14's *until the end of the round* and *for the rest of the encounter* (D-809).
      : until === "endOfRound" ? untilEndOfRound(actor) : until === "encounter" ? untilEncounterEnd(actor) : null;
  // **THE LONGER SPAN STANDS, FOR EVERY CALLER** (the close review's findings 1 and 2): a copy of
  // the condition that already stood keeps its own span where it runs longer than this one - a
  // spell's minute is never cut to a turn by a later hit, and a hand-laid one is never made to end.
  if (timing && !keepsStandingSpan(standing, timing)) Object.assign(update, timing);
  if (Object.keys(update).length) await effect.update(update);
  return effect;
}

/**
 * The v14 `duration` and `start` for a spell laid on an actor (2026-09-06):
 * rounds in the actor's started fight, keyed on the actor's own combatant
 * as every timed condition is (D-628); world time otherwise; null where the
 * spell has no span the clock can hold.
 * @param {Actor} actor
 * @param {{value: number, units: string, expiry?: string}|null} spec  From rules/spell-effects.mjs#effectDuration.
 */
export function spellTiming(actor, spec) {
  if (!spec) return null;
  if (spec.units === "rounds" || spec.units === "turns") {
    const combat = actor.activeFight?.() ?? game.combat;
    if (!combat?.started) return null;
    const combatant = combat.getCombatantsByActor(actor)?.[0] ?? null;
    return {
      duration: { value: spec.value, units: spec.units, expiry: spec.expiry ?? "turnEnd" },
      start: { combat: combat.id, combatant: combatant?.id ?? null, round: combat.round, turn: combat.turn, time: game.time.worldTime }
    };
  }
  return { duration: { value: spec.value, units: spec.units }, start: { time: game.time.worldTime } };
}

/**
 * **A SPELL'S SPAN ON A CREATURE, WHOEVER'S TURN IT IS KEYED ON** (the sweep's stage 2,
 * D-891): `spellTiming` keys a span on the creature it lands on, and 07's *until the end of
 * your next turn* is the CASTER's (`rules/spell-effects.mjs#effectDuration`'s `of: "caster"`):
 * that span is keyed on the caster's combatant, as a tick's `casterTurnEnd` is, and out of the
 * caster's fight it is one round of the world's clock. A span of 0 turns is *until the end of
 * your turn*.
 *
 * @param {Actor} actor   the creature it lands on
 * @param {object|null} spec  `effectDuration`'s
 * @param {Actor|null} caster
 */
export function spanOn(actor, spec, caster = null) {
  if (spec?.of !== "caster") return spellTiming(actor, spec);
  const keyed = caster ? (Number(spec.value) === 0 ? untilEndOfTurn(caster) : untilEndOfNextTurn(caster)) : null;
  return keyed ?? clockRounds(1);
}

/**
 * **A SCENE DELETED TAKES ITS TOKENS' TIMED EFFECTS OUT OF CORE'S REGISTRY**
 * (the full-suite fix of D-757, 2026-09-26).
 *
 * Core expires a timed effect through `ActiveEffect.registry` (14.367,
 * `client/helpers/active-effect-registry.mjs`), and takes a token actor's
 * effects out of it when the TOKEN is deleted (`TokenDocument#_onDelete` runs
 * the synthetic actor's `_onDelete`). A SCENE deleted runs neither:
 * `Scene#_onDelete` never visits its tokens, so every unlinked token on it
 * keeps its timed effects registered until the garbage collector happens by.
 * The next event that judges one expired - the world's clock passing a
 * spell's minute, or passing at all for *until the end of its next turn* on a
 * creature in no fight - has the active GM's client delete it in a batch
 * naming the deleted scene. The server refuses it, *The Scene <id> does not
 * exist in scenes*, and answers a batch with a refusal in it with every
 * operation's DRY RUN, whose serialized parent the client then refuses too:
 * *A parent Document provided to the database operation must be a Document
 * instance*. The full suite raised all four at the first `game.time.advance`
 * it ever made, off three Slows the spell-effects batch had laid on unlinked
 * Ghouls of two scenes it deleted long before.
 *
 * So this does what core does for a deleted token, for every token of a
 * deleted scene, on every client (each keeps its own registry). The spans are
 * untouched - A1's *until the end of its next turn* and 07's minute are still
 * core's to count - and a token of a scene the world still holds is never
 * read here.
 */

/**
 * The actors whose timed effects a deleted scene strands in the registry: the
 * synthetic actor of every unlinked token whose delta was ever materialized.
 * A linked token's actor is the world's and outlives the scene; a LAZY delta
 * was never materialized, so nothing of it was registered, and reading its
 * `delta` would build it only to forget it.
 *
 * @param {Scene|null} scene
 * @returns {Actor[]}
 */
export function strandedActors(scene) {
  const out = [];
  for (const token of scene?.tokens ?? []) {
    if (!token || token.actorLink || token.isLazyDelta) continue;
    const actor = token.delta?.syntheticActor ?? null;
    if (actor) out.push(actor);
  }
  return out;
}

/**
 * Take a deleted scene's token actors out of core's effect registry, through
 * core's own door (`ActiveEffectRegistry#deleteFromParent`, which walks the
 * actor's effects and its items').
 *
 * @param {Scene|null} scene
 * @param {object|null} [registry]  core's `ActiveEffect.registry`
 * @returns {number} how many actors had an effect forgotten
 */
export function forgetSceneEffects(scene, registry = globalThis.foundry?.documents?.ActiveEffect?.registry ?? null) {
  if (typeof registry?.deleteFromParent !== "function") return 0;
  let forgotten = 0;
  for (const actor of strandedActors(scene)) {
    if (registry.deleteFromParent(actor)) forgotten++;
  }
  return forgotten;
}

/** Registered at init beside `CONFIG.ActiveEffect.expiryAction`, on every client. */
export function registerDurationHooks() {
  Hooks.on("deleteScene", scene => {
    forgetSceneEffects(scene);
  });
}
