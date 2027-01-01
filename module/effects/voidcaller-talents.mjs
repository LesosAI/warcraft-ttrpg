/**
 * **THE VOIDCALLER'S THIRTY-SIX TALENTS, AS DOORS** (04-TALENTS' Terror, Madness and The Thing Beneath; the
 * three-classes plan, agent VC-B). The law is `rules/voidcaller-talents.mjs`; this module is the ONE writer for:
 *
 * - **A talent's Use** (`judgeVcTalentUse`, `landVcTalentUse`), seamed from slice VC-A's `judgeVoidcallerUse` and
 *   `landVoidcallerUse`: judged whole before anything is paid (D-768), the card's own Resist the creature's Test.
 * - **Dread Gaze under its talents** (`judgeDreadGaze`): Spreading Gaze's creatures, Never Out of Sight's 60 feet,
 *   Lasting Terror's rounds and repeated Test (the card's own inflict, `plan.sys`), Headlong Flight's flight.
 * - **What a failed Test lands** (`vcTalentsAfterResist`, from `dice/chat.mjs#rollResists`): every talent card's and
 *   prompt's failure, and three passives over ANY Test against a Voidcaller's spell or feature - Voices Feed's Murmur,
 *   Lost Thread's offer and Frozen in Terror's Slowed or Stunned.
 * - **A turn's start and end** (`vcTalentsTurnStart`, `vcTalentsTurnEnd`): Creeping Horror, What It Sees in You,
 *   Headlong Flight's and Rout's flight, Pulled Under's return, Eyes in the Walls' sight.
 * - **Mouths in the Ground's area** (`placeMouths`): a placed Region whose tick bites and whose ground the GM lays.
 * - **Marked by Dread's end on harm** (`markedHarmed`, from the one damage door).
 * - **A hit** (`vcTalentsOnHit`): Grudge's Test and the Form of N'Zoth's answer. **A death** (`blindPanicOnDeath`).
 * - **The cards' presses** (`vcTalentPress`): Lost Thread, Spill Over, Swallow the Spell.
 *
 * Every write on a creature this client does not own goes through `VC_TALENTS_QUERY`, `gmAbsentFor` asked first.
 */

import {
  A_FRIENDS_VOICE, BEDLAM, BLIND_PANIC, CREEPING_HORROR, DEEP_PULL, EYES_IN_THE_WALLS, EYE_OF_CTHUN, FORM_OF_NZOTH,
  FROZEN_IN_TERROR, GRASPING_DARK, GRUDGE, HEADLONG_FLIGHT, HELD_BELOW, INNER_VOICE, LASTING_TERROR, LOST_THREAD,
  LOST_TO_THE_VOICES, MARKED_BY_DREAD, MOUTHS_IN_THE_GROUND, MOUTH_BELOW, NEVER_OUT_OF_SIGHT, OLD_GODS_TRICKS,
  PULLED_UNDER, ROUT, SEED_OF_MADNESS, SPILL_OVER, SWALLOW_THE_SPELL, TERROR_INCARNATE, THE_SLEEPER_STIRS,
  TREMBLING_HANDS, TURNED_BLADE, VC_BAR_FLAG, VC_TALENTS, VC_TALENT_PURPOSE, VOICES_FEED, WHAT_IT_SEES_IN_YOU,
  blindPanicFeet, creepingDamage, eyesAfterOpening, frozenOutcome, gazeShape, graspPull, hearEverything,
  heldBelowDamage, lastingRounds, markedEndsOnHarm, mouthBelowChoices, mouthsGround, mouthsTick, nzothDamage,
  pulledUnderDamage, routFeet, sleeperDamage, spillDamage, swallowDC, vcRankOfItems, voicesFeedGain, whatItSeesAsks
} from "../rules/voidcaller-talents.mjs";
// *that can see you*, *that could see it*, *a radius you can see* (agent VC-B2, O-914): the one board reading.
import { seesPoint, seesToken } from "../canvas/sight-line.mjs";
import { VC_PURPOSES, hasNoMind } from "../rules/voidcaller-features.mjs";
import { MURMUR, brimmingDC } from "../rules/murmur.mjs";
import { HALF_ONLY_FLAG } from "../rules/voidcaller-spells.mjs";
import { LAID_BY_FLAG } from "../rules/talent-gates.mjs";
import { AZEROTH } from "../config.mjs";

const SCOPE = "azeroth-rpg";
const t = (key, data = {}) => game.i18n.format(key, data);
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
const conditionName = id => game.i18n.localize(AZEROTH.conditions?.[id] ?? String(id ?? ""));
const values = c => (c ? (Array.isArray(c) ? c : (c.contents ?? [...c])) : []);

/** The query every write on a creature this client does not own goes through. */
export const VC_TALENTS_QUERY = "azeroth-rpg.voidcallerTalents";
/** The flags a talent's carrier may hold, and nothing else (judged again on the GM's client). */
const LAID_FLAGS = Object.freeze([HALF_ONLY_FLAG, VC_BAR_FLAG, HEADLONG_FLIGHT.flag, ROUT.flag, MARKED_BY_DREAD.flag,
  SEED_OF_MADNESS.flag, GRUDGE.flag, PULLED_UNDER.flag]);
/** The spans a carrier may be laid for, by name, worked out on the client that writes it. */
const SPANS = Object.freeze(["endOfTurn", "endOfNextTurn", "minute", "hours", "none"]);

/** Refuse in words and answer null (D-768: nothing is spent). */
function refuse(key, data = {}) {
  ui.notifications?.warn(t(key, data));
  return null;
}

const rankOf = (actor, tal) => vcRankOfItems(actor?.items ?? [], tal);
const spellDC = a => a?.system?.spellDC ?? a?.system?.spells?.dc ?? null;
const murmurOf = a => (a?.poolSnapshot?.() ?? []).find(p => p.kind === "momentum" && p.name === MURMUR)?.value ?? 0;
const manaOf = a => (a?.poolSnapshot?.() ?? []).find(p => p.kind === "power" && p.name === "mana")?.value ?? 0;
const chaOf = a => Math.trunc(Number(a?.system?.abilities?.cha?.mod)) || 0;
const tierOf = a => Math.max(1, Math.trunc(Number(a?.system?.tier)) || 1);

/** The actor a uuid names, quietly, or null. */
function actorAt(uuid) {
  if (typeof uuid !== "string" || !uuid) return null;
  try {
    const doc = fromUuidSync(uuid);
    return doc?.documentName === "Actor" ? doc : doc?.actor ?? null;
  } catch {
    return null;
  }
}

/** The creature's combatant in its started fight, or null. */
function combatantOf(actor) {
  const fight = actor?.activeFight?.() ?? null;
  return fight?.started ? (fight.getCombatantsByActor?.(actor)?.[0] ?? null) : null;
}

/** The token the actor acts from on the viewed board, or null. */
function boardToken(actor) {
  const token = actor?.getActiveTokens?.(true)?.[0] ?? null;
  return token && token.document?.parent?.id === globalThis.canvas?.scene?.id ? token : null;
}

/** Whether a creature is Frightened by the Voidcaller (`laidBy` on the condition's own effect). */
export function frightenedOf(actor, byUuid) {
  return [...(actor?.effects ?? [])].some(e => e.disabled !== true && [...(e.statuses ?? [])].includes("frightened")
    && (e.flags?.[SCOPE]?.[LAID_BY_FLAG] ?? []).includes(byUuid));
}

/** Whether the actor holds the Voidcaller class. */
function isVoidcaller(actor) {
  return actor?.type === "character" && (actor.items ?? []).some?.(i => i.type === "class" && i.system?.identifier === "voidcaller");
}

/** Every Voidcaller standing on the viewed board, once each. */
function voidcallersOnBoard() {
  const seen = new Map();
  for (const token of globalThis.canvas?.tokens?.placeables ?? []) {
    const a = token.actor;
    if (a && isVoidcaller(a) && !seen.has(a.uuid)) seen.set(a.uuid, { actor: a, token });
  }
  return [...seen.values()];
}

/** Lay a carrier on a creature: on this client where it owns it, else on the active GM's (`VC_TALENTS_QUERY`). */
async function layOn(victim, { name, img = "icons/svg/daze.svg", description = "", span = "none", flags = {}, by = null }) {
  if (!victim) return false;
  const payload = { name, img, description, span, flags, by: by?.uuid ?? null };
  if (victim.isOwner) return layHere(victim, payload);
  const { gmAbsentFor } = await import("../rules/gm-writes.mjs");
  if (gmAbsentFor({ owned: false, isGM: game.user?.isGM === true, gmActive: Boolean(game.users?.activeGM) })) {
    ui.notifications?.warn(t("AZEROTH.VcTalent.NoGM", { name: victim.name }));
    return false;
  }
  try {
    const answer = await game.users.activeGM.query(VC_TALENTS_QUERY, { kind: "lay", victim: victim.uuid, ...payload }, { timeout: 10000 });
    return answer?.ok === true;
  } catch (err) {
    console.warn("azeroth-rpg | a Voidcaller talent's carrier", err);
    return false;
  }
}

/** The span a carrier names, worked out for the creature it is laid on. */
async function spanFor(victim, span) {
  const d = await import("./durations.mjs");
  if (span === "endOfTurn") return d.untilEndOfTurn(victim) ?? {};
  if (span === "endOfNextTurn") return d.untilEndOfNextTurnOrRound(victim) ?? {};
  if (span === "minute") return d.minuteSpan(victim) ?? {};
  if (span === "hours") return d.minuteSpan(victim, SEED_OF_MADNESS.hours * 60) ?? {};
  return {};
}

/** The carrier written, on a client that owns the creature. Only `LAID_FLAGS` are written. */
async function layHere(victim, { name, img, description, span, flags, by }) {
  const kept = Object.fromEntries(Object.entries(flags ?? {}).filter(([k]) => LAID_FLAGS.includes(k)));
  if (!Object.keys(kept).length || !SPANS.includes(span)) return false;
  const prior = [...(victim.effects ?? [])].filter(e => Object.keys(kept).some(k => e.flags?.[SCOPE]?.[k]?.by === by && by)).map(e => e.id);
  if (prior.length) await victim.deleteEmbeddedDocuments("ActiveEffect", prior);
  await victim.createEmbeddedDocuments("ActiveEffect", [{
    name: String(name ?? ""), img, origin: by ?? undefined, description: String(description ?? ""), ...(await spanFor(victim, span)),
    showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON?.ALWAYS ?? 2, flags: { [SCOPE]: kept }
  }]);
  return true;
}

/**
 * **THE GM'S SIDE** (`VC_TALENTS_QUERY`): a carrier judged again - the creature named, only a talent's own flags, a
 * known span, and the Voidcaller named as its source holding the talent the flag belongs to.
 */
export async function vcTalentsQueryHandler(data = {}) {
  // Mouths in the Ground's earlier area taken off (*You hold one such area at a time*), judged again: a Region of
  // that talent whose caster is the Voidcaller named (agent VC-B2, O-912).
  if (data?.kind === "deleteMouths") {
    const owner = actorAt(data.by);
    const region = game.scenes?.get(data.sceneId)?.regions?.get(data.regionId) ?? null;
    if (!region) return { ok: true };
    if (!owner || !isVoidcaller(owner) || !isMouthsOf(region, owner)) return { ok: false };
    await region.delete();
    return { ok: true };
  }
  const victim = actorAt(data?.victim);
  const by = actorAt(data?.by);
  if (!victim || !by || !isVoidcaller(by)) return { ok: false };
  // Mouth Below's end, judged again: a condition the creature has, never Diseased or Fatigued, by a holder of the talent.
  if (data.kind === "end") {
    if (!(rankOf(by, MOUTH_BELOW) > 0) || MOUTH_BELOW.never.includes(data.condition) || !victim.statuses?.has?.(data.condition)) return { ok: false };
    await victim.toggleStatusEffect(data.condition, { active: false });
    return { ok: true };
  }
  // Bedlam's *cannot take Reactions*, judged again: written on the Frightened the Voidcaller laid, by a holder of Bedlam.
  if (data.kind === "bar") {
    if (!(rankOf(by, BEDLAM) > 0)) return { ok: false };
    return { ok: await barHere(victim, by.uuid, BEDLAM.name) };
  }
  if (data.kind !== "lay") return { ok: false };
  return { ok: await layHere(victim, data) };
}

/** The Frightened a Voidcaller laid on a creature (its `laidBy` names them), or null. */
function fearLaidBy(victim, byUuid) {
  return [...(victim?.effects ?? [])].find(e => e.disabled !== true && [...(e.statuses ?? [])].includes("frightened")
    && (e.flags?.[SCOPE]?.[LAID_BY_FLAG] ?? []).includes(byUuid)) ?? null;
}

/** A Reaction bar written on that Frightened, so it ends with it (`vcBarred`'s `onFear`). */
async function barHere(victim, byUuid, source) {
  const fear = fearLaidBy(victim, byUuid);
  if (!fear) return false;
  const held = fear.flags?.[SCOPE]?.[VC_BAR_FLAG] ?? {};
  await fear.update({ [`flags.${SCOPE}.${VC_BAR_FLAG}`]: { ...held, reaction: true, onFear: true, source: held.source ?? source } });
  return true;
}

/** Bedlam's bar: here where this client owns the creature, else on the active GM's (`VC_TALENTS_QUERY`). */
async function barOnFear(victim, by, source) {
  if (victim.isOwner) return barHere(victim, by.uuid, source);
  if (!game.users?.activeGM) return false;
  try {
    const answer = await game.users.activeGM.query(VC_TALENTS_QUERY, { kind: "bar", victim: victim.uuid, by: by.uuid }, { timeout: 10000 });
    return answer?.ok === true;
  } catch (err) {
    console.warn("azeroth-rpg | Bedlam's bar", err);
    return false;
  }
}

/** End one condition on a creature: here where this client owns it, else on the active GM's (`VC_TALENTS_QUERY`). */
async function endOn(victim, condition, by) {
  if (victim.isOwner) {
    await victim.toggleStatusEffect(condition, { active: false });
    return true;
  }
  if (!game.users?.activeGM) return false;
  try {
    const answer = await game.users.activeGM.query(VC_TALENTS_QUERY, { kind: "end", victim: victim.uuid, by: by.uuid, condition }, { timeout: 10000 });
    return answer?.ok === true;
  } catch (err) {
    console.warn("azeroth-rpg | Mouth Below's end", err);
    return false;
  }
}

/** A whispered card with one or two buttons for the Voidcaller's owner (`data-reaction-owner`). */
async function offerCard(by, { title, text, buttons = [], flags = {} }) {
  const owners = game.users.filter(u => u.isGM || by.testUserPermission(u, "OWNER")).map(u => u.id);
  const presses = buttons.map(b => `<button type="button" data-action="voidcallerCard" data-vc-press="${esc(b.press)}">${esc(b.label)}</button>`).join("");
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: by }), whisper: owners,
    content: `<div class="azeroth azeroth-card" data-message-kind="vcOffer"><div class="azeroth-card-body"><p class="azeroth-card-line azeroth-fired"><span>${esc(title)}</span></p>`
      + `<p class="azeroth-card-text">${esc(text)}</p><div class="azeroth-card-actions" data-reaction-owner="${esc(by.uuid)}">${presses}</div></div></div>`,
    flags: { [SCOPE]: { kind: "vcTalentOffer", vcTalent: { by: by.uuid, ...flags } } }
  });
}

/** A talent's own Test, posted for the creature that makes it (the one prompt door). */
async function promptTest(victim, by, { kind, resilience = "spirit", title, text, extra = {} }) {
  const { postPrompt } = await import("./prompts.mjs");
  return postPrompt(victim, {
    purpose: VC_TALENT_PURPOSE, title, text, testLabel: t("AZEROTH.VcTalent.Test", { resilience: game.i18n.localize(AZEROTH.resiliences?.[resilience] ?? resilience) }),
    dc: spellDC(by), resilience, flags: { vc: { kind, by: by.uuid, ...extra } }
  });
}

/** Shadow damage a talent deals, through the one door for damage that is no attack. */
async function shadowDamage(victim, by, amount, talentName) {
  if (!(amount > 0)) return [];
  const { strikeFromArea } = await import("./area-strikes.mjs");
  return strikeFromArea({ actor: victim, caster: by, spell: { name: talentName, school: "shadow", feature: true, isSpell: false, takesSpellpower: false },
    damage: { rating: amount, school: "shadow" } });
}

/* ------------------------------------------------------------------ */
/*  Dread Gaze under its talents                                        */
/* ------------------------------------------------------------------ */

/** The `vc` patches the talents lay on a feature, at their ranks. */
async function vcPatches(actor, feature) {
  const { patchRowsOf } = await import("../rules/class-talents.mjs");
  return patchRowsOf(actor?.patchSources?.() ?? [], feature).map(r => ({ vc: r.patch?.vc ?? {}, rank: r.rank, talent: r.talent }));
}

/**
 * **DREAD GAZE, JUDGED** (02 §7 and 04's Terror): one creature with a mind within 30 feet, or 1 more a rank of
 * Spreading Gaze and 60 feet at Never Out of Sight's rank 2. Lasting Terror's rounds and its repeated Spirit Test ride
 * the card's own inflict (`plan.sys`), and Headlong Flight's flight rides the card's record.
 */
export async function judgeDreadGaze({ actor, item, list = [] } = {}) {
  const name = item?.name ?? "";
  let more = 0, reach = null, flight = false, lasting = 0;
  for (const p of await vcPatches(actor, "Dread Gaze")) {
    if (p.vc.more) more += Number(p.vc.more) * p.rank;
    if (p.vc.reach && p.rank >= (Number(p.vc.reach.atRank) || 1)) reach = Number(p.vc.reach.feet) || NEVER_OUT_OF_SIGHT.reach;
    if (p.vc.flight && p.talent?.identifier === HEADLONG_FLIGHT.identifier) flight = true;
    if (p.vc.lasting) lasting = lastingRounds(p.rank);
  }
  const shape = gazeShape({ more, reach });
  const { targetActorOf } = await import("../dice/annotate.mjs");
  const { feetBetweenTokens } = await import("../canvas/engaged.mjs");
  const own = boardToken(actor);
  const named = list.map(x => ({ x, actor: targetActorOf(x), token: canvas?.tokens?.get?.(x?.tokenId) ?? null })).filter(r => r.actor);
  if (!named.length || named.length > shape.max) return refuse(shape.max > 1 ? "AZEROTH.VcTalent.Refuse.upTo" : "AZEROTH.Voidcaller.Refuse.oneTarget", { name, n: shape.max });
  if (named.some(r => r.actor.uuid === actor.uuid)) return refuse("AZEROTH.Voidcaller.Refuse.self", { name });
  for (const r of named) {
    if (hasNoMind(r.actor.system)) return refuse("AZEROTH.Voidcaller.Refuse.mindless", { name, target: r.actor.name });
    const feet = own && r.token ? feetBetweenTokens(own, r.token) : null;
    if (feet !== null && feet > shape.feet) return refuse("AZEROTH.Voidcaller.Refuse.far", { name, feet: shape.feet });
    // *One creature you can see* (02 §7; FIX-2 m3): the board's sight line, judged before anything is paid.
    if (own && r.token && !seesToken(own, r.token)) return refuse("AZEROTH.Voidcaller.Refuse.cannotSee", { name, target: r.token.name ?? r.actor.name });
  }
  const plan = { key: "gaze", cardFlags: { vc: { key: "gaze", by: actor.uuid, flight, lasting } } };
  if (lasting > 0) {
    plan.sys = { inflicts: [{ condition: "frightened", value: null, until: "targetTurnEnd", onFail: true, moreRounds: lasting,
      escape: { on: "turnEnd", resilience: LASTING_TERROR.resilience, dc: "spellDc", banes: 0 } }] };
  }
  return plan;
}

/** Hear Everything at the Voidcaller's rank: questions asked and uses on one creature between Long Rests. */
export function hearEverythingFor(actor) {
  return hearEverything(rankOf(actor, VC_TALENTS["hear-everything"]));
}

/** Chorus at rank 2: whether this round's free Voices Turn is still to take (the round's record, never written here). */
export function chorusFree(actor) {
  if (rankOf(actor, VC_TALENTS.chorus) < VC_TALENTS.chorus.freeRank) return false;
  const mine = combatantOf(actor);
  if (!mine) return false;
  const rec = mine.getFlag?.(SCOPE, "round") ?? {};
  const once = rec.number === mine.combat?.round ? (rec.once ?? []) : [];
  return !once.includes("chorus:free-action");
}

/* ------------------------------------------------------------------ */
/*  A talent's Use, judged and landed                                   */
/* ------------------------------------------------------------------ */

/**
 * **WHAT A VOIDCALLER TALENT'S USE NEEDS, ASKED BEFORE ANYTHING IS PAID** (D-768's order). Null refuses in words.
 *
 * @param {{actor: Actor, item: Item, onUse?: object, rank?: number, list?: Array}} o
 * @returns {Promise<object|null>}
 */
export async function judgeVcTalentUse({ actor, item, onUse = {}, rank = 1, list = [] } = {}) {
  const id = onUse?.vc?.talent ?? "";
  const tal = VC_TALENTS[id] ?? null;
  const name = item?.name ?? tal?.name ?? "";
  if (!tal) return refuse("AZEROTH.Voidcaller.Refuse.unknown", { name });
  const r = Math.max(1, Math.trunc(Number(rank)) || rankOf(actor, tal) || 1);
  const { targetActorOf } = await import("../dice/annotate.mjs");
  const { feetBetweenTokens, creaturesWithin } = await import("../canvas/engaged.mjs");
  const { targetSnapshots } = await import("../applications/roll-dialog.mjs");
  const own = boardToken(actor);
  const named = list.map(x => ({ x, actor: targetActorOf(x), token: canvas?.tokens?.get?.(x?.tokenId) ?? null })).filter(row => row.actor);
  const feetTo = row => (own && row.token ? feetBetweenTokens(own, row.token) : null);
  const card = extra => ({ vc: { key: "talent", talent: id, by: actor.uuid, rank: r, ...extra } });
  const plan = (extra = {}, more = {}) => ({ key: "talent", talent: id, rank: r, cardFlags: card(extra), ...more });
  /** One creature with a mind, within `feet`. */
  const one = (feet, { mind = true, self = false } = {}) => {
    if (named.length !== 1) return refuse("AZEROTH.Voidcaller.Refuse.oneTarget", { name });
    const row = named[0];
    if (!self && row.actor.uuid === actor.uuid) return refuse("AZEROTH.Voidcaller.Refuse.self", { name });
    if (mind && hasNoMind(row.actor.system)) return refuse("AZEROTH.Voidcaller.Refuse.mindless", { name, target: row.actor.name });
    const f = feetTo(row);
    if (feet !== null && f !== null && f > feet) return refuse("AZEROTH.Voidcaller.Refuse.far", { name, feet });
    return row;
  };
  const gather = (feet, test = () => true) => {
    if (!own) return null;
    return creaturesWithin(actor, feet, { who: "enemy" }).filter(row => row.actor && row.actor.uuid !== actor.uuid && test(row));
  };
  switch (id) {
    case "marked-by-dread": case "seed-of-madness": {
      // *speak to a creature that can hear you for 1 minute*: never in a started fight (MY READING: a minute is ten
      // of its rounds), one creature with a mind.
      if (combatantOf(actor)) return refuse("AZEROTH.Voidcaller.Refuse.inFight", { name });
      const row = one(null);
      if (!row) return null;
      return plan({ target: row.actor.uuid }, { marked: id === MARKED_BY_DREAD.identifier, seed: id === SEED_OF_MADNESS.identifier });
    }
    case "rout": {
      // *Each enemy within 30 feet of you that is Frightened of you*: gathered into the list in place.
      const near = gather(routFeet(r), row => frightenedOf(row.actor, actor.uuid) && !hasNoMind(row.actor.system));
      if (near === null) return refuse("AZEROTH.VcTalent.Refuse.noToken", { name });
      if (!near.length) return refuse("AZEROTH.VcTalent.Refuse.noFrightened", { name, feet: routFeet(r) });
      list.splice(0, list.length, ...targetSnapshots(near.map(row => row.token)));
      return plan();
    }
    case "terror-incarnate": {
      // *Each enemy within 60 feet of you that can see you ... A creature with no mind is unaffected*. Frightened for 1
      // minute, the repeated Test with a Bane (the card's own inflict and escape).
      // *that can see you* (agent VC-B2, O-914): a line to the Voidcaller no wall blocks, and the creature not Blinded.
      const near = gather(TERROR_INCARNATE.feet, row => !hasNoMind(row.actor.system) && seesToken(row.token, own));
      if (near === null) return refuse("AZEROTH.VcTalent.Refuse.noToken", { name });
      if (!near.length) return refuse("AZEROTH.Voidcaller.Refuse.noTargets", { name });
      list.splice(0, list.length, ...targetSnapshots(near.map(row => row.token)));
      return plan({}, { sys: { inflicts: [{ condition: "frightened", value: null, until: "minute", onFail: true,
        escape: { on: "turnEnd", resilience: "spirit", dc: "spellDc", banes: TERROR_INCARNATE.banes } }] } });
    }
    case "inner-voice": {
      const row = one(INNER_VOICE.feet, { mind: false });
      return row ? plan({ target: row.actor.uuid }, { sys: { resist: null } }) : null;
    }
    case "a-friends-voice": {
      const row = one(A_FRIENDS_VOICE.feet);
      if (!row) return null;
      // Rank 1: the card's own Charmed until the end of its next turn. Rank 2: the minute and its repeated Test are
      // laid on the failure (`talentFailed`), the compel-shaped escape the inflict door cannot bind.
      return plan({ target: row.actor.uuid }, r >= A_FRIENDS_VOICE.minuteRank ? {} : { sys: { inflicts: [{ condition: "charmed", value: null, until: "targetTurnEnd", onFail: true }] } });
    }
    case "lost-to-the-voices": {
      const row = one(LOST_TO_THE_VOICES.feet);
      return row ? plan({ target: row.actor.uuid }) : null;
    }
    case "bedlam": {
      const row = one(BEDLAM.feet);
      return row ? plan({ target: row.actor.uuid, use: foundry.utils.randomID() }) : null;
    }
    case "grasping-dark": {
      // *A creature you can see within 30 feet*, and Deep Pull's 1 more a rank (MY READING: the point chosen is the
      // Voidcaller, the creature pulled straight toward it).
      const deep = rankOf(actor, VC_TALENTS["deep-pull"]) * DEEP_PULL.perRank;
      if (!named.length || named.length > 1 + deep) return refuse(deep ? "AZEROTH.VcTalent.Refuse.upTo" : "AZEROTH.Voidcaller.Refuse.oneTarget", { name, n: 1 + deep });
      for (const row of named) {
        if (row.actor.uuid === actor.uuid) return refuse("AZEROTH.Voidcaller.Refuse.self", { name });
        const f = feetTo(row);
        if (f !== null && f > GRASPING_DARK.feet) return refuse("AZEROTH.Voidcaller.Refuse.far", { name, feet: GRASPING_DARK.feet });
      }
      const held = rankOf(actor, HELD_BELOW);
      const inflicts = [];
      if (r >= GRASPING_DARK.entangleRank) inflicts.push({ condition: "entangled", value: null, until: "targetTurnEnd", onFail: true });
      if (held > 0) inflicts.push({ condition: "prone", value: null, until: null, onFail: true });
      const sys = { inflicts };
      if (held >= HELD_BELOW.damageRank) sys.damage = { amount: String(heldBelowDamage(chaOf(actor))), type: HELD_BELOW.type, onFail: true };
      return plan({ pull: graspPull(r), held }, { sys });
    }
    case "mouth-below": {
      // *Choose yourself or an ally within 30 feet. One condition it has ends*: the condition chosen before the Murmur.
      const row = named.length ? one(MOUTH_BELOW.feet, { mind: false, self: true }) : { actor, token: own };
      if (!row) return null;
      if (row.actor.uuid !== actor.uuid && own && row.token && !creaturesWithin(actor, MOUTH_BELOW.feet, { who: "ally" }).some(a => a.token?.id === row.token.id)) {
        return refuse("AZEROTH.VcTalent.Refuse.notAlly", { name, target: row.actor.name });
      }
      const held = mouthBelowChoices([...(row.actor.statuses ?? [])].filter(s => AZEROTH.conditions?.[s]));
      if (!held.length) return refuse("AZEROTH.VcTalent.Refuse.noCondition", { name, target: row.actor.name });
      const picked = held.length === 1 ? { key: held[0] } : await game.system.azeroth.workflows.chooseOption(item,
        held.map(c => ({ key: c, name: conditionName(c), description: "" })), null, { prompt: t("AZEROTH.VcTalent.MouthBelow.Prompt", { name: row.actor.name }) });
      if (!picked?.key) return null;
      return plan({}, { target: row.actor.uuid, condition: picked.key, sys: { resist: null } });
    }
    case "mouths-in-the-ground": {
      // *Choose a 10 ft radius you can see within 60 feet*: centred on the one creature or token targeted (A Thousand
      // Eyes' reading), fixed where it stood.
      if (named.length !== 1 || !named[0].token) return refuse("AZEROTH.Voidcaller.Refuse.centre", { name });
      const f = feetTo(named[0]);
      if (f !== null && f > MOUTHS_IN_THE_GROUND.range) return refuse("AZEROTH.Voidcaller.Refuse.far", { name, feet: MOUTHS_IN_THE_GROUND.range });
      const c = named[0].token.center ?? { x: named[0].token.document.x, y: named[0].token.document.y };
      // *you can see* (agent VC-B2, O-914): the centre in the Voidcaller's line of sight, refused in words before the Mana.
      if (own && !seesPoint(own, c)) return refuse("AZEROTH.VcTalent.Refuse.cannotSee", { name });
      list.splice(0, list.length);
      return plan({}, { centre: { x: c.x, y: c.y, sceneId: named[0].token.document.parent?.id ?? null }, tokenId: own?.id ?? null });
    }
    case "old-gods-tricks": {
      // *Once a round, when an attack hits you*: the round's mark claimed before the Murmur (D-768's order).
      const mine = combatantOf(actor);
      if (mine?.isOwner && (await mine.markRoundOnce(OLD_GODS_TRICKS.mark))?.added !== true) return refuse("AZEROTH.VcTalent.Refuse.round", { name });
      return plan();
    }
    case "eye-of-cthun": {
      // *As a Half-Action, spend 2 Mana and touch a surface ... see and hear through it*: open an eye where the
      // Voidcaller stands, or look through one held (no Mana).
      const held = actor.getFlag(SCOPE, EYE_OF_CTHUN.flag) ?? [];
      const options = [{ key: "open", name: t("AZEROTH.VcTalent.Eye.Open", { n: EYE_OF_CTHUN.mana }), description: "" },
        ...held.map((e, i) => ({ key: `look:${i}`, name: t("AZEROTH.VcTalent.Eye.Look", { n: i + 1 }), description: "" }))];
      const picked = options.length === 1 ? options[0] : await game.system.azeroth.workflows.chooseOption(item, options, null, { prompt: t("AZEROTH.VcTalent.Eye.Prompt") });
      if (!picked?.key) return null;
      if (picked.key === "open") {
        if (!own) return refuse("AZEROTH.VcTalent.Refuse.noToken", { name });
        if (manaOf(actor) < EYE_OF_CTHUN.mana) return refuse("AZEROTH.VcTalent.Refuse.mana", { name, n: EYE_OF_CTHUN.mana });
        const c = own.center ?? { x: own.document.x, y: own.document.y };
        return plan({}, { eyes: eyesAfterOpening(held, { x: c.x, y: c.y, sceneId: own.document.parent?.id ?? null }, r), open: true });
      }
      return plan({}, { look: held[Number(picked.key.split(":")[1])] ?? null });
    }
    case "form-of-nzoth": {
      // *or until you end it as a Half-Action*: a Use while it stands ends it, for its Half-Action and no Murmur.
      const standingForm = [...(actor.effects ?? [])].find(e => e.flags?.[SCOPE]?.[FORM_OF_NZOTH.flag]);
      if (!standingForm) return plan();
      const paid = await game.system.azeroth.workflows.spendTurnBudget(actor, "half");
      if (paid === false) return null;
      await standingForm.delete();
      ui.notifications?.info(t("AZEROTH.VcTalent.Nzoth.Ended", { name: actor.name }));
      return null;
    }
    case "pulled-under": {
      const row = one(PULLED_UNDER.feet, { mind: false });
      if (!row) return null;
      if (!row.actor.statuses?.has?.("entangled")) return refuse("AZEROTH.VcTalent.Refuse.notEntangled", { name, target: row.actor.name });
      return plan({ target: row.actor.uuid });
    }
    case "the-sleeper-stirs": {
      // *Choose a 30 ft radius you can see within 60 feet. Each creature of your choice in it*: the creatures targeted,
      // each within 30 feet of the first (MY READING: the first named is the centre) and within 60 of the Voidcaller.
      if (!named.length) return refuse("AZEROTH.Voidcaller.Refuse.noTargets", { name });
      const centre = named[0];
      for (const row of named) {
        const f = feetTo(row);
        if (f !== null && f > THE_SLEEPER_STIRS.range + THE_SLEEPER_STIRS.radius) return refuse("AZEROTH.Voidcaller.Refuse.far", { name, feet: THE_SLEEPER_STIRS.range });
        const fc = centre.token && row.token ? feetBetweenTokens(centre.token, row.token) : null;
        if (fc !== null && fc > THE_SLEEPER_STIRS.radius) return refuse("AZEROTH.VcTalent.Refuse.radius", { name, feet: THE_SLEEPER_STIRS.radius });
      }
      const c = centre.token?.center ?? null;
      // *a 30 ft radius you can see* (agent VC-B2, O-914): the centre in the Voidcaller's line of sight.
      if (own && c && !seesPoint(own, c)) return refuse("AZEROTH.VcTalent.Refuse.cannotSee", { name });
      return plan({ centre: c ? { x: c.x, y: c.y } : null }, { sys: {
        damage: { amount: String(sleeperDamage({ cha: chaOf(actor), tier: tierOf(actor) })), type: THE_SLEEPER_STIRS.type, onFail: true },
        inflicts: [{ condition: "entangled", value: null, until: "targetTurnEnd", onFail: true }]
      } });
    }
    default: return refuse("AZEROTH.Voidcaller.Refuse.unknown", { name });
  }
}

/* ------------------------------------------------------------------ */
/*  Mouths in the Ground's area (O-912)                                 */
/* ------------------------------------------------------------------ */

/** Whether a Region is a Mouths in the Ground area this Voidcaller placed. */
function isMouthsOf(region, actor) {
  const f = region?.flags?.[SCOPE] ?? {};
  return f.featureKey === MOUTHS_IN_THE_GROUND.identifier && Boolean(actor?.uuid) && f.caster === actor.uuid;
}

/** Every Mouths in the Ground area this Voidcaller holds, on any scene, in a stable order. */
export function mouthsOf(actor) {
  const out = [];
  for (const scene of values(game.scenes)) for (const region of values(scene.regions)) if (isMouthsOf(region, actor)) out.push(region);
  return out.sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

/** One earlier area taken off: here where this client may, else on the active GM's (`VC_TALENTS_QUERY`). */
async function dropMouths(actor, region) {
  if (game.user?.isGM || region.isOwner) {
    await region.delete();
    return true;
  }
  if (!game.users?.activeGM) return false;
  const answer = await game.users.activeGM.query(VC_TALENTS_QUERY, { kind: "deleteMouths", by: actor.uuid, sceneId: region.parent?.id, regionId: region.id }, { timeout: 10000 });
  return answer?.ok === true;
}

/**
 * **MOUTHS IN THE GROUND, PLACED** (04: *Choose a 10 ft radius you can see within 60 feet. For 1 minute the area is
 * Difficult ground for your enemies, and an enemy that starts its turn in it takes 1 Shadow damage per rank. You hold
 * one such area at a time*; agent VC-B2, O-912). The earlier area goes, then one Region is laid at the centre the
 * judgement fixed, NOT attached, carrying what the area pipeline reads (D-756, D-757): the bite as an area tick for the
 * Voidcaller's enemies (`AzerothCombat#_areaTicks`), the ground as `areaGround` for the GM's `reconcileGround` to lay a
 * `difficultFor` behavior from, its minute (`lasts`, swept by `canvas/sustained-areas.mjs`) and the key its picture is
 * filed under. Desecration's shape (`effects/death-knight.mjs#placeDesecration`).
 */
async function placeMouths(actor, item, plan) {
  const name = item?.name ?? MOUTHS_IN_THE_GROUND.name;
  const scene = game.scenes?.get(plan?.centre?.sceneId ?? "") ?? null;
  if (!scene || !Number.isFinite(Number(plan?.centre?.x)) || !Number.isFinite(Number(plan?.centre?.y))) return [t("AZEROTH.VcTalent.Mouths.NotPlaced", { name: actor.name, feature: name })];
  for (const old of mouthsOf(actor)) {
    try {
      await dropMouths(actor, old);
    } catch (err) {
      console.warn("azeroth-rpg | an earlier Mouths in the Ground", err);
    }
  }
  const rank = Math.max(1, Number(plan.rank) || rankOf(actor, MOUTHS_IN_THE_GROUND) || 1);
  const token = scene.tokens?.get?.(plan.tokenId ?? "") ?? null;
  const fight = actor.activeFight?.() ?? null;
  const { emptyAreaTick } = await import("../rules/area-ticks.mjs");
  const { emptyAreaGround } = await import("../rules/area-ground.mjs");
  const { placeArea, schoolColor } = await import("../canvas/regions.mjs");
  const areaTick = mouthsTick({ base: emptyAreaTick(), rank });
  const areaGround = mouthsGround({ base: emptyAreaGround() });
  const region = await placeArea({
    item, scene, origin: { x: Number(plan.centre.x), y: Number(plan.centre.y) }, rotation: 0, token, attach: false,
    areaText: `A ${MOUTHS_IN_THE_GROUND.radius} ft radius`, color: schoolColor(MOUTHS_IN_THE_GROUND.type),
    title: t("AZEROTH.VcTalent.Mouths.Area", { name: actor.name, feet: MOUTHS_IN_THE_GROUND.radius }),
    flags: {
      cast: foundry.utils.randomID(), caster: actor.uuid, source: { sceneId: scene.id, tokenId: token?.id ?? null },
      featureKey: MOUTHS_IN_THE_GROUND.identifier, identifier: MOUTHS_IN_THE_GROUND.identifier, sustained: false,
      areaTick, areaGround, lasts: { rounds: areaTick.lasts.rounds }, mouths: { rank, radius: MOUTHS_IN_THE_GROUND.radius },
      spell: { name, school: null, tier: null, takesSpellpower: false, img: item?.img ?? null, feature: true },
      placedAt: { combatId: fight?.started ? fight.id : null, round: fight?.started ? fight.round : null, turn: fight?.started ? fight.turn : null, time: game.time?.worldTime ?? 0 }
    }
  });
  if (!region) return [t("AZEROTH.VcTalent.Mouths.NotPlaced", { name: actor.name, feature: name })];
  return [t("AZEROTH.VcTalent.Mouths.Line", { name: actor.name, feet: MOUTHS_IN_THE_GROUND.radius, n: rank * MOUTHS_IN_THE_GROUND.perRank })];
}

/* ------------------------------------------------------------------ */
/*  Marked by Dread's end (O-913)                                       */
/* ------------------------------------------------------------------ */

/**
 * **MARKED BY DREAD ENDS WHEN IT IS HARMED** (04: *The effect ends if you or an ally harms it*; agent VC-B2, O-913), from
 * the one damage door (`AzerothActor#applyDamage`) once the Health is written, on the client that wrote it: every mark
 * on the creature whose Voidcaller is the harmer or counts the harmer an ally (`allyOf`, D-755) is deleted. Answers how
 * many marks ended.
 *
 * @param {Actor} victim
 * @param {Actor} harmer
 * @param {{dealt?: number}} [o]  the Health and temporary Health the blow took
 * @returns {Promise<number>}
 */
export async function markedHarmed(victim, harmer, { dealt = 0 } = {}) {
  if (!victim?.isOwner || !harmer) return 0;
  const marks = [...(victim.effects ?? [])].filter(e => e.disabled !== true && e.flags?.[SCOPE]?.[MARKED_BY_DREAD.flag]);
  if (!marks.length) return 0;
  const { allyOf } = await import("../canvas/engaged.mjs");
  const ended = marks.filter(e => {
    const marker = actorAt(e.flags[SCOPE][MARKED_BY_DREAD.flag].by);
    return markedEndsOnHarm({ marker: marker?.uuid ?? null, harmer: harmer.uuid, ally: marker && marker.uuid !== harmer.uuid ? allyOf(marker, harmer) : false, dealt });
  });
  if (!ended.length) return 0;
  await victim.deleteEmbeddedDocuments("ActiveEffect", ended.map(e => e.id));
  ui.notifications?.info(t("AZEROTH.VcTalent.Marked.Ended", { name: victim.name, by: harmer.name }));
  return ended.length;
}

/**
 * **A VOIDCALLER TALENT'S USE, LANDED ONCE IT IS PAID**: the lines its card prints.
 *
 * @returns {Promise<string[]>}
 */
export async function landVcTalentUse({ actor, item, plan, list = [] } = {}) {
  const tal = VC_TALENTS[plan?.talent] ?? null;
  if (!tal) return [];
  const lines = [];
  switch (tal.identifier) {
    case "inner-voice": {
      const target = actorAt(plan.cardFlags?.vc?.target);
      if (!target) return lines;
      const to = game.users.filter(u => u.isGM || target.testUserPermission(u, "OWNER") || actor.testUserPermission(u, "OWNER")).map(u => u.id);
      const text = t("AZEROTH.VcTalent.InnerVoice.Line", { name: actor.name, target: target.name });
      await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), whisper: to, content: `<p class="azeroth-drain">${esc(text)}</p>`, flags: { [SCOPE]: { kind: "vcInnerVoice" } } });
      lines.push(text);
      break;
    }
    case "mouth-below": {
      const target = actorAt(plan.target);
      if (!target || MOUTH_BELOW.never.includes(plan.condition)) return lines;
      const ended = await endOn(target, plan.condition, actor);
      lines.push(t(ended ? "AZEROTH.VcTalent.MouthBelow.Line" : "AZEROTH.VcTalent.MouthBelow.Table", { name: target.name, condition: conditionName(plan.condition) }));
      break;
    }
    case "mouths-in-the-ground": {
      lines.push(...await placeMouths(actor, item, plan));
      break;
    }
    case "eye-of-cthun": {
      if (plan.open) {
        const { adjustPool } = await import("../documents/pool-writes.mjs");
        const paid = await adjustPool(actor, { kind: "power", name: "mana" }, -EYE_OF_CTHUN.mana, { need: true });
        if (!paid?.ok) return [t("AZEROTH.VcTalent.Refuse.mana", { name: item.name, n: EYE_OF_CTHUN.mana })];
        await actor.setFlag(SCOPE, EYE_OF_CTHUN.flag, plan.eyes);
        lines.push(t("AZEROTH.VcTalent.Eye.Opened", { name: actor.name, n: plan.eyes.length }));
      } else if (plan.look) {
        if (plan.look.sceneId === canvas?.scene?.id) await canvas.animatePan?.({ x: plan.look.x, y: plan.look.y });
        lines.push(t("AZEROTH.VcTalent.Eye.Through", { name: actor.name }));
      }
      break;
    }
    case "form-of-nzoth": {
      const { minuteSpan } = await import("./durations.mjs");
      await actor.createEmbeddedDocuments("ActiveEffect", [{
        name: item.name, img: item.img, origin: item.uuid, description: t("AZEROTH.VcTalent.Nzoth.Effect"), ...minuteSpan(actor),
        showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON?.ALWAYS ?? 2, flags: { [SCOPE]: { [FORM_OF_NZOTH.flag]: { by: actor.uuid, rank: plan.rank, source: FORM_OF_NZOTH.name } } }
      }]);
      lines.push(t("AZEROTH.VcTalent.Nzoth.Line", { name: actor.name, feet: FORM_OF_NZOTH.feet }));
      break;
    }
    case "old-gods-tricks": lines.push(t("AZEROTH.VcTalent.OldGods.Line", { name: actor.name })); break;
    case "the-sleeper-stirs": {
      // *Each enemy that can see the area makes a Spirit Resilience Test against your Spell DC. On a failure it is
      // Frightened of you until the end of its next turn* (agent VC-B2, O-914; MY READING, D-2521): each enemy with a
      // mind on the board, at any distance, whose line to the area's centre no wall blocks and who is not Blinded.
      const from = canvas?.tokens?.get?.(list[0]?.tokenId) ?? null;
      if (!from) break;
      const centre = from.center;
      const { creaturesWithin } = await import("../canvas/engaged.mjs");
      const near = creaturesWithin(actor, Number.POSITIVE_INFINITY, { from, who: "enemy" })
        .filter(r => r.actor && r.actor.uuid !== actor.uuid && !hasNoMind(r.actor.system) && seesPoint(r.token, centre));
      const asked = new Set();
      for (const r of near) {
        if (asked.has(r.actor.uuid)) continue;
        asked.add(r.actor.uuid);
        await promptTest(r.actor, actor, { kind: "stirs", title: THE_SLEEPER_STIRS.name, text: t("AZEROTH.VcTalent.Stirs.Text", { name: r.actor.name, by: actor.name }) });
      }
      break;
    }
    default: break;
  }
  return lines;
}

/* ------------------------------------------------------------------ */
/*  What a Test against a Voidcaller lands                              */
/* ------------------------------------------------------------------ */

/** The Voidcaller a resisted card or prompt is against, or null. */
function againstVoidcaller(message, maker, purpose) {
  const f = message?.flags?.[SCOPE] ?? {};
  if (purpose === VC_PURPOSES.brimming) return null;
  const byUuid = f.vc?.by ?? f.escape?.by ?? null;
  const by = byUuid ? actorAt(byUuid) : (f.kind === "spell" || f.kind === "feature" ? maker : null);
  return isVoidcaller(by) ? by : null;
}

/**
 * **A RESIST ROLLED AGAINST A VOIDCALLER, AS ITS TALENTS READ IT** (from `dice/chat.mjs#rollResists`, after slice
 * VC-A's own landing, on the client that rolled it). `fearBefore` names who the creature was Frightened by before
 * this Test landed anything (Frozen in Terror's *already*, Terror Incarnate's *was already*).
 *
 * @returns {Promise<string[]>}
 */
export async function vcTalentsAfterResist({ message, actor, passed = false, purpose = "", linked = false, resilience = null, fearBefore = [], maker = null } = {}) {
  const lines = [];
  const by = againstVoidcaller(message, maker, purpose);
  if (!actor || !by || actor.uuid === by.uuid) return lines;
  const f = message?.flags?.[SCOPE] ?? {};
  const rec = f.vc ?? null;
  const { claimCardPress } = await import("./card-presses.mjs");
  const once = async key => (await claimCardPress(message, { kind: "once", press: `vct-${key}-${String(actor.uuid).replace(/[^A-Za-z0-9]/g, "_")}` })).ok === true;
  // The talent's own card or prompt.
  if (rec && purpose === VC_TALENT_PURPOSE && !passed && await once(`p-${rec.kind}`)) lines.push(...await promptFailed({ victim: actor, by, rec }));
  if (rec && f.kind === "feature" && linked && rec.key === "talent" && !passed && await once(`t-${rec.talent}`)) lines.push(...await talentFailed({ victim: actor, by, rec, fearBefore }));
  if (rec && f.kind === "feature" && linked && rec.key === "gaze" && !passed && await once("gaze")) lines.push(...await gazeFailed({ victim: actor, by, rec }));
  if (rec && f.kind === "feature" && linked && rec.key === "voices" && !passed && await once("blade")) lines.push(...await turnedBlade({ victim: actor, by }));
  if (passed) return lines;
  // **FROZEN IN TERROR** (*already Frightened of you fails a Resilience Test against one of your spells or features*).
  const frozenRank = rankOf(by, FROZEN_IN_TERROR);
  if (frozenRank > 0 && (fearBefore ?? []).includes(by.uuid) && await once("frozen")) {
    const mine = combatantOf(by);
    const markFree = frozenRank >= FROZEN_IN_TERROR.stunRank && mine?.isOwner ? (await mine.markRoundOnce(FROZEN_IN_TERROR.mark))?.added === true : false;
    const condition = frozenOutcome({ rank: frozenRank, markFree });
    const { inflictCondition } = await import("./inflict.mjs");
    const landing = await inflictCondition({ victim: actor, id: condition, by, name: actor.name, until: "endOfNextTurnOrRound" });
    if (landing?.landed) lines.push(t("AZEROTH.VcTalent.Landed", { name: actor.name, condition: conditionName(condition), talent: FROZEN_IN_TERROR.name }));
  }
  if (resilience !== "spirit") return lines;
  // **VOICES FEED** (*Once a round, when a creature fails a Spirit Resilience Test ... gain 1 Murmur*).
  const feedRank = rankOf(by, VOICES_FEED);
  if (feedRank > 0 && by.isOwner && await once("feed")) {
    const mine = combatantOf(by);
    const fresh = mine?.isOwner ? (await mine.markRoundOnce(VOICES_FEED.mark))?.added === true : true;
    if (fresh) {
      const gain = voicesFeedGain(feedRank);
      const { adjustPool } = await import("../documents/pool-writes.mjs");
      const gained = await adjustPool(by, { kind: "momentum", name: MURMUR }, gain.murmur, { options: { murmurGain: "voicesFeed" } });
      if (gain.mana > 0) await adjustPool(by, { kind: "power", name: "mana" }, gain.mana);
      lines.push(t("AZEROTH.VcTalent.Feed.Line", { name: by.name, n: gain.murmur, mana: gain.mana }));
      const { brimmingAfterGain } = await import("./voidcaller-features.mjs");
      await brimmingAfterGain(by, gained);
    }
  }
  // **LOST THREAD** (*you may spend 2 Murmur. It takes only one Half-Action on its next turn*): an offer to the owner.
  if (rankOf(by, LOST_THREAD) > 0 && murmurOf(by) >= LOST_THREAD.murmur && await once("thread")) {
    await offerCard(by, { title: LOST_THREAD.name, text: t("AZEROTH.VcTalent.Thread.Offer", { name: actor.name, n: LOST_THREAD.murmur }),
      buttons: [{ press: "thread", label: t("AZEROTH.VcTalent.Thread.Button") }], flags: { thread: { victim: actor.uuid } } });
  }
  return lines;
}

/** **DREAD GAZE'S FAILURE, UNDER HEADLONG FLIGHT** (Lasting Terror rides the card's own inflict). */
async function gazeFailed({ victim, by, rec }) {
  const lines = [];
  if (rec.flight && rankOf(by, HEADLONG_FLIGHT) > 0) {
    await layOn(victim, { name: HEADLONG_FLIGHT.name, description: t("AZEROTH.VcTalent.Flight.Effect", { by: by.name }), span: "endOfNextTurn", by,
      flags: { [HEADLONG_FLIGHT.flag]: { by: by.uuid, half: true } } });
    lines.push(t("AZEROTH.VcTalent.Flight.Line", { name: victim.name, by: by.name }));
  }
  if (rec.lasting > 0) lines.push(t("AZEROTH.VcTalent.Lasting.Line", { name: victim.name, n: rec.lasting }));
  return lines;
}

/** **TURNED BLADE** (*An attack you turn with The Voices Turn adds your rank to its damage. At rank 2, a Boon*). */
async function turnedBlade({ victim, by }) {
  const rank = rankOf(by, TURNED_BLADE);
  if (!(rank > 0)) return [];
  const { layNextAttack } = await import("./next-attack.mjs");
  const laid = await layNextAttack(victim, [{ source: TURNED_BLADE.identifier, name: TURNED_BLADE.name, damage: rank * TURNED_BLADE.perRank,
    boons: rank >= TURNED_BLADE.boonRank ? 1 : 0, lasts: "turn" }], { quiet: true });
  return laid?.length ? [t("AZEROTH.VcTalent.Blade.Line", { name: victim.name, n: rank })] : [];
}

/** **A TALENT CARD'S FAILED TEST** (the card's own inflicts and damage landed already; this is the rest). */
async function talentFailed({ victim, by, rec, fearBefore = [] }) {
  const lines = [];
  const rank = Math.max(1, Number(rec.rank) || 1);
  const { inflictCondition } = await import("./inflict.mjs");
  switch (rec.talent) {
    case "marked-by-dread":
      await layOn(victim, { name: MARKED_BY_DREAD.name, description: t("AZEROTH.VcTalent.Marked.Effect", { by: by.name, feet: MARKED_BY_DREAD.feet }), by,
        flags: { [MARKED_BY_DREAD.flag]: { by: by.uuid } } });
      lines.push(t("AZEROTH.VcTalent.Marked.Line", { name: victim.name, by: by.name }));
      break;
    case "seed-of-madness":
      await layOn(victim, { name: SEED_OF_MADNESS.name, description: t("AZEROTH.VcTalent.Seed.Effect"), span: "hours", by, flags: { [SEED_OF_MADNESS.flag]: { by: by.uuid } } });
      lines.push(t("AZEROTH.VcTalent.Seed.Line", { name: victim.name, n: SEED_OF_MADNESS.hours }));
      break;
    case "rout":
      await layOn(victim, { name: ROUT.name, description: t("AZEROTH.VcTalent.Rout.Effect", { by: by.name }), span: "endOfNextTurn", by,
        flags: { [ROUT.flag]: { by: by.uuid } } });
      lines.push(t("AZEROTH.VcTalent.Rout.Line", { name: victim.name }));
      break;
    case "terror-incarnate":
      // *A creature that was already Frightened of you when it failed is also Stunned until the end of its next turn*;
      // the minute's Frightened and its Test with TERROR_INCARNATE.banes Bane are the card's own.
      if ((fearBefore ?? []).includes(by.uuid)) {
        const landing = await inflictCondition({ victim, id: "stunned", by, name: victim.name, until: "endOfNextTurnOrRound" });
        if (landing?.landed) lines.push(t("AZEROTH.VcTalent.Landed", { name: victim.name, condition: conditionName("stunned"), talent: TERROR_INCARNATE.name }));
      }
      break;
    case "a-friends-voice":
      if (rank >= A_FRIENDS_VOICE.minuteRank) {
        const { minuteSpan } = await import("./durations.mjs");
        const { cleanEscape } = await import("../rules/escapes.mjs");
        const escape = cleanEscape({ identifier: A_FRIENDS_VOICE.identifier, condition: "charmed", on: "turnEnd", resilience: "spirit", dc: spellDC(by), by: by.uuid, source: A_FRIENDS_VOICE.name });
        const landing = await inflictCondition({ victim, id: "charmed", by, name: victim.name, until: minuteSpan(victim), marks: escape ? { escape } : {} });
        if (landing?.landed) lines.push(t("AZEROTH.VcTalent.Landed", { name: victim.name, condition: conditionName("charmed"), talent: A_FRIENDS_VOICE.name }));
      }
      break;
    case "bedlam":
      lines.push(...await bedlamLands({ victim, by, use: rec.use }));
      break;
    case "grasping-dark": case "the-sleeper-stirs": {
      // *pulled up to 10 feet toward a point you choose* (MY READING: toward the Voidcaller) / *toward the centre*.
      const feet = rec.talent === "grasping-dark" ? graspPull(rank) : THE_SLEEPER_STIRS.pull;
      const token = victim.getActiveTokens?.(true)?.[0]?.document ?? null;
      const centre = rec.talent === "the-sleeper-stirs" ? rec.centre : (by.getActiveTokens?.(true)?.[0]?.center ?? null);
      if (token && centre && feet > 0) {
        const { forceMove } = await import("./forced-movement.mjs");
        const moved = await forceMove({ token, from: centre, feet, toward: "toward", by, name: rec.talent === "grasping-dark" ? GRASPING_DARK.name : THE_SLEEPER_STIRS.name });
        if (moved?.feet > 0) lines.push(t("AZEROTH.VcTalent.Pulled", { name: victim.name, n: moved.feet }));
      }
      if (rec.talent === "grasping-dark" && rec.held > 0) lines.push(t("AZEROTH.VcTalent.Held.Line", { name: victim.name, talent: HELD_BELOW.name }));
      break;
    }
    case "pulled-under": {
      // *it sinks into the ground until the end of its next turn ... no actions or Reactions, and no creature can see,
      // target or affect it*: hidden, barred, its turn lost at its start; back at its turn's end (`vcTalentsTurnEnd`).
      await layOn(victim, { name: PULLED_UNDER.name, description: t("AZEROTH.VcTalent.Under.Effect"), by,
        flags: { [PULLED_UNDER.flag]: { by: by.uuid, tier: tierOf(by) }, [VC_BAR_FLAG]: { reaction: true, source: PULLED_UNDER.name } } });
      const token = victim.getActiveTokens?.(true)?.[0]?.document ?? null;
      if (token && game.user?.isGM) await token.update({ hidden: true });
      lines.push(t("AZEROTH.VcTalent.Under.Line", { name: victim.name }));
      break;
    }
    default: break;
  }
  return lines;
}

/**
 * **BEDLAM, LANDED** (*Frightened of you and Slowed for 1 minute, and it cannot take Reactions ... At the end of each
 * of its turns, an affected creature repeats the Test, and a success ends the effect for it*): the Frightened carries
 * the repeated Test (ending the Slowed with it) and the bar; then each other enemy within 10 feet that has not made
 * this use's Test makes it.
 */
async function bedlamLands({ victim, by, use = null }) {
  const lines = [];
  const { inflictCondition } = await import("./inflict.mjs");
  const { minuteSpan } = await import("./durations.mjs");
  const { cleanEscape } = await import("../rules/escapes.mjs");
  const escape = cleanEscape({ condition: "frightened", on: "turnEnd", resilience: "spirit", dc: spellDC(by), also: ["slowed"], by: by.uuid, source: BEDLAM.name });
  const fear = await inflictCondition({ victim, id: "frightened", by, name: victim.name, until: minuteSpan(victim), marks: escape ? { escape } : {} });
  // *it cannot take Reactions*: the bar rides the Frightened (the landing's marks carry no bar), so the Test that ends
  // the Frightened ends it too.
  if (fear?.landed) await barOnFear(victim, by, BEDLAM.name);
  await inflictCondition({ victim, id: "slowed", by, name: victim.name, until: minuteSpan(victim) });
  if (fear?.landed) lines.push(t("AZEROTH.VcTalent.Bedlam.Line", { name: victim.name }));
  // The chain: once each use, recorded on the Voidcaller's own flag.
  if (!use || !by.isOwner) return lines;
  const tested = new Set([...(by.getFlag(SCOPE, BEDLAM.flag)?.[use] ?? []), victim.uuid]);
  const from = victim.getActiveTokens?.(true)?.[0] ?? null;
  const { creaturesWithin } = await import("../canvas/engaged.mjs");
  const near = from ? creaturesWithin(by, BEDLAM.chain, { from, who: "enemy", except: [from.id] }).filter(r => r.actor && !tested.has(r.actor.uuid) && !hasNoMind(r.actor.system)) : [];
  for (const r of near) tested.add(r.actor.uuid);
  await by.setFlag(SCOPE, BEDLAM.flag, { [use]: [...tested].sort() });
  for (const r of near) {
    await promptTest(r.actor, by, { kind: "bedlam", title: BEDLAM.name, text: t("AZEROTH.VcTalent.Bedlam.Chain", { name: r.actor.name, from: victim.name }), extra: { use } });
  }
  return lines;
}

/** **A TALENT PROMPT'S FAILED TEST** (`VC_TALENT_PURPOSE`). */
async function promptFailed({ victim, by, rec }) {
  const lines = [];
  const { inflictCondition } = await import("./inflict.mjs");
  const frightened = async (until, talent) => {
    const landing = await inflictCondition({ victim, id: "frightened", by, name: victim.name, until });
    if (landing?.landed) lines.push(t("AZEROTH.VcTalent.Landed", { name: victim.name, condition: conditionName("frightened"), talent }));
  };
  switch (rec.kind) {
    case "sees": await frightened("endOfTurn", WHAT_IT_SEES_IN_YOU.name); break;
    case "panic": await frightened("endOfNextTurnOrRound", BLIND_PANIC.name); break;
    case "stirs": await frightened("endOfNextTurnOrRound", THE_SLEEPER_STIRS.name); break;
    case "bedlam": lines.push(...await bedlamLands({ victim, by, use: rec.use })); break;
    case "grudge": {
      // *on its next turn it attacks the creature that hit it, if it can reach it* - the table moves it (D2 §12); the
      // mark names the creature, and at rank 2 the attack's Boon is promised on its next turn.
      const attacker = actorAt(rec.attacker);
      await layOn(victim, { name: GRUDGE.name, description: t("AZEROTH.VcTalent.Grudge.Effect", { attacker: attacker?.name ?? "" }), span: "endOfNextTurn", by,
        flags: { [GRUDGE.flag]: { by: by.uuid, attacker: rec.attacker ?? null } } });
      if (rankOf(by, GRUDGE) >= GRUDGE.boonRank && victim.isOwner) {
        const { layNextAttack } = await import("./next-attack.mjs");
        await layNextAttack(victim, [{ source: GRUDGE.identifier, name: GRUDGE.name, boons: 1, lasts: "nextTurn", targetKey: rec.attackerToken ?? null }], { quiet: true });
      }
      lines.push(t("AZEROTH.VcTalent.Grudge.Line", { name: victim.name, attacker: attacker?.name ?? "" }));
      break;
    }
    case "spill": {
      // *it takes Shadow damage equal to twice your tier and has no Reaction until the start of its next turn*.
      lines.push(...await shadowDamage(victim, by, spillDamage(tierOf(by)), SPILL_OVER.name));
      const { loseReaction } = await import("./reaction-loss.mjs");
      await loseReaction({ victim, by, name: victim.name });
      lines.push(t("AZEROTH.VcTalent.Spill.Line", { name: victim.name, n: spillDamage(tierOf(by)) }));
      break;
    }
    case "nzoth": {
      // *it takes Shadow damage equal to your Charisma modifier, at least 1, and is Stunned until the end of its turn*
      // (*of its next turn* at rank 2).
      lines.push(...await shadowDamage(victim, by, nzothDamage(chaOf(by)), FORM_OF_NZOTH.name));
      const until = (Number(rec.rank) || 1) >= FORM_OF_NZOTH.stunRank ? "endOfNextTurnOrRound" : "endOfTurn";
      const landing = await inflictCondition({ victim, id: "stunned", by, name: victim.name, until });
      if (landing?.landed) lines.push(t("AZEROTH.VcTalent.Landed", { name: victim.name, condition: conditionName("stunned"), talent: FORM_OF_NZOTH.name }));
      break;
    }
    default: break;
  }
  return lines;
}

/**
 * **THE FORM OF N'ZOTH'S BANE** (*each enemy within 30 feet of you that can see you makes its Spirit Resilience Tests
 * against your spells and features with a Bane*), read on a Resist the way Bound Thrall's is (`sbResistLines`).
 */
export async function vcResistLines({ message, actor, purpose = null, resilience = null, maker = null } = {}) {
  const out = { banes: null };
  if (resilience !== "spirit" || !actor) return out;
  const by = againstVoidcaller(message, maker, purpose ?? "");
  if (!by || by.uuid === actor.uuid || ![...(by.effects ?? [])].some(e => e.disabled !== true && e.flags?.[SCOPE]?.[FORM_OF_NZOTH.flag])) return out;
  const { creaturesWithin } = await import("../canvas/engaged.mjs");
  const mine = actor.getActiveTokens?.(true)?.[0] ?? null;
  // *that can see you* (agent VC-B2, O-914): the creature's line to the Voidcaller, read on the board.
  const vcToken = by.getActiveTokens?.(true)?.[0] ?? null;
  if (mine && creaturesWithin(by, FORM_OF_NZOTH.feet, { who: "enemy" }).some(r => r.token?.id === mine.id) && seesToken(mine, vcToken)) {
    out.banes = { banes: FORM_OF_NZOTH.banes, names: [FORM_OF_NZOTH.name] };
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  The Frightened's landing (Trembling Hands)                          */
/* ------------------------------------------------------------------ */

/**
 * **TREMBLING HANDS' BAR** (*A creature Frightened of you cannot take Reactions. At rank 2, it cannot spend Momentum
 * either*): from `effects/inflict.mjs`' landing, where it ADDED a Voidcaller who holds the talent to a Frightened's
 * `laidBy`. The bar rides the Frightened's own effect and stands only while it does (`vcBarred`'s `onFear`).
 */
export async function vcStampFear({ victim, byUuid, effect } = {}) {
  const by = actorAt(byUuid);
  const rank = by ? rankOf(by, TREMBLING_HANDS) : 0;
  if (!(rank > 0) || !effect?.update) return false;
  const bar = { reaction: true, onFear: true, source: TREMBLING_HANDS.name, ...(rank >= TREMBLING_HANDS.momentumRank ? { momentum: true } : {}) };
  await effect.update({ [`flags.${SCOPE}.${VC_BAR_FLAG}`]: bar });
  return true;
}

/* ------------------------------------------------------------------ */
/*  A turn's start and end                                              */
/* ------------------------------------------------------------------ */

/** Displace a creature its Speed away from a Voidcaller (Headlong Flight, Rout: MY READING, a straight line). */
async function fleeFrom(victim, by) {
  const token = victim.getActiveTokens?.(true)?.[0]?.document ?? null;
  const from = by.getActiveTokens?.(true)?.[0]?.center ?? null;
  const speed = Math.max(0, Math.trunc(Number(victim.system?.speed?.value ?? victim.system?.speed?.walk ?? victim.system?.speed)) || 30);
  if (!token || !from) return null;
  const { forceMove } = await import("./forced-movement.mjs");
  return forceMove({ token, from, feet: speed, toward: "away", by, name: victim.name });
}

/**
 * **AS A TURN STARTS** (from slice VC-A's `voidcallerTurnStart`, on the active GM's client). For the creature starting
 * its turn: Headlong Flight's and Rout's flight, Pulled Under's lost turn, and for every Voidcaller in the fight,
 * Creeping Horror's damage and What It Sees in You's Test (Mouths in the Ground bites as its area's tick). On the Voidcaller's own turn,
 * Eyes in the Walls' sight.
 */
export async function vcTalentsTurnStart(combatant) {
  const actor = combatant?.actor ?? null;
  const fight = combatant?.combat ?? combatant?.parent ?? null;
  if (!actor || !fight) return;
  const flags = [...(actor.effects ?? [])].map(e => e.flags?.[SCOPE] ?? {});
  const flight = flags.find(f => f[HEADLONG_FLIGHT.flag])?.[HEADLONG_FLIGHT.flag] ?? null;
  const routed = flags.find(f => f[ROUT.flag])?.[ROUT.flag] ?? null;
  // *uses its first Half-Action on its next turn to Move its Speed away from you* / *spends its next turn moving away*.
  if (routed) {
    await combatant.loseTurn?.();
    await fleeFrom(actor, actorAt(routed.by) ?? actor);
    for (const e of [...actor.effects].filter(x => x.flags?.[SCOPE]?.[ROUT.flag])) await e.delete();
  } else if (flight) {
    await combatant.spendAction?.("half");
    await fleeFrom(actor, actorAt(flight.by) ?? actor);
    for (const e of [...actor.effects].filter(x => x.flags?.[SCOPE]?.[HEADLONG_FLIGHT.flag])) await e.delete();
  }
  if (flags.some(f => f[PULLED_UNDER.flag])) await combatant.loseTurn?.();
  if (isVoidcaller(actor) && rankOf(actor, EYES_IN_THE_WALLS) > 0) await eyesInTheWalls(actor);
  const token = combatant.token?.object ?? null;
  if (!token) return;
  const { creaturesWithin } = await import("../canvas/engaged.mjs");
  for (const other of fight.combatants ?? []) {
    const vc = other.actor;
    if (!vc || vc.uuid === actor.uuid || !isVoidcaller(vc)) continue;
    // **CREEPING HORROR**.
    const creeping = rankOf(vc, CREEPING_HORROR);
    if (creeping > 0 && frightenedOf(actor, vc.uuid) && creaturesWithin(vc, CREEPING_HORROR.feet, { who: "creature" }).some(r => r.token === token)) {
      await shadowDamage(actor, vc, creepingDamage({ rank: creeping, tier: tierOf(vc) }), CREEPING_HORROR.name);
    }
    // **WHAT IT SEES IN YOU**.
    const sees = rankOf(vc, WHAT_IT_SEES_IN_YOU);
    if (sees > 0) {
      const near = creaturesWithin(vc, WHAT_IT_SEES_IN_YOU.feet[1], { who: "enemy" }).find(r => r.token === token) ?? null;
      if (whatItSeesAsks({ rank: sees, murmur: murmurOf(vc), feet: near?.feet ?? null, enemy: Boolean(near), mindless: hasNoMind(actor.system) })) {
        await promptTest(actor, vc, { kind: "sees", title: WHAT_IT_SEES_IN_YOU.name, text: t("AZEROTH.VcTalent.Sees.Text", { name: actor.name, by: vc.name }) });
      }
    }
    // Mouths in the Ground's bite is its placed area's own tick since agent VC-B2 (`placeMouths`, O-912), landed by
    // `AzerothCombat#_areaTicks` with every other area's: never a second time here.
  }
}

/**
 * **AS A TURN ENDS** (from `AzerothCombat#_onEndTurn`, on the active GM's client): Pulled Under's return (*At the end of
 * its next turn it returns Prone in the space it left ... and takes Shadow damage equal to twice your tier*).
 */
export async function vcTalentsTurnEnd(combatant) {
  const actor = combatant?.actor ?? null;
  if (!actor) return;
  const under = [...(actor.effects ?? [])].filter(e => e.flags?.[SCOPE]?.[PULLED_UNDER.flag]);
  if (!under.length) return;
  const rec = under[0].flags[SCOPE][PULLED_UNDER.flag];
  const by = actorAt(rec.by) ?? actor;
  await actor.deleteEmbeddedDocuments("ActiveEffect", under.map(e => e.id));
  const token = combatant.token ?? null;
  if (token?.hidden && game.user?.isGM) await token.update({ hidden: false });
  const { inflictCondition } = await import("./inflict.mjs");
  await inflictCondition({ victim: actor, id: "prone", by, name: actor.name, until: null });
  await shadowDamage(actor, by, pulledUnderDamage(Number(rec.tier) || tierOf(by)), PULLED_UNDER.name);
}

/**
 * **EYES IN THE WALLS** (*You see in darkness as you see in daylight, out to 15 feet per rank. At rank 2, you also see
 * invisible creatures within that distance*): the Voidcaller's tokens see in the dark to that range, and at rank 2 see
 * the invisible; never lowered below what the token already has. Answers the tokens written.
 */
export async function eyesInTheWalls(actor) {
  const rank = rankOf(actor, EYES_IN_THE_WALLS);
  if (!(rank > 0) || !game.user?.isGM) return 0;
  const feet = rank * EYES_IN_THE_WALLS.perRank;
  let written = 0;
  for (const token of actor.getActiveTokens?.(false, true) ?? []) {
    const doc = token.document ?? token;
    const patch = {};
    if (!(Number(doc.sight?.range) >= feet)) { patch["sight.range"] = feet; patch["sight.enabled"] = true; patch["sight.visionMode"] = "darkvision"; }
    if (rank >= EYES_IN_THE_WALLS.invisibleRank && !(doc.detectionModes?.seeInvisibility?.enabled && Number(doc.detectionModes.seeInvisibility.range) >= feet)) {
      patch["detectionModes.seeInvisibility"] = { enabled: true, range: feet };
    }
    if (Object.keys(patch).length) { await doc.update(patch); written++; }
  }
  return written;
}

/* ------------------------------------------------------------------ */
/*  A hit, a death                                                      */
/* ------------------------------------------------------------------ */

/**
 * **A HIT, AS THE VOIDCALLER'S TALENTS READ IT** (from `dice/workflows.mjs#rollTest`): Grudge (*A creature hit by an
 * attack you turned with The Voices Turn makes a Spirit Resilience Test*) and the Form of N'Zoth (*Once a round, when a
 * creature hits you with a melee attack, it makes a Spirit Resilience Test*). Fired rows of what was asked.
 */
export async function vcTalentsOnHit({ actor, list = [], melee = false, actorOf = () => null } = {}) {
  const fired = [];
  if (!actor) return fired;
  const turned = [...(actor.effects ?? [])].find(e => e.disabled !== true && e.flags?.[SCOPE]?.vcTurned)?.flags[SCOPE].vcTurned ?? null;
  const vcTurner = turned ? actorAt(turned.by) : null;
  const ownToken = actor.getActiveTokens?.(true)?.[0] ?? null;
  for (const row of list) {
    const victim = actorOf(row);
    if (!victim || victim.uuid === actor.uuid) continue;
    if (vcTurner && rankOf(vcTurner, GRUDGE) > 0 && !hasNoMind(victim.system)) {
      await promptTest(victim, vcTurner, { kind: "grudge", title: GRUDGE.name, text: t("AZEROTH.VcTalent.Grudge.Text", { name: victim.name, attacker: actor.name }),
        extra: { attacker: actor.uuid, attackerToken: ownToken?.id ?? null } });
      fired.push({ label: GRUDGE.name, value: null, formula: t("AZEROTH.VcTalent.Grudge.Asked", { name: victim.name }) });
    }
    const form = melee ? [...(victim.effects ?? [])].find(e => e.disabled !== true && e.flags?.[SCOPE]?.[FORM_OF_NZOTH.flag])?.flags[SCOPE][FORM_OF_NZOTH.flag] ?? null : null;
    if (form && isVoidcaller(victim)) {
      const mine = combatantOf(victim);
      const fresh = mine ? (mine.isOwner ? (await mine.markRoundOnce(FORM_OF_NZOTH.mark))?.added === true : false) : true;
      if (fresh) {
        await promptTest(actor, victim, { kind: "nzoth", title: FORM_OF_NZOTH.name, text: t("AZEROTH.VcTalent.Nzoth.Text", { name: actor.name, by: victim.name }), extra: { rank: form.rank ?? 1 } });
        fired.push({ label: FORM_OF_NZOTH.name, value: null, formula: t("AZEROTH.VcTalent.Nzoth.Asked", { name: actor.name }) });
      }
    }
  }
  return fired;
}

/**
 * **BLIND PANIC** (*Once a round, when a creature Frightened of you drops to 0 Health, each other enemy within 10 feet
 * of it that could see it makes a Spirit Resilience Test*), on the death watch (the active GM's client).
 */
export async function blindPanicOnDeath(event = {}) {
  const dead = event?.actor ?? null;
  if (!dead || !(event.died || event.healthFell)) return 0;
  if (!(Number(event.after ?? dead.system?.health?.value ?? 1) <= 0)) return 0;
  let asked = 0;
  for (const { actor: vc } of voidcallersOnBoard()) {
    const rank = rankOf(vc, BLIND_PANIC);
    if (!(rank > 0) || !frightenedOf(dead, vc.uuid)) continue;
    const mine = combatantOf(vc);
    if (mine && (await mine.markRoundOnce(BLIND_PANIC.mark))?.added !== true) continue;
    const from = dead.getActiveTokens?.(true)?.[0] ?? null;
    if (!from) continue;
    const { creaturesWithin } = await import("../canvas/engaged.mjs");
    for (const r of creaturesWithin(vc, blindPanicFeet(rank), { from, who: "enemy", except: [from.id] })) {
      // *that could see it* (agent VC-B2, O-914): a line to the fallen creature no wall blocks, the viewer not Blinded.
      if (!r.actor || hasNoMind(r.actor.system) || !seesToken(r.token, from)) continue;
      await promptTest(r.actor, vc, { kind: "panic", title: BLIND_PANIC.name, text: t("AZEROTH.VcTalent.Panic.Text", { name: r.actor.name, dead: dead.name }) });
      asked++;
    }
  }
  return asked;
}

/** The death watch's Blind Panic listener and the query, registered once at ready. */
export function registerVoidcallerTalentHooks() {
  import("./death-watch.mjs").then(m => m.onDeath(event => blindPanicOnDeath(event).catch(err => console.warn("azeroth-rpg | Blind Panic", err))))
    .catch(err => console.warn("azeroth-rpg | Blind Panic's watch", err));
}

/* ------------------------------------------------------------------ */
/*  Offers and their presses                                            */
/* ------------------------------------------------------------------ */

/**
 * **SPILL OVER'S OFFER** (*When Brimming asks you for a Test, you may choose an enemy within 30 feet of you to make a
 * Test instead*), from slice VC-A's `brimmingAfterGain` in place of the Brimming prompt: a card with two presses, the
 * spill and the Voidcaller's own Test.
 */
export async function spillOverOffer(actor, gained = null) {
  if (!(rankOf(actor, SPILL_OVER) > 0)) return null;
  return offerCard(actor, { title: SPILL_OVER.name, text: t("AZEROTH.VcTalent.Spill.Offer", { name: actor.name, feet: SPILL_OVER.feet }),
    buttons: [{ press: "spill", label: t("AZEROTH.VcTalent.Spill.Button") }, { press: "brim", label: t("AZEROTH.VcTalent.Spill.Own") }],
    flags: { spill: { overflow: Math.max(0, Number(gained?.overflow) || 0) } } });
}

/**
 * **SWALLOW THE SPELL'S OFFER** (*When you or an ally within 30 feet is the target of a spell or inside its area, you
 * may use your Reaction and spend 4 Murmur*), from the Spellbreaker's cast record on the active GM's client: a card to
 * each Voidcaller holding the talent who is not the caster, naming the creatures it may answer for.
 */
export async function swallowOffers(message, { caster = null, tier = 1 } = {}) {
  const f = message?.flags?.[SCOPE] ?? {};
  if (f.kind !== "spell" || f.success === false) return 0;
  const { targetActorOf } = await import("../dice/annotate.mjs");
  const victims = (f.targets ?? []).map(row => ({ row, actor: targetActorOf(row) })).filter(v => v.actor);
  if (!victims.length) return 0;
  const { creaturesWithin } = await import("../canvas/engaged.mjs");
  let posted = 0;
  for (const { actor: vc } of voidcallersOnBoard()) {
    if (vc.uuid === caster?.uuid || !(rankOf(vc, SWALLOW_THE_SPELL) > 0)) continue;
    const allies = creaturesWithin(vc, SWALLOW_THE_SPELL.feet, { who: "ally" }).map(r => r.actor?.uuid);
    const may = victims.filter(v => v.actor.uuid === vc.uuid || allies.includes(v.actor.uuid)).map(v => v.actor.uuid);
    if (!may.length) continue;
    await offerCard(vc, { title: SWALLOW_THE_SPELL.name, text: t("AZEROTH.VcTalent.Swallow.Offer", { name: vc.name, spell: f.spellName ?? "", dc: swallowDC(tier), n: SWALLOW_THE_SPELL.murmur }),
      buttons: [{ press: "swallow", label: t("AZEROTH.VcTalent.Swallow.Button") }],
      flags: { swallow: { cast: f.cast ?? message.id, spellMessageId: message.id, tier, spell: f.spellName ?? "", may: [...new Set(may)].sort() } } });
    posted++;
  }
  return posted;
}

/** The Voidcaller whose Swallow the Spell spared this creature from this cast, or null (`spellStoppedAt`). */
export function swallowedFor(actor, cast) {
  if (!actor || !cast) return null;
  for (const a of values(game.actors)) {
    if (!isVoidcaller(a)) continue;
    if ((a.getFlag?.(SCOPE, SWALLOW_THE_SPELL.flag)?.[cast] ?? []).includes(actor.uuid)) return a;
  }
  return null;
}

/**
 * A talent card's once-claim given back where a spend after it failed (FIX-2, R2 m2), on a card this client may write;
 * where it may not, the card stays pressed and the refusal said in words is the record.
 */
async function giveBackClaim(message) {
  if (!message?.isOwner) return false;
  try {
    await message.update({ [`flags.${SCOPE}.pressed.vc-talent`]: false });
    return true;
  } catch (err) {
    console.warn("azeroth-rpg | a Voidcaller talent card's claim", err);
    return false;
  }
}

/**
 * **A VOIDCALLER TALENT CARD'S PRESS** (from slice VC-A's `vcCardPress`), judged again at the press: Lost Thread, Spill
 * Over (and the Brimming Test it stands in for) and Swallow the Spell.
 */
export async function vcTalentPress(button, message) {
  const press = button?.dataset?.vcPress ?? "";
  const rec = message?.flags?.[SCOPE]?.vcTalent ?? null;
  const by = actorAt(rec?.by);
  if (!rec || !by?.isOwner) return refuse("AZEROTH.VcTalent.Refuse.notYours");
  const { claimCardPress } = await import("./card-presses.mjs");
  const claim = async () => (await claimCardPress(message, { kind: "once", press: "vc-talent" })).ok === true;
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  if (press === "thread") {
    const victim = actorAt(rec.thread?.victim);
    if (!victim) return refuse("AZEROTH.VcTalent.Refuse.gone");
    if (murmurOf(by) < LOST_THREAD.murmur) return refuse("AZEROTH.Voidcaller.Refuse.murmur", { name: LOST_THREAD.name, n: LOST_THREAD.murmur });
    if (!(await claim())) return refuse("AZEROTH.VcTalent.Refuse.taken");
    const paid = await adjustPool(by, { kind: "momentum", name: MURMUR }, -LOST_THREAD.murmur, { need: true });
    if (!paid?.ok) return refuse("AZEROTH.Voidcaller.Refuse.murmur", { name: LOST_THREAD.name, n: LOST_THREAD.murmur });
    const bar = rankOf(by, LOST_THREAD) >= LOST_THREAD.barRank ? { [VC_BAR_FLAG]: { reaction: true, source: LOST_THREAD.name } } : {};
    await layOn(victim, { name: LOST_THREAD.name, description: t("AZEROTH.VcTalent.Thread.Effect"), span: "endOfNextTurn", by,
      flags: { [HALF_ONLY_FLAG]: { by: by.uuid, source: LOST_THREAD.name }, ...bar } });
    ui.notifications?.info(t("AZEROTH.VcTalent.Thread.Line", { name: victim.name }));
    return true;
  }
  if (press === "spill" || press === "brim") {
    const { postPrompt } = await import("./prompts.mjs");
    if (press === "brim") {
      // Nothing to judge and nothing paid: the claim is the press's only lock.
      if (!(await claim())) return refuse("AZEROTH.VcTalent.Refuse.taken");
      const dc = brimmingDC(by.system?.tier ?? 1);
      return postPrompt(by, { purpose: VC_PURPOSES.brimming, title: t("AZEROTH.Voidcaller.Brimming.Title"),
        text: t("AZEROTH.Voidcaller.Brimming.Text", { name: by.name, lost: rec.spill?.overflow ?? 0, dc }),
        testLabel: t("AZEROTH.Voidcaller.Brimming.Test"), dc, resilience: "spirit", ownerSees: true });
    }
    // *Choose an enemy within 30 feet of you ... Your Murmur falls by 2. You make no Test, and Listening Too Long counts
    // no failure*. **JUDGED, CHOSEN, THEN CLAIMED** (FIX-2, R2 m2): the refusal and the chooser come first, so a press
    // with no enemy in reach or a chooser closed leaves the card pressable; the claim then locks it before the Murmur.
    const { creaturesWithin } = await import("../canvas/engaged.mjs");
    const near = creaturesWithin(by, SPILL_OVER.feet, { who: "enemy" }).filter(r => r.actor && r.actor.uuid !== by.uuid);
    if (!near.length) return refuse("AZEROTH.VcTalent.Refuse.noEnemy", { name: SPILL_OVER.name, feet: SPILL_OVER.feet });
    const item = by.items.find(i => i.type === "feature" && i.name === SPILL_OVER.name) ?? { id: message.id, name: SPILL_OVER.name };
    const picked = near.length === 1 ? { key: near[0].actor.uuid } : await game.system.azeroth.workflows.chooseOption(item,
      near.map(r => ({ key: r.actor.uuid, name: r.token.name ?? r.actor.name, description: "" })), null, { prompt: t("AZEROTH.VcTalent.Spill.Prompt") });
    const victim = picked?.key ? actorAt(picked.key) : null;
    if (!victim) return null;
    if (!(await claim())) return refuse("AZEROTH.VcTalent.Refuse.taken");
    await adjustPool(by, { kind: "momentum", name: MURMUR }, -SPILL_OVER.murmur);
    return promptTest(victim, by, { kind: "spill", title: SPILL_OVER.name, text: t("AZEROTH.VcTalent.Spill.Text", { name: victim.name, by: by.name }) });
  }
  if (press === "swallow") {
    const s = rec.swallow ?? {};
    if (!game.messages?.get(s.spellMessageId ?? "")) return refuse("AZEROTH.VcTalent.Refuse.gone");
    const flow = game.system.azeroth.workflows;
    const short = flow.turnBudgetRefusal(by, "reaction");
    if (short) return refuse(short.reason ?? "AZEROTH.VcTalent.Refuse.reaction", short.params ?? {});
    if (murmurOf(by) < SWALLOW_THE_SPELL.murmur) return refuse("AZEROTH.Voidcaller.Refuse.murmur", { name: SWALLOW_THE_SPELL.name, n: SWALLOW_THE_SPELL.murmur });
    const may = (s.may ?? []).map(u => actorAt(u)).filter(Boolean);
    if (!may.length) return refuse("AZEROTH.VcTalent.Refuse.gone");
    const item = by.items.find(i => i.type === "feature" && i.name === SWALLOW_THE_SPELL.name) ?? { id: message.id, name: SWALLOW_THE_SPELL.name };
    const picked = may.length === 1 ? { key: may[0].uuid } : await flow.chooseOption(item, may.map(a => ({ key: a.uuid, name: a.name, description: "" })), null, { prompt: t("AZEROTH.VcTalent.Swallow.Prompt") });
    const spared = picked?.key ? actorAt(picked.key) : null;
    if (!spared) return null;
    // Judged and chosen above; the claim locks the card, then the Reaction and the Murmur are spent. A spend that fails
    // after the claim gives the claim back (and the Reaction, where the Murmur failed), so nothing is lost (FIX-2, R2 m2).
    if (!(await claim())) return refuse("AZEROTH.VcTalent.Refuse.taken");
    if (!(await flow.spendTurnBudget(by, "reaction"))) { await giveBackClaim(message); return null; }
    const paid = await adjustPool(by, { kind: "momentum", name: MURMUR }, -SWALLOW_THE_SPELL.murmur, { need: true });
    if (!paid?.ok) {
      const mine = combatantOf(by);
      if (mine?.isOwner) await mine.restoreAction?.("reaction");
      await giveBackClaim(message);
      return refuse("AZEROTH.Voidcaller.Refuse.murmur", { name: SWALLOW_THE_SPELL.name, n: SWALLOW_THE_SPELL.murmur });
    }
    const dc = swallowDC(s.tier);
    const { castingTest } = await import("./spellbreaker-features.mjs");
    const roll = await castingTest(by, dc, { school: null });
    const passed = roll.outcome?.success === true;
    const lines = [t(passed ? "AZEROTH.VcTalent.Swallow.Passed" : "AZEROTH.VcTalent.Swallow.Failed", { name: by.name, target: spared.name, spell: s.spell ?? "", total: roll.total, dc })];
    if (passed) {
      const held = by.getFlag(SCOPE, SWALLOW_THE_SPELL.flag) ?? {};
      await by.setFlag(SCOPE, SWALLOW_THE_SPELL.flag, { ...held, [s.cast]: [...new Set([...(held[s.cast] ?? []), spared.uuid])].sort() });
      if (rankOf(by, SWALLOW_THE_SPELL) >= SWALLOW_THE_SPELL.restoreRank) {
        await adjustPool(by, { kind: "power", name: "mana" }, Math.max(1, Number(s.tier) || 1));
        lines.push(t("AZEROTH.VcTalent.Swallow.Mana", { name: by.name, n: Math.max(1, Number(s.tier) || 1) }));
      }
    }
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: by }), rolls: [roll], content: lines.map(l => `<p class="azeroth-drain">${esc(l)}</p>`).join(""),
      flags: { [SCOPE]: { kind: "vcSwallow", passed } } });
    return passed;
  }
  return null;
}

/**
 * **THE VOIDCALLER'S LONG REST, FOR ITS TALENTS**: Eye of C'Thun's eyes close (*stays until your next Long Rest*),
 * Marked by Dread's marks it laid end (*until your next Long Rest*), and the Swallow and Bedlam records go.
 */
export async function vcTalentsLongRest(actor) {
  if (!actor || !isVoidcaller(actor)) return;
  for (const flag of [EYE_OF_CTHUN.flag, SWALLOW_THE_SPELL.flag, BEDLAM.flag]) if (actor.getFlag(SCOPE, flag) !== undefined) await actor.unsetFlag(SCOPE, flag);
  if (!game.user?.isGM) return;
  for (const a of values(game.actors)) {
    const marks = [...(a.effects ?? [])].filter(e => e.flags?.[SCOPE]?.[MARKED_BY_DREAD.flag]?.by === actor.uuid).map(e => e.id);
    if (marks.length) await a.deleteEmbeddedDocuments("ActiveEffect", marks);
  }
}
