/**
 * **THE GM'S EXPOSURE PROMPT** (the lead, 2026-12-05: *"on the exposure script macro, make sure it
 * prompts the players to roll so they can toggle boons or banes and class/race features that may
 * benefit them"*; the law is `rules/exposure-prompt.mjs`).
 *
 * `tools/macros/exposure-test.js` calls `game.system.azeroth.exposure.prompt` with a request and the
 * characters ticked. For each one this finds the user who answers for it (an active player who owns
 * it, else the active GM) and asks that client, through `CONFIG.queries` as every ask of another
 * client in this system is, to make the Test. The answering client opens the roll dialog (D-601:
 * the authority on the lines) with the GM's DC locked and the dialog opened whatever the skip
 * setting says, so the roller ticks their own Boons, Banes and class and race lines; the Test is
 * then `workflows.corruptionExposure` or the afflictions' `exposeRun`, unchanged, and the card posts
 * from the player's client as the sheet's own Exposure button posts it.
 *
 * Three things are decided here and nowhere else:
 *   - **The asker is judged first.** The handler runs only for a GM's request, only for a character
 *     the answering user owns (or any, for a GM), and it reads nothing in the payload without
 *     `cleanExposureRequest`, so a player cannot make another player's character roll.
 *   - **The window closes.** The GM's client waits `ASK_WINDOW_MS` for each dialog; the answering
 *     client stops accepting a Roll five seconds before, so a Test is never made after the GM was
 *     told nobody answered, and a dialog left open says so in words when it is pressed late.
 *   - **A character that accrues no such track is never asked** (a Forsaken and a Death Knight
 *     accrue no Undeath, 10 §3; `rules/undead.mjs#accruesTrack`), judged before any dialog opens.
 *
 * MY READING: the GM's own Boons and Banes in the macro are the GM's ruling, so they are added after
 * the dialog and named on the card and in the dialog's title; they are not seeded into the roller's
 * own Boon and Bane boxes, where the roller could remove them.
 */

import { AZEROTH } from "../config.mjs";
import { accruesTrack } from "../rules/undead.mjs";
import {
  ASK_WINDOW_MS, answererFor, cleanExposureRequest, deadlineFor, groupByAnswerer, rulingParts, statusOf, stillOpen, tally
} from "../rules/exposure-prompt.mjs";
import { exposeAfflictionPrompted } from "../dice/afflictions-workflows.mjs";

/** The query the GM's client sends to the user who answers for a character. */
export const EXPOSURE_PROMPT_QUERY = "azeroth-rpg.exposurePrompt";

const t = (key, data = null) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/** The keys a request may name, read off the system's own tables. */
const knownFor = () => ({
  tracks: Object.keys(AZEROTH.corruptionTracks ?? {}),
  occasions: Object.keys(AZEROTH.EXPOSURE_OCCASIONS ?? {})
});

/**
 * Whether a character accrues no point on this track (the Forsaken and a Death Knight on Undeath),
 * read as `workflows.corruptionExposure` reads it but without its notification, so the asker can
 * leave the character out before any dialog opens.
 */
function accruesNone(actor, track) {
  if (actor?.type !== "character") return false;
  const race = actor.raceItem?.system?.identifier ?? actor.raceItem?.name ?? null;
  return !accruesTrack({ track, classes: actor.system?.classKeys ?? [], race, undead: actor.system?.undead === true });
}

/** The user who answers for a character, by the pure rule over this world's users. */
function answererOf(actor) {
  const users = (game.users?.contents ?? [...(game.users ?? [])]).map(u => ({
    id: u.id, active: u.active === true, isGM: u.isGM === true, owns: actor.testUserPermission?.(u, "OWNER") === true
  }));
  return answererFor({ users, activeGmId: game.users?.activeGM?.id ?? null });
}

/**
 * The answering client's handler (`EXPOSURE_PROMPT_QUERY`): opens the roll dialog for the character
 * and answers what became of it. Exported for the Quench batch and for the GM's own client, which
 * calls it directly where it answers for the character itself.
 *
 * @param {{actorUuid: string, request: object, windowMs?: number}} data
 * @param {{user?: User}} [from]  The user who sent it.
 * @returns {Promise<{status: string, reason?: string}>}
 */
export async function exposurePromptHandler(data = {}, { user } = {}) {
  const refused = reason => ({ status: "refused", reason });
  if (user?.isGM !== true) return refused("sender");
  let actor = null;
  try { actor = data.actorUuid ? await fromUuid(data.actorUuid) : null; } catch { actor = null; }
  if (actor?.documentName !== "Actor" || actor.type !== "character") return refused("actor");
  if (!game.user.isGM && !actor.testUserPermission(game.user, "OWNER")) return refused("owner");
  const cleaned = cleanExposureRequest(data.request, knownFor());
  if (!cleaned.ok) return refused(cleaned.reason);
  const r = cleaned.value;
  if (r.kind === "corruption" && accruesNone(actor, r.track)) return { status: "none" };

  const until = deadlineFor(Date.now(), data.windowMs);
  const parts = rulingParts(r);
  const said = parts.map(p => t(p.key, { n: p.n })).join(", ");
  let state = "cancelled";

  // The workflow the dialog runs on Roll: the window checked, the GM's own Boons and Banes added
  // and named, the track's points and the occasion carried (the dialog's choice has its own
  // `occasion` and would overwrite one handed in beside it).
  const wrap = run => async args => {
    if (!stillOpen(Date.now(), until)) {
      state = "expired";
      ui.notifications?.warn(t("AZEROTH.Exposure.Expired", { name: actor.name }));
      return null;
    }
    const provenanceExtra = [...(args.provenanceExtra ?? [])];
    if (said) provenanceExtra.push({ label: "AZEROTH.Exposure.Ruling", value: null, formula: said });
    const card = await run({
      ...args,
      boons: (Number(args.boons) || 0) + r.boons,
      banes: (Number(args.banes) || 0) + r.banes,
      provenanceExtra,
      ...(r.kind === "corruption" ? { points: r.points, occasion: r.occasion } : {})
    });
    state = card ? "rolled" : "none";
    return card;
  };

  ui.notifications?.info(t("AZEROTH.Exposure.Asked", { name: actor.name, dc: r.dc }));
  const titleNote = said ? t("AZEROTH.Exposure.TitleNote", { parts: said }) : "";
  if (r.kind === "corruption") {
    const { exposeWithDialog } = await import("../applications/actions.mjs");
    await exposeWithDialog(actor, r.track, null, { dc: r.dc, alwaysPrompt: true, titleNote, wrap });
  } else {
    await exposeAfflictionPrompted({ actor, key: r.key, kind: r.kind, dc: r.dc, titleNote, wrap });
  }
  return { status: state };
}

/** One ask: here where this user answers, else the query on the user who does. */
async function askOne(row, request) {
  const payload = { actorUuid: row.uuid, request, windowMs: ASK_WINDOW_MS };
  try {
    const answer = row.answerer === game.user.id
      ? await exposurePromptHandler(payload, { user: game.user })
      : await game.users.get(row.answerer).query(EXPOSURE_PROMPT_QUERY, payload, { timeout: ASK_WINDOW_MS });
    return { status: statusOf(answer) };
  } catch {
    // A timeout or a closed client: the dialog, if it is still open, refuses a late Roll in words.
    return { status: "noAnswer" };
  }
}

/** The words for each status, literal so the lang census reads each by name. */
const STATUS_KEYS = Object.freeze({
  rolled: "AZEROTH.Exposure.Status.Rolled",
  cancelled: "AZEROTH.Exposure.Status.Cancelled",
  expired: "AZEROTH.Exposure.Status.Expired",
  none: "AZEROTH.Exposure.Status.None",
  noAnswer: "AZEROTH.Exposure.Status.NoAnswer",
  refused: "AZEROTH.Exposure.Status.Refused"
});

/**
 * The GM's door: ask every ticked character's player to make the Test.
 *
 * @param {{request: object, actors: Actor[]}} o  `request` is `{kind, track | key, dc, points,
 *   occasion, boons, banes}` as the macro read it from its form.
 * @returns {Promise<{results: Array<{name: string, status: string}>, summary: Record<string, string[]>}|null>}
 */
export async function promptExposure({ request, actors = [] } = {}) {
  if (!game.user?.isGM) {
    ui.notifications?.warn(t("AZEROTH.Exposure.GMOnly"));
    return null;
  }
  const cleaned = cleanExposureRequest(request, knownFor());
  if (!cleaned.ok) {
    ui.notifications?.warn(t("AZEROTH.Exposure.BadRequest", { reason: cleaned.reason }));
    return null;
  }
  const r = cleaned.value;
  const results = [];
  const rows = [];
  for (const actor of actors) {
    if (actor?.type !== "character") continue;
    if (r.kind === "corruption" && accruesNone(actor, r.track)) { results.push({ name: actor.name, status: "none" }); continue; }
    rows.push({ uuid: actor.uuid, name: actor.name, answerer: answererOf(actor)?.id ?? null });
  }
  const { groups, unanswered } = groupByAnswerer(rows);
  for (const row of unanswered) results.push({ name: row.name, status: "noAnswer" });
  const asked = rows.length - unanswered.length;
  if (asked) ui.notifications?.info(t("AZEROTH.Exposure.Asking", { n: asked }));

  // A user is asked one character at a time, and the users are asked together.
  await Promise.all(groups.map(async group => {
    for (const row of group.rows) results.push({ name: row.name, ...(await askOne(row, r)) });
  }));

  const summary = tally(results);
  const lines = Object.keys(STATUS_KEYS)
    .filter(status => summary[status].length)
    .map(status => t(STATUS_KEYS[status], { names: summary[status].join(", ") }));
  const allRolled = results.length > 0 && summary.rolled.length === results.length;
  const line = lines.join("; ") || t("AZEROTH.Exposure.Nobody");
  if (allRolled) ui.notifications?.info(line); else ui.notifications?.warn(line);
  return { results, summary };
}
