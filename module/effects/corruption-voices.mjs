/**
 * **CORRUPTION VOICES** (D-2541): the clock and the speech. The law is `rules/corruption-voices.mjs`;
 * the lines are the `corruption-voices` RollTable pack, built from `docs/design/CORRUPTION-VOICES.md`.
 *
 * Two doors say a line, and both speak through `say`:
 * - **The clock** (`voiceTick`), every `TICK_MS` on the ACTIVE GM's client: while the game is not
 *   paused, with a scene active and the frequency setting on, a slice of unpaused time is a chance
 *   that one corrupted character on the active scene speaks. One line at most a tick, and none within
 *   `QUIET_GAP_MS` of the last. MY READING: the chance is the party's, not each character's, so a
 *   larger corrupted party does not speak more often.
 * - **A finished rest** (`speakAfterRest`), called last by `AzerothActor#shortRest` and `#longRest`.
 *   The pack is GM-only, so a player's client asks the active GM through `VOICE_QUERY`; with no GM
 *   online nothing is said and nothing is shown, since this is flavour.
 *
 * The line is a public in-character message from the character's token with core's speech bubble:
 * `ChatMessage.create(..., {chatBubble: true})` makes `ChatMessage#_onCreate` call
 * `game.messages.sayBubble` on every client (verified at 14.367). `RollTable#roll`, never `draw`,
 * because `draw` posts the table's own card.
 */

import { heldFel } from "../rules/hatred.mjs";
import {
  QUIET_GAP_MS, TICK_MS, VOICE_KIND, VOICE_PACK,
  mayVoice, meanWaitFor, pickOne, quietHolds, restVoiceDue, speaksNow, voiceKey, voicesFor
} from "../rules/corruption-voices.mjs";
import { corruptionVoicesFrequency, corruptionVoicesAtRest } from "../settings.mjs";

const NS = "azeroth-rpg";

/** The query a player's rest asks the active GM through. */
export const VOICE_QUERY = "azeroth-rpg.corruptionVoice";

/** What the clock remembers between ticks, on this client. */
const state = { lastAt: null, lastTick: null, interval: null, busy: false };

/**
 * The three tracks as the voices read them: Fel through `heldFel`, the Fel the character really holds
 * (`hatred.test.mjs` keeps every read of the track in `hatred.mjs`), and Void and Undeath as stored.
 * Never `felFor`: Embrace the Pain's +5 reaches the Demon Hunter's cap, Fel Lash and Spectral Sight
 * alone (`demon-hunter-fixes.test.mjs`), and never `featureFel`, whose I Have Prepared is a feature's
 * reading and not the corruption the character carries.
 */
export function corruptionOf(actor) {
  const stored = actor?.system?.corruption ?? {};
  return { fel: heldFel(actor), void: stored.void, undeath: stored.undeath };
}

/** The character's token on a scene, or null. A linked token first. */
export function tokenFor(actor, scene) {
  if (!actor || !scene?.tokens) return null;
  const tokens = scene.tokens.filter(t => t.actorId === actor.id);
  return tokens.find(t => t.actorLink) ?? tokens[0] ?? null;
}

/** The facts `mayVoice` judges, for one actor and its token. */
function factsOf(actor, tokenDoc) {
  return {
    type: actor?.type,
    hasPlayerOwner: actor?.hasPlayerOwner === true,
    hidden: tokenDoc?.hidden === true,
    health: actor?.system?.health?.value ?? null,
    voices: voicesFor(corruptionOf(actor))
  };
}

/** The table for a track and threshold, read from the pack each time so a GM's edit is heard. */
export async function voiceTable(track, threshold) {
  const pack = game.packs?.get(VOICE_PACK);
  if (!pack) return null;
  const docs = await pack.getDocuments();
  const key = voiceKey(track, threshold);
  return docs.find(d => {
    const v = d.getFlag?.(NS, "voice") ?? d.flags?.[NS]?.voice;
    return v && voiceKey(v.track, v.threshold) === key;
  }) ?? null;
}

/**
 * Roll the table for one voice and say the line from the token (with a bubble) or, where the
 * character has no token on the active scene, as the actor with no bubble (MY READING).
 *
 * @returns {Promise<ChatMessage|null>}
 */
export async function say(actor, tokenDoc, voice) {
  if (!actor || !voice) return null;
  const table = await voiceTable(voice.track, voice.threshold);
  if (!table) {
    console.warn(`azeroth-rpg | no corruption voice table for ${voiceKey(voice.track, voice.threshold)}`);
    return null;
  }
  const { results } = await table.roll();
  const result = results?.[0];
  const text = String(result?.description || result?.name || "").trim();
  if (!text) return null;
  const speaker = tokenDoc
    ? ChatMessage.getSpeaker({ token: tokenDoc, actor })
    : ChatMessage.getSpeaker({ actor });
  const message = await ChatMessage.create({
    speaker,
    style: CONST.CHAT_MESSAGE_STYLES.IC,
    content: text,
    flags: { [NS]: { kind: VOICE_KIND, track: voice.track, threshold: voice.threshold } }
  }, { chatBubble: Boolean(tokenDoc) });
  state.lastAt = Date.now();
  return message ?? null;
}

/**
 * One look of the clock. Returns `{said}` with the message, or `{skip}` naming why nothing was said.
 * `force` skips the chance alone (a test's door), never the pause, the setting or the gap.
 *
 * @param {{random?: () => number, now?: number, force?: boolean, scene?: Scene}} [o]
 */
export async function voiceTick({ random = Math.random, now = Date.now(), force = false, scene } = {}) {
  const last = state.lastTick ?? now;
  state.lastTick = now;
  if (game.users?.activeGM?.isSelf !== true) return { skip: "notActiveGM" };
  if (game.paused) return { skip: "paused" };
  const meanMs = meanWaitFor(corruptionVoicesFrequency());
  if (!meanMs) return { skip: "off" };
  const where = scene ?? game.scenes?.active ?? null;
  if (!where) return { skip: "noScene" };
  if (quietHolds({ lastAt: state.lastAt, now, gapMs: QUIET_GAP_MS })) return { skip: "quiet" };
  if (state.busy) return { skip: "busy" };
  // Only the unpaused slice since the last look counts, and never more than two ticks of it, so a
  // client that slept does not bank an hour of chance.
  const elapsedMs = Math.min(Math.max(0, now - last), TICK_MS * 2);
  if (!force && !speaksNow({ elapsedMs, meanMs, random })) return { skip: "chance" };

  const speakers = [];
  for (const tokenDoc of where.tokens) {
    const actor = tokenDoc.actor;
    if (!actor) continue;
    const facts = factsOf(actor, tokenDoc);
    if (mayVoice({ ...facts, timer: true })) speakers.push({ actor, tokenDoc, voices: facts.voices });
  }
  const who = pickOne(speakers, random);
  if (!who) return { skip: "nobody" };
  state.busy = true;
  try {
    const said = await say(who.actor, who.tokenDoc, pickOne(who.voices, random));
    return said ? { said } : { skip: "noLine" };
  } finally {
    state.busy = false;
  }
}

/**
 * Say a rest's line here, on a GM's client. Judged again: a character with a player owner, crossed
 * on a track, its token on the active scene not hidden.
 *
 * @returns {Promise<{said: string|null, skip?: string}>}  `said` is the message's id
 */
export async function speakHere(actor, { random = Math.random } = {}) {
  if (!corruptionVoicesAtRest()) return { said: null, skip: "off" };
  const tokenDoc = tokenFor(actor, game.scenes?.active ?? null);
  const facts = factsOf(actor, tokenDoc);
  if (!restVoiceDue({ enabled: true, ...facts })) return { said: null, skip: "notDue" };
  const message = await say(actor, tokenDoc, pickOne(facts.voices, random));
  return { said: message?.id ?? null };
}

/** The GM-side handler for a player's rest: the asker must own the character. */
export async function voiceQueryHandler({ actorUuid } = {}, { user = null } = {}) {
  const actor = actorUuid ? await fromUuid(actorUuid) : null;
  if (!actor || actor.documentName !== "Actor") return { said: null, skip: "gone" };
  if (user && !actor.testUserPermission(user, "OWNER")) return { said: null, skip: "notYours" };
  return speakHere(actor);
}

/**
 * **A FINISHED REST IS FOLLOWED BY A LINE** (the lead: *"I think we should have one of these spoken
 * after a player takes a short or long rest"*). Called last by both rests and never awaited there; it
 * never throws, and a failure is a console warning, because a voice must never fail a rest.
 */
export async function speakAfterRest(actor) {
  try {
    if (actor?.type !== "character" || !corruptionVoicesAtRest()) return { said: null, skip: "off" };
    if (game.user?.isGM === true) return await speakHere(actor);
    const gm = game.users?.activeGM ?? null;
    if (!gm) return { said: null, skip: "noGM" };
    return await gm.query(VOICE_QUERY, { actorUuid: actor.uuid }, { timeout: 15000 });
  } catch (error) {
    console.warn("azeroth-rpg | corruption voice after a rest", error);
    return { said: null, skip: "failed" };
  }
}

/** The clock's memory, for a test: clear it, or read it. */
export function voiceClockState({ reset = false } = {}) {
  if (reset) {
    state.lastAt = null;
    state.lastTick = null;
    state.busy = false;
  }
  return { lastAt: state.lastAt, lastTick: state.lastTick };
}

/** Start the clock at `ready`. Every client runs it; only the active GM's tick does anything. */
export function registerCorruptionVoices() {
  Hooks.once("ready", () => {
    if (state.interval) return;
    state.interval = setInterval(() => {
      voiceTick().catch(error => console.warn("azeroth-rpg | corruption voice", error));
    }, TICK_MS);
  });
}
