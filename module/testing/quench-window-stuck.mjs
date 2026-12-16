/**
 * **A CASTING REACTION WINDOW NEVER LOCKS THE CASTER UP** (D-2239; the lead: *"If a user closes out of a
 * reaction use window it locks up, like if Blink is used. closed and then they try to cast a spell for example
 * they get a reaction timing error 'that clears in 3 minutes'."*).
 *
 * Every Casting Test opens a reaction window on the GM's client (`effects/spell-lock-window.mjs`), whose
 * collector asks the GM, creature by creature, whether a Felhunter's Spell Lock or a Felguard's Axe Toss
 * answers the cast. The collector gives up when the scene changes while a prompt is open (a token moved, a
 * Blink among them), and before D-2239 every such give-up left the caster's row `collecting`, which refused
 * every later cast as *Reconcile* until the sweep cleared it about three minutes on. Every case here casts
 * through the real door (`castSpell`, the roll dialog skipped) and answers or closes the GM's REAL prompt.
 *
 * - Closing the prompt declines: the cast goes on and nothing is spent.
 * - A token moved while the prompt is open (a Blink's effect: `effects/steps.mjs#stepTo` is a token update)
 *   refuses the cast in words, leaves no row open, and the next cast opens at once.
 * - A Spell Lock paid before the scene moved is given back, once.
 * - The caster's own `collecting` row with no live collector is closed by its next cast; another
 *   requester's still refuses, in words that say what to do.
 *
 * Run alone with `QUENCH_BATCH=azeroth-rpg.window-stuck`. Every document a test makes is deleted in `after`.
 */

import { cleanup, made, makeCharacter, settle, tokenData, tokenDrawn } from "./fixtures.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";
import { SPELL_LOCK } from "../rules/spell-lock.mjs";
import { SPELL_LOCK_RECEIPTS } from "../effects/spell-lock-state.mjs";
import { SPELL_LOCK_WINDOWS } from "../effects/spell-lock-window.mjs";

const SCOPE = "azeroth-rpg";
const BESTIARY_PACK = "azeroth-rpg.bestiary";
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Wait for a condition, or say what was being waited for. */
async function until(fn, what, ms = 15000) {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - start > ms) throw new Error(`timed out waiting for ${what}`);
    await sleep(50);
  }
}

/** What a call SAYS, both channels, and the notifier put back. */
async function saidDuring(fn) {
  const said = [];
  const originals = { warn: ui.notifications.warn, info: ui.notifications.info };
  for (const key of ["warn", "info"]) {
    ui.notifications[key] = function (message, ...rest) { said.push(String(message)); return originals[key].call(this, message, ...rest); };
  }
  try { return { result: await fn(), said }; } finally { Object.assign(ui.notifications, originals); }
}

/** The GM's open Spell Lock prompt for one creature: the chooser `collectSpellLockReactions` opens. */
const promptFor = actor => [...(foundry.applications.instances?.values?.() ?? [])]
  .find(app => String(app.id ?? "").startsWith(`azeroth-choose-${actor.id}-`) && app.rendered) ?? null;

export function windowStuckBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("D-2239: a casting reaction window the collector gives up on blocks nothing", function () {
    let scene = null;
    let caster = null;
    let loner = null;
    let walker = null;
    let hunter = null;
    let second = null;
    let casterTok = null;
    let walkerTok = null;
    let secondTok = null;
    let prior = null;

    const rowsOf = actor => actor.getFlag(SCOPE, SPELL_LOCK_WINDOWS) ?? [];
    const openRows = actor => rowsOf(actor).filter(r => !["ready", "complete", "cancelled"].includes(r?.stage));
    const usesOf = actor => actor.system.creatureAbilities.find(r => r.name === SPELL_LOCK.name)?.automation?.uses?.value ?? null;
    const receiptOf = (actor, castId) => (actor.getFlag(SCOPE, SPELL_LOCK_RECEIPTS) ?? []).find(r => r.castId === castId) ?? null;
    const manaOf = actor => (actor.poolSnapshot?.() ?? []).find(p => p.name === "mana") ?? null;
    const spellOf = actor => actor.items.find(i => i.type === "spell" && i.name === "Frostbolt");
    const cast = actor => game.system.azeroth.workflows.castSpell({ actor, spell: spellOf(actor), targets: [] });
    const describeRows = actor => JSON.stringify(rowsOf(actor).map(r => [r.castId, r.stage]));

    async function copyOf(name, label) {
      const pack = game.packs.get(BESTIARY_PACK);
      const entry = (await pack.getIndex()).find(e => e.name === name);
      assert.ok(entry, `${BESTIARY_PACK} holds no "${name}"`);
      const data = game.actors.fromCompendium(await pack.getDocument(entry._id), { clearFolder: true });
      const actor = await Actor.create({ ...data, name: `ZZ ${label}`, prototypeToken: { ...data.prototypeToken, actorLink: true } });
      made.push(actor);
      return actor;
    }

    /** The caster's Mana full, every window and receipt cleared, and both Felhunters' uses back to 1. */
    async function reset() {
      for (const h of [hunter, second]) {
        const rows = foundry.utils.deepClone(h._source.system.creatureAbilities);
        rows.find(r => r.name === SPELL_LOCK.name).automation.uses.value = 1;
        await h.update({ "system.creatureAbilities": rows });
        await h.setFlag(SCOPE, SPELL_LOCK_RECEIPTS, []);
      }
      for (const a of [caster, loner]) {
        await a.setFlag(SCOPE, SPELL_LOCK_WINDOWS, []);
        const pool = manaOf(a);
        await a.updatePool({ itemId: pool.itemId, kind: "power", value: pool.max });
      }
      // The second Felhunter stands out of reach unless a case brings it in.
      await secondTok.update({ x: 1700, y: 1300 }, { animate: false });
      await until(() => usesOf(hunter) === 1 && usesOf(second) === 1 && !rowsOf(caster).length
        && secondTok.x === 1700, "the uses, the windows and the second Felhunter reset");
    }

    /** Cast, and close the GM's prompt for `reactor` if one opens before the cast settles. */
    async function castClosing(actor, reactor) {
      let settled = false;
      const pending = cast(actor).finally(() => { settled = true; });
      await until(() => settled || promptFor(reactor), "the prompt or the cast's answer", 20000);
      const prompt = promptFor(reactor);
      if (prompt) await prompt.close();
      return pending;
    }

    /** Move a token by a square and wait for the document to hold it (a Blink's effect on the scene). */
    async function nudge(tok) {
      const x = tok.x + 100;
      await tok.update({ x }, { animate: false });
      await until(() => tok.x === x, "the token moved");
    }

    before(async function () {
      this.timeout(120000);
      prior = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
      scene = await Scene.create({ name: "ZZ Window Stuck", width: 2000, height: 1600, grid: { size: 100, distance: 5, units: "ft" } });
      made.push(scene);
      await scene.view();
      await until(() => canvas.ready && canvas.scene?.id === scene.id, "the scene viewed", 20000);
      caster = await makeCharacter({ name: "ZZ Stuck Caster", classes: [["Mage", 3]], spells: ["Frostbolt"] });
      walker = await makeCharacter({ name: "ZZ Stuck Walker", classes: [["Mage", 3]] });
      // Never placed, so its windows collect nobody and no prompt opens.
      loner = await makeCharacter({ name: "ZZ Stuck Loner", classes: [["Mage", 3]], spells: ["Frostbolt"] });
      for (const a of [caster, walker]) await a.update({ "prototypeToken.actorLink": true });
      hunter = await copyOf("Felhunter", "Stuck Felhunter");
      second = await copyOf("Felhunter", "Stuck Felhunter Two");
      const created = await scene.createEmbeddedDocuments("Token", [
        await tokenData(caster, { x: 500, y: 500, actorLink: true }),
        await tokenData(hunter, { x: 700, y: 500, actorLink: true }),
        await tokenData(second, { x: 1700, y: 1300, actorLink: true }),
        await tokenData(walker, { x: 300, y: 1000, actorLink: true })
      ]);
      casterTok = created.find(t => t.actorId === caster.id);
      secondTok = created.find(t => t.actorId === second.id);
      walkerTok = created.find(t => t.actorId === walker.id);
      await until(() => created.every(t => tokenDrawn(t.object)), "every token drawn", 20000);
      await settle();
    });

    after(async function () {
      this.timeout(120000);
      for (const app of [...(foundry.applications.instances?.values?.() ?? [])]) {
        if (String(app.id ?? "").startsWith("azeroth-choose-")) await app.close().catch(() => {});
      }
      if (prior !== null) await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, prior);
      await cleanup();
    });

    it("closing the GM's Spell Lock prompt declines it: the cast goes on, nothing is spent, and no row is left open", async function () {
      this.timeout(90000);
      await reset();
      const pending = cast(caster);
      const prompt = await until(() => promptFor(hunter), "the GM's Spell Lock prompt");
      await prompt.close();
      const card = await pending;
      assert.ok(card, `the cast was refused after the prompt was closed; rows ${describeRows(caster)}`);
      made.push(card);
      assert.equal(usesOf(hunter), 1, "a closed prompt spent the Felhunter's use");
      assert.deepEqual(openRows(caster), [], `a row was left open: ${describeRows(caster)}`);
    });

    it("a token moved while the prompt is open (a Blink): the cast is refused in words, no row is left open, and the next cast opens at once", async function () {
      this.timeout(120000);
      await reset();
      const name = spellOf(caster).name;
      const first = await saidDuring(async () => {
        const pending = cast(caster);
        const prompt = await until(() => promptFor(hunter), "the GM's Spell Lock prompt");
        await nudge(walkerTok);
        await prompt.close();
        return pending;
      });
      const rowsAfterFirst = describeRows(caster);
      const openAfterFirst = openRows(caster);
      // The lead's report: the next cast was refused as Reconcile for three minutes. Its prompt is closed if it opens.
      const next = await saidDuring(() => castClosing(caster, hunter));
      const story = `first cast said ${JSON.stringify(first.said)} and left rows ${rowsAfterFirst}; the next cast `
        + `${next.result ? "went on" : "was refused"} and said ${JSON.stringify(next.said)}`;
      if (next.result) made.push(next.result);
      assert.notOk(first.result, `the cast went on although the scene moved under the GM's prompt (${story})`);
      assert.deepEqual(openAfterFirst, [], `the refused cast left its row open (${story})`);
      assert.notInclude(next.said, game.i18n.format("AZEROTH.Cast.Window.Reconcile", { name }), `the next cast was refused as Reconcile (${story})`);
      assert.ok(next.result, `the next cast was refused (${story})`);
      assert.include(first.said, game.i18n.format("AZEROTH.Cast.Window.SceneChanged", { name }), `the refusal did not say the scene moved (${story})`);
      assert.equal(usesOf(hunter), 1, "the refused cast spent the Felhunter's use");
    });

    it("a Spell Lock paid before the scene moved is given back once, and its receipt says so", async function () {
      this.timeout(120000);
      await reset();
      await secondTok.update({ x: 600, y: 600 }, { animate: false });
      await until(() => secondTok.x === 600, "the second Felhunter in reach");
      // **WHICHEVER FELHUNTER IS ASKED FIRST PAYS** (TRIAGE-1): the collector asks the reactors in the scene's
      // own token order (`effects/spell-lock-reactions.mjs#collectSpellLockReactions`), which this test does not
      // set - a run found the second Felhunter first in `scene.tokens` and its prompt open while the test waited
      // on the first's. Nothing in D-2239 names an order; the case is the refund, so the one asked first pays
      // and the other is the one that never answers.
      let payer = null, bystander = null;
      const result = await saidDuring(async () => {
        let settled = false;
        const pending = cast(caster).finally(() => { settled = true; });
        await until(() => settled || promptFor(hunter) || promptFor(second), "the first Felhunter's prompt");
        [payer, bystander] = promptFor(hunter) ? [hunter, second] : promptFor(second) ? [second, hunter] : [null, null];
        const first = payer ? promptFor(payer) : null;
        if (!first) return { early: await pending };
        first.element.querySelector("select[name=choice]").value = "1";
        first.element.querySelector('button[data-action="choose"]').click();
        await until(() => usesOf(payer) === 0, "the first Felhunter's Spell Lock paid");
        const other = await until(() => promptFor(bystander), "the second Felhunter's prompt");
        await nudge(walkerTok);
        await other.close();
        return pending;
      });
      assert.notOk(result.result?.early !== undefined, `the cast settled before the first Felhunter was asked: ${JSON.stringify(result.said)}; rows ${describeRows(caster)}`);
      assert.notOk(result.result, "the cast went on although the scene moved");
      const row = rowsOf(caster).at(-1);
      assert.equal(row?.stage, "cancelled", `the abandoned row is not cancelled: ${describeRows(caster)}`);
      await until(() => usesOf(payer) === 1, "the paid Spell Lock's use given back");
      const receipt = receiptOf(payer, row.castId);
      assert.equal(receipt?.stage, "refunded", `the receipt was not marked refunded: ${JSON.stringify(receipt)}`);
      assert.deepEqual(row.aftermath.map(a => a.stage), ["refunded"]);
      assert.equal(usesOf(bystander), 1, "the Felhunter that never answered spent its use");
      // Nothing gives it twice: a further cast leaves the first Felhunter's use where it is.
      await sleep(300);
      assert.equal(usesOf(payer), 1);
    });

    it("the caster's own collecting row with no live collector is closed by its next cast; another requester's still refuses in words", async function () {
      this.timeout(90000);
      await reset();
      const name = spellOf(loner).name;
      const dead = castId => ({ castId, casterUuid: loner.uuid, requesterId: game.user.id, stage: "collecting",
        claims: [], banes: null, aftermath: [], at: Number(game.time?.serverTime) || Date.now() });
      await loner.setFlag(SCOPE, SPELL_LOCK_WINDOWS, [dead("ZZdeadCollect001")]);
      const own = await saidDuring(() => cast(loner));
      assert.ok(own.result, `the caster's own dead row still refused the cast: ${JSON.stringify(own.said)}`);
      made.push(own.result);
      assert.equal(rowsOf(loner).find(r => r.castId === "ZZdeadCollect001")?.stage, "cancelled", `the dead row was not closed: ${describeRows(loner)}`);

      await loner.setFlag(SCOPE, SPELL_LOCK_WINDOWS, [{ ...dead("ZZotherCollect01"), requesterId: "ZZsomebodyElse1" }]);
      const theirs = await saidDuring(() => cast(loner));
      assert.notOk(theirs.result, "another requester's open row was closed by this caster's cast");
      assert.include(theirs.said, game.i18n.format("AZEROTH.Cast.Window.Reconcile", { name }));
      await loner.setFlag(SCOPE, SPELL_LOCK_WINDOWS, []);
    });
  });
}
