/**
 * **THE RANGER REWORK, LIVE** (02's Aspects, Disengage and Wild Bond; 04's ten Aspect clauses and Snake Trap; the
 * Rogue, Druid and Ranger rework, Phases 4 and 5). Every case presses the control the table presses: the Combat tab's
 * Aspect buttons (`data-action="changeAspect"`), the sheet's Use for Disengage, the Snare and Sic 'Em, the one chooser
 * where a door asks, and the attack door and the roll dialog's own preparation where a clause bears on a roll.
 *
 * The fix pass (the architect's review of Phases 4 and 5) adds the cases the first run did not press: the Cheetah's
 * Focus after a turn that moved, Trapper against a Snared striker, the Monkey's Focus through a real Parry, Pack Tactics
 * and Master of Wilds on a bound companion, Master of the Land's 60 feet, and the Wild's Boon on a poison's Resist.
 *
 * Run alone with `QUENCH_BATCH=azeroth-rpg.ranger-rework`. Every document a test makes is deleted in `after`.
 */

import { cleanup, give, giveTurn, made, makeCharacter, makeNpc, openSheet, pinDie, settle, tokenData, tokenDrawn, untilHook } from "./fixtures.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";
import { CARD_ACTIONS } from "../dice/chat.mjs";

/** Wait for a condition, or say what was being waited for. */
async function until(fn, what, ms = 15000) {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - start > ms) throw new Error(`timed out waiting for ${what}`);
    await new Promise(r => setTimeout(r, 50));
  }
}

const workflows = () => game.system.azeroth.workflows;
const B = () => game.system.azeroth.bound;
const featureNamed = (actor, name) => actor.items.find(i => i.type === "feature" && i.name === name) ?? null;
const talentNamed = (actor, name) => actor.items.find(i => i.type === "talent" && i.name === name) ?? null;
const itemNamed = (actor, name) => actor.items.find(i => i.name === name && ["weapon", "armor"].includes(i.type)) ?? null;
const poolOf = (actor, name) => actor.poolSnapshot().find(p => p.name === name) ?? null;
const held = actor => [...(actor.getFlag("azeroth-rpg", "aspects")?.held ?? [])];
const parsed = message => new DOMParser().parseFromString(message.content, "text/html");
const labels = card => (card.rolls[0]?.options?.provenance ?? []).map(p => p.label);
const aspectName = key => game.i18n.localize(`AZEROTH.Aspect.Name.${key}`);

/** A Ranger at a level with these talents taken and these things held and worn. */
async function rangerWith(name, { level = 9, ranks = {}, weapons = [], abilities = { dex: 16, wis: 14 } } = {}) {
  const ranger = await makeCharacter({ name, classes: [["Ranger", level]], weapons, abilities });
  for (const n of weapons) {
    const item = await until(() => itemNamed(ranger, n), `${n} held`);
    if (/arrows|bolts/i.test(n)) continue;
    await item.update({ "system.equipped": true });
    await until(() => ranger.items.get(item.id)?.system?.equipped === true, `${n} equipped`);
  }
  for (const [talent, rank] of Object.entries(ranks)) {
    const t = await until(() => talentNamed(ranger, talent), `${talent} on the sheet`);
    await t.update({ "system.taken": rank });
  }
  for (const [talent, rank] of Object.entries(ranks)) {
    await until(() => talentNamed(ranger, talent)?.system?.taken === rank, `${talent} at rank ${rank}`);
  }
  await settle();
  return ranger;
}

/**
 * A started fight holding these actors, with the turn events settled (D-627). A combatant takes the actor's token on
 * the viewed scene where it has one: `canvas/engaged.mjs#engagedInFight` reads `combatant.token`, so a combatant made
 * from the actor alone is never Engaged (the live run found Disengage's Focus missing for that reason).
 */
async function fightWith(actors) {
  const scene = canvas?.scene ?? null;
  const combat = await Combat.create(scene ? { scene: scene.id } : {});
  made.push(combat);
  await combat.activate();
  await combat.createEmbeddedDocuments("Combatant", actors.map(a => {
    const token = scene ? a.getActiveTokens(true).find(t => t.document?.parent?.id === scene.id)?.document ?? null : null;
    return token ? { actorId: a.id, tokenId: token.id, sceneId: scene.id } : { actorId: a.id };
  }));
  const settled = untilHook("combatTurnChange", 60000, c => c.id === combat.id);
  await combat.startCombat();
  await settled;
  await until(() => combat.combatants.every(c => c.getFlag("azeroth-rpg", "budget") !== undefined), "every combatant's budget", 30000);
  return combat;
}

/** A scene at five feet a square with the actors' linked tokens on it, viewed. */
async function sceneWith(placements, { width = 4000, height = 2000 } = {}) {
  const scene = await Scene.create({ name: "ZZ Ranger Rework Scene", width, height, grid: { size: 100, distance: 5, units: "ft" } });
  made.push(scene);
  await scene.view();
  const data = [];
  for (const { actor, x, y, side = "friendly" } of placements) {
    await actor.update({ "prototypeToken.actorLink": true });
    data.push(await tokenData(actor, { x, y, disposition: CONST.TOKEN_DISPOSITIONS[side === "friendly" ? "FRIENDLY" : "HOSTILE"] }));
  }
  await scene.createEmbeddedDocuments("Token", data);
  for (let i = 0; i < 60 && !placements.every(p => tokenDrawn(p.actor.getActiveTokens(true)[0])); i++) {
    await new Promise(r => setTimeout(r, 100));
  }
  await settle();
  return scene;
}

/**
 * The actor's turn in the NEXT round. `giveTurn` alone moves the turn back inside the round, which is the same turn
 * to every once-a-turn mark (`turnMark` keys on the round and the turn's index), so a case that means a new turn
 * moves the round on first.
 */
async function nextRoundTurn(combat, actor) {
  const moved = untilHook("combatTurnChange", 60000, c => c.id === combat.id);
  await combat.nextRound();
  await moved;
  return giveTurn(combat, actor);
}

/** Set a pool to a value - AFTER a fight starts, which begins every Momentum pool at 0. */
async function setPool(actor, name, value) {
  const pool = poolOf(actor, name);
  await actor.updatePool({ itemId: pool.itemId, kind: pool.kind, value });
  await until(() => poolOf(actor, name).value === value, `${value} ${name}`);
}

/** Move the fight on, turn by turn, to this actor's turn (its turn events settled). */
async function passTo(combat, actor, max = 6) {
  for (let i = 0; i < max; i++) {
    const settled = untilHook("combatTurnChange", 60000, c => c.id === combat.id);
    await combat.nextTurn();
    await settled;
    if (combat.combatant?.actorId === actor.id) return combat.combatant;
  }
  throw new Error(`${actor.name}'s turn never came round`);
}

/** A ghoul's Claws pressed on its own sheet at the defender, the die pinned: the attack's card. */
async function clawsAt(ghoul, defender, face = 15) {
  canvas.tokens.setTargets([defender.getActiveTokens(true)[0].id]);
  const sheet = await openSheet(ghoul);
  const unpin = pinDie(face);
  try {
    const control = await until(() => sheet.element?.querySelector('[data-action="rollAttack"][data-attack="0"]'), "the ghoul's Claws drawn");
    const posted = untilHook("createChatMessage", 30000, m => m.speaker?.actor === ghoul.id && m.flags?.["azeroth-rpg"]?.kind === "attack");
    control.click();
    const [card] = await posted;
    made.push(card);
    return card;
  } finally {
    unpin();
    await sheet.close();
    canvas.tokens.setTargets([]);
  }
}

/** Bind a Wolf to the Ranger as its companion, through the one door (D-643). */
async function wolfFor(ranger) {
  const feature = await until(() => featureNamed(ranger, "Companion"), "the Companion feature");
  const pack = game.packs.get("azeroth-rpg.bestiary");
  const index = await pack.getIndex();
  const entry = await pack.getDocument(index.find(e => e.name === "Wolf")._id);
  const wolf = await B().bind({ owner: ranger, feature, entry, kind: "companion", until: null });
  if (!wolf) throw new Error("no wolf was bound");
  made.push(wolf);
  return wolf;
}

/** The Aspect button on the Combat tab's panel, as the sheet draws it now. */
async function aspectButton(ranger, key) {
  const sheet = await openSheet(ranger);
  return until(() => sheet.element?.querySelector(`section[data-tab="combat"] [data-aspect-row="${key}"] [data-action="changeAspect"]`), `the ${key} button drawn`);
}

/** Press an Aspect's Take or Drop on the sheet, and wait for the record to say `expect`. */
async function pressAspect(ranger, key, expect) {
  const button = await aspectButton(ranger, key);
  button.click();
  if (expect) await until(() => expect(held(ranger)), `the Aspects to read ${JSON.stringify(expect.toString())}`);
  await settle();
}

/** The one chooser a door opened on this item, once rendered. */
async function chooserFor(item, ms = 10000) {
  return until(() => {
    const app = foundry.applications.instances.get(`azeroth-choose-${item.id}`);
    return app?.rendered && app.element?.querySelector(".azeroth-choose") ? app : null;
  }, `${item.name}'s chooser`, ms);
}

/** Pick by the option's text in a chooser. */
async function pick(app, text) {
  const select = app.element.querySelector("#azeroth-choose-select");
  const option = [...(select?.options ?? [])].find(o => o.textContent.trim().startsWith(text));
  if (!option) throw new Error(`the chooser offers no ${text}`);
  select.value = option.value;
  app.element.querySelector('button[data-action="choose"]').click();
  await until(() => !app.rendered, "the chooser to close");
}

/** Press a feature's sheet Use, the die pinned; resolves the card it posts (or null). */
async function pressUse(actor, featureName, { face = 15, ms = 20000, during = null } = {}) {
  const item = await until(() => featureNamed(actor, featureName), `${featureName} granted`);
  const sheet = await openSheet(actor);
  const unpin = pinDie(face);
  try {
    const control = await until(() => sheet.element?.querySelector(`section[data-tab="combat"] [data-item-id="${item.id}"] [data-action="useFeature"]`), `${featureName}'s Use drawn`);
    const posted = untilHook("createChatMessage", ms, m => m.flags?.["azeroth-rpg"]?.itemId === item.id).then(([m]) => m).catch(() => null);
    control.click();
    if (during) await during(item);
    const card = await posted;
    if (card) made.push(card);
    return card;
  } finally {
    unpin();
  }
}

/** One attack straight through the attack door, the die pinned. */
async function strike(actor, { face = 15, dc = 5, ranged = true, ...extra } = {}) {
  const weapon = actor.readyWeapons?.()[0] ?? null;
  const unpin = pinDie(face);
  try {
    const card = await workflows().rollTest({
      actor, kind: "attack", dc, title: weapon?.name ?? "Unarmed",
      damage: { rating: 3, kind: "physical", weaponRating: 3 },
      strike: { rangeKind: ranged ? "ranged" : "melee" }, weaponId: weapon?.id ?? null, traits: [], ...extra
    });
    if (card) made.push(card);
    return card;
  } finally {
    unpin();
  }
}

export function rangerReworkBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("The Ranger rework: Aspects, Disengage, Wild Bond and the ten clauses", function () {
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
      for (const doc of made.filter(d => d instanceof Combat)) await doc.delete().catch(() => {});
      if (wasViewing && !wasViewing.name?.startsWith("ZZ ")) await wasViewing.view().catch(() => {});
      await cleanup();
    });

    it("ASPECTS: the Combat tab takes the Hawk, the banner says so, and a second change in the turn is greyed in words", async function () {
      this.timeout(240000);
      const ranger = await rangerWith("ZZ RR Aspects", { level: 9, weapons: ["Shortbow", "Broadhead arrows"] });
      const ghoul = await makeNpc("Plagued Ghoul");
      // Out of a fight there is no turn: take and drop freely.
      await pressAspect(ranger, "hawk", h => h.includes("hawk"));
      const sheet = await openSheet(ranger);
      const chip = sheet.element.querySelector("[data-aspect-chip]");
      assert.ok(chip, "no Aspect chip on the banner");
      assert.include(chip.textContent, aspectName("hawk"));
      await pressAspect(ranger, "hawk", h => !h.includes("hawk"));
      // A level not reached says the level in words.
      const pack = sheet.element.querySelector('section[data-tab="combat"] [data-aspect-row="pack"]');
      assert.notOk(pack?.querySelector('[data-action="changeAspect"]'), "an Aspect not yet learned drew a control");
      assert.include(pack.querySelector("[data-aspect-why]")?.textContent ?? "", "11");
      // In a fight: once a turn, using no action.
      const combat = await fightWith([ranger, ghoul]);
      const mine = await giveTurn(combat, ranger);
      const halves = mine.budget.halfActions;
      await pressAspect(ranger, "hawk", h => h.includes("hawk"));
      assert.equal(combat.getCombatantsByActor(ranger)[0].budget.halfActions, halves, "taking an Aspect spent an action");
      const monkey = await aspectButton(ranger, "monkey");
      await until(() => monkey.isConnected ? monkey.disabled : true, "the Monkey's control greyed");
      const fresh = await aspectButton(ranger, "monkey");
      assert.isTrue(fresh.disabled, "a second change this turn is open");
      assert.include(fresh.closest("[data-aspect-row]").querySelector("[data-aspect-why]")?.textContent ?? "", game.i18n.localize("AZEROTH.Aspect.Refuse.OncePerTurn"));
      await sheet.close().catch(() => {});
    });

    it("HAWK and DEADEYE: +1 on a ranged weapon attack's damage at every level, and the tier with a full Quarry", async function () {
      this.timeout(240000);
      const ranger = await rangerWith("ZZ RR Hawk", { level: 9, weapons: ["Shortbow", "Broadhead arrows"], ranks: { Deadeye: 1 } });
      await pressAspect(ranger, "hawk", h => h.includes("hawk"));
      const ranged = await strike(ranger, { ranged: true });
      assert.include(labels(ranged), aspectName("hawk"), "the Hawk's +1 is not on the ranged attack");
      const hawkRow = ranged.rolls[0].options.provenance.find(p => p.label === aspectName("hawk"));
      assert.equal(hawkRow?.value, 1, "the Hawk gave other than 1");
      const melee = await strike(ranger, { ranged: false });
      assert.notInclude(labels(melee), aspectName("hawk"), "the Hawk reached a melee attack");
      // Deadeye: *While your Quarry is full, the Aspect of the Hawk adds your tier ... in place of its own number.*
      const quarry = poolOf(ranger, "quarry");
      assert.ok(quarry, "the Ranger holds no Quarry pool");
      assert.isAbove(ranger.system.tier, 1, "a tier 1 Ranger's number is the Hawk's own: the case proves nothing");
      await setPool(ranger, "quarry", quarry.max);
      const full = await strike(ranger, { ranged: true });
      assert.equal(full.rolls[0].options.provenance.find(p => p.label === aspectName("hawk"))?.value, ranger.system.tier, "Deadeye did not set the tier");
    });

    it("MONKEY: +1 Defense against a melee attack while wielding a melee weapon; WING CLIP costs 1 Focus under it", async function () {
      this.timeout(240000);
      const ranger = await rangerWith("ZZ RR Monkey", { level: 9, weapons: ["Longsword"], ranks: { "Wing Clip": 1 } });
      const ghoul = await makeNpc("Plagued Ghoul");
      await sceneWith([{ actor: ranger, x: 1000, y: 1000 }, { actor: ghoul, x: 1100, y: 1000, side: "hostile" }]);
      const { prepareRoll, targetSnapshots } = await import("../applications/roll-dialog.mjs");
      const token = ranger.getActiveTokens(true)[0];
      const before = prepareRoll(ghoul, { kind: "attack", rangeKind: "melee", targets: targetSnapshots([token]) });
      assert.equal(before.dc, ranger.system.defense, "the melee attack is not read against the Ranger's own Defense");
      const plainLine = ranger.riderLines({ weapon: "melee" }).find(l => l.identifier === "wing-clip");
      assert.equal(plainLine?.cost, 2, "Wing Clip's own price is not 2");
      await pressAspect(ranger, "monkey", h => h.includes("monkey"));
      const after = prepareRoll(ghoul, { kind: "attack", rangeKind: "melee", targets: targetSnapshots([token]) });
      assert.equal(after.dc, before.dc + 1, "the Monkey did not raise the Defense against melee");
      const ranged = prepareRoll(ghoul, { kind: "attack", rangeKind: "ranged", targets: targetSnapshots([token]) });
      assert.equal(ranged.dc, before.dc, "the Monkey raised the Defense against a ranged attack");
      const monkeyLine = ranger.riderLines({ weapon: "melee" }).find(l => l.identifier === "wing-clip");
      assert.equal(monkeyLine?.cost, 1, "Wing Clip does not cost 1 Focus under the Monkey");
      // The Parry's Focus rides the Parry door's gains (`actions.mjs#parryNow`).
      const { monkeyParryGains } = await import("../effects/ranger-aspects.mjs");
      assert.deepEqual(monkeyParryGains(ranger).map(g => [g.pool, g.amount]), [["focus", 1]]);
    });

    it("CHEETAH: +10 Speed, lost on taking damage until the start of the Ranger's next turn; TRAPPER keeps it against a Snared striker", async function () {
      this.timeout(240000);
      const ranger = await rangerWith("ZZ RR Cheetah", { level: 9 });
      const ghoul = await makeNpc("Plagued Ghoul");
      const base = ranger.system.speed;
      await pressAspect(ranger, "cheetah", h => h.includes("cheetah"));
      await until(() => ranger.system.speed === base + 10, "the Cheetah's +10 feet");
      const combat = await fightWith([ranger, ghoul]);
      await giveTurn(combat, ghoul);
      await ranger.applyDamage(2, { attack: true, by: ghoul });
      await until(() => ranger.system.speed === base, "the Cheetah's benefits lost to damage");
      const sheet = await openSheet(ranger);
      assert.ok(sheet.element.querySelector('[data-aspect-row="cheetah"] [data-aspect-lost]'), "the panel does not say the Cheetah is lost");
      // *until the start of your next turn*: the Ranger's turn in the NEXT round.
      await nextRoundTurn(combat, ranger);
      await until(() => ranger.system.speed === base + 10, "the Cheetah back at the Ranger's turn");
      await sheet.close().catch(() => {});
    });

    it("BEAST: the companion's attacks +1 through its bond, and a Boon to follow a trail on the Survival Test's dialog", async function () {
      this.timeout(240000);
      const ranger = await rangerWith("ZZ RR Beast", { level: 9 });
      const wolf = await wolfFor(ranger);
      const before = Number(wolf.system.damageBonus) || 0;
      await pressAspect(ranger, "beast", h => h.includes("beast"));
      await until(() => (Number(wolf.system.damageBonus) || 0) === before + 1, "the Beast's +1 on the wolf");
      const { prepareRoll } = await import("../applications/roll-dialog.mjs");
      const p = prepareRoll(ranger, { kind: "skill", skill: "survival" });
      assert.ok(p.situational.judgement.find(l => l.id === "aspect-beast-trail"), "no trail Boon on the Survival Test");
      await pressAspect(ranger, "beast", h => !h.includes("beast"));
      await until(() => (Number(wolf.system.damageBonus) || 0) === before, "the Beast's +1 withdrawn");
    });

    it("PACK, WILD and WILD BOND: two auras through the one door, and the third Aspect asks which to drop", async function () {
      this.timeout(300000);
      const ranger = await rangerWith("ZZ RR Wild Bond", { level: 20 });
      const ally = await makeCharacter({ name: "ZZ RR Ally", classes: [["Warrior", 5]] });
      await sceneWith([{ actor: ranger, x: 1000, y: 1000 }, { actor: ally, x: 1200, y: 1000 }]);
      // The Party (D-658), so the two count as allies out of a fight (D-755's `countsAsAlly`).
      for (const member of [ranger, ally]) await member.setFlag("azeroth-rpg", "party", true);
      const allySpeed = ally.system.speed;
      await pressAspect(ranger, "pack", h => h.includes("pack"));
      await until(() => ally.system.speed === allySpeed + 10, "the Pack's +10 on the ally", 30000);
      await pressAspect(ranger, "wild", h => h.includes("pack") && h.includes("wild"));
      await until(() => (Number(ally.system.ward?.nature) || 0) >= 2, "the Wild's Ward 2 Nature on the ally", 30000);
      assert.isAtMost(Number(ally.system.ward.nature), 10, "the Wild pushed a Ward past 05's cap");
      // A third: the chooser asks which to drop.
      const aspects = featureNamed(ranger, "Aspects");
      const button = await aspectButton(ranger, "hawk");
      button.click();
      await pick(await chooserFor(aspects), aspectName("pack"));
      await until(() => held(ranger).includes("hawk") && !held(ranger).includes("pack"), "the Pack dropped for the Hawk");
      await until(() => ally.system.speed === allySpeed, "the Pack's aura lifted", 30000);
      assert.isAtLeast(Number(ally.system.ward?.nature) || 0, 2, "the Wild went with the Pack");
    });

    it("DISENGAGE: a Reaction from the sheet, the encounter's first free with 1 Focus when Engaged, the next paid", async function () {
      this.timeout(300000);
      const ranger = await rangerWith("ZZ RR Disengage", { level: 11, weapons: ["Longsword"] });
      const ghoul = await makeNpc("Plagued Ghoul");
      await sceneWith([{ actor: ranger, x: 1000, y: 1000 }, { actor: ghoul, x: 1100, y: 1000, side: "hostile" }]);
      const combat = await fightWith([ranger, ghoul]);
      await giveTurn(combat, ranger);
      await setPool(ranger, "focus", 2);
      const card = await pressUse(ranger, "Disengage");
      assert.ok(card, "Disengage was refused");
      await until(() => ranger.statuses.has("disengaging"), "the Ranger Disengaging");
      await until(() => poolOf(ranger, "focus").value === 3, "the free Disengage and the Engaged Focus");
      // The Reaction is spent: a second this round is refused in words.
      const second = await pressUse(ranger, "Disengage", { ms: 4000 });
      assert.notOk(second, "a second Reaction this round was allowed");
      // The next round, out of reach: it costs 1 Focus and gives none.
      await ghoul.getActiveTokens(true)[0].document.update({ x: 3000, y: 1000 }, { animate: false });
      await until(() => ghoul.getActiveTokens(true)[0]?.document?.x === 3000, "the ghoul out of reach");
      await nextRoundTurn(combat, ranger);
      await setPool(ranger, "focus", 2);
      const paid = await pressUse(ranger, "Disengage");
      assert.ok(paid, "the second Disengage was refused");
      await until(() => poolOf(ranger, "focus").value === 1, "the paid Disengage's 1 Focus");
    });

    it("SNAKE TRAP: the Snare asks for 2 Focus as it is set, and a failed Body Test at the Spell DC lays Poisoned at the rank", async function () {
      this.timeout(300000);
      const ranger = await rangerWith("ZZ RR Snake", { level: 9, ranks: { Trapper: 1, "Snake Trap": 1 } });
      const ghoul = await makeNpc("Plagued Ghoul");
      await sceneWith([{ actor: ranger, x: 1000, y: 1000 }, { actor: ghoul, x: 1300, y: 1000, side: "hostile" }]);
      const combat = await fightWith([ranger, ghoul]);
      await giveTurn(combat, ranger);
      await setPool(ranger, "focus", 3);
      const card = await pressUse(ranger, "Snare", { during: async item => pick(await chooserFor(item), game.i18n.format("AZEROTH.SnakeTrap.Spend", { talent: "Snake Trap", n: 2 })) });
      assert.ok(card, "the Snare was refused");
      await until(() => poolOf(ranger, "focus").value === 1, "Snake Trap's 2 Focus");
      const flags = card.flags["azeroth-rpg"];
      assert.equal(flags.poisons?.[0]?.poisoned, 1, "the card does not carry Poisoned at the rank");
      const test = parsed(card).querySelector('[data-action="resistTest"][data-purpose="poison"]');
      assert.ok(test, "no Body Test on the Snare's card");
      assert.include(test.textContent, String(ranger.system.spellDC), "the Test is not at the Spell DC");
      // The ghoul walks into the Snare: the catch the poison Test needs (`snarePoisonEligible`).
      const { regionFlagsFromCard } = await import("../dice/chat.mjs");
      const { regionDataFor } = await import("../canvas/regions.mjs");
      const snare = featureNamed(ranger, "Snare");
      await canvas.scene.createEmbeddedDocuments("Region", [regionDataFor({
        item: snare, areaText: snare.system.area, scene: canvas.scene, origin: { x: 1900, y: 1050 }, flags: regionFlagsFromCard(card, ranger, snare)
      })]);
      const walker = ghoul.getActiveTokens(true)[0].document;
      const entered = untilHook("azerothAreasEntered", 30000, t => t.id === walker.id);
      await walker.move({ x: 1700, y: 1000 }, { animate: false });
      await entered;
      await until(() => ghoul.effects.find(e => e.statuses?.has("entangled")), "the Snare's catch");
      ghoul.getActiveTokens(true)[0].control({ releaseOthers: true });
      const fail = pinDie(1);
      try {
        await CARD_ACTIONS.resistTest(test, game.messages.get(card.id));
      } finally {
        fail();
      }
      await until(() => ghoul.effects.find(e => e.statuses?.has("poisoned")), "Poisoned laid on the failed Test", 20000);
      canvas.tokens.releaseAll();
    });

    it("SIC 'EM under the Beast costs 1 Focus, and DETERRENCE under the Monkey gives 1 Focus on a melee miss, once a round", async function () {
      this.timeout(300000);
      const ranger = await rangerWith("ZZ RR Clauses", { level: 9, weapons: ["Longsword"], ranks: { "Sic 'Em": 1, Deterrence: 1 } });
      const wolf = await wolfFor(ranger);
      const ghoul = await makeNpc("Plagued Ghoul");
      const combat = await fightWith([ranger, ghoul]);
      await giveTurn(combat, ranger);
      await pressAspect(ranger, "beast", h => h.includes("beast"));
      await setPool(ranger, "focus", 5);
      const sic = await pressUse(ranger, "Sic 'Em");
      assert.ok(sic, "Sic 'Em was refused");
      await until(() => poolOf(ranger, "focus").value === 4, "Sic 'Em at 1 Focus under the Beast");
      assert.ok(wolf, "no companion");
      // Deterrence the next round, under the Monkey.
      await nextRoundTurn(combat, ranger);
      await pressAspect(ranger, "monkey", h => h.includes("monkey"));
      await setPool(ranger, "focus", 5);
      const det = await pressUse(ranger, "Deterrence");
      assert.ok(det, "Deterrence was refused");
      await until(() => poolOf(ranger, "focus").value === 2, "Deterrence's 3 Focus");
      await giveTurn(combat, ghoul);
      const row = { tokenId: null, sceneId: null, actorId: ranger.id, name: ranger.name, defense: 30 };
      await strike(ghoul, { ranged: false, face: 2, dc: 30, targets: [row], budget: "none" });
      await until(() => poolOf(ranger, "focus").value === 3, "Deterrence's Focus on the melee miss");
      await strike(ghoul, { ranged: false, face: 2, dc: 30, targets: [row], budget: "none" });
      await settle();
      await new Promise(r => setTimeout(r, 1500));
      assert.equal(poolOf(ranger, "focus").value, 3, "Deterrence gave Focus twice in a round");
    });

    it("STEADY AIM and LONGSHOT under the Hawk: Steady's Boon carries to the turn's later ranged attacks, and long range takes no Bane", async function () {
      this.timeout(240000);
      const ranger = await rangerWith("ZZ RR Steady", { level: 9, weapons: ["Shortbow", "Broadhead arrows"], ranks: { "Steady Aim": 2, Longshot: 2 } });
      const ghoul = await makeNpc("Plagued Ghoul");
      const combat = await fightWith([ranger, ghoul]);
      await giveTurn(combat, ranger);
      await pressAspect(ranger, "hawk", h => h.includes("hawk"));
      const { prepareRoll } = await import("../applications/roll-dialog.mjs");
      const long = prepareRoll(ranger, { kind: "attack", rangeKind: "ranged", rangeBand: { band: "long", banes: 1 } });
      assert.notOk(long.situational.automatic.find(l => l.id === "longRange"), "Longshot left the long-range Bane");
      assert.ok(long.situational.automatic.find(l => l.id === "longshot-aspect"), "Longshot's line is not named");
      await strike(ranger, { ranged: true, chosen: ["steady"] });
      const next = prepareRoll(ranger, { kind: "attack", rangeKind: "ranged" });
      assert.ok(next.situational.automatic.find(l => l.id === "steady-aim-aspect"), "Steady's Boon did not carry under the Hawk");
    });

    /* ---- The architect's review of Phases 4 and 5: the cases the first run did not press ---- */

    it("CHEETAH'S FOCUS: a turn that moved still refills 2 Focus at the next turn's start while the Cheetah is held, and nothing once it is dropped", async function () {
      this.timeout(300000);
      const ranger = await rangerWith("ZZ RR Cheetah Focus", { level: 9 });
      const ghoul = await makeNpc("Plagued Ghoul");
      await pressAspect(ranger, "cheetah", h => h.includes("cheetah"));
      const combat = await fightWith([ranger, ghoul]);
      const mine = await giveTurn(combat, ranger);
      await setPool(ranger, "focus", 0);
      // A turn that moves: the Move paid through the door Disengage uses (the measure 02's Focus reads, door 9).
      assert.isTrue((await mine.spendMoveAction()).ok, "the Move was not paid");
      await passTo(combat, ghoul);
      await until(() => mine.getFlag("azeroth-rpg", "lastTurn")?.moved === true, "the moved turn recorded at its end", 30000);
      await passTo(combat, ranger);
      await until(() => poolOf(ranger, "focus").value === 2, "the Cheetah's 2 Focus after a turn that moved", 30000);
      // Dropped on its own turn (once a turn, no action): the same moved turn refills nothing.
      await pressAspect(ranger, "cheetah", h => !h.includes("cheetah"));
      await setPool(ranger, "focus", 0);
      assert.isTrue((await mine.spendMoveAction()).ok, "the second Move was not paid");
      const round = combat.round;
      await passTo(combat, ghoul);
      await until(() => {
        const t = mine.getFlag("azeroth-rpg", "lastTurn");
        return t?.moved === true && t.round === round;
      }, "the second moved turn recorded", 30000);
      await passTo(combat, ranger);
      await until(() => (mine.getFlag("azeroth-rpg", "budget")?.halfActions ?? 0) === 2, "the Ranger's turn starting", 30000);
      await settle();
      await new Promise(r => setTimeout(r, 750));
      assert.equal(poolOf(ranger, "focus").value, 0, "Focus refilled after a moved turn with the Cheetah dropped");
    });

    it("TRAPPER: under the Cheetah, a blow from a creature the Ranger's Snare holds keeps the +10; another creature's blow takes it", async function () {
      this.timeout(300000);
      const ranger = await rangerWith("ZZ RR Trapper", { level: 9, ranks: { Trapper: 1 } });
      const caught = await makeNpc("Plagued Ghoul");
      const loose = await makeNpc("Plagued Ghoul");
      const base = ranger.system.speed;
      await pressAspect(ranger, "cheetah", h => h.includes("cheetah"));
      await until(() => ranger.system.speed === base + 10, "the Cheetah's +10 feet");
      await sceneWith([{ actor: ranger, x: 1000, y: 1000 }, { actor: caught, x: 1300, y: 1000, side: "hostile" },
        { actor: loose, x: 1300, y: 1600, side: "hostile" }]);
      const combat = await fightWith([ranger, caught, loose]);
      await giveTurn(combat, ranger);
      const card = await pressUse(ranger, "Snare");
      assert.ok(card, "the Snare was refused");
      // The Snare's area, as the card places it, and the caught creature walking into it (the Snake Trap case's way).
      const { regionFlagsFromCard } = await import("../dice/chat.mjs");
      const { regionDataFor } = await import("../canvas/regions.mjs");
      const snare = featureNamed(ranger, "Snare");
      await canvas.scene.createEmbeddedDocuments("Region", [regionDataFor({
        item: snare, areaText: snare.system.area, scene: canvas.scene, origin: { x: 1900, y: 1050 }, flags: regionFlagsFromCard(card, ranger, snare)
      })]);
      const walker = caught.getActiveTokens(true)[0].document;
      const entered = untilHook("azerothAreasEntered", 30000, t => t.id === walker.id);
      await walker.move({ x: 1700, y: 1000 }, { animate: false });
      await entered;
      await until(() => caught.effects.find(e => e.statuses?.has("entangled") && e.flags?.["azeroth-rpg"]?.snare?.source === ranger.uuid),
        "the Snare's catch, marked as this Ranger's", 30000);
      await giveTurn(combat, caught);
      await ranger.applyDamage(2, { attack: true, by: caught });
      await settle();
      await new Promise(r => setTimeout(r, 1000));
      assert.equal(ranger.system.speed, base + 10, "a blow from the Snared creature took the Cheetah's benefits");
      assert.notOk(ranger.getFlag("azeroth-rpg", "aspects")?.loss, "a loss was marked for the Snared creature's blow");
      await giveTurn(combat, loose);
      await ranger.applyDamage(2, { attack: true, by: loose });
      await until(() => ranger.system.speed === base, "the Cheetah lost to a creature no Snare holds");
    });

    it("MONKEY'S PARRY: a held Parry pressed on the ghoul's card gives 1 Focus beside what it costs", async function () {
      this.timeout(240000);
      const ranger = await rangerWith("ZZ RR Monkey Parry", { level: 9, weapons: ["Longsword"] });
      const ghoul = await makeNpc("Plagued Ghoul");
      await sceneWith([{ actor: ranger, x: 1000, y: 1000 }, { actor: ghoul, x: 1100, y: 1000, side: "hostile" }]);
      await pressAspect(ranger, "monkey", h => h.includes("monkey"));
      await setPool(ranger, "quarry", 2);
      await setPool(ranger, "focus", 1);
      const { parryPoolFor, PARRY_COST } = await import("../rules/reactions.mjs");
      const payer = parryPoolFor(ranger.poolSnapshot());
      assert.ok(payer, "the Ranger holds no pool that pays a Parry");
      const blow = await clawsAt(ghoul, ranger, 16);
      assert.isTrue(blow.rolls[0].outcome.success, "the pinned Claws missed");
      const parry = parsed(blow).querySelector('button[data-action="reactParry"][data-target-index="0"]');
      assert.ok(parry, "the card offers the Ranger no Parry");
      const unpin = pinDie(20);
      try {
        const answered = await CARD_ACTIONS.reactParry(parry, game.messages.get(blow.id));
        assert.ok(answered, "the Parry was refused");
        made.push(answered);
      } finally {
        unpin();
      }
      const expected = 1 + 1 - (payer.name === "focus" ? PARRY_COST : 0);
      await until(() => poolOf(ranger, "focus").value === expected, "the Monkey's 1 Focus on the held Parry");
      assert.equal(ranger.getFlag("azeroth-rpg", "mitigate")?.reaction, "parry", "the Parry did not hold");
    });

    it("PACK TACTICS and MASTER OF WILDS: the companion takes 20 feet under the Pack while an ally takes 10, and the tier under the Beast", async function () {
      this.timeout(300000);
      const ranger = await rangerWith("ZZ RR Tactics", { level: 11, ranks: { "Pack Tactics": 1, "Master of Wilds": 1 } });
      const wolf = await wolfFor(ranger);
      const ally = await makeCharacter({ name: "ZZ RR Tactics Ally", classes: [["Warrior", 5]] });
      await sceneWith([{ actor: ranger, x: 1000, y: 1000 }, { actor: wolf, x: 1200, y: 1000 }, { actor: ally, x: 1000, y: 1200 }]);
      for (const member of [ranger, ally]) await member.setFlag("azeroth-rpg", "party", true);
      // 04's Master of Wilds: *The Aspect of the Beast adds your tier to your companion's damage in place of its own number.*
      const damage = Number(wolf.system.damageBonus) || 0;
      await pressAspect(ranger, "beast", h => h.includes("beast"));
      await until(() => (Number(wolf.system.damageBonus) || 0) === damage + ranger.system.tier, "the tier on the wolf's damage", 30000);
      assert.isAbove(ranger.system.tier, 1, "the case's tier is 1, where the tier and the Beast's own 1 agree");
      await pressAspect(ranger, "beast", h => !h.includes("beast"));
      await until(() => (Number(wolf.system.damageBonus) || 0) === damage, "the Beast's damage withdrawn", 30000);
      // 04's Pack Tactics: *your companion's Speed rises by 20 feet rather than 10.*
      const wolfSpeed = wolf.system.speed;
      const allySpeed = ally.system.speed;
      await pressAspect(ranger, "pack", h => h.includes("pack"));
      await until(() => ally.system.speed === allySpeed + 10, "the Pack's +10 on the ally", 30000);
      await until(() => wolf.system.speed === wolfSpeed + 20, "Pack Tactics' +20 on the companion", 30000);
      await settle();
      assert.equal(wolf.system.speed, wolfSpeed + 20, "the companion took both rows, not the stronger");
    });

    it("MASTER OF THE LAND: the Pack reaches an ally 50 feet off and not one 70 feet off", async function () {
      this.timeout(300000);
      const ranger = await rangerWith("ZZ RR Land", { level: 11, ranks: { "Master of the Land": 1 } });
      const near = await makeCharacter({ name: "ZZ RR Land Near", classes: [["Warrior", 5]] });
      const far = await makeCharacter({ name: "ZZ RR Land Far", classes: [["Warrior", 5]] });
      // A hundred pixels is five feet: 50 feet and 70 feet, square to square.
      await sceneWith([{ actor: ranger, x: 1000, y: 1000 }, { actor: near, x: 2000, y: 1000 }, { actor: far, x: 2400, y: 1200 }]);
      for (const member of [ranger, near, far]) await member.setFlag("azeroth-rpg", "party", true);
      const nearSpeed = near.system.speed;
      const farSpeed = far.system.speed;
      await pressAspect(ranger, "pack", h => h.includes("pack"));
      await until(() => near.system.speed === nearSpeed + 10, "the Pack reaching 50 feet", 30000);
      await settle();
      await new Promise(r => setTimeout(r, 1500));
      assert.equal(far.system.speed, farSpeed, "the Pack reached past 60 feet");
    });

    it("WILD'S BOON: a poison's Body Test pressed on the attack card carries one more Boon once the Ranger stands in the Aspect of the Wild", async function () {
      this.timeout(300000);
      const ranger = await rangerWith("ZZ RR Wild Boon", { level: 17 });
      const rogue = await makeCharacter({ name: "ZZ RR Wild Poisoner", classes: [["Rogue", 3]], weapons: ["Dagger"] });
      const dagger = await until(() => itemNamed(rogue, "Dagger"), "the Dagger held");
      await dagger.update({ "system.equipped": true });
      await sceneWith([{ actor: ranger, x: 1000, y: 1000, side: "hostile" }, { actor: rogue, x: 1100, y: 1000 }]);
      const { attackWithDialog } = await import("../applications/actions.mjs");
      const poisonTest = async () => {
        if (!rogue.items.get(dagger.id)?.getFlag("azeroth-rpg", "coating")) {
          const tears = await give(rogue, "Serpent's tears");
          await workflows().useGear({ actor: rogue, item: tears });
          await until(() => rogue.items.get(dagger.id)?.getFlag("azeroth-rpg", "coating"), "the poison on the dagger");
        }
        canvas.tokens.setTargets([ranger.getActiveTokens(true)[0].id]);
        let card = null;
        const unpin = pinDie(18);
        try {
          card = await attackWithDialog(rogue, rogue.items.get(dagger.id));
        } finally {
          unpin();
          canvas.tokens.setTargets([]);
        }
        assert.ok(card, "the poisoned blow posted no card");
        made.push(card);
        const button = parsed(card).querySelector('[data-action="resistTest"][data-purpose="poison"]');
        assert.ok(button, "the card offers no Test for the poison");
        const posted = untilHook("createChatMessage", 30000, m => m.speaker?.actor === ranger.id && (m.rolls?.length ?? 0) > 0).then(([m]) => m);
        ranger.getActiveTokens(true)[0].control({ releaseOthers: true });
        const pass = pinDie(20);
        try {
          await CARD_ACTIONS.resistTest(button, game.messages.get(card.id));
        } finally {
          pass();
          canvas.tokens.releaseAll();
        }
        const test = await posted;
        made.push(test);
        return Number(test.rolls[0].options.boons) || 0;
      };
      const without = await poisonTest();
      await pressAspect(ranger, "wild", h => h.includes("wild"));
      await until(() => ranger.effects.some(e => e.flags?.["azeroth-rpg"]?.aura?.group === "aspect:wild"), "the Wild laid on the Ranger by the aura door", 30000);
      const withWild = await poisonTest();
      assert.equal(withWild, without + 1, "the Wild gave the poison's Body Test no Boon");
    });
  });
}
