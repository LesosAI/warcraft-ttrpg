/**
 * A corrupted player character speaks (D-2541).
 *
 * `rules/corruption-voices.test.mjs` holds the law and `tools/parse-book/corruption-voices.test.mjs` the
 * tables. What neither can see is the real thing: the pack read in a world, `RollTable#roll`, an IC
 * message from the token with core's bubble asked for, the pause, the settings, and the actor's own
 * `shortRest` and `longRest` reaching the door.
 *
 * The suite holds both settings OFF (the smoke spec's pre-run sweep); this batch turns them on for
 * itself and puts them back. **It never activates a scene of its own**: a test world left with no
 * active scene fails every later batch that builds one (CLAUDE.md §14). The clock's cases pass their
 * own scene to `voiceTick`, and the rest's cases put a token on the scene already active.
 */

import { cleanup, give, makeCharacter, tokenData } from "./fixtures.mjs";
import { voiceClockState, voiceTable, voiceTick } from "../effects/corruption-voices.mjs";
import { CORRUPTION_VOICES_REST_SETTING, CORRUPTION_VOICES_SETTING } from "../settings.mjs";

const NS = "azeroth-rpg";

const until = async (fn, what, ms = 10000) => {
  const t0 = Date.now();
  let value = await fn();
  while (!value) {
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`);
    await new Promise(r => setTimeout(r, 40));
    value = await fn();
  }
  return value;
};

/** Every voice message this actor has said since `since` (a message count). */
const voicesOf = (actor, since) => game.messages.contents.slice(since)
  .filter(m => m.flags?.[NS]?.kind === "corruptionVoice" && m.speaker?.actor === actor.id);

export function corruptionVoicesBatch(context) {
  const { describe, it, assert, before, after, beforeEach } = context;

  describe("A corrupted character speaks from its track's table (D-2541)", function () {
    const held = {};
    const extra = [];
    const bubbles = [];
    let hook = null;
    let player = null;
    let scene = null;

    const corrupted = async (name, corruption) => {
      const actor = await makeCharacter({ name, classes: [["Warrior", 3]], abilities: { con: 12 } });
      await actor.update({
        "system.corruption": { fel: 0, void: 0, undeath: 0, ...corruption },
        [`ownership.${player.id}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER
      });
      return actor;
    };
    const placeOn = async (where, actor, data = {}) => {
      const [token] = await where.createEmbeddedDocuments("Token", [await tokenData(actor, { x: 200, y: 200, ...data })]);
      extra.push(token);
      return token;
    };

    before(async function () {
      this.timeout(60000);
      held.paused = game.paused;
      held.frequency = game.settings.get(NS, CORRUPTION_VOICES_SETTING);
      held.rest = game.settings.get(NS, CORRUPTION_VOICES_REST_SETTING);
      await game.settings.set(NS, CORRUPTION_VOICES_SETTING, "frequent");
      await game.settings.set(NS, CORRUPTION_VOICES_REST_SETTING, true);
      player = game.users.find(u => !u.isGM) ?? null;
      if (!player) {
        player = await User.create({ name: "ZZ Voices Player", role: CONST.USER_ROLES.PLAYER });
        extra.push(player);
      }
      scene = await Scene.create({ name: "ZZ Voices", width: 2000, height: 1400, grid: { size: 100, distance: 5, units: "ft" } });
      extra.push(scene);
      hook = Hooks.on("createChatMessage", (message, options) => {
        if (message.flags?.[NS]?.kind === "corruptionVoice") bubbles.push({ id: message.id, chatBubble: options?.chatBubble === true });
      });
    });

    beforeEach(function () {
      voiceClockState({ reset: true });
      game.togglePause(false);
    });

    after(async function () {
      this.timeout(120000);
      if (hook !== null) Hooks.off("createChatMessage", hook);
      // The rests above start writes that are not awaited (the Fatigue sync, the rest's own hooks). One
      // run in two met *The Actor ... does not exist in actors* from a delete landing after cleanup;
      // the cause was not found, and this lets those writes settle first.
      await new Promise(r => setTimeout(r, 2000));
      game.togglePause(held.paused);
      await game.settings.set(NS, CORRUPTION_VOICES_SETTING, held.frequency);
      await game.settings.set(NS, CORRUPTION_VOICES_REST_SETTING, held.rest);
      for (const doc of extra.reverse()) {
        try { if (doc && !doc.parent?.deleted) await doc.delete(); } catch { /* gone with its scene */ }
      }
      await cleanup();
    });

    it("the pack holds a Fel-marked table of 100 lines", async function () {
      const table = await voiceTable("fel", 10);
      assert.ok(table, "no table flagged fel 10 in the corruption-voices pack");
      assert.equal(table.formula, "1d100");
      assert.equal(table.results.size, 100);
    });

    it("a tick says one IC line from the token, with a bubble, from the Fel-marked table", async function () {
      this.timeout(60000);
      const actor = await corrupted("ZZ Voice Fel", { fel: 10 });
      const token = await placeOn(scene, actor);
      const count = game.messages.size;
      const outcome = await voiceTick({ force: true, scene, random: () => 0 });
      assert.ok(outcome.said, `nothing was said: ${outcome.skip}`);
      const message = outcome.said;
      assert.equal(message.style, CONST.CHAT_MESSAGE_STYLES.IC, "the line is not in character");
      assert.equal(message.speaker.token, token.id, "the line was not said from the token");
      assert.equal(message.speaker.actor, actor.id);
      assert.deepEqual([message.flags[NS].track, message.flags[NS].threshold], ["fel", 10]);
      const table = await voiceTable("fel", 10);
      const lines = table.results.contents.map(r => r.description);
      assert.include(lines, message.content, "the line is not one of the Fel-marked table's");
      await until(() => bubbles.some(b => b.id === message.id), "the create hook to see the line");
      assert.isTrue(bubbles.find(b => b.id === message.id).chatBubble, "the line asked for no bubble");
      assert.equal(voicesOf(actor, count).length, 1, "more than one line was said");
      // The party-wide quiet: an immediate second tick says nothing.
      const again = await voiceTick({ force: true, scene, random: () => 0 });
      assert.equal(again.skip, "quiet");
    });

    it("says nothing while the game is paused, or with the setting off", async function () {
      this.timeout(60000);
      const actor = await corrupted("ZZ Voice Paused", { void: 15 });
      await placeOn(scene, actor);
      game.togglePause(true);
      assert.equal((await voiceTick({ force: true, scene })).skip, "paused");
      game.togglePause(false);
      await game.settings.set(NS, CORRUPTION_VOICES_SETTING, "off");
      try {
        assert.equal((await voiceTick({ force: true, scene })).skip, "off");
      } finally {
        await game.settings.set(NS, CORRUPTION_VOICES_SETTING, "frequent");
      }
    });

    it("says nothing for a character at 4 on every track, or a hidden token", async function () {
      this.timeout(60000);
      const quiet = await corrupted("ZZ Voice Clean", { fel: 4, void: 4, undeath: 4 });
      const hidden = await corrupted("ZZ Voice Hidden", { undeath: 10 });
      const own = await Scene.create({ name: "ZZ Voices Quiet", width: 1400, height: 1000, grid: { size: 100, distance: 5, units: "ft" } });
      extra.push(own);
      await placeOn(own, quiet);
      await placeOn(own, hidden, { x: 400, hidden: true });
      assert.equal((await voiceTick({ force: true, scene: own })).skip, "nobody");
    });

    it("a Short Rest is followed by one line, even while paused", async function () {
      this.timeout(90000);
      const active = game.scenes.active;
      assert.ok(active, "the test world has no active scene (the smoke spec's sweep activates one)");
      const actor = await corrupted("ZZ Voice Rest", { fel: 10 });
      const token = await placeOn(active, actor, { x: 100, y: 100 });
      const bread = await give(actor, "Bread and cheese");
      const count = game.messages.size;
      game.togglePause(true);
      assert.isOk(await actor.shortRest({ food: bread }), "the Short Rest was refused");
      const said = await until(() => voicesOf(actor, count)[0], "the line after the rest");
      assert.equal(said.speaker.token, token.id, "the rest's line was not said from the token");
      assert.equal(said.flags[NS].track, "fel");
      const restCard = game.messages.contents.slice(count).findIndex(m => m.flags?.[NS]?.kind === "rest");
      const voice = game.messages.contents.slice(count).findIndex(m => m.id === said.id);
      assert.isBelow(restCard, voice, "the line came before the rest card");
    });

    it("no line after a Long Rest at 4 on every track, a refused rest, or with the rest setting off", async function () {
      this.timeout(120000);
      const clean = await corrupted("ZZ Voice Clean Rest", { fel: 4, void: 4, undeath: 4 });
      let count = game.messages.size;
      assert.isOk(await clean.longRest(), "the Long Rest was refused");
      await new Promise(r => setTimeout(r, 1500));
      assert.equal(voicesOf(clean, count).length, 0, "a character crossed on no track spoke");

      const hungry = await corrupted("ZZ Voice Hungry", { void: 10 });
      count = game.messages.size;
      await hungry.shortRest({});
      await new Promise(r => setTimeout(r, 1500));
      assert.equal(voicesOf(hungry, count).length, 0, "a refused rest was followed by a line");

      await game.settings.set(NS, CORRUPTION_VOICES_REST_SETTING, false);
      try {
        const off = await corrupted("ZZ Voice Off", { undeath: 15 });
        const bread = await give(off, "Bread and cheese");
        count = game.messages.size;
        assert.isOk(await off.shortRest({ food: bread }), "the Short Rest was refused");
        await new Promise(r => setTimeout(r, 1500));
        assert.equal(voicesOf(off, count).length, 0, "a rest spoke with the rest setting off");
      } finally {
        await game.settings.set(NS, CORRUPTION_VOICES_REST_SETTING, true);
      }
    });
  });
}
