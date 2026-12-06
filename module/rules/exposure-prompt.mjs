/**
 * **THE GM'S EXPOSURE PROMPT** (the lead, 2026-12-05: *"on the exposure script macro, make sure it
 * prompts the players to roll so they can toggle boons or banes and class/race features that may
 * benefit them"*).
 *
 * The macro `tools/macros/exposure-test.js` used to roll every ticked character from the GM's
 * client with no dialog, so no player could tick a Boon, a Bane or a class or race line. It now asks
 * each character's player instead: the roll dialog (D-601, the authority on the lines) opens on the
 * answering client with the GM's DC locked, and the player's own choices make the Test. This module
 * is the law behind that and has no Foundry imports: what a request may hold, who answers for a
 * character, how the asks are grouped, and what the GM is told afterwards.
 *
 * The Test itself is `workflows.corruptionExposure` (corruption) and `exposeRun` (disease and
 * poison), unchanged; only the dialog in front of them is new.
 */

/** The three kinds of exposure the macro offers. */
export const EXPOSURE_KINDS = Object.freeze(["corruption", "disease", "poison"]);

/** The highest DC a request may name; 05 §3's ladder ends far below it. */
export const DC_MAX = 99;

/** The most Boons or Banes the GM may add to one Test. */
export const RULING_MAX = 10;

/** The most points one failure may add: a track runs 0 to 20 (10 §3). */
export const POINTS_MAX = 20;

/**
 * How long the GM's client waits on one player's dialog, in milliseconds. The answering client
 * stops accepting a Roll five seconds before this ends (`ANSWER_SLACK_MS`), so a Test is never made
 * after the GM has been told nobody answered.
 */
export const ASK_WINDOW_MS = 300000;
export const ANSWER_SLACK_MS = 5000;

const whole = (value, fallback = 0) => {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) ? n : fallback;
};

/**
 * A request as the answering client reads it. The payload crossed the wire, so nothing in it is
 * trusted: the kind, the track, the entry, the DC, the points, the occasion and the GM's Boons and
 * Banes are each checked here, and a refusal names its reason.
 *
 * @param {object} raw
 * @param {{tracks?: string[], occasions?: string[]}} [known]  The track keys and occasion keys the
 *   system holds (the config's corruption tracks and exposure occasions).
 * @returns {{ok: true, value: object} | {ok: false, reason: string}}
 */
export function cleanExposureRequest(raw, { tracks = [], occasions = [] } = {}) {
  if (!raw || typeof raw !== "object") return { ok: false, reason: "shape" };
  if (!EXPOSURE_KINDS.includes(raw.kind)) return { ok: false, reason: "kind" };
  const dc = whole(raw.dc, NaN);
  if (!Number.isFinite(dc) || dc < 1 || dc > DC_MAX) return { ok: false, reason: "dc" };
  const boons = Math.min(RULING_MAX, Math.max(0, whole(raw.boons)));
  const banes = Math.min(RULING_MAX, Math.max(0, whole(raw.banes)));
  if (raw.kind === "corruption") {
    if (typeof raw.track !== "string" || !tracks.includes(raw.track)) return { ok: false, reason: "track" };
    const occasion = typeof raw.occasion === "string" && occasions.includes(raw.occasion) ? raw.occasion : null;
    return {
      ok: true,
      value: {
        kind: "corruption", track: raw.track, dc, boons, banes, occasion,
        points: Math.min(POINTS_MAX, Math.max(1, whole(raw.points, 1)))
      }
    };
  }
  if (typeof raw.key !== "string" || !raw.key || raw.key.length > 80) return { ok: false, reason: "entry" };
  return { ok: true, value: { kind: raw.kind, key: raw.key, dc, boons, banes } };
}

/**
 * The user who answers for a character: an active player who owns it, else the active GM, else
 * nobody (`effects/blow-doors.mjs#answererOf` is the same reading over live users). A player's
 * client is the one that matters here, because the roll dialog lists the roller's own lines.
 *
 * @param {{users: Array<{id: string, active: boolean, isGM: boolean, owns: boolean}>, activeGmId: string|null}} facts
 * @returns {{id: string, isGM: boolean}|null}
 */
export function answererFor({ users = [], activeGmId = null } = {}) {
  const players = users
    .filter(u => u.active && !u.isGM && u.owns)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  if (players.length) return { id: players[0].id, isGM: false };
  return activeGmId ? { id: activeGmId, isGM: true } : null;
}

/**
 * The asks, grouped by who answers: one group a user, the rows of a group in name order. A user is
 * asked one character at a time (one dialog open at once on a client) and the groups are asked
 * together, so a table of five players has five dialogs open at once.
 *
 * @param {Array<{uuid: string, name: string, answerer: string|null}>} rows
 * @returns {{groups: Array<{answerer: string, rows: Array}>, unanswered: Array}}
 */
export function groupByAnswerer(rows = []) {
  const byName = (a, b) => String(a.name).localeCompare(String(b.name));
  const groups = new Map();
  const unanswered = [];
  for (const row of [...rows].sort(byName)) {
    if (!row.answerer) { unanswered.push(row); continue; }
    if (!groups.has(row.answerer)) groups.set(row.answerer, []);
    groups.get(row.answerer).push(row);
  }
  return {
    groups: [...groups.entries()].map(([answerer, list]) => ({ answerer, rows: list })),
    unanswered
  };
}

/** What one ask can come to. */
export const STATUSES = Object.freeze(["rolled", "cancelled", "expired", "none", "noAnswer", "refused"]);

/**
 * What the answering client's handler returned, as one of `STATUSES`. A missing or unreadable
 * answer is `noAnswer`, so the GM is told nobody answered rather than that nothing happened.
 *
 * @param {*} answer
 * @returns {string}
 */
export function statusOf(answer) {
  const status = answer?.status;
  return STATUSES.includes(status) ? status : "noAnswer";
}

/**
 * The GM's one-line account of a prompt, as counts by status with the names behind each.
 *
 * @param {Array<{name: string, status: string, by?: string|null}>} results  `by` names the user who
 *   rolled where it was not the character's own player (an offline owner, so the GM).
 * @returns {Record<string, string[]>}
 */
export function tally(results = []) {
  const out = Object.fromEntries(STATUSES.map(s => [s, []]));
  for (const r of results) out[STATUSES.includes(r.status) ? r.status : "noAnswer"].push(r.name);
  return out;
}

/**
 * Whether an answering client still accepts a Roll: before the asker's window closes.
 *
 * @param {number} now
 * @param {number} until  The deadline the handler set when it opened the dialog.
 */
export function stillOpen(now, until) {
  return Number.isFinite(now) && Number.isFinite(until) && now <= until;
}

/** The deadline the handler sets: the asker's window less the slack, never under ten seconds. */
export function deadlineFor(now, windowMs = ASK_WINDOW_MS) {
  const window = Math.min(ASK_WINDOW_MS, Math.max(0, whole(windowMs, ASK_WINDOW_MS)));
  return now + Math.max(10000, window - ANSWER_SLACK_MS);
}

/**
 * The Boons and Banes the GM added, as the words the card's provenance row carries, or null where
 * the GM added none. The words are keys; the caller localises them.
 *
 * @param {{boons: number, banes: number}} ruling
 * @returns {Array<{key: string, n: number}>}
 */
export function rulingParts({ boons = 0, banes = 0 } = {}) {
  const out = [];
  if (boons > 0) out.push({ key: "AZEROTH.Exposure.RulingBoons", n: boons });
  if (banes > 0) out.push({ key: "AZEROTH.Exposure.RulingBanes", n: banes });
  return out;
}
