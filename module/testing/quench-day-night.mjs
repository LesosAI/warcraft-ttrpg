/**
 * A scene that follows the world's clock (D-2589, D-2590), and one that takes the look of a region
 * (D-2595 to D-2598).
 *
 * `rules/daylight.test.mjs` holds the hours and the judgement of an update. What it cannot see is
 * core: that the config form saves the box, that its own night button is read as a hand on the
 * darkness, that the clock's writes land on a viewed scene and an open form, and that the limit a GM
 * raised is never written over. So this presses the real controls and moves the real clock.
 *
 * The clock is put back as it was found, and every scene here is one the batch made.
 */

import { chooseControl, cleanup, drainAreaWork, made, pressTool, settle } from "./fixtures.mjs";
import { CLOCK_WRITE, viewedSceneIsDark } from "../effects/daylight.mjs";
import { MOOD_FIELDS, SCENE_MOODS, moodEnvironment, moodFieldsOf } from "../rules/scene-moods.mjs";

const NS = "azeroth-rpg";
const HOUR = 3600;
const DAY = 24 * HOUR;
const DIAL = "azeroth-daylight-dial";

const pause = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what, ms = 15000) => {
  const t0 = Date.now();
  let value = await fn();
  while (!value) {
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`);
    await pause(40);
    value = await fn();
  }
  return value;
};

export function dayNightBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("Day and night on a scene that follows the clock (D-2590)", function () {
    this.timeout(90000);
    let clock = null;
    let base = null;
    let wasViewing = null;
    let scene = null;
    let indoors = null;

    const dark = (s = scene) => s._source.environment.darknessLevel;
    const flag = (s = scene) => s.flags[NS]?.clock ?? {};
    const at = (hour, minute = 0) => game.time.set(base + hour * HOUR + minute * 60);
    /** Is the middle of the viewed scene lit? Core's own question, darkness limit and all. */
    const lit = () => canvas.effects.testInsideLight({ x: 800, y: 600, elevation: 0 });
    const openConfig = async (s = scene) => {
      const app = await s.sheet.render({ force: true });
      await until(() => app.rendered && app.element?.querySelector(".azeroth-scene-settings"), "the scene's settings to be drawn");
      return app;
    };
    const saveConfig = async app => {
      app.element.querySelector('button[type="submit"]').click();
      await until(() => !app.rendered, "the configuration to save and close");
    };

    before(async function () {
      clock = game.time.worldTime;
      // Midnight of the next whole day, so every hour below is ahead of what stands in the world.
      base = Math.ceil((clock + 1) / DAY) * DAY;
      wasViewing = game.scenes.active ?? canvas?.scene ?? null;
      const make = name => Scene.create({ name, width: 1600, height: 1200, padding: 0, grid: { size: 100, distance: 5, units: "ft" } });
      scene = await make("ZZ Daylight Road");
      indoors = await make("ZZ Daylight Cellar");
      made.push(scene, indoors);
      await scene.view();
      await until(() => canvas.ready && canvas.scene?.id === scene.id, "the scene to be viewed");
      await at(23);
    });

    after(async function () {
      this.timeout(180000);
      for (const s of [scene, indoors]) await s?.sheet?.close({ animate: false }).catch(() => {});
      await chooseControl("tokens").catch(() => {});
      if (wasViewing && !wasViewing.name?.startsWith("ZZ ")) await wasViewing.view().catch(() => {});
      await drainAreaWork();
      await cleanup();
      if (clock !== null) await game.time.set(clock);
    });

    it("the box is off on a new scene, and the clock leaves that scene alone", async function () {
      const app = await openConfig();
      const box = app.element.querySelector(`.tab[data-tab="misc"] input[name="flags.${NS}.clock.follows"]`);
      assert.ok(box, "the Misc tab holds no Follows the clock box");
      assert.isFalse(box.checked);
      assert.isTrue(app.element.querySelector(".azeroth-clock-held").hidden, "an unheld scene shows the held row");
      assert.equal(app.element.querySelectorAll(".azeroth-scene-settings").length, 1);
      await app.close({ animate: false });
      assert.equal(dark(), 0);
      assert.isNull(document.getElementById(DIAL), "the dial stands on a scene that does not follow the clock");
    });

    it("ticking the box at 23:00 makes the night fully dark, lights the day once, and shows the dial", async function () {
      const app = await openConfig();
      app.element.querySelector(`input[name="flags.${NS}.clock.follows"]`).click();
      await saveConfig(app);
      await until(() => dark() === 1, "the scene to go dark");
      assert.include(flag(), { follows: true, held: false, lit: true });
      const light = scene._source.environment.globalLight;
      assert.isTrue(light.enabled, "Global Illumination was not turned on");
      assert.equal(light.darkness.max, 0.5);
      await until(() => canvas.environment.darknessLevel === 1, "the canvas to finish its fade", 20000);
      assert.isFalse(lit(), "Global Illumination still lights the night");
      assert.isTrue(viewedSceneIsDark(), "the night reads as day");
      const dial = await until(() => document.getElementById(DIAL), "the dial");
      assert.include(dial.textContent, "23:00");
      assert.include(dial.textContent, game.i18n.localize("AZEROTH.Daylight.Phase.Night"));
      assert.ok(dial.querySelector(".fa-moon"), "the night draws no moon");
      assert.equal(dark(indoors), 0, "a scene that does not follow the clock went dark");
    });

    it("morning brings the light back, and Global Illumination with it", async function () {
      await at(33);
      await until(() => dark() === 0, "the scene to grow light");
      await until(() => canvas.environment.darknessLevel === 0, "the canvas to finish its fade", 20000);
      assert.isTrue(lit(), "the day is not lit");
      assert.isFalse(viewedSceneIsDark(), "the day reads as night");
      const dial = document.getElementById(DIAL);
      assert.include(dial.textContent, "09:00");
      assert.ok(dial.querySelector(".fa-sun"), "the day draws no sun");
    });

    it("ten rounds at dusk write the scene once at most, and 21:00 is full night", async function () {
      await at(43, 30);
      await until(() => Math.abs(dark() - 0.25) < 1e-9, "19:30's quarter dark");
      let writes = 0;
      const id = Hooks.on("updateScene", (s, changes, options) => { if (s === scene && options[CLOCK_WRITE]) writes++; });
      try {
        for (let i = 0; i < 10; i++) await game.time.advance(6);
        await pause(600);
        assert.isAtMost(writes, 1, "a minute of rounds flooded the scene with writes");
        await at(44, 59);
        await until(() => dark() > 0.98, "a minute before nine");
        assert.isBelow(dark(), 1);
        await game.time.advance(60);
        await until(() => dark() === 1, "full night, a step smaller than the least the clock writes");
      } finally { Hooks.off("updateScene", id); }
    });

    it("a limit the GM raises by hand is never written over", async function () {
      await scene.update({ environment: { globalLight: { darkness: { max: 0.8 } } } });
      await at(60);
      await until(() => dark() === 0, "noon");
      await scene.update({ flags: { [NS]: { clock: { follows: false } } } });
      await at(71);
      await pause(400);
      assert.equal(dark(), 0, "a scene that stopped following the clock was still written");
      await scene.update({ flags: { [NS]: { clock: { follows: true } } } });
      await until(() => dark() === 1, "the scene to follow again");
      assert.equal(scene._source.environment.globalLight.darkness.max, 0.8);
    });

    it("core's day button holds the scene, and Resume the clock hands it back", async function () {
      await chooseControl("lighting");
      pressTool("day");
      await until(() => dark() === 0 && flag().held === true, "the day button to hold the scene");
      await at(72);
      await pause(500);
      assert.equal(dark(), 0, "the clock wrote a held scene");
      const app = await openConfig();
      const row = app.element.querySelector(".azeroth-clock-held");
      assert.isFalse(row.hidden, "the held row is not shown");
      app.element.querySelector('input[name="name"]').value = "ZZ Daylight Road, unsaved";
      row.querySelector("[data-clock-resume]").click();
      await until(() => flag().held === false && dark() === 1, "the clock to take the scene back");
      await until(() => row.hidden, "the held row to go");
      assert.equal(app.element.querySelector('input[name="name"]').value, "ZZ Daylight Road, unsaved", "resuming lost what the GM had typed");
      await app.close({ animate: false });
    });

    it("core's day button two minutes into the dusk holds the day it asks for", async function () {
      await at(84);
      await until(() => dark() === 0, "noon");
      await at(91, 3);
      await until(() => dark() === 0.025, "the first step of the dusk");
      await until(() => canvas.environment.darknessLevel === 0.025, "the canvas to finish its fade", 20000);
      await chooseControl("lighting");
      pressTool("day");
      await until(() => flag().held === true, "the day button to hold the scene");
      await until(() => dark() === 0, "the day it asked for");
      assert.isFalse(viewedSceneIsDark());
      await at(95);
      await pause(500);
      assert.equal(dark(), 0, "the clock wrote a held scene");
      await game.system.azeroth.daylight.resume(scene);
      await until(() => dark() === 1, "the clock to take the scene back");
      await at(84);
      await until(() => dark() === 0, "noon again");
    });

    it("saving the configuration while the clock moves holds nothing and puts no old darkness back", async function () {
      await at(91, 17);
      await until(() => dark() > 0.1 && dark() < 0.2, "dusk");
      const app = await openConfig();
      await at(92, 7);
      await until(() => dark() > 0.5, "later in the dusk");
      const stored = dark();
      const slider = app.element.querySelector('[name="environment.darknessLevel"]');
      await until(() => Math.abs(Number(slider.value) - stored) <= 0.025 + 1e-9, "the open form's slider to follow");
      app.element.querySelector('input[name="name"]').value = "ZZ Daylight Road Renamed";
      await saveConfig(app);
      await until(() => scene.name === "ZZ Daylight Road Renamed", "the name to be saved");
      assert.isFalse(flag().held, "saving a name held the scene");
      assert.equal(dark(), stored, "saving a name wrote the rounded darkness back");
    });

    it("a locked darkness is left alone, and followed again once it is unlocked", async function () {
      const was = dark();
      await scene.update({ environment: { darknessLock: true } });
      await at(96);
      await pause(500);
      assert.equal(dark(), was, "a locked scene was written");
      assert.isFalse(flag().held);
      await scene.update({ environment: { darknessLock: false } });
      await until(() => dark() === 1, "the unlocked scene to catch up");
    });

    /** What core's ambience filter is drawing now, and the open form's fields. */
    const drawn = () => { const u = canvas.primary._ambienceFilter.uniforms; return { intensity: u.baseIntensity, saturation: u.baseSaturation, dark: u.darkIntensity }; };
    const field = (app, name) => app.element.querySelector(`[name="environment.${name}"]`);
    const pick = async (app, key, value) => {
      const select = app.element.querySelector(`select[name="flags.${NS}.mood.${key}"]`);
      assert.ok(select, `the Misc tab holds no ${key} select`);
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const tune = (app, name, value) => { field(app, name).value = value; };
    const near = (have, want, what) => {
      assert.equal(have.cycle, want.cycle, `${what}: the cycle box`);
      for (const side of ["base", "dark"]) for (const f of MOOD_FIELDS) assert.closeTo(have[side][f], want[side][f], 1e-6, `${what}: ${side}.${f}`);
    };
    const inForm = app => {
      const half = side => Object.fromEntries(MOOD_FIELDS.map(f => [f, Number(field(app, `${side}.${f}`).value)]));
      return { cycle: field(app, "cycle").checked, base: half("base"), dark: half("dark") };
    };
    const stored = () => moodFieldsOf(scene._source.environment);
    const mood = () => scene.flags[NS]?.mood ?? {};

    it("a preview nobody has saved stands through the clock's fade", async function () {
      await scene.update({ environment: { darknessLock: false } });
      await at(108);
      await until(() => dark() === 0 && canvas.environment.darknessLevel === 0, "noon", 20000);
      const app = await openConfig();
      tune(app, "base.intensity", 0.5);
      assert.equal(drawn().intensity, 0.5, "core did not preview the slider");
      await at(116);
      await until(() => dark() === 0.5, "eight in the evening");
      const seen = [];
      await until(() => { seen.push(drawn().intensity); return canvas.environment.darknessLevel === 0.5; }, "the fade to end", 20000);
      assert.isAbove(seen.length, 5, "the fade was never seen under way");
      assert.isTrue(seen.every(n => n === 0.5), `the fade wiped the preview: ${[...new Set(seen)]}`);
      await pause(200);
      assert.equal(drawn().intensity, 0.5, "the end of the fade wiped the preview");
      await app.close({ animate: false });
      assert.equal(drawn().intensity, 0, "closing the form left its preview standing");
      assert.equal(stored().base.intensity, 0);
    });

    it("choosing a region fills core's own fields and shows it, and saves nothing until Save", async function () {
      await scene.update({ environment: { cycle: false, base: { hue: 0.25, intensity: 0.1, saturation: -0.2 } } });
      const was = stored();
      const app = await openConfig();
      const select = app.element.querySelector(`select[name="flags.${NS}.mood.preset"]`);
      assert.equal(select.value, "", "a scene with no region names one");
      assert.lengthOf([...select.options], Object.keys(SCENE_MOODS).length + 1);
      assert.isTrue(app.element.querySelector(`select[name="flags.${NS}.mood.strength"]`).disabled, "Strength is open with nothing to strengthen");
      await pick(app, "preset", "redDust");
      near(inForm(app), moodEnvironment("redDust"), "Red dust in the form");
      assert.closeTo(drawn().intensity, SCENE_MOODS.redDust.base.intensity, 1e-6, "the canvas does not show it");
      assert.isFalse(field(app, "dark.hue").disabled, "a hue the form will not send");
      await pick(app, "strength", "strong");
      near(inForm(app), moodEnvironment("redDust", "strong"), "Red dust, strong");
      await pick(app, "preset", "");
      near(inForm(app), was, "None before anything was saved");
      await pick(app, "preset", "redDust");
      await pause(300);
      near(stored(), was, "nothing saved yet");
      assert.notOk(mood().preset);
      await app.close({ animate: false });
      assert.closeTo(drawn().intensity, 0.1, 1e-6, "closing the form left Red dust on the canvas");

      const again = await openConfig();
      await pick(again, "preset", "redDust");
      await saveConfig(again);
      await until(() => mood().preset === "redDust", "the region to be saved");
      near(stored(), moodEnvironment("redDust"), "Red dust, saved");
      assert.equal(mood().strength, "medium");
      near(mood().was, was, "the copy of what the scene had");
    });

    it("what the GM tunes by hand outlives another save and a change of darkness", async function () {
      let app = await openConfig();
      assert.equal(app.element.querySelector(`select[name="flags.${NS}.mood.preset"]`).value, "redDust");
      near(inForm(app), moodEnvironment("redDust"), "Red dust, reopened");
      tune(app, "base.saturation", -0.6);
      tune(app, "dark.hue", 0.5);
      await saveConfig(app);
      await until(() => stored().base.saturation === -0.6, "the tuned colours to be saved");
      const tuned = stored();
      app = await openConfig();
      app.element.querySelector('input[name="name"]').value = "ZZ Daylight Road, tuned";
      await saveConfig(app);
      await until(() => scene.name === "ZZ Daylight Road, tuned", "the name to be saved");
      near(stored(), tuned, "after another save");
      app = await openConfig();
      const select = app.element.querySelector(`select[name="flags.${NS}.mood.preset"]`);
      select.value = "ashAndEmber";
      await at(120);
      await until(() => dark() === 1, "midnight");
      near(stored(), tuned, "after the clock moved");
      assert.equal(select.value, "ashAndEmber", "an update to the scene moved a select the GM had not saved");
      await app.close({ animate: false });
      assert.equal(mood().preset, "redDust");
    });

    it("a second region keeps the first copy, core's Reset names none, and None puts back what the scene had", async function () {
      const was = foundry.utils.deepClone(mood().was);
      let app = await openConfig();
      await pick(app, "preset", "snowAndPine");
      await pick(app, "strength", "light");
      await saveConfig(app);
      await until(() => mood().preset === "snowAndPine", "the second region to be saved");
      near(stored(), moodEnvironment("snowAndPine", "light"), "Snow and pine, light");
      near(mood().was, was, "the copy after a second region");

      app = await openConfig();
      app.element.querySelector('[data-action="resetEnvironment"]').click();
      await until(() => Number(field(app, "base.intensity").value) === 0
        && app.element.querySelector(`select[name="flags.${NS}.mood.preset"]`)?.value === "", "the row to name none over reset fields");
      await app.close({ animate: false });

      app = await openConfig();
      assert.equal(app.element.querySelector(`select[name="flags.${NS}.mood.preset"]`).value, "snowAndPine", "a reset nobody saved was kept");
      await pick(app, "preset", "");
      near(inForm(app), was, "None in the form");
      await saveConfig(app);
      await until(() => mood().preset === "", "None to be saved");
      near(stored(), was, "None, saved");
      assert.notProperty(mood(), "was", "the copy outlived None");
    });

    it("a Reset that is saved keeps the scene's own colours, and a region then None brings them back", async function () {
      await scene.update({ environment: { base: { hue: 0.3, intensity: 0.2, saturation: -0.1 } } });
      const was = foundry.utils.deepClone(moodFieldsOf(scene._source.environment));
      let app = await openConfig();
      await pick(app, "preset", "redDust");
      await saveConfig(app);
      await until(() => mood().preset === "redDust", "the region to be saved");

      app = await openConfig();
      app.element.querySelector('[data-action="resetEnvironment"]').click();
      await until(() => app.element.querySelector(`select[name="flags.${NS}.mood.preset"]`)?.value === "", "the row to name none");
      await saveConfig(app);
      await until(() => mood().preset === "" && stored().base.intensity === 0, "the reset to be saved");
      near(mood().was, was, "the copy after a saved reset");

      app = await openConfig();
      await pick(app, "preset", "redDust");
      await pick(app, "preset", "");
      near(inForm(app), was, "None in the form after a saved reset");
      await saveConfig(app);
      await until(() => !("was" in mood()), "the copy to be put back and dropped");
      near(stored(), was, "None after a saved reset");
    });

    it("the dial goes with the scene that has one", async function () {
      await indoors.view();
      await until(() => canvas.ready && canvas.scene?.id === indoors.id, "the cellar");
      await settle();
      assert.isNull(document.getElementById(DIAL), "the dial followed the GM indoors");
      await scene.view();
      await until(() => canvas.ready && canvas.scene?.id === scene.id && document.getElementById(DIAL), "the dial outside again");
    });
  });
}
