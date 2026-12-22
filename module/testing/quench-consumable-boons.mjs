/**
 * **08 SECTION 12'S LASTING BOONS AND SENSES, THROUGH THE REAL DOORS** (D-2552): the four Epic riders the
 * rest door lays (Chimaerok Heart Roast, Frostwolf Honey Mead, Moonwell Dew, Sunwell Cordial), the four
 * elixirs whose Boon names a skill, the Draughts of courage and clear sight through `useGear`, and the
 * seven devices and maps beside Splint and sling as unticked lines on the roll dialog.
 *
 * Every line is read off `prepareRoll`, the one builder the dialog draws from; every carrier off the
 * actor the door wrote. Registered as `azeroth-rpg.consumable-boons`.
 */

import { cleanup, give, made, makeCharacter, makeNpc, pinDie, tokenData, tokenDrawn } from "./fixtures.mjs";
import { prepareRoll } from "../applications/roll-dialog.mjs";
import { REST_CLOCK_SETTING, REST_WINDOW_SETTING, ROLL_DIALOG_SETTING } from "../settings.mjs";
import { RIDER_FLAG } from "../rules/provision-riders.mjs";
import { LAID_BOON_FLAG } from "../rules/banes.mjs";
import { NEXT_SPELL_FLAG } from "../rules/casting.mjs";
import { CONSUMABLE_BOON_FLAG, CONSUMABLE_SIGHT_FLAG, SEE_INVISIBLE_MARK } from "../rules/consumable-boons.mjs";
import { IMMUNE_FLAG } from "../rules/legacy-uses.mjs";
import { CONTEXT_DEVICES } from "../rules/device-context.mjs";

/** Wait for a condition, the way every other batch does. */
const until = async (fn, what, ms = 10000) => {
  const t0 = Date.now();
  let value = fn();
  while (!value) {
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`);
    await new Promise(r => setTimeout(r, 25));
    value = fn();
  }
  return value;
};

const workflows = () => game.system.azeroth.workflows;
const lines = (actor, spec) => {
  const s = prepareRoll(actor, { targets: [], ...spec }).situational;
  return { automatic: s.automatic, judgement: s.judgement, all: [...s.automatic, ...s.judgement] };
};
const riderCarrier = (actor, kind) => actor.effects.find(e => e.flags?.["azeroth-rpg"]?.[RIDER_FLAG]?.kind === kind) ?? null;
const manaOf = actor => actor.poolSnapshot().find(p => p.name === "mana");
/** The rider carrier laying a Boon of that kind (`resilience` or `casting`). */
const boonCarrier = (actor, kind) => actor.effects.find(e => e.flags?.["azeroth-rpg"]?.[RIDER_FLAG]?.kind === "boon"
  && e.flags["azeroth-rpg"][LAID_BOON_FLAG]?.kind === kind) ?? null;
/** The circumstance row a skipped dialog writes, naming what it counted. */
const circumstanceOf = roll => (roll?.options?.provenance ?? []).filter(r => r.label === "AZEROTH.Dialog.Circumstance");

/** Pick an option by name in the chooser `workflows.chooseOption` opened under this id. */
async function choose(id, name) {
  const app = await until(() => {
    const found = foundry.applications.instances.get(`azeroth-choose-${id}`);
    return found?.rendered && found.element?.querySelector(".azeroth-choose") ? found : null;
  }, `the chooser ${id}`);
  const select = app.element.querySelector("#azeroth-choose-select");
  if (select) {
    const option = [...select.options].find(o => o.textContent.trim().startsWith(name));
    if (!option) throw new Error(`the chooser offers no ${name}`);
    select.value = option.value;
  }
  app.element.querySelector('button[data-action="choose"]').click();
  await until(() => !app.rendered, `the chooser ${id} to close`);
}

export function consumableBoonsBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("08 section 12's lasting Boons and senses (D-2552)", function () {
    let clockWas = null;

    before(async function () {
      clockWas = game.settings.get("azeroth-rpg", REST_CLOCK_SETTING);
      // The rest moves the clock its hour, so a span laid at the rest's start would already be spent.
      await game.settings.set("azeroth-rpg", REST_CLOCK_SETTING, true);
    });

    after(async function () {
      this.timeout(120000);
      if (clockWas !== null) await game.settings.set("azeroth-rpg", REST_CLOCK_SETTING, clockWas);
      await game.settings.set("azeroth-rpg", REST_WINDOW_SETTING, {});
      await cleanup();
    });

    for (const [name, resilience, other, slot] of [
      ["Chimaerok Heart Roast", "body", "spirit", "food"],
      ["Frostwolf Honey Mead", "spirit", "body", "drink"]
    ]) {
      it(`${name.toUpperCase()}: a Boon on ${resilience} Resilience Tests for the hour from the rest's end, and none on ${other}`, async function () {
        this.timeout(120000);
        await game.settings.set("azeroth-rpg", REST_WINDOW_SETTING, {});
        const actor = await makeCharacter({ name: `ZZ CB ${name}`, classes: [["Warrior", 5]], abilities: { con: 12 } });
        const pick = await give(actor, name);
        assert.equal(pick.system.use.rider[0]?.kind, "boon", `the pack's ${name} carries no Boon rider`);
        const was = game.time.worldTime;
        assert.ok(await actor.shortRest({ [slot]: pick }), `the rest on ${name} was refused`);
        const carrier = await until(() => riderCarrier(actor, "boon"), "the Boon carrier");
        assert.equal(game.time.worldTime, was + 3600, "the rest did not move the clock its hour");
        assert.equal(carrier.start.time, game.time.worldTime, "the span did not start when the rest ended");
        assert.deepEqual([carrier.duration.value, carrier.duration.units], [1, "hours"]);
        assert.deepEqual(carrier.flags["azeroth-rpg"][LAID_BOON_FLAG], { kind: "resilience", boons: 1, source: name, lasting: true, resilience });
        const mine = lines(actor, { kind: "resilience", resilience }).automatic.find(l => l.id === "laidBoon");
        assert.ok(mine, `no laid-Boon line on a ${resilience} Resilience Test`);
        assert.equal(mine.boons, 1);
        assert.isTrue(mine.checked);
        assert.isUndefined(lines(actor, { kind: "resilience", resilience: other }).all.find(l => l.id === "laidBoon"), `the Boon reached a ${other} Test`);
        assert.isUndefined(lines(actor, { kind: "skill", skill: "athletics" }).all.find(l => l.id === "laidBoon"), "the Boon reached a skill Test");
        // An affliction's Resilience Test goes through the same builder (`exposeAfflictionPrompted`, body).
        if (resilience === "body") assert.ok(lines(actor, { kind: "resilience", resilience: "body", purpose: "affliction" }).automatic.find(l => l.id === "laidBoon"));
        // Lasting: a Test does not spend it.
        const { spendLaidBoons } = await import("../effects/banes.mjs");
        assert.deepEqual(await spendLaidBoons(actor, "resilience"), [], "a lasting Boon was spent");
        assert.ok(actor.effects.get(carrier.id), "the carrier went with a Test");
        assert.match(game.messages.contents.at(-1).content, new RegExp(`${name}: a Boon on`), "the rest card does not say what the rider did");
      });
    }

    it("MOONWELL DEW: one Boon on the next Casting Test, spent by that Test even when the cast fails", async function () {
      this.timeout(120000);
      await game.settings.set("azeroth-rpg", REST_WINDOW_SETTING, {});
      const actor = await makeCharacter({ name: "ZZ CB Moonwell", classes: [["Mage", 5]], spells: ["Frostbolt"], abilities: { con: 12, int: 16 } });
      const drink = await give(actor, "Moonwell Dew");
      assert.ok(await actor.shortRest({ drink }), "the rest on Moonwell Dew was refused");
      const carrier = await until(() => riderCarrier(actor, "boon"), "the Boon carrier");
      assert.deepEqual(carrier.flags["azeroth-rpg"][LAID_BOON_FLAG], { kind: "casting", boons: 1, source: "Moonwell Dew" });
      assert.deepEqual([carrier.duration.value, carrier.duration.units], [1, "hours"]);
      assert.ok(lines(actor, { kind: "casting" }).automatic.find(l => l.id === "laidBoon"), "no laid-Boon line on a Casting Test");
      assert.isUndefined(lines(actor, { kind: "attack" }).all.find(l => l.id === "laidBoon"), "the Boon reached an Attack Test");
      const pool = manaOf(actor);
      await actor.updatePool({ itemId: pool.itemId, kind: pool.kind, value: pool.max });
      const spell = await until(() => actor.items.find(i => i.type === "spell" && i.name === "Frostbolt"), "Frostbolt known");
      const unpin = pinDie(1);
      try {
        const card = await workflows().castSpell({ actor, spell, targets: [] });
        if (card) made.push(card);
        assert.ok(card, "the cast posted no card");
      } finally {
        unpin();
      }
      await until(() => !actor.effects.get(carrier.id), "the Boon spent by the failed cast");
      assert.isNull(riderCarrier(actor, "boon"));
    });

    it("SUNWELL CORDIAL: the next spell within the hour costs 1 less Mana, and the spell that takes it ends the carrier", async function () {
      this.timeout(120000);
      await game.settings.set("azeroth-rpg", REST_WINDOW_SETTING, {});
      const actor = await makeCharacter({ name: "ZZ CB Sunwell", classes: [["Mage", 5]], spells: ["Frostbolt"], abilities: { con: 12, int: 16 } });
      const drink = await give(actor, "Sunwell Cordial");
      assert.ok(await actor.shortRest({ drink }), "the rest on Sunwell Cordial was refused");
      const carrier = await until(() => riderCarrier(actor, "nextSpell"), "the next-spell carrier");
      const entry = (actor.getFlag("azeroth-rpg", NEXT_SPELL_FLAG) ?? []).find(e => e.carrier === carrier.id);
      assert.ok(entry, "no next-spell entry names the carrier");
      assert.equal(entry.until.clock, game.time.worldTime + 3600, "the discount does not lapse an hour after the rest");
      assert.equal(actor.pendingNextSpell().amount, 1, "the discount does not stand");
      const pool = manaOf(actor);
      await actor.updatePool({ itemId: pool.itemId, kind: pool.kind, value: pool.max });
      await until(() => manaOf(actor).value === pool.max, "the Mana filled");
      const spell = await until(() => actor.items.find(i => i.type === "spell" && i.name === "Frostbolt"), "Frostbolt known");
      const cost = spell.system.mana;
      assert.isAtLeast(cost, 2, "Frostbolt's cost cannot show the discount");
      const unpin = pinDie(18);
      try {
        const card = await workflows().castSpell({ actor, spell, targets: [] });
        if (card) made.push(card);
        assert.ok(card, "the cast posted no card");
      } finally {
        unpin();
      }
      await until(() => manaOf(actor).value === pool.max - (cost - 1), `${cost - 1} Mana paid`);
      await until(() => !actor.effects.get(carrier.id), "the carrier ended with the discount");
      assert.equal(actor.pendingNextSpell().amount, 0, "the discount still stands");
    });

    it("SUNWELL CORDIAL: a carrier deleted takes the discount with it", async function () {
      this.timeout(90000);
      await game.settings.set("azeroth-rpg", REST_WINDOW_SETTING, {});
      const actor = await makeCharacter({ name: "ZZ CB Sunwell Gone", classes: [["Mage", 5]], abilities: { con: 12 } });
      const drink = await give(actor, "Sunwell Cordial");
      assert.ok(await actor.shortRest({ drink }), "the rest was refused");
      const carrier = await until(() => riderCarrier(actor, "nextSpell"), "the carrier");
      assert.equal(actor.pendingNextSpell().amount, 1);
      await carrier.delete();
      assert.equal(actor.pendingNextSpell().amount, 0, "the discount outlived its carrier");
    });

    it("A FORCED TEST WITH NO DIALOG (O-955, D-2555): Watery Invader's Chilled door rolls Body Resilience with Heart Roast's Boon; Moonwell's casting Boon stands; a Spirit Test gets none; the dialog path counts it once", async function () {
      this.timeout(180000);
      await game.settings.set("azeroth-rpg", REST_WINDOW_SETTING, {});
      const dialogWas = game.settings.get("azeroth-rpg", ROLL_DIALOG_SETTING);
      const actor = await makeCharacter({ name: "ZZ CB Chilled Mage", classes: [["Mage", 5]], abilities: { con: 12, int: 16 } });
      await actor.update({ "prototypeToken.actorLink": true });
      const food = await give(actor, "Chimaerok Heart Roast");
      const drink = await give(actor, "Moonwell Dew");
      // Both riders at one rest, each in its own slot (D-2554).
      assert.ok(await actor.shortRest({ food, drink }), "the rest on Heart Roast and Moonwell Dew was refused");
      const body = await until(() => boonCarrier(actor, "resilience"), "Heart Roast's Boon");
      const casting = await until(() => boonCarrier(actor, "casting"), "Moonwell's Boon");
      assert.equal(body.flags["azeroth-rpg"][RIDER_FLAG].slot, "food");
      assert.equal(casting.flags["azeroth-rpg"][RIDER_FLAG].slot, "drink");
      const laidLabel = game.i18n.localize(lines(actor, { kind: "resilience", resilience: "body" }).automatic.find(l => l.id === "laidBoon").label);

      const npc = await makeNpc("Watery Invader");
      const index = (npc.system.creatureAbilities ?? []).findIndex(r => r.name === "Chilled");
      assert.isAtLeast(index, 0, "the Watery Invader holds no Chilled");
      const scene = await Scene.create({ name: "ZZ CB Chilled", width: 2000, height: 2000, grid: { size: 100, distance: 5, units: "ft" } });
      made.push(scene);
      await scene.view();
      await until(() => canvas.ready && canvas.scene?.id === scene.id, "the scene viewed", 20000);
      const [origin, victim] = await scene.createEmbeddedDocuments("Token", [
        await tokenData(npc, { x: 1000, y: 1000, actorLink: true, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }),
        await tokenData(actor, { x: 1100, y: 1000, actorLink: true, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY })
      ]);
      await until(() => tokenDrawn(origin.object) && tokenDrawn(victim.object), "both tokens drawn", 20000);
      try {
        await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "skip");
        const { chilledQueryHandler } = await import("../effects/chilled-use.mjs");
        const unpin = pinDie(20);
        let result;
        try {
          const pressed = chilledQueryHandler({ actorUuid: npc.uuid, index, source: { sceneId: scene.id, tokenId: origin.id },
            requestId: foundry.utils.randomID() }, { user: game.user });
          await choose(npc.id, victim.name);
          result = await pressed;
        } finally {
          unpin();
        }
        assert.isTrue(result?.ok, `the Chilled door refused: ${result?.reason}`);
        assert.isTrue(result.passed, "a natural 20 failed the Chilled Test");
        const card = await fromUuid(result.cardUuid);
        made.push(card);
        const roll = card.rolls[0];
        assert.equal(roll.options.boons, 1, "the forced Body Test does not carry Heart Roast's Boon");
        assert.deepEqual(roll.dice[0]?.results?.length, 2, "one Boon rolls two d20");
        assert.ok(circumstanceOf(roll).some(r => r.formula.includes(laidLabel)), "the card does not say a laid Boon was counted");
        assert.ok(actor.effects.get(body.id), "a Test spent the lasting Boon");
        // The one-shot casting Boon is a Casting Test's: a Resilience Test leaves it.
        await new Promise(r => setTimeout(r, 300));
        assert.ok(actor.effects.get(casting.id), "a Resilience Test spent Moonwell's casting Boon");
        assert.ok(lines(actor, { kind: "casting" }).automatic.find(l => l.id === "laidBoon"), "Moonwell's line left the Casting Test");

        // An unrelated Test, rolled bare through the same seam: no Boon.
        const spirit = await workflows().rollResilience({ actor, resilience: "spirit", dc: 12, subtitle: "Unrelated" });
        made.push(spirit);
        assert.equal(spirit.rolls[0].options.boons, 0, "a Spirit Test carries the Body Boon");
        assert.notOk(circumstanceOf(spirit.rolls[0]).some(r => r.formula.includes(laidLabel)), "a Spirit Test names a laid Boon");

        // The dialog's own path (the skip setting): counted once, never twice.
        const { resilienceWithDialog } = await import("../applications/actions.mjs");
        const viaDialog = await resilienceWithDialog(actor, "body", null, { dc: 17 });
        made.push(viaDialog);
        assert.equal(viaDialog.rolls[0].options.boons, 1, "the dialog path counted the Boon twice, or not at all");
        assert.ok(actor.effects.get(casting.id), "the dialog path spent Moonwell's casting Boon");
      } finally {
        await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, dialogWas);
      }
    });

    for (const [name, gate] of [
      ["Catseye Elixir", "hidden"], ["Elixir of Detect Demon", "demon"],
      ["Elixir of Detect Undead", "undead"], ["Elixir of Detect Lesser Invisibility", "lesserInvisibility"]
    ]) {
      it(`${name.toUpperCase()}: Use lays a carrier, and Perception draws the line, unticked with no target; another Test none`, async function () {
        this.timeout(90000);
        const actor = await makeCharacter({ name: `ZZ CB ${name}`, classes: [["Rogue", 3]] });
        const item = await give(actor, name);
        assert.equal(item.system.use.boon?.gate, gate, `the pack's ${name} carries no Boon`);
        const card = await workflows().useGear({ actor, item });
        if (card) made.push(card);
        assert.ok(card, `${name} posted no card`);
        const carrier = await until(() => actor.effects.find(e => e.flags?.["azeroth-rpg"]?.[CONSUMABLE_BOON_FLAG]), "the Boon carrier");
        assert.equal(carrier.flags["azeroth-rpg"][CONSUMABLE_BOON_FLAG].skill, "perception");
        assert.ok(carrier.duration.value > 0, "the carrier has no span");
        const perception = lines(actor, { kind: "skill", skill: "perception" });
        const line = perception.judgement.find(l => l.id === `consumable-boon:${carrier.id}`);
        assert.ok(line, "no Boon line on Perception");
        assert.isFalse(line.checked, "a gate no fact reads was ticked");
        assert.equal(line.boons, 1);
        assert.isUndefined(lines(actor, { kind: "skill", skill: "stealth" }).all.find(l => String(l.id).startsWith("consumable-boon:")), "the Boon reached Stealth");
        await carrier.delete();
        assert.isUndefined(lines(actor, { kind: "skill", skill: "perception" }).all.find(l => String(l.id).startsWith("consumable-boon:")), "the line outlived its carrier");
      });
    }

    it("DRAUGHT OF COURAGE: ends Frightened and refuses it for the minute", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ CB Courage", classes: [["Warrior", 3]] });
      await actor.toggleStatusEffect("frightened", { active: true });
      await until(() => actor.statuses.has("frightened"), "Frightened");
      const item = await give(actor, "Draught of courage");
      const card = await workflows().useGear({ actor, item });
      if (card) made.push(card);
      await until(() => !actor.statuses.has("frightened"), "Frightened ended");
      const carrier = await until(() => actor.effects.find(e => e.flags?.["azeroth-rpg"]?.[IMMUNE_FLAG]), "the immunity carrier");
      assert.deepEqual(carrier.flags["azeroth-rpg"][IMMUNE_FLAG].conditions, ["frightened"]);
      assert.deepEqual([carrier.duration.value, carrier.duration.units], [1, "minutes"]);
      await actor.toggleStatusEffect("frightened", { active: true });
      await new Promise(r => setTimeout(r, 300));
      assert.isFalse(actor.statuses.has("frightened"), "Frightened landed through the immunity");
      await carrier.delete();
      await actor.toggleStatusEffect("frightened", { active: true });
      await until(() => actor.statuses.has("frightened"), "Frightened lands once the minute is gone");
    });

    it("DRAUGHT OF CLEAR SIGHT: the token sees the invisible while it acts, and gets its own sight back", async function () {
      this.timeout(90000);
      const actor = await makeCharacter({ name: "ZZ CB Clear Sight", classes: [["Warrior", 3]] });
      const prior = foundry.utils.deepClone(actor.prototypeToken.toObject().detectionModes ?? {});
      const item = await give(actor, "Draught of clear sight");
      const card = await workflows().useGear({ actor, item });
      if (card) made.push(card);
      const carrier = await until(() => actor.effects.find(e => e.flags?.["azeroth-rpg"]?.[CONSUMABLE_SIGHT_FLAG]), "the sight carrier");
      await until(() => actor.prototypeToken.detectionModes?.seeInvisibility?.enabled === true, "See Invisibility written");
      assert.ok(actor.prototypeToken.flags?.["azeroth-rpg"]?.[SEE_INVISIBLE_MARK] !== undefined, "the token carries no mark");
      await carrier.delete();
      await until(() => actor.prototypeToken.flags?.["azeroth-rpg"]?.[SEE_INVISIBLE_MARK] === undefined, "the mark removed");
      assert.deepEqual(actor.prototypeToken.toObject().detectionModes ?? {}, prior, "the token's own sight did not come back");
    });

    it("THE DEVICES AND MAPS, and Splint and sling: an unticked line on the skill each names, and none on another", async function () {
      this.timeout(120000);
      const ids = ["splint-and-sling", "ornate-spyglass", "voice-amplification-modulator", "gnomish-alarm-o-bot", "city-plan", "regional-map", "sea-chart", "surveyed-map-of-a-ruin"];
      const actor = await makeCharacter({ name: "ZZ CB Devices", classes: [["Warrior", 3]], abilities: { str: 16 } });
      for (const id of ids) {
        const row = CONTEXT_DEVICES[id];
        const item = await give(actor, row.name);
        const mine = lines(actor, { kind: "skill", skill: row.skill }).judgement.find(l => l.id === `device:${item.id}`);
        assert.ok(mine, `no line for ${row.name} on ${row.skill}`);
        assert.isFalse(mine.checked, `${row.name}'s line is ticked`);
        const elsewhere = row.skill === "acrobatics" ? "athletics" : "acrobatics";
        assert.isUndefined(lines(actor, { kind: "skill", skill: elsewhere }).all.find(l => l.id === `device:${item.id}`), `${row.name} reached ${elsewhere}`);
        await item.delete();
      }
    });
  });
}
