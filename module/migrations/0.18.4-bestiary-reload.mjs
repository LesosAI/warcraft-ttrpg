/**
 * Migration to 0.18.4 - the bestiary's Reload by weight class, on the creatures a world already holds
 * (O-786; the lead: *"For the rifleman example, it lists reload 2 but doesn't enforce it. Generally
 * higher difficulty NPCs like elites/bosses, etc should have a lower reload number than a lower
 * difficulty NPC."*).
 *
 * 14 now prints `Reload (X)` on every creature attack row that carries Reload: a Chaff, Soldier or
 * Standard row prints 2 (or less, where it printed less before), an Elite or Boss row prints 1
 * (`rules/reload.mjs#RELOAD_BY_WEIGHT`). A bare `Reload` was never tracked, and the Elites and Bosses
 * printed 2. A creature a GM dragged out before the change keeps its old row for good, so every NPC in
 * the world - world actors, the unlinked tokens on every scene and the creatures in unlocked world
 * packs (`walk.mjs`), a bound or raised creature included - is read against its PACK COPY (D-665):
 *
 * 1. **The creature is found** by the bestiary entry it was dragged from (`_stats.compendiumSource`),
 *    else by its name, else by its bond's `entryName` (0.16.2.4's reading).
 * 2. **Only the Reload element of a row's `traits` is written, and only where it is the OLD pack
 *    value** (`OLD_RELOAD`, by creature and row): it takes the pack row's Reload. Every other trait,
 *    the row's order and every other field a GM changed stay as stored (CLAUDE.md §15).
 * 3. **The 08 weapon a row reloads through moves with it** (`npc-armament.mjs`): the embedded weapon
 *    the row is linked to by `flags.azeroth-rpg.npcAttackRows` (the Dark Iron Rifleman's and the Dark
 *    Iron Demolitionist's Rifle) takes the pack row's Reload where it still holds the old one, as the
 *    parser gives the copy the row's printed Reload.
 * 4. **A GM's own Reload is kept and logged**: an element equal to neither the old pack value nor the
 *    new one, or a row with no Reload left on it.
 * 5. **Idempotent**: once written the element equals the pack's and nothing is planned again.
 *
 * **A PACK BUILT BEFORE THIS CHANGE DEFERS AND STAMPS NOTHING** (0.16.2.4's sentinels, 0.18.3's
 * answer): the chain runs this as soon as the code is present, and a pass over an old pack would find
 * every stored Reload equal to the pack's. It answers `{deferred: true, reason}`, writes nothing and
 * raises no error, and `runMigrations` leaves the world setting below 0.18.4 so the step runs again once
 * the pack is rebuilt. Every document touched is logged.
 */

import { bestiaryEntryId } from "./0.16.1.1-bestiary-audit-law.mjs";
import { packSystems, rawSystem, walkWorld } from "./walk.mjs";

/** The migration's version, as the chain names it. */
export const VERSION = "0.18.4";

/** The pack every new Reload is read from. */
export const BESTIARY_PACK = "azeroth-rpg.bestiary";

/**
 * The Reload element each moved row held in the pack BEFORE this change, by creature name and row
 * name (read off `git diff packs-src/bestiary` at the change). The new element is read off the pack
 * row, never typed here.
 */
export const OLD_RELOAD = Object.freeze({
  "Bloodsail Captain": Object.freeze({ "Flintlock pistol": "Reload (2)" }),
  "Bluffwatcher": Object.freeze({ "Rifle": "Reload" }),
  "Cannon Master Willey": Object.freeze({ "Rifle": "Reload (2)" }),
  "Dark Iron Demolitionist": Object.freeze({ "Rifle": "Reload (2)" }),
  "Dark Iron Rifleman": Object.freeze({ "Rifle": "Reload (2)" }),
  "Galgann Firehammer": Object.freeze({ "Galgann's Fireblaster": "Reload (2)" }),
  "Mechanized Sentry": Object.freeze({ "Rivet gun": "Reload" }),
  "Mechano-Tank": Object.freeze({ "Cannon": "Reload" }),
  "Rifleman": Object.freeze({ "Rifle": "Reload" }),
  "Sellsword": Object.freeze({ "Crossbow": "Reload" }),
  "Sicco Thermaplugg": Object.freeze({ "Walker's cannon": "Reload" }),
  "Southsea Captain": Object.freeze({ "Flintlock pistol": "Reload (2)" }),
  "Steamwheedle Trader": Object.freeze({ "Holdout pistol": "Reload" }),
  "Syndicate Highwayman": Object.freeze({ "Crossbow": "Reload" }),
  "Tinker Militia": Object.freeze({ "Repeating pistol": "Reload" }),
  "Tinkerer Gizlock": Object.freeze({ "Boomstick": "Reload (2)" }),
  "Venture Co. Overseer": Object.freeze({ "Flintlock pistol": "Reload (2)" })
});

/** A trait that is the Reload element: `Reload`, or `Reload (X)`. */
const RELOAD_RE = /^Reload(?:\s*\(\d+\))?$/i;

/**
 * The index of a trait list's Reload element, or -1.
 *
 * @param {*} traits
 * @returns {number}
 */
export function reloadIndex(traits) {
  return Array.isArray(traits) ? traits.findIndex(t => typeof t === "string" && RELOAD_RE.test(t.trim())) : -1;
}

/** A trait list's Reload element, trimmed, or null. */
export function reloadOf(traits) {
  const at = reloadIndex(traits);
  return at < 0 ? null : traits[at].trim();
}

/**
 * Two values only a pack compiled after this change holds, on creatures the release before it had.
 */
export const RELOAD_SENTINELS = Object.freeze([
  Object.freeze({ name: "Rifleman", row: "Rifle", reload: "Reload (2)" }),
  Object.freeze({ name: "Dark Iron Rifleman", row: "Rifle", reload: "Reload (1)" })
]);

/**
 * The sentinels a pack fails, by name: empty where the pack carries the change.
 *
 * @param {Map<string, object>|null|undefined} byName  the pack's systems by creature name
 * @returns {string[]}
 */
export function missingSentinels(byName) {
  return RELOAD_SENTINELS
    .filter(s => reloadOf(byName?.get?.(s.name)?.attacks?.find?.(r => r?.name === s.row)?.traits) !== s.reload)
    .map(s => `${s.name} (${s.row}, ${s.reload})`);
}

/**
 * A pack system with this migration's Reload edits undone, for a table that records what moved
 * BEFORE it (0.16.1.1's BEFORE table describes the audit alone, so the two migrations never write one
 * row twice). The system carries no name, so the creature's is handed in; a creature this migration
 * does not name is returned as a copy, unchanged.
 *
 * @param {object} system
 * @param {string} name  the creature's pack name
 * @returns {object}  a copy
 */
export function withoutReload(system, name) {
  const out = JSON.parse(JSON.stringify(system ?? {}));
  const old = OLD_RELOAD[name];
  if (!old || !Array.isArray(out.attacks)) return out;
  for (const row of out.attacks) {
    if (!row || old[row.name] === undefined) continue;
    const at = reloadIndex(row.traits);
    if (at >= 0) row.traits[at] = old[row.name];
  }
  return out;
}

/**
 * One trait list's judgement against its old and new Reload.
 *
 * @returns {{state: "written"|"current"|"kept", traits?: string[], from: string|null}}
 */
function judgeTraits(traits, old, fresh) {
  const at = reloadIndex(traits);
  const from = at < 0 ? null : traits[at].trim();
  if (from === fresh) return { state: "current", from };
  if (from !== old) return { state: "kept", from };
  const next = [...traits];
  next[at] = fresh;
  return { state: "written", traits: next, from };
}

/**
 * One creature's attack rows.
 *
 * @param {object|null} raw   the stored system
 * @param {object|null} pack  the pack copy's system
 * @param {string|null} name  the pack copy's name
 * @returns {{update: object|null, written: object[], kept: object[]}}
 */
export function planReload(raw, pack, name) {
  const none = { update: null, written: [], kept: [] };
  const old = OLD_RELOAD[name];
  if (!old || !Array.isArray(raw?.attacks) || !Array.isArray(pack?.attacks)) return none;
  const written = [], kept = [];
  let changed = false;
  const rows = raw.attacks.map(row => {
    if (!row || old[row.name] === undefined) return row;
    const fresh = reloadOf(pack.attacks.find(r => r?.name === row.name)?.traits);
    if (!fresh) return row;
    const verdict = judgeTraits(row.traits, old[row.name], fresh);
    if (verdict.state === "kept") kept.push({ row: row.name, from: verdict.from, to: fresh });
    if (verdict.state !== "written") return row;
    changed = true;
    written.push({ row: row.name, from: verdict.from, to: fresh });
    // Only the Reload element moves: the row's other fields and traits are the stored ones.
    return { ...row, traits: verdict.traits };
  });
  return changed ? { update: { "system.attacks": rows }, written, kept } : { update: null, written, kept };
}

/**
 * The embedded 08 weapons a creature's moved rows reload through (`rules/npc-armament.mjs`'s link).
 *
 * @param {Array<{id?: string, _id?: string, name?: string, type: string, flags?: object, system?: object}>} items
 *   each with its stored `system` and `flags`
 * @param {object|null} pack  the pack copy's system
 * @param {string|null} name  the pack copy's name
 * @returns {{updates: object[], written: object[], kept: object[]}}
 */
export function planReloadItems(items, pack, name) {
  const out = { updates: [], written: [], kept: [] };
  const old = OLD_RELOAD[name];
  if (!old || !Array.isArray(pack?.attacks)) return out;
  for (const item of items ?? []) {
    if (item?.type !== "weapon") continue;
    const linked = item.flags?.["azeroth-rpg"]?.npcAttackRows;
    if (!Array.isArray(linked)) continue;
    const row = linked.find(r => old[r] !== undefined);
    if (row === undefined) continue;
    const fresh = reloadOf(pack.attacks.find(r => r?.name === row)?.traits);
    if (!fresh) continue;
    const verdict = judgeTraits(item.system?.traits, old[row], fresh);
    const record = { item: item.name, id: item.id ?? item._id, row, from: verdict.from, to: fresh };
    if (verdict.state === "kept") out.kept.push(record);
    if (verdict.state !== "written") continue;
    out.written.push(record);
    out.updates.push({ _id: item.id ?? item._id, "system.traits": verdict.traits });
  }
  return out;
}

/** Where a stored creature says it was dragged from: core's record, or the flag before it. */
function sourceOf(doc) {
  const source = doc?._source ?? {};
  return source._stats?.compendiumSource ?? doc?._stats?.compendiumSource ?? source.flags?.core?.sourceId ?? null;
}

/**
 * The pack name of a stored creature: by the entry it was dragged from, else its name, else its
 * bond's entry name (`0.16.2.4-bestiary-health.mjs#packCopyOf`, answering the name).
 *
 * @param {{name?: string|null, source?: string|null, entryName?: string|null}} creature
 * @param {Map<string, object>} byName       the pack's systems by name
 * @param {(id: string) => string|null} nameOfId  the pack index's name for an entry id
 * @returns {string|null}
 */
export function packNameOf({ name = null, source = null, entryName = null } = {}, byName, nameOfId = () => null) {
  const id = bestiaryEntryId(source);
  if (id) {
    const named = nameOfId(id);
    return named && byName?.has(named) ? named : null;
  }
  for (const candidate of [name, entryName]) if (candidate && byName?.has(candidate)) return candidate;
  return null;
}

/**
 * What a stale bestiary pack answers (`index.mjs#migrationOutcome`): deferred, with the reason in
 * words, so the world setting is not advanced and nothing is written.
 *
 * @param {(key: string) => string} [localize]
 * @returns {{deferred: true, reason: string}}
 */
export function reloadDeferred(localize = key => game.i18n.localize(key)) {
  return { deferred: true, reason: localize("AZEROTH.Migration.BestiaryReloadPackStale") };
}

/** An embedded item as the plan reads it: its stored system and flags. */
function storedItem(item) {
  return {
    id: item.id ?? item._id, name: item.name, type: item.type,
    flags: item._source?.flags ?? item.flags ?? {}, system: rawSystem(item) ?? {}
  };
}

export async function migrate(log = console.log) {
  const bestiary = await packSystems(BESTIARY_PACK);
  const missing = missingSentinels(bestiary.byName);
  if (missing.length) {
    console.warn(bestiary.byName.size
      ? `azeroth-rpg | ${VERSION}: ${BESTIARY_PACK} predates the bestiary's Reload by weight class (it lacks ${missing.join(", ")}), so no creature was changed.`
      : `azeroth-rpg | ${VERSION}: ${BESTIARY_PACK} is not available, so no creature was changed.`);
    return reloadDeferred();
  }
  const index = globalThis.game?.packs?.get?.(BESTIARY_PACK)?.index ?? null;
  const nameOfId = id => index?.get?.(id)?.name ?? null;
  const entryOf = doc => {
    if (doc.type !== "npc") return null;
    const flags = doc?._source?.flags ?? doc?.flags ?? null;
    const name = packNameOf({ name: doc.name, source: sourceOf(doc), entryName: flags?.["azeroth-rpg"]?.bond?.entryName ?? null }, bestiary.byName, nameOfId);
    return name && OLD_RELOAD[name] ? { name, pack: bestiary.byName.get(name) } : null;
  };
  const counts = { written: 0, items: 0, kept: 0 };
  const touched = await walkWorld({
    actor: doc => {
      const entry = entryOf(doc);
      if (!entry) return null;
      const plan = planReload(rawSystem(doc), entry.pack, entry.name);
      const where = `${doc.name} (${doc.uuid ?? doc.id})`;
      for (const w of plan.written) {
        counts.written++;
        log(`azeroth-rpg | ${VERSION}: ${where} ${w.row}: ${w.from} becomes ${w.to}`);
      }
      for (const k of plan.kept) {
        counts.kept++;
        log(`azeroth-rpg | ${VERSION}: ${where} ${k.row} keeps its own ${k.from ?? "no Reload"}: neither the old pack value nor the new ${k.to}`);
      }
      return plan.update;
    },
    items: doc => {
      const entry = entryOf(doc);
      if (!entry) return null;
      const plan = planReloadItems([...(doc.items?.contents ?? doc.items ?? [])].map(storedItem), entry.pack, entry.name);
      const where = `${doc.name} (${doc.uuid ?? doc.id})`;
      for (const w of plan.written) {
        counts.items++;
        log(`azeroth-rpg | ${VERSION}: ${where} weapon ${w.item} (${w.id}) for ${w.row}: ${w.from} becomes ${w.to}`);
      }
      for (const k of plan.kept) {
        counts.kept++;
        log(`azeroth-rpg | ${VERSION}: ${where} weapon ${k.item} (${k.id}) keeps its own ${k.from ?? "no Reload"}: neither the old pack value nor the new ${k.to}`);
      }
      return plan.updates.length ? plan.updates : null;
    }
  }, log);
  log(`azeroth-rpg | ${VERSION}: ${counts.written} attack row(s) and ${counts.items} weapon(s) given the bestiary's Reload, ${counts.kept} kept as a GM's own`);
  if ((counts.written || counts.items || counts.kept) && globalThis.game?.i18n) {
    globalThis.ui?.notifications?.info(game.i18n.format("AZEROTH.Migration.BestiaryReload", { written: counts.written, items: counts.items, kept: counts.kept }), { permanent: true });
  }
  return touched;
}
