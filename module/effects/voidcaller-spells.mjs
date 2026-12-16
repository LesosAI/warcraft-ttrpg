/**
 * **THE VOIDCALLER'S SPELL DOORS** (07 §14; the three-classes plan, VC-C). The law is `rules/voidcaller-spells.mjs`;
 * this module writes what it reads, on the client the generic doors already run on:
 *
 * - `judgeVcSpell`, at `dice/workflows.mjs#castSpell` before anything is paid: the plan the card carries
 *   (`flags.azeroth-rpg.voidcallerSpell`) - the mindless reading and the spell's own Resilience;
 * - `vcSpellAfterResist`, at `dice/chat.mjs#rollResists` after a failed Resist has laid its conditions: the failed
 *   Test's tick (Gnawing Whisper, Drowning Dark), Breaking Point's Stunned, Voice That Breaks' one Half-Action and
 *   False Friend's Boon. It runs on the client that rolled the creature's Test, which owns the creature it writes.
 *
 * A shared Shadow spell never reaches either door (`vcSpellCast`), so the Priest and the Warlock cast it as before.
 */

import { AZEROTH } from "../config.mjs";
import { hasNoMind } from "../rules/voidcaller-features.mjs";
import { ESCAPE_FLAG, SPELL_ESCAPE, SPELL_ESCAPE_FLAG, escapeRecord } from "../rules/escapes.mjs";
import {
  FALSE_FRIEND_FLAG, HALF_ONLY_FLAG, failTick, heldOf, mindlessSpares, readAlsoStunned, readCharmBoon, readFailTick, readHalfOnly,
  readMindless, readOutOfFightMinutes, vcCardFlags
} from "../rules/voidcaller-spells.mjs";
import { applyCondition, minuteSpan, spanOn, untilEndOfNextTurnOrRound } from "./durations.mjs";
import { TICK_FLAG } from "./ticks.mjs";
import { judgeVcStates, vcStatesAfterResist } from "./voidcaller-spell-states.mjs";

const SCOPE = "azeroth-rpg";
const t = (key, data = {}) => game.i18n.format(key, data);
const conditionName = id => game.i18n.localize(AZEROTH.conditions?.[id] ?? String(id ?? ""));

/**
 * **A VOIDCALLER SPELL, JUDGED BEFORE ANYTHING IS PAID** (D-768's order): the plan the card carries for the Resist
 * door. Nothing here refuses yet; the doors that will (the once-a-Long-Rest limits) judge here.
 *
 * @param {{actor: Actor, spell: Item, list?: object[]}} o
 * @returns {Promise<{plan: {card: object}, list: object[]}|null>}
 */
export async function judgeVcSpell({ actor, spell, list = [], source = null } = {}) {
  if (!actor || !spell) return null;
  const sys = spell.system ?? {};
  // **WHAT THE STATE SPELLS JUDGE** (VC-C2): Night Terror's once a Long Rest, Lure of the Deep's point, Overheard
  // Thoughts' Mindstatic and What the Walls Heard's once a day here - refused in words with nothing spent.
  const states = await judgeVcStates({ actor, spell, list, source });
  if (!states) return null;
  return {
    plan: { card: { mindless: readMindless(sys.effect ?? ""), resilience: sys.test?.resilience ?? null, casterUuid: actor.uuid ?? null, ...states } },
    list
  };
}

/**
 * **WHAT A FAILED RESIST OF A VOIDCALLER SPELL LAYS BESIDE ITS CONDITIONS** (07 §14). Answers the lines it said.
 *
 * @param {{message: ChatMessage, actor: Actor, maker?: Actor|null, laid?: object, result?: ChatMessage|null}} o
 * @returns {Promise<string[]>}
 */
export async function vcSpellAfterResist({ message, actor, maker = null, laid = {}, result = null } = {}) {
  const lines = [];
  const flags = message?.flags?.[SCOPE] ?? {};
  if (!vcCardFlags(flags) || !actor) return lines;
  const plan = flags.voidcallerSpell;
  // *A creature with no mind is unaffected* / *takes the damage and nothing else*: nothing past the damage.
  if (mindlessSpares(plan.mindless ?? null, hasNoMind(actor.system ?? {}))) return lines;
  const effect = flags.effectHTML ?? "";
  const spell = flags.spellName ?? "";
  const caster = maker;
  const condEffect = id => (laid?.[id]?.effectId ? actor.effects?.get?.(laid[id].effectId) ?? null : null);

  // **WHAT THE STATE SPELLS LAY** (VC-C2): the compelled attack, Night Terror's dream, Lure of the Deep's pull, N'Zoth's
  // Maw's carrier and Overheard Thoughts' prompt to the GM (`effects/voidcaller-spell-states.mjs`).
  lines.push(...await vcStatesAfterResist({ message, actor, caster }));

  // **THE FAILED TEST'S TICK**: Gnawing Whisper's carrier for the minute, ended by its repeat Test; Drowning Dark's
  // riding the Entangled the failure laid, which ends with the Sustain or the repeat Test.
  const read = readFailTick(effect);
  if (read) {
    const tick = failTick(read, { rounds: 10, source: caster?.uuid ?? null, cast: flags.cast ?? null, name: spell, castUuid: flags.spellUuid ?? null });
    if (read.rides) {
      const held = condEffect(read.rides);
      if (held) {
        await held.update({ [`flags.${SCOPE}.${TICK_FLAG}`]: tick });
        lines.push(t("AZEROTH.VcSpell.Tick.Laid", { name: actor.name, n: read.amount, spell }));
      }
    } else {
      const span = spanOn(actor, flags.duration ?? null, caster) ?? {};
      const prior = (actor.effects ?? []).filter(e => e.flags?.[SCOPE]?.[SPELL_ESCAPE_FLAG]?.by === (caster?.uuid ?? null)
        && e.flags?.[SCOPE]?.[SPELL_ESCAPE_FLAG]?.source === spell).map(e => e.id);
      if (prior.length) await actor.deleteEmbeddedDocuments("ActiveEffect", prior);
      await actor.createEmbeddedDocuments("ActiveEffect", [{
        name: spell, img: flags.spellImg ?? "icons/svg/terror.svg", origin: caster?.uuid ?? null, description: effect, ...span,
        showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS, system: { changes: [] },
        flags: { [SCOPE]: {
          [TICK_FLAG]: tick,
          [SPELL_ESCAPE_FLAG]: { by: caster?.uuid ?? null, source: spell, cast: flags.cast ?? null },
          ...(read.repeats ? {
            [ESCAPE_FLAG]: escapeRecord({ condition: SPELL_ESCAPE, on: "turnEnd", resilience: plan.resilience ?? "spirit", banes: 0 },
              { dc: flags.spellDC ?? null, caster: caster?.uuid ?? null, source: spell, cast: flags.cast ?? null })
          } : {})
        } }
      }]);
      lines.push(t("AZEROTH.VcSpell.Tick.Laid", { name: actor.name, n: read.amount, spell }));
    }
  }

  // **BREAKING POINT**: Stunned until the end of its next turn, only where it is already Frightened of the caster.
  const also = readAlsoStunned(effect);
  if (also && heldOf([...(actor.effects ?? [])], also.holds, caster?.uuid ?? null)) {
    const stunned = await applyCondition(actor, also.lays, { until: "endOfNextTurnOrRound" });
    if (stunned) lines.push(t("AZEROTH.VcSpell.AlsoStunned", { name: actor.name, condition: conditionName(also.lays), held: conditionName(also.holds), spell }));
  }

  // **VOICE THAT BREAKS**: one Half-Action on its next turn, a mark the turn's reset reads (`halfOnlyTurn`).
  if (readHalfOnly(effect)) {
    const prior = (actor.effects ?? []).filter(e => e.flags?.[SCOPE]?.[HALF_ONLY_FLAG]).map(e => e.id);
    if (prior.length) await actor.deleteEmbeddedDocuments("ActiveEffect", prior);
    await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: spell, img: flags.spellImg ?? "icons/svg/downgrade.svg", origin: caster?.uuid ?? null, description: effect,
      ...(untilEndOfNextTurnOrRound(actor) ?? {}), showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS, system: { changes: [] },
      flags: { [SCOPE]: { [HALF_ONLY_FLAG]: { by: caster?.uuid ?? null, source: spell } } }
    }]);
    lines.push(t("AZEROTH.VcSpell.HalfOnly", { name: actor.name, spell }));
  }

  // **FALSE FRIEND**: the Charmed names its caster, whose Persuasion and Deception take a Boon against it; out of a
  // fight it lasts the minute the entry gives.
  const charm = readCharmBoon(effect);
  const charmed = charm ? condEffect(charm.condition) : null;
  if (charmed) {
    const update = { [`flags.${SCOPE}.${FALSE_FRIEND_FLAG}`]: { by: caster?.uuid ?? null, source: spell } };
    if (!actor.activeFight?.()) Object.assign(update, minuteSpan(actor, readOutOfFightMinutes(effect) ?? 1) ?? {});
    await charmed.update(update);
    lines.push(t("AZEROTH.VcSpell.FalseFriend.Laid", { name: actor.name, caster: caster?.name ?? "", spell }));
  }

  for (const line of lines) ui.notifications?.info(line);
  void result;
  return lines;
}
