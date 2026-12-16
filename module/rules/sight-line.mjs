/**
 * **WHETHER ONE CREATURE CAN SEE ANOTHER, OR A POINT** (04's *that can see you*, *that could see it*, *that can see the
 * area*, *a 10 ft radius you can see*; agent VC-B2, O-914). The pure verdict over the facts the board reads
 * (`canvas/sight-line.mjs`): a Blinded viewer sees nothing (A1), a wall that blocks sight between the two stands in the
 * way, a token the GM hid is seen by nobody, and a creature that is Hidden or invisible (core's `invisible` status,
 * D-717) is seen only by a viewer whose token sees the invisible out to that distance (04's Eyes in the Walls).
 *
 * Light is not read: a creature standing in the dark is the table's (MY READING, D-2521), since a token's
 * vision range is the GM's dressing of the scene and a creature of the bestiary carries none. No Foundry import.
 */

/** Core's `CONST.EDGE_SENSE_TYPES` and `CONST.EDGE_DIRECTIONS` (14.367 `common/constants.mjs`). */
export const SENSE = Object.freeze({ NONE: 0, LIMITED: 10, NORMAL: 20, PROXIMITY: 30, DISTANCE: 40 });
export const DIRECTION = Object.freeze({ BOTH: 0, LEFT: 1, RIGHT: 2 });

/** Core's `orient2dFast`: positive where `c` lies counter-clockwise of a-to-b. */
const orient = (a, b, c) => ((a.y - c.y) * (b.x - c.x)) - ((a.x - c.x) * (b.y - c.y));

/** Where segment a-b crosses segment c-d, as the fraction along a-b, or null (core's `lineSegmentIntersection`). */
function crossing(a, b, c, d, epsilon = 1e-8) {
  if ((a.x === b.x && a.y === b.y) || (c.x === d.x && c.y === d.y)) return null;
  const dnm = ((d.y - c.y) * (b.x - a.x)) - ((d.x - c.x) * (b.y - a.y));
  if (dnm === 0) return null;
  const t0 = (((d.x - c.x) * (a.y - c.y)) - ((d.y - c.y) * (a.x - c.x))) / dnm;
  if (t0 < -epsilon || t0 > 1 + epsilon) return null;
  const t1 = (((b.x - a.x) * (a.y - c.y)) - ((b.y - a.y) * (a.x - c.x))) / dnm;
  if (t1 < -epsilon || t1 > 1 + epsilon) return null;
  return Math.min(Math.max(t0, 0), 1);
}

/** Distance from a point to a segment. */
function toSegment(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = (dx * dx) + (dy * dy);
  const t = len2 ? Math.min(Math.max((((p.x - a.x) * dx) + ((p.y - a.y) * dy)) / len2, 0), 1) : 0;
  return Math.hypot(p.x - (a.x + (t * dx)), p.y - (a.y + (t * dy)));
}

/**
 * **WHETHER A SIGHT-BLOCKING WALL STANDS BETWEEN TWO POINTS** (agent VC-B2, D-2521): core's own rules for one wall,
 * read off the wall documents of the scene and nothing else. Core's sight backend reads every edge the viewed level
 * indexes - darkness sources and whatever else a module adds - and the live run found it calling a clear line blocked
 * (`azeroth-rpg.voidcaller-talents`' sight case), so the *can see* clauses read the walls alone, as D-2521 says.
 * A wall whose sight is NONE, an open door, a wall the origin lies on the line of, a one-way wall seen from the side it
 * passes, and a threshold wall inside (proximity) or outside (distance) its threshold do not block (14.367
 * `ClockwiseSweepPolygon#_testEdgeInclusion`, `Edge#applyThreshold`); a limited wall blocks only behind another
 * (`_testCollision`'s `mode: "any"`).
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @param {Array<{c: number[], sight?: number, dir?: number, open?: boolean, threshold?: number|null}>} walls
 *   `threshold` in the points' own units (pixels on the board).
 * @returns {boolean}
 */
export function wallsBlockSight(from, to, walls = []) {
  if (!from || !to) return false;
  const a = { x: Math.round(Number(from.x)), y: Math.round(Number(from.y)) };
  const b = { x: Math.round(Number(to.x)), y: Math.round(Number(to.y)) };
  if (![a.x, a.y, b.x, b.y].every(Number.isFinite)) return false;
  let limited = 0;
  for (const w of walls ?? []) {
    const c = w?.c ?? [];
    if (c.length < 4 || !c.slice(0, 4).every(n => Number.isFinite(Number(n)))) continue;
    const sense = Number(w.sight ?? SENSE.NORMAL);
    if (sense === SENSE.NONE || w.open === true) continue;
    const p = { x: Number(c[0]), y: Number(c[1]) };
    const q = { x: Number(c[2]), y: Number(c[3]) };
    const o = orient(p, q, a);
    if (o === 0) continue;
    const dir = Number(w.dir) || DIRECTION.BOTH;
    if (dir !== DIRECTION.BOTH && (o < 0 ? DIRECTION.LEFT : DIRECTION.RIGHT) === dir) continue;
    const d = Number(w.threshold);
    if ((sense === SENSE.PROXIMITY || sense === SENSE.DISTANCE) && d > 0) {
      const away = toSegment(a, p, q);
      if (sense === SENSE.PROXIMITY ? away < d : away > d) continue;
    }
    const t = crossing(a, b, p, q);
    if (t === null || t <= 0) continue;
    if (sense !== SENSE.LIMITED) return true;
    limited += 1;
    if (limited > 1) return true;
  }
  return false;
}

/**
 * @param {{blinded?: boolean, blocked?: boolean, hidden?: boolean, invisible?: boolean,
 *   seesInvisible?: boolean, invisibleRange?: number|null, feet?: number|null}} o
 * @returns {boolean}
 */
export function canSee({ blinded = false, blocked = false, hidden = false, invisible = false, seesInvisible = false, invisibleRange = null, feet = null } = {}) {
  if (blinded === true || blocked === true || hidden === true) return false;
  if (invisible !== true) return true;
  if (seesInvisible !== true) return false;
  // A detection range of 0 or none is no range at all; an unmeasured distance is within any range.
  const range = Number(invisibleRange);
  if (!(range > 0)) return false;
  return feet === null || feet === undefined || !Number.isFinite(Number(feet)) || Number(feet) <= range;
}
