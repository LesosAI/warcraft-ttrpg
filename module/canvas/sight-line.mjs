/**
 * **WHETHER A TOKEN CAN SEE ANOTHER TOKEN, OR A POINT, ON THE BOARD** (agent VC-B2, O-914; D-2521). The board's half of
 * `rules/sight-line.mjs#canSee`: a line from the viewer's centre to the point (or to the other token's centre) held
 * against the scene's own wall documents by core's rules for a wall (`rules/sight-line.mjs#wallsBlockSight`), with no
 * vision source, so a creature of the bestiary that has no vision is judged by the walls alone. Core's sight backend
 * (14.367 `source-polygon.mjs#testCollision`) is not asked: it reads every edge the viewed level indexes, and the live
 * run found it calling a clear line blocked. Synchronous and writes nothing.
 *
 * Where the board cannot answer (another scene, a token not drawn, a throw), nothing stands in the way: a sight clause is
 * a narrowing, and an unanswerable one never takes a creature out of a rule the rest of the sentence gives it.
 */

import { canSee, wallsBlockSight } from "../rules/sight-line.mjs";
import { feetApart, feetToPoint } from "./footprints.mjs";

/** The placeable a token or a document names, or null. */
function placeableOf(token) {
  return token?.document ? token : (token?.object ?? null);
}

/** The document a token or a placeable names, or null. */
function docOf(token) {
  return token?.document ?? (token?.documentName === "Token" ? token : null);
}

/**
 * The scene's walls as the pure test reads them: sight, direction, a door's state, and a threshold in pixels (a
 * wall's threshold is stored in the scene's distance units, as core's `Wall#edge` converts it).
 */
function wallsOf(scene) {
  const perUnit = Number(scene?.dimensions?.distancePixels) || ((Number(scene?.grid?.size) || 100) / (Number(scene?.grid?.distance) || 5));
  return [...(scene?.walls ?? [])].map(w => ({
    c: w.c,
    sight: w.sight,
    dir: w.dir,
    open: w.isOpen === true || (Number(w.door) > 0 && Number(w.ds) === 1),
    threshold: Number(w.threshold?.sight) > 0 ? Number(w.threshold.sight) * perUnit : null
  }));
}

/**
 * Whether a wall that blocks sight stands between two points on a scene (the viewed one where none is named). The
 * walls alone are read (`rules/sight-line.mjs#wallsBlockSight`), never core's sight backend, which reads every edge the
 * viewed level indexes and called a clear line blocked in the live run (D-2521).
 */
export function sightBlocked(from, to, scene = globalThis.canvas?.scene ?? null) {
  if (!from || !to || !scene) return false;
  try {
    return wallsBlockSight(from, to, wallsOf(scene));
  } catch {
    return false;
  }
}

/** The centre of a token at its elevation, or null. */
function centreOf(token) {
  const p = placeableOf(token);
  const doc = docOf(token);
  const c = p?.center ?? null;
  if (!c || !Number.isFinite(Number(c.x)) || !Number.isFinite(Number(c.y))) return null;
  return { x: Number(c.x), y: Number(c.y), elevation: Number(doc?.elevation) || 0 };
}

/** What the viewer brings: Blinded, and how far its token sees the invisible. */
function viewerFacts(viewer) {
  const doc = docOf(viewer);
  const actor = doc?.actor ?? null;
  const seeInv = doc?.detectionModes?.seeInvisibility ?? null;
  return {
    blinded: actor?.statuses?.has?.("blinded") === true,
    seesInvisible: seeInv?.enabled === true,
    invisibleRange: Number(seeInv?.range) || 0
  };
}

/** Whether the viewer's token sees a point on its own scene (*a 10 ft radius you can see*). */
export function seesPoint(viewer, point) {
  const doc = docOf(viewer);
  const from = centreOf(viewer);
  if (!doc || !from || !point || doc.parent?.id !== globalThis.canvas?.scene?.id) return true;
  if (point.sceneId && point.sceneId !== doc.parent?.id) return false;
  const to = { x: Number(point.x), y: Number(point.y), elevation: Number(point.elevation ?? from.elevation) || 0 };
  return canSee({ ...viewerFacts(viewer), blocked: sightBlocked(from, to, doc.parent), feet: feetToPoint(doc, to) });
}

/** Whether the viewer's token sees the other token (*that can see you*, *that could see it*). */
export function seesToken(viewer, target) {
  const a = docOf(viewer);
  const b = docOf(target);
  if (!a || !b) return true;
  if (a.id === b.id) return true;
  if (a.parent?.id !== b.parent?.id) return false;
  if (a.parent?.id !== globalThis.canvas?.scene?.id) return true;
  const from = centreOf(viewer);
  const to = centreOf(target);
  if (!from || !to) return true;
  const actor = b.actor ?? null;
  return canSee({
    ...viewerFacts(viewer),
    blocked: sightBlocked(from, to, a.parent),
    hidden: b.hidden === true,
    invisible: (b.hasStatusEffect?.("invisible") ?? actor?.statuses?.has?.("invisible")) === true,
    feet: feetApart(a, b)
  });
}
