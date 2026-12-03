/**
 * Migration to 0.18.3 - bag slots set the price, and a provision restores by its price
 * (D-2175 to D-2186; the lead: *"Price-per-slot law + tiered bags"*, *"Water and Food should
 * provide scaling power/health restoration when used based on their value"*).
 *
 * Every document is read against its PACK COPY, never against `undefined` (D-665), and only a copy
 * that came from the pack - the same identifier AND the same 08 section - is read:
 *
 * 1. **A repriced item takes its pack copy's price where it still holds the OLD one** (D-2175,
 *    D-2180): the Sack 2c to 40c, the Backpack 40c to 80c, Westfall Stew 4c to 18c, Dirge's Kickin'
 *    Chimaerok Chops 1s 20c to 5s 40c, and Runn Tum Tuber Surprise 50c to 2s. A price a GM set is
 *    any price that is not the old one, and is left alone (0.16.2.4's shape). The price is now what
 *    a food restores by (08 §12, *What a provision restores*), so a stale price was a stale meal.
 * 2. **A store of *What you need help moving* takes its pack copy's `capacity.bulk`** (D-2181,
 *    D-2184): the Strongbox, the Barrel, the Chest, the Handcart and the Saddlebags. The field is new,
 *    so a held copy reads the schema's `false` and the Strongbox would go on adding 8 bag slots worn.
 *    A store already worn is NOT taken off: what it held falls loose to the base pack as a dangling
 *    container's contents do (D-742: a migration places and rebalances nothing).
 * 3. **A bolt of cloth weighs 1 lb** (O-780, D-2182): a held Linen, Wool, Silk, Mageweave or Runecloth
 *    still stamped at the old 10 lb takes its pack copy's weight.
 * 4. **The rules chapters the world already imported** are brought up to 05, 08 and 11
 *    (`repairRulesJournals`, idempotent: a changed page goes in beside the held one).
 *
 * Nothing else needs a write: `capacity.wells` and `restore {health, mana}` are new fields whose
 * `initial` is null (*read the Holds column*, *read the price*), cleaned on read by `cleanCapacity`
 * and `cleanRestore`; `system.restores` is derived; the five bags and nineteen provisions are new pack
 * documents no world holds.
 *
 * **A PACK BUILT BEFORE THIS RELEASE DEFERS AND STAMPS NOTHING** (D-758's rule; 0.18.1's shape): every
 * step reads the gear pack, which must carry the Runecloth bag and a Strongbox marked `bulk`; without
 * them this answers `{deferred: true, reason}`, writes nothing and does not throw, and
 * `runMigrations` leaves the world setting below 0.18.3 so the step runs again once the pack is
 * rebuilt. Every document touched is logged by `walkWorld`; a second run writes nothing.
 */

import { packSystems, rawSystem, walkWorld } from "./walk.mjs";

/** The new bag whose pack copy says the gear pack is this release's (08 §11, D-2176). */
export const READY_MARKER = "runecloth-bag";

/**
 * The prices this release moved, by identifier, as the pack held them BEFORE (copper). Only a held
 * copy still at this price is restamped; the new price is read off the pack copy, never typed here.
 */
export const OLD_COSTS = Object.freeze({
  sack: 2,
  backpack: 40,
  "westfall-stew": 4,
  "dirges-kickin-chimaerok-chops": 120,
  "runn-tum-tuber-surprise": 50
});

/** A bolt of cloth's weight before O-780 (08 §11's old *A bar of metal or a bolt of cloth* row). */
export const OLD_CLOTH_WEIGHT = 10;

/** 08 §17's five cloths, the bolts `weight.mjs#CLOTH_BOLT` weighs at 1 lb (D-2182). */
export const CLOTH_BOLTS = Object.freeze(["linen-cloth", "wool-cloth", "silk-cloth", "mageweave-cloth", "runecloth"]);

/** Whether a held item is the pack's own copy: the same identifier and the same 08 section. */
function fromPack(raw, pack) {
  return Boolean(raw?.identifier && pack?.identifier === raw.identifier
    && String(raw?.source?.section ?? "") === String(pack?.source?.section ?? ""));
}

/**
 * The update one held gear item takes, or null (steps 1 to 3).
 *
 * @param {object|null} raw   the held item's stored `system`
 * @param {object|null} pack  its pack copy's `system`
 * @returns {object|null}
 */
export function buildBagsProvisionsUpdate(raw, pack = null) {
  if (!raw || typeof raw !== "object" || !pack || typeof pack !== "object" || !fromPack(raw, pack)) return null;
  const update = {};
  // 1. The old price, and only the old price, takes the pack copy's.
  const old = OLD_COSTS[raw.identifier];
  if (old !== undefined && raw.cost === old && Number.isFinite(pack.cost) && pack.cost !== old) update["system.cost"] = pack.cost;
  // 2. A store the pack marks: the held copy reads the schema's `false` (or nothing) until stamped.
  if (pack.capacity?.bulk === true && raw.capacity?.bulk !== true) update["system.capacity.bulk"] = true;
  // 3. A bolt of cloth still at the old row's 10 lb, where the pack copy now says otherwise.
  if (CLOTH_BOLTS.includes(raw.identifier) && raw.weight === OLD_CLOTH_WEIGHT
    && Number.isFinite(pack.weight) && pack.weight !== OLD_CLOTH_WEIGHT) update["system.weight"] = pack.weight;
  return Object.keys(update).length ? update : null;
}

/** Whether the gear pack carries this release's 08 §11: the Runecloth bag, and a Strongbox marked a store. */
export function gearPackCarriesBags(table) {
  return Boolean(table?.byIdentifier?.get?.(READY_MARKER)) && table?.byIdentifier?.get?.("strongbox")?.capacity?.bulk === true;
}

/**
 * What a stale gear pack answers (`index.mjs#migrationOutcome`): deferred, with the reason in words, so
 * the world setting is not advanced and nothing is written.
 *
 * @param {(key: string) => string} [localize]
 * @returns {{deferred: true, reason: string}}
 */
export function bagsProvisionsDeferred(localize = key => game.i18n.localize(key)) {
  return { deferred: true, reason: localize("AZEROTH.Migration.BagsProvisionsPackStale") };
}

export async function migrate(log = console.log) {
  const gear = await packSystems("azeroth-rpg.gear");
  if (!gearPackCarriesBags(gear)) return bagsProvisionsDeferred();
  let touched = await walkWorld({
    item: doc => {
      if (doc.type !== "gear") return null;
      const raw = rawSystem(doc);
      const update = buildBagsProvisionsUpdate(raw, gear.byIdentifier.get(raw?.identifier) ?? null);
      if (update) log(`azeroth-rpg | 0.18.3: ${doc.name} takes its pack copy's ${Object.keys(update).map(k => k.replace("system.", "")).join(", ")}`);
      return update;
    }
  }, log);
  const { repairRulesJournals } = await import("../applications/rules-journals.mjs");
  const journals = await repairRulesJournals(log);
  touched += journals?.pages ?? 0;
  return touched;
}
