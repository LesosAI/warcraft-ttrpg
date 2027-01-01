/**
 * **COVERING FIRE LEAVES THE RIFLE UNLOADED** (O-792; the lead: *"These need to be fixed"*). Willey's
 * Boss Action: *Willey fires his rifle at once, with no Reload to pay first.* MY READING of the fix:
 * the shot is made whether the rifle is loaded or not (a Boss Action's attack never asks the row's
 * load, `applications/actions.mjs#npcAttackWithDialog`), and afterwards the rifle is UNLOADED like
 * any other shot, so the next shot owes its Reload.
 *
 * The mark is the weapon door's own shot state - `reload` set by `rules/reload.mjs#reloadAfterShot`
 * and the receipt closed at `fired`, under the weapon's lock - never a second record. It is written
 * on the active GM's client once the attack card stands, judged there off the two cards as they are
 * (`rules/boss-reloads.mjs#coveringFireCardRefusal`): the attack card the asker posted, and the Boss
 * Action card it was made from. Nothing the asker says is believed but which card to read.
 */

import { RELOAD_PAYMENT, settleReload, withReloadLock } from "./reload-payment.mjs";
import { RELOAD_FLAG, reloadCarrierFor, reloadRefForRowName, weaponReloadState } from "./reload-state.mjs";
import { reloadAfterShot } from "../rules/reload.mjs";
import { coveringFireCardRefusal, firesUnloadedOf, receiptPending } from "../rules/boss-reloads.mjs";

export const COVERING_FIRE_QUERY = "azeroth-rpg.coveringFireShot";
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The GM-side mark. Answers `{ok, marked}`; a refusal names its reason and writes nothing.
 *
 * @param {{weaponUuid: string, messageUuid: string}} data
 * @param {{user?: User}} [context]
 * @param {{game?: object, fromUuid?: Function, speakerActor?: Function, id?: Function}} [deps]
 */
export async function coveringFireShotHandler({ weaponUuid, messageUuid } = {}, { user } = {}, deps = {}) {
  const game = deps.game ?? globalThis.game;
  const resolve = deps.fromUuid ?? globalThis.fromUuid;
  const speakerOf = deps.speakerActor ?? (m => globalThis.ChatMessage.getSpeakerActor(m.speaker));
  const id = deps.id ?? (() => globalThis.crypto.randomUUID());
  const authorized = actor => game?.user?.isGM && game.users?.activeGM === game.user
    && user?.active && game.users.get(user.id) === user && actor?.testUserPermission?.(user, "OWNER");
  const invalid = { ok: false, reason: "invalid" };
  try {
    const weapon = await reloadCarrierFor(weaponUuid, resolve);
    const actor = weapon?.parent;
    if (!authorized(actor)) return invalid;
    const message = typeof messageUuid === "string" ? await resolve(messageUuid) : null;
    if (!message || game.messages?.get(message.id) !== message) return invalid;
    const flags = message.flags?.["azeroth-rpg"] ?? null;
    const from = flags?.fromFeature?.messageId ? (game.messages?.get(flags.fromFeature.messageId) ?? null) : null;
    const fromFlags = from?.flags?.["azeroth-rpg"] ?? null;
    const plan = firesUnloadedOf(fromFlags?.title);
    const refused = coveringFireCardRefusal({
      attack: flags, from: fromFlags, rowName: plan?.row ?? "", userId: user.id,
      attackAuthor: message.author?.id ?? null, attackSpeaker: speakerOf(message) === actor,
      fromSpeaker: from ? speakerOf(from) === actor : false
    });
    if (refused) return { ok: false, reason: refused };
    // The Boss Action the card names is one this creature holds under that label.
    if (actor.system?.bossActions?.[fromFlags.index]?.name !== fromFlags.title) return invalid;
    // And the row that label fires is the weapon asked about.
    const ref = reloadRefForRowName(actor, plan.row);
    if (!ref || weaponReloadState(actor, ref)?.weapon !== weapon) return invalid;
    return await withReloadLock(weapon, async () => {
      const current = weaponReloadState(actor, ref);
      if (!authorized(actor) || current?.weapon !== weapon) return { ok: false, reason: "changed" };
      // A weapon whose Reload is ignored (D-911) has nothing to mark.
      if (current.cost === null) return { ok: true, marked: false };
      const previous = weapon.getFlag("azeroth-rpg", RELOAD_PAYMENT) ?? null;
      // This very card has marked it already.
      if (previous?.stage === "fired" && previous.messageUuid === message.uuid) return { ok: true, marked: false, again: true };
      // An earlier shot nobody finished is closed, and this one marks the weapon as fired either way (0.21.3).
      if (receiptPending(previous)) {
        const settled = await settleReload(weapon, { game, ...(deps.tell ? { tell: deps.tell } : {}) });
        if (!settled.ok) return settled;
      }
      const next = reloadAfterShot(id());
      if (!next) return invalid;
      const completed = {
        ...(previous ?? {}), version: 1, stage: "fired", writerId: game.user.id, userId: user.id,
        state: structuredClone(current.state ?? null), shotId: next.shotId, messageUuid: message.uuid, coveringFire: true
      };
      await weapon.update({
        [`flags.azeroth-rpg.${RELOAD_FLAG}`]: next,
        [`flags.azeroth-rpg.${RELOAD_PAYMENT}`]: completed
      });
      return same(weapon.getFlag("azeroth-rpg", RELOAD_PAYMENT), completed) && same(weaponReloadState(actor, ref)?.state, next)
        ? { ok: true, marked: true } : { ok: false, reason: "pending" };
    });
  } catch {
    return { ok: false, reason: "pending" };
  }
}

/**
 * The Boss Action card's row this attack fires with no Reload paid first, or null: a Boss Action
 * card whose label is in `FIRES_UNLOADED`, and a creature that holds that row with a Reload (X).
 *
 * @param {Actor} actor
 * @param {object} cardFlags  the Boss Action card's `flags.azeroth-rpg`
 * @returns {{row: string, weapon: object}|null}
 */
export function coveringFireRow(actor, cardFlags) {
  if (cardFlags?.kind !== "ability" || cardFlags.list !== "bossActions" || cardFlags.bossAction !== true) return null;
  const plan = firesUnloadedOf(cardFlags.title);
  const ref = plan ? reloadRefForRowName(actor, plan.row) : null;
  const weapon = ref ? (weaponReloadState(actor, ref)?.weapon ?? null) : null;
  return weapon ? { row: plan.row, weapon } : null;
}

/**
 * Mark the shot, on the active GM's client. Answers the handler's answer, or a refusal where no GM
 * is online.
 *
 * @param {{weapon: object, card: ChatMessage}} o
 */
export async function requestCoveringFireMark({ weapon, card } = {}, { game = globalThis.game } = {}) {
  const gm = game?.users?.activeGM ?? null;
  if (!gm || !weapon?.isOwner || !card?.uuid) return { ok: false, reason: "permission" };
  const data = { weaponUuid: weapon.uuid, messageUuid: card.uuid };
  try {
    return gm === game.user ? await coveringFireShotHandler(data, { user: game.user })
      : await gm.query(COVERING_FIRE_QUERY, data, { timeout: 15000 });
  } catch {
    return { ok: false, reason: "pending" };
  }
}
