/**
 * Migration to 0.19.5 - quality for consumables, food and drink, and every craft's project target
 * lowered by 1 (D-2546 to D-2549; the lead's approved plan *consumables-food-and-water*).
 *
 * Two repairs, and the rules chapters:
 *
 * 1. **A held consumable takes its book rarity and its book recipe tier** (D-2548). 08 §12 now prints
 *    a Rarity column, and twenty-five restoratives, elixirs and utility draughts are Uncommon, Rare or
 *    Epic; twenty-three of them moved DOWN a recipe tier in §12's Crafting table. A held copy keeps the
 *    `rarity` and `craft.tier` it was embedded with, so it is read against its PACK COPY (D-665): the
 *    same identifier and the same 08 section, and written only where it still stores the OLD pack
 *    value frozen in `OLD_CONSUMABLES` (Common, and the old tier). A rarity or a tier a GM set by
 *    hand is kept and named in the log; a second run writes nothing.
 * 2. **A stored crafting project's target falls by 1** (D-2549, the plan's J4; the lead: *"lower all
 *    other profession crafting SL requirements by 1"*). A project freezes its target when it starts
 *    (`rules/crafting.mjs#newProject`), on the actor's `flags.azeroth-rpg.craftProject` list. A
 *    project whose status is `stored` and whose target still equals the OLD table's value for its
 *    rarity (`OLD_TARGET_SL`, D-1935's 2 / 4 / 5 / 8) takes the NEW table's value through
 *    `rules/crafting.mjs#targetFor`: Common 1, Uncommon 3, Rare 4, Epic 7, and **6 for an Epic food or
 *    drink** (MY READING: a Wilderness Survival project at Epic is a provision, the only Epic craft
 *    that trade makes, so its 8 becomes the book's 6 rather than 7). Never below 1. A target a GM set
 *    by hand, a project in any other status, and the project's frozen tier and DC are left alone. A
 *    project whose running total already meets its new target stays `stored` and is made on its next
 *    Test (`stepProject` checks the target after it adds the SL); a migration cannot make the item.
 * 3. **The rules chapters the world already imported** are brought up to 05, 08 and 11
 *    (`repairRulesJournals`, 0.18.3's step: a changed page goes in beside the held one).
 * 4. **A held consumable, food or drink above Common takes 08 §4's consumable price** (D-2550; the
 *    lead: *"epic consumables and food should have their own cost band, separate from equipment"*,
 *    then x2 / x4 / x8 for all three rarities). A dish Wilderness Survival made at Uncommon, Rare or
 *    Epic, or one the GM's Forge raised, stored its `cost` at the OLD multiplier (x5, x25, x100,
 *    `OLD_PRICE_MULTIPLIER`), and `provisions.mjs#commonPrice` now strips x2, x4, x8, so that cost
 *    would read a restore row several rows too far down. Its Common price is its PACK COPY's (D-665:
 *    the same identifier and section, the pack copy at Common), and the cost is restamped to the
 *    Common price times the new multiplier ONLY where it still equals the Common price times the old
 *    one: a GM's own price never matches and is kept. A named provision at its own rarity (the pack
 *    copy at the held rarity) is read against the pack copy too: its Common price is the pack's Base
 *    (`commonPrice` over the pack's cost), and a held cost still at the Base times the old multiplier
 *    takes the pack's cost. The twenty-five consumables printed at their rarity keep their price and
 *    never match. Every consumable `price-bands.mjs#isConsumableGood` names is read; nothing else is.
 * 5. **A held consumable takes the Use descriptors its pack copy now carries** (D-2551, D-2552): an
 *    Epic provision's `use.rider`, and a drink's `use.immune`, `use.sees` and `use.boon`. A held copy
 *    stored each at the schema's empty default (`[]` or null) when it was embedded, and the door reads
 *    only what is stored, so an Epic dish held before this release would give no rider and a Catseye
 *    Elixir no Boon. Read against the PACK COPY (D-665: the same identifier and 08 section), each key
 *    is written only where the held value is still the empty default and the pack's is not; a second
 *    run finds the held value equal to the pack's and writes nothing.
 *    **The last named uses** (D-2553) ride the same step: `use.state` (Lesser Invisibility and
 *    Petrification), `use.cleanse` (the antivenoms and the Purification draught), `use.ignoresArmor`
 *    (the Arcane Bomb), `use.runs` (the Explosive Sheep), `use.eaten` (Scorpid Surprise) and
 *    `use.toward` (the five Manuals). `ignoresArmor`'s empty default is `false`.
 * 6. **A held shot takes what its pack copy now carries** (D-2553): Rockshard Pellets' `Pierce 2`
 *    (*These carry **Pierce 2***), written only where the held `traits` is still the old pack value
 *    (`[]`, `OLD_SHOT_TRAITS`), and Doomshot's `flags.azeroth-rpg.shotRider` (*add your Success Level to
 *    the damage a second time*), written only where the held copy carries none. A GM's own traits or
 *    rider are kept; a second run writes nothing.
 *
 * The twenty named provisions are new pack documents no world holds, and what a provision restores
 * is derived, so nothing else needs a write.
 *
 * **A GEAR PACK BUILT BEFORE THIS RELEASE DEFERS AND WRITES NOTHING** (D-758; 0.18.3's shape): the
 * pack must hold the twenty named provisions (`NEW_PROVISIONS`) and every one of the twenty-five
 * consumables at a rarity other than Common. Otherwise this answers `{deferred: true, reason}`,
 * does not throw, and `runMigrations` leaves the world setting below 0.19.5 so the step runs again
 * once the pack is rebuilt. Every document touched is logged by `walkWorld`.
 */

import { packSystems, rawSystem, walkWorld } from "./walk.mjs";
import { PROVISION_EPIC_TARGET, TARGET_SL } from "../rules/crafting.mjs";
import { FOOD_TRADE, PROVISION_KINDS, commonPrice } from "../rules/provisions.mjs";
import { isConsumableGood } from "../rules/price-bands.mjs";
import { AZEROTH } from "../config.mjs";
import { DEVICE_KIND } from "../rules/gear-devices.mjs";

export const VERSION = "0.19.5";
const GEAR = "azeroth-rpg.gear";
const WEAPONS = "azeroth-rpg.weapons";

/** The actor flag the stored projects live on (`dice/profession-workflows.mjs#CRAFT_PROJECT_FLAG`). */
export const PROJECT_FLAG = "craftProject";

/**
 * **THE TWENTY-FIVE CONSUMABLES AS THE PACK HELD THEM BEFORE 0.19.5**, by identifier: every one
 * Common, and its recipe tier off 08 §12's Crafting table then (`git show cff3495e5:packs-src/gear/`).
 * The new rarity and tier are read off the pack copy, never typed here. Exported so a test that
 * compares the gear pack with an older release can put the old values back (`withoutConsumableQuality`).
 */
export const OLD_CONSUMABLES = Object.freeze({
  "superior-healing-draught": Object.freeze({ rarity: "common", tier: 3 }),
  "superior-mana-draught": Object.freeze({ rarity: "common", tier: 4 }),
  "major-healing-draught": Object.freeze({ rarity: "common", tier: 4 }),
  "major-mana-draught": Object.freeze({ rarity: "common", tier: 4 }),
  "major-rejuvenation-draught": Object.freeze({ rarity: "common", tier: 4 }),
  "arcane-elixir": Object.freeze({ rarity: "common", tier: 4 }),
  "elixir-of-detect-undead": Object.freeze({ rarity: "common", tier: 4 }),
  "elixir-of-detect-demon": Object.freeze({ rarity: "common", tier: 4 }),
  "elixir-of-greater-intellect": Object.freeze({ rarity: "common", tier: 4 }),
  "elixir-of-greater-agility": Object.freeze({ rarity: "common", tier: 4 }),
  "elixir-of-demonslaying": Object.freeze({ rarity: "common", tier: 4 }),
  "elixir-of-giants": Object.freeze({ rarity: "common", tier: 4 }),
  "elixir-of-shadow-power": Object.freeze({ rarity: "common", tier: 4 }),
  "elixir-of-greater-firepower": Object.freeze({ rarity: "common", tier: 4 }),
  "elixir-of-superior-defense": Object.freeze({ rarity: "common", tier: 4 }),
  "major-trolls-blood-elixir": Object.freeze({ rarity: "common", tier: 4 }),
  "mageblood-elixir": Object.freeze({ rarity: "common", tier: 4 }),
  "elixir-of-the-mongoose": Object.freeze({ rarity: "common", tier: 4 }),
  "greater-arcane-elixir": Object.freeze({ rarity: "common", tier: 4 }),
  "powerful-antivenom": Object.freeze({ rarity: "common", tier: 4 }),
  "greater-warding-draught": Object.freeze({ rarity: "common", tier: 4 }),
  "mighty-rage-potion": Object.freeze({ rarity: "common", tier: 4 }),
  "greater-stoneshield-potion": Object.freeze({ rarity: "common", tier: 4 }),
  "purification-draught": Object.freeze({ rarity: "common", tier: 4 }),
  "potion-of-petrification": Object.freeze({ rarity: "common", tier: 4 })
});

/**
 * **08 §4's MULTIPLIER AS A CONSUMABLE TOOK IT BEFORE D-2550**: the one table every item took, x5,
 * x25 and x100. Frozen here, never read off config's `RARITY_PRICE_MULTIPLIER`, so a later change to
 * equipment's table cannot move what this step recognises as an old price.
 */
export const OLD_PRICE_MULTIPLIER = Object.freeze({ uncommon: 5, rare: 25, epic: 100 });

/** The twenty named Uncommon, Rare and Epic provisions 08 §12 adds (D-2547): the pack's readiness marker. */
export const NEW_PROVISIONS = Object.freeze([
  "honeyed-plains-loaf", "smoked-stag-haunch", "hearthglen-pheasant-pie",
  "silverwing-spring-water", "honeyed-melon-cordial", "aged-dwarven-cider",
  "roast-stag-with-wild-berries", "sunscale-salmon-platter", "chimaerok-tenderloin-medallions",
  "spiritwell-water", "sunsap-nectar", "starlight-wine",
  "hearthfire-haunch", "chimaerok-heart-roast", "frostmane-marrow-stew", "elder-stag-banquet-plate",
  "moonwell-dew", "sunwell-cordial", "elderspring-water", "frostwolf-honey-mead"
]);

/** **THE OLD TARGET TABLE** (D-1935), which a stored project froze at its start. */
export const OLD_TARGET_SL = Object.freeze({ common: 2, uncommon: 4, rare: 5, epic: 8 });

/** Whether a held item is the pack's own copy: the same identifier and the same 08 section. */
function fromPack(raw, pack) {
  return Boolean(raw?.identifier && pack?.identifier === raw.identifier
    && String(raw?.source?.section ?? "") === String(pack?.source?.section ?? ""));
}

/**
 * What the migration does with one held gear item: `{update, own}`, the update (or null) and the
 * fields a GM set by hand that it keeps (named in the log).
 *
 * @param {object|null} raw   the held item's stored `system`
 * @param {object|null} pack  its pack copy's `system`
 * @returns {{update: object|null, own: string[]}}
 */
export function consumableVerdict(raw, pack = null) {
  const none = { update: null, own: [] };
  if (!raw || typeof raw !== "object" || !pack || typeof pack !== "object" || !fromPack(raw, pack)) return none;
  const old = OLD_CONSUMABLES[raw.identifier];
  if (!old) return none;
  const update = {};
  const own = [];
  if (typeof pack.rarity === "string" && pack.rarity !== old.rarity) {
    if (raw.rarity === old.rarity) update["system.rarity"] = pack.rarity;
    else if (raw.rarity !== pack.rarity) own.push("rarity");
  }
  const packTier = pack.craft?.tier;
  const heldTier = raw.craft?.tier;
  if (Number.isInteger(packTier) && packTier !== old.tier && raw.craft && typeof raw.craft === "object") {
    if (heldTier === old.tier) update["system.craft.tier"] = packTier;
    else if (heldTier !== packTier) own.push("craft.tier");
  }
  return { update: Object.keys(update).length ? update : null, own };
}

/** The Use descriptors step 5 copies from the pack copy, and their empty defaults. */
export const USE_DESCRIPTORS = Object.freeze(["rider", "immune", "sees", "boon", "state", "cleanse", "ignoresArmor", "runs", "eaten", "toward"]);

/** One pack document a key's reader must have stamped before step 5 may run (the stale-pack probe). */
export const DESCRIPTOR_PROBES = Object.freeze({
  "chimaerok-heart-roast": "rider",
  "draught-of-courage": "immune",
  "draught-of-clear-sight": "sees",
  "catseye-elixir": "boon",
  // The last named uses (D-2553).
  "lesser-invisibility-potion": "state",
  "purification-draught": "cleanse",
  "arcane-bomb": "ignoresArmor",
  "explosive-sheep": "runs",
  "scorpid-surprise": "eaten",
  "pamphlet": "toward"
});

/** Whether a stored descriptor is the schema's empty default. */
export function descriptorEmpty(key, value) {
  if (value === undefined || value === null) return true;
  if (key === "rider" || key === "immune") return Array.isArray(value) && value.length === 0;
  if (key === "ignoresArmor") return value === false;
  return false;
}

/**
 * **THE USE DESCRIPTORS ONE HELD CONSUMABLE TAKES** (step 5; D-2551, D-2552): `system.use.<key>` for each
 * key the pack copy carries and the held copy still stores empty, else null. A held value that is not
 * empty is kept, whatever it holds.
 *
 * @param {object|null} raw   the held item's stored `system`
 * @param {object|null} pack  its pack copy's `system`
 * @returns {object|null}
 */
export function buildDescriptorUpdate(raw, pack = null) {
  if (!raw || typeof raw !== "object" || !pack || typeof pack !== "object" || !fromPack(raw, pack)) return null;
  if (!raw.use || typeof raw.use !== "object" || !pack.use || typeof pack.use !== "object") return null;
  const update = {};
  for (const key of USE_DESCRIPTORS) {
    const packed = pack.use[key];
    if (descriptorEmpty(key, packed) || !descriptorEmpty(key, raw.use[key])) continue;
    update[`system.use.${key}`] = structuredClone(packed);
  }
  return Object.keys(update).length ? update : null;
}

/**
 * **STEP 7: A HELD DEVICE TAKES ITS USE** (Phase 10; 08 §13's attack and area Devices; Phase 11 added six more: the
 * Flame and Ice Deflectors, the Minor and Major Recombobulators, the Gnomish Cloaking Device and the Gyrofreeze Ice
 * Reflector, each taking its descriptor and its once-a-Short-Rest `uses` whole from the pack copy). The fifteen Devices
 * `rules/gear-devices.mjs` reads were stored with `use.kind: "none"` and no `device`; a held copy takes
 * its pack copy's kind, action, target, descriptor and note together, ONLY where it still stores the old
 * pack Use: a kind of none and no descriptor, compared against the pack copy and never against `undefined`
 * (D-665). A held Device a GM gave a Use of its own keeps it.
 *
 * **Phase 12 (D-2558)** adds seven: the three Dragonlings, the Field Repair Bot 74A and the Gnomish Universal Remote
 * take their Device Use as above, and the three Target Dummies take the placed-device door's `special` Use with its
 * `draws`: the Advanced and Masterwork from a kind of none, the plain Target dummy, already `special`, takes its
 * descriptor alone where it stores the pack's own note and no descriptor.
 *
 * @param {object|null} raw   the held item's stored `system`
 * @param {object|null} pack  its pack copy's `system`
 * @returns {object|null}
 */
export function buildDeviceUpdate(raw, pack = null) {
  if (!raw || typeof raw !== "object" || !pack || typeof pack !== "object" || !fromPack(raw, pack)) return null;
  const packed = pack.use, held = raw.use;
  if (!packed || typeof packed !== "object" || !packed.device || typeof packed.device !== "object") return null;
  if (!held || typeof held !== "object" || (held.device !== undefined && held.device !== null)) return null;
  const dummy = packed.kind === "special" && Number(packed.device.draws?.rounds) > 0;
  if (packed.kind !== DEVICE_KIND && !dummy) return null;
  // The plain Target dummy was already the placed-device door's `special` Use: it takes the descriptor alone.
  if (dummy && held.kind === "special" && held.note === packed.note) return { "system.use.device": structuredClone(packed.device) };
  if ((held.kind ?? "none") !== "none") return null;
  return {
    "system.use.kind": packed.kind,
    "system.use.action": packed.action ?? null,
    "system.use.target": packed.target ?? "self",
    "system.use.device": structuredClone(packed.device),
    "system.use.note": packed.note ?? ""
  };
}

/** The pack document whose descriptor proves the gear pack was parsed after step 7's reader. */
export const DEVICE_PROBE = "discombobulator-ray";
/** Phase 11's probe: a pack parsed after Phase 10 and before Phase 11 carries the ray and no Deflector Ward. */
export const DEVICE_PROBE_WARD = "flame-deflector";
/** Phase 12's probes: a Dragonling's guard and a Target Dummy's rounds. */
export const DEVICE_PROBE_GUARD = "mechanical-dragonling";
export const DEVICE_PROBE_DUMMY = "advanced-target-dummy";

/** Step 6's shots (D-2553): the old pack traits each held copy may still store. */
export const OLD_SHOT_TRAITS = Object.freeze({ "rockshard-pellets": Object.freeze([]), "doomshot": Object.freeze([]) });

/** The weapons-pack documents step 6 reads, and what the pack must carry before it runs. */
export function weaponsPackCarriesShots(table) {
  const traits = table?.byIdentifier?.get?.("rockshard-pellets")?.traits;
  const rider = table?.flagsByIdentifier?.get?.("doomshot")?.shotRider;
  return Array.isArray(traits) && traits.includes("Pierce 2") && rider?.slAgain === true;
}

/**
 * **THE SHOT ONE HELD WEAPON TAKES** (step 6; D-2553): `system.traits` where the held copy still stores
 * the old pack traits and the pack's differ, and `flags.azeroth-rpg.shotRider` where the pack copy
 * carries one and the held copy none. Null where nothing moves.
 *
 * @param {object|null} raw        the held item's stored `system`
 * @param {object|null} pack       its pack copy's `system`
 * @param {object|null} heldFlags  the held item's `flags.azeroth-rpg`
 * @param {object|null} packFlags  the pack copy's `flags.azeroth-rpg`
 * @returns {object|null}
 */
export function buildShotUpdate(raw, pack = null, heldFlags = null, packFlags = null) {
  if (!raw || typeof raw !== "object" || !pack || typeof pack !== "object" || !fromPack(raw, pack)) return null;
  const old = OLD_SHOT_TRAITS[raw.identifier];
  if (!old) return null;
  const update = {};
  const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((t, i) => t === b[i]);
  if (Array.isArray(pack.traits) && !same(pack.traits, old) && same(raw.traits, old)) update["system.traits"] = [...pack.traits];
  const rider = packFlags?.shotRider;
  if (rider && typeof rider === "object" && !(heldFlags?.shotRider)) update["flags.azeroth-rpg.shotRider"] = structuredClone(rider);
  return Object.keys(update).length ? update : null;
}

/** The update one held gear item takes, or null (step 1). */
export function buildConsumableUpdate(raw, pack = null) {
  return consumableVerdict(raw, pack).update;
}

/**
 * **THE PRICE ONE HELD CONSUMABLE TAKES** (step 4; D-2550): `{"system.cost": n}` where the held cost is
 * still its Common price times the old multiplier, else null. The Common price comes off the pack copy
 * alone (D-665): the copy at Common (a dish made or forged above Common from that recipe), or a named
 * provision's copy at the held rarity (its Base, `commonPrice`). A hand-made item with no pack copy, a
 * GM's own price, a Common or Legendary item and anything that is not a consumable write nothing.
 *
 * @param {object|null} raw   the held item's stored `system`
 * @param {object|null} pack  its pack copy's `system`
 * @returns {{"system.cost": number}|null}
 */
export function buildCostUpdate(raw, pack = null) {
  if (!raw || typeof raw !== "object" || !pack || typeof pack !== "object" || !fromPack(raw, pack)) return null;
  const rarity = raw.rarity;
  const was = OLD_PRICE_MULTIPLIER[rarity];
  const now = AZEROTH.CONSUMABLE_PRICE_MULTIPLIER[rarity];
  if (!was || !now || was === now) return null;
  if (!isConsumableGood({ type: "gear", system: raw })) return null;
  const packCost = Number(pack.cost);
  if (pack.cost === null || pack.cost === undefined || !Number.isFinite(packCost) || packCost <= 0) return null;
  let common = null;
  if ((pack.rarity ?? "common") === "common") common = packCost;
  else if (pack.rarity === rarity && PROVISION_KINDS.includes(pack.provision)) common = commonPrice(packCost, rarity);
  if (!Number.isInteger(common) || common <= 0) return null;
  if (Number(raw.cost) !== common * was) return null;
  return { "system.cost": common * now };
}

/**
 * The target a stored project takes, or null where it keeps its own (step 2): only a `stored` project
 * whose target is still the old table's value for its rarity, and only where the new table differs.
 *
 * @param {object} project  one entry of `flags.azeroth-rpg.craftProject`
 * @returns {number|null}
 */
export function loweredTarget(project) {
  if (!project || typeof project !== "object" || project.status !== "stored") return null;
  const rarity = OLD_TARGET_SL[project.rarity] !== undefined ? project.rarity : null;
  if (!rarity || project.target !== OLD_TARGET_SL[rarity]) return null;
  // `crafting.mjs#targetFor` reads the recipe only to ask whether it is a Wilderness Survival food or
  // drink; a stored project holds the recipe's uuid, not the recipe, so the trade stands for it (see
  // the header): an Epic project of that trade is a provision.
  const next = rarity === "epic" && project.trade === FOOD_TRADE ? PROVISION_EPIC_TARGET : TARGET_SL[rarity];
  const target = Math.max(1, next);
  return target === project.target ? null : target;
}

/**
 * The project list one actor stores, with every lowered target written, or null where nothing moves.
 * The list's order and every other key are kept.
 *
 * @param {Array|null} list
 * @returns {{list: Array, moved: Array<{id: string, name: string, from: number, to: number}>}|null}
 */
export function planProjects(list) {
  if (!Array.isArray(list) || !list.length) return null;
  const moved = [];
  const next = list.map(p => {
    const to = loweredTarget(p);
    if (to === null) return p;
    moved.push({ id: String(p.id ?? ""), name: String(p.name ?? ""), from: p.target, to });
    return { ...p, target: to };
  });
  return moved.length ? { list: next, moved } : null;
}

/** The stored project list on an actor, before preparation. */
function storedProjects(doc) {
  const flags = doc?._source?.flags ?? doc?.toObject?.().flags ?? doc?.flags ?? {};
  return flags?.["azeroth-rpg"]?.[PROJECT_FLAG] ?? null;
}

/**
 * Whether the gear pack carries this release's 08 §12: every named provision, and every one of the
 * twenty-five consumables at a rarity other than its old Common.
 *
 * @param {{byIdentifier?: Map<string, object>}|null} table  `walk.mjs#packSystems`
 * @returns {boolean}
 */
export function gearPackCarriesQuality(table) {
  const get = id => table?.byIdentifier?.get?.(id) ?? null;
  if (!NEW_PROVISIONS.every(id => get(id))) return false;
  // Step 5's descriptors (D-2552): a pack parsed before them would leave every held drink at the default.
  if (!Object.entries(DESCRIPTOR_PROBES).every(([id, key]) => !descriptorEmpty(key, get(id)?.use?.[key]))) return false;
  // Step 7's Devices (Phase 10): a pack parsed before them would leave every held Device with no Use.
  if (get(DEVICE_PROBE)?.use?.kind !== DEVICE_KIND || !get(DEVICE_PROBE)?.use?.device) return false;
  if (get(DEVICE_PROBE_WARD)?.use?.kind !== DEVICE_KIND || !get(DEVICE_PROBE_WARD)?.use?.device?.ward) return false;
  if (get(DEVICE_PROBE_GUARD)?.use?.kind !== DEVICE_KIND || !get(DEVICE_PROBE_GUARD)?.use?.device?.guards) return false;
  if (!(Number(get(DEVICE_PROBE_DUMMY)?.use?.device?.draws?.rounds) > 0)) return false;
  return Object.entries(OLD_CONSUMABLES).every(([id, old]) => {
    const system = get(id);
    return Boolean(system) && system.rarity !== old.rarity;
  });
}

/**
 * A gear item's system as it stood before 0.19.5: the old rarity and recipe tier put back on the
 * twenty-five, for a test that compares the gear pack with an older release (as `withoutRebalance`
 * and `withoutWeaponTraining` do for their passes). Every other key and item is left as it is.
 *
 * @param {object} system
 * @returns {object}
 */
export function withoutConsumableQuality(system) {
  const old = OLD_CONSUMABLES[system?.identifier];
  if (!old) return system;
  const out = { ...system, rarity: old.rarity };
  if (system.craft && typeof system.craft === "object") out.craft = { ...system.craft, tier: old.tier };
  return out;
}

/**
 * What a stale gear pack answers (`index.mjs#migrationOutcome`).
 *
 * @param {(key: string) => string} [localize]
 * @returns {{deferred: true, reason: string}}
 */
export function consumableQualityDeferred(localize = key => game.i18n.localize(key)) {
  return { deferred: true, reason: localize("AZEROTH.Migration.ConsumableQualityPackStale") };
}

export async function migrate(log = console.log) {
  const gear = await packSystems(GEAR);
  const weapons = await packSystems(WEAPONS);
  if (!gearPackCarriesQuality(gear) || !weaponsPackCarriesShots(weapons)) return consumableQualityDeferred();
  const tally = { items: 0, kept: 0, actors: 0, projects: 0, costs: 0, uses: 0, shots: 0, devices: 0 };
  let touched = await walkWorld({
    item: doc => {
      // Step 6 (D-2553): a held shot takes its pack copy's traits and rider.
      if (doc.type === "weapon") {
        const raw = rawSystem(doc);
        const shot = buildShotUpdate(raw, weapons.byIdentifier.get(raw?.identifier) ?? null,
          doc._source?.flags?.["azeroth-rpg"] ?? doc.flags?.["azeroth-rpg"] ?? null, weapons.flagsByIdentifier?.get(raw?.identifier) ?? null);
        if (shot) {
          tally.shots++;
          log(`azeroth-rpg | ${VERSION}: ${doc.name} (${doc.id}) takes its pack copy's ${Object.keys(shot).map(k => k.replace("system.", "").replace("flags.azeroth-rpg.", "")).join(", ")}`);
        }
        return shot;
      }
      if (doc.type !== "gear") return null;
      const raw = rawSystem(doc);
      const packCopy = gear.byIdentifier.get(raw?.identifier) ?? null;
      const { update: quality, own } = consumableVerdict(raw, packCopy);
      // Step 4 (D-2550): the price at the consumable multiplier, beside the rarity and tier in one write.
      const cost = buildCostUpdate(raw, packCopy);
      if (cost) {
        tally.costs++;
        log(`azeroth-rpg | ${VERSION}: ${doc.name} (${doc.id}) costs ${cost["system.cost"]}c at the consumable multiplier, not ${raw.cost}c`);
      }
      // Step 5 (D-2552): the Use descriptors the pack copy carries, in the same write.
      const uses = buildDescriptorUpdate(raw, packCopy);
      if (uses) {
        tally.uses++;
        log(`azeroth-rpg | ${VERSION}: ${doc.name} (${doc.id}) takes its pack copy's ${Object.keys(uses).map(k => k.replace("system.", "")).join(", ")}`);
      }
      // Step 7 (Phase 10): a held Device takes its pack copy's Use, in the same write.
      const device = buildDeviceUpdate(raw, packCopy);
      if (device) {
        tally.devices++;
        log(`azeroth-rpg | ${VERSION}: ${doc.name} (${doc.id}) takes its pack copy's Device Use`);
      }
      const update = quality || cost || uses || device ? { ...(quality ?? {}), ...(cost ?? {}), ...(uses ?? {}), ...(device ?? {}) } : null;
      if (own.length) {
        tally.kept++;
        const pack = gear.byIdentifier.get(raw.identifier);
        const words = own.map(k => (k === "rarity" ? `rarity ${raw.rarity} (the book: ${pack.rarity})` : `recipe tier ${raw.craft?.tier} (the book: ${pack.craft?.tier})`));
        log(`azeroth-rpg | ${VERSION}: ${doc.name} (${doc.id}) keeps its own ${words.join(" and ")}`);
      }
      if (quality) {
        tally.items++;
        log(`azeroth-rpg | ${VERSION}: ${doc.name} takes its pack copy's ${Object.keys(quality).map(k => k.replace("system.", "")).join(", ")}`);
      }
      return update;
    },
    actor: doc => {
      const plan = planProjects(storedProjects(doc));
      if (!plan) return null;
      tally.actors++;
      tally.projects += plan.moved.length;
      for (const m of plan.moved) log(`azeroth-rpg | ${VERSION}: ${doc.name}'s project ${m.name || m.id} runs to SL ${m.to}, not ${m.from}`);
      return { [`flags.azeroth-rpg.${PROJECT_FLAG}`]: plan.list };
    }
  }, log);
  log(`azeroth-rpg | ${VERSION}: ${tally.items} consumable(s) restamped, ${tally.kept} kept a GM's own value, ${tally.costs} price(s) moved to the consumable multiplier, ${tally.uses} Use descriptor set(s) restamped, ${tally.shots} shot(s) restamped, ${tally.devices} Device Use(s) restamped, ${tally.projects} project(s) on ${tally.actors} actor(s) lowered`);
  const { repairRulesJournals } = await import("../applications/rules-journals.mjs");
  const journals = await repairRulesJournals(log);
  touched += journals?.pages ?? 0;
  return touched;
}
