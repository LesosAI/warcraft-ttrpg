/**
 * **THE VOIDCALLER'S VOID, CARRIED ON THE WRITE THAT MOVES IT** (the three-classes plan, slice VC-D; 10's *The
 * Voidcaller's Void*). The three track writes in `dice/workflows.mjs` (an exposure Test, an unresisted point and a
 * lowering) ask this for the operation options their `actor.update` carries: a Voidcaller's Void rising past a threshold
 * plays `void:threshold`, and Unheard's lowering plays `unheard`, from the Voidcaller's token on the writer's board
 * (D-724). The law is `rules/voidcaller-feature-animations.mjs#voidTrackCues`; this module only finds the token and the
 * class. Any other creature or track carries nothing.
 */

import { VOIDCALLER } from "../rules/murmur.mjs";
import { voidTrackCues, withVcCues } from "../rules/voidcaller-feature-animations.mjs";

/** Whether the actor holds the Voidcaller class. */
function holdsVoidcaller(actor) {
  return actor?.type === "character" && [...(actor.items ?? [])].some(i => i.type === "class" && i.system?.identifier === VOIDCALLER);
}

/**
 * The options a track write carries for the Voidcaller's pictures, or `{}`.
 *
 * @param {Actor} actor
 * @param {{track: string, from: number, to: number, occasion?: string}} o
 * @returns {object}
 */
export function voidcallerTrackOptions(actor, { track, from, to, occasion = "" } = {}) {
  try {
    if (track !== "void" || !holdsVoidcaller(actor)) return {};
    const token = (actor.getActiveTokens?.(true) ?? []).find(t => t.document?.parent?.id === globalThis.canvas?.scene?.id) ?? null;
    const at = token ? { sceneId: token.document.parent.id, tokenId: token.document.id } : null;
    return withVcCues({}, voidTrackCues({ voidcaller: true, track, from, to, occasion, token: at }));
  } catch (err) {
    // A picture never stops the write it rides on.
    console.warn("azeroth-rpg | the Voidcaller's Void cue", err);
    return {};
  }
}
