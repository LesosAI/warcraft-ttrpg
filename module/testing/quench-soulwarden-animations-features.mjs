/**
 * **EVERY SOULWARDEN FEATURE AND ITS VALOR PLAY A PICTURE AND A SOUND, READ BACK LIVE** (the three-classes plan, slice
 * SW-D; D-723 to D-730). The real doors a player presses - the sheet's Use for Worthy Foe, Eyir's Wings, Eyir's Chosen
 * and the talents' granted features, the board pressed for the flight's space, the Combat tab's Attack for Stormfall and
 * Judgment of Valor, an attack card's Apply for Take the Blow, the one damage door for Stay the Fall's fall, a Death
 * Step for The Halls Can Wait, Thunderfall's ask at the landing - with the recorder standing in for Sequencer (D-729,
 * `animation-recorder.mjs`), and every cue read back: keyed to the feature or the event, an effect step AND a sound
 * step, every asset a leaf the running client's Sequencer database holds. The Worthy Foe stands as a mark loop until the
 * fight ends; Claimed, Eyir's Chosen and Eyir's Shield stand as loops their carriers end. With the animations switched
 * off the flight still lands and still writes its card.
 *
 * The rows and their grammar are `module/rules/soulwarden-feature-animations.test.mjs`. Needs the Soulwarden in the
 * classes pack. Run alone with `QUENCH_BATCH=azeroth-rpg.soulwarden-animations-features`; it skips in words where
 * Sequencer or JB2A is not active.
 */

import { cleanup, dialogFor, made, makeCharacter, makeNpc, openSheet, pinDie, quietScrollingText, settle, untilHook } from "./fixtures.mjs";
import { chooser, featureNamed, fightWith, nextTurnUntil, pick, pressCard, pressUse, sceneWith, talentNamed, tokenOf, until } from "./quench-chronomancer-common.mjs";
import { ANIMATIONS_SETTING, ANIMATION_LOOPS_SETTING, ANIMATION_SOUNDS_SETTING, ROLL_DIALOG_SETTING } from "../settings.mjs";
import { RecordingPlayer } from "./animation-recorder.mjs";
import { animationAvailability } from "../animation/availability.mjs";
import { AZEROTH } from "../config.mjs";
import { reactionRows } from "../applications/actions.mjs";
import { targetSnapshots } from "../applications/roll-dialog.mjs";
import { CHOSEN_FLAG, WINGS_FLAG, WORTHY_FOE_FLAG } from "../rules/soulwarden-features.mjs";
import { CLAIMED_FLAG } from "../rules/claimed.mjs";
import { CALL_TO_COMBAT, EYIRS_SHIELD } from "../rules/soulwarden-talents.mjs";
import {
  CLAIMED_FALL_KEY, EYIRS_CHOSEN_KEY, EYIRS_WINGS_KEY, HALLS_KEY, JUDGMENT_KEY, STAY_THE_FALL_KEY, STORMFALL_KEY, TAKE_THE_BLOW_KEY,
  THUNDERFALL_KEY, VALOR_EMPTY_KEY, VALOR_GAIN_KEY, VALOR_SPEND_KEY, WORTHY_FOE_KEY
} from "../rules/soulwarden-feature-animations.mjs";

const SCOPE = "azeroth-rpg";
const APPLY = 'button[data-action="applyDamage"][data-target-index="0"]';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const api = () => game.system.azeroth.animations;
const valorOf = actor => actor.poolSnapshot().find(p => p.kind === "momentum" && p.name === "valor") ?? null;
const valor = actor => valorOf(actor)?.value ?? 0;
const health = actor => actor.system?.health?.value ?? 0;
const claimedOn = actor => [...actor.effects].find(e => e.flags?.[SCOPE]?.[CLAIMED_FLAG]) ?? null;
const SHIELDMATE_KEY = "shieldmate-oath";
const CALL_KEY = "call-to-combat";
const SHIELD_KEY = "eyirs-shield";

/** A Human Soulwarden at a level, these talents taken at these ranks, a Longsword ready, its Valor pool in place. */
async function warden(name, level, ranks = {}) {
  const sw = await makeCharacter({ name, classes: [["Soulwarden", level]], race: "Human", weapons: ["Longsword"], abilities: { str: 14, dex: 12, con: 14, wis: 14 } });
  await sw._talentGrant;
  for (const [talent, taken] of Object.entries(ranks)) {
    const item = await until(() => talentNamed(sw, talent), `${talent} embedded`);
    await item.update({ "system.taken": taken });
  }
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

/** An ally at full Health. */
async function friend(name) {
  const ally = await makeCharacter({ name, classes: [["Warrior", 3]], race: "Human" });
  await ally.update({ "system.health.value": ally.system.health.max });
  return ally;
}

/** A creature from the bestiary, renamed, with a deep Health so a test's blows never end it. */
async function beast(name, rename, { hp = 400 } = {}) {
  const npc = await makeNpc(name);
  await npc.update({ name: rename, "prototypeToken.name": rename, "system.health.max": hp, "system.health.value": hp });
  return npc;
}

/** A real attack card, `attacker` at `victim`'s token, the die pinned (the attack door's own `rollTest`). */
async function strike(attacker, victim, { face = 19, rating = 6 } = {}) {
  const token = tokenOf(victim);
  const targets = targetSnapshots(token ? [token] : []);
  const unpin = pinDie(face);
  try {
    const card = await game.system.azeroth.workflows.rollTest({
      actor: attacker, kind: "attack", dc: 10, title: "ZZ SWA blow", budget: "none",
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

/** The Combat tab's own Attack for a weapon at the tokens targeted, these rider lines ticked; answers the card. */
async function attackWith(actor, weapon, targets, riders = [], face = 19) {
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
    roll.click();
    const [card] = await posted;
    made.push(card);
    return card;
  } finally {
    unpin();
    canvas.tokens.setTargets([]);
    await sheet.close();
    await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, before);
  }
}

export function soulwardenAnimationsFeaturesBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("The Soulwarden's features, Valor and talents each play a picture and a sound, read back live (slice SW-D)", function () {
    const held = {};
    let spy = null;
    let realSet = null;
    let restoreText = null;
    let ready = false;

    before(async function () {
      this.timeout(120000);
      const index = await game.packs.get("azeroth-rpg.classes").getIndex();
      if (!index.some(e => e.name === "Soulwarden")) throw new Error("the classes pack holds no Soulwarden: run packs:parse and rebuild the packs");
      held.dialog = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
      for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) {
        held[key] = game.settings.get(SCOPE, key);
        await game.settings.set(SCOPE, key, true);
      }
      held.photosensitive = game.settings.get("core", "photosensitiveMode");
      if (held.photosensitive) await game.settings.set("core", "photosensitiveMode", false);
      spy = new RecordingPlayer();
      const director = api().director;
      realSet = director.setPlayer;
      held.player = realSet(spy);
      restoreText = await quietScrollingText();
    });

    after(async function () {
      this.timeout(180000);
      const restore = async (what, fn) => { try { await fn(); } catch (err) { console.warn(`azeroth-rpg | soulwarden-animations-features teardown (${what}): ${err?.message ?? err}`); } };
      await restore("the player", () => { if (realSet && held.player) realSet(held.player); });
      await restore("the switches", async () => {
        if (held.photosensitive) await game.settings.set("core", "photosensitiveMode", true);
        for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) if (key in held) await game.settings.set(SCOPE, key, held[key]);
      });
      await restore("the roll dialog", () => game.settings.set(SCOPE, ROLL_DIALOG_SETTING, held.dialog));
      await restore("the windows", async () => {
        for (const app of [...foundry.applications.instances.values()]) {
          const id = String(app.id ?? "");
          if (id.startsWith("azeroth-choose-") || id.startsWith("azeroth-blow-ask-") || id.startsWith("azeroth-sw-stay-")) await app.close().catch(() => {});
        }
      });
      await restore("the parties", async () => { for (const a of game.actors.filter(a => /^ZZ SWA /.test(a.name ?? ""))) if (a.getFlag?.(SCOPE, "party")) await a.setParty(false); });
      await restore("the fights", async () => { for (const c of [...game.combats].filter(c => c.combatants.some(x => /^ZZ SWA /.test(x.actor?.name ?? "")))) await c.delete(); });
      await restore("the scenes", async () => { for (const doc of made.filter(d => d instanceof Scene && game.scenes.has(d.id))) await doc.delete(); });
      await cleanup();
      await restoreText?.();
    });

    /** A scene placed, the libraries judged once the canvas has settled; true where a cue can be read back. */
    async function settleLibraries() {
      const start = Date.now();
      while (Date.now() - start < 8000) {
        const state = animationAvailability();
        if (state.ok || !["unsettled", "noCanvas"].includes(state.reason)) break;
        await sleep(100);
      }
      const availability = animationAvailability();
      if (availability.ok) ready = true;
      return availability;
    }

    /** The scene placed and the libraries judged; skips in words where they are off. */
    async function setUp(test, placements) {
      const scene = await sceneWith(placements);
      const availability = await settleLibraries();
      if (!availability.ok) test.skip(`the animation libraries are not active here (${availability.reason})`);
      return scene;
    }

    /** The cues played under one key since a mark, waited for. */
    async function heard(mark, identifier, trigger = null, ms = 15000) {
      try {
        await until(() => spy.cues.slice(mark).some(c => c.record?.identifier === identifier && (!trigger || c.record?.trigger === trigger)), `a ${trigger ?? ""} cue for ${identifier}`, ms);
      } catch (err) {
        const skips = spy.skips.filter(s => s.record?.identifier === identifier).map(s => s.skip);
        throw new Error(`${err.message} (skips for it: ${skips.join(", ") || "none"}; cues heard: ${spy.cues.slice(mark).map(c => `${c.record?.trigger}:${c.record?.identifier}`).join(", ") || "none"})`);
      }
      return spy.cues.slice(mark).filter(c => c.record?.identifier === identifier && (!trigger || c.record?.trigger === trigger));
    }

    /** An effect step and a sound step, every asset a leaf the running database holds. */
    function pictureAndSound(cues, what) {
      const steps = cues.flatMap(c => c.steps);
      assert.ok(steps.some(s => s.kind === "effect"), `${what}: an effect step`);
      assert.ok(steps.some(s => s.kind === "sound"), `${what}: a sound step`);
      if (globalThis.Sequencer?.Database?.entryExists) {
        for (const s of steps) assert.ok(Sequencer.Database.entryExists(s.asset), `${what}: ${s.asset} is in the running database`);
      }
    }

    /** The loop standing under one key since a mark, waited for. */
    const standing = (mark, identifier, what) => until(() => spy.loops.slice(mark).find(l => l.loop?.identifier === identifier), what);

    it("Worthy Foe: the Use plays its mark, the foe stands under a mark loop, and the fight's end ends it; the hit's Valor plays the gain", async function () {
      this.timeout(240000);
      const sw = await warden("ZZ SWA Foe", 5);
      const raptor = await beast("Raptor", "ZZ SWA Foe Raptor");
      await setUp(this, [{ actor: sw, x: 800, y: 1000 }, { actor: raptor, x: 900, y: 1000, side: "hostile" }]);
      const combat = await fightWith([sw, raptor]);
      try {
        await nextTurnUntil(sw, combat);
        const mark = spy.cues.length;
        const loopMark = spy.loops.length;
        const { card } = await pressUse(sw, "Worthy Foe", [tokenOf(raptor)]);
        assert.ok(await card, "Worthy Foe posted its card");
        await until(() => sw.getFlag(SCOPE, WORTHY_FOE_FLAG)?.tokenId === tokenOf(raptor).id, "the raptor named");
        const use = await heard(mark, WORTHY_FOE_KEY, "use");
        pictureAndSound(use, "Worthy Foe's Use");
        assert.ok(use.some(c => (c.record.targets ?? []).some(t => t.tokenId === tokenOf(raptor).id)), "the mark lands on the foe's token");
        const loop = await standing(loopMark, WORTHY_FOE_KEY, "the Worthy Foe's mark loop standing");
        assert.ok((loop.loop.layers ?? []).length > 0, "the mark has a layer");
        const gain = spy.cues.length;
        const hit = await strike(sw, raptor, { face: 19, rating: 4 });
        assert.ok(hit?.rolls?.[0]?.outcome?.success, "the pinned blow hit the Worthy Foe");
        await until(() => valor(sw) > 0, "Valor for the hit on the Worthy Foe");
        pictureAndSound(await heard(gain, VALOR_GAIN_KEY, "use"), "the Valor gained");
        await combat.delete();
        await until(() => !sw.getFlag(SCOPE, WORTHY_FOE_FLAG), "the fight's end ends the Worthy Foe");
        await until(() => spy.ended.includes(loop.key), "the mark loop ended with the Worthy Foe (D-729)");
      } finally {
        if (game.combats.has(combat.id)) await combat.delete();
      }
    });

    it("Eyir's Wings: the take-off plays where the token stood and the landing where it lands; a paid second flight plays the Valor spent", async function () {
      this.timeout(240000);
      const sw = await warden("ZZ SWA Wings", 5);
      await setUp(this, [{ actor: sw, x: 800, y: 1000 }]);
      const doc = tokenOf(sw).document;
      const mark = spy.cues.length;
      const first = await pressUse(sw, "Eyir's Wings", []);
      await answerPick({ x: 1250, y: 1050 });
      const card = await first.card;
      assert.ok(card, "the flight posted its card");
      await until(() => doc.x === 1200 && doc.y === 1000, "the token landed four squares on");
      assert.equal(sw.getFlag(SCOPE, WINGS_FLAG)?.restFree, 1, "the Short Rest's free flight taken");
      const up = await heard(mark, EYIRS_WINGS_KEY, "use");
      const down = await heard(mark, EYIRS_WINGS_KEY, "arrive");
      pictureAndSound(up, "the take-off");
      pictureAndSound(down, "the landing");
      const at = cues => cues.flatMap(c => c.steps).find(s => s.kind === "effect" && s.at)?.at ?? null;
      const from = at(up);
      const to = at(down);
      assert.ok(from && to, `the take-off and the landing each carry a point (${JSON.stringify(from)} / ${JSON.stringify(to)})`);
      assert.isAbove(to.x - from.x, 300, "the landing plays where the token landed, not where it rose");
      await setValor(sw, 2);
      const spend = spy.cues.length;
      const second = await pressUse(sw, "Eyir's Wings", []);
      await answerPick({ x: 850, y: 1050 });
      assert.ok(await second.card, "the second flight posted its card");
      await until(() => valor(sw) === 1, "the second flight cost 1 Valor");
      pictureAndSound(await heard(spend, VALOR_SPEND_KEY, "use"), "the Valor spent");
      assert.notOk(spy.cues.slice(spend).some(c => c.record?.identifier === VALOR_EMPTY_KEY), "a spend that leaves Valor plays as a spend, not an emptying");
    });

    it("Stormfall and Thunderfall: a flight of 20 feet puts Stormfall's lightning on the first hit; a landing by enemies asks Thunderfall, which plays its crash", async function () {
      this.timeout(300000);
      const sw = await warden("ZZ SWA Storm", 14);
      const near = await beast("Raptor", "ZZ SWA Storm Near");
      await setUp(this, [{ actor: sw, x: 800, y: 1000 }, { actor: near, x: 1500, y: 1000, side: "hostile" }]);
      await setValor(sw, 5);
      const doc = tokenOf(sw).document;
      const item = featureNamed(sw, "Thunderfall");
      const mark = spy.cues.length;
      const posted = untilHook("createChatMessage", 60000, m => m.speaker?.actor === sw.id && m.flags?.[SCOPE]?.kind === "feature" && m.flags[SCOPE].itemId === item.id);
      const { card } = await pressUse(sw, "Eyir's Wings", []);
      await answerPick({ x: 1450, y: 1050 });
      assert.ok(await card, "the flight posted its card");
      await until(() => doc.x === 1400 && doc.y === 1000, "the Soulwarden landed beside the raptor");
      await answerFor(sw, "yes");
      const [thunder] = await posted;
      made.push(thunder);
      const crash = await heard(mark, THUNDERFALL_KEY, "use");
      pictureAndSound(crash, "Thunderfall");
      assert.ok(crash.some(c => (c.record.targets ?? []).some(t => t.tokenId === tokenOf(near).id)), "the crash reaches the enemy within 10 feet");
      pictureAndSound(await heard(mark, VALOR_SPEND_KEY, "use"), "Thunderfall's 4 Valor spent");
      const hit = spy.cues.length;
      const sword = sw.items.find(i => i.type === "weapon" && i.name === "Longsword");
      const blow = await attackWith(sw, sword, [tokenOf(near)], [], 19);
      assert.isTrue(blow.rolls?.[0]?.outcome?.success === true, "the pinned blow hit");
      const storm = await heard(hit, STORMFALL_KEY, "hit");
      pictureAndSound(storm, "Stormfall's lightning");
      assert.ok(storm.some(c => (c.record.targets ?? []).some(t => t.tokenId === tokenOf(near).id)), "the lightning falls on the creature struck");
    });

    it("Judgment of Valor: the line ticked on a hit plays the judgment on the creature struck", async function () {
      this.timeout(300000);
      const sw = await warden("ZZ SWA Judgment", 9);
      const raptor = await beast("Raptor", "ZZ SWA Judged Raptor");
      await setUp(this, [{ actor: sw, x: 800, y: 1000 }, { actor: raptor, x: 900, y: 1000, side: "hostile" }]);
      const combat = await fightWith([sw, raptor]);
      try {
        await nextTurnUntil(sw, combat);
        const { card: named } = await pressUse(sw, "Worthy Foe", [tokenOf(raptor)]);
        assert.ok(await named, "Worthy Foe posted its card");
        await until(() => sw.getFlag(SCOPE, WORTHY_FOE_FLAG)?.tokenId === tokenOf(raptor).id, "the raptor named");
        // On the Soulwarden's own turn: the run plays the players' turn order, so a GM out of turn is refused.
        await setValor(sw, 3);
        const mark = spy.cues.length;
        const sword = sw.items.find(i => i.type === "weapon" && i.name === "Longsword");
        const card = await attackWith(sw, sword, [tokenOf(raptor)], ["judgment-of-valor"], 19);
        assert.isTrue(card.rolls?.[0]?.outcome?.success === true, "the pinned blow hit");
        const judged = await heard(mark, JUDGMENT_KEY, "hit");
        pictureAndSound(judged, "Judgment of Valor");
        assert.ok(judged.some(c => (c.record.targets ?? []).some(t => t.tokenId === tokenOf(raptor).id)), "the judgment falls on the creature struck");
      } finally {
        if (game.combats.has(combat.id)) await combat.delete();
      }
    });

    it("Take the Blow: the blow moved onto the Soulwarden plays the shield between the two", async function () {
      this.timeout(300000);
      const sw = await warden("ZZ SWA Take", 5);
      const ally = await friend("ZZ SWA Shielded Ally");
      const raptor = await makeNpc("Raptor");
      await sw.setParty(true);
      await ally.setParty(true);
      let combat = null;
      try {
        await setUp(this, [{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 900, y: 1000 }, { actor: raptor, x: 1000, y: 1000, side: "hostile" }]);
        combat = await fightWith([sw, ally, raptor]);
        await nextTurnUntil(sw, combat);
        const { card: named } = await pressUse(sw, "Worthy Foe", [tokenOf(raptor)]);
        assert.ok(await named, "Worthy Foe posted its card");
        await until(() => sw.getFlag(SCOPE, WORTHY_FOE_FLAG)?.tokenId === tokenOf(raptor).id, "the raptor named");
        await nextTurnUntil(raptor, combat);
        const card = await strike(raptor, ally, { face: 19, rating: 10 });
        const sw0 = health(sw);
        const mark = spy.cues.length;
        const apply = await pressCard(card, APPLY);
        try {
          const first = await until(() => [...foundry.applications.instances.values()].find(x => x.rendered && (String(x.id ?? "").startsWith("azeroth-choose-transfer-") || String(x.id ?? "").startsWith(`azeroth-blow-ask-${sw.id}`))) ?? null, "the transfer chooser or the ask", 20000);
          if (String(first.id).startsWith("azeroth-choose-transfer-")) await pick(first, "Take the Blow");
          await answerFor(sw, "yes");
        } finally {
          await apply.release();
        }
        await until(() => health(sw) < sw0, "the Soulwarden took the blow", 30000);
        const taken = await heard(mark, TAKE_THE_BLOW_KEY, "use");
        pictureAndSound(taken, "Take the Blow");
        assert.ok(taken.some(c => c.record.source?.tokenId === tokenOf(sw).id), "the shield rises on the Soulwarden");
      } finally {
        if (combat && game.combats.has(combat.id)) await combat.delete();
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Stay the Fall: Fight on plays the claim on the fallen ally, Claimed stands as a loop, and Claimed ended by hand plays the fall and ends the loop", async function () {
      this.timeout(300000);
      const sw = await warden("ZZ SWA Stay", 5);
      const ally = await friend("ZZ SWA Claimed Ally");
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await setUp(this, [{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 1000, y: 1000 }]);
        await setValor(sw, 1);
        const mark = spy.cues.length;
        const loopMark = spy.loops.length;
        const blow = ally.applyDamage(health(ally) + 5, { struck: true, attack: true, location: "body" });
        await answerFor(sw, "fightOn");
        await blow;
        const claimed = await until(() => claimedOn(ally), "Claimed laid on the ally");
        const stay = await heard(mark, STAY_THE_FALL_KEY, "use");
        pictureAndSound(stay, "Stay the Fall");
        assert.ok(stay.some(c => (c.record.targets ?? []).some(t => t.tokenId === tokenOf(ally).id)), "the claim lands on the fallen ally");
        pictureAndSound(await heard(mark, VALOR_EMPTY_KEY, "use"), "the 3 Valor that empty the pool");
        const loop = await standing(loopMark, STAY_THE_FALL_KEY, "Claimed's loop standing");
        assert.ok((loop.loop.layers ?? []).length > 0, "Claimed has a layer");
        const fall = spy.cues.length;
        await ally.deleteEmbeddedDocuments("ActiveEffect", [claimed.id]);
        await until(() => spy.ended.includes(loop.key), "Claimed's loop ended with its carrier (D-729)");
        const fell = await heard(fall, CLAIMED_FALL_KEY, "use", 30000);
        pictureAndSound(fell, "Claimed ending in a fall");
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("The Halls Can Wait: the yes at an ally's third Death Step plays the ally raised", async function () {
      this.timeout(240000);
      const sw = await warden("ZZ SWA Halls", 20);
      const ally = await friend("ZZ SWA Dying Ally");
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await setUp(this, [{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 1100, y: 1000 }]);
        await ally.update({ "system.health.value": 0, "system.deathSteps": 2 });
        await until(() => health(ally) === 0 && ally.system.deathSteps === 2, "the ally at two Death Steps");
        const mark = spy.cues.length;
        const step = ally.takeDeathStep();
        await answerFor(sw, "yes");
        await step;
        await until(() => health(ally) === 1, "the ally stands at 1 Health");
        const halls = await heard(mark, HALLS_KEY, "use");
        pictureAndSound(halls, "The Halls Can Wait");
        assert.ok(halls.some(c => (c.record.targets ?? []).some(t => t.tokenId === tokenOf(ally).id)), "the light falls on the ally raised");
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Eyir's Chosen: the Use plays the Chosen, every Valor spent plays the emptying, and the carrier stands as a loop until it ends", async function () {
      this.timeout(180000);
      const sw = await warden("ZZ SWA Chosen", 17);
      await setUp(this, [{ actor: sw, x: 800, y: 1000 }]);
      await setValor(sw, 3);
      const mark = spy.cues.length;
      const loopMark = spy.loops.length;
      const { card } = await pressUse(sw, "Eyir's Chosen", []);
      assert.ok(await card, "Eyir's Chosen posted its card");
      const effect = await until(() => [...sw.effects].find(e => e.flags?.[SCOPE]?.[CHOSEN_FLAG]), "the carrier laid");
      await until(() => valor(sw) === 0, "every Valor spent");
      pictureAndSound(await heard(mark, EYIRS_CHOSEN_KEY, "use"), "Eyir's Chosen");
      pictureAndSound(await heard(mark, VALOR_EMPTY_KEY, "use"), "every Valor spent");
      assert.notOk(spy.cues.slice(mark).some(c => c.record?.identifier === VALOR_SPEND_KEY), "an emptying plays as the emptying, not as a spend");
      const loop = await standing(loopMark, EYIRS_CHOSEN_KEY, "the Chosen's loop standing");
      await sw.deleteEmbeddedDocuments("ActiveEffect", [effect.id]);
      await until(() => spy.ended.includes(loop.key), "the Chosen's loop ended with its carrier (D-729)");
    });

    it("the talents: Shieldmate Oath, Call to Combat and Eyir's Shield each play; Call to Combat's mark and Eyir's Shield's Ward stand as loops their carriers end", async function () {
      this.timeout(300000);
      const sw = await warden("ZZ SWA Talents", 5, { "Shieldmate Oath": 1, "Call to Combat": 1, "Eyir's Shield": 1 });
      const ally = await friend("ZZ SWA Talent Ally");
      const raptor = await beast("Raptor", "ZZ SWA Called Raptor");
      for (const a of [sw, ally]) await a.setParty(true);
      let combat = null;
      try {
        await setUp(this, [{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 900, y: 1000 }, { actor: raptor, x: 1000, y: 1000, side: "hostile" }]);
        const oathMark = spy.cues.length;
        const oath = await pressUse(sw, "Shieldmate Oath", [tokenOf(ally)]);
        assert.ok(await oath.card, "the oath posted its card");
        pictureAndSound(await heard(oathMark, SHIELDMATE_KEY, "use"), "Shieldmate Oath");
        // Eyir's Shield out of a fight: the school picked in the chooser, the Ward laid on the Soulwarden and the ally.
        await setValor(sw, 2);
        const shieldMark = spy.cues.length;
        const shieldLoops = spy.loops.length;
        const shield = await pressUse(sw, "Eyir's Shield", []);
        await pick(await chooser(shield.feature), game.i18n.localize(AZEROTH.damageTypes?.fire ?? AZEROTH.schools.fire));
        assert.ok(await shield.card, "Eyir's Shield posted its card");
        const warded = await until(() => [...sw.effects].find(e => e.flags?.[SCOPE]?.[EYIRS_SHIELD.flag]?.by === sw.uuid), "the Ward laid on the Soulwarden");
        pictureAndSound(await heard(shieldMark, SHIELD_KEY, "use"), "Eyir's Shield");
        const shieldLoop = await standing(shieldLoops, SHIELD_KEY, "the Ward's loop standing");
        await sw.deleteEmbeddedDocuments("ActiveEffect", [warded.id]);
        await until(() => spy.ended.includes(shieldLoop.key), "the Ward's loop ended with its carrier (D-729)");
        // Call to Combat in a fight, on the Worthy Foe.
        combat = await fightWith([sw, ally, raptor]);
        await nextTurnUntil(sw, combat);
        const { card: named } = await pressUse(sw, "Worthy Foe", [tokenOf(raptor)]);
        assert.ok(await named, "Worthy Foe posted its card");
        await until(() => sw.getFlag(SCOPE, WORTHY_FOE_FLAG)?.tokenId === tokenOf(raptor).id, "the raptor named");
        await setValor(sw, 2);
        const callMark = spy.cues.length;
        const callLoops = spy.loops.length;
        const call = await pressUse(sw, "Call to Combat", []);
        assert.ok(await call.card, "Call to Combat posted its card");
        const called = await until(() => [...raptor.effects].find(e => e.flags?.[SCOPE]?.[CALL_TO_COMBAT.flag]?.by === sw.uuid), "the mark on the Worthy Foe");
        pictureAndSound(await heard(callMark, CALL_KEY, "use"), "Call to Combat");
        const callLoop = await standing(callLoops, CALL_KEY, "Call to Combat's loop standing");
        await raptor.deleteEmbeddedDocuments("ActiveEffect", [called.id]);
        await until(() => spy.ended.includes(callLoop.key), "Call to Combat's loop ended with its mark (D-729)");
      } finally {
        if (combat && game.combats.has(combat.id)) await combat.delete();
        for (const a of [sw, ally]) await a.setParty(false);
      }
    });

    it("with the animations switched off Eyir's Wings still flies, lands and writes its card, and nothing plays", async function () {
      this.timeout(180000);
      const sw = await warden("ZZ SWA Off", 5);
      await sceneWith([{ actor: sw, x: 800, y: 1000 }]);
      await settleLibraries();
      await game.settings.set(SCOPE, ANIMATIONS_SETTING, false);
      try {
        assert.isFalse(animationAvailability().ok, "the gate is shut");
        const mark = { cues: spy.cues.length, skips: spy.skips.length };
        const doc = tokenOf(sw).document;
        const flight = await pressUse(sw, "Eyir's Wings", []);
        await answerPick({ x: 1250, y: 1050 });
        const card = await flight.card;
        assert.ok(card, "the card is written");
        assert.equal(card.flags?.[SCOPE]?.featureKey, EYIRS_WINGS_KEY, "filed under its key (D-724)");
        await until(() => doc.x === 1200 && doc.y === 1000, "the token landed");
        await settle();
        await sleep(1000);
        assert.equal(spy.cues.slice(mark.cues).filter(c => c.record?.identifier === EYIRS_WINGS_KEY).length, 0, "nothing played");
        const skip = spy.skips.slice(mark.skips).find(s => s.record?.identifier === EYIRS_WINGS_KEY);
        assert.ok(skip, "the director was handed the flight's record");
        assert.match(skip.skip, /^unavailable:/, "and refused it as unavailable, in a word");
      } finally {
        await game.settings.set(SCOPE, ANIMATIONS_SETTING, true);
      }
    });

    it("was run where the libraries are active, or said so", function () {
      if (!ready) this.skip("Sequencer, JB2A or PSFX is not active in this world: the read-back is the Vitest's alone");
      assert.ok(ready);
    });
  });
}
