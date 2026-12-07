/**
 * **07's TWO NEW PALADIN SPELLS, LIVE** (D-2232; the lead, 2026-12-06: *"Replace the two spells for the paladin
 * with new utility or party buff options that fit the lore and do something different than the blessings."*).
 * Resistance Aura and Hand of Protection driven through the real doors under the animation recorder: the
 * Spells tab's door (`castSpell`), the aura door, a token's walk, the card's Apply, the damage door and the
 * Sustain's Stop.
 *
 * - **Resistance Aura** (the lead, 2026-12-06: *"Aura should apply as allies come in and out of the
 *   radius."*): the cast sustains it and its card offers no Apply; the aura door lays Ward 2 against Fire,
 *   Frost and Shadow on the Paladin and the ally beside them and on no enemy; the ally walks out past 20 feet
 *   and loses it, walks back and regains it; the cast cue plays and the ring stands under the Paladin while
 *   the Sustain holds; the Stop lifts every laid Ward and ends the ring.
 * - **Hand of Protection** (the lead: *"the GM can police that"*): the Apply lays one effect carrying the
 *   potion's physical carrier and nothing else; a Physical blow takes nothing and a Fire blow lands;
 *   deleting the effect (the target ending it on its turn) lets a Physical blow through; its cast cue plays
 *   the gold dome. *Cannot attack or cast* is the table's, so no door refuses the target.
 *
 * Run alone with `QUENCH_BATCH=azeroth-rpg.paladin-spells`. Every document a test makes is deleted in `after`.
 */

import { cleanup, made, makeCharacter, makeNpc, pinDie, settle, tokenData, tokenDrawn, warnings } from "./fixtures.mjs";
import { ANIMATIONS_SETTING, ANIMATION_LOOPS_SETTING, ANIMATION_SOUNDS_SETTING, ROLL_DIALOG_SETTING } from "../settings.mjs";
import { CARD_ACTIONS } from "../dice/chat.mjs";
import { animationAvailability, moduleOn, soundsOn } from "../animation/availability.mjs";
import { INVULNERABILITY_POTION_FLAG } from "../rules/invulnerability-potion.mjs";
import { AURA_FLAG } from "../rules/auras.mjs";
import { SPELL_AURA_KEY } from "../rules/sustained-auras.mjs";

const SCOPE = "azeroth-rpg";

/** Wait for a condition, or say what was being waited for. */
async function until(fn, what, ms = 20000) {
  const start = Date.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() - start > ms) throw new Error(`timed out waiting for ${what}`);
    await new Promise(r => setTimeout(r, 50));
  }
}

const api = () => game.system.azeroth.animations;
const workflows = () => game.system.azeroth.workflows;
const parsed = message => new DOMParser().parseFromString(message.content, "text/html");
const spellNamed = (actor, name) => actor.items.find(i => i.type === "spell" && i.name === name) ?? null;
const sustains = (actor, name) => (actor.getFlag(SCOPE, "sustaining") ?? []).some(s => s?.name === name);
const laidBy = (actor, name) => [...actor.effects].find(e => e.name === name || e.name?.startsWith(`${name} `)) ?? null;
const manaOf = actor => actor.poolSnapshot().find(p => p.name === "mana") ?? null;
/** The aura door's laid effect a held Sustain's aura put on this creature, or null. */
const auraOn = actor => [...actor.effects].find(e => String(e.flags?.[SCOPE]?.[AURA_FLAG]?.key ?? "").includes(`:${SPELL_AURA_KEY}:`)) ?? null;
const wardsOf = actor => ({ fire: actor.system.ward?.fire ?? 0, frost: actor.system.ward?.frost ?? 0, shadow: actor.system.ward?.shadow ?? 0, fel: actor.system.ward?.fel ?? 0 });

/** Walk a token to a row and wait until its document stands there (v14 interpolates a move, D-669). */
async function walkTo(actor, y) {
  const doc = actor.getActiveTokens(true)[0].document;
  await doc.update({ y });
  await until(() => doc.y === y, `${actor.name} standing at y ${y}`, 30000);
}

/** A target snapshot, as `targetSnapshots` shapes one. */
const rowOf = actor => ({
  tokenId: actor.getActiveTokens?.(true)?.[0]?.id ?? null, sceneId: canvas?.scene?.id ?? null, actorId: actor.id, name: actor.name, defense: 10,
  apByLocation: { body: 0, head: 0, limb: 0 }, absent: [], wardBySchool: {}, schoolArmor: {}, immune: [], vulnerable: [],
  statuses: [...(actor.statuses ?? [])], conditions: {}, size: null, swarm: false, creatureType: null, acted: null,
  health: { value: actor.system?.health?.value ?? 0, max: actor.system?.health?.max ?? 0 }
});

/** Whether a key is an exact leaf of the running client's Sequencer database. */
function liveLeaf(key) {
  const db = globalThis.Sequencer?.Database;
  if (!db) return false;
  try {
    return db.entryExists(key) && (db.getPathsUnder(key) || []).length === 0;
  } catch {
    return false;
  }
}

/** The actor's Mana filled to its maximum (a new character starts its pool empty). */
async function fillMana(actor) {
  const pool = manaOf(actor);
  if (!pool) throw new Error(`${actor.name} holds no Mana pool`);
  await actor.updatePool({ itemId: pool.itemId, kind: pool.kind, value: pool.max });
  await until(() => manaOf(actor)?.value === pool.max && pool.max > 0, `${actor.name}'s Mana at ${pool.max}`);
}

/** What the last refused cast said, so an assertion can print it. */
let lastSaid = [];

/** Cast a known spell through the real door with the die pinned and the dialog skipped. */
async function cast(actor, name, { targets = [], face = 18 } = {}) {
  const spell = await until(() => spellNamed(actor, name), `${name} known`);
  const unpin = pinDie(face);
  let card = null;
  try {
    lastSaid = await warnings(async () => { card = await workflows().castSpell({ actor, spell, targets, dc: 5 }); });
    if (card) made.push(card);
    return card;
  } finally {
    unpin();
  }
}

/** Press the card's Apply on every target row (the card carries one for each creature it names). */
async function applyFrom(card) {
  const buttons = [...parsed(card).querySelectorAll('[data-action="applySpellEffect"]')];
  if (!buttons.length) throw new Error(`${card.flags?.[SCOPE]?.spellName ?? "the card"} offers no Apply`);
  for (const button of buttons) await CARD_ACTIONS.applySpellEffect(button, card);
}

/** End a Sustain the Paladin still holds (a failed test above may have left one standing). */
async function endHeld(actor, name) {
  const entry = (actor.getFlag(SCOPE, "sustaining") ?? []).find(s => s?.name === name);
  if (!entry) return;
  await workflows().endSustain({ actor, cast: entry.cast ?? null, spellId: entry.spellId ?? null });
  await until(() => !sustains(actor, name), `${name}'s Sustain ended`);
}

export function paladinSpellsBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("07's Resistance Aura and Hand of Protection through the real doors (D-2232)", function () {
    const held = {};
    let recorder = null;
    let previousPlayer = null;
    let wasViewing = null;
    let paladin = null;
    let friend = null;
    let ghoul = null;
    const token = {};

    /** The last cue one trigger played for a spell, judged: a picture, a sound, every asset a live leaf. */
    function judgeCue(trigger, key, on = []) {
      const cues = recorder.cuesFor(trigger, key);
      assert.isAbove(cues.length, 0, `${key}'s ${trigger} cue never played; skips: ${recorder.skips.map(s => s.skip).join(", ") || "none"}`);
      const cue = cues.at(-1);
      assert.isTrue(cue.steps.some(s => s.kind === "effect"), `${key}'s ${trigger} cue drew no picture`);
      assert.isTrue(cue.steps.some(s => s.kind === "sound"), `${key}'s ${trigger} cue played no sound`);
      assert.deepEqual(cue.steps.map(s => s.asset).filter(a => a && !liveLeaf(a)), [], `${key}'s ${trigger} cue plays assets the live database holds no leaf for`);
      const placed = new Set(cue.steps.filter(s => s.kind === "effect").flatMap(s => [s.on, s.fromToken, s.toToken]).filter(Boolean));
      for (const id of on) assert.isTrue(placed.has(id), `${key}'s ${trigger} cue placed nothing on ${id}`);
      return cue;
    }
    const loopKeys = identifier => [...new Set(recorder.loops.filter(l => l.loop?.identifier === identifier).map(l => l.key))].filter(k => recorder.isPlaying(k));

    async function restore(what, fn) {
      try {
        await fn();
      } catch (err) {
        console.warn(`azeroth-rpg | paladin-spells teardown (${what}): ${err?.message ?? err}`);
      }
    }

    before(async function () {
      this.timeout(300000);
      for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) {
        held[key] = game.settings.get(SCOPE, key);
        await game.settings.set(SCOPE, key, true);
      }
      held.photosensitive = game.settings.get("core", "photosensitiveMode");
      if (held.photosensitive) await game.settings.set("core", "photosensitiveMode", false);
      held.dialog = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
      recorder = new (api().Recorder)();
      previousPlayer = api().director.setPlayer(recorder);
      wasViewing = canvas?.scene ?? null;

      // A Paladin at level 20 reaches a tier 3 spell (07 section 4's half caster); the spells are the pack's own.
      paladin = await makeCharacter({ name: "ZZ PS Paladin", classes: [["Paladin", 20]], spells: ["Resistance Aura", "Hand of Protection"], abilities: { str: 14, cha: 16 } });
      friend = await makeCharacter({ name: "ZZ PS Friend", classes: [["Warrior", 3]], weapons: ["Longsword"] });
      ghoul = await makeNpc("Plagued Ghoul");
      // Out of a fight an ally is a fellow member of the Party (D-658, D-755: `rules/distance.mjs#countsAsAlly`).
      for (const member of [paladin, friend]) await member.setFlag(SCOPE, "party", true);
      const scene = await Scene.create({ name: "ZZ PS Scene", width: 3000, height: 2000, grid: { type: CONST.GRID_TYPES.SQUARE, size: 100, distance: 5, units: "ft" } });
      made.push(scene);
      await scene.view();
      await until(() => canvas.ready && canvas.scene?.id === scene.id, "the scene on the board", 30000);
      const data = [];
      for (const [actor, x, side] of [[paladin, 500, "FRIENDLY"], [friend, 600, "FRIENDLY"], [ghoul, 700, "HOSTILE"]]) {
        await actor.update({ "prototypeToken.actorLink": true });
        data.push(await tokenData(actor, { x, y: 500, disposition: CONST.TOKEN_DISPOSITIONS[side] }));
      }
      await scene.createEmbeddedDocuments("Token", data);
      await until(() => [paladin, friend, ghoul].every(a => tokenDrawn(a.getActiveTokens(true)[0])), "every token drawn", 30000);
      canvas.tokens.releaseAll();
      for (const [k, a] of [["paladin", paladin], ["friend", friend], ["ghoul", ghoul]]) token[k] = a.getActiveTokens(true)[0].id;
      await settle();
      await until(() => animationAvailability().ok, `the animation gate (${animationAvailability().reason})`, 30000);
      assert.isTrue(moduleOn("sequencer"), "Sequencer is not running; this batch asserts on the pictures");
      assert.isTrue(moduleOn("JB2A_DnD5e"), "JB2A_DnD5e is not running; every picture here is its");
      assert.isTrue(soundsOn(), "sounds are off (psfx, the system switch or Sequencer's own), and this batch asserts on them");
    });

    after(async function () {
      this.timeout(300000);
      try {
        await restore("the player", () => { if (previousPlayer) api().director.setPlayer(previousPlayer); });
        await restore("the roll dialog", () => game.settings.set(SCOPE, ROLL_DIALOG_SETTING, held.dialog));
        await restore("photosensitive mode", async () => { if (held.photosensitive) await game.settings.set("core", "photosensitiveMode", true); });
        await restore("the switches", async () => {
          for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) await game.settings.set(SCOPE, key, held[key]);
        });
        await restore("the scene", async () => {
          if (wasViewing && !wasViewing.name?.startsWith("ZZ ") && game.scenes.has(wasViewing.id)) await wasViewing.view();
        });
      } finally {
        await cleanup();
      }
    });

    it("RESISTANCE AURA: the cast sustains it with no Apply; the aura follows the radius as the ally walks out and back; the ring stands while it holds; the Stop lifts every Ward", async function () {
      this.timeout(240000);
      recorder.reset();
      const before = wardsOf(friend);
      const mine = wardsOf(paladin);
      await fillMana(paladin);
      const mana = manaOf(paladin).value;
      const card = await cast(paladin, "Resistance Aura");
      assert.ok(card, `Resistance Aura was refused: ${lastSaid.join(" | ") || "nothing said"}`);
      assert.isTrue(card.flags[SCOPE].success, "the pinned 18 failed its Casting Test");
      await until(() => sustains(paladin, "Resistance Aura"), "the Paladin sustaining Resistance Aura");
      await until(() => manaOf(paladin).value === mana - 5, "5 Mana paid");
      assert.lengthOf(parsed(card).querySelectorAll('[data-action="applySpellEffect"]'), 0, "the card offers a one-off Apply beside the aura");
      const entry = (paladin.getFlag(SCOPE, "sustaining") ?? []).find(s => s?.name === "Resistance Aura");
      assert.deepEqual(entry?.[SPELL_AURA_KEY]?.ward, { schools: ["fire", "frost", "shadow"], amount: 2 }, "the Sustain entry carries no aura");
      // In the radius: the friend 5 feet off and the Paladin, the caster being an ally; never the ghoul, who is
      // no member of the Party.
      const laid = await until(() => auraOn(friend), "the aura laid on the friend", 30000);
      assert.deepEqual(laid.system.changes.map(c => [c.key, c.type, String(c.value)]).sort(),
        [["system.ward.fire", "add", "2"], ["system.ward.frost", "add", "2"], ["system.ward.shadow", "add", "2"]], "the laid changes are not 07's");
      await until(() => wardsOf(friend).fire === before.fire + 2, "the friend's Fire Ward up by 2");
      assert.deepEqual(wardsOf(friend), { ...before, fire: before.fire + 2, frost: before.frost + 2, shadow: before.shadow + 2 }, "the friend's Wards are not 07's");
      await until(() => auraOn(paladin), "the aura laid on the Paladin", 30000);
      await until(() => wardsOf(paladin).shadow === mine.shadow + 2, "the Paladin's Shadow Ward up by 2");
      assert.isNull(auraOn(ghoul), "the aura reached an enemy");
      // Out past 20 feet: the friend walks fifty feet off, away from the ghoul's row, and loses the Ward.
      await walkTo(friend, 1500);
      await until(() => !auraOn(friend), "the Ward lifted from the friend fifty feet off", 30000);
      await until(() => wardsOf(friend).fire === before.fire, "the friend's Fire Ward back");
      assert.ok(auraOn(paladin), "the Paladin lost the aura when the friend walked off");
      // Back in: the friend walks back beside the Paladin and regains it.
      await walkTo(friend, 500);
      await until(() => auraOn(friend), "the aura laid again on the friend back in the radius", 30000);
      await until(() => wardsOf(friend).frost === before.frost + 2, "the friend's Frost Ward up again");
      // The pictures: the cast cue at the Paladin and the ring under them while the Sustain holds.
      await until(() => recorder.cuesFor("cast", "resistance-aura").length, "Resistance Aura's cast cue", 15000);
      judgeCue("cast", "resistance-aura", [token.paladin]);
      const keys = await until(() => (loopKeys("resistance-aura").length ? loopKeys("resistance-aura") : null), "Resistance Aura's ring standing", 15000);
      const layers = recorder.loops.filter(l => keys.includes(l.key)).flatMap(l => l.loop?.layers ?? []);
      assert.isTrue(layers.length > 0 && layers.every(l => l.below === true), "the ring stands over the tokens");
      assert.isFalse(layers.some(l => /bless|light_orb|rune\.illusion/.test(String(l.asset))), "the ring is a Blessing's");
      // The Stop ends the Sustain, and the next aura pass lifts every laid Ward.
      await workflows().endSustain({ actor: paladin, cast: entry.cast ?? null, spellId: entry.spellId ?? null });
      await until(() => !sustains(paladin, "Resistance Aura"), "the Sustain ended");
      await until(() => !auraOn(friend) && !auraOn(paladin), "every Ward lifted with the Sustain", 30000);
      await until(() => wardsOf(friend).fire === before.fire && wardsOf(paladin).shadow === mine.shadow, "the Wards back");
      await until(() => keys.every(k => !recorder.isPlaying(k)), "the ring ended with the Sustain", 30000);
    });

    it("HAND OF PROTECTION: the Apply lays the potion's carrier alone; a Physical blow takes nothing, a Fire blow lands; the dome plays; deleting the effect lets a Physical blow through", async function () {
      this.timeout(180000);
      recorder.reset();
      await endHeld(paladin, "Resistance Aura");
      await fillMana(paladin);
      const card = await cast(paladin, "Hand of Protection", { targets: [rowOf(friend)] });
      assert.ok(card, `Hand of Protection was refused: ${lastSaid.join(" | ") || "nothing said"}`);
      assert.isTrue(card.flags[SCOPE].success, "the pinned 18 failed its Casting Test");
      await applyFrom(card);
      const laid = await until(() => laidBy(friend, "Hand of Protection"), "Hand of Protection laid on the friend");
      assert.deepEqual(laid.getFlag(SCOPE, INVULNERABILITY_POTION_FLAG), { version: 1, source: "Hand of Protection" }, "the physical carrier");
      // *Cannot attack or cast* is the GM's to police (the lead: "the GM can police that"): no door's flag rides the effect.
      assert.isUndefined(laid.getFlag(SCOPE, "cannotAttack"), "the effect carries the Boss doors' cannot-attack flag");
      assert.deepEqual([...laid.system.changes], [], "the effect carries a change 07 does not name");
      // The damage door: Physical prevented, Fire lands.
      await friend.update({ "system.health.value": friend.system.health.max });
      const full = friend.system.health.max;
      await friend.applyDamage(6, { struck: true, attack: true, type: "physical" });
      await settle();
      assert.equal(friend.system.health.value, full, "a Physical blow reduced the friend's Health");
      await friend.applyDamage(3, { struck: true, attack: true, type: "fire" });
      await until(() => friend.system.health.value === full - 3, "the Fire blow landing");
      // The picture: the dome on the friend as the spell lands (a timed spell in the table takes no loop).
      await until(() => recorder.cuesFor("cast", "hand-of-protection").length, "Hand of Protection's cast cue", 15000);
      judgeCue("cast", "hand-of-protection", [token.friend]);
      assert.lengthOf(loopKeys("hand-of-protection"), 0, "a loop stands for a timed spell");
      // The target ends the spell on its turn: the owner deletes the effect, and the protection ends with it.
      await laid.delete();
      await until(() => !laidBy(friend, "Hand of Protection"), "the effect deleted");
      const now = friend.system.health.value;
      await friend.applyDamage(2, { struck: true, attack: true, type: "physical" });
      await until(() => friend.system.health.value === now - 2, "a Physical blow landing once the spell has ended");
    });
  });
}
