/**
 * **THE SYSTEM'S OWN SETTINGS ON A SCENE** (the immersion plan's shared groundwork; D-2590): one
 * fieldset at the foot of the Misc tab of core's Scene Configuration, through `renderSceneConfig`.
 *
 * Core's form saves it: an input named `flags.azeroth-rpg.*` is read by the same submit as every
 * other. **`ROWS` is where a later row goes**: `build` is handed the scene and the form and answers
 * the row's elements; its `sync`, where it has one, is run again when the scene changes under an open form.
 *
 * A form left open while the clock moves would hand back an old darkness, so the clock's own writes
 * are copied into its two sliders, unless the GM has moved one and not saved it. And core's fade draws
 * the stored scene again at every frame, so what an open form is previewing is laid back over it.
 *
 * **Regional colour** (D-2595 to D-2597) fills core's own inputs on the Environment tab and previews
 * them through core's own door; nothing is written until the GM presses Save. The row has no `sync`: a
 * scene's update may never move what the GM has chosen and not saved.
 */

import { AZEROTH } from "../config.mjs";
import { CLOCK_FLAG, CLOCK_WRITE, resumeClock, sceneClock } from "../effects/daylight.mjs";
import { unsavedFields } from "../rules/daylight.mjs";
import { LIVING_FLAG, livingOf } from "../rules/living-scenes.mjs";
import { PERCEPTIONS_FLAG, perceptionsState } from "../rules/perceptions.mjs";
import { MOOD_FIELDS, judgeMoodUpdate, moodEnvironment, moodFieldsOf, shownMood } from "../rules/scene-moods.mjs";

const NS = "azeroth-rpg";
const MOOD_FLAG = "mood";
const FIELDSET = "azeroth-scene-settings";

const t = key => game.i18n.localize(key);

function element(tag, { className = "", text = "" } = {}) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

/** **Follows the clock**, and the words and the button a held scene adds. */
function followsRow(scene, app) {
  const field = new foundry.data.fields.BooleanField({
    label: "AZEROTH.Daylight.Follows.Label", hint: "AZEROTH.Daylight.Follows.Hint"
  });
  const group = field.toFormGroup({ localize: true, rootId: app.id }, {
    name: `flags.${NS}.${CLOCK_FLAG}.follows`, value: sceneClock(scene).follows
  });
  const held = element("div", { className: "form-group azeroth-clock-held" });
  held.append(element("label", { text: t("AZEROTH.Daylight.Held.Label") }));
  const fields = element("div", { className: "form-fields" });
  const button = element("button", { text: t("AZEROTH.Daylight.Held.Resume") });
  button.type = "button";
  button.dataset.clockResume = "";
  button.addEventListener("click", () => { void resumeClock(scene); });
  fields.append(button);
  held.append(fields, element("p", { className: "hint", text: t("AZEROTH.Daylight.Held.Hint") }));
  return [group, held];
}

function syncHeld(scene, root) {
  const { follows, held } = sceneClock(scene);
  const row = root.querySelector(".azeroth-clock-held");
  if (row) row.hidden = !(follows && held);
}

const environmentInput = (app, field) => app.form?.elements[`environment.${field}`] ?? null;

/** The ten fields and the cycle box as the open form holds them. */
function readMood(app) {
  const half = side => Object.fromEntries(MOOD_FIELDS.map(f => [f, Number(environmentInput(app, `${side}.${f}`)?.value)]));
  return { cycle: environmentInput(app, "cycle")?.checked === true, base: half("base"), dark: half("dark") };
}

/**
 * Fill core's Environment tab and preview it once. Each input takes core's own quiet write, as
 * `followSlider` does: setting `.value` fires a change, and so a preview, a field.
 */
function fillMood(app, environment) {
  const cycle = environmentInput(app, "cycle");
  if (cycle && cycle.checked !== environment.cycle) {
    cycle.checked = environment.cycle;
    // Core's own listener opens or greys the dark sliders with the box.
    cycle.dispatchEvent(new Event("change", { bubbles: true }));
  }
  for (const side of ["base", "dark"]) {
    // **Core draws the hue slider disabled where the stored intensity is 0** and re-enables only the range
    // inside it (14.367), and a disabled element is left out of the form: the hue would never be saved.
    const hue = environmentInput(app, `${side}.hue`);
    if (hue) hue.disabled = false;
    for (const field of MOOD_FIELDS) {
      const input = environmentInput(app, `${side}.${field}`);
      input?._setValue(environment[side][field]);
      input?._refresh();
    }
    const range = hue?.querySelector("input");
    if (range) range.disabled = environment[side].intensity === 0 || (side === "dark" && !environment.cycle);
  }
  app._previewScene("environment.base");
}

/** **Regional colour** and **Strength**. */
function moodRows(scene, app) {
  const shown = shownMood({ mood: scene._source.flags[NS]?.[MOOD_FLAG], environment: scene._source.environment });
  const select = (key, choices, { label, hint, value, blank }) => {
    const field = new foundry.data.fields.StringField({ required: true, blank: blank !== undefined, choices, label, hint });
    return field.toFormGroup({ localize: true, rootId: app.id }, { name: `flags.${NS}.${MOOD_FLAG}.${key}`, value, blank, localize: true });
  };
  const presets = select("preset", AZEROTH.sceneMoods, {
    label: "AZEROTH.Mood.Label", hint: "AZEROTH.Mood.Hint", value: shown.preset, blank: "AZEROTH.Mood.None"
  });
  const strengths = select("strength", AZEROTH.moodStrengths, {
    label: "AZEROTH.Mood.StrengthLabel", hint: "AZEROTH.Mood.StrengthHint", value: shown.strength
  });
  const preset = presets.querySelector("select");
  const strength = strengths.querySelector("select");
  strength.disabled = preset.value === "";

  let named = preset.value;
  // What the form held before the first region chosen in it, for None before anything was saved.
  let before = null;
  preset.addEventListener("change", () => {
    if (!named) before = readMood(app);
    named = preset.value;
    strength.disabled = named === "";
    const fill = moodEnvironment(named, strength.value) ?? scene._source.flags[NS]?.[MOOD_FLAG]?.was ?? before;
    if (fill) fillMood(app, moodFieldsOf(fill));
  });
  strength.addEventListener("change", () => {
    const fill = moodEnvironment(preset.value, strength.value);
    if (fill) fillMood(app, fill);
  });
  return [presets, strengths];
}

/** The first region saved keeps a copy of the colours it writes over, in the same update; None drops it. */
function onPreUpdateMood(scene, changes) {
  const stored = scene._source.environment;
  const judged = judgeMoodUpdate({
    mood: scene._source.flags[NS]?.[MOOD_FLAG],
    environment: stored,
    saved: foundry.utils.mergeObject(stored, foundry.utils.expandObject(changes.environment ?? {}), { inplace: false }),
    asked: changes.flags?.[NS]?.[MOOD_FLAG]
  });
  if (!judged) return;
  foundry.utils.setProperty(changes, `flags.${NS}.${MOOD_FLAG}.was`, judged.keep ?? foundry.data.operators.ForcedDeletion.create());
}

/** **Living scene** and **Density** (`canvas/living-scenes.mjs`): what lives or drifts over the whole scene. */
function livingRows(scene, app) {
  const stored = livingOf(scene._source.flags[NS]?.[LIVING_FLAG]);
  const select = (key, choices, { label, hint, value, blank }) => {
    const field = new foundry.data.fields.StringField({ required: true, blank: blank !== undefined, choices, label, hint });
    return field.toFormGroup({ localize: true, rootId: app.id }, { name: `flags.${NS}.${LIVING_FLAG}.${key}`, value, blank, localize: true });
  };
  const sets = select("set", AZEROTH.livingSets, {
    label: "AZEROTH.LivingScene.Label", hint: "AZEROTH.LivingScene.Hint", value: stored?.set ?? "", blank: "AZEROTH.LivingScene.None"
  });
  const densities = select("density", AZEROTH.livingDensities, {
    label: "AZEROTH.LivingScene.DensityLabel", hint: "AZEROTH.LivingScene.DensityHint", value: stored?.density ?? "medium"
  });
  const set = sets.querySelector("select"), density = densities.querySelector("select");
  const match = () => { density.disabled = set.value === ""; };
  set.addEventListener("change", match);
  match();
  return [sets, densities];
}

/** **False perceptions may appear here** (`effects/perceptions.mjs`): the roll at an activation, never the GM's own pick. */
function perceptionRow(scene, app) {
  const field = new foundry.data.fields.BooleanField({ label: "AZEROTH.Perception.Scene.Label", hint: "AZEROTH.Perception.Scene.Hint" });
  return [field.toFormGroup({ localize: true, rootId: app.id }, {
    name: `flags.${NS}.${PERCEPTIONS_FLAG}.allowed`, value: perceptionsState(scene.flags[NS]?.[PERCEPTIONS_FLAG]).allowed
  })];
}

const ROWS = Object.freeze([{ build: followsRow, sync: syncHeld }, { build: moodRows }, { build: livingRows }, { build: perceptionRow }]);

/** The fieldset, once a render: the Misc part is replaced whole when the form renders again. */
function addSettings(app, html) {
  const root = html instanceof HTMLElement ? html : app.element;
  const tab = root?.querySelector('.tab[data-tab="misc"]');
  const scene = app.document;
  if (!tab || !scene || tab.querySelector(`.${FIELDSET}`)) return;
  const set = element("fieldset", { className: FIELDSET });
  set.append(element("legend", { text: t("AZEROTH.Daylight.Legend") }), ...ROWS.flatMap(row => row.build(scene, app)));
  for (const row of ROWS) row.sync?.(scene, set);
  if (!app.isEditable) for (const control of set.querySelectorAll("input, select, button")) control.disabled = true;
  tab.append(set);
}

/** Every open configuration of this scene on this client. */
const openConfigs = scene => [...foundry.applications.instances.values()]
  .filter(app => app instanceof foundry.applications.sheets.SceneConfig && app.document === scene && app.element);

/** Copy the clock's darkness into an open form, where nobody has moved its slider since. */
function followSlider(app, was, now) {
  const step = 0.05;
  const near = (a, b) => Math.abs(a - Math.round(b / step) * step) < 1e-6 || Math.abs(a - b) < 1e-6;
  for (const picker of app.element.querySelectorAll('[name="environment.darknessLevel"], [data-name="environment.darknessLevel"]')) {
    if (typeof picker._setValue !== "function" || !near(Number(picker.value), was)) continue;
    // Core's own quiet write (`SceneConfig`, 14.367): setting `.value` would fire a change and preview it.
    picker._setValue(now);
    picker._refresh();
  }
}

/**
 * Core's fade initializes the environment from the STORED scene and one number, sixty times a second
 * (`EffectsCanvasGroup#animateDarkness`, 14.367), so a preview in an open form was gone at the first
 * frame. What that form holds unsaved is laid over each of them.
 */
function keepPreview(config) {
  const fade = config.environment;
  if (!fade || Object.keys(fade).length !== 1 || !("darknessLevel" in fade) || !canvas.scene) return;
  const app = openConfigs(canvas.scene).find(open => open.rendered);
  if (!app) return;
  const form = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(app.form).object);
  const stored = canvas.scene._source.environment;
  const unsaved = unsavedFields(foundry.utils.flattenObject(form.environment ?? {}), foundry.utils.flattenObject(stored));
  config.environment = foundry.utils.mergeObject({ ...fade }, foundry.utils.expandObject(unsaved));
}

export function registerSceneSettings() {
  Hooks.on("renderSceneConfig", addSettings);
  Hooks.on("preUpdateScene", onPreUpdateMood);
  Hooks.on("configureCanvasEnvironment", keepPreview);
  const before = new Map();
  Hooks.on("updateScene", (scene, changes, options) => {
    const now = scene._source.environment.darknessLevel;
    for (const app of openConfigs(scene)) {
      for (const row of ROWS) row.sync?.(scene, app.element);
      if (options?.[CLOCK_WRITE] && Number.isFinite(changes.environment?.darknessLevel)) {
        followSlider(app, before.get(scene.id) ?? app.document._source.environment.darknessLevel, now);
      }
    }
    before.set(scene.id, now);
  });
  // What the sliders were drawn from, so the first write after a form opens has something to compare.
  Hooks.on("renderSceneConfig", app => { before.set(app.document.id, app.document._source.environment.darknessLevel); });
}
