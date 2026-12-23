/**
 * Class features as mechanics (02 §7, D-612).
 *
 * The class items carry each feature as the book prints it - a level, a
 * name, a paragraph. Nothing in that paragraph is machine-readable, so this
 * table says, feature by feature, what the sheet can do with it: what kind
 * of thing it is, what it costs, whether it makes a Casting Test, how often
 * it may be used, and what number it heals or deals. Reviewed one class at
 * a time against the pack source; the test beside this file fails if a
 * feature in a class has no entry here or an entry names no feature.
 *
 * Pure: no Foundry imports. `featuresFor` and `evaluateAmount` are what the
 * actor and the workflow read.
 *
 * Descriptor:
 *   kind      "action" | "passive"
 *   action    "half" | "action" | "full" | "reaction" | null  (null: a rider on
 *             another action, or something done outside a turn)
 *   cost      { pool, amount, all? } | null   pool is a momentumTypes or
 *             powerTypes key; `all` spends the whole pool (Finisher, Kill Shot)
 *   casting   true where the feature makes a Casting Test
 *   dc        a fixed DC for that Test, where the book names one
 *   uses      { max, per: "short" | "long" | "encounter" } | null
 *   heal      an amount expression, or null
 *   damage    { amount, type } | null   type is a damageTypes key
 *   resist    "body" | "reflex" | "spirit" | null   the target's Test
 *   extraAttack  true on the level-5 feature the turn budget reads
 *   extraAttackIn  the kind of shape the Extra Attack needs (`rules/shapes.mjs`
 *             SHAPE_KINDS), or absent where it needs none: the Druid's is
 *             *while in a Shapeshift form* (02 §7, D-769)
 *   freeMove  how many Moves cost no Half-Action (02 §7's Sprint, D-712). The
 *             budget carries the number and `AzerothCombatant#_freeMoves`
 *             decides whether this turn holds one - *your first turn of a
 *             fight* is the combatant's own, not the fight's round 1. A talent
 *             that ever grants one is read through the same field.
 *   restore   "halfMana" (Evocation) | null
 *   lays      { kind, banes } | null   a Bane laid on the TARGET's next Test
 *             of that kind (06 §6's Pummel). `rules/banes.mjs` is the law and
 *             `effects/banes.mjs` is the write.
 *   aura      `rules/auras.mjs#aura(...)` | absent   what stands on every ALLY
 *             in reach (D-755): 02 §7's Aura of Resolve. The sync stamps it on
 *             the feature item whole (`auraStamp`), a talent may widen it
 *             (`auraReach`, Wide Aura), and `effects/auras.mjs` lays it. With
 *             `lays`, the only fields here that touch another creature's sheet.
 *   picks     how many the menu takes in ONE use (02 §7's Totem Mastery,
 *             D-710). 1 everywhere the field is absent, which is everywhere
 *             but the feature Totem Mastery patches.
 *   modifies  `{feature, ...patch}` in `talent-effects.mjs`' vocabulary: a
 *             feature of the SAME class, restamped while this feature is held
 *             (D-710). A class feature may change another class feature -
 *             Totem Mastery is the first, and a talent has been able to do
 *             this since D-642. The chip is this feature's name.
 *   note      a short mechanical note the card prints under the effect
 *   tick      { kind, amount, rounds } | absent   healing or damage the card's
 *             Apply lays on each target, landing at the start of its turns
 *             (D-770's carrier, `rules/ticks.mjs#featureTick`; D-771): 02's
 *             Regrowth *On the target's next turn, they restore Health equal to
 *             your tier*. `amount` is read at the Use, `rounds` is a number
 *             once stamped (Improved Regrowth's `tickRounds` adds to it)
 *   inflicts  [{ condition, value, until }] | absent   conditions the card
 *             offers as a button per target (D-771): 02's Hurricane *are
 *             Slowed until the start of your next turn* - `casterTurnStart` -
 *             and 04's Typhoon's Prone at rank 2
 *
 * Amount expressions: "tier", "level", "2*tier", "2*tier+sl", "level+sl",
 * or a number.
 */

// 06 §6's Reaction table owns Pummel's numbers; this table names the feature.
import { PUMMEL_BANES, PUMMEL_KIND } from "./reactions.mjs";
// What stands on somebody else (D-755): one descriptor for a feature's aura and
// a talent's, and `rules/auras.mjs` owns it.
import { aura } from "./auras.mjs";
// A Mana price in a Shapeshift form is Ferocity (07, D-769): ONE reading, the
// spell's and the feature's.
import { spellPrice } from "./casting.mjs";
// 02's Arcane Mastery (the class adjustment pass, D-2225): a feature's Mana price halved while it stands.
import { arcaneMasteryPrice } from "./class-pass.mjs";
// A feature priced in Vitae overflows into Health (02 §7; the San'layn and Sovereign plan's V4).
import { vitaePayment } from "./vitae.mjs";
// ONE reader for an amount expression (the D-770 review, item B): a feature's,
// a talent's, a rider's and a tick's.
import { evaluateExpression } from "./expressions.mjs";
// 05 §3's Standard Test at a tier (the B8a pass: 02's War Stomp's Resist DC).
import { standardDC } from "./modifiers.mjs";
// The Chromatic Champion's numbers (02 §7; stage 2B): one home for each, read by these
// rows and by the doors alike.
import { BREATH, CHROMATIC_BREATH, DRACONIC_LEAP, DREAD_PRESENCE, GREAT_BREATH, WING_BUFFET } from "./chromatic-features.mjs";
// The Chronomancer's numbers (02 §7; stage 2b).
import { CHRONO_FEATURES, RECALL_USES } from "./chronomancer.mjs";
// The Death Knight's numbers (02 §7; run F2).
import { DESECRATION, MARCH_OF_THE_DAMNED, RUNIC_DISCIPLINE, UNHOLY_PRESENCE } from "./death-knight.mjs";

// The Necromancer's numbers (02 §7; the Necromancer plan's Phase 4).
import { COMMAND_SURGE } from "./necromancer-features.mjs";
// The Demon Hunter's numbers (02 §7; the Demon Hunter plan's Phase 4a).
import { HUNTERS_LEAP } from "./demon-hunter-features.mjs";
// The Witch Hunter's numbers (02 §7; the Witch Hunter plan's wave 2a-B).
import { EXPOSE_WEAKNESS_RULE, MEDALLION_RULE, THE_LAST_HUNT_RULE, WHIRLING_STEEL_RULE } from "./witch-hunter-features.mjs";
// The Soulwarden's Thunderfall row reads its numbers off the law (the three-classes plan, agent SW-A).
import { THUNDERFALL as THUNDERFALL_RULE } from "./soulwarden-features.mjs";
import { VALOR as VALOR_POOL } from "./valor.mjs";
// The Voidcaller's numbers (02 §7; slice VC-A).
import { VOIDCALLER_RULES } from "./voidcaller-features.mjs";

// The descriptor vocabulary, shared with `rules/talent-effects.mjs` (D-642).
export const passive = (extra = {}) => ({ kind: "passive", action: null, cost: null, casting: false, uses: null, heal: null, damage: null, resist: null, ...extra });
export const action = (extra = {}) => ({ kind: "action", action: "action", cost: null, casting: false, uses: null, heal: null, damage: null, resist: null, ...extra });
export const cost = (pool, amount) => ({ pool, amount });
/**
 * **A PRICE PAID ON THE TEST'S SUCCESS** (the B8a2 pass; 02's *make a Casting Test. On
 * success, spend 8 Mana*): the price, marked `on: "success"`, which the Use judges before
 * anything is spent and takes off only once its Casting Test has succeeded
 * (`paysOnSuccess`). A failed Test pays nothing.
 */
export const onSuccess = price => ({ ...price, on: "success" });
export const once = per => ({ max: 1, per });
/**
 * A patch laid on another feature's stamp. `rules/talent-effects.mjs` has
 * built talent patches with this shape since D-642 and kept the constructor
 * private; a CLASS FEATURE may lay one now too (D-710), so the one definition
 * lives here - the file both readers already import - rather than in two.
 */
export const mod = (feature, patch = {}) => ({ feature, ...patch });
/** A Bane laid on the target's next Test of one kind (06 §6, `rules/banes.mjs`). */
export const lays = (kind, banes) => ({ kind, banes });

export const CLASS_FEATURES = Object.freeze({
  warrior: {
    // *As a Half-Action, spend 6 Rage to recover Health equal to twice your tier plus your
    // Constitution modifier* (the class talent audit's A13, D-1871; it was the tier alone).
    "Second Wind": action({ action: "half", cost: cost("rage", 6), heal: "2*tier+con" }),
    // 06 §6: *that creature takes two Banes on the next Casting Test it
    // makes.* The count and the kind are the Reaction table's, never typed
    // here, and `effects/banes.mjs` is what writes them onto the caster.
    "Pummel": action({ action: "reaction", lays: lays(PUMMEL_KIND, PUMMEL_BANES), note: "AZEROTH.Feature.Note.Pummel" }),
    "Shieldbearer": passive(),
    // Passive with a use (D-623): the maneuver strikes it when the first
    // Overbear or Sunder of the encounter goes free.
    "Charge": passive({ uses: once("encounter"), note: "AZEROTH.Feature.Note.Charge" }),
    "Extra Attack": passive({ extraAttack: true }),
    // *Your Sunder costs 3 Rage instead of 4* (the audit's A2, D-1871): `maneuvers.mjs#maneuverCost`.
    "Sunder Armor": passive(),
    "Unbroken": action({ action: "action", uses: once("encounter") }),
    "War Cry": action({ action: "half", uses: once("short"), area: "Each ally within 30 ft", choice: "warCry" }),
    // *Below half Health, add 2 to your Damage Rating, and the first hit you land each round gives 2
    // more Rage* (the audit, D-1871): the hit door (`effects/audit-martial.mjs#martialOnRoll`).
    "Deathwish": passive(),
    // *... It can save you no more than once a round* (R4's identity regime, D-1863): the one hold
    // at 1 (`AzerothActor#_holdAtOne`) claims it on the fight's record.
    "Unkillable": passive()
  },
  paladin: {
    // *Once per Long Rest, as a Half-Action, spend 2 Mana …* (D-752; the lead's
    // play-test, 2026-09-25). It had no limit at all. Open Hand's patch gives
    // it a second use, and the uses census below holds every rest-bound limit
    // 02 writes to the descriptor that counts it.
    // *... to restore Health equal to five times your tier* (the class talent audit's A12, D-1872; it
    // was the level). `onUse.martial` is Mercy of Uther's door: a Use whose stamp carries `ends` asks
    // which condition to end (`effects/audit-martial.mjs`), and one with none asks nothing.
    "Lay on Hands": action({ action: "half", cost: cost("mana", 2), heal: "5*tier", uses: once("long"), onUse: { martial: "layOnHands" } }),
    "Consecrated": action({ action: null, uses: once("short") }),
    // **BLESSING** (the class adjustment pass, D-2227): *As a Half-Action, give a friendly target you can see
    // one of the three blessings. It lasts until your next Long Rest ... a number of times each Long Rest
    // equal to your Charisma modifier, at least 1*. The three are keyed by their own identifiers
    // (`rules/class-pass.mjs#BLESSING_OPTIONS`, O-801), chosen through the one chooser before anything is
    // paid, and laid by the one writer (`effects/class-pass.mjs`), through the GM's client where the Paladin
    // does not own the target.
    "Blessing": action({ action: "half", uses: { max: "max(cha,1)", per: "long" }, onUse: { classPass: "blessing" } }),
    "Extra Attack": passive({ extraAttack: true }),
    // 02 §7: *Allies within 20 feet of you gain a Boon on Resilience (Spirit)
    // Tests.* It was `passive()` and a reminder on the PALADIN's own dialog, on
    // Body and Reflex as well as Spirit, and it reached no ally at all (the
    // lead's play-test, 2026-09-25). It is an aura now (D-755): stamped on the
    // feature item, laid on every ally in reach by `effects/auras.mjs`, and
    // read by the ally's dialog as a ticked line. Wide Aura widens it.
    "Aura of Resolve": passive({ aura: aura({ feet: 20, boon: { kind: "resilience", resilience: "spirit", boons: 1 } }) }),
    "Shield of the Righteous": action({ action: "reaction", cost: cost("zeal", 6), choice: "schools" }),
    // *As a Half-Action, spend 10 Zeal to make one attack against each enemy within 10 feet of you,
    // rolled separately. For each that hits, one friendly target within 10 feet of you recovers Health
    // equal to your tier* (the class talent audit's A10, D-1872): one press per creature, the Half-Action
    // counted as one Attack (R6), and each hit's heal asked at the roll (`effects/audit-martial.mjs
    // #martialOnRoll`).
    "Divine Storm": action({ action: "half", cost: cost("zeal", 10), attack: true, attacks: "each", area: "A 10 ft radius centered on you" }),
    // *Over a Long Rest, lay the Light on a mount you own*: the one mount door (the Death Knight
    // plan's door 9, `effects/mount-works.mjs`), which asks the mount and spends nothing.
    "Charger's Blessing": action({ action: null, onUse: { mountWork: true } }),
    // *As a Half-Action, spend 12 Mana. Until the encounter ends you gain a Boon on all Tests, and your
    // attacks and Holy spells add 1 damage for each round since you used this, to a maximum of 3* (the
    // audit's A6, D-1872): the encounter's Boon laid on the Paladin (`laysBoon`), and the climb an effect
    // whose round the attack and the cast read (`audit-martial.mjs#avengingWrathBonus`).
    "Avenging Wrath": action({ action: "half", cost: cost("mana", 12), onUse: { laysBoon: { kinds: "all", boons: 1, until: "encounter" }, self: true, martial: "avengingWrath" } }),
    // *As a Half-Action, spend 15 Mana. Until the encounter ends, the first time each ally within 30 feet
    // drops to 0 Health, they return to 1 instead* (the audit's A7 and R4, D-1872): a granted hold that
    // lasts (`regime: "granted"`, `holdLasting`), read by the one hold at 1 (`effects/audit-martial.mjs
    // #beaconOfHopeHold`) off the effect the Use lays.
    "Beacon of Hope": action({ action: "half", cost: cost("mana", 15), onUse: { martial: "beaconOfHope" } })
  },
  ranger: {
    "Quarry": passive(),
    // A menu of 14's Beasts (D-635); the bond is recorded as the one known.
    "Companion": action({ action: null, choice: "beasts" }),
    // *The first creature to enter is **Entangled** until it spends an action and
    // passes a Reflex Resilience Test against your Spell DC* (02 §7). The Entangled
    // was never built (found beside Entrapment, D-773): a button per target on the
    // card, and the Reflex Test is the card's own escape (`SNARE`).
    // *... You may keep as many Snares set as your tier, and setting another ends your oldest* (the class
    // talent audit's A9, D-1873): the Snare's own door counts the standing Regions this Ranger set and
    // ends the oldest past the limit (`effects/audit-martial.mjs`, `audit-martial.mjs#snaresToEnd`).
    "Snare": action({
      action: "half", resist: "reflex", area: "A 15 ft radius on the ground",
      inflicts: [{ condition: "entangled", value: null, until: null }],
      onUse: { martial: "snare" }
    }),
    // **THE ASPECTS** (02's Aspects feature and table; D-2577, the Rogue, Druid and Ranger rework):
    // *Once a turn, using no action, you may take one Aspect you know or drop the one you hold.* The
    // law is `rules/aspects.mjs` (what each teaches, `aspectChange`, every payload); the Combat
    // tab's Aspects panel takes or drops one through `effects/ranger-aspects.mjs#changeAspect`, the
    // banner's chip shows what is held, and every payload has its reader, so the features carry no Use.
    "Aspects": passive({ note: "AZEROTH.Feature.Note.Aspects" }),
    "Extra Attack": passive({ extraAttack: true }),
    "Aspects of the Cheetah and the Beast": passive({ note: "AZEROTH.Feature.Note.AspectLearned" }),
    // *As part of an attack, spend 3 Focus. It ignores cover and long-range Banes and adds your tier to
    // its damage* (the audit's A10, D-1873): a rider on the attack's dialog
    // (`audit-martial.mjs#RANGER_FEATURE_RIDERS`), so the feature itself is passive.
    "Aimed Shot": passive(),
    // *As a Reaction, spend 1 Focus to Disengage. Once per encounter it costs no Focus. If you are
    // Engaged when you do, gain 1 Focus* (D-2577): 05's Disengage as a Reaction, judged and landed by
    // `effects/ranger-rework.mjs` (the encounter's first free, claimed before the payment; the Engaged gain).
    "Disengage": action({ action: "reaction", cost: cost("focus", 1), onUse: { ranger: "disengage" }, note: "AZEROTH.Feature.Note.Disengage" }),
    "Aspect of the Pack": passive({ note: "AZEROTH.Feature.Note.AspectLearned" }),
    "Killing Ground": action({ action: "half", cost: cost("focus", 3), area: "A 30 ft radius on the ground" }),
    // *As part of an attack against your marked target, spend all your Quarry ...* (the audit's A10,
    // D-1873): a rider as Aimed Shot's is, so the feature itself is passive.
    "Kill Shot": passive(),
    "Aspect of the Wild": passive({ note: "AZEROTH.Feature.Note.AspectLearned" }),
    // *You may hold two Aspects from Aspects at once* (D-2577): `aspects.mjs#aspectCapacity` reads
    // this feature by name.
    "Wild Bond": passive({ heal: "tier", note: "AZEROTH.Feature.Note.WildBond" })
  },
  rogue: {
    "Opening": passive(),
    // **A PASSIVE ON THE ATTACK, NOT A USE** (02 §7, the lead's item 11).
    // *Spend all your Combo Points and add that many to the damage of one
    // attack.* As an `action` it drew a Use button that spent the pool and
    // posted a card while the attack it belongs to was a separate roll, so the
    // points went and the damage never moved. It is a CHECKBOX on the attack's
    // own roll dialog now, paid before the die beside the called shot's
    // Momentum - and the three talents that `mod("Finisher")` patch a passive,
    // exactly as Totem Mastery patches Totem (D-710).
    "Finisher": passive({ note: "AZEROTH.Feature.Note.Finisher" }),
    // 06 §6: *that creature takes two Banes on the next Casting Test it
    // makes.* The count and the kind are the Reaction table's, never typed
    // here, and `effects/banes.mjs` is what writes them onto the caster.
    "Pummel": action({ action: "reaction", lays: lays(PUMMEL_KIND, PUMMEL_BANES), note: "AZEROTH.Feature.Note.Pummel" }),
    // 02 §7 (D-712): *on your first turn of a fight you may Move once without
    // spending a Half-Action.* The FIRST TURN is the combatant's, not the
    // fight's round 1, and `AzerothCombatant#_freeMoves` is what decides it;
    // this only says the Rogue holds one.
    "Sprint": passive({ freeMove: 1, note: "AZEROTH.Feature.Note.Sprint" }),
    // **POISON CRAFT** (02, level 3; D-2570): the Poison Test at the end of a rest, its doses, its
    // materials and the made dose's Spell DC are `rules/poison-craft.mjs`. The rest opens the window as
    // its second step, and this Use opens it again while that rest's window stands
    // (`effects/rogue-rework.mjs#poisonCraftUse`); nothing is paid.
    "Poison Craft": action({ action: null, onUse: { poisonCraft: true }, note: "AZEROTH.Feature.Note.PoisonCraft" }),
    "Extra Attack": passive({ extraAttack: true }),
    // **THE FINISHERS THE TABLE TEACHES** (02's Finishers; D-2575): each is a line on the attack
    // dialog, one tickable (`rules/rogue-rework.mjs#finisherLines`), never a Use; what a hit lays is
    // `effects/rogue-rework.mjs#rogueOnHit`.
    "Slice and Dice": passive({ note: "AZEROTH.Feature.Note.SliceAndDice" }),
    "Evasion": passive(),
    "Kidney Shot": passive({ note: "AZEROTH.Feature.Note.KidneyShot" }),
    // *Once a round, when your attack hits a creature, you may spend 2 Energy. One ally you can see
    // gains a Boon on its next attack against that creature before the start of your next turn*: a
    // paid button on the hit's card (`effects/rogue-rework.mjs#rogueCardPress`).
    "Tricks of the Trade": passive({ note: "AZEROTH.Feature.Note.TricksOfTheTrade" }),
    "Vanish": action({ action: "half", cost: cost("energy", 5), uses: once("encounter") }),
    // The poisons carried (08 SS12), as the menu (D-635). *Apply a poison as part of an
    // attack rather than as a Half-Action, and a weapon you poison may carry two poisons
    // at once. Each lands on every hit* (the audit, D-1880): the free application
    // (`consumables.mjs#coatingAction`), and a second poison held beside the first on the
    // coating (`coatingWith`), both fired by the hit (`coatingsOf`).
    "Poisoner": action({ action: null, choice: "poisons" }),
    // *Against a target under your Opening, you inflict a Critical Injury on 18 to 20*
    // (the audit, D-1880): read at the attack door off the Opening's own state
    // (`class-talents.mjs#assassinateOn`).
    "Assassinate": passive(),
    "Expose Armor": passive({ note: "AZEROTH.Feature.Note.ExposeArmor" }),
    // *As a Half-Action, spend 2 Combo Points. Move to a space within 5 feet of a creature
    // you can see within 60 feet, provoking nothing. That creature is under your Opening
    // until the end of your turn* (B15, D-1880): one creature targeted within 60 feet, the
    // space picked beside it before anything is paid (`rules/steps.mjs`'s `beside`), and
    // the Opening marked on it to the end of the turn (`effects/talent-states.mjs#markOpening`).
    "Shadowstep": action({ action: "half", cost: cost("comboPoints", 2), onUse: { shadowstep: { feet: 60, beside: 5 } } })
  },
  priest: {
    "Mend": action({ action: "half", cost: cost("mana", 2), casting: true, heal: "2*tier+sl" }),
    "Ward": action({ action: "reaction", cost: cost("mana", 2), choice: "schools" }),
    "Dispel": action({ action: "action", cost: cost("mana", 4) }),
    // *As a Full Action, make a Casting Test. On success, spend 6 Mana to restore Health ...*
    // (02 §7): the price is the success's (`onSuccess`; the B8a2 pass), and a failed Test
    // costs nothing. So are Shadow Word: Death's 8, Divine Hymn's 15 and the Warlock's Curse.
    // And B16 (D-1884): *restore Health equal to your tier plus 2*.
    "Mass Mend": action({ action: "full", cost: onSuccess(cost("mana", 6)), casting: true, heal: "tier+2", area: "Each ally within 20 ft" }),
    "Sustained Faith": passive(),
    // *On success, spend 8 Mana to force a target to make a Spirit Resilience Test against
    // your Spell DC. On a failed save, the target takes your level plus the SL bonus of the
    // Casting Test in Shadow damage* (02 §7): the damage is the failure's (`onFail`; the
    // B8a pass), so the card's Apply lands none of it on a target whose Test passed - it
    // dealt the whole whatever the Test came to.
    // And its 8 Mana is paid on the success (the B8a2 pass): it was paid before the Test.
    "Shadow Word: Death": action({ action: "action", cost: onSuccess(cost("mana", 8)), casting: true, damage: { amount: "level+sl", type: "shadow", onFail: true }, resist: "spirit" }),
    "Resurrection": action({ action: "full", cost: cost("mana", 20), casting: true, dc: 22, uses: once("long") }),
    // *Any number of targets within 60 feet gains Ward 3 of that school for 10 minutes.
    // This does not need to be Sustained* (B5, D-1884): on the success, a Ward 3 of the
    // school named on every creature targeted within 60 feet, for ten minutes of the
    // world's clock, through the Ward's one door (`effects/wards.mjs#layWard`, `hymn`).
    "Divine Hymn": action({ action: "action", cost: onSuccess(cost("mana", 15)), casting: true, area: "Each ally within 60 ft", choice: "schools", onUse: { hymn: { feet: 60, ward: 3, minutes: 10 } } })
  },
  shaman: {
    // *Spend a Half-Action and 2 Mana to set a totem* (02 §7; the class adjustment pass, D-2226): the totem is
    // planted within 5 feet of the shaman and stands for 1 minute, and no leash holds it, so the feature names no
    // area. The thirty feet it carried were the old leash's trace, offered on the card as a circle nothing read;
    // each totem's own reach is its aura Region (`rules/totems.mjs#totemAura`).
    "Totem": action({ action: "half", cost: cost("mana", 2), choice: "totems" }),
    "Ancestral Ear": action({ action: null }),
    // *Once between Long Rests, return from Dying at 1 Health without spending a
    // Tether* (02 §7). It was a counter and nothing more: a Use now, refused
    // unless the shaman is Dying (06 §9: at 0 Health), and 04's Undying Spirit
    // patches what it returns them at and whom it brings (D-774).
    "Reincarnation": action({ action: null, uses: once("long") }),
    // *As a Half-Action, spend 2 Mana and make a Casting Test* (B3 as corrected by T6,
    // D-1886): paid before the Test, as Mend's is.
    "Forked Lightning": action({ action: "half", cost: cost("mana", 2), casting: true, damage: { amount: 6, type: "nature" } }),
    // 02 §7, D-710: *as a Half-Action, you may place up to four totems at
    // once, each within 5 feet of you and each paying its Mana*; *Totems you
    // place with Totem Mastery hold only while you stay within 60 feet of them*
    // (D-2226), which `rules/totems.mjs#MASTERY_HOLD_FEET` judges. The 60-foot
    // circle on the card shows that hold around where the shaman stood. The STANDING limit stays the tier's (D-709), so a level 11
    // shaman places three of the four and a level 16 all four.
    "Totem Mastery": passive({ modifies: mod("Totem", { picks: 4, area: "A 60 ft radius centered on you" }) }),
    // *Up to 6 targets within 30 feet gain an extra Half-Action on their next turn* (02 SS7;
    // the lead, 2026-11-08: *"Fix it now"*): nothing gave the Half-Action. `onUse.bloodlust`
    // is judged before the Mana (`rules/extra-halves.mjs#bloodlustRefusal`) and lays the
    // effect Hasten's Half-Action rides, given at each target's next turn.
    "Bloodlust": action({ action: "full", cost: cost("mana", 8), area: "Each ally within 30 ft", onUse: { bloodlust: { feet: 30, max: 6 } } }),
    "Elemental Bond": action({ action: "action", cost: cost("mana", 12), choice: "elementals" }),
    // *Everyone in this area must make a Reflex Resilience Test against your Spell DC. On
    // failure, they are knocked **Prone*** (02 §7; the lead: *"Land automatically"*, the
    // Legacy branches' B6 fix): the Prone was never on the card. A failure on it lays the
    // Prone at once (`onFail`); the dropped weapons and the minute of Difficult ground
    // stay the table's, and its circle names no size, so it measures nobody.
    "Earthquake": action({ action: "full", cost: cost("mana", 15), resist: "reflex", inflicts: [{ condition: "prone", value: null, until: null, onFail: true }] })
  },
  mage: {
    // *Once per Long Rest, as a Full Action, restore half your total Mana, rounded down* (the
    // class talent audit's C2, D-1893): a Mage's day is no longer two and a half pools.
    "Evocation": action({ action: "full", uses: once("long"), restore: "halfMana" }),
    "Blink": action({ action: "reaction", cost: cost("mana", 2) }),
    "Counterspell": action({ action: "reaction", cost: cost("mana", 4) }),
    "Overchannel Mastery": passive(),
    "Shape the Weave": passive(),
    // A failure on the card's own Resist lays the Rabbit (D-808, `dice/chat.mjs
    // #rollResists`); *Some targets are immune* names none, so the note leaves that
    // to the GM in words (O-236).
    "Polymorph": action({ action: "action", cost: cost("mana", 8), casting: true, resist: "spirit", note: "AZEROTH.Feature.Note.Polymorph" }),
    // *Once per encounter, as an action, spend 12 Mana ...* (the class talent audit's C4, D-1893).
    // And a Half-Action since the class adjustment pass (D-2225): *Once per encounter, as a Half-Action, spend
    // 12 Mana and make a Casting Test*.
    "Time Warp": action({ action: "half", cost: cost("mana", 12), casting: true, uses: once("encounter") }),
    // *Once per Short Rest, you may cast a spell that costs an action as a Half-Action* (the class adjustment
    // pass, D-2225): a line on the cast dialog, judged and struck by `castSpell`
    // (`rules/class-pass.mjs#presenceOfMind`), so the feature itself is a counter.
    "Presence of Mind": passive({ uses: once("short") }),
    // *As a Full Action, spend 20 Mana. Until your next Short Rest or Long Rest, your spells and features that
    // cost Mana cost half as much, rounded up, to a minimum of 1* (the class adjustment pass, D-2225): a state
    // on the Mage (`onUse.classPass`), read by the cast's and the Use's Mana price and ended by either rest.
    "Arcane Mastery": action({ action: "full", cost: cost("mana", 20), onUse: { classPass: "arcaneMastery" } })
  },
  warlock: {
    "Life Tap": action({ action: "half", note: "AZEROTH.Feature.Note.LifeTap" }),
    "Bound Demon": action({ action: "full", cost: cost("mana", 4), choice: "demons" }),
    // *Once a turn, using no action, spend 4 Mana. Until the end of your turn, damage you deal
    // restores half as much Health to you, rounded down* (the class talent audit, D-1894; it was
    // a Reaction with no trigger, and nothing it promised was built): a state on the warlock
    // until the turn's end (`onUse.drainState`), one at a time - which is the once a turn - and
    // read at the one damage door (`AzerothActor#applyDamage`, `effects/warlock-drain.mjs`).
    "Drain": action({ action: null, cost: cost("mana", 4), onUse: { drainState: { divisor: 2 } } }),
    // *On success, spend 6 Mana* (02 §7; the class talent audit's Tune, D-1894; D-775 paid it on
    // the success by the feature's name alone): the row's own `onSuccess`, the door every such
    // price shares (the B8a2 pass).
    // **CURSE OF THE NETHER** since the class adjustment pass (D-2224): the name 02 prints, so the sync's
    // `classId/name` match and the chip read it; the identifier the item carries stays `curse`.
    "Curse of the Nether": action({ action: "action", cost: onSuccess(cost("mana", 6)), casting: true, resist: "spirit", featureIdentifier: "curse" }),
    "Greater Demon": passive(),
    // *When a creature dies within 30 feet of you or a bound demon, you gain 2 Mana*: the death
    // watch reads the feature by name (`effects/death-watch.mjs`, `rules/death-watch.mjs#SOUL_HARVEST`).
    "Soul Harvest": passive(),
    // *Over a Long Rest, work a mount you own into a Felsteed*: the one mount door (door 9).
    "Ritual of the Steed": action({ action: null, onUse: { mountWork: true } }),
    "Metamorphosis": action({ action: "full", cost: cost("mana", 12), choice: "greaterDemons" }),
    // *Once per Long Rest, as a Full Action, spend 20 Mana and make a Casting Test against DC 20.
    // On success, you call up to 3 Greater Demons ... They are Bound, act on your Initiative and
    // stay until the encounter ends. On failure, you take a Critical Injury* (the class talent
    // audit's C5, D-1894): the demons are released on a failure and one Critical Injury is rolled
    // (`onUse.failInjury`, read off this table at the Use by `classFeatureOnUse`: `featureStamp`
    // carries no such key, so a stamped flag never reached the item), and they stay for the
    // encounter (`rules/bound.mjs#bindingFor`).
    "Ritual of Summoning": action({ action: "full", cost: cost("mana", 20), casting: true, dc: 20, uses: once("long"), choice: "greaterDemons", onUse: { failInjury: true } })
  },
  druid: {
    "Shapeshift": action({ action: "half", choice: "forms" }),
    // *On success, a target within 30 feet you can see restores Health equal to
    // twice your tier. On the target's next turn, they restore Health equal to
    // your tier* (02 §7). The second sentence is a TICK the card's Apply lays
    // (D-771): it was never built, so Regrowth healed once.
    // The class talent audit's Tune (D-1895): *spend 2 Mana ... restores Health equal to twice
    // your tier plus your casting modifier* - `castingMod`, the expression grammar's name for
    // the casting class's ability modifier (D-1861), read at the Use's ability scope.
    "Regrowth": action({ action: "action", cost: cost("mana", 2), casting: true, heal: "2*tier+castingMod", tick: { kind: "heal", amount: "tier", rounds: 1 } }),
    // *Two attacks each time you Attack, while in a Shapeshift form* (02 §7).
    // The gate is the shape's KIND (D-769): an Avatar is not a Shapeshift form
    // (D-251), so it does not double a Druid's blow.
    "Extra Attack": passive({ extraAttack: true, extraAttackIn: "shapeshift" }),
    // *As a Reaction when an attack or a spell deals damage to you, spend 3 Mana. Reduce that damage
    // by twice your tier, and you have 1 more Armor Point at every location until the start of your
    // next turn* (D-2565): a row on the incoming card, asked at the damage door (D-777's shape), paid
    // in Ferocity in a form through `casting.mjs#manaPrice` (`featurePayment`). Pressed from the incoming card's row
    // (`effects/druid-card-rows.mjs#showOakskin`, `data-reaction-owner`) through this Use, which `judgeDruidUse` refuses
    // in words without the card; the mark and the Armor Point effect are `landDruidUse`'s (0.20.0).
    "Oakskin": action({ action: "reaction", cost: cost("mana", 3), onUse: { druid: { kind: "oakskin" } } }),
    // *... take 6 Nature damage and are Slowed until the start of your next
    // turn* (02 §7). The Slowed was never built (found beside Typhoon, D-771):
    // a button per target on the card, ending as the DRUID's next turn starts.
    // **THE CLASS TALENT AUDIT** (C10, D-1895): *every creature in a 20-foot radius within 60
    // feet makes a Reflex Resilience Test against your Spell DC. On a failure it takes Nature
    // damage equal to twice your tier and is Slowed until the start of your next turn; on a
    // success it takes half of that, rounded down* - the card's Resist (`resist`), the half on a
    // pass (`halfOnPass`, the D-789 door), and the Slowed laid by the failure alone (`onFail`).
    "Hurricane": action({
      // 8 Mana at level 14 since the class adjustment pass (D-2228).
      action: "action", cost: cost("mana", 8), casting: true, damage: { amount: "2*tier", type: "nature", half: true }, area: "A 20 ft radius within 60 ft",
      resist: "reflex",
      inflicts: [{ condition: "slowed", value: null, until: "casterTurnStart", onFail: true }]
    }),
    "Dreamwalk": passive(),
    // *On success, any number of targets within a 20-foot area are **Entangled** until
    // each spends an action and passes a Reflex Resilience Test against your Spell DC*
    // (02 §7). The Reflex Test is the ESCAPE, not a Resist: the row carried `resist:
    // "reflex"`, so the card offered a Test at the cast that governed nothing, and no
    // Entangled to lay (found beside the Legacy branches' B6 fix). The Entangled is a
    // button per target the caster chose, Hurricane's shape (D-771), carrying its
    // escape on the action at the Spell DC (door 19's record), which the creature's own
    // turn prompts (`AzerothCombat#_escapePrompts`).
    // **THE CLASS TALENT AUDIT** (C10, D-1895): *each creature you choose in a 20-foot radius
    // within 60 feet makes a Reflex Resilience Test against your Spell DC. On a failure it is
    // Entangled until it spends an action and passes the Test again* - a Resist at the cast
    // now (`resist`), the Entangled laid by its failure (`onFail`), carrying the escape.
    "Entangling Roots": action({
      // 6 Mana at level 9 since the class adjustment pass (D-2228).
      action: "action", cost: cost("mana", 6), casting: true, area: "A 20 ft radius within 60 ft", resist: "reflex",
      inflicts: [{ condition: "entangled", value: null, until: null, onFail: true, escape: { on: "action", resilience: "reflex", dc: "spellDc" } }]
    }),
    // *Once per Long Rest, you and every ally resting with you take a Short Rest's recovery in
    // ten minutes* (the class talent audit's C7, D-1895): a Use (`onUse.partyRest`) that rests
    // the druid through the rest window's own door and offers each ally the same, on a card;
    // who rests with the druid is the table's (D2 §12).
    "Hibernate": action({ action: null, uses: once("long"), onUse: { partyRest: "short" } }),
    // *Once per Long Rest, as an action, spend 10 Mana and make a Casting Test against DC 20. On a
    // success, one ally within 30 feet who died within the last minute returns to life at 1 Health,
    // keeping its Critical Injuries* (D-2565): the ally targeted is judged before anything is paid
    // (`effects/druid-rework.mjs#judgeDruidUse`: one creature, an ally, dead, within the last minute of world time, within
    // 30 feet), the DC 20 Casting Test is the Use's own with its Spell Lock window, and the return is written on the
    // Test's success, on the GM's client where this one does not own the ally (0.20.0).
    "Second Spring": action({ action: "action", cost: cost("mana", 10), casting: true, dc: 20, uses: once("long"), onUse: { druid: { kind: "secondSpring", aims: true } } }),
    "Avatar of the Wild": action({ action: "full", cost: cost("mana", 15), choice: "avatar" })
  },
  // **THE CHROMATIC CHAMPION** (02 §7, *Features by level*; stage 2B of the plan). Every
  // number is `rules/chromatic-features.mjs`'s, held to the pack's own text by
  // `chromatic-features.test.mjs`. A feature's `onUse` is read by `useFeature` and by
  // the sheet's `featureAims` exactly as a talent's grant's is (`classFeatureOnUse`).
  "chromatic-champion": {
    // *While you wear Mail or Plate, its Encumbering trait costs you no Speed and
    // imposes no Bane on your Stealth Tests*: read by `CharacterData` off the feature
    // held (`chromatic-features.mjs#scalesWaive`), never a Use.
    "Scales": passive({ note: "AZEROTH.Feature.Note.Scales" }),
    // *Your race is the Chromatic Outcast ... you never take a second class*: the guise
    // and the creation-only refusal are stage 1B's (`rules/guise.mjs`,
    // `rules/multiclass.mjs`), so the feature itself does nothing a sheet can press.
    "Chromatic Blood": passive({ note: "AZEROTH.Feature.Note.ChromaticBlood" }),
    // *You pay for maneuvers in Energy rather than Momentum, at the same price*: the
    // pool every universal maneuver, the called shot and a Parry are paid from
    // (`rules/maneuver-pool.mjs`), stamped as `maneuverPool` on the feature item.
    "Draconic Discipline": passive({ maneuverPool: "energy" }),
    // A cone from the Champion's token, aimed before anything is paid, gathering every
    // creature in it (`who`); the school asked where the branches tie and the area
    // where Great Breath gives two (`onUse.breath`).
    "Breath": action({
      action: "half", cost: cost("energy", BREATH.energy), resist: BREATH.resist, who: "creature", area: BREATH.area,
      damage: { amount: BREATH.damage, type: null, half: true }, onUse: { breath: "branch" }
    }),
    // *Once per Short Rest, as a Half-Action, gain Ward 1 against Fire, Frost and Nature
    // for 10 minutes, added to any Ward you already hold*: a laid `final` add on the
    // Champion (`onUse.hardenScales`).
    "Hardened Scales": action({ action: "half", uses: once("short"), onUse: { hardenScales: true } }),
    // *Each creature of your choice within 5 feet of you is pushed 10 feet away, and one
    // that fails a Body Resilience Test against your Spell DC is also knocked Prone*.
    "Wing Buffet": action({
      action: "half", cost: cost("energy", WING_BUFFET.energy), resist: WING_BUFFET.resist,
      inflicts: [{ condition: WING_BUFFET.condition, value: null, until: null, onFail: true }],
      onUse: { push: { feet: WING_BUFFET.push, from: "user" }, within: WING_BUFFET.within }
    }),
    // *Spend 3 Energy and a Half-Action, or your Reaction on another creature's turn, to
    // leap up to 20 feet ... ends Entangled on you, and your next attack before the end
    // of your next turn gains a Boon*: `rungs` gives the Reaction, `offTurn` keeps it to
    // another creature's turn, `step` is the leap through the one step door (a space you
    // can see, picked before anything is paid, then a displacement: no Move, no
    // Opportunity Attack, no Difficult ground - `effects/steps.mjs`), `frees` the
    // Entangled, `nextAttack` the Boon.
    "Draconic Leap": action({
      action: "half", rungs: ["reaction"], cost: cost("energy", DRACONIC_LEAP.energy),
      onUse: {
        step: { feet: DRACONIC_LEAP.feet, sight: "see" }, offTurn: "reaction", frees: [...DRACONIC_LEAP.frees],
        nextAttack: { boons: DRACONIC_LEAP.boons, lasts: "nextTurn" }
      }
    }),
    // *Once per encounter, as a Half-Action, each creature of your choice within 10 feet
    // of you makes a Spirit Resilience Test against your Spell DC. On a failure it is
    // Frightened of you until the end of its next turn*.
    "Dread Presence": action({
      action: "half", uses: once("encounter"), resist: DREAD_PRESENCE.resist,
      inflicts: [{ condition: DREAD_PRESENCE.condition, value: null, until: "endOfNextTurn", onFail: true }],
      onUse: { aims: true, within: DREAD_PRESENCE.within }
    }),
    // *Your Breath may fill a cone 30 feet long or a line 60 feet long, chosen as you
    // breathe*: the cone laid on Breath's stamp (its chip), and the line offered beside
    // it by `chromatic-features.mjs#breathAreas`.
    "Great Breath": passive({ modifies: mod("Breath", { area: GREAT_BREATH.areas[0] }) }),
    // *Ward 1 against your Breath's school, chosen after each Long Rest where a tie
    // leaves it open*: derived on the character (`flightSchool`), and the Use names the
    // school where the branches tie - once a Long Rest, as Blessed Plate's is.
    "Scales of the Flight": action({ action: null, uses: once("long"), choice: "flightSchools" }),
    // *Once per Long Rest, as a Half-Action and for no Energy, breathe in a cone 60 feet
    // long, in a school you choose from the seven in 07-MAGIC ... twice your Breath's
    // damage*.
    "Chromatic Breath": action({
      action: "half", uses: once("long"), resist: CHROMATIC_BREATH.resist, who: "creature", area: CHROMATIC_BREATH.area,
      damage: { amount: CHROMATIC_BREATH.damage, type: null, half: true }, onUse: { breath: "any" }
    })
  },
  // **THE CHRONOMANCER** (02 §7, *Features by level*; stage 2b). Every number is
  // `rules/chronomancer.mjs#CHRONO_FEATURES`', held to the pack's text by
  // `chronomancer-features.test.mjs`; each `onUse` is read by `workflows.mjs#judgeChronoUse`.
  chronomancer: {
    // *Your Proficiency Bonus is doubled on Spirit Resilience Tests*: a second Proficiency row
    // where the Resilience Test's rows are built (`workflows.mjs#resilienceModifiers`).
    "Timeless Mind": passive({ note: "AZEROTH.Feature.Note.TimelessMind" }),
    // *As a Reaction, spend 2 Mana. A creature you can see within 30 feet that has just made an
    // Attack Test, a Casting Test or a Resilience Test rolls it again and takes the second
    // result*: asked IN the Test, at the after-the-die seam (`effects/chrono-timeline.mjs`).
    "Another Timeline": action({ action: "reaction", cost: cost("mana", CHRONO_FEATURES.anotherTimeline.mana), onUse: { askedInTest: true } }),
    // *Once per encounter, as a Half-Action, spend 4 Mana. One ally other than you within 30
    // feet gains a Half-Action on its next turn*: Hasten's and Bloodlust's one write.
    "Slipstream": action({ action: "half", cost: cost("mana", CHRONO_FEATURES.slipstream.mana), uses: once("encounter"), onUse: { slipstream: true } }),
    // *As an action, spend 6 Mana and mark the space you stand in. For 10 minutes, as a
    // Reaction, you may return ...*: a Use with a mark standing is the return.
    "Recall": action({ action: "action", cost: cost("mana", CHRONO_FEATURES.recall.mana), uses: { max: RECALL_USES, per: "short" }, onUse: { recall: true } }),
    // *As a Half-Action, spend 6 Mana. Gain Sand equal to your tier*: the Use's own gain, into
    // the Sand pool the Hourglass caps (*"no hourglass no sand"*).
    "Turn the Glass": action({ action: "half", cost: cost("mana", CHRONO_FEATURES.turnTheGlass.mana), onUse: { gain: { pool: "sand", amount: "tier" } } }),
    // *As an action, spend 8 Mana. One creature within 30 feet is held out of time until the
    // end of its next turn: a willing creature, or one that fails a Spirit Resilience Test
    // against your Spell DC*.
    "Suspend": action({ action: "action", cost: cost("mana", CHRONO_FEATURES.suspend.mana), resist: "spirit", onUse: { suspend: true } }),
    // *As a Half-Action, spend 12 Mana. The damage and healing of the next spell of tier 3 or
    // lower you cast this turn land again ...*.
    "Recurrence": action({ action: "half", cost: cost("mana", CHRONO_FEATURES.recurrence.mana), onUse: { recurrence: true } }),
    // *As a Half-Action, spend 20 Mana. For your next three turns you gain Half-Actions that
    // stack ... While it lasts, you may spend 2 Sand to give a creature within 30 feet a
    // Half-Action on its next turn*: a Use while it runs is the gift.
    "Master of Hours": action({ action: "half", cost: cost("mana", CHRONO_FEATURES.masterOfHours.mana), onUse: { masterOfHours: true } })
  },
  // **THE DEATH KNIGHT** (02 §7; the plan's Phase 4 doors 1 to 8, run F2). A rune price is
  // `cost("runes", n)`, judged by kind and spent through the one rune door
  // (`documents/runes.mjs#spendRunesOn`, which gives each rune its Runic Power); a row's
  // `onUse.runes.kind` names a Blood or a Frost price. Death Strike and Plague ride the attack's
  // own dialog (`rules/death-knight.mjs#FEATURE_RIDERS`, D-770's door), so their rows here are
  // passives. Unholy Presence, the Deathcharger, Army of the Dead and March of the Damned are
  // doors 9 to 13, run F3's: their rows say what 02 prints and carry no Use until their doors.
  "death-knight": {
    // *When you finish a Long Rest, inscribe a Blood rune or a Frost rune in each rune slot of the
    // weapons you wield, in any ratio*: the Use asks the window, the grips and the ratios
    // (`effects/death-knight.mjs#useInscription`) and spends nothing.
    "Inscribed Runeweapon": action({ action: null, onUse: { inscribe: true }, note: "AZEROTH.Feature.Note.InscribedRuneweapon" }),
    // The undead package (`rules/undead.mjs`, D-946): every line of it is derived.
    "Risen Knight": passive(),
    // *You know Death Coil. It does not count against your spells known.*
    "Unholy Lore": passive({ note: "AZEROTH.Feature.Note.UnholyLore" }),
    // *As part of an Attack, spend any type of rune*: a line on the attack's dialog.
    "Death Strike": passive({ note: "AZEROTH.Feature.Note.DeathStrike" }),
    // *As a Half-Action, spend any type of rune. Choose one creature you can see within 30 feet.
    // The target makes a Body Resilience Test against your Spell DC. On a failure you pull it
    // into an unoccupied space within your reach.* The pull rides the card (`deathGripForced`).
    "Death Grip": action({ action: "half", cost: cost("runes", 1), resist: "body", onUse: { deathGrip: true, runes: { kind: "any" } } }),
    "Extra Attack": passive({ extraAttack: true }),
    // *Each maneuver costs you 1 Runic Power, whatever its listed price*
    // (`rules/death-knight.mjs#maneuverPriceOf`, read by `maneuverCost` and `momentumPayer`).
    "Runic Discipline": passive({ maneuverPrice: RUNIC_DISCIPLINE.price, note: "AZEROTH.Feature.Note.RunicDiscipline" }),
    // *When your attack hits, you may spend any type of rune*: two lines on the attack's dialog.
    "Plague": passive({ note: "AZEROTH.Feature.Note.Plague" }),
    // *As a Half-Action, spend 3 Runic Power. The ground within 10 feet of you is desecrated for
    // 10 minutes* (D-938): the ground placed once it is paid for (`placeDesecration`).
    "Desecration": action({ action: "half", cost: cost("runicPower", DESECRATION.cost), onUse: { desecration: true } }),
    // *As a Half-Action, spend 8 Runic Power. You take up your presence until you end it, you drop
    // to 0 Health or you finish a Long Rest. It is not a Sustain.* A laid effect on the knight
    // (`effects/death-knight-necromancy.mjs`, door 10): its aura - +10 feet Speed, an undead
    // ally's Health at its turn - through the aura door's own source (`presenceAuraSources`), its
    // Frightened refused, and Feeds on Blows at the damage door. A Use while it stands ends it.
    "Unholy Presence": action({ action: "half", cost: cost("runicPower", UNHOLY_PRESENCE.cost), onUse: { unholyPresence: true }, auraReason: "the knight's own laid presence holds the aura up (`rules/death-knight.mjs#presenceAuraSources`, read by `effects/auras.mjs#auraSourcesOf`), so the feature item stamps none" }),
    // *Over a Long Rest, choose a mount you own and make it undead or spectral*: the one mount
    // door (door 9), which asks the mount and the kind through the one chooser and spends nothing.
    "Deathcharger": action({ action: null, onUse: { mountWork: true } }),
    // *Once per Long Rest, as an action, spend 6 Runic Power. Up to six corpses within 60 feet of
    // you rise as Risen Skeletons* (door 11): the raise door's called set (`rules/raise.mjs
    // #RAISES["army-of-the-dead"]`), the corpses chosen before anything is paid.
    "Army of the Dead": action({ action: "action", cost: cost("runicPower", 6), uses: once("long"), onUse: { armyOfTheDead: true } }),
    // *As an action, spend 5 Runic Power* (door 12): a laid effect on the knight for 1 minute, its
    // two radii through the aura door (`presenceAuraSources`).
    "March of the Damned": action({ action: "action", cost: cost("runicPower", MARCH_OF_THE_DAMNED.cost), onUse: { marchOfTheDamned: true }, auraReason: "the knight's own laid march holds its two radii up (`rules/death-knight.mjs#presenceAuraSources`, read by `effects/auras.mjs#auraSourcesOf`), so the feature item stamps none" })
  },
  // **THE NECROMANCER** (02 §7; the Necromancer plan's Phase 4 door 3 and doors 5 to 11). The laws
  // are `rules/horde.mjs`, `rules/necromancer-features.mjs`, `rules/essence.mjs`, `rules/grafts.mjs`
  // and `rules/undead.mjs`; the doors `effects/necromancer-horde.mjs` and `effects/grave-guard.mjs`.
  // A row whose Use is OFFERED elsewhere (Claim the Fallen on a death, Grave Guard in the blow,
  // Unending Dead on a fall) refuses its sheet press in words before anything is paid, as Another
  // Timeline's does (`judgeNecroUse`).
  necromancer: {
    // *Your horde has a number of places equal to 2 plus your Intelligence modifier ...*: the places,
    // the collapse chooser and the shared turn are the raise door's and `AzerothCombatant#_turnFacts`'.
    // The Use is the Empowered line: *As a Half-Action, spend 1 Essence. Each creature in your horde
    // takes two Half-Actions on its next turn*.
    "Command the Dead": action({ action: "half", cost: cost("essence", COMMAND_SURGE.essence), onUse: { hordeSurge: true }, note: "AZEROTH.Feature.Note.CommandTheDead" }),
    // *You know Raise Dead and Animate Corpse. They do not count against your spells known*: the
    // feature sync embeds both (`rules/death-knight.mjs#FEATURE_SPELLS`), as Unholy Lore's Death Coil.
    "Grave Calling": passive({ note: "AZEROTH.Feature.Note.GraveCalling" }),
    // *When one of your spells raises a creature, it gains temporary Health equal to your
    // Intelligence modifier*: granted by the raise door on the linked actor (`grantTemporaryHealth`).
    "Deathly Vigor": passive({ note: "AZEROTH.Feature.Note.DeathlyVigor" }),
    // *... you may use your Reaction to cast Raise Dead or Animate Corpse on its corpse*: offered on
    // the death watch's living death as a card row (D-779).
    "Claim the Fallen": action({ action: "reaction", onUse: { offered: "claimTheFallen" } }),
    // *When a blow would damage you, you may use your Reaction to choose one of your raised dead
    // within 10 feet of you*: asked IN the blow at the one damage door (`effects/grave-guard.mjs`).
    "Grave Guard": action({ action: "reaction", onUse: { offered: "graveGuard" } }),
    // *Once per encounter, as a Half-Action, choose one of your raised dead within 30 feet of you. It
    // collapses. You regain Mana equal to its current Health, up to three times your tier*.
    "Dark Ritual": action({ action: "half", uses: once("encounter"), onUse: { darkRitual: true } }),
    // *... you may spend 1 Essence. It stands again with half its Health*: offered on the death
    // watch's raised-dead event.
    "Unending Dead": action({ action: null, cost: cost("essence", 1), onUse: { offered: "unendingDead" } }),
    // *You are undead ...*: the undead package and Ward 3 (Frost) and (Shadow) are DERIVED
    // (`rules/undead.mjs#undeadStanding`, `necromancer-features.mjs#addLichWard`). The Use binds the
    // phylactery while a Long Rest's window stands (*When you finish a Long Rest, you may bind
    // yourself to a phylactery you carry*); its return is the GM's card.
    "Lichdom": action({ action: null, onUse: { phylactery: true } })
  },
  // **THE SOVEREIGN** (02 §7; the San'layn and Sovereign plan's B.8 and Phase 5). Every number is
  // `rules/sovereign-talents.mjs`', held to the pack's text by `sovereign-talents.test.mjs`; each `onUse.sov`
  // is judged by `effects/sovereign-features.mjs#judgeSovereignUse` and landed by `landSovereignUse`. The
  // feeding, the prey and the Tribute writer are CORE's doors (`effects/sovereign-core.mjs`), the claws WEAPON's.
  sovereign: {
    // *Once on each of your turns, mark one creature you can see within 60 feet as your prey*: CORE's mark,
    // whose turn's once is the round's record. No action is named, so none is spent (R19).
    "Hunt Mortal": action({ action: null, onUse: { sov: { mark: true } } }),
    // *You have the Sovereign's Claws ...*: WEAPON's grant, Equip toggle and claw-hit door.
    "Blood-Forged Claws": passive({ note: "AZEROTH.Feature.Note.BloodForgedClaws" }),
    // *In a fight, feeding is a Half-Action ...*: CORE's feeding door spends its own Half-Action in a fight,
    // so the row names none and the Use hands straight across (`feedWithDialog`).
    "The Blood Royal": action({ action: null, onUse: { sov: { feed: true } } }),
    // *Once per encounter, as a Half-Action, spend any amount of Tribute*: the amount asked by the one chooser.
    "Prim and Proper": action({ action: "half", uses: once("encounter"), onUse: { sov: { prim: true } } }),
    // *Once a turn, when your spell or attack damages your prey, you may spend 2 Tribute*: an offer card on the
    // blow (`offerRoyalDue`), never a Use.
    "Royal Due": passive({ note: "AZEROTH.Feature.Note.RoyalDue" }),
    // *You know the direction and rough distance to your prey ...*: the Use says it; the Tribute and the free
    // mark on the prey's death are CORE's death-watch listener.
    "Unending Pursuit": action({ action: null, onUse: { sov: { pursuit: true } } }),
    // *Once per encounter, as a Half-Action, spend 2 Tribute. Each enemy Humanoid within 60 feet ...*
    "Look Upon Me": action({ action: "half", cost: cost("tribute", 2), uses: once("encounter"), resist: "spirit", onUse: { sov: { look: true } } }),
    // *As a Half-Action, spend 10 Vitae ... Spirit Resilience Test ... Blood Prison is a blood curse.*
    "Blood Prison": action({ action: "half", cost: cost("vitae", 10), resist: "spirit", onUse: { sov: { prison: true } } }),
    // *While your prey is within 60 feet of you ...*: the damage door's attacker-keyed step and the cast
    // dialog's automatic Bane line, both read off the feature held.
    "Withering Contempt": passive({ note: "AZEROTH.Feature.Note.WitheringContempt" }),
    // *Once per Long Rest, as a Half-Action, spend 25 Vitae. For 1 minute ...*
    "Crowned in Blood": action({ action: "half", cost: cost("vitae", 25), uses: once("long"), onUse: { sov: { crowned: true } } })
  },
  // **THE DEMON HUNTER** (02 §7; the Demon Hunter plan's Phase 4a, D-1520). Every number is
  // `rules/demon-hunter-features.mjs`', held to 02 by `demon-hunter-features.test.mjs`; each `onUse.dh` is
  // judged by `effects/demon-hunter-features.mjs#judgeDemonHunterUse` before anything is paid and landed by
  // `landDemonHunterUse` once it is (D-768). Fel Lash and Mana Rend are LINES on the attack's dialog
  // (`demon-hunter-features.mjs#DH_FEATURE_RIDERS`, D-770), Fel Surge a line on the cast's, Devour Soul an
  // offer the death watch posts, and the passives are read where their numbers are made.
  "demon-hunter": {
    // *You cannot be Blinded. Within 30 feet, plus 10 feet for each 5 Fel ...*: the refused condition and the
    // token's sight, DERIVED (`dhDerived`, `effects/demon-hunter-features.mjs#syncSpectralSight`).
    "Spectral Sight": passive({ note: "AZEROTH.Feature.Note.SpectralSight" }),
    // *extra damage equal to your tier against a demon ...*: the attack door's on-hit (`demonHunterOnHit`).
    "Bane of the Legion": passive({ note: "AZEROTH.Feature.Note.BaneOfTheLegion" }),
    // *Once each turn, gain 1 Hatred and choose one*: no action named, so none is spent; the chooser and the
    // turn's mark are the door's. The fifth choice is a line on a Body or Reflex Resilience Test's dialog.
    "Beyond Limits": action({ action: null, onUse: { dh: { limits: true } } }),
    // *As part of a weapon attack, spend 2 Hatred*: a line on the attack's dialog.
    "Fel Lash": passive({ note: "AZEROTH.Feature.Note.FelLash" }),
    // *As a Reaction, at any moment on any creature's turn, spend 2 Energy. Leap ...*: the step door's
    // displacement (`effects/steps.mjs#stepTo`), which meters no foot and provokes nothing.
    "Hunter's Leap": action({ action: "reaction", cost: cost("energy", HUNTERS_LEAP.energy), onUse: { dh: { leap: true } } }),
    // *When you cast a spell whose Action is a Half-Action or an Action, you may spend Hatred*: the cast's line.
    "Fel Surge": passive({ note: "AZEROTH.Feature.Note.FelSurge" }),
    "Extra Attack": passive({ extraAttack: true }),
    // *Your Speed rises by 5 feet for each tier you have reached*: a Speed part (`dhDerived`).
    "Hunter's Stride": passive({ note: "AZEROTH.Feature.Note.HuntersStride" }),
    // *As part of a weapon attack, spend 3 Energy*: a line on the attack's dialog.
    "Mana Rend": passive({ note: "AZEROTH.Feature.Note.ManaRend" }),
    // *As a Reaction, when a creature you damaged this round drops to 0 Health ...*: offered on the death watch.
    "Devour Soul": action({ action: "reaction", onUse: { dh: { offered: true } } }),
    // *leave 3 Hatred out of the count*: read by the rest door (`hatred.mjs#restModifiersOf`).
    "Warding Tattoos": passive({ note: "AZEROTH.Feature.Note.WardingTattoos" }),
    // *As a Half-Action, spend all your Hatred, at least 1*: the `unleashed` shape for 1 round a Hatred spent.
    "Demon Unleashed": action({ action: "half", cost: { pool: "hatred", amount: 0, all: true }, onUse: { dh: { unleash: true } } }),
    // *Once per Long Rest, as a Half-Action, ... for 1 minute* (D-752's count); a Use while it stands ends it.
    "I Have Prepared": action({ action: "half", uses: once("long"), onUse: { dh: { prepared: true } } })
  },
  // **THE WITCH HUNTER** (02 §7; the Witch Hunter plan's wave 2a). Extra Attack is the existing door; Field Brews and
  // the Tome are 2a-A's brewing doors (`onUse.whBrew`), every other Use is 2a-B's (`onUse.wh`, judged and landed by
  // `effects/witch-hunter-features.mjs`). The pending list that named the rows still to come is gone.
  "witch-hunter": {
    // *When you finish a Short or Long Rest, you may brew doses ...*: the Use opens the Prepare window while the
    // rest's brewing stands open (`effects/witch-hunter-brews.mjs#openPrepare`, `rules/brewing.mjs#brewPlan`).
    // Nothing is paid; the Boon on Body Resilience Tests against poison and disease is a reminder below.
    "Field Brews": action({ action: null, onUse: { whBrew: "prepare" } }),
    // *... when you finish a Long Rest after a fight in which you damaged a creature of a type you do not know:
    // make an **Investigation** Test, a Hard Test at your tier, once per Long Rest*: the Use is that Test
    // (`effects/witch-hunter-tome.mjs#learnTypeWithDialog`, `rules/tome.mjs#learnRefusal`). The weapon numbers
    // are the attack door's (`witchHunterBlow`); the Boon on Tests to track is a reminder below.
    // *once per Long Rest*: the row's use, struck by the Test (`learnTypeWithDialog`); the gate itself is the Tome's
    // own record (`witch-hunter-standing.mjs#learnJudgement`), so a Field Notes Short Rest reads the same count.
    "Tome of Silver and Ash": action({ action: null, uses: once("long"), onUse: { whBrew: "learn" } }),
    // *When you finish a Short or Long Rest, choose types you know ...*: chosen in the Prepare window; the numbers
    // are the attack door's and the Resist roll's (`witchHunterBlow`, `studiedResistBoon`).
    "Studied": passive({ note: "AZEROTH.Feature.Note.Studied" }),
    // **THE SIGNS** (wave 2a-B; D-2071 to D-2074): *Using a Sign is a Half-Action and costs the Energy its row names*.
    // The Sign, its Empowered line and its price are asked by the Use (`effects/witch-hunter-signs.mjs#judgeSign`,
    // `rules/witch-hunter-features.mjs#signCost`), so the row names no price of its own; the Energy is paid once the
    // budget is (`landSign`). `aims` hands the Rowan and Lull Signs the creatures targeted (`featureAims`); a cone
    // gathers its own.
    "Signs": action({ action: "half", onUse: { wh: { sign: true, aims: true } } }),
    // *Spend 10 minutes ... then make an **Investigation** Test, a Standard Test at your tier*: its own door, out of a
    // fight, the GM's call on what the scene reveals and the GM-only Learn the type (`readTheTrail`). Nothing is paid.
    "Read the Trail": action({ action: null, onUse: { wh: { trail: true } } }),
    // *As a Half-Action, spend 3 Tempo and choose a creature of a **Studied** type that you can see within 30 feet*:
    // judged whole before the budget (`exposeWeakness`, the Immune refusal in words) and laid as `laid-vulnerable.mjs`'
    // flag to the end of the hunter's next turn (`effects/witch-hunter-features.mjs#exposeHere`).
    "Expose Weakness": action({ action: EXPOSE_WEAKNESS_RULE.action, cost: cost(EXPOSE_WEAKNESS_RULE.pool, EXPOSE_WEAKNESS_RULE.cost), onUse: { wh: { expose: true, aims: true } } }),
    "Extra Attack": passive({ extraAttack: true }),
    // *While you wear your witch hunter's medallion in your Neck slot ...*: the cast watcher on the active GM's client
    // whispers the direction and school with the Warning's button (`medallionWatch`); the Use is the Half-Action pulse.
    "Medallion": action({ action: MEDALLION_RULE.pulse.action, onUse: { wh: { pulse: true } }, note: "AZEROTH.Feature.Note.Medallion" }),
    "Ash Sign": action({ action: "half", onUse: { wh: { sign: true, aims: true } } }),
    // *While you wield a weapon in two hands, as a Half-Action, spend 3 Tempo. Make one attack against every enemy within
    // your reach*: the card's own Attack, one press a creature (`attacks: "each"`, D-773's allowance), counted on the
    // turn's Attacks (R6, `isAttack`), each press `budget: "none"` so **Extra Attack** adds no roll, its hits building no
    // Tempo (the card's `noMomentum`). The two hands are `wields`, judged with the Use's other refusals.
    "Whirling Steel": action({
      action: WHIRLING_STEEL_RULE.action, cost: cost(WHIRLING_STEEL_RULE.pool, WHIRLING_STEEL_RULE.cost), attack: true, attacks: WHIRLING_STEEL_RULE.attacks,
      onUse: { wields: [WHIRLING_STEEL_RULE.wields], wh: { whirl: true } }
    }),
    "Lull Sign": action({ action: "half", onUse: { wh: { sign: true, aims: true } } }),
    // *When you brew with **Field Brews**, one dose may be a **Decoction** ...*: the Prepare window's Decoction row,
    // offered for a type known and defeated since the last Long Rest (`witch-hunter-standing.mjs#prepareView`).
    "Decoctions": passive({ note: "AZEROTH.Feature.Note.Decoctions" }),
    // *you may spend 2 more Energy to empower it*: the Empowered line on each Sign's chooser (`judgeSign`).
    "Greater Signs": passive({ note: "AZEROTH.Feature.Note.GreaterSigns" }),
    // *Once per Long Rest, as a Half-Action, for 1 minute*: the carrier `capFor`, `studiedTypes` and `signCost` read
    // (`effects/witch-hunter-features.mjs#startLastHunt`), the Tempo clipped when it ends.
    "The Last Hunt": action({ action: THE_LAST_HUNT_RULE.action, uses: once(THE_LAST_HUNT_RULE.per), onUse: { wh: { lastHunt: true } } })
  },
  // **THE SPELLBREAKER, THE SOULWARDEN AND THE VOIDCALLER** (02 §7; the three-classes plan). Registered empty by the
  // groundwork phase so the class identifiers resolve; each class's feature phase writes its rows, and the census
  // above (`class-features.test.mjs`) names every feature the pack holds and this table still lacks.
  // **THE SPELLBREAKER** (02 §7; the three-classes plan, agent SB-A). Every number is `rules/spellbreaker-features.mjs`',
  // held to the pack's text by `spellbreaker-features.test.mjs`; each `onUse.sb` is judged by `effects/spellbreaker-features.mjs
  // #judgeSpellbreakerUse` before anything is paid and landed by `landSpellbreakerUse` once it is (D-768).
  spellbreaker: {
    // *Once each turn, when your weapon attack hits a creature that has cast a spell since the start of its last turn ...*:
    // the attack door's on-hit (`spellbreakerOnHit`), off the ONE cast record (`recordCastFromCard`).
    "Feedback Strike": passive({ note: "AZEROTH.Feature.Note.FeedbackStrike" }),
    // *When an enemy's spell would affect you, you may use your Reaction and spend 2 Mana ...*: a row on the spell's card
    // for each Spellbreaker it names (`data-reaction-owner`, D-779), never a Use from the sheet.
    "Arcane Siphon": passive({ note: "AZEROTH.Feature.Note.ArcaneSiphon" }),
    // *When your weapon attack hits, you may spend Spellcharge of one school, up to your tier*: a line on the attack's
    // dialog, paid on the hit through the one chooser (`SB_FEATURE_RIDERS`, D-770).
    "Spellstrike": passive({ note: "AZEROTH.Feature.Note.Spellstrike" }),
    // *As a Half-Action, spend 2 Mana and choose an effect that a spell laid ...*: the effect chosen through the one chooser.
    "Transference": action({ action: "half", cost: cost("mana", 2), onUse: { sb: { transference: true, aims: true } } }),
    "Extra Attack": passive({ extraAttack: true }),
    // *As an action, spend 6 Mana and choose a creature ... Spirit Resilience Test against your Spell DC*.
    "Control Magic": action({ action: "action", cost: cost("mana", 6), resist: "spirit", onUse: { sb: { control: true, aims: true } } }),
    // *As a Reaction ... make one weapon attack against it ... half your Intelligence modifier, at least 1* a Short Rest:
    // Pummel's shape (06 §6), a mark laid on the creature its next Casting Test reads.
    "Interrupting Strike": action({ action: "reaction", uses: { max: "max(floor(int/2),1)", per: "short" }, onUse: { sb: { interrupt: true, aims: true } } }),
    // *When Arcane Siphon succeeds against a spell whose only target is you*: a row on the Siphon's own answer.
    "Reroute the Weave": passive({ note: "AZEROTH.Feature.Note.RerouteTheWeave" }),
    // *As a Half-Action, spend 12 Mana. Each enemy within 20 feet of you that holds Power ...*
    "Feedback Surge": action({ action: "half", cost: cost("mana", 12), resist: "spirit", onUse: { sb: { surge: true } } }),
    // *Once per Short Rest, as a Half-Action, spend 15 Mana. For 10 minutes ...*: the carrier G's `spellImmunityStands` reads.
    "Spell Immunity": action({ action: "half", cost: cost("mana", 15), uses: once("short"), onUse: { sb: { immunity: true } } })
  },
  // **THE SOULWARDEN** (02 §7; the three-classes plan, agent SW-A). Every number is `rules/soulwarden-features.mjs`',
  // held to the pack's text by `soulwarden-features.test.mjs`; each `onUse.sw` is judged by `effects/soulwarden-features.mjs
  // #judgeSoulwardenUse` before anything is paid and landed by `landSoulwardenUse` once it is (D-768). The two Reactions and
  // the lifetime save are asked where their trigger happens, so their rows draw no Use.
  soulwarden: {
    // *Once a turn, using no action, name a creature you can see as your **Worthy Foe***: the creature targeted (`aims`),
    // the turn's mark and the flag (`judgeFoe`, `landFoe`); the death watch and the fight's end clear it.
    "Worthy Foe": action({ action: null, onUse: { aims: true, sw: { foe: true } }, note: "AZEROTH.Feature.Note.WorthyFoe" }),
    // *As a Reaction, when an ally you can see within 30 feet of you drops to 0 Health, spend 3 Valor*: asked in the blow
    // that drops the ally (`AzerothActor#_struckBy` -> `soulwardenFall`), never from the sheet.
    "Stay the Fall": passive({ note: "AZEROTH.Feature.Note.StayTheFall" }),
    // *As a Reaction, when your **Worthy Foe** hits an ally within 5 feet of you*: a move row on D-777's door
    // (`effects/blow-doors.mjs#movesOf` -> `takeTheBlowFor`), asked on the incoming blow.
    "Take the Blow": passive({ note: "AZEROTH.Feature.Note.TakeTheBlow" }),
    // *As part of a Move, spend 1 Valor ... up to 60 feet through the air*: the Half-Action IS the Move, the price judged
    // with the space picked (`judgeWings`), the flight a displacement (`landWings`).
    "Eyir's Wings": action({ action: "half", onUse: { sw: { wings: true } } }),
    // *the first weapon attack you make before the end of the turn deals extra Nature damage equal to your tier*: the
    // attack door's on-hit (`soulwardenOnHit`), off the turn's flight.
    "Stormfall": passive({ note: "AZEROTH.Feature.Note.Stormfall" }),
    "Extra Attack": passive({ extraAttack: true }),
    // *As part of a weapon attack against your **Worthy Foe**, spend 2 Valor*: a line on the attack's dialog
    // (`soulwardenRiders`), its Holy on the hit (`soulwardenOnHit`).
    "Judgment of Valor": passive({ note: "AZEROTH.Feature.Note.JudgmentOfValor" }),
    // *Your weapon attacks against your **Worthy Foe** ignore 1 Armor Point and 1 Ward*: the attack door's per-target row
    // (`soulwardenBlow`).
    "Measure of the Worthy": passive({ note: "AZEROTH.Feature.Note.MeasureOfTheWorthy" }),
    // *Once a turn, when you land with **Eyir's Wings**, you may spend 4 Valor*: offered after the flight's card
    // (`afterSoulwardenCard`) and usable from the sheet that turn; the card's damage and Body Resist do the rest.
    "Thunderfall": action({
      action: null, cost: cost(VALOR_POOL, THUNDERFALL_RULE.cost), damage: { amount: "tier", type: THUNDERFALL_RULE.type },
      resist: THUNDERFALL_RULE.resist, inflicts: [{ condition: THUNDERFALL_RULE.condition, value: null, until: null, onFail: true }],
      onUse: { sw: { thunderfall: true } }
    }),
    // *As a Half-Action, spend all your Valor, at least 1*: the carrier (`landChosen`).
    "Eyir's Chosen": action({ action: "half", onUse: { sw: { chosen: true } } }),
    // *Once in your lifetime, when an ally ... takes its third Death Step*: asked at the step (`AzerothActor#takeDeathStep`
    // -> `hallsAtThirdStep`).
    "The Halls Can Wait": passive({ note: "AZEROTH.Feature.Note.TheHallsCanWait" })
  },
  // **THE VOIDCALLER** (02 §7; slice VC-A). Every number is `rules/voidcaller-features.mjs#VOIDCALLER_RULES`; the
  // Uses that name creatures or a point are judged by `effects/voidcaller-features.mjs#judgeVoidcallerUse` before
  // anything is paid and landed by `landVoidcallerUse` once it is (D-768), through `onUse.vc`.
  voidcaller: {
    // *One creature you can see within 30 feet makes a Spirit Resilience Test against your Spell DC. On a failure it
    // is Frightened of you until the end of its next turn*: the card's Resist, its failure landing the Frightened
    // with the Voidcaller's uuid in `laidBy` (`dice/chat.mjs`' `onFailInflicts`). A creature with no mind is refused.
    "Dread Gaze": action({
      action: VOIDCALLER_RULES.dreadGaze.action, cost: cost(VOIDCALLER_RULES.dreadGaze.pool, VOIDCALLER_RULES.dreadGaze.cost), resist: VOIDCALLER_RULES.dreadGaze.resist,
      inflicts: [{ condition: "frightened", until: "targetTurnEnd", onFail: true }], onUse: { vc: { gaze: true, aims: true } }
    }),
    // *When you cast a Shadow spell, you may spend Murmur before you make its Casting Test*: the cast dialog's lines
    // (`unspeakableLines`), judged and paid by `castSpell`.
    "Unspeakable": passive({ note: "AZEROTH.Feature.Note.Unspeakable" }),
    // *Spend 1 minute ... and spend 2 Mana. It makes a Spirit Resilience Test*: the question chosen before the Mana,
    // its answer the GM's (`voidcallerAfterResist`), once a creature between Long Rests.
    "Hear the Dark": action({
      action: null, cost: cost(VOIDCALLER_RULES.hearTheDark.pool, VOIDCALLER_RULES.hearTheDark.cost), resist: VOIDCALLER_RULES.hearTheDark.resist,
      onUse: { vc: { hear: true, aims: true } }
    }),
    // *When a creature ... makes an Attack Test, you may use your Reaction and spend 3 Murmur before it rolls*: the
    // Reaction's Use and the attacker's Test on its card; a failure marks the attacker (`TURNED_FLAG`), whose next
    // Attack Test the attack door turns (`turnedAttackTargets`).
    "The Voices Turn": action({
      action: VOIDCALLER_RULES.voicesTurn.action, cost: cost(VOIDCALLER_RULES.voicesTurn.pool, VOIDCALLER_RULES.voicesTurn.cost), resist: VOIDCALLER_RULES.voicesTurn.resist,
      onUse: { vc: { voices: true, aims: true } }
    }),
    // *When you finish a Long Rest ... lower your Void by any amount up to your tier*: the rest's own offer
    // (`voidcallerLongRest`), and the Void ladder `corruption-effects.mjs#VOIDCALLER_VOID` reads while it is held.
    "Unheard": passive({ note: "AZEROTH.Feature.Note.Unheard" }),
    // *Once a round, when a creature becomes Frightened of you, you may spend 1 Murmur*: the offer the landing posts
    // (`effects/inflict.mjs` -> `dreadSpreadsOffer`).
    "Dread Spreads": passive({ note: "AZEROTH.Feature.Note.DreadSpreads" }),
    // *You cannot be Frightened or Charmed*: `CharacterData`'s `conditionImmunities`.
    "Nothing Left to Fear": passive({ note: "AZEROTH.Feature.Note.NothingLeftToFear" }),
    // *Choose a 40 ft radius you can see within 120 feet. For 1 minute*: the minute's effect on the Voidcaller,
    // centred on the creature targeted, read at each enemy's turn start (`voidcallerTurnStart`).
    "A Thousand Eyes": action({
      action: VOIDCALLER_RULES.thousandEyes.action, cost: cost(VOIDCALLER_RULES.thousandEyes.pool, VOIDCALLER_RULES.thousandEyes.cost),
      onUse: { vc: { eyes: true, aims: true } }
    }),
    // *Choose up to five creatures ... On a failure it is Stunned ... On a success it is Frightened of you*: the
    // card's Resist; the success's Frightened is `voidcallerAfterResist`'s.
    "The Unbearable Truth": action({
      action: VOIDCALLER_RULES.unbearableTruth.action, cost: cost(VOIDCALLER_RULES.unbearableTruth.pool, VOIDCALLER_RULES.unbearableTruth.cost), resist: VOIDCALLER_RULES.unbearableTruth.resist,
      inflicts: [{ condition: "stunned", until: "targetTurnEnd", onFail: true }], onUse: { vc: { truth: true, aims: true } }
    }),
    // *As a Half-Action, spend 15 Mana and gain 1 Void ... For 1 minute, or until you end it as a Half-Action*: the
    // minute's effect (`FACE_FLAG`), its Ward added in `CharacterData`; a Use while it stands ends it, at no Mana.
    "The Face Beneath": action({
      action: VOIDCALLER_RULES.faceBeneath.action, cost: cost(VOIDCALLER_RULES.faceBeneath.pool, VOIDCALLER_RULES.faceBeneath.cost),
      onUse: { vc: { face: true } }
    })
  }
});

/**
 * **WHAT A CLASS FEATURE'S USE DOES BEYOND ITS STAMP** (stage 2B): the row's own
 * `onUse`, in `talent-effects.mjs`' vocabulary, read off this table by the feature's
 * class and name - never stamped, so no schema holds it twice. `useFeature` and the
 * sheet's `featureAims` read it where no talent granted the feature, as they read a
 * granting talent's row. Null for every feature that carries none.
 *
 * @param {string} className  the feature item's `className`, as 02 names the class
 * @param {string} name       the feature's name
 * @returns {object|null}
 */
export function classFeatureOnUse(className = "", name = "") {
  const key = String(className ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  const o = CLASS_FEATURES[key]?.[name]?.onUse ?? null;
  return o && typeof o === "object" ? o : null;
}

/**
 * The eleven racial traits (02 SS5), reviewed one by one as the class
 * features were (D-612, D-620). Keyed by the race's identifier; the test
 * holds each name against the pack. A trait is free and always on: a
 * passive where it changes nothing the sheet can do, an action where the
 * book spends one. Blood Fury's Momentum is `gain`, paid into the primary
 * class's pool on use - or, where the character holds no Momentum pool at
 * all, the fury `rules/blood-fury.mjs` lays instead (the lead, D-798);
 * Regeneration and Underfoot stay text, as Bleeding's tick does.
 */
export const RACE_TRAITS = Object.freeze({
  // Adaptable names one skill at creation, always a cheap skill whatever the profession (02 SS5, D-1934): the
  // creator writes it, and Use re-picks it through the chooser (D-636).
  human: { name: "Adaptable", ...action({ action: null, choice: "skills" }) },
  dwarf: { name: "Stonefast", ...passive() },
  "night-elf": { name: "Shadowmeld", ...action({ action: "half" }) },
  gnome: { name: "Underfoot", ...passive() },
  orc: { name: "Blood Fury", ...action({ action: "half", uses: once("encounter"), gain: { pool: "momentum", amount: 2 } }) },
  tauren: { name: "Endurance", ...passive() },
  troll: { name: "Regeneration", ...passive() },
  // No action of its own: the once-a-day automatic success is struck as a use.
  forsaken: { name: "Will of the Forsaken", ...action({ action: null, uses: once("long") }) },
  "blood-elf": { name: "Arcane Torrent", ...action({ action: "half", uses: once("encounter"), area: "A 10 ft radius centered on you" }) },
  goblin: { name: "Best Deal Anywhere", ...passive() },
  ogre: { name: "Great Frame", ...passive() },
  // *You have Ward equal to your tier against Fire, Frost, Arcane and Nature* (02 §5's
  // twelfth people): derived on the character (`chromatic-features.mjs#flightbloodWard`),
  // never a Use. Found beside stage 2B's Hardened Scales, which adds to it.
  "chromatic-outcast": { name: "Flightblood", ...passive() },
  // *While a hood, gloves or paint cover your eyes and skin, you pass as a living elf, and casual
  // notice calls for no Test* (02 §5's thirteenth people; D-1147). A passive with no reminder: the
  // GM chooses the observer's Test (the lead, R2: *"Deception or Medicine can be used as examples
  // but it's the GM's decision"*), so no dialog line is automatic (D2 §12).
  sanlayn: { name: "Preserved Countenance", ...passive() }
});

/** The traits that could bear on a roll (D-613), by race identifier. */
export const RACE_REMINDERS = Object.freeze({
  dwarf: { kinds: ["resilience"], text: "AZEROTH.Feature.Reminder.Stonefast", boons: 1 },
  tauren: { kinds: ["resilience"], text: "AZEROTH.Feature.Reminder.Endurance", boons: 1 },
  forsaken: { kinds: ["resilience"], text: "AZEROTH.Feature.Reminder.WillOfTheForsaken" }
});

/**
 * The trait a race grants, shaped as a feature the sync can stamp (D-620):
 * the pack's name and text with the reviewed descriptor. Null with no trait.
 * A race the table does not know still grants its trait, as a passive.
 *
 * @param {{identifier?: string, trait?: {name?: string, description?: string}}} raceSystem
 */
export function raceTraitFor(raceSystem) {
  const name = raceSystem?.trait?.name;
  if (!name) return null;
  const known = RACE_TRAITS[raceSystem?.identifier] ?? null;
  const { name: _tableName, ...descriptor } = known ?? { name, ...passive() };
  return {
    name,
    level: 1,
    description: raceSystem.trait?.description ?? "",
    ...descriptor,
    reminder: RACE_REMINDERS[raceSystem?.identifier] ?? null
  };
}

/**
 * What a feature reminds the roller of at the dialog (D-613): the features
 * that could bear on a roll, by the kind of Test, with the Boon or Bane the
 * book names where it names one. D2 §12 stands - nothing here is applied
 * for the player; a reminder with a number is an unchecked line, one
 * without is a note. Reviewed against the same sixty-three.
 *
 *   kinds   "attack" | "casting" | "skill" | "resilience", or "any"
 *   skills  the skill keys a `skill` reminder bears on, where it names any (02's Scales)
 *   text    an i18n key
 *   boons / banes   the line's count when ticked, or none
 */
export const FEATURE_REMINDERS = Object.freeze({
  warrior: {
    "Charge": { kinds: ["attack"], text: "AZEROTH.Feature.Reminder.Charge" },
    "Extra Attack": { kinds: ["attack"], text: "AZEROTH.Feature.Reminder.ExtraAttack" },
    "Deathwish": { kinds: ["attack"], text: "AZEROTH.Feature.Reminder.Deathwish" }
  },
  paladin: {
    "Consecrated": { kinds: ["attack"], text: "AZEROTH.Feature.Reminder.Consecrated" },
    "Extra Attack": { kinds: ["attack"], text: "AZEROTH.Feature.Reminder.ExtraAttack" },
    // Aura of Resolve has NO reminder (D-755): it is the ALLIES' Boon, laid on
    // them by the aura door, and the Paladin's own dialog carried it on every
    // Resilience Test while no ally's ever did.
    // Avenging Wrath carries no reminder since the class talent audit (D-1872): its Boon is laid on the
    // Paladin for the encounter by its Use, and a second line would count it twice.
  },
  ranger: {
    "Quarry": { kinds: ["attack"], text: "AZEROTH.Feature.Reminder.Quarry" },
    "Extra Attack": { kinds: ["attack"], text: "AZEROTH.Feature.Reminder.ExtraAttack" },
    // Aimed Shot and Kill Shot are lines on the attack's dialog since the class talent audit (D-1873),
    // priced and paid there, so they carry no reminder.
    "Wild Bond": { kinds: ["resilience"], text: "AZEROTH.Feature.Reminder.WildBond" }
  },
  rogue: {
    "Opening": { kinds: ["attack"], text: "AZEROTH.Feature.Reminder.Opening", boons: 1 },
    "Finisher": { kinds: ["attack"], text: "AZEROTH.Feature.Reminder.Finisher" },
    "Extra Attack": { kinds: ["attack"], text: "AZEROTH.Feature.Reminder.ExtraAttack" },
    "Evasion": { kinds: ["resilience"], text: "AZEROTH.Feature.Reminder.Evasion" },
    "Poisoner": { kinds: ["attack"], text: "AZEROTH.Feature.Reminder.Poisoner" },
    "Assassinate": { kinds: ["attack"], text: "AZEROTH.Feature.Reminder.Assassinate" }
  },
  priest: {
    "Sustained Faith": { kinds: ["casting"], text: "AZEROTH.Feature.Reminder.SustainedFaith" }
  },
  shaman: {},
  mage: {
    "Overchannel Mastery": { kinds: ["casting"], text: "AZEROTH.Feature.Reminder.OverchannelMastery" },
    "Shape the Weave": { kinds: ["casting"], text: "AZEROTH.Feature.Reminder.ShapeTheWeave" },
    "Arcane Mastery": { kinds: ["casting"], text: "AZEROTH.Feature.Reminder.ArcaneMastery" }
  },
  warlock: {
    "Metamorphosis": { kinds: ["attack"], text: "AZEROTH.Feature.Reminder.Metamorphosis" }
  },
  druid: {
    "Shapeshift": { kinds: ["casting"], text: "AZEROTH.Feature.Reminder.Shapeshift" },
    "Extra Attack": { kinds: ["attack"], text: "AZEROTH.Feature.Reminder.ExtraAttackForm" }
  },
  // Scales bears on a Stealth Test (a skill), and the waiver itself is automatic: a note,
  // drawn on a Stealth Test alone (`skills`; the stage 2 review, should-fix 7).
  "chromatic-champion": {
    "Scales": { kinds: ["skill"], skills: ["stealth"], text: "AZEROTH.Feature.Reminder.Scales" }
  },
  // Timeless Mind's doubled Proficiency is a row of the Test itself (automatic), so the
  // reminder is a note that says why the Spirit Test carries two Proficiency rows.
  chronomancer: {
    "Timeless Mind": { kinds: ["resilience"], text: "AZEROTH.Feature.Reminder.TimelessMind" }
  },
  // *You have a Boon on Body Resilience Tests against poison and disease* (02's Field Brews) and the Tome's *Boon
  // on Tests to track it, find it or recall what it can do*: what the Test is AGAINST or FOR is the table's call
  // (D2 §12), so each is an unticked Situational line.
  "witch-hunter": {
    "Field Brews": { kinds: ["resilience"], text: "AZEROTH.Feature.Reminder.FieldBrews", boons: 1 },
    "Tome of Silver and Ash": { kinds: ["skill"], text: "AZEROTH.Feature.Reminder.Tome", boons: 1 }
  }
});

/** The reminder for a class's feature, or null. */
export function featureReminder(classIdentifier, name) {
  return FEATURE_REMINDERS[classIdentifier]?.[name] ?? null;
}

/**
 * The reminder lines for a roll of one kind (D-613): the features whose
 * reminder names that kind, as dialog lines - `line` where a Boon or Bane
 * rides on it (unchecked, counted only when ticked), `note` where the
 * feature only bears on the roll. Talents taken are read for the words
 * the book uses - Boon, Bane, attack, Casting Test, Resilience - and offered
 * as notes, never lines: nothing has reviewed them one by one.
 *
 * @param {{name: string, reminder: {kinds: string[], text: string, boons?: number, banes?: number}|null}[]} features
 * @param {{name: string, taken: number, effect: string}[]} talents
 * @param {string} kind
 * @returns {{lines: object[], notes: object[]}}
 */
export function featureReminders(features = [], talents = [], kind = "skill", { skill = null } = {}) {
  const lines = [];
  const notes = [];
  for (const f of features) {
    const r = f.reminder;
    if (!r?.text || !Array.isArray(r.kinds)) continue;
    if (!r.kinds.includes("any") && !r.kinds.includes(kind)) continue;
    // A reminder that names its skills is drawn on a Test of one of them alone (02's Scales).
    if (kind === "skill" && Array.isArray(r.skills) && r.skills.length && !r.skills.includes(skill)) continue;
    const entry = { id: `feature-${slug(f.name)}`, name: f.name, label: r.text, boons: r.boons ?? 0, banes: r.banes ?? 0, checked: false };
    if (entry.boons || entry.banes) lines.push(entry);
    else notes.push(entry);
  }
  const WORDS = {
    attack: /\battack|damage rating|weapon/i,
    casting: /casting test|\bspell|\bmana\b|overchannel|sustain/i,
    resilience: /resilience/i,
    skill: /\bskill|\btest\b/i
  };
  for (const t of talents) {
    if (!(Number(t.taken) > 0)) continue;
    const text = String(t.effect ?? "").replace(/<[^>]+>/g, " ");
    if (!/\bboon|\bbane/i.test(text)) continue;
    const named = Object.entries(WORDS).filter(([, re]) => re.test(text)).map(([k]) => k);
    if (named.length && !named.includes(kind)) continue;
    notes.push({ id: `talent-${slug(t.name)}`, name: t.name, label: null, text: text.replace(/\s+/g, " ").trim(), boons: 0, banes: 0, checked: false });
  }
  return { lines, notes };
}

function slug(name) {
  return String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

/** The descriptor for a class's feature, or null where the table has none. */
export function featureDescriptor(classIdentifier, name) {
  return CLASS_FEATURES[classIdentifier]?.[name] ?? null;
}

/**
 * The features a class grants at a level, each merged with its descriptor,
 * in level order. A feature with no descriptor is still granted, as a
 * passive: the book's text is on it and the sheet can at least list it.
 *
 * @param {{identifier: string, features: {level: number, name: string, description: string}[]}} classSystem
 * @param {number} level  The level the class functions at.
 */
export function featuresFor(classSystem, level) {
  const l = Math.trunc(Number(level)) || 1;
  const features = Array.isArray(classSystem?.features) ? classSystem.features : [];
  return features
    .filter(f => (f.level ?? 1) <= l)
    .sort((a, b) => (a.level ?? 1) - (b.level ?? 1))
    .map(f => ({
      name: f.name,
      level: f.level ?? 1,
      description: f.description ?? "",
      ...(featureDescriptor(classSystem?.identifier, f.name) ?? passive()),
      reminder: featureReminder(classSystem?.identifier, f.name)
    }));
}

/**
 * The patches the features a class has ALREADY GRANTED lay on one of its own
 * features (D-710), in the same shape `talent-effects.mjs#patchFeature`
 * consumes - so the two sources merge with no second reader.
 *
 * `features` is what `featuresFor` returned, which is level-filtered: a
 * feature the level has not reached is not in the list and patches nothing,
 * and a level that falls takes the patch back off on the next sync. A feature
 * never patches itself.
 *
 * @param {Array<{name: string, modifies?: object|object[]}>} features
 * @param {string} featureName
 * @returns {Array<{source: {name: string}, patch: object, rank: number}>}
 */
export function featurePatchesFor(features = [], featureName) {
  const out = [];
  for (const f of features) {
    if (!f?.modifies || f.name === featureName) continue;
    const rows = Array.isArray(f.modifies) ? f.modifies : [f.modifies];
    for (const patch of rows) {
      if (patch?.feature === featureName) out.push({ source: { name: f.name }, patch, rank: 1 });
    }
  }
  return out;
}

/**
 * An amount expression, evaluated. "tier", "level", "2*tier", "2*tier+sl",
 * "level+sl", or a number; and, for a talent's rank-scaled numbers (D-642),
 * "rank", "3*rank", "tier*rank", "2*tier+rank". A term may open on a minus
 * ("-2*rank", a cost reduced), and the whole is never negative.
 *
 * **A TERM MAY BE A BARE NUMBER** (D-768): "2*tier+sl+3" is Mend at rank 3 of
 * Serendipity once `bindRank` has put the rank in. A sum of a variable and a
 * constant read `null` before, which is why a patch could only ever carry the
 * word `rank` and never the number it stood for.
 *
 * **A THIN WRAPPER OVER `rules/expressions.mjs#evaluateExpression`** (the D-770
 * review, item B): one grammar for every amount in the system, so a feature's
 * heal and a rider's Bleeding cannot be read two ways. What stays this
 * function's own is its scope: `tier`, `level` and `rank` default to 1, a
 * failed Test's negative Success Level is floored at 0 (*never lets a failed
 * Test's negative SL subtract*), a number comes back as it is, and an empty
 * expression is 0, as the old reader's sum of no terms was. The grammar is
 * WIDER than the old reader's - a product of any two terms, a division,
 * `floor` and `ceil` - and `amounts.test.mjs` runs every amount string in the
 * tables and the packs through both and holds them to the same number.
 */
/**
 * **A HEAL OF ALL THE TARGET'S HEALTH** (the class talent audit's Mercy of Uther: *Your Lay on Hands
 * restores all of the target's Health*; D-1868): a feature's `heal` set to this word by a patch's
 * `heal: "max"`. No amount reads it (`evaluateAmount` answers null for a word off the list); the Use
 * resolves it per target to that target's Health maximum (`fullHealAmount`).
 */
export const FULL_HEAL = "max";

/**
 * What a full heal restores to one creature: its Health maximum, the most `applyHealing` can give.
 *
 * @param {{health?: {max?: number}}|null} system  the creature's derived system
 * @returns {number}
 */
export function fullHealAmount(system) {
  return Math.max(0, Math.trunc(Number(system?.health?.max)) || 0);
}

export function evaluateAmount(expr, { tier = 1, level = 1, sl = 0, rank = 1, weapon = 0, str = 0, dex = 0, con = 0, int = 0, wis = 0, cha = 0, prof = 0, castingMod = 0 } = {}) {
  if (expr === null || expr === undefined) return null;
  if (typeof expr === "number") return expr;
  if (!String(expr).trim()) return 0;
  return evaluateExpression(expr, {
    tier: Number(tier) || 0,
    level: Number(level) || 0,
    sl: Math.max(0, Number(sl) || 0),
    rank: Number(rank) || 0,
    // The striker's own Damage Rating (04's Wrath of the Light, D-772): 0 where
    // the door hands in none, as every name the caller did not give reads.
    weapon: Math.max(0, Number(weapon) || 0),
    // **THE ABILITY MODIFIERS AND PROFICIENCY** (door 16): the door's own
    // `expressions.mjs#abilityScope`; 0 where it hands in none. A modifier may be
    // negative, and is passed as it is.
    str: Number(str) || 0, dex: Number(dex) || 0, con: Number(con) || 0,
    int: Number(int) || 0, wis: Number(wis) || 0, cha: Number(cha) || 0,
    prof: Number(prof) || 0,
    // The casting ability modifier (`abilityScope`'s; the audit's Regrowth, D-1861).
    castingMod: Number(castingMod) || 0
  });
}

/**
 * **WHICH DC A USE'S RESIST IS MADE AGAINST** (door 16; the lead on 04's Thunder
 * Clap: *"10 + Str modifier + Proficiency"*): `str` is 10 + the Strength modifier
 * + Proficiency, and ONLY where the feature names it; `spellDc`, or nothing named,
 * is the Spell DC - the character's derived one, or a creature's own (14's
 * `**Spells** (DC n)`), which the door hands in - and null where there is none (the
 * B1 review: a class with no Spell DC took the Strength one in silence, so every
 * Rogue's *against your Spell DC* read as the Warrior's DC until 02's Intelligence
 * line is stamped). A null DC is the table's, as a Resist with no DC always was.
 *
 * **`standard` IS 05 §3's STANDARD TEST AT THE USER'S TIER** (02 §5's War Stomp: *a
 * Reflex Resilience Test at a Standard DC for your tier — 12, 16, 20 or 24*; the B8a
 * pass): `rules/modifiers.mjs#standardDC`, the roll dialog's own fallback, at the tier the
 * door hands in - a DC kind no door read before, so the racial talent had no row.
 *
 * **`con8` IS 8 + THE CONSTITUTION MODIFIER + PROFICIENCY** (02 §5's Tail Sweep; the
 * lead, 2026-11-09: *"Pay 4 from your Momentum or your Power pool (Rage, Energy,
 * Mana...). The DC is 8 + Constitution modifier + proficiency, so it works the same for
 * every class."*). It is not the Spell DC, so a Warrior, who holds none, has a DC too.
 * `con8DC` is the arithmetic.
 */
export const RESIST_DCS = Object.freeze(["spellDc", "str", "standard", "con8"]);

/**
 * **8 + THE CONSTITUTION MODIFIER + PROFICIENCY** (02 §5's Tail Sweep; the lead,
 * 2026-11-09). A modifier may be negative and is passed as it is.
 *
 * @param {{conMod?: number, proficiency?: number}} o
 * @returns {number}
 */
export function con8DC({ conMod = 0, proficiency = 0 } = {}) {
  return 8 + (Math.trunc(Number(conMod)) || 0) + (Math.trunc(Number(proficiency)) || 0);
}

/**
 * The DC a feature's card offers its Resist at.
 *
 * @param {{kind?: "spellDc"|"str"|"standard"|"con8"|null, spellDC?: number|null, strMod?: number, conMod?: number,
 *   proficiency?: number, tier?: number}} o
 * @returns {number|null}
 */
export function resistDcFor({ kind = null, spellDC = null, strMod = 0, conMod = 0, proficiency = 0, tier = 1 } = {}) {
  if (kind === "str") return 10 + (Math.trunc(Number(strMod)) || 0) + (Math.trunc(Number(proficiency)) || 0);
  if (kind === "standard") return standardDC(tier);
  if (kind === "con8") return con8DC({ conMod, proficiency });
  const spell = Math.trunc(Number(spellDC));
  return spellDC !== null && spellDC !== undefined && Number.isFinite(spell) ? spell : null;
}

/**
 * **YOUR DAMAGE RATING, AS A FEATURE READS IT** (04's Wrath of the Light: *Holy
 * damage at your Damage Rating*; D-772): the Rating of the weapon in the main
 * hand - what 08 prints, with whatever a coating's derived Rating adds - else 08
 * §7's Unarmed 1. MY READING, for the lead: *your Damage Rating* is the weapon
 * you fight with, and what stands on you (a Seal, a rung) adds as it adds to any
 * feature's damage.
 *
 * @param {Array<{rating?: number|null, offHand?: boolean, launcher?: string|null}>} ready  what is in hand
 * @returns {number}
 */
export function weaponRatingOf(ready = []) {
  const main = (ready ?? []).find(w => w && w.offHand !== true && !w.launcher && Number.isFinite(Number(w.rating)) && w.rating !== null);
  return main ? Math.max(0, Math.trunc(Number(main.rating))) : UNARMED_RATING;
}

/** 08 §7's Unarmed: a Rating of 1. */
export const UNARMED_RATING = 1;

/**
 * **THE WEAPON IN THE MAIN HAND**, out of what `AzerothActor#readyWeapons`
 * answers: the first held in neither the off hand nor as a launcher, or null
 * (D-772). `weaponRatingOf` reads the same hand.
 *
 * @param {Array<{id?: string, system?: object}>} ready
 */
export function mainHandOf(ready = []) {
  return (ready ?? []).find(w => w?.id && w.system?.offHand !== true && !w.system?.launcher) ?? null;
}

/**
 * **02 §7's CONSECRATED** (*You may enchant your weapon with **Blessed** at
 * Lesser grade once per Short Rest. This lasts until your next use of this
 * feature*; D-772): the feature's name, the weapon flag the Use writes, and
 * the talent that raises the grade - 04's Sanctified Weapon, *Your
 * **Consecrated** weapon counts as **Blessed** at Greater grade, converting its
 * damage to Holy*. The trait is DERIVED on the weapon while the flag stands
 * (`WeaponData#prepareDerivedData`), as a coating's is (D-668), so the stored
 * traits never change.
 */
export const CONSECRATED = Object.freeze({ feature: "Consecrated", trait: "Blessed" });

/**
 * **02's SNARE, AND ITS ESCAPE** (D-773): *The first creature to enter is
 * **Entangled** until it spends an action and passes a Reflex Resilience Test
 * against your Spell DC*. Which creature is caught is the table's from the card
 * (the trap's own trigger is not detected); the card offers its Entangled, and
 * its escape - the action and the Reflex Test, a pass ending the Entangled - is
 * the card's own Test button, where 04's Entrapment deals its 5 as it pulls clear.
 */
export const SNARE = Object.freeze({ feature: "Snare", resilience: "reflex", condition: "entangled", action: "action" });

/**
 * The effect flag a Snare's own Entangled carries (the architect's review of
 * D-773): `{source}`, the Ranger whose Snare caught the creature. The escape ends
 * THAT effect and no other - Entangling Roots' Entangled is not the Snare's.
 */
export const SNARE_FLAG = "snare";

/**
 * Whether this Ranger's Snare holds the creature: an ACTIVE effect carrying the
 * Snare's flag with this maker's hand.
 *
 * @param {Array<object>} flagsList  each active effect's `flags["azeroth-rpg"]`
 * @param {string|null} makerUuid
 */
export function snareHolds(flagsList = [], makerUuid = null) {
  if (!makerUuid) return false;
  return (flagsList ?? []).some(f => f?.[SNARE_FLAG]?.source === makerUuid);
}

/**
 * **HOW MANY ATTACKS A FEATURE CARD'S ATTACK BUTTON MAKES** (the architect's
 * review of D-773). The Use paid the feature's action, so a press costs no budget
 * (`data-budget="none"`) - and a card that counted nothing let a Kill Shot, a
 * Barrage, a Divine Storm or a Whirlwind be pressed without end.
 *
 * - Barrage and Chimaera Shot (`targets`, `class-talents.mjs#grantLimitsFor`):
 *   one for each creature the Use named, else their limit - four, or six;
 * - `attacks: "each"` (02's Divine Storm, 04's Whirlwind): one per creature the
 *   Use named, else per enemy the door measured, and at least one;
 * - an amount (04's Rapid Fire, `4*rank`), at the rank;
 * - one, everywhere else (Kill Shot).
 *
 * @param {{attacks?: string|null, named?: number, targets?: number|null, measured?: number|null, rank?: number}} o
 * @returns {number}
 */
export function cardAttackAllowance({ attacks = null, named = 0, targets = null, measured = null, rank = 1 } = {}) {
  const n = Math.max(0, Math.trunc(Number(named)) || 0);
  if (targets !== null && targets !== undefined && Number.isFinite(Number(targets))) {
    const limit = Math.max(1, Math.trunc(Number(targets)));
    return n > 0 ? Math.min(n, limit) : limit;
  }
  if (attacks === "each") return n > 0 ? n : Math.max(1, Math.trunc(Number(measured)) || 0);
  // **SO MANY AGAINST EACH** (the class talent audit's R5, D-1871: Whirlwind's *Make two attacks against
  // every enemy within your reach*, Bladestorm's *two attacks against each enemy*): `each:<n>`, the count
  // of creatures times n.
  const per = /^each:(\d+)$/.exec(String(attacks ?? ""));
  if (per) return (n > 0 ? n : Math.max(1, Math.trunc(Number(measured)) || 0)) * Math.max(1, Number(per[1]));
  if (attacks !== null && attacks !== undefined && String(attacks).trim()) {
    return Math.max(1, Math.trunc(Number(evaluateAmount(String(attacks), { rank }))) || 1);
  }
  return 1;
}

/** A press past a card's allowance, refused in words (the architect's review of D-773). */
export const CARD_ATTACKS_SPENT = "AZEROTH.Feature.AttacksSpent";

/**
 * Whether one more press of a feature card's Attack is refused: the presses the
 * card records against its allowance. A card posted before the allowance was
 * recorded is allowed one (MY READING).
 *
 * @param {{made?: number, allowed?: number|null}} o
 * @returns {string|null}  a lang key, or null where the press may be made
 */
export function cardAttackRefusal({ made = 0, allowed = null } = {}) {
  const cap = Math.max(1, Math.trunc(Number(allowed)) || 1);
  return (Math.max(0, Math.trunc(Number(made)) || 0)) >= cap ? CARD_ATTACKS_SPENT : null;
}

/**
 * Why a Snare's escape is refused, judged before anything is spent (D-768's
 * order): the creature is not held by THIS Snare (`snareHolds`, the architect's
 * review of D-773) - Entangling Roots' Entangled is not the Snare's to end.
 *
 * @param {{entangled?: boolean}} o  `entangled`: this Snare holds the creature
 * @returns {string|null}  an i18n key, or null where the escape may be made
 */
export function snareEscapeRefusal({ entangled = false } = {}) {
  return entangled === true ? null : "AZEROTH.Snare.NotCaught";
}

/** The weapon flag a Consecrated Use writes, and the next Use moves. */
export const CONSECRATED_FLAG = "consecrated";

/**
 * The trait a Consecrated weapon carries: `Blessed (Lesser)`, or
 * `Blessed (Greater)` while the holder has Sanctified Weapon.
 *
 * @param {{sanctified?: number}} [o]  Sanctified Weapon's ranks
 */
export function consecratedTrait({ sanctified = 0 } = {}) {
  return `${CONSECRATED.trait} (${(Number(sanctified) || 0) > 0 ? "Greater" : "Lesser"})`;
}

/**
 * **AN AMOUNT EXPRESSION WITH A TALENT'S RANK PUT IN** (D-768), for the stamp a
 * patch lays on a CLASS FEATURE.
 *
 * A class feature's item carries no rank of its own - its flag names the class,
 * never a talent - so a patch that copied `"3*rank"` onto Snare was evaluated at
 * Use with the fallback rank of 1: Explosive Trap dealt 3 at every rank, and
 * Serendipity, Improved Regrowth and Dreamstate never moved past their first.
 * The sync knows the PATCHING talent's rank, so the rank is bound in there and
 * the stamp stores the number.
 *
 * **ONLY THE RANK IS BOUND.** `tier`, `level` and `sl` are what the Use reads
 * when it happens - a Success Level exists only after the Test, and the tier a
 * heal is worked at is the one the character holds at the moment of healing -
 * so `"2*tier+sl"` with Serendipity's `"rank"` at rank 3 becomes
 * `"2*tier+sl+3"`, and `"tier*rank"` at rank 2 becomes `"2*tier"`.
 *
 * An expression with no `rank` in it, a number, and a term outside the grammar
 * `evaluateAmount` reads all come back exactly as written, so nothing this
 * cannot read is silently rewritten.
 *
 * @param {string|number|null|undefined} expr
 * @param {number} rank
 * @returns {string|number|null|undefined}  a string wherever a string came in
 */
export function bindRank(expr, rank = 1) {
  if (expr === null || expr === undefined || typeof expr === "number") return expr;
  const raw = String(expr).replace(/\s+/g, "");
  if (!/rank/.test(raw)) return expr;
  const r = Math.trunc(Number(rank)) || 0;
  // **R1's `min(rank,tier)`, BOUND** (the class talent audit, D-1884: Serendipity's *Add your rank, to
  // no more than your tier*): the rank written into the term and the term kept whole for the Use,
  // which reads the tier. An added term only; anything else falls through to the linear parse.
  const extras = [];
  const s = raw.replace(/\+min\(rank,(tier|level)\)|\+min\((tier|level),rank\)|^min\(rank,(tier|level)\)|^min\((tier|level),rank\)/g,
    (_, a, b, c, d) => { extras.push(`min(${r},${a ?? b ?? c ?? d})`); return ""; });
  let constant = 0;
  const vars = new Map();
  const addVar = (name, k) => vars.set(name, (vars.get(name) ?? 0) + k);
  if (extras.length && /rank/.test(s)) return expr;
  for (const term of s.replace(/-/g, "+-").split("+").filter(Boolean)) {
    const sign = term.startsWith("-") ? -1 : 1;
    const body = term.replace(/^-/, "");
    let m;
    if ((m = /^(\d+)$/.exec(body))) { constant += sign * Number(m[1]); continue; }
    if ((m = /^(?:(\d+)\*)?rank$/.exec(body))) { constant += sign * (m[1] ? Number(m[1]) : 1) * r; continue; }
    if ((m = /^(tier|level)\*rank$/.exec(body) ?? /^rank\*(tier|level)$/.exec(body))) { addVar(m[1], sign * r); continue; }
    // The ability modifiers and Proficiency (door 16) stay for the Use, as `tier` does.
    if ((m = /^(?:(\d+)\*)?(tier|level|sl|str|dex|con|int|wis|cha|prof)$/.exec(body))) { addVar(m[2], sign * (m[1] ? Number(m[1]) : 1)); continue; }
    return expr;
  }
  const parts = [];
  for (const name of ["tier", "level", "sl", "str", "dex", "con", "int", "wis", "cha", "prof"]) {
    const k = vars.get(name) ?? 0;
    if (!k) continue;
    const term = Math.abs(k) === 1 ? name : `${Math.abs(k)}*${name}`;
    parts.push(k < 0 ? `-${term}` : term);
  }
  if (constant || (!parts.length && !extras.length)) parts.push(String(constant));
  return [...parts, ...extras].join("+").replace(/\+-/g, "-");
}

/**
 * **A FEATURE'S TICK AS THE SYNC STAMPS IT** (D-771): the whole shape every
 * time - `{kind: null, amount: null, rounds: 0}` where the feature lays none -
 * so the stored copy and the stamp compare equal key for key. The rank is
 * bound into both expressions (a talent's grant: Wild Growth's *a number of
 * rounds equal to your rank*); `tier` stays in the amount for the Use, and the
 * turns become a number.
 *
 * @param {{kind?: string, amount?: string|number, rounds?: string|number}|null|undefined} tick
 * @param {number} [rank]
 * @returns {{kind: string|null, amount: string|null, rounds: number}}
 */
export function featureTickStamp(tick, rank = 1) {
  if (!tick?.kind) return { kind: null, amount: null, rounds: 0, type: null };
  const amount = tick.amount === null || tick.amount === undefined || tick.amount === "" ? null : String(bindRank(tick.amount, rank));
  const rounds = typeof tick.rounds === "string" ? evaluateAmount(bindRank(tick.rounds, rank), { rank }) : tick.rounds;
  // A damage tick's type (D-947, the Death Knight plan's finding 4), stamped where the row names one.
  const type = typeof tick.type === "string" && tick.type ? tick.type : null;
  return { kind: String(tick.kind), amount, rounds: Math.max(0, Math.trunc(Number(rounds)) || 0), type };
}

/**
 * **A USE COUNTER'S MAXIMUM, AT THE RANK AND THE TIER IT IS STAMPED AT**
 * (D-642, D-768). `uses.max` may say `"rank"` - Inner Focus, Readiness - or
 * `"tier"`: Survival Instincts and Lava Burst are *a number of times equal to
 * your tier per Short Rest*, and the stamp evaluated the expression with the
 * rank alone, so `tier` read 1 at every level. The sync passes the character's
 * tier, the same one `useFeature` reads for a heal or a damage, and restamps
 * when the level moves it.
 *
 * @param {{max?: string|number}|null} uses
 * @param {{rank?: number, tier?: number, level?: number}} [scope]
 * @returns {number}
 */
export function usesMaxFor(uses, { rank = 1, tier = 1, level = 1, int = 0, cha = 0 } = {}) {
  const max = uses?.max;
  // `int` for a count the Intelligence modifier sets (02's Recall, 04's Shared Hours; stage 2b), and `cha`
  // for one the Charisma modifier sets (02's Blessing; the class adjustment pass, D-2227).
  if (typeof max === "string") return Math.max(0, evaluateAmount(max, { rank, tier, level, int, cha }) ?? 0);
  return max ?? 0;
}

/** The rungs a Use may be taken at (D-255's ladder). */
export const FEATURE_RUNGS = Object.freeze(["half", "action", "full", "reaction"]);

/**
 * **EVERY RUNG A USE MAY SPEND, ITS OWN FIRST** (04's Ethereal Form: *As a
 * Half-Action, spend 6 Mana ... At rank 2 you may use it as a Reaction*; the B6
 * review). A rank's clause that ADDS a rung lays `rungs` beside the grant's own
 * `action`, which stays the first: the Use asks which through the one chooser where
 * more than one can be paid, and a Use of one rung carries none - an empty list,
 * which is every feature but this one.
 *
 * @param {string|null} action  the Use's own rung
 * @param {unknown} rungs       the rungs a clause names
 * @returns {string[]}
 */
export function featureRungs(action, rungs = []) {
  const out = [];
  for (const r of [action, ...(Array.isArray(rungs) ? rungs : [])]) {
    if (FEATURE_RUNGS.includes(r) && !out.includes(r)) out.push(r);
  }
  return out.length > 1 ? out : [];
}

/**
 * **EVERY RUNG A USE MAY BE TAKEN AT, AS ITS CHIP SAYS IT** (04's Ethereal Form: *As a
 * Half-Action ... At rank 2 you may use it as a Reaction*): the sheet's chip named the
 * Use's own rung alone, so a rank 2 Ethereal Form read *Half-Action* beside a Use the
 * door offers as a Reaction too. Composed here, the localised words handed in from the
 * sheet (CLAUDE.md §4): each rung's word, its own first, joined two at a time by `or` -
 * *Half-Action or Reaction*. Null for a Use of one rung, which keeps its own label.
 *
 * @param {string|null} action  the Use's own rung
 * @param {unknown} rungs       the stamped rungs (`FeatureData.rungs`)
 * @param {{label?: (rung: string) => string, or?: (first: string, second: string) => string}} [words]
 * @returns {string|null}
 */
export function rungsChip(action, rungs = [], { label = r => r, or = (first, second) => `${first} or ${second}` } = {}) {
  const all = featureRungs(action, rungs);
  if (all.length < 2) return null;
  return all.map(r => label(r)).reduce((first, second) => or(first, second));
}

/**
 * **THE RUNG A USE IS TAKEN AT** (the B6 review on Ethereal Form): with one rung,
 * the Use's own; with several, out of a fight the Use's own (no turn is spent), and
 * in one the rungs the turn can still pay - the one alone where only one can, and the
 * chooser's answer where more than one can. Null `ask` means nothing to ask.
 *
 * **OFF ITS OWN TURN ONLY THE REACTION IS OPEN** (05: two Half-Actions and a Reaction
 * each turn; found live in B8b). The budget the payment asks keeps a turn's unspent
 * Half-Actions until the creature's next turn resets it, and `initiative.mjs#spend`
 * reads whose turn it is for the off hand alone - so off the shaman's turn both of
 * Ethereal Form's rungs read as payable and the chooser asked, where the Use is the
 * Reaction. `onTurn` is the creature's own turn in its fight.
 *
 * **A RUNG OPEN ONLY OFF ITS OWN TURN** (02's Draconic Leap: *a Half-Action, or your
 * Reaction on another creature's turn*; stage 2B): `offTurnOnly` names it, and on the
 * creature's own turn that rung is closed.
 *
 * @param {{action?: string|null, rungs?: string[], inFight?: boolean, onTurn?: boolean, payable?: (rung: string) => boolean, offTurnOnly?: string|null}} o
 * @returns {{rung: string|null, ask: string[]|null}}
 */
export function rungChoice({ action = null, rungs = [], inFight = false, onTurn = true, payable = () => true, offTurnOnly = null } = {}) {
  const all = Array.isArray(rungs) && rungs.length > 1 ? rungs : [];
  if (!all.length || !inFight) return { rung: action ?? null, ask: null };
  const open = all.filter(r => (onTurn !== false || r === "reaction") && !(onTurn !== false && r === offTurnOnly) && payable(r) === true);
  if (!open.length) return { rung: action ?? null, ask: null };
  if (open.length === 1) return { rung: open[0], ask: null };
  return { rung: null, ask: open };
}

/**
 * **WHAT A FEATURE'S USE COSTS, AND WHETHER THE POOL CAN PAY IT**, judged
 * before anything is spent (D-768; the lead, 2026-10-03: *Keeps the
 * Half-Action*). `useFeature` spent the turn's budget and THEN found the pool
 * short, so a refused feature cost a Half-Action for nothing.
 *
 * The cost is the descriptor's amount less what is worn takes off a named
 * feature (08 §20's *decrease the rage cost of Whirlwind*, D-698), floored at
 * nothing, once per creature the use binds (02 §7's Totem Mastery, D-710);
 * `all` spends the whole pool (Finisher, Kill Shot). A feature with no cost
 * pays nothing and is never refused here.
 *
 * **A MANA PRICE IN A SHAPESHIFT FORM IS PAID IN FEROCITY** (07, *The Druid in
 * a form*; D-769): `casting.mjs#manaPrice` is the one reading, and the caller
 * hands the Ferocity pool as `pool` (`payingPool` says which). 1 Ferocity for
 * every 2 Mana, rounded up, on the price the discounts leave - so an Avatar of
 * the Wild taken from a bear's shape costs 8 Ferocity (the plan's reading).
 *
 * @param {{cost?: {pool?: string|null, amount?: number, all?: boolean}|null, pool?: {value: number}|null,
 *   discount?: number, times?: number, inShapeshiftForm?: boolean}} o
 * @returns {{spent: number, refusal: "NoPool"|"Short"|null}}
 */
export function featurePayment({ cost = null, pool = null, discount = 0, times = 1, inShapeshiftForm = false, health = 0, halved = false } = {}) {
  if (!cost?.pool) return { spent: 0, refusal: null };
  if (!pool) return { spent: 0, refusal: "NoPool" };
  const value = Number(pool.value) || 0;
  if (cost.all) return { spent: value, refusal: null };
  // **02's ARCANE MASTERY** (*your spells and features that cost Mana cost half as much, rounded up, to a
  // minimum of 1*; D-2225): `halved` while the state stands, on a price paid in Mana alone (never Ferocity in a
  // form), each one of `times` halved by itself - four totems are four prices.
  const each = Math.max(0, (Number(cost.amount) || 0) - (Number(discount) || 0));
  const due = (halved === true && cost.pool === "mana" && !inShapeshiftForm ? arcaneMasteryPrice(each) : each) * Math.max(1, Math.trunc(Number(times)) || 1);
  const spent = cost.pool === "mana" ? spellPrice(due, { inShapeshiftForm }).amount : due;
  // **A PRICE IN VITAE HAS HEALTH BEHIND IT** (02 §7, *When your Vitae runs out*; the San'layn and Sovereign
  // plan's V4): refused only where the Vitae and the Health together fall short (`vitae.mjs#vitaePayment`).
  if (cost.pool === "vitae") return { spent, refusal: vitaePayment({ held: value, cost: spent, health }).refusal ? "Short" : null };
  return { spent, refusal: value < spent ? "Short" : null };
}

/**
 * **WHETHER A USE PAYS ITS PRICE ONLY ON ITS TEST'S SUCCESS** (the B8a2 pass; 02's Mass
 * Mend, Shadow Word: Death, Divine Hymn and Curse: *make a Casting Test. On success, spend
 * N Mana*): a feature that makes a Casting Test and whose price is marked `on: "success"`
 * (`onSuccess`). `useFeature` judges the price with every other before anything is spent,
 * pays nothing at the payment, and takes it off once the Test has succeeded - and a success
 * the pool can no longer pay does nothing at all, said in words. D-775 built this for the
 * Curse alone, by its name; it is the row's word now, and the one door.
 *
 * @param {{casting?: boolean, cost?: {on?: string|null}|null}|null} sys  a feature's stamp or row
 * @returns {boolean}
 */
export function paysOnSuccess(sys) {
  return sys?.casting === true && sys?.cost?.on === "success";
}

/**
 * **WHICH POOL A FEATURE'S COST COMES OUT OF**: its own, or - for a Mana price
 * in a Shapeshift form - Ferocity (07, D-769). `featurePayment` prices it.
 *
 * @param {string|null} costPool  the descriptor's `cost.pool`
 * @param {{inShapeshiftForm?: boolean}} [o]
 * @returns {string|null}
 */
export function payingPool(costPool, { inShapeshiftForm = false } = {}) {
  if (costPool === "mana" && inShapeshiftForm) return spellPrice(1, { inShapeshiftForm }).pool;
  return costPool ?? null;
}

/**
 * **WHAT A FEATURE'S ROW SAYS IT COSTS** (D-769): the pool `payingPool` names
 * and, for a Mana price in a Shapeshift form, 07's Ferocity through
 * `manaPrice`, so the sheet never prints *3 Mana* over a Use that takes 2
 * Ferocity. Undiscounted, as the chip always was; `featurePayment` prices the
 * press itself.
 *
 * @param {{pool?: string, amount?: number, all?: boolean}|null} cost
 * @param {{inShapeshiftForm?: boolean}} [o]
 * @returns {{pool: string, amount: number, all: boolean}|null}
 */
export function featurePrice(cost, { inShapeshiftForm = false, halved = false } = {}) {
  if (!cost?.pool) return null;
  // Arcane Mastery's half (D-2225), drawn on the chip as the door pays it.
  const amount = halved === true && cost.pool === "mana" && !inShapeshiftForm ? arcaneMasteryPrice(cost.amount) : (Number(cost.amount) || 0);
  return {
    pool: payingPool(cost.pool, { inShapeshiftForm }),
    amount: cost.pool === "mana" ? spellPrice(amount, { inShapeshiftForm }).amount : amount,
    all: cost.all === true
  };
}

/**
 * Does a rest or an encounter's end restore this feature's uses? The
 * hierarchy is the book's: a Long Rest includes a Short Rest, and both end
 * whatever encounter was running.
 */
export { refreshes } from "./uses.mjs";

/**
 * How many Beast forms a Druid knows at a level (02 §7's Forms table,
 * D-619): the highest count on a row the level has reached. Zero with no
 * table, so a class without one can never learn a form.
 *
 * @param {{level: number, known: number}[]} forms
 * @param {number} level
 * @returns {number}
 */
export function formsKnown(forms = [], level = 1) {
  let known = 0;
  for (const row of forms) {
    if ((row?.level ?? 1) <= level && (row?.known ?? 0) > known) known = row.known;
  }
  return known;
}
