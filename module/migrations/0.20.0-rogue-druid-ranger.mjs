/**
 * Migration to 0.20.0 - the Rogue / Druid / Ranger rework: the Rogue's finishers and Poison Craft, the Druid's
 * travel shapes and forms, the Ranger's Aspects, and the poisons' tiers and DCs (D-2563 to D-2582).
 *
 * Every decision is `rules/rdr-migration.mjs`'s, and its Vitest drives each one:
 *
 * 1. **Deft Hands is Master Poisoner and Perfect Timing is Ambidexterity**, renamed by identifier in their own
 *    slot with the rank kept (`RDR_RENAMES`).
 * 2. **Every talent whose words, tier or Requires moved takes its pack copy's** (`RDR_TALENTS`), the rank kept.
 * 3. **Shadow Dance moved to tier 2 and Preparation to tier 3**: nothing is refunded. A taken talent whose
 *    branch-tier gate or Requires no longer holds keeps its points, as the tree keeps a GM's grant below its gate,
 *    and the log names it, one line per character (`branchStranded`).
 * 4. **A held Rogue, Druid or Ranger class takes its pack copy's features, Forms table and description**
 *    (`classRestamp`). The feature items follow at world load (`azeroth.mjs` runs `syncClassFeatures` for every
 *    world character, D-621); a token's own character is synced here once its items move. The forms a Druid
 *    knows are kept: the number known only rose (2 / 3 / 4 / 5 / 6).
 * 5. **A held poison takes its pack copy's DC, and Blade venom its Rating and price**, only where the held copy
 *    still stores the OLD pack value (`poisonRestamp` over `OLD_POISONS`); a GM's own value is kept.
 * 6. **A talent or class whose overwritten value was not release 0.19.6's pack value is named in the log**
 *    (*differed from the old pack copy; overwritten*; `overwrittenKeys` over `OLD_TALENT_HASHES` and
 *    `OLD_CLASS_HASHES`). The overwrite still happens: the rework needs the new words.
 * 7. **Poisons stack two to a slot**: a character whose panel now overflows while it holds a poison is named in
 *    the log, and nothing is rebalanced (D-742; `poisonPanelsOver`).
 * 8. **A held Tree of Life takes its pack copy's AP 4 and Ward 4 floor** (O-143), and a held Soulshield and Aegis
 *    their Ward against every school (O-974), only where the held copy still stores no change at all, the old pack
 *    value (`rules/druid-rework.mjs#spellAppliesRestamp`).
 *
 * **A PACK BUILT BEFORE THE REWORK DEFERS AND WRITES NOTHING** (D-758; 0.18.5.2's answer): where the talents
 * pack holds no Master Poisoner, the classes pack's Rogue no level 5 Slice and Dice or the gear pack's Blade
 * venom is not at Rating 1, it answers `{deferred: true, reason}` and `runMigrations` leaves the world setting
 * below 0.20.0 so the step runs again once the packs are rebuilt.
 *
 * Idempotent: a second run finds every listed talent, class and poison equal to its pack copy, and writes
 * nothing. Every document touched is logged.
 */

import { packSystems, rawSystem, walkWorld } from "./walk.mjs";
import {
  RDR_RENAMES, RDR_VERSION, classRestamp, overwrittenKeys, poisonPanelsOver, poisonRestamp, rdrMissingFromPacks, rdrPlan,
  talentInScope, talentRestamp, targetIdentifier
} from "../rules/rdr-migration.mjs";
import { OLD_CLASS_HASHES, OLD_POISONS, OLD_TALENT_HASHES } from "./0.20.0-rogue-druid-ranger.data.mjs";
import { spellAppliesRestamp } from "../rules/druid-rework.mjs";

const OLD = { talents: OLD_TALENT_HASHES, classes: OLD_CLASS_HASHES };
const OVERWRITTEN = "differed from the old pack copy; overwritten";

export const VERSION = RDR_VERSION;
const TALENTS_PACK = "azeroth-rpg.talents";
const CLASSES_PACK = "azeroth-rpg.classes";
const GEAR_PACK = "azeroth-rpg.gear";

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

/**
 * What a stale pack answers (`index.mjs#migrationOutcome`): deferred, with the reason in words.
 *
 * @param {(key: string) => string} [localize]
 * @returns {{deferred: true, reason: string}}
 */
export function rdrDeferred(localize = key => game.i18n.localize(key)) {
  return { deferred: true, reason: localize("AZEROTH.Migration.RdrPackStale") };
}

export async function migrate(log = console.log) {
  const gear = await packSystems(GEAR_PACK);
  // 8. **Tree of Life's AP 4 and Ward 4** (O-143, the Druid team), and Soulshield's and Aegis's Ward against every
  // school (O-974): a held copy with no change takes the pack's changes.
  const spells = await packSystems("azeroth-rpg.spells");
  const packs = {
    talents: await packTable(TALENTS_PACK, s => (s.className && s.identifier ? `${s.className}/${s.identifier}` : null)),
    classes: await packTable(CLASSES_PACK, s => s.identifier || null),
    gear: gear.byIdentifier
  };
  const missing = rdrMissingFromPacks(packs);
  if (missing.length) {
    console.warn(`azeroth-rpg | ${VERSION}: the packs predate the Rogue / Druid / Ranger rework (they lack ${missing.join(", ")}), so nothing was changed.`);
    return rdrDeferred();
  }
  const resync = [];
  const touched = await walkWorld({
    // A poison anywhere (world, actor, token, world pack) one document at a time; a world talent or class on its
    // own (an embedded one is the actor builder's, so a branch's stranded talents are judged whole and logged).
    item: doc => {
      if (doc.type === "gear") {
        const raw = rawSystem(doc);
        const old = OLD_POISONS[raw?.identifier] ?? null;
        const update = old ? poisonRestamp(raw, gear.byIdentifier.get(raw.identifier) ?? null, old) : null;
        if (update) log(`azeroth-rpg | ${VERSION}: ${doc.name} (${doc.id}) takes its pack copy's ${Object.keys(update).map(k => k.replace("system.", "")).join(", ")}`);
        return update;
      }
      if (doc.type === "spell") {
        const raw = rawSystem(doc);
        const update = spellAppliesRestamp(raw, spells.byIdentifier.get(raw?.identifier) ?? null);
        if (update) log(`azeroth-rpg | ${VERSION}: ${doc.name} (${doc.id}) takes its pack copy's Armor Points and Ward`);
        return update;
      }
      if (doc.parent) return null;
      // A world talent or class has no branch around it, so it is restamped alone.
      const src = sourceOf(doc);
      const s = src.system ?? {};
      let found = null;
      let old = null;
      if (doc.type === "talent" && (RDR_RENAMES[`${s.className}/${s.identifier}`] || talentInScope(s))) {
        found = talentRestamp(src, packs.talents.get(`${s.className}/${targetIdentifier(s)}`) ?? null);
        old = OLD.talents[`${s.className}/${s.identifier}`] ?? null;
      } else if (doc.type === "class") {
        found = classRestamp(src, packs.classes.get(s.identifier) ?? null);
        old = OLD.classes[s.identifier] ?? null;
      }
      if (!found) return null;
      const { _id, ...update } = found;
      log(`azeroth-rpg | ${VERSION}: ${doc.name} takes the rework's words`);
      const differed = overwrittenKeys(src, found, old);
      if (differed.length) log(`azeroth-rpg | ${VERSION}: ${doc.name}'s ${differed.join(", ")} ${OVERWRITTEN}`);
      return update;
    },
    items: async actor => {
      if (actor.type !== "character") return [];
      const sources = [...(actor.items ?? [])].map(sourceOf);
      const plan = rdrPlan(sources, packs, log, OLD);
      // **TWO POISONS TO A SLOT** (D-2572): named, never rebalanced (D-742).
      const base = actor.system?.bagSlots?.base;
      const over = Number.isFinite(Number(base)) ? poisonPanelsOver(sources, Number(base)) : [];
      if (over.length) {
        log(`azeroth-rpg | ${VERSION}: ${actor.name}'s bags now overflow by ${over.reduce((n, p) => n + p.over, 0)} slot(s): poisons stack two to a slot, and nothing was moved`);
      }
      const nameOf = id => sources.find(s => s._id === id)?.name ?? id;
      if (plan.deletes.length) {
        for (const id of plan.deletes) {
          log(`azeroth-rpg | ${VERSION}: ${actor.name} held ${nameOf(id)} beside its new name; the higher rank stays on the new talent and the old copy is deleted`);
        }
        await actor.deleteEmbeddedDocuments("Item", plan.deletes, { render: false, azerothBags: "bypass" });
      }
      if (plan.stranded.length) {
        log(`azeroth-rpg | ${VERSION}: ${actor.name} keeps ${plan.stranded.map(r => `${r.name ?? r._id} (${r.taken} point(s), its ${r.reason === "gate" ? "branch-tier gate" : "Requires"})`).join(", ")}, which no longer hold after Shadow Dance and Preparation changed tier; nothing was refunded`);
      }
      for (const o of plan.overwritten) {
        log(`azeroth-rpg | ${VERSION}: ${actor.name}'s ${o.name ?? o._id}: ${o.keys.join(", ")} ${OVERWRITTEN}`);
      }
      for (const u of plan.updates) {
        const was = sources.find(s => s._id === u._id);
        if (was?.type === "class") log(`azeroth-rpg | ${VERSION}: ${actor.name}'s ${was.name} takes the book's ${Object.keys(u).filter(k => k !== "_id").map(k => k.replace("system.", "")).join(", ")}`);
        else log(`azeroth-rpg | ${VERSION}: ${actor.name}'s ${was?.name ?? u._id} takes the rework's words${u.name && was && u.name !== was.name ? ` as ${u.name}, its rank carried` : ""}`);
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
