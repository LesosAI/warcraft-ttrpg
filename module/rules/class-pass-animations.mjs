/**
 * **THE CLASS ADJUSTMENT PASS'S PICTURES** (D-2219 to D-2230; the plan's phase 2 table), spread LAST into
 * `animation-table.mjs#FEATURE_ANIMATIONS`. Pure data, no Foundry imports. Each row is keyed by the
 * feature's key (`animation-records.mjs#featureKeyOf`: the granting talent's slug, else the feature's
 * name slugged) and carries an effect step AND a sound step; every asset is a full Sequencer leaf key held
 * against `tools/animation/assets.json`. A laid state is a LOOP the reconciler ends when the effect goes
 * (D-729): Arcane Mastery's at the rest that deletes it, a blessing at the Paladin's Long Rest or a new
 * blessing that replaces it. Every loop on a creature plays under the token (`below`), as a glow at its feet.
 *
 * The colours follow Warcraft's own blessing icons, since 02 names the three blessings after them: Might's
 * red-orange fist, Wisdom's blue, Kings' purple and gold crown.
 */

const fx = (asset, options = {}) => Object.freeze({ kind: "effect", asset, ...options });
const snd = (asset, options = {}) => Object.freeze({ kind: "sound", asset, ...options });
const cue = (trigger, steps, { state = null } = {}) => Object.freeze({ trigger, steps: Object.freeze(steps), ...(state ? { state } : {}) });
/** A loop: what stands while the world holds the state it follows (D-729), `animation-table.mjs#loop`'s shape. */
const loop = (binding, layers, { state = null } = {}) => Object.freeze({ binding, layers: Object.freeze(layers), ...(state ? { state } : {}) });

export const CLASS_PASS_ANIMATIONS = Object.freeze({
  // 02's Presence of Mind: a quick arcane flare at the Mage and a bright, high chime - a spell let go in half
  // the time. Its event card (`dice/workflows.mjs#castSpell`, `postFeatureEvent`) plays it as the feature's `use`.
  "presence-of-mind": {
    cues: [cue("use", [
      fx("jb2a.cast_generic.02.blue", { place: "source", scale: 0.8 }),
      fx("jb2a.extras.tmfx.outpulse.circle.02.normal", { place: "source", scale: 0.6, delay: 120 }),
      snd("psfx.cantrips.dancing-lights.v1.002", { volume: 0.6 })
    ])]
  },
  // 02's Arcane Mastery: an arcane circle and a rising field at the Mage, a deep casting swell; then a slow
  // arcane ring that stands at the Mage's feet until the next rest deletes the state.
  "arcane-mastery": {
    cues: [cue("use", [
      fx("jb2a.magic_signs.circle.02.divination.intro.blue", { place: "source", scale: 1.3, below: true }),
      fx("jb2a.energy_field.02.above.blue", { place: "source", scale: 0.9, delay: 300 }),
      snd("psfx.casting.generic-v2.001.01", { volume: 0.7 })
    ])],
    loops: [
      loop("effect", [fx("jb2a.token_border.circle.spinning.blue.004", { place: "holder", scale: 1.15, below: true, opacity: 0.65 })], { state: "arcaneMastery" })
    ]
  },
  // 02's Blessing: the Light settling on the creature blessed, in that blessing's colour, and a bell-like
  // chime. **The arrival is the laid effect's, never the Use card's** (the cleanup's review): a blessing the
  // GM's client could not write (`AZEROTH.Blessing.NotLanded`) lays no effect and so plays nothing, and a
  // Greater Blessing's ring is not doubled by a second cue off the ordinary card. Then one loop for each
  // blessing while it stands (the state is the flag the blessing is laid under, `BLESSING_FLAGS`).
  blessing: {
    cues: [
      // Might: the Light in a red-orange glow.
      cue("effect", [
        fx("jb2a.bless.200px.intro.yellow", { place: "effect", scale: 0.8, filter: "FIRE_B" }),
        snd("psfx.1st-level-spells.bless.v1.003", { volume: 0.6 })
      ], { state: "blessingMight" }),
      // Wisdom: a blue light.
      cue("effect", [
        fx("jb2a.markers.light_orb.complete.blue", { place: "effect", scale: 0.7 }),
        snd("psfx.1st-level-spells.bless.v1.003", { volume: 0.6 })
      ], { state: "blessingWisdom" }),
      // Kings: gold, with a purple rune drawn inside it.
      cue("effect", [
        fx("jb2a.bless.200px.intro.yellow", { place: "effect", scale: 0.8 }),
        fx("jb2a.magic_signs.rune.illusion.intro.purple", { place: "effect", scale: 0.4, delay: 150 }),
        snd("psfx.1st-level-spells.bless.v1.003", { volume: 0.6 })
      ], { state: "blessingKings" })
    ],
    // Each loop is wider than the token it stands under (scaled to the token, `animation/player.mjs`): at
    // 0.35 to 0.75 the token's own art hid all three in the live shot.
    loops: [
      // Might: a red-orange glow.
      loop("effect", [fx("jb2a.bless.200px.loop.yellow", { place: "holder", scale: 1.6, below: true, filter: "FIRE_B", opacity: 0.5 })], { state: "blessingMight" }),
      // Wisdom: a blue light.
      loop("effect", [fx("jb2a.markers.light_orb.loop.blue", { place: "holder", scale: 1.5, below: true, opacity: 0.55 })], { state: "blessingWisdom" }),
      // Kings: gold with a purple rune turning inside it.
      loop("effect", [
        fx("jb2a.bless.200px.loop.yellow", { place: "holder", scale: 1.6, below: true, opacity: 0.5 }),
        fx("jb2a.magic_signs.rune.illusion.loop.purple", { place: "holder", scale: 1.25, below: true, opacity: 0.55 })
      ], { state: "blessingKings" })
    ]
  },
  // 04's Greater Blessing at rank 2: a golden ring thrown out from the Paladin across the 30 feet it reaches.
  // Its own event card (`effects/class-pass.mjs#landClassPassUse`) is posted only where a creature was
  // blessed; the Light on each creature is the blessing's own arrival above, off its laid effect, so it is
  // not drawn twice. The ring is a white pulse, so it takes a TINT (`WH_ROWAN`, a warm gold): a hue rotation
  // (`GOLD_B`) moves nothing on white.
  "greater-blessing": {
    cues: [cue("use", [
      fx("jb2a.extras.tmfx.outpulse.circle.01.normal", { place: "source", sizeFt: 60, filter: "WH_ROWAN" }),
      snd("psfx.1st-level-spells.bless.v1.004", { volume: 0.6 })
    ])]
  }
});

/**
 * **WHAT EACH DOOR WRITES, BY CONTRACT** (`animation-table.test.mjs#firesOf` reads it, as it reads
 * `WH_RECORDS`): the triggers its records carry, the states its laid effects name and the bindings it holds.
 * `class-pass-animations.test.mjs` holds every door here to its marker in `module/`.
 */
export const CLASS_PASS_RECORDS = Object.freeze({
  "presence-of-mind": Object.freeze({ triggers: Object.freeze(["use"]), states: Object.freeze([]), bindings: Object.freeze([]) }),
  "arcane-mastery": Object.freeze({ triggers: Object.freeze(["use", "effect"]), states: Object.freeze(["arcaneMastery"]), bindings: Object.freeze(["effect"]) }),
  blessing: Object.freeze({ triggers: Object.freeze(["effect"]), states: Object.freeze(["blessingKings", "blessingMight", "blessingWisdom"]), bindings: Object.freeze(["effect"]) }),
  "greater-blessing": Object.freeze({ triggers: Object.freeze(["use"]), states: Object.freeze([]), bindings: Object.freeze([]) })
});

/**
 * **THE PASS'S ITEMS WITH NO PICTURE OF THEIR OWN, AND WHY** (the plan's table): each is drawn by a row that
 * already stands, or happens where no card records it.
 */
export const CLASS_PASS_NO_ROW = Object.freeze({
  // The Quarry carried to a new mark is the mark's own write; nothing posts a card for it.
  quarry: "The Quarry kept across a new mark is a pool left unemptied: no card records it and nothing is cast.",
  // Time Warp's own row (`audit-arcane-animations.mjs`) plays on its Use, whatever its rung.
  "time-warp": "Its row stands in audit-arcane-animations.mjs and plays on its Use; the Half-Action changes no picture.",
  // Curse of Agony's cast plays its spell's row; the rung is not a picture.
  "curse-of-agony": "The spell's own row plays on its cast; the Half-Action changes no picture."
});
