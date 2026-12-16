/**
 * **WHAT THE SOULWARDEN'S TALENTS LOOK LIKE AND SOUND LIKE** (04-TALENTS; the three-classes plan, agent SW-B). Pure
 * data, no Foundry imports, in the Voidcaller talents' grammar (`voidcaller-talent-animations.mjs`) and with assets
 * that are full leaf keys held against `tools/animation/assets.json` (D-723):
 *
 *  - `SW_TALENT_ANIMATIONS`: a row for each talent that grants a Use (Shieldmate Oath, Call to Combat, Eyir's Shield,
 *    Wings Unfurled) and each that posts a card of its own (`kind: "featureEvent"` or a feature card carrying the
 *    talent's `featureKey`: Guard and Answer, Stormshield, Wingbeat, Charged Descent, Snatch from the Fray, Stormspear,
 *    Sent Back), keyed by the talent's slug and spread into `animation-table.mjs#FEATURE_ANIMATIONS`. Every cue
 *    carries a sound step. **Hang on the Wind** and **Call to Combat** are states as well: their carriers name the
 *    talent in the flag's `source`, and a loop stands on the creature while the carrier does (D-729);
 *  - `SW_TALENT_DIRECTIONS`: the direction for each row, spread into `tools/animation/directions.mjs`;
 *  - `SW_TALENT_NO_ROW`: every other talent with its quiet reason;
 *  - `SW_TALENT_RECORDS`: what each event row's door writes, read by the animation table's census (`firesOf`).
 *
 * A brief cue flashes over the tokens; a long clip is cut short with its own `duration` (D-2211). **Every number is a
 * starting value**, to be tuned on the lead's review of rendered frames.
 */

/** An effect step. */
const fx = (asset, options = {}) => Object.freeze({ kind: "effect", asset, ...options });
/** A sound step. */
const snd = (asset, options = {}) => Object.freeze({ kind: "sound", asset, ...options });
/** A cue. */
const cue = (trigger, steps, { state = null } = {}) => Object.freeze({ trigger, ...(state ? { state } : {}), steps: Object.freeze(steps) });
/** A loop; an `effect` loop names the state it follows. */
const loop = (binding, layers, { state = null } = {}) => Object.freeze({ binding, layers: Object.freeze(layers), ...(state ? { state } : {}) });

const BLESS = "psfx.1st-level-spells.bless.v1.002";
const CURE = "psfx.1st-level-spells.cure-wounds.v1.001";
const SHIELD_IN = "psfx.1st-level-spells.shield-spell.intro.v1.003";
const THUNDERCLAP = "psfx.cantrips.thunderclap.v1";
const GUST_SND = "psfx.cantrips.gust.v1";
const WINGS = "psfx.creature.movement.flight.wings.small";
const ZAP = "psfx.impacts.magicaleffects.lightning";

const SHIELD = "jb2a.shield.01.complete.01.blue";
const BUBBLE = "jb2a.markers.bubble.complete.blue";
const CHAIN_BLUE = "jb2a.markers.chain.spectral_standard.complete.02.blue";
const CHAIN_RED = "jb2a.markers.chain.standard.loop.01.red";
const OUTPULSE = "jb2a.extras.tmfx.outpulse.circle.02.normal";
const LIGHTNING = "jb2a.chain_lightning.primary.blue";
const STATIC = "jb2a.static_electricity.01.blue";
const THUNDERWAVE = "jb2a.thunderwave.center.blue";
const GUST = "jb2a.gust_of_wind.veryfast";
const LIGHT_LOOP = "jb2a.markers.light.loop.blue";
const HEAL = "jb2a.healing_generic.200px.yellow";

/** The flags the two lasting states stand under (`rules/soulwarden-talents.mjs`'s `HANG_ON_THE_WIND.flag` and `CALL_TO_COMBAT.flag`). */
export const ALOFT_STATE = "swAloft";
export const CALLED_STATE = "swCallToCombat";
/** Eyir's Shield's carrier on each creature warded (`rules/soulwarden-talents.mjs#EYIRS_SHIELD.flag`; slice SW-D). */
export const SHIELD_STATE = "swEyirsShield";
const BUBBLE_LOOP = "jb2a.markers.bubble.loop.blue";

export const SW_TALENT_ANIMATIONS = Object.freeze({
  /* ---- Shield of Valor ---- */
  // Shieldmate Oath: a pale blue chain marker settling on the ally named, and a blessing.
  "shieldmate-oath": { cues: [cue("use", [fx(CHAIN_BLUE, { place: "targets", scale: 0.6, duration: 2500 }), snd(BLESS, { volume: 0.45 })])] },
  // Call to Combat: a pulse breaking out from the Soulwarden with a clap of thunder; then a red chain marker under the
  // Worthy Foe for as long as the mark holds.
  "call-to-combat": {
    cues: [cue("use", [fx(OUTPULSE, { place: "source", sizeFt: 30, opacity: 0.7 }), snd(THUNDERCLAP, { volume: 0.5 })])],
    loop: loop("effect", [fx(CHAIN_RED, { place: "holder", scale: 0.8, opacity: 0.55, below: true })], { state: CALLED_STATE })
  },
  // Guard and Answer: a blue shield flashing up round the Soulwarden as the blow taken is blocked.
  "guard-and-answer": { cues: [cue("use", [fx(SHIELD, { place: "source", scale: 0.6, duration: 2000 }), snd(SHIELD_IN, { volume: 0.5 })])] },
  // Stormshield: the shield flashing, and lightning leaping from the Soulwarden to the attacker.
  "stormshield": {
    cues: [cue("use", [
      fx(SHIELD, { place: "source", scale: 0.6, duration: 1800 }),
      fx(LIGHTNING, { place: "source>target", travel: "stretch", delay: 200 }),
      snd(ZAP, { volume: 0.55 })
    ])]
  },
  // Eyir's Shield: a pulse from the Soulwarden and a bubble round it as the Ward is laid, with a shield's chime.
  "eyirs-shield": {
    cues: [cue("use", [
      fx(OUTPULSE, { place: "source", sizeFt: 20, opacity: 0.6 }),
      fx(BUBBLE, { place: "source", scale: 0.8, duration: 2000, delay: 150 }),
      snd(SHIELD_IN, { volume: 0.5 })
    ])],
    // Slice SW-D: a faint blue bubble stands on each creature warded for as long as its Ward lasts.
    loop: loop("effect", [fx(BUBBLE_LOOP, { place: "holder", scale: 0.6, opacity: 0.4 })], { state: SHIELD_STATE })
  },

  /* ---- Wings of Eyir ---- */
  // Wingbeat: a gust driving out from the take-off, and the beat of wings.
  "wingbeat": { cues: [cue("use", [fx(GUST, { place: "source", scale: 0.6, duration: 1500 }), snd(GUST_SND, { volume: 0.5 })])] },
  // Hang on the Wind: a brief gust round the Soulwarden and the beat of wings as it stays aloft; then a faint blue light
  // under it while it hangs. The gust is what lets the sound play: `animation.mjs#cueSteps` gates a sound with no
  // placement on a picture drawn before it, and a sound-only cue planned `no-anchor` every time (agent SW-B2, live).
  "hang-on-the-wind": {
    cues: [cue("effect", [fx(GUST, { place: "effect", scale: 0.5, duration: 1500 }), snd(WINGS, { volume: 0.4 })], { state: ALOFT_STATE })],
    loop: loop("effect", [fx(LIGHT_LOOP, { place: "holder", scale: 0.7, opacity: 0.45, below: true })], { state: ALOFT_STATE })
  },
  // Charged Descent: a ring of thunder round the creature Stormfall hit, and a clap.
  "charged-descent": { cues: [cue("use", [fx(THUNDERWAVE, { place: "targets", scale: 0.5, duration: 1500 }), snd(THUNDERCLAP, { volume: 0.55 })])] },
  // Snatch from the Fray: a gust at the Soulwarden as it flies the ally clear, and the beat of wings.
  "snatch-from-the-fray": {
    cues: [cue("use", [fx(GUST, { place: "source", scale: 0.6, duration: 1500 }), fx(CHAIN_BLUE, { place: "targets", scale: 0.5, duration: 1800, delay: 200 }), snd(WINGS, { volume: 0.5 })])]
  },
  // Stormspear: static crackling over the creature the thrown spear hit, and a lightning strike.
  "stormspear": { cues: [cue("use", [fx(STATIC, { place: "targets", scale: 0.6, duration: 1800 }), snd(ZAP, { volume: 0.55 })])] },
  // Wings Unfurled: a gust round the Soulwarden as it drops to the ground, and the beat of wings.
  "wings-unfurled": { cues: [cue("use", [fx(GUST, { place: "source", scale: 0.5, duration: 1500 }), snd(WINGS, { volume: 0.5 })])] },

  /* ---- Bearer of the Fallen ---- */
  // Sent Back: a golden healing light on the ally sent back to the fight, and a word of healing.
  "sent-back": { cues: [cue("use", [fx(HEAL, { place: "targets", scale: 0.6, duration: 2000 }), snd(CURE, { volume: 0.5 })])] }
});

/** The direction for each row: brief cues, and the two loops that stand for as long as their carriers do. */
export const SW_TALENT_DIRECTIONS = Object.freeze([
  ["shieldmate-oath", "A brief pale blue chain marker settling on the ally named as Shieldmate, with a blessing."],
  ["call-to-combat", "A ring breaking out from the Soulwarden with a clap of thunder as the foe is called, and a red chain marker under the Worthy Foe for as long as Call to Combat's mark holds."],
  ["guard-and-answer", "A brief blue shield flashing round the Soulwarden as the blow taken for the ally is blocked, with a shield's chime."],
  ["stormshield", "A brief shield flash and lightning leaping from the Soulwarden to the attacker, with a crack of lightning."],
  ["eyirs-shield", "A blue bubble rising round the Soulwarden as the Ward is laid on the allies near, with a shield's chime; a faint blue bubble stands on each creature warded for as long as the Ward lasts."],
  ["wingbeat", "A brief gust driving out from where the Soulwarden takes off, with a gust of wind."],
  ["hang-on-the-wind", "A gust round the Soulwarden and the beat of wings as it stays aloft, and a faint blue light under it for as long as it hangs in the air."],
  ["charged-descent", "A brief ring of thunder round the creature Stormfall hit, with a clap of thunder."],
  ["snatch-from-the-fray", "A brief gust at the Soulwarden and a pale chain marker on the ally it flies clear, with the beat of wings."],
  ["stormspear", "Brief static crackling over the creature the thrown spear hit, with a crack of lightning."],
  ["wings-unfurled", "A brief gust round the Soulwarden as it drops to the ground and lands standing, with the beat of wings."],
  ["sent-back", "A brief golden healing light on the ally sent back to the fight, with a word of healing."]
]);

/**
 * **WHAT HAS NO ROW, AND WHY**: every Soulwarden talent that plays nothing of its own. A patch on a class feature
 * plays that feature's card; a passive changes a number, a Test or a line on a card.
 */
export const SW_TALENT_NO_ROW = Object.freeze({
  /* Shield of Valor */
  "linked-shields": "passive: an aura's Defense, a number on each ally's sheet",
  "spear-and-shield": "passive: a Damage Rating line on the spear's own attack dialog",
  "oathbound": "passive: a pool write of Valor and an aura's Armor Points, no picture of its own",
  "spearwall": "passive: damage and an Entangled on the Opportunity Attack's own card",
  "valors-rebuke": "a promise to the next attack, named on that attack's card",
  "rooted-stand": "passive: a refused push or Prone, and a Reaction kept",
  "shield-on-wings": "a patch on Take the Blow: the flight plays as the token's own move",
  /* Wings of Eyir */
  "long-wings": "a patch on Eyir's Wings: its reach, which plays Eyir's Wings' row",
  "updraft": "a patch on Eyir's Wings: its free flights, a number",
  "rise-on-wings": "a patch on Eyir's Wings: a Prone ended at the take-off, a line on its card",
  "bear-aloft": "a patch on Eyir's Wings: the ally moves with the flight, which plays Eyir's Wings' row",
  "thunderous-dive": "a patch on Stormfall: more Nature damage, which plays Stormfall's row",
  "sky-born": "a patch on Eyir's Wings: its reach doubled, a number",
  /* Bearer of the Fallen */
  "wide-claim": "a patch on Stay the Fall: its reach, a number",
  "weigh-the-worthy": "a whispered card for the Soulwarden alone, nothing on the board",
  "valiant-end": "a patch on Stay the Fall: the Claimed creature's Damage Rating",
  "souls-reprieve": "a patch on Stay the Fall: the Claimed span, a number",
  "valor-rewarded": "passive: a pool write of Valor when the Worthy Foe falls",
  "ferry-the-fallen": "a patch on Stay the Fall: the carry plays as the tokens' own moves",
  "second-claim": "a patch on Stay the Fall: its Reaction kept and a second Claimed held",
  "searing-verdict": "a patch on Judgment of Valor: more Holy damage and a no-healing mark, which plays Judgment of Valor's row",
  "reclaimer": "passive: a line of Holy damage on the weapon attack's own card",
  "borne-gently": "a patch on Stay the Fall: a stabilized fall and a Critical Injury rolled twice",
  "keeper-of-the-threshold": "a patch on Stay the Fall: its Valor price, a number"
});

/**
 * **WHAT EACH ROW'S DOOR WRITES** (`animation-table.test.mjs#firesOf`) for every row no granted Use carries: the
 * events posted by `effects/soulwarden-talents.mjs` under the talent's own `featureKey`, and the two carriers.
 */
const used = Object.freeze({ triggers: Object.freeze(["use"]), states: Object.freeze([]), bindings: Object.freeze([]) });
export const SW_TALENT_RECORDS = Object.freeze({
  "guard-and-answer": used,
  "stormshield": used,
  "wingbeat": used,
  "charged-descent": used,
  "snatch-from-the-fray": used,
  "stormspear": used,
  "sent-back": used,
  "hang-on-the-wind": Object.freeze({ triggers: Object.freeze(["effect"]), states: Object.freeze([ALOFT_STATE]), bindings: Object.freeze(["effect"]) }),
  "call-to-combat": Object.freeze({ triggers: Object.freeze(["use", "effect"]), states: Object.freeze([CALLED_STATE]), bindings: Object.freeze(["effect"]) }),
  // Slice SW-D: Eyir's Shield's Ward on each creature warded, named by `animation-records.mjs#SW_STATE_NAMES`.
  "eyirs-shield": Object.freeze({ triggers: Object.freeze(["use", "effect"]), states: Object.freeze([SHIELD_STATE]), bindings: Object.freeze(["effect"]) })
});
