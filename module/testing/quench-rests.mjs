/**
 * A Short Rest takes food or drink (05 §16, 08 §12; D-733).
 *
 * The rule is absolute and the defaults withhold: food recovers the Health,
 * drink recovers the Mana, and a rest with neither recovers neither. That is
 * a rule a unit test can only half see - `rules/rest.mjs` is pure and knows
 * nothing about an item being spent, a warning being raised, a flag being
 * left alone or a window being greyed - so everything below drives the REAL
 * door: `AzerothActor#shortRest`, the sheet's button, the window it opens and
 * the card it posts.
 *
 * What each test here exists to catch:
 *
 * - A REFUSAL THAT CHANGES SOMETHING. Half a rest taken and then refused is
 *   worse than no rest: the count, the dressing, the coatings and the uses all
 *   ride on it, so a refused rest is asserted to have moved NONE of them.
 * - A PICK THAT IS NOT THIS CHARACTER'S. An Item is resolved by id on the
 *   actor's own collection, so another character's bread is no pick at all.
 * - A CARD THAT SAYS THE WRONG HALF IS MISSING. A Warrior holds no Mana, so a
 *   Warrior's card must not mention a drink; a Mage's must.
 * - THE NUMBERS THE WINDOW PROMISES. They are worked out through the same pure
 *   rule the card prints, so the two can never disagree.
 */

import { cleanup, give, made, makeCharacter, makeNpc, openSheet, restDialogFor, settle, useAction, KNOWN } from "./fixtures.mjs";
import { checkText } from "./geometry.mjs";
import { conTerm, foodQualityOf, provisionOptions, restoresOf, restoresFor, commonPrice, QUALITY_MULTIPLIER } from "../rules/provisions.mjs";
import { REST_CLOCK_SETTING, REST_WINDOW_SETTING, ROLL_DIALOG_SETTING } from "../settings.mjs";
import { RIDER_FLAG } from "../rules/provision-riders.mjs";
import { SPECIAL_EQUIPMENT_FLAG } from "../rules/special-equipment.mjs";
import { utilityCapability } from "../rules/utility-draughts.mjs";

/** Wait for a condition, the way every other batch does. */
const until = async (fn, what, ms = 10000) => {
  const t0 = Date.now();
  let value = fn();
  while (!value) {
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`);
    await new Promise(r => setTimeout(r, 25));
    value = fn();
  }
  return value;
};

/**
 * Collect the warnings a call raises, and put the notifier back.
 *
 * A REFUSAL IS SAID IN WORDS (D-733), so the words are what is asserted:
 * a null return with a silent notifier would read as a broken button.
 */
async function warningsDuring(fn) {
  const warned = [];
  const original = ui.notifications.warn;
  ui.notifications.warn = function (message, ...rest) { warned.push(String(message)); return original.call(this, message, ...rest); };
  try { return { result: await fn(), warned }; }
  finally { ui.notifications.warn = original; }
}

/** The newest card, registered for the teardown, flattened to text. */
function lastCard() {
  const message = game.messages.contents.at(-1) ?? null;
  if (message) made.push(message);
  const el = document.createElement("div");
  el.innerHTML = message?.content ?? "";
  return { message, text: el.textContent.replace(/\s+/g, " ").trim() };
}

/** One of the actor's Power pools, by name. */
const poolNamed = (actor, name) => (actor.system.powers ?? []).find(p => p.name === name) ?? null;

/** Empty a pool so a rest has somewhere to put the recovery. */
async function emptyPool(actor, name) {
  const pool = poolNamed(actor, name);
  if (!pool) throw new Error(`${actor.name} holds no ${name}`);
  await actor.updatePool({ itemId: pool.itemId, kind: "power", value: 0 });
  return poolNamed(actor, name);
}

/**
 * What the rest's own recovery comes to on this actor - the tier and the Constitution modifier
 * times the food's quality - and what the food's own Health adds on top (08 §12, *What a provision
 * restores*; D-2177, D-2178: Bread and cheese, 4c, gives 1).
 */
const foodGain = (actor, food = null) => Math.max(0, conTerm(actor.system.abilities?.con?.mod ?? 0, food ? foodQualityOf(food) : null) + (actor.system.tier ?? 1)) + restoresOf(food).health;

/** The window's two selects and its footer, once it has painted. */
function windowParts(app) {
  return {
    food: app.element.querySelector('select[name="food"]'),
    drink: app.element.querySelector('select[name="drink"]'),
    button: app.element.querySelector('button[data-action="rest"]'),
    reason: app.element.querySelector("[data-rest-reason]"),
    body: app.element.querySelector(".azeroth-dialog")
  };
}

/**
 * CORE'S OWN FOOTER BUTTON, excused by name (D-608's shape: a debt is named
 * with its reason, never left unmeasured).
 *
 * `button` in core's `elements.forms` layer carries
 * `--button-text-color: var(--color-light-3)` on `--color-cool-5-50`, which
 * over our parchment measures **#e7d1b1 on #7a736a at 3.16:1** - under the
 * lead's 4.5:1 floor. It is core's styling on EVERY dialog this system opens
 * (the roll dialog's Roll and Cancel are the same button), so it is a standing
 * debt for the lead rather than this window's to invent a look for. The
 * DISABLED state is measured, because that one is ours.
 */
const CORE_FOOTER_BUTTON = ".form-footer button:not([disabled])";

/**
 * Open the window the way a player does: the sheet's own button.
 *
 * **THE SETTLE IS 500ms, NOT TWO FRAMES.** Core's `button` carries
 * `transition: 0.5s` over every property, so a button greyed in the `render`
 * callback ANIMATES from core's dark ground to ours: measured at render time
 * the disabled Rest button reads 2.92:1 and measured settled it reads 7.2:1,
 * and the first is a picture of the animation rather than of the window.
 */
async function openRestWindow(actor, assert) {
  const sheet = await openSheet(actor);
  const { el, registered } = useAction(sheet, "shortRest");
  assert.ok(el && registered, "no Short Rest button on the character sheet, or no handler for it");
  el.click();
  const app = await restDialogFor(actor, 8000);
  assert.ok(app, "the Short Rest button opened no window");
  await settle();
  await new Promise(r => setTimeout(r, 600));
  return { sheet, app };
}

export function restBatch(context) {
  const { describe, it, assert, after } = context;

  describe("A Short Rest takes food or drink (05 §16, 08 §12; D-733)", function () {
    let priorSetting = null;

    after(async function () {
      this.timeout(120000);
      for (const app of [...foundry.applications.instances.values()]) {
        if (app.element?.id?.startsWith("azeroth-rest-")) await app.close();
      }
      if (priorSetting !== null) await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, priorSetting);
      await cleanup();
    });

    /* ---- the door refuses ---------------------------------------------- */

    it("refuses a character carrying neither, in words, and changes nothing at all", async function () {
      this.timeout(60000);
      const actor = await makeCharacter({ name: "ZZ Rest Empty", classes: [["Warrior", 3]], abilities: { con: 14 } });
      await actor.update({ "system.health.value": 1 });
      // A flag the rest would clear, set before it: a refusal must not reach it.
      await actor.setFlag("azeroth-rpg", "dressed", true);
      const messages = game.messages.size;

      const { result, warned } = await warningsDuring(() => actor.shortRest());
      assert.isNull(result, "an empty-handed Short Rest was taken");
      assert.lengthOf(warned, 1, `the refusal said ${warned.length} things: ${warned.join(" | ")}`);
      assert.include(warned[0], actor.name, "the refusal does not name who is carrying nothing");
      assert.equal(game.messages.size, messages, "a refused rest posted a card");
      assert.equal(actor.system.health.value, 1, "a refused rest restored Health");
      assert.isNotOk(actor.getFlag("azeroth-rpg", "shortRests"), "a refused rest was counted against the day");
      assert.isTrue(actor.getFlag("azeroth-rpg", "dressed"), "a refused rest cleared the dressing");
    });

    it("refuses a pick that is not this character's, by name, and leaves it on its owner", async function () {
      this.timeout(90000);
      const mine = await makeCharacter({ name: "ZZ Rest Mine", classes: [["Warrior", 3]], abilities: { con: 14 } });
      const theirs = await makeCharacter({ name: "ZZ Rest Theirs", classes: [["Warrior", 3]] });
      await mine.update({ "system.health.value": 1 });
      const bread = await give(theirs, "Bread and cheese");
      const messages = game.messages.size;

      const { result, warned } = await warningsDuring(() => mine.shortRest({ food: bread }));
      assert.isNull(result, "another character's bread fed this one");
      assert.include(warned.join(" | "), bread.name, "the refusal does not name the thing that was not theirs");
      assert.ok(theirs.items.get(bread.id), "another character's bread was eaten");
      assert.equal(mine.system.health.value, 1, "a refused rest restored Health");
      assert.equal(game.messages.size, messages, "a refused rest posted a card");
    });

    it("refuses the Waterskin as drink, spends nothing else for it, and never lists it (the lead's decision 3)", async function () {
      this.timeout(60000);
      const actor = await makeCharacter({ name: "ZZ Rest Waterskin", classes: [["Mage", 3]], abilities: { con: 14 } });
      await actor.update({ "system.health.value": 1 });
      const bread = await give(actor, "Bread and cheese");
      const skin = await give(actor, "Waterskin");
      const charges = skin.system.charges?.value ?? null;
      assert.isNotNull(charges, "the waterskin carries no charges to protect");

      // BOTH PICKS ARE JUDGED BEFORE EITHER IS SPENT: a legal meal beside an
      // illegal drink costs the character nothing.
      const { result, warned } = await warningsDuring(() => actor.shortRest({ food: bread, drink: skin }));
      assert.isNull(result, "a waterskin was drunk at a rest");
      assert.include(warned.join(" | "), skin.name, "the refusal does not name the waterskin");
      assert.ok(actor.items.get(bread.id), "the meal was eaten for a refused rest");
      assert.equal(actor.items.get(skin.id).system.charges.value, charges, "the refusal spent a charge");
      assert.equal(actor.system.health.value, 1, "a refused rest restored Health");

      const offered = provisionOptions(actor.items);
      assert.notOk(offered.drink.some(r => r.itemId === skin.id), "the waterskin is offered as drink");
      assert.ok(offered.food.some(r => r.itemId === bread.id), "the meal is not offered as food");
    });

    /* ---- what each half restores ---------------------------------------- */

    it("food alone restores the Health and no Mana, and the card names both the meal and the missing drink", async function () {
      this.timeout(60000);
      const actor = await makeCharacter({ name: "ZZ Rest Fed Mage", classes: [["Mage", 3]], abilities: { con: 14 } });
      await actor.update({ "system.health.value": 1 });
      const mana = await emptyPool(actor, "mana");
      assert.isAbove(mana.max, 0, "the fixture holds no Mana, so the missing drink says nothing");
      const bread = await give(actor, "Bread and cheese");
      const gain = foodGain(actor, bread);
      assert.isAbove(gain, 0, "the fixture recovers nothing even when it eats");

      assert.ok(await actor.shortRest({ food: bread }), "a fed rest was refused");
      assert.equal(actor.system.health.value, Math.min(actor.system.health.max, 1 + gain), "the meal restored the wrong Health");
      assert.equal(poolNamed(actor, "mana").value, 0, "a rest with no drink restored Mana");
      assert.isNull(actor.items.get(bread.id) ?? null, "the meal was not spent");

      const card = lastCard();
      assert.include(card.text, "Ate", "the card does not say it was eaten");
      assert.include(card.text, bread.name);
      assert.include(card.text, "No drink", "a Mage's card does not say the Mana is missing");
      assert.notMatch(card.text, /Mana\s*\+/, "the card claimed Mana with nothing drunk");
    });

    it("drink alone restores half the Mana and no Health, and the card says which half was missing", async function () {
      this.timeout(60000);
      const actor = await makeCharacter({ name: "ZZ Rest Drinker", classes: [["Mage", 3]], abilities: { con: 14 } });
      await actor.update({ "system.health.value": 1 });
      const mana = await emptyPool(actor, "mana");
      const ale = await give(actor, "Ale, a pint");

      assert.ok(await actor.shortRest({ drink: ale }), "a rest on a pint was refused");
      // 08 §12 (D-2177): a drink gives the half and its own Mana on top, the pint's from its price.
      assert.equal(poolNamed(actor, "mana").value, Math.min(mana.max, Math.floor(mana.max / 2) + restoresOf(ale).mana), "the pint restored the wrong Mana");
      assert.equal(actor.system.health.value, 1, "a rest with nothing eaten restored Health");
      assert.isNull(actor.items.get(ale.id) ?? null, "the pint was not spent");

      const card = lastCard();
      assert.include(card.text, "Drank");
      assert.include(card.text, ale.name);
      assert.include(card.text, "No food", "the card does not say the Health is missing");
      assert.notMatch(card.text, /Health\s*\+/, "the card claimed Health with nothing eaten");
    });

    it("a Warrior's card says nothing about a pool the Warrior has not got, while a Mage's does", async function () {
      this.timeout(90000);
      // 05 §12's Mana line reaches a character who holds Mana and nobody else:
      // *No drink: no Mana recovered.* on a Warrior's card is a rule about a
      // pool that does not exist.
      const warrior = await makeCharacter({ name: "ZZ Rest Warrior Card", classes: [["Warrior", 3]], abilities: { con: 14 } });
      await warrior.update({ "system.health.value": 1 });
      assert.isNull(poolNamed(warrior, "mana"), "the fixture Warrior holds Mana");
      assert.ok(await warrior.shortRest({ food: await give(warrior, "Rations, one day") }));
      const plain = lastCard();
      assert.include(plain.text, "Ate");
      assert.notInclude(plain.text, "No drink", "a Warrior's card mentions a Mana pool it has not got");

      const mage = await makeCharacter({ name: "ZZ Rest Mage Card", classes: [["Mage", 3]], abilities: { con: 14 } });
      await mage.update({ "system.health.value": 1 });
      assert.ok(await mage.shortRest({ food: await give(mage, "Rations, one day") }));
      assert.include(lastCard().text, "No drink", "a Mage's card does not say the Mana is missing");
    });

    it("a Ranger's Focus comes back on food alone (05 §12)", async function () {
      this.timeout(60000);
      const actor = await makeCharacter({ name: "ZZ Rest Ranger", classes: [["Ranger", 5]], abilities: { con: 14 } });
      await actor.update({ "system.health.value": 1 });
      const focus = await emptyPool(actor, "focus");
      assert.isAbove(focus.max, 0, "a Ranger 5 should hold Focus");

      assert.ok(await actor.shortRest({ food: await give(actor, "Rations, one day") }));
      assert.equal(poolNamed(actor, "focus").value, focus.max, "Focus did not come back on a Short Rest");
      assert.isAbove(actor.system.health.value, 1, "the meal restored no Health");
    });

    it("both halves restore both, and the card carries neither refusal line", async function () {
      this.timeout(60000);
      const actor = await makeCharacter({ name: "ZZ Rest Both", classes: [["Mage", 3]], abilities: { con: 14 } });
      await actor.update({ "system.health.value": 1 });
      const mana = await emptyPool(actor, "mana");
      const bread = await give(actor, "Bread and cheese");
      const ale = await give(actor, "Ale, a pint");
      const gain = foodGain(actor, bread);

      assert.ok(await actor.shortRest({ food: bread, drink: ale }));
      assert.equal(actor.system.health.value, Math.min(actor.system.health.max, 1 + gain));
      assert.equal(poolNamed(actor, "mana").value, Math.min(mana.max, Math.floor(mana.max / 2) + restoresOf(ale).mana));
      assert.isNull(actor.items.get(bread.id) ?? null, "the meal was not spent");
      assert.isNull(actor.items.get(ale.id) ?? null, "the pint was not spent");

      const card = lastCard();
      assert.include(card.text, bread.name);
      assert.include(card.text, ale.name);
      assert.notInclude(card.text, "No food");
      assert.notInclude(card.text, "No drink");
      assert.notInclude(card.text, "Nothing to recover", "a rest that fed and watered printed nothing to recover");
    });

    it("a hot meal adds the tier again on top, on its own line, and a feast is spent whole (08 §12)", async function () {
      this.timeout(90000);
      // 08 §12's worked case: a Warrior at Constitution 14 (+2), tier 1, on 1
      // Health. The rest's own recovery is the tier and +2 times a Common meal's 0.5 (D-2178), 2,
      // and the meal's tier again is 1 more.
      const actor = await makeCharacter({ name: "ZZ Rest Hot Meal", classes: [["Warrior", 1]], abilities: { con: 14 } });
      assert.equal(actor.system.abilities.con.mod, 2, "the fixture's Constitution modifier moved");
      assert.equal(actor.system.tier, 1, "the fixture's tier moved");
      assert.isAtLeast(actor.system.health.max, 5, "the fixture cannot hold the five Health this case counts");
      await actor.update({ "system.health.value": 1 });

      const meal = await give(actor, "Hot meal at an inn");
      assert.equal(meal.system.provision, "hotMeal", "the pack's hot meal is not stamped as one");
      assert.ok(await actor.shortRest({ food: meal }));
      assert.equal(actor.system.health.value, 4, "Con +2 at x0.5 and tier 1, then the tier again, from 1 Health");
      const card = lastCard();
      // THE CARD PRINTS THE RECOVERY IN ITS PARTS (D-2178; the plan's *Tier*, *Food* and
      // *Constitution ×N*): the tier, and the modifier at the meal's quality, adding up to the 2.
      assert.match(card.text, /Tier\s*\+1/, "the rest's tier is not on the card");
      assert.match(card.text, /Constitution ×0\.5\s*\+1/, "the Common meal's Constitution term is not on the card");
      assert.match(card.text, /Hot meal\s*\+1/, "08 §12's tier again is not on its own line");
      assert.isNull(actor.items.get(meal.id) ?? null, "the meal was not spent");

      // A feast is ONE item under one-item-one-rest, and it goes whole.
      await actor.update({ "system.health.value": 1 });
      const feast = await give(actor, "Feast, for six");
      assert.equal(feast.system.provision, "hotMeal");
      assert.ok(await actor.shortRest({ food: feast }));
      assert.equal(actor.system.health.value, 4, "the feast fed the rest differently from the meal");
      assert.match(lastCard().text, /Hot meal\s*\+1/);
      assert.isNull(actor.items.get(feast.id) ?? null, "the feast survived the rest it fed");
    });

    it("a food adds the Health its price gives, on its own line, and the window says so (08 §12; D-2177)", async function () {
      this.timeout(120000);
      // 08 §12: a 75c dish gives 5 Health on top of the rest's own recovery (*up to 80c*).
      const actor = await makeCharacter({ name: "ZZ Rest Food Tier", classes: [["Warrior", 3]], abilities: { con: 14 } });
      await actor.update({ "system.health.value": 1 });
      const raptor = await give(actor, "Roast Raptor");
      assert.equal(restoresOf(raptor).health, 5, "the pack's Roast Raptor does not restore 5 Health");
      assert.isAtLeast(actor.system.health.max, 1 + foodGain(actor, raptor), "the fixture cannot hold the Health this case counts");

      const { sheet, app } = await openRestWindow(actor, assert);
      try {
        const option = [...windowParts(app).food.options].find(o => o.value === raptor.id);
        assert.ok(option, "the dish is not offered");
        assert.include(option.textContent, game.i18n.format("AZEROTH.Rest.FoodTag", { n: 5 }), "the window does not say what the dish adds");
        // THE HEALTH LINE IS THE PICK'S WHOLE HEALTH (the final review's M1): the rest's own
        // recovery and the dish's 3, the number the card's two lines add up to.
        assert.equal(app.element.querySelector("[data-rest-eat]")?.textContent.trim(),
          game.i18n.format("AZEROTH.Rest.EatReturns", { n: foodGain(actor, raptor) }),
          "the window's Health line leaves out the dish's tier");
      } finally {
        await app.close();
        await sheet.close();
      }

      const gain = foodGain(actor, raptor);
      assert.ok(await actor.shortRest({ food: raptor }), "a rest on a dish was refused");
      assert.equal(actor.system.health.value, 1 + gain, "the dish's Health was not added to the rest");
      assert.match(lastCard().text, /Food\s*\+5/, "the dish's Health is not on its own line");
    });

    it("an Epic dish doubles the Constitution term, and the window and the card both say so (D-2178)", async function () {
      this.timeout(120000);
      // The lead: *".5, x1, x1.5 etc"*. The tier, Constitution +2 at Epic's x2 (4), and Roast Raptor's Health at
      // Epic: its 75c reads row 3 (5) and Epic moves it three rows down to row 6, which 08 section 12 prints
      // as 11 (D-2546; before 0.19.5 a quality moved no row and this read 5).
      const { AzerothForge } = await import("../applications/forge.mjs");
      const actor = await makeCharacter({ name: "ZZ Rest Epic Dish", classes: [["Warrior", 5]], abilities: { con: 14 } });
      const raptor = await give(actor, "Roast Raptor");
      // The pack's Common price, read before the Forge prices the dish at Epic.
      const commonCost = raptor.system.cost;
      const forged = await new AzerothForge({ item: raptor }).apply({ rarity: "epic" });
      assert.isTrue(forged.ok, forged.reasons.join("; "));
      await until(() => raptor.system.rarity === "epic", "the dish at Epic");
      assert.equal(foodQualityOf(raptor), 2, "an Epic dish does not multiply by 2");
      const epicHealth = restoresFor(commonCost, "food", "epic").health;
      assert.equal(epicHealth, 11, "Roast Raptor at Epic is not row 6's 11 Health");
      // The Forge prices it at 08 section 4's consumable multiplier, x8 at Epic (D-2550), never arms' x100.
      assert.equal(raptor.system.cost, commonCost * 8, "the Forge did not price the Epic dish at eight times its Common price");
      // Counted twice (the x8 price read as well) it would be row 8's 15.
      assert.equal(restoresOf(raptor).health, epicHealth, "an Epic dish's Health is not its row three down, read once");
      await actor.update({ "system.health.value": 1 });
      const tier = actor.system.tier;
      const whole = tier + 4 + epicHealth;
      assert.isAtLeast(actor.system.health.max, 1 + whole, "the fixture cannot hold the Health this case counts");

      const { sheet, app } = await openRestWindow(actor, assert);
      try {
        const option = [...windowParts(app).food.options].find(o => o.value === raptor.id);
        assert.ok(option, "the dish is not offered");
        assert.include(option.textContent, game.i18n.format("AZEROTH.Rest.ConTag", { m: 2 }), "the window does not say the dish's quality");
        assert.equal(app.element.querySelector("[data-rest-eat]")?.textContent.trim(),
          game.i18n.format("AZEROTH.Rest.EatReturns", { n: whole }), "the window's Health line is not the Epic rest's");
      } finally {
        await app.close();
        await sheet.close();
      }

      assert.ok(await actor.shortRest({ food: raptor }), "the rest on an Epic dish was refused");
      assert.equal(actor.system.health.value, 1 + whole, "the Epic dish did not double the Constitution term");
      const card = lastCard();
      assert.match(card.text, new RegExp(`Tier\\s*\\+${tier}(?!\\d)`), "the tier is not on the card");
      assert.match(card.text, /Constitution ×2\s*\+4/, "the Epic Constitution term is not on the card");
      assert.match(card.text, new RegExp(`Food\\s*\\+${epicHealth}(?!\\d)`), "the dish's own Health is not on the card");
    });

    it("a dear drink's own Mana lands on top of the half, and the window's line follows the drink picked (D-2177)", async function () {
      this.timeout(120000);
      const actor = await makeCharacter({ name: "ZZ Rest Dew", classes: [["Mage", 3]], abilities: { con: 14 } });
      const mana = await emptyPool(actor, "mana");
      const ale = await give(actor, "Ale, a pint");
      const dew = await give(actor, "Morning Glory Dew");
      const bonus = restoresOf(dew).mana;
      assert.isAbove(bonus, restoresOf(ale).mana, "Morning Glory Dew gives no more Mana than a pint");
      const want = Math.min(mana.max, Math.floor(mana.max / 2) + bonus);

      const { sheet, app } = await openRestWindow(actor, assert);
      try {
        const drink = windowParts(app).drink;
        drink.value = dew.id;
        drink.dispatchEvent(new Event("change", { bubbles: true }));
        await until(() => app.element.querySelector("[data-rest-drink]")?.textContent.trim()
          === game.i18n.format("AZEROTH.Rest.DrinkReturns", { n: want }), "the drink's line to follow the pick");
        drink.value = "";
        drink.dispatchEvent(new Event("change", { bubbles: true }));
        await until(() => app.element.querySelector("[data-rest-drink]")?.textContent.trim()
          === game.i18n.format("AZEROTH.Rest.DrinkReturns", { n: Math.floor(mana.max / 2) }), "the line to fall back to the half");
      } finally {
        await app.close();
        await sheet.close();
      }

      assert.ok(await actor.shortRest({ drink: dew }), "the rest on the dew was refused");
      assert.equal(poolNamed(actor, "mana").value, want, "the drink's own Mana did not land on top of the half");
      assert.match(lastCard().text, new RegExp(`Mana\\s*\\+${want}`), "the card's Mana line is not the whole drink");
    });

    /* ---- quality for food and drink (0.19.5; D-2546) ------------------------ */

    // What 08 section 12's two tables give an item at its own rarity, read off the stored Common price.
    const bookRestores = item => restoresFor(commonPrice(item.system.cost, item.system.rarity ?? "common"), item.system.provision, item.system.rarity ?? "common");

    // 08 section 12 prints Smoked Stag Haunch at 5 Health and Hearthfire Haunch at 11; the others are read
    // off the table. Boiled Clams (10c, the 15c row) is Common and gives 2.
    for (const [name, rarity, printed] of [
      ["Boiled Clams", "common", 2],
      ["Smoked Stag Haunch", "uncommon", 5],
      ["Roast Stag with Wild Berries", "rare", null],
      ["Hearthfire Haunch", "epic", 11]
    ]) {
      it(`a ${rarity} food, ${name}, restores its row's Health and the Constitution term at its quality, and the card names it (D-2546)`, async function () {
        this.timeout(90000);
        const actor = await makeCharacter({ name: `ZZ Rest Quality ${name}`, classes: [["Warrior", 9]], abilities: { con: 14 } });
        const food = await give(actor, name);
        assert.equal(food.system.rarity, rarity, `${name} is not ${rarity} in the gear pack`);
        const own = restoresOf(food).health;
        assert.equal(own, bookRestores(food).health, `${name}'s Health is not its row at its quality`);
        if (printed !== null) assert.equal(own, printed, `${name} does not restore the ${printed} Health 08 section 12 prints`);
        if (rarity === "rare") assert.equal(own, 9, "a 40c base three rows down is not row 5's 9 Health");
        assert.equal(foodQualityOf(food), QUALITY_MULTIPLIER[rarity], `${name}'s Constitution multiplier is not its rarity's`);
        const conMod = actor.system.abilities.con.mod;
        assert.equal(conMod, 2, "the fixture's Constitution modifier is not +2");
        const tier = actor.system.tier;
        const gain = tier + conTerm(conMod, QUALITY_MULTIPLIER[rarity]) + own;
        assert.equal(gain, foodGain(actor, food), "the case's sum disagrees with the batch's own");
        await actor.update({ "system.health.value": 1 });
        assert.isAtLeast(actor.system.health.max, 1 + gain, "the fixture cannot hold the Health this case counts");

        assert.ok(await actor.shortRest({ food }), `the rest on ${name} was refused`);
        assert.equal(actor.system.health.value, 1 + gain, `${name} restored the wrong Health`);
        const card = lastCard();
        assert.include(card.text, "Ate", "the card does not say it was eaten");
        assert.include(card.text, name, "the card does not name the food");
        assert.match(card.text, new RegExp(`Food\\s*\\+${own}(?!\\d)`), "the food's own Health is not on its line");
      });
    }

    // 08 section 12 prints Spiritwell Water (Rare) at 5 Mana and Moonwell Dew (Epic) at 6.
    for (const [name, rarity, printed] of [["Spiritwell Water", "rare", 5], ["Moonwell Dew", "epic", 6]]) {
      it(`a ${rarity} drink, ${name}, restores the Mana the book gives on top of the half and adds no Constitution term (D-2546)`, async function () {
        this.timeout(90000);
        const actor = await makeCharacter({ name: `ZZ Rest Quality ${name}`, classes: [["Mage", 9]], abilities: { con: 14 } });
        await actor.update({ "system.health.value": 1 });
        const mana = await emptyPool(actor, "mana");
        const drink = await give(actor, name);
        assert.equal(drink.system.rarity, rarity, `${name} is not ${rarity} in the gear pack`);
        const own = restoresOf(drink).mana;
        assert.equal(own, printed, `${name} does not restore the ${printed} Mana 08 section 12 prints`);
        assert.equal(own, bookRestores(drink).mana, `${name}'s Mana is not its row at its quality`);
        assert.equal(restoresOf(drink).health, 0, `${name} gives Health`);
        assert.isNull(foodQualityOf(drink), "a drink carries a Constitution multiplier");
        const want = Math.floor(mana.max / 2) + own;
        assert.isAtLeast(mana.max, want, "the fixture cannot hold the Mana this case counts");

        assert.ok(await actor.shortRest({ drink }), `the rest on ${name} was refused`);
        assert.equal(poolNamed(actor, "mana").value, want, `${name} restored the wrong Mana`);
        assert.equal(actor.system.health.value, 1, "a rest on a drink alone restored Health");
        const card = lastCard();
        assert.include(card.text, "Drank");
        assert.include(card.text, name, "the card does not name the drink");
        assert.match(card.text, new RegExp(`Mana\\s*\\+${want}(?!\\d)`), "the card's Mana line is not the whole drink");
        assert.notMatch(card.text, /Constitution/, "a drink's rest card carries a Constitution term");
      });
    }

    /* ---- an Epic provision's rider (08 section 12; D-2551) -------------------- */

    /** A carrier the rider laid on the actor, by its kind. */
    const riderCarrier = (actor, kind) => actor.effects.find(e => e.flags?.["azeroth-rpg"]?.[RIDER_FLAG]?.kind === kind) ?? null;

    /** The one chooser's window for an item, once rendered. */
    const chooserFor = id => until(() => {
      const a = foundry.applications.instances.get(`azeroth-choose-${id}`);
      return a?.rendered ? a : null;
    }, "the chooser");

    /** Answer the chooser with the row whose words start with `name`. */
    async function answerChooser(id, name) {
      const app = await chooserFor(id);
      const select = app.element.querySelector("select[name=choice]");
      const option = [...select.options].find(o => o.textContent.trim().startsWith(name));
      assert.ok(option, `no chooser row starts with ${name}`);
      select.value = option.value;
      app.element.querySelector('button[data-action="choose"]').click();
    }

    it("HEARTHFIRE HAUNCH: temporary Health equal to the tier, whole straight after the rest, gone with its effect (D-2551)", async function () {
      this.timeout(120000);
      // The rest moves the clock an hour here, so a rider laid at the rest's START would already be spent.
      const clockWas = game.settings.get("azeroth-rpg", REST_CLOCK_SETTING);
      try {
        await game.settings.set("azeroth-rpg", REST_CLOCK_SETTING, true);
        await game.settings.set("azeroth-rpg", REST_WINDOW_SETTING, {});
        const actor = await makeCharacter({ name: "ZZ Rider Hearthfire", classes: [["Warrior", 9]], abilities: { con: 14 } });
        const tier = actor.system.tier;
        assert.isAtLeast(tier, 2, "the fixture's tier does not tell the tier from 1");
        const food = await give(actor, "Hearthfire Haunch");
        assert.equal(food.system.use.rider[0]?.kind, "tempHealth", "the pack's Hearthfire Haunch carries no rider");
        const before = game.time.worldTime;
        assert.ok(await actor.shortRest({ food }), "the rest on the Haunch was refused");
        const carrier = await until(() => riderCarrier(actor, "tempHealth"), "the Haunch's carrier");
        assert.equal(game.time.worldTime, before + 3600, "the rest did not move the clock its hour");
        assert.equal(carrier.start.time, game.time.worldTime, "the rider did not start when the rest ended");
        assert.equal(carrier.start.time + 3600 - game.time.worldTime, 3600, "the rider's hour is not whole straight after the rest");
        assert.isNotTrue(carrier.duration.expired, "the rider has already expired");
        await until(() => actor.system.health.temp === tier, `temporary Health ${tier}`);
        assert.equal(actor.getFlag("azeroth-rpg", "temporaryHealth")?.effectId, carrier.id, "the temporary Health is not carried by the rider's effect");
        assert.match(lastCard().text, new RegExp(`Hearthfire Haunch: temporary Health ${tier} for 1 h`), "the card does not say what the rider did");
        await carrier.delete();
        await until(() => (actor.system.health.temp ?? 0) === 0, "the temporary Health gone with its effect");
      } finally {
        await game.settings.set("azeroth-rpg", REST_WINDOW_SETTING, {});
        await game.settings.set("azeroth-rpg", REST_CLOCK_SETTING, clockWas);
      }
    });

    it("ELDER STAG BANQUET PLATE: removes 1 Fatigue as the rest ends, past the rest's own (D-2551)", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ Rider Elder Stag", classes: [["Warrior", 5]], abilities: { con: 12 } });
      await actor.update({ "system.fatigue": 2 });
      await until(() => actor.system.fatigue === 2, "Fatigue 2");
      assert.equal(actor.system.fatigueFloor ?? 0, 0, "the fixture holds a Fatigue floor");
      const food = await give(actor, "Elder Stag Banquet Plate");
      assert.ok(await actor.shortRest({ food }), "the rest on the Plate was refused");
      await until(() => actor.system.fatigue === 1, "Fatigue 1 after the rest");
      assert.match(lastCard().text, /Elder Stag Banquet Plate: 1 Fatigue removed as the rest ends/, "the card does not say what the rider did");
      assert.isNull(riderCarrier(actor, "fatigue"), "an instant rider laid a carrier");
    });

    it("FROSTMANE MARROW STEW: Ward 1 against Frost on the prepared actor, and the cold carrier (D-2551)", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ Rider Frostmane", classes: [["Warrior", 5]], abilities: { con: 12 } });
      const wardWas = actor.system.ward?.frost ?? 0;
      const food = await give(actor, "Frostmane Marrow Stew");
      assert.ok(await actor.shortRest({ food }), "the rest on the Stew was refused");
      await until(() => (actor.system.ward?.frost ?? 0) === Math.min(10, wardWas + 1), "Ward 1 against Frost");
      const ward = riderCarrier(actor, "ward");
      assert.ok(ward, "no Ward carrier");
      // Core stores the change with its own defaults beside these four (priority and the like), so the
      // change is found by its key and read field by field.
      const change = ward.system.changes.find(c => c.key === "system.ward.frost");
      assert.ok(change, "the Ward carrier holds no Frost Ward change");
      assert.deepEqual([change.type, String(change.value), change.phase], ["add", "1", "final"]);
      assert.equal(ward.duration.value, 1);
      const cold = await until(() => riderCarrier(actor, "cold"), "the cold carrier");
      assert.equal(cold.duration.value, 6, "ignoring cold does not last six hours");
      assert.equal(cold.flags["azeroth-rpg"].utilityDraught?.kind, "environmentalCold");
      assert.isTrue(utilityCapability(actor.effects, "environmentalCold", game.time.worldTime), "the cold capability is not read off the carrier");
      assert.equal(actor.system.ward?.fire ?? 0, 0, "a school the Stew does not name took a Ward");
    });

    it("TWO RIDER SLOTS (O-954, D-2554): an Epic food and an Epic drink both stand; a second of each replaces only its own slot; the special-food benefit and the riders leave each other alone", async function () {
      this.timeout(180000);
      const clockWas = game.settings.get("azeroth-rpg", REST_CLOCK_SETTING);
      const confirmWas = foundry.applications.api.DialogV2.confirm;
      const slotOf = e => e.flags["azeroth-rpg"][RIDER_FLAG].slot;
      const riders = actor => actor.effects.filter(e => e.flags?.["azeroth-rpg"]?.[RIDER_FLAG]);
      const specialFood = actor => actor.effects.find(e => e.flags?.["azeroth-rpg"]?.[SPECIAL_EQUIPMENT_FLAG]?.food === true) ?? null;
      try {
        // The clock stays put: Runn Tum Tuber Surprise's benefit lasts an hour, and a rest that moved the
        // clock its hour would end it by its own span (the live run of 2026-12-21 failed this case on that),
        // which says nothing about the riders. The spans' start is HEARTHFIRE HAUNCH's case above.
        await game.settings.set("azeroth-rpg", REST_CLOCK_SETTING, false);
        await game.settings.set("azeroth-rpg", REST_WINDOW_SETTING, {});
        const actor = await makeCharacter({ name: "ZZ Rider Two Slots", classes: [["Warrior", 9]], abilities: { con: 14 } });

        // 1. Both at one rest: the Stew's two carriers hold the food slot, the Mead's Boon the drink slot.
        const stew = await give(actor, "Frostmane Marrow Stew");
        const mead = await give(actor, "Frostwolf Honey Mead");
        assert.ok(await actor.shortRest({ food: stew, drink: mead }), "the rest on the Stew and the Mead was refused");
        const ward = await until(() => riderCarrier(actor, "ward"), "the Stew's Ward");
        const cold = await until(() => riderCarrier(actor, "cold"), "the Stew's cold carrier");
        const boon = await until(() => riderCarrier(actor, "boon"), "the Mead's Boon");
        assert.deepEqual([slotOf(ward), slotOf(cold), slotOf(boon)], ["food", "food", "drink"]);
        assert.equal(actor.system.ward?.frost ?? 0, 1, "the food rider's Ward is not in force beside the drink's Boon");

        // 2. A special food eaten after: it lays its benefit and touches neither rider.
        foundry.applications.api.DialogV2.confirm = async () => true;
        const tuber = await give(actor, "Runn Tum Tuber Surprise");
        await game.system.azeroth.workflows.useGear({ actor, item: tuber });
        const special = await until(() => specialFood(actor), "the special-food benefit");
        foundry.applications.api.DialogV2.confirm = confirmWas;
        for (const e of [ward, cold, boon]) assert.ok(actor.effects.get(e.id), `the special food ended the ${slotOf(e)} rider ${e.name}`);

        // 3. A second Epic drink, alone: it replaces the drink rider and nothing else.
        await game.settings.set("azeroth-rpg", REST_WINDOW_SETTING, {});
        const mead2 = await give(actor, "Frostwolf Honey Mead");
        assert.ok(await actor.shortRest({ drink: mead2 }), "the rest on the second Mead was refused");
        await until(() => !actor.effects.get(boon.id), "the first Mead's Boon replaced");
        const boon2 = await until(() => riderCarrier(actor, "boon"), "the second Mead's Boon");
        assert.notEqual(boon2.id, boon.id);
        assert.ok(actor.effects.get(ward.id) && actor.effects.get(cold.id), "a drink replaced the food rider");
        assert.ok(actor.effects.get(special.id), "a drink rider ended the special-food benefit");
        assert.match(lastCard().text, /replaces the drink rider/, "the card does not say which slot was replaced");

        // 4. A second Epic food: it replaces the food rider and leaves the drink's.
        await game.settings.set("azeroth-rpg", REST_WINDOW_SETTING, {});
        const haunch = await give(actor, "Hearthfire Haunch");
        assert.ok(await actor.shortRest({ food: haunch }), "the rest on the Haunch was refused");
        await until(() => !actor.effects.get(ward.id) && !actor.effects.get(cold.id), "the Stew's carriers replaced");
        const temp = await until(() => riderCarrier(actor, "tempHealth"), "the Haunch's carrier");
        assert.equal(slotOf(temp), "food");
        assert.ok(actor.effects.get(boon2.id), "a food replaced the drink rider");
        assert.deepEqual(riders(actor).map(slotOf).sort(), ["drink", "food"], "the slots do not hold one rider each");
        assert.match(lastCard().text, /replaces the food rider/, "the card does not say which slot was replaced");
      } finally {
        foundry.applications.api.DialogV2.confirm = confirmWas;
        await game.settings.set("azeroth-rpg", REST_WINDOW_SETTING, {});
        await game.settings.set("azeroth-rpg", REST_CLOCK_SETTING, clockWas);
      }
    });

    it("ELDERSPRING WATER: the chooser's school takes +1 Spellpower on the prepared actor (D-2551)", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ Rider Elderspring", classes: [["Mage", 5]], abilities: { con: 12 } });
      const fireWas = actor.system.spellpower?.fire ?? 0;
      const frostWas = actor.system.spellpower?.frost ?? 0;
      const drink = await give(actor, "Elderspring Water");
      const resting = actor.shortRest({ drink });
      await answerChooser(drink.id, "Fire");
      assert.ok(await resting, "the rest on the Water was refused");
      await until(() => (actor.system.spellpower?.fire ?? 0) === fireWas + 1, "+1 Fire Spellpower");
      assert.equal(actor.system.spellpower?.frost ?? 0, frostWas, "a school not chosen took Spellpower");
      const carrier = riderCarrier(actor, "spellpower");
      assert.equal(carrier?.flags["azeroth-rpg"][RIDER_FLAG].school, "fire");
      assert.match(lastCard().text, /Elderspring Water: \+1 Spellpower \(Fire\) for 1 h/, "the card does not say what the rider did");
    });

    it("ELDERSPRING WATER: a dismissed chooser refuses the drink, and it is still in the pack (D-2551)", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ Rider Elderspring Dismiss", classes: [["Mage", 5]], abilities: { con: 12 } });
      const drink = await give(actor, "Elderspring Water");
      const held = drink.system.quantity;
      const cards = game.messages.size;
      const { result, warned } = await warningsDuring(async () => {
        const resting = actor.shortRest({ drink });
        const app = await chooserFor(drink.id);
        await app.close();
        return resting;
      });
      assert.isNull(result, "a rest was taken with no school chosen");
      assert.ok(warned.some(w => w.includes("No school was chosen")), `no refusal in words: ${warned.join(" | ")}`);
      assert.equal(actor.items.get(drink.id)?.system.quantity, held, "the drink was spent");
      assert.isNull(riderCarrier(actor, "spellpower"), "a rider was laid");
      assert.equal(game.messages.size, cards, "a rest card was posted");
      assert.isNotOk(actor.getFlag("azeroth-rpg", "shortRests"), "the rest was counted");
    });

    it("a shared Feast feeds each participant at the Feast's own quality (D-2178)", async function () {
      this.timeout(120000);
      const { sharedFeastQueryHandler } = await import("../effects/shared-feast.mjs");
      // Tier 1, Constitution +2 at a Rare Feast's x1.5 (3), then the tier again: 5 from 1, to 6.
      const payer = await makeCharacter({ name: "ZZ Rest Feast Payer", classes: [["Warrior", 1]], abilities: { con: 14 } });
      const guest = await makeCharacter({ name: "ZZ Rest Feast Guest", classes: [["Warrior", 1]], abilities: { con: 14 } });
      const feast = await give(payer, "Feast, for six");
      await feast.update({ "system.rarity": "rare" });
      for (const who of [payer, guest]) await who.update({ "system.health.value": 1 });
      const created = await sharedFeastQueryHandler({ operation: "create", actorUuid: payer.uuid, itemId: feast.id, participants: [payer.uuid, guest.uuid] }, { user: game.user });
      assert.isTrue(created.ok, "the shared Feast was not opened");
      const session = payer.getFlag("azeroth-rpg", "sharedFeastSession");
      assert.equal(session.rarity, "rare", "the session does not record the Feast's rarity");
      // Each claim asks the GM to confirm; answer yes as the GM would.
      const yes = Hooks.on("renderDialogV2", dialog => { dialog.element?.querySelector('button[data-action="yes"]')?.click(); });
      try {
        for (const who of [payer, guest]) {
          assert.ok(await who.shortRest({ feast: { payerUuid: payer.uuid, sessionId: session.id } }), `${who.name}'s Feast rest was refused`);
          assert.equal(who.system.health.value, 6, `${who.name} was not fed at the Rare Feast's quality`);
          assert.match(lastCard().text, /Constitution ×1\.5\s*\+3/, `${who.name}'s card does not say the Feast's quality`);
        }
      } finally {
        Hooks.off("renderDialogV2", yes);
      }
    });

    it("eats a dish that is food and drink once, named in both rows, and never preselects it twice (the final review's M1)", async function () {
      this.timeout(120000);
      // Smoked Sagefish counts as food and as drink for a Short Rest (08 §12), so it is listed in
      // both selects; a caster's window preselected it in both and the door spent it twice.
      const actor = await makeCharacter({ name: "ZZ Rest Sagefish", classes: [["Mage", 3]], abilities: { con: 14 } });
      await actor.update({ "system.health.value": 1 });
      await emptyPool(actor, "mana");
      const fish = await give(actor, "Smoked Sagefish");
      assert.equal(fish.system.provision, "foodAndDrink", "the pack's Smoked Sagefish is not food and drink");

      const { sheet, app } = await openRestWindow(actor, assert);
      try {
        const parts = windowParts(app);
        assert.equal(parts.food.value, fish.id, "the Eat row did not open on the dish");
        assert.equal(parts.drink.value, "", "the dish preselected as the food was preselected as the drink too");
        assert.include(app.element.querySelector("[data-rest-both]")?.textContent ?? "", fish.name, "the window does not say the dish is the drink too");
      } finally {
        await app.close();
        await sheet.close();
      }

      // Named in both rows at a quantity of 1: one delete, and the rest lands whole.
      assert.ok(await actor.shortRest({ food: fish, drink: fish }), "a rest on one dish named twice was refused or threw");
      assert.isNull(actor.items.get(fish.id) ?? null, "the dish survived the rest it fed");
      assert.isAbove(actor.system.health.value, 1, "the dish fed no Health");
      assert.isAbove(poolNamed(actor, "mana").value, 0, "the dish was not the drink");

      // At a quantity of 2, one is eaten for both.
      const two = await give(actor, "Smoked Sagefish");
      await two.update({ "system.quantity": 2 });
      assert.ok(await actor.shortRest({ food: two, drink: two }));
      assert.equal(actor.items.get(two.id)?.system.quantity, 1, "a dish named in both rows was spent twice");
    });

    /* ---- one item, one rest ---------------------------------------------- */

    it("marks one off a stack, deletes the last, and eats what is kept in a backpack", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ Rest Stack", classes: [["Warrior", 3]], abilities: { con: 14 } });
      const rations = await give(actor, "Rations, one day");
      await rations.update({ "system.quantity": 2 });

      await actor.update({ "system.health.value": 1 });
      assert.ok(await actor.shortRest({ food: rations }));
      assert.equal(actor.items.get(rations.id)?.system.quantity, 1, "two days of rations did not fall to one");

      await actor.update({ "system.health.value": 1 });
      assert.ok(await actor.shortRest({ food: rations }));
      assert.isNull(actor.items.get(rations.id) ?? null, "the last ration was not eaten");

      // WHAT IS IN A CONTAINER IS STILL CARRIED (D-671): Foundry has no item
      // inside an item, so a meal in a pack is an owned item naming its pack.
      // **THE PACK GOES ON FIRST** (08 §11, D-736): a bag off the bar holds
      // nothing, and a move into one is refused in words.
      const pack = await give(actor, "Backpack");
      await pack.update({ "system.equipped": true });
      await until(() => actor.items.get(pack.id)?.system.equipped === true, "the pack to go on");
      const stowed = await give(actor, "Bread and cheese");
      await stowed.update({ "system.container": pack.id });
      await until(() => actor.items.get(stowed.id)?.system.container === pack.id, "the meal to go in the pack");
      assert.ok(provisionOptions(actor.items).food.some(r => r.itemId === stowed.id), "a meal in a pack is not offered");

      await actor.update({ "system.health.value": 1 });
      assert.ok(await actor.shortRest({ food: stowed }));
      assert.isNull(actor.items.get(stowed.id) ?? null, "the meal in the pack was not spent");
      assert.ok(actor.items.get(pack.id), "the pack went with the meal inside it");
    });

    /* ---- the window ------------------------------------------------------ */

    it("opens a window with nothing to pick, greyed and saying why, and measures clean", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ Rest Window Empty", classes: [["Warrior", 3]] });
      const { sheet, app } = await openRestWindow(actor, assert);
      try {
        const parts = windowParts(app);
        assert.deepEqual([...parts.food.options].map(o => o.value), [""], "the Eat row offers something");
        assert.deepEqual([...parts.drink.options].map(o => o.value), [""], "the Drink row offers something");
        assert.isTrue(parts.button.disabled, "the Rest button is live with nothing to eat or drink");
        assert.include(parts.reason.textContent, actor.name, "the window does not say why it cannot be pressed");
        // THE WHOLE WINDOW, not the content alone: the greyed footer button
        // took core's dark disabled ground on our parchment and came out as
        // the most emphatic thing in the window - the opposite of what it says
        // - and a measurement of the body could never see it (D-611, D-733).
        const findings = checkText(app.element, { ignore: [CORE_FOOTER_BUTTON] });
        assert.deepEqual(findings, [], `the refused window: ${findings.map(f => f.detail).join(" | ")}`);
      } finally {
        await app.close();
        await sheet.close();
      }
    });

    it("opens on what is carried: both rows for a Mage, the drink left alone for a Warrior who holds no Mana", async function () {
      this.timeout(120000);
      const mage = await makeCharacter({ name: "ZZ Rest Window Mage", classes: [["Mage", 3]], abilities: { con: 14 } });
      await mage.update({ "system.health.value": 1 });
      await emptyPool(mage, "mana");
      const mageBread = await give(mage, "Bread and cheese");
      const mageAle = await give(mage, "Ale, a pint");
      const first = await openRestWindow(mage, assert);
      try {
        const parts = windowParts(first.app);
        assert.equal(parts.food.value, mageBread.id, "the Eat row did not open on the meal carried");
        assert.equal(parts.drink.value, mageAle.id, "a caster's Drink row did not open on the pint carried");
        assert.isFalse(parts.button.disabled, "the Rest button is greyed with both rows filled");
        assert.equal(parts.reason.textContent.trim(), "", "a window with both rows filled printed a reason");
        const findings = checkText(first.app.element, { ignore: [CORE_FOOTER_BUTTON] });
        assert.deepEqual(findings, [], `the caster's window: ${findings.map(f => f.detail).join(" | ")}`);
      } finally {
        await first.app.close();
        await first.sheet.close();
      }

      const warrior = await makeCharacter({ name: "ZZ Rest Window Warrior", classes: [["Warrior", 3]], abilities: { con: 14 } });
      await warrior.update({ "system.health.value": 1 });
      const bread = await give(warrior, "Bread and cheese");
      await give(warrior, "Ale, a pint");
      const second = await openRestWindow(warrior, assert);
      try {
        const parts = windowParts(second.app);
        assert.equal(parts.food.value, bread.id, "the Eat row did not open on the meal carried");
        // A DRINK IS NOT PRESELECTED FOR A CHARACTER WITH NO MANA while there
        // is food to rest on: the default would spend the pint for nothing.
        assert.equal(parts.drink.value, "", "a Warrior's window spent a pint on a pool it has not got");
        assert.lengthOf([...parts.drink.options], 2, "the pint is not offered at all");
        assert.include(parts.body.textContent, "No Mana pool to restore", "the Drink row promises Mana to a Warrior");
        assert.isFalse(parts.button.disabled, "the Rest button is greyed with a meal picked");
      } finally {
        await second.app.close();
        await second.sheet.close();
      }
    });

    it("greys the Rest button when both rows are set to Nothing, says which, and takes it back", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ Rest Window Pick", classes: [["Mage", 3]], abilities: { con: 14 } });
      await actor.update({ "system.health.value": 1 });
      const bread = await give(actor, "Bread and cheese");
      await give(actor, "Ale, a pint");
      const { sheet, app } = await openRestWindow(actor, assert);
      try {
        let parts = windowParts(app);
        assert.isFalse(parts.button.disabled, "the Rest button opened greyed with both rows filled");

        for (const select of [parts.food, parts.drink]) {
          select.value = "";
          select.dispatchEvent(new Event("change", { bubbles: true }));
        }
        await settle();
        // RE-QUERY: a control read before a render is dead after it.
        parts = windowParts(app);
        assert.isTrue(parts.button.disabled, "Nothing in both rows left the Rest button live");
        assert.isNotEmpty(parts.reason.textContent.trim(), "a greyed button with no reason beside it");
        assert.notInclude(parts.reason.textContent, actor.name, "the reason is the empty-handed one, not the unchosen one");

        parts.food.value = bread.id;
        parts.food.dispatchEvent(new Event("change", { bubbles: true }));
        await settle();
        parts = windowParts(app);
        assert.isFalse(parts.button.disabled, "a meal picked again did not take the greying off");
        assert.equal(parts.reason.textContent.trim(), "", "the reason outlived the refusal");
      } finally {
        await app.close();
        await sheet.close();
      }
    });

    it("rests not at all when the window is dismissed", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ Rest Dismissed", classes: [["Mage", 3]], abilities: { con: 14 } });
      await actor.update({ "system.health.value": 1 });
      await emptyPool(actor, "mana");
      const bread = await give(actor, "Bread and cheese");
      const ale = await give(actor, "Ale, a pint");
      const messages = game.messages.size;
      const { sheet, app } = await openRestWindow(actor, assert);
      try {
        await app.close();
        // The close resolves the window's promise; give the door its turn.
        await new Promise(r => setTimeout(r, 300));
        assert.equal(game.messages.size, messages, "a dismissed window posted a card");
        assert.equal(actor.system.health.value, 1, "a dismissed window rested");
        assert.equal(poolNamed(actor, "mana").value, 0, "a dismissed window restored Mana");
        assert.ok(actor.items.get(bread.id), "a dismissed window ate the meal");
        assert.ok(actor.items.get(ale.id), "a dismissed window drank the pint");
        assert.isNotOk(actor.getFlag("azeroth-rpg", "shortRests"), "a dismissed window counted a rest");
      } finally {
        await sheet.close();
      }
    });

    it("opens even where the roll dialog is set to be skipped: the pick is the point", async function () {
      this.timeout(90000);
      priorSetting ??= game.settings.get("azeroth-rpg", ROLL_DIALOG_SETTING);
      await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "skip");
      const actor = await makeCharacter({ name: "ZZ Rest Skip Setting", classes: [["Mage", 3]], abilities: { con: 14 } });
      await actor.update({ "system.health.value": 1 });
      const mana = await emptyPool(actor, "mana");
      const ale = await give(actor, "Ale, a pint");
      const messages = game.messages.size;
      const { sheet, app } = await openRestWindow(actor, assert);
      try {
        const parts = windowParts(app);
        assert.isFalse(parts.button.disabled, "the window opened greyed with a pint carried");
        parts.button.click();
        await until(() => poolNamed(actor, "mana").value === Math.min(mana.max, Math.floor(mana.max / 2) + restoresOf(ale).mana), "the Mana the pint returns");
        assert.equal(actor.system.health.value, 1, "a rest on a pint alone restored Health");
        // THE CARD IS POSTED AFTER THE POOL IS WRITTEN, so waiting on the pool
        // and then reading the newest message reads the PREVIOUS test's card
        // (CLAUDE.md §15: wait for exactly what you assert).
        await until(() => game.messages.size > messages, "the rest card");
        assert.include(lastCard().text, "Drank");
      } finally {
        await sheet.close();
        await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, priorSetting);
      }
    });

    /* ---- the creature is exempt ------------------------------------------ */

    it("a creature rests with no window and no provisions at all (14 carries no rations)", async function () {
      this.timeout(60000);
      const npc = await makeNpc("Plagued Ghoul");
      await npc.update({ "system.health.value": 1 });
      const messages = game.messages.size;

      const { result, warned } = await warningsDuring(() => npc.shortRest());
      assert.ok(result, "a creature's Short Rest was refused");
      assert.lengthOf(warned, 0, `a creature was asked for food: ${warned.join(" | ")}`);
      assert.isAbove(npc.system.health.value, 1, "the creature did not rest");
      assert.equal(game.messages.size, messages + 1, "the creature's rest posted no card");
      assert.isNull(await restDialogFor(npc, 200), "a creature's rest opened the food window");
      const card = lastCard();
      assert.notInclude(card.text, "No food", "a creature's card asked it for rations");
      assert.notInclude(card.text, "No drink", "a creature's card asked it for a drink");
    });

    /* ---- one Energy pool for two Energy classes (02 §10, D-1723) --------- */

    it("a Long Rest on a Rogue/Demon Hunter writes the one Energy pool once and keeps both entries in step", async function () {
      this.timeout(120000);
      // The lead, 2026-11-22: *"rogue - one merged pool"*. A rest writes the one row, and the mirror holds after it.
      const actor = await makeCharacter({ name: "ZZ Rest One Energy", classes: [["Rogue", 3], ["Demon Hunter", 3]], race: "Night Elf" });
      await actor._talentGrant;
      const energy = () => actor.poolSnapshot().filter(p => p.kind === "power" && p.name === "energy");
      await until(() => energy().length === 1, "one Energy pool");
      const hunter = actor.items.find(i => i.type === "class" && i.name === "Demon Hunter");
      await actor.updatePool({ itemId: hunter.id, kind: "power", value: 2 });
      await until(() => energy()[0].value === 2, "the pool at 2");
      await actor.update({ "system.health.value": 1 });
      const { result, warned } = await warningsDuring(() => actor.longRest());
      assert.ok(result, `the Long Rest was refused: ${warned.join(" | ")}`);
      assert.equal(energy().length, 1, "the rest split the pool");
      const values = actor.system.classes.map(c => c.power?.value);
      assert.equal(new Set(values).size, 1, `the two entries no longer agree: ${values.join(", ")}`);
      assert.equal(values[0], energy()[0].value, "the stored value is the pool's");
    });

    /* ---- the world migration (CLAUDE.md §10) ----------------------------- */

    it("restamps an old container price and a store's bulk against the pack copy, leaves a GM's price, and runs once (0.18.3)", async function () {
      this.timeout(600000);
      const { migrate, OLD_COSTS } = await import("/systems/azeroth-rpg/module/migrations/0.18.3-bags-and-provisions.mjs");
      const actor = await makeCharacter({ name: "ZZ Migration 0.18.3", classes: [["Warrior", 1]], abilities: { str: 16 } });
      const sack = await give(actor, "Sack");
      const pack = sack.system.cost;
      assert.notEqual(pack, OLD_COSTS.sack, "the pack's Sack still holds the old price");
      // A world from before: the Sack at the old 2c, a second Sack a GM priced, a Strongbox unmarked.
      await sack.update({ "system.cost": OLD_COSTS.sack });
      const priced = await give(actor, "Sack");
      await priced.update({ "system.cost": 7 });
      const box = await give(actor, "Strongbox");
      await box.update({ "system.capacity.bulk": false });
      await until(() => sack.system.cost === OLD_COSTS.sack && box.system.capacity.bulk === false, "the stale copies");

      const touched = await migrate(() => {});
      assert.notOk(touched?.deferred, `the migration deferred: ${touched?.reason ?? ""}`);
      assert.isAbove(touched, 0, "the migration touched nothing at all");
      await until(() => actor.items.get(sack.id)?.system.cost === pack, "the pack's price reaching the old Sack");
      await until(() => actor.items.get(box.id)?.system.capacity.bulk === true, "the store's mark reaching the Strongbox");
      assert.equal(actor.items.get(priced.id).system.cost, 7, "the migration overwrote a price a GM set");
      assert.equal(await migrate(() => {}), 0, "a second run of the migration touched a document");
    });

    it("stamps a world's food and drink once, leaves a hand-made meal alone, and a second run touches nothing (0.12.9)", async function () {
      this.timeout(600000);
      const { migrate } = await import("/systems/azeroth-rpg/module/migrations/0.12.9-provisions.mjs");
      const actor = await makeCharacter({ name: "ZZ Migration 0.12.9", classes: [["Warrior", 1]] });

      // A world made before the field existed: the pack's own bread carrying
      // the schema's null, which is no food at all at a rest.
      const bread = await give(actor, "Bread and cheese");
      await bread.update({ "system.provision": null });
      await until(() => (bread.system.provision ?? null) === null, "the stale bread");
      // And a GM's own stew, which no row in 08 describes: it stays null and
      // the select on its item sheet is the door for it (D-689 on guessing).
      const [stew] = await actor.createEmbeddedDocuments("Item", [{ name: "ZZ Stew", type: "gear" }], { ...KNOWN });
      assert.isNull(stew.system.provision ?? null, "a hand-made meal came out of the schema stamped");

      const touched = await migrate(() => {});
      assert.isAbove(touched, 0, "the migration touched nothing at all");
      await until(() => actor.items.get(bread.id)?.system.provision === "food", "the pack's answer reaching the stale bread");
      assert.isNull(actor.items.get(stew.id).system.provision ?? null, "the migration guessed at a hand-made meal");

      assert.equal(await migrate(() => {}), 0, "a second run of the migration touched a document");
    });
  });
}
