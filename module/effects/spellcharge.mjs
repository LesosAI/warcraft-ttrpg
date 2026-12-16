/**
 * The Spellbreaker's Spellcharge at the table: the pick a cost that names no school asks for (02 §7, *A cost
 * that names no school takes any points you choose*), through the one chooser (`workflows.chooseOption`,
 * D-673), and the spend that takes exactly the points picked through the one pool door
 * (`documents/pool-writes.mjs#adjustPool`). The law is `rules/spellcharge.mjs`.
 *
 * A door that pays a cost in Spellcharge and names no school (Parry, a maneuver, Control Magic's upkeep) asks
 * `pickSpellcharge` before it pays and hands the answer to `adjustPool` as its `pick`; a door that does not
 * ask gets the rules module's fallback (MY READING: from the school holding the most).
 */

import { AZEROTH } from "../config.mjs";
import { SPELLCHARGE, pickFromRows, pickRows } from "../rules/spellcharge.mjs";

/**
 * Ask which points to spend. Answers the exact `{school: count}` record, or null where the dialog was
 * dismissed or the character holds fewer points than the cost (nothing to choose between).
 *
 * @param {Actor} actor
 * @param {number} n  the cost in points
 * @param {{item?: object|null, label?: string, choose?: Function}} [o]  `choose` replaces the chooser (tests)
 * @returns {Promise<object|null>}
 */
export async function pickSpellcharge(actor, n, { item = null, label = "AZEROTH.Spellcharge.Pick.Spend", choose = null } = {}) {
  const cost = Math.max(0, Math.trunc(Number(n) || 0));
  if (!actor || cost < 1) return null;
  const pool = (actor.system?.momenta ?? []).find(p => p?.name === SPELLCHARGE) ?? null;
  if (!pool) return null;
  const rows = pickRows(pool.schools ?? null, Number(pool.value) || 0);
  if (rows.length < cost) return null;
  const options = rows.map(row => ({
    id: row.id,
    school: row.school,
    name: game.i18n.format("AZEROTH.Spellcharge.Point", { school: game.i18n.localize(AZEROTH.schools[row.school]) }),
    description: ""
  }));
  // Every point held is offered; with exactly the cost held there is nothing to choose, and every row is the answer.
  if (rows.length === cost) return pickFromRows(options);
  const chooser = choose ?? (await import("../dice/workflows.mjs")).chooseOption;
  const subject = item ?? { id: `spellcharge-${actor.id}`, name: game.i18n.localize("AZEROTH.Pool.Spellcharge") };
  const picked = await chooser(subject, options, null, {
    label,
    prompt: game.i18n.format("AZEROTH.Spellcharge.Pick.Prompt", { n: cost }),
    max: cost
  });
  const chosen = Array.isArray(picked) ? picked : (picked ? [picked] : []);
  return chosen.length === cost ? pickFromRows(chosen) : null;
}

/**
 * Pick, then spend exactly the points picked through the one pool door. Answers `adjustPool`'s result, or
 * `{ok: false, reason: "dismissed"}` where nothing was picked.
 *
 * @param {Actor} actor
 * @param {number} n
 * @param {object} [o]  passed to `pickSpellcharge`
 */
export async function spendPickedSpellcharge(actor, n, o = {}) {
  const pick = await pickSpellcharge(actor, n, o);
  if (!pick) return { ok: false, reason: "dismissed" };
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  return adjustPool(actor, { kind: "momentum", name: SPELLCHARGE }, -Math.trunc(Number(n) || 0), { need: true, pick });
}
