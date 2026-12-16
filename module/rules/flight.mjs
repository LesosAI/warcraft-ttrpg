/**
 * **FLIGHT, AS LAW** (02 §7, the Soulwarden's rule box *Flight*; **09-EXPLORATION-AND-HAZARDS**, *Flying creatures*;
 * the three-classes plan, agent SW-A). Pure: no Foundry imports (CLAUDE.md §3).
 *
 * - *Eyir's Wings carries you up to 60 feet through the air, and you land at the end of the Move. Height you climb
 *   counts against the distance.* `flightFeet` is the ground distance plus every foot climbed from where the flier
 *   stands to where it ends (`landingElevation`; `hangHeight` is a talent's seam: Hang on the Wind ends the Move
 *   aloft), never the feet it comes down (MY READING: *height you climb*, never height you descend). The arc it
 *   flies through to clear the ground (`flightPeak`) is the picture's, not climbed height.
 * - *over gaps, Difficult ground and other creatures ... The Move provokes no Opportunity Attacks.* The flight is a
 *   displacement (14.367 `TokenDocument#move` with `action: "displace"`), which core meters at nothing, D-757's
 *   ground never charges and D-1412's move-through never judges; the Half-Action the Use pays IS the Move, so the
 *   turn is charged once (D-761).
 * - *While you are in the air, a melee attack from the ground reaches you only within 10 feet*: already the board's
 *   rule. The attack door measures footprint to footprint at each token's own elevation (D-669, D-732), and no melee
 *   reach is longer than `distance.mjs#REACH_WEAPON`'s 10 feet, so a blow from the ground at a flier higher than 10
 *   feet is out of every reach and warns (D-716). `FLIER_MELEE_FEET` is held equal to that reach by `flight.test.mjs`,
 *   so a longer reach fails there rather than reaching a flier in silence. No second reader is written.
 * - *You carry what you wear and hold. With **Bear Aloft** you carry an ally as well*: `carried` is the talents
 *   slice's seam, how many allies ride along. It has no caller in this slice: Bear Aloft is SW-B's.
 */

const num = v => Number(v) || 0;
const int = v => Math.trunc(Number(v)) || 0;

/** *a melee attack from the ground reaches you only within 10 feet*. */
export const FLIER_MELEE_FEET = 10;

/** The ground beneath a creature, as the board knows it: elevation 0 (MY READING; a GM's raised floor is the table's). */
export const GROUND_ELEVATION = 0;

/**
 * **WHAT A FLIGHT SPENDS OF ITS REACH**: the ground covered plus the height climbed.
 *
 * @param {{ground?: number, startElevation?: number, endElevation?: number, hangHeight?: number}} o
 * @returns {number}
 */
export function flightFeet({ ground = 0, startElevation = 0, endElevation = GROUND_ELEVATION } = {}) {
  const climb = Math.max(0, num(endElevation) - num(startElevation));
  return Math.max(0, num(ground)) + climb;
}

/**
 * **HOW FAR THE WINGS CARRY** (*up to 60 feet*): the base, a talent's further feet (`more`) and its doubling
 * (`doubled`), halved while Slowed unless a talent keeps the full distance (`slowedFull`). MY READING: 05's Slowed
 * halves a Speed, so it halves the flight.
 *
 * @param {{base?: number, more?: number, doubled?: boolean, slowed?: boolean, slowedFull?: boolean}} o
 */
export function flightReach({ base = 60, more = 0, doubled = false, slowed = false, slowedFull = false } = {}) {
  let feet = Math.max(0, int(base) + int(more));
  if (doubled) feet *= 2;
  if (slowed && !slowedFull) feet = Math.floor(feet / 2);
  return feet;
}

/**
 * **THE HEIGHT A FLIGHT TAKES OFF TO**: the flier climbs to clear what lies under the line and lands at the end.
 * The board does not know what lies under it, so the flight rises to the higher of its two ends plus the height it
 * ends aloft at (`hangHeight`), at least 5 feet so the picture leaves the ground (MY READING).
 */
export function flightPeak({ startElevation = 0, endElevation = GROUND_ELEVATION, hangHeight = 0 } = {}) {
  return Math.max(num(startElevation), num(endElevation) + Math.max(0, num(hangHeight)), num(endElevation) + 5, num(startElevation) + 5);
}

/**
 * **WHERE A FLIGHT ENDS**: on the ground (*land at the end of the Move*) unless a talent lets the Move end aloft
 * (`hangHeight`, never above `hangCap`).
 */
export function landingElevation({ ground = GROUND_ELEVATION, hangHeight = 0, hangCap = 0 } = {}) {
  const up = Math.max(0, Math.min(num(hangHeight), num(hangCap)));
  return num(ground) + up;
}

/**
 * **WHO RIDES ALONG** (slice B's Bear Aloft seam: *carry one ally within 5 feet ... At rank 2 you may carry two*):
 * the first `carry` of the willing creatures offered, by name, never the flier.
 *
 * @param {{carry?: number, offered?: Array<{uuid: string, name?: string}>, self?: string|null}} o
 */
export function carried({ carry = 0, offered = [], self = null } = {}) {
  const n = Math.max(0, int(carry));
  if (!n) return [];
  return [...(offered ?? [])].filter(o => o?.uuid && o.uuid !== self)
    .sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? "")) || a.uuid.localeCompare(b.uuid))
    .slice(0, n);
}

/**
 * **THE TOP-LEFT A TOKEN IS PLACED AT** to centre it on a picked point, snapped to the grid's squares where there is a
 * grid (`size` 0 is gridless and is not snapped).
 *
 * @param {{point: {x: number, y: number}, width?: number, height?: number, size?: number}} o
 * @returns {{x: number, y: number}}
 */
export function topLeftFor({ point, width = 1, height = 1, size = 100 } = {}) {
  const s = num(size);
  const w = Math.max(0.5, num(width) || 1) * (s || 100);
  const h = Math.max(0.5, num(height) || 1) * (s || 100);
  const x = num(point?.x) - w / 2;
  const y = num(point?.y) - h / 2;
  if (!(s > 0)) return { x: Math.round(x), y: Math.round(y) };
  return { x: Math.round(x / s) * s, y: Math.round(y / s) * s };
}
