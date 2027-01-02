/**
 * **07's CONSUME, CAST** (`rules/consume.mjs` holds the law). Judged before anything is paid; on a Casting Test that
 * succeeds the GM's client takes the demon's remaining Health, destroys it and gives the caster the temporary
 * Health. A demon the caster holds keeps its bond, so summoning it again brings it back whole as any demon that
 * died comes back (D-2196).
 */

import { CONSUME, consumeGain, consumeRefusal } from "../rules/consume.mjs";
import { creatureSnapshot, kindsOf } from "../rules/creature-kinds.mjs";
import { gmAbsentFor } from "../rules/gm-writes.mjs";
import { bondOf, takeTokensOff, worldActorOf } from "../documents/bound.mjs";
import { resummons } from "../rules/bound.mjs";
import { askGM } from "./use-receipts.mjs";

export const CONSUME_DEMON_QUERY = "azeroth-rpg.consumeDemon";

const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

const tokenFor = ({ sceneId, tokenId } = {}) => game.scenes?.get(sceneId)?.tokens.get(tokenId) ?? null;

/** What the judgement reads off the demon's token, as it stands now. */
function factsOf(caster, token, targets) {
  const demon = token?.actor ?? null;
  return {
    targets,
    demon: Boolean(demon) && kindsOf(creatureSnapshot({ type: demon.type, system: demon.system, race: demon.raceItem?.name ?? null })).has("demon"),
    bound: Boolean(demon) && bondOf(demon)?.ownerUuid === caster.uuid,
    enslaved: [...(demon?.effects ?? [])].some(e => !e.disabled && e.origin === caster.uuid
      && e.flags?.["azeroth-rpg"]?.identifier === "enslave-demon" && e.statuses?.has("charmed")),
    health: demon?.system?.health?.value ?? 0
  };
}

/**
 * Before anything is paid: the plan the cast carries, or null with the refusal said in words.
 *
 * @param {Actor} caster
 * @param {Array<{sceneId?: string, tokenId?: string}>} list  the cast's targets
 * @returns {{sceneId: string, tokenId: string, name: string}|null}
 */
export function judgeConsume(caster, list = []) {
  const target = list[0] ?? null;
  const sceneId = target?.sceneId ?? canvas?.scene?.id ?? null;
  const token = tokenFor({ sceneId, tokenId: target?.tokenId });
  let refused = consumeRefusal(factsOf(caster, token, list.length));
  // The GM makes the writes: asked for now, so nothing is paid where nobody can make them (D-774).
  if (!refused && gmAbsentFor({ owned: [false], isGM: game.user.isGM, gmActive: Boolean(game.users.activeGM) })) refused = "noGM";
  if (refused) {
    ui.notifications?.warn(t(`AZEROTH.Consume.Refuse.${refused}`, { name: token?.name ?? "" }));
    return null;
  }
  return { sceneId, tokenId: token.id, name: token.name };
}

/** The GM's side: judged again, the demon destroyed, the caster given the temporary Health. */
export async function consumeQueryHandler({ casterUuid, sceneId, tokenId } = {}, { user = null } = {}) {
  const caster = await fromUuid(casterUuid);
  if (!caster || (user && !caster.testUserPermission(user, "OWNER"))) return { ok: false, reason: "command" };
  const token = tokenFor({ sceneId, tokenId });
  const facts = factsOf(caster, token, token ? 1 : 0);
  const refused = consumeRefusal(facts);
  if (refused) return { ok: false, reason: refused };
  const gain = consumeGain({ health: facts.health, tier: caster.system?.tier ?? 1 });
  const name = token.name;
  const demon = token.actor;
  const held = bondOf(demon) && resummons(bondOf(demon)) ? worldActorOf(demon) : null;
  if (held) {
    await held.update({ "system.health.value": 0 });
    await takeTokensOff(held);
  } else {
    for (const fight of game.combats ?? []) {
      const out = fight.combatants.filter(c => c.tokenId === token.id && (!c.sceneId || c.sceneId === sceneId)).map(c => c.id);
      if (out.length) await fight.deleteEmbeddedDocuments("Combatant", out);
    }
    await token.delete();
  }
  await caster.grantTemporaryHealth(gain, { source: CONSUME.spell, span: CONSUME.span });
  return { ok: true, gain, name };
}

/** The cast's side, once its Casting Test has succeeded: the card's line. */
export async function landConsume(caster, plan) {
  const done = await askGM(CONSUME_DEMON_QUERY, { casterUuid: caster.uuid, sceneId: plan.sceneId, tokenId: plan.tokenId }, consumeQueryHandler, { timeout: 20000 });
  if (done?.ok) return t("AZEROTH.Consume.CardLine", { name: done.name, n: done.gain });
  const words = t("AZEROTH.Consume.Failed", { name: plan.name });
  ui.notifications?.warn(words);
  return words;
}
