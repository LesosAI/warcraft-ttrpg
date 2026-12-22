/**
 * The loot generator (D-666): a find rolled by scenario and tier, offered
 * row by row, and created into "Generated Items" — re-forgeable, because
 * the payload is the Forge's own shape.
 *
 * The draw is injected, so every test here pins it: `stepping()` hands the
 * window a sequence and the rows come out the same every run.
 */

import { cleanup, made, openSheet, settle } from "./fixtures.mjs";
import { checkText } from "./geometry.mjs";
import { AZEROTH } from "../config.mjs";
import { poolsFrom, rollRow, sectionNumber } from "../rules/loot.mjs";
import { copperFrom } from "../helpers/coins.mjs";
import { OLD_CONSUMABLES, NEW_PROVISIONS } from "../migrations/0.19.5-consumable-quality.mjs";

/** A draw from a seed (mulberry32), so a sweep over seeds is the same every run. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The loot pools out of the REAL packs, projected exactly as the generator's own `#load` projects
 * them (`applications/loot-generator.mjs`: an index per pack, `{uuid, name, img, type, flags, ...system}`),
 * plus the gear's identifier so a census can find an item by it. The affixes are left out: the
 * named shelves this reads never consult them.
 */
async function realPools() {
  const BOSS_FIELDS = ["system.provenance", "flags.azeroth-rpg.classic.boss"];
  const index = async (id, fields) => {
    const pack = game.packs.get(id);
    const entries = await pack.getIndex({ fields });
    return entries.map(e => ({
      uuid: `Compendium.${id}.${pack.documentName}.${e._id}`,
      name: e.name, img: e.img, type: e.type, flags: e.flags ?? null, ...(e.system ?? {})
    }));
  };
  const [weapons, armor, gear] = await Promise.all([
    index("azeroth-rpg.weapons", ["system.identifier", "system.cost", "system.rarity", "system.rating", "system.range", "system.traits", "system.quantity", "system.fits", "system.budget", "system.source", ...BOSS_FIELDS]),
    index("azeroth-rpg.armor", ["system.cost", "system.rarity", "system.category", "system.shield", "system.apBonus", "system.traits", "system.budget", "system.source", ...BOSS_FIELDS]),
    index("azeroth-rpg.gear", ["system.identifier", "system.cost", "system.rarity", "system.quantity", "system.traits", "system.budget", "system.source", "system.use", "system.provision", ...BOSS_FIELDS])
  ]);
  return { pools: poolsFrom({ weapons, armor, gear, affixes: [] }), gear };
}

const change = el => el.dispatchEvent(new Event("change", { bubbles: true }));

/** A draw that walks a fixed sequence, so a row is the same every run. */
function stepping(values = [0.5]) {
  let i = 0;
  return () => values[i++ % values.length];
}

/** Every item the tool made, so the batch can take them back out. */
function keep(result) {
  for (const item of result.items ?? []) made.push(item);
  return result;
}

/**
 * What the LIST holds against what the STATE holds, once the render has
 * stopped moving. The wait is on exactly the number the caller then asserts
 * (CLAUDE.md §15: an `until` that waits on one field and asserts another is a
 * race), and it returns both sides rather than throwing, so a mismatch fails
 * as an assertion with its numbers instead of as a timeout.
 */
async function drawnRows(generator, ms = 4000) {
  const deadline = Date.now() + ms;
  for (;;) {
    const want = generator.state.rows.length;
    const drawn = generator.element.querySelectorAll("li[data-index]").length;
    if (drawn === want || Date.now() > deadline) return { want, drawn };
    await settle();
  }
}

export function lootBatch(context) {
  const { describe, it, assert, after } = context;

  describe("The loot generator (D-666)", function () {
    after(async function () {
      this.timeout(90000);
      for (const app of [...foundry.applications.instances.values()]) {
        if (app.id?.startsWith("azeroth-loot")) await app.close().catch(() => {});
      }
      await cleanup();
      const folder = game.folders.find(f => f.type === "Item" && f.name === game.i18n.localize("AZEROTH.Loot.Folder"));
      if (folder) await folder.delete().catch(() => {});
    });

    const generatorOf = (values = [0.5, 0.2, 0.8, 0.35, 0.65, 0.05, 0.95, 0.45]) =>
      new (game.system.azeroth.loot)({ random: stepping(values) });
    const folderNamed = () => game.folders.find(f => f.type === "Item" && f.name === game.i18n.localize("AZEROTH.Loot.Folder"));

    it("rolls a dungeon at tier 2 and creates every accepted find in Generated Items, with the purse reported and never made", async function () {
      this.timeout(60000);
      const generator = generatorOf();
      const before = game.items.size;
      const result = keep(await generator.apply({ scenario: "dungeon", tier: 2 }));
      assert.isTrue(result.ok, JSON.stringify(result.reasons));
      assert.isAbove(result.items.length, 0, "nothing was created");
      assert.equal(game.items.size, before + result.items.length);
      const folder = folderNamed();
      assert.ok(folder, "the Generated Items folder was not made");
      for (const item of result.items) {
        assert.equal(item.folder?.id, folder.id, `${item.name} is not in the folder`);
        const stamp = item.getFlag("azeroth-rpg", "loot");
        assert.ok(stamp, `${item.name} carries no loot flag`);
        assert.equal(stamp.scenario, "dungeon");
        assert.equal(stamp.tier, 2);
        assert.notEqual(item.system.rarity, "legendary", "a Legendary was rolled");
      }
      // 13 §8's purse is a line, never a document.
      assert.equal(result.coin.copper, result.coin.days * 12);
      assert.isString(result.coin.text);
      assert.isEmpty(result.items.filter(i => /purse|coin/i.test(i.name)), "the coin was made as an item");
      assert.equal(game.settings.get("azeroth-rpg", "lootFolder"), folder.id, "the folder was not remembered");

      // Every find keeps the catalogue's own words, and its sheet PRINTS them
      // (the lead, 2026-09-06: a generated item's description read blank).
      const shown = result.items[0];
      const packId = { weapon: "azeroth-rpg.weapons", armor: "azeroth-rpg.armor", gear: "azeroth-rpg.gear" }[shown.type];
      const baseName = shown.getFlag("azeroth-rpg", "generated")?.base?.name ?? shown.name;
      const source = (await game.packs.get(packId).getDocuments()).find(d => d.name === baseName);
      assert.ok(source, `${baseName} is not in the ${shown.type} pack`);
      assert.equal(shown.system.description, source.system.description, "the find lost the catalogue's words");
      const itemSheet = await openSheet(shown);
      try {
        const prose = itemSheet.element.querySelector(".azeroth-item__description .azeroth-item__prose");
        assert.ok(prose, "no description section on a find's sheet");
        const words = source.system.description.replace(/<[^>]+>/g, "").trim().slice(0, 20);
        assert.include(prose.textContent, words, "the find's sheet prints no description");
      } finally {
        await itemSheet.close();
      }

      // The second run reuses the folder rather than making a second one.
      const second = keep(await generatorOf().apply({ scenario: "wilderness", tier: 1 }));
      assert.isTrue(second.ok, JSON.stringify(second.reasons));
      assert.lengthOf(game.folders.filter(f => f.type === "Item" && f.name === game.i18n.localize("AZEROTH.Loot.Folder")), 1);
    });

    it("a Rare find opens in the Forge and re-forges from the base it was made of, without compounding its price", async function () {
      this.timeout(60000);
      const generator = generatorOf();
      const result = keep(await generator.apply({
        scenario: "dungeon", tier: 3,
        table: { weights: { common: 0, uncommon: 0, rare: 1, epic: 0 }, named: 0, count: [1, 1] }
      }));
      assert.isTrue(result.ok, JSON.stringify(result.reasons));
      const item = result.items[0];
      assert.equal(item.system.rarity, "rare");
      const generated = item.getFlag("azeroth-rpg", "generated");
      assert.ok(generated?.base?.system, "the base was not stashed whole");
      assert.equal(generated.rarity, "rare");
      assert.ok(generated.suffix, "a Rare carries a suffix (08 §4)");
      // 08 §4's multiplier, where the catalogue states a price at all: an
      // Augment is issued rather than sold and carries none.
      const basePrice = generated.base.system.cost;
      if (basePrice === null) assert.isNull(item.system.cost, "a base with no price forged one");
      else assert.equal(item.system.cost, basePrice * 25, "a Rare is the base at twenty-five times (08 §4)");

      const { AzerothForge } = await import("../applications/forge.mjs");
      assert.isTrue(AzerothForge.forgeable(item), "the find cannot be forged");
      const forge = new AzerothForge({ item });
      const plan = await forge.apply({ rarity: "uncommon", prefixes: [], suffix: generated.suffix, greater: [] });
      assert.isTrue(plan.ok, JSON.stringify(plan.reasons));
      assert.equal(item.system.rarity, "uncommon");
      if (basePrice !== null) assert.equal(item.system.cost, basePrice * 5, "the price compounded on the second forging");
      await forge.close();
    });

    it("a named Epic is 08 §20's own document, copied whole; an unnamed one sends the GM to the Forge", async function () {
      this.timeout(60000);
      const named = keep(await generatorOf().apply({
        scenario: "boss", tier: 4,
        table: { weights: { common: 0, uncommon: 0, rare: 0, epic: 1 }, named: 1, count: [1, 1] }
      }));
      assert.isTrue(named.ok, JSON.stringify(named.reasons));
      const epic = named.items[0];
      assert.equal(epic.system.rarity, "epic");
      assert.isNull(epic.getFlag("azeroth-rpg", "generated") ?? null, "a named thing was forged rather than copied");
      const packId = { weapon: "azeroth-rpg.weapons", armor: "azeroth-rpg.armor", gear: "azeroth-rpg.gear" }[epic.type];
      const source = (await game.packs.get(packId).getIndex()).find(e => e.name === epic.name);
      assert.ok(source, `${epic.name} is not in the ${epic.type} pack`);
      assert.notEqual(epic.id, source._id, "the copy kept the pack document's id");
      // COPIED WHOLE, its Signature with it. Not every named Epic carries one: 08 section 20's flasks and
      // the Invulnerability Potion are Epic consumables with no Signature (D-1919, D-1992), and the full
      // smoke of 0.17.0 drew one (the professions catalogue added three), which read as "a named Epic
      // lost its Signature". The copy is held to its own pack document instead.
      const whole = await game.packs.get(packId).getDocument(source._id);
      assert.equal(epic.system.signature ?? "", whole.system.signature ?? "", "the named Epic's Signature is not its pack document's (08 §20)");

      const unnamed = keep(await generatorOf().apply({
        scenario: "boss", tier: 4,
        table: { weights: { common: 0, uncommon: 0, rare: 0, epic: 1 }, named: 0, count: [1, 1] }
      }));
      assert.isTrue(unnamed.ok, JSON.stringify(unnamed.reasons));
      const forgeMe = unnamed.items[0];
      assert.equal(forgeMe.system.rarity, "epic");
      assert.isAtLeast(forgeMe.system.budget, 4);
      assert.isAtMost(forgeMe.system.budget, 5);
      assert.ok(forgeMe.getFlag("azeroth-rpg", "generated")?.base?.system, "an unnamed Epic keeps no base");
      assert.include(unnamed.notes.map(n => n.code), "unnamedEpic", "no note sends the GM to the Forge");
    });

    it("keeps a locked row through a re-roll, re-rolls one row alone, and leaves an unticked find uncreated", async function () {
      this.timeout(60000);
      const generator = generatorOf();
      await generator.render({ force: true });
      await settle();
      await generator.setState({ scenario: "dungeon", tier: 2, table: { count: [3, 3] } });
      generator.element.querySelector('[data-action="lootRoll"]').click();
      await settle();
      const names = () => generator.state.rows.map(r => r.base.uuid);
      const first = names();
      assert.lengthOf(first, 3);

      // EVERY ROLLED ROW DRAWS, and nothing had asserted it. A screenshot of
      // the window read as though three of four rows had been lost
      // (2026-09-11); measured, the state held 4, the DOM held 4, and
      // `.azeroth-generator-pane` is `overflow-y: auto` at 533px over 985px of
      // content - the rest is SCROLLED, not missing. This is the assertion
      // that says so, so the question cannot be re-opened off an image.
      const drawn = await drawnRows(generator);
      assert.equal(drawn.drawn, drawn.want, "the list drew fewer rows than the state holds");
      assert.equal(drawn.want, 3);
      const pane = generator.element.querySelector(".azeroth-generator-pane");
      assert.isAtLeast(pane.scrollHeight, pane.clientHeight, "the pane is not the scroll container");

      // Keep row 1, roll again: it stays where it was and nothing repeats it.
      generator.element.querySelectorAll('[data-action="lootLockRow"]')[1].click();
      await settle();
      assert.isTrue(generator.state.rows[1].locked);
      generator.element.querySelector('[data-action="lootRoll"]').click();
      await settle();
      assert.equal(generator.state.rows[1].base.uuid, first[1], "the kept row moved");

      // One row again: the others do not move.
      const before = names();
      generator.element.querySelectorAll('[data-action="lootRerollRow"]')[0].click();
      await settle();
      const after = names();
      assert.equal(after[1], before[1], "another row moved with the re-roll");
      assert.equal(after[2], before[2], "another row moved with the re-roll");

      // Untick the first: it is not created.
      const box = generator.element.querySelector('input[name="accept-0"]');
      box.checked = false;
      change(box);
      await settle();
      assert.isFalse(generator.state.rows[0].accepted);
      const result = keep(await generator.apply());
      assert.isTrue(result.ok, JSON.stringify(result.reasons));
      assert.lengthOf(result.items, 2, "the unticked find was created");
    });

    it("refuses a find with nothing taken, and creates nothing", async function () {
      this.timeout(60000);
      const generator = generatorOf();
      await generator.render({ force: true });
      await settle();
      await generator.setState({ scenario: "site", tier: 1 });
      generator.element.querySelector('[data-action="lootRoll"]').click();
      await settle();
      for (const box of generator.element.querySelectorAll('input[name^="accept-"]')) {
        box.checked = false;
        change(box);
      }
      await settle();
      const before = game.items.size;
      const result = await generator.apply();
      assert.isFalse(result.ok);
      assert.deepEqual(result.reasons.map(r => r.code), ["noRows"]);
      assert.equal(game.items.size, before, "something was created on a refusal");
      const summary = generator.element.querySelector(".azeroth-forge-reasons")?.textContent ?? "";
      assert.include(summary, game.i18n.localize("AZEROTH.Loot.Reason.noRows"));
      await generator.close();
    });

    it("the Dungeon select carries 14 §14's index, grouped by band, and a pick names the tier", async function () {
      this.timeout(60000);
      const generator = generatorOf();
      await generator.render({ force: true });
      await settle();
      const select = generator.element.querySelector('select[name="dungeon"]');
      assert.ok(select, "no Dungeon select on the Dungeon scenario");
      // One option a dungeon, never one a Boss: 60 dungeons and the blank since the 2026-11
      // bestiary's 303 Bosses (D-1823).
      assert.lengthOf(select.querySelectorAll("option"), 61, "60 dungeons and the blank");
      assert.isAbove(select.querySelectorAll("optgroup").length, 1, "the list is not grouped by band");
      const monastery = [...select.options].find(o => o.textContent.trim() === "The Scarlet Monastery, the cathedral");
      assert.ok(monastery, "the Scarlet Monastery is not listed");
      select.value = monastery.value;
      change(select);
      await settle();
      assert.equal(generator.state.tier, 2, "the pick did not name the tier");
      assert.equal(generator.element.querySelector('select[name="tier"]').value, "2");
      // The option and the line say the DUNGEON, never its one Boss (D-703):
      // the loot is the whole dungeon's and the label used to say otherwise.
      assert.equal(monastery.textContent.trim(), "The Scarlet Monastery, the cathedral", "the option still names the Boss");
      assert.notInclude(generator.element.textContent, "High Inquisitor Whitemane",
        "the Dungeon line still names the Boss as though the loot were his");
      assert.include(generator.element.textContent,
        game.i18n.format("AZEROTH.Loot.DungeonLine", { dungeon: "The Scarlet Monastery, the cathedral", band: "5–10", tier: 2 }),
        "the Dungeon line does not name the place, its band and its tier");

      // A row's own kind select redraws that row alone.
      generator.element.querySelector('[data-action="lootRoll"]').click();
      await settle();
      const kindSelect = generator.element.querySelector('select[name="row-kind-0"]');
      const want = kindSelect.value === "combat" ? "noncombat" : "combat";
      kindSelect.value = want;
      change(kindSelect);
      await settle();
      assert.equal(generator.state.rows[0].kind, want, "the row did not take the kind it was given");
      await generator.close();
    });

    it("a Boss names a dungeon too, and a named find drawn there is that dungeon's (D-702)", async function () {
      this.timeout(60000);
      // A draw pinned at 0.99 always takes the LAST row of the named pool, and
      // the pool is the book's own followed by this place's Classic finds - so
      // every row here is a find from the dungeon named, by construction. That
      // is what makes the assertion about the zone a real one rather than a
      // hope about which seed came up.
      const generator = generatorOf([0.99]);
      await generator.render({ force: true });
      await settle();

      // L2: a Boss stands in a dungeon (D-528), so the select is offered there.
      await generator.setState({ scenario: "boss", tier: 4 });
      const select = generator.element.querySelector('select[name="dungeon"]');
      assert.ok(select, "a Boss scenario offers no Dungeon select");
      const option = [...select.options].find(o => o.textContent.includes("Naxxramas"));
      assert.ok(option, "Naxxramas is not listed");
      select.value = option.value;
      change(select);
      await settle();
      assert.equal(generator.state.dungeon?.dungeon, "Naxxramas", "the pick did not name the dungeon");

      // The window says what the place holds, rather than drawing in silence.
      assert.include(generator.element.textContent,
        game.i18n.format("AZEROTH.Loot.FoundHere", { n: 436, dungeon: "Naxxramas" }),
        "the window does not say what the dungeon holds");

      const result = keep(await generator.apply({
        scenario: "dungeon", tier: 4,
        table: { weights: { common: 0, uncommon: 0, rare: 0, epic: 1 }, named: 1, combat: 1, count: [3, 3] }
      }));
      assert.isTrue(result.ok, JSON.stringify(result.reasons));
      assert.lengthOf(result.items, 3);
      for (const item of result.items) {
        assert.equal(item.system.source.document, "Classic", `${item.name} is not a Classic find`);
        assert.equal(item.system.source.section, "Classic · Naxxramas", `${item.name} came from somewhere else`);
        assert.equal(item.system.rarity, "epic");
        assert.equal(item.getFlag("azeroth-rpg", "loot")?.dungeon, "Naxxramas");
      }

      // And a dungeon 14 §14 names that the record never dropped anything in
      // says so, rather than leaving the GM wondering.
      const bare = generatorOf([0.99]);
      await bare.render({ force: true });
      await settle();
      const other = bare.element.querySelector('select[name="dungeon"]');
      const kara = [...other.options].find(o => o.textContent.includes("Karazhan"));
      assert.ok(kara, "Karazhan is not listed");
      other.value = kara.value;
      change(other);
      await settle();
      assert.include(bare.element.textContent,
        game.i18n.format("AZEROTH.Loot.FoundNone", { dungeon: "Karazhan" }),
        "a dungeon with no Classic loot says nothing about it");
      await bare.close();
    });

    it("a Boss scenario names ONE boss, and the rows created are that boss's (D-703)", async function () {
      this.timeout(60000);
      // Pinned at 0.99 the draw always takes the LAST row of the named pool,
      // and the pool is the book's own followed by this place's finds - so
      // every row is a find of whatever place is named, by construction.
      const generator = generatorOf([0.99]);
      await generator.render({ force: true });
      await settle();

      // A dungeon scenario names no boss: no second select at all.
      await generator.setState({ scenario: "dungeon", tier: 4 });
      assert.isNull(generator.element.querySelector('select[name="boss"]'),
        "a Dungeon scenario offers a Boss select");

      await generator.setState({ scenario: "boss", tier: 4 });
      const select = generator.element.querySelector('select[name="dungeon"]');
      const option = [...select.options].find(o => o.textContent.trim() === "Naxxramas");
      assert.ok(option, "Naxxramas is not listed by its own name");
      select.value = option.value;
      change(select);
      await settle();

      const bossSelect = generator.element.querySelector('select[name="boss"]');
      assert.ok(bossSelect, "a Boss scenario with a dungeon offers no Boss select");
      assert.isUndefined(bossSelect.dataset.action, "the Boss select carries a data-action");
      assert.equal(bossSelect.dataset.loot, "boss", "the Boss select carries no data-loot hook");
      assert.equal(bossSelect.options[0].textContent.trim(),
        game.i18n.format("AZEROTH.Loot.AnyBoss", { dungeon: "Naxxramas" }), "the first row is not Any boss");
      assert.lengthOf(bossSelect.options, 15, "Naxxramas' fourteen bosses and the Any row");
      const kt = [...bossSelect.options].find(o => o.value === "Kel'Thuzad");
      assert.ok(kt, "Kel'Thuzad is not among Naxxramas' bosses");
      assert.include(kt.textContent, "36", "the boss is offered without its drop count");

      kt.selected = true;
      bossSelect.value = "Kel'Thuzad";
      change(bossSelect);
      await settle();
      assert.equal(generator.state.boss, "Kel'Thuzad", "the pick did not name the boss");
      assert.include(generator.element.textContent,
        game.i18n.format("AZEROTH.Loot.FoundBoss", { boss: "Kel'Thuzad", n: 36, dungeon: "Naxxramas", total: 436 }),
        "the window does not say what the boss drops of the dungeon's own total");
      // The new control is measured like every other surface (D-608).
      const findings = checkText(generator.element);
      assert.deepEqual(findings, [], findings.map(f => `${f.kind} ${f.detail}`).join("; "));

      // Leaving the Boss scenario drops the boss rather than scoping a hidden
      // select (the bug `#dungeonName()` was written to prevent). Checked HERE
      // rather than at the end: `apply` closes the window, and `element` is
      // null on a closed AppV2.
      await generator.setState({ scenario: "dungeon" });
      assert.isNull(generator.state.boss, "the boss survived the scenario change");
      assert.isNull(generator.element.querySelector('select[name="boss"]'),
        "the Boss select outlived the Boss scenario");
      await generator.setState({ scenario: "boss", boss: "Kel'Thuzad" });
      assert.equal(generator.state.boss, "Kel'Thuzad", "the boss did not come back with the scenario");

      const result = keep(await generator.apply({
        scenario: "boss", tier: 4, boss: "Kel'Thuzad",
        table: { weights: { common: 0, uncommon: 0, rare: 0, epic: 1 }, named: 1, combat: 1, count: [3, 3] }
      }));
      assert.isTrue(result.ok, JSON.stringify(result.reasons));
      assert.lengthOf(result.items, 3);
      for (const item of result.items) {
        assert.equal(item.system.source.section, "Classic · Naxxramas", `${item.name} came from somewhere else`);
        assert.equal(item.getFlag("azeroth-rpg", "classic")?.boss, "Kel'Thuzad", `${item.name} is not Kel'Thuzad's`);
        assert.equal(item.getFlag("azeroth-rpg", "loot")?.boss, "Kel'Thuzad", `${item.name} does not record the boss`);
        assert.equal(item.getFlag("azeroth-rpg", "loot")?.dungeon, "Naxxramas");
      }

      // THE FOLD: Naxxramas holds no Rare at all, so a Rare draw there takes
      // the place's Epics rather than falling through to the book's twelve -
      // and the row is stamped at the rarity the thing actually is.
      const folded = keep(await generatorOf([0.99]).apply({
        scenario: "boss", tier: 4, dungeon: generator.state.dungeon, boss: "Kel'Thuzad",
        table: { weights: { common: 0, uncommon: 0, rare: 1, epic: 0 }, named: 1, combat: 1, count: [1, 1] }
      }));
      assert.isTrue(folded.ok, JSON.stringify(folded.reasons));
      assert.equal(folded.items[0].system.rarity, "epic", "the Rare draw did not fold onto the place's own shelf");
      assert.equal(folded.items[0].getFlag("azeroth-rpg", "loot")?.rarity, "epic", "the stamp disagrees with the item");
      assert.equal(folded.items[0].getFlag("azeroth-rpg", "classic")?.boss, "Kel'Thuzad");
    });

    it("Browse opens the browser in pick mode; the row's own door takes any exact physical item and still refuses an affix", async function () {
      this.timeout(60000);
      const generator = generatorOf();
      await generator.render({ force: true });
      await settle();
      await generator.setState({ scenario: "dungeon", tier: 1, table: { count: [2, 2] } });
      generator.element.querySelector('[data-action="lootRoll"]').click();
      await settle();

      generator.element.querySelectorAll('[data-action="lootBrowseRow"]')[0].click();
      await settle();
      const browser = foundry.applications.instances.get("azeroth-compendium-browser");
      assert.ok(browser, "Browse did not open the compendium browser");
      // Replacing a row is an explicit catalogue pick (D-813's loot phase), so the
      // title no longer names the row's random rarity.
      const wanted = game.i18n.localize("AZEROTH.Loot.CatalogueTitle");
      assert.equal(browser.title, wanted, "the browser did not open in pick mode for this row");
      await browser.close();

      // The refusals are at OUR door: the browser's filters cannot say *not
      // that* (D-645), so the receiver is what a test drives. An explicit pick
      // is the GM's placement and ignores the random odds, so a Legendary is
      // taken intact (08 SS20); an affix is still not a thing.
      const docs = await game.packs.get("azeroth-rpg.weapons").getDocuments();
      const legendary = docs.find(d => d.system.rarity === "legendary");
      const common = docs.find(d => d.name === "Longsword");
      const affix = (await game.packs.get("azeroth-rpg.affixes").getDocuments())[0];
      const before = generator.state.rows[0].base.uuid;
      assert.isFalse(await generator.takeItem(0, affix), "an affix was taken as a thing");
      assert.equal(generator.state.rows[0].base.uuid, before, "the row moved on a refusal");
      assert.isTrue(await generator.takeItem(0, legendary), "an explicit Legendary pick was refused");
      assert.equal(generator.state.rows[0].base.uuid, legendary.uuid);
      assert.equal(generator.state.rows[0].rarity, "legendary", "the pick lost its own rarity");
      assert.isTrue(await generator.takeItem(0, common), "a Common weapon was refused");
      assert.equal(generator.state.rows[0].base.uuid, common.uuid);
      assert.isTrue(generator.state.rows[0].locked, "a picked row is not kept");
      await generator.close();
    });

    it("the Item directory carries Roll loot once, and the window renders at the floor with every action wired", async function () {
      this.timeout(90000);
      const { addLootButton, LOOT_BUTTON_CLASS } = await import("../applications/loot-generator-button.mjs");
      const directory = document.createElement("div");
      directory.innerHTML = '<footer class="directory-footer"></footer>';
      assert.isTrue(addLootButton(directory), "no button was added for a GM");
      assert.isFalse(addLootButton(directory), "a second button was stacked");
      assert.lengthOf(directory.querySelectorAll(`.${LOOT_BUTTON_CLASS}`), 1);

      const generator = generatorOf();
      await generator.render({ force: true });
      await settle();
      const frame = generator.element.querySelector(".azeroth-generator-frame");
      assert.ok(frame, "no frame");
      let findings = checkText(generator.element);
      assert.deepEqual(findings, [], findings.map(f => `${f.kind} ${f.detail}`).join("; "));
      for (const el of frame.querySelectorAll("[data-action]")) {
        assert.isFunction(generator.options.actions?.[el.dataset.action], `${el.dataset.action} has no handler`);
      }
      // And with finds on the list, where the rarity tints and the notes are.
      generator.element.querySelector('[data-action="lootRoll"]').click();
      await settle();
      findings = checkText(generator.element);
      assert.deepEqual(findings, [], findings.map(f => `${f.kind} ${f.detail}`).join("; "));
      assert.include(generator.element.textContent, game.i18n.localize("AZEROTH.Loot.TableNote").slice(0, 24),
        "the window does not say whose odds these are");
      for (const el of frame.querySelectorAll("[data-action]")) {
        assert.isFunction(generator.options.actions?.[el.dataset.action], `${el.dataset.action} has no handler`);
      }
      await generator.close();
    });

    it("the tier's ceiling holds: a tier-1 find is never Rare or Epic, whatever the scenario", async function () {
      this.timeout(60000);
      for (const scenario of Object.keys(AZEROTH.lootScenarios)) {
        const generator = generatorOf([0.99, 0.01, 0.5, 0.75, 0.25]);
        await generator.setState({ scenario, tier: 1 });
        const rolled = generator.state;
        assert.equal(rolled.table.weights.rare, 0, `${scenario}: a tier-1 table offers Rare`);
        assert.equal(rolled.table.weights.epic, 0, `${scenario}: a tier-1 table offers Epic`);
        await generator.close();
      }
    });

    it("a Fine trade kit is found: 08 §11's named Uncommon, copied whole from the gear pack (the lead, 2026-12-17)", async function () {
      this.timeout(60000);
      // The draw is walked: the count, the rarity, the kind, the named coin
      // (0.1 is under half the dial), and the last Fine kit on the named
      // Uncommon shelf. That shelf held the seven kits alone until 0.19.5 put
      // 08 section 12's eleven Uncommon consumables and six named provisions
      // beside them (D-2547, D-2548), so the last place on it is no longer a
      // kit: the pick is aimed at the kit's own place, read off the shelf.
      const { pools } = await realPools();
      const shelf = pools.fixed.uncommon.noncombat;
      const at = shelf.map(b => b.name).findLastIndex(n => /^Fine /.test(n));
      assert.isAtLeast(at, 0, `no Fine kit on the named Uncommon shelf: ${shelf.map(b => b.name).join(", ")}`);
      const generator = new (game.system.azeroth.loot)({ random: stepping([0.5, 0.5, 0.5, 0.1, (at + 0.5) / shelf.length]) });
      const result = keep(await generator.apply({
        scenario: "dungeon", tier: 1,
        table: { weights: { common: 0, uncommon: 1, rare: 0, epic: 0 }, named: 1, combat: 0, count: [1, 1] }
      }));
      assert.isTrue(result.ok, JSON.stringify(result.reasons));
      const kit = result.items[0];
      assert.match(kit.name, /^Fine /, `drew ${kit.name}, not a Fine kit`);
      assert.equal(kit.system.rarity, "uncommon");
      assert.isNull(kit.getFlag("azeroth-rpg", "generated") ?? null, "a named Fine kit was forged rather than copied");
      assert.equal(kit.getFlag("azeroth-rpg", "loot")?.rarity, "uncommon");
      const source = (await game.packs.get("azeroth-rpg.gear").getIndex()).find(e => e.name === kit.name);
      assert.ok(source, `${kit.name} is not in the gear pack`);
      assert.notEqual(kit.id, source._id, "the copy kept the pack document's id");
      await generator.close();
    });

    it("the 25 consumables 08 section 12 rates and the 20 named provisions sit on the named shelves (D-2547, D-2548)", async function () {
      this.timeout(60000);
      const { pools, gear } = await realPools();
      const byId = new Map(gear.map(g => [g.identifier, g]));
      for (const id of [...Object.keys(OLD_CONSUMABLES), ...NEW_PROVISIONS]) {
        const entry = byId.get(id);
        assert.ok(entry, `${id} is not in the gear pack`);
        const rarity = entry.rarity;
        assert.include(["uncommon", "rare", "epic"], rarity, `${entry.name} is ${rarity}, not rated`);
        const shelf = pools.fixed[rarity]?.noncombat ?? [];
        assert.isTrue(shelf.some(b => b.uuid === entry.uuid), `${entry.name} is not on fixed.${rarity}.noncombat`);
      }
      assert.lengthOf(Object.keys(OLD_CONSUMABLES), 25);
      assert.lengthOf(NEW_PROVISIONS, 20);
    });

    it("a roll forced to Rare and noncombat draws a named section 12 consumable, at its rarity and printed price (D-2548)", async function () {
      this.timeout(120000);
      const { pools } = await realPools();
      const table = { weights: { common: 0, uncommon: 0, rare: 1, epic: 0 }, named: 1, combat: 0 };
      const rows = [];
      for (let seed = 1; seed <= 60; seed++) {
        const row = rollRow({ tier: 3, table, pools, random: seeded(seed), rarity: "rare", kind: "noncombat" });
        assert.ok(row, `seed ${seed} drew nothing`);
        rows.push(row);
      }
      // 08 section 4: a Rare item is priced at 25 times its Common price, and a Rare consumable or food at 4
      // times (D-2550: a consumable's own multiplier).
      assert.equal(AZEROTH.RARITY_PRICE_MULTIPLIER.rare, 25, "the Rare multiplier is not 08 section 4's 25");
      assert.equal(AZEROTH.CONSUMABLE_PRICE_MULTIPLIER.rare, 4, "the Rare consumable multiplier is not 08 section 4's 4");
      const named = rows.filter(r => r.fixedUuid);
      assert.lengthOf(named, rows.length, "a forced named draw came back unnamed");
      for (const row of named) {
        assert.equal(row.rarity, "rare", `${row.name} drew at ${row.rarity}`);
        assert.equal(row.base.system.rarity, "rare", `${row.name} is not Rare in the pack`);
        assert.equal(row.price, row.base.system.cost, `${row.name}'s row price is not its printed price`);
      }
      const consumables = named.filter(r => sectionNumber(r.base.system.source?.section ?? "") === 12);
      assert.isAbove(consumables.length, 0, `sixty seeds drew no section 12 consumable: ${[...new Set(named.map(r => r.name))].join(", ")}`);
      // A named provision prints its Base; its price is that Base at the Rare consumable multiplier (D-2550).
      let checked = 0;
      for (const row of consumables) {
        const doc = await fromUuid(row.fixedUuid);
        const base = /<strong>Base\.<\/strong>\s*([^<]+)</.exec(doc.system.description?.value ?? doc.system.description ?? "")?.[1];
        if (!base) continue;
        assert.equal(row.price, copperFrom(base) * AZEROTH.CONSUMABLE_PRICE_MULTIPLIER.rare, `${row.name}'s price is not its Base times 4`);
        checked++;
      }
      console.debug(`[quench-progress]   NOTE loot quality: ${consumables.length} section 12 draws of ${named.length}; ${checked} checked against a printed Base; drawn: ${[...new Set(consumables.map(r => r.name))].join(", ")}`);

      // The window draws one too, off its own pools.
      let windowDrew = null;
      for (let i = 0; i < 20 && !windowDrew; i++) {
        // The draw is private to the window, so each try is a window of its own.
        const generator = new (game.system.azeroth.loot)({ random: seeded(100 + i) });
        try {
          const result = keep(await generator.apply({ scenario: "dungeon", tier: 3, table: { ...table, count: [1, 1] } }));
          assert.isTrue(result.ok, JSON.stringify(result.reasons));
          const item = result.items[0];
          assert.equal(item.system.rarity, "rare", `the window drew ${item.name} at ${item.system.rarity}`);
          if (sectionNumber(item.system.source?.section ?? "") === 12) windowDrew = item;
        } finally {
          await generator.close().catch(() => {});
        }
      }
      assert.ok(windowDrew, "the window drew no named Rare section 12 consumable in twenty rolls");
    });

    it("a dungeon whose own finds run above the tier's ceiling lifts it, and says so (the lead, 2026-12-17)", async function () {
      this.timeout(60000);
      const generator = generatorOf();
      await generator.setState({ scenario: "dungeon", tier: 1 });
      await generator.render({ force: true });
      await settle();
      // A render replaces the controls, so each is looked up again before it is pressed (CLAUDE.md section 15).
      const pick = async (name, value) => {
        const control = generator.element.querySelector(`[name="${name}"]`);
        assert.ok(control, `no ${name} control`);
        control.value = value;
        change(control);
        await settle();
      };
      const place = name => {
        const option = [...generator.element.querySelector('select[name="dungeon"]').options].find(o => o.textContent.trim() === name);
        assert.ok(option, `${name} is not listed`);
        return option.value;
      };
      const lifted = game.i18n.localize("AZEROTH.Loot.CeilingLifted").split("{")[0].trim();
      assert.equal(generator.state.table.weights.rare, 0, "a tier-1 table with no place offers Rare");

      // The pick names its tier (14 section 14: 1), and the dials open on the lifted rung.
      await pick("dungeon", place("Ragefire Chasm"));
      assert.equal(generator.state.tier, 1, "Ragefire Chasm is not a tier-1 dungeon");
      assert.isAbove(generator.state.table.weights.rare, 0, "the place's own Rares are unreachable at its own tier");
      assert.equal(generator.state.table.weights.epic, 0, "the place holds no Epic and the dial offers one");
      assert.include(generator.element.textContent, game.i18n.format("AZEROTH.Loot.CeilingLifted", {
        rarity: game.i18n.localize(AZEROTH.rarities.rare), usual: game.i18n.localize(AZEROTH.rarities.uncommon), tier: 1
      }), "the window does not say the ceiling is lifted here");

      // THE DIALS FOLLOW THE PLACE AND THE TIER through the real controls. Every
      // dial used to count as the GM's the moment ANY control changed, so a later
      // tier or dungeon pick left the odds where the window opened.
      await pick("tier", "4");
      assert.equal(generator.state.tier, 4);
      assert.isAbove(generator.state.table.weights.epic, 0, "a tier pick did not re-suggest the dials");
      assert.notInclude(generator.element.textContent, lifted, "tier 4 reaches Epic already, so nothing is lifted");
      // A place that fits its tier says nothing of the kind, and names its tier.
      await pick("dungeon", place("Naxxramas"));
      assert.equal(generator.state.dungeon?.dungeon, "Naxxramas");
      assert.equal(generator.state.tier, 4, "Naxxramas is not a tier-4 dungeon");
      assert.isAbove(generator.state.table.weights.epic, 0);
      assert.notInclude(generator.element.textContent, lifted);
      // Naming no place again, at tier 1, takes the tier's own ceiling back.
      await pick("dungeon", "");
      assert.isNull(generator.state.dungeon, "the blank did not clear the place");
      await pick("tier", "1");
      assert.equal(generator.state.table.weights.rare, 0, "naming no place did not put the tier's ceiling back");

      // A dial the GM moves is theirs, and only that one (a weight takes its
      // family with it, as `setState` does), through the next pick.
      await pick("weight-common", "70");
      assert.equal(generator.state.table.weights.common, 70, "a moved weight was not kept");
      assert.include(generator.state.touched, "table.weights.rare", "a moved weight did not take the family with it");
      assert.notInclude(generator.state.touched, "table.days", "moving a weight froze the purse");
      await pick("dungeon", place("Ragefire Chasm"));
      assert.equal(generator.state.table.weights.common, 70, "the GM's weight was overwritten by a dungeon pick");
      await generator.close();
    });
  });
}
