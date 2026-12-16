/**
 * **THE SOULWARDEN'S FEATURES, THROUGH THE REAL DOORS** (02 §7; the three-classes plan's slice SW-A). Every case
 * presses what a player presses or lands a blow through the one damage door: the sheet's Use for Worthy Foe, Eyir's
 * Wings and Eyir's Chosen (the board pressed for the flight's space), an attack card's Apply for Take the Blow,
 * `applyDamage` for the fall Stay the Fall answers, `takeDeathStep` for The Halls Can Wait, and the Combat tab's
 * Soulwarden panel read as drawn.
 *
 * Needs the Soulwarden in the classes pack (`packs:parse` and `packs:build`).
 * Run alone with `QUENCH_BATCH=azeroth-rpg.soulwarden-features`.
 */

import { cleanup, dialogFor, made, makeCharacter, makeNpc, openSheet, pinDie, settle, untilHook, warnings } from "./fixtures.mjs";
import { featureNamed, fightWith, nextTurnUntil, pick, pressCard, pressUse, sceneWith, textOf, tokenOf, until } from "./quench-chronomancer-common.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";
import { reactionRows } from "../applications/actions.mjs";
import { targetSnapshots } from "../applications/roll-dialog.mjs";
import { regrossRecorded } from "../rules/blow-records.mjs";
import { CHOSEN_FLAG, HALLS_CAN_WAIT, WINGS_FLAG, WORTHY_FOE_FLAG } from "../rules/soulwarden-features.mjs";
import { CLAIMED_FLAG } from "../rules/claimed.mjs";

const SCOPE = "azeroth-rpg";
const APPLY = 'button[data-action="applyDamage"][data-target-index="0"]';
const valorOf = actor => actor.poolSnapshot().find(p => p.kind === "momentum" && p.name === "valor") ?? null;
const valor = actor => valorOf(actor)?.value ?? 0;
const health = actor => actor.system?.health?.value ?? 0;
const claimedOn = actor => [...actor.effects].find(e => e.flags?.[SCOPE]?.[CLAIMED_FLAG]) ?? null;
const ELEVEN = ["Worthy Foe", "Stay the Fall", "Take the Blow", "Eyir's Wings", "Stormfall", "Extra Attack", "Judgment of Valor",
  "Measure of the Worthy", "Thunderfall", "Eyir's Chosen", "The Halls Can Wait"];

/** A Human Soulwarden at a level, a Longsword ready, its Valor pool in place. */
async function warden(name, level, { abilities = { str: 14, dex: 12, con: 14, wis: 14 } } = {}) {
  const sw = await makeCharacter({ name, classes: [["Soulwarden", level]], race: "Human", weapons: ["Longsword"], abilities });
  await until(() => valorOf(sw), `${name}'s Valor`);
  const sword = await until(() => sw.items.find(i => i.type === "weapon" && i.name === "Longsword"), "the Longsword");
  await sword.update({ "system.equipped": true });
  await sw.update({ "system.health.value": sw.system.health.max });
  return sw;
}

/** Valor set by a GM's hand, through the named `hand` door. */
async function setValor(actor, value) {
  await actor.updatePool({ itemId: valorOf(actor).itemId, kind: "momentum", value }, {}, { valorGain: "hand" });
  await until(() => valor(actor) === value, `${actor.name} at ${value} Valor`);
}

/** An ally the Party makes one, at full Health. */
async function friend(name, { race = "Human", level = 3 } = {}) {
  const ally = await makeCharacter({ name, classes: [["Warrior", level]], race });
  await ally.update({ "system.health.value": ally.system.health.max });
  return ally;
}

/** A real attack card, `attacker` at `victim`'s token, the die pinned (the attack door's own `rollTest`). */
async function strike(attacker, victim, { face = 19, rating = 6 } = {}) {
  const token = tokenOf(victim);
  const targets = targetSnapshots(token ? [token] : []);
  const unpin = pinDie(face);
  try {
    const card = await game.system.azeroth.workflows.rollTest({
      actor: attacker, kind: "attack", dc: 10, title: "ZZ SW blow", budget: "none",
      targets, reactions: reactionRows(targets, { attacker }),
      modifiers: [{ label: "AZEROTH.Sheet.AttackBonus", value: 3 }],
      damage: { rating, kind: "physical" }
    });
    if (card) made.push(card);
    return card;
  } finally {
    unpin();
  }
}

/** The holder's ask (`confirmHere` or Stay the Fall's own window), its button pressed. */
async function answerFor(holder, action = "yes", ms = 30000) {
  const app = await until(() => [...foundry.applications.instances.values()]
    .find(a => a.rendered && (String(a.id ?? "").startsWith(`azeroth-blow-ask-${holder.id}`) || String(a.id ?? "").startsWith(`azeroth-sw-stay-${holder.id}`))), `${holder.name}'s ask`, ms);
  const button = app.element.querySelector(`button[data-action="${action}"]`);
  if (!button) throw new Error(`${holder.name}'s ask draws no ${action}`);
  if (button.disabled) throw new Error(`${holder.name}'s ${action} is greyed: ${app.element.textContent.replace(/\s+/g, " ").trim()}`);
  button.click();
  await until(() => !app.rendered, `${holder.name}'s ask to close`);
}

/** Press the 2D board at a canvas point, as a browser does, once a pick is waiting. */
async function answerPick(point) {
  await until(() => game.system.azeroth.canvas.pickState()?.active === true || game.system.azeroth.canvas.pickState(), "a pick to wait", 15000);
  await settle();
  const client = canvas.clientCoordinatesFromCanvas(point);
  canvas.app.view.dispatchEvent(new PointerEvent("pointerdown", {
    clientX: client.x, clientY: client.y, button: 0, buttons: 1,
    pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true, cancelable: true
  }));
}

/** A creature from the bestiary, renamed (the token too), with a deep Health so a test's blows never end it. */
async function beast(name, rename, { hp = 400 } = {}) {
  const npc = await makeNpc(name);
  await npc.update({ name: rename, "prototypeToken.name": rename, "system.health.max": hp, "system.health.value": hp });
  return npc;
}

/** The first target's damage of one type on an attack card (`resolveDamage`'s `parts`), 0 where none. */
const typedOn = (card, type) => (card?.flags?.[SCOPE]?.damageByTarget?.[0]?.parts ?? []).filter(p => p?.type === type).reduce((n, p) => n + (Number(p.damage) || 0), 0);
/** The first target's damage of the blow's own type, before any second amount. */
const mainOn = card => {
  const row = card?.flags?.[SCOPE]?.damageByTarget?.[0] ?? null;
  return Number(row?.mainDamage ?? row?.damage) || 0;
};

/**
 * The Combat tab's own Attack for a weapon at the tokens targeted: the dialog opened, these rider lines ticked (or a
 * look at it through `onDialog`, which may answer `"close"` to put it away unrolled), Extra Attack's second weapon
 * picked where the dialog asks, and Roll pressed. Answers the first attack card, or null where the dialog was closed.
 */
async function attackWith(actor, weapon, targets, riders = [], face = 19, { onDialog = null } = {}) {
  const before = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
  await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "always");
  const sheet = await openSheet(actor);
  const unpin = pinDie(face);
  canvas.tokens.setTargets(targets.map(t => t.id));
  try {
    sheet.changeTab("combat", "primary");
    await settle();
    const posted = untilHook("createChatMessage", 30000, m => m.speaker?.actor === actor.id && m.flags?.[SCOPE]?.kind === "attack");
    const control = sheet.element.querySelector(`section[data-tab="combat"] .azeroth-weapon[data-item-id="${weapon.id}"] [data-action="rollAttack"]`);
    if (!control) throw new Error(`the Combat tab draws no Attack for ${weapon.name}`);
    control.click();
    const dialog = await dialogFor(actor, 8000);
    if (!dialog) throw new Error("the attack dialog did not open");
    if (onDialog && (await onDialog(dialog)) === "close") {
      posted.catch(() => null);
      await dialog.close();
      return null;
    }
    for (const id of riders) {
      const box = dialog.element.querySelector(`input[name="rider-${id}"]`);
      if (!box) throw new Error(`the dialog draws no ${id} line`);
      if (box.disabled) throw new Error(`the ${id} line is greyed: ${box.closest("label, li, div")?.textContent?.replace(/\s+/g, " ").trim()}`);
      box.checked = true;
    }
    const select = dialog.element.querySelector('select[name="extraWeapon"]');
    if (select && !select.value) {
      const first = [...select.options].find(o => o.value && !o.disabled);
      if (first) { select.value = first.value; select.dispatchEvent(new Event("change", { bubbles: true })); }
    }
    const roll = dialog.element.querySelector('button[data-action="roll"]');
    await until(() => !roll.disabled, "the Roll button enabled", 5000);
    // A refusal is said in a warning: hold every one said while the roll runs, and name them where no card came.
    const said = [];
    const held = Object.prototype.hasOwnProperty.call(ui.notifications, "warn") ? ui.notifications.warn : null;
    const warn = ui.notifications.warn.bind(ui.notifications);
    ui.notifications.warn = (...args) => { said.push(String(args[0] ?? "")); return warn(...args); };
    let card = null;
    try {
      roll.click();
      [card] = await posted;
    } catch (err) {
      throw new Error(`${err.message}; said: ${said.join(" | ") || "nothing"}`);
    } finally {
      if (held) ui.notifications.warn = held;
      else delete ui.notifications.warn;
    }
    made.push(card);
    // Extra Attack's second roll posts a card of its own after the first: wait until the actor's attack cards
    // stop arriving, so the next attack's hook never catches this one's second card.
    const count = () => game.messages.filter(m => m.speaker?.actor === actor.id && m.flags?.[SCOPE]?.kind === "attack").length;
    for (let seen = count(), quiet = 0; quiet < 15; ) {
      await new Promise(r => setTimeout(r, 100));
      const now = count();
      quiet = now === seen ? quiet + 1 : 0;
      seen = now;
    }
    return card;
  } finally {
    unpin();
    canvas.tokens.setTargets([]);
    await sheet.close();
    await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, before);
  }
}

export function soulwardenFeaturesBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("The Soulwarden's features through the sheet, the blow and the board (02 §7, slice SW-A)", function () {
    before(async function () {
      this.timeout(60000);
      const index = await game.packs.get("azeroth-rpg.classes").getIndex();
      if (!index.some(e => e.name === "Soulwarden")) throw new Error("the classes pack holds no Soulwarden: run packs:parse and rebuild the packs");
    });
    after(async function () {
      this.timeout(60000);
      await cleanup();
    });

    it("grants all eleven features by level 20, with Extra Attack at 7 and not before", async function () {
      this.timeout(180000);
      const top = await warden("ZZ SW Eleven", 20);
      for (const name of ELEVEN) assert.ok(await until(() => featureNamed(top, name), name), `${name} granted`);
      const six = await warden("ZZ SW Six", 6);
      assert.isNull(featureNamed(six, "Extra Attack"), "no Extra Attack at level 6");
      const seven = await warden("ZZ SW Seven", 7);
      assert.ok(await until(() => featureNamed(seven, "Extra Attack"), "Extra Attack at 7"), "Extra Attack at level 7");
    });

    it("Worthy Foe: named from the sheet, once a turn in a fight; a hit on it gives 1 Valor and a hit on another none", async function () {
      this.timeout(240000);
      const sw = await warden("ZZ SW Foe", 11);
      const raptor = await makeNpc("Raptor");
      const other = await makeNpc("Raptor");
      await other.update({ name: "ZZ SW Other Raptor" });
      await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: raptor, x: 900, y: 1000, side: "hostile" }, { actor: other, x: 800, y: 1100, side: "hostile" }]);
      const combat = await fightWith([sw, raptor, other]);
      await nextTurnUntil(sw, combat);
      const { card } = await pressUse(sw, "Worthy Foe", [tokenOf(raptor)]);
      assert.ok(await card, "Worthy Foe posted its card");
      const flag = await until(() => sw.getFlag(SCOPE, WORTHY_FOE_FLAG), "the Worthy Foe recorded");
      assert.equal(flag.tokenId, tokenOf(raptor).id, "the raptor targeted is the foe");
      const item = featureNamed(sw, "Worthy Foe");
      const said = await warnings(async () => {
        await game.system.azeroth.workflows.useFeature({ actor: sw, item, targets: targetSnapshots([tokenOf(other)]) });
      });
      assert.ok(said.some(w => w.includes(game.i18n.format("AZEROTH.Soulwarden.Refuse.TurnSpent", { name: sw.name, feature: "Worthy Foe" }))), `a second naming this turn refused: ${said.join(" | ")}`);
      assert.equal(sw.getFlag(SCOPE, WORTHY_FOE_FLAG).tokenId, tokenOf(raptor).id, "the foe unchanged");
      // 1 for the hit, 1 more at SL 2 or higher: read off the card's own outcome (the raptor's Defense 12 against a
      // pinned 19 + 3 is SL 2, and the first run of this case waited for 1 where the rule gives 2).
      const hitCard = await strike(sw, raptor, { face: 19, rating: 4 });
      const outcome = hitCard?.rolls?.[0]?.outcome ?? null;
      assert.ok(outcome?.success, "the pinned blow hit the Worthy Foe");
      const due = 1 + ((outcome?.sl ?? 0) >= 2 ? 1 : 0);
      await until(() => valor(sw) === due, `${due} Valor for a hit on the Worthy Foe at SL ${outcome?.sl}`);
      await strike(sw, other, { face: 19, rating: 4 });
      await settle();
      await new Promise(r => setTimeout(r, 500));
      assert.equal(valor(sw), due, "a hit on another creature gives none");
      await combat.delete();
      await until(() => !sw.getFlag(SCOPE, WORTHY_FOE_FLAG), "the fight's end ends the Worthy Foe");
    });

    it("Stay the Fall: the fall gives 2 Valor first, Fight on pays 3, Claimed stands with no Prone; an attack gives a Death Step; Health regained ends it", async function () {
      this.timeout(240000);
      const sw = await warden("ZZ SW Stay", 5);
      const ally = await friend("ZZ SW Claimed Ally");
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 1000, y: 1000 }]);
        await setValor(sw, 1);
        // The panel says what Stay the Fall needs before the fall gives its 2.
        const sheet = await openSheet(sw);
        const stayRow = sheet.element.querySelector('[data-soulwarden-panel] [data-soulwarden-row="stay"]');
        assert.ok(stayRow, "the Combat tab draws Stay the Fall's row");
        assert.include(stayRow.textContent.replace(/\s+/g, " "), game.i18n.format("AZEROTH.Soulwarden.Stay.Needs", { cost: 3, held: 1 }), "the row says the Valor it needs in words");
        await sheet.close();
        const blow = ally.applyDamage(health(ally) + 5, { struck: true, attack: true, location: "body" });
        await answerFor(sw, "fightOn");
        await blow;
        await until(() => claimedOn(ally), "Claimed laid on the ally");
        assert.equal(health(ally), 0, "the ally stands at 0 Health");
        assert.isFalse(ally.statuses.has("prone"), "a Claimed ally is not Prone");
        await until(() => valor(sw) === 0, "1 held, 2 from the fall, 3 paid");
        assert.equal(claimedOn(ally).flags[SCOPE][CLAIMED_FLAG].by, sw.uuid, "the carrier names its Soulwarden");
        assert.isEmpty([...claimedOn(ally).statuses], "Claimed is no condition");
        // The Claimed chip on the ally's own Combat tab.
        const allySheet = await openSheet(ally);
        const chip = allySheet.element.querySelector("[data-soulwarden-claimed]");
        assert.ok(chip, "the ally's Combat tab draws the Claimed chip");
        assert.include(chip.textContent, sw.name, "the chip names the Soulwarden");
        await allySheet.close();
        // And a row on the Soulwarden's own panel: the ally's name, its Death Steps, the injury waiting in words.
        const swSheet = await openSheet(sw);
        const row = swSheet.element.querySelector('[data-soulwarden-panel] [data-soulwarden-row="claimed"]');
        assert.ok(row, "the Soulwarden's panel draws a row for the Claimed ally");
        assert.include(row.textContent, ally.name, "the row names the ally");
        assert.include(row.textContent, game.i18n.localize("AZEROTH.Soulwarden.Claimed.Waiting"), "the injury waiting is said in words");
        await swSheet.close();
        // An attack that damages it: one Death Step, still Claimed.
        await ally.applyDamage(3, { struck: true, attack: true });
        await until(() => (ally.system.deathSteps ?? 0) === 1, "one Death Step for the attack");
        assert.ok(claimedOn(ally), "still Claimed after one step");
        // Health regained ends it: standing, steps cleared, no Critical Injury, no Dying card.
        await ally.applyHealing(4, { from: sw });
        await until(() => !claimedOn(ally), "Claimed ends when Health is regained");
        assert.equal(health(ally), 4, "it stands at the Health it regained");
        assert.equal(ally.system.deathSteps ?? 0, 0, "its Death Steps clear");
        assert.isFalse(game.messages.contents.some(m => m.flags?.[SCOPE]?.kind === "claimedEnded" && m.speaker?.actor === ally.id), "no fall card");
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Stay the Fall never claims a Forsaken; the fall still gives 2 Valor and the ally falls Prone", async function () {
      this.timeout(180000);
      const sw = await warden("ZZ SW Undead", 5);
      const ally = await friend("ZZ SW Forsaken Ally", { race: "Forsaken" });
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 1000, y: 1000 }]);
        await setValor(sw, 1);
        await ally.applyDamage(health(ally) + 5, { struck: true, attack: true, location: "body" });
        await until(() => valor(sw) === 3, "the fall's 2 Valor");
        assert.isNull(claimedOn(ally), "no Claimed on the undead");
        assert.isFalse([...foundry.applications.instances.values()].some(a => a.rendered && String(a.id ?? "").startsWith(`azeroth-sw-stay-${sw.id}`)), "nothing was asked");
        await until(() => ally.statuses.has("prone"), "the ally falls Prone");
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Take the Blow: the Worthy Foe's hit on an ally within 5 feet is asked, re-resolved against the Soulwarden's own Armor Points, and gives 1 Valor", async function () {
      this.timeout(300000);
      const sw = await warden("ZZ SW Take", 5);
      const ally = await friend("ZZ SW Shielded Ally");
      const raptor = await makeNpc("Raptor");
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 900, y: 1000 }, { actor: raptor, x: 1000, y: 1000, side: "hostile" }]);
        const combat = await fightWith([sw, ally, raptor]);
        await nextTurnUntil(sw, combat);
        const { card: named } = await pressUse(sw, "Worthy Foe", [tokenOf(raptor)]);
        assert.ok(await named, "Worthy Foe posted its card");
        await until(() => sw.getFlag(SCOPE, WORTHY_FOE_FLAG)?.tokenId === tokenOf(raptor).id, "the raptor named");
        await nextTurnUntil(raptor, combat);
        const card = await strike(raptor, ally, { face: 19, rating: 10 });
        const flags = card.flags[SCOPE];
        assert.ok(flags.blowSpec, "the card recorded the blow before any target met it");
        const expected = regrossRecorded(flags.blowSpec, { apByLocation: sw.system.ap ?? {}, immune: sw.system.immune ?? [], vulnerable: sw.system.vulnerable ?? [] })?.damage;
        assert.isAbove(expected, 0, "the re-resolved blow deals something");
        const sw0 = health(sw);
        const ally0 = health(ally);
        const apply = await pressCard(card, APPLY);
        try {
          // The struck ally's owner picks the one transfer where the unified chooser opens, then the Soulwarden is asked.
          const first = await until(() => [...foundry.applications.instances.values()].find(x => x.rendered && (String(x.id ?? "").startsWith("azeroth-choose-transfer-") || String(x.id ?? "").startsWith(`azeroth-blow-ask-${sw.id}`))) ?? null, "the transfer chooser or the ask", 20000);
          if (String(first.id).startsWith("azeroth-choose-transfer-")) await pick(first, "Take the Blow");
          await answerFor(sw, "yes");
        } finally {
          await apply.release();
        }
        await until(() => health(sw) === sw0 - expected, `the Soulwarden losing ${expected}`, 30000);
        assert.equal(health(ally), ally0, "the ally took none of it");
        await until(() => valor(sw) === 1, "1 Valor for the hit taken");
        await combat.delete();
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Eyir's Wings: flies from the sheet to the space pressed, free once a Short Rest out of a fight, then 1 Valor", async function () {
      this.timeout(240000);
      const sw = await warden("ZZ SW Wings", 5);
      await sceneWith([{ actor: sw, x: 800, y: 1000 }]);
      const doc = tokenOf(sw).document;
      const first = await pressUse(sw, "Eyir's Wings", []);
      await answerPick({ x: 1250, y: 1050 });
      assert.ok(await first.card, "the flight posted its card");
      await until(() => doc.x === 1200 && doc.y === 1000, "the token landed four squares on");
      assert.equal(doc.elevation ?? 0, 0, "it lands on the ground");
      assert.equal(sw.getFlag(SCOPE, WINGS_FLAG)?.restFree, 1, "the Short Rest's free flight taken");
      assert.equal(sw.getFlag(SCOPE, WINGS_FLAG)?.last?.landed, true, "the turn's flight recorded as a landing");
      await setValor(sw, 1);
      const second = await pressUse(sw, "Eyir's Wings", []);
      await answerPick({ x: 850, y: 1050 });
      assert.ok(await second.card, "the second flight posted its card");
      await until(() => doc.x === 800, "the token flew back");
      await until(() => valor(sw) === 0, "the second flight cost 1 Valor");
    });

    it("Eyir's Chosen: spends every Valor for a round each, a flying Speed of 120 feet while it stands", async function () {
      this.timeout(180000);
      const sw = await warden("ZZ SW Chosen", 17);
      await sceneWith([{ actor: sw, x: 800, y: 1000 }]);
      await setValor(sw, 3);
      const { card } = await pressUse(sw, "Eyir's Chosen", []);
      assert.ok(await card, "Eyir's Chosen posted its card");
      const effect = await until(() => [...sw.effects].find(e => e.flags?.[SCOPE]?.[CHOSEN_FLAG]), "the carrier laid");
      assert.equal(effect.flags[SCOPE][CHOSEN_FLAG].rounds, 3, "a round for each Valor spent");
      await until(() => valor(sw) === 0, "every Valor spent");
      assert.equal(sw.system.flyingSpeed, 120, "a flying Speed of 120 feet");
      const said = await warnings(async () => {
        await game.system.azeroth.workflows.useFeature({ actor: sw, item: featureNamed(sw, "Eyir's Chosen"), targets: [] });
      });
      assert.ok(said.length > 0, "a second use with no Valor is refused in words");
    });

    it("The Halls Can Wait: an ally's third Death Step is asked; a yes stands it at 1 Health, Prone, its steps cleared, once a lifetime", async function () {
      this.timeout(180000);
      const sw = await warden("ZZ SW Halls", 20);
      const ally = await friend("ZZ SW Dying Ally");
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 1100, y: 1000 }]);
        await ally.update({ "system.health.value": 0, "system.deathSteps": 2 });
        await until(() => health(ally) === 0 && ally.system.deathSteps === 2, "the ally at two Death Steps");
        const step = ally.takeDeathStep();
        await answerFor(sw, "yes");
        await step;
        await until(() => health(ally) === 1, "the ally stands at 1 Health");
        assert.equal(ally.system.deathSteps ?? 0, 0, "its Death Steps clear");
        assert.isTrue(ally.statuses.has("prone"), "it stands Prone");
        assert.isTrue(sw.getFlag(SCOPE, HALLS_CAN_WAIT.flag), "the lifetime is spent");
        // Again: nobody is asked and the step lands.
        await ally.update({ "system.health.value": 0, "system.deathSteps": 2 });
        await until(() => health(ally) === 0 && ally.system.deathSteps === 2, "the ally at two Death Steps again");
        await ally.takeDeathStep();
        assert.equal(ally.system.deathSteps, 3, "the second third step is taken");
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    // FIX-2, the R1 review's M3 and the R2 review's m5: a heal while the ask stands leaves no step, and the yes that
    // then saved nobody does not spend the lifetime.
    it("FIX-2 M3: an ally healed while The Halls Can Wait's ask stands takes no third Death Step, and the Soulwarden's yes spends nothing", async function () {
      this.timeout(180000);
      const sw = await warden("ZZ SW Halls Heal", 20);
      const ally = await friend("ZZ SW Healed Ally");
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 1100, y: 1000 }]);
        await ally.update({ "system.health.value": 0, "system.deathSteps": 2 });
        await until(() => health(ally) === 0 && ally.system.deathSteps === 2, "the ally at two Death Steps");
        const step = ally.takeDeathStep();
        await until(() => [...foundry.applications.instances.values()].find(a => a.rendered && String(a.id ?? "").startsWith(`azeroth-blow-ask-${sw.id}`)), "the Halls' ask");
        // The heal lands while the Soulwarden is still deciding.
        await ally.applyHealing(4, { from: sw });
        await until(() => health(ally) > 0, "the ally healed");
        await answerFor(sw, "yes");
        await step;
        await settle();
        assert.equal(ally.system.deathSteps ?? 0, 0, "no third Death Step was written over the heal");
        assert.isAbove(health(ally), 0, "the ally stands on the heal's Health");
        assert.isFalse(game.messages.contents.some(m => m.speaker?.actor === ally.id && m.flags?.[SCOPE]?.kind === "deathStep"), "no Death Step card");
        assert.isFalse(game.messages.contents.some(m => m.flags?.[SCOPE]?.kind === "hallsCanWait" && m.flags[SCOPE].targetUuid === ally.uuid), "no Halls card: nobody was saved");
        await until(() => sw.getFlag(SCOPE, HALLS_CAN_WAIT.flag) !== true, "the lifetime not spent");
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    // FIX-2, the R2 review's m4: Borne clear's space is picked before anything is paid.
    it("FIX-2 m4: Borne clear's pick put away refuses it in words with the Valor still held, and the ally falls as if unanswered", async function () {
      this.timeout(180000);
      const sw = await warden("ZZ SW Borne Cancel", 5);
      const ally = await friend("ZZ SW Borne Ally");
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 1000, y: 1000 }]);
        await setValor(sw, 1);
        const said = await warnings(async () => {
          const blow = ally.applyDamage(health(ally) + 5, { struck: true, attack: true, location: "body" });
          await answerFor(sw, "borneClear");
          await until(() => game.system.azeroth.canvas.pickState()?.active === true || game.system.azeroth.canvas.pickState(), "Borne clear's pick waiting", 15000);
          await settle();
          // Escape's own path, as a player's Escape takes it.
          assert.isTrue(game.system.azeroth.canvas.cancelPick(), "a pick was waiting to cancel");
          await blow;
        });
        assert.isTrue(said.some(s => s.includes(game.i18n.format("AZEROTH.Soulwarden.Refuse.NoPoint", { name: ally.name }))), `refused in words: ${said.join(" | ")}`);
        await until(() => valor(sw) === 3, "1 held and the fall's 2, none paid");
        assert.isNotTrue(ally.getFlag(SCOPE, "stabilized"), "the ally is not stabilized");
        assert.notInclude(sw.getFlag(SCOPE, "swClaimedSince") ?? [], ally.uuid, "the claim once a Long Rest is not spent");
        assert.isNull(claimedOn(ally), "no Claimed");
        await until(() => ally.statuses.has("prone"), "the ally falls Prone, unanswered");
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    // FIX-2, the R2 review's m6: a flight that does not arrive gives its price back.
    it("FIX-2 m6: Eyir's Wings whose token does not move gives back its Valor and counts no free use", async function () {
      this.timeout(180000);
      const sw = await warden("ZZ SW Wings Held", 5);
      await sceneWith([{ actor: sw, x: 800, y: 1000 }]);
      const doc = tokenOf(sw).document;
      // The free flight this Short Rest first, so the next costs 1 Valor.
      const free = await pressUse(sw, "Eyir's Wings", []);
      await answerPick({ x: 1050, y: 1050 });
      assert.ok(await free.card, "the free flight posted its card");
      await until(() => doc.x === 1000, "the free flight landed");
      assert.equal(sw.getFlag(SCOPE, WINGS_FLAG)?.restFree, 1, "the free flight counted once it arrived");
      await setValor(sw, 1);
      // The token's write is refused, as a write the server turns down is.
      doc.move = async () => false;
      try {
        const held = await pressUse(sw, "Eyir's Wings", []);
        await answerPick({ x: 850, y: 1050 });
        const card = await held.card;
        assert.ok(card, "the flight's card posted");
        assert.include(textOf(card), game.i18n.format("AZEROTH.Soulwarden.Wings.NotFlownBack", { name: sw.name, paid: game.i18n.format("AZEROTH.Soulwarden.Wings.Paid", { n: 1 }) }), "the card says the flight was not made and its price comes back");
      } finally {
        delete doc.move;
      }
      await until(() => valor(sw) === 1, "the Valor given back");
      assert.equal(doc.x, 1000, "the token stands where it was");
      assert.equal(sw.getFlag(SCOPE, WINGS_FLAG)?.restFree, 1, "no second free use counted");
    });

    // The four features slice SW-A left without a live case of their own (agent SW-B2): each through the sheet's
    // own Attack, Use and the board, with the numbers asserted off the card the door wrote.

    it("Stormfall: a flight of 10 feet or more puts the tier's Nature on the turn's first weapon attack; the second attack gets none, and a 5-foot flight gives none", async function () {
      this.timeout(300000);
      const sw = await warden("ZZ SW Stormfall", 5);
      const raptor = await beast("Raptor", "ZZ SW Storm Raptor");
      await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: raptor, x: 1300, y: 1000, side: "hostile" }]);
      const { tierOf } = await import("../effects/soulwarden-features.mjs");
      const tier = tierOf(sw);
      const doc = tokenOf(sw).document;
      const sword = sw.items.find(i => i.type === "weapon" && i.name === "Longsword");
      const stormLine = card => game.i18n.format("AZEROTH.Soulwarden.Stormfall.Damage", { n: tier, target: card.flags[SCOPE].targets?.[0]?.name ?? raptor.name });
      // 20 feet through the air, beside the raptor: the flight's card says Stormfall waits.
      const flight = await pressUse(sw, "Eyir's Wings", []);
      await answerPick({ x: 1250, y: 1050 });
      const flown = await flight.card;
      assert.ok(flown, "the flight posted its card");
      await until(() => doc.x === 1200 && doc.y === 1000, "the Soulwarden landed beside the raptor");
      assert.include(textOf(flown), game.i18n.format("AZEROTH.Soulwarden.Stormfall.Ready", { name: sw.name, n: tier }), "the flight's card says Stormfall is ready");
      const first = await attackWith(sw, sword, [tokenOf(raptor)], [], 19);
      assert.isTrue(first.rolls?.[0]?.outcome?.success === true, "the pinned blow hit");
      assert.include(textOf(first), stormLine(first), "the card names Stormfall's Nature");
      assert.equal(typedOn(first, "nature"), tier, `Nature equal to the tier (${tier}) on the hit`);
      const second = await attackWith(sw, sword, [tokenOf(raptor)], [], 19);
      assert.notInclude(textOf(second), stormLine(second), "the turn's second attack carries no Stormfall");
      assert.equal(typedOn(second, "nature"), 0, "and no Nature");
      // A new turn on the world's clock, and a flight of 5 feet: no Stormfall.
      await game.time.advance(6);
      await setValor(sw, 1);
      const short = await pressUse(sw, "Eyir's Wings", []);
      await answerPick({ x: 1250, y: 1150 });
      assert.ok(await short.card, "the short flight posted its card");
      await until(() => doc.x === 1200 && doc.y === 1100, "the Soulwarden flew one square");
      await until(() => valor(sw) === 0, "the second flight this Short Rest cost 1 Valor");
      const third = await attackWith(sw, sword, [tokenOf(raptor)], [], 19);
      assert.isTrue(third.rolls?.[0]?.outcome?.success === true, "the pinned blow hit");
      assert.equal(typedOn(third, "nature"), 0, "a flight of 5 feet gives no Stormfall");
    });

    it("Judgment of Valor: the attack dialog's line pays 2 Valor for Holy equal to the Wisdom modifier on a hit, paid again on the next attack, greyed in words with less than 2", async function () {
      this.timeout(300000);
      const sw = await warden("ZZ SW Judgment", 9);
      const raptor = await beast("Raptor", "ZZ SW Judged Raptor");
      await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: raptor, x: 900, y: 1000, side: "hostile" }]);
      const combat = await fightWith([sw, raptor]);
      try {
        await nextTurnUntil(sw, combat);
        const { card: named } = await pressUse(sw, "Worthy Foe", [tokenOf(raptor)]);
        assert.ok(await named, "Worthy Foe posted its card");
        await until(() => sw.getFlag(SCOPE, WORTHY_FOE_FLAG)?.tokenId === tokenOf(raptor).id, "the raptor named");
        // Two Attacks on the Soulwarden's own turn (05 §10's two; the run plays the players' turn order, so a GM
        // acting out of turn is refused as a player is), and the third dialog on the next turn.
        const sword = sw.items.find(i => i.type === "weapon" && i.name === "Longsword");
        const n = Math.max(1, sw.system.abilities.wis.mod ?? 0);
        for (const pass of [1, 2]) {
          await setValor(sw, 2);
          const card = await attackWith(sw, sword, [tokenOf(raptor)], ["judgment-of-valor"], 19);
          const target = card.flags[SCOPE].targets?.[0]?.name ?? raptor.name;
          assert.include(textOf(card), game.i18n.format("AZEROTH.Soulwarden.Judgment.Damage", { n, target }), `attack ${pass}: the card names Judgment of Valor's Holy`);
          assert.equal(typedOn(card, "holy"), n, `attack ${pass}: Holy equal to the Wisdom modifier (${n})`);
          // 2 paid, then the hit on the Worthy Foe gives its own Valor (1, and 1 more at SL 2 or higher).
          const sl = card.rolls?.[0]?.outcome?.sl ?? 0;
          const due = 1 + (sl >= 2 ? 1 : 0);
          await until(() => valor(sw) === due, `attack ${pass}: 2 Valor paid and ${due} gained for the hit at SL ${sl}`);
        }
        // With 1 Valor the line is drawn greyed, the reason beside it in words (on the next turn, both Attacks spent).
        // Away from the Soulwarden's turn and back (`nextTurnUntil` stays where the turn already is).
        await nextTurnUntil(raptor, combat);
        await nextTurnUntil(sw, combat);
        await setValor(sw, 1);
        let line = null;
        await attackWith(sw, sword, [tokenOf(raptor)], [], 19, {
          onDialog: dialog => {
            const box = dialog.element.querySelector('input[name="rider-judgment-of-valor"]');
            line = { present: Boolean(box), disabled: box?.disabled === true, words: box?.closest("label, li, div")?.textContent?.replace(/\s+/g, " ").trim() ?? "" };
            return "close";
          }
        });
        assert.isTrue(line?.present, "the dialog draws Judgment of Valor's line");
        assert.isTrue(line?.disabled, `the line is greyed with 1 Valor: ${line?.words}`);
        assert.equal(valor(sw), 1, "nothing was spent");
      } finally {
        if (game.combats.has(combat.id)) await combat.delete();
      }
    });

    it("Measure of the Worthy: a weapon attack on the Worthy Foe ignores 1 Armor Point (another creature's none), and 1 Ward against Judgment of Valor's Holy", async function () {
      this.timeout(300000);
      const sw = await warden("ZZ SW Measure", 11);
      const foe = await beast("Raptor", "ZZ SW Measured Raptor");
      const other = await beast("Raptor", "ZZ SW Unmeasured Raptor");
      // Both raptors at 3 Armor Points on the body, so 1 ignored reads as exactly 1.
      for (const r of [foe, other]) await r.update({ "system.ap.body": 3 });
      await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: foe, x: 900, y: 1000, side: "hostile" }, { actor: other, x: 800, y: 1100, side: "hostile" }]);
      const combat = await fightWith([sw, foe, other]);
      try {
        await nextTurnUntil(sw, combat);
        const { card: named } = await pressUse(sw, "Worthy Foe", [tokenOf(foe)]);
        assert.ok(await named, "Worthy Foe posted its card");
        await until(() => sw.getFlag(SCOPE, WORTHY_FOE_FLAG)?.tokenId === tokenOf(foe).id, "the foe named");
        // Both Attacks on the Soulwarden's own turn, Judgment's on the next.
        const sword = sw.items.find(i => i.type === "weapon" && i.name === "Longsword");
        const atFoe = await attackWith(sw, sword, [tokenOf(foe)], [], 19);
        const atOther = await attackWith(sw, sword, [tokenOf(other)], [], 19);
        assert.isTrue(atFoe.rolls?.[0]?.outcome?.success === true && atOther.rolls?.[0]?.outcome?.success === true, "both pinned blows hit");
        assert.equal(mainOn(atFoe) - mainOn(atOther), 1, `1 Armor Point ignored on the Worthy Foe alone (${mainOn(atFoe)} against ${mainOn(atOther)})`);
        // Ward 2 against Holy on the foe: Judgment's Holy is met by 1 of it.
        await foe.update({ "system.ward.holy": 2 });
        await until(() => (foe.system.ward?.holy ?? 0) === 2, "the foe's Ward 2 against Holy");
        // Away from the Soulwarden's turn and back (`nextTurnUntil` stays where the turn already is).
        await nextTurnUntil(foe, combat);
        await nextTurnUntil(sw, combat);
        await setValor(sw, 2);
        const judged = await attackWith(sw, sword, [tokenOf(foe)], ["judgment-of-valor"], 19);
        const n = Math.max(1, sw.system.abilities.wis.mod ?? 0);
        assert.equal(typedOn(judged, "holy"), Math.max(0, n - (2 - 1)), `Holy ${n} met by 1 of the foe's Ward 2`);
      } finally {
        if (game.combats.has(combat.id)) await combat.delete();
      }
    });

    it("Thunderfall: a landing with Eyir's Wings is asked; a yes pays 4 Valor, deals the tier's Nature to each enemy within 10 feet, and a failed Body Test lays Prone", async function () {
      this.timeout(300000);
      const sw = await warden("ZZ SW Thunderfall", 14);
      const near = await beast("Raptor", "ZZ SW Thunder Near");
      const beside = await beast("Raptor", "ZZ SW Thunder Beside");
      const far = await beast("Raptor", "ZZ SW Thunder Far");
      await sceneWith([
        { actor: sw, x: 800, y: 1000 },
        { actor: near, x: 1500, y: 1000, side: "hostile" }, { actor: beside, x: 1500, y: 1100, side: "hostile" }, { actor: far, x: 1800, y: 1000, side: "hostile" }
      ]);
      const { tierOf } = await import("../effects/soulwarden-features.mjs");
      const tier = tierOf(sw);
      await setValor(sw, 5);
      const doc = tokenOf(sw).document;
      const item = featureNamed(sw, "Thunderfall");
      const posted = untilHook("createChatMessage", 60000, m => m.speaker?.actor === sw.id && m.flags?.[SCOPE]?.kind === "feature" && m.flags[SCOPE].itemId === item.id);
      const { card } = await pressUse(sw, "Eyir's Wings", []);
      await answerPick({ x: 1450, y: 1050 });
      assert.ok(await card, "the flight posted its card");
      await until(() => doc.x === 1400 && doc.y === 1000, "the Soulwarden landed beside the raptors");
      await answerFor(sw, "yes");
      const [thunder] = await posted;
      made.push(thunder);
      await until(() => valor(sw) === 1, "4 Valor paid (the flight was the Short Rest's free one)");
      const flags = thunder.flags[SCOPE];
      const names = (flags.targets ?? []).map(t => t.name).sort();
      assert.deepEqual(names, [beside.name, near.name].sort(), "the two enemies within 10 feet, not the one 15 feet off");
      for (const [i, row] of (flags.damageByTarget ?? []).entries()) assert.equal(row?.damage, tier, `target ${i}: Nature equal to the tier (${tier})`);
      // Apply on each row, the Health read back.
      for (const [i, t] of (flags.targets ?? []).entries()) {
        const victim = t.name === near.name ? near : beside;
        const h0 = health(victim);
        const press = await pressCard(thunder, `button[data-action="applyDamage"][data-target-index="${i}"]`);
        await press.release();
        await until(() => health(victim) === h0 - tier, `${victim.name} losing ${tier}`);
      }
      // The Body Test: a failure (a pinned 1) lays Prone, a success (a pinned 20) does not.
      const iNear = flags.targets.findIndex(t => t.name === near.name);
      const iBeside = flags.targets.findIndex(t => t.name === beside.name);
      const fail = await pressCard(thunder, `button[data-action="resistTest"][data-target-index="${iNear}"]`, { face: 1 });
      try {
        await until(() => near.statuses.has("prone"), "the failed Body Test lays Prone", 30000);
      } finally {
        await fail.release();
      }
      const pass = await pressCard(thunder, `button[data-action="resistTest"][data-target-index="${iBeside}"]`, { face: 20 });
      await new Promise(r => setTimeout(r, 2500));
      await pass.release();
      assert.isFalse(beside.statuses.has("prone"), "a successful Test lays nothing");
      assert.equal(health(far), far.system.health.max, "the raptor 15 feet off is untouched");
      assert.isFalse(far.statuses.has("prone"), "and not Prone");
    });
  });
}
