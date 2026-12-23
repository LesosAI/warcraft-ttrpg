/**
 * **THE RANGER'S ASPECTS ON THE ROLL DIALOG** (02's Aspect of the Beast; 04's
 * Steady Aim and Longshot clauses; the Rogue, Druid and Ranger rework). One
 * reader the dialog asks (`applications/roll-dialog.mjs#prepareRoll`), which
 * answers the lines to add and the ones a clause takes off:
 *
 * - the Beast's trail Boon (*you have a Boon on Tests to follow a trail while
 *   it is within 30 feet*): a JUDGEMENT line on a Survival Test, because whether
 *   the Test follows a trail is the table's call (D2 §12); 04's Track names the
 *   Survival Test as the one that follows a trail. Offered where the companion
 *   stands within 30 feet, or where that cannot be measured (MY READING);
 * - Steady Aim at rank 2 under the Hawk (*the Boon from Steady applies to every
 *   ranged attack you make that turn*): once Steady was ticked on a ranged
 *   attack this turn (`steady-aim@<turn>` on the round's record), every later
 *   ranged attack that turn draws an AUTOMATIC line in its place;
 * - Longshot at rank 2 under the Hawk (*your ranged attacks ignore the Bane for
 *   long range*): the long-range line comes off and a named line says why;
 * - the Wild's Boon on a Body Resilience Test whose door did not say it is
 *   against a poison or a disease: the table's line.
 */

import { turnMark } from "../rules/class-answers.mjs";
import { boundOf } from "../documents/bound.mjs";
import { feetApart } from "../canvas/footprints.mjs";
import { aspectOn, clauseOn, wildLaidOn } from "./ranger-aspects.mjs";

/** The round-record mark Steady ticked on a ranged attack leaves (Steady Aim's clause). */
export const STEADY_AIM_MARK = "steady-aim";

/** The attack's range as the clauses read it: a throw is made at range (MY READING). */
export function atRange(rangeKind) {
  return rangeKind === "ranged" || rangeKind === "thrown";
}

/** The combatant's round record's marks this round, and the fight's turn. */
function roundOf(actor) {
  const fight = actor?.activeFight?.() ?? null;
  const combatant = fight?.getCombatantsByActor?.(actor)?.[0] ?? null;
  if (!fight || !combatant) return null;
  const record = combatant.getFlag?.("azeroth-rpg", "round") ?? {};
  return { fight, combatant, used: record?.number === fight.round ? (record.once ?? []) : [] };
}

/** Whether Steady was ticked on a ranged attack this turn (its mark stands). */
export function steadyAimStands(actor) {
  const round = roundOf(actor);
  if (!round) return false;
  return turnMark(STEADY_AIM_MARK, round.fight.turn, round.used) === null;
}

/**
 * **STEADY AIM UNDER THE HAWK, MARKED** (04: *At rank 2, while you hold the Aspect of the Hawk, the Boon from Steady
 * applies to every ranged attack you make that turn*): an attack made at range with the dialog's Steady line ticked
 * leaves `steady-aim@<turn>` on the combatant's round record, which `steadyAimStands` reads for the turn's later
 * attacks. Answers whether it was written. In a fight only: out of one there is no turn to hold it.
 */
export async function markSteadyAim(actor, { rangeKind = null, chosen = [] } = {}) {
  if (!(chosen ?? []).includes("steady") || !atRange(rangeKind) || !clauseOn(actor, "steady-aim")) return false;
  const round = roundOf(actor);
  if (!round) return false;
  const mark = turnMark(STEADY_AIM_MARK, round.fight.turn, round.used);
  if (!mark) return false;
  return (await round.combatant.markRoundOnce(mark))?.added === true;
}

/** The companion's distance in feet, or null where it cannot be measured. */
function companionFeet(actor) {
  const companion = boundOf(actor, "companion")?.[0] ?? null;
  if (!companion) return undefined;
  const mine = actor.getActiveTokens?.()?.[0]?.document ?? null;
  const theirs = companion.getActiveTokens?.()?.[0]?.document ?? null;
  if (!mine || !theirs || mine.parent?.id !== theirs.parent?.id) return null;
  const feet = feetApart(mine, theirs);
  return typeof feet === "number" && Number.isFinite(feet) ? feet : null;
}

/**
 * The lines. `drop` names automatic lines a clause takes off.
 *
 * @param {Actor} actor
 * @param {{kind?: string, skill?: string|null, rangeKind?: string|null, parry?: boolean}} o
 * @returns {{automatic: object[], judgement: object[], drop: string[], dropJudgement: string[]}}
 */
export function rangerDialogLines(actor, { kind = null, skill = null, rangeKind = null, parry = false, resilience = null, boonNames = [] } = {}) {
  const out = { automatic: [], judgement: [], drop: [], dropJudgement: [] };
  const name = key => game.i18n.localize(`AZEROTH.Aspect.Name.${key}`);
  // **THE WILD ON ANY BODY RESILIENCE TEST** (*a Boon on Body Resilience Tests against poison and disease*): on a
  // creature the aura reaches, a Test whose door does not say it is against a poison or a disease takes the Boon
  // as the table's line (Field Brews' rule, D2 §12). A card that says so hands it in named (`dice/chat.mjs`).
  if (kind === "resilience" && resilience === "body" && wildLaidOn(actor) && !(boonNames ?? []).includes(name("wild"))) {
    out.judgement.push({ id: "aspect-wild-poison", label: "AZEROTH.Aspect.Line.Wild", name: name("wild"),
      boons: 1, banes: 0, modifier: 0, checked: false });
  }
  if (actor?.type !== "character") return out;
  if (kind === "skill" && skill === "survival" && aspectOn(actor, "beast")) {
    const feet = companionFeet(actor);
    if (feet !== undefined && (feet === null || feet <= 30)) {
      out.judgement.push({ id: "aspect-beast-trail", label: "AZEROTH.Aspect.Line.Trail", name: name("beast"),
        boons: 1, banes: 0, modifier: 0, checked: false });
    }
  }
  if (kind === "attack" && !parry && atRange(rangeKind)) {
    const steadyAim = clauseOn(actor, "steady-aim");
    if (steadyAim && steadyAimStands(actor)) {
      out.automatic.push({ id: "steady-aim-aspect", label: "AZEROTH.Aspect.Line.SteadyAim", name: `${name("hawk")} (Steady Aim)`,
        boons: 1, banes: 0, modifier: 0, checked: true });
      // The Boon is the Steady line's own; the judgement line would add a second.
      out.dropJudgement.push("steady");
    }
    if (clauseOn(actor, "longshot")) out.drop.push("longRange");
  }
  return out;
}

/**
 * Lays the lines into the dialog's situational lists: the drops first, then
 * the new lines, and a named line for a long-range Bane Longshot took off.
 */
export function applyRangerLines(situational, lines) {
  if (!situational || !lines) return;
  const name = key => game.i18n.localize(`AZEROTH.Aspect.Name.${key}`);
  if (lines.drop.includes("longRange") && situational.automatic.some(l => l.id === "longRange")) {
    situational.automatic = situational.automatic.filter(l => l.id !== "longRange");
    situational.automatic.push({ id: "longshot-aspect", label: "AZEROTH.Aspect.Line.Longshot", name: `${name("hawk")} (Longshot)`,
      boons: 0, banes: 0, modifier: 0, checked: true });
  }
  if (lines.dropJudgement.length) situational.judgement = situational.judgement.filter(l => !lines.dropJudgement.includes(l.id));
  situational.automatic.push(...lines.automatic);
  situational.judgement.push(...lines.judgement);
}
