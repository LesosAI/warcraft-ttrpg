/**
 * **14's SHIELD ROWS, LAID AND READ** (O-793; the lead: *"fix"*).
 *
 * `rules/blocks.mjs#SHIELD_DOORS` is the law; this module is the ONE writer of what a shield row
 * lays once `workflows.useAbility` has judged and paid it (`layShieldDoor`), and the reader the one
 * damage door asks (`shieldWallInBlow`, `stanceInBlow`, both in `AzerothActor#applyDamage`):
 *
 * - a Shield Block's one-attack mark, naming the card it was pressed on, with the card's row
 *   annotated and the Reaction recorded against that attack (06 §6's Block's own shape);
 * - a shield wall: ONE Active Effect on the creature carrying `SHIELD_WALL_FLAG`, spanned by
 *   `effects/durations.mjs` (the world's clock out of a fight), replacing a wall of the same name;
 * - Sergeant Bly's Bane: Deterrence's own flag (`effects/talent-states.mjs#DETERRED_FLAG`).
 *
 * A wall that halves halves as 04's Icebound Fortitude does (`rules/death-knight-talents.mjs
 * #iceboundBlow`): before Armor Points and Ward where the card's record still describes the blow,
 * else what arrives, rounded down. A wall that negates spends one blow of its count and is deleted
 * at its last.
 */

import { SHIELD_WALL_FLAG, attackLessOf, schoolWallCuts, shieldAnswerMark, shieldWallData, wallCut } from "../rules/blocks.mjs";
import { withoutSchool } from "../rules/named-school.mjs";
import { iceboundBlow } from "../rules/death-knight-talents.mjs";
import { isWeaponBlow } from "../rules/sovereign-talents.mjs";
import { isBreathBlow } from "../rules/signatures.mjs";
import { untilEndOfNextTurnOrRound, untilEndOfRound, untilNextTurnOrRound } from "./durations.mjs";
import { DETERRED_FLAG, layState } from "./talent-states.mjs";

const SCOPE = "azeroth-rpg";
const WALL_ICON = "icons/equipment/shield/heater-steel-worn.webp";

/** The span a table row names, as `effects/durations.mjs` writes it for this creature. */
export function shieldSpan(actor, span) {
  if (span === "endOfNextTurn") return untilEndOfNextTurnOrRound(actor);
  if (span === "endOfRound") return untilEndOfRound(actor);
  return untilNextTurnOrRound(actor);
}

/** The walls standing on a creature, each with its effect's id, for `rules/blocks.mjs#wallCut`. */
export function wallsOn(actor) {
  return [...(actor?.effects ?? [])]
    .filter(e => e.active !== false && e.disabled !== true && e.flags?.[SCOPE]?.[SHIELD_WALL_FLAG])
    .map(e => ({ id: e.id, wall: e.flags[SCOPE][SHIELD_WALL_FLAG] }));
}

/**
 * Lay what a shield row does, once `useAbility` has judged and paid it. Answers the card's line.
 *
 * @param {Actor} actor
 * @param {{name: string, description?: string}} row
 * @param {object} spec  `rules/blocks.mjs#shieldDoorOf`'s row
 * @param {{answers?: {messageId: string, targetIndex: number}|null}} [o]
 * @returns {Promise<string|null>}
 */
export async function layShieldDoor(actor, row, spec, { answers = null } = {}) {
  if (!actor || !row || !spec) return null;
  const name = String(row.name ?? "");
  if (spec.door === "answer") {
    const messageId = typeof answers?.messageId === "string" ? answers.messageId : null;
    const mark = shieldAnswerMark(name, messageId);
    await actor.setFlag(SCOPE, "mitigate", mark);
    if (messageId) {
      // The attack's own row says what the shield did, and the Reaction is recorded against it.
      await actor.setFlag(SCOPE, "reacted", { messageId, reaction: "shieldBlock" });
      const { annotateMitigation } = await import("../dice/annotate.mjs");
      await annotateMitigation({ messageId, index: Number(answers.targetIndex), mark, reaction: "shieldBlock" });
    }
    return game.i18n.format("AZEROTH.Reaction.ShieldBlockLaid", { name: actor.name });
  }
  if (spec.door === "bane") {
    await layState(actor, {
      flag: DETERRED_FLAG, data: { banes: spec.banes ?? 1, source: name }, span: shieldSpan(actor, spec.span),
      sameAs: raw => raw?.source === name, img: WALL_ICON,
      name: game.i18n.format("AZEROTH.Deterrence.Name", { name, n: spec.banes ?? 1 }),
      description: `<p>${game.i18n.format("AZEROTH.Deterrence.Line", { name: actor.name, n: spec.banes ?? 1 })}</p>`
    });
    return game.i18n.format("AZEROTH.ShieldDoor.Laid.bane", { name: actor.name, n: spec.banes ?? 1 });
  }
  const data = shieldWallData(name, spec);
  if (!data) return null;
  const stale = [...(actor.effects ?? [])].filter(e => e.flags?.[SCOPE]?.[SHIELD_WALL_FLAG]?.name === name).map(e => e.id);
  if (stale.length) await actor.deleteEmbeddedDocuments("ActiveEffect", stale);
  await actor.createEmbeddedDocuments("ActiveEffect", [{
    name, img: WALL_ICON, origin: actor.uuid,
    description: row.description ?? "",
    ...shieldSpan(actor, spec.span),
    flags: { [SCOPE]: { [SHIELD_WALL_FLAG]: data } }
  }]);
  const key = spec.door === "aura" ? "aura" : data.cut;
  // Mograine's wall halves the hit the card still holds too (*that attack and every attack*):
  // the wall is standing before that card's Apply lands.
  return game.i18n.format(`AZEROTH.ShieldDoor.Laid.${key}`, { name: actor.name, feet: data.feet ?? 5 });
}

/**
 * **THE CARD'S SHIELD ROW, PRESSED** (O-793): the creature the card's row names, its ability by
 * index, through `workflows.useAbility` with the card as `answers`, which judges the card, the
 * use, the Reaction and the *when* again before anything is paid.
 *
 * @param {ChatMessage} message
 * @param {number} targetIndex   the target row on the card
 * @param {number} abilityIndex  the row on the creature's `creatureAbilities`
 */
export async function requestShieldAnswer(message, targetIndex, abilityIndex) {
  const t = message?.flags?.[SCOPE]?.targets?.[targetIndex] ?? null;
  const scene = (t?.sceneId && game.scenes.get(t.sceneId)) || canvas?.scene || null;
  const token = t?.tokenId ? scene?.tokens?.get(t.tokenId) : null;
  const actor = token?.actor ?? (t?.actorId ? game.actors.get(t.actorId) : null) ?? null;
  if (!actor || !Number.isInteger(abilityIndex)) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Reaction.Refuse.Gone"));
    return null;
  }
  if (!actor.isOwner) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Reaction.Refuse.NotYours", { name: actor.name }));
    return null;
  }
  return game.system.azeroth.workflows.useAbility({ actor, list: "creatureAbilities", index: abilityIndex,
    answers: { messageId: message.id, targetIndex } });
}

/**
 * **A SHIELD WALL, IN THE BLOW** (O-793): what the walls standing on the creature do to it, at the
 * one damage door after Icebound Fortitude. Answers the blow as it now stands.
 *
 * @param {Actor} target
 * @param {{amount: number, struck?: boolean, attack?: boolean, spell?: boolean, breath?: boolean,
 *   ignite?: boolean, mitigation?: object|null, parts?: Array|null, wardTook?: number}} blow
 * @returns {Promise<{amount: number, cut: number, parts: Array|null, wardTook: number}>}
 */
export async function shieldWallInBlow(target, { amount = 0, type = null, struck = false, attack = false, spell = false, breath = false, ignite = false,
  mitigation = null, parts = null, wardTook = 0 } = {}) {
  let n = Math.max(0, Math.trunc(Number(amount)) || 0);
  let schoolCut = 0;
  // **A WALL SCOPED TO A SCHOOL FIRST** (07's Prismatic Cascade; D-2237): its school's share of the blow
  // comes off and the wall is spent - kept, at a count of 0, because the effect also carries the spell's
  // Ward. What is left of the blow meets the creature's other walls below.
  for (const cut of schoolWallCuts(wallsOn(target), { amount: n, type, parts })) {
    const taken = withoutSchool({ amount: n, type, parts, school: cut.school });
    if (taken.share <= 0) continue;
    n = taken.amount;
    parts = taken.parts;
    schoolCut += taken.share;
    const effect = cut.id ? target.effects?.get?.(cut.id) : null;
    if (effect) {
      if (cut.wall.keep === true) await effect.update({ [`flags.${SCOPE}.${SHIELD_WALL_FLAG}.count`]: 0 });
      else await effect.delete();
    }
    ui.notifications?.info(game.i18n.format("AZEROTH.NamedSchool.Negated", { name: target.name, spell: cut.wall.name, n: taken.share }));
  }
  const out = { amount: n, cut: schoolCut, parts, wardTook };
  if (n <= 0) return out;
  // A card's Apply hands its breath RECORD (an object on every card), never a boolean: `isBreathBlow` reads it.
  const weapon = isWeaponBlow({ attack, spell, breath: isBreathBlow(breath), ignite, struck });
  const chosen = wallCut(wallsOn(target), { struck, attack, weapon });
  if (!chosen) return out;
  if (chosen.negate) {
    const left = Math.max(0, (Math.trunc(Number(chosen.wall.count)) || 1) - 1);
    const effect = chosen.id ? target.effects?.get?.(chosen.id) : null;
    if (effect) {
      if (left > 0) await effect.update({ [`flags.${SCOPE}.${SHIELD_WALL_FLAG}.count`]: left });
      else await effect.delete();
    }
    ui.notifications?.info(game.i18n.format("AZEROTH.ShieldDoor.Negated", { name: target.name, ability: chosen.wall.name, n }));
    return { amount: 0, cut: schoolCut + n, parts: Array.isArray(parts) ? parts.map(p => (p && typeof p === "object" ? { ...p, damage: 0 } : p)) : parts, wardTook };
  }
  const { recordOf, resolveRecord } = await import("../rules/blow-records.mjs");
  const record = recordOf(mitigation);
  const blow = iceboundBlow({ amount: n, input: record?.input ?? null, resolve: record ? (input => resolveRecord(record, input)) : null, parts, wardTook });
  if (blow.cut > 0) ui.notifications?.info(game.i18n.format("AZEROTH.ShieldDoor.Halved", { name: target.name, ability: chosen.wall.name, n: blow.cut }));
  return { amount: n - blow.cut, cut: schoolCut + blow.cut, parts: blow.parts, wardTook: blow.wardTook };
}

/**
 * **14's DEFENSIVE STANCE, IN THE BLOW** (O-793: *Every attack that hits him deals 1 less damage*):
 * an attack that landed on a creature holding a stance, less its number, never below nothing.
 *
 * @param {Actor} target
 * @param {{amount: number, struck?: boolean, attack?: boolean}} blow
 * @returns {{amount: number, cut: number}}
 */
export function stanceInBlow(target, { amount = 0, struck = false, attack = false } = {}) {
  const n = Math.max(0, Math.trunc(Number(amount)) || 0);
  if (target?.type !== "npc" || !(struck === true && attack === true) || n <= 0) return { amount: n, cut: 0 };
  const less = attackLessOf(target.system?.creatureAbilities ?? []);
  const cut = Math.min(n, less);
  if (cut > 0) ui.notifications?.info(game.i18n.format("AZEROTH.ShieldDoor.Stance", { name: target.name, n: cut }));
  return { amount: n - cut, cut };
}
