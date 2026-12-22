import {curePoisonJudgement} from './cure-poison.mjs';
import {nullifyJudgement} from './nullifier.mjs';
import {isCurse} from './curses.mjs';
import {readCleanse} from './cleanse.mjs';

export {readCleanse, cleanCleanse} from './cleanse.mjs';

/**
 * 08 §12's antivenoms and the Purification draught (D-1919, D-1945, D-2553): *End one poison*,
 * *End one poison of tier 2 or lower without a Test*, *End one poison of any tier without a Test*,
 * and *End one poison, disease or curse on you without a Test*.
 *
 * The parser stamps what each one ends on `use.cleanse` (`readCleanse`); a held copy stored
 * before the stamp is read off its note, which carries the same words.
 */
export const ANTIVENOM_NOTE = /^End one poison(?: of (?:tier \d or lower|any tier) without a Test)?\.?$/i;

/** What a Use ends: the stamp, else its note read again. */
export function cleanseOf(use) {
  if (use?.kind !== 'draught' || use.target !== 'self') return null;
  const stamped = use.cleanse;
  if (stamped && typeof stamped === 'object' && (stamped.poison || stamped.disease || stamped.curse)) {
    return {poison: stamped.poison === true, disease: stamped.disease === true, curse: stamped.curse === true,
      tier: Number.isInteger(stamped.tier) ? stamped.tier : null};
  }
  return readCleanse(use.note);
}

/** Whether a Use ends a poison, a disease or a curse through the one door (`effects/antivenom-use.mjs`). */
export function isCleanse(use) {
  return Boolean(cleanseOf(use));
}

/** An antivenom proper: it ends a poison and nothing else (the Afflictions panel's control). */
export function isAntivenom(use) {
  const c = cleanseOf(use);
  return Boolean(c?.poison && !c.disease && !c.curse);
}

/**
 * Whether one effect may be ended by this draught. A poison over the draught's tier is refused
 * (`overTier`); a poison whose tier cannot be known ends (MY READING, D-2553: the book gives a
 * tier to what it lists, and a poison with none is not shown to be over it). A curse keeps every
 * protection Dispel keeps.
 *
 * @param {object} effect  a plain snapshot
 * @param {{classification?: object|null, archmage?: Array, cleanse?: object|null, tier?: number|null}} [options]
 *   `cleanse` defaults to an antivenom's (poison, any tier); `tier` is the poison's own, read by the caller.
 */
export function antivenomJudgement(effect, options = {}) {
  const cleanse = options.cleanse ?? {poison: true, disease: false, curse: false, tier: null};
  if (cleanse.curse && isCurse(effect)) {
    const judged = nullifyJudgement(effect, {classification: {harmful: true, category: 'curse'}, archmage: options.archmage ?? []});
    return judged.ok ? {ok: true, reason: null, category: 'curse'} : judged;
  }
  // A curse the system names is never a poison or a disease, so a draught that ends no curse is
  // never offered it, not even for the GM's review (D-2553).
  if (isCurse(effect)) return {ok: false, reason: 'notPoison', category: null};
  const classification = options.classification ?? null;
  if (classification?.category === 'curse') {
    if (!cleanse.curse) return {ok: false, reason: 'notPoison', category: null};
    const judged = nullifyJudgement(effect, {classification, archmage: options.archmage ?? []});
    return judged.ok ? {ok: true, reason: null, category: 'curse'} : judged;
  }
  const result = curePoisonJudgement(effect, options);
  if (!result.ok) return result;
  if (!cleanse[result.category]) return {ok: false, reason: 'notPoison', category: null};
  if (result.category === 'poison' && cleanse.tier !== null && Number.isInteger(options.tier) && options.tier > cleanse.tier) {
    return {ok: false, reason: 'overTier', category: null};
  }
  return result;
}
