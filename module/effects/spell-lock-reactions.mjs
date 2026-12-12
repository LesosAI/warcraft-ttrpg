import { CAST_REACTORS, SPELL_LOCK, castReactorOf, castReactorRowFits, spellLockEligible, spellLockRefund } from "../rules/spell-lock.mjs";
import { restore as restoreBudget } from "../rules/initiative.mjs";
import { feetApart } from "../canvas/footprints.mjs";
// A world creature cast from the sidebar names one of its unlinked tokens (the Quench repair pass).
import { tokenSpeaksFor } from "../rules/cast-window.mjs";
import { realmRefusalFor } from "./spirit-realm.mjs";
import { endLesserInvisibility } from "./lesser-invisibility.mjs";
import { claimSpellLock, refundSpellLock, SPELL_LOCK_RECEIPTS } from "./spell-lock-state.mjs";
import { postSpellLockReaction } from "./spell-lock-feedback.mjs";

const values = collection => [...(collection?.values?.() ?? collection ?? [])];
const gmHere = () => globalThis.game?.user?.isGM === true && game.users?.activeGM?.id === game.user.id;
const point = token => JSON.stringify([token.x, token.y, token.elevation, token.width, token.height,
  token.rotation, token.disposition, token._source?.level]);
const fightStamp = actor => {
  const fight = actor.activeFight?.();
  return fight?.started ? `${fight.uuid}:${fight.round}:${fight.turn}` : null;
};

/** The active GM decides whether a candidate can see the caster, accounting
 * for walls, blindness and invisibility. A decline (including closing that
 * prompt) spends nothing. Range and scene level are measured, not overridden
 * by the prompt. Returned claims are the payment helper's confirmed receipts.
 * null means the world changed or a payment became uncertain: do not roll.
 *
 * **WHAT IT PAID AND WHY IT GAVE UP ARE TOLD TO THE LEDGER** (D-2239): `paid(claim)` is awaited the moment a
 * reactor's payment is confirmed, so a give-up after it still gives that payment back
 * (`spell-lock-window.mjs#openSpellLockWindow`), and `progress.reason` is `sceneChanged` where the scene moved
 * under a prompt (a token, a wall, the clock or the turn), which the caster is told in words. The scene is still
 * judged whole: a token anywhere on it moving refuses the cast (MY READING, D-2239: the GM's judgement of sight
 * is kept honest; the cast may be made again at once). */
export async function collectSpellLockReactions({ actor, source, cast, valid, measure = feetApart,
  chooseOption = null, spendTurnBudget = null, turnBudgetRefusal = null, reveal = endLesserInvisibility,
  post = postSpellLockReaction, paid = null, progress = null } = {}) {
  const changed = () => { if (progress && typeof progress === "object") progress.reason = "sceneChanged"; return null; };
  if (!gmHere() || typeof valid !== "function" || !valid() || cast?.phase !== "open"
    || cast.casterUuid !== actor?.uuid || fromUuidSync(actor.uuid) !== actor) return null;
  // An unplaced creature has no measured reaction targets, as with reach.
  if (!source) return [];
  const scene = game.scenes?.get(source.sceneId), casterToken = scene?.tokens?.get(source.tokenId);
  if (!scene || !tokenSpeaksFor(casterToken, actor) || !scene.levels?.get(casterToken._source?.level)) return null;
  const tokens = values(scene.tokens), tokenStates = new Map(tokens.map(token => [token, { actor: token.actor, point: point(token) }]));
  const walls = () => JSON.stringify(values(scene.walls).map(wall => wall._source));
  const originalWalls = walls(), worldTime = game.time?.worldTime, casterFight = fightStamp(actor);
  const stable = () => gmHere() && valid() && cast.phase === "open" && cast.casterUuid === actor.uuid
    && fromUuidSync(actor.uuid) === actor && game.scenes.get(scene.id) === scene
    && game.time?.worldTime === worldTime && fightStamp(actor) === casterFight && walls() === originalWalls
    && values(scene.tokens).length === tokens.length && tokens.every(token => scene.tokens.get(token.id) === token
      && token.actor === tokenStates.get(token).actor && point(token) === tokenStates.get(token).point);
  if (!Number.isSafeInteger(worldTime) || worldTime < 0 || !stable()) return null;
  if (!chooseOption || !spendTurnBudget || !turnBudgetRefusal) {
    const workflows = await import("../dice/workflows.mjs");
    chooseOption ??= workflows.chooseOption;
    spendTurnBudget ??= workflows.spendTurnBudget;
    turnBudgetRefusal ??= workflows.turnBudgetRefusal;
  }
  const claims = [], reacted = new Set();
  for (const token of tokens) {
    if (!stable()) return changed();
    const reactor = token.actor;
    if (!reactor || reactor === actor || reacted.has(reactor.uuid)) continue;
    const abilities = reactor.system?.creatureAbilities ?? [];
    // **THE REACTOR IT HOLDS** (Spell Lock, or the Felguard's Axe Toss): the first it holds exactly once, since a
    // creature has one Reaction to answer a cast with (`rules/spell-lock.mjs#CAST_REACTORS`).
    const def = CAST_REACTORS.find(r => abilities.filter(row => row.name === r.name).length === 1) ?? null;
    if (!def) continue;
    const index = abilities.findIndex(row => row.name === def.name);
    const originalFight = fightStamp(reactor);
    let reactionPaid = false, usePaid = false, visible = false;
    const eligible = ({ reviewing = false } = {}) => {
      if (!stable() || fromUuidSync(reactor.uuid) !== reactor || fightStamp(reactor) !== originalFight) return false;
      const row = reactor.system?.creatureAbilities?.[index], automation = row?.automation;
      if ((reactor.system?.creatureAbilities ?? []).filter(entry => entry.name === def.name).length !== 1
        || row?.name !== def.name || !castReactorRowFits(def, automation, { usePaid })) return false;
      if (reactor.statuses?.has("stunned") || reactor.statuses?.has("silenced")
        || realmRefusalFor(reactor, "reaction") || turnBudgetRefusal(reactor, reactionPaid ? null : "reaction")) return false;
      return spellLockEligible({ reactorUuid: reactor.uuid, casterUuid: actor.uuid, reactorType: reactor.type,
        health: reactor.system?.health?.value, casterHealth: actor.system?.health?.value,
        uses: def.uses === null ? null : (usePaid ? 1 : automation.uses.value), reactor: def, canReact: true, casting: true, visible: reviewing || visible,
        feet: measure(token, casterToken), sameScene: token.parent === scene && casterToken.parent === scene,
        sameLevel: token._source?.level === casterToken._source?.level && !!scene.levels.get(token._source?.level) });
    };
    if (!eligible({ reviewing: true })) continue;
    const choice = def.name === SPELL_LOCK.name
      ? await chooseOption({ id: `${reactor.id}-${cast.id}`, name: SPELL_LOCK.name }, [
        { key: "decline", name: "Do not react", description: "Keep the Reaction and Short Rest use." },
        { key: "react", name: "Use Spell Lock", description: "Confirm this creature can see the caster, including walls, blindness and invisibility. Spend one Reaction and one Short Rest use to impose one Bane on this Casting Test." }
      ], null, { prompt: `GM: Does ${token.name ?? reactor.name} use Spell Lock against ${casterToken.name ?? actor.name}?` })
      : await chooseOption({ id: `${reactor.id}-${cast.id}`, name: def.name }, [
        { key: "decline", name: game.i18n.localize("AZEROTH.AxeToss.Decline"), description: game.i18n.localize("AZEROTH.AxeToss.DeclineText") },
        { key: "react", name: game.i18n.localize("AZEROTH.AxeToss.React"), description: game.i18n.localize("AZEROTH.AxeToss.ReactText") }
      ], null, { prompt: game.i18n.format("AZEROTH.AxeToss.Prompt", { name: token.name ?? reactor.name, caster: casterToken.name ?? actor.name }) });
    if (!stable()) return changed();
    if (!choice || choice.key === "decline") continue;
    if (choice.key !== "react") return null;
    visible = true;
    if (!eligible()) return changed();
    const result = await claimSpellLock({ actor: reactor, cast, validate: eligible, fight: originalFight, reactor: def.name,
      payReaction: async () => {
        if (!eligible()) return false;
        const spent = await spendTurnBudget(reactor, "reaction");
        if (spent !== true) return spent;
        reactionPaid = true;
        return eligible() ? true : undefined;
      },
      payUse: async () => {
        if (!eligible()) return undefined;
        // Axe Toss costs the Reaction alone: there is no use to mark off.
        if (def.uses === null) {
          usePaid = true;
          await reveal(reactor, { event: "ability" });
          return eligible() ? true : undefined;
        }
        const rows = structuredClone(reactor.system.creatureAbilities);
        rows[index].automation.uses.value = 0;
        await reactor.update({ "system.creatureAbilities": rows });
        usePaid = true;
        if (!eligible()) return undefined;
        await reveal(reactor, { event: "ability" });
        return eligible() ? true : undefined;
      } });
    if (!result.ok) {
      const receipts = reactor.getFlag("azeroth-rpg", SPELL_LOCK_RECEIPTS);
      // An explicitly refused Reaction paid nothing. The current cast may
      // continue without it; an uncertain payment still stops the window.
      if (result.reason === "reaction" && Array.isArray(receipts)
        && receipts.some(row => row.castId === cast.id && row.stage === "cancelled" && row.reactionPaid === false)) {
        reacted.add(reactor.uuid);
        continue;
      }
      return null;
    }
    // Told to the ledger before anything else is awaited, so a give-up from here on gives it back.
    if (typeof paid === "function") await paid(result.claim);
    try {
      const message = await post({ actor: reactor, caster: actor, claim: result.claim,
        source: { sceneId: scene.id, tokenId: token.id }, target: source });
      if (!message) throw new Error("Missing reaction feedback");
    } catch {
      globalThis.ui?.notifications?.warn("Spell Lock was paid, but its chat feedback could not be confirmed. The Bane still applies.");
    }
    claims.push(result.claim); reacted.add(reactor.uuid);
  }
  return stable() ? claims : changed();
}

/**
 * **THE SPELL LOCK A REFUSED CAST TOOK, GIVEN BACK** (O-788; D-768's order): the caster's door refused the cast
 * after its reaction window had collected this claim, so the cast never happened. On the active GM's client, as
 * the payment was: the Short Rest use back on the creature's ability row, and the Reaction back through the
 * combatant's own queued undo (`AzerothCombatant#restoreAction`, the GM's alone), each only where
 * `rules/spell-lock.mjs#spellLockRefund` says so. No card is posted; the caster's door says it in words.
 *
 * @param {{claim: object, restore?: Function}} o  `restore` is the pure budget law, injected for tests
 * @returns {Promise<{ok: boolean, reason?: string, reaction?: boolean, use?: boolean}>}
 */
export async function refundSpellLockReaction({ claim, restore = restoreBudget } = {}) {
  if (!gmHere() || typeof claim?.reactorUuid !== "string") return { ok: false, reason: "invalid" };
  const reactor = fromUuidSync(claim.reactorUuid);
  if (!reactor) return { ok: false, reason: "reactor" };
  const abilities = reactor.system?.creatureAbilities ?? [];
  const def = castReactorOf(claim.reactor);
  if (!def) return { ok: false, reason: "claim" };
  const index = abilities.findIndex(row => row.name === def.name);
  // Axe Toss spent no use, so only its Reaction can come back.
  const uses = def.uses !== null && abilities.filter(row => row.name === def.name).length === 1 ? abilities[index]?.automation?.uses : null;
  const fight = reactor.activeFight?.() ?? null;
  const combatant = fight?.started ? (fight.getCombatantsByActor?.(reactor)?.[0] ?? null) : null;
  const verdict = spellLockRefund({ claim, fightThen: claim.fight ?? null, fightNow: fightStamp(reactor),
    reactionRestorable: combatant ? restore(combatant.budget, "reaction")?.ok === true : false,
    useValue: uses?.value, useMax: uses?.max });
  if (!verdict.ok) return { ok: false, reason: "claim" };
  const result = await refundSpellLock({ actor: reactor, claim, patch: { reactionRefunded: verdict.reaction, useRefunded: verdict.use },
    giveReaction: async () => !verdict.reaction || (await combatant.restoreAction("reaction"))?.ok === true,
    giveUse: async () => {
      if (!verdict.use) return true;
      const rows = structuredClone(reactor.system.creatureAbilities);
      rows[index].automation.uses.value = Math.min(uses.max, uses.value + 1);
      await reactor.update({ "system.creatureAbilities": rows });
      return reactor.system?.creatureAbilities?.[index]?.automation?.uses?.value === rows[index].automation.uses.value;
    } });
  if (!result.ok) return result;
  return result.already ? { ok: true, reaction: false, use: false } : { ok: true, reaction: verdict.reaction, use: verdict.use };
}
