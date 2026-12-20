/**
 * A creature's ability, automated (D-647). Pure: no Foundry.
 *
 * 14 prints an ability as prose and the block states the rule (D-533). The
 * descriptor beside it is what pressing Use does - in `rules/class-features`'
 * vocabulary, so a creature's ability and a class feature post the same
 * card: an action rung, a cost off one of the creature's two pools, a
 * Casting Test, a DC, uses, a heal, damage of a type, the target's Resist,
 * an attack, an area, a condition inflicted, a note. `kind: "none"` is the
 * absence; a pack creature is prose only and the generator seeds a
 * descriptor from the words on demand - only where the words are
 * unambiguous, one number, one school, one condition.
 */

import { AZEROTH } from "../config.mjs";
import { FIREGUARD } from "./fireguard.mjs";
import { injuryConditions } from "./injuries.mjs";
import { CUTTING_GEAR } from "./escapes.mjs";
import { standardDC } from "./modifiers.mjs";
import { MANA_SHOCK } from "./mana-surge.mjs";
import { parseGrant } from "./grants.mjs";
import { DISEASES, diseaseByName } from "./afflictions.mjs";
// 08 §7's Greater School enchantment and 08 §5's Pierce, in one place for the
// creature's attack row and the character's weapon alike.
import { weaponDamageSpec } from "./damage-spec.mjs";
// What an ability's Test governs, in 14's words (the B8a2 pass).
import { abilityGoverns, abilityHalvesOnPass, abilityNoneOnPass } from "./resisted.mjs";
// The repository's one sentence splitter (CLAUDE.md §4, D-722).
import { sentences } from "./spell-effects.mjs";
// 14 §1's Boss Actions (D-809): the plan a row carries beyond the descriptor.
import { cleanBossPlan, hasPlan } from "./boss-actions.mjs";

export const ABILITY_KINDS = Object.freeze(["none", "attack", "test", "spell", "heal", "utility", "passive", "summon"]);

/** The descriptor with nothing set. */
export function emptyAutomation() {
  return {
    kind: "none",
    // WHY THIS IS STILL PROSE (D-691). One of `AZEROTH.abilityReasons`, or
    // "" for an entry nobody has read. Only meaningful at `kind: "none"`.
    reason: "",
    action: null,
    cost: { pool: null, amount: null },
    casting: false,
    dc: null,
    uses: { max: null, value: null, per: null },
    heal: null,
    // `half`: a passed Test takes half of it; `onFail`: a passed Test takes none of it (the
    // B8a2 pass; the B6 and B8a marks on a spell's and a feature's damage), off 14's words.
    damage: { amount: null, type: null, half: false, onFail: false },
    resist: null,
    attack: { bonus: null, damage: null, traits: [] },
    area: "",
    // `onFail`: the Test governs it - a failure lands it at once and a pass leaves it off
    // (the lead: *"Land automatically"*; the B8a2 pass).
    inflicts: { condition: null, value: null, until: null, onFail: false },
    spell: "",
    note: "",
    // Standing, never pressed (D-691). `grants` are 08 §6 grant sentences and
    // parse through `rules/grants.mjs#parseGrant` exactly as an affix's do;
    // `refuses` are condition keys plus `AZEROTH.refusalExtras`; `senses` are
    // `AZEROTH.creatureSenses`; `when` gates the whole thing and re-derives on
    // every data preparation, with `near` carrying what `nearAlly` measures.
    passive: {
      grants: [],
      refuses: [],
      senses: [],
      when: null,
      near: { name: null, feet: null, count: null }
    },
    // More bodies on the field (D-691): the creature 14 names in bold, how
    // many, whose side, and when they start.
    summon: { entry: "", count: null, side: "summoner", from: "nextRound" },
    // Regeneration (D-691): Health at the start of each of its turns, gated by
    // `when` and withheld where it has taken `unless` damage since the end of
    // its last turn.
    tick: { heal: null, when: null, unless: null },
    // D12: a venom or a disease the ability lays on a failed Test. ADDITIVE
    // (Phase 4): the routing of the abilities handled by name is unchanged;
    // `kind` is "poison" | "disease" or null.
    afflict: { kind: null, key: null, name: null, dc: null, resilience: null, value: null }
  };
}

const num = v => {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? n : null;
};
const oneOf = (v, keys) => (typeof v === "string" && keys.includes(v) ? v : null);
const strings = v => (Array.isArray(v) ? v.map(x => String(x)).filter(Boolean) : []);

/**
 * A stored descriptor made valid: a value outside its vocabulary is nulled
 * rather than refusing the document, and a missing descriptor is the empty
 * one. Runs in `migrateData` before the `choices` can refuse.
 */
export function cleanAutomation(raw) {
  const out = emptyAutomation();
  if (!raw || typeof raw !== "object") return out;
  out.kind = oneOf(raw.kind, ABILITY_KINDS) ?? "none";
  out.reason = oneOf(raw.reason, Object.keys(AZEROTH.abilityReasons)) ?? "";
  out.passive = {
    // A sentence `parseGrant` cannot read is dropped rather than carried,
    // the way a value outside a vocabulary is nulled.
    grants: strings(raw.passive?.grants).filter(g => parseGrant(g) !== null),
    refuses: strings(raw.passive?.refuses).filter(r => r in AZEROTH.conditions || r in AZEROTH.refusalExtras),
    senses: strings(raw.passive?.senses).filter(s => s in AZEROTH.creatureSenses),
    when: oneOf(raw.passive?.when, Object.keys(AZEROTH.passiveWhen)),
    near: {
      name: typeof raw.passive?.near?.name === "string" && raw.passive.near.name ? raw.passive.near.name : null,
      feet: num(raw.passive?.near?.feet),
      count: num(raw.passive?.near?.count)
    }
  };
  out.summon = {
    entry: typeof raw.summon?.entry === "string" ? raw.summon.entry : "",
    count: num(raw.summon?.count),
    side: oneOf(raw.summon?.side, Object.keys(AZEROTH.summonSides)) ?? "summoner",
    from: oneOf(raw.summon?.from, Object.keys(AZEROTH.summonFrom)) ?? "nextRound"
  };
  out.tick = {
    heal: num(raw.tick?.heal),
    when: oneOf(raw.tick?.when, Object.keys(AZEROTH.passiveWhen)),
    // A damage type, meaning "has taken this since the end of its last turn".
    unless: oneOf(raw.tick?.unless, Object.keys(AZEROTH.damageTypes))
  };
  out.afflict = {
    kind: oneOf(raw.afflict?.kind, ["poison", "disease"]),
    key: typeof raw.afflict?.key === "string" && raw.afflict.key ? raw.afflict.key : null,
    name: typeof raw.afflict?.name === "string" && raw.afflict.name ? raw.afflict.name : null,
    dc: num(raw.afflict?.dc),
    resilience: oneOf(raw.afflict?.resilience, Object.keys(AZEROTH.resiliences)),
    value: num(raw.afflict?.value)
  };
  out.action = oneOf(raw.action, Object.keys(AZEROTH.actions));
  out.cost = { pool: oneOf(raw.cost?.pool, Object.keys(AZEROTH.npcPoolKinds)), amount: num(raw.cost?.amount) };
  out.casting = raw.casting === true;
  out.dc = num(raw.dc);
  out.uses = { max: num(raw.uses?.max), value: num(raw.uses?.value), per: oneOf(raw.uses?.per, Object.keys(AZEROTH.abilityUsesPer)) };
  out.heal = num(raw.heal);
  out.damage = {
    amount: num(raw.damage?.amount), type: oneOf(raw.damage?.type, Object.keys(AZEROTH.damageTypes)),
    half: raw.damage?.half === true, onFail: raw.damage?.onFail === true
  };
  out.resist = oneOf(raw.resist, Object.keys(AZEROTH.resiliences));
  out.attack = {
    bonus: num(raw.attack?.bonus), damage: num(raw.attack?.damage),
    traits: Array.isArray(raw.attack?.traits) ? raw.attack.traits.map(t => String(t)).filter(Boolean) : []
  };
  out.area = typeof raw.area === "string" ? raw.area : "";
  out.inflicts = {
    condition: oneOf(raw.inflicts?.condition, Object.keys(AZEROTH.conditions)),
    value: num(raw.inflicts?.value), until: oneOf(raw.inflicts?.until, Object.keys(AZEROTH.untilKinds)),
    onFail: raw.inflicts?.onFail === true
  };
  out.spell = typeof raw.spell === "string" ? raw.spell : "";
  out.note = typeof raw.note === "string" ? raw.note : "";
  // **WHAT A BOSS ACTION DOES BEYOND THE DESCRIPTOR** (D-809): `rules/boss-actions.mjs
  // #cleanBossPlan`, carried only where it holds something, so the 600-odd rows that
  // carry none keep their stored shape byte for byte.
  const plan = cleanBossPlan(raw.plan);
  if (Object.keys(plan).length) out.plan = plan;
  return out;
}

/** Whether Use does anything. */
export function hasAutomation(automation) {
  return Boolean(automation?.kind) && automation.kind !== "none";
}

/**
 * Whether there is a button to press (D-691). A `passive` is standing: it is
 * enforced by data preparation and nobody uses it, so a Use control on its
 * row would do nothing at all - which is the shape D-681 keeps finding.
 */
export function isPressable(automation) {
  return hasAutomation(automation) && automation.kind !== "passive";
}

/**
 * The words, without the markup. BOTH KINDS OF MARKUP: the parser reads a
 * chapter paragraph in markdown and the pack stores it as HTML, and every
 * regex here has to see the same sentence either way. `**` was left in place
 * for a version, which is why the summon reader found the creature in the
 * pack and not in the chapter it was parsing (D-691).
 */
const plain = html => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
const distinct = values => [...new Set(values)];

/* -------------------------------------------- */
/*  What the prose says, only where it is plain  */
/* -------------------------------------------- */

/** The count words 14 opens a summon with, and `A`/`An` for one. */
const COUNTS = Object.freeze({ a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 });

/**
 * Abilities whose rule is a NUMBER THE BLOCK ALREADY CARRIES, named the way
 * D-530 names them - structurally, by the ability's own label. **Winged** is
 * `system.flies`, read off the Speed row and printed as the tier's flying
 * pace; sixteen blocks carry it and its prose is deliberately atmospheric.
 */
const ON_THE_BLOCK = new Set([
  "Winged",
  // **DEFENSELESS IS THE TOTEM'S DEFENSE 0, AP 0 AND HEALTH 1** (D-707: *six Defenseless
  // paragraphs whose rule is the Health and Defense already on the block*). Recorded as
  // `narrative` until the bestiary audit, which said the words state no mechanic; they state
  // three, and the block carries all three.
  "Defenseless",
  // **14's KURZEN JUNGLE FIGHTER CARRIES A SHIELD** (the lead's 786; O-793): the Block it gives
  // and its 6 are `rules/blocks.mjs#CREATURE_BLOCKS`, read by `blockFor` off this label. It was
  // recorded as `narrative`, a mechanic nothing carries.
  "Kurzen Jungle Fighter Improved Blocking"
]);

/**
 * **ABILITIES ANOTHER DOOR READS BY THEIR OWN NAME**, which the seed must not
 * read flat (the Legacy branches; D-781's constructs and battle rig):
 *
 * - **Cutting Gear** (the lead: *"Give constructs a trait or ability that allows
 *   them to end one Entangled condition per turn no action required."*) is
 *   `rules/escapes.mjs#CUTTING_GEAR`, pressed from the Traits row and routed by
 *   this name before the descriptor is read (`workflows.useAbility`). Read flat,
 *   *ends one **Entangled** condition on itself* seeded an Entangled the
 *   construct LAYS - D-691's Netherborn fault, a button on the wrong creature.
 * - **Ejector Seat** (14's Gnomish Battle Rig: *When the rig drops to 0 Health,
 *   its pilot is thrown to a space within 20 feet and lands **Prone***) is the
 *   PILOT's fall, never a target's: the rig's end at 0 Health is the shape's own
 *   rule (`rules/shapes.mjs#SHAPE_KINDS.battlerig`) and where the pilot lands is
 *   the table's. Read flat it seeded a Prone the rig inflicts.
 */
const OWN_DOOR = Object.freeze({
  "Fireguard Immolate": Object.freeze({ kind: "utility", action: FIREGUARD.immolate.action, dc: FIREGUARD.immolate.dc,
    cost: { pool: "power", amount: FIREGUARD.immolate.mana } }),
  "Fireguard Fire Blast": Object.freeze({ kind: "utility", action: FIREGUARD.blast.action, dc: FIREGUARD.blast.dc,
    cost: { pool: "power", amount: FIREGUARD.blast.mana } }),
  // Use opens the GM reset dialog; the burst itself only runs on death.
  "Dying Mind": Object.freeze({ kind: "utility", action: "free" }),
  "Unraveling Mana": Object.freeze({ kind: "utility", action: "free" }),
  "Aberration Arcane Blast": Object.freeze({ kind: "utility", action: "action", dc: 17, cost: { pool: "power", amount: 3 } }),
  "Obsidian Reservoir": Object.freeze({ kind: "utility", action: "free" }),
  // Actor.hasExtraAttack reads this named passive; the ordinary Attack
  // workflow performs two rolls without adding Actions or Reaction attacks.
  "Multiattack (Double Attack)": Object.freeze({ kind: "passive" }),
  // Actor#hasExtraAttack supplies the two-roll budget; the NPC attack door
  // enforces Shifting Aggression before each normal melee roll.
  "Extra Attack": Object.freeze({ kind: "passive" }),
  "Shifting Aggression": Object.freeze({ kind: "passive" }),
  // The confirmed melee-hit GM query resolves the blast and destroys its source.
  "Contact Detonation": Object.freeze({ kind: "passive" }),
  // The confirmed melee-hit query owns the proc; its timed carrier owns pain.
  "Curse of the Bleakheart": Object.freeze({ kind: "passive" }),
  "Made of Fire": Object.freeze({ kind: "passive" }),
  "Virulent Poison": Object.freeze({ kind: "passive" }),
  "Drain Mana": Object.freeze({ kind: "utility", action: "action", dc: 20 }),
  "Obsidian Purge": Object.freeze({ kind: "utility", action: "action", dc: 20, cost: { pool: "power", amount: 12 } }),
  "Pack Rekindling": Object.freeze({ kind: "utility", action: "free" }),
  "Ancient Special": Object.freeze({ kind: "utility", action: "free" }),
  "Serrated Bite": Object.freeze({ kind: "utility", action: "half", uses: { max: 1, value: 1, per: "short" } }),
  "Nullify Mana": Object.freeze({ kind: "utility", action: "action", cost: { pool: "mana", amount: 2 }, dc: 15, uses: { max: 1, value: 1, per: "short" } }),
  "Dire Growl": Object.freeze({ kind: "utility", action: "half", dc: 16, uses: { max: 1, value: 1, per: "short" } }),
  "Sonic Burst": Object.freeze({ kind: "utility", action: "action", dc: 17, uses: { max: 1, value: 1, per: "short" } }),
  "Smash": Object.freeze({ kind: "utility", action: "action", dc: 18, uses: { max: 1, value: 1, per: "short" } }),
  "Knock Away": Object.freeze({ kind: "utility", action: "half", dc: 18, uses: { max: 1, value: 1, per: "short" } }),
  "Plague Cloud": Object.freeze({ kind: "utility", action: "action", dc: 16, uses: { max: 1, value: 1, per: "short" } }),
  "Lightning Cloud": Object.freeze({ kind: "utility", action: "action", cost: { pool: "power", amount: 3 }, uses: { max: 1, value: 1, per: "short" } }),
  "Summon Earth Rumbler": Object.freeze({ kind: "utility", action: "action" }),
  "Summon Fire Elemental": Object.freeze({ kind: "utility", action: "action" }),
  "Summon Voidwalker Guardian": Object.freeze({ kind: "utility", action: "action" }),
  "Summon Imp Guardian": Object.freeze({ kind: "utility", action: "action" }),
  "Summon Hellcaller Guardian": Object.freeze({ kind: "utility", action: "action" }),
  "Raise Alarm": Object.freeze({ kind: "utility", action: "action" }),
  // Detection is reviewed by mobile-alert-detection before Raise Alarm pays.
  "Intruder Scanner": Object.freeze({ kind: "passive" }),
  "Backstab": Object.freeze({ kind: "passive" }),
  "Sneak": Object.freeze({ kind: "utility", action: "free" }),
  "Disarm": Object.freeze({ kind: "utility", action: "action" }),
  "Shield Slam": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "encounter" } }),
  "Whirlwind": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "encounter" } }),
  "Crushridge Kin": Object.freeze({ kind: "utility", action: null }),
  "Fallen-Kin Rage": Object.freeze({ kind: "utility", action: null }),
  "Call for Kin": Object.freeze({ kind: "passive", uses: { max: 1, value: 1, per: "encounter" } }),
  "Summon Carrion Scarab": Object.freeze({ kind: "utility", action: "action", uses: { max: 3, value: 3, per: "short" } }),
  "Searing Totem": Object.freeze({ kind: "utility", action: "half", cost: { pool: "power", amount: 2 } }),
  "Image Projection": Object.freeze({ kind: "utility", action: "action", cost: { pool: "power", amount: 4 }, uses: { max: 1, value: 1, per: "short" } }),
  "Tutor Silence": Object.freeze({ kind: "utility", action: "half", dc: 20, cost: { pool: "power", amount: 2 }, uses: { max: 1, value: 1, per: "short" } }),
  "Banshee Curse": Object.freeze({ kind: "utility", action: "action", dc: 17, cost: { pool: "power", amount: 2 } }),
  "Vilebranch Shrink": Object.freeze({ kind: "utility", action: "action", dc: 17, cost: { pool: "power", amount: 2 } }),
  "Tetanus": Object.freeze({ kind: "utility", action: "action", dc: 12 }),
  "Inner Fire": Object.freeze({ kind: "utility", action: "action", cost: { pool: "power", amount: 2 } }),
  "Anti-Magic Shield": Object.freeze({ kind: "utility", action: "action", cost: { pool: "power", amount: 3 }, uses: { max: 1, value: 1, per: "short" } }),
  "Death Singer Screech": Object.freeze({ kind: "utility", action: "half", dc: 17, cost: { pool: "power", amount: 2 }, uses: { max: 1, value: 1, per: "short" } }),
  "Cauterizing Flames": Object.freeze({ kind: "utility", action: "action", dc: 18, uses: { max: 1, value: 1, per: "short" } }),
  "Ground Stomp": Object.freeze({ kind: "utility", action: "action", dc: 18, uses: { max: 1, value: 1, per: "short" } }),
  "Ancient Hysteria": Object.freeze({ kind: "utility", action: "action", dc: 18, uses: { max: 1, value: 1, per: "short" } }),
  "Ancient Dread": Object.freeze({ kind: "utility", action: "action", dc: 18, uses: { max: 1, value: 1, per: "short" } }),
  "Ancient Despair": Object.freeze({ kind: "utility", action: "action", dc: 18, uses: { max: 1, value: 1, per: "short" } }),
  "Withering Heat": Object.freeze({ kind: "utility", action: "action", dc: 18, uses: { max: 1, value: 1, per: "short" } }),
  "Dredge Sickness": Object.freeze({ kind: "utility", action: "action", dc: 17, uses: { max: 1, value: 1, per: "short" } }),
  "Maggot Slime": Object.freeze({ kind: "utility", action: "half", dc: 15, uses: { max: 1, value: 1, per: "short" } }),
  "Maggot Goo": Object.freeze({ kind: "passive" }),
  "Wild Regeneration": Object.freeze({ kind: "utility", action: "action", cost: { pool: "power", amount: 3 }, uses: { max: 1, value: 1, per: "short" } }),
  "Jadefire": Object.freeze({ kind: "utility", action: "half", cost: { pool: "power", amount: 2 }, uses: { max: 1, value: 1, per: "short" } }),
  "Cause Insanity": Object.freeze({ kind: "utility", action: "action", dc: 20, cost: { pool: "power", amount: 4 }, uses: { max: 1, value: 1, per: "short" } }),
  "Qiraji Mind Flay": Object.freeze({ kind: "utility", action: "action", dc: 20, cost: { pool: "power", amount: 4 } }),
  "Sleep": Object.freeze({ kind: "utility", action: "action", dc: 18, cost: { pool: "power", amount: 2 } }),
  "Vampiric Aura": Object.freeze({ kind: "passive" }),
  "Sunder Armor": Object.freeze({ kind: "utility", action: "action", dc: 20 }),
  "Fist of Ragnaros": Object.freeze({ kind: "utility", action: "action", dc: 20, cost: { pool: "power", amount: 2 }, uses: { max: 1, value: 1, per: "short" } }),
  "Qiraji Mind Blast": Object.freeze({ kind: "utility", action: "action", dc: 20, cost: { pool: "power", amount: 3 } }),
  "Shadow Shock": Object.freeze({ kind: "utility", action: "action", dc: 20, cost: { pool: "power", amount: 3 } }),
  "Enveloping Winds": Object.freeze({ kind: "utility", action: "action", dc: 16, cost: { pool: "power", amount: 2 }, uses: { max: 1, value: 1, per: "short" } }),
  "Frost Shot": Object.freeze({ kind: "utility", action: "action", cost: { pool: "power", amount: 2 } }),
  "Sentinel Mortal Strike": Object.freeze({ kind: "utility", action: "action" }),
  "Sentinel Mending": Object.freeze({ kind: "passive" }),
  "Sentinel Pack": Object.freeze({ kind: "utility", action: "free" }),
  "Fire and Arcane Reflection": Object.freeze({ kind: "passive" }),
  "Shadow and Frost Reflection": Object.freeze({ kind: "passive" }),
  "Sentinel Enrage": Object.freeze({ kind: "passive" }),
  "Sentinel Thorns": Object.freeze({ kind: "passive" }),
  "Sentinel Shadow Storm": Object.freeze({ kind: "utility", action: "action", dc: 20 }),
  "Sentinel Thunderclap": Object.freeze({ kind: "utility", action: "action", dc: 20 }),
  "Sentinel Mana Burn": Object.freeze({ kind: "utility", action: "action", dc: 20 }),
  "Sentinel Knock Away": Object.freeze({ kind: "utility", action: "action", dc: 20 }),
  "Qiraji Cleave": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "short" } }),
  "Reaver Cleave": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "short" } }),
  "Guard Cleave": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "encounter" } }),
  "Ghoul Cleave": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "encounter" } }),
  "Ghoul Enrage": Object.freeze({ kind: "utility", action: "half", uses: { max: 1, value: 1, per: "encounter" } }),
  "Rending Claws": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "encounter" } }),
  "Flesh Rot": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "encounter" } }),
  "Mighty Blow": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "encounter" } }),
  "Royal Trample": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "encounter" } }),
  "Terrifying Roar": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "encounter" } }),
  "Geyser": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "encounter" } }),
  "Localized Toxin": Object.freeze({ kind: "utility", action: "action" }),
  "Chilled": Object.freeze({ kind: "utility", action: "action" }),
  "Enveloping Gale": Object.freeze({ kind: "utility", action: "action", dc: 17,
    cost: { pool: "power", amount: 3 }, uses: { max: 1, value: 1, per: "short" } }),
  "Blazing Wave": Object.freeze({ kind: "utility", action: "action", dc: 17,
    cost: { pool: "power", amount: 3 }, uses: { max: 1, value: 1, per: "short" } }),
  "Felguard Blast Wave": Object.freeze({ kind: "utility", action: "action", dc: 17,
    cost: { pool: "power", amount: 3 } }),
  "Searing Pulse": Object.freeze({ kind: "utility", action: "action", cost: { pool: "power", amount: 2 } }),
  "Flame Buffet": Object.freeze({ kind: "utility", action: "action", dc: 17, cost: { pool: "power", amount: 2 } }),
  "Crushing Knockdown": Object.freeze({ kind: "utility", action: "action", dc: 17,
    uses: { max: 1, value: 1, per: "short" } }),
  "Torment": Object.freeze({ kind: "utility", action: "half" }),
  "Lash of Pain": Object.freeze({ kind: "utility", action: "action", cost: { pool: "power", amount: 2 } }),
  "Lesser Invisibility": Object.freeze({ kind: "utility", action: "action", cost: { pool: "power", amount: 2 } }),
  "Paranoia": Object.freeze({ kind: "passive" }),
  "Spell Lock": Object.freeze({ kind: "utility", action: "reaction", dc: 14,
    uses: { max: 1, value: 1, per: "short" } }),
  // 14 section 11's Felguard (the class adjustment pass): a Reaction to a Casting Test within 30 feet, one Bane on
  // it. Offered in Spell Lock's window (`rules/spell-lock.mjs#AXE_TOSS`); no use, no Test, nothing after the cast.
  "Axe Toss": Object.freeze({ kind: "utility", action: "reaction" }),
  "Tainted Blood": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "short" } }),
  "Consume Shadows": Object.freeze({ kind: "utility", action: null, uses: { max: 1, value: 1, per: "short" } }),
  "Fire Shield": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "short" } }),
  "Blood Pact": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "short" } }),
  "Soothing Kiss": Object.freeze({ kind: "utility", action: "half", dc: 15,
    cost: { pool: "power", amount: 1 }, uses: { max: 1, value: 1, per: "short" } }),
  "Suffering": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "short" } }),
  "Avalanchion's Trample": Object.freeze({ kind: "utility", action: "action", dc: 17,
    uses: { max: 1, value: 1, per: "short" } }),
  "Ground Tremor": Object.freeze({ kind: "utility", action: "action", dc: 17,
    uses: { max: 1, value: 1, per: "short" } }),
  "Hurled Boulder": Object.freeze({ kind: "utility", action: "action", dc: 17 }),
  "Fireball Volley": Object.freeze({ kind: "utility", action: "action", dc: 17,
    cost: { pool: "power", amount: 4 }, uses: { max: 1, value: 1, per: "short" } }),
  "Shock": Object.freeze({ kind: "test", action: "action", dc: 17, resist: "body",
    cost: { pool: "power", amount: 2 }, damage: { amount: 9, type: "nature", half: true } }),
  "Frost Shock": Object.freeze({ kind: "test", action: "action", dc: 17, resist: "body",
    cost: { pool: "power", amount: 3 }, damage: { amount: 9, type: "frost", half: true },
    inflicts: { condition: "slowed", until: "endOfNextTurn", onFail: true } }),
  "Deadly Poison": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "encounter" } }),
  "Vicious Rend": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "encounter" } }),
  "Guard Net": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "encounter" } }),
  "Reaver Enrage": Object.freeze({ kind: "utility", action: "half", uses: { max: 1, value: 1, per: "short" } }),
  "Surge Shock": Object.freeze({ kind: "test", action: MANA_SHOCK.action, dc: MANA_SHOCK.dc,
    cost: { pool: "power", amount: MANA_SHOCK.mana }, resist: MANA_SHOCK.resilience,
    damage: { amount: MANA_SHOCK.damage, type: MANA_SHOCK.damageType, half: true } }),
  "Golem Stomp": Object.freeze({ kind: "utility", action: "action", dc: 17, uses: { max: 1, value: 1, per: "short" } }),
  "Golem Trample": Object.freeze({ kind: "utility", action: "action", dc: 17, uses: { max: 1, value: 1, per: "short" } }),
  "Predatory Enrage": Object.freeze({ kind: "utility", action: "half", uses: { max: 1, value: 1, per: "short" } }),
  "Demoralizing Roar": Object.freeze({ kind: "utility", action: "half", dc: 17, uses: { max: 1, value: 1, per: "short" } }),
  "Vengeance": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "short" } }),
  "Frightening Shout": Object.freeze({ kind: "utility", action: "action", dc: 20, uses: { max: 1, value: 1, per: "short" } }),
  "Venom Spit": Object.freeze({ kind: "utility", action: "half", dc: 17, uses: { max: 1, value: 1, per: "short" } }),
  "Dredge Poison": Object.freeze({ kind: "utility", action: "half", dc: 17, uses: { max: 1, value: 1, per: "short" } }),
  "Elder Thrash": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "short" } }),
  "Pummel": Object.freeze({ kind: "utility", action: "reaction", uses: { max: 1, value: 1, per: "short" } }),
  "Sticky Tar": Object.freeze({ kind: "utility", action: "reaction", uses: { max: 1, value: 1, per: "short" } }),
  "Burning Tar": Object.freeze({ kind: "utility", action: "reaction", uses: { max: 1, value: 1, per: "short" } }),
  "Entangling Roots": Object.freeze({ kind: "utility", action: "action", uses: { max: 1, value: 1, per: "short" } }),
  "Mass Nullify": Object.freeze({ kind: "utility", action: "half", uses: { max: 1, value: 1, per: "short" } }),
  "Vekniss Itch": Object.freeze({ kind: "utility", action: "half", uses: { max: 1, value: 1, per: "short" } }),
  "Stinger Charge": Object.freeze({ kind: "utility", action: "half" }),
  "Reflection Field": Object.freeze({ kind: "utility", action: "half", uses: { max: 1, value: 1, per: "short" } }),
  // **DOORS THAT READ WHAT THE SEED HAPPENED TO WRITE** (the bestiary audit, D-807). Each is
  // routed by its NAME and validates a descriptor the prose seeded by accident, so any change
  // to the seed could have broken it in silence: `workflows.useAbility` hands Mortal Strike to
  // `effects/sentinel-strike-use.mjs` only at `utility`/`action` (`rules/mortal-strike.mjs`),
  // the incoming attack's card offers Phase Shift at `utility`/`reaction` with no price
  // (`effects/phase-shift-use.mjs`), and `effects/voidwalker-sacrifice-use.mjs` reads Sacrifice
  // at `utility`/`half`. Pinned here with exactly what each door checks.
  "Mortal Strike": Object.freeze({ kind: "utility", action: "action" }),
  "Phase Shift": Object.freeze({ kind: "utility", action: "reaction" }),
  // **14's SHIELD BLOCK** (the lead's 786; O-793): pressed on the incoming attack's card and
  // routed by this label (`rules/blocks.mjs#SHIELD_DOORS`, `workflows.useAbility`), once an
  // encounter, as a Reaction. The seed recorded both as `narrative`.
  "Warder Shield Block": Object.freeze({ kind: "utility", action: "reaction", uses: { max: 1, value: 1, per: "encounter" } }),
  "Anvilrage Shield Block": Object.freeze({ kind: "utility", action: "reaction", uses: { max: 1, value: 1, per: "encounter" } }),
  "Sacrifice": Object.freeze({ kind: "utility", action: "half" }),
  // Read off the blow, never pressed: `canvas/fel-shod.mjs` lays the burning ground after a hit
  // with the Fel-shod trait, and `effects/devour-magic-wound.mjs` drains or silences off a bite
  // that wounds. The seed had recorded Fel-shod as `narrative` - a mechanic nothing carries -
  // and had made Devour Magic a Use button laying Silenced by hand beside its own door.
  "Fel-shod": Object.freeze({ kind: "passive" }),
  "Devour Magic": Object.freeze({ kind: "passive" }),
  // **02's HEALING STREAM** (D-2539): the round's start heals every ally in reach
  // (`effects/restorative-totems.mjs#healingStreamRound`, read off the bond as
  // `rules/restorative-totems.mjs` names "Healing Stream"), never pressed. Read flat, *recovers 1
  // Health* seeded a Use that would heal a second time.
  "Healing Stream": Object.freeze({ kind: "passive" }),
  [CUTTING_GEAR.name]: Object.freeze({ kind: "utility" }),
  "Ejector Seat": Object.freeze({ kind: "none", reason: "tableCall" })
});

/**
 * **AN OWN DOOR IS ROUTED BY ITS LABEL ALONE, SO NO OTHER BLOCK MAY PRINT IT** (D-1781, D-1788).
 * Each door carries its own numbers (Knock Away's 10 feet and 11 damage, Cause Insanity's 4 Mana and
 * DC 20, Mortal Strike's Felaxe). Where 14 gave another block an ability of the same name with
 * other numbers, the lead's ruling was to rename it with the creature prefix (*Deathclasp Knock
 * Away*, *Hakkar Cause Insanity*, *Gordok Mortal Strike*), the Sentinel's convention, so the label
 * stays the one key. `ability-doors.test.mjs` pins which blocks print each door's label and fails
 * a new one.
 *
 * The descriptor an own door stamps for `name`, or null (D-807). The census
 * (`ability-doors.test.mjs`) and the audit's generator ask this rather than read
 * the table, so a row counts as DEDICATED only where its door is named here.
 */
export function ownDoorFor(name) {
  const key = String(name ?? "").trim();
  return Object.hasOwn(OWN_DOOR, key) ? OWN_DOOR[key] : null;
}

/** Every name an own door reads, sorted. */
export const OWN_DOOR_NAMES = Object.freeze(Object.keys(OWN_DOOR).sort());

/**
 * **THE OWN DOORS WHOSE DC IS THE ROW'S OWN** (the stamp's `dc` is the default where the words name
 * none or several). Knock Away joined them with D-2236: the tier 4 Qiraji Champion prints DC 20 and
 * the tier 3 giants DC 18, so the door reads the row's DC (`rules/molten-giant.mjs#knockAwayDC`)
 * rather than one number for every block that prints the label.
 */
export const PROSE_DC_DOORS = Object.freeze(["Entangling Roots", "Sticky Tar", "Burning Tar", "Maggot Slime", "Banshee Curse", "Knock Away"]);

/**
 * The own doors read by something other than their name written out, and where (D-807).
 * The census holds every other own-door name to a module that writes it as a string. Extra
 * Attack IS written out - by 02's class feature of that name, which is the character's and
 * not this door - so it is named here, where its reader is.
 */
export const OWN_DOOR_READ_BY = Object.freeze({
  // `AzerothActor#hasExtraAttack` reads /extra attack|multiattack/ off the row's name.
  "Extra Attack": "module/documents/actor.mjs",
  "Multiattack (Double Attack)": "module/documents/actor.mjs",
  // Raise Alarm's door asks the GM which intruder the scanner detects before it pays.
  "Intruder Scanner": "module/effects/mobile-alert-detection.mjs",
  // The Sentinel pack's mending power, advanced at each turn by `documents/combat.mjs`.
  "Sentinel Mending": "module/effects/sentinel-mending.mjs"
});

/**
 * A creature 14 names IN BOLD. The chapter marks every block it points at
 * that way - `Two **Earth Elemental**s step out of the chamber walls` - so
 * the name is read off the markup rather than guessed out of the sentence.
 * Returns every bolded run, in order.
 */
function boldNames(html) {
  return [...String(html ?? "").matchAll(/<strong>([^<]+)<\/strong>|\*\*([^*]+)\*\*/gi)]
    .map(m => (m[1] ?? m[2]).replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/**
 * A sentence that gives something to somebody ELSE (D-691): *Every Gnoll
 * within 30 feet takes +1*, *A Defias creature within 30 feet takes +1*, *An
 * Atal'ai creature within 30 feet recovers 3 Health*. The affected set is a
 * faction word no field on the block carries, so an aura is recorded as
 * unread rather than guessed at - deciding what counts as Defias is
 * inventing game content (CLAUDE.md §17).
 *
 * It keys on the SUBJECT taking something, not on the words *every creature*:
 * *Ukorz attacks every creature in reach* is the creature's own blow and has
 * to stay an attack.
 *
 * **A COUNTED SUBJECT IS A SUBJECT** (D-707). A shaman's totem states its set
 * as a number — *Up to 5 targets within 30 feet of the totem gain 1 AP*, *Up
 * to 5 targets within 15 feet add 1 to their weapon Attack Tests* — and the
 * quantifier list held only the words, so six of the seven totems read as
 * prose stating no mechanic rather than as the auras they are.
 */
const AURA = /\b(?:every|each|a|an|any|one|up to \d+)\s+(?:other\s+)?[\w'’ -]{0,30}?within\s+\d+\s*(?:feet|ft)\b[^.]*?\b(?:takes?|take|recovers?|regains?|gains?|adds?|does not|cannot)\b|\bevery creature under\b|\b(?:every|each|any)\s+creature\b[^.]{0,60}?\btakes?\b/i;

/**
 * A Resilience that is what a BOON OR BANE LANDS ON, never a Test this block
 * forces (D-707): the Tremor Totem's *Up to 5 targets within 30 feet gain a
 * Boon on Resilience (Spirit) Tests* put a Spirit Resilience Test at an
 * invented DC on the totem's own card.
 *
 * **IT IS THE VERB AND NOT THE AURA.** Stripping whole aura SENTENCES was
 * tried first and took the Resilience off thirty-three Boss Actions: *Every
 * creature within 20 feet takes 8 Fire damage; a Reflex Resilience Test at DC
 * 22 halves it* is an aura by every reading, and the Test in it is exactly the
 * one the descriptor is for — a `resist` is always what the TARGET rolls.
 * Wrath of Ragnaros and Onyxia's Deep Breath were among them.
 *
 * A HEAL IS NOT READ THIS WAY either: `applyHealing` from a card lands on the
 * card's targets first (D-612). (The Healing Stream Totem's heal was the example
 * here; since D-2539 it is the round's own pulse and an own door below.)
 */
const BOON_TESTS = /\b(?:gains?|takes?|has|have|with)\s+(?:a\s+|an\s+)?(?:Boon|Bane)\s+on\b[^.;]*?\bTests?\b/gi;

/**
 * An aura that HEALS somebody else, keyed on the verb standing right after the
 * measure - *every troll within 20 feet recovers 1 Health*, *an Atal'ai
 * creature within 30 feet of Jammal'an recovers 3 Health*. Immol'thar's *Feed*
 * measures a creature and then heals ITSELF, and the intervening words are
 * what tell the two apart.
 */
const AURA_HEAL = /\bwithin\s+\d+\s*(?:feet|ft)\s+(?:of\s+[\w'’]+\s+)?(?:recovers?|regains?|heals?)\b/i;

/**
 * A sentence whose bonus lands on ANOTHER creature. Read per sentence, so a
 * block that grants itself something in one breath and its allies something
 * in the next keeps the half that is its own.
 */
const GRANTS_TO_OTHERS = /\b(?:every|each|a|an|any|one)\s+(?:other\s+)?[\w'’ -]{0,25}?creature\b[^.]{0,90}?\btakes?\b|\bevery\s+[a-z'’-]+\s+within\b|\bevery creature under\b/i;

/** A clause the tool cannot judge: light, sight, a charge, standing somewhere. */
const TABLE_CALL = /\b(?:in daylight|by daylight|under an open night sky|it can see|he can see|she can see|they can see|inside the [a-z ]+|standing on|in the open|from dusk|at night|in darkness|in dim light|(?:on|in) a turn in which)\b/i;

/**
 * An aura that ENDS a condition on somebody else (D-807): *A Crusade creature that can see
 * Whitemane ends **Frightened** at the start of its turn*, *A creature of the Cult of the
 * Damned within 30 feet of Gandling ends **Frightened***. `AURA` keys on a measure and a verb
 * of taking, and these name a faction and an ending.
 */
const AURA_ENDS = /\b(?:[Aa]n?|[Ee]very|[Ee]ach|[Aa]ny)\s+[\w'’ -]{0,40}?creature\b[^.]{0,60}?\bends?\s+(?:one\s+|any\s+)?[A-Z][a-z]+\b/;

/**
 * A refusal the tool must not read flat: *by anything of its own size or
 * smaller*, *unless*, or a whole sentence held open by a *While*. 14 writes
 * an unqualified refusal as a bare *cannot be X*, and only that is read.
 */
const QUALIFIED = /\bby anything\b|\bunless\b|^\s*while\b/i;

/**
 * A condition the words END rather than lay (D-807): *every Crusade creature within 30 feet
 * ends **Frightened***. 14 names a condition by A1's own word, so the verb in front of it is
 * what tells an ending from an infliction.
 */
const CONDITION_WORDS = Object.keys(AZEROTH.conditions).map(id => (id === "bleeding" ? "Bleeding|Bleed" : id)).join("|");
const ENDED_CONDITION = new RegExp(`\\bends?\\s+(?:one\\s+|any\\s+)?(?:${CONDITION_WORDS})\\b`, "gi");

/**
 * A condition the words NEGATE or name as somebody's STATE (D-807): the Lordamere Otter *is
 * never **Slowed** by water or current*, the Orgrimmar Peon hauls *without being **Slowed***,
 * and the Carrion Bird's attacks take Boon *against a creature that is **Prone***. Each had
 * seeded a button laying the condition the sentence denies or merely looks for.
 */
const UNLAID_CONDITION = new RegExp(`\\b(?:never|not)\\s+(?:be\\s+|being\\s+)?(?:${CONDITION_WORDS})\\b`
  + `|\\bwithout\\s+being\\s+(?:${CONDITION_WORDS})\\b`
  + `|\\b(?:that|who|which)\\s+(?:is|are)\\s+(?:already\\s+)?(?:${CONDITION_WORDS})\\b`, "gi");

/** A `once per` that limits who RECEIVES the ability, never how often it is used (D-807). */
const RECIPIENT_LIMIT = /\b(?:a|an|each|every|any)\s+(?:other\s+)?(?:creature|target|ally)\s+may\s+(?:take|receive|benefit\s+from)\s+(?:this|it)\b/i;

/**
 * An attack Test a Boon or Bane lands on, written with the Boon AFTER the Tests (D-807):
 * *its attack Tests take Boon*, *every attack Test against him takes Boon*. D-707's
 * `BOON_TESTS` strips the form with the Boon in front; this is its mirror. And an attack Test
 * ALREADY ROLLED: the Sellsword's Veteran *may repeat one failed attack Test or Resilience
 * Test*, which is a reroll and not a blow.
 */
const LATE_BOON_TESTS = /\battack Tests?\b(?:\s+(?:made\s+)?against\s+[\w'’]+)?\s+takes?\s+(?:a\s+)?(?:Boon|Bane)\b|\bfailed attack Tests?\b/gi;

/**
 * The phrases that say THIS block swings, whoever else the sentence is about. *Ursal attacks
 * a creature he has already wounded and the attack Test takes Boon* is his own blow with a
 * Boon on it; *attacks the nearest creature* is still the TARGET's (the Satyr's Whispers).
 */
const STRONG_ATTACK = /\b(makes? an attack|attacks (?:every|each)\b|attacks (?:a|an|one) (?:creature|target|enemy)\b|attacks at the end\b|at (?:his|her|its|the same) Bonus)\b/i;

/** The phrases that name an attack without saying whose it is: this block's only in its own sentence. */
const WEAK_ATTACK = /\b(attack Test|to hit)\b/i;

/**
 * Whether the words say this block makes an attack (D-691's `attack` kind, D-807's reading).
 * Read a sentence at a time: *One creature on Rivendare's side within 30 feet takes its Attack
 * immediately, and its attack Test takes Boon* is ANOTHER creature's blow, *Until the end of
 * the round Zul'jin's attack Tests take Boon* is a Boon, and *the first of those attacks to
 * hit* is the Syndicate's - and each had put an Attack button rolling the block's own first
 * line on its card. *Ukorz attacks every creature in reach at his Bonus* is still his.
 */
function attacksOwnLine(text) {
  return sentences(text).some(sentence => {
    const own = sentence.replace(BOON_TESTS, " ").replace(LATE_BOON_TESTS, " ");
    if (STRONG_ATTACK.test(own)) return true;
    return WEAK_ATTACK.test(own) && !GRANTS_TO_OTHERS.test(sentence);
  });
}

/**
 * A sentence whose subject NAMES the block beside the others it grants to (D-807): *The
 * captain and every creature under its command take +2 to Initiative*. Its own share is its
 * own, which `GRANTS_TO_OTHERS` alone would have thrown away with the rest.
 */
const SELF_AND = /^\s*the\s+[\w'’-]+(?:\s+[\w'’-]+)?\s+and\s+(?:every|each|all)\b/i;

/**
 * A descriptor read off the prose, seeded only where the words are
 * unambiguous: exactly one damage figure, one DC, one Resilience, one
 * condition. Anything the prose says twice is left for the GM. Returns a
 * partial in the descriptor's shape; `mergeSeed` lays it onto one.
 *
 * The HTML matters, not only the text: `<strong>` is how 14 names the block
 * a summon calls (D-691), so the raw run is read before it is stripped.
 */
export function delegatedAbilitySpell(prose = "") {
  const match = /^Uses the (.+?) spell( on itself)?[.]$/i.exec(plain(prose));
  const names = boldNames(prose);
  return match && names.length === 1 && names[0] === match[1]
    ? { name: names[0], self: Boolean(match[2]) } : null;
}

/** The abilities whose own module routes the Test and lays the carrier (`dice/workflows.mjs`'s by-name doors). */
export const BESPOKE_AFFLICTORS = Object.freeze(new Set([
  "Maggot Goo", "Venom Spit", "Dredge Poison", "Dredge Sickness", "Virulent Poison", "Vekniss Itch",
  "Vekniss Catalyst", "Localized Toxin", "Deadly Poison", "Maggot Slime", "Plague Cloud", "Tetanus"
]));

/**
 * D12: *is Poisoned N unless it passes a Resilience (Body) Test at DC X* and
 * *is Diseased with / carries <Disease>* with the Test beside it. Returns the
 * `afflict` descriptor or null. A disease is read through `diseaseByName`, so
 * a name 09 does not hold reads as nothing.
 */
export function readAfflict(prose = "", { name = "" } = {}) {
  // A bespoke module lays its own carrier (`effects/creature-diseases.mjs`,
  // `dredge-poison.mjs`, ...). A descriptor here would make the generic door lay a SECOND
  // carrier on the same failed Test, so these abilities read as nothing.
  if (BESPOKE_AFFLICTORS.has(String(name).trim())) return null;
  const text = plain(prose);
  const test = () => {
    const dcs = distinct([...text.matchAll(/\bDC\s*(\d+)\b/g)].map(m => Number(m[1])));
    const res = distinct([
      ...[...text.matchAll(/\b(Body|Reflex|Spirit)\s+(?:Resilience\s+)?Test\b/gi)].map(m => m[1].toLowerCase()),
      ...[...text.matchAll(/\bResilience\s*\((Body|Reflex|Spirit)\)/gi)].map(m => m[1].toLowerCase())
    ]);
    return dcs.length === 1 && res.length === 1 ? { dc: dcs[0], resilience: res[0] } : null;
  };
  const pois = /\b(?:is|becomes)\s+Poisoned(?:\s+(\d+))?\s+unless\s+it\s+passes\b/i.exec(text);
  if (pois) {
    const t = test();
    if (!t) return null;
    const label = String(name).trim();
    return {
      kind: "poison", key: label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || null,
      name: label || null, dc: t.dc, resilience: t.resilience, value: pois[1] ? Number(pois[1]) : 1
    };
  }
  for (const d of Object.values(DISEASES)) {
    const re = new RegExp(`\\b(?:Diseased with|carries|carry|contracts)\\s+(?:the\\s+)?${d.name.replace(/-/g, "[- ]")}\\b`, "i");
    if (!re.test(text) || diseaseByName(d.name)?.key !== d.key) continue;
    const t = test();
    if (!t) return null;
    return { kind: "disease", key: d.key, name: d.name, dc: t.dc, resilience: t.resilience, value: null };
  }
  return null;
}

export function seedAutomation(prose = "", opts = {}) {
  const seed = seedAutomationBase(prose, opts);
  const afflict = readAfflict(prose, opts);
  if (afflict) seed.afflict = afflict;
  return seed;
}

function seedAutomationBase(prose = "", { name = "" } = {}) {
  const text = plain(prose);
  const seed = {};
  // D-530 KEYS A STRUCTURAL RULE ON STRUCTURE, and this is the same reading:
  // **Winged** is an ability whose whole mechanic is the flying pace already
  // on the Speed row, so its prose is free to say *fights from the air* and
  // there is nothing here left to automate.
  if (ON_THE_BLOCK.has(String(name).trim())) return { kind: "none", reason: "onTheBlock" };
  if (Object.hasOwn(OWN_DOOR, String(name).trim())
    && !(String(name).trim() === "Wild Regeneration" && delegatedAbilitySpell(prose))) {
    const own = { ...OWN_DOOR[String(name).trim()] };
    if (PROSE_DC_DOORS.includes(String(name).trim())) {
      const dcs = distinct([...text.matchAll(/\bDC\s*(\d+)\b/g)].map(m => Number(m[1])));
      if (dcs.length === 1) own.dc = dcs[0];
    }
    return own;
  }
  // Explicit whole-ability spell delegation only. A mention elsewhere must not
  // discard the creature's own cost, damage, targeting or recharge clauses.
  const delegatedSpell = delegatedAbilitySpell(prose);
  if (delegatedSpell) return { kind: "spell", spell: delegatedSpell.name };
  const types = Object.keys(AZEROTH.damageTypes);
  const typed = [...text.matchAll(/\b(\d+)\s+(fire|frost|arcane|nature|shadow|holy|fel|physical)\s+damage\b/gi)]
    .map(m => ({ amount: Number(m[1]), type: m[2].toLowerCase() }))
    .filter(d => types.includes(d.type));
  const typedKeys = distinct(typed.map(d => `${d.amount}/${d.type}`));
  if (typedKeys.length === 1) seed.damage = { amount: typed[0].amount, type: typed[0].type };
  else if (!typedKeys.length) {
    const bare = distinct([...text.matchAll(/\b(\d+)\s+damage\b/gi)].map(m => Number(m[1])));
    if (bare.length === 1) seed.damage = { amount: bare[0], type: null };
  }
  const dcs = distinct([...text.matchAll(/\bDC\s*(\d+)\b/g)].map(m => Number(m[1])));
  if (dcs.length === 1) seed.dc = dcs[0];
  // 14 WRITES IT BOTH WAYS: `Body Resilience Test` and `Resilience (Body)
  // Test`. Only the first was read, so every ability phrased the second way
  // named no Resilience at all — the Succubus's Seduction among them
  // (2026-09-07).
  // A Resilience a Boon or Bane LANDS ON is not one this block forces
  // (D-707); `readPassive` reads the same clause on the full text, where it
  // belongs, as a grant.
  const forced = text.replace(BOON_TESTS, " ");
  const resists = distinct([
    ...[...forced.matchAll(/\b(Body|Reflex|Spirit)\s+Resilience\b/gi)].map(m => m[1].toLowerCase()),
    ...[...forced.matchAll(/\bResilience\s*\((Body|Reflex|Spirit)\)/gi)].map(m => m[1].toLowerCase())
  ]);
  if (resists.length === 1) seed.resist = resists[0];
  // **A CONDITION THE WORDS END OR REFUSE IS NOT ONE THIS BLOCK LAYS** (the bestiary audit,
  // D-807). *Every Crusade creature within 30 feet ends **Frightened*** put an Inflict
  // Frightened button on the Scarlet Knight, the chaplain, Whitemane and Gandling - D-691's
  // Netherborn fault through another verb - and a QUALIFIED refusal (*cannot be knocked
  // **Prone** against its will by anything of its own size or smaller*) is still a refusal:
  // `readPassive` rightly declines to read it, so the check against `refuses` below never
  // saw it, and the Bluffwatcher and Thermaplugg each held a button that knocked somebody
  // Prone. **The count is still the whole text's**: Cho'gall refuses three conditions and
  // *casts on the round he is **Stunned***, and a reading that set the refused three aside
  // first found Stunned alone and laid it.
  const conditions = injuryConditions(text).conditions;
  const unlaid = text.replace(REFUSE_RE, " ").replace(ENDED_CONDITION, " ").replace(UNLAID_CONDITION, " ");
  const laid = new Set(injuryConditions(unlaid).conditions.map(c => c.id));
  if (conditions.length === 1 && laid.has(conditions[0].id)) {
    seed.inflicts = { condition: conditions[0].id, value: conditions[0].value ?? null, until: null };
  }
  // Read only an explicit TARGET sentence here. A loose "its next turn"
  // elsewhere in the ability could refer to the creature using it.
  if (seed.inflicts) {
    const targetEnd = new RegExp(`\\bthe target is ${seed.inflicts.condition} until the end of its next turn\\b`, "i");
    if (targetEnd.test(text)) seed.inflicts.until = "endOfNextTurn";
  }
  // **WHAT THE TEST GOVERNS** (the B8a2 pass; the lead: *"Build them now"*, *"Build it
  // everywhere"*, *"Land automatically"*): a damage a pass halves (*or half on a Resilience
  // (Reflex) Test*) or spares whole (the Wild Kodo's *makes a Resilience (Reflex) Test at DC
  // 14 or takes 3 damage*), and a condition the Test hands to its failure - each named only
  // where it is true, so a seed the words mark nothing on keeps its shape.
  if (seed.damage && seed.resist) {
    if (abilityHalvesOnPass(text)) seed.damage.half = true;
    else if (abilityNoneOnPass(text)) seed.damage.onFail = true;
  }
  if (seed.inflicts && seed.resist && abilityGoverns(text, seed.inflicts.condition)) seed.inflicts.onFail = true;
  const action = /\bas an?\s+(Reaction|Half-Action|Full Action|action)\b/i.exec(text);
  if (action) seed.action = { reaction: "reaction", "half-action": "half", "full action": "full", action: "action" }[action[1].toLowerCase()] ?? null;
  // *A creature may take this once per Short Rest* is the RECIPIENT's limit, never the user's:
  // read flat, the Priest of the Light could lay Hands On once a Short Rest in all (the
  // bestiary audit, D-807).
  const once = [...text.matchAll(/\bonce per\s+(Short Rest|Long Rest|encounter|fight)\b/gi)]
    .find(m => !RECIPIENT_LIMIT.test(sentenceAround(text, m.index ?? 0)));
  if (once) seed.uses = { max: 1, value: 1, per: { "short rest": "short", "long rest": "long", encounter: "encounter", fight: "encounter" }[once[1].toLowerCase()] };
  // **A PRICE THE CREATURE PAYS IN WORDS** (D-807): *the magus spends 4 Mana*. A creature's
  // Power pool IS its Mana (D-692), so Mana and Power both cost `power`; a pool somebody else
  // LOSES (*every creature within 10 feet loses 1 Power*) is never this block's price. One
  // price or none, as everything here.
  const prices = distinct([...text.matchAll(/\bspends?\s+(\d+)\s+(Mana|Power|Momentum)\b/gi)]
    .map(m => `${m[2].toLowerCase() === "momentum" ? "momentum" : "power"}/${m[1]}`));
  if (prices.length === 1) {
    const [pool, amount] = prices[0].split("/");
    seed.cost = { pool, amount: Number(amount) };
  }
  // WHAT IT GIVES TO SOMEBODY ELSE IS NOT ITS OWN (D-691). An aura's numbers
  // land on other creatures, so reading them onto this block would heal the
  // witch-doctor for the Health its fetish gives every troll around it.
  const aura = AURA.test(text);

  // 14 writes *recovers* as often as *heals* or *regains*, and every one of
  // those was invisible (D-691). And *restore 4 Health to a creature in reach*,
  // which was invisible until the bestiary audit (D-807).
  const heals = distinct([...text.matchAll(/\b(?:heals?|regains?|recovers?|restores?)\s+(\d+)\s+Health\b/gi)].map(m => Number(m[1])));
  const area = /\b(\d+)\s*(?:ft|feet)\s+(radius|cone|line)\b/i.exec(text);
  if (area) seed.area = `${area[1]} ft ${area[2].toLowerCase()}`;

  // ---- regeneration: Health at the start of each of its turns (D-691) ------
  const tick = /\b(?:recovers?|regains?|heals?)\s+(\d+)\s+Health\s+at the start of each of\b/i.exec(text);
  const unless = /\bunless\s+(?:he|she|it|they)\s+ha(?:s|ve)\s+taken\s+(fire|frost|arcane|nature|shadow|holy|fel|physical)\s+damage\b/i.exec(text);
  const gatedTick = Boolean(tick) && /^\s*While\b/i.test(text);
  const auraHeal = AURA_HEAL.test(text);
  if (tick && !gatedTick && !auraHeal) {
    seed.tick = { heal: Number(tick[1]), when: null, unless: unless ? unless[1].toLowerCase() : null };
  }
  // A heal the prose states once, where it is not the regeneration above -
  // and a GATED regeneration is still a regeneration, so reading it as a heal
  // the GM presses would give Ursal five Health anywhere in Azeroth.
  if (heals.length === 1 && !seed.tick && !auraHeal && !gatedTick) seed.heal = heals[0];

  // ---- a summon: a count, a block named in bold, a side (D-691) -----------
  // *It acts on the Scourge side* names the side by its faction (the Cult Necromancer).
  if (/\b[Aa]cts? on (?:[Hh]is|[Hh]er|[Ii]ts|[Tt]heir|the [A-Z][\w'’-]*) side\b/.test(text)) {
    const named = summonNamed(prose);
    if (named) {
      seed.summon = { ...named, side: "summoner", from: /\bfrom the next round\b/i.test(text) ? "nextRound" : "now" };
    } else {
      // *Any creature that has died this encounter stands as a Plagued Ghoul*
      // names no number, and a corpse *stands as a ghoul* names no block.
      seed.reason = "unnamed";
    }
  }

  // ---- a standing passive: what it refuses, grants and senses -------------
  const passive = readPassive(text);
  if (passive && (passive.refuses.length || passive.senses.length || passive.grants.length)) {
    seed.passive = passive;
    // A condition inside a *cannot be* clause is one the creature REFUSES, and
    // reading it as one it inflicts put an Inflict Charmed button on Prince
    // Malchezaar's Netherborn (D-691).
    if (seed.inflicts && passive.refuses.includes(seed.inflicts.condition)) delete seed.inflicts;
  }

  // *attacks the nearest creature* is the TARGET attacking, never this block.
  // And an Attack Test a Boon or Bane LANDS ON is somebody else's (D-707's
  // reading of a Resilience, applied to an attack): the Gnomish Battle Chicken's
  // *Each ally within 10 feet of it gains a Boon on its next Attack Test* is a
  // squawk that gives, and read off the full text it was an attack the chicken
  // made (D-781's constructs).
  const attacks = attacksOwnLine(text);
  // `passive` is the kind of an entry with NOTHING TO PRESS. What stands lives
  // on `automation.passive` whatever the kind, so an entry that both senses
  // and inflicts keeps its button and its senses both (D-691).
  seed.kind = seed.summon ? "summon"
    : attacks ? "attack"
      : (seed.resist || seed.dc !== undefined || seed.damage) ? "test"
        : seed.heal !== undefined ? "heal"
          : (seed.action || seed.uses || seed.cost || seed.inflicts || seed.area) ? "utility"
            : (seed.passive || seed.tick) ? "passive"
              : "none";

  // ---- and where it read nothing, why (D-691) -----------------------------
  // **A SHELL SAYS WHY TOO** (D-807): a Use that spends its action, its uses or its price
  // and lays nothing - *As a Half-Action, one creature under the captain's command takes a
  // Half-Action of its own* - records why its effect is still prose, as a `none` records why
  // there is no Use at all. The Use is still worth its button: it spends what 14 prices.
  if ((seed.kind === "none" || isShell(seed)) && !seed.reason) {
    if (aura || AURA_ENDS.test(text)) seed.reason = "aura";
    else if (gatedTick || TABLE_CALL.test(text)) seed.reason = "tableCall";
    else if (/\bfor each\b|\bto a maximum of\b/i.test(text)) seed.reason = "scaled";
    else if (/\buses the [A-Za-z' ]+ block in place of\b|\bSwap\b/i.test(text)) seed.reason = "replacesBlock";
    else if (/\bagainst any creature that another\b|\bthat has not\b/i.test(text)) seed.reason = "targetRelative";
    else seed.reason = "narrative";
  }
  return seed;
}

/**
 * The block a summon calls, and how many. 14 bolds every creature it points
 * at - `Two **Earth Elemental**s step out of the chamber walls` - and it
 * bolds conditions the same way, so the name is the first bolded run with a
 * COUNT WORD in front of it. `null` where the sentence names no number (*Any
 * creature that has died this encounter*) or no block (*it stands as a
 * ghoul*), and that entry stays prose with its reason recorded.
 */
function summonNamed(prose) {
  const flat = plain(prose);
  for (const name of boldNames(prose)) {
    const at = flat.indexOf(name);
    if (at < 0) continue;
    const before = flat.slice(0, at).trim().split(/\s+/).pop() ?? "";
    const count = COUNTS[before.toLowerCase()];
    if (!count) continue;
    // AN ARTICLE IS NOT A COUNT WHERE THE SUBJECT IS AN OPEN SET. Kel'Thuzad
    // raises *any creature that has died this encounter* **as a Plagued
    // Ghoul**, and how many that is depends on the fight.
    if (count === 1 && /\b(?:any|every|each)\s+creature\b/i.test(flat.slice(0, at))) return null;
    return { entry: name, count };
  }
  return null;
}

/**
 * 14 writes a standing Boon BOTH WAYS - *takes Boon on Perception Tests* and
 * *its attack Tests take Boon* - so both are read, and the phrase in front of
 * *Tests* is trimmed back word by word until it is a skill or a Test kind.
 */
const BOON_RE = /\btakes?\s+(Boon|Bane)\s+on\s+(?:every\s+|all\s+)?([A-Za-z' ]+?)\s+Tests?\b/gi;
const BOON_LATE_RE = /\b([A-Za-z' ]+?)\s+Tests?\s+takes?\s+(Boon|Bane)\b/gi;
/** `takes +1 to Defense`, `+2 to Initiative`, `+1 to Damage Rating`. */
const BONUS_RE = /\btakes?\s+\+(\d+)\s+to\s+(Defense|Initiative|Damage Rating|attack Tests|Speed)\b/gi;
/** *his attacks add 1 to their Damage Rating* (14's catalogue, D-1832): the same grant, the other way round. */
const ADD_RATING_RE = /\battacks?\s+add\s+(\d+)\s+to\s+(?:its|their)\s+Damage Rating\b/gi;

/**
 * `A Boon on <phrase>` as a grant sentence, trimming the phrase back from the
 * left until `parseGrant` reads it: *this one's attack* is *attack*, and
 * *every Stealth* is *Stealth*.
 */
function boonSentence(kind, phrase) {
  const word = kind[0].toUpperCase() + kind.slice(1).toLowerCase();
  const words = String(phrase ?? "").trim().split(/\s+/).filter(Boolean);
  for (let i = Math.max(0, words.length - 3); i < words.length; i++) {
    const text = `A ${word} on ${words.slice(i).join(" ")}`;
    if (parseGrant(text)) return text;
  }
  return null;
}
/**
 * What a creature refuses, always written *cannot be …* (14). The clause ENDS
 * at the next `and` as well as at the stop, or Cho'gall's *cannot be Charmed,
 * Frightened or Silenced, and he casts on the round he is Stunned* would read
 * Stunned as a fourth refusal.
 */
const REFUSE_RE = /\bcannot be ([^.;]+?)(?:,? and\b|[.;]|$)/gi;

/** What a sense sentence says, in `AZEROTH.creatureSenses`' words. */
const SENSES = Object.freeze([
  [/\bsees? in the dark\b/i, "darkvision"],
  [/\bbreathes? water\b/i, "waterBreathing"],
  [/\bmoves? only by swimming\b/i, "aquaticOnly"],
  [/\bswims? at twice (?:its|his|her|their) Speed\b/i, "swimFast"],
  [/\bswims? at (?:its|his|her|their|full) Speed\b/i, "swim"],
  [/\bmoves? on walls and ceilings\b/i, "wallWalking"],
  [/\bas though they were not there\b/i, "phasing"]
]);

/**
 * The standing half of an entry: what it refuses, what it senses, and what it
 * grants ITSELF. A grant whose sentence is about OTHER creatures is dropped
 * per sentence rather than per entry, so a block that grants itself something
 * in one breath and its allies something in the next keeps its own half.
 */
function readPassive(text) {
  const refuses = [];
  const push = id => { if (!refuses.includes(id)) refuses.push(id); };
  for (const m of text.matchAll(REFUSE_RE)) {
    const clause = m[1];
    // A qualified refusal is not read: the Bluffwatcher cannot be moved *by
    // anything of its own size or smaller*, and Thermaplugg only *while the
    // walker stands*. Both would otherwise refuse the condition outright.
    const sentence = sentenceAround(text, m.index ?? 0);
    if (QUALIFIED.test(sentence) || TABLE_CALL.test(sentence)) continue;
    for (const id of Object.keys(AZEROTH.conditions)) {
      // `knocked Prone`, `made to Bleed`, `or Entangled` - the chapter prints
      // the condition's own word and A1 owns it.
      const word = id === "bleeding" ? "(?:Bleeding|Bleed)" : id;
      if (new RegExp(`\\b${word}\\b`, "i").test(clause)) push(id);
    }
    if (/\bmoved against (?:its|his|her|their) will\b/i.test(clause)) push("forcedMovement");
    if (/\bsurprised\b/i.test(clause)) push("surprise");
    if (/\bput to sleep\b/i.test(clause)) push("sleep");
  }
  const senses = [];
  for (const [re, key] of SENSES) if (re.test(text) && !senses.includes(key)) senses.push(key);

  // What it grants itself, and the gate the sentence puts on it.
  const grants = [];
  // A GRANT IN A SENTENCE ABOUT OTHER CREATURES IS NOT THIS BLOCK'S (D-691):
  // *Every creature that holds it takes Bane on Casting Tests* would otherwise
  // have laid Nefarian's own Class Call on Nefarian.
  // *The captain and every creature under its command take +2* names the block itself among the
  // subjects, and that much is its own (D-807).
  const mine = m => {
    const sentence = sentenceAround(text, m.index ?? 0);
    return !GRANTS_TO_OTHERS.test(sentence) || SELF_AND.test(sentence);
  };
  for (const m of text.matchAll(ADD_RATING_RE)) {
    if (mine(m)) grants.push(`+${m[1]} Damage Rating`);
  }
  for (const m of text.matchAll(BONUS_RE)) {
    if (!mine(m)) continue;
    const what = m[2].toLowerCase() === "attack tests" ? "Attack" : m[2];
    grants.push(`+${m[1]} ${what}`);
  }
  for (const m of text.matchAll(BOON_RE)) {
    const sentence = mine(m) ? boonSentence(m[1], m[2]) : null;
    if (sentence) grants.push(sentence);
  }
  for (const m of text.matchAll(BOON_LATE_RE)) {
    const sentence = mine(m) ? boonSentence(m[2], m[1]) : null;
    if (sentence) grants.push(sentence);
  }
  const kept = distinct(grants.filter(g => parseGrant(g) !== null));
  const near = nearClause(text);
  const when = kept.length ? gateFor(text, near) : null;
  // A grant the tool cannot gate is not a grant it can apply: *below half his
  // Health* and *adjacent to another Alliance Footman* it can; *under an open
  // night sky* it cannot, and TABLE_CALL has already sent that entry back.
  return {
    refuses, senses,
    grants: when === false ? [] : kept,
    ...(when ? { when } : {}),
    ...(when === "nearAlly" && near ? { near } : {})
  };
}

/** The sentence a match sits in, for a guard that has to read around it. */
function sentenceAround(text, index) {
  const start = Math.max(text.lastIndexOf(".", index), text.lastIndexOf(";", index)) + 1;
  const stop = text.indexOf(".", index);
  return text.slice(start, stop < 0 ? text.length : stop).trim();
}

/**
 * `While the footman is adjacent to another Alliance Footman` and `While two
 * other Bandits are within 30 feet` → what the gate measures.
 *
 * The block's name is NOT bolded in these sentences the way a summon's is, so
 * it is read as the capitalised run after *another* or *N other*; adjacency is
 * five feet (06 §1's reach).
 */
const HOW_MANY = Object.freeze({ another: 1, other: 1, "each other": 1, "two other": 2, "three other": 3 });
function nearClause(text) {
  const adjacent = /\badjacent to (?:another|an|a)\s+/i.test(text);
  const feet = /\bwithin\s+(\d+)\s*feet\b/i.exec(text);
  if (!adjacent && !feet) return null;
  // NO FALLBACK TO THE BOLD RUN. 14 bolds conditions as readily as creatures,
  // and the Scarlet Chaplain's Sermon ends **Frightened** within thirty feet -
  // which would have made *Frightened* the block to stand beside (D-691).
  const m = /\b(two other|three other|each other|another|other)\s+((?:[A-Z][\w'’-]*)(?:\s+[A-Z][\w'’-]*)*)/.exec(text);
  if (!m) return null;
  // *another Dark Iron creature* names a people, never a block (D-1832): no creature is called
  // *Dark Iron*, so the gate would never hold, and a faction no field holds is the table's.
  if (/^\s+creatures?\b/.test(text.slice((m.index ?? 0) + m[0].length))) return null;
  const raw = m[2].trim();
  const count = HOW_MANY[m[1].toLowerCase()] ?? 1;
  // *two other Bandits* names the block *Bandit*.
  const name = count > 1 && raw.endsWith("s") ? raw.slice(0, -1) : raw;
  return { name, feet: adjacent ? BASE_REACH_FT : Number(feet[1]), count };
}

/** 06 §1: adjacent is five feet. */
const BASE_REACH_FT = 5;

/**
 * The gate a standing grant carries: 05's own numbers, or the tokens on the
 * scene. `false` means the sentence is gated on something this cannot judge,
 * and the grant is dropped rather than applied always.
 */
function gateFor(text, near) {
  // A bonus that scales with a count is not one flat number (the Bruiser's
  // *+1 for each other Bruiser, to a maximum of +3*).
  if (/\bfor each\b|\bto a maximum of\b/i.test(text)) return false;
  if (/\bbelow half\b/i.test(text)) return "belowHalfHealth";
  if (near) return "nearAlly";
  if (/\bwhile (?:he|she|it|they) (?:stands|is standing)\b/i.test(text)) return "standing";
  // A charge, the light and the sky are the table's call: the tool can measure
  // a distance and not a straight line (D2 SS12).
  if (TABLE_CALL.test(text)) return false;
  // *On* a turn or *in* one (the Rifleman's Steady: *a Boon on an attack Test made
  // in a turn in which it did not move*): read as `on` alone, the Boon stood on
  // every attack the rifleman made, moving or not (D-781's seed pass).
  if (/\b(?:on|in) a turn in which\b|\bwhile\b|\bagainst\b/i.test(text)) return false;
  return null;
}

/**
 * The seed laid onto a descriptor, filling only what is still at its
 * default: a figure the GM typed stays.
 */
export function mergeSeed(automation, seed) {
  const out = cleanAutomation(automation);
  if (out.kind === "none" && seed.kind) out.kind = seed.kind;
  // The reason travels with `none` and with a SHELL (D-807), and is dropped the moment the
  // row lays something - judged at the end, once every field below has been merged.
  if (!out.reason && seed.reason) out.reason = seed.reason;
  if (!out.passive.grants.length && !out.passive.refuses.length && !out.passive.senses.length && seed.passive) {
    out.passive = {
      grants: seed.passive.grants ?? [],
      refuses: seed.passive.refuses ?? [],
      senses: seed.passive.senses ?? [],
      when: seed.passive.when ?? null,
      near: seed.passive.near ?? { name: null, feet: null, count: null }
    };
  }
  if (!out.summon.entry && seed.summon) out.summon = { ...out.summon, ...seed.summon };
  if (out.afflict.kind === null && seed.afflict) out.afflict = { ...out.afflict, ...seed.afflict };
  if (out.tick.heal === null && seed.tick) out.tick = { ...out.tick, ...seed.tick };
  if (out.action === null && seed.action) out.action = seed.action;
  if (out.cost.pool === null && out.cost.amount === null && seed.cost) {
    const cost = cleanAutomation({ cost: seed.cost }).cost;
    if (cost.pool && cost.amount !== null && cost.amount >= 0) out.cost = cost;
  }
  if (out.dc === null && seed.dc !== undefined) out.dc = seed.dc;
  if (out.resist === null && seed.resist) out.resist = seed.resist;
  if (out.heal === null && seed.heal !== undefined) out.heal = seed.heal;
  // The marks travel with the figure they mark (the B8a2 pass): the whole shape, every key.
  if (out.damage.amount === null && seed.damage) {
    out.damage = { amount: seed.damage.amount, type: seed.damage.type ?? null, half: seed.damage.half === true, onFail: seed.damage.onFail === true };
  }
  if (out.uses.max === null && seed.uses) out.uses = { ...seed.uses };
  if (out.inflicts.condition === null && seed.inflicts) {
    out.inflicts = { condition: seed.inflicts.condition, value: seed.inflicts.value ?? null, until: seed.inflicts.until ?? null, onFail: seed.inflicts.onFail === true };
  }
  if (!out.area && seed.area) out.area = seed.area;
  if (out.kind === "spell" && !out.spell && seed.kind === "spell" && seed.spell) out.spell = seed.spell;
  if (out.kind !== "none" && !isShell(out)) out.reason = "";
  return out;
}

/**
 * Whether a descriptor DOES something when pressed, or stands (D-807): a heal, damage, a
 * Resilience, a condition, an attack (D-691: one with no numbers swings the block's own
 * line), an area, a spell, a summon, a tick, a venom, a Casting Test, or anything standing.
 * An action, uses and a price are what a Use SPENDS; a DC with no Resilience prints nothing.
 */
export function hasEffect(automation) {
  const a = automation ?? {};
  const p = a.passive ?? {};
  return Boolean(
    (a.heal ?? 0) > 0 || (a.damage?.amount ?? 0) > 0 || a.resist || a.inflicts?.condition
    || a.kind === "attack" || (a.attack?.bonus ?? null) !== null || (a.attack?.damage ?? null) !== null
    || (a.attack?.traits ?? []).length || a.area || a.spell || a.summon?.entry
    || (a.tick?.heal ?? 0) > 0 || a.afflict?.kind || a.casting === true
    || (p.grants ?? []).length || (p.refuses ?? []).length || (p.senses ?? []).length || p.when || p.near?.name
    // A Boss Action's plan (D-809): a door, a forced move, a drain, a zone.
    || hasPlan(a.plan)
  );
}

/**
 * A SHELL (D-807): a Use that spends what 14 prices - its action, its uses, its Mana, a Boss
 * Action's points - and lays nothing. It carries a `reason` saying why its effect is still
 * prose, as a `none` carries one saying why there is no Use at all.
 */
export function isShell(automation) {
  return isPressable(automation) && !hasEffect(automation);
}

/* -------------------------------------------- */
/*  What a standing passive does (D-691)         */
/* -------------------------------------------- */

/**
 * Whether a gate holds, from a snapshot of what the creature can see of
 * itself and the field. ONE implementation, shared by the passives and by
 * regeneration's `tick.when`, so the two cannot disagree.
 *
 * @param {string|null} when   an `AZEROTH.passiveWhen` key, or null for always
 * @param {object} state
 * @param {{value: number, max: number}} [state.health]
 * @param {Array<{name: string, feet: number}>} [state.nearby]  every other
 *   creature on the scene, by name, with the feet between the two tokens
 * @param {{name: string|null, feet: number|null, count: number|null}} [near]
 * @returns {boolean}
 */
export function gateHolds(when, { health = null, nearby = null } = {}, near = null) {
  if (!when) return true;
  if (when === "belowHalfHealth") {
    if (!health || !(health.max > 0)) return false;
    return health.value < health.max / 2;
  }
  if (when === "standing") return !health || health.value > 0;
  if (when === "nearAlly") {
    // WITH NO SCENE THERE IS NOTHING TO MEASURE, and a creature off the canvas
    // takes the bonus rather than losing it silently: 14 writes the passive as
    // the creature's ordinary state, and a token nobody has placed is not
    // evidence that it stands alone.
    if (!Array.isArray(nearby)) return true;
    if (!near?.name || !(near.feet > 0)) return false;
    const wanted = String(near.name).toLowerCase();
    const found = nearby.filter(n => String(n?.name ?? "").toLowerCase() === wanted && n.feet <= near.feet);
    return found.length >= (near.count ?? 1);
  }
  return true;
}

/**
 * Everything the standing passives on a block add up to, with each gate
 * judged against the state handed in. Pure: the caller measures the field.
 *
 * @param {Array<{automation?: object}>} rows  creature abilities and Boss Actions
 * @param {object} state  as `gateHolds` takes it
 * @returns {{
 *   refuses: string[], conditionImmunities: string[], senses: string[],
 *   defense: number, initiative: number, speed: number, attack: number,
 *   damageRating: number, armorPoint: number,
 *   abilities: Record<string, number>, fortitude: number,
 *   spellpower: Record<string, number>, ward: Record<string, number>,
 *   boons: {skills: Record<string, string[]>, tests: Record<string, number>},
 *   banes: {skills: Record<string, string[]>, tests: Record<string, number>}
 * }}
 */
export function passiveEffects(rows = [], state = {}) {
  const out = {
    refuses: [], conditionImmunities: [], senses: [],
    defense: 0, initiative: 0, speed: 0, attack: 0, damageRating: 0, armorPoint: 0,
    abilities: {}, fortitude: 0, spellpower: {}, ward: {},
    boons: { skills: {}, tests: {} }, banes: { skills: {}, tests: {} }
  };
  const SCALAR = { defense: "defense", initiative: "initiative", speed: "speed", attack: "attack", damageRating: "damageRating", armorPoint: "armorPoint" };
  for (const row of rows) {
    // READ ON EVERY KIND, not on `kind === "passive"` alone: a Water
    // Elemental's Made of Water both swims and Slows what it hits, so its
    // kind is the pressable half and its senses still stand (D-691).
    const p = row?.automation?.passive ?? null;
    if (!p) continue;
    // A refusal and a sense are what the creature IS, so no gate reaches them:
    // nothing in 14 writes *while X, it cannot be Charmed*.
    for (const id of p.refuses ?? []) {
      if (!out.refuses.includes(id)) out.refuses.push(id);
      if ((id in AZEROTH.conditions || id === "sleep") && !out.conditionImmunities.includes(id)) out.conditionImmunities.push(id);
    }
    for (const s of p.senses ?? []) if (!out.senses.includes(s)) out.senses.push(s);
    if (!(p.grants ?? []).length) continue;
    if (!gateHolds(p.when ?? null, state, p.near ?? null)) continue;
    for (const text of p.grants) {
      const g = parseGrant(text);
      if (!g) continue;
      if (SCALAR[g.kind]) out[SCALAR[g.kind]] += g.points;
      else if (g.kind === "ability") out.abilities[g.key] = (out.abilities[g.key] ?? 0) + g.points;
      else if (g.kind === "fortitude") out.fortitude += g.points;
      else if (g.kind === "spellpower") out.spellpower[g.school] = (out.spellpower[g.school] ?? 0) + g.points;
      else if (g.kind === "ward") out.ward[g.school] = (out.ward[g.school] ?? 0) + g.points;
      else if (g.kind === "boon" || g.kind === "bane") {
        const bag = g.kind === "boon" ? out.boons : out.banes;
        if (g.skill) (bag.skills[g.skill] ??= []).push(row?.name ?? text);
        else if (g.test) bag.tests[g.test] = (bag.tests[g.test] ?? 0) + 1;
      }
    }
  }
  return out;
}

/**
 * 14 §1's Boss Action economy: *a creature whose stat block lists Boss Actions
 * holds the number printed with the list, each round [...] the creature may
 * spend one to take one action from its list. They refresh at the top of the
 * round and unspent ones are lost. An action marked ×2 costs two of them.*
 *
 * The timing is the table's - 14 says *after any player character ends their
 * turn* and D2 SS12 forbids automating that - so this counts and refuses and
 * never moves the moment.
 *
 * @param {{value: number|null, max: number|null}} points
 * @param {number} cost  1, or 2 for a `×2` action
 * @returns {{ok: boolean, reason: "none"|"short"|null, held: number, left: number, cost: number}}
 */
export function spendBossPoints({ value = null, max = null } = {}, cost = 1) {
  const want = Math.max(1, Math.trunc(Number(cost)) || 1);
  if (!(max > 0)) return { ok: false, reason: "none", held: 0, left: 0, cost: want };
  const held = value ?? max;
  if (held < want) return { ok: false, reason: "short", held, left: held, cost: want };
  return { ok: true, reason: null, held, left: held - want, cost: want };
}

/**
 * The DC an ability's Test is made against: the descriptor's, else the
 * creature's Spell DC, else a Boss's DC, else 05 §3's standard DC for the
 * tier.
 */
export function abilityDC(automation = {}, system = {}) {
  return automation.dc ?? system.spells?.dc ?? system.bossDC ?? standardDC(system.tier ?? 1);
}

/**
 * What an attack's traits do to its damage: `Pierce N` is penetration, and
 * a trait that carries a school (08 §5's Flaming and kin) makes the damage
 * magical of that school. `traitSchools` maps a trait's base name to its
 * school, read off the traits pack.
 *
 * **THE LAW IS `rules/damage-spec.mjs` AND BOTH DOORS READ IT.** This used to
 * be the only reader of a school trait in the system: a character's blow was
 * built `{kind: "physical"}` off the Rating alone, so Sulfuras' Greater Flaming
 * was a mace (08 §7). 14's block names a school trait BARE, which is why a
 * trait with no grade still converts - see the module's own note.
 */
export function attackSpecFor(attack = {}, traitSchools = {}) {
  return weaponDamageSpec({ rating: attack.damage ?? 0, traits: attack.traits ?? [] }, traitSchools);
}

/**
 * What `review` says of a row's descriptor: a cost off a pool the block does
 * not hold is refused; a figure that disagrees with the prose's one clear
 * number is a note to read.
 * @returns {{reasons: Array<{code: string, params?: object}>, notes: Array<{code: string, params?: object}>}}
 */
export function reviewAutomation(row = {}, { momentum = null, power = null } = {}) {
  const reasons = [];
  const notes = [];
  const a = cleanAutomation(row.automation);
  if (!hasAutomation(a)) return { reasons, notes };
  const name = row.name ?? "";
  if (a.cost.pool && (a.cost.amount ?? 0) > 0) {
    const has = a.cost.pool === "momentum" ? momentum !== null && momentum !== undefined : power !== null && power !== undefined;
    if (!has) reasons.push({ code: "AutomationPool", params: { name, pool: a.cost.pool } });
  }
  const seed = seedAutomation(row.description);
  if (seed.damage && a.damage.amount !== null && (a.damage.amount !== seed.damage.amount || (seed.damage.type && a.damage.type !== seed.damage.type))) {
    notes.push({ code: "AutomationDamage", params: { name, have: a.damage.amount, want: seed.damage.amount } });
  }
  if (seed.dc !== undefined && a.dc !== null && a.dc !== seed.dc) notes.push({ code: "AutomationDC", params: { name, have: a.dc, want: seed.dc } });
  if (seed.resist && a.resist && a.resist !== seed.resist) notes.push({ code: "AutomationResist", params: { name, have: a.resist, want: seed.resist } });
  return { reasons, notes };
}
