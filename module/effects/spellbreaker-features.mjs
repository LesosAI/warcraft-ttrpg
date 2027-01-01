/**
 * **THE SPELLBREAKER'S CLASS FEATURES, AS DOORS** (02 §7; the three-classes plan's Spellbreaker slice SB-A). The law is
 * `rules/spellbreaker-features.mjs` and `rules/spellcharge.mjs`; this module is the ONE writer for what the ten
 * features do:
 *
 * - **The cast record** (`recordCastFromCard`): on the active GM's client, every spell card posted writes the caster's
 *   `lastCast` flag (Feedback Strike's *since the start of its last turn*, Feedback Surge's *most recently*), and
 *   offers **Arcane Siphon** to each Spellbreaker the card names (`postSiphonOffer`, a whispered row under
 *   `data-reaction-owner`, D-779).
 * - **A hit** (`spellbreakerOnHit`, from `rollTest` beside the Demon Hunter's): Feedback Strike's Power, its Arcane
 *   damage and its Spellcharge; Spellstrike's chooser, its spend and its damage. Both ride the blow as typed amounts
 *   (D-777's `extras`), so a Ward takes from them and Armor Points do not.
 * - **A Use is judged before anything is paid and landed once it is** (D-768): `judgeSpellbreakerUse` from
 *   `workflows.useFeature`'s judgement step and `landSpellbreakerUse` after its payment. Transference, Control Magic,
 *   Interrupting Strike, Feedback Surge and Spell Immunity.
 * - **A Resist on a Spellbreaker's card** (`spellbreakerAfterResist`, from `dice/chat.mjs#rollResists`): Feedback
 *   Surge's Power lost, its Arcane damage and its Spellcharge; Control Magic's Charm.
 * - **What stops a spell** (`spellStoppedAt`): a successful Arcane Siphon recorded on the Spellbreaker for that cast,
 *   or Spell Immunity standing - asked at every door a spell lands through: the card's damage Apply, its effect
 *   Apply, its condition buttons, its Resist, and an area's strike (`effects/area-strikes.mjs#strikeFromArea`).
 * - **A Ward that takes damage of a school** (`spellbreakerWardGain`, from `AzerothActor#applyDamage` after
 *   `afterWardedBlow`): 1 Spellcharge of that school, once a round.
 * - **Every Spellcharge write goes through `pool-writes.mjs#adjustPool` with a named source** (`spellchargeGain`), and
 *   a write on a creature this client does not own asks the GM through `SB_FEATURES_QUERY`, with
 *   `gm-writes.mjs#gmAbsentFor` asked first.
 */

import { AZEROTH } from "../config.mjs";
import {
  ARCANE_SIPHON, CAST_RECORD, CONTROL_MAGIC, FEEDBACK_STRIKE, FEEDBACK_SURGE, INTERRUPTING_STRIKE, REROUTE_THE_WEAVE,
  SPELLBREAKER_CLASS, SPELLSTRIKE, SPELL_IMMUNITY, TRANSFERENCE, WARD_GAIN, castEntry, castSinceLastTurn, controlAutoSucceeds,
  controlKeepAllowed, controlRefusal, feedbackPlan, rerouteRefusal, schoolNamingNoSpell, siphonGain, siphonRefusal,
  interruptMarkLive, interruptStamp, siphonedRecord, slShifted, spellstrikeRows, stoppedBy, surgeLoss, transferenceRefusal, wardGainSchool
} from "../rules/spellbreaker-features.mjs";
import { SPELLCHARGE, SPELL_IMMUNITY_FLAG, SPELLCHARGE_CAP, SPELLCHARGE_SCHOOLS, atCapAsk, chargeSchool, clipToCap, recordFor, spellImmunityStands } from "../rules/spellcharge.mjs";
import { gmAbsentFor } from "../rules/gm-writes.mjs";
// What the doors write for the pictures (slice SB-D).
import { FEEDBACK_STRIKE_KEY, SB_CONTROL_STATE, SPELLCHARGE_CUE_OPTION, spellchargeCue, spellstrikeKey } from "../rules/spellbreaker-feature-animations.mjs";

/** The query every write on another client's creature is asked through (`module/queries.mjs`). */
export const SB_FEATURES_QUERY = "azeroth-rpg.spellbreakerFeatures";

/** The flag a successful Arcane Siphon writes on the Spellbreaker: `{[cast]: {time, reroute}}`. */
export const SIPHONED_FLAG = "sbSiphoned";

/** The flag the controlled creature's record lives on, on the Spellbreaker: `{creatureUuid, since, round}`. */
export const CONTROL_FLAG = CONTROL_MAGIC.flag;

/** Interrupting Strike's mark on the caster struck: `{by, tier, name}`, taken by its next Casting Test. */
export const INTERRUPT_FLAG = INTERRUPTING_STRIKE.flag;

/** The card kind the Spellbreaker's own cards carry. */
export const SB_CARD_KIND = "spellbreakerCard";

const SCOPE = "azeroth-rpg";
const int = v => Math.trunc(Number(v)) || 0;
const values = c => [...(c?.values?.() ?? c ?? [])];
const t = (key, data = {}) => globalThis.game?.i18n?.format?.(key, data) ?? key;
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
const get = uuid => { try { return uuid ? fromUuidSync(uuid) : null; } catch { return null; } };
const now = () => Number(globalThis.game?.time?.worldTime) || 0;
const tierOf = actor => Math.min(4, Math.max(1, int(actor?.system?.tier) || 1));
const modOf = (actor, key) => int(actor?.system?.abilities?.[key]?.mod);
const tokenOf = actor => actor?.getActiveTokens?.(true)?.[0] ?? null;
const schoolName = s => game.i18n.localize(AZEROTH.schools?.[s] ?? AZEROTH.spellSchools?.[s] ?? s ?? "");

/** Whether an actor holds a class feature by name. */
export const holds = (actor, name) => Boolean(actor?.items?.some?.(i => i.type === "feature" && i.name === name));

/** Whether an actor is a Spellbreaker (holds the class). */
export const isSpellbreaker = actor => Boolean(actor?.items?.some?.(i => i.type === "class" && (i.system?.identifier === SPELLBREAKER_CLASS.identifier || i.name === SPELLBREAKER_CLASS.name)));

/** Whether this client must ask a GM to write on `actor` and none is online (D-774). */
const noGM = actor => gmAbsentFor({ owned: [actor?.isOwner === true], isGM: game.user?.isGM === true, gmActive: Boolean(game.users?.activeGM) });

/** A refusal in words: the Use ends with nothing paid. */
function refuse(key, data = {}) {
  ui.notifications?.warn(t(key, data));
  return null;
}

/** The actor's combatant in its started fight, or null. */
function combatantOf(actor) {
  const fight = actor?.activeFight?.() ?? null;
  return fight?.started ? (fight.getCombatantsByActor(actor)?.[0] ?? null) : null;
}

/** The Spellcharge record an actor holds, or null where it holds no Spellcharge pool. */
export function spellchargeOf(actor) {
  const pool = (actor?.system?.momenta ?? []).find(p => p?.name === SPELLCHARGE) ?? null;
  return pool ? { value: int(pool.value), max: int(pool.max), record: recordFor(int(pool.value), pool.schools ?? null) } : null;
}

/* ------------------------------------------------------------------ */
/*  Seams for the Quench batch                                          */
/* ------------------------------------------------------------------ */

/**
 * **A SEAM FOR THE QUENCH BATCH** (as `setDemonHunterPick` is): a function answering a chooser here in place of the
 * dialog - `(kind, options) => key | null`. `kind` is `spellstrike`, `transference`, `reroute`, `siphonYes`, `atCap` (the release chooser at the cap) or
 * `letThrough` (Spell Immunity's choice, `stop` or `let`). Null
 * puts the dialogs back.
 */
let pickSeam = null;
export function setSpellbreakerPick(fn = null) {
  pickSeam = typeof fn === "function" ? fn : null;
}

/** The one chooser (`workflows.chooseOption`, D-673), or the seam. Answers the picked option's key, or null. */
async function chooseKey(kind, subject, options, { prompt = null, label = "AZEROTH.Feature.Use", timeoutMs = 0 } = {}) {
  if (pickSeam) {
    const key = await pickSeam(kind, options);
    return options.some(o => o.key === key) ? key : null;
  }
  const answer = await game.system.azeroth.workflows.chooseOption(subject, options, null, { prompt, label, timeoutMs });
  return answer?.key ?? null;
}

/** The same chooser and seam for the talents' doors (`effects/spellbreaker-talents.mjs`; agent SB-B). */
export const chooseSpellbreakerKey = (kind, subject, options, o = {}) => chooseKey(kind, subject, options, o);

/* ------------------------------------------------------------------ */
/*  Spellcharge gains                                                   */
/* ------------------------------------------------------------------ */

/**
 * **A SPELLCHARGE GAIN THROUGH THE ONE DOOR**, on the client that owns the Spellbreaker, or the GM's where this client
 * does not. `source` is one of `named-gains.mjs#SPELLCHARGE_GAIN_SOURCES`. Answers a line for a card.
 *
 * @param {Actor} actor
 * @param {{school: string|null, n?: number, source: string}} o
 * @returns {Promise<string|null>}
 */
export async function gainSpellcharge(actor, { school = null, n = 1, source } = {}) {
  if (!actor || !spellchargeOf(actor) || int(n) < 1) return null;
  const s = chargeSchool(school);
  let done = null;
  if (actor.isOwner) {
    done = await gainHere(actor, s, int(n), source);
  } else if (game.users?.activeGM) {
    try {
      // The GM's client asks the at-cap chooser of whoever answers for the Spellbreaker (`askRelease`), so the
      // query waits past the chooser's own wait.
      done = await game.users.activeGM.query(SB_FEATURES_QUERY, { act: "gain", byUuid: actor.uuid, school: s, n: int(n), source }, { timeout: GAIN_WAIT_MS });
    } catch (err) {
      console.warn("azeroth-rpg | a Spellcharge gain", err);
    }
  }
  if (!done?.ok) return t("AZEROTH.Spellbreaker.Gain.None", { name: actor.name, school: schoolName(s) });
  const gained = int(done.gained?.[s]) || Math.max(0, int(done.after) - int(done.before));
  const freed = SPELLCHARGE_SCHOOLS.filter(x => int(done.released?.[x]) > 0).map(x => `${int(done.released[x])} ${schoolName(x)}`);
  if (gained > 0 && freed.length) return t("AZEROTH.Spellbreaker.Gain.Released", { name: actor.name, n: gained, school: schoolName(s), released: freed.join(", ") });
  return gained > 0
    ? t("AZEROTH.Spellbreaker.Gain.Line", { name: actor.name, n: gained, school: schoolName(s) })
    : t("AZEROTH.Spellbreaker.Gain.AtCap", { name: actor.name, school: schoolName(s) });
}

/** How long a release chooser waits on the user who answers for the Spellbreaker, and a gain on the GM past it. */
const RELEASE_WAIT_MS = 60000;
const GAIN_WAIT_MS = RELEASE_WAIT_MS + 15000;

/**
 * **A GAIN WRITTEN HERE** (on the Spellbreaker's owner or the GM's client): the at-cap chooser first (`askRelease`),
 * then the one pool door with the schools let go. `gainCharge` judges the release again inside the pool queue, so a
 * point spent while the chooser stood open is simply not let go.
 */
async function gainHere(actor, school, n, source, options = {}) {
  const release = await askRelease(actor, school, n);
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  return adjustPool(actor, { kind: "momentum", name: SPELLCHARGE }, n, { school, release, options: { ...options, spellchargeGain: source } });
}

/**
 * **AT THE CAP, THE PLAYER CHOOSES** (*When you gain Spellcharge at your cap, you may let go of any point you hold to
 * keep the new one. Otherwise the new point is lost.*; FIX-2, R2 M1). Once for each point that arrives at the cap
 * (`rules/spellcharge.mjs#atCapAsk`), the one chooser over *keep what I hold* and every other school held, on the
 * client of whoever answers for the Spellbreaker (`blow-doors.mjs#answererOf`: an active owning player, else the
 * active GM), through `SB_FEATURES_QUERY`'s `release` where that is another client. Answers the schools let go, in
 * order; nothing where nothing is at the cap, the chooser is dismissed, or nobody answers in time.
 */
export async function askRelease(actor, school, n = 1) {
  const held = spellchargeOf(actor);
  if (!held || !atCapAsk({ record: held.record, school, n, cap: held.max }).left) return [];
  const { answererOf } = await import("./blow-doors.mjs");
  const who = answererOf(actor);
  if (!who) return [];
  if (who.id === game.user?.id) return releaseHere(actor, school, n);
  try {
    const done = await who.query(SB_FEATURES_QUERY, { act: "release", byUuid: actor.uuid, school, n: int(n) }, { timeout: RELEASE_WAIT_MS });
    return Array.isArray(done?.release) ? done.release.map(chargeSchool).slice(0, int(n)) : [];
  } catch (err) {
    console.warn("azeroth-rpg | Spellcharge at the cap", err);
    return [];
  }
}

/**
 * The chooser itself, on this client: one ask a point, stopping at *keep what I hold* or a dismissal. MY READING
 * (O-853): a dismissed chooser, or one nobody answers in time, keeps what is held and the new point is lost, which is
 * the page's *Otherwise*.
 */
async function releaseHere(actor, school, n) {
  const s = chargeSchool(school);
  const chosen = [];
  const item = { id: "spellcharge-at-cap", name: t("AZEROTH.Spellbreaker.AtCap.Title") };
  // The chooser closes itself as *keep what I hold* before the asker stops waiting (D-777's shape).
  const deadline = Date.now() + RELEASE_WAIT_MS - 5000;
  for (;;) {
    const held = spellchargeOf(actor);
    const ask = atCapAsk({ record: held?.record ?? null, school: s, n, cap: held?.max ?? SPELLCHARGE_CAP, chosen });
    if (!ask.left) break;
    const options = [
      { key: "keep", name: t("AZEROTH.Spellbreaker.AtCap.Keep", { school: schoolName(s) }), description: "" },
      ...ask.held.map(h => ({ key: h.school, name: t("AZEROTH.Spellbreaker.AtCap.Release", { school: schoolName(h.school), held: h.held, gained: schoolName(s) }), description: "" }))
    ];
    const timeoutMs = deadline - Date.now();
    if (timeoutMs <= 0) break;
    const key = await chooseKey("atCap", item, options, { prompt: t("AZEROTH.Spellbreaker.AtCap.Prompt", { name: actor.name, cap: held?.max ?? SPELLCHARGE_CAP, school: schoolName(s) }), label: "AZEROTH.Spellbreaker.AtCap.Label", timeoutMs });
    if (!key || key === "keep") break;
    chosen.push(key);
  }
  return chosen;
}

/* ------------------------------------------------------------------ */
/*  The cast record and Arcane Siphon's offer                           */
/* ------------------------------------------------------------------ */

/** A spell's tier off its document, or null. */
async function spellTier(uuid) {
  if (!uuid) return null;
  try {
    const doc = await fromUuid(uuid);
    return doc?.type === "spell" ? Math.max(1, int(doc.system?.tier)) : null;
  } catch {
    return null;
  }
}

/** The creature a spell card names as its caster: `caster` (D-724), else the speaker. */
function casterOfCard(message) {
  const f = message?.flags?.[SCOPE] ?? {};
  return get(f.caster) ?? ChatMessage.getSpeakerActor?.(message?.speaker) ?? null;
}

/**
 * **THE CAST RECORD, WRITTEN AS THE CARD IS POSTED** (Feedback Strike, Feedback Surge), on the active GM's client: the
 * caster's `lastCast` flag, the most recent cast only. A failed Casting Test is still a cast (07 §8: the Mana is spent),
 * MY READING. And Arcane Siphon's offer to each Spellbreaker the card names.
 *
 * @param {ChatMessage} message
 * @returns {Promise<object|null>} the entry written
 */
export async function recordCastFromCard(message) {
  if (!game.user?.isGM || game.users?.activeGM?.id !== game.user.id) return null;
  const f = message?.flags?.[SCOPE] ?? {};
  if (f.kind !== "spell" || !f.castSchool) return null;
  const caster = casterOfCard(message);
  if (!caster) return null;
  const fight = caster.activeFight?.() ?? null;
  const tier = await spellTier(f.spellUuid ?? null);
  const entry = castEntry({
    school: f.castSchool, name: f.spellName ?? "", tier,
    combatId: fight?.started ? fight.id : null, round: fight?.started ? fight.round : null, turn: fight?.started ? fight.turn : null,
    time: now()
  });
  if (entry) {
    try {
      await caster.setFlag(SCOPE, CAST_RECORD.flag, entry);
    } catch (err) {
      console.warn("azeroth-rpg | the Spellbreaker's cast record", err);
    }
  }
  if (f.success !== false) await postSiphonOffers(message, { caster, tier }).catch(err => console.warn("azeroth-rpg | Arcane Siphon's offer", err));
  // **04's WEAVE READER, CASTER'S PURSUIT AND ANSWERING WARD** (agent SB-B): what the cast shows the talents.
  const { sbTalentsOnCast } = await import("./spellbreaker-talents.mjs");
  await sbTalentsOnCast(message, { caster, tier }).catch(err => console.warn("azeroth-rpg | the Spellbreaker's talents on a cast", err));
  // **04's SWALLOW THE SPELL** (agent VC-B): a Voidcaller's row on the same cast (`effects/voidcaller-talents.mjs`).
  const { swallowOffers } = await import("./voidcaller-talents.mjs");
  await swallowOffers(message, { caster, tier }).catch(err => console.warn("azeroth-rpg | Swallow the Spell's offer", err));
  return entry;
}

/** The creatures a spell card names, with the row each came from. */
async function cardVictims(flags) {
  const { targetActorOf } = await import("../dice/annotate.mjs");
  return (flags?.targets ?? []).map((row, index) => ({ row, index, actor: targetActorOf(row) })).filter(v => v.actor);
}

/**
 * **ARCANE SIPHON'S ROW** (02: *When an enemy's spell would affect you*): a card whispered to each Spellbreaker the
 * spell card names, holding Arcane Siphon and not the caster, with the press for its owner (`data-reaction-owner`).
 * Whether the caster is an enemy, the Reaction and the Mana are judged at the press, since a card is a record of a
 * moment (D-693).
 */
async function postSiphonOffers(message, { caster, tier }) {
  const f = message.flags?.[SCOPE] ?? {};
  const seen = new Set();
  const victims = await cardVictims(f);
  for (const v of victims) {
    const sb = v.actor;
    if (sb.type !== "character" || seen.has(sb.uuid) || sb.uuid === caster?.uuid || !holds(sb, ARCANE_SIPHON.feature)) continue;
    seen.add(sb.uuid);
    const owners = (game.users?.contents ?? []).filter(u => sb.testUserPermission?.(u, "OWNER")).map(u => u.id);
    const line = t("AZEROTH.Spellbreaker.Siphon.Offer", { name: sb.name, spell: f.spellName ?? "", caster: caster?.name ?? "", n: ARCANE_SIPHON.mana });
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: sb }), whisper: owners,
      content: `<div class="azeroth azeroth-card azeroth-card-feature"><div class="azeroth-card-body"><p class="azeroth-card-line azeroth-fired"><span>${esc(ARCANE_SIPHON.feature)}</span><em>${esc(f.spellName ?? "")}</em></p><p class="azeroth-card-line">${esc(line)}</p></div>`
        + `<div class="azeroth-card-actions" data-reaction-owner="${esc(sb.uuid)}"><button type="button" data-action="spellbreakerCard" data-sb-press="siphon">${esc(t("AZEROTH.Spellbreaker.Siphon.Press"))}</button></div></div>`,
      flags: { [SCOPE]: { kind: SB_CARD_KIND, siphon: {
        by: sb.uuid, spellMessageId: message.id, cast: f.cast ?? message.id, caster: caster?.uuid ?? null, school: chargeSchool(f.castSchool),
        tier: tier ?? 1, spell: f.spellName ?? "", targets: victims.length, area: Boolean(f.area ?? f.areaTick)
      } } }
    });
  }
  // **04's STEP INTO THE SPELL AND BASTION OF DALARAN** (agent SB-B): the Siphon's row for a Spellbreaker who reaches
  // the one ally the card names.
  const { sbStepOffers } = await import("./spellbreaker-talents.mjs");
  await sbStepOffers(message, { caster, tier, victims, offered: seen });
}

/** Whether `other` is an enemy of `actor` on the board (the one reading, `canvas/engaged.mjs#creaturesWithin`). */
async function enemyOf(actor, other) {
  const at = tokenOf(other);
  if (!at) return true;
  const { creaturesWithin } = await import("../canvas/engaged.mjs");
  return creaturesWithin(actor, 1e6, { who: "enemy" }).some(r => r.token?.id === at.id);
}

/** Whether `other` is an ally of `actor` on the board (D-755's reading: the actor is its own ally). */
async function allyOf(actor, other) {
  if (!other || other.uuid === actor?.uuid) return true;
  const at = tokenOf(other);
  if (!at) return false;
  const { creaturesWithin } = await import("../canvas/engaged.mjs");
  return creaturesWithin(actor, 1e6, { who: "ally" }).some(r => r.token?.id === at.id);
}

/** The Spellbreaker's record of the casts it siphoned. */
function siphonedOf(actor) {
  const raw = actor?.getFlag?.(SCOPE, SIPHONED_FLAG);
  return raw && typeof raw === "object" ? raw : {};
}

/** The mana pool snapshot row, or null. */
function manaOf(actor) {
  return (actor?.poolSnapshot?.() ?? []).find(p => p.kind === "power" && p.name === "mana") ?? null;
}

/** Whether the Reaction is still to spend: the one budget reading. */
const reactionLeft = actor => game.system.azeroth.workflows.turnBudgetRefusal(actor, "reaction") === null;

/**
 * **ARCANE SIPHON, PRESSED** (02), on the Spellbreaker's client: judged whole before anything is spent (the card's
 * spell still on the log, a cast that went off, the Spellbreaker named on it and not its caster, the caster an enemy,
 * this cast not already answered, the Reaction and 2 Mana), then the Reaction and the Mana, then the Casting Test
 * against the caster's Spell DC. A success writes the cast on the Spellbreaker's record (`SIPHONED_FLAG`), which every
 * landing door asks (`spellStoppedAt`), gives Spellcharge of the spell's school equal to its tier, and offers Reroute
 * the Weave where the spell named nobody else.
 */
async function siphonPress(message, record) {
  const sb = get(record.by);
  if (!sb?.isOwner) return refuse("AZEROTH.Spellbreaker.Siphon.Refuse.notYours");
  const spellCard = game.messages?.get(record.spellMessageId ?? "") ?? null;
  const caster = get(record.caster);
  const flags = spellCard?.flags?.[SCOPE] ?? {};
  const victims = spellCard ? await cardVictims(flags) : [];
  // **04's READY CATCH, WEAVE READER, STEP INTO THE SPELL AND BASTION OF DALARAN** (agent SB-B): the Mana, the Boon,
  // the ally the Siphon answers for (`record.step`) and Bastion's free Siphon (`record.free`, no Reaction, once).
  const { sbSiphonTalents, sbSiphonAfter } = await import("./spellbreaker-talents.mjs");
  const tal = await sbSiphonTalents(sb, { school: record.school, base: ARCANE_SIPHON.mana });
  const stepFor = record.step && victims.some(v => v.actor.uuid === record.step) ? record.step : null;
  // MY READING (agent SB-B): Bastion's *one of them* is the first Siphon pressed while it stands.
  const bastion = values(sb.effects).find(e => e.flags?.[SCOPE]?.sbBastion && !e.disabled && !e.flags[SCOPE].sbBastion.freeUsed) ?? null;
  const judge = async () => siphonRefusal({
    holds: holds(sb, ARCANE_SIPHON.feature),
    targeted: victims.some(v => v.actor.uuid === sb.uuid) || Boolean(stepFor),
    own: caster?.uuid === sb.uuid,
    enemy: caster ? await enemyOf(sb, caster) : true,
    success: Boolean(spellCard) && flags.success !== false,
    done: Boolean(siphonedOf(sb)[record.cast]),
    mana: int(manaOf(sb)?.value),
    cost: tal.cost
  }) ?? (bastion || reactionLeft(sb) ? null : "noReaction");
  const first = await judge();
  if (first) return refuse(`AZEROTH.Spellbreaker.Siphon.Refuse.${first}`, { name: sb.name, n: tal.cost });
  // **ITS CASTING TEST OPENS THE SPELL LOCK WINDOW BEFORE ANYTHING IS PAID** (O-840, closed by D-2317; the lead: *"use
  // your reading based on playstyle and our design process"*): a Use that makes a Casting Test opens a window, and the
  // Siphon's is its own, never the first cast's (that one has closed). A window refused spends nothing; a refusal after
  // it gives it back (`releaseGateWindows`).
  const { openGateWindows, releaseGateWindows } = await import("../dice/workflows.mjs");
  const gates = await openGateWindows(sb, { count: 1, name: ARCANE_SIPHON.feature });
  if (!gates.ok) return null;
  const window = gates.windows[0] ?? null;
  // The Reaction (or Bastion's free Siphon), then the Mana off the pool as it stands NOW (D-768's order).
  if (bastion) await sb.updateEmbeddedDocuments("ActiveEffect", [{ _id: bastion.id, [`flags.${SCOPE}.sbBastion.freeUsed`]: true }]);
  else if (!(await game.system.azeroth.workflows.spendTurnBudget(sb, "reaction"))) {
    await releaseGateWindows(sb, gates.windows, ARCANE_SIPHON.feature);
    return null;
  }
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const paid = tal.cost > 0 ? await adjustPool(sb, { kind: "power", name: "mana" }, -tal.cost, { need: true }) : { ok: true };
  if (!paid.ok) {
    await releaseGateWindows(sb, gates.windows, ARCANE_SIPHON.feature);
    return refuse("AZEROTH.Spellbreaker.Siphon.Refuse.noMana", { name: sb.name, n: tal.cost });
  }
  // *You become the spell's target, then make the Casting Test*: the ally is spared whatever the Test does.
  if (stepFor) {
    await sb.setFlag(SCOPE, SIPHONED_FLAG, prunedSiphons({ ...siphonedOf(sb), [record.cast]: { time: now(), spell: record.spell, messageId: record.spellMessageId, stepFor, stepped: true } }));
    const { sbStepRetarget } = await import("./spellbreaker-talents.mjs");
    await sbStepRetarget(sb, { spellMessageId: record.spellMessageId, allyUuid: stepFor, cast: record.cast });
  }
  const dc = int(caster?.system?.spellDC ?? caster?.system?.spells?.dc) || 10;
  const roll = await castingTest(sb, dc, { boons: tal.boons, window, school: "arcane" });
  const passed = roll.outcome?.success === true;
  const lines = [t(passed ? "AZEROTH.Spellbreaker.Siphon.Passed" : "AZEROTH.Spellbreaker.Siphon.Failed", { name: sb.name, spell: record.spell, total: roll.total, dc })];
  if (stepFor) lines.push(t(passed ? "AZEROTH.SbTalent.Step.Spared" : "AZEROTH.SbTalent.Step.Lands", { ally: get(stepFor)?.name ?? "", name: sb.name, less: (await (await import("./spellbreaker-talents.mjs")).sbBracedLess(sb)) }));
  // Whether Reroute the Weave sent the spell back, for the card's picture (slice SB-D).
  let rerouted = false;
  if (passed) {
    await sb.setFlag(SCOPE, SIPHONED_FLAG, prunedSiphons({ ...siphonedOf(sb), [record.cast]: { time: now(), spell: record.spell, messageId: record.spellMessageId, ...(stepFor ? { stepFor } : {}) } }));
    const gain = await gainSpellcharge(sb, { school: record.school, n: siphonGain(record.tier), source: ARCANE_SIPHON.gainSource });
    if (gain) lines.push(gain);
    lines.push(...await sbSiphonAfter(sb, { record, caster }));
    if (flags.area || flags.areaTick) lines.push(t("AZEROTH.Spellbreaker.Siphon.AreaOthers", { spell: record.spell }));
    const reroute = await offerReroute(sb, { record, caster, victims, flags });
    if (reroute) lines.push(reroute);
    rerouted = Boolean(siphonedOf(sb)[record.cast]?.reroute);
  }
  const posted = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: sb }), rolls: [roll],
    content: `<div class="azeroth azeroth-card azeroth-card-feature"><div class="azeroth-card-body"><p class="azeroth-card-line azeroth-fired"><span>${esc(ARCANE_SIPHON.feature)}</span><em>${esc(record.spell)}</em></p>${lines.map(l => `<p class="azeroth-card-line">${esc(l)}</p>`).join("")}</div></div>`,
    // WHO it drew on and whether it rerouted (slice SB-D, D-724): the caster's uuid and the reroute, written where they
    // happened, for the card's picture (`spellbreaker-feature-animations.mjs#spellbreakerCardCue`).
    flags: { [SCOPE]: { kind: SB_CARD_KIND, siphoned: { by: sb.uuid, cast: record.cast, passed, spell: record.spell, school: record.school, caster: caster?.uuid ?? null, reroute: rerouted } } }
  });
  // The window finished on the card that carries its Test, as every gate's is (O-840, D-2317).
  await finishWindowOn(sb, roll, posted);
  return { passed };
}

/** The record kept to the last twenty casts, newest first (a record must not grow without end). */
function prunedSiphons(map) {
  const rows = Object.entries(map ?? {}).sort((a, b) => (Number(b[1]?.time) || 0) - (Number(a[1]?.time) || 0)).slice(0, 20);
  return Object.fromEntries(rows);
}

/**
 * A Casting Test for the Spellbreaker against a DC (`gateCastingTest`'s shape): the casting ability, Proficiency, the
 * Augment in hand (the lead, 2026-12-06: *"augment adds to all casting tests."*), 06 §5's Bane while Engaged, and the
 * Spell Lock window's Banes (O-840, closed by D-2317: Arcane Siphon and Transference open a window before they pay, as
 * every feature that makes a Casting Test does; `openGateWindows`). The window is handed in and settled here, so it is
 * never given back once the Test is rolled. **Both callers are the class's own work on a spell and are Arcane**, the
 * one school 02 gives it (MY READING, D-2636), so 04's Warding Drill takes the Engaged Bane off them too.
 */
export async function castingTest(actor, dc, { boons = 0, window = null, school = null } = {}) {
  const { AzerothRoll } = await import("../dice/azeroth-roll.mjs");
  const { augmentModifierFor } = await import("../rules/augments.mjs");
  const { engagedNow } = await import("../canvas/engaged.mjs");
  const ability = (actor.classItems ?? []).find(c => c.system?.castingAbility)?.system?.castingAbility ?? "int";
  const modifiers = [
    { label: AZEROTH.abilities[ability] ?? ability, value: modOf(actor, ability) },
    { label: "AZEROTH.Sheet.Proficiency", value: int(actor.system?.proficiency) }
  ];
  const augmentRow = augmentModifierFor(actor);
  if (augmentRow) modifiers.push(augmentRow);
  const { castsEngagedFor } = await import("../rules/class-talents.mjs");
  const engaged = engagedNow(actor) && !castsEngagedFor(actor.takenTalents?.() ?? [], school).ids.length;
  const lock = window?.ok && window.settled !== true ? window : null;
  if (lock) lock.settled = true;
  const lockBanes = Math.max(0, int(lock?.banes));
  // Weave Reader's Boon at rank 2 (04; agent SB-B), handed in by Arcane Siphon's press.
  const roll = AzerothRoll.build({ dc, modifiers, boons: Math.max(0, int(boons)), banes: (engaged ? 1 : 0) + lockBanes, kind: "casting", rollData: actor.getRollData?.() ?? {}, roller: actor, chosen: null });
  if (lock) roll.options.spellLock = { castId: lock.castId, banes: lockBanes };
  if (lockBanes > 0) roll.options.provenance.push({ label: "Spell Lock", value: null, formula: `${lockBanes} ${lockBanes === 1 ? "Bane" : "Banes"}` });
  if (engaged) roll.options.provenance.push({ label: "AZEROTH.Dialog.Circumstance", value: null, formula: game.i18n.localize("AZEROTH.Modifier.EngagedCasting") });
  if (int(boons) > 0) roll.options.provenance.push({ label: "AZEROTH.Dialog.Circumstance", value: null, formula: game.i18n.localize("AZEROTH.SbTalent.ReaderBoon") });
  await roll.evaluate();
  await actor.offerElunesRegard?.(roll);
  return roll;
}

/**
 * A window `castingTest` rolled, finished on the card that carries the Test (`completeSpellLockGates`, the helper Cure
 * Poison's, the Nullifier's and Obsidian Purge's gates finish through), so a reactor's aftermath resolves; nothing
 * where the roll took no window.
 */
async function finishWindowOn(actor, roll, message) {
  if (!roll?.options?.spellLock || !message) return;
  const { completeSpellLockGates } = await import("./spell-lock-gates.mjs");
  await completeSpellLockGates({ actor, rolls: [roll], message });
}

/**
 * **REROUTE THE WEAVE** (02, level 14: *When Arcane Siphon succeeds against a spell whose only target is you, you may
 * spend 2 Spellcharge of that spell's school*): judged (`rerouteRefusal`), asked yes or no, the 2 points spent from
 * that school, and the reroute recorded on the siphon's record. What then lands on the caster - the spell's own
 * numbers, its Resilience Test against the caster's own Spell DC - is the table's (MY READING; the card says so).
 */
async function offerReroute(sb, { record, caster, victims, flags }) {
  const held = spellchargeOf(sb)?.record?.[chargeSchool(record.school)] ?? 0;
  const why = rerouteRefusal({ holds: holds(sb, REROUTE_THE_WEAVE.feature), targets: victims.length, held, area: Boolean(flags.area || flags.areaTick), casterPresent: Boolean(caster) });
  if (why) return why === "noFeature" ? null : t(`AZEROTH.Spellbreaker.Reroute.Refuse.${why}`, { n: REROUTE_THE_WEAVE.cost, school: schoolName(record.school) });
  const options = [
    { key: "yes", name: t("AZEROTH.Spellbreaker.Reroute.Yes", { n: REROUTE_THE_WEAVE.cost, school: schoolName(record.school), caster: caster.name }), description: "" },
    { key: "no", name: t("AZEROTH.Spellbreaker.Reroute.No"), description: "" }
  ];
  const item = sb.items.find(i => i.type === "feature" && i.name === REROUTE_THE_WEAVE.feature) ?? { id: "reroute", name: REROUTE_THE_WEAVE.feature };
  const key = await chooseKey("reroute", item, options, { prompt: t("AZEROTH.Spellbreaker.Reroute.Prompt", { spell: record.spell, caster: caster.name }) });
  if (key !== "yes") return null;
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const paid = await adjustPool(sb, { kind: "momentum", name: SPELLCHARGE }, -REROUTE_THE_WEAVE.cost, { school: record.school, need: true });
  if (!paid.ok) return t("AZEROTH.Spellbreaker.Reroute.Refuse.short", { n: REROUTE_THE_WEAVE.cost, school: schoolName(record.school) });
  const map = siphonedOf(sb);
  await sb.setFlag(SCOPE, SIPHONED_FLAG, { ...map, [record.cast]: { ...(map[record.cast] ?? {}), reroute: caster.uuid } });
  const dc = int(caster.system?.spellDC ?? caster.system?.spells?.dc) || null;
  return t("AZEROTH.Spellbreaker.Reroute.Done", { spell: record.spell, caster: caster.name, dc: dc ?? "-" });
}

/* ------------------------------------------------------------------ */
/*  What stops a spell                                                  */
/* ------------------------------------------------------------------ */

/** Whether a spell reaches this creature: the law is `rules/spellbreaker-features.mjs#stoppedBy`. */
export { stoppedBy };

/**
 * **THE ONE QUESTION EVERY SPELL LANDING ASKS** of the creature it would land on: a spell card's flags (or an area's
 * `{kind: "spell", cast, caster}`). Where the spell is stopped it is said in words, Spell Immunity's Spellcharge is
 * gained once a cast, and the answer is true: the door lands nothing on this creature and goes on with the rest.
 *
 * @param {Actor|null} actor
 * @param {{kind?: string, cast?: string|null, caster?: string|null, castSchool?: string|null, spellName?: string|null}} flags
 * @returns {Promise<boolean>}
 */
export async function spellStoppedAt(actor, flags = {}) {
  if (!actor || flags?.kind !== "spell") return false;
  // **04's STEP INTO THE SPELL** (agent SB-B): *You become the spell's target* - the ally a Spellbreaker stepped in
  // front of is spared, whatever the Spellbreaker's Test did.
  if (flags.cast) {
    const { steppedFor } = await import("./spellbreaker-talents.mjs");
    const by = steppedFor(actor, flags.cast);
    if (by) {
      ui.notifications?.info(t("AZEROTH.SbTalent.Step.Stopped", { name: actor.name, by: by.name, spell: flags.spellName ?? flags.spell?.name ?? "" }));
      return true;
    }
    // **04's SWALLOW THE SPELL** (agent VC-B: *the spell does nothing to you or to that ally*).
    const { swallowedFor } = await import("./voidcaller-talents.mjs");
    const swallower = swallowedFor(actor, flags.cast);
    if (swallower) {
      ui.notifications?.info(t("AZEROTH.VcTalent.Swallow.Stopped", { name: actor.name, by: swallower.name, spell: flags.spellName ?? flags.spell?.name ?? "" }));
      return true;
    }
  }
  if (actor.type !== "character" || !isSpellbreaker(actor)) return false;
  const caster = get(flags.caster ?? null);
  // A Step Into the Spell whose Test failed leaves a `stepped` record: the spell then lands on the Spellbreaker (SB-B).
  // Spell Immunity's own marks on the record (`immune`, `let`) are not a siphon (`siphonedRecord`).
  const record = flags.cast ? siphonedOf(actor)[flags.cast] : null;
  const siphoned = siphonedRecord(record);
  const immune = spellImmunityStands(actor.effects ?? []);
  if (!siphoned && !immune) return false;
  const own = caster?.uuid === actor.uuid;
  const ally = immune && !siphoned ? await allyOf(actor, caster) : false;
  // *no spell affects you unless you choose to let it* (FIX-2, R2 m10): the Spellbreaker's choice, once a cast.
  const lets = immune && !siphoned && !own ? await immunityLets(actor, flags, caster, ally) : null;
  const by = stoppedBy({ siphoned, immune, own, ally, lets });
  if (!by) {
    if (lets === true) ui.notifications?.info(t("AZEROTH.Spellbreaker.Immunity.LetThrough", { name: actor.name, spell: flags.spellName ?? flags.spell?.name ?? "" }));
    return false;
  }
  ui.notifications?.info(t(`AZEROTH.Spellbreaker.Stopped.${by}`, { name: actor.name, spell: flags.spellName ?? flags.spell?.name ?? "" }));
  if (by === "immunity" && flags.cast) await immunityGain(actor, flags);
  return true;
}

/**
 * **SPELL IMMUNITY'S CHOICE** (*no spell affects you unless you choose to let it*; FIX-2, R2 m10): asked once a cast of
 * whoever answers for the Spellbreaker (`blow-doors.mjs#answererOf`), through the one chooser, and remembered on the
 * cast's record (`let`; a stopped cast is remembered by `immunityGain`'s `immune`). The side's default is offered
 * first and stands where nobody answers in time or there is no cast to remember the answer by (`stoppedBy`'s
 * `lets: null`). Answers true, false or null.
 */
async function immunityLets(actor, flags, caster, ally) {
  const record = flags.cast ? siphonedOf(actor)[flags.cast] : null;
  if (record?.immune) return false;
  if (record?.let) return true;
  if (!flags.cast) return null;
  const ask = { byUuid: actor.uuid, cast: String(flags.cast), spell: String(flags.spellName ?? flags.spell?.name ?? ""), caster: caster?.name ?? "", school: chargeSchool(flags.castSchool ?? flags.spell?.school ?? null), ally: ally === true };
  const { answererOf } = await import("./blow-doors.mjs");
  const who = answererOf(actor);
  if (!who) return null;
  let answer = null;
  if (who.id === game.user?.id) answer = await letChoiceHere(actor, ask);
  else {
    try {
      answer = (await who.query(SB_FEATURES_QUERY, { act: "letThrough", ...ask }, { timeout: RELEASE_WAIT_MS }))?.answer ?? null;
    } catch (err) {
      console.warn("azeroth-rpg | Spell Immunity's choice", err);
    }
  }
  return answer === "let" ? true : answer === "stop" ? false : null;
}

/** The choice itself, on a client that may write the Spellbreaker: read again, asked, and a let remembered. */
async function letChoiceHere(sb, { cast, spell, caster, school, ally }) {
  const held = siphonedOf(sb)[cast];
  if (held?.immune) return "stop";
  if (held?.let) return "let";
  const item = { id: "spell-immunity-choice", name: t("AZEROTH.Spellbreaker.Immunity.Ask.Title") };
  const stop = { key: "stop", name: t("AZEROTH.Spellbreaker.Immunity.Ask.Stop", { school: schoolName(chargeSchool(school)) }), description: "" };
  const let_ = { key: "let", name: t("AZEROTH.Spellbreaker.Immunity.Ask.Let"), description: "" };
  const key = await chooseKey("letThrough", item, ally ? [let_, stop] : [stop, let_], { prompt: t("AZEROTH.Spellbreaker.Immunity.Ask.Prompt", { spell, caster, name: sb.name }), label: "AZEROTH.Spellbreaker.Immunity.Ask.Label", timeoutMs: RELEASE_WAIT_MS - 5000 });
  if (key === "let") {
    const now_ = siphonedOf(sb);
    if (!now_[cast]?.immune) await sb.setFlag(SCOPE, SIPHONED_FLAG, prunedSiphons({ ...now_, [cast]: { time: now(), let: true, spell } }));
  }
  return key;
}

/**
 * Spell Immunity's *Each spell that would affect you and does not gives you 1 Spellcharge of that spell's school*:
 * once a cast, recorded on the Spellbreaker's siphon record as `immune`, through its owner or the GM.
 */
async function immunityGain(actor, flags) {
  const map = siphonedOf(actor);
  if (map[flags.cast]?.immune) return;
  const school = chargeSchool(flags.castSchool ?? flags.spell?.school ?? null);
  if (actor.isOwner) {
    await actor.setFlag(SCOPE, SIPHONED_FLAG, prunedSiphons({ ...map, [flags.cast]: { time: now(), immune: true, spell: flags.spellName ?? "" } }));
    await gainSpellcharge(actor, { school, n: SPELL_IMMUNITY.gain, source: SPELL_IMMUNITY.gainSource });
    return;
  }
  if (!game.users?.activeGM) return;
  try {
    await game.users.activeGM.query(SB_FEATURES_QUERY, { act: "immune", byUuid: actor.uuid, cast: flags.cast, school, spell: flags.spellName ?? "" }, { timeout: GAIN_WAIT_MS });
  } catch (err) {
    console.warn("azeroth-rpg | Spell Immunity's Spellcharge", err);
  }
}

/* ------------------------------------------------------------------ */
/*  On a hit                                                            */
/* ------------------------------------------------------------------ */

/**
 * **WHAT A SPELLBREAKER'S WEAPON HIT DOES** (from `rollTest`, beside the Demon Hunter's): fired rows for the card, each
 * an amount riding the blow (D-777: a typed amount is its own Ward's, and Armor Points never reach it). Feedback Strike
 * on the first creature the card records, once each turn, where it cast a spell since the start of its last turn; then
 * Spellstrike's chooser. MY READING: both are worked out against the first creature the card records, as a rider's
 * damage is.
 *
 * @returns {Promise<object[]>}
 */
export async function spellbreakerOnHit({ actor, hit = false, list = [], weaponAttack = true } = {}) {
  const fired = [];
  if (!actor || actor.type !== "character" || !hit || !weaponAttack || !isSpellbreaker(actor)) return fired;
  const { targetActorOf } = await import("../dice/annotate.mjs");
  const first = (list ?? []).map(row => ({ row, actor: targetActorOf(row) })).find(v => v.actor) ?? null;
  if (!first) return fired;
  const name = first.row?.name ?? first.actor.name;
  if (holds(actor, FEEDBACK_STRIKE.feature)) {
    const row = await feedbackStrike(actor, first.actor, name);
    if (row) fired.push(row);
  }
  if (holds(actor, SPELLSTRIKE.feature)) {
    const rows = await spellstrike(actor, name);
    if (rows) fired.push(...rows);
  }
  // **04's TALENTS ON A HIT** (Hunt the Caster, Silencing Strike, Spell Snatch, Edge of Nothing; agent SB-B).
  const { sbHitTalents } = await import("./spellbreaker-talents.mjs");
  fired.push(...await sbHitTalents({ actor, victim: first.actor, name, row: first.row, fired }));
  return fired;
}

/** Whether the creature struck cast a spell since the start of its last turn, off its record and its fight. */
function castSince(victim) {
  const record = victim?.getFlag?.(SCOPE, CAST_RECORD.flag) ?? null;
  const fight = victim?.activeFight?.() ?? null;
  const combatant = fight?.started ? (fight.getCombatantsByActor(victim)?.[0] ?? null) : null;
  const place = combatant ? fight.turns.findIndex(c => c.id === combatant.id) : -1;
  return {
    record,
    since: castSinceLastTurn({ record, fight: fight?.started && place >= 0 ? { id: fight.id, round: fight.round, turn: fight.turn, place } : null, now: now() })
  };
}

/** The turn's once: claimed on the combatant's round record, or a round of the world's clock out of a fight. */
async function claimTurnOnce(actor, key) {
  const fight = actor.activeFight?.() ?? null;
  const mine = combatantOf(actor);
  if (mine) {
    const marked = await mine.markRoundOnce(`${key}@${fight.turn}`);
    return marked?.added === true;
  }
  const flag = `${key}At`;
  const last = Number(actor.getFlag?.(SCOPE, flag));
  if (Number.isFinite(last) && now() - last < 6 && now() >= last) return false;
  if (actor.isOwner) await actor.setFlag(SCOPE, flag, now());
  return true;
}

/**
 * **FEEDBACK STRIKE** (02): the cast record judged first; the turn's once claimed only where it fires; the Power burned
 * as a delta inside the victim's pool queue (Mana first, else the fullest Power pool, never runes; `feedbackPlan`), on
 * the victim's client or the GM's; 1 Arcane damage for each Power it lost, riding the blow; 1 Spellcharge of the
 * spell's school.
 */
async function feedbackStrike(actor, victim, name) {
  const cast = castSince(victim);
  if (!cast.since) return null;
  if (!(await claimTurnOnce(actor, FEEDBACK_STRIKE.mark))) return null;
  // **04's DEEP BURN, OVERDRAW AND MANA TAP** (agent SB-B): the burn's amount and Overdraw's held Spellcharge read
  // through the feature's patches BEFORE this hit gives any Spellcharge (`effects/spellbreaker-talents.mjs`).
  const { sbFeedbackTalents, sbFeedbackAfter } = await import("./spellbreaker-talents.mjs");
  const tal = await sbFeedbackTalents(actor);
  const burned = await burnOn(actor, victim, tal);
  const gain = await gainSpellcharge(actor, { school: cast.record.school, n: FEEDBACK_STRIKE.gain, source: FEEDBACK_STRIKE.gainSource });
  const tap = burned.failed ? null : await sbFeedbackAfter(actor, burned, tal);
  const words = burned.failed
    ? t("AZEROTH.Spellbreaker.Feedback.NotDone", { target: name })
    : t("AZEROTH.Spellbreaker.Feedback.Landed", { target: name, lost: burned.lost, spell: cast.record.name || schoolName(cast.record.school) });
  const overdraw = int(burned.extra) > 0 ? t("AZEROTH.SbTalent.Overdraw", { target: name, n: int(burned.extra) }) : null;
  const damage = burned.lost * FEEDBACK_STRIKE.damagePerPower + int(burned.extra);
  return {
    key: "feature", name: FEEDBACK_STRIKE.feature, text: [words, overdraw, gain, tap].filter(Boolean).join(" "),
    // The hit's picture (slice SB-D): only a burn that landed (`attackRecords`' `firedBy`).
    ...(burned.failed ? {} : { animKey: FEEDBACK_STRIKE_KEY }),
    ...(damage > 0 ? { extraDamage: damage, extraType: FEEDBACK_STRIKE.type } : {})
  };
}

/** The Power burned, written on the creature's own client or the GM's. A GM who never answers burned nothing. */
async function burnOn(actor, victim, tal = {}) {
  if (victim.isOwner) return burnHere(victim, int(tal.burn) || FEEDBACK_STRIKE.power, tal.overdraw ?? null);
  if (noGM(victim)) return { lost: 0, failed: true };
  try {
    const done = await game.users.activeGM.query(SB_FEATURES_QUERY, { act: "burn", victimUuid: victim.uuid, byUuid: actor.uuid, held: int(tal.overdraw?.held) }, { timeout: 10000 });
    return done?.ok ? { lost: int(done.lost), extra: int(done.extra) } : { lost: 0, failed: true };
  } catch (err) {
    console.warn("azeroth-rpg | Feedback Strike", err);
    return { lost: 0, failed: true };
  }
}

/**
 * The loss as a delta inside the pool queue; what actually moved is reported, with Overdraw's Arcane where the burn
 * asked for more than the creature held (`feedbackPlan`'s overdraw).
 */
async function burnHere(victim, amount, overdraw = null) {
  const plan = feedbackPlan(victim.poolSnapshot?.() ?? [], { burn: amount, overdraw });
  const extra = plan.overdrawn ? int(plan.damage) - plan.lost * FEEDBACK_STRIKE.damagePerPower : 0;
  if (!plan.pool || plan.lost <= 0) return { lost: 0, extra };
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const moved = await adjustPool(victim, { kind: "power", name: plan.pool.name ?? null, itemId: plan.pool.itemId ?? null }, -plan.lost);
  return { lost: Math.max(0, int(moved.before) - int(moved.after)), extra };
}

/**
 * **SPELLSTRIKE** (02: *When your weapon attack hits, you may spend Spellcharge of one school, up to your tier*): the
 * one chooser over every (school, count) the record can pay (`spellstrikeRows`), with *none* first; the points spent
 * from that one school through the pool door; 2 extra damage of that school a point, riding the blow as a typed amount.
 * MY READING: the choice is made after the hit, as the text says, not as a line on the attack's dialog.
 */
async function spellstrike(actor, name) {
  const held = spellchargeOf(actor);
  if (!held || held.value < 1) return null;
  // **04's TURNED MAGIC, BRIMMING STEEL, PIERCING RETURN, TWIN SCHOOLS AND EDGE OF NOTHING** (agent SB-B), read
  // through the feature's patches (`effects/spellbreaker-talents.mjs#sbStrikeTalents`).
  const { sbStrikeTalents } = await import("./spellbreaker-talents.mjs");
  const tal = await sbStrikeTalents(actor);
  const cap = tierOf(actor) + tal.more;
  const item = actor.items.find(i => i.type === "feature" && i.name === SPELLSTRIKE.feature) ?? { id: "spellstrike", name: SPELLSTRIKE.feature };
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const out = [];
  // Twin Schools: a second school on the same hit, inside the same cap, with Turned Magic's damage once a hit (MY READING).
  let spent = 0;
  for (let pick = 0; pick < (tal.twin ? 2 : 1); pick++) {
    const record = { ...spellchargeOf(actor).record };
    for (const r of out) record[r.sbSchool] = 0;
    const rows = spellstrikeRows({ record, tier: tierOf(actor), more: tal.more - spent, plus: out.length ? 0 : tal.plus });
    if (!rows.length) break;
    const options = [
      { key: "none", name: t("AZEROTH.Spellbreaker.Spellstrike.None"), description: "" },
      ...rows.map(r => ({ key: r.key, name: t("AZEROTH.Spellbreaker.Spellstrike.Row", { n: r.points, school: schoolName(r.school), damage: r.damage }), description: "" }))
    ];
    const key = await chooseKey(pick ? "spellstrikeTwin" : "spellstrike", item, options, { prompt: t(pick ? "AZEROTH.SbTalent.Twin.Prompt" : "AZEROTH.Spellbreaker.Spellstrike.Prompt", { target: name, cap: cap - spent }) });
    const row = rows.find(r => r.key === key) ?? null;
    if (!row) break;
    const paid = await adjustPool(actor, { kind: "momentum", name: SPELLCHARGE }, -row.points, { school: row.school, need: true });
    if (!paid.ok) {
      out.push({ key: "feature", name: SPELLSTRIKE.feature, text: t("AZEROTH.Spellbreaker.Spellstrike.Short", { n: row.points, school: schoolName(row.school) }) });
      break;
    }
    spent += row.points;
    out.push({
      key: "feature", name: SPELLSTRIKE.feature,
      text: t("AZEROTH.Spellbreaker.Spellstrike.Landed", { n: row.points, school: schoolName(row.school), damage: row.damage, target: name }),
      extraDamage: row.damage, extraType: row.school, sbSchool: row.school, ...(tal.pierce > 0 ? { extraPierce: tal.pierce } : {}),
      // The hit's picture in the school's colour (slice SB-D).
      animKey: spellstrikeKey(row.school)
    });
    if (spent >= cap) break;
  }
  return out.length ? out : null;
}

/* ------------------------------------------------------------------ */
/*  The Ward's gain                                                     */
/* ------------------------------------------------------------------ */

/**
 * **A WARD THAT TOOK DAMAGE OF A SCHOOL** (the page's gain list: *Ward reduces damage of a school dealt to you: 1
 * Spellcharge of that school, once a round*), from `AzerothActor#applyDamage` after `afterWardedBlow`. On the client
 * that owns the Spellbreaker, else asked of the GM. Never throws into the damage door.
 *
 * @param {Actor} actor
 * @param {{type?: string|null, wardTook?: number, parts?: Array<object>}} blow
 */
export async function spellbreakerWardGain(actor, { type = null, wardTook = 0, parts = [] } = {}) {
  try {
    if (!actor || actor.type !== "character" || !isSpellbreaker(actor) || !spellchargeOf(actor)) return null;
    const school = wardGainSchool({ type, wardTook, parts });
    if (!school) return null;
    if (!actor.isOwner) {
      if (!game.users?.activeGM) return null;
      return await game.users.activeGM.query(SB_FEATURES_QUERY, { act: "ward", byUuid: actor.uuid, school }, { timeout: GAIN_WAIT_MS });
    }
    return await wardGainHere(actor, school);
  } catch (err) {
    console.warn("azeroth-rpg | the Spellbreaker's Ward gain", err);
    return null;
  }
}

async function wardGainHere(actor, school) {
  const mine = combatantOf(actor);
  if (mine) {
    const marked = await mine.markRoundOnce(WARD_GAIN.mark);
    if (marked?.added !== true) return { ok: false, reason: "once" };
  } else {
    const last = Number(actor.getFlag?.(SCOPE, "sbWardAt"));
    if (Number.isFinite(last) && now() - last < 6 && now() >= last) return { ok: false, reason: "once" };
    await actor.setFlag(SCOPE, "sbWardAt", now());
  }
  const line = await gainSpellcharge(actor, { school, n: WARD_GAIN.gain, source: WARD_GAIN.gainSource });
  if (line) ui.notifications?.info(line);
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/*  Uses                                                                */
/* ------------------------------------------------------------------ */

/**
 * **A SPELLBREAKER'S USE, JUDGED BEFORE ANYTHING IS PAID** (D-768), from `workflows.useFeature`. Answers a plan, or
 * null with the refusal said in words. `list` is the Use's own array: Feedback Surge gathers its creatures into it.
 */
export async function judgeSpellbreakerUse({ actor, item, onUse = {}, rank = 1, list = [] } = {}) {
  const sb = onUse?.sb ?? {};
  // **A USE A TALENT GRANTS** (04; agent SB-B): Silencing Strike, Break the Caster, Release the Hoard, Lend the Charge,
  // Bastion of Dalaran and Shield of Dalaran, judged by the talents' own door.
  if (sb.talent) {
    const { judgeSbTalentUse } = await import("./spellbreaker-talents.mjs");
    return judgeSbTalentUse({ actor, item, onUse, rank, list });
  }
  const { targetActorOf } = await import("../dice/annotate.mjs");
  const { feetApart } = await import("../canvas/footprints.mjs");
  const own = tokenOf(actor);
  const named = (list ?? []).map(row => ({ row, actor: targetActorOf(row), token: row?.tokenId ? (game.scenes.get(row.sceneId ?? "")?.tokens?.get(row.tokenId) ?? canvas?.scene?.tokens?.get(row.tokenId) ?? null) : null })).filter(v => v.actor);
  const feetTo = v => (own && (v.token ?? tokenOf(v.actor)) ? feetApart(own.document, v.token ?? tokenOf(v.actor).document) : null);
  if (sb.surge) {
    if (!own) return refuse("AZEROTH.Spellbreaker.Refuse.noToken", { name: actor.name });
    const { creaturesWithin } = await import("../canvas/engaged.mjs");
    const { targetSnapshots } = await import("../applications/roll-dialog.mjs");
    const near = creaturesWithin(actor, FEEDBACK_SURGE.feet, { who: "enemy" }).filter(r => holdsPower(r.actor));
    list.splice(0, list.length, ...targetSnapshots(near.map(r => r.token)));
    return { key: "surge", count: near.length };
  }
  if (sb.immunity) return { key: "immunity" };
  if (sb.interrupt) {
    if (named.length !== 1) return refuse("AZEROTH.Spellbreaker.Refuse.oneTarget", { feature: item.name });
    const { reachOfActor } = await import("../canvas/engaged.mjs");
    const feet = feetTo(named[0]);
    if (feet !== null && feet > reachOfActor(actor)) return refuse("AZEROTH.Spellbreaker.Interrupt.Refuse.far", { target: named[0].row?.name ?? named[0].actor.name });
    const weapon = (actor.readyWeapons?.() ?? []).find(w => w.type === "weapon") ?? null;
    if (!weapon) return refuse("AZEROTH.Spellbreaker.Interrupt.Refuse.noWeapon", { name: actor.name });
    if (!named[0].actor.isOwner && noGM(named[0].actor)) return refuse("AZEROTH.Spellbreaker.Refuse.noGM");
    return { key: "interrupt", victim: named[0].actor, row: named[0].row, weapon };
  }
  if (sb.control) {
    const v = named[0] ?? null;
    const doc = v ? (v.token ?? tokenOf(v.actor)?.document ?? null) : null;
    const bond = v ? await controllerOf(v.actor) : null;
    const held = actor.getFlag?.(SCOPE, CONTROL_FLAG) ?? null;
    // **04's BOUND THRALL** (*Your Control Magic reaches 60 feet*; agent SB-B), off the feature's patch.
    const { sbControlTalents } = await import("./spellbreaker-talents.mjs");
    const reach = (await sbControlTalents(actor)).reach ?? CONTROL_MAGIC.feet;
    // *choose a creature you can see* (FIX-2, R2 m3): the one sight reading (`canvas/sight-line.mjs#seesToken`), which
    // answers true where either token is off the scene being viewed, as every other door's does.
    const { seesToken } = await import("../canvas/sight-line.mjs");
    const seen = !own || !doc ? true : seesToken(own, doc);
    const why = controlRefusal({
      named: named.length, character: v?.actor?.type === "character", bound: Boolean(bond), ownBond: bond === actor.uuid,
      feet: v ? feetTo(v) : null, reach, seen, already: Boolean(held?.creatureUuid && held.creatureUuid === v?.actor?.uuid && stillCharmedBy(v.actor, actor))
    });
    if (why) return refuse(`AZEROTH.Spellbreaker.Control.Refuse.${why}`, { feature: item.name, feet: reach });
    if (!v.actor.isOwner && noGM(v.actor)) return refuse("AZEROTH.Spellbreaker.Refuse.noGM");
    const auto = controlAutoSucceeds({ targetTier: v.actor.system?.tier ?? 1, tier: tierOf(actor), boss: v.actor.system?.isBoss === true });
    return { key: "control", victim: v.actor, row: v.row, auto, ...(auto ? { sys: { resist: null } } : {}) };
  }
  if (sb.transference) {
    if (named.length < 1 || named.length > 2) return refuse("AZEROTH.Spellbreaker.Transfer.Refuse.noTargets");
    const from = named[0];
    const to = named[1] ?? { actor, row: { name: actor.name }, token: own?.document ?? null };
    const effects = movableEffects(from.actor);
    const why = transferenceRefusal({ named: named.length, fromFeet: feetTo(from), toFeet: to.actor === actor ? 0 : feetTo(to), same: from.actor.uuid === to.actor.uuid, effects: effects.length });
    if (why) return refuse(`AZEROTH.Spellbreaker.Transfer.Refuse.${why}`, { feet: TRANSFERENCE.feet, name: from.row?.name ?? from.actor.name });
    if ((!from.actor.isOwner || !to.actor.isOwner) && noGM(from.actor.isOwner ? to.actor : from.actor)) return refuse("AZEROTH.Spellbreaker.Refuse.noGM");
    const options = effects.map(e => ({ key: e.id, name: e.name, description: "" }));
    const key = await chooseKey("transference", item, options, { prompt: t("AZEROTH.Spellbreaker.Transfer.Prompt", { from: from.row?.name ?? from.actor.name, to: to.row?.name ?? to.actor.name }) });
    const effect = effects.find(e => e.id === key) ?? null;
    if (!effect) return refuse("AZEROTH.Spellbreaker.Transfer.Refuse.dismissed");
    const enemyFrom = from.actor !== actor && await enemyOf(actor, from.actor);
    // `gates`: the Casting Test's Spell Lock window, opened by `useFeature` with the others before the Use is paid
    // (O-840, D-2317), and handed to `transfer` through `landSpellbreakerUse`.
    return { key: "transference", from, to, effectId: effect.id, enemyFrom, enemyTo: to.actor !== actor && await enemyOf(actor, to.actor), gates: enemyFrom ? 1 : 0 };
  }
  return { key: null };
}

/** Whether a creature holds Power (*that holds Power*): a Power pool with any held, never the runes (MY READING). */
function holdsPower(actor) {
  return (actor?.poolSnapshot?.() ?? []).some(p => p.kind === "power" && p.name !== "runes" && int(p.value) > 0);
}

/**
 * Who controls a creature: a bond's owner (D-643, a thrall's off its own token) or a summoner
 * (`documents/summon.mjs#SUMMONED_FLAG`), else null. FIX-2 (R2 m9): ONE reading - `documents/bound.mjs#bondOf` for the
 * bond and `rules/legacy-uses.mjs#summonedOrBound` for whether the creature is either, as Disenchant's door asks it.
 */
async function controllerOf(actor) {
  if (!actor) return null;
  const { bondOf } = await import("../documents/bound.mjs");
  const { SUMMONED_FLAG } = await import("../documents/summon.mjs");
  const { summonedOrBound } = await import("../rules/legacy-uses.mjs");
  const bond = bondOf(actor);
  const summoned = actor.getFlag?.(SCOPE, SUMMONED_FLAG) ?? null;
  if (!summonedOrBound({ bond, summoned })) return null;
  // A bond that names no owner is still a bond: the creature is bound, by nobody this door can name.
  return bond?.ownerUuid ?? (typeof summoned === "string" && summoned ? summoned : "bound");
}

/** Whether the creature is still Charmed by this Spellbreaker's Control Magic. */
function stillCharmedBy(creature, sb) {
  return values(creature?.effects).some(e => e.active !== false && e.statuses?.has?.("charmed") && (e.flags?.[SCOPE]?.laidBy ?? []).includes?.(sb.uuid));
}

/** The effects a spell laid on a creature (`flags.azeroth-rpg.spellUuid`, D-657's Apply), sorted by name. */
function movableEffects(actor) {
  return values(actor?.effects).filter(e => e.active !== false && (e.flags?.[SCOPE]?.spellUuid || e.flags?.[SCOPE]?.spell))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)) || String(a.id).localeCompare(String(b.id)));
}

/**
 * **A SPELLBREAKER'S USE, LANDED ONCE IT IS PAID FOR**: the plan's own landing. Answers the lines for the card, and
 * leaves `plan.cardFlags` for the card (a Resist's landing reads them).
 */
export async function landSpellbreakerUse({ actor, item, plan, list = [], gateWindows = [] } = {}) {
  const lines = [];
  switch (plan?.key) {
    case "surge": {
      plan.cardFlags = { sb: { surge: { by: actor.uuid } } };
      lines.push(t(plan.count ? "AZEROTH.Spellbreaker.Surge.Gathered" : "AZEROTH.Spellbreaker.Surge.Nobody", { n: plan.count, feet: FEEDBACK_SURGE.feet }));
      break;
    }
    case "immunity": lines.push(await layImmunity(actor)); break;
    case "interrupt": lines.push(...await interruptStrike(actor, plan)); break;
    case "control": {
      // A creature that succeeds without rolling is never Charmed, so the card plays nothing (slice SB-D).
      plan.cardFlags = { sb: { control: { by: actor.uuid, target: plan.victim.uuid } }, ...(plan.auto ? { success: false } : {}) };
      // *A creature of a higher tier than yours and a Boss succeed on the Test without rolling*: the Mana is paid, no
      // Test is offered (`plan.sys.resist = null`) and nothing is Charmed.
      lines.push(t(plan.auto ? "AZEROTH.Spellbreaker.Control.Auto" : "AZEROTH.Spellbreaker.Control.Test", { target: plan.row?.name ?? plan.victim.name }));
      break;
    }
    case "transference": lines.push(...await transfer(actor, plan, { gateWindows })); break;
    // A Use a talent grants (agent SB-B): paid and laid by the talents' own door.
    case "talent": {
      const { landSbTalentUse } = await import("./spellbreaker-talents.mjs");
      lines.push(...await landSbTalentUse({ actor, item, plan, list }));
      break;
    }
    default: break;
  }
  return lines.filter(Boolean);
}

/** Spell Immunity's carrier: 10 minutes of the world's clock, the cap's flag, deleted by a GM to end it. */
async function layImmunity(actor) {
  const held = values(actor.effects).filter(e => e.flags?.[SCOPE]?.[SPELL_IMMUNITY_FLAG]).map(e => e.id);
  if (held.length) await actor.deleteEmbeddedDocuments("ActiveEffect", held, { sbKeep: true });
  const { spellTiming } = await import("./durations.mjs");
  await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: SPELL_IMMUNITY.feature, img: "icons/magic/defensive/shield-barrier-flaming-diamond-blue.webp", origin: actor.uuid,
    ...spellTiming(actor, { value: SPELL_IMMUNITY.minutes, units: "minutes" }),
    showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS,
    description: `<p>${esc(t("AZEROTH.Spellbreaker.Immunity.Text", { minutes: SPELL_IMMUNITY.minutes }))}</p>`,
    // `source` names the feature, so the shell's loop stands on this carrier (slice SB-D; `stateEntriesOf`).
    flags: { [SCOPE]: { [SPELL_IMMUNITY_FLAG]: { by: actor.uuid, source: SPELL_IMMUNITY.feature } } }
  }]);
  return t("AZEROTH.Spellbreaker.Immunity.Laid", { name: actor.name, minutes: SPELL_IMMUNITY.minutes });
}

/**
 * **SPELL IMMUNITY ENDS** (*When it ends, you lose any Spellcharge above your cap*): the record clipped to 5 through
 * the pool door, on the client that answers for the Spellbreaker. A carrier replaced by a new Use clips nothing.
 */
export async function immunityEnded(actor) {
  if (spellImmunityStands(actor.effects ?? [])) return null;
  const pool = (actor.system?.momenta ?? []).find(p => p?.name === SPELLCHARGE) ?? null;
  // The STORED count: the derived pool is already drawn at the cap of 5 (`CharacterData`'s `clampPool` and
  // `recordFor` trim it, and the next write stores the trim), so the loss is the stored count above the cap.
  const stored = int((actor.system?.classes ?? []).find(c => c.itemId === pool?.itemId)?.momentum?.value);
  // The cap the pool is drawn at now: 5, plus 04's Hungering Steel (`momentum.mjs#capFor`; agent SB-B).
  const cap = int(pool?.max) || SPELLCHARGE_CAP;
  if (!pool || stored <= cap) return null;
  // **THE TRIM IS WRITTEN NOW, NOT BY THE NEXT WRITE** (slice SB-D): a Spell Immunity laid again before any other
  // write would raise the cap back to 10 over a stored count still above 5, and the points would return. Inside the
  // pool queue, the record clipped to the cap (`clipToCap`), with the lost cue on the same write (D-994's shape).
  const { poolWrite } = await import("../documents/pool-writes.mjs");
  const cut = await poolWrite(actor, async () => {
    if (spellImmunityStands(actor.effects ?? [])) return 0;
    const entry = (actor.system?.classes ?? []).find(c => c.itemId === pool.itemId) ?? null;
    const now = int(entry?.momentum?.value);
    if (now <= cap) return 0;
    const clipped = clipToCap({ record: recordFor(now, entry?.momentum?.schools ?? null), cap });
    const token = tokenOf(actor);
    const cue = spellchargeCue({ lost: now - clipped.value, token: token ? { sceneId: token.document.parent?.id ?? null, tokenId: token.document.id } : null });
    await actor.writePoolsNow([{ itemId: pool.itemId, kind: "momentum", value: clipped.value, schools: clipped.record }], {}, cue ? { [SPELLCHARGE_CUE_OPTION]: cue } : {});
    return now - clipped.value;
  });
  const lost = int(cut) || 0;
  if (lost <= 0) return null;
  ui.notifications?.info(t("AZEROTH.Spellbreaker.Immunity.Ended", { name: actor.name, n: lost }));
  return lost;
}

/**
 * **INTERRUPTING STRIKE** (02, level 11; Pummel's shape, 06 §6): the Reaction and the use are paid by `useFeature`;
 * here the one weapon attack at the caster (`attackWithDialog`, no budget, a triggered single roll), and on a hit the
 * mark on the caster that its next Casting Test takes (`takeInterruptMark`): the SL falls by the Spellbreaker's tier.
 * MY READING: the Spellbreaker presses the Use as the caster begins its Test, as the table presses Pummel.
 */
async function interruptStrike(actor, plan) {
  const { attackWithDialog } = await import("../applications/actions.mjs");
  const card = await attackWithDialog(actor, plan.weapon, null, { budget: "none", triggered: true, targets: [plan.row] });
  const hit = card?.rolls?.[0]?.outcome?.success === true || card?.flags?.[SCOPE]?.hit === true;
  const target = plan.row?.name ?? plan.victim.name;
  if (!card) return noPicture(plan, [t("AZEROTH.Spellbreaker.Interrupt.NoAttack", { target })]);
  if (!hit) return noPicture(plan, [t("AZEROTH.Spellbreaker.Interrupt.Missed", { target })]);
  const done = await markOn(plan.victim, { act: "interrupt", by: actor, data: { by: actor.uuid, tier: tierOf(actor), name: actor.name } });
  return [t(done ? "AZEROTH.Spellbreaker.Interrupt.Marked" : "AZEROTH.Spellbreaker.Interrupt.NotMarked", { target, n: tierOf(actor) })];
}

/**
 * **A USE THAT LANDED NOTHING PLAYS NOTHING** (slice SB-D; D-756's rule for a failed Casting Test, read the same way
 * for a Use with no Casting Test of its own): Transference's Test failed or its effect did not move, Interrupting
 * Strike's blow missed or was never made. The card records `success: false`, which `animation/records.mjs#cardRecord`
 * reads as a Use that did not land. Answers the lines unchanged.
 */
function noPicture(plan, lines) {
  if (plan) plan.cardFlags = { ...(plan.cardFlags ?? {}), success: false };
  return lines;
}

/** A flag written on a creature, here where this client owns it, else on the GM's. */
async function markOn(victim, { act, by, data }) {
  if (victim.isOwner) return writeMark(victim, act, data);
  if (noGM(victim)) return false;
  try {
    const done = await game.users.activeGM.query(SB_FEATURES_QUERY, { act, victimUuid: victim.uuid, byUuid: by.uuid }, { timeout: 10000 });
    return done?.ok === true;
  } catch (err) {
    console.warn(`azeroth-rpg | ${act}`, err);
    return false;
  }
}

async function writeMark(victim, act, data) {
  if (act === "interrupt") {
    // The mark answers the Casting Test of the turn it is laid in (FIX-2, R2 m8; `interruptMarkLive`), stamped here on
    // whichever client writes it, off the caster's own fight.
    await victim.setFlag(SCOPE, INTERRUPT_FLAG, { ...data, at: interruptStamp({ fight: liveFight(victim), now: now() }) });
    return true;
  }
  return false;
}

/**
 * **INTERRUPTING STRIKE'S MARK, TAKEN BY THE NEXT CASTING TEST** (`castSpell`, `useFeature`'s and `useAbility`'s
 * casting Tests, after the die and before the outcome is read): the roll's SL falls by the tier the mark recorded
 * (`roll.options.slShift`, read by `AzerothRoll#outcome`), said on the roll's provenance, and the mark is gone. A
 * read scroll's Test is not the reader's and takes nothing.
 *
 * @param {Actor} actor  the caster
 * @param {AzerothRoll} roll
 * @returns {Promise<number>} the SL taken off
 */
export async function takeInterruptMark(actor, roll) {
  const mark = actor?.getFlag?.(SCOPE, INTERRUPT_FLAG) ?? null;
  if (!mark || !roll || roll.options?.written) return 0;
  // A mark from another turn answers nothing (FIX-2, R2 m8): it is taken off and the SL stands.
  if (!interruptMarkLive(mark, { fight: liveFight(actor), now: now() })) {
    await dropInterruptMark(actor);
    return 0;
  }
  const n = Math.max(0, int(mark.tier));
  if (!n) return 0;
  const before = roll.outcome;
  roll.options.slShift = (int(roll.options.slShift) || 0) + n;
  roll.options.provenance ??= [];
  const after = before ? slShifted(before, n) : null;
  roll.options.provenance.push({ label: INTERRUPTING_STRIKE.feature, value: null, formula: t("AZEROTH.Spellbreaker.Interrupt.Row", { n, name: mark.name ?? "", sl: after?.sl ?? "-" }) });
  await dropInterruptMark(actor);
  return n;
}

/** The mark taken off, here where this client owns the caster, else on the GM's. */
async function dropInterruptMark(actor) {
  try {
    if (actor.isOwner) await actor.unsetFlag(SCOPE, INTERRUPT_FLAG);
    else if (game.users?.activeGM) await game.users.activeGM.query(SB_FEATURES_QUERY, { act: "uninterrupt", victimUuid: actor.uuid }, { timeout: 10000 });
  } catch (err) {
    console.warn("azeroth-rpg | Interrupting Strike's mark", err);
  }
}

/** The creature's own started fight as the mark reads it, or null. */
function liveFight(actor) {
  const fight = actor?.activeFight?.() ?? null;
  return fight?.started ? { id: fight.id, round: fight.round, turn: fight.turn } : null;
}

/**
 * **TRANSFERENCE** (02, level 3): the Casting Test against the enemy's Defense where the effect is taken off an enemy
 * (on a failure nothing moves); the effect copied to its new bearer with what it has left (a Sustained one with the
 * span *until the end of your next turn* and no cast to lift it by) and deleted from the first; the Spirit Resilience
 * Test a harmful effect laid on an enemy asks, offered on the card (`transferTest`); 1 Spellcharge of its school.
 * MY READING: an effect is harmful where it carries a condition or lowers a number; the GM may delete it by hand.
 */
async function transfer(actor, plan, { gateWindows = [] } = {}) {
  const lines = [];
  const effect = plan.from.actor.effects.get(plan.effectId);
  if (!effect) return [t("AZEROTH.Spellbreaker.Transfer.Gone")];
  const fromName = plan.from.row?.name ?? plan.from.actor.name;
  const toName = plan.to.row?.name ?? plan.to.actor.name;
  if (plan.enemyFrom) {
    const dc = int(plan.from.actor.system?.defense?.value ?? plan.from.actor.system?.defense) || 10;
    const { nextGateWindow } = await import("../dice/workflows.mjs");
    const roll = await castingTest(actor, dc, { window: nextGateWindow(gateWindows), school: "arcane" });
    const posted = await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: t("AZEROTH.Spellbreaker.Transfer.TestFlavor", { target: fromName, dc }) });
    await finishWindowOn(actor, roll, posted);
    if (roll.outcome?.success !== true) return noPicture(plan, [t("AZEROTH.Spellbreaker.Transfer.Failed", { target: fromName, effect: effect.name })]);
  }
  const school = effectSchool(effect);
  const data = movedData(effect, actor);
  const moved = await moveEffect({ by: actor, from: plan.from.actor, to: plan.to.actor, effectId: effect.id, data });
  if (!moved?.ok) return noPicture(plan, [t("AZEROTH.Spellbreaker.Transfer.NotDone", { effect: effect.name })]);
  lines.push(t("AZEROTH.Spellbreaker.Transfer.Moved", { effect: effect.name, from: fromName, to: toName }));
  const gain = await gainSpellcharge(actor, { school, n: TRANSFERENCE.gain, source: TRANSFERENCE.gainSource });
  if (gain) lines.push(gain);
  if (plan.enemyTo && harmful(effect)) {
    plan.cardFlags = { sb: { transfer: { by: actor.uuid, target: plan.to.actor.uuid, effectId: moved.effectId, effect: effect.name, dc: int(actor.system?.spellDC) || 10 } } };
    // The card's Resist row is the Spirit Test (`useFeature` overlays `plan.sys` before it reads the row's resist).
    plan.sys = { resist: "spirit" };
    lines.push(t("AZEROTH.Spellbreaker.Transfer.TestOffered", { target: toName, dc: int(actor.system?.spellDC) || 10 }));
  }
  return lines;
}

/**
 * Transference's move, its spell effects and their school, for the talents' doors (Spell Snatch, Edge of Nothing,
 * Break the Caster; `effects/spellbreaker-talents.mjs`, agent SB-B): the ONE move and the ONE reading, never a second.
 */
export const transferEffect = (actor, plan) => transfer(actor, plan);
export const movableSpellEffects = actor => movableEffects(actor);
export const effectSchoolOf = effect => effectSchool(effect);

/** The school of the spell that laid an effect: its card's `castSchool` where recorded, else its spell's, else Arcane. */
function effectSchool(effect) {
  const f = effect?.flags?.[SCOPE] ?? {};
  const spell = f.spellUuid ? get(f.spellUuid) : null;
  return chargeSchool(f.castSchool ?? spell?.system?.school ?? null);
}

/** Whether an effect is harmful: a condition, or a change that lowers a number (MY READING). */
function harmful(effect) {
  if ((effect?.statuses?.size ?? 0) > 0) return true;
  return (effect?.system?.changes ?? []).some(c => c?.type === "subtract" || Number(c?.value) < 0);
}

/**
 * The copy a moved effect is laid as: its own data with what it has left of its span (`duration.remaining` in seconds
 * where core reads one, else its rounds), and a Sustained one held until the end of the Spellbreaker's next turn with
 * no `cast` for a Sustain's end to lift it by.
 */
function movedData(effect, sb) {
  const data = effect.toObject();
  delete data._id;
  const f = data.flags?.[SCOPE] ?? {};
  const sustained = Boolean(f.sustained || f.cast);
  data.flags ??= {};
  data.flags[SCOPE] = { ...f, sbMoved: { by: sb.uuid } };
  if (sustained) {
    delete data.flags[SCOPE].cast;
    delete data.flags[SCOPE].sustained;
    return { ...data, sbSustainedSpan: true };
  }
  // A span of the world's clock keeps what it has left; a span of rounds keeps its own start, so the rounds left
  // stand as they were.
  const left = secondsLeft(data);
  if (left !== null) {
    data.duration = { ...(data.duration ?? {}), value: Math.max(1, Math.ceil(left)), units: "seconds" };
    data.start = { time: now() };
  }
  return data;
}

/** The seconds a clock span has left, or null for a span of rounds or none. */
const UNIT_SECONDS = Object.freeze({ seconds: 1, minutes: 60, hours: 3600, days: 86400 });
function secondsLeft(data) {
  const unit = UNIT_SECONDS[data?.duration?.units ?? ""];
  const value = Number(data?.duration?.value);
  if (!unit || !Number.isFinite(value) || value <= 0) return null;
  const began = Number(data?.start?.time);
  return Math.max(0, value * unit - (Number.isFinite(began) ? now() - began : 0));
}

/** The move: the copy created on the new bearer FIRST, the original deleted AFTER (D-745's order). */
async function moveEffect({ by, from, to, effectId, data }) {
  if (from.isOwner && to.isOwner) return moveHere({ by, from, to, effectId, data });
  if (!game.users?.activeGM) return { ok: false };
  try {
    return await game.users.activeGM.query(SB_FEATURES_QUERY, { act: "move", byUuid: by.uuid, fromUuid: from.uuid, toUuid: to.uuid, effectId }, { timeout: 15000 });
  } catch (err) {
    console.warn("azeroth-rpg | Transference", err);
    return { ok: false };
  }
}

async function moveHere({ by, from, to, effectId, data = null }) {
  const effect = from.effects.get(effectId);
  if (!effect) return { ok: false };
  const copy = data ?? movedData(effect, by);
  if (copy.sbSustainedSpan) {
    delete copy.sbSustainedSpan;
    const { untilEndOfNextTurnOrRound } = await import("./durations.mjs");
    Object.assign(copy, untilEndOfNextTurnOrRound(by) ?? {});
  }
  const [made] = await to.createEmbeddedDocuments("ActiveEffect", [copy]);
  if (!made) return { ok: false };
  await from.deleteEmbeddedDocuments("ActiveEffect", [effectId]);
  return { ok: true, effectId: made.id };
}

/* ------------------------------------------------------------------ */
/*  A Resist on a Spellbreaker's card                                   */
/* ------------------------------------------------------------------ */

/**
 * **WHAT A RESIST ON A SPELLBREAKER'S CARD LANDS** (from `dice/chat.mjs#rollResists`, on the client that rolled the
 * Test, which owns the creature): Feedback Surge's Power (all on a failure, half rounded down on a success), its
 * Arcane damage and the Spellbreaker's Spellcharge; Control Magic's Charm on a failure; Transference's harmful effect
 * ended on a success. One landing a creature a card (`sbLanded` on the creature).
 *
 * @returns {Promise<string[]>}
 */
export async function spellbreakerAfterResist({ message, actor, passed = false } = {}) {
  const sb = message?.flags?.[SCOPE]?.sb ?? null;
  if (!sb || !actor) return [];
  const landedKey = `${message.id}`;
  const landed = actor.getFlag?.(SCOPE, "sbLanded") ?? {};
  if (landed[landedKey]) return [t("AZEROTH.Spellbreaker.Landed.Already", { name: actor.name })];
  // The landing is CLAIMED before anything lands (FIX-2): with nothing waited on between the check and the claim, a second
  // press of the same card finds the mark, and the creature's own write is never still in flight once the Charm, the
  // Power and the Spellcharge it lands have been written (it was the last write, and a scene deleted under it was a
  // server error).
  if (actor.isOwner) await actor.setFlag(SCOPE, "sbLanded", { ...Object.fromEntries(Object.entries(landed).slice(-19)), [landedKey]: true });
  const lines = [];
  if (sb.surge) {
    const by = get(sb.surge.by);
    if (!by) return [];
    const plan = feedbackPlan(actor.poolSnapshot?.() ?? [], { burn: 0 });
    const loss = surgeLoss({ tier: tierOf(by), intMod: modOf(by, "int"), success: passed, held: int(plan.pool?.value) });
    let lost = 0;
    if (plan.pool && loss.lost > 0) {
      const { adjustPool } = await import("../documents/pool-writes.mjs");
      const moved = await adjustPool(actor, { kind: "power", name: plan.pool.name ?? null, itemId: plan.pool.itemId ?? null }, -loss.lost);
      lost = Math.max(0, int(moved.before) - int(moved.after));
    }
    const damage = Math.floor(lost / FEEDBACK_SURGE.perDamage);
    // The Arcane lands through the one strike door for a feature's typed damage (`area-strikes.mjs#strikeFromArea`):
    // the creature's Arcane Ward, Immune and Vulnerable and the Spellbreaker's own halving meet it, no Armor Points.
    if (damage > 0) {
      const { strikeFromArea } = await import("./area-strikes.mjs");
      lines.push(...await strikeFromArea({ actor, caster: by, spell: { name: FEEDBACK_SURGE.feature, school: FEEDBACK_SURGE.type, feature: true, isSpell: false, takesSpellpower: false }, damage: { rating: damage, school: FEEDBACK_SURGE.type } }));
    }
    lines.push(t("AZEROTH.Spellbreaker.Surge.Landed", { name: actor.name, lost, damage }));
    if (lost > 0) {
      const named = schoolNamingNoSpell({ record: actor.getFlag?.(SCOPE, CAST_RECORD.flag) ?? null, fightId: actor.activeFight?.()?.id ?? null, held: heldSchools(actor) });
      const gain = await gainSpellcharge(by, { school: named.school, n: FEEDBACK_SURGE.gain, source: FEEDBACK_SURGE.gainSource });
      if (gain) lines.push(gain);
      if (named.from === "gm") lines.push(t("AZEROTH.Spellbreaker.Surge.GmSchool", { name: actor.name, school: schoolName(named.school) }));
    }
  }
  if (sb.control && !passed && sb.control.target === actor.uuid) {
    const by = get(sb.control.by);
    if (by) lines.push(await charmFor(by, actor));
  }
  if (sb.transfer && passed && sb.transfer.target === actor.uuid) {
    if (actor.effects.get(sb.transfer.effectId)) await actor.deleteEmbeddedDocuments("ActiveEffect", [sb.transfer.effectId]);
    lines.push(t("AZEROTH.Spellbreaker.Transfer.Ended", { target: actor.name, effect: sb.transfer.effect ?? "" }));
  }
  // **A TALENT'S RESIST** (Break the Caster; agent SB-B).
  if (sb.talent) {
    const { sbTalentAfterResist } = await import("./spellbreaker-talents.mjs");
    lines.push(...await sbTalentAfterResist({ actor, passed, sb }));
  }
  return lines;
}

/**
 * Control Magic's Charm (*it is Charmed by you until the end of your next turn*), laid through the Inflict door
 * (`inflict.mjs#inflictCondition`, the GM's client where this one does not own the creature) and recorded on the
 * Spellbreaker for the turn-start keep. Answers the card's line.
 */
async function charmFor(sb, creature) {
  const { inflictCondition } = await import("./inflict.mjs");
  const { untilEndOfNextTurnOrRound } = await import("./durations.mjs");
  // The Charmed carries Control Magic's name (slice SB-D), so its chains stand on it and on no other Charmed.
  const done = await inflictCondition({ victim: creature, id: "charmed", by: sb, name: creature.name, until: untilEndOfNextTurnOrRound(sb), marks: { [SB_CONTROL_STATE]: { source: CONTROL_MAGIC.feature } } });
  if (done?.landed) await recordControl(sb, creature);
  return t(done?.landed ? "AZEROTH.Spellbreaker.Control.Charmed" : "AZEROTH.Spellbreaker.Control.NotCharmed", { target: creature.name, name: sb.name });
}

/** The schools of the spells a creature holds: its spell items, and a creature's Spells line read off the pack index. */
function heldSchools(actor) {
  return values(actor?.items).filter(i => i.type === "spell").map(i => i.system?.damage?.school ?? i.system?.school ?? null).filter(Boolean);
}

/** Control Magic's record on the Spellbreaker: the creature, and when the minute began. */
async function recordControl(sb, creature) {
  const held = sb.getFlag?.(SCOPE, CONTROL_FLAG) ?? null;
  const fight = sb.activeFight?.() ?? null;
  const fresh = !held || held.creatureUuid !== creature.uuid;
  const data = fresh ? { creatureUuid: creature.uuid, since: now(), round: fight?.started ? fight.round : null, combatId: fight?.started ? fight.id : null } : held;
  if (sb.isOwner) await sb.setFlag(SCOPE, CONTROL_FLAG, data);
  else if (game.users?.activeGM) await game.users.activeGM.query(SB_FEATURES_QUERY, { act: "control", byUuid: sb.uuid, data }, { timeout: 10000 }).catch(() => null);
}

/**
 * **CONTROL MAGIC'S KEEP** (*At the start of each of your turns, you may spend 1 Spellcharge to keep it Charmed until
 * the end of your next turn, for no more than 1 minute in all*): offered on a card whispered to the Spellbreaker at
 * the start of its turn (`registerSpellbreakerFeatures`' `updateCombat`), judged again at the press.
 */
async function keepPress(message, record) {
  const sb = get(record.by);
  const creature = get(record.creature);
  if (!sb?.isOwner || !creature) return refuse("AZEROTH.Spellbreaker.Control.Keep.Refuse.gone");
  const held = sb.getFlag?.(SCOPE, CONTROL_FLAG) ?? null;
  const fight = sb.activeFight?.() ?? null;
  const rounds = held?.combatId && fight?.id === held.combatId ? Math.max(0, int(fight.round) - int(held.round)) : null;
  if (!held || held.creatureUuid !== creature.uuid || !stillCharmedBy(creature, sb)) return refuse("AZEROTH.Spellbreaker.Control.Keep.Refuse.ended", { target: creature.name });
  if (!controlKeepAllowed({ since: held.since, now: now(), rounds })) return refuse("AZEROTH.Spellbreaker.Control.Keep.Refuse.minute", { target: creature.name });
  // **04's BOUND THRALL AT RANK 2** (*keeping the creature costs no Spellcharge*; agent SB-B).
  const { sbControlTalents } = await import("./spellbreaker-talents.mjs");
  const free = (await sbControlTalents(sb)).freeKeep === true;
  if (!free && (spellchargeOf(sb)?.value ?? 0) < CONTROL_MAGIC.keep) return refuse("AZEROTH.Spellbreaker.Control.Keep.Refuse.short", { n: CONTROL_MAGIC.keep });
  // **ONE KEEP A CARD, CLAIMED ON THE CARD BEFORE ANYTHING IS SPENT** (FIX-2, R2 m11; D-773's rule): the card is the
  // GM's, so a player's claim is written on the GM's client (`card-presses.mjs#claimCardPress`); a second press is
  // refused in words with nothing spent.
  const { claimCardPress } = await import("./card-presses.mjs");
  const claimed = await claimCardPress(message, { kind: "once", press: "keep" });
  if (!claimed.ok) return refuse(claimed.reason ?? "AZEROTH.TalentLine.Pressed", { name: t("AZEROTH.Spellbreaker.Control.Keep.Press") });
  const { spendPickedSpellcharge } = await import("./spellcharge.mjs");
  const paid = free ? { ok: true } : await spendPickedSpellcharge(sb, CONTROL_MAGIC.keep, { label: "AZEROTH.Spellbreaker.Control.Keep.Press" });
  if (!paid?.ok) return refuse("AZEROTH.Spellbreaker.Control.Keep.Refuse.short", { n: CONTROL_MAGIC.keep });
  const { inflictCondition } = await import("./inflict.mjs");
  const { untilEndOfNextTurnOrRound } = await import("./durations.mjs");
  const done = await inflictCondition({ victim: creature, id: "charmed", by: sb, name: creature.name, until: untilEndOfNextTurnOrRound(sb) });
  ui.notifications?.info(t(done.landed ? "AZEROTH.Spellbreaker.Control.Keep.Kept" : "AZEROTH.Spellbreaker.Control.NotCharmed", { target: creature.name, name: sb.name }));
  return done;
}

/** At the start of a Spellbreaker's turn, the keep's card where it holds a creature Charmed (active GM's client). */
async function offerKeep(combat) {
  if (!game.user?.isGM || game.users?.activeGM?.id !== game.user.id) return;
  const sb = combat?.combatant?.actor ?? null;
  if (!sb || !isSpellbreaker(sb) || !holds(sb, CONTROL_MAGIC.feature)) return;
  const held = sb.getFlag?.(SCOPE, CONTROL_FLAG) ?? null;
  const creature = get(held?.creatureUuid ?? null);
  if (!creature || !stillCharmedBy(creature, sb)) return;
  const owners = (game.users?.contents ?? []).filter(u => sb.testUserPermission?.(u, "OWNER")).map(u => u.id);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: sb }), whisper: owners,
    content: `<div class="azeroth azeroth-card azeroth-card-feature"><div class="azeroth-card-body"><p class="azeroth-card-line azeroth-fired"><span>${esc(CONTROL_MAGIC.feature)}</span></p><p class="azeroth-card-line">${esc(t("AZEROTH.Spellbreaker.Control.Keep.Offer", { target: creature.name, n: CONTROL_MAGIC.keep }))}</p></div>`
      + `<div class="azeroth-card-actions" data-reaction-owner="${esc(sb.uuid)}"><button type="button" data-action="spellbreakerCard" data-sb-press="keep">${esc(t("AZEROTH.Spellbreaker.Control.Keep.Press"))}</button></div></div>`,
    flags: { [SCOPE]: { kind: SB_CARD_KIND, keep: { by: sb.uuid, creature: creature.uuid } } }
  });
}

/* ------------------------------------------------------------------ */
/*  The card's buttons and the GM's handler                             */
/* ------------------------------------------------------------------ */

/**
 * **A SPELLBREAKER CARD'S BUTTON** (`dice/chat.mjs`'s `spellbreakerCard`): Arcane Siphon's press or Control Magic's
 * keep, each judged again at the press.
 */
export async function sbCardPress(button, message) {
  const f = message?.flags?.[SCOPE] ?? {};
  const press = button?.dataset?.sbPress ?? "";
  if (press === "siphon" && f.siphon) return siphonPress(message, f.siphon);
  if (press === "keep" && f.keep) return keepPress(message, f.keep);
  // The talents' presses (agent SB-B): Caster's Pursuit and Answering Ward.
  if ((press === "pursuit" && f.pursuit) || (press === "answer" && f.answer)) {
    const { pursuitPress, answerPress } = await import("./spellbreaker-talents.mjs");
    return press === "pursuit" ? pursuitPress(message, f.pursuit) : answerPress(button, message, f.answer);
  }
  return null;
}

/**
 * The GM's handler (`SB_FEATURES_QUERY`): every write a Spellbreaker's door makes on a creature the asker's client does
 * not own, judged again here off the world - the asker owns the Spellbreaker, the Spellbreaker holds the feature - and
 * every amount worked out here, never off the payload (D-982).
 */
export async function spellbreakerQueryHandler(payload = {}, { user = null } = {}) {
  // **THE AT-CAP CHOOSER** (FIX-2, R2 M1), asked of the user who answers for the Spellbreaker - a player as often as
  // a GM, so it is judged before the GM-only acts: this user owns the Spellbreaker, the sender is a GM or an owner.
  if (payload.act === "letThrough") {
    const sb = get(payload.byUuid);
    const sender = user ?? game.user;
    if (!sb?.isOwner || !isSpellbreaker(sb) || !spellImmunityStands(sb.effects ?? []) || !sender || !payload.cast) return { ok: false, reason: "refused" };
    return { ok: true, answer: await letChoiceHere(sb, { cast: String(payload.cast), spell: String(payload.spell ?? ""), caster: String(payload.caster ?? ""), school: chargeSchool(payload.school), ally: payload.ally === true }) };
  }
  if (payload.act === "release") {
    const sb = get(payload.byUuid);
    const sender = user ?? game.user;
    if (!sb?.isOwner || !isSpellbreaker(sb) || !(sender?.isGM || sb.testUserPermission?.(sender, "OWNER"))) return { ok: false, reason: "refused" };
    return { ok: true, release: await releaseHere(sb, chargeSchool(payload.school), Math.max(1, Math.min(4, int(payload.n)))) };
  }
  if (!game.user?.isGM) return { ok: false, reason: "gm" };
  const asker = user ?? game.user;
  const by = get(payload.byUuid);
  const owns = Boolean(by && (asker?.isGM || by.testUserPermission?.(asker, "OWNER")));
  const victim = get(payload.victimUuid);
  switch (payload.act) {
    case "burn": {
      if (!owns || !victim || !holds(by, FEEDBACK_STRIKE.feature)) return { ok: false, reason: "refused" };
      // The talents' burn read again here off the Spellbreaker (Deep Burn, Overdraw; agent SB-B). Overdraw's held
      // Spellcharge was read before the hit's gain on the asker's client, so it is clamped to what the pool can hold.
      const { sbFeedbackTalents } = await import("./spellbreaker-talents.mjs");
      const tal = await sbFeedbackTalents(by);
      const overdraw = tal.overdraw ? { tier: tal.overdraw.tier, held: Math.max(0, Math.min(int(payload.held), int(spellchargeOf(by)?.max) || 20)) } : null;
      return { ok: true, ...await burnHere(victim, tal.burn, overdraw) };
    }
    case "gain": {
      // A gain on a Spellbreaker another client asked for: the asker a GM or the Spellbreaker's owner.
      if (!owns || !isSpellbreaker(by)) return { ok: false, reason: "refused" };
      // `talent`: Edge of Nothing's and Answering Ward's point (04; agent SB-B), asked from the ally's client.
      const source = ["siphon", "feedbackStrike", "transference", "ward", "surge", "immunity", "talent"].includes(payload.source) ? payload.source : null;
      if (!source) return { ok: false, reason: "source" };
      return gainHere(by, chargeSchool(payload.school), Math.max(1, Math.min(4, int(payload.n))), source);
    }
    case "ward": {
      if (!by || !isSpellbreaker(by)) return { ok: false, reason: "refused" };
      return wardGainHere(by, chargeSchool(payload.school));
    }
    case "immune": {
      // Judged off the world: Spell Immunity stands on the Spellbreaker and this cast is not counted yet.
      if (!by || !spellImmunityStands(by.effects ?? []) || !payload.cast) return { ok: false, reason: "refused" };
      const map = siphonedOf(by);
      if (map[payload.cast]?.immune) return { ok: false, reason: "counted" };
      await by.setFlag(SCOPE, SIPHONED_FLAG, prunedSiphons({ ...map, [payload.cast]: { time: now(), immune: true, spell: String(payload.spell ?? "") } }));
      return gainHere(by, chargeSchool(payload.school), SPELL_IMMUNITY.gain, SPELL_IMMUNITY.gainSource);
    }
    case "interrupt": {
      if (!owns || !victim || !holds(by, INTERRUPTING_STRIKE.feature)) return { ok: false, reason: "refused" };
      return { ok: await writeMark(victim, "interrupt", { by: by.uuid, tier: tierOf(by), name: by.name }) };
    }
    case "uninterrupt": {
      if (!victim) return { ok: false, reason: "gone" };
      await victim.unsetFlag(SCOPE, INTERRUPT_FLAG);
      return { ok: true };
    }
    case "control": {
      if (!owns || !holds(by, CONTROL_MAGIC.feature)) return { ok: false, reason: "refused" };
      const d = payload.data ?? {};
      await by.setFlag(SCOPE, CONTROL_FLAG, { creatureUuid: String(d.creatureUuid ?? ""), since: Number(d.since) || now(), round: Number.isInteger(d.round) ? d.round : null, combatId: d.combatId ?? null });
      return { ok: true };
    }
    case "move": {
      const from = get(payload.fromUuid);
      const to = get(payload.toUuid);
      if (!owns || !from || !to || !holds(by, TRANSFERENCE.feature)) return { ok: false, reason: "refused" };
      return moveHere({ by, from, to, effectId: String(payload.effectId ?? "") });
    }
    default: return { ok: false, reason: "act" };
  }
}

/* ------------------------------------------------------------------ */
/*  Hooks                                                               */
/* ------------------------------------------------------------------ */

/** Whether this client answers for the actor: its first active owning player, else the active GM. */
async function answersFor(actor) {
  const { answererOf } = await import("./blow-doors.mjs");
  return answererOf(actor)?.id === game.user?.id;
}

/**
 * Register the doors' hooks once at init: the cast record and Arcane Siphon's offer as a spell card is posted; Spell
 * Immunity's end clipping the Spellcharge; Control Magic's keep at the start of the Spellbreaker's turn.
 */
export function registerSpellbreakerFeatures() {
  Hooks.on("createChatMessage", message => {
    recordCastFromCard(message).catch(err => console.warn("azeroth-rpg | the Spellbreaker's cast record", err));
  });
  Hooks.on("deleteActiveEffect", async (effect, options) => {
    const actor = effect?.parent;
    if (!effect?.flags?.[SCOPE]?.[SPELL_IMMUNITY_FLAG] || actor?.documentName !== "Actor" || options?.sbKeep) return;
    if (!(await answersFor(actor))) return;
    await immunityEnded(actor).catch(err => console.warn("azeroth-rpg | Spell Immunity's end", err));
  });
  Hooks.on("updateCombat", (combat, change) => {
    if (!("turn" in (change ?? {})) && !("round" in (change ?? {}))) return;
    offerKeep(combat).catch(err => console.warn("azeroth-rpg | Control Magic's keep", err));
  });
}
