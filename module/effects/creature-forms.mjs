/**
 * **THE CREATURE'S FORMS, WRITTEN** (`rules/creature-forms.mjs` holds the law). A form is the shape system's own
 * effect, of kind `creature` (`documents/shapes.mjs#takeShape`), so the token wears the form's art and size and gets
 * its own back by every door the player shapes already use - a press, a fight's end, a GM's delete.
 */

import { CREATURE_FORMS, atMark, formPressOf, formTraitOf, quarterForm } from "../rules/creature-forms.mjs";
import { bossPressJudgement } from "../rules/boss-actions.mjs";
import { abilityKeyOf } from "../rules/animation-records.mjs";
import { AZEROTH } from "../config.mjs";
import { enrich } from "../helpers/enrich.mjs";
import { SHAPE_OPTION, leaveShape, takeShape } from "../documents/shapes.mjs";
import { bossRefusalWords, claimBossPoints } from "./boss-points.mjs";
import { roundsOrClock, untilNextTurnOrRound } from "./durations.mjs";

/** The actor flag naming the traits that have already changed this encounter. */
export const TAKEN_FLAG = "creatureFormsTaken";

const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));
const isGmHere = () => game.users?.activeGM?.isSelf === true;

/** The form this creature wears, as `{trait, form}`, or null. */
export function wornForm(actor) {
  const shape = actor?.shape ?? null;
  return shape?.kind === "creature" ? shape.forms[0]?.creature ?? null : null;
}

const takenTraits = actor => actor?.getFlag?.("azeroth-rpg", TAKEN_FLAG) ?? [];
const markTaken = (actor, trait) => actor.setFlag("azeroth-rpg", TAKEN_FLAG, [...new Set([...takenTraits(actor), trait])]);

/** The token art of the 14 entry a form wears, or null (the creature keeps its own). */
async function lookSrc(name) {
  const pack = name ? game.packs.get("azeroth-rpg.bestiary") : null;
  if (!pack) return null;
  const index = await pack.getIndex({ fields: ["prototypeToken.texture.src"] });
  return index.find(e => e.name === name)?.prototypeToken?.texture?.src ?? null;
}

const rowOf = (actor, name) => [...(actor.system.creatureAbilities ?? []), ...(actor.system.bossActions ?? [])].find(r => r.name === name) ?? null;

/** A public card for a change of shape; its `featureKey` is the trait's, so the trait's own cue plays. */
async function formCard(actor, { trait, effect, list = "creatureAbilities", index = null, bossPoints = null }) {
  const { sourceOf } = await import("../applications/roll-dialog.mjs");
  const row = rowOf(actor, trait);
  const content = await foundry.applications.handlebars.renderTemplate("systems/azeroth-rpg/templates/chat/feature-card.hbs", {
    config: AZEROTH, title: trait, subtitle: actor.name,
    effect: await enrich(row?.description ?? "", { relativeTo: actor }),
    note: effect, bossPoints, targets: [], speakerName: actor.name
  });
  const at = index ?? (actor.system[list] ?? []).findIndex(r => r.name === trait);
  return ChatMessage.create(ChatMessage.applyMode({
    speaker: ChatMessage.getSpeaker({ actor }), content,
    flags: { "azeroth-rpg": { kind: "ability", list, index: at, title: trait, source: sourceOf(actor), targets: [],
      featureKey: abilityKeyOf(trait), casting: false, success: true, creatureForm: trait } }
  }));
}

/**
 * Take a form. Judgement and payment are the caller's.
 *
 * @returns {Promise<ActiveEffect|null>}
 */
export async function takeCreatureForm(actor, trait, formId) {
  const spec = CREATURE_FORMS[trait];
  const form = spec?.forms?.[formId];
  if (!actor || !form) return null;
  const snapshot = {
    name: form.name, uuid: null, token: await lookSrc(form.look),
    // A form that states no size keeps the creature's own, and its token's footprint with it.
    size: form.size ?? actor._source.system.size,
    creature: { trait, form: formId, tint: form.tint ?? null, resize: Boolean(form.size), text: rowOf(actor, trait)?.description ?? "" }
  };
  const effect = await takeShape(actor, { kind: "creature", forms: [snapshot] });
  if (effect && spec.span) {
    const span = spec.span === "nextTurn" ? untilNextTurnOrRound(actor) : roundsOrClock(actor, spec.span);
    await effect.update(span, { [SHAPE_OPTION]: true });
  }
  return effect;
}

/** Back to its own shape. */
export async function leaveCreatureForm(actor) {
  if (!wornForm(actor)) return null;
  return leaveShape(actor);
}

/** Which form, off the system's one chooser: its own shape first. Null where cancelled or unchanged. */
async function chooseForm(actor, trait, worn) {
  const spec = CREATURE_FORMS[trait];
  const rows = [{ key: "own", name: t("AZEROTH.CreatureForm.Own"), tag: "", description: "" },
    ...Object.entries(spec.forms).map(([key, f]) => ({ key, name: f.name, tag: "", description: "" }))]
    .filter(r => r.key !== (worn?.form ?? "own"));
  const chosen = await game.system.azeroth.workflows.chooseOption(actor, rows, null, {
    label: "AZEROTH.CreatureForm.Pick", prompt: t("AZEROTH.CreatureForm.PickPrompt", { name: actor.name })
  });
  return chosen?.key ?? null;
}

/**
 * **THE USE OF A FORM-CHANGING ROW** (`workflows.useAbility` hands it here): judged, paid with the row's own action,
 * use or Boss Action points, then the shape and its card.
 *
 * @returns {Promise<object|null>}
 */
export async function useCreatureForm({ actor, list = "creatureAbilities", index = 0 } = {}) {
  const row = actor?.system?.[list]?.[index] ?? null;
  const press = row ? formPressOf(actor.system, row.name) : null;
  if (!press?.direct) return null;
  const trait = press.trait;
  const spec = CREATURE_FORMS[trait];
  const worn = wornForm(actor);
  const health = actor.system.health;

  // 1. Where it is going; a refusal costs nothing.
  let to;
  if (spec.way === "choose") to = await chooseForm(actor, trait, worn);
  else if (spec.way === "toggle") to = worn ? "own" : Object.keys(spec.forms)[0];
  else if (spec.way === "quarters") to = quarterForm(health) ?? "own";
  else if (spec.way === "opens") to = worn ? "own" : Object.keys(spec.forms)[0];
  else to = Object.keys(spec.forms)[0];
  if (!to) return null;
  if (to === (worn?.form ?? "own")) {
    ui.notifications?.warn(t("AZEROTH.CreatureForm.Already", { name: actor.name, form: spec.forms[to]?.name ?? t("AZEROTH.CreatureForm.Own") }));
    return null;
  }

  // 2. A use left, then the points or the action.
  const uses = row.automation?.uses ?? null;
  const max = uses?.max ?? 0;
  const left = max > 0 ? uses.value ?? max : null;
  if (max > 0 && left <= 0) {
    ui.notifications?.warn(t("AZEROTH.Feature.NoUses", { name: row.name }));
    return null;
  }
  let bossPoints = null;
  if (list === "bossActions") {
    const judged = bossPressJudgement({ points: actor.system?.bossPoints ?? {}, cost: row.cost ?? 1 });
    if (!judged.ok) {
      ui.notifications?.warn(bossRefusalWords(actor, row, judged));
      return null;
    }
    const claimed = await claimBossPoints(actor, row);
    if (!claimed.ok) return null;
    bossPoints = { cost: claimed.cost, left: claimed.left, max: actor.system?.bossPoints?.max ?? null };
  } else {
    const action = to === "own" && Object.hasOwn(spec, "leaveAction") ? spec.leaveAction : spec.action ?? null;
    if (action && !await game.system.azeroth.workflows.spendTurnBudget(actor, action)) return null;
  }
  if (max > 0) {
    const rows = foundry.utils.deepClone(actor.system.toObject()[list] ?? []);
    rows[index].automation.uses.value = Math.max(0, left - 1);
    await actor.update({ [`system.${list}`]: rows });
  }

  // 3. The shape. A form taken by hand counts as taken, so its own Health mark does not take it again.
  if (spec.way === "health" || (spec.way === "opens" && to === "own")) await markTaken(actor, trait);
  const done = to === "own" ? await leaveCreatureForm(actor) : await takeCreatureForm(actor, trait, to);
  if (!done) return null;
  return formCard(actor, { trait, list, index, bossPoints,
    effect: to === "own" ? t("AZEROTH.CreatureForm.Left", { name: actor.name })
      : t("AZEROTH.CreatureForm.Took", { name: actor.name, form: spec.forms[to].name }) });
}

/** What a Health change does to a form, on the active GM's client. */
async function followHealth(actor) {
  const trait = formTraitOf(actor.system);
  if (!trait) return;
  const spec = CREATURE_FORMS[trait];
  const health = actor.system.health;
  // A creature at 0 changes no more.
  if (!(health?.value > 0)) return;
  const worn = wornForm(actor);
  if (spec.way === "health") {
    if (worn || takenTraits(actor).includes(trait) || !atMark(spec.at, health)) return;
    await markTaken(actor, trait);
    const to = Object.keys(spec.forms)[0];
    if (await takeCreatureForm(actor, trait, to)) await formCard(actor, { trait, effect: t("AZEROTH.CreatureForm.Took", { name: actor.name, form: spec.forms[to].name }) });
    return;
  }
  if (spec.way === "quarters") {
    const to = quarterForm(health);
    if ((worn?.form ?? null) === to) return;
    const done = to ? await takeCreatureForm(actor, trait, to) : await leaveCreatureForm(actor);
    if (done) await formCard(actor, { trait, effect: to ? t("AZEROTH.CreatureForm.Took", { name: actor.name, form: spec.forms[to].name })
      : t("AZEROTH.CreatureForm.Left", { name: actor.name }) });
    return;
  }
  if (spec.way === "opens") {
    if (takenTraits(actor).includes(trait) || !atMark(spec.at, health)) return;
    await markTaken(actor, trait);
    await leaveCreatureForm(actor);
    await formCard(actor, { trait, effect: t(spec.cast ? "AZEROTH.CreatureForm.Shed" : "AZEROTH.CreatureForm.Left", { name: actor.name, spell: spec.cast }) });
    castOnShed(actor, trait, spec.cast);
  }
}

/**
 * *And casts Psychic Scream without paying its Mana*, through the one free cast's door. Not awaited: its roll dialog
 * waits on the GM, and this creature's other changes of shape must not wait with it.
 */
function castOnShed(actor, trait, name) {
  if (!name) return;
  import("../applications/actions.mjs")
    .then(({ castFreeSpell }) => castFreeSpell(actor, name, { by: trait }))
    .catch(err => console.warn("azeroth-rpg | the free cast as a shape was shed failed", err));
}

/** A creature that begins the fight in a borrowed body puts it on as the fight starts. */
async function openFight(actor) {
  const trait = actor ? formTraitOf(actor.system) : null;
  const spec = trait ? CREATURE_FORMS[trait] : null;
  if (spec?.way !== "opens" || wornForm(actor) || takenTraits(actor).includes(trait) || atMark(spec.at, actor.system.health)) return;
  await takeCreatureForm(actor, trait, Object.keys(spec.forms)[0]);
}

/** *Once per encounter*: the form trait's own use comes back when its fight ends. */
async function refillFormUse(actor, trait) {
  for (const list of ["creatureAbilities", "bossActions"]) {
    const rows = foundry.utils.deepClone(actor.system.toObject()[list] ?? []);
    const uses = rows.find(r => r.name === trait)?.automation?.uses;
    if (uses?.per !== "encounter" || !(uses.value < uses.max)) continue;
    uses.value = uses.max;
    await actor.update({ [`system.${list}`]: rows });
  }
}

/** *Until the end of the encounter*: every form ends with its fight, and may be taken again in the next. */
async function closeFight(actor) {
  const trait = actor ? formTraitOf(actor.system) : null;
  if (!trait) return;
  await leaveCreatureForm(actor);
  if (takenTraits(actor).length) await actor.unsetFlag("azeroth-rpg", TAKEN_FLAG);
  await refillFormUse(actor, trait);
}

/** One creature's changes, one at a time: two blows in one batch take a form once. */
const queues = new Map();
function queued(actor, work) {
  const key = actor.uuid;
  const next = (queues.get(key) ?? Promise.resolve()).then(() => work(actor))
    .catch(err => console.warn("azeroth-rpg | creature form", err));
  queues.set(key, next);
  next.then(() => { if (queues.get(key) === next) queues.delete(key); });
  return next;
}

/** Registered at init. */
export function registerCreatureFormHooks() {
  Hooks.on("updateActor", (actor, changed) => {
    if (!isGmHere() || actor.type !== "npc" || !foundry.utils.hasProperty(changed, "system.health.value")) return;
    queued(actor, followHealth);
  });
  Hooks.on("updateCombat", (combat, changes) => {
    if (!isGmHere() || changes?.round !== 1 || !combat?.started) return;
    for (const c of combat.combatants) if (c.actor?.type === "npc") queued(c.actor, openFight);
  });
  Hooks.on("createCombatant", combatant => {
    if (!isGmHere() || !combatant?.parent?.started || combatant.actor?.type !== "npc") return;
    queued(combatant.actor, openFight);
  });
  Hooks.on("deleteCombat", combat => {
    if (!isGmHere()) return;
    for (const c of combat.combatants) if (c.actor?.type === "npc") queued(c.actor, closeFight);
  });
  // A Boss Action that also changes the shape (The Bear Roars), read off its card.
  Hooks.on("createChatMessage", message => {
    const flags = message.flags?.["azeroth-rpg"];
    if (!isGmHere() || flags?.kind !== "ability" || flags.list !== "bossActions") return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    const press = actor?.type === "npc" ? formPressOf(actor.system, flags.title) : null;
    if (!press || press.direct) return;
    queued(actor, async a => { if (wornForm(a)?.form !== press.form) await takeCreatureForm(a, press.trait, press.form); });
  });
}
