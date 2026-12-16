/**
 * WHO THE ROLLER IS ENGAGED WITH (06 §5): *You are Engaged with any enemy within
 * your reach*, and *ranged attacks and Casting Tests made while Engaged suffer a
 * Bane*. The law is pure - `rules/distance.mjs#countsAsEnemy`, `#threatReach`,
 * `#isEngaged` - and this reads the canvas for it.
 *
 * **One definition of an enemy, one reading of reach** (D-732's review). The
 * attack door, every casting door and a creature's casting ability ask here, and
 * the Opportunity Attack reads the same reach. Before, a Priest healing beside a
 * dead gnoll took the Bane, a caster beside a neutral merchant took it, and a
 * player casting beside an ambusher the GM had hidden had the Bane printed on
 * the card - which named the ambush.
 */

import { areaFor } from "../rules/areas.mjs";
// O-301: each target of a multi-target spell on its own 07 §2 number.
import { eachTargetDCs, judgesEachTarget, typedTargetDCs } from "../rules/casting.mjs";
import { countsAsAlly, countsAsEnemy, isEngaged, threatReach } from "../rules/distance.mjs";
import { feetApart, feetBetweenFootprints, feetToPoint, footprintOf } from "./footprints.mjs";
// Whom an area Use gathers (the B6 fix; the lead: *"Measure the area"*).
import { gathers, insideCircle } from "../rules/area-gather.mjs";
// THE ONE PREDICATE FOR WILLING (D-893; the lead: *"296 - ally means willing target"*), read
// by 07 §2's DC (`spellAimsAtTier`, O-296). `range.mjs` imports this module too; the cycle is
// safe because neither reads the other at load, only inside a call.
import { willingOf } from "./range.mjs";
// 07 §14's N'Zoth's Maw (*no creature can see, target or affect it*; VC-C3): a creature under the ground is in no
// gather, no *within N feet* and no enemy's reach.
import { unreachable } from "../effects/maw-shield.mjs";

/**
 * The reach an actor threatens with (06 §5): five feet, or ten with a **Reach**
 * weapon. **The Opportunity Attack and Engaged both read this** (D-732's review);
 * the Engaged check used to read equipped weapons alone, so a creature whose
 * block writes `Reach` threatened ten feet when somebody left and cast beside a
 * character ten feet off with no Bane.
 *
 * A character reads what it fights with, through **`AzerothActor#readyWeapons`,
 * the one accessor** (D-769, the review): in a shape the block's own rows,
 * whose traits carry the form's reach, and never a melded halberd. A creature
 * reads the traits on its own attack rows, which is where 14 writes `Reach` -
 * **and what a GM put in its hands as well** (the lead's N2, 2026-09-10): a
 * Kobold handed a halberd threatens ten feet. The longer of the two stands: a
 * thing with a reach weapon in hand does not lose the reach of its own tail.
 *
 * @param {Actor|null} actor
 */
export function reachOfActor(actor) {
  const ready = actor?.type === "character" && typeof actor.readyWeapons === "function"
    ? actor.readyWeapons()
    : (actor?.items ?? []).filter(i => i.type === "weapon" && i.system?.equipped);
  return threatReach({
    weapons: ready.map(i => i.system),
    rows: actor?.type === "npc" ? (actor.system?.attacks ?? []) : []
  });
}

/**
 * What the enemy rule needs to know about one token, as plain data - and
 * `rules/distance.test.mjs` holds every reading here, because a reading that
 * moves makes the pure rule right about the wrong facts:
 *
 * - `side` is the tracker's own `AzerothCombatant#side`, in the roller's fight
 *   only; inside a fight nothing else decides (D-732's second review).
 * - `defeated` is the combatant's `isDefeated`; `health` the actor's
 *   `system.health.value`, and null where the actor keeps none.
 * - `hidden` is the GM's `hidden` on the token, or D-717's Hide carried by
 *   core's `invisible` status on the actor: a player cannot see either.
 *
 * @param {Token} token
 * @param {Combatant|null} combatant  its combatant in the roller's fight, or null
 * @param {Combat|null} fight
 */
export function standingOf(token, combatant, fight) {
  const doc = token?.document ?? token ?? null;
  const actor = token?.actor ?? doc?.actor ?? null;
  const health = actor?.system?.health?.value;
  return {
    disposition: doc?.disposition ?? null,
    fight: combatant && fight ? fight.id : null,
    side: combatant?.side ?? null,
    defeated: combatant?.isDefeated === true,
    health: typeof health === "number" ? health : null,
    // Hidden by the GM, or Hidden by D-717's `invisible`: a player cannot see it.
    hidden: doc?.hidden === true || (doc?.hasStatusEffect?.("invisible") ?? actor?.statuses?.has?.("invisible")) === true
  };
}

/**
 * **WHAT THE ALLY RULE NEEDS TO KNOW ABOUT ONE CREATURE** (D-755):
 * `standingOf`'s reading, plus who it is and whether it belongs to the Party.
 * `rules/distance.mjs#countsAsAlly` is the law and `distance.test.mjs` holds
 * this reading off a stand-in board, as it holds the enemy rule's.
 *
 * - `token` may be absent: an aura's holder need not stand on the scene when
 *   the aura is measured from somebody else (Demonic Pact, from the demon), and
 *   an absent token is simply no disposition.
 * - `uuid` is the actor's own - a linked token's actor IS the world actor - and
 *   it is what `countsAsAlly` never lets reach itself.
 * - `party` is `AzerothActor#isParty` (D-658); `boundToParty` is the bond's
 *   owner being the Party, read off the world actors the way
 *   `AzerothCombatant#side` reads it (D-643), so the two cannot disagree.
 *
 * @param {{token?: Token|TokenDocument|null, actor?: Actor|null,
 *   combatant?: Combatant|null, fight?: Combat|null}} o
 */
export function allyStandingOf({ token = null, actor = null, combatant = null, fight = null } = {}) {
  const who = actor ?? token?.actor ?? token?.document?.actor ?? null;
  const bondOwner = who?.getFlag?.("azeroth-rpg", "bond")?.ownerUuid ?? null;
  const owner = bondOwner ? globalThis.game?.actors?.get?.(String(bondOwner).split(".").pop()) ?? null : null;
  return {
    ...standingOf(token ?? { actor: who }, combatant, fight),
    uuid: who?.uuid ?? null,
    party: who?.isParty === true,
    boundToParty: owner?.isParty === true
  };
}

/**
 * **THIS CREATURE'S COMBATANT IN A FIGHT**, by its token first and by its actor
 * only where no token names one: five unlinked Kobolds are five combatants of
 * one actor. The ONE reading (the final review of D-757): the aura door and the
 * area door each carried a copy, and the tick picked a caster's combatant by
 * actor alone.
 *
 * @param {Combat|null} fight
 * @param {Actor|null} actor
 * @param {Token|TokenDocument|null} [token]
 * @returns {Combatant|null}
 */
export function combatantIn(fight, actor, token = null) {
  if (!fight || !actor) return null;
  try {
    const doc = token?.document ?? token ?? null;
    return (doc ? fight.getCombatantsByToken?.(doc)?.[0] : null) ?? fight.getCombatantsByActor?.(actor)?.[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * **THE ENEMIES INSIDE ANYBODY'S REACH, AS DISTANCES**, from this actor's token
 * on the viewed scene: every token `countsAsEnemy` says is an enemy of the
 * roller, measured between the nearest spaces in three dimensions (D-732). The
 * roller's own footprint is laid out once.
 *
 * @param {Actor} actor
 * @returns {number[]} feet, one per enemy that could be measured
 */
export function enemyDistances(actor) {
  const board = globalThis.canvas;
  const mine = actor?.getActiveTokens?.(true)[0] ?? null;
  if (!mine || !board?.tokens) return [];
  const grid = mine.document?.parent?.grid ?? board.grid ?? null;
  const fight = actor.activeFight?.() ?? null;
  const combatantOf = token => {
    try {
      return fight?.getCombatantsByToken?.(token.document)?.[0] ?? null;
    } catch {
      return null;
    }
  };
  const roller = standingOf(mine, combatantOf(mine) ?? fight?.getCombatantsByActor?.(actor)?.[0] ?? null, fight);
  const gm = globalThis.game?.user?.isGM === true;
  const own = footprintOf(mine);
  const out = [];
  for (const token of board.tokens.placeables) {
    if (token === mine || !token.actor || unreachable(token.actor)) continue;
    if (!countsAsEnemy(roller, standingOf(token, combatantOf(token), fight), { gm })) continue;
    // A token that could not be measured is not counted.
    const feet = feetBetweenFootprints(own, footprintOf(token), grid);
    if (feet !== null) out.push(feet);
  }
  return out;
}

/**
 * **THE ENEMIES HOLDING THIS CREATURE WITH ANCHOR** (04's Anchor: *Enemies
 * Engaged with you cannot Disengage*; D-772): every enemy token on the viewed
 * scene that holds the talent and has this creature inside its own reach,
 * measured as `enemyDistances` measures - between the nearest spaces, in three
 * dimensions (D-732). Their names, sorted; none where nothing is placed.
 *
 * @param {Actor} actor  the would-be mover
 * @returns {string[]}
 */
export function anchoredBy(actor) {
  const board = globalThis.canvas;
  const mine = actor?.getActiveTokens?.(true)[0] ?? null;
  if (!mine || !board?.tokens) return [];
  const grid = mine.document?.parent?.grid ?? board.grid ?? null;
  const fight = actor.activeFight?.() ?? null;
  const combatantOf = token => {
    try {
      return fight?.getCombatantsByToken?.(token.document)?.[0] ?? null;
    } catch {
      return null;
    }
  };
  const roller = standingOf(mine, combatantOf(mine) ?? fight?.getCombatantsByActor?.(actor)?.[0] ?? null, fight);
  const gm = globalThis.game?.user?.isGM === true;
  const own = footprintOf(mine);
  const out = new Set();
  for (const token of board.tokens.placeables) {
    if (token === mine || !token.actor) continue;
    if (!((token.actor.talentRanks?.("Anchor") ?? 0) > 0)) continue;
    if (!countsAsEnemy(roller, standingOf(token, combatantOf(token), fight), { gm })) continue;
    const feet = feetBetweenFootprints(own, footprintOf(token), grid);
    if (feet !== null && feet <= reachOfActor(token.actor)) out.add(token.name ?? token.actor.name);
  }
  return [...out].sort();
}

/**
 * **WHETHER THIS ACTOR IS ENGAGED NOW**: an enemy inside its own reach.
 *
 * Every door that makes a ranged attack or a Casting Test asks it - the attack
 * door, `castWithDialog` (and through it a creature's Spells line),
 * `castItemSpell`, a casting feature's door, and a creature's casting ability in
 * `workflows.useAbility`; `rules/distance.test.mjs` finds every casting roll in
 * `module/` and fails on one that does not. Nothing on the scene is nothing
 * measured, and the dialog then offers the line as the table's call.
 *
 * @param {Actor} actor
 */
export function engagedNow(actor) {
  return isEngaged(enemyDistances(actor), reachOfActor(actor));
}

/**
 * **WHETHER A COMBATANT IS ENGAGED, IN ITS OWN FIGHT** (02's Focus: *a turn in which
 * you have neither moved nor been Engaged*; the Legacy branches' door 9, the B1
 * review). The turn's boundaries run on the active GM's client, which may be viewing
 * another scene than the fight's - and `engagedNow` reads the VIEWED board, so a
 * Ranger beside an enemy on an unviewed scene refilled as though alone. This reads
 * the fight itself: the combatant's own token DOCUMENT and every other combatant's on
 * the same scene, measured between the nearest spaces on that scene's own grid
 * (D-732, as `AzerothCombatant#opportunities` measures a departure), each judged an
 * enemy by the tracker's sides (`countsAsEnemy`). False where nothing can be measured.
 *
 * @param {Combatant|null} combatant
 * @returns {boolean}
 */
export function engagedInFight(combatant) {
  const fight = combatant?.combat ?? combatant?.parent ?? null;
  const mine = combatant?.token ?? null;
  const scene = mine?.parent ?? null;
  if (!fight || !mine || !scene?.grid || !combatant.actor) return false;
  const roller = standingOf(mine, combatant, fight);
  const gm = globalThis.game?.user?.isGM === true;
  const own = footprintOf(mine);
  const distances = [];
  for (const other of fight.combatants ?? []) {
    if (!other || other.id === combatant.id || !other.actor) continue;
    const theirs = other.token ?? null;
    if (!theirs || theirs.parent?.id !== scene.id) continue;
    if (!countsAsEnemy(roller, standingOf(theirs, other, fight), { gm })) continue;
    const feet = feetBetweenFootprints(own, footprintOf(theirs), scene.grid);
    if (feet !== null) distances.push(feet);
  }
  return isEngaged(distances, reachOfActor(combatant.actor));
}

/**
 * **THE CREATURES WITHIN SO MANY FEET OF A TOKEN, THAT STAND IN A RELATION TO AN
 * ACTOR** (D-774): every token on the viewed scene `rules/distance.mjs#countsAsAlly`
 * (or `#countsAsEnemy`) says is the actor's ally (or enemy), measured between the
 * nearest squares from the given token (D-732) - the actor's own for Hymn of
 * Hope's *every friendly target within 30 feet*, the healed creature's for
 * Cloudburst's *within 20 feet of its target*, the fallen creature's for Shadowy
 * Apparition's *every other enemy within 20 feet*. The actor counts as its own
 * ally (the lead's D-755 reading of *friendly*); `except` names the tokens to
 * leave out. Sorted by name, so a card a person reads never wobbles.
 *
 * **`creature` IS EVERY CREATURE STILL STANDING** (07's Stormfury: *Every creature within
 * 15 feet of it*; the B8a pass): an area Use's own reading (`rules/area-gather.mjs
 * #gathers`) - never a defeated creature or one at 0 Health, never a token hidden from a
 * reader who is no GM - the actor's own token among them where it stands inside.
 *
 * @param {Actor} actor  whose allies or enemies
 * @param {number} feet
 * @param {{from?: Token|null, who?: "ally"|"enemy"|"creature", except?: string[]}} [o]  `except` token ids
 * @returns {Array<{token: Token, actor: Actor, feet: number}>}
 */
export function creaturesWithin(actor, feet, { from = null, who = "ally", except = [] } = {}) {
  const board = globalThis.canvas;
  const origin = from ?? actor?.getActiveTokens?.(true)?.[0] ?? null;
  if (!origin || !board?.tokens || !(Number(feet) >= 0)) return [];
  const grid = origin.document?.parent?.grid ?? board.grid ?? null;
  const fight = actor?.activeFight?.() ?? null;
  const combatantOf = token => {
    try {
      return fight?.getCombatantsByToken?.(token.document)?.[0] ?? null;
    } catch {
      return null;
    }
  };
  const mine = actor?.getActiveTokens?.(true)?.[0] ?? null;
  const gm = globalThis.game?.user?.isGM === true;
  const self = allyStandingOf({ token: mine, actor, combatant: mine ? combatantOf(mine) : (fight?.getCombatantsByActor?.(actor)?.[0] ?? null), fight });
  const roller = standingOf(mine ?? { actor }, mine ? combatantOf(mine) : null, fight);
  const at = footprintOf(origin);
  const out = [];
  for (const token of board.tokens.placeables) {
    if (!token.actor || (except ?? []).includes(token.id) || (token !== mine && unreachable(token.actor))) continue;
    const theirs = combatantOf(token);
    // The actor's own token is never hidden from the actor (`creaturesInArea`'s rule).
    const counts = who === "enemy"
      ? countsAsEnemy(roller, standingOf(token, theirs, fight), { gm })
      : who === "creature"
        ? gathers("creature", { other: token === mine ? { ...standingOf(token, theirs, fight), hidden: false } : standingOf(token, theirs, fight), gm })
        : countsAsAlly(self, allyStandingOf({ token, combatant: theirs, fight }));
    if (!counts) continue;
    const d = token === origin ? 0 : feetBetweenFootprints(at, footprintOf(token), grid);
    if (d === null || d > Number(feet)) continue;
    out.push({ token, actor: token.actor, feet: d });
  }
  return out.sort((a, b) => String(a.token.name ?? "").localeCompare(String(b.token.name ?? "")) || String(a.token.id).localeCompare(String(b.token.id)));
}

/**
 * **THE CREATURES AN AREA USE GATHERS** (the B6 fix; the lead: *"Measure the area"*):
 * every token on the viewed scene inside the circle `rules/area-gather.mjs#gatherOf`
 * measured, that the circle's word names - an enemy by the tracker's sides or the
 * dispositions (`countsAsEnemy`), an ally by D-755's one reading (`countsAsAlly`, the
 * user their own ally), or any creature still standing - and never a defeated one or a
 * token hidden from a reader who is no GM (`gathers`). A circle about the user is
 * measured from the user's footprint between the nearest squares (D-732); one at a
 * point, from the point to each creature's nearest square. Sorted by name, then id, so
 * a card a person reads never wobbles.
 *
 * Null - nothing measured, which is not the same as nobody inside - where the user has
 * no token on this board for a circle about them, or a placed circle has no point.
 *
 * @param {Actor} actor  the user
 * @param {{who: string, origin: "self"|"point", feet: number}|null} plan
 * @param {{point?: {x: number, y: number}|null}} [o]
 * @returns {Array<{token: Token, actor: Actor, feet: number}>|null}
 */
export function creaturesInArea(actor, plan, { point = null } = {}) {
  const board = globalThis.canvas;
  if (!plan || !board?.tokens) return null;
  const mine = actor?.getActiveTokens?.(true)?.[0] ?? null;
  if (plan.origin === "self" && !mine) return null;
  if (plan.origin === "point" && !point) return null;
  const grid = mine?.document?.parent?.grid ?? board.grid ?? null;
  const fight = actor?.activeFight?.() ?? null;
  const combatantOf = token => {
    try {
      return fight?.getCombatantsByToken?.(token.document)?.[0] ?? null;
    } catch {
      return null;
    }
  };
  const gm = globalThis.game?.user?.isGM === true;
  const ownCombatant = mine ? combatantOf(mine) : (fight?.getCombatantsByActor?.(actor)?.[0] ?? null);
  const roller = standingOf(mine ?? { actor }, ownCombatant, fight);
  const holder = allyStandingOf({ token: mine, actor, combatant: ownCombatant, fight });
  const own = mine ? footprintOf(mine) : null;
  const out = [];
  for (const token of board.tokens.placeables) {
    if (!token.actor) continue;
    if (token !== mine && unreachable(token.actor)) continue;
    const theirs = combatantOf(token);
    // The user's own token is never hidden from the user.
    const other = token === mine ? { ...standingOf(token, theirs, fight), hidden: false } : standingOf(token, theirs, fight);
    if (!gathers(plan.who, { roller, other, holder, otherAlly: allyStandingOf({ token, combatant: theirs, fight }), gm })) continue;
    const feet = plan.origin === "self"
      ? (token === mine ? 0 : feetBetweenFootprints(own, footprintOf(token), grid))
      : feetToPoint(token, point);
    if (!insideCircle(feet, plan.feet)) continue;
    out.push({ token, actor: token.actor, feet });
  }
  return out.sort((a, b) => String(a.token.name ?? "").localeCompare(String(b.token.name ?? "")) || String(a.token.id).localeCompare(String(b.token.id)));
}

/**
 * Feet between two tokens on one scene, between the nearest squares (D-732), or
 * null where either is missing or they stand on different scenes.
 *
 * @param {Token|null} a
 * @param {Token|null} b
 */
export function feetBetweenTokens(a, b) {
  if (!a || !b) return null;
  if (a === b) return 0;
  if (a.document?.parent?.id !== b.document?.parent?.id) return null;
  return feetBetweenFootprints(footprintOf(a), footprintOf(b), a.document?.parent?.grid ?? globalThis.canvas?.grid ?? null);
}

/**
 * **A CREATURE'S TOKEN DOCUMENT ON A SCENE, READ OFF THE SCENE'S DATA** (the class talent audit's
 * final review): a synthetic actor's own token where it stands on that scene, else the first linked
 * token of the actor there, by id. Never the drawn canvas, so a GM viewing another scene judges a
 * distance as well as the player standing on it. Null where it has no token there.
 *
 * @param {Actor|null} actor
 * @param {Scene|null} scene
 * @returns {TokenDocument|null}
 */
export function tokenDocOn(actor, scene) {
  if (!actor || !scene) return null;
  if (actor.isToken) return actor.token?.parent?.id === scene.id ? actor.token : null;
  const docs = [...(actor.getDependentTokens?.({ scenes: scene, linked: true }) ?? [])].filter(d => d?.parent?.id === scene.id);
  return docs.sort((x, y) => String(x.id).localeCompare(String(y.id)))[0] ?? null;
}

/**
 * **FEET BETWEEN TWO CREATURES ON ONE SCENE**, off the scene's token documents
 * (`canvas/footprints.mjs#feetApart`, D-732's nearest spaces with elevation): on the scene given;
 * with none given, a synthetic actor's own scene, else the first of the viewed scene, the active
 * scene and every other scene by id on which BOTH stand. 0 for a creature and itself; null where
 * they share no scene, which a door judging a reach reads as a refusal (fail closed).
 *
 * @param {Actor|null} a
 * @param {Actor|null} b
 * @param {Scene|null} [scene]
 * @returns {number|null}
 */
export function feetBetweenActors(a, b, scene = null) {
  if (!a || !b) return null;
  if (a === b || (a.uuid && a.uuid === b.uuid)) return 0;
  const synthetic = (a.isToken ? a.token?.parent : null) ?? (b.isToken ? b.token?.parent : null) ?? null;
  const scenes = scene ? [scene] : synthetic ? [synthetic] : [
    globalThis.canvas?.scene ?? null, globalThis.game?.scenes?.active ?? null,
    ...[...(globalThis.game?.scenes ?? [])].sort((x, y) => String(x.id).localeCompare(String(y.id)))
  ];
  for (const on of scenes) {
    const first = tokenDocOn(a, on);
    const second = first ? tokenDocOn(b, on) : null;
    if (first && second) return feetApart(first, second);
  }
  return null;
}

/**
 * **WHETHER ONE CREATURE COUNTS AS ANOTHER'S ALLY, NOW** (D-777): the ONE ally
 * rule (`rules/distance.mjs#countsAsAlly`, D-755) over the standings
 * `creaturesWithin` builds, for a door that holds both actors and measures no
 * distance - 04's Living Seed's *a friendly target* at the healing door. The
 * holder is their own ally; in the owner's fight the tracker's side decides, and
 * outside one the Party.
 *
 * @param {Actor|null} owner
 * @param {Actor|null} other
 * @returns {boolean}
 */
export function allyOf(owner, other) {
  if (!owner || !other) return false;
  const fight = owner.activeFight?.() ?? null;
  const tokenOf = a => a?.getActiveTokens?.(true)?.[0] ?? null;
  const mine = tokenOf(owner);
  const theirs = tokenOf(other);
  return countsAsAlly(
    allyStandingOf({ token: mine, actor: owner, combatant: combatantIn(fight, owner, mine), fight }),
    allyStandingOf({ token: theirs, actor: other, combatant: combatantIn(fight, other, theirs), fight })
  );
}

/**
 * **WHETHER A SPELL'S CASTING TEST IS 07 §2's TIER NUMBER** (D-892): *Aimed at one creature -
 * That creature's Defense; Aimed at an area, at an ally, or at nothing - 10 + 2 per tier of the
 * spell.* True for a spell whose Target line names an area, or whose first target is WILLING
 * (O-296; the lead: *"296 - ally means willing target"*): `range.mjs#willingOf`, the one
 * predicate the range door reads for *willing* (D-893) - the caster, D-755's ally (the sides in a
 * fight the two share, the Party outside one), a NEUTRAL creature in a fight or out of one (the
 * lead: *"300 - neutral can be willing"*, D-900, so a NEUTRAL target gives 10 + 2 a tier, never
 * its Defense), and outside a shared fight a token on the caster's own side of the board. False
 * for anything that is not a spell, and for a spell aimed
 * at a creature that is not willing. The number itself is `rules/casting.mjs#spellCastingDC`'s.
 * Asked by the roll dialog and by `castSpell`'s fallback.
 *
 * @param {Actor} actor
 * @param {Item|null} spell
 * @param {{tokenId?: string|null, sceneId?: string|null, actorId?: string|null}|null} target  a `targetSnapshots` row
 * @returns {boolean}
 */
export function spellAimsAtTier(actor, spell, target) {
  if (spell?.type !== "spell") return false;
  if (areaFor(spell.system?.target ?? "")) return true;
  if (!target) return false;
  const doc = target.tokenId ? (globalThis.game?.scenes?.get?.(target.sceneId ?? "")?.tokens?.get?.(target.tokenId) ?? null) : null;
  const other = doc?.actor ?? (target.actorId ? globalThis.game?.actors?.get?.(target.actorId) ?? null : null);
  if (!other) return false;
  if (other === actor || (other.uuid && other.uuid === actor?.uuid)) return true;
  return willingOf(actor, other, { otherToken: doc });
}

/**
 * **EACH TARGET'S 07 §2 NUMBER, OR NULL WHERE ONE NUMBER SERVES** (O-301; the lead: *"o301 - each
 * target needs to be rolled against it's defense or make it's own resilence test if relevant."*):
 * for a spell aimed at two or more creatures that is not an area and names no DC of its own, each
 * target's `{dc, willing, name, key}` in the order handed in - its Defense where it is unwilling,
 * 10 + 2 a tier where it is willing (`spellAimsAtTier`, the one willing reading) - read by the roll
 * dialog and by `castSpell` alike (`rules/casting.mjs#judgesEachTarget`, `#eachTargetDCs`).
 *
 * @param {Actor} actor
 * @param {Item|null} spell
 * @param {object[]} targets  `targetSnapshots` rows
 * **AND WHAT WAS TYPED IN EACH TARGET'S FIELD** (O-307; the lead: *"307 - one field per
 * target"*): `typed` is the dialog's fields by target key, laid over each row's own number by
 * `rules/casting.mjs#typedTargetDCs` - a field cleared keeps the default, one target's number
 * reaches no other.
 *
 * @param {{given?: number|null, stated?: number|null, typed?: Record<string, unknown>|null}} [o]  a DC
 *   handed in, the entry's own, and the per-target fields
 * @returns {Array<{dc: number, default: number, typed: boolean, willing: boolean, name: string, key: string}>|null}
 */
export function eachTargetFor(actor, spell, targets = [], { given = null, stated = null, typed = null } = {}) {
  if (spell?.type !== "spell") return null;
  const list = (targets ?? []).filter(Boolean);
  if (!judgesEachTarget({ area: Boolean(areaFor(spell.system?.target ?? "")), given, stated, count: list.length })) return null;
  const rows = eachTargetDCs({ tier: spell.system?.tier ?? 1, targets: list.map(t => ({ willing: spellAimsAtTier(actor, spell, t), defense: t?.defense ?? null })) });
  return typedTargetDCs(rows.map((r, i) => ({ ...r, name: list[i]?.name ?? "", key: targetKey(list[i]) })), typed);
}

/** One target snapshot's identity: its scene, token and actor, as the card records it. */
export function targetKey(t) {
  return `${t?.sceneId ?? ""}.${t?.tokenId ?? ""}.${t?.actorId ?? ""}`;
}
