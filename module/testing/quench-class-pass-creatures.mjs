/**
 * **THE CLASS ADJUSTMENT PASS'S DEMONS AND TOTEMS, DRIVEN THROUGH THE REAL DOORS AND READ BACK OFF THE RECORDER**
 * (rulings 1, 2, 6 and 12; D-2222, D-2223, D-2226). `azeroth-rpg.class-pass-creatures`:
 *
 * - a planted totem plays its Earth cast and its ground crack (`totem` use and rise);
 * - its minute over - the clock carrier on the shaman deleted - fells it: the token comes off with the
 *   smoke puff (`totem:fall`) and the actor goes;
 * - two totems placed with **Totem Mastery** fall once the shaman walks past 60 feet of them;
 * - Windfury's aura stands its wind under every creature it reaches (`windfury-totem`);
 * - a Doomguard whose DC 15 binding Test fails turns hostile with the fel flare and the roar, stands its
 *   flame while its carrier stands, and returns to the Nether when the carrier goes (`doomguard-unbound`);
 * - Felstorm's, Axe Toss's and the Infernal's Arrival cards play their rows.
 *
 * The recorder REPLACES the player (`testing/animation-recorder.mjs`), so nothing is drawn. With Sequencer or
 * JB2A off the batch skips in words, because no cue can play.
 */

import { cleanup, drainAreaWork, made, makeCharacter, pinDie, settle, tokenData } from "./fixtures.mjs";
import { ANIMATIONS_SETTING, ANIMATION_LOOPS_SETTING, ANIMATION_SOUNDS_SETTING, ROLL_DIALOG_SETTING } from "../settings.mjs";
import { animationAvailability, moduleOn, sequencerOn } from "../animation/availability.mjs";
import { TOTEM_CLOCK_FLAG } from "../rules/totems.mjs";
import { NETHER_RETURN_FLAG } from "../rules/bound.mjs";
import { AURA_FLAG } from "../rules/auras.mjs";
import { syncAuras } from "../effects/auras.mjs";
import { DOOMGUARD_RETURN_KEY, DOOMGUARD_UNBOUND_KEY, TOTEM_FALL_KEY, WINDFURY_AURA_KEY } from "../rules/class-pass-creature-animations.mjs";

const SCOPE = "azeroth-rpg";

const until = async (fn, what, ms = 20000) => {
  const t0 = Date.now();
  let value = fn();
  while (!value) {
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`);
    await new Promise(r => setTimeout(r, 50));
    value = fn();
  }
  return value;
};

const featureNamed = (actor, name) => actor.items.find(i => i.type === "feature" && i.name === name) ?? null;
const tokenOf = (scene, actor) => scene.tokens.find(t => t.actorId === actor.id) ?? null;
const clockFor = (owner, totem) => owner.effects.find(e => e.flags?.[SCOPE]?.[TOTEM_CLOCK_FLAG]?.totemUuid === totem.uuid) ?? null;

function librariesMissing() {
  const missing = [];
  if (!sequencerOn()) missing.push("Sequencer");
  if (!moduleOn("JB2A_DnD5e")) missing.push("JB2A");
  return missing;
}

/** Every Power pool to its cap: `useFeature` pays before it does anything. */
async function fillPools(actor) {
  for (const pool of (actor.poolSnapshot?.() ?? []).filter(p => p.kind === "power" && p.max > 0 && p.value < p.max)) {
    await actor.updatePool({ itemId: pool.itemId, kind: "power", value: pool.max });
  }
}

/** The chooser a menu feature opened, or null once the Use settled without one. */
async function openChooser(item, running) {
  let settled = false;
  running.then(() => { settled = true; }, () => { settled = true; });
  for (let i = 0; i < 200; i++) {
    const app = foundry.applications.instances.get(`azeroth-choose-${item.id}`);
    if (app?.rendered) return app;
    if (settled) return null;
    await new Promise(r => setTimeout(r, 50));
  }
  return null;
}

/** Answer the chooser: the select below one pick, a tick on each row above one (Totem Mastery, D-710). */
function answerChooser(chooser, options, names) {
  const select = chooser.element.querySelector("#azeroth-choose-select");
  if (select) {
    const index = options.findIndex(o => o.name === names[0]);
    if (index < 0) throw new Error(`the chooser offers no ${names[0]}`);
    select.value = String(index);
  } else {
    for (const name of names) {
      const index = options.findIndex(o => o.name === name);
      const box = chooser.element.querySelector(`input[name="choice"][value="${index}"]`);
      if (!box || box.disabled) throw new Error(`the chooser offers no tick for ${name}`);
      box.checked = true;
      box.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }
  chooser.element.querySelector('button[data-action="choose"]').click();
}

/** Use a menu feature through the real door and pick; the card, or null where the Use was refused. */
async function useAndPick(actor, featureName, names) {
  const feature = featureNamed(actor, featureName);
  if (!feature) throw new Error(`${actor.name} holds no ${featureName}`);
  const { featureChoices } = await import("../dice/workflows.mjs");
  const options = await featureChoices(actor, feature);
  const used = game.system.azeroth.workflows.useFeature({ actor, item: feature });
  const chooser = await openChooser(feature, used);
  if (!chooser) return used;
  answerChooser(chooser, options, names);
  const card = await used;
  if (card) made.push(card);
  return card;
}

export function classPassCreaturesBatch(context) {
  const { describe, it, assert, before, after, beforeEach } = context;

  describe("The class adjustment pass's demons and totems, animated and read back live (D-2222, D-2223, D-2226)", function () {
    // The skip comes first: Mocha skips every test of a suite whose `before` calls `this.skip()`, and the
    // reason is printed beside the progress lines the smoke run keeps.
    before(function () {
      const missing = librariesMissing();
      if (!missing.length) return;
      const reason = `azeroth-rpg.class-pass-creatures SKIPPED: ${missing.join(" and ")} ${missing.length > 1 ? "are" : "is"} not active, so no cue can play`;
      console.warn(`[quench-progress] ${reason}`);
      ui.notifications?.warn(reason);
      this.skip();
    });

    let scene = null;
    let wasViewing = null;
    let recorder = null;
    let previous = null;
    const held = {};

    before(async function () {
      this.timeout(120000);
      for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) {
        held[key] = game.settings.get(SCOPE, key);
        await game.settings.set(SCOPE, key, true);
      }
      held.dialog = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
      wasViewing = game.scenes.active ?? canvas?.scene ?? null;
      scene = await Scene.create({ name: "ZZ Class Pass Creatures", width: 5000, height: 3000, grid: { size: 100, distance: 5, units: "ft" } });
      made.push(scene);
      await scene.view();
      await until(() => canvas.scene?.id === scene.id && canvas.ready, "the scene viewed");
      await until(() => animationAvailability().ok, `animations available: ${animationAvailability().reason}`);
      recorder = new (game.system.azeroth.animations.Recorder)();
      previous = game.system.azeroth.animations.director.setPlayer(recorder);
    });

    after(async function () {
      this.timeout(120000);
      if (recorder) game.system.azeroth.animations.director.setPlayer(previous);
      for (const [key, value] of Object.entries(held)) {
        if (key === "dialog") await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, value);
        else await game.settings.set(SCOPE, key, value);
      }
      await drainAreaWork().catch(() => {});
      if (wasViewing && !wasViewing.name?.startsWith("ZZ ")) await wasViewing.view().catch(() => {});
      await cleanup();
    });

    beforeEach(function () {
      recorder?.reset();
    });

    /** A character of one class with a linked token standing on the batch's scene, pools full. */
    async function standing(name, className, level, { x = 1000, y = 1000, feature = null } = {}) {
      const actor = await makeCharacter({ name, classes: [[className, level]] });
      if (feature) await until(() => featureNamed(actor, feature), `${name}'s ${feature}`);
      await actor.update({ "prototypeToken.actorLink": true });
      await scene.createEmbeddedDocuments("Token", [await tokenData(actor, { x, y, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY })]);
      await until(() => tokenOf(scene, actor), `${name}'s token`);
      await fillPools(actor);
      return actor;
    }

    const steps = cue => cue?.steps ?? [];
    const skipsSaid = () => recorder.skips.map(s => `${s.record?.identifier ?? "?"}:${s.skip}`).join(", ") || "none";

    it("ANIMATION LIBRARIES: Sequencer and JB2A are active, so every cue below can play", function () {
      assert.deepEqual(librariesMissing(), [], "Sequencer and JB2A are active");
    });

    it("TOTEM: a planted Stoneskin plays the Earth cast and the ground crack; its minute over, it falls in smoke and is gone", async function () {
      this.timeout(240000);
      const shaman = await standing("ZZ Pass Totem Shaman", "Shaman", 7, { x: 1000, y: 1000, feature: "Totem" });
      const card = await useAndPick(shaman, "Totem", ["Stoneskin"]);
      assert.ok(card, "Use on Totem posted no card");
      const { boundOf } = await import("../documents/bound.mjs");
      const totem = await until(() => boundOf(shaman, "totem")[0] ?? null, "the bound totem");
      made.push(totem);
      const token = await until(() => tokenOf(scene, totem), "the totem's token");

      await until(() => recorder.cuesFor("use", "totem").length >= 1, `the Totem use cue (skips: ${skipsSaid()})`);
      await until(() => recorder.cuesFor("rise", "totem").length >= 1, `the totem's arrival cue (skips: ${skipsSaid()})`);
      const use = recorder.cuesFor("use", "totem")[0];
      const rise = recorder.cuesFor("rise", "totem")[0];
      for (const [label, cue] of [["use", use], ["rise", rise]]) {
        assert.ok(steps(cue).some(s => s.kind === "effect"), `the Totem ${label} cue draws nothing`);
        assert.ok(steps(cue).some(s => s.kind === "sound"), `the Totem ${label} cue plays no sound`);
      }
      assert.ok(steps(rise).some(s => /ground_crack/.test(String(s.asset))), `the totem's arrival is not the ground crack: ${steps(rise).map(s => s.asset)}`);

      // 02 §7: a totem stands for 1 minute. The clock is one carrier on the shaman, naming the totem.
      const clock = await until(() => clockFor(shaman, totem), "the totem's clock on the shaman");
      assert.isNotTrue(clock.flags[SCOPE][TOTEM_CLOCK_FLAG].mastery, "a single Totem's clock says Totem Mastery");

      recorder.reset();
      await clock.delete();
      await until(() => !game.actors.has(totem.id), "the totem actor gone with its minute");
      await until(() => !scene.tokens.has(token.id), "the totem's token gone");
      await until(() => recorder.cuesFor("use", TOTEM_FALL_KEY).length === 1, `the fall's cue (skips: ${skipsSaid()})`);
      const fall = recorder.cuesFor("use", TOTEM_FALL_KEY)[0];
      assert.ok(steps(fall).some(s => s.kind === "effect" && /smoke/.test(String(s.asset))), `the fall is not the smoke puff: ${steps(fall).map(s => s.asset)}`);
      assert.ok(steps(fall).some(s => s.kind === "sound"), "the fall plays no sound");
      assert.isFalse((featureNamed(shaman, "Totem")?.system?.known ?? []).some(k => k.uuid === totem.uuid), "the shaman's Totem still lists the fallen totem");
    });

    it("TOTEM BY HAND: a totem's token deleted by hand falls in the same smoke, once (the cleanup's review)", async function () {
      this.timeout(240000);
      const shaman = await standing("ZZ Pass Hand Shaman", "Shaman", 7, { x: 1000, y: 1500, feature: "Totem" });
      assert.ok(await useAndPick(shaman, "Totem", ["Stoneskin"]), "Use on Totem posted no card");
      const { boundOf } = await import("../documents/bound.mjs");
      const totem = await until(() => boundOf(shaman, "totem")[0] ?? null, "the bound totem");
      made.push(totem);
      const token = await until(() => tokenOf(scene, totem), "the totem's token");
      recorder.reset();
      await scene.deleteEmbeddedDocuments("Token", [token.id]);
      await until(() => recorder.cuesFor("use", TOTEM_FALL_KEY).length >= 1, `the hand fall's cue (skips: ${skipsSaid()})`);
      await new Promise(r => setTimeout(r, 1000));
      assert.lengthOf(recorder.cuesFor("use", TOTEM_FALL_KEY), 1, "a totem deleted by hand fell twice");
      assert.ok(steps(recorder.cuesFor("use", TOTEM_FALL_KEY)[0]).some(s => /smoke/.test(String(s.asset))), "the hand fall is not the smoke puff");
    });

    it("TOTEM MASTERY: two totems placed in one Use fall once the shaman stands past 60 feet of them, each in smoke", async function () {
      this.timeout(300000);
      const shaman = await standing("ZZ Pass Mastery Shaman", "Shaman", 11, { x: 1000, y: 2000, feature: "Totem" });
      const card = await useAndPick(shaman, "Totem", ["Stoneskin", "Searing"]);
      assert.ok(card, "Use on Totem with Totem Mastery posted no card");
      const { boundOf } = await import("../documents/bound.mjs");
      const totems = await until(() => (boundOf(shaman, "totem").length === 2 ? boundOf(shaman, "totem") : null), "the two totems bound");
      for (const t of totems) made.push(t);
      await until(() => totems.every(t => tokenOf(scene, t)), "both totems' tokens");
      await until(() => totems.every(t => clockFor(shaman, t)?.flags?.[SCOPE]?.[TOTEM_CLOCK_FLAG]?.mastery === true), "both clocks marked Totem Mastery");

      // Ten squares away: 50 feet, inside the hold. Nothing falls.
      // A token's document position is interpolated while it travels (D-669): poll for the value written.
      const anchor = tokenOf(scene, shaman);
      const start = anchor.x;
      await anchor.update({ x: start + 1000 });
      await until(() => tokenOf(scene, shaman)?.x === start + 1000, "the shaman at 50 feet");
      await drainAreaWork();
      await new Promise(r => setTimeout(r, 1500));
      assert.isTrue(totems.every(t => game.actors.has(t.id)), "a Totem Mastery totem fell inside 60 feet");

      // Fifteen squares: 75 feet, past the hold. Both fall.
      recorder.reset();
      await anchor.update({ x: start + 1500 });
      await until(() => totems.every(t => !game.actors.has(t.id)), "both totems fallen past 60 feet", 30000);
      await until(() => recorder.cuesFor("use", TOTEM_FALL_KEY).length === 2, `a fall cue for each token (skips: ${skipsSaid()})`);
      assert.isTrue(totems.every(t => !clockFor(shaman, t)), "a fallen totem's clock is still on the shaman");
    });

    it("WINDFURY: the aura stands its wind under the creatures it reaches, below the tokens", async function () {
      this.timeout(240000);
      const shaman = await standing("ZZ Pass Windfury Shaman", "Shaman", 11, { x: 3000, y: 1000, feature: "Totem" });
      const card = await useAndPick(shaman, "Totem", ["Windfury"]);
      assert.ok(card, "Use on Totem posted no card");
      const { boundOf } = await import("../documents/bound.mjs");
      const totem = await until(() => boundOf(shaman, "totem").find(b => b.name.startsWith("Windfury")) ?? null, "the Windfury Totem");
      made.push(totem);
      await until(() => tokenOf(scene, totem), "Windfury's token");
      await syncAuras(canvas?.scene ?? null);
      await drainAreaWork();
      const effect = await until(() => shaman.effects.find(e => e.flags?.[SCOPE]?.[AURA_FLAG]?.source === totem.name) ?? null, "Windfury's aura on the shaman", 30000);
      assert.ok(effect, "the aura laid nothing");
      game.system.azeroth.animations.director.reconcile({ force: true });
      const loop = await until(() => recorder.loops.find(l => l.loop?.identifier === WINDFURY_AURA_KEY) ?? null, `the Windfury loop (loops: ${recorder.loops.map(l => l.loop?.identifier)})`);
      assert.ok(loop.loop.layers.length > 0, "the Windfury loop has no layer");
      for (const layer of loop.loop.layers) assert.isTrue(layer.below === true, `a Windfury layer covers the tokens: ${layer.asset}`);
      assert.ok(loop.loop.layers.some(l => /wind_lines/.test(String(l.asset))), "the Windfury loop is not the wind");
    });

    it("DOOMGUARD: a failed DC 15 binding Test turns it hostile with the fel flare and the roar, stands its flame, and sends it back to the Nether when the carrier goes", async function () {
      this.timeout(300000);
      const warlock = await standing("ZZ Pass Doomguard Warlock", "Warlock", 15, { x: 1000, y: 500, feature: "Bound Demon" });
      // A natural 1 fails the Test whatever the Charisma (05 §2's margin; the Test is read off the total).
      const unpin = pinDie(1);
      let card = null;
      try {
        card = await useAndPick(warlock, "Bound Demon", ["Doomguard"]);
      } finally {
        unpin();
      }
      assert.ok(card, "Use on Bound Demon posted no card");
      const demon = await until(() => game.actors.find(a => a.effects.some(e => e.flags?.[SCOPE]?.[NETHER_RETURN_FLAG]?.warlockUuid === warlock.uuid)) ?? null, "the loose Doomguard's carrier");
      made.push(demon);
      assert.isUndefined(demon.getFlag(SCOPE, "bond"), "the loose Doomguard is still bound");
      const token = await until(() => tokenOf(scene, demon), "the loose Doomguard's token");
      assert.equal(token.disposition, CONST.TOKEN_DISPOSITIONS.HOSTILE, "the loose Doomguard is not hostile");

      // The Use's card: the summoning cue and the fel arrival at the token it recorded.
      await until(() => recorder.cuesFor("use", "bound-demon").length >= 1, `the Bound Demon use cue (skips: ${skipsSaid()})`);
      await until(() => recorder.cuesFor("rise", "bound-demon").length >= 1, `the demon's arrival cue (skips: ${skipsSaid()})`);
      // The broken binding's own flare, on the carrier's arrival, with the roar.
      await until(() => recorder.cuesFor("effect", DOOMGUARD_UNBOUND_KEY).length >= 1, `the broken binding's flare (skips: ${skipsSaid()})`);
      const flare = recorder.cuesFor("effect", DOOMGUARD_UNBOUND_KEY)[0];
      assert.ok(steps(flare).some(s => s.asset === "psfx.creature.dragons.roar.small"), `the broken binding does not roar: ${steps(flare).map(s => s.asset)}`);
      assert.ok(steps(flare).some(s => s.kind === "effect"), "the broken binding's flare draws nothing");

      // The flame stands while the carrier does.
      game.system.azeroth.animations.director.reconcile({ force: true });
      const loop = await until(() => recorder.loops.find(l => l.loop?.identifier === DOOMGUARD_UNBOUND_KEY) ?? null, `the loose Doomguard's flame (loops: ${recorder.loops.map(l => l.loop?.identifier)})`);
      for (const layer of loop.loop.layers) assert.isTrue(layer.below === true, `the flame covers the tokens: ${layer.asset}`);

      // The carrier goes (the encounter's end, a minute out of one, a GM's hand): back to the Nether.
      const carrier = demon.effects.find(e => e.flags?.[SCOPE]?.[NETHER_RETURN_FLAG]);
      await carrier.delete();
      await until(() => !game.actors.has(demon.id), "the Doomguard returned to the Nether");
      await until(() => !scene.tokens.has(token.id), "the Doomguard's token gone");
      // Its last place plays the fel smoke (the cleanup's review).
      await until(() => recorder.cuesFor("use", DOOMGUARD_RETURN_KEY).length >= 1, `the return's cue (skips: ${skipsSaid()})`);
      assert.ok(steps(recorder.cuesFor("use", DOOMGUARD_RETURN_KEY)[0]).some(s => s.kind === "sound"), "the return plays no sound");
      game.system.azeroth.animations.director.reconcile({ force: true });
      await until(() => recorder.ended.includes(loop.key), "the flame ended with the carrier");
    });

    /** Post a creature ability's card the way its door does, and read the cue it plays. */
    async function abilityCard(featureKey, { source, target = null }) {
      const sourceRef = { sceneId: scene.id, tokenId: source.id };
      const targetRef = target ? { sceneId: scene.id, tokenId: target.id } : null;
      const message = await ChatMessage.create({
        speaker: { scene: scene.id, token: source.id, actor: source.actorId },
        content: `<div class="azeroth azeroth-card"><p>${featureKey}</p></div>`,
        flags: { [SCOPE]: { kind: "ability", featureKey, casting: false, success: true, source: sourceRef, targets: targetRef ? [targetRef] : [] } }
      });
      made.push(message);
      await until(() => recorder.cuesFor("use", featureKey).length >= 1, `${featureKey}'s cue (skips: ${skipsSaid()})`);
      return recorder.cuesFor("use", featureKey)[0];
    }

    it("FELGUARD AND INFERNAL: Felstorm whirls in fel fire, Axe Toss flies to the caster and strikes, and the Infernal lands in fel fire and stone", async function () {
      this.timeout(180000);
      const a = await standing("ZZ Pass Felguard Stand-in", "Warrior", 5, { x: 2000, y: 2500 });
      const b = await standing("ZZ Pass Caster Stand-in", "Mage", 5, { x: 2600, y: 2500 });
      const source = tokenOf(scene, a);
      const target = tokenOf(scene, b);

      const felstorm = await abilityCard("ability:felstorm", { source });
      assert.ok(steps(felstorm).some(s => /whirlwind/.test(String(s.asset))), `Felstorm is not the whirlwind: ${steps(felstorm).map(s => s.asset)}`);
      assert.ok(steps(felstorm).some(s => s.kind === "sound"), "Felstorm plays no sound");

      recorder.reset();
      const axe = await abilityCard("ability:axe-toss", { source, target });
      assert.ok(steps(axe).some(s => s.kind === "effect" && s.travel === "stretch"), `Axe Toss has no thrown step: ${JSON.stringify(steps(axe).map(s => [s.asset, s.travel]))}`);
      assert.ok(steps(axe).some(s => s.kind === "effect" && /impact/.test(String(s.asset))), "Axe Toss strikes nothing");
      assert.ok(steps(axe).some(s => s.kind === "sound"), "Axe Toss plays no sound");

      recorder.reset();
      const arrival = await abilityCard("ability:infernal-arrival", { source });
      const assets = steps(arrival).map(s => String(s.asset));
      assert.ok(assets.some(x => /falling_rocks/.test(x)), `the Infernal's arrival drops no rock: ${assets}`);
      assert.ok(assets.some(x => /ground_crack/.test(x)), `the Infernal's arrival cracks no ground: ${assets}`);
      assert.ok(assets.some(x => /explosion/.test(x)), `the Infernal's arrival has no fel fire: ${assets}`);
      assert.ok(steps(arrival).some(s => s.kind === "sound"), "the Infernal's arrival plays no sound");
      await settle();
    });
  });
}
