/**
 * **WHO A CARD'S ACTION WAS AIMED AT, LIVE** (D-2238; the lead: *"The card does not list x targets
 * y with z for the players to see. This should use minimal wording."*). Every case presses the
 * real control - the character sheet's Attack, the creature sheet's attack row, the sheet's Cast -
 * and reads the posted card twice through core's own `ChatMessage#renderHTML`, which runs the
 * system's render hook: once as the GM and once as a player.
 *
 * **THE PLAYER'S READING IS THE GM'S CLIENT WITH `isGM` SHADOWED** for the length of one render:
 * the hook reads `game.user.isGM` (directly and through `hiddenFromReader`), and a second logged-in
 * client is more than one line needs. The shadow is an own property on the user, deleted in a
 * `finally`, so the prototype's getter is back the moment the render resolves.
 *
 * - A hit on one creature says *{who} targets {target} with {weapon}.* to the GM and a player.
 * - Several of one name collapse (*×2*), and a hidden token is named to the GM alone; a card whose
 *   only target is hidden draws no line for a player at all.
 * - A creature's attack row names the creature and the row.
 * - A spell names the caster, the target and the spell.
 * - A skill Test with nothing targeted draws no line.
 *
 * Run alone with `QUENCH_BATCH=azeroth-rpg.card-targets`. Every document a test makes is deleted in `after`.
 */

import { cleanup, made, makeCharacter, makeNpc, openSheet, pinDie, settle, tokenData, tokenDrawn, untilHook } from "./fixtures.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";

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

const words = el => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const lineIn = html => html.querySelector("[data-targets-line]");
const line = (who, targets, what) => game.i18n.format("AZEROTH.Card.Targets.Line", { who, targets, what });

/** Render the card through core's door, as this client or as a player, and answer the element. */
async function rendered(card, { player = false } = {}) {
  if (!player) return card.renderHTML();
  const user = game.user;
  Object.defineProperty(user, "isGM", { get: () => false, configurable: true });
  try { return await card.renderHTML(); } finally { delete user.isGM; }
}

/** A scene at five feet a square with these tokens on it, viewed. */
async function sceneWith(placements) {
  const scene = await Scene.create({ name: "ZZ Card Targets Scene", width: 3000, height: 2000, grid: { size: 100, distance: 5, units: "ft" } });
  made.push(scene);
  await scene.view();
  const data = [];
  for (const { actor, x, y, side = "friendly", linked = true, name = null, hidden = false } of placements) {
    if (linked) await actor.update({ "prototypeToken.actorLink": true });
    data.push(await tokenData(actor, {
      x, y, hidden, actorLink: linked, ...(name ? { name } : {}),
      disposition: CONST.TOKEN_DISPOSITIONS[side === "friendly" ? "FRIENDLY" : "HOSTILE"]
    }));
  }
  const tokens = await scene.createEmbeddedDocuments("Token", data);
  for (let i = 0; i < 60 && !tokens.every(t => tokenDrawn(t.object)); i++) await new Promise(r => setTimeout(r, 100));
  await settle();
  return { scene, tokens };
}

/** Press a sheet control with these tokens targeted and answer the card of `kind`, or null. */
async function press(actor, selector, { targets = [], kind, face = 18, tab = null, ms = 30000 } = {}) {
  canvas.tokens.setTargets(targets.map(t => t.id));
  const sheet = await openSheet(actor);
  const unpin = pinDie(face);
  const posted = untilHook("createChatMessage", ms, m => m.speaker?.actor === actor.id && m.flags?.["azeroth-rpg"]?.kind === kind)
    .then(([card]) => { made.push(card); return card; }).catch(() => null);
  try {
    if (tab) { sheet.changeTab(tab, "primary"); await settle(); }
    const control = await until(() => sheet.element.querySelector(selector), `the control ${selector}`);
    control.click();
    return await posted;
  } finally {
    unpin();
    canvas.tokens.setTargets([]);
    await sheet.close().catch(() => {});
  }
}

export function cardTargetsBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("Who a card's action was aimed at (D-2238)", function () {
    let restore = null;
    let wasViewing = null;
    let warrior = null;
    let gnoll = null;
    let tokens = [];
    before(async function () {
      this.timeout(120000);
      restore = game.settings.get("azeroth-rpg", ROLL_DIALOG_SETTING);
      await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "skip");
      wasViewing = game.scenes.active ?? canvas?.scene ?? null;
      warrior = await makeCharacter({ name: "ZZ CT Warrior", classes: [["Warrior", 3]], weapons: ["Longsword"] });
      const sword = warrior.items.find(i => i.type === "weapon" && i.name === "Longsword");
      await sword.update({ "system.equipped": true });
      gnoll = await makeNpc("Gnoll");
      await gnoll.update({ name: "ZZ CT Gnoll" });
      const { scene } = await sceneWith([
        { actor: warrior, x: 1000, y: 1000 },
        { actor: gnoll, x: 1100, y: 1000, side: "hostile", linked: false, name: "ZZ CT Gnoll" },
        { actor: gnoll, x: 1100, y: 1100, side: "hostile", linked: false, name: "ZZ CT Gnoll" },
        { actor: gnoll, x: 1000, y: 1100, side: "hostile", linked: false, name: "ZZ CT Ambusher", hidden: true }
      ]);
      // Read back off the scene by name, never by the create's order: [the warrior, two Gnolls, the ambusher].
      const gnolls = scene.tokens.filter(t => t.name === "ZZ CT Gnoll").sort((a, b) => a.y - b.y);
      const ambusher = scene.tokens.find(t => t.name === "ZZ CT Ambusher");
      if (ambusher && !ambusher.hidden) await ambusher.update({ hidden: true });
      tokens = [warrior.getActiveTokens(true)[0]?.document, ...gnolls, ambusher];
    });
    after(async function () {
      this.timeout(180000);
      canvas?.tokens?.setTargets?.([]);
      for (const app of [...foundry.applications.instances.values()]) {
        if (app.element?.id?.startsWith("azeroth-roll-")) await app.close().catch(() => {});
      }
      if (restore !== null) await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, restore);
      if (wasViewing && !wasViewing.name?.startsWith("ZZ ")) await wasViewing.view().catch(() => {});
      for (const doc of made.filter(d => d instanceof Scene)) await doc.delete().catch(() => {});
      await cleanup();
    });

    const attackControl = () => {
      const sword = warrior.items.find(i => i.type === "weapon" && i.name === "Longsword");
      return `section[data-tab="combat"] .azeroth-weapon[data-item-id="${sword.id}"] [data-action="rollAttack"]`;
    };

    it("AN ATTACK ON ONE CREATURE names the attacker, the creature and the weapon, for the GM and a player", async function () {
      this.timeout(90000);
      const [, first] = tokens;
      const card = await press(warrior, attackControl(), { targets: [first.object], kind: "attack", tab: "combat" });
      assert.ok(card, "the Attack posted no card");
      const want = line("ZZ CT Warrior", "ZZ CT Gnoll", "Longsword");
      assert.equal(words(lineIn(new DOMParser().parseFromString(card.content, "text/html"))), want, "the stored card");
      assert.equal(words(lineIn(await rendered(card))), want, "the GM's reading");
      const theirs = lineIn(await rendered(card, { player: true }));
      assert.equal(words(theirs), want, "a player's reading");
      assert.isNull(theirs.closest(".azeroth-card-actions"), "the line sits inside a block a strip removes");
      assert.isNull(theirs.querySelector("[data-action]"), "the line carries a control");
    });

    it("SEVERAL OF ONE NAME collapse, and a hidden token is named to the GM alone", async function () {
      this.timeout(90000);
      const [, first, second, hidden] = tokens;
      assert.isTrue(hidden.hidden, "the ambusher is not hidden");
      const card = await press(warrior, attackControl(), { targets: [first.object, second.object, hidden.object], kind: "attack", tab: "combat" });
      assert.ok(card, "the Attack posted no card");
      const many = game.i18n.format("AZEROTH.Card.Targets.Many", { name: "ZZ CT Gnoll", count: 2 });
      const sep = game.i18n.localize("AZEROTH.Card.Targets.Separator");
      assert.equal(words(lineIn(await rendered(card))), line("ZZ CT Warrior", `${many}${sep}ZZ CT Ambusher`, "Longsword"), "the GM's reading");
      const theirs = await rendered(card, { player: true });
      assert.equal(words(lineIn(theirs)), line("ZZ CT Warrior", many, "Longsword"), "a player's reading");
      assert.notInclude(words(lineIn(theirs)), "Ambusher", "a player read the hidden token's name in the line");
    });

    it("A CARD WHOSE ONLY TARGET IS HIDDEN draws no line for a player, and the GM still reads it", async function () {
      this.timeout(90000);
      const [, , , hidden] = tokens;
      const card = await press(warrior, attackControl(), { targets: [hidden.object], kind: "attack", tab: "combat" });
      assert.ok(card, "the Attack posted no card");
      assert.equal(words(lineIn(await rendered(card))), line("ZZ CT Warrior", "ZZ CT Ambusher", "Longsword"));
      assert.isNull(lineIn(await rendered(card, { player: true })), "a player was shown the line");
    });

    it("A CREATURE'S ATTACK ROW names the creature and the row", async function () {
      this.timeout(90000);
      const own = warrior.getActiveTokens(true)[0];
      // The token's own creature, as a GM opens it from the board.
      const foe = tokens[1].actor;
      const row = foe.system.attacks?.[0];
      assert.ok(row, "the Gnoll holds no attack row");
      const card = await press(foe, '[data-action="rollAttack"][data-attack="0"]', { targets: [own], kind: "attack" });
      assert.ok(card, "the creature's attack posted no card");
      const said = words(lineIn(await rendered(card, { player: true })));
      assert.equal(said, line("ZZ CT Gnoll", "ZZ CT Warrior", card.flags["azeroth-rpg"].title ?? row.name), "a player's reading");
      assert.include(said, row.name, "the line does not name the row");
    });

    it("A SPELL names the caster, the creature and the spell", async function () {
      this.timeout(120000);
      const mage = await makeCharacter({ name: "ZZ CT Mage", classes: [["Mage", 5]], spells: ["Frostbolt"], abilities: { int: 16 } });
      const { scene: spellScene } = await sceneWith([
        { actor: mage, x: 1000, y: 1000 },
        { actor: gnoll, x: 1300, y: 1000, side: "hostile", linked: false, name: "ZZ CT Gnoll" }
      ]);
      // **THE GNOLL BY NAME, NEVER BY THE CREATE'S ORDER** (this batch's own `before` rule; TRIAGE-1): the created
      // tokens do not come back in the order asked for, and `placed[1]` was the Mage's own token in a run, so the
      // Mage targeted itself and the line - which leaves the actor out of its own targets - drew nothing.
      const foe = await until(() => spellScene.tokens.find(t => t.name === "ZZ CT Gnoll")?.object, "the Gnoll drawn");
      const spell = await until(() => mage.items.find(i => i.type === "spell" && i.name === "Frostbolt"), "Frostbolt known");
      const pool = mage.poolSnapshot().find(p => p.name === "mana");
      await mage.updatePool({ itemId: pool.itemId, kind: pool.kind, value: pool.max });
      const card = await press(mage, `[data-item-id="${spell.id}"] [data-action="castSpell"]`, { targets: [foe], kind: "spell", tab: "spells" });
      assert.ok(card, "Frostbolt posted no card");
      assert.equal(card.flags["azeroth-rpg"]?.targets?.[0]?.name, "ZZ CT Gnoll", "Frostbolt was not cast at the Gnoll");
      const want = line("ZZ CT Mage", "ZZ CT Gnoll", "Frostbolt");
      assert.equal(words(lineIn(await rendered(card))), want, "the GM's reading");
      assert.equal(words(lineIn(await rendered(card, { player: true }))), want, "a player's reading");
    });

    it("A SKILL TEST with nothing targeted draws no line", async function () {
      this.timeout(60000);
      const card = await game.system.azeroth.workflows.rollTest({ actor: warrior, kind: "skill", dc: 12, title: "ZZ CT Skill", chosen: [] });
      made.push(card);
      assert.ok(card, "the skill Test posted no card");
      assert.isNull(lineIn(await rendered(card)), "a skill Test drew the line");
    });
  });
}
