/**
 * **THE ROGUE REWORK, LIVE** (0.20.0; the Rogue, Druid and Ranger rework, Phases 4 and 5). Every case presses the real
 * control - the sheet's attack button and the roll dialog's finisher line, the card's Resist and Tricks of the Trade
 * rows, the sheet's Use of Poison Craft and the window's own Learn, radio and Make poison - and reads what the world
 * holds after:
 *
 * - the attack dialog draws one finisher line a row of 02's Finishers table, the unknown greyed in words, and the
 *   Combat tab lists the finishers known;
 * - Kidney Shot: the Resist row on the card, Slowed and the Reaction lost at X 3, Stunned at X 4, and a Boss Slowed
 *   and never Stunned; Ghostly Strike's Bane on the Test against one made hidden;
 * - Slice and Dice: the laid effect and its +1 on the weapon lane, and the second roll of Extra Attack building
 *   Combo Points while it lasts;
 * - Expose Armor: half of X at every location, never adding to a Sunder that already takes as much;
 * - Tricks of the Trade: the card's paid button, 2 Energy, once a round, the one ally's Boon named on its attack card;
 * - Poison Craft: refused in words before a rest, the window after one, the kit's refusal in words, Learn poisons
 *   through the one chooser, the roll dialog, the doses made at the Rogue's Spell DC, and the window closed after.
 * - Poisoner and Master Poisoner (the fix pass): the second batch asked after a success with a higher recipe tier
 *   greyed in words (D-2583), Master Poisoner's Boon and its 1 more dose, and the door's own refusal of a higher
 *   second batch.
 *
 * Run alone with `QUENCH_BATCH=azeroth-rpg.rogue-rework`. Every document a test makes is deleted in `after`.
 */

import { cleanup, dialogFor, drainAreaWork, give, giveTurn, made, makeCharacter, makeNpc, openSheet, pinDie, settle, warnings } from "./fixtures.mjs";
import { castFromSheet, chooser, fightWith, pick, pressCard, sceneWith, tokenOf, turnForward, until } from "./quench-chronomancer-common.mjs";
import { resistOn } from "./quench-witch-hunter-common.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";
import { conceal } from "../effects/stealth.mjs";
import { sunderedChanges } from "../rules/maneuvers.mjs";
import { resistRecordOn } from "../rules/resisted.mjs";
import { ESCAPE_FLAG } from "../rules/escapes.mjs";
import { EXPOSE_FLAG, MADE_DOSE_FLAG, POISONS_KNOWN_FLAG, SLICE_FLAG } from "../rules/rogue-rework.mjs";

const poolOf = (actor, name) => actor.poolSnapshot().find(p => p.name === name) ?? null;
const featureNamed = (actor, name) => actor.items.find(i => i.type === "feature" && i.name === name) ?? null;
const talentNamed = (actor, name) => actor.items.find(i => i.type === "talent" && i.name === name) ?? null;
const itemNamed = (actor, name) => actor.items.find(i => i.name === name) ?? null;
const flagsOf = message => message?.flags?.["azeroth-rpg"] ?? {};

/** Set a pool to a value - AFTER a fight starts, which begins every Momentum pool at 0. */
async function setPool(actor, name, value) {
  const pool = await until(() => poolOf(actor, name), `${actor.name}'s ${name}`);
  await actor.updatePool({ itemId: pool.itemId, kind: pool.kind, value });
  await until(() => poolOf(actor, name).value === value, `${value} ${name}`);
}

/** A Rogue at a level with these talents taken, a Dagger in hand. */
async function rogueAt(name, { level = 9, ranks = {}, weapons = ["Dagger"], race = null } = {}) {
  const rogue = await makeCharacter({ name, ...(race ? { race } : {}), classes: [["Rogue", level]], weapons, abilities: { dex: 16, int: 14 } });
  for (const n of weapons) {
    const item = await until(() => itemNamed(rogue, n), `${n} held`);
    await item.update({ "system.equipped": true });
    await until(() => rogue.items.get(item.id)?.system?.equipped === true, `${n} equipped`);
  }
  await until(() => featureNamed(rogue, "Finisher"), "the Finisher granted");
  for (const [talent, rank] of Object.entries(ranks)) {
    const t = await until(() => talentNamed(rogue, talent), `${talent} on the sheet`);
    await t.update({ "system.taken": rank });
    await until(() => talentNamed(rogue, talent)?.system?.taken === rank, `${talent} at rank ${rank}`);
  }
  await settle();
  return rogue;
}

/** The attack cards this actor posted after `before` (a set of message ids), oldest first. */
const newCards = (actor, before) => game.messages.contents
  .filter(m => !before.has(m.id) && flagsOf(m).kind === "attack" && ChatMessage.getSpeakerActor(m.speaker)?.id === actor.id)
  .sort((a, b) => a.timestamp - b.timestamp);

/**
 * **AN ATTACK FROM THE SHEET**: the Combat tab's own attack button, the roll dialog's finisher radio named (or none),
 * the die pinned, the dialog's Roll pressed. Answers the first roll's card once every card has landed.
 */
async function attackFromSheet(actor, weapon, { target, finisher = null, face = 18, inspect = null } = {}) {
  canvas.tokens.setTargets([tokenOf(target).id]);
  const was = game.settings.get("azeroth-rpg", ROLL_DIALOG_SETTING);
  await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "always");
  const before = new Set(game.messages.map(m => m.id));
  try {
    const sheet = await openSheet(actor);
    sheet.changeTab("combat", "primary");
    await settle();
    const control = sheet.element.querySelector(`section[data-tab="combat"] .azeroth-weapon[data-item-id="${weapon.id}"] [data-action="rollAttack"]`);
    if (!control) throw new Error(`the sheet draws no attack for ${weapon.name}`);
    control.click();
    const dialog = await dialogFor(actor, 10000);
    if (!dialog) throw new Error("the attack dialog did not open");
    const form = () => dialog.element.querySelector("form") ?? dialog.element;
    if (inspect) await inspect(form());
    if (finisher) {
      const radio = form().querySelector(`input[name="finisherPick"][value="${finisher}"]`);
      if (!radio) throw new Error(`the dialog draws no ${finisher} line`);
      if (radio.disabled) throw new Error(`the ${finisher} line is greyed`);
      radio.checked = true;
      radio.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const unpin = pinDie(face);
    // What the doors said, for a refusal's words in the failure (a card that never comes is otherwise silent).
    const said = [];
    const held = { warn: ui.notifications.warn, error: ui.notifications.error, info: ui.notifications.info };
    for (const k of Object.keys(held)) ui.notifications[k] = (m, ...rest) => { said.push(`${k}: ${m}`); return held[k].call(ui.notifications, m, ...rest); };
    try {
      const roll = dialog.element.querySelector('button[data-action="roll"]');
      if (!roll) throw new Error(`the dialog draws no Roll: ${[...dialog.element.querySelectorAll("button")].map(b => b.dataset.action ?? b.textContent.trim()).join(", ")}`);
      // A Rogue of level 5 or more holds Extra Attack, and the dialog asks which weapon makes the second roll.
      const extra = dialog.element.querySelector('select[name="extraWeapon"]');
      if (extra && !extra.value) {
        const first = [...extra.options].find(o => o.value && !o.disabled);
        if (first) { extra.value = first.value; extra.dispatchEvent(new Event("change", { bubbles: true })); }
      }
      await until(() => !roll.disabled, "the Roll button enabled", 5000);
      roll.click();
      try {
        await until(() => newCards(actor, before).length > 0, "the attack's card", 20000);
      } catch (err) {
        const recent = game.messages.contents.filter(m => !before.has(m.id)).map(m => `${flagsOf(m).kind ?? "?"}/${m.speaker?.alias ?? ""}`);
        throw new Error(`${err.message}; said: [${said.join(" | ")}]; new messages: [${recent.join(", ")}]; dialog open: ${dialog.rendered}`);
      }
      // Extra Attack's second roll posts its own card straight after; let it land.
      let n = -1;
      for (let i = 0; i < 40 && n !== newCards(actor, before).length; i++) {
        n = newCards(actor, before).length;
        await new Promise(r => setTimeout(r, 400));
      }
    } finally {
      unpin();
      for (const k of Object.keys(held)) ui.notifications[k] = held[k];
    }
    await settle();
    const cards = newCards(actor, before);
    for (const c of cards) made.push(c);
    return { card: cards[0], cards };
  } finally {
    await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, was);
  }
}

/** Press a button the card draws in the chat log, the die pinned and the dialog skipped. */
async function pressOnCard(message, selector, { face = null } = {}) {
  const button = await until(() => document.querySelector(`#chat [data-message-id="${message.id}"] ${selector}`)
    ?? document.querySelector(`[data-message-id="${message.id}"] ${selector}`), `the card's ${selector}`);
  const was = game.settings.get("azeroth-rpg", ROLL_DIALOG_SETTING);
  await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "skip");
  const unpin = face ? pinDie(face) : () => {};
  // The pin is held until the press has posted a rolled message (the fix pass: a 300 ms pin ran out under load
  // before the Resist rolled, and Kidney Shot's ghoul rolled a free die and passed), ten seconds at most.
  const before = new Set(game.messages.map(m => m.id));
  try {
    button.click();
    await new Promise(r => setTimeout(r, 300));
    if (face) {
      await until(() => game.messages.contents.some(m => !before.has(m.id) && m.rolls?.length), "the press's roll", 10000)
        .catch(() => null);
    }
  } finally {
    unpin();
  }
  return { button, release: () => game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, was) };
}

export function rogueReworkBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("The Rogue rework (0.20.0)", function () {
    let restore = null;
    let wasViewing = null;
    before(async function () {
      this.timeout(30000);
      restore = game.settings.get("azeroth-rpg", ROLL_DIALOG_SETTING);
      wasViewing = game.scenes.active ?? canvas?.scene ?? null;
    });
    after(async function () {
      this.timeout(180000);
      canvas?.tokens?.setTargets?.([]);
      for (const app of [...foundry.applications.instances.values()]) {
        const id = app.element?.id ?? "";
        if (id.startsWith("azeroth-roll-") || id.startsWith("azeroth-choose-") || id.startsWith("azeroth-poison-craft-")) await app.close().catch(() => {});
      }
      if (restore !== null) await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, restore);
      for (const doc of made.filter(d => d instanceof Combat)) await doc.delete().catch(() => {});
      if (wasViewing && !wasViewing.name?.startsWith("ZZ ")) await wasViewing.view().catch(() => {});
      await drainAreaWork();
      for (const doc of made.filter(d => d instanceof Scene)) await doc.delete().catch(() => {});
      await cleanup();
    });

    it("SPRINT: the first Move of a fight's first turn spends no Half-Action, and the next one does", async function () {
      this.timeout(180000);
      const rogue = await rogueAt("ZZ Rework Sprinter", { level: 3 });
      const foe = await makeNpc("Plagued Ghoul");
      await sceneWith([{ actor: rogue, x: 1000, y: 1000 }, { actor: foe, x: 3000, y: 2000, side: "hostile" }]);
      const combat = await fightWith([rogue, foe]);
      const me = combat.combatants.find(c => c.actorId === rogue.id);
      if (combat.combatant?.id !== me.id) await turnForward(combat, rogue);
      await until(() => me.budget?.halfActions === 2 && me.budget?.freeMove === 1, "a fresh turn holding Sprint's free Move");
      const token = tokenOf(rogue).document;
      const squares = Math.floor(rogue.system.speed / 5);
      assert.isTrue(await token.move({ x: 1000 + squares * 100, y: 1000 }), "the first Move was refused");
      await until(() => me.budget.freeMove === 0, "the free Move spent");
      assert.equal(me.budget.halfActions, 2, "Sprint's Move cost a Half-Action");
      assert.isTrue(await token.move({ x: 1000 + squares * 200, y: 1000 }), "the second Move was refused");
      await until(() => me.budget.halfActions === 1, "the second Move charged");
    });

    it("EVASION: a passed Reflex Test on a card whose damage halves lands nothing, said on the card; a failed one lands the whole", async function () {
      this.timeout(240000);
      const rogue = await rogueAt("ZZ Rework Evader", { level: 7 });
      const mage = await makeCharacter({ name: "ZZ Rework Evasion Mage", classes: [["Mage", 9]], spells: ["Flame Burst"], abilities: { int: 18 } });
      await until(() => featureNamed(rogue, "Evasion"), "Evasion granted at level 7");
      await sceneWith([{ actor: mage, x: 1000, y: 1000 }, { actor: rogue, x: 1500, y: 1000, side: "hostile" }]);
      const apply = async face => {
        await setPool(mage, "mana", poolOf(mage, "mana").max);
        let card = null;
        const refused = await warnings(async () => { card = await castFromSheet(mage, "Flame Burst", { targets: [tokenOf(rogue)] }); });
        assert.ok(card, `Flame Burst posted no card: ${refused.join(" | ")}`);
        const row = flagsOf(card).targets?.findIndex(t => t.tokenId === tokenOf(rogue).id) ?? -1;
        assert.isAtLeast(row, 0, "the card names the Rogue");
        await resistOn(card, row, face);
        const recorded = () => resistRecordOn(flagsOf(game.messages.get(card.id)).resists ?? null, flagsOf(card).targets[row]);
        await until(() => typeof recorded()?.success === "boolean", "the card's record of the Test");
        assert.equal(recorded().success, face === 20, "the pinned Test came out the other way");
        const before = rogue.system.health.value;
        const said = await warnings(async () => {
          const { release } = await pressCard(game.messages.get(card.id), `button[data-action="applyDamage"][data-target-index="${row}"]`);
          await release();
          if (face === 20) await new Promise(r => setTimeout(r, 1500));
          else await until(() => rogue.system.health.value < before, "the damage applied");
        });
        const words = document.querySelector(`[data-message-id="${card.id}"] .azeroth-card-resisted`)?.textContent ?? "";
        return { lost: before - rogue.system.health.value, said: said.join(" "), words };
      };
      const passed = await apply(20);
      assert.equal(passed.lost, 0, "Evasion's holder took damage on a passed Reflex Test");
      assert.include(passed.words, game.i18n.localize("AZEROTH.Rogue.Evasion.Card"), "the card does not say Evasion spared it");
      const failed = await apply(1);
      assert.isAbove(failed.lost, 0, "a failed Test landed nothing");
      assert.notInclude(failed.words, game.i18n.localize("AZEROTH.Rogue.Evasion.Card"));
    });

    it("FINISHERS: the dialog draws a line a finisher, the unknown greyed in words, and the Combat tab lists what is known", async function () {
      this.timeout(240000);
      const rogue = await rogueAt("ZZ RR Lines");
      const ghoul = await makeNpc("Plagued Ghoul");
      await sceneWith([{ actor: rogue, x: 1000, y: 1000 }, { actor: ghoul, x: 1100, y: 1000, side: "hostile" }]);
      const combat = await fightWith([rogue, ghoul]);
      await giveTurn(combat, rogue);
      await setPool(rogue, "comboPoints", 0);
      const sheet = await openSheet(rogue);
      sheet.changeTab("combat", "primary");
      await settle();
      const panel = await until(() => sheet.element.querySelector("[data-rogue-finishers]"), "the Finishers panel");
      assert.isNull(panel.querySelector('[data-finisher="kidneyShot"].is-unknown'), "Kidney Shot drawn unknown at level 9");
      assert.ok(panel.querySelector('[data-finisher="exposeArmor"].is-unknown'), "Expose Armor not greyed at level 9");
      const dagger = itemNamed(rogue, "Dagger");
      // At 0 Combo Points every line is greyed with its reason; read it, then dismiss the dialog by rolling no finisher.
      let lines = null;
      await attackFromSheet(rogue, dagger, { target: ghoul, inspect: form => {
        lines = [...form.querySelectorAll('input[name="finisherPick"]')].map(r => ({ value: r.value, disabled: r.disabled,
          reason: r.closest("label")?.nextElementSibling?.classList?.contains("azeroth-dialog-rider-reason") ? r.closest("label").nextElementSibling.textContent.trim() : null }));
      } });
      assert.deepEqual(lines.map(l => l.value), ["", "eviscerate", "sliceAndDice", "kidneyShot", "exposeArmor", "rupture", "shackle"]);
      assert.isTrue(lines.filter(l => l.value).every(l => l.disabled), "a line was open at 0 Combo Points");
      assert.equal(lines.find(l => l.value === "eviscerate").reason, game.i18n.localize("AZEROTH.Finisher.Line.noPoints"));
      assert.equal(lines.find(l => l.value === "exposeArmor").reason, game.i18n.localize("AZEROTH.Finisher.Line.unknown"));
    });

    it("EVISCERATE: X more damage on the hit, and the points spent; RUPTURE and SHACKLE from their own lines", async function () {
      this.timeout(420000);
      // Shackle is the Night Elf's Warden branch, a Legacy tree the Rogue is given with that people.
      const rogue = await rogueAt("ZZ RR Finishing", { race: "Night Elf", ranks: { Rupture: 1, Shackle: 1 } });
      const ghoul = await makeNpc("Plagued Ghoul");
      await ghoul.update({ "system.health.value": 200, "system.health.max": 200 });
      await sceneWith([{ actor: rogue, x: 1000, y: 1000 }, { actor: ghoul, x: 1100, y: 1000, side: "hostile" }]);
      const combat = await fightWith([rogue, ghoul]);
      const dagger = itemNamed(rogue, "Dagger");
      const damageOf = card => flagsOf(card).damageByTarget?.[0]?.damage ?? null;
      // One attack first, so nothing the fight's first attack carries sits on either of the two compared.
      await giveTurn(combat, rogue);
      await attackFromSheet(rogue, dagger, { target: ghoul });
      await setPool(rogue, "comboPoints", 3);
      const plain = (await attackFromSheet(rogue, dagger, { target: ghoul })).card;
      await turnForward(combat, ghoul);
      await turnForward(combat, rogue);
      await setPool(rogue, "comboPoints", 3);
      const { card } = await attackFromSheet(rogue, dagger, { target: ghoul, finisher: "eviscerate" });
      const row = card.rolls[0].options.provenance.find(p => p.label === "AZEROTH.Card.FinisherSpent");
      assert.equal(row?.value, 3, "the card names no 3 more damage from the Finisher");
      assert.isNumber(damageOf(plain));
      assert.equal(damageOf(card) - damageOf(plain), 3, "Eviscerate at X 3 did not deal 3 more than the same blow without it");
      // The three are spent on the hit; what stands is what that hit built (05 §11's gain and the Dagger's Fast), which
      // its card records. Unspent, the pool would stand at its cap of 5.
      const built = (flagsOf(card).momentumOnMiss ?? []).filter(b => b.pool === "comboPoints").reduce((n, b) => n + b.amount, 0);
      assert.isBelow(built, 5, "the hit alone fills the pool: the case proves nothing");
      assert.equal(poolOf(rogue, "comboPoints").value, built, "the three spent, and what the hit built");

      await setPool(rogue, "comboPoints", 4);
      const cut = (await attackFromSheet(rogue, dagger, { target: ghoul, finisher: "rupture" })).card;
      const bleed = await until(() => ghoul.effects.find(e => e.statuses?.has("bleeding")), "Rupture's Bleeding");
      assert.equal(bleed.getFlag("azeroth-rpg", "value"), 4, "Rupture's Bleeding is not X");
      assert.notOk(cut.rolls[0].options.provenance.find(p => p.label === "AZEROTH.Card.FinisherSpent"), "Rupture's points were also added to the damage");

      await turnForward(combat, ghoul);
      await turnForward(combat, rogue);
      await setPool(rogue, "comboPoints", 2);
      await attackFromSheet(rogue, dagger, { target: ghoul, finisher: "shackle" });
      const held = await until(() => ghoul.effects.find(e => e.statuses?.has("entangled")), "Shackle's Entangled");
      assert.deepInclude({ value: held.duration?.value, units: held.duration?.units }, { value: 2, units: "rounds" }, "Shackle holds other than a round a point");
      const escape = held.getFlag("azeroth-rpg", ESCAPE_FLAG);
      assert.deepInclude({ on: escape?.on, resilience: escape?.resilience, dc: escape?.dc, banes: escape?.banes },
        { on: "action", resilience: "reflex", dc: rogue.system.spellDC, banes: 0 }, "Shackle's way out is not an action and a Reflex Test at the Spell DC");
    });

    it("KIDNEY SHOT: a Resist row on the card; a failure takes the Reaction and Slows at X 3, Stuns at X 4, and never Stuns a Boss", async function () {
      this.timeout(360000);
      const rogue = await rogueAt("ZZ RR Kidney");
      const ghoul = await makeNpc("Plagued Ghoul");
      const second = await makeNpc("Plagued Ghoul");
      const boss = await makeNpc("Plagued Ghoul");
      await boss.update({ name: "ZZ RR Boss Ghoul", "system.weightClass": "boss" });
      await sceneWith([{ actor: rogue, x: 1000, y: 1000 }, { actor: ghoul, x: 1100, y: 1000, side: "hostile" },
        { actor: second, x: 1000, y: 1100, side: "hostile" }, { actor: boss, x: 900, y: 1000, side: "hostile" }]);
      const combat = await fightWith([rogue, ghoul, second, boss]);
      const dagger = itemNamed(rogue, "Dagger");

      await giveTurn(combat, rogue);
      await setPool(rogue, "comboPoints", 3);
      const { card } = await attackFromSheet(rogue, dagger, { target: ghoul, finisher: "kidneyShot" });
      assert.equal(flagsOf(card).kidneyShots?.[0]?.x, 3, "the card recorded no Kidney Shot at X 3");
      const { release } = await pressOnCard(card, '[data-action="resistTest"][data-purpose="kidney"]', { face: 1 });
      try {
        await until(() => ghoul.statuses.has("slowed"), "the ghoul Slowed");
        await until(() => combat.getCombatantsByActor(ghoul)[0].budget?.reactions === 0, "the ghoul's Reaction gone");
        assert.isFalse(ghoul.statuses.has("stunned"), "X 3 Stunned");
      } finally { await release(); }

      await setPool(rogue, "comboPoints", 4);
      const four = (await attackFromSheet(rogue, dagger, { target: second, finisher: "kidneyShot" })).card;
      const r4 = await pressOnCard(four, '[data-action="resistTest"][data-purpose="kidney"]', { face: 1 });
      try {
        await until(() => second.statuses.has("stunned"), "X 4 Stunned");
      } finally { await r4.release(); }

      // A new turn for the Boss case: two Attacks were this turn's.
      await giveTurn(combat, boss);
      await giveTurn(combat, rogue);
      await setPool(rogue, "comboPoints", 5);
      const onBoss = (await attackFromSheet(rogue, dagger, { target: boss, finisher: "kidneyShot" })).card;
      const rb = await pressOnCard(onBoss, '[data-action="resistTest"][data-purpose="kidney"]', { face: 1 });
      try {
        await until(() => boss.statuses.has("slowed"), "the Boss Slowed");
        await new Promise(r => setTimeout(r, 500));
        assert.isFalse(boss.statuses.has("stunned"), "a Boss was Stunned by Kidney Shot");
      } finally { await rb.release(); }
    });

    it("GHOSTLY STRIKE: a Kidney Shot made hidden gives the Test a Bane, named", async function () {
      this.timeout(240000);
      const rogue = await rogueAt("ZZ RR Ghostly", { ranks: { "Ghostly Strike": 1 } });
      const ghoul = await makeNpc("Plagued Ghoul");
      await sceneWith([{ actor: rogue, x: 1000, y: 1000 }, { actor: ghoul, x: 1100, y: 1000, side: "hostile" }]);
      const combat = await fightWith([rogue, ghoul]);
      await giveTurn(combat, rogue);
      await setPool(rogue, "comboPoints", 3);
      await conceal(rogue);
      const { card } = await attackFromSheet(rogue, itemNamed(rogue, "Dagger"), { target: ghoul, finisher: "kidneyShot" });
      assert.deepEqual(flagsOf(card).kidneyShots?.[0]?.banesBy, ["Ghostly Strike"], "the hidden Kidney Shot recorded no Bane");
      // The creature's Resist, pressed on the card with the dialog open: the Bane is a named automatic line.
      const before = new Set(game.messages.map(m => m.id));
      const was = game.settings.get("azeroth-rpg", ROLL_DIALOG_SETTING);
      await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "always");
      try {
        const button = await until(() => document.querySelector(`[data-message-id="${card.id}"] [data-action="resistTest"][data-purpose="kidney"]`), "the card's Kidney Shot Resist");
        button.click();
        const dialog = await dialogFor(ghoul, 10000);
        assert.ok(dialog, "the Resist opened no roll dialog");
        assert.include(dialog.element.textContent, "Ghostly Strike", "the Resist's dialog does not name Ghostly Strike's Bane");
        const unpin = pinDie(15);
        try {
          dialog.element.querySelector('button[data-action="roll"]').click();
          const resist = await until(() => game.messages.contents.find(m => !before.has(m.id) && m.rolls?.length), "the Resist card");
          made.push(resist);
          assert.isAtLeast(Number(resist.rolls[0].options?.banes ?? 0), 1, "the Resist rolled without Ghostly Strike's Bane");
        } finally { unpin(); }
      } finally { await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, was); }
    });

    it("SLICE AND DICE: the laid effect adds 1 to the weapon lane, and Extra Attack's second roll builds Combo Points while it lasts", async function () {
      this.timeout(300000);
      const rogue = await rogueAt("ZZ RR Slice");
      const ghoul = await makeNpc("Plagued Ghoul");
      await ghoul.update({ "system.health.value": 200, "system.health.max": 200 });
      await sceneWith([{ actor: rogue, x: 1000, y: 1000 }, { actor: ghoul, x: 1100, y: 1000, side: "hostile" }]);
      const combat = await fightWith([rogue, ghoul]);
      await giveTurn(combat, rogue);
      const lane = () => Number(rogue.system.damageBonus?.attack?.all ?? 0);
      const base = lane();
      await setPool(rogue, "comboPoints", 2);
      const { cards } = await attackFromSheet(rogue, itemNamed(rogue, "Dagger"), { target: ghoul, finisher: "sliceAndDice" });
      assert.isAtLeast(cards.length, 2, "Extra Attack's second roll posted no card");
      const effect = await until(() => rogue.effects.find(e => e.getFlag("azeroth-rpg", SLICE_FLAG)), "Slice and Dice laid");
      assert.equal(lane(), base + 1, "the weapon lane did not rise by 1");
      assert.ok(effect.duration?.rounds || effect.duration?.value, "Slice and Dice carries no span");
      // The next Attack: the second roll builds Combo Points now (05 §11 gives it none otherwise).
      await setPool(rogue, "comboPoints", 0);
      const next = await attackFromSheet(rogue, itemNamed(rogue, "Dagger"), { target: ghoul });
      assert.isAtLeast(next.cards.length, 2);
      // The second roll's card records what it built (`momentumOnMiss`, the hit's withdrawal record).
      const built = (flagsOf(next.cards[1]).momentumOnMiss ?? []).filter(b => b.pool === "comboPoints");
      assert.isAtLeast(built.reduce((n, b) => n + b.amount, 0), 1, "the second roll built no Combo Points under Slice and Dice");
    });

    it("EXPOSE ARMOR: half of X at every location for a minute, never adding to Sunder", async function () {
      this.timeout(240000);
      const rogue = await rogueAt("ZZ RR Expose", { level: 17 });
      const ghoul = await makeNpc("Plagued Ghoul");
      await ghoul.update({ "system.ap.body": 6, "system.ap.head": 6, "system.ap.limb": 6, "system.health.value": 200, "system.health.max": 200 });
      await sceneWith([{ actor: rogue, x: 1000, y: 1000 }, { actor: ghoul, x: 1100, y: 1000, side: "hostile" }]);
      const combat = await fightWith([rogue, ghoul]);
      await giveTurn(combat, rogue);
      const ap = () => [ghoul.system.ap.body, ghoul.system.ap.head, ghoul.system.ap.limb];
      const before = ap();
      await setPool(rogue, "comboPoints", 3);
      await attackFromSheet(rogue, itemNamed(rogue, "Dagger"), { target: ghoul, finisher: "exposeArmor" });
      const exposed = await until(() => ghoul.effects.find(e => e.getFlag("azeroth-rpg", EXPOSE_FLAG)), "Expose Armor laid");
      assert.deepEqual(ap(), before.map(n => n - 2), "X 3 took other than 2 at every location");
      // A minute in a fight is ten rounds (`durations.mjs#minuteSpan`).
      assert.deepInclude({ value: exposed.duration?.value, units: exposed.duration?.units }, { value: 10, units: "rounds" }, "not a minute");
      // A Sunder of 3 takes more than Expose's 2: the two never add, so the greater stands.
      const [sunder] = await ghoul.createEmbeddedDocuments("ActiveEffect", [{
        name: "ZZ Sundered", img: "icons/svg/downgrade.svg", flags: { "azeroth-rpg": { sundered: true } },
        system: { changes: sunderedChanges(3) }
      }]);
      await until(() => ap().every((n, i) => n === before[i] - 3), "Sunder 3 and Expose 2 taking 3, not 5");
      await sunder.delete();
      await until(() => ap().every((n, i) => n === before[i] - 2), "Expose's 2 back once the Sunder ended");
    });

    it("TRICKS OF THE TRADE: the hit's card sells one ally a Boon on its next attack at that creature, 2 Energy, once a round", async function () {
      this.timeout(300000);
      const rogue = await rogueAt("ZZ RR Tricks");
      const ally = await makeCharacter({ name: "ZZ RR Tricks Ally", classes: [["Warrior", 3]], weapons: ["Longsword"] });
      const ghoul = await makeNpc("Plagued Ghoul");
      await ghoul.update({ "system.health.value": 200, "system.health.max": 200 });
      await sceneWith([{ actor: rogue, x: 1000, y: 1000 }, { actor: ally, x: 1000, y: 1100 }, { actor: ghoul, x: 1100, y: 1000, side: "hostile" }]);
      const combat = await fightWith([rogue, ally, ghoul]);
      await giveTurn(combat, rogue);
      await setPool(rogue, "energy", 10);
      const { card } = await attackFromSheet(rogue, itemNamed(rogue, "Dagger"), { target: ghoul });
      assert.isTrue(card.rolls[0].outcome.success, "the pinned attack missed");
      const before = new Set(game.messages.map(m => m.id));
      const pressed = await pressOnCard(card, '[data-action="rogueCard"][data-rogue="tricks"]');
      await pressed.release();
      const laid = await until(() => (ally.getFlag("azeroth-rpg", "nextAttack") ?? []).find(e => e.source === "tricks-of-the-trade"), "the ally's promise");
      assert.equal(laid.boons, 1);
      assert.equal(laid.targetKey, tokenOf(ghoul).id, "the promise is not held to the creature struck");
      await until(() => poolOf(rogue, "energy").value === 8, "2 Energy spent");
      const given = await until(() => game.messages.contents.find(m => !before.has(m.id) && flagsOf(m).kind === "rogueTricks"), "the public card");
      made.push(given);
      // A second press on the same card is refused in words and spends nothing.
      const said = await warnings(async () => { const again = await pressOnCard(card, '[data-action="rogueCard"][data-rogue="tricks"]'); await again.release(); await settle(); });
      assert.isNotEmpty(said, "a second press was not refused in words");
      assert.equal(poolOf(rogue, "energy").value, 8, "the refused press spent Energy");
      // The ally's next attack at the ghoul takes the Boon, named on its card.
      const unpin = pinDie(15);
      let hit = null;
      try {
        const sword = itemNamed(ally, "Longsword");
        hit = await game.system.azeroth.workflows.rollTest({
          actor: ally, kind: "attack", dc: 5, title: sword.name, weaponId: sword.id, traits: [], budget: "none",
          damage: { rating: 3, kind: "physical", weaponRating: 3 }, strike: { rangeKind: "melee" },
          targets: [{ tokenId: tokenOf(ghoul).id, sceneId: canvas.scene.id, actorId: ghoul.id, name: ghoul.name, defense: 10,
            apByLocation: { body: 0, head: 0, limb: 0 }, absent: [], wardBySchool: {}, schoolArmor: {}, immune: [], vulnerable: [],
            statuses: [], conditions: {}, size: null, swarm: false, creatureType: null, acted: null, health: { value: 200, max: 200 } }]
        });
      } finally { unpin(); }
      made.push(hit);
      assert.include((hit.rolls[0].options.provenance ?? []).map(p => p.label), "Tricks of the Trade", "the ally's card does not name the Boon");
      await until(() => !(ally.getFlag("azeroth-rpg", "nextAttack") ?? []).some(e => e.source === "tricks-of-the-trade"), "the promise taken");
    });

    it("TRICKS GIVEN BACK: a promise that cannot be laid returns the Energy, the round's use and the card's press, in words", async function () {
      this.timeout(300000);
      const rogue = await rogueAt("ZZ RR Tricks Back");
      const ally = await makeCharacter({ name: "ZZ RR Tricks Back Ally", classes: [["Warrior", 3]] });
      const ghoul = await makeNpc("Plagued Ghoul");
      await ghoul.update({ "system.health.value": 200, "system.health.max": 200 });
      await sceneWith([{ actor: rogue, x: 1000, y: 1000 }, { actor: ally, x: 1000, y: 1100 }, { actor: ghoul, x: 1100, y: 1000, side: "hostile" }]);
      const combat = await fightWith([rogue, ally, ghoul]);
      await giveTurn(combat, rogue);
      await setPool(rogue, "energy", 10);
      const { card } = await attackFromSheet(rogue, itemNamed(rogue, "Dagger"), { target: ghoul });
      const before = new Set(game.messages.map(m => m.id));
      // The ally's document refuses the write once, as a client that lost the server would.
      const holder = tokenOf(ally).actor;
      let asked = 0;
      holder.setFlag = async () => { asked += 1; throw new Error("ZZ the write failed"); };
      let said = [];
      try {
        said = await warnings(async () => {
          const pressed = await pressOnCard(card, '[data-action="rogueCard"][data-rogue="tricks"]');
          await until(() => asked > 0 && poolOf(rogue, "energy").value === 10, "the Energy given back");
          await until(() => flagsOf(game.messages.get(card.id)).pressed?.tricks !== true, "the card's press given back");
          await settle();
          await pressed.release();
        });
      } finally { delete holder.setFlag; }
      assert.include(said, game.i18n.format("AZEROTH.Rogue.Tricks.Refunded", { name: holder.name, rogue: rogue.name, n: 2 }), "the give-back was not said in words");
      assert.notOk(game.messages.contents.find(m => !before.has(m.id) && flagsOf(m).kind === "rogueTricks"), "a card was posted for a promise never laid");
      assert.notOk((ally.getFlag("azeroth-rpg", "nextAttack") ?? []).find(e => e.source === "tricks-of-the-trade"));
      // Everything came back, so the same card sells it now.
      const again = await pressOnCard(card, '[data-action="rogueCard"][data-rogue="tricks"]');
      await again.release();
      await until(() => (ally.getFlag("azeroth-rpg", "nextAttack") ?? []).find(e => e.source === "tricks-of-the-trade"), "the promise laid at the second press");
      await until(() => poolOf(rogue, "energy").value === 8, "2 Energy spent at the second press");
    });

    it("POISON CRAFT: refused before a rest, the window after one, Learn poisons, the roll dialog, the doses at the Spell DC", async function () {
      this.timeout(300000);
      const rogue = await makeCharacter({ name: "ZZ RR Poisons", classes: [["Rogue", 3]], abilities: { dex: 16, int: 16 } });
      const feature = await until(() => featureNamed(rogue, "Poison Craft"), "Poison Craft granted");
      const sheet = await openSheet(rogue);
      sheet.changeTab("combat", "primary");
      await settle();
      const useControl = () => sheet.element.querySelector(`[data-item-id="${feature.id}"] [data-action="useFeature"]`);
      assert.ok(useControl(), "the sheet draws no Use for Poison Craft");
      // Before a rest: refused in words.
      const said = await warnings(async () => { useControl().click(); await settle(); });
      assert.include(said.join(" "), rogue.name, "Poison Craft opened with no rest behind it");
      // A Short Rest opens the window's door; the sheet's Use opens it.
      assert.ok(await rogue.shortRest({ food: await give(rogue, "Rations, one day") }), "the rest was refused");
      await settle();
      useControl().click();
      const app = await until(() => foundry.applications.instances.get(`azeroth-poison-craft-${rogue.id}`)?.rendered
        ? foundry.applications.instances.get(`azeroth-poison-craft-${rogue.id}`) : null, "the Poison Craft window");
      assert.ok(app.element.querySelector(".azeroth-poison-craft-kit"), "no kit and nothing said");
      // Learn poisons: the one chooser, two of tier 1 ticked.
      app.element.querySelector('[data-action="poisonLearn"]').click();
      const choose = await chooser(feature);
      const boxes = [...choose.element.querySelectorAll('input[name="choice"]:not([disabled])')].slice(0, 2);
      assert.lengthOf(boxes, 2, "the chooser offers fewer than two tier 1 poisons");
      for (const b of boxes) { b.checked = true; b.dispatchEvent(new Event("change", { bubbles: true })); }
      choose.element.querySelector('button[data-action="choose"]').click();
      const known = await until(() => (rogue.getFlag("azeroth-rpg", POISONS_KNOWN_FLAG) ?? []).length === 2 ? rogue.getFlag("azeroth-rpg", POISONS_KNOWN_FLAG) : null, "two poisons known");
      // No kit: every row greyed, its reason in words.
      await until(() => app.element.querySelectorAll('input[name="poison"]').length === 2, "the two rows");
      assert.isTrue([...app.element.querySelectorAll('input[name="poison"]')].every(r => r.disabled), "a row open with no kit");
      assert.ok(app.element.querySelector(".azeroth-dialog-rider-reason"), "the refusal is not said beside the row");
      // With the kit, the row opens.
      await give(rogue, "Poisoner's kit");
      await app.render();
      await until(() => app.element.querySelector(`input[name="poison"][value="${known[0]}"]:not([disabled])`), "the row open with the kit");
      const radio = app.element.querySelector(`input[name="poison"][value="${known[0]}"]`);
      radio.checked = true;
      radio.dispatchEvent(new Event("change", { bubbles: true }));
      await until(() => !app.element.querySelector(".azeroth-poison-craft-submit")?.disabled, "Make poison enabled");
      const held = rogue.items.filter(i => i.system?.identifier === known[0]).reduce((n, i) => n + (i.system.quantity ?? 1), 0);
      app.element.querySelector(".azeroth-poison-craft-submit").click();
      // The roll dialog always opens.
      const dialog = await dialogFor(rogue, 10000);
      assert.ok(dialog, "the Poison Test opened no roll dialog");
      const unpin = pinDie(20);
      try {
        dialog.element.querySelector('button[data-action="roll"]').click();
        await until(() => rogue.items.some(i => i.getFlag("azeroth-rpg", MADE_DOSE_FLAG)), "the doses made");
      } finally { unpin(); }
      const dose = rogue.items.find(i => i.getFlag("azeroth-rpg", MADE_DOSE_FLAG));
      assert.equal(dose.system.identifier, known[0]);
      assert.isAtLeast(dose.system.quantity, 2, "a success made fewer than 2 doses");
      assert.equal(rogue.items.filter(i => i.system?.identifier === known[0]).reduce((n, i) => n + (i.system.quantity ?? 1), 0) - held, dose.system.quantity);
      assert.equal(dose.getFlag("azeroth-rpg", MADE_DOSE_FLAG).spellDc, rogue.system.spellDC);
      if (dose.system.use?.resist) assert.isAtLeast(dose.system.use.resist.dc, rogue.system.spellDC, "the dose's DC is below the Rogue's Spell DC");
      const card = await until(() => game.messages.contents.find(m => flagsOf(m).kind === "poisonCraft" && ChatMessage.getSpeakerActor(m.speaker)?.id === rogue.id), "the Poison Test's card");
      made.push(card);
      await until(() => !app.rendered, "the window closed");
      // The window is spent: the Use is refused again until the next rest.
      const again = await warnings(async () => { useControl().click(); await settle(); });
      assert.isNotEmpty(again, "a second batch opened in the same rest");
    });

    it("POISONER and MASTER POISONER: a success asks a second batch with a higher recipe tier greyed in words; Master Poisoner's Boon and dose; the door refuses a higher second batch", async function () {
      this.timeout(300000);
      const rogue = await rogueAt("ZZ RR Poisoner", { level: 14, ranks: { "Master Poisoner": 1 } });
      const feature = await until(() => featureNamed(rogue, "Poison Craft"), "Poison Craft granted");
      const poisoner = await until(() => featureNamed(rogue, "Poisoner"), "Poisoner granted");
      await give(rogue, "Poisoner's kit");
      const { learnPoisons, makePoisons, poisonCraftFacts } = await import("../effects/rogue-rework.mjs");
      const { dosesFor } = await import("../rules/poison-craft.mjs");
      const facts = await poisonCraftFacts(rogue);
      const low = facts.catalogue.find(p => p.tier === 1);
      const high = facts.catalogue.find(p => p.tier === 2);
      assert.ok(low && high, "08 holds no tier 1 and tier 2 poison for the case");
      assert.ok(await learnPoisons(rogue, { picks: [low.identifier, high.identifier] }), "the two poisons were not learned");
      const madeStacks = () => rogue.items.filter(i => i.getFlag("azeroth-rpg", MADE_DOSE_FLAG));
      assert.ok(await rogue.shortRest({ food: await give(rogue, "Rations, one day") }), "the rest was refused");
      await settle();
      // The sheet's Use opens the window; the tier 1 row; Make poison; the roll dialog's Roll.
      const sheet = await openSheet(rogue);
      sheet.changeTab("combat", "primary");
      await settle();
      sheet.element.querySelector(`[data-item-id="${feature.id}"] [data-action="useFeature"]`).click();
      const app = await until(() => foundry.applications.instances.get(`azeroth-poison-craft-${rogue.id}`)?.rendered
        ? foundry.applications.instances.get(`azeroth-poison-craft-${rogue.id}`) : null, "the Poison Craft window");
      const radio = await until(() => app.element.querySelector(`input[name="poison"][value="${low.identifier}"]:not([disabled])`), "the tier 1 row open");
      radio.checked = true;
      radio.dispatchEvent(new Event("change", { bubbles: true }));
      await until(() => !app.element.querySelector(".azeroth-poison-craft-submit")?.disabled, "Make poison enabled");
      app.element.querySelector(".azeroth-poison-craft-submit").click();
      const dialog = await dialogFor(rogue, 10000);
      assert.ok(dialog, "the Poison Test opened no roll dialog");
      let ask = null;
      const unpin = pinDie(20);
      try {
        dialog.element.querySelector('button[data-action="roll"]').click();
        // A success with Poisoner held: the second batch is asked through the one chooser, on the Poisoner feature.
        ask = await chooser(poisoner, 20000);
      } finally { unpin(); }
      const rowOf = name => [...ask.element.querySelectorAll(".azeroth-choose-option")].find(r => (r.querySelector("dt")?.textContent ?? "").includes(name)) ?? null;
      const highRow = rowOf(high.name);
      assert.ok(highRow, "the second batch's chooser lists no tier 2 row");
      assert.isTrue(highRow.classList.contains("is-unavailable"), "a higher recipe tier is open for the second batch (D-2583)");
      assert.include(highRow.textContent, game.i18n.localize("AZEROTH.PoisonCraft.Refuse.SecondTier"), "the greyed row does not say why");
      assert.isFalse(rowOf(low.name)?.classList.contains("is-unavailable") ?? true, "the first batch's own poison is not open");
      await pick(ask, low.name);
      const card = await until(() => game.messages.contents.find(m => flagsOf(m).kind === "poisonCraft" && ChatMessage.getSpeakerActor(m.speaker)?.id === rogue.id), "the Poison Test's card", 30000);
      made.push(card);
      await sheet.close().catch(() => {});
      const record = flagsOf(card).poisonCraft;
      assert.lengthOf(record.made, 2, "Poisoner made no second batch");
      assert.isTrue(record.made.every(m => m.identifier === low.identifier), "a batch of another poison was made");
      const roll = card.rolls[0];
      assert.isAtLeast(Number(roll.options.boons) || 0, 1, "Master Poisoner's Boon is not on the Poison Test");
      const sl = Math.floor((roll.total - roll.options.dc) / 5);
      const expected = dosesFor({ success: true, sl, tier: rogue.system.tier, masterPoisoner: true });
      assert.equal(expected, dosesFor({ success: true, sl, tier: rogue.system.tier }) + 1, "the case's dose count is not the one Master Poisoner raises");
      assert.deepEqual(record.made.map(m => m.doses), [expected, expected], "a batch is not the success's doses with Master Poisoner's 1 more");
      await until(() => madeStacks().length === 2, "the two batches in the bags");
      // The door itself, asked for a second batch of a higher recipe tier: refused in words, the first batch made alone.
      assert.ok(await rogue.shortRest({ food: await give(rogue, "Rations, one day") }), "the second rest was refused");
      await settle();
      let result = null;
      const said = await warnings(async () => {
        const pending = makePoisons(rogue, { poison: low.identifier, second: high.identifier });
        const second = await dialogFor(rogue, 10000);
        if (!second) throw new Error("the second Poison Test opened no roll dialog");
        const pin = pinDie(20);
        try {
          second.element.querySelector('button[data-action="roll"]').click();
          result = await pending;
        } finally { pin(); }
      });
      assert.include(said.join(" "), game.i18n.localize("AZEROTH.PoisonCraft.Refuse.SecondTier"), "the door's refusal is not said in words");
      assert.isTrue(result?.ok, "the first batch was not made");
      assert.lengthOf(result.made, 1, "the door made a second batch of a higher recipe tier");
      assert.equal(result.made[0].identifier, low.identifier);
      await until(() => madeStacks().length === 3, "the third stack in the bags");
      const last = game.messages.contents.filter(m => flagsOf(m).kind === "poisonCraft" && ChatMessage.getSpeakerActor(m.speaker)?.id === rogue.id).at(-1);
      if (last && last.id !== card.id) made.push(last);
    });
  });
}
