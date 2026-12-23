/**
 * **EVERY ROGUE, DRUID AND RANGER ITEM WITH A ROW PLAYS A PICTURE AND A SOUND, READ BACK LIVE** (the Rogue, Druid and
 * Ranger rework's Phase 6; the lead: *"We need to include automation and any animations and sound to the build"*).
 *
 * The Witch Hunter's shape (`quench-witch-hunter-animations.mjs`): the three rework batches run again with the recorder
 * standing in for the player (D-729), and what the recorder heard in each test is kept as that test's evidence; the
 * `RDR:` tests press, on a board, the controls no rework batch presses there (the sheet's Use on every feature and
 * talent with a row, the attack dialog's finisher and rider lines, a poison on the blade, Shapeshift into a beast and
 * out of it, the Aspects, the card's Place area). Then one `it` an item judges that item's cues: heard, with an effect
 * step and a sound step, every asset a LEAF of the running client's Sequencer database, and its loop stood where it
 * has one. `rules/rdr-feature-animations.test.mjs` holds the same rows to the pack and the doors in Node.
 *
 * One batch: `azeroth-rpg.rdr-animations`. It needs `packs:build` first, as its reruns do, and SKIPS in words where
 * Sequencer or JB2A is not active.
 */

import { cleanup, dialogFor, give, giveTurn, made, makeCharacter, makeNpc, openSheet, pinDie, quietScrollingText, settle, untilHook } from "./fixtures.mjs";
import { ANIMATIONS_SETTING, ANIMATION_LOOPS_SETTING, ANIMATION_SOUNDS_SETTING, ROLL_DIALOG_SETTING } from "../settings.mjs";
import { SCENE_SETTLE, fightWith, freshTurn, pressCard, sceneWith, tokenOf, turnForward, until } from "./quench-chronomancer-common.mjs";
import { npcSwing } from "./quench-witch-hunter-common.mjs";
import { pickState } from "../canvas/place.mjs";
import { rogueReworkBatch } from "./quench-rogue-rework.mjs";
import { druidReworkBatch } from "./quench-druid-rework.mjs";
import { rangerReworkBatch } from "./quench-ranger-rework.mjs";
import { RecordingPlayer } from "./animation-recorder.mjs";
import { animationAvailability, moduleOn, sequencerOn } from "../animation/availability.mjs";
import { RDR_FEATURE_ANIMATIONS, TRICKS_MARK_KEY, DETERRENCE_FOCUS_KEY, SECOND_BATCH_STATE } from "../rules/rdr-feature-animations.mjs";

const SCOPE = "azeroth-rpg";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const api = () => game.system.azeroth.animations;
const workflows = () => game.system.azeroth.workflows;
const featureNamed = (actor, name) => actor.items.find(i => i.type === "feature" && i.name === name) ?? null;
const talentNamed = (actor, name) => actor.items.find(i => i.type === "talent" && i.name === name) ?? null;
const itemNamed = (actor, name) => actor.items.find(i => i.name === name && ["weapon", "armor", "gear"].includes(i.type)) ?? null;
const progress = line => console.debug(`[quench-progress]   RDR ${line}`);

/* ------------------------------------------------------------------ */
/*  The listener (the Witch Hunter batch's, for these three classes)   */
/* ------------------------------------------------------------------ */

const CLASS_NAMES = ["Rogue", "Druid", "Ranger"];

function roleOf(doc) {
  const actor = doc?.actor ?? null;
  if (!actor) return "gone";
  if (actor.items?.some(i => i.type === "class" && CLASS_NAMES.includes(i.name))) return "rdr";
  return actor.type === "character" ? "character" : "creature";
}

function whoOf(steps, record) {
  const ids = new Set([
    record?.source?.tokenId,
    ...(record?.targets ?? []).map(t => t?.tokenId),
    ...(steps ?? []).flatMap(s => [s.on, s.fromToken, s.toToken])
  ].filter(Boolean));
  const scene = game.scenes.get(record?.sceneId ?? "") ?? canvas?.scene ?? null;
  const out = {};
  for (const id of ids) {
    const doc = scene?.tokens?.get(id) ?? canvas?.scene?.tokens?.get(id) ?? null;
    out[id] = { name: doc?.name ?? "?", role: roleOf(doc) };
  }
  return out;
}

class NamingRecorder extends RecordingPlayer {
  playCue(steps, record = null) {
    const id = super.playCue(steps, record);
    const cue = this.cues.at(-1);
    if (id && cue?.id === id) cue.who = whoOf(steps, record);
    return id;
  }
}

function teeOf(primary, spy) {
  return {
    playCue(steps, record) { spy.playCue(steps, record); return primary.playCue(steps, record); },
    playLoop(loop) { spy.playLoop(loop); return primary.playLoop(loop); },
    endLoop(key) { spy.endLoop(key); return primary.endLoop(key); },
    activeLoops() { return primary.activeLoops(); },
    noteSkip(skip, record) { spy.noteSkip?.(skip, record); return primary.noteSkip?.(skip, record); },
    get lastLoopRefusal() { return primary.lastLoopRefusal; }
  };
}

const EVIDENCE = [];
let SPY = null;

function listening(context) {
  const { before, after } = context;
  const held = {};
  let realSet = null;
  let realReset = null;
  before(async function () {
    this.timeout(60000);
    for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) {
      held[key] = game.settings.get(SCOPE, key);
      await game.settings.set(SCOPE, key, true);
    }
    held.photosensitive = game.settings.get("core", "photosensitiveMode");
    if (held.photosensitive) await game.settings.set("core", "photosensitiveMode", false);
    EVIDENCE.length = 0;
    SPY = new NamingRecorder();
    const director = api().director;
    realSet = director.setPlayer;
    realReset = director.resetPlayer;
    held.player = realSet(SPY);
    director.setPlayer = next => {
      if (!next || next === SPY) realSet(SPY);
      else realSet(teeOf(next, SPY));
      return SPY;
    };
    director.resetPlayer = () => realSet(SPY);
    SCENE_SETTLE.wait = async () => {
      const start = Date.now();
      while (Date.now() - start < 8000) {
        const state = animationAvailability();
        if (state.ok || !["unsettled", "noCanvas"].includes(state.reason)) return;
        await sleep(100);
      }
    };
  });
  after(async function () {
    this.timeout(60000);
    SCENE_SETTLE.wait = null;
    const director = api().director;
    if (realSet) director.setPlayer = realSet;
    if (realReset) director.resetPlayer = realReset;
    if (realSet && held.player) realSet(held.player);
    if (held.photosensitive) await game.settings.set("core", "photosensitiveMode", true);
    for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) {
      if (key in held) await game.settings.set(SCOPE, key, held[key]);
    }
  });
}

function recording(context, batch) {
  const it = (title, fn) => context.it(title, async function () {
    const mocha = this;
    const ctx = Object.create(mocha);
    ctx.timeout = ms => (ms === undefined ? mocha.timeout() : mocha.timeout(ms + 30000));
    const mark = { cues: SPY.cues.length, skips: SPY.skips.length, loops: SPY.loops.length };
    try {
      await fn.call(ctx);
    } finally {
      await sleep(1500);
      EVIDENCE.push({ batch, title, cues: SPY.cues.slice(mark.cues), skips: SPY.skips.slice(mark.skips), loops: SPY.loops.slice(mark.loops) });
    }
  });
  return { ...context, it };
}

/* ------------------------------------------------------------------ */
/*  The judge                                                          */
/* ------------------------------------------------------------------ */

function liveLeaf(key) {
  const db = globalThis.Sequencer?.Database;
  if (!db) return false;
  try {
    return db.entryExists(key) && (db.getPathsUnder(key) || []).length === 0;
  } catch {
    return false;
  }
}

function describeSteps(cue) {
  const who = cue.who ?? {};
  const where = s => {
    if (s.on) return `on ${who[s.on]?.name ?? s.on}`;
    if (s.fromToken || s.toToken) return `${who[s.fromToken]?.name ?? s.fromToken ?? "?"} -> ${who[s.toToken]?.name ?? s.toToken ?? "?"}`;
    if (s.at) return `at (${Math.round(s.at.x)}, ${Math.round(s.at.y)})`;
    return "";
  };
  return cue.steps.map(s => `${s.kind} ${s.asset}${where(s) ? ` ${where(s)}` : ""}`);
}

const scenarios = from => EVIDENCE.filter(e => from.some(prefix => e.title.startsWith(prefix)));
const answers = (cue, want) => cue.record?.trigger === want.trigger && cue.record?.identifier === want.key
  && (!want.state || (cue.record?.states ?? []).includes(want.state));

function judge(assert, item) {
  const runs = scenarios(item.from);
  assert.isAbove(runs.length, 0, `${item.name}: none of its scenarios ran in this batch (${item.from.join(" | ")})`);
  const line = [];
  for (const want of item.expect) {
    const label = `${want.key}'s ${want.trigger} cue${want.state ? ` [${want.state}]` : ""}`;
    const cues = runs.flatMap(r => r.cues).filter(c => answers(c, want));
    if (!cues.length) {
      const said = runs.map(r => {
        const skips = r.skips.filter(s => answers({ record: s.record }, want)).map(s => s.skip);
        return `"${r.title.slice(0, 60)}" (refused: ${skips.join(", ") || "never asked"})`;
      });
      assert.fail(`${item.name}: ${label} never played in ${said.join(", ")}`);
    }
    const good = cues.find(c => c.steps.some(s => s.kind === "effect") && c.steps.some(s => s.kind === "sound")) ?? cues[0];
    assert.isTrue(good.steps.some(s => s.kind === "effect"), `${item.name}: ${label} drew no picture`);
    assert.isTrue(good.steps.some(s => s.kind === "sound"), `${item.name}: ${label} played no sound step: ${describeSteps(good).join(" | ")}`);
    const notLeaves = good.steps.map(s => s.asset).filter(a => a && !liveLeaf(a));
    assert.deepEqual(notLeaves, [], `${item.name}: ${label} plays assets the live Sequencer database holds no leaf for`);
    if (want.loop) {
      const stood = runs.flatMap(r => r.loops).some(l => l.loop?.identifier === want.key);
      assert.isTrue(stood, `${item.name}: ${want.key}'s loop never stood`);
    }
    line.push(`${want.key}/${want.trigger}${want.state ? `[${want.state}]` : ""} [${good.steps.length} steps] ${describeSteps(good).join(" | ")}`);
  }
  progress(`ANI ${item.name} :: ${line.join(" || ")}`);
}

/** Which of the classes' rows each scenario must play: the rework batches' own titles and this batch's `RDR:` cases. */
const use = (key, extra = {}) => ({ key, trigger: "use", ...extra });
const hit = key => ({ key, trigger: "hit" });
const USES = { rogue: "RDR: ROGUE USES", druid: "RDR: DRUID USES", ranger: "RDR: RANGER USES" };
const RDR_ITEMS = Object.freeze([
  /* The Rogue */
  { group: "the Rogue", name: "Pummel", from: [USES.rogue], expect: [use("pummel")] },
  { group: "the Rogue", name: "Sprint", from: ["SPRINT:"], expect: [use("sprint")] },
  { group: "the Rogue", name: "Evasion", from: ["EVASION:"], expect: [use("evasion")] },
  { group: "the Rogue", name: "Poison Craft", from: ["POISON CRAFT:", "RDR: POISON CRAFT"], expect: [use("poison-craft")] },
  { group: "the Rogue", name: "Poisoner's second batch", from: ["POISONER and", "RDR: POISON CRAFT"], expect: [use("poison-craft", { state: SECOND_BATCH_STATE })] },
  { group: "the Rogue", name: "Poisoner", from: [USES.rogue], expect: [use("poisoner")] },
  { group: "the Rogue", name: "Vanish", from: [USES.rogue], expect: [use("vanish")] },
  { group: "the Rogue", name: "Eviscerate", from: ["RDR: ROGUE ATTACKS"], expect: [hit("eviscerate")] },
  { group: "the Rogue", name: "Slice and Dice", from: ["SLICE AND DICE:", "RDR: ROGUE ATTACKS"], expect: [{ key: "slice-and-dice", trigger: "effect", state: "sliceAndDice", loop: true }] },
  { group: "the Rogue", name: "Kidney Shot", from: ["KIDNEY SHOT:", "GHOSTLY STRIKE:"], expect: [hit("kidney-shot")] },
  { group: "the Rogue", name: "Expose Armor", from: ["EXPOSE ARMOR:"], expect: [{ key: "expose-armor", trigger: "effect", state: "exposeArmor", loop: true }] },
  { group: "the Rogue", name: "Rupture", from: ["RDR: ROGUE ATTACKS"], expect: [hit("rupture")] },
  { group: "the Rogue", name: "Tricks of the Trade", from: ["TRICKS OF THE TRADE:"], expect: [use("tricks-of-the-trade"), use(TRICKS_MARK_KEY)] },
  { group: "the Rogue", name: "a venom on the blade", from: ["RDR: ROGUE ATTACKS"], expect: [hit("poison:venom")] },
  { group: "the Rogue", name: "a crippling poison on the blade", from: ["RDR: ROGUE ATTACKS"], expect: [hit("poison:cripple")] },
  { group: "the Rogue", name: "a mind poison on the blade", from: ["RDR: ROGUE ATTACKS"], expect: [hit("poison:mind")] },
  { group: "the Rogue", name: "a blinding poison on the blade", from: ["RDR: ROGUE ATTACKS"], expect: [hit("poison:sight")] },
  { group: "the Rogue", name: "Cloak of Shadows", from: [USES.rogue], expect: [use("cloak-of-shadows")] },
  { group: "the Rogue", name: "Feint", from: [USES.rogue], expect: [use("feint")] },
  { group: "the Rogue", name: "Overkill", from: [USES.rogue], expect: [use("overkill")] },
  { group: "the Rogue", name: "Preparation", from: [USES.rogue], expect: [use("preparation")] },
  { group: "the Rogue", name: "Shadow Dance", from: [USES.rogue], expect: [use("shadow-dance")] },
  { group: "the Rogue", name: "Smoke Bomb", from: [USES.rogue], expect: [use("smoke-bomb"), { key: "smoke-bomb", trigger: "region", loop: true }] },
  { group: "the Rogue", name: "Garrote", from: ["RDR: ROGUE ATTACKS"], expect: [hit("garrote")] },
  { group: "the Rogue", name: "Elusive", from: [USES.rogue], expect: [use("elusive")] },
  /* The Druid */
  { group: "the Druid", name: "Shapeshift, a travel shape and out of it", from: ["TRAVEL:"], expect: [{ key: "shapeshift", trigger: "effect", state: "stag" }, { key: "shapeshift", trigger: "effect", state: "stagLeft" }] },
  { group: "the Druid", name: "Shapeshift, a beast and out of it", from: ["RDR: DRUID SHAPES"], expect: [{ key: "shapeshift", trigger: "effect", state: "shape" }, { key: "shapeshift", trigger: "effect", state: "shapeLeft" }] },
  { group: "the Druid", name: "Oakskin", from: ["OAKSKIN:", "RDR: DRUID OAKSKIN"], expect: [use("oakskin", { loop: true })] },
  { group: "the Druid", name: "Second Spring", from: ["SECOND SPRING"], expect: [use("second-spring")] },
  { group: "the Druid", name: "Dreamwalk", from: [USES.druid], expect: [use("dreamwalk")] },
  { group: "the Druid", name: "Berserk", from: [USES.druid], expect: [use("berserk")] },
  { group: "the Druid", name: "Celestial Focus", from: [USES.druid], expect: [use("celestial-focus")] },
  { group: "the Druid", name: "Force of Nature", from: [USES.druid], expect: [use("force-of-nature")] },
  { group: "the Druid", name: "Nature's Swiftness", from: [USES.druid], expect: [use("natures-swiftness")] },
  { group: "the Druid", name: "Predator's Swiftness", from: [USES.druid], expect: [use("predators-swiftness")] },
  { group: "the Druid", name: "Survival Instincts", from: ["RDR: DRUID ATTACKS"], expect: [use("survival-instincts")] },
  { group: "the Druid", name: "Swiftmend", from: [USES.druid], expect: [use("swiftmend")] },
  { group: "the Druid", name: "Symbiosis", from: [USES.druid], expect: [use("symbiosis")] },
  { group: "the Druid", name: "Tranquillity", from: ["TRANQUILLITY", USES.druid], expect: [use("tranquillity")] },
  { group: "the Druid", name: "Typhoon", from: [USES.druid], expect: [use("typhoon"), { key: "typhoon", trigger: "region" }] },
  { group: "the Druid", name: "Wild Growth", from: [USES.druid], expect: [use("wild-growth")] },
  { group: "the Druid", name: "Feral Charge", from: ["RDR: DRUID ATTACKS"], expect: [hit("feral-charge")] },
  { group: "the Druid", name: "Mangle", from: ["RDR: DRUID ATTACKS"], expect: [hit("mangle")] },
  { group: "the Druid", name: "Rip", from: ["RDR: DRUID ATTACKS"], expect: [hit("rip")] },
  /* The Ranger */
  { group: "the Ranger", name: "Companion", from: [USES.ranger], expect: [use("companion")] },
  { group: "the Ranger", name: "Disengage", from: ["DISENGAGE:", USES.ranger], expect: [use("disengage")] },
  { group: "the Ranger", name: "Killing Ground", from: [USES.ranger], expect: [use("killing-ground"), { key: "killing-ground", trigger: "region", loop: true }] },
  { group: "the Ranger", name: "Aspect of the Hawk", from: ["ASPECTS:", "HAWK", "RDR: RANGER ASPECTS"], expect: [use("aspect-of-the-hawk", { loop: true })] },
  { group: "the Ranger", name: "Aspect of the Monkey", from: ["MONKEY", "RDR: RANGER ASPECTS"], expect: [use("aspect-of-the-monkey", { loop: true })] },
  { group: "the Ranger", name: "Aspect of the Cheetah", from: ["CHEETAH", "RDR: RANGER ASPECTS"], expect: [use("aspect-of-the-cheetah", { loop: true })] },
  { group: "the Ranger", name: "Aspect of the Beast", from: ["BEAST:", "RDR: RANGER ASPECTS"], expect: [use("aspect-of-the-beast", { loop: true })] },
  { group: "the Ranger", name: "Aspect of the Pack", from: ["PACK, WILD", "RDR: RANGER ASPECTS"], expect: [use("aspect-of-the-pack", { loop: true })] },
  { group: "the Ranger", name: "Aspect of the Wild", from: ["PACK, WILD", "RDR: RANGER ASPECTS"], expect: [use("aspect-of-the-wild", { loop: true })] },
  { group: "the Ranger", name: "Snake Trap", from: ["SNAKE TRAP:"], expect: [use("snake-trap")] },
  { group: "the Ranger", name: "Bestial Wrath", from: [USES.ranger], expect: [use("bestial-wrath")] },
  { group: "the Ranger", name: "Deterrence", from: [USES.ranger], expect: [use("deterrence")] },
  { group: "the Ranger", name: "Deterrence's Focus", from: ["SIC 'EM", USES.ranger], expect: [use(DETERRENCE_FOCUS_KEY)] },
  { group: "the Ranger", name: "Feign Death", from: [USES.ranger], expect: [use("feign-death")] },
  { group: "the Ranger", name: "Mend Pet", from: [USES.ranger], expect: [use("mend-pet")] },
  { group: "the Ranger", name: "Sic 'Em", from: ["SIC 'EM", USES.ranger], expect: [use("sic-em")] },
  { group: "the Ranger", name: "Concussive Shot", from: ["RDR: RANGER ATTACKS"], expect: [hit("concussive-shot")] },
  { group: "the Ranger", name: "Piercing Shot", from: ["RDR: RANGER ATTACKS"], expect: [hit("piercing-shot")] },
  { group: "the Ranger", name: "Trueshot", from: ["RDR: RANGER ATTACKS"], expect: [hit("trueshot")] }
]);

function verdicts(context, items) {
  const { describe, it, assert } = context;
  describe("Verified, live", function () {
    it("EVERY ROW IS JUDGED: each key the three classes' table carries is expected by an item below", function () {
      const judged = new Set(items.flatMap(i => i.expect.map(w => w.key)));
      assert.deepEqual(Object.keys(RDR_FEATURE_ANIMATIONS).filter(k => !judged.has(k)), [], "a row no item judges");
    });
    it("EVERY ASSET of the three classes' rows is a leaf of the live Sequencer database", function () {
      const assets = new Set();
      const walk = node => {
        if (Array.isArray(node)) node.forEach(walk);
        else if (node && typeof node === "object") {
          for (const [k, v] of Object.entries(node)) {
            if ((k === "asset" || k === "fallback") && typeof v === "string" && v.includes(".")) assets.add(v);
            else walk(v);
          }
        }
      };
      walk(RDR_FEATURE_ANIMATIONS);
      const notLeaves = [...assets].filter(a => !liveLeaf(a));
      assert.deepEqual(notLeaves, [], "an asset the live database holds no leaf for");
      assert.isAbove(assets.size, 20, "the walk found the assets");
    });
    for (const group of [...new Set(items.map(i => i.group))]) {
      describe(`Verified: ${group}`, function () {
        for (const item of items.filter(i => i.group === group)) {
          const title = item.expect.map(w => `${w.key} on ${w.trigger}${w.state ? ` [${w.state}]` : ""}`).join(", ");
          it(`${item.name}: ${title}, with a picture and a sound, read back live`, function () { judge(assert, item); });
        }
      });
    }
  });
}

/* ------------------------------------------------------------------ */
/*  The gaps: the controls the rework batches never press on a board   */
/* ------------------------------------------------------------------ */

/** Every pool topped up, so a press is refused for nothing it can pay. */
async function topUp(actor) {
  for (const p of actor.poolSnapshot?.() ?? []) {
    if (!(Number(p.max) > 0) || p.value >= p.max) continue;
    await actor.updatePool({ itemId: p.itemId, kind: p.kind, value: p.max }).catch(() => {});
  }
}

/** A character of a class at a level, these talents taken at rank 1, each weapon named equipped. */
async function characterAt(name, cls, { level = 20, talents = [], weapons = [], abilities = {} } = {}) {
  const actor = await makeCharacter({ name, classes: [[cls, level]], weapons, abilities: { dex: 16, wis: 16, int: 14, ...abilities } });
  await actor._talentGrant;
  for (const n of weapons) {
    const item = await until(() => itemNamed(actor, n), `${n} held`);
    if (/arrows|bolts/i.test(n)) continue;
    await item.update({ "system.equipped": true });
  }
  for (const talent of talents) {
    const t = await until(() => talentNamed(actor, talent), `${talent} on the sheet`).catch(() => null);
    if (!t) { progress(`${name}: no talent ${talent} on the sheet`); continue; }
    await t.update({ "system.taken": 1 });
  }
  await settle();
  await sleep(500);
  return actor;
}

/** Answer whatever chooser a press opens with its first open option. */
function answerChoosers() {
  let stop = false;
  const loop = (async () => {
    while (!stop) {
      for (const app of [...foundry.applications.instances.values()]) {
        if (!String(app.id ?? "").startsWith("azeroth-choose-") || !app.rendered || app._rdrAnswered) continue;
        const el = app.element;
        const select = el?.querySelector("#azeroth-choose-select");
        const box = el?.querySelector('input[name="choice"]:not([disabled])');
        const button = el?.querySelector('button[data-action="choose"]');
        if (!button) continue;
        app._rdrAnswered = true;
        if (select) {
          const option = [...select.options].find(o => o.value && !o.disabled);
          if (option) select.value = option.value;
        } else if (box) {
          box.checked = true;
          box.dispatchEvent(new Event("change", { bubbles: true }));
        }
        await sleep(150);
        button.click();
      }
      await sleep(250);
    }
  })();
  return async () => { stop = true; await loop; };
}

/** Press the board where a pick waits, at a point in canvas pixels. */
function pressBoard(point) {
  const client = canvas.clientCoordinatesFromCanvas(point);
  canvas.app.view.dispatchEvent(new PointerEvent("pointerdown", {
    clientX: client.x, clientY: client.y, button: 0, buttons: 1, pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true, cancelable: true
  }));
}

/** Where a pick waits, press the board at this point. */
async function answerPick(point, ms = 4000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (pickState()?.active ?? pickState()) {
      await sleep(200);
      pressBoard(point);
      await sleep(600);
      return true;
    }
    await sleep(150);
  }
  return false;
}

/**
 * **PRESS THE SHEET'S USE FOR EACH OF THESE FEATURES**, on the actor's own fresh turn, the pools full, the die pinned
 * at 20, the dialog skipped and every chooser answered; a card's Place area pressed and its pick answered on the board.
 * Answers nothing: the verdicts judge what was heard, and a press that posts no card is said on the progress line.
 */
async function pressEach(actor, names, { targets = () => [], area = null } = {}) {
  for (const name of names) {
    const feature = featureNamed(actor, name);
    if (!feature) { progress(`${actor.name}: no feature ${name} to press`); continue; }
    if (actor.activeFight?.()) await freshTurn(actor, 2).catch(err => progress(`${name}: no fresh turn (${err.message})`));
    await topUp(actor);
    const aim = targets(name);
    canvas.tokens?.setTargets(aim.map(t => t.id));
    const sheet = await openSheet(actor);
    sheet.changeTab?.("combat", "primary");
    await settle();
    const control = sheet.element.querySelector(`section[data-tab="combat"] [data-item-id="${feature.id}"] [data-action="useFeature"]`)
      ?? sheet.element.querySelector(`[data-item-id="${feature.id}"] [data-action="useFeature"]`);
    if (!control) { progress(`${actor.name}: the sheet draws no Use for ${name}`); continue; }
    const was = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
    await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
    const said = [];
    const held = { warn: ui.notifications.warn, info: ui.notifications.info };
    for (const k of Object.keys(held)) ui.notifications[k] = (m, ...rest) => { said.push(String(m)); return held[k].call(ui.notifications, m, ...rest); };
    const unpin = pinDie(20);
    const stopAnswering = answerChoosers();
    const posted = untilHook("createChatMessage", 15000, m => m.speaker?.actor === actor.id && (m.flags?.[SCOPE]?.itemId === feature.id || m.flags?.[SCOPE]?.kind === "feature"))
      .then(([m]) => { made.push(m); return m; }).catch(() => null);
    try {
      control.click();
      if (area) await answerPick(area(name), 3000);
      const card = await posted;
      if (card && area) {
        const place = document.querySelector(`#chat [data-message-id="${card.id}"] [data-action="placeArea"]`)
          ?? document.querySelector(`[data-message-id="${card.id}"] [data-action="placeArea"]`);
        if (place && !place.disabled) {
          place.click();
          await answerPick(area(name), 6000);
        }
      }
      progress(`${actor.name}: ${name} pressed, ${card ? "a card posted" : `no card (${said.join(" | ") || "nothing said"})`}`);
    } finally {
      await stopAnswering();
      unpin();
      for (const k of Object.keys(held)) ui.notifications[k] = held[k];
      canvas.tokens?.setTargets([]);
      await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, was);
      await sheet.close().catch(() => {});
      await sleep(600);
    }
  }
}

/**
 * **AN ATTACK FROM THE SHEET** with lines ticked on its dialog (a finisher radio, rider checkboxes whose name holds one
 * of `riders`), the die pinned at 18. Answers the card, or null.
 */
async function attackWith(actor, weapon, target, { finisher = null, riders = [], selector = null } = {}) {
  if (actor.activeFight?.()) await freshTurn(actor, 2).catch(() => {});
  await topUp(actor);
  canvas.tokens.setTargets([tokenOf(target).id]);
  const was = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
  await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "always");
  const before = new Set(game.messages.map(m => m.id));
  const sheet = await openSheet(actor);
  try {
    sheet.changeTab("combat", "primary");
    await settle();
    const control = sheet.element.querySelector(selector ?? `section[data-tab="combat"] [data-item-id="${weapon?.id}"] [data-action="rollAttack"]`);
    if (!control) { progress(`${actor.name}: the sheet draws no attack for ${weapon?.name ?? selector}`); return null; }
    progress(`${actor.name}: pools before the attack: ${(actor.poolSnapshot?.() ?? []).map(p => `${p.name} ${p.value}/${p.max}`).join(", ")}`);
    const said = [];
    const held = { warn: ui.notifications.warn, info: ui.notifications.info, error: ui.notifications.error };
    for (const k of Object.keys(held)) ui.notifications[k] = (m, ...rest) => { said.push(String(m)); return held[k].call(ui.notifications, m, ...rest); };
    control.click();
    let dialog;
    try { dialog = await dialogFor(actor, 10000); } finally { for (const k of Object.keys(held)) ui.notifications[k] = held[k]; }
    if (!dialog) { progress(`${actor.name}: the attack dialog did not open (${said.join(" | ") || "nothing said"})`); return null; }
    const form = dialog.element.querySelector("form") ?? dialog.element;
    if (finisher) {
      const radio = form.querySelector(`input[name="finisherPick"][value="${finisher}"]`);
      if (!radio || radio.disabled) progress(`${actor.name}: the ${finisher} line is ${radio ? "greyed" : "not drawn"}`);
      else { radio.checked = true; radio.dispatchEvent(new Event("change", { bubbles: true })); }
    }
    for (const rider of riders) {
      const box = [...form.querySelectorAll('input[type="checkbox"][name^="rider-"]')].find(b => b.name.includes(rider));
      const why = box?.closest("label, li, div")?.textContent?.replace(/\s+/g, " ").trim().slice(0, 200) ?? "";
      if (!box || box.disabled) progress(`${actor.name}: the ${rider} rider is ${box ? `greyed (${why})` : "not drawn"}: ${[...form.querySelectorAll('input[name^="rider-"]')].map(b => b.name).join(", ")}`);
      else if (!box.checked) { box.checked = true; box.dispatchEvent(new Event("change", { bubbles: true })); }
    }
    const extra = dialog.element.querySelector('select[name="extraWeapon"]');
    if (extra && !extra.value) {
      const first = [...extra.options].find(o => o.value && !o.disabled);
      if (first) { extra.value = first.value; extra.dispatchEvent(new Event("change", { bubbles: true })); }
    }
    const roll = dialog.element.querySelector('button[data-action="roll"]');
    await until(() => !roll.disabled, "the Roll button enabled", 5000).catch(() => {});
    const unpin = pinDie(18);
    try {
      roll.click();
      await until(() => game.messages.contents.some(m => !before.has(m.id) && m.flags?.[SCOPE]?.kind === "attack"), "the attack's card", 20000).catch(() => {});
      await sleep(1500);
    } finally {
      unpin();
    }
    const cards = game.messages.contents.filter(m => !before.has(m.id));
    for (const c of cards) made.push(c);
    const attack = cards.find(m => m.flags?.[SCOPE]?.kind === "attack") ?? null;
    const af = attack?.flags?.[SCOPE] ?? {};
    progress(`${actor.name}: attack with ${weapon?.name ?? selector} (${[finisher, ...riders].filter(Boolean).join(", ") || "plain"}): ${cards.length} card(s); success ${attack?.rolls?.[0]?.outcome?.success ?? "?"}; firedBy ${JSON.stringify(af.firedBy ?? null)}; ridden ${JSON.stringify(af.ridden ?? null)}`);
    return attack;
  } finally {
    canvas.tokens?.setTargets([]);
    await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, was);
    await sheet.close().catch(() => {});
  }
}

async function setPool(actor, name, value) {
  const pool = actor.poolSnapshot().find(p => p.name === name);
  if (pool) await actor.updatePool({ itemId: pool.itemId, kind: pool.kind, value });
}

/** Shapeshift into the first beast form the sheet's chooser offers (never a travel shape); answers whether it took. */
async function takeBeastForm(druid) {
  const feature = await until(() => featureNamed(druid, "Shapeshift"), "Shapeshift granted");
  if (druid.activeFight?.()) await freshTurn(druid, 2).catch(() => {});
  const sheet = await openSheet(druid);
  sheet.changeTab("combat", "primary");
  await settle();
  const was = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
  await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
  try {
    sheet.element.querySelector(`[data-item-id="${feature.id}"] [data-action="useFeature"]`).click();
    const app = await until(() => {
      const found = foundry.applications.instances.get(`azeroth-choose-${feature.id}`);
      return found?.rendered && found.element?.querySelector(".azeroth-choose") ? found : null;
    }, "Shapeshift's chooser");
    const select = app.element.querySelector("#azeroth-choose-select");
    const travel = game.i18n.localize("AZEROTH.Druid.Travel.Tag");
    const fight = game.i18n.localize("AZEROTH.Druid.Travel.FightTag");
    const option = [...select.options].find(o => o.value && !o.disabled && !o.textContent.includes(travel) && !o.textContent.includes(fight));
    if (!option) { progress("Shapeshift's chooser offers no beast form"); return false; }
    select.value = option.value;
    app.element.querySelector('button[data-action="choose"]').click();
    await until(() => druid.shape && !["stag", "reefShark", "strigidOwl"].includes(druid.shape.kind), "the Druid in a beast form");
    progress(`the Druid took ${option.textContent.trim()}`);
    return true;
  } catch (err) {
    progress(`the Druid took no beast form: ${err.message}`);
    return false;
  } finally {
    await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, was);
    await sheet.close().catch(() => {});
  }
}

/** Take one Aspect on the Combat tab's panel, every chooser answered. */
async function takeAspect(ranger, key) {
  const stopAnswering = answerChoosers();
  const sheet = await openSheet(ranger);
  try {
    sheet.changeTab("combat", "primary");
    await settle();
    const button = sheet.element.querySelector(`section[data-tab="combat"] [data-aspect-row="${key}"] [data-action="changeAspect"]`);
    if (!button) { progress(`no ${key} button`); return false; }
    button.click();
    await until(() => (ranger.getFlag(SCOPE, "aspects")?.held ?? []).includes(key), `the ${key} held`, 10000);
    return true;
  } catch (err) {
    progress(`the ${key} was not taken: ${err.message}`);
    return false;
  } finally {
    await stopAnswering();
    await sheet.close().catch(() => {});
  }
}

function gaps(context) {
  const { describe, it, before, after } = context;
  describe("RDR: the controls no rework batch presses on a board", function () {
    let restoreText = null;
    before(async function () { restoreText = await quietScrollingText(); });
    after(async function () {
      this.timeout(180000);
      for (const app of [...foundry.applications.instances.values()]) {
        const id = app.element?.id ?? "";
        if (id.startsWith("azeroth-roll-") || id.startsWith("azeroth-choose-") || id.startsWith("azeroth-poison-craft-")) await app.close().catch(() => {});
      }
      for (const doc of made.filter(d => d instanceof Combat)) await doc.delete().catch(() => {});
      for (const doc of made.filter(d => d instanceof Scene && game.scenes.has(d.id))) await doc.delete().catch(() => {});
      await cleanup();
      await restoreText?.();
    });

    it("RDR: ROGUE ATTACKS: Eviscerate, Rupture and Slice and Dice from the dialog's lines, Garrote ticked, and a poison of each family on the blade", async function () {
      this.timeout(600000);
      const rogue = await characterAt("ZZ RDR Rogue Blades", "Rogue", { talents: ["Rupture", "Garrote"], weapons: ["Dagger"] });
      const ghoul = await makeNpc("Plagued Ghoul");
      await ghoul.update({ "system.health.max": 500, "system.health.value": 500 }).catch(() => {});
      await sceneWith([{ actor: rogue, x: 1000, y: 1000 }, { actor: ghoul, x: 1100, y: 1000, side: "hostile" }]);
      await fightWith([rogue, ghoul]);
      const dagger = itemNamed(rogue, "Dagger");
      // Garrote needs the target under the Opening (02: *a creature that has not yet acted in the fight*), so it is
      // struck first, before any turn has passed the ghoul.
      await attackWith(rogue, dagger, ghoul, { riders: ["garrote"] });
      for (const finisher of ["eviscerate", "rupture", "sliceAndDice"]) {
        await freshTurn(rogue, 2).catch(() => {});
        await setPool(rogue, "comboPoints", 5);
        await attackWith(rogue, dagger, ghoul, { finisher });
      }
      for (const poison of ["Serpent's tears", "Crippling poison", "Fear toxin", "Blinding powder"]) {
        const dose = await give(rogue, poison);
        await workflows().useGear({ actor: rogue, item: dose }).catch(err => progress(`${poison}: ${err.message}`));
        await until(() => rogue.items.get(dagger.id)?.getFlag(SCOPE, "coating"), `${poison} on the dagger`, 10000).catch(() => progress(`${poison}: no coating laid`));
        await attackWith(rogue, rogue.items.get(dagger.id), ghoul);
        await rogue.items.get(dagger.id)?.unsetFlag(SCOPE, "coating").catch(() => {});
      }
    });

    it("RDR: ROGUE USES: every Use the sheet draws for a feature or talent with a row", async function () {
      this.timeout(600000);
      const rogue = await characterAt("ZZ RDR Rogue Uses", "Rogue", {
        talents: ["Cloak of Shadows", "Feint", "Overkill", "Preparation", "Shadow Dance", "Smoke Bomb", "Elusive"], weapons: ["Dagger"]
      });
      const ghoul = await makeNpc("Plagued Ghoul");
      const scene = await sceneWith([{ actor: rogue, x: 1000, y: 1000 }, { actor: ghoul, x: 1100, y: 1000, side: "hostile" }]);
      await fightWith([rogue, ghoul]);
      // Elusive's step: pressed off the ghoul's miss, on the card's own Evade row (chat.mjs#evadeFromCard).
      await topUp(rogue);
      const miss = await npcSwing(ghoul, tokenOf(rogue), 1).catch(err => { progress(`the ghoul's swing: ${err.message}`); return null; });
      if (miss) {
        progress(`the ghoul's swing: success ${miss.rolls?.[0]?.outcome?.success}; evades ${JSON.stringify(miss.flags?.[SCOPE]?.evades ?? null)}`);
        const { release } = await pressCard(miss, `button[data-action="evade"][data-actor-uuid="${rogue.uuid}"]`).catch(err => { progress(`Elusive's row: ${err.message}`); return { release: async () => {} }; });
        await release();
        await until(() => [...game.messages].some(m => m.flags?.[SCOPE]?.featureKey === "elusive"), "Elusive's event card", 15000).catch(() => progress("no Elusive event card"));
      }
      // Poisoner's chooser lists the poisons carried (02's *the poisons you carry*), so the Rogue carries one.
      await give(rogue, "Serpent's tears");
      const aimed = new Set(["Pummel", "Feint"]);
      await pressEach(rogue, ["Pummel", "Poisoner", "Vanish", "Cloak of Shadows", "Feint", "Overkill", "Preparation", "Shadow Dance", "Smoke Bomb"], {
        targets: name => (aimed.has(name) ? [tokenOf(ghoul)] : []),
        area: () => ({ x: 1450, y: 1250 })
      });
      void scene;
    });

    it("RDR: POISON CRAFT on the board: the window after a rest, the Poison Test, and Poisoner's second batch", async function () {
      this.timeout(300000);
      const rogue = await characterAt("ZZ RDR Rogue Poisons", "Rogue", { level: 14, weapons: ["Dagger"] });
      await sceneWith([{ actor: rogue, x: 1000, y: 1000 }]);
      const feature = await until(() => featureNamed(rogue, "Poison Craft"), "Poison Craft granted");
      await give(rogue, "Poisoner's kit");
      const { learnPoisons, poisonCraftFacts } = await import("../effects/rogue-rework.mjs");
      const facts = await poisonCraftFacts(rogue);
      const low = facts.catalogue.find(p => p.tier === 1);
      await learnPoisons(rogue, { picks: [low.identifier] });
      await rogue.shortRest({ food: await give(rogue, "Rations, one day") });
      await settle();
      const sheet = await openSheet(rogue);
      sheet.changeTab("combat", "primary");
      await settle();
      sheet.element.querySelector(`[data-item-id="${feature.id}"] [data-action="useFeature"]`).click();
      const app = await until(() => foundry.applications.instances.get(`azeroth-poison-craft-${rogue.id}`)?.rendered
        ? foundry.applications.instances.get(`azeroth-poison-craft-${rogue.id}`) : null, "the Poison Craft window");
      const radio = await until(() => app.element.querySelector(`input[name="poison"][value="${low.identifier}"]:not([disabled])`), "the tier 1 row open");
      radio.checked = true;
      radio.dispatchEvent(new Event("change", { bubbles: true }));
      await until(() => !app.element.querySelector(".azeroth-poison-craft-submit")?.disabled, "Make poison enabled");
      app.element.querySelector(".azeroth-poison-craft-submit").click();
      const dialog = await dialogFor(rogue, 10000);
      const stopAnswering = answerChoosers();
      const unpin = pinDie(20);
      try {
        dialog.element.querySelector('button[data-action="roll"]').click();
        const card = await until(() => game.messages.contents.find(m => m.flags?.[SCOPE]?.kind === "poisonCraft" && ChatMessage.getSpeakerActor(m.speaker)?.id === rogue.id), "the Poison Test's card", 30000);
        made.push(card);
        progress(`Poison Craft: ${card.flags[SCOPE].poisonCraft?.made?.length ?? 0} batch(es)`);
      } finally {
        unpin();
        await stopAnswering();
        await sheet.close().catch(() => {});
      }
    });

    it("RDR: DRUID SHAPES: Shapeshift into a beast from the sheet, and out of it", async function () {
      this.timeout(300000);
      const druid = await characterAt("ZZ RDR Druid Shapes", "Druid", { level: 5 });
      await sceneWith([{ actor: druid, x: 1000, y: 1000 }]);
      const feature = await until(() => featureNamed(druid, "Shapeshift"), "Shapeshift granted");
      const sheet = await openSheet(druid);
      sheet.changeTab("combat", "primary");
      await settle();
      const was = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
      try {
        sheet.element.querySelector(`[data-item-id="${feature.id}"] [data-action="useFeature"]`).click();
        const app = await until(() => {
          const found = foundry.applications.instances.get(`azeroth-choose-${feature.id}`);
          return found?.rendered && found.element?.querySelector(".azeroth-choose") ? found : null;
        }, "Shapeshift's chooser");
        const select = app.element.querySelector("#azeroth-choose-select");
        const travel = game.i18n.localize("AZEROTH.Druid.Travel.Tag");
        const fight = game.i18n.localize("AZEROTH.Druid.Travel.FightTag");
        const option = [...select.options].find(o => o.value && !o.disabled && !o.textContent.includes(travel) && !o.textContent.includes(fight));
        if (!option) throw new Error("Shapeshift's chooser offers no beast form");
        select.value = option.value;
        app.element.querySelector('button[data-action="choose"]').click();
        await until(() => druid.shape && !["stag", "reefShark", "strigidOwl"].includes(druid.shape.kind), "the Druid in a beast form");
      } finally {
        await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, was);
        await sheet.close().catch(() => {});
      }
      await sleep(1500);
      const effect = druid.effects.find(e => e.flags?.[SCOPE]?.shape);
      await effect.delete();
      await until(() => !druid.shape, "the Druid out of the beast form");
    });

    it("RDR: DRUID OAKSKIN on the board: pressed from the incoming card", async function () {
      this.timeout(180000);
      const druid = await characterAt("ZZ RDR Druid Oakskin", "Druid", { level: 7 });
      const ghoul = await makeNpc("Plagued Ghoul");
      await sceneWith([{ actor: druid, x: 1000, y: 1000 }, { actor: ghoul, x: 1100, y: 1000, side: "hostile" }]);
      await topUp(druid);
      const { reactionRows } = await import("../applications/actions.mjs");
      const doc = tokenOf(druid).document;
      const s = druid.system;
      const target = {
        tokenId: doc.id, sceneId: doc.parent.id, actorId: druid.id, name: druid.name, defense: s.defense ?? 10,
        apByLocation: { body: s.ap?.body ?? 0, head: s.ap?.head ?? 0, limb: s.ap?.limb ?? 0 },
        absent: [], wardBySchool: {}, immune: [], vulnerable: [], statuses: [...(druid.statuses ?? [])],
        size: s.size ?? null, swarm: false, creatureType: null, acted: null
      };
      const unpin = pinDie(18);
      let card;
      try {
        card = await workflows().rollTest({
          actor: ghoul, kind: "attack", dc: 5, title: "ZZ RDR Oakskin blow", targets: [target], reactions: reactionRows([target]),
          modifiers: [{ label: "AZEROTH.Sheet.AttackBonus", value: 3 }], damage: { rating: 12, kind: "physical" }
        });
      } finally {
        unpin();
      }
      made.push(card);
      const button = await until(() => document.querySelector(`#chat [data-message-id="${card.id}"] button[data-action="druidOakskin"]`)
        ?? document.querySelector(`[data-message-id="${card.id}"] button[data-action="druidOakskin"]`), "the card's Oakskin");
      button.click();
      await until(() => card.getFlag(SCOPE, "damageByTarget")?.[0]?.reaction === "oakskin", "the row answered by Oakskin", 20000);
    });

    it("RDR: DRUID USES: Dreamwalk and every talent Use with a row", async function () {
      this.timeout(600000);
      const druid = await characterAt("ZZ RDR Druid Uses", "Druid", {
        talents: ["Berserk", "Celestial Focus", "Dreamstate", "Force of Nature", "Nature's Swiftness", "Predator's Swiftness",
          "Swiftmend", "Symbiosis", "Tranquillity", "Typhoon", "Wild Growth"]
      });
      const ghoul = await makeNpc("Plagued Ghoul");
      const ally = await makeCharacter({ name: "ZZ RDR Druid Ally", classes: [["Warrior", 5]] });
      await sceneWith([{ actor: druid, x: 1000, y: 1000 }, { actor: ally, x: 1000, y: 1100 }, { actor: ghoul, x: 1300, y: 1000, side: "hostile" }]);
      await fightWith([druid, ally, ghoul]);
      // Swiftmend ends a heal tick the Druid laid (04: *Consume a heal-over-time effect you placed on an ally*), so one
      // stands on the ally first; Dreamwalk is a Use only with Dreamstate taken.
      await game.system.azeroth.ticks.layTickOn(ally, { tick: { kind: "heal", type: null, amount: 3, rounds: 5, until: "", when: "startOfTurn",
        spellpower: false, source: druid.uuid, castUuid: null, cast: null, name: "Rejuvenation" } }).catch(err => progress(`the heal tick: ${err.message}`));
      const onAlly = new Set(["Dreamwalk", "Swiftmend", "Symbiosis", "Tranquillity", "Wild Growth"]);
      const onFoe = new Set(["Typhoon", "Force of Nature"]);
      await pressEach(druid, ["Dreamwalk", "Berserk", "Celestial Focus", "Force of Nature", "Nature's Swiftness", "Predator's Swiftness",
        "Swiftmend", "Symbiosis", "Tranquillity", "Typhoon", "Wild Growth"], {
        targets: name => (onAlly.has(name) ? [tokenOf(ally)] : onFoe.has(name) ? [tokenOf(ghoul)] : []),
        area: () => ({ x: 1350, y: 1050 })
      });
    });

    it("RDR: DRUID ATTACKS: Feral Charge, Mangle and Rip ticked on a beast's attack", async function () {
      this.timeout(300000);
      const druid = await characterAt("ZZ RDR Druid Claws", "Druid", { talents: ["Feral Charge", "Mangle", "Rip", "Survival Instincts"] });
      const ghoul = await makeNpc("Plagued Ghoul");
      await ghoul.update({ "system.health.max": 500, "system.health.value": 500 }).catch(() => {});
      await sceneWith([{ actor: druid, x: 1000, y: 1000 }, { actor: ghoul, x: 1100, y: 1000, side: "hostile" }]);
      // The form is taken out of the fight, on the sheet's own chooser (the riders are *in a Shapeshift form*).
      if (!(await takeBeastForm(druid))) return;
      await sleep(1000);
      await fightWith([druid, ghoul]);
      const selector = 'section[data-tab="combat"] [data-natural-index="0"] [data-action="rollNaturalAttack"]';
      for (const rider of ["feral-charge", "mangle", "rip"]) {
        await attackWith(druid, null, ghoul, { riders: [rider], selector });
      }
      // Survival Instincts is a Use only in a Shapeshift form (04: *While in a Shapeshift form*).
      await pressEach(druid, ["Survival Instincts"]);
    });

    it("RDR: RANGER ASPECTS: each of the six taken on the Combat tab's panel", async function () {
      this.timeout(300000);
      const ranger = await characterAt("ZZ RDR Ranger Aspects", "Ranger", { level: 17 });
      await sceneWith([{ actor: ranger, x: 1000, y: 1000 }]);
      const stopAnswering = answerChoosers();
      try {
        for (const key of ["hawk", "monkey", "cheetah", "beast", "pack", "wild"]) {
          const sheet = await openSheet(ranger);
          sheet.changeTab("combat", "primary");
          await settle();
          const button = sheet.element.querySelector(`section[data-tab="combat"] [data-aspect-row="${key}"] [data-action="changeAspect"]`);
          if (!button) { progress(`no ${key} button`); continue; }
          button.click();
          await until(() => (ranger.getFlag(SCOPE, "aspects")?.held ?? []).includes(key), `the ${key} held`, 10000).catch(() => progress(`the ${key} was not taken`));
          await sleep(1200);
        }
      } finally {
        await stopAnswering();
      }
    });

    it("RDR: RANGER USES: the Companion, Disengage, Killing Ground and every talent Use with a row", async function () {
      this.timeout(600000);
      const ranger = await characterAt("ZZ RDR Ranger Uses", "Ranger", {
        talents: ["Bestial Wrath", "Deterrence", "Feign Death", "Mend Pet", "Sic 'Em"], weapons: ["Shortbow", "Broadhead arrows"]
      });
      const ghoul = await makeNpc("Plagued Ghoul");
      await sceneWith([{ actor: ranger, x: 1000, y: 1000 }, { actor: ghoul, x: 1100, y: 1000, side: "hostile" }]);
      await fightWith([ranger, ghoul]);
      await pressEach(ranger, ["Companion"]);
      await sleep(2000);
      // Deterrence first (it is a Reaction, and Disengage and Feign Death spend the round's), under the Monkey, so the
      // ghoul's melee miss straight after it gives its Focus on the board.
      await takeAspect(ranger, "monkey");
      await pressEach(ranger, ["Deterrence"]);
      await setPool(ranger, "focus", 0);
      const seen = new Set(game.messages.map(m => m.id));
      const miss = await npcSwing(ghoul, tokenOf(ranger), 1).catch(err => { progress(`the ghoul's swing at the Ranger: ${err.message}`); return null; });
      progress(`the ghoul's swing at the Ranger: success ${miss?.rolls?.[0]?.outcome?.success}; melee ${miss?.flags?.[SCOPE]?.strike?.rangeKind}; `
        + `aspects ${JSON.stringify(ranger.getFlag(SCOPE, "aspects")?.held ?? null)}; Deterrence laid ${ranger.effects.some(e => /deterrence/i.test(e.name))}`);
      const focusCard = await until(() => game.messages.find(m => !seen.has(m.id) && m.flags?.[SCOPE]?.featureKey === DETERRENCE_FOCUS_KEY), "Deterrence's Focus card", 15000)
        .catch(() => { progress(`no Deterrence's Focus card; Focus ${(ranger.poolSnapshot?.() ?? []).find(p => p.name === "focus")?.value}`); return null; });
      if (focusCard) progress(`Deterrence's Focus card: speaker ${JSON.stringify(focusCard.speaker)}; source ${JSON.stringify(focusCard.flags[SCOPE].source ?? null)}`);
      // The next round, so the rest are pressed with the Reaction Deterrence spent given back.
      const fight = ranger.activeFight?.() ?? null;
      if (fight) {
        const settled = untilHook("combatTurnChange", 60000, c => c.id === fight.id);
        await fight.nextTurn();
        await settled;
        await turnForward(fight, ranger);
      }
      const aimed = new Set(["Sic 'Em", "Bestial Wrath"]);
      await pressEach(ranger, ["Disengage", "Killing Ground", "Bestial Wrath", "Feign Death", "Mend Pet", "Sic 'Em"], {
        targets: name => (aimed.has(name) ? [tokenOf(ghoul)] : []),
        area: () => ({ x: 1500, y: 1300 })
      });
    });

    it("RDR: RANGER ATTACKS: Concussive Shot, Piercing Shot and Trueshot ticked on a bow's shot", async function () {
      this.timeout(300000);
      const ranger = await characterAt("ZZ RDR Ranger Shots", "Ranger", { talents: ["Concussive Shot", "Piercing Shot", "Trueshot"], weapons: ["Shortbow", "Broadhead arrows"] });
      const ghoul = await makeNpc("Plagued Ghoul");
      await ghoul.update({ "system.health.max": 500, "system.health.value": 500 }).catch(() => {});
      await sceneWith([{ actor: ranger, x: 1000, y: 1000 }, { actor: ghoul, x: 1600, y: 1000, side: "hostile" }]);
      await fightWith([ranger, ghoul]);
      const bow = itemNamed(ranger, "Shortbow");
      if (!bow) { progress("the Ranger holds no Shortbow"); return; }
      // 08's bundle is one shot a quantity, so the quiver holds enough for the three shots.
      await itemNamed(ranger, "Broadhead arrows")?.update({ "system.quantity": 20 });
      for (const rider of ["concussive", "piercing", "trueshot"]) {
        await giveTurn(ranger.activeFight(), ranger).catch(() => {});
        await setPool(ranger, "focus", 10);
        await attackWith(ranger, bow, ghoul, { riders: [rider] });
      }
    });
  });
}

/* ------------------------------------------------------------------ */
/*  The batch                                                          */
/* ------------------------------------------------------------------ */

function librariesMissing() {
  const missing = [];
  if (!sequencerOn()) missing.push("Sequencer");
  if (!moduleOn("JB2A_DnD5e")) missing.push("JB2A");
  return missing;
}

export function rdrAnimationsBatch(context) {
  const { describe, before, it, assert } = context;
  describe("The Rogue's, the Druid's and the Ranger's animations and sounds, read back live", function () {
    before(function () {
      const missing = librariesMissing();
      if (!missing.length) return;
      const reason = `azeroth-rpg.rdr-animations SKIPPED: ${missing.join(" and ")} ${missing.length > 1 ? "are" : "is"} not active, so no cue can play`;
      console.warn(`[quench-progress] ${reason}`);
      ui.notifications?.warn(reason);
      this.skip();
    });
    it("ANIMATION LIBRARIES: Sequencer and JB2A are active, so every cue below can play", function () {
      assert.deepEqual(librariesMissing(), [], "Sequencer and JB2A are active");
    });
    listening(context);
    for (const [batch, fn] of [["rogue-rework", rogueReworkBatch], ["druid-rework", druidReworkBatch], ["ranger-rework", rangerReworkBatch], ["rdr-gaps", gaps]]) {
      fn(recording(context, batch));
    }
    verdicts(context, RDR_ITEMS);
  });
}
