/**
 * **WHAT A PLACED AREA DOES TO THE CREATURES STANDING IN IT** (07 §9; the lead's playtest,
 * 2026-12: *"Rain of Chaos spell region did not automatically handle tests and damage"*).
 *
 * 07's area spells open on *Every creature in the area makes a Reflex Resilience Test against
 * your Spell DC. On a failure it takes 3 Fel damage, and half of that, rounded down, on a
 * success.* The card handles the creatures it was cast at (their Resist rows and the Apply);
 * a creature standing in the area that the card does not name was reached by nothing, so the
 * Region placed from the card posts that creature's Test (`effects/area-strikes.mjs
 * #placeAreaTests`, on the active GM's client), and the Test's own door lands the damage
 * (`areaTestOutcome`, through `strikeFromArea`: Ward, Immune, Vulnerable and the caster's
 * standing bonuses, as every area door does).
 *
 * **ONLY THE DAMAGE-ONLY SENTENCE IS READ.** A Test whose failure also pushes, Slows, knocks
 * Prone or lays anything else (Blast Wave, Cone of Cold, Icefall) is not read: a check row
 * carrying the damage alone would land less than the card's own Resist does. Those spells stay
 * the card's alone, and the census in `area-place.test.mjs` names them.
 *
 * Pure: no Foundry.
 */

import { flatText, sentences } from "./spell-effects.mjs";
import { damageTypeKey } from "./spell-damage-type.mjs";

const RESILIENCE = Object.freeze({ Body: "body", Reflex: "reflex", Spirit: "spirit" });

/**
 * The damage-only Test sentence, whole: the subject, the Resilience, the Rating, the type and
 * the half on a success. The sentence ends at the full stop, so a later sentence (Rain of
 * Chaos's *At SL 3 or better the ground burns*, Flamestrike's entry) is not part of it.
 */
const PLACE_TEST = /^(?:Every|Each) creature in the (?:area|cone|line) makes an? (Body|Reflex|Spirit) Resilience Test against your Spell DC\. On a failure it takes (\d+) ([A-Z][a-z]+) damage, and half of that, rounded down, on a success\.$/;

/**
 * **THE TEST A CREATURE STANDING IN THE AREA MAKES**, off 07's own words, or null where the
 * entry is not the damage-only shape.
 *
 * @param {string} effectHTML  the spell's effect
 * @returns {{who: "creature", resilience: string, rating: number, school: string|null}|null}
 */
export function readPlaceTest(effectHTML) {
  // The one splitter cuts *... Spell DC.* from *On a failure ...*, so the Test is read as the
  // pair of whole sentences the entry OPENS on: a prerequisite before it (Void Tide, Ley Storm)
  // is the cast's to judge, and the area cannot.
  const list = sentences(flatText(effectHTML));
  if (list.length < 2) return null;
  const pair = PLACE_TEST.exec(`${list[0]} ${list[1]}`);
  if (!pair) return null;
  // Every sentence after it must be one the Region itself carries; anything else (Shadow Wave's
  // Blinded at SL 3, The Fifth Light's spared allies, Mind Sear's mindless creature) would make
  // the area land something other than the card does.
  if (!list.slice(2).every(s => CARRIED_AFTER.some(re => re.test(s)))) return null;
  return { who: "creature", resilience: RESILIENCE[pair[1]], rating: Number(pair[2]), school: damageTypeKey(pair[3]) ?? null };
}

/**
 * The sentences after the Test that the placed Region already carries on its own: the damage on
 * entering (`area-ticks.mjs#readEnter`'s window and SL shapes, Flamestrike and Rain of Chaos) and
 * the Difficult ground its `areaGround` lays (Ice Barrage).
 */
const CARRIED_AFTER = Object.freeze([
  /^A creature that enters the area before the end of your next turn takes \d+ [A-Z][a-z]+ damage\.$/,
  /^At SL \d+ or better the ground burns until the end of your next turn and a creature entering it takes \d+ [A-Z][a-z]+ damage\.$/,
  /^The (?:area|cone) becomes (?:\*\*)?Difficult ground(?:\*\*)? until the end of your next turn\.$/
]);

/**
 * **THE CHECK ROW THE AREA'S TEST CARD CARRIES** (`area-ticks.mjs#emptyCheck`'s shape, made
 * at placement): the failure's damage, and the success's half of it (`success.half`, which
 * `checkOutcome` answers as the same damage marked `half`, and `strikeFromArea` halves before
 * Armor Points and Ward, as the card's own `passedHalf` does).
 *
 * @param {ReturnType<typeof readPlaceTest>} read
 * @returns {object|null}
 */
export function placeCheck(read) {
  if (!read?.resilience || !(Number(read.rating) > 0)) return null;
  return {
    on: "place",
    resilience: read.resilience,
    where: "",
    gate: "",
    exempt: "",
    fail: { rating: Math.trunc(Number(read.rating)), school: read.school ?? null, statuses: [], bane: "", until: "", lose: false, kinds: [] },
    success: { statuses: [], until: "", half: true }
  };
}

/**
 * **WHAT A REGION PLACED FROM A SPELL'S CARD RECORDS FOR ITS PLACEMENT TESTS**, or null: a
 * spell's card whose Casting Test succeeded, whose spell is Instant and not sustained (a lasting
 * area's creatures are its tick's), whose damage does not bypass Armor and Ward (the area door has no
 * bypass), and whose entry is the damage-only shape. `covered` is every creature the card
 * already handles - the uuids of the actors it was cast at - which the placement leaves alone.
 *
 * @param {{kind?: string, success?: boolean|null, sustained?: boolean, instant?: boolean, effect?: string,
 *   bypass?: boolean, covered?: string[]}} o
 * @returns {{check: object, covered: string[]}|null}
 */
export function placeTestPlan({ kind = null, success = null, sustained = false, instant = false, effect = "", bypass = false, covered = [] } = {}) {
  if (kind !== "spell" || success !== true || sustained === true || instant !== true || bypass === true) return null;
  const check = placeCheck(readPlaceTest(effect));
  if (!check) return null;
  const seen = [...new Set((covered ?? []).filter(u => typeof u === "string" && u))].sort();
  return { check, covered: seen };
}

/**
 * **WHICH CREATURES IN THE AREA ARE POSTED A TEST**: inside the area, standing (not down), not
 * hidden by the GM, not covered by the card, and each creature once (two tokens of one linked
 * actor are one creature). Sorted by token id, so the cards post in a fixed order.
 *
 * @param {Array<{id: string, actorUuid: string|null, inside: boolean, hidden?: boolean, down?: boolean}>} rows
 * @param {{covered?: string[]}} o
 * @returns {string[]}  the token ids
 */
export function placeTestTargets(rows = [], { covered = [] } = {}) {
  const skip = new Set(covered ?? []);
  const seen = new Set();
  const out = [];
  for (const r of [...(rows ?? [])].sort((a, b) => String(a?.id).localeCompare(String(b?.id)))) {
    if (!r?.id || !r.actorUuid || r.inside !== true || r.hidden === true || r.down === true) continue;
    if (skip.has(r.actorUuid) || seen.has(r.actorUuid)) continue;
    seen.add(r.actorUuid);
    out.push(r.id);
  }
  return out;
}

/**
 * **HOW LONG AN INSTANT AREA STANDS** (07's Rain of Chaos: *the ground burns until the end of
 * your next turn and a creature entering it takes 2 Fel damage*; Flamestrike's *A creature that
 * enters the area before the end of your next turn*): the round its entry clause lasts, so the
 * sweep takes the Region off when the burning ends. Null for an area whose entry clause has no
 * span, and for one with no entry clause - an Instant area with nothing lasting is left where it
 * is, as `staleAreas` has always left it.
 *
 * @param {object|null} areaTick  the tick the card carried
 * @returns {number|null}
 */
export function entrySpanRounds(areaTick) {
  const n = Number(areaTick?.enter?.rounds);
  if (areaTick?.enter?.rating === null || areaTick?.enter?.rating === undefined) return null;
  return Number.isInteger(n) && n > 0 ? n : null;
}
