/**
 * **THE VOIDCALLER'S TALENTS, THROUGH THE REAL CONTROLS** (04-TALENTS' Terror, Madness and The Thing Beneath; the
 * three-classes plan, agent VC-B). Every case makes its own Human Voidcaller (`ZZ VCT ...`) with the talents taken at
 * their ranks and presses what a player presses: the sheet's Use, the card's Resist, a prompt's Test, an offer's
 * button, the tracker's Next Turn. The die is pinned (a 1 fails every Resist), and what landed is read back off the
 * world.
 *
 * Needs the Voidcaller in the classes pack (`packs:parse` and `packs:build`).
 * Run alone with `QUENCH_BATCH=azeroth-rpg.voidcaller-talents`.
 */

import { cleanup, makeCharacter, makeNpc, openSheet, pinDie, settle, tokenData, untilHook } from "./fixtures.mjs";
import { castFromSheet, chooser, featureNamed, nextTurnUntil, pressCard, pressUse, sceneWith, tokenOf, until, viewFight } from "./quench-chronomancer-common.mjs";
import { LAID_BY_FLAG } from "../rules/talent-gates.mjs";
import { DIFFICULT_BEHAVIOR } from "../rules/area-ground.mjs";
import { NEXT_ATTACK_FLAG } from "../rules/next-attack.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";
import { sightBlocked } from "../canvas/sight-line.mjs";
import { HALF_ONLY_FLAG } from "../rules/voidcaller-spells.mjs";
import { VC_BAR_FLAG, VC_TALENT_PURPOSE, VC_TALENTS, vcBarred } from "../rules/voidcaller-talents.mjs";
import { reactionBarReason, VC_BAR_REASON } from "../rules/reaction-bar.mjs";

const SCOPE = "azeroth-rpg";
const VC_ABILITIES = { str: 10, dex: 12, con: 14, int: 10, wis: 12, cha: 16 };
const poolOf = (actor, kind, name) => actor.poolSnapshot().find(p => p.kind === kind && p.name === name) ?? null;
const murmurOf = actor => poolOf(actor, "momentum", "murmur");
const manaOf = actor => poolOf(actor, "power", "mana");
const live = e => e.disabled !== true;
const statusOf = (actor, id) => [...(actor?.effects ?? [])].find(e => live(e) && [...(e.statuses ?? [])].includes(id)) ?? null;
const frightenedBy = (actor, by) => (statusOf(actor, "frightened")?.flags?.[SCOPE]?.[LAID_BY_FLAG] ?? []).includes(by.uuid);
const carrier = (actor, flag) => [...(actor?.effects ?? [])].find(e => live(e) && e.flags?.[SCOPE]?.[flag]) ?? null;
const talentOf = (actor, identifier) => actor.items.find(i => i.type === "talent" && i.system?.identifier === identifier) ?? null;
const resistRow = i => `button[data-action="resistTest"][data-target-index="${i}"]`;

/** A talent set to a rank, waited for, and its grant settled. */
async function atRank(actor, identifier, taken) {
  const talent = await until(() => talentOf(actor, identifier), `${identifier} embedded`);
  if (talent.system?.taken !== taken) await talent.update({ "system.taken": taken });
  await until(() => talentOf(actor, identifier)?.system?.taken === taken, `${identifier} at rank ${taken}`);
  if (talent.system && ["marked-by-dread", "rout", "terror-incarnate", "inner-voice", "a-friends-voice", "seed-of-madness",
    "lost-to-the-voices", "bedlam", "grasping-dark", "mouth-below", "mouths-in-the-ground", "old-gods-tricks", "eye-of-cthun",
    "form-of-nzoth", "pulled-under", "the-sleeper-stirs"].includes(identifier)) {
    await until(() => featureNamed(actor, VC_TALENTS[identifier].name), `${VC_TALENTS[identifier].name} granted`);
  }
  await settle();
}

/** Murmur by a GM's hand, through the named `hand` door. */
async function setMurmur(vc, value) {
  await vc.updatePool({ itemId: murmurOf(vc).itemId, kind: "momentum", value }, {}, { murmurGain: "hand" });
  await until(() => murmurOf(vc).value === value, `${vc.name}'s Murmur at ${value}`);
}

/** A Human Voidcaller at a level, its talents at their ranks, its Mana full and its Murmur set. */
async function voidcaller(name, level, ranks = {}, { murmur = 6 } = {}) {
  const vc = await makeCharacter({ name, classes: [["Voidcaller", level]], race: "Human", abilities: VC_ABILITIES });
  await vc._talentGrant;
  await until(() => murmurOf(vc) && manaOf(vc), `${name}'s pools`);
  for (const [identifier, taken] of Object.entries(ranks)) await atRank(vc, identifier, taken);
  const mana = manaOf(vc);
  await vc.updatePool({ itemId: mana.itemId, kind: "power", value: mana.max });
  await until(() => manaOf(vc).value === mana.max, `${name}'s Mana full`);
  await setMurmur(vc, murmur);
  return vc;
}

/** Hostile creatures from the bestiary as unlinked tokens, each answered with its LIVE (token) actor. */
async function foes(scene, specs) {
  const out = [];
  for (const { name = "Raptor", x, y } of specs) {
    const base = await makeNpc(name);
    const [doc] = await scene.createEmbeddedDocuments("Token", [await tokenData(base, { x, y, actorLink: false, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE })]);
    await until(() => doc.object, `${name}'s token drawn`);
    out.push({ base, doc, get actor() { return doc.actor; }, get token() { return doc.object; } });
  }
  await settle();
  return out;
}

/** The Use pressed and its card waited for. */
async function used(vc, feature, targets = []) {
  // A refused Use says why in a notification and posts nothing: keep what was said, so a failure names its refusal.
  const said = [];
  const kept = {};
  for (const kind of ["warn", "error", "info"]) {
    kept[kind] = ui.notifications[kind];
    ui.notifications[kind] = function (message, ...rest) { said.push(`${kind}: ${message}`); return kept[kind].call(this, message, ...rest); };
  }
  try {
    const { card } = await pressUse(vc, feature, targets.map(f => f.token), 15);
    const posted = await card;
    if (!posted) throw new Error(`${feature} posted no card${said.length ? ` (${said.join(" | ")})` : ""}`);
    return posted;
  } finally {
    for (const kind of Object.keys(kept)) ui.notifications[kind] = kept[kind];
  }
}

/** A card's Resist row pressed at a pinned face, held until `test` holds. */
async function failResist(card, index, test, what) {
  const { release } = await pressCard(card, resistRow(index), { face: 1 });
  try { return await until(test, what, 30000); } finally { await release(); }
}

/** A card's Apply for the creature at this row, pressed and released (the damage lands through the card's own door). */
async function applyRow(card, index) {
  const { release } = await pressCard(card, `button[data-action="applyDamage"][data-target-index="${index}"]`);
  await release();
  await settle();
}

/** The Resist row a card draws for one creature (`data-resist-owner`), by its index. */
function rowFor(card, actor) {
  const doc = new DOMParser().parseFromString(card.content, "text/html");
  const row = [...doc.querySelectorAll(".azeroth-card-actions[data-resist-owner]")].find(el => el.dataset.resistOwner === actor.uuid);
  const index = row?.querySelector('[data-action="resistTest"]')?.dataset?.targetIndex;
  if (index === undefined) throw new Error(`the card draws no Resist row for ${actor.name}`);
  return Number(index);
}

/** A Voidcaller talent's prompt for a creature, waited for. */
const promptFor = (who, kind, ms = 30000) => untilHook("createChatMessage", ms, m => m.flags?.[SCOPE]?.purpose === VC_TALENT_PURPOSE
  && m.flags?.[SCOPE]?.actorUuid === who.uuid && m.flags?.[SCOPE]?.vc?.kind === kind);

/** Make a creature Frightened of the Voidcaller through Dread Gaze's own card. */
async function gazeAt(vc, foe) {
  const card = await used(vc, "Dread Gaze", [foe]);
  await failResist(card, 0, () => frightenedBy(foe.actor, vc), `${foe.actor.name} Frightened of ${vc.name}`);
  return card;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Every warning and notice said while `fn` runs (a refusal is a warning; a mark's end and an immunity are notices). */
async function told(fn) {
  const said = [];
  const kept = {};
  for (const kind of ["warn", "info"]) {
    kept[kind] = ui.notifications[kind];
    ui.notifications[kind] = function (message, ...rest) { said.push(String(message ?? "")); return kept[kind].call(this, message, ...rest); };
  }
  try { await fn(); } finally {
    for (const kind of Object.keys(kept)) ui.notifications[kind] = kept[kind];
  }
  return said;
}

/** A started fight holding the Voidcaller and these creatures (unlinked tokens), shown on the tracker. */
async function fightWithFoes(scene, vc, list) {
  const combat = await Combat.create({});
  await combat.activate();
  await combat.createEmbeddedDocuments("Combatant", [
    { actorId: vc.id, sceneId: scene.id, tokenId: tokenOf(vc)?.id },
    ...list.map(f => ({ actorId: f.base.id, sceneId: scene.id, tokenId: f.doc.id }))
  ]);
  const started = untilHook("combatTurnChange", 60000, c => c.id === combat.id);
  await combat.startCombat();
  await started;
  await until(() => combat.combatants.every(c => c.getFlag(SCOPE, "budget") !== undefined), "every combatant's budget", 30000);
  await viewFight(combat);
  return combat;
}

/** A wall that blocks sight, drawn on the viewed board. */
async function wallAt(scene, c) {
  const [w] = await scene.createEmbeddedDocuments("Wall", [{ c }]);
  await until(() => canvas.walls?.get?.(w.id), "the wall drawn");
  await settle();
  return w;
}

/** Every Mouths in the Ground area a Voidcaller holds on a scene. */
const mouthsAreas = (scene, vc) => [...(scene.regions ?? [])].filter(r => r.flags?.[SCOPE]?.featureKey === "mouths-in-the-ground" && r.flags[SCOPE].caster === vc.uuid);
/** The Difficult ground the GM laid on an area. */
const groundOn = region => [...(region?.behaviors ?? [])].filter(b => b.type === DIFFICULT_BEHAVIOR && b.getFlag(SCOPE, "ground") === true);

/** Watch the talent prompts posted while a test runs, by kind and creature. */
function watchPrompts() {
  const seen = [];
  const id = Hooks.on("createChatMessage", m => {
    const f = m.flags?.[SCOPE] ?? {};
    if (f.purpose === VC_TALENT_PURPOSE) seen.push({ kind: f.vc?.kind ?? null, who: f.actorUuid ?? null, message: m });
  });
  return { seen, asked: (who, kind) => seen.some(s => s.who === who.uuid && s.kind === kind), stop: () => Hooks.off("createChatMessage", id) };
}

/** A creature's own attack from its sheet at a token, on its turn, the die pinned. Answers the attack card. */
async function creatureAttack(foe, victimToken, face) {
  canvas.tokens.setTargets([victimToken.id]);
  const sheet = await openSheet(foe.actor);
  const control = sheet.element.querySelector('[data-action="rollAttack"][data-attack="0"]');
  if (!control) { await sheet.close(); throw new Error(`${foe.actor.name}'s sheet draws no attack`); }
  const before = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
  await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
  const unpin = pinDie(face);
  const posted = untilHook("createChatMessage", 30000, m => m.flags?.[SCOPE]?.kind === "attack" && m.speaker?.token === foe.doc.id).then(([m]) => m).catch(() => null);
  try {
    control.click();
    return await posted;
  } finally {
    unpin();
    canvas.tokens.setTargets([]);
    await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, before);
    await sheet.close();
  }
}

export function voidcallerTalentsBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("The Voidcaller's talents (04, agent VC-B)", function () {
    before(async function () {
      this.timeout(60000);
      const index = await game.packs.get("azeroth-rpg.classes").getIndex();
      if (!index.some(e => e.name === "Voidcaller")) throw new Error("the classes pack holds no Voidcaller: run packs:parse and rebuild the packs");
    });
    after(async function () {
      this.timeout(60000);
      await cleanup();
    });

    it("Terror's patches on Dread Gaze: Spreading Gaze names two, Never Out of Sight reaches 50 feet, Lasting Terror carries the repeat Test, Headlong Flight lays its flight, and Trembling Hands bars Reactions and Momentum", async function () {
      this.timeout(240000);
      const vc = await voidcaller("ZZ VCT Gaze", 13, { "spreading-gaze": 1, "lasting-terror": 1, "never-out-of-sight": 2, "headlong-flight": 1, "trembling-hands": 2 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      const [a, b] = await foes(scene, [{ x: 1500, y: 1000 }, { x: 1500, y: 1200 }]);
      const card = await used(vc, "Dread Gaze", [a, b]);
      assert.equal(card.content.match(/data-action="resistTest"/g)?.length ?? 0, 2, "two Resist rows: Spreading Gaze's second creature, at 50 feet");
      await failResist(card, rowFor(card, a.actor), () => frightenedBy(a.actor, vc), "the first Raptor Frightened");
      const fear = statusOf(a.actor, "frightened");
      assert.ok(fear.flags[SCOPE].escape, "Lasting Terror's repeat Test rides the Frightened");
      assert.equal(fear.flags[SCOPE].escape.resilience, "spirit");
      await until(() => carrier(a.actor, VC_TALENTS["headlong-flight"].flag), "Headlong Flight's flight laid");
      await until(() => statusOf(a.actor, "frightened")?.flags?.[SCOPE]?.[VC_BAR_FLAG]?.momentum === true, "Trembling Hands' bar at rank 2");
      assert.equal(reactionBarReason(a.actor), VC_BAR_REASON, "no Reactions while Frightened");
      assert.isTrue(vcBarred(a.actor.effects, "momentum"), "no Momentum while Frightened");
      assert.isNull(a.actor.momentumPayer({ amount: 1 }), "nobody pays its Momentum");
    });

    it("Rout and Terror Incarnate: a failed Test lays the rout, and a creature already Frightened that fails Terror Incarnate is Stunned too", async function () {
      this.timeout(300000);
      // Murmur is capped at 6 (02 §7), so every price here is paid from 6.
      const vc = await voidcaller("ZZ VCT Rout", 20, { rout: 1, "terror-incarnate": 1 }, { murmur: 6 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      const [a, b] = await foes(scene, [{ x: 700, y: 1000 }, { x: 900, y: 1000 }]);
      await gazeAt(vc, a);
      await setMurmur(vc, 6);
      const rout = await used(vc, "Rout");
      await until(() => murmurOf(vc).value === 2, "4 Murmur for Rout");
      await failResist(rout, 0, () => carrier(a.actor, VC_TALENTS.rout.flag), "the rout laid on the Frightened Raptor");
      await setMurmur(vc, 6);
      const terror = await used(vc, "Terror Incarnate");
      await until(() => murmurOf(vc).value === 0, "6 Murmur for Terror Incarnate");
      assert.equal(terror.content.match(/data-action="resistTest"/g)?.length ?? 0, 2, "every enemy within 60 feet is asked");
      await failResist(terror, rowFor(terror, a.actor), () => statusOf(a.actor, "stunned"), "the already Frightened Raptor Stunned");
      await failResist(terror, rowFor(terror, b.actor), () => frightenedBy(b.actor, vc), "the second Raptor Frightened for the minute");
      assert.isNull(statusOf(b.actor, "stunned"), "a creature not already Frightened is not Stunned");
    });

    it("Madness: A Friend's Voice at rank 2 Charms with a repeated Test; Lost to the Voices at rank 2 costs 3 and Stuns; Voices Feed gives Murmur and Mana; Lost Thread's press takes a Half-Action", async function () {
      this.timeout(300000);
      const vc = await voidcaller("ZZ VCT Madness", 13, { "a-friends-voice": 2, "lost-to-the-voices": 2, "voices-feed": 2, "lost-thread": 1 }, { murmur: 6 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      const [a, b] = await foes(scene, [{ x: 700, y: 1000 }, { x: 700, y: 1200 }]);
      const mana = manaOf(vc);
      await vc.updatePool({ itemId: mana.itemId, kind: "power", value: mana.max - 2 });
      await until(() => manaOf(vc).value === mana.max - 2, "room for Voices Feed's Mana");
      const friend = await used(vc, "A Friend's Voice", [a]);
      await until(() => murmurOf(vc).value === 3, "3 Murmur for A Friend's Voice");
      const offer = untilHook("createChatMessage", 30000, m => m.flags?.[SCOPE]?.kind === "vcTalentOffer" && m.flags[SCOPE].vcTalent?.by === vc.uuid && m.flags[SCOPE].vcTalent?.thread);
      // The landing creates the Charmed and then writes its marks in a second update: wait for the escape itself.
      await failResist(friend, 0, () => statusOf(a.actor, "charmed")?.flags?.[SCOPE]?.escape?.identifier === "a-friends-voice", "the Raptor Charmed with the minute's repeated Test");
      await until(() => murmurOf(vc).value === 4 && manaOf(vc).value === mana.max - 1, "Voices Feed: 1 Murmur and 1 Mana");
      const [thread] = await offer;
      await pressCard(thread, 'button[data-action="voidcallerCard"][data-vc-press="thread"]');
      await until(() => carrier(a.actor, HALF_ONLY_FLAG), "Lost Thread's one Half-Action laid");
      await until(() => murmurOf(vc).value === 2, "2 Murmur for Lost Thread");
      await setMurmur(vc, 6);
      const lost = await used(vc, "Lost to the Voices", [b]);
      await until(() => murmurOf(vc).value === 3, "3 Murmur at rank 2");
      await failResist(lost, 0, () => statusOf(b.actor, "stunned"), "the second Raptor Stunned");
    });

    it("Bedlam: a failure leaves the creature Frightened and Slowed with no Reactions, and asks each other enemy within 10 feet", async function () {
      this.timeout(240000);
      const vc = await voidcaller("ZZ VCT Bedlam", 20, { bedlam: 1 }, { murmur: 6 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      const [a, b] = await foes(scene, [{ x: 900, y: 1000 }, { x: 1000, y: 1000 }]);
      const card = await used(vc, "Bedlam", [a]);
      await until(() => murmurOf(vc).value === 0, "6 Murmur for Bedlam");
      const chain = promptFor(b.actor, "bedlam");
      await failResist(card, 0, () => frightenedBy(a.actor, vc) && statusOf(a.actor, "slowed"), "Frightened and Slowed");
      await until(() => vcBarred(a.actor.effects, "reaction"), "no Reactions");
      const [prompt] = await chain;
      const test = await pressCard(prompt, 'button[data-action="resistTest"]', { face: 1 });
      try { await until(() => frightenedBy(b.actor, vc) && statusOf(b.actor, "slowed"), "the chain lands on the second Raptor", 30000); } finally { await test.release(); }
    });

    it("The Thing Beneath: Grasping Dark at rank 3 with Deep Pull and Held Below pulls two, Entangles, knocks Prone and deals Shadow damage; Pulled Under sinks an Entangled creature", async function () {
      this.timeout(300000);
      const vc = await voidcaller("ZZ VCT Grasp", 13, { "grasping-dark": 3, "deep-pull": 1, "held-below": 2, "pulled-under": 1 }, { murmur: 6 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      const [a, b] = await foes(scene, [{ x: 1000, y: 1000 }, { x: 1000, y: 1200 }]);
      const health = a.actor.system.health.value;
      const x0 = a.doc.x;
      const card = await used(vc, "Grasping Dark", [a, b]);
      await until(() => murmurOf(vc).value === 4, "2 Murmur for Grasping Dark");
      const rowA = rowFor(card, a.actor);
      await failResist(card, rowA, () => statusOf(a.actor, "entangled") && statusOf(a.actor, "prone"), "Entangled and Prone");
      // A feature card's damage lands through its Apply, and none of it on a passed Test (`noneOnPass`).
      await applyRow(card, rowA);
      await until(() => a.actor.system.health.value < health, "Held Below's Shadow damage");
      await until(() => a.doc.x < x0, "pulled toward the Voidcaller");
      await failResist(card, rowFor(card, b.actor), () => statusOf(b.actor, "entangled"), "Deep Pull's second creature Entangled");
      const under = await used(vc, "Pulled Under", [a]);
      await failResist(under, 0, () => carrier(a.actor, VC_TALENTS["pulled-under"].flag), "Pulled Under's carrier laid");
      await until(() => a.doc.hidden === true, "the token sunk out of sight");
      await a.doc.update({ hidden: false });
    });

    it("Mouth Below ends the Voidcaller's own condition; Old God's Tricks, Form of N'Zoth, Eye of C'Thun and Mouths in the Ground each pay and lay what they say", async function () {
      this.timeout(300000);
      const vc = await voidcaller("ZZ VCT Below", 13, { "mouth-below": 1, "old-gods-tricks": 2, "form-of-nzoth": 1, "eye-of-cthun": 1, "mouths-in-the-ground": 2 }, { murmur: 6 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      const [a] = await foes(scene, [{ x: 900, y: 1000 }]);
      await vc.toggleStatusEffect("prone", { active: true });
      await until(() => statusOf(vc, "prone"), "the Voidcaller Prone");
      await used(vc, "Mouth Below");
      await until(() => !statusOf(vc, "prone") && murmurOf(vc).value === 3, "Prone ended for 3 Murmur");
      await used(vc, "Old God's Tricks");
      await until(() => murmurOf(vc).value === 2, "1 Murmur at rank 2");
      await setMurmur(vc, 6);
      await used(vc, "Form of N'Zoth");
      await until(() => carrier(vc, VC_TALENTS["form-of-nzoth"].flag)?.flags?.[SCOPE]?.[VC_TALENTS["form-of-nzoth"].flag]?.source === "Form of N'Zoth", "the Form laid, named for its loop");
      await until(() => murmurOf(vc).value === 2, "4 Murmur for the Form");
      const mana = manaOf(vc).value;
      await used(vc, "Eye of C'Thun");
      await until(() => (vc.getFlag(SCOPE, VC_TALENTS["eye-of-cthun"].flag) ?? []).length === 1 && manaOf(vc).value === mana - 2, "an eye opened for 2 Mana");
      const before = manaOf(vc).value;
      await used(vc, "Mouths in the Ground", [a]);
      // The area is a placed Region since agent VC-B2 (O-912), never a carrier on the Voidcaller.
      await until(() => mouthsAreas(scene, vc).length === 1, "the area placed as a Region");
      await until(() => manaOf(vc).value === before - 4, "4 Mana for Mouths in the Ground");
    });

    it("The Sleeper Stirs: a failure deals Shadow damage and Entangles, and each enemy near the area is asked its fear Test", async function () {
      this.timeout(240000);
      const vc = await voidcaller("ZZ VCT Sleeper", 20, { "the-sleeper-stirs": 1 }, { murmur: 6 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      const [a] = await foes(scene, [{ x: 1100, y: 1000 }]);
      const health = a.actor.system.health.value;
      const fear = promptFor(a.actor, "stirs");
      const card = await used(vc, "The Sleeper Stirs", [a]);
      await until(() => murmurOf(vc).value === 0, "6 Murmur");
      await failResist(card, 0, () => statusOf(a.actor, "entangled"), "Entangled");
      await applyRow(card, 0);
      await until(() => a.actor.system.health.value < health, "the Sleeper's Shadow damage");
      const [prompt] = await fear;
      const test = await pressCard(prompt, 'button[data-action="resistTest"]', { face: 1 });
      try { await until(() => frightenedBy(a.actor, vc), "Frightened by the Sleeper", 30000); } finally { await test.release(); }
    });

    it("Inner Voice whispers; Chorus prices The Voices Turn at 2 Murmur; Marked by Dread and Seed of Madness lay their marks out of a fight", async function () {
      this.timeout(300000);
      const vc = await voidcaller("ZZ VCT Voice", 13, { "inner-voice": 1, chorus: 1, "marked-by-dread": 1, "seed-of-madness": 1 }, { murmur: 6 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      const [a, b] = await foes(scene, [{ x: 700, y: 1000 }, { x: 700, y: 1200 }]);
      const whisper = untilHook("createChatMessage", 30000, m => m.flags?.[SCOPE]?.kind === "vcInnerVoice");
      await used(vc, "Inner Voice", [a]);
      const [w] = await whisper;
      assert.ok(w.whisper.length > 0, "a whisper, not a public card");
      const { card } = await pressUse(vc, "The Voices Turn", [a.token], 15);
      assert.ok(await card, "The Voices Turn's card");
      await until(() => murmurOf(vc).value === 4, "Chorus: 2 Murmur");
      const mark = await used(vc, "Marked by Dread", [a]);
      await failResist(mark, 0, () => carrier(a.actor, VC_TALENTS["marked-by-dread"].flag), "Marked by Dread laid");
      const seed = await used(vc, "Seed of Madness", [b]);
      await failResist(seed, 0, () => carrier(b.actor, VC_TALENTS["seed-of-madness"].flag), "the Seed laid");
    });

    it("A turn's start: Creeping Horror's Shadow damage, What It Sees in You's Test, and Eyes in the Walls' sight on the Voidcaller's turn", async function () {
      this.timeout(420000);
      const vc = await voidcaller("ZZ VCT Turns", 13, { "creeping-horror": 3, "what-it-sees-in-you": 1, "eyes-in-the-walls": 2 }, { murmur: 6 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      const [a] = await foes(scene, [{ x: 600, y: 1000 }]);
      const combat = await Combat.create({});
      await combat.activate();
      await combat.createEmbeddedDocuments("Combatant", [
        { actorId: vc.id, sceneId: scene.id, tokenId: vc.getActiveTokens(true)[0]?.id },
        { actorId: a.base.id, sceneId: scene.id, tokenId: a.doc.id }
      ]);
      const started = untilHook("combatTurnChange", 60000, c => c.id === combat.id);
      await combat.startCombat();
      await started;
      await viewFight(combat);
      // The gaze inside the fight, on the Voidcaller's turn: a Frightened laid out of one spans the world's clock and
      // could end before the creature's turn starts, which is the moment Creeping Horror reads it.
      await nextTurnUntil(vc, combat);
      await gazeAt(vc, a);
      await setMurmur(vc, 6);
      const health = a.actor.system.health.value;
      const sees = promptFor(a.actor, "sees", 60000);
      await nextTurnUntil(a.actor, combat);
      await until(() => a.actor.system.health.value < health, "Creeping Horror's Shadow damage", 30000);
      const [prompt] = await sees;
      assert.ok(prompt, "What It Sees in You asked its Test");
      await nextTurnUntil(vc, combat);
      const doc = vc.getActiveTokens(true)[0].document;
      await until(() => Number(doc.sight?.range) >= 30 && doc.detectionModes?.seeInvisibility?.enabled === true, "Eyes in the Walls: 30 feet in the dark and the invisible", 30000);
      await combat.delete();
    });

    /* ---- agent VC-B2: the second pass (O-912, O-913, O-914, and the ranks the first pass left unasserted) ---- */

    it("Mouths in the Ground places a 10 ft area of Difficult ground for enemies that bites an enemy starting its turn in it for 1 Shadow a rank, holds one area at a time, and refuses an area behind a wall with nothing spent (O-912, O-914)", async function () {
      this.timeout(480000);
      const vc = await voidcaller("ZZ VCT Mouths", 13, { "mouths-in-the-ground": 2 }, { murmur: 0 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      const [a] = await foes(scene, [{ x: 900, y: 1000 }]);
      const combat = await fightWithFoes(scene, vc, [a]);
      try {
        await nextTurnUntil(vc, combat);
        const mana = manaOf(vc).value;
        await used(vc, "Mouths in the Ground", [a]);
        const region = await until(() => (mouthsAreas(scene, vc).length === 1 ? mouthsAreas(scene, vc)[0] : null), "one Mouths area placed");
        const f = region.flags[SCOPE];
        assert.equal(f.areaTick.who, "enemy", "the bite is for the Voidcaller's enemies");
        assert.equal(f.areaTick.damage.rating, 2, "1 Shadow a rank, at rank 2");
        assert.equal(f.areaTick.damage.school, "shadow");
        assert.equal(f.lasts.rounds, 10, "for 1 minute");
        assert.isTrue(f.areaGround.difficult, "Difficult ground");
        await until(() => manaOf(vc).value === mana - 4, "4 Mana");
        await until(() => groundOn(region).length === 1, "the GM laid its Difficult ground (reconcileGround)", 30000);
        const health = a.actor.system.health.value;
        await nextTurnUntil(a.actor, combat);
        await until(() => a.actor.system.health.value === health - 2, "2 Shadow as the Raptor starts its turn in the area", 30000);
        await nextTurnUntil(vc, combat);
        const firstId = region.id;
        await used(vc, "Mouths in the Ground", [a]);
        await until(() => { const r = mouthsAreas(scene, vc); return r.length === 1 && r[0].id !== firstId; }, "the new area in place of the old: one at a time");
        await nextTurnUntil(a.actor, combat);
        await nextTurnUntil(vc, combat);
        // *Choose a 10 ft radius you can see*: a wall between the Voidcaller and the centre refuses the Use in words.
        await wallAt(scene, [750, 700, 750, 1400]);
        assert.isTrue(sightBlocked(tokenOf(vc).center, a.token.center), "the wall blocks the line on the board");
        const mine = combat.getCombatantsByActor(vc)[0];
        const halves = mine.budget?.halfActions;
        const before = manaOf(vc).value;
        const said = await told(async () => {
          const { card } = await pressUse(vc, "Mouths in the Ground", [a.token], 15);
          assert.isNull(await card, "no card for a refused Use");
        });
        assert.ok(said.some(w => /cannot see that point/.test(w)), `refused in words: ${said.join(" | ")}`);
        assert.equal(manaOf(vc).value, before, "no Mana spent");
        assert.equal(mine.budget?.halfActions, halves, "no Half-Action spent");
        assert.equal(mouthsAreas(scene, vc).length, 1, "the standing area untouched");
      } finally {
        await combat.delete();
      }
    });

    it("Marked by Dread: the marked creature will not willingly close within 60 feet, may step away, is never spared a pull, and the mark ends when the Voidcaller harms it (O-913)", async function () {
      this.timeout(300000);
      const vc = await voidcaller("ZZ VCT Marked", 13, { "marked-by-dread": 1, "grasping-dark": 1, "held-below": 2 }, { murmur: 6 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      // The board reads 5 feet a 100 px square, square to square: x 1000 is 25 feet from the Voidcaller at x 500.
      const [a] = await foes(scene, [{ x: 1000, y: 1000 }]);
      const flag = VC_TALENTS["marked-by-dread"].flag;
      const mana = manaOf(vc).value;
      const mark = await used(vc, "Marked by Dread", [a]);
      await failResist(mark, 0, () => carrier(a.actor, flag), "the mark laid");
      await until(() => manaOf(vc).value === mana - 4, "4 Mana");
      // 25 feet to 20 feet: a willing move that closes inside the 60 feet.
      const closer = await told(async () => { await a.doc.update({ x: 900 }); await sleep(900); });
      assert.equal(a.doc.x, 1000, "the closing move is refused");
      assert.ok(closer.some(w => /will not willingly come within 60 feet/.test(w)), `refused in words: ${closer.join(" | ")}`);
      // 25 feet to 30 feet: a step away is the creature's own business (and stays inside Grasping Dark's 30 feet).
      await a.doc.update({ x: 1100 });
      await until(() => a.doc.x === 1100, "a step away is allowed");
      // Grasping Dark pulls it 10 feet toward the Voidcaller: a pull is no willing move.
      const health = a.actor.system.health.value;
      const grasp = await used(vc, "Grasping Dark", [a]);
      await failResist(grasp, 0, () => statusOf(a.actor, "prone"), "Held Below's Prone");
      await until(() => a.doc.x < 1100, "pulled toward the Voidcaller, the mark notwithstanding");
      assert.ok(carrier(a.actor, flag), "the mark stands until the creature is harmed");
      const ended = await told(async () => {
        await applyRow(grasp, 0);
        await until(() => !carrier(a.actor, flag), "the mark ended by the Voidcaller's harm");
      });
      assert.isBelow(a.actor.system.health.value, health, "Held Below's Shadow damage landed");
      assert.ok(ended.some(w => /no longer Marked by Dread/.test(w)), `said in words: ${ended.join(" | ")}`);
    });

    it("Sight: The Sleeper Stirs asks no enemy that cannot see the area, Terror Incarnate passes over an enemy behind a wall, Blind Panic asks no enemy that could not see the fall, and Mouths in the Ground refuses an area behind a wall (O-914)", async function () {
      this.timeout(480000);
      const vc = await voidcaller("ZZ VCT Sight", 20, { "terror-incarnate": 1, "blind-panic": 1, "the-sleeper-stirs": 1, "mouths-in-the-ground": 1 }, { murmur: 6 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      // A beside the Voidcaller's line, C beside A, D below A behind a short wall, B behind a long wall from everyone.
      const [a, b, c, d] = await foes(scene, [{ x: 900, y: 1000 }, { x: 500, y: 1400 }, { x: 1000, y: 1000 }, { x: 900, y: 1100 }]);
      await wallAt(scene, [300, 1250, 900, 1250]);
      await wallAt(scene, [850, 1100, 1100, 1100]);
      assert.isTrue(sightBlocked(tokenOf(vc).center, b.token.center), "B cannot see the Voidcaller");
      assert.isTrue(sightBlocked(a.token.center, d.token.center), "D cannot see A");
      assert.isFalse(sightBlocked(a.token.center, c.token.center), "C sees A");
      // A horizontal line no wall crosses: core's sight backend called this one blocked (D-2521's live fault).
      assert.isFalse(sightBlocked(c.token.center, tokenOf(vc).center), "C sees the Voidcaller");
      const watch = watchPrompts();
      try {
        // The Sleeper centred on C: A and C see the area; B and D do not.
        await used(vc, "The Sleeper Stirs", [c]);
        await until(() => watch.asked(a.actor, "stirs") && watch.asked(c.actor, "stirs"), "the creatures that see the area asked");
        await sleep(2000);
        assert.isFalse(watch.asked(b.actor, "stirs"), "B behind the wall is not asked");
        assert.isFalse(watch.asked(d.actor, "stirs"), "D behind the wall is not asked");
        // Terror Incarnate: A, C and D see the Voidcaller; B does not.
        await setMurmur(vc, 6);
        const terror = await used(vc, "Terror Incarnate");
        const hasRow = f => { try { rowFor(terror, f.actor); return true; } catch { return false; } };
        const facts = Object.entries({ A: a, B: b, C: c, D: d }).map(([k, f]) =>
          `${k} row=${hasRow(f)} blocked=${sightBlocked(f.token.center, tokenOf(vc).center)} at=${f.doc.x},${f.doc.y} centre=${f.token.center.x},${f.token.center.y} size=${f.doc.width}x${f.doc.height} statuses=${[...(f.actor.statuses ?? [])].join("/")}`);
        assert.deepEqual([a, c, d].filter(f => !hasRow(f)).map(f => f.doc.id), [], `every enemy that sees the Voidcaller has a row: ${facts.join(" ; ")} ; vc centre=${tokenOf(vc).center.x},${tokenOf(vc).center.y}`);
        assert.isFalse(hasRow(b), `no row for B, behind the wall: ${facts.join(" ; ")}`);
        await failResist(terror, rowFor(terror, a.actor), () => frightenedBy(a.actor, vc), "A Frightened");
        // Blind Panic: A falls; C saw it, D did not.
        watch.seen.length = 0;
        await a.actor.update({ "system.health.value": 0 });
        await until(() => watch.asked(c.actor, "panic"), "C asked its Blind Panic Test", 30000);
        await sleep(2000);
        assert.isFalse(watch.asked(d.actor, "panic"), "D, behind the wall, is not asked");
      } finally {
        watch.stop();
      }
      // Mouths in the Ground centred on B, behind the wall: refused in words, nothing spent.
      const before = manaOf(vc).value;
      const said = await told(async () => {
        const { card } = await pressUse(vc, "Mouths in the Ground", [b.token], 15);
        assert.isNull(await card, "no card for a refused Use");
      });
      assert.ok(said.some(w => /cannot see that point/.test(w)), `refused in words: ${said.join(" | ")}`);
      assert.equal(manaOf(vc).value, before, "no Mana spent");
      assert.equal(mouthsAreas(scene, vc).length, 0, "no area placed");
    });

    it("Frozen in Terror at rank 1 Slows a creature already Frightened of the Voidcaller that fails again; Voices Feed at rank 3 gives 1 Murmur and 2 Mana; Trembling Hands at rank 1 bars Reactions and not Momentum", async function () {
      this.timeout(300000);
      const vc = await voidcaller("ZZ VCT Frozen", 13, { "frozen-in-terror": 1, "voices-feed": 3, "trembling-hands": 1 }, { murmur: 4 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      const [a] = await foes(scene, [{ x: 900, y: 1000 }]);
      const mana = manaOf(vc);
      await vc.updatePool({ itemId: mana.itemId, kind: "power", value: mana.max - 4 });
      await until(() => manaOf(vc).value === mana.max - 4, "room for Voices Feed's Mana");
      await gazeAt(vc, a);
      await until(() => murmurOf(vc).value === 3 && manaOf(vc).value === mana.max - 2, "Voices Feed at rank 3: 1 Murmur and 2 Mana");
      await until(() => statusOf(a.actor, "frightened")?.flags?.[SCOPE]?.[VC_BAR_FLAG]?.reaction === true, "Trembling Hands' bar");
      assert.isTrue(vcBarred(a.actor.effects, "reaction"), "no Reactions while Frightened");
      assert.isFalse(vcBarred(a.actor.effects, "momentum"), "Momentum is barred only at rank 2");
      assert.isNull(statusOf(a.actor, "slowed"), "a first failure is no Frozen in Terror");
      const card = await used(vc, "Dread Gaze", [a]);
      await failResist(card, 0, () => statusOf(a.actor, "slowed"), "Frozen in Terror: Slowed");
      assert.isNull(statusOf(a.actor, "stunned"), "rank 1 never Stuns");
    });

    it("Frozen in Terror at rank 2, in a fight: a creature already Frightened of the Voidcaller that fails again is Stunned", async function () {
      this.timeout(360000);
      const vc = await voidcaller("ZZ VCT Frozen Two", 13, { "frozen-in-terror": 2 }, { murmur: 6 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      const [a] = await foes(scene, [{ x: 900, y: 1000 }]);
      const combat = await fightWithFoes(scene, vc, [a]);
      try {
        await nextTurnUntil(vc, combat);
        await setMurmur(vc, 6);
        await gazeAt(vc, a);
        assert.isNull(statusOf(a.actor, "stunned"), "a first failure is no Frozen in Terror");
        const card = await used(vc, "Dread Gaze", [a]);
        await failResist(card, 0, () => statusOf(a.actor, "stunned"), "Stunned: the round's mark was free");
        assert.isNull(statusOf(a.actor, "slowed"), "Stunned rather than Slowed");
      } finally {
        await combat.delete();
      }
    });

    it("What It Sees in You at rank 2 asks at 20 feet only while the Voidcaller holds 4 Murmur; Creeping Horror at rank 1 deals exactly 1 Shadow; Lasting Terror asks its repeated Test at the creature's turn end and a success ends the Frightened", async function () {
      this.timeout(540000);
      const vc = await voidcaller("ZZ VCT Sees", 13, { "what-it-sees-in-you": 2, "creeping-horror": 1, "lasting-terror": 1 }, { murmur: 6 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      // x 900 is 20 feet square to square: inside rank 2's reach, past rank 1's 10 feet.
      const [a] = await foes(scene, [{ x: 900, y: 1000 }]);
      const combat = await fightWithFoes(scene, vc, [a]);
      try {
        await nextTurnUntil(vc, combat);
        await setMurmur(vc, 6);
        const card = await used(vc, "Dread Gaze", [a]);
        await failResist(card, 0, () => statusOf(a.actor, "frightened")?.flags?.[SCOPE]?.escape && frightenedBy(a.actor, vc), "Frightened with Lasting Terror's repeated Test");
        await until(() => murmurOf(vc).value === 4, "4 Murmur held");
        const health = a.actor.system.health.value;
        const sees = promptFor(a.actor, "sees", 90000);
        const escape = untilHook("createChatMessage", 120000, m => m.flags?.[SCOPE]?.purpose === "escape" && m.flags[SCOPE].actorUuid === a.actor.uuid);
        await nextTurnUntil(a.actor, combat);
        await until(() => a.actor.system.health.value === health - 1, "Creeping Horror: 1 Shadow at rank 1", 30000);
        const [asked] = await sees;
        assert.ok(asked, "What It Sees in You asked at 20 feet");
        await nextTurnUntil(vc, combat);
        const [prompt] = await escape;
        const test = await pressCard(prompt, 'button[data-action="resistTest"]', { face: 20 });
        try { await until(() => !frightenedBy(a.actor, vc), "a success ends the Frightened", 30000); } finally { await test.release(); }
        await setMurmur(vc, 3);
        const watch = watchPrompts();
        try {
          await nextTurnUntil(a.actor, combat);
          await sleep(3000);
          assert.isFalse(watch.asked(a.actor, "sees"), "no Test below 4 Murmur");
        } finally {
          watch.stop();
        }
      } finally {
        await combat.delete();
      }
    });

    it("Turned Blade at rank 2 promises the turned attack its rank in damage and a Boon, the attack takes it, and Grudge at rank 2 asks the creature it hit and lays the grudge with its Boon", async function () {
      this.timeout(420000);
      const vc = await voidcaller("ZZ VCT Blade", 13, { "turned-blade": 2, grudge: 2 }, { murmur: 6 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      const [a, b] = await foes(scene, [{ x: 900, y: 1000 }, { x: 1000, y: 1000 }]);
      const combat = await fightWithFoes(scene, vc, [a, b]);
      try {
        await nextTurnUntil(a.actor, combat);
        const card = await used(vc, "The Voices Turn", [a]);
        await failResist(card, 0, () => a.actor.effects.some(e => e.flags?.[SCOPE]?.vcTurned?.by === vc.uuid), "the attack turned");
        const promise = await until(() => (a.actor.getFlag(SCOPE, NEXT_ATTACK_FLAG) ?? []).find(e => e.source === "turned-blade") ?? null, "Turned Blade's promise on the turned creature");
        assert.equal(promise.damage, 2, "its rank in damage");
        assert.equal(promise.boons, 1, "a Boon at rank 2");
        const grudge = promptFor(b.actor, "grudge", 60000);
        // The turned creature swings at the Voidcaller; The Voices Turn moves the attack (FIX-2 M3), and the one other
        // creature within its reach is taken without asking.
        const hit = await creatureAttack(a, vc.getActiveTokens(true)[0], 20);
        assert.ok(hit, "the turned attack's card");
        assert.equal(hit.flags?.[SCOPE]?.targets?.[0]?.tokenId, b.doc.id, "the attack struck the one other creature in reach");
        await until(() => !(a.actor.getFlag(SCOPE, NEXT_ATTACK_FLAG) ?? []).some(e => e.source === "turned-blade"), "the attack took the promise");
        const [prompt] = await grudge;
        const test = await pressCard(prompt, 'button[data-action="resistTest"]', { face: 1 });
        try { await until(() => carrier(b.actor, VC_TALENTS.grudge.flag)?.flags?.[SCOPE]?.[VC_TALENTS.grudge.flag]?.attacker === a.actor.uuid, "the grudge names its attacker", 30000); } finally { await test.release(); }
        await until(() => (b.actor.getFlag(SCOPE, NEXT_ATTACK_FLAG) ?? []).some(e => e.source === "grudge" && e.boons === 1), "Grudge's Boon at rank 2 on the creature's next attack");
      } finally {
        await combat.delete();
      }
    });

    it("Hear Everything at rank 2: Hear the Dark asks three of its questions and may be used twice on one creature between Long Rests, then is refused with nothing spent", async function () {
      this.timeout(300000);
      const vc = await voidcaller("ZZ VCT Hear", 13, { "hear-everything": 2 }, { murmur: 0 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      const [a] = await foes(scene, [{ x: 1300, y: 1000 }]);
      const mana = manaOf(vc).value;
      const ask = async n => {
        const use = await pressUse(vc, "Hear the Dark", [a.token], 15);
        const app = await chooser(featureNamed(vc, "Hear the Dark"));
        const boxes = [...app.element.querySelectorAll('input[name="choice"]')];
        assert.equal(boxes.length, 4, "the four questions offered to tick");
        boxes.forEach((box, i) => { box.checked = i < n; box.dispatchEvent(new Event("change", { bubbles: true })); });
        app.element.querySelector('button[data-action="choose"]').click();
        return use.card;
      };
      const first = await ask(3);
      assert.ok(first, "the first use's card");
      assert.equal(first.flags[SCOPE].vc.questions.length, 3, "three questions at rank 2");
      await until(() => manaOf(vc).value === mana - 2, "2 Mana");
      const second = await ask(1);
      assert.ok(second, "a second use on the same creature at rank 2");
      await until(() => manaOf(vc).value === mana - 4, "2 Mana more");
      const said = await told(async () => {
        const again = await pressUse(vc, "Hear the Dark", [a.token], 15);
        assert.isNull(await again.card, "no card for a refused Use");
      });
      assert.ok(said.some(w => /already been used/.test(w)), `refused in words: ${said.join(" | ")}`);
      assert.equal(manaOf(vc).value, mana - 4, "nothing spent on the third");
    });

    it("Spill Over: Brimming's Test goes to an enemy within 30 feet instead; its failure takes twice the tier in Shadow and its Reaction, and the Voidcaller's Murmur falls by 2", async function () {
      this.timeout(420000);
      const vc = await voidcaller("ZZ VCT Spill", 13, { "spill-over": 1 }, { murmur: 0 });
      const scene = await sceneWith([{ actor: vc, x: 500, y: 1000 }]);
      const [a] = await foes(scene, [{ x: 1000, y: 1000 }]);
      const combat = await fightWithFoes(scene, vc, [a]);
      try {
        await nextTurnUntil(a.actor, combat);
        await setMurmur(vc, 6);
        const offered = untilHook("createChatMessage", 60000, m => m.flags?.[SCOPE]?.kind === "vcTalentOffer" && m.flags[SCOPE].vcTalent?.by === vc.uuid && m.flags[SCOPE].vcTalent?.spill);
        await nextTurnUntil(vc, combat);
        const [offer] = await offered;
        await until(() => murmurOf(vc).value === 6, "the turn's gain spilled at the cap");
        const asked = promptFor(a.actor, "spill");
        const health = a.actor.system.health.value;
        await pressCard(offer, 'button[data-action="voidcallerCard"][data-vc-press="spill"]');
        const [prompt] = await asked;
        await until(() => murmurOf(vc).value === 4, "Murmur falls by 2");
        const test = await pressCard(prompt, 'button[data-action="resistTest"]', { face: 1 });
        const owed = 2 * vc.system.tier;
        try { await until(() => a.actor.system.health.value === health - owed, `twice the tier (${owed}) in Shadow`, 30000); } finally { await test.release(); }
        const theirs = combat.combatants.find(x => x.tokenId === a.doc.id);
        await until(() => theirs.budget?.reactions === 0, "no Reaction until the start of its next turn");
        assert.notOk(vc.getFlag(SCOPE, "brimmingFailures"), "the Voidcaller made no Test and counted no failure");
      } finally {
        await combat.delete();
      }
    });

    it("Swallow the Spell at rank 2: a spell cast at the Voidcaller offers the Reaction; a successful Casting Test spares it, gives back Mana equal to the spell's tier, and the spell's Apply lands nothing", async function () {
      this.timeout(300000);
      const vc = await voidcaller("ZZ VCT Swallow", 13, { "swallow-the-spell": 2 }, { murmur: 6 });
      const foe = await makeCharacter({ name: "ZZ VCT Swallow Caster", classes: [["Voidcaller", 5]], race: "Human", abilities: VC_ABILITIES, spells: ["Shadow Bolt"] });
      await until(() => manaOf(foe), "the caster's Mana");
      const fm = manaOf(foe);
      await foe.updatePool({ itemId: fm.itemId, kind: "power", value: fm.max });
      await sceneWith([{ actor: vc, x: 500, y: 1000 }, { actor: foe, x: 1000, y: 1000, side: "hostile" }]);
      const mana = manaOf(vc);
      await vc.updatePool({ itemId: mana.itemId, kind: "power", value: mana.max - 3 });
      await until(() => manaOf(vc).value === mana.max - 3, "room for the Mana back");
      const offered = untilHook("createChatMessage", 60000, m => m.flags?.[SCOPE]?.kind === "vcTalentOffer" && m.flags[SCOPE].vcTalent?.by === vc.uuid && m.flags[SCOPE].vcTalent?.swallow);
      const bolt = await castFromSheet(foe, "Shadow Bolt", { targets: [tokenOf(vc)], face: 20 });
      assert.ok(bolt, "the Shadow Bolt's card");
      const [offer] = await offered;
      const swallowed = untilHook("createChatMessage", 30000, m => m.flags?.[SCOPE]?.kind === "vcSwallow");
      const press = await pressCard(offer, 'button[data-action="voidcallerCard"][data-vc-press="swallow"]', { face: 20 });
      let result;
      try { [result] = await swallowed; } finally { await press.release(); }
      assert.isTrue(result.flags[SCOPE].passed, "the Casting Test succeeded");
      const rec = offer.flags[SCOPE].vcTalent.swallow;
      const back = Math.max(1, Number(rec.tier) || 1);
      await until(() => murmurOf(vc).value === 2, "4 Murmur");
      await until(() => manaOf(vc).value === mana.max - 3 + back, `rank 2: Mana back equal to the spell's tier (${back})`);
      assert.include(vc.getFlag(SCOPE, VC_TALENTS["swallow-the-spell"].flag)?.[rec.cast] ?? [], vc.uuid, "the Voidcaller spared from this cast");
      const health = vc.system.health.value;
      const said = await told(async () => { await applyRow(bolt, 0); await sleep(1500); });
      assert.equal(vc.system.health.value, health, "the spell does nothing to the Voidcaller");
      assert.ok(said.some(w => w.includes(vc.name)), `said in words: ${said.join(" | ")}`);
    });
  });
}
