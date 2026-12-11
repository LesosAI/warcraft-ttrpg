/**
 * Migration to 0.18.10 - the bestiary rebalance's gaps, settled (D-2236; the lead: *"Settle them from lore
 * and build the groups you recommend"*; O-802 closed).
 *
 * Two of the 48 gaps the rebalance wrote down (D-2235) were built into 14, and a creature a GM dragged out
 * before them keeps its old block for good, so every NPC in the world - world actors, the unlinked tokens
 * on every scene and the creatures in unlocked world packs (`walk.mjs`), a bound one included - is read
 * against its PACK COPY (D-665), as 0.18.9 was:
 *
 * 1. **The creature is found** by the bestiary entry it was dragged from (`_stats.compendiumSource`), else by
 *    its name, else by its bond's `entryName` (`0.18.9-bestiary-rebalance.mjs#packNameOf`).
 * 2. **Stand Between is appended** to the nine Defenders (`GAP_ABILITIES`) where the stored creature holds
 *    no ability of that label: the pack copy's row, whole, at the end of its abilities. Nothing the creature
 *    already holds is touched, so a GM's own abilities stay as they are.
 * 3. **The Qiraji Champion's Knock Away takes DC 20** where the stored row is still the OLD pack row
 *    (`OLD_KNOCK_AWAY`: its sentence at DC 18 and its descriptor at DC 18, the use it has left aside). The
 *    sentence and the DC are written; the use left is kept. Any other Knock Away is a GM's and is logged.
 * 4. **An unlinked token** reads its world actor's abilities unless its own delta holds the list (a token
 *    that spent a use writes the whole list there). `walkWorld` visits each unlinked token after the world
 *    actors, so a token that follows its actor already holds the new row and is planned nothing, and one
 *    whose delta holds the list is planned the same append, written into its delta and logged. A prototype
 *    token carries no abilities and needs nothing.
 * 5. **Idempotent**: once appended the label is held, and once written the row is the pack's.
 *
 * **A PACK BUILT BEFORE THE CHANGE DEFERS AND STAMPS NOTHING** (0.18.9's answer): `{deferred: true, reason}`,
 * no write and no error, and `runMigrations` leaves the world setting below 0.18.10 so the step runs again
 * once the pack is rebuilt. Every document touched is logged.
 */

import { packNameOf } from "./0.18.9-bestiary-rebalance.mjs";
import { packSystems, rawSystem, sameStored, walkWorld } from "./walk.mjs";

/** The migration's version, as the chain names it. */
export const VERSION = "0.18.10";

/** The pack every new row is read from. */
export const BESTIARY_PACK = "azeroth-rpg.bestiary";

/** The ability labels D-2236 added, by creature: appended where the stored creature lacks them. */
export const GAP_ABILITIES = Object.freeze({
  "Aerie Gryphon": Object.freeze(["Stand Between"]),
  "Chromatic Elite Guard": Object.freeze(["Stand Between"]),
  "Dark Iron Dwarf": Object.freeze(["Stand Between"]),
  "Defias Blackguard": Object.freeze(["Stand Between"]),
  "Kurzen Jungle Fighter": Object.freeze(["Stand Between"]),
  "Razorfen Battleguard": Object.freeze(["Stand Between"]),
  "Silverback Patriarch": Object.freeze(["Stand Between"]),
  "Strider Clutchmother": Object.freeze(["Stand Between"]),
  "Vicious Owlbeast": Object.freeze(["Stand Between"])
});

/** The Qiraji Champion's Knock Away as release 0.18.9 shipped it: the sentence, and the DC its descriptor held. */
export const OLD_KNOCK_AWAY = Object.freeze({
  creature: "Qiraji Champion",
  name: "Knock Away",
  description: "<p>Once per Short Rest, as a Half-Action, choose one creature within 10 feet. It takes 11 Physical damage and is pushed 10 feet away, or takes half damage and is not pushed if it passes a Body Resilience Test at DC 18. Armor applies to the body; walls stop the push.</p>",
  dc: 18
});

/** What only a rebuilt pack holds. */
export const GAP_SENTINELS = Object.freeze([
  Object.freeze({ name: "Kurzen Jungle Fighter", label: "Stand Between" }),
  Object.freeze({ name: "Qiraji Champion", label: "Knock Away", dc: 20 })
]);

const words = html => String(html ?? "").replace(/\s+/g, " ").trim();
const clone = value => JSON.parse(JSON.stringify(value ?? null));
const labelOf = row => String(row?.name ?? "").trim();
/** A descriptor with the use it has left set aside: a spent use is play, not the row. */
const withoutLeft = automation => {
  const out = clone(automation) ?? {};
  if (out.uses && typeof out.uses === "object") delete out.uses.value;
  return out;
};

/**
 * The sentinels a pack fails, by name: empty where the pack carries the change.
 *
 * @param {Map<string, object>|null|undefined} byName  the pack's systems by creature name
 * @returns {string[]}
 */
export function missingSentinels(byName) {
  return GAP_SENTINELS.filter(s => {
    const row = (byName?.get?.(s.name)?.creatureAbilities ?? []).find(r => labelOf(r) === s.label);
    return !row || (s.dc !== undefined && row.automation?.dc !== s.dc);
  }).map(s => `${s.name} (${s.label}${s.dc !== undefined ? ` DC ${s.dc}` : ""})`);
}

/**
 * Whether a stored Knock Away row is still the old pack row: the sentence at DC 18 and the pack's
 * descriptor at DC 18, the use left set aside.
 *
 * @param {object|null} row    the stored row
 * @param {object|null} fresh  the pack copy's row
 * @returns {boolean}
 */
export function isOldKnockAway(row, fresh) {
  if (!row || !fresh || labelOf(row) !== OLD_KNOCK_AWAY.name) return false;
  if (words(row.description) !== words(OLD_KNOCK_AWAY.description)) return false;
  return sameStored(withoutLeft(row.automation), withoutLeft({ ...(fresh.automation ?? {}), dc: OLD_KNOCK_AWAY.dc }));
}

/**
 * One creature's plan.
 *
 * @param {object|null} raw   the stored system
 * @param {object|null} pack  the pack copy's system
 * @param {string} name       the pack copy's name
 * @returns {{update: object|null, written: string[], kept: string[]}}
 */
export function planGaps(raw, pack, name) {
  const out = { update: null, written: [], kept: [] };
  if (!raw || !pack) return out;
  const stored = Array.isArray(raw.creatureAbilities) ? raw.creatureAbilities : [];
  const fresh = Array.isArray(pack.creatureAbilities) ? pack.creatureAbilities : [];
  const rows = stored.map(r => clone(r));
  let changed = false;
  for (const label of GAP_ABILITIES[name] ?? []) {
    if (rows.some(r => labelOf(r) === label)) continue;
    const row = fresh.find(r => labelOf(r) === label);
    if (!row) continue;
    rows.push(clone(row));
    changed = true;
    out.written.push(`${label} appended`);
  }
  if (name === OLD_KNOCK_AWAY.creature) {
    const now = fresh.find(r => labelOf(r) === OLD_KNOCK_AWAY.name);
    const at = rows.findIndex(r => labelOf(r) === OLD_KNOCK_AWAY.name);
    if (now && at >= 0) {
      const row = rows[at];
      if (isOldKnockAway(row, now)) {
        row.description = now.description;
        row.automation = { ...(row.automation ?? {}), dc: now.automation?.dc ?? null };
        changed = true;
        out.written.push(`${OLD_KNOCK_AWAY.name} DC ${OLD_KNOCK_AWAY.dc} becomes DC ${now.automation?.dc}`);
      } else if (words(row.description) !== words(now.description) || row.automation?.dc !== now.automation?.dc) {
        out.kept.push(`${OLD_KNOCK_AWAY.name} (DC ${row.automation?.dc ?? "none"})`);
      }
    }
  }
  if (changed) out.update = { "system.creatureAbilities": rows };
  return out;
}

/** Where a stored creature says it was dragged from: core's record, or the flag before it. */
function sourceOf(doc) {
  const source = doc?._source ?? {};
  return source._stats?.compendiumSource ?? doc?._stats?.compendiumSource ?? source.flags?.core?.sourceId ?? null;
}

/**
 * What a stale bestiary pack answers (`index.mjs#migrationOutcome`): deferred, with the reason in words.
 *
 * @param {(key: string) => string} [localize]
 * @returns {{deferred: true, reason: string}}
 */
export function gapsDeferred(localize = key => game.i18n.localize(key)) {
  return { deferred: true, reason: localize("AZEROTH.Migration.BestiaryGapsPackStale") };
}

export async function migrate(log = console.log) {
  const bestiary = await packSystems(BESTIARY_PACK);
  const missing = missingSentinels(bestiary.byName);
  if (missing.length) {
    console.warn(bestiary.byName.size
      ? `azeroth-rpg | ${VERSION}: ${BESTIARY_PACK} predates the settled gaps (it lacks ${missing.join(", ")}), so no creature was changed.`
      : `azeroth-rpg | ${VERSION}: ${BESTIARY_PACK} is not available, so no creature was changed.`);
    return gapsDeferred();
  }
  const index = globalThis.game?.packs?.get?.(BESTIARY_PACK)?.index ?? null;
  const nameOfId = id => index?.get?.(id)?.name ?? null;
  const counts = { creatures: 0, tokens: 0, kept: 0 };
  const touched = await walkWorld({
    actor: doc => {
      if (doc.type !== "npc") return null;
      const lookup = d => {
        const flags = d?._source?.flags ?? d?.flags ?? null;
        return packNameOf({ name: d.name, source: sourceOf(d), entryName: flags?.["azeroth-rpg"]?.bond?.entryName ?? null }, bestiary.byName, nameOfId);
      };
      // A token's own actor carries the token's name; where that finds nothing, its world actor says what it is.
      const base = doc.isToken ? (doc.token?.baseActor ?? null) : null;
      const name = lookup(doc) ?? (base ? lookup(base) : null);
      if (!name || (!GAP_ABILITIES[name] && name !== OLD_KNOCK_AWAY.creature)) return null;
      const plan = planGaps(rawSystem(doc), bestiary.byName.get(name), name);
      const where = `${doc.isToken ? "token " : ""}${doc.name} (${doc.uuid ?? doc.id})`;
      if (plan.update) {
        if (doc.isToken) counts.tokens++;
        else counts.creatures++;
      }
      for (const w of plan.written) log(`azeroth-rpg | ${VERSION}: ${where}: ${w}`);
      for (const k of plan.kept) {
        counts.kept++;
        log(`azeroth-rpg | ${VERSION}: ${where} keeps its own ${k}: not the old pack row`);
      }
      return plan.update;
    }
  }, log);
  log(`azeroth-rpg | ${VERSION}: ${counts.creatures} creature(s) and ${counts.tokens} unlinked token(s) with their own abilities given the settled gaps, ${counts.kept} row(s) kept as a GM's own`);
  if ((counts.creatures || counts.tokens || counts.kept) && globalThis.game?.i18n) {
    globalThis.ui?.notifications?.info(game.i18n.format("AZEROTH.Migration.BestiaryGaps", { creatures: counts.creatures, tokens: counts.tokens, kept: counts.kept }), { permanent: true });
  }
  return touched;
}
