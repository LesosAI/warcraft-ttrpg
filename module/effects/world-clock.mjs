/**
 * **THE ONE DOOR THAT MOVES THE WORLD'S CLOCK** (D-2241; the lead: *"a short rest should be an
 * hour, long rest is 8 hours. Spell effects, totems, etc that last an amount of time have to be
 * manually dropped currently. I'd also like a macro script that I can manually add or subtract
 * time"*).
 *
 * Every span the system lays on the clock - a spell's minute, hour or day, a totem's minute, a
 * poison's hourly tick, a disease's onset - already ends when `game.time` passes it, through
 * core's own effect registry and `affliction-clock.mjs`. What never moved the clock was the table:
 * a rest took no time, so nothing laid out of a fight ever ran out. Two things move it now:
 *
 * - **A rest.** 05 SS16: a Short Rest is 1 hour, a Long Rest 8 (`rules/world-time.mjs`). A
 *   character's rest asks the GM's client, because only a GM may write the world's time; a
 *   party's rest is one rest, so a second character resting inside the first one's window moves
 *   nothing (`restCovered`). The GM's `Rests move the world's clock` setting turns it off.
 * - **The GM's macro** (`tools/macros/advance-time.js`), through `advanceClock`: add or subtract
 *   any span for travel, a conversation, a night's wait. Winding the clock BACK moves it and
 *   nothing else: an effect that already ended is not laid again, and a poison's hourly tick
 *   counts from its own next due time, so none of them fires twice.
 *
 * Every write runs through ONE queue, so two rests pressed in the same second cannot both read
 * the clock as it was and each add an hour.
 */

import { writeQueue } from "../rules/write-queue.mjs";
import {
  MAX_SPAN_SECONDS, cleanRestWindow, joinRestWindow, openRestWindow, restCovered, restSeconds, spanParts
} from "../rules/world-time.mjs";
import { REST_WINDOW_SETTING, restClockEnabled } from "../settings.mjs";

/** The player's client asks the GM's to move the clock for a rest. */
export const REST_CLOCK_QUERY = "azeroth-rpg.restClock";

export const TIME_CARD_TEMPLATE = "systems/azeroth-rpg/templates/chat/time-card.hbs";

const NS = "azeroth-rpg";

/** One queue for the clock: a read-then-advance that another may be making at the same moment. */
const queue = writeQueue();

const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/**
 * A span in words, from the unit strings in the language file: `2 h 30 min`, `1 d 4 h`, `0 s`.
 * The sign is the caller's (a card says *Time passes* or *turns back*), so this is the size alone.
 *
 * @param {number} seconds
 * @returns {string}
 */
export function spanWords(seconds) {
  const p = spanParts(seconds);
  const out = [];
  if (p.days) out.push(t("AZEROTH.Time.Unit.Day", { n: p.days }));
  if (p.hours) out.push(t("AZEROTH.Time.Unit.Hour", { n: p.hours }));
  if (p.minutes) out.push(t("AZEROTH.Time.Unit.Minute", { n: p.minutes }));
  if (p.seconds || !out.length) out.push(t("AZEROTH.Time.Unit.Second", { n: p.seconds }));
  return out.join(" ");
}

/** The world's clock now, as the calendar prints it; empty where the calendar cannot say. */
function nowWords() {
  try {
    return String(game.time?.calendar?.format?.(game.time.worldTime, "timestamp") ?? "");
  } catch {
    return "";
  }
}

/**
 * The public card for time the GM moved by hand: how much, and what it is now. A rest says its own
 * hour on the rest card and posts none of these.
 */
async function postTimeCard({ seconds, note = "" }) {
  const rewound = seconds < 0;
  const { renderTemplate } = foundry.applications.handlebars;
  const content = await renderTemplate(TIME_CARD_TEMPLATE, {
    title: t(rewound ? "AZEROTH.Time.Card.Rewound" : "AZEROTH.Time.Card.Passes"),
    note: String(note ?? "").trim(),
    elapsed: `${rewound ? "−" : "+"}${spanWords(seconds)}`,
    now: nowWords(),
    rewound
  });
  return ChatMessage.create({ speaker: { alias: t("AZEROTH.Time.Card.Speaker") }, content, flags: { [NS]: { kind: "time" } } });
}

/**
 * **MOVE THE CLOCK BY A SPAN, EITHER WAY** (a GM's only: core refuses a world-setting write from
 * anyone else, and the macro is the one caller). Read the clock, advance it, say so at the table.
 *
 * @param {{seconds: number, note?: string, announce?: boolean}} o  `seconds` signed, whole, not 0
 * @returns {Promise<{before: number, after: number, seconds: number}>}
 */
export async function advanceClock({ seconds, note = "", announce = true } = {}) {
  if (game.user?.isGM !== true) throw new Error(t("AZEROTH.Time.GmOnly"));
  const delta = Math.trunc(Number(seconds));
  if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > MAX_SPAN_SECONDS) throw new Error(t("AZEROTH.Time.BadSpan"));
  return queue.run("clock", async () => {
    const before = game.time.worldTime;
    const after = await game.time.advance(delta);
    if (announce) await postTimeCard({ seconds: delta, note });
    return { before, after, seconds: delta };
  });
}

/**
 * The GM's side of a rest: judge the window, then move the clock or let the rest join one. Runs
 * inside the queue, on a GM's client. Never throws for a rest that moves nothing.
 *
 * @param {Actor} actor
 * @param {string} kind  "short" | "long"
 * @returns {Promise<{seconds: number, covered: boolean}>}  `seconds` is what THIS rest moved
 */
async function restHere(actor, kind) {
  const seconds = restSeconds(kind);
  if (seconds === null) throw new Error(t("AZEROTH.Time.BadRest"));
  const now = game.time.worldTime;
  const stored = game.settings.get(NS, REST_WINDOW_SETTING);
  if (restCovered(stored, { kind, actorId: actor.id, now })) {
    await game.settings.set(NS, REST_WINDOW_SETTING, joinRestWindow(stored, actor.id));
    return { seconds: 0, covered: true, after: game.time.worldTime };
  }
  // The clock first and the window after: a window written for a clock that never moved would cover
  // the next character's rest and lose the hour, where a window lost after the move costs a second hour.
  await game.time.advance(seconds);
  await game.settings.set(NS, REST_WINDOW_SETTING, openRestWindow({ kind, actorId: actor.id, now }));
  // The time the rest ENDED at, for what starts then (an Epic provision's rider, D-2551).
  return { seconds, covered: false, after: game.time.worldTime };
}

/**
 * The GM-side handler for a player's rest. The actor must be one the asking user owns and a
 * character: a creature's rest moves no clock.
 */
export async function restClockHandler({ actorUuid, kind } = {}, { user = null } = {}) {
  const actor = actorUuid ? await fromUuid(actorUuid) : null;
  if (!actor || actor.documentName !== "Actor") throw new Error(t("AZEROTH.Card.TargetGone"));
  if (user && !actor.testUserPermission(user, "OWNER")) throw new Error(t("AZEROTH.Reaction.Refuse.NotYours", { name: actor.name }));
  if (actor.type !== "character" || !restClockEnabled()) return { seconds: 0, covered: false };
  return queue.run("clock", () => restHere(actor, kind));
}

/**
 * **A CHARACTER'S REST PASSES ITS TIME** (05 SS16). Called by the actor's `shortRest` and `longRest`
 * after everything the rest recovers is written and before its card, so a span that ends with the
 * hour ends after the rest has done its work. **It never fails a rest**: a client with no GM online,
 * or a query that fails, says so in words and the rest stands with the clock where it was.
 *
 * @param {Actor} actor
 * @param {"short"|"long"} kind
 * @returns {Promise<{seconds: number, covered?: boolean, after?: number|null, noGM?: boolean, failed?: boolean}>}
 *   `after` is the world's time the rest ended at, where the clock was asked
 */
export async function passRestTime(actor, kind) {
  try {
    if (actor?.type !== "character" || !restClockEnabled()) return { seconds: 0 };
    if (game.user?.isGM === true) return await queue.run("clock", () => restHere(actor, kind));
    const gm = game.users?.activeGM ?? null;
    if (!gm) {
      ui.notifications?.warn(t("AZEROTH.Time.NoGM"));
      return { seconds: 0, noGM: true };
    }
    const done = await gm.query(REST_CLOCK_QUERY, { actorUuid: actor.uuid, kind }, { timeout: 15000 });
    // `after` is the GM's clock once the rest ended, so a span laid on this client starts there even where the
    // clock's own write has not reached it yet (D-2551).
    const after = Number(done?.after);
    return { seconds: Number(done?.seconds) || 0, covered: done?.covered === true, after: Number.isFinite(after) ? after : null };
  } catch (error) {
    console.warn("azeroth-rpg | the rest's time", error);
    ui.notifications?.warn(t("AZEROTH.Time.RestFailed", { reason: error?.message ?? "" }));
    return { seconds: 0, failed: true };
  }
}

/**
 * The line a rest's card carries for the time it takes, or null where it takes none: a creature's
 * rest and a world with the setting off say nothing.
 *
 * @param {Actor} actor
 * @param {"short"|"long"} kind
 * @returns {{kind: "restTime", seconds: number}|null}
 */
export function restTimeGain(actor, kind) {
  const seconds = restSeconds(kind);
  return actor?.type === "character" && seconds !== null && restClockEnabled() ? { kind: "restTime", seconds } : null;
}

/** The stored window, cleaned, for a test or a console look. */
export function currentRestWindow() {
  return cleanRestWindow(game.settings.get(NS, REST_WINDOW_SETTING));
}
