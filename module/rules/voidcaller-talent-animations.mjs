/**
 * **WHAT THE VOIDCALLER'S TALENTS LOOK LIKE AND SOUND LIKE** (04-TALENTS; the three-classes plan, agent VC-B). Pure
 * data, no Foundry imports, in `voidcaller-animations.mjs`' grammar and with its assets (every one a full leaf key
 * held against `tools/animation/assets.json`, D-723):
 *
 *  - `VC_TALENT_ANIMATIONS`: a row for each talent that grants a Use, keyed by the talent's slug (a talent-granted
 *    card is filed under its talent, `animation-records.mjs#featureKeyOf`), spread into
 *    `animation-table.mjs#FEATURE_ANIMATIONS`. Every cue carries a sound step. **Form of N'Zoth** is a state as well
 *    as a Use: its carrier names the talent in its flag's `source`, and a loop stands on the Voidcaller while it does
 *    (D-729; the reconciler ends it with the effect);
 *  - `VC_TALENT_DIRECTIONS`: the direction for each row, spread into
 *    `tools/animation/directions.mjs#FEATURE_DIRECTION_GROUPS`;
 *  - `VC_TALENT_NO_ROW`: every other talent with its quiet reason;
 *  - `VC_TALENT_RECORDS`: what each row's door writes, read by the animation table's census (`firesOf`).
 *
 * A brief cue flashes over the tokens; a long clip is cut short with its own `duration` (D-2211). **Every number is a
 * starting value**, to be tuned on the lead's review of rendered frames.
 */

/** An effect step. */
const fx = (asset, options = {}) => Object.freeze({ kind: "effect", asset, ...options });
/** A sound step. */
const snd = (asset, options = {}) => Object.freeze({ kind: "sound", asset, ...options });
/** A cue. */
const cue = (trigger, steps) => Object.freeze({ trigger, steps: Object.freeze(steps) });
/** A loop; an `effect` loop names the state it follows. */
const loop = (binding, layers, { state = null } = {}) => Object.freeze({ binding, layers: Object.freeze(layers), ...(state ? { state } : {}) });

const WHISPER_F = "psfx.incantations.whispers.fem.001.forward.standard.004";
const WHISPER_M = "psfx.incantations.whispers.masc.001.forward.standard.006";
const RASP = "psfx.cantrips.toll-the-dead.rasping-whispers.001";
const DISSONANT = "psfx.1st-level-spells.dissonant-whispers.v1.002";
const NECROTIC = "psfx.impacts.magicaleffects.necrotic";
const BLUNT = "psfx.impacts.bludgeoning.v1";
const SHIELD = "psfx.1st-level-spells.shield-spell.intro.v1.003";
const DEEP_VOICE = "psfx.incantations.masculine.002.demonic.harm.004";

const INPULSE = "jb2a.extras.tmfx.inpulse.circle.01.normal";
const OUTPULSE = "jb2a.extras.tmfx.outpulse.circle.02.normal";
const INFLOW = "jb2a.extras.tmfx.inflow.circle.01";
const FEAR = "jb2a.markers.fear.dark_purple.01";
const HORROR = "jb2a.markers.horror.purple.01";
const STUN = "jb2a.markers.stun.purple.01";
const TENTACLES = "jb2a.black_tentacles.dark_purple";
const ARMS = "jb2a.arms_of_hadar.dark_purple";
const EYE = "jb2a.eyes.01.dark_green.single";
const EYES_FEW = "jb2a.eyes.01.dark_green.few";
const CHARM = "jb2a.magic_signs.rune.enchantment.complete.pink";
const ILLUSION = "jb2a.magic_signs.rune.illusion.complete.purple";
const CRACK = "jb2a.impact.ground_crack.01.orange";
const SHIMMER = "jb2a.shimmer.01.blue";

/** The flag Form of N'Zoth's carrier stands under (`rules/voidcaller-talents.mjs#FORM_OF_NZOTH.flag`). */
export const NZOTH_STATE = "vcNzoth";

export const VC_TALENT_ANIMATIONS = Object.freeze({
  /* ---- Terror ---- */
  // Marked by Dread: a dark fear mark settling on the creature spoken to, and a low voice.
  "marked-by-dread": { cues: [cue("use", [fx(FEAR, { place: "targets", scale: 0.5 }), snd(WHISPER_M, { volume: 0.45 })])] },
  // Rout: a purple pulse breaking out from the Voidcaller, a fear mark on each enemy it names, and dissonant whispers.
  "rout": {
    cues: [cue("use", [
      fx(OUTPULSE, { place: "source", sizeFt: 60, filter: "VC_VOID", opacity: 0.7 }),
      fx(FEAR, { place: "targets", scale: 0.55, delay: 200 }),
      snd(DISSONANT, { volume: 0.55 })
    ])]
  },
  // Terror Incarnate: a wide purple pulse across the 60 feet, a horror mark on every enemy, and a deep voice.
  "terror-incarnate": {
    cues: [cue("use", [
      fx(OUTPULSE, { place: "source", sizeFt: 120, filter: "VC_VOID", opacity: 0.8 }),
      fx(HORROR, { place: "targets", scale: 0.6, delay: 250 }),
      snd(DEEP_VOICE, { volume: 0.6 })
    ])]
  },

  /* ---- Madness ---- */
  // A Friend's Voice: a pink rune of enchantment over the creature, and a soft whisper.
  "a-friends-voice": { cues: [cue("use", [fx(CHARM, { place: "targets", scale: 0.45 }), snd(WHISPER_F, { volume: 0.45 })])] },
  // Lost to the Voices: a purple stun mark on the creature, and a rasping whisper.
  "lost-to-the-voices": { cues: [cue("use", [fx(STUN, { place: "targets", scale: 0.55 }), snd(RASP, { volume: 0.5 })])] },
  // Bedlam: a horror mark and an inward pulse on the creature named, and dissonant whispers.
  "bedlam": {
    cues: [cue("use", [
      fx(INPULSE, { place: "targets", scale: 0.6, filter: "VC_VOID", opacity: 0.8 }),
      fx(HORROR, { place: "targets", scale: 0.55, delay: 200 }),
      snd(DISSONANT, { volume: 0.6 })
    ])]
  },

  /* ---- The Thing Beneath ---- */
  // Grasping Dark: tentacles rising round the creature for a moment, and a blunt pull.
  "grasping-dark": { cues: [cue("use", [fx(TENTACLES, { place: "targets", scale: 0.4, duration: 2000 }), snd(BLUNT, { volume: 0.5 })])] },
  // Mouth Below: a dark inflow on the creature whose condition ends, a faint shimmer, and a shield's chime.
  "mouth-below": {
    cues: [cue("use", [
      fx(INFLOW, { place: "targets", scale: 0.5, filter: "VC_VOID", opacity: 0.8 }),
      fx(SHIMMER, { place: "targets", scale: 0.6, filter: "VC_VOID", delay: 200 }),
      snd(SHIELD, { volume: 0.4 })
    ])]
  },
  // Mouths in the Ground: an inward pulse at the Voidcaller as the ground answers, and a necrotic thud; then its own
  // Region (`placeMouths`, agent VC-B2): the ground cracking open as it is laid, and dark tentacles standing in it, under
  // the tokens, for as long as it stands (D-2211).
  "mouths-in-the-ground": {
    cues: [
      cue("use", [fx(INPULSE, { place: "source", scale: 0.7, filter: "VC_DEEP", opacity: 0.8 }), snd(NECROTIC, { volume: 0.5 })]),
      cue("region", [fx(CRACK, { place: "region", area: 1, filter: "VC_DEEP", below: true }), snd(BLUNT, { volume: 0.55 })])
    ],
    loop: loop("region", [fx(TENTACLES, { place: "region", area: 1, below: true, mask: true, opacity: 0.6 })])
  },
  // Old God's Tricks: a purple shimmer closing round the Voidcaller as the blow is halved, and a shield's chime.
  "old-gods-tricks": { cues: [cue("use", [fx(SHIMMER, { place: "source", scale: 0.7, filter: "VC_VOID" }), snd(SHIELD, { volume: 0.5 })])] },
  // Eye of C'Thun: a single eye opening at the Voidcaller's hand, washed purple, and a low whisper.
  "eye-of-cthun": { cues: [cue("use", [fx(EYE, { place: "source", scale: 0.35, filter: "PURPLE_G", duration: 2000 }), snd(WHISPER_M, { volume: 0.4 })])] },
  // Form of N'Zoth: tentacles and a horror mark at the Voidcaller as the form is taken, a deep voice; then a few eyes
  // standing on the Voidcaller for as long as the form does.
  "form-of-nzoth": {
    cues: [cue("use", [
      fx(TENTACLES, { place: "source", scale: 0.5, duration: 2000 }),
      fx(HORROR, { place: "source", scale: 0.5, delay: 300 }),
      snd(DEEP_VOICE, { volume: 0.55 })
    ])],
    loop: loop("effect", [fx(EYES_FEW, { place: "holder", scale: 0.55, filter: "PURPLE_G", opacity: 0.55 })], { state: NZOTH_STATE })
  },
  // Pulled Under: the ground cracking under the creature, darkened, and a heavy thud.
  "pulled-under": {
    cues: [cue("use", [fx(CRACK, { place: "targets", scale: 0.5, filter: "VC_DEEP", duration: 2000 }), snd(BLUNT, { volume: 0.6 })])]
  },
  // The Sleeper Stirs: arms of shadow round each creature named, a purple pulse at the Voidcaller, and a deep voice.
  "the-sleeper-stirs": {
    cues: [cue("use", [
      fx(ARMS, { place: "targets", scale: 0.45, duration: 2000 }),
      fx(OUTPULSE, { place: "source", scale: 0.8, filter: "VC_VOID", opacity: 0.7 }),
      snd(DEEP_VOICE, { volume: 0.65 })
    ])]
  }
});

/** The direction for each row: brief cues, and Form of N'Zoth's eyes, which stand for as long as the form does. */
export const VC_TALENT_DIRECTIONS = Object.freeze([
  ["marked-by-dread", "A brief dark fear mark settling on the creature spoken to, with a low voice."],
  ["rout", "A brief purple pulse breaking out from the Voidcaller and a fear mark on each enemy it names, with dissonant whispers."],
  ["terror-incarnate", "A brief wide purple pulse across the 60 feet and a horror mark on every enemy named, with a deep voice."],
  ["a-friends-voice", "A brief pink rune of enchantment over the creature, with a soft whisper."],
  ["lost-to-the-voices", "A brief purple stun mark on the creature, with a rasping whisper."],
  ["bedlam", "A brief inward purple pulse and a horror mark on the creature named, with dissonant whispers."],
  ["grasping-dark", "Tentacles rising round the creature for a brief moment, with a blunt pull."],
  ["mouth-below", "A brief dark inflow and a faint purple shimmer on the creature whose condition ends, with a shield's chime."],
  ["mouths-in-the-ground", "A dark inward swirl at the Voidcaller as the ground answers, with a necrotic thud; the ground cracks open as the area is laid, with a blunt thud, and dark tentacles stand in the area, under the tokens, for as long as it lasts."],
  ["old-gods-tricks", "A brief purple shimmer closing round the Voidcaller as the blow is halved, with a shield's chime."],
  ["eye-of-cthun", "A brief single purple eye opening at the Voidcaller's hand, with a low whisper."],
  ["form-of-nzoth", "Tentacles and a horror mark at the Voidcaller as the form is taken, with a deep voice, and a few purple eyes that stand on the Voidcaller for as long as the Form of N'Zoth holds."],
  ["pulled-under", "A brief crack of dark ground under the creature as it sinks, with a heavy thud."],
  ["the-sleeper-stirs", "Brief arms of shadow round each creature named and a purple pulse at the Voidcaller, with a deep voice."]
]);

/**
 * **WHAT HAS NO ROW, AND WHY**: every Voidcaller talent that plays nothing of its own. A patch on a class feature
 * plays that feature's card; a passive changes a number, a Test or a line on a card.
 */
export const VC_TALENT_NO_ROW = Object.freeze({
  /* Terror */
  "creeping-horror": "passive: Shadow damage at a Frightened creature's turn start, through the one strike door",
  "spreading-gaze": "a patch on Dread Gaze: more creatures named on its own card",
  "headlong-flight": "a patch on Dread Gaze: the creature's own displacement at its turn start",
  "frozen-in-terror": "passive: a condition laid on a failed Resist, a line on that card",
  "what-it-sees-in-you": "passive: a Test prompt at an enemy's turn start, a card with no picture",
  "lasting-terror": "a patch on Dread Gaze: the Frightened's span and its repeat Test",
  "blind-panic": "passive: Test prompts posted when a Frightened creature falls, no picture of its own",
  "never-out-of-sight": "a patch on Dread Gaze: its reach, a number in its chooser",
  "trembling-hands": "passive: a bar on the Frightened effect, refused Reactions and Momentum",
  /* Madness */
  "voices-feed": "passive: Murmur and Mana gained, a pool write after a failed Resist",
  "turned-blade": "a patch on The Voices Turn: a promise on the turned attack's damage and Boon",
  "inner-voice": "speech without sound: a whispered card, and nothing on the board for anyone else to see",
  "seed-of-madness": "the creature does not know the belief came from the Voidcaller, so nothing is drawn",
  "lost-thread": "an offer after a failed Resist; the turn's Half-Action limit is a flag",
  "grudge": "a patch on The Voices Turn: a Test prompt and a promised Boon",
  "hear-everything": "a patch on Hear the Dark: more questions in its chooser",
  "chorus": "a patch on The Voices Turn: its price, and its Reaction freed once a round",
  "spill-over": "an offer card in place of Brimming's Test; the damage lands through the one strike door",
  /* The Thing Beneath */
  "eyes-in-the-walls": "passive: the token's own sight, written at the Voidcaller's turn start",
  "held-below": "passive: Prone and damage added to Grasping Dark's failure, which plays Grasping Dark's row",
  "deep-pull": "passive: more creatures named on Grasping Dark's card",
  "swallow-the-spell": "an offer on the spell's card and a Casting Test; the spell's own row plays the spell"
});

/**
 * **WHAT EACH ROW'S DOOR WRITES** (`animation-table.test.mjs#firesOf`): Form of N'Zoth's carrier, laid by
 * `effects/voidcaller-talents.mjs#landVcTalentUse` with the talent's name as its `source`.
 */
export const VC_TALENT_RECORDS = Object.freeze({
  "form-of-nzoth": Object.freeze({ triggers: Object.freeze(["use", "effect"]), states: Object.freeze([NZOTH_STATE]), bindings: Object.freeze(["effect"]) }),
  // Mouths in the Ground's own Region, laid by `effects/voidcaller-talents.mjs#placeMouths` under the talent's key (agent VC-B2).
  "mouths-in-the-ground": Object.freeze({ triggers: Object.freeze(["use", "region"]), states: Object.freeze([]), bindings: Object.freeze(["region"]) })
});
