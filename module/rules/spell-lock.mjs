/** Spell Lock is tied to one declared Casting Test. It is not a stored Bane
 * on the caster's next spell and never retroactively cancels a resolved cast. */
export const SPELL_LOCK = Object.freeze({ name: "Spell Lock", feet: 30, banes: 1, dc: 14,
  action: "reaction", uses: 1, per: "short", resilience: "spirit", seconds: 6 });
const identity = value => typeof value === "string" && value.trim().length > 0;

/**
 * **AXE TOSS, THE OTHER REACTION TO A CASTING TEST** (14 section 11's Felguard after the class adjustment
 * pass: *As a Reaction, when a creature within 30 feet makes a Casting Test, that Test takes a Bane.*).
 * It rides Spell Lock's window whole - the same GM-side collection, receipt, payment and refund - because
 * the trigger and the Bane are the same; it costs the Reaction alone (no Short Rest use), states no Test
 * and lays nothing after the cast (`aftermath: false`). A receipt names it in `reactor`; a receipt that
 * names nothing is Spell Lock's, so every receipt written before it reads as it did.
 */
export const AXE_TOSS = Object.freeze({ name: "Axe Toss", feet: 30, banes: 1, dc: null,
  action: "reaction", uses: null, per: null, aftermath: false, featureKey: "ability:axe-toss" });

/** The creature abilities that answer a Casting Test inside its window, in the order a creature is asked. */
export const CAST_REACTORS = Object.freeze([SPELL_LOCK, AXE_TOSS]);

/** The reactor a receipt or a row names (`reactor`, else Spell Lock), or null for a name no reactor bears. */
export function castReactorOf(name = SPELL_LOCK.name) {
  return CAST_REACTORS.find(r => r.name === (name ?? SPELL_LOCK.name)) ?? null;
}

/**
 * Whether a creature's ability row is the reactor 14 prints: the Reaction, and for Spell Lock its DC 14 and
 * its one Short Rest use (`usePaid` is whether that use was spent in this claim). A row whose descriptor
 * says otherwise is not offered - a uuid or a name is not a permission.
 */
export function castReactorRowFits(reactor, automation, { usePaid = false } = {}) {
  if (!reactor || automation?.kind !== "utility" || automation.action !== "reaction" || automation.cost?.amount > 0) return false;
  if (reactor.uses === null) return true;
  return automation.dc === reactor.dc && automation.uses?.max === reactor.uses
    && automation.uses.per === reactor.per && automation.uses.value === (usePaid ? 0 : reactor.uses);
}

/** Geometry, visibility, ownership and Reaction budget are measured by the
 * GM adapter. Missing measurements refuse the offer rather than guessing. */
export function spellLockEligible({ reactorUuid, casterUuid, reactorType, health, casterHealth,
  uses, canReact, casting, visible, feet, sameScene, sameLevel, reactor = SPELL_LOCK } = {}) {
  const def = castReactorOf(reactor?.name);
  if (!def) return false;
  return identity(reactorUuid) && identity(casterUuid) && reactorUuid !== casterUuid && reactorType === "npc"
    && Number.isFinite(health) && health > 0 && Number.isFinite(casterHealth) && casterHealth > 0
    && (def.uses === null || (Number.isInteger(uses) && uses > 0)) && canReact === true && casting === true
    && visible === true && sameScene === true && sameLevel === true
    && Number.isFinite(feet) && feet >= 0 && feet <= def.feet;
}

function applies(claim, cast) {
  return identity(cast?.id) && identity(cast?.casterUuid) && identity(claim?.reactorUuid)
    && claim.reactorUuid !== cast.casterUuid && claim.castId === cast.id && claim.casterUuid === cast.casterUuid
    && claim.stage === "paid" && claim.reactionPaid === true && claim.usePaid === true;
}

/** Snapshot this result before rolling. Separate felhunters can each react;
 * duplicated receipts from the same felhunter never add another Bane. */
export function spellLockBanes(claims = [], cast = {}) {
  if (cast.phase !== "open") return { banes: 0, reactors: [] };
  const applying = (Array.isArray(claims) ? claims : []).filter(claim => applies(claim, cast) && castReactorOf(claim.reactor));
  const reactors = [...new Set(applying.map(claim => claim.reactorUuid))].sort();
  // One Bane a creature, whatever it reacted with (a creature has one Reaction).
  const banes = reactors.reduce((sum, uuid) => sum + castReactorOf(applying.find(c => c.reactorUuid === uuid).reactor).banes, 0);
  return { banes, reactors };
}

/**
 * **WHAT A SPELL LOCK SPENT ON A CAST THAT NEVER HAPPENED GETS BACK** (O-788; D-768's order: a cast refused
 * after its reaction window opened is refused with nothing spent, and that includes what a reactor spent on it).
 *
 * - The Short Rest use comes back while the ability is below its maximum (a rest that refilled it gives nothing).
 * - The Reaction comes back only while the fight's round and turn are the ones it was paid in (`fightThen`, the
 *   reactor's own stamp on its receipt) and the reactor's budget shows it spent. A turn that moved may have
 *   refreshed it and spent it again on something else, so nothing is given then (MY READING). Out of a fight a
 *   Reaction costs nothing, so there is nothing to give.
 *
 * @param {{claim?: object, fightThen?: string|null, fightNow?: string|null, reactionRestorable?: boolean,
 *   useValue?: number, useMax?: number}} o
 * @returns {{ok: boolean, reaction: boolean, use: boolean}}
 */
export function spellLockRefund({ claim, fightThen = null, fightNow = null, reactionRestorable = false, useValue, useMax } = {}) {
  if (claim?.stage !== "paid" || claim.reactionPaid !== true || claim.usePaid !== true
    || !identity(claim.reactorUuid) || !identity(claim.castId)) return { ok: false, reaction: false, use: false };
  const reaction = identity(fightThen) && fightNow === fightThen && reactionRestorable === true;
  const use = Number.isInteger(useValue) && Number.isInteger(useMax) && useValue >= 0 && useValue < useMax;
  return { ok: true, reaction, use };
}

/** Whether a paid claim lays anything once the cast resolves (Spell Lock's Silence Test; Axe Toss nothing). */
export function claimHasAftermath(claim) {
  return castReactorOf(claim?.reactor)?.aftermath !== false;
}

/** After the current cast resolves, resolve Spirit resistance independently
 * of whether that cast succeeded. Immunity prevents Silence, not the Bane. */
export function spellLockAftermath(claim, cast = {}, { resistancePassed, silenceImmune = false } = {}) {
  if (cast.phase !== "resolved" || !applies(claim, cast) || castReactorOf(claim.reactor)?.aftermath === false) return null;
  return {
    resist: { resilience: SPELL_LOCK.resilience, dc: SPELL_LOCK.dc },
    silence: resistancePassed === false && silenceImmune === false,
    until: "endOfNextTurn", seconds: SPELL_LOCK.seconds
  };
}
