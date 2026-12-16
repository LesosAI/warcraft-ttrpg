/**
 * **EVERY VOIDCALLER FEATURE, ITS MURMUR AND ITS VOID PLAY A PICTURE AND A SOUND, READ BACK LIVE** (the three-classes
 * plan, slice VC-D; D-723 to D-730). The real doors a player presses - the sheet's Use for Dread Gaze, Hear the Dark,
 * The Voices Turn, A Thousand Eyes, The Face Beneath and The Unbearable Truth, the Resist rows on their cards, Dread
 * Spreads' and Unheard's offers, Unspeakable's lines on a Shadow spell's dialog, a fight's turn start for the Murmur and
 * Brimming - with the recorder standing in for Sequencer (D-729, `animation-recorder.mjs`), and every cue read back:
 * keyed to the feature or the event, an effect step AND a sound step, every asset a leaf the running client's Sequencer
 * database holds. A Frightened or a Stun a feature lays carries the feature's mark and stands as a loop that ends with
 * the condition; the Face's and the eyes' minutes and a turned attacker stand while their carriers do. With the
 * animations switched off the doors still write their record and the Resist still rolls.
 *
 * The rows and their grammar are `module/rules/voidcaller-feature-animations.test.mjs`. Needs the Voidcaller in the
 * classes pack. Run alone with `QUENCH_BATCH=azeroth-rpg.voidcaller-animations-features`; it skips in words where
 * Sequencer or JB2A is not active.
 */

import { cleanup, made, makeCharacter, makeNpc, quietScrollingText, settle, tokenData, untilHook, warnings } from "./fixtures.mjs";
import { castFromSheet, chooser, featureNamed, nextTurnUntil, pick, pressCard, pressUse, sceneWith, until, viewFight } from "./quench-chronomancer-common.mjs";
import { ANIMATIONS_SETTING, ANIMATION_LOOPS_SETTING, ANIMATION_SOUNDS_SETTING, ROLL_DIALOG_SETTING } from "../settings.mjs";
import { RecordingPlayer } from "./animation-recorder.mjs";
import { animationAvailability } from "../animation/availability.mjs";
import { EYES_FLAG, FACE_FLAG } from "../rules/voidcaller-features.mjs";
import {
  DREAD_GAZE_KEY, DREAD_SPREADS_KEY, FACE_BENEATH_KEY, HEAR_THE_DARK_KEY, MURMUR_BRIM_KEY, MURMUR_EMPTY_KEY, MURMUR_GAIN_KEY,
  MURMUR_SPEND_KEY, THOUSAND_EYES_KEY, UNBEARABLE_TRUTH_KEY, UNHEARD_KEY, UNSPEAKABLE_KEY, VC_FEAR_STATE, VC_STUN_STATE,
  VC_TURNED_STATE, VOICES_TURN_KEY, VOID_THRESHOLD_KEY
} from "../rules/voidcaller-feature-animations.mjs";

const SCOPE = "azeroth-rpg";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const api = () => game.system.azeroth.animations;
const VC_ABILITIES = { str: 10, dex: 12, con: 14, int: 10, wis: 12, cha: 16 };
const poolOf = (actor, kind, name) => actor.poolSnapshot().find(p => p.kind === kind && p.name === name) ?? null;
const murmurOf = actor => poolOf(actor, "momentum", "murmur");
const manaOf = actor => poolOf(actor, "power", "mana");
const flagOf = (message, key) => message?.flags?.[SCOPE]?.[key];
const markedWith = (actor, state, source) => [...(actor?.effects ?? [])].find(e => e.flags?.[SCOPE]?.[state]?.source === source) ?? null;

/** A Voidcaller at a level, its Murmur and its Mana set by a GM's hand. */
async function voidcaller(name, level, { murmur = 0, spells = [] } = {}) {
  const vc = await makeCharacter({ name, classes: [["Voidcaller", level]], race: "Human", abilities: VC_ABILITIES, spells });
  await vc._talentGrant;
  await until(() => murmurOf(vc) && manaOf(vc), `${name}'s pools`);
  const mana = manaOf(vc);
  await vc.updatePool({ itemId: mana.itemId, kind: "power", value: mana.max });
  if (murmur > 0) await vc.updatePool({ itemId: murmurOf(vc).itemId, kind: "momentum", value: murmur }, {}, { murmurGain: "hand" });
  await until(() => murmurOf(vc).value === murmur && manaOf(vc).value === mana.max, `${name}'s Murmur and Mana set`);
  return vc;
}

/** Hostile creatures from the bestiary as unlinked tokens, each answered with its LIVE (token) actor. */
async function foes(scene, specs) {
  const out = [];
  for (const { name, x, y } of specs) {
    const base = await makeNpc(name);
    const [doc] = await scene.createEmbeddedDocuments("Token", [await tokenData(base, { x, y, actorLink: false, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE })]);
    await until(() => doc.object, `${name}'s token drawn`);
    out.push({ base, doc, get actor() { return doc.actor; }, get token() { return doc.object; } });
  }
  await settle();
  return out;
}

/** The newest chat message matching, waited for. */
async function messageWhere(test, what, ms = 20000) {
  return until(() => [...game.messages].reverse().find(test) ?? null, what, ms);
}

export function voidcallerAnimationsFeaturesBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("The Voidcaller's features, Murmur and Void each play a picture and a sound, read back live (slice VC-D)", function () {
    const held = {};
    let spy = null;
    let realSet = null;
    let restoreText = null;
    let ready = false;

    before(async function () {
      this.timeout(120000);
      const index = await game.packs.get("azeroth-rpg.classes").getIndex();
      if (!index.some(e => e.name === "Voidcaller")) throw new Error("the classes pack holds no Voidcaller: run packs:parse and rebuild the packs");
      held.dialog = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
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
      const restore = async (what, fn) => { try { await fn(); } catch (err) { console.warn(`azeroth-rpg | voidcaller-animations-features teardown (${what}): ${err?.message ?? err}`); } };
      await restore("the player", () => { if (realSet && held.player) realSet(held.player); });
      await restore("the switches", async () => {
        if (held.photosensitive) await game.settings.set("core", "photosensitiveMode", true);
        for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) if (key in held) await game.settings.set(SCOPE, key, held[key]);
      });
      await restore("the roll dialog", () => game.settings.set(SCOPE, ROLL_DIALOG_SETTING, held.dialog));
      await restore("the windows", async () => {
        for (const app of [...foundry.applications.instances.values()]) if (String(app.id ?? "").startsWith("azeroth-choose-")) await app.close().catch(() => {});
      });
      await restore("the fights", async () => { for (const c of [...game.combats].filter(c => c.combatants.some(x => /^ZZ VCA /.test(x.actor?.name ?? "")))) await c.delete(); });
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

    /** A Use with a scene placed and the libraries judged; skips in words where the libraries are off. */
    async function setUp(test, vc, specs = []) {
      const scene = await sceneWith([{ actor: vc, x: 800, y: 1000 }]);
      const list = await foes(scene, specs);
      const availability = await settleLibraries();
      if (!availability.ok) test.skip(`the animation libraries are not active here (${availability.reason})`);
      return { scene, list };
    }

    it("Dread Gaze: the Use plays its eye and the 2 Murmur spent play their own cue; the failed Test's Frightened carries the fear mark, which stands until the condition goes", async function () {
      this.timeout(180000);
      const vc = await voidcaller("ZZ VCA Gaze", 1, { murmur: 4 });
      const { list: [raptor] } = await setUp(this, vc, [{ name: "Raptor", x: 1000, y: 1000 }]);
      const mark = spy.cues.length;
      const loopMark = spy.loops.length;
      const posted = await (await pressUse(vc, "Dread Gaze", [raptor.token], 15)).card;
      assert.ok(posted, "Dread Gaze posted its card");
      await until(() => murmurOf(vc).value === 2, "2 Murmur spent");
      pictureAndSound(await heard(mark, DREAD_GAZE_KEY, "use"), "Dread Gaze's Use");
      pictureAndSound(await heard(mark, MURMUR_SPEND_KEY, "use"), "the Murmur spent");
      const { release } = await pressCard(posted, 'button[data-action="resistTest"][data-target-index="0"]', { face: 1 });
      let fear;
      try {
        fear = await until(() => markedWith(raptor.actor, VC_FEAR_STATE, "Dread Gaze"), "the Frightened carrying Dread Gaze's mark");
      } finally { await release(); }
      assert.isTrue(fear.statuses.has("frightened"), "the mark rides the Frightened");
      pictureAndSound(await heard(mark, DREAD_GAZE_KEY, "effect"), "the fear mark arriving");
      const loop = await standing(loopMark, DREAD_GAZE_KEY, "the fear mark's loop standing");
      assert.ok((loop.loop.layers ?? []).length > 0, "the fear mark has a layer");
      await raptor.actor.deleteEmbeddedDocuments("ActiveEffect", [fear.id]);
      await until(() => spy.ended.includes(loop.key), "the fear mark's loop ended with the Frightened (D-729)");
    });

    it("The Voices Turn: a point gained plays the gain, the Use plays the voices and the 3 Murmur that empty the pool play the emptying; the failed Test's turned mark plays and stands", async function () {
      this.timeout(180000);
      const vc = await voidcaller("ZZ VCA Voices", 5);
      const { list: [raptor] } = await setUp(this, vc, [{ name: "Raptor", x: 1100, y: 1000 }]);
      const gainMark = spy.cues.length;
      await vc.updatePool({ itemId: murmurOf(vc).itemId, kind: "momentum", value: 3 }, {}, { murmurGain: "hand" });
      await until(() => murmurOf(vc).value === 3, "3 Murmur by a GM's hand");
      pictureAndSound(await heard(gainMark, MURMUR_GAIN_KEY, "use"), "the Murmur gained");
      const mark = spy.cues.length;
      const loopMark = spy.loops.length;
      const posted = await (await pressUse(vc, "The Voices Turn", [raptor.token], 15)).card;
      assert.ok(posted, "the card");
      await until(() => murmurOf(vc).value === 0, "3 Murmur");
      pictureAndSound(await heard(mark, VOICES_TURN_KEY, "use"), "The Voices Turn's Use");
      pictureAndSound(await heard(mark, MURMUR_EMPTY_KEY, "use"), "the Murmur emptied");
      assert.notOk(spy.cues.slice(mark).some(c => c.record?.identifier === MURMUR_SPEND_KEY), "an emptying plays as the emptying, not as a spend");
      const { release } = await pressCard(posted, 'button[data-action="resistTest"][data-target-index="0"]', { face: 1 });
      let turned;
      try {
        turned = await until(() => raptor.actor.effects.find(e => e.flags?.[SCOPE]?.[VC_TURNED_STATE]?.by === vc.uuid), "the attack marked as turned");
      } finally { await release(); }
      pictureAndSound(await heard(mark, VOICES_TURN_KEY, "effect"), "the turned mark arriving");
      const loop = await standing(loopMark, VOICES_TURN_KEY, "the turned mark's loop standing");
      await raptor.actor.deleteEmbeddedDocuments("ActiveEffect", [turned.id]);
      await until(() => spy.ended.includes(loop.key), "the turned loop ended with its mark (D-729)");
    });

    it("Brimming: the Murmur's turn-start gain in a fight plays the gain, and the point spilled past the cap plays the spill from the prompt", async function () {
      this.timeout(300000);
      const vc = await voidcaller("ZZ VCA Brim", 1);
      const ally = await makeCharacter({ name: "ZZ VCA Brim Ally", classes: [["Warrior", 1]], race: "Human" });
      const scene = await sceneWith([{ actor: vc, x: 800, y: 1000 }, { actor: ally, x: 1000, y: 1000 }]);
      const availability = await settleLibraries();
      if (!availability.ok) this.skip(`the animation libraries are not active here (${availability.reason})`);
      const combat = await Combat.create({});
      try {
        await combat.activate();
        await combat.createEmbeddedDocuments("Combatant", [vc, ally].map(a => ({ actorId: a.id, sceneId: scene.id, tokenId: a.getActiveTokens(true)[0]?.id })));
        const started = untilHook("combatTurnChange", 60000, c => c.id === combat.id);
        await combat.startCombat();
        await started;
        await viewFight(combat);
        await nextTurnUntil(ally, combat);
        // One short of the cap, so the turn's 2 both rises (a gain) and spills (Brimming).
        const max = murmurOf(vc).max;
        await vc.updatePool({ itemId: murmurOf(vc).itemId, kind: "momentum", value: max - 1 }, {}, { murmurGain: "hand" });
        await until(() => murmurOf(vc).value === max - 1, "one short of the cap");
        const mark = spy.cues.length;
        const asked = untilHook("createChatMessage", 60000, m => flagOf(m, "purpose") === "vcBrimming" && flagOf(m, "actorUuid") === vc.uuid);
        await nextTurnUntil(vc, combat);
        const [prompt] = await asked;
        assert.isTrue(flagOf(prompt, "vcBrim"), "the prompt is stamped as the spill");
        await until(() => murmurOf(vc).value === max, "the turn's gain to the cap");
        pictureAndSound(await heard(mark, MURMUR_GAIN_KEY, "use"), "the turn's Murmur gained");
        const brim = await heard(mark, MURMUR_BRIM_KEY, "use");
        pictureAndSound(brim, "Brimming's spill");
        assert.equal(brim.length, 1, "one spill plays once");
      } finally {
        await combat.delete();
      }
    });

    it("A Thousand Eyes and The Face Beneath: each Use plays, each minute stands as a loop on the Voidcaller, the Face's Void across 5 plays the threshold, and ending the Face ends its loop", async function () {
      this.timeout(240000);
      const vc = await voidcaller("ZZ VCA Face", 20);
      await vc.update({ "system.corruption.void": 4 });
      const { list: [raptor] } = await setUp(this, vc, [{ name: "Raptor", x: 1000, y: 1000 }]);
      const mark = spy.cues.length;
      const loopMark = spy.loops.length;
      const eyesCard = await (await pressUse(vc, "A Thousand Eyes", [raptor.token], 15)).card;
      assert.ok(eyesCard, "A Thousand Eyes' card");
      await until(() => vc.effects.some(e => e.flags?.[SCOPE]?.[EYES_FLAG]), "the eyes' minute laid");
      pictureAndSound(await heard(mark, THOUSAND_EYES_KEY, "use"), "A Thousand Eyes' Use");
      const eyes = await standing(loopMark, THOUSAND_EYES_KEY, "the eyes' loop standing");
      assert.ok((eyes.loop.layers ?? []).length > 0, "the eyes have a layer");
      const faceCard = await (await pressUse(vc, "The Face Beneath", [], 15)).card;
      assert.ok(faceCard, "the Face's card");
      const carrier = await until(() => vc.effects.find(e => e.flags?.[SCOPE]?.[FACE_FLAG]), "the Face laid");
      assert.ok(carrier, "the Face's carrier");
      pictureAndSound(await heard(mark, FACE_BENEATH_KEY, "use"), "The Face Beneath's Use");
      const face = await standing(loopMark, FACE_BENEATH_KEY, "the Face's loop standing");
      await until(() => vc.system.corruption.void === 5, "1 Void, from 4 to 5");
      pictureAndSound(await heard(mark, VOID_THRESHOLD_KEY, "use"), "the Void's threshold crossed");
      await pressUse(vc, "The Face Beneath", [], 15);
      await until(() => !vc.effects.some(e => e.flags?.[SCOPE]?.[FACE_FLAG]), "the Face ended");
      await until(() => spy.ended.includes(face.key), "the Face's loop ended with its carrier (D-729)");
      assert.notOk(spy.ended.includes(eyes.key), "the eyes still stand");
    });

    it("Hear the Dark: the Use plays the thread drawn out of the creature", async function () {
      this.timeout(180000);
      const vc = await voidcaller("ZZ VCA Hear", 3);
      const { list: [raptor] } = await setUp(this, vc, [{ name: "Raptor", x: 1300, y: 1000 }]);
      const mark = spy.cues.length;
      const use = await pressUse(vc, "Hear the Dark", [raptor.token], 15);
      const app = await chooser(featureNamed(vc, "Hear the Dark"));
      await pick(app, "What does it fear most?");
      assert.ok(await use.card, "Hear the Dark's card");
      const cues = await heard(mark, HEAR_THE_DARK_KEY, "use");
      pictureAndSound(cues, "Hear the Dark");
      assert.ok(cues.some(c => (c.record.targets ?? []).some(t => t.tokenId === raptor.doc.id)), "the thread comes from the creature's token");
    });

    it("Dread Spreads: the press plays the spread from the frightened creature to the enemy it asks, and that one's failed Test carries the spread's fear mark", async function () {
      this.timeout(240000);
      const vc = await voidcaller("ZZ VCA Spreads", 9, { murmur: 6 });
      const { list: [first, second] } = await setUp(this, vc, [{ name: "Raptor", x: 1000, y: 1000 }, { name: "Raptor", x: 1100, y: 1000 }]);
      const posted = await (await pressUse(vc, "Dread Gaze", [first.token], 15)).card;
      const { release } = await pressCard(posted, 'button[data-action="resistTest"][data-target-index="0"]', { face: 1 });
      let offer;
      try {
        offer = await messageWhere(m => flagOf(m, "kind") === "vcSpreads" && flagOf(m, "vcSpreads")?.by === vc.uuid, "Dread Spreads' offer");
      } finally { await release(); }
      const mark = spy.cues.length;
      const asked = untilHook("createChatMessage", 30000, m => flagOf(m, "purpose") === "vcDread" && flagOf(m, "actorUuid") === second.actor.uuid);
      await pressCard(offer, 'button[data-action="voidcallerCard"][data-vc-press="spreads"]');
      const [prompt] = await asked;
      const spread = await heard(mark, DREAD_SPREADS_KEY, "use");
      pictureAndSound(spread, "the spread");
      assert.ok(spread.some(c => c.record.source?.tokenId === first.doc.id), "the spread runs from the frightened creature");
      assert.ok(spread.some(c => (c.record.targets ?? []).some(t => t.tokenId === second.doc.id)), "to the enemy it asks");
      const test = await pressCard(prompt, 'button[data-action="resistTest"]', { face: 1 });
      try {
        await until(() => markedWith(second.actor, VC_FEAR_STATE, "Dread Spreads"), "the second Frightened carrying the spread's mark");
      } finally { await test.release(); }
      pictureAndSound(await heard(mark, DREAD_SPREADS_KEY, "effect"), "the spread's fear mark arriving");
    });

    it("The Unbearable Truth: the Use plays the horror on each creature named, and the failed Test's Stun carries the stun mark", async function () {
      this.timeout(180000);
      const vc = await voidcaller("ZZ VCA Truth", 17);
      const { list: [a] } = await setUp(this, vc, [{ name: "Raptor", x: 1100, y: 1000 }]);
      const mark = spy.cues.length;
      const loopMark = spy.loops.length;
      const posted = await (await pressUse(vc, "The Unbearable Truth", [a.token], 15)).card;
      assert.ok(posted, "the card");
      pictureAndSound(await heard(mark, UNBEARABLE_TRUTH_KEY, "use"), "The Unbearable Truth's Use");
      const { release } = await pressCard(posted, 'button[data-action="resistTest"][data-target-index="0"]', { face: 1 });
      try {
        await until(() => markedWith(a.actor, VC_STUN_STATE, "The Unbearable Truth"), "the Stun carrying the Truth's mark");
      } finally { await release(); }
      pictureAndSound(await heard(mark, UNBEARABLE_TRUTH_KEY, "effect"), "the stun mark arriving");
      await standing(loopMark, UNBEARABLE_TRUTH_KEY, "the stun mark's loop standing");
    });

    it("Unspeakable: Dreadful's Frightened off a Shadow spell carries the fear mark", async function () {
      this.timeout(180000);
      const vc = await voidcaller("ZZ VCA Words", 1, { murmur: 4, spells: ["Mind Blast"] });
      const { list: [raptor] } = await setUp(this, vc, [{ name: "Raptor", x: 1100, y: 1000 }]);
      const card = await castFromSheet(vc, "Mind Blast", { targets: [raptor.token], face: 18, lines: ["unspeakable-dreadful"] });
      assert.ok(card, "Mind Blast's card");
      const mark = spy.cues.length;
      const { release } = await pressCard(card, 'button[data-action="resistTest"]', { face: 1 });
      try {
        await until(() => markedWith(raptor.actor, VC_FEAR_STATE, "Unspeakable"), "the Frightened carrying Unspeakable's mark");
      } finally { await release(); }
      pictureAndSound(await heard(mark, UNSPEAKABLE_KEY, "effect"), "Dreadful's fear mark arriving");
    });

    it("Unheard: the press at a Long Rest's end plays as the Void is lowered", async function () {
      this.timeout(240000);
      const vc = await voidcaller("ZZ VCA Unheard", 7);
      await vc.update({ "system.corruption.void": 20 });
      await setUp(this, vc);
      const offered = untilHook("createChatMessage", 60000, m => flagOf(m, "kind") === "vcUnheard" && m.speaker?.actor === vc.id);
      await vc.longRest();
      const [offer] = await offered;
      const mark = spy.cues.length;
      await pressCard(offer, 'button[data-action="voidcallerCard"][data-vc-press="unheard"]');
      const app = await chooser(featureNamed(vc, "Unheard"));
      await pick(app, "Lower it by 2");
      await until(() => vc.system.corruption.void === 18, "Void 20 lowered by the tier's 2");
      pictureAndSound(await heard(mark, UNHEARD_KEY, "use"), "Unheard");
      assert.notOk(spy.cues.slice(mark).some(c => c.record?.identifier === VOID_THRESHOLD_KEY), "a lowering crosses no threshold upward");
    });

    it("with the animations switched off Dread Gaze still writes its card and spends its Murmur, the Resist still rolls, and nothing plays", async function () {
      this.timeout(180000);
      const vc = await voidcaller("ZZ VCA Off", 1, { murmur: 4 });
      const scene = await sceneWith([{ actor: vc, x: 800, y: 1000 }]);
      const [raptor] = await foes(scene, [{ name: "Raptor", x: 1000, y: 1000 }]);
      await settleLibraries();
      await game.settings.set(SCOPE, ANIMATIONS_SETTING, false);
      try {
        assert.isFalse(animationAvailability().ok, "the gate is shut");
        const mark = { cues: spy.cues.length, skips: spy.skips.length };
        // What the door said if it refused, and what the console logged, so a missing card names its reason.
        let posted = null;
        const logged = [];
        const realError = console.error, realWarn = console.warn;
        console.error = (...args) => { logged.push(`error: ${args.map(a => a?.message ?? String(a)).join(" ")}`); return realError.apply(console, args); };
        console.warn = (...args) => { logged.push(`warn: ${args.map(a => a?.message ?? String(a)).join(" ")}`); return realWarn.apply(console, args); };
        let said = [];
        try {
          said = await warnings(async () => { posted = await (await pressUse(vc, "Dread Gaze", [raptor.token], 15)).card; });
        } finally { console.error = realError; console.warn = realWarn; }
        assert.ok(posted, `the card is written (said: ${said.join(" | ") || "nothing"}; logged: ${logged.slice(0, 6).join(" | ") || "nothing"})`);
        assert.equal(flagOf(posted, "featureKey"), DREAD_GAZE_KEY, "filed under its key (D-724)");
        await until(() => murmurOf(vc).value === 2, "the Murmur spent");
        const { release } = await pressCard(posted, 'button[data-action="resistTest"][data-target-index="0"]', { face: 1 });
        try {
          await until(() => markedWith(raptor.actor, VC_FEAR_STATE, "Dread Gaze"), "the Resist rolled and the Frightened landed with its mark");
        } finally { await release(); }
        await settle();
        await sleep(1000);
        assert.equal(spy.cues.slice(mark.cues).filter(c => [DREAD_GAZE_KEY, MURMUR_SPEND_KEY].includes(c.record?.identifier)).length, 0, "nothing played");
        const skip = spy.skips.slice(mark.skips).find(s => s.record?.identifier === DREAD_GAZE_KEY);
        assert.ok(skip, "the director was handed Dread Gaze's record");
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
