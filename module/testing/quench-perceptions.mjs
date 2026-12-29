/**
 * False perceptions (the immersion plan's Phase 5): the roll at a scene's activation, the GM's own pick, and what
 * the rest of the system makes of a token that is not there.
 *
 * `rules/perceptions.test.mjs` holds the table, the odds and the square's law. This batch activates real scenes,
 * presses the real right click, window and board, and uses real attacks and spells. Who SEES one takes two clients:
 * `tests/e2e/immersion-players.spec.mjs`.
 *
 * Run with `QUENCH_BATCH=azeroth-rpg.perceptions,azeroth-rpg.move-through`.
 */

import { cleanup, made, makeCharacter, makeNpc, quietScrollingText, settle, tokenData, warnings } from "./fixtures.mjs";
import { fightWith, freshTurn, manaOf, tokenOf, turnForward, until } from "./quench-chronomancer-common.mjs";
import { DISTANCES, GREY_TINT, PERCEPTIONS_FLAG, PIECES, perceptionOf, trackOfPiece } from "../rules/perceptions.mjs";
import { PERCEPTION_CARD, clearPerceptions, givePerception, perceptionQueryHandler, perceptionsOn, setPerceptionDie } from "../effects/perceptions.mjs";
import { moveThroughRefusalFor } from "../documents/combat.mjs";
import { FALSE_PERCEPTIONS_SETTING } from "../settings.mjs";
import { feetApart } from "../canvas/footprints.mjs";
import { sightBlocked } from "../canvas/sight-line.mjs";
import { engagedNow } from "../canvas/engaged.mjs";

const NS = "azeroth-rpg";
const PLAYER = Object.freeze({ isGM: false, name: "a player" });
const pause = ms => new Promise(r => setTimeout(r, ms));
/** Longer than the wait before the board is looked at again (`registerPerceptions`), so *nothing came* means it. */
const LOOKED_AGAIN = 1800;

export function perceptionsBatch(context) {
  const { describe, it, assert, before, after, afterEach } = context;

  describe("False perceptions", function () {
    this.timeout(180000);
    const kept = {};
    const rolls = [];
    /** What each roll answers, in the order the law asks: the track, the chance, the thing, the ally. */
    let die = [];
    let mira, borin, foe, room, owner;

    const words = (key, data) => game.i18n.format(`AZEROTH.Perception.${key}`, data ?? {});
    const stateOf = scene => scene.flags[NS]?.[PERCEPTIONS_FLAG] ?? {};
    const shown = (scene = room) => perceptionsOn(scene);
    const whispers = () => game.messages.filter(m => m.flags?.[NS]?.kind === PERCEPTION_CARD);
    const rectOf = t => ({ x: t.x, y: t.y, ...t.getSize() });
    /** What the pack's own entry says of its nameplate, which a false one must not outdo. */
    const entryDisplay = async name => {
      const pack = game.packs.get("azeroth-rpg.bestiary");
      return (await pack.getDocument((await pack.getIndex()).find(e => e.name === name)._id)).prototypeToken.displayName;
    };
    const centre = t => { const r = rectOf(t); return { x: r.x + (r.width / 2), y: r.y + (r.height / 2) }; };
    const corrupt = (actor, tracks) => actor.update({ "system.corruption": { fel: 0, void: 0, undeath: 0, ...tracks } });
    const hits = (...numbers) => { die = numbers; rolls.length = 0; };

    async function makeRoom(name, tokens) {
      const scene = await Scene.create({
        name, width: 3200, height: 3200, padding: 0, tokenVision: true, environment: { globalLight: { enabled: true } },
        grid: { type: 1, size: 100, distance: 5, units: "ft" }
      });
      made.push(scene);
      const data = [];
      for (const [actor, x, y] of tokens) data.push(await tokenData(actor, { x, y, actorLink: true }));
      if (data.length) await scene.createEmbeddedDocuments("Token", data);
      return scene;
    }

    /** Activate a scene as the button does, and wait until everything it owed was looked at. */
    async function activate(scene) {
      const was = stateOf(scene).activation;
      await scene.activate();
      await until(() => stateOf(scene).activation !== was, "the activation to be written");
      await until(() => canvas.ready && canvas.scene?.id === scene.id, "the board");
      await pause(400);
    }

    /** Leave the room and come back, which is one new activation of it. */
    async function comeBack() {
      await activate(kept.elsewhere);
      await activate(room);
    }

    function aim(...tokens) {
      canvas.tokens.setTargets(tokens.map(t => t.id));
      assert.equal(game.user.targets.size, tokens.length, "the targets were taken");
    }

    /** Every rule of the square a thing stands on, read off the documents. */
    function standsWell(token, seer) {
      const track = perceptionOf(token).track ?? "void";
      const [near, far] = DISTANCES[track];
      const feet = feetApart(token, seer);
      assert.ok(feet >= near && feet <= far, `${token.name} stands ${feet} ft away, wanted ${near} to ${far}`);
      const a = rectOf(token);
      for (const other of token.parent.tokens) {
        if (other === token) continue;
        const b = rectOf(other);
        assert.notOk(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height, `${token.name} stands on ${other.name}`);
      }
      assert.notOk(sightBlocked(centre(seer), centre(token), token.parent), `${token.name} stands behind a wall`);
    }

    before(async function () {
      kept.view = canvas.scene?.id ?? null;
      kept.active = game.scenes.active?.id ?? null;
      kept.setting = game.settings.get(NS, FALSE_PERCEPTIONS_SETTING);
      kept.text = await quietScrollingText();
      kept.dialog = game.settings.get(NS, "rollDialog");
      await game.settings.set(NS, "rollDialog", "skip");
      await game.settings.set(NS, FALSE_PERCEPTIONS_SETTING, true);
      kept.die = setPerceptionDie((activation, actorId) => {
        let i = 0;
        rolls.push({ activation, actorId });
        // Anybody else the world holds past a threshold is missed.
        return () => (actorId === mira?.id ? die[i++] ?? 0 : 0.999);
      });
      owner = await User.create({ name: `ZZ Perception Owner ${foundry.utils.randomID(6)}`, role: 1, password: "" });
      mira = await makeCharacter({ name: "ZZ Mira", race: "Human", classes: [["Mage", 5]], spells: ["Frostbolt"], weapons: ["Dagger"] });
      borin = await makeCharacter({ name: "ZZ Borin", race: "Dwarf", classes: [["Paladin", 7]] });
      for (const actor of [mira, borin]) await actor.update({ ownership: { default: 0, [owner.id]: 3 }, "flags.azeroth-rpg.party": true });
      await mira.items.find(i => i.type === "weapon").update({ "system.equipped": true });
      const mana = manaOf(mira);
      await mira.updatePool({ itemId: mana.itemId, kind: "power", value: mana.max });
      foe = await makeNpc("Alliance Footman");
      kept.elsewhere = await makeRoom("ZZ Perceptions elsewhere", []);
      room = await makeRoom("ZZ Perceptions", [[mira, 1500, 1500], [borin, 1700, 1500]]);
    });

    afterEach(async () => {
      canvas.tokens?.setTargets([]);
      await foundry.applications.instances.get("azeroth-give-perception")?.close();
      for (const card of whispers()) await card.delete();
    });

    after(async function () {
      setPerceptionDie(kept.die);
      await game.settings.set(NS, FALSE_PERCEPTIONS_SETTING, false);
      if (kept.active) await game.scenes.get(kept.active)?.activate();
      if (kept.view) await game.scenes.get(kept.view)?.view();
      await until(() => canvas.ready && ![room?.id, kept.elsewhere?.id].includes(canvas.scene?.id), "the first scene back").catch(() => {});
      await pause(300);
      await cleanup();
      await owner?.delete();
      await kept.text?.();
      await game.settings.set(NS, "rollDialog", kept.dialog);
      await game.settings.set(NS, FALSE_PERCEPTIONS_SETTING, kept.setting);
    });

    /* ---------------- the roll ---------------- */

    it("rolls each corrupted character once an activation, and nobody else", async function () {
      await corrupt(mira, { fel: 5 });
      hits(0, 0.999);
      await activate(room);
      assert.deepEqual(rolls.filter(r => r.actorId === mira.id).length, 1, "Mira was rolled once");
      assert.notOk(rolls.some(r => r.actorId === borin.id), "Borin carries no corruption");
      assert.lengthOf(shown(), 0, "a miss places nothing");
      // Pressing Activate on the active scene is no activation.
      await room.update({ active: true });
      await room.activate();
      await pause(LOOKED_AGAIN);
      assert.equal(rolls.filter(r => r.actorId === mira.id).length, 1, "not rolled again");
    });

    it("a hit stands one villager 40 to 60 feet away, in sight, with no actor and a plain name", async function () {
      await corrupt(mira, { fel: 5 });
      hits(0, 0, 0);
      const said = game.messages.size;
      await comeBack();
      await until(() => shown().length, "the villager");
      const [token] = shown();
      assert.lengthOf(shown(), 1);
      assert.equal(token.name, "Villager");
      assert.isNull(token.actor);
      assert.isNull(token.actorId);
      assert.isFalse(token.sight.enabled);
      assert.include(token.texture.src, "assets/art/bestiary/tokens/");
      assert.deepInclude(perceptionOf(token), { actorId: mira.id, key: "villager", track: "fel", source: "roll", subtle: true });
      assert.equal(token.displayName, await entryDisplay(PIECES.villager.entry), "its name shows where a real creature's does");
      standsWell(token, tokenOf(mira).document);
      assert.equal(game.messages.size, said, "nothing was said");
    });

    it("shows the GM the thing faded, through a turn and a tick of the clock, and says in words who sees it", async function () {
      const [token] = shown();
      const object = await until(() => token.object?.tooltip && token.object, "the token drawn");
      await settle();
      assert.isTrue(object.isVisible);
      assert.closeTo(object.mesh.alpha, 0.75, 0.01);
      const after = async (what, change) => {
        const drawn = new Promise(resolve => { const id = Hooks.on("refreshToken", (t, flags) => { if (t === object && flags.refreshMesh) { Hooks.off("refreshToken", id); resolve(true); } }); });
        await change();
        assert.isTrue(await Promise.race([drawn, pause(5000)]), `${what} draws every token again`);
        assert.closeTo(object.mesh.alpha, 0.75, 0.01, what);
      };
      const combat = await fightWith([mira, borin]);
      const next = [mira, borin].find(a => a.id !== combat.combatant?.actorId);
      await after("a turn", () => turnForward(combat, next));
      await pause(1000); // What the turn's start writes lands before the fight goes.
      await combat.delete();
      await after("a tick of the clock", () => game.time.advance(6));
      await game.time.advance(-6);
      assert.equal(object.tooltip.text, words("OnlySees", { name: mira.name }));
      assert.equal(object.tooltip.alpha ?? 1, 1, "the words are not faded");
    });

    it("the next activation takes it down, and an activation past 10 in the Undeath digs a grave", async function () {
      const [old] = shown();
      await corrupt(mira, { undeath: 10 });
      hits(0, 0, 0.9);
      await activate(kept.elsewhere);
      await until(() => !room.tokens.has(old.id), "the villager to go");
      await activate(room);
      await until(() => shown().length, "the grave");
      const [grave] = shown();
      assert.lengthOf(shown(), 1);
      assert.equal(perceptionOf(grave).key, "grave");
      assert.equal(grave.displayName, CONST.TOKEN_DISPLAY_MODES.NONE, "it shows no name");
      assert.deepEqual([grave.width, grave.height], [1, 2]);
      standsWell(grave, tokenOf(mira).document);
    });

    it("the Undeath's grey double is Borin with his own face and name; the headstone bears Mira's", async function () {
      await corrupt(mira, { undeath: 15 });
      hits(0, 0, 0, 0);
      await comeBack();
      await until(() => shown().length, "the double");
      const [double] = shown();
      const own = tokenOf(borin).document;
      assert.equal(double.name, own.name);
      assert.equal(double.texture.src, own.texture.src);
      assert.equal(double.texture.tint?.css, GREY_TINT);
      assert.equal(double.disposition, own.disposition);
      const drawn = await until(() => double.object?.border && double.object, "the double drawn");
      assert.equal(Number(drawn.getDispositionColor()), Number(tokenOf(borin).getDispositionColor()), "and the border Borin has");
      assert.equal(Number(drawn.getDispositionColor()), Number(CONFIG.Canvas.dispositionColors.PARTY));
      assert.isNull(double.actor);
      hits(0, 0, 0.9);
      await comeBack();
      await until(() => shown().length && perceptionOf(shown()[0]).key === "headstone", "the headstone");
      assert.equal(shown()[0].name, mira.name);
    });

    it("the Void stands closer, and is hostile", async function () {
      await corrupt(mira, { void: 5 });
      hits(0, 0, 0);
      await comeBack();
      await until(() => shown().length, "the Voidwalker");
      const [token] = shown();
      assert.deepInclude(perceptionOf(token), { key: "voidwalker", subtle: false });
      assert.equal(token.disposition, CONST.TOKEN_DISPOSITIONS.HOSTILE);
      standsWell(token, tokenOf(mira).document);
    });

    it("the scene's box off rolls nobody there, and the world's setting off rolls nobody anywhere", async function () {
      hits(0, 0, 0);
      await room.update({ [`flags.${NS}.${PERCEPTIONS_FLAG}.allowed`]: false });
      await comeBack();
      await pause(LOOKED_AGAIN);
      assert.lengthOf(shown(), 0);
      assert.notOk(rolls.some(r => r.actorId === mira.id && r.activation === stateOf(room).activation), "no roll with the box off");
      await room.update({ [`flags.${NS}.${PERCEPTIONS_FLAG}.allowed`]: true });
      await game.settings.set(NS, FALSE_PERCEPTIONS_SETTING, false);
      rolls.length = 0;
      await comeBack();
      await pause(LOOKED_AGAIN);
      assert.lengthOf(shown(), 0);
      assert.lengthOf(rolls, 0, "no roll with the setting off");
      await game.settings.set(NS, FALSE_PERCEPTIONS_SETTING, true);
    });

    it("the scene's config draws the box, ticked, and saves it", async function () {
      const app = await room.sheet.render({ force: true });
      const box = await until(() => app.element?.querySelector(`[name="flags.${NS}.${PERCEPTIONS_FLAG}.allowed"]`), "the box");
      try {
        assert.isTrue(box.checked);
        assert.include(box.closest(".form-group").textContent, words("Scene.Label"));
      } finally {
        await app.close();
      }
    });

    /* ---------------- waiting ---------------- */

    it("a character with no token waits, and is rolled once one is placed", async function () {
      await activate(kept.elsewhere);
      const placed = tokenOf(mira) ?? null;
      assert.isNull(placed);
      const doc = room.tokens.find(t => t.actorId === mira.id);
      const back = doc.toObject();
      await doc.delete();
      hits(0, 0, 0);
      await activate(room);
      await pause(LOOKED_AGAIN);
      assert.notOk(rolls.some(r => r.actorId === mira.id), "she has not been rolled");
      assert.include(stateOf(room).waiting, mira.id);
      await room.createEmbeddedDocuments("Token", [back]);
      await until(() => shown().length, "the roll, once she stands there");
      assert.equal(rolls.filter(r => r.actorId === mira.id).length, 1);
      await until(() => !stateOf(room).waiting.includes(mira.id), "the scene to stop waiting for her");
      standsWell(shown()[0], tokenOf(mira).document);
    });

    it("a hit with nowhere to stand is owed, and comes when a wall goes; none ever stands behind one", async function () {
      const seer = tokenOf(mira).document;
      const { x, y } = seer;
      // A closed room 10 feet about her: nothing 20 feet away is in sight.
      const box = [[x - 200, y - 200, x + 500, y - 200], [x + 500, y - 200, x + 500, y + 300], [x + 500, y + 300, x - 200, y + 300], [x - 200, y + 300, x - 200, y - 200]];
      const walls = await room.createEmbeddedDocuments("Wall", box.map(c => ({ c })));
      hits(0, 0, 0);
      await comeBack();
      await pause(LOOKED_AGAIN);
      assert.lengthOf(shown(), 0);
      assert.deepInclude(stateOf(room).owed[0], { actorId: mira.id, key: "voidwalker" });
      // The east side opens: it can stand that way alone.
      await walls[1].delete();
      await until(() => shown().length, "the thing that was owed");
      standsWell(shown()[0], tokenOf(mira).document);
      assert.equal(rolls.filter(r => r.actorId === mira.id).length, 1, "owed is not rolled again");
      await clearPerceptions(room);
      for (const key of ["villager", "grave", "bird", "shade", "allyDouble", "hoofprints"]) {
        const { token, reason } = await givePerception({ actor: mira, key, doubleId: borin.id, scene: room });
        assert.ok(token, `${key}: ${reason}`);
        standsWell(token, tokenOf(mira).document);
      }
      await clearPerceptions(room);
      await room.deleteEmbeddedDocuments("Wall", room.walls.map(w => w.id));
    });

    /* ---------------- the GM's pick ---------------- */

    async function openByRightClick(actor) {
      await ui.actors.render({ force: true });
      const row = ui.actors.element.querySelector(`[data-entry-id="${actor.id}"]`);
      for (let f = row.closest("[data-folder-id]"); f; f = f.parentElement.closest("[data-folder-id]")) f.classList.add("expanded");
      document.querySelector("#context-menu")?.remove();
      const r = row.getBoundingClientRect();
      row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 5 }));
      const item = await until(() => [...document.querySelectorAll("#context-menu .context-item")].find(li => li.textContent.trim() === words("Give.Title")), "the right click");
      item.click();
      return until(() => {
        const app = foundry.applications.instances.get("azeroth-give-perception");
        return app?.rendered && app.element.querySelector("[data-perception-pick]") ? app : null;
      }, "the window");
    }
    async function choose(app, key) {
      const before = app.element.querySelector(`[data-perception-pick][value="${key}"]`);
      before.click();
      await until(() => { const now = app.element.querySelector(`[data-perception-pick][value="${key}"]`); return now !== before && now?.checked; }, `${key} chosen`);
    }

    it("the GM's right click gives one to a character with no corruption: every thing of the table, and Place it for me", async function () {
      await corrupt(mira, {});
      const app = await openByRightClick(mira);
      assert.include(app.element.querySelector(".window-title").textContent, mira.name);
      assert.sameMembers([...app.element.querySelectorAll("[data-perception-pick]")].map(r => r.value), Object.values(PIECES).length ? Object.keys(PIECES) : []);
      const go = () => app.element.querySelector('[data-action="placeForMe"]');
      assert.isTrue(go().disabled, "nothing is chosen yet");
      assert.include(app.element.textContent, words("Give.ChooseFirst"));
      await choose(app, "allyDouble");
      const whose = app.element.querySelector("[data-perception-double]");
      assert.include([...whose.options].map(o => o.textContent), borin.name);
      whose.value = borin.id;
      whose.dispatchEvent(new Event("change", { bubbles: true }));
      await pause(300);
      go().click();
      await until(() => shown().length, "Borin's double");
      await until(() => !app.rendered, "the window to close");
      assert.equal(shown()[0].name, tokenOf(borin).document.name);
      assert.equal(perceptionOf(shown()[0]).source, "gm");
      standsWell(shown()[0], tokenOf(mira).document);
      await clearPerceptions(room);
    });

    it("any creature of the bestiary, set down where the GM presses the map", async function () {
      const app = await openByRightClick(mira);
      app.element.querySelector('[data-action="chooseCreature"]').click();
      const browser = await until(() => [...foundry.applications.instances.values()].find(a => a.constructor.name === "AzerothCompendiumBrowser" && a.rendered), "the browser");
      const rowOf = () => browser.element.querySelector('.azeroth-browser-entry[data-uuid*="azeroth-rpg.bestiary"]');
      const picked = await fromUuid((await until(rowOf, "its rows", 90000)).dataset.uuid);
      await pause(500);
      browser.element.querySelector(`.azeroth-browser-entry[data-uuid="${picked.uuid}"]`).click();
      await until(() => app.element.querySelector('[data-perception-pick][value="creature"]')?.checked, "the creature in the window");
      assert.include(app.element.textContent, picked.name);
      app.element.querySelector('button[type="submit"]').click();
      await until(() => game.system.azeroth.canvas.pickState(), "the pick to wait");
      await pause(500);
      const at = canvas.clientCoordinatesFromCanvas({ x: 1850, y: 1850 });
      canvas.app.view.dispatchEvent(new PointerEvent("pointerdown", { clientX: at.x, clientY: at.y, button: 0, bubbles: true, cancelable: true }));
      await until(() => shown().length, "the creature on the map");
      const [token] = shown();
      assert.equal(token.name, picked.name);
      assert.equal(token.displayName, picked.prototypeToken.displayName);
      assert.isNull(token.actor);
      const c = rectOf(token);
      assert.ok(c.x <= 1850 && c.x + c.width >= 1850 && c.y <= 1850 && c.y + c.height >= 1850, "it stands where the GM pressed");
      await until(() => !app.rendered, "the window to close");
      await clearPerceptions(room);
    });

    /* ---------------- what the system makes of it ---------------- */

    it("the GM moves it as any token; in a fight it joins nothing, bars nobody's way, engages nobody and takes no aura", async function () {
      const npc = (await room.createEmbeddedDocuments("Token", [await tokenData(foe, { x: 1500, y: 2500, actorLink: true, disposition: -1 })]))[0];
      await until(() => tokenOf(foe), "the footman drawn");
      const { token } = await givePerception({ actor: mira, key: "voidwalker", point: { x: 1650, y: 1550 }, scene: room });
      assert.deepEqual([token.x, token.y], [1600, 1500], "beside Mira and beside Borin");
      const beside = borin.effects.size;
      const combat = await fightWith([mira, foe]);
      const said = await warnings(() => combat.createEmbeddedDocuments("Combatant", [{ tokenId: token.id, sceneId: room.id }]));
      assert.deepEqual(said, [words("NoFight")]);
      assert.lengthOf(combat.combatants.contents, 2);
      assert.notOk(engagedNow(mira)?.length ?? engagedNow(mira), "a thing that is not there engages nobody");
      // Mira walks through it and ends there.
      await freshTurn(mira, 2);
      const mine = tokenOf(mira).document;
      let movement = null;
      const hook = Hooks.on("preMoveToken", (d, m) => { if (d.id === mine.id) movement = m; });
      await mine.move({ x: 1600, y: 1500 });
      Hooks.off("preMoveToken", hook);
      await until(() => mine.x === 1600, "Mira's step");
      assert.isNull(moveThroughRefusalFor(mine, movement, { user: PLAYER }), "nobody stands there");
      // Her step is charged after it is made, so what she has left is read once that has landed.
      await until(() => combat.getCombatantsByActor(mira)[0].budget.halfActions === 1, "Mira's own step to be charged");
      const budget = JSON.stringify(combat.getCombatantsByActor(mira)[0].budget);
      // The GM drags it: nobody's turn pays.
      await token.move({ x: 1300, y: 1300 });
      await until(() => token.x === 1300 && token.y === 1300, "the thing moved");
      await pause(500);
      assert.equal(JSON.stringify(combat.getCombatantsByActor(mira)[0].budget), budget);
      assert.equal(borin.effects.size, beside);
      assert.isNull(token.actor);
      await mine.move({ x: 1500, y: 1500, action: "displace" });
      await until(() => mine.x === 1500, "Mira back");
      await combat.delete();
      await until(() => [...room.tokens].every(t => !t._source?._movementHistory?.length), "the movement histories cleared", 15000).catch(() => {});
      await npc.delete();
      await clearPerceptions(room);
    });

    it("an attack on it goes ahead at nobody, and the GM alone is told", async function () {
      const { token } = await givePerception({ actor: mira, key: "voidwalker", point: { x: 1650, y: 1450 }, scene: room });
      await until(() => token.object && canvas.tokens.get(token.id), "the thing drawn");
      aim(token);
      const had = new Set(game.messages.map(m => m.id));
      const weapon = mira.items.find(i => i.type === "weapon");
      await game.system.azeroth.actions.attackWithDialog(mira, weapon);
      const told = await until(() => whispers().at(-1), "the GM's line");
      const card = game.messages.find(m => !had.has(m.id) && m.flags?.[NS]?.kind !== PERCEPTION_CARD);
      assert.ok(card, "the attack was rolled and posted");
      assert.notInclude(card.content, "Voidwalker", "the card names nobody it could not hit");
      assert.lengthOf(card.flags[NS].targets ?? [], 0);
      assert.include(told.content, words("Attacked", { name: mira.name }));
      assert.sameMembers([...told.whisper], game.users.filter(u => u.isGM).map(u => u.id));
      await card.delete();
      await clearPerceptions(room);
    });

    it("held beside a real creature it does not waive the distance: the blow is measured to the one that is there", async function () {
      const [npc] = await room.createEmbeddedDocuments("Token", [await tokenData(foe, { x: 1500, y: 1900, actorLink: true, disposition: -1 })]);
      const { token } = await givePerception({ actor: mira, key: "voidwalker", point: { x: 1650, y: 1450 }, scene: room });
      await until(() => token.object && tokenOf(foe), "both drawn");
      const dagger = mira.items.find(i => i.type === "weapon");
      const spec = () => game.system.azeroth.actions.attackWithDialog(mira, dagger, null, { prepareOnly: true });
      aim(npc);
      const alone = await spec();
      assert.equal(alone.rangeKind, "ranged", "fifteen feet off, a Dagger is thrown");
      aim(token);
      assert.equal((await spec()).rangeKind, "melee", "at nobody there is nothing to measure");
      aim(token, npc);
      assert.equal([...game.user.targets][0].id, token.id, "the thing that is not there was targeted first");
      const both = await spec();
      assert.equal(both.rangeKind, "ranged");
      assert.deepEqual(both.rangeBand, alone.rangeBand);
      await npc.delete();
      await clearPerceptions(room);
    });

    it("one try is one line, however many tabs the GM has open, and no id writes over another message", async function () {
      const said = { kind: "use", actorUuid: mira.uuid, use: "Frostbolt", id: foundry.utils.randomID() };
      const answers = await Promise.all([perceptionQueryHandler(said), perceptionQueryHandler(said)]);
      assert.deepEqual(answers, [{ ok: true }, { ok: true }]);
      await until(() => whispers().length, "the line");
      await pause(500);
      assert.lengthOf(whispers(), 1);
      await perceptionQueryHandler({ ...said, use: "Something else" });
      await pause(300);
      assert.lengthOf(whispers(), 1);
      assert.include(whispers()[0].content, "Frostbolt");
    });

    it("a spell at it is refused in words that give nothing away, with nothing spent, and the GM alone is told", async function () {
      const { token } = await givePerception({ actor: mira, key: "shade", point: { x: 1650, y: 1450 }, scene: room });
      await until(() => token.object && canvas.tokens.get(token.id), "the thing drawn");
      aim(token);
      const had = game.messages.size;
      const before = manaOf(mira).value;
      assert.ok(before > 0);
      const spell = mira.items.find(i => i.type === "spell" && i.name === "Frostbolt");
      const said = await warnings(() => game.system.azeroth.actions.castWithDialog(mira, spell));
      assert.deepEqual(said, [words("NoHold")]);
      const told = await until(() => whispers().at(-1), "the GM's line");
      assert.include(told.content, "Frostbolt");
      assert.equal(game.messages.size, had + 1, "no card but the GM's");
      assert.equal(manaOf(mira).value, before);
      // The same spell at somebody who is there goes off.
      aim(tokenOf(borin));
      const again = await warnings(() => game.system.azeroth.actions.castWithDialog(mira, spell));
      assert.notInclude(again, words("NoHold"));
      assert.ok(manaOf(mira).value < before, "the Mana was paid");
      for (const m of game.messages.contents.slice(had + 1)) await m.delete();
      await clearPerceptions(room);
    });

    /* ---------------- the end ---------------- */

    it("the GM's other tab placed it first: this one takes the refusal, places no second and goes on", async function () {
      await corrupt(mira, { fel: 5 });
      hits(0, 0, 0);
      await activate(kept.elsewhere);
      const own = room.createEmbeddedDocuments;
      room.createEmbeddedDocuments = async function(...args) {
        await own.apply(this, args);
        throw new Error("the server has this id");
      };
      try {
        await activate(room);
        await until(() => shown().length, "the villager");
        await until(() => !stateOf(room).waiting.length, "the scene to stop waiting");
      } finally {
        delete room.createEmbeddedDocuments;
      }
      assert.lengthOf(shown(), 1);
      assert.lengthOf(stateOf(room).owed, 0);
      assert.equal(room.createEmbeddedDocuments, own);
    });

    it("one a GM gives an actor is a creature that is there: no activation and no Clear takes it down", async function () {
      const [token] = shown();
      await token.update({ actorId: foe.id, actorLink: true });
      assert.equal(token.actor?.id, foe.id);
      assert.lengthOf(shown(), 0);
      assert.equal(token.getUserLevel(owner), foe.getUserLevel(owner), "players stand to it as to its actor");
      await comeBack();
      await pause(LOOKED_AGAIN);
      assert.ok(room.tokens.has(token.id), "it stands there still");
      await clearPerceptions(room);
      assert.ok(room.tokens.has(token.id));
      await until(() => token.object?.mesh && token.object.isVisible, "the creature drawn");
      assert.equal(token.object.mesh.alpha, 1, "and is not faint");
      await token.delete();
      await corrupt(mira, {});
    });

    it("Clear false perceptions, on the scene's right click, takes down every one at once", async function () {
      for (const key of ["villager", "bowl"]) assert.ok((await givePerception({ actor: mira, key, scene: room })).token, key);
      assert.lengthOf(shown(), 2);
      const options = [];
      Hooks.callAll("getSceneContextOptions", ui.nav, options);
      const clear = options.find(o => o.label === "AZEROTH.Perception.Clear");
      const li = document.createElement("li");
      li.dataset.sceneId = room.id;
      assert.isTrue(clear.visible(li));
      await clear.onClick(new Event("click"), li);
      assert.lengthOf(shown(), 0);
      assert.isFalse(clear.visible(li), "with none there, there is nothing to clear");
      assert.equal(room.tokens.size, 2, "Mira and Borin still stand");
    });

    it("the GM's own go when another scene is activated; one prepared on that scene stays", async function () {
      assert.ok((await givePerception({ actor: mira, key: "villager", scene: room })).token);
      const ready = (await givePerception({ actor: mira, key: "bowl", point: { x: 800, y: 800 }, scene: kept.elsewhere })).token;
      assert.ok(ready);
      assert.equal(trackOfPiece("bowl"), "undeath");
      await activate(kept.elsewhere);
      await until(() => shown().length === 0, "the villager to go");
      assert.ok(kept.elsewhere.tokens.has(ready.id));
      assert.equal(ready.width, 0.5);
      assert.deepEqual([ready.x, ready.y], [825, 825], "a small thing lies in the middle of its square");
      await activate(room);
      await until(() => !kept.elsewhere.tokens.has(ready.id), "the bowl to go in its turn");
    });
  });
}
