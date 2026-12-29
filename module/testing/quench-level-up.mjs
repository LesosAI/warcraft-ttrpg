/**
 * The party levels: the GM's window, the one card, and the moment on this screen.
 *
 * `rules/level-gains.test.mjs` holds the gains to 02's tables. What it cannot see is whether the window's
 * button raises the ticked characters once, whether the card says what each sheet then shows, and whether
 * one card gives one fanfare, one light and one banner. So every case presses the real control, with the
 * recorders in the players' places.
 *
 * Two real clients (whose banner shows whom) are `tests/e2e/immersion-players.spec.mjs`.
 */

import { cleanup, made, makeCharacter, openSheet, settle, tokenData } from "./fixtures.mjs";
import { RecordingSounder } from "./ui-sound-recorder.mjs";
import { RecordingPlayer } from "./animation-recorder.mjs";
import { UI_SOUNDS_SETTING } from "../helpers/ui-sound.mjs";
import { animationAvailability } from "../animation/availability.mjs";
import { AzerothPartyLevel, PARTY_LEVEL_BUTTON_CLASS } from "../applications/party-level.mjs";
import { CREATOR_BUTTON_CLASS } from "../applications/creator-button.mjs";
import { BANNER_MS } from "../applications/level-banner.mjs";
import { levelParty } from "../effects/level-up.mjs";
import { LEVEL_UP_KEY } from "../rules/animation-records.mjs";
import { LEVEL_UP_CARD } from "../rules/level-gains.mjs";

const NS = "azeroth-rpg";
const pause = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what, ms = 20000) => {
  const t0 = Date.now();
  let value = await fn();
  while (!value) {
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`);
    await pause(30);
    value = await fn();
  }
  return value;
};

export function levelUpBatch(context) {
  const { describe, it, assert, before, after, beforeEach } = context;

  describe("Level up the party", function () {
    this.timeout(180000);
    const sounds = new RecordingSounder();
    const pictures = new RecordingPlayer();
    const kept = {};
    let scene = null;
    let warrior = null;
    let pair = null;
    let top = null;
    let blank = null;

    const director = () => game.system.azeroth.animations.director;
    const cards = () => game.messages.filter(m => m.flags?.[NS]?.kind === LEVEL_UP_CARD);
    const banner = () => document.getElementById("azeroth-level-banner");
    const columns = () => pictures.cues.filter(c => c.record?.identifier === LEVEL_UP_KEY);
    const text = node => (node?.textContent ?? "").replace(/\s+/g, " ").trim();
    const heard = async (ms = 300) => { await pause(ms); return sounds.take(); };
    const rowOf = (app, actor) => app.element.querySelector(`[data-level-row="${actor.id}"]`);
    const boxOf = (app, actor) => rowOf(app, actor).querySelector("[data-level-pick]");
    const submit = app => app.element.querySelector('button[type="submit"]');

    /** Make this character the GM's own, and let whatever else listens for that finish speaking. */
    async function assign(actor) {
      await game.user.update({ character: actor.id });
      await heard(500);
    }

    /** The window, opened by its own button, with only these characters ticked. */
    async function open(...ticked) {
      await ui.actors.render({ force: true });
      ui.actors.element.querySelector(`.${PARTY_LEVEL_BUTTON_CLASS}`).click();
      const app = await until(() => {
        const found = foundry.applications.instances.get("azeroth-party-level");
        return found?.rendered && found.element.querySelector("form, .azeroth-party-level-body") ? found : null;
      }, "the window");
      const ids = new Set(ticked.map(a => a.id));
      // One press, one render: the row is found again after each.
      for (const id of [...app.element.querySelectorAll("[data-level-pick]")].map(b => b.dataset.levelPick)) {
        const box = app.element.querySelector(`[data-level-pick="${id}"]`);
        if (box.disabled || box.checked === ids.has(id)) continue;
        box.click();
        await until(() => app.element.querySelector(`[data-level-pick="${id}"]`)?.checked === ids.has(id)
          && app.element.querySelector(`[data-level-pick="${id}"]`) !== box, "the tick to be drawn");
      }
      return app;
    }

    /** What this user was warned of while `fn` ran, and what it answered. */
    async function warned(fn) {
      const said = [];
      const was = ui.notifications.warn;
      ui.notifications.warn = message => { said.push(message); };
      try {
        return { out: await fn(), said };
      } finally {
        ui.notifications.warn = was;
      }
    }

    /** Press the window's own button and answer the card it posted. */
    async function levelUp(...ticked) {
      const app = await open(...ticked);
      const had = cards().length;
      submit(app).click();
      const card = await until(() => cards().length > had && cards().at(-1), "the card");
      made.push(card);
      await until(() => !app.rendered, "the window to close");
      return card;
    }

    before(async function () {
      this.timeout(300000);
      kept.sounds = game.settings.get(NS, UI_SOUNDS_SETTING);
      await game.settings.set(NS, UI_SOUNDS_SETTING, true);
      kept.character = game.user.character?.id ?? null;
      kept.scene = canvas.scene?.id ?? null;
      warrior = await makeCharacter({ name: "ZZ Level Warrior", race: "Human", classes: [["Warrior", 4]], abilities: { con: 14 } });
      // A second class one tier behind: reaching 11 moves both (02 §10).
      pair = await makeCharacter({ name: "ZZ Level Pair", race: "Dwarf", classes: [["Priest", 10], ["Warrior", 4]], abilities: { wis: 16 } });
      top = await makeCharacter({ name: "ZZ Level Top", race: "Human", classes: [["Mage", 20]] });
      blank = await makeCharacter({ name: "ZZ Level Blank", race: "Orc" });
      for (const actor of [warrior, pair, top, blank]) {
        await actor.setParty(true);
        await actor.syncClassFeatures();
      }
      scene = await Scene.create({ name: "ZZ Level Up", width: 2000, height: 1600, padding: 0, grid: { size: 100, distance: 5, units: "ft" } });
      made.push(scene);
      await scene.view();
      await until(() => canvas.ready && canvas.scene?.id === scene.id, "the scene to be viewed");
      await until(() => animationAvailability().ok || !animationAvailability({ requireSettled: false }).ok, "the board to settle");
      kept.sounder = game.system.azeroth.sounds.setSounder(sounds);
      kept.player = director().setPlayer(pictures);
    });

    beforeEach(async function () {
      banner()?.click();
      await game.user.update({ character: null });
      await pause(400);
      sounds.unlocked = true;
      sounds.take();
      pictures.reset();
    });

    after(async function () {
      this.timeout(180000);
      banner()?.click();
      await foundry.applications.instances.get("azeroth-party-level")?.close();
      if (kept.sounder) game.system.azeroth.sounds.setSounder(kept.sounder);
      if (kept.player) director().setPlayer(kept.player);
      await game.settings.set(NS, UI_SOUNDS_SETTING, kept.sounds);
      await game.user.update({ character: kept.character });
      if (kept.scene) await game.scenes.get(kept.scene)?.view();
      await cleanup();
    });

    it("its button stands beside New character, once, however often the directory is drawn", async function () {
      await ui.actors.render({ force: true });
      await ui.actors.render({ force: true });
      const footer = ui.actors.element.querySelector("footer.directory-footer");
      const buttons = footer.querySelectorAll(`.${PARTY_LEVEL_BUTTON_CLASS}`);
      assert.equal(buttons.length, 1);
      assert.ok(buttons[0].previousElementSibling.classList.contains(CREATOR_BUTTON_CLASS));
      assert.equal(text(buttons[0]), game.i18n.localize("AZEROTH.LevelUp.Title"));
    });

    it("lists the Party ticked, and bars the level 20 and the classless one with the reason in words", async function () {
      await ui.actors.render({ force: true });
      ui.actors.element.querySelector(`.${PARTY_LEVEL_BUTTON_CLASS}`).click();
      const app = await until(() => {
        const found = foundry.applications.instances.get("azeroth-party-level");
        return found?.rendered ? found : null;
      }, "the window");
      for (const [actor, from] of [[warrior, 4], [pair, 10]]) {
        assert.equal(boxOf(app, actor).checked, true, actor.name);
        assert.match(text(rowOf(app, actor)), new RegExp(`${from} → ${from + 1}$`));
      }
      assert.include(text(rowOf(app, pair)), "Priest, Warrior");
      for (const [actor, reason] of [[top, "Top"], [blank, "Classless"]]) {
        assert.equal(boxOf(app, actor).disabled, true, actor.name);
        assert.equal(boxOf(app, actor).checked, false, actor.name);
        assert.include(text(rowOf(app, actor)), game.i18n.localize(`AZEROTH.LevelUp.Reason.${reason}`));
      }
      // Two windows never stand: a second press brings this one back.
      ui.actors.element.querySelector(`.${PARTY_LEVEL_BUTTON_CLASS}`).click();
      await settle();
      assert.equal(document.querySelectorAll(".azeroth-party-level").length, 1);
      await app.close();
    });

    it("with nobody ticked the button is off and the window says why", async function () {
      const app = await open();
      assert.equal(submit(app).disabled, true);
      assert.equal(text(app.element.querySelector("[data-level-reason]")), game.i18n.localize("AZEROTH.LevelUp.NoneTicked"));
      await app.close();
    });

    it("two characters: one level each, one card, one fanfare, one light, and the card says what the sheets show", async function () {
      const tokens = await scene.createEmbeddedDocuments("Token", [
        await tokenData(warrior, { x: 500, y: 500, actorLink: true }), await tokenData(pair, { x: 900, y: 500, actorLink: true })
      ]);
      await until(() => tokens.every(t => t.object), "the tokens to be drawn");
      pictures.reset();
      const had = { cards: cards().length, warrior: warrior.system.health.max, pair: pair.system.health.max };
      const app = await open(warrior, pair);
      const button = submit(app);
      button.click();
      button.click();
      // A press on another copy of the door while the first runs raises nobody.
      assert.isNull(await levelParty([{ id: warrior.id, from: 4 }]));
      const card = await until(() => cards().length > had.cards && cards().at(-1), "the card");
      made.push(card);
      await until(() => !app.rendered, "the window to close");
      await pause(800);

      assert.equal(cards().length, had.cards + 1, "one card");
      assert.equal(card.whisper.length, 0, "a public card");
      assert.deepEqual(await heard(), ["level-up"], "one fanfare");
      assert.equal(warrior.system.level, 5);
      assert.equal(pair.system.level, 11);

      const rows = card.flags[NS].rows;
      assert.deepEqual(rows.map(r => r.uuid).sort(), [warrior.uuid, pair.uuid].sort());
      const content = document.createElement("div");
      content.innerHTML = card.content;
      for (const [actor, health] of [[warrior, had.warrior], [pair, had.pair]]) {
        const { gains, incomplete } = rows.find(r => r.uuid === actor.uuid);
        assert.equal(incomplete, false);
        const words = text(content.querySelector(`[data-level-actor="${actor.uuid}"]`));
        const sheet = await openSheet(actor);
        assert.deepEqual(gains.health, { from: health, to: actor.system.health.max });
        assert.include(words, `${health} → ${actor.system.health.max}`);
        assert.include(text(sheet.element.querySelector("[data-application-part='banner']") ?? sheet.element), String(gains.health.to));
        assert.equal(gains.tier.to, actor.system.tier);
        assert.equal(gains.proficiency.to, actor.system.proficiency);
        assert.equal(gains.talentPoints, 1);
        assert.equal(gains.racialTalents, 1);
        const pools = new Map(actor.poolSnapshot().map(p => [p.name, p.max]));
        for (const pool of gains.pools) assert.equal(pool.to, pools.get(pool.name), pool.name);
        // Every feature named is held, and every feature of a level just reached is named.
        const held = actor.items.filter(i => i.type === "feature").map(i => i.name);
        for (const f of gains.features) {
          assert.include(held, f.name);
          assert.include(words, f.name);
        }
        await sheet.close({ animate: false });
      }
      const of = (actor, by) => rows.find(r => r.uuid === actor.uuid).gains.features.filter(f => f.by === by).map(f => f.name);
      assert.deepEqual(of(warrior, "Warrior"), ["Extra Attack"]);
      const priest = pair.items.find(i => i.type === "class" && i.name === "Priest");
      const second = pair.items.find(i => i.type === "class" && i.name === "Warrior");
      const reached = (cls, from, to) => cls.system.features.filter(f => f.level > from && f.level <= to).map(f => f.name).sort();
      assert.deepEqual(of(pair, "Priest").sort(), reached(priest, 10, 11));
      const at = pair._source.system.classes[1].level;
      assert.deepEqual(of(pair, "Warrior").sort(), reached(second, 4, at), `the second class went from 4 to ${at}`);

      if (animationAvailability().ok) {
        const drawn = columns();
        assert.equal(drawn.length, 1, "one cue for the card");
        assert.deepEqual([...new Set(drawn[0].steps.map(s => s.on).filter(Boolean))].sort(), tokens.map(t => t.id).sort());
      }
      // This GM has no character of their own, so nothing covers their screen.
      assert.isNull(banner());
      await scene.deleteEmbeddedDocuments("Token", tokens.map(t => t.id));
    });

    it("with no token on the scene there is still the banner and the fanfare, and a click takes the banner away", async function () {
      await assign(warrior);
      const card = await levelUp(warrior, pair);
      const shown = await until(banner, "the banner");
      assert.deepEqual(await heard(), ["level-up"]);
      assert.equal(columns().length, 0);
      assert.include(text(shown), game.i18n.format("AZEROTH.LevelUp.Reached", { n: 6 }));
      assert.notInclude(text(shown), pair.name);
      const { gains } = card.flags[NS].rows.find(r => r.uuid === warrior.uuid);
      assert.include(text(shown), `${gains.health.from} → ${gains.health.to}`);
      shown.click();
      assert.isNull(banner());
      assert.equal(warrior.sheet.rendered, false, "a click on the banner opens nothing");
    });

    it("its button opens the character's Progress tab", async function () {
      await assign(warrior);
      await levelUp(warrior);
      const shown = await until(banner, "the banner");
      shown.querySelector(".azeroth-level-banner-open").click();
      assert.isNull(banner());
      const section = await until(() => warrior.sheet.rendered && warrior.sheet.element.querySelector('section[data-tab="progress"].active'), "the Progress tab");
      assert.ok(section);
      await warrior.sheet.close({ animate: false });
    });

    it("the banner goes by itself after six seconds, and waits while the pointer is on it", async function () {
      await assign(warrior);
      await levelUp(warrior);
      const shown = await until(banner, "the banner");
      shown.dispatchEvent(new PointerEvent("pointerenter"));
      await pause(BANNER_MS + 500);
      assert.equal(banner(), shown, "it waited");
      shown.dispatchEvent(new PointerEvent("pointerleave"));
      await pause(BANNER_MS - 1500);
      assert.equal(banner(), shown, "six seconds are not up");
      await until(() => !banner(), "the banner to go", 4000);
    });

    it("the pointer leaving does not start the six seconds while the keyboard is still on it", async function () {
      await assign(warrior);
      await levelUp(warrior);
      const shown = await until(banner, "the banner");
      shown.dispatchEvent(new PointerEvent("pointerenter"));
      shown.dispatchEvent(new FocusEvent("focusin"));
      shown.dispatchEvent(new PointerEvent("pointerleave"));
      await pause(BANNER_MS + 500);
      assert.equal(banner(), shown, "it waited for the keyboard");
      shown.dispatchEvent(new FocusEvent("focusout"));
      await until(() => !banner(), "the banner to go", BANNER_MS + 2000);
    });

    it("a level refused at the write is never told: the window stays, says why, and a second press raises only the rest", async function () {
      const from = { warrior: warrior.system.level, pair: pair.system.level };
      const had = cards().length;
      const app = await open(warrior, pair);
      const veto = Hooks.on("preUpdateActor", (actor, changes) =>
        (actor.id === warrior.id && foundry.utils.hasProperty(changes, "system.classes") ? false : undefined));
      try {
        submit(app).click();
        made.push(await until(() => cards().length > had && cards().at(-1), "the card"));
        await until(() => rowOf(app, warrior).querySelector(".azeroth-party-level-note"), "the reason on the row");
      } finally {
        Hooks.off("preUpdateActor", veto);
      }
      assert.deepEqual(cards().at(-1).flags[NS].rows.map(r => r.uuid), [pair.uuid], "the card names only who went up");
      assert.equal(warrior.system.level, from.warrior);
      assert.equal(pair.system.level, from.pair + 1);
      assert.ok(app.rendered, "the window stays");
      assert.equal(text(rowOf(app, warrior).querySelector(".azeroth-party-level-note")), game.i18n.localize("AZEROTH.LevelUp.Reason.Failed"));
      assert.equal(boxOf(app, warrior).checked, true, "ready to be tried again");
      assert.equal(boxOf(app, pair).checked, false, "who went up is unticked");

      submit(app).click();
      made.push(await until(() => cards().length > had + 1 && cards().at(-1), "the second card"));
      await until(() => !app.rendered, "the window to close");
      assert.equal(warrior.system.level, from.warrior + 1);
      assert.equal(pair.system.level, from.pair + 1, "nobody twice");
    });

    it("a level given while the features were being waited for is not given twice, and one that landed with an error is told", async function () {
      const from = warrior.system.level;
      const had = cards().length;
      warrior.syncClassFeatures = async () => {
        delete warrior.syncClassFeatures;
        await warrior.setLevel(from + 1);
        return warrior.syncClassFeatures();
      };
      try {
        const out = await levelParty([{ id: warrior.id, from }]);
        assert.deepEqual(out.refused.map(r => r.reason), ["moved"]);
        assert.equal(warrior.system.level, from + 1);
        assert.equal(cards().length, had);

        warrior.setLevel = async level => {
          delete warrior.setLevel;
          await warrior.setLevel(level);
          throw new Error("ZZ the answer was lost");
        };
        const { raised, refused } = await levelParty([{ id: warrior.id, from: from + 1 }]);
        made.push(cards().at(-1));
        assert.deepEqual(refused, []);
        assert.equal(raised[0].gains.level.to, from + 2);
        assert.equal(warrior.system.level, from + 2);
      } finally {
        delete warrior.syncClassFeatures;
        delete warrior.setLevel;
      }
    });

    it("a card that cannot be posted is said in words, and who went up is still answered", async function () {
      const from = warrior.system.level;
      const had = cards().length;
      const create = ChatMessage.create;
      ChatMessage.create = async () => { throw new Error("ZZ no card"); };
      try {
        const { out, said } = await warned(() => levelParty([{ id: warrior.id, from }]));
        assert.deepEqual(out.raised.map(r => r.uuid), [warrior.uuid]);
        assert.include(said, game.i18n.localize("AZEROTH.LevelUp.NoCard"));
        assert.equal(warrior.system.level, from + 1);
        assert.equal(cards().length, had);
      } finally {
        delete ChatMessage.create;
        if (ChatMessage.create !== create) ChatMessage.create = create;
      }
    });

    it("a window opened again while a press is running says so, and a deleted character is named", async function () {
      const from = pair.system.level;
      const had = cards().length;
      let release;
      const gate = new Promise(r => { release = r; });
      pair.setLevel = async level => {
        delete pair.setLevel;
        await gate;
        return pair.setLevel(level);
      };
      try {
        const first = await open(pair);
        submit(first).click();
        await first.close();
        const again = await open(pair);
        const { said } = await warned(async () => { submit(again).click(); await pause(300); });
        assert.deepEqual(said, [game.i18n.localize("AZEROTH.LevelUp.StillWorking")]);
        assert.ok(again.rendered);
        release();
        made.push(await until(() => cards().length > had && cards().at(-1), "the card"));
        await again.close();
      } finally {
        release();
        delete pair.setLevel;
      }
      assert.equal(pair.system.level, from + 1);
      assert.equal(cards().length, had + 1);
      const gone = foundry.utils.randomID();
      assert.deepEqual((await levelParty([{ id: gone, from: 3, name: "ZZ Gone" }])).refused, [{ id: gone, name: "ZZ Gone", reason: "gone" }]);
    });

    it("a user who asked for stillness gets a still banner and no light", async function () {
      await assign(warrior);
      const [token] = await scene.createEmbeddedDocuments("Token", [await tokenData(warrior, { x: 500, y: 500, actorLink: true })]);
      const was = globalThis.matchMedia;
      globalThis.matchMedia = query => (/prefers-reduced-motion/.test(query) ? { matches: true } : was.call(globalThis, query));
      try {
        await levelUp(warrior);
        const shown = await until(banner, "the banner");
        assert.ok(shown.classList.contains("is-still"));
        assert.equal(getComputedStyle(shown).animationName, "none");
        assert.deepEqual(await heard(800), ["level-up"]);
        assert.equal(columns().length, 0);
      } finally {
        globalThis.matchMedia = was;
        await token.delete();
      }
    });

    it("a level changed on the sheet stays quiet", async function () {
      await assign(warrior);
      const had = cards().length;
      const from = warrior.system.level;
      const sheet = await openSheet(warrior);
      const control = await until(() => sheet.element.querySelector("select.azeroth-level-select"), "the sheet's level control");
      await heard();
      control.value = String(from + 1);
      control.dispatchEvent(new Event("change", { bubbles: true }));
      await until(() => warrior.system.level === from + 1, "the level to change");
      await warrior.syncClassFeatures();
      assert.deepEqual(await heard(1000), []);
      assert.equal(cards().length, had);
      assert.isNull(banner());
      assert.equal(columns().length, 0);
      await sheet.close({ animate: false });
    });

    it("a level given while the window stood open is not given twice", async function () {
      const had = cards().length;
      const from = warrior.system.level;
      const out = await levelParty([{ id: warrior.id, from: from - 1 }]);
      assert.deepEqual(out.refused, [{ id: warrior.id, name: warrior.name, reason: "moved" }]);
      assert.equal(warrior.system.level, from);
      assert.equal(cards().length, had);
      // And an open window follows a change made elsewhere.
      const app = await open(warrior);
      await warrior.setLevel(from + 1);
      await until(() => new RegExp(`${from + 1} → ${from + 2}$`).test(text(rowOf(app, warrior))), "the window to follow");
      assert.equal(boxOf(app, warrior).checked, true, "the tick is kept");
      await app.close();
    });
  });
}
