/**
 * **WHAT A DRAUGHT ENDS, READ OFF ITS WORDS** (08 §12; D-2553). Pure and import-free, so the
 * descriptor reader (`consumables.mjs#seedUse`) and the door's judgement (`antivenom.mjs`) share it.
 *
 * *End one poison*, *End one poison of tier 2 or lower without a Test*, *End one poison of any
 * tier without a Test*, *End one poison, disease or curse on you without a Test*.
 */
const CLEANSE = /^End one ((?:poison|disease|curse)(?:(?:, | or )(?:poison|disease|curse))*)(?: on you)?(?: of (?:tier (\d+) or lower|any tier))?(?: without a Test)?\.?$/i;

/**
 * What one Effect run says the draught ends, or null where it says none of it.
 *
 * @param {string} text
 * @returns {{poison: boolean, disease: boolean, curse: boolean, tier: number|null}|null}
 */
export function readCleanse(text) {
  const m = CLEANSE.exec(String(text ?? "").replace(/\*/g, "").replace(/\s+/g, " ").trim());
  if (!m) return null;
  const words = m[1].toLowerCase();
  return { poison: /poison/.test(words), disease: /disease/.test(words), curse: /curse/.test(words), tier: m[2] ? Number(m[2]) : null };
}

/** A stored cleanse made valid, only the keys present (CLAUDE.md §15). A non-object is none. */
export function cleanCleanse(raw) {
  if (!raw || typeof raw !== "object") return null;
  const out = {};
  for (const k of ["poison", "disease", "curse"]) if (k in raw) out[k] = raw[k] === true;
  if ("tier" in raw) out.tier = Number.isInteger(raw.tier) && raw.tier > 0 ? raw.tier : null;
  return out;
}
