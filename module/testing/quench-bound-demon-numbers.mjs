/**
 * **A BOUND DEMON TAKES 02'S NUMBERS AND RISES WITH ITS OWNER'S TIER, LIVE** (D-2234; the lead:
 * *"wild demons keep their BANDED values; the balanced values apply ONLY while a demon is bound"*).
 * Every demon here is bound through the real door, 02's **Bound Demon** Use and its chooser, as
 * `quench-warlock-talents.mjs#summon` binds one; no effect is made by hand. What is asserted is the
 * PREPARED data the sheet and the attack door read, and the two rows the bond lays
 * (`rules/bound.mjs#boundEffects`: `demon-role`, `demon-tier`):
 *
 * - a tier 1 Warlock's Imp at 02's numbers (Firebolt +5 / 5, Health 6, Dex 16, Int 14);
 * - a tier 3 Warlock's Imp at those numbers plus 13 §5's step (+4 / +4);
 * - a Voidwalker at Health 24, Defense 13, Body AP 5, Ward 3 Shadow and 2 Fel, Con 18, with
 *   Demonic Embrace's third of the owner's Health on top;
 * - the tier row moved on a demon already bound when the owner's level crosses 10 to 11;
 * - a wild Voidwalker with no bond at 14's banded Health 10 (D-2235) and carrying neither row;
 * - a bound demon renamed, its bond naming the new name, still taking its role by its entry.
 *
 * No die is rolled. Run alone with `QUENCH_BATCH=azeroth-rpg.bound-demon-numbers`. Every document
 * a test makes is deleted in `after`.
 */

import { cleanup, made, makeCharacter, makeNpc, pinDie, settle, tokenData, tokenDrawn, warnings } from "./fixtures.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";
import { BOUND_DEMON_NUMBERS } from "../rules/bound.mjs";

/** Wait for a condition, or say what was being waited for. */
async function until(fn, what, ms = 20000) {
  const start = Date.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() - start > ms) throw new Error(`timed out waiting for ${what}`);
    await new Promise(r => setTimeout(r, 50));
  }
}

const workflows = () => game.system.azeroth.workflows;
const featureNamed = (actor, name) => actor.items.find(i => i.type === "feature" && i.name === name) ?? null;
const talentNamed = (actor, name) => actor.items.find(i => i.type === "talent" && i.name === name) ?? null;
const poolOf = (actor, name) => actor.poolSnapshot().find(p => p.name === name) ?? null;
const bondOf = actor => actor?.getFlag?.("azeroth-rpg", "bond") ?? null;
/** The effect the bond laid for a row (`syncBoundFor` flags each with the row's `talent`). */
const rowEffect = (demon, talent) => demon?.effects?.find(e => bondOf(e)?.talent === talent) ?? null;
/** A row's changes as `{key: value}`, phases aside. */
const changesOf = effect => Object.fromEntries((effect?.system?.changes ?? []).map(c => [c.key, Number(c.value)]));
/** The first attack row's Bonus and Damage Rating as the attack door reads them: the row plus the derived lanes. */
const firstAttack = demon => {
  const row = demon.system.attacks?.[0] ?? {};
  return { bonus: (row.bonus ?? 0) + (demon.system.attackBonus ?? 0), damage: (row.damage ?? 0) + (demon.system.damageBonus ?? 0) };
};

/** A Warlock at a level with these talents taken, waiting for each rank to land. */
async function warlockWith(name, { level = 1, ranks = {} } = {}) {
  const warlock = await makeCharacter({ name, classes: [["Warlock", level]], abilities: { cha: 16, int: 14 } });
  for (const [talent, rank] of Object.entries(ranks)) {
    const t = await until(() => talentNamed(warlock, talent), `${talent} on the sheet`);
    await t.update({ "system.taken": rank });
    await until(() => talentNamed(warlock, talent)?.system?.taken === rank, `${talent} at rank ${rank}`);
  }
  await settle();
  return warlock;
}

/** The Bound Demon chooser, once rendered. */
async function chooser(item, ms = 10000) {
  for (let i = 0; i < ms / 50; i++) {
    const app = foundry.applications.instances.get(`azeroth-choose-${item.id}`);
    if (app?.rendered && app.element?.querySelector(".azeroth-choose")) return app;
    await new Promise(r => setTimeout(r, 50));
  }
  throw new Error(`${item.name} opened no chooser`);
}

/** Bind a demon through 02's Bound Demon, its chooser answered as a player would. */
async function summon(warlock, demon) {
  const item = await until(() => featureNamed(warlock, "Bound Demon"), "Bound Demon held");
  const mana = poolOf(warlock, "mana");
  await warlock.updatePool({ itemId: mana.itemId, kind: mana.kind, value: mana.max });
  await until(() => poolOf(warlock, "mana").value === mana.max, "a full Mana pool");
  const used = workflows().useFeature({ actor: warlock, item });
  const app = await chooser(item);
  const select = app.element.querySelector("#azeroth-choose-select");
  const option = [...(select?.options ?? [])].find(o => o.textContent.trim().startsWith(demon));
  if (!option) throw new Error(`Bound Demon's chooser offers no ${demon}`);
  select.value = option.value;
  app.element.querySelector('button[data-action="choose"]').click();
  await until(() => !app.rendered, "Bound Demon's chooser to close");
  const card = await used;
  if (card) made.push(card);
  const bound = await until(() => game.actors.find(a => bondOf(a)?.ownerUuid === warlock.uuid && bondOf(a)?.kind === "demon"), `${demon} bound`);
  made.push(bound);
  return bound;
}

export function boundDemonNumbersBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("A bound demon takes 02's numbers and rises with its owner's tier (D-2234)", function () {
    let restore = null;
    before(async function () {
      this.timeout(30000);
      restore = game.settings.get("azeroth-rpg", ROLL_DIALOG_SETTING);
      await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "skip");
    });
    after(async function () {
      this.timeout(180000);
      for (const app of [...foundry.applications.instances.values()]) {
        if (app.element?.id?.startsWith("azeroth-choose-")) await app.close().catch(() => {});
      }
      if (restore !== null) await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, restore);
      // Every creature a test bound is a world actor the fixtures did not make.
      for (const a of game.actors.filter(x => x.name?.startsWith("ZZ ") || String(bondOf(x)?.ownerName ?? "").startsWith("ZZ "))) {
        if (!made.includes(a)) made.push(a);
      }
      await cleanup();
    });

    it("ROLE: a tier 1 Warlock's Imp throws Firebolt at +5 / 5 with Health 6, Dex 16 and Int 14, from one role row", async function () {
      this.timeout(300000);
      const warlock = await warlockWith("ZZ BDN Imp", { level: 1 });
      assert.equal(warlock.system.tier, 1, "the Warlock is not tier 1");
      const imp = await summon(warlock, "Imp");
      const role = await until(() => rowEffect(imp, "demon-role"), "the Imp's demon-role effect");
      assert.equal(role.name, game.i18n.localize("AZEROTH.Bound.Effect.DemonRole"), "the role effect's name");
      // The block's stored Firebolt is +4 / 3, Health 4, Dex 14, Int 12 (14 section 11).
      assert.deepEqual(changesOf(role), {
        "system.health.max": 2, "system.abilities.dex.value": 2, "system.abilities.int.value": 2,
        "system.damageBonus": 2, "system.attackBonus": 1
      }, "the role row's changes");
      await until(() => imp.system.health.max === BOUND_DEMON_NUMBERS.Imp.health, "the Imp at Health 6");
      assert.deepEqual(firstAttack(imp), { bonus: 5, damage: 5 }, "the Firebolt as the attack door reads it");
      assert.equal(imp.system.attacks[0].name, "Firebolt");
      assert.equal(imp.system.abilities.dex.value, 16, "Dex");
      assert.equal(imp.system.abilities.int.value, 14, "Int");
      assert.isNull(rowEffect(imp, "demon-tier"), "a tier row at the block's own tier");
    });

    it("TIER: a tier 3 Warlock's Imp takes the role row and 13 section 5's step on top, +4 / +4", async function () {
      this.timeout(300000);
      const warlock = await warlockWith("ZZ BDN Imp T3", { level: 11 });
      assert.equal(warlock.system.tier, 3, "the Warlock is not tier 3");
      const imp = await summon(warlock, "Imp");
      await until(() => rowEffect(imp, "demon-role"), "the Imp's demon-role effect");
      const step = await until(() => rowEffect(imp, "demon-tier"), "the Imp's demon-tier effect");
      assert.equal(step.name, game.i18n.localize("AZEROTH.Bound.Effect.DemonTier"), "the tier effect's name");
      assert.deepEqual(changesOf(step), { "system.damageBonus": 4, "system.attackBonus": 4 }, "the tier row's changes");
      const attackPhase = step.system.changes.find(c => c.key === "system.attackBonus")?.phase;
      assert.equal(attackPhase, "final", "the Bonus lands after NpcData assigns it");
      await until(() => firstAttack(imp).bonus === 9 && firstAttack(imp).damage === 9, "Firebolt at +9 / 9");
      assert.equal(imp.system.health.max, 6, "the tier step moved the Health");
    });

    it("VOIDWALKER: Health 24, Defense 13, Body AP 5, Ward 3 Shadow and 2 Fel, Con 18, and Demonic Embrace's third on top", async function () {
      this.timeout(300000);
      const warlock = await warlockWith("ZZ BDN Void", { level: 4, ranks: { "Demonic Embrace": 1 } });
      assert.equal(warlock.system.tier, 1, "the Warlock is not tier 1");
      const vw = await summon(warlock, "Voidwalker");
      await until(() => rowEffect(vw, "demon-role"), "the Voidwalker's demon-role effect");
      await until(() => rowEffect(vw, "demonic-embrace"), "Demonic Embrace's effect");
      const third = Math.floor(warlock.system.health.max / 3);
      assert.isAbove(third, 0, "the Warlock has no Health to give a third of");
      await until(() => vw.system.health.max === 24 + third, `the Voidwalker at Health 24 + ${third}`);
      assert.equal(changesOf(rowEffect(vw, "demonic-embrace"))["system.health.max"], third, "Embrace's third");
      assert.equal(vw.system.defense, 13, "Defense");
      assert.equal(vw.system.ap.body, 5, "Body AP");
      assert.equal(vw.system.ward.shadow, 3, "Ward against Shadow");
      assert.equal(vw.system.ward.fel, 2, "Ward against Fel, a school the block does not print");
      assert.equal(vw.system.abilities.con.value, 18, "Con");
      assert.equal(vw.system.abilities.wis.value, 12, "Wis");
      const fel = rowEffect(vw, "demon-role").system.changes.find(c => c.key === "system.ward.fel");
      assert.equal(fel?.phase, "final", "an unprinted Ward school lands in the final phase");
    });

    it("LEVEL: an already bound Imp's tier row moves when the Warlock crosses from level 10 to 11", async function () {
      this.timeout(300000);
      const warlock = await warlockWith("ZZ BDN Level", { level: 10 });
      assert.equal(warlock.system.tier, 2, "the Warlock is not tier 2");
      const imp = await summon(warlock, "Imp");
      await until(() => changesOf(rowEffect(imp, "demon-tier"))["system.damageBonus"] === 2, "the tier 2 step of 2");
      await until(() => firstAttack(imp).bonus === 7 && firstAttack(imp).damage === 7, "Firebolt at +7 / 7");
      await warlock.update({ "system.classes": warlock._source.system.classes.map(c => ({ ...c, level: 11 })) });
      await until(() => warlock.system.tier === 3, "the Warlock at tier 3");
      await until(() => changesOf(rowEffect(imp, "demon-tier"))["system.damageBonus"] === 4, "the tier row rewritten to 4", 60000);
      assert.deepEqual(changesOf(rowEffect(imp, "demon-tier")), { "system.damageBonus": 4, "system.attackBonus": 4 });
      await until(() => firstAttack(imp).bonus === 9 && firstAttack(imp).damage === 9, "Firebolt at +9 / 9");
      assert.equal(imp.effects.filter(e => bondOf(e)?.talent === "demon-tier").length, 1, "two tier rows");
      assert.isOk(rowEffect(imp, "demon-role"), "the role row went with the level change");
    });

    it("CONSUME: the Imp is destroyed and the Warlock gains twice its remaining Health as temporary Health", async function () {
      this.timeout(300000);
      const warlock = await makeCharacter({ name: "ZZ BDN Consume", classes: [["Warlock", 1]], spells: ["Consume"], abilities: { cha: 16 } });
      const wasViewing = game.scenes.active ?? canvas?.scene ?? null;
      const scene = await Scene.create({ name: "ZZ Consume", width: 2000, height: 1200, grid: { size: 100, distance: 5, units: "ft" } });
      made.push(scene);
      await scene.view();
      await until(() => canvas.ready && canvas.scene?.id === scene.id, "the scene to be viewed");
      try {
        const mine = await tokenData(warlock, { x: 500, y: 500, actorLink: true });
        const [caster] = await scene.createEmbeddedDocuments("Token", [mine]);
        await until(() => tokenDrawn(caster.object), "the Warlock's token");
        const imp = await summon(warlock, "Imp");
        let demon = scene.tokens.find(t => t.actorId === imp.id) ?? null;
        if (!demon) {
          const data = await tokenData(imp, { x: 700, y: 500, actorLink: true });
          [demon] = await scene.createEmbeddedDocuments("Token", [data]);
        }
        await until(() => tokenDrawn(demon.object), "the Imp's token");
        await imp.update({ "system.health.value": 3 });
        const spell = warlock.items.find(i => i.type === "spell" && i.name === "Consume");
        const mana = poolOf(warlock, "mana");
        await warlock.updatePool({ itemId: mana.itemId, kind: mana.kind, value: mana.max });
        await until(() => poolOf(warlock, "mana").value === mana.max, "a full Mana pool");
        const cast = targets => workflows().castSpell({ actor: warlock, spell, dc: 5, targets });
        // No demon named: refused in words, nothing spent.
        const said = await warnings(async () => assert.isNull(await cast([])));
        assert.include(said.join(" "), game.i18n.format("AZEROTH.Consume.Refuse.target", { name: "" }));
        assert.equal(poolOf(warlock, "mana").value, mana.max, "a refused cast spent Mana");

        const unpin = pinDie(18);
        let card = null;
        try {
          card = await cast([{ tokenId: demon.id, sceneId: scene.id, actorUuid: demon.actor.uuid, name: demon.name }]);
        } finally {
          unpin();
        }
        made.push(card);
        await until(() => warlock.system.health.temp === 6, "temporary Health 6, twice the Imp's 3");
        await until(() => !scene.tokens.has(demon.id), "the Imp's token gone");
        assert.equal(imp.system.health.value, 0, "the Imp was not destroyed");
        assert.equal(bondOf(imp)?.ownerUuid, warlock.uuid, "the bond is gone, so it cannot be summoned again");
        assert.include(card.content, game.i18n.format("AZEROTH.Consume.CardLine", { name: demon.name, n: 6 }));
      } finally {
        if (wasViewing && !wasViewing.name?.startsWith("ZZ ")) await wasViewing.view().catch(() => {});
      }
    });

    it("WILD: a Voidwalker made from the pack with no bond keeps 14's Health 10 (D-2235) and carries neither row", async function () {
      this.timeout(120000);
      const vw = await makeNpc("Voidwalker");
      await settle();
      assert.isNull(bondOf(vw), "the wild Voidwalker is bound");
      assert.equal(vw.system.health.max, 10, "Health");
      assert.equal(vw.system.defense, 12, "Defense");
      assert.equal(vw.system.ap.body, 4, "Body AP");
      assert.equal(vw.system.ward?.fel, 4, "14's own Ward (Fel), with no bound row added (D-2243)");
      assert.isNull(rowEffect(vw, "demon-role"), "a role row on a wild demon");
      assert.isNull(rowEffect(vw, "demon-tier"), "a tier row on a wild demon");
      assert.notInclude(vw.system.creatureAbilities.map(r => r.name), "Immovable");
    });

    it("RENAMED: a bound Imp renamed, its bond naming the new name, still takes its role by the entry it came from", async function () {
      this.timeout(300000);
      const warlock = await warlockWith("ZZ BDN Rename", { level: 1 });
      const imp = await summon(warlock, "Imp");
      const before = changesOf(await until(() => rowEffect(imp, "demon-role"), "the Imp's demon-role effect"));
      const bond = bondOf(imp);
      assert.match(String(bond.entryUuid ?? ""), /^Compendium\.azeroth-rpg\.bestiary\./, "the bond records no bestiary entry");
      // A demon called for itself: the actor and the bond's name both say Grizzlebolt, as a bond made
      // from a world actor named so would, and only the entry says Imp.
      await imp.update({ name: "ZZ Grizzlebolt", "flags.azeroth-rpg.bond.entryName": "ZZ Grizzlebolt" });
      await until(() => imp.name === "ZZ Grizzlebolt" && bondOf(imp)?.entryName === "ZZ Grizzlebolt", "the rename landed");
      // The owner's next sync judges the row afresh, off the renamed bond.
      await warlock.syncBound();
      await settle();
      assert.deepEqual(changesOf(rowEffect(imp, "demon-role")), before, "the renamed Imp lost or changed its role row");
      assert.equal(imp.system.health.max, 6, "the renamed Imp's Health");
      assert.deepEqual(firstAttack(imp), { bonus: 5, damage: 5 }, "the renamed Imp's Firebolt");
    });
  });
}
