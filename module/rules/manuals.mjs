/**
 * 14's Manuals (D-2553). Pure, no Foundry imports (CLAUDE.md §3).
 *
 * *Grants.* N XP *toward one skill*; *A manual cannot be read twice and cannot
 * be sold once read*; *It takes a week of downtime and is consumed.*
 *
 * - The Use asks which skill, and the XP is earmarked for it
 *   (`flags.azeroth-rpg.skillXp.<key>`, read by `xp.mjs#skillPurse`): only a
 *   Rank of that skill may spend it.
 * - The reader keeps a record of every manual read, keyed by the manual's
 *   identifier (`flags.azeroth-rpg.manualsRead.<key>`), and a second read of
 *   the same manual is refused in words. MY READING: *cannot be read twice*
 *   binds the reader, so another copy of a manual you have read teaches you
 *   nothing, and somebody else may still read it.
 * - *Consumed* is the Use's own mark-off, so a read manual is gone and there is
 *   nothing left to sell.
 * - The week of downtime is the table's: nothing here moves the world's clock
 *   (MY READING; 05 §16's rest is the only span the clock is moved by).
 */

/** The actor flag that records each manual read. */
export const MANUALS_READ_FLAG = "manualsRead";

/** The actor flag that holds the XP earmarked by skill. */
export const SKILL_XP_FLAG = "skillXp";

/** A manual's Use: a grant of XP toward one skill. */
export function isSkillManual(use) {
  return use?.kind === "grant" && use?.toward === "skill" && Number(use?.xp) > 0;
}

/** The key a read is recorded by: the identifier, else the name made a slug. */
export function manualKey(item) {
  const id = item?.system?.identifier;
  if (typeof id === "string" && id.trim()) return id.trim();
  return String(item?.name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/**
 * Why this reader may not read this manual, or null. `notCharacter`: a
 * creature keeps no XP. `read`: the reader has read it before.
 */
export function manualRefusal({ use, key, read = {}, character = true } = {}) {
  if (!isSkillManual(use)) return null;
  if (character !== true) return "notCharacter";
  if (key && read && typeof read === "object" && read[key]) return "read";
  return null;
}

/** The lang key a refusal is said in. */
export const MANUAL_REFUSAL_KEY = Object.freeze({
  notCharacter: "AZEROTH.Use.Manual.NotCharacter",
  read: "AZEROTH.Use.Manual.AlreadyRead"
});

/**
 * The writes a manual read makes, as one update: the XP earned, the skill's
 * earmark raised, and the record of the read.
 */
export function manualWrites({ use, key, skill, earned = 0, earmarks = {} } = {}) {
  const xp = Math.trunc(Number(use?.xp)) || 0;
  const own = Math.trunc(Number(earmarks?.[skill])) || 0;
  return {
    "system.xp.earned": (Math.trunc(Number(earned)) || 0) + xp,
    [`flags.azeroth-rpg.${SKILL_XP_FLAG}.${skill}`]: Math.max(0, own) + xp,
    [`flags.azeroth-rpg.${MANUALS_READ_FLAG}.${key}`]: { skill, xp }
  };
}
