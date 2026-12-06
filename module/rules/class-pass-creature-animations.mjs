/**
 * **THE CLASS ADJUSTMENT PASS'S CREATURE PICTURES** (the plan's phase 2 table, rows for the Warlock's
 * demons and the Shaman's totems; D-2222, D-2223, D-2226). Spread LAST into
 * `animation-table.mjs#FEATURE_ANIMATIONS`, after `class-pass-animations.mjs`. Pure data and pure record
 * builders, no Foundry imports. Every asset is a full Sequencer leaf key held against
 * `tools/animation/assets.json`, every row carries an effect step AND a sound step, and every loop plays
 * under the token (`below`), as a glow at the creature's feet.
 *
 * - **Bound Demon** (02's Warlock): a fel circle and a demonic summoning at the warlock as the Use is made,
 *   and fel and red flame where the demon's token stands up (the `rise` the card records, `noteRisen`).
 *   Warcraft III draws a demon's arrival in fel green, and its Doomguard is a red-skinned demon wreathed in
 *   that green fire, so the two colours stand together. **An Infernal placed into a started fight does not
 *   rise here**: its own Arrival plays its landing as it joins the fight (`dice/workflows.mjs#useFeature`).
 * - **A Doomguard that broke its binding** (`effects/doomguard-binding.mjs`): its carrier names the state
 *   (`NETHER_RETURN_SOURCE`, "Doomguard Unbound"), so the carrier's arrival plays one plain orange flare, a
 *   roar and a demonic curse on the demon, and fel flame over a faint orange fire stands at its feet while the
 *   carrier holds. The fight's end deletes the carrier and the reconciler ends the loop (D-729), with no code
 *   path of its own; its tokens then come off with a puff of fel smoke where it stood (`DOOMGUARD_RETURN_OPTION`).
 * - **The Totem feature** (02's Shaman): an earth casting at the shaman, and the ground cracking where each
 *   totem is driven in. **A totem that falls** - its minute over, or the shaman more than 60 feet from a
 *   Totem Mastery totem - plays a grey puff of dust and a dull thud where it stood, off the token's delete
 *   (`TOTEM_FALL_OPTION`, the collapse's pattern), because the token is gone before any client draws. A
 *   totem destroyed or released by hand falls the same way, read off its own token.
 * - **The Windfury Totem's aura** (14 section 13): pale wind lines stand at the feet of each ally the aura
 *   reaches, for as long as it holds them (the aura door's effect names the totem as its `source`).
 * - **The Felguard** (14 section 11): **Felstorm** a spinning fel axe flurry with a heavy swoosh, each
 *   blow its own attack's card; **Axe Toss** an axe thrown from the felguard to the caster it hinders.
 * - **The Infernal**: its **Arrival** door (`effects/infernal-arrival.mjs`, the card's key
 *   `ability:infernal-arrival`) now plays a fall of fire and stone - rock falling, then the ground cracking
 *   across 30 feet and a burst of fire in Immolation's colours, with a heavy landing - where it played a ground
 *   crack alone: 14 calls an infernal *a slab of burning rock*. Its card is posted as it lands, before the
 *   Reflex Tests. **Immolation** keeps its row (`ability:infernal-immolation`, a fel fire impact at each
 *   creature burned at its turn's start).
 */

import { cleanCorpse, corpseRecord } from "./animation-records.mjs";

const fx = (asset, options = {}) => Object.freeze({ kind: "effect", asset, ...options });
const snd = (asset, options = {}) => Object.freeze({ kind: "sound", asset, ...options });
const cue = (trigger, steps, { state = null } = {}) => Object.freeze({ trigger, steps: Object.freeze(steps), ...(state ? { state } : {}) });
/** A loop: what stands while the world holds the state it follows (D-729), `animation-table.mjs#loop`'s shape. */
const loop = (binding, layers, { state = null } = {}) => Object.freeze({ binding, layers: Object.freeze(layers), ...(state ? { state } : {}) });

/**
 * **A TOTEM THAT FALLS** is written on the Token delete operation (`documents/totems.mjs#fellTotem`) under
 * this key: who planted it and where each token stood, as `corpseRecord`'s centre, because the token is
 * gone by the time any client draws. Every client's `deleteToken` hook plays it (`animation/director.mjs`).
 */
export const TOTEM_FALL_OPTION = "azerothTotemFall";

/** The key a falling totem's cue is filed under, kept apart from the features by its colon. */
export const TOTEM_FALL_KEY = "totem:fall";

/** The state the Doomguard's broken binding names (`rules/bound.mjs#NETHER_RETURN_SOURCE` slugged). */
export const DOOMGUARD_UNBOUND_KEY = "doomguard-unbound";

/** The Windfury Totem's aura, filed under the totem's own name (`effects/auras.mjs` lays `source: totem.name`). */
export const WINDFURY_AURA_KEY = "windfury-totem";

/**
 * **A LOOSE DOOMGUARD GOING BACK TO THE NETHER** (`effects/doomguard-binding.mjs#returnToNether`): written on
 * the Token delete operation under this key, in a totem fall's shape (each body's centre), because the token is
 * gone before any client draws.
 */
export const DOOMGUARD_RETURN_OPTION = "azerothDoomguardReturn";

/** The key the Doomguard's return is filed under, kept apart from the features by its colon. */
export const DOOMGUARD_RETURN_KEY = "doomguard:return";

const idOf = value => (typeof value === "string" && /^[A-Za-z0-9]+$/.test(value) ? value : null);
const refOf = raw => {
  const tokenId = idOf(raw?.tokenId);
  return tokenId ? { sceneId: idOf(raw?.sceneId), tokenId } : null;
};

/**
 * The cue a totem's deletion carries: who planted it and each body's centre in canvas pixels
 * (`corpseRecord`'s input: the token's top-left `from`, its grid size and the scene's grid). Null with no body.
 *
 * @param {{by?: object|null, bodies?: object[]}} o
 * @returns {{by: object|null, bodies: object[]}|null}
 */
export function totemFallCue({ by = null, bodies = [] } = {}) {
  return cleanTotemFall({ by, bodies: (Array.isArray(bodies) ? bodies : []).map(b => corpseRecord(b ?? {})) });
}

/** A totem's fall as an operation carried it, cleaned, or null with no body. */
export function cleanTotemFall(raw) {
  const bodies = (Array.isArray(raw?.bodies) ? raw.bodies : []).map(cleanCorpse).filter(Boolean);
  if (!bodies.length) return null;
  return { by: refOf(raw?.by), bodies };
}

/**
 * One deleted token as a body `totemFallCue` reads: its scene, its top-left, its size in squares and the
 * scene's grid. Null where the token says too little.
 *
 * @param {object|null|undefined} token  the deleted TokenDocument
 */
export function bodyOfToken(token) {
  const grid = token?.parent?.grid ?? null;
  const size = grid?.size ?? 100;
  return token?.id ? {
    sceneId: token.parent?.id ?? null, tokenId: token.id, from: { x: token.x, y: token.y },
    width: token.width, height: token.height, sizeX: grid?.sizeX ?? size, sizeY: grid?.sizeY ?? size
  } : null;
}

/** One body's record, in `animation/records.mjs#featureRecord`'s shape, filed under `identifier`. */
function bodyRecord(cue, token, identifier) {
  const body = cue?.bodies.find(b => b.tokenId === (token?.id ?? null)) ?? null;
  if (!body) return [];
  return [{
    trigger: "use", kind: "feature", contentVisible: true, sceneId: body.sceneId ?? cue.by?.sceneId ?? null,
    identifier, casting: false, success: true, area: null, source: cue.by, targets: [],
    steps: [], risen: [], hold: null, corpse: body
  }];
}

/**
 * **THE PLAN RECORD FOR ONE FALLEN TOTEM**, in `animation/records.mjs#featureRecord`'s shape: the `deleteToken`
 * hook fires once a token with the operation's options, so the body whose token this is plays and every other
 * body is the other hook calls' business.
 *
 * **A TOTEM DESTROYED OR RELEASED BY HAND** falls the same way (the cleanup's review): a totem's token deleted
 * with no fall on the operation - a GM's delete, a release, a token taken off at a rest - is read off the token
 * itself where the caller says the token is a totem's (`totem`, the actor's bond), so every way a totem leaves
 * the board plays the one fall and none plays two.
 *
 * @param {object|null|undefined} token  the deleted TokenDocument (its `id`, and for a hand fall its place)
 * @param {object} [options]  the hook's operation options
 * @param {{totem?: boolean}} [o]  whether the token is a totem's
 * @returns {object[]}
 */
export function totemFallRecords(token, options = {}, { totem = false } = {}) {
  if (options?.[TOTEM_FALL_OPTION]) return bodyRecord(cleanTotemFall(options[TOTEM_FALL_OPTION]), token, TOTEM_FALL_KEY);
  if (!totem) return [];
  return bodyRecord(totemFallCue({ bodies: [bodyOfToken(token)].filter(Boolean) }), token, TOTEM_FALL_KEY);
}

/**
 * **THE PLAN RECORD FOR A LOOSE DOOMGUARD'S RETURN** (`DOOMGUARD_RETURN_OPTION`): the body whose token this is,
 * filed under `DOOMGUARD_RETURN_KEY`. Nothing where the operation carries no return.
 *
 * @param {object|null|undefined} token
 * @param {object} [options]
 * @returns {object[]}
 */
export function doomguardReturnRecords(token, options = {}) {
  return bodyRecord(cleanTotemFall(options?.[DOOMGUARD_RETURN_OPTION] ?? null), token, DOOMGUARD_RETURN_KEY);
}

/** The keys of the records this file's doors write that are no feature, spell or ability (`animation-table.test.mjs#VALID_KEYS`). */
export const CLASS_PASS_CREATURE_EVENT_KEYS = Object.freeze([TOTEM_FALL_KEY, DOOMGUARD_UNBOUND_KEY, DOOMGUARD_RETURN_KEY, WINDFURY_AURA_KEY]);

export const CLASS_PASS_CREATURE_ANIMATIONS = Object.freeze({
  // 02's Totem: an earth casting at the shaman as the Use is made, and the ground cracking under each totem
  // driven in (the card's `risen`, one per totem planted).
  totem: Object.freeze({
    cues: Object.freeze([
      cue("use", [
        fx("jb2a.cast_generic.earth.01.browngreen", { place: "source", scale: 0.8 }),
        snd("psfx.casting.earth.001", { volume: 0.6 })
      ]),
      cue("rise", [
        fx("jb2a.impact.ground_crack.orange.02", { place: "risen", scale: 0.9, filter: "EARTH", below: true }),
        snd("psfx.impacts.bludgeoning.v1", { volume: 0.5 })
      ])
    ])
  }),
  // A totem falling: a grey puff of dust and a dull thud where it stood.
  [TOTEM_FALL_KEY]: Object.freeze({
    cues: Object.freeze([cue("use", [
      fx("jb2a.smoke.puff.centered.grey", { place: "corpse", scale: 0.8, opacity: 0.8 }),
      snd("psfx.impacts.bludgeoning.v1", { volume: 0.35 })
    ])])
  }),
  // 02's Bound Demon: a fel circle and a demonic summoning at the warlock, then fel and red flame where the
  // demon stands up, with a burst of fire.
  "bound-demon": Object.freeze({
    cues: Object.freeze([
      cue("use", [
        fx("jb2a.magic_signs.circle.02.necromancy.intro.green", { place: "source", scale: 1.1, below: true }),
        snd("psfx.incantations.masculine.001.demonic.summon.003", { volume: 0.6 })
      ]),
      cue("rise", [
        fx("jb2a.flames.04.complete.orange", { place: "risen", scale: 0.9 }),
        fx("jb2a.explosion.01.orange", { place: "risen", scale: 0.8, filter: "FEL_O", delay: 150 }),
        snd("psfx.3rd-level-spells.fireball.v1.001.explosion", { volume: 0.45 })
      ])
    ])
  }),
  // The Doomguard that broke its binding: ONE hostile flare of plain orange fire and a deep roar, with a demonic
  // curse spoken over it, on the demon as the carrier arrives - never Bound Demon's own rise again (its
  // explosion and flame column played a moment before; the cleanup's review). Then fel flame at its feet for as
  // long as the carrier holds, over a faint plain orange flame, so the loose demon reads as hostile fire as well
  // as fel (the fight's end deletes it, D-729).
  [DOOMGUARD_UNBOUND_KEY]: Object.freeze({
    cues: Object.freeze([cue("effect", [
      fx("jb2a.impact.fire.01.orange", { place: "effect", scale: 1.1 }),
      snd("psfx.creature.dragons.roar.small", { volume: 0.7 }),
      snd("psfx.incantations.masculine.002.demonic.harm.004", { volume: 0.5, delay: 150 })
    ], { state: "netherReturn" })]),
    loops: Object.freeze([
      loop("effect", [
        fx("jb2a.flames.04.loop.orange", { place: "holder", scale: 1.1, below: true, opacity: 0.35 }),
        fx("jb2a.flames.04.loop.orange", { place: "holder", scale: 1.1, below: true, filter: "FEL_O", opacity: 0.6 })
      ], { state: "netherReturn" })
    ])
  }),
  // The loose Doomguard going back to the Nether: a short puff of fel smoke and a soft vanishing where it stood.
  [DOOMGUARD_RETURN_KEY]: Object.freeze({
    cues: Object.freeze([cue("use", [
      fx("jb2a.smoke.puff.centered.grey", { place: "corpse", scale: 1, filter: "DH_FEL_DARK", opacity: 0.85 }),
      snd("psfx.2nd-level-spells.misty-step.v1.outro.generic", { volume: 0.5 })
    ])])
  }),
  // The Windfury Totem's aura: pale wind lines at the feet of each ally it reaches, for as long as it holds them.
  // No arrival cue: the aura door re-judges each round (D-2199), and the planting already plays the Totem's.
  [WINDFURY_AURA_KEY]: Object.freeze({
    loops: Object.freeze([
      loop("effect", [fx("jb2a.wind_lines.01.01.white", { place: "holder", scale: 1, below: true, opacity: 0.45 })], { state: "aura" })
    ])
  }),
  // 14's Felguard's Felstorm: a spinning fel axe flurry at the felguard and a heavy swoosh; each blow is its
  // own Felaxe attack and plays its own strike.
  "ability:felstorm": Object.freeze({
    cues: Object.freeze([cue("use", [
      fx("jb2a.melee_generic.whirlwind.01.orange", { place: "source", scale: 1.5, filter: "FEL_O" }),
      snd("psfx.weapon-swooshes.heavy.v1.group01", { volume: 0.7 })
    ])])
  }),
  // 14's Felguard's Axe Toss: an axe thrown from the felguard to the caster, and a fel-touched blow where it lands.
  "ability:axe-toss": Object.freeze({
    cues: Object.freeze([cue("use", [
      fx("jb2a.dagger.throw.01.white", { place: "source>target", travel: "stretch", scale: 1.25 }),
      snd("psfx.weapon-swooshes.heavy.v1.group01", { volume: 0.5 }),
      fx("jb2a.impact.001.blue", { place: "target", scale: 0.6, filter: "FEL_B", waitFor: "travel", overlap: -250 }),
      snd("psfx.impacts.slashing.v1", { volume: 0.5, delay: 380 })
    ])])
  }),
  // 14's Infernal's Arrival, as its own door posts it: a fall of fire and stone - rock falling onto the spot, then
  // a quarter-second later the ground cracking across the 15 feet it strikes (30 feet across) and a burst of
  // fire, with a heavy landing. **Immolation's fire family** (`GREENGOLD`, `animation-table.mjs`'s
  // `ability:infernal-immolation` and Fel-Shod Ground), so the infernal reads as one creature from its landing
  // to its burning. Replaces the ground crack alone (`animation-table.mjs`).
  "ability:infernal-arrival": Object.freeze({
    cues: Object.freeze([cue("use", [
      fx("jb2a.falling_rocks.top.1x1.grey", { place: "source", scale: 1.5 }),
      fx("jb2a.impact.ground_crack.orange.02", { place: "source", sizeFt: 30, below: true, filter: "GREENGOLD", delay: 250 }),
      fx("jb2a.explosion.01.orange", { place: "source", scale: 1.2, filter: "GREENGOLD", delay: 250 }),
      snd("psfx.3rd-level-spells.fireball.v1.001.explosion", { volume: 0.5, delay: 250 }),
      snd("psfx.impacts.bludgeoning.v1", { volume: 0.6, delay: 250 })
    ])])
  })
});

/**
 * **WHAT EACH DOOR WRITES, BY CONTRACT** (`animation-table.test.mjs#firesOf` reads it): the triggers its records
 * carry, the states its laid effects name and the bindings it holds. `class-pass-creature-animations.test.mjs`
 * holds every door to its marker in `module/`.
 */
export const CLASS_PASS_CREATURE_RECORDS = Object.freeze({
  // `useFeature` posts the Totem card (`use`) and records each planted totem (`noteRisen`).
  totem: Object.freeze({ triggers: Object.freeze(["use", "rise"]), states: Object.freeze([]), bindings: Object.freeze([]) }),
  [TOTEM_FALL_KEY]: Object.freeze({ triggers: Object.freeze(["use"]), states: Object.freeze([]), bindings: Object.freeze([]) }),
  // `useFeature` posts the Bound Demon card and records a demon placed or turned loose beside the warlock.
  "bound-demon": Object.freeze({ triggers: Object.freeze(["use", "rise"]), states: Object.freeze([]), bindings: Object.freeze([]) }),
  [DOOMGUARD_UNBOUND_KEY]: Object.freeze({ triggers: Object.freeze(["effect"]), states: Object.freeze(["netherReturn"]), bindings: Object.freeze(["effect"]) }),
  // `effects/doomguard-binding.mjs#returnToNether` writes the return on the Token delete.
  [DOOMGUARD_RETURN_KEY]: Object.freeze({ triggers: Object.freeze(["use"]), states: Object.freeze([]), bindings: Object.freeze([]) }),
  [WINDFURY_AURA_KEY]: Object.freeze({ triggers: Object.freeze([]), states: Object.freeze(["aura"]), bindings: Object.freeze(["effect"]) }),
  "ability:felstorm": Object.freeze({ triggers: Object.freeze(["use"]), states: Object.freeze([]), bindings: Object.freeze([]) }),
  // The Spell Lock window's card (`effects/spell-lock-feedback.mjs#postSpellLockReaction`).
  "ability:axe-toss": Object.freeze({ triggers: Object.freeze(["use"]), states: Object.freeze([]), bindings: Object.freeze([]) }),
  "ability:infernal-arrival": Object.freeze({ triggers: Object.freeze(["use"]), states: Object.freeze([]), bindings: Object.freeze([]) })
});

/**
 * **WHAT PLAYS NOTHING, AND WHY** (the plan: *"A totem whose effect is gated out of a fight is quiet and says
 * why in its row's reason"*). Keyed by the totem's name as 02 prints it.
 */
export const CLASS_PASS_CREATURE_NO_ROW = Object.freeze({
  "Healing Stream": "Out of a fight it does nothing and plays nothing: its charge is offered on a card posted at each new round, and there are no rounds outside a fight. Inside one, the round's card and the block's Healing Stream play the healing burst.",
  "Mana Tide": "Out of a fight it does nothing and plays nothing: its Mana lands at the start of an ally's turn, and there are no turns outside a fight. Its planting plays the Totem feature's own cue."
});
