/**
 * **ONE OF EACH DEMON HELD, AND THE CAPACITY IS HOW MANY STAND, LIVE** (D-2240; the lead: *"when a
 * warlock summons a demon like voidwalker and they already have a bound demon of a different type like
 * an imp, it should still let them. They can only have one bound demon of each type, and unless they
 * have talents or features that let them have more than 1 at a time, the previous demon type is removed
 * from the active scene."*). Every case presses Bound Demon through `useFeature` and its own chooser,
 * then reads back the actors, their bonds, the tokens on the scene and the card:
 *
 * - A Warlock holding an Imp summons a Voidwalker: allowed, the Imp's token leaves the scene, the Imp
 *   stays bound, and the card says it left.
 * - The Imp summoned again: the same actor stands, and the Voidwalker leaves in its turn.
 * - A second Imp is refused in words by the GM's bind, and nothing is made.
 * - The menu offers a held demon as summoned again and greys nothing for a full capacity.
 * - With Master Summoner at rank 2 two stand at once, and a third sends the earliest away.
 *
 * Run alone with `QUENCH_BATCH=azeroth-rpg.demon-swap`. Every document a test makes is deleted in `after`.
 */

import { cleanup, made, makeCharacter, settle, tokenData } from "./fixtures.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";

/** Wait for a condition, or say what was being waited for. */
async function until(fn, what, ms = 15000) {
  const start = Date.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() - start > ms) throw new Error(`timed out waiting for ${what}`);
    await new Promise(r => setTimeout(r, 50));
  }
}

/** Collect the warnings a call raises, and restore the notifier. */
async function warningsDuring(fn) {
  const warned = [];
  const original = ui.notifications.warn;
  ui.notifications.warn = function (message, ...rest) { warned.push(String(message)); return original.call(this, message, ...rest); };
  try { return { result: await fn(), warned }; }
  finally { ui.notifications.warn = original; }
}

const featureNamed = (actor, name) => actor.items.find(i => i.type === "feature" && i.name === name) ?? null;
const talentNamed = (actor, name) => actor.items.find(i => i.type === "talent" && i.name === name) ?? null;
const textOf = message => (new DOMParser().parseFromString(message.content, "text/html").body.textContent ?? "").replace(/\s+/g, " ");

/** A bestiary entry by name. */
async function entryNamed(name) {
  const pack = game.packs.get("azeroth-rpg.bestiary");
  const entry = (await pack.getIndex()).find(e => e.name === name);
  return entry ? pack.getDocument(entry._id) : null;
}

/** Every Power pool to its cap, so each summoning can pay its 4 Mana. */
async function fillPools(actor) {
  for (const pool of (actor.poolSnapshot?.() ?? []).filter(p => p.kind === "power" && p.max > 0 && p.value < p.max)) {
    await actor.updatePool({ itemId: pool.itemId, kind: "power", value: pool.max });
  }
}

export function demonSwapBatch(context) {
  const { describe, it, assert, before, after } = context;
  const B = () => game.system.azeroth.bound;
  const w = () => game.system.azeroth.workflows;

  describe("One of each demon held; the capacity is how many stand (D-2240)", function () {
    let prior = null;
    let wasViewing = null;
    before(async function () {
      prior = game.settings.get("azeroth-rpg", ROLL_DIALOG_SETTING);
      await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "skip");
      wasViewing = canvas?.scene ?? game.scenes.active ?? null;
    });
    after(async function () {
      this.timeout(180000);
      for (const app of [...foundry.applications.instances.values()]) {
        if (app.element?.id?.startsWith("azeroth-choose-")) await app.close().catch(() => {});
      }
      if (prior !== null) await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, prior);
      if (wasViewing && game.scenes.has(wasViewing.id) && !wasViewing.name?.startsWith("ZZ ")) await wasViewing.view().catch(() => {});
      // The demons the batch bound go with their owners, then the scenes, then the rest.
      for (const actor of game.actors.filter(a => a.getFlag("azeroth-rpg", "bond")?.ownerName?.startsWith("ZZ DS"))) await actor.delete().catch(() => {});
      for (const doc of made.filter(d => d instanceof Scene)) await doc.delete().catch(() => {});
      await cleanup();
    });

    /** A Warlock of level 7 with a linked token on a scene this client views. */
    async function warlockHere(name, { masterSummoner = 0 } = {}) {
      const warlock = await makeCharacter({ name, classes: [["Warlock", 7]] });
      await until(() => featureNamed(warlock, "Bound Demon") && talentNamed(warlock, "Master Summoner"), "the Warlock's Bound Demon and talents", 20000);
      await warlock.update({ "prototypeToken.actorLink": true });
      if (masterSummoner) await talentNamed(warlock, "Master Summoner").update({ "system.taken": masterSummoner });
      const here = await Scene.create({ name: `${name} Here`, width: 2000, height: 2000, grid: { size: 100, distance: 5, units: "ft" } });
      made.push(here);
      await here.view();
      await settle();
      await here.createEmbeddedDocuments("Token", [await tokenData(warlock, { x: 800, y: 800, actorLink: true })]);
      await until(() => canvas.scene?.id === here.id && warlock.getActiveTokens(true).length > 0, "the warlock's token drawn", 20000);
      return { warlock, feature: featureNamed(warlock, "Bound Demon"), here };
    }

    /** Use Bound Demon and pick the demon whose row starts with `label`; resolves to the card, or null. */
    async function summon(warlock, feature, label) {
      await fillPools(warlock);
      const pending = w().useFeature({ actor: warlock, item: feature });
      let app = null;
      await until(() => (app = foundry.applications.instances.get(`azeroth-choose-${feature.id}`))?.rendered === true, "the Bound Demon chooser", 15000);
      const select = app.element.querySelector("select[name=choice]");
      const option = [...select.options].find(o => o.textContent.trim().startsWith(label));
      assert.ok(option, `${label} is not on the Bound Demon chooser`);
      select.value = option.value;
      app.element.querySelector('button[data-action="choose"]').click();
      const card = await pending;
      if (card) made.push(card);
      return card;
    }

    const demonsOf = warlock => game.actors.filter(a => B().bondOf(a)?.ownerUuid === warlock.uuid && B().bondOf(a)?.kind === "demon");
    const demonNamed = (warlock, entry) => demonsOf(warlock).find(a => B().bondOf(a)?.entryName === entry) ?? null;
    const tokensHere = (scene, actor) => scene.tokens.filter(t => t.actorId === actor?.id).length;

    let swap = null;

    it("an Imp held, a Voidwalker summoned: allowed, the Imp leaves the scene and stays bound, and the card says so", async function () {
      this.timeout(240000);
      swap = await warlockHere("ZZ DS Swap");
      const { warlock, feature, here } = swap;
      const first = await summon(warlock, feature, "Imp");
      assert.ok(first, "Bound Demon refused the first Imp");
      const imp = await until(() => demonNamed(warlock, "Imp"), "the Imp bound");
      await until(() => tokensHere(here, imp) === 1, "the new Imp standing beside the warlock", 20000);
      assert.include(textOf(first), game.i18n.format("AZEROTH.Bound.Summon.Placed", { owner: warlock.name, name: imp.name }), "the card does not say the Imp stands");

      const card = await summon(warlock, feature, "Voidwalker");
      assert.ok(card, "a Voidwalker was refused beside a held Imp");
      const voidwalker = await until(() => demonNamed(warlock, "Voidwalker"), "the Voidwalker bound");
      await until(() => tokensHere(here, voidwalker) === 1 && tokensHere(here, imp) === 0, "the Voidwalker standing and the Imp gone from the scene", 20000);
      assert.ok(game.actors.get(imp.id), "the Imp was deleted rather than sent away");
      assert.equal(B().bondOf(imp)?.ownerUuid, warlock.uuid, "the Imp's bond went with it");
      assert.lengthOf(demonsOf(warlock), 2, "the warlock does not hold both demons");
      assert.include(textOf(card), game.i18n.format("AZEROTH.Bound.Swap.Left", { name: imp.name }), "the card does not say the Imp left");
    });

    it("the Imp summoned again stands as the same actor, and the Voidwalker leaves in its turn", async function () {
      this.timeout(240000);
      assert.ok(swap, "the first case set nothing up");
      const { warlock, feature, here } = swap;
      const imp = demonNamed(warlock, "Imp");
      const voidwalker = demonNamed(warlock, "Voidwalker");
      const count = game.actors.size;
      const card = await summon(warlock, feature, "Imp");
      assert.ok(card, "the held Imp was refused");
      await until(() => tokensHere(here, imp) === 1 && tokensHere(here, voidwalker) === 0, "the Imp back and the Voidwalker gone", 20000);
      assert.equal(game.actors.size, count, "summoning the Imp again made a second actor");
      assert.equal(B().bondOf(voidwalker)?.ownerUuid, warlock.uuid, "the Voidwalker's bond went with it");
      assert.include(textOf(card), game.i18n.format("AZEROTH.Bound.Resummon.Placed", { owner: warlock.name, name: imp.name }));
      assert.include(textOf(card), game.i18n.format("AZEROTH.Bound.Swap.Left", { name: voidwalker.name }));
    });

    it("a second Imp is refused in words by the GM's bind, and nothing is made", async function () {
      this.timeout(120000);
      assert.ok(swap, "the first case set nothing up");
      const { warlock, feature } = swap;
      const imp = demonNamed(warlock, "Imp");
      const count = game.actors.size;
      const twin = await warningsDuring(async () => B().bind({ owner: warlock, feature, entry: await entryNamed("Imp"), kind: "demon", until: null }));
      assert.isNull(twin.result, "a second Imp was bound");
      assert.isTrue(twin.warned.some(m => m === game.i18n.format("AZEROTH.Bound.SameDemon", { owner: warlock.name, name: imp.name })), `the refusal is not said in words: ${twin.warned.join(" | ")}`);
      assert.equal(game.actors.size, count, "a refused bind made an actor");
    });

    it("the menu offers each held demon as summoned again and greys nothing for a full capacity", async function () {
      this.timeout(120000);
      assert.ok(swap, "the first case set nothing up");
      const { warlock, feature } = swap;
      const imp = demonNamed(warlock, "Imp");
      const voidwalker = demonNamed(warlock, "Voidwalker");
      const { options } = await w().featureMenu(warlock, feature);
      const row = name => options.find(o => o.name === name && !o.world) ?? null;
      assert.equal(row("Imp")?.tag, game.i18n.format("AZEROTH.Bound.SummonAgainTag", { name: imp.name }));
      assert.equal(row("Voidwalker")?.tag, game.i18n.format("AZEROTH.Bound.SummonAgainTag", { name: voidwalker.name }));
      assert.notStrictEqual(row("Imp")?.available, false, "a held Imp is greyed");
      // A kind not held, reached by the level, is open whatever is held or standing.
      assert.notStrictEqual(row("Succubus")?.available, false, "the Succubus is greyed for a full capacity");
    });

    it("with Master Summoner at rank 2 two stand at once, and a third sends the earliest away", async function () {
      this.timeout(300000);
      const { warlock, feature, here } = await warlockHere("ZZ DS Master", { masterSummoner: 2 });
      assert.ok(await summon(warlock, feature, "Imp"), "the Imp was refused");
      const imp = await until(() => demonNamed(warlock, "Imp"), "the Imp bound");
      await until(() => tokensHere(here, imp) === 1, "the Imp standing", 20000);
      const second = await summon(warlock, feature, "Voidwalker");
      assert.ok(second, "the Voidwalker was refused");
      const voidwalker = await until(() => demonNamed(warlock, "Voidwalker"), "the Voidwalker bound");
      await until(() => tokensHere(here, voidwalker) === 1, "the Voidwalker standing", 20000);
      assert.equal(tokensHere(here, imp), 1, "the Imp left with room for two");
      assert.notInclude(textOf(second), game.i18n.format("AZEROTH.Bound.Swap.Left", { name: imp.name }), "the card sent the Imp away with room for two");

      const third = await summon(warlock, feature, "Succubus");
      assert.ok(third, "the Succubus was refused");
      const succubus = await until(() => demonNamed(warlock, "Succubus"), "the Succubus bound");
      await until(() => tokensHere(here, succubus) === 1 && tokensHere(here, imp) === 0, "the Succubus standing and the earliest, the Imp, gone", 20000);
      assert.equal(tokensHere(here, voidwalker), 1, "the Voidwalker went though the Imp stood first");
      assert.lengthOf(demonsOf(warlock), 3, "the warlock does not hold all three");
      assert.include(textOf(third), game.i18n.format("AZEROTH.Bound.Swap.Left", { name: imp.name }));
    });
  });
}
