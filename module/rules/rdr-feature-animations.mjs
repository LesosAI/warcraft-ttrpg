/**
 * **WHAT THE ROGUE, THE DRUID AND THE RANGER LOOK LIKE AND SOUND LIKE** (the Rogue, Druid and Ranger rework's
 * Phase 6; the lead: *"We need to include automation and any animations and sound to the build"*). D-723 to D-730
 * are the standing rules, and `witch-hunter-animations.mjs` is the shape. Pure data and pure record readers, no
 * Foundry imports. What it hands the tables:
 *
 *  - `RDR_FEATURE_ANIMATIONS`: a row for every feature, talent, finisher, Aspect, shape and poison family of the
 *    three classes whose door writes a record, spread into `animation-table.mjs#FEATURE_ANIMATIONS`;
 *  - `RDR_FILTERS`: their recolours, spread into `animation-table.mjs#FILTERS`;
 *  - `RDR_DIRECTIONS`: what each picture should look like, spread into `tools/animation/directions.mjs`;
 *  - `RDR_RECORDS`: what each key's door fires, for `animation-table.test.mjs#firesOf`;
 *  - `ROGUE_NO_ROW`, `DRUID_NO_ROW`, `RANGER_NO_ROW`: every feature and talent that plays nothing of its own, each
 *    with its reason in words (`rdr-feature-animations.test.mjs` holds every one of the three classes' features and
 *    talents to a row or a reason).
 *
 * **The finishers and the poisons ride the attack card** (`dice/workflows.mjs#attackRecords`' `firedBy`): the hit
 * names the finisher it paid for (`eviscerate`, `kidney-shot`, `rupture`) and the family of each poison it landed
 * (`poison:<family>`), through `rdrHitAnimRows`. Slice and Dice and Expose Armor are states the reconciler ends
 * (D-729), and Shackle is the talent's own row. **The Aspects ride the Ranger's own update** (`effects/ranger-aspects.mjs`
 * writes `azerothAspectCue` on the write that takes one) and stand as marks on the Ranger while held. **A travel
 * shape is its own state** (`stag`, `reefShark`, `strigidOwl`), and leaving any Shapeshift form is read off the
 * effect's deletion (`animation/records.mjs#shapeLeaveRecords`).
 *
 * The sound library is PSFX's alone, which holds no animal cry, no chain and no grunt: each such sound below is the
 * nearest PSFX holds, and each is marked MY READING where the plan named another. **Every asset is a full leaf key
 * held against `tools/animation/assets.json`** (D-723), **every cue carries a sound step**, a picture on the ground
 * plays under the tokens (D-2211), and **every number is a starting value** for the lead to read in play.
 */

/** An effect step. */
const fx = (asset, options = {}) => Object.freeze({ kind: "effect", asset, ...options });
/** A sound step. */
const snd = (asset, options = {}) => Object.freeze({ kind: "sound", asset, ...options });
/** A cue; a cue naming a `state` answers only a record that carries it. */
const cue = (trigger, steps, { state = null } = {}) => Object.freeze({ trigger, steps: Object.freeze(steps), ...(state ? { state } : {}) });
/** A loop; an `effect` loop names the state it follows. */
const loop = (binding, layers, { state = null } = {}) => Object.freeze({ binding, layers: Object.freeze(layers), ...(state ? { state } : {}) });

/* ------------------------------------------------------------------ */
/*  The recolours                                                       */
/* ------------------------------------------------------------------ */

/**
 * **THE RECOLOURS**, spread into `animation-table.mjs#FILTERS`. A tint multiplies, so it suits a near-white or grey
 * file. The four poison families (MY READING of the plan's *one impact tint a poison family*), bark brown for
 * Oakskin, a leaf green for the Druid's mist, and one colour for each Aspect's animal.
 */
export const RDR_FILTERS = Object.freeze({
  RDR_VENOM: Object.freeze({ tint: "#58c040", brightness: 1 }),
  RDR_CRIPPLE: Object.freeze({ tint: "#d0a030", brightness: 1 }),
  RDR_MIND: Object.freeze({ tint: "#9a50d0", brightness: 1.05 }),
  RDR_SIGHT: Object.freeze({ saturate: -0.9, brightness: 0.8 }),
  RDR_BARK: Object.freeze({ tint: "#8a5a2a", brightness: 0.95 }),
  RDR_LEAF: Object.freeze({ tint: "#7ad060", brightness: 1.05 }),
  RDR_HAWK: Object.freeze({ tint: "#e0a040", brightness: 1.05 }),
  RDR_MONKEY: Object.freeze({ tint: "#c07a40", brightness: 1 }),
  RDR_CHEETAH: Object.freeze({ tint: "#f0d040", brightness: 1.05 }),
  RDR_BEAST: Object.freeze({ tint: "#b04030", brightness: 0.95 }),
  RDR_PACK: Object.freeze({ tint: "#9fb0c8", brightness: 1.05 }),
  RDR_WILD: Object.freeze({ tint: "#40b060", brightness: 1 })
});

/* ------------------------------------------------------------------ */
/*  The keys the doors write                                            */
/* ------------------------------------------------------------------ */

/** The four poison families a poisoned hit is tinted by. */
export const POISON_FAMILIES = Object.freeze(["venom", "cripple", "mind", "sight"]);
/** A poison family's hit key. */
export const poisonHitKey = family => `poison:${family}`;
export const POISON_HIT_KEYS = Object.freeze(POISON_FAMILIES.map(poisonHitKey));

const CRIPPLE_STATUSES = Object.freeze(["slowed", "entangled", "prone", "restrained"]);
const MIND_STATUSES = Object.freeze(["frightened", "charmed", "stunned", "silenced", "dazed", "unconscious"]);
const SIGHT_STATUSES = Object.freeze(["blinded", "deafened"]);

/**
 * **THE FAMILY OF A POISON ON A BLADE** (MY READING: 08 §12's poisons sorted by what they do): one that blinds is
 * `sight`, one that slows, roots or trips is `cripple`, one that frightens, charms, stuns or silences is `mind`, and
 * every other (the damage poisons) is `venom`. Read off the statuses the coating lays, carried or not, then its name.
 *
 * @param {object|null} coating  one of `consumables.mjs#coatingsOf`'s entries
 * @returns {string|null}  null for anything that is not a poison
 */
export function poisonFamilyOf(coating) {
  if (!coating || typeof coating !== "object" || coating.kind !== "poison") return null;
  const statuses = [
    ...(Array.isArray(coating.statuses) ? coating.statuses : []),
    ...(Array.isArray(coating.carried?.statuses) ? coating.carried.statuses : [])
  ].map(s => String(s ?? "").toLowerCase());
  if (statuses.some(s => SIGHT_STATUSES.includes(s))) return "sight";
  if (statuses.some(s => MIND_STATUSES.includes(s))) return "mind";
  if (statuses.some(s => CRIPPLE_STATUSES.includes(s))) return "cripple";
  const name = String(coating.name ?? "");
  if (/blind/i.test(name)) return "sight";
  if (/mind|numb|sleep|dread/i.test(name)) return "mind";
  if (/crippl|slow|paraly/i.test(name)) return "cripple";
  return "venom";
}

/** 02's finishers that play a hit of their own, by `finishers.mjs#FINISHER_ORDER`'s key. */
export const FINISHER_HIT_KEYS = Object.freeze({ eviscerate: "eviscerate", kidneyShot: "kidney-shot", rupture: "rupture" });

/**
 * **WHAT A HIT'S RECORD NAMES FOR THE ROGUE** (`dice/workflows.mjs#attackRecords`' `fired`, read by
 * `spellbreaker-feature-animations.mjs#firedKeysOf`): the finisher the hit paid for, where it plays a picture of its
 * own, and one row a poison family the hit landed. A miss pays and lands nothing, so the caller hands nothing.
 *
 * @param {{finisher?: string|null, coatings?: object[]}} o
 * @returns {Array<{animKey: string}>}
 */
export function rdrHitAnimRows({ finisher = null, coatings = [] } = {}) {
  const out = [];
  const key = typeof finisher === "string" && Object.hasOwn(FINISHER_HIT_KEYS, finisher) ? FINISHER_HIT_KEYS[finisher] : null;
  if (key) out.push({ animKey: key });
  for (const c of Array.isArray(coatings) ? coatings : []) {
    const family = poisonFamilyOf(c);
    if (family) out.push({ animKey: poisonHitKey(family) });
  }
  return out;
}

/** Poison Craft's second batch (02's **Poisoner**), a state on the craft card's record. */
export const SECOND_BATCH_STATE = "second";
/** The brief mark Tricks of the Trade leaves on the creature it was made against. */
export const TRICKS_MARK_KEY = "tricks-of-the-trade:mark";
/** Deterrence's Focus, posted as its own feature event (`effects/ranger-rework.mjs`). */
export const DETERRENCE_FOCUS_KEY = "deterrence-focus";

/** A sceneId/tokenId pair, or null. */
function at(raw, sceneId = null) {
  const tokenId = typeof raw?.tokenId === "string" && raw.tokenId ? raw.tokenId : null;
  if (!tokenId) return null;
  const scene = typeof raw?.sceneId === "string" && raw.sceneId ? raw.sceneId : sceneId;
  return { sceneId: scene ?? null, tokenId };
}

/**
 * **THE EVENTS A ROGUE'S CARD IS FILED UNDER** that its own `featureKey` cannot say: Poison Craft's card
 * (`kind: "poisonCraft"`, a successful craft only, the second batch a state) at the speaker's token, and Tricks of
 * the Trade's card (`kind: "rogueTricks"`) from the Rogue to the ally, with a brief mark on the creature it was made
 * against. Empty for any other card.
 *
 * @param {object} flags  the card's `flags["azeroth-rpg"]`
 * @returns {Array<{identifier: string, states: string[], source: object|null, targets: object[], fromSpeaker: boolean}>}
 */
export function rdrCardEvents(flags) {
  if (!flags || typeof flags !== "object") return [];
  if (flags.kind === "poisonCraft") {
    const craft = flags.poisonCraft ?? null;
    if (craft?.success !== true || !Array.isArray(craft.made) || !craft.made.length) return [];
    return [{ identifier: "poison-craft", states: craft.second === true ? [SECOND_BATCH_STATE] : [], source: null, targets: [], fromSpeaker: true }];
  }
  if (flags.kind === "rogueTricks") {
    const source = at(flags.source);
    const sceneId = source?.sceneId ?? null;
    const ally = at(flags.ally, sceneId);
    const target = at(flags.target, sceneId);
    const out = [];
    if (source && ally) out.push({ identifier: "tricks-of-the-trade", states: [], source, targets: [ally], fromSpeaker: false });
    if (target) out.push({ identifier: TRICKS_MARK_KEY, states: [], source, targets: [target], fromSpeaker: false });
    return out;
  }
  return [];
}

/* ---- the Aspects ---- */

/** `effects/ranger-aspects.mjs#ASPECT_CUE_OPTION`, named here because an effects module reads Foundry at import. */
export const ASPECT_CUE_OPTION = "azerothAspectCue";
/** The six Aspects' names, by `aspects.mjs#ASPECT_ORDER`'s key: each is the key its picture is filed under. */
export const ASPECT_NAMES = Object.freeze({
  hawk: "Aspect of the Hawk",
  monkey: "Aspect of the Monkey",
  cheetah: "Aspect of the Cheetah",
  beast: "Aspect of the Beast",
  pack: "Aspect of the Pack",
  wild: "Aspect of the Wild"
});
/** An Aspect's key (`aspect-of-the-hawk`), or null. */
export const aspectKeyOf = key => (Object.hasOwn(ASPECT_NAMES, key)
  ? ASPECT_NAMES[key].toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") : null);
/** The four Aspects no class feature is named for (Pack and Wild are their features' own keys). */
export const ASPECT_EVENT_KEYS = Object.freeze(["hawk", "monkey", "cheetah", "beast"].map(aspectKeyOf));

/**
 * **AN ASPECT TAKEN** (`effects/ranger-aspects.mjs` writes `{sceneId, tokenId, took, dropped}` under
 * `azerothAspectCue` on the update that takes it): one `use` event under the Aspect's key at the Ranger. A drop plays
 * nothing of its own; its mark's loop simply ends (D-729).
 *
 * @param {object} options  an `updateActor` hook's operation options
 * @returns {Array<{identifier: string, source: {sceneId: string|null, tokenId: string}}>}
 */
export function aspectCueEvents(options = {}) {
  const raw = options?.[ASPECT_CUE_OPTION] ?? null;
  const source = at(raw);
  const identifier = aspectKeyOf(raw?.took);
  return source && identifier ? [{ identifier, source }] : [];
}

/**
 * **THE ASPECTS A RANGER HOLDS, AS MARKS** on the Ranger's own tokens (the record `{held, loss}` under
 * `flags.azeroth-rpg.aspects`): one a held Aspect, named for it. MY READING: the Cheetah's loop stands while it is
 * held even in the turn its benefits are lost to damage, which the sheet's chip says in words.
 *
 * @param {object|null} raw  the actor's `aspects` flag
 * @returns {Array<{key: string, name: string}>}
 */
export function aspectMarks(raw) {
  const held = Array.isArray(raw?.held) ? raw.held : [];
  return [...new Set(held)].filter(k => Object.hasOwn(ASPECT_NAMES, k)).map(key => ({ key, name: ASPECT_NAMES[key] }));
}

/* ---- Sprint ---- */

/** The option Sprint's free Move rides, on the combatant update that spends it (`documents/combat.mjs#spendMovement`). */
export const SPRINT_CUE_OPTION = "azerothSprintCue";

/** Sprint's free Move, spent: one `use` event at the Rogue's token, or none. */
export function sprintCueEvents(options = {}) {
  const source = at(options?.[SPRINT_CUE_OPTION] ?? null);
  return source ? [{ identifier: "sprint", source }] : [];
}

/* ---- the shapes and the states ---- */

/** The three travel shapes (`shapes.mjs#TRAVEL_KINDS`), each its own state on Shapeshift's record. */
export const TRAVEL_STATES = Object.freeze(["stag", "reefShark", "strigidOwl"]);
/** The state a Shapeshift form's leaving carries: the travel shape's own, or `shapeLeft` for a beast. */
export const shapeLeftState = kind => (TRAVEL_STATES.includes(kind) ? `${kind}Left` : "shapeLeft");
export const SHAPE_LEFT_STATES = Object.freeze(["shapeLeft", ...TRAVEL_STATES.map(k => `${k}Left`)]);

/* ------------------------------------------------------------------ */
/*  The clips                                                           */
/* ------------------------------------------------------------------ */

const POISON_MARK = "jb2a.markers.poison.dark_green.01";
const POISON_ICON = "jb2a.icon.poison.dark_green";
const VAPOUR = "jb2a.fumes.04.complete.grey";
const FLASK = "jb2a.throwable.throw.flask.01.orange";
const SPLASH_RED = "jb2a.liquid.splash02.red";
const SLASH = "jb2a.melee_generic.slash.01.orange";
const FIST = "jb2a.melee_generic.creature_attack.fist.001.red";
const DAGGER = "jb2a.dagger.throw.01.white";
const GLINT = "jb2a.glint.yellow.few";
const SMOKE_PUFF = "jb2a.smoke.puff.centered.grey";
const SMOKE_RING = "jb2a.smoke.puff.ring.01.white";
const SMOKE_FIELD = "jb2a.template_circle.smoke.001.loop.400px.001.greenpurple";
const MISTY = "jb2a.misty_step.01.blue";
const BOON_MARK = "jb2a.condition.boon.01.002.green";
const CRACK = "jb2a.markers.shield_cracked.purple.01";
const CRACK_ICON = "jb2a.icon.shield_cracked.purple";
const CHAIN_LOOP = "jb2a.markers.chain.standard.loop.01.red";
const BARK_IN = "jb2a.aura_themed.01.inward.complete.wood.01.green";
const BARK_LOOP = "jb2a.aura_themed.01.orbit.loop.wood.01.green";
const LEAVES = "jb2a.swirling_leaves.complete.01.green";
const LEAF_WIND = "jb2a.wind_lines.01.leaves.01.green";
const GUST = "jb2a.gust_of_wind.veryfast";
const HEAL_GREEN = "jb2a.healing_generic.200px.green";
const HEAL_BURST = "jb2a.healing_generic.burst.greenorange";
const GROWTH = "jb2a.plant_growth.03.round.2x2.complete.greenyellow";
const VINES = "jb2a.vine.complete.nature.group.01.green";
const RAIN = "jb2a.template_square.raindrops.001.5x5.instant.combined.blue";
const SPLASH_WATER = "jb2a.impact.water.02.blue";
const FEATHERS = "jb2a.swirling_feathers.outburst.01.textured";
const CLAWS = "jb2a.claws.200px.red";
const BITE = "jb2a.bite.200px.red";
const OUTPULSE = "jb2a.extras.tmfx.outpulse.circle.01.normal";
const INPULSE = "jb2a.extras.tmfx.inpulse.circle.01.normal";
const RING_LOOP = "jb2a.template_circle.out_pulse.01.loop.bluewhite";
const BORDER = "jb2a.token_border.circle.static.blue.001";
const BUFF = "jb2a.on_token_buff.001.001.orangeyellow";
const SHIELD_IN = "jb2a.shield.01.intro.blue";
const IMPACT = "jb2a.impact.004.blue";
const IMPACT_ORANGE = "jb2a.impact.005.orange";
const GROUND_CRACK = "jb2a.impact.ground_crack.01.orange";
const ARROW_GLOW = "jb2a.ui.indicator.yellow.01.01";
const STARS = "jb2a.twinkling_stars.points04.white";
const FIREFLIES = "jb2a.fireflies.few.01.green";
const SLEEP = "jb2a.sleep.symbol.pink";

const S = Object.freeze({
  cork: "psfx.consumables.potions-vials.cork-bottle.002",
  glass: "psfx.consumables.food-and-drink.open.drink.glassbottle.twistcap.001",
  hiss: "psfx.cantrips.acid-splash.v1",
  spray: "psfx.cantrips.poison-spray.v1",
  thud: "psfx.impacts.bludgeoning.v1",
  slash: "psfx.impacts.slashing.v1",
  sword: "psfx.weapon-attacks.sword.v1",
  lightA: "psfx.weapon-swooshes.light.v1.group02",
  lightB: "psfx.weapon-swooshes.light.v1.group04",
  heavy: "psfx.weapon-swooshes.heavy.v1.group02",
  rend: "psfx.creature.dragons.attacks.rend.cold",
  misty: "psfx.2nd-level-spells.misty-step.v1.intro.generic",
  mistyOut: "psfx.2nd-level-spells.misty-step.v1.outro.generic",
  boon: "psfx.conditions.boon.002.01",
  roar: "psfx.creature.dragons.roar.small",
  earth: "psfx.casting.earth.001",
  water: "psfx.casting.water.001",
  wings: "psfx.creature.movement.flight.wings.small",
  hooves: "psfx.creature.movement.footsteps.outdoors.002.sequence",
  step: "psfx.creature.movement.footsteps.outdoors.002.single",
  vines: "psfx.1st-level-spells.entangle.vines.v1.001.intro",
  moon: "psfx.2nd-level-spells.moonbeam.intro.v1.002",
  ahh: "psfx.consumables.food-and-drink.reaction.masc.ahh.001",
  gust: "psfx.cantrips.gust.v1",
  chimes: "psfx.cantrips.dancing-lights.v1.002",
  cure: "psfx.1st-level-spells.cure-wounds.v1.001",
  bless: "psfx.1st-level-spells.bless.v1.002",
  shield: "psfx.1st-level-spells.shield-spell.intro.v1.003",
  whisperM: "psfx.incantations.whispers.masc.001.forward.standard.004",
  whisperF: "psfx.incantations.whispers.fem.001.forward.standard.003",
  bow: "psfx.ranged-weapons.longbow.v1",
  sleep: "psfx.1st-level-spells.sleep.v1.001",
  thunder: "psfx.cantrips.thunderclap.v1",
  casting: "psfx.casting.generic.001",
  psychic: "psfx.impacts.magicaleffects.psychic"
});

/* ------------------------------------------------------------------ */
/*  The rows                                                            */
/* ------------------------------------------------------------------ */

/** A poisoned hit, tinted by its family, with a wet hiss (the plan: *one impact tint a poison family*). */
const poisonHit = filter => ({
  cues: [cue("hit", [
    fx(POISON_MARK, { place: "target", scale: 0.55, filter }),
    fx(SPLASH_RED, { place: "target", scale: 0.35, filter, opacity: 0.8 }),
    snd(S.hiss, { volume: 0.45 })
  ])]
});

/** An Aspect taken (a flash of the animal's colour about the Ranger) and its mark standing on the Ranger. */
const aspectRow = (filter, sound, { radiusFt = 0 } = {}) => ({
  cues: [cue("use", [
    fx(OUTPULSE, { place: "source", scale: 1.1, filter }),
    fx(BUFF, { place: "source", scale: 0.8, filter, delay: 120 }),
    ...sound
  ])],
  loops: [loop("mark", [
    fx(BORDER, { place: "holder", scale: 1.15, filter, opacity: 0.6, below: true }),
    ...(radiusFt ? [fx(RING_LOOP, { place: "holder", sizeFt: radiusFt * 2, filter, opacity: 0.25, below: true })] : [])
  ])]
});

/** A plain buff a granted Use lays on its user: a glow and a sound. */
const selfBuff = (asset, filter, sounds) => ({
  cues: [cue("use", [fx(asset, { place: "source", scale: 0.9, ...(filter ? { filter } : {}) }), ...sounds])]
});

export const RDR_FEATURE_ANIMATIONS = Object.freeze({
  /* ================= THE ROGUE (02 §7, 04's five branches) ================= */
  // Pummel: a short blow at the creature casting, with a dull thud.
  pummel: {
    cues: [cue("use", [fx(FIST, { place: "target", scale: 0.6 }), snd(S.thud, { volume: 0.55 })])]
  },
  // Poison Craft: a vial and green vapour at the Rogue as the doses are made, glass and a cork; the second batch
  // (**Poisoner**) plays the vial again a moment later.
  "poison-craft": {
    cues: [
      cue("use", [
        fx(POISON_ICON, { place: "source", scale: 0.5 }),
        fx(VAPOUR, { place: "source", scale: 0.7, filter: "RDR_VENOM", opacity: 0.7, delay: 150 }),
        snd(S.glass, { volume: 0.45 }),
        snd(S.cork, { volume: 0.4, delay: 300 })
      ]),
      cue("use", [
        fx(POISON_ICON, { place: "source", scale: 0.5, delay: 900 }),
        snd(S.cork, { volume: 0.4, delay: 900 })
      ], { state: SECOND_BATCH_STATE })
    ]
  },
  // Poisoner: the poison worked onto the blade at the Rogue, with a cork.
  poisoner: {
    cues: [cue("use", [fx(POISON_MARK, { place: "source", scale: 0.5, filter: "RDR_VENOM" }), snd(S.cork, { volume: 0.4 }), snd(S.hiss, { volume: 0.25, delay: 200 })])]
  },
  // Vanish: a puff of smoke where the Rogue stood and a soft fading.
  vanish: {
    cues: [cue("use", [fx(SMOKE_PUFF, { place: "source", scale: 0.9 }), fx(MISTY, { place: "source", scale: 0.7, filter: "DESATURATE", delay: 100 }), snd(S.misty, { volume: 0.5 })])]
  },
  // Eviscerate: a heavier slash on the impact, with a blade and a low thud.
  eviscerate: {
    cues: [cue("hit", [fx(SLASH, { place: "target", scale: 0.9 }), fx(IMPACT_ORANGE, { place: "target", scale: 0.45, delay: 120 }), snd(S.sword, { volume: 0.55 }), snd(S.thud, { volume: 0.4, delay: 120 })])]
  },
  // Slice and Dice: a quick double flash of steel as it lands, and a pale whirl at the Rogue's feet while it lasts.
  "slice-and-dice": {
    cues: [cue("effect", [
      fx(GLINT, { place: "effect", scale: 0.7 }),
      fx(SLASH, { place: "effect", scale: 0.5, opacity: 0.7, delay: 120 }),
      snd(S.lightA, { volume: 0.45 }),
      snd(S.lightB, { volume: 0.45, delay: 160 })
    ], { state: "sliceAndDice" })],
    loops: [loop("effect", [fx(BORDER, { place: "holder", scale: 1.1, filter: "STAR_Y", opacity: 0.45, below: true })], { state: "sliceAndDice" })]
  },
  // Kidney Shot: a blunt impact low on the creature, a dull blow. MY READING: PSFX has no grunt; the Stunned is the
  // condition's own picture.
  "kidney-shot": {
    cues: [cue("hit", [fx(FIST, { place: "target", scale: 0.45 }), fx(IMPACT, { place: "target", scale: 0.4, delay: 80 }), snd(S.thud, { volume: 0.6 })])]
  },
  // Expose Armor: plate cracking on the creature as it lands, and a cracked mark on it for the minute. MY READING:
  // PSFX's nearest *metal tearing* is a dragon's rend.
  "expose-armor": {
    cues: [cue("effect", [
      fx(CRACK_ICON, { place: "effect", scale: 0.5 }),
      fx(IMPACT, { place: "effect", scale: 0.4, delay: 100 }),
      snd(S.rend, { volume: 0.5 }),
      snd(S.slash, { volume: 0.35, delay: 100 })
    ], { state: "exposeArmor" })],
    loops: [loop("effect", [fx(CRACK, { place: "holder", scale: 0.6, opacity: 0.55 })], { state: "exposeArmor" })]
  },
  // Rupture: a spray of blood on the hit, a wet cut.
  rupture: {
    cues: [cue("hit", [fx(SPLASH_RED, { place: "target", scale: 0.6 }), fx(SLASH, { place: "target", scale: 0.5, opacity: 0.7 }), snd(S.slash, { volume: 0.5 }), snd(S.hiss, { volume: 0.25, delay: 120 })])]
  },
  // Tricks of the Trade: a thrown glint from the Rogue to the ally, a whistle of steel and a boon chime.
  "tricks-of-the-trade": {
    cues: [cue("use", [
      fx(DAGGER, { place: "source>target", travel: "stretch", scale: 0.6 }),
      fx(GLINT, { place: "targets", scale: 0.6, delay: 300 }),
      snd(S.lightB, { volume: 0.45 }),
      snd(S.boon, { volume: 0.35, delay: 300 })
    ])]
  },
  // ... and a brief mark on the creature the attack was made against.
  [TRICKS_MARK_KEY]: {
    cues: [cue("use", [fx(ARROW_GLOW, { place: "targets", scale: 0.5 }), snd(S.whisperM, { volume: 0.3 })])]
  },
  // The four poison families on a hit.
  [poisonHitKey("venom")]: poisonHit("RDR_VENOM"),
  [poisonHitKey("cripple")]: poisonHit("RDR_CRIPPLE"),
  [poisonHitKey("mind")]: poisonHit("RDR_MIND"),
  [poisonHitKey("sight")]: poisonHit("RDR_SIGHT"),
  // 04's Rogue talents with a Use.
  "cloak-of-shadows": {
    cues: [cue("use", [fx("jb2a.energy_field.02.above.blue", { place: "source", scale: 0.8, filter: "DARKEN" }), snd(S.shield, { volume: 0.45 }), snd(S.whisperF, { volume: 0.25, delay: 150 })])]
  },
  feint: {
    cues: [cue("use", [fx(GLINT, { place: "target", fallback: "source", scale: 0.6 }), snd(S.lightA, { volume: 0.45 })])]
  },
  overkill: {
    cues: [cue("use", [fx("jb2a.sneak_attack.dark_green", { place: "source", scale: 0.6, filter: "DARKEN" }), snd(S.whisperM, { volume: 0.35 })])]
  },
  preparation: {
    cues: [cue("use", [fx(INPULSE, { place: "source", scale: 0.9, filter: "DARKEN" }), snd(S.lightA, { volume: 0.35 }), snd(S.cork, { volume: 0.3, delay: 200 })])]
  },
  "shadow-dance": {
    cues: [cue("use", [fx(MISTY, { place: "source", scale: 0.8, filter: "DARKEN" }), fx(SMOKE_RING, { place: "source", scale: 0.6, filter: "DARKEN", delay: 100 }), snd(S.misty, { volume: 0.45 })])]
  },
  // Smoke Bomb: a puff where it bursts, then grey smoke standing over the ground for as long as the Region stands.
  "smoke-bomb": {
    cues: [
      cue("use", [fx(SMOKE_PUFF, { place: "source", scale: 0.6 }), snd(S.thud, { volume: 0.35 })]),
      cue("region", [fx(SMOKE_RING, { place: "region", area: 1, below: true }), snd(S.misty, { volume: 0.4 })])
    ],
    loops: [loop("region", [fx(SMOKE_FIELD, { place: "region", area: 1, filter: "DESATURATE", opacity: 0.6, below: true })])]
  },
  // Garrote: a cord drawn tight, a slash at the throat and a hiss.
  garrote: {
    cues: [cue("hit", [fx(SLASH, { place: "target", scale: 0.45, filter: "DARKEN" }), fx(SPLASH_RED, { place: "target", scale: 0.3, delay: 100 }), snd(S.slash, { volume: 0.45 })])]
  },
  // Elusive: a puff of dust where the Rogue steps to after the miss.
  // Sprint: dust kicked up behind the Rogue, under the token, and quick feet.
  sprint: {
    cues: [cue("use", [
      fx("jb2a.smoke.puff.side.grey", { place: "source", scale: 0.7, below: true }),
      fx("jb2a.wind_lines.01.02.white", { place: "source", scale: 0.8, opacity: 0.8 }),
      snd(S.hooves, { volume: 0.35 }),
      snd(S.lightB, { volume: 0.3 })
    ])]
  },
  // Evasion: the blast goes past - a gust and a glint where the Rogue twists clear.
  evasion: {
    cues: [cue("use", [
      fx("jb2a.wind_lines.01.01.white", { place: "source", scale: 0.8 }),
      fx(GLINT, { place: "source", scale: 0.5, delay: 120 }),
      snd(S.lightA, { volume: 0.4 }),
      snd(S.step, { volume: 0.3, delay: 100 })
    ])]
  },
  elusive: {
    cues: [cue("use", [fx(SMOKE_RING, { place: "source", scale: 0.5, filter: "DESATURATE" }), snd(S.misty, { volume: 0.3 })])]
  },

  /* ================= THE DRUID (02 §7, 04's three branches) ================= */
  // Shapeshift: a beast form taken is leaves and a growl; a travel shape is leaf and mist with its own sound (hooves,
  // a splash, wings); leaving any form is the same leaves falling away.
  shapeshift: {
    cues: [
      cue("effect", [fx(LEAVES, { place: "effect", scale: 0.9 }), fx(CLAWS, { place: "effect", scale: 0.4, delay: 150 }), snd(S.roar, { volume: 0.45 }), snd(S.earth, { volume: 0.3 })], { state: "shape" }),
      cue("effect", [fx(LEAF_WIND, { place: "effect", scale: 0.9 }), fx(MISTY, { place: "effect", scale: 0.6, filter: "RDR_LEAF", delay: 100 }), snd(S.hooves, { volume: 0.5 })], { state: "stag" }),
      cue("effect", [fx(LEAF_WIND, { place: "effect", scale: 0.9 }), fx(SPLASH_WATER, { place: "effect", scale: 0.6, delay: 100 }), snd(S.water, { volume: 0.5 })], { state: "reefShark" }),
      cue("effect", [fx(LEAF_WIND, { place: "effect", scale: 0.9 }), fx(FEATHERS, { place: "effect", scale: 0.6, delay: 100 }), snd(S.wings, { volume: 0.5 })], { state: "strigidOwl" }),
      cue("effect", [fx(LEAVES, { place: "effect", scale: 0.7 }), snd(S.earth, { volume: 0.3 })], { state: "shapeLeft" }),
      cue("effect", [fx(LEAF_WIND, { place: "effect", scale: 0.8 }), fx(MISTY, { place: "effect", scale: 0.5, filter: "RDR_LEAF" }), snd(S.step, { volume: 0.4 })], { state: "stagLeft" }),
      cue("effect", [fx(LEAF_WIND, { place: "effect", scale: 0.8 }), fx(SPLASH_WATER, { place: "effect", scale: 0.5 }), snd(S.water, { volume: 0.35 })], { state: "reefSharkLeft" }),
      cue("effect", [fx(LEAF_WIND, { place: "effect", scale: 0.8 }), fx(FEATHERS, { place: "effect", scale: 0.5 }), snd(S.wings, { volume: 0.35 })], { state: "strigidOwlLeft" })
    ]
  },
  // Oakskin: bark closing over the Druid, wood creaking (MY READING: PSFX's vines are the nearest creak), and a bark
  // ring about the Druid for as long as it stands.
  oakskin: {
    cues: [cue("use", [fx(BARK_IN, { place: "source", scale: 0.9, filter: "RDR_BARK" }), snd(S.vines, { volume: 0.5 })])],
    loops: [loop("effect", [fx(BARK_LOOP, { place: "holder", scale: 0.9, filter: "RDR_BARK", opacity: 0.55 })], { state: "oakskin" })]
  },
  // Second Spring: a green column and roots at the ally brought back, a swell and a breath.
  "second-spring": {
    cues: [cue("use", [
      fx(GROWTH, { place: "targets", fallback: "source", scale: 0.8, below: true }),
      fx(HEAL_GREEN, { place: "targets", fallback: "source", scale: 0.9, delay: 200 }),
      snd(S.moon, { volume: 0.5 }),
      snd(S.ahh, { volume: 0.4, delay: 900 })
    ])]
  },
  // Dreamwalk's healing Use (04's Dreamstate): a soft green glow on the creature healed.
  dreamwalk: {
    cues: [cue("use", [fx(FIREFLIES, { place: "targets", fallback: "source", scale: 0.7 }), fx(HEAL_GREEN, { place: "targets", fallback: "source", scale: 0.6 }), snd(S.cure, { volume: 0.4 })])]
  },
  // 04's Druid talents with a Use.
  berserk: {
    cues: [cue("use", [fx(BUFF, { place: "source", scale: 0.9, filter: "SCORCH" }), fx(CLAWS, { place: "source", scale: 0.4 }), snd(S.roar, { volume: 0.55 })])]
  },
  "celestial-focus": {
    cues: [cue("use", [fx(STARS, { place: "source", scale: 0.8 }), snd(S.moon, { volume: 0.4 })])]
  },
  "force-of-nature": {
    cues: [cue("use", [fx(VINES, { place: "source", scale: 0.7, below: true }), fx(LEAVES, { place: "source", scale: 0.8 }), snd(S.vines, { volume: 0.5 }), snd(S.earth, { volume: 0.35, delay: 200 })])]
  },
  "natures-swiftness": {
    cues: [cue("use", [fx(LEAF_WIND, { place: "source", scale: 0.8 }), snd(S.casting, { volume: 0.4 })])]
  },
  "predators-swiftness": {
    cues: [cue("use", [fx(CLAWS, { place: "source", scale: 0.4, filter: "RDR_LEAF" }), fx(LEAF_WIND, { place: "source", scale: 0.7 }), snd(S.lightA, { volume: 0.4 })])]
  },
  "survival-instincts": {
    cues: [cue("use", [fx(BARK_IN, { place: "source", scale: 0.8 }), snd(S.roar, { volume: 0.35 }), snd(S.shield, { volume: 0.3, delay: 150 })])]
  },
  swiftmend: {
    cues: [cue("use", [fx(HEAL_BURST, { place: "targets", fallback: "source", scale: 0.8 }), snd(S.cure, { volume: 0.5 })])]
  },
  symbiosis: {
    cues: [cue("use", [fx("jb2a.energy_strands.in.green.01", { place: "targets", fallback: "source", scale: 0.6 }), fx(LEAVES, { place: "source", scale: 0.5 }), snd(S.bless, { volume: 0.4 })])]
  },
  // Tranquillity: a soft green rain under the tokens about the Druid, chimes and rain (MY READING: PSFX's dancing
  // lights for the chimes and its water casting for the rain).
  tranquillity: {
    cues: [cue("use", [
      fx(RAIN, { place: "source", sizeFt: 60, filter: "RDR_LEAF", opacity: 0.7, below: true }),
      fx(HEAL_GREEN, { place: "source", scale: 0.9, delay: 200 }),
      snd(S.chimes, { volume: 0.45 }),
      snd(S.water, { volume: 0.3, delay: 150 })
    ])]
  },
  // Typhoon: wind at the Druid as it is cast, and a gust along the cone the card set down, flashing over the
  // tokens (D-2216), with a gust.
  typhoon: {
    cues: [
      cue("use", [fx(LEAF_WIND, { place: "source", scale: 0.9 }), snd(S.gust, { volume: 0.45 })]),
      cue("region", [fx(GUST, { place: "region-cone", travel: "stretch", opacity: 0.85 }), snd(S.thunder, { volume: 0.4 })])
    ]
  },
  "wild-growth": {
    cues: [cue("use", [fx(GROWTH, { place: "source", sizeFt: 40, opacity: 0.7, below: true }), fx(HEAL_GREEN, { place: "source", scale: 0.7 }), snd(S.vines, { volume: 0.4 }), snd(S.cure, { volume: 0.35, delay: 200 })])]
  },
  "feral-charge": {
    cues: [cue("hit", [fx(GROUND_CRACK, { place: "target", scale: 0.5, below: true }), fx(CLAWS, { place: "target", scale: 0.5 }), snd(S.thud, { volume: 0.55 })])]
  },
  mangle: {
    cues: [cue("hit", [fx(BITE, { place: "target", scale: 0.55 }), fx(SPLASH_RED, { place: "target", scale: 0.35, delay: 120 }), snd(S.slash, { volume: 0.5 })])]
  },
  rip: {
    cues: [cue("hit", [fx(CLAWS, { place: "target", scale: 0.65 }), fx(SPLASH_RED, { place: "target", scale: 0.5, delay: 120 }), snd(S.slash, { volume: 0.55 }), snd(S.hiss, { volume: 0.2, delay: 150 })])]
  },

  /* ================= THE RANGER (02 §7, 04's four branches) ================= */
  // Companion: a soft call, a ring of leaves at the Ranger as the beast answers.
  companion: {
    cues: [cue("use", [fx(LEAVES, { place: "source", scale: 0.6 }), snd(S.step, { volume: 0.4 }), snd(S.whisperM, { volume: 0.25, delay: 150 })])]
  },
  // Disengage: a backward leap, a puff of dust where the Ranger leaves, and a scuff.
  disengage: {
    cues: [cue("use", [fx("jb2a.smoke.puff.side.grey", { place: "source", scale: 0.6 }), snd(S.step, { volume: 0.5 })])]
  },
  // Killing Ground: an amber ring laid over the ground at the point, then a faint ring standing over the ground for
  // as long as the Region stands.
  "killing-ground": {
    cues: [
      cue("use", [fx(ARROW_GLOW, { place: "source", scale: 0.5 }), snd(S.bow, { volume: 0.4 })]),
      cue("region", [fx(OUTPULSE, { place: "region", area: 1, filter: "RDR_HAWK", below: true }), snd(S.thud, { volume: 0.35 })])
    ],
    loops: [loop("region", [fx(RING_LOOP, { place: "region", area: 1, filter: "RDR_HAWK", opacity: 0.3, below: true })])]
  },
  // The six Aspects: a flash in the animal's colour on taking it, a sound for its animal (MY READING: PSFX holds no
  // animal cry, so a hawk's is a gust and wings, a monkey's a whisper, a cat's and a beast's a small roar, a wolf's a
  // whistle of wind and a horn a deep bell), and a ring on the Ranger for as long as it is held; Pack and Wild draw
  // their 30 feet.
  [aspectKeyOf("hawk")]: aspectRow("RDR_HAWK", [snd(S.wings, { volume: 0.4 }), snd(S.gust, { volume: 0.25, delay: 100 })]),
  [aspectKeyOf("monkey")]: aspectRow("RDR_MONKEY", [snd(S.whisperM, { volume: 0.35 }), snd(S.lightA, { volume: 0.25, delay: 120 })]),
  [aspectKeyOf("cheetah")]: aspectRow("RDR_CHEETAH", [snd(S.roar, { volume: 0.35 }), snd(S.step, { volume: 0.3, delay: 100 })]),
  [aspectKeyOf("beast")]: aspectRow("RDR_BEAST", [snd(S.roar, { volume: 0.5 })]),
  [aspectKeyOf("pack")]: aspectRow("RDR_PACK", [snd(S.gust, { volume: 0.4 }), snd(S.whisperM, { volume: 0.25, delay: 150 })], { radiusFt: 30 }),
  [aspectKeyOf("wild")]: aspectRow("RDR_WILD", [snd("psfx.cantrips.toll-the-dead.ominous-bell.001", { volume: 0.35 })], { radiusFt: 30 }),
  // Snake Trap: snakes out of the trap at the creature it caught, under the tokens, and hissing (MY READING: no JB2A
  // snake, so green vines writhing and a poison marker).
  "snake-trap": {
    cues: [cue("use", [
      fx(VINES, { place: "target", scale: 0.6, filter: "RDR_VENOM", below: true }),
      fx(POISON_MARK, { place: "target", scale: 0.45, delay: 200 }),
      snd(S.spray, { volume: 0.45 }),
      snd(S.hiss, { volume: 0.3, delay: 200 })
    ])]
  },
  // 04's Ranger talents with a Use.
  "bestial-wrath": {
    cues: [cue("use", [fx(BUFF, { place: "source", scale: 0.8, filter: "SCORCH" }), snd(S.roar, { volume: 0.5 })])]
  },
  deterrence: {
    cues: [cue("use", [fx(SHIELD_IN, { place: "source", scale: 0.8, filter: "RDR_HAWK" }), snd(S.shield, { volume: 0.45 })])]
  },
  [DETERRENCE_FOCUS_KEY]: {
    cues: [cue("use", [fx(INPULSE, { place: "source", scale: 0.5, filter: "RDR_HAWK", opacity: 0.8 }), snd(S.boon, { volume: 0.25 })])]
  },
  "feign-death": {
    cues: [cue("use", [fx(SLEEP, { place: "source", scale: 0.5, filter: "DESATURATE" }), snd(S.sleep, { volume: 0.35 })])]
  },
  "mend-pet": {
    cues: [cue("use", [fx(HEAL_GREEN, { place: "targets", fallback: "source", scale: 0.7 }), snd(S.cure, { volume: 0.45 })])]
  },
  "sic-em": {
    cues: [cue("use", [fx(ARROW_GLOW, { place: "targets", fallback: "source", scale: 0.5, filter: "RDR_BEAST" }), snd(S.roar, { volume: 0.4 })])]
  },
  "concussive-shot": {
    cues: [cue("hit", [fx(IMPACT, { place: "target", scale: 0.5 }), fx(GROUND_CRACK, { place: "target", scale: 0.35, below: true }), snd(S.thud, { volume: 0.5 })])]
  },
  "piercing-shot": {
    cues: [cue("hit", [fx(IMPACT_ORANGE, { place: "target", scale: 0.45 }), fx(SPLASH_RED, { place: "target", scale: 0.3, delay: 100 }), snd(S.slash, { volume: 0.45 })])]
  },
  trueshot: {
    cues: [cue("hit", [fx(ARROW_GLOW, { place: "target", scale: 0.5 }), fx(IMPACT_ORANGE, { place: "target", scale: 0.55, delay: 80 }), snd(S.bow, { volume: 0.45 }), snd(S.thud, { volume: 0.45, delay: 80 })])]
  }
});

/* ------------------------------------------------------------------ */
/*  The directions                                                      */
/* ------------------------------------------------------------------ */

/**
 * **THE DIRECTION FOR EVERY ROW** (`tools/animation/directions.mjs` spreads it): what the picture should look like,
 * and the loop rule's input (a row loops exactly where its direction says the picture stands). Written from 02 and
 * 04's own entries and the plan's table; the lead has not yet read them.
 */
export const RDR_DIRECTIONS = Object.freeze({
  pummel: "A brief short blow at the creature casting, with a dull thud.",
  "poison-craft": "A brief vial and green vapour at the Rogue as the doses are made, with glass and a cork; the second batch plays the vial again.",
  poisoner: "A brief poison worked onto the blade at the Rogue, with a cork.",
  vanish: "A brief puff of smoke where the Rogue stood and a soft fading.",
  eviscerate: "A brief heavier slash on the impact, with a blade and a low thud.",
  "slice-and-dice": "A quick double glint of steel as it lands, and a pale ring at the Rogue's feet for as long as it lasts.",
  "kidney-shot": "A brief blunt impact low on the creature, with a dull blow; the Stunned is the condition's own picture.",
  "expose-armor": "Plate cracking on the creature as it lands, and a cracked mark on it for as long as the minute lasts.",
  rupture: "A brief spray of blood on the hit, with a wet cut.",
  "tricks-of-the-trade": "A brief thrown glint from the Rogue to the ally, with a whistle of steel and a boon chime.",
  [TRICKS_MARK_KEY]: "A brief mark on the creature the attack was made against.",
  [poisonHitKey("venom")]: "A brief green poison marker and splash on the hit, with a wet hiss.",
  [poisonHitKey("cripple")]: "A brief amber poison marker and splash on the hit, with a wet hiss.",
  [poisonHitKey("mind")]: "A brief purple poison marker and splash on the hit, with a wet hiss.",
  [poisonHitKey("sight")]: "A brief grey poison marker and splash on the hit, with a wet hiss.",
  "cloak-of-shadows": "A brief dark field rising about the Rogue, with a shield's note.",
  feint: "A brief glint of steel at the creature feinted, with a light swoosh.",
  overkill: "A brief dark strike marker at the Rogue, with a whisper.",
  preparation: "A brief dark pulse into the Rogue as the Uses come back.",
  "shadow-dance": "A brief dark mist and smoke ring at the Rogue.",
  "smoke-bomb": "A puff where it is thrown, then grey smoke over the ground for as long as the Region stands.",
  garrote: "A brief dark slash at the throat and a spot of blood, with a cut.",
  sprint: "A brief kick of dust and a rush of air at the Rogue as the free Move is spent, with quick feet.",
  evasion: "A brief rush of air and a glint of steel at the Rogue as the blast goes past, with a light swoosh.",
  elusive: "A brief puff of dust where the Rogue steps after the miss.",
  shapeshift: "A brief swirl of leaves and a growl as a beast form is taken; a brief leaf-and-mist with hooves, a splash or wings for a travel shape; the leaves fall away as the form is left.",
  oakskin: "Bark closing over the Druid with a creak, and a ring of bark about the Druid for as long as it stands.",
  "second-spring": "A brief green column and roots at the ally brought back, with a swell and a breath.",
  dreamwalk: "A brief soft green glow and fireflies on the creature healed.",
  berserk: "A brief red glow and claws at the Druid, with a roar.",
  "celestial-focus": "A brief twinkle of starlight at the Druid.",
  "force-of-nature": "A brief tangle of vines and leaves at the Druid as the treants are called.",
  "natures-swiftness": "A brief gust of leaves at the Druid.",
  "predators-swiftness": "A brief green claw mark and leaves at the Druid.",
  "survival-instincts": "A brief bark closing over the Druid, with a small roar.",
  swiftmend: "A brief green healing burst on the creature mended.",
  symbiosis: "A brief green thread drawn into the creature joined, with leaves at the Druid.",
  tranquillity: "A brief soft green rain under the tokens about the Druid, with chimes and rain.",
  typhoon: "A brief gust of leaves at the Druid and a gust of wind along the cone the card set down, flashing over the tokens.",
  "wild-growth": "A brief ring of new shoots about the Druid and a green glow, with vines and a chime.",
  "feral-charge": "A brief crack of ground and a claw mark on the creature charged, with a thud.",
  mangle: "A brief bite and a spot of blood on the creature, with a cut.",
  rip: "A brief heavy claw mark and blood on the creature, with a cut.",
  companion: "A brief ring of leaves at the Ranger as the beast answers.",
  disengage: "A brief puff of dust as the Ranger leaps back, with a scuff.",
  "killing-ground": "A glow at the Ranger and an amber ring laid at the point, then a faint ring over the ground for as long as the Region stands.",
  [aspectKeyOf("hawk")]: "A gold glow about the Ranger as the Aspect of the Hawk is taken, and a gold ring on the Ranger for as long as it is held.",
  [aspectKeyOf("monkey")]: "A tawny glow about the Ranger as the Aspect of the Monkey is taken, and a tawny ring on the Ranger for as long as it is held.",
  [aspectKeyOf("cheetah")]: "A yellow glow about the Ranger as the Aspect of the Cheetah is taken, and a yellow ring on the Ranger for as long as it is held.",
  [aspectKeyOf("beast")]: "A red glow about the Ranger as the Aspect of the Beast is taken, and a red ring on the Ranger for as long as it is held.",
  [aspectKeyOf("pack")]: "A pale glow about the Ranger as the Aspect of the Pack is taken, and a pale ring 30 feet out from the Ranger for as long as it is held.",
  [aspectKeyOf("wild")]: "A green glow about the Ranger as the Aspect of the Wild is taken, and a green ring 30 feet out from the Ranger for as long as it is held.",
  "snake-trap": "A brief writhing of green under the creature the Snare caught and a poison marker, with hissing.",
  "bestial-wrath": "A brief red glow at the Ranger, with a roar.",
  deterrence: "A brief gold shield rising at the Ranger.",
  [DETERRENCE_FOCUS_KEY]: "A brief gold pulse into the Ranger as Deterrence gives Focus.",
  "feign-death": "A brief grey sleep sign at the Ranger.",
  "mend-pet": "A brief green healing glow on the companion.",
  "sic-em": "A brief red mark on the creature the companion is sent at, with a roar.",
  "concussive-shot": "A brief blunt impact and a crack of ground at the creature shot, with a thud.",
  "piercing-shot": "A brief bright impact and a spot of blood at the creature shot.",
  trueshot: "A brief gold mark and a bright impact at the creature shot, with a bowstring and a thud."
});

/* ------------------------------------------------------------------ */
/*  What each key's door fires                                          */
/* ------------------------------------------------------------------ */

const r = (triggers, door, marker, { states = [], bindings = [] } = {}) =>
  Object.freeze({ triggers: Object.freeze(triggers), states: Object.freeze(states), bindings: Object.freeze(bindings), door, marker });

const HIT_DOOR = "rollTest hands attackRecords the finisher paid and each poison landed through rdrHitAnimRows, filed under firedBy";
const HIT_MARKER = "rdrHitAnimRows({";
const AREA_DOOR = "the card's Place area lays the Region with the card's featureKey (chat.mjs#regionFlagsFromCard)";
const AREA_MARKER = "? { featureKey: flags.featureKey } : {}";
const ASPECT_DOOR = "effects/ranger-aspects.mjs writes the cue on the update that takes the Aspect, and the snapshot marks the Ranger with each Aspect held";
const ASPECT_MARKER = "[ASPECT_CUE_OPTION]: cueRecord(";

/**
 * **WHAT EACH KEY'S DOOR FIRES** (the contract, as data; `WH_RECORDS`' shape): the triggers, states and bindings
 * `animation-table.test.mjs#firesOf` adds for these keys, a `door` naming who writes the record, and the `marker` the
 * census looks for in `module/` outside this file.
 */
export const RDR_RECORDS = Object.freeze({
  "poison-craft": r(["use"], "the Poison Craft card (kind poisonCraft) records what was made and whether a second batch was", "kind: \"poisonCraft\", poisonCraft:", { states: [SECOND_BATCH_STATE] }),
  "slice-and-dice": r(["effect"], "landSlice lays the state under SLICE_FLAG on the Rogue", "flag: SLICE_FLAG", { states: ["sliceAndDice"], bindings: ["effect"] }),
  "expose-armor": r(["effect"], "layExposeHere lays the state under EXPOSE_FLAG on the creature", "flag: EXPOSE_FLAG", { states: ["exposeArmor"], bindings: ["effect"] }),
  eviscerate: r(["hit"], HIT_DOOR, HIT_MARKER),
  "kidney-shot": r(["hit"], HIT_DOOR, HIT_MARKER),
  rupture: r(["hit"], HIT_DOOR, HIT_MARKER),
  ...Object.fromEntries(POISON_HIT_KEYS.map(k => [k, r(["hit"], HIT_DOOR, HIT_MARKER)])),
  "tricks-of-the-trade": r(["use"], "the Tricks of the Trade card (kind rogueTricks) names the Rogue, the ally and the creature", "kind: \"rogueTricks\""),
  [TRICKS_MARK_KEY]: r(["use"], "the Tricks of the Trade card (kind rogueTricks) names the creature the attack was made against", "kind: \"rogueTricks\""),
  sprint: r(["use"], "spendMovement writes the cue on the combatant update that spends Sprint's free Move (sprintRecords)", "[SPRINT_CUE_OPTION]: { sceneId"),
  evasion: r(["use"], "the Reflex Test recorded as passed on a card whose damage halves, for a holder of the feature (evasionRecords)", "if (!evasionFor(actor, flags, entry)) continue;"),
  elusive: r(["use"], "Elusive's step posted as a feature event keyed by the evade row's identifier (chat.mjs#evadeFromCard)", "featureKey: evade.identifier"),
  shapeshift: r(["effect"], "takeShape lays the shape; a travel shape is its own state (isTravelKind), and its deletion is the leaving (shapeLeaveRecords)", "isTravelKind(", { states: [...TRAVEL_STATES, ...SHAPE_LEFT_STATES], bindings: ["effect"] }),
  oakskin: r(["use", "effect"], "the Oakskin Use lays its carrier under OAKSKIN_FLAG", "[OAKSKIN_FLAG]: { messageId", { states: ["oakskin"], bindings: ["effect"] }),
  typhoon: r(["region"], AREA_DOOR, AREA_MARKER),
  "killing-ground": r(["region"], AREA_DOOR, AREA_MARKER, { bindings: ["region"] }),
  ...Object.fromEntries(ASPECT_EVENT_KEYS.map(k => [k, r(["use"], ASPECT_DOOR, ASPECT_MARKER, { bindings: ["mark"] })])),
  [aspectKeyOf("pack")]: r(["use"], ASPECT_DOOR, ASPECT_MARKER, { bindings: ["mark"] }),
  [aspectKeyOf("wild")]: r(["use"], ASPECT_DOOR, ASPECT_MARKER, { bindings: ["mark"] }),
  "snake-trap": r(["use"], "the Snare's trigger resolves on its card, which carries the Snake Trap poison (snakeTrapRecords)", "\"flags.azeroth-rpg.snareTrigger\": completed"),
  [DETERRENCE_FOCUS_KEY]: r(["use"], "Deterrence's Focus posted as its own feature event", "featureKey: \"deterrence-focus\"")
});

/** The keys no feature or talent is named for: each a record its door writes (`VALID_KEYS` takes them). */
export const RDR_EVENT_KEYS = Object.freeze([
  "eviscerate", "kidney-shot", ...POISON_HIT_KEYS, TRICKS_MARK_KEY, ...ASPECT_EVENT_KEYS, DETERRENCE_FOCUS_KEY
]);

/* ------------------------------------------------------------------ */
/*  What has no row, and why                                            */
/* ------------------------------------------------------------------ */

/** Every Rogue feature and talent that plays nothing of its own, each with its reason. */
export const ROGUE_NO_ROW = Object.freeze({
  /* 02 §7 */
  opening: "passive: Combo Points and the attack from hiding, numbers on the attack card",
  finisher: "each finisher plays its own row on the hit (eviscerate, kidney-shot, rupture) or its own state (slice-and-dice, expose-armor, shackle)",
  "extra-attack": "two attack rolls in one Attack, each playing its weapon's strike",
  assassinate: "passive: the extra damage against a creature unaware, a number on the attack card",
  /* 04's Duelling */
  ambidexterity: "passive: the off hand builds Combo Points and Slice and Dice gives it no penalty; Slice and Dice plays its own row",
  anticipation: "passive: a ranged Parry, which plays the Parry's own card",
  "blade-flurry": "passive: half the blow shared to a second creature, a line on the card",
  "combat-reflexes": "passive: a free Riposte and a Boon on it, lines on the Riposte's card",
  counterstrike: "passive: Riposte damage, a number on its card",
  "deadly-poise": "passive: damage against one creature Engaged, a number on the attack card",
  "fleet-footed": "passive: Defense after a move, a number on the sheet",
  "killing-spree": "the strike after a kill is its own attack card and plays its weapon's strike; the step is the token's own move",
  "main-gauche": "passive: a free Parry, which plays the Parry's own card",
  "master-duellist": "passive: the Critical range and a Boon against one creature Engaged, lines on the attack card",
  /* 04's Assassination */
  "blood-sport": "a Combo Point when Bleeding is dealt, a number in the pool",
  "cheap-shot": "passive: patches the Opening, lines on the attack card",
  envenom: "passive: a poison's damage, a number on the hit; the poison plays its family's row (poison:*)",
  "master-poisoner": "passive: a Boon and a dose in the Poison Craft window; the craft plays Poison Craft's row",
  paralytic: "passive: the Reaction lost and the Entangled on a failed poison Test, lines on the card; the Entangled is the condition's own picture",
  ruthlessness: "passive: Combo Points back after a Finisher, a number in the pool",
  "seal-fate": "a Combo Point on a Critical, a number in the pool",
  "vile-concoction": "passive: Banes on the poison's Test, a line on the card",
  /* 04's Subtlety */
  "find-weakness": "passive: Pierce from hiding, a number on the attack card",
  "ghostly-strike": "passive: an unanswerable blow from hiding and a Bane on Kidney Shot's Test; Kidney Shot plays its own row",
  "shadow-focus": "a Combo Point from hiding, a number in the pool",
  "silent-tread": "passive: no Bane on a Stealth Test, the table's call",
  subterfuge: "passive: the Opening's marks, lines on the attack card",
  waylay: "passive: the Reaction lost and a Combo Point from hiding, lines on the card",
  /* 04's Tinker */
  "assembly-line": "passive: one more construct held; each construct plays its own rows",
  "engineering-upgrade": "passive: construct and Battle Rig damage and gadgets known, numbers on the cards",
  gadgeteer: "its Use is the chooser of the gadgets known: nothing happens on the board, and each gadget is a row of its own",
  "reinforced-plating": "passive: construct Health and Armor Points, numbers on the construct's sheet",
  supercharge: "passive: a construct's Finisher and its Combo Points, lines on its card",
  /* 04's Warden */
  "run-to-ground": "a Combo Point against a creature Slowed, Entangled or Stunned, a number in the pool",
  "wardens-mail": "passive: mail without a Bane, the suit on the sheet"
});

/** Every Druid feature and talent that plays nothing of its own, each with its reason. */
export const DRUID_NO_ROW = Object.freeze({
  /* 02 §7 */
  "extra-attack": "two attack rolls in one Attack, each playing its weapon's strike",
  /* 04's Feral */
  chimera: "passive: two forms at once, each the shape's own row (shapeshift)",
  "feral-instinct": "passive: damage while flanking in a form, a number on the attack card",
  "heart-of-the-wild": "passive: the Avatar of the Wild's Half-Action and a spell; the Avatar plays its own row",
  "primal-fury": "Ferocity on a hit at SL 2, a number in the pool",
  "savage-shift": "a free leave of the form, which plays Shapeshift's own leaving (shapeshift)",
  "thick-hide": "passive: Armor Points in a form, numbers on the sheet",
  /* 04's Balance */
  eclipse: "passive: the alternate between Nature and Arcane, a number on the spell's card",
  "improved-moonfire": "passive: Moonfire's ticks and its dispel gate; Moonfire plays its own row",
  "lunar-guidance": "passive: Ward ignored against a creature, a number on the spell's card",
  "natures-grace": "passive: the next spell's Mana, a number on the dialog",
  /* 04's Restoration */
  dreamstate: "patches Dreamwalk into a healing Use, which plays Dreamwalk's row",
  "gift-of-nature": "passive: healing on a creature with a condition, a number on the heal",
  "improved-regrowth": "passive: Regrowth's healing and rounds; Regrowth plays its own row",
  "living-seed": "passive: temporary Health when healed to full, a number on the sheet",
  "natures-ward": "passive: Ward on a heal's tick, a number on the sheet"
});

/** Every Ranger feature and talent that plays nothing of its own, each with its reason. */
export const RANGER_NO_ROW = Object.freeze({
  /* 02 §7 */
  quarry: "passive: the Quarry pool, which the sheet draws; its spends play their own rows",
  aspects: "the Combat tab's control takes an Aspect, and each Aspect plays its own row (aspect-of-the-hawk, aspect-of-the-monkey)",
  "extra-attack": "two attack rolls in one Attack, each playing its weapon's strike",
  "aspects-of-the-cheetah-and-the-beast": "teaches two Aspects, each of which plays its own row (aspect-of-the-cheetah, aspect-of-the-beast)",
  "wild-bond": "passive: the companion's numbers and two Aspects held; each Aspect plays its own row",
  /* 04's Marksmanship */
  "aimed-volley": "Focus on a hit at SL 2, a number in the pool",
  "careful-shot": "passive: Banes cancelled on a ranged attack, lines on the dialog",
  "chimaera-shot": "patches Barrage, which plays its own row (barrage)",
  deadeye: "passive: the Critical range and the Hawk's damage; rides the Aspect of the Hawk's loop",
  "hunters-mark": "passive: damage against the Quarry, a number on the attack card",
  longshot: "passive: the range bands, numbers on the dialog; rides the Aspect of the Hawk's loop",
  "steady-aim": "passive: Focus for a Steady action, a number in the pool; rides the Aspect of the Hawk's loop",
  /* 04's Beast Mastery */
  "beast-frenzy": "the companion's strike after a kill is its own attack card",
  bonded: "passive: the companion's numbers, its own sheet",
  "ferocious-bite": "passive: Bleeding on the companion's hit at SL 2, the condition's own picture",
  "hardy-companion": "passive: the companion's Armor Points, its own sheet",
  intimidation: "passive: a Spirit Test on the companion's hit, a line on its card",
  "master-of-wilds": "passive: the companion's damage; rides the Aspect of the Beast's loop",
  "pack-tactics": "passive: flanking with the companion and its Speed; rides the Aspect of the Pack's loop",
  "second-beast": "passive: a second companion held, each its own creature",
  "shared-quarry": "passive: the companion spends and gains the Quarry, numbers in the pool",
  /* 04's Survival */
  camouflage: "passive: Stealth's cover and pace, the table's call",
  "coated-blades": "passive: a free coating; the poison plays its family's row on the hit (poison:*)",
  entrapment: "patches the Snare's escape, a number on its Entangled; the Snare plays its own row",
  "explosive-trap": "patches the Snare's damage, a line on its card; the Snare plays its own row",
  "master-of-the-land": "patches the Snare to catch every creature; the Snare plays its own row",
  track: "passive: following a trail, the table's call",
  trapper: "patches the Snare's action, a line on its card; the Snare plays its own row",
  /* 04's Dark Ranger */
  "cold-company": "passive: immune to Frightened, a refusal at the condition door",
  dread: "passive: a Boon and damage against a creature Frightened, lines on the attack card",
  "embrace-the-shadows": "teaches Dark Passage, which plays its own spell row",
  "grave-bond": "passive: a Spirit Test over the remains, the table's hour",
  "keening-arrows": "its Test is offered on the attack card and the Frightened a failure lays is the condition's own picture",
  shadowcraft: "teaches Shadow Ward and Shadow Walk, which play their own spell rows"
});
