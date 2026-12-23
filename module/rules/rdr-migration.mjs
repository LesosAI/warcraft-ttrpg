/**
 * **WHAT MIGRATION 0.20.0 DECIDES** (the Rogue / Druid / Ranger rework): pure, with no Foundry import, so
 * `rdr-migration.test.mjs` can drive every decision. `migrations/0.20.0-rogue-druid-ranger.mjs` reads the
 * packs and the world and writes what this answers.
 *
 * 1. **Two Rogue talents are renamed in their own slot** (D-2579): Deft Hands is Master Poisoner and Perfect
 *    Timing is Ambidexterity. A held copy takes the pack copy's name, identifier, image and words, and keeps
 *    its taken rank (`RDR_RENAMES`). Where a character already holds the new talent too, the old copy goes and
 *    the higher rank stays on the new one.
 * 2. **Every talent whose words the rework changed takes the pack copy's words** (`RDR_TALENTS`; D-665:
 *    compared against the pack copy, never against `undefined`). `taken` is kept, never above the new ranks.
 * 3. **Shadow Dance and Preparation change tier** (Shadow Dance to tier 2 behind Waylay, Preparation to tier 3
 *    behind Cloak of Shadows). **Nothing is refunded** (the architect's review of the groundwork): a talent that
 *    was legal before the tier swap is KEPT with its points, as the tree already keeps a talent a GM granted
 *    below its gate, and the migration logs one line per character naming each talent whose branch-tier gate or
 *    new Requires no longer holds (`branchStranded`). `rules/talents.mjs#canUntake` records why the live tree
 *    refuses a cascade: a refund withdraws what the talent granted, and which points come back is the table's.
 * 4. **A held Rogue, Druid or Ranger class takes its pack copy's tables** (`RDR_CLASSES`, `CLASS_KEYS`): the
 *    features by level (Rogue, Druid and Ranger at [3, 7]), the Druid's Forms table (2 / 3 / 4 / 5 / 6 known)
 *    and the description. The feature items follow at world load (D-621's sync). A Druid's `known` forms on
 *    the Shapeshift feature are never written: the number known only rose.
 * 5. **A held poison takes its pack copy's DC, and Blade venom its Rating and price** (D-2573), each only where
 *    the held copy still stores the OLD pack value (`poisonRestamp`, handed the frozen old values). The words
 *    are taken where the held words are still the old pack's. A GM's own value is kept.
 * 6. **A talent's or a class's keys are overwritten whole where they differ from the pack** (the rework needs
 *    the new words), and each document whose held value was NOT release 0.19.6's pack value is named in the log
 *    as *differed from the old pack copy; overwritten* (`overwrittenKeys`, over the frozen hashes in
 *    `0.20.0-rogue-druid-ranger.data.mjs`).
 * 7. **Poisons stack two to a slot** (D-2572), so a character holding ten Blade venom goes from 1 slot to 5. The
 *    migration rebalances nothing (D-742) and logs each character whose panel now overflows while it holds a
 *    poison (`poisonPanelsOver`).
 */

import { BRANCH_GATES } from "./talents.mjs";
import { isPoison, ledger } from "./slots.mjs";

/** The migration's version, as the chain names it. */
export const RDR_VERSION = "0.20.0";

/** Renamed in their own slot, `className/old` to the new identifier: the rank taken is carried. */
export const RDR_RENAMES = Object.freeze({
  "Rogue/deft-hands": "master-poisoner",
  "Rogue/perfect-timing": "ambidexterity"
});

/**
 * Every talent whose printed words, tier or Requires the rework changed, by class (a renamed one by its new
 * identifier). `rdr-migration.test.mjs` holds this list to the talents that differ between release 0.19.6's
 * `packs-src/talents` and the parsed one, both ways.
 */
export const RDR_TALENTS = Object.freeze({
  Druid: Object.freeze(["savage-shift", "tranquillity", "typhoon"]),
  Ranger: Object.freeze(["deadeye", "deterrence", "longshot", "master-of-the-land", "master-of-wilds", "pack-tactics", "sic-em",
    "snake-trap", "steady-aim", "trapper", "wing-clip"]),
  Rogue: Object.freeze(["ambidexterity", "death-mark", "ghostly-strike", "master-poisoner", "preparation", "rupture", "shackle",
    "shadow-dance", "supercharge"])
});

/** The talents that moved tier: a branch that holds one is judged for refunds. */
export const RDR_RETIERED = Object.freeze({ Rogue: Object.freeze(["shadow-dance", "preparation"]) });

/** The classes the rework rewrote, by identifier. */
export const RDR_CLASSES = Object.freeze(["druid", "ranger", "rogue"]);

/** The class item's tables taken whole from the pack copy where they differ. */
export const CLASS_KEYS = Object.freeze(["description", "features", "forms"]);

/** The system keys a talent takes from its pack copy. */
export const TALENT_KEYS = Object.freeze(["identifier", "effect", "ranks", "requires", "tier", "branch"]);

/** The gear keys a poison is restamped on, each only where the held copy holds the old pack value. */
export const POISON_KEYS = Object.freeze(["use.resist.dc", "use.rating", "cost", "description"]);

const idOf = doc => doc?._id ?? doc?.id ?? null;
const takenOf = system => Math.max(0, Math.trunc(Number(system?.taken)) || 0);

/**
 * A deep comparison with key order ignored and a null or undefined property counted as absent
 * (`walk.mjs#sameStored`'s rule, repeated here so the module stays free of the migration walk).
 */
export function sameValue(a, b) {
  const norm = v => (Array.isArray(v) ? v.map(norm)
    : v && typeof v === "object"
      ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== null && v[k] !== undefined).map(k => [k, norm(v[k])]))
      : v);
  return JSON.stringify(norm(a ?? null)) === JSON.stringify(norm(b ?? null));
}

/** The identifier an owned talent should carry: the renamed one, or its own. */
export function targetIdentifier(system) {
  const className = system?.className ?? "";
  const identifier = system?.identifier ?? "";
  if (!className || !identifier) return null;
  return RDR_RENAMES[`${className}/${identifier}`] ?? identifier;
}

/** Whether an owned talent is one this migration answers for. */
export function talentInScope(system) {
  const id = targetIdentifier(system);
  return Boolean(id) && (RDR_TALENTS[system?.className] ?? []).includes(id);
}

/**
 * **ONE OWNED TALENT AGAINST ITS PACK COPY**: the update that brings it level, or null. The rank taken is kept,
 * never above the new ranks; `sort` follows the pack where the stored item has one.
 *
 * @param {{_id?: string, name?: string, img?: string, sort?: number, system?: object}} stored
 * @param {{name: string, img?: string, sort?: number, system: object}} pack
 * @param {{taken?: number|null}} [o]  a rank to carry in place of the stored one (the merge of two copies)
 * @returns {object|null}
 */
export function talentRestamp(stored, pack, { taken = null } = {}) {
  if (!stored || !pack?.system) return null;
  const s = stored.system ?? {};
  const p = pack.system;
  const update = {};
  if (stored.name !== pack.name) update.name = pack.name;
  if (pack.img && stored.img !== pack.img) update.img = pack.img;
  if (Number.isFinite(Number(pack.sort)) && stored.sort !== undefined && Number(stored.sort) !== Number(pack.sort)) update.sort = Number(pack.sort);
  for (const key of TALENT_KEYS) {
    if (p[key] === undefined) continue;
    if (!sameValue(s[key], p[key])) update[`system.${key}`] = p[key];
  }
  const ranks = Math.max(1, Math.trunc(Number(p.ranks ?? s.ranks)) || 1);
  const want = Math.min(ranks, taken === null ? takenOf(s) : Math.max(0, Math.trunc(Number(taken)) || 0));
  if (want !== takenOf(s)) update["system.taken"] = want;
  if (!Object.keys(update).length) return null;
  return { _id: idOf(stored), ...update };
}

/** **ONE HELD CLASS AGAINST ITS PACK COPY**: each of `CLASS_KEYS` that differs, written whole, or null. */
export function classRestamp(stored, pack) {
  const s = stored?.system ?? {};
  if (!pack?.system || !RDR_CLASSES.includes(s.identifier)) return null;
  const update = {};
  for (const key of CLASS_KEYS) {
    if (pack.system[key] === undefined) continue;
    if (!sameValue(s[key], pack.system[key])) update[`system.${key}`] = JSON.parse(JSON.stringify(pack.system[key]));
  }
  return Object.keys(update).length ? { _id: idOf(stored), ...update } : null;
}

const flat = value => String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const gateOf = tier => BRANCH_GATES[(Math.trunc(Number(tier)) || 1) - 1] ?? Infinity;

/**
 * **WHAT A BRANCH NO LONGER HOLDS OPEN AFTER A TALENT MOVED TIER** (04 §1: a tier opens on the points spent in its
 * own branch, none / 4 / 8 / 12 / 16, the talent's own ranks never counting toward its own gate; one rank of a
 * talent's Requires is enough). Judged ONCE on the branch as it stands after the restamp, with every point kept:
 * nothing is refunded and nothing cascades. A talent that already failed its gate or its Requires on the branch as
 * it stood BEFORE (`before`, a GM's own grant) is not named.
 *
 * @param {Array<{_id: string, name?: string, identifier?: string, tier: number, requires?: string|null, taken: number}>} branch
 * @param {{before?: Array<object>|null}} [o]  the same branch with its old tiers and Requires
 * @returns {Array<{_id: string, name: string|null, taken: number, reason: "gate"|"requires"}>}
 */
export function branchStranded(branch = [], { before = null } = {}) {
  const kept = new Set(before ? failingNow(before).map(t => t._id) : []);
  return failingNow(branch, { reasons: true })
    .filter(t => !kept.has(t._id))
    .map(t => ({ _id: t._id, name: t.name ?? null, taken: t.taken, reason: t.reason }))
    .sort((a, b) => String(a._id).localeCompare(String(b._id)));
}

/** The taken talents of a branch that fail their gate or their Requires as it stands, with no refund. */
function failingNow(branch = [], { reasons = false } = {}) {
  const rows = [...(branch ?? [])].map(t => ({ ...t, taken: takenOf(t) }));
  const spent = rows.reduce((n, t) => n + t.taken, 0);
  const why = t => {
    if (t.taken < 1) return null;
    if (spent - t.taken < gateOf(t.tier)) return "gate";
    if (!t.requires) return null;
    const pre = rows.find(o => o !== t && (flat(o.name) === flat(t.requires) || flat(o.identifier) === flat(t.requires)));
    return !pre || pre.taken < 1 ? "requires" : null;
  };
  const out = rows.map(t => ({ ...t, reason: why(t) })).filter(t => t.reason);
  return reasons ? out : out.map(({ reason, ...t }) => t);
}

/**
 * **A SHORT, STABLE HASH OF A STORED VALUE** (cyrb53 over `sameValue`'s normal form: key order ignored, a null or
 * undefined property absent), so release 0.19.6's talent and class values can be frozen in a few bytes and held to
 * git by `rdr-migration.test.mjs`. Never a security hash: it tells a GM's edit from the old pack copy.
 */
export function valueHash(value) {
  const norm = v => (Array.isArray(v) ? v.map(norm)
    : v && typeof v === "object"
      ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== null && v[k] !== undefined).map(k => [k, norm(v[k])]))
      : v);
  const str = JSON.stringify(norm(value ?? null)) ?? "null";
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * **WHICH KEYS AN UPDATE OVERWRITES THAT WERE NOT THE OLD PACK'S**: the `system.<key>` paths the update writes
 * whose held value's hash differs from release 0.19.6's (`old`, `{key: hash}`). Empty where every overwritten
 * key still held the old pack value, or where no old copy is frozen (a talent new in the rework).
 *
 * @param {object} stored  the held document's stored source
 * @param {object|null} update  `talentRestamp`'s or `classRestamp`'s answer
 * @param {Record<string, string>|null} old
 * @returns {string[]}
 */
export function overwrittenKeys(stored, update, old) {
  if (!update || !old) return [];
  const s = stored?.system ?? {};
  return Object.keys(update).filter(k => k.startsWith("system.")).map(k => k.slice(7))
    .filter(k => Object.hasOwn(old, k) && valueHash(s[k]) !== old[k]).sort();
}

/**
 * **THE PANELS THAT OVERFLOW WHILE THEY HOLD A POISON** (08 §11: *A poison stacks two to a slot*, D-2572): what
 * the migration logs and never rebalances (D-742). Read off the bags' own law over the actor's items.
 *
 * @param {Iterable<object>} items  the character's items, as plain objects
 * @param {number} base             the base pack's wells (`system.bagSlots.base`)
 * @returns {Array<{key: string, over: number, poisons: number}>}
 */
export function poisonPanelsOver(items = [], base) {
  const list = [...(items ?? [])].filter(Boolean);
  if (!list.some(i => isPoison(i))) return [];
  const bags = ledger(list, base);
  const byId = new Map(list.map(i => [i._id ?? i.id, i]));
  return (bags.panels ?? []).filter(p => p.over > 0)
    .map(p => ({ key: p.key, over: p.over, poisons: (p.itemIds ?? []).filter(id => isPoison(byId.get(id))).length }))
    .filter(p => p.poisons > 0);
}

/**
 * **ONE HELD POISON AGAINST ITS PACK COPY**: each of `POISON_KEYS` where the pack copy moved and the held copy
 * still stores the OLD pack value, or null. A value a GM set by hand never equals the old one and is kept.
 *
 * @param {object|null} raw   the held item's stored `system`
 * @param {object|null} pack  its pack copy's `system`
 * @param {object|null} old   the frozen old pack values (`{dc?, rating?, cost?, description?}`)
 * @returns {object|null}  `{"system.<key>": value}`
 */
export function poisonRestamp(raw, pack, old) {
  if (!raw?.identifier || !pack || !old || pack.identifier !== raw.identifier) return null;
  if (String(raw?.source?.section ?? "") !== String(pack?.source?.section ?? "")) return null;
  const read = (obj, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
  const OLD = { "use.resist.dc": old.dc, "use.rating": old.rating, cost: old.cost, description: old.description };
  const update = {};
  for (const key of POISON_KEYS) {
    const was = OLD[key];
    if (was === undefined) continue;
    const now = read(pack, key);
    if (now === undefined || sameValue(now, was)) continue;
    if (sameValue(read(raw, key), was)) update[`system.${key}`] = now;
  }
  return Object.keys(update).length ? update : null;
}

/**
 * **WHAT ONE ACTOR'S ITEMS TAKE**: the deletions and the updates, sorted by id so a run is deterministic, with
 * the talents a retiered branch no longer holds open (`stranded`, kept and logged, never refunded) and the
 * documents whose overwritten keys were not the old pack's (`overwritten`). Poisons are not here; they are one
 * document at a time (`poisonRestamp`).
 *
 * @param {Iterable<object>} items  the actor's items, as their stored source reads (`flags` included)
 * @param {{talents?: Map<string, object>, classes?: Map<string, object>}} packs
 * @param {(line: string) => void} [warn]
 * @param {{talents?: Record<string, object>, classes?: Record<string, object>}} [old]  release 0.19.6's hashes
 * @returns {{deletes: string[], updates: object[], merged: string[], stranded: object[], overwritten: object[]}}
 */
export function rdrPlan(items = [], { talents = new Map(), classes = new Map() } = {}, warn = () => {}, old = {}) {
  const overwritten = new Map();
  const judge = (doc, update, oldRow) => {
    const keys = overwrittenKeys(doc, update, oldRow ?? null);
    if (keys.length) overwritten.set(update._id, { _id: update._id, name: doc.name ?? null, keys });
  };
  const oldTalent = s => old?.talents?.[`${s?.className}/${s?.identifier}`] ?? null;
  const list = [...(items ?? [])].filter(Boolean);
  const deletes = new Set();
  const byId = new Map();
  const merged = [];
  const talentItems = list.filter(i => i.type === "talent");
  const newCopies = new Map();
  for (const [from, to] of Object.entries(RDR_RENAMES)) {
    const className = from.split("/")[0];
    const held = talentItems.find(t => t.system?.className === className && t.system?.identifier === to) ?? null;
    if (held) newCopies.set(from, held);
  }
  for (const t of talentItems) {
    const s = t.system ?? {};
    const oldKey = `${s.className}/${s.identifier}`;
    const renamed = RDR_RENAMES[oldKey] ?? null;
    if (!renamed && !talentInScope(s)) continue;
    const key = `${s.className}/${targetIdentifier(s)}`;
    const pack = talents.get(key) ?? null;
    if (!pack) {
      warn(`azeroth-rpg | ${RDR_VERSION}: the talents pack holds no ${key}; rebuild the packs (npm run packs:build) and run it again`);
      continue;
    }
    const sibling = renamed ? newCopies.get(oldKey) ?? null : null;
    if (sibling) {
      deletes.add(idOf(t));
      merged.push(idOf(t));
      const rank = Math.max(takenOf(s), takenOf(sibling.system));
      const update = talentRestamp(sibling, pack, { taken: rank });
      if (update) {
        byId.set(update._id, { ...(byId.get(update._id) ?? {}), ...update });
        judge(sibling, update, oldTalent(sibling.system));
      }
      continue;
    }
    if (byId.has(idOf(t))) continue;
    const update = talentRestamp(t, pack);
    if (update) {
      byId.set(update._id, update);
      judge(t, update, oldTalent(s));
    }
  }
  // The stranded: every branch that holds a retiered talent, judged as it stands after the restamp. Kept.
  const after = t => {
    const u = byId.get(idOf(t)) ?? {};
    const s = t.system ?? {};
    const pick = key => (Object.hasOwn(u, `system.${key}`) ? u[`system.${key}`] : s[key]);
    return { _id: idOf(t), name: u.name ?? t.name ?? null, identifier: pick("identifier"), tier: pick("tier"), requires: pick("requires") ?? null,
      taken: Object.hasOwn(u, "system.taken") ? u["system.taken"] : takenOf(s), className: s.className, branch: pick("branch") };
  };
  const live = talentItems.filter(t => !deletes.has(idOf(t))).map(after);
  const was = talentItems.filter(t => !deletes.has(idOf(t))).map(t => {
    const s = t.system ?? {};
    return { _id: idOf(t), name: t.name ?? null, identifier: s.identifier, tier: s.tier, requires: s.requires ?? null, taken: takenOf(s),
      className: s.className, branch: s.branch };
  });
  const branches = new Set(live.filter(t => (RDR_RETIERED[t.className] ?? []).includes(t.identifier)).map(t => `${t.className}/${t.branch}`));
  const stranded = [];
  for (const b of [...branches].sort()) {
    const inB = t => `${t.className}/${t.branch}` === b;
    stranded.push(...branchStranded(live.filter(inB), { before: was.filter(inB) }));
  }
  for (const c of list.filter(i => i.type === "class")) {
    const update = classRestamp(c, classes.get(c.system?.identifier) ?? null);
    if (update) {
      byId.set(update._id, update);
      judge(c, update, old?.classes?.[c.system?.identifier] ?? null);
    }
  }
  for (const id of deletes) {
    byId.delete(id);
    overwritten.delete(id);
  }
  const byIdOrder = (a, b) => String(a._id).localeCompare(String(b._id));
  return {
    deletes: [...deletes].sort(),
    updates: [...byId.values()].sort(byIdOrder),
    merged: merged.sort(),
    stranded: stranded.sort(byIdOrder),
    overwritten: [...overwritten.values()].sort(byIdOrder)
  };
}

/**
 * Whether the packs carry the rework: the talents pack's Master Poisoner, the classes pack's level 5 Slice and
 * Dice on the Rogue, and the gear pack's Blade venom at Rating 1. Answers the missing ones in words.
 *
 * @param {{talents?: Map<string, object>, classes?: Map<string, object>, gear?: Map<string, object>}} packs
 * @returns {string[]}
 */
export function rdrMissingFromPacks({ talents = new Map(), classes = new Map(), gear = new Map() } = {}) {
  const out = [];
  if (!talents.has("Rogue/master-poisoner")) out.push("Rogue/master-poisoner");
  const rogue = classes.get("rogue")?.system?.features ?? [];
  if (!rogue.some(f => f?.name === "Slice and Dice" && Number(f.level) === 5)) out.push("the Rogue's level 5 Slice and Dice");
  if (Number(gear.get("blade-venom")?.use?.rating) !== 1) out.push("Blade venom at Rating 1");
  return out;
}
