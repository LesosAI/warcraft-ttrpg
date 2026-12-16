/**
 * **THE SPELLBREAKER'S EIGHT SPELLS, AT THE BOARD** (07, Arcane, *Restricted Spellbreaker*; the three-classes plan,
 * slice SB-C). `rules/spellbreaker-spells.mjs` is the law and the census; this module is the doors that do what no
 * generic descriptor carries:
 *
 *  - **Mana Fetter**: the fetter laid on a creature that fails (`layManaFetter`), the 2 more it pays for every spell
 *    (`spellbreakerCostMore`, read by `castSpell` beside Curse of Tongues), and its repeated Spirit Test at the end of
 *    each of its turns (07's escape record, `rules/escapes.mjs#SPELL_ESCAPE`, a pass deleting the fetter);
 *  - **Quick Ward**: the spell it answers found on the board (`incomingSpell`), the Ward laid (`layQuickWard`), the
 *    Ward applied to that spell's row at the Apply (`quickWardOnApply`), and its first reduction giving Spellcharge;
 *  - **Mana Pulse**: its enemies gathered round the caster, and the Power each failure loses;
 *  - **Ley Circle**: an enemy's price for a spell of the named school (`spellbreakerCostMore`); its ally Ward is the
 *    area's remains row (`rules/named-school.mjs#namedAreaTick`) and its upkeep the Sustain door's;
 *  - **Sapping Thread**: the Power lost and the Spellcharge gained, on a failure and on a success;
 *  - **Mana Rebuke**: its Bane on the creature's Casting Test at SL 2 (`effects/banes.mjs#layBane`, Pummel's door);
 *  - **Shared Ward**: four allies at most, and once a round the Spellcharge a reduction gives.
 *
 * Every door judges before anything is paid (D-768); a write on a creature this client does not own goes to the
 * active GM (`SB_SPELLS_QUERY`), whose handler judges again off the world and the card and never off the payload
 * (D-982). A Spellcharge gain names the `spell` source (`rules/named-gains.mjs#SPELLCHARGE_GAIN_SOURCES`).
 */
import { AZEROTH } from "../config.mjs";
import {
  FETTER_FLAG, GAINS_FLAG, LANDED_FLAG, SB_CARD_FLAG, SPELL_GAIN_SOURCE, SPELL_WARD_FLAG,
  claimed, gainSchool, incomingSpell, pulseLoss, quickWardRow, readCircle, readFetter, readPulse, readQuickWard, readRebuke,
  readSapping, readSelfRadius, readSharedWard, rebukeBanes, roundKey, sappingOutcome, sbCostMore, spellWardReduced
} from "../rules/spellbreaker-spells.mjs";
import { CAST_RECORD, feedbackPlan, schoolNamingNoSpell } from "../rules/spellbreaker-features.mjs";
import { SPELLCHARGE } from "../rules/spellcharge.mjs";
import { ESCAPE_FLAG, SPELL_ESCAPE, SPELL_ESCAPE_FLAG, escapeRecord } from "../rules/escapes.mjs";
import { NAMED_SCHOOL_FLAG, NAMED_SCHOOL_SPELLS, cleanNamedSchool } from "../rules/named-school.mjs";
import { rowStage } from "../rules/applied-rows.mjs";
import { gmAbsentFor } from "../rules/gm-writes.mjs";

/** The GM's door for a Spellbreaker spell's write on a creature the asking client does not own. */
export const SB_SPELLS_QUERY = "azeroth-rpg.spellbreakerSpells";

const SCOPE = "azeroth-rpg";
const int = v => Math.max(0, Math.trunc(Number(v)) || 0);
const t = (key, data = {}) => globalThis.game?.i18n?.format?.(key, data) ?? key;
const get = uuid => { try { return uuid ? fromUuidSync(uuid) : null; } catch { return null; } };
const schoolName = s => game.i18n.localize(AZEROTH.schools?.[s] ?? AZEROTH.spellSchools?.[s] ?? s ?? "");
const tokenOf = actor => actor?.getActiveTokens?.(true)?.[0] ?? null;
/** How many of the newest chat messages Quick Ward looks back through for the spell it answers. */
const LOOK_BACK = 30;
/** Mana Rebuke's Bane: on the creature's next Casting Test (`effects/banes.mjs`' kind). */
const REBUKE_BANE_KIND = "casting";

/** A refusal in words: the cast ends with nothing paid. */
function refuse(key, data = {}) {
  ui.notifications?.warn(t(key, data));
  return null;
}

/** Whether this client must ask a GM to write on `actor` and none is online (D-774). */
const noGM = actor => gmAbsentFor({ owned: [actor?.isOwner === true], isGM: game.user?.isGM === true, gmActive: Boolean(game.users?.activeGM) });

/** The spell's own entry, read once. */
const entryOf = spell => ({ effect: spell?.system?.effect ?? "", target: spell?.system?.target ?? "" });

/** The creature a card row names, with the row. */
async function namedOf(list) {
  const { targetActorOf } = await import("../dice/annotate.mjs");
  return (list ?? []).map(row => ({ row, actor: targetActorOf(row) })).filter(v => v.actor);
}

/** The world's round key for a creature's once-a-round gain (the fight's round, else a 6-second step). */
function roundOf(actor) {
  const fight = actor?.activeFight?.() ?? null;
  return roundKey({ combatId: fight?.started ? fight.id : null, round: fight?.started ? fight.round : null, worldTime: game.time?.worldTime ?? 0 });
}

/* ------------------------------------------------------------------ */
/*  The judgement, before anything is paid                              */
/* ------------------------------------------------------------------ */

/**
 * **A SPELLBREAKER SPELL, JUDGED BEFORE ANYTHING IS PAID** (D-768), from `workflows.castSpell` for a cast in scope
 * (`sbSpellCast`). Answers `{plan, list}` - `list` the cast's own creatures, replaced where the spell names them
 * itself (Mana Pulse's enemies) - or null with the refusal said in words.
 *
 * @param {{actor: Actor, spell: Item, list: object[], source?: object}} o
 * @returns {Promise<{plan: object, list: object[]}|null>}
 */
export async function judgeSbSpell({ actor, spell, list = [], source = null } = {}) {
  const id = spell?.system?.identifier ?? "";
  const { effect, target } = entryOf(spell);
  const named = await namedOf(list);
  const plan = { id, card: { id, by: actor?.uuid ?? null } };
  const oneTarget = () => (named.length === 1 ? named[0] : refuse("AZEROTH.SbSpell.Refuse.oneTarget", { spell: spell.name }));
  switch (id) {
    case "mana-fetter": {
      if (!oneTarget()) return null;
      plan.card.fetter = readFetter(effect);
      return { plan, list };
    }
    case "quick-ward": {
      const v = oneTarget();
      if (!v) return null;
      const read = readQuickWard(effect);
      // *When a spell is about to affect a creature*: the newest card naming it whose row has not landed.
      const cards = (game.messages?.contents ?? []).slice(-LOOK_BACK).reverse().map(m => ({ id: m.id, flags: m.flags?.[SCOPE] ?? {} }));
      const { targetActorOf } = await import("../dice/annotate.mjs");
      const incoming = incomingSpell(cards, {
        casterUuid: actor.uuid,
        rowIs: row => targetActorOf(row)?.uuid === v.actor.uuid,
        landed: (flags, index) => ["applied", "applying"].includes(rowStage(flags, index))
      });
      if (!incoming?.school) return refuse("AZEROTH.SbSpell.QuickWard.Refuse.noSpell", { name: v.actor.name });
      if (!v.actor.isOwner && noGM(v.actor)) return refuse("AZEROTH.SbSpell.Refuse.noGM");
      // 04's Warding Drill (rank 2) and Deep Wards raise the Ward (agent SB-B's seam, `effects/spellbreaker-talents.mjs`).
      const { sbWardRaise } = await import("./spellbreaker-talents.mjs");
      plan.quick = { ...incoming, targetUuid: v.actor.uuid, amount: (read?.amount ?? 0) + sbWardRaise(actor, spell.name), gain: read?.gain ?? 0 };
      return { plan, list };
    }
    case "mana-pulse": {
      // *Each enemy in the area*, the area a radius centred on the caster: the creatures gathered here become the card's rows.
      const feet = readSelfRadius(target);
      if (!tokenOf(actor) || feet === null) return refuse("AZEROTH.SbSpell.Refuse.noToken", { name: actor.name, spell: spell.name });
      const { creaturesWithin } = await import("../canvas/engaged.mjs");
      const { targetSnapshots } = await import("../applications/roll-dialog.mjs");
      const near = creaturesWithin(actor, feet, { who: "enemy" });
      const gathered = targetSnapshots(near.map(r => r.token));
      plan.card.pulse = readPulse(effect);
      return { plan, list: gathered };
    }
    case "sapping-thread": {
      if (!oneTarget()) return null;
      plan.card.sapping = readSapping(effect);
      return { plan, list };
    }
    case "mana-rebuke": {
      const v = oneTarget();
      if (!v) return null;
      if (!v.actor.isOwner && noGM(v.actor)) return refuse("AZEROTH.SbSpell.Refuse.noGM");
      plan.rebuke = { ...readRebuke(effect), targetUuid: v.actor.uuid };
      return { plan, list };
    }
    case "shared-ward": {
      // *Up to four allies*: a fifth creature named refuses the cast in words.
      const read = readSharedWard(effect, target);
      if (read?.max && list.length > read.max) return refuse("AZEROTH.SbSpell.SharedWard.Refuse.tooMany", { spell: spell.name, n: read.max });
      return { plan, list };
    }
    case "ley-circle":
      plan.card.circle = readCircle(effect);
      return { plan, list };
    default:
      return { plan, list };
  }
}

/* ------------------------------------------------------------------ */
/*  After the cast                                                      */
/* ------------------------------------------------------------------ */

/**
 * **WHAT A SPELLBREAKER SPELL DOES ONCE ITS CASTING TEST SUCCEEDS** that no descriptor carries: Quick Ward's Ward on
 * the creature the spell is about to affect, and Mana Rebuke's Bane at SL 2. Answers lines for the card.
 *
 * @param {{actor: Actor, spell: Item, plan: object, sl?: number, cast?: string}} o
 * @returns {Promise<string[]>}
 */
export async function sbSpellAfterCast({ actor, spell, plan, sl = 0, cast = null } = {}) {
  const lines = [];
  if (plan?.quick) {
    const target = get(plan.quick.targetUuid);
    if (target) lines.push(await layQuickWard(actor, target, { ...plan.quick, cast }));
  }
  if (plan?.rebuke) {
    const read = plan.rebuke;
    const victim = get(read.targetUuid);
    const banes = rebukeBanes(read, sl);
    if (victim && banes > 0) {
      const { layBane } = await import("./banes.mjs");
      // A Bane LAID on the creature's next Casting Test, not a Casting Test rolled here: the kind is named through
      // `REBUKE_BANE_KIND`, so the Engaged and Augment censuses (which find a roll by its literal kind) never count it.
      const laid = await layBane({ victim, kind: REBUKE_BANE_KIND, banes, source: spell?.name ?? "", by: actor });
      lines.push(t(laid ? "AZEROTH.SbSpell.Rebuke.Bane" : "AZEROTH.SbSpell.Rebuke.NoBane", { name: victim.name, sl: read.sl }));
    }
  }
  return lines.filter(Boolean);
}

/**
 * **QUICK WARD LAID**: on this client where it owns the creature, else the GM's. Answers the card's line.
 */
async function layQuickWard(caster, target, quick) {
  if (target.isOwner) {
    const done = await quickWardHere(caster, target, quick);
    return done ? t("AZEROTH.SbSpell.QuickWard.Laid", { name: target.name, n: done.amount, school: schoolName(done.school) }) : null;
  }
  if (!game.users?.activeGM) return t("AZEROTH.SbSpell.Refuse.noGM");
  try {
    const done = await game.users.activeGM.query(SB_SPELLS_QUERY, {
      act: "quickWard", casterUuid: caster.uuid, targetUuid: target.uuid, messageId: quick.messageId, index: quick.index, cast: quick.cast ?? null
    }, { timeout: 10000 });
    return done?.ok ? t("AZEROTH.SbSpell.QuickWard.Laid", { name: target.name, n: done.amount, school: schoolName(done.school) }) : t("AZEROTH.SbSpell.QuickWard.NotLaid", { name: target.name });
  } catch (err) {
    console.warn("azeroth-rpg | Quick Ward", err);
    return t("AZEROTH.SbSpell.QuickWard.NotLaid", { name: target.name });
  }
}

/**
 * The Ward written: `Ward N` against the school as a `final` change, until the end of the caster's next turn (the
 * world's round out of a fight), and the record of the spell it answers. A second Quick Ward from the same caster on
 * the same creature replaces the first.
 */
async function quickWardHere(caster, target, { school, amount, gain = 0, messageId, index, cast = null }) {
  const s = cleanNamedSchool(school);
  if (!s || int(amount) < 1) return null;
  const { spanOn } = await import("./durations.mjs");
  const { wardChanges } = await import("../rules/class-talents.mjs");
  const stale = target.effects.filter(e => e.flags?.[SCOPE]?.[SPELL_WARD_FLAG]?.by === caster.uuid).map(e => e.id);
  if (stale.length) await target.deleteEmbeddedDocuments("ActiveEffect", stale);
  const spell = caster.items?.find?.(i => i.type === "spell" && i.system?.identifier === "quick-ward") ?? null;
  await target.createEmbeddedDocuments("ActiveEffect", [{
    name: t("AZEROTH.NamedSchool.EffectName", { spell: spell?.name ?? "Quick Ward", school: schoolName(s) }),
    img: spell?.img ?? "icons/svg/shield.svg",
    origin: caster.uuid,
    system: { changes: wardChanges({ schools: [s], amount: int(amount) }) },
    ...(spanOn(target, { of: "caster", value: 1 }, caster) ?? {}),
    flags: { [SCOPE]: {
      identifier: "quick-ward", cast,
      [SPELL_WARD_FLAG]: { by: caster.uuid, school: s, amount: int(amount), gain: int(gain), messageId: String(messageId ?? ""), index: int(index), gained: false }
    } }
  }]);
  return { school: s, amount: int(amount) };
}

/**
 * **THE WARD APPLIES TO THAT SPELL** (07's Quick Ward), at the Apply of the card it answers
 * (`dice/chat.mjs#applyDamageToTargets`): the row resolved again with the Ward added. Null where no Quick Ward on the
 * creature answers this card, or the row recorded nothing to resolve again.
 *
 * @param {Actor} actor  the creature struck
 * @param {ChatMessage} message  the card being applied
 * @param {object|null} dealt  the row the Apply would land
 * @returns {Promise<object|null>}
 */
export async function quickWardOnApply(actor, message, dealt) {
  const effect = (actor?.effects ?? []).find(e => e.active !== false && e.flags?.[SCOPE]?.[SPELL_WARD_FLAG]?.messageId === message?.id);
  const ward = effect?.flags?.[SCOPE]?.[SPELL_WARD_FLAG] ?? null;
  if (!ward || !dealt) return null;
  const row = quickWardRow(dealt, { school: ward.school, amount: ward.amount });
  if (row && row.quickWardPrevented > 0) ui.notifications?.info(t("AZEROTH.SbSpell.QuickWard.Applied", { name: actor.name, n: row.quickWardPrevented }));
  return row;
}

/* ------------------------------------------------------------------ */
/*  After a Resist                                                      */
/* ------------------------------------------------------------------ */

/**
 * **WHAT A RESIST ON A SPELLBREAKER SPELL'S CARD LANDS** (from `dice/chat.mjs#rollResists`, on the client that rolled
 * the Test, which owns the creature): Mana Fetter's fetter on a failure, Mana Pulse's Power on a failure, and Sapping
 * Thread's Power and Spellcharge on either. One landing a creature a card.
 *
 * @returns {Promise<string[]>}
 */
export async function sbSpellAfterResist({ message, actor, passed = false } = {}) {
  const f = message?.flags?.[SCOPE] ?? {};
  const plan = f[SB_CARD_FLAG] ?? null;
  if (!plan || !actor || f.success === false) return [];
  const landed = actor.getFlag?.(SCOPE, LANDED_FLAG) ?? {};
  if (landed[message.id]) return [t("AZEROTH.SbSpell.Landed.Already", { name: actor.name })];
  // Claimed before anything lands, with nothing waited on between the check and the claim (FIX-2; the features door's shape).
  if (actor.isOwner) await actor.setFlag(SCOPE, LANDED_FLAG, { ...Object.fromEntries(Object.entries(landed).slice(-19)), [message.id]: true });
  const caster = get(plan.by);
  const lines = [];
  if (plan.id === "mana-fetter" && !passed && plan.fetter) {
    await layManaFetter(actor, { read: plan.fetter, caster, dc: Number(f.spellDC) || null, cast: f.cast ?? message.id, messageId: message.id, duration: f.duration ?? null, img: f.spellImg ?? null, name: f.spellName ?? "" });
    lines.push(t("AZEROTH.SbSpell.Fetter.Laid", { name: actor.name, n: plan.fetter.more }));
  }
  if (plan.id === "mana-pulse" && plan.pulse) {
    const loss = pulseLoss(plan.pulse, passed);
    if (loss > 0) {
      const lost = await losePower(actor, loss);
      lines.push(t("AZEROTH.SbSpell.Power.Lost", { name: actor.name, n: lost }));
    }
  }
  if (plan.id === "sapping-thread" && plan.sapping) {
    const read = plan.sapping;
    const out = sappingOutcome(read, passed);
    const lost = out.power > 0 ? await losePower(actor, out.power) : 0;
    lines.push(t("AZEROTH.SbSpell.Power.Lost", { name: actor.name, n: lost }));
    // *The school of the spell it cast most recently*: the cast record, else a spell it holds (the GM names one of
    // several), else Arcane (the page's rule for a gain that names no spell; `schoolNamingNoSpell`).
    const named = schoolNamingNoSpell({ record: actor.getFlag?.(SCOPE, CAST_RECORD.flag) ?? null, fightId: null, held: heldSchools(actor) });
    if (caster && out.charge > 0) {
      const line = await gainFromSpell(caster, { school: named.school, n: out.charge, kind: "sap", key: `sap:${message.id}:${actor.uuid}`, messageId: message.id, targetUuid: actor.uuid });
      if (line) lines.push(line);
      if (named.from === "gm") lines.push(t("AZEROTH.Spellbreaker.Surge.GmSchool", { name: actor.name, school: schoolName(named.school) }));
    }
  }
  return lines;
}

/** The schools of the spells a creature holds, one entry a spell. */
function heldSchools(actor) {
  return [...(actor?.items ?? [])].filter(i => i.type === "spell").map(i => i.system?.damage?.school ?? i.system?.school ?? null).filter(Boolean);
}

/**
 * **MANA FETTER ON THE CREATURE THAT FAILED**: one carrier, no status, the 2 more its spells cost (`FETTER_FLAG`, read
 * by `spellbreakerCostMore`) and 07's repeated Spirit Test at the end of each of its turns as a `SPELL_ESCAPE` escape,
 * a pass deleting the carrier. Spans the card's duration. A second fetter from the same caster replaces the first.
 */
export async function layManaFetter(actor, { read, caster = null, dc = null, cast = null, messageId = null, duration = null, img = null, name = "" } = {}) {
  if (!actor || !read) return null;
  const { spanOn, minuteSpan } = await import("./durations.mjs");
  const by = caster?.uuid ?? null;
  const stale = actor.effects.filter(e => by && e.flags?.[SCOPE]?.[FETTER_FLAG]?.by === by).map(e => e.id);
  if (stale.length) await actor.deleteEmbeddedDocuments("ActiveEffect", stale);
  const span = (duration ? spanOn(actor, duration, caster) : null) ?? minuteSpan(actor, 1) ?? {};
  const [laid] = await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: name || "Mana Fetter",
    img: img ?? "icons/svg/net.svg",
    origin: by,
    statuses: [],
    system: { changes: [] },
    ...span,
    flags: { [SCOPE]: {
      identifier: "mana-fetter", cast, messageId,
      [FETTER_FLAG]: { more: int(read.more), by, cast, messageId },
      [SPELL_ESCAPE_FLAG]: { source: name || "Mana Fetter", cast },
      ...(read.repeat ? { [ESCAPE_FLAG]: escapeRecord({ condition: SPELL_ESCAPE, on: read.repeat, resilience: "spirit", banes: 0 }, { dc, caster: by, source: name || "Mana Fetter", cast }) } : {})
    } }
  }]);
  return laid ?? null;
}

/** The Power lost, written on this client (the roller owns the creature); what actually moved is answered. */
async function losePower(victim, amount) {
  const plan = feedbackPlan(victim.poolSnapshot?.() ?? [], { burn: amount });
  if (!plan.pool || plan.lost <= 0) return 0;
  if (!victim.isOwner) return 0;
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const moved = await adjustPool(victim, { kind: "power", name: plan.pool.name ?? null, itemId: plan.pool.itemId ?? null }, -plan.lost);
  return Math.max(0, int(moved?.before) - int(moved?.after));
}

/* ------------------------------------------------------------------ */
/*  Spellcharge a spell gives                                           */
/* ------------------------------------------------------------------ */

/**
 * **SPELLCHARGE A SPELL GIVES**, through the one pool door with the `spell` source, claimed once under `key` on the
 * caster (`GAINS_FLAG`): on this client where it owns the caster, else the GM's, whose handler judges the claim off
 * the card or the effect again. Answers a line for the card, or null where the caster holds no Spellcharge.
 */
async function gainFromSpell(caster, { school = null, n = 1, kind, key, messageId = null, targetUuid = null, effectUuid = null } = {}) {
  const { spellchargeOf } = await import("./spellbreaker-features.mjs");
  if (!caster || !spellchargeOf(caster) || int(n) < 1) return null;
  const s = gainSchool(school);
  let done = null;
  if (caster.isOwner) done = await gainHere(caster, { school: s, n, key });
  else if (game.users?.activeGM) {
    try {
      // The GM's client asks the at-cap chooser (`spellbreaker-features.mjs#askRelease`) before it writes, so the query
      // waits past the chooser (FIX-2, R2 M1).
      done = await game.users.activeGM.query(SB_SPELLS_QUERY, { act: "gain", casterUuid: caster.uuid, kind, key, school: s, n: int(n), messageId, targetUuid, effectUuid }, { timeout: 75000 });
    } catch (err) {
      console.warn("azeroth-rpg | a Spellbreaker spell's Spellcharge", err);
    }
  }
  if (done?.reason === "claimed") return null;
  if (!done?.ok) return t("AZEROTH.Spellbreaker.Gain.None", { name: caster.name, school: schoolName(s) });
  const gained = int(done.gained?.[s]) || Math.max(0, int(done.after) - int(done.before));
  const freed = Object.entries(done.released ?? {}).filter(([, v]) => int(v) > 0).map(([x, v]) => `${int(v)} ${schoolName(x)}`);
  if (gained > 0 && freed.length) return t("AZEROTH.Spellbreaker.Gain.Released", { name: caster.name, n: gained, school: schoolName(s), released: freed.join(", ") });
  return gained > 0
    ? t("AZEROTH.Spellbreaker.Gain.Line", { name: caster.name, n: gained, school: schoolName(s) })
    : t("AZEROTH.Spellbreaker.Gain.AtCap", { name: caster.name, school: schoolName(s) });
}

/** The claim, then the gain, on a client that owns the caster. */
async function gainHere(caster, { school, n, key }) {
  const next = claimed(caster.getFlag?.(SCOPE, GAINS_FLAG) ?? {}, key);
  if (!next) return { ok: false, reason: "claimed" };
  await caster.setFlag(SCOPE, GAINS_FLAG, next);
  // At the cap, the player may let go of a point to keep the new one (FIX-2, R2 M1): the one chooser, then the release.
  const { askRelease } = await import("./spellbreaker-features.mjs");
  const release = await askRelease(caster, school, int(n));
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  return adjustPool(caster, { kind: "momentum", name: SPELLCHARGE }, int(n), { school, release, options: { spellchargeGain: SPELL_GAIN_SOURCE } });
}

/* ------------------------------------------------------------------ */
/*  A Ward that reduced a blow                                          */
/* ------------------------------------------------------------------ */

/** The caster a Shared Ward effect answers to: its card's caster, else its origin. */
function sharedCaster(effect) {
  const f = effect.flags?.[SCOPE] ?? {};
  const card = f.messageId ? game.messages?.get(f.messageId) : null;
  return get(card?.flags?.[SCOPE]?.caster ?? null) ?? get(effect.origin ?? null);
}

/**
 * **A SPELLBREAKER WARD THAT REDUCED A BLOW** (Quick Ward: *The first time this Ward reduces damage ... you gain 1
 * Spellcharge of that school*; Shared Ward: *Once a round, when one of these Wards reduces damage, you gain 1
 * Spellcharge of that school*), from `AzerothActor#applyDamage` after the Ward's own credit. Never throws into the
 * damage door.
 *
 * @param {Actor} actor  the creature struck
 * @param {{type?: string|null, wardTook?: number}} blow
 */
export async function sbSpellWardsAfterBlow(actor, { type = null, wardTook = 0 } = {}) {
  try {
    if (!actor || int(wardTook) < 1 || !type) return;
    const wardTotal = int(actor.system?.ward?.[type]);
    for (const effect of [...(actor.effects ?? [])]) {
      if (effect.active === false || effect.disabled === true) continue;
      const f = effect.flags?.[SCOPE] ?? {};
      const quick = f[SPELL_WARD_FLAG];
      if (quick && !quick.gained && int(quick.gain) > 0 && spellWardReduced({ school: quick.school, amount: quick.amount }, { type, wardTook, wardTotal })) {
        if (actor.isOwner) await effect.setFlag(SCOPE, SPELL_WARD_FLAG, { ...quick, gained: true });
        const line = await gainFromSpell(get(quick.by), { school: quick.school, n: quick.gain, kind: "quick", key: `quick:${effect.uuid}`, effectUuid: effect.uuid, targetUuid: actor.uuid });
        if (line) ui.notifications?.info(line);
      }
      if (f.identifier === "shared-ward" && cleanNamedSchool(f[NAMED_SCHOOL_FLAG])) {
        const school = cleanNamedSchool(f[NAMED_SCHOOL_FLAG]);
        const amount = int(NAMED_SCHOOL_SPELLS["shared-ward"]?.ward);
        if (!spellWardReduced({ school, amount }, { type, wardTook, wardTotal })) continue;
        const caster = sharedCaster(effect);
        if (!caster) continue;
        const read = readSharedWard(caster.items?.find?.(i => i.type === "spell" && i.system?.identifier === "shared-ward")?.system?.effect ?? "");
        const n = read?.gain ?? 1;
        const line = await gainFromSpell(caster, { school, n, kind: "shared", key: `shared:${roundOf(caster)}`, effectUuid: effect.uuid, targetUuid: actor.uuid });
        if (line) ui.notifications?.info(line);
      }
    }
  } catch (err) {
    console.warn("azeroth-rpg | a Spellbreaker spell's Ward", err);
  }
}

/* ------------------------------------------------------------------ */
/*  The price a cast pays                                               */
/* ------------------------------------------------------------------ */

/**
 * **WHAT MANA FETTER AND LEY CIRCLE ADD TO A SPELL'S PRICE** (*each spell it casts costs 2 more Mana or Power*; *An
 * enemy inside the circle pays 2 more Mana or Power for each spell of that school it casts*), from
 * `workflows.castSpell` beside Curse of Tongues, before the caster's discounts. The circles are the Ley Circles on the
 * caster's scene whose Region it stands inside, as the circle's caster's enemy (`area-strikes.mjs#relationTo`).
 *
 * @param {Actor} actor  the creature casting
 * @param {{school?: string|null}} o  the spell's own school
 * @returns {Promise<number>}
 */
export async function spellbreakerCostMore(actor, { school = null } = {}) {
  const token = tokenOf(actor);
  const scene = token?.document?.parent ?? null;
  const circles = [];
  if (scene?.regions) {
    const { relationTo } = await import("./area-strikes.mjs");
    const { casterTokenOn } = await import("../canvas/sustained-areas.mjs");
    const doc = token.document;
    for (const region of scene.regions) {
      const f = region.flags?.[SCOPE] ?? {};
      if (f.identifier !== "ley-circle") continue;
      const named = cleanNamedSchool(f[NAMED_SCHOOL_FLAG]);
      if (!named) continue;
      let inside = false;
      try {
        inside = doc.testInsideRegion(region);
      } catch {
        inside = false;
      }
      if (!inside) continue;
      const caster = get(f.caster);
      if (!caster || caster.uuid === actor.uuid) continue;
      const casterToken = casterTokenOn(scene, f.source ?? null, caster);
      if (relationTo({ caster, casterToken, actor, token: doc }) !== "enemy") continue;
      const card = f.messageId ? game.messages?.get(f.messageId) : null;
      const read = card?.flags?.[SCOPE]?.[SB_CARD_FLAG]?.circle
        ?? readCircle(caster.items?.find?.(i => i.type === "spell" && i.system?.identifier === "ley-circle")?.system?.effect ?? "");
      if (read?.more) circles.push({ school: named, more: read.more });
      // 04's Circle Keeper (agent SB-B's seam): *its added cost apply to both* schools named at the cast.
      const second = cleanNamedSchool(f.sbSecondSchool);
      if (read?.more && second && second !== named) circles.push({ school: second, more: read.more });
    }
  }
  return sbCostMore({ effects: actor.effects ?? [], circles, school });
}

/* ------------------------------------------------------------------ */
/*  The GM's door                                                       */
/* ------------------------------------------------------------------ */

/**
 * The GM's handler (`SB_SPELLS_QUERY`): a write a Spellbreaker spell makes on a creature the asking client does not
 * own, judged again here off the world and the card, every amount worked out here (D-982).
 *
 *  - `quickWard`: the asker owns the caster, the card is a spell card naming the creature at that row, and the school
 *    and the Ward are read off the card and the caster's spell;
 *  - `gain`: a claim the card (`sap`) or the effect (`quick`, `shared`) vouches for, the count held to the entry's.
 */
export async function sbSpellsQueryHandler(payload = {}, { user = null } = {}) {
  if (!game.user?.isGM) return { ok: false, reason: "gm" };
  const asker = user ?? game.user;
  const caster = get(payload.casterUuid);
  if (!caster) return { ok: false, reason: "gone" };
  const owns = doc => Boolean(doc && (asker?.isGM || doc.testUserPermission?.(asker, "OWNER")));
  const { targetActorOf } = await import("../dice/annotate.mjs");
  switch (payload.act) {
    case "quickWard": {
      const target = get(payload.targetUuid);
      const message = game.messages?.get(String(payload.messageId ?? ""));
      const f = message?.flags?.[SCOPE] ?? {};
      const index = int(payload.index);
      if (!owns(caster) || !target || f.kind !== "spell" || targetActorOf(f.targets?.[index])?.uuid !== target.uuid) return { ok: false, reason: "refused" };
      const spell = caster.items?.find?.(i => i.type === "spell" && i.system?.identifier === "quick-ward") ?? null;
      const read = readQuickWard(spell?.system?.effect ?? "");
      if (!read) return { ok: false, reason: "refused" };
      const { incomingSchool } = await import("../rules/spellbreaker-spells.mjs");
      // The talents' raise read again here off the caster (Warding Drill, Deep Wards; agent SB-B).
      const { sbWardRaise } = await import("./spellbreaker-talents.mjs");
      const done = await quickWardHere(caster, target, { school: incomingSchool(f, index), amount: read.amount + sbWardRaise(caster, spell?.name ?? "Quick Ward"), gain: read.gain, messageId: message.id, index, cast: payload.cast ?? null });
      return done ? { ok: true, ...done } : { ok: false, reason: "school" };
    }
    case "gain": {
      const target = get(payload.targetUuid);
      if (!owns(caster) && !owns(target)) return { ok: false, reason: "refused" };
      let n = 0;
      let key = null;
      if (payload.kind === "sap") {
        const message = game.messages?.get(String(payload.messageId ?? ""));
        const f = message?.flags?.[SCOPE] ?? {};
        const plan = f[SB_CARD_FLAG] ?? null;
        const named = (f.targets ?? []).some(row => targetActorOf(row)?.uuid === target?.uuid);
        if (plan?.id !== "sapping-thread" || plan.by !== caster.uuid || !named) return { ok: false, reason: "refused" };
        n = Math.min(int(payload.n), int(plan.sapping?.fail?.charge));
        key = `sap:${message.id}:${target.uuid}`;
      } else if (payload.kind === "quick") {
        const effect = get(payload.effectUuid);
        const quick = effect?.flags?.[SCOPE]?.[SPELL_WARD_FLAG];
        if (!quick || quick.by !== caster.uuid) return { ok: false, reason: "refused" };
        n = int(quick.gain);
        key = `quick:${effect.uuid}`;
      } else if (payload.kind === "shared") {
        const effect = get(payload.effectUuid);
        if (effect?.flags?.[SCOPE]?.identifier !== "shared-ward" || sharedCaster(effect)?.uuid !== caster.uuid) return { ok: false, reason: "refused" };
        n = 1;
        key = `shared:${roundOf(caster)}`;
      } else return { ok: false, reason: "kind" };
      if (n < 1) return { ok: false, reason: "refused" };
      return gainHere(caster, { school: gainSchool(payload.school), n, key });
    }
    default: return { ok: false, reason: "act" };
  }
}
