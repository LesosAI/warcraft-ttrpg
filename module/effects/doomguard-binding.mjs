/**
 * **THE DOOMGUARD THAT BREAKS ITS BINDING** (02's Greater Demon after the class adjustment pass,
 * D-2222; the lead, ruling 2: *"Casting Test DC 15 on summon. On a failure it is hostile until the
 * encounter ends, then returns to the Nether."*).
 *
 * 02: *When you summon the Doomguard with **Bound Demon**, make a Casting Test against DC 15. On a
 * failure it is hostile to you and your allies until the encounter ends, and then it returns to the
 * Nether.* The Test is `dice/workflows.mjs#doomguardBindingTest`, made inside `useFeature` after
 * every refusal and before the payment (D-768's order). On a failure the Use is still paid - the
 * summoning happened and the demon came - and the creature it called is turned loose HERE, on the
 * active GM's client (`CONFIG.queries`; `TOKEN_CREATE` is an Assistant's and a player cannot write
 * the creature's ownership):
 *
 *  - its bond comes off (it is no longer the warlock's, and the slot is free), and with it the
 *    owner's talent effects and the feature's `known` row;
 *  - nobody but the GM owns it, its token is HOSTILE (`CONST.TOKEN_DISPOSITIONS.HOSTILE`), so the
 *    tracker seats it on the other side with its own Initiative, and it stands beside the warlock -
 *    every other token of it taken off, so it stands in one place;
 *  - it carries ONE carrier effect, `flags.azeroth-rpg.netherReturn`
 *    (`rules/bound.mjs#netherReturnFlag`), spanned to the encounter's end
 *    (`effects/durations.mjs#untilEncounterEnd`; out of a started fight, one minute of the world's
 *    clock - MY READING, since 02 names only the encounter). Core deletes the carrier at the fight's
 *    end (`expiry: "combatEnd"`), and the carrier's deletion, for any reason, returns the Doomguard
 *    to the Nether: its combatants, its tokens and the actor are deleted (`registerDoomguardHooks`).
 *
 * The carrier names its state (`source: "Doomguard Unbound"`), so the animation layer plays the fel
 * flare and the roar as it is laid and stands the fel loop on the demon while it holds
 * (`rules/class-pass-creature-animations.mjs`), and the reconciler ends the loop when the carrier
 * goes (D-729), with no code path of its own.
 */

import { actorFolder, bondOf, worldActorOf } from "../documents/bound.mjs";
import { freeSpot, ownerToken } from "../documents/totems.mjs";
import { minuteSpan, untilEncounterEnd } from "./durations.mjs";
import { NETHER_RETURN_FLAG, bindingTestFor, netherReturnFlag } from "../rules/bound.mjs";
import { DOOMGUARD_RETURN_OPTION, bodyOfToken, totemFallCue } from "../rules/class-pass-creature-animations.mjs";

export const DOOMGUARD_LOOSE_QUERY = "azeroth-rpg.doomguardLoose";

/** Returns already under way, by actor uuid, so two clients' deletions never delete twice. */
const RETURNING = new Set();

/**
 * The GM-side handler: turn the Doomguard the warlock just summoned loose. Judged whole before it
 * writes anything: the caller owns the warlock, the creature is bound to THIS warlock, and it is a
 * demon whose summoning makes 02's binding Test (the payload names a uuid, and a uuid is not a
 * permission). Throws with the reason, which travels back as the refusal.
 *
 * @param {{warlockUuid: string, actorUuid: string}} payload
 * @param {{user?: User|null}} [o]
 * @returns {Promise<{loose: true, actorUuid: string, tokenId: string|null, sceneId: string|null, span: string}>}
 */
export async function doomguardLooseQueryHandler({ warlockUuid = null, actorUuid = null } = {}, { user = null } = {}) {
  const warlock = worldActorOf(await fromUuid(warlockUuid));
  if (!warlock || warlock.documentName !== "Actor") throw new Error(game.i18n.localize("AZEROTH.Bound.NoOwner"));
  if (user && !warlock.testUserPermission(user, "OWNER")) throw new Error(game.i18n.localize("AZEROTH.Bound.NotOwner"));
  const demon = worldActorOf(await fromUuid(actorUuid));
  const bond = demon ? bondOf(demon) : null;
  if (!demon || demon.documentName !== "Actor" || bond?.ownerUuid !== warlock.uuid || bond?.kind !== "demon" || !bindingTestFor(bond.entryName ?? demon.name)) {
    throw new Error(game.i18n.format("AZEROTH.Doomguard.NotYours", { owner: warlock.name }));
  }

  // The warlock's feature forgets it: the slot is free and the menu no longer marks it held.
  for (const feature of warlock.items.filter(i => i.type === "feature" && (i.system.known ?? []).some(k => k.uuid === demon.uuid))) {
    await feature.update({ "system.known": feature.system.known.filter(k => k.uuid !== demon.uuid).map(k => ({ uuid: k.uuid, name: k.name })) });
  }
  // The owner's talents ride a bound creature as effects flagged `bond` (D-643): they come off with the bond.
  const talentEffects = demon.effects.filter(e => e.getFlag("azeroth-rpg", "bond")).map(e => e.id);
  if (talentEffects.length) await demon.deleteEmbeddedDocuments("ActiveEffect", talentEffects);
  await demon.unsetFlag("azeroth-rpg", "bond");

  // Nobody but the GM owns a hostile demon; its prototype is hostile, and it leaves the Bound folder.
  const NONE = CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE;
  const HOSTILE = CONST.TOKEN_DISPOSITIONS.HOSTILE;
  const ownership = { default: NONE };
  for (const userId of Object.keys(demon.ownership ?? {})) if (userId !== "default" && !game.users.get(userId)?.isGM) ownership[userId] = NONE;
  const folder = await actorFolder("AZEROTH.Bound.UnboundFolder");
  await demon.update({ ownership, "prototypeToken.disposition": HOSTILE, ...(folder?.id ? { folder: folder.id } : {}) });

  // It stands beside the warlock, in one place: a token already on the warlock's scene turns, every
  // other token comes off with its combatants, and one is placed where none stands there.
  const anchor = ownerToken(warlock);
  const scene = anchor?.parent ?? null;
  for (const other of game.scenes ?? []) {
    const ids = other.tokens.filter(t => t.actorId === demon.id && other.id !== scene?.id).map(t => t.id);
    if (!ids.length) continue;
    for (const fight of game.combats ?? []) {
      const out = fight.combatants.filter(c => ids.includes(c.tokenId)).map(c => c.id);
      if (out.length) await fight.deleteEmbeddedDocuments("Combatant", out);
    }
    await other.deleteEmbeddedDocuments("Token", ids.filter(id => other.tokens.has(id)));
  }
  let token = scene ? scene.tokens.find(t => t.actorId === demon.id) ?? null : null;
  if (token) await token.update({ disposition: HOSTILE });
  else if (scene && anchor) {
    const prototype = demon.prototypeToken.toObject();
    const size = {
      width: Math.max(1, prototype.width ?? 1) * (scene.grid.sizeX ?? scene.grid.size),
      height: Math.max(1, prototype.height ?? 1) * (scene.grid.sizeY ?? scene.grid.size)
    };
    const spot = freeSpot(scene, { x: anchor.x, y: anchor.y }, size);
    [token] = await scene.createEmbeddedDocuments("Token", [{ ...prototype, actorId: demon.id, disposition: HOSTILE, elevation: anchor.elevation, ...spot }]);
  }
  // Into the warlock's fight, on the other side: the side is read off the disposition (D-658).
  const fight = anchor ? (game.combats?.find(c => c.combatants.some(cb => cb.tokenId === anchor.id)) ?? null) : null;
  if (fight && token && !fight.combatants.some(cb => cb.tokenId === token.id)) {
    await fight.createEmbeddedDocuments("Combatant", [{ tokenId: token.id, sceneId: scene.id, actorId: demon.id }]);
  }

  // **UNTIL THE ENCOUNTER ENDS, THEN THE NETHER**: one carrier, spanned to the fight's end (the
  // warlock's combatant names the fight), or a minute of the world's clock out of a started fight.
  const encounter = fight?.started ? untilEncounterEnd(warlock, fight) : null;
  const span = encounter ?? minuteSpan(warlock, 1);
  await demon.createEmbeddedDocuments("ActiveEffect", [{
    name: game.i18n.localize("AZEROTH.Doomguard.LooseName"),
    img: demon.img || "icons/svg/fire.svg",
    description: game.i18n.format("AZEROTH.Doomguard.LooseText", { owner: warlock.name }),
    ...(span ?? {}),
    flags: { "azeroth-rpg": { [NETHER_RETURN_FLAG]: netherReturnFlag({ warlockUuid: warlock.uuid, actorUuid: demon.uuid }) } }
  }]);
  return { loose: true, actorUuid: demon.uuid, tokenId: token?.id ?? null, sceneId: token ? scene.id : null, span: encounter ? "encounter" : "minute" };
}

/**
 * Turn the Doomguard loose: here for a GM, on the active GM's client for a player. The refusal is
 * returned in words rather than thrown, because the Use is already paid and the card says what came of it.
 *
 * @param {{warlock: Actor, demon: Actor}} o
 * @returns {Promise<object>}
 */
export async function looseDoomguard({ warlock, demon } = {}) {
  const payload = { warlockUuid: worldActorOf(warlock)?.uuid ?? null, actorUuid: worldActorOf(demon)?.uuid ?? null };
  try {
    if (game.user.isGM) return await doomguardLooseQueryHandler(payload, { user: game.user });
    const gm = game.users.activeGM;
    if (!gm) throw new Error(game.i18n.localize("AZEROTH.Bound.NoGM"));
    return await gm.query(DOOMGUARD_LOOSE_QUERY, payload, { timeout: 15000 });
  } catch (err) {
    ui.notifications?.warn(err.message);
    return { loose: false, reason: err.message };
  }
}

/**
 * **BACK TO THE NETHER**: the loose Doomguard's combatants, tokens and actor deleted, on the active
 * GM's client. A demon already gone, or a return already under way, does nothing.
 *
 * @param {string} actorUuid
 */
export async function returnToNether(actorUuid) {
  if (typeof actorUuid !== "string" || RETURNING.has(actorUuid)) return false;
  let demon = null;
  try {
    demon = worldActorOf(await fromUuid(actorUuid));
  } catch {
    demon = null;
  }
  if (!demon || demon.documentName !== "Actor" || !game.actors?.has?.(demon.id)) return false;
  RETURNING.add(actorUuid);
  try {
    for (const scene of game.scenes ?? []) {
      const ids = scene.tokens.filter(t => t.actorId === demon.id).map(t => t.id);
      if (!ids.length) continue;
      for (const fight of game.combats ?? []) {
        const out = fight.combatants.filter(c => ids.includes(c.tokenId)).map(c => c.id);
        if (out.length) await fight.deleteEmbeddedDocuments("Combatant", out);
      }
      const left = ids.filter(id => scene.tokens.has(id));
      // **ITS LAST PLACE RIDES THE DELETE** (the cleanup's review): every client plays a puff of fel smoke where
      // it stood (`rules/class-pass-creature-animations.mjs#doomguardReturnRecords`), the token being gone first.
      const back = totemFallCue({ bodies: left.map(id => bodyOfToken(scene.tokens.get(id))).filter(Boolean) });
      if (left.length) await scene.deleteEmbeddedDocuments("Token", left, back ? { [DOOMGUARD_RETURN_OPTION]: back } : {});
    }
    if (game.actors.has(demon.id)) await demon.delete();
    ui.notifications?.info(game.i18n.format("AZEROTH.Doomguard.Returned", { name: demon.name }));
    return true;
  } finally {
    RETURNING.delete(actorUuid);
  }
}

/**
 * The carrier's deletion - the fight's end (core's `combatEnd` expiry), its minute out of a fight, a
 * GM's hand - returns the Doomguard to the Nether, on the active GM's client alone.
 */
export function registerDoomguardHooks() {
  Hooks.on("deleteActiveEffect", effect => {
    if (!game.users?.activeGM?.isSelf) return;
    const flag = effect?.flags?.["azeroth-rpg"]?.[NETHER_RETURN_FLAG] ?? null;
    if (!flag?.actorUuid) return;
    returnToNether(flag.actorUuid).catch(err => console.warn("azeroth-rpg | a Doomguard's return to the Nether", err));
  });
}
