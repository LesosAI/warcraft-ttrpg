/**
 * **POISON CRAFT** (02 *Rogue*, level 3; D-2570 to D-2574; the Rogue, Druid
 * and Ranger rework). Pure functions, no Foundry imports and no
 * `Math.random` (CLAUDE.md §3).
 *
 * 02: *You know two poisons of recipe tier 1 from 08-EQUIPMENT, Poisons. Each
 * time you reach a new tier you learn three more, of that tier or lower. When
 * you finish a Short or Long Rest with a Poisoner's kit, choose one poison you
 * know and make a Poison Test: a Craft Test from 03-PROFESSIONS that uses your
 * Intelligence modifier, your tier in place of a profession's Rank, and the
 * kit's bonus. Its DC is the Easy DC for the poison's recipe tier in
 * 05-CORE-RULES. On a success you make 2 doses, plus 1 for each Success Level,
 * to no more than 2 plus your tier. On a failure you make 1 dose. A poison of
 * recipe tier 1 or 2 takes no materials. A batch of a tier 3 poison takes 1
 * Large venom sac and a batch of a tier 4 poison 1 Huge venom sac. A dose you
 * make is an ordinary poison in your bags, and anyone may use it. A dose you
 * make with Poison Craft uses your Spell DC in place of its own when yours is
 * higher.*
 *
 * Three more sentences ride the same Test: 04's **Master Poisoner** (*a Boon on
 * your Poison Test, and a success makes 1 more dose*), 02's **Poisoner** at
 * level 14 (*a success makes a second batch of the same size, of the same
 * poison or another you know of that recipe tier or lower*), and 08 §11's bag law (*A poison stacks two to a
 * slot*, `slots.mjs#POISON_STACK`). **There is no rack** (the lead's last
 * word on the plan): a dose is an ordinary item in the bags.
 *
 * A Poison Test is a Craft Test, so it carries no Proficiency and reads the
 * adjusted total alone (`resolution.mjs#resolveAdjusted`: no natural 1 or 20
 * is special, D-1980), and the DC is 05 §3's Easy column through
 * `crafting.mjs#craftDC`. It is ONE Test, never a stored project.
 */

import { craftDC } from "./crafting.mjs";
import { toolBonus } from "./professions.mjs";
import { resolveAdjusted } from "./resolution.mjs";

/** The kit the Test is made with (08 §11's *Poisoner's kit*). */
export const POISON_KIT = "poisoners-kit";

/** 02: *two poisons of recipe tier 1*, then *three more* at each new tier. */
export const POISONS_KNOWN = Object.freeze({ first: 2, perTier: 3 });

/**
 * 02's materials by the poison's recipe tier: none at 1 and 2, one Large
 * venom sac at 3, one Huge venom sac at 4. A batch takes them, so Poisoner's
 * second batch takes its own (MY READING: 02 says *a batch* takes the sac).
 */
export const POISON_MATERIALS = Object.freeze({
  1: null,
  2: null,
  3: Object.freeze({ identifier: "large-venom-sac", count: 1 }),
  4: Object.freeze({ identifier: "huge-venom-sac", count: 1 })
});

/**
 * 08 §12: *the DC is set by the poison's tier: 13 at tier 2, 15 at tier 3 and
 * 17 at tier 4.* A tier 1 poison takes no Test (Blade venom, Dulling oil). The
 * gear parser holds every row of *Poison, with a Test* to this table.
 */
export const POISON_TIER_DC = Object.freeze({ 2: 13, 3: 15, 4: 17 });

/** The refusals the plan judges, each a lang key under `AZEROTH.PoisonCraft.Refuse`. */
export const POISON_CRAFT_REFUSALS = Object.freeze({
  noKit: "AZEROTH.PoisonCraft.Refuse.NoKit",
  notKnown: "AZEROTH.PoisonCraft.Refuse.NotKnown",
  materials: "AZEROTH.PoisonCraft.Refuse.Materials",
  noSecond: "AZEROTH.PoisonCraft.Refuse.NoSecond",
  secondTier: "AZEROTH.PoisonCraft.Refuse.SecondTier",
  noRoom: "AZEROTH.PoisonCraft.Refuse.NoRoom"
});

const tierOf = t => Math.min(4, Math.max(1, Math.trunc(Number(t)) || 1));

/** How many poisons a Rogue of this tier knows: 2, 5, 8, 11. */
export function poisonsKnownAt(tier) {
  return POISONS_KNOWN.first + POISONS_KNOWN.perTier * (tierOf(tier) - 1);
}

/**
 * The slots a tier has handed out, each with the highest recipe tier it may
 * hold: two of tier 1, then three of each tier reached (*of that tier or
 * lower*).
 */
export function knownSlots(tier) {
  const slots = [1, 1];
  for (let t = 2; t <= tierOf(tier); t++) slots.push(t, t, t);
  return slots;
}

/**
 * Whether a list of known poisons is one this tier may hold, judged by their
 * recipe tiers: no more than `poisonsKnownAt`, and every poison sits in a slot
 * of its tier or higher. Answers null or a reason word (`tooMany`, `tooHigh`).
 *
 * @param {number[]} poisonTiers  the recipe tier of each poison known
 * @param {number} tier           the character's tier
 */
export function knownRefusal(poisonTiers = [], tier = 1) {
  const tiers = poisonTiers.map(t => tierOf(t)).sort((a, b) => b - a);
  const slots = knownSlots(tier).sort((a, b) => b - a);
  if (tiers.length > slots.length) return "tooMany";
  for (let i = 0; i < tiers.length; i++) if (tiers[i] > slots[i]) return "tooHigh";
  return null;
}

/** 05 §3's Easy DC for the poison's recipe tier. */
export function poisonTestDC(poisonTier) {
  return craftDC(tierOf(poisonTier));
}

/**
 * The Poison Test's modifier, part by part: the Intelligence modifier, the
 * character's tier in place of a profession's Rank, and the kit's rarity bonus
 * (`professions.mjs#toolBonus`). No Proficiency.
 */
export function poisonTestParts({ intMod = 0, tier = 1, kitRarity = "common" } = {}) {
  const parts = [
    { key: "ability", value: Math.trunc(Number(intMod)) || 0 },
    { key: "tier", value: tierOf(tier) }
  ];
  const kit = toolBonus(kitRarity);
  if (kit) parts.push({ key: "tool", value: kit, rarity: kitRarity });
  return parts;
}

/** The sum of `poisonTestParts`. */
export function poisonTestModifier(o = {}) {
  return poisonTestParts(o).reduce((n, p) => n + p.value, 0);
}

/** The Test read off a die: the adjusted total alone, as every Craft Test. */
export function resolvePoisonTest({ natural, modifier = 0, dc = 8 } = {}) {
  return resolveAdjusted({ natural, modifier, dc });
}

/**
 * How many doses ONE batch makes. A success: 2 plus 1 for each Success Level,
 * to no more than 2 plus the tier; Master Poisoner's *1 more dose* lands after
 * the cap (MY READING: the talent says *makes 1 more dose*, and the book
 * team's figures count it past the cap). A failure: 1, with no Master
 * Poisoner dose.
 */
export function dosesFor({ success, sl = 0, tier = 1, masterPoisoner = false } = {}) {
  if (!success) return 1;
  const made = Math.min(2 + Math.max(0, Math.trunc(Number(sl)) || 0), 2 + tierOf(tier));
  return made + (masterPoisoner ? 1 : 0);
}

/** Poisoner's second batch: only on a success, and only at level 14 (02). */
export function batchesFor({ success, poisoner = false } = {}) {
  return success && poisoner ? 2 : 1;
}

/** The materials one batch of a poison of this recipe tier takes, or null. */
export function materialsFor(poisonTier) {
  return POISON_MATERIALS[tierOf(poisonTier)] ?? null;
}

/**
 * The Test DC a made dose carries: the Rogue's Spell DC where it is higher than
 * the poison's own. A poison with no Test keeps none.
 */
export function madeDoseDc(doseDc, spellDc) {
  const own = Number(doseDc);
  if (doseDc === null || doseDc === undefined || !Number.isFinite(own)) return doseDc ?? null;
  const spell = Number(spellDc);
  return Number.isFinite(spell) && spell > own ? spell : own;
}

/**
 * The made dose's `use`, stamped: a copy with `resist.dc` raised to the Spell
 * DC where that is higher. The stamp goes into the key the pack already holds,
 * so the dose stays an ordinary poison anyone may use. Never mutates.
 */
export function madeDoseUse(use, spellDc) {
  if (!use || typeof use !== "object") return use ?? null;
  const out = structuredClone(use);
  if (out.resist && typeof out.resist === "object") out.resist.dc = madeDoseDc(out.resist.dc ?? null, spellDc);
  return out;
}

/**
 * The most doses ONE batch can make at this tier: a success at the cap, plus
 * Master Poisoner's dose. What the bags are judged against BEFORE the Test.
 */
export function maxDosesFor({ tier = 1, masterPoisoner = false } = {}) {
  return 2 + tierOf(tier) + (masterPoisoner ? 1 : 0);
}

/** Sum a list of `{identifier, count}` into a sorted list, one row an identifier. */
function tally(rows) {
  const need = new Map();
  for (const m of rows) if (m) need.set(m.identifier, (need.get(m.identifier) ?? 0) + m.count);
  return [...need.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([identifier, count]) => ({ identifier, count }));
}

/**
 * **THE WHOLE JUDGEMENT, BEFORE ANYTHING IS SPENT.** One rest's Poison Test:
 * the kit carried, the poison known, and the first batch's materials held. The
 * plan carries the facts its outcome reads (`tier`, `masterPoisoner`,
 * `poisoner`), so `poisonCraftOutcome` can never be handed others, and the
 * batch's `maxDoses`, the worst case the door judges the bags against before
 * the roll (D-745's order: the doses are created before a sac is spent).
 * Poisoner's second batch is asked AFTER a success (`secondBatchPlan`).
 *
 * @param {object} o
 * @param {string[]} o.known          identifiers of the poisons known
 * @param {{identifier: string, tier: number}} o.poison   the poison chosen
 * @param {boolean} [o.poisoner]      holds Poisoner (level 14)
 * @param {string|null} o.kitRarity   the carried kit's rarity, null where none is carried
 * @param {Record<string, number>} [o.held]  materials held, by identifier
 * @param {number} o.tier, o.intMod
 * @param {boolean} [o.masterPoisoner]
 * @returns {{refusal: string}|{dc: number, parts: object[], modifier: number, boons: number, tier: number,
 *   masterPoisoner: boolean, poisoner: boolean, batch: object, maxDoses: number, materials: object[]}}
 */
export function poisonCraftPlan({
  known = [], poison = null, poisoner = false, kitRarity = null,
  held = {}, tier = 1, intMod = 0, masterPoisoner = false
} = {}) {
  if (kitRarity === null || kitRarity === undefined) return { refusal: POISON_CRAFT_REFUSALS.noKit };
  if (!poison || !new Set(known).has(poison.identifier)) return { refusal: POISON_CRAFT_REFUSALS.notKnown };
  const materials = tally([materialsFor(poison.tier)]);
  if (materials.some(m => (Number(held[m.identifier]) || 0) < m.count)) return { refusal: POISON_CRAFT_REFUSALS.materials };
  const parts = poisonTestParts({ intMod, tier, kitRarity });
  const maxDoses = maxDosesFor({ tier, masterPoisoner });
  return {
    dc: poisonTestDC(poison.tier),
    parts,
    modifier: parts.reduce((n, p) => n + p.value, 0),
    boons: masterPoisoner ? 1 : 0,
    tier: tierOf(tier),
    masterPoisoner: Boolean(masterPoisoner),
    poisoner: Boolean(poisoner),
    batch: { identifier: poison.identifier, tier: tierOf(poison.tier), maxDoses },
    maxDoses,
    materials
  };
}

/**
 * What a judged plan's Test makes: the first batch's doses and the materials
 * it spends, and whether Poisoner's second batch may be asked (a success, and
 * Poisoner held). The facts are the plan's own.
 */
export function poisonCraftOutcome(plan, { success, sl = 0 } = {}) {
  if (!plan || plan.refusal) return null;
  const doses = dosesFor({ success, sl, tier: plan.tier, masterPoisoner: plan.masterPoisoner });
  return {
    success: Boolean(success),
    doses,
    made: [{ identifier: plan.batch.identifier, tier: plan.batch.tier, doses }],
    spent: plan.materials.map(m => ({ ...m })),
    second: batchesFor({ success, poisoner: plan.poisoner }) > 1
  };
}

/**
 * **WHICH POISONS POISONER'S SECOND BATCH MAY BE**, each with its refusal or
 * null: a poison known, of a recipe tier no higher than the first batch's
 * (02's Poisoner: *of the same poison or another you know of that recipe tier
 * or lower*; the lead, D-2583: the Test's DC was the first poison's, so a tier 1
 * DC never buys a tier 4 batch), whose materials are held once the first
 * batch's are spent.
 *
 * @param {object} plan     the judged plan
 * @param {Array<{identifier: string, tier: number}>} known  the poisons known
 * @param {Record<string, number>} [held]  materials held BEFORE the first batch spent its own
 */
export function secondBatchOptions(plan, known = [], held = {}) {
  if (!plan || plan.refusal) return [];
  const left = { ...held };
  for (const m of plan.materials) left[m.identifier] = (Number(left[m.identifier]) || 0) - m.count;
  return [...known].map(p => {
    const t = tierOf(p.tier);
    let refusal = null;
    if (t > plan.batch.tier) refusal = POISON_CRAFT_REFUSALS.secondTier;
    else {
      const m = materialsFor(t);
      if (m && (Number(left[m.identifier]) || 0) < m.count) refusal = POISON_CRAFT_REFUSALS.materials;
    }
    return { identifier: p.identifier, tier: t, refusal };
  });
}

/**
 * **POISONER'S SECOND BATCH, JUDGED WHOLE**: the same size as the first, of the
 * poison picked, or a refusal. Asked only where the outcome allows a second.
 *
 * @returns {{refusal: string}|{batch: {identifier: string, tier: number, doses: number}, spent: object[]}}
 */
export function secondBatchPlan(plan, outcome, second, { known = [], held = {} } = {}) {
  if (!plan || plan.refusal || !outcome?.second) return { refusal: POISON_CRAFT_REFUSALS.noSecond };
  if (!second) return { refusal: POISON_CRAFT_REFUSALS.notKnown };
  const row = secondBatchOptions(plan, known, held).find(o => o.identifier === second.identifier) ?? null;
  if (!row) return { refusal: POISON_CRAFT_REFUSALS.notKnown };
  if (row.refusal) return { refusal: row.refusal };
  return { batch: { identifier: row.identifier, tier: row.tier, doses: outcome.doses }, spent: tally([materialsFor(row.tier)]) };
}
