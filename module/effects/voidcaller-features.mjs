/**
 * **THE VOIDCALLER'S CLASS FEATURES, AS DOORS** (02 §7's Voidcaller table and its *Murmur and the Void* section;
 * 10's *The Voidcaller's Void*; the three-classes plan, slice VC-A). The law is `rules/voidcaller-features.mjs`
 * and `rules/murmur.mjs`; this module is the ONE writer for:
 *
 * - **A Use judged before anything is paid and landed once it is** (D-768): `judgeVoidcallerUse` from
 *   `workflows.useFeature`'s judgement step and `landVoidcallerUse` after its payment. Dread Gaze, Hear the Dark,
 *   The Voices Turn, A Thousand Eyes, The Unbearable Truth and The Face Beneath.
 * - **Brimming** (`brimmingAfterGain`): a Murmur gain that spilled past the cap asks the Spirit Test through a
 *   prompt card its owner rolls in the roll dialog, once a round; a failure takes the Reaction through the one
 *   reaction-loss door (`effects/reaction-loss.mjs#loseReaction`) - which the turn's own `resetBudget` gives back
 *   at the start of the Voidcaller's next turn - counts the failure for **Listening Too Long**, and sets the
 *   sheet's Brimmed chip (`BRIMMED_FLAG`), cleared as the Voidcaller's next turn starts.
 * - **What a Test on a Voidcaller's card lands** (`voidcallerAfterResist`, from `dice/chat.mjs#rollResists`).
 * - **The standing dread** at a turn's start (`voidcallerTurnStart`): the Face Beneath's 30 feet and A Thousand
 *   Eyes' area ask an enemy starting its turn for a Spirit Test.
 * - **Dread Spreads' offer** (`dreadSpreadsOffer`, from `effects/inflict.mjs`' landing) and its press.
 * - **The Long Rest** (`voidcallerLongRest`): the Brimming count and Hear the Dark's list cleared, and Unheard's
 *   offer card, pressed through the one chooser into `workflows.reduceCorruption` (its second caller).
 */

import {
  BRIMMED_FLAG, EYES_FLAG, FACE_FLAG, HEARD_FLAG, HEAR_THE_DARK_QUESTIONS, VC_PURPOSES, VOIDCALLER_RULES,
  brimmingStep, dreadOutcome, dreadSpreadsTargets, hasNoMind, hearTheDarkRefusal, standingDreadAsks, unheardChoices, voicesTurnRefusal
} from "../rules/voidcaller-features.mjs";
import { BRIMMING_FAILURES_FLAG, BRIMMING_MARK, MURMUR, brimmingDC } from "../rules/murmur.mjs";
import { LAID_BY_FLAG } from "../rules/talent-gates.mjs";
import { AZEROTH } from "../config.mjs";
// What the class's doors write for its pictures (slice VC-D): the mark on a condition a feature lays, and the spread.
import { dreadKindFeature, spreadCue, vcDreadMarks, withVcCues } from "../rules/voidcaller-feature-animations.mjs";

const SCOPE = "azeroth-rpg";
const t = (key, data = {}) => game.i18n.format(key, data);
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
const R = VOIDCALLER_RULES;
/** A condition's name in words. */
const conditionName = id => game.i18n.localize(AZEROTH.conditions?.[id] ?? String(id ?? ""));

/** The flag The Voices Turn lays on a turned attacker: `{by}`. */
export const TURNED_FLAG = "vcTurned";
/** The flag Unheard's latest offer is recorded under on the Voidcaller: the offer card's id. */
export const UNHEARD_OFFER_FLAG = "vcUnheardOffer";
/** The round mark Dread Spreads takes on the Voidcaller's combatant (*Once a round*). */
export const SPREADS_MARK = "dread-spreads";

/** Refuse in words and answer null (D-768: nothing is spent). */
function refuse(key, data = {}) {
  ui.notifications?.warn(t(key, data));
  return null;
}

/** The creature's combatant in its started fight, or null. */
function combatantOf(actor) {
  const fight = actor?.activeFight?.() ?? null;
  return fight?.started ? (fight.getCombatantsByActor?.(actor)?.[0] ?? null) : null;
}

/** The Murmur the creature holds now. */
function murmurOf(actor) {
  return (actor?.poolSnapshot?.() ?? []).find(p => p.kind === "momentum" && p.name === MURMUR)?.value ?? 0;
}

/** The offer card's template: one line and one button for the Voidcaller's owner. */
export const OFFER_TEMPLATE = "systems/azeroth-rpg/templates/chat/voidcaller-offer.hbs";

/** An offer card's content (`OFFER_TEMPLATE`). */
async function offerContent(data) {
  return foundry.applications.handlebars.renderTemplate(OFFER_TEMPLATE, data);
}

/** The first effect on the actor carrying the flag, switched on. */
function standing(actor, flag) {
  return [...(actor?.effects ?? [])].find(e => e.disabled !== true && e.flags?.[SCOPE]?.[flag]) ?? null;
}

/** Whether the Face Beneath's minute stands on this Voidcaller. */
export function faceStands(actor) {
  return Boolean(standing(actor, FACE_FLAG));
}

/** The token the actor acts from on the viewed board, or null. */
function boardToken(actor) {
  const token = actor?.getActiveTokens?.(true)?.[0] ?? null;
  return token && token.document?.parent?.id === globalThis.canvas?.scene?.id ? token : null;
}

/** The actor a uuid names, quietly, or null. */
function actorAt(uuid) {
  if (typeof uuid !== "string" || !uuid) return null;
  try {
    const doc = fromUuidSync(uuid);
    return doc?.documentName === "Actor" ? doc : null;
  } catch {
    return null;
  }
}

/** Whether a creature is Frightened, and that by the Voidcaller (`laidBy` on the condition's own effect). */
function frightenedOf(actor, byUuid) {
  return [...(actor?.effects ?? [])].some(e => e.disabled !== true && [...(e.statuses ?? [])].includes("frightened")
    && (e.flags?.[SCOPE]?.[LAID_BY_FLAG] ?? []).includes(byUuid));
}

/* ------------------------------------------------------------------ */
/*  A Use, judged and landed                                            */
/* ------------------------------------------------------------------ */

/**
 * **WHAT A VOIDCALLER'S USE NEEDS, ASKED BEFORE ANYTHING IS PAID** (D-768's order). Null refuses the Use in words.
 *
 * @param {{actor: Actor, item: Item, onUse?: object, list?: Array}} o
 * @returns {Promise<object|null>}  the plan `landVoidcallerUse` lands
 */
export async function judgeVoidcallerUse({ actor, item, onUse = {}, rank = 1, list = [] } = {}) {
  const vc = onUse?.vc ?? {};
  const name = item?.name ?? "";
  // **04's TALENTS** (agent VC-B): a talent's own Use, and Dread Gaze under Spreading Gaze, Never Out of Sight, Lasting
  // Terror and Headlong Flight (`effects/voidcaller-talents.mjs`).
  if (vc.talent) {
    const { judgeVcTalentUse } = await import("./voidcaller-talents.mjs");
    return judgeVcTalentUse({ actor, item, onUse, rank, list });
  }
  if (vc.gaze) {
    const { judgeDreadGaze } = await import("./voidcaller-talents.mjs");
    return judgeDreadGaze({ actor, item, list });
  }
  const { targetActorOf } = await import("../dice/annotate.mjs");
  const { feetBetweenTokens } = await import("../canvas/engaged.mjs");
  const own = boardToken(actor);
  const named = list.map(x => ({ x, actor: targetActorOf(x), token: canvas?.tokens?.get?.(x?.tokenId) ?? null }));
  const feetTo = row => (own && row.token ? feetBetweenTokens(own, row.token) : null);
  if (vc.face) {
    // *or until you end it as a Half-Action*: a Use while it stands ends it, for its Half-Action and no Mana.
    const held = standing(actor, FACE_FLAG);
    if (!held) return { key: "face" };
    const paid = await game.system.azeroth.workflows.spendTurnBudget(actor, "half");
    if (paid === false) return null;
    await held.delete();
    ui.notifications?.info(t("AZEROTH.Voidcaller.Face.Ended", { name: actor.name, feature: name }));
    return null;
  }
  if (vc.gaze || vc.voices || vc.hear) {
    const others = named.filter(r => r.actor);
    const one = others.length === 1 ? others[0] : null;
    if (!one) return refuse("AZEROTH.Voidcaller.Refuse.oneTarget", { name });
    if (one.actor.uuid === actor.uuid) return refuse("AZEROTH.Voidcaller.Refuse.self", { name });
    const feet = feetTo(one);
    // *a creature you can see* (The Voices Turn and Hear the Dark; FIX-2 m3): the board's sight line, before anything is paid.
    const { seesToken } = await import("../canvas/sight-line.mjs");
    if (own && one.token && !seesToken(own, one.token)) return refuse("AZEROTH.Voidcaller.Refuse.cannotSee", { name, target: one.token.name ?? one.actor.name });
    if (vc.voices) {
      const combatant = combatantOf(actor);
      // 04's Chorus (agent VC-B): the price is the stamp's (2 under Chorus, its patch), and at rank 2 a round's first
      // use spends no Reaction (`chorusFree`; the budget's own waiver claims the mark).
      const { chorusFree } = await import("./voidcaller-talents.mjs");
      const price = Math.max(0, Math.trunc(Number(item?.system?.cost?.amount ?? R.voicesTurn.cost)) || 0);
      const why = voicesTurnRefusal({ reactions: combatant && !chorusFree(actor) ? (combatant.budget?.reactions ?? 1) : 1,
        murmur: murmurOf(actor) + Math.max(0, R.voicesTurn.cost - price), feet, mindless: hasNoMind(one.actor.system) });
      if (why) return refuse(`AZEROTH.Voidcaller.Refuse.${why}`, { name, feet: R.voicesTurn.feet, n: R.voicesTurn.cost });
      return { key: "voices", cardFlags: { vc: { key: "voices", by: actor.uuid } } };
    }
    if (hasNoMind(one.actor.system)) return refuse("AZEROTH.Voidcaller.Refuse.mindless", { name, target: one.actor.name });
    if (vc.gaze) {
      if (feet !== null && feet > R.dreadGaze.feet) return refuse("AZEROTH.Voidcaller.Refuse.far", { name, feet: R.dreadGaze.feet });
      return { key: "gaze" };
    }
    // **HEAR THE DARK** (*Spend 1 minute ...*): never in a started fight (MY READING: a minute is ten of its
    // rounds), once a creature between Long Rests, the question chosen before the Mana is paid.
    if (combatantOf(actor)) return refuse("AZEROTH.Voidcaller.Refuse.inFight", { name });
    if (feet !== null && feet > R.hearTheDark.feet) return refuse("AZEROTH.Voidcaller.Refuse.far", { name, feet: R.hearTheDark.feet });
    const heard = actor.getFlag(SCOPE, HEARD_FLAG) ?? [];
    // 04's Hear Everything (agent VC-B): one more question a rank, and at rank 2 twice on one creature.
    const { hearEverythingFor } = await import("./voidcaller-talents.mjs");
    const { heardCount } = await import("../rules/voidcaller-talents.mjs");
    const ever = hearEverythingFor(actor);
    const why = hearTheDarkRefusal({ count: 1, mindless: false, heard: heardCount(heard, one.actor.uuid) >= ever.times ? heard : [], id: one.actor.uuid });
    if (why) return refuse(`AZEROTH.Voidcaller.Refuse.${why}`, { name, target: one.actor.name });
    const options = HEAR_THE_DARK_QUESTIONS.map(q => ({ key: q, name: t(`AZEROTH.Voidcaller.Hear.Question.${q}`), description: "" }));
    const picked = await game.system.azeroth.workflows.chooseOption(item, options, null, { prompt: t("AZEROTH.Voidcaller.Hear.Prompt", { name: one.actor.name }), max: ever.questions });
    const keys = (Array.isArray(picked) ? picked : [picked]).map(p => p?.key).filter(Boolean);
    if (!keys.length) return null;
    return { key: "hear", heard: one.actor.uuid, cardFlags: { vc: { key: "hear", by: actor.uuid, question: keys[0], questions: keys } } };
  }
  if (vc.truth) {
    const others = named.filter(r => r.actor && r.actor.uuid !== actor.uuid);
    if (!others.length) return refuse("AZEROTH.Voidcaller.Refuse.noTargets", { name });
    if (others.length > R.unbearableTruth.max) return refuse("AZEROTH.Voidcaller.Refuse.tooMany", { name, n: R.unbearableTruth.max });
    if (others.some(r => { const f = feetTo(r); return f !== null && f > R.unbearableTruth.feet; })) return refuse("AZEROTH.Voidcaller.Refuse.far", { name, feet: R.unbearableTruth.feet });
    // *up to five creatures you can see* (FIX-2 m3).
    const { seesToken } = await import("../canvas/sight-line.mjs");
    const unseen = own ? others.find(r => r.token && !seesToken(own, r.token)) : null;
    if (unseen) return refuse("AZEROTH.Voidcaller.Refuse.cannotSee", { name, target: unseen.token.name ?? unseen.actor.name });
    // *A creature with no mind is unaffected*: set aside here, so its card asks it nothing.
    const minded = others.filter(r => !hasNoMind(r.actor.system));
    if (!minded.length) return refuse("AZEROTH.Voidcaller.Refuse.mindless", { name, target: others.map(r => r.actor.name).join(", ") });
    list.splice(0, list.length, ...minded.map(r => r.x));
    return { key: "truth", cardFlags: { vc: { key: "truth", by: actor.uuid } } };
  }
  if (vc.eyes) {
    // *Choose a 40 ft radius you can see within 120 feet*: centred on the one creature or token targeted (MY READING:
    // the board's pick is a token), fixed where it stood.
    const one = named.length === 1 ? named[0] : null;
    if (!one?.token) return refuse("AZEROTH.Voidcaller.Refuse.centre", { name });
    const feet = feetTo(one);
    if (feet !== null && feet > R.thousandEyes.range) return refuse("AZEROTH.Voidcaller.Refuse.far", { name, feet: R.thousandEyes.range });
    const c = one.token.center ?? { x: one.token.document.x, y: one.token.document.y };
    // *a 40 ft radius you can see* (FIX-2 m3): the centre's sight line from the Voidcaller.
    const { seesPoint } = await import("../canvas/sight-line.mjs");
    if (own && !seesPoint(own, c)) return refuse("AZEROTH.Voidcaller.Refuse.cannotSee", { name, target: one.token.name ?? "" });
    return { key: "eyes", centre: { x: c.x, y: c.y, sceneId: one.token.document.parent?.id ?? null } };
  }
  return refuse("AZEROTH.Voidcaller.Refuse.unknown", { name });
}

/**
 * **A VOIDCALLER'S USE, LANDED ONCE IT IS PAID**: the lines its card prints.
 *
 * @returns {Promise<string[]>}
 */
export async function landVoidcallerUse({ actor, item, plan, list = [] } = {}) {
  const { minuteSpan } = await import("./durations.mjs");
  switch (plan?.key) {
    case "hear": {
      // Kept once a use, so Hear Everything's rank 2 counts two (agent VC-B).
      const heard = [...(actor.getFlag(SCOPE, HEARD_FLAG) ?? []), plan.heard].sort();
      await actor.setFlag(SCOPE, HEARD_FLAG, heard);
      return [t("AZEROTH.Voidcaller.Hear.Line", { name: actor.name, question: (plan.cardFlags.vc.questions ?? [plan.cardFlags.vc.question]).map(q => t(`AZEROTH.Voidcaller.Hear.Question.${q}`)).join("; ") })];
    }
    case "eyes": {
      for (const old of [...actor.effects].filter(e => e.flags?.[SCOPE]?.[EYES_FLAG])) await old.delete();
      await actor.createEmbeddedDocuments("ActiveEffect", [{
        name: item.name, img: item.img, origin: item.uuid, description: t("AZEROTH.Voidcaller.Eyes.Effect"),
        ...minuteSpan(actor), flags: { [SCOPE]: { [EYES_FLAG]: { centre: plan.centre, radius: R.thousandEyes.radius } } }
      }]);
      return [t("AZEROTH.Voidcaller.Eyes.Line", { name: actor.name, feet: R.thousandEyes.radius })];
    }
    case "face": {
      // *gain 1 Void. This Void is not resisted*: the one unresisted door, then the minute.
      await game.system.azeroth.workflows.accrueCorruption(actor, { track: "void", points: R.faceBeneath.void, occasion: t("AZEROTH.Occasion.FaceBeneath", { name: item.name }) });
      await actor.createEmbeddedDocuments("ActiveEffect", [{
        name: item.name, img: item.img, origin: item.uuid, description: t("AZEROTH.Voidcaller.Face.Effect"),
        ...minuteSpan(actor), showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON?.ALWAYS ?? 2, flags: { [SCOPE]: { [FACE_FLAG]: { by: actor.uuid } } }
      }]);
      return [t("AZEROTH.Voidcaller.Face.Line", { name: actor.name, ward: R.faceBeneath.ward })];
    }
    case "voices": return [t("AZEROTH.Voidcaller.Voices.Line", { name: actor.name })];
    // 04's talents (agent VC-B): `effects/voidcaller-talents.mjs#landVcTalentUse`.
    case "talent": {
      const { landVcTalentUse } = await import("./voidcaller-talents.mjs");
      // The creatures the Use names (`workflows.useFeature` hands them): The Sleeper Stirs' area is centred on the first.
      return landVcTalentUse({ actor, item, plan, list });
    }
    default: return [];
  }
}

/* ------------------------------------------------------------------ */
/*  Brimming                                                            */
/* ------------------------------------------------------------------ */

/**
 * **BRIMMING, ASKED OFF A MURMUR GAIN THAT SPILLED** (02 §7: *When a gain would take your Murmur past its cap, it
 * rises to the cap and the rest is lost. Then make a Spirit Resilience Test against DC 10 plus twice your tier ...
 * once a round at most*). `gained` is the pool door's result (`adjustPool`'s `brimming`). Under the Face Beneath
 * the round's mark is taken and no Test is asked. Answers the posted prompt, `"free"`, or null.
 *
 * @param {Actor|null} actor
 * @param {object|null} gained
 */
export async function brimmingAfterGain(actor, gained) {
  if (!actor || gained?.ok === false || gained?.brimming !== true) return null;
  const combatant = combatantOf(actor);
  let asked = false;
  if (combatant?.isOwner) asked = (await combatant.markRoundOnce(BRIMMING_MARK))?.added !== true;
  const step = brimmingStep({ brimming: true, askedThisRound: asked, faceBeneath: faceStands(actor) });
  if (step === "none") return null;
  if (step === "free") {
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<p class="azeroth-drain">${esc(t("AZEROTH.Voidcaller.Brimming.Free", { name: actor.name }))}</p>`,
      flags: { [SCOPE]: { kind: "vcBrimmingFree" } } });
    return "free";
  }
  // **04's SPILL OVER** (agent VC-B): *you may choose an enemy within 30 feet of you to make a Test instead* - an offer
  // with two presses in place of the prompt (`effects/voidcaller-talents.mjs#spillOverOffer`).
  const { spillOverOffer } = await import("./voidcaller-talents.mjs");
  const spilled = await spillOverOffer(actor, gained);
  if (spilled) return spilled;
  const dc = brimmingDC(actor.system?.tier ?? 1);
  const { postPrompt } = await import("./prompts.mjs");
  return postPrompt(actor, {
    purpose: VC_PURPOSES.brimming, title: t("AZEROTH.Voidcaller.Brimming.Title"),
    text: t("AZEROTH.Voidcaller.Brimming.Text", { name: actor.name, lost: gained.overflow ?? 0, dc }),
    // `vcBrim` names this prompt as the spill's own card, for its picture (`voidcaller-feature-animations.mjs#voidcallerCardCue`).
    testLabel: t("AZEROTH.Voidcaller.Brimming.Test"), dc, resilience: "spirit", ownerSees: true, flags: { vcBrim: true }
  });
}

/* ------------------------------------------------------------------ */
/*  What a Test on a Voidcaller's card or prompt lands                  */
/* ------------------------------------------------------------------ */

/**
 * **A RESIST ROLLED AGAINST THE VOIDCALLER, LANDED** (from `dice/chat.mjs#rollResists`, on the client that rolled
 * it, which owns the creature). Every landing claims the card's press once a creature first (`claimCardPress`).
 *
 * @returns {Promise<string[]>}
 */
export async function voidcallerAfterResist({ message, actor, passed, purpose = "", linked = false } = {}) {
  const flags = message?.flags?.[SCOPE] ?? {};
  if (!actor) return [];
  const { claimCardPress } = await import("./card-presses.mjs");
  const once = async key => (await claimCardPress(message, { kind: "once", press: `vc-${key}-${String(actor.uuid).replace(/[^A-Za-z0-9]/g, "_")}` })).ok === true;
  const { inflictCondition } = await import("./inflict.mjs");
  const lines = [];
  // **BRIMMING** (*On a failure, you have no Reaction until the start of your next turn*).
  if (purpose === VC_PURPOSES.brimming) {
    if (passed || !(await once("brimming"))) return lines;
    const { loseReaction } = await import("./reaction-loss.mjs");
    const lost = await loseReaction({ victim: actor, by: actor, name: actor.name });
    const failures = Math.max(0, Math.trunc(Number(actor.getFlag(SCOPE, BRIMMING_FAILURES_FLAG))) || 0) + 1;
    await actor.update({ [`flags.${SCOPE}.${BRIMMING_FAILURES_FLAG}`]: failures, [`flags.${SCOPE}.${BRIMMED_FLAG}`]: { at: game.time?.worldTime ?? 0 } });
    lines.push(t(lost?.lost ? "AZEROTH.Voidcaller.Brimming.Failed" : "AZEROTH.Voidcaller.Brimming.FailedNoFight", { name: actor.name, n: failures }));
    return lines;
  }
  // **THE STANDING DREAD AND DREAD SPREADS** (a prompt carrying `vc {kind, by}`).
  if (purpose === VC_PURPOSES.dread) {
    const rec = flags.vc ?? {};
    const by = actorAt(rec.by);
    if (!by || !(await once(`dread-${rec.kind}`))) return lines;
    const out = dreadOutcome({ kind: rec.kind === "spreads" ? "dread" : rec.kind, passed, frightenedOfYou: frightenedOf(actor, by.uuid) });
    if (!out) return lines;
    const landing = await inflictCondition({ victim: actor, id: out.condition, by, name: actor.name,
      until: out.until === "endOfTurn" ? "endOfTurn" : "endOfNextTurnOrRound", marks: vcDreadMarks(dreadKindFeature(rec.kind), out.condition) });
    if (landing?.landed) lines.push(t("AZEROTH.Voidcaller.Dread.Landed", { name: actor.name, condition: conditionName(out.condition), by: by.name }));
    return lines;
  }
  // **UNSPEAKABLE'S DREADFUL** on a spell's card (*Each creature that fails a Resilience Test the spell asks of it is
  // also Frightened of you until the end of its next turn*).
  if (flags.kind === "spell" && flags.vcDreadful && linked) {
    const by = actorAt(flags.vcDreadful);
    if (!by || passed || !(await once("dreadful"))) return lines;
    const landing = await inflictCondition({ victim: actor, id: "frightened", by, name: actor.name, until: "endOfNextTurnOrRound",
      marks: vcDreadMarks(R.unspeakable.name, "frightened") });
    if (landing?.landed) lines.push(t("AZEROTH.Voidcaller.Dread.Landed", { name: actor.name, condition: conditionName("frightened"), by: by.name }));
    return lines;
  }
  // A feature card's own record (`vc {key, by}`).
  const rec = flags.kind === "feature" ? (flags.vc ?? null) : null;
  if (!rec || !linked) return lines;
  const by = actorAt(rec.by);
  if (!by) return lines;
  if (rec.key === "truth") {
    // *On a success it is Frightened of you until the end of its next turn* (the failure's Stun is the card's own).
    if (!passed || !(await once("truth"))) return lines;
    const landing = await inflictCondition({ victim: actor, id: "frightened", by, name: actor.name, until: "endOfNextTurnOrRound",
      marks: vcDreadMarks(R.unbearableTruth.name, "frightened") });
    if (landing?.landed) lines.push(t("AZEROTH.Voidcaller.Dread.Landed", { name: actor.name, condition: conditionName("frightened"), by: by.name }));
    return lines;
  }
  if (rec.key === "hear") {
    if (!(await once("hear"))) return lines;
    // *The GM answers truthfully, in a few words* - the GM's call (D2 §12), whispered to the GMs and the asker.
    const owners = game.users.filter(u => u.isGM || by.testUserPermission(u, "OWNER")).map(u => u.id);
    const text = passed
      ? t("AZEROTH.Voidcaller.Hear.Passed", { name: actor.name, by: by.name })
      : t("AZEROTH.Voidcaller.Hear.Failed", { name: actor.name, by: by.name, question: (rec.questions ?? [rec.question]).map(q => t(`AZEROTH.Voidcaller.Hear.Question.${q}`)).join("; ") });
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: by }), whisper: owners, content: `<p class="azeroth-drain">${esc(text)}</p>`,
      flags: { [SCOPE]: { kind: "vcHear", passed: passed === true, question: rec.question ?? null } } });
    lines.push(text);
    return lines;
  }
  if (rec.key === "voices") {
    // *On a failure, it makes the attack against another creature of your choice within its reach or range ... If
    // no other creature is there, the attack is lost*: the attacker is marked until the end of its turn, and the attack
    // doors read the mark, ask the Voidcaller's answerer for the creature and strike it (`effects/voices-turn.mjs`,
    // FIX-2 M3, D-2526, closing O-903's retarget half); the attack's roll spends the mark.
    if (passed || !(await once("voices"))) return lines;
    const { untilEndOfTurn } = await import("./durations.mjs");
    const span = untilEndOfTurn(actor) ?? {};
    await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: t("AZEROTH.Voidcaller.Voices.Effect"), img: "icons/svg/daze.svg", origin: by.uuid, description: t("AZEROTH.Voidcaller.Voices.EffectText", { by: by.name }),
      ...span, showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON?.ALWAYS ?? 2, flags: { [SCOPE]: { [TURNED_FLAG]: { by: by.uuid } } }
    }]);
    const text = t("AZEROTH.Voidcaller.Voices.Turned", { name: actor.name, by: by.name });
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: by }), content: `<p class="azeroth-drain">${esc(text)}</p>`, flags: { [SCOPE]: { kind: "vcTurned" } } });
    lines.push(text);
  }
  return lines;
}

/* ------------------------------------------------------------------ */
/*  The standing dread, at a turn's start                               */
/* ------------------------------------------------------------------ */

/**
 * **AS A TURN STARTS** (from `AzerothCombat#_onStartTurn`, on the active GM's client): the Voidcaller's own Brimmed
 * chip is cleared (its Reaction is back), and every Voidcaller in the fight whose Face Beneath or A Thousand Eyes
 * stands asks the creature starting its turn for its Spirit Test where it is an enemy in reach, with a mind.
 *
 * @param {Combatant} combatant
 */
export async function voidcallerTurnStart(combatant) {
  const actor = combatant?.actor ?? null;
  const fight = combatant?.combat ?? combatant?.parent ?? null;
  if (!actor || !fight) return;
  if (actor.getFlag(SCOPE, BRIMMED_FLAG)) await actor.unsetFlag(SCOPE, BRIMMED_FLAG);
  // **04's TALENTS AS A TURN STARTS** (agent VC-B): Creeping Horror, What It Sees in You, the flights, Mouths in the
  // Ground, Pulled Under's lost turn and Eyes in the Walls (`effects/voidcaller-talents.mjs#vcTalentsTurnStart`).
  try {
    const { vcTalentsTurnStart } = await import("./voidcaller-talents.mjs");
    await vcTalentsTurnStart(combatant);
  } catch (err) {
    console.warn("azeroth-rpg | the Voidcaller's talents at a turn's start", err);
  }
  if (hasNoMind(actor.system)) return;
  const token = combatant.token?.object ?? null;
  if (!token) return;
  const { creaturesInArea, creaturesWithin } = await import("../canvas/engaged.mjs");
  const { postPrompt } = await import("./prompts.mjs");
  for (const other of fight.combatants ?? []) {
    const vc = other.actor;
    if (!vc || vc.uuid === actor.uuid) continue;
    const face = faceStands(vc);
    const eyes = standing(vc, EYES_FLAG)?.flags?.[SCOPE]?.[EYES_FLAG] ?? null;
    if (!face && !eyes) continue;
    // The one law asks (`standingDreadAsks`, FIX-2): the Face's row measured from the Voidcaller as an enemy, the
    // Eyes' from the area's point, and the Face's *can see you* off the board's sight line (`seesToken`, m3).
    const faceRow = face ? (creaturesWithin(vc, R.faceBeneath.feet, { who: "enemy" }).find(r => r.token === token) ?? null) : null;
    const eyesRow = eyes?.centre && eyes.centre.sceneId === token.document?.parent?.id
      ? ((creaturesInArea(vc, { who: "enemy", origin: "point", feet: eyes.radius ?? R.thousandEyes.radius }, { point: eyes.centre }) ?? []).find(r => r.token === token) ?? null)
      : null;
    if (!faceRow && !eyesRow) continue;
    const vcToken = vc.getActiveTokens?.(true)?.[0] ?? null;
    const { seesToken } = await import("../canvas/sight-line.mjs");
    const kinds = standingDreadAsks({
      enemy: true, mindless: false, hidden: token.document?.hidden === true,
      sees: faceRow && vcToken ? seesToken(token, vcToken) : true,
      face: Boolean(faceRow), faceFeet: faceRow?.feet ?? null,
      eyes: Boolean(eyesRow), eyesFeet: eyesRow?.feet ?? null, eyesRadius: eyes?.radius ?? R.thousandEyes.radius
    });
    const dc = vc.system?.spellDC ?? vc.system?.spells?.dc ?? null;
    for (const kind of kinds) {
      await postPrompt(actor, {
        purpose: VC_PURPOSES.dread, title: t(`AZEROTH.Voidcaller.Dread.Title.${kind}`, { by: vc.name }),
        text: t(`AZEROTH.Voidcaller.Dread.Text.${kind}`, { name: actor.name, by: vc.name }),
        testLabel: t("AZEROTH.Voidcaller.Dread.Test"), dc, resilience: "spirit", flags: { vc: { kind, by: vc.uuid } }
      });
    }
  }
}

/* ------------------------------------------------------------------ */
/*  Dread Spreads                                                       */
/* ------------------------------------------------------------------ */

/**
 * **DREAD SPREADS' OFFER** (*Once a round, when a creature becomes Frightened of you, you may spend 1 Murmur*): from
 * the condition door's landing, where it ADDED a Voidcaller who holds the feature to a Frightened's `laidBy`. A card
 * whose button only that Voidcaller's owner sees (`data-reaction-owner`); the press is judged again.
 *
 * @param {{victim: Actor, byUuid: string}} o
 */
export async function dreadSpreadsOffer({ victim, byUuid } = {}) {
  const by = actorAt(byUuid);
  if (!victim || !by?.hasFeature?.(R.dreadSpreads.name) || murmurOf(by) < R.dreadSpreads.cost) return null;
  const token = victim.getActiveTokens?.(true)?.[0] ?? null;
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: by }),
    content: await offerContent({ title: R.dreadSpreads.name, name: by.name, ownerUuid: by.uuid, press: "spreads",
      text: t("AZEROTH.Voidcaller.Spreads.Offer", { name: victim.name, by: by.name, n: R.dreadSpreads.cost, feet: R.dreadSpreads.feet }),
      button: t("AZEROTH.Voidcaller.Spreads.Button") }),
    flags: { [SCOPE]: { kind: "vcSpreads", vcSpreads: { by: by.uuid, victim: victim.uuid, tokenId: token?.id ?? null, sceneId: token?.document?.parent?.id ?? null } } }
  });
}

/* ------------------------------------------------------------------ */
/*  The Long Rest                                                       */
/* ------------------------------------------------------------------ */

/**
 * **THE VOIDCALLER'S LONG REST** (from `AzerothActor#longRest`, after Listening Too Long's Test): the Brimming
 * failures and Hear the Dark's creatures cleared, then Unheard's offer, after every Test the rest asked.
 *
 * @param {Actor} actor
 */
export async function voidcallerLongRest(actor) {
  if (!actor || actor.type !== "character") return null;
  const clear = {};
  if (actor.getFlag(SCOPE, BRIMMING_FAILURES_FLAG)) clear[`flags.${SCOPE}.${BRIMMING_FAILURES_FLAG}`] = 0;
  if ((actor.getFlag(SCOPE, HEARD_FLAG) ?? []).length) clear[`flags.${SCOPE}.${HEARD_FLAG}`] = [];
  if (Object.keys(clear).length) await actor.update(clear);
  // 04's Eye of C'Thun, Marked by Dread and Swallow the Spell end at the Long Rest (agent VC-B).
  await (await import("./voidcaller-talents.mjs")).vcTalentsLongRest(actor).catch(err => console.warn("azeroth-rpg | the Voidcaller's talents at a Long Rest", err));
  if (!actor.hasFeature?.(R.unheard.name)) return null;
  const value = Math.max(0, Math.trunc(Number(actor.system?.corruption?.void)) || 0);
  if (unheardChoices({ tier: actor.system?.tier ?? 1, value }).length < 2) return null;
  const owners = game.users.filter(u => u.isGM || actor.testUserPermission(u, "OWNER")).map(u => u.id);
  const card = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }), whisper: owners,
    content: await offerContent({ title: R.unheard.name, name: actor.name, ownerUuid: actor.uuid, press: "unheard",
      text: t("AZEROTH.Voidcaller.Unheard.Offer", { name: actor.name, value, n: Math.min(actor.system?.tier ?? 1, value) }),
      button: t("AZEROTH.Voidcaller.Unheard.Button") }),
    flags: { [SCOPE]: { kind: "vcUnheard", vcUnheard: { actor: actor.uuid } } }
  });
  if (card) await actor.setFlag(SCOPE, UNHEARD_OFFER_FLAG, card.id);
  return card;
}

/* ------------------------------------------------------------------ */
/*  The cards' presses                                                  */
/* ------------------------------------------------------------------ */

/**
 * **A VOIDCALLER CARD'S PRESS** (`dice/chat.mjs#CARD_ACTIONS.voidcallerCard`), judged again at the press.
 *
 * @param {HTMLElement} button
 * @param {ChatMessage} message
 */
export async function vcCardPress(button, message) {
  const press = button?.dataset?.vcPress ?? "";
  const flags = message?.flags?.[SCOPE] ?? {};
  if (press === "unheard") return unheardPress(message, flags.vcUnheard ?? null);
  if (press === "spreads") return spreadsPress(message, flags.vcSpreads ?? null);
  // 04's Lost Thread, Spill Over and Swallow the Spell (agent VC-B).
  if (flags.vcTalent) return (await import("./voidcaller-talents.mjs")).vcTalentPress(button, message);
  return null;
}

/** **UNHEARD**, pressed: the one chooser, 0 to the tier, then the lowering (at 20 too). The latest offer only. */
export async function unheardPress(message, rec, { points = null } = {}) {
  const actor = actorAt(rec?.actor);
  if (!actor?.isOwner) return refuse("AZEROTH.Voidcaller.Unheard.NotYours");
  if (actor.getFlag(SCOPE, UNHEARD_OFFER_FLAG) !== message.id) return refuse("AZEROTH.Voidcaller.Unheard.Stale", { name: actor.name });
  const value = Math.max(0, Math.trunc(Number(actor.system?.corruption?.void)) || 0);
  const choices = unheardChoices({ tier: actor.system?.tier ?? 1, value });
  let n = points;
  if (n === null) {
    const item = actor.items.find(i => i.type === "feature" && i.name === R.unheard.name) ?? { id: message.id, name: R.unheard.name };
    const picked = await game.system.azeroth.workflows.chooseOption(item, choices.map(c => ({ key: String(c), name: t("AZEROTH.Voidcaller.Unheard.Choice", { n: c }), description: "" })), null,
      { prompt: t("AZEROTH.Voidcaller.Unheard.Prompt", { name: actor.name, value }) });
    if (!picked) return null;
    n = Number(picked.key);
  }
  if (!choices.includes(n)) return refuse("AZEROTH.Voidcaller.Unheard.TooMany", { name: actor.name });
  const { claimCardPress } = await import("./card-presses.mjs");
  if (!(await claimCardPress(message, { kind: "once", press: "unheard" })).ok) return refuse("AZEROTH.Voidcaller.Unheard.Taken", { name: actor.name });
  await actor.unsetFlag(SCOPE, UNHEARD_OFFER_FLAG);
  if (n === 0) return { from: value, to: value, lost: 0 };
  const done = await game.system.azeroth.workflows.reduceCorruption(actor, { track: "void", points: n, occasion: "unheard", endedToo: true });
  if (done && !done.refused) ui.notifications?.info(t("AZEROTH.Voidcaller.Unheard.Lowered", { name: actor.name, from: done.from, to: done.to }));
  return done;
}

/** **DREAD SPREADS**, pressed: once a round, 1 Murmur, then the Tests of every other enemy within 10 feet. */
async function spreadsPress(message, rec) {
  const by = actorAt(rec?.by);
  if (!by?.isOwner) return refuse("AZEROTH.Voidcaller.Spreads.NotYours");
  if (murmurOf(by) < R.dreadSpreads.cost) return refuse("AZEROTH.Voidcaller.Refuse.murmur", { name: R.dreadSpreads.name, n: R.dreadSpreads.cost });
  const scene = game.scenes.get(rec.sceneId ?? "") ?? null;
  const from = scene?.id === canvas?.scene?.id ? (canvas.tokens.get(rec.tokenId ?? "") ?? null) : null;
  if (!from) return refuse("AZEROTH.Voidcaller.Spreads.NoToken");
  const combatant = combatantOf(by);
  if (combatant?.isOwner && (await combatant.markRoundOnce(SPREADS_MARK))?.added !== true) return refuse("AZEROTH.Voidcaller.Spreads.Round", { name: by.name });
  const { claimCardPress } = await import("./card-presses.mjs");
  if (!(await claimCardPress(message, { kind: "once", press: "spreads" })).ok) return refuse("AZEROTH.Voidcaller.Spreads.Taken");
  const { creaturesWithin } = await import("../canvas/engaged.mjs");
  // The one law picks (`dreadSpreadsTargets`, FIX-2): each other enemy within 10 feet with a mind *that can see it*,
  // the sight read off the board from each to the frightened creature (`seesToken`, m3). Judged before the payment.
  const { seesToken } = await import("../canvas/sight-line.mjs");
  const within = creaturesWithin(by, R.dreadSpreads.feet, { from, who: "enemy", except: [from.id] });
  const chosen = new Set(dreadSpreadsTargets({ frightenedId: from.id, others: within.map(r => ({
    id: r.token.id, enemy: true, feet: r.feet, mindless: hasNoMind(r.actor.system), hidden: !seesToken(r.token, from)
  })) }));
  const near = within.filter(r => chosen.has(r.token.id));
  // The spread's picture rides the Murmur write that pays for it (slice VC-D): from the frightened creature to each
  // enemy it asks (`voidcaller-feature-animations.mjs#spreadCue`).
  const ref = tok => ({ sceneId: tok?.document?.parent?.id ?? null, tokenId: tok?.id ?? null });
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const paid = await adjustPool(by, { kind: "momentum", name: MURMUR }, -R.dreadSpreads.cost,
    { need: true, options: withVcCues({}, spreadCue({ from: ref(from), targets: near.map(r => ref(r.token)) })) });
  if (!paid?.ok) return refuse("AZEROTH.Voidcaller.Refuse.murmur", { name: R.dreadSpreads.name, n: R.dreadSpreads.cost });
  const { postPrompt } = await import("./prompts.mjs");
  const dc = by.system?.spellDC ?? by.system?.spells?.dc ?? null;
  for (const r of near) {
    await postPrompt(r.actor, {
      purpose: VC_PURPOSES.dread, title: t("AZEROTH.Voidcaller.Dread.Title.spreads", { by: by.name }),
      text: t("AZEROTH.Voidcaller.Dread.Text.spreads", { name: r.token.name ?? r.actor.name, by: by.name }),
      testLabel: t("AZEROTH.Voidcaller.Dread.Test"), dc, resilience: "spirit", flags: { vc: { kind: "spreads", by: by.uuid } }
    });
  }
  ui.notifications?.info(t("AZEROTH.Voidcaller.Spreads.Spread", { by: by.name, n: near.length }));
  return near.map(r => r.actor);
}
