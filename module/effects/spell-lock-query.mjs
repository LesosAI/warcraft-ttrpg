import { openSpellLockWindow, finishSpellLockWindow, cancelSpellLockWindow, SPELL_LOCK_WINDOWS } from "./spell-lock-window.mjs";
import { collectSpellLockReactions } from "./spell-lock-reactions.mjs";
import { postSpellLockResult } from "./spell-lock-feedback.mjs";
import { VITAE_TO_ZERO_FLAG, paidItselfToZero } from "../rules/vitae.mjs";
import { SPELL_LOCK_ANSWER_MS, SPELL_LOCK_REQUEST_MS, SPELL_LOCK_REQUEST_LIFETIME_MS, tokenSpeaksFor } from "../rules/cast-window.mjs";
import { serverNow, requestOutOfDate } from "../rules/request-clock.mjs";

export const SPELL_LOCK_QUERY = "azeroth-rpg.spellLock";
const gmHere = () => globalThis.game?.user?.isGM === true && game.users?.activeGM?.id === game.user.id;
const identity = value => typeof value === "string" && value.trim().length > 0;
const refuse = reason => ({ ok: false, reason });

/** Resolve the declared Test from current documents, not a client-provided
 * name or automation object. Gate Tests belong to an enclosing operation;
 * their final card must carry the same cast marker as ordinary Tests. */
function testExists(actor, test) {
  if (test?.kind === "gate") return true;
  if (test?.kind === "spell" || test?.kind === "feature") {
    const item = identity(test.itemUuid) ? fromUuidSync(test.itemUuid) : null;
    if (item?.documentName !== "Item" || item.type !== test.kind) return false;
    return test.kind === "spell" || (item.parent === actor && item.system?.casting === true);
  }
  if (test?.kind === "ability" && ["creatureAbilities", "bossActions"].includes(test.list)
    && Number.isInteger(test.index) && test.index >= 0) return actor.system?.[test.list]?.[test.index]?.automation?.casting === true;
  return false;
}

/** A result card is completion evidence only when both the card and its
 * evaluated Casting Test record this window and its frozen Bane count.
 * An unrelated or merely declared cast cannot trigger post-cast Silence. */
function completed(actor, castId, message, user) {
  const windows = actor.getFlag("azeroth-rpg", SPELL_LOCK_WINDOWS);
  const window = Array.isArray(windows) ? windows.find(row => row.castId === castId) : null;
  if (!window || window.casterUuid !== actor.uuid || window.requesterId !== user.id
    || !Number.isInteger(window.banes) || window.banes < 0) return false;
  if (message?.documentName !== "ChatMessage" || fromUuidSync(message.uuid) !== message
    || !message.author || !(message.author.id === user.id || message.author.isGM
      || (user.isGM && actor.testUserPermission(message.author, "OWNER")))) return false;
  const flags = message.flags?.["azeroth-rpg"];
  if (flags?.spellLockCaster !== actor.uuid || !Array.isArray(flags.spellLockCasts)
    || flags.spellLockCasts.filter(id => id === castId).length !== 1) return false;
  const matching = [...(message.rolls ?? [])].filter(roll => roll.options?.spellLock?.castId === castId);
  if (matching.length !== 1) return false;
  const roll = matching[0];
  return roll.options?.azeroth === true && roll.options.kind === "casting"
    && roll.options.spellLock.banes === window.banes && Number.isFinite(roll.options.banes)
    && roll.options.banes >= window.banes && Number.isFinite(roll.total)
    && typeof roll.outcome?.success === "boolean";
}

export async function spellLockQueryHandler(data = {}, { user } = {}) {
  const { phase, actorUuid, castId, issuedAt, source = null, test, messageUuid } = data;
  if (!gmHere() || !identity(user?.id) || !identity(actorUuid) || !/^[A-Za-z0-9]{16}$/.test(castId ?? "")
    || requestOutOfDate(issuedAt, serverNow(), SPELL_LOCK_REQUEST_LIFETIME_MS)
    || !["open", "finish", "cancel"].includes(phase)) return refuse("request");
  const actor = await fromUuid(actorUuid);
  const owner = () => gmHere() && actor?.documentName === "Actor" && fromUuidSync(actorUuid) === actor
    && actor.testUserPermission(user, "OWNER");
  if (!owner()) return refuse("owner");
  if (phase === "open") {
    // **A COMPENDIUM SPELL IS LOADED BEFORE IT IS JUDGED** (the playtest fix): a creature's Spells line casts the
    // pack's own document, and this client may hold only the pack's index, where `fromUuidSync` finds no Item
    // and the cast was refused. One await loads it into the pack's collection; `testExists` reads it there.
    if (identity(test?.itemUuid)) { try { await fromUuid(test.itemUuid); } catch { /* judged below */ } }
    const origin = source ? game.scenes?.get(source.sceneId)?.tokens?.get(source.tokenId) : null;
    // A caster at 0 Health casts nothing, except the one cast whose own Vitae payment took it there (02 §7: *The
    // spell or feature you paid for still takes effect*; D-1296): the payment is made before the Test. The
    // licence is read ONCE, here as the window opens, on the server's clock, and the mark is spent in the same
    // step (the review's S2): it licenses this cast alone, and a slow reaction window never outlives it.
    const licensed = paidItselfToZero({ health: actor.system?.health?.value ?? 0, at: actor.getFlag?.("azeroth-rpg", VITAE_TO_ZERO_FLAG), now: Number(game.time?.serverTime) || Date.now() });
    const standing = () => actor.system?.health?.value > 0 || licensed;
    const valid = () => owner() && standing() && testExists(actor, test)
      && (!source || (tokenSpeaksFor(origin, actor) && game.scenes?.get(source.sceneId)?.tokens?.get(source.tokenId) === origin));
    if (!valid()) return refuse("testOrSource");
    if (licensed) await actor.unsetFlag("azeroth-rpg", VITAE_TO_ZERO_FLAG);
    // A request from another client stops waiting at the query's timeout, so its window must be answered inside it
    // (D-2239); the GM's own cast is answered in-process and waits as long as the GM does.
    return openSpellLockWindow({ actor, castId, requesterId: user.id, validate: valid,
      answerWithinMs: user.id === game.user.id ? null : SPELL_LOCK_ANSWER_MS,
      collect: args => collectSpellLockReactions({ ...args, actor, source }) });
  }
  // **A CAST REFUSED AFTER ITS WINDOW OPENED** (O-788): the window's owner asks it closed, and every reactor it
  // collected is given back what it spent. The ledger judges the row: the requester's own, still `ready`.
  if (phase === "cancel") return cancelSpellLockWindow({ actor, castId, requesterId: user.id, validate: owner });
  const message = identity(messageUuid) ? await fromUuid(messageUuid) : null;
  const valid = () => owner() && completed(actor, castId, message, user);
  if (!valid()) return refuse("completion");
  const result = await finishSpellLockWindow({ actor, castId, requesterId: user.id, validate: valid });
  if (result.ok && result.aftermath?.some(row => !row.none)) {
    try {
      if (!await postSpellLockResult({ actor, castId })) throw new Error("Missing result feedback");
    } catch {
      globalThis.ui?.notifications?.warn("Spell Lock resolved, but its result message could not be confirmed. Its effects are unchanged.");
    }
  }
  return result;
}

/** Every refusal is written to the console with its reason, so the next report of one says which it was. */
async function request(data) {
  const result = await send(data);
  if (result?.ok !== true) console.warn(`azeroth-rpg | Spell Lock ${data.phase} refused: ${result?.reason ?? "no answer"}`);
  return result;
}

async function send(data) {
  try {
    if (gmHere()) return await spellLockQueryHandler(data, { user: game.user });
    const gm = game.users?.activeGM;
    if (!gm) return refuse("noGM");
    return await gm.query(SPELL_LOCK_QUERY, data, { timeout: SPELL_LOCK_REQUEST_MS }) ?? refuse("requestUncertain");
  } catch { return refuse("requestUncertain"); }
}

/** The caller must await ok before building the roll and stamp the returned
 * castId/banes on roll.options.spellLock. Failure is not permission to roll. */
export async function requestSpellLockWindow({ actor, source = null, test } = {}) {
  return request({ phase: "open", actorUuid: actor?.uuid, castId: foundry.utils.randomID(), issuedAt: serverNow(), source, test });
}

/** The enclosing workflow adds spellLockCaster and spellLockCasts to its
 * completed result card, then calls this once for each captured Test. */
export async function completeSpellLockWindow({ actor, castId, message } = {}) {
  return request({ phase: "finish", actorUuid: actor?.uuid, castId, issuedAt: serverNow(), messageUuid: message?.uuid });
}

/** **A WINDOW WHOSE CAST WAS REFUSED, CLOSED** (O-788): called by the door that opened it, once, for a cast it
 * refused before the Casting Test was built. Answers `{ok, refunded}`; the door says it in words. */
export async function releaseSpellLockWindow({ actor, castId } = {}) {
  return request({ phase: "cancel", actorUuid: actor?.uuid, castId, issuedAt: serverNow() });
}
