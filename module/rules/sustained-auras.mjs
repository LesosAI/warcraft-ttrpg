/**
 * **A SUSTAINED SPELL'S AURA** (D-2232; the lead, 2026-12-06: *"Aura should apply as allies come
 * in and out of the radius."*).
 *
 * 07's Resistance Aura is the one spell that writes this shape: *Allies within 20 feet of you gain
 * Ward 2 against Fire, Frost and Shadow.* It is not a laid effect the card's Apply puts on the
 * creatures targeted at the cast; it is an aura the caster holds while the Sustain stands, and the
 * aura door (`effects/auras.mjs`) lays and lifts it as allies walk in and out of the radius.
 *
 * - `readSustainedAura` reads the sentence off the entry, for a Sustained spell alone. The cast
 *   stamps what it reads onto the caster's `sustaining` entry (`spellAura`), because a Spells line
 *   cast by name from the pack never embeds the spell item (the same reason the entry carries a
 *   self-centred `areaTick`).
 * - `spellAuraSources` turns every held entry into one aura source in `auraSourcesOf`'s shape:
 *   keyed by the holder AND the cast, grouped by the spell, so two Paladins give an ally one row.
 *   When the Sustain ends (the Stop, the upkeep unpaid, 0 Health, a sixth Sustain) the entry is
 *   gone and the next pass lifts every laid Ward. There is no lift of its own.
 * - The caster counts as an ally (`rules/distance.mjs#countsAsAlly`) unless the words say
 *   *other than you* (`auras.mjs#excludesHolder`).
 * - `spellAuraSentence` is the sentence itself, which `spell-effects.mjs#seedApplies` leaves out,
 *   so the card's Apply lays no one-off copy of the Ward on top of the aura's.
 *
 * Pure: no Foundry imports.
 */

import { aura, excludesHolder } from "./auras.mjs";

/** The flag key on a `sustaining` entry. */
export const SPELL_AURA_KEY = "spellAura";

const SCHOOL = "(?:\\*\\*)?(?:Fire|Frost|Arcane|Nature|Shadow|Fel|Holy)(?:\\*\\*)?";

/** *Allies within 20 feet of you gain Ward 2 against Fire, Frost and Shadow.* */
export const SPELL_AURA_SENTENCE = new RegExp(
  `\\bAllies (?:other than you )?within (\\d+) feet of you gain Ward (\\d+) against (${SCHOOL}(?:(?:, (?:and )?| and )${SCHOOL})*)`
);

/** Plain words, HTML stripped and whitespace flattened. */
function flat(text) {
  return String(text ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * The sentence an aura is read from, or null.
 *
 * @param {string} effectText  the entry's effect, plain or HTML
 * @returns {string|null}
 */
export function spellAuraSentence(effectText) {
  const text = flat(effectText);
  const m = SPELL_AURA_SENTENCE.exec(text);
  if (!m) return null;
  const start = text.lastIndexOf(". ", m.index) + 1;
  const end = text.indexOf(".", m.index + m[0].length);
  return text.slice(start, end < 0 ? text.length : end + 1).trim();
}

/**
 * **WHAT A SUSTAINED SPELL'S AURA GIVES**, off the entry's own sentence: `{feet, ward: {schools,
 * amount}, excludeOwner, text}`, or null where the spell is not Sustained or writes no such sentence.
 *
 * @param {string} effectText
 * @param {{kind?: string}|null} duration
 */
export function readSustainedAura(effectText, duration = null) {
  if (duration?.kind !== "sustained") return null;
  const sentence = spellAuraSentence(effectText);
  if (!sentence) return null;
  const m = SPELL_AURA_SENTENCE.exec(sentence);
  const schools = [];
  for (const word of m[3].replace(/\*\*/g, "").split(/,\s*(?:and\s+)?|\s+and\s+/)) {
    const school = word.trim().toLowerCase();
    if (school && !schools.includes(school)) schools.push(school);
  }
  const feet = Number(m[1]);
  const amount = Number(m[2]);
  if (!(feet > 0) || !(amount > 0) || !schools.length) return null;
  return { feet, ward: { schools, amount }, excludeOwner: excludesHolder(sentence), text: sentence };
}

/**
 * A stored entry's aura, cleaned: what a hand or an older build wrote is taken only where every
 * part is the shape `readSustainedAura` returns.
 *
 * @param {unknown} raw
 */
export function cleanSpellAura(raw) {
  if (!raw || typeof raw !== "object") return null;
  const feet = Number(raw.feet);
  const amount = Number(raw.ward?.amount);
  const schools = Array.isArray(raw.ward?.schools) ? raw.ward.schools.filter(s => typeof s === "string" && s) : [];
  if (!(feet > 0) || !(amount > 0) || !schools.length) return null;
  return { feet, ward: { schools: [...schools], amount }, excludeOwner: raw.excludeOwner === true,
    text: typeof raw.text === "string" ? raw.text : "" };
}

/**
 * **EVERY AURA A CREATURE'S HELD SUSTAINS GIVE**, in `effects/auras.mjs#auraSourcesOf`'s shape.
 * One source a cast; the group is the spell, so one ally carries one row whoever holds it.
 *
 * @param {Array<object>} sustaining  the holder's `sustaining` flag
 * @param {{uuid: string}} holder
 * @param {(entry: object) => string|null} [imgOf]  the spell's icon, where the caller can find it
 * @returns {Array<{key: string, group: string, name: string, origin: string, img: string|null,
 *   text: string, aura: object}>}
 */
export function spellAuraSources(sustaining = [], holder = {}, imgOf = () => null) {
  if (!holder?.uuid || !Array.isArray(sustaining)) return [];
  const out = [];
  const seen = new Set();
  for (const entry of sustaining) {
    const stamp = cleanSpellAura(entry?.[SPELL_AURA_KEY]);
    if (!stamp) continue;
    const id = entry.cast ?? entry.uuid ?? entry.spellId ?? null;
    if (!id) continue;
    const key = `${holder.uuid}:${SPELL_AURA_KEY}:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      key, group: `${SPELL_AURA_KEY}:${entry.identifier ?? entry.name ?? id}`,
      name: entry.name ?? "", origin: holder.uuid, img: imgOf(entry) ?? null, text: stamp.text,
      aura: aura({ feet: stamp.feet, targets: "allies", centre: "self", excludeOwner: stamp.excludeOwner, ward: stamp.ward })
    });
  }
  return out;
}
