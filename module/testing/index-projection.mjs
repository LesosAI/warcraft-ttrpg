/**
 * What a window's compendium index carries, for a Vitest that would judge the packs as the window sees
 * them: the field lists off the loot generator's own source, and a document cut down to them.
 */

/** Every double-quoted string in a run of source. */
const quoted = run => [...String(run).matchAll(/"([^"]+)"/g)].map(m => m[1]);

/**
 * The field list the window asks each pack's index for, off its own source.
 *
 * READ RATHER THAN RESTATED: a copy here would be a second list to keep in
 * step, and the one that drifted would be this file's — which is the shape
 * `check-tables.ps1`'s forgotten roster already is (CLAUDE.md §20).
 */
export function projections(source) {
  const boss = quoted(/const BOSS_FIELDS = \[([^\]]*)\]/.exec(source)?.[1] ?? "");
  const out = {};
  for (const m of source.matchAll(/index\(PACKS\.(\w+),\s*\[([\s\S]*?)\]\)/g)) {
    const fields = quoted(m[2]);
    if (m[2].includes("...BOSS_FIELDS")) fields.push(...boss);
    out[m[1]] = fields;
  }
  return out;
}

/**
 * A document cut down to the paths an index was asked for, the way core's own
 * server builds a projection: a path names a subtree, so `system.source` brings
 * the whole run and `system.cost` brings the number.
 */
export function project(doc, paths) {
  const out = {};
  for (const p of paths) {
    const parts = p.split(".");
    let src = doc;
    for (const key of parts) {
      if (src === null || src === undefined) break;
      src = src[key];
    }
    if (src === undefined) continue;
    let dst = out;
    for (const key of parts.slice(0, -1)) {
      if (!dst[key] || typeof dst[key] !== "object") dst[key] = {};
      dst = dst[key];
    }
    dst[parts.at(-1)] = src;
  }
  return out;
}
