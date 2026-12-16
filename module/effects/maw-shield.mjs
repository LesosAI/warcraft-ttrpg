/**
 * **UNDER N'ZOTH'S MAW, NOTHING REACHES IT, WRITTEN** (07 §14: *While under the ground it takes no actions or
 * Reactions, no creature can see, target or affect it*; slice VC-C3, closing O-917). The law is
 * `rules/voidcaller-spell-states.mjs#underMaw` and `#mawShields`; this is the ONE reader every door asks:
 *
 * - `refuseMawTargets(list)`: a door that names its creatures (an attack's roll, a cast, a feature's or a creature
 *   ability's Use, a thing used on another) refuses in words, before the budget and before anything is paid;
 * - `refuseMaw(actor, {by, own})`: the damage, healing and condition doors and the forced move refuse it there,
 *   so a card's Apply pressed after the Maw, a moved blow and a laid tick land nothing;
 * - `unreachable(actor)`: the quiet reading an area, a gather and an aura skip it by;
 * - `registerMawShieldHooks()`: on EVERY client, a target taken on the creature is let go in words, and the creature's
 *   tokens leave this client's targets as the Maw takes it (each client holds its own targets, so each lets its own go).
 *
 * Pure enough to load under Vitest (`game`, `ui`, `canvas` and `Hooks` are read only inside a call).
 */

import { VC_STATE, mawShields, underMaw } from "../rules/voidcaller-spell-states.mjs";

const SCOPE = "azeroth-rpg";

/** The actor a target row names: an Actor, a Token or TokenDocument, or a plain snapshot (`targetSnapshots`). */
function actorOfRow(row) {
  if (!row) return null;
  if (row.documentName === "Actor") return row;
  if (row.actor && typeof row.actor === "object") return row.actor;
  const game = globalThis.game;
  const scene = (row.sceneId && game?.scenes?.get?.(row.sceneId)) || globalThis.canvas?.scene || null;
  const token = row.tokenId ? scene?.tokens?.get?.(row.tokenId) ?? null : null;
  return token?.actor ?? (row.actorId ? game?.actors?.get?.(row.actorId) ?? null : null) ?? null;
}

const sameActor = (a, b) => Boolean(a) && Boolean(b) && (a === b || (a.uuid && a.uuid === b.uuid));

/** Whether the creature is under N'Zoth's Maw now (the quiet reading: an area, a gather, an aura). */
export function unreachable(actor) {
  return Boolean(actor) && underMaw([...(actor.effects ?? [])]);
}

/** The words a refusal says. */
export function mawWords(actor) {
  return globalThis.game?.i18n?.format?.("AZEROTH.VcSpell.Maw.Unreachable", { name: actor?.name ?? "" }) ?? "";
}

/**
 * **REFUSE WHAT WOULD REACH A CREATURE UNDER THE MAW**, in words: true where it is refused. `by` is who does it (the
 * creature itself is never refused, `mawShields`' `self`); `own` is the Maw's own end-of-turn damage.
 *
 * @param {Actor|null} actor
 * @param {{by?: Actor|null, own?: boolean, quiet?: boolean}} [o]
 */
export function refuseMaw(actor, { by = null, own = false, quiet = false } = {}) {
  if (!actor) return false;
  if (!mawShields([...(actor.effects ?? [])], { own, self: sameActor(by, actor) })) return false;
  if (!quiet) globalThis.ui?.notifications?.warn?.(mawWords(actor));
  return true;
}

/**
 * **A DOOR THAT NAMES ITS CREATURES REFUSES ONE UNDER THE MAW** (*no creature can ... target ... it*), in words, whole:
 * nothing is spent and the selection is not quietly changed (Dispersion's shape, `refuseDispersedTargets`).
 *
 * @param {Array<object>} list  snapshots, tokens or actors
 * @returns {boolean}  true where refused
 */
export function refuseMawTargets(list = []) {
  for (const row of list ?? []) {
    const actor = actorOfRow(row);
    if (actor && refuseMaw(actor)) return true;
  }
  return false;
}

/** The tokens on the viewed board this client targets that stand for `actor`. */
function targetedTokensOf(actor) {
  return [...(globalThis.game?.user?.targets ?? [])].filter(tk => sameActor(tk?.actor, actor));
}

/** Let this client's targets on these tokens go (core's own door; v14 `TokenLayer#setTargets`, mode `release`). */
function release(ids) {
  if (!ids.length) return;
  try {
    globalThis.canvas?.tokens?.setTargets?.(ids, { mode: "release" });
  } catch (err) {
    console.warn("azeroth-rpg | N'Zoth's Maw: letting a target go", err);
  }
}

/** **EVERY CLIENT**: no creature targets the creature under the Maw. */
export function registerMawShieldHooks() {
  // A target taken on it is let go, in words. Core changes the set inside this hook, so the release waits a tick.
  Hooks.on("targetToken", (user, token, targeted) => {
    if (targeted !== true || user !== game.user || !unreachable(token?.actor)) return;
    ui.notifications?.warn(mawWords(token.actor));
    setTimeout(() => release([token.id]), 0);
  });
  // As the Maw takes it, each client lets its own targets on it go.
  Hooks.on("createActiveEffect", effect => {
    if (!effect?.flags?.[SCOPE]?.[VC_STATE.maw]) return;
    const actor = effect.parent?.documentName === "Actor" ? effect.parent : null;
    if (actor) release(targetedTokensOf(actor).map(tk => tk.id));
  });
}
