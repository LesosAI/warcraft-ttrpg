/**
 * **02's HEALING STREAM, THE ROUND'S PULSE** (D-2539; the lead: *"Healing stream totem should heal
 * every friendly target in the radius for 1 at the start of each round, instead of just 1 friendly
 * target"*).
 *
 * At the start of each round of a started fight (`AzerothCombat#_onStartRound`, on the active GM's
 * client), each standing Healing Stream Totem on a scene the fight stands on heals every ally of its
 * shaman within reach by its amount, through `applyHealing`. The round is recorded on the fight
 * BEFORE anything is healed, so a second round start or a reload heals nobody twice. A public card
 * names who recovered how much, only where somebody did (MY READING). The law is
 * `rules/restorative-totems.mjs`.
 */
import {restorativeTotem,restorativeTotemRoundKey,roundRecords,healingStreamRefusal,healingStreamTargets,
  RESTORATIVE_TOTEM_FLAG,HEALING_STREAM_CARD} from "../rules/restorative-totems.mjs";
import {bondOf} from "../documents/bound.mjs";
import {feetApart} from "../canvas/footprints.mjs";
import {allyStandingOf,combatantIn} from "../canvas/engaged.mjs";
import {countsAsAlly} from "../rules/distance.mjs";
import {projectionRefusal} from "../rules/image-projection.mjs";
import {realmRefusalFor,realmStateFor} from "./spirit-realm.mjs";
import {iceBlockFor} from "../rules/ice-block.mjs";
// The scenes a fight stands on (O-294): core makes a fight unlinked, so `combat.scene` is null at the table.
import {fightScenes} from "../rules/fight-scenes.mjs";

export {RESTORATIVE_TOTEM_FLAG};
const TEMPLATE = "systems/azeroth-rpg/templates/chat/restorative-totem.hbs";
const pending = new Set();
const gmHere = () => game.user?.isGM && game.users?.activeGM?.id === game.user.id;
const physical = actor => actor && !iceBlockFor(actor) && !projectionRefusal(actor, "ability") && !realmRefusalFor(actor, "ability");
const hurtOf = actor => Number(actor?.system?.health?.value) < Number(actor?.system?.health?.max);
const text = (key,data={}) => game.i18n.format(`AZEROTH.HealingStream.${key}`,data);

/**
 * The standing Healing Stream Totem this token is, with its shaman and what it restores, or null:
 * a bond to a shaman, a totem that is up and not defeated in the fight, and a body that can act.
 */
export function healingStreamSource(combat, token) {
  const actor = token?.actor ?? null;
  if (!actor || token.parent?.tokens?.get(token.id) !== token) return null;
  const bond = bondOf(actor), owner = bond?.ownerUuid ? fromUuidSync(bond.ownerUuid) : null;
  const restoration = restorativeTotem(bond, owner?.takenTalents?.() ?? []);
  if (!owner || !restoration || !physical(actor)) return null;
  const defeated = combat?.combatants?.some(c => c.token?.uuid === token.uuid && c.defeated) === true;
  if (defeated || !(Number(actor.system?.health?.value) > 0)) return null;
  return {source: token, owner, restoration};
}

/**
 * One row for each token on the totem's scene, with the law's refusal. WHO IS AN ALLY is the
 * SHAMAN's question in this fight (`countsAsAlly` through `allyStandingOf`, D-755): the shaman need
 * not stand on the scene, and an absent token is simply no disposition, as the aura door reads a
 * holder measured from somebody else (Demonic Pact).
 */
export function healingStreamRows(combat, {source, owner, restoration}) {
  const scene = source.parent;
  const ownToken = scene.tokens.find(t => t.actorId === owner.id) ?? null;
  const shaman = allyStandingOf({token: ownToken, actor: owner, combatant: combatantIn(combat, owner, ownToken), fight: combat});
  const sourceFacts = {sceneId: scene.id, health: Number(source.actor?.system?.health?.value),
    defeated: combat?.combatants?.some(c => c.token?.uuid === source.uuid && c.defeated) === true};
  const level = source._source?.level;
  const rows = [];
  for (const target of scene.tokens.values()) {
    const actor = target.actor;
    if (!actor) continue;
    const standing = allyStandingOf({token: target, actor, combatant: combatantIn(combat, actor, target), fight: combat});
    const facts = {
      sceneId: target.parent?.id,
      sameLevel: level === target._source?.level && Boolean(scene.levels?.has?.(level) ?? true),
      ally: countsAsAlly(shaman, standing),
      totem: bondOf(actor)?.kind === "totem",
      spirit: realmStateFor(actor).in === true,
      iceBlock: Boolean(iceBlockFor(actor)),
      hurt: hurtOf(actor),
      undead: actor._undeadHealingRefusal?.({from: owner, givenBy: null}) ?? null
    };
    rows.push({id: target.uuid, actorUuid: actor.uuid, name: target.name ?? actor.name ?? "", actor,
      refusal: healingStreamRefusal({restoration, source: sourceFacts, target: facts, distance: feetApart(source, target)})});
  }
  return rows;
}

/** Render the round's result card: the totem, its shaman, and who recovered how much. */
export async function renderHealingStreamCard({totemName, ownerName, range, round, results}) {
  return foundry.applications.handlebars.renderTemplate(TEMPLATE, {
    title: totemName, name: ownerName,
    description: text("Round", {totemName, ownerName, range, round}),
    results: results.map(row => ({text: text("Recovered", {name: row.name, amount: row.amount})}))
  });
}

/**
 * **THE ROUND'S PULSE** (D-2539): every standing Healing Stream Totem in the fight heals every ally
 * in its reach, once this round. Called from the round's start alone, never from a turn.
 *
 * @param {Combat} combat
 * @param {number} [round]
 * @returns {Promise<Array<{sourceUuid: string, healed: Array<{actorUuid: string, name: string, amount: number}>}>>}
 */
export async function healingStreamRound(combat, round = combat?.round) {
  const out = [];
  if (!gmHere() || !combat?.started || !Number.isInteger(round) || combat.round !== round) return out;
  const tokens = fightScenes(combat, game.scenes).flatMap(scene => [...scene.tokens.values()]);
  for (const token of tokens) {
    const found = healingStreamSource(combat, token);
    if (!found) continue;
    const key = restorativeTotemRoundKey({combatId: combat.id, round, sourceUuid: token.uuid});
    if (!key || pending.has(key)) continue;
    const records = roundRecords(combat.getFlag("azeroth-rpg", RESTORATIVE_TOTEM_FLAG), round);
    if (records.some(row => row.key === key)) continue;
    pending.add(key);
    try {
      // The round is CLAIMED on the fight before anything is healed: a second round start or a
      // reload finds it and heals nobody twice. Older rounds' rows are dropped with the write.
      await combat.setFlag("azeroth-rpg", RESTORATIVE_TOTEM_FLAG, [...records, {key, round}]);
      if (!roundRecords(combat.getFlag("azeroth-rpg", RESTORATIVE_TOTEM_FLAG), round).some(row => row.key === key)) continue;
      if (!combat.started || combat.round !== round) continue;
      const {owner, restoration} = found;
      const healed = [];
      for (const row of healingStreamTargets(restoration, healingStreamRows(combat, found))) {
        try {
          const before = Number(row.actor.system?.health?.value) || 0;
          await row.actor.applyHealing(restoration.amount, {from: owner, feature: true, featureName: restoration.name});
          const restored = Math.max(0, (Number(row.actor.system?.health?.value) || 0) - before);
          if (restored > 0) healed.push({actorUuid: row.actorUuid, name: row.name, amount: restored});
        } catch (error) {
          console.warn(`azeroth-rpg | Healing Stream could not heal ${row.name}`, error);
        }
      }
      out.push({sourceUuid: token.uuid, healed});
      // A card only where somebody recovered something (MY READING): a round with nobody hurt in
      // reach posts nothing.
      if (!healed.length) continue;
      const card = {combatId: combat.id, round, sourceUuid: token.uuid, key, ownerUuid: owner.uuid,
        healed: healed.map(({actorUuid, amount}) => ({actorUuid, amount}))};
      const content = await renderHealingStreamCard({totemName: token.actor?.name ?? token.name, ownerName: owner.name,
        range: restoration.range, round, results: healed});
      // PUBLIC: no whisper, and no button.
      await ChatMessage.create({speaker: ChatMessage.getSpeaker({token}), content,
        flags: {"azeroth-rpg": {kind: "healingStream", actorUuid: owner.uuid, [HEALING_STREAM_CARD]: card}}});
    } catch (error) {
      console.warn("azeroth-rpg | Healing Stream round", error);
      ui.notifications?.warn(text("Failed"));
    } finally {
      pending.delete(key);
    }
  }
  return out;
}
