/**
 * **THE WORLD'S CLOCK, AS THE RULES SPEND IT** (D-2241; the lead: *"a short rest should be
 * an hour, long rest is 8 hours. Spell effects, totems, etc that last an amount of time have
 * to be manually dropped"*). Pure: no Foundry import, so what a rest costs in time and how a
 * typed span reads are held in Node.
 *
 * 05 §16 prints it: a **Short Rest is 1 hour** and a **Long Rest is 8 hours**. Every span the
 * system lays on the world's clock (a spell's minute, hour or day, a totem's minute, a poison's
 * hourly tick) already expires when `game.time` passes it; what never moved the clock was the
 * table. `effects/world-clock.mjs` is the one door that moves it, and this is its law.
 *
 * **A PARTY'S REST IS ONE REST.** Four players each pressing Short Rest are one hour, not four.
 * The first rester opens a *window* (`{kind, start, end, actors}`) and moves the clock to its
 * end; another character's rest of the same or a shorter kind, while the clock still stands at
 * or inside that window, joins it and moves nothing. The same character resting again is a new
 * rest and opens a new window, so two Short Rests in a day are two hours.
 */

import { ROUND_SECONDS } from "./area-ticks.mjs";

/** 05 §16: the hour and the eight hours. */
export const REST_SECONDS = Object.freeze({ short: 3600, long: 28800 });

/** A longer rest covers a shorter one; a shorter never covers a longer. */
const REST_RANK = Object.freeze({ short: 1, long: 2 });

/** The farthest a typed span may reach either way: ten years, in days of 86,400 seconds. */
export const MAX_SPAN_SECONDS = 3650 * 86400;

/** The most characters one window remembers; a party is a handful. */
const WINDOW_ACTORS_MAX = 64;

const UNIT_SECONDS = Object.freeze({
  s: 1, sec: 1, secs: 1, second: 1, seconds: 1,
  r: ROUND_SECONDS, rd: ROUND_SECONDS, rds: ROUND_SECONDS, round: ROUND_SECONDS, rounds: ROUND_SECONDS,
  m: 60, min: 60, mins: 60, minute: 60, minutes: 60,
  h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600,
  d: 86400, day: 86400, days: 86400,
  w: 604800, wk: 604800, wks: 604800, week: 604800, weeks: 604800
});

/**
 * Read a span a GM types, in seconds, signed: `2h 30m`, `1 day`, `-45 min`, `+1d 4h`, `90`,
 * `1:30`, `3 rounds`. **A bare number is minutes**, which is what a table says when it says
 * *"give it twenty"*, and `1:30` is an hour and a half. A sign leads the whole span. Anything
 * the reader cannot place whole is `null`, never a guess: half a span read would move the clock
 * by a number nobody typed.
 *
 * @param {string|number|null|undefined} text
 * @returns {number|null}  whole seconds (may be 0 or negative), or null where it cannot be read
 */
export function parseSpan(text) {
  if (typeof text === "number") return Number.isFinite(text) && Math.abs(text) <= MAX_SPAN_SECONDS ? Math.round(text) : null;
  let rest = String(text ?? "").trim().toLowerCase();
  if (!rest) return null;
  let sign = 1;
  if (rest[0] === "+" || rest[0] === "-" || rest[0] === "−") {
    if (rest[0] !== "+") sign = -1;
    rest = rest.slice(1).trim();
  }
  if (!rest) return null;
  const clock = /^(\d+):(\d{1,2})$/.exec(rest);
  if (clock) {
    const minutes = Number(clock[2]);
    if (minutes > 59) return null;
    return bounded(sign * (Number(clock[1]) * 3600 + minutes * 60));
  }
  // Terms of `number unit?`, separated by space, comma or `and`; every character must be spent.
  const term = /^(\d+(?:\.\d+)?)\s*([a-z]*)\s*(?:,|and|&)?\s*/;
  let total = 0;
  let terms = 0;
  while (rest) {
    const m = term.exec(rest);
    if (!m) return null;
    const unit = m[2] === "" ? "m" : m[2];
    const per = UNIT_SECONDS[unit];
    if (per === undefined) return null;
    total += Number(m[1]) * per;
    terms += 1;
    rest = rest.slice(m[0].length);
  }
  return terms ? bounded(sign * Math.round(total)) : null;
}

function bounded(seconds) {
  return Number.isFinite(seconds) && Math.abs(seconds) <= MAX_SPAN_SECONDS ? seconds : null;
}

/**
 * A span as days, hours, minutes and seconds, for a card to say in words.
 *
 * @param {number} seconds  signed
 * @returns {{negative: boolean, days: number, hours: number, minutes: number, seconds: number}}
 */
export function spanParts(seconds) {
  const n = Math.trunc(Number(seconds)) || 0;
  const total = Math.abs(n);
  return {
    negative: n < 0,
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60
  };
}

/** What a rest of this kind costs in seconds; null for a kind that is not a rest. */
export function restSeconds(kind) {
  return Object.hasOwn(REST_SECONDS, kind) ? REST_SECONDS[kind] : null;
}

/**
 * The window a stored value really is, or null. A setting can be hand-edited or left by an
 * older build, and a bad one must read as no window at all rather than cover a rest it should not.
 *
 * @param {*} value
 * @returns {{kind: string, start: number, end: number, actors: string[]}|null}
 */
export function cleanRestWindow(value) {
  if (!value || typeof value !== "object") return null;
  const { kind, start, end, actors } = value;
  if (!Object.hasOwn(REST_RANK, kind)) return null;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return {
    kind, start, end,
    actors: Array.isArray(actors) ? actors.filter(a => typeof a === "string").slice(0, WINDOW_ACTORS_MAX) : []
  };
}

/**
 * **IS THIS REST ALREADY PAID FOR?** True where an open window of the same or a longer kind
 * holds the clock now (`start <= now <= end`) and this character is not already in it. The
 * clock having run past the window's end, or been wound back before its start, is a new rest.
 *
 * @param {*} stored  the stored window
 * @param {{kind: string, actorId: string, now: number}} rest
 * @returns {boolean}
 */
export function restCovered(stored, { kind, actorId, now } = {}) {
  const window = cleanRestWindow(stored);
  if (!window || !Object.hasOwn(REST_RANK, kind) || !Number.isFinite(now)) return false;
  if (REST_RANK[window.kind] < REST_RANK[kind]) return false;
  if (now < window.start || now > window.end) return false;
  return !window.actors.includes(actorId);
}

/**
 * The window after this character joins a covering one.
 *
 * @param {*} stored
 * @param {string} actorId
 */
export function joinRestWindow(stored, actorId) {
  const window = cleanRestWindow(stored);
  if (!window) return null;
  if (window.actors.includes(actorId)) return window;
  return { ...window, actors: [...window.actors, actorId].slice(-WINDOW_ACTORS_MAX) };
}

/**
 * A fresh window for a rest that moves the clock from `now`.
 *
 * @param {{kind: string, actorId: string, now: number}} rest
 * @returns {{kind: string, start: number, end: number, actors: string[]}|null}
 */
export function openRestWindow({ kind, actorId, now } = {}) {
  const seconds = restSeconds(kind);
  if (seconds === null || !Number.isFinite(now)) return null;
  return { kind, start: now, end: now + seconds, actors: [actorId] };
}
