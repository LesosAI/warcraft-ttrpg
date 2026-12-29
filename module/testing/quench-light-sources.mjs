/**
 * Lighting what a character carries (08 §11, 09 §3; D-2591 to D-2594).
 *
 * `rules/light-sources.test.mjs` holds the numbers and the fuel. This drives the sheet's own buttons,
 * the world's clock and a drawn canvas: that core's expiry puts a torch out, that the glow stands on a
 * linked and an unlinked token and leaves nothing on it, and that every way a light can end settles its
 * fuel once.
 */

import { chooseControl, cleanup, drainAreaWork, give, made, makeCharacter, makeNpc, tokenData } from "./fixtures.mjs";

const NS = "azeroth-rpg";
const HOUR = 3600;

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

export function lightSourcesBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("Light, Put out and Shutter (08 §11)", function () {
    this.timeout(90000);
    let clock = null;
    let wasViewing = null;
    let scene = null;
    let actor = null;
    let token = null;

    const lights = (a = actor) => a.effects.filter(e => e.flags[NS]?.light);
    const effectOf = (item, a = actor) => lights(a).find(e => e.flags[NS].light.itemId === item.id) ?? null;
    const fuel = item => item.flags[NS]?.light ?? null;
    const feet = (t = token) => {
      const data = t.object?.tokenLightSource?.data;
      if (!data) return null;
      const px = n => Math.round((n - t.object.externalRadius) / canvas.dimensions.distancePixels);
      return { bright: data.bright ? px(data.bright) : 0, dim: px(data.dim) };
    };
    const doors = () => game.system.azeroth.lights;

    /** Press a button on the open Gear tab, in the thing's own inspector. */
    const press = async (item, action, a = actor) => {
      const button = await until(() => a.sheet.element?.querySelector(`[data-item-id="${item.id}"] [data-action="${action}"]`),
        `${action} on ${item.name}'s row`);
      assert.isFalse(button.disabled, `${action} is greyed on ${item.name}`);
      button.click();
    };

    before(async function () {
      clock = game.time.worldTime;
      wasViewing = game.scenes.active ?? canvas?.scene ?? null;
      scene = await Scene.create({ name: "ZZ Lights", width: 2400, height: 1600, padding: 0, environment: { darknessLevel: 1 }, grid: { size: 100, distance: 5, units: "ft" } });
      made.push(scene);
      await scene.view();
      await until(() => canvas.ready && canvas.scene?.id === scene.id, "the scene to be viewed");
      actor = await makeCharacter({ name: "ZZ Lamplighter", race: "Human", classes: [["Warrior", 1]], abilities: { str: 18 } });
      const [doc] = await scene.createEmbeddedDocuments("Token", [await tokenData(actor, { x: 1200, y: 800, actorLink: true })]);
      token = doc;
      await until(() => token.object, "the token to be drawn");
      await actor.sheet.render({ force: true });
      await until(() => actor.sheet.rendered, "the sheet");
    });

    after(async function () {
      this.timeout(180000);
      await actor?.sheet?.close({ animate: false }).catch(() => {});
      await chooseControl("tokens").catch(() => {});
      if (wasViewing && !wasViewing.name?.startsWith("ZZ ")) await wasViewing.view().catch(() => {});
      await drainAreaWork();
      await cleanup();
      if (clock !== null) await game.time.set(clock);
    });

    it("Light on the Gear tab marks off one torch, glows 20 and 40 feet, and dies with its hour", async function () {
      const torch = await give(actor, "Torch");
      await torch.update({ "system.quantity": 3 });
      const written = JSON.stringify(token.toObject().light);
      await press(torch, "lightItem");
      await until(() => effectOf(torch) && torch.system.quantity === 2, "one torch marked off and lit");
      await until(() => feet(), "the glow");
      assert.deepEqual(feet(), { bright: 20, dim: 40 });
      assert.isTrue(canvas.effects.lightSources.has(`${token.object.sourceId}.tokenLight`), "the glow is no light source of the canvas");
      assert.equal(JSON.stringify(token.toObject().light), written, "lighting a torch wrote on the token");
      await until(() => actor.sheet.element.querySelector(`[data-item-id="${torch.id}"] [data-action="putOutItem"]`), "Put out on its row");

      assert.isNull(await doors().light({ actor, item: torch }), "a lit torch was lit again");
      assert.equal(torch.system.quantity, 2, "the refusal spent a torch");

      await game.time.advance(HOUR - 60);
      await pause(400);
      assert.ok(effectOf(torch), "the torch died before its hour");
      await game.time.advance(120);
      await until(() => !effectOf(torch), "the torch to burn out");
      await until(() => !feet(), "the glow to go");
      assert.equal(torch.system.quantity, 2);
      await torch.delete();
    });

    it("the last torch stays in the bag while it burns, and goes when it is put out", async function () {
      const torch = await give(actor, "Torch");
      await doors().light({ actor, item: torch });
      assert.equal(torch.system.quantity, 0);
      assert.ok(actor.items.get(torch.id));
      await until(() => feet(), "the glow");
      await press(torch, "putOutItem");
      await until(() => !actor.items.get(torch.id), "the spent torch to go");
      await until(() => !feet(), "the glow to go");
      assert.lengthOf(lights(), 0);
    });

    it("a lamp with no oil refuses in words and spends nothing", async function () {
      const lamp = await give(actor, "Oil lamp");
      const button = await until(() => actor.sheet.element.querySelector(`.azeroth-bag-inspect[data-item-id="${lamp.id}"] [data-action="lightItem"]`), "Light on the lamp");
      assert.isTrue(button.disabled);
      const words = game.i18n.format("AZEROTH.Light.Refuse.NoOil", { name: "Oil lamp" });
      assert.include(button.closest(".azeroth-bag-inspect").textContent, words);
      assert.isNull(await doors().light({ actor, item: lamp }));
      assert.lengthOf(lights(), 0);
      await lamp.delete();
    });

    it("a lamp pours one flask, keeps what is left when put out, and burns that first", async function () {
      const lamp = await give(actor, "Oil lamp");
      const oil = await give(actor, "Flask of oil");
      await oil.update({ "system.quantity": 2 });
      await doors().light({ actor, item: lamp });
      assert.equal(oil.system.quantity, 1);
      assert.deepEqual(fuel(lamp), { oil: 0 }, "a burning lamp says it still holds the oil its light is burning");
      await until(() => feet(), "the glow");
      assert.deepEqual(feet(), { bright: 30, dim: 60 });
      await game.time.advance(2 * HOUR);
      await doors().putOut({ actor, item: lamp });
      await until(() => fuel(lamp)?.oil === 4 * HOUR, "four hours of oil to be left in it");

      await doors().light({ actor, item: lamp });
      assert.equal(oil.system.quantity, 1, "a lamp with oil in it took another flask");
      assert.equal(effectOf(lamp).duration.value, 4 * HOUR);
      await game.time.advance(HOUR);
      await effectOf(lamp).delete();
      await until(() => fuel(lamp)?.oil === 3 * HOUR, "an effect deleted by hand to settle the same way");

      await doors().light({ actor, item: lamp });
      await game.time.advance(4 * HOUR);
      await until(() => !effectOf(lamp) && fuel(lamp) === null, "the lamp to burn dry");
      await doors().light({ actor, item: lamp });
      await until(() => !actor.items.get(oil.id), "the last flask to be used up");
      await lamp.delete();
      await until(() => lights().length === 0 && !feet(), "a deleted lamp to take its light with it");
    });

    it("a torch in the hand burns on when the unlit rest is dropped, and is put out from another stack's row", async function () {
      const rest = await give(actor, "Torch");
      await rest.update({ "system.quantity": 3 });
      await doors().light({ actor, item: rest });
      await until(() => feet(), "the glow");
      await rest.delete();
      await pause(400);
      assert.lengthOf(lights(), 1, "the burning torch went with the unlit ones");
      assert.deepEqual(feet(), { bright: 20, dim: 40 });
      const other = await give(actor, "Torch");
      await press(other, "putOutItem");
      await until(() => lights().length === 0 && !feet(), "the torch to be put out");
      await pause(300);
      assert.equal(actor.items.get(other.id)?.system.quantity, 1, "putting it out cost the other stack a torch");
      await other.delete();
    });

    it("a burning lamp handed over arrives empty, and a burning last torch is refused in words", async function () {
      const heir = await makeCharacter({ name: "ZZ Heir", race: "Human", classes: [["Warrior", 1]], abilities: { str: 18 } });
      const lamp = await give(actor, "Oil lamp");
      await give(actor, "Flask of oil");
      await doors().light({ actor, item: lamp });
      const [copy] = await heir.createEmbeddedDocuments("Item", [lamp.toObject()]);
      assert.isNull(fuel(copy), "the copy brought the oil the first lamp is burning");
      assert.isNull(await doors().light({ actor: heir, item: copy }), "an empty copy was lit");
      const twice = await Promise.all([doors().putOut({ actor, item: lamp }), doors().putOut({ actor, item: lamp })]);
      assert.lengthOf(twice.filter(Boolean), 1, "two presses both deleted the light");
      await until(() => fuel(lamp)?.oil === 6 * HOUR, "the oil to go back into the lamp that burned it");
      await lamp.delete();

      const torch = await give(actor, "Torch");
      await doors().light({ actor, item: torch });
      assert.equal(torch.system.quantity, 0);
      const had = heir.items.size;
      const said = [];
      const warn = ui.notifications.warn;
      ui.notifications.warn = function (message, ...rest) { said.push(message); return warn.call(this, message, ...rest); };
      try { await heir.createEmbeddedDocuments("Item", [torch.toObject()]); } finally { ui.notifications.warn = warn; }
      assert.equal(heir.items.size, had, "a torch at 0 arrived");
      assert.include(said, game.i18n.format("AZEROTH.Light.Refuse.BurntDown", { name: "Torch" }));
      await doors().putOut({ actor, item: torch });
      await until(() => !actor.items.get(torch.id), "the spent torch to go");
    });

    it("a hooded lantern shutters to 5 feet and opens again", async function () {
      const lantern = await give(actor, "Lantern, hooded");
      await give(actor, "Flask of oil");
      await doors().light({ actor, item: lantern });
      await until(() => feet()?.bright === 30, "the open lantern");
      await press(lantern, "shutterItem");
      await until(() => feet()?.bright === 5, "the closed hood");
      assert.deepEqual(feet(), { bright: 5, dim: 10 });
      await until(() => actor.sheet.element.querySelector(`[data-item-id="${lantern.id}"] [data-action="shutterItem"]`)?.textContent
        === game.i18n.localize("AZEROTH.Light.Unshutter"), "the button to offer the shutter open");
      await press(lantern, "shutterItem");
      await until(() => feet()?.bright === 30, "the open lantern again");
      await lantern.delete();
      await until(() => !feet(), "the dark");
    });

    it("a bundle is counted by the candle, and a candle is dim alone", async function () {
      const bundle = await give(actor, "Candles, a bundle of ten");
      await doors().light({ actor, item: bundle });
      await until(() => feet(), "the glow");
      assert.deepEqual(feet(), { bright: 0, dim: 5 });
      assert.deepEqual(fuel(bundle), { left: 9 });
      assert.equal(bundle.system.quantity, 1);
      await doors().putOut({ actor, item: bundle });
      await until(() => !feet(), "the dark");
      await pause(300);
      assert.deepEqual(fuel(bundle), { left: 9 }, "a candle put out went back in the bundle");
      await bundle.delete();
    });

    it("the stone burns with no clock on it, and in a fight a torch still dies by the clock", async function () {
      const stone = await give(actor, "Everburning stone");
      await doors().light({ actor, item: stone });
      await game.time.advance(100 * HOUR);
      await pause(400);
      assert.ok(effectOf(stone), "the stone went out");
      await doors().putOut({ actor, item: stone });
      await stone.delete();

      const torch = await give(actor, "Torch");
      const combat = await Combat.create({ scene: scene.id, combatants: [{ actorId: actor.id, tokenId: token.id, sceneId: scene.id }] });
      made.push(combat);
      await combat.startCombat();
      await doors().light({ actor, item: torch });
      await game.time.advance(HOUR - 60);
      await pause(400);
      assert.ok(effectOf(torch), "the torch died before its hour");
      await game.time.advance(60);
      await until(() => !actor.items.get(torch.id) && lights().length === 0, "the torch to burn out in the fight");
      await combat.delete();
    });

    it("one of two tokens of a creature lights its own torch, and its sheet has the button", async function () {
      const npc = await makeNpc("Bandit");
      await give(npc, "Torch");
      const data = await tokenData(npc, { actorLink: false });
      const [one, two] = await scene.createEmbeddedDocuments("Token", [{ ...data, x: 300, y: 300 }, { ...data, x: 2000, y: 300 }]);
      await until(() => one.object && two.object, "the two tokens");
      const torch = one.actor.items.find(i => i.name === "Torch");
      await one.actor.sheet.render({ force: true });
      await until(() => one.actor.sheet.rendered, "the creature's sheet");
      await press(torch, "lightItem", one.actor);
      await until(() => feet(one), "the first one's glow");
      assert.deepEqual(feet(one), { bright: 20, dim: 40 });
      assert.isNull(feet(two), "the other token glows too");
      assert.lengthOf(npc.effects.filter(e => e.flags[NS]?.light), 0, "the light was laid on the actor they were made from");
      await one.actor.sheet.close({ animate: false });
      await game.time.advance(HOUR + 1);
      await until(() => !feet(one) && !one.actor.items.get(torch.id), "its torch to burn out");
      assert.ok(two.actor.items.find(i => i.name === "Torch"), "the other token lost its torch");
    });
  });
}
