/**
 * **THE SOULWARDEN'S TALENTS, THROUGH THE REAL DOORS** (04-TALENTS; the three-classes plan's slice SW-B). Every case
 * presses what a player presses: the sheet's Use for a granted talent's feature, the chooser it opens, the board pick,
 * an attack card's Apply and its condition button, the attack dialog's rider line, a card's own talent button, and the
 * ask a Reaction opens. It also holds the four features the slice carries live (Stormfall, Judgment of Valor, Measure
 * of the Worthy, Thunderfall) and the lead's ruling on O-868: the conditions go where Take the Blow moves the blow.
 *
 * Needs the Soulwarden in the classes pack (`packs:parse` and `packs:build`).
 * Run alone with `QUENCH_BATCH=azeroth-rpg.soulwarden-talents`.
 */

import { cleanup, dialogFor, give, giveTurn, made, makeCharacter, makeNpc, openSheet, pinDie, settle, untilHook, warnings } from "./fixtures.mjs";
import { attackWithDialog } from "../applications/actions.mjs";
import { afflictionsOf } from "../effects/afflictions.mjs";
import { CARD_ACTIONS } from "../dice/chat.mjs";
import { redirectCandidates } from "../effects/blow-doors.mjs";
import { AZEROTH } from "../config.mjs";
import { cardButton, chooser, featureNamed, fightWith, nextTurnUntil, pick, pressCard, pressUse, sceneWith, talentNamed, textOf, tokenOf, until } from "./quench-chronomancer-common.mjs";
import { blockOf, reactionRows } from "../applications/actions.mjs";
import { targetSnapshots } from "../applications/roll-dialog.mjs";
import { regrossRecorded } from "../rules/blow-records.mjs";
import { NEXT_ATTACK_FLAG } from "../rules/next-attack.mjs";
import { CLAIMED_FLAG } from "../rules/claimed.mjs";
import { WORTHY_FOE_FLAG } from "../rules/soulwarden-features.mjs";
import { CALL_TO_COMBAT, HANG_ON_THE_WIND, HIT_RESIST_FLAG, MOVED_BLOW_FLAG, SHIELDMATE_OATH } from "../rules/soulwarden-talents.mjs";
import { ANIMATIONS_SETTING, ANIMATION_LOOPS_SETTING, ANIMATION_SOUNDS_SETTING, ROLL_DIALOG_SETTING } from "../settings.mjs";
import { RecordingPlayer } from "./animation-recorder.mjs";
import { animationAvailability, soundsOn } from "../animation/availability.mjs";
import { SW_TALENT_ANIMATIONS } from "../rules/soulwarden-talent-animations.mjs";

const SCOPE = "azeroth-rpg";
const APPLY = 'button[data-action="applyDamage"][data-target-index="0"]';
const valorOf = actor => actor.poolSnapshot().find(p => p.kind === "momentum" && p.name === "valor") ?? null;
const valor = actor => valorOf(actor)?.value ?? 0;
const health = actor => actor.system?.health?.value ?? 0;
const claimedOn = actor => [...actor.effects].find(e => e.flags?.[SCOPE]?.[CLAIMED_FLAG]) ?? null;
const messageWhere = fn => game.messages.contents.find(fn) ?? null;
const pause = ms => new Promise(r => setTimeout(r, ms));

/**
 * A Human Soulwarden at a level, these talents taken at these ranks, the first weapon in hand, every armor named worn
 * (a shield in the off hand), its Valor pool in place and its Health full.
 */
async function wardenWith(name, level, ranks = {}, { weapons = ["Longsword"], armor = [], abilities = { str: 14, dex: 14, con: 14, wis: 14 } } = {}) {
  const sw = await makeCharacter({ name, classes: [["Soulwarden", level]], race: "Human", weapons, armor, abilities });
  await sw._talentGrant;
  for (const [talent, taken] of Object.entries(ranks)) {
    const item = await until(() => talentNamed(sw, talent), `${talent} embedded`);
    await item.update({ "system.taken": taken });
  }
  await until(() => valorOf(sw), `${name}'s Valor`);
  if (weapons.length) {
    const held = await until(() => sw.items.find(i => i.type === "weapon" && i.name === weapons[0]), `the ${weapons[0]}`);
    await held.update({ "system.equipped": true });
  }
  for (const a of armor) {
    const worn = await until(() => sw.items.find(i => i.type === "armor" && i.name === a), `the ${a}`);
    await worn.update({ "system.equipped": true });
    await until(() => sw.items.get(worn.id)?.system?.equipped === true, `the ${a} worn`);
  }
  await sw.update({ "system.health.value": sw.system.health.max });
  return sw;
}

/** Valor set by a GM's hand, through the named `hand` door. */
async function setValor(actor, value) {
  await actor.updatePool({ itemId: valorOf(actor).itemId, kind: "momentum", value }, {}, { valorGain: "hand" });
  await until(() => valor(actor) === value, `${actor.name} at ${value} Valor`);
}

/** An ally, at full Health. */
async function friend(name, { race = "Human", level = 3 } = {}) {
  const ally = await makeCharacter({ name, classes: [["Warrior", level]], race });
  await ally.update({ "system.health.value": ally.system.health.max });
  return ally;
}

/** A creature from the bestiary, renamed, with a deep Health so a test's blows never end it. */
async function beast(name, rename, { hp = null } = {}) {
  const npc = await makeNpc(name);
  // The token takes the prototype's name, so a card's target reads the renamed creature, never the block's.
  await npc.update({ name: rename, "prototypeToken.name": rename, ...(hp ?{ "system.health.max": hp, "system.health.value": hp } : {}) });
  return npc;
}

/** A real attack card, `attacker` at `victim`'s token, the die pinned (the attack door's own `rollTest`). */
async function strike(attacker, victim, { face = 19, rating = 6, weaponEffects = null, weaponId = null } = {}) {
  const token = tokenOf(victim);
  const targets = targetSnapshots(token ? [token] : []);
  const unpin = pinDie(face);
  try {
    const card = await game.system.azeroth.workflows.rollTest({
      actor: attacker, kind: "attack", dc: 10, title: "ZZ SWT blow", budget: "none",
      targets, reactions: reactionRows(targets, { attacker }),
      modifiers: [{ label: "AZEROTH.Sheet.AttackBonus", value: 3 }],
      damage: { rating, kind: "physical" },
      ...(weaponEffects ? { weaponEffects } : {}),
      ...(weaponId ? { weaponId } : {})
    });
    if (card) made.push(card);
    return card;
  } finally {
    unpin();
  }
}

/**
 * The Combat tab's own Attack for a weapon at the tokens targeted, the dialog opened, these rider lines ticked, Extra
 * Attack's second weapon picked where the dialog asks, and Roll pressed. Answers the first attack card.
 */
async function attackWith(actor, weapon, targets, riders = [], face = 19, { onDialog = null } = {}) {
  const before = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
  await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "always");
  const sheet = await openSheet(actor);
  const unpin = pinDie(face);
  canvas.tokens.setTargets(targets.map(t => t.id));
  try {
    sheet.changeTab("combat", "primary");
    await settle();
    const posted = untilHook("createChatMessage", 30000, m => m.speaker?.actor === actor.id && m.flags?.[SCOPE]?.kind === "attack");
    const control = sheet.element.querySelector(`section[data-tab="combat"] .azeroth-weapon[data-item-id="${weapon.id}"] [data-action="rollAttack"]`);
    if (!control) throw new Error(`the Combat tab draws no Attack for ${weapon.name}`);
    control.click();
    const dialog = await dialogFor(actor, 8000);
    if (!dialog) throw new Error("the attack dialog did not open");
    // A look at the dialog as drawn (agent SW-B2): the damage lines a talent ticks, before Roll is pressed.
    if (onDialog) await onDialog(dialog);
    for (const id of riders) {
      const box = dialog.element.querySelector(`input[name="rider-${id}"]`);
      if (!box) throw new Error(`the dialog draws no ${id} line`);
      if (box.disabled) throw new Error(`the ${id} line is greyed: ${box.closest("label, li, div")?.textContent?.replace(/\s+/g, " ").trim()}`);
      box.checked = true;
    }
    const select = dialog.element.querySelector('select[name="extraWeapon"]');
    if (select && !select.value) {
      const first = [...select.options].find(o => o.value && !o.disabled);
      if (first) { select.value = first.value; select.dispatchEvent(new Event("change", { bubbles: true })); }
    }
    const roll = dialog.element.querySelector('button[data-action="roll"]');
    await until(() => !roll.disabled, "the Roll button enabled", 5000);
    roll.click();
    const [card] = await posted;
    made.push(card);
    return card;
  } finally {
    unpin();
    canvas.tokens.setTargets([]);
    await sheet.close();
    await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, before);
  }
}

/** The holder's ask (`confirmHere` or Stay the Fall's own window), its button pressed. */
async function answerFor(holder, action = "yes", ms = 30000) {
  const app = await until(() => [...foundry.applications.instances.values()]
    .find(a => a.rendered && (String(a.id ?? "").startsWith(`azeroth-blow-ask-${holder.id}`) || String(a.id ?? "").startsWith(`azeroth-sw-stay-${holder.id}`))), `${holder.name}'s ask`, ms);
  const button = app.element.querySelector(`button[data-action="${action}"]`);
  if (!button) throw new Error(`${holder.name}'s ask draws no ${action}`);
  if (button.disabled) throw new Error(`${holder.name}'s ${action} is greyed: ${app.element.textContent.replace(/\s+/g, " ").trim()}`);
  button.click();
  await until(() => !app.rendered, `${holder.name}'s ask to close`);
}

/** Press the 2D board at a canvas point, as a browser does, once a pick is waiting. */
async function answerPick(point) {
  await until(() => game.system.azeroth.canvas.pickState()?.active === true || game.system.azeroth.canvas.pickState(), "a pick to wait", 15000);
  await settle();
  const client = canvas.clientCoordinatesFromCanvas(point);
  canvas.app.view.dispatchEvent(new PointerEvent("pointerdown", {
    clientX: client.x, clientY: client.y, button: 0, buttons: 1,
    pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true, cancelable: true
  }));
}

/** Take the Blow pressed from the attack card's Apply: the transfer chosen where the chooser opens, then the yes. */
async function takeTheBlowFrom(card, sw) {
  const apply = await pressCard(card, APPLY);
  try {
    const first = await until(() => [...foundry.applications.instances.values()].find(x => x.rendered && (String(x.id ?? "").startsWith("azeroth-choose-transfer-") || String(x.id ?? "").startsWith(`azeroth-blow-ask-${sw.id}`))) ?? null, "the transfer chooser or the ask", 20000);
    if (String(first.id).startsWith("azeroth-choose-transfer-")) await pick(first, "Take the Blow");
    await answerFor(sw, "yes");
  } finally {
    await apply.release();
  }
}

/** Decline whatever a blow opens within `ms` (the transfer chooser put away, a Reaction's ask answered no). */
async function declineAny(ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const app = [...foundry.applications.instances.values()].find(a => a.rendered
      && (String(a.id ?? "").startsWith("azeroth-choose-transfer-") || a.element?.classList?.contains("azeroth-blow-ask")));
    if (app) {
      const no = app.element.querySelector('button[data-action="no"]');
      if (no) no.click();
      else await app.close();
      return true;
    }
    await pause(100);
  }
  return false;
}

/** The Worthy Foe named from the sheet, on the Soulwarden's own turn. */
async function nameFoe(sw, foe, combat) {
  if (combat) await nextTurnUntil(sw, combat);
  const { card } = await pressUse(sw, "Worthy Foe", [tokenOf(foe)]);
  if (!(await card)) throw new Error("Worthy Foe posted no card");
  await until(() => sw.getFlag(SCOPE, WORTHY_FOE_FLAG)?.tokenId === tokenOf(foe).id, `${foe.name} named the Worthy Foe`);
}

/* ---- agent SW-B2's helpers: a live case for every talent the batch did not assert ---- */

/** The first target's damage on an attack card, every part together. */
const dealt = card => Number(card?.flags?.[SCOPE]?.damageByTarget?.[0]?.damage) || 0;
/** The Opportunity Attacks offered so far. */
const opportunityCards = () => game.messages.filter(m => m.flags?.[SCOPE]?.reaction === "opportunityAttack");
/** A card's markup, parsed. */
const parsed = message => new DOMParser().parseFromString(message.content, "text/html");
/** Whether a token's top-left sits in a space touching a footprint of one square at (x, y), and not on it. */
const besideOf = (doc, x, y) => Math.abs(doc.x - x) <= 100 && Math.abs(doc.y - y) <= 100 && !(doc.x === x && doc.y === y);
/** The holder's Take the Blow among the moves a blow offers, or null (`blow-doors.mjs#redirectCandidates`, which asks nothing). */
const takeTheBlowOffered = (card, target, by, holder) => redirectCandidates({ target, amount: 5, attack: true, messageId: card.id, by })
  .find(c => c.holder.uuid === holder.uuid && c.row.kind === "takeTheBlow") ?? null;
/** The Soulwarden's own Reactions left in a fight. */
const reactionsOf = (combat, actor) => combat.getCombatantsByActor(actor)[0]?.getFlag(SCOPE, "budget")?.reactions ?? null;

/** Put a token where it is asked and wait for it to arrive (D-669). */
async function moveTo(actor, x, y) {
  const doc = tokenOf(actor)?.document;
  if (!doc) throw new Error(`${actor.name} has no token on the scene`);
  await doc.update({ x, y });
  await until(() => doc.x === x && doc.y === y, `${actor.name} at ${x},${y}`);
  await settle();
  return doc;
}

/** Tick every box in a chooser of several whose label starts with one of these names, and press Choose. */
async function pickAll(app, names) {
  const boxes = [...app.element.querySelectorAll('input[name="choice"]')];
  if (!boxes.length) throw new Error("the chooser draws no boxes");
  for (const box of boxes) box.checked = names.some(n => (box.closest("label")?.textContent?.trim() ?? "").startsWith(n));
  if (boxes.filter(b => b.checked).length !== names.length) throw new Error(`the chooser offers ${boxes.map(b => b.closest("label")?.textContent?.trim()).join(" | ")}`);
  app.element.querySelector('button[data-action="choose"]').click();
  await until(() => !app.rendered, "the chooser to close");
}

/**
 * Eyir's Wings from the sheet's own Use: the board pressed at a point, then the height chooser (Hang on the Wind, Wings
 * Unfurled) and the carried chooser (Bear Aloft) answered where they are named. Answers the flight's card.
 */
async function flyTo(sw, point, { height = null, carry = null } = {}) {
  const { feature, card } = await pressUse(sw, "Eyir's Wings", []);
  await answerPick(point);
  if (height !== null) await pick(await chooser(feature, 15000), height);
  if (carry !== null) await pickAll(await chooser(feature, 15000), carry);
  return card;
}

/** A flight the door refuses: the Use made through its door, the board pressed, every warning it said. */
async function refusedFlight(sw, point) {
  return warnings(async () => {
    const run = game.system.azeroth.workflows.useFeature({ actor: sw, item: featureNamed(sw, "Eyir's Wings"), targets: [] });
    await answerPick(point);
    await run;
  });
}

export function soulwardenTalentsBatch(context) {
  const { describe, it, assert, before, after, beforeEach } = context;

  describe("The Soulwarden's talents through the sheet, the cards, the blow and the board (04, slice SW-B)", function () {
    // A page error is the smoke run's failure with no test named: each one raised while a case runs is kept against
    // that case's title, and the batch's last case fails naming them.
    const raised = [];
    let current = "";
    const onRejection = e => raised.push({ test: current, error: String(e?.reason?.message ?? e?.reason ?? e).split("\n").slice(0, 4).join(" ") });
    const onError = e => raised.push({ test: current, error: String(e?.error?.message ?? e?.message ?? e).split("\n").slice(0, 4).join(" ") });
    beforeEach(function () {
      current = this.currentTest?.title ?? "";
    });
    // And a console error, and an Active Effect update carrying a span that is not a whole number (core refuses it in
    // `updateSource` before any hook runs, so the write is read where it enters).
    const consoleError = console.error;
    const EffectClass = CONFIG.ActiveEffect.documentClass;
    const updateDocuments = EffectClass.updateDocuments;
    const notWhole = u => {
      const v = u?.duration?.value !== undefined ? u.duration.value : u?.["duration.value"];
      const startDoc = typeof (u?.start?.combat ?? u?.["start.combat"]) === "object" && (u?.start?.combat ?? u?.["start.combat"]) !== null;
      return (v !== undefined && v !== null && !Number.isInteger(v)) || startDoc;
    };
    before(async function () {
      window.addEventListener("unhandledrejection", onRejection);
      window.addEventListener("error", onError);
      console.error = (...args) => {
        raised.push({ test: current, error: `console.error: ${args.map(a => String(a?.message ?? a)).join(" ").split("\n").slice(0, 3).join(" ")}` });
        return consoleError.apply(console, args);
      };
      EffectClass.updateDocuments = async function (updates = [], operation = {}) {
        for (const u of updates ?? []) {
          if (!notWhole(u)) continue;
          const effect = operation?.parent?.effects?.get?.(u._id) ?? null;
          raised.push({ test: current, error: `a span not whole, or a document for its fight: ${JSON.stringify(u).slice(0, 300)} on ${effect?.name ?? u._id} (${operation?.parent?.name ?? "?"}); ${new Error().stack.split("\n").slice(2, 7).join(" <- ")}` });
        }
        return updateDocuments.call(this, updates, operation);
      };
    });
    after(function () {
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("error", onError);
      console.error = consoleError;
      EffectClass.updateDocuments = updateDocuments;
    });
    before(async function () {
      this.timeout(60000);
      const index = await game.packs.get("azeroth-rpg.classes").getIndex();
      if (!index.some(e => e.name === "Soulwarden")) throw new Error("the classes pack holds no Soulwarden: run packs:parse and rebuild the packs");
    });
    after(async function () {
      this.timeout(60000);
      await cleanup();
    });
    // THE RECORDER (agent SW-B2; D-729): every case below presses its talent's real door with the animation layer
    // switched on and `animation-recorder.mjs` standing in for `animation/player.mjs`, so the batch's last cases read
    // back each talent row's cue and loop as the doors played them.
    const anim = { spy: null, held: {}, previous: null, setPlayer: null };
    before(async function () {
      this.timeout(60000);
      for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) {
        anim.held[key] = game.settings.get(SCOPE, key);
        await game.settings.set(SCOPE, key, true);
      }
      anim.held.photosensitive = game.settings.get("core", "photosensitiveMode");
      if (anim.held.photosensitive) await game.settings.set("core", "photosensitiveMode", false);
      anim.spy = new RecordingPlayer();
      anim.setPlayer = game.system.azeroth.animations.director.setPlayer;
      anim.previous = anim.setPlayer(anim.spy);
    });
    after(async function () {
      this.timeout(60000);
      try {
        if (anim.setPlayer && anim.previous) anim.setPlayer(anim.previous);
        if (anim.held.photosensitive) await game.settings.set("core", "photosensitiveMode", true);
        for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) if (key in anim.held) await game.settings.set(SCOPE, key, anim.held[key]);
      } catch (err) {
        console.warn(`azeroth-rpg | soulwarden-talents recorder teardown: ${err?.message ?? err}`);
      }
    });

    it("O-868: a blow Take the Blow moves carries its conditions; the first target keeps none, the card says whom, an unmoved blow is as before", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Moved", 5);
      const ally = await friend("ZZ SWT Moved Ally");
      const raptor = await beast("Raptor", "ZZ SWT Moved Raptor", { hp: 300 });
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 900, y: 1000 }, { actor: raptor, x: 900, y: 1100, side: "hostile" }]);
        const combat = await fightWith([sw, ally, raptor]);
        await nameFoe(sw, raptor, combat);
        await nextTurnUntil(raptor, combat);
        const { weaponTraitEffects } = await import("../rules/weapon-traits.mjs");
        const bleed = weaponTraitEffects(["Bleed"], { strength: 10 });
        const BLEED = 'button[data-action="applyCondition"][data-condition="bleeding"][data-target-index="0"]';
        const card = await strike(raptor, ally, { face: 20, rating: 6, weaponEffects: bleed });
        assert.ok(await until(() => cardButton(card, BLEED), "the Bleed button on the card"), "the hit fired Bleed's condition button");
        // A condition the hit laid with no button pressed, recorded as `dice/workflows.mjs#recordLanding` records one:
        // Slowed on the ally, row 0 of the card's landing record.
        await ally.toggleStatusEffect("slowed", { active: true });
        await card.setFlag(SCOPE, "landedOnHit", [{ index: 0, id: "slowed", landed: true, had: false, prior: null }]);
        await until(() => ally.statuses.has("slowed"), "Slowed on the ally");
        await takeTheBlowFrom(card, sw);
        await until(() => sw.statuses.has("slowed") && !ally.statuses.has("slowed"), "Slowed moved from the ally to the Soulwarden", 30000);
        const said = await until(() => messageWhere(m => m.flags?.[SCOPE]?.kind === "swMovedBlow" && m.flags[SCOPE].swMovedBlow?.messageId === card.id), "the moved blow's card");
        made.push(said);
        const words = textOf(said);
        assert.include(words, game.i18n.format("AZEROTH.SwTalent.Moved.Blow", { ally: ally.name, holder: sw.name }), "the card says whom the blow landed on");
        assert.include(words, sw.name, "the card names the Soulwarden");
        assert.equal(game.messages.get(card.id).flags[SCOPE][MOVED_BLOW_FLAG]?.["0"]?.uuid, sw.uuid, "the card's row is marked moved to the Soulwarden");
        // The card's Bleed button, pressed after the move, lands on the Soulwarden.
        const press = await pressCard(card, BLEED);
        await press.release();
        await until(() => sw.statuses.has("bleeding"), "Bleeding on the Soulwarden");
        await pause(500);
        assert.isFalse(ally.statuses.has("bleeding"), "the ally keeps nothing the moved blow laid");
        // A blow nobody moves: the button lands on the creature struck, as before.
        const other = await strike(raptor, ally, { face: 20, rating: 2, weaponEffects: bleed });
        const again = await pressCard(other, BLEED);
        await again.release();
        await until(() => ally.statuses.has("bleeding"), "Bleeding on the ally from a blow not moved");
        // The press's own bookkeeping (`after-blow.mjs#markDamaged` on the raptor's combatant) lands after the status:
        // a fight deleted under it is refused at the server (*The Combat ... does not exist*), a page error.
        await pause(2000);
        await combat.delete();
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Linked Shields gives the ally beside 1 Defense; Guard and Answer blocks the blow taken (2 more at rank 2), Stormshield answers off that Block, Valor's Rebuke promises the next attack", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Guard", 5, { "Guard and Answer": 2, Stormshield: 1, "Valor's Rebuke": 1, "Linked Shields": 1 }, { armor: ["Kite shield"] });
      const ally = await friend("ZZ SWT Guarded Ally");
      const raptor = await beast("Raptor", "ZZ SWT Guard Raptor", { hp: 300 });
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        // Linked Shields reaches through the aura door only once the two stand 5 feet apart on the scene.
        const defense0 = ally.system.defense;
        // The raptor stands diagonally beside the Soulwarden (5 feet), and beside the ally.
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 900, y: 1000 }, { actor: raptor, x: 900, y: 1100, side: "hostile" }]);
        await until(() => ally.system.defense === defense0 + 1, "Linked Shields' 1 Defense on the ally beside the shield", 30000);
        const combat = await fightWith([sw, ally, raptor]);
        await nameFoe(sw, raptor, combat);
        await nextTurnUntil(raptor, combat);
        const card = await strike(raptor, ally, { face: 19, rating: 14 });
        const expected = regrossRecorded(card.flags[SCOPE].blowSpec, { apByLocation: sw.system.ap ?? {}, immune: sw.system.immune ?? [], vulnerable: sw.system.vulnerable ?? [] })?.damage;
        const off = blockOf(sw).reduction + 2;
        assert.isAbove(blockOf(sw).reduction, 0, "the Kite shield blocks");
        const sw0 = health(sw);
        const ally0 = health(ally);
        await takeTheBlowFrom(card, sw);
        await until(() => health(sw) === sw0 - Math.max(0, expected - off), `the Soulwarden losing ${expected} less the Block's ${off}`, 30000);
        assert.equal(health(ally), ally0, "the ally took none of it");
        const retort = await until(() => messageWhere(m => m.flags?.[SCOPE]?.kind === "featureEvent" && m.flags[SCOPE].featureKey === "stormshield" && m.speaker?.actor === sw.id), "Stormshield's card");
        made.push(retort);
        assert.ok(cardButton(retort, APPLY) ?? await until(() => cardButton(retort, APPLY), "Stormshield's Apply"), "Stormshield's card carries its Apply");
        const promise = await until(() => (sw.getFlag(SCOPE, NEXT_ATTACK_FLAG) ?? []).find(p => p.source === "valors-rebuke"), "Valor's Rebuke's promise");
        assert.equal(promise.damage, 1, "rank 1 adds 1 to the next attack's damage");
        assert.equal(promise.boons, 1, "and a Boon");
        await combat.delete();
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Shieldmate Oath names one ally from the sheet and refuses a second; Oathbound gives 1 Valor once a round and, at rank 2, 1 Armor Point", async function () {
      this.timeout(240000);
      const sw = await wardenWith("ZZ SWT Oath", 3, { "Shieldmate Oath": 1, Oathbound: 2 });
      const ally = await friend("ZZ SWT Shieldmate");
      const other = await friend("ZZ SWT Not Named");
      await sw.setParty(true);
      await ally.setParty(true);
      let fight = null;
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 900, y: 1000 }, { actor: other, x: 1000, y: 1000 }]);
        const ap0 = ally.system.ap?.body ?? 0;
        const { card } = await pressUse(sw, "Shieldmate Oath", [tokenOf(ally)]);
        assert.ok(await card, "the oath posted its card");
        await until(() => sw.getFlag(SCOPE, SHIELDMATE_OATH.flag)?.uuid === ally.uuid, "the Shieldmate named");
        const said = await warnings(async () => {
          await game.system.azeroth.workflows.useFeature({ actor: sw, item: featureNamed(sw, "Shieldmate Oath"), targets: targetSnapshots([tokenOf(other)]) });
        });
        assert.ok(said.some(w => w.includes(game.i18n.format("AZEROTH.SwTalent.Refuse.OathClosed", { name: sw.name, talent: "Shieldmate Oath" }))), `a second naming before a rest is refused: ${said.join(" | ")}`);
        assert.equal(sw.getFlag(SCOPE, SHIELDMATE_OATH.flag).uuid, ally.uuid, "the Shieldmate unchanged");
        await until(() => (ally.system.ap?.body ?? 0) === ap0 + 1, "Oathbound's Armor Point on the Shieldmate within 10 feet", 30000);
        fight = await fightWith([sw, ally, other]);
        const v0 = valor(sw);
        const first = ally.applyDamage(1, { struck: true, attack: true });
        await declineAny(3000);
        await first;
        await until(() => valor(sw) === v0 + 1, "1 Valor for the hit on the Shieldmate");
        const second = ally.applyDamage(1, { struck: true, attack: true });
        await declineAny(3000);
        await second;
        await pause(800);
        assert.equal(valor(sw), v0 + 1, "once a round");
      } finally {
        // A fight left standing is the next case's `game.combat`: delete it here.
        if (fight && game.combats.has(fight.id)) await fight.delete();
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Call to Combat lays its mark on the Worthy Foe for 2 Valor, its Bane falls on an attack at anyone but the Soulwarden; Weigh the Worthy whispers what it learns", async function () {
      this.timeout(240000);
      const sw = await wardenWith("ZZ SWT Call", 5, { "Call to Combat": 1, "Weigh the Worthy": 1 });
      const ally = await friend("ZZ SWT Call Ally");
      const raptor = await beast("Raptor", "ZZ SWT Called Raptor");
      await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 900, y: 1000 }, { actor: raptor, x: 1000, y: 1000, side: "hostile" }]);
      const combat = await fightWith([sw, ally, raptor]);
      try {
      await nameFoe(sw, raptor, combat);
      const weigh = await until(() => messageWhere(m => m.flags?.[SCOPE]?.kind === "swWeigh" && m.speaker?.actor === sw.id), "Weigh the Worthy's whisper");
      made.push(weigh);
      assert.isNotEmpty(weigh.whisper, "Weigh the Worthy is whispered");
      assert.include(textOf(weigh), game.i18n.format("AZEROTH.SwTalent.Weigh.Above", { foe: sw.getFlag(SCOPE, WORTHY_FOE_FLAG)?.name ?? raptor.name }), "a raptor at full Health is above half");
      await setValor(sw, 2);
      const { card } = await pressUse(sw, "Call to Combat", []);
      assert.ok(await card, "Call to Combat posted its card");
      const mark = await until(() => [...raptor.effects].find(e => e.flags?.[SCOPE]?.[CALL_TO_COMBAT.flag]?.by === sw.uuid), "the mark on the Worthy Foe");
      assert.equal(mark.flags[SCOPE][CALL_TO_COMBAT.flag].banes, 1, "a Bane at rank 1");
      await until(() => valor(sw) === 0, "2 Valor spent");
      const { callToCombatLine } = await import("../effects/soulwarden-talents.mjs");
      const line = callToCombatLine(raptor, [ally.uuid]);
      assert.equal(line?.banes, 1, "the foe's attack at the ally carries the Bane");
      assert.isTrue(line?.checked, "an automatic line");
      assert.isNull(callToCombatLine(raptor, [sw.uuid]), "no Bane on an attack at the Soulwarden");
      } finally {
        if (game.combats.has(combat.id)) await combat.delete();
      }
    });

    it("Eyir's Shield: a Reaction for 2 Valor, the school picked in the chooser, Ward on the Soulwarden and each ally within 10 feet", async function () {
      this.timeout(180000);
      const sw = await wardenWith("ZZ SWT Eyir Shield", 5, { "Eyir's Shield": 2 });
      const near = await friend("ZZ SWT Shield Near");
      const far = await friend("ZZ SWT Shield Far");
      // Out of a fight an ally is a Party member (`rules/distance.mjs#countsAsAlly`), so all three are put in it.
      for (const a of [sw, near, far]) await a.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: near, x: 900, y: 1000 }, { actor: far, x: 1600, y: 1000 }]);
        const ward = a => a.system?.ward?.fire ?? 0;
        const [sw0, near0, far0] = [ward(sw), ward(near), ward(far)];
        await setValor(sw, 2);
        const { feature, card } = await pressUse(sw, "Eyir's Shield", []);
        await pick(await chooser(feature), game.i18n.localize(AZEROTH.damageTypes?.fire ?? AZEROTH.schools.fire));
        assert.ok(await card, "Eyir's Shield posted its card");
        const amount = (sw.system.abilities.wis.mod ?? 0) + 1;
        await until(() => ward(near) === near0 + amount, `Ward ${amount} against Fire on the ally within 10 feet`);
        assert.equal(ward(sw), sw0 + amount, "and on the Soulwarden");
        assert.equal(ward(far), far0, "none on an ally 35 feet away");
        await until(() => valor(sw) === 0, "2 Valor spent");
      } finally {
        for (const a of [sw, near, far]) await a.setParty(false);
      }
    });

    it("Rise on Wings stands as it takes off; Hang on the Wind ends the flight aloft at the height picked; Bear Aloft sets the ally down beside; the carrier's end descends", async function () {
      this.timeout(240000);
      const sw = await wardenWith("ZZ SWT Wings", 5, { "Rise on Wings": 1, "Hang on the Wind": 1, "Bear Aloft": 1 });
      const ally = await friend("ZZ SWT Carried");
      // Out of a fight an ally is a Party member (`rules/distance.mjs#countsAsAlly`): Bear Aloft offers only an ally.
      await sw.setParty(true);
      await ally.setParty(true);
      try {
      await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 900, y: 1000 }]);
      await sw.toggleStatusEffect("prone", { active: true });
      const doc = tokenOf(sw).document;
      const allyDoc = tokenOf(ally).document;
      // What the door will read: the talents on the wings, before anything is pressed.
      const { swRanks } = await import("../effects/soulwarden-features.mjs");
      const { wingsWithTalents } = await import("../rules/soulwarden-talents.mjs");
      const wt = wingsWithTalents(swRanks(sw, "Eyir's Wings"));
      assert.equal(wt.hangCap, HANG_ON_THE_WIND.height, `Hang on the Wind read on the wings: ${JSON.stringify(swRanks(sw, "Eyir's Wings"))}`);
      assert.equal(wt.carry, 1, "Bear Aloft read on the wings");
      // Every warning the door says while the flight is judged rides the failure, so a refusal is read rather than timed out.
      const said = [];
      const warn = ui.notifications.warn.bind(ui.notifications);
      ui.notifications.warn = (m, o) => { said.push(String(m)); return warn(m, o); };
      let feature, card;
      try {
        ({ feature, card } = await pressUse(sw, "Eyir's Wings", []));
        await answerPick({ x: 1350, y: 1050 });
        const height = await chooser(feature, 15000).catch(e => { throw new Error(`${e.message}; said: ${said.join(" | ") || "nothing"}; pick: ${JSON.stringify(game.system.azeroth.canvas.pickState())}`); });
        await pick(height, game.i18n.format("AZEROTH.SwTalent.Wings.Height", { n: 20 }));
        await pick(await chooser(feature), ally.name);
      } finally {
        ui.notifications.warn = warn;
      }
      assert.ok(await card, "the flight posted its card");
      await until(() => doc.x === 1300 && doc.y === 1000, "the Soulwarden landed five squares on");
      await until(() => Number(doc.elevation) === 20, "aloft at 20 feet");
      assert.isFalse(sw.statuses.has("prone"), "Rise on Wings stood it up");
      const aloft = await until(() => [...sw.effects].find(e => e.flags?.[SCOPE]?.[HANG_ON_THE_WIND.flag]), "Hang on the Wind's carrier");
      await until(() => Math.abs(allyDoc.x - 1300) <= 100 && Math.abs(allyDoc.y - 1000) <= 100 && !(allyDoc.x === 1300 && allyDoc.y === 1000), "the ally set down beside the landing");
      assert.equal(Number(allyDoc.elevation ?? 0), 0, "the ally lands on the ground");
      await sw.deleteEmbeddedDocuments("ActiveEffect", [aloft.id]);
      await until(() => Number(doc.elevation ?? 0) === 0, "the carrier's end descends");
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Stormfall after a landing flight, with Thunderous Dive's 1 more and Charged Descent's Test and splash; Thunderfall asked after the flight's card for 4 Valor", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Dive", 14, { "Thunderous Dive": 1, "Charged Descent": 2 });
      const raptor = await beast("Raptor", "ZZ SWT Dive Raptor", { hp: 400 });
      const second = await beast("Raptor", "ZZ SWT Splash Raptor", { hp: 400 });
      await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: raptor, x: 1500, y: 1000, side: "hostile" }, { actor: second, x: 1600, y: 1000, side: "hostile" }]);
      await setValor(sw, 5);
      const doc = tokenOf(sw).document;
      const { card } = await pressUse(sw, "Eyir's Wings", []);
      await answerPick({ x: 1450, y: 1050 });
      assert.ok(await card, "the flight posted its card");
      await until(() => doc.x === 1400, "the Soulwarden landed beside the raptor");
      await answerFor(sw, "yes");
      await until(() => valor(sw) === 1, "Thunderfall cost 4 Valor (the flight was the rest's free one)");
      const thunder = await until(() => messageWhere(m => m.speaker?.actor === sw.id && m.flags?.[SCOPE]?.kind === "feature" && textOf(m).includes("Thunderfall")), "Thunderfall's card");
      made.push(thunder);
      const sword = sw.items.find(i => i.type === "weapon" && i.name === "Longsword");
      const { tierOf } = await import("../effects/soulwarden-features.mjs");
      const hit = await attackWith(sw, sword, [tokenOf(raptor)], [], 19);
      const target = hit.flags[SCOPE].targets?.[0]?.name ?? raptor.name;
      assert.include(textOf(hit), game.i18n.format("AZEROTH.Soulwarden.Stormfall.Damage", { n: tierOf(sw) + 1, target }), "Stormfall's Nature, the tier and Thunderous Dive's 1");
      const resist = await until(() => messageWhere(m => m.speaker?.actor === sw.id && m.flags?.[SCOPE]?.featureKey === "charged-descent"), "Charged Descent's Resist card");
      made.push(resist);
      assert.equal(resist.flags[SCOPE].targets?.[0]?.name, target, "the Test is the creature struck's");
      const splash = await until(() => messageWhere(m => m.speaker?.actor === sw.id && m.flags?.[SCOPE]?.title === "Charged Descent" && m.flags[SCOPE].damageType === "nature"), "Charged Descent's splash at rank 2");
      made.push(splash);
      assert.deepEqual(splash.flags[SCOPE].targets.map(t => t.name), [second.name], "the other enemy within 10 feet");
      // The numbers (agent SW-B2): the splash is half the Wisdom modifier, at least 1, and the struck creature's failed
      // Body Test (a pinned 1) lays Prone with no button pressed.
      const { chargedSplash } = await import("../rules/soulwarden-talents.mjs");
      assert.equal(splash.flags[SCOPE].damageByTarget?.[0]?.damage, chargedSplash(sw.system.abilities.wis.mod ?? 0), "the splash's Nature is half the Wisdom modifier, at least 1");
      const fail = await pressCard(resist, 'button[data-action="resistTest"][data-target-index="0"]', { face: 1 });
      try {
        await until(() => raptor.statuses.has("prone"), "Charged Descent's failed Body Test lays Prone", 30000);
      } finally {
        await fail.release();
      }
    });

    it("Judgment of Valor's line pays 2 Valor for its Holy, Searing Verdict adds 1 a rank and, at rank 2, the no-healing mark; Measure of the Worthy ignores 1 Armor Point on the Worthy Foe", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Judge", 11, { "Searing Verdict": 2 });
      const foe = await beast("Raptor", "ZZ SWT Judged Raptor", { hp: 400 });
      const other = await beast("Raptor", "ZZ SWT Unjudged Raptor", { hp: 400 });
      await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: foe, x: 900, y: 1000, side: "hostile" }, { actor: other, x: 800, y: 1100, side: "hostile" }]);
      const combat = await fightWith([sw, foe, other]);
      await nameFoe(sw, foe, combat);
      await setValor(sw, 2);
      const sword = sw.items.find(i => i.type === "weapon" && i.name === "Longsword");
      const card = await attackWith(sw, sword, [tokenOf(foe)], ["judgment-of-valor"], 19);
      const target = card.flags[SCOPE].targets?.[0]?.name ?? foe.name;
      const n = Math.max(1, sw.system.abilities.wis.mod ?? 0) + 2;
      assert.include(textOf(card), game.i18n.format("AZEROTH.Soulwarden.Judgment.Damage", { n, target }), "the Holy, the Wisdom modifier and Searing Verdict's 2");
      await until(() => [...foe.effects].some(e => JSON.stringify(e.flags?.[SCOPE] ?? {}).includes("searing-verdict")), "Searing Verdict's no-healing mark on the foe");
      // Measure of the Worthy: the same pinned blow at the Worthy Foe and at another raptor of the same block.
      const atFoe = await strike(sw, foe, { face: 19, rating: sword.system.rating, weaponId: sword.id });
      const atOther = await strike(sw, other, { face: 19, rating: sword.system.rating, weaponId: sword.id });
      const ap = foe.system.ap?.body ?? 0;
      assert.equal(atFoe.flags[SCOPE].damageByTarget[0].damage - atOther.flags[SCOPE].damageByTarget[0].damage, Math.min(1, ap), "1 Armor Point ignored on the Worthy Foe alone");
      await combat.delete();
    });

    it("Reclaimer adds Holy equal to its rank against an undead, and nothing against a living creature", async function () {
      this.timeout(180000);
      const sw = await wardenWith("ZZ SWT Reclaimer", 5, { Reclaimer: 1 });
      const zombie = await beast("Risen Zombie", "ZZ SWT Zombie", { hp: 300 });
      const raptor = await beast("Raptor", "ZZ SWT Living Raptor", { hp: 300 });
      await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: zombie, x: 900, y: 1000, side: "hostile" }, { actor: raptor, x: 800, y: 1100, side: "hostile" }]);
      const sword = sw.items.find(i => i.type === "weapon" && i.name === "Longsword");
      const atDead = await attackWith(sw, sword, [tokenOf(zombie)], [], 19);
      assert.include(textOf(atDead), game.i18n.format("AZEROTH.SwTalent.Reclaimer.Damage", { n: 1, target: atDead.flags[SCOPE].targets[0].name }), "Reclaimer's Holy on the undead");
      const atLiving = await attackWith(sw, sword, [tokenOf(raptor)], [], 19);
      const livingName = atLiving.flags[SCOPE].targets?.[0]?.name ?? raptor.name;
      assert.notInclude(textOf(atLiving), game.i18n.format("AZEROTH.SwTalent.Reclaimer.Damage", { n: 1, target: livingName }), "nothing on a living creature");
    });

    it("Stormspear: a thrown spear's Nature once a turn, and at rank 2 the leap's button makes one attack at a creature within 10 feet", async function () {
      this.timeout(240000);
      const sw = await wardenWith("ZZ SWT Spear", 5, { Stormspear: 2 }, { weapons: ["Spear"] });
      const raptor = await beast("Raptor", "ZZ SWT Speared Raptor", { hp: 300 });
      const next = await beast("Raptor", "ZZ SWT Leapt Raptor", { hp: 300 });
      // 15 feet off: past reach, so the dialog opens as a throw.
      await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: raptor, x: 1100, y: 1000, side: "hostile" }, { actor: next, x: 1200, y: 1000, side: "hostile" }]);
      const spear = sw.items.find(i => i.type === "weapon" && i.name === "Spear");
      const card = await attackWith(sw, spear, [tokenOf(raptor)], [], 19);
      assert.equal(card.flags[SCOPE].strike?.rangeKind, "thrown", "the spear was thrown");
      const target = card.flags[SCOPE].targets[0].name;
      assert.include(textOf(card), game.i18n.format("AZEROTH.SwTalent.Stormspear.Damage", { n: Math.max(1, sw.system.abilities.wis.mod ?? 0), target }), "Stormspear's Nature on the hit");
      const leap = await until(() => messageWhere(m => m.speaker?.actor === sw.id && m.flags?.[SCOPE]?.swStormspear), "Stormspear's leap card");
      made.push(leap);
      const posted = untilHook("createChatMessage", 30000, m => m.speaker?.actor === sw.id && m.flags?.[SCOPE]?.kind === "attack");
      const press = await pressCard(leap, '[data-sw-talent-press="stormspear"]', { face: 19 });
      try {
        const [second] = await posted;
        made.push(second);
        assert.equal(second.flags[SCOPE].targets[0].name, next.name, "the leap's attack is at the other creature");
        assert.notInclude(textOf(second), game.i18n.format("AZEROTH.SwTalent.Stormspear.Damage", { n: Math.max(1, sw.system.abilities.wis.mod ?? 0), target: next.name }), "the leap's own hit carries no second Stormspear");
      } finally {
        await press.release();
      }
    });

    it("Valor Rewarded: the Worthy Foe dropping to 0 Health gives 1 Valor a rank", async function () {
      this.timeout(180000);
      const sw = await wardenWith("ZZ SWT Rewarded", 5, { "Valor Rewarded": 2 });
      const raptor = await beast("Raptor", "ZZ SWT Rewarding Raptor");
      await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: raptor, x: 1000, y: 1000, side: "hostile" }]);
      const combat = await fightWith([sw, raptor]);
      await nameFoe(sw, raptor, combat);
      const v0 = valor(sw);
      await raptor.applyDamage(health(raptor) + 20, { struck: true });
      await until(() => valor(sw) === v0 + 2, "2 Valor for the foe's fall");
      await until(() => !sw.getFlag(SCOPE, WORTHY_FOE_FLAG), "the Worthy Foe ends at 0 Health");
      await combat.delete();
    });

    it("Sent Back: Stay the Fall's third choice heals twice the tier, lays no Claimed, and is spent for the encounter", async function () {
      this.timeout(240000);
      const sw = await wardenWith("ZZ SWT Sent", 5, { "Sent Back": 1 });
      const ally = await friend("ZZ SWT Sent Ally");
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 1000, y: 1000 }]);
        await setValor(sw, 1);
        const blow = ally.applyDamage(health(ally) + 5, { struck: true, attack: true, location: "body" });
        await answerFor(sw, "sendBack");
        await blow;
        const { tierOf } = await import("../effects/soulwarden-features.mjs");
        await until(() => health(ally) === 2 * tierOf(sw), "the ally back on its feet at twice the tier");
        assert.isNull(claimedOn(ally), "no Claimed");
        const { sentBackOpen } = await import("../effects/soulwarden-talents.mjs");
        assert.isFalse(sentBackOpen(sw), "spent for the encounter");
        await until(() => messageWhere(m => m.speaker?.actor === sw.id && m.flags?.[SCOPE]?.featureKey === "sent-back"), "Sent Back's card");
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Snatch from the Fray: an enemy ending a move beside an ally offers the Soulwarden a card; the press pays 2 Valor and carries the ally to the space picked", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Snatch", 5, { "Snatch from the Fray": 1 });
      const ally = await friend("ZZ SWT Snatched");
      const raptor = await beast("Raptor", "ZZ SWT Snatching Raptor", { hp: 300 });
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 1100, y: 1000 }, { actor: raptor, x: 1600, y: 1000, side: "hostile" }]);
        await fightWith([sw, ally, raptor]);
        await setValor(sw, 2);
        const raptorDoc = tokenOf(raptor).document;
        const allyDoc = tokenOf(ally).document;
        const offered = untilHook("createChatMessage", 30000, m => m.flags?.[SCOPE]?.kind === "swSnatchOffer");
        await raptorDoc.update({ x: 1200 });
        await until(() => raptorDoc.x === 1200, "the raptor beside the ally");
        const [offer] = await offered;
        made.push(offer);
        assert.include(textOf(offer), sw.name, "the offer names the Soulwarden");
        const press = await pressCard(offer, '[data-sw-talent-press="snatch"]');
        try {
          await answerPick({ x: 650, y: 1050 });
          const swDoc = tokenOf(sw).document;
          await until(() => swDoc.x === 600 && swDoc.y === 1000, "the Soulwarden flew to the space picked", 30000);
          await until(() => Math.abs(allyDoc.x - 600) <= 100 && Math.abs(allyDoc.y - 1000) <= 100 && allyDoc.x !== 1100, "the ally set down beside it", 30000);
          await until(() => valor(sw) === 0, "2 Valor spent");
        } finally {
          await press.release();
        }
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    /* ---- agent SW-B2: a live case for every talent the cases above embed and never assert ---- */

    it("O-868 with two conditions: both the hit laid move to the Soulwarden, and the ally keeps neither", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Two Moved", 5);
      const ally = await friend("ZZ SWT Two Moved Ally");
      const raptor = await beast("Raptor", "ZZ SWT Two Moved Raptor", { hp: 300 });
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 900, y: 1000 }, { actor: raptor, x: 900, y: 1100, side: "hostile" }]);
        const combat = await fightWith([sw, ally, raptor]);
        await nameFoe(sw, raptor, combat);
        await nextTurnUntil(raptor, combat);
        const card = await strike(raptor, ally, { face: 20, rating: 6 });
        // Two conditions the hit laid with no button pressed, recorded as `dice/workflows.mjs#recordLanding` records them.
        await ally.toggleStatusEffect("slowed", { active: true });
        await ally.toggleStatusEffect("blinded", { active: true });
        await card.setFlag(SCOPE, "landedOnHit", [
          { index: 0, id: "slowed", landed: true, had: false, prior: null },
          { index: 0, id: "blinded", landed: true, had: false, prior: null }
        ]);
        await until(() => ally.statuses.has("slowed") && ally.statuses.has("blinded"), "both conditions on the ally");
        await takeTheBlowFrom(card, sw);
        await until(() => sw.statuses.has("slowed") && sw.statuses.has("blinded"), "both conditions on the Soulwarden", 30000);
        await until(() => !ally.statuses.has("slowed") && !ally.statuses.has("blinded"), "neither left on the ally", 30000);
        const said = await until(() => messageWhere(m => m.flags?.[SCOPE]?.kind === "swMovedBlow" && m.flags[SCOPE].swMovedBlow?.messageId === card.id), "the moved blow's card");
        made.push(said);
        assert.deepEqual(said.flags[SCOPE].swMovedBlow.landed.map(l => l.id).sort(), ["blinded", "slowed"], "the card records both conditions");
        assert.isTrue(said.flags[SCOPE].swMovedBlow.landed.every(l => l.landed), "both landed on the Soulwarden");
        await pause(2000);
        await combat.delete();
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    // FIX-2, the R1 review's M1 (the lead on O-868: *"conditions are applied via attack. if the attack moves so does the
    // condition be applied."*): the Test a poison coating offers on the hit goes with the moved blow.
    it("FIX-2 M1: a coated blade's poison Test goes with the moved blow; a failure before the move comes off the ally, and the Test after it is the Soulwarden's", async function () {
      this.timeout(360000);
      const sw = await wardenWith("ZZ SWT Venom Warden", 5);
      const ally = await friend("ZZ SWT Venom Ally");
      const rogue = await makeCharacter({ name: "ZZ SWT Venom Rogue", classes: [["Rogue", 3]], weapons: ["Dagger"] });
      const dagger = await until(() => rogue.items.find(i => i.type === "weapon" && i.name === "Dagger"), "the dagger");
      await dagger.update({ "system.equipped": true });
      const tears = await give(rogue, "Serpent's tears");
      await game.system.azeroth.workflows.useGear({ actor: rogue, item: tears });
      await until(() => rogue.items.get(dagger.id)?.getFlag(SCOPE, "coating"), "the poison on the dagger");
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 900, y: 1000 }, { actor: rogue, x: 900, y: 1100, side: "hostile" }]);
        const combat = await fightWith([sw, ally, rogue]);
        await nameFoe(sw, rogue, combat);
        await nextTurnUntil(rogue, combat);
        // The rogue's own attack door, the ally targeted, the die pinned to hit.
        const held = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
        await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
        canvas.tokens.setTargets([tokenOf(ally).id]);
        const unpin = pinDie(18);
        let card = null;
        try {
          card = await attackWithDialog(rogue, rogue.items.get(dagger.id));
        } finally {
          unpin();
          canvas.tokens.setTargets([]);
          await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, held);
        }
        assert.ok(card, "the poisoned blow posted its card");
        made.push(card);
        assert.ok(card.flags[SCOPE].poisons?.[0], "the card offers the poison's Test");
        const RESIST = 'button[data-action="resistTest"][data-purpose="poison"][data-target-index="0"]';
        // Before the move: the ally's Test fails and it carries the poison, marked with the card's row.
        const first = await pressCard(card, RESIST, { face: 1 });
        try {
          await until(() => afflictionsOf(ally).length === 1, "the poison carried by the ally", 30000);
          // The mark is its own write after the carrier's (`chat.mjs#stampHitResist`): wait for what is asserted.
          await until(() => afflictionsOf(ally)[0]?.effect.flags?.[SCOPE]?.[HIT_RESIST_FLAG]?.messageId === card.id, "the carrier marked with the card", 30000);
        } finally {
          await first.release();
        }
        assert.equal(afflictionsOf(ally)[0].effect.flags?.[SCOPE]?.[HIT_RESIST_FLAG]?.messageId, card.id, "the carrier is marked with the card");
        // Take the Blow: the ally's poison comes off with the moved blow, and the card says the Test is the Soulwarden's.
        await takeTheBlowFrom(card, sw);
        await until(() => afflictionsOf(ally).length === 0, "the ally's poison taken off with the moved blow", 30000);
        const said = await until(() => messageWhere(m => m.flags?.[SCOPE]?.kind === "swMovedBlow" && m.flags[SCOPE].swMovedBlow?.messageId === card.id), "the moved blow's card");
        made.push(said);
        assert.include(textOf(said), game.i18n.format("AZEROTH.SwTalent.Moved.Resist", { ally: ally.name, holder: sw.name }), "the card says the Test is the Soulwarden's");
        assert.lengthOf(said.flags[SCOPE].swUndone ?? [], 1, "one effect came off the ally");
        // The row's Test now names the Soulwarden and rolls for it: a failure lays the poison on the Soulwarden.
        await until(() => cardButton(card, RESIST)?.textContent?.includes(sw.name), "the Resist names the Soulwarden");
        const second = await pressCard(card, RESIST, { face: 1 });
        try {
          await until(() => afflictionsOf(sw).length === 1, "the poison carried by the Soulwarden", 30000);
        } finally {
          await second.release();
        }
        await pause(500);
        assert.lengthOf(afflictionsOf(ally), 0, "the ally keeps none");
        await pause(2000);
        await combat.delete();
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    // FIX-2, the R1 review's M2 and m2: Take the Blow on a row already moved is refused before anything is paid.
    it("FIX-2 M2: Take the Blow is not offered on a row another move already took: nothing is asked or spent, and the blow lands on the ally", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Twice", 5);
      const ally = await friend("ZZ SWT Twice Ally");
      const raptor = await beast("Raptor", "ZZ SWT Twice Raptor", { hp: 300 });
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 900, y: 1000 }, { actor: raptor, x: 900, y: 1100, side: "hostile" }]);
        const combat = await fightWith([sw, ally, raptor]);
        await nameFoe(sw, raptor, combat);
        await nextTurnUntil(raptor, combat);
        await setValor(sw, 2);
        const card = await strike(raptor, ally, { face: 20, rating: 6 });
        // Another client's Take the Blow already moved this row (`moveConditionsHere` writes the row last).
        await card.setFlag(SCOPE, MOVED_BLOW_FLAG, { 0: { uuid: sw.uuid, name: sw.name } });
        const reactions0 = reactionsOf(combat, sw);
        const ally0 = health(ally);
        const sw0 = health(sw);
        // The candidate list skips the row (`takeTheBlowRowTaken`), so no chooser offers Take the Blow and no ask opens.
        let offered = false;
        const apply = await pressCard(card, APPLY);
        try {
          const end = Date.now() + 30000;
          while (Date.now() < end && !(health(ally) < ally0)) {
            const chooser = [...foundry.applications.instances.values()].find(x => x.rendered && String(x.id ?? "").startsWith("azeroth-choose-transfer-"));
            if (chooser?.element?.textContent?.includes("Take the Blow")) offered = true;
            if (chooser) await chooser.close();
            await pause(100);
          }
          await until(() => health(ally) < ally0, "the blow landing on the ally", 5000);
        } finally {
          await apply.release();
        }
        assert.isFalse(offered, "no transfer chooser offered Take the Blow");
        assert.isFalse([...foundry.applications.instances.values()].some(a => a.rendered && String(a.id ?? "").startsWith(`azeroth-blow-ask-${sw.id}`)), "the Soulwarden was never asked");
        assert.equal(reactionsOf(combat, sw), reactions0, "the Reaction is kept");
        assert.equal(valor(sw), 2, "no Valor moved");
        assert.equal(health(sw), sw0, "the Soulwarden took nothing");
        await pause(2000);
        await combat.delete();
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("FIX-2 M2: a Take the Blow whose conditions cannot move gives back the Reaction, says so, and leaves the blow to land where it was aimed (or to the card's review where the ally chose the move)", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Held", 5);
      const ally = await friend("ZZ SWT Held Ally");
      const raptor = await beast("Raptor", "ZZ SWT Held Raptor", { hp: 300 });
      await sw.setParty(true);
      await ally.setParty(true);
      // The lift off the ally fails, as a write the server refuses does: the move door must give back what it paid.
      const real = ally.toggleStatusEffect;
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 900, y: 1000 }, { actor: raptor, x: 900, y: 1100, side: "hostile" }]);
        const combat = await fightWith([sw, ally, raptor]);
        await nameFoe(sw, raptor, combat);
        await nextTurnUntil(raptor, combat);
        await setValor(sw, 2);
        const card = await strike(raptor, ally, { face: 20, rating: 6 });
        await ally.toggleStatusEffect("slowed", { active: true });
        await card.setFlag(SCOPE, "landedOnHit", [{ index: 0, id: "slowed", landed: true, had: false, prior: null }]);
        await until(() => ally.statuses.has("slowed"), "Slowed on the ally");
        ally.toggleStatusEffect = async function (id, options = {}) {
          if (id === "slowed" && options?.active === false) throw new Error("ZZ held: the ally's Slowed cannot be lifted");
          return real.call(this, id, options);
        };
        const reactions0 = reactionsOf(combat, sw);
        const ally0 = health(ally);
        const sw0 = health(sw);
        // A move the ally CHOSE from the transfer chooser and that did not land is the transfer contract's (the attack
        // transfer's `redirectChanged`: no other transfer stands in, and the hit waits on the card's review); a move the
        // Soulwarden was only asked about leaves the blow on the ally.
        const deliveries = () => game.messages.get(card.id)?.getFlag(SCOPE, "damageTransferDeliveries") ?? [];
        const said = await warnings(async () => {
          await takeTheBlowFrom(card, sw);
          await until(() => health(ally) < ally0 || deliveries().some(d => d?.phase === "redirectChanged"), "the blow landing on the ally, or the chosen move put to review", 30000);
        });
        assert.isTrue(said.some(s => s.includes(game.i18n.format("AZEROTH.SwTalent.Moved.Failed", { name: sw.name, talent: "Take the Blow" }))), `said in words: ${said.join(" | ")}`);
        await until(() => reactionsOf(combat, sw) === reactions0, "the Reaction given back");
        assert.equal(valor(sw), 2, "no Valor for a hit not taken");
        assert.equal(health(sw), sw0, "the Soulwarden took nothing");
        assert.isTrue(ally.statuses.has("slowed"), "the ally keeps the hit's condition, the blow being its own");
        assert.isFalse(sw.statuses.has("slowed"), "nothing landed on the Soulwarden");
        assert.isUndefined(game.messages.get(card.id).flags[SCOPE][MOVED_BLOW_FLAG]?.["0"], "the card's row is not marked moved");
        await pause(2000);
        await combat.delete();
      } finally {
        // The stub was an own property over the class's method: deleting it puts the method back.
        delete ally.toggleStatusEffect;
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Spear and Shield:a spear with a shield carried adds 1 a rank to the Damage Rating, capped at the tier, and nothing once the shield is put away", async function () {
      this.timeout(300000);
      const raptor = await beast("Raptor", "ZZ SWT Spear Shield Raptor", { hp: 400 });
      const one = await wardenWith("ZZ SWT Spear Shield 1", 5, { "Spear and Shield": 1 }, { weapons: ["Spear"], armor: ["Kite shield"] });
      const three = await wardenWith("ZZ SWT Spear Shield 3", 5, { "Spear and Shield": 3 }, { weapons: ["Spear"], armor: ["Kite shield"] });
      await sceneWith([{ actor: one, x: 800, y: 1000 }, { actor: three, x: 1000, y: 1100 }, { actor: raptor, x: 900, y: 1000, side: "hostile" }]);
      const { tierOf } = await import("../effects/soulwarden-features.mjs");
      for (const [sw, rank] of [[one, 1], [three, 3]]) {
        const spear = sw.items.find(i => i.type === "weapon" && i.name === "Spear");
        const shield = sw.items.find(i => i.type === "armor" && i.name === "Kite shield");
        const more = Math.min(rank, tierOf(sw));
        let line = null;
        const withShield = await attackWith(sw, spear, [tokenOf(raptor)], [], 19, {
          onDialog: d => { line = d.element.querySelector('input[name="line-talent-damage-spear-and-shield"]'); line = line ? { checked: line.checked } : null; }
        });
        assert.isTrue(line?.checked === true, `rank ${rank}: the dialog draws Spear and Shield's line, ticked`);
        await shield.update({ "system.equipped": false });
        await until(() => sw.items.get(shield.id)?.system?.equipped === false, "the shield put away");
        let after = "unset";
        const without = await attackWith(sw, spear, [tokenOf(raptor)], [], 19, {
          onDialog: d => { const box = d.element.querySelector('input[name="line-talent-damage-spear-and-shield"]'); after = box ? box.checked : null; }
        });
        assert.notEqual(after, true, `rank ${rank}: no ticked line with no shield carried`);
        assert.equal(dealt(withShield) - dealt(without), more, `rank ${rank} at tier ${tierOf(sw)}: ${more} more damage with the shield (${dealt(withShield)} against ${dealt(without)})`);
      }
    });

    it("Spearwall: an Opportunity Attack with a spear adds the tier to its damage and, at rank 2, its hit lays Entangled", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Spearwall", 5, { Spearwall: 2 }, { weapons: ["Spear"] });
      const raptor = await beast("Raptor", "ZZ SWT Spearwall Raptor", { hp: 400 });
      await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: raptor, x: 900, y: 1000, side: "hostile" }]);
      const combat = await fightWith([sw, raptor]);
      const before = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      try {
        await giveTurn(combat, raptor);
        await until(() => reactionsOf(combat, sw) === 1, "the Soulwarden's Reaction in hand");
        const { tierOf } = await import("../effects/soulwarden-features.mjs");
        const tier = tierOf(sw);
        // The raptor leaves the spear's 10 feet of reach: the Opportunity Attack is offered.
        const offered = opportunityCards().length;
        await moveTo(raptor, 1300, 1000);
        await until(() => opportunityCards().length === offered + 1, "the Opportunity Attack offered");
        const offer = opportunityCards().at(-1);
        made.push(offer);
        const button = parsed(offer).querySelector('[data-action="opportunityAttack"]');
        assert.equal(button?.dataset?.actorUuid, sw.uuid, "the offer is the Soulwarden's");
        await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "always");
        const unpin = pinDie(19);
        let blow = null;
        let line = null;
        try {
          const run = CARD_ACTIONS.opportunityAttack(button, game.messages.get(offer.id));
          const dialog = await dialogFor(sw, 10000);
          assert.ok(dialog, "the Opportunity Attack's dialog opened");
          const box = dialog.element.querySelector('input[name="line-talent-damage-spearwall"]');
          line = box ? { checked: box.checked } : null;
          dialog.element.querySelector('button[data-action="roll"]').click();
          blow = await run;
        } finally {
          unpin();
          canvas.tokens.setTargets([]);
          await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, before);
        }
        assert.isTrue(line?.checked === true, "the dialog draws Spearwall's line, ticked");
        assert.ok(blow, "the Opportunity Attack rolled");
        made.push(blow);
        assert.isTrue(blow.rolls?.[0]?.outcome?.success === true, "the pinned blow hit");
        await until(() => raptor.statuses.has("entangled"), "rank 2: the hit lays Entangled");
        // The same spear, the same pinned die, an ordinary attack: the difference is the tier.
        await raptor.toggleStatusEffect("entangled", { active: false });
        await until(() => !raptor.statuses.has("entangled"), "the raptor freed");
        await moveTo(raptor, 900, 1000);
        // The ordinary blow on the Soulwarden's own turn: the run plays the players' turn order (`gmOutOfTurn` off).
        await nextTurnUntil(sw, combat);
        const spear = sw.items.find(i => i.type === "weapon" && i.name === "Spear");
        const plain = await attackWith(sw, spear, [tokenOf(raptor)], [], 19);
        assert.isTrue(plain.rolls?.[0]?.outcome?.success === true, "the ordinary blow hit");
        assert.equal(dealt(blow) - dealt(plain), tier, `the Opportunity Attack deals the tier (${tier}) more (${dealt(blow)} against ${dealt(plain)})`);
      } finally {
        await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, before);
        if (game.combats.has(combat.id)) await combat.delete();
      }
    });

    it("Rooted Stand: with a shield carried, Prone and a push are refused; the first Take the Blow a round costs no Reaction, and a second that round is not offered", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Rooted", 5, { "Rooted Stand": 1 }, { armor: ["Kite shield"] });
      const ally = await friend("ZZ SWT Rooted Ally");
      const raptor = await beast("Raptor", "ZZ SWT Rooted Raptor", { hp: 400 });
      await sw.setParty(true);
      await ally.setParty(true);
      let combat = null;
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 900, y: 1000 }, { actor: raptor, x: 900, y: 1100, side: "hostile" }]);
        await until(() => [...(sw.system.conditionImmunities ?? [])].includes("prone"), "Prone among the Soulwarden's immunities");
        await warnings(() => sw.toggleStatusEffect("prone", { active: true }));
        await pause(300);
        assert.isFalse(sw.statuses.has("prone"), "Prone refused while the shield is carried");
        const { forceMove } = await import("../effects/forced-movement.mjs");
        const doc = tokenOf(sw).document;
        const pushed = await forceMove({ token: doc, from: tokenOf(raptor).center, feet: 10, toward: "away", by: raptor });
        assert.equal(pushed?.reason, "refuses", `the push refused: ${JSON.stringify(pushed)}`);
        assert.isFalse(pushed?.moved === true, "nothing moved");
        assert.deepEqual([doc.x, doc.y], [800, 1000], "the token where it stood");
        combat = await fightWith([sw, ally, raptor]);
        await nameFoe(sw, raptor, combat);
        await nextTurnUntil(raptor, combat);
        // The Reaction spent first: Rooted Stand's round is what still opens Take the Blow.
        assert.isTrue(await game.system.azeroth.workflows.spendTurnBudget(sw, "reaction"), "the Reaction spent");
        await until(() => reactionsOf(combat, sw) === 0, "no Reaction left");
        const card = await strike(raptor, ally, { face: 19, rating: 8 });
        assert.ok(takeTheBlowOffered(card, ally, raptor, sw)?.row?.freeReaction, "Take the Blow offered with no Reaction left, as Rooted Stand's first a round");
        const expected = regrossRecorded(card.flags[SCOPE].blowSpec, { apByLocation: sw.system.ap ?? {}, immune: sw.system.immune ?? [], vulnerable: sw.system.vulnerable ?? [] })?.damage;
        const sw0 = health(sw);
        const ally0 = health(ally);
        const valor0 = valor(sw);
        await takeTheBlowFrom(card, sw);
        await until(() => health(sw) === sw0 - expected, `the Soulwarden losing ${expected}`, 30000);
        assert.equal(health(ally), ally0, "the ally took none of it");
        // The blow's after-work (Take the Blow's 1 Valor for a hit taken) lands before the fight is ended below, or
        // it writes on a deleted fight.
        await until(() => valor(sw) === Math.min(valor0 + 1, valorOf(sw)?.max ?? valor0 + 1), "1 Valor for the hit taken", 30000);
        const again = await strike(raptor, ally, { face: 19, rating: 8 });
        assert.isNull(takeTheBlowOffered(again, ally, raptor, sw), "a second Take the Blow this round is not offered");
        await pause(1500);
      } finally {
        if (combat && game.combats.has(combat.id)) await combat.delete();
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Shield on Wings: Take the Blow reaches an ally 25 feet off for 1 Valor, flies the Soulwarden beside it before the blow lands, and is not offered with no Valor", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT On Wings", 5, { "Shield on Wings": 1 });
      const ally = await friend("ZZ SWT Far Ally");
      const raptor = await beast("Raptor", "ZZ SWT On Wings Raptor", { hp: 400 });
      await sw.setParty(true);
      await ally.setParty(true);
      let combat = null;
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 1300, y: 1000 }, { actor: raptor, x: 1400, y: 1000, side: "hostile" }]);
        combat = await fightWith([sw, ally, raptor]);
        await nameFoe(sw, raptor, combat);
        await nextTurnUntil(raptor, combat);
        await setValor(sw, 0);
        const unpaid = await strike(raptor, ally, { face: 19, rating: 8 });
        assert.isNull(takeTheBlowOffered(unpaid, ally, raptor, sw), "not offered with no Valor for the flight");
        await setValor(sw, 1);
        const card = await strike(raptor, ally, { face: 19, rating: 8 });
        const row = takeTheBlowOffered(card, ally, raptor, sw);
        assert.equal(row?.row?.cost?.amount, 1, "offered at 25 feet, priced 1 Valor");
        assert.isTrue(row?.row?.flyBeside === true, "with the flight beside the ally");
        const expected = regrossRecorded(card.flags[SCOPE].blowSpec, { apByLocation: sw.system.ap ?? {}, immune: sw.system.immune ?? [], vulnerable: sw.system.vulnerable ?? [] })?.damage;
        const sw0 = health(sw);
        const ally0 = health(ally);
        await takeTheBlowFrom(card, sw);
        const doc = tokenOf(sw).document;
        await until(() => besideOf(doc, 1300, 1000), "the Soulwarden flew to a space beside the ally", 30000);
        await until(() => health(sw) === sw0 - expected, `the Soulwarden losing ${expected}`, 30000);
        assert.equal(health(ally), ally0, "the ally took none of it");
        // 1 paid for the flight, 1 gained for the hit taken for an ally.
        await until(() => valor(sw) === 1, "1 Valor paid and 1 gained");
      } finally {
        if (combat && game.combats.has(combat.id)) await combat.delete();
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Shieldmate Oath at rank 2: Take the Blow answers a blow on the Shieldmate from any creature, 10 feet away", async function () {
      this.timeout(240000);
      const sw = await wardenWith("ZZ SWT Oath Two", 5, { "Shieldmate Oath": 2 });
      const ally = await friend("ZZ SWT Oath Two Mate");
      const raptor = await beast("Raptor", "ZZ SWT Unnamed Raptor", { hp: 400 });
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 1000, y: 1000 }, { actor: raptor, x: 1100, y: 1000, side: "hostile" }]);
        const { card: oath } = await pressUse(sw, "Shieldmate Oath", [tokenOf(ally)]);
        assert.ok(await oath, "the oath posted its card");
        await until(() => sw.getFlag(SCOPE, SHIELDMATE_OATH.flag)?.uuid === ally.uuid, "the Shieldmate named");
        assert.isNull(sw.getFlag(SCOPE, WORTHY_FOE_FLAG) ?? null, "no Worthy Foe named");
        const card = await strike(raptor, ally, { face: 19, rating: 8 });
        assert.equal(takeTheBlowOffered(card, ally, raptor, sw)?.feet, 10, "offered 10 feet away, from a creature that is no Worthy Foe");
        const expected = regrossRecorded(card.flags[SCOPE].blowSpec, { apByLocation: sw.system.ap ?? {}, immune: sw.system.immune ?? [], vulnerable: sw.system.vulnerable ?? [] })?.damage;
        const sw0 = health(sw);
        const ally0 = health(ally);
        await takeTheBlowFrom(card, sw);
        await until(() => health(sw) === sw0 - expected, `the Soulwarden losing ${expected}`, 30000);
        assert.equal(health(ally), ally0, "the Shieldmate took none of it");
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Long Wings carries 10 feet more a rank, Sky-Born doubles it, Rise on Wings keeps the full distance while Slowed: each flight past the reach is refused in words with nothing spent", async function () {
      this.timeout(420000);
      const cases = [
        { name: "ZZ SWT Long 1", ranks: { "Long Wings": 1 }, reach: 70 },
        { name: "ZZ SWT Long 3", ranks: { "Long Wings": 3 }, reach: 90 },
        { name: "ZZ SWT Sky-Born", ranks: { "Sky-Born": 1 }, reach: 120 },
        { name: "ZZ SWT Slowed Rise", ranks: { "Rise on Wings": 1 }, reach: 60, slowed: true },
        { name: "ZZ SWT Slowed Plain", ranks: {}, reach: 30, slowed: true }
      ];
      for (const c of cases) {
        const sw = await wardenWith(c.name, 5, c.ranks);
        await sceneWith([{ actor: sw, x: 400, y: 1000 }]);
        if (c.slowed) {
          await sw.toggleStatusEffect("slowed", { active: true });
          await until(() => sw.statuses.has("slowed"), "Slowed");
        }
        const doc = tokenOf(sw).document;
        const squares = c.reach / 5;
        // One square past the reach, refused in words before anything is paid.
        const said = await refusedFlight(sw, { x: 400 + (squares + 1) * 100 + 50, y: 1050 });
        const words = game.i18n.format("AZEROTH.Soulwarden.Refuse.FlightTooFar", { name: sw.name, feet: c.reach, flown: c.reach + 5 });
        assert.ok(said.some(w => w.includes(words)), `${c.name}: refused at ${c.reach + 5} feet: ${said.join(" | ")}`);
        assert.equal(doc.x, 400, `${c.name}: the token did not move`);
        assert.equal(Number(sw.getFlag(SCOPE, "swWings")?.restFree ?? 0), 0, `${c.name}: the free flight not spent`);
        // The whole reach, flown.
        const card = await flyTo(sw, { x: 400 + squares * 100 + 50, y: 1050 });
        assert.ok(await card, `${c.name}: the flight posted its card`);
        await until(() => doc.x === 400 + squares * 100, `${c.name}: landed ${c.reach} feet on`);
        assert.include(textOf(await card), game.i18n.format("AZEROTH.Soulwarden.Wings.Flown", { name: sw.name, feet: c.reach, paid: game.i18n.localize("AZEROTH.Soulwarden.Wings.Free.rest") }), `${c.name}: the card says ${c.reach} feet`);
      }
    });

    it("Updraft at rank 1: Eyir's Wings is free twice in a fight, and the third flight costs 1 Valor", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Updraft", 5, { Updraft: 1 });
      const raptor = await beast("Raptor", "ZZ SWT Updraft Raptor", { hp: 400 });
      await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: raptor, x: 2800, y: 1000, side: "hostile" }]);
      const combat = await fightWith([sw, raptor]);
      try {
        await setValor(sw, 1);
        const doc = tokenOf(sw).document;
        const free = game.i18n.localize("AZEROTH.Soulwarden.Wings.Free.fight");
        await nextTurnUntil(sw, combat);
        const first = await flyTo(sw, { x: 1250, y: 1050 });
        await until(() => doc.x === 1200, "the first flight landed");
        assert.include(textOf(await first), free, "the first flight this fight is free");
        const second = await flyTo(sw, { x: 850, y: 1050 });
        await until(() => doc.x === 800, "the second flight landed");
        assert.include(textOf(await second), free, "Updraft's second free flight");
        assert.equal(valor(sw), 1, "no Valor spent on either");
        // The turn's two Half-Actions are spent; the third flight waits for the Soulwarden's next turn.
        await nextTurnUntil(raptor, combat);
        await nextTurnUntil(sw, combat);
        const third = await flyTo(sw, { x: 1250, y: 1050 });
        await until(() => doc.x === 1200, "the third flight landed");
        assert.include(textOf(await third), game.i18n.format("AZEROTH.Soulwarden.Wings.Paid", { n: 1 }), "the third flight is paid");
        await until(() => valor(sw) === 0, "the third flight cost 1 Valor");
      } finally {
        if (game.combats.has(combat.id)) await combat.delete();
      }
    });

    it("Wingbeat at rank 2: each enemy within 5 feet at the take-off makes a Body Test; a failure pushes it 10 feet away, a success leaves it", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Wingbeat", 5, { Wingbeat: 2 });
      const east = await beast("Raptor", "ZZ SWT Beaten East", { hp: 400 });
      const west = await beast("Raptor", "ZZ SWT Beaten West", { hp: 400 });
      await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: east, x: 900, y: 1000, side: "hostile" }, { actor: west, x: 700, y: 1000, side: "hostile" }]);
      const posted = untilHook("createChatMessage", 60000, m => m.speaker?.actor === sw.id && m.flags?.[SCOPE]?.featureKey === "wingbeat");
      const card = await flyTo(sw, { x: 850, y: 550 });
      assert.ok(await card, "the flight posted its card");
      await until(() => tokenOf(sw).document.y === 500, "the Soulwarden flew 25 feet north");
      const [beat] = await posted;
      made.push(beat);
      const flags = beat.flags[SCOPE];
      assert.deepEqual((flags.targets ?? []).map(t => t.name).sort(), [east.name, west.name].sort(), "both enemies within 5 feet of the take-off");
      assert.equal(flags.forced?.feet, 10, "10 feet at rank 2");
      const iEast = flags.targets.findIndex(t => t.name === east.name);
      const iWest = flags.targets.findIndex(t => t.name === west.name);
      const eastDoc = tokenOf(east).document;
      const westDoc = tokenOf(west).document;
      const fail = await pressCard(beat, `button[data-action="resistTest"][data-target-index="${iEast}"]`, { face: 1 });
      try {
        await until(() => eastDoc.x === 1100 && eastDoc.y === 1000, "the failed Test pushes the east raptor 10 feet away", 30000);
      } finally {
        await fail.release();
      }
      const pass = await pressCard(beat, `button[data-action="resistTest"][data-target-index="${iWest}"]`, { face: 20 });
      await pause(2500);
      await pass.release();
      assert.deepEqual([westDoc.x, westDoc.y], [700, 1000], "a successful Test leaves the west raptor where it stood");
    });

    it("Wings Unfurled with Sky-Born: free at 0 Valor, ends 60 feet up, its Use descends; Sky-Born's 120 feet lands and 125 is refused", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Unfurled", 5, { "Sky-Born": 1, "Wings Unfurled": 1 });
      await sceneWith([{ actor: sw, x: 800, y: 1000 }]);
      await setValor(sw, 0);
      const doc = tokenOf(sw).document;
      // 10 feet across and 60 up: 70 feet, past the wings' own 60 and inside Sky-Born's 120.
      const up = await flyTo(sw, { x: 1050, y: 1050 }, { height: game.i18n.format("AZEROTH.SwTalent.Wings.Height", { n: 60 }) });
      assert.include(textOf(await up), game.i18n.localize("AZEROTH.Soulwarden.Wings.Free.chosen"), "the flight costs no Valor");
      await until(() => doc.x === 1000 && Number(doc.elevation) === 60, "aloft 60 feet above the ground");
      assert.equal(Number(sw.getFlag(SCOPE, "swWings")?.restFree ?? 0), 0, "the Short Rest's free flight is not the one spent");
      const aloft = await until(() => [...sw.effects].find(e => e.flags?.[SCOPE]?.[HANG_ON_THE_WIND.flag]?.unfurled === true), "Wings Unfurled's carrier");
      assert.ok(aloft, "the carrier says Wings Unfurled");
      const { card: down } = await pressUse(sw, "Wings Unfurled", []);
      assert.ok(await down, "Wings Unfurled's Use posted its card");
      await until(() => Number(doc.elevation ?? 0) === 0, "the Use descends to the ground");
      assert.isFalse(sw.statuses.has("prone"), "landing standing");
      // 120 feet on the ground with 0 Valor: lands.
      const far = await flyTo(sw, { x: 3450, y: 1050 }, { height: game.i18n.localize("AZEROTH.SwTalent.Wings.Ground") });
      assert.ok(await far, "the long flight posted its card");
      await until(() => doc.x === 3400, "landed 120 feet on");
      assert.equal(valor(sw), 0, "still no Valor spent");
      // 125 back: refused in words.
      const said = await warnings(async () => {
        const run = game.system.azeroth.workflows.useFeature({ actor: sw, item: featureNamed(sw, "Eyir's Wings"), targets: [] });
        await answerPick({ x: 950, y: 1050 });
        await pick(await chooser(featureNamed(sw, "Eyir's Wings"), 15000), game.i18n.localize("AZEROTH.SwTalent.Wings.Ground"));
        await run;
      });
      assert.ok(said.some(w => w.includes(game.i18n.format("AZEROTH.Soulwarden.Refuse.FlightTooFar", { name: sw.name, feet: 120, flown: 125 }))), `125 feet refused: ${said.join(" | ")}`);
      assert.equal(doc.x, 3400, "the token did not move");
    });

    it("Bear Aloft at rank 2: two allies within 5 feet ride along and are set down beside the landing", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Bear Two", 5, { "Bear Aloft": 2 });
      const a = await friend("ZZ SWT Borne A");
      const b = await friend("ZZ SWT Borne B");
      for (const x of [sw, a, b]) await x.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: a, x: 900, y: 1000 }, { actor: b, x: 800, y: 1100 }]);
        const card = await flyTo(sw, { x: 1550, y: 1050 }, { carry: [a.name, b.name] });
        assert.ok(await card, "the flight posted its card");
        const doc = tokenOf(sw).document;
        const aDoc = tokenOf(a).document;
        const bDoc = tokenOf(b).document;
        await until(() => doc.x === 1500 && doc.y === 1000, "the Soulwarden landed 35 feet on");
        await until(() => besideOf(aDoc, 1500, 1000) && besideOf(bDoc, 1500, 1000), "both allies set down beside the landing", 30000);
        assert.isFalse(aDoc.x === bDoc.x && aDoc.y === bDoc.y, "in two spaces");
        for (const x of [aDoc, bDoc]) assert.equal(Number(x.elevation ?? 0), 0, "on the ground");
        for (const ally of [a, b]) assert.include(textOf(await card), game.i18n.format("AZEROTH.SwTalent.Wings.Carried", { name: sw.name, ally: ally.name }), `the card says ${ally.name} was carried`);
      } finally {
        for (const x of [sw, a, b]) await x.setParty(false);
      }
    });

    it("Wide Claim, Keeper of the Threshold, Valiant End and Soul's Reprieve: a fall 40 feet off gives 2 Valor, Fight on costs 2, and Claimed carries the tier's Damage Rating 2 rounds longer", async function () {
      this.timeout(240000);
      const sw = await wardenWith("ZZ SWT Wide", 5, { "Wide Claim": 1, "Keeper of the Threshold": 1, "Valiant End": 3, "Soul's Reprieve": 2 });
      const ally = await friend("ZZ SWT Wide Ally");
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 1600, y: 1000 }]);
        await setValor(sw, 0);
        const bonus0 = Number(ally.system.damageBonus?.attack?.all) || 0;
        const blow = ally.applyDamage(health(ally) + 5, { struck: true, attack: true, location: "body" });
        await answerFor(sw, "fightOn");
        await blow;
        const carrier = await until(() => claimedOn(ally), "Claimed laid 40 feet away");
        // 0 held, 2 from the fall (Wide Claim's 45 feet), 2 paid (Keeper of the Threshold's 1 less).
        await until(() => valor(sw) === 0, "2 gained and 2 paid");
        const { tierOf } = await import("../effects/soulwarden-features.mjs");
        const more = Math.min(3, tierOf(sw));
        const change = (carrier.system?.changes ?? []).find(c => c.key === "system.damageBonus.attack.all");
        assert.equal(Number(change?.value), more, `Valiant End's ${more} on the carrier (rank 3 at tier ${tierOf(sw)})`);
        await until(() => (Number(ally.system.damageBonus?.attack?.all) || 0) === bonus0 + more, "the Claimed ally's Damage Rating");
        // One round of the world's clock (6 seconds) out of a fight, and 2 more for Soul's Reprieve's rank 2.
        const { untilEndOfNextTurnOrRound } = await import("../effects/durations.mjs");
        const base = untilEndOfNextTurnOrRound(ally);
        const span = carrier._source.duration;
        assert.equal(span.units, base.duration.units, "the span's units");
        assert.equal(span.value, base.duration.value + (base.duration.units === "seconds" ? 12 : 2), "2 rounds longer");
        await ally.applyHealing(1, { from: sw });
        await until(() => !claimedOn(ally), "Claimed ends when Health is regained");
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Second Claim: two allies falling in one round are both Claimed; the first Stay the Fall costs no Reaction and the second spends it", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Second", 5, { "Second Claim": 1 });
      const a = await friend("ZZ SWT Second A");
      const b = await friend("ZZ SWT Second B");
      const raptor = await beast("Raptor", "ZZ SWT Second Raptor", { hp: 400 });
      for (const x of [sw, a, b]) await x.setParty(true);
      let combat = null;
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: a, x: 900, y: 1000 }, { actor: b, x: 800, y: 1100 }, { actor: raptor, x: 2000, y: 1000, side: "hostile" }]);
        combat = await fightWith([sw, a, b, raptor]);
        await nextTurnUntil(raptor, combat);
        // 3 held, under tier 2's cap of 5 (`valor.mjs#VALOR_CAPS`), so neither fall's 2 is lost to the cap.
        await setValor(sw, 3);
        await until(() => reactionsOf(combat, sw) === 1, "the Reaction in hand");
        const first = a.applyDamage(health(a) + 5, { struck: true, attack: true, location: "body", by: raptor });
        await answerFor(sw, "fightOn");
        await first;
        await until(() => claimedOn(a), "the first ally Claimed");
        await until(() => valor(sw) === 2, "3 held, 2 from the fall, 3 paid");
        assert.equal(reactionsOf(combat, sw), 1, "the first Stay the Fall this round cost no Reaction");
        const second = b.applyDamage(health(b) + 5, { struck: true, attack: true, location: "body", by: raptor });
        await answerFor(sw, "fightOn");
        await second;
        await until(() => claimedOn(b), "the second ally Claimed while the first still is");
        assert.ok(claimedOn(a), "two Claimed at a time");
        await until(() => valor(sw) === 1, "2 more from the fall, 3 paid");
        await until(() => reactionsOf(combat, sw) === 0, "the second spent the Reaction");
        for (const x of [a, b]) await x.applyHealing(1, { from: sw });
        await until(() => !claimedOn(a) && !claimedOn(b), "both Claimed end as Health is regained");
      } finally {
        if (combat && game.combats.has(combat.id)) await combat.delete();
        for (const x of [sw, a, b]) await x.setParty(false);
      }
    });

    it("Ferry the Fallen at rank 2: Borne clear carries the ally 50 feet (past 45) and the Soulwarden flies beside where it lands", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Ferry", 5, { "Ferry the Fallen": 2 });
      const ally = await friend("ZZ SWT Ferried");
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 900, y: 1000 }, { actor: ally, x: 1100, y: 1000 }]);
        await setValor(sw, 1);
        const allyDoc = tokenOf(ally).document;
        const swDoc = tokenOf(sw).document;
        const blow = ally.applyDamage(health(ally) + 5, { struck: true, attack: true, location: "body" });
        await answerFor(sw, "borneClear");
        await answerPick({ x: 2150, y: 1050 });
        await blow;
        await until(() => allyDoc.x === 2100 && allyDoc.y === 1000, "the ally borne 50 feet clear", 30000);
        await until(() => besideOf(swDoc, 2100, 1000), "the Soulwarden flew beside where it landed", 30000);
        await until(() => valor(sw) === 0, "1 held, 2 from the fall, 3 paid");
        assert.isTrue(ally.getFlag(SCOPE, "stabilized") === true, "the ally borne clear is stabilized");
        assert.isNull(claimedOn(ally), "no Claimed for Borne clear");
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Borne Gently at rank 2: when Claimed ends and the ally falls it is stabilized, and its waiting Critical Injury is rolled twice, the lower kept", async function () {
      this.timeout(240000);
      const sw = await wardenWith("ZZ SWT Gently", 5, { "Borne Gently": 2 });
      const ally = await friend("ZZ SWT Gently Ally");
      await sw.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 1000, y: 1000 }]);
        await setValor(sw, 1);
        const blow = ally.applyDamage(health(ally) + 5, { struck: true, attack: true, location: "body" });
        await answerFor(sw, "fightOn");
        await blow;
        const carrier = await until(() => claimedOn(ally), "Claimed laid");
        const injured = untilHook("createChatMessage", 30000, m => m.speaker?.actor === ally.id && textOf(m).includes("Borne Gently"));
        await ally.deleteEmbeddedDocuments("ActiveEffect", [carrier.id]);
        const [card] = await injured;
        made.push(card);
        await until(() => ally.getFlag(SCOPE, "stabilized") === true, "the ally stabilized as it falls");
        assert.include(textOf(card), game.i18n.localize("AZEROTH.Card.CriticalInjury"), "the Critical Injury card");
        assert.include(textOf(card), "Borne Gently", "the card names Borne Gently's two dice");
      } finally {
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Snatch from the Fray at rank 2: the press pays 1 Valor", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Snatch Two", 5, { "Snatch from the Fray": 2 });
      const ally = await friend("ZZ SWT Snatched Two");
      const raptor = await beast("Raptor", "ZZ SWT Snatching Two", { hp: 300 });
      await sw.setParty(true);
      await ally.setParty(true);
      let combat = null;
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 1100, y: 1000 }, { actor: raptor, x: 1600, y: 1000, side: "hostile" }]);
        combat = await fightWith([sw, ally, raptor]);
        await setValor(sw, 1);
        const offered = untilHook("createChatMessage", 30000, m => m.flags?.[SCOPE]?.kind === "swSnatchOffer");
        await moveTo(raptor, 1200, 1000);
        const [offer] = await offered;
        made.push(offer);
        const press = await pressCard(offer, '[data-sw-talent-press="snatch"]');
        try {
          await answerPick({ x: 650, y: 1050 });
          await until(() => tokenOf(sw).document.x === 600, "the Soulwarden flew to the space picked", 30000);
          await until(() => valor(sw) === 0, "1 Valor spent at rank 2");
        } finally {
          await press.release();
        }
      } finally {
        if (combat && game.combats.has(combat.id)) await combat.delete();
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("Call to Combat at rank 2 lays 2 Banes; Eyir's Shield against Physical adds its amount to every Armor Point location", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Call Two", 5, { "Call to Combat": 2, "Eyir's Shield": 1 });
      const ally = await friend("ZZ SWT Call Two Ally");
      const raptor = await beast("Raptor", "ZZ SWT Called Two", { hp: 400 });
      for (const x of [sw, ally]) await x.setParty(true);
      let combat = null;
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 900, y: 1000 }, { actor: raptor, x: 1200, y: 1000, side: "hostile" }]);
        // Eyir's Shield, Physical, out of a fight: the Wisdom modifier on every location the Soulwarden and the ally hold.
        const apOf = a => ({ ...(a.system.ap ?? {}) });
        const [swAp, allyAp] = [apOf(sw), apOf(ally)];
        await setValor(sw, 2);
        const { feature, card } = await pressUse(sw, "Eyir's Shield", []);
        await pick(await chooser(feature), game.i18n.localize(AZEROTH.damageTypes?.physical ?? "physical"));
        assert.ok(await card, "Eyir's Shield posted its card");
        const amount = Math.max(0, sw.system.abilities.wis.mod ?? 0);
        for (const [who, was] of [[sw, swAp], [ally, allyAp]]) {
          await until(() => Object.keys(was).every(k => (who.system.ap?.[k] ?? 0) === was[k] + amount), `${who.name}: ${amount} more Armor Points at every location`);
        }
        // Call to Combat in a fight, on the Worthy Foe.
        combat = await fightWith([sw, ally, raptor]);
        await nameFoe(sw, raptor, combat);
        await setValor(sw, 2);
        const { card: called } = await pressUse(sw, "Call to Combat", []);
        assert.ok(await called, "Call to Combat posted its card");
        const mark = await until(() => [...raptor.effects].find(e => e.flags?.[SCOPE]?.[CALL_TO_COMBAT.flag]?.by === sw.uuid), "the mark on the Worthy Foe");
        assert.equal(mark.flags[SCOPE][CALL_TO_COMBAT.flag].banes, 2, "2 Banes at rank 2");
        const { callToCombatLine } = await import("../effects/soulwarden-talents.mjs");
        assert.equal(callToCombatLine(raptor, [ally.uuid])?.banes, 2, "the foe's attack at the ally carries 2 Banes");
      } finally {
        if (combat && game.combats.has(combat.id)) await combat.delete();
        for (const x of [sw, ally]) await x.setParty(false);
      }
    });

    it("Guard and Answer at rank 1, with no Stormshield: the blow taken is blocked by the shield's own Block and the card is Guard and Answer's", async function () {
      this.timeout(300000);
      const sw = await wardenWith("ZZ SWT Guard Alone", 5, { "Guard and Answer": 1 }, { armor: ["Kite shield"] });
      const ally = await friend("ZZ SWT Guard Alone Ally");
      const raptor = await beast("Raptor", "ZZ SWT Guard Alone Raptor", { hp: 300 });
      await sw.setParty(true);
      await ally.setParty(true);
      let combat = null;
      try {
        await sceneWith([{ actor: sw, x: 800, y: 1000 }, { actor: ally, x: 900, y: 1000 }, { actor: raptor, x: 900, y: 1100, side: "hostile" }]);
        combat = await fightWith([sw, ally, raptor]);
        await nameFoe(sw, raptor, combat);
        await nextTurnUntil(raptor, combat);
        const card = await strike(raptor, ally, { face: 19, rating: 14 });
        const expected = regrossRecorded(card.flags[SCOPE].blowSpec, { apByLocation: sw.system.ap ?? {}, immune: sw.system.immune ?? [], vulnerable: sw.system.vulnerable ?? [] })?.damage;
        const off = blockOf(sw).reduction;
        assert.isAbove(off, 0, "the Kite shield blocks");
        const sw0 = health(sw);
        const valor0 = valor(sw);
        await takeTheBlowFrom(card, sw);
        await until(() => health(sw) === sw0 - Math.max(0, expected - off), `the Soulwarden losing ${expected} less the Block's ${off} (rank 1 adds none)`, 30000);
        const said = await until(() => messageWhere(m => m.flags?.[SCOPE]?.kind === "featureEvent" && m.flags[SCOPE].featureKey === "guard-and-answer" && m.speaker?.actor === sw.id), "Guard and Answer's card");
        made.push(said);
        assert.include(textOf(said), game.i18n.format("AZEROTH.SwTalent.Guard.Blocked", { name: sw.name, ally: ally.name, n: Math.min(off, expected) }), "the card says what the Block took");
        await until(() => valor(sw) === Math.min(valor0 + 1, valorOf(sw)?.max ?? valor0 + 1), "1 Valor for the hit taken", 30000);
        await pause(1500);
      } finally {
        if (combat && game.combats.has(combat.id)) await combat.delete();
        await sw.setParty(false);
        await ally.setParty(false);
      }
    });

    it("every talent row played its picture and its sound when the cases above pressed its door: twelve cues, each an effect step and a sound step on a leaf the running database holds, and Hang on the Wind and Call to Combat stood as loops", async function () {
      this.timeout(60000);
      const spy = anim.spy;
      // The libraries judged where a cue can be read back; off, the batch says so in words rather than failing.
      const availability = animationAvailability({ requireSettled: false });
      if (!availability.ok && availability.reason !== "noCanvas") this.skip(`the animation libraries are not active here (${availability.reason})`);
      if (!soundsOn()) this.skip("PSFX or the sound switches are off here, so no sound step is planned");
      const missing = [];
      for (const key of Object.keys(SW_TALENT_ANIMATIONS)) {
        const cues = spy.cues.filter(c => c.record?.identifier === key);
        if (!cues.length) {
          const skips = spy.skips.filter(s => s.record?.identifier === key).map(s => s.skip);
          missing.push(`${key} (skips: ${skips.join(", ") || "none"})`);
          continue;
        }
        const steps = cues.flatMap(c => c.steps ?? []);
        const loopLayers = spy.loops.filter(l => l.loop?.identifier === key).flatMap(l => l.loop?.layers ?? []);
        // Hang on the Wind's cue is the beat of wings alone; its picture is the light standing under the Soulwarden.
        assert.ok(steps.some(s => s.kind === "effect") || loopLayers.some(s => s.kind === "effect"), `${key}: an effect step`);
        assert.ok(steps.some(s => s.kind === "sound"), `${key}: a sound step`);
        if (globalThis.Sequencer?.Database?.entryExists) {
          for (const s of [...steps, ...loopLayers]) assert.ok(Sequencer.Database.entryExists(s.asset), `${key}: ${s.asset} is in the running database`);
        }
      }
      assert.deepEqual(missing, [], `every talent row's door played its cue; missing: ${missing.join("; ")}; heard:${[...new Set(spy.cues.map(c => `${c.record?.trigger}:${c.record?.identifier}`))].join(", ")}`);
      for (const key of ["hang-on-the-wind", "call-to-combat"]) {
        assert.ok(spy.loops.some(l => l.loop?.identifier === key), `${key}'s loop stood while its carrier did`);
      }
    });

    it("raises no page error in any case above, nor in the cleanup that ends their fights", async function () {
      this.timeout(90000);
      current = "(the batch's cleanup)";
      await cleanup();
      await pause(2500);
      assert.deepEqual(raised, [], `page errors, by the case running when each was raised: ${JSON.stringify(raised)}`);
    });
  });
}
