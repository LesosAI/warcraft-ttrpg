/**
 * **08 §13'S ATTACK AND AREA DEVICES, THROUGH THE REAL DOOR** (Phase 10): every Device is embedded from the gear
 * pack and used through `workflows.useGear`, on a real scene with tokens and pinned dice. The rays hit and miss
 * through the attack door, a Test a hit asks is the creature's own Resist card, the Mortar and the cones place
 * their area through the one area door, and the Bomb Dispenser drops a bomb a step for its minute and then
 * stops. Phase 11 adds the Deflectors' Ward, the Recombobulators' cure, the Cloaking Device's minute and the
 * Gyrofreeze Ice Reflector's answer to a landed blow. Every assertion reads what the door wrote on the actor, the
 * item or the card. Registered as
 * `azeroth-rpg.gear-devices`.
 */

import { cleanup, made, makeCharacter, makeNpc, give, pinDie, quietScrollingText, settle, tokenData, tokenDrawn } from "./fixtures.mjs";
import { chooser, fightWith, freshTurn, pick, pressCard, sceneWith, tokenOf, until } from "./quench-chronomancer-common.mjs";
import { npcSwing, pressBoard } from "./quench-witch-hunter-common.mjs";
import { cancelPick, pickState } from "../canvas/place.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";
import { DEFLECTOR_FLAG, DEVICE_CARD_FLAG, DISPENSER_FLAG, GUARD_FLAG, MECHANICAL_WALL_FLAG, SETUP_FLAG, SHRINK_DEVICE_FLAG } from "../rules/gear-devices.mjs";

const SCOPE = "azeroth-rpg";
const workflows = () => game.system.azeroth.workflows;
const keep = card => { if (card instanceof ChatMessage) made.push(card); return card; };
const deviceCards = (key, mode = null) => game.messages.contents.filter(m => m.flags?.[SCOPE]?.[DEVICE_CARD_FLAG]?.key === key
  && (mode === null || m.flags[SCOPE][DEVICE_CARD_FLAG].mode === mode));
const testCards = key => game.messages.contents.filter(m => m.flags?.[SCOPE]?.kind === "areaTest" && m.flags[SCOPE][DEVICE_CARD_FLAG]?.key === key);
const has = (actor, status) => actor.statuses?.has(status) === true;
const budgetOf = actor => actor.activeFight?.()?.getCombatantsByActor(actor)?.[0]?.budget?.halfActions ?? null;

async function warningsDuring(fn) {
  const warned = [];
  const original = ui.notifications.warn;
  ui.notifications.warn = function (message, ...rest) { warned.push(String(message)); return original.call(this, message, ...rest); };
  try { return { result: await fn(), warned }; }
  finally { ui.notifications.warn = original; }
}

/** Aim at one creature and use the Device with every d20 pinned to `face`. */
async function fireAt(actor, item, target, face) {
  canvas.tokens.setTargets([tokenOf(target).id]);
  const unpin = pinDie(face);
  try { return keep(await workflows().useGear({ actor, item })); }
  finally { unpin(); canvas.tokens.setTargets([]); }
}

/** The scene `sceneWith` builds, at `feet` a square: the Mortar's 300 feet does not fit a 5-foot board. */
async function wideScene(placements, feet) {
  const scene = await Scene.create({ name: "ZZ Gear Device Range", width: 4000, height: 1600, grid: { size: 100, distance: feet, units: "ft" } });
  made.push(scene);
  await scene.view();
  await until(() => canvas.scene?.id === scene.id && canvas.ready, "the scene viewed");
  const data = [];
  for (const { actor, x, y, side = "friendly" } of placements) {
    await actor.update({ "prototypeToken.actorLink": true });
    data.push(await tokenData(actor, { x, y, actorLink: true, disposition: CONST.TOKEN_DISPOSITIONS[side === "friendly" ? "FRIENDLY" : "HOSTILE"] }));
  }
  await scene.createEmbeddedDocuments("Token", data);
  await until(() => placements.every(p => tokenDrawn(tokenOf(p.actor))), "every token drawn");
  await settle();
  return scene;
}

async function raptor(name = "Raptor") {
  const foe = await makeNpc(name);
  await foe.update({ "system.ap.body": 0, "system.health.max": 40, "system.health.value": 40 });
  return foe;
}

export function gearDevicesBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("08 section 13's attack and area Devices (Phase 10)", function () {
    let dialogWas = null;
    let restoreText = null;

    before(async function () {
      dialogWas = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
      restoreText = await quietScrollingText();
    });

    after(async function () {
      this.timeout(120000);
      if (dialogWas !== null) await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, dialogWas);
      await cleanup();
      if (restoreText) await restoreText();
    });

    it("DISCOMBOBULATOR RAY: a hit lays Stunned to the target's next turn; a miss lays nothing", async function () {
      this.timeout(120000);
      const actor = await makeCharacter({ name: "ZZ GD Discombob", classes: [["Warrior", 3]], abilities: { dex: 16 } });
      const foe = await raptor();
      await sceneWith([{ actor, x: 500, y: 500 }, { actor: foe, x: 800, y: 500, side: "hostile" }]);
      const combat = await fightWith([actor, foe]);
      const ray = await give(actor, "Discombobulator Ray");
      assert.equal(ray.system.use.kind, "device", "the held ray carries no device Use");
      await freshTurn(actor, 2);
      const miss = await fireAt(actor, ray, foe, 1);
      assert.ok(miss, "the missed shot posted no card");
      assert.isFalse(miss.flags[SCOPE][DEVICE_CARD_FLAG].hit, "the card records a hit for a miss");
      await settle();
      assert.isFalse(has(foe, "stunned"), "a miss laid Stunned");
      await freshTurn(actor, 1);
      const hit = await fireAt(actor, ray, foe, 20);
      assert.ok(hit?.flags[SCOPE][DEVICE_CARD_FLAG].hit, "the pinned 20 did not hit");
      await until(() => has(foe, "stunned"), "Stunned on the target");
      const effect = foe.effects.find(e => e.statuses?.has("stunned"));
      const mine = combat.getCombatantsByActor(foe)[0];
      assert.equal(effect.duration?.expiry, "turnStart", "Stunned does not end at a turn's start");
      assert.equal(effect.start?.combatant, mine.id, "Stunned is not keyed to the target's own turn");
    });

    it("GNOMISH NET-O-MATIC PROJECTOR: a hit asks a Reflex Test at DC 16; a failure lays Entangled with its escape, a pass nothing", async function () {
      this.timeout(120000);
      const actor = await makeCharacter({ name: "ZZ GD Netter", classes: [["Warrior", 3]], abilities: { dex: 16 } });
      const foe = await raptor();
      await sceneWith([{ actor, x: 500, y: 500 }, { actor: foe, x: 800, y: 500, side: "hostile" }]);
      const net = await give(actor, "Gnomish Net-o-Matic Projector");
      const key = net.system.identifier;
      const before = testCards(key).length;
      const miss = await fireAt(actor, net, foe, 1);
      assert.ok(miss, "the missed shot posted no card");
      await settle();
      assert.equal(testCards(key).length, before, "a miss asked a Test");
      for (const [face, entangled] of [[1, true], [20, false]]) {
        const held = testCards(key).length;
        await fireAt(actor, net, foe, 20);
        const card = await until(() => testCards(key).length > held && testCards(key).at(-1), "the Net's Test card");
        made.push(card);
        assert.equal(card.flags[SCOPE].area.dc, 16, "the Test is not at DC 16");
        assert.equal(card.flags[SCOPE].area.check.resilience, "reflex");
        const { release } = await pressCard(card, 'button[data-action="resistTest"]', { face });
        try {
          if (entangled) await until(() => has(foe, "entangled"), "Entangled on a failed Test");
          else { await settle(); await new Promise(r => setTimeout(r, 1500)); }
        } finally { await release(); }
        if (entangled) {
          // landCondition writes the escape on the effect AFTER the status lands: wait for exactly that.
          const effect = await until(() => foe.effects.find(e => e.statuses?.has("entangled") && e.flags?.[SCOPE]?.escape), "the Entangled's escape");
          assert.equal(effect.flags[SCOPE].escape.dc, 16, "the Entangled's escape is not at DC 16");
          assert.equal(effect.flags[SCOPE].escape.resilience, "reflex");
          await effect.delete();
        } else assert.isFalse(has(foe, "entangled"), "a passed Test laid Entangled");
      }
    });

    it("GNOMISH SHRINK RAY: a hit lowers Strength by 2 for a minute, and the effect ends; a miss lowers nothing", async function () {
      this.timeout(120000);
      const actor = await makeCharacter({ name: "ZZ GD Shrinker", classes: [["Warrior", 3]], abilities: { dex: 16 } });
      const target = await makeCharacter({ name: "ZZ GD Shrunk", classes: [["Warrior", 3]], abilities: { str: 14 } });
      await sceneWith([{ actor, x: 500, y: 500 }, { actor: target, x: 800, y: 500, side: "hostile" }]);
      const ray = await give(actor, "Gnomish Shrink Ray");
      const str = target.system.abilities.str.value;
      await fireAt(actor, ray, target, 1);
      await settle();
      assert.equal(target.system.abilities.str.value, str, "a miss lowered Strength");
      await fireAt(actor, ray, target, 20);
      const effect = await until(() => target.effects.find(e => e.flags?.[SCOPE]?.[SHRINK_DEVICE_FLAG]), "the Shrink Ray's effect");
      assert.equal(target.system.abilities.str.value, str - 2, "Strength did not fall by 2");
      assert.deepInclude({ value: effect.duration?.value, units: effect.duration?.units }, { value: 1, units: "minutes" }, "the effect does not last a minute");
      await game.time.advance(61);
      await until(() => !target.effects.has(effect.id), "the Shrink Ray's minute to end");
      assert.equal(target.system.abilities.str.value, str, "Strength did not come back");
    });

    it("GNOMISH DEATH RAY: a hit deals 6 Shadow through Ward, and every shot deals 1 to the user", async function () {
      this.timeout(120000);
      const actor = await makeCharacter({ name: "ZZ GD Death", classes: [["Warrior", 3]], abilities: { dex: 16 } });
      const foe = await raptor();
      await foe.update({ "system.ward.shadow": 2 });
      await sceneWith([{ actor, x: 500, y: 500 }, { actor: foe, x: 800, y: 500, side: "hostile" }]);
      const ray = await give(actor, "Gnomish Death Ray");
      let mine = actor.system.health.value;
      const foeHealth = foe.system.health.value;
      await fireAt(actor, ray, foe, 1);
      await until(() => actor.system.health.value === mine - 1, "the 1 damage to the user on a miss");
      assert.equal(foe.system.health.value, foeHealth, "a miss hurt the target");
      mine = actor.system.health.value;
      const card = await fireAt(actor, ray, foe, 20);
      assert.ok(card?.flags[SCOPE][DEVICE_CARD_FLAG].hit, "the pinned 20 did not hit");
      await until(() => actor.system.health.value === mine - 1, "the 1 damage to the user on a hit");
      const spec = card.flags[SCOPE].blowSpec;
      assert.equal(spec.rating, 6, "the ray's Rating is not 6");
      assert.equal(spec.school ?? spec.kind, "shadow", "the ray's damage is not Shadow");
      const row = card.flags[SCOPE].damageByTarget[0];
      assert.isAbove(row.wardTook, 0, "the target's Shadow Ward took nothing");
      const { release } = await pressCard(card, 'button[data-action="applyDamage"][data-target-index="0"]');
      try { await until(() => foe.system.health.value === foeHealth - row.damage, "the Death Ray's damage"); }
      finally { await release(); }
    });

    it("GOBLIN MORTAR: set up for a Full Action, refused the same turn and past 300 feet with nothing spent, then 5 damage in 10 feet", async function () {
      this.timeout(180000);
      const actor = await makeCharacter({ name: "ZZ GD Mortar", classes: [["Warrior", 3]] });
      const foe = await raptor();
      // 25 feet a square: the foe stands 250 feet off, and a press 16 squares off is about 390 feet.
      await wideScene([{ actor, x: 200, y: 500 }, { actor: foe, x: 1300, y: 500, side: "hostile" }], 25);
      const combat = await fightWith([actor, foe]);
      const mortar = await give(actor, "Goblin Mortar");
      await freshTurn(actor, 2);
      const setUp = keep(await workflows().useGear({ actor, item: mortar }));
      assert.equal(setUp?.flags[SCOPE][DEVICE_CARD_FLAG].mode, "setUp", "the first Use did not set the Mortar up");
      assert.ok(mortar.getFlag(SCOPE, SETUP_FLAG), "the item records no set-up");
      assert.equal(budgetOf(actor), 0, "the set-up was not a Full Action");
      const same = await warningsDuring(() => workflows().useGear({ actor, item: mortar }));
      assert.isNull(same.result, "the Mortar fired the turn it was set up");
      assert.isTrue(same.warned.some(w => w.includes(game.i18n.format("AZEROTH.GearDevice.Refuse.SetUpThisTurn", { name: "Goblin Mortar" }))), `no refusal in words: ${same.warned.join(" | ")}`);
      await freshTurn(actor, 2);
      assert.equal(combat.combatant?.actor?.id, actor.id);
      const halves = budgetOf(actor);
      const far = await warningsDuring(async () => {
        const pending = workflows().useGear({ actor, item: mortar });
        await until(() => pickState()?.mode === "point", "the Mortar's point");
        pressBoard({ x: 250 + 1600, y: 550 });
        // The refused point keeps the pick open, said in words; the user then cancels it.
        await new Promise(r => setTimeout(r, 500));
        assert.equal(pickState()?.mode, "point", "a point past 300 feet ended the pick");
        cancelPick();
        return pending;
      });
      assert.isNull(far.result, "a point past 300 feet was fired on");
      assert.isTrue(far.warned.some(w => w.includes("300")), `the far point was not refused in words: ${far.warned.join(" | ")}`);
      assert.equal(budgetOf(actor), halves, "the refused shot spent a Half-Action");
      const health = foe.system.health.value;
      const pending = workflows().useGear({ actor, item: mortar });
      await until(() => pickState()?.mode === "point", "the Mortar's point");
      pressBoard({ x: 1350, y: 550 });
      const card = keep(await pending);
      assert.equal(card?.flags[SCOPE][DEVICE_CARD_FLAG].mode, "area", "the shot posted no area card");
      assert.include(card.flags[SCOPE][DEVICE_CARD_FLAG].struck, foe.uuid, "the foe was not in the blast");
      await until(() => foe.system.health.value === health - 5, "the Mortar's 5 damage");
      assert.equal(budgetOf(actor), halves - 1, "the shot did not spend a Half-Action");
    });

    for (const [device, effectOf] of [
      ["SnowMaster 9000", (foe, other, actor, health) => ({ inside: has(foe, "slowed"), outside: has(other, "slowed") || has(actor, "slowed") })],
      ["Goblin Dragon Gun", (foe, other, actor, health) => ({ inside: foe.system.health.value === health.foe - 4, outside: other.system.health.value !== health.other || actor.system.health.value !== health.actor })]
    ]) {
      it(`${device.toUpperCase()}: only the creatures in the cone take it`, async function () {
        this.timeout(120000);
        const actor = await makeCharacter({ name: `ZZ GD ${device}`, classes: [["Warrior", 3]] });
        const foe = await raptor();
        const other = await raptor();
        await other.update({ name: "ZZ Raptor Aside" });
        // East of the user, 10 feet; south of it, 15 feet and out of an eastward cone.
        await sceneWith([{ actor, x: 500, y: 500 }, { actor: foe, x: 700, y: 500, side: "hostile" }, { actor: other, x: 500, y: 800, side: "hostile" }]);
        const item = await give(actor, device);
        const health = { foe: foe.system.health.value, other: other.system.health.value, actor: actor.system.health.value };
        const pending = workflows().useGear({ actor, item });
        await until(() => pickState()?.mode === "facing", `${device}'s aim`);
        pressBoard({ x: 1100, y: 550 });
        const card = keep(await pending);
        assert.equal(card?.flags[SCOPE][DEVICE_CARD_FLAG].mode, "area", "the cone posted no area card");
        assert.deepEqual(card.flags[SCOPE][DEVICE_CARD_FLAG].struck, [foe.uuid], "the cone caught the wrong creatures");
        await until(() => effectOf(foe, other, actor, health).inside, `${device}'s effect on the creature in the cone`);
        assert.isFalse(effectOf(foe, other, actor, health).outside, `${device} reached a creature outside the cone`);
      });
    }

    it("SALT SHAKER: asks a Body Test at DC 18; a failure lays Stunned, a pass nothing; no target is refused with nothing spent", async function () {
      this.timeout(120000);
      const actor = await makeCharacter({ name: "ZZ GD Salt", classes: [["Warrior", 3]] });
      const foe = await raptor();
      await sceneWith([{ actor, x: 500, y: 500 }, { actor: foe, x: 800, y: 500, side: "hostile" }]);
      const shaker = await give(actor, "Salt Shaker");
      const key = shaker.system.identifier;
      const none = await warningsDuring(() => workflows().useGear({ actor, item: shaker }));
      assert.isNull(none.result, "the Shaker was used with no target");
      assert.isTrue(none.warned.some(w => w.includes(game.i18n.format("AZEROTH.GearDevice.OneTarget", { name: "Salt Shaker" }))), `no refusal in words: ${none.warned.join(" | ")}`);
      for (const [face, stunned] of [[1, true], [20, false]]) {
        const card = await fireAt(actor, shaker, foe, 10);
        assert.ok(card, "the Shaker posted no Test card");
        assert.equal(card.flags[SCOPE].kind, "areaTest");
        assert.equal(card.flags[SCOPE].area.dc, 18);
        assert.equal(card.flags[SCOPE].area.check.resilience, "body");
        assert.equal(card.flags[SCOPE][DEVICE_CARD_FLAG].key, key);
        const { release } = await pressCard(card, 'button[data-action="resistTest"]', { face });
        try {
          if (stunned) await until(() => has(foe, "stunned"), "Stunned on a failed Test");
          else { await settle(); await new Promise(r => setTimeout(r, 1500)); }
        } finally { await release(); }
        if (stunned) await foe.effects.find(e => e.statuses?.has("stunned"))?.delete();
        else assert.isFalse(has(foe, "stunned"), "a passed Test laid Stunned");
      }
    });

    it("GOBLIN BOMB DISPENSER: a bomb at the user's feet now and each six seconds for the minute, then it stops", async function () {
      this.timeout(120000);
      const actor = await makeCharacter({ name: "ZZ GD Dispenser", classes: [["Warrior", 3]] });
      const foe = await raptor();
      await sceneWith([{ actor, x: 500, y: 500 }, { actor: foe, x: 600, y: 500, side: "hostile" }]);
      const dispenser = await give(actor, "Goblin Bomb Dispenser");
      // Each bomb's Test card carries the drop's record too (for the pictures), so a drop is its own lines card.
      const drops = () => game.messages.contents.filter(m => m.flags?.[SCOPE]?.kind !== "areaTest"
        && m.flags?.[SCOPE]?.[DEVICE_CARD_FLAG]?.mode === "drop" && m.flags[SCOPE][DEVICE_CARD_FLAG].actorUuid === actor.uuid);
      const card = keep(await workflows().useGear({ actor, item: dispenser }));
      assert.ok(card, "the Use posted no drop card");
      const carrier = await until(() => actor.effects.find(e => e.flags?.[SCOPE]?.[DISPENSER_FLAG]), "the dispenser's carrier");
      assert.equal(drops().length, 1, "the first bomb did not drop at the Use");
      assert.sameMembers(drops()[0].flags[SCOPE][DEVICE_CARD_FLAG].struck, [actor.uuid, foe.uuid], "the bomb did not catch both creatures at the user's feet");
      const bombTests = testCards("goblin-bomb-dispenser");
      assert.isAtLeast(bombTests.length, 2, "the bomb asked no Test of each creature");
      assert.equal(bombTests.at(-1).flags[SCOPE].area.dc, 16, "the bomb's Test is not at DC 16");
      const again = await warningsDuring(() => workflows().useGear({ actor, item: dispenser }));
      assert.isNull(again.result, "a second dispenser started while the first runs");
      await game.time.advance(6);
      await until(() => drops().length === 2, "the second bomb six seconds on");
      await game.time.advance(60);
      await until(() => !actor.effects.has(carrier.id), "the dispenser's minute to end");
      await game.time.advance(6);
      await new Promise(r => setTimeout(r, 1500));
      assert.equal(drops().length, 2, "the dispenser dropped a bomb after its minute");
      for (const m of [...drops(), ...testCards("goblin-bomb-dispenser")]) made.push(m);
    });

    /* ---------------------------------------------------------------- */
    /*  Phase 11: the Deflectors, the Recombobulators, the Cloak and     */
    /*  the Gyrofreeze, each through workflows.useGear (or the blow)     */
    /* ---------------------------------------------------------------- */

    const deflectorOn = (actor, key) => actor.effects.find(e => e.flags?.[SCOPE]?.[DEFLECTOR_FLAG]?.key === key) ?? null;
    const usesOf = item => item.system.use.device.uses?.value ?? null;

    it("FLAME DEFLECTOR: Ward 2 in Fire for an hour, adds to a Ward held and stops at 10, burns out on a natural 1 and is then refused", async function () {
      this.timeout(180000);
      const actor = await makeCharacter({ name: "ZZ GD Flame", classes: [["Warrior", 3]] });
      await sceneWith([{ actor, x: 500, y: 500 }]);
      const deflector = await give(actor, "Flame Deflector");
      assert.equal(deflector.system.use.kind, "device", "the held Deflector carries no device Use");
      const fire = actor.system.ward.fire ?? 0;
      const unpin = pinDie(20);
      let card;
      try { card = keep(await workflows().useGear({ actor, item: deflector })); }
      finally { unpin(); }
      assert.equal(card?.flags[SCOPE][DEVICE_CARD_FLAG].mode, "ward", "the Use posted no Ward card");
      const carrier = await until(() => deflectorOn(actor, "flame-deflector"), "the Deflector's carrier");
      await until(() => actor.system.ward.fire === fire + 2, "Ward 2 against Fire");
      assert.deepInclude({ value: carrier.duration?.value, units: carrier.duration?.units }, { value: 1, units: "hours" }, "the Ward does not last an hour");
      assert.notOk(deflector.getFlag(SCOPE, "deviceBroken"), "a 20 broke the Deflector");
      // An existing Ward of 9 against Fire: 9 + 2 stops at 10 (05).
      const [stack] = await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "ZZ Fire Ward 9", system: { changes: [
        { key: "system.ward.fire", type: "add", value: String(9 - fire), phase: "final" }] } }]);
      await until(() => actor.system.ward.fire === 10, "the Ward held to 10");
      await stack.delete();
      await until(() => actor.system.ward.fire === fire + 2, "the Ward back to the Deflector's 2");
      // The hour ends it.
      await game.time.advance(3601);
      await until(() => !actor.effects.has(carrier.id), "the Deflector's hour to end");
      await until(() => (actor.system.ward.fire ?? 0) === fire, "the Ward gone with the hour");
      // A natural 1 lays this hour's Ward and burns it out after (MY READING, Rocket boots' order).
      const one = pinDie(1);
      try { keep(await workflows().useGear({ actor, item: deflector })); }
      finally { one(); }
      await until(() => deflectorOn(actor, "flame-deflector"), "the Ward laid on the natural 1");
      await until(() => deflector.getFlag(SCOPE, "deviceBroken"), "the Deflector burnt out on a natural 1");
      const laid = actor.effects.filter(e => e.flags?.[SCOPE]?.[DEFLECTOR_FLAG]).length;
      const again = await warningsDuring(() => workflows().useGear({ actor, item: deflector }));
      assert.isNull(again.result, "a burnt-out Deflector was used");
      assert.isTrue(again.warned.some(w => w.includes(game.i18n.format("AZEROTH.GearDevice.Broken", { name: "Flame Deflector" }))), `no refusal in words: ${again.warned.join(" | ")}`);
      assert.equal(actor.effects.filter(e => e.flags?.[SCOPE]?.[DEFLECTOR_FLAG]).length, laid, "a refused Use laid a Ward");
    });

    it("ICE DEFLECTOR: Ward 2 in Frost, and a Half-Action in a fight", async function () {
      this.timeout(120000);
      const actor = await makeCharacter({ name: "ZZ GD Ice", classes: [["Warrior", 3]] });
      const foe = await raptor();
      await sceneWith([{ actor, x: 500, y: 500 }, { actor: foe, x: 900, y: 500, side: "hostile" }]);
      await fightWith([actor, foe]);
      const deflector = await give(actor, "Ice Deflector");
      const frost = actor.system.ward.frost ?? 0;
      await freshTurn(actor, 2);
      const unpin = pinDie(20);
      try { keep(await workflows().useGear({ actor, item: deflector })); }
      finally { unpin(); }
      await until(() => actor.system.ward.frost === frost + 2, "Ward 2 against Frost");
      assert.equal(budgetOf(actor), 1, "the Use did not spend a Half-Action");
    });

    for (const device of ["Minor Recombobulator", "Major Recombobulator"]) {
      it(`${device.toUpperCase()}: ends Stunned or Charmed in reach; refuses out of reach, a creature holding neither, and a second use before a Short Rest, each spending nothing`, async function () {
        this.timeout(240000);
        const actor = await makeCharacter({ name: `ZZ GD ${device}`, classes: [["Warrior", 3]] });
        const near = await makeCharacter({ name: "ZZ GD Near", classes: [["Warrior", 3]] });
        const far = await makeCharacter({ name: "ZZ GD Far", classes: [["Warrior", 3]] });
        // Adjacent to the east; four squares (20 feet) to the south.
        await sceneWith([{ actor, x: 500, y: 500 }, { actor: near, x: 600, y: 500 }, { actor: far, x: 500, y: 900 }]);
        const foe = await raptor();
        const item = await give(actor, device);
        const key = item.system.identifier;
        assert.deepEqual(item.system.use.device.uses, { value: 1, max: 1, per: "short" }, "the held Recombobulator counts no use");
        const aim = async (target, face = 20) => {
          canvas.tokens.setTargets(target ? [tokenOf(target).id] : []);
          const unpin = pinDie(face);
          try { return await warningsDuring(() => workflows().useGear({ actor, item })); }
          finally { unpin(); canvas.tokens.setTargets([]); }
        };
        // Out of reach: refused in words, the use kept, the condition kept.
        await far.toggleStatusEffect("stunned", { active: true });
        const outside = await aim(far);
        assert.isNull(outside.result, "a creature 20 feet off was reached");
        assert.isTrue(outside.warned.some(w => w.includes("ZZ GD Far") && w.includes("ft")), `no reach refusal in words: ${outside.warned.join(" | ")}`);
        assert.equal(usesOf(item), 1, "an out-of-reach refusal spent the use");
        assert.isTrue(far.statuses.has("stunned"), "an out-of-reach refusal ended Stunned");
        // Holding neither: refused in words.
        const neither = await aim(near);
        assert.isNull(neither.result, "a creature holding neither was cured");
        assert.isTrue(neither.warned.some(w => w.includes("ZZ GD Near")), `no refusal in words: ${neither.warned.join(" | ")}`);
        assert.equal(usesOf(item), 1, "a refusal spent the use");
        // In reach and Charmed: ended, the use spent.
        await near.toggleStatusEffect("charmed", { active: true });
        const cured = await aim(near);
        assert.equal(cured.result?.flags?.[SCOPE]?.[DEVICE_CARD_FLAG]?.mode, "cure", `no cure card: ${cured.warned.join(" | ")}`);
        keep(cured.result);
        await until(() => !near.statuses.has("charmed"), "Charmed ended on the creature in reach");
        await until(() => usesOf(item) === 0, "the use spent");
        // A second use before a Short Rest: refused, nothing spent.
        await near.toggleStatusEffect("stunned", { active: true });
        const second = await aim(near);
        assert.isNull(second.result, "a second use before a Short Rest worked");
        assert.isTrue(second.warned.some(w => w.includes(game.i18n.format("AZEROTH.GearDevice.UsedUp", { name: device }))), `no refusal in words: ${second.warned.join(" | ")}`);
        assert.isTrue(near.statuses.has("stunned"), "a refused second use ended Stunned");
        // A Short Rest gives it back, and it works again (Stunned this time).
        await actor.shortRest({ food: await give(actor, "Bread and cheese") });
        await until(() => usesOf(item) === 1, "the Short Rest refilled the use");
        const again = await aim(near);
        keep(again.result);
        await until(() => !near.statuses.has("stunned"), "Stunned ended after the Short Rest");
        for (const m of game.messages.contents.filter(m => m.flags?.[SCOPE]?.[DEVICE_CARD_FLAG]?.key === key)) made.push(m);
        await foe.delete();
      });
    }

    it("GNOMISH CLOAKING DEVICE: invisible for a minute, then it ends; a second use before a Short Rest is refused", async function () {
      this.timeout(120000);
      const actor = await makeCharacter({ name: "ZZ GD Cloak", classes: [["Warrior", 3]] });
      await sceneWith([{ actor, x: 500, y: 500 }]);
      const cloak = await give(actor, "Gnomish Cloaking Device");
      const card = keep(await workflows().useGear({ actor, item: cloak }));
      assert.equal(card?.flags[SCOPE][DEVICE_CARD_FLAG].mode, "cloak", "the Use posted no cloak card");
      const carrier = await until(() => actor.effects.find(e => e.flags?.[SCOPE]?.specialEquipment?.key === "gnomish-cloaking-device"), "the invisible carrier");
      assert.equal(carrier.flags[SCOPE].specialEquipment.state, "invisible", "the carrier is not the invisible state");
      assert.deepInclude({ value: carrier.duration?.value, units: carrier.duration?.units }, { value: 60, units: "seconds" }, "it does not last a minute");
      assert.equal(usesOf(cloak), 0, "the use was not spent");
      const again = await warningsDuring(() => workflows().useGear({ actor, item: cloak }));
      assert.isNull(again.result, "a second use before a Short Rest worked");
      await game.time.advance(61);
      await until(() => !actor.effects.has(carrier.id), "the minute to end");
    });

    it("GYROFREEZE ICE REFLECTOR: a landed blow Slows the attacker, a miss does not, and only once a Short Rest", async function () {
      this.timeout(240000);
      const holder = await makeCharacter({ name: "ZZ GD Reflector", classes: [["Warrior", 3]] });
      const attacker = await makeCharacter({ name: "ZZ GD Striker", classes: [["Warrior", 3]], abilities: { str: 16 } });
      await sceneWith([{ actor: holder, x: 500, y: 500 }, { actor: attacker, x: 600, y: 500, side: "hostile" }]);
      const reflector = await give(holder, "Gyrofreeze Ice Reflector");
      assert.isNull(reflector.system.use.action, "the reflector takes an action");
      // Its own Use button says it works on its own and spends nothing.
      const pressed = await warningsDuring(() => workflows().useGear({ actor: holder, item: reflector }));
      assert.isNull(pressed.result);
      assert.equal(usesOf(reflector), 1, "pressing the reflector spent its use");
      const dagger = await give(attacker, "Dagger", "azeroth-rpg.weapons");
      await attacker.updateEmbeddedDocuments("Item", [{ _id: dagger.id, "system.equipped": true }]);
      const { attackWithDialog } = await import("../applications/actions.mjs");
      const strike = async face => {
        canvas.tokens.setTargets([tokenOf(holder).id]);
        const unpin = pinDie(face);
        try { return keep(await attackWithDialog(attacker, dagger)); }
        finally { unpin(); canvas.tokens.setTargets([]); }
      };
      // A miss: no Apply, nothing Slowed, the use kept.
      const miss = await strike(1);
      assert.ok(miss, "the missed attack posted no card");
      await settle();
      await new Promise(r => setTimeout(r, 1000));
      assert.isFalse(attacker.statuses.has("slowed"), "a miss Slowed the attacker");
      assert.equal(usesOf(reflector), 1, "a miss spent the reflector's use");
      // A landed blow, Applied from the attack card.
      const hit = await strike(20);
      assert.isTrue(hit?.flags[SCOPE]?.damageByTarget?.[0]?.hit === true, "the pinned 20 did not hit");
      const { release } = await pressCard(hit, 'button[data-action="applyDamage"][data-target-index="0"]');
      try { await until(() => attacker.statuses.has("slowed"), "the attacker Slowed by the reflector"); }
      finally { await release(); }
      await until(() => usesOf(reflector) === 0, "the reflector's use spent");
      const answered = await until(() => game.messages.contents.find(m => m.flags?.[SCOPE]?.[DEVICE_CARD_FLAG]?.mode === "whenStruck"
        && m.flags[SCOPE][DEVICE_CARD_FLAG].actorUuid === holder.uuid), "the reflector's card");
      made.push(answered);
      // Once a Short Rest: a second landed blow Slows nobody.
      await attacker.effects.find(e => e.statuses?.has("slowed"))?.delete();
      await until(() => !attacker.statuses.has("slowed"), "the first Slowed removed");
      const second = await strike(20);
      const again = await pressCard(second, 'button[data-action="applyDamage"][data-target-index="0"]');
      try { await settle(); await new Promise(r => setTimeout(r, 1500)); }
      finally { await again.release(); }
      assert.isFalse(attacker.statuses.has("slowed"), "a second blow before a Short Rest Slowed the attacker");
    });
  });

  describe("08 section 13's last seven Devices (Phase 12, D-2558)", function () {
    let dialogWas = null;
    let restoreText = null;

    before(async function () {
      dialogWas = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
      restoreText = await quietScrollingText();
    });

    after(async function () {
      this.timeout(120000);
      if (dialogWas !== null) await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, dialogWas);
      await cleanup();
      if (restoreText) await restoreText();
    });

    /** A DialogV2 by its window title: a select set where given, then the button pressed. */
    async function answerDialog(title, { select = null, button = "ok" } = {}) {
      const app = await until(() => [...foundry.applications.instances.values()].find(a => a.rendered && a.options?.window?.title === title
        && a.element?.querySelector(`button[data-action="${button}"]`)) ?? null, `the dialog "${title}"`);
      if (select !== null) app.element.querySelector("select").value = select;
      app.element.querySelector(`button[data-action="${button}"]`).click();
      await until(() => !app.rendered, `the dialog "${title}" to close`);
    }

    const guardsOn = actor => actor.effects.filter(e => e.flags?.[SCOPE]?.[GUARD_FLAG]);
    const gone = uuid => !fromUuidSync(uuid);
    const tokensOf = id => game.scenes.contents.flatMap(s => s.tokens.filter(t => t.actorId === id));

    it("ADVANCED TARGET DUMMY: placed through the dummy's door, draws one attack a round for exactly its four rounds, then goes", async function () {
      this.timeout(180000);
      const actor = await makeCharacter({ name: "ZZ GD Dummy", classes: [["Warrior", 3]] });
      const foe = await raptor();
      await sceneWith([{ actor, x: 500, y: 500 }, { actor: foe, x: 1200, y: 500, side: "hostile" }]);
      const combat = await fightWith([actor, foe]);
      const dummy = await give(actor, "Advanced Target Dummy");
      assert.equal(dummy.system.use.device?.draws?.rounds, 4, "the held dummy carries no four rounds");
      await freshTurn(actor, 2);
      const pending = workflows().useGear({ actor, item: dummy });
      await answerDialog(game.i18n.localize("AZEROTH.PlacedDevice.Declare"), { select: "none" });
      await until(() => pickState()?.mode === "point", "the dummy's point");
      pressBoard({ x: 750, y: 550 });
      await answerDialog(dummy.name, { button: "yes" });
      await pending;
      const tracker = await until(() => actor.effects.find(e => e.flags?.[SCOPE]?.placedDevice?.kind === "dummy"), "the dummy's tracker");
      assert.equal(tracker.flags[SCOPE].placedDevice.rounds, 4, "the tracker does not hold four rounds");
      const { placedDeviceQueryHandler } = await import("../effects/placed-devices.mjs");
      const draw = () => placedDeviceQueryHandler({ operation: "draw", actorUuid: actor.uuid, effectUuid: tracker.uuid, requestId: foundry.utils.randomID(32) }, { user: game.user });
      for (let r = 0; r < 4; r++) {
        const got = await draw();
        const why = () => JSON.stringify({ got, state: actor.effects.get(tracker.id)?.flags[SCOPE]?.placedDevice ?? null,
          receipt: actor.getFlag(SCOPE, "placedDeviceReceipt") ?? null, fight: actor.activeFight?.()?.uuid ?? null, combat: combat.uuid,
          round: combat.round, started: combat.started, disabled: tracker.disabled, suppressed: tracker.isSuppressed,
          expired: tracker.duration?.expired, remaining: tracker.duration?.remaining });
        assert.isTrue(got.ok, `round ${r + 1}: no attack drawn ${why()}`);
        assert.isFalse((await draw()).ok, `round ${r + 1}: a second attack drawn`);
        if (r < 3) { await combat.nextRound(); await settle(); }
      }
      assert.lengthOf(actor.effects.get(tracker.id)?.flags[SCOPE].placedDevice.claims ?? [], 4, "the dummy did not draw four");
      await combat.nextRound();
      await until(() => !actor.effects.has(tracker.id), "the dummy gone after its fourth round");
    });

    it("MECHANICAL DRAGONLING: bound, on the user's side and Initiative, attacks for 2, and goes at the hour's end", async function () {
      this.timeout(240000);
      const actor = await makeCharacter({ name: "ZZ GD Dragon", classes: [["Warrior", 3]] });
      const foe = await raptor();
      await foe.update({ "system.defense": 15 });
      await sceneWith([{ actor, x: 500, y: 500 }, { actor: foe, x: 800, y: 500, side: "hostile" }]);
      const combat = await fightWith([actor, foe]);
      const item = await give(actor, "Mechanical Dragonling");
      const { health, damage, hours } = item.system.use.device.guards;
      await freshTurn(actor, 2);
      const halves = budgetOf(actor);
      const card = keep(await workflows().useGear({ actor, item }));
      const rec = card?.flags?.[SCOPE]?.[DEVICE_CARD_FLAG];
      assert.equal(rec?.mode, "guard", "the Use posted no guard card");
      assert.equal(budgetOf(actor), halves - 1, "the Use did not spend a Half-Action");
      const dragon = await until(() => fromUuidSync(rec.creatureUuid), "the Dragonling");
      const bond = dragon.flags[SCOPE].bond;
      assert.include(bond, { ownerUuid: actor.uuid, kind: "summon", until: "device" }, "the Dragonling is not bound to its user");
      assert.equal(dragon.system.health.max, health, "the Dragonling's Health is not 08's");
      assert.deepEqual(dragon.system.attacks.map(a => a.damage), [damage], "the Dragonling does not attack for 08's number");
      const carrier = guardsOn(actor)[0];
      assert.ok(carrier, "no carrier on the user");
      assert.equal(carrier.flags[SCOPE][GUARD_FLAG].creatureUuid, dragon.uuid, "the carrier names another creature");
      assert.deepInclude({ value: carrier.duration?.value, units: carrier.duration?.units }, { value: hours, units: "hours" }, "the carrier does not last its hour");
      const token = await until(() => canvas.scene.tokens.find(t => t.actorId === dragon.id), "the Dragonling's token");
      assert.equal(token.disposition, tokenOf(actor).document.disposition, "the Dragonling is not on its user's side");
      const mine = await until(() => combat.combatants.find(c => c.tokenId === token.id), "the Dragonling in the fight");
      assert.equal(mine.derivedInitiative, combat.getCombatantsByActor(actor)[0].derivedInitiative, "the Dragonling does not act on its user's Initiative");
      // It attacks an enemy for 08's number: SL 0 (11 + 4 against Defense 15), the raptor's Body AP 0.
      await until(() => tokenDrawn(token.object), "the Dragonling's token drawn");
      const swing = await npcSwing(token.actor, tokenOf(foe), 11);
      assert.equal(swing.flags[SCOPE].damageByTarget?.[0]?.damage, damage, `the Dragonling's hit does not deal ${damage}`);
      const before = foe.system.health.value;
      const { release } = await pressCard(swing, 'button[data-action="applyDamage"][data-target-index="0"]');
      try { await until(() => foe.system.health.value === before - damage, `the raptor loses ${damage}`); }
      finally { await release(); }
      // The blow's after-work lands before the fight is deleted below, or it writes on a deleted fight (the
      // Soulwarden's rule; run A of 2026-12-21: *afterBlow Error: The Combat ... does not exist*). Its one write on the
      // fight for a blow that kills nothing is `after-blow.mjs#markDamaged`'s `damaged` flag on the ATTACKER's
      // combatant, keyed by the struck creature's token, and it is the last thing `afterBlow` writes there.
      await until(() => mine.getFlag(SCOPE, "damaged")?.[tokenOf(foe).id] === true, "the blow's after-work on the Dragonling's combatant", 30000);
      // The fight's end does not end it (MY READING, D-2558: the Device says *for an hour*).
      await combat.delete();
      await settle();
      assert.ok(fromUuidSync(dragon.uuid) && actor.effects.has(carrier.id), "the fight's end took the Dragonling");
      // The hour ends on the world's clock: the carrier expires and the Dragonling collapses with its token. Core
      // (14.367) gives a numeric duration `expiry: "turnStart"`, so inside a fight the hour ends at its holder's
      // next turn start rather than on the tick (`ActiveEffect#isExpiryEvent`); that case is the checklist's.
      await game.time.advance(hours * 3600 + 6);
      await until(() => !actor.effects.has(carrier.id), "the hour's end to delete the carrier", 30000);
      await until(() => gone(dragon.uuid) && !tokensOf(dragon.id).length, "the Dragonling collapsed");
    });

    it("DRAGONLINGS: a second replaces the first, the Long Rest, a carrier deleted by hand and a Dismiss each collapse one", async function () {
      this.timeout(240000);
      const actor = await makeCharacter({ name: "ZZ GD Dragons", classes: [["Warrior", 3]] });
      await sceneWith([{ actor, x: 500, y: 500 }]);
      const first = await give(actor, "Mechanical Dragonling");
      const mithril = await give(actor, "Mithril Mechanical Dragonling");
      const use = async item => {
        const card = keep(await workflows().useGear({ actor, item }));
        const uuid = card?.flags?.[SCOPE]?.[DEVICE_CARD_FLAG]?.creatureUuid;
        assert.ok(uuid, `${item.name} made nothing`);
        return until(() => fromUuidSync(uuid), item.name);
      };
      const one = await use(first);
      const two = await use(mithril);
      await until(() => gone(one.uuid) && !tokensOf(one.id).length, "the first Dragonling replaced");
      assert.lengthOf(guardsOn(actor), 1, "two carriers stand");
      assert.equal(two.system.health.max, mithril.system.use.device.guards.health, "the Mithril's Health is not 08's");
      // The Long Rest.
      await actor.longRest();
      await until(() => gone(two.uuid) && !guardsOn(actor).length, "the Long Rest to end the Dragonling");
      // A carrier deleted by hand.
      const three = await use(first);
      await guardsOn(actor)[0].delete();
      await until(() => gone(three.uuid) && !tokensOf(three.id).length, "the carrier's deletion to collapse it");
      // The banner's Dismiss (a release): the carrier goes with it.
      const four = await use(first);
      const { release } = await import("../documents/bound.mjs");
      await release(actor, four.uuid);
      await until(() => gone(four.uuid) && !guardsOn(actor).length, "the Dismiss to take the carrier");
    });

    it("FIELD REPAIR BOT 74A: a Short Rest mends what is broken and leaves the rest; its Use says it works at a rest", async function () {
      this.timeout(120000);
      const actor = await makeCharacter({ name: "ZZ GD Bot", classes: [["Warrior", 3]] });
      await sceneWith([{ actor, x: 500, y: 500 }]);
      const bot = await give(actor, "Field Repair Bot 74A");
      const broken = await give(actor, "Flame Deflector");
      const whole = await give(actor, "Ice Deflector");
      await broken.setFlag(SCOPE, "deviceBroken", { version: 1, event: "zz-test", natural: 1 });
      const pressed = await warningsDuring(() => workflows().useGear({ actor, item: bot }));
      assert.isNull(pressed.result, "the bot's Use did something");
      assert.isTrue(pressed.warned.some(w => w.includes(game.i18n.format("AZEROTH.GearDevice.MendsAtRest", { name: bot.name }))), `no words: ${pressed.warned.join(" | ")}`);
      const wholeFlags = JSON.stringify(whole.flags);
      await actor.shortRest({ food: await give(actor, "Bread and cheese") });
      await until(() => !broken.getFlag(SCOPE, "deviceBroken"), "the broken Deflector mended");
      assert.equal(JSON.stringify(actor.items.get(whole.id).flags), wholeFlags, "the unbroken Deflector was written");
      const card = await until(() => deviceCards(bot.system.identifier, "mend").find(m => m.flags[SCOPE][DEVICE_CARD_FLAG].actorUuid === actor.uuid), "the bot's card");
      made.push(card);
      assert.deepEqual(card.flags[SCOPE][DEVICE_CARD_FLAG].items, [broken.uuid], "the card names another set of items");
    });

    it("GNOMISH UNIVERSAL REMOTE: opens a mechanical door within 100 feet, refuses one beyond and one not mechanical", async function () {
      this.timeout(180000);
      const actor = await makeCharacter({ name: "ZZ GD Remote", classes: [["Warrior", 3]] });
      const scene = await sceneWith([{ actor, x: 500, y: 500 }]);
      const remote = await give(actor, "Gnomish Universal Remote");
      const feet = remote.system.use.device.works.feet;
      const mech = { [SCOPE]: { [MECHANICAL_WALL_FLAG]: true } };
      // A square is 100 px and 5 feet: the near door 6 squares off, the far one past 100 feet, the plain one near.
      const farX = 500 + (feet / 5 + 6) * 100;
      const walls = await scene.createEmbeddedDocuments("Wall", [
        { c: [1100, 400, 1100, 700], door: 1, ds: 0, flags: mech },
        { c: [farX, 400, farX, 700], door: 1, ds: 0, flags: mech },
        { c: [400, 1000, 700, 1000], door: 1, ds: 0 }
      ]);
      // **READ EACH WALL BY WHERE IT STANDS, NEVER BY ITS PLACE IN THE ANSWER**: the server answers a batch create in
      // the order its awaited ids came back (14.367 `server-backend.mjs#_createDocuments` pushes each document inside a
      // `Promise.all` after `await createNewId()`), not the order asked. Destructured by position, `far` was the near door
      // in one run (the "beyond" press opened the chooser and the Use waited on it) and `near` another wall in the next
      // (the door at 1100 opened and the test watched a different one).
      const wallAt = (x, y) => walls.find(w => w.c[0] === x && w.c[1] === y) ?? null;
      const near = wallAt(1100, 400), far = wallAt(farX, 400), plain = wallAt(400, 1000);
      assert.ok(near && far && plain, "a wall the test made is missing");
      const press = async (point, then = null) => warningsDuring(async () => {
        const pending = workflows().useGear({ actor, item: remote });
        await until(() => pickState()?.mode === "point" && pickState()?.sceneId === scene.id, "the Remote's point");
        pressBoard(point);
        if (then) await then();
        // A press the board did not take leaves the pick waiting: say so and cancel it, rather than hang the batch.
        let timer = null;
        const stall = new Promise((_, no) => { timer = setTimeout(() => {
          const waiting = pickState();
          cancelPick();
          no(new Error(`the Remote's Use did not finish (pick: ${JSON.stringify(waiting)}, canvas scene: ${canvas.scene?.id}, test scene: ${scene.id})`));
        }, 45000); });
        try { return await Promise.race([pending, stall]); }
        finally { clearTimeout(timer); }
      });
      const beyond = await press({ x: far.c[0], y: 550 });
      assert.isNull(beyond.result, "a door beyond 100 feet was worked");
      assert.isTrue(beyond.warned.some(w => w.includes(String(feet))), `no refusal in words: ${beyond.warned.join(" | ")}`);
      assert.equal(scene.walls.get(far.id).ds, 0, "the far door moved");
      const notMech = await press({ x: 550, y: 1000 });
      assert.isNull(notMech.result, "a door not marked mechanical was worked");
      assert.isTrue(notMech.warned.some(w => w.includes(game.i18n.format("AZEROTH.GearDevice.Refuse.NotMechanical", { device: remote.name }))), `no refusal in words: ${notMech.warned.join(" | ")}`);
      const opened = await press({ x: 1100, y: 550 }, async () => pick(await chooser(remote), game.i18n.localize("AZEROTH.GearDevice.RemoteMove.open")));
      keep(opened.result);
      assert.equal(opened.result?.flags?.[SCOPE]?.[DEVICE_CARD_FLAG]?.mode, "remote", `no remote card: ${opened.warned.join(" | ")}`);
      await until(() => scene.walls.get(near.id).ds === CONST.WALL_DOOR_STATES.OPEN, "the near door open");
      assert.equal(scene.walls.get(plain.id).ds, 0, "the plain door moved");
    });
  });
}
