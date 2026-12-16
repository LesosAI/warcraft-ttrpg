/**
 * **THE SPELLBREAKER'S EIGHT SPELLS, THROUGH THE REAL CONTROLS** (07, Arcane, *Restricted Spellbreaker*; the
 * three-classes plan, slice SB-C). Every cast is the sheet's own Cast with its dialog skipped (a creature's is its
 * Spells tab's Cast on a spell a GM gave it); every Resist and Apply is the card's own button in the chat log; every
 * area is placed through the card's Place area and a press on the board; dice are pinned through
 * `fixtures.mjs#pinDie`. The pure laws and the census are `module/rules/spellbreaker-spells.test.mjs`.
 *
 * Needs the Spellbreaker in the classes pack and its spells in the spells pack (`packs:parse` and `packs:build`).
 * Run alone with `QUENCH_BATCH=azeroth-rpg.spellbreaker-spells`.
 */

import { cleanup, made, makeCharacter, quietScrollingText, settle } from "./fixtures.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";
import { pressCard, sceneWith, tokenOf, until } from "./quench-chronomancer-common.mjs";
import { bankMana, cast, castOk, choose, creature, placeAt, resist } from "./quench-necromancer-spells.mjs";
import { FETTER_FLAG, SB_CARD_FLAG, SB_OWN_SPELLS, SPELL_WARD_FLAG, pulseLoss, quickWardRow, rebukeBanes, sappingOutcome } from "../rules/spellbreaker-spells.mjs";
import { ESCAPE_FLAG, SPELL_ESCAPE } from "../rules/escapes.mjs";
import { LAID_BANE_FLAG } from "../rules/banes.mjs";

const SCOPE = "azeroth-rpg";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const manaOf = actor => actor.poolSnapshot().find(p => p.kind === "power") ?? null;
const chargeOf = actor => actor.poolSnapshot().find(p => p.kind === "momentum" && p.name === "spellcharge") ?? null;
const health = actor => actor.system.health.value;
const flagged = (actor, key) => (actor.effects ?? []).find(e => e.flags?.[SCOPE]?.[key]) ?? null;
const sustained = actor => actor.getFlag(SCOPE, "sustaining") ?? [];

/** The level a Spellbreaker reaches a spell of this tier at: a half caster's 1, 2, 2, 3 (tier 3 at level 16). */
export const SB_LEVEL_FOR_TIER = Object.freeze({ 1: 1, 2: 5, 3: 16 });

/** The spells that ask their school as they are cast (`rules/named-school.mjs`), and the school these tests name. */
export const SB_NAMES_SCHOOL = Object.freeze(["ley-circle", "shared-ward"]);

/**
 * The class's eight spells off the pack. A compendium query on a dotted key (`system.identifier__in`) matched nothing
 * in the live run, so the index is read with the identifier and the documents fetched by id.
 */
export async function sbPackSpells() {
  const spells = game.packs.get("azeroth-rpg.spells");
  const index = await spells.getIndex({ fields: ["system.identifier"] });
  const ids = [...index].filter(e => SB_OWN_SPELLS.includes(e.system?.identifier)).map(e => e._id);
  return ids.length ? spells.getDocuments({ _id__in: ids }) : [];
}

/** A Human Spellbreaker at a level, these spells known, its Mana full. */
export async function breaker(name, { level = 1, spells = [] } = {}) {
  const sb = await makeCharacter({ name, classes: [["Spellbreaker", level]], race: "Human", spells, abilities: { str: 14, dex: 12, con: 12, int: 16 } });
  await until(() => manaOf(sb)?.max > 0 && spells.every(s => sb.items.some(i => i.type === "spell" && i.name === s)), `${name}'s Mana and spells`);
  await bankMana(sb);
  return sb;
}

/** A Human Mage who casts Frostbolt, its Mana full: a creature with Power, a spell to cast and a school it holds. */
export async function frostMage(name) {
  const mage = await makeCharacter({ name, classes: [["Mage", 5]], race: "Human", spells: ["Frostbolt"], abilities: { int: 16, con: 12 } });
  await until(() => manaOf(mage)?.max > 0 && mage.items.some(i => i.type === "spell" && i.name === "Frostbolt"), `${name}'s Frostbolt`);
  await bankMana(mage);
  return mage;
}

/** The Spellbreaker cast of one spell, answered as each needs: Quick Ward after a Frostbolt at its target, a school named Frost. */
export async function castSb(sb, spell, { foe, mage, face = 19 } = {}) {
  const id = spell.system.identifier;
  let targets = [foe];
  if (id === "quick-ward") {
    // *One creature a spell is about to affect*: the Mage's Frostbolt at the Spellbreaker, not yet applied.
    await bankMana(mage);
    await castOk(mage, "Frostbolt", { targets: [sb] });
    targets = [sb];
  }
  if (["mana-pulse", "ley-circle", "mana-void"].includes(id)) targets = [];
  // *Up to four allies*: an enemy is refused as not willing, so the Spellbreaker wards itself.
  if (id === "shared-ward") targets = [sb];
  const steps = SB_NAMES_SCHOOL.includes(id) ? [choose("Frost")] : [];
  return face === 19 ? castOk(sb, spell.name, { targets, steps }) : cast(sb, spell.name, { targets, steps, face });
}

export function spellbreakerSpellsBatch(context) {
  const { describe, it, assert, before, after, afterEach } = context;

  describe("The Spellbreaker's spells through the sheet, the card and the board (07; slice SB-C)", function () {
    let restoreText = null;
    let heldDialog = null;
    let pack = [];
    let seam = null;

    before(async function () {
      this.timeout(120000);
      pack = await sbPackSpells();
      if (pack.length !== SB_OWN_SPELLS.length) throw new Error(`the spells pack holds ${pack.length} of the Spellbreaker's 8: run packs:parse and rebuild the packs`);
      const index = await game.packs.get("azeroth-rpg.classes").getIndex();
      if (!index.some(e => e.name === "Spellbreaker")) throw new Error("the classes pack holds no Spellbreaker: run packs:parse and rebuild the packs");
      heldDialog = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      restoreText = await quietScrollingText();
      // The features' one chooser (Spellstrike, Transference, Reroute) never waits on a dialog here.
      seam = await import("../effects/spellbreaker-features.mjs");
      seam.setSpellbreakerPick(() => "none");
    });

    afterEach(function () {
      seam?.setSpellbreakerPick(() => "none");
    });

    after(async function () {
      this.timeout(180000);
      const restore = async (what, fn) => { try { await fn(); } catch (err) { console.warn(`azeroth-rpg | spellbreaker-spells teardown (${what}): ${err?.message ?? err}`); } };
      await restore("the seam", () => seam?.setSpellbreakerPick(null));
      await restore("the selection", () => canvas?.tokens?.setTargets?.([]));
      await restore("the pick", () => { if (game.system.azeroth.canvas.pickState()?.active) game.system.azeroth.canvas.cancelPick(); });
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

    /* ---- one case a spell: the sheet's Cast posts a successful card carrying the Spellbreaker's plan ---- */
    for (const id of SB_OWN_SPELLS) {
      it(`${id}: the sheet's Cast posts a successful card carrying the Spellbreaker's plan`, async function () {
        this.timeout(150000);
        const spell = pack.find(s => s.system.identifier === id);
        const sb = await breaker(`ZZ SB ${spell.name}`, { level: SB_LEVEL_FOR_TIER[spell.system.tier], spells: [spell.name] });
        const mage = await frostMage(`ZZ SB ${spell.name} Mage`);
        await sceneWith([{ actor: sb, x: 1000, y: 1000 }, { actor: mage, x: 1100, y: 1000, side: "hostile" }]);
        const card = await castSb(sb, spell, { foe: mage, mage });
        const plan = card.flags[SCOPE][SB_CARD_FLAG];
        assert.ok(plan, `${spell.name}'s card carries the Spellbreaker's plan`);
        assert.equal(plan.id, id);
        assert.equal(plan.by, sb.uuid);
      });
    }

    /* ---- the doors ---- */
    it("MANA FETTER: a failed Spirit Test lays the fetter, and the creature's next spell costs its 2 more Mana", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SB Fetter", { spells: ["Mana Fetter"] });
      const mage = await frostMage("ZZ SB Fetter Mage");
      await sceneWith([{ actor: sb, x: 1000, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }]);
      const card = await castOk(sb, "Mana Fetter", { targets: [mage] });
      const more = card.flags[SCOPE][SB_CARD_FLAG].fetter?.more;
      assert.equal(more, 2, "07's *cost 2 more Mana*");
      await resist(card, 0, 1);
      const fetter = await until(() => flagged(mage, FETTER_FLAG), "the fetter on the Mage");
      assert.equal(fetter.flags[SCOPE][FETTER_FLAG].by, sb.uuid);
      assert.equal(fetter.flags[SCOPE][ESCAPE_FLAG]?.condition, SPELL_ESCAPE, "the repeated Spirit Test rides the carrier");
      await bankMana(mage);
      const before = manaOf(mage).value;
      const frostbolt = mage.items.find(i => i.type === "spell" && i.name === "Frostbolt");
      await castOk(mage, "Frostbolt", { targets: [sb] });
      await until(() => manaOf(mage).value === before - frostbolt.system.mana - more, "Frostbolt paid with the fetter's 2 more");
    });

    it("MANA FETTER, A PASS: the Spirit Test succeeds and nothing is laid", async function () {
      this.timeout(150000);
      const sb = await breaker("ZZ SB Fetter Pass", { spells: ["Mana Fetter"] });
      const mage = await frostMage("ZZ SB Fetter Pass Mage");
      await sceneWith([{ actor: sb, x: 1000, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }]);
      const card = await castOk(sb, "Mana Fetter", { targets: [mage] });
      await resist(card, 0, 20);
      await sleep(1500);
      assert.equal(flagged(mage, FETTER_FLAG), null, "a passed Test lays no fetter");
    });

    it("QUICK WARD: refused in words with no spell about to affect the creature, and nothing spent", async function () {
      this.timeout(120000);
      const sb = await breaker("ZZ SB Quick None", { spells: ["Quick Ward"] });
      await sceneWith([{ actor: sb, x: 1000, y: 1000 }]);
      const before = manaOf(sb).value;
      const card = await cast(sb, "Quick Ward", { targets: [sb], ms: 6000 });
      assert.notOk(card?.flags, "Quick Ward was cast with no spell to answer");
      assert.include(card?.refusal ?? "", game.i18n.format("AZEROTH.SbSpell.QuickWard.Refuse.noSpell", { name: sb.name }));
      assert.equal(manaOf(sb).value, before, "Mana was spent on a refused cast");
    });

    it("QUICK WARD: the Ward is laid against the incoming spell's school, and the card's Apply lands the row resolved with it", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SB Quick", { spells: ["Quick Ward"] });
      const mage = await frostMage("ZZ SB Quick Mage");
      const ally = await creature("Bandit", "SB Quick Ally", { hp: 60 });
      await sceneWith([{ actor: sb, x: 1000, y: 1000 }, { actor: ally, x: 1100, y: 1000 }, { actor: mage, x: 1500, y: 1000, side: "hostile" }]);
      const bolt = await castOk(mage, "Frostbolt", { targets: [ally] });
      const ward = await castOk(sb, "Quick Ward", { targets: [ally] });
      assert.ok(ward.flags[SCOPE][SB_CARD_FLAG], "Quick Ward's card carries the plan");
      const laid = await until(() => flagged(ally, SPELL_WARD_FLAG), "Quick Ward on the Bandit");
      const record = laid.flags[SCOPE][SPELL_WARD_FLAG];
      assert.equal(record.school, "frost", "the Ward is against the incoming spell's school");
      assert.equal(record.messageId, bolt.id, "the Ward answers the Frostbolt's card");
      assert.isAbove(record.amount, 0);
      // The Apply's row is the card's `damageByTarget`, which carries what it resolved from (`mitigationSource`).
      const row = structuredClone(bolt.flags[SCOPE].damageByTarget[0]);
      const expected = quickWardRow(row, { school: "frost", amount: record.amount });
      assert.ok(expected, "the Frostbolt's row records what it resolved from");
      const before = health(ally);
      const p = await pressCard(bolt, 'button[data-action="applyDamage"][data-target-index="0"]');
      try { await until(() => health(ally) !== before || expected.damage === 0, "the Frostbolt applied", 15000); } finally { await p.release(); }
      await sleep(500);
      assert.equal(before - health(ally), expected.damage, "the Apply lands the row with Quick Ward's Ward added");
      assert.isBelow(expected.damage, Number(row.damage), "the Ward took something off the blow");
    });

    it("MANA PULSE: each enemy within its 10 feet is a row, and a failed Spirit Test loses the Power", async function () {
      this.timeout(150000);
      const sb = await breaker("ZZ SB Pulse", { spells: ["Mana Pulse"] });
      const near = await frostMage("ZZ SB Pulse Near");
      const far = await frostMage("ZZ SB Pulse Far");
      await sceneWith([{ actor: sb, x: 1000, y: 1000 }, { actor: near, x: 1100, y: 1000, side: "hostile" }, { actor: far, x: 1800, y: 1000, side: "hostile" }]);
      const card = await castOk(sb, "Mana Pulse");
      const rows = card.flags[SCOPE].targets ?? [];
      assert.deepEqual(rows.map(r => r.name), [near.name], "only the enemy within 10 feet is a row");
      const loss = pulseLoss(card.flags[SCOPE][SB_CARD_FLAG].pulse, false);
      assert.isAbove(loss, 0);
      const before = manaOf(near).value;
      await resist(card, 0, 1);
      await until(() => manaOf(near).value === Math.max(0, before - loss), "the Power lost");
    });

    it("SAPPING THREAD: a failed Test loses the Power and gives Spellcharge of the school the creature casts", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SB Sap", { level: 5, spells: ["Sapping Thread"] });
      const mage = await frostMage("ZZ SB Sap Mage");
      await sceneWith([{ actor: sb, x: 1000, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }]);
      await until(() => chargeOf(sb), "the Spellbreaker's Spellcharge");
      const card = await castOk(sb, "Sapping Thread", { targets: [mage] });
      const out = sappingOutcome(card.flags[SCOPE][SB_CARD_FLAG].sapping, false);
      const before = manaOf(mage).value;
      const frost = chargeOf(sb)?.schools?.frost ?? 0;
      await resist(card, 0, 1);
      await until(() => manaOf(mage).value === Math.max(0, before - out.power), "the Power lost");
      if (out.charge > 0) await until(() => (chargeOf(sb)?.schools?.frost ?? 0) > frost, "Frost Spellcharge gained");
    });

    it("MANA REBUKE: at its SL the creature's next Casting Test carries a laid Bane", async function () {
      this.timeout(150000);
      const sb = await breaker("ZZ SB Rebuke", { level: 5, spells: ["Mana Rebuke"] });
      const mage = await frostMage("ZZ SB Rebuke Mage");
      await sceneWith([{ actor: sb, x: 1000, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }]);
      const card = await castOk(sb, "Mana Rebuke", { targets: [mage] });
      const spell = sb.items.find(i => i.type === "spell" && i.name === "Mana Rebuke");
      const { readRebuke } = await import("../rules/spellbreaker-spells.mjs");
      const read = readRebuke(spell.system.effect);
      const sl = Number(card.flags[SCOPE].sl);
      assert.isAtLeast(sl, read.sl, "the pinned cast reaches the entry's SL");
      assert.isAbove(rebukeBanes(read, sl), 0);
      const bane = await until(() => flagged(mage, LAID_BANE_FLAG), "the Bane on the Mage");
      assert.equal(bane.flags[SCOPE][LAID_BANE_FLAG].kind, "casting", "a Bane on its Casting Test");
    });

    it("SHARED WARD: the school named is the Ward the Apply lays on each ally, and a fifth creature is refused in words", async function () {
      this.timeout(240000);
      const sb = await breaker("ZZ SB Shared", { level: 16, spells: ["Shared Ward"] });
      const allies = [];
      for (let i = 0; i < 5; i++) allies.push(await creature("Bandit", `SB Shared Ally ${i}`, { hp: 40 }));
      await sceneWith([{ actor: sb, x: 1000, y: 1000 }, ...allies.map((a, i) => ({ actor: a, x: 1100 + 100 * i, y: 1100 }))]);
      const before = manaOf(sb).value;
      // The count is judged before the school is asked (`judgeSbSpell` stands before the named-school chooser).
      const refused = await cast(sb, "Shared Ward", { targets: allies, ms: 8000 });
      assert.notOk(refused?.flags, "five creatures were warded");
      // The cast door's own target count (*names up to 4*) refuses before `judgeSbSpell`'s, in words either way.
      assert.match(refused?.refusal ?? "", /Shared Ward[^|]*\b4\b/, "the refusal names the spell and its four");
      for (const app of [...foundry.applications.instances.values()]) if (String(app.id ?? "").startsWith("azeroth-choose-")) await app.close().catch(() => {});
      assert.equal(manaOf(sb).value, before, "Mana was spent on a refused cast");
      const card = await castOk(sb, "Shared Ward", { targets: allies.slice(0, 2), steps: [choose("Frost")] });
      for (const [index, ally] of allies.slice(0, 2).entries()) {
        const ward = ally.system.ward?.frost ?? 0;
        const p = await pressCard(card, `[data-action="applySpellEffect"][data-target-index="${index}"]`);
        try { await until(() => (ally.system.ward?.frost ?? 0) > ward, `Ward against Frost on ${ally.name}`); } finally { await p.release(); }
        assert.equal(ally.system.ward?.fire ?? 0, 0, "a school not named took a Ward");
      }
    });

    it("LEY CIRCLE: placed and sustained at 2 Mana upkeep; an ally inside holds Ward 2 against the school named, and a Frost spell cast inside costs 2 more", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SB Circle", { level: 5, spells: ["Ley Circle"] });
      const mage = await frostMage("ZZ SB Circle Mage");
      await sceneWith([{ actor: sb, x: 1000, y: 1000 }, { actor: mage, x: 1200, y: 1000, side: "hostile" }]);
      const card = await castOk(sb, "Ley Circle", { steps: [choose("Frost")] });
      assert.ok(card.flags[SCOPE][SB_CARD_FLAG].circle, "the circle's reading rides the card");
      const entry = await until(() => sustained(sb).find(e => e.identifier === "ley-circle"), "the Sustain recorded");
      assert.equal(entry.upkeep?.mana, 2, "Ley Circle's upkeep is 2 Mana");
      const wardBefore = sb.system.ward?.frost ?? 0;
      // Centred on the Spellbreaker: its 15 feet hold the caster (an ally of itself) and the Mage 10 feet off.
      const region = await placeAt(card, tokenOf(sb).center);
      assert.ok(region, "the circle placed");
      await settle();
      await until(() => (sb.system.ward?.frost ?? 0) >= wardBefore + 2, "Ward 2 against Frost on the caster inside (`wardNamed`)", 20000);
      assert.equal(sb.system.ward?.fire ?? 0, 0, "a school not named took the circle's Ward");
      await bankMana(mage);
      const before = manaOf(mage).value;
      const frostbolt = mage.items.find(i => i.type === "spell" && i.name === "Frostbolt");
      const more = card.flags[SCOPE][SB_CARD_FLAG].circle.more;
      await castOk(mage, "Frostbolt", { targets: [sb] });
      await until(() => manaOf(mage).value === before - frostbolt.system.mana - more, "Frostbolt paid with the circle's 2 more");
    });

    it("MANA VOID: placed and sustained at 3 Mana upkeep; its Spirit Test is the area's, each turn, never at the cast", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SB Void", { level: 16, spells: ["Mana Void"] });
      const mage = await frostMage("ZZ SB Void Mage");
      await sceneWith([{ actor: sb, x: 1000, y: 1000 }, { actor: mage, x: 1600, y: 1000, side: "hostile" }]);
      const card = await castOk(sb, "Mana Void");
      assert.ok(!document.querySelector(`[data-message-id="${card.id}"] [data-action="resistTest"]`), "the card asks no Test at the cast");
      const entry = await until(() => sustained(sb).find(e => e.identifier === "mana-void"), "the Sustain recorded");
      assert.equal(entry.upkeep?.mana, 3, "Mana Void's upkeep is 3 Mana");
      const check = sb.items.find(i => i.name === "Mana Void").system.areaTick?.checks?.[0];
      assert.include(check, { on: "both", resilience: "spirit", exempt: "caster", once: "turn" });
      const region = await placeAt(card, tokenOf(mage).center);
      assert.ok(region, "the void placed");
    });

    it("refuses nothing it should cast: a failed Casting Test costs the Mana and lays nothing", async function () {
      this.timeout(120000);
      const sb = await breaker("ZZ SB Fail", { spells: ["Mana Fetter"] });
      const mage = await frostMage("ZZ SB Fail Mage");
      await sceneWith([{ actor: sb, x: 1000, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }]);
      const before = manaOf(sb).value;
      const card = await cast(sb, "Mana Fetter", { targets: [mage], face: 1 });
      assert.equal(card?.flags?.[SCOPE]?.success, false, "the Casting Test failed");
      await until(() => manaOf(sb).value < before, "the Mana spent");
      assert.ok(!document.querySelector(`[data-message-id="${card.id}"] [data-action="resistTest"]`), "a failed cast offers no Resist");
      await sleep(1000);
      assert.equal(flagged(mage, FETTER_FLAG), null, "a failed cast lays no fetter");
    });

    it("A CREATURE'S SPELLS TAB: a Kirin Tor Magus given Mana Fetter casts it through the same door", async function () {
      this.timeout(150000);
      const magus = await creature("Kirin Tor Magus", "SB Magus", { hp: 60 });
      const sb = await breaker("ZZ SB Magus Foe");
      const [data] = pack.filter(s => s.system.identifier === "mana-fetter").map(s => s.toObject());
      await magus.createEmbeddedDocuments("Item", [data]);
      await until(() => magus.items.some(i => i.type === "spell" && i.name === "Mana Fetter"), "the Magus given Mana Fetter");
      await bankMana(magus);
      await sceneWith([{ actor: magus, x: 1000, y: 1000, side: "hostile" }, { actor: sb, x: 1300, y: 1000 }]);
      const card = await castOk(magus, "Mana Fetter", { targets: [sb] });
      assert.equal(card.flags[SCOPE][SB_CARD_FLAG]?.id, "mana-fetter", "the creature's card carries the Spellbreaker's plan");
      await resist(card, 0, 1);
      await until(() => flagged(sb, FETTER_FLAG), "the fetter on the Spellbreaker");
    });
  });
}
