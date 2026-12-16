/**
 * **THE TALENT WORKLIST** (D-768): every talent the hardened census finds
 * (`talent-effects.mjs#talentCensus`), by class, with the detectors that found
 * it. It is the floor each class phase of the talent plan drives to zero:
 * the Druid first, then the Warrior, Paladin, Ranger, Rogue, Priest, Shaman,
 * Mage and Warlock.
 *
 * `talent-effects.test.mjs` holds this list to the census BOTH ways: a gap the
 * census finds that is not here fails, and a line here the census no longer
 * finds fails until it is struck. `WORKLIST_CEILING` is each class's count and
 * MAY ONLY FALL: raising one is a decision a reviewer has to see.
 *
 * The detectors: `gap` (the row says what is not built), `emptyPatch` (a
 * `modifies` patch with nothing but the feature's name), `attackSpend`,
 * `costsLess`, `reducesDamage`, `restoresHealth`, `risesBy`, `perRankStat`,
 * `temporaryHealth`, `startOfTurn`, `inflictsCondition`, `slTrigger`,
 * `criticalRange` and `namesFeature` - see `CENSUS_DETECTORS`.
 *
 * Data, not law: nothing in the system imports this file.
 */


export const TALENT_WORKLIST = Object.freeze({
  // THE CHROMATIC CHAMPION (D-815): 04's 48 branch talents reached the pack in the
  // parser stage (2A) before any of them had a row in `talent-effects.mjs`, so the
  // census finds these lines on wording alone (twelve, and four `namesFeature`
  // lines on the drake capstones once the rows stage's Breath row named the feature). They are NOT gaps a phase
  // judged and parked: they are the whole class waiting for its rows, which the
  // rows stage (2B, the plan's Phase 5) writes and then strikes every line here,
  // taking the ceiling to 0. Parked so the gap is visible rather than red.
  "chromatic-champion": Object.freeze({
    // Stage 3A built the Life-Binder and the Earth-Warder and wrote every branch's spell
    // rows, striking ten. Stage 3B struck the last five: the Black Drake's landing, the
    // Blue Drake's turn-start Mana, the Bronze Drake's Half-Action, Glimpse Ahead's
    // Initiative and Rewind's heal. None left.
  }),
  // THE CHRONOMANCER (D-847): no lines while the pack holds none of its talents; see
  // its ceiling below.
  chronomancer: Object.freeze({}),
  // THE DEATH KNIGHT (D-942): no lines while the pack holds none of its 24 talents;
  // see its ceiling below.
  "death-knight": Object.freeze({}),
  // THE NECROMANCER (Phase 4c-T): every one of its 36 talents has its row and a door; none left.
  necromancer: Object.freeze({}),
  // THE DEMON HUNTER (the Demon Hunter plan's Phase 5, D-1560): every one of its 36 talents has its row and a door
  // (`rules/demon-hunter-talents.mjs#DH_TALENT_DOORS`); none left.
  "demon-hunter": Object.freeze({}),
  // THE SOVEREIGN (the San'layn and Sovereign plan's Phase 5): every one of its 36 talents has its row and a
  // door (`rules/sovereign-talents.mjs#SOV_DOORS`); none left.
  sovereign: Object.freeze({}),
  // THE WITCH HUNTER (the Witch Hunter plan's wave 2b, D-2080): every one of its 48 talents has its row and a door
  // (`rules/witch-hunter-talents.mjs#WH_TALENT_DOORS`); none left.
  "witch-hunter": Object.freeze({}),
  // THE SPELLBREAKER (the three-classes plan, agent SB-B): every one of its 36 talents has its row and a door
  // (`rules/spellbreaker-talents.mjs#SPELLBREAKER_TALENT_DOORS`); none left.
  spellbreaker: Object.freeze({}),
  // THE VOIDCALLER (the three-classes plan, agent VC-B): every one of its 36 talents has its row and a door
  // (`rules/voidcaller-talents.mjs#VOIDCALLER_TALENT_DOORS`); none left.
  voidcaller: Object.freeze({}),
  // THE SOULWARDEN (the three-classes plan, agent SW-B): every one of its 36 talents has its row and a door
  // (`rules/soulwarden-talents.mjs#SOULWARDEN_TALENT_DOORS`); none left.
  soulwarden: Object.freeze({}),
  // D-771 (the talent plan's Phase 3): two lines left, each a QUESTION for the
  // lead, its reason on the row's own `gap`. D-777 built Living Seed's
  // temporary Health (the lead: *"raise HP past max as temp hp"*), and D-778
  // Typhoon's push (the lead: *"Yes."*, away from the area's centre): none left.
  druid: Object.freeze({}),
  // D-775 (the talent plan's Phase 10): ten lines left, each a `gap` whose reason
  // is on the row - and every one a QUESTION for the lead or a door 07 never built.
  // D-777 built Ice Barrier's temporary Health; D-778 the upkeep by the entry
  // (Arcane Concentration, Netherwind's reduction), forced movement (Blast
  // Wave), Slowed in feet (Permafrost) and the Tests 07 gives a held or Stunned
  // creature (Frost Nova, Deep Freeze, Absolute Zero). D-779 built Overchannel
  // Mastery's doubled Mana (the lead: *"Per cast"*), and one is left: Spellsteal's
  // rank 2 moving a Sustain, what it laid and the area it placed to another caster
  // (the lead: *"Yes."*) - a door of its own, not built (O-230).
  mage: Object.freeze({
    "spellsteal": ["gap"]
  }),
  // 2026-10-29: Sacrifice's approved fourth Death Step and injury-transfer door.
  paladin: Object.freeze({}),
  // D-774 (the talent plan's Phase 8): nine lines left, each a `gap` whose reason
  // is on the row and each a QUESTION for the lead. D-777 built temporary Health
  // (Power Word: Shield, Light's Grace) and D-778 02's Dispel (Rapture; the lead:
  // *"selected Effects, not conditions."*), and D-779 the last six on the lead's
  // answers: a Ward pressed from the incoming card (Foresight), Barrier's Ward on
  // the creatures chosen, Divine Aegis's schools named at the cast, Lightwell's
  // font, Miracle's Use and Devouring Plague's two landings. None left.
  priest: Object.freeze({}),
  // D-773 (the talent plan's Phase 6): three lines left, each a `gap` whose
  // reason is on the row. D-779 built all three on the lead's answers: Shared
  // Quarry's rank 1, Snake Trap's poison and Master of the Land's first sentence.
  ranger: Object.freeze({}),
  // D-773 (the talent plan's Phase 7): two lines left, each a QUESTION for the
  // lead on 06 §6's Parry. D-779 built both on the lead's answer (*"Parry is
  // limited to melee unless a feature allows ranged parry."*): Anticipation's
  // ranged Parry, and Main Gauche reworked to one free Parry a turn.
  rogue: Object.freeze({}),
  // D-774 (the talent plan's Phase 9): five lines left, each a `gap` whose reason
  // is on the row. D-778 built Thunderstorm's push (the lead: *"Yes."*), and
  // D-779 three on the lead's answers - Flametongue's Sustain, Lava Lash's
  // Scorched and Elemental Blademaster's magical blows. The 2026-10-29 audit
  // adds Earth Shock's timed Reaction carrier. Other partial clauses remain
  // tracked by the automation audit rather than this implementation-table census.
  shaman: Object.freeze({}),
  // D-775 (the talent plan's Phase 11): two lines left, each waiting on what 02's
  // Dispel ends. D-778 built Dispel (the lead: *"selected Effects, not
  // conditions."*) and both on it - Unstable Affliction's *ends one of your ongoing
  // effects early* and Everlasting Affliction's rank 2: none left.
  warlock: Object.freeze({}),
  // D-772 (the talent plan's Phase 4): five lines left, each a `gap` whose
  // reason is on the row. D-777 built Last Stand's temporary Health, and D-779
  // Undying Rage's hold (the lead: *"Heals cancel the fall."*) and Bracing's span
  // (*"Next move"*). Two are left: Second Strike's re-roll (no door rolls a posted
  // attack again) and Titan's Presence's two-handed weapon in each hand (D-689's
  // bar is read at every equip door and by the bag law's judge, D-737).
  warrior: Object.freeze({})
});

/** How many `(talent, detector)` lines each class holds today. May only fall (D-768). */
export const WORKLIST_CEILING = Object.freeze({
  // 0 to 16 (D-815, the parser stage): the Chromatic Champion's talents arrived in
  // the pack with no rows. Raised for this class ALONE; the rows stage (2B) takes it
  // back to 0. The census test's key check fails until `TALENT_EFFECTS` carries a
  // `chromatic-champion` key, which is that stage's first row.
  // 16 to 15 (stage 2B): the four capstones' rows - their `namesFeature` and Blue
  // Drake's `startOfTurn` struck, each capstone's unbuilt clause a `gap`.
  // 15 to 5 (stage 3A): the Life-Binder's and the Earth-Warder's doors, the Red Drake's
  // heal, and Sands of Time's spell row. 5 to 0 (stage 3B): the Spell-Weaver's and the
  // Timewalker's doors and the Black Drake's landing.
  "chromatic-champion": 0,
  // THE CHRONOMANCER (D-847): 0 while the pack holds none of its 36 talents. The
  // first `packs:parse` after 04's three branches puts them in the pack with three
  // rows (`talent-effects.mjs`, the spells they teach), and the census then finds
  // the rest on wording alone: the rows stage (the plan's Phase 5) writes them, or
  // parks the lines here with this ceiling raised for this class alone, as the
  // Chromatic Champion's parser stage did.
  chronomancer: 0,
  // THE DEATH KNIGHT (D-942): 0 while the pack holds none of its 24 talents. The first
  // `packs:parse` after 04's two branches (run F2) puts them in the pack, and the rows
  // stage (the plan's Phase 5) writes their rows or parks the lines here with this
  // ceiling raised for this class alone, as the Chronomancer's did.
  "death-knight": 0,
  // THE NECROMANCER: 0, and 0 after Phase 4c-T wrote the 36 rows - nothing parked, none to fall.
  necromancer: 0,
  // THE SOVEREIGN: 0 - the rows stage wrote all 36 with the class's own doors; nothing parked.
  sovereign: 0,
  // THE DEMON HUNTER: 0 - the talents phase (D-1560) wrote all 36 with the class's own doors; nothing parked.
  "demon-hunter": 0,
  // THE WITCH HUNTER: 0 - wave 2b wrote all 48 with the class's own doors; nothing parked.
  "witch-hunter": 0,
  // THE SPELLBREAKER: 0 - agent SB-B wrote all 36 with the class's own doors; nothing parked.
  spellbreaker: 0,
  // THE VOIDCALLER: 0 - agent VC-B wrote all 36 with the class's own doors; nothing parked.
  voidcaller: 0,
  // THE SOULWARDEN: 0 - agent SW-B wrote all 36 with the class's own doors; nothing parked.
  soulwarden: 0,
  // 23 to 22 (D-769): Chimera's patch takes two forms. 22 to 14 (D-770):
  // Mangle, Rip and Feral Charge ride the attack dialog as riders. 14 to 2
  // (D-771): every Druid talent built but Living Seed and Typhoon's push. 2 to
  // 1 (D-777): Living Seed's temporary Health. 1 to 0 (D-778): Typhoon's push.
  druid: 0,
  // 17 to 10 (D-775): every Mage talent built but ten, each a gap with its reason.
  // 10 to 9 (D-777): Ice Barrier's temporary Health. 9 to 2 (D-778): Arcane
  // Concentration, Netherwind, Blast Wave, Permafrost, Frost Nova, Deep Freeze and
  // Absolute Zero. 2 to 1 (D-779): Overchanneller's doubled Mana.
  mage: 1,
  // 13 to 2 (D-772): every Paladin talent built but Aegis of the Light's heal
  // and Sacrifice, each a gap with its reason. 2 to 1 (D-777): 07's floor and
  // Aegis of the Light's heal on it.
  paladin: 0,
  // 19 to 9 (D-774): every Priest talent built but nine, each a gap with its
  // question for the lead. 9 to 7 (D-777): Power Word: Shield's and Light's
  // Grace's temporary Health. 7 to 6 (D-778): Rapture, on 02's Dispel. 6 to 0
  // (D-779): Foresight, Barrier, Divine Aegis, Lightwell, Miracle, Devouring Plague.
  priest: 0,
  // 13 to 3 (D-773): every Ranger talent built but Snake Trap, Shared Quarry's
  // rank 1 and Master of the Land's first sentence, each a gap with its reason.
  // 3 to 0 (D-779): all three.
  ranger: 0,
  // 24 to 2 (D-773): every Rogue talent built but Main Gauche and Anticipation,
  // two questions for the lead on 06 §6's Parry. 2 to 0 (D-779): both.
  rogue: 0,
  // 15 to 5 (D-774): every Shaman talent built but five, each a gap with its
  // reason, four of them questions for the lead. 5 to 4 (D-778): Thunderstorm's
  // push. 4 to 1 (D-779): Flametongue, Lava Lash, Elemental Blademaster.
  shaman: 0,
  // 14 to 13 (D-769): Demonic Ascendance's gap is built - the shape is read.
  // 13 to 2 (D-775): every Warlock talent built but Unstable Affliction and
  // Everlasting Affliction's rank 2, both waiting on what Dispel ends. 2 to 0
  // (D-778): both, on 02's Dispel.
  warlock: 0,
  // 22 to 5 (D-772): every Warrior talent built but Last Stand, Second
  // Strike's re-roll, Titan's Presence's second weapon, Undying Rage and
  // Bracing, each a gap with its reason. 5 to 4 (D-777): Last Stand's
  // temporary Health. 4 to 2 (D-779): Undying Rage and Bracing.
  warrior: 0
});

/**
 * **THE LEGACY BRANCHES' ROWS, PENDING ON PHASE B6** (D-781; the plan's phase 5).
 *
 * The seven Legacy branches reached the talent pack in phase B5 - 84 talents,
 * twelve to a branch - before their `rules/talent-effects.mjs` rows exist, and
 * every test that holds a class's talents to their rows would go red on all 84.
 * They are gated HERE and nowhere else, by class and then by branch in 04's own
 * row order: a pending talent is held to having NO row (it is named, never
 * skipped), and every other talent to having one. `talent-effects.test.mjs`
 * holds this list to the pack both ways - every Legacy talent is pending or has
 * a row, never both - so phase B6 empties it one row at a time, striking each
 * identifier as its row lands, and the list ends empty.
 *
 * Data, not law: nothing in the system imports this file.
 */
export const LEGACY_ROWS_PENDING = Object.freeze({
  // The Rogue's Warden and Tinker and the Shaman's Shadow Hunter and Spirit Walker:
  // all forty-eight rows written in phase B6 (B6b), each struck here as it landed.
  // The Warrior's Blademaster and Mountain King and the Ranger's Dark Ranger: all
  // thirty-six written in phase B6 (B6a), each struck here as it landed. The list is
  // EMPTY: every Legacy talent has its row, and the test holding it to the pack both
  // ways now holds every Legacy talent to having one.
});

/** Every pending identifier of one class, flat, in the list's order. */
export function pendingLegacyRows(className) {
  const byBranch = LEGACY_ROWS_PENDING[String(className ?? "").toLowerCase()] ?? {};
  return Object.values(byBranch).flat();
}

/** Whether a talent's row is still pending on phase B6. */
export function legacyRowPending(className, identifier) {
  return pendingLegacyRows(className).includes(identifier);
}

/**
 * **THE NECROMANCER'S THIRTY-SIX, WAITING ON THEIR ROWS** (the Necromancer plan: Phase 3b's
 * parse put 04's Flesh, Bone and Damned in the talent pack, and Phase 5 writes their
 * `rules/talent-effects.mjs` rows). The Legacy branches' pattern exactly: gated HERE and
 * nowhere else, by branch in 04's row order; a pending talent is held to having NO row (it is
 * named, never skipped in silence), every other Necromancer talent to having one, and
 * `talent-effects.test.mjs` holds the list to the pack both ways. Phase 5 strikes each
 * identifier as its row lands, and the list ends empty.
 */
export const NECROMANCER_ROWS_PENDING = Object.freeze({
  // Phase 4c-T wrote all thirty-six rows and struck each here as it landed. Every branch is EMPTY:
  // every Necromancer talent is held to having its row.
  Flesh: Object.freeze([]),
  Bone: Object.freeze([]),
  Damned: Object.freeze([])
});

/** Every pending Necromancer identifier, flat, in the list's order. */
export function pendingNecromancerRows() {
  return Object.values(NECROMANCER_ROWS_PENDING).flat();
}

/**
 * **WHETHER A TALENT'S ROW IS PENDING ON A LATER PHASE** - a Legacy branch's (phase B6, now
 * empty) or the Necromancer's (Phase 5, now empty). The Witch Hunter's forty-eight waited on
 * wave 2b here; that wave wrote every row and deleted its list, as the list's own comment said.
 * The ONE question every per-talent census asks.
 */
export function rowPending(className, identifier) {
  if (legacyRowPending(className, identifier)) return true;
  return String(className ?? "") === "Necromancer" && pendingNecromancerRows().includes(identifier);
}
