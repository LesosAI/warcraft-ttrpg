/**
 * **WHAT THE SOULWARDEN'S FEATURES AND ITS VALOR LOOK LIKE AND SOUND LIKE** (the three-classes plan, slice SW-D; 02 §7's
 * Soulwarden and its *Valor*). D-723 to D-730 are the standing rules and `voidcaller-feature-animations.mjs` is the shape.
 * Pure data and pure readers, no Foundry imports.
 *
 *  - `SW_FEATURE_ANIMATIONS`: a row for each of 02's features that does something on the board, and for the events no
 *    one feature owns - Valor gained, spent and emptied, and a Claimed ally falling at the claim's end - spread into
 *    `animation-table.mjs#FEATURE_ANIMATIONS`, each with its direction (`SW_FEATURE_DIRECTIONS`, into
 *    `tools/animation/directions.mjs#FEATURE_DIRECTION_GROUPS`);
 *  - `SOULWARDEN_NO_ROW`: every feature and talent that plays nothing of its own, with its quiet reason (the talents'
 *    are `soulwarden-talent-animations.mjs#SW_TALENT_NO_ROW`, spread here so the census reads one table);
 *  - `SW_FEATURE_RECORDS`: what each row's door writes, by its marker in `module/`, which `animation-table.test.mjs`'s
 *    `firesOf` reads and `soulwarden-feature-animations.test.mjs` holds to the text.
 *
 * **A cue fires on an EVENT and a loop stands while the world holds its STATE** (D-729): the Worthy Foe's mark stands on
 * the foe while the Soulwarden's flag names it (`animation/records.mjs#worthyFoeRowOf`), Claimed stands on the ally while
 * its carrier does, and Eyir's Chosen on the Soulwarden while its rounds last. The reconciler ends each with its state
 * and no code here ends anything. **What happened is written where it happened** (D-724 to D-726): the flight's step on
 * the Use's card, Stormfall's fired row on the attack card (`animKey`), the Soulwarden and the ally on the fall's, the
 * moved blow's and the Halls' cards, and the Soulwarden's token on the pool write that moved its Valor. **Every asset is
 * a full leaf key held against `tools/animation/assets.json`** (D-723), JB2A's or PSFX's, none of Jinker's pack (D-727).
 * **Every cue carries a sound step.** **Every number is a starting value**, to be tuned on the lead's review of rendered
 * frames.
 */

import { SW_TALENT_NO_ROW } from "./soulwarden-talent-animations.mjs";
import { CHOSEN_FLAG, JUDGMENT_OF_VALOR, SW_FEATURES } from "./soulwarden-features.mjs";
import { CLAIMED_FLAG } from "./claimed.mjs";
import { slugOf } from "./animation-records.mjs";

/** An effect step. */
const fx = (asset, options = {}) => Object.freeze({ kind: "effect", asset, ...options });
/** A sound step. */
const snd = (asset, options = {}) => Object.freeze({ kind: "sound", asset, ...options });
/** A cue, with the state it answers where it answers one. */
const cue = (trigger, steps, { state = null } = {}) => Object.freeze({ trigger, steps: Object.freeze(steps), ...(state ? { state } : {}) });
/** A loop, with the state it stands on. */
const loop = (binding, layers, { state = null } = {}) => Object.freeze({ binding, layers: Object.freeze(layers), ...(state ? { state } : {}) });

/** A feature's key, as the feature table files it. */
const keyOf = name => slugOf(name);

/* ------------------------------------------------------------------ */
/*  The keys                                                            */
/* ------------------------------------------------------------------ */

export const WORTHY_FOE_KEY = keyOf(SW_FEATURES.worthyFoe);
export const STAY_THE_FALL_KEY = keyOf(SW_FEATURES.stayTheFall);
export const TAKE_THE_BLOW_KEY = keyOf(SW_FEATURES.takeTheBlow);
export const EYIRS_WINGS_KEY = keyOf(SW_FEATURES.eyirsWings);
export const STORMFALL_KEY = keyOf(SW_FEATURES.stormfall);
export const JUDGMENT_KEY = JUDGMENT_OF_VALOR.identifier;
export const THUNDERFALL_KEY = keyOf(SW_FEATURES.thunderfall);
export const EYIRS_CHOSEN_KEY = keyOf(SW_FEATURES.chosen);
export const HALLS_KEY = keyOf(SW_FEATURES.halls);

/** Valor gained, spent, and emptied (02 §7: *a Short Rest, a Long Rest or a Critical Injury empties it*). */
export const VALOR_GAIN_KEY = "valor:gain";
export const VALOR_SPEND_KEY = "valor:spend";
export const VALOR_EMPTY_KEY = "valor:empty";
/** A Claimed ally falling dying as the claim ends (*it falls dying ... its waiting Critical Injuries rolled*). */
export const CLAIMED_FALL_KEY = "claimed:fall";

/** The event keys no one feature or talent owns (the census's `VALID_KEYS` takes them). */
export const SW_EVENT_KEYS = Object.freeze([VALOR_GAIN_KEY, VALOR_SPEND_KEY, VALOR_EMPTY_KEY, CLAIMED_FALL_KEY]);

/* ------------------------------------------------------------------ */
/*  The states the class lays                                           */
/* ------------------------------------------------------------------ */

/** Claimed on the ally Stay the Fall held up (`rules/claimed.mjs#CLAIMED_FLAG`, `{by, waiting, location}`). */
export const SW_CLAIMED_STATE = CLAIMED_FLAG;
/** Eyir's Chosen on the Soulwarden (`soulwarden-features.mjs#CHOSEN_FLAG`, `{by, rounds, spent}`). */
export const SW_CHOSEN_STATE = CHOSEN_FLAG;

/**
 * **THE STATES WHOSE FLAG NAMES NO FEATURE, AND THE FEATURE EACH IS** (`animation-records.mjs#SW_STATE_NAMES` holds the
 * same table, named there rather than imported, with 04's Eyir's Shield beside it; this file's test holds the two to
 * each other).
 */
export const SW_STATE_FEATURES = Object.freeze({
  [SW_CLAIMED_STATE]: SW_FEATURES.stayTheFall,
  [SW_CHOSEN_STATE]: SW_FEATURES.chosen
});

/** The Worthy Foe's mark, as `animation/records.mjs#stateSnapshot` keeps it (`markRow`'s kind). */
export const WORTHY_FOE_MARK_KIND = "foe";
/** The cast a Worthy Foe's loop is keyed on: one a Soulwarden, so naming a new foe moves the mark. */
export const worthyFoeCastOf = actorId => `foe${actorId}`;

/* ------------------------------------------------------------------ */
/*  The cards the class's doors post                                    */
/* ------------------------------------------------------------------ */

/**
 * **THE CUE A SOULWARDEN DOOR'S OWN CARD CARRIES** (`animation/records.mjs#cardRecord`), or null: the fall's card
 * (`postFallCard`, kind `stayTheFall`) plays Stay the Fall from the Soulwarden to the ally; the moved blow's card
 * (`moveConditionsHere`, kind `swMovedBlow`) plays Take the Blow from the ally to the Soulwarden; the Halls' card
 * (`hallsAtThirdStep`, kind `hallsCanWait`) plays The Halls Can Wait on the ally; and the claim's end
 * (`claimedGone`, kind `claimedEnded`) plays the ally's fall. Every other card plays nothing. The uuids are the card's
 * own; the caller reads the tokens off them, never off the speaker (a linked actor's speaker names no token).
 *
 * @param {object} flags  the card's `flags["azeroth-rpg"]`
 * @returns {{key: string, trigger: "use", sourceUuid: string|null, targetUuid: string|null}|null}
 */
export function soulwardenCardCue(flags = {}) {
  const uuid = v => (typeof v === "string" && v ? v : null);
  switch (flags?.kind) {
    case "stayTheFall":
      return { key: STAY_THE_FALL_KEY, trigger: "use", sourceUuid: uuid(flags.holderUuid), targetUuid: uuid(flags.targetUuid) };
    case "swMovedBlow": {
      const moved = flags.swMovedBlow ?? {};
      return { key: TAKE_THE_BLOW_KEY, trigger: "use", sourceUuid: uuid(moved.holderUuid), targetUuid: uuid(moved.targetUuid) };
    }
    case "hallsCanWait":
      return { key: HALLS_KEY, trigger: "use", sourceUuid: uuid(flags.holderUuid), targetUuid: uuid(flags.targetUuid) };
    case "claimedEnded":
      return { key: CLAIMED_FALL_KEY, trigger: "use", sourceUuid: uuid(flags.targetUuid), targetUuid: null };
    default:
      return null;
  }
}

/* ------------------------------------------------------------------ */
/*  Valor, on the write that moves it                                   */
/* ------------------------------------------------------------------ */

/** The option a Valor write carries its cue under (`documents/actor.mjs#writePoolsNow`). */
export const SW_CUE_OPTION = "azerothSoulwardenCue";

const idOf = value => (typeof value === "string" && /^[A-Za-z0-9]+$/.test(value) ? value : null);
const int = n => Math.max(0, Math.trunc(Number(n)) || 0);

/**
 * **THE CUE A VALOR WRITE CARRIES**, or null: a rise is a gain, a fall that leaves some is a spend, and a fall to
 * nothing is the pool emptied - a rest, a Critical Injury, Eyir's Chosen's *spend all your Valor* and the last point
 * spent alike (MY READING, the Voidcaller's Murmur's own: spending the last points empties the pool, and the emptying
 * picture plays for it). A write with no token of the Soulwarden's on the writer's board records none (D-724).
 *
 * @param {{before?: number, after?: number, token?: {sceneId?: string|null, tokenId?: string}|null}} o
 * @returns {{key: string, sceneId: string|null, tokenId: string}|null}
 */
export function valorCue({ before = 0, after = 0, token = null } = {}) {
  const b = int(before);
  const a = int(after);
  if (a === b) return null;
  const key = a > b ? VALOR_GAIN_KEY : a === 0 ? VALOR_EMPTY_KEY : VALOR_SPEND_KEY;
  return cleanSwCue({ key, sceneId: token?.sceneId ?? null, tokenId: token?.tokenId ?? null });
}

/** A cue as an operation carried it, cleaned, or null. */
export function cleanSwCue(raw) {
  const tokenId = idOf(raw?.tokenId);
  if (!tokenId || ![VALOR_GAIN_KEY, VALOR_SPEND_KEY, VALOR_EMPTY_KEY].includes(raw?.key)) return null;
  return { key: raw.key, sceneId: idOf(raw?.sceneId), tokenId };
}

/** The cues an operation carries, cleaned (a lone cue is read as a list of one). */
export function swCuesOf(options = {}) {
  const raw = options?.[SW_CUE_OPTION] ?? null;
  return (Array.isArray(raw) ? raw : raw ? [raw] : []).map(cleanSwCue).filter(Boolean);
}

/** An operation's options with these cues added to any it already carries. */
export function withSwCues(options = {}, cues = []) {
  const add = (Array.isArray(cues) ? cues : [cues]).filter(Boolean);
  if (!add.length) return options ?? {};
  const held = options?.[SW_CUE_OPTION];
  return { ...(options ?? {}), [SW_CUE_OPTION]: [...(Array.isArray(held) ? held : held ? [held] : []), ...add] };
}

/**
 * **THE RECORDS AN ACTOR UPDATE'S SOULWARDEN CUES IMPLY** (`animation/director.mjs`'s `updateActor` hook; the Murmur's
 * shape): one `use` record a cue, at the token it names.
 *
 * @param {object} options  an `updateActor` hook's operation options
 * @returns {object[]}
 */
export function soulwardenRecords(options = {}) {
  return swCuesOf(options).map(c => ({
    trigger: "use", kind: "feature", contentVisible: true, sceneId: c.sceneId, identifier: c.key,
    casting: false, success: true, area: null, source: { sceneId: c.sceneId, tokenId: c.tokenId },
    targets: [], steps: [], risen: [], hold: null
  }));
}

/* ------------------------------------------------------------------ */
/*  The looks                                                           */
/* ------------------------------------------------------------------ */

const BLESS_SOFT = "psfx.1st-level-spells.bless.v1.001";
const BLESS = "psfx.1st-level-spells.bless.v1.003";
const BLESS_RING = "psfx.1st-level-spells.bless.v1.005";
const SPEND_SND = "psfx.1st-level-spells.bless.v1.004";
const SHIELD_OUT = "psfx.1st-level-spells.shield-spell.outro.v1.003";
const SWORD = "psfx.weapon-attacks.sword.v1";
const WINGS = "psfx.creature.movement.flight.wings.small";
const THUNDERCLAP = "psfx.cantrips.thunderclap.v1";
const ZAP = "psfx.impacts.magicaleffects.lightning";
const CALL_LIGHTNING = "psfx.3rd-level-spells.call-lightning.v1.primary";
const BELL = "psfx.cantrips.toll-the-dead.ominous-bell.001";
const CURE = "psfx.1st-level-spells.cure-wounds.v1.001";

const BORDER_SPIN = "jb2a.token_border.circle.spinning.blue.004";
const BORDER_STILL = "jb2a.token_border.circle.static.blue.003";
const FEATHERS = "jb2a.swirling_feathers.outburst.01.textured";
const LIGHT = "jb2a.markers.light.complete.blue";
const LIGHT_OUT = "jb2a.markers.light.outro.blue";
const ORB_LOOP = "jb2a.markers.light_orb.loop.blue";
const RAMPART = "jb2a.markers.shield_rampart.complete.01.orange";
const IMPACT = "jb2a.impact.004.blue";
const SPARK = "jb2a.impact.011.blue";
const GUST = "jb2a.gust_of_wind.veryfast";
const STRIKE = "jb2a.lightning_strike.blue";
const THUNDERWAVE = "jb2a.thunderwave.center.blue";
const SMITE = "jb2a.divine_smite.target.blueyellow";
const SMITE_CASTER = "jb2a.divine_smite.caster.blueyellow";
const GLINT = "jb2a.glint.yellow.few";
const BLESS_LOOP = "jb2a.bless.200px.loop.yellow";
const HEAL = "jb2a.healing_generic.200px.yellow";

/* ------------------------------------------------------------------ */
/*  02's features                                                       */
/* ------------------------------------------------------------------ */

export const SW_FEATURE_ANIMATIONS = Object.freeze({
  // Worthy Foe: a spinning blue ring settling round the creature named, with a soft blessing; a still ring stands round
  // it for as long as the Soulwarden's mark names it.
  [WORTHY_FOE_KEY]: {
    cues: [cue("use", [fx(BORDER_SPIN, { place: "targets", scale: 1, duration: 2000 }), snd(BLESS_RING, { volume: 0.4 })])],
    loop: loop("mark", [fx(BORDER_STILL, { place: "holder", scale: 1, opacity: 0.45 })])
  },
  // Stay the Fall: blue light and a burst of feathers on the ally held up, a blessing as it is claimed; a pale orb of
  // light stands on it for as long as it is Claimed.
  [STAY_THE_FALL_KEY]: {
    cues: [cue("use", [
      fx(LIGHT, { place: "targets", fallback: "source", scale: 0.7, duration: 2200 }),
      fx(FEATHERS, { place: "targets", fallback: "source", scale: 0.7, delay: 200 }),
      snd(BLESS, { volume: 0.5 })
    ])],
    loop: loop("effect", [fx(ORB_LOOP, { place: "holder", scale: 0.5, opacity: 0.55 })], { state: SW_CLAIMED_STATE })
  },
  // Take the Blow: a burst where the blow lands on the Soulwarden and a shield's rampart flashing round it, with the
  // clash of steel.
  [TAKE_THE_BLOW_KEY]: {
    cues: [cue("use", [
      fx(IMPACT, { place: "source", scale: 0.6 }),
      fx(RAMPART, { place: "source", scale: 0.6, duration: 1800, delay: 100 }),
      snd(SWORD, { volume: 0.5 })
    ])]
  },
  // Eyir's Wings: a gust and a burst of feathers where the Soulwarden takes off, with the beat of wings; feathers and a
  // spark of light where it lands.
  [EYIRS_WINGS_KEY]: {
    cues: [
      cue("use", [
        fx(GUST, { place: "step-from", fallback: "source", scale: 0.6, duration: 1500 }),
        fx(FEATHERS, { place: "step-from", fallback: "source", scale: 0.7, delay: 100 }),
        snd(WINGS, { volume: 0.5 })
      ]),
      cue("arrive", [
        fx(FEATHERS, { place: "step-to", scale: 0.7 }),
        fx(SPARK, { place: "step-to", scale: 0.5, delay: 100 }),
        snd(WINGS, { volume: 0.4 })
      ])
    ]
  },
  // Stormfall: a bolt of lightning striking the creature the first blow after the flight hit, with a crack of lightning.
  [STORMFALL_KEY]: {
    cues: [cue("hit", [fx(STRIKE, { place: "targets", scale: 0.6 }), snd(ZAP, { volume: 0.55 })])]
  },
  // Judgment of Valor: a blue and gold smite on the Worthy Foe struck, with a ringing blessing.
  [JUDGMENT_KEY]: {
    cues: [cue("hit", [fx(SMITE, { place: "targets", scale: 0.6 }), snd(BLESS_RING, { volume: 0.5 })])]
  },
  // Thunderfall: lightning down on the Soulwarden where it lands and a ring of thunder across its 10 feet, a burst on
  // each enemy caught, with the call of lightning and a clap.
  [THUNDERFALL_KEY]: {
    cues: [cue("use", [
      fx(STRIKE, { place: "source", scale: 0.8 }),
      fx(THUNDERWAVE, { place: "source", sizeFt: 25, opacity: 0.85, delay: 150 }),
      fx(IMPACT, { place: "targets", scale: 0.5, delay: 300 }),
      snd(CALL_LIGHTNING, { volume: 0.55 }),
      snd(THUNDERCLAP, { volume: 0.5, delay: 150 })
    ])]
  },
  // Eyir's Chosen: a smite's gold rising off the Soulwarden and a burst of feathers, with the beat of wings and a
  // blessing; a gold blessing stands under it for as long as its rounds last.
  [EYIRS_CHOSEN_KEY]: {
    cues: [cue("use", [
      fx(SMITE_CASTER, { place: "source", scale: 0.8 }),
      fx(FEATHERS, { place: "source", scale: 1, delay: 150 }),
      snd(WINGS, { volume: 0.5 }),
      snd(BLESS, { volume: 0.45, delay: 150 })
    ])],
    loop: loop("effect", [fx(BLESS_LOOP, { place: "holder", scale: 0.9, opacity: 0.5, below: true })], { state: SW_CHOSEN_STATE })
  },
  // The Halls Can Wait: a tolling bell, gold healing light and a burst of feathers on the ally sent back from the third
  // Death Step.
  [HALLS_KEY]: {
    cues: [cue("use", [
      fx(HEAL, { place: "targets", fallback: "source", scale: 0.7 }),
      fx(FEATHERS, { place: "targets", fallback: "source", scale: 0.8, delay: 200 }),
      snd(BELL, { volume: 0.4 }),
      snd(CURE, { volume: 0.45, delay: 250 })
    ])]
  },

  /* ---- Valor ---- */
  // A point gained: a few gold glints on the Soulwarden, and a soft blessing.
  [VALOR_GAIN_KEY]: { cues: [cue("use", [fx(GLINT, { place: "source", scale: 0.45, opacity: 0.85 }), snd(BLESS_SOFT, { volume: 0.2 })])] },
  // Points spent: a small blue spark on the Soulwarden, and a faint chime.
  [VALOR_SPEND_KEY]: { cues: [cue("use", [fx(SPARK, { place: "source", scale: 0.35, opacity: 0.8 }), snd(SPEND_SND, { volume: 0.2 })])] },
  // The pool emptied: the blue light going out on the Soulwarden.
  [VALOR_EMPTY_KEY]: { cues: [cue("use", [fx(LIGHT_OUT, { place: "source", scale: 0.5, opacity: 0.8 }), snd(SHIELD_OUT, { volume: 0.2 })])] },

  /* ---- Claimed ---- */
  // The claim ends with the ally falling dying: its light going out, and a tolling bell.
  [CLAIMED_FALL_KEY]: { cues: [cue("use", [fx(LIGHT_OUT, { place: "source", scale: 0.6 }), snd(BELL, { volume: 0.35 })])] }
});

/**
 * **THE DIRECTION FOR EACH ROW**, spread into `tools/animation/directions.mjs#FEATURE_DIRECTION_GROUPS` as `[key, text]`
 * pairs. Written from 02's entries; the lead has not yet read them.
 */
export const SW_FEATURE_DIRECTIONS = Object.freeze([
  [WORTHY_FOE_KEY, "A spinning blue ring settling round the creature named as the Worthy Foe, with a soft blessing; a still blue ring stands round it for as long as the Soulwarden's mark names it."],
  [STAY_THE_FALL_KEY, "A blue light and a swirl of feathers on the ally held up from 0 Health, with a blessing; a pale orb of light stands on it for as long as it is Claimed."],
  [TAKE_THE_BLOW_KEY, "A brief burst where the blow lands on the Soulwarden instead of the ally and a shield's rampart flashing round it, with the clash of steel."],
  [EYIRS_WINGS_KEY, "A brief gust and a burst of feathers where the Soulwarden takes off, with the beat of wings; feathers and a spark of light where it lands."],
  [STORMFALL_KEY, "A brief bolt of lightning striking the creature the first weapon attack after the flight hit, with a crack of lightning."],
  [JUDGMENT_KEY, "A brief blue and gold smite on the Worthy Foe struck, with a ringing blessing."],
  [THUNDERFALL_KEY, "A brief bolt of lightning down on the Soulwarden where it lands and a ring of thunder across its 10 feet, a burst on each enemy caught, with the call of lightning and a clap of thunder."],
  [EYIRS_CHOSEN_KEY, "A gold smite rising off the Soulwarden and a swirl of feathers, with the beat of wings and a blessing; a gold blessing stands under it for as long as its rounds last."],
  [HALLS_KEY, "A brief gold healing light and a burst of feathers on the ally sent back from its third Death Step, with a tolling bell."],
  [VALOR_GAIN_KEY, "A few brief gold glints on the Soulwarden and a soft blessing as Valor is gained."],
  [VALOR_SPEND_KEY, "A small brief blue spark on the Soulwarden and a faint chime as Valor is spent."],
  [VALOR_EMPTY_KEY, "A brief blue light going out on the Soulwarden as its Valor empties."],
  [CLAIMED_FALL_KEY, "A brief blue light going out on the Claimed ally as the claim ends and it falls dying, with a tolling bell."]
]);

/* ------------------------------------------------------------------ */
/*  What each door writes                                               */
/* ------------------------------------------------------------------ */

const r = (triggers, door, marker, { states = [], bindings = [] } = {}) =>
  Object.freeze({ triggers: Object.freeze(triggers), door, marker, states: Object.freeze(states), bindings: Object.freeze(bindings) });

/**
 * **WHAT EACH ROW'S DOOR WRITES, BY ITS MARKER** (`animation-table.test.mjs`' `firesOf` reads the triggers, states and
 * bindings; `soulwarden-feature-animations.test.mjs` holds each marker to the text of `module/` outside this table).
 */
export const SW_FEATURE_RECORDS = Object.freeze({
  [WORTHY_FOE_KEY]: r(["use"], "useFeature files the Use's card under its key, and the snapshot reads the foe the Soulwarden's flag names as a mark", "const foe = worthyFoeRowOf(actor);", { bindings: ["mark"] }),
  [STAY_THE_FALL_KEY]: r(["use"], "postFallCard posts the fall's card, and layClaimed lays Claimed on the ally", "kind: \"stayTheFall\", mode, holderUuid: holder.uuid, targetUuid: target.uuid", { states: [SW_CLAIMED_STATE], bindings: ["effect"] }),
  [TAKE_THE_BLOW_KEY]: r(["use"], "moveConditionsHere posts the moved blow's card", "kind: \"swMovedBlow\", swMovedBlow: { messageId, index, holderUuid: holder.uuid, targetUuid: target.uuid, landed }"),
  [EYIRS_WINGS_KEY]: r(["use", "arrive"], "landWings records the flight's step, which useFeature puts on the Use's card", "if (swPlan.step) stepsMade.push(swPlan.step);"),
  [STORMFALL_KEY]: r(["hit"], "soulwardenOnHit files Stormfall's fired row under its key, which attackRecords reads into firedBy", "animKey: STORMFALL_KEY"),
  [JUDGMENT_KEY]: r(["hit"], "soulwardenRiders draws Judgment of Valor's line by its identifier, which attackRecords reads into ridden", "identifier: JUDGMENT_OF_VALOR.identifier"),
  [THUNDERFALL_KEY]: r(["use"], "useFeature files the Use's card under its key", "onUse: { sw: { thunderfall: true } }"),
  [EYIRS_CHOSEN_KEY]: r(["use"], "landChosen lays the carrier on the Soulwarden", "[CHOSEN_FLAG]: { by: actor.uuid, rounds, spent }", { states: [SW_CHOSEN_STATE], bindings: ["effect"] }),
  [HALLS_KEY]: r(["use"], "hallsAtThirdStep posts the Halls' card", "kind: \"hallsCanWait\", holderUuid: r.holder.uuid, targetUuid: target.uuid"),
  [VALOR_GAIN_KEY]: r(["use"], "writePoolsNow carries the Valor cue on the write that moves the Valor", "withSwCues(options, valorMoved)"),
  [VALOR_SPEND_KEY]: r(["use"], "writePoolsNow carries the Valor cue on the write that moves the Valor", "withSwCues(options, valorMoved)"),
  [VALOR_EMPTY_KEY]: r(["use"], "writePoolsNow carries the Valor cue on the write that empties the Valor", "withSwCues(options, valorMoved)"),
  [CLAIMED_FALL_KEY]: r(["use"], "claimedGone posts the claim's end when the ally falls dying", "kind: \"claimedEnded\", targetUuid: actor.uuid")
});

/* ------------------------------------------------------------------ */
/*  What has no row                                                     */
/* ------------------------------------------------------------------ */

/**
 * **WHAT HAS NO ROW, AND WHY**: 02's features that play nothing of their own, and every talent `SW_TALENT_NO_ROW`
 * names, so the census reads one table.
 */
export const SOULWARDEN_NO_ROW = Object.freeze({
  "measure-of-the-worthy": "passive: 1 Armor Point and 1 Ward ignored on a blow at the Worthy Foe, numbers on the attack's own card and its weapon's strike",
  "extra-attack": "two attack rolls in one Attack, each playing its weapon's strike",
  ...SW_TALENT_NO_ROW
});
