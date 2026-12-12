/**
 * **A SCHOOL NAMED AS YOU CAST, LIVE** (07's Dampen Magic, Prismatic Shield, Prismatic Cascade and
 * Unweave; D-2237). Every case presses the sheet's own Cast control (or a creature's Spells line),
 * answers the one chooser the cast door opens, and reads back the card, the Mana, the Sustain and
 * the laid effect:
 *
 * - Dampen Magic lays Ward 2 against the school picked, under the school's name, and the card says it.
 * - A dismissed chooser casts nothing and spends nothing.
 * - Prismatic Shield records the school on its Sustain; damage of that school costs 1 Mana for every 2
 *   and other damage 1 for 1, and no condition from a spell of that school lands.
 * - Prismatic Cascade lays Ward 3 and spends its negation on the first damage of the school alone.
 * - Unweave names the school on the card as the table's call.
 * - A creature's Spells line asks the same chooser (the Kirin Tor Magus's Prismatic Shield).
 *
 * Run alone with `QUENCH_BATCH=azeroth-rpg.named-school`. Every document a test makes is deleted in `after`.
 */

import { cleanup, drainAreaWork, made, makeCharacter, makeNpc, openSheet, pinDie, settle, tokenData, tokenDrawn, untilHook } from "./fixtures.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";
import { CARD_ACTIONS } from "../dice/chat.mjs";
import { NAMED_SCHOOL_FLAG } from "../rules/named-school.mjs";
import { SHIELD_WALL_FLAG } from "../rules/blocks.mjs";
import { AZEROTH } from "../config.mjs";
import { castNamedSpell } from "../applications/actions.mjs";

/** Wait for a condition, or say what was being waited for. */
async function until(fn, what, ms = 15000) {
  const start = Date.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() - start > ms) throw new Error(`timed out waiting for ${what}`);
    await new Promise(r => setTimeout(r, 50));
  }
}

const spellNamed = (actor, name) => actor.items.find(i => i.type === "spell" && i.name === name) ?? null;
const poolOf = (actor, name) => actor.poolSnapshot().find(p => p.name === name) ?? null;
const parsed = message => new DOMParser().parseFromString(message.content, "text/html");
const textOf = message => (parsed(message).body.textContent ?? "").replace(/\s+/g, " ");
const sustained = actor => actor.getFlag("azeroth-rpg", "sustaining") ?? [];
const schoolWord = key => game.i18n.localize(AZEROTH.schools[key]);

/** Set a pool to its maximum. */
async function fill(actor, name) {
  const pool = poolOf(actor, name);
  await actor.updatePool({ itemId: pool.itemId, kind: pool.kind, value: pool.max });
  await until(() => poolOf(actor, name).value === pool.max, `${name} full`);
  return poolOf(actor, name);
}

/** The chooser the cast door opened for this spell, once rendered. */
async function chooser(spellId, ms = 15000) {
  return until(() => {
    const app = foundry.applications.instances.get(`azeroth-choose-${spellId}`);
    return app?.rendered && app.element?.querySelector(".azeroth-choose") ? app : null;
  }, "the school chooser", ms);
}

/** Pick one option by its label and press the chooser's button. */
async function pickSchool(spellId, label) {
  const app = await chooser(spellId);
  const select = app.element.querySelector("#azeroth-choose-select");
  const option = [...(select?.options ?? [])].find(o => o.textContent.trim().startsWith(label));
  if (!option) throw new Error(`the chooser offers no ${label}`);
  select.value = option.value;
  app.element.querySelector('button[data-action="choose"]').click();
  await until(() => !app.rendered, "the chooser to close");
}

/**
 * Press the sheet's Cast for a spell, answer the chooser with `school` (or close it where null), and
 * answer the spell's card, or null where none came.
 */
async function castFromSheet(actor, spell, { targets = [], school = null, face = 18, ms = 30000 } = {}) {
  if (canvas?.scene) canvas.tokens?.setTargets(targets.map(t => t.id));
  const sheet = await openSheet(actor);
  const control = sheet.element.querySelector(`section[data-tab="spells"] [data-item-id="${spell.id}"] [data-action="castSpell"]`)
    ?? sheet.element.querySelector(`[data-item-id="${spell.id}"] [data-action="castSpell"]`);
  if (!control) throw new Error(`the sheet draws no Cast for ${spell.name}`);
  const unpin = pinDie(face);
  const posted = untilHook("createChatMessage", ms, m => m.speaker?.actor === actor.id && m.flags?.["azeroth-rpg"]?.kind === "spell")
    .then(([card]) => { made.push(card); return card; }).catch(() => null);
  try {
    control.click();
    if (school) await pickSchool(spell.id, schoolWord(school));
    else {
      const app = await chooser(spell.id);
      await app.close();
    }
    return await posted;
  } finally {
    unpin();
    if (canvas?.scene) canvas.tokens?.setTargets([]);
    await sheet.close().catch(() => {});
  }
}

/** A scene at five feet a square with the actors' linked tokens on it, viewed. */
async function sceneWith(placements) {
  const scene = await Scene.create({ name: "ZZ Named School Scene", width: 3000, height: 2000, grid: { size: 100, distance: 5, units: "ft" } });
  made.push(scene);
  await scene.view();
  const data = [];
  for (const { actor, x, y, side = "friendly" } of placements) {
    await actor.update({ "prototypeToken.actorLink": true });
    data.push(await tokenData(actor, { x, y, disposition: CONST.TOKEN_DISPOSITIONS[side === "friendly" ? "FRIENDLY" : "HOSTILE"] }));
  }
  await scene.createEmbeddedDocuments("Token", data);
  for (let i = 0; i < 60 && !placements.every(p => tokenDrawn(p.actor.getActiveTokens(true)[0])); i++) await new Promise(r => setTimeout(r, 100));
  await settle();
  return scene;
}

/** Press the card's Apply for the target at `index`. */
async function applyOn(card, index) {
  const button = parsed(card).querySelector(`[data-action="applySpellEffect"][data-target-index="${index}"]`)
    ?? parsed(card).querySelector('[data-action="applySpellEffect"]');
  if (!button) throw new Error("the card offers no Apply");
  await CARD_ACTIONS.applySpellEffect(button, card);
}

export function namedSchoolBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("A school named as you cast (D-2237)", function () {
    let restore = null;
    let wasViewing = null;
    before(async function () {
      this.timeout(30000);
      restore = game.settings.get("azeroth-rpg", ROLL_DIALOG_SETTING);
      await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "skip");
      wasViewing = game.scenes.active ?? canvas?.scene ?? null;
    });
    after(async function () {
      this.timeout(180000);
      canvas?.tokens?.setTargets?.([]);
      for (const app of [...foundry.applications.instances.values()]) {
        if (app.element?.id?.startsWith("azeroth-roll-") || app.element?.id?.startsWith("azeroth-choose-")) await app.close().catch(() => {});
      }
      if (restore !== null) await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, restore);
      if (wasViewing && !wasViewing.name?.startsWith("ZZ ")) await wasViewing.view().catch(() => {});
      await drainAreaWork();
      for (const doc of made.filter(d => d instanceof Scene)) await doc.delete().catch(() => {});
      await cleanup();
    });

    it("DAMPEN MAGIC: the chooser's school is the Ward 2 the Apply lays, named on the effect and the card", async function () {
      this.timeout(180000);
      const mage = await makeCharacter({ name: "ZZ NS Dampen Mage", classes: [["Mage", 5]], spells: ["Dampen Magic"], abilities: { int: 16 } });
      const ally = await makeCharacter({ name: "ZZ NS Dampen Ally", classes: [["Warrior", 3]] });
      await sceneWith([{ actor: mage, x: 1000, y: 1000 }, { actor: ally, x: 1100, y: 1000 }]);
      const spell = await until(() => spellNamed(mage, "Dampen Magic"), "Dampen Magic known");
      const mana = (await fill(mage, "mana")).value;
      const wardBefore = ally.system.ward?.frost ?? 0;
      const card = await castFromSheet(mage, spell, { targets: ally.getActiveTokens(true), school: "frost" });
      assert.ok(card, "Dampen Magic was refused");
      assert.equal(card.flags["azeroth-rpg"][NAMED_SCHOOL_FLAG], "frost");
      assert.include(textOf(card), game.i18n.format("AZEROTH.NamedSchool.CardLine", { school: schoolWord("frost"), spell: "Dampen Magic" }));
      assert.deepInclude(card.flags["azeroth-rpg"].applies.changes, { key: "system.ward.frost", type: "add", value: "2" });
      await until(() => poolOf(mage, "mana").value === mana - 2, "the 2 Mana paid");
      await applyOn(card, 0);
      await until(() => (ally.system.ward?.frost ?? 0) === Math.min(10, wardBefore + 2), "Ward 2 against Frost on the ally");
      const laid = ally.effects.find(e => e.getFlag("azeroth-rpg", "identifier") === "dampen-magic");
      assert.ok(laid, "no effect laid");
      assert.equal(laid.name, game.i18n.format("AZEROTH.NamedSchool.EffectName", { spell: "Dampen Magic", school: schoolWord("frost") }));
      assert.isUndefined(laid.flags["azeroth-rpg"][SHIELD_WALL_FLAG], "Dampen Magic laid a negation");
      assert.equal(ally.system.ward?.fire ?? 0, 0, "a school not picked took a Ward");
    });

    it("A DISMISSED CHOOSER casts nothing and spends nothing", async function () {
      this.timeout(120000);
      const mage = await makeCharacter({ name: "ZZ NS Dismiss Mage", classes: [["Mage", 5]], spells: ["Prismatic Shield"], abilities: { int: 16 } });
      const spell = await until(() => spellNamed(mage, "Prismatic Shield"), "Prismatic Shield known");
      const mana = (await fill(mage, "mana")).value;
      const card = await castFromSheet(mage, spell, { school: null, ms: 4000 });
      assert.isNull(card, "a card was posted with no school named");
      assert.equal(poolOf(mage, "mana").value, mana, "Mana was spent");
      assert.lengthOf(sustained(mage), 0, "a Sustain was recorded");
    });

    it("PRISMATIC SHIELD: the named school costs 1 Mana for every 2, other damage 1 for 1, and refuses that school's spell conditions", async function () {
      this.timeout(180000);
      const mage = await makeCharacter({ name: "ZZ NS Prism Mage", classes: [["Mage", 5]], spells: ["Prismatic Shield"], abilities: { int: 16 } });
      const spell = await until(() => spellNamed(mage, "Prismatic Shield"), "Prismatic Shield known");
      const mana = (await fill(mage, "mana")).value;
      const card = await castFromSheet(mage, spell, { school: "fire" });
      assert.ok(card, "Prismatic Shield was refused");
      await until(() => sustained(mage).some(e => e.identifier === "prismatic-shield"), "the Sustain recorded");
      const entry = sustained(mage).find(e => e.identifier === "prismatic-shield");
      assert.equal(entry[NAMED_SCHOOL_FLAG], "fire");
      assert.deepEqual(entry.upkeep, { mana: 2, health: 0 });
      await until(() => poolOf(mage, "mana").value === mana - 5, "the 5 Mana paid");
      const health = mage.system.health.value;
      await mage.applyDamage(6, { type: "fire", attack: false });
      await until(() => poolOf(mage, "mana").value === mana - 5 - 3, "6 Fire damage taking 3 Mana");
      assert.equal(mage.system.health.value, health, "Fire damage reached Health");
      await mage.applyDamage(3, { type: "frost", attack: false });
      await until(() => poolOf(mage, "mana").value === mana - 5 - 3 - 3, "3 Frost damage taking 3 Mana");
      assert.equal(mage.system.health.value, health, "Frost damage reached Health");
      const { prismaticRefuses } = await import("../effects/named-school.mjs");
      assert.isTrue(prismaticRefuses(mage, "fire", "stunned"), "a Fire spell's Stun was not refused");
      assert.isFalse(prismaticRefuses(mage, "frost", "stunned"), "a Frost spell's Stun was refused");
    });

    it("PRISMATIC CASCADE: Ward 3 against the school, and the first damage of it is taken whole, once", async function () {
      this.timeout(180000);
      const mage = await makeCharacter({ name: "ZZ NS Cascade Mage", classes: [["Mage", 11]], spells: ["Prismatic Cascade"], abilities: { int: 16 } });
      const ally = await makeCharacter({ name: "ZZ NS Cascade Ally", classes: [["Warrior", 3]] });
      await sceneWith([{ actor: mage, x: 1000, y: 1000 }, { actor: ally, x: 1100, y: 1000 }]);
      const spell = await until(() => spellNamed(mage, "Prismatic Cascade"), "Prismatic Cascade known");
      await fill(mage, "mana");
      const wardBefore = ally.system.ward?.shadow ?? 0;
      const card = await castFromSheet(mage, spell, { targets: ally.getActiveTokens(true), school: "shadow" });
      assert.ok(card, "Prismatic Cascade was refused");
      await applyOn(card, 0);
      await until(() => (ally.system.ward?.shadow ?? 0) === Math.min(10, wardBefore + 3), "Ward 3 against Shadow on the ally");
      const health = ally.system.health.value;
      await ally.applyDamage(4, { type: "fire", attack: false });
      await until(() => ally.system.health.value === health - 4, "Fire damage landing whole");
      await ally.applyDamage(5, { type: "shadow", attack: false });
      await settle();
      assert.equal(ally.system.health.value, health - 4, "the first Shadow damage reached Health");
      const laid = ally.effects.find(e => e.getFlag("azeroth-rpg", "identifier") === "prismatic-cascade");
      assert.ok(laid, "the Cascade's effect went with its negation");
      await until(() => laid.flags["azeroth-rpg"][SHIELD_WALL_FLAG]?.count === 0, "the negation spent");
      await ally.applyDamage(5, { type: "shadow", attack: false });
      await until(() => ally.system.health.value === health - 9, "the second Shadow damage landing");
      assert.equal(ally.system.ward?.shadow ?? 0, Math.min(10, wardBefore + 3), "the Ward went with the negation");
    });

    it("UNWEAVE: the school is named on the card as the table's call", async function () {
      this.timeout(180000);
      const mage = await makeCharacter({ name: "ZZ NS Unweave Mage", classes: [["Mage", 11]], spells: ["Unweave"], abilities: { int: 16 } });
      const ghoul = await makeNpc("Plagued Ghoul");
      await sceneWith([{ actor: mage, x: 1000, y: 1000 }, { actor: ghoul, x: 1300, y: 1000, side: "hostile" }]);
      const spell = await until(() => spellNamed(mage, "Unweave"), "Unweave known");
      await fill(mage, "mana");
      const card = await castFromSheet(mage, spell, { targets: ghoul.getActiveTokens(true), school: "holy" });
      assert.ok(card, "Unweave was refused");
      assert.equal(card.flags["azeroth-rpg"][NAMED_SCHOOL_FLAG], "holy");
      assert.include(textOf(card), game.i18n.format("AZEROTH.NamedSchool.CardLineTable", { school: schoolWord("holy"), spell: "Unweave" }));
    });

    it("A CREATURE'S SPELLS LINE asks the same chooser (the Kirin Tor Magus's Prismatic Shield)", async function () {
      this.timeout(180000);
      const magus = await makeNpc("Kirin Tor Magus");
      const pack = game.packs.get("azeroth-rpg.spells");
      const entry = (await pack.getIndex()).find(e => e.name === "Prismatic Shield");
      const unpin = pinDie(18);
      const posted = untilHook("createChatMessage", 30000, m => m.speaker?.actor === magus.id && m.flags?.["azeroth-rpg"]?.kind === "spell")
        .then(([card]) => { made.push(card); return card; }).catch(() => null);
      try {
        const casting = castNamedSpell(magus, "Prismatic Shield");
        await pickSchool(entry._id, schoolWord("arcane"));
        await casting;
      } finally {
        unpin();
      }
      const card = await posted;
      assert.ok(card, "the Spells line was refused");
      assert.equal(card.flags["azeroth-rpg"][NAMED_SCHOOL_FLAG], "arcane");
      await until(() => sustained(magus).some(e => e.identifier === "prismatic-shield" && e[NAMED_SCHOOL_FLAG] === "arcane"), "the creature's Sustain naming Arcane");
    });
  });
}
