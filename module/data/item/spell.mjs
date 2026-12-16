/**
 * The spell item model (07 §9).
 *
 * "The order is fixed because the Foundry compendium reads these entries field
 * by field" — 07 §9's own words. The order is:
 *
 *   Mana, Action, Range, Target, Duration, Damage, Test, Prerequisite, Classes
 *
 * and a field a spell does not use is left off. D-319 gave an older order
 * ending in `Restricted`; D-324 and D-345 replaced that with Prerequisite and
 * Classes, and 07 §9 is the current form.
 */

import { AZEROTH } from "../../config.mjs";
import {
  AREA_CHECK_ON, AREA_REMAINS_WHEN, AREA_TICK_KINDS, AREA_TICK_WHO, AREA_UNTIL, TICK_RATING_FROM, cleanAreaTick
} from "../../rules/area-ticks.mjs";
import { cleanAreaGround } from "../../rules/area-ground.mjs";
import { TICK_KINDS, TICK_UNTIL, TICK_WHEN, cleanTick } from "../../rules/ticks.mjs";
import { cleanSplash } from "../../rules/splash.mjs";
import {
  choiceField,
  descriptionField,
  identifierField,
  optionalNumberField,
  sourceField
} from "../common/fields.mjs";

const fields = foundry.data.fields;

export class SpellData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      identifier: identifierField(),
      // One lore paragraph, then the effect (D-319). The lore is exempt from
      // the rules register; the effect is not.
      description: descriptionField(),
      effect: descriptionField(),
      source: sourceField(),

      // A spell belongs to one of the eight SPELL schools (D-296, D-941). School
      // sets the list a class may learn from; the Ward that meets it is its
      // DAMAGE school (`damage.school` below), which for a Death spell is Shadow.
      school: choiceField(AZEROTH.spellSchools, { nullable: false, initial: "arcane" }),
      // Five tiers. Tier 5 is FOUND, never granted by level (D-297).
      tier: new fields.NumberField({ required: true, integer: true, initial: 1, min: 1, max: 5 }),

      // --- 07 §9's field run, in order ---
      mana: optionalNumberField({ min: 0 }),
      // **THE POOL THE ENTRY PRINTS ITS COST IN** (D-944; the lead on the Death Knight's
      // spells: *"they don't use mana"*): 07 prints **Runic Power** where an entry only
      // the Death Knight casts would print **Mana**, and the parser reads the number
      // into `mana` above with the pool named here. `mana` on every other spell, and
      // the parser emits the key only where it is not, so no stored spell changes and
      // a world copy reads the initial as its pack copy does (no migration). What a
      // caster PAYS is `rules/casting.mjs#spellPrice`'s, whatever is printed.
      // **AND VITAE, THE SOVEREIGN'S** (02 §7; the San'layn and Sovereign plan, V1; D-1240): 07 prints
      // **Vitae** on the 36 spells the Sovereign alone casts, and a choice list without it made the
      // model refuse the word and `migrateData` fold it back to Mana.
      // **AND ENERGY, THE DEMON HUNTER'S** (the Demon Hunter plan: *The DH-only spells print **Energy**
      // in the cost field*); migration 0.16.0 stamps a held copy whose pack copy prints it.
      costPool: new fields.StringField({ required: false, blank: false, initial: "mana", choices: () => ["mana", "runicPower", "vitae", "energy"] }),
      // **A BLOOD CURSE IS A TAG THE ENTRY STATES** (02 §7, *Blood curses*; D-1126, D-1241): true on
      // the eight spells whose effect says *This spell is a blood curse*, stamped by the parser, read by
      // `effects/sovereign-spells.mjs` to tag the effect a failure lays. False on every other spell.
      bloodCurse: new fields.BooleanField({ initial: false }),
      // 07's word for a timed cast too (O-351): `AZEROTH.spellActions` widens the ladder with `minute`.
      action: choiceField(AZEROTH.spellActions, { initial: "action" }),
      range: new fields.StringField({ required: false, blank: true, initial: "" }),
      target: new fields.StringField({ required: false, blank: true, initial: "" }),
      duration: new fields.SchemaField({
        // Instant, Sustained, or a span of time (D-317).
        kind: new fields.StringField({
          required: false, nullable: true, blank: false, initial: null,
          choices: () => ["instant", "sustained", "timed"]
        }),
        text: new fields.StringField({ required: false, blank: true, initial: "" })
      }),
      damage: new fields.SchemaField({
        // A spell's Damage Rating. Its Success Level does NOT add to it
        // (D-330) — SL gates riders and nothing else.
        rating: optionalNumberField({ min: 0 }),
        school: choiceField(AZEROTH.schools),
        // **THE DAMAGE TYPE WHERE IT IS NOT THE SCHOOL'S** (D-853): `physical` on a
        // Chronomancer's sand spell, `**Damage** 6 Physical` (07 §9; the lead:
        // *"sand school spells hsould deal physical damage, reduced by armor points
        // not ward"*), stamped by the parser. Null everywhere else, where the
        // damage is typed by `school` above - so no world copy needs a migration:
        // a stored school spell holds no `type` and reads null, as its pack copy
        // does. The doors that type a spell's damage read it in Phase 4.
        type: choiceField(AZEROTH.damageTypes),
        // **HALF ON A PASSED TEST** (the lead: *"Build it everywhere"*): 07's *and
        // half of that, rounded down, on a success*, read off the entry's own
        // sentence by the parser (`rules/resisted.mjs#halvesOnPass`). The card's
        // Apply lands the half on a creature whose Resist on that card passed.
        // Migration 0.12.26 stamps a world's spells off their pack copies.
        half: new fields.BooleanField({ initial: false }),
        // **NONE OF IT ON A PASSED TEST** (the B8a pass): 07's Rimebind, *On a failure it
        // takes 2 Frost damage* - the failure deals the Rating and a pass deals nothing,
        // read off the entry's own sentence by the parser (`rules/resisted.mjs#noneOnPass`).
        // The card's Apply lands nothing on a creature whose Resist on that card passed.
        // Migration 0.12.27 stamps a world's spells off their pack copies.
        onFail: new fields.BooleanField({ initial: false }),
        // **THE DAMAGE BYPASSES ARMOR AND WARD** (the B8a2 pass): 07's *The target takes 20
        // Nature damage, bypassing armor and Ward* on Stormfury and its eight kin, read off the
        // entry's own sentence by the parser (`rules/bypass.mjs#bypassesArmorAndWard`). The
        // card's mitigation takes neither Armor Points nor Ward off it
        // (`rules/mitigation.mjs#resolveDamage`'s `bypass`). Migration 0.12.28 stamps a
        // world's spells off their pack copies.
        bypass: new fields.BooleanField({ initial: false })
      }),
      test: new fields.SchemaField({
        // The Resilience the target makes against your Spell DC, if any.
        resilience: choiceField(AZEROTH.resiliences)
      }),
      // What the effect says it heals (D-625), read off the prose by
      // rules/healing.mjs: a number on the cast, a number at the start of
      // each of the target's turns, or a share of the damage dealt. 07
      // never raises healing by SL or tier, so the number is the number.
      heal: new fields.SchemaField({
        amount: optionalNumberField({ min: 0 }),
        perTurn: optionalNumberField({ min: 0 }),
        fromDamage: new fields.StringField({ required: false, nullable: true, blank: false, initial: null, choices: ["half", "all"] })
      }),
      // A spell you must already know to learn this one. A gate, not a note:
      // a spell inherits whatever restriction its prerequisite carries.
      prerequisite: new fields.StringField({ required: false, nullable: true, blank: false, initial: null }),
      // Every class that may learn it. Derived in the book from the school
      // heading narrowed by Restricted (D-324), so it can never disagree with
      // 07 §1's access table.
      classes: new fields.ArrayField(new fields.StringField(), { initial: [] }),

      // What casting costs BEYOND the Mana (07 §8). Sixteen spells say a
      // Health price in their own effect - *Casting it costs you 2 Health* -
      // and nothing read a word of it, so Doom Bolt was free (2026-09-07).
      cost: new fields.SchemaField({
        health: optionalNumberField({ min: 0 })
      }),

      // 07 §8: a tier 5 Fel or Shadow spell accrues 1 point of Corruption on
      // its own track when cast, unresisted (10 §3). Fel is always Fel; a
      // Shadow spell puts its point on Void or on Undeath and 07 says the
      // entry names which, so the track is STORED rather than guessed. Null
      // on every other spell, and on a Shadow spell whose entry names none.
      corruption: choiceField(AZEROTH.corruptionTracks),

      prepared: new fields.BooleanField({ initial: false }),

      // What the card can do after the cast (2026-09-06), seeded off the
      // effect by rules/spell-effects.mjs and stamped by the parser: a
      // lasting effect to lay on the targets (`active` where the spell
      // lasts, the changes and statuses the words state), a Rating against a
      // target in a condition (Ice Lance), and the conditions a failed
      // Resist Test lands. Empty where the words say nothing the system can do.
      applies: new fields.SchemaField({
        active: new fields.BooleanField({ initial: false }),
        changes: new fields.ArrayField(new fields.SchemaField({
          key: new fields.StringField({ required: true, blank: false }),
          type: new fields.StringField({ required: true, blank: false, initial: "add" }),
          value: new fields.StringField({ required: true, blank: true, initial: "" })
        }), { initial: [] }),
        statuses: new fields.ArrayField(new fields.StringField({ required: true, blank: false }), { initial: [] })
      }),
      rider: new fields.SchemaField({
        statuses: new fields.ArrayField(new fields.StringField({ required: true, blank: false }), { initial: [] }),
        rating: optionalNumberField({ min: 0 }),
        mode: new fields.StringField({ required: false, nullable: true, blank: false, initial: null, choices: ["replace", "add"] })
      }),
      onFail: new fields.SchemaField({
        resilience: choiceField(AZEROTH.resiliences),
        statuses: new fields.ArrayField(new fields.StringField({ required: true, blank: false }), { initial: [] })
      }),

      // AN AREA THAT STRIKES AT THE START OF A TURN (D-756), read off the
      // effect by `rules/area-ticks.mjs#readAreaTick` and stamped by the parser
      // on every spell - the whole shape, empty where the spell has none, so
      // the pack's key order is the model's. `rules/area-ticks.mjs` documents
      // each key; `AzerothCombat#_areaTicks` is what reads it at a turn.
      areaTick: new fields.SchemaField({
        who: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...AREA_TICK_WHO] }),
        // **THE DAMAGE'S TYPE**: a school, or a sand spell's `physical` (07 §9, D-864).
        damage: new fields.SchemaField({
          rating: optionalNumberField({ min: 0 }),
          school: choiceField(AZEROTH.damageTypes),
          // **A NUMBER THAT IS THE CASTER'S** (D-920's Death and Decay, D-1367's Shroud of Sorrow): kept only where
          // the descriptor names it - pruned before, so the item lost what the pack carried.
          ratingFrom: new fields.StringField({ required: false, blank: false, choices: [...TICK_RATING_FROM] }),
          // 07 §17's Shroud of Sorrow (D-1367): the Health the caster regains for each enemy the damage reaches, only
          // where the entry says so.
          drain: new fields.NumberField({ required: false, nullable: true, integer: true, min: 0 }),
          // 07 §16's Firewake (the spell audit; D-1714): the cast's own number where the area's is another, only where
          // the entry says so.
          castRating: new fields.NumberField({ required: false, nullable: true, integer: true, min: 0 })
        }),
        heal: optionalNumberField({ min: 0 }),
        against: new fields.ArrayField(new fields.SchemaField({
          kinds: new fields.ArrayField(new fields.StringField({ required: true, blank: false, choices: [...AREA_TICK_KINDS] }), { initial: [] }),
          // The subject a kind clause names for itself - Hallowed Ground's
          // *undead or demon enemy* - or "" where it names none (the lead,
          // 2026-09-26). A row stored before the key loads as "".
          who: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...AREA_TICK_WHO] }),
          rating: optionalNumberField({ min: 0 }),
          school: choiceField(AZEROTH.damageTypes),
          heal: optionalNumberField({ min: 0 }),
          instead: new fields.BooleanField({ initial: false })
        }), { initial: [] }),
        centre: new fields.StringField({ required: true, blank: false, initial: "area", choices: ["area", "self"] }),
        feet: optionalNumberField({ min: 0 }),
        onEnter: new fields.BooleanField({ initial: false }),
        test: new fields.SchemaField({
          resilience: choiceField(AZEROTH.resiliences)
        }),
        difficult: new fields.BooleanField({ initial: false }),
        lasts: new fields.SchemaField({
          rounds: optionalNumberField({ min: 1 })
        }),
        // D-757: what entering does, the Tests made in the area, what stands on
        // a creature while it remains, the growth and the retaliation. Every
        // leaf present on every spell, in `emptyAreaTick`'s order.
        enter: new fields.SchemaField({
          rating: optionalNumberField({ min: 0 }),
          school: choiceField(AZEROTH.damageTypes),
          once: new fields.BooleanField({ initial: false }),
          rounds: optionalNumberField({ min: 1 }),
          sl: optionalNumberField()
        }),
        checks: new fields.ArrayField(new fields.SchemaField({
          on: new fields.StringField({ required: true, blank: false, initial: "turn", choices: [...AREA_CHECK_ON] }),
          resilience: choiceField(AZEROTH.resiliences),
          where: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", "centre"] }),
          gate: new fields.StringField({ required: true, blank: true, initial: "" }),
          exempt: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", "caster"] }),
          fail: new fields.SchemaField({
            rating: optionalNumberField({ min: 0 }),
            school: choiceField(AZEROTH.damageTypes),
            statuses: new fields.ArrayField(new fields.StringField({ required: true, blank: false }), { initial: [] }),
            bane: new fields.StringField({ required: true, blank: true, initial: "" }),
            until: new fields.StringField({ required: true, blank: true, initial: "", choices: [...AREA_UNTIL] }),
            lose: new fields.BooleanField({ initial: false }),
            kinds: new fields.ArrayField(new fields.SchemaField({
              kinds: new fields.ArrayField(new fields.StringField({ required: true, blank: false, choices: [...AREA_TICK_KINDS] }), { initial: [] }),
              not: new fields.BooleanField({ initial: false }),
              statuses: new fields.ArrayField(new fields.StringField({ required: true, blank: false }), { initial: [] })
            }), { initial: [] }),
            // *On a failure it does not cross* (07's Ring of Fire and Stormwall; the B9a
            // pass): put back on its own side of the edge.
            stop: new fields.BooleanField({ initial: false }),
            // 07 §12's Withering Sands: the Decay a failure lays (D-865).
            decay: optionalNumberField({ min: 0 }),
            // 07 §14's Pall of Whispers: *and cannot take a Reaction until the start of its next turn* (slice VC-C).
            noReaction: new fields.BooleanField({ initial: false }),
            // 07 §14's The Deep Rises: *is pulled 10 feet toward the centre* on a failure (slice VC-C). No feet is no move.
            forced: new fields.SchemaField({
              feet: optionalNumberField({ min: 0 }),
              toward: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", "toward", "away"] })
            })
          }),
          success: new fields.SchemaField({
            statuses: new fields.ArrayField(new fields.StringField({ required: true, blank: false }), { initial: [] }),
            until: new fields.StringField({ required: true, blank: true, initial: "", choices: [...AREA_UNTIL] }),
            // Ring of Fire's *on a success it crosses and takes 5 Fire damage* (the B9a pass).
            rating: optionalNumberField({ min: 0 }),
            school: choiceField(AZEROTH.damageTypes),
            // 07 §14's The Deep Rises: *On a success it takes half of that, rounded down* (slice VC-C).
            half: new fields.BooleanField({ initial: false })
          }),
          // **THE B9a PASS'S TWO** (the lead: *"Build the triggers"*): Frozen Rune's *The
          // first creature to enter the space* - once an area, ever - and the creatures
          // named at the cast a row spares (Ring of Fire, Blackout, The Deep). The model
          // keeps them, or a spell embedded off the pack drops them and the door that
          // reads them reads nothing.
          first: new fields.BooleanField({ initial: false }),
          spares: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", "named"] }),
          // 07 §12's two (D-864): Time Trap's *first enemy* and Shifting Hours' *A creature
          // you choose*, the creatures named at the cast alone.
          who: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", "enemy"] }),
          picks: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", "named"] }),
          // The Voidcaller's two (07 §14; slice VC-C): Gaze of C'Thun's *and can see the eye* spares a Blinded
          // creature, and *A creature with no mind is unaffected* spares a mindless one.
          sees: new fields.BooleanField({ initial: false }),
          mindless: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", "spared"] }),
          // 07's Mana Void (slice SB-C): *once each turn* - one Test a creature a turn, entry and turn start together
          // (`effects/area-strikes.mjs#postAreaTest`). The model keeps it, or the embedded spell asks at every entry.
          once: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", "turn"] })
        }), { initial: [] }),
        remains: new fields.ArrayField(new fields.SchemaField({
          when: new fields.StringField({ required: true, blank: false, initial: "inside", choices: [...AREA_REMAINS_WHEN] }),
          who: new fields.StringField({ required: true, blank: false, initial: "creature", choices: [...AREA_TICK_WHO] }),
          kinds: new fields.ArrayField(new fields.StringField({ required: true, blank: false, choices: [...AREA_TICK_KINDS] }), { initial: [] }),
          exceptKinds: new fields.ArrayField(new fields.StringField({ required: true, blank: false, choices: [...AREA_TICK_KINDS] }), { initial: [] }),
          gear: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", "metal"] }),
          bane: new fields.StringField({ required: true, blank: true, initial: "" }),
          ward: new fields.SchemaField({
            schools: new fields.ArrayField(new fields.StringField({ required: true, blank: false }), { initial: [] }),
            amount: optionalNumberField({ min: 0 })
          }),
          boonAgainst: new fields.ArrayField(new fields.StringField({ required: true, blank: false }), { initial: [] }),
          speed: optionalNumberField(),
          healing: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", "half"] }),
          standFree: new fields.BooleanField({ initial: false }),
          // 07's Ley Circle (slice SB-C): *Ward 2 against the school you name* - the row's Ward takes the school named
          // at the cast (`named-school.mjs#namedAreaTick`). The model keeps it, or the embedded spell wards nothing.
          wardNamed: new fields.BooleanField({ initial: false })
        }), { initial: [] }),
        grows: optionalNumberField({ min: 1 }),
        // Hoarfrost's ceiling, the radius in feet its growth stops at (the spell audit; D-1713). Null for every
        // other spell, and for a document stored before the key, which grows as it did.
        growsMax: optionalNumberField({ min: 1 }),
        excludesCaster: new fields.BooleanField({ initial: false }),
        retaliate: new fields.BooleanField({ initial: false }),
        reason: new fields.StringField({ required: true, blank: true, initial: "" })
      }),

      // WHERE THE SPELL MAKES THE GROUND DIFFICULT, AND WHETHER ITS TARGET
      // IGNORES IT (D-757), read one sentence at a time by
      // `rules/area-ground.mjs#readAreaGround` and stamped by the parser on
      // every spell. The Region behavior the GM's reconciler lays reads it off
      // the placed area's record; the laid effect's `ignoresGround` flag reads
      // `ignores`.
      areaGround: new fields.SchemaField({
        difficult: new fields.BooleanField({ initial: false }),
        lasts: new fields.SchemaField({
          rounds: optionalNumberField({ min: 1 })
        }),
        // "target": the ground at a single target, which the cast places on the creature
        // (stage 3B of the Chromatic Champion plan; `rules/area-ground.mjs#targetGroundOf`).
        from: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", "landing", "target"] }),
        // 07 §12's Sandtrap: *for each creature you choose as you cast* - the creatures
        // named at the cast alone (D-864). "enemy": the Necromancer's Field of Bones, *Difficult
        // ground for your enemies* - widened choices only, so no stored spell needs a migration.
        who: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", "named", "enemy"] }),
        ignores: new fields.BooleanField({ initial: false }),
        reason: new fields.StringField({ required: true, blank: true, initial: "" })
      }),

      // DAMAGE OR HEALING LAID ON A CREATURE THAT LANDS AT THE START OF EACH OF
      // ITS TURNS (D-770; O-144), read off the effect by `rules/ticks.mjs#readTick`
      // and stamped by the parser on every spell - the whole shape, empty where
      // the spell has none. The card's Apply lays it on the creature's effect;
      // `AzerothCombat#_turnTicks` lands it. `rules/ticks.mjs` documents each key.
      tick: new fields.SchemaField({
        kind: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...TICK_KINDS] }),
        type: choiceField(AZEROTH.damageTypes),
        amount: new fields.StringField({ required: true, blank: true, initial: "" }),
        rounds: optionalNumberField({ min: 1 }),
        until: new fields.StringField({ required: true, blank: true, initial: "", choices: [...TICK_UNTIL] }),
        when: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...TICK_WHEN] }),
        hit: new fields.BooleanField({ initial: false }),
        sl: optionalNumberField(),
        spellpower: new fields.BooleanField({ initial: false }),
        // A RISING tick (07's Agonizing Flames, D-1500): the rise a landing and the cap,
        // an expression worked out at the cast. Empty on every other spell.
        ramp: new fields.SchemaField({
          step: optionalNumberField({ min: 1 }),
          max: new fields.StringField({ required: true, blank: true, initial: "" })
        }),
        reason: new fields.StringField({ required: true, blank: true, initial: "" })
      }),

      // WHAT THE SPELL DEALS AROUND ITS TARGET, A TEST AT A TIME (07's Stormfury: *Every
      // creature within 15 feet of it makes a Reflex Resilience Test against your Spell DC
      // or takes 10 Nature damage*; the B8a pass), read off the effect by
      // `rules/splash.mjs#readSplash` and stamped by the parser on every spell - the whole
      // shape, empty where the spell has none. `castSpell` posts each creature inside an
      // area Test card; `reason` names what stays the table's. Migration 0.12.27 stamps a
      // world's spells off their pack copies.
      splash: new fields.SchemaField({
        feet: optionalNumberField({ min: 0 }),
        rating: optionalNumberField({ min: 0 }),
        school: choiceField(AZEROTH.damageTypes),
        resilience: choiceField(AZEROTH.resiliences),
        reason: new fields.StringField({ required: true, blank: true, initial: "" })
      })
    };
  }

  /**
   * A stored `mode` outside the enum would refuse the document; it is nulled
   * here (CLAUDE.md §15). And the area's tick is cleaned KEY BY KEY at every
   * depth (D-756): this runs over a partial update as readily as over a whole
   * document, and a guard that rebuilt `areaTick` would write nulls over every
   * key the update did not name.
   */
  static migrateData(source) {
    // The printed cost's pool (D-944): a word the choices lack is Mana, and only
    // where the key is PRESENT, since this runs over partial updates too (D-671).
    if (source && typeof source === "object" && "costPool" in source && !["mana", "runicPower", "vitae", "energy"].includes(source.costPool)) source.costPool = "mana";
    if (source?.rider && source.rider.mode !== undefined && source.rider.mode !== null && !["replace", "add"].includes(source.rider.mode)) source.rider.mode = null;
    if (source && typeof source === "object" && "areaTick" in source) {
      if (source.areaTick && typeof source.areaTick === "object" && !Array.isArray(source.areaTick)) cleanAreaTick(source.areaTick);
      else delete source.areaTick;
    }
    // The ground (D-757), cleaned the same way: only the keys handed in.
    if (source && typeof source === "object" && "areaGround" in source) {
      if (source.areaGround && typeof source.areaGround === "object" && !Array.isArray(source.areaGround)) cleanAreaGround(source.areaGround);
      else delete source.areaGround;
    }
    // And the creature's tick (D-770), the same way.
    if (source && typeof source === "object" && "tick" in source) {
      if (source.tick && typeof source.tick === "object" && !Array.isArray(source.tick)) cleanTick(source.tick);
      else delete source.tick;
    }
    // And the splash around the target (the B8a pass), only the keys handed in.
    if (source && typeof source === "object" && "splash" in source) {
      if (source.splash && typeof source.splash === "object" && !Array.isArray(source.splash)) cleanSplash(source.splash);
      else delete source.splash;
    }
    return super.migrateData(source);
  }

  /** Sustaining costs 1 Power at the start of each of your turns (D-355). */
  get isSustained() {
    return this.duration.kind === "sustained";
  }

  /**
   * Whether Spellpower applies. **At every tier** (07 §9; D-2220, the lead's
   * ruling 13, which struck *from tier 3 up*), a damaging spell deals 1 more
   * damage per point of Spellpower in its school. On a damage-over-time spell it
   * raises the ongoing damage, not the initial hit. Healing is never raised.
   */
  get takesSpellpower() {
    return this.damage.rating !== null;
  }
}
