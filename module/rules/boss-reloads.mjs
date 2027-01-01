/**
 * **A BOSS ACTION THAT TOUCHES A RELOAD ROW** (O-792; the lead: *"These need to be fixed"*). Pure: no
 * Foundry.
 *
 * Two shapes in 14, and only two (the census in `boss-reloads.test.mjs` reads every creature's
 * abilities and Boss Actions off the pack and fails a row that names a reload, or attacks with a
 * `Reload (X)` row, with no entry here):
 *
 * - **A Boss Action that reloads a named row** (`BOSS_ACTION_RELOADS`): the Southsea Captain's
 *   **Cut and Reload** (*moves up to half its Speed without provoking an Opportunity Attack and
 *   reloads the flintlock pistol*). The ONE press does both, for ONE Boss Action: the active GM's
 *   client judges the reload and spends the point inside the press's own handler
 *   (`effects/boss-press-reload.mjs`), through the weapon door's lock and receipt, paid by the
 *   press's own claim. Nothing the asking client says is believed beyond the label, and the label
 *   is checked against the creature's own Boss Actions.
 * - **A Boss Action whose attack fires a row with no Reload paid first** (`FIRES_UNLOADED`):
 *   Willey's **Covering Fire** (*fires his rifle at once, with no Reload to pay first*). The shot
 *   is made whether the row is loaded or not, and afterwards the row is UNLOADED like any other
 *   shot (MY READING of the lead's "fix"), written through the weapon door's own shot state on the
 *   active GM's client (`effects/covering-fire.mjs`) once the attack card stands.
 *
 * Both are read by the ability's LABEL off these hand tables, never off a stored descriptor, so no
 * world's copy of the creature needs a migration (`rules/blocks.mjs#CREATURE_BLOCKS`' shape).
 */

/** The Boss Actions that reload a row as well, by label: the block row they reload, by name. */
export const BOSS_ACTION_RELOADS = Object.freeze({
  "Cut and Reload": Object.freeze({ row: "Flintlock pistol" })
});

/** The Boss Actions whose attack fires a Reload row with no Reload paid first, by label. */
export const FIRES_UNLOADED = Object.freeze({
  "Covering Fire": Object.freeze({ row: "Rifle" })
});

const lookup = (table, name) => {
  const key = String(name ?? "").trim();
  return key && Object.hasOwn(table, key) ? table[key] : null;
};

/** The row a Boss Action of this label reloads, or null. */
export function bossActionReloadOf(name) {
  return lookup(BOSS_ACTION_RELOADS, name);
}

/** The row a Boss Action of this label fires with no Reload paid first, or null. */
export function firesUnloadedOf(name) {
  return lookup(FIRES_UNLOADED, name);
}

/** The one block row whose name is this (case and spacing aside), or null where none or two are. */
export function namedAttackRow(attacks = [], name) {
  const want = String(name ?? "").trim().toLowerCase();
  if (!want) return null;
  const rows = (attacks ?? []).filter(r => String(r?.name ?? "").trim().toLowerCase() === want);
  return rows.length === 1 ? rows[0] : null;
}

/**
 * Whether a weapon's reload receipt stands open: a receipt of another version or at a stage that never closed. It is the
 * one reading every weapon door asks. An open one never stops the next shot or reload (0.21.3): the door closes it
 * first (`effects/reload-payment.mjs#settleReload`).
 *
 * @param {object|null|undefined} receipt  `flags.azeroth-rpg.reloadPayment`
 */
export function receiptPending(receipt) {
  if (!receipt) return false;
  return receipt.version !== 1 || !["paid", "fired", "refused", "reviewed", "superseded"].includes(receipt.stage);
}

/**
 * **WHAT A RELOADING BOSS ACTION DOES TO ITS ROW**, judged whole before the point is spent (D-768):
 *
 * - `reload`: Half-Actions are owed and the weapon door may take the payment; the press reloads it
 *   in full for the same one point (`owed` is how many);
 * - `none`: the press goes on and reloads nothing, saying why - `loaded` (nothing owed), `noRow`
 *   (the creature holds no such row that reloads: renamed, its Reload gone, or an 08 weapon linked
 *   to it is not equipped);
 * - `refuse`: `pending`, the weapon's state is unreadable, so the whole press is refused with nothing
 *   spent, as a reload with a Boss Action is.
 *
 * A payment or a shot nobody finished is `reload` (0.21.3): the weapon door closes it, counts its shot
 * as fired, and loads the weapon.
 *
 * @param {{current?: {cost: number|null, remaining: number|null}|null, receipt?: object|null}} o
 *   `current` is `effects/reload-state.mjs#weaponReloadState`'s answer
 * @returns {{act: "reload"|"none"|"refuse", reason: "loaded"|"noRow"|"pending"|null, owed: number}}
 */
export function pressReloadPlan({ current = null, receipt = null } = {}) {
  if (!current || current.cost === null || current.cost === undefined) return { act: "none", reason: "noRow", owed: 0 };
  if (current.remaining === null) return { act: "refuse", reason: "pending", owed: 0 };
  if (receiptPending(receipt) && current.cost > 0) return { act: "reload", reason: null, owed: Math.max(current.remaining, receipt.stage === "firing" ? current.cost : 0) };
  if (!(current.remaining > 0)) return { act: "none", reason: "loaded", owed: 0 };
  return { act: "reload", reason: null, owed: current.remaining };
}

/**
 * **WHETHER AN ATTACK CARD IS A COVERING FIRE SHOT OF THIS ROW**, read off the two cards as they
 * stand (the GM's client reads them; nothing the asker says is believed):
 *
 * - the attack card is an attack, never a Parry, posted by the asker, spoken by the creature;
 * - it was made from a card (`fromFeature.messageId`) that is a Boss Action of the same creature,
 *   whoever pressed it (MY READING: the owner may use the Boss Action and the GM press its Attack);
 * - that Boss Action's label fires a row with no Reload paid first, and the row is the one named.
 *
 * @param {{attack: object|null, from: object|null, rowName: string, userId: string,
 *   attackAuthor: string|null, attackSpeaker: boolean, fromSpeaker: boolean}} o
 *   `attack` and `from` are the cards' `flags.azeroth-rpg`; the speakers say whether each card's
 *   speaker is the creature
 * @returns {string|null}  the refusal word, or null where the shot is Covering Fire's
 */
export function coveringFireCardRefusal({ attack = null, from = null, rowName = "", userId = null, attackAuthor = null, attackSpeaker = false, fromSpeaker = false } = {}) {
  if (!attack || attack.kind !== "attack" || attack.parry) return "invalid";
  if (!userId || attackAuthor !== userId || attackSpeaker !== true) return "invalid";
  if (!from || from.kind !== "ability" || from.list !== "bossActions" || from.bossAction !== true || fromSpeaker !== true) return "invalid";
  const plan = firesUnloadedOf(from.title);
  if (!plan) return "invalid";
  if (String(plan.row).trim().toLowerCase() !== String(rowName ?? "").trim().toLowerCase()) return "invalid";
  return null;
}
