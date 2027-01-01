/**
 * Recipes (0.23.0; D-2642 to D-2646): found, learned, made and used, and the GM's own made in the window.
 *
 * Each test presses the control a player or the GM presses where there is one: the Use on the inspected page, the
 * Start and the Roll on the Profession tab, the window's own fields. What only live data shows: the page used up after
 * the recipe is written, the learned row joining the book's, a custom product made after its original is gone, and a
 * learned stone's Rating and trait on the weapon the next attack reads.
 */

import { cleanup, fromPack, give, giveTurn, KNOWN, made, makeCharacter, makeNpc, openSheet, PACK_FOR, pinDie, settle, untilHook, warnings } from "./fixtures.mjs";
import { CRAFTING_DOWNTIME_SETTING, ROLL_DIALOG_SETTING } from "../settings.mjs";
import { RECIPES_KNOWN_FLAG } from "../rules/learned-recipes.mjs";
import { CRAFT_PROJECT_FLAG, CRAFTED_FLAG } from "../dice/profession-workflows.mjs";
import { CARD_ACTIONS } from "../dice/chat.mjs";
import { reactionRows } from "../applications/actions.mjs";
import { RECIPE_BUTTON_CLASS } from "../applications/recipe-maker.mjs";

const SCOPE = "azeroth-rpg";
const W = () => game.system.azeroth.workflows;
const click = el => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const change = (el, value) => { el.value = value; el.dispatchEvent(new Event("change", { bubbles: true })); };
async function until(fn, what, ms = 20000) {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`);
    await new Promise(r => setTimeout(r, 50));
  }
}
const known = actor => actor.getFlag(SCOPE, RECIPES_KNOWN_FLAG) ?? [];
const projects = actor => actor.getFlag(SCOPE, CRAFT_PROJECT_FLAG) ?? [];
const tab = sheet => sheet.element?.querySelector('section[data-tab="profession"]') ?? null;
const rows = sheet => [...(tab(sheet)?.querySelectorAll(".azeroth-prof-row[data-recipe-id]") ?? [])];
const rowNamed = (sheet, name) => rows(sheet).find(r => r.querySelector(".azeroth-prof-row-name")?.textContent.trim().startsWith(name)) ?? null;

/** Press the page's own Use, from the character's Gear tab. */
async function read(actor, page) {
  const sheet = await openSheet(actor);
  const button = await until(() => sheet.element.querySelector(`[data-item-id="${page.id}"] [data-action="useGear"]`), `${page.name}'s Use`);
  button.click();
  return sheet;
}

/** Put what a snapshot asks for into the bags. */
async function stockFor(actor, snap) {
  const materials = await W().professionMaterials();
  for (const line of snap.reagents) {
    if (!(line.need > 0)) continue;
    const data = (await fromUuid(materials[line.identifier].uuid)).toObject();
    delete data._id;
    data.system.quantity = line.need;
    const [item] = await actor.createEmbeddedDocuments("Item", [data], { ...KNOWN });
    if (!item) throw new Error(`no room for ${line.identifier}`);
  }
}

/** Start the recipe from its row and roll it to the end on a pinned die. */
async function makeFrom(actor, name) {
  const sheet = await openSheet(actor);
  let unpin = () => {};
  try {
    await sheet.showProfession({ view: "crafting" });
    click(tab(sheet).querySelector('[data-action="openAllRecipes"]'));
    const row = await until(() => rowNamed(sheet, name), `${name}'s row`);
    const id = row.dataset.recipeId;
    click(row);
    const start = await until(() => tab(sheet)?.querySelector(`.azeroth-prof-detail[data-recipe-card="${CSS.escape(id)}"]:not([hidden]) [data-action="craftRecipe"]:not([disabled])`), `${name}'s Start`);
    click(start);
    const project = await until(() => projects(actor).find(p => p.status === "stored"), "the project stored");
    unpin = pinDie(20);
    for (let i = 0; i < 6 && projects(actor).some(p => p.id === project.id && p.status === "stored"); i++) await W().workProject(actor, { projectId: project.id });
    return await until(() => actor.items.find(i => i.getFlag(SCOPE, CRAFTED_FLAG)?.project === project.id), `${name} made`);
  } finally {
    unpin();
    await sheet.close();
  }
}

export function recipesBatch({ describe, it, assert, before, after }) {
  describe("Recipes (0.23.0)", function () {
    let dialogs, downtime;
    before(async function () {
      dialogs = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      downtime = game.settings.get(SCOPE, CRAFTING_DOWNTIME_SETTING);
      await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
      await game.settings.set(SCOPE, CRAFTING_DOWNTIME_SETTING, false);
    });
    after(async function () {
      this.timeout(120000);
      await foundry.applications.instances.get("azeroth-recipe-maker")?.close();
      await cleanup();
      await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, dialogs);
      await game.settings.set(SCOPE, CRAFTING_DOWNTIME_SETTING, downtime);
    });

    it("a smith reads the page, makes the Coarse sharpening stone and lays it: +1 Rating and Pierce 1, for the hour", async function () {
      this.timeout(240000);
      const actor = await makeCharacter({ name: "ZZ Recipe Smith", classes: [["Warrior", 1]], profession: "Blacksmithing", weapons: ["Longsword"], bags: ["Backpack"] });
      await give(actor, "Smith's tools");
      const { base } = await (async () => { const doc = await fromPack(PACK_FOR.equipment, "Coarse sharpening stone"); return { base: { ...doc.toObject(), uuid: doc.uuid } }; })();

      // Before the page is read the stone is not among the recipes and the door refuses it in words.
      const before = await warnings(async () => assert.isNull(await W().craft(actor, { baseUuid: base.uuid }), "an unlearned recipe was started"));
      assert.isAbove(before.length, 0, "the refusal said nothing");
      let sheet = await openSheet(actor);
      await sheet.showProfession({ view: "crafting" });
      assert.isNull(rowNamed(sheet, "Coarse sharpening stone"), "a recipe nobody learned is listed");
      assert.ok(rowNamed(sheet, "Sharpening stone"), "the plain stone is not Blacksmithing's");
      await sheet.close();

      const page = await give(actor, "Recipe: Coarse sharpening stone");
      sheet = await read(actor, page);
      await until(() => known(actor).length === 1 && !actor.items.get(page.id), "the recipe learned and the page used up");
      await sheet.close();

      // A second copy is refused and kept.
      const copy = await give(actor, "Recipe: Coarse sharpening stone");
      const said = await warnings(async () => W().useGear({ actor, item: copy }));
      assert.isAbove(said.length, 0, "a known recipe was refused in silence");
      assert.ok(actor.items.get(copy.id), "a known recipe was used up");
      await copy.delete();

      await stockFor(actor, await W().craftSnapshot(actor, { base }));
      const stone = await makeFrom(actor, "Coarse sharpening stone");
      assert.equal(stone.name, "Coarse sharpening stone");

      const sword = actor.items.find(i => i.name === "Longsword");
      const rating = sword.system.rating;
      assert.ok(await W().useGear({ actor, item: stone }), "the stone was not laid");
      await until(() => sword.getFlag(SCOPE, "coating")?.name === "Coarse sharpening stone", "the stone on the blade");
      assert.equal(sword.system.rating, rating + 1, "no +1 Damage Rating");
      assert.include(sword.system.traits, "Pierce 1", "no Pierce 1");
      assert.notInclude(sword.toObject().system.traits, "Pierce 1", "the stone was written into the sword");
    });

    it("another profession's page, and one above the reader's tier, are refused in words and kept", async function () {
      this.timeout(120000);
      const actor = await makeCharacter({ name: "ZZ Recipe Novice", classes: [["Warrior", 1]], profession: "Blacksmithing" });
      for (const name of ["Recipe: Dense sharpening stone", "Recipe: Flash Bomb"]) {
        const page = await give(actor, name);
        const said = await warnings(async () => W().useGear({ actor, item: page }));
        assert.isAbove(said.length, 0, `${name} was refused in silence`);
        assert.ok(actor.items.get(page.id), `${name} was used up`);
      }
      assert.lengthOf(known(actor), 0);
    });

    it("the Weightstone lies on a greatsword and not on a longsword", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ Recipe Maul", classes: [["Warrior", 1]], weapons: ["Longsword", "Greatsword"] });
      const great = actor.items.find(i => i.name === "Greatsword");
      const rating = great.system.rating;
      assert.ok(await W().useGear({ actor, item: await give(actor, "Weightstone") }), "the Weightstone went on nothing");
      await until(() => great.getFlag(SCOPE, "coating"), "the Weightstone on the greatsword");
      assert.equal(great.system.rating, rating + 1);
      assert.isNotOk(actor.items.find(i => i.name === "Longsword").getFlag(SCOPE, "coating"));
    });

    it("the GM's window makes a recipe for a custom food, and it still cooks after the original is deleted", async function () {
      this.timeout(240000);
      const cook = await makeCharacter({ name: "ZZ Recipe Cook", classes: [["Warrior", 1]], profession: "Wilderness Survival", bags: ["Backpack"] });
      await give(cook, "Survivalist's kit");
      const plain = (await fromPack(PACK_FOR.equipment, "Rations, one day")).toObject();
      const stew = await getDocumentClass("Item").create({
        name: "ZZ Grolf's Stew", type: "gear", img: plain.img, system: { ...plain.system, craft: null, description: "<p>Too much pepper.</p>" },
        effects: [{ name: "ZZ Peppery", img: "icons/svg/aura.svg", system: { changes: [] } }]
      });
      made.push(stew);

      const button = ui.items.element.querySelector(`.${RECIPE_BUTTON_CLASS}`);
      assert.ok(button, "the Item directory has no New recipe button");
      button.click();
      const app = await until(() => { const a = foundry.applications.instances.get("azeroth-recipe-maker"); return a?.rendered ? a : null; }, "the window");
      const el = sel => app.element.querySelector(sel);
      assert.isTrue(el('button[type="submit"]').disabled, "Make is live with nothing picked");
      el(`[data-action="recipePick"][data-uuid="${stew.uuid}"]`).click();
      await until(() => app.state.product?.name === "ZZ Grolf's Stew" && !el('[data-picker="products"]'), "the stew picked");
      assert.equal(app.state.trade, "wilderness-survival", "a food did not suggest Wilderness Survival");
      assert.lengthOf(app.state.reagents, 0, "a food's materials were not left to the GM");
      assert.isTrue(el('button[type="submit"]').disabled, "Make is live with no materials");
      const materials = await W().professionMaterials();
      const meat = Object.keys(materials).find(k => materials[k].family === "game" && materials[k].tier === 1);
      const search = el('[data-picker="reagents"]');
      search.value = materials[meat].name;
      search.dispatchEvent(new Event("input", { bubbles: true }));
      el(`[data-action="recipeAddReagent"][data-identifier="${meat}"]`).click();
      await until(() => app.state.reagents.length === 1 && el('[data-recipe="count"]'), "the meat added");
      change(el('[data-recipe="count"]'), "2");
      await until(() => app.state.reagents[0].count === 2, "two of it");
      change(el('[data-recipe="cost"]'), "1s 25c");
      await until(() => app.state.cost === 125, "the price read");
      change(el('[data-recipe="give"]'), cook.id);
      await until(() => app.state.give === cook.id && !el('button[type="submit"]').disabled, "Make live");
      el('button[type="submit"]').click();
      const page = await until(() => cook.items.find(i => i.name === "Recipe: ZZ Grolf's Stew"), "the recipe in the cook's bags");
      assert.equal(page.system.cost, 125);
      await app.close();
      await stew.delete();

      const sheet = await read(cook, page);
      await until(() => known(cook).length === 1 && !cook.items.get(page.id), "the stew learned");
      await sheet.close();
      const ref = `recipe:${known(cook)[0].key}`;
      const learned = (await W().learnedProducts(cook, "wilderness-survival")).find(p => p.uuid === ref);
      await stockFor(cook, await W().craftSnapshot(cook, { base: learned }));
      const meal = await makeFrom(cook, "ZZ Grolf's Stew");
      assert.equal(meal.name, "ZZ Grolf's Stew");
      assert.equal(meal.system.provision, "food", "the meal is not food");
      assert.include(meal.system.description, "Too much pepper.");
      assert.ok(meal.effects.getName("ZZ Peppery"), "the custom effect was lost");
    });

    it("the Forge's own button opens the window on its item, and a book item is linked rather than copied", async function () {
      this.timeout(120000);
      const { AzerothForge } = await import("../applications/forge.mjs");
      const actor = await makeCharacter({ name: "ZZ Recipe Forge", weapons: ["Longsword"] });
      const forge = new AzerothForge({ item: actor.items.find(i => i.name === "Longsword") });
      await forge.render({ force: true });
      await settle();
      try {
        forge.element.querySelector('[data-action="forgeMakeRecipe"]').click();
        const app = await until(() => { const a = foundry.applications.instances.get("azeroth-recipe-maker"); return a?.rendered && a.state.product ? a : null; }, "the window on the sword");
        assert.equal(app.state.trade, "blacksmithing");
        assert.isAbove(app.state.reagents.length, 0, "no materials suggested");
        const held = await app.apply({ give: "" });
        made.push(held);
        assert.equal(held.system.recipe.data?.name, "Longsword", "a held item was not copied");
        const book = await app.apply({ product: await fromPack(PACK_FOR.weapon, "Longsword") });
        made.push(book);
        assert.isNull(book.system.recipe.data, "a compendium item was copied");
        assert.include(book.system.recipe.uuid, "Compendium.azeroth-rpg.weapons");
        await app.close();
      } finally {
        await forge.close();
      }
    });

    it("FORCE REACTIVE DISK: a Block with it offers 2 Nature damage on the attacker", async function () {
      this.timeout(150000);
      const attacker = await makeNpc("Plagued Ghoul");
      const victim = await makeCharacter({ name: "ZZ Recipe Disk", classes: [["Warrior", 5]] });
      const disk = await give(victim, "Force Reactive Disk", PACK_FOR.armor);
      await disk.update({ "system.equipped": true });
      const combat = await Combat.create({});
      made.push(combat);
      await combat.activate();
      await combat.createEmbeddedDocuments("Combatant", [attacker, victim].map(a => ({ actorId: a.id })));
      const begun = untilHook("combatTurnChange", 60000, c => c.id === combat.id);
      await combat.startCombat();
      await begun;
      await giveTurn(combat, attacker);
      const target = {
        tokenId: null, sceneId: null, actorId: victim.id, actorUuid: victim.uuid, name: victim.name, defense: victim.system.defense,
        apByLocation: { body: 0, head: 0, limb: 0 }, absent: [], wardBySchool: {}, immune: [], vulnerable: [], statuses: [], size: null, swarm: false, creatureType: null, acted: null
      };
      const unpin = pinDie(15);
      let card;
      try {
        card = await W().rollTest({ actor: attacker, kind: "attack", dc: 5, title: "ZZ Disk blow", targets: [target], reactions: reactionRows([target]), modifiers: [], damage: { rating: 9, kind: "physical" } });
      } finally { unpin(); }
      await CARD_ACTIONS.reactBlock({ dataset: { targetIndex: "0" } }, card);
      const retort = await until(() => game.messages.contents.find(m => m.getFlag(SCOPE, "reaction") === "blockDamage" && m.speaker?.actor === victim.id), "the disk's card");
      assert.equal(retort.getFlag(SCOPE, "damageByTarget")[0].damage, 2);
      const health = attacker.system.health.value;
      await CARD_ACTIONS.applyDamage({ dataset: { targetIndex: "0", damage: "2" } }, retort);
      await until(() => attacker.system.health.value === health - 2, "the 2 damage landing");
    });
  });
}
