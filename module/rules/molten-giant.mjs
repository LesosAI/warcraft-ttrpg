/** Molten Core giant adaptation. Numeric values are tabletop choices. */
export const MOLTEN_SMASH = Object.freeze({ name: "Smash", action: "action", radius: 15,
  dc: 18, resilience: "reflex", damage: 9, uses: 1, per: "short" });
export const KNOCK_AWAY = Object.freeze({ name: "Knock Away", action: "half", feet: 10,
  dc: 18, resilience: "body", damage: 11, push: 10, uses: 1, per: "short" });
export const SENTINEL_KNOCK_AWAY = Object.freeze({ name: "Sentinel Knock Away", action: "action", feet: 10,
  dc: 20, resilience: "body", damage: 11, push: 10, uses: 0 });

/**
 * **KNOCK AWAY'S DC IS THE ROW'S OWN** (D-2236): the tier 3 Frostmaul and Molten Giants print DC 18
 * and the tier 4 Qiraji Champion DC 20, and the parser stamps each row's DC off its own words
 * (`ability-automation.mjs#PROSE_DC_DOORS`). A row that stores no whole number reads `KNOCK_AWAY.dc`.
 *
 * @param {{automation?: {dc?: *}}|null} row  the creature's Knock Away row
 * @returns {number}
 */
export function knockAwayDC(row) {
  const dc = row?.automation?.dc;
  return Number.isInteger(dc) && dc > 0 ? dc : KNOCK_AWAY.dc;
}
