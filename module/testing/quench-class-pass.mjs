/**
 * **THE CLASS ADJUSTMENT PASS, LIVE** (D-2221 to D-2229; the plan's phase 2). Two batches, through the real doors:
 *
 * - `azeroth-rpg.class-pass`: the level moves (02's level 3 features; Entangling Roots at 9 for 6 Mana and
 *   Hurricane at 14 for 8, D-2228); a talent on a feature not held yet greyed on the tree and said in words
 *   (D-2221); Presence of Mind casting an action spell for one Half-Action (D-2225); Arcane Mastery's state,
 *   half-price cast, refused second Use and end at a Short Rest (D-2225); Blessing's chooser, Kings line,
 *   replacement, Wisdom at a Short Rest and end at the Paladin's Long Rest, and Greater Blessing at rank 2
 *   (D-2227); Judgement at 5 Zeal (D-2227); Curse of Agony as a Half-Action and Curse of Weakness with it at
 *   rank 2 (D-2224); Chain Lightning 1 Mana less at rank 2 (D-2226); the Quarry kept across a new mark after a
 *   kill, and emptied without one (D-2229).
 * - `azeroth-rpg.class-pass-animations`: the recorder stands in for the player (D-729) and the pass's four rows
 *   (`rules/class-pass-animations.mjs`) are read back off the real doors - each `use` cue with an effect step
 *   and a sound step on the tokens it names, every asset a leaf of the live Sequencer database, and the
 *   Arcane Mastery and Kings loops standing while their states do and ending with the rest that deletes them.
 *
 * Written in the class adjustment pass and NOT run there (the session's hard limit: no Foundry server). Run
 * alone with `QUENCH_BATCH=azeroth-rpg.class-pass` and `QUENCH_BATCH=azeroth-rpg.class-pass-animations`, after
 * `npm run packs:parse` and `npm run packs:build` (the packs carry the moved features and Greater Blessing).
 * Every document a test makes is deleted in `after`.
 */

import { cleanup, give, giveTurn, made, makeCharacter, makeNpc, openSheet, pinDie, settle, tokenData, tokenDrawn, untilHook, warnings } from "./fixtures.mjs";
import { ANIMATIONS_SETTING, ANIMATION_LOOPS_SETTING, ANIMATION_SOUNDS_SETTING, ROLL_DIALOG_SETTING } from "../settings.mjs";
import { castWithDialog } from "../applications/actions.mjs";
import { enemyDistances } from "../canvas/engaged.mjs";
import { markQuarry } from "../applications/combat-actions.mjs";
import { prepareRoll } from "../applications/roll-dialog.mjs";
import { animationAvailability, moduleOn, soundsOn } from "../animation/availability.mjs";
import { ARCANE_MASTERY, BLESSING_FLAGS, PRESENCE_OF_MIND, QUARRY_DOWN_FLAG, arcaneMasteryPrice, blessingAmount, blessingFlagsOf } from "../rules/class-pass.mjs";

const SCOPE = "azeroth-rpg";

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

const sleep = ms => new Promise(r => setTimeout(r, ms));
const api = () => game.system.azeroth.animations;
const workflows = () => game.system.azeroth.workflows;
const featureNamed = (actor, name) => actor.items.find(i => i.type === "feature" && i.name === name) ?? null;
const talentNamed = (actor, name) => actor.items.find(i => i.type === "talent" && i.name === name) ?? null;
const spellNamed = (actor, name) => actor.items.find(i => i.type === "spell" && i.name === name) ?? null;
const poolOf = (actor, name) => actor.poolSnapshot().find(p => p.name === name) ?? null;
const blessingsOn = actor => blessingFlagsOf([...actor.effects]);
const featureEvents = (since, key) => game.messages.contents.slice(since)
  .filter(m => m.getFlag(SCOPE, "kind") === "featureEvent" && m.getFlag(SCOPE, "featureKey") === key);

/** A target snapshot at a Defense of 10, as `targetSnapshots` shapes one. */
const rowOf = (actor, extra = {}) => ({
  tokenId: actor.getActiveTokens?.(true)?.[0]?.id ?? null, sceneId: canvas?.scene?.id ?? null, actorId: actor.id, name: actor.name, defense: 10,
  apByLocation: { body: 0, head: 0, limb: 0 }, absent: [], wardBySchool: {}, schoolArmor: {}, immune: [], vulnerable: [],
  statuses: [...(actor.statuses ?? [])], conditions: {}, size: null, swarm: false, creatureType: null, acted: null,
  health: { value: actor.system?.health?.value ?? 0, max: actor.system?.health?.max ?? 0 }, ...extra
});

/** A character of one class at a level, with these talents taken (`system.taken` written, as the tree's Learn does). */
async function characterWith(name, className, { level = 5, ranks = {}, spells = [], weapons = [], abilities = undefined } = {}) {
  const actor = await makeCharacter({ name, classes: [[className, level]], spells, weapons, ...(abilities ? { abilities } : {}) });
  for (const [talent, rank] of Object.entries(ranks)) {
    const t = await until(() => talentNamed(actor, talent), `${talent} on the sheet`);
    await t.update({ "system.taken": rank });
  }
  for (const [talent, rank] of Object.entries(ranks)) {
    await until(() => talentNamed(actor, talent)?.system?.taken === rank, `${talent} at rank ${rank}`);
  }
  await settle();
  return actor;
}

/** Set a pool to a value - a Momentum pool AFTER a fight starts, which begins it at 0. */
async function setPool(actor, name, value) {
  const pool = poolOf(actor, name);
  await actor.updatePool({ itemId: pool.itemId, kind: pool.kind, value });
  await until(() => poolOf(actor, name).value === value, `${value} ${name}`);
}

/** A started fight holding these actors, with the turn events settled (D-627). */
async function fightWith(actors) {
  const combat = await Combat.create({});
  made.push(combat);
  await combat.activate();
  await combat.createEmbeddedDocuments("Combatant", actors.map(a => ({ actorId: a.id })));
  const settled = untilHook("combatTurnChange", 60000, c => c.id === combat.id);
  await combat.startCombat();
  await settled;
  await until(() => combat.combatants.every(c => c.getFlag(SCOPE, "budget") !== undefined), "every combatant's own budget landing", 30000);
  return combat;
}

/** The actor's turn, with its fresh budget landed (two Half-Actions). */
async function turnOf(combat, actor) {
  const mine = await giveTurn(combat, actor);
  await until(() => mine.budget?.halfActions === 2, `${actor.name}'s fresh budget`, 30000);
  return mine;
}

/** A scene at five feet a square with the actors' linked tokens on it, viewed. */
async function sceneWith(name, placements) {
  const scene = await Scene.create({ name, width: 4000, height: 2000, grid: { type: CONST.GRID_TYPES.SQUARE, size: 100, distance: 5, units: "ft" } });
  made.push(scene);
  await scene.view();
  await until(() => canvas.ready && canvas.scene?.id === scene.id, `${name} on the board`, 30000);
  const data = [];
  for (const { actor, x, y, side = "friendly" } of placements) {
    await actor.update({ "prototypeToken.actorLink": true });
    data.push(await tokenData(actor, { x, y, disposition: CONST.TOKEN_DISPOSITIONS[side === "friendly" ? "FRIENDLY" : "HOSTILE"] }));
  }
  await scene.createEmbeddedDocuments("Token", data);
  await until(() => placements.every(p => tokenDrawn(p.actor.getActiveTokens(true)[0])), "every token drawn", 30000);
  canvas.tokens.releaseAll();
  await settle();
  return scene;
}

/** The one chooser's window for an item, answered with the option whose label starts with `name`. */
async function pickOne(item, name, ms = 15000) {
  const app = await until(() => {
    const found = foundry.applications.instances.get(`azeroth-choose-${item.id}`);
    return found?.rendered && found.element?.querySelector("#azeroth-choose-select") ? found : null;
  }, `${item.name}'s chooser`, ms);
  const select = app.element.querySelector("#azeroth-choose-select");
  const option = [...(select?.options ?? [])].find(o => o.textContent.trim().startsWith(name));
  if (!option) throw new Error(`${item.name}'s chooser offers no ${name}`);
  select.value = option.value;
  app.element.querySelector('button[data-action="choose"]').click();
  await until(() => !app.rendered, `${item.name}'s chooser to close`);
}

/** A feature's Use straight through the workflow, the die pinned. */
async function use(actor, name, { targets = [], face = 15 } = {}) {
  const item = await until(() => featureNamed(actor, name), `${name} granted`);
  const unpin = pinDie(face);
  try {
    const card = await workflows().useFeature({ actor, item, targets });
    if (card) made.push(card);
    return card;
  } finally {
    unpin();
  }
}

/** Blessing's Use, its chooser answered with one of the three blessings (02's Blessing; D-2227). */
async function bless(paladin, label, { targets = [] } = {}) {
  const item = await until(() => featureNamed(paladin, "Blessing"), "Blessing granted");
  const going = workflows().useFeature({ actor: paladin, item, targets });
  await pickOne(item, game.i18n.localize(label));
  const card = await going;
  if (card) made.push(card);
  return card;
}

/** A spell cast straight through the workflow, the die pinned. */
async function cast(actor, name, { targets = [], face = 18, ...extra } = {}) {
  const spell = await until(() => spellNamed(actor, name), `${name} known`);
  const unpin = pinDie(face);
  try {
    const card = await workflows().castSpell({ actor, spell, targets, dc: 5, ...extra });
    if (card) made.push(card);
    return card;
  } finally {
    unpin();
  }
}

/** Every dialog the batch may have left open, closed. */
async function closeWindows() {
  for (const app of [...foundry.applications.instances.values()]) {
    if (String(app.id ?? "").startsWith("azeroth-choose-")) await app.close();
  }
}

/* ================================================================== */
/*  azeroth-rpg.class-pass                                            */
/* ================================================================== */

export function classPassBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("The class adjustment pass through the real doors (D-2221 to D-2229)", function () {
    let heldDialog = null;
    let wasViewing = null;

    before(async function () {
      this.timeout(30000);
      heldDialog = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      // The STRING "skip", never a boolean (CLAUDE.md §15).
      await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
      wasViewing = canvas?.scene ?? null;
    });

    after(async function () {
      this.timeout(180000);
      await closeWindows();
      canvas?.tokens?.setTargets?.([]);
      for (const app of [...foundry.applications.instances.values()]) {
        if (app.document?.name?.startsWith?.("ZZ CP")) await app.close();
      }
      if (heldDialog !== null) await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, heldDialog);
      if (wasViewing && !wasViewing.name?.startsWith("ZZ ") && game.scenes.has(wasViewing.id)) await wasViewing.view();
      await cleanup();
    });

    /* ---- The level moves ------------------------------------------------ */

    it("LEVEL 3: Second Wind, Ward, Snare, Regrowth, Presence of Mind and Blessing arrive at level 3, not before (D-2221)", async function () {
      this.timeout(300000);
      for (const [className, feature] of [["Warrior", "Second Wind"], ["Priest", "Ward"], ["Ranger", "Snare"],
        ["Druid", "Regrowth"], ["Mage", "Presence of Mind"], ["Paladin", "Blessing"]]) {
        const actor = await makeCharacter({ name: `ZZ CP Level ${className}`, classes: [[className, 2]] });
        await settle();
        await sleep(500);
        assert.notOk(featureNamed(actor, feature), `${className} holds ${feature} at level 2`);
        await actor.setLevel(3);
        const item = await until(() => featureNamed(actor, feature), `${className}'s ${feature} at level 3`, 30000);
        assert.ok(item.system.identifier, `${feature} carries no identifier`);
      }
    });

    it("DRUID: Entangling Roots at level 9 for 6 Mana, Hurricane at level 14 for 8 Mana (D-2228)", async function () {
      this.timeout(240000);
      const druid = await makeCharacter({ name: "ZZ CP Druid Levels", classes: [["Druid", 8]] });
      await settle();
      await sleep(500);
      assert.notOk(featureNamed(druid, "Entangling Roots"), "Entangling Roots at level 8");
      assert.notOk(featureNamed(druid, "Hurricane"), "Hurricane at level 8");
      await druid.setLevel(9);
      const roots = await until(() => featureNamed(druid, "Entangling Roots"), "Entangling Roots at level 9", 30000);
      assert.equal(roots.system.cost?.amount, 6, "Entangling Roots does not cost 6 Mana");
      assert.notOk(featureNamed(druid, "Hurricane"), "Hurricane at level 9");
      await druid.setLevel(14);
      const storm = await until(() => featureNamed(druid, "Hurricane"), "Hurricane at level 14", 30000);
      assert.equal(storm.system.cost?.amount, 8, "Hurricane does not cost 8 Mana");
    });

    it("A TALENT ON A FEATURE NOT HELD YET: greyed on the tree with the feature named in words, and lit once the feature arrives (D-2221)", async function () {
      this.timeout(240000);
      // Trapper (Survival, tier 1) patches Snare, a level 3 feature since the pass.
      const ranger = await makeCharacter({ name: "ZZ CP Unheld Ranger", classes: [["Ranger", 1]] });
      const trapper = await until(() => talentNamed(ranger, "Trapper"), "Trapper on the sheet");
      assert.notOk(featureNamed(ranger, "Snare"), "Snare at level 1");
      const sheet = await openSheet(ranger);
      sheet.changeTab("progress", "primary");
      await settle();
      const tab = () => sheet.element.querySelector('section[data-tab="progress"]');
      const branch = `${trapper.system.className}/${trapper.system.branch}`;
      const open = await until(() => [...tab().querySelectorAll('[data-action="openBranch"]')].find(b => b.dataset.branch === branch), `the ${branch} branch control`);
      open.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
      const tile = () => tab()?.querySelector(`.azeroth-talent[data-item-id="${trapper.id}"]`) ?? null;
      await until(() => tile(), "Trapper's tile on the tree");
      assert.isTrue(tile().classList.contains("azeroth-talent--unheld"), "Trapper is not greyed before Snare");
      // Never the grey alone: the words sit inside the card body the socket's aria-describedby reads.
      const words = tile().querySelector(".azeroth-talent-card-body .azeroth-talent-unheld")?.textContent.trim();
      assert.equal(words, game.i18n.format("AZEROTH.Talent.Unheld", { feature: "Snare" }));
      await ranger.setLevel(3);
      await until(() => featureNamed(ranger, "Snare"), "Snare at level 3", 30000);
      await until(() => tile() && !tile().classList.contains("azeroth-talent--unheld"), "Trapper lit once Snare is held", 30000);
      assert.isNull(tile().querySelector(".azeroth-talent-unheld"), "the words outlived the feature's arrival");
      await sheet.close();
    });

    it("A TALENT WITH NO PATCH ON A FEATURE NOT HELD YET: Rend Armor greyed on a level 6 Warrior, lit once Sunder Armor arrives at 9 (the reviewer's find, `TALENT_FEATURE_DEPENDS`)", async function () {
      this.timeout(240000);
      // Rend Armor (Arms, tier 2: *Your Sunder strips 1 more Armor Point*) rides an inline door and carries no
      // `modifies` patch, so the tree drew it lit three levels before Sunder Armor.
      const warrior = await makeCharacter({ name: "ZZ CP Unheld Warrior", classes: [["Warrior", 6]] });
      const rend = await until(() => talentNamed(warrior, "Rend Armor"), "Rend Armor on the sheet");
      await settle();
      assert.notOk(featureNamed(warrior, "Sunder Armor"), "Sunder Armor at level 6");
      const sheet = await openSheet(warrior);
      sheet.changeTab("progress", "primary");
      await settle();
      const tab = () => sheet.element.querySelector('section[data-tab="progress"]');
      const branch = `${rend.system.className}/${rend.system.branch}`;
      const open = await until(() => [...tab().querySelectorAll('[data-action="openBranch"]')].find(b => b.dataset.branch === branch), `the ${branch} branch control`);
      open.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
      const tile = () => tab()?.querySelector(`.azeroth-talent[data-item-id="${rend.id}"]`) ?? null;
      await until(() => tile(), "Rend Armor's tile on the tree");
      assert.isTrue(tile().classList.contains("azeroth-talent--unheld"), "Rend Armor is not greyed before Sunder Armor");
      const words = tile().querySelector(".azeroth-talent-card-body .azeroth-talent-unheld")?.textContent.trim();
      assert.equal(words, game.i18n.format("AZEROTH.Talent.Unheld", { feature: "Sunder Armor" }));
      await warrior.setLevel(9);
      await until(() => featureNamed(warrior, "Sunder Armor"), "Sunder Armor at level 9", 30000);
      await until(() => tile() && !tile().classList.contains("azeroth-talent--unheld"), "Rend Armor lit once Sunder Armor is held", 30000);
      assert.isNull(tile().querySelector(".azeroth-talent-unheld"), "the words outlived Sunder Armor's arrival");
      await sheet.close();
    });

    /* ---- The Mage ------------------------------------------------------- */

    it("PRESENCE OF MIND: an action spell cast for one Half-Action, its use struck, an event card posted, a second refused in words (D-2225)", async function () {
      this.timeout(300000);
      const mage = await characterWith("ZZ CP Presence", "Mage", { level: 3, spells: ["Frostbolt"] });
      const ghoul = await makeNpc("Plagued Ghoul");
      const combat = await fightWith([mage, ghoul]);
      const mine = await turnOf(combat, mage);
      const pom = await until(() => featureNamed(mage, PRESENCE_OF_MIND.feature), "Presence of Mind granted");
      assert.equal(pom.system.uses?.value, 1, "Presence of Mind holds no use");
      const spell = spellNamed(mage, "Frostbolt");
      assert.equal(spell.system.action, "action", "Frostbolt is no longer an action spell");
      // A character is made with an empty Mana pool, and a fight's start fills none of it.
      await setPool(mage, "mana", poolOf(mage, "mana").max);
      const since = game.messages.size;
      let card = null;
      const refusals = await warnings(async () => { card = await cast(mage, "Frostbolt", { targets: [rowOf(ghoul)], swift: true }); });
      assert.ok(card, `the swift cast posted no card: ${refusals.join(" | ") || "no warning"}`);
      await until(() => mine.budget.halfActions === 1, "one Half-Action spent, not two", 30000);
      await until(() => featureNamed(mage, PRESENCE_OF_MIND.feature).system.uses.value === 0, "Presence of Mind's use struck");
      const event = await until(() => featureEvents(since, PRESENCE_OF_MIND.key)[0], "Presence of Mind's event card");
      made.push(event);
      // The second swift cast is refused before anything is paid.
      const manaBefore = poolOf(mage, "mana").value;
      const said = await warnings(async () => {
        assert.isNull(await cast(mage, "Frostbolt", { targets: [rowOf(ghoul)], swift: true }), "a spent Presence of Mind still cast");
      });
      assert.include(said.join(" "), game.i18n.format("AZEROTH.PresenceOfMind.Refuse.Spent", { name: "Frostbolt", feature: PRESENCE_OF_MIND.feature }));
      assert.equal(mine.budget.halfActions, 1, "a refused cast spent a Half-Action");
      assert.equal(poolOf(mage, "mana").value, manaBefore, "a refused cast spent Mana");
    });

    it("ARCANE MASTERY: a Full Action and 20 Mana lay the state, a spell costs half rounded up, a second Use is refused, and a Short Rest ends it (D-2225)", async function () {
      this.timeout(300000);
      const mage = await characterWith("ZZ CP Mastery", "Mage", { level: 20, spells: ["Fireball"] });
      const ghoul = await makeNpc("Plagued Ghoul");
      const item = await until(() => featureNamed(mage, ARCANE_MASTERY.feature), "Arcane Mastery granted at level 20");
      assert.equal(item.system.action, "full");
      assert.equal(item.system.cost?.amount, 20);
      await setPool(mage, "mana", poolOf(mage, "mana").max);
      const full = poolOf(mage, "mana").value;
      assert.isAtLeast(full, 20, "a level 20 Mage cannot pay 20 Mana");
      await use(mage, ARCANE_MASTERY.feature);
      const state = await until(() => mage.effects.find(e => e.getFlag(SCOPE, ARCANE_MASTERY.flag)), "Arcane Mastery's state");
      assert.equal(state.getFlag(SCOPE, "restEnds"), "short", "the state does not end at a Short Rest");
      assert.equal(poolOf(mage, "mana").value, full - 20, "the Use did not take 20 Mana");
      // A spell's price, halved and rounded up.
      const fireball = spellNamed(mage, "Fireball");
      const before = poolOf(mage, "mana").value;
      const card = await cast(mage, "Fireball", { targets: [rowOf(ghoul)] });
      assert.ok(card, "Fireball posted no card");
      await until(() => poolOf(mage, "mana").value === before - arcaneMasteryPrice(fireball.system.mana), "Fireball at half price");
      // A second Use while it stands: refused in words, nothing spent.
      const standing = poolOf(mage, "mana").value;
      const said = await warnings(async () => { await use(mage, ARCANE_MASTERY.feature); });
      assert.include(said.join(" "), game.i18n.format("AZEROTH.ArcaneMastery.Refuse.Standing", { name: mage.name, feature: ARCANE_MASTERY.feature }));
      assert.equal(poolOf(mage, "mana").value, standing, "a refused Use took Mana");
      assert.lengthOf(mage.effects.filter(e => e.getFlag(SCOPE, ARCANE_MASTERY.flag)), 1, "a second state was laid");
      // The next Short Rest ends it. A character's Short Rest takes food or drink (05 section 16, D-733), and
      // one taken with neither is refused before it ends anything (D-2225's test, fixed in its live run).
      await mage.shortRest({ food: await give(mage, "Rations, one day") });
      await until(() => !mage.effects.some(e => e.getFlag(SCOPE, ARCANE_MASTERY.flag)), "Arcane Mastery ended by the Short Rest", 30000);
    });

    /* ---- The Paladin ---------------------------------------------------- */

    it("BLESSING: the chooser's Kings adds to a Resilience Test, Wisdom replaces it and gives Mana at a Short Rest, and the Paladin's Long Rest ends it (D-2227)", async function () {
      this.timeout(300000);
      const paladin = await characterWith("ZZ CP Blessing", "Paladin", { level: 3, abilities: { str: 14, cha: 16 } });
      const friend = await makeCharacter({ name: "ZZ CP Blessed Mage", classes: [["Mage", 3]] });
      // A *friendly target* out of a fight is a Party member (D-658, D-755).
      for (const a of [paladin, friend]) await a.setParty(true);
      const item = await until(() => featureNamed(paladin, "Blessing"), "Blessing granted at level 3");
      const uses = item.system.uses?.value;
      assert.isAtLeast(uses, 1, "Blessing holds no use");
      const tier = paladin.system.tier;

      await bless(paladin, "AZEROTH.Blessing.Kings", { targets: [rowOf(friend)] });
      await until(() => blessingsOn(friend).some(f => f.kind === "kings"), "Blessing of Kings on the friend");
      const kings = blessingsOn(friend).find(f => f.kind === "kings");
      assert.equal(kings.amount, blessingAmount("kings", { tier, rank: 0 }), "Kings is not stamped at the Paladin's tier");
      assert.equal(kings.by, paladin.uuid);
      assert.equal(featureNamed(paladin, "Blessing").system.uses.value, uses - 1, "the use was not struck");
      // Kings is a row of the Test's own modifiers, from the one builder every Resilience Test reads, and never a
      // second line on the dialog (the cleanup's review).
      const rows = game.system.azeroth.workflows.resilienceModifiers(friend, "body");
      const kingsRows = rows.filter(r => r.label === game.i18n.localize("AZEROTH.Blessing.Kings"));
      assert.lengthOf(kingsRows, 1, `no single Blessing of Kings row on a Resilience Test: ${JSON.stringify(rows)}`);
      assert.equal(kingsRows[0].value, kings.amount);
      assert.isFalse(prepareRoll(friend, { kind: "resilience", resilience: "body" }).situational.automatic.some(l => l.id === "blessing-of-kings"), "the dialog draws Kings a second time");

      // A new blessing of the same Paladin replaces the old one.
      await bless(paladin, "AZEROTH.Blessing.Wisdom", { targets: [rowOf(friend)] });
      await until(() => blessingsOn(friend).some(f => f.kind === "wisdom") && !blessingsOn(friend).some(f => f.kind === "kings"), "Wisdom replacing Kings");
      assert.lengthOf(blessingsOn(friend).filter(f => f.by === paladin.uuid), 1, "two of one Paladin's blessings stand on one creature");
      assert.lengthOf(friend.effects.filter(e => e.getFlag(SCOPE, BLESSING_FLAGS.kings)), 0, "the Kings effect outlived its replacement");

      // Wisdom at the friend's Short Rest: Mana equal to twice the Paladin's tier, beside whatever the rest restores.
      await setPool(friend, "mana", 0);
      // Food alone (05 section 16, D-733): the rest restores no Mana without a drink, so what arrives is Wisdom's.
      await friend.shortRest({ food: await give(friend, "Rations, one day") });
      await until(() => poolOf(friend, "mana").value >= blessingAmount("wisdom", { tier, rank: 0 }), "Wisdom's Mana at the Short Rest", 30000);
      assert.ok(blessingsOn(friend).some(f => f.kind === "wisdom"), "the friend's Short Rest ended the blessing");

      // The Paladin's Long Rest ends every blessing they gave.
      await paladin.longRest({});
      await until(() => blessingsOn(friend).length === 0, "the blessing ended by the Paladin's Long Rest", 30000);
    });

    it("WISDOM IN A FIGHT: 1 Mana at the start of the blessed Mage's turn, said on a card, none at anybody else's, and none out of a fight (D-2634)", async function () {
      this.timeout(300000);
      const paladin = await characterWith("ZZ CP Wisdom", "Paladin", { level: 3, abilities: { str: 14, cha: 16 } });
      const friend = await makeCharacter({ name: "ZZ CP Wise Mage", classes: [["Mage", 3]] });
      for (const a of [paladin, friend]) await a.setParty(true);
      await bless(paladin, "AZEROTH.Blessing.Wisdom", { targets: [rowOf(friend)] });
      await until(() => blessingsOn(friend).some(f => f.kind === "wisdom" && f.turn === 1), "Wisdom with its turn amount on the friend");
      const combat = await fightWith([paladin, friend]);
      await turnOf(combat, paladin);
      await setPool(friend, "mana", 2);
      const since = game.messages.size;
      await turnOf(combat, friend);
      await until(() => poolOf(friend, "mana").value === 3, "1 Mana at the Mage's turn");
      await until(() => game.messages.contents.slice(since).some(m => m.content.includes(game.i18n.localize("AZEROTH.Blessing.Wisdom"))), "the line that says so");
      await turnOf(combat, paladin);
      await settle();
      assert.equal(poolOf(friend, "mana").value, 3, "the Paladin's turn gave the Mage Mana");
      await turnOf(combat, friend);
      await until(() => poolOf(friend, "mana").value === 4, "1 more at the next turn");
      await combat.delete();
    });

    it("GREATER BLESSING: Blessing of Wisdom gives 2 Mana at each turn instead of 1 (D-2641)", async function () {
      this.timeout(300000);
      const paladin = await characterWith("ZZ CP Greater", "Paladin", { level: 5, abilities: { str: 14, cha: 16 } });
      const talent = await until(() => talentNamed(paladin, "Greater Blessing"), "Greater Blessing");
      await talent.update({ "system.taken": 1 });
      const friend = await makeCharacter({ name: "ZZ CP Greater Mage", classes: [["Mage", 5]] });
      for (const a of [paladin, friend]) await a.setParty(true);
      await bless(paladin, "AZEROTH.Blessing.Wisdom", { targets: [rowOf(friend)] });
      await until(() => blessingsOn(friend).some(f => f.kind === "wisdom" && f.turn === 2), "Wisdom at 2 a turn on the friend");
      const combat = await fightWith([paladin, friend]);
      await turnOf(combat, paladin);
      await setPool(friend, "mana", 2);
      await turnOf(combat, friend);
      await until(() => poolOf(friend, "mana").value === 4, "2 Mana at the Mage's turn");
      await combat.delete();
    });

    it("MATERIALS: three Copper ore take two bag slots, one takes one, and a GM's own number still wins (D-2635)", async function () {
      this.timeout(120000);
      const actor = await makeCharacter({ name: "ZZ CP Miner", classes: [["Warrior", 1]] });
      const used = () => actor.system.bagSlots.used;
      const empty = used();
      const ore = await give(actor, "Copper ore");
      assert.equal(used() - empty, 1, "one ore alone takes one slot");
      await ore.update({ "system.quantity": 3 });
      assert.equal(used() - empty, 2, "three ore take two");
      await ore.update({ "system.bagSlotsEach": 1 });
      assert.equal(used() - empty, 3, "a GM's own number still wins");
    });

    it("CASTING WHILE ENGAGED: Holy Fire beside an enemy takes the Bane without Zealotry, and not with it, and the card names the talent (D-2636)", async function () {
      this.timeout(300000);
      const paladin = await characterWith("ZZ CP Zealot", "Paladin", { level: 3, abilities: { str: 14, cha: 16 }, spells: ["Holy Fire"] });
      const foe = await makeNpc("Wolf");
      await sceneWith("ZZ CP Engaged", [{ actor: paladin, x: 500, y: 500 }, { actor: foe, x: 600, y: 500, side: "hostile" }]);
      await until(() => enemyDistances(paladin).includes(5), "the Paladin Engaged");
      const cast = async () => {
        await setPool(paladin, "mana", poolOf(paladin, "mana").max);
        canvas.tokens.setTargets([foe.getActiveTokens(true)[0].id]);
        const unpin = pinDie(15);
        try {
          const card = await castWithDialog(paladin, spellNamed(paladin, "Holy Fire"));
          assert.ok(card, "Holy Fire posted no card");
          made.push(card);
          return { banes: card.rolls[0].options.banes ?? 0, said: JSON.stringify(card.rolls[0].options.provenance) + card.content };
        } finally {
          unpin();
          canvas.tokens.setTargets([]);
        }
      };
      const engaged = game.i18n.localize("AZEROTH.Modifier.EngagedCasting");
      const without = await cast();
      assert.equal(without.banes, 1, "no Bane without the talent");
      assert.include(without.said, engaged);
      const talent = talentNamed(paladin, "Zealotry");
      await talent.update({ "system.taken": 1 });
      await settle();
      const held = await cast();
      assert.equal(held.banes, 0, "the Bane stands with Zealotry taken");
      assert.notInclude(held.said, engaged);
    });

    it("BLESSING refuses no target, and a Use is not spent on a dismissed refusal (D-2227)", async function () {
      this.timeout(120000);
      const paladin = await characterWith("ZZ CP Blessing None", "Paladin", { level: 3, abilities: { str: 14, cha: 16 } });
      const item = await until(() => featureNamed(paladin, "Blessing"), "Blessing granted");
      const uses = item.system.uses.value;
      const said = await warnings(async () => {
        assert.isNull(await workflows().useFeature({ actor: paladin, item, targets: [] }), "a Blessing with no target was used");
      });
      assert.include(said.join(" "), game.i18n.format("AZEROTH.Blessing.Refuse.OneTarget", { name: paladin.name, feature: item.name, feet: 30 }));
      assert.equal(featureNamed(paladin, "Blessing").system.uses.value, uses, "a refused Use was struck");
    });

    it("GREATER BLESSING at rank 2: one Use blesses every friendly creature within 30 feet, the Paladin included, at the greater amount, and posts its ring (D-2227)", async function () {
      this.timeout(300000);
      const paladin = await characterWith("ZZ CP Greater", "Paladin", { level: 5, ranks: { "Greater Blessing": 2 }, abilities: { str: 14, cha: 16 } });
      const near = await makeCharacter({ name: "ZZ CP Near Friend", classes: [["Warrior", 3]] });
      const far = await makeCharacter({ name: "ZZ CP Far Friend", classes: [["Warrior", 3]] });
      for (const a of [paladin, near, far]) await a.setParty(true);
      await sceneWith("ZZ CP Greater Scene", [{ actor: paladin, x: 1000, y: 1000 }, { actor: near, x: 1200, y: 1000 }, { actor: far, x: 2000, y: 1000 }]);
      const since = game.messages.size;
      await bless(paladin, "AZEROTH.Blessing.Kings");
      const want = blessingAmount("kings", { tier: paladin.system.tier, rank: 2 });
      await until(() => blessingsOn(near).some(f => f.kind === "kings"), "Kings on the friend within 30 feet");
      await until(() => blessingsOn(paladin).some(f => f.kind === "kings"), "Kings on the Paladin");
      assert.equal(blessingsOn(near).find(f => f.kind === "kings").amount, want, "Greater Blessing's 1 more is missing");
      await sleep(500);
      assert.lengthOf(blessingsOn(far), 0, "a friend 50 feet away was blessed");
      const ring = await until(() => featureEvents(since, "greater-blessing")[0], "Greater Blessing's event card");
      made.push(ring);
    });

    it("JUDGEMENT costs 5 Zeal (D-2227)", async function () {
      this.timeout(240000);
      const paladin = await characterWith("ZZ CP Judgement", "Paladin", { level: 5, ranks: { "Righteous Fury": 1, Judgement: 1 }, weapons: ["Longsword"] });
      const ghoul = await makeNpc("Plagued Ghoul");
      const combat = await fightWith([paladin, ghoul]);
      await turnOf(combat, paladin);
      const item = await until(() => featureNamed(paladin, "Judgement"), "Judgement granted");
      assert.equal(item.system.cost?.amount, 5);
      await setPool(paladin, "zeal", 6);
      await use(paladin, "Judgement", { targets: [rowOf(ghoul)] });
      await until(() => ghoul.effects.some(e => e.getFlag(SCOPE, "laidBane")), "Judgement's Bane");
      await until(() => poolOf(paladin, "zeal").value === 1, "6 Zeal less 5");
    });

    /* ---- The Warlock and the Shaman ------------------------------------- */

    it("CURSE OF AGONY: the talent's spell costs a Half-Action, and at rank 2 Curse of Weakness does too (D-2224)", async function () {
      this.timeout(300000);
      const warlock = await characterWith("ZZ CP Agony", "Warlock", { level: 5, ranks: { "Curse of Agony": 1 }, spells: ["Curse of Weakness"] });
      const ghoul = await makeNpc("Plagued Ghoul");
      await until(() => spellNamed(warlock, "Curse of Agony"), "Curse of Agony learned from the talent");
      assert.equal(spellNamed(warlock, "Curse of Agony").system.action, "action", "the spell itself is no longer an action; the talent's rung reads nothing");
      const combat = await fightWith([warlock, ghoul]);
      const mine = await turnOf(combat, warlock);
      await setPool(warlock, "mana", poolOf(warlock, "mana").max);
      assert.ok(await cast(warlock, "Curse of Agony", { targets: [rowOf(ghoul)] }), "Curse of Agony posted no card");
      await until(() => mine.budget.halfActions === 1, "Curse of Agony at a Half-Action", 30000);
      await talentNamed(warlock, "Curse of Agony").update({ "system.taken": 2 });
      await until(() => talentNamed(warlock, "Curse of Agony").system.taken === 2, "rank 2");
      assert.ok(await cast(warlock, "Curse of Weakness", { targets: [rowOf(ghoul)] }), "Curse of Weakness was refused with one Half-Action left");
      await until(() => mine.budget.halfActions === 0, "Curse of Weakness at a Half-Action", 30000);
    });

    it("CHAIN LIGHTNING at rank 2 costs 1 Mana less (D-2226)", async function () {
      this.timeout(300000);
      const shaman = await characterWith("ZZ CP Chain", "Shaman", { level: 5, ranks: { "Chain Lightning": 1 } });
      const ghoul = await makeNpc("Plagued Ghoul");
      await sceneWith("ZZ CP Chain Scene", [{ actor: shaman, x: 500, y: 600 }, { actor: ghoul, x: 1300, y: 600, side: "hostile" }]);
      const spell = await until(() => spellNamed(shaman, "Chain Lightning"), "Chain Lightning learned from the talent");
      const price = Number(spell.system.mana) || 0;
      const castAt = async () => {
        await setPool(shaman, "mana", poolOf(shaman, "mana").max);
        const before = poolOf(shaman, "mana").value;
        canvas.tokens.setTargets([ghoul.getActiveTokens(true)[0].id]);
        const unpin = pinDie(19);
        let card = null;
        try { card = await castWithDialog(shaman, spellNamed(shaman, "Chain Lightning")); } finally { unpin(); canvas.tokens.setTargets([]); }
        assert.ok(card, "Chain Lightning posted no card");
        made.push(card);
        await until(() => shaman.getFlag(SCOPE, "chainLightningCast")?.stage === "done", "the cast record closed");
        return before - poolOf(shaman, "mana").value;
      };
      assert.equal(await castAt(), price, "rank 1 took a discount");
      await talentNamed(shaman, "Chain Lightning").update({ "system.taken": 2 });
      await until(() => talentNamed(shaman, "Chain Lightning").system.taken === 2, "rank 2");
      assert.equal(await castAt(), Math.max(0, price - 1), "rank 2 did not take 1 Mana off");
    });

    /* ---- The Ranger ----------------------------------------------------- */

    it("QUARRY: a mark that drops to 0 Health hands the Quarry to the next mark; marking another without a kill empties it; the fight's end clears the mark (D-2229)", async function () {
      this.timeout(420000);
      const ranger = await characterWith("ZZ CP Quarry", "Ranger", { level: 3 });
      const first = await makeNpc("Plagued Ghoul");
      const second = await makeNpc("Plagued Ghoul");
      const third = await makeNpc("Plagued Ghoul");
      await second.update({ name: "ZZ CP Second Ghoul" });
      await third.update({ name: "ZZ CP Third Ghoul" });
      await sceneWith("ZZ CP Quarry Scene", [{ actor: ranger, x: 600, y: 1000 }, { actor: first, x: 1200, y: 800, side: "hostile" },
        { actor: second, x: 1200, y: 1000, side: "hostile" }, { actor: third, x: 1200, y: 1200, side: "hostile" }]);
      const combat = await fightWith([ranger, first, second, third]);
      const tokenOf = a => a.getActiveTokens(true)[0];
      const markOn = async target => {
        canvas.tokens.setTargets([tokenOf(target).id]);
        try { return await markQuarry(ranger); } finally { canvas.tokens.setTargets([]); }
      };
      const nextRound = async () => {
        const settled = untilHook("combatTurnChange", 60000, c => c.id === combat.id);
        await combat.nextRound();
        await settled;
        await turnOf(combat, ranger);
      };

      await turnOf(combat, ranger);
      assert.ok(await markOn(first), "the first mark was refused");
      await setPool(ranger, "quarry", 3);
      // The mark drops to 0 Health on the Ranger's own turn: the window runs to the end of their next turn.
      await first.applyDamage(first.system.health.value, { struck: true, attack: true, by: ranger });
      await until(() => ranger.getFlag(SCOPE, QUARRY_DOWN_FLAG), "the death watch recording where the mark dropped", 30000);
      assert.notOk(ranger.getFlag(SCOPE, "mark"), "the mark outlived the creature's drop to 0 Health");

      await nextRound();
      await setPool(ranger, "quarry", 3);
      assert.ok(await markOn(second), "the second mark was refused");
      await sleep(500);
      assert.equal(poolOf(ranger, "quarry").value, 3, "the Quarry was emptied by the mark after a kill");
      assert.equal(ranger.getFlag(SCOPE, "mark")?.tokenId, tokenOf(second).id);
      assert.notOk(ranger.getFlag(SCOPE, QUARRY_DOWN_FLAG), "the drop's record outlived the mark it handed on");

      // Another creature marked with no kill empties the Quarry, as it always did.
      await nextRound();
      await setPool(ranger, "quarry", 3);
      assert.ok(await markOn(third), "the third mark was refused");
      await until(() => poolOf(ranger, "quarry").value === 0, "the Quarry emptied by a mark with no kill");

      // The mark ends with the encounter.
      await combat.delete();
      await until(() => !ranger.getFlag(SCOPE, "mark"), "the mark cleared by the fight's end", 30000);
    });
  });
}

/* ================================================================== */
/*  azeroth-rpg.class-pass-animations                                 */
/* ================================================================== */

/** Whether a key is an exact leaf of the running client's Sequencer database. */
function liveLeaf(key) {
  const db = globalThis.Sequencer?.Database;
  if (!db) return false;
  try {
    return db.entryExists(key) && (db.getPathsUnder(key) || []).length === 0;
  } catch {
    return false;
  }
}

export function classPassAnimationsBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("The class adjustment pass's pictures, read back off the real doors (D-2225, D-2227)", function () {
    const held = {};
    let recorder = null;
    let previousPlayer = null;
    let wasViewing = null;
    let mage = null;
    let paladin = null;
    let greater = null;
    let friend = null;
    let ghoul = null;
    const token = {};

    /** The cues one feature's trigger played, each judged: a picture, a sound, every asset a live leaf. */
    function judgeCue(trigger, key, { on = [], pick = null } = {}) {
      const cues = recorder.cuesFor(trigger, key);
      assert.isAbove(cues.length, 0, `${key}'s ${trigger} cue never played; skips: ${recorder.skips.map(s => s.skip).join(", ") || "none"}`);
      // `pick` names the cue to judge where one Use plays several (Greater Blessing's arrival on each creature).
      const cue = pick ? (cues.find(pick) ?? cues.at(-1)) : cues.at(-1);
      assert.isTrue(cue.steps.some(s => s.kind === "effect"), `${key}'s ${trigger} cue drew no picture`);
      assert.isTrue(cue.steps.some(s => s.kind === "sound"), `${key}'s ${trigger} cue played no sound`);
      const notLeaves = cue.steps.map(s => s.asset).filter(a => a && !liveLeaf(a));
      assert.deepEqual(notLeaves, [], `${key}'s ${trigger} cue plays assets the live database holds no leaf for`);
      const placed = new Set(cue.steps.filter(s => s.kind === "effect").flatMap(s => [s.on, s.fromToken, s.toToken]).filter(Boolean));
      for (const id of on) assert.isTrue(placed.has(id), `${key}'s ${trigger} cue placed nothing on ${id}`);
      return cue;
    }
    const judgeUse = (key, o = {}) => judgeCue("use", key, o);

    /** The loop keys standing for one feature's row. */
    const loopKeys = identifier => [...new Set(recorder.loops.filter(l => l.loop?.identifier === identifier).map(l => l.key))].filter(k => recorder.isPlaying(k));

    async function restore(what, fn) {
      try {
        await fn();
      } catch (err) {
        console.warn(`azeroth-rpg | class-pass animation teardown (${what}): ${err?.message ?? err}`);
      }
    }

    before(async function () {
      this.timeout(300000);
      for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) {
        held[key] = game.settings.get(SCOPE, key);
        await game.settings.set(SCOPE, key, true);
      }
      held.photosensitive = game.settings.get("core", "photosensitiveMode");
      if (held.photosensitive) await game.settings.set("core", "photosensitiveMode", false);
      held.dialog = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
      recorder = new (api().Recorder)();
      previousPlayer = api().director.setPlayer(recorder);
      wasViewing = canvas?.scene ?? null;

      mage = await characterWith("ZZ CPA Mage", "Mage", { level: 20, spells: ["Frostbolt"] });
      paladin = await characterWith("ZZ CPA Paladin", "Paladin", { level: 3, abilities: { str: 14, cha: 16 } });
      greater = await characterWith("ZZ CPA Greater", "Paladin", { level: 5, ranks: { "Greater Blessing": 2 }, abilities: { str: 14, cha: 16 } });
      friend = await makeCharacter({ name: "ZZ CPA Friend", classes: [["Warrior", 3]] });
      ghoul = await makeNpc("Plagued Ghoul");
      for (const a of [paladin, greater, friend]) await a.setParty(true);
      await sceneWith("ZZ CPA Scene", [
        { actor: mage, x: 500, y: 500 }, { actor: ghoul, x: 1500, y: 500, side: "hostile" },
        { actor: paladin, x: 500, y: 1200 }, { actor: friend, x: 700, y: 1200 }, { actor: greater, x: 900, y: 1200 }
      ]);
      for (const [k, a] of [["mage", mage], ["paladin", paladin], ["greater", greater], ["friend", friend], ["ghoul", ghoul]]) token[k] = a.getActiveTokens(true)[0].id;
      // **THE GATE, ONCE AND BY NAME** (quench-animation.mjs's rule 2): nothing records a cue or a skip where
      // nothing may play, so every assertion below would otherwise fail as "no cue".
      await until(() => animationAvailability().ok, `the animation gate (${animationAvailability().reason})`, 30000);
      assert.isTrue(moduleOn("sequencer"), "Sequencer is not running; this batch is the animation layer's");
      assert.isTrue(moduleOn("JB2A_DnD5e"), "JB2A_DnD5e is not running; every picture here is its");
      assert.isTrue(soundsOn(), "sounds are off (psfx, the system switch or Sequencer's own), and this batch asserts on them");
    });

    after(async function () {
      this.timeout(300000);
      try {
        await restore("the player", () => { if (previousPlayer) api().director.setPlayer(previousPlayer); });
        await restore("the windows", closeWindows);
        await restore("the roll dialog", () => game.settings.set(SCOPE, ROLL_DIALOG_SETTING, held.dialog));
        await restore("photosensitive mode", async () => { if (held.photosensitive) await game.settings.set("core", "photosensitiveMode", true); });
        await restore("the switches", async () => {
          for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) await game.settings.set(SCOPE, key, held[key]);
        });
        await restore("the scene", async () => {
          if (wasViewing && !wasViewing.name?.startsWith("ZZ ") && game.scenes.has(wasViewing.id)) await wasViewing.view();
        });
      } finally {
        await cleanup();
      }
    });

    it("PRESENCE OF MIND: its event card plays the arcane flare and chime at the Mage", async function () {
      this.timeout(120000);
      recorder.reset();
      await setPool(mage, "mana", poolOf(mage, "mana").max);
      assert.ok(await cast(mage, "Frostbolt", { targets: [rowOf(ghoul)], swift: true }), "the swift cast posted no card");
      await until(() => recorder.cuesFor("use", "presence-of-mind").length, "Presence of Mind's use cue", 15000);
      judgeUse("presence-of-mind", { on: [token.mage] });
    });

    it("ARCANE MASTERY: the Use plays the circle and swell, its ring stands while the state does, and the Short Rest ends it", async function () {
      this.timeout(180000);
      recorder.reset();
      await setPool(mage, "mana", poolOf(mage, "mana").max);
      await use(mage, ARCANE_MASTERY.feature);
      await until(() => mage.effects.some(e => e.getFlag(SCOPE, ARCANE_MASTERY.flag)), "Arcane Mastery's state");
      await until(() => recorder.cuesFor("use", "arcane-mastery").length, "Arcane Mastery's use cue", 15000);
      judgeUse("arcane-mastery", { on: [token.mage] });
      const keys = await until(() => (loopKeys("arcane-mastery").length ? loopKeys("arcane-mastery") : null), "Arcane Mastery's loop standing", 15000);
      // A character's Short Rest takes food or drink (05 section 16, D-733); one with neither is refused (D-2225).
      await mage.shortRest({ food: await give(mage, "Rations, one day") });
      await until(() => keys.every(k => !recorder.isPlaying(k)), "Arcane Mastery's loop ended with the state", 30000);
    });

    it("BLESSING: Kings' laid effect plays its own arrival on the friend (the Use card none), its loop stands under it, and the Paladin's Long Rest ends the loop", async function () {
      this.timeout(180000);
      recorder.reset();
      await bless(paladin, "AZEROTH.Blessing.Kings", { targets: [rowOf(friend)] });
      await until(() => blessingsOn(friend).some(f => f.kind === "kings"), "Kings on the friend");
      await until(() => recorder.cuesFor("effect", "blessing").length, "Kings' arrival cue", 15000);
      const arrival = judgeCue("effect", "blessing", { on: [token.friend] });
      assert.isTrue(arrival.steps.some(s => /rune\.illusion/.test(String(s.asset))), `Kings' arrival is not Kings': ${arrival.steps.map(s => s.asset)}`);
      assert.lengthOf(recorder.cuesFor("use", "blessing"), 0, "the Blessing's Use card played a cue of its own");
      const keys = await until(() => (loopKeys("blessing").length ? loopKeys("blessing") : null), "the blessing's loop standing", 15000);
      // Every loop on a creature plays under the token (`below`), as a glow at its feet.
      const layers = recorder.loops.filter(l => keys.includes(l.key)).flatMap(l => l.loop?.layers ?? []);
      assert.isAbove(layers.length, 0, "the blessing's loop carries no layers");
      assert.isTrue(layers.every(layer => layer.below === true), "a blessing's loop stands over the token");
      await paladin.longRest({});
      await until(() => keys.every(k => !recorder.isPlaying(k)), "the blessing's loop ended with the Paladin's Long Rest", 30000);
    });

    it("GREATER BLESSING at rank 2: its event card plays the golden ring from the Paladin, and each creature blessed takes its blessing's own arrival", async function () {
      this.timeout(180000);
      recorder.reset();
      await bless(greater, "AZEROTH.Blessing.Might");
      await until(() => blessingsOn(friend).some(f => f.kind === "might" && f.by === greater.uuid), "Might on the friend within 30 feet");
      await until(() => recorder.cuesFor("use", "greater-blessing").length, "Greater Blessing's use cue", 15000);
      // The ring from the Paladin; the Light on the friend is Might's own arrival, and the ordinary card adds nothing.
      judgeUse("greater-blessing", { on: [token.greater] });
      // One arrival a creature blessed (D-2227): the Paladin and the friend each take one, in whatever order the
      // laid effects land, so the friend's own is the cue judged, never the last.
      const onFriend = cue => cue.steps.some(s => s.kind === "effect" && [s.on, s.fromToken, s.toToken].includes(token.friend));
      await until(() => recorder.cuesFor("effect", "blessing").some(onFriend), "Might's arrival on the friend", 15000);
      judgeCue("effect", "blessing", { on: [token.friend], pick: onFriend });
      assert.lengthOf(recorder.cuesFor("use", "blessing"), 0, "the ordinary Blessing card played a cue on top of the ring");
    });
  });
}
