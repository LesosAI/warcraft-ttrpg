/**
 * **THE POTION OF PETRIFICATION** (08 §12: *You cannot be harmed, move or act for one minute*;
 * D-2553). Pure: it reads plain effects and the world's time and writes nothing.
 *
 * None of the three states that already shut a creature away matched the sentence: Ice Block and
 * N'Zoth's Maw refuse every door including a friend's heal and targeting, and Dispersion lets the
 * creature move at half its Speed. So the drink lays its own state through the special-equipment
 * door (`specialEquipment.state === "petrified"`, `rules/special-equipment.mjs#stateEntryOf`), for
 * the minute its words give, and these refusals read it:
 *
 *   - `damage` and `condition`: *cannot be harmed*. Every damage door, and every condition a door
 *     lays, is refused in words.
 *   - `healing`: refused too (MY READING, D-2553, O-956: a creature turned to stone takes no heal;
 *     the sentence says *harmed* only, so the lead may rule a heal lands).
 *   - `move`: the creature's own movement. A creature moved by something else is not moving, so a
 *     forced move is not refused (MY READING, D-2553).
 *   - `attack`, `cast`, `gear`, `use` and `reaction`: *act*.
 *
 * The span ends with the effect (core's expiry, `CONFIG.ActiveEffect.expiryAction`), and the GM may
 * delete it by hand as any effect.
 */
import { activeEquipmentEffects, equipmentState } from "./special-equipment.mjs";

/** The state key the parser stamps and the effect carries. */
export const PETRIFIED = "petrified";
/** The operations the state refuses. */
export const PETRIFIED_OPS = Object.freeze(["damage", "condition", "healing", "move", "attack", "cast", "gear", "use", "reaction"]);
/** The words each refusal says, as `lang/en.json` keys. */
export const PETRIFIED_REASON = Object.freeze({
  damage: "AZEROTH.Petrified.Harm",
  condition: "AZEROTH.Petrified.Harm",
  healing: "AZEROTH.Petrified.Heal",
  move: "AZEROTH.Petrified.Move",
  attack: "AZEROTH.Petrified.Act",
  cast: "AZEROTH.Petrified.Act",
  gear: "AZEROTH.Petrified.Act",
  use: "AZEROTH.Petrified.Act",
  reaction: "AZEROTH.Petrified.Act"
});

/**
 * The petrifying effect a creature holds, or null.
 *
 * @param {Iterable<object>} effects  plain or live effects
 * @param {number|null} [now]         the world's time, or null to trust the effect's own expiry
 */
export function petrifiedEffect(effects = [], now = null) {
  return activeEquipmentEffects(effects, now).find(e => equipmentState(e)?.state === PETRIFIED) ?? null;
}

/**
 * The refusal one operation meets on a petrified creature, as a lang key, or null.
 *
 * @param {Iterable<object>} effects
 * @param {string} op  one of `PETRIFIED_OPS`
 * @param {number|null} [now]
 * @returns {string|null}
 */
export function petrifiedRefusal(effects, op, now = null) {
  if (!PETRIFIED_OPS.includes(op)) return null;
  return petrifiedEffect(effects, now) ? PETRIFIED_REASON[op] : null;
}
