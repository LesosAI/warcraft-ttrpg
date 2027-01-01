/**
 * What a consumable does when it is used (08 §12, §13; 2026-09-06). Pure,
 * no Foundry imports (CLAUDE.md §3).
 *
 * 08 prints every one of these as a table row and a paragraph, and the gear
 * parser carries both into the pack: a `**Effect.**` run on a draught, an
 * elixir, a dressing and a poison; `**Applies.**` and `**Goes on.**` on a
 * stone or an oil. The descriptor here is what pressing **Use** does, READ
 * OFF THOSE RUNS ONLY WHERE THE WORDS ARE UNAMBIGUOUS - D-647's rule for a
 * creature's ability and D-657's for a spell. Where they are not, the row
 * carries a `note` and the table decides; `kind: "none"` is a thing with no
 * Use button at all.
 *
 * Three shapes, because 08 gives three:
 *
 * - **Drunk or applied to a body** (§12's restoratives, elixirs, utility
 *   draughts and dressings): the numbers land on the user, and what lasts
 *   is an Active Effect for the stated time.
 * - **Laid on a thing** (§13's stones and oils, §12's poisons): *a stone or
 *   an oil grants what a section 6 affix would, for one fight... nothing
 *   about the item changes, and when the hour is up it is what it was.* So
 *   the item is never rewritten: the coating is a flag the weapon's derived
 *   data reads, and the Use asks which item it goes on.
 * - **Thrown** (§13's explosives): damage in a radius with a Reflex Test
 *   where one is named, which is the ability card's own shape.
 */

// 08 §12's tick poisons (O-114, D-770): *N damage a turn for M turns*.
import { readPoisonTick } from "./ticks.mjs";
// An unarmed strike is never coated (the San'layn and Sovereign plan, C15; D-1162).
import { isUnarmed } from "./unarmed.mjs";
import { isTwoHanded } from "./worn.mjs";
import { DRINK_BENEFITS } from "./provision-benefits.mjs";
import { DISEASES, REMEDIES, diseaseByName, readCarried } from "./afflictions.mjs";
import { cleanRider, readRider } from "./provision-riders.mjs";
import { cleanCleanse, readCleanse } from "./cleanse.mjs";
import { cleanBoon, cleanImmune, cleanSees, readBoon, readImmune, readSees } from "./consumable-boons.mjs";
import { DEVICE_KIND, cleanDevice, readDevice } from "./gear-devices.mjs";

/** The Resilience Tests a rider may name (05's three; `config.mjs#AZEROTH.resiliences`, held by a test). */
const RESILIENCES = Object.freeze(["body", "reflex", "spirit"]);

/**
 * The shelves 08 gives a Use to. A tool, a device and a written thing are
 * used at the table and not by a button: a device's Boon is claimed on a roll
 * (D2 SS12 forbids automating the table's call). SS20's gear is the Epic
 * consumables, which are drunk like any other.
 *
 * **A MEAL IS NOT A USE, AND IT IS NOT NOTHING** (D-733, superseding this
 * comment's *a meal grants nothing the chapter states*). 08 SS12's food and
 * drink is spent at a Short Rest rather than by a button - food for the
 * Health, drink for the Mana - so the shelf still takes no Use, and what a row
 * IS lives on `GearData.provision` through `rules/provisions.mjs`.
 */
export const USABLE_SHELVES = Object.freeze([
  /· Restoratives$/, /· Elixirs$/, /· Utility draughts$/, /· Poisons$/,
  // The goods an enchanter makes and the gear made for one march (0.23.0), both used up by one Use.
  /· Enchanted goods$/, /· Field gear$/,
  /· Bandages and dressings$/, /· Explosives$/, /· Stones and oils$/, /^20\b/,
  // 14's Manuals: five of them say **Grants.** N XP toward one skill and not
  // one could be used, so the experience a book gives had to be typed in by
  // hand (the lead, 2026-09-07). A book is read at the table rather than in a
  // turn, so it takes no action rung.
  /· Manuals$/,
  // D12 §4: the nine remedies, each ending one disease.
  /· Remedies$/
]);

/** Whether a catalogue shelf carries things a button uses. */
export function usableShelf(section) {
  return USABLE_SHELVES.some(re => re.test(String(section ?? "")));
}

/** The kinds a Use can take. `none` is the absence. */
export const CONSUMABLE_KINDS = Object.freeze([
  "none", "restore", "elixir", "draught", "dressing", "poison", "coating", "explosive",
  // A book read rather than drunk: using it grants what its **Grants.** run says.
  "grant",
  // 08 §12's Remedies: ends the one disease it names (D12 §4).
  "remedy",
  // Approved special designs/provisions use their own authoritative workflow, not a draught.
  "special",
  // 08 §12's Cooked food (D-1919, D-1922): eaten, and its eater is Well Fed (`use.wellFed`).
  "meal",
  // A recipe read once, and known (08 §18's *Recipes*; `rules/learned-recipes.mjs`).
  "recipe",
  // 08 §13's attack and area Devices (Phase 10): `use.device`, read by `rules/gear-devices.mjs`.
  DEVICE_KIND
]);

/** What a coating may be laid on, as 08 §13's *Goes on* column names it. */
export const GOES_ON = Object.freeze(["weapon", "melee", "twoHanded", "ammunition", "shield", "armor", "ranged"]);

/**
 * **WHAT A BLAST'S ARMOR POINTS TAKE OFF** (06 §4; D-2553, O-680): the Body's Armor Points, up to the
 * damage, where the card records a blast that does not ignore them; nothing where the card records no
 * blast (one written before the record) or the blast ignores them (08 §13's Arcane Bomb).
 *
 * @param {{ignoresArmor?: boolean}|null} blast  the card's `blast` record
 * @param {number} ap      the target's Body Armor Points
 * @param {number} damage  what the row would land
 * @returns {number}
 */
export function blastArmorTaken(blast, ap, damage) {
  if (!blast || typeof blast !== "object" || blast.ignoresArmor === true) return 0;
  const points = Math.max(0, Math.trunc(Number(ap)) || 0);
  return Math.min(points, Math.max(0, Math.trunc(Number(damage)) || 0));
}

/** The states a drink puts its drinker in (D-2553). */
export const USE_STATES = Object.freeze(["invisible", "petrified"]);

/**
 * The state one Effect run names, or null. Read strictly: 08 §12's Lesser Invisibility Potion
 * (*Invisible for two rounds, as the spell, until you attack or cast*) and Potion of
 * Petrification (*You cannot be harmed, move or act for one minute*).
 *
 * @param {string} effect
 * @returns {string|null}
 */
export function readUseState(effect) {
  const text = String(effect ?? "").replace(/\*/g, "").trim();
  if (/^Invisible for (?:\d+|a|one|two|three|four|five|six|ten) rounds?, as the spell, until you attack or cast\.?$/i.test(text)) return "invisible";
  if (/^You cannot be harmed, move or act for (?:\d+|a|an|one|two|three|four|five|six|ten) (?:round|minute|hour)s?\.?$/i.test(text)) return "petrified";
  return null;
}

/**
 * The Test one eaten food asks at the Short Rest that eats it (D-2553), read off the item before
 * the rest spends it, or null. The poison it lays is named for the food and carries its recipe tier.
 */
export function eatenTestOf(item) {
  const e = item?.system?.use?.eaten;
  if (!e || typeof e !== "object" || !RESILIENCES.includes(e.resilience) || typeof e.carried !== "string" || !e.carried) return null;
  const tier = item.system?.craft?.tier;
  return {
    resilience: e.resilience, dc: Number.isInteger(e.dc) ? e.dc : null, carried: e.carried,
    name: String(item.name ?? ""), key: String(item.system?.identifier || item.name || "").toLowerCase(),
    tier: Number.isInteger(tier) && tier > 0 ? tier : null
  };
}

/**
 * A food's Test when it is eaten (08 §12's Scorpid Surprise: *Body Resilience DC 12 or **Poisoned
 * 1***; D-2553), or null. What a failure lays is carried, as 08 §12 says a poison is.
 */
export function readEaten(effect) {
  const m = /^(Body|Reflex|Spirit) Resilience DC (\d+) or \*\*([A-Za-z]+ \d+)\*\*\.?$/.exec(String(effect ?? "").trim());
  return m ? { resilience: m[1].toLowerCase(), dc: Number(m[2]), carried: m[3] } : null;
}

/** The descriptor with nothing set. */
export function emptyUse() {
  return {
    kind: "none",
    action: null,
    target: "self",
    appliesTo: null,
    heal: { health: null, mana: null, fatigue: null },
    ends: [],
    statuses: [],
    changes: [],
    trait: null,
    rating: null,
    damage: { amount: null, type: null },
    resist: null,
    area: "",
    duration: { value: null, units: null },
    perRest: null,
    // 14's Manuals: the experience a book grants when it is read.
    xp: null,
    // D12: the disease a remedy ends (a DISEASES key), and what a poison
    // leaves carried on the target (`readCarried`'s descriptor).
    cures: null,
    carried: null,
    // **THE PROFESSIONS' CATALOGUE** (D-1919, D-1945, O-665): a Cooked food makes its eater
    // Well Fed (D-1922); Troll's Blood and Mageblood restore at the start of each of the
    // drinker's turns (`regen`, until the span ends); a Rage potion gives a user of Rage its
    // Rage (`gain`).
    wellFed: false,
    regen: { health: null, mana: null },
    gain: { pool: null, amount: null },
    // **AN EPIC PROVISION'S RIDER** (08 §12; D-2551): the special-food benefit its Effect run
    // states beyond Well Fed, as parts in `rules/provision-riders.mjs`' vocabulary, laid by the
    // Short Rest's one door. Empty on everything else.
    rider: [],
    // **A DRINK'S LASTING BOON, REFUSAL AND SIGHT** (08 §12; D-2552, `rules/consumable-boons.mjs`):
    // *a Boon on Perception Tests to find demons within 120 feet*, *and take no more* after an *End
    // **X***, and *see the invisible*. Empty on everything else.
    immune: [],
    sees: null,
    boon: null,
    // **THE LAST NAMED USES** (08 §12 and §13, 14's Manuals; D-2553): a state the drinker is put in
    // (`invisible`, `petrified`), what a draught ends (`rules/cleanse.mjs`), a blast that ignores
    // Armor Points, how far a wound-up sheep runs before it goes off, a food's Test when it is eaten
    // at a Short Rest, and a manual's XP going toward one skill. Empty on everything else.
    state: null,
    cleanse: null,
    ignoresArmor: false,
    runs: null,
    eaten: null,
    toward: null,
    // **08 §13's ATTACK AND AREA DEVICES** (Phase 10): what a ray, a cone, the Mortar, the Salt Shaker or
    // the Bomb Dispenser does, in `rules/gear-devices.mjs`' vocabulary. Null on everything else.
    device: null,
    note: ""
  };
}

const num = v => {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? n : null;
};
const oneOf = (v, keys) => (typeof v === "string" && keys.includes(v) ? v : null);

/**
 * One nested object cleaned KEY BY KEY: each key the source holds, through its own reader, and
 * no other (CLAUDE.md §15, at every depth). A non-object becomes every key at its reader's empty
 * value, as the whole-object guards always made it.
 */
function nested(raw, readers) {
  const out = {};
  if (!raw || typeof raw !== "object") {
    for (const [key, read] of Object.entries(readers)) out[key] = read(undefined);
    return out;
  }
  for (const [key, read] of Object.entries(readers)) if (key in raw) out[key] = read(raw[key]);
  return out;
}

/**
 * `readCarried`'s descriptor made valid, only the keys that are there at every
 * depth (D-671). A non-object is no descriptor at all.
 */
export function cleanCarried(raw) {
  if (!raw || typeof raw !== "object") return null;
  const out = {};
  const has = key => key in raw;
  if (has("carried")) out.carried = raw.carried !== false;
  if (has("damage")) out.damage = num(raw.damage) ?? 0;
  if (has("fatigue")) out.fatigue = num(raw.fatigue) ?? 0;
  if (has("statuses")) out.statuses = Array.isArray(raw.statuses) ? raw.statuses.filter(x => typeof x === "string" && x) : [];
  if (has("value")) out.value = num(raw.value) ?? 0;
  if (has("firstTestBane")) out.firstTestBane = oneOf(raw.firstTestBane, ["attack", "casting"]);
  if (has("healingFactor")) out.healingFactor = Number.isFinite(Number(raw.healingFactor)) && raw.healingFactor !== null ? Number(raw.healingFactor) : null;
  if (has("beats")) out.beats = Array.isArray(raw.beats) ? raw.beats.filter(b => b === "turn" || b === "hour") : [];
  if (has("reason")) out.reason = typeof raw.reason === "string" && raw.reason ? raw.reason : null;
  return out;
}

/**
 * A stored descriptor made valid: a value outside its vocabulary is nulled
 * rather than refusing the document. Runs in `migrateData`, before a
 * `choices` can refuse the item at load (CLAUDE.md §15).
 *
 * **ONLY THE KEYS THAT ARE THERE**, because core runs `migrateData` over
 * PARTIAL update data too: rebuilding the object would write a null over
 * every field the update did not name (D-671).
 */
export function cleanUse(raw, { conditions = [], schools = [], resiliences = [], actions = [] } = {}) {
  if (!raw || typeof raw !== "object") return emptyUse();
  const out = {};
  const has = key => key in raw;
  if (has("kind")) out.kind = oneOf(raw.kind, CONSUMABLE_KINDS) ?? "none";
  if (has("action")) out.action = oneOf(raw.action, actions);
  if (has("target")) out.target = oneOf(raw.target, ["self", "creature", "item", "area"]) ?? "self";
  if (has("appliesTo")) out.appliesTo = oneOf(raw.appliesTo, GOES_ON);
  // **EVERY NESTED OBJECT IS CLEANED KEY BY KEY TOO** (CLAUDE.md §15, the recursive rule; the
  // professions review's minor 8): `migrateData` runs over a partial update, and
  // `update({"system.use.regen.health": 3})` arrives here as `{regen: {health: 3}}`. Rebuilt whole,
  // that wrote `mana: null` over the stored Mana; cleaned key by key it writes only the Health.
  if (has("heal")) out.heal = nested(raw.heal, { health: num, mana: num, fatigue: num });
  const ids = list => (Array.isArray(list) ? list.filter(id => !conditions.length || conditions.includes(id)) : []);
  if (has("ends")) out.ends = ids(raw.ends);
  if (has("statuses")) out.statuses = ids(raw.statuses);
  if (has("changes")) {
    out.changes = (Array.isArray(raw.changes) ? raw.changes : [])
      .filter(c => c && typeof c.key === "string" && c.key)
      .map(c => ({
        key: c.key,
        type: typeof c.type === "string" && c.type ? c.type : "add",
        value: String(c.value ?? ""),
        phase: oneOf(c.phase, ["initial", "final"]) ?? phaseFor(c.key)
      }));
  }
  if (has("trait")) out.trait = typeof raw.trait === "string" && raw.trait ? raw.trait : null;
  if (has("rating")) out.rating = num(raw.rating);
  if (has("grants")) out.grants = Array.isArray(raw.grants) ? raw.grants.filter(g => typeof g === "string" && g) : [];
  if (has("damage")) out.damage = nested(raw.damage, { amount: num, type: v => oneOf(v, ["physical", ...schools]) });
  if (has("resist")) {
    // A Resilience outside the vocabulary refuses the whole descriptor, as it always did; a partial
    // write that names only the DC keeps the stored Resilience.
    const r = raw.resist;
    out.resist = !r || typeof r !== "object" || ("resilience" in r && !oneOf(r.resilience, resiliences))
      ? null
      : nested(r, { resilience: v => oneOf(v, resiliences), dc: num });
  }
  if (has("area")) out.area = typeof raw.area === "string" ? raw.area : "";
  if (has("duration")) {
    // `shortRest` and `longRest` name the rest that ends it (D-1962, `rules/rest-ends.mjs`).
    out.duration = nested(raw.duration, { value: num, units: v => oneOf(v, ["rounds", "turns", "minutes", "hours", "days", "shortRest", "longRest"]) });
  }
  if (has("perRest")) out.perRest = oneOf(raw.perRest, ["short", "long"]);
  if (has("xp")) out.xp = num(raw.xp);
  if (has("cures")) out.cures = typeof raw.cures === "string" && DISEASES[raw.cures] ? raw.cures : null;
  if (has("carried")) out.carried = cleanCarried(raw.carried);
  if (has("wellFed")) out.wellFed = raw.wellFed === true;
  if (has("regen")) out.regen = nested(raw.regen, { health: num, mana: num });
  if (has("gain")) out.gain = nested(raw.gain, { pool: v => (typeof v === "string" && v ? v : null), amount: num });
  // A part with an unknown kind is dropped, and every part is cleaned only where its keys are (D-2551).
  if (has("rider")) out.rider = cleanRider(raw.rider, { schools, resiliences });
  // D-2552: each key only where present, and the Boon's own keys one by one (`cleanBoon`).
  if (has("immune")) out.immune = cleanImmune(raw.immune, conditions);
  if (has("sees")) out.sees = cleanSees(raw.sees);
  if (has("boon")) out.boon = cleanBoon(raw.boon);
  // D-2553: each key only where present, and the nested two key by key.
  if (has("state")) out.state = oneOf(raw.state, USE_STATES);
  if (has("cleanse")) out.cleanse = cleanCleanse(raw.cleanse);
  if (has("ignoresArmor")) out.ignoresArmor = raw.ignoresArmor === true;
  if (has("runs")) out.runs = num(raw.runs);
  if (has("eaten")) {
    const e = raw.eaten;
    out.eaten = !e || typeof e !== "object" ? null : nested(e, {
      resilience: v => oneOf(v, resiliences.length ? resiliences : RESILIENCES), dc: num,
      carried: v => (typeof v === "string" && v ? v : null)
    });
  }
  if (has("toward")) out.toward = oneOf(raw.toward, ["skill"]);
  // Phase 10: the device's own keys, one by one at every depth (`gear-devices.mjs#cleanDevice`).
  if (has("device")) out.device = cleanDevice(raw.device, { conditions });
  if (has("note")) out.note = typeof raw.note === "string" ? raw.note : "";
  return out;
}

/**
 * WHICH PHASE A CHANGE BELONGS IN (CLAUDE.md §6). A stored base moves in
 * `initial`, before the actor works anything out from it: an elixir's +2
 * Strength has to raise the modifier and everything the modifier feeds, and
 * a `final` change to `abilities.str.value` lands after `prepareDerivedData`
 * and moves nothing at all (the elixir test, 2026-09-06). A number the
 * actor DERIVES - Speed, Armor Points, Defense, a Ward - is only there in
 * `final`, so a change to one must wait for it.
 */
export function phaseFor(key) {
  return /^system\.abilities\.[a-z]+\.value$/.test(String(key ?? "")) ? "initial" : "final";
}

/**
 * HOW LONG A POISON LASTS, IN ROUNDS (08 §12, D-719).
 *
 * *It lasts for one minute and lands on every hit the weapon makes in that
 * time.* 05 §10 makes a round *roughly six seconds*, so a minute is ten of
 * them; the number is derived from the chapter rather than typed beside it,
 * and `consumables.test.mjs` reads both sentences back off 08 and 05.
 */
export const ROUND_SECONDS = 6;
export const POISON_ROUNDS = 60 / ROUND_SECONDS;

/**
 * WHEN A COATING COMES OFF (08 §12, §13).
 *
 * **A poison no longer leaves with the blow** (D-719, superseding D-670's
 * *leaves with the blow* in part): 08 §12 says it *lasts for one minute and
 * lands on every hit the weapon makes in that time*, so the clock is the only
 * thing that takes it off. A stone or an oil *lasts an hour*, which is a Short
 * Rest (05: one hour, uninterrupted). Everything else is the bearer's to wipe
 * off by hand, which is the door the sheet gives.
 *
 * **OUT OF A FIGHT IS STILL NOT ON THE BLOW.** A blade coated before initiative
 * carries a `laid` stamp with no fight in it, and the sentence does not change
 * for it: it lands on every hit, the hand and both rests take it off, and
 * `coatingStartsIn` hands it the clock the moment a fight begins. Reading the
 * absent fight as *leaves with the blow* would put D-670 back for exactly the
 * blade a Rogue prepares before the door opens.
 *
 * **A coating laid before D-719 carries no `laid` stamp at all** and keeps the
 * old behaviour, because it was applied under the old sentence and a world that
 * has not had a rest since would otherwise find a poison that never comes off.
 */
export function endsOnHit(coating) {
  return coating?.kind === "poison" && !coating.laid;
}

/**
 * Whether this coating is waiting for a fight to start counting (08 §12, D-719).
 *
 * A blade coated out of a fight has no round to count from, so it used to last
 * the whole session: `coatingExpired` cannot judge it and `endsOnHit` will not
 * take it off. `AzerothCombat#_fightStart` asks this and stamps the fight it
 * has just entered, so the minute runs from the first round the poison is
 * carried into rather than from nothing at all.
 *
 * **A STAMP NAMING A FIGHT THAT IS NO LONGER RUNNING IS THE SAME ABSENCE**
 * (the final review, 2026-09-13). `coatingExpired` judges nothing whose
 * `combatId` is not the fight asking, so a poison whose own fight has been
 * deleted, or reset to round 0, would count against a clock nobody is turning
 * — every hit in every later fight, until a rest. `_leaveFight` takes such a
 * coating off when the fight ends and this is the net under it: the caller
 * passes whether the NAMED fight is still live, and a dead one restarts the
 * minute in the fight now beginning.
 *
 * Only a poison counts rounds — a stone or an oil is judged by the rest — and a
 * coating with no stamp is pre-D-719 and is left where it is.
 *
 * @param {object|null} coating
 * @param {{laidFightLive?: boolean}} [now]  whether the fight `laid.combatId`
 *   names still exists and has started. Defaults to `true`, which is the
 *   conservative reading: a caller that does not know only restarts a coating
 *   naming no fight at all, exactly as this did before.
 */
export function coatingStartsIn(coating, { laidFightLive = true } = {}) {
  if (coating?.kind !== "poison" || !coating.laid) return false;
  return !coating.laid.combatId || !laidFightLive;
}

/**
 * Whether this coating's minute belongs to the fight that is ending
 * (08 §12, D-719; the final review, 2026-09-13).
 *
 * **THE MINUTE DOES NOT OUTLIVE THE FIGHT IT WAS USED IN** (the orchestrator's
 * ruling, for the lead to overturn). 08 §12 gives a poison one minute and this
 * system counts minutes in a fight's rounds and in nothing else; a poison laid
 * at round 3 of one fight and never expired there is a poison that lands on
 * every hit of the next fight, and the one after, until somebody rests. The
 * fiction agrees: the minute ran out while the party walked to the next room.
 *
 * Only a poison. A stone or an oil *lasts an hour* (08 §13), which is a rest
 * and not a fight, so one laid during the fight survives it.
 *
 * @param {object|null} coating
 * @param {string|null} combatId  the fight that is ending
 */
export function coatingEndsWithFight(coating, combatId) {
  return coating?.kind === "poison" && Boolean(combatId) && coating.laid?.combatId === combatId;
}

/**
 * Whether a coating's minute is up (08 §12, D-719).
 *
 * The clock is the FIGHT's rounds, because that is the only clock this system
 * counts. A poison laid outside a fight has no round to count from until one
 * begins (`coatingStartsIn` above); a poison laid in ANOTHER fight is not
 * judged by this one's round number, which would otherwise expire it on round 1.
 *
 * @param {object|null} coating
 * @param {{combatId?: string|null, round?: number|null}} now
 */
export function coatingExpired(coating, { combatId = null, round = null } = {}) {
  const laid = coating?.laid ?? null;
  if (!laid?.combatId || !combatId || laid.combatId !== combatId) return false;
  const rounds = Math.max(1, Math.trunc(Number(coating.rounds)) || POISON_ROUNDS);
  const from = Number(laid.round);
  const now = Number(round);
  if (!Number.isFinite(from) || !Number.isFinite(now)) return false;
  return now - from >= rounds;
}

/** Whether a rest of this length ends what is on the blade. */
export function endsOnRest(coating, kind = "short") {
  if (!coating) return false;
  return kind === "long" || kind === "short";
}

/**
 * What a coating puts on the card when the blow lands: the thing's name,
 * its own words, and the condition it lays where it names one. The card
 * already draws this shape for 08 §5's Effect traits (D-662), so a poison
 * arrives beside them rather than inventing a second place to look.
 *
 * **ENVENOM RIDES IT** (04, D-711 phase 2): *a poison you apply deals 1 more
 * damage per rank*, and the rank was stamped on the coating when it was laid,
 * so a Rogue who took the talent after coating the blade does not benefit from
 * it retroactively. The poison's OWN damage is 08's `rating` and reaches the
 * weapon through `WeaponData#prepareDerivedData` (D-670); this is the talent's
 * point on top, and it is only added where the poison deals damage at all -
 * *1 more* is not *1*.
 *
 * @returns {{name: string, text: string, condition: {id: string}|null,
 *            extraDamage: number}|null}
 */
export function coatingFired(coating, { success = false } = {}) {
  if (!coating || !success) return null;
  // **A POISON THAT TAKES HOLD IS CARRIED UNTIL IT IS CURED** (D12): a coating stamped with
  // `carried` (and its `key`) hands the card an `afflict` descriptor instead of a tick or a
  // condition button - the carrier lays the statuses itself. A coating laid before D12 has
  // none and keeps the old behaviour.
  const carried = coating.kind === "poison" && coating.carried && typeof coating.carried === "object" && coating.carried.carried === true
    ? coating.carried : null;
  if (!coating.statuses?.length && !coating.text && !carried) return null;
  const envenom = coating.kind === "poison" && (Number(coating.rating) || 0) > 0
    ? Math.max(0, Math.trunc(Number(coating.envenom)) || 0)
    : 0;
  // **A TICK POISON CARRIES ITS TICK AND ITS TEST TO THE CARD** (08 §12, O-114;
  // D-770): the target's Resilience Test is a button there, and a failure lays
  // the ticks. A blade coated before D-770 carries no stamp, so the tick is
  // read off the coating's own words.
  const tick = !carried && coating.kind === "poison" && coating.resist?.resilience
    ? (coating.tick ?? readPoisonTick(coating.text ?? ""))
    : null;
  return {
    name: coating.name ?? "",
    text: coating.text ?? "",
    condition: !carried && coating.statuses?.length ? { id: coating.statuses[0], value: null } : null,
    extraDamage: envenom,
    ...(carried ? { afflict: {
      key: coating.key ?? null, name: coating.name ?? "", carried,
      dc: coating.resist?.dc ?? null, resilience: coating.resist?.resilience ?? null,
      // The coating's recipe tier, stamped as it was laid (D-2553), for 08 §12's Strong antivenom.
      ...(Number.isInteger(coating.tier) && coating.tier > 0 ? { tier: coating.tier } : {})
    } } : {}),
    ...(tick ? { tick, resist: { resilience: coating.resist.resilience, dc: coating.resist.dc ?? null } } : {})
  };
}

/**
 * **THE TICK A POISON LAYS AFTER A FAILED TEST** (08 §12, O-114; D-770):
 * *Body Resilience DC 13 or 2 damage a turn for 3 turns*, read off the Use's own
 * note - the run after the Test, which `seedUse` keeps where the failure names
 * no condition. Null for anything else: a poison with no Test, a condition
 * poison, a stone or an oil.
 *
 * @param {object|null} use  an item's `system.use`
 * @returns {object|null}  `rules/ticks.mjs`'s stored shape
 */
export function poisonTick(use) {
  if (use?.kind !== "poison" || !use?.resist?.resilience) return null;
  return readPoisonTick(use.note ?? "");
}

/** Whether a thing has a Use at all. */
export function hasUse(use) {
  return Boolean(use) && use.kind !== "none";
}

/** Exact chapter identity repairs the old no-Use stamp in derived data only. */
export function compatibleGearUse(system) {
  const old=system?.use;
  if(Object.hasOwn(DRINK_BENEFITS,system?.identifier??"")&&system.source?.document==="08-EQUIPMENT"
    &&system.source.section==="12 · Consumables · Food and drink"&&(!old?.kind||old.kind==="none"))
    return {...emptyUse(),kind:"special",action:"half",target:"self",note:system.identifier};
  if(system?.identifier==="healers-kit-10-uses"&&system.source?.document==="08-EQUIPMENT"
    &&system.source.section==="11 · Adventuring gear · Trade kits"&&(!old?.kind||old.kind==="none"))
    return {...emptyUse(),kind:"special",action:"half",target:"creature",note:"Healer's kit"};
  // 04's Hoarded Soul (the Demon Hunter plan's Phase 5): a Crystalized Soul is used *as a free action*, through the
  // talent's own door (`effects/demon-hunter-talents.mjs#useCrystalizedSoul`); 08 prints it with no Use of its own.
  if(system?.identifier==="crystalized-soul"&&system.source?.document==="08-EQUIPMENT"&&(!old?.kind||old.kind==="none"))
    return {...emptyUse(),kind:"special",action:null,target:"self",note:"Crystalized Soul"};
  if(system?.identifier==="sappers-satchel"&&system.source?.document==="08-EQUIPMENT"
    &&system.source.section==="13 · Ordnance and devices · Explosives"&&old?.kind==="explosive"&&old.action==="half")return {...old,action:"full"};
  if(old?.kind && old.kind!=="none")return old;
  if(!["repair-kit-mechanical","rocket-boots","target-dummy","spring-loaded-grapple"].includes(system?.identifier)||system?.source?.document!=="08-EQUIPMENT"
    ||system.source.section!=="13 · Ordnance and devices · Devices")return old;
  return {...emptyUse(),kind:"special",action:null,target:"self",note:({"rocket-boots":"Rocket boots","target-dummy":"Target dummy","spring-loaded-grapple":"Spring-loaded grapple"})[system.identifier]??"Repair kit, mechanical"};
}

/**
 * MARKING ONE OFF (D-733). The one rule for spending a single item, shared by
 * the **Use** button and by the food and drink a Short Rest eats.
 *
 * `held` is the item's `system.quantity`. A **null** quantity is 08's
 * unlimited - a weapon carries one and `useGear` must not write to it - so
 * nothing is returned and nothing is written. One or fewer is the last, and
 * the item goes; anything else counts down.
 *
 * It returns the WRITE rather than performing it, so it stays pure and the two
 * callers do their own `item.delete()` or `item.update()`.
 *
 * @param {number|null|undefined} held
 * @returns {{delete: true}|{quantity: number}|null}
 */
export function spendOne(held) {
  if (held === null || held === undefined) return null;
  const n = Math.trunc(Number(held));
  // A quantity that cannot be read is not a count: there is no countable one
  // left, so the thing goes rather than being written a NaN the schema refuses.
  if (!Number.isFinite(n)) return { delete: true };
  return n <= 1 ? { delete: true } : { quantity: n - 1 };
}

/**
 * WHAT APPLYING THIS COSTS (08 §12, 02 §7, 04; the lead's item 27).
 *
 * 08 §12 applies a poison *as a Half-Action*, and two things say otherwise:
 *
 * - **Deft Hands** (04) freed it once; the class talent audit (D-1880) moved it
 *   to the DC, and the Rogue rework (D-2579) retired it for Master Poisoner.
 * - **Poisoner** (02 §7, the Rogue at level 14): *apply a poison as part of an
 *   attack rather than as a Half-Action.*
 *
 * Both were prose on the sheet and neither reached the door, so a Rogue who
 * had bought either still paid half a turn for the coating.
 *
 * - **Coated Blades** (04, the Ranger's Survival; D-773): *You may apply a poison
 *   you carry without spending an action* - at any moment.
 *
 * It touches **a poison only**: none of the three mentions a stone, an oil or a
 * draught, and 08 §13's hour-long coatings keep their Half-Action.
 *
 * @param {object|null} use
 * @param {{poisoner?: boolean, coatedBlades?: boolean}} [held]
 * @returns {string|null} the action rung, or null for free
 */
export function coatingAction(use, { poisoner = false, coatedBlades = false } = {}) {
  const action = use?.action ?? null;
  if (use?.kind !== "poison") return action;
  // Deft Hands no longer makes the application free (the class talent audit, D-1880),
  // and the Rogue rework retired it (D-2579); 02's Poisoner frees it.
  return poisoner === true || coatedBlades === true ? null : action;
}

/**
 * **04's ENVENOM** (*1 more damage per rank, to no more than your tier*; R1, D-1880):
 * the points a poison laid now adds on the blow it lands on.
 *
 * @param {number} rank
 * @param {number} tier
 * @returns {number}
 */
export function envenomFor(rank = 0, tier = 1) {
  const r = Math.max(0, Math.trunc(Number(rank)) || 0);
  return Math.min(r, Math.max(1, Math.trunc(Number(tier)) || 1));
}

/**
 * **02's POISONER: TWO POISONS ON ONE WEAPON** (*a weapon you poison may carry two poisons
 * at once. Each lands on every hit*; the audit, D-1880): the coating a new one leaves. A
 * Poisoner laying a poison on a weapon that already carries a DIFFERENT poison keeps the
 * one it carries beside it (`also`, one level only); anything else replaces it, as 08 §12
 * always has. A stone or an oil never pairs.
 *
 * @param {object|null} prior  the coating the weapon carries
 * @param {object} next        the coating being laid
 * @param {{poisoner?: boolean}} o
 * @returns {object}
 */
export function coatingWith(prior, next, { poisoner = false } = {}) {
  if (!next) return prior ?? null;
  const { also: _dropped, ...kept } = prior ?? {};
  if (poisoner !== true || prior?.kind !== "poison" || next?.kind !== "poison" || !prior?.name || prior.name === next.name) return { ...next };
  return { ...next, also: kept };
}

/**
 * Every coating a weapon carries, the first and the Poisoner's second (`also`): the
 * list the hit fires and the sheet names. Empty for none.
 *
 * @param {object|null} coating
 * @returns {object[]}
 */
export function coatingsOf(coating) {
  if (!coating) return [];
  const { also, ...first } = coating;
  return also && typeof also === "object" ? [first, also] : [first];
}

/** The coatings' names as a row shows them: *Crippling poison + Deadly poison*, or null. */
export function coatingName(coating) {
  const names = coatingsOf(coating).map(c => c?.name).filter(Boolean);
  return names.length ? names.join(" + ") : null;
}

/**
 * **WHAT IS LEFT ON A WEAPON WHEN ITS COATINGS ARE JUDGED** (08 §12's minute, D-719,
 * with 02's Poisoner's second poison): the one whose judgement holds comes off, the
 * other stays. `gone(c)` answers whether one coating is over.
 *
 * @param {object|null} coating
 * @param {(c: object) => boolean} gone
 * @returns {{kept: object|null, ended: object[], changed: boolean}}
 */
export function coatingAfter(coating, gone) {
  const list = coatingsOf(coating);
  const ended = list.filter(c => gone(c) === true);
  if (!ended.length) return { kept: coating ?? null, ended: [], changed: false };
  const left = list.filter(c => !ended.includes(c));
  return { kept: left.length ? { ...left[0] } : null, ended, changed: true };
}

/* -------------------------------------------- */
/*  Reading the chapter's own words              */
/* -------------------------------------------- */

/** HTML to flat text, `<strong>` kept as `**` so a condition can be found. */
export function flatten(html) {
  return String(html ?? "")
    .replace(/<\/?(strong|b)>/g, "**")
    .replace(/<\/p>\s*<p>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

/** The text after a bold lead - `**Effect.** Restore 4 Health` → `Restore 4 Health`. */
export function runAfter(text, lead) {
  const m = new RegExp(`\\*\\*${lead}\\.\\*\\*\\s*([^\\n]*)`).exec(text);
  return m ? m[1].trim() : null;
}

/** One change, in v14's shape, in the phase its key belongs to. */
function change(key, value) {
  return { key, type: "add", value: String(value), phase: phaseFor(key) };
}

const ABILITIES = Object.freeze({
  strength: "str", dexterity: "dex", constitution: "con",
  intelligence: "int", wisdom: "wis", charisma: "cha"
});

/** Every `**Condition**` a run names, as lowercase ids. */
function conditionsIn(text, known = []) {
  const out = [];
  for (const m of String(text).matchAll(/\*\*([A-Za-z][A-Za-z' ]*?)(?: (\d+))?\*\*/g)) {
    const id = m[1].trim().toLowerCase().replace(/\s+/g, "");
    if ((!known.length || known.includes(id)) && !out.includes(id)) out.push(id);
  }
  return out;
}

/** The four-condition potion has both a prevention and a removal clause. */
function freeActionPotionConditions(use, known) {
  if (!["draught", "elixir", "restore"].includes(use?.kind)) return [];
  const note = String(use.note ?? "").trim().replace(/\s+/g, " ");
  if (note !== "For ten minutes you cannot be made **Slowed**, **Entangled**, **Stunned** or **Prone**, and any of the four already on you ends.") return [];
  return conditionsIn(note, known);
}

/** Explicit removals, including the existing held Free Action Potion note. */
export function consumableEnds(use, known = []) {
  return [...new Set([...(use?.ends ?? []), ...freeActionPotionConditions(use, known)])];
}

/** Explicit timed immunity notes, including existing held Free action draughts. */
export function consumableImmunities(use, known = []) {
  if (!["draught", "elixir", "restore"].includes(use?.kind)) return [];
  if (!(use.duration?.value > 0) || !use.duration?.units) return [];
  const potion = freeActionPotionConditions(use, known);
  if (potion.length) return potion;
  // **THE STAMPED REFUSAL** (08 §12's Draught of courage, *End **Frightened**, and take no more for a
  // minute*; D-2552): the parser's `immune`, read before the note, which that draught leaves empty.
  const stamped = cleanImmune(use.immune, known);
  if (stamped.length) return stamped;
  const note = String(use.note ?? "").trim();
  const match = /^Immune to (\*\*[^*]+\*\*) for (?:a|an|one|\d+) (?:minute|hour|round|turn|day)s?\.?$/i.exec(note);
  if (!match) return [];
  return conditionsIn(match[1], known);
}

/**
 * *for ten minutes*, *for an hour*, *for a minute*, *for six hours* → a duration;
 * *until your next Short Rest* and *until your next Long Rest* → `{value: 1, units:
 * "shortRest"|"longRest"}`, a span a rest ends (D-1962, `rules/rest-ends.mjs`).
 */
export function durationIn(text) {
  const rest = /until your next (Short|Long) Rest/i.exec(String(text ?? ""));
  if (rest) return { value: 1, units: rest[1].toLowerCase() === "short" ? "shortRest" : "longRest" };
  const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, twenty: 20, thirty: 30 };
  const m = /for (\d+|a|an|one|two|three|four|five|six|ten|twenty|thirty) (minute|hour|turn|round|day)s?/i.exec(text);
  if (!m) return { value: null, units: null };
  const value = /^\d+$/.test(m[1]) ? Number(m[1]) : (WORDS[m[1].toLowerCase()] ?? null);
  return value === null ? { value: null, units: null } : { value, units: `${m[2].toLowerCase()}s` };
}

/** 08 §13's *Goes on* column, read strictly. An unknown phrase is no target at all. */
export function goesOnKey(phrase) {
  const s = String(phrase ?? "").trim().toLowerCase().replace(/\.$/, "");
  if (/^melee weapons?$/.test(s)) return "melee";
  if (/^two-handed weapons?$/.test(s)) return "twoHanded";
  if (/^a bundle of ammunition$/.test(s)) return "ammunition";
  if (/^shields?$/.test(s)) return "shield";
  if (/^one suit$/.test(s)) return "armor";
  if (/^ranged weapons?$/.test(s)) return "ranged";
  if (/^weapons?$/.test(s)) return "weapon";
  return null;
}

/** What a coating's wearer is granted, in the words 08 §13 prints, as `rules/grants.mjs#parseGrant` reads it. */
const COATING_GRANTS = Object.freeze([
  [/^\+(\d+) (Fortitude|Defense)$/, m => `+${m[1]} ${m[2]}`],
  [/^a Boon on ([A-Z][A-Za-z ]*?) Tests$/i, m => `A Boon on ${m[1]}`],
  [/^Ward (\d+) in one school, chosen when you lay it$/, m => `+${m[1]} Ward in {school}`],
  [/^\+(\d+) Spellpower in one school, chosen when you lay it$/, m => `+${m[1]} Spellpower in {school}`]
]);

/**
 * **THE *APPLIES* COLUMN, READ WHOLE** (08 §13): a Damage Rating or an Armor Point, one trait with its grade or its
 * number, and what its wearer is granted, in any pairing the chapter prints (*+1 Damage Rating and **Pierce 1***, *+1
 * Armor Point and a Boon on Stealth Tests*). `unread` is the whole run where any part of it is not read.
 *
 * @param {string} applies
 * @returns {{rating: number|null, trait: string|null, grants: string[], unread: string}}
 */
export function readApplies(applies) {
  const text = String(applies ?? "").trim().replace(/\.$/, "");
  const out = { rating: null, trait: null, grants: [], unread: "" };
  for (const part of text.split(/,? and (?=\+\d|a Boon|\*\*|Ward \d)/)) {
    const number = /^\+(\d+) (?:Damage Rating|Armor Points?)$/.exec(part);
    const trait = /^\*\*([A-Za-z' -]+?(?: \d+)?)\*\*(?:\s*\((Lesser|Greater)\))?$/.exec(part);
    const grant = COATING_GRANTS.map(([re, make]) => { const m = re.exec(part); return m ? make(m) : null; }).find(Boolean);
    if (number && out.rating === null) out.rating = Number(number[1]);
    else if (trait && out.trait === null) out.trait = trait[2] ? `${trait[1]} (${trait[2]})` : trait[1];
    else if (grant) out.grants.push(grant);
    else return { rating: null, trait: null, grants: [], unread: text };
  }
  return out;
}

/** Whether laying this asks for a school, and the grants with the school in them. */
export const coatingAsksSchool = use => (use?.grants ?? []).some(g => g.includes("{school}"));
export const coatingGrants = (use, school = null) => (use?.grants ?? [])
  .map(g => (school ? g.replace("{school}", school.charAt(0).toUpperCase() + school.slice(1)) : g)).filter(g => !g.includes("{school}"));

/**
 * Whether a coating may be laid on an item. The keys are 08 §13's own
 * column, and the item is read the way `rules/affixes.mjs#canGoOn` reads
 * one - by type, by `shield`, by a range, by the bundle's `fits`.
 */
export function goesOn(appliesTo, item) {
  if (!appliesTo || !item) return false;
  // 08 §7's Unarmed and the Sovereign's Claws are no blade to coat (C15; D-1162).
  if (isUnarmed(item)) return false;
  const sys = item.system ?? {};
  const isShield = sys.shield === true;
  const isArmor = item.type === "armor" && !isShield;
  const isWeapon = item.type === "weapon";
  const isShot = isWeapon && Array.isArray(sys.fits) && sys.fits.length > 0;
  const isRanged = isWeapon && sys.range !== null && sys.range !== undefined;
  switch (appliesTo) {
    case "weapon": return isWeapon && !isShot;
    case "melee": return isWeapon && !isRanged && !isShot;
    case "ranged": return isRanged && !isShot;
    // 08 §7's own *Two-handed weapon* table (`worn.mjs#gripOf`). It read a *Two-handed* TRAIT, which no weapon in the
    // packs carries, so the Weightstone could be laid on nothing at all until 0.23.0.
    case "twoHanded": return isWeapon && !isRanged && !isShot && isTwoHanded(item);
    case "ammunition": return isShot;
    case "shield": return isShield;
    case "armor": return isArmor;
    default: return false;
  }
}

/**
 * The descriptor a catalogue entry's own words state.
 *
 * @param {{name: string, section: string, description: string}} entry
 * @param {{conditions?: string[], schools?: string[]}} [known]
 * @returns {object} the descriptor; `kind: "none"` where nothing is readable
 */
export function seedUse({ name = "", section = "", description = "" } = {}, { conditions = [], schools = [] } = {}) {
  const use = emptyUse();
  const shelf = String(section);
  if(shelf==="12 · Consumables · Food and drink"&&Object.values(DRINK_BENEFITS).some(d=>d.name===name))
    return {...use,kind:"special",action:"half",target:"self",note:name};
  if(shelf==="11 · Adventuring gear · Trade kits"&&name==="Healer's kit (10 uses)")
    return {...use,kind:"special",action:"half",target:"creature",note:"Healer's kit"};
  // 08 §13: exactly this device is a spent repair, with no printed action time.
  if (/· Devices$/.test(shelf) && ["Repair kit, mechanical","Rocket boots","Target dummy","Spring-loaded grapple"].includes(name)) {
    // Phase 12: a Target Dummy carries its own round count (`draws`), which the placed-device door reads.
    const draws = name === "Target dummy" ? readDevice(runAfter(flatten(description), "Effect") ?? "") : null;
    return {...use, kind:"special", action:null, target:"self", ...(draws?.draws ? { device: draws } : {}), note:name};
  }
  // Phase 12: the Advanced and Masterwork Target Dummies take the same door as the Target dummy, with their rounds.
  if (/· Devices$/.test(shelf) && ["Advanced Target Dummy","Masterwork Target Dummy"].includes(name)) {
    const draws = readDevice(runAfter(flatten(description), "Effect") ?? "");
    if (draws?.draws) return {...use, kind:"special", action:null, target:"self", device: draws, note:name};
  }
  // **08 §13's ATTACK AND AREA DEVICES** (Phase 10): a Device whose Effect run `readDevice` reads whole. The
  // shelf is not on `USABLE_SHELVES` (a Device is priced as equipment, `price-bands.mjs`), so this reads
  // before that gate. A Half-Action, as 08 prints none; the Mortar's set-up is the door's.
  if (/· Devices$/.test(shelf)) {
    const device = readDevice(runAfter(flatten(description), "Effect") ?? "");
    if (device) {
      // Phase 11: a Deflector, the Cloaking Device and the Gyrofreeze are the user's own; a Recombobulator reaches a
      // creature. The Gyrofreeze answers a blow and has no Use of its own, so no action.
      // Phase 12: a Dragonling guards its user, the Repair Bot works at a rest (no Use of its own, so no action) and
      // the Remote names its door by a pick on the board.
      const self = device.dispenses || device.ward || device.invisible || device.whenStruck || device.guards || device.mends || device.works;
      const target = self ? "self" : device.area ? "area" : "creature";
      return { ...use, kind: DEVICE_KIND, action: device.whenStruck || device.mends ? null : "half", target, device, note: name };
    }
  }
  // **08 §12's COOKED FOOD MAKES ITS EATER WELL FED** (D-1919, D-1922; the plan's M9): a
  // Use of its own that lays Well Fed and nothing else - the Health a food restores is the
  // Short Rest's, which eats it as food (`provisions.mjs`). A Meal grants nothing more and keeps
  // no Use. Read off the Effect run, never the name.
  if (/· Food and drink$/.test(shelf)) {
    const said = runAfter(flatten(description), "Effect") ?? "";
    // **AN EPIC PROVISION'S RIDER** (D-2551): what the run says beyond Well Fed, read whole or not at
    // all. A drink's rider rides a descriptor with no Use: it is taken at the Short Rest.
    const read = readRider(said, { schools, resiliences: RESILIENCES });
    const rider = read.unread === "" ? read.parts : [];
    // **A FOOD WITH A TEST** (D-2553): no Use of its own; the Short Rest that eats it makes the Test.
    const eaten = readEaten(said);
    if (eaten) return { ...use, eaten };
    if (!/^Well Fed\b/.test(said)) return rider.length ? { ...use, rider } : use;
    return { ...use, kind: "meal", action: "half", target: "self", wellFed: true, rider };
  }
  // A shelf decides whether a thing has a Use at all.
  if (!usableShelf(shelf)) return use;
  const text = flatten(description);

  // ---- 14's Manuals: read once, and the XP is granted.
  if (/· Manuals$/.test(shelf)) {
    const grants = runAfter(text, "Grants");
    const xp = /(\d+)\s*XP/i.exec(grants ?? "");
    if (!xp) return use;
    use.kind = "grant";
    // Reading is downtime, not a turn: no action rung, and the note carries
    // the chapter's own words so the card says what it gave.
    use.action = null;
    use.target = "self";
    use.xp = Number(xp[1]);
    // *toward one skill* (D-2553): the Use asks which, and the XP goes to that skill alone.
    if (/\btoward one skill\b/i.test(grants)) use.toward = "skill";
    use.note = grants.trim();
    return use;
  }

  // ---- 08 §13's stones and oils: laid on a thing, for an hour.
  if (/· Stones and oils$/.test(shelf)) {
    const applies = runAfter(text, "Applies");
    const on = runAfter(text, "Goes on");
    use.kind = "coating";
    use.action = "half";
    use.target = "item";
    use.appliesTo = goesOnKey(on);
    use.duration = { value: 1, units: "hours" };
    if (applies) {
      // Read whole or not at all (`readApplies`): a run with a part nobody reads is the table's, in its own words.
      const read = readApplies(applies);
      if (read.unread) use.note = applies;
      else {
        use.rating = read.rating;
        use.trait = read.trait;
        if (read.grants.length) use.grants = read.grants;
      }
    }
    if (!use.appliesTo) use.note = [use.note, on].filter(Boolean).join(" ");
    return use;
  }

  // ---- 08 §12's Remedies: a Half-Action on yourself or a creature you touch.
  if (/· Remedies$/.test(shelf)) {
    const cures = diseaseByName(runAfter(text, "Cures") ?? "");
    const named = REMEDIES[String(name).trim()];
    const key = cures?.key ?? named ?? null;
    if (!key) return use;
    use.kind = "remedy";
    use.action = "half";
    use.target = "self";
    use.cures = key;
    return use;
  }

  const effect = runAfter(text, "Effect");
  if (!effect) return use;

  // ---- 08 §12's poisons: laid on a weapon, and they land when it lands.
  if (/· Poisons$/.test(shelf)) {
    use.kind = "poison";
    use.action = "half";
    use.target = "item";
    use.appliesTo = "weapon";
    use.duration = { value: 1, units: "minutes" };
    const carriedCell = runAfter(text, "Carried");
    if (carriedCell) use.carried = readCarried(carriedCell);
    // *+2 damage on each hit* (08 §12, D-719). It read *on the next hit* until
    // the poison stopped leaving with the blow, and the parse was keyed on
    // those words - so Blade venom's whole effect fell through to a `note` and
    // the +2 reached nothing at all.
    const more = /^\+(\d+) damage on (?:each|the next) hit$/.exec(effect);
    if (more) use.rating = Number(more[1]);
    const test = /^(Body|Reflex|Spirit) Resilience DC (\d+) or (.+)$/.exec(effect);
    if (test) {
      use.resist = { resilience: test[1].toLowerCase(), dc: Number(test[2]) };
      use.statuses = conditionsIn(test[3], conditions);
      if (!use.statuses.length) use.note = test[3];
    } else {
      use.statuses = conditionsIn(effect, conditions);
      if (!use.rating && !use.statuses.length) use.note = effect;
    }
    return use;
  }

  // ---- 08 §13's explosives: thrown, and the radius is what it covers.
  if (/· Explosives$/.test(shelf)) {
    use.kind = "explosive";
    use.action = name === "Sapper's satchel" ? "full" : "half";
    use.target = "area";
    const damage = /(\d+) damage in (\d+) feet/.exec(effect);
    if (damage) {
      use.damage = { amount: Number(damage[1]), type: null };
      use.area = `${damage[2]} ft radius`;
    }
    const radius = /in (\d+) feet/.exec(effect);
    if (!use.area && radius) use.area = `${radius[1]} ft radius`;
    const test = /(Body|Reflex|Spirit) Resilience DC (\d+) or ([^,]+)/.exec(effect);
    if (test) {
      use.resist = { resilience: test[1].toLowerCase(), dc: Number(test[2]) };
      use.statuses = conditionsIn(test[3], conditions);
    } else {
      use.statuses = conditionsIn(effect, conditions);
    }
    // *and it ignores Armor Points* (the Arcane Bomb) and *runs 30 feet and goes off* (the Explosive
    // Sheep; D-2553): read where the words are, and nowhere else.
    use.ignoresArmor = /\bignores Armor Points\b/.test(effect);
    const runs = /\bruns (\d+) feet and goes off\b/.exec(effect);
    if (runs) use.runs = Number(runs[1]);
    if (!use.damage.amount && !use.statuses.length && !use.resist) use.note = effect;
    return use;
  }

  // ---- 08 §12: drunk, or laid on somebody.
  // **AT THE START OF EACH OF YOUR TURNS** (Troll's Blood, Mageblood; D-1945, O-665): a
  // restore every turn until the span ends, never a one-time heal (`effects/consumable-regen.mjs`).
  const regen = /^Restore (\d+) (Health|Mana) at the start of each of your turns\b/.exec(effect);
  if (regen) use.regen[regen[2] === "Health" ? "health" : "mana"] = Number(regen[1]);
  // *Restore 4 Health and 4 Mana*: the second number carries no verb of its own.
  const restore = !regen && /[Rr]estore\b/.test(effect) ? [...effect.matchAll(/(\d+) (Health|Mana)\b/g)] : [];
  const fatigue = /Remove (\d+) Fatigue/.exec(effect);
  const attributes = [...effect.matchAll(/\+(\d+) (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)/g)];
  const speed = /Speed \+(\d+) feet/.exec(effect);
  // *your Speed is 10 feet lower* (the Greater Stoneshield Potion, D-1945): a negative add.
  const slower = /your Speed is (\d+) feet lower/.exec(effect);
  if (slower) use.changes.push(change("system.speed", `-${slower[1]}`));
  // **ARMOR POINTS BY LOCATION** (D-1945): *on every location*, *on the Body and +1 elsewhere*
  // and *on the Body* read as what they say; a bare *+N Armor Point* is the Body, as before.
  const apEvery = /\+(\d+) Armor Points? on every location/.exec(effect);
  const apSplit = /\+(\d+) Armor Points? on the Body and \+(\d+) elsewhere/.exec(effect);
  const armorPoint = !apEvery && !apSplit ? /\+(\d+) Armor Point/.exec(effect) : null;
  // *+2 Fortitude*: 02's Fortitude is a point of Health each (Toughness's own key, D-768).
  const fortitude = /\+(\d+) Fortitude\b/.exec(effect);
  // *+1 Spellpower in Fire*: the school's own lane (08 §10's shape, D-1945).
  const spellpower = /\+(\d+) Spellpower in (Arcane|Fire|Frost|Holy|Nature|Shadow|Fel)\b/.exec(effect);
  // *A user of Rage gains 4 Rage* (Classic's Rage Potions, D-1945).
  const rage = /A user of Rage gains (\d+) Rage/.exec(effect);
  if (rage) use.gain = { pool: "rage", amount: Number(rage[1]) };
  // *End **Numbed*** opens a row and *and end **Bleeding*** closes one.
  const ends = /\bends?\b\s+(?:every instance of\s+)?((?:\*\*[^*]+\*\*(?:,?\s*(?:and\s+)?)?)+)/i.exec(effect);

  for (const m of restore) {
    if (m[2] === "Health") use.heal.health = Number(m[1]);
    else use.heal.mana = Number(m[1]);
  }
  if (fatigue) use.heal.fatigue = Number(fatigue[1]);
  for (const m of attributes) {
    const key = ABILITIES[m[2].toLowerCase()];
    if (key) use.changes.push(change(`system.abilities.${key}.value`, m[1]));
  }
  if (speed) use.changes.push(change("system.speed", speed[1]));
  if (armorPoint) use.changes.push(change("system.ap.body", armorPoint[1]));
  if (apEvery) for (const at of ["body", "head", "limb"]) use.changes.push(change(`system.ap.${at}`, apEvery[1]));
  if (apSplit) {
    use.changes.push(change("system.ap.body", apSplit[1]));
    for (const at of ["head", "limb"]) use.changes.push(change(`system.ap.${at}`, apSplit[2]));
  }
  if (fortitude) use.changes.push(change("system.health.max", fortitude[1]));
  if (spellpower) use.changes.push(change(`system.spellpower.${spellpower[2].toLowerCase()}`, spellpower[1]));
  if (ends) use.ends = conditionsIn(ends[1], conditions);
  use.duration = durationIn(effect);
  // **A LASTING BOON, A REFUSAL, A SIGHT** (D-2552, `rules/consumable-boons.mjs`): read strictly,
  // and laid by `workflows.useGear` for the span `durationIn` just read.
  use.immune = readImmune(effect, use.ends);
  use.sees = readSees(effect);
  use.boon = readBoon(effect);

  // A Ward names a school the entry does not (08 §12: *brewed for one school
  // and named for it*), so the school is the table's to say.
  const ward = /Ward (\d+) in one named school/.exec(effect);
  if (ward) use.note = effect;
  const allWard = /gain Ward (\d+) in every school\. It does not stack with a Ward you already carry; take the higher\./i.exec(effect);
  if (allWard) for (const school of schools) {
    use.changes.push({key:`system.ward.${school}`,type:"upgrade",value:allWard[1],phase:"final"});
  }

  const carries = use.heal.health !== null || use.heal.mana !== null || use.heal.fatigue !== null
    || use.changes.length || use.ends.length || use.regen.health !== null || use.regen.mana !== null || use.gain.amount !== null;
  if (!carries) {
    // A meal grants nothing and the table's dash is the whole row.
    if (!effect || effect === "—") return use;
    use.kind = "draught";
    use.action = "half";
    // A state the drinker is put in, and what a draught ends (D-2553).
    use.state = readUseState(effect);
    use.cleanse = readCleanse(effect);
    use.note = effect;
    return use;
  }

  if (/· Bandages and dressings$/.test(shelf)) {
    use.kind = "dressing";
    use.action = "half";
    if (/once per Short Rest/i.test(effect)) use.perRest = "short";
  } else if (/· Elixirs$/.test(shelf)) {
    use.kind = "elixir";
    use.action = "half";
    if (use.duration.value === null) use.duration = { value: 1, units: "hours" };
  } else if (/· Restoratives$/.test(shelf)) {
    use.kind = "restore";
    use.action = "half";
  } else {
    use.kind = "draught";
    use.action = "half";
  }
  return use;
}

/**
 * What pressing **Use** does, as the parts a sheet prints.
 *
 * Keys, not words: this module is pure and the words are `lang/en.json`'s.
 * 82 gear items carried a Use descriptor and no sheet drew any of it — a
 * Healing draught's sheet said what it looked like and not what the button
 * would do (the lead, 2026-09-07).
 *
 * @returns {{kind: string, action: string|null, target: string|null,
 *            goesOn: string|null, note: string}|null}
 */
export function useParts(use) {
  if (!hasUse(use)) return null;
  return {
    kind: use.kind,
    action: use.action ?? null,
    // A coating names what it is laid on rather than a target (08 §13).
    goesOn: use.kind === "coating" ? (use.appliesTo ?? null) : null,
    // D12: the disease a remedy ends, and what a poison leaves carried.
    cures: use.kind === "remedy" ? (use.cures ?? null) : null,
    carried: use.kind === "poison" ? (use.carried ?? null) : null,
    target: use.kind === "coating" ? null : (use.target ?? null),
    note: typeof use.note === "string" ? use.note : ""
  };
}

/**
 * What the card says a use did, as short lines. The caller localises; this
 * returns keys and numbers so the rule stays pure.
 */
export function useLines(use) {
  const lines = [];
  if (use.heal?.health) lines.push({ code: "health", params: { n: use.heal.health } });
  if (use.heal?.mana) lines.push({ code: "mana", params: { n: use.heal.mana } });
  if (use.heal?.fatigue) lines.push({ code: "fatigue", params: { n: use.heal.fatigue } });
  for (const id of use.ends ?? []) lines.push({ code: "ends", params: { condition: id } });
  return lines;
}
