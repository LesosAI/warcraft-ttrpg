/**
 * **08 §13'S ATTACK AND AREA DEVICES** (Phase 10 of the consumables plan; the lead: *"Epic riders and all
 * item/consumable uses must be automated"*). Nine Devices on the Devices shelf do something to a creature
 * or a place: the Discombobulator Ray, the Gnomish Net-o-Matic Projector, the Gnomish Shrink Ray, the
 * Gnomish Death Ray, the Goblin Mortar, the SnowMaster 9000, the Goblin Dragon Gun, the Salt Shaker and
 * the Goblin Bomb Dispenser. Each one is a `use.device` descriptor the PARSER stamps off the item's own
 * **Effect** run (`seedUse`), read whole or not at all, and `effects/gear-devices.mjs` is the one door.
 *
 * **A GEAR DEVICE FOLLOWS ITS OWN 08 TEXT** (MY READING, recorded in the decision entry): the Tinker's
 * gadgets in `rules/gadgets.mjs` carry other numbers (a 40 ft range, the Spell DC, a tier-scaled Death
 * Ray). This module reuses their VOCABULARY (`gadgetAttack`, `inflicts`, `escape`, `selfDamage`) and
 * none of their numbers, and no gadget row reaches these items.
 *
 * **AND THE SIX SELF AND UTILITY DEVICES** (Phase 11): the Flame and Ice Deflectors (`ward`, `breaksOn`), the
 * Major and Minor Recombobulators (`cures`, `reach`, `uses`, the Minor's `breaksOn`), the Gnomish Cloaking
 * Device (`invisible`, `uses`) and the Gyrofreeze Ice Reflector (`whenStruck`, `uses`). `cures` is the gadgets'
 * own `{count, only}`; `uses` is `rules/uses.mjs#usesStamp`'s `{value, max, per}`, refilled by the rest door
 * (`AzerothActor#resetUses`) at its dotted path.
 *
 * **AND THE LAST SEVEN** (Phase 12, D-2558): the Advanced and Masterwork Target Dummies (`draws`, read by the placed
 * device door with the plain Target dummy), the three Dragonlings (`guards`: a bound creature whose carrier on its
 * user is its clock), the Field Repair Bot 74A (`mends`, at a rest) and the Gnomish Universal Remote (`works`).
 *
 * Pure: no Foundry imports. The census over the whole Devices shelf is in `gear-devices.test.mjs`.
 */
import { gadgetWeapon } from "./gadgets.mjs";
import { usesStamp } from "./uses.mjs";

/** The Use kind a Device with a descriptor takes (`rules/consumables.mjs#CONSUMABLE_KINDS`). */
export const DEVICE_KIND = "device";

/** 08 §13's Devices shelf, as `source.section` ends. */
export const DEVICE_SHELF = /·\s*Devices\s*$/;

/** The flags the door writes, kept stable for the animation phase. */
export const DEVICE_CARD_FLAG = "gearDevice";
export const SHRINK_DEVICE_FLAG = "gearDeviceShrink";
export const SETUP_FLAG = "gearDeviceSetUp";
export const DISPENSER_FLAG = "gearDeviceDispenser";
/** Phase 11's: a Deflector's Ward carrier, and the attack cards a Gyrofreeze has answered. */
export const DEFLECTOR_FLAG = "gearDeviceWard";
export const STRUCK_CLAIMS_FLAG = "gearDeviceStruckClaims";

/** Seconds a turn takes on the world's clock (05: a round is six seconds). */
export const TURN_SECONDS = 6;

const RESILIENCES = Object.freeze(["body", "reflex", "spirit"]);
const ABILITY_WORDS = Object.freeze({ strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha" });
const UNTILS = Object.freeze(["nextTurn", "endOfNextTurn"]);
const DAMAGE_WORDS = Object.freeze(["physical", "fire", "frost", "arcane", "nature", "shadow", "holy", "fel"]);
const ESCAPE_ON = Object.freeze(["action"]);
/** The schools a Ward stands against (`AZEROTH.schools`): every damage word but Physical. */
const WARD_SCHOOLS = Object.freeze(DAMAGE_WORDS.filter(w => w !== "physical"));
const USE_PERS = Object.freeze(["short", "long", "encounter"]);
/** What 08's Gnomish Universal Remote names: *a mechanical door, lift or lock*. */
export const REMOTE_THINGS = Object.freeze(["door", "lift", "lock"]);
const NUMBER_WORDS = Object.freeze({ a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10 });

/** The descriptor with nothing set. Key order is the schema's (`data/item/equipment.mjs#useField`). */
export function emptyDevice() {
  return {
    gadgetAttack: null,
    inflicts: [],
    resist: null,
    selfDamage: null,
    lowers: null,
    area: "",
    damage: null,
    half: false,
    aim: null,
    setUp: false,
    dispenses: null,
    ward: null,
    breaksOn: null,
    cures: null,
    reach: false,
    invisible: null,
    whenStruck: null,
    uses: null,
    draws: null,
    guards: null,
    mends: false,
    works: null
  };
}

const num = v => {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? n : null;
};
const oneOf = (v, keys) => (typeof v === "string" && keys.includes(v) ? v : null);
const str = v => (typeof v === "string" && v ? v : null);

/** One nested object cleaned KEY BY KEY: only the keys the source holds (CLAUDE.md §15, at every depth). */
function nested(raw, readers) {
  if (!raw || typeof raw !== "object") return null;
  const out = {};
  for (const [key, read] of Object.entries(readers)) if (key in raw) out[key] = read(raw[key]);
  return out;
}

function cleanInflict(raw, conditions) {
  if (!raw || typeof raw !== "object") return null;
  const out = nested(raw, {
    condition: v => (typeof v === "string" && v && (!conditions.length || conditions.includes(v)) ? v : null),
    until: v => oneOf(v, UNTILS),
    onFail: v => v === true,
    escape: v => (v && typeof v === "object"
      ? nested(v, { on: x => oneOf(x, ESCAPE_ON), resilience: x => oneOf(x, RESILIENCES), dc: num })
      : null)
  });
  return "condition" in out && !out.condition ? null : out;
}

/**
 * A stored descriptor made valid, ONLY THE KEYS THAT ARE THERE at every depth (CLAUDE.md §15): core runs
 * `migrateData` over partial update data, and `update({"system.use.device.damage.amount": 6})` arrives as
 * `{damage: {amount: 6}}`, which must not write a null over the stored type.
 *
 * @param {unknown} raw
 * @param {{conditions?: string[]}} [o]
 * @returns {object|null}
 */
export function cleanDevice(raw, { conditions = [] } = {}) {
  if (!raw || typeof raw !== "object") return null;
  const out = {};
  const has = key => key in raw;
  if (has("gadgetAttack")) out.gadgetAttack = nested(raw.gadgetAttack, { range: num, damage: num, damageType: v => oneOf(v, DAMAGE_WORDS) });
  if (has("inflicts")) out.inflicts = (Array.isArray(raw.inflicts) ? raw.inflicts : []).map(i => cleanInflict(i, conditions)).filter(Boolean);
  if (has("resist")) out.resist = nested(raw.resist, { resilience: v => oneOf(v, RESILIENCES), dc: num });
  if (has("selfDamage")) out.selfDamage = num(raw.selfDamage);
  if (has("lowers")) out.lowers = nested(raw.lowers, { ability: v => oneOf(v, Object.values(ABILITY_WORDS)), amount: num, minutes: num });
  if (has("area")) out.area = typeof raw.area === "string" ? raw.area : "";
  if (has("damage")) out.damage = nested(raw.damage, { amount: num, type: v => oneOf(v, DAMAGE_WORDS) });
  if (has("half")) out.half = raw.half === true;
  if (has("aim")) out.aim = num(raw.aim);
  if (has("setUp")) out.setUp = raw.setUp === true;
  if (has("dispenses")) out.dispenses = nested(raw.dispenses, { name: str, minutes: num });
  if (has("ward")) out.ward = nested(raw.ward, { school: v => oneOf(v, WARD_SCHOOLS), amount: num, hours: num });
  if (has("breaksOn")) out.breaksOn = num(raw.breaksOn);
  if (has("cures")) {
    out.cures = nested(raw.cures, {
      count: num,
      only: v => (Array.isArray(v) ? v : []).filter(c => typeof c === "string" && c && (!conditions.length || conditions.includes(c)))
    });
  }
  if (has("reach")) out.reach = raw.reach === true;
  if (has("invisible")) out.invisible = nested(raw.invisible, { minutes: num });
  if (has("whenStruck")) {
    out.whenStruck = nested(raw.whenStruck, {
      condition: v => (typeof v === "string" && v && (!conditions.length || conditions.includes(v)) ? v : null),
      until: v => oneOf(v, UNTILS)
    });
  }
  if (has("uses")) out.uses = nested(raw.uses, { value: num, max: num, per: v => oneOf(v, USE_PERS) });
  // Phase 12's: the Target Dummies' rounds, a Dragonling's guard, the Repair Bot's mending, the Remote's reach.
  if (has("draws")) out.draws = nested(raw.draws, { rounds: num });
  if (has("guards")) out.guards = nested(raw.guards, { health: num, damage: num, hours: num });
  if (has("mends")) out.mends = raw.mends === true;
  if (has("works")) {
    out.works = nested(raw.works, {
      feet: num,
      things: v => (Array.isArray(v) ? v : []).filter(t => REMOTE_THINGS.includes(t))
    });
  }
  return out;
}

/** `{value, max, per}` a run's *once a Short Rest* stamps (`rules/uses.mjs#usesStamp`), or null. */
function usesOfRun(text) {
  const u = usesStamp(text);
  return u.per ? u : null;
}

const spanNumber = word => NUMBER_WORDS[String(word ?? "").toLowerCase()] ?? (/^\d+$/.test(String(word)) ? Number(word) : null);

const condKey = word => String(word ?? "").trim().toLowerCase();
const resilienceKey = word => oneOf(String(word ?? "").toLowerCase(), RESILIENCES);
const typeKey = word => oneOf(String(word ?? "").toLowerCase(), DAMAGE_WORDS);
const attack = ({ damage = null, damageType = null } = {}) => ({ range: null, damage, damageType });

/**
 * **WHAT A DEVICE'S EFFECT RUN SAYS IT DOES**, read whole or not at all: each shape is one regular
 * expression over the whole run, and a run none of them reads gives null (the item keeps no Use). The
 * wording is 08 §13's own; a reworded row stops being read and the census fails it by name.
 *
 * @param {string} run  the text after `**Effect.**`, with bold kept as `**`
 * @returns {object|null}  the descriptor, or null
 */
export function readDevice(run) {
  const text = String(run ?? "").trim().replace(/\.$/, "");
  let m;
  // *A ranged attack that leaves a creature **Stunned** until its next turn* (the Discombobulator Ray).
  if ((m = /^A ranged attack that leaves a creature \*\*([A-Za-z]+)\*\* until its next turn$/.exec(text))) {
    return { ...emptyDevice(), gadgetAttack: attack(), inflicts: [{ condition: condKey(m[1]), until: "nextTurn", onFail: false, escape: null }] };
  }
  // *A ranged attack: Reflex Resilience DC 16 or **Entangled*** (the Net-o-Matic). A1's Entangled ends on an
  // action and a Reflex Test *at the DC the source names*, so the escape takes the row's own DC.
  if ((m = /^A ranged attack: (Body|Reflex|Spirit) Resilience DC (\d+) or \*\*([A-Za-z]+)\*\*$/.exec(text))) {
    const resilience = resilienceKey(m[1]), dc = Number(m[2]), condition = condKey(m[3]);
    return {
      ...emptyDevice(), gadgetAttack: attack(), resist: { resilience, dc },
      inflicts: [{ condition, until: null, onFail: true, escape: condition === "entangled" ? { on: "action", resilience: "reflex", dc } : null }]
    };
  }
  // *A ranged attack that lowers a creature's Strength by 2 for a minute* (the Shrink Ray).
  if ((m = /^A ranged attack that lowers a creature's ([A-Za-z]+) by (\d+) for a minute$/.exec(text))) {
    const ability = ABILITY_WORDS[m[1].toLowerCase()] ?? null;
    if (!ability) return null;
    return { ...emptyDevice(), gadgetAttack: attack(), lowers: { ability, amount: Number(m[2]), minutes: 1 } };
  }
  // *A ranged attack for 6 Shadow damage that also deals 1 damage to you* (the Death Ray).
  if ((m = /^A ranged attack for (\d+) ([A-Za-z]+) damage that also deals (\d+) damage to you$/.exec(text))) {
    const damageType = typeKey(m[2]);
    if (!damageType) return null;
    return { ...emptyDevice(), gadgetAttack: attack({ damage: Number(m[1]), damageType }), selfDamage: Number(m[3]) };
  }
  // *Siege weapon: 5 damage in 10 feet at 300 feet. It takes a turn to set up* (the Goblin Mortar).
  if ((m = /^Siege weapon: (\d+) damage in (\d+) feet at (\d+) feet\. It takes a turn to set up$/.exec(text))) {
    return { ...emptyDevice(), damage: { amount: Number(m[1]), type: "physical" }, area: `A ${m[2]} ft radius`, aim: Number(m[3]), setUp: true };
  }
  // *A cart-mounted snowblower: creatures in a 20-foot cone are **Slowed*** (the SnowMaster 9000). A1: a
  // condition whose source names no duration ends at the end of the creature's next turn.
  if ((m = /^A [^:]+: creatures in a (\d+)-foot cone are \*\*([A-Za-z]+)\*\*$/.exec(text))) {
    return { ...emptyDevice(), area: `A ${m[1]} ft cone`, inflicts: [{ condition: condKey(m[2]), until: "endOfNextTurn", onFail: false, escape: null }] };
  }
  // *A ranged cone: 4 Fire damage in 15 feet* (the Goblin Dragon Gun).
  if ((m = /^A ranged cone: (\d+) ([A-Za-z]+) damage in (\d+) feet$/.exec(text))) {
    const type = typeKey(m[2]);
    if (!type) return null;
    return { ...emptyDevice(), damage: { amount: Number(m[1]), type }, area: `A ${m[3]} ft cone` };
  }
  // *Turns a creature to salt: Body Resilience DC 18 or **Stunned** until their next turn* (the Salt Shaker).
  if ((m = /^[^:]* a creature [^:]*: (Body|Reflex|Spirit) Resilience DC (\d+) or \*\*([A-Za-z]+)\*\* until their next turn$/.exec(text))) {
    return {
      ...emptyDevice(), resist: { resilience: resilienceKey(m[1]), dc: Number(m[2]) },
      inflicts: [{ condition: condKey(m[3]), until: "nextTurn", onFail: true, escape: null }]
    };
  }
  // *Drops a Big Iron Bomb at your feet each turn for a minute* (the Bomb Dispenser): the bomb's own numbers
  // are filled from its document by `dispensedFrom`, in the parser.
  if ((m = /^Drops a ([A-Z][A-Za-z' ]+?) at your feet each turn for a minute$/.exec(text))) {
    return { ...emptyDevice(), dispenses: { name: m[1], minutes: 1 } };
  }
  // *Ward 2 in Fire for an hour. It burns out on a natural 1* (the Flame and Ice Deflectors).
  if ((m = /^Ward (\d+) in ([A-Za-z]+) for (an|one|\d+) hours?\. It burns out on a natural (\d+)$/.exec(text))) {
    const school = oneOf(m[2].toLowerCase(), WARD_SCHOOLS);
    if (!school) return null;
    return { ...emptyDevice(), ward: { school, amount: Number(m[1]), hours: spanNumber(m[3]) }, breaksOn: Number(m[4]) };
  }
  // *Ends **Stunned** or **Charmed** on a creature within reach, once a Short Rest[. Breaks on a natural 1]* (the
  // Major and Minor Recombobulators).
  if ((m = /^Ends \*\*([A-Za-z]+)\*\* or \*\*([A-Za-z]+)\*\* on a creature within reach, (once a Short Rest)(?:\. Breaks on a natural (\d+))?$/.exec(text))) {
    return {
      ...emptyDevice(), cures: { count: 1, only: [condKey(m[1]), condKey(m[2])] }, reach: true,
      uses: usesOfRun(m[3]), breaksOn: m[4] ? Number(m[4]) : null
    };
  }
  // *Invisible for one minute, once a Short Rest* (the Gnomish Cloaking Device).
  if ((m = /^Invisible for (a|one|\d+) minutes?, (once a Short Rest)$/.exec(text))) {
    return { ...emptyDevice(), invisible: { minutes: spanNumber(m[1]) }, uses: usesOfRun(m[2]) };
  }
  // *When a blow lands on you, the attacker is **Slowed** until their next turn, once a Short Rest* (the Gyrofreeze
  // Ice Reflector).
  if ((m = /^When a blow lands on you, the attacker is \*\*([A-Za-z]+)\*\* until their next turn, (once a Short Rest)$/.exec(text))) {
    return { ...emptyDevice(), whenStruck: { condition: condKey(m[1]), until: "nextTurn" }, uses: usesOfRun(m[2]) };
  }
  // Phase 12. *Draws one attack a round for four rounds* (the Target Dummies): the round count is the row's own,
  // read by `rules/placed-devices.mjs#dummyRounds`.
  if ((m = /^Draws one attack a round for (\w+) rounds$/.exec(text))) {
    const rounds = spanNumber(m[1]);
    return rounds > 0 ? { ...emptyDevice(), draws: { rounds } } : null;
  }
  // *A clockwork fighter that guards you for an hour. It has 8 Health and attacks for 2* (the three Dragonlings).
  if ((m = /^A clockwork fighter that guards you for (an|one|\d+) hours?\. It has (\d+) Health and attacks for (\d+)$/.exec(text))) {
    const hours = spanNumber(m[1]);
    return hours > 0 ? { ...emptyDevice(), guards: { health: Number(m[2]), damage: Number(m[3]), hours } } : null;
  }
  // *A clockwork smith that mends gear you give it during a rest* (the Field Repair Bot 74A).
  if (/^A clockwork smith that mends gear you give it during a rest$/.test(text)) {
    return { ...emptyDevice(), mends: true };
  }
  // *Works a mechanical door, lift or lock at 100 feet* (the Gnomish Universal Remote).
  if ((m = /^Works a mechanical ([a-z]+(?:, [a-z]+)*(?: or [a-z]+)?) at (\d+) feet$/.exec(text))) {
    const things = m[1].split(/, | or /);
    if (!things.length || things.some(t => !REMOTE_THINGS.includes(t))) return null;
    return { ...emptyDevice(), works: { feet: Number(m[2]), things } };
  }
  return null;
}

/**
 * **THE BOMB A DISPENSER DROPS IS THE ONE 08 PRICES** (the Explosives shelf): its blast, its Test and what
 * a failure lays, read off the bomb's own Effect run, and the shelf's *A Reflex Resilience Test halves the
 * damage where one is listed*. Throws where the bomb's run is not the shape it was written in.
 *
 * @param {object} device  the dispenser's descriptor
 * @param {string} bombRun  the bomb's Effect run
 * @returns {object}  the descriptor with the blast filled in
 */
export function dispensedFrom(device, bombRun) {
  const text = String(bombRun ?? "").trim().replace(/\.$/, "");
  const m = /^(\d+) damage in (\d+) feet, and (Body|Reflex|Spirit) Resilience DC (\d+) or \*\*([A-Za-z]+)\*\* until their next turn$/.exec(text);
  if (!m) throw new Error(`gear-devices: the dispensed bomb's Effect run is not read: "${text}"`);
  const resilience = resilienceKey(m[3]);
  return {
    ...device,
    resist: { resilience, dc: Number(m[4]) },
    inflicts: [{ condition: condKey(m[5]), until: "nextTurn", onFail: true, escape: null }],
    area: `A ${m[2]} ft radius`,
    damage: { amount: Number(m[1]), type: "physical" },
    half: resilience === "reflex"
  };
}

/** The descriptor an item carries, or null: a gear item whose Use is a Device. */
export function deviceOf(item) {
  const use = item?.system?.use;
  if (item?.type !== "gear" || use?.kind !== DEVICE_KIND) return null;
  const d = use.device;
  return d && typeof d === "object" ? d : null;
}

/**
 * **WHICH DOOR A DEVICE TAKES**: `attack` (a ray), `test` (the Salt Shaker), `area` (the Mortar and the two
 * cones), `dispenser`. Null for a descriptor that names none.
 */
export function deviceMode(device) {
  if (!device) return null;
  if (device.dispenses) return "dispenser";
  if (device.gadgetAttack) return "attack";
  if (device.area) return "area";
  if (device.resist) return "test";
  // Phase 11's: the Deflectors, the Recombobulators, the Cloaking Device, and the Gyrofreeze, which has no Use of
  // its own and answers a blow that lands (`standing`).
  if (device.ward?.school) return "ward";
  if (device.cures) return "cure";
  if (device.invisible) return "cloak";
  if (device.whenStruck?.condition) return "standing";
  // Phase 12's: a Dragonling (`guard`), the Repair Bot (`mend`, which works at a rest and has no Use of its own),
  // the Universal Remote (`remote`). A Target Dummy's `draws` is read by `rules/placed-devices.mjs`, its own door.
  if (device.guards?.health) return "guard";
  if (device.mends === true) return "mend";
  if (device.works?.feet) return "remote";
  return null;
}

/* ------------------------------------------------------------------ */
/*  Phase 11: the judgements the self and utility Devices ask          */
/* ------------------------------------------------------------------ */

/**
 * **WHETHER A DEVICE HAS A USE LEFT BEFORE ITS REST** (*once a Short Rest*): a Device with no `uses` is never
 * spent; one with `uses` has a use while its value is above 0.
 */
export function deviceHasUse(device) {
  const u = device?.uses;
  if (!u || !u.per) return true;
  return Math.trunc(Number(u.value)) > 0;
}

/** The use count after one is spent, never below 0, or null for a Device that counts none. */
export function usesAfterOne(device) {
  const u = device?.uses;
  if (!u || !u.per) return null;
  return Math.max(0, (Math.trunc(Number(u.value)) || 0) - 1);
}

/**
 * **IT BURNS OUT, OR BREAKS, ON A NATURAL 1** (the Deflectors, the Minor Recombobulator). 08 names no roll for
 * either, so the face is the Device's own die rolled at the Use, as Rocket boots' malfunction die (MY READING; the
 * decision entry). The Use still does what it does; the Device is broken after it.
 */
export function breaksOnFace(device, face) {
  const at = Math.trunc(Number(device?.breaksOn));
  return Number.isFinite(at) && at > 0 && Math.trunc(Number(face)) === at;
}

/**
 * **A DEFLECTOR'S WARD** (*Ward 2 in Fire for an hour*): an `add` in the `final` phase, which 05 says adds to every
 * other source against the school and `rules/ward.mjs#wardCap` holds to 10 after (the provision rider's shape).
 */
export function deflectorChange(ward) {
  const amount = Math.trunc(Number(ward?.amount));
  if (!ward?.school || !WARD_SCHOOLS.includes(ward.school) || !(amount > 0)) return null;
  return { key: `system.ward.${ward.school}`, type: "add", value: String(amount), phase: "final" };
}

/** The span a Deflector's Ward lasts, in `spellTiming`'s words. */
export function deflectorSpan(ward) {
  const hours = Math.trunc(Number(ward?.hours));
  return hours > 0 ? { value: hours, units: "hours" } : null;
}

/**
 * **WHICH CONDITIONS A RECOMBOBULATOR MAY END ON THIS CREATURE**, judged before anything is spent: the ones it
 * names that the creature holds (`open`, `effects/legacy-uses.mjs#curableConditionsOn`'s answer), within the user's
 * reach (`feet` measured between the nearest squares; null where nothing could be measured, which D-669 refuses
 * nothing on). Answers a refusal's lang key, or null.
 *
 * @param {{open: string[], feet: number|null, reach: number, self?: boolean}} o
 */
export function cureRefusalAt({ open = [], feet = null, reach = 5, self = false } = {}) {
  if (!self && feet !== null && Number.isFinite(feet) && feet > reach + 0.01) return "AZEROTH.GearDevice.Refuse.OutOfReach";
  if (!open.length) return "AZEROTH.GearDevice.Refuse.NothingToEnd";
  return null;
}

/**
 * **A BLOW LANDED ON THE HOLDER** (the Gyrofreeze's *When a blow lands on you*): an attack card's row that hit and
 * was not withdrawn, Applied through the damage door, melee or ranged (08 names no reach; Frost Armor's own
 * `sentinelThornsHit` also asks melee), and never a Parry. Health need not have fallen: a blow the Armor Points
 * stop has still landed (MY READING, as `sentinelThornsHit` reads it).
 */
export function blowLanded({ flags = {}, index, before, after } = {}) {
  if (!Number.isFinite(before) || !Number.isFinite(after) || before <= 0 || after < 0 || after > before) return false;
  if (flags.kind !== "attack" || flags.notAttack === true || flags.parry === true) return false;
  if (!Number.isInteger(index) || index < 0 || index >= (flags.targets?.length ?? 0)) return false;
  const row = flags.damageByTarget?.[index];
  return row?.hit === true && row.withdrawn !== true;
}

/**
 * The weapon a ray's attack is made with (`gadgets.mjs#gadgetWeapon`'s shape). 08 prints no range for a
 * ray, so a ray with none is still a SHOT (Dexterity, never a blow in the hand): the attack door reads a
 * launcher marker as `shot` (`rules/ammunition.mjs#attackModes`), with no ammunition because
 * `isLauncher` stays false, and an unmeasured band refuses nothing (MY READING; O-958 asks the ranges).
 *
 * @param {object} device
 * @param {string} name  the item's name, for the card
 * @returns {object|null}
 */
export function deviceWeapon(device, name = "") {
  const a = device?.gadgetAttack;
  if (!a) return null;
  const weapon = gadgetWeapon({ name, range: a.range ?? null, damage: a.damage ?? null, damageType: a.damageType ?? null });
  return Number(a.range) > 0 ? weapon : { ...weapon, system: { ...weapon.system, launcher: "device" } };
}

/**
 * The check a device's Test card carries (`rules/area-ticks.mjs#checkOutcome`'s shape): the failure's
 * damage and conditions, the success's half. `turnStart` is the creature's own next turn start.
 */
export function deviceCheck(device) {
  const r = device?.resist;
  if (!r?.resilience) return null;
  const failing = (device.inflicts ?? []).filter(i => i?.condition && i.onFail === true);
  const until = failing.some(i => i.until === "nextTurn") ? "turnStart" : failing.some(i => i.until === "endOfNextTurn") ? "endOfNextTurn" : "";
  const rating = Number(device.damage?.amount) > 0 ? Number(device.damage.amount) : null;
  return {
    resilience: r.resilience,
    fail: { rating, school: rating ? (device.damage.type ?? "physical") : null, statuses: failing.map(i => i.condition), until },
    success: device.half === true && rating ? { half: true } : {}
  };
}

/** The escape a failure's condition carries (A1's Entangled at the source's DC), or null. */
export function deviceEscape(device) {
  const row = (device?.inflicts ?? []).find(i => i?.escape?.on && i.escape.resilience);
  return row ? { condition: row.condition, on: row.escape.on, resilience: row.escape.resilience, dc: row.escape.dc ?? null, banes: 0 } : null;
}

/** The span a condition lands with, in `effects/durations.mjs#applyCondition`'s words, in a fight or out. */
export function inflictSpan(until) {
  return until === "nextTurn" ? "nextTurnOrRound" : until === "endOfNextTurn" ? "endOfNextTurnOrRound" : null;
}

/**
 * **THE MORTAR TAKES A TURN TO SET UP** (MY READING): setting it up is a Full Action where the user's
 * token stands, and it fires on a LATER turn from the same place. The record is the item's
 * `gearDeviceSetUp` flag; `now` is the same shape read at the Use.
 *
 * @param {object|null} record  `{sceneId, tokenId, x, y, combat, round, turn}`
 * @param {object} now
 * @returns {"fire"|"setUp"|string}  `fire`, `setUp`, or a refusal's lang key
 */
export function mortarStep(record, now = {}) {
  if (!record || typeof record !== "object") return "setUp";
  if (record.sceneId !== now.sceneId || record.tokenId !== now.tokenId
    || Math.round(Number(record.x)) !== Math.round(Number(now.x)) || Math.round(Number(record.y)) !== Math.round(Number(now.y))) return "setUp";
  if (now.combat && record.combat === now.combat && record.round === now.round && record.turn === now.turn) {
    return "AZEROTH.GearDevice.Refuse.SetUpThisTurn";
  }
  return "fire";
}

/**
 * **A BOMB EACH TURN FOR A MINUTE** (MY READING): the first at the Use, then one at the start of each of
 * the user's own turns in a fight, or one for each six seconds the world's clock passes out of one, ten in
 * all. `key` names the moment (`combat.round` in a fight, the clock's step out of one); a moment already
 * dropped on drops nothing.
 *
 * @param {object} record  the carrier's `gearDeviceDispenser` flag
 * @param {{key: string, steps?: number}} at  `steps` is how many clock steps have passed out of a fight
 * @returns {{drops: number, next: object}}
 */
export function dispenserDrops(record, { key = "", steps = 1 } = {}) {
  const max = Math.max(0, Math.trunc(Number(record?.max)) || 0);
  const dropped = Math.max(0, Math.trunc(Number(record?.dropped)) || 0);
  if (!record || !key || record.lastKey === key || dropped >= max) return { drops: 0, next: record ?? null };
  const drops = Math.min(max - dropped, Math.max(1, Math.trunc(Number(steps)) || 1));
  return { drops, next: { ...record, dropped: dropped + drops, lastKey: key } };
}

/** Bombs a minute holds: one a turn, ten turns. */
export function dispenserMax(minutes = 1) {
  return Math.max(1, Math.trunc(Number(minutes)) || 1) * 10;
}

/** The change a Shrink Ray lays: the ability lowered in the `initial` phase, so its modifier moves. */
export function lowersChange(lowers) {
  if (!lowers?.ability || !(Number(lowers.amount) > 0)) return null;
  return { key: `system.abilities.${lowers.ability}.value`, type: "add", value: String(-Math.trunc(Number(lowers.amount))), phase: "initial" };
}

/* ------------------------------------------------------------------ */
/*  Phase 12: the Dragonlings, the Repair Bot, the Universal Remote    */
/* ------------------------------------------------------------------ */

/**
 * The flags Phase 12's doors write, kept stable for the animation phase: a Dragonling's CARRIER on its user (its
 * clock), the operation option a carrier deletion carries when its creature went first, and a wall a GM marks as
 * a mechanical door (`flags.azeroth-rpg.mechanical`).
 */
export const GUARD_FLAG = "gearDeviceGuard";
export const GUARD_GONE_OPTION = "azerothDeviceGuardGone";
export const MECHANICAL_WALL_FLAG = "mechanical";

/** The span a Dragonling guards for, in `spellTiming`'s words (*guards you for an hour*). */
export function guardSpan(guards) {
  const hours = Math.trunc(Number(guards?.hours));
  return hours > 0 ? { value: hours, units: "hours" } : null;
}

/**
 * **ONE DRAGONLING A USER** (MY READING; 08 says *guards you*): the carriers a new Dragonling replaces are every
 * Dragonling carrier the user holds, of any of the three, so a second Use dismisses the first.
 *
 * @param {object[]} effects  `{id, flags}` rows on the user
 * @returns {string[]}  the ids to delete
 */
export function guardsReplaced(effects = []) {
  return effects.filter(e => e?.flags?.["azeroth-rpg"]?.[GUARD_FLAG]).map(e => e.id).filter(Boolean).sort();
}

/**
 * **WHAT THE REPAIR BOT MENDS** (*mends gear you give it during a rest*; MY READING): at a Short or a Long Rest, every
 * thing the user holds that a door has marked broken, a Device broken (`device-context.mjs#DEVICE_BROKEN`) or an
 * Unreliable weapon's damage (`equipment-repair.mjs#UNRELIABLE_DAMAGE`), and nothing else. The bot itself must not be
 * broken. The mechanical leg names its own repair (a Tinkering Test, `prosthetics.mjs`), so the bot leaves it.
 *
 * @param {object[]} items  `{id, type, identifier, broken, unreliable, mends}` rows, plain
 * @returns {{bot: object|null, mend: object[]}}
 */
export function mendPlan(items = []) {
  const bot = items.filter(i => i?.mends === true && i.broken !== true).sort((a, b) => String(a.id).localeCompare(String(b.id)))[0] ?? null;
  if (!bot) return { bot: null, mend: [] };
  const mend = items
    .filter(i => i && i.id !== bot.id && i.identifier !== "mechanical-leg" && (i.broken === true || i.unreliable === true))
    .sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? "")) || String(a.id).localeCompare(String(b.id)));
  return { bot, mend };
}

/** A door's states (`CONST.WALL_DOOR_STATES` at 14.367: CLOSED 0, OPEN 1, LOCKED 2) and what the Remote may do to each. */
export const DOOR_STATES = Object.freeze({ closed: 0, open: 1, locked: 2 });
export const REMOTE_MOVES = Object.freeze({ open: 1, close: 0, lock: 2, unlock: 0 });

/**
 * **WHAT THE REMOTE MAY DO TO THIS WALL**, judged before anything is spent: a door (`door` above 0), one the GM has
 * marked mechanical (MY READING: 08 makes a *mechanical* door, and no map says which are), within the Remote's
 * feet of the user (`feet` measured from the user's nearest square to the door's nearest point; null where nothing
 * was measured, which refuses). Answers `{moves}` (the moves its state allows, in this order: open, close, lock,
 * unlock) or `{refusal}`, a lang key. **A LIFT IS NOT BUILT** (O-960): Foundry 14.367 has no lift document, only a
 * Region behavior that moves a token between levels, so a lift stays the table's and the Remote's card says so.
 *
 * @param {{door: number, ds: number, mechanical: boolean, feet: number|null, reach: number, things: string[]}} o
 */
export function remoteJudgement({ door = 0, ds = 0, mechanical = false, feet = null, reach = 0, things = [] } = {}) {
  if (!(Number(door) > 0) || !things.includes("door")) return { refusal: "AZEROTH.GearDevice.Refuse.NotADoor" };
  if (mechanical !== true) return { refusal: "AZEROTH.GearDevice.Refuse.NotMechanical" };
  if (feet === null || !Number.isFinite(feet)) return { refusal: "AZEROTH.GearDevice.Refuse.Unmeasured" };
  if (feet > Number(reach) + 0.01) return { refusal: "AZEROTH.GearDevice.Refuse.RemoteTooFar" };
  const locks = things.includes("lock");
  const moves = Number(ds) === DOOR_STATES.open ? ["close"]
    : Number(ds) === DOOR_STATES.locked ? (locks ? ["unlock"] : [])
    : ["open", ...(locks ? ["lock"] : [])];
  return moves.length ? { moves } : { refusal: "AZEROTH.GearDevice.Refuse.NotADoor" };
}

/** The point on a wall's segment `[x1, y1, x2, y2]` nearest to `p`, in the board's pixels. */
export function nearestOnSegment(p, c = []) {
  const [x1, y1, x2, y2] = c.map(Number);
  const dx = x2 - x1, dy = y2 - y1;
  const len = dx * dx + dy * dy;
  const t = len > 0 ? Math.max(0, Math.min(1, ((p.x - x1) * dx + (p.y - y1) * dy) / len)) : 0;
  return { x: x1 + t * dx, y: y1 + t * dy };
}

/**
 * The door wall a press names: the nearest door to the point, no further than `within` pixels (a grid square), by
 * distance then id. Null where none is that near.
 *
 * @param {{id: string, door: number, c: number[]}[]} walls
 * @param {{x: number, y: number}} point
 * @param {number} within
 */
export function doorAt(walls = [], point = {}, within = 0) {
  const rows = walls.filter(w => Number(w?.door) > 0 && Array.isArray(w.c) && w.c.length === 4).map(w => {
    const q = nearestOnSegment(point, w.c);
    return { wall: w, d: Math.hypot(q.x - point.x, q.y - point.y) };
  }).filter(r => r.d <= within + 0.01).sort((a, b) => a.d - b.d || String(a.wall.id).localeCompare(String(b.wall.id)));
  return rows[0]?.wall ?? null;
}

/**
 * **THE CENSUS OVER 08 §13's DEVICES SHELF** (Phase 10). Every Device either carries a descriptor this
 * module reads, takes another door (named), has no Use because its row is fiction, or is named here as
 * unbuilt with its reason. `DEVICE_UNBUILT_CEILING` may only fall.
 */
export const DEVICE_OTHER_DOORS = Object.freeze({
  "repair-kit-mechanical": "workflows.useGear -> useMechanicalRepairKit",
  "rocket-boots": "effects/rocket-boots.mjs",
  "target-dummy": "rules/placed-devices.mjs",
  "advanced-target-dummy": "rules/placed-devices.mjs",
  "masterwork-target-dummy": "rules/placed-devices.mjs",
  "spring-loaded-grapple": "rules/placed-devices.mjs"
});
/** The Target Dummies take the placed-device door AND carry `draws`, the round count it reads (Phase 12). */
export const DEVICE_DUMMIES = Object.freeze(["target-dummy", "advanced-target-dummy", "masterwork-target-dummy"]);
export const DEVICE_NO_USE = Object.freeze({
  "pocket-bellows": "lights a fire in wet weather: fiction, no number to move",
  "signal-rocket": "seen for two miles: fiction",
  "mechanical-squirrel": "a distraction that comes back: the table's call"
});
export const DEVICE_UNBUILT = Object.freeze({});
export const DEVICE_UNBUILT_CEILING = 0;
