/**
 * Weapon training, 0.19.4 (D-2543 to D-2545): what a class's Weapons row trains, read where a player
 * sees it.
 *
 * `rules/equipment-training.test.mjs` holds the reader against every shipped weapon and
 * `migrations/0.19.4-weapon-training.test.mjs` holds the migration against a stub world. Neither can
 * see the real surfaces: the Combat tab's untrained mark on a weapon row (`item-icon.hbs`'s
 * `azeroth-untrained`, drawn from `character-sheet.mjs#trainingTip`), the roll dialog's untrained
 * Bane (`modifiers.mjs`: an AUTOMATIC ticked line naming the weapon where the weapon is untrained,
 * and only the unticked judgement line where it is trained), and the migration over a real world
 * item. So this batch makes ZZ characters through the fixtures, reads the rendered sheet, opens the
 * attack's own dialog through the row's Attack button and dismisses it, and runs the migration's own
 * judgements and item builder over a world class item stamped with the old row, writing nothing else.
 *
 * The roll-dialog setting is set to `"always"` for the batch and put back in `after`, because the
 * smoke harness presses Roll on every roll dialog while it is `"skip"` (CLAUDE.md §14).
 */

import { cleanup, dialogFor, fromPack, made, makeCharacter, openSheet, settle } from "./fixtures.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";
import { OLD_WEAPONS, classItemUpdate, packCarriesTraining, rulesPackCarriesTraining } from "../migrations/0.19.4-weapon-training.mjs";
import { forgetPacks, packSystems } from "../migrations/walk.mjs";

const NS = "azeroth-rpg";

/** Wait for an application to leave `instances`. */
async function gone(app, ms = 3000) {
  for (let i = 0; i < ms / 100 && foundry.applications.instances.has(app.id); i++) await new Promise(r => setTimeout(r, 100));
}

/** The Combat tab's row for a weapon, scoped to that tab (CLAUDE.md §15: a second surface). */
function weaponRow(sheet, item) {
  return sheet.element.querySelector(`section[data-tab="combat"] li.azeroth-weapon[data-item-id="${item.id}"]`);
}

/** Whether the row's icon carries the untrained mark, and its words. */
function markOf(sheet, item) {
  const row = weaponRow(sheet, item);
  if (!row) throw new Error(`no Combat row for ${item.name}`);
  const icon = row.querySelector(".azeroth-icon");
  return { marked: Boolean(icon?.classList.contains("azeroth-untrained")), tip: icon?.dataset.tooltip ?? null };
}

/** The held weapon by name. */
const held = (actor, name) => actor.items.find(i => i.type === "weapon" && i.name === name);

export function weaponTrainingBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("Weapon training, 0.19.4 (D-2543 to D-2545)", function () {
    let setting;
    const untrainedTip = () => game.i18n.localize("AZEROTH.Training.weapon");

    before(function () { setting = game.settings.get(NS, ROLL_DIALOG_SETTING); });
    after(async function () {
      this.timeout(60000);
      await game.settings.set(NS, ROLL_DIALOG_SETTING, setting);
      await cleanup();
    });

    /**
     * Open the attack dialog from the row's own Attack button and read the untrained line, then
     * dismiss it. The weapon is equipped first, as a player readies it.
     */
    const untrainedLine = async (sheet, actor, item) => {
      await item.update({ "system.equipped": true });
      await settle();
      const button = weaponRow(sheet, item)?.querySelector('[data-action="rollAttack"]');
      if (!button) throw new Error(`no Attack button on ${item.name}'s row`);
      button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      const dialog = await dialogFor(actor);
      if (!dialog) throw new Error(`the roll dialog did not open for ${item.name}`);
      try {
        const input = dialog.element.querySelector('form input[name="line-untrained"]');
        const automatic = Boolean(input?.closest("fieldset")?.querySelector("legend")?.textContent
          ?.includes(game.i18n.localize("AZEROTH.Dialog.Automatic")));
        return { present: Boolean(input), checked: input?.checked === true, automatic, text: input?.closest("label")?.textContent ?? "" };
      } finally {
        await dialog.close();
        await gone(dialog);
      }
    };

    it("a Mage is trained in the Longsword and not the Greatsword: the row's mark and the dialog's Bane", async function () {
      this.timeout(60000);
      await game.settings.set(NS, ROLL_DIALOG_SETTING, "always");
      const actor = await makeCharacter({ name: "ZZ Training Mage", classes: [["Mage", 1]], weapons: ["Longsword", "Greatsword"] });
      assert.equal(actor.items.find(i => i.type === "class")?.system.weapons, "Daggers, one-handed swords, staves, wands",
        "the Mage's class item carries 02 section 7's new row");
      const longsword = held(actor, "Longsword");
      const greatsword = held(actor, "Greatsword");
      const sheet = await openSheet(actor);
      try {
        sheet.changeTab("combat", "primary");
        await settle();
        const greatMark = markOf(sheet, greatsword);
        assert.isTrue(greatMark.marked, "the Greatsword's row carries no untrained mark");
        assert.equal(greatMark.tip, untrainedTip(), "the Greatsword's mark does not say why in words");
        assert.isFalse(markOf(sheet, longsword).marked, "the Longsword's row is marked untrained");

        const great = await untrainedLine(sheet, actor, greatsword);
        assert.isTrue(great.present && great.checked && great.automatic, "the Greatsword's attack has no ticked automatic untrained Bane");
        assert.include(great.text, "Greatsword", "the untrained line does not name the Greatsword");

        const long = await untrainedLine(sheet, actor, longsword);
        assert.isFalse(long.checked, "the Longsword's attack ticks the untrained Bane");
        assert.isFalse(long.automatic, "the Longsword's untrained line is automatic; only the table's unticked line may stand");
      } finally {
        await sheet.close();
      }
    });

    it("a Priest is trained in the Censer (08 section 7's implements count under wands)", async function () {
      this.timeout(60000);
      const actor = await makeCharacter({ name: "ZZ Training Priest", classes: [["Priest", 1]], weapons: ["Censer"] });
      const sheet = await openSheet(actor);
      try {
        sheet.changeTab("combat", "primary");
        await settle();
        assert.isFalse(markOf(sheet, held(actor, "Censer")).marked, "the Censer's row is marked untrained");
      } finally {
        await sheet.close();
      }
    });

    it("a Rogue is trained in the Blackjack (light clubs) and not the Greatclub", async function () {
      this.timeout(60000);
      const actor = await makeCharacter({ name: "ZZ Training Rogue", classes: [["Rogue", 1]], weapons: ["Blackjack", "Greatclub"] });
      const sheet = await openSheet(actor);
      try {
        sheet.changeTab("combat", "primary");
        await settle();
        assert.isFalse(markOf(sheet, held(actor, "Blackjack")).marked, "the Blackjack's row is marked untrained");
        assert.isTrue(markOf(sheet, held(actor, "Greatclub")).marked, "the Greatclub's row carries no untrained mark");
      } finally {
        await sheet.close();
      }
    });

    it("migration 0.19.4 gives a world class item still holding the old row the new one, once", async function () {
      this.timeout(120000);
      const source = (await fromPack("azeroth-rpg.classes", "Mage")).toObject();
      const fresh = source.system.weapons;
      assert.notEqual(fresh, OLD_WEAPONS.mage, "the classes pack still holds the old Mage row");
      delete source._id;
      const item = await Item.create({ ...source, name: "ZZ Training Mage class", system: { ...source.system, weapons: OLD_WEAPONS.mage } });
      made.push(item);
      assert.equal(item.system.weapons, OLD_WEAPONS.mage, "the fixture did not store the old row");

      // **NOTHING OUTSIDE THE FIXTURE IS WRITTEN** (the code review): `migrate` walks the whole test
      // world and repairs its rules chapters, which would leave *(book)* pages behind. The case reads the
      // real packs through the migration's own judgements and runs the walk's own item builder over its
      // fixture alone, written with the options `walkWorld` uses.
      const classes = await packSystems("azeroth-rpg.classes");
      assert.isTrue(packCarriesTraining(classes), "the classes pack would defer the migration");
      const rulesDocs = await game.packs.get("azeroth-rpg.rules").getDocuments();
      const chapters = rulesDocs.map(d => ({ name: d.name, pages: [...d.pages].map(p => ({ text: p.text?.content ?? "" })) }));
      assert.isTrue(rulesPackCarriesTraining(chapters, classes), "the rules pack would defer the migration");

      let writes = 0;
      const hook = Hooks.on("updateItem", doc => { if (doc.id === item.id) writes++; });
      const pass = async () => {
        const doc = game.items.get(item.id);
        const update = classItemUpdate(doc, classes, () => {});
        // Core writes `_id` into, and expands, the change object it is handed: hand it a copy.
        if (update) await doc.update({ ...update }, { render: false, diff: false, azerothBags: "bypass" });
        return update;
      };
      try {
        assert.deepEqual(await pass(), { "system.weapons": fresh }, "the builder did not give the old row the pack's");
        assert.equal(game.items.get(item.id).system.weapons, fresh, "the world class item did not take the new row");
        assert.equal(writes, 1, "the item was not written exactly once");

        assert.isNull(await pass(), "a second pass built an update");
        assert.equal(writes, 1, "a second pass wrote the item again");
        assert.equal(game.items.get(item.id).system.weapons, fresh);
      } finally {
        Hooks.off("updateItem", hook);
        // `runMigrations` empties the pack cache when its chain ends; a read made by hand does the same.
        forgetPacks();
      }
    });
  });
}
