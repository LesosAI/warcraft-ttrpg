/**
 * **THE DRAUGHT OF CLEAR SIGHT'S SENSE, WRITTEN ON THE TOKEN** (08 section 12's Draught of clear sight:
 * *End Blinded, and see the invisible for a minute*; D-2552).
 *
 * `workflows.useGear` lays the drink's carrier with `flags.azeroth-rpg.consumableSight {version,
 * identifier, name, sees: "invisible"}` for its minute (`rules/consumable-boons.mjs`). This module is
 * the ONE writer of what that does to a token: on the active GM's client, while a carrier acts, every
 * token of the drinker (its prototype and every linked placed token, or a synthetic actor's own token)
 * holds core's See Invisibility detection mode (`detectionModes.seeInvisibility`, a null range being
 * unlimited, 14.367 `TokenDocument#_prepareDetectionModes`) and the mark `consumableSeeInvisible
 * {prior}`; once none acts, the mode is put back as it stood before the drink and the mark removed.
 *
 * Fadeleaf drops' shape (`effects/witch-hunter-brews.mjs#syncFadeleafSight`): the carrier's create,
 * update and delete resync the drinker, and every canvas repairs what a closed client left behind. The
 * door refuses the drink before anything is spent where no GM is online to write it.
 */

import { CONSUMABLE_SIGHT_FLAG, SEE_INVISIBLE_MARK, seeInvisiblePatch, seeInvisibleWithdrawn, sightActs } from "../rules/consumable-boons.mjs";

const SCOPE = "azeroth-rpg";
const values = c => [...(c?.values?.() ?? c ?? [])];

/** Whether this client is the one that writes (the active GM). */
const writes = () => Boolean(game.user?.isGM) && game.users?.activeGM?.id === game.user.id;

/** Whether an effect is a sight carrier. */
const sightEffect = effect => effect?.flags?.[SCOPE]?.[CONSUMABLE_SIGHT_FLAG]?.version === 1;

/** Every token document a drinker's sight lives on: its prototype and linked tokens, or its own token. */
function tokenDocsOf(actor) {
  if (actor.isToken && actor.token) return [{ doc: actor.token, prefix: "" }];
  const docs = [{ doc: actor, prefix: "prototypeToken." }];
  for (const scene of values(game.scenes)) {
    for (const token of values(scene.tokens)) if (token.actorId === actor.id && token.actorLink) docs.push({ doc: token, prefix: "" });
  }
  return docs;
}

/**
 * Write or put back the sight on every token of this actor, as its carriers say now. Answers how many
 * documents were written.
 *
 * @param {Actor} actor
 * @returns {Promise<number>}
 */
export async function syncClearSight(actor) {
  if (!actor || !writes()) return 0;
  const acts = sightActs(actor.effects ?? []);
  let written = 0;
  for (const { doc, prefix } of tokenDocsOf(actor)) {
    const source = doc.documentName === "Actor" ? (doc.prototypeToken?.toObject?.() ?? {}) : (doc.toObject?.() ?? {});
    let step = null;
    if (acts) step = seeInvisiblePatch(source);
    else {
      const back = seeInvisibleWithdrawn(source);
      if (back) {
        step = {
          detectionModes: foundry.data.operators.ForcedReplacement.create(back.detectionModes),
          [`flags.${SCOPE}.${SEE_INVISIBLE_MARK}`]: new foundry.data.operators.ForcedDeletion()
        };
      }
    }
    if (!step) continue;
    await doc.update(prefix ? Object.fromEntries(Object.entries(step).map(([k, v]) => [`${prefix}${k}`, v])) : step);
    written++;
  }
  return written;
}

/** Register the hooks once at init: the carrier's create, update and delete, and every canvas. */
export function registerClearSight() {
  const resync = effect => {
    const actor = effect?.parent;
    if (actor?.documentName !== "Actor" || !sightEffect(effect)) return;
    syncClearSight(actor).catch(err => console.warn("azeroth-rpg | the Draught of clear sight's sense", err));
  };
  Hooks.on("createActiveEffect", resync);
  Hooks.on("deleteActiveEffect", resync);
  Hooks.on("updateActiveEffect", resync);
  Hooks.on("canvasReady", () => {
    if (!writes()) return;
    for (const actor of values(game.actors)) {
      const marked = actor.prototypeToken?.flags?.[SCOPE]?.[SEE_INVISIBLE_MARK] !== undefined;
      if (marked || sightActs(actor.effects ?? [])) {
        syncClearSight(actor).catch(err => console.warn("azeroth-rpg | the Draught of clear sight's sense", err));
      }
    }
  });
}
