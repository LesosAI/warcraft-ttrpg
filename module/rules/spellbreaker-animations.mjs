/**
 * **WHAT THE SPELLBREAKER'S SPELLS LOOK LIKE AND SOUND LIKE** (the three-classes plan, slice SB-C; 07, Arcane,
 * *Restricted Spellbreaker*). D-723 to D-730 are the standing rules, and `voidcaller-animations.mjs` is the shape. Pure
 * data, no Foundry imports. Two tables the animation tables spread into their own:
 *
 *  - `SB_SPELL_ANIMATIONS`: a row for each of the class's three tier 1 spells, into
 *    `animation-table.mjs#SPELL_ANIMATIONS`, whose census holds every tier 1 spell to a row and a reviewed direction
 *    (`SB_DIRECTION_GROUPS`, spread into `tools/animation/directions.mjs#DIRECTION_GROUPS`);
 *  - `SB_EXPANDED_SPELL_ANIMATIONS`: a row for each of its five spells above tier 1, into
 *    `spell-animation-expansion.mjs#EXPANDED_SPELL_ANIMATIONS`.
 *
 * The five Arcane spells the Spellbreaker shares with the Mage (Amplify Magic, Detect Magic, Dampen Magic, Mana
 * Lattice, Nullify) keep the rows they already play.
 *
 * The grammar is the table's own: a row is `{cues, loop?}`, **a cue fires on an EVENT and a loop stands while the
 * world holds its STATE** (D-729): Ley Circle's runes and Mana Void's grey stand on their Region while the Sustain is
 * held, so the reconciler ends each with the Sustain and no code here ends anything. A failed Casting Test never
 * animates (D-756), and a mark that waits on a creature's failed Test plays on `resist`. **A loop on a Region lies
 * under the tokens** (D-2211), and so does a ground clip a cue plays on a placed area; a brief pulse flashes over
 * them. **Every asset is a full leaf key held against `tools/animation/assets.json`** (D-723), JB2A's or PSFX's, none
 * of Jinker's pack (D-727). **Every cue carries a sound step.** **Every number is a starting value**, to be tuned on
 * the lead's review of rendered frames.
 *
 * The colours: the Spellbreaker's craft is Silvermoon's and Dalaran's violet and pale blue, so its files are JB2A's
 * blue, blue-purple and purple as shipped, with no recolour of its own.
 */

/** An effect step. */
const fx = (asset, options = {}) => Object.freeze({ kind: "effect", asset, ...options });
/** A sound step. */
const snd = (asset, options = {}) => Object.freeze({ kind: "sound", asset, ...options });
/** A cue. */
const cue = (trigger, steps) => Object.freeze({ trigger, steps: Object.freeze(steps) });
/** A loop. */
const loop = (binding, layers) => Object.freeze({ binding, layers: Object.freeze(layers) });

/* ------------------------------------------------------------------ */
/*  Shared looks                                                       */
/* ------------------------------------------------------------------ */

const STRANDS = "psfx.ranged-magic.generic.energy-strands.001";
const ARCANE_HIT = "psfx.impacts.magicaleffects.generic.002.001";
const SHIELD_UP = "psfx.1st-level-spells.shield-spell.intro.v1.003";
const BOON = "psfx.conditions.boon.002.01";
const PSYCHIC_HIT = "psfx.impacts.magicaleffects.psychic";
const SPARK = "psfx.cantrips.shocking-grasp.v1.002";
const MISSILE = "psfx.1st-level-spells.magic-missile.v1";

const STRAND = "jb2a.energy_strands.range.standard.purple.01";
const CHAIN = "jb2a.markers.chain.spectral_standard.complete.02.blue";
const PANE = "jb2a.shield.01.intro.blue";
const RING_BURST = "jb2a.template_circle.out_pulse.02.burst.bluewhite";
const STATIC = "jb2a.static_electricity.01.blue";
const SPARK_LINE = "jb2a.chain_lightning.secondary.blue";
const SIGN_IN = "jb2a.magic_signs.circle.02.abjuration.intro.blue";
const SIGN_LOOP = "jb2a.magic_signs.circle.02.abjuration.loop.blue";
const ABJURE = "jb2a.magic_signs.circle.02.abjuration.complete.blue";
const SHIMMER = "jb2a.shimmer.01.blue";
const GREY = "jb2a.darkness.black";
const INPULSE = "jb2a.extras.tmfx.inpulse.circle.01.normal";

/** The small blue sign at the caster's hand as a spell is spoken, and a murmur of power. */
const spoken = (sound = MISSILE) => [fx(ABJURE, { place: "source", scale: 0.35 }), snd(sound, { volume: 0.4 })];

/** A mark on the creature that failed, and a sound with it. */
const failed = (asset, sound = ARCANE_HIT, scale = 0.6) => cue("resist", [fx(asset, { place: "resisted", scale }), snd(sound, { volume: 0.5 })]);

/* ------------------------------------------------------------------ */
/*  The three tier 1 spells                                            */
/* ------------------------------------------------------------------ */

export const SB_SPELL_ANIMATIONS = Object.freeze({
  // A violet thread from the caster's hand to the creature; spectral chains on its hands only where it failed.
  "mana-fetter": {
    cues: [
      cue("cast", [fx(STRAND, { place: "source>target", travel: "stretch", opacity: 0.8 }), snd(STRANDS, { volume: 0.45 })]),
      failed(CHAIN, ARCANE_HIT, 0.5)
    ]
  },
  // A pane of pale blue light snapping up in front of the creature a moment before the spell arrives.
  "quick-ward": {
    cues: [cue("cast", [fx(PANE, { place: "target", scale: 0.6 }), snd(SHIELD_UP, { volume: 0.5 })])]
  },
  // A pale ring breaking outward from the caster across its own 10 feet (twenty across); a crackle of lost power on
  // each enemy that failed.
  "mana-pulse": {
    cues: [
      cue("cast", [fx(RING_BURST, { place: "source", sizeFt: 20, opacity: 0.85 }), snd(ARCANE_HIT, { volume: 0.55 })]),
      failed(STATIC, SPARK, 0.5)
    ]
  }
});

/**
 * **THE DIRECTION FOR EACH TIER 1 SPELL**, by the name 07 prints, in `DIRECTION_GROUPS`' shape: the loop rule in
 * `animation-table.test.mjs` is re-derived from these words and the pack, and each of the three says its picture is
 * brief, so none stands.
 */
export const SB_DIRECTION_GROUPS = Object.freeze([
  ["Mana Fetter", "A brief violet thread from the caster's hand to the creature; spectral chains on its hands only where it failed. The price it pays is a line on the card."],
  ["Quick Ward", "A brief pane of pale blue light snapping up in front of the creature a moment before the spell arrives; the Ward itself is a number on its sheet."],
  ["Mana Pulse", "A brief pale ring breaking outward from the caster across its own 10 feet; a crackle of lost power only on an enemy that failed."]
]);

/* ------------------------------------------------------------------ */
/*  The five above tier 1                                              */
/* ------------------------------------------------------------------ */

export const SB_EXPANDED_SPELL_ANIMATIONS = Object.freeze({
  /* ---- tier 2 ---- */
  // A ring of blue runes burning into the placed ground, under the tokens, and standing there while the Sustain is
  // held.
  "ley-circle": {
    cues: [
      cue("cast", spoken()),
      cue("region", [fx(SIGN_IN, { place: "region", area: 1, below: true }), snd(BOON, { volume: 0.5 })])
    ],
    loop: loop("sustain-region", [fx(SIGN_LOOP, { place: "region", area: 1, opacity: 0.45, below: true })])
  },
  // A violet thread running from the creature's chest back to the caster's blade, both on a failure and a success.
  "sapping-thread": {
    cues: [cue("cast", [fx(STRAND, { place: "target>source", travel: "stretch", opacity: 0.85 }), snd(STRANDS, { volume: 0.5 })])]
  },
  // A spark jumping from the caster to the creature's hand mid-gesture, and a crackle where it bites.
  "mana-rebuke": {
    cues: [
      cue("cast", [
        fx(SPARK_LINE, { place: "source>target", travel: "stretch" }),
        fx(STATIC, { place: "target", scale: 0.5, delay: 250 }),
        snd(SPARK, { volume: 0.55 })
      ])
    ]
  },
  /* ---- tier 3 ---- */
  // A fine blue shimmer settling over each ally named and fading.
  "shared-ward": {
    cues: [cue("cast", [fx(SHIMMER, { place: "targets", scale: 1.1 }), snd(SHIELD_UP, { volume: 0.5 })])]
  },
  // The light inside the placed area drawn in and greyed, under the tokens, and the grey standing there while the
  // Sustain is held.
  "mana-void": {
    cues: [
      cue("cast", spoken(PSYCHIC_HIT)),
      cue("region", [fx(INPULSE, { place: "region", area: 1, opacity: 0.7 }), snd(PSYCHIC_HIT, { volume: 0.5 })])
    ],
    loop: loop("sustain-region", [fx(GREY, { place: "region", area: 1, opacity: 0.4, below: true })])
  }
});

/* ------------------------------------------------------------------ */
/*  04's talents (agent SB-B)                                          */
/* ------------------------------------------------------------------ */

/**
 * **THE TALENTS THAT DO SOMETHING ON THE BOARD**, keyed by the talent's slug: each is a Use a talent grants, and its card
 * is filed under the granting talent (`animation-records.mjs#featureKeyOf`). Spread into
 * `animation-table.mjs#FEATURE_ANIMATIONS`. Every cue carries a sound step; every other talent is in
 * `SB_TALENT_NO_ROW` with its quiet reason.
 */
export const SB_TALENT_ANIMATIONS = Object.freeze({
  // Silencing Strike: spectral chains closing on the creature's hands as the Spellcharge is spent.
  "silencing-strike": {
    cues: [cue("use", [fx(CHAIN, { place: "targets", scale: 0.5 }), snd(ARCANE_HIT, { volume: 0.5 })])]
  },
  // Break the Caster: a crackle of torn power on the creature, a pale ring breaking from it.
  "break-the-caster": {
    cues: [cue("use", [
      fx(STATIC, { place: "targets", scale: 0.7 }),
      fx(RING_BURST, { place: "targets", scale: 0.6, delay: 200, opacity: 0.8 }),
      snd(SPARK, { volume: 0.55 })
    ])]
  },
  // Release the Hoard: the held Spellcharge breaking outward from the Spellbreaker across its own 10 feet.
  "release-the-hoard": {
    cues: [cue("use", [fx(RING_BURST, { place: "source", sizeFt: 20, opacity: 0.9 }), snd(ARCANE_HIT, { volume: 0.6 })])]
  },
  // Lend the Charge: a violet thread from the Spellbreaker to the creature, and a fine shimmer settling on it.
  "lend-the-charge": {
    cues: [cue("use", [
      fx(STRAND, { place: "source>target", travel: "stretch", opacity: 0.75 }),
      fx(SHIMMER, { place: "targets", scale: 1, delay: 250 }),
      snd(SHIELD_UP, { volume: 0.45 })
    ])]
  },
  // Bastion of Dalaran: a pane of pale blue light snapping up in front of the Spellbreaker.
  "bastion-of-dalaran": {
    cues: [cue("use", [fx(PANE, { place: "source", scale: 0.8 }), snd(SHIELD_UP, { volume: 0.55 })])]
  },
  // Shield of Dalaran: a ring of blue runes breaking outward across the shield's 20 feet, and a pane on the Spellbreaker.
  "shield-of-dalaran": {
    cues: [cue("use", [
      fx(RING_BURST, { place: "source", sizeFt: 40, opacity: 0.6 }),
      fx(PANE, { place: "source", scale: 1, delay: 150 }),
      snd(BOON, { volume: 0.55 })
    ])]
  }
});

/**
 * **THE DIRECTION FOR EACH TALENT ROW**, spread into `tools/animation/directions.mjs#FEATURE_DIRECTION_GROUPS` as
 * `[key, text]` pairs. Every one is brief: no talent row stands a loop.
 */
export const SB_TALENT_DIRECTIONS = Object.freeze([
  ["silencing-strike", "Brief spectral chains closing on the creature's hands as the Spellcharge is spent, with an arcane strike."],
  ["break-the-caster", "A brief crackle of torn power on the creature and a pale ring breaking from it, with a spark."],
  ["release-the-hoard", "A brief pale ring breaking outward from the Spellbreaker across its own 10 feet as the held Spellcharge is released."],
  ["lend-the-charge", "A brief violet thread from the Spellbreaker to the creature and a fine shimmer settling on it."],
  ["bastion-of-dalaran", "A brief pane of pale blue light snapping up in front of the Spellbreaker."],
  ["shield-of-dalaran", "A brief ring of blue runes breaking outward across the shield's 20 feet, and a pane of light on the Spellbreaker."]
]);

/**
 * **WHAT HAS NO ROW, AND WHY**: every Spellbreaker talent that plays nothing of its own, each with its quiet reason. A
 * passive changes a number, a Test or a dialog line; a door that already plays another row says which.
 */
export const SB_TALENT_NO_ROW = Object.freeze({
  /* Magebane */
  "deep-burn": "passive: Feedback Strike's Power lost, a number on the attack card",
  "hunt-the-caster": "passive: extra damage on the attack card",
  "weave-reader": "a whisper of the school and tier, and a Boon on the Siphon's Casting Test; no picture",
  "mana-tap": "passive: Mana regained, a line on the attack card",
  "casters-pursuit": "a move toward the caster, the token's own movement",
  "spell-snatch": "a line on the attack card; the effect moved is the effect's own",
  overdraw: "passive: Arcane damage on the attack card",
  "bound-thrall": "passive: Control Magic's reach and Bane, numbers on its card",
  recoil: "passive: damage through the one strike door, a line on the Siphon's card",
  "hungering-steel": "passive: the Spellcharge cap, a number on the sheet",
  /* Nullblade */
  "turned-magic": "passive: Spellstrike's damage, a number on the attack card",
  "hardened-by-magic": "passive: a Ward on the sheet",
  "piercing-return": "passive: Ward ignored, a number on the attack card",
  "null-presence": "passive: an enemy's price, a number on its cast",
  "ready-catch": "passive: the Siphon's Mana, a number on its card",
  "twin-schools": "passive: a second school in Spellstrike's chooser",
  "magic-eater": "passive: Health regained, a line on the Siphon's card",
  "dead-zone": "passive: a Bane line on the caster's dialog",
  "brimming-steel": "passive: Spellstrike's reach, a number in its chooser",
  "spellproof-mind": "passive: a Boon on the Resist and a refused condition, lines on the roll and the card",
  "edge-of-nothing": "passive: Ward ignored, and an effect ended in a line on the attack card",
  /* Violet Warden */
  "step-into-the-spell": "the Siphon's own card; the spell lands on the Spellbreaker or stops there",
  "stolen-ward": "passive: a Ward on the sheet",
  "warding-drill": "passive: Quick Ward's Ward, which the spell's own row draws (`quick-ward`)",
  "braced-against-magic": "passive: damage taken off the card's row",
  "circle-keeper": "a second school at Ley Circle's cast; the spell's own row draws the circle (`ley-circle`)",
  "warding-presence": "passive: a Ward laid by the aura door, a number on each ally's sheet",
  "answering-ward": "a Boon on an ally's Resist, a line on the roll",
  "anchor-the-circle": "Ley Circle's own Region, attached to the Spellbreaker; the spell's own row draws it (`ley-circle`)",
  "deep-wards": "passive: the Ward of Quick Ward, Ley Circle and Shared Ward, numbers their own rows draw"
});
