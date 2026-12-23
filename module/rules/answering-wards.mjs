/**
 * **A WARD CAST AS THE REACTION TO A BLOW REACHES THAT BLOW** (O-974). Pure: no Foundry imports (CLAUDE.md §3).
 *
 * 07's Soulshield says *Cast as a Reaction when damage is about to reach you, both apply to that damage*, and Aegis
 * says *Cast as a Reaction when a spell is about to strike, the Ward applies to that spell*. The blow is a card by
 * then, and the card's row holds the Ward the creature had when the die was rolled, so a Ward laid after it took
 * nothing off. The laid effect records which cards were waiting and how much Ward it added (`answerStamp`), and a
 * waiting card's Apply resolves its row again with that Ward (`answeredRow`), the way 07's Quick Ward does for its own.
 *
 * Seven more entries print the same sentence (Fire Ward, Frost Ward, Winterskin, Prismatic Cascade, Shadow Ward, Nether
 * Ward and Holy Ward) and take the same door, because the sentence is what is read. Quick Ward keeps its own.
 */

import { flatText } from "./spell-effects.mjs";
import { quickWardRow } from "./spellbreaker-spells.mjs";

/** The flag on the laid effect: `{who, cards}`, `cards` the Ward each waiting card is owed, by its id. */
export const ANSWERS_BLOW_FLAG = "answersBlow";

/** How many of the newest cards the door hands over; an older one is past answering. */
export const ANSWER_LOOK_BACK = 30;

const WARD_KEY = /^system\.ward\.([a-z]+)$/;
const int = n => Math.trunc(Number(n)) || 0;

/**
 * What the entry's Ward reaches: `"spell"` for *the Ward applies to that spell*, `"damage"` for *the Ward applies to
 * that damage* and *both apply to that damage*, null for an entry that says neither.
 */
export function answersBlow(effect) {
  const m = /\bCast as a Reaction when [^.]*\b(?:the Ward applies|both apply) to that (damage|spell)\b/.exec(flatText(effect));
  return m ? m[1] : null;
}

/** The Ward each school rises by across these changes (an `add`; a floor adds nothing to what a creature holds). */
function wardAdded(changes) {
  const out = {};
  for (const c of changes ?? []) {
    const school = c?.type === "add" ? WARD_KEY.exec(String(c.key ?? ""))?.[1] : null;
    if (school) out[school] = (out[school] ?? 0) + int(c.value);
  }
  return out;
}

/**
 * **THE WARD A WAITING CARD HAS NOT COUNTED**: what this laying gives, less what the casting it replaces laid (a card
 * rolled under that one counted it), and what that casting had already answered this card with - so a second casting,
 * or a second press of one Apply, neither doubles the Ward nor drops it.
 */
function uncounted(laid, before, answered) {
  const out = {};
  for (const school of new Set([...Object.keys(laid), ...Object.keys(answered)])) {
    const n = (laid[school] ?? 0) - (before[school] ?? 0) + int(answered[school]);
    if (n > 0) out[school] = n;
  }
  return out;
}

const stampOf = effect => effect?.active === false ? null : effect?.flags?.["azeroth-rpg"]?.[ANSWERS_BLOW_FLAG] ?? null;

/**
 * The record the laid effect carries, or null where the entry answers no blow or no waiting card gains a Ward.
 *
 * @param {{effect?: string, changes?: object[], replaced?: object[], cards?: Array<{id: string, flags: object}>,
 *   rowIs?: (row: object) => boolean, landed?: (flags: object, index: number) => boolean}} o
 *   `replaced` the standing effects this laying lifts; `rowIs` says a card's target row is this creature
 * @returns {{who: "spell"|"damage", cards: Record<string, Record<string, number>>}|null}  the Ward each card is owed
 */
export function answerStamp({ effect = "", changes = [], replaced = [], cards = [], rowIs = () => false, landed = () => false } = {}) {
  const who = answersBlow(effect);
  if (!who) return null;
  const laid = wardAdded(changes);
  const before = wardAdded((replaced ?? []).filter(e => e?.active !== false).flatMap(e => e.system?.changes ?? []));
  const out = {};
  for (const { id, flags } of cards ?? []) {
    if (!flags || flags.success === false || (who === "spell" && flags.kind !== "spell")) continue;
    const waiting = (flags.targets ?? []).some((row, i) => {
      const damage = flags.damageByTarget?.[i];
      return damage && damage.withdrawn !== true && Number.isFinite(Number(damage.damage)) && rowIs(row) && !landed(flags, i);
    });
    if (!waiting) continue;
    const ward = uncounted(laid, before, answeringWard(replaced, id).ward);
    if (Object.keys(ward).length) out[id] = ward;
  }
  return Object.keys(out).length ? { who, cards: out } : null;
}

/** The Ward every standing effect laid against THIS card, a school at a time, and the effects' names. */
export function answeringWard(effects, messageId) {
  const ward = {};
  const names = [];
  for (const e of effects ?? []) {
    const owed = stampOf(e)?.cards?.[messageId] ?? null;
    if (!owed) continue;
    for (const [school, n] of Object.entries(owed)) if (int(n) > 0) ward[school] = (ward[school] ?? 0) + int(n);
    if (e.name) names.push(e.name);
  }
  return { ward, names: names.sort() };
}

/**
 * **THE CARD'S ROW RESOLVED AGAIN WITH THE WARD THAT ANSWERED IT**, or null where no laid Ward answers this card or it
 * takes nothing off (a Physical blow, a row with no recorded inputs).
 *
 * @param {object|null} row        the row about to land
 * @param {Iterable<object>} effects  the creature's effects
 * @param {string|null} messageId  the card
 * @returns {{row: object, prevented: number, names: string[]}|null}
 */
export function answeredRow(row, effects, messageId) {
  if (!row || !messageId) return null;
  const { ward, names } = answeringWard(effects, messageId);
  let next = row;
  for (const [school, amount] of Object.entries(ward)) next = quickWardRow(next, { school, amount }) ?? next;
  const prevented = Math.max(0, int(row.damage) - int(next.damage));
  if (!prevented) return null;
  const { quickWardPrevented, ...clean } = next;
  return { row: clean, prevented, names };
}
