/**
 * **AN EPIC PROVISION'S RIDER** (08 section 12, *Epic provisions*; the lead: *"Epic riders and all
 * item/consumable uses must be automated"*; D-2551). Pure: no Foundry imports (CLAUDE.md section 3).
 *
 * An Epic dish or drink gives, beyond Well Fed, a rider, and a food's rider and a drink's rider each
 * hold a slot of their own (`RIDER_SLOTS`; D-2554). The chapter writes that rider in the Effect
 * column, and `readRider` reads it into `use.rider`: a list of PARTS in a closed vocabulary,
 * stamped by the parser (`consumables.mjs#seedUse`) and read by ONE door at the Short Rest
 * (`effects/provision-riders.mjs`).
 *
 * The vocabulary, one part a clause:
 *
 * | kind         | what it carries                                   | 08's wording                                   |
 * |--------------|---------------------------------------------------|------------------------------------------------|
 * | `tempHealth` | `scale: "tier"`, a span                           | temporary Health equal to your tier for one hour |
 * | `fatigue`    | `amount`, `when: "restEnd"`                       | remove 1 Fatigue when the rest it feeds ends   |
 * | `ward`       | `amount`, `school`, a span                        | Ward 1 in Frost for one hour                   |
 * | `cold`       | a span                                            | Ignore cold for six hours                      |
 * | `spellpower` | `amount`, `choose: true`, a span                  | +1 Spellpower in one school chosen when you drink it |
 * | `boon`       | `test`, `resilience` or `next`, a span            | a Boon on Body Resilience Tests for one hour   |
 * | `nextSpell`  | `amount`, `floor`, `next: true`, a span           | Your next spell within the hour costs 1 less Mana, never below 1 |
 *
 * Every kind has its door (D-2552): `boon` lays a laid Boon (`rules/banes.mjs#LAID_BOON_FLAG`) the roll
 * dialog reads, a Resilience Boon lasting for its hour and a Casting Boon spent by the next Casting
 * Test; `nextSpell` lays an entry on `casting.mjs#NEXT_SPELL_FLAG` that lapses with its hour and its
 * carrier (`riderLaidBoon`, `riderNextSpell`).
 */

/**
 * The flag every carrier a rider lays wears: `{version: 1, identifier, kind, school, slot}`. `slot` is
 * `food` or `drink` (D-2554); a carrier laid before D-2554 carries none.
 */
export const RIDER_FLAG = "provisionRider";

/** Every kind a part may take. A stored part of any other kind is dropped (`cleanRider`). */
export const RIDER_KINDS = Object.freeze(["tempHealth", "fatigue", "ward", "cold", "spellpower", "boon", "nextSpell"]);

/** The kinds the rest door lays (`effects/provision-riders.mjs#layProvisionRiders`). */
export const BUILT_RIDER_KINDS = Object.freeze(["tempHealth", "fatigue", "ward", "cold", "spellpower", "boon", "nextSpell"]);

/**
 * The kinds read and stamped with no door yet, and why. A ceiling that may only fall: a door built
 * takes its kind off this list (`provision-riders.test.mjs`).
 */
export const PENDING_RIDER_KINDS = Object.freeze({});

/** The units a rider's span is written in. */
export const RIDER_UNITS = Object.freeze(["minutes", "hours"]);

/** The Tests a `boon` part names. */
export const RIDER_TESTS = Object.freeze(["casting", "resilience"]);

/** When an instant part lands. */
export const RIDER_WHEN = Object.freeze(["restEnd"]);

const WORDS = Object.freeze({ a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8, ten: 10, twelve: 12 });
const SPAN = "(\\d+|a|an|one|two|three|four|five|six|eight|ten|twelve) (minute|hour)s?";

/** A part with nothing set, in the order the pack stores it. */
export function emptyRiderPart() {
  return {
    kind: null, amount: null, scale: null, school: null, choose: false,
    test: null, resilience: null, next: false, floor: null, when: null,
    span: { value: null, units: null }
  };
}

const spanOf = (word, unit) => {
  const w = String(word).toLowerCase();
  const value = /^\d+$/.test(w) ? Number(w) : (WORDS[w] ?? null);
  return value === null ? null : { value, units: `${String(unit).toLowerCase()}s` };
};

const part = fields => ({ ...emptyRiderPart(), ...fields, span: { ...emptyRiderPart().span, ...(fields.span ?? {}) } });

/**
 * The readers, each anchored at the start of what is left. A reader answers a part, or null where
 * its words hold a value outside the vocabulary (an unknown school), which leaves the clause unread.
 */
const READERS = [
  [new RegExp(`^temporary Health equal to your tier for ${SPAN}\\. It does not stack`, "i"),
    m => part({ kind: "tempHealth", scale: "tier", span: spanOf(m[1], m[2]) })],
  [/^remove (\d+) Fatigue when the rest it feeds ends/i,
    m => part({ kind: "fatigue", amount: Number(m[1]), when: "restEnd" })],
  [new RegExp(`^Ignore cold for ${SPAN}`, "i"),
    m => part({ kind: "cold", span: spanOf(m[1], m[2]) })],
  [new RegExp(`^Ward (\\d+) in ([A-Za-z]+) for ${SPAN}`, "i"),
    (m, k) => (k.schools.includes(m[2].toLowerCase())
      ? part({ kind: "ward", amount: Number(m[1]), school: m[2].toLowerCase(), span: spanOf(m[3], m[4]) }) : null)],
  [new RegExp(`^\\+(\\d+) Spellpower in one school chosen when you drink it, for ${SPAN}`, "i"),
    m => part({ kind: "spellpower", amount: Number(m[1]), choose: true, span: spanOf(m[2], m[3]) })],
  [new RegExp(`^a Boon on ([A-Za-z]+) Resilience Tests for ${SPAN}`, "i"),
    (m, k) => (k.resiliences.includes(m[1].toLowerCase())
      ? part({ kind: "boon", test: "resilience", resilience: m[1].toLowerCase(), span: spanOf(m[2], m[3]) }) : null)],
  [/^a Boon on your next Casting Test within the hour/i,
    () => part({ kind: "boon", test: "casting", next: true, span: { value: 1, units: "hours" } })],
  [/^Your next spell within the hour costs (\d+) less Mana, never below (\d+)/i,
    m => part({ kind: "nextSpell", amount: Number(m[1]), floor: Number(m[2]), next: true, span: { value: 1, units: "hours" } })]
];

/**
 * **READ AN EFFECT RUN INTO RIDER PARTS.** The Effect's leading *Well Fed* is the rest door's
 * (D-1922) and is skipped; every clause after it must be read, or `unread` carries what is left and
 * the parser stamps no rider (a census fails on it: `consumables.test.mjs`).
 *
 * @param {string} effect  the item's Effect run, flattened
 * @param {{schools?: string[], resiliences?: string[]}} [known]
 * @returns {{parts: object[], unread: string}}
 */
export function readRider(effect, { schools = [], resiliences = [] } = {}) {
  let text = String(effect ?? "").trim();
  text = text.replace(/^Well Fed(?:\s*[.,]\s*(?:and\s+)?|\s*$)/i, "");
  const parts = [];
  const known = { schools, resiliences };
  while (text.length) {
    let read = null;
    for (const [re, make] of READERS) {
      const m = re.exec(text);
      if (!m) continue;
      const made = make(m, known);
      if (!made || !made.kind || (made.span.units !== null && !RIDER_UNITS.includes(made.span.units))) break;
      read = { made, length: m[0].length };
      break;
    }
    if (!read) return { parts, unread: text };
    parts.push(read.made);
    text = text.slice(read.length).replace(/^\s*[.,;]?\s*(?:and\s+)?/i, "").trim();
  }
  return { parts, unread: "" };
}

const num = v => {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? n : null;
};
const oneOf = (v, keys) => (typeof v === "string" && keys.includes(v) ? v : null);

/**
 * **A STORED RIDER MADE VALID, ONLY THE KEYS THAT ARE THERE, AT EVERY DEPTH** (CLAUDE.md section 15:
 * `migrateData` runs over partial update data, and a guard that rebuilds an object writes a null over
 * every field the update did not name). A part with no known kind is dropped; every other key of a
 * part is cleaned only where it is present, and its span key by key.
 *
 * @param {unknown} raw
 * @param {{schools?: string[], resiliences?: string[]}} [known]
 * @returns {object[]}
 */
export function cleanRider(raw, { schools = [], resiliences = [] } = {}) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const p of raw) {
    if (!p || typeof p !== "object" || !RIDER_KINDS.includes(p.kind)) continue;
    const c = { kind: p.kind };
    const has = key => key in p;
    if (has("amount")) c.amount = num(p.amount);
    if (has("scale")) c.scale = oneOf(p.scale, ["tier"]);
    if (has("school")) c.school = schools.length ? oneOf(p.school, schools) : (typeof p.school === "string" && p.school ? p.school : null);
    if (has("choose")) c.choose = p.choose === true;
    if (has("test")) c.test = oneOf(p.test, RIDER_TESTS);
    if (has("resilience")) c.resilience = resiliences.length ? oneOf(p.resilience, resiliences) : (typeof p.resilience === "string" && p.resilience ? p.resilience : null);
    if (has("next")) c.next = p.next === true;
    if (has("floor")) c.floor = num(p.floor);
    if (has("when")) c.when = oneOf(p.when, RIDER_WHEN);
    if (has("span")) {
      const s = p.span;
      c.span = {};
      if (s && typeof s === "object") {
        if ("value" in s) c.span.value = num(s.value);
        if ("units" in s) c.span.units = oneOf(s.units, RIDER_UNITS);
      } else c.span = { value: null, units: null };
    }
    out.push(c);
  }
  return out;
}

/** The rider an item carries: its parts, or none. */
export function riderOf(item) {
  const parts = item?.system?.use?.rider;
  return Array.isArray(parts) ? parts.filter(p => p && RIDER_KINDS.includes(p.kind)) : [];
}

/** A span in seconds, or null where it has none. */
export function riderSeconds(span) {
  const value = num(span?.value);
  if (value === null || value <= 0) return null;
  if (span.units === "hours") return value * 3600;
  if (span.units === "minutes") return value * 60;
  return null;
}

/**
 * **THE TWO RIDER SLOTS** (the lead, 2026-12-21: *"epic food and drink riders should have their own
 * buff 'slot', so they can both be used together"*; D-2554, superseding D-2551's one special-food
 * slot). A food's rider and a drink's rider each hold a slot of their own, so both run together; a
 * second Epic food replaces the earlier food rider and a second Epic drink the earlier drink rider.
 *
 * MY READING (D-2554): a rider slot is independent of 08 section 12's one special-food benefit
 * (Kreeg's Stout Beatdown and its kin), so a rider never displaces one and is never displaced by one.
 */
export const RIDER_SLOTS = Object.freeze(["food", "drink"]);

/**
 * The slot a provision's rider holds, read off its provision kind (MY READING, D-2554): a food, a hot
 * meal or a dish that counts as both holds the `food` slot, a drink the `drink` slot. Anything else
 * holds no slot and lays no rider.
 *
 * @param {string|null} provision  `GearData.provision`
 * @returns {"food"|"drink"|null}
 */
export function riderSlotOf(provision) {
  if (provision === "drink") return "drink";
  if (provision === "food" || provision === "hotMeal" || provision === "foodAndDrink") return "food";
  return null;
}

/**
 * Whether a carrier a rider laid holds this slot. A carrier with no slot recorded was laid while every
 * rider shared one slot (D-2551), so it holds both and any new rider replaces it.
 *
 * @param {object|null} flag  the carrier's `provisionRider` flag
 * @param {string} slot
 */
export function riderCarrierHolds(flag, slot) {
  if (!flag || typeof flag !== "object" || !RIDER_SLOTS.includes(slot)) return false;
  return RIDER_SLOTS.includes(flag.slot) ? flag.slot === slot : true;
}

/**
 * **WHAT A REST'S PICKS DO TO THE TWO RIDER SLOTS** (D-2554).
 *
 * `consumed` is what the rest ate and drank, in the rest's order (the food, then the drink), a dish
 * named in both rows once. Each item that carries a rider fills its own slot; where two items of one
 * rest hold the same slot (an Epic food and a dish that counts as both, named as the drink), the later
 * one lands and the earlier is replaced. A special food, and an item with no rider, touch no slot.
 *
 * @param {object[]} consumed  `{name, rider: object[], provision: string|null}`
 * @returns {{replaces: boolean, food: object|null, drink: object|null, riders: object[], replaced: {name: string, by: string, slot: string}[]}}
 */
export function riderSlots(consumed = []) {
  const slots = { food: null, drink: null };
  const replaced = [];
  for (const item of consumed.filter(Boolean)) {
    if (!Array.isArray(item.rider) || !item.rider.length) continue;
    const slot = riderSlotOf(item.provision ?? null);
    if (!slot) continue;
    if (slots[slot]) replaced.push({ name: slots[slot].name, by: item.name, slot });
    slots[slot] = { ...item, slot };
  }
  const riders = RIDER_SLOTS.map(s => slots[s]).filter(Boolean);
  return { replaces: riders.length > 0, food: slots.food, drink: slots.drink, riders, replaced };
}

/**
 * **A RIDER HELD FROM AN EARLIER REST THAT THIS REST'S RIDER REPLACES** (D-2554: a second Epic food
 * replaces the earlier food rider and a second Epic drink the earlier drink rider, at ANY rest). `riders`
 * are the riders this rest lays, one a slot (`judgeProvisionRiders`' answer); `held` the rider carriers
 * the character holds now, which `effects/provision-riders.mjs#clearSlot` deletes through the same
 * `riderCarrierHolds` before the new rider is laid. Each earlier rider is named once, by its item, against
 * the first slot that clears it: a carrier laid before the slots (no slot recorded) holds both and goes
 * with the food's clear.
 *
 * @param {{name: string, slot: string}[]} riders
 * @param {{id: string, name?: string, flag: object}[]} held  each carrier's id, name and `provisionRider` flag
 * @returns {{name: string, by: string, slot: string}[]}
 */
export function heldRidersReplaced(riders = [], held = []) {
  const bySlot = new Map((riders ?? []).filter(r => r && RIDER_SLOTS.includes(r.slot)).map(r => [r.slot, r]));
  const taken = new Set();
  const out = [];
  for (const slot of RIDER_SLOTS) {
    const by = bySlot.get(slot);
    if (!by) continue;
    const named = new Map();
    for (const h of held ?? []) {
      if (!h?.id || taken.has(h.id) || !riderCarrierHolds(h.flag, slot)) continue;
      taken.add(h.id);
      const name = String(h.flag?.name || h.name || "");
      const key = String(h.flag?.identifier || name);
      if (!named.has(key)) named.set(key, name);
    }
    for (const name of named.values()) out.push({ name, by: String(by.name ?? ""), slot });
  }
  return out;
}

/** The parts of a rider that must ask a choice before anything is spent. */
export function partsToChoose(parts = []) {
  return parts.filter(p => p?.choose === true);
}

/** Temporary Health a `tempHealth` part gives: the eater's tier, or its amount. */
export function tempHealthOf(part, { tier = 1 } = {}) {
  if (part?.kind !== "tempHealth") return 0;
  const t = Math.max(1, num(tier) ?? 1);
  return part.scale === "tier" ? t * Math.max(1, num(part.amount) ?? 1) : Math.max(0, num(part.amount) ?? 0);
}

/**
 * **THE FATIGUE A `fatigue` PART LEAVES** (*remove 1 Fatigue when the rest it feeds ends*), after
 * the rest has written its own: never below the corruption floor (`fatigueFloor`) or what a rest may
 * not take off (`restFatigueFloor`), the two floors the rest door itself honours.
 *
 * @returns {{fatigue: number, removed: number}}
 */
export function fatigueAfterRider(part, { fatigue = 0, floor = 0, restFloor = 0 } = {}) {
  const held = Math.max(0, num(fatigue) ?? 0);
  if (part?.kind !== "fatigue") return { fatigue: held, removed: 0 };
  const amount = Math.max(0, num(part.amount) ?? 0);
  const next = Math.max(held - amount, Math.max(0, num(floor) ?? 0), Math.min(held, Math.max(0, num(restFloor) ?? 0)));
  return { fatigue: next, removed: held - next };
}

/**
 * The change a `ward` part lays (05: *Ward from two sources against the same school adds ... and the
 * total stops at 10*): an `add` in the `final` phase, which `ward.mjs#wardCap` holds to 10 after
 * every final change has landed.
 */
export function riderWardChange(part, schools = []) {
  if (part?.kind !== "ward" || !schools.includes(part.school)) return null;
  const amount = Math.max(0, num(part.amount) ?? 0);
  if (!amount) return null;
  return { key: `system.ward.${part.school}`, type: "add", value: String(amount), phase: "final" };
}

/**
 * **THE LAID BOON A `boon` PART LAYS** (08 section 12's Chimaerok Heart Roast and Frostwolf Honey Mead,
 * *a Boon on Body (Spirit) Resilience Tests for one hour*; Moonwell Dew, *a Boon on your next Casting
 * Test within the hour*; D-2552), as `rules/banes.mjs#cleanLaidBoon` reads it: a Resilience Boon is
 * LASTING (every Test of that Resilience in the hour takes it and none spends it) and names its
 * Resilience; a Casting Boon is a count of 1 the next Casting Test spends, success or failure, as every
 * laid Boon is spent (*the book charges the Test*).
 *
 * @returns {{kind: string, boons: number, source: string, lasting?: true, resilience?: string}|null}
 */
export function riderLaidBoon(part, { source = "" } = {}) {
  if (part?.kind !== "boon") return null;
  if (part.test === "resilience" && typeof part.resilience === "string" && part.resilience) {
    return { kind: "resilience", boons: 1, source: String(source), lasting: true, resilience: part.resilience };
  }
  // The laid Boon's kind is the part's own Test (a Casting Test); no Test is rolled here.
  if (part.test === "casting" && part.next === true) return { kind: part.test, boons: 1, source: String(source) };
  return null;
}

/**
 * **THE NEXT SPELL'S DISCOUNT A `nextSpell` PART LAYS** (08 section 12's Sunwell Cordial, *Your next spell
 * within the hour costs 1 less Mana, never below 1*; D-2552): an entry in `casting.mjs#pendingNextSpell`'s
 * shape, lapsing at `start` plus the part's span and with its carrier, floored at 1 by
 * `nextDiscountTaken` (the part's `floor` is 08's own 1, which that floor already is).
 *
 * @returns {{source: string, name: string, amount: number, until: {clock: number}, carrier?: string}|null}
 */
export function riderNextSpell(part, { identifier = "", name = "", start = 0, carrier = null } = {}) {
  if (part?.kind !== "nextSpell") return null;
  const amount = Math.max(0, num(part.amount) ?? 0);
  const seconds = riderSeconds(part.span);
  if (!amount || !seconds) return null;
  const at = num(start) ?? 0;
  return {
    source: `provision-rider:${identifier}`, name: String(name), amount, until: { clock: at + seconds },
    ...(typeof carrier === "string" && carrier ? { carrier } : {})
  };
}

/**
 * The card's lines for a rider, as codes and numbers (the caller localises). One line a part; an
 * instant `fatigue` part says what it takes off, worked out from the Fatigue the rest left.
 *
 * @param {{name: string, parts: object[], chosen?: Record<number, string>}} from
 * @param {{tier?: number, fatigue?: number, floor?: number, restFloor?: number}} [facts]
 * @returns {object[]}  `{code, name, n?, school?, seconds?, test?, resilience?}`
 */
export function riderLines(from, facts = {}) {
  if (!from) return [];
  const out = [];
  (from.parts ?? []).forEach((p, i) => {
    const base = { name: from.name, seconds: riderSeconds(p.span) };
    if (!BUILT_RIDER_KINDS.includes(p.kind)) out.push({ ...base, code: "table" });
    else if (p.kind === "tempHealth") out.push({ ...base, code: "tempHealth", n: tempHealthOf(p, facts) });
    else if (p.kind === "fatigue") {
      const { removed } = fatigueAfterRider(p, facts);
      out.push({ ...base, code: removed > 0 ? "fatigue" : "fatigueNone", n: removed });
    } else if (p.kind === "ward") out.push({ ...base, code: "ward", n: p.amount ?? 0, school: p.school });
    else if (p.kind === "cold") out.push({ ...base, code: "cold" });
    else if (p.kind === "spellpower") out.push({ ...base, code: "spellpower", n: p.amount ?? 0, school: from.chosen?.[i] ?? p.school ?? null });
    else if (p.kind === "boon" && p.test === "resilience") out.push({ ...base, code: "boonResilience", resilience: p.resilience ?? null });
    else if (p.kind === "boon") out.push({ ...base, code: "boonCasting" });
    else if (p.kind === "nextSpell") out.push({ ...base, code: "nextSpell", n: p.amount ?? 0 });
  });
  return out;
}
