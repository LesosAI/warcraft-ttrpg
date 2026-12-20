/**
 * The Shaman's totems and the ground each one holds (02 §7, D-708).
 * Pure, no Foundry imports (CLAUDE.md §3).
 *
 * 02 §7's Totems table is the authority and **nothing here invents a number**.
 * Every row names the distance the totem reaches in its own effect sentence —
 * *Up to 5 targets within 30 feet of the totem gain 1 AP*, *Up to 5 targets
 * within 15 feet add 1 to their weapon Attack Tests* — so the radius is READ
 * OFF THE ROW rather than kept in a second table here. A hand table of seven
 * numbers is exactly the shape that drifts when the chapter is retuned, and
 * `totems.test.mjs` reads the chapter to prove this one cannot.
 *
 * **What this file DOES hold is the element**, which the chapter does not
 * state anywhere: the token art does. `assets/art/totems/manifest.json`
 * assigns Stoneskin and Tremor to Earth, Healing Stream and Mana Tide to
 * Water, Windfury and Grounding to Air, and Searing to Fire, and
 * `assets/MANIFEST.md` records that the ring on each token is enamelled to
 * match — *ochre for Earth, turquoise for Water, blue for Air, and Fire
 * retains Searing's red*. The aura takes that colour so the ground a totem
 * holds is the colour of the totem holding it.
 *
 * `ELEMENT_COLORS` was MEASURED off the art rather than picked to taste: the
 * modal enamel pixel in the outer annulus of each of the seven 512px tokens
 * in `assets/art/totems/tokens/`, which comes back identical for both members
 * of every pair. The files are gitignored (CLAUDE.md §1), so the test cites
 * the manifest and never reads them.
 *
 * **What a totem DOES lands where a door can carry it** (the lead's play-test:
 * *Stoneskin totem did not apply the 1 AP bonus to friendly targets in the area.
 * Check all totems for this.*). It used to be the table's call (D-707, D-708);
 * `TOTEM_EFFECTS` now names, for each of the seven, the door that carries it or
 * the reason none does, and `totems.test.mjs` holds the census:
 *
 * - **Stoneskin, Windfury, Tremor** ride the ONE aura door (`effects/auras.mjs`,
 *   D-696, D-755) as a source of the SHAMAN's, centred on the bound totem
 *   (`boundTotem:<name>`): `totemAuraOf` reads the radius, the *Up to 5* and the
 *   number off the totem's own row, so nothing here invents one. Friendly is the
 *   shaman's `countsAsAlly`, the shaman included; the five are the nearest
 *   (`rules/auras.mjs#mostReached`, MY READING); a totem is none of them. The five are
 *   judged when the totem is planted and at the start of each round, and held between
 *   (`rules/auras.mjs#heldMostReached`, O-784; the lead: *"have it check once per round"*).
 * - **Mana Tide** rides the same aura door with no count (*Any number of allies*): every
 *   ally of the shaman's within 30 feet of the totem that holds a Mana pool and is not down
 *   carries a laid Mana tick, and recovers 2 Mana at the start of each of its turns, to its
 *   maximum (`rules/ticks.mjs#manaTickGain`, O-784; the lead: *"I agree with all other
 *   directions, let's get them built and fixed"*).
 * - **Searing** attacks off its own block's attack row, and **Healing Stream** heals every
 *   ally in reach at the start of each round (D-2539; `effects/restorative-totems.mjs`).
 * - **Grounding** records a reason (`TOTEM_REASONS`); the lead deferred it (O-784).
 *
 * The Region a planted totem draws (`documents/totems.mjs`) is still the
 * picture of the ground; the aura pass measures footprint to footprint (D-732).
 */

import { aura } from "./auras.mjs";
// 04's Mana Tide Totem talent's row (O-784, O-797): the numbers a rank adds, read by `manaTideRank`.
import { talentEffect } from "./talent-effects.mjs";

/**
 * 02 §7's seven totems, to the element their token art enamels
 * (`assets/art/totems/manifest.json`). The keys are the chapter's own names,
 * without the word *Totem* — the class table writes `Stoneskin` and the
 * bestiary block writes `Stoneskin Totem`, and `bareName` reconciles them.
 */
export const TOTEM_ELEMENTS = Object.freeze({
  "Stoneskin": "earth",
  "Searing": "fire",
  "Healing Stream": "water",
  "Windfury": "air",
  "Grounding": "air",
  "Tremor": "earth",
  "Mana Tide": "water"
});

/**
 * The enamel on the ring of each totem's token, measured off
 * `assets/art/totems/tokens/*.png` (see the note above).
 *
 *  - `earth`  ochre      — Stoneskin, Tremor
 *  - `water`  turquoise  — Healing Stream, Mana Tide
 *  - `air`    blue       — Windfury, Grounding
 *  - `fire`   red        — Searing, whose original art the other six copy
 */
export const ELEMENT_COLORS = Object.freeze({
  earth: "#b06b11",
  water: "#11b0aa",
  air: "#116fb0",
  fire: "#b03411"
});

/**
 * *within 30 feet*, *within 15 ft*. 02 writes the word out and 07 §9's own
 * grammar abbreviates it, so both are read; the FIRST distance in the row is
 * the one the totem reaches, which is true of all seven.
 */
const WITHIN = /\bwithin\s+(\d+)\s*(?:feet|foot|ft)\b/i;

/** Strip any markup and the trailing word *Totem*, so both spellings key alike. */
export function bareName(name = "") {
  return String(name ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\*\*/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s+Totems?$/i, "")
    .trim();
}

/** Is this one of 02 §7's seven? Takes `Searing` or `Searing Totem` alike. */
export function isTotemName(name = "") {
  return Object.hasOwn(TOTEM_ELEMENTS, bareName(name));
}

/** The element a totem belongs to, or null for one 02 does not name. */
export function elementOf(name = "") {
  return TOTEM_ELEMENTS[bareName(name)] ?? null;
}

/**
 * The ground a totem holds, from its row in 02 §7's table.
 *
 * @param {object} totem
 * @param {string} totem.name         `Stoneskin`, or `Stoneskin Totem`.
 * @param {string} totem.description  The row's effect text, verbatim.
 * @returns {{feet: number, element: string|null, color: string|null,
 *            name: string, areaText: string} | null}
 *   `null` where the row names no distance, which is the honest answer for a
 *   totem that reaches nowhere — the caller then plants it and draws nothing.
 */
export function totemAura({ name = "", description = "" } = {}) {
  const feet = radiusOf(description);
  if (feet === null) return null;
  const element = elementOf(name);
  return {
    feet,
    element,
    color: element ? ELEMENT_COLORS[element] ?? null : null,
    name: bareName(name),
    // 07 §9's own phrasing, so `rules/areas.mjs#areaFor` reads it with no
    // second grammar and `canvas/regions.mjs` attaches the Region to the
    // token it is centred on. *Centered on you* is the totem's own you.
    areaText: `A ${feet} ft radius centered on you`
  };
}

/** The distance a row names, in feet, or null. */
export function radiusOf(description = "") {
  const match = String(description ?? "").match(WITHIN);
  if (!match) return null;
  const feet = Number(match[1]);
  return Number.isFinite(feet) && feet > 0 ? feet : null;
}

/* -------------------------------------------- */
/*  What each totem does, and which door does it */
/* -------------------------------------------- */

/**
 * The doors a totem's effect may ride:
 *
 * - `aura`   the aura door, laid on the friendly creatures in reach (`totemAuraOf`)
 * - `attack` the totem's own attack row on its block (Searing)
 * - `round`  the round's start heals every ally in reach (Healing Stream, D-2539;
 *            `effects/restorative-totems.mjs#healingStreamRound`)
 */
export const TOTEM_DOORS = Object.freeze(["aura", "attack", "round"]);

/**
 * WHY A TOTEM'S EFFECT RIDES NO DOOR, by totem (the census `totems.test.mjs` holds under
 * `TOTEM_REASON_CEILING`, which may only fall).
 *
 * - `redirect`  Grounding: *change the target of the Test to the Grounding Totem*. No door
 *   moves a Casting Test's target once it is made; the totem's Use spends its Reaction
 *   (D-807) and the redirect is the table's. To build it: a Reaction row on the incoming
 *   spell card, as Parry is on an attack card (D-779), that rewrites the card's targets.
 *   Deferred by the lead (O-784).
 *
 * Mana Tide's `turnOffer` left this table when its laid Mana tick was built (O-784).
 */
export const TOTEM_REASONS = Object.freeze({
  "Grounding": "redirect"
});

/** How many of the seven ride no door. It may only fall (2 to 1 with Mana Tide, O-784). */
export const TOTEM_REASON_CEILING = 1;

/**
 * **THE SEVEN, EACH TO ITS DOOR OR ITS REASON.** `payload` names the reader that turns the
 * row's own words into the aura's payload; the number is never written here.
 */
export const TOTEM_EFFECTS = Object.freeze({
  "Stoneskin": Object.freeze({ door: "aura", payload: "armor" }),
  "Searing": Object.freeze({ door: "attack" }),
  "Healing Stream": Object.freeze({ door: "round" }),
  "Windfury": Object.freeze({ door: "aura", payload: "attackTest" }),
  "Grounding": Object.freeze({ door: null, reason: TOTEM_REASONS["Grounding"] }),
  "Tremor": Object.freeze({ door: "aura", payload: "boon" }),
  "Mana Tide": Object.freeze({ door: "aura", payload: "mana" })
});

/**
 * The readers `payload` names, each over 02's own words and nothing looser. A row a reader
 * cannot read gives nothing, so a retuned sentence lays no aura rather than a wrong one.
 */
const PAYLOAD_READERS = Object.freeze({
  // *gain 1 AP*: Armor Points ADDED at every location the creature has (the `armor` payload).
  armor: text => {
    const m = /\bgains?\s+(\d+)\s+(?:AP|Armor Points?)\b/i.exec(text);
    return m && Number(m[1]) > 0 ? { armor: Number(m[1]) } : null;
  },
  // *add 1 to their weapon Attack Tests*: the standing `+N Attack` (the `attackTest` payload).
  // **OR HALF THE SHAMAN'S TIER, ROUNDED UP** (the class adjustment pass, ruling 6: *Up to 5
  // targets within 15 feet add half your tier, rounded up, to their weapon Attack Tests*; 14's
  // block says *half the shaman's tier*): the number is the holder's tier through `halfTierUp`,
  // the shaman being the aura's holder (`effects/auras.mjs#totemAuraSources`).
  attackTest: (text, { tier = 1 } = {}) => {
    const m = /\badds?\s+(\d+|half\s+(?:the\s+shaman's|your)\s+tier,?\s+rounded\s+up,?)\s+to\s+(?:their|its|your)\s+weapon\s+Attack\s+Tests\b/i.exec(text);
    if (!m) return null;
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : halfTierUp(tier);
    return n > 0 ? { attackTest: n } : null;
  },
  // *gain a Boon on Resilience (Spirit) Tests*: a Boon flag on that Resilience alone.
  boon: text => {
    const m = /\bgains?\s+a\s+Boon\s+on\s+Resilience\s+\((\w+)\)\s+Tests\b/i.exec(text);
    return m ? { boon: { kind: "resilience", resilience: m[1].toLowerCase(), boons: 1 } } : null;
  },
  // *Any number of allies ... may recover 2 Mana on their turn* (Mana Tide; O-784, O-797): a laid
  // Mana tick at the start of each of the creature's turns, on an ally (the descriptor's
  // `targets: "allies"`) that holds a Mana pool (`who.mana`) and is not down (`who.up`). Never
  // Health, and never another pool. 02 said *targets* before the lead's *"allies is fine"*; a
  // totem bound before the word changed carries its block's old copy, so the old word still
  // reads (MY READING), and no other subject does.
  mana: text => {
    const m = /\bAny\s+number\s+of\s+(?:allies|targets)\b[^.]*?\brecovers?\s+(\d+)\s+Mana\s+on\s+(?:their|its|your)\s+turn\b/i.exec(text);
    return m && Number(m[1]) > 0 ? { tick: { mana: Number(m[1]) }, who: { mana: true, up: true } } : null;
  }
});

/** *Up to 5 targets*, or null where the row names no count (*Any number of targets*). */
export function targetCountOf(description = "") {
  const m = /\bUp\s+to\s+(\d+)\s+targets?\b/i.exec(plainWords(description));
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** A row's words without markup, on one line. */
function plainWords(text = "") {
  return String(text ?? "").replace(/<[^>]*>/g, " ").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
}

/** The aura source key a totem's effect is filed under: `totem:stoneskin`. */
export function totemAuraGroup(name = "") {
  return `totem:${bareName(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
}

/**
 * **WHAT A TOTEM LAYS THROUGH THE AURA DOOR**, as `rules/auras.mjs#aura` builds it, or null
 * where its effect rides another door or a reason, or where its row cannot be read.
 *
 * - the radius is the row's (`radiusOf`), the count its *Up to N* (`targetCountOf`), and the
 *   number its own sentence (`PAYLOAD_READERS`);
 * - `targets: "allies"`, the SHAMAN's (`rules/distance.mjs#countsAsAlly`), who counts as an
 *   ally of their own totem (the lead, 2026-09-26: *the caster counts as an ally unless the
 *   spell or aura specifically says "other than you"*);
 * - `centre: "boundTotem:<name>"`, every standing token of the shaman's totem of that name
 *   (`effects/auras.mjs#centresOf`; a destroyed totem centres nothing, `totemStands`);
 * - `spareTotems`: a totem is none of the targets (MY READING).
 *
 * @param {{name: string, description: string}} row  02's row, or the totem block's ability
 * @returns {Readonly<object>|null}
 */
export function totemAuraOf({ name = "", description = "" } = {}, { tier = 1 } = {}) {
  const bare = bareName(name);
  const entry = TOTEM_EFFECTS[bare] ?? null;
  if (!entry || entry.door !== "aura") return null;
  const text = plainWords(description);
  const feet = radiusOf(text);
  const payload = PAYLOAD_READERS[entry.payload]?.(text, { tier }) ?? null;
  if (!feet || !payload) return null;
  return aura({
    feet, targets: "allies", centre: `boundTotem:${bare}`, spareTotems: true,
    most: targetCountOf(text), ...payload
  });
}

/** The identifier of 04's Mana Tide Totem talent, whose row carries what a rank adds. */
export const MANA_TIDE_TALENT = "mana-tide-totem";

/**
 * **THE MANA TIDE TOTEM TALENT'S RANK, AND WHAT IT ADDS** (O-784, O-797). 04: *Your **Mana Tide**
 * totem returns 1 more Mana per rank, and reaches 10 feet further per rank*. The numbers are the
 * talent row's `manaTide {mana, feet, maxRank}` (`rules/talent-effects.mjs`), never typed here.
 * Shaman rows only, the rank capped at the row's `maxRank`, and two rows of the talent are never
 * summed (the higher counts), as the turn offer read it before Mana Tide left that door.
 *
 * @param {Array<object>} [talents]  the shaman's `takenTalents()`
 * @returns {{rank: number, mana: number, feet: number}}  the rank and what it adds; zeros where none
 */
export function manaTideRank(talents = []) {
  const row = talentEffect("Shaman", MANA_TIDE_TALENT)?.manaTide ?? null;
  if (!row) return { rank: 0, mana: 0, feet: 0 };
  const cap = Math.max(0, Math.trunc(Number(row.maxRank)) || 0);
  const rank = Math.max(0, ...(talents ?? [])
    .filter(t => String(t?.className).toLowerCase() === "shaman" && t?.identifier === MANA_TIDE_TALENT)
    .map(t => Math.min(cap, Math.max(0, Math.trunc(Number(t.taken)) || 0))));
  return { rank, mana: rank * (Number(row.mana) || 0), feet: rank * (Number(row.feet) || 0) };
}

/**
 * **WHAT ONE SHAMAN'S TOTEM LAYS, THEIR TALENTS COUNTED** (O-784). `totemAuraOf` reads 02's row;
 * 04's **Mana Tide Totem** talent raises the Mana Tide's tick and its reach through `manaTideRank`.
 * Every other totem returns `totemAuraOf`'s answer unchanged.
 *
 * @param {{name: string, description: string}} row  the totem block's ability, or 02's row
 * @param {{talents?: Array<object>}} [o]  the shaman's `takenTalents()`
 * @returns {Readonly<object>|null}
 */
export function totemAuraFor(row = {}, { talents = [], tier = 1 } = {}) {
  const base = totemAuraOf(row, { tier });
  if (!base || bareName(row?.name) !== "Mana Tide" || !base.tick?.mana) return base;
  const adds = manaTideRank(talents);
  if (!adds.rank) return base;
  return aura({ ...base, feet: base.feet + adds.feet, tick: { mana: base.tick.mana + adds.mana } });
}

/**
 * The totem's own effect row off its block: the creature ability named for one of the seven
 * (*Stoneskin* on the Stoneskin Totem), whatever the actor has since been called.
 *
 * @param {Array<{name?: string, description?: string}>} abilities  `system.creatureAbilities`
 * @returns {{name: string, description: string}|null}
 */
export function totemRowOf(abilities = []) {
  for (const a of abilities ?? []) {
    if (a && isTotemName(a.name)) {
      return { name: bareName(a.name), description: String(a.description ?? "") };
    }
  }
  return null;
}

/**
 * **HALF THE TIER, ROUNDED UP** (the class adjustment pass, ruling 6): +1 at tiers 1 and 2, +2 at
 * tiers 3 and 4. A tier that is not a positive number reads as tier 1.
 *
 * @param {number} tier
 * @returns {number}
 */
export function halfTierUp(tier = 1) {
  const t = Math.max(1, Math.trunc(Number(tier)) || 1);
  return Math.ceil(t / 2);
}

/**
 * **A TOTEM STANDS FOR 1 MINUTE OR UNTIL IT IS DESTROYED** (02 §7 after the class adjustment pass:
 * *stands for 1 minute or until it is destroyed*). The span is `effects/durations.mjs#minuteSpan`'s,
 * laid on the SHAMAN as one carrier per planted totem (`TOTEM_CLOCK_FLAG`), because a span on a
 * character is one core already counts down in a fight and out of one; the carrier's deletion -
 * its minute out, a hand, the totem's own deletion - takes the totem off the board
 * (`documents/bound.mjs#registerBoundHooks`). The minutes are this constant, never typed twice.
 */
export const TOTEM_MINUTES = 1;

/** The flag a totem's clock carrier wears on the shaman (`totemClockFlag`). */
export const TOTEM_CLOCK_FLAG = "totemClock";

/**
 * The carrier's flag: which totem it times, by uuid and name, and whether **Totem Mastery** placed
 * it (the 60-foot hold, `MASTERY_HOLD_FEET`). No `source` key, so the animation reader names no
 * state off it (`rules/animation-records.mjs#stateEntriesOf`): the totem's own expiry cue is read
 * off the token delete (`TOTEM_FALL_OPTION`).
 *
 * @param {{totemUuid: string, totemName?: string, mastery?: boolean}} o
 * @returns {{totemUuid: string, totemName: string, mastery: boolean}|null}
 */
export function totemClockFlag({ totemUuid = null, totemName = "", mastery = false } = {}) {
  if (typeof totemUuid !== "string" || !totemUuid) return null;
  return { totemUuid, totemName: String(totemName ?? ""), mastery: mastery === true };
}

/**
 * **TOTEM MASTERY'S HOLD** (02 §7, the class adjustment pass: *Totems you place with **Totem Mastery**
 * hold only while you stay within 60 feet of them*). Every other totem stands wherever the shaman
 * goes (the 30-foot hold is gone). Measured footprint to footprint (`canvas/footprints.mjs`).
 */
export const MASTERY_HOLD_FEET = 60;

/**
 * Which of a shaman's planted totems drop on a move: those **Totem Mastery** placed whose measured
 * distance is past `MASTERY_HOLD_FEET`. A distance not measured (a totem on another scene, no
 * token) drops nothing, because a hold the board cannot measure is not judged (D-669).
 *
 * @param {Array<{totemUuid: string, mastery: boolean, feet: number|null}>} totems
 * @returns {string[]} the totem uuids that drop, sorted
 */
export function masteryHoldDrops(totems = []) {
  return (totems ?? [])
    .filter(t => t && t.mastery === true && typeof t.totemUuid === "string" && Number.isFinite(t.feet) && t.feet > MASTERY_HOLD_FEET)
    .map(t => t.totemUuid)
    .sort();
}

/**
 * **A TOTEM WHOSE EFFECT HAPPENS ON A TURN WORKS ONLY IN A FIGHT** (02 §7 after the class adjustment
 * pass). Healing Stream heals every ally in reach at the start of each round
 * (`effects/restorative-totems.mjs#healingStreamRound`, called from
 * `AzerothCombat#_onStartRound` alone; D-2539) and Mana Tide's laid Mana lands at the start of an ally's
 * turn (`effects/ticks.mjs#landTicks`, called from `AzerothCombat` alone): both doors are turns,
 * so out of a fight neither does anything, and the card that plants one says so in words
 * (`turnTotemGate`). Searing's attack is an attack the table makes and is not gated (MY READING).
 */
export const TURN_TOTEMS = Object.freeze(["Healing Stream", "Mana Tide"]);

/**
 * Whether a totem's effect works now: a turn totem out of a started fight does not, with the
 * reason's key; every other totem does.
 *
 * @param {string} name  the totem's name, with or without *Totem*
 * @param {{inFight?: boolean}} [o]
 * @returns {{works: boolean, reason: string|null}}
 */
export function turnTotemGate(name = "", { inFight = false } = {}) {
  if (!TURN_TOTEMS.includes(bareName(name))) return { works: true, reason: null };
  return inFight === true ? { works: true, reason: null } : { works: false, reason: "OutOfFight" };
}
