/**
 * **AN ITEM'S AND A CONSUMABLE'S USE, ANIMATED THROUGH THE REAL DOORS** (the Epic riders and items plan, Phase 13).
 *
 * `rules/item-use-animations.mjs` and its Vitest hold the table, the census and the law's answers in Node; what
 * they cannot reach is a REAL card, carrier and actor update written by the real door and read by the real
 * reader (`module/animation/records.mjs`, `rules/animation-records.mjs#stateEntriesOf`). Every case here uses the
 * thing through `workflows.useGear` or the rest door and reads the steps back off `animation-recorder.mjs`, which
 * replaces the player so nothing is drawn. Registered as `azeroth-rpg.animation-items`.
 *
 * Like `azeroth-rpg.animation`, it needs Sequencer, JB2A and the sound pack ON, and says so by name in `before`:
 * the director asks `animationAvailability()` first and records nothing at all where it is false.
 */

import { cleanup, made, makeCharacter, makeNpc, give, pinDie, quietScrollingText, settle } from "./fixtures.mjs";
import { fightWith, freshTurn, sceneWith, tokenOf, until } from "./quench-chronomancer-common.mjs";
import { pressBoard } from "./quench-witch-hunter-common.mjs";
import { pickState } from "../canvas/place.mjs";
import {
  ANIMATIONS_SETTING, ANIMATION_LOOPS_SETTING, ANIMATION_SOUNDS_SETTING, REST_CLOCK_SETTING, REST_WINDOW_SETTING,
  ROLL_DIALOG_SETTING, animationHidden, animationStops, setAnimationHidden, setAnimationStops
} from "../settings.mjs";
import { animationAvailability, moduleOn, soundsOn } from "../animation/availability.mjs";
import { DEFLECTOR_FLAG, DEVICE_CARD_FLAG, GUARD_FLAG } from "../rules/gear-devices.mjs";
import { ITEM_USE_FLAG } from "../rules/item-use-animations.mjs";
import { RIDER_FLAG } from "../rules/provision-riders.mjs";

const SCOPE = "azeroth-rpg";
const api = () => game.system.azeroth.animations;
const workflows = () => game.system.azeroth.workflows;
const keep = card => { if (card instanceof ChatMessage) made.push(card); return card; };
const DRINK = "psfx.consumables.potions-vials.drink-liquid.002";
const BEAM = "jb2a.energy_beam.normal.blue.01";
const BLAST = "jb2a.explosion.01.orange";

/** Wait for the settle gate after a scene is viewed, and say which reason stood. */
async function untilAvailable(ms = 20000) {
  const start = Date.now();
  for (;;) {
    const state = animationAvailability();
    if (state.ok) return state;
    if (Date.now() - start > ms) throw new Error(`nothing may play here: ${state.reason}`);
    await new Promise(r => setTimeout(r, 100));
  }
}

/** A scene with these creatures on it, viewed and settled for the director. */
async function board(placements) {
  const scene = await sceneWith(placements);
  await untilAvailable();
  return scene;
}

async function raptor(name = "Raptor") {
  const foe = await makeNpc(name);
  await foe.update({ "system.ap.body": 0, "system.health.max": 40, "system.health.value": 40 });
  return foe;
}

export function itemAnimationsBatch(context) {
  const { describe, it, assert, before, after, beforeEach } = context;

  describe("an item's and a consumable's use, animated (Phase 13)", function () {
    const held = {};
    let recorder = null;
    let previousPlayer = null;
    let restoreText = null;

    /** The `use` cues one row played, oldest first. */
    const cuesOf = (identifier, trigger = "use") => recorder.cuesFor(trigger, identifier);
    const assetsOf = cue => (cue?.steps ?? []).map(s => s.asset);

    before(async function () {
      this.timeout(120000);
      for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) {
        held[key] = game.settings.get(SCOPE, key);
        await game.settings.set(SCOPE, key, true);
      }
      held.photosensitive = game.settings.get("core", "photosensitiveMode");
      if (held.photosensitive) await game.settings.set("core", "photosensitiveMode", false);
      held.dialog = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
      held.clock = game.settings.get(SCOPE, REST_CLOCK_SETTING);
      await game.settings.set(SCOPE, REST_CLOCK_SETTING, false);
      held.stops = animationStops();
      held.hidden = animationHidden();
      await setAnimationStops({});
      await setAnimationHidden({});
      restoreText = await quietScrollingText();
      recorder = new (api().Recorder)();
      previousPlayer = api().director.setPlayer(recorder);
      // THE GATE, BY NAME: the director records nothing where it is closed, so every case below would read "no cue".
      assert.isTrue(moduleOn("sequencer"), "Sequencer is not running; this batch is the animation layer's");
      assert.isTrue(moduleOn("JB2A_DnD5e"), "JB2A_DnD5e is not running; every item picture is its");
      assert.isTrue(soundsOn(), "sounds are off, and this batch asserts the drink's sound");
    });

    beforeEach(function () { recorder?.reset(); });

    async function restore(what, fn) {
      try { await fn(); } catch (err) { console.warn(`azeroth-rpg | item animation teardown (${what}): ${err?.message ?? err}`); }
    }

    after(async function () {
      this.timeout(120000);
      await restore("the player", () => { if (previousPlayer) api().director.setPlayer(previousPlayer); });
      await restore("the selection", () => canvas?.tokens?.setTargets?.([]));
      await restore("the stops", () => setAnimationStops(held.stops ?? {}));
      await restore("the hides", () => setAnimationHidden(held.hidden ?? {}));
      await restore("the roll dialog", () => game.settings.set(SCOPE, ROLL_DIALOG_SETTING, held.dialog));
      await restore("the rest clock", () => game.settings.set(SCOPE, REST_CLOCK_SETTING, held.clock));
      await restore("photosensitive mode", async () => { if (held.photosensitive) await game.settings.set("core", "photosensitiveMode", true); });
      await restore("the switches", async () => {
        for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) await game.settings.set(SCOPE, key, held[key]);
      });
      await restore("the world", () => cleanup());
      if (restoreText) await restore("the scrolling text", () => restoreText());
    });

    it("HEALING DRAUGHT: the drink plays its flash on the drinker, then the cork and the swallow", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ IA Drinker", classes: [["Warrior", 3]] });
      await actor.update({ "system.health.value": Math.max(1, actor.system.health.max - 8) });
      await board([{ actor, x: 500, y: 500 }]);
      const draught = await give(actor, "Healing draught");
      const card = keep(await workflows().useGear({ actor, item: draught }));
      assert.ok(card?.flags?.[SCOPE]?.itemUse, "the card records no item cue");
      const cue = await until(() => cuesOf("item-restore-health")[0], "the draught's cue");
      const assets = assetsOf(cue);
      assert.equal(assets[0], "jb2a.healing_generic.200px.green", "the draught's flash is not the first step");
      assert.include(assets, DRINK, "the drink sound did not play");
      const source = cue.steps[0];
      assert.equal(source.sceneId ?? cue.record?.sceneId, canvas.scene.id);
      assert.equal(cue.record?.source?.tokenId, tokenOf(actor).id, "the flash is not on the drinker's token");
    });

    it("ELIXIR: the drink cues, the carrier stands a loop on the holder, and the loop ends when its effect is deleted", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ IA Elixir", classes: [["Warrior", 3]] });
      await board([{ actor, x: 500, y: 500 }]);
      keep(await workflows().useGear({ actor, item: await give(actor, "Elixir of the bear") }));
      await until(() => cuesOf("item-elixir")[0], "the elixir's drink cue");
      const carrier = await until(() => actor.effects.find(e => e.flags?.[SCOPE]?.[ITEM_USE_FLAG]), "the elixir's carrier with its look");
      const standing = await until(() => recorder.loops.find(l => l.loop?.identifier === "item-elixir" && l.loop?.effectId === carrier.id), "the elixir's loop");
      assert.isTrue(recorder.isPlaying(standing.key), "the elixir's loop is not playing");
      await carrier.delete();
      await until(() => !recorder.isPlaying(standing.key), "the loop to end with its effect");
      assert.include(recorder.ended, standing.key, "the loop was not ended");
    });

    it("RIDERS: Hearthfire Haunch's temporary Health cues and loops on the rester; Elderspring Water's Spellpower cues", async function () {
      this.timeout(120000);
      await game.settings.set(SCOPE, REST_WINDOW_SETTING, {});
      const warrior = await makeCharacter({ name: "ZZ IA Rider Haunch", classes: [["Warrior", 9]], abilities: { con: 14 } });
      await board([{ actor: warrior, x: 500, y: 500 }]);
      const food = await give(warrior, "Hearthfire Haunch");
      assert.ok(await warrior.shortRest({ food }), "the rest on the Haunch was refused");
      const carrier = await until(() => warrior.effects.find(e => e.flags?.[SCOPE]?.[RIDER_FLAG]?.kind === "tempHealth"), "the Haunch's carrier");
      const cue = await until(() => recorder.cuesFor("effect", "item-rider").find(c => c.record?.states?.includes("tempHealth")), "the rider's cue");
      assert.include(assetsOf(cue), "jb2a.shield.01.intro.blue", "the temporary Health cue is not the shield");
      const standing = await until(() => recorder.loops.find(l => l.loop?.identifier === "item-rider" && l.loop?.effectId === carrier.id), "the rider's loop");
      await carrier.delete();
      await until(() => !recorder.isPlaying(standing.key), "the rider's loop to end with its effect");

      // Elderspring Water asks a school through the one chooser; answer Fire.
      recorder.reset();
      await game.settings.set(SCOPE, REST_WINDOW_SETTING, {});
      const mage = await makeCharacter({ name: "ZZ IA Rider Water", classes: [["Mage", 5]], abilities: { con: 12 } });
      await board([{ actor: mage, x: 500, y: 500 }]);
      const drink = await give(mage, "Elderspring Water");
      const resting = mage.shortRest({ drink });
      // The one chooser (`workflows.chooseOption`), as `quench-rests.mjs` answers it.
      const app = await until(() => {
        const a = foundry.applications.instances.get(`azeroth-choose-${drink.id}`);
        return a?.rendered ? a : null;
      }, "the Water's chooser");
      const select = app.element.querySelector("select[name=choice]");
      const option = [...select.options].find(o => o.textContent.trim().startsWith("Fire"));
      assert.ok(option, "no chooser row starts with Fire");
      select.value = option.value;
      app.element.querySelector('button[data-action="choose"]').click();
      assert.ok(await resting, "the rest on the Water was refused");
      const water = await until(() => recorder.cuesFor("effect", "item-rider").find(c => c.record?.states?.includes("spellpower")), "the Spellpower rider's cue");
      assert.include(assetsOf(water), "jb2a.on_token_buff.001.001.bluepurple");
    });

    it("FLAME DEFLECTOR: the Ward cues in Fire's colour and the Ward's carrier stands a loop", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ IA Deflector", classes: [["Warrior", 3]] });
      await board([{ actor, x: 500, y: 500 }]);
      const deflector = await give(actor, "Flame Deflector");
      const unpin = pinDie(20);
      let card;
      try { card = keep(await workflows().useGear({ actor, item: deflector })); }
      finally { unpin(); }
      assert.equal(card?.flags[SCOPE][DEVICE_CARD_FLAG]?.mode, "ward", "the Use posted no Ward card");
      const cue = await until(() => cuesOf("item-deflector")[0], "the Deflector's cue");
      assert.deepEqual(cue.record?.states, ["fire"], "the Ward's cue is not Fire's");
      assert.equal(cue.steps[0]?.filter, "FIRE_B", "the Ward's flash is not in Fire's colour");
      const carrier = await until(() => actor.effects.find(e => e.flags?.[SCOPE]?.[DEFLECTOR_FLAG]), "the Deflector's carrier");
      const standing = await until(() => recorder.loops.find(l => l.loop?.identifier === "item-deflector" && l.loop?.effectId === carrier.id), "the Ward's loop");
      assert.isTrue(recorder.isPlaying(standing.key));
      await carrier.delete();
      await until(() => !recorder.isPlaying(standing.key), "the Ward's loop to end with its effect");
    });

    it("GNOMISH DEATH RAY: a hit plays the beam and the blast on the target; a miss plays the beam alone", async function () {
      this.timeout(120000);
      const actor = await makeCharacter({ name: "ZZ IA Death Ray", classes: [["Warrior", 3]], abilities: { dex: 16 } });
      const foe = await raptor();
      await board([{ actor, x: 500, y: 500 }, { actor: foe, x: 800, y: 500, side: "hostile" }]);
      const ray = await give(actor, "Gnomish Death Ray");
      const strikeCue = () => recorder.cues.filter(c => c.record?.kind === "attack").at(-1);
      for (const [face, hit] of [[20, true], [1, false]]) {
        recorder.reset();
        canvas.tokens.setTargets([tokenOf(foe).id]);
        const unpin = pinDie(face);
        try { keep(await workflows().useGear({ actor, item: ray })); }
        finally { unpin(); canvas.tokens.setTargets([]); }
        const cue = await until(strikeCue, `the ray's ${hit ? "hit" : "miss"} cue`);
        const steps = cue.steps;
        assert.isTrue(steps.some(s => s.asset === BEAM), `the ${hit ? "hit" : "miss"} played no beam: ${steps.map(s => s.asset).join(", ")}`);
        // The attack cue is the strike alone; the recoil is its own `use` cue, so the blast here is the impact.
        const blast = steps.some(s => s.asset === BLAST);
        assert.equal(blast, hit, hit ? "a hit played no blast on the target" : "a miss played a blast on the target");
        // Every shot deals the user 1, which posts its own recoil cue at the user.
        const recoil = await until(() => cuesOf("item-gnomish-death-ray").find(c => c.record?.states?.includes("recoil")), "the recoil cue");
        assert.equal(recoil.record?.source?.tokenId, tokenOf(actor).id, "the recoil does not play on the user");
      }
    });

    it("SNOWMASTER 9000: the cone of cold plays on the area, under the tokens", async function () {
      this.timeout(120000);
      const actor = await makeCharacter({ name: "ZZ IA SnowMaster", classes: [["Warrior", 3]] });
      const foe = await raptor();
      await board([{ actor, x: 500, y: 500 }, { actor: foe, x: 700, y: 500, side: "hostile" }]);
      const item = await give(actor, "SnowMaster 9000");
      const pending = workflows().useGear({ actor, item });
      await until(() => pickState()?.mode === "facing", "the SnowMaster's aim");
      pressBoard({ x: 1100, y: 550 });
      const card = keep(await pending);
      assert.equal(card?.flags[SCOPE][DEVICE_CARD_FLAG]?.mode, "area", "the cone posted no area card");
      const cue = await until(() => cuesOf("item-snowmaster-9000", "region")[0], "the cone's cue");
      const cone = cue.steps.find(s => s.asset === "jb2a.cone_of_cold.blue");
      assert.ok(cone, `the cone played no cone of cold: ${assetsOf(cue).join(", ")}`);
      assert.isTrue(cone.below === true, "the cone plays over the tokens");
    });

    it("MECHANICAL DRAGONLING: the summon cues at the Dragonling's token", async function () {
      this.timeout(180000);
      const actor = await makeCharacter({ name: "ZZ IA Dragon", classes: [["Warrior", 3]] });
      const foe = await raptor();
      await board([{ actor, x: 500, y: 500 }, { actor: foe, x: 800, y: 500, side: "hostile" }]);
      await fightWith([actor, foe]);
      await untilAvailable();
      const item = await give(actor, "Mechanical Dragonling");
      await freshTurn(actor, 2);
      recorder.reset();
      const card = keep(await workflows().useGear({ actor, item }));
      const rec = card?.flags?.[SCOPE]?.[DEVICE_CARD_FLAG];
      assert.equal(rec?.mode, "guard", "the Use posted no guard card");
      const cue = await until(() => cuesOf("item-dragonling").find(c => c.record?.states?.includes("made")), "the Dragonling's summon cue");
      assert.include(assetsOf(cue), "jb2a.explosion.02.blue", "the summon cue is not the Dragonling's");
      assert.equal(cue.record?.targets?.[0]?.tokenId, rec.creatureTokenId, "the summon does not play at the Dragonling's token");
      assert.ok(actor.effects.find(e => e.flags?.[SCOPE]?.[GUARD_FLAG]), "the guard carrier is missing");
    });

    it("WITH SEQUENCER UNAVAILABLE: the draught still heals and posts its card, and nothing is played", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ IA No Sequencer", classes: [["Warrior", 3]] });
      await actor.update({ "system.health.value": Math.max(1, actor.system.health.max - 8) });
      await board([{ actor, x: 500, y: 500 }]);
      const draught = await give(actor, "Healing draught");
      const before = actor.system.health.value;
      const stash = globalThis.Sequence;
      let card;
      try {
        globalThis.Sequence = undefined;
        assert.equal(animationAvailability().reason, "noSequencer", "the gate did not close");
        card = keep(await workflows().useGear({ actor, item: draught }));
        await settle();
        await new Promise(r => setTimeout(r, 500));
      } finally {
        globalThis.Sequence = stash;
      }
      assert.ok(card, "the use posted no card with Sequencer off");
      await until(() => actor.system.health.value > before, "the draught's healing");
      assert.lengthOf(recorder.cues, 0, "a cue played with Sequencer off");
    });
  });
}
