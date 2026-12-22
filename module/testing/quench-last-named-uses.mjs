/**
 * **THE LAST NAMED USES, THROUGH THE REAL DOORS** (D-2553): the two named-state potions, the Purification
 * draught and Strong antivenom through `useGear`, Scorpid Surprise through the Short Rest, Rockshard Pellets and
 * Doomshot through the attack door, the Arcane Bomb and a plain bomb through the card's own Apply, the Explosive
 * Sheep's run refused at its pick, and a Manual through its chooser and the sheet's own Rank buy.
 *
 * Every assertion reads what the door wrote on the actor, the item or the card. Registered as
 * `azeroth-rpg.last-named-uses`.
 */

import { cleanup, give, made, makeCharacter, makeNpc, openSheet, PACK_FOR, pinDie, settle } from "./fixtures.mjs";
import { pressCard, sceneWith, tokenOf, until } from "./quench-chronomancer-common.mjs";
import { attackWithDialog, useGearWithDialog } from "../applications/actions.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";
import { afflict } from "../effects/afflictions.mjs";
import { AFFLICTION_FLAG, makePoison } from "../rules/afflictions.mjs";
import { SPECIAL_EQUIPMENT_FLAG } from "../rules/special-equipment.mjs";
import { MANUALS_READ_FLAG, SKILL_XP_FLAG } from "../rules/manuals.mjs";
import { pressBoard } from "./quench-witch-hunter-common.mjs";
import { pickState } from "../canvas/place.mjs";
import { AZEROTH } from "../config.mjs";

const SCOPE = "azeroth-rpg";
const workflows = () => game.system.azeroth.workflows;
const stateOf = (actor, state) => actor.effects.find(e => e.flags?.[SCOPE]?.[SPECIAL_EQUIPMENT_FLAG]?.state === state) ?? null;
/** A card a door answered with, kept for the clean-up; a door that answers with something else keeps nothing. */
const keep = card => { if (card instanceof ChatMessage) made.push(card); return card; };
const poisonsOf = actor => actor.effects.filter(e => e.flags?.[SCOPE]?.[AFFLICTION_FLAG]?.kind === "poison");

/** Collect the warnings a call raises. */
async function warningsDuring(fn) {
  const warned = [];
  const original = ui.notifications.warn;
  ui.notifications.warn = function (message, ...rest) { warned.push(String(message)); return original.call(this, message, ...rest); };
  try { return { result: await fn(), warned }; }
  finally { ui.notifications.warn = original; }
}

/** Answer the one chooser for `itemId` with the row whose text starts with `name`. */
async function answer(itemId, name) {
  const app = await until(() => {
    const a = foundry.applications.instances.get(`azeroth-choose-${itemId}`);
    return a?.rendered ? a : null;
  }, "the chooser");
  const select = app.element.querySelector("select[name=choice]");
  if (select) {
    const option = [...select.options].find(o => o.textContent.trim().startsWith(name));
    if (!option) throw new Error(`no chooser row starts with ${name}: ${[...select.options].map(o => o.textContent.trim()).join(" | ")}`);
    select.value = option.value;
  } else {
    const box = [...app.element.querySelectorAll("input[name=choice]")].find(b => b.closest("label")?.textContent.trim().startsWith(name));
    if (!box) throw new Error(`no chooser row starts with ${name}`);
    box.checked = true;
  }
  app.element.querySelector('button[data-action="choose"]').click();
}

export function lastNamedUsesBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("08 section 12 and 13's last named uses, and 14's Manuals (D-2553)", function () {
    let dialogWas = null;

    before(async function () {
      dialogWas = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
    });

    after(async function () {
      this.timeout(120000);
      if (dialogWas !== null) await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, dialogWas);
      await cleanup();
    });

    it("LESSER INVISIBILITY POTION: invisible for two rounds; another draught keeps it, damage ends it", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ LNU Lesser", classes: [["Rogue", 3]] });
      const potion = await give(actor, "Lesser Invisibility Potion");
      assert.equal(potion.system.use.state, "invisible", "the pack's potion carries no state");
      const card = await workflows().useGear({ actor, item: potion });
      keep(card);
      const effect = await until(() => stateOf(actor, "invisible"), "the invisible state");
      const flag = effect.flags[SCOPE][SPECIAL_EQUIPMENT_FLAG];
      assert.equal(flag.key, "lesser-invisibility-potion");
      assert.equal(flag.expiresAt - game.time.worldTime, 12, "two rounds are not twelve seconds");
      // Another consumable is no attack, no cast and no damage.
      await actor.update({ "system.health.value": Math.max(1, actor.system.health.max - 6) });
      const draught = await give(actor, "Healing draught");
      const second = await workflows().useGear({ actor, item: draught });
      keep(second);
      await settle();
      assert.ok(stateOf(actor, "invisible"), "another draught ended the Lesser potion");
      // Damage ends it, as the spell's does.
      await actor.applyDamage(1, { attack: false });
      await until(() => !stateOf(actor, "invisible"), "damage to end the Lesser potion");
    });

    it("POTION OF PETRIFICATION: no harm, no heal and no Use lands for the minute, and everything does once it ends", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ LNU Stone", classes: [["Warrior", 3]] });
      await actor.update({ "system.health.value": actor.system.health.max - 6 });
      const potion = await give(actor, "Potion of Petrification");
      const card = await workflows().useGear({ actor, item: potion });
      keep(card);
      const effect = await until(() => stateOf(actor, "petrified"), "the petrified state");
      assert.equal(effect.flags[SCOPE][SPECIAL_EQUIPMENT_FLAG].expiresAt - game.time.worldTime, 60, "one minute is not sixty seconds");
      const health = actor.system.health.value;
      const harm = await warningsDuring(() => actor.applyDamage(5, { attack: false }));
      assert.equal(actor.system.health.value, health, "a petrified creature took damage");
      assert.isTrue(harm.warned.some(w => w.includes(game.i18n.format("AZEROTH.Petrified.Harm", { name: actor.name }))), `no refusal in words: ${harm.warned.join(" | ")}`);
      await actor.applyHealing(3, { givenBy: "other" });
      assert.equal(actor.system.health.value, health, "a petrified creature was healed (O-956: MY READING)");
      const draught = await give(actor, "Healing draught");
      const held = draught.system.quantity;
      const use = await warningsDuring(() => workflows().useGear({ actor, item: draught }));
      assert.isNull(use.result, "a petrified creature drank");
      assert.equal(actor.items.get(draught.id)?.system.quantity, held, "the refused drink was spent");
      await effect.delete();
      await actor.applyDamage(2, { attack: false });
      await until(() => actor.system.health.value === health - 2, "damage to land once the stone is gone");
    });

    it("PURIFICATION DRAUGHT: ends a curse the system named one; an antivenom is never offered it", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ LNU Purify", classes: [["Priest", 3]] });
      const [curse] = await actor.createEmbeddedDocuments("ActiveEffect", [{
        name: "Curse of Agony", system: { changes: [] }, flags: { [SCOPE]: { spellName: "Curse of Agony" } }
      }]);
      const antivenom = await give(actor, "Antivenom");
      const refused = await warningsDuring(() => workflows().useGear({ actor, item: antivenom }));
      assert.isNull(refused.result, "an antivenom offered to end a curse");
      assert.ok(actor.effects.get(curse.id), "the antivenom ended the curse");
      const draught = await give(actor, "Purification draught");
      const pending = workflows().useGear({ actor, item: draught });
      await answer(draught.id, "Curse of Agony");
      const card = await pending;
      keep(card);
      await until(() => !actor.effects.get(curse.id), "the Purification draught to end the curse");
    });

    it("STRONG ANTIVENOM: a poison above tier 2 is refused in words with nothing spent; one of tier 2 ends", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ LNU Strong", classes: [["Warrior", 3]] });
      const now = game.time.worldTime;
      await afflict(actor, { aff: makePoison({ name: "Deep Venom", dc: 14, resilience: "body", carried: "Poisoned 1", source: null, now, tier: 3 }) });
      await until(() => poisonsOf(actor).length === 1, "the tier 3 poison");
      const vial = await give(actor, "Strong antivenom");
      const over = await warningsDuring(() => workflows().useGear({ actor, item: vial }));
      assert.isNull(over.result, "a tier 3 poison was offered");
      assert.isTrue(over.warned.some(w => w.includes("tier 2 or lower") && w.includes("Deep Venom")), `no refusal naming the tier: ${over.warned.join(" | ")}`);
      assert.equal(actor.items.get(vial.id)?.system.quantity, 1, "the refused vial was spent");
      await poisonsOf(actor)[0].delete();
      await afflict(actor, { aff: makePoison({ name: "Shallow Venom", dc: 12, resilience: "body", carried: "Poisoned 1", source: null, now, tier: 2 }) });
      await until(() => poisonsOf(actor).length === 1, "the tier 2 poison");
      assert.equal(poisonsOf(actor)[0].flags[SCOPE][AFFLICTION_FLAG].tier, 2, "the carrier keeps no tier");
      const pending = workflows().useGear({ actor, item: vial });
      await answer(vial.id, "Shallow Venom");
      const card = await pending;
      keep(card);
      await until(() => poisonsOf(actor).length === 0, "the tier 2 poison to end");
    });

    it("SCORPID SURPRISE: a failed Body Resilience Test at the rest lays Poisoned 1, carried; a success lays nothing", async function () {
      this.timeout(120000);
      for (const [face, poisoned] of [[1, true], [20, false]]) {
        const actor = await makeCharacter({ name: `ZZ LNU Scorpid ${face}`, classes: [["Warrior", 3]] });
        const food = await give(actor, "Scorpid Surprise");
        const unpin = pinDie(face);
        try {
          assert.ok(await actor.shortRest({ food }), "the rest was refused");
        } finally { unpin(); }
        if (poisoned) {
          const carrier = await until(() => poisonsOf(actor)[0], "the Scorpid Surprise poison");
          const aff = carrier.flags[SCOPE][AFFLICTION_FLAG];
          assert.equal(aff.name, "Scorpid Surprise");
          assert.equal(aff.dc, 12);
          assert.include([...carrier.statuses], "poisoned");
        } else {
          await settle();
          assert.lengthOf(poisonsOf(actor), 0, "a passed Test laid the poison");
        }
      }
    });

    it("ROCKSHARD PELLETS and DOOMSHOT: Pierce 2 rides the shot, and Doomshot adds its Success Level a second time on a hit", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ LNU Gunner", classes: [["Ranger", 5]], abilities: { dex: 16 }, weapons: ["Boomstick"] });
      const gun = actor.items.find(i => i.name === "Boomstick");
      // A second gunner for Doomshot, because a fired Boomstick owes its Reload.
      const other = await makeCharacter({ name: "ZZ LNU Doom", classes: [["Ranger", 5]], abilities: { dex: 16 }, weapons: ["Boomstick"] });
      const otherGun = other.items.find(i => i.name === "Boomstick");
      const pellets = await give(actor, "Rockshard Pellets", PACK_FOR.weapon);
      assert.deepEqual(pellets.system.traits, ["Pierce 2"], "the held pellets carry no Pierce 2");
      await gun.update({ "system.ammunition": pellets.id });
      const unpin = pinDie(18);
      try {
        const shot = await attackWithDialog(actor, gun);
        assert.ok(shot, "the Rockshard shot posted no card");
        made.push(shot);
        assert.equal(shot.flags[SCOPE].blowSpec?.penetration, 2, "the shot's Pierce 2 did not ride the blow over the Boomstick's 1");
        const doom = await give(other, "Doomshot", PACK_FOR.weapon);
        assert.deepEqual(doom.flags[SCOPE].shotRider, { slAgain: true }, "the held Doomshot carries no rider");
        await otherGun.update({ "system.ammunition": doom.id });
        const card = await attackWithDialog(other, otherGun);
        assert.ok(card, "the Doomshot posted no card");
        made.push(card);
        const sl = card.rolls[0].outcome.sl;
        assert.isAbove(sl, 0, "the pinned shot did not succeed with an SL to add");
        assert.include(card.content, game.i18n.format("AZEROTH.ShotRider.SlAgain", { n: sl }), "the card does not name the SL added again");
      } finally { unpin(); }
    });

    it("ARCANE BOMB ignores Armor Points at the Apply, and a plain bomb meets the Body's", async function () {
      this.timeout(120000);
      const actor = await makeCharacter({ name: "ZZ LNU Bomber", classes: [["Warrior", 3]] });
      const foe = await makeNpc("Plagued Ghoul");
      await sceneWith([{ actor, x: 500, y: 500 }, { actor: foe, x: 800, y: 500, side: "hostile" }]);
      await foe.update({ "system.ap.body": 3 });
      assert.equal(foe.system.ap.body, 3, "the foe's Body AP did not take");
      for (const [name, taken] of [["Arcane Bomb", 0], ["Rough Copper Bomb", 3]]) {
        await foe.update({ "system.health.value": foe.system.health.max });
        const bomb = await give(actor, name);
        canvas.tokens.setTargets([tokenOf(foe).id]);
        const card = await useGearWithDialog(actor, bomb);
        canvas.tokens.setTargets([]);
        assert.ok(card, `${name} posted no card`);
        made.push(card);
        assert.deepEqual(card.flags[SCOPE].blast, { ignoresArmor: taken === 0 }, `${name}'s card records no blast`);
        const amount = card.flags[SCOPE].damageByTarget[0].damage;
        const before = foe.system.health.value;
        const { release } = await pressCard(card, 'button[data-action="applyDamage"][data-target-index="0"]');
        try {
          await until(() => foe.system.health.value !== before || amount - taken <= 0, `${name}'s damage`, 20000);
        } finally { await release(); }
        assert.equal(before - foe.system.health.value, Math.max(0, amount - taken), `${name} dealt the wrong damage after Armor Points`);
      }
    });

    it("EXPLOSIVE SHEEP: a point past its 30 foot run is refused at the pick, in words, with nothing spent", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ LNU Shepherd", classes: [["Warrior", 3]] });
      await sceneWith([{ actor, x: 500, y: 500 }]);
      const sheep = await give(actor, "Explosive Sheep");
      const held = sheep.system.quantity;
      const warned = [];
      const original = ui.notifications.warn;
      ui.notifications.warn = function (message, ...rest) { warned.push(String(message)); return original.call(this, message, ...rest); };
      try {
        const pending = workflows().useGear({ actor, item: sheep });
        await until(() => pickState()?.active, "the sheep's pick");
        // Twelve squares away: sixty feet, twice the run.
        pressBoard({ x: 550 + 1200, y: 550 });
        const result = await pending;
        assert.isNull(result, "a sheep sent past its run was used");
      } finally { ui.notifications.warn = original; }
      assert.isTrue(warned.some(w => w.includes(game.i18n.format("AZEROTH.Explosives.RunTooFar", { name: "Explosive Sheep", feet: 30 }))), `no refusal in words: ${warned.join(" | ")}`);
      assert.equal(actor.items.get(sheep.id)?.system.quantity, held, "the refused sheep was spent");
    });

    it("A MANUAL: the XP goes toward the skill picked, a second read is refused, and the sheet's Rank buy spends it on that skill alone", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ LNU Reader", classes: [["Mage", 3]], xp: { earned: 0, spent: 0 } });
      const book = await give(actor, "Primer");
      const pending = workflows().useGear({ actor, item: book });
      await answer(book.id, game.i18n.localize(AZEROTH.skills.arcana));
      const card = await pending;
      assert.ok(card, "the Primer posted no card");
      made.push(card);
      await until(() => actor.system.xp.earned === 30, "the Primer's 30 XP");
      assert.equal(actor.getFlag(SCOPE, SKILL_XP_FLAG)?.arcana, 30, "the XP was not earmarked for Arcana");
      assert.deepEqual(actor.getFlag(SCOPE, MANUALS_READ_FLAG)?.primer, { skill: "arcana", xp: 30 });
      assert.isUndefined(actor.items.get(book.id), "the manual was not consumed");
      // A second copy: refused before anything is spent.
      const again = await give(actor, "Primer");
      const second = await warningsDuring(() => workflows().useGear({ actor, item: again }));
      assert.isNull(second.result, "a manual was read twice");
      assert.ok(actor.items.get(again.id), "the refused copy was spent");
      // The sheet's own Rank buy: Stealth (20 XP outside the profession) is refused, Arcana is bought.
      const sheet = await openSheet(actor);
      try {
        sheet.changeTab("core", "primary");
        await settle();
        const stealth = sheet.element.querySelector('[data-action="buyRank"][data-skill="stealth"]');
        assert.ok(stealth?.classList.contains("is-short"), "Stealth's buy is not marked short with the XP earmarked for Arcana");
        const arcana = sheet.element.querySelector('[data-action="buyRank"][data-skill="arcana"]');
        assert.ok(arcana && !arcana.classList.contains("is-short"), "Arcana's buy is short with 30 XP earmarked for it");
        arcana.click();
        await until(() => (actor.getFlag(SCOPE, "skillRanks")?.arcana ?? 0) === 1, "Arcana's Rank 1");
        assert.equal(actor.getFlag(SCOPE, SKILL_XP_FLAG)?.arcana, 30 - actor.system.xp.spent, "the Rank did not spend the earmark first");
      } finally {
        await sheet.close();
      }
    });
  });
}
