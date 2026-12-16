/**
 * **THE SPELLBREAKER'S SPELLCHARGE** (02 §7, the Spellbreaker's *Spellcharge and Mana* section; the signed-off
 * review page of 2026-12-15, D-2255). Pure: no Foundry imports (CLAUDE.md §3).
 *
 * The page, verbatim:
 *
 * > **Spellcharge** is your Momentum. Each point records the school it came from: Fire, Frost, Arcane,
 * > Nature, Shadow, Fel or Holy. A Death spell gives Shadow Spellcharge, because a Death spell deals Shadow
 * > damage.
 * >
 * > **Gaining Spellcharge.** You begin play with none. You gain it only by taking magic [Arcane Siphon,
 * > Feedback Strike, Transference, Ward reducing damage of a school, a feature, talent or spell that names
 * > Spellcharge]. Hitting, scoring SL 2 and winning an Opposed Test give you none.
 * >
 * > **When a rule names no spell.** [...] If it holds no spell, take Arcane.
 * >
 * > **Your cap.** Your Spellcharge is capped at 5. When you gain Spellcharge at your cap, you may let go of
 * > any point you hold to keep the new one. Otherwise the new point is lost.
 * >
 * > **Keeping Spellcharge.** Spellcharge stays from one fight to the next. It empties when you finish a
 * > Short Rest or a Long Rest, and when you take a Critical Injury. The **Guard** action leaves it alone.
 * >
 * > **Spending Spellcharge.** You spend Spellcharge on **Spellstrike**, on **Parry**, on every maneuver, and
 * > where a feature or talent names it. A cost that names no school takes any points you choose.
 *
 * And 02 §7's Spell Immunity (level 20): *your Spellcharge is capped at 10*; the build default (the common
 * brief's item 5, MY READING): *Spellcharge above 5 is lost when **Spell Immunity** ends*.
 *
 * **THE RECORD.** The pool's `value` stays the total, as every pool's does, and a per-school record
 * `{arcane, fire, frost, nature, shadow, fel, holy}` rides beside it on the class entry's Momentum state
 * (`system.classes[i].momentum.schools`), written in the SAME update as the value (D-761) by
 * `AzerothActor#writePoolsNow`. **The record always sums to the value**: every write passes through
 * `recordWrite`, which reconciles a record that does not.
 *
 * **MY READINGS** (for the lead):
 * - A point no record names (an old world, a GM's hand on the count, a refund that named no school) reads
 *   as **Arcane**: the page's own fallback for a rule that names no spell (*If it holds no spell, take
 *   Arcane*).
 * - A fall that names no school and carries no pick (a generic Parry or maneuver door that has not yet
 *   asked the player) takes from the school holding the most points, ties in `SPELLCHARGE_SCHOOLS`' order.
 *   *A cost that names no school takes any points you choose*: the door that asks is `effects/spellcharge.mjs
 *   #pickSpellcharge`, through the one chooser; this fallback is only what a door that did not ask gets.
 * - When the cap falls (Spell Immunity ends), the points lost past the cap are taken the same way unless
 *   the caller hands the ones to keep.
 */

/** The Momentum pool's key (`AZEROTH.momentumTypes`). */
export const SPELLCHARGE = "spellcharge";

/** The class's identifier (`CLASS_ORDER`). */
export const SPELLBREAKER = "spellbreaker";

/** The seven schools a point records, in the record's key order. Death gives Shadow; nothing else is a school here. */
export const SPELLCHARGE_SCHOOLS = Object.freeze(["arcane", "fire", "frost", "nature", "shadow", "fel", "holy"]);

/** *Your Spellcharge is capped at 5.* */
export const SPELLCHARGE_CAP = 5;

/** Spell Immunity's *your Spellcharge is capped at 10*. */
export const SPELL_IMMUNITY_CAP = 10;

/**
 * The actor-effect flag a standing Spell Immunity carries (`flags.azeroth-rpg.spellImmunity`), laid by the
 * class team's door; `spellImmunityStands` reads it, Crowned in Blood's and The Last Hunt's way.
 */
export const SPELL_IMMUNITY_FLAG = "spellImmunity";

/** The fallback school: *If it holds no spell, take Arcane.* */
export const FALLBACK_SCHOOL = "arcane";

const int = v => Math.max(0, Math.trunc(Number(v)) || 0);

/**
 * **THE SCHOOL A POINT RECORDS** for a spell or an effect of this school: Death gives Shadow (*because a
 * Death spell deals Shadow damage*), one of the seven gives itself, and anything else - no school named,
 * a damage word that is not a school - gives Arcane (*If it holds no spell, take Arcane*).
 *
 * @param {string|null|undefined} school
 * @returns {string}
 */
export function chargeSchool(school) {
  const s = String(school ?? "").trim().toLowerCase();
  if (s === "death") return "shadow";
  return SPELLCHARGE_SCHOOLS.includes(s) ? s : FALLBACK_SCHOOL;
}

/** An empty record: every school at 0. */
export function emptyRecord() {
  return Object.fromEntries(SPELLCHARGE_SCHOOLS.map(s => [s, 0]));
}

/** A record cleaned to the seven keys, each a whole number at or above 0. A missing record is empty. */
export function cleanRecord(record = null) {
  const out = emptyRecord();
  if (!record || typeof record !== "object") return out;
  for (const s of SPELLCHARGE_SCHOOLS) out[s] = int(record[s]);
  return out;
}

/** The points a record holds. */
export function recordTotal(record = null) {
  const r = cleanRecord(record);
  return SPELLCHARGE_SCHOOLS.reduce((n, s) => n + r[s], 0);
}

/** The school holding the most points, ties in `SPELLCHARGE_SCHOOLS`' order; null for an empty record. */
function largest(record) {
  let best = null;
  for (const s of SPELLCHARGE_SCHOOLS) if (record[s] > 0 && (best === null || record[s] > record[best])) best = s;
  return best;
}

/**
 * **TAKE `n` POINTS THAT NAME NO SCHOOL** (the fallback, MY READING): one at a time from the school holding
 * the most, ties in `SPELLCHARGE_SCHOOLS`' order. Never below 0.
 *
 * @returns {{record: object, taken: object}}
 */
export function takeAny(record, n = 0) {
  const r = cleanRecord(record);
  const taken = emptyRecord();
  for (let i = 0; i < int(n); i += 1) {
    const s = largest(r);
    if (!s) break;
    r[s] -= 1;
    taken[s] += 1;
  }
  return { record: r, taken };
}

/**
 * **THE RECORD FOR A VALUE** (*the record always sums to the value*): points the record lacks read as
 * Arcane (MY READING, the page's fallback), points it holds past the value are taken by `takeAny`.
 *
 * @param {number} value
 * @param {object|null} record
 * @returns {object}
 */
export function recordFor(value = 0, record = null) {
  const v = int(value);
  const r = cleanRecord(record);
  const total = recordTotal(r);
  if (total === v) return r;
  if (total < v) return { ...r, [FALLBACK_SCHOOL]: r[FALLBACK_SCHOOL] + (v - total) };
  return takeAny(r, total - v).record;
}

/**
 * **WHAT `writePoolsNow` STORES** for a Spellcharge write: the record the change carries, else the record
 * before the write, reconciled to the value written (`recordFor`). A rise that names no school is Arcane;
 * a fall that names none is `takeAny`'s.
 *
 * @param {{value: number, record?: object|null, before?: object|null}} o
 * @returns {object}
 */
export function recordWrite({ value = 0, record = null, before = null } = {}) {
  return recordFor(value, record ?? before);
}

/** Whether a standing effect carries Spell Immunity's flag (`SPELL_IMMUNITY_FLAG`). */
export function spellImmunityStands(effects = []) {
  return [...(effects ?? [])].some(e => e && e.active !== false && e.disabled !== true && e.flags?.["azeroth-rpg"]?.[SPELL_IMMUNITY_FLAG]);
}

/** Spellcharge's cap: 10 while Spell Immunity stands, else 5. */
export function spellchargeCap({ spellImmunity = false } = {}) {
  return spellImmunity === true ? SPELL_IMMUNITY_CAP : SPELLCHARGE_CAP;
}

/**
 * **A SPELLCHARGE GAIN** (*When you gain Spellcharge at your cap, you may let go of any point you hold to
 * keep the new one. Otherwise the new point is lost.*). `n` points of `school` (through `chargeSchool`), one
 * at a time: below the cap a point is kept; at the cap the next school on `release` that the record holds is
 * let go to make room and the new point kept, and with none left to let go the new point is lost.
 * `release` is the caller's: the schools the player chose to let go, in order, one per point.
 *
 * @param {{record?: object|null, school?: string|null, n?: number, cap?: number, release?: string[]}} o
 * @returns {{record: object, value: number, gained: object, lost: number, released: object}}
 */
export function gainCharge({ record = null, school = null, n = 1, cap = SPELLCHARGE_CAP, release = [] } = {}) {
  const r = cleanRecord(record);
  const s = chargeSchool(school);
  const c = int(cap);
  const gained = emptyRecord();
  const released = emptyRecord();
  const letGo = [...(release ?? [])].map(x => chargeSchool(x));
  let lost = 0;
  for (let i = 0; i < int(n); i += 1) {
    if (recordTotal(r) < c) {
      r[s] += 1;
      gained[s] += 1;
      continue;
    }
    // At the cap: let go of the next point the player named that is still held.
    let freed = null;
    while (letGo.length && freed === null) {
      const next = letGo.shift();
      if (r[next] > 0) freed = next;
    }
    if (freed === null) { lost += 1; continue; }
    r[freed] -= 1;
    released[freed] += 1;
    r[s] += 1;
    gained[s] += 1;
  }
  return { record: r, value: recordTotal(r), gained, lost, released };
}

/**
 * **WHAT A GAIN AT THE CAP ASKS** (*When you gain Spellcharge at your cap, you may let go of any point you hold
 * to keep the new one. Otherwise the new point is lost.*; FIX-2, R2 M1). The door's chooser asks once for each
 * point of the gain that would arrive at the cap, and this is the one reading of what it offers after the
 * points already `chosen`: `left` is how many more it may ask (0 once nothing other than the new school is
 * held, or once every point has a place), `held` the schools other than the new one still holding a point,
 * each with its count, in `SPELLCHARGE_SCHOOLS`' order. A point of the new school is never offered: letting go
 * of a Frost point to keep a Frost point changes nothing. `gainCharge` judges the release again at the write.
 *
 * @param {{record?: object|null, school?: string|null, n?: number, cap?: number, chosen?: string[]}} o
 * @returns {{left: number, held: Array<{school: string, held: number}>}}
 */
export function atCapAsk({ record = null, school = null, n = 1, cap = SPELLCHARGE_CAP, chosen = [] } = {}) {
  const r = cleanRecord(record);
  const s = chargeSchool(school);
  for (const x of [...(chosen ?? [])].map(chargeSchool)) if (x !== s && r[x] > 0) r[x] -= 1;
  const picked = [...(chosen ?? [])].length;
  const over = Math.min(int(n), Math.max(0, recordTotal(cleanRecord(record)) + int(n) - int(cap)));
  const held = SPELLCHARGE_SCHOOLS.filter(x => x !== s && r[x] > 0).map(x => ({ school: x, held: r[x] }));
  return { left: held.length ? Math.max(0, over - picked) : 0, held };
}

/**
 * **A SPELLCHARGE SPEND**. Three shapes, one at a time:
 *
 * - `school` and `n`: `n` points of that one school (Spellstrike's *Spellcharge of one school*);
 * - `pick`: an exact `{school: count}` (*any points you choose*, the player's pick);
 * - `n` alone: any `n` points, taken by `takeAny` (the fallback).
 *
 * A spend the record cannot cover is refused whole (`reason: "short"`) and moves nothing.
 *
 * @param {{record?: object|null, school?: string|null, n?: number, pick?: object|null}} o
 * @returns {{ok: boolean, reason: null|"short", record: object, value: number, spent: object}}
 */
export function spendCharge({ record = null, school = null, n = 0, pick = null } = {}) {
  const r = cleanRecord(record);
  const spent = emptyRecord();
  const refuse = () => ({ ok: false, reason: "short", record: r, value: recordTotal(r), spent: emptyRecord() });
  if (pick && typeof pick === "object") {
    const want = cleanRecord(pick);
    for (const s of SPELLCHARGE_SCHOOLS) if (want[s] > r[s]) return refuse();
    const out = { ...r };
    for (const s of SPELLCHARGE_SCHOOLS) { out[s] -= want[s]; spent[s] = want[s]; }
    return { ok: true, reason: null, record: out, value: recordTotal(out), spent };
  }
  const count = int(n);
  if (school !== null && school !== undefined) {
    const s = chargeSchool(school);
    if (r[s] < count) return refuse();
    const out = { ...r, [s]: r[s] - count };
    spent[s] = count;
    return { ok: true, reason: null, record: out, value: recordTotal(out), spent };
  }
  if (recordTotal(r) < count) return refuse();
  const taken = takeAny(r, count);
  return { ok: true, reason: null, record: taken.record, value: recordTotal(taken.record), spent: taken.taken };
}

/**
 * **THE SPELLCHARGE LEFT WHEN THE CAP FALLS** (Spell Immunity ends: *Spellcharge above 5 is lost*): the
 * record trimmed to `cap`. `keep`, where the caller hands one, is the `{school: count}` the player keeps
 * (trimmed to what is held and to the cap); otherwise the points lost are `takeAny`'s.
 *
 * @param {{record?: object|null, cap?: number, keep?: object|null}} o
 * @returns {{record: object, value: number, lost: object}}
 */
export function clipToCap({ record = null, cap = SPELLCHARGE_CAP, keep = null } = {}) {
  const r = cleanRecord(record);
  const c = int(cap);
  const total = recordTotal(r);
  if (total <= c) return { record: r, value: total, lost: emptyRecord() };
  if (keep && typeof keep === "object") {
    const k = cleanRecord(keep);
    const out = emptyRecord();
    let room = c;
    for (const s of SPELLCHARGE_SCHOOLS) {
      const take = Math.min(k[s], r[s], room);
      out[s] = take;
      room -= take;
    }
    // Room the pick left unfilled is filled by the fallback, so the cap is reached when points remain.
    if (room > 0) {
      const rest = Object.fromEntries(SPELLCHARGE_SCHOOLS.map(s => [s, r[s] - out[s]]));
      const kept = takeAny(rest, Math.max(0, recordTotal(rest) - room)).record;
      for (const s of SPELLCHARGE_SCHOOLS) out[s] += kept[s];
    }
    const lost = Object.fromEntries(SPELLCHARGE_SCHOOLS.map(s => [s, r[s] - out[s]]));
    return { record: out, value: recordTotal(out), lost };
  }
  const taken = takeAny(r, total - c);
  return { record: taken.record, value: recordTotal(taken.record), lost: taken.taken };
}

/**
 * **THE GLYPHS A RECORD DRAWS** (the sheet; the lead: *"Spellcharge should be a glyph which the color changes
 * depending on the school it's gained from"*): one entry per point of the cap, the held points first in
 * `SPELLCHARGE_SCHOOLS`' order, each naming its school, then the points not held (`school: null`).
 *
 * @param {{record?: object|null, value?: number, cap?: number}} o
 * @returns {Array<{filled: boolean, school: string|null}>}
 */
export function glyphsOf({ record = null, value = 0, cap = SPELLCHARGE_CAP } = {}) {
  const r = recordFor(value, record);
  const out = [];
  for (const s of SPELLCHARGE_SCHOOLS) for (let i = 0; i < r[s]; i += 1) out.push({ filled: true, school: s });
  const c = Math.max(int(cap), out.length);
  while (out.length < c) out.push({ filled: false, school: null });
  return out;
}

/**
 * The chooser's rows for *a cost that names no school takes any points you choose* (02 §7's Spellcharge):
 * one row a point held, in `SPELLCHARGE_SCHOOLS`' order, each naming its school, so a pick of several points
 * of one school is several rows ticked. `effects/spellcharge.mjs#pickSpellcharge` hands them to the one
 * chooser (`workflows.chooseOption`, D-673) with the cost as its `max`.
 *
 * @param {object|null} record
 * @param {number} value  the stored value the record is read against (`recordFor`)
 * @returns {Array<{id: string, school: string}>}
 */
export function pickRows(record = null, value = null) {
  const r = value === null ? cleanRecord(record) : recordFor(value, record);
  const out = [];
  for (const s of SPELLCHARGE_SCHOOLS) for (let i = 0; i < r[s]; i += 1) out.push({ id: `${s}-${i}`, school: s });
  return out;
}

/**
 * The rows the chooser handed back, as the exact `{school: count}` `spendCharge` takes as its `pick`; null
 * where nothing was chosen (the dialog dismissed).
 *
 * @param {Array<{school: string}>|null} rows
 * @returns {object|null}
 */
export function pickFromRows(rows = null) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const out = emptyRecord();
  for (const row of rows) if (SPELLCHARGE_SCHOOLS.includes(row?.school)) out[row.school] += 1;
  return recordTotal(out) ? out : null;
}
