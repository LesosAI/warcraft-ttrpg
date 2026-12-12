/**
 * A rest takes its time, and the GM may move the clock by hand (05 SS16; D-2241).
 *
 * `rules/world-time.test.mjs` holds the law and `effects/world-clock.test.mjs` the door against a
 * stand-in `game`. What neither can see is the real thing: the actor's own `shortRest` and `longRest`
 * reaching the door, core's effect registry ending a span when `game.time` passes it, and the
 * settings round trip. So this drives the real doors and reads the real clock.
 *
 * The suite holds the switch OFF (the smoke spec's pre-run sweep), because a hundred other tests rest
 * and each would move the clock; this batch turns it on for itself and puts it back.
 */

import { cleanup, give, makeCharacter, makeNpc } from "./fixtures.mjs";
import { minuteSpan, spellTiming } from "../effects/durations.mjs";
import { REST_CLOCK_SETTING, REST_WINDOW_SETTING } from "../settings.mjs";

const NS = "azeroth-rpg";
const HOUR = 3600;

/** Wait for a condition, the way every other batch does. */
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

/** The newest rest card's text. */
function lastRestText() {
  const message = [...game.messages.contents].reverse().find(m => m.flags?.[NS]?.kind === "rest") ?? null;
  const el = document.createElement("div");
  el.innerHTML = message?.content ?? "";
  return el.textContent.replace(/\s+/g, " ").trim();
}

export function restClockBatch(context) {
  const { describe, it, assert, before, after, beforeEach } = context;

  describe("A rest takes its hour, and the GM moves the clock by hand (05 SS16; D-2241)", function () {
    let held = true;
    const rested = async (actor, kind = "short") => {
      if (kind === "long") return actor.longRest();
      const bread = await give(actor, "Bread and cheese");
      return actor.shortRest({ food: bread });
    };
    const fresh = async (name) => makeCharacter({ name, classes: [["Warrior", 3]], abilities: { con: 12 } });

    before(async function () {
      held = game.settings.get(NS, REST_CLOCK_SETTING);
      await game.settings.set(NS, REST_CLOCK_SETTING, true);
    });

    beforeEach(async function () {
      // Each test starts with no rest remembered, or the last one's window would cover this one.
      await game.settings.set(NS, REST_WINDOW_SETTING, {});
    });

    after(async function () {
      this.timeout(120000);
      await game.settings.set(NS, REST_WINDOW_SETTING, {});
      await game.settings.set(NS, REST_CLOCK_SETTING, held);
      await cleanup();
    });

    it("a Short Rest moves the world's clock exactly one hour, and the card says so", async function () {
      this.timeout(60000);
      const actor = await fresh("ZZ Clock Short");
      const t0 = game.time.worldTime;
      assert.isOk(await rested(actor), "the Short Rest was refused");
      await until(() => game.time.worldTime === t0 + HOUR, `the clock to read ${t0 + HOUR}, it reads ${game.time.worldTime}`);
      assert.include(lastRestText(), "1 h passes.", "the rest card does not say the hour passed");
    });

    it("a Long Rest moves it eight hours", async function () {
      this.timeout(90000);
      const actor = await fresh("ZZ Clock Long");
      const t0 = game.time.worldTime;
      assert.isOk(await rested(actor, "long"), "the Long Rest was refused");
      await until(() => game.time.worldTime === t0 + 8 * HOUR, `the clock to read ${t0 + 8 * HOUR}, it reads ${game.time.worldTime}`);
      assert.include(lastRestText(), "8 h passes.");
    });

    it("a party that rests together moves the clock ONCE, and one character resting twice moves it twice", async function () {
      this.timeout(120000);
      const [a, b, c] = [await fresh("ZZ Clock A"), await fresh("ZZ Clock B"), await fresh("ZZ Clock C")];
      const t0 = game.time.worldTime;
      await rested(a);
      await rested(b);
      await rested(c);
      await until(() => game.time.worldTime === t0 + HOUR, `three rests to be one hour, the clock reads ${game.time.worldTime - t0} seconds on`);
      await rested(a);
      await until(() => game.time.worldTime === t0 + 2 * HOUR, `a second rest by the same character to be a second hour, it reads ${game.time.worldTime - t0}`);
    });

    it("an effect that lasts an hour ends with a Short Rest, and one that lasts a day does not", async function () {
      this.timeout(90000);
      const actor = await fresh("ZZ Clock Spans");
      const lay = async (name, spec) => (await actor.createEmbeddedDocuments("ActiveEffect", [{ name, ...spellTiming(actor, spec) }]))[0];
      const hour = await lay("ZZ one hour", { value: 1, units: "hours" });
      const day = await lay("ZZ one day", { value: 1, units: "days" });
      assert.ok(actor.effects.get(hour.id) && actor.effects.get(day.id), "the spans were not laid");
      await rested(actor);
      await until(() => !actor.effects.get(hour.id), "the hour-long effect to end with the hour");
      assert.ok(actor.effects.get(day.id), "a day-long effect ended with a one-hour rest");
    });

    it("a totem's minute (the span 02 gives it) ends when the GM moves the clock a minute", async function () {
      this.timeout(60000);
      const actor = await fresh("ZZ Clock Minute");
      const span = minuteSpan(actor, 1);
      assert.ok(span, "a minute out of a fight has no span the clock can hold");
      const minute = (await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "ZZ one minute", ...span }]))[0];
      await game.system.azeroth.time.advance({ seconds: 59, announce: false });
      await new Promise(r => setTimeout(r, 400));
      assert.ok(actor.effects.get(minute.id), "the minute ended after 59 seconds");
      await game.system.azeroth.time.advance({ seconds: 2, announce: false });
      await until(() => !actor.effects.get(minute.id), "the minute to end once the clock passed it");
    });

    it("the macro door moves the clock back as well, posts a card, and refuses nothing and a player", async function () {
      this.timeout(60000);
      const t0 = game.time.worldTime;
      const { after: later } = await game.system.azeroth.time.advance({ seconds: 2 * HOUR + 1800, note: "ZZ Ride to Ironforge" });
      assert.equal(later, t0 + 2 * HOUR + 1800);
      await until(() => game.time.worldTime === later, "the clock to read the new time");
      const card = [...game.messages.contents].reverse().find(m => m.flags?.[NS]?.kind === "time");
      assert.ok(card, "no time card was posted");
      assert.include(card.content, "ZZ Ride to Ironforge");
      assert.include(card.content, "+2 h 30 min");
      await game.system.azeroth.time.advance({ seconds: -(2 * HOUR + 1800), announce: false });
      await until(() => game.time.worldTime === t0, "the clock to be wound back");
      let refused = null;
      try { await game.system.azeroth.time.advance({ seconds: 0 }); } catch (error) { refused = error.message; }
      assert.isOk(refused, "a span of nothing moved the clock");
      assert.equal(game.time.worldTime, t0);
      assert.equal(game.system.azeroth.time.parse("1h 30m"), 5400);
      assert.equal(game.system.azeroth.time.words(5400), "1 h 30 min");
    });

    it("with the switch off, or for a creature, a rest moves no clock and says nothing about time", async function () {
      this.timeout(90000);
      const actor = await fresh("ZZ Clock Off");
      const t0 = game.time.worldTime;
      await game.settings.set(NS, REST_CLOCK_SETTING, false);
      try {
        assert.isOk(await rested(actor), "the Short Rest was refused");
        assert.notInclude(lastRestText(), "passes.", "a rest with the clock off says an hour passed");
      } finally {
        await game.settings.set(NS, REST_CLOCK_SETTING, true);
      }
      const npc = await makeNpc("Plagued Ghoul");
      await npc.shortRest();
      await new Promise(r => setTimeout(r, 400));
      assert.equal(game.time.worldTime, t0, "a rest moved the clock when it should not have");
    });
  });
}
