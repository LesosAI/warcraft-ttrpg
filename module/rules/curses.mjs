/**
 * **WHAT A CURSE IS, FOR A DOOR THAT ENDS ONE** (08 §12's Purification draught: *End one poison,
 * disease or curse on you without a Test*; D-2553). Pure: it reads a plain effect snapshot and
 * nothing else.
 *
 * MY READING (D-2553): a curse is what the book names one. That is:
 *   - a blood curse (`flags.azeroth-rpg.bloodCurse`, 02 §7 and 07's thirteen sources, D-1210);
 *   - an effect a system door marked `curse: true` (Ancient Hysteria, the Bleakheart, the
 *     Vilebranch shrink);
 *   - a Bane laid by a source named *Curse* or *Curse of ...* (02's **Curse of the Nether**, whose
 *     old name was *Curse*);
 *   - a lasting spell laid from its card whose spell is named *Curse of ...* (07's Curse of Agony,
 *     Weakness, Tongues, the Elements, Exhaustion, Doom and Ruin).
 * Nothing is read off a free name a GM typed: an effect carries a system flag or it is no curse.
 */

/** *Curse*, or *Curse of* and a name: the book's own word at the head of the name. */
export const CURSE_NAME = /^Curse(?: of \S.*)?$/;
/** The same, as a slug (`curse`, `curse-of-agony`). */
export const CURSE_IDENTIFIER = /^curse(?:-of-[a-z0-9-]+)?$/;

/**
 * Whether one plain effect is a curse.
 *
 * @param {object|null} effect  a plain snapshot: `{flags: {"azeroth-rpg": {...}}}`
 * @returns {boolean}
 */
export function isCurse(effect) {
  const f = effect?.flags?.["azeroth-rpg"];
  if (!f || typeof f !== "object") return false;
  if (f.bloodCurse && typeof f.bloodCurse === "object") return true;
  if (f.curse === true) return true;
  const bane = f.laidBane;
  if (bane && typeof bane === "object" && CURSE_NAME.test(String(bane.source ?? "").trim())) return true;
  // A lasting spell laid from its card names its spell and its identifier (`dice/chat.mjs`, D-657).
  if (typeof f.spellName === "string" && CURSE_NAME.test(f.spellName.trim())) return true;
  if (typeof f.spell === "string" && typeof f.identifier === "string" && CURSE_IDENTIFIER.test(f.identifier)) return true;
  return false;
}
