/**
 * **A RESILIENCE TEST NO DIALOG ASKED COUNTS WHAT A SKIPPED DIALOG WOULD** (O-955; D-2555). Pure: no
 * Foundry imports (CLAUDE.md section 3).
 *
 * `workflows.rollResilience` is the bare Resilience Test about sixty doors call: a creature's ability
 * that forces a Test (Chilled, Demoralizing Roar, Dire Growl and their kin), a brew drunk by somebody
 * who did not make it, the Demon Hunter's rest. None of them opens the roll dialog, so before D-2555
 * the Test drew no situational line at all: a laid Boon (Chimaerok Heart Roast's, a Blessing), an
 * aura's Boon, a brew's line and the roller's own Banes (Fatigue, Poisoned) never reached it, while the
 * same Test through the dialog took every one.
 *
 * The seam is inside `rollResilience` and nowhere else: where the caller handed no dialog choice (no
 * `chosen` list), it asks `roll-dialog.mjs#defaultChoice`, the choice a skipped dialog makes (D-601:
 * the automatic lines on, every judgement line off, nothing paid), and lays it over the caller's
 * arguments exactly as `actions.mjs#rollWithDialog` lays a skipped dialog's choice. A caller that went
 * through the dialog hands its `chosen` list, and the seam adds nothing, so no line is counted twice.
 * A one-shot laid Boon is spent after the die by `rollTest`'s own `spendLaidBoons`, as on every path.
 */

/** Whether the caller already went through the roll dialog (or its skipped choice): it hands `chosen`. */
export function dialogAsked(rest = {}) {
  return Array.isArray(rest?.chosen);
}

/**
 * The spec `defaultChoice` reads for a bare Resilience Test: the Test, its DC where the caller names
 * one, no targets (the roller is resisting, and who the user has targeted is nothing to it), and what
 * the caller knows the Test resists and lays on it.
 *
 * @param {string} resilience
 * @param {object} rest  the caller's own arguments
 */
export function skippedResilienceSpec(resilience, rest = {}) {
  return {
    kind: "resilience",
    resilience,
    dc: rest?.dc ?? null,
    targets: [],
    ...(Array.isArray(rest?.against) ? { against: rest.against } : {}),
    ...(rest?.talentBanes?.banes > 0 ? { talentBanes: rest.talentBanes } : {}),
    ...(rest?.talentBoons?.boons > 0 ? { talentBoons: rest.talentBoons } : {})
  };
}

const count = v => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * **LAY A SKIPPED DIALOG'S CHOICE OVER A BARE TEST'S ARGUMENTS**, as `rollWithDialog` lays it: the
 * Boons and Banes the automatic lines counted (added to any the caller named), the ticked ids, the
 * circumstance row, and the equipment and provision claims the lines were prepared with (so `rollTest`
 * counts the worn lines once, `equipmentPrepared`). A flat modifier from a checked line is a modifier
 * row of its own, `AZEROTH.Dialog.Circumstance`, the dialog's label. The DC, the targets and the
 * source stay the caller's.
 *
 * @param {object} rest    the caller's own arguments
 * @param {object} choice  `defaultChoice`'s answer
 * @returns {{args: object, modifier: {label: string, value: number}|null}}
 */
export function mergeSkippedChoice(rest = {}, choice = null) {
  if (!choice || typeof choice !== "object") return { args: {}, modifier: null };
  const args = {
    boons: count(rest?.boons) + count(choice.boons),
    banes: count(rest?.banes) + count(choice.banes),
    chosen: Array.isArray(choice.chosen) ? [...choice.chosen] : [],
    provenanceExtra: [...(Array.isArray(rest?.provenanceExtra) ? rest.provenanceExtra : []), ...(Array.isArray(choice.provenanceExtra) ? choice.provenanceExtra : [])],
    equipmentPrepared: choice.equipmentPrepared === true,
    equipmentTestIds: choice.equipmentTestIds ?? null,
    provisionTestIds: choice.provisionTestIds ?? null
  };
  const flat = Math.trunc(Number(choice.modifier));
  return { args, modifier: Number.isFinite(flat) && flat !== 0 ? { label: "AZEROTH.Dialog.Circumstance", value: flat } : null };
}
