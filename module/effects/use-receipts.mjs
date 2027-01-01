/** The one writer of a use's record (`rules/use-receipts.mjs` is the law; 0.21.3). */
import { SUPERSEDED, receiptOpen, receiptPaid, receiptRunning, refusalKey, sameRecord } from "../rules/use-receipts.mjs";

const NS = "azeroth-rpg";

/**
 * Write a flag WHOLE. Core's `setFlag` MERGES an object into the one stored, so a record kept any field the last one
 * had and this one lacked, never matched what was written, and stood open for good: the fault behind *This consumable
 * use is unresolved*.
 *
 * @param {ClientDocument} doc
 * @param {string} key      the flag, under this system's scope
 * @param {*} value         the whole record
 * @param {object} [options]  the update operation's own options
 */
export async function writeRecord(doc, key, value, options = undefined) {
  const whole = value && typeof value === "object" && !Array.isArray(value)
    ? foundry.data.operators.ForcedReplacement.create(structuredClone(value)) : value;
  return doc.update({ [`flags.${NS}.${key}`]: whole }, options);
}

/** Whether a document's record now says what was written. */
export const holdsRecord = (doc, key, value) => sameRecord(doc.getFlag(NS, key), value);

/** The name of the thing an open record was about, for the GM's line. */
function thingOf(actor, receipt, fallback) {
  const byUuid = uuid => { try { return uuid ? fromUuidSync(uuid)?.name : null; } catch { return null; } };
  return receipt.itemName ?? byUuid(receipt.itemUuid) ?? actor.items?.get?.(receipt.itemId)?.name ?? fallback
    ?? game.i18n.localize("AZEROTH.Use.Superseded.Thing");
}

/** One whisper to the GMs: who, which thing, and what was paid. The GM settles anything left over by hand. */
export async function tellGM(actor, receipt, fallback) {
  const html = foundry.utils.escapeHTML ?? (s => s);
  const paid = { action: "Action", dose: "Dose", unknown: "Unknown" }[receiptPaid(receipt)];
  const gms = [...(game.users ?? [])].filter(u => u.isGM).map(u => u.id);
  await ChatMessage.create({ whisper: gms, speaker: { alias: actor.name },
    content: `<p>${game.i18n.format("AZEROTH.Use.Superseded.Line", { actor: html(actor.name ?? ""), item: html(thingOf(actor, receipt, fallback)) })}
      ${game.i18n.localize(`AZEROTH.Use.Superseded.${paid}`)}</p>`, flags: { [NS]: { kind: "useSuperseded" } } });
}

/**
 * **CLEAR THE WAY FOR THE NEXT USE.** Asked on the GM's client by every item door, under that door's own lock, where
 * the door once refused an open record.
 *
 * @param {Actor} actor
 * @param {string} key   the record's flag
 * @param {{user?: User, name?: string, stageKey?: string}} [o]
 * @returns {Promise<{ok: true, superseded?: object} | {ok: false, reason: "running"}>}
 */
export async function clearReceipt(actor, key, { user = null, name = null, stageKey = "stage" } = {}) {
  const prior = actor.getFlag(NS, key);
  if (!receiptOpen(prior)) return { ok: true };
  if (receiptRunning(prior, { userId: user?.id ?? null, isActive: id => game.users?.get?.(id)?.active === true }))
    return { ok: false, reason: "running" };
  await writeRecord(actor, key, { ...prior, [stageKey]: SUPERSEDED, holdStage: prior.holdStage ?? prior[stageKey] ?? null });
  try { await tellGM(actor, prior, name); } catch (error) { console.warn(`${NS} | the GM was not told of a closed use`, error); }
  return { ok: true, superseded: prior };
}

/** Say why a use did not go ahead: the real reason where it is known, the door's own words where it is not. */
export function warnUse(result, fallback) {
  const key = refusalKey(result);
  const words = key ? game.i18n.localize(key) : fallback;
  if (words) ui.notifications?.warn(words);
}

/** Ask the active GM, answering `noGM` or `noAnswer` where nobody can or nobody does. Never throws. */
export async function askGM(query, data, handler, { timeout = 180000 } = {}) {
  const gm = game.users?.activeGM;
  if (!gm) return { ok: false, reason: "noGM" };
  try {
    return (gm.id === game.user.id ? await handler(data, { user: game.user }) : await gm.query(query, data, { timeout })) ?? { ok: false };
  } catch (error) {
    console.warn(`${NS} | a use got no answer from the GM`, error);
    return { ok: false, pending: true, reason: "noAnswer" };
  }
}
