/**
 * **THE SOULWARDEN'S VALOR** (02 §7, the Soulwarden's *Valor* section; the signed-off review page of
 * 2026-12-15, D-2253). Pure: no Foundry imports (CLAUDE.md §3).
 *
 * The page, verbatim:
 *
 * > **Valor.** You hold none after a rest. You gain it from the two triggers in **05-CORE-RULES** only
 * > against your **Worthy Foe**: 1 for a hit with an Attack Test against it and 1 for winning an Opposed
 * > Test against it, with 1 more for either at SL 2 or higher. A hit on any other creature gives you no
 * > Valor.
 * >
 * > You also gain 1 Valor when you take a hit meant for an ally, with **Take the Blow** or any feature or
 * > talent that moves a hit to you, and 2 when an ally within 30 feet of you drops to 0 Health. You gain
 * > it where a feature or talent says so, and in no other way.
 * >
 * > Your Valor is capped by your tier: 3 at tier 1, 5 at tier 2, 8 at tier 3 and 10 at tier 4. It stays
 * > with you between fights. A Short Rest, a Long Rest and a Critical Injury empty it, and spending is the
 * > only other way it falls.
 * >
 * > You spend Valor on **Parry** (1 Valor), on every maneuver, and where a feature or talent names it.
 *
 * Where each rule lives, beside the other kept pools:
 *
 * - **The cap**: `momentum.mjs#capFor` asks `valorCap(tier)`. The class item's printed cap is the tier 1
 *   rung and is never read alone.
 * - **Kept between fights**: `kept-pools.mjs#EMPTIED_BY.valor` names a Critical Injury, a Short Rest and a
 *   Long Rest, so a fight's start and end leave it, and so does **Guard** (`momentum.mjs#GUARD_KEEPS`
 *   names it too, as it names Hatred, so the Guard step's own list says it).
 * - **Named gains only**: `named-gains.mjs#VALOR_GAIN_SOURCES`, so `AzerothActor#writePoolsNow` refuses a
 *   rise that names none; `runes.mjs#NO_UNIVERSAL_GAINS` names it, so 05 §11's +1 for a hit on just any
 *   creature never reaches it (the Worthy Foe's own hit is the `foeHit` door the class team writes).
 * - **What it pays**: every cost by kind, as Tempo and Tribute do: `essence.mjs#paysByKind` answers true
 *   with no branch of its own, and **Parry** costs 1 Valor, out of Valor itself, at the one Parry price every
 *   Momentum pool pays (`reactions.mjs#PARRY_COST`; `soulwarden-features.test.mjs` holds 02's *(1 Valor)* to it).
 */

/** The Momentum pool's key (`AZEROTH.momentumTypes`). */
export const VALOR = "valor";

/** The class's identifier (`CLASS_ORDER`). */
export const SOULWARDEN = "soulwarden";

/** The cap by tier, index 0 is tier 1: *3 at tier 1, 5 at tier 2, 8 at tier 3 and 10 at tier 4*. */
export const VALOR_CAPS = Object.freeze([3, 5, 8, 10]);

/**
 * The page's *Gaining Valor* table, each trigger by its source word (`named-gains.mjs#VALOR_GAIN_SOURCES`):
 * a hit with an Attack Test against the Worthy Foe, winning an Opposed Test against it, either at SL 2 or
 * higher 1 more, a hit meant for an ally taken, and an ally within 30 feet dropping to 0 Health.
 */
export const VALOR_TRIGGERS = Object.freeze({
  foeHit: 1,
  foeOpposed: 1,
  takeHit: 1,
  allyDown: 2
});

/** *with 1 more for either at SL 2 or higher*. */
export const VALOR_SL2_EXTRA = 1;

/** The SL that gives the 1 more. */
export const VALOR_SL2 = 2;

/** *2 when an ally within 30 feet of you drops to 0 Health*: the reach. */
export const VALOR_ALLY_DOWN_FEET = 30;

const int = v => Math.trunc(Number(v)) || 0;

/**
 * **VALOR'S CAP BY TIER**: 3, 5, 8, 10. A tier outside 1 to 4 is clamped into it.
 *
 * @param {number} tier
 * @returns {number}
 */
export function valorCap(tier = 1) {
  const t = Math.max(1, Math.min(4, int(tier) || 1));
  return VALOR_CAPS[t - 1];
}

/**
 * **THE VALOR ONE TRIGGER GIVES** (the page's *Gaining Valor* table). `foeHit` and `foeOpposed` take the 1
 * more at SL 2 or higher; `takeHit` and `allyDown` take none. A trigger the table does not name gives 0,
 * and so does a hit or an Opposed Test against any creature but the Worthy Foe - the caller hands the
 * trigger only when the target is the Worthy Foe (*A hit on any other creature gives you no Valor*).
 *
 * @param {{trigger: string, sl?: number}} o
 * @returns {number}
 */
export function valorFromTrigger({ trigger = null, sl = 0 } = {}) {
  const base = VALOR_TRIGGERS[trigger] ?? 0;
  if (!base) return 0;
  const extra = (trigger === "foeHit" || trigger === "foeOpposed") && int(sl) >= VALOR_SL2 ? VALOR_SL2_EXTRA : 0;
  return base + extra;
}
