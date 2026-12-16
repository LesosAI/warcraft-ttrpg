/**
 * **WHAT THE VOIDCALLER'S SPELLS LEAVE STANDING, WRITTEN** (07 §14; the three-classes plan, VC-C2). The law is
 * `rules/voidcaller-spell-states.mjs`. The doors:
 *
 * - `judgeVcStates` (from `effects/voidcaller-spells.mjs#judgeVcSpell`, before anything is paid): Night Terror's once a
 *   Long Rest and its sleepless, Lure of the Deep's point, Overheard Thoughts' Mindstatic and What the Walls Heard's
 *   once a day in a place - refused in words with nothing spent.
 * - `vcStatesAfterResist` (from `vcSpellAfterResist`, a failed Resist, on the resister's client): the compelled
 *   attack's mark (Gibbering Chorus, Riot of Voices) and Madness of Yogg-Saron's carrier with its repeat Test, Night
 *   Terror's dream, Lure of the Deep's pull and N'Zoth's Maw's carrier; and Overheard Thoughts' prompt to the GM.
 * - `vcStatesAfterCast` (from `dice/workflows.mjs#castSpell` once the Casting Test succeeds): Between the Walls' Fatigue
 *   Test for each creature brought, and What the Walls Heard's prompt to the GM with its record of the place.
 * - `vcCompelledAttack` / `vcCompelledSpent` (from `dice/workflows.mjs#rollTest`, before and after the budget).
 * - `vcSpellsTurnStart` / `vcSpellsTurnEnd` (from `AzerothCombat`, the active GM): the Lure's walk, the Maw's lost
 *   turn and its 8 Shadow damage.
 * - `registerVcSpellStateHooks` (from `azeroth.mjs`): on the active GM, Lidless Watch's sight, the Maw's sinking and
 *   return, and Devouring Dark's ending of what its area overlaps.
 */

import {
  VC_STATE, VC_STATE_SPELLS, compelledRefusal, devourMurmur, devourPicks, lidlessPatch, lidlessRestore, lureMoveFeet,
  lurePointRefusal, mindstaticRefusal, nearestOf, nightTerrorRefusal, openSpaceNear, readCompelled, readDevour, readLidless,
  readLure, readMaw, readNightTerror, readOnceADayHere, readWallsFatigue, stateOf, wallsHeardRecord, wallsHeardRefusal
} from "../rules/voidcaller-spell-states.mjs";
import { ESCAPE_FLAG, SPELL_ESCAPE, SPELL_ESCAPE_FLAG, escapeRecord } from "../rules/escapes.mjs";
import { ENDS_ON_DAMAGE_FLAG } from "../rules/signatures.mjs";
import { VC_BAR_FLAG } from "../rules/voidcaller-talents.mjs";

const SCOPE = "azeroth-rpg";
/** The prompt purpose of Between the Walls' Fatigue Test. */
export const VC_SPELL_TEST_PURPOSE = "vcSpellTest";
const t = (key, data = {}) => game.i18n.format(key, data);
const isGM = () => game.user?.isGM === true;
const actorAt = uuid => {
  if (!uuid) return null;
  try {
    const doc = fromUuidSync(uuid);
    return doc?.documentName === "Actor" ? doc : null;
  } catch {
    return null;
  }
};

function refuse(key, data = {}) {
  ui.notifications?.warn(t(key.startsWith("AZEROTH.") ? key : `AZEROTH.VcSpell.Refuse.${key}`, data));
  return null;
}

/** The token a row names, on its own scene. */
function tokenOfRow(row) {
  const scene = (row?.sceneId && game.scenes?.get(row.sceneId)) || canvas?.scene || null;
  return row?.tokenId ? scene?.tokens?.get(row.tokenId) ?? null : null;
}

/** An actor's token on the viewed scene, else on any scene it stands on. */
function tokenOf(actor) {
  const own = actor?.getActiveTokens?.(true, true) ?? [];
  return own.find(tk => tk.parent?.id === canvas?.scene?.id) ?? own[0] ?? null;
}

/** The regions of one spell on a scene. */
const regionsOf = (scene, identifier) => [...(scene?.regions ?? [])].filter(r => r.flags?.[SCOPE]?.identifier === identifier);

/** Whether a token stands in a region (the document's own test). */
function inside(token, region) {
  try {
    return Boolean(token?.parent) && token.parent === region.parent && token.testInsideRegion(region) === true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/*  Judged before anything is paid                                      */
/* ------------------------------------------------------------------ */

/**
 * **THE STATE SPELLS, JUDGED BEFORE ANYTHING IS PAID** (D-768's order). Answers what the card carries
 * (`{lure, wallsHeard}`), or null where the cast is refused in words.
 *
 * @param {{actor: Actor, spell: Item, list?: object[], source?: object|null}} o
 * @returns {Promise<object|null>}
 */
export async function judgeVcStates({ actor, spell, list = [], source = null } = {}) {
  const sys = spell?.system ?? {};
  const id = sys.identifier ?? "";
  const name = spell?.name ?? "";
  const card = {};
  const { targetActorOf } = await import("../dice/annotate.mjs");

  // **NIGHT TERROR**: once each Long Rest, never on a creature that does not sleep.
  if (id === VC_STATE_SPELLS.nightTerror && readNightTerror(sys.effect, sys.duration?.text)) {
    const { kindsOfActor } = await import("./area-strikes.mjs");
    for (const row of list) {
      const who = targetActorOf(row);
      if (!who) continue;
      const why = nightTerrorRefusal({ marked: Boolean(stateOf([...(who.effects ?? [])], VC_STATE.nightTerror)), kinds: [...kindsOfActor(who)] });
      if (why) return refuse(`AZEROTH.VcSpell.Refuse.NightTerror.${why}`, { name: who.name, spell: name });
    }
  }

  // **LURE OF THE DEEP**: one creature, and the point it must move toward, within 60 feet of it.
  const lure = id === VC_STATE_SPELLS.lure ? readLure(sys.effect) : null;
  if (lure) {
    if (list.length !== 1) return refuse("AZEROTH.VcSpell.Refuse.Lure.oneTarget", { spell: name });
    const token = tokenOfRow(list[0]);
    if (token) {
      const { pickPoint } = await import("../canvas/place.mjs");
      const { feetToPoint } = await import("../canvas/footprints.mjs");
      const point = await pickPoint({
        hint: t("AZEROTH.VcSpell.Lure.Hint", { name: token.name, feet: lure.feet }),
        sceneId: token.parent.id,
        accept: p => {
          if (lurePointRefusal(feetToPoint(token, p), lure.feet) === null) return true;
          ui.notifications?.warn(t("AZEROTH.VcSpell.Refuse.Lure.far", { name: token.name, feet: lure.feet }));
          return false;
        }
      });
      if (!point) return null;
      card.lure = { sceneId: token.parent.id, x: Math.round(point.x), y: Math.round(point.y) };
    }
  }

  // **OVERHEARD THOUGHTS**: a target inside a Mindstatic, or with its boundary between them, cannot be read.
  if (id === VC_STATE_SPELLS.overheard) {
    const own = source?.tokenId ? tokenOfRow(source) : tokenOf(actor);
    for (const row of list) {
      const token = tokenOfRow(row);
      if (!token) continue;
      const statics = regionsOf(token.parent, VC_STATE_SPELLS.mindstatic);
      const why = mindstaticRefusal({ targetInside: statics.some(r => inside(token, r)), casterInside: Boolean(own) && statics.some(r => inside(own, r)) });
      if (why) return refuse(`AZEROTH.VcSpell.Refuse.Mindstatic.${why}`, { name: token.name, spell: name });
    }
  }

  // **WHAT THE WALLS HEARD**: once a day in the same place, the place its caster stands.
  if (id === VC_STATE_SPELLS.wallsHeard && readOnceADayHere(sys.effect)) {
    const own = source?.tokenId ? tokenOfRow(source) : tokenOf(actor);
    if (own?.parent) {
      const { centreOf } = await import("./demon-hunter-sight.mjs");
      const c = centreOf(own);
      const per = (own.parent.grid?.size ?? 100) / (Number(own.parent.grid?.distance) || 5);
      const now = game.time?.worldTime ?? 0;
      if (wallsHeardRefusal(actor.getFlag?.(SCOPE, VC_STATE.wallsHeard) ?? [], { sceneId: own.parent.id, x: c.x, y: c.y, now, feet: 30, per })) {
        return refuse("AZEROTH.VcSpell.Refuse.WallsHeard.today", { spell: name });
      }
      card.wallsHeard = { sceneId: own.parent.id, x: Math.round(c.x), y: Math.round(c.y) };
    }
  }
  return card;
}

/* ------------------------------------------------------------------ */
/*  A failed Resist                                                     */
/* ------------------------------------------------------------------ */

/** An Active Effect of the spell on the creature, replacing the same caster's earlier one. */
async function layState(actor, { flag, caster, name, img, description, span, extra = {}, cast = null, identifier = null }) {
  const prior = [...(actor.effects ?? [])].filter(e => e.flags?.[SCOPE]?.[flag] && e.flags[SCOPE][flag].by === (caster?.uuid ?? null)).map(e => e.id);
  if (prior.length) await actor.deleteEmbeddedDocuments("ActiveEffect", prior);
  const [made] = await actor.createEmbeddedDocuments("ActiveEffect", [{
    name, img: img ?? "icons/svg/terror.svg", origin: caster?.uuid ?? null, description: description ?? "", ...(span ?? {}),
    showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS, system: { changes: [] },
    flags: { [SCOPE]: { ...(identifier ? { identifier } : {}), ...(cast ? { cast } : {}), ...extra } }
  }]);
  return made ?? null;
}

/**
 * **WHAT A FAILED RESIST OF A STATE SPELL LAYS** (07 §14). Runs on the client that rolled the creature's Test, which owns
 * it. Answers the lines it said.
 *
 * @param {{message: ChatMessage, actor: Actor, caster?: Actor|null}} o
 * @returns {Promise<string[]>}
 */
export async function vcStatesAfterResist({ message, actor, caster = null } = {}) {
  const lines = [];
  const flags = message?.flags?.[SCOPE] ?? {};
  const id = flags.identifier ?? "";
  const effect = flags.effectHTML ?? "";
  const spell = flags.spellName ?? "";
  const img = flags.spellImg ?? null;
  const durations = await import("./durations.mjs");

  // **THE COMPELLED ATTACK**: a mark to the end of its next turn, or Madness' carrier for the minute with its repeat Test.
  const compelled = readCompelled(effect);
  if (compelled) {
    const repeat = compelled.repeats ? {
      [SPELL_ESCAPE_FLAG]: { by: caster?.uuid ?? null, source: spell, cast: flags.cast ?? null },
      [ESCAPE_FLAG]: escapeRecord({ condition: SPELL_ESCAPE, on: "turnEnd", resilience: flags.voidcallerSpell?.resilience ?? "spirit", banes: 0 },
        { dc: flags.spellDC ?? null, caster: caster?.uuid ?? null, source: spell, cast: flags.cast ?? null })
    } : {};
    const span = compelled.span === "duration" ? (durations.spanOn(actor, flags.duration ?? null, caster) ?? {}) : (durations.untilEndOfNextTurnOrRound(actor) ?? {});
    await layState(actor, {
      flag: VC_STATE.compelled, caster, name: spell, img, description: effect, span,
      identifier: compelled.span === "duration" ? id : null, cast: compelled.span === "duration" ? flags.cast ?? null : null,
      extra: { [VC_STATE.compelled]: { by: caster?.uuid ?? null, source: spell, mode: compelled.mode }, ...repeat }
    });
    lines.push(t(compelled.mode === "first" ? "AZEROTH.VcSpell.Compelled.First" : "AZEROTH.VcSpell.Compelled.Only", { name: actor.name, spell }));
  }

  // **NIGHT TERROR**: the dream waits for the Long Rest it spoils.
  if (readNightTerror(effect, flags.duration?.text ?? "")) {
    await layState(actor, {
      flag: VC_STATE.nightTerror, caster, name: spell, img, description: effect, span: durations.spanOn(actor, flags.duration ?? null, caster) ?? {},
      extra: { [VC_STATE.nightTerror]: { by: caster?.uuid ?? null, source: spell } }
    });
    lines.push(t("AZEROTH.VcSpell.NightTerror.Laid", { name: actor.name, spell }));
  }

  // **LURE OF THE DEEP**: the point, the barred Reaction, and the end on damage.
  const lure = readLure(effect);
  if (lure && flags.voidcallerSpell?.lure) {
    await layState(actor, {
      flag: VC_STATE.lure, caster, name: spell, img, description: effect, span: durations.untilEndOfNextTurnOrRound(actor) ?? {},
      extra: {
        [VC_STATE.lure]: { by: caster?.uuid ?? null, source: spell, point: flags.voidcallerSpell.lure },
        [VC_BAR_FLAG]: { reaction: true, source: spell },
        ...(lure.endsOnDamage ? { [ENDS_ON_DAMAGE_FLAG]: true } : {})
      }
    });
    lines.push(t("AZEROTH.VcSpell.Lure.Laid", { name: actor.name, spell }));
  }

  // **N'ZOTH'S MAW**: the carrier for the minute; the active GM sinks the token (`registerVcSpellStateHooks`).
  const maw = readMaw(effect);
  if (maw) {
    const token = actor.getActiveTokens?.(true, true)?.[0] ?? null;
    await layState(actor, {
      flag: VC_STATE.maw, caster, name: spell, img, description: effect, span: durations.spanOn(actor, flags.duration ?? null, caster) ?? {},
      identifier: id, cast: flags.cast ?? null,
      extra: {
        [VC_STATE.maw]: { by: caster?.uuid ?? null, source: spell, amount: maw.amount, type: maw.type,
          at: token ? { sceneId: token.parent?.id ?? null, tokenId: token.id, x: token.x, y: token.y } : null },
        [VC_BAR_FLAG]: { reaction: true, source: spell }
      }
    });
    lines.push(t("AZEROTH.VcSpell.Maw.Laid", { name: actor.name, spell }));
  }

  // **OVERHEARD THOUGHTS**: the GM answers, in a few words each (the page's own call).
  if (id === VC_STATE_SPELLS.overheard) {
    await gmPrompt({ title: spell, text: t("AZEROTH.VcSpell.Overheard.Prompt", { caster: caster?.name ?? "", name: actor.name }) });
    lines.push(t("AZEROTH.VcSpell.Overheard.Asked", { name: actor.name, spell }));
  }
  return lines;
}

/** A card only the GMs see, carrying the question a spell leaves them. */
async function gmPrompt({ title, text }) {
  const gms = (game.users ?? []).filter(u => u.isGM).map(u => u.id);
  return ChatMessage.create({
    content: `<div class="azeroth azeroth-card azeroth-card-spell"><header class="azeroth-card-header"><h3>${foundry.utils.escapeHTML(title)}</h3></header><p>${foundry.utils.escapeHTML(text)}</p></div>`,
    whisper: gms, flags: { [SCOPE]: { kind: "vcGmPrompt" } }
  });
}

/**
 * **NIGHT TERROR, AT THE LONG REST IT SPOILS** (from `AzerothActor#longRest`): whether a dream waits on this creature,
 * and the dream spent - deleted - by the rest it spoils, so the next Long Rest may be troubled again. A Short Rest never
 * asks (*A Short Rest is not sleep*).
 * @returns {Promise<boolean>}
 */
export async function nightTerrorAtRest(actor) {
  const dreams = [...(actor?.effects ?? [])].filter(e => e.flags?.[SCOPE]?.[VC_STATE.nightTerror] && e.disabled !== true);
  if (!dreams.length) return false;
  // **THE DELETE IS JUDGED FIRST** (FIX-2, R1 m4): a rest is spoiled only by the dream it spends. A client that may not
  // delete the dream (it does not own the creature, and a rest it cannot write is no rest at all) spoils nothing, so the
  // dream waits for the rest its owner takes; a delete the server refuses spoils nothing either.
  if (!actor.isOwner) return false;
  try {
    await actor.deleteEmbeddedDocuments("ActiveEffect", dreams.map(e => e.id));
  } catch (err) {
    console.warn("azeroth-rpg | Night Terror's dream", err);
    return false;
  }
  ui.notifications?.info(t("AZEROTH.VcSpell.NightTerror.Spoiled", { name: actor.name }));
  return true;
}

/* ------------------------------------------------------------------ */
/*  A successful cast                                                   */
/* ------------------------------------------------------------------ */

/**
 * **WHAT A STATE SPELL DOES ONCE ITS CASTING TEST SUCCEEDS**: Between the Walls' Fatigue Test for each creature brought
 * (the travel and the GM's notice stay the table's), and What the Walls Heard's prompt to the GM and its record of the
 * place. Answers the card's lines.
 */
export async function vcStatesAfterCast({ actor, spell, plan = null, list = [] } = {}) {
  const lines = [];
  const sys = spell?.system ?? {};
  const name = spell?.name ?? "";
  const test = sys.identifier === VC_STATE_SPELLS.between ? readWallsFatigue(sys.effect) : null;
  if (test) {
    const { targetActorOf } = await import("../dice/annotate.mjs");
    const { postPrompt } = await import("./prompts.mjs");
    for (const row of list) {
      const who = targetActorOf(row);
      if (!who) continue;
      await postPrompt(who, {
        purpose: VC_SPELL_TEST_PURPOSE, title: name, text: t("AZEROTH.VcSpell.Between.Text", { name: who.name, fatigue: test.fatigue }),
        testLabel: t("AZEROTH.VcSpell.Between.Test", { dc: test.dc }), dc: test.dc, resilience: test.resilience,
        cardClass: "azeroth-card-spell", flags: { vcSpellTest: { kind: "between", fatigue: test.fatigue, by: actor?.uuid ?? null } }
      });
      lines.push(t("AZEROTH.VcSpell.Between.Asked", { name: who.name, dc: test.dc }));
    }
    lines.push(t("AZEROTH.VcSpell.Between.Table"));
  }
  if (sys.identifier === VC_STATE_SPELLS.wallsHeard) {
    await gmPrompt({ title: name, text: t("AZEROTH.VcSpell.WallsHeard.Prompt", { caster: actor?.name ?? "" }) });
    const at = plan?.card?.wallsHeard ?? null;
    if (at && actor?.isOwner) {
      await actor.setFlag(SCOPE, VC_STATE.wallsHeard, wallsHeardRecord(actor.getFlag(SCOPE, VC_STATE.wallsHeard) ?? [], at, game.time?.worldTime ?? 0));
    }
    lines.push(t("AZEROTH.VcSpell.WallsHeard.Asked"));
  }
  return lines;
}

/**
 * **A STATE SPELL'S OWN TEST, ROLLED** (Between the Walls' Fatigue): a failure gives the Fatigue the entry names.
 * Runs on the client that rolled it, which owns the creature.
 */
export async function vcSpellPromptAfter({ message, actor, passed } = {}) {
  const rec = message?.flags?.[SCOPE]?.vcSpellTest ?? null;
  if (!rec || !actor || passed) return [];
  if (rec.kind === "between" && actor.type === "character") {
    const fatigue = Math.max(0, Math.trunc(Number(rec.fatigue)) || 0);
    if (fatigue > 0) await actor.update({ "system.fatigue": (Number(actor.system?.fatigue) || 0) + fatigue });
    return [t("AZEROTH.VcSpell.Between.Fatigue", { name: actor.name, n: fatigue })];
  }
  return [];
}

/* ------------------------------------------------------------------ */
/*  The compelled attack, at the attack door                            */
/* ------------------------------------------------------------------ */

/** Every other creature's distance from the compelled creature's token, on its scene. */
async function distancesFrom(token) {
  const { feetApart } = await import("../canvas/footprints.mjs");
  const { isDown } = await import("../canvas/sustained-areas.mjs");
  const rows = [];
  for (const other of token?.parent?.tokens ?? []) {
    if (other.id === token.id || !other.actor || isDown(other.actor) || other.hidden) continue;
    rows.push({ key: other.id, name: other.name, feet: feetApart(token, other) });
  }
  return rows;
}

/**
 * **THE COMPELLED ATTACK, JUDGED BEFORE THE BUDGET** (from `rollTest`): refused in words where the creature aims at
 * anyone but the nearest creature, or (Riot of Voices, Madness) makes a second attack. Answers whether it may go on.
 *
 * @param {{actor: Actor, list?: object[], combatant?: Combatant|null}} o
 */
export async function vcCompelledAttack({ actor, list = [], combatant = null } = {}) {
  const mark = stateOf([...(actor?.effects ?? [])], VC_STATE.compelled);
  if (!mark || !combatant) return true;
  const token = combatant.token ?? tokenOf(actor);
  const rows = token ? await distancesFrom(token) : [];
  const nearest = nearestOf(rows);
  const why = compelledRefusal({
    mark, onTurn: combatant.isCurrentTurn === true, isAttack: true, nearest,
    targetKeys: (list ?? []).map(r => r?.tokenId ?? null).filter(Boolean),
    attacksMade: Number(combatant.budget?.attacks) || 0
  });
  if (!why) return true;
  const near = rows.filter(r => nearest.has(r.key)).map(r => r.name).sort().join(", ");
  ui.notifications?.warn(t(`AZEROTH.VcSpell.Refuse.Compelled.${why}`, { name: actor.name, spell: mark.source ?? "", nearest: near }));
  return false;
}

/** **GIBBERING CHORUS' FIRST ATTACK TEST, MADE**: the mark spent once the budget has agreed to the attack. */
export async function vcCompelledSpent({ actor, combatant = null } = {}) {
  if (!combatant?.isCurrentTurn) return;
  const effect = [...(actor?.effects ?? [])].find(e => e.flags?.[SCOPE]?.[VC_STATE.compelled]?.mode === "first" && e.flags[SCOPE][VC_STATE.compelled].spent !== true);
  if (effect && effect.isOwner) await effect.update({ [`flags.${SCOPE}.${VC_STATE.compelled}.spent`]: true });
}

/* ------------------------------------------------------------------ */
/*  A turn's start and end (the active GM)                              */
/* ------------------------------------------------------------------ */

/**
 * **AS A TURN STARTS**: the Lure spends both Half-Actions moving toward its point (a displacement, the Rout's way, never
 * past the point), and the Maw's creature loses its turn.
 */
export async function vcSpellsTurnStart(combatant) {
  const actor = combatant?.actor ?? null;
  if (!actor || !isGM()) return;
  const effects = [...(actor.effects ?? [])];
  if (stateOf(effects, VC_STATE.maw)) {
    await combatant.loseTurn?.();
    return;
  }
  const lure = stateOf(effects, VC_STATE.lure);
  if (lure?.point) {
    await combatant.loseTurn?.();
    const token = combatant.token ?? null;
    if (!token || token.parent?.id !== lure.point.sceneId) return;
    const { feetToPoint } = await import("../canvas/footprints.mjs");
    const { forceMove } = await import("./forced-movement.mjs");
    const speed = Math.max(0, Math.trunc(Number(actor.system?.speed?.value ?? actor.system?.speed?.walk ?? actor.system?.speed)) || 30);
    const feet = lureMoveFeet({ speed, toPoint: feetToPoint(token, lure.point) });
    if (feet > 0) {
      const moved = await forceMove({ token, from: { x: lure.point.x, y: lure.point.y }, feet, toward: "toward", by: null, name: actor.name });
      ui.notifications?.info(t("AZEROTH.VcSpell.Lure.Walked", { name: actor.name, feet: moved?.feet ?? 0, spell: lure.source ?? "" }));
    }
  }
}

/** **AS A TURN ENDS**: the Maw's 8 Shadow damage, under the ground. */
export async function vcSpellsTurnEnd(combatant) {
  const actor = combatant?.actor ?? null;
  if (!actor || !isGM()) return;
  const maw = stateOf([...(actor.effects ?? [])], VC_STATE.maw);
  if (!maw || !(Number(maw.amount) > 0)) return;
  const { strikeFromArea } = await import("./area-strikes.mjs");
  // `mawOwn`: the one blow that reaches a creature under the Maw (*no creature can ... affect it*; VC-C3, `effects/maw-shield.mjs`).
  const lines = await strikeFromArea({ actor, caster: actorAt(maw.by), spell: { name: maw.source ?? "", school: maw.type ?? "shadow", isSpell: true, takesSpellpower: false, mawOwn: true },
    damage: { rating: Number(maw.amount), school: maw.type ?? "shadow" } });
  for (const line of lines ?? []) ui.notifications?.info(line);
}

/* ------------------------------------------------------------------ */
/*  The active GM's hooks                                               */
/* ------------------------------------------------------------------ */

const isWriterHere = () => game.users?.activeGM?.isSelf === true;
const identifierOf = e => e?.flags?.[SCOPE]?.identifier ?? null;

/** **LIDLESS WATCH'S SIGHT**, on every token of the holder, with what it had kept in a mark to put back. */
export async function syncLidless(actor) {
  if (!actor || !isWriterHere()) return 0;
  const held = [...(actor.effects ?? [])].find(e => identifierOf(e) === VC_STATE_SPELLS.lidless && e.disabled !== true);
  const read = held ? readLidless(held.description ?? "") ?? readLidless((await fromUuid(held.flags?.[SCOPE]?.spell ?? ""))?.system?.effect ?? "") : null;
  let written = 0;
  for (const token of actor.getActiveTokens?.(false, true) ?? []) {
    const doc = token.document ?? token;
    const mark = doc.getFlag?.(SCOPE, VC_STATE.lidless) ?? null;
    if (held && read) {
      if (mark) continue;
      const out = lidlessPatch(doc, read);
      await doc.update({ ...(out?.patch ?? {}), [`flags.${SCOPE}.${VC_STATE.lidless}`]: out?.prior ?? { enabled: doc.sight?.enabled === true, range: doc.sight?.range ?? 0, angle: doc.sight?.angle ?? 360, visionMode: doc.sight?.visionMode ?? "basic" } });
      written++;
    } else if (mark) {
      await doc.update({ ...(lidlessRestore(mark) ?? {}), [`flags.${SCOPE}.${VC_STATE.lidless}`]: foundry.data.operators.ForcedDeletion.create() });
      written++;
    }
  }
  return written;
}

/** **N'ZOTH'S MAW SINKS**: every token of the creature hidden while the carrier stands. */
async function mawSink(actor) {
  for (const token of actor?.getActiveTokens?.(false, true) ?? []) {
    const doc = token.document ?? token;
    if (!doc.hidden) await doc.update({ hidden: true });
  }
}

/**
 * **N'ZOTH'S MAW RETURNS** (*When the duration ends it returns Prone in the space it left, or the nearest open space.
 * A creature that drops to 0 Health under the ground does not return, and leaves no body*): a creature at 0 Health
 * stays under, its token hidden (the GM's to remove; MY READING); any other is shown again where it left, or the
 * nearest open space, and laid Prone.
 */
async function mawReturn(actor, rec) {
  const { isDown } = await import("../canvas/sustained-areas.mjs");
  if (isDown(actor)) {
    ui.notifications?.info(t("AZEROTH.VcSpell.Maw.Gone", { name: actor.name }));
    return;
  }
  for (const token of actor.getActiveTokens?.(false, true) ?? []) {
    const doc = token.document ?? token;
    const scene = doc.parent;
    const size = scene?.grid?.size ?? 100;
    const at = rec?.at?.tokenId === doc.id ? { x: rec.at.x, y: rec.at.y } : { x: doc.x, y: doc.y };
    const occupied = [...(scene?.tokens ?? [])].filter(o => o.id !== doc.id && !o.hidden)
      .map(o => ({ x: o.x, y: o.y, w: (o.width ?? 1) * size, h: (o.height ?? 1) * size }));
    const spot = openSpaceNear(at, occupied, { size, w: doc.width ?? 1, h: doc.height ?? 1 }) ?? at;
    await doc.update({ hidden: false, x: spot.x, y: spot.y }, { animate: false, action: "displace" });
  }
  const { inflictCondition } = await import("./inflict.mjs");
  await inflictCondition({ victim: actor, id: "prone", by: actorAt(rec?.by) ?? null, name: actor.name, until: null });
  ui.notifications?.info(t("AZEROTH.VcSpell.Maw.Returned", { name: actor.name }));
}

/** A tier of the spell an effect, a Region or a held cast belongs to, or null. */
function tierOfSpellUuid(uuid) {
  if (!uuid) return null;
  try {
    const n = Math.trunc(Number(fromUuidSync(uuid)?.system?.tier));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/** Points inside a Region, on a lattice at a quarter square: what two areas' overlap is judged by. */
function samplesOf(region) {
  const size = region.parent?.grid?.size ?? 100;
  const step = size / 4;
  const pts = [];
  for (const s of region.shapes ?? []) {
    let x0; let y0; let x1; let y1;
    if (s.type === "circle" || s.type === "ellipse") {
      const rx = Number(s.radius ?? s.radiusX) || 0; const ry = Number(s.radius ?? s.radiusY) || rx;
      x0 = s.x - rx; x1 = s.x + rx; y0 = s.y - ry; y1 = s.y + ry;
    } else if (s.type === "rectangle") {
      x0 = s.x; y0 = s.y; x1 = s.x + (Number(s.width) || 0); y1 = s.y + (Number(s.height) || 0);
    } else if (Array.isArray(s.points) && s.points.length >= 2) {
      const xs = s.points.filter((_, i) => i % 2 === 0); const ys = s.points.filter((_, i) => i % 2 === 1);
      x0 = Math.min(...xs); x1 = Math.max(...xs); y0 = Math.min(...ys); y1 = Math.max(...ys);
    } else continue;
    for (let x = x0; x <= x1; x += step) for (let y = y0; y <= y1; y += step) {
      try { if (region.testPoint({ x, y, elevation: 0 })) pts.push({ x, y }); } catch { /* a shape core cannot test */ }
    }
  }
  return pts;
}

/** Whether two Regions overlap: a lattice point of either lies in the other (MY READING of *overlaps*, to a quarter square). */
function overlaps(a, b) {
  const test = (r, p) => { try { return r.testPoint({ x: p.x, y: p.y, elevation: 0 }) === true; } catch { return false; } };
  return samplesOf(a).some(p => test(b, p)) || samplesOf(b).some(p => test(a, p));
}

/**
 * **DEVOURING DARK, ON THE ACTIVE GM** (*Each Sustained spell of tier 3 or lower whose area overlaps the area ends. Each
 * effect of a spell of tier 3 or lower on a creature in the area ends. In a fight, gain 1 Murmur for each spell ended
 * this way ... It also ends a spell of tier 3 or lower laid on an object or a place in the area ... You learn the name
 * of each spell it ends*). Read once its Region is placed from a successful card. Each effect and held cast is judged by
 * Dispel's own judgement (Archmage, a talent's mark), so it ends nothing Dispel could not, and a condition that is no
 * spell's effect is never touched. The names are whispered to the caster's owners and the GM.
 */
export async function devourArea(region) {
  const rec = region?.flags?.[SCOPE] ?? {};
  const message = rec.messageId ? game.messages?.get(rec.messageId) ?? null : null;
  const card = message?.flags?.[SCOPE] ?? {};
  if (card.success === false) return [];
  const spell = card.spellUuid ? await fromUuid(card.spellUuid) : null;
  const read = readDevour(spell?.system?.effect ?? card.effectHTML ?? "");
  if (!read) return [];
  const caster = actorAt(rec.caster);
  const scene = region.parent;
  const { dispelJudgement } = await import("../rules/dispel.mjs");
  const { archmageAmong } = await import("./dispel.mjs");
  const { areaRecord } = await import("../canvas/sustained-areas.mjs");
  const rows = [];
  // Held Sustains whose Region overlaps this one, and laid areas (*a place*) that are no Sustain.
  for (const other of scene?.regions ?? []) {
    if (other.id === region.id) continue;
    const area = areaRecord(other);
    if (!area?.cast || !overlaps(region, other)) continue;
    const owner = actorAt(area.caster);
    const entry = (owner?.getFlag?.(SCOPE, "sustaining") ?? []).find(e => e?.cast === area.cast) ?? null;
    const msg = other.flags?.[SCOPE]?.messageId ? game.messages?.get(other.flags[SCOPE].messageId) ?? null : null;
    const tier = entry ? (Math.trunc(Number(owner?.items?.get?.(entry.spellId)?.system?.tier)) || tierOfSpellUuid(msg?.flags?.[SCOPE]?.spellUuid)) : tierOfSpellUuid(msg?.flags?.[SCOPE]?.spellUuid);
    const archmage = archmageAmong([area.caster]);
    const ok = !archmage.has(area.caster) && !other.flags?.[SCOPE]?.undispellable;
    rows.push({ key: `cast:${area.cast}`, name: entry?.name ?? msg?.flags?.[SCOPE]?.spellName ?? other.name, tier, ok, kind: entry ? "sustain" : "place", owner, cast: area.cast, regionId: other.id });
  }
  // The effects of spells on the creatures standing in it.
  for (const token of scene?.tokens ?? []) {
    if (!token.actor || !inside(token, region)) continue;
    const effects = [...(token.actor.effects ?? [])];
    const archmage = archmageAmong(effects.map(e => e.origin).filter(Boolean));
    for (const e of effects) {
      const f = e.flags?.[SCOPE] ?? {};
      const spellUuid = f.spell ?? f.tick?.castUuid ?? null;
      if (!spellUuid) continue;
      const verdict = dispelJudgement({ id: e.id, name: e.name, statuses: [...(e.statuses ?? [])], origin: e.origin, flags: e.flags, disabled: e.disabled }, { archmage });
      const key = typeof f.cast === "string" && f.cast ? `cast:${f.cast}` : `effect:${token.actor.uuid}:${e.id}`;
      rows.push({ key, name: f.spellName ?? e.name, tier: tierOfSpellUuid(spellUuid), ok: verdict.ok === true, kind: "effect", actor: token.actor, effectId: e.id });
    }
  }
  const picks = devourPicks(rows, read.maxTier);
  const ended = [];
  for (const pick of picks) {
    const all = rows.filter(r => r.key === pick.key && r.ok);
    let done = false;
    for (const r of all) {
      if (r.kind === "sustain" && r.owner) done = Boolean(await game.system.azeroth.workflows.endSustain({ actor: r.owner, cast: r.cast, notice: "AZEROTH.VcSpell.Devour.SustainNotice" })) || done;
      else if (r.kind === "place") { const reg = scene.regions.get(r.regionId); if (reg) { await reg.delete(); done = true; } }
      else if (r.kind === "effect" && r.actor?.effects?.get(r.effectId)) { await r.actor.deleteEmbeddedDocuments("ActiveEffect", [r.effectId]); done = true; }
    }
    if (done) ended.push(pick.name);
  }
  const fight = caster?.activeFight?.() ?? null;
  const murmur = read.murmur ? devourMurmur(ended.length, Boolean(fight?.started)) : 0;
  if (murmur > 0 && caster) {
    const { adjustPool } = await import("../documents/pool-writes.mjs");
    const { MURMUR } = await import("../rules/murmur.mjs");
    // *A gain past the cap is lost, and Brimming asks for a Test* (02 §7; FIX-2 M2): the pool door's result is kept and
    // handed to the one Brimming door, as Voices Feed's is (`voidcaller-features.mjs#brimmingAfterGain`).
    const gained = await adjustPool(caster, { kind: "momentum", name: MURMUR }, murmur, { options: { murmurGain: "devouringDark" } });
    const { brimmingAfterGain } = await import("./voidcaller-features.mjs");
    await brimmingAfterGain(caster, gained);
  }
  const owners = (game.users ?? []).filter(u => u.isGM || (caster && caster.testUserPermission?.(u, "OWNER"))).map(u => u.id);
  const names = ended.length ? ended.join(", ") : game.i18n.localize("AZEROTH.VcSpell.Devour.Nothing");
  await ChatMessage.create({
    speaker: caster ? ChatMessage.getSpeaker({ actor: caster }) : undefined, whisper: owners,
    content: `<div class="azeroth azeroth-card azeroth-card-spell"><header class="azeroth-card-header"><h3>${foundry.utils.escapeHTML(spell?.name ?? "")}</h3></header><p>${foundry.utils.escapeHTML(t("AZEROTH.VcSpell.Devour.Ended", { names, murmur }))}</p></div>`,
    flags: { [SCOPE]: { kind: "vcDevour", ended, murmur } }
  });
  return ended;
}

/** The hooks the active GM runs: Lidless Watch's sight, the Maw, Devouring Dark. */
export function registerVcSpellStateHooks() {
  const lidless = e => identifierOf(e) === VC_STATE_SPELLS.lidless;
  const maw = e => Boolean(e?.flags?.[SCOPE]?.[VC_STATE.maw]);
  Hooks.on("createActiveEffect", effect => {
    if (!isWriterHere()) return;
    const actor = effect?.parent?.documentName === "Actor" ? effect.parent : null;
    if (!actor) return;
    if (lidless(effect)) syncLidless(actor).catch(err => console.warn("azeroth-rpg | Lidless Watch's sight", err));
    if (maw(effect)) mawSink(actor).catch(err => console.warn("azeroth-rpg | N'Zoth's Maw", err));
  });
  Hooks.on("updateActiveEffect", effect => {
    if (!isWriterHere() || !lidless(effect)) return;
    const actor = effect?.parent?.documentName === "Actor" ? effect.parent : null;
    if (actor) syncLidless(actor).catch(err => console.warn("azeroth-rpg | Lidless Watch's sight", err));
  });
  Hooks.on("deleteActiveEffect", effect => {
    if (!isWriterHere()) return;
    const actor = effect?.parent?.documentName === "Actor" ? effect.parent : null;
    if (!actor) return;
    if (lidless(effect)) syncLidless(actor).catch(err => console.warn("azeroth-rpg | Lidless Watch's sight", err));
    if (maw(effect)) mawReturn(actor, effect.flags[SCOPE][VC_STATE.maw]).catch(err => console.warn("azeroth-rpg | N'Zoth's Maw's return", err));
  });
  Hooks.on("createRegion", region => {
    if (!isWriterHere() || region?.flags?.[SCOPE]?.identifier !== VC_STATE_SPELLS.devour) return;
    devourArea(region).catch(err => console.warn("azeroth-rpg | Devouring Dark", err));
  });
}

