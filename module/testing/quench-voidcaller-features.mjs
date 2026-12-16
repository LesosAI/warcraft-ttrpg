/**
 * **THE VOIDCALLER'S FEATURES, THROUGH THE REAL CONTROLS** (02 §7's Voidcaller; 10's *The Voidcaller's Void*; the
 * three-classes plan, slice VC-A): the sheet's Use, the cards' Resist and the cards' own buttons pressed with the die
 * pinned, and what landed read back off the world. Brimming at a turn's start, Listening Too Long and Unheard at a
 * Long Rest, Unspeakable on a Shadow spell's dialog, the Godstone on the Casting Test.
 *
 * Run alone with `QUENCH_BATCH=azeroth-rpg.voidcaller-features`.
 */

import { cleanup, give, makeCharacter, makeNpc, openSheet, pinDie, settle, tokenData, untilHook, warnings } from "./fixtures.mjs";
import { castFromSheet, chooser, featureNamed, nextTurnUntil, pick, pressCard, pressUse, sceneWith, until, viewFight } from "./quench-chronomancer-common.mjs";
import { BRIMMED_FLAG, EYES_FLAG, FACE_FLAG, HEARD_FLAG } from "../rules/voidcaller-features.mjs";
import { BRIMMING_FAILURES_FLAG } from "../rules/murmur.mjs";
import { LAID_BY_FLAG } from "../rules/talent-gates.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";

const SCOPE = "azeroth-rpg";
const VC_ABILITIES = { str: 10, dex: 12, con: 14, int: 10, wis: 12, cha: 16 };
const poolOf = (actor, kind, name) => actor.poolSnapshot().find(p => p.kind === kind && p.name === name) ?? null;
const murmurOf = actor => poolOf(actor, "momentum", "murmur");
const manaOf = actor => poolOf(actor, "power", "mana");
const statusOf = (actor, id) => [...(actor?.effects ?? [])].find(e => e.disabled !== true && [...(e.statuses ?? [])].includes(id)) ?? null;
const frightenedBy = (actor, by) => (statusOf(actor, "frightened")?.flags?.[SCOPE]?.[LAID_BY_FLAG] ?? []).includes(by.uuid);
const flagOf = (message, key) => message?.flags?.[SCOPE]?.[key];

/** A Voidcaller at a level, its Murmur and its Mana set by a GM's hand. */
async function voidcaller(name, level, { murmur = 0, spells = [] } = {}) {
  const vc = await makeCharacter({ name, classes: [["Voidcaller", level]], race: "Human", abilities: VC_ABILITIES, spells });
  await vc._talentGrant;
  await until(() => murmurOf(vc) && manaOf(vc), `${name}'s pools`);
  const mana = manaOf(vc);
  await vc.updatePool({ itemId: mana.itemId, kind: "power", value: mana.max });
  if (murmur > 0) await vc.updatePool({ itemId: murmurOf(vc).itemId, kind: "momentum", value: murmur }, {}, { murmurGain: "hand" });
  await until(() => murmurOf(vc).value === murmur && manaOf(vc).value === mana.max, `${name}'s Murmur and Mana set`);
  return vc;
}

/** Hostile creatures from the bestiary as unlinked tokens, each answered with its LIVE (token) actor. */
async function foes(scene, specs) {
  const out = [];
  for (const { name, x, y } of specs) {
    const base = await makeNpc(name);
    const [doc] = await scene.createEmbeddedDocuments("Token", [await tokenData(base, { x, y, actorLink: false, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE })]);
    await until(() => doc.object, `${name}'s token drawn`);
    out.push({ base, doc, get actor() { return doc.actor; }, get token() { return doc.object; } });
  }
  await settle();
  return out;
}

/** The newest chat message matching, waited for. */
async function messageWhere(test, what, ms = 20000) {
  return until(() => [...game.messages].reverse().find(test) ?? null, what, ms);
}

/**
 * A creature's own first attack from its sheet at a token, the roll dialog skipped and the die pinned (the sheet's real
 * control). Answers the attack card, or null where none is posted within `ms`.
 */
async function creatureAttack(foe, victimToken, face, ms = 30000) {
  canvas.tokens.setTargets([victimToken.id]);
  const sheet = await openSheet(foe.actor);
  const control = sheet.element.querySelector('[data-action="rollAttack"][data-attack="0"]');
  if (!control) {
    await sheet.close();
    throw new Error(`${foe.actor.name}'s sheet draws no attack`);
  }
  const before = game.settings.get("azeroth-rpg", ROLL_DIALOG_SETTING);
  await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "skip");
  const unpin = pinDie(face);
  const posted = untilHook("createChatMessage", ms, m => m.flags?.[SCOPE]?.kind === "attack" && m.speaker?.token === foe.doc.id)
    .then(([m]) => m).catch(() => null);
  try {
    control.click();
    return await posted;
  } finally {
    unpin();
    canvas.tokens.setTargets([]);
    await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, before);
    await sheet.close();
  }
}

export function voidcallerFeaturesBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("The Voidcaller's features (02 §7, slice VC-A)", function () {
    before(async function () {
      this.timeout(60000);
      const index = await game.packs.get("azeroth-rpg.classes").getIndex();
      if (!index.some(e => e.name === "Voidcaller")) throw new Error("the classes pack holds no Voidcaller: run packs:parse and rebuild the packs");
    });
    after(async function () {
      this.timeout(60000);
      await cleanup();
    });

    it("Dread Gaze spends 2 Murmur and a failed Spirit Test leaves the creature Frightened of the Voidcaller; a creature with no mind is refused with nothing spent", async function () {
      this.timeout(180000);
      const vc = await voidcaller("ZZ VC Gaze", 1, { murmur: 4 });
      const scene = await sceneWith([{ actor: vc, x: 800, y: 1000 }]);
      const [raptor] = await foes(scene, [{ name: "Raptor", x: 1000, y: 1000 }]);
      const { card } = await pressUse(vc, "Dread Gaze", [raptor.token], 15);
      const posted = await card;
      assert.ok(posted, "Dread Gaze posted its card");
      await until(() => murmurOf(vc).value === 2, "2 Murmur spent");
      const { release } = await pressCard(posted, 'button[data-action="resistTest"][data-target-index="0"]', { face: 1 });
      try {
        await until(() => frightenedBy(raptor.actor, vc), "the Raptor Frightened of the Voidcaller");
      } finally { await release(); }

      await raptor.base.update({ "system.typeMarker": "Mindless" });
      await until(() => raptor.actor.system.typeMarker === "Mindless", "the Raptor marked Mindless");
      const said = await warnings(async () => {
        const again = await pressUse(vc, "Dread Gaze", [raptor.token], 15);
        // A refused Use posts no card: the helper's wait runs out and restores the roll setting and the sheet.
        assert.isNull(await again.card, "no card for a refused Use");
      });
      assert.ok(said.some(w => /has no mind/.test(w)), `the refusal said: ${said.join(" | ")}`);
      assert.equal(murmurOf(vc).value, 2, "nothing spent on a creature with no mind");
    });

    it("Dread Spreads offers its spread when a creature becomes Frightened of the Voidcaller, and the press asks each other enemy within 10 feet", async function () {
      this.timeout(240000);
      const vc = await voidcaller("ZZ VC Spreads", 9, { murmur: 6 });
      const scene = await sceneWith([{ actor: vc, x: 800, y: 1000 }]);
      const [first, second] = await foes(scene, [{ name: "Raptor", x: 1000, y: 1000 }, { name: "Raptor", x: 1100, y: 1000 }]);
      const { card } = await pressUse(vc, "Dread Gaze", [first.token], 15);
      const posted = await card;
      const { release } = await pressCard(posted, 'button[data-action="resistTest"][data-target-index="0"]', { face: 1 });
      let offer;
      try {
        offer = await messageWhere(m => flagOf(m, "kind") === "vcSpreads" && flagOf(m, "vcSpreads")?.by === vc.uuid, "Dread Spreads' offer");
      } finally { await release(); }
      const asked = untilHook("createChatMessage", 30000, m => flagOf(m, "purpose") === "vcDread" && flagOf(m, "actorUuid") === second.actor.uuid);
      await pressCard(offer, 'button[data-action="voidcallerCard"][data-vc-press="spreads"]');
      const [prompt] = await asked;
      await until(() => murmurOf(vc).value === 3, "2 for the Gaze and 1 for the spread");
      const test = await pressCard(prompt, 'button[data-action="resistTest"]', { face: 1 });
      try {
        await until(() => frightenedBy(second.actor, vc), "the second Raptor Frightened of the Voidcaller");
      } finally { await test.release(); }
    });

    it("Brimming asks its Spirit Test off a spilled turn-start gain; a failure takes the Reaction, counts, and draws Brimmed; Listening Too Long at the Long Rest gives 1 Void and clears the count", async function () {
      this.timeout(300000);
      const vc = await voidcaller("ZZ VC Brim", 1, { murmur: 0 });
      const ally = await makeCharacter({ name: "ZZ VC Brim Ally", classes: [["Warrior", 1]], race: "Human" });
      const scene = await sceneWith([{ actor: vc, x: 800, y: 1000 }, { actor: ally, x: 1000, y: 1000 }]);
      const combat = await Combat.create({});
      await combat.activate();
      await combat.createEmbeddedDocuments("Combatant", [vc, ally].map(a => ({ actorId: a.id, sceneId: scene.id, tokenId: a.getActiveTokens(true)[0]?.id })));
      const started = untilHook("combatTurnChange", 60000, c => c.id === combat.id);
      await combat.startCombat();
      await started;
      await viewFight(combat);
      await nextTurnUntil(ally, combat);
      await vc.updatePool({ itemId: murmurOf(vc).itemId, kind: "momentum", value: 6 }, {}, { murmurGain: "hand" });
      await until(() => murmurOf(vc).value === 6, "a full pool");
      const asked = untilHook("createChatMessage", 60000, m => flagOf(m, "purpose") === "vcBrimming" && flagOf(m, "actorUuid") === vc.uuid);
      await nextTurnUntil(vc, combat);
      const [prompt] = await asked;
      const mine = combat.getCombatantsByActor(vc)[0];
      const test = await pressCard(prompt, 'button[data-action="resistTest"]', { face: 1 });
      try {
        await until(() => vc.getFlag(SCOPE, BRIMMING_FAILURES_FLAG) === 1, "the failure counted");
      } finally { await test.release(); }
      await until(() => mine.budget?.reactions === 0, "the Reaction taken");
      assert.ok(vc.getFlag(SCOPE, BRIMMED_FLAG), "the Brimmed flag set");
      const sheet = await openSheet(vc);
      try {
        await until(() => sheet.element.querySelector("[data-vc-brimmed]"), "the sheet's Brimmed line");
      } finally { await sheet.close(); }

      await combat.delete();
      await until(() => !game.combats.has(combat.id), "the fight ended");
      const before = vc.system.corruption.void ?? 0;
      const unpin = pinDie(1);
      try { await vc.longRest(); } finally { unpin(); }
      await until(() => (vc.system.corruption.void ?? 0) === before + 1, "1 Void for the one failure");
      await until(() => (vc.getFlag(SCOPE, BRIMMING_FAILURES_FLAG) ?? 0) === 0, "the count cleared at the Long Rest");
    });

    it("The Face Beneath gives Ward 8 against Shadow and 1 Void unresisted, Brimming asks no Test while it stands, and a Use while it stands ends it for a Half-Action", async function () {
      this.timeout(180000);
      const vc = await voidcaller("ZZ VC Face", 20);
      const ward = vc.system.ward?.shadow ?? 0;
      const voidBefore = vc.system.corruption.void ?? 0;
      const manaBefore = manaOf(vc).value;
      const { card } = await pressUse(vc, "The Face Beneath", [], 15);
      assert.ok(await card, "the Face's card");
      await until(() => vc.effects.some(e => e.flags?.[SCOPE]?.[FACE_FLAG]), "the Face's minute laid");
      await until(() => (vc.system.ward?.shadow ?? 0) === Math.min(10, ward + 8), "Ward 8 against Shadow, capped at 10");
      assert.equal(vc.system.corruption.void, voidBefore + 1, "1 Void, not resisted");
      assert.equal(manaOf(vc).value, manaBefore - 15, "15 Mana");
      // The pool door's spill answer, as the turn's start hands it on (`combat.mjs`): no Test under the Face.
      const { brimmingAfterGain } = await import("../effects/voidcaller-features.mjs");
      assert.equal(await brimmingAfterGain(vc, { ok: true, brimming: true, overflow: 1 }), "free", "Brimming asks no Test");
      await messageWhere(m => flagOf(m, "kind") === "vcBrimmingFree" && m.speaker?.actor === vc.id, "the free Brimming line");
      const ending = await pressUse(vc, "The Face Beneath", [], 15);
      await until(() => !vc.effects.some(e => e.flags?.[SCOPE]?.[FACE_FLAG]), "the Face ended");
      assert.isNull(await ending.card, "ending it posts no card");
      assert.equal(manaOf(vc).value, manaBefore - 15, "ending it costs no Mana");
      assert.equal(vc.system.ward?.shadow ?? 0, ward, "the Ward goes with it");
    });

    it("The Face Beneath and A Thousand Eyes ask an enemy starting its turn in reach; a failure is Frightened, and under the Face a creature already Frightened is Stunned", async function () {
      this.timeout(400000);
      const vc = await voidcaller("ZZ VC Dread", 20);
      const scene = await sceneWith([{ actor: vc, x: 800, y: 1000 }]);
      const [raptor] = await foes(scene, [{ name: "Raptor", x: 1000, y: 1000 }]);
      // Both Uses before the fight: an action and a Half-Action are more than one turn holds, and the world's
      // GM-out-of-turn switch is not this batch's to assume. Each minute then spans the world's clock.
      let eyesCard = null;
      const eyesSaid = await warnings(async () => { eyesCard = await (await pressUse(vc, "A Thousand Eyes", [raptor.token], 15)).card; });
      assert.ok(eyesCard, `A Thousand Eyes' card (said: ${eyesSaid.join(" | ") || "nothing"})`);
      await until(() => vc.effects.some(e => e.flags?.[SCOPE]?.[EYES_FLAG]), "the eyes' minute laid");
      const face = await pressUse(vc, "The Face Beneath", [], 15);
      assert.ok(await face.card, "the Face's card");
      await until(() => vc.effects.some(e => e.flags?.[SCOPE]?.[FACE_FLAG]), "the Face laid");
      const combat = await Combat.create({});
      await combat.activate();
      await combat.createEmbeddedDocuments("Combatant", [
        { actorId: vc.id, sceneId: scene.id, tokenId: vc.getActiveTokens(true)[0]?.id },
        { actorId: raptor.base.id, sceneId: scene.id, tokenId: raptor.doc.id }
      ]);
      const started = untilHook("combatTurnChange", 60000, c => c.id === combat.id);
      await combat.startCombat();
      await started;
      await viewFight(combat);
      const theirs = combat.combatants.find(c => c.tokenId === raptor.doc.id);

      const seen = [];
      const watch = Hooks.on("createChatMessage", m => { if (flagOf(m, "purpose") === "vcDread" && flagOf(m, "actorUuid") === raptor.actor.uuid) seen.push(m); });
      try {
        await nextTurnUntil(combat.combatants.find(c => c.actorId === vc.id), combat);
        await nextTurnUntil(theirs, combat);
        await until(() => seen.length >= 2, "the Face's and the eyes' Tests asked");
        const kinds = seen.map(m => flagOf(m, "vc")?.kind).sort();
        assert.deepEqual(kinds, ["eyes", "face"], "one Test for each standing dread");
        const faceTest = seen.find(m => flagOf(m, "vc")?.kind === "face");
        const t1 = await pressCard(faceTest, 'button[data-action="resistTest"]', { face: 1 });
        try { await until(() => frightenedBy(raptor.actor, vc), "Frightened of the Voidcaller"); } finally { await t1.release(); }
        seen.length = 0;
        await nextTurnUntil(combat.combatants.find(c => c.actorId === vc.id), combat);
        await nextTurnUntil(theirs, combat);
        await until(() => seen.some(m => flagOf(m, "vc")?.kind === "face"), "the Face asks again");
        const again = seen.find(m => flagOf(m, "vc")?.kind === "face");
        assert.ok(frightenedBy(raptor.actor, vc), "still Frightened as the turn starts");
        const t2 = await pressCard(again, 'button[data-action="resistTest"]', { face: 1 });
        try { await until(() => statusOf(raptor.actor, "stunned"), "Stunned instead"); } finally { await t2.release(); }
      } finally {
        Hooks.off("createChatMessage", watch);
        await combat.delete();
      }
    });

    it("Unheard offers its lowering at the end of a Long Rest and lowers the Void by the amount chosen, at 20 too; a Voidcaller without it is offered nothing", async function () {
      this.timeout(240000);
      const vc = await voidcaller("ZZ VC Unheard", 7);
      await vc.update({ "system.corruption.void": 20 });
      const offered = untilHook("createChatMessage", 60000, m => flagOf(m, "kind") === "vcUnheard" && m.speaker?.actor === vc.id);
      await vc.longRest();
      const [offer] = await offered;
      await pressCard(offer, 'button[data-action="voidcallerCard"][data-vc-press="unheard"]');
      const app = await chooser(featureNamed(vc, "Unheard"));
      await pick(app, "Lower it by 2");
      await until(() => vc.system.corruption.void === 18, "Void 20 lowered by the tier's 2");

      const young = await voidcaller("ZZ VC Unheard Young", 5);
      await young.update({ "system.corruption.void": 6 });
      await young.longRest();
      await new Promise(r => setTimeout(r, 1000));
      assert.notOk([...game.messages].some(m => flagOf(m, "kind") === "vcUnheard" && m.speaker?.actor === young.id), "no offer before level 7");
      assert.equal(young.system.corruption.void, 6, "the Void stands");
    });

    it("Unspeakable's lines on a Shadow spell's dialog: the Murmur paid, Insistent's Bane on the card, and Dreadful's Frightened on a failed Test", async function () {
      this.timeout(180000);
      const vc = await voidcaller("ZZ VC Unspeakable", 1, { murmur: 4, spells: ["Mind Blast"] });
      const scene = await sceneWith([{ actor: vc, x: 800, y: 1000 }]);
      const [raptor] = await foes(scene, [{ name: "Raptor", x: 1100, y: 1000 }]);
      const card = await castFromSheet(vc, "Mind Blast", { targets: [raptor.token], face: 18, lines: ["unspeakable-dreadful", "unspeakable-insistent"] });
      assert.ok(card, "Mind Blast's card");
      await until(() => murmurOf(vc).value === 0, "4 Murmur for two benefits");
      assert.equal(flagOf(card, "vcDreadful"), vc.uuid, "Dreadful recorded on the card");
      const banes = flagOf(card, "resistBanes") ?? [];
      assert.ok(banes.some(b => b.binding === true && /Insistent/.test(b.name)), `Insistent's Bane on the card: ${JSON.stringify(banes)}`);
      const { release } = await pressCard(card, 'button[data-action="resistTest"]', { face: 1 });
      try { await until(() => frightenedBy(raptor.actor, vc), "Frightened of the Voidcaller"); } finally { await release(); }
    });

    it("Hear the Dark asks its question before the Mana, whispers the answer's ask on a failure, and refuses the same creature again", async function () {
      this.timeout(180000);
      const vc = await voidcaller("ZZ VC Hear", 3);
      const scene = await sceneWith([{ actor: vc, x: 800, y: 1000 }]);
      const [raptor] = await foes(scene, [{ name: "Raptor", x: 1300, y: 1000 }]);
      const mana = manaOf(vc).value;
      const use = await pressUse(vc, "Hear the Dark", [raptor.token], 15);
      const app = await chooser(featureNamed(vc, "Hear the Dark"));
      await pick(app, "What does it fear most?");
      const posted = await use.card;
      assert.ok(posted, "Hear the Dark's card");
      await until(() => manaOf(vc).value === mana - 2, "2 Mana");
      assert.include(vc.getFlag(SCOPE, HEARD_FLAG) ?? [], raptor.actor.uuid, "the creature recorded");
      const { release } = await pressCard(posted, 'button[data-action="resistTest"][data-target-index="0"]', { face: 1 });
      try {
        const answer = await messageWhere(m => flagOf(m, "kind") === "vcHear" && flagOf(m, "passed") === false, "the GM's whispered ask");
        assert.ok(answer.whisper.length > 0, "whispered");
      } finally { await release(); }
      const said = await warnings(async () => {
        const again = await pressUse(vc, "Hear the Dark", [raptor.token], 15);
        assert.isNull(await again.card, "no card for a refused Use");
      });
      assert.ok(said.some(w => /already been used/.test(w)), `the refusal said: ${said.join(" | ")}`);
    });

    it("The Unbearable Truth Stuns a creature that fails and leaves one that succeeds Frightened of the Voidcaller", async function () {
      this.timeout(180000);
      const vc = await voidcaller("ZZ VC Truth", 17);
      const scene = await sceneWith([{ actor: vc, x: 800, y: 1000 }]);
      const [a, b] = await foes(scene, [{ name: "Raptor", x: 1100, y: 1000 }, { name: "Raptor", x: 1100, y: 1200 }]);
      const use = await pressUse(vc, "The Unbearable Truth", [a.token, b.token], 15);
      const posted = await use.card;
      assert.ok(posted, "the card");
      const r1 = await pressCard(posted, 'button[data-action="resistTest"][data-target-index="0"]', { face: 1 });
      try { await until(() => statusOf(a.actor, "stunned") || statusOf(b.actor, "stunned"), "a failure Stunned"); } finally { await r1.release(); }
      const r2 = await pressCard(posted, 'button[data-action="resistTest"][data-target-index="1"]', { face: 20 });
      try { await until(() => frightenedBy(a.actor, vc) || frightenedBy(b.actor, vc), "a success Frightened of the Voidcaller"); } finally { await r2.release(); }
    });

    it("The Voices Turn spends the Reaction and 3 Murmur, and a failed Test marks the attack as turned", async function () {
      this.timeout(180000);
      const vc = await voidcaller("ZZ VC Voices", 5, { murmur: 3 });
      const scene = await sceneWith([{ actor: vc, x: 800, y: 1000 }]);
      const [raptor] = await foes(scene, [{ name: "Raptor", x: 1100, y: 1000 }]);
      const use = await pressUse(vc, "The Voices Turn", [raptor.token], 15);
      const posted = await use.card;
      assert.ok(posted, "the card");
      await until(() => murmurOf(vc).value === 0, "3 Murmur");
      const { release } = await pressCard(posted, 'button[data-action="resistTest"][data-target-index="0"]', { face: 1 });
      try {
        await until(() => raptor.actor.effects.some(e => e.flags?.[SCOPE]?.vcTurned?.by === vc.uuid), "the attack marked as turned");
        await messageWhere(m => flagOf(m, "kind") === "vcTurned", "the turned card");
      } finally { await release(); }
      // FIX-2 M3: no other creature stands within the Raptor's reach, so its attack on the Voidcaller is refused in words
      // with nothing spent, and the mark stands for an attack it can still make.
      const before = game.messages.size;
      const said = await warnings(async () => {
        const card = await creatureAttack(raptor, vc.getActiveTokens(true)[0], 15, 4000);
        assert.isNull(card, "no attack card for a turned attack with no creature to turn to");
      });
      assert.ok(said.some(w => /no other creature stands within its reach or range/.test(w)), `the refusal said: ${said.join(" | ")}`);
      assert.ok(said.some(w => /Nothing was spent/.test(w)), "the refusal says nothing was spent");
      assert.ok(raptor.actor.effects.some(e => e.flags?.[SCOPE]?.vcTurned?.by === vc.uuid), "the mark still stands");
      assert.notOk([...game.messages].slice(before).some(m => flagOf(m, "kind") === "attack"), "no attack was rolled");
    });

    it("a creature that fails its Test makes its attack against the creature the Voidcaller picks, which may be its own ally, and the roll spends the mark (FIX-2 M3)", async function () {
      this.timeout(240000);
      const vc = await voidcaller("ZZ VC Turned", 5, { murmur: 3 });
      const ally = await makeCharacter({ name: "ZZ VC Turned Ally", classes: [["Warrior", 1]], race: "Human" });
      const scene = await sceneWith([{ actor: vc, x: 900, y: 1000 }, { actor: ally, x: 1100, y: 1000 }]);
      const [raptor, kin] = await foes(scene, [{ name: "Raptor", x: 1000, y: 1000 }, { name: "Raptor", x: 1000, y: 1100 }]);
      const use = await pressUse(vc, "The Voices Turn", [raptor.token], 15);
      const posted = await use.card;
      assert.ok(posted, "the card");
      const { release } = await pressCard(posted, 'button[data-action="resistTest"][data-target-index="0"]', { face: 1 });
      try {
        await until(() => raptor.actor.effects.some(e => e.flags?.[SCOPE]?.vcTurned?.by === vc.uuid), "the attack marked as turned");
      } finally { await release(); }
      // The Raptor swings at the Voidcaller from its own sheet; the Voidcaller's chooser offers the two creatures in its
      // reach other than the Voidcaller (its own kin among them), and the pick is the Voidcaller's ally.
      const vcToken = vc.getActiveTokens(true)[0];
      const allyToken = ally.getActiveTokens(true)[0];
      const swing = creatureAttack(raptor, vcToken, 15, 60000);
      const app = await chooser(featureNamed(vc, "The Voices Turn"), 20000);
      const offered = [...app.element.querySelectorAll("#azeroth-choose-select option, input[name='choice']")].map(o => (o.textContent || o.closest("label")?.textContent || "").trim()).filter(Boolean);
      assert.equal(offered.length, 2, `two creatures offered: ${offered.join(" | ")}`);
      // Exact names: the ally's name ("ZZ VC Turned Ally") starts with the Voidcaller's own.
      assert.notOk(offered.some(o => o === vc.name), `the creature it meant is never offered: ${offered.join(" | ")}`);
      assert.ok(offered.some(o => o.startsWith(ally.name)), "the Voidcaller's ally is offered");
      await pick(app, "ZZ VC Turned Ally");
      const card = await swing;
      assert.ok(card, "the turned attack's card");
      assert.equal(flagOf(card, "targets")?.[0]?.tokenId, allyToken.id, "the attack struck the creature the Voidcaller picked");
      await messageWhere(m => flagOf(m, "kind") === "vcTurnedAt" && flagOf(m, "tokenId") === allyToken.id, "the card that says where the attack went");
      await until(() => !raptor.actor.effects.some(e => e.flags?.[SCOPE]?.vcTurned), "the roll spent the mark");
      assert.ok(kin.actor, "the Raptor's kin stood in reach as a legal choice");
    });

    it("the Godstone adds +1 to the Casting Test at tiers 1 and 2 and +2 at tiers 3 and 4", async function () {
      this.timeout(180000);
      for (const [level, grade, worth] of [[5, "Godstone (+1)", 1], [9, "Godstone (+2)", 2]]) {
        const vc = await voidcaller(`ZZ VC Godstone ${level}`, level, { spells: ["Shadow Bolt"] });
        const stone = await give(vc, grade);
        await stone.update({ "system.equipped": true });
        await until(() => stone.system.equipped === true, `${grade} in the Ranged slot`);
        const card = await castFromSheet(vc, "Shadow Bolt", { face: 15 });
        assert.ok(card, "the cast's card");
        const row = card.rolls[0].provenance.find(r => r.label === "AZEROTH.Cast.Augment");
        assert.ok(row, `the card counts the ${grade}`);
        assert.equal(row.value, worth, `${grade} is worth ${worth}`);
      }
    });

    // Agent VC-B2: 02 §7's level 11 feature had no live case.
    it("Nothing Left to Fear (level 11): the Voidcaller cannot be Frightened or Charmed, by a hand or by another Voidcaller's Dread Gaze, said in words; a Voidcaller below level 11 can be", async function () {
      this.timeout(240000);
      const vc = await voidcaller("ZZ VC Fearless", 11);
      await until(() => featureNamed(vc, "Nothing Left to Fear"), "Nothing Left to Fear granted at level 11");
      await until(() => ["frightened", "charmed"].every(id => (vc.system.conditionImmunities ?? []).includes(id)), "Frightened and Charmed among the immunities");
      const young = await voidcaller("ZZ VC Fearless Young", 9);
      assert.notInclude(young.system.conditionImmunities ?? [], "frightened", "no immunity before level 11");
      // The token HUD's and the sheet's toggle are `toggleStatusEffect`: refused, and said.
      const said = [];
      const held = ui.notifications.info;
      ui.notifications.info = function (message, ...rest) { said.push(String(message ?? "")); return held.call(this, message, ...rest); };
      try {
        for (const id of ["frightened", "charmed"]) await vc.toggleStatusEffect(id, { active: true });
      } finally { ui.notifications.info = held; }
      assert.isNull(statusOf(vc, "frightened"), "no Frightened by hand");
      assert.isNull(statusOf(vc, "charmed"), "no Charmed by hand");
      assert.equal(said.filter(s => /cannot be/.test(s)).length, 2, `each refusal said: ${said.join(" | ")}`);
      // Another Voidcaller's Dread Gaze, its Resist failed: nothing lands on the immune, and the same Gaze lands on the young.
      const gazer = await voidcaller("ZZ VC Fearless Gazer", 1, { murmur: 4 });
      await sceneWith([{ actor: gazer, x: 800, y: 1000 }, { actor: vc, x: 1000, y: 1000, side: "hostile" }, { actor: young, x: 800, y: 1200, side: "hostile" }]);
      const tokenOfActor = a => a.getActiveTokens(true)[0];
      const first = await (await pressUse(gazer, "Dread Gaze", [tokenOfActor(vc)], 15)).card;
      assert.ok(first, "the Gaze's card");
      const r1 = await pressCard(first, 'button[data-action="resistTest"][data-target-index="0"]', { face: 1 });
      try { await new Promise(r => setTimeout(r, 2500)); } finally { await r1.release(); }
      const second = await (await pressUse(gazer, "Dread Gaze", [tokenOfActor(young)], 15)).card;
      const r2 = await pressCard(second, 'button[data-action="resistTest"][data-target-index="0"]', { face: 1 });
      try { await until(() => frightenedBy(young, gazer), "the young Voidcaller Frightened by the same Gaze"); } finally { await r2.release(); }
      assert.isNull(statusOf(vc, "frightened"), "the Gaze landed nothing on the level 11 Voidcaller");
    });
  });
}
