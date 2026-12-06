/**
 * **A SPELL'S SUCCESS LEVEL ADDS TO ITS DAMAGE** (07 §9; D-2219, the lead's ruling 13):
 * *A spell that deals damage adds its Casting Test's Success Level to that damage, as a
 * weapon does.* Pure: no Foundry imports (CLAUDE.md §3).
 *
 * The addition itself is the one resolver's (`mitigation.mjs#resolveDamage`, `addsCastSl`):
 * the SL comes before the Ward and the Ward comes off ONCE, as a weapon's Armor Points do.
 * This module is the bookkeeping around it - WHICH landing carries the SL:
 *
 * - **The cast's own damage** carries it on every creature the card strikes. An area spell
 *   makes ONE Casting Test, so every creature caught takes the same SL, less its own Ward.
 * - **Damage over time adds it ONCE, when the spell's damage first lands.** A cast that deals
 *   its own damage spends it there and its tick carries none (`tickFirstSl` answers 0). A cast
 *   that deals nothing until its tick lays the SL on the tick (`castSl`), and the FIRST landing
 *   spends it (`tickSlLanding`).
 * - **A placed area's later strikes** (the start-of-turn tick, an entry, a failed area Test)
 *   carry it on each creature's first landing from the cast - the Potent shape (02 §7,
 *   `rules/essence.mjs#potentAreaRise`): the Region keeps `castSl` and the creatures it has
 *   already reached (`slStruck`), seeded with those the cast's own blow struck
 *   (`castSlAreaFlags`).
 *
 * The SL is the cast's recorded SL: Well Fed's +1 is in it (05 §16, applied at
 * `AzerothRoll.build`) and it is capped at 05 §2's 10. A failed Casting Test deals nothing,
 * so it carries none. Healing gains nothing.
 */

import { SL_CAP } from "./resolution.mjs";

/** The Success Level a spell's damage adds: a whole number from 0 to 05 §2's cap. */
export function castSlOf(sl) {
  const n = Math.trunc(Number(sl)) || 0;
  return Math.max(0, Math.min(SL_CAP, n));
}

/**
 * **THE SL A LAID TICK CARRIES TO ITS FIRST LANDING.** None where the cast dealt its own
 * damage (it rode that landing), none for a heal, none on a failure.
 *
 * @param {{kind?: string|null}|null} tick  the stored tick descriptor
 * @param {{sl?: number, success?: boolean, castDeals?: boolean}} o
 * @returns {number}
 */
export function tickFirstSl(tick, { sl = 0, success = false, castDeals = false } = {}) {
  if (!success || castDeals || tick?.kind !== "damage") return 0;
  return castSlOf(sl);
}

/**
 * **WHAT ONE LANDING OF A LAID TICK ADDS** and whether it spends the record: the first
 * landing of a damage tick carrying `castSl` adds it; every later landing - an extra landing
 * in the same turn included - adds nothing.
 *
 * @param {{kind?: string, castSl?: number}|null} tick
 * @param {{landed?: number}} [o]  how many landings this turn have already been made
 * @returns {{sl: number, spend: boolean}}
 */
export function tickSlLanding(tick, { landed = 0 } = {}) {
  const sl = tick?.kind === "damage" ? castSlOf(tick?.castSl) : 0;
  if (!sl || landed > 0) return { sl: 0, spend: false };
  return { sl, spend: true };
}

/**
 * **THE SL A PLACED AREA'S STRIKE CARRIES** for one creature, off the Region's own record:
 * the cast's SL on the creature's first landing from it, nothing after.
 *
 * @param {{castSl?: number, struck?: string[], uuid?: string|null, damage?: object|null}} o
 * @returns {{damage: object|null, added: number}}
 */
export function areaStrikeSl({ castSl = 0, struck = [], uuid = null, damage = null } = {}) {
  const n = castSlOf(castSl);
  const same = { damage: damage ?? null, added: 0 };
  if (!n || !damage || typeof damage !== "object" || typeof uuid !== "string" || !uuid) return same;
  if (Array.isArray(struck) && struck.includes(uuid)) return same;
  return { damage: { ...damage, sl: n }, added: n };
}

/**
 * **WHAT A PLACED AREA KEEPS OF ITS CAST'S SL**, off the spell card's flags: `castSl` and the
 * creatures already struck (`slStruck`) - those the cast's own blow reached, where it dealt
 * its own damage and the target's own verdict did not fail. Nothing for a failed cast, a
 * feature's or an ability's card (no spell), or a card written before the rule
 * (`castSlStrikes` absent).
 *
 * @param {object} flags  the card's flags
 * @param {Array<string|null>} targets  the uuids its target rows resolve to
 * @returns {{castSl?: number, slStruck?: string[]}}
 */
export function castSlAreaFlags(flags = {}, targets = []) {
  if (flags?.success !== true || typeof flags?.castSlStrikes !== "boolean") return {};
  if (flags.kind === "feature" || flags.kind === "ability") return {};
  const n = castSlOf(flags.sl);
  if (!n) return {};
  const verdicts = Array.isArray(flags.eachTarget) ? (targets ?? []).map((_, i) => flags.eachTarget[i]?.success ?? null) : null;
  const struck = [];
  if (flags.castSlStrikes) {
    (targets ?? []).forEach((uuid, i) => {
      if (typeof uuid !== "string" || !uuid || struck.includes(uuid)) return;
      if (Array.isArray(verdicts) && verdicts[i] === false) return;
      struck.push(uuid);
    });
  }
  return { castSl: n, slStruck: struck };
}

/**
 * **WHAT A SELF-CENTRED AREA'S SUSTAIN ENTRY KEEPS OF ITS CAST'S SL** (Immolation, Immolation
 * Aura, Shroud of Sorrow: an area centred on the caster that no Region carries). `castSl` where
 * the cast succeeded and the area's tick deals damage; nothing for a heal-only area (Tree of
 * Life), a failed cast or an SL of 0. Who has taken it is kept beside the entry, by cast
 * (`canvas/sustained-areas.mjs#SELF_SL_FLAG`), so the entry is written once, at the cast.
 *
 * @param {{areaTick?: object|null, success?: boolean, sl?: number}} o
 * @returns {{castSl?: number}}
 */
export function selfAreaSl({ areaTick = null, success = false, sl = 0 } = {}) {
  const d = areaTick?.damage;
  // A Rating or a Rating read off the caster (Shroud of Sorrow's half the Charisma); Hearthfire's
  // rewritten Immolation keeps a damage object with no Rating, and heals.
  const deals = d && typeof d === "object" && ((d.rating !== null && d.rating !== undefined) || Boolean(d.ratingFrom));
  if (!success || areaTick?.centre !== "self" || !deals) return {};
  const n = castSlOf(sl);
  return n ? { castSl: n } : {};
}

/**
 * **WHAT A SELF-CENTRED AREA'S BLOW BACK LANDS AT THE APPLY** (Immolation: *a creature that hits
 * you with a melee attack takes 2 Fire damage*). The attacker's card recorded both numbers, worked
 * out against the attacker's own Ward when the card was written: `amount` with the cast's SL and
 * `bare` without it (null where the creature is Immune). The SL is the creature's FIRST landing
 * from the cast, whichever door lands first, so the Apply asks the Sustain's record again: still
 * owed (`owed`), the SL lands and the record is spent; already taken by the tick, an entry or an
 * earlier blow back, the bare number lands.
 *
 * @param {{amount?: number|null, bare?: number|null}|null} record  the card's `spellSlRetaliations` row
 * @param {{owed?: boolean}} [o]
 * @returns {{amount: number, spend: boolean}}
 */
export function retaliationSlLanding(record, { owed = false } = {}) {
  const n = v => (v === null || v === undefined ? null : Math.max(0, Math.trunc(Number(v)) || 0));
  const amount = n(record?.amount);
  const bare = n(record?.bare);
  if (owed && amount !== null) return { amount, spend: amount > 0 };
  return { amount: bare ?? 0, spend: false };
}

/**
 * **THE DOORS WHERE THE CAST'S OWN BLOW WAS THE FIRST LANDING**: a later strike of these spells
 * adds no SL, because the cast already dealt damage and spent it. Drain Life (*When you cast this
 * spell and at the start of each of your turns*) and Burden of Sin (its burden is laid by the
 * failure that took the cast's 6 Shadow damage). The census fails one that starts handing an SL.
 */
export const AFTER_CAST_DOORS = Object.freeze([
  { file: "module/effects/necromancer-spells.mjs", fn: "async function drainLifeTurn(" },
  { file: "module/effects/sovereign-spells.mjs", fn: "async function strikeBurden(" }
]);

/**
 * **THE SPELL-DAMAGE DOORS**, each of which hands the cast's SL to the one resolver with
 * `addsCastSl` (or hands a strike's `damage.sl` to the area door that does). The census in
 * `spell-sl.test.mjs` slices each function out of its file, with comments blanked, and fails
 * one that no longer names the SL. A new door that deals a SPELL's damage is added here.
 */
export const SPELL_SL_DOORS = Object.freeze([
  // The cast's own damage: a spell item, an item's spells (`castItemSpell`), a free cast and a
  // creature's named spells all reach it.
  { file: "module/dice/workflows.mjs", fn: "export async function castSpell(", needs: ["addsCastSl: true"] },
  // The area door: the tick, an entry and a failed area Test resolve here.
  { file: "module/effects/area-strikes.mjs", fn: "export function areaDamageOn(", needs: ["addsCastSl:", "damage?.sl"] },
  // A placed area's failed Test and an entry carry the cast's SL to the creature's first landing.
  { file: "module/effects/area-strikes.mjs", fn: "export async function areaTestOutcome(", needs: ["castSlForStrike("] },
  { file: "module/effects/area-strikes.mjs", fn: "export async function enterAreas(", needs: ["castSlForStrike("] },
  // The start-of-turn tick of a placed area, and of a self-centred one off its Sustain entry
  // (Immolation, Immolation Aura, Shroud of Sorrow), each recorded once it dealt damage.
  { file: "module/documents/combat.mjs", fn: "  async _areaTicks(", needs: ["castSlForStrike(", "sustainSlForStrike(", "recordSustainSl(", "\"slStruck\""] },
  // The self-centred area's Sustain entry keeps the cast's SL.
  { file: "module/dice/workflows.mjs", fn: "export async function castSpell(", needs: ["selfAreaSl({ areaTick, success, sl })"] },
  // Immolation Aura's entering strike shares the entry's SL with the tick.
  { file: "module/effects/demon-hunter-spells.mjs", fn: "export async function immolationOnMove(", needs: ["sustainSlForStrike(", "damage: withSl.damage", "recordSustainSl("] },
  // Immolation's blow back: the row records the cast and both numbers, and the Apply on the
  // attacker's card asks again whether the SL is owed and records the attacker once it landed.
  { file: "module/effects/area-strikes.mjs", fn: "export function retaliationRows(", needs: ["sustainSlForStrike(", "damage: withSl.damage", "spellSl:"] },
  { file: "module/dice/workflows.mjs", fn: "export async function rollTest(", needs: ["spellSlRetaliations:", "spellSl: row.spellSl?.cast"] },
  { file: "module/dice/chat.mjs", fn: "async function applyDamageToTargets(", needs: ["button.dataset.slCast", "sustainSlForStrike(", "retaliationSlLanding(", "recordSustainSl("] },
  // Starfall's per-turn stars, off the placed Region.
  { file: "module/effects/starfall-use.mjs", fn: "export function deliverStarfall(", needs: ["castSlForStrike(", "damage: withSl.damage", "\"slStruck\""] },
  // A laid tick's first landing.
  { file: "module/effects/ticks.mjs", fn: "export async function landTicks(", needs: ["tickSlLanding(", "sl: firstSl"] },
  { file: "module/effects/signature-ticks.mjs", fn: "async function landTick(", needs: ["tickSlLanding(", "sl:slLanding.sl"] },
  // The GM's review that finishes a paid Chain Lightning (D-2174).
  { file: "module/rules/chain-lightning-resume.mjs", fn: "export function resumeDamageOptions(", needs: ["addsCastSl: true"] }
]);
