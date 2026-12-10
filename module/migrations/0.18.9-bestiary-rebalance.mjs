/**
 * Migration to 0.18.9 - the bestiary rebalance on the creatures a world already holds (D-2235; the lead:
 * *"rebalance the NPCs in the bestiary [...] warrior type's like the Kurzen Jungle Fighter should have more
 * health than the Kurzen Witch Doctor. A caster should have less health but more Power resource"*).
 *
 * The pass moved the SCALARS of 14's blocks by combat role: Health (a Defender up, a caster down, a Boss
 * to the pacing ladder), a caster's Power, and the attribute scores, skill Ranks, Defense, Armor Points,
 * Wards, Initiative and attack Bonus and Damage Rating the role calls for. A creature a GM dragged out
 * before the pass keeps its old numbers for good, so every NPC in the world - world actors, the unlinked
 * tokens on every scene and the creatures in unlocked world packs (`walk.mjs`), a bound or raised
 * creature included - is read against its PACK COPY (D-665), as 0.16.2.4's Health raise and 0.18.4's
 * Reload were:
 *
 * 1. **The creature is found** by the bestiary entry it was dragged from (`_stats.compendiumSource`),
 *    else by its name, else by its bond's `entryName` (0.16.2.4's reading).
 * 2. **A scalar is written only where it is the OLD pack value** (`OLD_REBALANCE`, by creature and path):
 *    it takes the pack copy's new value. Health moves its current value with it, in proportion, rounded
 *    half up (a creature at full Health stays full); a Power pool held full stays full. A swarm's Health
 *    is its members' total (13 section 4) and is judged a member at a time.
 * 3. **A GM's own number is kept and logged**: a stored value equal to neither the old pack value nor the
 *    new one.
 * 3b. **An unlinked token's own current Health and Power move with its creature's** (the lead: *"make sure
 *    existing tokens are migrated to new balanced versions"*). A token with no overrides follows its world
 *    actor and needs nothing, but a token that took damage, spent Power or was healed back to full holds
 *    `system.health.value` and `system.power.value` in its OWN delta, relative to the OLD maximum: left alone
 *    a healed token read 40/53 and a caster's read over its maximum. Once the world actors have moved, each
 *    unlinked token of a creature whose maximum moved has its delta's current value rescaled by the same
 *    rule the actor's was (`planTokenDelta`). A token whose delta holds its own maximum is a GM's and is
 *    left to the rule above. It is judged only for an actor moved IN THIS RUN, so a second run writes nothing.
 * 4. **A Spells run, an ability's sentence and a trait list are not scalars and are not migrated**: a
 *    creature already in the world keeps its own, and a new drag from the pack carries the new ones. The
 *    migration says so in its log and in its notice.
 * 5. **Idempotent**: once written the value equals the pack's and nothing is planned again.
 *
 * **A PACK BUILT BEFORE THE PASS DEFERS AND STAMPS NOTHING** (0.18.4's answer): the chain runs this as soon
 * as the code is present, and a pass over an old pack would find every stored value equal to the pack's. It
 * answers `{deferred: true, reason}`, writes nothing and raises no error, and `runMigrations` leaves the
 * world setting below 0.18.9 so the step runs again once the pack is rebuilt. Every document touched is logged.
 */

import { bestiaryEntryId } from "./0.16.1.1-bestiary-audit-law.mjs";
import { OLD_REBALANCE, REBALANCE_SENTINELS } from "./0.18.9-bestiary-rebalance.data.mjs";
import { packSystems, rawSystem, walkWorld } from "./walk.mjs";

export { OLD_REBALANCE, REBALANCE_SENTINELS };

/** The migration's version, as the chain names it. */
export const VERSION = "0.18.9";

/** The pack every new value is read from. */
export const BESTIARY_PACK = "azeroth-rpg.bestiary";

const ATTACK = /^attacks\|(.+)\|(bonus|damage)$/;

/** A scalar at a recorded path, off a system: an attack path names the row. */
export function readPath(system, path) {
  const attack = ATTACK.exec(path);
  if (attack) {
    const row = Array.isArray(system?.attacks) ? system.attacks.find(r => r?.name === attack[1]) : null;
    return row?.[attack[2]];
  }
  return path.split(".").reduce((node, key) => (node === null || node === undefined ? undefined : node[key]), system);
}

/**
 * A pack system with the pass undone, for a table that records what moved BEFORE it (0.16.2.4's and
 * 0.18.4's frozen tables describe the pack as it was). The system carries no name, so the creature's is
 * handed in; a creature the pass did not move is returned as a copy, unchanged.
 *
 * @param {object} system
 * @param {string} name  the creature's pack name
 * @returns {object}  a copy
 */
export function withoutRebalance(system, name) {
  const out = JSON.parse(JSON.stringify(system ?? {}));
  const old = OLD_REBALANCE[name];
  if (!old) return out;
  for (const [path, value] of Object.entries(old)) {
    if (value === null) continue;
    const attack = ATTACK.exec(path);
    if (attack) {
      const row = Array.isArray(out.attacks) ? out.attacks.find(r => r?.name === attack[1]) : null;
      if (row) row[attack[2]] = value;
      continue;
    }
    const keys = path.split(".");
    let node = out;
    for (const k of keys.slice(0, -1)) { node = node?.[k]; if (!node || typeof node !== "object") break; }
    if (node && typeof node === "object") node[keys.at(-1)] = value;
  }
  // The pool and the Health move their current value with their maximum, as the pack prints them.
  if (out.health && typeof out.health === "object" && old["health.max"] !== undefined && Number.isInteger(out.health.value)) out.health.value = out.health.max;
  if (out.power && typeof out.power === "object" && old["power.max"] !== undefined && Number.isInteger(out.power.value)) out.power.value = out.power.max;
  return out;
}

/**
 * The sentinels a pack fails, by name: empty where the pack carries the pass.
 *
 * @param {Map<string, object>|null|undefined} byName  the pack's systems by creature name
 * @returns {string[]}
 */
export function missingSentinels(byName) {
  return REBALANCE_SENTINELS
    .filter(s => readPath(byName?.get?.(s.name), s.path) !== s.value)
    .map(s => `${s.name} (${s.path} ${s.value})`);
}

const rounded = (value, from, to) => (from > 0 ? Math.min(to, Math.max(0, Math.floor((value * to) / from + 0.5))) : to);

/**
 * One creature's plan.
 *
 * @param {object|null} raw   the stored system
 * @param {object|null} pack  the pack copy's system
 * @param {string} name       the pack copy's name
 * @returns {{update: object|null, written: object[], kept: object[]}}
 */
export function planRebalance(raw, pack, name) {
  const old = OLD_REBALANCE[name];
  const out = { update: null, written: [], kept: [] };
  if (!old || !raw || !pack) return out;
  const update = {};
  const rows = Array.isArray(raw.attacks) ? raw.attacks.map(r => (r && typeof r === "object" ? { ...r } : r)) : null;
  let rowsChanged = false;
  const members = Number.isInteger(raw.swarm?.members) && raw.swarm.members >= 2 ? raw.swarm.members : 1;
  for (const [path, was] of Object.entries(old)) {
    const fresh = readPath(pack, path);
    if (typeof fresh !== "number") continue;
    const health = path === "health.max";
    const stored = readPath(raw, path);
    const want = health ? fresh * members : fresh;
    const had = health && typeof stored === "number" ? stored / members : stored;
    if (stored === want) continue;
    // A value only the new block holds (a skill the pass added) reads as null in the old table.
    const isOld = was === null ? (stored === undefined || stored === null) : had === was;
    if (!isOld) { out.kept.push({ path, from: stored ?? null, to: want }); continue; }
    out.written.push({ path, from: stored ?? null, to: want });
    const attack = ATTACK.exec(path);
    if (attack) {
      const row = rows?.find(r => r?.name === attack[1]);
      if (!row) continue;
      row[attack[2]] = want;
      rowsChanged = true;
      continue;
    }
    update[`system.${path}`] = want;
    if (health && Number.isFinite(raw.health?.value)) {
      const value = raw.health.value;
      update["system.health.value"] = value >= stored ? want : rounded(value, stored, want);
    }
    if (path === "power.max" && Number.isFinite(raw.power?.value)) {
      const value = raw.power.value;
      update["system.power.value"] = value >= stored ? want : Math.min(value, want);
    }
  }
  if (rowsChanged) update["system.attacks"] = rows;
  out.update = Object.keys(update).length ? update : null;
  return out;
}

/**
 * What an unlinked token's OWN delta owes once its creature's maxima have moved. The delta holds a
 * current value only where the token's Health or Power changed, and that value is relative to the maximum
 * the creature had then. The rule is the actor's: a value at or above the old maximum is full at the new
 * one, Health below it keeps its proportion (rounded half up) and Power keeps its amount up to the new
 * maximum. A delta that holds its own maximum is a GM's choice and is not touched.
 *
 * @param {object|null} delta  the token delta's stored system (`token.delta._source.system`)
 * @param {{health: ({from: number, to: number}|null), power: ({from: number, to: number}|null)}|null} moved
 *   the maxima the creature's world actor moved by, in this run
 * @returns {{update: (object|null), written: {path: string, from: number, to: number}[]}}
 */
export function planTokenDelta(delta, moved) {
  const out = { update: null, written: [] };
  if (!delta || !moved) return out;
  const update = {};
  const health = moved.health, dh = delta.health;
  if (health && dh && Number.isFinite(dh.value) && (dh.max === undefined || dh.max === null)) {
    const to = dh.value >= health.from ? health.to : rounded(dh.value, health.from, health.to);
    if (to !== dh.value) { update["system.health.value"] = to; out.written.push({ path: "health.value", from: dh.value, to }); }
  }
  const power = moved.power, dp = delta.power;
  if (power && dp && Number.isFinite(dp.value) && (dp.max === undefined || dp.max === null)) {
    const to = dp.value >= power.from ? power.to : Math.min(dp.value, power.to);
    if (to !== dp.value) { update["system.power.value"] = to; out.written.push({ path: "power.value", from: dp.value, to }); }
  }
  out.update = Object.keys(update).length ? update : null;
  return out;
}

/** Where a stored creature says it was dragged from: core's record, or the flag before it. */
function sourceOf(doc) {
  const source = doc?._source ?? {};
  return source._stats?.compendiumSource ?? doc?._stats?.compendiumSource ?? source.flags?.core?.sourceId ?? null;
}

/**
 * The pack name of a stored creature: by the entry it was dragged from, else its name, else its
 * bond's entry name (0.16.2.4's reading).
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
 * What a stale bestiary pack answers (`index.mjs#migrationOutcome`): deferred, with the reason in words.
 *
 * @param {(key: string) => string} [localize]
 * @returns {{deferred: true, reason: string}}
 */
export function rebalanceDeferred(localize = key => game.i18n.localize(key)) {
  return { deferred: true, reason: localize("AZEROTH.Migration.BestiaryRebalancePackStale") };
}

export async function migrate(log = console.log) {
  const bestiary = await packSystems(BESTIARY_PACK);
  const missing = missingSentinels(bestiary.byName);
  if (missing.length) {
    console.warn(bestiary.byName.size
      ? `azeroth-rpg | ${VERSION}: ${BESTIARY_PACK} predates the bestiary rebalance (it lacks ${missing.join(", ")}), so no creature was changed.`
      : `azeroth-rpg | ${VERSION}: ${BESTIARY_PACK} is not available, so no creature was changed.`);
    return rebalanceDeferred();
  }
  const index = globalThis.game?.packs?.get?.(BESTIARY_PACK)?.index ?? null;
  const nameOfId = id => index?.get?.(id)?.name ?? null;
  const counts = { creatures: 0, values: 0, kept: 0, tokens: 0 };
  // The maxima each WORLD actor moved by in this run, for the unlinked tokens whose own deltas hold a current value.
  const moved = new Map();
  const touchedActors = await walkWorld({
    actor: doc => {
      if (doc.type !== "npc") return null;
      const flags = doc?._source?.flags ?? doc?.flags ?? null;
      const name = packNameOf({ name: doc.name, source: sourceOf(doc), entryName: flags?.["azeroth-rpg"]?.bond?.entryName ?? null }, bestiary.byName, nameOfId);
      if (!name || !OLD_REBALANCE[name]) return null;
      const plan = planRebalance(rawSystem(doc), bestiary.byName.get(name), name);
      if (plan.update && !doc.isToken && !doc.pack && doc.id) {
        const by = path => { const w = plan.written.find(x => x.path === path); return w && Number.isFinite(w.from) && Number.isFinite(w.to) ? { from: w.from, to: w.to } : null; };
        const entry = { health: by("health.max"), power: by("power.max") };
        if (entry.health || entry.power) moved.set(doc.id, entry);
      }
      const where = `${doc.name} (${doc.uuid ?? doc.id})`;
      if (plan.written.length) counts.creatures++;
      for (const w of plan.written) {
        counts.values++;
        log(`azeroth-rpg | ${VERSION}: ${where} ${w.path}: ${w.from} becomes ${w.to}`);
      }
      for (const k of plan.kept) {
        counts.kept++;
        log(`azeroth-rpg | ${VERSION}: ${where} keeps its own ${k.path} ${k.from}: neither the old pack value nor the new ${k.to}`);
      }
      return plan.update;
    }
  }, log);
  // An unlinked token follows its world actor's maxima, but its own current Health and Power sit in its delta.
  let touched = touchedActors;
  if (moved.size) {
    for (const scene of globalThis.game?.scenes ?? []) {
      for (const token of scene.tokens ?? []) {
        if (token.actorLink || !token.actor) continue;
        const owed = moved.get(token.actorId);
        if (!owed) continue;
        const plan = planTokenDelta(token.delta?._source?.system ?? null, owed);
        if (!plan.update) continue;
        await token.actor.update(plan.update, { render: false, diff: false });
        counts.tokens++;
        touched++;
        for (const w of plan.written) log(`azeroth-rpg | ${VERSION}: token ${token.name} on ${scene.name} (${token.uuid ?? token.id}) ${w.path}: ${w.from} becomes ${w.to}`);
      }
    }
  }
  log(`azeroth-rpg | ${VERSION}: ${counts.creatures} creature(s) rebalanced (${counts.values} value(s)), ${counts.kept} value(s) kept as a GM's own, ${counts.tokens} unlinked token(s) with their own current Health or Power rescaled`);
  if ((counts.creatures || counts.kept) && globalThis.game?.i18n) {
    globalThis.ui?.notifications?.info(game.i18n.format("AZEROTH.Migration.BestiaryRebalance", { creatures: counts.creatures, values: counts.values, kept: counts.kept }), { permanent: true });
  }
  return touched;
}
