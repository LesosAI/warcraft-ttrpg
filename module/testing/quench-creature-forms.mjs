/**
 * **14's CREATURES THAT CHANGE SHAPE, ON A LIVE BOARD** (`rules/creature-forms.mjs` is the law, held to the chapter
 * by its Vitest). What no Vitest reaches: the press on the sheet, the token wearing the form's art and getting its
 * own back, the hooks that follow an unlinked token's Health, and the doors a form shuts.
 */

import { takeCreatureForm } from "../effects/creature-forms.mjs";
import { CREATURE_FORMS } from "../rules/creature-forms.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";
import { cleanup, giveTurn, made, openSheet, pinDie, settle, tokenData, tokenDrawn, warnings, fromPack } from "./fixtures.mjs";

async function until(fn, what, ms = 20000) {
  const start = Date.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() - start > ms) throw new Error(`timed out waiting for ${what}`);
    await new Promise(r => setTimeout(r, 50));
  }
}

const artOf = async name => (await fromPack("azeroth-rpg.bestiary", name)).prototypeToken.texture.src;
const formOf = actor => (actor.shape?.kind === "creature" ? actor.shape.forms[0]?.creature?.form ?? null : null);

export function creatureFormsBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("A creature's own second form, as its block writes it (14)", function () {
    this.timeout(90000);
    let dialog = null;
    let wasViewing = null;
    let scene = null;
    let at = 200;

    /** An UNLINKED token of a 14 creature, as a GM drops one: its actor is the token's own. */
    async function drop(name) {
      const source = await fromPack("azeroth-rpg.bestiary", name);
      const actor = await Actor.create({ ...source.toObject(), name: `ZZ ${name}` });
      made.push(actor);
      const data = await tokenData(actor, { x: at, y: 400, actorLink: false, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE });
      at += 600;
      const [token] = await scene.createEmbeddedDocuments("Token", [data]);
      await until(() => tokenDrawn(token.object), `${name}'s token drawn`);
      await settle();
      return token;
    }

    async function fight(tokens) {
      const combat = await Combat.create({ scene: scene.id });
      made.push(combat);
      await combat.activate();
      await combat.createEmbeddedDocuments("Combatant", tokens.map(t => ({ actorId: t.actorId, tokenId: t.id, sceneId: scene.id })));
      await combat.startCombat();
      return combat;
    }

    const rowIndex = (actor, list, name) => actor.system[list].findIndex(r => r.name === name);

    async function pressOnSheet(actor, list, name) {
      const sheet = await openSheet(actor);
      const button = sheet.element.querySelector(`[data-action="useAbility"][data-list="${list}"][data-index="${rowIndex(actor, list, name)}"]`);
      assert.ok(button, `${name} draws no Use on the sheet`);
      button.click();
      return sheet;
    }

    before(async function () {
      dialog = game.settings.get("azeroth-rpg", ROLL_DIALOG_SETTING);
      await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "skip");
      wasViewing = game.scenes.active ?? canvas?.scene ?? null;
      scene = await Scene.create({ name: "ZZ Forms", width: 4000, height: 1600, grid: { size: 100, distance: 5, units: "ft" } });
      made.push(scene);
      await scene.view();
      await until(() => canvas.ready && canvas.scene?.id === scene.id, "the scene to be viewed");
    });

    after(async function () {
      this.timeout(180000);
      await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, dialog);
      for (const doc of made.filter(d => d instanceof Combat)) await doc.delete().catch(() => {});
      if (wasViewing && !wasViewing.name?.startsWith("ZZ ")) await wasViewing.view().catch(() => {});
      for (const doc of made.filter(d => d instanceof Scene)) await doc.delete().catch(() => {});
      await cleanup();
    });

    it("turns the Druid of the Fang into a serpent on a press, and gives it back at the fight's end", async function () {
      const token = await drop("Druid of the Fang");
      const victim = await drop("Defias Footpad");
      const actor = token.actor;
      const own = token.texture.src;
      const speed = actor.system.speed;
      const combat = await fight([token, victim]);
      await giveTurn(combat, actor);

      const sheet = await pressOnSheet(actor, "creatureAbilities", "Serpent Form");
      await until(() => formOf(actor) === "serpent", "the serpent");
      const viper = await artOf("Deviate Viper");
      await until(() => token.texture.src === viper, "the token to wear the serpent");
      assert.equal(actor.system.speed, 40, "the serpent's Speed");
      assert.deepEqual(actor.system.formAttacks.map(a => a.name), ["Serpent bite"]);
      assert.equal(actor.system.creatureAbilities.find(r => r.name === "Serpent Form").automation.uses.value, 0, "the use was not struck");
      await until(() => sheet.element.querySelector("[data-form-attack]"), "the bite on the sheet");
      assert.ok(sheet.element.querySelector(".azeroth-attack-mark"), "the staff is not marked shut");

      const said = await warnings(async () => {
        assert.isTrue(actor.refuseForm("cast", "Rejuvenation"), "a serpent casts");
        assert.isTrue(actor.refuseForm("attack", "Staff"), "a serpent swings a staff");
        assert.isFalse(actor.refuseForm("attack", "Serpent bite"), "the bite is refused");
      });
      assert.equal(said.length, 2);

      canvas.tokens.setTargets([victim.id]);
      const count = game.messages.size;
      const unpin = pinDie(18);
      try {
        sheet.element.querySelector("[data-form-attack]").click();
        await until(() => game.messages.size > count, "the bite's card");
      } finally {
        unpin();
        canvas.tokens.setTargets([]);
      }
      const card = game.messages.contents.at(-1);
      made.push(card);
      const words = game.i18n.localize("AZEROTH.CreatureForm.Wound").split("{")[0].trim();
      assert.include(card.content, words.slice(0, 20), "the card says nothing of the wound's Poisoned");

      await sheet.close();
      await combat.delete();
      await until(() => formOf(actor) === null, "its own shape");
      await until(() => token.texture.src === own, "its own token back");
      assert.equal(actor.system.speed, speed);
      await until(() => actor.system.creatureAbilities.find(r => r.name === "Serpent Form").automation.uses.value === 1, "the use back for the next encounter");
    });

    it("takes Lord Cobrahn's serpent by itself below half Health, on an unlinked token", async function () {
      const token = await drop("Lord Cobrahn");
      const actor = token.actor;
      const own = token.texture.src;
      await actor.update({ "system.health.value": Math.floor(actor.system.health.max / 2) - 1 });
      await until(() => formOf(actor) === "serpent", "the serpent below half");
      const viper = await artOf("Deviate Viper");
      await until(() => token.texture.src === viper, "the token to wear it");
      assert.isTrue(actor.refuseForm("cast", "Wrath"), "he casts in the serpent");
      // A GM's delete of the effect is the way back, as for any shape.
      await actor.effects.find(e => e.flags?.["azeroth-rpg"]?.shape)?.delete();
      await until(() => token.texture.src === own, "his own token back");
      // Once an encounter: another blow takes nothing.
      await actor.update({ "system.health.value": actor.system.health.value - 1 });
      await new Promise(r => setTimeout(r, 1500));
      assert.isNull(formOf(actor), "the serpent was taken twice");
    });

    it("begins Jeklik as the bat and sheds it at half Health", async function () {
      const token = await drop("High Priestess Jeklik");
      const actor = token.actor;
      const own = token.texture.src;
      assert.isFalse(actor.refuseForm("attack", "Bat's claws"), "the bat's claws are shut before the fight");
      const combat = await fight([token]);
      await until(() => formOf(actor) === "bat", "the bat as the fight starts");
      const bat = await artOf(CREATURE_FORMS["Aspect of Hir'eek"].forms.bat.look);
      await until(() => token.texture.src === bat, "the bat's art");
      await actor.update({ "system.health.value": Math.floor(actor.system.health.max / 2) });
      await until(() => formOf(actor) === null, "her own shape");
      await until(() => token.texture.src === own, "her own token");
      assert.isNull(actor.system.flyingSpeed, "she still flies");
      assert.isTrue(actor.refuseForm("attack", "Bat's claws"), "the claws outlived the bat");
      await combat.delete();
    });

    it("gives Zul'jin's bear its maul, on a fresh token and on one placed before the maul was printed", async function () {
      const names = sheet => [...sheet.element.querySelectorAll("[data-attack-row]:not(.is-shut) button, [data-form-row] button")]
        .map(b => b.textContent.trim());
      for (const older of [false, true]) {
        const token = await drop("Zul'jin");
        const actor = token.actor;
        if (older) {
          await actor.update({ "system.attacks": actor.system.toObject().attacks.filter(a => a.name !== "Bear's maul") });
        }
        await takeCreatureForm(actor, "Shapes of the Loa", "bear");
        await until(() => formOf(actor) === "bear", "the bear");
        const sheet = await openSheet(actor);
        await until(() => names(sheet).includes("Bear's maul"), "the maul on the sheet");
        assert.deepEqual(names(sheet), ["Bear's maul"], older ? "placed before" : "fresh");
        const button = [...sheet.element.querySelectorAll('[data-action="rollAttack"]')].find(b => b.textContent.trim() === "Bear's maul");
        const count = game.messages.size;
        button.click();
        await until(() => game.messages.size > count, "the maul's card");
        const card = game.messages.contents.at(-1);
        made.push(card);
        assert.match(card.content, /Bear(&#x27;|&#39;|')s maul/, "the card is not the maul's");
        await sheet.close();
      }
    });

    it("halves a weapon's blow on Kalendris in shadow form, and not a spell's", async function () {
      const token = await drop("Magister Kalendris");
      const actor = token.actor;
      await actor.update({ "system.health.value": Math.floor(actor.system.health.max / 2) });
      await until(() => formOf(actor) === "shadow", "shadow form");
      await until(() => actor.system.formRules?.weaponHalf === true, "the halving");
      let was = actor.system.health.value;
      await actor.applyDamage(20, { struck: true, attack: true });
      assert.equal(was - actor.system.health.value, 10, "a weapon blow was not halved");
      was = actor.system.health.value;
      await actor.applyDamage(20, { struck: true, attack: true, spell: true });
      assert.equal(was - actor.system.health.value, 20, "a spell was halved");
    });

    it("folds the Gargoyle into stone and out again, by the same press", async function () {
      const token = await drop("Gargoyle");
      const actor = token.actor;
      const body = actor.system.ap.body;
      const combat = await fight([token]);
      await giveTurn(combat, actor);
      const sheet = await pressOnSheet(actor, "creatureAbilities", "Stoneform");
      await until(() => formOf(actor) === "stone", "stone");
      await until(() => actor.system.ap.body === body * 2, "doubled Armor Points");
      assert.equal(actor.system.speed, 0, "stone moves");
      await until(() => String(token.texture.tint).toLowerCase() === "#8f8f8f", "the stone's tint");
      await pressOnSheet(actor, "creatureAbilities", "Stoneform");
      await until(() => formOf(actor) === null, "flesh");
      await until(() => actor.system.ap.body === body, "its own Armor Points");
      await until(() => String(token.texture.tint).toLowerCase() === "#ffffff", "its own colour");
      await sheet.close();
      await combat.delete();
    });
  });
}
