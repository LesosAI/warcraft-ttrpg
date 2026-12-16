/**
 * **WHAT THE VOIDCALLER'S SPELLS LOOK LIKE AND SOUND LIKE** (the three-classes plan, VC-C; 07 §14, *Restricted
 * Voidcaller*). D-723 to D-730 are the standing rules, and `demon-hunter-animations.mjs` is the shape. Pure data, no
 * Foundry imports. Three tables the animation tables spread into their own:
 *
 *  - `VC_FILTERS`: the void's purple washes, into `animation-table.mjs#FILTERS`;
 *  - `VC_SPELL_ANIMATIONS`: a row for each of the class's eight tier 1 spells, into
 *    `animation-table.mjs#SPELL_ANIMATIONS`, whose census holds every tier 1 spell to a row and a reviewed direction
 *    (`VC_DIRECTION_GROUPS`, spread into `tools/animation/directions.mjs#DIRECTION_GROUPS`);
 *  - `VC_EXPANDED_SPELL_ANIMATIONS`: a row for each of its twenty spells above tier 1, into
 *    `spell-animation-expansion.mjs#EXPANDED_SPELL_ANIMATIONS`.
 *
 * The 27 Shadow spells the Voidcaller shares with the Priest and the Warlock keep the rows they already play.
 *
 * The grammar is the table's own: a row is `{cues, loop?}`, **a cue fires on an EVENT and a loop stands while the
 * world holds its STATE** (D-729): Lidless Watch's eyes stand on the caster while the Sustain is held, and the four
 * held areas (Pall of Whispers, The Ground Opens, The Deep Rises, Gaze of C'Thun) stand on their Region, so the
 * reconciler ends each with the Sustain and no code here ends anything. A failed Casting Test never animates (D-756),
 * and a condition's picture waits for the creature's own failed Test (`resist`). **A loop on a Region lies under the
 * tokens** (D-2211), and so does a ground clip a cue plays on a placed area (tentacles, a black hole, cracked
 * ground); a brief pulse flashes over them. **Every asset is a full leaf key held against
 * `tools/animation/assets.json`** (D-723), JB2A's or PSFX's, none of Jinker's pack (D-727). **Every cue carries a
 * sound step.** **Every number is a starting value**, to be tuned on the lead's review of rendered frames.
 *
 * The colours: the void is purple. JB2A ships its tentacles, fear and horror markers and illusion signs purple
 * already; a near-white pulse takes the table's own `PSYCHIC` tint, and a green file (the eyes) turns purple through
 * `PURPLE_G`.
 */

/** An effect step. */
const fx = (asset, options = {}) => Object.freeze({ kind: "effect", asset, ...options });
/** A sound step. */
const snd = (asset, options = {}) => Object.freeze({ kind: "sound", asset, ...options });
/** A cue. */
const cue = (trigger, steps) => Object.freeze({ trigger, steps: Object.freeze(steps) });
/** A loop. */
const loop = (binding, layers) => Object.freeze({ binding, layers: Object.freeze(layers) });

/**
 * **THE VOIDCALLER'S RECOLOURS**, spread into `animation-table.mjs#FILTERS` beside the other classes'. A tint
 * MULTIPLIES, so it suits a near-white file.
 */
export const VC_FILTERS = Object.freeze({
  /** A near-white file washed the deep void purple of the Old Gods' whispers. */
  VC_VOID: Object.freeze({ tint: "#7b3fd0", brightness: 0.9 }),
  /** A coloured file pulled darker and toward purple: the deep under the ground. */
  VC_DEEP: Object.freeze({ hue: 40, saturate: -0.2, brightness: 0.55 })
});

/* ------------------------------------------------------------------ */
/*  Shared looks                                                       */
/* ------------------------------------------------------------------ */

const WHISPER_F = "psfx.incantations.whispers.fem.001.forward.standard.004";
const WHISPER_M = "psfx.incantations.whispers.masc.001.forward.standard.006";
const RASP = "psfx.cantrips.toll-the-dead.rasping-whispers.001";
const DISSONANT = "psfx.1st-level-spells.dissonant-whispers.v1.002";
const SLIVER = "psfx.cantrips.mind-sliver.v1";
const PSYCHIC_HIT = "psfx.impacts.magicaleffects.psychic";
const NECROTIC = "psfx.impacts.magicaleffects.necrotic";
const BLUNT = "psfx.impacts.bludgeoning.v1";
const STRANDS = "psfx.ranged-magic.generic.energy-strands.001";
const SLEEP = "psfx.1st-level-spells.sleep.v1.001";
const STEP_IN = "psfx.2nd-level-spells.misty-step.v1.intro.generic";
const SHIELD = "psfx.1st-level-spells.shield-spell.intro.v1.003";
const DEEP_VOICE = "psfx.incantations.masculine.002.demonic.harm.004";

const INPULSE = "jb2a.extras.tmfx.inpulse.circle.01.normal";
const OUTPULSE = "jb2a.extras.tmfx.outpulse.circle.02.normal";
const INFLOW = "jb2a.extras.tmfx.inflow.circle.01";
const STRAND = "jb2a.energy_strands.range.standard.purple.01";
const FEAR = "jb2a.markers.fear.dark_purple.01";
const HORROR = "jb2a.markers.horror.purple.01";
const STUN = "jb2a.markers.stun.purple.01";
const TENTACLES = "jb2a.black_tentacles.dark_purple";
const ARMS = "jb2a.arms_of_hadar.dark_purple";
const DARKNESS = "jb2a.darkness.black";
const EYE = "jb2a.eyes.01.dark_green.single";
const EYES_FEW = "jb2a.eyes.01.dark_green.few";
const EYES_MANY = "jb2a.eyes.01.dark_green.many";
const CHARM = "jb2a.magic_signs.rune.enchantment.complete.pink";
const ILLUSION = "jb2a.magic_signs.rune.illusion.complete.purple";
const BLACK_HOLE = "jb2a.celestial_bodies.black_hole.001.8x8.outward.complete.blue";
const CRACK = "jb2a.impact.ground_crack.01.orange";
const SLEEP_SIGN = "jb2a.sleep.symbol.dark_pink";
const SHIMMER = "jb2a.shimmer.01.blue";
const STEP = "jb2a.misty_step.01.blue";
const RING_LOOP = "jb2a.template_circle.out_pulse.02.loop.bluewhite";

/** The whisper at the caster's mouth as a spell is spoken: a small purple sign and a murmur. */
const spoken = (sound = WHISPER_F) => [fx(ILLUSION, { place: "source", scale: 0.4 }), snd(sound, { volume: 0.45 })];

/** A mark on the creature that failed, and a sound with it. */
const failed = (asset, sound = PSYCHIC_HIT, scale = 0.6) => cue("resist", [fx(asset, { place: "resisted", scale }), snd(sound, { volume: 0.5 })]);

/* ------------------------------------------------------------------ */
/*  The eight tier 1 spells                                            */
/* ------------------------------------------------------------------ */

export const VC_SPELL_ANIMATIONS = Object.freeze({
  // A purple pulse closing on the creature's mind; the fear mark only on a creature that failed.
  "unsound-word": {
    cues: [
      cue("cast", [fx(INPULSE, { place: "target", scale: 0.7, filter: "PSYCHIC" }), snd(DISSONANT, { volume: 0.5 })]),
      failed(FEAR)
    ]
  },
  // A thin purple strand from the caster's mouth to the creature's ear; the gnawing only on a creature that failed.
  "gnawing-whisper": {
    cues: [
      cue("cast", [fx(STRAND, { place: "source>target", travel: "stretch", opacity: 0.8 }), snd(WHISPER_F, { volume: 0.5 })]),
      failed(HORROR, RASP)
    ]
  },
  // The spoken sign; dark tentacles closing on the creature only where it failed (the pull is its own move).
  "clutching-dark": {
    cues: [
      cue("cast", spoken(WHISPER_M)),
      failed(TENTACLES, BLUNT, 0.45)
    ]
  },
  // Purple eyes opening across the caster, and a few staying open for as long as the Sustain is held.
  "lidless-watch": {
    cues: [cue("cast", [fx(EYES_MANY, { place: "source", scale: 0.6, filter: "PURPLE_G" }), snd(WHISPER_F, { volume: 0.45 })])],
    loop: loop("sustain-self", [fx(EYES_FEW, { place: "holder", scale: 0.5, filter: "PURPLE_G", opacity: 0.6 })])
  },
  // A shudder of purple rolling across the placed area; the fear mark only on a creature that failed.
  shudder: {
    cues: [
      cue("cast", spoken()),
      cue("region", [fx(OUTPULSE, { place: "region", area: 1, filter: "PSYCHIC" }), snd(SLIVER, { volume: 0.5 })]),
      failed(FEAR)
    ]
  },
  // A warm pink sign at the creature as the friendly words land; the charm only on a creature that failed.
  "false-friend": {
    cues: [
      cue("cast", spoken(WHISPER_F)),
      failed(CHARM, WHISPER_F, 0.5)
    ]
  },
  // A single eye opening over the creature; the dark across its sight only where it failed.
  glimpse: {
    cues: [
      cue("cast", [fx(EYE, { place: "target", scale: 0.5, filter: "PURPLE_G" }), snd(WHISPER_M, { volume: 0.45 })]),
      failed(DARKNESS, NECROTIC, 0.35)
    ]
  },
  // The creature's thoughts drawn out as a faint purple inflow; what the caster hears is the GM's.
  "overheard-thoughts": {
    cues: [cue("cast", [fx(INFLOW, { place: "target", scale: 0.6, filter: "VC_VOID" }), snd(WHISPER_M, { volume: 0.4 })])]
  }
});

/**
 * **THE DIRECTION FOR EACH TIER 1 SPELL**, by the name 07 prints, in `DIRECTION_GROUPS`' shape: the loop rule in
 * `animation-table.test.mjs` is re-derived from these words and the pack, so Lidless Watch alone says its picture
 * stands, and every other says it passes or only shows on a failure.
 */
export const VC_DIRECTION_GROUPS = Object.freeze([
  ["Unsound Word", "A brief purple pulse closing on the creature's head; the fear mark only on a creature that failed."],
  ["Gnawing Whisper", "A thin purple strand from caster to creature; the horror mark only on a creature that failed."],
  ["Clutching Dark", "A brief purple sign at the caster; dark tentacles close on a creature only where it failed. The pull moves the token."],
  ["Lidless Watch", "Purple eyes open across the caster and a few stay open for as long as the Sustain is held."],
  ["Shudder", "A brief purple pulse rolls across the placed area; the fear mark only on a creature that failed."],
  ["False Friend", "A brief purple sign at the caster; a pink charm sign only on a creature that failed."],
  ["Glimpse", "A single purple eye opens briefly over the creature; darkness across its sight only where it failed."],
  ["Overheard Thoughts", "A brief purple inflow at the creature; what the caster hears is the GM's and is never drawn."]
]);

/* ------------------------------------------------------------------ */
/*  The twenty above tier 1                                            */
/* ------------------------------------------------------------------ */

export const VC_EXPANDED_SPELL_ANIMATIONS = Object.freeze({
  /* ---- tier 2 ---- */
  // A purple pulse into the creature; the horror only on a creature that failed (its lost Half-Action).
  "voice-that-breaks": {
    cues: [
      cue("cast", [fx(INPULSE, { place: "target", scale: 0.8, filter: "PSYCHIC" }), snd(DISSONANT, { volume: 0.55 })]),
      failed(HORROR, SLIVER)
    ]
  },
  // Dark arms rising out of the placed area, under the tokens; tentacles on each creature that failed.
  "seizing-dark": {
    cues: [
      cue("cast", spoken(WHISPER_M)),
      cue("region", [fx(ARMS, { place: "region", area: 1, below: true }), snd(BLUNT, { volume: 0.5 })]),
      failed(TENTACLES, BLUNT, 0.45)
    ]
  },
  // A chorus of purple pulses over the placed area; the horror only on a creature that failed.
  "gibbering-chorus": {
    cues: [
      cue("cast", spoken()),
      cue("region", [fx(OUTPULSE, { place: "region", area: 1, filter: "PSYCHIC" }), snd(DISSONANT, { volume: 0.55 })]),
      failed(HORROR)
    ]
  },
  // The dream is sent a mile away, so only the caster's side of it is drawn: a dark sleep sign and a murmur.
  "night-terror": {
    cues: [cue("cast", [fx(SLEEP_SIGN, { place: "source", scale: 0.5 }), snd(SLEEP, { volume: 0.45 })])]
  },
  // A purple ring rolling out across the caster's own 30 feet (sixty across) as the walls give up what they heard.
  "what-the-walls-heard": {
    cues: [cue("cast", [fx(OUTPULSE, { place: "source", sizeFt: 60, filter: "PSYCHIC", opacity: 0.7 }), snd(WHISPER_M, { volume: 0.5 })])]
  },
  // A strand drawing the creature on; the pink lure only on a creature that failed.
  "lure-of-the-deep": {
    cues: [
      cue("cast", [fx(STRAND, { place: "source>target", travel: "stretch", opacity: 0.75 }), snd(STRANDS, { volume: 0.4 })]),
      failed(CHARM, WHISPER_F, 0.5)
    ]
  },
  // A purple pulse across the placed area, and a faint ring of whispers standing on it while the Sustain is held.
  "pall-of-whispers": {
    cues: [
      cue("cast", spoken()),
      cue("region", [fx(OUTPULSE, { place: "region", area: 1, filter: "PSYCHIC" }), snd(RASP, { volume: 0.5 })])
    ],
    loop: loop("sustain-region", [fx(RING_LOOP, { place: "region", area: 1, filter: "VC_VOID", opacity: 0.35, below: true })])
  },
  /* ---- tier 3 ---- */
  // The ground cracking open dark over the placed area, and tentacles standing in it while the Sustain is held.
  "the-ground-opens": {
    cues: [
      cue("cast", spoken(WHISPER_M)),
      cue("region", [fx(CRACK, { place: "region", area: 1, filter: "VC_DEEP", below: true }), snd(BLUNT, { volume: 0.6 })])
    ],
    loop: loop("sustain-region", [fx(TENTACLES, { place: "region", area: 1, opacity: 0.6, below: true })])
  },
  // A riot of purple pulses across the placed area; the horror only on a creature that failed.
  "riot-of-voices": {
    cues: [
      cue("cast", spoken()),
      cue("region", [fx(OUTPULSE, { place: "region", area: 1, filter: "PSYCHIC" }), snd(DISSONANT, { volume: 0.6 }), snd(SLIVER, { volume: 0.4, delay: 150 })]),
      failed(HORROR, SLIVER)
    ]
  },
  // Dark water closing over the creature; tentacles drag at it only where it failed.
  "drowning-dark": {
    cues: [
      cue("cast", [fx(DARKNESS, { place: "target", scale: 0.4, duration: 1500 }), snd(NECROTIC, { volume: 0.5 })]),
      failed(TENTACLES, BLUNT, 0.45)
    ]
  },
  // A hard purple pulse into the creature; the horror only where it failed.
  "breaking-point": {
    cues: [
      cue("cast", [fx(INPULSE, { place: "target", scale: 0.9, filter: "PSYCHIC" }), snd(SLIVER, { volume: 0.6 })]),
      failed(HORROR, PSYCHIC_HIT, 0.7)
    ]
  },
  // A dark shimmer settling over the caster and each ally named.
  "hollow-calm": {
    cues: [cue("cast", [fx(SHIMMER, { place: "targets", scale: 1.1, filter: "SHADOW_B" }), snd(SHIELD, { volume: 0.5 })])]
  },
  // A black hole opening over the placed area and swallowing the spells in it, under the tokens.
  "devouring-dark": {
    cues: [
      cue("cast", spoken(WHISPER_M)),
      cue("region", [fx(BLACK_HOLE, { place: "region", area: 1, filter: "VC_VOID", below: true }), snd(NECROTIC, { volume: 0.6 })])
    ]
  },
  /* ---- tier 4 ---- */
  // Purple eyes opening over the placed area; the fear mark only on a creature that failed.
  "sight-of-the-deep": {
    cues: [
      cue("cast", spoken()),
      cue("region", [fx(EYES_MANY, { place: "region", area: 0.8, filter: "PURPLE_G" }), snd(DISSONANT, { volume: 0.55 })]),
      failed(FEAR)
    ]
  },
  // Dark arms rising out of the placed area, and tentacles standing in it while the Sustain is held.
  "the-deep-rises": {
    cues: [
      cue("cast", spoken(WHISPER_M)),
      cue("region", [fx(ARMS, { place: "region", area: 1, below: true }), snd(BLUNT, { volume: 0.6 })])
    ],
    loop: loop("sustain-region", [fx(TENTACLES, { place: "region", area: 1, opacity: 0.65, below: true })])
  },
  // Each creature touched slips into the dark between the walls in a purple mist.
  "between-the-walls": {
    cues: [cue("cast", [fx(STEP, { place: "targets", scale: 0.8, filter: "VC_DEEP" }), snd(STEP_IN, { volume: 0.5 })])]
  },
  // The dark closing over the creature; the stun mark only where it failed.
  "lost-in-the-dark": {
    cues: [
      cue("cast", [fx(DARKNESS, { place: "target", scale: 0.5, duration: 1500 }), snd(WHISPER_M, { volume: 0.5 })]),
      failed(STUN)
    ]
  },
  /* ---- tier 5 ---- */
  // A great eye opening over the placed area with a deep voice, and the eyes standing in it while the Sustain is held.
  "gaze-of-cthun": {
    cues: [
      cue("cast", spoken(DEEP_VOICE)),
      cue("region", [fx(EYE, { place: "region", area: 0.5, filter: "PURPLE_G" }), snd(DEEP_VOICE, { volume: 0.6 })])
    ],
    loop: loop("sustain-region", [fx(EYES_MANY, { place: "region", area: 0.8, filter: "PURPLE_G", opacity: 0.6, below: true })])
  },
  // The horror mark on each creature chosen; what madness each rolls is its card's.
  "madness-of-yogg-saron": {
    cues: [cue("cast", [fx(HORROR, { place: "targets", scale: 0.6 }), snd(DISSONANT, { volume: 0.6 })])],
    // The horror mark stands on each creature the madness holds while its carrier stands (VC-C2; D-729): the repeat
    // Test that ends it deletes the carrier, and the reconciler ends the loop with it.
    loop: loop("effect", [fx(HORROR, { place: "holder", scale: 0.45, opacity: 0.7 })])
  },
  // A black hole opening under the creature; tentacles drag it down only where it failed.
  "nzoths-maw": {
    cues: [
      cue("cast", [fx(BLACK_HOLE, { place: "target", scale: 0.6, filter: "VC_VOID", duration: 2000 }), snd(DEEP_VOICE, { volume: 0.6 })]),
      failed(TENTACLES, BLUNT, 0.5)
    ],
    // The tentacles stand where it sank while it is under the ground (VC-C2; D-729), under the tokens (D-2211): the
    // carrier's end - the minute, or the creature dropping to 0 - ends the loop with no code path of its own.
    loop: loop("effect", [fx(TENTACLES, { place: "holder", scale: 0.5, opacity: 0.65, below: true })])
  }
});
