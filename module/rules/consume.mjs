/**
 * **07's CONSUME** (*The demon is destroyed and you gain temporary Health equal to twice its remaining Health, to a
 * maximum of twice your tier plus 6. The temporary Health lasts until your next Long Rest.*). Pure; the door is
 * `effects/consume.mjs`.
 */

export const CONSUME = Object.freeze({ identifier: "consume", spell: "Consume", perHealth: 2, capPerTier: 2, capBase: 6, span: "longRest" });

const whole = n => (Number.isFinite(Number(n)) ? Math.max(0, Math.trunc(Number(n))) : 0);

/** The temporary Health a demon with this much Health left gives a caster of this tier. */
export function consumeGain({ health = 0, tier = 1 } = {}) {
  return Math.min(CONSUME.perHealth * whole(health), CONSUME.capPerTier * Math.max(1, whole(tier)) + CONSUME.capBase);
}

/**
 * Why this cast may not be made, or null. *One demon you command*: one bound to the caster, or one its Enslave
 * Demon holds Charmed.
 *
 * @param {{targets?: number, demon?: boolean, bound?: boolean, enslaved?: boolean, health?: number}} o
 * @returns {"target"|"demon"|"command"|"gone"|null}
 */
export function consumeRefusal({ targets = 0, demon = false, bound = false, enslaved = false, health = 0 } = {}) {
  if (targets !== 1) return "target";
  if (!demon) return "demon";
  if (!bound && !enslaved) return "command";
  if (!(whole(health) > 0)) return "gone";
  return null;
}
