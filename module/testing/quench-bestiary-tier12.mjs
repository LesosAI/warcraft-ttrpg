/** The 26 Classic/Warcraft III additions, exercised as real pack actors and sheet controls. */
import { cleanup, fromPack, made, makeNpc, openSheet, pinDie, settle, tokenData, tokenDrawn } from "./fixtures.mjs";
import { npcAttackWithDialog } from "../applications/actions.mjs";
import { prepareRoll } from "../applications/roll-dialog.mjs";
import { CARD_ACTIONS } from "../dice/chat.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";
import { rowReloadRef, weaponReloadState } from "../effects/reload-state.mjs";
import { npcArmamentFor } from "../rules/npc-armament.mjs";

const until = async (fn, what, ms = 20000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { const value = fn(); if (value) return value; await new Promise(r => setTimeout(r, 50)); }
  throw new Error(`Timed out: ${what}`);
};
const parsed = card => { const div = document.createElement("div"); div.innerHTML = card.content; return div; };

export function bestiaryTier12Batch({ describe, it, assert, before, after }) {
  describe("Classic tier 1 and 2 additions", function () {
    let setting, scene, target, targetToken;
    const actors = new Map();
    const names = ["Defias Pillager", "Defias Trapper", "Dalaran Apprentice", "Defias Squallshaper", "Dark Iron Rifleman", "Venture Co. Geologist",
      "Scarlet Neophyte", "Bristleback Shaman", "Razormane Geomancer", "Burning Blade Neophyte", "Frostmane Shadowcaster",
      "Gnarlpine Shaman", "Rockjaw Ambusher", "Southsea Cannoneer", "Kolkar Wrangler", "Vile Sprite",
      "Scarlet Friar", "Grimtotem Geomancer", "Dragonmaw Shadowwarder", "Dragonmaw Bonewarder", "Twilight Aquamancer",
      "Twilight Elementalist", "Blackrock Outrunner", "Dark Iron Demolitionist", "Scarlet Evoker", "Kobold Geomancer"];
    before(async function () {
      this.timeout(120000);
      setting = game.settings.get("azeroth-rpg", ROLL_DIALOG_SETTING);
      await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "skip");
      scene = await Scene.create({ name: "ZZ Tier 1 and 2", width: 2400, height: 2000, grid: { size: 100, distance: 5, units: "ft" } });
      made.push(scene);
      // V14 Scene#view refuses a switch while the initial canvas is loading.
      // game.ready alone does not mean that its textures have finished loading.
      await until(() => canvas.initialized && !canvas.loading, "initial canvas loading", 60000);
      await scene.view();
      await until(() => canvas.ready && canvas.scene?.id === scene.id, "test scene");
      for (const name of names) actors.set(name, await makeNpc(name));
      target = await makeNpc("Kobold");
      const rows = [];
      for (const actor of actors.values()) rows.push(await tokenData(actor, { x: 500, y: 500, actorLink: true }));
      rows.push(await tokenData(target, { x: 700, y: 500, actorLink: true }));
      const placed = await scene.createEmbeddedDocuments("Token", rows);
      targetToken = placed.find(t => t.actorId === target.id);
      await until(() => placed.every(t => tokenDrawn(t.object)), "tokens drawn");
      await settle();
    });
    after(async function () {
      this.timeout(90000);
      canvas.tokens.setTargets([]);
      await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, setting);
      for (const actor of actors.values()) await actor.sheet.close().catch(() => {});
      await cleanup();
    });

    it("all 26 imported actors retain their equipment and all 18 casters expose their spell controls", async function () {
      this.timeout(180000);
      let casters = 0;
      for (const actor of actors.values()) {
        assert.ok(actor.items.some(i => i.type === "weapon"), `${actor.name}: no carried weapon`);
        if (!actor.system.spells.names.length) continue;
        casters++;
        const sheet = await openSheet(actor);
        try {
          await sheet.changeTab("spells", "primary");
          await settle();
          const rows = [...sheet.element.querySelectorAll("li.azeroth-spell")];
          for (const name of actor.system.spells.names) {
            const row = rows.find(r => r.dataset.name === name);
            assert.ok(row, `${actor.name}: missing ${name}`);
            assert.isFalse(row.querySelector('[data-action="castSpell"]').disabled, `${actor.name}: unavailable ${name}`);
          }
        } finally { await sheet.close(); }
      }
      assert.equal(casters, 18);
    });

    for (const [name, spellName] of [["Defias Pillager", "Fireball"], ["Dalaran Apprentice", "Frostbolt"], ["Defias Squallshaper", "Scorch"], ["Venture Co. Geologist", "Lightning Bolt"]]) {
      it(`${name}: every spell is available on the sheet and ${spellName} spends Power`, async function () {
        this.timeout(60000);
        const actor = actors.get(name);
        canvas.tokens.setTargets([targetToken.id]);
        const sheet = await openSheet(actor);
        await sheet.changeTab("spells", "primary");
        await settle();
        const rows = [...sheet.element.querySelectorAll("li.azeroth-spell")];
        for (const known of actor.system.spells.names) {
          const row = rows.find(r => r.dataset.name === known);
          assert.ok(row, `${known} is missing`);
          assert.isFalse(row.querySelector('[data-action="castSpell"]').disabled, `${known} cannot cast`);
        }
        const spell = await fromPack("azeroth-rpg.spells", spellName);
        const old = new Set(game.messages.map(m => m.id));
        const power = actor.system.power.value;
        const unpin = pinDie(15);
        try {
          rows.find(r => r.dataset.name === spellName).querySelector('[data-action="castSpell"]').click();
          const card = await until(() => game.messages.find(m => !old.has(m.id) && m.speaker.actor === actor.id), "spell card");
          made.push(card);
          assert.include(card.content, spellName);
          await until(() => actor.system.power.value === power - spell.system.mana, "Power spent");
        } finally { unpin(); await sheet.close(); }
      });
    }

    it("Gift of Ragnaros reaches the real attack once; Backstab is an optional melee damage line", async function () {
      this.timeout(60000);
      canvas.tokens.setTargets([]);
      const rifleman = actors.get("Dark Iron Rifleman");
      assert.equal(rifleman.system.damageBonus, 2);
      const rifle = rifleman.items.find(i => i.system.launcher === "firearm");
      const ammunition = rifleman.items.find(i => i.system.fits?.includes("firearm"));
      assert.equal(ammunition.system.quantity, 20);
      const unpin = pinDie(15);
      try {
        const card = await npcAttackWithDialog(rifleman, 0);
        assert.ok(card);
        made.push(card);
        const damage = card.flags["azeroth-rpg"].damage;
        assert.equal(damage.damage - damage.effectiveSL, 7, "unarmored rifle hit carries exactly base 5 plus Gift 2");
        await until(() => ammunition.system.quantity === 19, "one round spent");
        // 0.18.4 printed the rifle at Reload (1) (D-2193), so one step is owed.
        await until(() => weaponReloadState(rifleman, rifle.id).remaining === 1, "one reload step owed");
        assert.isNull(await npcAttackWithDialog(rifleman, 0), "printed row bypasses Reload");
      } finally { unpin(); }
      const trapper = actors.get("Defias Trapper");
      const spec = { kind: "attack", damage: { rating: 2 }, strike: { rangeKind: "melee" }, modifiers: [] };
      const melee = prepareRoll(trapper, spec);
      assert.ok(melee.damageLines.some(l => l.id === "npc-backstab" && l.amount === 2 && !l.checked));
      const thrown = prepareRoll(trapper, { ...spec, strike: { rangeKind: "thrown" } });
      assert.isFalse(thrown.damageLines.some(l => l.id === "npc-backstab"));
    });

    // 14 §1 (the lead: "791 - the lowest it would go is 1. a boss may have a boss action to
    // reload"): the sheet's second button spends ONE Boss Action and loads the row in full,
    // refuses in words with nothing spent where none is left, and draws nothing on a
    // creature that holds no Boss Actions.
    it("a Boss reloads a Reload row with one Boss Action from the sheet's own button", async function () {
      this.timeout(90000);
      const willey = await makeNpc("Cannon Master Willey");
      const index = willey.system.attacks.findIndex(r => r.name === "Rifle");
      const row = willey.system.attacks[index];
      assert.include(row.traits, "Reload (1)", "Willey's rifle stays at Reload (1)");
      const armament = npcArmamentFor(willey, row);
      const ref = armament?.weapon ? armament.weapon.id : rowReloadRef(willey, row);
      assert.ok(ref, "the rifle reloads through a carrier");
      const fire = shotId => weaponReloadState(willey, ref).weapon.update({ "flags.azeroth-rpg.reload": { version: 1, shotId, fired: true, paid: 0 } });
      const max = willey.system.bossPoints.max;
      assert.isAbove(max, 0);
      await willey.update({ "system.bossPoints.value": max });
      await fire("boss-reload-1");
      await until(() => weaponReloadState(willey, ref)?.remaining === 1, "a shot owed");
      const sheet = await openSheet(willey);
      try {
        await sheet.changeTab("statistics", "primary");
        await settle();
        const button = () => sheet.element.querySelector(`li.azeroth-attack[data-attack-row="${index}"] [data-action="reloadAttackBoss"]`);
        await until(() => button(), "the Boss Action reload button");
        assert.isFalse(button().disabled);
        assert.ok(sheet.element.querySelector(`li.azeroth-attack[data-attack-row="${index}"] [data-action="reloadAttack"]`), "the Half-Action Reload stands beside it");
        button().click();
        await until(() => weaponReloadState(willey, ref)?.remaining === 0, "loaded in full");
        await until(() => willey.system.bossPoints.value === max - 1, "one Boss Action spent");
        assert.equal(weaponReloadState(willey, ref).weapon.getFlag("azeroth-rpg", "reloadPayment")?.by, "boss");
        await settle();
        assert.isNull(button(), "nothing is owed, so nothing is drawn");

        // None left: the button is greyed, the reason in words beside it, and a press spends nothing.
        await willey.update({ "system.bossPoints.value": 0 });
        await fire("boss-reload-2");
        await until(() => weaponReloadState(willey, ref)?.remaining === 1, "a second shot owed");
        await sheet.render({ force: true });
        await settle();
        await until(() => button(), "the greyed button");
        assert.isTrue(button().disabled);
        const why = sheet.element.querySelector(`li.azeroth-attack[data-attack-row="${index}"] .azeroth-attack-reload-why`);
        assert.include(why?.textContent ?? "", game.i18n.format("AZEROTH.Reload.BossShort", { boss: willey.name }));
        const { reloadWithBossActionFromSheet } = await import("../applications/reload.mjs");
        const refused = await reloadWithBossActionFromSheet(weaponReloadState(willey, ref).weapon);
        assert.equal(refused?.reason, "short");
        assert.equal(weaponReloadState(willey, ref).remaining, 1, "a refused Boss Action reload loaded something");
        assert.equal(willey.system.bossPoints.value, 0);
      } finally { await sheet.close(); }

      // A creature with no Boss Actions draws no such button.
      const rifleman = actors.get("Dark Iron Rifleman");
      const rifle = rifleman.items.find(i => i.system.launcher === "firearm");
      await rifle.update({ "flags.azeroth-rpg.reload": { version: 1, shotId: "no-boss", fired: true, paid: 0 } });
      await until(() => weaponReloadState(rifleman, rifle.id)?.remaining > 0, "the rifleman owes a reload");
      const plain = await openSheet(rifleman);
      try {
        await plain.changeTab("statistics", "primary");
        await settle();
        assert.isNull(plain.element.querySelector('[data-action="reloadAttackBoss"]'));
        assert.ok(plain.element.querySelector('[data-action="reloadAttack"]'), "the ordinary Reload is still drawn");
      } finally { await plain.close(); }
    });

    // O-792 (the lead: "These need to be fixed"): the Southsea Captain's Cut and Reload is ONE
    // press, ONE Boss Action, the move and the reload, the reload judged and written on the
    // active GM's client inside the press. A pistol already loaded still moves, and the card
    // says nothing was reloaded.
    it("Cut and Reload moves and reloads the flintlock pistol for one Boss Action, and moves alone when it is loaded", async function () {
      this.timeout(90000);
      const captain = await makeNpc("Southsea Captain");
      const [own] = await scene.createEmbeddedDocuments("Token", [await tokenData(captain, { x: 900, y: 900, actorLink: true })]);
      await until(() => tokenDrawn(own.object), "the captain's token");
      const index = captain.system.bossActions.findIndex(a => a.name === "Cut and Reload");
      assert.isAtLeast(index, 0, "the captain holds Cut and Reload");
      const row = captain.system.attacks.find(r => r.name === "Flintlock pistol");
      assert.include(row.traits, "Reload (1)");
      const armament = npcArmamentFor(captain, row);
      const ref = armament?.weapon ? armament.weapon.id : rowReloadRef(captain, row);
      const state = () => weaponReloadState(captain, ref);
      const max = captain.system.bossPoints.max;
      assert.isAbove(max, 0);
      const workflows = game.system.azeroth.workflows;
      const text = (old, key) => until(() => game.messages.find(m => !old.has(m.id) && m.speaker.actor === captain.id
        && parsed(m).textContent.includes(game.i18n.format(key, { boss: captain.name, row: row.name, name: "Cut and Reload" }))), key);

      // Owed: one press, one point, the pistol loaded in full through the reload door.
      await captain.update({ "system.bossPoints.value": max });
      await state().weapon.update({ "flags.azeroth-rpg.reload": { version: 1, shotId: "cut-1", fired: true, paid: 0 } });
      await until(() => state()?.remaining === 1, "a shot owed");
      let old = new Set(game.messages.map(m => m.id));
      await workflows.useAbility({ actor: captain, list: "bossActions", index });
      await until(() => state()?.remaining === 0, "the pistol reloaded");
      await until(() => captain.system.bossPoints.value === max - 1, "one Boss Action spent");
      assert.equal(state().weapon.getFlag("azeroth-rpg", "reloadPayment")?.by, "boss");
      await text(old, "AZEROTH.Boss.Reload.Done");
      made.push(...game.messages.filter(m => !old.has(m.id)));
      await settle();
      assert.equal(captain.system.bossPoints.value, max - 1, "the press spent a second point");

      // Loaded: the move still happens, one point, and the card says nothing was reloaded.
      await captain.update({ "system.bossPoints.value": max });
      old = new Set(game.messages.map(m => m.id));
      await workflows.useAbility({ actor: captain, list: "bossActions", index });
      await until(() => captain.system.bossPoints.value === max - 1, "one Boss Action spent for the move");
      await text(old, "AZEROTH.Boss.Reload.Loaded");
      made.push(...game.messages.filter(m => !old.has(m.id)));
      assert.equal(state().remaining, 0);
    });

    // O-792, MY READING of Covering Fire ("fires his rifle at once, with no Reload to pay first"):
    // it fires loaded or not, and the rifle is UNLOADED after, through the weapon door's own shot state.
    it("Covering Fire fires the rifle with no Reload paid and leaves it unloaded", async function () {
      this.timeout(90000);
      const willey = await makeNpc("Cannon Master Willey");
      const [own] = await scene.createEmbeddedDocuments("Token", [await tokenData(willey, { x: 500, y: 700, actorLink: true })]);
      await until(() => tokenDrawn(own.object), "Willey's token");
      const index = willey.system.bossActions.findIndex(a => a.name === "Covering Fire");
      assert.isAtLeast(index, 0, "Willey holds Covering Fire");
      const row = willey.system.attacks.find(r => r.name === "Rifle");
      const armament = npcArmamentFor(willey, row);
      const ref = armament?.weapon ? armament.weapon.id : rowReloadRef(willey, row);
      const state = () => weaponReloadState(willey, ref);
      assert.equal(state()?.remaining ?? 0, 0, "the rifle starts loaded");
      const max = willey.system.bossPoints.max;
      const workflows = game.system.azeroth.workflows;
      canvas.tokens.setTargets([targetToken.id]);
      const fire = async label => {
        await willey.update({ "system.bossPoints.value": max });
        const old = new Set(game.messages.map(m => m.id));
        await workflows.useAbility({ actor: willey, list: "bossActions", index });
        const card = await until(() => game.messages.find(m => !old.has(m.id) && m.speaker.actor === willey.id
          && parsed(m).querySelector('[data-action="attackFromCard"]')), `${label}: the Covering Fire card`);
        const button = parsed(card).querySelector('[data-action="attackFromCard"]');
        const unpin = pinDie(15);
        try { await CARD_ACTIONS.attackFromCard(button, card); } finally { unpin(); }
        await until(() => game.messages.some(m => !old.has(m.id) && m.id !== card.id && m.speaker.actor === willey.id && m.rolls?.length), `${label}: the attack card`);
        made.push(...game.messages.filter(m => !old.has(m.id)));
      };
      try {
        await fire("loaded");
        await until(() => state()?.remaining === 1, "the rifle unloaded after Covering Fire");
        assert.isTrue(state().weapon.getFlag("azeroth-rpg", "reloadPayment")?.coveringFire === true);
        // Unloaded: it fires all the same, and stays unloaded.
        await fire("unloaded");
        await settle();
        assert.equal(state().remaining, 1, "Covering Fire paid a Reload or loaded the rifle");
      } finally { canvas.tokens.setTargets([]); }
    });

    it("Trapper Net refuses beyond 20 feet without spending, then nets on a failed save and exhausts its use", async function () {
      this.timeout(90000);
      const trapper = actors.get("Defias Trapper");
      const index = trapper.system.creatureAbilities.findIndex(a => a.name === "Trapper Net");
      const use = () => trapper.system.creatureAbilities[index].automation.uses.value;
      canvas.tokens.setTargets([targetToken.id]);
      await targetToken.update({ x: 1100 });
      await settle();
      const workflows = game.system.azeroth.workflows;
      assert.isNull(await workflows.useAbility({ actor: trapper, list: "creatureAbilities", index }));
      assert.equal(use(), 1, "range refusal spent the net");
      await targetToken.update({ x: 700 });
      await settle();
      const sheet = await openSheet(trapper);
      await sheet.changeTab("traits", "primary");
      await settle();
      const button = sheet.element.querySelector(`[data-action="useAbility"][data-list="creatureAbilities"][data-index="${index}"]`);
      assert.ok(button);
      const old = new Set(game.messages.map(m => m.id));
      button.click();
      const card = await until(() => game.messages.find(m => !old.has(m.id) && m.flags["azeroth-rpg"]?.title === "Trapper Net"), "net card");
      made.push(card);
      await until(() => use() === 0, "net use spent");
      const resist = parsed(card).querySelector('[data-action="resistTest"]');
      assert.ok(resist, "net offers no save");
      const unpin = pinDie(1);
      try { await CARD_ACTIONS.resistTest(resist, card); } finally { unpin(); }
      const effect = await until(() => target.effects.find(e => e.statuses.has("entangled")), "Entangled on failed Reflex save");
      assert.ok(Number(effect.duration.value) > 0 || Number(effect.duration.seconds) > 0 || Number(effect.duration.rounds) > 0, "net has no expiry");
      assert.isNull(await workflows.useAbility({ actor: trapper, list: "creatureAbilities", index }));
      assert.equal(use(), 0);
      await sheet.close();
    });
  });
}
