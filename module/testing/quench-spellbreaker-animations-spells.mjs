/**
 * **EVERY SPELLBREAKER SPELL PLAYS A PICTURE AND A SOUND, READ BACK LIVE** (the three-classes plan, slice SB-C; D-723
 * to D-730). For each of the eight spells 07 restricts to the Spellbreaker: the sheet's own Cast, with the recorder
 * standing in for the player (D-729, `animation-recorder.mjs`), and the cue read back - it came back keyed to the
 * spell, with an effect step and a sound step, and every asset it carries resolves in the running client's Sequencer
 * database. A failed Casting Test plays nothing (D-756). The rows and their grammar are
 * `module/rules/spellbreaker-animations.test.mjs`.
 *
 * Run alone with `QUENCH_BATCH=azeroth-rpg.spellbreaker-animations-spells`. It skips in words where Sequencer or JB2A
 * is not active, as the Voidcaller's batch does.
 */

import { cleanup, made, quietScrollingText } from "./fixtures.mjs";
import { ANIMATIONS_SETTING, ANIMATION_LOOPS_SETTING, ANIMATION_SOUNDS_SETTING, ROLL_DIALOG_SETTING } from "../settings.mjs";
import { sceneWith } from "./quench-chronomancer-common.mjs";
import { RecordingPlayer } from "./animation-recorder.mjs";
import { animationAvailability } from "../animation/availability.mjs";
import { SB_OWN_SPELLS } from "../rules/spellbreaker-spells.mjs";
import { SB_LEVEL_FOR_TIER, breaker, castSb, frostMage, sbPackSpells } from "./quench-spellbreaker-spells.mjs";

const SCOPE = "azeroth-rpg";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const api = () => game.system.azeroth.animations;

export function spellbreakerAnimationsSpellsBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("The Spellbreaker's spells each play a picture and a sound, read back live (slice SB-C)", function () {
    const held = {};
    let spy = null;
    let realSet = null;
    let pack = [];
    let restoreText = null;
    let ready = false;
    let seam = null;

    before(async function () {
      this.timeout(120000);
      pack = await sbPackSpells();
      if (pack.length !== SB_OWN_SPELLS.length) throw new Error(`the spells pack holds ${pack.length} of the Spellbreaker's 8: run packs:parse and rebuild the packs`);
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

    after(async function () {
      this.timeout(180000);
      const restore = async (what, fn) => { try { await fn(); } catch (err) { console.warn(`azeroth-rpg | spellbreaker-animations-spells teardown (${what}): ${err?.message ?? err}`); } };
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

    /** A scene with a Spellbreaker and a hostile Mage beside it, the libraries judged, the spell cast; the cues heard. */
    async function castAndHear(spell, { face = 19 } = {}) {
      const sb = await breaker(`ZZ SBA ${spell.name}`, { level: SB_LEVEL_FOR_TIER[spell.system.tier] ?? 16, spells: [spell.name] });
      const mage = await frostMage(`ZZ SBA ${spell.name} Mage`);
      await sceneWith([{ actor: sb, x: 1000, y: 1000 }, { actor: mage, x: 1100, y: 1000, side: "hostile" }]);
      const start = Date.now();
      while (Date.now() - start < 8000) {
        const state = animationAvailability();
        if (state.ok || !["unsettled", "noCanvas"].includes(state.reason)) break;
        await sleep(100);
      }
      const availability = animationAvailability();
      ready = availability.ok === true;
      const mark = { cues: spy.cues.length, skips: spy.skips.length };
      const card = await castSb(sb, spell, { foe: mage, mage, face });
      await sleep(1500);
      return { card, availability, cues: spy.cues.slice(mark.cues), skips: spy.skips.slice(mark.skips) };
    }

    for (const id of SB_OWN_SPELLS) {
      it(`${id}: the cast's cue comes back with an effect step and a sound step, every asset a leaf the client holds`, async function () {
        this.timeout(150000);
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
      const spell = pack.find(s => s.system.identifier === "mana-fetter");
      const heard = await castAndHear(spell, { face: 1 });
      if (!heard.availability.ok) this.skip(`the animation libraries are not active here (${heard.availability.reason})`);
      assert.equal(heard.card?.flags?.[SCOPE]?.success, false, "the Casting Test failed");
      const mine = heard.cues.filter(c => c.record?.identifier === "mana-fetter");
      assert.equal(mine.flatMap(c => c.steps).length, 0, "no picture and no sound");
    });

    it("was run where the libraries are active, or said so", function () {
      if (!ready) this.skip("Sequencer, JB2A or PSFX is not active in this world: the read-back is the Vitest's alone");
      assert.ok(ready);
    });
  });
}
