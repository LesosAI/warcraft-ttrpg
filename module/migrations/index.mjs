/**
 * Migration chain. One file per target version, each exporting an idempotent
 * async `migrate()`. See CLAUDE.md §10.
 *
 * The world's last-migrated version lives in the `migrationVersion` setting.
 * On ready, a GM runs every migration newer than it, in order.
 */

import * as v020 from "./0.2.0-corruption-tracks.mjs";
import * as v030 from "./0.3.0-momentum-power.mjs";
import * as v040 from "./0.4.0-power-per-class.mjs";
import * as v050 from "./0.5.0-momentum-per-class.mjs";
import * as v060 from "./0.6.0-class-branches.mjs";
import * as v070 from "./0.7.0-class-tables.mjs";
import * as v080 from "./0.8.0-uses-heal-dying.mjs";
import * as v090 from "./0.9.0-forge.mjs";
import * as v0100 from "./0.10.0-creators.mjs";
import * as v0110 from "./0.11.0-play.mjs";
import * as v0111 from "./0.11.1-spell-descriptors.mjs";
import * as v0112 from "./0.11.2-consumable-use.mjs";
import * as v0113 from "./0.11.3-containers.mjs";
import * as v0114 from "./0.11.4-casting-corruption.mjs";
import * as v0115 from "./0.11.5-worn-slots.mjs";
import * as v0116 from "./0.11.6-bestiary-art.mjs";
import * as v0117 from "./0.11.7-slot-merge.mjs";
import * as v0118 from "./0.11.8-found-items.mjs";
import * as v0119 from "./0.11.9-bestiary-automation.mjs";
import * as v01110 from "./0.11.10-reactions.mjs";
import * as v0120 from "./0.12.0-signature-effects.mjs";
import * as v0121 from "./0.12.1-signature-rewrites.mjs";
import * as v0122 from "./0.12.2-classic-ratings.mjs";
import * as v0123 from "./0.12.3-classic-lines.mjs";
import * as v0124 from "./0.12.4-creature-gear.mjs";
import * as v0125 from "./0.12.5-attribute-bands.mjs";
import * as v0126 from "./0.12.6-character-tokens.mjs";
import * as v0128 from "./0.12.8-signature-branches.mjs";
import * as v0129 from "./0.12.9-provisions.mjs";
import * as v01210 from "./0.12.10-bag-slots.mjs";
import * as v01211 from "./0.12.11-bag-wells.mjs";
import * as v01212 from "./0.12.12-paladin-areas.mjs";
import * as v01213 from "./0.12.13-talent-row-order.mjs";
import * as v01214 from "./0.12.14-area-movement.mjs";
import * as v01215 from "./0.12.15-character-sight.mjs";
import * as v01220 from "./0.12.20-shapes.mjs";
import * as v01221 from "./0.12.21-spell-ticks.mjs";
import * as v01222 from "./0.12.22-spell-reductions.mjs";
import * as v01223 from "./0.12.23-temporary-health.mjs";
import * as v01224 from "./0.12.24-cross-class.mjs";
import * as v01225 from "./0.12.25-legacy-branches.mjs";
import * as v01226 from "./0.12.26-resist-halves.mjs";
import * as v01227 from "./0.12.27-fail-damage.mjs";
import * as v01228 from "./0.12.28-marks.mjs";
import * as v01229 from "./0.12.29-later-tests.mjs";
import * as v01230 from "./0.12.30-gadget-links.mjs";
import * as v01231 from "./0.12.31-gadgeteer-tier.mjs";
import * as v01232 from "./0.12.32-sacrifice-text.mjs";
import * as v01233 from "./0.12.33-blood-pact-cost.mjs";
import * as v01234 from "./0.12.34-miracle-text.mjs";
import * as v01235 from "./0.12.35-searing-fire.mjs";
import * as v01236 from "./0.12.36-restorative-potion.mjs";
import * as v01259 from "./0.12.59-consumable-rulings.mjs";
import * as v01237 from "./0.12.37-chromatic-flask.mjs";
import * as v01238 from "./0.12.38-signature-skill.mjs";
import * as v01239 from "./0.12.39-signature-casting.mjs";
import * as v01240 from "./0.12.40-approved-spell-signatures.mjs";
import * as v01241 from "./0.12.41-approved-charms.mjs";
import * as v01242 from "./0.12.42-signature-healing.mjs";
import * as v01243 from "./0.12.43-approved-healing-signatures.mjs";
import * as v01244 from "./0.12.44-signature-parry.mjs";
import * as v01245 from "./0.12.45-approved-conqueror.mjs";
import * as v01246 from "./0.12.46-approved-cannonball.mjs";
import * as v01247 from "./0.12.47-signature-kill-reward.mjs";
import * as v01248 from "./0.12.48-approved-kill-signatures.mjs";
import * as v01249 from "./0.12.49-signature-hit-damage.mjs";
import * as v01250 from "./0.12.50-approved-horseman.mjs";
import * as v01251 from "./0.12.51-approved-piccolo.mjs";
import * as v01252 from "./0.12.52-approved-jangthraze.mjs";
import * as v01253 from "./0.12.53-approved-helmet.mjs";
import * as v01254 from "./0.12.54-approved-idols.mjs";
import * as v01255 from "./0.12.55-racial-arc-uses.mjs";
import * as v01256 from "./0.12.56-approved-racial-text.mjs";
import * as v01257 from "./0.12.57-militia-groups.mjs";
import * as v01258 from "./0.12.58-racial-clarifications.mjs";
import * as v01260 from './0.12.60-shaman-rulings.mjs';
import * as v01261 from './0.12.61-approved-band.mjs';
import * as v01262 from './0.12.62-parry-demon-rulings.mjs';
import * as v01263 from './0.12.63-mind-control-sustain.mjs';
import * as v01264 from './0.12.64-racial-arc-followup.mjs';
import * as v01265 from './0.12.65-pimgib-fallback-text.mjs';
import * as v01266 from './0.12.66-blueprint-expiry-text.mjs';
import * as v01267 from './0.12.67-mountain-lion-text.mjs';
import * as v01268 from './0.12.68-reviewed-ability-icons.mjs';
import * as v01269 from "./0.12.69-token-portraits.mjs";
import * as v01270 from "./0.12.70-blood-fury-text.mjs";
import * as v0130 from "./0.13.0-afflictions.mjs";
import * as v0131 from "./0.13.1-bestiary-descriptors.mjs";
import * as v0132 from "./0.13.2-boss-actions.mjs";
import * as v0134 from "./0.13.4-creature-plans.mjs";
import * as v0143 from "./0.14.3-augment-ranged.mjs";
import * as v0152 from "./0.15.2-legendary-runs.mjs";
import * as v0153 from "./0.15.3-death-knight.mjs";
import * as v01531 from "./0.15.3.1-close-repairs.mjs";
import * as v0154 from "./0.15.4-necromancer.mjs";
import * as v01541 from "./0.15.4.1-sanlayn-journals.mjs";
import * as v01542 from "./0.15.4.2-deft.mjs";
import * as v01546 from "./0.15.4.6-sovereign-spells.mjs";
import * as v0156 from "./0.15.6-identified.mjs";
import * as v0160 from "./0.16.0-demon-hunter.mjs";
import * as v01601 from "./0.16.0.1-spell-audit.mjs";
import * as v01602 from "./0.16.0.2-energy-pool.mjs";
import * as v01611 from "./0.16.1.1-bestiary-audit.mjs";
import * as v0162e from "./0.16.2-class-audit-engine.mjs";
import * as v01621a from "./0.16.2.1-class-audit-a.mjs";
import * as v01622b from "./0.16.2.2-class-audit-b.mjs";
import * as v01623c from "./0.16.2.3-class-audit-c.mjs";
import * as v01624h from "./0.16.2.4-bestiary-health.mjs";
import * as v01625w from "./0.16.2.5-bestiary-webp.mjs";
import * as v0170p from "./0.17.0-professions.mjs";
import * as v0180w from "./0.18.0-witch-hunter.mjs";
import * as v0181c from "./0.18.1-class-items.mjs";
import * as v0183b from "./0.18.3-bags-and-provisions.mjs";
import * as v0184r from "./0.18.4-bestiary-reload.mjs";
import * as v01851d from "./0.18.5.1-bestiary-demons.mjs";
import * as v01852g from "./0.18.5.2-greater-blessing.mjs";
import * as v01861p from "./0.18.6.1-paladin-blessing-spells.mjs";
import * as v0189r from "./0.18.9-bestiary-rebalance.mjs";
import * as v01810g from "./0.18.10-bestiary-gaps.mjs";
import * as v01814 from "./0.18.14-npc-wards.mjs";
import * as v0190t from "./0.19.0-three-classes.mjs";
import * as v0194w from "./0.19.4-weapon-training.mjs";
import * as v0195q from "./0.19.5-consumable-quality.mjs";
import * as v0200r from "./0.20.0-rogue-druid-ranger.mjs";
import * as v0220e from "./0.22.0-engaged-casting.mjs";
import * as v0230r from "./0.23.0-recipes.mjs";
import * as v0231s from "./0.23.1-skull-and-dishes.mjs";
import * as v0235w from "./0.23.5-wand-range.mjs";
import { forgetPacks } from "./walk.mjs";

// Ordered oldest to newest. Add new entries at the end.
const CHAIN = [
  { version: "0.2.0", module: v020 },
  { version: "0.3.0", module: v030 },
  { version: "0.4.0", module: v040 },
  { version: "0.5.0", module: v050 },
  { version: "0.6.0", module: v060 },
  { version: "0.7.0", module: v070 },
  { version: "0.8.0", module: v080 },
  { version: "0.9.0", module: v090 },
  { version: "0.10.0", module: v0100 },
  { version: "0.11.0", module: v0110 },
  { version: "0.11.1", module: v0111 },
  { version: "0.11.2", module: v0112 },
  { version: "0.11.3", module: v0113 },
  { version: "0.11.4", module: v0114 },
  { version: "0.11.5", module: v0115 },
  { version: "0.11.6", module: v0116 },
  { version: "0.11.7", module: v0117 },
  { version: "0.11.8", module: v0118 },
  { version: "0.11.9", module: v0119 },
  { version: "0.11.10", module: v01110 },
  { version: "0.12.0", module: v0120 },
  { version: "0.12.1", module: v0121 },
  { version: "0.12.2", module: v0122 },
  { version: "0.12.3", module: v0123 },
  { version: "0.12.4", module: v0124 },
  { version: "0.12.5", module: v0125 },
  { version: "0.12.6", module: v0126 },
  // 0.12.7 is the Mana discount the lead asked for on 2026-09-14, which needed
  // no migration: both halves of `spellCost` carry `initial: null`, so every
  // stored descriptor reads as *no discount* - which is what it was (D-665).
  { version: "0.12.8", module: v0128 },
  // 08 §12's food and drink, so a Short Rest can find something to eat in a
  // world made before D-733.
  { version: "0.12.9", module: v0129 },
  // Bag slots: worn or kept and never both, the containers that hold things
  // put on, and nesting unwound (D-735 to D-742).
  { version: "0.12.10", module: v01210 },
  // WHICH WELL each thing sits in, stamped from the order it is already drawn
  // in so nothing reshuffles on load (the lead, 2026-09-20).
  { version: "0.12.11", module: v01211 },
  // Lay on Hands once per Long Rest and Open Hand its second use, Consecrated
  // Ground teaching Consecration, 07's Difficult ground, and every spell's
  // start-of-turn tick (D-752 to D-754, D-756).
  { version: "0.12.12", module: v01212 },
  // 04's row order on the talents an actor holds, so the tree draws the book's
  // columns rather than the alphabet's (D-218, D-758).
  { version: "0.12.13", module: v01213 },
  // What an area does to a creature entering it or standing in it, and where
  // it is Difficult ground: every spell's tick and ground off its pack copy
  // (D-757).
  { version: "0.12.14", module: v01214 },
  // A player character's token sees: sight switched on for every character's
  // prototype and every one already placed, and nothing else touched (D-759).
  { version: "0.12.15", module: v01215 },
  // 0.12.16 to 0.12.19 changed no stored shape. A shape is one Active Effect:
  // the retired `form` flag becomes the Shapeshift effect, or is dropped where
  // it names no block (D-769).
  { version: "0.12.20", module: v01220 },
  // A spell's tick on the creature it is laid on (D-770): every spell's `tick`
  // off its pack copy, and the lay door's `applies` where a *cannot be* clause
  // was laid as the condition it refuses, or a Ward named two schools.
  { version: "0.12.21", module: v01221 },
  // Two spells' laid effects read off 07 again (D-774): Pain Suppression and
  // Barkskin lay *Damage the target takes is reduced by 3*, and Pain
  // Suppression no longer lays the Bleeding its target may ignore.
  { version: "0.12.22", module: v01222 },
  // 05's temporary Health on both actors (D-777): `health.temp` from 0, its
  // stored value guarded where present, and a spent grant's record cleared.
  { version: "0.12.23", module: v01223 },
  // The cross-class rulings (D-778): a failure's conditions off the failure's own
  // clause (Absolute Zero, Stormwall), and the reasons the area and the tick no
  // longer carry (Tempest, Void Rift, Rimebind, Thornguard; Felfire Aura, Felstep),
  // every spell's three descriptors off its pack copy.
  { version: "0.12.24", module: v01224 },
  // The Legacies become talent branches (D-781): a character of a Legacy's people
  // given the branch on the class it holds, a Legacy item rewritten whole as lore,
  // 08 §7's Type on every weapon off its pack copy, and five undead made Mindless.
  { version: "0.12.25", module: v01225 },
  // Half the damage on a passed Test (the lead: *"Build it everywhere"*): every
  // book-worded spell's `damage.half` off its pack copy, and nothing else.
  { version: "0.12.26", module: v01226 },
  // None of it on a passed Test where the failure deals it (Rimebind), and the splash
  // around a spell's target (Stormfury): every book-worded spell's `damage.onFail` and
  // `splash` off its pack copy, and nothing else.
  { version: "0.12.27", module: v01227 },
  // The damage that bypasses armor and Ward (Stormfury and eight more), and what a creature
  // ability's Test governs (14's half on a pass, its spare, its condition): every book-worded
  // spell's `damage.bypass` and every book-worded ability's three marks off their pack copies.
  { version: "0.12.28", module: v01228 },
  // The later Tests' doors (the lead: *"Build the triggers"*): Ring of Fire's and
  // Stormwall's crossing, Frozen Rune's first entry, Nether Rift's Bane inside it, the
  // creatures Blackout and The Deep name at the cast, and Holy Wrath's and Earth Shock's
  // Test field: every book-worded spell's descriptor and Test off its pack copy.
  { version: "0.12.29", module: v01229 },
  // Gadgeteer links the gadgets it names (the lead, 2026-10-24): every held copy of a
  // talent whose pack copy links the Gadgets compendium takes the pack's text, while its
  // words are still the book's.
  { version: "0.12.30", module: v01230 },
  { version: "0.12.31", module: v01231 },
  { version: "0.12.32", module: v01232 },
  { version: "0.12.33", module: v01233 },
  { version: "0.12.34", module: v01234 },
  { version: "0.12.35", module: v01235 },
  { version: "0.12.36", module: v01236 },
  { version: "0.12.37", module: v01237 },
  { version: "0.12.38", module: v01238 },
  { version: "0.12.39", module: v01239 },
  { version: "0.12.40", module: v01240 },
  { version: "0.12.41", module: v01241 },
  { version: "0.12.42", module: v01242 },
  { version: "0.12.43", module: v01243 },
  { version: "0.12.44", module: v01244 },
  { version: "0.12.45", module: v01245 },
  { version: "0.12.46", module: v01246 },
  { version: "0.12.47", module: v01247 },
  { version: "0.12.48", module: v01248 },
  { version: "0.12.49", module: v01249 },
  { version: "0.12.50", module: v01250 },
  { version: "0.12.51", module: v01251 },
  { version: "0.12.52", module: v01252 },
  { version: "0.12.53", module: v01253 },
  { version: "0.12.54", module: v01254 },
  { version: "0.12.55", module: v01255 },
  { version: "0.12.56", module: v01256 },
  { version: "0.12.57", module: v01257 },
  { version: "0.12.58", module: v01258 },
  { version: "0.12.59", module: v01259 },
  { version: "0.12.60", module: v01260 },
  { version: "0.12.61", module: v01261 },
  { version: "0.12.62", module: v01262 },
  { version: "0.12.63", module: v01263 },
  { version: "0.12.64", module: v01264 },
  { version: "0.12.65", module: v01265 },
  { version: "0.12.66", module: v01266 },
  { version: "0.12.67", module: v01267 },
  { version: "0.12.68", module: v01268 },
  // 0.12.69: a character's placeholder directory portrait takes its token art (D-797).
  { version: "0.12.69", module: v01269 },
  // 0.12.70: an owned Orc race item's Blood Fury reads the lead's ruling (D-798).
  { version: "0.12.70", module: v01270 },
  // 0.13.0: poisons and diseases are carried until cured; the old timed effects and
  // counted ticks become carriers (D-800 to D-805).
  { version: "0.13.0", module: v0130 },
  // 0.13.1: the bestiary audit's 43 descriptors on the creatures a world holds, each row only
  // where it still holds the old pack copy; a GM's own descriptor is kept and logged (D-807).
  { version: "0.13.1", module: v0131 },
  // 0.13.2: 14 §1's Boss Actions on the Bosses a world holds - every row whose descriptor D-809
  // moved, only where it still holds an old pack copy, and the three bodies 14 now marks x2 (D-809).
  { version: "0.13.2", module: v0132 },
  // 0.13.4: six of D-807's shells take their Use - Battle Squawk, Named Quarry, Counterspell,
  // Arcane Torrent, Calls the Watch and Berserk - only where a row still holds an old pack copy (D-811).
  { version: "0.13.4", module: v0134 },
  // 0.14.3: an Augment is carried in the Ranged slot for every class; an actor holding an
  // equipped launcher beside an equipped Augment keeps the Augment and bags the launcher (D-850).
  { version: "0.14.3", module: v0143 },
  // 0.15.2: the seven Legendaries printed before D-909 take 08 §20's named runs - the prose
  // and the descriptor together - only where a held copy still carries the pack's old one
  // sentence (D-910).
  { version: "0.15.2", module: v0152 },
  // 0.15.3: the Death Knight release - a class refusing shields trains none (D-948), the
  // spells moved out of Shadow read Death, O-373's three wall and area descriptors, and a
  // held Legendary's 08 §20 rune slots, each against its pack copy (D-996).
  { version: "0.15.3", module: v0153 },
  // 0.15.3.1: a point step inside the unreleased 0.15.3, so a world the working tree already took
  // to 0.15.3 runs it too - 07's timed *1 minute* Action on a held spell (O-351), and every rules
  // chapter the world already imported brought up to the book (F6's question 5; run close-F2).
  { version: "0.15.3.1", module: v01531 },
  // 0.15.4: the Necromancer release - a held Graveblight prints Mana and carries its Sustain
  // sentence, and the Restricted lines that gained the Necromancer, each against its pack copy.
  { version: "0.15.4", module: v0154 },
  // 0.15.4.1: a point step after the released 0.15.4 - every rules chapter the world already
  // imported brought up to the San'layn's book, whose 02 §5 and §7 pages carry new ids (F7, D-1154).
  { version: "0.15.4.1", module: v01541 },
  // 0.15.4.2: 08 §5's Deft on every weapon a world already holds whose pack copy gained it,
  // against the pack copy, at the pack's own place in the list (the plan's DF4, D-1169).
  { version: "0.15.4.2", module: v01542 },
  // 0.15.4.6: the Sovereign's 07 on the spells a world holds - Vitae where the pack prints it, the
  // blood-curse tag, and the Sovereign (with the Necromancer 0.15.4 could not add) on the widened
  // Restricted lines, each against its pack copy (D-1242). Numbered past the build's other point steps.
  { version: "0.15.4.6", module: v01546 },
  // 0.15.6: 08 §4's unidentified items - every Uncommon+ thing a character already holds is
  // written known (`unidentified: false`), so an absent flag is never stamped on the next move
  // (D-1435; the architect's review, must-fix 2).
  { version: "0.15.6", module: v0156 },
  // 0.16.0: the Demon Hunter release - the ten borrowed Fel spells name the Demon Hunter, its own
  // spells print Energy, the Night Elf and the Blood Elf a character holds open it, each against its
  // pack copy, and the rules chapters brought up to the book whose 02 §7 counts fifteen classes.
  { version: "0.16.0", module: v0160 },
  // 0.16.0.1: the spell audit on the spells a world holds - the book's numbers, words and descriptors on
  // the 77 spells it moved, never the tier or the CLASSES line, never a GM's own words, and a Starweave
  // Sustain released, each against its pack copy. A point step of the unreleased 0.16.0 (D-1715).
  { version: "0.16.0.1", module: v01601 },
  // 0.16.0.2: the Demon Hunter's third round - two Energy classes' stored values made one pool's (02 §10), the
  // Short and Curved warglaives without Fast (08 §7) and Devour the Spell's turn-start trigger (07), each restamp
  // against its pack copy. A point step of the unreleased 0.16.0 (D-1723).
  { version: "0.16.0.2", module: v01602 },
  // 0.16.1.1: the 2026-11 bestiary audit on the creatures a world holds - Initiative, scores, attack rows,
  // Wards, Immunities, types, ability rows and words, each field written only where it still holds release
  // 0.16.1's pack value and with the rebuilt pack's. A point step after the released 0.16.1 (D-1801 to D-1803).
  { version: "0.16.1.1", module: v01611 },
  // 0.16.2: the class talent audit's shared engine - a standing Bleeding takes its value as one
  // unsourced layer (R8, D-1866); nothing else the engine changed is stored (D-1860 to D-1868).
  { version: "0.16.2", module: v0162e },
  // 0.16.2.1: the class talent audit's Warrior, Paladin and Ranger - Bladeturn renamed Overpower in its own slot
  // with the rank carried, Benediction's five removed talents deleted (ranks handed back), Divine Favor refunded
  // to 0, the five new ones embedded, and every changed talent's words and ranks off the pack copy (D-1870 to D-1879).
  { version: "0.16.2.1", module: v01621a },
  // 0.16.2.2: the class talent audit's Rogue, Shaman and Priest - three capstones renamed in their own slot
  // with the rank taken carried, and every changed talent's words and ranks off the pack copy (D-1880 to D-1887).
  { version: "0.16.2.2", module: v01622b },
  // 0.16.2.3: the class talent audit's Mage, Warlock and Druid - eight talents renamed in their own slot
  // with the rank taken carried and the spell they taught kept, Chaos Bolt and Fel Fire swapped (a rank the
  // tree no longer allows refunded), and every changed talent's words off the pack copy (D-1890 to D-1899).
  { version: "0.16.2.3", module: v01623c },
  // 0.16.2.4: the bestiary's Health raised by a quarter (D-1900, closing O-658) - a creature's stored
  // maximum written only where it still holds the old pack value, its value moved in proportion.
  { version: "0.16.2.4", module: v01624h },
  // 0.16.2.5: the bestiary's portraits and tokens are WebP (D-1902) - every stored path to a bestiary
  // portrait or token `.png`, on actors, items, effects, placed tokens and unlocked world packs, takes `.webp`.
  { version: "0.16.2.5", module: v01625w },
  // 0.17.0: professions replace careers (D-1903, D-1916) - every career item deleted, `system.career`
  // cleared, `professionOwed` where no profession is held, a stub profession given 03's fields with its
  // Rank kept, and every owned item's craft and material stamped against its pack copy. Ranks and XP untouched.
  { version: "0.17.0", module: v0170p },
  // 0.18.0: the Witch Hunter, the sixteenth class (the Witch Hunter plan) - a held Human race opens the class,
  // a held brew or medallion takes its pack copy's Use, slot and rarity ladder, and the rules chapters are
  // brought up to the book whose 02 §7 counts sixteen classes. Each step warns and stamps nothing on a stale pack.
  { version: "0.18.0", module: v0180w },
  // 0.18.1: the new classes' named items and the Enchanter's Signatures (D-2145 to D-2170) - a held Grimoire of
  // the Fourth Signatory, Codex of the Five Pylons or Idol of the Dreamer takes its pack copy's Augment flag, and
  // the rules chapters are brought up to 08's new §18 and §20. Warns and stamps nothing on a stale gear pack.
  { version: "0.18.1", module: v0181c },
  // 0.18.3: bag slots set a container's price and a provision restores by its price (D-2175 to D-2186) - a
  // held Sack, Backpack, Westfall Stew, Dirge's Kickin' Chimaerok Chops or Runn Tum Tuber Surprise still at
  // its old price takes the pack copy's, a held store takes `capacity.bulk`, a bolt of cloth still at 10 lb
  // takes 1 lb (O-780), and the rules chapters are brought up to 05, 08 and 11. Defers on a stale gear pack.
  { version: "0.18.3", module: v0183b },
  // 0.18.4: the bestiary's Reload by weight class (O-786) - a held creature's attack row, and the 08 weapon it
  // reloads through, still holding the old pack Reload (bare, or an Elite's or Boss's 2) takes the pack row's,
  // and only that trait moves; a GM's own Reload is kept and logged. Defers on a stale bestiary pack.
  { version: "0.18.4", module: v0184r },
  // 0.18.5.1: the Warlock's greater demons and the Windfury Totem (the class adjustment pass, D-2222, D-2226) -
  // a held Doomguard, Infernal, Felguard or Windfury Totem still holding the old pack value of a field or a row
  // takes the pack's (0.16.1.1's law); a GM's own is kept and logged. Defers on a stale bestiary pack.
  { version: "0.18.5.1", module: v01851d },
  // 0.18.5.2: the class adjustment pass on held classes and talents (D-2221, D-2224 to D-2229) - Blessing moves to
  // Greater Blessing with its rank carried, the reworded talents take the pack's words, and the eight classes the pass
  // rewrote take the pack's features, demons and totems, which the feature sync reads. Defers on stale packs.
  { version: "0.18.5.2", module: v01852g },
  // 0.18.6.1: the Paladin's two retired spells (D-2232, O-801 closed) - an embedded or world copy of Blessing of
  // Kings or Blessing of Might (by name, identifier and 07 source) is deleted with nothing granted in its place, a
  // creature's Spells line names Resistance Aura and Hand of Protection instead, and each actor touched is named to
  // the GMs in a whispered line. Defers on a stale spells pack.
  { version: "0.18.6.1", module: v01861p },
  // 0.18.9: the bestiary rebalance by combat role (D-2235) - a held creature (a world actor, an unlinked token, a
  // bound or raised one) still holding the old pack value of Health, a caster's Power, Defense, an Armor Point, a
  // Ward, a score, Initiative, a skill Rank or an attack's Bonus or Damage Rating takes the pack copy's; its current
  // Health and Power move with the maximum; a GM's own number is kept and logged. A Spells run, an ability's
  // sentence and a trait list are not moved: a new drag from the pack carries them. Defers on a stale bestiary pack.
  { version: "0.18.9", module: v0189r },
  // 0.18.10: the bestiary rebalance's gaps, settled (D-2236, O-802 closed) - the nine Defenders that lacked one are
  // given the pack's Stand Between row where they hold no ability of that label (an unlinked token whose delta holds
  // its own abilities too), and the Qiraji Champion's Knock Away takes DC 20 where it is still the old pack row. A
  // GM's own row is kept and logged. Defers on a stale bestiary pack.
  { version: "0.18.10", module: v01810g },
  { version: "0.18.14", module: v01814 },
  // 0.19.0: the Spellbreaker, the Soulwarden and the Voidcaller, the seventeenth to nineteenth classes (the
  // three-classes plan, D-2250 to D-2261) - a held race opens the classes 02 §3's matrix gives it, and the rules
  // chapters are brought up to the book whose 02 §7 counts nineteen. The Mana chart and the three pools store
  // nothing. Defers on a stale races pack.
  { version: "0.19.0", module: v0190t },
  // 0.19.4: eleven classes gain weapon training from their lore (D-2543 to D-2545) - a held class item still
  // storing the Weapons row its class shipped with takes the pack copy's new row; a GM's own row is kept and
  // logged. Defers on a stale classes pack.
  { version: "0.19.4", module: v0194w },
  // 0.19.5: quality for consumables, food and drink, and every craft's target lowered by 1 (D-2546 to D-2549) -
  // a held consumable still at its old Common and its old recipe tier takes the pack copy's rarity and tier; a
  // stored project still at the old table's target takes the new one (Common 1, Uncommon 3, Rare 4, Epic 7, an
  // Epic food or drink 6); a GM's own value is kept and logged. Defers on a stale gear pack.
  { version: "0.19.5", module: v0195q },
  // 0.20.0: the Rogue / Druid / Ranger rework (D-2563 to D-2582) - Deft Hands becomes Master Poisoner and Perfect
  // Timing Ambidexterity by identifier, the rank kept; every talent the rework rewrote takes its pack copy's words;
  // Shadow Dance and Preparation change tier, and a taken talent whose gate or Requires no longer holds is
  // kept and logged, never refunded; a held Rogue, Druid or Ranger takes its pack copy's features and Forms table; a held
  // poison still at its old pack DC (and Blade venom at its old Rating and price) takes the new one, a GM's own
  // value kept. Defers on a stale talents, classes or gear pack.
  { version: "0.20.0", module: v0200r },
  // Blessing of Wisdom's turn Mana and the seven talents that cast while Engaged: the new words, only where the old
  // pack text stands (D-2634, D-2636). Defers on a stale talents or classes pack.
  { version: "0.22.0", module: v0220e },
  // Recipes: both stones are Blacksmithing's too, and the blessing that gives Mana reads as it gives (D-2641, D-2642).
  { version: "0.23.0", module: v0230r },
  // The Skull of Gul'dan's Rating and five dishes' materials (D-2650, D-2651). Defers on a stale weapons or gear pack.
  { version: "0.23.1", module: v0231s },
  // A wand shoots: a held one takes its 20 foot Range (D-2657).
  { version: "0.23.5", module: v0235w }
];

/**
 * The source reshapes, oldest first, for `CharacterData.migrateData`.
 *
 * Derived from CHAIN rather than listed again, so a migration that adds a
 * `migrateSource` is picked up here without a second edit - and one that does
 * not need one is simply absent.
 */
export const SOURCE_MIGRATIONS = CHAIN
  .map(m => m.module.migrateSource)
  .filter(Boolean);

export const SETTING_KEY = "migrationVersion";

/** Compare two dotted version strings. Returns <0, 0 or >0. */
export function compareVersions(a, b) {
  const pa = String(a).split(".").map(Number);
  const pb = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** Which migrations still need to run, given a starting version. */
export function pending(from, chain = CHAIN) {
  return chain.filter(m => compareVersions(m.version, from) > 0);
}

/**
 * **A MIGRATION MAY ANSWER "NOT YET"** (the professions review's M1). `migrate`
 * answers a count of documents touched, or `{deferred: true, reason}` where it
 * cannot run on what is on disk - 0.17.0 on packs built before the professions,
 * which hold no stamp to compare against and no profession to give. A deferred
 * step is NOT a step done: the world's setting stays where it was, the chain
 * stops behind it (every later step assumes it ran), and the warning is given,
 * so the step runs again on the next load once the packs are rebuilt. Answering
 * 0 there would have stamped the world past it for good.
 *
 * @param {*} result  what `migrate` answered
 * @returns {{deferred: boolean, count: number, reason: string}}
 */
export function migrationOutcome(result) {
  if (result && typeof result === "object" && result.deferred === true) {
    return { deferred: true, count: 0, reason: String(result.reason ?? "") };
  }
  const count = Math.trunc(Number(result));
  return { deferred: false, count: Number.isFinite(count) ? count : 0, reason: "" };
}

export async function runMigrations({ chain = CHAIN } = {}) {
  if (!game.user.isGM) return;

  const from = game.settings.get("azeroth-rpg", SETTING_KEY);
  const todo = pending(from, chain);
  if (!todo.length) return;

  // CLAUDE.md §10: always tell the user to back up before a migration runs.
  ui.notifications?.warn(game.i18n.localize("AZEROTH.Migration.Backup"), { permanent: true });

  try {
    for (const { version, module } of todo) {
      console.log(game.i18n.format("AZEROTH.Migration.Begin", { version }));
      try {
        const outcome = migrationOutcome(await module.migrate(console.log));
        if (outcome.deferred) {
          // Not yet: the setting is NOT advanced, so this step runs again on the next load.
          console.warn(`azeroth-rpg | ${version}: ${outcome.reason}`);
          ui.notifications?.warn(outcome.reason, { permanent: true });
          return;
        }
        const count = outcome.count;
        await game.settings.set("azeroth-rpg", SETTING_KEY, version);
        const done = game.i18n.format("AZEROTH.Migration.Done", { version, count });
        console.log(done);
        ui.notifications?.info(done);
      } catch (err) {
        console.error(game.i18n.format("AZEROTH.Migration.Failed", { version }), err);
        ui.notifications?.error(game.i18n.format("AZEROTH.Migration.Failed", { version }));
        // Stop the chain. The setting is not advanced, so a fixed build retries.
        return;
      }
    }
  } finally {
    // Three migrations now restore a field from the same three equipment packs
    // (D-697), and `walk.mjs` reads each of them once for the whole chain. The
    // cache is emptied HERE rather than left standing, so a world that
    // rebuilds a pack and migrates again reads what is on disk.
    forgetPacks();
  }
}
