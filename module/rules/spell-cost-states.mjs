/**
 * **WHAT A SELF SPELL'S LAID EFFECT DOES TO THE CASTER'S OTHER SPELLS** (07; D-2534; the
 * lead: *"Rimeblood spell did not discount Blizzard as it should have"*). Pure, no Foundry
 * imports (CLAUDE.md §3).
 *
 * Four of 07's lasting Self spells lower what the caster's own spells cost, and two of them
 * give the caster's Casting Tests a Boon, for as long as the effect stands:
 *
 * - **Rimeblood**: *Your Casting Tests gain a Boon for the duration, and your Frost spells
 *   cost 1 less Mana, to a minimum of 1.*
 * - **Winterborn**: *Your Frost spells cost 3 Mana less, to a minimum of 1.*
 * - **Celestial Alignment**: *your Arcane and your Nature spells each cost 4 Mana less, to a
 *   minimum of 1, and your Casting Tests for both gain a Boon.*
 * - **Tree of Life**: *your healing spells cost half their Mana, rounded down.*
 *
 * The card's Apply laid an effect carrying the entry's words and no mechanics, because
 * nothing read these sentences, so Blizzard cost its full price under Rimeblood. The state
 * rides the SAME flag 04's Icy Veins lays (`class-talents.mjs#VEINS_FLAG`), so the one
 * reading at the cast's payment (`spellDiscountFor`), the dialog's price and the dialog's
 * Boon line (`castingBoonsFor`) reach it with no second door.
 *
 * The table is hand-reviewed and keyed by the spell's identifier. `spell-cost-states.test.mjs`
 * reads 07 and fails on an entry whose words lower a spell's cost and that has no row here,
 * and on a row whose numbers differ from the entry's.
 */

/**
 * @typedef {object} SpellCostState
 * @property {string[]} schools      the spells' own schools the discount reaches ([] = none by school)
 * @property {number} less           Mana off each such spell
 * @property {number} min            the floor the discount stops at (07: *to a minimum of 1*)
 * @property {boolean} healing       the discount reaches the caster's healing spells (Tree of Life)
 * @property {boolean} half          the spell costs half its Mana, rounded down, in place of `less`
 * @property {number} boons          Boons on the caster's Casting Tests
 * @property {string[]|null} boonSchools  the schools whose Casting Tests take the Boon; null = every one
 */

const row = o => Object.freeze({
  schools: Object.freeze([...(o.schools ?? [])]),
  less: o.less ?? 0,
  min: o.min ?? 0,
  healing: o.healing === true,
  half: o.half === true,
  boons: o.boons ?? 0,
  boonSchools: o.boonSchools ? Object.freeze([...o.boonSchools]) : null
});

/** @type {Readonly<Record<string, SpellCostState>>} */
export const SPELL_COST_STATES = Object.freeze({
  rimeblood: row({ schools: ["frost"], less: 1, min: 1, boons: 1 }),
  winterborn: row({ schools: ["frost"], less: 3, min: 1 }),
  // *your Casting Tests for both gain a Boon*: the Boon reaches an Arcane or a Nature
  // Casting Test alone.
  "celestial-alignment": row({ schools: ["arcane", "nature"], less: 4, min: 1, boons: 1, boonSchools: ["arcane", "nature"] }),
  // *cost half their Mana, rounded down*: a healing spell of any school.
  "tree-of-life": row({ healing: true, half: true })
});

/**
 * The cost state a spell's laid effect carries, in `class-talents.mjs#veinsStates`' shape,
 * or null for a spell that lowers no cost.
 *
 * @param {string|null|undefined} identifier  the spell's identifier
 * @param {string} [source]                   the name the discount is said in (the spell's)
 * @returns {{boons: number, boonSchools: string[]|null, schools: string[], less: number, min: number, healing: boolean, half: boolean, source: string}|null}
 */
export function spellCostStateFor(identifier, source = "") {
  const r = SPELL_COST_STATES[String(identifier ?? "")];
  if (!r) return null;
  return {
    boons: r.boons, boonSchools: r.boonSchools ? [...r.boonSchools] : null, schools: [...r.schools],
    less: r.less, min: r.min, healing: r.healing, half: r.half, source: String(source ?? "")
  };
}

/**
 * **WHAT ONE STANDING STATE TAKES OFF ONE SPELL** (the one reading `spellDiscountFor` asks of
 * each state). `left` is what the spell costs before this state, after every earlier
 * discount. A state reaches a spell of one of its `schools`, or, where `healing` is set, a
 * healing spell. `half` makes the spell cost half of `left`, rounded down; otherwise `less`
 * comes off. Neither takes the cost below the state's own `min` (MY READING, as Emberstorm's
 * floor: the minimum is of the cost the state reduces).
 *
 * @param {{schools?: string[], less?: number, min?: number, healing?: boolean, half?: boolean}} state
 * @param {{school?: string|null, healing?: boolean, left?: number}} spell
 * @returns {number} the Mana this state takes off, never negative
 */
export function stateDiscount(state = {}, { school = null, healing = false, left = 0 } = {}) {
  const have = Math.max(0, Math.trunc(Number(left)) || 0);
  if (have <= 0) return 0;
  const bySchool = Boolean(school) && (state?.schools ?? []).includes(school);
  const byHealing = state?.healing === true && healing === true;
  if (!bySchool && !byHealing) return 0;
  const floor = Math.max(0, Math.trunc(Number(state?.min)) || 0);
  const room = Math.max(0, have - floor);
  const want = state?.half === true ? have - Math.floor(have / 2) : Math.max(0, Math.trunc(Number(state?.less)) || 0);
  return Math.min(want, room);
}

/**
 * Whether a standing state's Boon reaches a Casting Test for a spell of `school`: every
 * Casting Test where the state names no school (Icy Veins, Rimeblood), else only one of the
 * schools it names (Celestial Alignment). A Casting Test whose spell is not known (a casting
 * feature's) takes a Boon that names no school, and none that names one (MY READING).
 *
 * @param {{boonSchools?: string[]|null}} state
 * @param {string|null} school
 */
export function stateBoonReaches(state = {}, school = null) {
  const only = state?.boonSchools;
  if (!Array.isArray(only)) return true;
  return Boolean(school) && only.includes(school);
}
