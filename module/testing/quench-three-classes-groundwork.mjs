/**
 * **THE THREE CLASSES' GROUNDWORK, THROUGH THE REAL DOORS** (the three-classes plan's agent G; D-2250 to
 * D-2263): the Mana chart by level for every caster, the Spellbreaker's Spellcharge with its schools, the
 * Soulwarden's Valor capped by tier, the Voidcaller's Murmur gained at the start of each of its turns, the
 * three kept pools at a fight's end and a rest, and the pictures the character sheet draws for them.
 *
 * Needs the three class items in the packs (`packs:parse` and `packs:build`, a later step than the
 * groundwork that wrote this batch). Written and registered; not on `EXPECTED_BATCHES` until it has run.
 * Run alone with `QUENCH_BATCH=azeroth-rpg.three-classes-groundwork`.
 */

import { cleanup, give, makeCharacter, openSheet, pinDie, settle, warnings } from "./fixtures.mjs";
import { fightWith, sceneWith, turnForward, until } from "./quench-chronomancer-common.mjs";
import { AZEROTH } from "../config.mjs";

const FLAT = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const poolOf = (actor, kind, name) => actor.poolSnapshot().find(p => p.kind === kind && p.name === name) ?? null;
const valorOf = actor => poolOf(actor, "momentum", "valor");
const murmurOf = actor => poolOf(actor, "momentum", "murmur");
const chargeOf = actor => poolOf(actor, "momentum", "spellcharge");
const manaOf = actor => poolOf(actor, "power", "mana");

/** A Human of one of the three classes at a level, its kept pool in place. */
async function heroOf(name, className, poolRead, { level = 1, abilities = FLAT } = {}) {
  const actor = await makeCharacter({ name, classes: [[className, level]], race: "Human", abilities });
  await until(() => poolRead(actor), `the ${className}'s pool`);
  return actor;
}

/** A pool set by a GM's hand, through the named `hand` door. */
async function byHand(actor, pool, value, option) {
  await actor.updatePool({ itemId: pool.itemId, kind: "momentum", value }, {}, { [option]: "hand" });
  await settle();
}

export function threeClassesGroundworkBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("The three classes' groundwork: Mana by level, Valor, Murmur and Spellcharge (D-2250 to D-2263)", function () {
    before(async function () {
      this.timeout(60000);
      const index = await game.packs.get("azeroth-rpg.classes").getIndex();
      for (const name of ["Spellbreaker", "Soulwarden", "Voidcaller"]) {
        if (!index.some(e => e.name === name)) throw new Error(`the classes pack holds no ${name}: run packs:parse and rebuild the packs`);
      }
    });
    after(async function () {
      this.timeout(60000);
      await cleanup();
    });

    it("gives a full caster and a half caster the Mana 02 §6's chart prints for the level (D-2250)", async function () {
      this.timeout(180000);
      for (const [className, level, caster] of [["Mage", 1, "full"], ["Mage", 20, "full"], ["Paladin", 20, "half"], ["Voidcaller", 10, "full"], ["Spellbreaker", 7, "half"]]) {
        const actor = await makeCharacter({ name: `ZZ TC Mana ${className} ${level}`, classes: [[className, level]], race: "Human", abilities: FLAT });
        await until(() => manaOf(actor), `${className}'s Mana`);
        assert.equal(manaOf(actor).max, AZEROTH.MANA_BY_LEVEL[caster][level - 1], `${className} ${level}: the chart's ${caster} row with a modifier of 0`);
      }
    });

    it("holds Valor capped 3 at tier 1 and 10 at tier 4, refuses a rise that names no door, and takes a GM's hand (D-2253)", async function () {
      this.timeout(180000);
      const sw = await heroOf("ZZ TC Valor", "Soulwarden", valorOf);
      assert.equal(valorOf(sw).max, 3, "tier 1's cap");
      assert.equal(valorOf(sw).value, 0, "a new Soulwarden holds none");
      const said = await warnings(async () => {
        await sw.updatePool({ itemId: valorOf(sw).itemId, kind: "momentum", value: 2 });
        await settle();
      });
      assert.ok(said.some(w => /gains Valor only/.test(w)), `the refusal said: ${said.join(" | ")}`);
      assert.equal(valorOf(sw).value, 0, "nothing written");
      await byHand(sw, valorOf(sw), 2, "valorGain");
      await until(() => valorOf(sw).value === 2, "2 Valor by hand");
      const high = await heroOf("ZZ TC Valor 17", "Soulwarden", valorOf, { level: 17 });
      assert.equal(valorOf(high).max, 10, "tier 4's cap");
    });

    it("keeps Valor through a fight's end and empties it at a Short Rest (D-2253)", async function () {
      this.timeout(180000);
      const sw = await heroOf("ZZ TC Valor Kept", "Soulwarden", valorOf);
      await sceneWith([{ actor: sw, x: 800, y: 1000 }]);
      const combat = await fightWith([sw]);
      await byHand(sw, valorOf(sw), 3, "valorGain");
      await until(() => valorOf(sw).value === 3, "3 Valor");
      // `endCombat()` opens core's confirm in v14 and nothing presses it: the case hung on it for its whole
      // 180 s in SB-A's first live run (the shape `quench-witch-hunter-2a.mjs` and `quench-audit-engine.mjs`
      // found). Deleting the fight runs `_onExit` for every combatant, the same end a sidebar close gets.
      await combat.delete();
      await settle();
      await until(() => !game.combats.has(combat.id), "the fight ended");
      assert.equal(valorOf(sw).value, 3, "a kept pool outlives the fight");
      await sw.shortRest({ food: await give(sw, "Bread and cheese") });
      await until(() => valorOf(sw).value === 0, "the Short Rest empties Valor");
    });

    it("gains 2 Murmur at the start of each of the Voidcaller's turns, to its cap of 6 (D-2254)", async function () {
      this.timeout(240000);
      const vc = await heroOf("ZZ TC Murmur", "Voidcaller", murmurOf);
      const other = await makeCharacter({ name: "ZZ TC Murmur Ally", classes: [["Warrior", 1]], race: "Human" });
      assert.equal(murmurOf(vc).max, 6, "Murmur's cap");
      await sceneWith([{ actor: vc, x: 800, y: 1000 }, { actor: other, x: 1000, y: 1000 }]);
      const combat = await fightWith([vc, other]);
      await turnForward(combat, vc);
      await until(() => murmurOf(vc).value >= 2, "2 Murmur at the turn's start");
      const once = murmurOf(vc).value;
      const said = await warnings(async () => {
        await vc.updatePool({ itemId: murmurOf(vc).itemId, kind: "momentum", value: once + 1 });
        await settle();
      });
      assert.ok(said.some(w => /gains Murmur only/.test(w)), `the refusal said: ${said.join(" | ")}`);
      await byHand(vc, murmurOf(vc), 6, "murmurGain");
      await until(() => murmurOf(vc).value === 6, "a full pool by hand");
    });

    it("records the school of each Spellcharge point and spends the points picked (D-2255)", async function () {
      this.timeout(180000);
      const sb = await heroOf("ZZ TC Charge", "Spellbreaker", chargeOf);
      assert.equal(chargeOf(sb).max, 5, "Spellcharge's cap");
      const { adjustPool } = await import("../documents/pool-writes.mjs");
      const pool = { kind: "momentum", name: "spellcharge" };
      await adjustPool(sb, pool, 2, { school: "fire", options: { spellchargeGain: "hand" } });
      await adjustPool(sb, pool, 1, { school: "frost", options: { spellchargeGain: "hand" } });
      await until(() => chargeOf(sb).value === 3, "3 Spellcharge");
      assert.equal(chargeOf(sb).schools?.fire, 2, "two Fire points");
      assert.equal(chargeOf(sb).schools?.frost, 1, "one Frost point");
      const spent = await adjustPool(sb, pool, -1, { need: true, pick: { fire: 1 } });
      assert.ok(spent.ok, `the spend: ${spent.reason}`);
      await until(() => chargeOf(sb).value === 2, "2 left");
      assert.deepEqual([chargeOf(sb).schools?.fire, chargeOf(sb).schools?.frost], [1, 1], "the Fire point picked is the one spent");
      const short = await adjustPool(sb, pool, -1, { need: true, pick: { holy: 1 } });
      assert.equal(short.ok, false, "a school the record does not hold is refused whole");
      assert.equal(chargeOf(sb).value, 2, "nothing spent");
    });

    it("spills a Murmur gain past the cap and says so for Brimming; a Spellcharge gain at the cap is lost or swapped (D-2254, D-2255)", async function () {
      this.timeout(180000);
      const { adjustPool } = await import("../documents/pool-writes.mjs");
      const vc = await heroOf("ZZ TC Brim", "Voidcaller", murmurOf);
      await byHand(vc, murmurOf(vc), 5, "murmurGain");
      await until(() => murmurOf(vc).value === 5, "5 Murmur");
      const spilt = await adjustPool(vc, { kind: "momentum", name: "murmur" }, 2, { options: { murmurGain: "turn" } });
      assert.equal(spilt.after, 6, "the gain rises to the cap");
      assert.equal(spilt.overflow, 1, "one point lost past the cap");
      assert.isTrue(spilt.brimming, "the write's answer names Brimming for the class's door");

      const sb = await heroOf("ZZ TC Swap", "Spellbreaker", chargeOf);
      const pool = { kind: "momentum", name: "spellcharge" };
      await adjustPool(sb, pool, 5, { school: "fire", options: { spellchargeGain: "hand" } });
      await until(() => chargeOf(sb).value === 5, "a full pool of Fire");
      const lost = await adjustPool(sb, pool, 1, { school: "frost", options: { spellchargeGain: "hand" } });
      assert.equal(lost.lost, 1, "a point gained at the cap with nothing let go is lost");
      assert.equal(chargeOf(sb).schools?.frost, 0, "no Frost kept");
      const kept = await adjustPool(sb, pool, 1, { school: "frost", release: ["fire"], options: { spellchargeGain: "hand" } });
      assert.equal(kept.released?.fire, 1, "one Fire point let go");
      await until(() => chargeOf(sb).schools?.frost === 1, "the Frost point kept");
      assert.equal(chargeOf(sb).schools?.fire, 4, "four Fire points left");
      assert.equal(chargeOf(sb).value, 5, "still at the cap");
    });

    it("Guard keeps Valor and Spellcharge and empties Murmur; a Critical Injury empties all three (D-2253 to D-2255)", async function () {
      this.timeout(240000);
      const { guard } = await import("../applications/combat-actions.mjs");
      const { adjustPool } = await import("../documents/pool-writes.mjs");
      const sw = await heroOf("ZZ TC Guard Valor", "Soulwarden", valorOf);
      const vc = await heroOf("ZZ TC Guard Murmur", "Voidcaller", murmurOf);
      const sb = await heroOf("ZZ TC Guard Charge", "Spellbreaker", chargeOf);
      await byHand(sw, valorOf(sw), 2, "valorGain");
      await byHand(vc, murmurOf(vc), 4, "murmurGain");
      await adjustPool(sb, { kind: "momentum", name: "spellcharge" }, 2, { school: "holy", options: { spellchargeGain: "hand" } });
      await until(() => valorOf(sw).value === 2 && murmurOf(vc).value === 4 && chargeOf(sb).value === 2, "the three pools set");
      for (const actor of [sw, vc, sb]) assert.isTrue(await guard(actor), `${actor.name} Guards outside a fight`);
      await settle();
      await until(() => murmurOf(vc).value === 0, "Guard empties Murmur");
      assert.equal(valorOf(sw).value, 2, "Guard keeps Valor");
      assert.equal(chargeOf(sb).value, 2, "Guard keeps Spellcharge");
      assert.equal(chargeOf(sb).schools?.holy, 2, "and its schools");
      await byHand(vc, murmurOf(vc), 4, "murmurGain");
      await until(() => murmurOf(vc).value === 4, "Murmur again");
      // A rolled Limb result, pinned low so no band drops anyone (06 §8), through the card's own door.
      for (const actor of [sw, vc, sb]) {
        const restore = pinDie(3);
        let message;
        try { message = await game.system.azeroth.workflows.rollCriticalInjury({ actor, location: "limb" }); } finally { restore(); }
        await game.system.azeroth.workflows.sufferInjury({
          actor, location: "limb", band: message.getFlag("azeroth-rpg", "band"), result: message.getFlag("azeroth-rpg", "result")
        });
      }
      await until(() => valorOf(sw).value === 0 && murmurOf(vc).value === 0 && chargeOf(sb).value === 0, "a Critical Injury empties all three");
      assert.equal(chargeOf(sb).schools?.holy ?? 0, 0, "the record empties with the count");
    });

    it("draws Valor's crest, Murmur's eye and Spellcharge's glyphs on the sheet, with the count in words (D-2258)", async function () {
      this.timeout(180000);
      const sw = await heroOf("ZZ TC Art Valor", "Soulwarden", valorOf);
      const vc = await heroOf("ZZ TC Art Murmur", "Voidcaller", murmurOf);
      const sb = await heroOf("ZZ TC Art Charge", "Spellbreaker", chargeOf);
      await byHand(sw, valorOf(sw), 2, "valorGain");
      await byHand(vc, murmurOf(vc), 3, "murmurGain");
      const { adjustPool } = await import("../documents/pool-writes.mjs");
      await adjustPool(sb, { kind: "momentum", name: "spellcharge" }, 1, { school: "shadow", options: { spellchargeGain: "hand" } });
      await until(() => valorOf(sw).value === 2 && murmurOf(vc).value === 3 && chargeOf(sb).value === 1, "the three pools set");
      for (const [actor, name, file] of [[sw, "valor", /valor-\d\.png$/], [vc, "murmur", /murmur-\d\.png$/], [sb, "spellcharge", /spellcharge-shadow\.png$/]]) {
        const sheet = await openSheet(actor);
        const bar = sheet.element.querySelector(`.azeroth-pool.is-${name}`);
        assert.ok(bar, `${name}'s bar is drawn`);
        assert.ok(bar.querySelector(".azeroth-pool-track.is-art"), `${name}'s track is pictured`);
        const segments = [...bar.querySelectorAll(".azeroth-segment.has-art")];
        assert.ok(segments.length > 0, `${name}'s points are pictured`);
        assert.ok(segments.every(s => s.getAttribute("aria-label")), `${name}'s every point carries its words`);
        assert.ok(segments.some(s => file.test(s.querySelector("img")?.getAttribute("src") ?? "")), `${name}'s picture`);
        if (name !== "spellcharge") assert.ok(bar.querySelector(".azeroth-pool-emblem"), `${name}'s emblem`);
        else assert.ok(segments.some(s => /Shadow/.test(s.getAttribute("aria-label"))), "the Shadow point names its school");
        await sheet.close();
      }
    });
  });
}
