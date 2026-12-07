/**
 * Augments — the class equipment a caster casts through (07 §3, 08 §9;
 * D-674). Carried in the Ranged slot (D-850), one at a time, class-locked, and
 * worth its grade on the Casting Test and on nothing else.
 */

import { cleanup, firstFromPack, gearTab, give, inspect, made, makeCharacter, openSheet, pinDie, settle, PACK_FOR, KNOWN } from "./fixtures.mjs";
import { castFreeSpell, castWithDialog, useFeatureWithDialog } from "../applications/actions.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";
import { checkText } from "./geometry.mjs";

/** Wait for a condition. */
const until = async (fn, what, ms = 5000) => {
  for (let waited = 0; waited < ms; waited += 50) {
    if (fn()) return true;
    await new Promise(r => setTimeout(r, 50));
  }
  throw new Error(`timed out waiting for ${what}`);
};

/** An Augment from the gear pack, embedded on an actor. */
async function giveAugment(actor, name) {
  const pack = game.packs.get(PACK_FOR.equipment);
  const doc = (await pack.getDocuments()).find(d => d.name === name);
  if (!doc) throw new Error(`${name} is not in the gear pack`);
  const [item] = await actor.createEmbeddedDocuments("Item", [doc.toObject()], { ...KNOWN });
  return item;
}

/**
 * An item's card on the Gear tab, PICKED UP.
 *
 * The rows became bag tiles and hidden inspector cards (D-738), and every
 * control a row used to carry is on the card: a bare `[data-item-id]` finds
 * the tile first, which holds an icon and a badge and nothing to press.
 */
const rowFor = (sheet, id) => inspect(sheet, id);

export function augmentBatch(context) {
  const { describe, it, assert, after, before } = context;

  describe("Augments (07 §3, 08 §9; D-674)", function () {
    let setting;
    before(function () { setting = game.settings.get("azeroth-rpg", ROLL_DIALOG_SETTING); });
    after(async function () {
      this.timeout(90000);
      await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, setting);
      await cleanup();
    });

    it("the pack's twelve read as Augments, with their class and their grade", async function () {
      this.timeout(30000);
      const pack = await game.packs.get(PACK_FOR.equipment).getDocuments();
      const augments = pack.filter(d => d.system.augment);
      assert.isAtLeast(augments.length, 6, "the gear pack carries no Augments");
      const focus = augments.find(d => d.name === "Focus (+1)");
      assert.ok(focus, "no Focus (+1) in the pack");
      assert.deepEqual(
        { category: focus.system.augment.category, className: focus.system.augment.className, bonus: focus.system.augment.bonus, planted: focus.system.augment.planted },
        { category: "focus", className: "Mage", bonus: 1, planted: false },
        "the Focus does not read as the Mage's Augment at +1"
      );
      // A totem is planted, not held (07 §3).
      const totem = augments.find(d => d.name === "Totem (+1)");
      assert.isTrue(totem.system.augment.planted, "the totem does not read as planted");
      // A thing from another section is no Augment at all.
      const pack2 = pack.find(d => d.name === "Backpack");
      assert.isNull(pack2.system.augment, "a backpack reads as an Augment");
    });

    it("a Focus equips, and the button reads as every other item's does", async function () {
      this.timeout(60000);
      const actor = await makeCharacter({ name: "ZZ Aug Mage", classes: [["Mage", 1]] });
      const focus = await giveAugment(actor, "Focus (+1)");
      const sheet = await openSheet(actor);
      try {
        sheet.changeTab("gear", "primary");
        await settle();
        const button = (await rowFor(sheet, focus.id)).querySelector('[data-action="toggleEquipped"]');
        assert.ok(button, "an Augment offers no way to equip it");
        // The lead, 2026-09-07: the same word as every other row.
        assert.equal(button.textContent.trim(), game.i18n.localize("AZEROTH.Sheet.Equip"));
        assert.include(button.dataset.tooltip ?? "", "Mage", "the tooltip does not say whose Augment it is");

        // The click has to WRITE: an undefined `canCarry` threw here and the
        // button looked inert, which is what the lead saw (2026-09-07).
        button.click();
        await until(() => focus.system.equipped === true, "the focus to be equipped");
        await sheet.render({ force: true });
        await settle();
        assert.equal(
          (await rowFor(sheet, focus.id)).querySelector('[data-action="toggleEquipped"]').textContent.trim(),
          game.i18n.localize("AZEROTH.Sheet.Equipped"),
          "an equipped Augment does not say so"
        );
        const findings = checkText(gearTab(sheet));
        assert.deepEqual(findings, [], findings.map(f => `${f.kind} ${f.detail}`).join("; "));
      } finally {
        await sheet.close();
      }
    });

    it("the item sheet says whose Augment it is and what it is worth", async function () {
      this.timeout(30000);
      const pack = await game.packs.get(PACK_FOR.equipment).getDocuments();
      const focus = pack.find(d => d.name === "Focus (+1)");
      const sheet = focus.sheet;
      await sheet.render({ force: true });
      try {
        const labels = [...sheet.element.querySelectorAll(".azeroth-item__field")]
          .map(f => [f.querySelector("dt")?.textContent.trim(), f.querySelector("dd")?.textContent.trim()]);
        const forWhom = labels.find(([l]) => l === game.i18n.localize("AZEROTH.Item.AugmentClass"));
        const worth = labels.find(([l]) => l === game.i18n.localize("AZEROTH.Item.AugmentBonus"));
        assert.ok(forWhom, `the sheet does not say whose Augment it is: ${labels.map(l => l[0]).join(" | ")}`);
        assert.equal(forWhom[1], "Mage");
        assert.ok(worth, "the sheet does not say what the Augment is worth");
        assert.equal(worth[1], "1");
      } finally {
        await sheet.close();
      }
    });

    it("a thing that is no Augment says nothing about one", async function () {
      this.timeout(30000);
      const pack = await game.packs.get(PACK_FOR.equipment).getDocuments();
      const sheet = pack.find(d => d.name === "Backpack").sheet;
      await sheet.render({ force: true });
      try {
        // D4 §10.1: a field with nothing in it is omitted, never drawn blank.
        const labels = [...sheet.element.querySelectorAll(".azeroth-item__field dt")].map(dt => dt.textContent.trim());
        assert.notInclude(labels, game.i18n.localize("AZEROTH.Item.AugmentClass"));
        assert.notInclude(labels, game.i18n.localize("AZEROTH.Item.AugmentBonus"));
      } finally {
        await sheet.close();
      }
    });

    it("one at a time: a second Augment puts the first away (07 §3)", async function () {
      this.timeout(60000);
      const actor = await makeCharacter({ name: "ZZ Aug Two", classes: [["Mage", 5]] });
      const one = await giveAugment(actor, "Focus (+1)");
      const two = await giveAugment(actor, "Focus (+2)");
      const sheet = await openSheet(actor);
      try {
        sheet.changeTab("gear", "primary");
        await settle();
        (await rowFor(sheet, one.id)).querySelector('[data-action="toggleEquipped"]').click();
        await until(() => one.system.equipped === true, "the first focus in hand");
        await sheet.render({ force: true });
        await settle();
        (await rowFor(sheet, two.id)).querySelector('[data-action="toggleEquipped"]').click();
        await until(() => two.system.equipped === true, "the second focus in hand");
        assert.isFalse(one.system.equipped, "a caster is holding two Augments");
      } finally {
        await sheet.close();
      }
    });

    it("class-locked: a Warrior is refused the Mage's Focus (08 §9)", async function () {
      this.timeout(60000);
      const actor = await makeCharacter({ name: "ZZ Aug Warrior", classes: [["Warrior", 1]] });
      const focus = await giveAugment(actor, "Focus (+1)");
      const sheet = await openSheet(actor);
      try {
        sheet.changeTab("gear", "primary");
        await settle();
        (await rowFor(sheet, focus.id)).querySelector('[data-action="toggleEquipped"]').click();
        await new Promise(r => setTimeout(r, 400));
        assert.isFalse(focus.system.equipped, "a Warrior took up a Mage's Focus");
      } finally {
        await sheet.close();
      }
    });

    it("the Casting Test opens carrying the Augment, and the card counts it", async function () {
      this.timeout(60000);
      // 07 §3: it adds to the Casting Test. A skipped dialog still casts
      // through what is in hand, so the card is where this is checked.
      await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "skip");
      const source = await firstFromPack(PACK_FOR.spell, d => d.system.school === "fire" && d.system.tier === 1);
      const actor = await makeCharacter({ name: "ZZ Aug Caster", classes: [["Mage", 5]], spells: [source.name] });
      const spell = actor.items.find(i => i.type === "spell");
      const pool = actor.system.powers.find(p => p.name === "mana");
      await actor.updatePool({ itemId: pool.itemId, kind: "power", value: pool.max });

      const restore = pinDie(15);
      try {
        const without = await castWithDialog(actor, spell);
        assert.ok(without, "the cast posted no card");
        assert.isFalse(
          without.rolls[0].provenance.some(r => r.label === "AZEROTH.Cast.Augment"),
          "an Augment was counted with none in hand"
        );

        const focus = await giveAugment(actor, "Focus (+2)");
        await focus.update({ "system.equipped": true });
        await settle();
        await actor.updatePool({ itemId: pool.itemId, kind: "power", value: pool.max });
        const withOne = await castWithDialog(actor, spell);
        const row = withOne.rolls[0].provenance.find(r => r.label === "AZEROTH.Cast.Augment");
        assert.ok(row, "the card carries no Augment row with a focus in hand");
        assert.equal(row.value, 2, "the Focus (+2) was not worth two");
        assert.equal(withOne.rolls[0].total - without.rolls[0].total, 2, "the Augment did not reach the Test");
      } finally {
        restore();
      }
    });

    it("a totem is planted, so the dialog says the thirty feet rather than assuming it", async function () {
      this.timeout(60000);
      await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "always");
      const source = await firstFromPack(PACK_FOR.spell, d => d.system.school === "nature" && d.system.tier === 1);
      const actor = await makeCharacter({ name: "ZZ Aug Shaman", classes: [["Shaman", 1]], spells: [source.name] });
      const spell = actor.items.find(i => i.type === "spell");
      const totem = await giveAugment(actor, "Totem (+1)");
      await totem.update({ "system.equipped": true });
      await settle();

      const cast = castWithDialog(actor, spell);
      let dialog = null;
      for (let i = 0; i < 80 && !dialog; i++) {
        dialog = [...foundry.applications.instances.values()].find(a => a.id?.startsWith("azeroth-roll-")) ?? null;
        if (!dialog) await new Promise(r => setTimeout(r, 50));
      }
      try {
        assert.ok(dialog, "the casting dialog never opened");
        const box = dialog.element.querySelector('input[name="augment"]');
        assert.ok(box, "the dialog carries no Augment box");
        assert.equal(Number(box.value), 1, "the box did not open carrying the totem's point");
        assert.include(dialog.element.textContent, "30", "the dialog does not name the thirty feet a totem needs");
      } finally {
        dialog?.close();
        await cast.catch(() => null);
      }
    });

    // D-850 (the lead: "An augment should use the ranged weapon slot for all
    // classes"): pressed through the Gear tab's own Equip, the door a player uses.
    it("is carried in the Ranged slot: beside a two-handed staff, and a bow puts it away (D-850)", async function () {
      this.timeout(60000);
      const actor = await makeCharacter({ name: "ZZ Aug Ranged", classes: [["Mage", 3]] });
      const staff = await give(actor, "Quarterstaff", PACK_FOR.weapon);
      const focus = await giveAugment(actor, "Focus (+1)");
      const bow = await give(actor, "Shortbow", PACK_FOR.weapon);
      const sheet = await openSheet(actor);
      const press = async item => {
        await sheet.render({ force: true });
        await settle();
        (await rowFor(sheet, item.id)).querySelector('[data-action="toggleEquipped"]').click();
      };
      try {
        sheet.changeTab("gear", "primary");
        await press(staff);
        await until(() => staff.system.equipped === true, "the staff in hand");
        await press(focus);
        await until(() => focus.system.equipped === true, "the focus in the Ranged slot");
        assert.isTrue(staff.system.equipped, "a two-handed staff was put away for an Augment");
        await press(bow);
        await until(() => bow.system.equipped === true, "the bow in the Ranged slot");
        await until(() => focus.system.equipped === false, "the focus put away for the bow");
        assert.isTrue(staff.system.equipped, "the bow put the staff away");
      } finally {
        await sheet.close();
      }
    });

    // THE LEAD, 2026-12-06: *"augment adds to all casting tests."* A feature's Casting Test, a gate's,
    // the Doomguard's binding Test and a free cast all count the Augment in the Ranged slot, through
    // the one reader (`rules/augments.mjs#augmentModifierFor`); `augment-casting.test.mjs` holds the
    // census of the doors.
    describe("every Casting Test counts it (the lead, 2026-12-06)", function () {
      const AUGMENT = "AZEROTH.Cast.Augment";
      const rowOf = roll => (roll?.options?.provenance ?? roll?.provenance ?? []).find(r => r.label === AUGMENT) ?? null;
      const openDialog = () => [...foundry.applications.instances.values()]
        .find(a => a.rendered && String(a.id).startsWith("azeroth-roll-") && a.element?.querySelector('button[data-action="roll"]')) ?? null;
      const rollDialog = async () => { await until(openDialog, "the roll dialog", 10000); return openDialog(); };
      /** The dialog's own modifier list, as label -> the signed number it draws. */
      const listed = dialog => {
        const out = {};
        const list = dialog.element.querySelector(".azeroth-dialog-modifiers");
        for (const dt of list?.querySelectorAll("dt") ?? []) out[dt.textContent.trim()] = dt.nextElementSibling?.textContent?.trim() ?? "";
        return out;
      };
      const gateWindow = () => ({ ok: true, castId: "ZZAUGMENTWINDOW0", banes: 0 });
      const keepCards = actor => made.push(...game.messages.filter(m => m.speaker?.actor === actor.id));

      it("the Doomguard's binding Test lists the Warlock's Grimoire and counts it", async function () {
        this.timeout(90000);
        const workflows = game.system.azeroth.workflows;
        const warlock = await makeCharacter({ name: "ZZ Aug Doomguard", classes: [["Warlock", 5]] });
        const grimoire = await giveAugment(warlock, "Grimoire (+2)");
        await grimoire.update({ "system.equipped": true });
        await settle();
        const restore = pinDie(10);
        try {
          // Through the dialog: the Augment is a standing line in its own list, labelled and numbered.
          await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "always");
          const pending = workflows.doomguardBindingTest(warlock, { dc: 15, window: gateWindow(), name: "Doomguard", feature: "Bound Demon" });
          const dialog = await rollDialog();
          assert.equal(listed(dialog)[game.i18n.localize(AUGMENT)], "+2", "the binding Test's dialog does not list the Grimoire's +2");
          dialog.element.querySelector('button[data-action="roll"]').click();
          const withOne = await pending;
          assert.ok(withOne?.roll, "the binding Test rolled nothing");
          assert.equal(rowOf(withOne.roll)?.value, 2, "the card's provenance carries no Augment row of 2");

          // A skipped dialog counts it as well, and with it put away the row is gone and the total 2 lower.
          await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "skip");
          const skipped = await workflows.doomguardBindingTest(warlock, { dc: 15, window: gateWindow(), name: "Doomguard", feature: "Bound Demon" });
          assert.equal(rowOf(skipped.roll)?.value, 2, "a skipped binding Test dropped the Augment");
          await grimoire.update({ "system.equipped": false });
          await settle();
          const without = await workflows.doomguardBindingTest(warlock, { dc: 15, window: gateWindow(), name: "Doomguard", feature: "Bound Demon" });
          assert.isNull(rowOf(without.roll), "an Augment was counted with none in hand");
          assert.equal(skipped.roll.total - without.roll.total, 2, "the Grimoire did not reach the binding Test");
        } finally {
          restore();
          keepCards(warlock);
        }
      });

      it("a feature's Casting Test and a gate's count it, and the feature's dialog lists it", async function () {
        this.timeout(90000);
        const workflows = game.system.azeroth.workflows;
        const priest = await makeCharacter({ name: "ZZ Aug Mend", classes: [["Priest", 1]] });
        const reliquary = await giveAugment(priest, "Reliquary (+1)");
        await reliquary.update({ "system.equipped": true });
        const mendOf = () => priest.items.find(i => i.type === "feature" && i.name === "Mend") ?? null;
        await until(mendOf, "Mend granted");
        const mend = mendOf();
        await settle();
        const pool = priest.system.powers.find(p => p.name === "mana");
        await priest.updatePool({ itemId: pool.itemId, kind: "power", value: pool.max });
        // The feature's own dialog, opened from the door the sheet's Use presses: the line is listed.
        await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "always");
        const opened = useFeatureWithDialog(priest, mend);
        const dialog = await rollDialog();
        try {
          assert.equal(listed(dialog)[game.i18n.localize(AUGMENT)], "+1", "Mend's dialog does not list the Reliquary's +1");
        } finally {
          await dialog.close();
          await opened.catch(() => null);
        }
        const self = {
          tokenId: null, sceneId: null, actorId: priest.id, name: priest.name, defense: 10,
          apByLocation: { body: 0, head: 0, limb: 0 }, absent: [], wardBySchool: {}, schoolArmor: {}, immune: [], vulnerable: [],
          statuses: [], conditions: {}, size: null, swarm: false, creatureType: null, acted: null, speedDropped: false,
          health: { value: priest.system.health.value, max: priest.system.health.max }
        };
        const restore = pinDie(15);
        try {
          // The Use itself, with no dialog: the roll's own rows carry it.
          const card = await workflows.useFeature({ actor: priest, item: mend, targets: [self] });
          assert.ok(card, "Mend was refused");
          made.push(card);
          assert.equal(rowOf(card.rolls[0])?.value, 1, "Mend's Casting Test carries no Augment row of 1");
          // A gate's Casting Test, made straight (04's Everlasting Affliction's gate, D-778).
          const gate = await workflows.gateCastingTest(priest, { dc: 10, window: gateWindow() });
          assert.equal(rowOf(gate)?.value, 1, "the gate's Casting Test carries no Augment row of 1");
        } finally {
          restore();
          keepCards(priest);
        }
      });

      it("a free cast's box opens carrying it, as the spell's own cast does", async function () {
        this.timeout(60000);
        const source = await firstFromPack(PACK_FOR.spell, d => d.system.school === "fire" && d.system.tier === 1);
        const mage = await makeCharacter({ name: "ZZ Aug Free", classes: [["Mage", 3]], spells: [source.name] });
        const focus = await giveAugment(mage, "Focus (+2)");
        await focus.update({ "system.equipped": true });
        await settle();
        await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "always");
        const pending = castFreeSpell(mage, source.name, { by: "ZZ" });
        const dialog = await rollDialog();
        try {
          const box = dialog.element.querySelector('input[name="augment"]');
          assert.ok(box, "the free cast's dialog carries no Augment box");
          assert.equal(Number(box.value), 2, "the free cast's box opened without the Focus's +2");
        } finally {
          await dialog.close();
          await pending.catch(() => null);
        }
      });
    });
  });
}
