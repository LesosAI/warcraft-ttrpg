/**
 * **EVERY VOIDCALLER SPELL PLAYS A PICTURE AND A SOUND, READ BACK LIVE** (the three-classes plan, VC-C; D-723 to
 * D-730). For each of the 28 spells 07 §14 restricts to the Voidcaller: the sheet's own Cast, with the recorder standing
 * in for the player (D-729, `animation-recorder.mjs`), and the cue read back - it came back keyed to the spell, with an
 * effect step and a sound step, and every asset it carries resolves in the running client's Sequencer database. A
 * failed Casting Test plays nothing (D-756). The rows and their grammar are `module/rules/voidcaller-animations.test.mjs`.
 *
 * Run alone with `QUENCH_BATCH=azeroth-rpg.voidcaller-animations-spells`. It skips in words where Sequencer or JB2A is
 * not active, as the Witch Hunter's batch does.
 */

import { cleanup, made, makeCharacter, quietScrollingText } from "./fixtures.mjs";
import { ANIMATIONS_SETTING, ANIMATION_LOOPS_SETTING, ANIMATION_SOUNDS_SETTING, ROLL_DIALOG_SETTING } from "../settings.mjs";
import { sceneWith, until } from "./quench-chronomancer-common.mjs";
import { bankMana, cast, castOk, creature } from "./quench-necromancer-spells.mjs";
import { RecordingPlayer } from "./animation-recorder.mjs";
import { animationAvailability } from "../animation/availability.mjs";
import { VC_OWN_SPELLS } from "../rules/voidcaller-spells.mjs";
import { lurePick, vcPackSpells } from "./quench-voidcaller-spells.mjs";

const SCOPE = "azeroth-rpg";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const api = () => game.system.azeroth.animations;
const LEVEL_FOR_TIER = Object.freeze({ 1: 1, 2: 5, 3: 11, 4: 16, 5: 16 });

export function voidcallerAnimationsSpellsBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("The Voidcaller's spells each play a picture and a sound, read back live (VC-C)", function () {
    const held = {};
    let spy = null;
    let realSet = null;
    let pack = [];
    let restoreText = null;
    let ready = false;

    before(async function () {
      this.timeout(120000);
      pack = await vcPackSpells();
      if (pack.length !== VC_OWN_SPELLS.length) throw new Error(`the spells pack holds ${pack.length} of the Voidcaller's 28: run packs:parse and rebuild the packs`);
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
      const restore = async (what, fn) => { try { await fn(); } catch (err) { console.warn(`azeroth-rpg | voidcaller-animations-spells teardown (${what}): ${err?.message ?? err}`); } };
      await restore("the player", () => { if (realSet && held.player) realSet(held.player); });
      await restore("the switches", async () => {
        if (held.photosensitive) await game.settings.set("core", "photosensitiveMode", true);
        for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) if (key in held) await game.settings.set(SCOPE, key, held[key]);
      });
      await restore("the roll dialog", () => game.settings.set(SCOPE, ROLL_DIALOG_SETTING, held.dialog));
      await restore("the scenes", async () => { for (const doc of made.filter(d => d instanceof Scene && game.scenes.has(d.id))) await doc.delete(); });
      await cleanup();
      await restoreText?.();
    });

    /** A scene with a Voidcaller and a Bandit, the animation libraries judged, the spell cast; the cues heard. */
    async function castAndHear(spell, { face = 19 } = {}) {
      const vc = await makeCharacter({ name: `ZZ VCA ${spell.name}`, classes: [["Voidcaller", LEVEL_FOR_TIER[spell.system.tier] ?? 16]], race: "Human", spells: [spell.name], abilities: { cha: 18, con: 14 } });
      await until(() => vc.poolSnapshot().some(p => p.kind === "power" && p.max > 0), "the Voidcaller's Mana");
      await bankMana(vc);
      const foe = await creature("Bandit", `VCA ${spell.name} Foe`, { hp: 60 });
      // A spell that takes only allies or willing creatures (Hollow Calm, Between the Walls) is aimed at an ally.
      const willing = /\b(?:willing|allies|ally)\b/i.test(spell.system.target ?? "");
      // And one that reaches only a creature touched (Between the Walls) stands it in the next square.
      const touch = /\btouch\b/i.test(spell.system.target ?? "") || /^Touch$/i.test(spell.system.range ?? "");
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: foe, x: touch ? 1100 : 1300, y: 1000, side: willing ? "friendly" : "hostile" }]);
      const start = Date.now();
      while (Date.now() - start < 8000) {
        const state = animationAvailability();
        if (state.ok || !["unsettled", "noCanvas"].includes(state.reason)) break;
        await sleep(100);
      }
      const availability = animationAvailability();
      ready = availability.ok === true;
      const mark = { cues: spy.cues.length, skips: spy.skips.length };
      // Lure of the Deep asks for its point on the board before anything is paid (VC-C2): the real pick is pressed, as the
      // spells batch presses it, on the foe's row beyond it (FIX-2's live item).
      const steps = spell.system.identifier === "lure-of-the-deep" ? [lurePick(foe, 1950)] : [];
      const card = face === 19 ? await castOk(vc, spell.name, { targets: [foe], steps }) : await cast(vc, spell.name, { targets: [foe], face, steps });
      await sleep(1500);
      return { card, availability, cues: spy.cues.slice(mark.cues), skips: spy.skips.slice(mark.skips) };
    }

    for (const id of VC_OWN_SPELLS) {
      it(`${id}: the cast's cue comes back with an effect step and a sound step, every asset a leaf the client holds`, async function () {
        this.timeout(120000);
        const spell = pack.find(s => s.system.identifier === id);
        const heard = await castAndHear(spell);
        if (!heard.availability.ok) this.skip(`the animation libraries are not active here (${heard.availability.reason}): nothing can be read back`);
        const mine = heard.cues.filter(c => c.record?.identifier === id);
        assert.ok(mine.length > 0, `${spell.name}: a cue keyed to the spell (skips: ${heard.skips.map(s => s.skip).join(", ") || "none"})`);
        const steps = mine.flatMap(c => c.steps);
        assert.ok(steps.some(s => s.kind === "effect"), `${spell.name}: an effect step`);
        assert.ok(steps.some(s => s.kind === "sound"), `${spell.name}: a sound step`);
        if (globalThis.Sequencer?.Database?.entryExists) {
          for (const s of steps) assert.ok(Sequencer.Database.entryExists(s.asset), `${spell.name}: ${s.asset} is in the running database`);
        }
      });
    }

    it("a failed Casting Test plays nothing (D-756)", async function () {
      this.timeout(120000);
      const spell = pack.find(s => s.system.identifier === "unsound-word");
      const heard = await castAndHear(spell, { face: 1 });
      if (!heard.availability.ok) this.skip(`the animation libraries are not active here (${heard.availability.reason})`);
      assert.equal(heard.card?.flags?.[SCOPE]?.success, false, "the Casting Test failed");
      const mine = heard.cues.filter(c => c.record?.identifier === "unsound-word");
      assert.equal(mine.flatMap(c => c.steps).length, 0, "no picture and no sound");
    });

    it("was run where the libraries are active, or said so", function () {
      if (!ready) this.skip("Sequencer, JB2A or PSFX is not active in this world: the read-back is the Vitest's alone");
      assert.ok(ready);
    });
  });
}
