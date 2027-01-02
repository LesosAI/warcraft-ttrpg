/**
 * What each compendium pack holds, in one place.
 *
 * **This is the `check-bookparity.ps1` pattern** (CLAUDE.md §20): the numbers
 * were stated twice - in `tools/check-packs.mjs`, which diffs `packs-src`
 * against the chapters, and again in `module/testing/quench-classic.mjs`,
 * which counts the COMPILED pack in a live world. The gear count went stale
 * in the Quench copy twice in one day (D-689's Mantle, then D-690's fourteen
 * recovered finds) and took the whole in-Foundry run red both times, on a
 * number that had legitimately moved.
 *
 * **Both readings are kept**, because they catch different things. The
 * checker reads the source and fails on a parser that returned half a
 * chapter; Quench reads the LevelDB and fails when a world held the pack open
 * through a build, which reports success and writes nothing. Two readers of
 * one number is the point. Two copies of the number was the bug.
 *
 * No imports, so a browser module and a node script can both read it.
 *
 * `classic` is the subset of an equipment pack rendered from the vendored
 * record rather than from a chapter (D-685, D-690); the other packs have none.
 */
export const PACK_COUNTS = Object.freeze({
  conditions: { count: 15, why: "A1 holds fifteen (D-307, D-472, D-519, D-695)" },
  talents: {
    count: 780, branches: 65, legacy: 84,
    // The Witch Hunter's four branches (the lead, R4: *"Wolf, Gryphon, Bear, Cat"*), 22 ranks each: read
    // by `check-packs.mjs` beside the count, so a parser that dropped a branch or a rank fails by name.
    witchHunter: { talents: 48, ranks: 88, branches: 4 },
    why: "12 classes x 3 branches x 12 (the Chronomancer the tenth, D-847; the Necromancer's Flesh, Bone and Damned; the Sovereign's Dominion, Vainglorious and Ravenous, D-1128 to D-1130), the Chromatic Champion's 4 x 12 (04 §2, 02 §6) and the Death Knight's 2 x 12 (D-927), the Demon Hunter's Betrayer, Souleater and Sufferer (D-1437 to D-1449), the Witch Hunter's Wolf, Gryphon, Bear and Cat, 4 x 12 and 88 ranks (the Witch Hunter plan, R4), the Spellbreaker's Magebane, Violet Warden and Nullblade, the Soulwarden's Shield of Valor, Wings of Eyir and Bearer of the Fallen and the Voidcaller's Terror, Madness and The Thing Beneath, 9 x 12 (the three-classes plan), plus the seven Legacy branches x 12 that 04 §1's roster gives four of them (D-781)"
  },
  gadgets: {
    count: 16,
    why: "04 §2's Gadgets table under the Tinker: eight original gadgets plus eight additions (2026-10-24)"
  },
  spells: {
    count: 690,
    why: "07 holds 690 spells across eight schools and five tiers. D-2242 adds 14 class spells to the 640 in the previous census; the three classes add 36, the Spellbreaker's eight Arcane and the Voidcaller's twenty-eight Shadow (the three-classes plan)."
  },
  // 03-PROFESSIONS replaced the 53 careers (D-1903); the careers pack is retired.
  professions: { count: 7, why: "03 §5's seven professions, Wilderness Survival among them (D-1904)" },
  races: { count: 13, why: "02 §5's thirteen races: eleven mortal peoples, the Chromatic Outcast and the San'layn (D-1151)" },
  classes: { count: 19, why: "02 §7's nineteen classes (the Chronomancer the eleventh, D-847; the Death Knight the twelfth, D-917; the Necromancer the thirteenth; the Sovereign the fourteenth, D-1120; the Demon Hunter the fifteenth, D-1437; the Witch Hunter the sixteenth, the Witch Hunter plan; the Spellbreaker, the Soulwarden and the Voidcaller the seventeenth to nineteenth, the three-classes plan)" },
  traits: {
    count: 76,
    why: "08 §5: form 17 (Deft the seventeenth, D-1124) + cut 4 + effect 11 + enchantment 28 = 60, matching 06 §3's roster, plus 16 Mount traits that belong to 08 §15 alone (D-399), Spectral the sixteenth (the Death Knight's Deathcharger, D-924)"
  },
  bestiary: {
    count: 902, bosses: 303,
    why: "14 holds 902 across five weight classes (303 Boss, 188 Elite, 303 Standard, 52 Soldier, 56 Chaff): the 376 of release 0.16.1 (the prior 348, 26 researched tier 1/2 faction NPCs, the Dracolich of D-932 and the Necromancer's Skeletal Archer), wave 1's 433 dungeon entries (D-1809) and wave 2's 93 raid entries (D-1816); verification status is recorded in the production tracker"
  },
  legacies: { count: 7, why: "15 §2's seven, one per Legacy on 04 §1's roster, lore and no ranks (D-781)" },
  affixes: {
    count: 76,
    why: "08 §6: 27 prefixes + 12 attribute + 7 Ward + 7 Spellpower + 23 skill suffixes. The POOLS, not the cross-product — see D2 §8.1"
  },
  // The three equipment packs also render the vendored Classic record through
  // `module/rules/classic-loot.mjs` (D-685), so their counts are the chapter's
  // plus the finds. 2,115 records convert to 1,771 documents: 296 are folded
  // into a class set's suit (L3) and 47 cannot reach their rarity's budget
  // floor and are refused. It was 1,755 against 64 until D-690 gave a spell
  // power line with no school its points at 08 §10's rate: fourteen records
  // that could not reach their floor now can. D-692 added three, all gear: a
  // found Epic spends to 7 rather than to 5 and a found RARE to 5 rather than
  // to 3, and a set bonus that is an 08 §6 grant is folded into the item's own
  // lines instead of quoted. The Rare's ceiling is what let *Heart of the
  // Scale* through - its whole conversion is a converting `Use:` at 4, which
  // 08 §4's own 3 could not buy, so it reached no floor and was refused.
  weapons: {
    count: 689, classic: 517,
    why: "08 §7's weapon tables, every row (D-406 launchers included; the Sovereign's Claws under Unarmed, D-1123; the Demon Hunter's seven glaives, D-1437 to D-1449), plus §20's 30 named weapons and shot (D-632; ten Legendaries added by D-909; four Legendaries and Waycrest Silver by D-2145), plus §18's four weapons only a recipe teaches (D-2642), plus 517 Classic finds off the vendored record (D-685)"
  },
  armor: {
    count: 292, classic: 203,
    why: "08's armor categories, every row, §8's 12 shields (D-636), plus §20's 19 named suits and shields (D-632; five Legendaries added by D-909; Oathbreaker's Plate and the Vestments of the Cult of the Damned by D-2145), plus §18's five suits only a recipe teaches (D-2642), plus 203 Classic finds off the vendored record (D-685)"
  },
  gear: {
    count: 2147, classic: 1052,
    why: "08 §9 to §17's catalogue tables by header name, the Witch Hunter's medallion (§11) and its nineteen unsold brews (§12: 10 elixirs, 3 oils, 5 bombs and the Decoction), two Augments a class (nine classes, the Broodstone the seventh, the Necromancer's Bonecharm the eighth and the Sovereign's Bloodglass the ninth, D-1133, the Voidcaller's Godstone the tenth, the three-classes plan), §12's Blood vial (D-1107) and the Chronomancer's one ungraded Hourglass (D-847), the Necromancer's Phylactery, the Demon Hunter's Blindfold and Crystalized Soul, and §20's Epic consumables and the Grimoire (D-632) and its eight Legendary worn things and Augments (D-909), and the new-class Choker, Blindfold, Signet Ring, Heart of the Brood and First Tome (D-2145), plus §11's Leggings and Trinket (D-686), Mantle (D-689), eighteen approved special designs and provisions (D-813), the professions' catalogue (D-1919, D-1940: 174 new consumables, 172 since the balance pass struck the two EZ-Thro sticks (D-2003), and 150 new 08 §17 materials, the Tailor's kit, the Survivalist's kit and the Enchanter's rod, the 21 graded tools of D-1936, less the eight struck gathering kits of D-1946), §11's five tailored and kodo-hide bags (D-2176) and §12's nineteen bought foods and drinks (D-2179) and twenty named Uncommon, Rare and Epic provisions (D-2547), §18's ninety-two recipes and the eighty-three pieces of gear they teach (D-2642), §11's sixteen leather and forged pieces (D-2656), and 1,052 Classic finds off the vendored record (D-685, D-690, D-692)"
  },
  services: {
    count: 41,
    why: "08 §15's Hired transport (10) and §16's Lodging (7), Upkeep (5), Hire (9) and Services (10), one gear document a row; never carried, so the gear pack skips them"
  },
  rules: { count: 18, why: "one JournalEntry per chapter in docs/book" },
  criticals: { count: 3, why: "06 §8: Body, Head and Limb, d20 over seven bands each" },
  "corruption-voices": { count: 9, why: "docs/design/CORRUPTION-VOICES.md: 5, 10 and 15 on each of Fel, Void and Undeath, a d100 of lines each (D-2541)" }
});
