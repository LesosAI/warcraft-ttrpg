/**
 * **WHAT THE SPELLBREAKER'S FEATURES AND ITS SPELLCHARGE LOOK LIKE AND SOUND LIKE** (the three-classes plan, slice
 * SB-D; 02's Spellbreaker). D-723 to D-730 are the standing rules and `witch-hunter-animations.mjs` is the shape. Pure
 * data and pure readers, no Foundry imports.
 *
 *  - `SB_FEATURE_ANIMATIONS`: a row for each of 02's features that does something on the board, and for the events no
 *    one feature owns - Spellstrike's hit in each school's colour and the Spellcharge point gained, spent and lost -
 *    spread into `animation-table.mjs#FEATURE_ANIMATIONS`, each with its direction (`SB_FEATURE_DIRECTIONS`, into
 *    `tools/animation/directions.mjs#FEATURE_DIRECTION_GROUPS`);
 *  - `SPELLBREAKER_NO_ROW`: every feature and talent that plays nothing of its own, with its quiet reason (the talents'
 *    are `spellbreaker-animations.mjs#SB_TALENT_NO_ROW`, spread here so the census reads one table);
 *  - `SB_FEATURE_RECORDS`: what each row's door writes, by its marker in `module/`, which `animation-table.test.mjs`'s
 *    `firesOf` reads and `spellbreaker-feature-animations.test.mjs` holds to the text.
 *
 * **A cue fires on an EVENT and a loop stands while the world holds its STATE** (D-729): Spell Immunity's shell stands
 * on the Spellbreaker while its carrier does and Control Magic's chains on the creature while its Charmed does, so the
 * reconciler ends each with its effect and no code here ends anything. **What happened is written where it happened**
 * (D-724 to D-726): the caster a Siphon drew from, the schools a hit spent, the token a point moved on are all on the
 * card or the write, never read off what is selected now. A Use whose Test failed or whose attack missed writes
 * `success: false` and plays nothing (D-756). **Every asset is a full leaf key held against
 * `tools/animation/assets.json`** (D-723), JB2A's or PSFX's, none of Jinker's pack (D-727). **Every cue carries a sound
 * step.** **Every number is a starting value**, to be tuned on the lead's review of rendered frames.
 */

import { SPELLCHARGE_SCHOOLS, SPELL_IMMUNITY_FLAG, chargeSchool } from "./spellcharge.mjs";
import { SB_TALENT_NO_ROW } from "./spellbreaker-animations.mjs";

/** An effect step. */
const fx = (asset, options = {}) => Object.freeze({ kind: "effect", asset, ...options });
/** A sound step. */
const snd = (asset, options = {}) => Object.freeze({ kind: "sound", asset, ...options });
/** A cue, with the state it answers where it answers one. */
const cue = (trigger, steps, { state = null } = {}) => Object.freeze({ trigger, steps: Object.freeze(steps), ...(state ? { state } : {}) });
/** A loop, with the state it stands on. */
const loop = (binding, layers, { state = null } = {}) => Object.freeze({ binding, layers: Object.freeze(layers), ...(state ? { state } : {}) });

/* ------------------------------------------------------------------ */
/*  The school colours                                                  */
/* ------------------------------------------------------------------ */

/**
 * **THE SEVEN SCHOOLS' WASHES**, spread into `animation-table.mjs#FILTERS`. A tint MULTIPLIES, so these dress a
 * near-white or grey file (the tmfx flows, the pale impact); a coloured file takes a hue move or is used as shipped.
 * One tint and one key each, never two matrix operations (the table's SAND note).
 */
export const SB_FILTERS = Object.freeze({
  SB_ARCANE: Object.freeze({ tint: "#b27cff", brightness: 1.05 }),
  SB_FIRE: Object.freeze({ tint: "#ff7a2a", brightness: 1 }),
  SB_FROST: Object.freeze({ tint: "#8fdcff", brightness: 1.05 }),
  SB_NATURE: Object.freeze({ tint: "#7ed957", brightness: 1 }),
  SB_SHADOW: Object.freeze({ tint: "#8a5cc8", brightness: 0.8 }),
  SB_FEL: Object.freeze({ tint: "#8cff3a", brightness: 1 }),
  SB_HOLY: Object.freeze({ tint: "#ffd966", brightness: 1.05 })
});

/** Each Spellcharge school's wash (`SB_FILTERS`). */
export const SCHOOL_FILTER = Object.freeze({
  arcane: "SB_ARCANE", fire: "SB_FIRE", frost: "SB_FROST", nature: "SB_NATURE", shadow: "SB_SHADOW", fel: "SB_FEL", holy: "SB_HOLY"
});

/* ------------------------------------------------------------------ */
/*  The keys the class's doors write                                    */
/* ------------------------------------------------------------------ */

export const ARCANE_SIPHON_KEY = "arcane-siphon";
export const REROUTE_KEY = "reroute-the-weave";
export const FEEDBACK_STRIKE_KEY = "feedback-strike";
export const SPELL_IMMUNITY_KEY = "spell-immunity";
export const CONTROL_MAGIC_KEY = "control-magic";

/** Spellstrike's hit in one school's colour: `spellstrike:<school>`, the key a paid row writes on the attack card. */
export const spellstrikeKey = school => `spellstrike:${chargeSchool(school)}`;
export const SPELLSTRIKE_KEYS = Object.freeze(SPELLCHARGE_SCHOOLS.map(spellstrikeKey));

/** A Spellcharge point gained, in its school's colour. */
export const spellchargeGainKey = school => `spellcharge:gain:${chargeSchool(school)}`;
export const SPELLCHARGE_GAIN_KEYS = Object.freeze(SPELLCHARGE_SCHOOLS.map(spellchargeGainKey));
export const SPELLCHARGE_SPEND_KEY = "spellcharge:spend";
/** The points above the cap lost as Spell Immunity ends (*When it ends, you lose any Spellcharge above your cap*). */
export const SPELLCHARGE_LOST_KEY = "spellcharge:lost";

/** The event keys no one feature or talent owns (the census's `VALID_KEYS` takes them). */
export const SB_EVENT_KEYS = Object.freeze([...SPELLSTRIKE_KEYS, ...SPELLCHARGE_GAIN_KEYS, SPELLCHARGE_SPEND_KEY, SPELLCHARGE_LOST_KEY]);

/**
 * **THE KEYS AN ATTACK CARD'S FIRED ROWS ANSWER TO** (`dice/workflows.mjs#attackRecords`' `firedBy`, read by
 * `animation-records.mjs#hitKeysOf`): each fired row's `animKey` - Feedback Strike's on a burn that landed, a
 * Spellstrike row's `spellstrike:<school>` for each school paid - once each, sorted. A row with none answers nothing.
 *
 * @param {Array<{animKey?: string}>} fired
 * @returns {string[]}
 */
export function firedKeysOf(fired = []) {
  const keys = (Array.isArray(fired) ? fired : []).map(f => f?.animKey).filter(k => typeof k === "string" && /^[a-z0-9:-]+$/.test(k));
  return [...new Set(keys)].sort();
}

/* ------------------------------------------------------------------ */
/*  The states the class lays                                           */
/* ------------------------------------------------------------------ */

/** Spell Immunity's carrier flag (`spellcharge.mjs#SPELL_IMMUNITY_FLAG`), which names its feature through `source`. */
export const SB_IMMUNITY_STATE = SPELL_IMMUNITY_FLAG;
/**
 * **CONTROL MAGIC'S MARK ON THE CHARMED IT LAYS** (`effects/inflict.mjs`' marks, `{source: "Control Magic"}`): the
 * Charmed is the condition's own, and this mark names the feature that laid it, so its chains stand only on a Charmed
 * Control Magic laid (`animation-records.mjs#CONDITION_MARK_FLAGS` cues its arrival).
 */
export const SB_CONTROL_STATE = "sbControl";

/* ------------------------------------------------------------------ */
/*  The Siphon's card                                                   */
/* ------------------------------------------------------------------ */

/**
 * **THE CARD A SPELLBREAKER DOOR POSTS THAT IS NO FEATURE CARD** (kind `spellbreakerCard`): Arcane Siphon's result
 * (`effects/spellbreaker-features.mjs#siphonPress`, its `siphoned` record). A successful Siphon plays `arcane-siphon`
 * from the caster it drew on, and one that rerouted the spell plays `reroute-the-weave`, which draws the pull and the
 * spell sent back. A failed Siphon's Casting Test plays nothing (D-756). Every other card of the kind (the offer, the
 * keep, the talents' presses) plays nothing.
 *
 * @param {object} flags  the card's `flags["azeroth-rpg"]`
 * @returns {{key: string, trigger: "use", casterUuid: string|null}|null}
 */
export function spellbreakerCardCue(flags = {}) {
  if (flags?.kind !== "spellbreakerCard") return null;
  const s = flags.siphoned;
  if (!s || typeof s !== "object" || s.passed !== true) return null;
  const casterUuid = typeof s.caster === "string" && s.caster ? s.caster : null;
  return { key: s.reroute === true ? REROUTE_KEY : ARCANE_SIPHON_KEY, trigger: "use", casterUuid };
}

/* ------------------------------------------------------------------ */
/*  The Spellcharge point                                               */
/* ------------------------------------------------------------------ */

/** The option a Spellcharge write carries its cue under (`documents/pool-writes.mjs#adjustSpellcharge`). */
export const SPELLCHARGE_CUE_OPTION = "azerothSpellchargeCue";

const idOf = value => (typeof value === "string" && /^[A-Za-z0-9]+$/.test(value) ? value : null);
const int = n => Math.max(0, Math.trunc(Number(n)) || 0);

/** The school holding the most of a `{school: count}`, ties in `SPELLCHARGE_SCHOOLS`' order, or null for none. */
function mostOf(record = {}) {
  let best = null;
  for (const s of SPELLCHARGE_SCHOOLS) if (int(record?.[s]) > 0 && (best === null || int(record[s]) > int(record[best]))) best = s;
  return best;
}

/**
 * **THE CUE A SPELLCHARGE WRITE CARRIES**, or null: a point gained (in the colour of the school gained most), points
 * spent, or the points above the cap lost as Spell Immunity ends (`lost`, named by its door). A write that takes the
 * whole pool off as bookkeeping (`empty`: a rest, the fight's end) plays nothing - MY READING, Tempo's (D-2097). A write
 * with no token of the Spellbreaker's on the writer's board records none (D-724).
 *
 * @param {{gained?: object, spent?: object, lost?: number, empty?: boolean, token?: {sceneId?: string|null, tokenId?: string}|null}} o
 * @returns {{sceneId: string|null, tokenId: string, kind: "gain"|"spend"|"lost", school: string, amount: number}|null}
 */
export function spellchargeCue({ gained = {}, spent = {}, lost = 0, empty = false, token = null } = {}) {
  if (empty === true) return null;
  const sum = r => SPELLCHARGE_SCHOOLS.reduce((n, s) => n + int(r?.[s]), 0);
  const base = { sceneId: token?.sceneId ?? null, tokenId: token?.tokenId ?? null };
  if (int(lost) > 0) return cleanSpellchargeCue({ ...base, kind: "lost", school: "arcane", amount: int(lost) });
  if (sum(gained) > 0) return cleanSpellchargeCue({ ...base, kind: "gain", school: mostOf(gained), amount: sum(gained) });
  if (sum(spent) > 0) return cleanSpellchargeCue({ ...base, kind: "spend", school: mostOf(spent), amount: sum(spent) });
  return null;
}

/** A Spellcharge cue as an operation carried it, cleaned, or null. */
export function cleanSpellchargeCue(raw) {
  const tokenId = idOf(raw?.tokenId);
  if (!tokenId || !["gain", "spend", "lost"].includes(raw?.kind)) return null;
  return { sceneId: idOf(raw?.sceneId), tokenId, kind: raw.kind, school: chargeSchool(raw?.school), amount: Math.max(1, int(raw?.amount) || 1) };
}

/**
 * **THE RECORD AN ACTOR UPDATE'S SPELLCHARGE CUE IMPLIES** (`animation/director.mjs`'s `updateActor` hook; the Tempo's
 * shape): one `use` record at the Spellbreaker's token, under `spellcharge:gain:<school>`, `spellcharge:spend` or
 * `spellcharge:lost`.
 *
 * @param {object} options  an `updateActor` hook's operation options
 * @returns {object[]}
 */
export function spellchargeRecords(options = {}) {
  const c = cleanSpellchargeCue(options?.[SPELLCHARGE_CUE_OPTION] ?? null);
  if (!c) return [];
  const source = { sceneId: c.sceneId, tokenId: c.tokenId };
  const identifier = c.kind === "gain" ? spellchargeGainKey(c.school) : c.kind === "spend" ? SPELLCHARGE_SPEND_KEY : SPELLCHARGE_LOST_KEY;
  return [{
    trigger: "use", kind: "feature", contentVisible: true, sceneId: c.sceneId, identifier,
    casting: false, success: true, area: null, source, targets: [], steps: [], risen: [], hold: null
  }];
}

/* ------------------------------------------------------------------ */
/*  The looks                                                           */
/* ------------------------------------------------------------------ */

const ARCANE_HIT = "psfx.impacts.magicaleffects.generic.002.001";
const PSYCHIC_HIT = "psfx.impacts.magicaleffects.psychic";
const SPARK = "psfx.cantrips.shocking-grasp.v1.002";
const SHIELD_UP = "psfx.1st-level-spells.shield-spell.intro.v1.003";
const SHIELD_DOWN = "psfx.1st-level-spells.shield-spell.outro.v1.003";
const BOON = "psfx.conditions.boon.002.01";
const DETECT = "psfx.1st-level-spells.detect-magic.v1.001";

const STRAND = "jb2a.energy_strands.range.standard.purple.01";
const STRANDS_MANY = "jb2a.energy_strands.range.multiple.purple.01";
const CHAIN = "jb2a.markers.chain.spectral_standard.complete.02.blue";
const CHAIN_LOOP = "jb2a.markers.chain.spectral_standard.loop.02.blue";
const PANE = "jb2a.shield.01.intro.blue";
const SHELL_LOOP = "jb2a.shield.01.loop.blue";
const STATIC = "jb2a.static_electricity.01.blue";
const SIGN_IN = "jb2a.magic_signs.circle.02.abjuration.intro.blue";
const SHIMMER = "jb2a.shimmer.01.blue";
const OUTPULSE = "jb2a.extras.tmfx.outpulse.circle.01.normal";
const INFLOW = "jb2a.extras.tmfx.inflow.circle.01";
const OUTFLOW = "jb2a.extras.tmfx.outflow.circle.01";
const SMOKE = "jb2a.smoke.puff.centered.grey";

/** Spellstrike's blow in each school: the file, its recolour (or none), and the impact's sound. */
const SCHOOL_BLOW = Object.freeze({
  arcane: { asset: "jb2a.impact.001.blue", filter: "PURPLE_B", sound: ARCANE_HIT },
  fire: { asset: "jb2a.impact.005.orange", filter: null, sound: "psfx.impacts.magicaleffects.fire" },
  frost: { asset: "jb2a.impact.011.blue", filter: null, sound: "psfx.impacts.magicaleffects.cold" },
  nature: { asset: "jb2a.impact.005.orange", filter: "GREENGOLD", sound: "psfx.cantrips.poison-spray.v1" },
  shadow: { asset: "jb2a.impact.001.blue", filter: "SHADOW_B", sound: "psfx.impacts.magicaleffects.necrotic" },
  fel: { asset: "jb2a.impact.005.orange", filter: "FEL_O", sound: "psfx.impacts.magicaleffects.necrotic" },
  holy: { asset: "jb2a.impact.006.yellow", filter: null, sound: "psfx.cantrips.sacred-flame.v1.001.target" }
});

const withFilter = (filter, options) => (filter ? { ...options, filter } : options);

/** Spellstrike's hit in one school: the school's burst on the blow, a beat after its impact. */
const spellstrikeRow = school => ({
  cues: [cue("hit", [
    fx(SCHOOL_BLOW[school].asset, withFilter(SCHOOL_BLOW[school].filter, { place: "target", scale: 0.85, delay: 450 })),
    snd(SCHOOL_BLOW[school].sound, { volume: 0.6, delay: 450 })
  ])]
});

/** A point gained: a small rush into the Spellbreaker in the school's colour. */
const gainRow = school => ({
  cues: [cue("use", [fx(INFLOW, { place: "source", scale: 0.5, filter: SCHOOL_FILTER[school], opacity: 0.85 }), snd(BOON, { volume: 0.2 })])]
});

/* ------------------------------------------------------------------ */
/*  02's features                                                       */
/* ------------------------------------------------------------------ */

export const SB_FEATURE_ANIMATIONS = Object.freeze({
  // Feedback Strike: the caster's power crackling on the blow, and a violet thread torn back to the Spellbreaker.
  [FEEDBACK_STRIKE_KEY]: {
    cues: [cue("hit", [
      fx(STATIC, { place: "target", scale: 0.7, delay: 420 }),
      fx(STRAND, { place: "target>source", travel: "stretch", opacity: 0.7, delay: 560 }),
      snd(SPARK, { volume: 0.55, delay: 420 })
    ])]
  },
  // Arcane Siphon: the spell's violet strands pulled out of the caster into the Spellbreaker, gathering on it.
  [ARCANE_SIPHON_KEY]: {
    cues: [cue("use", [
      fx(STRANDS_MANY, { place: "target>source", travel: "stretch", opacity: 0.85 }),
      fx(INFLOW, { place: "source", scale: 0.7, filter: "SB_ARCANE", delay: 350 }),
      snd(DETECT, { volume: 0.45 }),
      snd(ARCANE_HIT, { volume: 0.4, delay: 350 })
    ])]
  },
  // Reroute the Weave: the pull, then the spell thrown back along the thread and breaking on its caster.
  [REROUTE_KEY]: {
    cues: [cue("use", [
      fx(STRANDS_MANY, { place: "target>source", travel: "stretch", opacity: 0.8 }),
      fx(STRAND, { place: "source>target", travel: "stretch", delay: 550 }),
      fx(STATIC, { place: "target", scale: 0.8, delay: 900 }),
      snd(DETECT, { volume: 0.4 }),
      snd(SPARK, { volume: 0.6, delay: 900 })
    ])]
  },
  // Transference: a violet thread to each creature named, and a shimmer settling where the effect lands.
  transference: {
    cues: [cue("use", [
      fx(STRAND, { place: "source>target", travel: "stretch", opacity: 0.75 }),
      fx(SHIMMER, { place: "targets", scale: 0.9, delay: 300 }),
      snd(ARCANE_HIT, { volume: 0.45, delay: 300 })
    ])]
  },
  // Control Magic: spectral chains thrown at the creature; when its Test fails, chains close on it and stand on it for
  // as long as Control Magic's Charmed does.
  [CONTROL_MAGIC_KEY]: {
    cues: [
      cue("use", [fx(CHAIN, { place: "targets", scale: 1.1, opacity: 0.85 }), snd(PSYCHIC_HIT, { volume: 0.5 })]),
      cue("effect", [fx(CHAIN, { place: "effect", scale: 1.2 }), snd(PSYCHIC_HIT, { volume: 0.45 })], { state: SB_CONTROL_STATE })
    ],
    loop: loop("effect", [fx(CHAIN_LOOP, { place: "holder", scale: 1.2, opacity: 0.7 })], { state: SB_CONTROL_STATE })
  },
  // Interrupting Strike: a crackle of broken power on the caster the blow landed on (the blow plays its own strike).
  "interrupting-strike": {
    cues: [cue("use", [fx(STATIC, { place: "targets", scale: 0.7 }), snd(SPARK, { volume: 0.55 })])]
  },
  // Feedback Surge: a violet ring breaking out across its 20 feet and a crackle on every creature it reached.
  "feedback-surge": {
    cues: [cue("use", [
      fx(OUTPULSE, { place: "source", sizeFt: 40, filter: "SB_ARCANE", opacity: 0.8 }),
      fx(STATIC, { place: "targets", scale: 0.6, delay: 300 }),
      snd(SPARK, { volume: 0.6 }),
      snd(ARCANE_HIT, { volume: 0.4, delay: 300 })
    ])]
  },
  // Spell Immunity: a ward circle and a pane snapping up on the Spellbreaker, and a faint shell on it for its 10 minutes.
  [SPELL_IMMUNITY_KEY]: {
    cues: [cue("use", [
      fx(SIGN_IN, { place: "source", scale: 0.8, below: true }),
      fx(PANE, { place: "source", scale: 0.9, delay: 200 }),
      snd(SHIELD_UP, { volume: 0.55, delay: 200 })
    ])],
    loop: loop("effect", [fx(SHELL_LOOP, { place: "holder", scale: 0.95, filter: "SB_ARCANE", opacity: 0.6 })], { state: SB_IMMUNITY_STATE })
  },

  /* ---- Spellstrike, by school (the key the paid row writes) ---- */
  ...Object.fromEntries(SPELLCHARGE_SCHOOLS.map(s => [spellstrikeKey(s), spellstrikeRow(s)])),

  /* ---- the Spellcharge point ---- */
  ...Object.fromEntries(SPELLCHARGE_SCHOOLS.map(s => [spellchargeGainKey(s), gainRow(s)])),
  // Points spent: a small violet rush out of the Spellbreaker.
  [SPELLCHARGE_SPEND_KEY]: {
    cues: [cue("use", [fx(OUTFLOW, { place: "source", scale: 0.5, filter: "SB_ARCANE", opacity: 0.85 }), snd(SPARK, { volume: 0.2 })])]
  },
  // Points lost as Spell Immunity ends: a grey puff where they bleed away, and the shell's outro.
  [SPELLCHARGE_LOST_KEY]: {
    cues: [cue("use", [fx(SMOKE, { place: "source", scale: 0.6, opacity: 0.7 }), snd(SHIELD_DOWN, { volume: 0.4 })])]
  }
});

/** The school words, for the directions. */
const SCHOOL_WORD = Object.freeze({ arcane: "violet", fire: "orange", frost: "ice blue", nature: "green", shadow: "dark violet", fel: "fel green", holy: "gold" });

/**
 * **THE DIRECTION FOR EACH ROW**, spread into `tools/animation/directions.mjs#FEATURE_DIRECTION_GROUPS` as `[key, text]`
 * pairs. Written from 02's entries; the lead has not yet read them.
 */
export const SB_FEATURE_DIRECTIONS = Object.freeze([
  [FEEDBACK_STRIKE_KEY, "A brief crackle of torn power on the caster the blow lands on, and a violet thread pulled back to the Spellbreaker, with a spark."],
  [ARCANE_SIPHON_KEY, "Brief violet strands pulled out of the caster into the Spellbreaker and gathering on it, with a detect-magic shimmer."],
  [REROUTE_KEY, "Brief violet strands pulled into the Spellbreaker, then the spell thrown back along a thread and crackling on its caster."],
  ["transference", "A brief violet thread from the Spellbreaker to each creature named, and a shimmer where the effect settles."],
  [CONTROL_MAGIC_KEY, "Spectral chains thrown at the creature; when its Test fails, chains close on it and stand on it for as long as Control Magic's Charmed lasts."],
  ["interrupting-strike", "A brief crackle of broken power on the caster the blow lands on, with a spark."],
  ["feedback-surge", "A brief violet ring breaking out across the Spellbreaker's 20 feet, and a crackle on every creature it reaches."],
  [SPELL_IMMUNITY_KEY, "A ward circle and a pane of light snapping up on the Spellbreaker, and a faint violet shell standing on it for as long as Spell Immunity lasts."],
  ...SPELLCHARGE_SCHOOLS.map(s => [spellstrikeKey(s), `A brief ${SCHOOL_WORD[s]} burst on the blow as Spellcharge of that school is spent into it.`]),
  ...SPELLCHARGE_SCHOOLS.map(s => [spellchargeGainKey(s), `A small ${SCHOOL_WORD[s]} rush into the Spellbreaker as a point of Spellcharge is gained.`]),
  [SPELLCHARGE_SPEND_KEY, "A small violet rush out of the Spellbreaker as Spellcharge is spent."],
  [SPELLCHARGE_LOST_KEY, "A small grey puff on the Spellbreaker as the Spellcharge above the cap bleeds away when Spell Immunity ends."]
]);

/* ------------------------------------------------------------------ */
/*  What each door writes                                               */
/* ------------------------------------------------------------------ */

const r = (triggers, door, marker, { states = [], bindings = [] } = {}) =>
  Object.freeze({ triggers: Object.freeze(triggers), door, marker, states: Object.freeze(states), bindings: Object.freeze(bindings) });

/**
 * **WHAT EACH ROW'S DOOR WRITES, BY ITS MARKER** (`animation-table.test.mjs`' `firesOf` reads the triggers, states and
 * bindings; `spellbreaker-feature-animations.test.mjs` holds each marker to the text of `module/` outside this table).
 */
export const SB_FEATURE_RECORDS = Object.freeze({
  [FEEDBACK_STRIKE_KEY]: r(["hit"], "feedbackStrike writes its key on the fired row, and attackRecords files it under firedBy", "animKey: FEEDBACK_STRIKE_KEY"),
  ...Object.fromEntries(SPELLCHARGE_SCHOOLS.map(s => [spellstrikeKey(s), r(["hit"], "spellstrike writes the school's key on each paid row", "animKey: spellstrikeKey(row.school)")])),
  [ARCANE_SIPHON_KEY]: r(["use"], "siphonPress records the caster on its card's siphoned record", "caster: caster?.uuid ?? null, reroute: rerouted"),
  [REROUTE_KEY]: r(["use"], "siphonPress records the reroute on its card's siphoned record", "reroute: rerouted"),
  transference: r(["use"], "useFeature files the Use's card under its key; a failed Test writes success: false", "noPicture(plan, [t(\"AZEROTH.Spellbreaker.Transfer.Failed\""),
  [CONTROL_MAGIC_KEY]: r(["use"], "charmFor marks the Charmed it lays with Control Magic's name", "[SB_CONTROL_STATE]: { source: CONTROL_MAGIC.feature }", { states: [SB_CONTROL_STATE], bindings: ["effect"] }),
  "interrupting-strike": r(["use"], "interruptStrike writes success: false on a miss", "noPicture(plan, [t(\"AZEROTH.Spellbreaker.Interrupt.Missed\""),
  "feedback-surge": r(["use"], "useFeature files the Use's card under its key", "surge: { by: actor.uuid }"),
  [SPELL_IMMUNITY_KEY]: r(["use"], "layImmunity names the feature on its carrier", "source: SPELL_IMMUNITY.feature", { states: [SB_IMMUNITY_STATE], bindings: ["effect"] }),
  ...Object.fromEntries(SPELLCHARGE_SCHOOLS.map(s => [spellchargeGainKey(s), r(["use"], "adjustSpellcharge carries the cue on the write that moves the points", "[SPELLCHARGE_CUE_OPTION]: cue")])),
  [SPELLCHARGE_SPEND_KEY]: r(["use"], "adjustSpellcharge carries the cue on the write that moves the points", "[SPELLCHARGE_CUE_OPTION]: cue"),
  [SPELLCHARGE_LOST_KEY]: r(["use"], "immunityEnded writes the trim with the lost cue", "spellchargeCue({ lost: now - clipped.value")
});

/* ------------------------------------------------------------------ */
/*  What has no row                                                     */
/* ------------------------------------------------------------------ */

/**
 * **WHAT HAS NO ROW, AND WHY**: 02's features that play nothing of their own, and every talent
 * `SB_TALENT_NO_ROW` names, so the census reads one table.
 */
export const SPELLBREAKER_NO_ROW = Object.freeze({
  spellstrike: "a key of its own for each school: a paid hit plays `spellstrike:<school>` in that school's colour, read off the card's `firedBy`",
  "extra-attack": "two attack rolls in one Attack, each playing its weapon's strike",
  ...SB_TALENT_NO_ROW
});
