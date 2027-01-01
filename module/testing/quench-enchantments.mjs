/**
 * **08 §5's ENCHANTMENTS, LIVE** (release 0.23.0). Every case puts a graded name on a thing a character holds or wears
 * (`system.traits`, where the Forge and a coating put it), presses the control a player presses - the Combat tab's
 * attack, a maneuver's Use, a skill or a Resilience on the sheet, the card's Parry, Resist and Apply - and reads what
 * the world holds after:
 *
 * - on a hit at SL 2: Flaming's tick at the creature's next turn, Frostbound's lost feet or Slowed, Shadowed's Bane
 *   spent by a Spirit Test alone, Storm-called's Reaction, Plaguebound's Test and Fatigue;
 * - on the blow: Storm-called's damage against Armor Points 4, Arcanum's line paid on a hit alone, Farshot's two
 *   halves, Blessed (Greater)'s toll;
 * - on the dialog: Balanced, Hushed, Shadowed, Gleaming, Buoyant and Quilted;
 * - what is refused: Anchored against Shove and Prone, Tempered against Sunder, Sure-grip against Disarm, a Soulbound
 *   blade in a trade;
 * - what is held: Everbright's and Flaming's light, Buoyant's swimming, Runed's Ward, Thirsting's kill and its day.
 *
 * Run alone with `QUENCH_BATCH=azeroth-rpg.enchantments`. Every document a case makes is deleted in `after`.
 */

import { cleanup, drainAreaWork, giveTurn, made, makeCharacter, makeNpc, openSheet, pinDie, settle, untilHook, warnings } from "./fixtures.mjs";
import { fightWith, pressCard, sceneWith, textOf, tokenOf, turnForward, until } from "./quench-chronomancer-common.mjs";
import { attackFrom, equip, fill, npcSwing, pressManeuver, resistOn, throughDialog, wear } from "./quench-witch-hunter-common.mjs";
import { resilienceWithDialog } from "../applications/actions.mjs";
import { movementFactsOf } from "../canvas/behaviors.mjs";
import { giveRefusal } from "../documents/trade.mjs";
import { LAID_BANE_FLAG } from "../rules/banes.mjs";
import { SPEED_DROP_FLAG } from "../effects/speed-drop.mjs";
import { TICK_FLAG } from "../effects/ticks.mjs";
import { TRAIT_CLOCK_FLAG } from "../effects/trait-clock.mjs";
import { inflictCondition } from "../effects/inflict.mjs";
import { DAY_SECONDS } from "../rules/enchantments.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";

const SCOPE = "azeroth-rpg";
/** A hit at SL 2 or more that is no Critical Injury, against the Defenses these cases give. */
const HIT = 19;

const poolOf = (actor, kind, name) => actor.poolSnapshot().find(p => p.kind === kind && p.name === name) ?? null;
const effectWith = (actor, flag) => actor.effects.find(e => e.getFlag(SCOPE, flag)) ?? null;
const damageOf = card => card.flags[SCOPE].damageByTarget?.[0]?.damage ?? null;

/** Put these enchantments on a thing beside the traits it came with, replacing any an earlier step put there. */
async function enchant(item, ...names) {
  const plain = item.getFlag(SCOPE, "zzPlain") ?? [...item._source.system.traits];
  await item.update({ "system.traits": [...plain, ...names], [`flags.${SCOPE}.zzPlain`]: plain });
  await settle();
  return item;
}

/** A level 3 fighter with no Extra Attack, a Longsword in hand and a Chain shirt on. */
async function fighter(name, { cls = "Warrior", weapons = ["Longsword"], armor = ["Chain shirt"], abilities = { str: 18, dex: 12, con: 14 }, ...rest } = {}) {
  const actor = await makeCharacter({ name, classes: [[cls, 3]], weapons, armor, abilities, ...rest });
  await actor._talentGrant;
  if (weapons.length) await equip(actor, weapons[0]);
  if (armor.length) await wear(actor, armor[0]);
  await settle();
  return actor;
}

/** A creature that is easy to hit and hard to kill. */
async function beast(update = {}) {
  const foe = await makeNpc("Raptor");
  await foe.update({ "system.health.max": 200, "system.health.value": 200, "system.defense": 5, ...update });
  return foe;
}

/** Press a maneuver the door refuses; what it said. */
async function refusedManeuver(actor, key) {
  const sheet = await openSheet(actor);
  try {
    const control = sheet.element.querySelector(`section[data-tab="combat"] [data-action="useManeuver"][data-maneuver="${key}"]`);
    if (!control) throw new Error(`the Combat tab draws no ${key}`);
    if (control.disabled) throw new Error(`the Combat tab greys ${key}`);
    return await warnings(async () => {
      control.click();
      await new Promise(r => setTimeout(r, 1000));
    });
  } finally {
    await sheet.close();
  }
}

/** The price the Combat tab prints for a maneuver. */
async function priceOf(actor, key) {
  const sheet = await openSheet(actor);
  try {
    return Number(sheet.element.querySelector(`section[data-tab="combat"] [data-maneuver="${key}"]`)?.closest(".azeroth-maneuver")?.querySelector(".azeroth-maneuver-cost")?.textContent);
  } finally {
    await sheet.close();
  }
}

/** The lines a sheet's own skill or Resilience control puts on its dialog, which is then closed. */
async function linesOf(actor, selector) {
  const sheet = await openSheet(actor);
  try {
    const { lines } = await throughDialog(actor, async () => {
      const control = sheet.element.querySelector(selector);
      if (!control) throw new Error(`the sheet draws no ${selector}`);
      control.click();
    });
    return lines;
  } finally {
    await sheet.close();
  }
}
const skillLines = (actor, skill) => linesOf(actor, `[data-action="rollSkill"][data-skill="${skill}"]`);
const line = (lines, id) => lines.find(l => l.name === `line-enchantment-${id}`) ?? null;

/** A creature's own Resilience Test off its sheet, the dialog skipped. */
async function rollSave(actor, resilience) {
  const before = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
  await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
  const sheet = await openSheet(actor);
  const unpin = pinDie(10);
  try {
    const posted = untilHook("createChatMessage", 20000, m => m.speaker?.actor === actor.id && m.rolls?.length > 0);
    sheet.element.querySelector(`[data-action="rollResilience"][data-resilience="${resilience}"]`).click();
    const [card] = await posted;
    made.push(card);
    return card;
  } finally {
    unpin();
    await sheet.close();
    await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, before);
  }
}

export function enchantmentsBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("08's enchantments (0.23.0)", function () {
    let restore = null;
    let wasViewing = null;
    before(async function () {
      this.timeout(30000);
      restore = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      wasViewing = game.scenes.active ?? canvas?.scene ?? null;
    });
    after(async function () {
      this.timeout(180000);
      canvas?.tokens?.setTargets?.([]);
      for (const app of [...foundry.applications.instances.values()]) {
        if ((app.element?.id ?? "").startsWith("azeroth-roll-")) await app.close().catch(() => {});
      }
      if (restore !== null) await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, restore);
      for (const doc of made.filter(d => d instanceof Combat)) await doc.delete().catch(() => {});
      if (wasViewing && !wasViewing.name?.startsWith("ZZ ")) await wasViewing.view().catch(() => {});
      await drainAreaWork();
      for (const doc of made.filter(d => d instanceof Scene)) await doc.delete().catch(() => {});
      await cleanup();
    });

    it("FLAMING: a hit at SL 2 lays one Fire tick, which lands at the creature's next turn and is gone", async function () {
      this.timeout(240000);
      const hero = await fighter("ZZ Ench Flaming");
      const foe = await beast();
      await sceneWith([{ actor: hero, x: 1000, y: 1000 }, { actor: foe, x: 1100, y: 1000, side: "hostile" }]);
      const combat = await fightWith([hero, foe]);
      const sword = await enchant(hero.items.getName("Longsword"), "Flaming (Lesser)");
      await turnForward(combat, hero);
      const { card } = await attackFrom(hero, sword, [tokenOf(foe)], { face: HIT });
      const tick = effectWith(foe, TICK_FLAG)?.getFlag(SCOPE, TICK_FLAG);
      assert.ok(tick, `Flaming laid no tick: ${textOf(card)}`);
      assert.equal(tick.type, "fire");
      assert.equal(tick.rounds, 1);
      const held = foe.system.health.value;
      await turnForward(combat, foe);
      await until(() => foe.system.health.value < held, "the fire landed");
      assert.equal(held - foe.system.health.value, 1, "the Lesser grade burns for 1");
      await until(() => !effectWith(foe, TICK_FLAG), "the tick spent");
      // A bare *Flaming*, as 14's attack rows print it, converts the blow and lays nothing.
      await enchant(sword, "Flaming");
      await turnForward(combat, hero);
      await attackFrom(hero, sword, [tokenOf(foe)], { face: HIT });
      assert.isNull(effectWith(foe, TICK_FLAG), "an ungraded Flaming laid a tick");
    });

    it("FROSTBOUND: 10 feet of Speed to the end of the creature's next turn, and Slowed at Greater", async function () {
      this.timeout(240000);
      const hero = await fighter("ZZ Ench Frost");
      const foe = await beast();
      await sceneWith([{ actor: hero, x: 1000, y: 1000 }, { actor: foe, x: 1100, y: 1000, side: "hostile" }]);
      const combat = await fightWith([hero, foe]);
      const sword = await enchant(hero.items.getName("Longsword"), "Frostbound (Lesser)");
      await turnForward(combat, hero);
      const pace = foe.system.speed;
      await attackFrom(hero, sword, [tokenOf(foe)], { face: HIT });
      await until(() => effectWith(foe, SPEED_DROP_FLAG), "the Speed drop laid");
      assert.equal(foe.system.speed, pace - 10);
      await turnForward(combat, foe);
      assert.equal(foe.system.speed, pace - 10, "the drop ended before the creature's own turn");
      await turnForward(combat, hero);
      await until(() => !effectWith(foe, SPEED_DROP_FLAG), "the drop ended with the creature's turn");
      await enchant(sword, "Frostbound (Greater)");
      await attackFrom(hero, sword, [tokenOf(foe)], { face: HIT });
      await until(() => foe.statuses.has("slowed"), "Slowed at Greater");
      assert.isNull(effectWith(foe, SPEED_DROP_FLAG), "Greater replaces the Lesser line");
    });

    it("SHADOWED: a ticked Boon on Stealth at Lesser; at Greater a Bane only a Spirit Test spends", async function () {
      this.timeout(240000);
      const hero = await fighter("ZZ Ench Shadow");
      const foe = await beast();
      await sceneWith([{ actor: hero, x: 1000, y: 1000 }, { actor: foe, x: 1100, y: 1000, side: "hostile" }]);
      const combat = await fightWith([hero, foe]);
      const sword = await enchant(hero.items.getName("Longsword"), "Shadowed (Lesser)");
      assert.isTrue(line(await skillLines(hero, "stealth"), "shadowed")?.checked, "no ticked Stealth line while it is drawn");
      await enchant(sword, "Shadowed (Greater)");
      await turnForward(combat, hero);
      await attackFrom(hero, sword, [tokenOf(foe)], { face: HIT });
      await until(() => effectWith(foe, LAID_BANE_FLAG), "the Bane laid");
      await rollSave(foe, "body");
      assert.ok(effectWith(foe, LAID_BANE_FLAG), "a Body Test spent the Spirit Bane");
      await rollSave(foe, "spirit");
      await until(() => !effectWith(foe, LAID_BANE_FLAG), "a Spirit Test spends it");
    });

    it("STORM-CALLED: 1 more damage where the location holds 4 Armor Points, and the Reaction lost at Greater", async function () {
      this.timeout(240000);
      const hero = await fighter("ZZ Ench Storm");
      const foe = await beast({ "system.ap.body": 4 });
      await sceneWith([{ actor: hero, x: 1000, y: 1000 }, { actor: foe, x: 1100, y: 1000, side: "hostile" }]);
      const sword = hero.items.getName("Longsword");
      const blow = async () => damageOf((await attackFrom(hero, sword, [tokenOf(foe)], { face: HIT })).card);
      const plain = await blow();
      await enchant(sword, "Storm-called (Lesser)");
      assert.equal(await blow(), plain + 1, "against Armor Points 4");
      await foe.update({ "system.ap.body": 3 });
      assert.equal(await blow(), plain + 1, "against Armor Points 3 the blow gains only the 1 the armor lost");
      const combat = await fightWith([hero, foe]);
      await enchant(sword, "Storm-called (Greater)");
      await turnForward(combat, hero);
      const combatant = combat.getCombatantsByActor(foe)[0];
      assert.equal(combatant.budget.reactions, 1, "the creature holds its Reaction first");
      await attackFrom(hero, sword, [tokenOf(foe)], { face: HIT });
      await until(() => combatant.budget.reactions === 0, "the Reaction lost");
    });

    it("ARCANUM: an unticked line that adds 1 damage, pays 1 Mana on a hit and nothing on a miss", async function () {
      this.timeout(240000);
      const hero = await fighter("ZZ Ench Arcanum", { cls: "Paladin" });
      const foe = await beast();
      await sceneWith([{ actor: hero, x: 1000, y: 1000 }, { actor: foe, x: 1100, y: 1000, side: "hostile" }]);
      const sword = await enchant(hero.items.getName("Longsword"), "Arcanum (Lesser)");
      const mana = () => poolOf(hero, "power", "mana");
      await fill(hero, "power", "mana", mana().max);
      const plain = await attackFrom(hero, sword, [tokenOf(foe)], { face: HIT });
      const offered = plain.lines.find(l => l.name === "rider-enchantment-arcanum");
      assert.ok(offered, `the dialog draws no Arcanum line: ${plain.lines.map(l => l.name).join(", ")}`);
      assert.isFalse(offered.checked);
      assert.equal(mana().value, mana().max, "an unticked line was paid");
      const ticked = await attackFrom(hero, sword, [tokenOf(foe)], { face: HIT, tick: ["rider-enchantment-arcanum"] });
      await until(() => mana().value === mana().max - 1, "1 Mana paid on the hit");
      assert.equal(damageOf(ticked.card), damageOf(plain.card) + 1);
      await foe.update({ "system.defense": 30 });
      await attackFrom(hero, sword, [tokenOf(foe)], { face: 3, tick: ["rider-enchantment-arcanum"] });
      await settle();
      assert.equal(mana().value, mana().max - 1, "a miss was paid for");
      await fill(hero, "power", "mana", 0);
      const dry = await attackFrom(hero, sword, [tokenOf(foe)], { roll: false });
      assert.isTrue(dry.lines.find(l => l.name === "rider-enchantment-arcanum")?.disabled, "an empty pool left the line open");
    });

    it("FARSHOT: no Bane past the Range, and at Greater a shot past twice the printed Range", async function () {
      this.timeout(240000);
      const hero = await fighter("ZZ Ench Farshot", { weapons: ["Shortbow", "Hunting arrows"], abilities: { str: 12, dex: 18 } });
      const foe = await beast();
      // The Shortbow's Range is 80: 120 feet is its long band, and 180 is past twice it.
      await sceneWith([{ actor: hero, x: 100, y: 1000 }, { actor: foe, x: 2500, y: 1000, side: "hostile" }]);
      const bow = hero.items.getName("Shortbow");
      const long = lines => lines.find(l => l.name === "line-longRange") ?? null;
      const look = async () => (await attackFrom(hero, bow, [tokenOf(foe)], { roll: false })).lines;
      assert.isTrue(long(await look())?.checked, "the long band draws no Bane without Farshot");
      await enchant(bow, "Farshot (Lesser)");
      assert.notOk(long(await look())?.checked, "Farshot left the Bane");
      await tokenOf(foe).document.update({ x: 3700 }, { animate: false });
      await until(() => tokenOf(foe).document.x === 3700, "the creature 180 feet away");
      const refused = await warnings(async () => { await look().catch(() => null); });
      assert.isAbove(refused.length, 0, "a shot past twice the Range opened at Lesser");
      await enchant(bow, "Farshot (Greater)");
      assert.isArray(await look(), "the doubled Range refuses 180 feet");
    });

    it("BALANCED: a ticked Boon on a Parry with it, and a Riposte for 2 Momentum at Greater", async function () {
      this.timeout(240000);
      const hero = await fighter("ZZ Ench Balanced");
      const foe = await beast();
      await sceneWith([{ actor: hero, x: 1000, y: 1000 }, { actor: foe, x: 1100, y: 1000, side: "hostile" }]);
      const sword = await enchant(hero.items.getName("Longsword"), "Balanced (Lesser)");
      assert.equal(await priceOf(hero, "riposte"), 4, "Lesser prices no Riposte");
      await enchant(sword, "Balanced (Greater)");
      assert.equal(await priceOf(hero, "riposte"), 2, "the Combat tab's Riposte at Greater");
      await fill(hero, "momentum", "rage", 5);
      const cut = await pressManeuver(hero, "riposte");
      assert.equal(cut.flags[SCOPE].cost, 2, "Riposte at Greater");
      await until(() => poolOf(hero, "momentum", "rage").value === 3, "2 Rage spent");
      const combat = await fightWith([hero, foe]);
      await giveTurn(combat, foe);
      await fill(hero, "momentum", "rage", 5);
      const card = await npcSwing(foe, tokenOf(hero));
      const { lines } = await throughDialog(hero, async () => {
        await pressCard(card, 'button[data-action="reactParry"]', { skip: false });
      });
      assert.isTrue(line(lines, "balanced")?.checked, `no Parry line: ${lines.map(l => l.name).join(", ")}`);
    });

    it("HUSHED, GLEAMING, BUOYANT AND QUILTED: their lines on the sheet's own Tests, ticked where the sheet knows", async function () {
      this.timeout(240000);
      const hero = await fighter("ZZ Ench Lines");
      const suit = await enchant(hero.items.getName("Chain shirt"), "Hushed (Lesser)", "Gleaming (Greater)", "Buoyant (Greater)", "Quilted (Lesser)");
      assert.isTrue(line(await skillLines(hero, "stealth"), "hushed")?.checked, "Hushed on Stealth");
      assert.isTrue(line(await skillLines(hero, "leadership"), "gleaming")?.checked, "Gleaming on Leadership");
      assert.isTrue(line(await skillLines(hero, "intimidation"), "gleaming")?.checked, "Gleaming on Intimidation");
      assert.isFalse(line(await skillLines(hero, "barter"), "barter")?.checked, "Gleaming (Greater) on Barter is asked");
      assert.isFalse(line(await skillLines(hero, "athletics"), "buoyant")?.checked, "Buoyant on Athletics is asked");
      assert.isFalse(line(await linesOf(hero, '[data-action="rollResilience"][data-resilience="body"]'), "quilted")?.checked, "Quilted on a Body Test is asked");
      const cold = await throughDialog(hero, async () => { void resilienceWithDialog(hero, "body", null, { dc: 12, againstSchool: "frost" }); });
      assert.isTrue(line(cold.lines, "quilted")?.checked, "Quilted against Frost is ticked");
      assert.equal(movementFactsOf(hero).swims, 1, "Buoyant (Greater) swims a foot a foot");
      // Put away, it gives nothing.
      await suit.update({ "system.equipped": false });
      await settle();
      assert.isNull(line(await skillLines(hero, "stealth"), "hushed"), "a suit put away still hushed");
      assert.equal(movementFactsOf(hero).swims, 0, "a suit put away still swam");
    });

    it("ANCHORED: a Shove moves the wearer nowhere, and at Greater nobody lays Prone on it", async function () {
      this.timeout(240000);
      const hero = await fighter("ZZ Ench Shover");
      const foe = await fighter("ZZ Ench Anchored", { weapons: [], abilities: { str: 10, dex: 8, con: 16 } });
      await sceneWith([{ actor: hero, x: 1000, y: 1000 }, { actor: foe, x: 1100, y: 1000, side: "hostile" }]);
      const sword = await enchant(hero.items.getName("Longsword"), "Shove");
      const suit = await enchant(foe.items.getName("Chain shirt"), "Anchored (Greater)");
      const { card } = await attackFrom(hero, sword, [tokenOf(foe)], { face: HIT });
      assert.equal(tokenOf(foe).document.x, 1100, "the Shove moved an Anchored creature");
      assert.include(textOf(card), game.i18n.format("AZEROTH.Enchantment.Anchored.Shove", { name: tokenOf(foe).name }));
      const laid = await inflictCondition({ victim: foe, id: "prone", by: hero, name: foe.name });
      assert.isFalse(laid.landed, "Prone was laid on a wearer of Anchored (Greater)");
      assert.isFalse(foe.statuses.has("prone"));
      await foe.toggleStatusEffect("prone", { active: true });
      assert.isTrue(foe.statuses.has("prone"), "the wearer may still drop Prone");
      await foe.toggleStatusEffect("prone", { active: false });
      await suit.update({ "system.equipped": false });
      await settle();
      await attackFrom(hero, sword, [tokenOf(foe)], { face: HIT });
      await until(() => tokenOf(foe).document.x === 1200, "the same Shove with the suit off");
    });

    it("TEMPERED AND SURE-GRIP: Sunder and Disarm are refused in words with no Rage spent", async function () {
      this.timeout(240000);
      const hero = await fighter("ZZ Ench Breaker");
      const foe = await fighter("ZZ Ench Proof");
      await sceneWith([{ actor: hero, x: 1000, y: 1000 }, { actor: foe, x: 1100, y: 1000, side: "hostile" }]);
      const suit = await enchant(foe.items.getName("Chain shirt"), "Tempered (Lesser)");
      const blade = await enchant(foe.items.getName("Longsword"), "Sure-grip (Lesser)");
      await fill(hero, "momentum", "rage", 8);
      canvas.tokens.setTargets([tokenOf(foe).id]);
      try {
        assert.include(await refusedManeuver(hero, "sunder"), game.i18n.format("AZEROTH.Enchantment.Tempered.Holds", { name: foe.name }));
        assert.include(await refusedManeuver(hero, "disarm"), game.i18n.localize("AZEROTH.Enchantment.Refuse.Disarm"));
        assert.equal(poolOf(hero, "momentum", "rage").value, 8, "a refused maneuver was paid for");
        await enchant(suit);
        await enchant(blade);
        const cut = await pressManeuver(hero, "sunder");
        // Charge makes it free (D-2540), so the card is the proof and not its price.
        assert.equal(cut?.flags[SCOPE].key, "sunder", "the same Sunder against a plain suit");
      } finally {
        canvas.tokens.setTargets([]);
      }
    });

    it("EVERBRIGHT AND FLAMING: a token lit while the thing is equipped, and dark when it is put away", async function () {
      this.timeout(180000);
      const hero = await fighter("ZZ Ench Light");
      await sceneWith([{ actor: hero, x: 1000, y: 1000 }]);
      const sword = hero.items.getName("Longsword");
      const feet = radius => Math.round((radius - tokenOf(hero).externalRadius) / canvas.dimensions.distancePixels);
      const lit = () => { const s = tokenOf(hero).tokenLightSource; return s ? [feet(s.data.bright), feet(s.data.dim)] : null; };
      const shows = async (name, want) => {
        await enchant(sword, name);
        await until(() => lit() && lit()[1] === want[1], `${name}'s light, now ${JSON.stringify(lit())}`);
        if (want[0]) assert.equal(lit()[0], want[0], `${name}'s Bright light`);
      };
      assert.isNull(lit(), "a plain sword sheds light");
      await shows("Everbright (Lesser)", [0, 10]);
      await shows("Everbright (Greater)", [20, 40]);
      await shows("Flaming (Lesser)", [10, 20]);
      await sword.update({ "system.equipped": false });
      await until(() => lit() === null, "dark once it is put away");
    });

    it("BLESSED (GREATER): a wielder carrying Fel loses 1 Health an Attack, and a clean one none", async function () {
      this.timeout(180000);
      const hero = await fighter("ZZ Ench Blessed");
      const foe = await beast();
      await sceneWith([{ actor: hero, x: 1000, y: 1000 }, { actor: foe, x: 1100, y: 1000, side: "hostile" }]);
      await hero.update({ "system.health.value": hero.system.health.max });
      const sword = await enchant(hero.items.getName("Longsword"), "Blessed (Greater)");
      const full = hero.system.health.value;
      await attackFrom(hero, sword, [tokenOf(foe)], { face: HIT });
      await settle();
      assert.equal(hero.system.health.value, full, "a clean wielder was burned");
      await hero.update({ "system.corruption.fel": 1 });
      await attackFrom(hero, sword, [tokenOf(foe)], { face: HIT });
      await until(() => hero.system.health.value === full - 1, "1 Health for the Attack");
    });

    it("PLAGUEBOUND: the card asks a Body Test at DC 12, and a failure is 1 Fatigue", async function () {
      this.timeout(180000);
      const hero = await fighter("ZZ Ench Plague");
      const foe = await fighter("ZZ Ench Sick", { weapons: [], armor: [], abilities: { dex: 8, con: 10 } });
      await sceneWith([{ actor: hero, x: 1000, y: 1000 }, { actor: foe, x: 1100, y: 1000, side: "hostile" }]);
      const sword = await enchant(hero.items.getName("Longsword"), "Plaguebound (Lesser)");
      const { card } = await attackFrom(hero, sword, [tokenOf(foe)], { face: HIT });
      const ask = new DOMParser().parseFromString(card.content, "text/html").querySelector('button[data-action="resistTest"][data-target-index="0"]');
      assert.equal(ask?.dataset.dc, "12", `no Body Test at DC 12 on the card: ${textOf(card)}`);
      assert.equal(ask.dataset.resilience, "body");
      const held = foe.system.fatigue;
      await resistOn(card, 0, 1);
      await until(() => foe.system.fatigue === held + 1, "1 Fatigue on the failure");
    });

    it("THIRSTING: a living kill gives Health equal to the tier, and a day with none costs 1 Fatigue", async function () {
      this.timeout(240000);
      const hero = await fighter("ZZ Ench Thirst");
      const foe = await beast({ "system.health.value": 1 });
      await sceneWith([{ actor: hero, x: 1000, y: 1000 }, { actor: foe, x: 1100, y: 1000, side: "hostile" }]);
      const sword = await enchant(hero.items.getName("Longsword"), "Thirsting");
      await hero.update({ "system.health.value": 3 });
      const { card } = await attackFrom(hero, sword, [tokenOf(foe)], { face: HIT });
      const { release } = await pressCard(card, 'button[data-action="applyDamage"][data-target-index="0"]');
      try { await until(() => foe.system.health.value === 0, "the creature down"); } finally { await release(); }
      await until(() => hero.system.health.value === 3 + hero.system.tier, `the blade fed, Health at ${hero.system.health.value}`);
      const fed = sword.getFlag(SCOPE, TRAIT_CLOCK_FLAG)?.day;
      assert.isAbove(fed, game.time.worldTime, "the kill settles the day");
      // A day ago it was settled, and no kill since.
      await sword.setFlag(SCOPE, TRAIT_CLOCK_FLAG, { day: game.time.worldTime - DAY_SECONDS });
      const held = hero.system.fatigue;
      await game.time.advance(1);
      await until(() => hero.system.fatigue === held + 1, "1 Fatigue for the day it did not kill");
    });

    it("SOULBOUND AND RUNED: one cannot be given away, and the other wards its wielder against its school", async function () {
      this.timeout(180000);
      const hero = await fighter("ZZ Ench Bound");
      const sword = hero.items.getName("Longsword");
      const ward = () => hero.system.ward?.frost ?? 0;
      const plain = ward();
      await enchant(sword, "Runed (Frost)");
      assert.equal(ward(), plain + 2, "Ward 2 against Frost in hand");
      await sword.update({ "system.equipped": false });
      await settle();
      assert.equal(ward(), plain, "the Ward outlived the blade");
      assert.isNull(giveRefusal(hero, sword), "a plain put-away sword may be given");
      await enchant(sword, "Soulbound");
      assert.equal(giveRefusal(hero, sword), "soulbound");
    });

  });
}
