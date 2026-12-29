/**
 * The interface's sounds, each at its own moment and once (D-2599 to D-2602).
 *
 * `rules/ui-sounds.test.mjs` holds the table, the materials and the judgements. What it cannot see is
 * whether the right control plays the right key, and that nothing else does. So every case here
 * presses the control a person presses, with a recorder in the player's place, and reads back EVERY key
 * asked for: one press, one key.
 *
 * Two real clients (who hears whose coin, and an offer arriving) are `tests/e2e/ui-sounds-player.spec.mjs`.
 */

import {
  bagZone, cleanup, forgeDrop, fromPack, gearInspector, gearTab, gearTile, give, inspect, makeCharacter, makeNpc, openSheet, settle, PACK_FOR
} from "./fixtures.mjs";
import { RecordingSounder } from "./ui-sound-recorder.mjs";
import { QUIET_COIN, UI_SOUNDS_SETTING, playUI } from "../helpers/ui-sound.mjs";
import { ACT_MS, REPEAT_MS, REPEAT_OF } from "../rules/ui-sounds.mjs";
import { PlayersHandbook } from "../applications/handbook.mjs";
import { AzerothWorldMap } from "../applications/world-map.mjs";

const NS = "azeroth-rpg";
const pause = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what, ms = 15000) => {
  const t0 = Date.now();
  let value = await fn();
  while (!value) {
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`);
    await pause(30);
    value = await fn();
  }
  return value;
};

export function uiSoundsBatch(context) {
  const { describe, it, assert, before, after, beforeEach } = context;

  describe("One sound for each thing you do (D-2600)", function () {
    this.timeout(120000);
    const recorder = new RecordingSounder();
    let previous = null;
    let was = true;
    let actor = null;
    let sheet = null;

    /** Everything asked for since the last look, once the presses have had time to ask twice. */
    const heard = async (ms = 250) => { await pause(ms); return recorder.take(); };
    /** Press, wait for what it did, and answer every key it played. */
    const plays = async (act, done, what) => {
      await heard(REPEAT_MS + 30);
      await act();
      if (done) await until(done, what);
      return heard();
    };
    const held = id => actor.items.get(id);
    const gear = async () => {
      if (!sheet.rendered) await openSheet(actor);
      sheet.changeTab("gear", "primary");
      await sheet.render();
      await settle();
    };
    const dragFrom = el => el.dispatchEvent(new DragEvent("dragstart", { dataTransfer: new DataTransfer(), bubbles: true, cancelable: true }));
    const dataFor = item => ({ type: "Item", uuid: item.uuid });
    /** The sidebar's own row for an actor: what a person clicks to open a sheet. */
    const row = a => ui.actors.element.querySelector(`[data-entry-id="${a.id}"] .entry-name`);
    const closeButton = app => app.element.querySelector('.window-header [data-action="close"]');

    before(async function () {
      was = game.settings.get(NS, UI_SOUNDS_SETTING);
      await game.settings.set(NS, UI_SOUNDS_SETTING, true);
      previous = game.system.azeroth.sounds.setSounder(recorder);
      actor = await makeCharacter({ name: "ZZ Sounds", race: "Human", classes: [["Warrior", 5]], bags: ["Backpack", "Sack"] });
      sheet = actor.sheet;
    });

    beforeEach(() => { recorder.unlocked = true; recorder.take(); });

    after(async function () {
      this.timeout(180000);
      game.system.azeroth.sounds.setSounder(previous);
      await game.settings.set(NS, UI_SOUNDS_SETTING, was);
      await cleanup();
    });

    it("a character made with a class, a race and bags, and leveled, made no sound at all", async function () {
      recorder.take();
      const other = await makeCharacter({ name: "ZZ Sounds Bulk", race: "Orc", classes: [["Warrior", 5]], bags: ["Backpack"], armor: ["Field plate"] });
      await other.update({ "system.classes": other._source.system.classes.map(c => ({ ...c, level: 9 })) });
      await other.update({ "system.coin": 5000 }, { [QUIET_COIN]: true });
      const taken = other.items.find(i => i.type === "talent" && !i.system.race);
      await taken.update({ "system.taken": 1 });
      await other.longRest?.({ dialog: false });
      assert.deepEqual(await heard(600), []);
    });

    it("the character sheet opens and closes, and a render between them is silent", async function () {
      await ui.actors.render();
      const name = await until(() => row(actor), "the actor's row in the sidebar");
      assert.deepEqual(await plays(() => name.click(), () => sheet.rendered && sheet.element?.querySelector("nav.sheet-tabs"), "the sheet to open"), ["sheet-open"]);
      assert.deepEqual(await plays(() => sheet.render({ force: true })), [], "a second render");
      assert.deepEqual(await plays(() => closeButton(sheet).click(), () => !sheet.element, "the sheet to close"), ["sheet-close"]);
    });

    it("a tab pressed is a tab, the tab already showing is not, and one changed by code is not", async function () {
      await openSheet(actor);
      const tab = id => sheet.element.querySelector(`nav.sheet-tabs [data-tab="${id}"]`);
      sheet.changeTab("core", "primary");
      assert.deepEqual(await plays(() => tab("gear").click()), ["tab"]);
      assert.deepEqual(await plays(() => tab("gear").click()), []);
      assert.deepEqual(await plays(() => sheet.changeTab("core", "primary")), []);
    });

    it("a bag's tile opens the bag, another thing's closes it, and neither is a tab", async function () {
      const torch = await give(actor, "Torch");
      await gear();
      const sack = actor.items.find(i => i.name === "Sack");
      const pack = actor.items.find(i => i.name === "Backpack");
      assert.deepEqual(await plays(() => gearTile(sheet, sack.id).click()), ["bag-open"]);
      assert.deepEqual(await plays(() => gearTile(sheet, sack.id).click()), [], "the same bag again");
      assert.deepEqual(await plays(() => gearTile(sheet, pack.id).click()), ["bag-open"], "from one bag to the next");
      assert.deepEqual(await plays(() => gearTile(sheet, torch.id).click()), ["bag-close"]);
      assert.deepEqual(await plays(() => gearTile(sheet, torch.id).click()), []);
      await torch.delete();
    });

    it("plate dragged onto the figure is lifted once and lands once, whatever it puts away", async function () {
      const chain = await give(actor, "Chain shirt", PACK_FOR.armor);
      await chain.update({ "system.equipped": true });
      const plate = await give(actor, "Field plate", PACK_FOR.armor);
      await gear();
      assert.deepEqual(await plays(() => dragFrom(gearTile(sheet, plate.id))), ["plate-up"]);
      assert.deepEqual(await plays(() => forgeDrop(bagZone(sheet, "equipped"), dataFor(plate)),
        () => held(plate.id).system.equipped && !held(chain.id).system.equipped, "the plate to go on and the mail to come off"), ["plate-down"]);
      // Dropped where it already is: nothing changed.
      await gear();
      assert.deepEqual(await plays(() => forgeDrop(bagZone(sheet, "equipped"), dataFor(plate))), []);
      // A drag let go outside the window: the lift alone.
      assert.deepEqual(await plays(() => dragFrom(gearTile(sheet, chain.id))), ["chain-up"]);
      await actor.deleteEmbeddedDocuments("Item", [plate.id, chain.id]);
    });

    it("Equip puts a thing on, Unequip takes it off, and full bags refuse with one sound", async function () {
      const mace = await give(actor, "Mace", PACK_FOR.weapon);
      await gear();
      const button = async () => { await inspect(sheet, mace.id); return gearInspector(sheet, mace.id).querySelector('[data-action="toggleEquipped"]'); };
      let press = await button();
      assert.deepEqual(await plays(() => press.click(), () => held(mace.id).system.equipped, "the mace in the hand"), ["blade-down"]);
      await gear();
      press = await button();
      assert.deepEqual(await plays(() => press.click(), () => !held(mace.id).system.equipped, "the mace put away"), ["blade-up"]);

      // Every bag slot taken, the mace in the hand: it has nowhere to come off to.
      await held(mace.id).update({ "system.equipped": true });
      const torch = (await fromPack(PACK_FOR.equipment, "Torch")).toObject();
      const filled = await actor.createEmbeddedDocuments("Item", Array.from({ length: 80 }, () => foundry.utils.deepClone(torch)));
      await gear();
      press = await button();
      await heard();
      assert.deepEqual(await plays(() => press.click()), ["refused"]);
      assert.isTrue(held(mace.id).system.equipped, "the refused mace came off");
      await actor.deleteEmbeddedDocuments("Item", [mace.id, ...filled.map(i => i.id)]);
    });

    it("the Equipped box on a thing's own sheet sounds as it moves, and its other fields do not", async function () {
      const cloak = await give(actor, "Cloak");
      const app = await openSheet(cloak);
      const field = name => app.element.querySelector(`[name="${name}"]`);
      try {
        const box = await until(() => field("system.equipped"), "the Equipped box");
        assert.deepEqual(await plays(() => box.click(), () => held(cloak.id).system.equipped, "the cloak to go on"), ["cloth-down"]);
        await until(() => field("system.equipped")?.checked, "the box to show it");
        assert.deepEqual(await plays(() => { field("name").value = "Cloak of quiet"; field("name").dispatchEvent(new Event("change", { bubbles: true })); },
          () => held(cloak.id).name === "Cloak of quiet", "the name to be saved"), []);
      } finally {
        await app.close();
      }
      await cloak.delete();
    });

    it("Clean Up Bags sweeps once, and says nothing where nothing moves", async function () {
      const torch = await give(actor, "Torch");
      await torch.update({ "system.well": 12 });
      await gear();
      const press = () => gearTab(sheet).querySelector('[data-action="tidyBags"]').click();
      assert.deepEqual(await plays(press, () => held(torch.id).system.well !== 12, "the torch to move"), ["tidy"]);
      await gear();
      assert.deepEqual(await plays(press), []);
      await torch.delete();
    });

    it("a point spent chimes; a point taken back does not", async function () {
      if (!sheet.rendered) await openSheet(actor);
      sheet.changeTab("progress", "primary");
      await settle();
      const branch = await until(() => [...sheet.element.querySelectorAll('[data-action="openBranch"]')].find(b => b.dataset.branch === "Warrior/Arms"), "the Arms branch");
      assert.deepEqual(await plays(() => branch.click(), () => sheet.element.querySelector(".azeroth-tree .azeroth-talent"), "the tree"), [], "opening a tree");
      const take = await until(() => [...sheet.element.querySelectorAll('[data-action="takeTalent"]')].find(b => !b.disabled && !held(b.dataset.itemId)?.system.race),
        "a talent that may be learned");
      const id = take.dataset.itemId;
      assert.deepEqual(await plays(() => take.click(), () => held(id).system.taken === 1, "the point to be spent"), ["talent-learn"]);
      // Found again at the press: the tree is redrawn after a point is spent, and a button held over that is no longer on it.
      const back = () => sheet.element.querySelector(`[data-action="untakeTalent"][data-item-id="${id}"]`);
      await until(back, "the point's Take back");
      assert.deepEqual(await plays(async () => (await until(back, "the point's Take back")).click(), () => !held(id).system.taken, "the point to come back"), []);
    });

    it("the purse chinks by how much moved, for a write the GM makes on an open sheet", async function () {
      await actor.update({ "system.coin": 200 }, { [QUIET_COIN]: true });
      await gear();
      const type = async value => {
        const input = gearTab(sheet).querySelector('input[name="system.coin"]');
        input.value = value;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      };
      assert.deepEqual(await plays(() => type(260), () => actor.system.coin === 260, "a few coppers"), ["coins-few"]);
      assert.deepEqual(await plays(() => type(60), () => actor.system.coin === 60, "two silver spent"), ["coins-many"]);
      assert.deepEqual(await plays(() => actor.update({ "system.coin": 900 }, { [QUIET_COIN]: true })), [], "a bulk write");
      // Buying: the coin goes and the thing arrives, and the coin is what is heard.
      const bread = (await fromPack(PACK_FOR.equipment, "Torch")).toObject();
      assert.deepEqual(await plays(async () => {
        await actor.update({ "system.coin": 899 });
        await actor.createEmbeddedDocuments("Item", [bread]);
      }), ["coins-few"]);
      // An effect that shows a fuller purse than is stored: ten coppers are still ten.
      const [glamour] = await actor.createEmbeddedDocuments("ActiveEffect", [{
        name: "ZZ Fool's gold", system: { changes: [{ key: "system.coin", type: "add", value: 5000, phase: "initial" }] }
      }]);
      assert.isAbove(actor.system.coin, actor._source.system.coin, "the effect never showed");
      assert.deepEqual(await plays(() => actor.update({ "system.coin": 889 })), ["coins-few"], "ten coppers under an effect");
      await glamour.delete();
      await sheet.close();
      assert.deepEqual(await plays(() => actor.update({ "system.coin": 10 })), [], "a GM's write with the sheet shut");
    });

    it("a creature's gear sounds the same, and its spells and talents make none", async function () {
      const npc = await makeNpc("Bandit");
      const bow = await give(npc, "Longbow", PACK_FOR.weapon);
      const app = await openSheet(npc);
      try {
        app.changeTab("gear", "primary");
        await settle();
        const line = await until(() => app.element.querySelector(`section[data-tab="gear"] .draggable[data-item-id="${bow.id}"]`), "the bow's row");
        assert.deepEqual(await plays(() => dragFrom(line)), ["wood-up"]);
        const was = npc.items.get(bow.id).system.equipped === true;
        const press = app.element.querySelector(`section[data-tab="gear"] [data-item-id="${bow.id}"] [data-action="toggleEquipped"]`);
        assert.deepEqual(await plays(() => press.click(), () => npc.items.get(bow.id).system.equipped !== was, "the bow to move"), [was ? "wood-up" : "wood-down"]);
      } finally {
        await app.close();
      }
      const talent = actor.items.find(i => i.type === "talent");
      assert.deepEqual(await plays(() => forgeDrop(document.body, dataFor(talent))), []);
    });

    it("the Players Handbook opens, turns its pages and closes", async function () {
      await ui.journal.render();
      const door = await until(() => [...ui.journal.element.querySelectorAll("button")].find(b => b.textContent.trim() === game.i18n.localize("AZEROTH.Handbook.Title")),
        "the Handbook's button under the Journals");
      const book = () => [...foundry.applications.instances.values()].find(a => a instanceof PlayersHandbook);
      const go = action => book().element.querySelector(`[data-action="${action}"]:not([disabled])`);
      assert.deepEqual(await plays(() => door.click(), () => book()?.rendered && go("handbookGo"), "the book to open"), ["book-open"]);
      const first = book().element.querySelector('.ph-section[data-action="handbookGo"], [data-action="handbookGo"]');
      assert.deepEqual(await plays(() => first.click(), () => go("handbookBack"), "a page to turn"), ["page-turn"]);
      assert.deepEqual(await plays(() => go("handbookBack").click(), () => go("handbookForward"), "the page before"), ["page-turn"]);
      assert.deepEqual(await plays(() => go("handbookSize").click()), [], "larger letters");
      const app = book();
      assert.deepEqual(await plays(() => closeButton(app).click(), () => !app.element, "the book to close"), ["book-close"]);
    });

    it("the world map unfolds as it opens, and closing it is silent", async function () {
      const door = await until(() => document.querySelector(".azeroth-world-map-open"), "the map's button");
      const map = () => [...foundry.applications.instances.values()].find(a => a instanceof AzerothWorldMap);
      assert.deepEqual(await plays(() => door.click(), () => map()?.rendered, "the map to open"), ["map-open"]);
      const app = map();
      assert.deepEqual(await plays(() => app.close(), () => !app.element, "the map to close"), []);
    });

    it("a warning answers a press; one nobody pressed for is silent, and so is a sheet another client shuts", async function () {
      const button = document.createElement("button");
      button.addEventListener("click", () => ui.notifications.warn("ZZ a refusal"));
      document.body.append(button);
      try {
        assert.deepEqual(await plays(() => button.click()), ["refused"]);
        const gone = await makeCharacter({ name: "ZZ Sounds Deleted" });
        await openSheet(gone);
        await pause(ACT_MS + 200);
        recorder.take();
        ui.notifications.warn("ZZ a warning from the background");
        await gone.delete();
        assert.deepEqual(await heard(600), []);
      } finally {
        button.remove();
        ui.notifications.clear();
      }
    });

    it("a player's request waiting here is not the GM refused, and what the GM presses since is", async function () {
      const player = game.users.find(u => !u.isGM);
      if (!player) this.skip();
      const [listener] = game.socket.listeners("userQuery");
      const name = "azeroth-rpg.zzSoundProbe";
      let release = null;
      CONFIG.queries[name] = () => new Promise(r => { release = r; });
      const button = document.createElement("button");
      button.addEventListener("click", () => ui.notifications.warn("ZZ the GM's own refusal"));
      document.body.append(button);
      try {
        document.body.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await pause(20);
        const waiting = listener.call(game.socket, player.id, foundry.utils.randomID(), name, {}, {}, () => {});
        await until(() => release, "the request to arrive");
        assert.deepEqual(await plays(() => ui.notifications.warn("ZZ the player's refusal")), []);
        assert.deepEqual(await plays(() => button.click()), ["refused"]);
        release();
        await waiting;
      } finally {
        release?.();
        delete CONFIG.queries[name];
        button.remove();
        ui.notifications.clear();
      }
    });

    it("a sheet in its own window: its presses count, and so does its close", async function () {
      await openSheet(actor);
      await pause(ACT_MS + 200);
      await sheet.detachWindow();
      const own = await until(() => sheet.window?.windowId && sheet.element?.ownerDocument.defaultView !== window && sheet.element.ownerDocument.defaultView, "the sheet's own window");
      try {
        recorder.take();
        const tab = sheet.element.querySelector('nav.sheet-tabs [data-tab="combat"]');
        assert.deepEqual(await plays(() => tab.dispatchEvent(new own.MouseEvent("click", { bubbles: true, cancelable: true }))), ["tab"]);
        ui.notifications.warn("ZZ a refusal answering the other window");
        assert.deepEqual(await heard(), ["refused"]);
      } finally {
        await sheet.close();
        ui.notifications.clear();
      }
      assert.deepEqual(await heard(), ["sheet-close"]);
    });

    it("an echo, the setting off, a locked page and a name nobody knows are silent", async function () {
      await heard(REPEAT_MS + 30);
      assert.isTrue(playUI("offer"));
      assert.isFalse(playUI("offer"), "the same sound inside its own echo");
      assert.isTrue(playUI("request"), "another sound beside it");
      await pause(REPEAT_MS + 10);
      assert.isTrue(playUI("offer"));
      assert.isFalse(playUI("bell"));
      await pause(REPEAT_OF.refused);
      assert.isTrue(playUI("refused"));
      await pause(REPEAT_MS + 10);
      assert.isFalse(playUI("refused"), "a held key's next step");
      recorder.unlocked = false;
      assert.isFalse(playUI("tidy"));
      recorder.unlocked = true;
      await game.settings.set(NS, UI_SOUNDS_SETTING, false);
      assert.isFalse(playUI("tidy"));
      await game.settings.set(NS, UI_SOUNDS_SETTING, true);
      assert.deepEqual(recorder.take(), ["offer", "request", "offer", "refused"]);
    });
  });
}
