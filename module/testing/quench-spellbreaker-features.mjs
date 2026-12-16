/**
 * **THE SPELLBREAKER'S TEN FEATURES, THROUGH THE REAL DOORS** (02 §7; the three-classes plan's slice SB-A). Every case
 * presses a control a player presses: the sheet's Use and Cast, the weapon's Attack, the spell card's Apply, the
 * Arcane Siphon row and the Resist row. The one chooser is answered through `setSpellbreakerPick`, the seam the Demon
 * Hunter's batch has, so a Spellstrike, a Transference or a Reroute never waits on a dialog.
 *
 * Needs the Spellbreaker in the classes pack (`packs:parse` and `packs:build`).
 * Run alone with `QUENCH_BATCH=azeroth-rpg.spellbreaker-features`.
 */

import { cleanup, made, makeCharacter, makeNpc, settle, tokenData, tokenDrawn } from "./fixtures.mjs";
import { castFromSheet, featureNamed, pressCard, pressUse, sceneWith, textOf, tokenOf, until } from "./quench-chronomancer-common.mjs";

const SCOPE = "azeroth-rpg";
const chargeOf = actor => actor.poolSnapshot().find(p => p.kind === "momentum" && p.name === "spellcharge") ?? null;
const manaOf = actor => actor.poolSnapshot().find(p => p.kind === "power" && p.name === "mana") ?? null;
const frost = actor => chargeOf(actor)?.schools?.frost ?? 0;
const health = actor => actor.system.health.value;

/** A Human Spellbreaker at a level, a Longsword ready, its Mana full. */
async function breaker(name, level, { abilities = { str: 14, dex: 12, con: 12, int: 16 } } = {}) {
  const sb = await makeCharacter({ name, classes: [["Spellbreaker", level]], race: "Human", weapons: ["Longsword"], abilities });
  await until(() => chargeOf(sb) && manaOf(sb), `${name}'s pools`);
  const sword = await until(() => sb.items.find(i => i.type === "weapon" && i.name === "Longsword"), "the Longsword");
  await sword.update({ "system.equipped": true });
  const mana = manaOf(sb);
  await sb.updatePool({ itemId: mana.itemId, kind: "power", value: mana.max });
  await until(() => manaOf(sb).value === mana.max, "a full Mana pool");
  return sb;
}

/** A Mage who casts Frostbolt, its Mana full. */
async function frostMage(name) {
  const mage = await makeCharacter({ name, classes: [["Mage", 5]], race: "Human", spells: ["Frostbolt"], abilities: { int: 16, con: 12 } });
  await until(() => manaOf(mage) && mage.items.some(i => i.type === "spell" && i.name === "Frostbolt"), "the Mage's Frostbolt");
  const mana = manaOf(mage);
  await mage.updatePool({ itemId: mana.itemId, kind: "power", value: mana.max });
  return mage;
}

/** Spellcharge by a GM's hand, through the named `hand` door. */
async function charge(actor, school, n) {
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const done = await adjustPool(actor, { kind: "momentum", name: "spellcharge" }, n, { school, options: { spellchargeGain: "hand" } });
  if (!done.ok) throw new Error(`no Spellcharge by hand: ${done.reason}`);
}

/** The Arcane Siphon row posted for this Spellbreaker after a spell card. */
const siphonOffer = (sb, spellCard) => until(() => game.messages.contents.find(m => m.flags?.[SCOPE]?.siphon?.by === sb.uuid && m.flags[SCOPE].siphon.spellMessageId === spellCard.id), "Arcane Siphon's row", 20000);

/** The spell card's Apply for the creature at this index on it. */
async function applyOn(card, index, victim) {
  const before = health(victim);
  const { release } = await pressCard(card, `button[data-action="applyDamage"][data-target-index="${index}"]`);
  await release();
  await settle();
  await new Promise(r => setTimeout(r, 750));
  return before;
}

/** The index of a creature's row on a card. */
const rowIndex = (card, actor) => (card.flags?.[SCOPE]?.targets ?? []).findIndex(r => r.actorId === actor.id || r.uuid === actor.uuid || r.name === actor.name);

export function spellbreakerFeaturesBatch(context) {
  const { describe, it, assert, before, after, afterEach } = context;

  describe("The Spellbreaker's features through the sheet, the card and the Resist (02 §7, slice SB-A)", function () {
    let seam;
    before(async function () {
      this.timeout(60000);
      const index = await game.packs.get("azeroth-rpg.classes").getIndex();
      if (!index.some(e => e.name === "Spellbreaker")) throw new Error("the classes pack holds no Spellbreaker: run packs:parse and rebuild the packs");
      seam = await import("../effects/spellbreaker-features.mjs");
      seam.setSpellbreakerPick(() => "none");
    });
    afterEach(function () {
      seam?.setSpellbreakerPick(() => "none");
    });
    after(async function () {
      this.timeout(60000);
      seam?.setSpellbreakerPick(null);
      await cleanup();
    });

    it("grants all ten features by level 20, with Extra Attack at 5 and the Uses drawn on the sheet", async function () {
      this.timeout(120000);
      const sb = await breaker("ZZ SB Ten", 20);
      for (const name of ["Feedback Strike", "Arcane Siphon", "Spellstrike", "Transference", "Extra Attack", "Control Magic", "Interrupting Strike", "Reroute the Weave", "Feedback Surge", "Spell Immunity"]) {
        assert.ok(await until(() => featureNamed(sb, name), name), `${name} granted`);
      }
      const low = await breaker("ZZ SB Four", 4);
      assert.isNull(featureNamed(low, "Extra Attack"), "no Extra Attack before level 5");
    });

    it("Arcane Siphon: the row is offered, pressed for the Reaction and 2 Mana, and the spell lands nothing; Spellcharge equal to its tier", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SB Siphon", 5);
      const mage = await frostMage("ZZ SB Siphon Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }]);
      const card = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      assert.ok(card, "Frostbolt posted a card");
      assert.notEqual(card.flags[SCOPE].success, false, "the cast went off");
      const offer = await siphonOffer(sb, card);
      assert.include(textOf(offer), "Arcane Siphon", "the row names the feature");
      const mana = manaOf(sb).value;
      const posted = new Promise(res => { const id = Hooks.on("createChatMessage", m => { if (m.flags?.[SCOPE]?.siphoned?.by === sb.uuid) { Hooks.off("createChatMessage", id); made.push(m); res(m); } }); });
      const { release } = await pressCard(offer, 'button[data-sb-press="siphon"]', { face: 20 });
      const result = await posted;
      await release();
      assert.isTrue(result.flags[SCOPE].siphoned.passed, "the Casting Test against the caster's Spell DC succeeded");
      await until(() => manaOf(sb).value === mana - 2, "2 Mana spent");
      await until(() => frost(sb) === 1, "1 Frost Spellcharge, Frostbolt's tier");
      const index = rowIndex(card, sb);
      assert.isAtLeast(index, 0, "the Spellbreaker is on the spell card");
      const before = await applyOn(card, index, sb);
      assert.equal(health(sb), before, "the siphoned spell dealt nothing");
      // Pressed again: refused, nothing spent.
      const again = await pressCard(offer, 'button[data-sb-press="siphon"]', { face: 20 });
      await again.release();
      await settle();
      assert.equal(manaOf(sb).value, mana - 2, "a second press spent nothing");
    });

    // **FIX-2, R2 M1** (*When you gain Spellcharge at your cap, you may let go of any point you hold to keep the new one.
    // Otherwise the new point is lost.*): a Spellbreaker at its cap of 5 in Arcane siphons a Frostbolt twice through
    // the card's real row. The first time the chooser lets go of an Arcane point and keeps the Frost one; the second
    // time it keeps what it holds and the new point is lost.
    it("SPELLCHARGE AT THE CAP: a gain of another school asks which point to let go, keeps the new one by a release, and loses it on Keep", async function () {
      this.timeout(240000);
      const sb = await breaker("ZZ SB AtCap", 5);
      const mage = await frostMage("ZZ SB AtCap Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }]);
      await charge(sb, "arcane", 5);
      await until(() => chargeOf(sb)?.value === 5 && chargeOf(sb).schools?.arcane === 5, "5 Arcane Spellcharge, the cap");
      const asked = [];
      const siphonOnce = async () => {
        const card = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
        const offer = await siphonOffer(sb, card);
        const posted = new Promise(res => { const id = Hooks.on("createChatMessage", m => { if (m.flags?.[SCOPE]?.siphoned?.by === sb.uuid) { Hooks.off("createChatMessage", id); made.push(m); res(m); } }); });
        const { release } = await pressCard(offer, 'button[data-sb-press="siphon"]', { face: 20 });
        const result = await posted;
        await release();
        assert.isTrue(result.flags[SCOPE].siphoned.passed, "the siphon succeeded");
        return result;
      };
      // Let go of an Arcane point to keep the Frost one.
      seam.setSpellbreakerPick((kind, options) => {
        if (kind !== "atCap") return "none";
        asked.push(options.map(o => o.key));
        return "arcane";
      });
      const first = await siphonOnce();
      await until(() => frost(sb) === 1, "the new Frost point kept");
      assert.equal(chargeOf(sb).schools.arcane, 4, "an Arcane point let go for it");
      assert.equal(chargeOf(sb).value, 5, "still at the cap");
      assert.deepEqual(asked[0], ["keep", "arcane"], "the chooser offered Keep and every other school held, never Frost");
      assert.include(textOf(first), game.i18n.format("AZEROTH.Spellbreaker.Gain.Released", { name: sb.name, n: 1, school: game.i18n.localize("AZEROTH.School.Frost"), released: `1 ${game.i18n.localize("AZEROTH.School.Arcane")}` }), "the card says what was let go");
      // Keep what is held: the new Frost point is lost.
      seam.setSpellbreakerPick((kind, options) => {
        if (kind !== "atCap") return "none";
        asked.push(options.map(o => o.key));
        return "keep";
      });
      const second = await siphonOnce();
      await settle();
      await new Promise(r => setTimeout(r, 750));
      assert.equal(asked.length, 2, "asked again at the cap");
      assert.equal(frost(sb), 1, "no second Frost point");
      assert.equal(chargeOf(sb).schools.arcane, 4, "and no Arcane point let go");
      assert.include(textOf(second), game.i18n.format("AZEROTH.Spellbreaker.Gain.AtCap", { name: sb.name, school: game.i18n.localize("AZEROTH.School.Frost") }), "the card says the point was lost");
    });

    it("Reroute the Weave: a siphoned spell aimed at the Spellbreaker alone is turned back for 2 Spellcharge of its school", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SB Reroute", 14);
      const mage = await frostMage("ZZ SB Reroute Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }]);
      await charge(sb, "frost", 2);
      await until(() => frost(sb) === 2, "2 Frost Spellcharge");
      seam.setSpellbreakerPick(kind => (kind === "reroute" ? "yes" : "none"));
      const card = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      const offer = await siphonOffer(sb, card);
      const posted = new Promise(res => { const id = Hooks.on("createChatMessage", m => { if (m.flags?.[SCOPE]?.siphoned?.by === sb.uuid) { Hooks.off("createChatMessage", id); made.push(m); res(m); } }); });
      const { release } = await pressCard(offer, 'button[data-sb-press="siphon"]', { face: 20 });
      const result = await posted;
      await release();
      assert.isTrue(result.flags[SCOPE].siphoned.passed, "the siphon succeeded");
      await until(() => frost(sb) === 1, "2 spent of the 3 Frost (2 held, 1 from the siphon)");
      const record = sb.getFlag(SCOPE, "sbSiphoned")?.[card.flags[SCOPE].cast];
      assert.equal(record?.reroute, mage.uuid, "the cast is recorded as turned back on its caster");
      assert.include(textOf(result), "Reroute the Weave", "the card says so");
    });

    it("Spell Immunity: a Half-Action and 15 Mana, an enemy's spell lands nothing and gives 1 Spellcharge, the cap is 10 and falls back to 5", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SB Immune", 20);
      const mage = await frostMage("ZZ SB Immune Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }]);
      const mana = manaOf(sb).value;
      const { card } = await pressUse(sb, "Spell Immunity");
      assert.ok(await card, "the Use posted its card");
      const carrier = await until(() => sb.effects.find(e => e.flags?.[SCOPE]?.spellImmunity), "the carrier");
      assert.equal(manaOf(sb).value, mana - 15, "15 Mana paid");
      assert.equal(chargeOf(sb).max, 10, "the cap is 10 while it stands");
      const spell = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      const before = await applyOn(spell, rowIndex(spell, sb), sb);
      assert.equal(health(sb), before, "the spell dealt nothing");
      await until(() => frost(sb) === 1, "1 Frost Spellcharge for the spell stopped");
      // **FIX-2, R2 m10** (*no spell affects you unless you choose to let it*): the Spellbreaker's choice, asked once a
      // cast through the one chooser. Let through, the enemy's Frostbolt lands and gives no Spellcharge.
      const asked = [];
      seam.setSpellbreakerPick((kind, options) => {
        if (kind !== "letThrough") return "none";
        asked.push(options.map(o => o.key));
        return "let";
      });
      const let_ = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      const whole = await applyOn(let_, rowIndex(let_, sb), sb);
      assert.isBelow(health(sb), whole, "the spell let through dealt its damage");
      assert.deepEqual(asked[0], ["stop", "let"], "an enemy's spell offers Stop first");
      assert.equal(frost(sb), 1, "and gave no Spellcharge");
      assert.isTrue(Boolean(sb.getFlag(SCOPE, "sbSiphoned")?.[let_.flags[SCOPE].cast]?.let), "the choice is remembered for the cast");
      seam.setSpellbreakerPick(() => "none");
      await charge(sb, "fire", 7);
      await until(() => chargeOf(sb).value === 8, "8 Spellcharge under the cap of 10");
      await sb.deleteEmbeddedDocuments("ActiveEffect", [carrier.id]);
      await until(() => chargeOf(sb).max === 5 && chargeOf(sb).value === 5, "the points above 5 lost as it ends");
    });

    it("Feedback Strike and Spellstrike: a hit on a creature that cast burns 1 Power for 1 Arcane, gives its school, and spends Spellcharge for 2 damage a point", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SB Strike", 5);
      const mage = await frostMage("ZZ SB Strike Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 900, y: 1000, side: "hostile" }]);
      // The Mage casts first, at the Spellbreaker; the row is left unpressed.
      const spell = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      assert.ok(spell, "the Mage cast");
      await until(() => mage.getFlag(SCOPE, "lastCast")?.school === "frost", "the cast recorded on the Mage");
      seam.setSpellbreakerPick((kind, options) => (kind === "spellstrike" ? (options.find(o => o.key === "frost:1")?.key ?? "none") : "none"));
      const mageMana = manaOf(mage).value;
      const sword = sb.items.find(i => i.type === "weapon" && i.name === "Longsword");
      canvas.tokens.setTargets([tokenOf(mage).id]);
      const { openSheet, pinDie } = await import("./fixtures.mjs");
      const { ROLL_DIALOG_SETTING } = await import("../settings.mjs");
      const sheet = await openSheet(sb);
      const control = sheet.element.querySelector(`section[data-tab="combat"] [data-item-id="${sword.id}"] [data-action="rollAttack"]`)
        ?? sheet.element.querySelector(`[data-item-id="${sword.id}"] [data-action="rollAttack"]`);
      assert.ok(control, "the Combat tab draws the Longsword's Attack");
      const setting = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
      await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
      const unpin = pinDie(20);
      const posted = new Promise(res => { const id = Hooks.on("createChatMessage", m => { if (m.flags?.[SCOPE]?.kind === "attack" && m.speaker?.actor === sb.id) { Hooks.off("createChatMessage", id); made.push(m); res(m); } }); });
      let attack;
      try {
        control.click();
        attack = await posted;
      } finally {
        unpin();
        canvas.tokens.setTargets([]);
        await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, setting);
        await sheet.close();
      }
      const words = textOf(attack);
      assert.include(words, "Feedback Strike", "the card names Feedback Strike");
      assert.include(words, "Spellstrike", "the card names Spellstrike");
      await until(() => manaOf(mage).value === mageMana - 1, "the Mage lost 1 Power");
      // Feedback Strike gave 1 Frost and Spellstrike spent 1 Frost.
      await until(() => frost(sb) === 0, "the Frost point gained and spent");
      const flags = attack.flags?.[SCOPE] ?? {};
      assert.ok(JSON.stringify(flags).includes("\"arcane\""), "Feedback Strike's amount rides the blow as Arcane");
      // D-2310's panel on the Combat tab: the Spellcharge and Mana bars, Spellstrike's cap and the turn's Feedback
      // Strike said in words, read the way the door claimed it.
      const again = await openSheet(sb);
      try {
        const panel = again.element.querySelector('section[data-tab="combat"] [data-spellbreaker-panel]');
        assert.ok(panel, "the Combat tab draws the Spellbreaker's panel");
        assert.ok(panel.querySelector(".azeroth-pool.is-spellcharge"), "the panel draws the Spellcharge bar");
        assert.ok(panel.querySelector(".azeroth-pool.is-mana"), "and the Mana bar");
        const lines = [...panel.querySelectorAll("[data-sb-line]")].map(p => p.textContent.trim());
        assert.include(lines, game.i18n.localize("AZEROTH.Spellbreaker.Panel.FeedbackUsed"), "Feedback Strike is used this turn");
        assert.ok(lines.some(l => l.startsWith("Spellstrike")), "Spellstrike's cap is in words");
      } finally {
        await again.close();
      }
    });

    it("Interrupting Strike: the Reaction's hit lowers the caster's next Casting Test by the tier, once", async function () {
      this.timeout(240000);
      // Intelligence 18: two uses a Short Rest (*half your Intelligence modifier, rounded down, at least 1*), one for
      // each mark the case lays.
      const sb = await breaker("ZZ SB Interrupt", 11, { abilities: { str: 14, dex: 12, con: 12, int: 18 } });
      const mage = await frostMage("ZZ SB Interrupt Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 900, y: 1000, side: "hostile" }]);
      const first = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      const sl0 = Number(first.flags[SCOPE].sl);
      const { card } = await pressUse(sb, "Interrupting Strike", [tokenOf(mage)], 20);
      const used = await card;
      assert.ok(used, "the Use posted its card");
      const mark = await until(() => mage.getFlag(SCOPE, "interruptingStrike"), "the mark on the Mage");
      const tier = Number(sb.system.tier);
      assert.equal(mark.tier, tier, "the mark carries the Spellbreaker's tier");
      const second = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      assert.equal(Number(second.flags[SCOPE].sl), Math.max(-10, sl0 - tier), "the SL fell by the tier");
      assert.equal(second.flags[SCOPE].success, sl0 - tier >= 0, "and below 0 the cast fails");
      await until(() => !mage.getFlag(SCOPE, "interruptingStrike"), "the mark is spent");
      const third = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      assert.equal(Number(third.flags[SCOPE].sl), sl0, "the next cast is whole again");
      // **FIX-2, R2 m8**: the mark answers the Casting Test of the turn it is laid in. Out of a fight that is one round
      // of the world's clock, so a mark the clock has passed lowers nothing and is taken off.
      const again = await pressUse(sb, "Interrupting Strike", [tokenOf(mage)], 20);
      assert.ok(await again.card, "the Use posted its card again");
      const stamped = await until(() => mage.getFlag(SCOPE, "interruptingStrike"), "the second mark");
      assert.ok(stamped.at && Number.isFinite(Number(stamped.at.time)), "the mark carries its stamp");
      await game.time.advance(6);
      const late = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      assert.equal(Number(late.flags[SCOPE].sl), sl0, "a mark from a past round lowers nothing");
      await until(() => !mage.getFlag(SCOPE, "interruptingStrike"), "and it is taken off");
    });

    it("Transference: an effect a spell laid on an enemy moves to the Spellbreaker on a Casting Test, with 1 Spellcharge of its school", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SB Transfer", 3);
      const mage = await frostMage("ZZ SB Transfer Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }]);
      const [laid] = await mage.createEmbeddedDocuments("ActiveEffect", [{
        name: "ZZ Arcane Intellect", img: "icons/svg/aura.svg",
        system: { changes: [{ key: "system.abilities.int.value", type: "add", value: "1", phase: "initial" }] },
        flags: { [SCOPE]: { spell: "ZZ Arcane Intellect", castSchool: "frost" } }
      }]);
      seam.setSpellbreakerPick((kind, options) => (kind === "transference" ? options[0]?.key : "none"));
      const { card } = await pressUse(sb, "Transference", [tokenOf(mage)], 20);
      assert.ok(await card, "the Use posted its card");
      await until(() => sb.effects.some(e => e.name === "ZZ Arcane Intellect"), "the effect on the Spellbreaker");
      assert.isFalse(mage.effects.has(laid.id), "and off the Mage");
      await until(() => frost(sb) === 1, "1 Frost Spellcharge, the effect's school");
    });

    it("Control Magic: a summoned creature within 30 feet is Charmed by the Spellbreaker", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SB Control", 9);
      const owner = await frostMage("ZZ SB Control Owner");
      const scene = await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: owner, x: 1800, y: 1000, side: "hostile" }]);
      const base = await makeNpc("Raptor");
      // The tier is set, never read off whichever Raptor the pack hands back: a level 9 Spellbreaker is tier 2, so a
      // tier 2 creature makes the Test and a tier 3 one succeeds on it without rolling.
      await base.update({ [`flags.${SCOPE}.summonedFrom`]: owner.uuid, "system.tier": 2 });
      const [doc] = await scene.createEmbeddedDocuments("Token", [await tokenData(base, { x: 1100, y: 1000, actorLink: false, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE })]);
      await until(() => tokenDrawn(doc.object), "the Raptor's token");
      const { card } = await pressUse(sb, "Control Magic", [doc.object], 15);
      const used = await card;
      assert.ok(used, "the Use posted its card");
      assert.isFalse(doc.actor.statuses.has("charmed"), "nothing is Charmed before the Test");
      // Released only once the Test has landed (agent SB-B): the Resist's handler awaits several doors before the roll
      // dialog, and a release before then restores the dialog setting and opens a dialog that waits for ever.
      const { release } = await pressCard(used, 'button[data-action="resistTest"]', { face: 1 });
      try {
        await until(() => doc.actor.statuses.has("charmed"), "the Raptor Charmed");
      } catch (err) {
        throw new Error(`${err.message}; the card: ${textOf(used)}; the Raptor's effects: ${[...doc.actor.effects].map(e => e.name).join(", ") || "none"}`);
      } finally { await release(); }
      // The record is written after the condition lands (`charmFor`), so wait for exactly what is asserted.
      await until(() => sb.getFlag(SCOPE, "controlMagic")?.creatureUuid, "the Spellbreaker's Control Magic record");
      assert.equal(sb.getFlag(SCOPE, "controlMagic")?.creatureUuid, doc.actor.uuid, "the Spellbreaker records whom it holds");
    });

    it("Control Magic: a creature of a higher tier succeeds on the Test without rolling, and nothing is Charmed", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SB Control High", 9);
      const owner = await frostMage("ZZ SB Control High Owner");
      const scene = await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: owner, x: 1800, y: 1000, side: "hostile" }]);
      const base = await makeNpc("Raptor");
      await base.update({ [`flags.${SCOPE}.summonedFrom`]: owner.uuid, "system.tier": 3 });
      const [doc] = await scene.createEmbeddedDocuments("Token", [await tokenData(base, { x: 1100, y: 1000, actorLink: false, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE })]);
      await until(() => tokenDrawn(doc.object), "the Raptor's token");
      const mana = manaOf(sb).value;
      const { card } = await pressUse(sb, "Control Magic", [doc.object], 15);
      const used = await card;
      assert.ok(used, "the Use posted its card");
      await until(() => manaOf(sb).value === mana - 6, "the 6 Mana paid");
      assert.include(textOf(used), game.i18n.format("AZEROTH.Spellbreaker.Control.Auto", { target: doc.name }), "the card says it succeeds without rolling");
      assert.isNull((await used.renderHTML()).querySelector('[data-action="resistTest"]'), "no Test is offered");
      await new Promise(r => setTimeout(r, 750));
      assert.isFalse(doc.actor.statuses.has("charmed"), "the creature is not Charmed");
      assert.notEqual(sb.getFlag(SCOPE, "controlMagic")?.creatureUuid ?? null, doc.actor.uuid, "and the Spellbreaker holds nothing");
    });

    it("Feedback Surge: each enemy within 20 feet that holds Power loses it on a failed Spirit Test, takes Arcane, and gives Spellcharge", async function () {
      this.timeout(240000);
      const sb = await breaker("ZZ SB Surge", 17);
      const mage = await frostMage("ZZ SB Surge Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1100, y: 1000, side: "hostile" }]);
      await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      await until(() => mage.getFlag(SCOPE, "lastCast")?.school === "frost", "the cast recorded");
      const mana = manaOf(mage).value;
      const hp = health(mage);
      const { card } = await pressUse(sb, "Feedback Surge");
      const used = await card;
      assert.ok(used, "the Use posted its card");
      const { release } = await pressCard(used, 'button[data-action="resistTest"]', { face: 1 });
      const want = Math.min(mana, Number(sb.system.tier) + Number(sb.system.abilities.int.mod));
      try {
        await until(() => manaOf(mage).value === mana - want, `the Mage lost ${want} Power`);
      } finally { await release(); }
      await until(() => health(mage) <= hp - Math.floor(want / 2), "and took 1 Arcane for each 2");
      await until(() => frost(sb) === 1, "1 Frost Spellcharge, the school it cast most recently");
    });

    it("A Ward that takes damage of a school gives 1 Spellcharge of it, once a round", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SB Ward", 5);
      const mage = await frostMage("ZZ SB Ward Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }]);
      await sb.createEmbeddedDocuments("ActiveEffect", [{ name: "ZZ Frost Ward", img: "icons/svg/aura.svg", system: { changes: [{ key: "system.ward.frost", type: "add", value: "3", phase: "final" }] } }]);
      await until(() => Number(sb.system.ward?.frost) >= 3, "Ward 3 against Frost");
      const spell = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      await applyOn(spell, rowIndex(spell, sb), sb);
      await until(() => frost(sb) === 1, "1 Frost Spellcharge for the Ward's take");
    });

    // **O-840, CLOSED BY D-2317** (the lead: *"use your reading based on playstyle and our design process"*; agent
    // SB-B): Arcane Siphon's and Transference's Casting Tests open their own Spell Lock window before anything is paid.
    // A Felhunter within 30 feet of the Spellbreaker (and 45 from the Mage, so the Frostbolt itself is never asked
    // about) is the reactor; the GM's prompt is answered by its own select and button.
    describe("O-840: the features' Casting Tests open a Spell Lock window before they pay", function () {
      const promptFor = actor => [...(foundry.applications.instances?.values?.() ?? [])]
        .find(app => String(app.id ?? "").startsWith(`azeroth-choose-${actor.id}-`) && app.rendered) ?? null;
      const usesOf = actor => actor.system.creatureAbilities.find(r => r.name === "Spell Lock")?.automation?.uses?.value ?? null;
      const windowDone = (actor, castId) => (actor.getFlag(SCOPE, "spellLockWindows") ?? []).some(r => r.castId === castId && r.stage === "complete");
      let hunters = [];
      async function felhunter(label) {
        const pack = game.packs.get("azeroth-rpg.bestiary");
        const entry = (await pack.getIndex()).find(e => e.name === "Felhunter");
        assert.ok(entry, "the bestiary holds a Felhunter");
        const data = game.actors.fromCompendium(await pack.getDocument(entry._id), { clearFolder: true });
        const actor = await Actor.create({ ...data, name: `ZZ ${label}` });
        made.push(actor);
        hunters.push(actor);
        return actor;
      }
      /** The GM's prompt for the Felhunter, answered: "1" uses Spell Lock, "0" declines. */
      async function answer(hunter, value) {
        const prompt = await until(() => promptFor(hunter), "the GM's Spell Lock prompt", 20000);
        prompt.element.querySelector("select[name=choice]").value = value;
        prompt.element.querySelector('button[data-action="choose"]').click();
      }
      /** What is said in notifications while `fn` runs, into `said` (read by `fn` too). */
      async function saidDuring(said, fn) {
        const originals = { warn: ui.notifications.warn, info: ui.notifications.info };
        for (const key of ["warn", "info"]) ui.notifications[key] = function (message, ...rest) { said.push(String(message)); return originals[key].call(this, message, ...rest); };
        try { return { result: await fn(), said }; } finally { Object.assign(ui.notifications, originals); }
      }
      afterEach(async function () {
        for (const h of hunters) { const p = promptFor(h); if (p) await p.close().catch(() => {}); }
        hunters = [];
      });

      it("Arcane Siphon: its Casting Test takes the Felhunter's Spell Lock Bane, and the window is its own", async function () {
        this.timeout(180000);
        const sb = await breaker("ZZ SB Lock Siphon", 5);
        const mage = await frostMage("ZZ SB Lock Siphon Mage");
        const hunter = await felhunter("SB Lock Felhunter");
        await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }, { actor: hunter, x: 400, y: 1000, side: "hostile" }]);
        const card = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
        assert.ok(card, "Frostbolt posted a card");
        assert.isNull(promptFor(hunter), "the Frostbolt, 45 feet off, asked the Felhunter nothing");
        const offer = await siphonOffer(sb, card);
        const mana = manaOf(sb).value;
        const posted = new Promise(res => { const id = Hooks.on("createChatMessage", m => { if (m.flags?.[SCOPE]?.siphoned?.by === sb.uuid) { Hooks.off("createChatMessage", id); made.push(m); res(m); } }); });
        const { release } = await pressCard(offer, 'button[data-sb-press="siphon"]', { face: 20 });
        try {
          // The window opens BEFORE the Mana: the prompt stands while the pool is whole.
          await until(() => promptFor(hunter), "the GM's Spell Lock prompt", 20000);
          assert.equal(manaOf(sb).value, mana, "nothing paid while the window is open");
          await answer(hunter, "1");
          const result = await posted;
          const roll = result.rolls?.[0];
          assert.ok(roll?.options?.spellLock, "the Siphon's roll carries its Spell Lock window");
          assert.equal(roll.options.spellLock.banes, 1, "the Felhunter's one Bane is the window's");
          assert.isAtLeast(Number(roll.options.banes), 1, "and the roll took it");
          assert.notEqual(roll.options.spellLock.castId, card.flags[SCOPE].spellLockCasts?.[0], "a window of its own, never the Frostbolt's");
          // Finished on the Siphon's card, so the Felhunter's Silence Test is rolled while the die is still pinned.
          await until(() => windowDone(sb, roll.options.spellLock.castId), "the window finished on the Siphon's card", 30000);
          await until(() => usesOf(hunter) === 0, "the Felhunter's Spell Lock paid");
          await until(() => manaOf(sb).value === mana - 2, "2 Mana spent after the window");
        } finally { await release(); }
      });

      it("Arcane Siphon: a window refused (the scene moved under the prompt) spends nothing, in words", async function () {
        this.timeout(180000);
        const sb = await breaker("ZZ SB Lock Refused", 5);
        const mage = await frostMage("ZZ SB Lock Refused Mage");
        const hunter = await felhunter("SB Lock Refused Felhunter");
        await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }, { actor: hunter, x: 400, y: 1000, side: "hostile" }]);
        const card = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
        const offer = await siphonOffer(sb, card);
        const mana = manaOf(sb).value;
        let cards = 0;
        const id = Hooks.on("createChatMessage", m => { if (m.flags?.[SCOPE]?.siphoned?.by === sb.uuid) { cards += 1; made.push(m); } });
        const said = [];
        await saidDuring(said, async () => {
          const { release } = await pressCard(offer, 'button[data-sb-press="siphon"]', { face: 20 });
          try {
            const prompt = await until(() => promptFor(hunter), "the GM's Spell Lock prompt", 20000);
            // `tokenOf` answers the placeable; the write is the document's.
            const tok = tokenOf(mage).document ?? tokenOf(mage);
            const x = tok.x + 100;
            await tok.update({ x }, { animate: false });
            await until(() => tok.x === x, "the Mage's token moved");
            await prompt.close();
            await until(() => said.some(s => s.includes("Arcane Siphon")), `the refusal said in words (said ${JSON.stringify(said)})`, 20000);
          } finally { await release(); }
        });
        await settle();
        await new Promise(r => setTimeout(r, 1000));
        Hooks.off("createChatMessage", id);
        assert.isAbove(said.length, 0, "the refusal was said");
        assert.equal(cards, 0, `no Siphon card posted (said ${JSON.stringify(said)})`);
        assert.equal(manaOf(sb).value, mana, "no Mana spent");
        assert.isEmpty(Object.keys(sb.getFlag(SCOPE, "sbSiphoned") ?? {}), "nothing siphoned");
        assert.equal(usesOf(hunter), 1, "the Felhunter kept its use");
      });

      it("Transference: the Casting Test on an enemy takes the Felhunter's Bane through the Use's gate window", async function () {
        this.timeout(180000);
        const sb = await breaker("ZZ SB Lock Transfer", 3);
        const mage = await frostMage("ZZ SB Lock Transfer Mage");
        const hunter = await felhunter("SB Lock Transfer Felhunter");
        await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }, { actor: hunter, x: 400, y: 1000, side: "hostile" }]);
        await mage.createEmbeddedDocuments("ActiveEffect", [{
          name: "ZZ Lock Intellect", img: "icons/svg/aura.svg",
          system: { changes: [{ key: "system.abilities.int.value", type: "add", value: "1", phase: "initial" }] },
          flags: { [SCOPE]: { spell: "ZZ Lock Intellect", castSchool: "frost" } }
        }]);
        seam.setSpellbreakerPick((kind, options) => (kind === "transference" ? options[0]?.key : "none"));
        const tested = new Promise(res => { const id = Hooks.on("createChatMessage", m => { const r = m.rolls?.[0]; if (m.speaker?.actor === sb.id && r?.options?.kind === "casting") { Hooks.off("createChatMessage", id); made.push(m); res(m); } }); });
        const { card } = await pressUse(sb, "Transference", [tokenOf(mage)], 20);
        await answer(hunter, "1");
        const test = await tested;
        const roll = test.rolls[0];
        assert.ok(roll.options.spellLock, "the Transference Test carries its Spell Lock window");
        assert.equal(roll.options.spellLock.banes, 1, "the Felhunter's Bane is the window's");
        assert.isAtLeast(Number(roll.options.banes), 1, "and the roll took it");
        assert.ok(await card, "the Use posted its card");
        await until(() => windowDone(sb, roll.options.spellLock.castId), "the window finished on the Test's card", 30000);
        await until(() => sb.effects.some(e => e.name === "ZZ Lock Intellect"), "the effect moved to the Spellbreaker");
        await until(() => usesOf(hunter) === 0, "the Felhunter's Spell Lock paid");
      });
    });
  });
}
