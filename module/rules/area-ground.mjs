/**
 * WHERE A SPELL MAKES THE GROUND DIFFICULT, AND WHO IGNORES IT (D-757; the
 * lead's play-test, 2026-09-25). Pure: no Foundry imports (CLAUDE.md §3).
 *
 * 05 §10 defines **Difficult ground** once - *costs two feet for every one
 * crossed* - and D-754 made it the only term 07 uses. Twenty-five entries say
 * it, and they say three different things:
 *
 * 1. **The spell's AREA is Difficult ground** to everything crossing it -
 *    *the area is **Difficult ground** for the duration*, *the line is*, *the
 *    cone becomes*, *the crater is*, *Ash then hangs over the area: it is*.
 *    Twenty-two do, and a GM-side reconciler (`canvas/sustained-areas.mjs`)
 *    lays a `difficultFor` Region behavior on each one's placed area
 *    (`canvas/behaviors.mjs`).
 * 2. **Something that is not the placed area is** - Water Walking's *Rough
 *    water*, The Great Wild's *buildings ... within a day*. Each carries its
 *    `reason` and is the table's.
 * 2a. **The ground AT A SINGLE TARGET is** (the Chromatic Champion plan, stage 3B) -
 *    Lightning Strike's *The space it occupied*, Earthen Spike's *the space* its spike
 *    stands in, Shattering Bolt's *the ground within 10 feet of it*. `from: "target"`:
 *    the cast places a Region of its own on the creature's footprint, widened by the
 *    feet the sentence names (`targetGroundOf`), and the same reconciler lays the
 *    behavior on it.
 * 3. **The TARGET ignores it** - Firewalk, Cold Snap, Icewalk, Ghost Wolf,
 *    Windwalk, Windrush and Blessing of Freedom. `ignores` rides the laid
 *    effect as a flag (`dice/chat.mjs#applySpellEffectFromCard`) and the one
 *    terrain door honours it for every source of Difficult ground at once
 *    (`rules/movement.mjs#paidDifficulty`).
 *
 * **Read each sentence, never the entry**: `areaTick.difficult` (D-756) was
 * read off the whole effect and only on a spell that also ticks, so fourteen
 * area spells that say Difficult ground stored `false` (review finding S7).
 * This is its own descriptor, on every spell.
 *
 * ## The descriptor, `system.areaGround` on every spell
 *
 *   difficult  07 makes the PLACED AREA Difficult ground to every creature
 *   lasts      {rounds}  the ground's own span where it is shorter than the
 *              area's - *until the end of your next turn* is one round
 *              (Ice Barrage, Icefall), counted from the moment it was placed
 *              as a timed area is (`area-ticks.mjs#areaLapsed`)
 *   from       "landing" where the ground is made when something lands *at the
 *              start of your next turn* (Meteor's crater, Cinderfall's ash);
 *              "target" where it is the ground at a single target (2a above);
 *              "" from the moment the area is placed
 *   who        "" every creature, or "named": Sandtrap's *for each creature you choose
 *              as you cast* (07 §12, D-864) - the creatures the cast named alone - or
 *              "enemy": the Necromancer's Field of Bones, *Difficult ground for your
 *              enemies*, the caster's enemies alone, as Desecration's door lays it (D-938)
 *   ignores    the spell's target ignores Difficult ground
 *   reason     every Difficult-ground sentence the machinery cannot carry,
 *              "; "-joined, counted under a CEILING in `area-ground.test.mjs`
 *              that may only fall
 *
 * Every leaf is present on every spell, as `areaTick`'s are: the parser stamps
 * the whole shape (`check-packs.mjs` diffs key order) and the model cleans only
 * what it is handed (`cleanAreaGround`, CLAUDE.md §15).
 */

import { flatText, sentences } from "./spell-effects.mjs";
import { areaFor } from "./areas.mjs";
import { areaLapsed } from "./area-ticks.mjs";

/**
 * The Region behavior subtype Difficult ground is laid as (D-757). A system's
 * own subtype is UNPREFIXED - `World#prepareDataModel` (14.367,
 * `dist/packages/world.mjs`) keys `system.documentTypes` as written, where a
 * module's is `<module>.<type>` - so system.json's
 * `documentTypes.RegionBehavior.difficultFor` is this word exactly.
 */
export const DIFFICULT_BEHAVIOR = "difficultFor";

/**
 * The flag a laid spell effect carries where its target ignores Difficult
 * ground (D-757): written by the card's Apply (`dice/chat.mjs`), read by the
 * terrain door (`canvas/behaviors.mjs#movementFactsOf`). A word both sides
 * share, so it lives with the law rather than in either of them.
 */
export const IGNORES_GROUND_FLAG = "ignoresGround";

/** A spell that says nothing about Difficult ground: the whole shape, every leaf empty. */
export function emptyAreaGround() {
  return {
    difficult: false,
    lasts: { rounds: null },
    from: "",
    who: "",
    ignores: false,
    reason: ""
  };
}

/** The words 07 and 05 use for the term, bold or not (D-754 made the bold one the only one). */
const TERM = /\*\*Difficult ground\*\*|\bdifficult (?:ground|terrain)\b/i;

/** Whether a sentence names Difficult ground at all: what the census counts. */
export function namesDifficultGround(sentence) {
  return TERM.test(String(sentence ?? ""));
}

/** *you ignore **Difficult ground***, *ignores **Difficult ground***: the target's own. */
const IGNORES = /\bignores? (?:\*\*)?Difficult ground(?:\*\*)?/i;

/**
 * **THE GROUND IGNORED INSIDE AN AREA ALONE** (07 §15's Hunting Ground: *Inside the area you ignore **Difficult
 * ground***; the parse report's flag, D-1545): not the target's for the whole Sustain, so no laid effect carries
 * it. The Demon Hunter door lays the area on its caster and the terrain's cost function asks it a step at a time
 * (`effects/demon-hunter-sight.mjs#huntingGroundFree`); the stamp's `ignores` stays false.
 */
export const IGNORES_INSIDE = /\bInside the area you ignore (?:\*\*)?Difficult ground\b/i;

/**
 * THE PLACED AREA'S OWN GROUND, in 07's grammar. The subject is the area, or
 * what lies over it and IS it for the duration (*Ash then hangs over the area
 * for the duration: it is*); a colon between the two is 07's own way of saying
 * so.
 */
const AREA_IS = [
  /\b(?:the|this) (?:area|line|cone|crater) (?:is|becomes) \*\*Difficult ground\*\*/i,
  /\bmakes the area \*\*Difficult ground\*\*/i,
  /\bthe area is \*\*Difficult ground\*\*/i,
  /:\s*it is \*\*Difficult ground\*\*/i,
  /\bThe ground (?:stays broken[^.]*?and )?is \*\*Difficult ground\*\*/i,
  // 07 §12's Sandwall: *its space is **Difficult ground*** - the wall's own placed line.
  /\bits space is \*\*Difficult ground\*\*/i,
  // 07 §17's Swarming Shadows (D-1251): *The area is Difficult ground for your enemies*, printed unbold.
  /\bthe area is Difficult ground for your enemies\b/i
];

/** Sandtrap's *for each creature you choose as you cast* (07 §12): the named alone. */
const CHOSEN = /\bfor each creature you choose as you cast\b/i;
/** *Difficult ground for your enemies* (the Necromancer's Field of Bones). */
const FOR_ENEMIES = /\bDifficult ground\b\W*\s*for your enemies\b/i;

/** 07's *until the end of your next turn*: the ground outlasts the cast by one round. */
const NEXT_TURN = /\buntil the end of your next turn\b/i;

/** Meteor's and Cinderfall's *lands at the start of your next turn*. */
const LANDS = /\blands at the start of your next turn\b/i;

/**
 * **THE GROUND AT A SINGLE TARGET** (2a above): *The space it occupied becomes*, *the space
 * is*, and *the ground within N feet of it becomes* **Difficult ground**. The first two are
 * the creature's own footprint; the third that footprint widened by N feet.
 */
const TARGET_SPACE = /\bthe space(?: it occupied)? (?:is|becomes) \*\*Difficult ground\*\*/i;
const TARGET_NEAR = /\bthe ground within (\d+) feet of it becomes \*\*Difficult ground\*\*/i;

/**
 * **WHERE A SINGLE-TARGET SPELL MAKES THE GROUND DIFFICULT** (2a above), off 07's own
 * sentences: the feet the target's footprint is widened by (0 for its own space), and the
 * rounds the ground lasts (*until the end of your next turn* anywhere in the entry is one).
 * Null for a spell that places an area, or says nothing of the kind. The cast reads THIS -
 * the chapter's words - so a spell embedded before the descriptor carried `from: "target"`
 * places its ground all the same.
 *
 * @param {string} effectText
 * @param {{target?: string}} [fields]
 * @returns {{feet: number, rounds: number|null}|null}
 */
export function targetGroundOf(effectText, fields = {}) {
  if (areaFor(String(fields?.target ?? ""))) return null;
  const list = sentences(flatText(effectText));
  for (const s of list) {
    if (!namesDifficultGround(s)) continue;
    const near = TARGET_NEAR.exec(s);
    if (near || TARGET_SPACE.test(s)) {
      return { feet: near ? Math.max(0, Math.trunc(Number(near[1])) || 0) : 0, rounds: list.some(x => NEXT_TURN.test(x)) ? 1 : null };
    }
  }
  return null;
}

/**
 * **WHETHER A SPELL'S GROUND PINS WHAT IT KNOCKED PRONE** (07's Earthen Spike: *While it
 * stands, the space is Difficult ground and a creature it knocked Prone cannot stand up*;
 * the 3B review, should-fix 15), off 07's own words, so the Region placed at the target can
 * carry it.
 *
 * @param {string} effectText
 * @returns {boolean}
 */
export function pinsProne(effectText) {
  return /\bit knocked (?:\*\*)?Prone(?:\*\*)? cannot stand up\b/i.test(flatText(effectText));
}

/**
 * **THE SPIKE A PRONE CREATURE CANNOT STAND UP UNDER** (07's Earthen Spike): the first
 * standing Region that pins - one whose spell's words say so (`pinsProne`), still on the
 * scene, holding the creature's token, placed by a caster among those who laid the creature's
 * Prone (*a creature IT knocked Prone*: the condition's own `laidBy`). Null where nothing
 * holds it down, and the creature may Stand. Sorted by the Region's id, so the refusal names
 * one spell whatever the order.
 *
 * @param {{laidBy?: string[], regions?: Array<{id: string, pins?: boolean, caster?: string|null, inside?: boolean, spell?: string}>}} o
 * @returns {{id: string, spell: string}|null}
 */
export function pinnedProne({ laidBy = [], regions = [] } = {}) {
  const layers = new Set((laidBy ?? []).filter(u => typeof u === "string" && u));
  if (!layers.size) return null;
  const hit = [...(regions ?? [])]
    .filter(r => r && r.pins === true && r.inside === true && typeof r.caster === "string" && layers.has(r.caster))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))[0] ?? null;
  return hit ? { id: String(hit.id), spell: String(hit.spell ?? "") } : null;
}

/**
 * WHY A DIFFICULT-GROUND SENTENCE IS NOT CARRIED, in the chapter's own terms.
 * Each is one count under the test's ceiling.
 */
export const GROUND_REASONS = Object.freeze({
  notArea: "names ground inside the placed area that is not the area itself",
  noArea: "names ground the spell places no area for",
  instantIgnore: "an Instant spell lays no effect to carry the ignoring until the end of your next turn"
});

/**
 * **EVERY OTHER RULE THAT MAKES OR IGNORES DIFFICULT GROUND** (D-757), in 02,
 * 04 and 08, and what the system does with it. `area-ground.test.mjs` reads the
 * three chapters for every line naming Difficult ground or a movement penalty
 * and fails on one this table does not name. Consecrated Ground is D-753's
 * `spell` row and lays its ground through Consecration's placed area; the rest
 * are the table's, each for its reason.
 */
export const NON_SPELL_GROUND = Object.freeze({
  "Consecrated Ground": { automated: "the talent's `spell.ground`, laid on Consecration's placed area (D-753)" },
  "Mountain-Bred": { automated: "`RACE_TALENT_EFFECTS.dwarf`: Difficult ground and a climb cost a dwarf a foot a foot" },
  "Jungle-Born": { reason: "only vegetation counts, and no Region says what it is growing" },
  "Spirit Walk": { reason: "one Half-Action's move, which no laid effect carries" },
  "Master of the Land": { reason: "movement penalties from non-magical sources, on targets named for a day: the table's" },
  "Surefooted": { reason: "a mount trait, and a mount carried in the Stable is no token that moves" },
  "Killing Ground": { reason: "a class feature's area, which records no cast for the reconciler to read" },
  "Earthquake": { reason: "a class feature's area, which records no cast for the reconciler to read" },
  // 04's Voidcaller: *For 1 minute the area is Difficult ground for your enemies* (agent VC-B2, O-912 closed).
  "Mouths in the Ground": { automated: "a placed area carrying `areaGround` (`who: enemy`) and its bite as an `areaTick`, laid by `effects/voidcaller-talents.mjs#placeMouths` and given its `difficultFor` behavior by the GM's `reconcileGround` (D-757, D-2521)" },
  // 04's Blademaster (D-781): *Move up to your Speed, ignoring Difficult ground*.
  "Wind Walk": { automated: "the Legacy branches' `onUse.freeMove {ignoresGround}` (door 25): one Move that costs no Half-Action, paid through `movement.mjs#paidDifficulty` at a foot a foot; its talent row is phase B6's (`LEGACY_ROWS_PENDING`)" },
  // 02's Chromatic Champion (stage 2B): *The leap ignores Difficult ground*.
  "Draconic Leap": { automated: "the leap is the step door's displacement (`onUse.step`, `effects/steps.mjs#stepTo`), which meters no foot, so Difficult ground costs it nothing and it spends no Move" },
  // 04's Guardian of Time (the Chronomancer's stage 2c): *The ground within 10 feet of you is
  // Difficult ground for your enemies. At rank 2, within 15 feet.*
  // 02's Death Knight (run F2): Desecration's ground is a placed area carrying `areaGround` for
  // the knight's enemies, sparing a creature immune to Shadow, which the GM's `reconcileGround`
  // lays (`effects/death-knight.mjs#placeDesecration`, D-938).
  "Desecration": { automated: "a placed area carrying `areaGround` (`who: enemy`, `spares: shadow`), laid by `effects/death-knight.mjs#placeDesecration` and given its `difficultFor` behavior by the GM's `reconcileGround` (D-938)" },
  // *You and each ally within 30 feet of you ignore Difficult ground for 1 minute*: door 12, run F3's.
  "March of the Damned": { reason: "02's level 20 feature, whose aura is the Death Knight plan's door 12 (run F3); until then the table's" },
  "Distortion Field": { automated: "the talent's `field` row: a Region attached to the holder's token carrying the `difficultFor` behavior for the holder's enemies, 10 or 15 feet past its own squares, laid and kept by the active GM (`canvas/distortion-field.mjs#reconcileFields`)" },
  // The Demon Hunter's (02 §7; the features phase, D-1520): Beyond Limits' *one Move ignores Difficult ground*
  // and Hunter's Leap's *The leap ignores Difficult ground*.
  "Beyond Limits": { automated: "the chooser's second choice lays an effect carrying `ignoresGround` on the hunter for the turn (`effects/demon-hunter-features.mjs#landDemonHunterUse`), which `canvas/behaviors.mjs#movementFactsOf` reads" },
  "Hunter's Leap": { automated: "the leap is the step door's displacement (`effects/steps.mjs#stepTo`, `effects/demon-hunter-features.mjs#landDemonHunterUse`), which meters no foot, so Difficult ground costs it nothing" },
  // The Soulwarden's (02 §7; agent SW-A): *The Move is flight: you travel up to 60 feet through the air, over gaps,
  // Difficult ground and other creatures*.
  "Eyir's Wings": { automated: "the flight is a displacement (`effects/soulwarden-features.mjs#flyToken`, `action: \"displace\"`), which meters no foot, so Difficult ground costs it nothing; the 60 feet are judged off the route" }
});

/**
 * **READ THE GROUND OFF 07's OWN WORDS**, one sentence at a time.
 *
 * @param {string} effectText  the effect, HTML or flat
 * @param {{target?: string, duration?: {kind?: string|null}}} [fields]  07 §9's own
 * @returns {ReturnType<typeof emptyAreaGround>}  the whole shape, empty where the spell says nothing
 */
export function readAreaGround(effectText, fields = {}) {
  const ground = emptyAreaGround();
  const text = flatText(effectText);
  const list = sentences(text);
  const placed = Boolean(areaFor(String(fields?.target ?? "")));
  const reasons = [];
  const atTarget = placed ? null : targetGroundOf(effectText, fields);
  for (const s of list) {
    if (!namesDifficultGround(s)) continue;
    if (IGNORES_INSIDE.test(s)) continue;
    if (IGNORES.test(s)) {
      ground.ignores = true;
      // A laid effect is what carries it, and an Instant spell lays none
      // (D-657): Cold Snap's *until the end of your next turn* has no carrier.
      if (fields?.duration?.kind === "instant") reasons.push(GROUND_REASONS.instantIgnore);
      continue;
    }
    if (placed && AREA_IS.some(re => re.test(s))) {
      ground.difficult = true;
      if (NEXT_TURN.test(s)) ground.lasts = { rounds: 1 };
      if (CHOSEN.test(s)) ground.who = "named";
      else if (FOR_ENEMIES.test(s)) ground.who = "enemy";
      continue;
    }
    // The ground at a single target (2a): the cast places it on the creature (stage 3B).
    if (atTarget && (TARGET_SPACE.test(s) || TARGET_NEAR.test(s))) {
      ground.difficult = true;
      ground.from = "target";
      if (atTarget.rounds) ground.lasts = { rounds: atTarget.rounds };
      continue;
    }
    reasons.push(placed ? GROUND_REASONS.notArea : GROUND_REASONS.noArea);
  }
  if (ground.difficult && list.some(s => LANDS.test(s))) ground.from = "landing";
  ground.reason = [...new Set(reasons)].join("; ");
  return ground;
}

/**
 * **THE GROUND A PLACED AREA LAYS NOW, AND ON WHOM** (D-757): the spell's own
 * Difficult ground, which reaches every creature, or a talent's - Consecrated
 * Ground's *to an enemy that is undead or fel* (D-753) - or null.
 *
 * The spell's own is judged against the world's clock: *until the end of your
 * next turn* lapses one round after placement, and a crater made *at the start
 * of your next turn* is not there before it (`groundLanded`). The talent's is
 * the caster's AS THEY STAND NOW, handed in by the caller - a talent taken back
 * takes its ground with it - and falls back to what the card recorded where
 * the caster can no longer be read.
 *
 * Where both stand, the spell's reaches everybody the talent's does.
 *
 * @param {{areaGround?: object|null, ground?: {difficult?: string[], who?: string}|null,
 *   placedAt?: object|null}} row  the Region's record
 * @param {{difficult?: string[], who?: string}|null|undefined} talentGround  the caster's
 *   talents now (`talent-effects.mjs#spellAreaFor`), or undefined where the caster is unread
 * @param {object} [now]  `canvas/sustained-areas.mjs#worldClock`
 * @returns {{who: "creature"|"enemy", kinds: string[]}|null}
 */
export function groundNow(row = {}, talentGround = undefined, now = {}) {
  const own = row?.areaGround ?? null;
  if (own?.difficult === true) {
    const placedAt = row?.placedAt ?? null;
    const lapsed = Number(own.lasts?.rounds) > 0 && areaLapsed({ lasts: own.lasts, placedAt }, now);
    const early = own.from === "landing" && !groundLanded(placedAt, now);
    // Sandtrap's ground slows the creatures named at the cast alone (07 §12, D-864).
    if (!lapsed && !early && own.who === "named") return { who: "named", kinds: [], named: [...(row?.named ?? [])].filter(u => typeof u === "string" && u).sort() };
    // A feature's ground for the caster's ENEMIES alone, sparing a creature immune to a
    // school (02's Desecration, D-938) - named only where the ground carries them.
    if (!lapsed && !early && own.who === "enemy") return { who: "enemy", kinds: [], ...(own.spares ? { spares: String(own.spares) } : {}) };
    if (!lapsed && !early) return { who: "creature", kinds: [] };
  }
  const talent = talentGround === undefined ? (row?.ground ?? null) : talentGround;
  const kinds = Array.isArray(talent?.difficult) ? [...new Set(talent.difficult)].sort() : [];
  if (!kinds.length) return null;
  return { who: talent.who === "creature" ? "creature" : "enemy", kinds };
}

/**
 * **WHETHER A THING THAT LANDS AT THE START OF THE CASTER'S NEXT TURN HAS
 * LANDED** - Meteor's crater, Cinderfall's ash. One round after it was placed,
 * at the same point in the order or later, which is `areaLapsed`'s clock read
 * inclusively; out of a fight, six seconds of the world's clock (05). A record
 * with no clock has landed, so nothing waits forever.
 *
 * @param {{combatId?: string|null, round?: number|null, turn?: number|null, time?: number|null}|null} placedAt
 * @param {{time?: number, fights?: Record<string, number>, turns?: Record<string, number>}} now
 */
export function groundLanded(placedAt = null, { time = 0, fights = {}, turns = {} } = {}) {
  if (!placedAt) return true;
  if (placedAt.combatId) {
    const round = fights?.[placedAt.combatId];
    if (round === undefined || round === null) return true;
    const elapsed = Number(round) - (Number(placedAt.round) || 0);
    const at = placedAt.turn;
    const turn = turns?.[placedAt.combatId];
    if (!Number.isFinite(at) || !Number.isFinite(turn)) return elapsed >= 1;
    return elapsed > 1 || (elapsed === 1 && turn >= at);
  }
  if (placedAt.time === null || placedAt.time === undefined) return true;
  return (Number(time) || 0) - Number(placedAt.time) >= 6;
}

/**
 * **WHETHER A DIFFICULT-GROUND BEHAVIOR SLOWS THIS CREATURE** - the behavior's
 * filter as a pure function (`canvas/behaviors.mjs` hands it what the moving
 * token is). An area's own ground slows everybody; a talent's slows the kinds
 * it names, and an `enemy` one only an enemy of the caster (D-753: an allied
 * Forsaken is not slowed by the Paladin's Consecration).
 *
 * @param {{who?: string, kinds?: string[]}} spec  the behavior's own fields
 * @param {{relation?: string, kinds?: Set<string>|string[]}} mover
 * @returns {boolean}
 */
export function difficultApplies(spec = {}, { relation = "other", kinds = [], uuid = null, immune = [] } = {}) {
  // A creature immune to the school the ground spares walks it freely (02's Desecration).
  if (spec?.spares && (immune ?? []).includes(spec.spares)) return false;
  // Sandtrap's *each creature you choose as you cast* (07 §12): the named alone.
  if (spec?.who === "named") return Boolean(uuid) && (spec?.named ?? []).includes(uuid);
  const who = spec?.who === "enemy" ? "enemy" : "creature";
  if (who === "enemy" && relation !== "enemy") return false;
  const want = [...new Set(spec?.kinds ?? [])];
  if (!want.length) return true;
  const has = kinds instanceof Set ? kinds : new Set(kinds ?? []);
  return want.some(k => has.has(k));
}

/*
 * THE MODEL'S GUARD (CLAUDE.md §15): `migrateData` runs over partial update
 * data as well as whole documents, so every depth cleans only what it is handed.
 */

/**
 * Clean a stored `areaGround` in place, key by key, and hand it back.
 * @param {object} ground
 */
export function cleanAreaGround(ground) {
  if (!ground || typeof ground !== "object") return ground;
  if ("difficult" in ground && typeof ground.difficult !== "boolean") ground.difficult = ground.difficult === true;
  if ("lasts" in ground) {
    if (!ground.lasts || typeof ground.lasts !== "object" || Array.isArray(ground.lasts)) ground.lasts = { rounds: null };
    else if ("rounds" in ground.lasts) {
      const n = ground.lasts.rounds;
      ground.lasts.rounds = typeof n === "number" && Number.isInteger(n) && n > 0 ? n : null;
    }
  }
  if ("from" in ground && !["", "landing", "target"].includes(ground.from)) ground.from = "";
  if ("who" in ground && !["", "named", "enemy"].includes(ground.who)) ground.who = "";
  if ("ignores" in ground && typeof ground.ignores !== "boolean") ground.ignores = ground.ignores === true;
  if ("reason" in ground && typeof ground.reason !== "string") ground.reason = "";
  return ground;
}
