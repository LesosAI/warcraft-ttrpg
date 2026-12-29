/**
 * Living scenes (the immersion plan's Phase 6), on the real board.
 *
 * `rules/living-scenes.test.mjs` holds the counts, the perches and how an animal behaves. What it cannot see
 * is core: that the scene's form saves the two controls, that a Region's own events start and stop its set,
 * that a token on the map is what frightens a crow, and that nothing is left behind when a scene goes.
 *
 * An animal's minute away is passed at once (`passLivingTime`), and every scene here is one the batch made.
 */

import { cleanup, drainAreaWork, made, makeNpc, tokenData } from "./fixtures.mjs";
import { livingReport, passLivingTime } from "../canvas/living-scenes.mjs";
import { LIVING_CAPS, LIVING_SETS } from "../rules/living-scenes.mjs";
import { LIVING_SETTING } from "../settings.mjs";

const NS = "azeroth-rpg";
const SQUARE = 100;

const pause = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what, ms = 15000) => {
  const t0 = Date.now();
  let value = await fn();
  while (!value) {
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}: ${JSON.stringify({ ...livingReport(), sources: livingReport().sources.map(s => ({ ...s, shown: s.shown.length })) })}`);
    await pause(30);
    value = await fn();
  }
  return value;
};
const source = key => livingReport().sources.find(s => s.key === key);

export function livingScenesBatch(context) {
  const { describe, it, assert, before, after, afterEach } = context;

  describe("Living scenes", function () {
    this.timeout(90000);
    let wasViewing = null, wasLevel = null, wasPaused = false;
    let scene = null, empty = null, bandit = null;

    const view = async s => {
      await s.view();
      await until(() => canvas.ready && canvas.scene?.id === s.id, "the scene to be viewed");
      canvas.stage.scale.set(1);
      canvas.pan({ x: s.width / 2, y: s.height / 2, scale: 0.4 });
    };
    const setLiving = record => scene.update({ flags: { [NS]: { living: record ?? { set: "" } } } });
    const region = async (box, living, more = {}) => {
      const [doc] = await scene.createEmbeddedDocuments("Region", [{
        name: "ZZ Living", shapes: [{ type: "rectangle", x: box.x * SQUARE, y: box.y * SQUARE, width: box.width * SQUARE, height: box.height * SQUARE }],
        behaviors: [{ type: "livingScene", system: living }], ...more
      }]);
      return { doc, key: doc.behaviors.contents[0].id };
    };
    const drawnRegion = async (...args) => {
      const made = await region(...args);
      await until(() => source(made.key)?.drawn, "the Region's set to be drawn");
      return made;
    };
    const token = async (x, y, more = {}) => {
      const [doc] = await scene.createEmbeddedDocuments("Token", [await tokenData(bandit, { actorLink: false, x: x * SQUARE, y: y * SQUARE, ...more })]);
      await until(() => doc.object?.center, "the token to be drawn");
      return doc;
    };
    const clear = async () => {
      await scene.deleteEmbeddedDocuments("Region", scene.regions.map(r => r.id));
      await scene.deleteEmbeddedDocuments("Token", scene.tokens.map(t => t.id));
      await setLiving(null);
      await until(() => !livingReport().running, "everything to stop");
    };

    before(async function () {
      wasViewing = game.scenes.active ?? canvas?.scene ?? null;
      wasLevel = game.settings.get(NS, LIVING_SETTING);
      wasPaused = game.paused;
      if (wasPaused) game.togglePause(false, { broadcast: false });
      await game.settings.set(NS, LIVING_SETTING, "full");
      const make = name => Scene.create({ name, width: 4000, height: 3000, padding: 0, tokenVision: false, grid: { size: SQUARE, distance: 5, units: "ft" } });
      scene = await make("ZZ Living Meadow");
      empty = await make("ZZ Living Bare Rock");
      made.push(scene, empty);
      bandit = await makeNpc("Bandit");
      await view(scene);
    });

    afterEach(async function () { await clear(); });

    after(async function () {
      this.timeout(180000);
      await scene?.sheet?.close({ animate: false }).catch(() => {});
      if (wasLevel !== null) await game.settings.set(NS, LIVING_SETTING, wasLevel);
      if (wasPaused) game.togglePause(true, { broadcast: false });
      if (wasViewing && !wasViewing.name?.startsWith("ZZ ")) await wasViewing.view().catch(() => {});
      await drainAreaWork();
      await cleanup();
    });

    it("the scene's own form starts a set, changes how thick it is, and ends it", async function () {
      const open = async () => {
        const app = await scene.sheet.render({ force: true });
        await until(() => app.element?.querySelector(".azeroth-scene-settings"), "the scene's settings");
        const field = key => app.element.querySelector(`.azeroth-scene-settings select[name="flags.${NS}.living.${key}"]`);
        const choose = (key, value) => { field(key).value = value; field(key).dispatchEvent(new Event("change", { bubbles: true })); };
        const save = async () => { app.element.querySelector('button[type="submit"]').click(); await until(() => !app.rendered, "the form to save"); };
        return { field, choose, save };
      };
      let form = await open();
      assert.equal(form.field("set").value, "");
      assert.isTrue(form.field("density").disabled, "Density is open with no set chosen");
      assert.lengthOf(form.field("set").querySelectorAll("optgroup"), 3);
      assert.lengthOf(form.field("set").querySelectorAll("option"), Object.keys(LIVING_SETS).length + 1);
      form.choose("set", "leafAutumn");
      form.choose("density", "light");
      await form.save();
      const light = await until(() => source("scene")?.held && source("scene"), "the leaves");
      assert.equal(light.set, "leafAutumn");

      form = await open();
      assert.deepEqual([form.field("set").value, form.field("density").value], ["leafAutumn", "light"]);
      form.choose("density", "heavy");
      await form.save();
      await until(() => source("scene")?.held > light.held * 1.5, "more leaves");

      form = await open();
      form.choose("set", "");
      await form.save();
      await until(() => livingReport().sources.length === 0, "the leaves to go");
      assert.isFalse(livingReport().running);
    });

    it("a scene and two Regions together never pass the player's most, and each is still there", async function () {
      const crows = await region({ x: 2, y: 2, width: 12, height: 10 }, { set: "crow", density: "heavy" });
      const spores = await region({ x: 20, y: 5, width: 12, height: 12 }, { set: "spore", density: "heavy" });
      await setLiving({ set: "snow", density: "heavy" });
      await until(() => livingReport().held === LIVING_CAPS.full.pieces, "a full board");
      assert.isAbove(source("scene").asked, 300, "the snow did not want more than the cap");
      for (let i = 0; i < 80; i++) {
        passLivingTime(0.4);
        const { held, animals } = livingReport();
        assert.isAtMost(held, LIVING_CAPS.full.pieces);
        assert.isAtMost(animals, LIVING_CAPS.full.animals);
      }
      for (const key of ["scene", crows.key, spores.key]) assert.isAbove(source(key).held, 0, `${key} shows nothing`);
      assert.isAbove(source(crows.key).animals.length, 3);

      await game.settings.set(NS, LIVING_SETTING, "reduced");
      await until(() => livingReport().sources.length === 3 && livingReport().held > 40, "the reduced board");
      passLivingTime(5);
      assert.isAtMost(livingReport().held, LIVING_CAPS.reduced.pieces);
      assert.isAtMost(livingReport().animals, LIVING_CAPS.reduced.animals);

      await game.settings.set(NS, LIVING_SETTING, "off");
      await until(() => !livingReport().running, "Off to stop it");
      assert.deepEqual([livingReport().held, livingReport().textures], [0, 0]);
      await game.settings.set(NS, LIVING_SETTING, "full");
      await until(() => livingReport().sources.length === 3, "Full to bring it back");
    });

    it("a Region's set keeps to the Region, sits at its height, and goes when the Region is hidden", async function () {
      const box = { x: 5, y: 5, width: 6, height: 6 };
      const { doc, key } = await drawnRegion(box, { set: "leafViolet", density: "heavy" }, { elevation: { bottom: 20, top: null } });
      const layers = canvas.primary.children.filter(c => c.sortLayer === 650 || c.sortLayer === 800);
      assert.deepEqual([...new Set(layers.map(c => c.elevation))], [20]);
      for (let i = 0; i < 40; i++) {
        passLivingTime(0.5);
        for (const at of source(key).shown) assert.isTrue(doc.polygonTree.testPoint(at), `a leaf is off its ground at ${at.x}, ${at.y}`);
      }
      assert.isAbove(source(key).shown.length, 2);

      await doc.update({ hidden: true });
      await until(() => !livingReport().running, "a hidden Region to end its set");
      await doc.update({ hidden: false });
      await until(() => source(key)?.drawn, "the Region shown again");
      await doc.behaviors.contents[0].update({ "system.set": "crow" });
      await until(() => source(key)?.set === "crow" && source(key).drawn, "the set changed on the behavior");
      await doc.update({ shapes: [{ type: "rectangle", x: 2000, y: 2000, width: 500, height: 500 }] });
      await until(() => source(key)?.animals.length && source(key).animals.every(a => a.x >= 2000 && a.y >= 2000), "the crows to follow the new shape");
      await doc.behaviors.contents[0].delete();
      await until(() => !livingReport().running, "a deleted behavior to end its set");
    });

    it("a token within fifteen feet scatters the crows, and they come home once it has gone", async function () {
      const { key } = await drawnRegion({ x: 18, y: 14, width: 3, height: 3 }, { set: "crow", density: "heavy" });
      const birds = () => source(key).animals;
      const calm = birds().length;
      assert.isAbove(calm, 1);
      const walker = await token(4, 4);
      passLivingTime(3);
      assert.isTrue(birds().every(b => b.mode === "sit"), "they flew with nobody near");

      await walker.update({ x: 19 * SQUARE, y: 15 * SQUARE, elevation: 100 }, { animate: false });
      await until(() => walker.object.document.elevation === 100 && Math.abs(walker.object.center.x - 1950) < 1, "the token to be overhead");
      passLivingTime(3);
      assert.isTrue(birds().every(b => b.mode === "sit"), "they flew from a token a hundred feet up");
      await walker.update({ elevation: 0 }, { animate: false });
      await until(() => birds().every(b => b.mode === "go"), "every crow to fly");
      passLivingTime(1.2);
      for (const b of birds()) assert.isAbove(Math.hypot(b.x - b.home.x, b.y - b.home.y), SQUARE, "a crow has hardly moved");
      passLivingTime(12);
      assert.isTrue(birds().every(b => b.mode === "away" && b.alpha === 0), "a crow is still in sight");
      passLivingTime(150);
      assert.isTrue(birds().every(b => b.mode === "away"), "a crow came home to a token");

      await walker.update({ x: 4 * SQUARE, y: 4 * SQUARE }, { animate: false });
      await until(() => Math.abs(walker.object.center.x - 450) < 1, "the token to have gone");
      passLivingTime(40);
      const home = birds();
      assert.lengthOf(home, calm);
      assert.isTrue(home.every(b => b.mode === "sit" && b.x === b.home.x && b.y === b.home.y && b.alpha > 0.9), JSON.stringify(home));
    });

    it("a token the GM has hidden scatters nothing, until it is shown", async function () {
      const { key } = await drawnRegion({ x: 18, y: 14, width: 3, height: 3 }, { set: "rat", density: "heavy" });
      const lurker = await token(19, 15, { hidden: true });
      assert.isTrue(lurker.object.visible, "the GM does not see the token this test is about");
      passLivingTime(6);
      assert.isTrue(source(key).animals.every(a => ["sit", "stroll"].includes(a.mode)), "the rats gave a hidden token away");
      await lurker.update({ hidden: false });
      await until(() => source(key).animals.some(a => a.mode === "go"), "the rats to run");
      passLivingTime(8);
      assert.isTrue(source(key).animals.every(a => a.mode === "away"));
    });

    it("fireflies are out only while the scene is dark", async function () {
      await setLiving({ set: "firefly", density: "heavy" });
      await until(() => source("scene")?.drawn, "the source");
      passLivingTime(3);
      assert.equal(source("scene").held, 0, "fireflies by day");
      await scene.update({ environment: { darknessLevel: 1 } });
      await until(() => canvas.environment.darknessLevel === 1 && source("scene").held > 20, "the fireflies");
      await scene.update({ environment: { darknessLevel: 0 } });
      await until(() => canvas.environment.darknessLevel === 0, "the day");
      passLivingTime(8);
      assert.equal(source("scene").held, 0, "fireflies after dawn");
    });

    it("everything holds still while the game is paused, and for a user who asked for less motion", async function () {
      await setLiving({ set: "pollen", density: "medium" });
      await until(() => source("scene")?.shown.length > 10, "the pollen");
      const places = () => JSON.stringify(source("scene").shown);
      const moving = places();
      await until(() => places() !== moving, "the pollen to drift");
      game.togglePause(true, { broadcast: false });
      try {
        await pause(60);
        const still = places();
        await pause(500);
        assert.equal(places(), still, "the pollen drifts while the game is paused");
      } finally { game.togglePause(false, { broadcast: false }); }
      await until(() => places() !== moving, "the pollen to drift again");

      const real = globalThis.matchMedia;
      globalThis.matchMedia = query => (query.includes("reduced-motion") ? { matches: true } : real.call(globalThis, query));
      try {
        Hooks.callAll("azerothLivingScenes");
        await until(() => !livingReport().running, "reduced motion to stop it");
        await pause(100);
        assert.lengthOf(livingReport().sources, 0);
      } finally {
        globalThis.matchMedia = real;
        Hooks.callAll("azerothLivingScenes");
      }
      await until(() => source("scene")?.held, "the pollen back");
    });

    it("the animals give up ground a Region that suppresses weather is moved onto, and take back what it leaves", async function () {
      const box = x => [{ type: "rectangle", x, y: 0, width: 2000, height: 3000 }];
      const [cover] = await scene.createEmbeddedDocuments("Region", [{ name: "ZZ Indoors", shapes: box(0), behaviors: [{ type: "suppressWeather" }] }]);
      await setLiving({ set: "crow", density: "heavy" });
      const crows = () => source("scene").animals;
      await until(() => source("scene")?.animals.length > 5, "the crows");
      assert.isTrue(crows().every(a => a.x > 2000), "a crow sits indoors");
      await cover.update({ shapes: box(2000) });
      await until(() => crows().length > 5 && crows().every(a => a.x < 2000), "the crows to change sides");
      await cover.update({ shapes: box(0) });
      await until(() => crows().length > 5 && crows().every(a => a.x > 2000), "the crows to change back");
    });

    it("a scene left while its pictures load draws nothing, and pictures that failed are asked for again", async function () {
      await view(empty);
      await setLiving({ set: "parrot", density: "heavy" });
      const real = HTMLImageElement.prototype.decode, warn = console.warn;
      const said = [];
      let release;
      const held = new Promise(r => { release = r; });
      HTMLImageElement.prototype.decode = async function () { await held; return real.call(this); };
      try {
        await view(scene);
        await until(() => source("scene"), "the source");
        assert.isFalse(source("scene").drawn, "the pictures were not held back");
        await view(empty);
        release();
        await pause(300);
        const { running, textures, sources } = livingReport();
        assert.deepEqual({ running, textures, sources: sources.length }, { running: false, textures: 0, sources: 0 });
        assert.lengthOf(canvas.primary.children.filter(c => c.sortLayer === 650 || c.sortLayer === 800), 0);

        console.warn = (...args) => { said.push(String(args[0])); };
        HTMLImageElement.prototype.decode = async () => { throw new Error("ZZ no picture"); };
        await view(scene);
        await until(() => said.some(s => s.includes("did not load")) && !source("scene"), "the failure to be told");
      } finally {
        HTMLImageElement.prototype.decode = real;
        console.warn = warn;
      }
      // Any later change on the scene asks again, and so does the next view of it.
      await region({ x: 2, y: 2, width: 4, height: 4 }, { set: "parrot", density: "light" });
      await until(() => source("scene")?.drawn, "the parrots after a second try");
      await view(empty);
      await view(scene);
      await until(() => source("scene")?.animals.length, "the parrots after another view");
    });

    it("a gridless and a hex scene start and stop as a square one does", async function () {
      for (const type of [CONST.GRID_TYPES.GRIDLESS, CONST.GRID_TYPES.HEXODDR]) {
        const other = await Scene.create({ name: "ZZ Living Odd Grid", width: 4000, height: 3000, padding: 0, tokenVision: false, grid: { type, size: SQUARE, distance: 5, units: "ft" } });
        made.push(other);
        await other.createEmbeddedDocuments("Region", [{ name: "ZZ Rats", shapes: [{ type: "rectangle", x: 1500, y: 1000, width: 800, height: 800 }], behaviors: [{ type: "livingScene", system: { set: "rat", density: "heavy" } }] }]);
        await other.createEmbeddedDocuments("Token", [await tokenData(bandit, { actorLink: false, x: 1800, y: 1300 })]);
        await other.update({ flags: { [NS]: { living: { set: "snow", density: "medium" } } } });
        await view(other);
        await until(() => livingReport().sources.length === 2 && livingReport().sources.every(s => s.held > 0), `both sets on grid ${type}`);
        passLivingTime(20);
        assert.isTrue(livingReport().sources.some(s => s.animals.some(a => a.mode === "away")), "nothing left the token");
        await view(empty);
        assert.deepEqual([livingReport().running, livingReport().sources.length], [false, 0]);
      }
      await view(scene);
    });

    it("nothing of a scene is left when another is viewed, however often", async function () {
      const count = () => ({
        ticks: canvas.app.ticker.count, primary: canvas.primary.children.filter(c => c.sortLayer === 650 || c.sortLayer === 800).length, rendered: canvas.rendered.children.length
      });
      await view(empty);
      const bare = count();
      assert.equal(bare.primary, 0);
      await scene.createEmbeddedDocuments("Region", [
        { name: "ZZ Crows", shapes: [{ type: "rectangle", x: 100, y: 100, width: 800, height: 800 }], behaviors: [{ type: "livingScene", system: { set: "crow", density: "heavy" } }] },
        { name: "ZZ Flies", shapes: [{ type: "rectangle", x: 2000, y: 100, width: 300, height: 300 }], behaviors: [{ type: "livingScene", system: { set: "fly", density: "heavy" } }] }
      ]);
      await setLiving({ set: "ember", density: "heavy" });
      for (let i = 0; i < 4; i++) {
        await view(scene);
        await until(() => livingReport().sources.length === 3 && livingReport().sources.every(s => s.held > 0), "all three sets");
        assert.equal(canvas.app.ticker.count, bare.ticks + 1);
        assert.equal(livingReport().textures, 12);
        await view(empty);
        const { running, held, textures, sources } = livingReport();
        assert.deepEqual({ running, held, textures, sources: sources.length }, { running: false, held: 0, textures: 0, sources: 0 });
        assert.deepEqual(count(), bare, `visit ${i + 1} left something behind`);
      }
      await view(scene);
    });
  });
}
