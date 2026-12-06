/**
 * Migration to 0.18.5.2 - the class adjustment pass on the class items and talents a world already holds
 * (the lead, 2026-12-06; D-2221, D-2224 to D-2229).
 *
 * What the pass changed on a document a world already holds, and what each needs:
 *
 * 1. **THE BENEDICTION TALENT *BLESSING* IS *GREATER BLESSING* IN ITS OWN SLOT** (ruling 11, D-2227): the
 *    pack's `blessing` is gone and `greater-blessing` stands on the same branch, the same tier 2 and the
 *    same two ranks, so a TAKEN rank is CARRIED - nothing is refunded. The item takes the pack copy's
 *    name, identifier, image, words and place. A character who somehow holds BOTH (a GM dropped the new
 *    talent beside the old) keeps the higher rank on Greater Blessing, and the old item is DELETED. The
 *    feature the old talent granted (its Half-Action Boon, keyed by the talent item, D-642) is deleted
 *    with it: no row grants it any more, and the world-load sync would withdraw it anyway, but a token's
 *    own character is never synced at world load.
 * 2. **EVERY OTHER TALENT THE PASS REWORDED TAKES THE PACK COPY'S WORDS** (Judgement, Consecrated Ground,
 *    Chain Lightning, Curse of Agony, Pandemic, Soul Swap and the Ranger's wording pass): words, ranks,
 *    requirement, tier, branch and place where they differ (D-665: against the pack copy, never against
 *    `undefined`). `taken` is kept, never above the new ranks. A talent's mechanics are its row's, read
 *    at the door, so only the words were stale.
 * 3. **THE EIGHT CLASSES THE PASS TOUCHED TAKE THE PACK COPY'S TABLES** (D-2221's level 3 features, D-2222's
 *    demon ladder, D-2224's Curse of the Nether, D-2225's Presence of Mind, Time Warp and Arcane Mastery,
 *    D-2226's totems and Windfury, D-2227's Blessing, D-2228's Roots and Hurricane, D-2229's Quarry). **The
 *    feature sync reads the EMBEDDED class item's `features`** (`rules/class-features.mjs#featuresFor`): the
 *    level a feature arrives at and the name its descriptor is found by are the class item's, and the
 *    Bound Demon menu and the totem auras read its `demons` and `totems` rows. A class item copied before
 *    the pass would keep Second Wind at level 1, never grant Blessing or Presence of Mind, and find no
 *    descriptor for a feature still called *Curse*, so D-621's world-load restamp alone does not reach
 *    them. Each of `description`, `features`, `totems`, `forms` and `demons` that differs from the pack
 *    copy is written whole; a GM's own edit to one of those tables on a held class is overwritten and
 *    LOGGED by name (my reading: the tables are the book's and a held class has no other source).
 * 4. **THE FEATURES FOLLOW AT WORLD LOAD** (D-621): `azeroth.mjs` runs `syncClassFeatures` for every world
 *    character after the chain, which grants the level 3 features to a character at level 3 or higher,
 *    withdraws Second Wind, Ward, Snare and Regrowth from one at level 1 or 2 (the lead's ruling: they
 *    simply lose it until level 3), restamps every held feature off the table, and drops the old
 *    talent's granted feature. A token's own character is never in that loop, so this migration runs the
 *    sync for each token character whose class or talent it wrote.
 *
 * **A PACK BUILT BEFORE THE PASS DEFERS AND STAMPS NOTHING** (0.18.4's answer): the chain runs this as soon
 * as the code is present, and a pass over an old pack would read every held class as current. Where the
 * talents pack holds no `Paladin/greater-blessing` or the classes pack's Paladin no level 3 Blessing, it
 * answers `{deferred: true, reason}` and `runMigrations` leaves the world setting below 0.18.5.2.
 *
 * Idempotent: a second run finds no old Blessing, every listed talent and class equal to its pack copy, and
 * writes nothing. Every document touched is logged.
 */

import { rawSystem, sameStored, walkWorld } from "./walk.mjs";

/** The migration's version, as the chain names it. */
export const VERSION = "0.18.5.2";

/** The packs a talent and a class are read from. */
export const TALENTS_PACK = "azeroth-rpg.talents";
export const CLASSES_PACK = "azeroth-rpg.classes";

/** Renamed in its own slot, `className/old` to the new identifier: the rank taken is carried. */
export const PASS_RENAMES = Object.freeze({ "Paladin/blessing": "greater-blessing" });

/**
 * Every talent whose printed words the pass changed, by class (the renamed one by its new identifier).
 * `0.18.5.2-greater-blessing.test.mjs` holds this list to the talents that differ between release 0.18.4's
 * `packs-src/talents` and the parsed one, both ways.
 */
export const PASS_TALENTS = Object.freeze({
  Paladin: Object.freeze(["consecrated-ground", "greater-blessing", "judgement"]),
  Ranger: Object.freeze(["aimed-volley", "beast-frenzy", "black-arrow", "bonded", "chimaera-shot", "concussive-shot", "deterrence",
    "entrapment", "explosive-trap", "feign-death", "grave-bond", "hunters-mark", "life-drain", "master-of-the-land", "master-of-wilds",
    "rapid-fire", "readiness", "second-beast", "shared-quarry", "snake-trap", "steady-aim", "thrall-of-the-banshee", "trapper"]),
  Shaman: Object.freeze(["chain-lightning"]),
  Warlock: Object.freeze(["curse-of-agony", "pandemic", "soul-swap"])
});

/** The classes the pass rewrote, by identifier (held to the class sources that moved, as above). */
export const PASS_CLASSES = Object.freeze(["druid", "mage", "paladin", "priest", "ranger", "shaman", "warlock", "warrior"]);

/** The class item's tables taken whole from the pack copy where they differ. */
export const CLASS_KEYS = Object.freeze(["description", "features", "totems", "forms", "demons"]);

/** The system keys a talent takes from its pack copy. */
const TALENT_KEYS = Object.freeze(["identifier", "effect", "ranks", "requires", "tier", "branch"]);

const idOf = doc => doc?._id ?? doc?.id ?? null;
const takenOf = system => Math.max(0, Math.trunc(Number(system?.taken)) || 0);

/**
 * The identifier an owned talent should carry: the renamed one, or its own.
 *
 * @param {{className?: string, identifier?: string}} system
 * @returns {string|null}
 */
export function targetIdentifier(system) {
  const className = system?.className ?? "";
  const identifier = system?.identifier ?? "";
  if (!className || !identifier) return null;
  return PASS_RENAMES[`${className}/${identifier}`] ?? identifier;
}

/** Whether an owned talent is one this migration answers for. */
export function talentInScope(system) {
  const id = targetIdentifier(system);
  return Boolean(id) && (PASS_TALENTS[system?.className] ?? []).includes(id);
}

/**
 * **ONE OWNED TALENT AGAINST ITS PACK COPY**: the update that brings it level, or null where it already is.
 * The rank taken is kept, never above the new ranks; `sort` follows the pack where the stored item has one.
 *
 * @param {{_id?: string, name?: string, img?: string, sort?: number, system?: object}} stored
 * @param {{name: string, img?: string, sort?: number, system: object}} pack
 * @param {{taken?: number}} [o]  a rank to carry in place of the stored one (the merge of two copies)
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
    if (!sameStored(s[key], p[key])) update[`system.${key}`] = p[key];
  }
  const ranks = Math.max(1, Math.trunc(Number(p.ranks ?? s.ranks)) || 1);
  const want = Math.min(ranks, taken === null ? takenOf(s) : Math.max(0, Math.trunc(Number(taken)) || 0));
  if (want !== takenOf(s)) update["system.taken"] = want;
  if (!Object.keys(update).length) return null;
  return { _id: idOf(stored), ...update };
}

/**
 * **ONE HELD CLASS AGAINST ITS PACK COPY**: each of `CLASS_KEYS` that differs, written whole, or null. Only
 * a class the pass rewrote is answered for.
 *
 * @param {{_id?: string, system?: object}} stored
 * @param {{system: object}|null} pack
 * @returns {object|null}
 */
export function classRestamp(stored, pack) {
  const s = stored?.system ?? {};
  if (!pack?.system || !PASS_CLASSES.includes(s.identifier)) return null;
  const update = {};
  for (const key of CLASS_KEYS) {
    if (pack.system[key] === undefined) continue;
    if (!sameStored(s[key], pack.system[key])) update[`system.${key}`] = JSON.parse(JSON.stringify(pack.system[key]));
  }
  return Object.keys(update).length ? { _id: idOf(stored), ...update } : null;
}

/**
 * **WHAT ONE ACTOR'S ITEMS TAKE**: the deletions and the updates, sorted by id so a run is deterministic.
 *
 * @param {Iterable<object>} items  the actor's items, as their stored source reads (`flags` included)
 * @param {{talents?: Map<string, object>, classes?: Map<string, object>}} packs  `className/identifier` and
 *   class identifier to the pack copy
 * @param {(line: string) => void} [warn]
 * @returns {{deletes: string[], updates: object[], merged: string[]}}
 */
export function passPlan(items = [], { talents = new Map(), classes = new Map() } = {}, warn = () => {}) {
  const list = [...(items ?? [])].filter(Boolean);
  const deletes = new Set();
  const byId = new Map();
  const merged = [];
  const talentItems = list.filter(i => i.type === "talent");
  // The new talent already held beside an old copy: the merge keeps the higher rank on the new one.
  const newCopies = new Map();
  for (const [from, to] of Object.entries(PASS_RENAMES)) {
    const className = from.split("/")[0];
    const held = talentItems.find(t => t.system?.className === className && t.system?.identifier === to) ?? null;
    if (held) newCopies.set(from, held);
  }
  for (const t of talentItems) {
    const s = t.system ?? {};
    const oldKey = `${s.className}/${s.identifier}`;
    const renamed = PASS_RENAMES[oldKey] ?? null;
    if (!renamed && !talentInScope(s)) continue;
    const key = `${s.className}/${targetIdentifier(s)}`;
    const pack = talents.get(key) ?? null;
    if (!pack) {
      warn(`azeroth-rpg | ${VERSION}: the talents pack holds no ${key}; rebuild the packs (npm run packs:build) and run it again`);
      continue;
    }
    const sibling = renamed ? newCopies.get(oldKey) ?? null : null;
    if (sibling) {
      // Both held: the old item goes, its rank onto the new one where it is the higher.
      deletes.add(idOf(t));
      merged.push(idOf(t));
      const rank = Math.max(takenOf(s), takenOf(sibling.system));
      const update = talentRestamp(sibling, pack, { taken: rank });
      if (update) byId.set(update._id, { ...(byId.get(update._id) ?? {}), ...update });
      continue;
    }
    // A talent already restamped by the merge above is not written twice.
    if (byId.has(idOf(t))) continue;
    const update = talentRestamp(t, pack);
    if (update) byId.set(update._id, update);
  }
  // The feature the old talent granted (keyed by the talent item, D-642): no row grants it now.
  const oldIds = new Set(talentItems.filter(t => PASS_RENAMES[`${t.system?.className}/${t.system?.identifier}`]).map(idOf));
  for (const f of list.filter(i => i.type === "feature")) {
    const talentId = f.flags?.["azeroth-rpg"]?.feature?.talentId ?? null;
    if (talentId && oldIds.has(talentId)) deletes.add(idOf(f));
  }
  for (const c of list.filter(i => i.type === "class")) {
    const update = classRestamp(c, classes.get(c.system?.identifier) ?? null);
    if (update) byId.set(update._id, update);
  }
  for (const id of deletes) byId.delete(id);
  return {
    deletes: [...deletes].sort(),
    updates: [...byId.values()].sort((a, b) => String(a._id).localeCompare(String(b._id))),
    merged: merged.sort()
  };
}

/**
 * Whether the packs carry the pass: the talents pack's Greater Blessing and the classes pack's level 3
 * Blessing on the Paladin. Answers the missing ones in words, empty where both stand.
 *
 * @param {{talents?: Map<string, object>, classes?: Map<string, object>}} packs
 * @returns {string[]}
 */
export function missingFromPacks({ talents = new Map(), classes = new Map() } = {}) {
  const out = [];
  if (!talents.has("Paladin/greater-blessing")) out.push("Paladin/greater-blessing");
  const paladin = classes.get("paladin")?.system?.features ?? [];
  if (!paladin.some(f => f?.name === "Blessing" && Number(f.level) === 3)) out.push("the Paladin's level 3 Blessing");
  return out;
}

/**
 * What a stale pack answers (`index.mjs#migrationOutcome`): deferred, with the reason in words.
 *
 * @param {(key: string) => string} [localize]
 * @returns {{deferred: true, reason: string}}
 */
export function passDeferred(localize = key => game.i18n.localize(key)) {
  return { deferred: true, reason: localize("AZEROTH.Migration.ClassPassPackStale") };
}

/** A pack's documents as `{name, img, sort, system}`, keyed by `key(system)`, in id order. */
async function packTable(packId, key) {
  const pack = globalThis.game?.packs?.get(packId) ?? null;
  const out = new Map();
  if (!pack) return out;
  const docs = await pack.getDocuments();
  for (const d of [...docs].sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
    const system = d.toObject().system ?? {};
    const k = key(system);
    if (k && !out.has(k)) out.set(k, { name: d.name, img: d.img, sort: d.sort, system });
  }
  return out;
}

/** An item's stored source, as the plan reads it. */
function sourceOf(item) {
  return { _id: item.id, type: item.type, name: item.name, img: item.img, sort: item.sort, flags: item._source?.flags ?? item.flags ?? {}, system: rawSystem(item) };
}

export async function migrate(log = console.log) {
  const packs = {
    talents: await packTable(TALENTS_PACK, s => (s.className && s.identifier ? `${s.className}/${s.identifier}` : null)),
    classes: await packTable(CLASSES_PACK, s => s.identifier || null)
  };
  const missing = missingFromPacks(packs);
  if (missing.length) {
    console.warn(`azeroth-rpg | ${VERSION}: the packs predate the class adjustment pass (they lack ${missing.join(", ")}), so no class or talent was changed.`);
    return passDeferred();
  }
  // A token's own character is never synced at world load (`azeroth.mjs`): synced here once its items move.
  const resync = [];
  const touched = await walkWorld({
    // A world item or one in an unlocked world pack: one document at a time. An embedded item is the
    // actor builder's, so a merge of two copies on one actor is judged whole.
    item: doc => {
      if (doc.parent) return null;
      const { updates } = passPlan([sourceOf(doc)], packs, log);
      if (!updates.length) return null;
      const { _id, ...update } = updates[0];
      log(`azeroth-rpg | ${VERSION}: ${doc.name} takes the class adjustment pass's words`);
      return update;
    },
    items: async actor => {
      if (actor.type !== "character") return [];
      const sources = [...(actor.items ?? [])].map(sourceOf);
      const plan = passPlan(sources, packs, log);
      const nameOf = id => sources.find(s => s._id === id)?.name ?? id;
      if (plan.deletes.length) {
        for (const id of plan.deletes) {
          log(plan.merged.includes(id)
            ? `azeroth-rpg | ${VERSION}: ${actor.name} held Blessing beside Greater Blessing; the higher rank stays on Greater Blessing and Blessing is deleted`
            : `azeroth-rpg | ${VERSION}: ${actor.name}'s ${nameOf(id)} is deleted: no talent grants it now`);
        }
        await actor.deleteEmbeddedDocuments("Item", plan.deletes, { render: false, azerothBags: "bypass" });
      }
      for (const u of plan.updates) {
        const was = sources.find(s => s._id === u._id);
        if (was?.type === "class") {
          const keys = CLASS_KEYS.filter(k => Object.hasOwn(u, `system.${k}`));
          log(`azeroth-rpg | ${VERSION}: ${actor.name}'s ${was.name} takes the book's ${keys.join(", ")} (any change of a GM's own to those is replaced)`);
        } else {
          log(`azeroth-rpg | ${VERSION}: ${actor.name}'s ${was?.name ?? u._id} takes the pass's words${u.name && was && u.name !== was.name ? ` as ${u.name}, its rank carried` : ""}`);
        }
      }
      if ((plan.updates.length || plan.deletes.length) && actor.isToken) resync.push(actor);
      return plan.updates;
    }
  }, log);
  for (const actor of resync) {
    try {
      await actor.syncClassFeatures?.();
    } catch (err) {
      console.warn(`azeroth-rpg | ${VERSION}: the feature sync on ${actor.name} failed after the migration; it runs again when the character next changes`, err);
    }
  }
  return touched;
}
