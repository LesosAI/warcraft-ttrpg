/**
 * Bound creatures (02 §7, 04, D2 §7; D-643). Pure: no Foundry.
 *
 * Every creature a character puts under their control is one kind of five:
 * the Ranger's companion, the Warlock's demon, the Shaman's elemental, the
 * Shaman's totem, and a summon a talent calls. D2 §7 already treats them
 * as one class - they act on their owner's Initiative and roll no slot of
 * their own - and this file says what the system can do with each: how many
 * a character holds, how long one stays, which entries may be bound, and
 * the Active Effects the owner's talents lay on the creature.
 */

import { BAND, bandFor } from "./bestiary.mjs";
import { tierForLevel } from "./progression.mjs";
// The Tinker's constructs (the Legacy branches' door 6): what the talents give them.
import { SHAPE_KINDS } from "./shapes.mjs";
import { constructCapacity, constructEligible, constructsFor } from "./constructs.mjs";
import { evaluateExpression } from "./expressions.mjs";
// A Boss is never a character's creature (D-1804): the one predicate, in a leaf so
// `shapes.mjs` may read it too.
import { isBossEntry } from "./boss-entries.mjs";
import { talentEffect } from "./talent-effects.mjs";
// The Necromancer's talents on its raised dead (Phase 4c-T).
import { raisedTalentRows } from "./necromancer-talents.mjs";

/**
 * The bound kinds (D-643). `construct` is the sixth (the Legacy branches' door 6):
 * 04's Tinker builds one through The Bench and holds it until it is released.
 * `thrall` is the seventh (04's Thrall of the Banshee; the lead, 2026-10-22: *"Have the
 * creature stat block for the token set to bound to the player by GM who can then
 * remove it"*): bound on the token's own actor while its Charmed stands, by the
 * thrall's door alone (`effects/legacy-uses.mjs#bindThrall`), never from the banner's
 * Bind to.
 */
export const BOUND_KINDS = Object.freeze(["companion", "demon", "elemental", "totem", "summon", "construct", "thrall", "raised"]);

/**
 * The kinds the banner's Bind to offers a GM: every kind but a thrall's, which its Use binds,
 * and a raised dead's (07 §17's raise spells and 02's Army of the Dead; the Death Knight
 * plan's *Raising the dead*), which its spell raises from a corpse.
 */
export const BINDABLE_KINDS = Object.freeze(BOUND_KINDS.filter(k => k !== "thrall" && k !== "raised"));

/** A feature's menu, to the kind it binds. */
export const KIND_OF_CHOICE = Object.freeze({
  beasts: "companion", demons: "demon", greaterDemons: "demon", elementals: "elemental", totems: "totem",
  // 04's The Bench: *You build constructs from the Constructs table below* (door 6).
  constructs: "construct"
});

/**
 * How long each kind stays (02 §7): held until released, or until the encounter
 * ends. A construct is HELD (*You hold one at a time*): one wrecked at 0 Health
 * stays held until The Bench rebuilds it.
 */
export const UNTIL = Object.freeze({ companion: null, demon: null, elemental: "encounter", totem: "minute", summon: "encounter", construct: null, thrall: "charmed", raised: "raised" });

/**
 * **A TOTEM STANDS FOR 1 MINUTE, NOT THE ENCOUNTER** (02 §7 after the class adjustment pass: *stands
 * for 1 minute or until it is destroyed*). `minute` is the bond's mark: the fight's end releases
 * nothing so marked (`documents/bound.mjs#endBoundEncounter` reads `encounter` alone), the totem's
 * clock carrier on the shaman is what ends it (`rules/totems.mjs#TOTEM_CLOCK_FLAG`), and a release
 * deletes it with its tokens as a called creature's is (`releaseDeletes`). 04's Tide of the
 * Ancestors still sets its own totem *until the encounter ends*.
 */
export const MINUTE_UNTIL = "minute";

/**
 * **A GEAR DEVICE'S CREATURE STANDS ON ITS CARRIER** (08 §13's Dragonlings, Phase 12, D-2558: *guards you for an
 * hour*). `device` is the bond's mark: the fight's end releases nothing so marked, the carrier on the user
 * (`rules/gear-devices.mjs#GUARD_FLAG`) is its clock, and a release (the banner's Dismiss) deletes it with its
 * tokens as a called creature's is.
 */
export const DEVICE_UNTIL = "device";

/**
 * Whether a release DELETES the creature and its tokens rather than freeing it: a creature called
 * for the encounter, a totem on its minute, and a raised dead (07 §17).
 *
 * @param {object|null} bond
 * @returns {boolean}
 */
export function releaseDeletes(bond) {
  return bond?.until === "encounter" || bond?.until === MINUTE_UNTIL || bond?.until === DEVICE_UNTIL || bond?.kind === "raised";
}

/**
 * **A RAISED DEAD STANDS FOR ITS SPELL'S SPAN** (07 §17: *Each raises one kind, for the duration
 * its entry gives*; *The dead it raises collapse when its duration ends*): `raised` is held
 * by the carrier the raise lays on the knight (`rules/raise.mjs#RAISE_FLAG`), whose own span
 * is the clock - 1 minute, 1 hour, three rounds - and `longRest` where the span is *until
 * your next Long Rest*. Either way the collapse DELETES the creature and its tokens, the
 * called creature's path (`documents/bound.mjs#release`).
 */
export const RAISED_UNTIL = Object.freeze(["raised", "longRest"]);

/** Metamorphosis, Avatar and Shapeshift are the character's own body, never a creature. */
const SHAPES = new Set(["Metamorphosis", "Avatar of the Wild", "Shapeshift"]);

/**
 * What a feature's pick binds, or null where the pick is a shape or no
 * creature at all. Ritual of Summoning's three count against nothing.
 */
export function bindingFor({ name = "", choice = null } = {}) {
  if (SHAPES.has(name)) return null;
  const kind = KIND_OF_CHOICE[choice] ?? null;
  if (!kind) return null;
  // 02's Ritual of Summoning: *They are Bound, act on your Initiative and stay until the
  // encounter ends* (the class talent audit's C5, D-1894).
  const ritual = name === "Ritual of Summoning";
  return { kind, until: ritual ? "encounter" : UNTIL[kind], uncounted: ritual };
}

/**
 * **THE GREATER DEMONS BOUND DEMON MAY SUMMON** (02 §7 after the class adjustment pass, rulings 1 and
 * 2). 02's **Greater Demon** (level 11): *Your **Bound Demon** may summon the **Infernal**, and from
 * level 15 the **Doomguard**. When you summon the Doomguard with **Bound Demon**, make a Casting Test
 * against DC 15*; the **Felguard** talent in 04 binds the third. The greater table's own rows say
 * level 11 for all three, which is what **Metamorphosis** and **Ritual of Summoning** read, so this
 * table is Bound Demon's alone. A hand table read off 02, which `bound-demons.test.mjs` holds to the
 * chapter number for number.
 */
export const GREATER_DEMON_GATES = Object.freeze({
  Infernal: Object.freeze({ level: 11 }),
  Doomguard: Object.freeze({ level: 15, test: Object.freeze({ dc: 15 }) }),
  Felguard: Object.freeze({ talent: "felguard" })
});

/** The feature whose menu `GREATER_DEMON_GATES` gates (02 §7). */
export const BOUND_DEMON = "Bound Demon";

/**
 * Whether Bound Demon may summon a demon now, and why not in words' keys. A demon the table does not
 * name keeps its own row's level (the caller's), and so answers null; Metamorphosis and Ritual of
 * Summoning are never gated here (`via` other than `"bound"`).
 *
 * @param {string} name  the demon's name, as 02's table writes it
 * @param {{level?: number, talents?: Array<{identifier: string, taken: number}>, via?: string}} [o]
 * @returns {{available: boolean, reason: string|null, level: number|null, talent: string|null}|null}
 */
export function demonGate(name = "", { level = 1, talents = [], via = "bound" } = {}) {
  if (via !== "bound") return null;
  const gate = GREATER_DEMON_GATES[String(name ?? "").trim()] ?? null;
  if (!gate) return null;
  if (gate.talent) {
    const held = rankOf(talents, gate.talent) > 0;
    return { available: held, reason: held ? null : "Talent", level: null, talent: gate.talent };
  }
  const reached = (Number(level) || 1) >= gate.level;
  return { available: reached, reason: reached ? null : "Level", level: gate.level, talent: null };
}

/**
 * **THE DOOMGUARD'S BINDING TEST** (02's Greater Demon, ruling 2): the Casting Test a Bound Demon
 * summoning of this demon makes, or null where none is made. Ritual of Summoning makes its own DC 20
 * Test for all three, and Metamorphosis none, so neither is answered here.
 *
 * @param {string} name
 * @param {{feature?: string}} [o]  the feature summoning it
 * @returns {{dc: number}|null}
 */
export function bindingTestFor(name = "", { feature = BOUND_DEMON } = {}) {
  if (feature !== BOUND_DEMON) return null;
  const test = GREATER_DEMON_GATES[String(name ?? "").trim()]?.test ?? null;
  return test ? { dc: test.dc } : null;
}

/**
 * **A DOOMGUARD THAT FAILED ITS BINDING** (ruling 2: *On a failure it is hostile to you and your allies
 * until the encounter ends, and then it returns to the Nether*). The creature is NOT bound: it is a
 * world actor of its own, hostile, carrying one carrier effect whose span is the encounter
 * (`effects/durations.mjs#untilEncounterEnd`; out of a fight, 1 minute of the world's clock - MY
 * READING, since 02 names only the encounter) and whose deletion returns it to the Nether - the
 * actor and every token deleted (`effects/doomguard-binding.mjs`). `source` names the animation
 * state the carrier is (`rules/class-pass-creature-animations.mjs`).
 */
export const NETHER_RETURN_FLAG = "netherReturn";
export const NETHER_RETURN_SOURCE = "Doomguard Unbound";

/**
 * The carrier's flag, from the facts the GM's client judged: the warlock who summoned it and the
 * actor it marks. Null where either is missing.
 *
 * @param {{warlockUuid: string, actorUuid: string}} o
 * @returns {{source: string, warlockUuid: string, actorUuid: string}|null}
 */
export function netherReturnFlag({ warlockUuid = null, actorUuid = null } = {}) {
  if (typeof warlockUuid !== "string" || !warlockUuid || typeof actorUuid !== "string" || !actorUuid) return null;
  return { source: NETHER_RETURN_SOURCE, warlockUuid, actorUuid };
}

export { isBossEntry };

/**
 * **A BOSS IS NEVER BOUND, CALLED, TAMED OR RAISED FOR A CHARACTER** (D-1804; the lead,
 * 2026-11-22: *"boss's like King Mosh can't be shapeshift or summon targets"*): the
 * refusal every door that does not go through `eligible` asks - the GM's bind handler,
 * the banner's adopt, Command Demon's adopt - in `eligible`'s own shape. `entry` is a
 * chooser row, an actor's `system`, or an actor's source; `sourceWeightClass` is the 14
 * entry a world creature was made from (D-1798's reading).
 *
 * @param {object} entry
 * @returns {{ok: false, reason: "Boss"}|null}
 */
export function bossRefusal(entry = {}) {
  return isBossEntry(entry) ? { ok: false, reason: "Boss" } : null;
}

const rankOf = (talents, identifier) => {
  const t = (talents ?? []).find(x => x.identifier === identifier);
  return t && (Number(t.taken) || 0) > 0 ? Number(t.taken) : 0;
};

/**
 * How many of a kind a character may hold at once: one, and a second with
 * Second Beast (04) or Master Summoner at rank 2 - **for a demon, how many may
 * STAND on the summoner's scene at once, never how many are held** (D-2240:
 * one of each demon is held, `heldDemonRefusal`); **as many totems as the
 * character's tier** (02 §7, D-709 — the lead's call, replacing one totem
 * with four from Totem Mastery at level 11); summons without limit.
 *
 * The tier is 02 §6's own ladder through `tierForLevel`, never a level
 * threshold written again here.
 */
export function capacity(kind, { level = 1, talents = [] } = {}, rowOf = talentEffect) {
  switch (kind) {
    case "companion": return 1 + (rankOf(talents, "second-beast") > 0 ? 1 : 0);
    case "demon": return 1 + (rankOf(talents, "master-summoner") >= 2 ? 1 : 0);
    case "elemental": return 1;
    // **AND 04's THE LOA GATHER** (*You may have one more totem standing than your
    // tier allows*): the `totems {more}` row kind, read by row (the Legacy branches'
    // B2; its row is B6's).
    case "totem": return tierForLevel(level) + moreTotemsFor(talents, rowOf);
    case "summon": return Infinity;
    // **ONE OF EACH KIND, NOT ONE AT ALL** (07 §17: *Casting a raise spell again collapses the
    // creatures that spell raised before*): the recast's collapse is the limit, judged by spell
    // in the raise door (`rules/raise.mjs`), so the kind itself counts against nothing.
    case "raised": return Infinity;
    // **THE TINKER'S** (door 6): The Bench's one, and Assembly Line's second, off the
    // `constructs` rows - never by name or identifier, so a talent the pack does not
    // hold yet is read the day its row lands.
    case "construct": return constructCapacity(constructsFor(talents, { tier: tierForLevel(level) }, rowOf));
    default: return 1;
  }
}

/**
 * **MORE TOTEMS STANDING THAN THE TIER ALLOWS** (04's The Loa Gather: *You may have
 * one more totem standing than your tier allows*): what the taken `totems` rows add,
 * summed.
 *
 * @param {Array} talents
 * @param {Function} [rowOf]
 * @returns {number}
 */
export function moreTotemsFor(talents = [], rowOf = talentEffect) {
  let more = 0;
  for (const t of talents ?? []) {
    if (!((Number(t?.taken) || 0) > 0)) continue;
    const row = rowOf(t.className, t.identifier, t.race ?? null)?.totems ?? null;
    const n = Math.trunc(Number(row?.more));
    if (n > 0) more += n;
  }
  return more;
}

/**
 * **WHETHER A SUMMON CAN BE MADE, JUDGED BEFORE ANYTHING IS PAID** (D-768).
 * `useFeature` paid the action and the Mana and then looked the entries up,
 * WARNING and skipping one 14 does not print: Feral Spirit spent 6 Mana on two
 * spirit wolves the bestiary has never held. The two refusals that can be known
 * in advance are asked here - every entry named in the pack, and room for one
 * creature each under the kind's capacity - and the door refuses in words with
 * nothing spent. The GM-side bind still refuses on its own (D-643); this only
 * moves what can be known to before the payment.
 *
 * **AND NEVER A BOSS** (D-1804): `bosses` is the bestiary's Boss entry names, and a
 * talent that named one is refused before anything is paid - none does today (the census
 * in `boss-refusal.test.mjs`).
 *
 * @param {{names: string[], known: Iterable<string>, bosses?: Iterable<string>, room?: number, held?: number}} o
 *   `known` is the bestiary's entry names; `room` the kind's `capacity`, `held`
 *   its `boundCount` (a summon holds no limit today, D-709's table).
 * @returns {null|{reason: "NoEntry"|"Boss", names: string[]}|{reason: "Full", room: number}}
 */
export function summonRefusal({ names = [], known = [], bosses = [], room = Infinity, held = 0 } = {}) {
  const have = new Set(known);
  const missing = [...new Set(names)].filter(n => !have.has(n));
  if (missing.length) return { reason: "NoEntry", names: missing };
  const boss = new Set(bosses);
  const named = [...new Set(names)].filter(n => boss.has(n));
  if (named.length) return { reason: "Boss", names: named };
  if ((Number(held) || 0) + names.length > room) return { reason: "Full", room };
  return null;
}

/**
 * **A HELD DEMON IS SUMMONED AGAIN, NEVER MADE TWICE** (02's Bound Demon: *spend 4 Mana to
 * summon a demon you know ... One at a time, and dismissing it is a Half-Action*; the lead's
 * playtest: *"Summoning a demon using warlock class feature should place the existing bound
 * demon of the type ... It should use the same bound token so edits like names carry with
 * it"*). Only a binding that is HELD re-summons: a counted bond kept until released, of a
 * kind in `RESUMMON_KINDS`. Ritual of Summoning's three (uncounted, gone at the encounter's
 * end) are called fresh each time, and so is everything else.
 */
export const RESUMMON_KINDS = Object.freeze(["demon"]);

/**
 * Whether a feature's binding re-summons a creature the owner already holds.
 *
 * @param {{kind?: string, until?: string|null, uncounted?: boolean}|null} binding  `bindingFor`'s
 * @returns {boolean}
 */
export function resummons(binding) {
  return Boolean(binding) && RESUMMON_KINDS.includes(binding.kind) && (binding.until ?? null) === null && binding.uncounted !== true;
}

/**
 * The held creatures a pick names, in the order given: the bound world actor itself (a menu's
 * world row carries its uuid), else one made from the 14 entry the pick names (a table row
 * carries the entry's uuid, which the bond records as `entryUuid`), else - where the bond
 * records no entry - one whose entry name is the pick's name. Only counted bonds held until
 * released: a creature Command Demon took for a Long Rest is not the Bound Demon's.
 *
 * @param {{uuid?: string|null, name?: string}|null} pick
 * @param {Array<{uuid: string, entryUuid?: string|null, entryName?: string|null, until?: string|null, uncounted?: boolean}>} held
 * @returns {Array<object>}
 */
export function heldForPick(pick, held = []) {
  if (!pick) return [];
  const rows = (held ?? []).filter(h => h && typeof h.uuid === "string" && h.uncounted !== true && (h.until ?? null) === null);
  const uuid = typeof pick.uuid === "string" && pick.uuid ? pick.uuid : null;
  return rows.filter(h => (uuid && (h.uuid === uuid || h.entryUuid === uuid))
    || (!h.entryUuid && typeof pick.name === "string" && pick.name && h.entryName === pick.name));
}

/**
 * **THE RE-SUMMON, JUDGED BEFORE ANYTHING IS PAID** (D-768's order). Null where the pick
 * names no held creature, so the use binds a new one as before (and the bind refuses a second
 * of a demon already held, D-2240). Otherwise the held creature to put on the board - the first not already
 * standing on the summoner's scene - or a refusal: `Here` where every one the pick names
 * already stands there (MY READING: never a second token, and nothing spent), `NoGround`
 * where the summoner has no token to stand it beside, `NoGM` where a player has no GM
 * online to create the token (`TOKEN_CREATE` is an Assistant's).
 *
 * @param {object|null} binding  `bindingFor`'s
 * @param {object|null} pick
 * @param {Array<object>} held  `heldForPick`'s rows
 * @param {{here?: string[], ground?: boolean, gmAbsent?: boolean}} [o]
 *   `here` the uuids of the held creatures with a token on the summoner's scene
 * @returns {null|{creature: object, refuse?: "Here"|"NoGround"|"NoGM"}}
 */
export function resummonPlan(binding, pick, held = [], { here = [], ground = true, gmAbsent = false } = {}) {
  if (!resummons(binding)) return null;
  const matches = heldForPick(pick, held);
  if (!matches.length) return null;
  const standing = new Set(here ?? []);
  const away = matches.find(m => !standing.has(m.uuid)) ?? null;
  if (!away) return { creature: matches[0], refuse: "Here" };
  if (ground !== true) return { creature: away, refuse: "NoGround" };
  if (gmAbsent === true) return { creature: away, refuse: "NoGM" };
  return { creature: away };
}

/**
 * **THE NAME A HELD CREATURE'S NEW TOKEN TAKES** (the lead: *"edits like names carry with
 * it"*). A token is made from the actor's prototype, and core never moves the prototype's
 * name when the actor is renamed, so a demon renamed on its sheet came back under the
 * entry's name. The prototype's own name stands where somebody set it; where it is empty or
 * still the entry's name, the actor's name is used.
 *
 * @param {{prototypeName?: string|null, actorName?: string|null, entryName?: string|null}} o
 * @returns {string}
 */
export function boundTokenName({ prototypeName = null, actorName = null, entryName = null } = {}) {
  const proto = typeof prototypeName === "string" ? prototypeName : "";
  const own = typeof actorName === "string" ? actorName : "";
  if (own && (!proto || (entryName && proto === entryName))) return own;
  return proto || own;
}

/**
 * **WHETHER A HELD CREATURE IS DOWN** (O-789): at 0 Health, or wearing core's defeated mark.
 * A held demon that is down is summoned again rather than refused for standing on the scene:
 * its body on the board is not the demon standing there.
 *
 * @param {{health?: {value?: number}|null, statuses?: Iterable<string>, defeated?: string}} o
 * @returns {boolean}
 */
export function creatureDown({ health = null, statuses = [], defeated = "dead" } = {}) {
  if (new Set(statuses ?? []).has(defeated)) return true;
  const value = Number(health?.value);
  return Number.isFinite(value) && value <= 0;
}

/**
 * **A HELD DEMON THAT DIED COMES BACK WHOLE** (O-789; the lead: *"If the Warlock summons an
 * existing demon that has died, it should be brought back with full health and power."*). Null
 * where the creature is not down: a living demon is placed as it stands, its wounds and its
 * spent Power kept. Otherwise what the revival writes, in ONE update: Health to its maximum and
 * Power to the derived maximum where it has any (a creature's Power is its Mana; `NpcData`
 * seeds a fresh summon's to the same number). Momentum is left alone: 05 §11 GAINS it, and a
 * fresh summon starts with none, never full.
 *
 * And the effects a fresh summon does not carry: every effect that carries a status - the
 * conditions and core's defeated mark - and every Critical Injury (an effect flagged `injury`,
 * 06 §8; the lead's *"Yes"*, O-789), except the owner's talents on the bond (`bond`) and an
 * aura the aura door lays (`aura`), which a fresh summon carries too. A fresh demon is made from
 * 14's block with no condition and no injury on it, and this mirrors that. An affliction (a poison
 * or a disease carrier) and temporary Health are NOT shed: the lead's answer named the injury
 * alone (MY READING).
 *
 * @param {{health?: {value?: number, max?: number}, powerMax?: number, statuses?: Iterable<string>,
 *   effects?: Array<{id: string, statuses?: Iterable<string>, flags?: object}>, defeated?: string}} o
 * @returns {null|{update: object, effectIds: string[]}}
 */
export function revivalPlan({ health = null, powerMax = 0, statuses = [], effects = [], defeated = "dead" } = {}) {
  if (!creatureDown({ health, statuses, defeated })) return null;
  const update = { "system.health.value": Math.max(0, Math.trunc(Number(health?.max) || 0)) };
  const power = Math.trunc(Number(powerMax) || 0);
  if (power > 0) update["system.power.value"] = power;
  const effectIds = (effects ?? [])
    .filter(e => e && typeof e.id === "string")
    .filter(e => {
      const own = e.flags?.["azeroth-rpg"] ?? {};
      if (own.bond || own.aura) return false;
      return [...(e.statuses ?? [])].length > 0 || own.injury === true;
    })
    .map(e => e.id)
    .sort();
  return { update, effectIds };
}

/**
 * **ONE TOKEN OF A HELD CREATURE** (O-789; the lead agreed: a token left on another scene goes
 * when the demon is placed here). The tokens of the actor to take off, by scene, keeping the ids
 * named - the token just placed. Sorted by scene id, then token id, so the writes are the same
 * on every run.
 *
 * @param {Array<{sceneId: string, id: string, actorId: string}>} tokens
 * @param {{actorId: string, keep?: string[]}} o
 * @returns {Array<{sceneId: string, ids: string[]}>}
 */
export function strayTokens(tokens = [], { actorId = null, keep = [] } = {}) {
  if (!actorId) return [];
  const kept = new Set(keep ?? []);
  const by = new Map();
  for (const t of tokens ?? []) {
    if (!t || t.actorId !== actorId || kept.has(t.id) || typeof t.sceneId !== "string") continue;
    if (!by.has(t.sceneId)) by.set(t.sceneId, []);
    by.get(t.sceneId).push(t.id);
  }
  return [...by.keys()].sort().map(sceneId => ({ sceneId, ids: by.get(sceneId).sort() }));
}

/**
 * **ONE OF EACH DEMON HELD, AND THE CAPACITY IS HOW MANY STAND** (D-2240; the lead: *"They can
 * only have one bound demon of each type, and unless they have talents or features that let them
 * have more than 1 at a time, the previous demon type is removed from the active scene. The
 * limitation should be how many separate demons are active on the scene at one time, not bound in
 * total."*). Bound Demon holds any number of demons, one of each; `capacity("demon")` (1, 2 with
 * Master Summoner at rank 2) counts the living held demons standing on the summoner's scene, and a
 * summoning past it sends the earliest standing one away, still held. Only a held demon counts
 * (`resummons`): Command Demon's and a Ritual of Summoning's are counted against nothing.
 */

const text = v => (typeof v === "string" ? v.trim() : "");
const heldCounted = h => Boolean(h) && h.uncounted !== true && (h.until ?? null) === null;

/**
 * Whether two demons are the same demon: the same 14 entry where both record one, else the same
 * entry name (a demon adopted from the world with no bestiary source records only its name).
 *
 * @param {{entryUuid?: string|null, entryName?: string|null}} a
 * @param {{entryUuid?: string|null, entryName?: string|null}} b
 * @returns {boolean}
 */
export function sameDemon(a, b) {
  if (!a || !b) return false;
  const ua = text(a.entryUuid);
  const ub = text(b.entryUuid);
  if (ua && ub) return ua === ub;
  const na = text(a.entryName);
  return Boolean(na) && na === text(b.entryName);
}

/**
 * **A SECOND OF A DEMON ALREADY HELD IS REFUSED** (D-2240): null where the warlock holds no demon of
 * the incoming one's kind, else the held one. The incoming creature itself (`uuid`, an adoption of a
 * creature already held) is never its own twin.
 *
 * @param {{uuid?: string|null, entryUuid?: string|null, entryName?: string|null}} incoming
 * @param {Array<{uuid: string, entryUuid?: string|null, entryName?: string|null, until?: string|null, uncounted?: boolean}>} held
 * @returns {null|{reason: "SameDemon", held: object}}
 */
export function heldDemonRefusal(incoming = {}, held = []) {
  const own = text(incoming?.uuid);
  const twin = (held ?? []).find(h => heldCounted(h) && !(own && h.uuid === own) && sameDemon(h, incoming)) ?? null;
  return twin ? { reason: "SameDemon", held: twin } : null;
}

/**
 * The held demons standing on the summoner's scene, the earliest placed first. `order` is the
 * position of the creature's first token in the scene's token collection, which is the order the
 * tokens were created in (MY READING: a token carries no creation time in v14, and the collection
 * appends each new token); null where it has no token there. A demon down there is a body, not a
 * demon standing (O-789), and the one being summoned (`exclude`) is never counted against itself.
 *
 * @param {Array<{uuid: string, until?: string|null, uncounted?: boolean, down?: boolean, order?: number|null}>} held
 * @param {{exclude?: string|null}} [o]
 * @returns {Array<object>}
 */
export function standingDemons(held = [], { exclude = null } = {}) {
  return (held ?? [])
    .filter(h => heldCounted(h) && typeof h.uuid === "string" && h.uuid !== exclude && h.down !== true && Number.isInteger(h.order) && h.order >= 0)
    .sort((a, b) => (a.order - b.order) || (a.uuid < b.uuid ? -1 : a.uuid > b.uuid ? 1 : 0));
}

/**
 * The standing demons a summoning sends away so no more than `room` stand once it lands: the
 * earliest placed first (MY READING of *the previous demon type is removed*, for Master Summoner's
 * two). Nothing where there is room.
 *
 * @param {Array<object>} standing  `standingDemons`'
 * @param {number} room  `capacity("demon", ...)`
 * @param {{incoming?: number}} [o]
 * @returns {Array<object>}
 */
export function demonsToSend(standing = [], room = 1, { incoming = 1 } = {}) {
  const cap = Math.max(0, Math.trunc(Number(room)) || 0);
  const over = (standing ?? []).length + Math.max(0, Math.trunc(Number(incoming)) || 0) - cap;
  return over > 0 ? (standing ?? []).slice(0, over) : [];
}

/**
 * **DISMISSING A HELD DEMON, JUDGED BEFORE ANYTHING IS SPENT** (02's Bound Demon: *dismissing it
 * is a Half-Action*; O-789; D-768's order). Dismissing takes the demon's tokens off the board and
 * out of any fight, and KEEPS the world actor and its bond, so the next **Bound Demon** summons the
 * same demon again. Refused in words where the creature is not a held demon (`NotHeld`), where it
 * stands on no scene (`NotStanding`), where a player has no GM online to take the token off
 * (`NoGM`; `TOKEN_DELETE` is an Assistant's), and where the turn has no Half-Action left
 * (`Budget`, carrying `turnBudgetRefusal`'s own refusal).
 *
 * @param {{bond?: object|null, standing?: boolean, gmAbsent?: boolean, budget?: {reason: string, params?: object}|null}} o
 * @returns {null|{reason: "NotHeld"|"NotStanding"|"NoGM"}|{reason: "Budget", budget: object}}
 */
export function dismissRefusal({ bond = null, standing = false, gmAbsent = false, budget = null } = {}) {
  if (!bond || !resummons({ kind: bond.kind, until: bond.until ?? null, uncounted: bond.uncounted === true })) return { reason: "NotHeld" };
  if (standing !== true) return { reason: "NotStanding" };
  if (gmAbsent === true) return { reason: "NoGM" };
  if (budget) return { reason: "Budget", budget };
  return null;
}

/**
 * **WHAT AN ELEMENTAL BOND MAY CALL: THE FOUR ELEMENT FAMILIES** (02's Elemental Bond:
 * *call an elemental of your tier from 14-BESTIARY*; 14 §9: *the four elements standing
 * up*; D-1796, the lead, 2026-11-22: *"No"* to the bond drawing every elemental 14 types
 * Elemental). Every unnamed elemental of Earth, Fire, Water or Air in 14 §9, by entry
 * name, to its element. The census in `elemental-bond.test.mjs` holds this table and
 * `ELEMENTAL_BOND_EXCLUDED` to the bestiary pack: every entry typed Elemental sits on
 * exactly one of the two, so a new one fails until it is placed (D-1797).
 */
export const BONDABLE_ELEMENTALS = Object.freeze({
  // Fire
  "Fire Elemental": "fire", "Greater Fire Elemental": "fire", "Rogue Flame Spirit": "fire",
  "Blazing Invader": "fire", "Blazing Fireguard": "fire", "Lava Annihilator": "fire",
  // The 2026-11 build (D-1821): the Firelord's lent destroyers, the Core's unnamed host and
  // the Molten Giant, an Elemental since D-1810.
  "Fireguard Destroyer": "fire", "Firelord": "fire", "Lava Surger": "fire", "Molten Giant": "fire",
  // Earth
  "Earth Elemental": "earth", "Greater Earth Elemental": "earth", "Enraged Stone Spirit": "earth",
  "Stone Rumbler": "earth", "Thundering Invader": "earth", "Theradrim Guardian": "earth",
  // Water
  "Water Elemental": "water", "Greater Water Elemental": "water", "Lesser Water Elemental": "water",
  "Befouled Water Elemental": "water", "Sea Elemental": "water", "Watery Invader": "water",
  "Sea Spray": "water", "Toxic Horror": "water",
  // Air: 14's storm elementals and the Silithus wind
  "Storm Elemental": "air", "Greater Storm Elemental": "air", "Dust Devil": "air",
  "Dust Stormer": "air", "Whirling Invader": "air"
});

/** The four element families an Elemental Bond calls from. */
export const ELEMENT_FAMILIES = Object.freeze(["earth", "fire", "water", "air"]);

/**
 * **THE ELEMENTALS AN ELEMENTAL BOND NEVER CALLS, EACH WITH ITS REASON** (D-1796): a
 * named leader or a Boss, a thing of the arcane, a made construct, a plant, a bog or tar
 * creature, and 14 §13's own servants (a totem is the Totem feature's, the Treant the
 * Druid's). A creature that exists only while another calls it is `summoned` wherever it
 * stands; one bound to a named master whose block reads that master is `servant` (D-1821).
 */
export const ELEMENTAL_BOND_EXCLUDED = Object.freeze({
  "The Windreaver": "named", "Princess Tempestria": "named", "Baron Charr": "named", "Avalanchion": "named",
  "Ivus the Forest Lord": "boss", "Lokholar the Ice Lord": "boss", "Princess Theradras": "boss", "Ragnaros": "boss",
  "Mana Surge": "arcane", "Arcane Aberration": "arcane",
  "Heavy War Golem": "construct", "Obsidian Destroyer": "construct",
  "Bloodpetal Lasher": "plant", "Bloodpetal Trapper": "plant", "Warpwood Moss Flayer": "plant", "Warpwood Crusher": "plant",
  "Swampwalker": "bog", "Swampwalker Elder": "bog", "Rotting Behemoth": "bog",
  "Tar Beast": "tar", "Tar Lord": "tar",
  "Grounding Totem": "totem", "Healing Stream Totem": "totem", "Mana Tide Totem": "totem", "Searing Totem": "totem",
  "Stoneskin Totem": "totem", "Tremor Totem": "totem", "Windfury Totem": "totem",
  "Treant": "summoned",
  // The 2026-11 build (D-1821).
  "Bael'Gar": "boss", "Baron Aquanis": "boss", "Baron Geddon": "boss", "C'Thun": "boss", "Garr": "boss",
  "Golemagg the Incinerator": "boss", "Hydrospawn": "boss", "Landslide the Enthralled": "boss", "Lord Incendius": "boss",
  "Lord Magmus": "boss", "Lord Roccor": "boss", "Meshlok the Harvester": "boss", "Moam": "boss", "Noxxion": "boss",
  "Pyroguard Emberseer": "boss", "Razorlash": "boss", "Tendris Warpwood": "boss", "Verdan the Everliving": "boss",
  "Viscous Fallout": "boss",
  "Obsidian Eradicator": "construct",
  "Ancient of Lore": "plant", "Ancient of War": "plant", "Ancient Protector": "plant", "Deeprot Stomper": "plant",
  "Son of Flame": "summoned", "Theradrim Shardling": "summoned",
  "Firesworn": "servant"
});

/** The reasons `ELEMENTAL_BOND_EXCLUDED` may give. */
export const ELEMENTAL_EXCLUSION_REASONS = Object.freeze(["named", "boss", "arcane", "construct", "plant", "bog", "tar", "totem", "summoned", "servant"]);

/**
 * The element family an Elemental Bond may call an entry as, or null. Read off the
 * entry's name, then `sourceName` - the 14 entry a world creature was made from
 * (`_stats.compendiumSource`, or its bond's `entryName`) - so a GM's renamed Fire
 * Elemental still answers while a GM's own homebrew elemental does not. A Boss never
 * answers, whatever its name.
 *
 * @param {{name?: string, sourceName?: string|null, weightClass?: string|null}} entry
 * @returns {"earth"|"fire"|"water"|"air"|null}
 */
export function elementalFamily(entry = {}) {
  if (isBossEntry(entry)) return null;
  for (const n of [entry?.name, entry?.sourceName]) {
    const family = typeof n === "string" ? BONDABLE_ELEMENTALS[n] : undefined;
    if (family) return family;
  }
  return null;
}

/**
 * Whether an entry may be bound as a kind. A companion is a Beast, or a
 * Dragonkin with Master of Wilds, and needs a Handling DC on its entry
 * (02 §7; an entry with none is O-33's, the book's to give).
 *
 * **OR A MINDLESS UNDEAD THAT IS NOT A BOSS, WITH 04's GRAVE BOND** (the Legacy
 * branches' door 26: *Your Companion class feature may bond a Mindless Undead that
 * is not a Boss ... In place of the Handling Test, it makes a Spirit Resilience Test
 * against your Spell DC, and on a failure it is bound to you*; the lead: *"The undead
 * resists your Spell DC"*, *"No cap"*). Such an entry needs no Handling DC, and the
 * answer says the bond is made by the undead's own Test (`test: "spirit"`) - the
 * door posts it and binds on a failure. `graveBond` is the caller's reading of the
 * talent (`graveBondFor`); *Mindless* is the block's type marker (`typeMarker`,
 * 14's identity run).
 *
 * **A CONSTRUCT** (door 6) is one of 04's Constructs table at the character's tier
 * or below, which `rules/constructs.mjs#constructEligible` answers; the tier gate
 * below holds it too.
 */
export function eligible(kind, entry = {}, { talents = [], tier = null, graveBond = false, raises = null } = {}) {
  // **A RAISED DEAD IS THE ENTRY ITS SPELL NAMES** (07 §17's table; the Death Knight plan): the
  // spell's own creature and nothing else - the Crypt Fiend, which is not Mindless, through
  // its spell rather than through Grave Bond's Mindless gate - and no tier gate, since a tier
  // 1 knight's Raise Abomination raises a tier 2 Elite by the book's own table.
  if (kind === "raised") {
    if (!raises || String(entry.name ?? "") !== String(raises)) return { ok: false, reason: "NotRaised" };
    // No raise in 07 §17 names a Boss (the census in `boss-refusal.test.mjs`); a GM's
    // homebrew raise that did would still be refused (D-1804).
    if (isBossEntry(entry)) return { ok: false, reason: "Boss" };
    return { ok: true, reason: null };
  }
  // The construct's own law (the B2 review: this comment named it and nothing called
  // it): one of 04's table, at the tinker's tier or below.
  if (kind === "construct") {
    const fit = constructEligible(entry, { tier: tier ?? 1 });
    if (!fit.ok && fit.reason !== "tier") return { ok: false, reason: "NotConstruct" };
    // **A BOSS, BEFORE THE TIER** (D-1804): none of 04's four is one; asked all the same.
    if (isBossEntry(entry)) return { ok: false, reason: "Boss" };
    return fit.ok ? { ok: true, reason: null } : { ok: false, reason: "Tier" };
  }
  if (kind === "companion") {
    const type = entry.creatureType ?? null;
    const dragon = type === "dragonkin" && rankOf(talents, "master-of-wilds") > 0;
    if (type === "undead" && graveBond === true) {
      if (String(entry.typeMarker ?? "").toLowerCase() !== "mindless") return { ok: false, reason: "NotMindless" };
      if (isBossEntry(entry)) return { ok: false, reason: "Boss" };
      // **NO CAP** (the lead): Grave Bond names no tier, so an undead of any tier
      // may be bonded - the tier gate below is the Handling Test's, not this one's.
      return { ok: true, reason: null, test: "spirit" };
    }
    if (type !== "beast" && !dragon) return { ok: false, reason: "NotBeast" };
    // **A BOSS IS NO COMPANION** (D-1804): Aku'mai prints a Handling DC and was a pick
    // until the lead's ruling; judged after the kind (a Boss that is no beast is hidden as
    // no beast) and before the Handling DC and the tier, so the menu says why.
    if (isBossEntry(entry)) return { ok: false, reason: "Boss" };
    if (entry.handlingDC === null || entry.handlingDC === undefined) return { ok: false, reason: "NoHandling" };
  }
  // **A BOSS IS NEVER BOUND OR CALLED** (D-1804; the lead, 2026-11-22: *"boss's like King
  // Mosh can't be shapeshift or summon targets"*): every other kind - a demon, an
  // elemental, a summon, a totem - asks it here, before the family and the tier, so a
  // refusal names the real reason.
  if (isBossEntry(entry)) return { ok: false, reason: "Boss" };
  // **AN ELEMENTAL IS ONE OF THE FOUR FAMILIES** (D-1796): judged before the tier, as the
  // companion's NotBeast is, so a refusal names the real reason.
  if (kind === "elemental" && !elementalFamily(entry)) return { ok: false, reason: "NotElementalFamily" };
  // A creature above the character's tier waits on the level (D-650): the
  // chapter's own band, the lead's ruling to gate the list by level.
  if (tier !== null && tier !== undefined && (entry.tier ?? 1) > tier) return { ok: false, reason: "Tier" };
  return { ok: true, reason: null };
}

const add = (key, value) => ({ key, type: "add", value });
const override = (key, value) => ({ key, type: "override", value });

/**
 * 04's Demonic Aegis at rank 2 (*Ward 1 against Fel or against Shadow, chosen when
 * you summon it*; D-775): the rank, the Ward and the two schools, held to 04's
 * cell and to the talent's own patch (`class-talents.mjs#aegisWardFor`) by
 * `warlock-talents.test.mjs`.
 */
export const AEGIS_WARD = Object.freeze({ rank: 2, ward: 1, schools: Object.freeze(["fel", "shadow"]) });
const locations = ["body", "head", "limb"];

/** A tier as 13 §5's band reads it: a whole number from 1 to 4, 1 where none is given. */
const bandTier = t => Math.min(4, Math.max(1, Math.trunc(Number(t)) || 1));

/**
 * **A BOUND DEMON RISES WITH ITS OWNER'S TIER** (02's Demons, D-2234; the lead: *"tier scaling
 * applies only when bound"*, *"damage and attack Bonus"*). For each tier the owner stands above
 * the demon's own block tier, the demon adds 13 §5's per-tier step to its Damage Rating and to its
 * attack Bonus, so a bound demon lands on the band for its owner's tier. The step is read off
 * `BAND` (damage 5/7/9/11, Bonus 4/6/8/10: 2 a tier for each) and is never negative: a demon whose
 * block tier is at or above its owner's adds nothing. Health is not stepped; Demonic Embrace
 * carries that.
 *
 * @param {number} ownerTier  the owner's tier (`tierForLevel`)
 * @param {number} blockTier  the demon's own `system.tier`
 * @returns {{damage: number, bonus: number}}
 */
export function demonTierStep(ownerTier, blockTier) {
  const owner = bandTier(ownerTier);
  const block = bandTier(blockTier);
  if (owner <= block) return { damage: 0, bonus: 0 };
  return {
    damage: BAND.damage[owner] - BAND.damage[block],
    bonus: BAND.bonus[owner] - BAND.bonus[block]
  };
}

/**
 * **THE BOUND DEMON'S NUMBERS** (02's *Bound demon numbers* table, D-2234; the lead: *"wild demons keep
 * their banded values; the balanced values apply ONLY while a demon is bound"*). The TARGET a bound demon
 * stands at, by its 14 entry's name: Health, Defense, Armor Points by location, Ward by school, its first
 * attack row's Bonus and Damage Rating, and the scores that move. What a row leaves out stays the block's.
 * 14's wild block is untouched; `demonRoleChanges` lays the difference as an Active Effect on the bound
 * creature alone. `demon-tier.test.mjs` holds this table to 02's own, number for number.
 */
export const BOUND_DEMON_NUMBERS = Object.freeze({
  Imp: Object.freeze({ health: 6, attack: Object.freeze({ bonus: 5, damage: 5 }), abilities: Object.freeze({ dex: 16, int: 14 }) }),
  Voidwalker: Object.freeze({
    health: 24, defense: 13, ap: Object.freeze({ body: 5 }), ward: Object.freeze({ shadow: 3, fel: 2 }),
    abilities: Object.freeze({ con: 18, wis: 12 })
  }),
  Succubus: Object.freeze({ health: 18, defense: 13, attack: Object.freeze({ bonus: 5, damage: 5 }), abilities: Object.freeze({ dex: 16 }) }),
  Felhunter: Object.freeze({ health: 20, attack: Object.freeze({ bonus: 6, damage: 7 }) }),
  Infernal: Object.freeze({ health: 60 }),
  Doomguard: Object.freeze({ health: 35 }),
  Felguard: Object.freeze({ health: 45 })
});

/**
 * The bestiary pack ids of `BOUND_DEMON_NUMBERS`' seven entries, so the role is found by the ENTRY the
 * creature was made from or adopted out of, never by what it is called: a demon renamed after binding, or
 * a world actor named for itself and bound from its banner, is still the Voidwalker. `demon-tier.test.mjs`
 * holds every id to `packs-src/bestiary`.
 */
export const BOUND_DEMON_IDS = Object.freeze({
  mG0AdxIbF1gWviPJ: "Imp",
  "7Y6sbO8cJkHTwYWt": "Voidwalker",
  JGxV4tmTYTd9pLtp: "Succubus",
  "82Hlgsz3eLf4eqc8": "Felhunter",
  CjkaCPz4yTCVKYRC: "Infernal",
  sXqGXCfDVPsmmPiZ: "Doomguard",
  vaH2nS8Fb12hPIbj: "Felguard"
});

// A bestiary entry's pack id off its uuid: the reading of migration 0.16.1.1's `bestiaryEntryId`, which a
// rule may not import; `demon-tier.test.mjs` holds the two to the same answers.
const BESTIARY_UUID = /^Compendium\.azeroth-rpg\.bestiary\.(?:Actor\.)?([A-Za-z0-9]{16})$/;

/**
 * Which row of `BOUND_DEMON_NUMBERS` a bound demon takes. The bond's `entryUuid` decides wherever it names
 * a bestiary entry (a creature made from the entry, or adopted from a world actor whose compendium source
 * is one): that entry's row, or none where it is not one of the seven, as migration 0.16.1.1's `entryFor`
 * reads a source. With no entry recorded, the bond's `entryName` is the fallback.
 *
 * @param {{entryUuid?: string|null, entryName?: string|null}} bond
 * @returns {string|null}  a key of `BOUND_DEMON_NUMBERS`
 */
export function demonRoleEntry({ entryUuid = null, entryName = null } = {}) {
  const id = BESTIARY_UUID.exec(String(entryUuid ?? ""))?.[1] ?? null;
  if (id) return Object.hasOwn(BOUND_DEMON_IDS, id) ? BOUND_DEMON_IDS[id] : null;
  return Object.hasOwn(BOUND_DEMON_NUMBERS, String(entryName ?? "")) ? entryName : null;
}

const isNum = v => typeof v === "number" && Number.isFinite(v);

/**
 * The changes that bring a bound demon from its STORED block to `BOUND_DEMON_NUMBERS`' target: each one
 * the target less the stored base read at the sync, so a GM's edit to the block moves the effect with it
 * and the two never drift. Every change is an `add`, never an `override`, so Demonic Embrace's Health and
 * Demonic Aegis's Armor Points and Ward still land on top, and the tier step after it. A Ward on a school
 * the block does not print and the attack Bonus are `final` (`NpcData` seeds an unprinted school at 0 and
 * assigns `attackBonus` in `prepareDerivedData`); a score is `initial`, because `NpcData` reads the
 * modifier off the score's total after it. A location or a score the block does not hold (null) is left
 * alone. Empty for an entry the table does not name, or a creature already at every target.
 *
 * @param {string|null} entry  a key of `BOUND_DEMON_NUMBERS`, as `demonRoleEntry` reads it off the bond
 * @param {{health?: number, defense?: number, ap?: object, ward?: object, abilities?: object,
 *   attack?: {bonus?: number, damage?: number}|null}} base  the creature's stored numbers
 * @returns {object[]}
 */
export function demonRoleChanges(entry, base = {}) {
  const target = Object.hasOwn(BOUND_DEMON_NUMBERS, String(entry ?? "")) ? BOUND_DEMON_NUMBERS[entry] : null;
  if (!target) return [];
  const b = base ?? {};
  const out = [];
  const delta = (want, have) => (isNum(want) && isNum(have) ? want - have : 0);
  const health = delta(target.health, b.health);
  if (health) out.push(add("system.health.max", health));
  const defense = delta(target.defense, b.defense);
  if (defense) out.push(add("system.defense", defense));
  for (const [loc, want] of Object.entries(target.ap ?? {})) {
    const n = delta(want, b.ap?.[loc]);
    if (n) out.push(add(`system.ap.${loc}`, n));
  }
  for (const [school, want] of Object.entries(target.ward ?? {})) {
    const printed = isNum(b.ward?.[school]);
    const n = want - (printed ? b.ward[school] : 0);
    if (n) out.push(printed ? add(`system.ward.${school}`, n) : { key: `system.ward.${school}`, type: "add", value: n, phase: "final" });
  }
  for (const [score, want] of Object.entries(target.abilities ?? {})) {
    const n = delta(want, b.abilities?.[score]);
    if (n) out.push(add(`system.abilities.${score}.value`, n));
  }
  const bonus = delta(target.attack?.bonus, b.attack?.bonus);
  const damage = delta(target.attack?.damage, b.attack?.damage);
  if (damage) out.push(add("system.damageBonus", damage));
  if (bonus) out.push({ key: "system.attackBonus", type: "add", value: bonus, phase: "final" });
  return out;
}

/**
 * The stored numbers `demonRoleChanges` reads, off a creature's `_source.system`: never the prepared
 * data, which already carries the effect and would read the target as the base.
 *
 * @param {object} sys  the stored system
 */
export function demonRoleBase(sys = {}) {
  const s = sys ?? {};
  const first = Array.isArray(s.attacks) ? s.attacks[0] ?? null : null;
  return {
    health: s.health?.max ?? null,
    defense: s.defense ?? null,
    ap: { ...(s.ap ?? {}) },
    ward: { ...(s.ward ?? {}) },
    abilities: Object.fromEntries(Object.entries(s.abilities ?? {}).map(([k, a]) => [k, a?.value ?? null])),
    attack: first ? { bonus: first.bonus ?? null, damage: first.damage ?? null } : null
  };
}

/**
 * The effects the owner's talents lay on a bound creature, one per talent,
 * as v14 changes on the creature's stored numbers. `owner` is a snapshot:
 * the Health maximum, the tier, whether Wild Bond is held, whether the
 * Warlock stands in Metamorphosis. `encounter` names the buffs switched on
 * for this fight, by talent identifier, with the rank paid.
 *
 * **THE TINKER'S CONSTRUCTS** (the Legacy branches' door 6) take one row per
 * `constructs` talent that gives them a number - Reinforced Plating's Health and
 * Armor Point, Engineering Upgrade's damage - keyed by the talent, and the Gnomish
 * Battle Rig's tier while the owner wears it (`owner.shapeKind`; *While you wear it,
 * your constructs add your tier to their damage*).
 *
 * **A BOUND ATTACK PATCH** (door 20: 04's Serpent Ward, *Your Searing totem spits
 * venom. Its attack deals Nature damage rather than Fire*): a `boundAttack` row
 * naming the kind and the creature (`match`, a word of its name) overrides the
 * creature's attack school and, where it names one, the form its strike is drawn as
 * - two derived scalars `NpcData` seeds empty (`system.attackSchool`,
 * `system.attackForm`), in the `final` phase. What the hit lays is read at the
 * attack door off the same row (`boundAttacksFor`).
 *
 * @returns {Array<{talent: string, label: string, encounter: boolean, changes: object[]}>}
 */
export function boundEffects(kind, owner = {}, talents = [], creature = {}, encounter = {}, rowOf = talentEffect) {
  const out = [];
  const third = Math.floor((Number(owner.healthMax) || 0) / 3);
  const tier = Number(owner.tier) || 1;
  const ap = creature.ap ?? {};
  const present = locations.filter(l => ap[l] !== null && ap[l] !== undefined);
  const push = (talent, label, changes, isEncounter = false) => {
    if (changes.length) out.push({ talent, label, encounter: isEncounter, changes });
  };

  if (kind === "companion") {
    const bonded = rankOf(talents, "bonded");
    if (bonded) push("bonded", "AZEROTH.Bound.Effect.Bonded", [add("system.health.max", third * bonded)]);
    const hardy = rankOf(talents, "hardy-companion");
    if (hardy) push("hardy-companion", "AZEROTH.Bound.Effect.HardyCompanion", present.map(l => add(`system.ap.${l}`, hardy)));
    const wrath = Number(encounter?.["bestial-wrath"]) || 0;
    if (wrath) push("bestial-wrath", "AZEROTH.Bound.Effect.BestialWrath", [add("system.damageBonus", 2 * wrath)], true);
    if (owner.wildBond) push("wild-bond", "AZEROTH.Bound.Effect.WildBond", [add("system.damageBonus", 5), override("system.sunders", true)]);
    // 02's Aspect of the Beast (the Ranger rework): `owner.beastDamage`, the owner's reading of the Aspect held.
    const beast = Math.max(0, Math.trunc(Number(owner.beastDamage)) || 0);
    if (beast) push("aspect-beast", "AZEROTH.Bound.Effect.AspectBeast", [add("system.damageBonus", beast)]);
    if (rankOf(talents, "master-of-wilds") && creature.weightClass && creature.tier) {
      // "The stat block one tier above its own": 14 prints no beast at two
      // tiers, so the band's own deltas stand in (D-643).
      const now = bandFor({ weightClass: creature.weightClass, tier: creature.tier });
      const up = bandFor({ weightClass: creature.weightClass, tier: creature.tier + 1 });
      if (up.tier !== now.tier) {
        push("master-of-wilds", "AZEROTH.Bound.Effect.MasterOfWilds", [
          add("system.health.max", up.health - now.health),
          add("system.defense", up.defense - now.defense),
          add("system.damageBonus", up.damage - now.damage)
        ]);
      }
    }
  }

  if (kind === "demon") {
    // **THE BOUND DEMON'S NUMBERS** (02's table, D-2234): the role, off the entry the creature was made
    // from (`creature.entryUuid`, the bond's name `creature.entry` where it records none) and its stored
    // block (`creature.base`). Only while bound: the wild block in 14 is never changed.
    const roleEntry = demonRoleEntry({ entryUuid: creature.entryUuid ?? null, entryName: creature.entry ?? null });
    const role = demonRoleChanges(roleEntry, creature.base ?? {});
    if (role.length) push("demon-role", "AZEROTH.Bound.Effect.DemonRole", role);
    // **THE OWNER'S TIER** (D-2234): 13 §5's step a tier above the block's own, on the Damage
    // Rating and the attack Bonus. The Bonus is `final`: `NpcData#prepareDerivedData` ASSIGNS
    // `system.attackBonus` from the passives, so an `initial` add would be written over. The
    // Damage Rating is a stored field the model only adds to, so it takes the default phase.
    // Omitted where the step is 0, so a demon at its owner's tier carries no empty effect, and
    // where the creature names no tier at all (Master of Wilds' guard above): nothing is guessed.
    const step = creature.tier ? demonTierStep(tier, creature.tier) : { damage: 0, bonus: 0 };
    if (step.damage || step.bonus) {
      push("demon-tier", "AZEROTH.Bound.Effect.DemonTier", [
        ...(step.damage ? [add("system.damageBonus", step.damage)] : []),
        ...(step.bonus ? [{ key: "system.attackBonus", type: "add", value: step.bonus, phase: "final" }] : [])
      ]);
    }
    const embrace = rankOf(talents, "demonic-embrace");
    if (embrace) push("demonic-embrace", "AZEROTH.Bound.Effect.DemonicEmbrace", [add("system.health.max", third * embrace)]);
    const aegis = rankOf(talents, "demonic-aegis");
    // **AND AT RANK 2, WARD 1 AGAINST THE SCHOOL CHOSEN** (04: *At rank 2 it gains
    // Ward 1 against Fel or against Shadow, chosen when you summon it*; D-775): the
    // bond's own `school`, written at the summoning. In the `final` phase, where
    // `NpcData` seeds a school the block does not print at 0 (D-755) - an `add` on
    // a school the stored map lacks is refused as NaN in the `initial` one.
    const aegisSchool = aegis >= AEGIS_WARD.rank && AEGIS_WARD.schools.includes(creature.school) ? creature.school : null;
    if (aegis) {
      push("demonic-aegis", "AZEROTH.Bound.Effect.DemonicAegis", [
        ...present.map(l => add(`system.ap.${l}`, aegis)),
        ...(aegisSchool ? [{ key: `system.ward.${aegisSchool}`, type: "add", value: AEGIS_WARD.ward, phase: "final" }] : [])
      ]);
    }
    const empowered = Number(encounter?.["demonic-empowerment"]) || 0;
    if (empowered) push("demonic-empowerment", "AZEROTH.Bound.Effect.DemonicEmpowerment", [add("system.damageBonus", 2 * empowered)], true);
    if (rankOf(talents, "demonic-ascendance") && owner.inMetamorphosis) {
      push("demonic-ascendance", "AZEROTH.Bound.Effect.DemonicAscendance", [add("system.damageBonus", tier)]);
    }
  }

  if (kind === "totem") {
    const flame = rankOf(talents, "call-of-flame");
    if (flame && /searing/i.test(creature.name ?? "")) push("call-of-flame", "AZEROTH.Bound.Effect.CallOfFlame", [add("system.damageBonus", flame)]);
  }

  if (kind === "construct") {
    // One row a talent, its numbers at its rank (`rules/constructs.mjs` reads the
    // same rows for the capacity and the shared turn).
    for (const t of [...(talents ?? [])].sort((a, b) => String(a.identifier).localeCompare(String(b.identifier)))) {
      if (!((Number(t?.taken) || 0) > 0)) continue;
      const given = constructsFor([t], { tier }, rowOf);
      if (!given.by.length) continue;
      const changes = [];
      if (given.health) changes.push(add("system.health.max", given.health));
      if (given.ap) for (const l of present) changes.push(add(`system.ap.${l}`, given.ap));
      if (given.damage) changes.push(add("system.damageBonus", given.damage));
      if (changes.length) out.push({ talent: t.identifier, label: "AZEROTH.Bound.Effect.ConstructTalent", name: t.name ?? "", encounter: false, changes });
    }
    // The Gnomish Battle Rig worn: *your constructs add your tier to their damage*.
    const rig = SHAPE_KINDS.battlerig;
    if (owner.shapeKind === "battlerig" && rig?.boundDamage) {
      const n = Math.max(0, Math.trunc(Number(evaluateExpression(String(rig.boundDamage), { tier }))) || 0);
      if (n) push("battle-rig", "AZEROTH.Bound.Effect.BattleRig", [add("system.damageBonus", n)]);
    }
  }

  // **THE NECROMANCER'S RAISED DEAD** (finding 17; Phase 4c-T): 04's Ghoul Frenzy, Commander of Bone
  // and their Empowered surges, and Bone Vanguard on a skeleton that leads - off the creature's 14
  // entry (`creature.entry`), the owner's lead (`owner.hordeLead`) and its surges (`owner.surges`).
  if (kind === "raised") {
    for (const row of raisedTalentRows({ entry: creature.entry ?? creature.name ?? null, isLead: Boolean(creature.id) && owner.hordeLead === creature.id, talents, surges: owner.surges ?? [] })) out.push(row);
  }

  // **A BOUND ATTACK PATCH** (door 20): the school, and the strike's form where named.
  for (const row of boundAttacksFor(talents, { kind, name: creature.name ?? "" }, rowOf)) {
    const changes = [];
    if (row.school) changes.push({ key: "system.attackSchool", type: "override", value: row.school, phase: "final" });
    if (row.form) changes.push({ key: "system.attackForm", type: "override", value: row.form, phase: "final" });
    if (changes.length) out.push({ talent: row.identifier, label: "AZEROTH.Bound.Effect.AttackPatch", name: row.name, encounter: false, changes });
  }

  return out;
}

/** The bound attack patch's change vocabulary: the schools an attack may be made of. */
const ATTACK_PATCH_SCHOOLS = Object.freeze(["fire", "frost", "arcane", "holy", "shadow", "nature", "fel"]);

/**
 * **WHAT THE OWNER'S TALENTS DO TO A BOUND CREATURE'S ATTACK** (door 20: 04's Serpent
 * Ward): every taken `boundAttack` row naming this kind and a word of this creature's
 * name (`match`), at its rank - the school its attack deals, the strike form it is
 * drawn as, and what its hit lays (`lays`: `{condition, value, until, shed,
 * minRank}`, *a creature it hits is **Poisoned** 1, and the DC to shed it is your
 * Spell DC. At rank 2 that creature is also **Slowed** until the end of its next
 * turn*). Sorted by identifier.
 *
 * @param {Array} talents  the OWNER's
 * @param {{kind: string, name?: string}} o  the creature's bound kind and its name
 * @param {Function} [rowOf]
 * @returns {Array<{identifier: string, name: string, school: string|null, form: string|null,
 *   lays: Array<{condition: string, value: number|null, until: string|null, shed: string|null}>}>}
 */
export function boundAttacksFor(talents = [], { kind = null, name = "" } = {}, rowOf = talentEffect) {
  const out = [];
  for (const t of talents ?? []) {
    const rank = Math.trunc(Number(t?.taken)) || 0;
    if (!(rank > 0)) continue;
    const row = rowOf(t.className, t.identifier, t.race ?? null)?.boundAttack ?? null;
    if (!row || typeof row !== "object" || row.kind !== kind) continue;
    if (row.match && !String(name ?? "").toLowerCase().includes(String(row.match).toLowerCase())) continue;
    const lays = (Array.isArray(row.lays) ? row.lays : [])
      .filter(l => l && typeof l.condition === "string" && /^[a-z]+$/.test(l.condition) && rank >= (Math.trunc(Number(l.minRank)) || 1))
      .map(l => ({
        condition: l.condition,
        value: Number.isInteger(l.value) && l.value > 0 ? l.value : null,
        until: typeof l.until === "string" && l.until ? l.until : null,
        shed: l.shed === "spellDc" ? "spellDc" : null,
        // *a creature it hits that is not already Poisoned* (04's Serpent Ward; the class talent
        // audit, D-1887): a condition the creature already holds is not laid again.
        ...(typeof l.unless === "string" && /^[a-z]+$/.test(l.unless) ? { unless: l.unless } : {})
      }));
    out.push({
      identifier: String(t.identifier), name: String(t.name ?? ""),
      school: ATTACK_PATCH_SCHOOLS.includes(row.school) ? row.school : null,
      form: typeof row.form === "string" && /^[a-z][a-zA-Z0-9-]*$/.test(row.form) ? row.form : null,
      lays
    });
  }
  return out.sort((a, b) => a.identifier.localeCompare(b.identifier));
}

/**
 * **04's GRAVE BOND, READ BY ROW** (door 26): whether the Companion may bond a
 * Mindless Undead, and the Test that binds it - `graveBond {resist}` - or null.
 *
 * @param {Array} talents
 * @param {Function} [rowOf]
 * @returns {{name: string, resist: string}|null}
 */
export function graveBondFor(talents = [], rowOf = talentEffect) {
  for (const t of [...(talents ?? [])].sort((a, b) => String(a.identifier).localeCompare(String(b.identifier)))) {
    if (!((Number(t?.taken) || 0) > 0)) continue;
    const row = rowOf(t.className, t.identifier, t.race ?? null)?.graveBond ?? null;
    if (!row || typeof row !== "object") continue;
    return { name: String(t.name ?? ""), resist: ["body", "reflex", "spirit"].includes(row.resist) ? row.resist : "spirit" };
  }
  return null;
}

/**
 * **THE CREATURES THAT RESISTED A GRAVE BOND, ON THE BONDER** (02's Companion: *On a
 * failure that beast will not be tried again*; the B2 review): 04's Grave Bond's Test
 * stands in place of the Handling Test, so a creature that RESISTS it is a failure of
 * the bond, and it was tried again for nothing until it bound. The flag holds the uuid
 * the pick named - a world creature's own, or 14's entry where the pick was the entry
 * (MY READING, for the lead: an entry names no one creature, so the entry is greyed) -
 * and the Companion's menu greys each in words.
 */
export const GRAVE_BOND_RESISTED_FLAG = "graveBondResisted";

/**
 * The resisted list as it stands, cleaned: uuids, sorted, once each.
 *
 * @param {unknown} raw  the bonder's flag
 * @returns {string[]}
 */
export function resistedBonds(raw) {
  return [...new Set((Array.isArray(raw) ? raw : []).filter(u => typeof u === "string" && u))].sort();
}

/**
 * The resisted list once another creature has resisted.
 *
 * @param {unknown} raw
 * @param {string|null} uuid
 * @returns {string[]}
 */
export function withResistedBond(raw, uuid) {
  return resistedBonds([...resistedBonds(raw), ...(typeof uuid === "string" && uuid ? [uuid] : [])]);
}

/**
 * **WHAT THE OWNER'S EQUIPPED SIGNATURES LAY ON A BOUND CREATURE** (D-698).
 *
 * Four Ahn'Qiraj set bonuses are *increases your pet's damage*, and D-643's
 * bond is what a pet is here. They are rows in `boundEffects`' own shape, so
 * `syncBoundFor` diffs them beside the talents with no second path — the key
 * is the ITEM rather than a talent identifier, which is what keeps the two
 * apart in the diff.
 *
 * A creature of any kind takes them: the sentence says *every creature you
 * have bound*, where a talent's row names the companion, the demon or the
 * totem.
 *
 * @param {Array<{key: string, name: string, damage: number}>} sources
 *   `signatureEffects().bound`
 * @returns {Array<{talent: string, label: string, name: string, encounter: boolean, changes: object[]}>}
 */
export function boundSignatureEffects(sources = [], { creatureType = null } = {}) {
  const out = [];
  const type = typeof creatureType === "string" ? creatureType.toLowerCase().split(/\s|\(/)[0] : null;
  for (const source of sources) {
    const damage = Math.trunc(Number(source?.damage) || 0);
    if (!source?.key || damage <= 0) continue;
    // **ONE KIND OF BOUND CREATURE** (08 §20's Master of the Shadow Council: *A demon
    // bound to a Warlock holding it*; D-911): a row naming a type reaches that type alone.
    if (source.creatureType && source.creatureType !== type) continue;
    out.push({
      talent: `signature:${source.key}`,
      label: "AZEROTH.Bound.Effect.Signature",
      name: source.name ?? "",
      encounter: false,
      changes: [add("system.damageBonus", damage)]
    });
  }
  return out;
}

/** Health after its maximum moved: full stays full, else clamped. */
export function healthAfterMaxChange(value, oldMax, newMax) {
  const v = Number(value) || 0;
  const was = Number(oldMax) || 0;
  const now = Math.max(0, Number(newMax) || 0);
  if (v >= was) return now;
  return Math.min(v, now);
}

/**
 * The six totems 14 prints no block for (02 §7, D-526): 1 Health, 0 Armor
 * Points, no Defense, standing where they were planted. Nothing invented:
 * the numbers are the feature's own.
 */
/**
 * **A DRAGONLING'S BLOCK** (08 §13, Phase 12; MY READING, every number labelled): 08 gives its Health and what it
 * attacks for (*It has 8 Health and attacks for 2*) and nothing else, so its Defense, Armor Points and attack Bonus
 * are 13 §5's Tier 1 Standard floor (`bestiary.mjs#bandFor`), and its size, type, Speed, flight and attributes are
 * 14's Mechanical Dragonling's (the Tinker's, a Small Construct, Mindless, 20 ft and flying, Str 16, Dex 16, Con 14,
 * Wis 10), never its Health, Defense or attacks. Its one attack is *Claws*, melee, for 08's number.
 *
 * @param {{name: string, health: number, damage: number}} o
 */
export function deviceGuardBlock({ name = "", health = 1, damage = 0 } = {}) {
  const band = bandFor({ weightClass: "standard", tier: 1 });
  const h = Math.max(1, Math.trunc(Number(health)) || 1);
  return {
    weightClass: "standard",
    tier: 1,
    creatureType: "construct",
    typeMarker: "Mindless",
    size: "small",
    health: { value: h, max: h },
    defense: band.defense,
    ap: { body: band.ap, head: band.ap, limb: band.ap },
    speed: 20,
    flies: true,
    initiative: 13,
    threatShare: band.share,
    abilities: { str: { value: 16 }, dex: { value: 16 }, con: { value: 14 }, int: { value: null }, wis: { value: 10 }, cha: { value: null } },
    attacks: [{ name: "Claws", bonus: band.bonus, damage: Math.max(0, Math.trunc(Number(damage)) || 0), traits: [], range: null }],
    resilience: ["body"],
    creatureAbilities: [],
    behavior: ""
  };
}

export function totemBlock({ name = "", description = "", tier = 1 } = {}) {
  return {
    weightClass: "chaff",
    tier: Math.max(1, Math.min(4, Math.trunc(Number(tier)) || 1)),
    creatureType: "elemental",
    size: "small",
    health: { value: 1, max: 1 },
    defense: 0,
    ap: { body: 0, head: null, limb: null },
    speed: 0,
    initiative: 0,
    threatShare: 0,
    attacks: [],
    creatureAbilities: [{ name, description }],
    behavior: ""
  };
}
