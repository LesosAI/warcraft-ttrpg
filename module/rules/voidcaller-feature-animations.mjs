/**
 * **WHAT THE VOIDCALLER'S FEATURES, ITS MURMUR AND ITS VOID LOOK LIKE AND SOUND LIKE** (the three-classes plan, slice
 * VC-D; 02 §7's Voidcaller and its *Murmur and the Void*; 10's *The Voidcaller's Void*). D-723 to D-730 are the standing
 * rules and `spellbreaker-feature-animations.mjs` is the shape. Pure data and pure readers, no Foundry imports.
 *
 *  - `VC_FEATURE_ANIMATIONS`: a row for each of 02's features that does something on the board, and for the events no
 *    one feature owns - a point of Murmur gained, spent, a pool emptied, Brimming's spill and a Void threshold crossed -
 *    spread into `animation-table.mjs#FEATURE_ANIMATIONS`, each with its direction (`VC_FEATURE_DIRECTIONS`, into
 *    `tools/animation/directions.mjs#FEATURE_DIRECTION_GROUPS`);
 *  - `VOIDCALLER_NO_ROW`: every feature and talent that plays nothing of its own, with its quiet reason (the talents'
 *    are `voidcaller-talent-animations.mjs#VC_TALENT_NO_ROW`, spread here so the census reads one table);
 *  - `VC_FEATURE_RECORDS`: what each row's door writes, by its marker in `module/`, which `animation-table.test.mjs`'s
 *    `firesOf` reads and `voidcaller-feature-animations.test.mjs` holds to the text.
 *
 * **A cue fires on an EVENT and a loop stands while the world holds its STATE** (D-729): the Face Beneath's minute and A
 * Thousand Eyes' minute stand on the Voidcaller while their carriers do, a turned attacker's mark stands on it until the
 * end of its turn, and a Frightened or a Stun the class lays carries the feature's name (`VC_FEAR_STATE`,
 * `VC_STUN_STATE`) so its mark stands while the condition does. The reconciler ends each with its effect and no code here
 * ends anything. **What happened is written where it happened** (D-724 to D-726): the Voidcaller's token on the pool write
 * that moved its Murmur, the frightened creature a spread ran from, the token Unheard lowered. A Use whose Test failed
 * writes `success: false` and plays nothing (D-756). **Every asset is a full leaf key held against
 * `tools/animation/assets.json`** (D-723), JB2A's or PSFX's, none of Jinker's pack (D-727). **Every cue carries a sound
 * step.** **Every number is a starting value**, to be tuned on the lead's review of rendered frames.
 */

import { VC_TALENT_NO_ROW } from "./voidcaller-talent-animations.mjs";
import { EYES_FLAG, FACE_FLAG, VC_PURPOSES } from "./voidcaller-features.mjs";
import { thresholdsCrossed } from "./corruption.mjs";

/** An effect step. */
const fx = (asset, options = {}) => Object.freeze({ kind: "effect", asset, ...options });
/** A sound step. */
const snd = (asset, options = {}) => Object.freeze({ kind: "sound", asset, ...options });
/** A cue, with the state it answers where it answers one. */
const cue = (trigger, steps, { state = null } = {}) => Object.freeze({ trigger, steps: Object.freeze(steps), ...(state ? { state } : {}) });
/** A loop, with the state it stands on. */
const loop = (binding, layers, { state = null } = {}) => Object.freeze({ binding, layers: Object.freeze(layers), ...(state ? { state } : {}) });

/* ------------------------------------------------------------------ */
/*  The keys                                                            */
/* ------------------------------------------------------------------ */

export const DREAD_GAZE_KEY = "dread-gaze";
export const UNSPEAKABLE_KEY = "unspeakable";
export const HEAR_THE_DARK_KEY = "hear-the-dark";
export const VOICES_TURN_KEY = "the-voices-turn";
export const UNHEARD_KEY = "unheard";
export const DREAD_SPREADS_KEY = "dread-spreads";
export const THOUSAND_EYES_KEY = "a-thousand-eyes";
export const UNBEARABLE_TRUTH_KEY = "the-unbearable-truth";
export const FACE_BENEATH_KEY = "the-face-beneath";

/** A point of Murmur gained, points spent, the pool emptied (a Critical Injury, a rest, Guard, the fight's end). */
export const MURMUR_GAIN_KEY = "murmur:gain";
export const MURMUR_SPEND_KEY = "murmur:spend";
export const MURMUR_EMPTY_KEY = "murmur:empty";
/** Brimming: a gain spilled past the cap (02 §7: *it rises to the cap and the rest is lost*). */
export const MURMUR_BRIM_KEY = "murmur:brim";
/** A Voidcaller's Void rising past one of 10's thresholds (5, 10, 15). */
export const VOID_THRESHOLD_KEY = "void:threshold";

/** The event keys no one feature or talent owns (the census's `VALID_KEYS` takes them). */
export const VC_EVENT_KEYS = Object.freeze([MURMUR_GAIN_KEY, MURMUR_SPEND_KEY, MURMUR_EMPTY_KEY, MURMUR_BRIM_KEY, VOID_THRESHOLD_KEY]);

/** The keys a pool or track write may carry under `VC_CUE_OPTION`: the events, Dread Spreads' spread and Unheard. */
export const VC_CUE_KEYS = Object.freeze([...VC_EVENT_KEYS, DREAD_SPREADS_KEY, UNHEARD_KEY]);

/* ------------------------------------------------------------------ */
/*  The states the class lays                                           */
/* ------------------------------------------------------------------ */

/** The Face Beneath's minute on the Voidcaller (`voidcaller-features.mjs#FACE_FLAG`, `{by}`). */
export const VC_FACE_STATE = FACE_FLAG;
/** A Thousand Eyes' minute on the Voidcaller (`voidcaller-features.mjs#EYES_FLAG`, `{centre, radius}`). */
export const VC_EYES_STATE = EYES_FLAG;
/** The Voices Turn's mark on the attacker that failed (`effects/voidcaller-features.mjs#TURNED_FLAG`, `{by}`). */
export const VC_TURNED_STATE = "vcTurned";
/**
 * **THE CLASS'S MARK ON A FRIGHTENED OR A STUN IT LAYS** (`effects/inflict.mjs`' marks, `{source: <feature>}`): the
 * condition is the condition's own, and this mark names the feature that laid it, so its picture stands only on a
 * condition a Voidcaller feature laid (`animation-records.mjs#CONDITION_MARK_FLAGS` cues its arrival). Two words, so a
 * fear mark and a stun mark are two pictures. Not `vcDread`, which is a prompt's PURPOSE (`VC_PURPOSES.dread`).
 */
export const VC_FEAR_STATE = "vcFearMark";
export const VC_STUN_STATE = "vcStunMark";

/**
 * **THE STATES WHOSE FLAG NAMES NO FEATURE, AND THE FEATURE EACH IS** (`animation-records.mjs#VC_STATE_NAMES` holds
 * the same table, named there rather than imported; this file's test holds the two to each other).
 */
export const VC_STATE_FEATURES = Object.freeze({
  [VC_FACE_STATE]: "The Face Beneath",
  [VC_EYES_STATE]: "A Thousand Eyes",
  [VC_TURNED_STATE]: "The Voices Turn"
});

/** The features a fear or stun mark may name, and the conditions each lays (02 §7's entries). */
export const VC_MARKING_FEATURES = Object.freeze({
  "Dread Gaze": Object.freeze(["frightened"]),
  Unspeakable: Object.freeze(["frightened"]),
  "Dread Spreads": Object.freeze(["frightened"]),
  "A Thousand Eyes": Object.freeze(["frightened"]),
  "The Unbearable Truth": Object.freeze(["frightened", "stunned"]),
  "The Face Beneath": Object.freeze(["frightened", "stunned"])
});

/** The feature card keys whose failed Test lays the condition through the card's own door (`dice/chat.mjs`). */
const CARD_FEATURES = Object.freeze({ [DREAD_GAZE_KEY]: "Dread Gaze", [UNBEARABLE_TRUTH_KEY]: "The Unbearable Truth" });

/** The kinds of dread a prompt carries (`voidcallerTurnStart`, `spreadsPress`) and the feature each is. */
const DREAD_KINDS = Object.freeze({ face: "The Face Beneath", eyes: "A Thousand Eyes", spreads: "Dread Spreads" });

/**
 * **THE MARK A LANDED CONDITION CARRIES FOR ITS FEATURE**: `{vcFearMark: {source}}` for a Frightened and
 * `{vcStunMark: {source}}` for a Stun, where the feature lays that condition; `{}` otherwise.
 *
 * @param {string} feature  the feature's name
 * @param {string} condition
 * @returns {object}
 */
export function vcDreadMarks(feature, condition) {
  if (!Object.hasOwn(VC_MARKING_FEATURES, feature) || !VC_MARKING_FEATURES[feature].includes(condition)) return {};
  return { [condition === "stunned" ? VC_STUN_STATE : VC_FEAR_STATE]: { source: feature } };
}

/** The mark a feature card's own failed-Test landing carries (`dice/chat.mjs`), by the card's `featureKey`. */
export function vcCardDreadMarks(featureKey, condition) {
  return Object.hasOwn(CARD_FEATURES, featureKey) ? vcDreadMarks(CARD_FEATURES[featureKey], condition) : {};
}

/** The feature a dread prompt's `vc.kind` names, or null. */
export function dreadKindFeature(kind) {
  return Object.hasOwn(DREAD_KINDS, kind) ? DREAD_KINDS[kind] : null;
}

/** A mark as `effects/inflict.mjs` keeps it: `{source}` naming one of the marking features, or null. */
export function cleanVcMark(raw) {
  return raw && typeof raw === "object" && typeof raw.source === "string" && Object.hasOwn(VC_MARKING_FEATURES, raw.source)
    ? { source: raw.source } : null;
}

/* ------------------------------------------------------------------ */
/*  Brimming's card                                                     */
/* ------------------------------------------------------------------ */

/**
 * **THE CARD THAT SAYS A GAIN SPILLED** (02 §7's Brimming, `effects/voidcaller-features.mjs#brimmingAfterGain`): the
 * Brimming prompt the door posts (stamped `vcBrim`), the line it posts under the Face Beneath (`vcBrimmingFree`), and
 * 04's Spill Over's offer in the prompt's place (`vcTalentOffer` carrying `spill`). Each plays `murmur:brim` from the
 * Voidcaller's token. The Brimming prompt Spill Over posts when its Voidcaller takes the Test after all carries no
 * stamp, so one spill plays once. Every other card plays nothing.
 *
 * @param {object} flags  the card's `flags["azeroth-rpg"]`
 * @returns {{key: string, trigger: "use"}|null}
 */
export function voidcallerCardCue(flags = {}) {
  const brim = { key: MURMUR_BRIM_KEY, trigger: "use" };
  if (flags?.kind === "prompt" && flags.purpose === VC_PURPOSES.brimming && flags.vcBrim === true) return brim;
  if (flags?.kind === "vcBrimmingFree") return brim;
  if (flags?.kind === "vcTalentOffer" && flags.vcTalent?.spill && typeof flags.vcTalent.spill === "object") return brim;
  return null;
}

/* ------------------------------------------------------------------ */
/*  The Murmur and the Void, on the writes that move them               */
/* ------------------------------------------------------------------ */

/** The option a Murmur or Void write carries its cues under: a LIST (`documents/actor.mjs#writePoolsNow`, `workflows`). */
export const VC_CUE_OPTION = "azerothVoidcallerCue";

const idOf = value => (typeof value === "string" && /^[A-Za-z0-9]+$/.test(value) ? value : null);
const int = n => Math.max(0, Math.trunc(Number(n)) || 0);
const refOf = raw => {
  const tokenId = idOf(raw?.tokenId);
  return tokenId ? { sceneId: idOf(raw?.sceneId), tokenId } : null;
};

/**
 * **THE CUE A MURMUR WRITE CARRIES**, or null: a rise is a gain, a fall that leaves some is a spend, and a fall to
 * nothing is the pool emptied (MY READING: spending the last points empties the pool, and the emptying picture plays
 * for it). A write with no token of the Voidcaller's on the writer's board records none (D-724).
 *
 * @param {{before?: number, after?: number, token?: {sceneId?: string|null, tokenId?: string}|null}} o
 * @returns {{key: string, sceneId: string|null, tokenId: string, targets: []}|null}
 */
export function murmurCue({ before = 0, after = 0, token = null } = {}) {
  const b = int(before);
  const a = int(after);
  if (a === b) return null;
  const key = a > b ? MURMUR_GAIN_KEY : a === 0 ? MURMUR_EMPTY_KEY : MURMUR_SPEND_KEY;
  return cleanVcCue({ key, sceneId: token?.sceneId ?? null, tokenId: token?.tokenId ?? null });
}

/**
 * **THE CUES A VOID WRITE CARRIES** (the three track writes in `dice/workflows.mjs`): a Voidcaller's Void rising past a
 * threshold plays `void:threshold`, and Unheard's lowering (`occasion: "unheard"`) plays `unheard`. Any other track, a
 * creature that is no Voidcaller, or a write with no token on the board plays nothing.
 *
 * @param {{voidcaller?: boolean, track?: string, from?: number, to?: number, occasion?: string, token?: object|null}} o
 * @returns {object[]}
 */
export function voidTrackCues({ voidcaller = false, track = "", from = 0, to = 0, occasion = "", token = null } = {}) {
  if (voidcaller !== true || track !== "void") return [];
  const at = { sceneId: token?.sceneId ?? null, tokenId: token?.tokenId ?? null };
  const out = [];
  if (occasion === "unheard" && int(to) < int(from)) out.push(cleanVcCue({ key: UNHEARD_KEY, ...at }));
  if (thresholdsCrossed(int(to)) > thresholdsCrossed(int(from))) out.push(cleanVcCue({ key: VOID_THRESHOLD_KEY, ...at }));
  return out.filter(Boolean);
}

/**
 * **DREAD SPREADS' SPREAD** (`effects/voidcaller-features.mjs#spreadsPress`): from the creature that became Frightened
 * to each enemy within 10 feet the spread asks, carried on the Murmur write that pays for it.
 */
export function spreadCue({ from = null, targets = [] } = {}) {
  return cleanVcCue({ key: DREAD_SPREADS_KEY, sceneId: from?.sceneId ?? null, tokenId: from?.tokenId ?? null, targets });
}

/** A cue as an operation carried it, cleaned, or null. */
export function cleanVcCue(raw) {
  const tokenId = idOf(raw?.tokenId);
  if (!tokenId || !VC_CUE_KEYS.includes(raw?.key)) return null;
  const targets = (Array.isArray(raw?.targets) ? raw.targets : []).map(refOf).filter(Boolean);
  return { key: raw.key, sceneId: idOf(raw?.sceneId), tokenId, targets };
}

/** The cues an operation carries, cleaned (a lone cue is read as a list of one). */
export function vcCuesOf(options = {}) {
  const raw = options?.[VC_CUE_OPTION] ?? null;
  return (Array.isArray(raw) ? raw : raw ? [raw] : []).map(cleanVcCue).filter(Boolean);
}

/** An operation's options with these cues added to any it already carries. */
export function withVcCues(options = {}, cues = []) {
  const add = (Array.isArray(cues) ? cues : [cues]).filter(Boolean);
  if (!add.length) return options ?? {};
  const held = options?.[VC_CUE_OPTION];
  return { ...(options ?? {}), [VC_CUE_OPTION]: [...(Array.isArray(held) ? held : held ? [held] : []), ...add] };
}

/**
 * **THE RECORDS AN ACTOR UPDATE'S VOIDCALLER CUES IMPLY** (`animation/director.mjs`'s `updateActor` hook; the Tempo's
 * shape): one `use` record a cue, at the token it names, with the creatures it reached.
 *
 * @param {object} options  an `updateActor` hook's operation options
 * @returns {object[]}
 */
export function voidcallerRecords(options = {}) {
  return vcCuesOf(options).map(c => ({
    trigger: "use", kind: "feature", contentVisible: true, sceneId: c.sceneId, identifier: c.key,
    casting: false, success: true, area: null, source: { sceneId: c.sceneId, tokenId: c.tokenId },
    targets: c.targets, steps: [], risen: [], hold: null
  }));
}

/* ------------------------------------------------------------------ */
/*  The looks                                                           */
/* ------------------------------------------------------------------ */

const WHISPER_F = "psfx.incantations.whispers.fem.001.forward.standard.004";
const WHISPER_M = "psfx.incantations.whispers.masc.001.forward.standard.006";
const WHISPER_LOW = "psfx.incantations.whispers.masc.001.forward.standard.002";
const RASP = "psfx.cantrips.toll-the-dead.rasping-whispers.001";
const DISSONANT = "psfx.1st-level-spells.dissonant-whispers.v1.002";
const DEEP_VOICE = "psfx.incantations.masculine.002.demonic.harm.004";
const BELL = "psfx.cantrips.toll-the-dead.ominous-bell.001";
const PSYCHIC_HIT = "psfx.impacts.magicaleffects.psychic";
const SLEEP = "psfx.1st-level-spells.sleep.v1.001";

const INPULSE = "jb2a.extras.tmfx.inpulse.circle.01.normal";
const OUTPULSE = "jb2a.extras.tmfx.outpulse.circle.02.normal";
const INFLOW = "jb2a.extras.tmfx.inflow.circle.01";
const OUTFLOW = "jb2a.extras.tmfx.outflow.circle.01";
const STRAND = "jb2a.energy_strands.range.standard.purple.01";
const FEAR = "jb2a.markers.fear.dark_purple.01";
const FEAR_LOOP = "jb2a.markers.fear.dark_purple.02";
const HORROR = "jb2a.markers.horror.purple.01";
const TURNED_LOOP = "jb2a.markers.horror.purple.02";
const STUN = "jb2a.markers.stun.purple.01";
const STUN_LOOP = "jb2a.markers.stun.purple.02";
const EYE = "jb2a.eyes.01.dark_green.single";
const EYES_FEW = "jb2a.eyes.01.dark_green.few";
const EYES_MANY = "jb2a.eyes.01.dark_green.many";
const ILLUSION = "jb2a.magic_signs.rune.illusion.complete.purple";
const SMOKE = "jb2a.smoke.puff.centered.grey";
const SMOKE_RING = "jb2a.markers.smoke.ring.loop.bluepurple";
const SHIMMER = "jb2a.shimmer.01.blue";

/** The arrival of a fear mark a feature laid, and the mark standing while the Frightened does. */
const fearCue = cue("effect", [fx(FEAR, { place: "effect", scale: 0.55 }), snd(WHISPER_M, { volume: 0.4 })], { state: VC_FEAR_STATE });
const fearLoop = loop("effect", [fx(FEAR_LOOP, { place: "holder", scale: 0.45, opacity: 0.6 })], { state: VC_FEAR_STATE });
/** The arrival of a stun mark a feature laid, and the mark standing while the Stun does. */
const stunCue = cue("effect", [fx(STUN, { place: "effect", scale: 0.55 }), snd(PSYCHIC_HIT, { volume: 0.45 })], { state: VC_STUN_STATE });
const stunLoop = loop("effect", [fx(STUN_LOOP, { place: "holder", scale: 0.45, opacity: 0.65 })], { state: VC_STUN_STATE });

/* ------------------------------------------------------------------ */
/*  02's features                                                       */
/* ------------------------------------------------------------------ */

export const VC_FEATURE_ANIMATIONS = Object.freeze({
  // Dread Gaze: a single eye opening over the Voidcaller and a violet thread to the creature, with dissonant whispers;
  // the Frightened it lays carries the dark fear mark while it lasts.
  [DREAD_GAZE_KEY]: {
    cues: [
      cue("use", [
        fx(EYE, { place: "source", scale: 0.5, filter: "PURPLE_G" }),
        fx(STRAND, { place: "source>target", travel: "stretch", opacity: 0.65, delay: 200 }),
        snd(DISSONANT, { volume: 0.5 })
      ]),
      fearCue
    ],
    loop: fearLoop
  },
  // Unspeakable: the spell plays its own picture; Dreadful's Frightened carries the fear mark.
  [UNSPEAKABLE_KEY]: { cues: [fearCue], loop: fearLoop },
  // Hear the Dark: a violet thread drawn out of the creature into the Voidcaller, gathering as a whisper.
  [HEAR_THE_DARK_KEY]: {
    cues: [cue("use", [
      fx(STRAND, { place: "target>source", travel: "stretch", opacity: 0.6 }),
      fx(INFLOW, { place: "source", scale: 0.55, filter: "VC_VOID", delay: 300 }),
      snd(WHISPER_F, { volume: 0.5 })
    ])]
  },
  // The Voices Turn: a horror mark on the attacker as the voices answer; when its Test fails, an illusion rune turns
  // it and a violet horror stands on it until the end of its turn.
  [VOICES_TURN_KEY]: {
    cues: [
      cue("use", [fx(HORROR, { place: "targets", scale: 0.5 }), fx(STRAND, { place: "source>target", travel: "stretch", opacity: 0.6 }), snd(WHISPER_M, { volume: 0.5 })]),
      cue("effect", [fx(ILLUSION, { place: "effect", scale: 0.5 }), snd(RASP, { volume: 0.5 })], { state: VC_TURNED_STATE })
    ],
    loop: loop("effect", [fx(TURNED_LOOP, { place: "holder", scale: 0.4, opacity: 0.6 })], { state: VC_TURNED_STATE })
  },
  // Unheard: a violet rush out of the Voidcaller and a pale shimmer settling, as the Void is lowered.
  [UNHEARD_KEY]: {
    cues: [cue("use", [
      fx(OUTFLOW, { place: "source", scale: 0.7, filter: "VC_VOID", opacity: 0.85 }),
      fx(SHIMMER, { place: "source", scale: 0.7, delay: 300 }),
      snd(SLEEP, { volume: 0.4 })
    ])]
  },
  // Dread Spreads: a violet ring breaking out of the frightened creature across its 10 feet and a thread to each enemy
  // it asks; the Frightened it lays carries the fear mark.
  [DREAD_SPREADS_KEY]: {
    cues: [
      cue("use", [
        fx(OUTPULSE, { place: "source", sizeFt: 20, filter: "VC_VOID", opacity: 0.8 }),
        fx(STRAND, { place: "source>target", travel: "stretch", opacity: 0.6, delay: 250 }),
        snd(RASP, { volume: 0.5 })
      ]),
      fearCue
    ],
    loop: fearLoop
  },
  // A Thousand Eyes: eyes opening across the 40 ft radius where it is set, whispers in two voices, and a few eyes
  // standing on the Voidcaller for its minute; the Frightened it lays carries the fear mark.
  [THOUSAND_EYES_KEY]: {
    cues: [
      cue("use", [
        fx(EYES_MANY, { place: "targets", sizeFt: 80, opacity: 0.8, below: true }),
        snd(WHISPER_F, { volume: 0.45 }),
        snd(WHISPER_M, { volume: 0.35, delay: 250 })
      ]),
      fearCue
    ],
    loops: [
      loop("effect", [fx(EYES_FEW, { place: "holder", scale: 0.45, opacity: 0.55 })], { state: VC_EYES_STATE }),
      fearLoop
    ]
  },
  // The Unbearable Truth: a deep pulse drawn into the Voidcaller and a horror breaking on each creature named, with a
  // demonic voice; its Stun and its Frightened carry their marks.
  [UNBEARABLE_TRUTH_KEY]: {
    cues: [
      cue("use", [
        fx(INPULSE, { place: "source", scale: 0.8, filter: "VC_DEEP" }),
        fx(HORROR, { place: "targets", scale: 0.6, delay: 400 }),
        snd(DEEP_VOICE, { volume: 0.55 }),
        snd(PSYCHIC_HIT, { volume: 0.45, delay: 400 })
      ]),
      fearCue, stunCue
    ],
    loops: [fearLoop, stunLoop]
  },
  // The Face Beneath: a violet ring across its 30 feet and eyes opening on the Voidcaller, with a demonic voice; a dark
  // ring of smoke and an eye stand on it for the minute, and its Frightened and Stun carry their marks.
  [FACE_BENEATH_KEY]: {
    cues: [
      cue("use", [
        fx(OUTPULSE, { place: "source", sizeFt: 60, filter: "VC_VOID", opacity: 0.75, below: true }),
        fx(EYES_MANY, { place: "source", scale: 0.6, filter: "PURPLE_G", delay: 250 }),
        snd(DEEP_VOICE, { volume: 0.6 }),
        snd(WHISPER_F, { volume: 0.35, delay: 300 })
      ]),
      fearCue, stunCue
    ],
    loops: [
      loop("effect", [
        fx(SMOKE_RING, { place: "holder", scale: 0.7, opacity: 0.55 }),
        fx(EYE, { place: "holder", scale: 0.35, filter: "PURPLE_G", opacity: 0.6 })
      ], { state: VC_FACE_STATE }),
      fearLoop, stunLoop
    ]
  },

  /* ---- the Murmur ---- */
  // A point gained: a small violet rush into the Voidcaller, and a faint whisper.
  [MURMUR_GAIN_KEY]: { cues: [cue("use", [fx(INFLOW, { place: "source", scale: 0.45, filter: "VC_VOID", opacity: 0.8 }), snd(WHISPER_F, { volume: 0.2 })])] },
  // Points spent: a small violet rush out of the Voidcaller, and a rasp.
  [MURMUR_SPEND_KEY]: { cues: [cue("use", [fx(OUTFLOW, { place: "source", scale: 0.45, filter: "VC_VOID", opacity: 0.8 }), snd(RASP, { volume: 0.2 })])] },
  // The pool emptied: a grey puff as the voices go quiet.
  [MURMUR_EMPTY_KEY]: { cues: [cue("use", [fx(SMOKE, { place: "source", scale: 0.55, opacity: 0.7 }), snd(WHISPER_LOW, { volume: 0.15 })])] },
  // Brimming: a violet ring breaking out of the Voidcaller and a few eyes opening as the overflow spills, with a voice.
  [MURMUR_BRIM_KEY]: {
    cues: [cue("use", [
      fx(OUTPULSE, { place: "source", scale: 0.8, filter: "VC_VOID", opacity: 0.85 }),
      fx(EYES_FEW, { place: "source", scale: 0.45, filter: "PURPLE_G", delay: 200 }),
      snd(DEEP_VOICE, { volume: 0.45 })
    ])]
  },

  /* ---- the Void ---- */
  // A threshold crossed: a deep pulse drawn into the Voidcaller and a horror over it, with a tolling bell.
  [VOID_THRESHOLD_KEY]: {
    cues: [cue("use", [
      fx(INPULSE, { place: "source", scale: 0.9, filter: "VC_DEEP" }),
      fx(HORROR, { place: "source", scale: 0.55, delay: 300 }),
      snd(BELL, { volume: 0.45 }),
      snd(WHISPER_M, { volume: 0.3, delay: 300 })
    ])]
  }
});

/**
 * **THE DIRECTION FOR EACH ROW**, spread into `tools/animation/directions.mjs#FEATURE_DIRECTION_GROUPS` as `[key, text]`
 * pairs. Written from 02's entries; the lead has not yet read them.
 */
export const VC_FEATURE_DIRECTIONS = Object.freeze([
  [DREAD_GAZE_KEY, "A single eye opening over the Voidcaller and a violet thread to the creature, with dissonant whispers; the Frightened it lays carries a dark fear mark for as long as it lasts."],
  [UNSPEAKABLE_KEY, "Nothing of its own on the cast; Dreadful's Frightened carries a dark fear mark for as long as it lasts."],
  [HEAR_THE_DARK_KEY, "A brief violet thread drawn out of the creature into the Voidcaller, gathering on it as a whisper."],
  [VOICES_TURN_KEY, "A horror mark on the attacker and a thread from the Voidcaller as the voices answer; when its Test fails, an illusion rune turns it and a violet horror stands on it for as long as the mark lasts, to the end of its turn."],
  [UNHEARD_KEY, "A violet rush out of the Voidcaller and a pale shimmer settling on it as Unheard lowers its Void."],
  [DREAD_SPREADS_KEY, "A violet ring breaking out of the frightened creature across 10 feet and a thread to each enemy it asks; the Frightened it lays carries a dark fear mark for as long as it lasts."],
  [THOUSAND_EYES_KEY, "Eyes opening across the 40 ft radius under the tokens, whispers in two voices, and a few eyes standing on the Voidcaller for as long as its minute lasts; the Frightened it lays carries a dark fear mark."],
  [UNBEARABLE_TRUTH_KEY, "A deep swell drawn into the Voidcaller and a horror breaking on each creature named, with a demonic voice; its Stun and its Frightened carry their marks for as long as they last."],
  [FACE_BENEATH_KEY, "A violet ring across the Voidcaller's 30 feet and eyes opening on it, with a demonic voice; a dark ring of smoke and an eye stand on it for as long as the minute lasts, and its Frightened and Stun carry their marks."],
  [MURMUR_GAIN_KEY, "A small violet rush into the Voidcaller and a faint whisper as Murmur is gained."],
  [MURMUR_SPEND_KEY, "A small violet rush out of the Voidcaller and a rasp as Murmur is spent."],
  [MURMUR_EMPTY_KEY, "A small grey puff on the Voidcaller as its Murmur empties and the voices go quiet."],
  [MURMUR_BRIM_KEY, "A violet ring breaking out of the Voidcaller and a few eyes opening as Brimming spills the overflow, with a deep voice."],
  [VOID_THRESHOLD_KEY, "A deep pulse drawn into the Voidcaller and a horror over it, with a tolling bell, as its Void crosses a threshold."]
]);

/* ------------------------------------------------------------------ */
/*  What each door writes                                               */
/* ------------------------------------------------------------------ */

const r = (triggers, door, marker, { states = [], bindings = [] } = {}) =>
  Object.freeze({ triggers: Object.freeze(triggers), door, marker, states: Object.freeze(states), bindings: Object.freeze(bindings) });

/**
 * **WHAT EACH ROW'S DOOR WRITES, BY ITS MARKER** (`animation-table.test.mjs`' `firesOf` reads the triggers, states and
 * bindings; `voidcaller-feature-animations.test.mjs` holds each marker to the text of `module/` outside this table).
 */
export const VC_FEATURE_RECORDS = Object.freeze({
  [DREAD_GAZE_KEY]: r(["use", "effect"], "the feature card's failed-Test landing marks the Frightened it lays", "...vcCardDreadMarks(cardFlags.featureKey, f.condition)", { states: [VC_FEAR_STATE], bindings: ["effect"] }),
  [UNSPEAKABLE_KEY]: r(["effect"], "voidcallerAfterResist marks Dreadful's Frightened", "marks: vcDreadMarks(R.unspeakable.name, \"frightened\")", { states: [VC_FEAR_STATE], bindings: ["effect"] }),
  [HEAR_THE_DARK_KEY]: r(["use"], "useFeature files the Use's card under its key", "cardFlags: { vc: { key: \"hear\""),
  [VOICES_TURN_KEY]: r(["use", "effect"], "voidcallerAfterResist lays the turned mark", "[TURNED_FLAG]: { by: by.uuid }", { states: [VC_TURNED_STATE], bindings: ["effect"] }),
  [UNHEARD_KEY]: r(["use"], "reduceCorruption carries Unheard's cue on the write that lowers the Void", "voidcallerTrackOptions(actor, { track, from, to: r.after, occasion })"),
  [DREAD_SPREADS_KEY]: r(["use", "effect"], "spreadsPress carries the spread on its Murmur write, and the dread prompt's landing marks the Frightened", "withVcCues({}, spreadCue(", { states: [VC_FEAR_STATE], bindings: ["effect"] }),
  [THOUSAND_EYES_KEY]: r(["use", "effect"], "landVoidcallerUse lays the eyes' minute, and the dread prompt's landing marks the Frightened", "[EYES_FLAG]: { centre: plan.centre", { states: [VC_EYES_STATE, VC_FEAR_STATE], bindings: ["effect"] }),
  [UNBEARABLE_TRUTH_KEY]: r(["use", "effect"], "the card's failed-Test landing marks the Stun, and voidcallerAfterResist the success's Frightened", "marks: vcDreadMarks(R.unbearableTruth.name, \"frightened\")", { states: [VC_FEAR_STATE, VC_STUN_STATE], bindings: ["effect"] }),
  [FACE_BENEATH_KEY]: r(["use", "effect"], "landVoidcallerUse lays the Face's minute, and the dread prompt's landing marks what it lays", "[FACE_FLAG]: { by: actor.uuid }", { states: [VC_FACE_STATE, VC_FEAR_STATE, VC_STUN_STATE], bindings: ["effect"] }),
  [MURMUR_GAIN_KEY]: r(["use"], "writePoolsNow carries the Murmur cue on the write that moves the Murmur", "withVcCues(options, murmurMoved)"),
  [MURMUR_SPEND_KEY]: r(["use"], "writePoolsNow carries the Murmur cue on the write that moves the Murmur", "withVcCues(options, murmurMoved)"),
  [MURMUR_EMPTY_KEY]: r(["use"], "writePoolsNow carries the Murmur cue on the write that empties the Murmur", "withVcCues(options, murmurMoved)"),
  [MURMUR_BRIM_KEY]: r(["use"], "brimmingAfterGain stamps the Brimming prompt it posts, and its free line, for the card's cue", "ownerSees: true, flags: { vcBrim: true }"),
  [VOID_THRESHOLD_KEY]: r(["use"], "the exposure, accrual and lowering doors carry the cue on the write that moves the Void", "voidcallerTrackOptions(actor, { track, from, to, occasion })")
});

/* ------------------------------------------------------------------ */
/*  What has no row                                                     */
/* ------------------------------------------------------------------ */

/**
 * **WHAT HAS NO ROW, AND WHY**: 02's features that play nothing of their own, and every talent
 * `VC_TALENT_NO_ROW` names, so the census reads one table.
 */
export const VOIDCALLER_NO_ROW = Object.freeze({
  "nothing-left-to-fear": "a standing immunity to being Frightened or Charmed, refused at the condition door; nothing happens on the board when it holds, and a refusal plays nothing",
  ...VC_TALENT_NO_ROW
});
