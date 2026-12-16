/**
 * **THE VOICES TURN, AT THE ATTACK DOOR** (02 §7's Voidcaller: *On a failure, it makes the attack against another
 * creature of your choice within its reach or range, which may be its own ally. If no other creature is there, the
 * attack is lost*; the FIX-2 pass's M3). The feature's Use and the attacker's failed Test lay the `vcTurned` mark
 * (`effects/voidcaller-features.mjs#TURNED_FLAG`); this module is the ONE reader of that mark at the two attack doors
 * (`applications/actions.mjs#attackWithDialog` and `#npcAttackWithDialog`), before the targets are read and before
 * anything is spent:
 *
 * - The choices are `rules/voidcaller-features.mjs#voicesTurnChoices` over the creatures on the attacker's board, other
 *   than the attacker and the creature it meant, within `voicesTurnReach` of the weapon or row.
 * - The Voidcaller picks, through the one chooser, on the client of whoever answers for the Voidcaller (an active
 *   owning player, else the active GM; `rules/exposure-prompt.mjs#answererFor`), asked through `VOICES_TURN_QUERY`
 *   where that is another client. One choice is taken without asking.
 * - The pick is written on the mark (`chosen`), so a dialog closed and opened again strikes the same creature, and
 *   `spendTurnedMark` deletes the mark once the attack's roll is made (`dice/workflows.mjs#rollTest`).
 * - With no creature to choose, or no pick, the attack is refused in words with nothing spent and the mark stands
 *   (MY READING, O-925: the page says the attack is lost; the coordinator's FIX-2 brief refuses it with nothing spent,
 *   so a turned creature that cannot strike anyone keeps its Half-Action for something else).
 */

import { voicesTurnChoices } from "../rules/voidcaller-features.mjs";
import { answererFor } from "../rules/exposure-prompt.mjs";

const SCOPE = "azeroth-rpg";
const t = (key, data = {}) => game.i18n.format(key, data);
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

/** The query the Voidcaller's answerer is asked the pick through. */
export const VOICES_TURN_QUERY = "azeroth-rpg.voicesTurnPick";

/** The attacker's standing turned mark, or null. */
export function turnedMarkOf(actor) {
  return [...(actor?.effects ?? [])].find(e => e.disabled !== true && e.flags?.[SCOPE]?.vcTurned) ?? null;
}

/** Whether a turned mark stands on the attacker (the doors' cheap first look). */
export function voicesTurnHolds(actor) {
  return Boolean(turnedMarkOf(actor));
}

/** The attacker's own token placeable on the viewed board, or null. */
function ownTokenOf(actor) {
  const doc = actor?.token ?? null;
  if (doc?.object) return doc.object;
  return actor?.getActiveTokens?.(true)?.[0] ?? null;
}

/** The feature item a chooser is drawn for: the Voidcaller's own The Voices Turn, else a stand-in with its name. */
function featureOf(vc) {
  return vc?.items?.find?.(i => i.type === "feature" && i.name === "The Voices Turn") ?? { id: "voices-turn", name: "The Voices Turn" };
}

/**
 * **THE PICK**, on the answerer's client: the one chooser over the offered creatures. Answers `{tokenId}` or null.
 *
 * @param {{byUuid: string, attacker: string, choices: Array<{id: string, name: string}>}} data
 */
export async function voicesTurnPick(data = {}) {
  const vc = data.byUuid ? await fromUuid(data.byUuid) : null;
  const choices = Array.isArray(data.choices) ? data.choices.filter(c => c?.id) : [];
  if (!vc || !choices.length) return null;
  const { chooseOption } = await import("../dice/workflows.mjs");
  const picked = await chooseOption(featureOf(vc), choices.map(c => ({ key: c.id, name: String(c.name ?? ""), description: "" })), null,
    { prompt: t("AZEROTH.Voidcaller.Voices.Choose", { name: String(data.attacker ?? ""), by: vc.name }) });
  return picked?.key ? { tokenId: picked.key } : null;
}

/**
 * **THE VOIDCALLER'S ANSWERER'S HANDLER** (`VOICES_TURN_QUERY`): this user must answer for the Voidcaller - own it, or be
 * the GM - and the pick is theirs. The asker checks the answer is one it offered.
 */
export async function voicesTurnQueryHandler(data = {}) {
  const vc = data.byUuid ? await fromUuid(data.byUuid) : null;
  if (vc?.documentName !== "Actor" || !(game.user?.isGM || vc.testUserPermission(game.user, "OWNER"))) {
    throw new Error(t("AZEROTH.Voidcaller.Unheard.NotYours"));
  }
  return voicesTurnPick(data);
}

/** Who answers for the Voidcaller: a User, or null. */
function answererOf(vc) {
  const who = answererFor({
    users: (game.users?.contents ?? []).map(u => ({ id: u.id, active: u.active === true, isGM: u.isGM === true, owns: vc?.testUserPermission?.(u, "OWNER") === true })),
    activeGmId: game.users?.activeGM?.id ?? null
  });
  return who ? (game.users.get(who.id) ?? null) : null;
}

/** Refuse the attack in words: nothing is spent and the mark stands. */
function refuse(key, data) {
  ui.notifications?.warn(t(key, data));
  return { ok: false };
}

/**
 * **THE TURNED ATTACK'S TARGETS**, judged before the attack door reads its targets or spends anything.
 *
 * @param {Actor} actor  the attacker
 * @param {{targets?: object[], reach?: number, snapshot: (token: Token) => object}} o  `targets` the snapshots the
 *   attack meant; `reach` from `voicesTurnReach`; `snapshot` the door's own token-to-snapshot builder
 * @returns {Promise<{ok: boolean, targets?: object[]}>}
 */
export async function turnedAttackTargets(actor, { targets = [], reach = 5, snapshot } = {}) {
  const mark = turnedMarkOf(actor);
  if (!mark) return { ok: true, targets };
  const record = mark.flags[SCOPE].vcTurned ?? {};
  const vc = record.by ? await fromUuid(record.by) : null;
  const by = vc?.name ?? "";
  const own = ownTokenOf(actor);
  // A pick already made for this mark (a dialog closed and opened again) strikes the same creature while it stands.
  if (record.chosen?.tokenId && own) {
    const kept = own.document?.parent?.tokens?.get(record.chosen.tokenId)?.object ?? null;
    if (kept) return { ok: true, targets: [snapshot(kept)] };
  }
  if (!own) return refuse("AZEROTH.Voidcaller.Voices.None", { name: actor.name, by });
  const meant = (targets ?? [])[0]?.tokenId ?? null;
  const { creaturesWithin } = await import("../canvas/engaged.mjs");
  const rows = creaturesWithin(actor, reach, { from: own, who: "creature", except: [own.id] }).filter(r => r.token.document?.hidden !== true);
  const choices = voicesTurnChoices({
    others: rows.map(r => ({ id: r.token.id, name: r.token.name ?? r.actor.name, feet: r.feet })),
    attackerId: own.id, targetId: meant, reach
  });
  if (!choices.length) return refuse("AZEROTH.Voidcaller.Voices.None", { name: actor.name, by });
  let tokenId = choices.length === 1 ? choices[0].id : null;
  if (!tokenId) {
    const who = vc ? answererOf(vc) : null;
    if (!who) return refuse("AZEROTH.Voidcaller.Voices.NoAnswer", { name: actor.name, by });
    const payload = { byUuid: vc.uuid, attacker: own.name ?? actor.name, choices: choices.map(c => ({ id: c.id, name: c.name })) };
    let answer = null;
    try {
      answer = who.id === game.user?.id ? await voicesTurnPick(payload) : await who.query(VOICES_TURN_QUERY, payload, { timeout: 60000 });
    } catch (err) {
      console.warn("azeroth-rpg | The Voices Turn's pick", err);
      answer = null;
    }
    tokenId = choices.some(c => c.id === answer?.tokenId) ? answer.tokenId : null;
    if (!tokenId) return refuse("AZEROTH.Voidcaller.Voices.NoPick", { name: actor.name, by });
  }
  const token = rows.find(r => r.token.id === tokenId)?.token ?? null;
  // The mark may have gone while the Voidcaller chose (its turn ended, a hand deleted it): judged again before the write.
  const still = actor.effects?.get?.(mark.id) ?? null;
  if (!token || !still) return refuse("AZEROTH.Voidcaller.Voices.NoPick", { name: actor.name, by });
  // The pick is kept on the mark where this client may write it; elsewhere a dialog opened again asks again.
  if (still.isOwner) await still.update({ [`flags.${SCOPE}.vcTurned.chosen`]: { sceneId: token.document?.parent?.id ?? null, tokenId } });
  const text = t("AZEROTH.Voidcaller.Voices.TurnedAt", { name: own.name ?? actor.name, by, target: token.name ?? token.actor?.name ?? "" });
  await ChatMessage.create({
    speaker: vc ? ChatMessage.getSpeaker({ actor: vc }) : ChatMessage.getSpeaker({ actor }),
    content: `<p class="azeroth-drain">${esc(text)}</p>`,
    flags: { [SCOPE]: { kind: "vcTurnedAt", attacker: actor.uuid, by: vc?.uuid ?? null, tokenId } }
  });
  return { ok: true, targets: [snapshot(token)] };
}

/**
 * **THE MARK, SPENT ON THE ATTACK IT TURNED** (from `dice/workflows.mjs#rollTest`, after the roll, hit or miss): the
 * mark carrying a pick is deleted, so the attacker's next attack is its own. One the client cannot delete is left
 * to its span.
 */
export async function spendTurnedMark(actor) {
  const mark = turnedMarkOf(actor);
  if (!mark?.flags?.[SCOPE]?.vcTurned?.chosen || !mark.isOwner) return false;
  try {
    await mark.delete();
    return true;
  } catch (err) {
    console.warn("azeroth-rpg | The Voices Turn's mark", err);
    return false;
  }
}
