/**
 * **THE VOIDCALLER'S SPELLS, THROUGH THE REAL CONTROLS** (07 §14, *Restricted Voidcaller*; the three-classes plan,
 * VC-C). Every cast is the sheet's own Cast with its dialog skipped; every Resist is the card's own button in the chat
 * log; dice are pinned through `fixtures.mjs#pinDie`. The pure laws and the census are
 * `module/rules/voidcaller-spells.test.mjs`.
 *
 * Run alone with `QUENCH_BATCH=azeroth-rpg.voidcaller-spells`. The global setup rebuilds the packs from `packs-src/`.
 */

import { cleanup, made, makeCharacter, makeNpc, pinDie, quietScrollingText } from "./fixtures.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";
import { sceneWith, tokenOf, until } from "./quench-chronomancer-common.mjs";
import { bankMana, cast, castOk, creature, placeAt, resist } from "./quench-necromancer-spells.mjs";
import { FALSE_FRIEND_FLAG, HALF_ONLY_FLAG, VC_OWN_SPELLS, halfOnlyTurn, readMindless } from "../rules/voidcaller-spells.mjs";
import { SPELL_ESCAPE, SPELL_ESCAPE_FLAG } from "../rules/escapes.mjs";
import { fightWith, nextTurnUntil, pressCard } from "./quench-chronomancer-common.mjs";
import { VC_STATE } from "../rules/voidcaller-spell-states.mjs";
import { npcAttackWithDialog } from "../applications/actions.mjs";
import { dhRevealTo, clearRevealCache } from "../effects/demon-hunter-sight.mjs";

const SCOPE = "azeroth-rpg";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const statusOf = (actor, id) => (actor.effects ?? []).find(e => [...(e.statuses ?? [])].includes(id)) ?? null;
const flagged = (actor, key) => (actor.effects ?? []).find(e => e.flags?.[SCOPE]?.[key]) ?? null;

/**
 * The class's 28 spells off the pack. A compendium query on a dotted key (`system.identifier__in`) matches nothing, so
 * the index is read with the identifier and the documents fetched by id (the Spellbreaker batch's `sbPackSpells`).
 */
export async function vcPackSpells() {
  const spells = game.packs.get("azeroth-rpg.spells");
  const index = await spells.getIndex({ fields: ["system.identifier"] });
  const ids = [...index].filter(e => VC_OWN_SPELLS.includes(e.system?.identifier)).map(e => e._id);
  return ids.length ? spells.getDocuments({ _id__in: ids }) : [];
}

/** The level a Voidcaller reaches a spell of this tier at (tier 5 is outside the cast cap and is found). */
const LEVEL_FOR_TIER = Object.freeze({ 1: 1, 2: 5, 3: 11, 4: 16, 5: 16 });

/** A Human Voidcaller at a level, these spells known, its Mana full. */
async function voidcaller(name, { level = 1, spells = [] } = {}) {
  const actor = await makeCharacter({ name, classes: [["Voidcaller", level]], race: "Human", spells, abilities: { cha: 18, con: 14, dex: 14, wis: 12 } });
  await until(() => actor.poolSnapshot().some(p => p.kind === "power" && p.max > 0), "the Voidcaller's Mana");
  await bankMana(actor);
  return actor;
}

/** A Bandit (a creature with a mind) and a Clockwork Gnome (14's *Mindless*). */
const bandit = name => creature("Bandit", name, { hp: 60 });
async function gnome(name) {
  const npc = await makeNpc("Clockwork Gnome");
  await npc.update({ name: `ZZ ${name}`, "prototypeToken.name": `ZZ ${name}`, "system.health.max": 60, "system.health.value": 60 });
  return npc;
}

/** A board press at a canvas point: what a pick waits for (quench-area-sustain's shape). */
function pressBoard(point) {
  const client = canvas.clientCoordinatesFromCanvas(point);
  canvas.app.view.dispatchEvent(new PointerEvent("pointerdown", {
    clientX: client.x, clientY: client.y, button: 0, buttons: 1,
    pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true, cancelable: true
  }));
}
const pickActive = () => game.system.azeroth.canvas.pickState()?.active === true;

/** A cast step: Lure of the Deep's point, pressed on the board at this x on the target's row (also the animation batch's). */
export function lurePick(foe, x) {
  return async () => {
    await until(pickActive, "Lure of the Deep's point pick", 15000);
    await sleep(300);
    const t = tokenOf(foe);
    pressBoard({ x, y: t.y + 50 });
    await until(() => !pickActive(), "the point taken", 10000);
  };
}

/** The card's Apply for the creatures it names (or the caster's own, `self`). */
async function applyCard(card, { self = false } = {}) {
  const p = await pressCard(card, self ? '[data-action="applySpellEffect"][data-self]' : '[data-action="applySpellEffect"]:not([data-self])');
  await p.release();
}


/** The warnings said while `fn` runs, with its value. */
async function saying(fn) {
  const warned = [];
  const original = ui.notifications.warn.bind(ui.notifications);
  ui.notifications.warn = (msg, ...rest) => { warned.push(String(msg)); return original(msg, ...rest); };
  try { return { value: await fn(), warned }; } finally { ui.notifications.warn = original; }
}
const health = actor => actor.system?.health?.value ?? 0;
/** The token DOCUMENT on the viewed scene (its sight, its flags and `hidden` are the document's, not the placeable's). */
const docOf = actor => tokenOf(actor)?.document ?? null;
/**
 * The creature's first attack row, made at `target` through the NPC door with the dialog skipped and the die pinned:
 * the attack cards it posted, and the warnings said.
 */
async function attackAt(attacker, target) {
  canvas.tokens.setTargets([tokenOf(target).id]);
  const before = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
  await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
  const unpin = pinDie(15);
  const cards = [];
  const hookId = Hooks.on("createChatMessage", m => { if (m.speaker?.actor === attacker.id && m.flags?.[SCOPE]?.kind === "attack") { cards.push(m); made.push(m); } });
  try {
    const { warned } = await saying(() => npcAttackWithDialog(attacker, 0));
    await sleep(800);
    return { cards, warned };
  } finally {
    Hooks.off("createChatMessage", hookId);
    unpin();
    canvas.tokens.setTargets([]);
    await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, before);
  }
}
/** The next chat message that passes `test`. */
function untilHook2(test, ms = 30000) {
  return new Promise((resolve, reject) => {
    const id = Hooks.on("createChatMessage", m => { if (test(m)) { Hooks.off("createChatMessage", id); resolve(m); } });
    setTimeout(() => { Hooks.off("createChatMessage", id); reject(new Error("no such chat message")); }, ms);
  });
}
const state = (actor, key) => (actor.effects ?? []).find(e => e.flags?.[SCOPE]?.[key]) ?? null;

export function voidcallerSpellsBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("The Voidcaller's spells (07 §14; the three-classes plan, VC-C)", function () {
    let restoreText = null;
    let heldDialog = null;
    let pack = [];

    before(async function () {
      this.timeout(120000);
      pack = await vcPackSpells();
      if (pack.length !== VC_OWN_SPELLS.length) throw new Error(`the spells pack holds ${pack.length} of the Voidcaller's 28: run packs:parse and rebuild the packs`);
      heldDialog = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      restoreText = await quietScrollingText();
    });

    after(async function () {
      this.timeout(180000);
      const restore = async (what, fn) => { try { await fn(); } catch (err) { console.warn(`azeroth-rpg | voidcaller-spells teardown (${what}): ${err?.message ?? err}`); } };
      await restore("the selection", () => canvas?.tokens?.setTargets?.([]));
      await restore("the windows", async () => {
        for (const app of [...foundry.applications.instances.values()]) {
          const id = String(app.id ?? "");
          if (id.startsWith("azeroth-roll-") || id.startsWith("azeroth-choose-")) await app.close().catch(() => {});
        }
      });
      await restore("the roll dialog", () => game.settings.set(SCOPE, ROLL_DIALOG_SETTING, heldDialog));
      await restore("the fights", async () => { for (const doc of made.filter(d => d instanceof Combat && game.combats.has(d.id))) await doc.delete(); });
      await restore("the scenes", async () => { for (const doc of made.filter(d => d instanceof Scene && game.scenes.has(d.id))) await doc.delete(); });
      await cleanup();
      await restoreText?.();
    });

    /* ---- one case a spell: the sheet's Cast posts the card, carrying the Voidcaller's plan ---- */
    for (const id of VC_OWN_SPELLS) {
      it(`${id}: the sheet's Cast posts a successful card carrying the Voidcaller's plan`, async function () {
        this.timeout(120000);
        const spell = pack.find(s => s.system.identifier === id);
        const vc = await voidcaller(`ZZ VC ${spell.name}`, { level: LEVEL_FOR_TIER[spell.system.tier] ?? 16, spells: [spell.name] });
        const foe = await bandit(`VC ${spell.name} Foe`);
        await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: foe, x: 1300, y: 1000, side: "hostile" }]);
        const aimed = /^One creature\b/.test(spell.system.target);
        // Lure of the Deep asks for its point on the board before anything is paid (VC-C2).
        const steps = id === "lure-of-the-deep" ? [lurePick(foe, 1500)] : [];
        const card = await castOk(vc, spell.name, { targets: aimed ? [foe] : [], steps });
        assert.ok(card.flags[SCOPE].voidcallerSpell, `${spell.name}'s card carries the Voidcaller's plan`);
        assert.equal(card.flags[SCOPE].voidcallerSpell.mindless ?? null, readMindless(spell.system.effect), "the mindless clause is the entry's");
      });
    }

    /* ---- the doors ---- */
    it("Unsound Word: a failed Spirit Test leaves a minded creature Frightened, and a mindless one takes the damage and nothing else", async function () {
      this.timeout(150000);
      const vc = await voidcaller("ZZ VC Unsound", { spells: ["Unsound Word"] });
      const foe = await bandit("VC Unsound Foe");
      const machine = await gnome("VC Unsound Gnome");
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: foe, x: 1300, y: 1000, side: "hostile" }, { actor: machine, x: 1000, y: 1300, side: "hostile" }]);
      const card = await castOk(vc, "Unsound Word", { targets: [foe] });
      assert.equal(card.flags[SCOPE].voidcallerSpell.mindless, "damage", "the entry's *takes the damage and nothing else*");
      await resist(card, 0, 1);
      await until(() => statusOf(foe, "frightened"), "the Bandit Frightened");
      await bankMana(vc);
      const second = await castOk(vc, "Unsound Word", { targets: [machine] });
      await resist(second, 0, 1);
      await sleep(1500);
      assert.equal(statusOf(machine, "frightened"), null, "the Clockwork Gnome has no mind and is not Frightened");
    });

    it("Gnawing Whisper: a failure lays a tick carrier with its own repeat Test; a mindless creature is unaffected", async function () {
      this.timeout(150000);
      const vc = await voidcaller("ZZ VC Gnaw", { spells: ["Gnawing Whisper"] });
      const foe = await bandit("VC Gnaw Foe");
      const machine = await gnome("VC Gnaw Gnome");
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: foe, x: 1300, y: 1000, side: "hostile" }, { actor: machine, x: 1000, y: 1300, side: "hostile" }]);
      const card = await castOk(vc, "Gnawing Whisper", { targets: [foe] });
      assert.ok(!document.querySelector(`[data-message-id="${card.id}"] [data-action="applyDamage"]`), "the card deals nothing at the cast");
      await resist(card, 0, 1);
      const carrier = await until(() => flagged(foe, "tick"), "the gnawing tick on the Bandit");
      assert.equal(carrier.flags[SCOPE].tick.amount, 2, "2 Shadow at each of its turns");
      assert.equal(carrier.flags[SCOPE].escape?.condition, SPELL_ESCAPE, "the repeat Test rides the carrier");
      assert.ok(carrier.flags[SCOPE][SPELL_ESCAPE_FLAG], "the carrier names the spell its escape ends");
      await bankMana(vc);
      const second = await castOk(vc, "Gnawing Whisper", { targets: [machine] });
      await resist(second, 0, 1);
      await sleep(1500);
      assert.equal(flagged(machine, "tick"), null, "a creature with no mind is unaffected");
    });

    it("Clutching Dark: a failure leaves the creature Entangled and pulls it toward the caster", async function () {
      this.timeout(150000);
      const vc = await voidcaller("ZZ VC Clutch", { spells: ["Clutching Dark"] });
      const foe = await bandit("VC Clutch Foe");
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: foe, x: 1500, y: 1000, side: "hostile" }]);
      const startX = tokenOf(foe).x;
      const card = await castOk(vc, "Clutching Dark", { targets: [foe] });
      await resist(card, 0, 1);
      await until(() => statusOf(foe, "entangled"), "the Bandit Entangled");
      await until(() => tokenOf(foe).x < startX, "the Bandit pulled toward the caster", 20000);
    });

    it("False Friend: a failure Charms the creature, and the Charmed names the caster for the Boon", async function () {
      this.timeout(150000);
      const vc = await voidcaller("ZZ VC Friend", { spells: ["False Friend"] });
      const foe = await bandit("VC Friend Foe");
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: foe, x: 1300, y: 1000, side: "hostile" }]);
      const card = await castOk(vc, "False Friend", { targets: [foe] });
      await resist(card, 0, 1);
      const charmed = await until(() => {
        const e = statusOf(foe, "charmed");
        return e?.flags?.[SCOPE]?.[FALSE_FRIEND_FLAG] ? e : null;
      }, "the Charmed carrying False Friend's mark");
      assert.equal(charmed.flags[SCOPE][FALSE_FRIEND_FLAG].by, vc.uuid, "the Boon is the caster's");
    });

    it("Voice That Breaks: a failure marks the creature to take one Half-Action on its next turn", async function () {
      this.timeout(150000);
      const vc = await voidcaller("ZZ VC Voice", { level: 5, spells: ["Voice That Breaks"] });
      const foe = await bandit("VC Voice Foe");
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: foe, x: 1300, y: 1000, side: "hostile" }]);
      const card = await castOk(vc, "Voice That Breaks", { targets: [foe] });
      await resist(card, 0, 1);
      const mark = await until(() => flagged(foe, HALF_ONLY_FLAG), "the mark on the Bandit");
      assert.equal(mark.flags[SCOPE][HALF_ONLY_FLAG].by, vc.uuid);
      assert.equal(halfOnlyTurn(foe.effects.contents, null), 1, "its next turn opens with one Half-Action");
    });

    it("Breaking Point: a failure Stuns a creature already Frightened of the caster, and no other", async function () {
      this.timeout(180000);
      const vc = await voidcaller("ZZ VC Break", { level: 11, spells: ["Unsound Word", "Breaking Point"] });
      const scared = await bandit("VC Break Scared");
      const calm = await bandit("VC Break Calm");
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: scared, x: 1300, y: 1000, side: "hostile" }, { actor: calm, x: 1000, y: 1300, side: "hostile" }]);
      const word = await castOk(vc, "Unsound Word", { targets: [scared] });
      await resist(word, 0, 1);
      await until(() => statusOf(scared, "frightened"), "the first Bandit Frightened");
      await bankMana(vc);
      const breaking = await castOk(vc, "Breaking Point", { targets: [scared] });
      await resist(breaking, 0, 1);
      await until(() => statusOf(scared, "stunned"), "the Frightened Bandit Stunned");
      await bankMana(vc);
      const other = await castOk(vc, "Breaking Point", { targets: [calm] });
      await resist(other, 0, 1);
      await sleep(1500);
      assert.equal(statusOf(calm, "stunned"), null, "a creature not Frightened of the caster is not Stunned");
    });

    it("Drowning Dark: a failure Entangles the creature, with 4 Shadow at each of its turns riding the Entangled", async function () {
      this.timeout(150000);
      const vc = await voidcaller("ZZ VC Drown", { level: 11, spells: ["Drowning Dark"] });
      const foe = await bandit("VC Drown Foe");
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: foe, x: 1300, y: 1000, side: "hostile" }]);
      const card = await castOk(vc, "Drowning Dark", { targets: [foe] });
      await resist(card, 0, 1);
      const held = await until(() => {
        const e = statusOf(foe, "entangled");
        return e?.flags?.[SCOPE]?.tick ? e : null;
      }, "the Entangled carrying the tick");
      assert.equal(held.flags[SCOPE].tick.amount, 4);
      assert.equal(held.flags[SCOPE].escape?.condition, "entangled", "the repeat Test ends the Entangled");
    });

    it("Pall of Whispers, The Deep Rises and Gaze of C'Thun ask no Test at the cast: each creature's Test is the area's, at its turn", async function () {
      this.timeout(180000);
      const vc = await voidcaller("ZZ VC Areas", { level: 16, spells: ["Pall of Whispers", "The Deep Rises", "Gaze of C'Thun"] });
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }]);
      for (const name of ["Pall of Whispers", "The Deep Rises", "Gaze of C'Thun"]) {
        await bankMana(vc);
        const card = await castOk(vc, name);
        assert.ok(!document.querySelector(`[data-message-id="${card.id}"] [data-action="resistTest"]`), `${name}'s card asks no Test at the cast`);
        assert.ok(!document.querySelector(`[data-message-id="${card.id}"] [data-action="applyDamage"]`), `${name}'s card deals nothing at the cast`);
        const item = vc.items.find(i => i.name === name);
        assert.equal(item.system.areaTick.checks?.[0]?.on, "turn", `${name}'s Test is at each creature's turn`);
      }
    });

    /* ---- the state spells (VC-C2) ---- */
    it("Riot of Voices: a failure binds its next turn to one attack at the nearest creature and no other action", async function () {
      this.timeout(240000);
      const vc = await voidcaller("ZZ VC Riot", { level: 11, spells: ["Riot of Voices"] });
      const foe = await bandit("VC Riot Foe");
      const far = await bandit("VC Riot Far");
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: foe, x: 1300, y: 1000, side: "hostile" }, { actor: far, x: 1900, y: 1000, side: "hostile" }]);
      const card = await castOk(vc, "Riot of Voices", { targets: [foe] });
      await resist(card, 0, 1);
      const mark = await until(() => state(foe, VC_STATE.compelled), "the compelled mark on the Bandit");
      assert.equal(mark.flags[SCOPE][VC_STATE.compelled].mode, "only");
      const combat = await fightWith([vc, foe, far]);
      await nextTurnUntil(foe, combat);
      const other = await saying(() => game.system.azeroth.workflows.spendTurnBudget(foe, "half"));
      assert.equal(other.value, false, "no other action on its turn");
      assert.ok(other.warned.some(w => w.includes(foe.name)), `refused in words: ${other.warned.join(" | ")}`);
      const wrong = await attackAt(foe, far);
      assert.equal(wrong.cards.length, 0, "an attack at a creature that is not the nearest is refused");
      assert.ok(wrong.warned.some(w => w.includes(vc.name)), `the refusal names the nearest: ${wrong.warned.join(" | ")}`);
      const right = await attackAt(foe, vc);
      assert.equal(right.cards.length, 1, `the attack at the nearest creature is made: ${right.warned.join(" | ")}`);
      const again = await attackAt(foe, vc);
      assert.equal(again.cards.length, 0, "a second attack is refused");
    });

    it("Gibbering Chorus: a failure binds only its first Attack Test to the nearest creature", async function () {
      this.timeout(240000);
      const vc = await voidcaller("ZZ VC Chorus", { level: 5, spells: ["Gibbering Chorus"] });
      const foe = await bandit("VC Chorus Foe");
      const far = await bandit("VC Chorus Far");
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: foe, x: 1300, y: 1000, side: "hostile" }, { actor: far, x: 1900, y: 1000, side: "hostile" }]);
      const card = await castOk(vc, "Gibbering Chorus", { targets: [foe] });
      await resist(card, 0, 1);
      const mark = await until(() => state(foe, VC_STATE.compelled), "the compelled mark");
      assert.equal(mark.flags[SCOPE][VC_STATE.compelled].mode, "first");
      const combat = await fightWith([vc, foe, far]);
      await nextTurnUntil(foe, combat);
      const wrong = await attackAt(foe, far);
      assert.equal(wrong.cards.length, 0, "the first attack at anyone but the nearest is refused");
      const right = await attackAt(foe, vc);
      assert.equal(right.cards.length, 1, `the first attack at the nearest is made: ${right.warned.join(" | ")}`);
      await until(() => state(foe, VC_STATE.compelled)?.flags?.[SCOPE]?.[VC_STATE.compelled]?.spent === true, "the mark spent");
      const second = await attackAt(foe, far);
      assert.equal(second.cards.length, 1, `its second attack is its own: ${second.warned.join(" | ")}`);
    });

    it("Madness of Yogg-Saron: a failure lays the compulsion for the minute, ended by its repeat Test", async function () {
      this.timeout(150000);
      const vc = await voidcaller("ZZ VC Madness", { level: 16, spells: ["Madness of Yogg-Saron"] });
      const foe = await bandit("VC Madness Foe");
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: foe, x: 1300, y: 1000, side: "hostile" }]);
      const card = await castOk(vc, "Madness of Yogg-Saron", { targets: [foe] });
      await resist(card, 0, 1);
      const carrier = await until(() => state(foe, VC_STATE.compelled), "the madness on the Bandit");
      assert.equal(carrier.flags[SCOPE][VC_STATE.compelled].mode, "only");
      assert.equal(carrier.flags[SCOPE].escape?.condition, SPELL_ESCAPE, "its repeat Test rides the carrier");
      assert.equal(carrier.flags[SCOPE].identifier, "madness-of-yogg-saron", "the carrier is the spell's, for its loop");
      assert.ok(carrier.flags[SCOPE].cast, "and names its cast");
    });

    it("Night Terror: a failure spoils the next Long Rest once, and refuses a second dream and a creature that does not sleep", async function () {
      this.timeout(200000);
      const vc = await voidcaller("ZZ VC Terror", { level: 5, spells: ["Night Terror"] });
      const foe = await bandit("VC Terror Foe");
      const dead = await creature("Plagued Ghoul", "VC Terror Ghoul", { hp: 40 });
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: foe, x: 1300, y: 1000, side: "hostile" }, { actor: dead, x: 1000, y: 1300, side: "hostile" }]);
      const card = await castOk(vc, "Night Terror", { targets: [foe] });
      await resist(card, 0, 1);
      await until(() => state(foe, VC_STATE.nightTerror), "the dream on the Bandit");
      await bankMana(vc);
      const again = await cast(vc, "Night Terror", { targets: [foe], ms: 6000 });
      assert.ok(!again?.flags, "a second dream before its Long Rest is refused");
      const sleepless = await cast(vc, "Night Terror", { targets: [dead], ms: 6000 });
      assert.ok(!sleepless?.flags, "a creature that does not sleep is refused");
      await foe.update({ "system.health.value": 20 });
      await foe.longRest();
      assert.equal(health(foe), 20, "the spoiled Long Rest restored no Health");
      assert.equal(state(foe, VC_STATE.nightTerror), null, "the dream is spent by the rest");
      await foe.longRest();
      assert.ok(health(foe) > 20, "the next Long Rest is its own");
    });

    it("Lure of the Deep: a failure spends its next turn walking toward the point, bars its Reaction, and damage ends it", async function () {
      this.timeout(240000);
      const vc = await voidcaller("ZZ VC Lure", { level: 5, spells: ["Lure of the Deep"] });
      const foe = await bandit("VC Lure Foe");
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: foe, x: 1300, y: 1000, side: "hostile" }]);
      const card = await castOk(vc, "Lure of the Deep", { targets: [foe], steps: [lurePick(foe, 1950)] });
      assert.ok(card.flags[SCOPE].voidcallerSpell.lure, "the card carries the point");
      await resist(card, 0, 1);
      const lured = await until(() => state(foe, VC_STATE.lure), "the lure on the Bandit");
      assert.equal(lured.flags[SCOPE].vcBar?.reaction, true, "no Reaction until its turn ends");
      assert.equal(lured.flags[SCOPE].endsOnDamage, true, "damage ends it");
      const startX = tokenOf(foe).x;
      const combat = await fightWith([vc, foe]);
      await nextTurnUntil(foe, combat);
      await until(() => tokenOf(foe).x > startX, "the Bandit walked toward the point", 20000);
      await foe.applyDamage(2, { type: "physical", attack: false });
      await until(() => !state(foe, VC_STATE.lure), "the lure ended by the damage");
    });

    it("Hollow Calm: no Frightened from another creature, and Devouring Dark ends the Calm on a creature in its area", async function () {
      this.timeout(300000);
      const vc = await voidcaller("ZZ VC Calm", { level: 11, spells: ["Hollow Calm", "Devouring Dark"] });
      const friend = await bandit("VC Calm Friend");
      const other = await voidcaller("ZZ VC Calm Other", { spells: ["Unsound Word"] });
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: friend, x: 1300, y: 1000 }, { actor: other, x: 1600, y: 1000, side: "hostile" }]);
      const calm = await castOk(vc, "Hollow Calm", { targets: [friend] });
      await applyCard(calm);
      await until(() => friend.effects.find(e => e.flags?.[SCOPE]?.identifier === "hollow-calm"), "the Calm on the friend");
      const word = await castOk(other, "Unsound Word", { targets: [friend] });
      await resist(word, 0, 1);
      await sleep(1500);
      assert.equal(statusOf(friend, "frightened"), null, "Hollow Calm refuses a Frightened from anyone but its caster");
      await bankMana(vc);
      const dark = await castOk(vc, "Devouring Dark");
      const t = tokenOf(friend);
      await placeAt(dark, { x: t.x + 50, y: t.y + 50 });
      await until(() => !friend.effects.find(e => e.flags?.[SCOPE]?.identifier === "hollow-calm"), "Devouring Dark ended the Calm", 20000);
      await until(() => game.messages.contents.some(m => m.flags?.[SCOPE]?.kind === "vcDevour" && (m.flags[SCOPE].ended ?? []).includes("Hollow Calm")), "the names of what it ended");
    });

    it("Devouring Dark in a fight at a full Murmur pool: the gain past the cap is lost and Brimming asks its Test (FIX-2 M2)", async function () {
      this.timeout(300000);
      const vc = await voidcaller("ZZ VC Brim Dark", { level: 11, spells: ["Hollow Calm", "Devouring Dark"] });
      const friend = await bandit("VC Brim Dark Friend");
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: friend, x: 1300, y: 1000 }]);
      const calm = await castOk(vc, "Hollow Calm", { targets: [friend] });
      await applyCard(calm);
      await until(() => friend.effects.find(e => e.flags?.[SCOPE]?.identifier === "hollow-calm"), "the Calm on the friend");
      const combat = await fightWith([vc, friend]);
      await nextTurnUntil(vc, combat);
      await bankMana(vc);
      const murmur = () => vc.poolSnapshot().find(p => p.kind === "momentum" && p.name === "murmur") ?? null;
      const pool = murmur();
      assert.ok(pool?.max > 0, "the Voidcaller holds a Murmur pool");
      await vc.updatePool({ itemId: pool.itemId, kind: "momentum", value: pool.max }, {}, { murmurGain: "hand" });
      await until(() => murmur()?.value === pool.max, "a full Murmur pool");
      const asked = untilHook2(m => m.flags?.[SCOPE]?.purpose === "vcBrimming" && m.flags?.[SCOPE]?.actorUuid === vc.uuid, 60000).catch(() => null);
      const dark = await castOk(vc, "Devouring Dark");
      const t = tokenOf(friend);
      await placeAt(dark, { x: t.x + 50, y: t.y + 50 });
      // This caster's own card: the earlier Hollow Calm case posted one too, out of a fight.
      const devoured = await until(() => game.messages.contents.find(m => m.flags?.[SCOPE]?.kind === "vcDevour" && m.speaker?.actor === vc.id && (m.flags[SCOPE].ended ?? []).includes("Hollow Calm")) ?? null, "Devouring Dark ended the Calm", 20000);
      assert.ok(devoured.flags[SCOPE].murmur >= 1, "a Murmur gained in the fight for what it ended");
      const prompt = await asked;
      assert.ok(prompt, "the Brimming Test asked off Devouring Dark's spilled gain");
      assert.equal(murmur()?.value, pool.max, "the gain past the cap is lost");
    });

    it("Lidless Watch: its Apply opens the token's sight all round and in the dark, and the end of the Sustain puts it back", async function () {
      this.timeout(150000);
      const vc = await voidcaller("ZZ VC Lidless", { spells: ["Lidless Watch"] });
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }]);
      const before = { range: docOf(vc).sight.range, angle: docOf(vc).sight.angle };
      const card = await castOk(vc, "Lidless Watch");
      if (!vc.effects.find(e => e.flags?.[SCOPE]?.identifier === "lidless-watch")) await applyCard(card, { self: true });
      await until(() => docOf(vc).getFlag(SCOPE, VC_STATE.lidless), "the sight's mark on the token");
      assert.ok(docOf(vc).sight.range >= 30, "it sees 30 feet in the dark");
      assert.equal(docOf(vc).sight.angle, 360, "and in every direction");
      await game.system.azeroth.workflows.endSustain({ actor: vc, cast: card.flags[SCOPE].cast });
      await until(() => !docOf(vc).getFlag(SCOPE, VC_STATE.lidless), "the sight put back");
      assert.equal(docOf(vc).sight.range, before.range, "its range as it was");
    });

    it("Gaze of C'Thun: the caster and its allies see an invisible creature standing in the area", async function () {
      this.timeout(200000);
      const vc = await voidcaller("ZZ VC Gaze", { level: 16, spells: ["Gaze of C'Thun"] });
      const friend = await bandit("VC Gaze Friend");
      const foe = await bandit("VC Gaze Foe");
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: friend, x: 1000, y: 1300 }, { actor: foe, x: 1600, y: 1000, side: "hostile" }]);
      await foe.toggleStatusEffect(CONFIG.specialStatusEffects.INVISIBLE, { active: true });
      const card = await castOk(vc, "Gaze of C'Thun");
      await placeAt(card, { x: 1650, y: 1050 });
      await until(() => canvas.scene.regions.find(r => r.flags?.[SCOPE]?.identifier === "gaze-of-cthun"), "the Gaze placed");
      clearRevealCache();
      const seers = dhRevealTo(foe, tokenOf(foe));
      assert.include(seers, vc.uuid, "the caster sees it");
      assert.include(seers, friend.uuid, "an ally sees it");
      assert.notInclude(seers, foe.uuid, "the creature is no ally of the caster");
    });

    it("N'Zoth's Maw: a failure sinks it - no turn, 8 Shadow at its turn's end - and it returns Prone when the Maw ends", async function () {
      this.timeout(240000);
      const vc = await voidcaller("ZZ VC Maw", { level: 16, spells: ["N'Zoth's Maw"] });
      const foe = await bandit("VC Maw Foe");
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: foe, x: 1300, y: 1000, side: "hostile" }]);
      const card = await castOk(vc, "N'Zoth's Maw", { targets: [foe] });
      await resist(card, 0, 1);
      const carrier = await until(() => state(foe, VC_STATE.maw), "the Maw on the Bandit");
      assert.equal(carrier.flags[SCOPE].identifier, "nzoths-maw", "the carrier is the spell's, for its loop");
      await until(() => docOf(foe)?.hidden === true, "the Bandit sunk out of sight");
      const combat = await fightWith([vc, foe]);
      const mine = await nextTurnUntil(foe, combat);
      await until(() => (mine.budget?.halfActions ?? 2) === 0, "its turn lost under the ground", 20000);
      const before = health(foe);
      await nextTurnUntil(vc, combat);
      await until(() => health(foe) < before, "8 Shadow at the end of its turn", 20000);
      assert.equal(before - health(foe), 8, "exactly 8");
      await foe.deleteEmbeddedDocuments("ActiveEffect", [state(foe, VC_STATE.maw).id]);
      await until(() => docOf(foe)?.hidden === false, "the Bandit returned");
      await until(() => statusOf(foe, "prone"), "Prone");
    });

    // **O-917, CLOSED** (VC-C3): *no creature can see, target or affect it* - every door asks `effects/maw-shield.mjs`.
    it("N'Zoth's Maw: under the ground no target, attack, spell, area, Apply, condition or push reaches it - and once it returns, a blow lands again", async function () {
      this.timeout(360000);
      const MAW_WORDS = /no creature can see, target or affect it/;
      const vc = await voidcaller("ZZ VC Maw Shield", { level: 16, spells: ["N'Zoth's Maw", "Mind Blast", "The Ground Opens"] });
      const foe = await bandit("VC Maw Shield Foe");
      const other = await bandit("VC Maw Shield Other");
      // The other Bandit stands beside the sunk one: in its reach for an attack, and in the same area.
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: foe, x: 1300, y: 1000, side: "hostile" }, { actor: other, x: 1400, y: 1000, side: "hostile" }]);
      const { targetSnapshots } = await import("../applications/roll-dialog.mjs");
      const { castWithDialog } = await import("../applications/actions.mjs");
      const snap = () => targetSnapshots([tokenOf(foe)]);
      const card = await castOk(vc, "N'Zoth's Maw", { targets: [foe] });
      await resist(card, 0, 1);
      await until(() => state(foe, VC_STATE.maw), "the Maw on the Bandit");
      await until(() => docOf(foe)?.hidden === true, "the Bandit sunk out of sight");
      const full = health(foe);
      const skipped = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
      const attacks = [];
      const hookId = Hooks.on("createChatMessage", m => { if (m.speaker?.actor === other.id && m.flags?.[SCOPE]?.kind === "attack") { attacks.push(m); made.push(m); } });
      try {
        // **TARGET**: a target taken on it is let go, in words.
        const targeted = await saying(() => canvas.tokens.setTargets([tokenOf(foe).id]));
        assert.ok(targeted.warned.some(w => MAW_WORDS.test(w)), `the target refused in words: ${targeted.warned.join(" | ")}`);
        await until(() => ![...game.user.targets].some(tk => tk.actor?.uuid === foe.uuid), "the target let go");

        // **ATTACK**: the creature's row at it, the target handed to the door - refused before the budget, no card.
        const unpin = pinDie(19);
        try {
          const swung = await saying(() => npcAttackWithDialog(other, 0, null, { targets: snap() }));
          assert.ok(swung.warned.some(w => MAW_WORDS.test(w)), `the attack refused in words: ${swung.warned.join(" | ")}`);
        } finally { unpin(); }
        await sleep(800);
        assert.equal(attacks.length, 0, "no attack card was posted at it");

        // **SPELL**: Mind Blast at it through the cast door - refused in words, no card, no Mana spent.
        const mana = () => vc.poolSnapshot().find(p => p.kind === "power" && p.max > 0)?.value ?? null;
        const manaBefore = mana();
        const blast = vc.items.find(i => i.type === "spell" && i.name === "Mind Blast");
        const spellCards = [];
        const castHook = Hooks.on("createChatMessage", m => { if (m.speaker?.actor === vc.id && m.flags?.[SCOPE]?.identifier === "mind-blast") { spellCards.push(m); made.push(m); } });
        try {
          const cast1 = await saying(() => castWithDialog(vc, blast, null, { targets: snap() }));
          assert.ok(cast1.warned.some(w => MAW_WORDS.test(w)), `the cast refused in words: ${cast1.warned.join(" | ")}`);
          await sleep(800);
        } finally { Hooks.off("createChatMessage", castHook); }
        assert.equal(spellCards.length, 0, "no Mind Blast card");
        assert.equal(mana(), manaBefore, "no Mana spent on a refused cast");

        // **WHAT ARRIVES ANYWAY**: a card's Apply pressed after the Maw (the damage door), a heal, a condition, an area's
        // strike and a push - nothing lands, and the Health stands.
        await foe.applyDamage(6, { by: vc, attack: false });
        const { inflictCondition } = await import("../effects/inflict.mjs");
        const laid = await inflictCondition({ victim: foe, id: "slowed", by: vc, name: foe.name });
        assert.equal(laid.landed, false, "no condition lands on it");
        assert.equal(laid.reason, "maw");
        const { strikeFromArea } = await import("../effects/area-strikes.mjs");
        const lines = await strikeFromArea({ actor: foe, caster: vc, spell: { name: "ZZ area" }, damage: { rating: 6, school: "shadow" } });
        assert.ok(lines.some(l => /does not reach it/.test(l)), `the area's line says so: ${lines.join(" | ")}`);
        const { forceMove } = await import("../effects/forced-movement.mjs");
        const pushed = await forceMove({ token: docOf(foe), from: { x: 1050, y: 1050 }, feet: 10, toward: "away", by: vc, name: foe.name });
        assert.equal(pushed.moved, false, "no push moves it");
        assert.equal(pushed.reason, "maw");
        assert.equal(health(foe), full, "its Health stands");
        assert.notOk(statusOf(foe, "slowed"), "and it is not Slowed");
      } finally {
        Hooks.off("createChatMessage", hookId);
        await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, skipped);
        canvas.tokens.setTargets([]);
      }

      // **AREA**: The Ground Opens placed over both Bandits. At the sunk one's turn start the area's 3 Shadow does not
      // land; at its turn's end only the Maw's own 8 does. The other Bandit, beside it in the area, takes the area's.
      await bankMana(vc);
      const ground = await castOk(vc, "The Ground Opens");
      await placeAt(ground, { x: 1400, y: 1050 });
      await until(() => canvas.scene.regions.find(r => r.flags?.[SCOPE]?.identifier === "the-ground-opens"), "The Ground Opens placed");
      const combat = await fightWith([vc, foe, other]);
      const mine = await nextTurnUntil(foe, combat);
      await until(() => (mine.budget?.halfActions ?? 2) === 0, "its turn lost under the ground", 20000);
      await sleep(2500);
      assert.equal(health(foe), full, "the area's start-of-turn damage does not reach it");
      const otherBefore = health(other);
      await nextTurnUntil(other, combat);
      await until(() => health(foe) < full, "the Maw's own 8 Shadow at its turn's end", 20000);
      assert.equal(full - health(foe), 8, "exactly the Maw's 8: nothing of the area");
      await until(() => health(other) < otherBefore, "the other Bandit, in the area, takes its damage", 20000);
      // **HEALING**: another creature's heal does not reach it either.
      await foe.applyHealing(3, { from: vc });
      await sleep(600);
      assert.equal(health(foe), full - 8, "no other creature's healing reaches it");

      // **RETURNED**: the Maw ended, it stands again and is struck again.
      await foe.deleteEmbeddedDocuments("ActiveEffect", [state(foe, VC_STATE.maw).id]);
      await until(() => docOf(foe)?.hidden === false, "the Bandit returned");
      canvas.tokens.setTargets([tokenOf(foe).id]);
      await sleep(300);
      assert.ok([...game.user.targets].some(tk => tk.actor?.uuid === foe.uuid), "it may be targeted again");
      canvas.tokens.setTargets([]);
      const back = health(foe);
      await foe.applyDamage(6, { by: vc, attack: false });
      await until(() => health(foe) < back, "a blow lands on it again", 15000);
    });

    it("Between the Walls: each creature brought makes its Spirit Test against DC 15, and a failure gains 1 Fatigue", async function () {
      this.timeout(200000);
      const vc = await voidcaller("ZZ VC Walls", { level: 16, spells: ["Between the Walls"] });
      const friend = await voidcaller("ZZ VC Walls Friend", { spells: [] });
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: friend, x: 1100, y: 1000 }]);
      const fatigue = friend.system.fatigue ?? 0;
      const prompt = untilHook2(m => m.flags?.[SCOPE]?.purpose === "vcSpellTest" && m.flags[SCOPE].actorUuid === friend.uuid);
      await castOk(vc, "Between the Walls", { targets: [friend] });
      const card = await prompt;
      made.push(card);
      const p = await pressCard(card, 'button[data-action="resistTest"]', { face: 1 });
      try { await until(() => (friend.system.fatigue ?? 0) === fatigue + 1, "1 Fatigue on a failure", 20000); } finally { await p.release(); }
    });

    it("What the Walls Heard asks the GM, and refuses a second casting in the same place within a day", async function () {
      this.timeout(150000);
      const vc = await voidcaller("ZZ VC Heard", { level: 5, spells: ["What the Walls Heard"] });
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }]);
      const asked = untilHook2(m => m.flags?.[SCOPE]?.kind === "vcGmPrompt");
      await castOk(vc, "What the Walls Heard");
      made.push(await asked);
      await bankMana(vc);
      const again = await cast(vc, "What the Walls Heard", { ms: 6000 });
      assert.ok(!again?.flags, "a second casting here today is refused");
    });

    it("Overheard Thoughts: a failure asks the GM what the creature thought", async function () {
      this.timeout(150000);
      const vc = await voidcaller("ZZ VC Overheard", { spells: ["Overheard Thoughts"] });
      const foe = await bandit("VC Overheard Foe");
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: foe, x: 1300, y: 1000, side: "hostile" }]);
      const card = await castOk(vc, "Overheard Thoughts", { targets: [foe] });
      const asked = untilHook2(m => m.flags?.[SCOPE]?.kind === "vcGmPrompt");
      await resist(card, 0, 1);
      const prompt = await asked;
      made.push(prompt);
      assert.ok(prompt.whisper.length > 0, "only the GM sees it");
    });

    it("refuses nothing it should cast: a failed Casting Test costs the Mana and lays nothing", async function () {
      this.timeout(120000);
      const vc = await voidcaller("ZZ VC Fail", { spells: ["Unsound Word"] });
      const foe = await bandit("VC Fail Foe");
      await sceneWith([{ actor: vc, x: 1000, y: 1000 }, { actor: foe, x: 1300, y: 1000, side: "hostile" }]);
      const before = vc.poolSnapshot().find(p => p.kind === "power")?.value;
      const card = await cast(vc, "Unsound Word", { targets: [foe], face: 1 });
      assert.equal(card?.flags?.[SCOPE]?.success, false, "the Casting Test failed");
      await until(() => (vc.poolSnapshot().find(p => p.kind === "power")?.value ?? 0) < before, "the Mana spent");
      assert.ok(!document.querySelector(`[data-message-id="${card.id}"] [data-action="resistTest"]`), "a failed cast offers no Resist");
    });
  });
}
