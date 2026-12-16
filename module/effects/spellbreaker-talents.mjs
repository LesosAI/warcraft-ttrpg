/**
 * **THE SPELLBREAKER'S TALENTS, AS DOORS** (04-TALENTS's Magebane, Nullblade and Violet Warden; the three-classes plan,
 * agent SB-B). The law is `rules/spellbreaker-talents.mjs`; the class features this module leans on are SB-A's
 * (`effects/spellbreaker-features.mjs`), and each of their doors asks this module at ONE named seam:
 *
 * - **Feedback Strike** (`sbFeedbackTalents`, `sbFeedbackAfter`): Deep Burn's Power, Overdraw's Arcane, Mana Tap's Mana.
 * - **Spellstrike** (`sbStrikeTalents`): Turned Magic, Brimming Steel, Piercing Return, Twin Schools, Edge of Nothing.
 * - **A weapon hit** (`sbHitTalents`): Hunt the Caster's damage, Silencing Strike's offer, Spell Snatch, Edge of
 *   Nothing's effect ended.
 * - **Arcane Siphon** (`sbSiphonTalents`, `sbSiphonAfter`, `sbStepOffers`): Ready Catch, Weave Reader's Boon, Recoil,
 *   Hardened by Magic, Magic Eater, Step Into the Spell, Bastion of Dalaran.
 * - **A cast** (`sbTalentsOnCast`): Weave Reader's whisper, Caster's Pursuit, Answering Ward's offer.
 * - **A Resist** (`sbResistLines`, `sbAfterResistTest`, `sbTalentAfterResist`): Spellproof Mind, Answering Ward,
 *   Silencing Strike's and Bound Thrall's Bane, Break the Caster's outcome.
 * - **A Use a talent grants** (`judgeSbTalentUse`, `landSbTalentUse`): Silencing Strike, Break the Caster, Release the
 *   Hoard, Lend the Charge, Bastion of Dalaran, Shield of Dalaran - judged whole before anything is paid (D-768).
 * - **The cast's price and its Test** (`nullPresenceFor`, `deadZoneLine`, `sbShieldCheck`).
 *
 * Every write on a creature this client does not own goes through `SB_TALENTS_QUERY`, with `gmAbsentFor` asked first.
 */

import { AZEROTH } from "../config.mjs";
import {
  ANSWERING_WARD, BASTION_OF_DALARAN, BOUND_THRALL, BREAK_THE_CASTER, CASTERS_PURSUIT, CIRCLE_KEEPER, ANCHOR_THE_CIRCLE,
  DEAD_ZONE, DEEP_BURN, EDGE_OF_NOTHING, HARDENED_BY_MAGIC, HUNGERING_STEEL, HUNT_THE_CASTER, LEND_THE_CHARGE, MAGIC_EATER,
  MANA_TAP, NULL_PRESENCE, OVERDRAW, RECOIL, RELEASE_THE_HOARD, SB_CLASS, SHIELD_OF_DALARAN, SILENCING_STRIKE, SPELLPROOF_MIND,
  SPELL_SNATCH, STEP_INTO_THE_SPELL, WARDING_DRILL, WEAVE_READER, breakOutcome, deadZoneBanes, hoardDamage, huntDamage,
  huntTheCasterHolds, lendWard, manaTapGain, nullPresenceMore, patchSums, pursuitFeet, recoilDamage, sbRankOfItems, shieldMeets,
  spellproofRefuses, stepIntoFeet, wardRaise, heldTotal, BRACED_AGAINST_MAGIC, bracedLess, steppedRow
} from "../rules/spellbreaker-talents.mjs";
import { SPELLCHARGE, SPELLCHARGE_SCHOOLS, chargeSchool, recordFor } from "../rules/spellcharge.mjs";
import { gmAbsentFor } from "../rules/gm-writes.mjs";

/** The query every talent write on another client's creature asks through (`module/queries.mjs`). */
export const SB_TALENTS_QUERY = "azeroth-rpg.spellbreakerTalents";

/** The hit a Silencing Strike may answer: `{targetUuid, at}` on the Spellbreaker, one a hit. */
export const SB_HIT_FLAG = "sbTalentHit";

/** Where a Step Into the Spell or a Bastion made the Spellbreaker the spell's target: `{[cast]: allyUuid}` on the caster's card. */
export const STEPPED_FLAG = "sbStepped";

const SCOPE = "azeroth-rpg";
const int = v => Math.trunc(Number(v)) || 0;
const values = c => [...(c?.values?.() ?? c ?? [])];
const t = (key, data = {}) => globalThis.game?.i18n?.format?.(key, data) ?? key;
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
const get = uuid => { try { return uuid ? fromUuidSync(uuid) : null; } catch { return null; } };
const now = () => Number(globalThis.game?.time?.worldTime) || 0;
const tierOf = actor => Math.min(4, Math.max(1, int(actor?.system?.tier) || 1));
const tokenOf = actor => actor?.getActiveTokens?.(true)?.[0] ?? null;
const schoolName = s => game.i18n.localize(AZEROTH.schools?.[s] ?? AZEROTH.spellSchools?.[s] ?? s ?? "");
const noGM = actor => gmAbsentFor({ owned: [actor?.isOwner === true], isGM: game.user?.isGM === true, gmActive: Boolean(game.users?.activeGM) });
const ownersOf = actor => (game.users?.contents ?? []).filter(u => actor?.testUserPermission?.(u, "OWNER")).map(u => u.id);

/** A Spellbreaker talent's rank on an actor, by identifier and class. */
export const rankOf = (actor, talent) => sbRankOfItems(values(actor?.items), talent.identifier ?? talent);

/** Whether an actor is a character holding the Spellbreaker class. */
const isSb = actor => actor?.type === "character" && values(actor?.items).some(i => i.type === "class" && (i.system?.identifier === "spellbreaker" || i.name === SB_CLASS));

/** The patches on one of 02's features, summed (`patchRowsOf` through the actor's own sources, D-773). */
async function patchesOn(actor, feature) {
  const { patchRowsOf } = await import("../rules/class-talents.mjs");
  return patchSums(patchRowsOf(actor?.patchSources?.() ?? [], feature));
}

function refuse(key, data = {}) {
  ui.notifications?.warn(t(key, data));
  return null;
}

/** The one chooser, or the Quench seam SB-A already exposes (`setSpellbreakerPick`). */
async function choose(kind, subject, options, prompt) {
  const { chooseSpellbreakerKey } = await import("./spellbreaker-features.mjs");
  return chooseSpellbreakerKey(kind, subject, options, { prompt });
}

/** The Spellcharge record an actor holds. */
function chargeOf(actor) {
  const pool = (actor?.system?.momenta ?? []).find(p => p?.name === SPELLCHARGE) ?? null;
  return pool ? { value: int(pool.value), record: recordFor(int(pool.value), pool.schools ?? null) } : null;
}

/** A feet measure footprint to footprint, or null where either is off the board. */
async function feetBetween(a, b) {
  const ta = tokenOf(a);
  const tb = tokenOf(b);
  if (!ta || !tb || ta.document.parent?.id !== tb.document.parent?.id) return null;
  const { feetApart } = await import("../canvas/footprints.mjs");
  return feetApart(ta.document, tb.document);
}

/** Whether `other` is an enemy (or ally) of `actor` on the board (`creaturesWithin`'s one reading). */
async function sideOf(actor, other, who) {
  const at = tokenOf(other);
  if (!at) return false;
  const { creaturesWithin } = await import("../canvas/engaged.mjs");
  return creaturesWithin(actor, 1e6, { who }).some(r => r.token?.id === at.id);
}

/** Every Spellbreaker character on the viewed scene holding a talent, with its rank and token. */
function sbsOnScene(talent) {
  const out = [];
  for (const tok of values(globalThis.canvas?.scene?.tokens)) {
    const a = tok.actor;
    if (!a || a.type !== "character") continue;
    const rank = rankOf(a, talent);
    if (rank > 0) out.push({ actor: a, token: tok, rank });
  }
  return out.sort((x, y) => String(x.actor.id).localeCompare(String(y.actor.id)));
}

/** A whispered card with one press, the Spellbreaker's owner the audience (`data-reaction-owner`, D-779). */
async function offerCard(sb, { title, line, press, label, flags, extra = "" }) {
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: sb }), whisper: ownersOf(sb),
    content: `<div class="azeroth azeroth-card azeroth-card-feature"><div class="azeroth-card-body"><p class="azeroth-card-line azeroth-fired"><span>${esc(title)}</span></p><p class="azeroth-card-line">${esc(line)}</p></div>`
      + (press ? `<div class="azeroth-card-actions" data-reaction-owner="${esc(sb.uuid)}">${extra || `<button type="button" data-action="spellbreakerCard" data-sb-press="${esc(press)}">${esc(label)}</button>`}</div>` : "") + "</div>",
    flags: { [SCOPE]: { kind: "spellbreakerCard", ...flags } }
  });
}

/** A Ward effect of some schools, until a span, laid on a creature here or through the GM. */
async function layWard(by, target, { name, schools, amount, until, flag = null }) {
  const { wardChanges } = await import("../rules/class-talents.mjs");
  const data = {
    name, img: "icons/magic/defensive/shield-barrier-glowing-blue.webp", origin: by.uuid,
    ...(until ?? {}), showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS,
    system: { changes: wardChanges({ schools, amount }) },
    flags: { [SCOPE]: { sbTalentWard: { by: by.uuid, name }, ...(flag ? { [flag]: { by: by.uuid } } : {}) } }
  };
  if (target.isOwner) {
    await target.createEmbeddedDocuments("ActiveEffect", [data]);
    return true;
  }
  if (noGM(target)) return false;
  const done = await game.users.activeGM.query(SB_TALENTS_QUERY, { act: "ward", byUuid: by.uuid, targetUuid: target.uuid, data }, { timeout: 10000 }).catch(() => null);
  return done?.ok === true;
}

/* ------------------------------------------------------------------ */
/*  Feedback Strike                                                     */
/* ------------------------------------------------------------------ */

/**
 * **WHAT FEEDBACK STRIKE'S PATCHES ADD** (Deep Burn, Overdraw, Mana Tap), read BEFORE the hit's Spellcharge is gained,
 * since Overdraw counts *the Spellcharge you hold before this hit gives you any*.
 *
 * @returns {Promise<{burn: number, overdraw: {tier: number, held: number}|null, manaTap: number}>}
 */
export async function sbFeedbackTalents(actor) {
  const sums = await patchesOn(actor, "Feedback Strike");
  const burn = 1 + int(sums.burn);
  const overdraw = sums.overdraw ? { tier: tierOf(actor), held: heldTotal(chargeOf(actor)?.record ?? {}) } : null;
  return { burn, overdraw, manaTap: int(sums.manaTap) };
}

/** Mana Tap's Mana once the Power is lost (*you regain 1 Mana per rank*). Answers a line, or null. */
export async function sbFeedbackAfter(actor, burned, tal) {
  const gain = manaTapGain(burned?.lost, tal?.manaTap ?? 0);
  if (!gain) return null;
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const moved = await adjustPool(actor, { kind: "power", name: "mana" }, gain);
  const n = Math.max(0, int(moved?.after) - int(moved?.before));
  return t("AZEROTH.SbTalent.ManaTap", { name: actor.name, n, talent: MANA_TAP.name });
}

/* ------------------------------------------------------------------ */
/*  Spellstrike                                                         */
/* ------------------------------------------------------------------ */

/**
 * **WHAT SPELLSTRIKE'S PATCHES ADD** (Turned Magic's damage, Brimming Steel's reach, Piercing Return's and Edge of
 * Nothing's pierce, Twin Schools' second school). Edge of Nothing's *ignores all Ward* is a pierce no Ward reaches.
 */
export async function sbStrikeTalents(actor) {
  const sums = await patchesOn(actor, "Spellstrike");
  return {
    plus: int(sums.plus), more: int(sums.more),
    pierce: sums.pierceAll ? EDGE_OF_NOTHING.pierce : int(sums.pierce),
    twin: Boolean(sums.twin), edge: Boolean(sums.edge)
  };
}

/**
 * **BOUND THRALL ON CONTROL MAGIC** (*Your Control Magic reaches 60 feet ... At rank 2, keeping the creature costs no
 * Spellcharge*): the reach and the free keep off the feature's patch. The Bane is the card's (`sbResistLines`).
 *
 * @returns {Promise<{reach: number|null, freeKeep: boolean}>}
 */
export async function sbControlTalents(actor) {
  const sums = await patchesOn(actor, "Control Magic");
  return { reach: sums.reach ? BOUND_THRALL.feet : null, freeKeep: int(sums.freeKeep) >= BOUND_THRALL.freeKeepRank };
}

/* ------------------------------------------------------------------ */
/*  A weapon hit                                                        */
/* ------------------------------------------------------------------ */

/** Whether a creature is Sustaining a spell (its `sustaining` entries, D-756). */
function sustains(actor) {
  const list = actor?.getFlag?.(SCOPE, "sustaining");
  return Array.isArray(list) ? list.length > 0 : Boolean(list && Object.keys(list).length);
}

/** The Spellbreaker's place in its fight, for Hunt the Caster's *since the end of your last turn*. */
function fightOf(actor) {
  const fight = actor?.activeFight?.() ?? null;
  if (!fight?.started) return null;
  const mine = fight.getCombatantsByActor(actor)?.[0] ?? null;
  const place = mine ? fight.turns.findIndex(c => c.id === mine.id) : -1;
  return place >= 0 ? { id: fight.id, round: fight.round, place } : null;
}

/**
 * **WHAT A SPELLBREAKER'S WEAPON HIT DOES FOR ITS TALENTS** (from SB-A's `spellbreakerOnHit`, after Feedback Strike
 * and Spellstrike): Hunt the Caster's damage on the blow, Silencing Strike's offer, Spell Snatch's Transference, and
 * Edge of Nothing's effect ended where Spellstrike struck. Answers fired rows.
 */
export async function sbHitTalents({ actor, victim, name, row = null, fired = [] } = {}) {
  const out = [];
  if (!actor || !victim || !isSb(actor)) return out;
  const hunt = rankOf(actor, HUNT_THE_CASTER);
  if (hunt > 0) {
    const record = victim.getFlag?.(SCOPE, "lastCast") ?? null;
    if (huntTheCasterHolds({ record, sustaining: sustains(victim), fight: fightOf(actor), now: now() })) {
      const n = huntDamage(hunt);
      out.push({ key: "talent", name: HUNT_THE_CASTER.name, text: t("AZEROTH.SbTalent.Hunt", { n, target: name }), extraDamage: n });
    }
  }
  if (actor.isOwner) await actor.setFlag(SCOPE, SB_HIT_FLAG, { targetUuid: victim.uuid, at: now(), turn: turnKey(actor) });
  const struck = (fired ?? []).find(f => f?.sbSchool) ?? null;
  if (struck && (await sbStrikeTalents(actor)).edge) {
    const line = await edgeOfNothing(actor, victim, name);
    if (line) out.push({ key: "talent", name: EDGE_OF_NOTHING.name, text: line });
  }
  if (rankOf(actor, SILENCING_STRIKE) > 0) {
    const line = await silencingStrike(actor, victim, { row, name });
    if (line) out.push({ key: "talent", name: SILENCING_STRIKE.name, text: line });
  }
  const snatch = (await patchesOn(actor, "Transference")).snatch;
  if (snatch) {
    const line = await spellSnatch(actor, victim, name);
    if (line) out.push({ key: "talent", name: SPELL_SNATCH.name, text: line });
  }
  return out;
}

/** The turn as a key (`fight:round:turn`, or the world's second out of a fight). */
function turnKey(actor) {
  const fight = actor?.activeFight?.() ?? null;
  return fight?.started ? `${fight.id}:${fight.round}:${fight.turn}` : `t${now()}`;
}

/** Once a round, on the combatant's record, or a round of the world's clock out of a fight. */
async function claimRound(actor, key) {
  const fight = actor.activeFight?.() ?? null;
  const mine = fight?.started ? (fight.getCombatantsByActor(actor)?.[0] ?? null) : null;
  if (mine) return (await mine.markRoundOnce(key))?.added === true;
  const flag = `${key}At`;
  const last = Number(actor.getFlag?.(SCOPE, flag));
  if (Number.isFinite(last) && now() - last < 6 && now() >= last) return false;
  if (actor.isOwner) await actor.setFlag(SCOPE, flag, now());
  return true;
}

/**
 * **SILENCING STRIKE** (*When your weapon attack hits, you may spend 2 Spellcharge ...*): asked yes or no on the hit,
 * judged first (2 Spellcharge held), then the talent's own Use pressed with the creature struck (`useFeature`,
 * `freeAction`), whose card carries the Spirit Resilience Test and the Silenced its failure lays. The Use pays the
 * Spellcharge in its landing.
 */
export async function silencingStrike(actor, victim, { row = null, name = "" } = {}) {
  if ((chargeOf(actor)?.value ?? 0) < SILENCING_STRIKE.spellcharge) return null;
  const item = values(actor.items).find(i => i.type === "feature" && i.name === SILENCING_STRIKE.name) ?? null;
  if (!item) return null;
  const options = [
    { key: "no", name: t("AZEROTH.SbTalent.Silence.No"), description: "" },
    { key: "yes", name: t("AZEROTH.SbTalent.Silence.Yes", { n: SILENCING_STRIKE.spellcharge, target: name }), description: "" }
  ];
  const key = await choose("silencingStrike", item, options, t("AZEROTH.SbTalent.Silence.Prompt", { target: name }));
  if (key !== "yes") return null;
  const { targetSnapshots } = await import("../applications/roll-dialog.mjs");
  const tok = tokenOf(victim);
  const targets = row ? [row] : (tok ? targetSnapshots([tok]) : []);
  await game.system.azeroth.workflows.useFeature({ actor, item, targets, freeAction: true });
  return null;
}

/**
 * **SPELL SNATCH** (*Once a round, when your weapon attack hits a creature, you may use Transference on an effect that
 * creature carries without spending a Half-Action. You still pay its Mana, and the hit takes the place of its Casting
 * Test*): the effect chosen through the one chooser (none first), the once claimed, 2 Mana paid, then Transference's own
 * move to the Spellbreaker (MY READING: Transference names a second creature within 30 feet, and the Snatch moves the
 * effect to the Spellbreaker, since the text names no second creature).
 */
export async function spellSnatch(actor, victim, name) {
  const { movableSpellEffects, transferEffect } = await import("./spellbreaker-features.mjs");
  const effects = movableSpellEffects(victim);
  if (!effects.length) return null;
  const { TRANSFERENCE } = await import("../rules/spellbreaker-features.mjs");
  const mana = int((actor.poolSnapshot?.() ?? []).find(p => p.kind === "power" && p.name === "mana")?.value);
  if (mana < TRANSFERENCE.mana) return t("AZEROTH.SbTalent.Snatch.NoMana", { n: TRANSFERENCE.mana });
  const item = values(actor.items).find(i => i.type === "feature" && i.name === TRANSFERENCE.feature) ?? { id: "transference", name: TRANSFERENCE.feature };
  const options = [{ key: "none", name: t("AZEROTH.SbTalent.Snatch.None"), description: "" }, ...effects.map(e => ({ key: e.id, name: e.name, description: "" }))];
  const key = await choose("spellSnatch", item, options, t("AZEROTH.SbTalent.Snatch.Prompt", { target: name }));
  const effect = effects.find(e => e.id === key) ?? null;
  if (!effect) return null;
  if (!(await claimRound(actor, SPELL_SNATCH.mark))) return t("AZEROTH.SbTalent.Snatch.Used");
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const paid = await adjustPool(actor, { kind: "power", name: "mana" }, -TRANSFERENCE.mana, { need: true });
  if (!paid.ok) return t("AZEROTH.SbTalent.Snatch.NoMana", { n: TRANSFERENCE.mana });
  const lines = await transferEffect(actor, { from: { actor: victim, row: { name } }, to: { actor, row: { name: actor.name } }, effectId: effect.id, enemyFrom: false, enemyTo: false });
  return [t("AZEROTH.SbTalent.Snatch.Done", { effect: effect.name, target: name, n: TRANSFERENCE.mana }), ...(lines ?? [])].join(" ");
}

/**
 * **EDGE OF NOTHING** (*Once a round, when Spellstrike deals damage, you may also end one effect a spell laid on the
 * target and gain 1 Spellcharge of its school*): asked at the hit (MY READING: the Spellstrike's damage is dealt by the
 * hit), the effect chosen, the round claimed, the effect ended on its owner's client or the GM's, the point gained.
 */
async function edgeOfNothing(actor, victim, name) {
  const { movableSpellEffects, gainSpellcharge, effectSchoolOf } = await import("./spellbreaker-features.mjs");
  const effects = movableSpellEffects(victim);
  if (!effects.length) return null;
  if (!victim.isOwner && noGM(victim)) return t("AZEROTH.SbTalent.NoGM");
  const options = [{ key: "none", name: t("AZEROTH.SbTalent.Edge.None"), description: "" }, ...effects.map(e => ({ key: e.id, name: e.name, description: "" }))];
  const item = { id: EDGE_OF_NOTHING.identifier, name: EDGE_OF_NOTHING.name, img: "icons/magic/symbols/runes-star-pentagon-blue.webp" };
  const key = await choose("edgeOfNothing", item, options, t("AZEROTH.SbTalent.Edge.Prompt", { target: name }));
  const effect = effects.find(e => e.id === key) ?? null;
  if (!effect) return null;
  if (!(await claimRound(actor, EDGE_OF_NOTHING.mark))) return t("AZEROTH.SbTalent.Edge.Used");
  const school = await effectSchoolOf(effect);
  const ended = await endEffect(actor, victim, effect.id);
  if (!ended) return t("AZEROTH.SbTalent.NoGM");
  const gain = await gainSpellcharge(actor, { school, n: EDGE_OF_NOTHING.gain, source: "talent" });
  return [t("AZEROTH.SbTalent.Edge.Done", { effect: effect.name, target: name }), gain].filter(Boolean).join(" ");
}

/** An effect ended on its owner's client, or the GM's. */
async function endEffect(by, victim, effectId) {
  if (victim.isOwner) {
    if (victim.effects.get(effectId)) await victim.deleteEmbeddedDocuments("ActiveEffect", [effectId]);
    return true;
  }
  if (noGM(victim)) return false;
  const done = await game.users.activeGM.query(SB_TALENTS_QUERY, { act: "end", byUuid: by.uuid, targetUuid: victim.uuid, effectId }, { timeout: 10000 }).catch(() => null);
  return done?.ok === true;
}

/* ------------------------------------------------------------------ */
/*  Arcane Siphon                                                       */
/* ------------------------------------------------------------------ */

/**
 * **WHAT ARCANE SIPHON'S PATCHES CHANGE BEFORE THE TEST** (Ready Catch's Mana, Weave Reader's Boon at rank 2, which
 * asks the Spellcharge of the spell's school).
 *
 * @returns {Promise<{cost: number, boons: number, sums: object}>}
 */
export async function sbSiphonTalents(sb, { school = null, base = 2 } = {}) {
  const sums = await patchesOn(sb, "Arcane Siphon");
  const cheaper = int(sums.cheaper);
  const held = int(chargeOf(sb)?.record?.[chargeSchool(school)]);
  const boons = sums.readerBoon && held > 0 ? 1 : 0;
  return { cost: Math.max(0, base - cheaper), boons, sums };
}

/**
 * **WHAT A SUCCESSFUL ARCANE SIPHON DOES FOR THE TALENTS** (Recoil, Hardened by Magic, Magic Eater). Answers lines.
 */
export async function sbSiphonAfter(sb, { record, caster }) {
  const sums = (await sbSiphonTalents(sb)).sums;
  const lines = [];
  const spellTier = Math.max(1, int(record?.tier) || 1);
  if (sums.recoil && caster) {
    const n = recoilDamage(tierOf(sb), sums.recoil);
    const done = await strikeOn(sb, caster, { name: RECOIL.name, type: RECOIL.type, rating: n });
    lines.push(done ? t("AZEROTH.SbTalent.Recoil", { target: caster.name, n }) : t("AZEROTH.SbTalent.NoGM"));
  }
  if (sums.harden) {
    const { untilEndOfNextTurnOrRound } = await import("./durations.mjs");
    const n = int(sums.harden);
    const school = chargeSchool(record?.school);
    await layWard(sb, sb, { name: HARDENED_BY_MAGIC.name, schools: [school], amount: n, until: untilEndOfNextTurnOrRound(sb) });
    lines.push(t("AZEROTH.SbTalent.Hardened", { n, school: schoolName(school) }));
  }
  if (sums.eat) {
    const n = spellTier * int(sums.eat);
    await sb.applyHealing(n, { feature: true, featureName: MAGIC_EATER.name, givenBy: "self" });
    lines.push(t("AZEROTH.SbTalent.MagicEater", { n }));
  }
  return lines;
}

/** Typed damage from a talent on a creature, through the one strike door, on its owner's client or the GM's. */
async function strikeOn(by, victim, { name, type, rating }) {
  if (!victim.isOwner) {
    if (noGM(victim)) return false;
    const done = await game.users.activeGM.query(SB_TALENTS_QUERY, { act: "strike", byUuid: by.uuid, targetUuid: victim.uuid, name, type, rating }, { timeout: 10000 }).catch(() => null);
    return done?.ok === true;
  }
  const { strikeFromArea } = await import("./area-strikes.mjs");
  await strikeFromArea({ actor: victim, caster: by, spell: { name, school: type, feature: true, isSpell: false, takesSpellpower: false }, damage: { rating, school: type } });
  return true;
}

/**
 * **STEP INTO THE SPELL AND BASTION OF DALARAN'S OFFERS** (*Arcane Siphon may answer a spell aimed at one ally within
 * 10 feet of you, or within 20 feet at rank 2*; *every spell aimed at one ally within 30 feet of you is aimed at you
 * instead, and you may use Arcane Siphon against one of them without spending your Reaction*): from SB-A's
 * `postSiphonOffers`, a Siphon row to each Spellbreaker who reaches the ONE creature the card names (MY READING: *a
 * spell aimed at one ally* is a card naming exactly one creature). The row carries `step` (the ally) and `free`.
 */
export async function sbStepOffers(message, { caster, tier, victims = [], offered = new Set() } = {}) {
  if (victims.length !== 1) return;
  const ally = victims[0].actor;
  const f = message.flags?.[SCOPE] ?? {};
  const { ARCANE_SIPHON } = await import("../rules/spellbreaker-features.mjs");
  for (const tok of values(globalThis.canvas?.scene?.tokens)) {
    const sb = tok.actor;
    if (!sb || sb.type !== "character" || offered.has(sb.uuid) || sb.uuid === ally.uuid || sb.uuid === caster?.uuid) continue;
    if (!values(sb.items).some(i => i.type === "feature" && i.name === ARCANE_SIPHON.feature)) continue;
    const feet = await feetBetween(sb, ally);
    if (feet === null || !(await sideOf(sb, ally, "ally"))) continue;
    const step = (await patchesOn(sb, "Arcane Siphon")).step ? stepIntoFeet(rankOf(sb, STEP_INTO_THE_SPELL)) : null;
    if (!(step !== null && feet <= step)) continue;
    offered.add(sb.uuid);
    await offerCard(sb, {
      title: STEP_INTO_THE_SPELL.name,
      line: t("AZEROTH.SbTalent.Step.Offer", { name: sb.name, ally: ally.name, spell: f.spellName ?? "", caster: caster?.name ?? "", n: ARCANE_SIPHON.mana }),
      press: "siphon", label: t("AZEROTH.Spellbreaker.Siphon.Press"),
      flags: { siphon: {
        by: sb.uuid, spellMessageId: message.id, cast: f.cast ?? message.id, caster: caster?.uuid ?? null, school: chargeSchool(f.castSchool),
        tier: tier ?? 1, spell: f.spellName ?? "", targets: 1, area: Boolean(f.area ?? f.areaTick), step: ally.uuid
      } }
    });
  }
}

/**
 * **WHETHER A STEP OR A BASTION SPARED THIS CREATURE** (*You become the spell's target*): any Spellbreaker on the scene
 * whose siphon record for this cast names it as the ally stepped for. Asked by SB-A's `spellStoppedAt`.
 */
export function steppedFor(actor, cast) {
  if (!actor || !cast) return null;
  for (const tok of values(globalThis.canvas?.scene?.tokens)) {
    const sb = tok.actor;
    const rec = sb?.getFlag?.(SCOPE, "sbSiphoned")?.[cast];
    if (rec?.stepFor === actor.uuid) return sb;
  }
  for (const sb of values(game.actors)) {
    const rec = sb?.getFlag?.(SCOPE, "sbSiphoned")?.[cast];
    if (rec?.stepFor === actor.uuid) return sb;
  }
  return null;
}

/**
 * **STEP INTO THE SPELL'S *YOU BECOME THE SPELL'S TARGET*** (from SB-A's `siphonPress`, once the step is recorded):
 * the spell card's row for the ally is rewritten to name the Spellbreaker, through the GM (a chat card is written by
 * its author and a GM alone, D-773), so whatever the card lands from then on lands on the Spellbreaker. MY READING:
 * the row's printed name stays as it was posted; the card's own line says who stepped in.
 */
export async function sbStepRetarget(sb, { spellMessageId, allyUuid, cast } = {}) {
  if (!game.users?.activeGM) return false;
  const payload = { act: "retarget", byUuid: sb.uuid, targetUuid: allyUuid, messageId: spellMessageId, cast };
  const done = game.user?.isGM ? await sbTalentsQueryHandler(payload, { user: game.user }) : await game.users.activeGM.query(SB_TALENTS_QUERY, payload, { timeout: 10000 }).catch(() => null);
  return done?.ok === true;
}

/** Braced Against Magic's reduction on a spell Step Into the Spell redirected (*2 less damage per rank*). */
export async function sbBracedLess(sb) {
  return bracedLess(rankOf(sb, BRACED_AGAINST_MAGIC));
}

/* ------------------------------------------------------------------ */
/*  A cast                                                              */
/* ------------------------------------------------------------------ */

/**
 * **WHAT A CAST SHOWS A SPELLBREAKER'S TALENTS** (from SB-A's `recordCastFromCard`, the active GM's client): Weave
 * Reader's whisper of the school and tier to each holder within 60 feet; Caster's Pursuit's offer to each holder within
 * 30 feet who counts the caster an enemy; Answering Ward's offer for each ally the card names within 30 feet.
 */
export async function sbTalentsOnCast(message, { caster, tier } = {}) {
  if (!caster) return;
  const f = message.flags?.[SCOPE] ?? {};
  const school = chargeSchool(f.castSchool);
  for (const { actor: sb, rank } of sbsOnScene(WEAVE_READER)) {
    if (sb.uuid === caster.uuid) continue;
    const feet = await feetBetween(sb, caster);
    if (feet === null || feet > WEAVE_READER.feet) continue;
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: sb }), whisper: ownersOf(sb),
      content: `<div class="azeroth azeroth-card azeroth-card-feature"><div class="azeroth-card-body"><p class="azeroth-card-line azeroth-fired"><span>${esc(WEAVE_READER.name)}</span></p><p class="azeroth-card-line">${esc(t("AZEROTH.SbTalent.Reader", { caster: caster.name, school: schoolName(school), tier: tier ?? "?" }))}</p></div></div>`,
      flags: { [SCOPE]: { kind: "spellbreakerCard", sbReader: { by: sb.uuid, cast: f.cast ?? message.id, rank } } }
    });
  }
  for (const { actor: sb, rank } of sbsOnScene(CASTERS_PURSUIT)) {
    if (sb.uuid === caster.uuid) continue;
    const feet = await feetBetween(sb, caster);
    if (feet === null || feet > CASTERS_PURSUIT.feet || !(await sideOf(sb, caster, "enemy"))) continue;
    const move = pursuitFeet(sb.system?.speed?.value ?? sb.system?.speed ?? 30, rank);
    await offerCard(sb, {
      title: CASTERS_PURSUIT.name, line: t("AZEROTH.SbTalent.Pursuit.Offer", { caster: caster.name, feet: move }),
      press: "pursuit", label: t("AZEROTH.SbTalent.Pursuit.Press"),
      flags: { pursuit: { by: sb.uuid, caster: caster.uuid, cast: f.cast ?? message.id } }
    });
  }
  if (f.success === false) return;
  const { targetActorOf } = await import("../dice/annotate.mjs");
  const named = (f.targets ?? []).map(r => targetActorOf(r)).filter(Boolean);
  for (const { actor: sb } of sbsOnScene(ANSWERING_WARD)) {
    const allies = [];
    for (const a of named) {
      if (a.uuid === caster.uuid) continue;
      const feet = a.uuid === sb.uuid ? 0 : await feetBetween(sb, a);
      if (feet === null || feet > ANSWERING_WARD.feet || !(await sideOf(sb, a, "ally"))) continue;
      allies.push(a);
    }
    if (!allies.length) continue;
    const buttons = allies.map(a => `<button type="button" data-action="spellbreakerCard" data-sb-press="answer" data-sb-ally="${esc(a.uuid)}">${esc(t("AZEROTH.SbTalent.Answer.Press", { ally: a.name }))}</button>`).join("");
    await offerCard(sb, {
      title: ANSWERING_WARD.name, line: t("AZEROTH.SbTalent.Answer.Offer", { spell: f.spellName ?? "" }), press: "answer", extra: buttons,
      flags: { answer: { by: sb.uuid, spellMessageId: message.id, school, allies: allies.map(a => a.uuid) } }
    });
  }
}

/** The Reaction still to spend: the one budget reading. */
const reactionLeft = actor => game.system.azeroth.workflows.turnBudgetRefusal(actor, "reaction") === null;

/**
 * **CASTER'S PURSUIT, PRESSED** (*you may use your Reaction to move up to half your Speed toward it. This move provokes
 * no Opportunity Attacks. At rank 2 you move up to your Speed*): judged (the caster still there and in 30 feet, the
 * Reaction), the Reaction spent, then a displacement toward the caster through the one forced-move door, which
 * stops at a wall and meters nothing (06's Opportunity Attack never sees it).
 */
export async function pursuitPress(message, record) {
  const sb = get(record.by);
  const caster = get(record.caster);
  if (!sb?.isOwner || !caster) return refuse("AZEROTH.SbTalent.Pursuit.Refuse.gone");
  const rank = rankOf(sb, CASTERS_PURSUIT);
  const feet = await feetBetween(sb, caster);
  if (!rank || feet === null || feet > CASTERS_PURSUIT.feet) return refuse("AZEROTH.SbTalent.Pursuit.Refuse.far", { feet: CASTERS_PURSUIT.feet });
  if (!reactionLeft(sb)) return refuse("AZEROTH.SbTalent.Refuse.noReaction", { name: sb.name });
  if (!(await game.system.azeroth.workflows.spendTurnBudget(sb, "reaction"))) return null;
  const move = Math.min(pursuitFeet(sb.system?.speed?.value ?? sb.system?.speed ?? 30, rank), Math.max(0, feet - 5));
  const { forceMove } = await import("./forced-movement.mjs");
  const target = tokenOf(caster);
  const done = await forceMove({ token: tokenOf(sb)?.document ?? null, from: target ? target.center : null, feet: move, toward: "toward", by: sb, name: sb.name });
  ui.notifications?.info(t("AZEROTH.SbTalent.Pursuit.Done", { name: sb.name, feet: int(done?.feet), caster: caster.name }));
  return done;
}

/**
 * **ANSWERING WARD, PRESSED** (*you may use your Reaction to give it a Boon on that Test*): judged (the ally named, in
 * 30 feet, not answered yet, the Reaction), the Reaction spent, the one-shot Boon laid on the ally keyed to the spell's
 * card (`ANSWERING_WARD.flag`), which `sbResistLines` reads and `sbAfterResistTest` spends.
 */
export async function answerPress(button, message, record) {
  const sb = get(record.by);
  const ally = get(button?.dataset?.sbAlly ?? null);
  if (!sb?.isOwner || !ally || !(record.allies ?? []).includes(ally.uuid)) return refuse("AZEROTH.SbTalent.Answer.Refuse.gone");
  const feet = ally.uuid === sb.uuid ? 0 : await feetBetween(sb, ally);
  if (feet === null || feet > ANSWERING_WARD.feet) return refuse("AZEROTH.SbTalent.Answer.Refuse.far", { ally: ally.name, feet: ANSWERING_WARD.feet });
  if (ally.getFlag?.(SCOPE, ANSWERING_WARD.flag)?.[record.spellMessageId]) return refuse("AZEROTH.SbTalent.Answer.Refuse.done", { ally: ally.name });
  if (!ally.isOwner && noGM(ally)) return refuse("AZEROTH.SbTalent.NoGM");
  if (!reactionLeft(sb)) return refuse("AZEROTH.SbTalent.Refuse.noReaction", { name: sb.name });
  if (!(await game.system.azeroth.workflows.spendTurnBudget(sb, "reaction"))) return null;
  const mark = { by: sb.uuid, school: record.school, name: ANSWERING_WARD.name };
  const ok = ally.isOwner ? await writeAnswer(ally, record.spellMessageId, mark)
    : (await game.users.activeGM.query(SB_TALENTS_QUERY, { act: "answer", byUuid: sb.uuid, targetUuid: ally.uuid, messageId: record.spellMessageId, school: record.school }, { timeout: 10000 }).catch(() => null))?.ok === true;
  ui.notifications?.info(t(ok ? "AZEROTH.SbTalent.Answer.Done" : "AZEROTH.SbTalent.NoGM", { ally: ally.name, name: sb.name }));
  return ok;
}

async function writeAnswer(ally, messageId, mark) {
  const held = ally.getFlag?.(SCOPE, ANSWERING_WARD.flag) ?? {};
  const kept = Object.fromEntries(Object.entries(held).slice(-9));
  await ally.setFlag(SCOPE, ANSWERING_WARD.flag, { ...kept, [messageId]: mark });
  return true;
}

/* ------------------------------------------------------------------ */
/*  A Resist                                                            */
/* ------------------------------------------------------------------ */

/**
 * **THE SPELLBREAKER'S LINES ON A RESILIENCE TEST** (from `dice/chat.mjs#rollResists`): Spellproof Mind's Boon on a
 * Test against a spell (a spell card's Resist or an area's), Answering Ward's one-shot Boon keyed to this card, and the
 * Bane the card's maker lays - Silencing Strike at rank 2, Bound Thrall on Control Magic.
 *
 * @returns {Promise<{boons: {boons: number, names: string[]}|null, banes: {banes: number, names: string[]}|null}>}
 */
export async function sbResistLines({ message, actor, purpose = null } = {}) {
  const out = { boons: null, banes: null };
  const f = message?.flags?.[SCOPE] ?? {};
  const spellish = purpose === "spell" || purpose === "area" || f.kind === "spell";
  const add = (key, n, name) => { out[key] = out[key] ? { [key]: out[key][key] + n, names: [...out[key].names, name] } : { [key]: n, names: [name] }; };
  if (spellish && rankOf(actor, SPELLPROOF_MIND) > 0) add("boons", SPELLPROOF_MIND.boons, SPELLPROOF_MIND.name);
  const answered = actor?.getFlag?.(SCOPE, ANSWERING_WARD.flag)?.[message?.id];
  if (answered) add("boons", ANSWERING_WARD.boons, ANSWERING_WARD.name);
  const sb = f.sb ?? {};
  if (sb.talent === SILENCING_STRIKE.identifier) {
    const by = get(sb.by);
    if (by && rankOf(by, SILENCING_STRIKE) >= SILENCING_STRIKE.baneRank) add("banes", 1, SILENCING_STRIKE.name);
  }
  if (sb.control) {
    const by = get(sb.control.by);
    if (by && rankOf(by, BOUND_THRALL) > 0) add("banes", BOUND_THRALL.banes, BOUND_THRALL.name);
  }
  return out;
}

/**
 * **AFTER THE TEST**: Answering Ward's Boon spent, and at rank 2 *a successful Test gives you 1 Spellcharge of the
 * spell's school*. Never throws into the Resist.
 */
export async function sbAfterResistTest({ message, actor, passed = false } = {}) {
  const mark = actor?.getFlag?.(SCOPE, ANSWERING_WARD.flag)?.[message?.id];
  if (!mark) return [];
  const held = { ...(actor.getFlag(SCOPE, ANSWERING_WARD.flag) ?? {}) };
  delete held[message.id];
  const { ForcedReplacement } = foundry.data.operators;
  if (actor.isOwner) await actor.update({ [`flags.${SCOPE}.${ANSWERING_WARD.flag}`]: ForcedReplacement.create(held) });
  const by = get(mark.by);
  if (!passed || !by || rankOf(by, ANSWERING_WARD) < ANSWERING_WARD.gainRank) return [];
  if (by.isOwner) {
    const { gainSpellcharge } = await import("./spellbreaker-features.mjs");
    const line = await gainSpellcharge(by, { school: mark.school, n: ANSWERING_WARD.gain, source: "talent" });
    return line ? [line] : [];
  }
  // The ally's client does not own the Warden: the GM gives the point, judged off the answered card.
  if (noGM(by)) return [t("AZEROTH.SbTalent.NoGM")];
  const done = await game.users.activeGM.query(SB_TALENTS_QUERY, { act: "answerGain", byUuid: by.uuid, targetUuid: actor.uuid, messageId: message.id, school: mark.school }, { timeout: 75000 }).catch(() => null);
  return done?.ok ? [t("AZEROTH.Spellbreaker.Gain.Line", { name: by.name, n: ANSWERING_WARD.gain, school: schoolName(chargeSchool(mark.school)) })] : [];
}

/** Spellproof Mind at rank 2: whether a spell may make this creature Charmed or Frightened (`inflict.mjs`). */
export function spellproofRefusal(actor, condition) {
  return spellproofRefuses(rankOf(actor, SPELLPROOF_MIND), condition);
}

/* ------------------------------------------------------------------ */
/*  A Use a talent grants                                               */
/* ------------------------------------------------------------------ */

/**
 * **A TALENT'S USE, JUDGED BEFORE ANYTHING IS PAID** (D-768), from SB-A's `judgeSpellbreakerUse`. Answers a plan
 * (`key: "talent"`), or null with the refusal said in words.
 */
export async function judgeSbTalentUse({ actor, item, onUse = {}, rank = 1, list = [] } = {}) {
  const id = onUse?.sb?.talent ?? null;
  const r = Math.max(1, int(rank) || rankOf(actor, id));
  const { targetActorOf } = await import("../dice/annotate.mjs");
  const named = (list ?? []).map(row => ({ row, actor: targetActorOf(row) })).filter(v => v.actor);
  const held = chargeOf(actor);
  switch (id) {
    case SILENCING_STRIKE.identifier: {
      const hit = actor.getFlag?.(SCOPE, SB_HIT_FLAG) ?? null;
      if (named.length !== 1) return refuse("AZEROTH.SbTalent.Refuse.oneTarget", { talent: item.name });
      if (!hit || hit.targetUuid !== named[0].actor.uuid || hit.turn !== turnKey(actor) || hit.used) return refuse("AZEROTH.SbTalent.Silence.Refuse.noHit", { target: named[0].row?.name ?? named[0].actor.name });
      if ((held?.value ?? 0) < SILENCING_STRIKE.spellcharge) return refuse("AZEROTH.SbTalent.Refuse.short", { n: SILENCING_STRIKE.spellcharge });
      return { key: "talent", talent: id, victim: named[0].actor, rank: r };
    }
    case BREAK_THE_CASTER.identifier: {
      if (named.length !== 1) return refuse("AZEROTH.SbTalent.Refuse.oneTarget", { talent: item.name });
      const v = named[0].actor;
      const { reachOfActor } = await import("../canvas/engaged.mjs");
      const feet = await feetBetween(actor, v);
      if (feet !== null && feet > reachOfActor(actor)) return refuse("AZEROTH.SbTalent.Break.Refuse.far", { target: v.name });
      if (!(v.poolSnapshot?.() ?? []).some(p => p.kind === "power" && p.name !== "runes" && int(p.value) > 0)) return refuse("AZEROTH.SbTalent.Break.Refuse.noPower", { target: v.name });
      if ((held?.value ?? 0) < BREAK_THE_CASTER.spellcharge) return refuse("AZEROTH.SbTalent.Refuse.short", { n: BREAK_THE_CASTER.spellcharge });
      return { key: "talent", talent: id, victim: v, rank: r };
    }
    case RELEASE_THE_HOARD.identifier: {
      const schools = SPELLCHARGE_SCHOOLS.filter(s => int(held?.record?.[s]) >= RELEASE_THE_HOARD.spellcharge);
      if (!schools.length) return refuse("AZEROTH.SbTalent.Hoard.Refuse.short", { n: RELEASE_THE_HOARD.spellcharge });
      if (!tokenOf(actor)) return refuse("AZEROTH.SbTalent.Refuse.noToken", { name: actor.name });
      const options = schools.map(s => ({ key: s, name: t("AZEROTH.SbTalent.Hoard.Row", { school: schoolName(s), held: int(held.record[s]) }), description: "" }));
      const school = await choose("releaseTheHoard", item, options, t("AZEROTH.SbTalent.Hoard.Prompt", { n: RELEASE_THE_HOARD.spellcharge }));
      if (!school || !schools.includes(school)) return refuse("AZEROTH.SbTalent.Refuse.dismissed");
      const { creaturesWithin } = await import("../canvas/engaged.mjs");
      const { targetSnapshots } = await import("../applications/roll-dialog.mjs");
      const near = creaturesWithin(actor, RELEASE_THE_HOARD.feet, { who: "enemy" });
      list.splice(0, list.length, ...targetSnapshots(near.map(n => n.token)));
      const n = hoardDamage(tierOf(actor), r);
      return { key: "talent", talent: id, school, rank: r, count: near.length, sys: { damage: { amount: n, type: school, half: true } } };
    }
    case LEND_THE_CHARGE.identifier: {
      if (named.length > 1) return refuse("AZEROTH.SbTalent.Refuse.oneTarget", { talent: item.name });
      const target = named[0]?.actor ?? actor;
      if (target.uuid !== actor.uuid) {
        const feet = await feetBetween(actor, target);
        if (feet === null || feet > LEND_THE_CHARGE.feet || !(await sideOf(actor, target, "ally"))) return refuse("AZEROTH.SbTalent.Lend.Refuse.far", { target: target.name, feet: LEND_THE_CHARGE.feet });
        if (!target.isOwner && noGM(target)) return refuse("AZEROTH.SbTalent.NoGM");
      }
      const schools = SPELLCHARGE_SCHOOLS.filter(s => int(held?.record?.[s]) > 0);
      if (!schools.length) return refuse("AZEROTH.SbTalent.Refuse.short", { n: 1 });
      const rows = schools.flatMap(s => Array.from({ length: int(held.record[s]) }, (_, i) => ({ key: `${s}:${i + 1}`, name: t("AZEROTH.SbTalent.Lend.Row", { n: i + 1, school: schoolName(s), ward: lendWard(i + 1, r) }), description: "" })));
      const key = await choose("lendTheCharge", item, rows, t("AZEROTH.SbTalent.Lend.Prompt", { target: target.name }));
      if (!key || !rows.some(o => o.key === key)) return refuse("AZEROTH.SbTalent.Refuse.dismissed");
      const [school, n] = key.split(":");
      return { key: "talent", talent: id, target, school, spend: int(n), rank: r };
    }
    case BASTION_OF_DALARAN.identifier:
    case SHIELD_OF_DALARAN.identifier:
      if (!tokenOf(actor)) return refuse("AZEROTH.SbTalent.Refuse.noToken", { name: actor.name });
      return { key: "talent", talent: id, rank: r };
    default:
      return refuse("AZEROTH.SbTalent.Refuse.unknown", { talent: item?.name ?? "" });
  }
}

/** **A TALENT'S USE, LANDED ONCE IT IS PAID FOR**: the Spellcharge paid here, the plan's carrier laid. Answers lines. */
export async function landSbTalentUse({ actor, item, plan } = {}) {
  const lines = [];
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const { spendPickedSpellcharge } = await import("./spellcharge.mjs");
  switch (plan?.talent) {
    case SILENCING_STRIKE.identifier: {
      const paid = await spendPickedSpellcharge(actor, SILENCING_STRIKE.spellcharge, { label: SILENCING_STRIKE.name });
      if (!paid?.ok) { plan.sys = { resist: null, inflicts: [] }; lines.push(t("AZEROTH.SbTalent.Refuse.short", { n: SILENCING_STRIKE.spellcharge })); break; }
      const hit = actor.getFlag(SCOPE, SB_HIT_FLAG) ?? {};
      await actor.setFlag(SCOPE, SB_HIT_FLAG, { ...hit, used: true });
      plan.cardFlags = { sb: { talent: SILENCING_STRIKE.identifier, by: actor.uuid, target: plan.victim.uuid } };
      lines.push(t("AZEROTH.SbTalent.Silence.Paid", { n: SILENCING_STRIKE.spellcharge, target: plan.victim.name }));
      break;
    }
    case BREAK_THE_CASTER.identifier: {
      const paid = await spendPickedSpellcharge(actor, BREAK_THE_CASTER.spellcharge, { label: BREAK_THE_CASTER.name });
      if (!paid?.ok) { plan.sys = { resist: null }; lines.push(t("AZEROTH.SbTalent.Refuse.short", { n: BREAK_THE_CASTER.spellcharge })); break; }
      plan.cardFlags = { sb: { talent: BREAK_THE_CASTER.identifier, by: actor.uuid, target: plan.victim.uuid } };
      lines.push(t("AZEROTH.SbTalent.Break.Paid", { n: BREAK_THE_CASTER.spellcharge, target: plan.victim.name }));
      break;
    }
    case RELEASE_THE_HOARD.identifier: {
      const paid = await adjustPool(actor, { kind: "momentum", name: SPELLCHARGE }, -RELEASE_THE_HOARD.spellcharge, { school: plan.school, need: true });
      if (!paid.ok) { plan.sys = { resist: null, damage: null }; lines.push(t("AZEROTH.SbTalent.Hoard.Refuse.short", { n: RELEASE_THE_HOARD.spellcharge })); break; }
      plan.cardFlags = { sb: { talent: RELEASE_THE_HOARD.identifier, by: actor.uuid, school: plan.school } };
      lines.push(t("AZEROTH.SbTalent.Hoard.Done", { n: RELEASE_THE_HOARD.spellcharge, school: schoolName(plan.school), count: plan.count }));
      break;
    }
    case LEND_THE_CHARGE.identifier: {
      const paid = await adjustPool(actor, { kind: "momentum", name: SPELLCHARGE }, -plan.spend, { school: plan.school, need: true });
      if (!paid.ok) { lines.push(t("AZEROTH.SbTalent.Refuse.short", { n: plan.spend })); break; }
      const { untilEndOfNextTurnOrRound } = await import("./durations.mjs");
      const ward = lendWard(plan.spend, plan.rank);
      const ok = await layWard(actor, plan.target, { name: LEND_THE_CHARGE.name, schools: [plan.school], amount: ward, until: untilEndOfNextTurnOrRound(actor) });
      lines.push(t(ok ? "AZEROTH.SbTalent.Lend.Done" : "AZEROTH.SbTalent.NoGM", { target: plan.target.name, ward, school: schoolName(plan.school) }));
      break;
    }
    case BASTION_OF_DALARAN.identifier: {
      const { untilNextTurnOrRound } = await import("./durations.mjs");
      const ward = plan.rank >= BASTION_OF_DALARAN.wardRank ? BASTION_OF_DALARAN.ward : 0;
      await clearCarrier(actor, BASTION_OF_DALARAN.flag);
      const { wardChanges } = await import("../rules/class-talents.mjs");
      await actor.createEmbeddedDocuments("ActiveEffect", [{
        name: BASTION_OF_DALARAN.name, img: "icons/magic/defensive/shield-barrier-deflect-teal.webp", origin: actor.uuid,
        ...untilNextTurnOrRound(actor), showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS,
        system: { changes: ward ? wardChanges({ schools: [...SPELLCHARGE_SCHOOLS], amount: ward }) : [] },
        flags: { [SCOPE]: { [BASTION_OF_DALARAN.flag]: { by: actor.uuid, freeUsed: false } } }
      }]);
      lines.push(t("AZEROTH.SbTalent.Bastion.Done", { feet: BASTION_OF_DALARAN.feet, ward }));
      break;
    }
    case SHIELD_OF_DALARAN.identifier: {
      const { spellTiming } = await import("./durations.mjs");
      await clearCarrier(actor, SHIELD_OF_DALARAN.flag);
      await actor.createEmbeddedDocuments("ActiveEffect", [{
        name: SHIELD_OF_DALARAN.name, img: "icons/magic/defensive/barrier-shield-dome-deflect-blue.webp", origin: actor.uuid,
        ...(spellTiming(actor, { value: SHIELD_OF_DALARAN.minutes, units: "minutes" }) ?? {}), showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS,
        flags: { [SCOPE]: { [SHIELD_OF_DALARAN.flag]: { by: actor.uuid, feet: SHIELD_OF_DALARAN.feet } } }
      }]);
      lines.push(t("AZEROTH.SbTalent.Shield.Done", { feet: SHIELD_OF_DALARAN.feet }));
      break;
    }
    default: break;
  }
  return lines.filter(Boolean);
}

async function clearCarrier(actor, flag) {
  const ids = values(actor.effects).filter(e => e.flags?.[SCOPE]?.[flag]).map(e => e.id);
  if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
}

/**
 * **A TALENT'S RESIST, LANDED** (from SB-A's `spellbreakerAfterResist`, on the client that rolled the creature's Test):
 * Break the Caster's Power lost, its spell effects ended and its Silenced (`breakOutcome`).
 */
export async function sbTalentAfterResist({ actor, passed = false, sb = {} } = {}) {
  const lines = [];
  if (sb.talent !== BREAK_THE_CASTER.identifier || sb.target !== actor?.uuid) return lines;
  const by = get(sb.by);
  const pools = (actor.poolSnapshot?.() ?? []).filter(p => p.kind === "power" && p.name !== "runes");
  const pool = pools.find(p => p.name === "mana") ?? [...pools].sort((a, b) => int(b.value) - int(a.value))[0] ?? null;
  const out = breakOutcome({ held: int(pool?.value), passed, boss: actor.system?.isBoss === true });
  let lost = 0;
  if (pool && out.lost > 0) {
    const { adjustPool } = await import("../documents/pool-writes.mjs");
    const moved = await adjustPool(actor, { kind: "power", name: pool.name ?? null, itemId: pool.itemId ?? null }, -out.lost);
    lost = Math.max(0, int(moved.before) - int(moved.after));
  }
  lines.push(t("AZEROTH.SbTalent.Break.Lost", { target: actor.name, lost }));
  if (out.ends) {
    const { movableSpellEffects } = await import("./spellbreaker-features.mjs");
    const ids = movableSpellEffects(actor).map(e => e.id);
    if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
    lines.push(t("AZEROTH.SbTalent.Break.Ended", { target: actor.name, n: ids.length }));
  }
  if (out.silenced && by) {
    const { inflictCondition } = await import("./inflict.mjs");
    const { untilEndOfNextTurnOrRound } = await import("./durations.mjs");
    const done = await inflictCondition({ victim: actor, id: BREAK_THE_CASTER.condition, by, name: actor.name, until: untilEndOfNextTurnOrRound(by) });
    if (done?.line) lines.push(done.line);
  }
  return lines;
}

/* ------------------------------------------------------------------ */
/*  The cast's price and its Test                                       */
/* ------------------------------------------------------------------ */

/**
 * **NULL PRESENCE** (*Each enemy within 10 feet of you pays 1 more Mana or Power per rank for every spell it casts*):
 * the surcharge on the caster's cast, from `workflows.castSpell` beside Tongues' and the Fetter's.
 */
export async function nullPresenceFor(caster) {
  const holders = sbsOnScene(NULL_PRESENCE).filter(h => h.actor.uuid !== caster?.uuid);
  if (!holders.length || !tokenOf(caster)) return 0;
  const near = [];
  for (const h of holders) near.push({ rank: h.rank, feet: await feetBetween(h.actor, caster), enemy: await sideOf(h.actor, caster, "enemy") });
  return nullPresenceMore(near);
}

/**
 * **DEAD ZONE**'s automatic line on a Casting Test (*An enemy within 10 feet of you makes its Casting Tests with a
 * Bane*), from the roll dialog's `prepareRoll`. Synchronous: the board's own tokens, measured by `feetApartSync`.
 *
 * @returns {{id: string, label: string, name: string, boons: number, banes: number, modifier: number, checked: boolean}|null}
 */
export function deadZoneLine(caster, feetApartSync) {
  if (!caster || typeof feetApartSync !== "function") return null;
  const own = tokenOf(caster);
  if (!own) return null;
  const near = sbsOnScene(DEAD_ZONE).filter(h => h.actor.uuid !== caster.uuid).map(h => ({
    held: true, feet: h.token.parent?.id === own.document.parent?.id ? feetApartSync(h.token, own.document) : null,
    enemy: (h.token.disposition ?? 0) * (own.document.disposition ?? 0) < 0
  }));
  const banes = deadZoneBanes(near);
  return banes ? { id: "sbDeadZone", label: DEAD_ZONE.name, name: DEAD_ZONE.name, boons: 0, banes, modifier: 0, checked: true, automatic: true } : null;
}

/**
 * **SHIELD OF DALARAN** (*When a creature outside the shield casts a spell at a creature or a point inside it, its
 * Casting Test is made against your Spell DC as well as the spell's own DC. On a failure against your Spell DC, the
 * spell does nothing, and the caster still spends its Mana*): from `castSpell` after a successful Test. Answers
 * `{stopped, line}`, or null where no shield meets the cast.
 */
export async function sbShieldCheck({ actor, list = [], total = 0 } = {}) {
  const { targetActorOf } = await import("../dice/annotate.mjs");
  const named = (list ?? []).map(r => targetActorOf(r)).filter(Boolean);
  for (const tok of values(globalThis.canvas?.scene?.tokens)) {
    const sb = tok.actor;
    const shield = values(sb?.effects).find(e => e.flags?.[SCOPE]?.[SHIELD_OF_DALARAN.flag] && !e.disabled);
    if (!shield || sb.uuid === actor?.uuid) continue;
    const casterFeet = await feetBetween(sb, actor);
    let inside = 0;
    for (const a of named) {
      const feet = a.uuid === sb.uuid ? 0 : await feetBetween(sb, a);
      if (feet !== null && feet <= SHIELD_OF_DALARAN.feet) inside += 1;
    }
    if (!shieldMeets({ casterInside: casterFeet !== null && casterFeet <= SHIELD_OF_DALARAN.feet, targetsInside: inside })) continue;
    const dc = int(sb.system?.spellDC) || 10;
    const stopped = int(total) < dc;
    // `dc` and `name`: the card's verdict word reads them when the shield stops the cast (FIX-2, R1 m3).
    return { stopped, dc, name: sb.name, line: t(stopped ? "AZEROTH.SbTalent.Shield.Stopped" : "AZEROTH.SbTalent.Shield.Through", { name: sb.name, dc, total: int(total) }) };
  }
  return null;
}

/**
 * **BASTION OF DALARAN'S REDIRECT** (*Until the start of your next turn, every spell aimed at one ally within 30 feet of
 * you is aimed at you instead*): from `castSpell` once the Test succeeds, a cast naming ONE creature that is an ally of
 * a standing Bastion's holder within 30 feet (never the holder, never the caster's own ally) names the holder instead.
 * MY READING: *aimed at one ally* is a card naming exactly one creature; two Bastions take the first by actor id.
 *
 * @returns {Promise<{list: object[], line: string}|null>}
 */
export async function sbBastionRetarget({ actor, list = [] } = {}) {
  const { targetActorOf } = await import("../dice/annotate.mjs");
  const ally = targetActorOf(list[0]);
  if (!ally || ally.uuid === actor?.uuid) return null;
  for (const tok of values(globalThis.canvas?.scene?.tokens).sort((a, b) => String(a.actor?.id).localeCompare(String(b.actor?.id)))) {
    const sb = tok.actor;
    if (!sb || sb.uuid === ally.uuid || sb.uuid === actor?.uuid) continue;
    if (!values(sb.effects).some(e => e.flags?.[SCOPE]?.[BASTION_OF_DALARAN.flag] && !e.disabled)) continue;
    const feet = await feetBetween(sb, ally);
    if (feet === null || feet > BASTION_OF_DALARAN.feet || !(await sideOf(sb, ally, "ally")) || !(await sideOf(sb, actor, "enemy"))) continue;
    const { targetSnapshots } = await import("../applications/roll-dialog.mjs");
    const row = targetSnapshots([tokenOf(sb)])[0] ?? null;
    if (!row) continue;
    return { list: [row], line: t("AZEROTH.SbTalent.Bastion.Redirect", { ally: ally.name, name: sb.name }) };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/*  Spell seams (SB-C's Quick Ward, Ley Circle, Shared Ward)            */
/* ------------------------------------------------------------------ */

/**
 * **WHAT WARDING DRILL AND DEEP WARDS ADD TO A SPELLBREAKER SPELL'S WARD** (*At rank 2 the Ward it gives rises by 1*;
 * *The Ward that Quick Ward, Ley Circle and Shared Ward give rises by 1 per rank*), asked by SB-C's `judgeSbSpell`.
 */
export function sbWardRaise(caster, spellName) {
  return wardRaise(spellName, { drill: rankOf(caster, WARDING_DRILL), deep: rankOf(caster, "deep-wards") });
}

/**
 * **CIRCLE KEEPER AND ANCHOR THE CIRCLE ON LEY CIRCLE** (*At rank 2 you name two schools as you cast it*; *You may
 * center your Ley Circle on yourself as you cast it. It then moves with you*): asked by SB-C's `judgeSbSpell`.
 */
export function sbCircleTalents(caster) {
  return { schools: rankOf(caster, CIRCLE_KEEPER) >= CIRCLE_KEEPER.twoRank ? 2 : 1, anchor: rankOf(caster, ANCHOR_THE_CIRCLE) > 0 };
}

/**
 * **ANCHOR THE CIRCLE'S CHOICE AT THE PLACE** (from `dice/chat.mjs#placeAreaFromCard`): `true` to centre the circle on
 * the caster (attached, so it moves with them), `false` to pick a point as the spell says, `null` where the chooser was
 * dismissed. A caster without the talent is never asked.
 */
export async function sbAnchorPick(caster, item) {
  if (!caster || !sbCircleTalents(caster).anchor) return false;
  const options = [
    { key: "self", name: t("AZEROTH.SbTalent.Anchor.Self"), description: "" },
    { key: "point", name: t("AZEROTH.SbTalent.Anchor.Point"), description: "" }
  ];
  const key = await choose("anchorTheCircle", item, options, t("AZEROTH.SbTalent.Anchor.Prompt", { spell: item?.name ?? "" }));
  if (key === "self") return true;
  return key === "point" ? false : null;
}

/* ------------------------------------------------------------------ */
/*  The GM's handler                                                    */
/* ------------------------------------------------------------------ */

/**
 * The GM's handler (`SB_TALENTS_QUERY`): every write a talent's door makes on a creature the asker does not own, judged
 * again off the world - the asker owns the Spellbreaker, the Spellbreaker holds the talent - and every amount worked out
 * here where the world can say it (D-982).
 */
export async function sbTalentsQueryHandler(payload = {}, { user = null } = {}) {
  if (!game.user?.isGM) return { ok: false, reason: "gm" };
  const asker = user ?? game.user;
  const by = get(payload.byUuid);
  const owns = Boolean(by && (asker?.isGM || by.testUserPermission?.(asker, "OWNER")));
  const target = get(payload.targetUuid);
  // **ANSWERING WARD'S POINT, ASKED FROM THE ALLY'S CLIENT** (rank 2: *a successful Test gives you 1 Spellcharge*):
  // the asker owns the ally, the Warden holds rank 2, and the answered card is a real card. Once a card.
  if (payload.act === "answerGain") {
    const asksForAlly = Boolean(target && (asker?.isGM || target.testUserPermission?.(asker, "OWNER")));
    if (!asksForAlly || !by || !isSb(by) || rankOf(by, ANSWERING_WARD) < ANSWERING_WARD.gainRank || !game.messages?.get(String(payload.messageId ?? ""))) return { ok: false, reason: "refused" };
    const key = `answer:${payload.messageId}:${target.uuid}`;
    const given = by.getFlag?.(SCOPE, "sbAnswerGains") ?? {};
    if (given[key]) return { ok: false, reason: "given" };
    await by.setFlag(SCOPE, "sbAnswerGains", { ...Object.fromEntries(Object.entries(given).slice(-19)), [key]: true });
    // At the cap, the Warden's player may let go of a point to keep the new one (FIX-2, R2 M1).
    const { askRelease } = await import("./spellbreaker-features.mjs");
    const release = await askRelease(by, chargeSchool(payload.school), ANSWERING_WARD.gain);
    const { adjustPool } = await import("../documents/pool-writes.mjs");
    return adjustPool(by, { kind: "momentum", name: SPELLCHARGE }, ANSWERING_WARD.gain, { school: chargeSchool(payload.school), release, options: { spellchargeGain: "talent" } });
  }
  if (!owns || !target || !isSb(by)) return { ok: false, reason: "refused" };
  switch (payload.act) {
    case "ward": {
      const d = payload.data ?? {};
      const name = String(d.name ?? "");
      if (![HARDENED_BY_MAGIC.name, LEND_THE_CHARGE.name].includes(name)) return { ok: false, reason: "talent" };
      const changes = (d.system?.changes ?? []).filter(c => /^system\.ward\.[a-z]+$/.test(String(c.key))).map(c => ({ ...c, value: String(Math.max(0, Math.min(20, int(c.value)))) }));
      await target.createEmbeddedDocuments("ActiveEffect", [{ ...d, system: { changes } }]);
      return { ok: true };
    }
    case "end": {
      if (rankOf(by, EDGE_OF_NOTHING) < 1) return { ok: false, reason: "talent" };
      const effect = target.effects.get(String(payload.effectId ?? ""));
      if (!effect || !(effect.flags?.[SCOPE]?.spellUuid || effect.flags?.[SCOPE]?.spell)) return { ok: false, reason: "effect" };
      await target.deleteEmbeddedDocuments("ActiveEffect", [effect.id]);
      return { ok: true };
    }
    case "strike": {
      if (rankOf(by, RECOIL) < 1 || payload.name !== RECOIL.name) return { ok: false, reason: "talent" };
      const rating = recoilDamage(tierOf(by), (await patchesOn(by, "Arcane Siphon")).recoil);
      const { strikeFromArea } = await import("./area-strikes.mjs");
      await strikeFromArea({ actor: target, caster: by, spell: { name: RECOIL.name, school: RECOIL.type, feature: true, isSpell: false, takesSpellpower: false }, damage: { rating, school: RECOIL.type } });
      return { ok: true };
    }
    case "retarget": {
      // Judged off the world: the Spellbreaker's siphon record names this ally for this cast, and the card names it.
      const message = game.messages?.get(String(payload.messageId ?? ""));
      const f = message?.flags?.[SCOPE] ?? {};
      if (f.kind !== "spell" || by.getFlag?.(SCOPE, "sbSiphoned")?.[payload.cast]?.stepFor !== target.uuid) return { ok: false, reason: "refused" };
      const { targetActorOf } = await import("../dice/annotate.mjs");
      const rows = [...(f.targets ?? [])];
      const index = rows.findIndex(r => targetActorOf(r)?.uuid === target.uuid);
      const tok = tokenOf(by);
      if (index < 0 || !tok) return { ok: false, reason: "row" };
      const { targetSnapshots } = await import("../applications/roll-dialog.mjs");
      const { resolveRecordedDamage } = await import("../rules/damage-record.mjs");
      // Braced Against Magic: 2 less damage a rank, judged here off the Spellbreaker's own talent.
      rows[index] = { ...steppedRow(rows[index], targetSnapshots([tok])[0] ?? {}, bracedLess(rankOf(by, BRACED_AGAINST_MAGIC)), resolveRecordedDamage), sbSteppedFor: target.uuid };
      await message.update({ [`flags.${SCOPE}.targets`]: rows });
      return { ok: true, index };
    }
    case "answer": {
      if (rankOf(by, ANSWERING_WARD) < 1 || !payload.messageId) return { ok: false, reason: "talent" };
      return { ok: await writeAnswer(target, String(payload.messageId), { by: by.uuid, school: chargeSchool(payload.school), name: ANSWERING_WARD.name }) };
    }
    default: return { ok: false, reason: "act" };
  }
}

/** For the census: the talents whose numbers this module reads by constant. */
export const SB_TALENT_CONSTANTS = Object.freeze([DEEP_BURN, OVERDRAW, HUNGERING_STEEL]);
