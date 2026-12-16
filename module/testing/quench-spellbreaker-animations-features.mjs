/**
 * **EVERY SPELLBREAKER FEATURE PLAYS A PICTURE AND A SOUND, READ BACK LIVE** (the three-classes plan, slice SB-D; D-723
 * to D-730). The real doors a player presses - the Arcane Siphon row, the Longsword's Attack with Feedback Strike and
 * Spellstrike, the sheet's Use for Spell Immunity, Control Magic, Transference, Interrupting Strike and Feedback Surge,
 * and Control Magic's Resist row - with the recorder standing in for Sequencer (D-729, `animation-recorder.mjs`), and
 * every cue read back: keyed to the feature, an effect step AND a sound step, every asset a leaf the running client's
 * Sequencer database holds. Spell Immunity's shell and Control Magic's chains stand as loops and end with their effect;
 * a Spellcharge point gained, spent and lost plays on the write that moved it. A failed Use plays nothing (D-756), and
 * with the animations switched off the doors still write their record and the roll still rolls.
 *
 * The rows and their grammar are `module/rules/spellbreaker-feature-animations.test.mjs`. Needs the Spellbreaker in the
 * classes pack. Run alone with `QUENCH_BATCH=azeroth-rpg.spellbreaker-animations-features`; it skips in words where
 * Sequencer or JB2A is not active.
 */

import { cleanup, made, makeCharacter, makeNpc, openSheet, pinDie, quietScrollingText, settle, tokenData, tokenDrawn } from "./fixtures.mjs";
import { castFromSheet, pressCard, pressUse, sceneWith, tokenOf, until } from "./quench-chronomancer-common.mjs";
import { ANIMATIONS_SETTING, ANIMATION_LOOPS_SETTING, ANIMATION_SOUNDS_SETTING, ROLL_DIALOG_SETTING } from "../settings.mjs";
import { RecordingPlayer } from "./animation-recorder.mjs";
import { animationAvailability } from "../animation/availability.mjs";
import {
  ARCANE_SIPHON_KEY, CONTROL_MAGIC_KEY, FEEDBACK_STRIKE_KEY, SB_CONTROL_STATE, SPELLCHARGE_LOST_KEY, SPELLCHARGE_SPEND_KEY,
  SPELL_IMMUNITY_KEY, spellchargeGainKey, spellstrikeKey
} from "../rules/spellbreaker-feature-animations.mjs";

const SCOPE = "azeroth-rpg";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const api = () => game.system.azeroth.animations;
const chargeOf = actor => actor.poolSnapshot().find(p => p.kind === "momentum" && p.name === "spellcharge") ?? null;
const manaOf = actor => actor.poolSnapshot().find(p => p.kind === "power" && p.name === "mana") ?? null;
const frost = actor => chargeOf(actor)?.schools?.frost ?? 0;

/** A Human Spellbreaker at a level, a Longsword ready, its Mana full. */
async function breaker(name, level) {
  const sb = await makeCharacter({ name, classes: [["Spellbreaker", level]], race: "Human", weapons: ["Longsword"], abilities: { str: 14, dex: 12, con: 12, int: 16 } });
  await until(() => chargeOf(sb) && manaOf(sb), `${name}'s pools`);
  const sword = await until(() => sb.items.find(i => i.type === "weapon" && i.name === "Longsword"), "the Longsword");
  await sword.update({ "system.equipped": true });
  const mana = manaOf(sb);
  await sb.updatePool({ itemId: mana.itemId, kind: "power", value: mana.max });
  await until(() => manaOf(sb).value === mana.max, "a full Mana pool");
  return sb;
}

/** A Mage who casts Frostbolt, its Mana full. */
async function frostMage(name) {
  const mage = await makeCharacter({ name, classes: [["Mage", 5]], race: "Human", spells: ["Frostbolt"], abilities: { int: 16, con: 12 } });
  await until(() => manaOf(mage) && mage.items.some(i => i.type === "spell" && i.name === "Frostbolt"), "the Mage's Frostbolt");
  const mana = manaOf(mage);
  await mage.updatePool({ itemId: mana.itemId, kind: "power", value: mana.max });
  return mage;
}

/** Spellcharge by a GM's hand, through the named `hand` door. */
async function charge(actor, school, n) {
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const done = await adjustPool(actor, { kind: "momentum", name: "spellcharge" }, n, { school, options: { spellchargeGain: "hand" } });
  if (!done.ok) throw new Error(`no Spellcharge by hand: ${done.reason}`);
}

/** The Arcane Siphon row posted for this Spellbreaker after a spell card. */
const siphonOffer = (sb, spellCard) => until(() => game.messages.contents.find(m => m.flags?.[SCOPE]?.siphon?.by === sb.uuid && m.flags[SCOPE].siphon.spellMessageId === spellCard.id), "Arcane Siphon's row", 20000);

/** The Siphon's result card, the next one posted for this Spellbreaker. */
const siphonResult = sb => new Promise(res => {
  const id = Hooks.on("createChatMessage", m => { if (m.flags?.[SCOPE]?.siphoned?.by === sb.uuid) { Hooks.off("createChatMessage", id); made.push(m); res(m); } });
});

export function spellbreakerAnimationsFeaturesBatch(context) {
  const { describe, it, assert, before, after, afterEach } = context;

  describe("The Spellbreaker's features each play a picture and a sound, read back live (slice SB-D)", function () {
    const held = {};
    let spy = null;
    let realSet = null;
    let restoreText = null;
    let ready = false;
    let seam = null;

    before(async function () {
      this.timeout(120000);
      const index = await game.packs.get("azeroth-rpg.classes").getIndex();
      if (!index.some(e => e.name === "Spellbreaker")) throw new Error("the classes pack holds no Spellbreaker: run packs:parse and rebuild the packs");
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
      seam = await import("../effects/spellbreaker-features.mjs");
      seam.setSpellbreakerPick(() => "none");
    });

    afterEach(function () {
      seam?.setSpellbreakerPick(() => "none");
    });

    after(async function () {
      this.timeout(180000);
      const restore = async (what, fn) => { try { await fn(); } catch (err) { console.warn(`azeroth-rpg | spellbreaker-animations-features teardown (${what}): ${err?.message ?? err}`); } };
      await restore("the seam", () => seam?.setSpellbreakerPick(null));
      await restore("the player", () => { if (realSet && held.player) realSet(held.player); });
      await restore("the switches", async () => {
        if (held.photosensitive) await game.settings.set("core", "photosensitiveMode", true);
        for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) if (key in held) await game.settings.set(SCOPE, key, held[key]);
      });
      await restore("the roll dialog", () => game.settings.set(SCOPE, ROLL_DIALOG_SETTING, held.dialog));
      await restore("the windows", async () => {
        for (const app of [...foundry.applications.instances.values()]) if (String(app.id ?? "").startsWith("azeroth-choose-")) await app.close().catch(() => {});
      });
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

    it("Arcane Siphon: the row pressed plays the strands drawn out of the caster, and the Frost point gained plays in Frost", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SBF Siphon", 5);
      const mage = await frostMage("ZZ SBF Siphon Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }]);
      const availability = await settleLibraries();
      if (!availability.ok) this.skip(`the animation libraries are not active here (${availability.reason})`);
      const card = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      const offer = await siphonOffer(sb, card);
      const mark = spy.cues.length;
      const posted = siphonResult(sb);
      const { release } = await pressCard(offer, 'button[data-sb-press="siphon"]', { face: 20 });
      const result = await posted;
      await release();
      assert.isTrue(result.flags[SCOPE].siphoned.passed, "the Siphon succeeded");
      assert.equal(result.flags[SCOPE].siphoned.caster, mage.uuid, "the card records the caster it drew on (D-724)");
      const siphon = await heard(mark, ARCANE_SIPHON_KEY, "use");
      pictureAndSound(siphon, "Arcane Siphon");
      assert.ok(siphon.some(c => (c.record.targets ?? []).some(t => t.tokenId === tokenOf(mage).id)), "the strands come from the caster's token");
      pictureAndSound(await heard(mark, spellchargeGainKey("frost"), "use"), "the Frost point gained");
    });

    it("Reroute the Weave: a siphoned spell turned back plays the pull and the throw, never the plain Siphon, and the 2 points spent play their cue", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SBF Reroute", 14);
      const mage = await frostMage("ZZ SBF Reroute Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }]);
      const availability = await settleLibraries();
      if (!availability.ok) this.skip(`the animation libraries are not active here (${availability.reason})`);
      await charge(sb, "frost", 2);
      await until(() => frost(sb) === 2, "2 Frost Spellcharge");
      seam.setSpellbreakerPick(kind => (kind === "reroute" ? "yes" : "none"));
      const card = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      const offer = await siphonOffer(sb, card);
      const mark = spy.cues.length;
      const posted = siphonResult(sb);
      const { release } = await pressCard(offer, 'button[data-sb-press="siphon"]', { face: 20 });
      const result = await posted;
      await release();
      assert.isTrue(result.flags[SCOPE].siphoned.passed, "the Siphon succeeded");
      assert.isTrue(result.flags[SCOPE].siphoned.reroute, "the card records the reroute (D-724)");
      const reroute = await heard(mark, "reroute-the-weave", "use");
      pictureAndSound(reroute, "Reroute the Weave");
      assert.ok(reroute.some(c => (c.record.targets ?? []).some(t => t.tokenId === tokenOf(mage).id)), "the throw breaks on the caster's token");
      assert.notOk(spy.cues.slice(mark).some(c => c.record?.identifier === ARCANE_SIPHON_KEY), "a rerouted Siphon plays the reroute in its place");
      pictureAndSound(await heard(mark, SPELLCHARGE_SPEND_KEY, "use"), "the 2 points spent on the reroute");
    });

    it("Feedback Strike and Spellstrike: the hit plays the burn and the Frost blow, and the point spent plays its own cue", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SBF Strike", 5);
      const mage = await frostMage("ZZ SBF Strike Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 900, y: 1000, side: "hostile" }]);
      const availability = await settleLibraries();
      if (!availability.ok) this.skip(`the animation libraries are not active here (${availability.reason})`);
      await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      await until(() => mage.getFlag(SCOPE, "lastCast")?.school === "frost", "the cast recorded on the Mage");
      seam.setSpellbreakerPick((kind, options) => (kind === "spellstrike" ? (options.find(o => o.key === "frost:1")?.key ?? "none") : "none"));
      const sword = sb.items.find(i => i.type === "weapon" && i.name === "Longsword");
      canvas.tokens.setTargets([tokenOf(mage).id]);
      const sheet = await openSheet(sb);
      const control = sheet.element.querySelector(`section[data-tab="combat"] [data-item-id="${sword.id}"] [data-action="rollAttack"]`)
        ?? sheet.element.querySelector(`[data-item-id="${sword.id}"] [data-action="rollAttack"]`);
      assert.ok(control, "the Combat tab draws the Longsword's Attack");
      const setting = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
      const unpin = pinDie(20);
      const mark = spy.cues.length;
      const posted = new Promise(res => { const id = Hooks.on("createChatMessage", m => { if (m.flags?.[SCOPE]?.kind === "attack" && m.speaker?.actor === sb.id) { Hooks.off("createChatMessage", id); made.push(m); res(m); } }); });
      let attack;
      try {
        control.click();
        attack = await posted;
      } finally {
        unpin();
        canvas.tokens.setTargets([]);
        await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, setting);
        await sheet.close();
      }
      assert.includeMembers(attack.flags[SCOPE].firedBy ?? [], [FEEDBACK_STRIKE_KEY, spellstrikeKey("frost")], "the card files the fired rows (D-724)");
      pictureAndSound(await heard(mark, FEEDBACK_STRIKE_KEY, "hit"), "Feedback Strike");
      pictureAndSound(await heard(mark, spellstrikeKey("frost"), "hit"), "Spellstrike in Frost");
      await until(() => frost(sb) === 0, "the Frost point gained and spent");
      pictureAndSound(await heard(mark, SPELLCHARGE_SPEND_KEY, "use"), "the point spent");
    });

    it("Spell Immunity: the Use plays its ward, the shell stands while the carrier does, and the points above the cap lost play as it ends", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SBF Immune", 20);
      await sceneWith([{ actor: sb, x: 800, y: 1000 }]);
      const availability = await settleLibraries();
      if (!availability.ok) this.skip(`the animation libraries are not active here (${availability.reason})`);
      const mark = spy.cues.length;
      const loopMark = spy.loops.length;
      const { card } = await pressUse(sb, "Spell Immunity");
      assert.ok(await card, "the Use posted its card");
      const carrier = await until(() => sb.effects.find(e => e.flags?.[SCOPE]?.spellImmunity), "the carrier");
      assert.equal(carrier.flags[SCOPE].spellImmunity.source, "Spell Immunity", "the carrier names its feature");
      pictureAndSound(await heard(mark, SPELL_IMMUNITY_KEY, "use"), "Spell Immunity's Use");
      const loop = await until(() => spy.loops.slice(loopMark).find(l => l.loop?.identifier === SPELL_IMMUNITY_KEY), "the shell's loop standing");
      assert.ok((loop.loop.layers ?? []).length > 0, "the shell has a layer");
      await charge(sb, "fire", 8);
      await until(() => chargeOf(sb).value === 8, "8 Spellcharge under the cap of 10");
      const lostMark = spy.cues.length;
      await sb.deleteEmbeddedDocuments("ActiveEffect", [carrier.id]);
      await until(() => spy.ended.includes(loop.key), "the shell's loop ended with the carrier (D-729)");
      await until(() => chargeOf(sb).value === 5, "the points above 5 lost as it ends");
      const lost = await heard(lostMark, SPELLCHARGE_LOST_KEY, "use");
      pictureAndSound(lost, "the points lost");
      // The trim is WRITTEN as it ends (slice SB-D), not left to the next write: a Spell Immunity laid again before any
      // other write would raise the cap back to 10 over the stored count, and the points would return.
      const pool = chargeOf(sb);
      const stored = Number(sb.system.classes.find(c => c.itemId === pool.itemId)?.momentum?.value);
      assert.equal(stored, 5, "the stored count is 5, not 8");
    });

    it("Control Magic: the Use throws the chains, and on the failed Test the chains close and stand on the creature", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SBF Control", 9);
      const owner = await frostMage("ZZ SBF Control Owner");
      const scene = await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: owner, x: 1800, y: 1000, side: "hostile" }]);
      const base = await makeNpc("Raptor");
      await base.update({ [`flags.${SCOPE}.summonedFrom`]: owner.uuid, "system.tier": 2 });
      const [doc] = await scene.createEmbeddedDocuments("Token", [await tokenData(base, { x: 1100, y: 1000, actorLink: false, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE })]);
      await until(() => tokenDrawn(doc.object), "the Raptor's token");
      const availability = await settleLibraries();
      if (!availability.ok) this.skip(`the animation libraries are not active here (${availability.reason})`);
      const mark = spy.cues.length;
      const loopMark = spy.loops.length;
      const { card } = await pressUse(sb, "Control Magic", [doc.object], 15);
      const used = await card;
      assert.ok(used, "the Use posted its card");
      pictureAndSound(await heard(mark, CONTROL_MAGIC_KEY, "use"), "Control Magic's Use");
      const { release } = await pressCard(used, 'button[data-action="resistTest"]', { face: 1 });
      try {
        await until(() => doc.actor.statuses.has("charmed"), "the Raptor Charmed");
      } finally { await release(); }
      const charmed = await until(() => doc.actor.effects.find(e => e.statuses?.has("charmed") && e.flags?.[SCOPE]?.[SB_CONTROL_STATE]), "the Charmed carrying Control Magic's mark");
      assert.equal(charmed.flags[SCOPE][SB_CONTROL_STATE].source, "Control Magic", "the mark names the feature");
      const closed = await heard(mark, CONTROL_MAGIC_KEY, "effect");
      pictureAndSound(closed, "the chains closing");
      const loop = await until(() => spy.loops.slice(loopMark).find(l => l.loop?.identifier === CONTROL_MAGIC_KEY), "the chains' loop standing");
      await doc.actor.deleteEmbeddedDocuments("ActiveEffect", [charmed.id]);
      await until(() => spy.ended.includes(loop.key), "the chains' loop ended with the Charmed (D-729)");
    });

    it("Transference: the Use plays its thread; a failed Casting Test plays nothing (D-756)", async function () {
      this.timeout(240000);
      const sb = await breaker("ZZ SBF Transfer", 3);
      const mage = await frostMage("ZZ SBF Transfer Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }]);
      const availability = await settleLibraries();
      if (!availability.ok) this.skip(`the animation libraries are not active here (${availability.reason})`);
      const lay = name => mage.createEmbeddedDocuments("ActiveEffect", [{
        name, img: "icons/svg/aura.svg",
        system: { changes: [{ key: "system.abilities.int.value", type: "add", value: "1", phase: "initial" }] },
        flags: { [SCOPE]: { spell: name, castSchool: "frost" } }
      }]);
      await lay("ZZ SBF Intellect");
      seam.setSpellbreakerPick((kind, options) => (kind === "transference" ? options[0]?.key : "none"));
      // A failed Test first: the card says success false and nothing plays.
      const failMark = spy.cues.length;
      const failed = await (await pressUse(sb, "Transference", [tokenOf(mage)], 1)).card;
      assert.ok(failed, "the failed Use posted its card");
      assert.equal(failed.flags[SCOPE].success, false, "the card records the Use as not landed");
      await sleep(1500);
      assert.equal(spy.cues.slice(failMark).filter(c => c.record?.identifier === "transference").flatMap(c => c.steps).length, 0, "no picture and no sound");
      // Then one that lands.
      const mark = spy.cues.length;
      const used = await (await pressUse(sb, "Transference", [tokenOf(mage)], 20)).card;
      assert.ok(used, "the Use posted its card");
      await until(() => sb.effects.some(e => e.name === "ZZ SBF Intellect"), "the effect on the Spellbreaker");
      pictureAndSound(await heard(mark, "transference", "use"), "Transference");
    });

    it("Interrupting Strike: the Use's hit plays its crackle on the caster", async function () {
      this.timeout(240000);
      const sb = await breaker("ZZ SBF Interrupt", 11);
      const mage = await frostMage("ZZ SBF Interrupt Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 900, y: 1000, side: "hostile" }]);
      const availability = await settleLibraries();
      if (!availability.ok) this.skip(`the animation libraries are not active here (${availability.reason})`);
      await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      const mark = spy.cues.length;
      const used = await (await pressUse(sb, "Interrupting Strike", [tokenOf(mage)], 20)).card;
      assert.ok(used, "the Use posted its card");
      await until(() => mage.getFlag(SCOPE, "interruptingStrike"), "the mark on the Mage");
      pictureAndSound(await heard(mark, "interrupting-strike", "use"), "Interrupting Strike");
    });

    it("Feedback Surge: the Use plays the ring and the crackle on the creatures it reaches", async function () {
      this.timeout(240000);
      const sb = await breaker("ZZ SBF Surge", 17);
      const mage = await frostMage("ZZ SBF Surge Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1100, y: 1000, side: "hostile" }]);
      const availability = await settleLibraries();
      if (!availability.ok) this.skip(`the animation libraries are not active here (${availability.reason})`);
      const mark = spy.cues.length;
      const used = await (await pressUse(sb, "Feedback Surge")).card;
      assert.ok(used, "the Use posted its card");
      pictureAndSound(await heard(mark, "feedback-surge", "use"), "Feedback Surge");
    });

    it("with the animations switched off the Siphon still writes its record and its roll still rolls, and nothing plays", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SBF Off", 5);
      const mage = await frostMage("ZZ SBF Off Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }]);
      await settleLibraries();
      await game.settings.set(SCOPE, ANIMATIONS_SETTING, false);
      try {
        assert.isFalse(animationAvailability().ok, "the gate is shut");
        const card = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
        const offer = await siphonOffer(sb, card);
        const mark = { cues: spy.cues.length, skips: spy.skips.length };
        const posted = siphonResult(sb);
        const { release } = await pressCard(offer, 'button[data-sb-press="siphon"]', { face: 20 });
        const result = await posted;
        await release();
        assert.ok(result.rolls?.length > 0, "the Siphon's Casting Test rolled");
        assert.isTrue(result.flags[SCOPE].siphoned.passed, "and succeeded");
        assert.equal(result.flags[SCOPE].siphoned.caster, mage.uuid, "the record is written");
        await until(() => frost(sb) === 1, "the Spellcharge gained");
        await settle();
        await sleep(1000);
        assert.equal(spy.cues.slice(mark.cues).filter(c => c.record?.identifier === ARCANE_SIPHON_KEY).length, 0, "nothing played");
        const skip = spy.skips.slice(mark.skips).find(s => s.record?.identifier === ARCANE_SIPHON_KEY);
        assert.ok(skip, "the director was handed the Siphon's record");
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
