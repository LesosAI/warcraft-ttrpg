/**
 * **THE WARRIOR'S CHARGE, PRESSED BEFORE THE BLOW** (02 §7, the Warrior's level 1
 * feature; D-2540). 02: *The first time each encounter you use **Overbear** or
 * **Sunder**, it costs no Rage and grants you 1 Rage instead. You may move up to
 * your Speed in a straight line immediately before the attack it is spent on.*
 *
 * The free maneuver was built (`rules/maneuvers.mjs#maneuverCost`) and the move
 * was not, so a Warrior who ran in paid a Move's Half-Action and had none left for
 * the blow (the lead: *"When a warrior charges, it spends their half action but
 * doesn't allow an attack as part of it after their movement."*). The Combat tab's
 * Charge control pays it before the blow, in 04 Feral Charge's shape
 * (`applications/combat-actions.mjs#primeCharge`): one Move that costs no
 * Half-Action (`AzerothCombatant#grantFreeMove`), and a primed record that keeps
 * the free maneuver open for the rest of that turn.
 *
 * MY READING (O-936): the press strikes the encounter use at once, so the move is
 * not taken again each round for nothing; the primed record keeps the free
 * Overbear or Sunder for the rest of that turn although the use is spent; one
 * Charge a turn. The straight line and *immediately before the attack* are the
 * table's call (D2 §12).
 *
 * Pure: no Foundry.
 */

/** The class feature's name, as the feature sync stamps it. */
export const CHARGE_FEATURE = "Charge";

/** The actor flag holding the primed record `{combatId, round, turn}`. */
export const CHARGE_PRIMED_FLAG = "chargePrimed";

/** The once-a-turn key on the combatant's round record (`class-answers.mjs#turnMark`). */
export const CHARGE_TURN_MARK = "warrior-charge";

/** Why the Combat tab's Charge is refused, as lang keys. */
export const CHARGE_REFUSALS = Object.freeze({
  held: "AZEROTH.WarriorCharge.Refuse.NotHeld",
  fight: "AZEROTH.WarriorCharge.Refuse.NeedsFight",
  primed: "AZEROTH.WarriorCharge.Refuse.Primed",
  turn: "AZEROTH.WarriorCharge.Refuse.NotYourTurn",
  owner: "AZEROTH.WarriorCharge.Refuse.NotYours",
  uses: "AZEROTH.WarriorCharge.Refuse.NoUses",
  once: "AZEROTH.WarriorCharge.Refuse.OnceATurn"
});

/**
 * The moment a Charge is primed at, or null where there is no fight to name.
 *
 * @param {{id?: string, round?: number, turn?: number}|null} fight  a started Combat
 * @returns {{combatId: string, round: number, turn: number}|null}
 */
export function chargeMoment(fight) {
  if (!fight?.id) return null;
  const round = Math.trunc(Number(fight.round));
  const turn = Math.trunc(Number(fight.turn));
  if (!Number.isFinite(round) || !Number.isFinite(turn) || fight.turn === null || fight.turn === undefined) return null;
  return { combatId: String(fight.id), round, turn };
}

/**
 * Whether a primed record still stands: it names this fight, round and turn. A
 * record from another turn or fight is stale and is ignored.
 *
 * @param {object|null} record  the actor's `chargePrimed` flag
 * @param {object|null} now     `chargeMoment(fight)`
 */
export function chargePrimedNow(record, now) {
  if (!record || !now) return false;
  return record.combatId === now.combatId
    && Number(record.round) === now.round
    && Number(record.turn) === now.turn;
}

/**
 * Whether the next Overbear or Sunder is Charge's free one: Charge held, and
 * either a primed record standing this turn or a use left.
 *
 * @param {{held?: boolean, uses?: {per?: string, value?: number}|null, primed?: boolean}} o
 */
export function chargeFree({ held = false, uses = null, primed = false } = {}) {
  if (!held) return false;
  if (primed) return true;
  return Boolean(uses?.per) && (Number(uses?.value) || 0) > 0;
}

/**
 * **WHETHER THE COMBAT TAB MAY PRESS CHARGE NOW** (D-768's order: every refusal
 * before anything is spent). In a fight, on the character's own turn, by a
 * client that owns the combatant, with a use left, no Charge already primed this
 * turn, and none already pressed this turn.
 *
 * @param {object} o
 * @param {boolean} o.held          the Charge feature is held
 * @param {number}  o.usesLeft      its uses left
 * @param {boolean} o.inFight       a started fight holds the character
 * @param {boolean} o.onTurn        it is the character's own turn
 * @param {boolean} o.owner         this client owns the combatant
 * @param {boolean} o.primed        a primed record stands this turn
 * @param {boolean} o.turnMarkFree  the turn's Charge mark is not yet spent
 * @returns {{ok: boolean, reason: string|null}}  `reason` a `CHARGE_REFUSALS` key
 */
export function chargeJudgement({ held = false, usesLeft = 0, inFight = false, onTurn = false, owner = false, primed = false, turnMarkFree = true } = {}) {
  if (!held) return { ok: false, reason: CHARGE_REFUSALS.held };
  if (!inFight) return { ok: false, reason: CHARGE_REFUSALS.fight };
  if (primed) return { ok: false, reason: CHARGE_REFUSALS.primed };
  if (!onTurn) return { ok: false, reason: CHARGE_REFUSALS.turn };
  if (!owner) return { ok: false, reason: CHARGE_REFUSALS.owner };
  if (!turnMarkFree) return { ok: false, reason: CHARGE_REFUSALS.once };
  if (!((Number(usesLeft) || 0) > 0)) return { ok: false, reason: CHARGE_REFUSALS.uses };
  return { ok: true, reason: null };
}
