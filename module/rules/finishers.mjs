/**
 * **THE ROGUE'S FINISHERS** (02 *Rogue*, the **Finishers** table; 04's Rupture
 * and Shackle; D-2575 to D-2578, the Rogue, Druid and Ranger rework). Pure
 * functions, no Foundry imports (CLAUDE.md §3).
 *
 * 02: *Finisher. When an attack of yours hits, you may spend all your Combo
 * Points on one finisher you know from the Finishers table. You know
 * Eviscerate.* and *Each finisher spends all your Combo Points. X is the number
 * you spend.* The table names four, each learned by a class feature at its
 * level; **Rupture** (Assassination) and **Shackle** (Warden) each teach one
 * more through 04.
 *
 * This module is the law: which finishers a Rogue knows, and what 02's four do
 * for X. The attack dialog's finisher lines (`finisherLines`) and the attack
 * door read it; the talents that patch the Finisher
 * (`class-talents.mjs#finisherOptionsFor`) are the ONE home of Rupture's and
 * Shackle's numbers, Ruthlessness's points back and Death Mark's free spend,
 * and `deathMarkAllows` limits that free spend to the two finishers 04 names.
 */

/** A finisher's source: a class feature at its level, or a talent by identifier. */
export const FINISHERS = Object.freeze({
  eviscerate: Object.freeze({ feature: "Finisher", level: 1 }),
  sliceAndDice: Object.freeze({ feature: "Slice and Dice", level: 5 }),
  kidneyShot: Object.freeze({ feature: "Kidney Shot", level: 9 }),
  exposeArmor: Object.freeze({ feature: "Expose Armor", level: 17 }),
  rupture: Object.freeze({ talent: "rupture" }),
  shackle: Object.freeze({ talent: "shackle" })
});

/** The order a chooser lists them in: the table's, then the talents'. */
export const FINISHER_ORDER = Object.freeze(["eviscerate", "sliceAndDice", "kidneyShot", "exposeArmor", "rupture", "shackle"]);

/** 04's Death Mark: *your Eviscerate or Rupture against it costs no Combo Points*. */
export const DEATH_MARK_FINISHERS = Object.freeze(["eviscerate", "rupture"]);

/** Kidney Shot: *If X is 4 or more, it is Stunned ... instead. A Boss is never Stunned by it.* */
export const KIDNEY_STUN_AT = 4;

/** Slice and Dice: *your weapon attacks deal 1 more damage*. */
export const SLICE_DAMAGE = 1;

const X = x => Math.max(0, Math.trunc(Number(x)) || 0);

/**
 * The finishers a Rogue knows: those whose class feature is held (read by
 * name, the way the sync grants it), and those whose talent is taken. A
 * character holding the Finisher feature always knows Eviscerate.
 *
 * @param {{features?: Iterable<string>, talents?: Iterable<string>}} o
 *   the names of the class features held, and the identifiers of the talents taken
 * @returns {string[]} keys, in `FINISHER_ORDER`
 */
export function finishersKnown({ features = [], talents = [] } = {}) {
  const held = new Set(features);
  const taken = new Set(talents);
  if (!held.has("Finisher")) return [];
  return FINISHER_ORDER.filter(key => {
    const f = FINISHERS[key];
    return f.feature ? held.has(f.feature) : taken.has(f.talent);
  });
}

/** The finishers a Rogue of this level knows from the table alone, as the sync grants them. */
export function finishersAtLevel(level) {
  const lv = Math.trunc(Number(level)) || 0;
  return FINISHER_ORDER.filter(key => FINISHERS[key].feature && FINISHERS[key].level <= lv);
}

/** Whether Death Mark's free spend may go on this finisher. */
export function deathMarkAllows(key) {
  return DEATH_MARK_FINISHERS.includes(key);
}

/**
 * Kidney Shot's failure: the Reaction lost and Slowed, or Stunned at X of 4 or
 * more; a Boss is never Stunned, and keeps the Slowed (MY READING: *never
 * Stunned by it* takes away the *instead*, not the whole failure).
 */
export function kidneyShotCondition(x, { boss = false } = {}) {
  return X(x) >= KIDNEY_STUN_AT && !boss ? "stunned" : "slowed";
}

/** Expose Armor: *fewer Armor Points at every location: half of X, rounded up.* */
export function exposeArmorLoss(x) {
  return Math.ceil(X(x) / 2);
}

/**
 * *It does not add to Sunder*: where a location is already Sundered, the
 * points lost there are the greater of the two, never their sum (MY READING of
 * *does not add to*).
 *
 * @param {number} exposed   Expose Armor's loss at the location
 * @param {number} sundered  Sunder's loss at the location
 */
export function armorLossWithSunder(exposed = 0, sundered = 0) {
  return Math.max(X(exposed), X(sundered));
}

/**
 * What one of 02's four finishers does for X, as data the door lays. `boss` is
 * the target's weight class. Rupture and Shackle answer null here: the talent's
 * patch carries them (`class-talents.mjs#finisherOptionsFor`).
 *
 * @returns {object|null}
 */
export function finisherOutcome(key, x, { boss = false } = {}) {
  const n = X(x);
  switch (key) {
    case "eviscerate":
      return { key, damage: n };
    case "sliceAndDice":
      // *For X rounds, your weapon attacks deal 1 more damage and the second
      // roll of your Extra Attack builds Combo Points.*
      return { key, rounds: n, weaponDamage: SLICE_DAMAGE, extraAttackBuilds: true };
    case "kidneyShot":
      // *The target makes a Body Resilience Test against your Spell DC. On a
      // failure it loses its Reaction and is Slowed until the end of its next turn.*
      return {
        key,
        resist: { resilience: "body", dc: "spellDc" },
        onFail: { loseReaction: true, condition: kidneyShotCondition(n, { boss }), until: "targetTurnEnd" }
      };
    case "exposeArmor":
      // *For 1 minute the target has fewer Armor Points at every location.*
      return { key, ap: exposeArmorLoss(n), duration: { value: 1, units: "minutes" }, addsToSunder: false };
    // Rupture and Shackle are not here: their numbers have ONE home, the talent's
    // `mod("Finisher", ...)` patch read by `class-talents.mjs#finisherOptionsFor`.
    default:
      return null;
  }
}
