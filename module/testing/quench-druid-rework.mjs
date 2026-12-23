/**
 * **THE DRUID REWORK, LIVE** (0.20.0; the Rogue / Druid / Ranger rework, Phases 4 and 5). Every case presses the
 * real control - the sheet's Use, the Forms panel's Trade a form, the incoming card's Oakskin row, the card's Resist
 * and Apply - and reads what the world holds after:
 *
 * - a travel shape taken through Shapeshift's chooser on the sheet, the Druid's own Defense and Armor Points kept
 *   though the Stag's block is better, its Speed 70, then ended by damage; refused in a started fight in words; ended
 *   when a fight the Druid is in begins;
 * - the Long Rest trade from the Forms panel, an Elite beast refused;
 * - Oakskin pressed from the incoming attack card: 3 Mana, the row lowered by twice the tier, 1 Armor Point more;
 * - Second Spring on an ally dead within the minute, and refused on one dead longer;
 * - Typhoon at rank 1 and rank 2: the push and the Prone on a FAILED Body Test only, Prone from rank 2;
 * - Tranquillity's heal ending Frightened and Charmed;
 * - Tree of Life's AP 4 and Ward 4 (O-143);
 * - the fix pass: the death watch's time of death that Second Spring reads, its refusal where none was recorded,
 *   and Second Spring's return and Tranquillity's ended conditions written through the GM's handler.
 *
 * Run alone with `QUENCH_BATCH=azeroth-rpg.druid-rework`. Every document a test makes is deleted in `after`.
 */

import { cleanup, drainAreaWork, fromPack, made, makeCharacter, makeNpc, openSheet, pinDie, settle, untilHook, warnings } from "./fixtures.mjs";
import { chooser, featureNamed, fightWith, nextTurnUntil, pick, pressCard, sceneWith, talentNamed, tokenOf, until } from "./quench-chronomancer-common.mjs";
import { ROLL_DIALOG_SETTING } from "../settings.mjs";
import { reactionRows } from "../applications/actions.mjs";
import { TRADE_REFUSALS, isShapeshiftForm } from "../rules/shapes.mjs";
import { DRUID_QUERY, tradeForm } from "../effects/druid-rework.mjs";
import { DIED_AT_FLAG } from "../rules/druid-rework.mjs";

const workflows = () => game.system.azeroth.workflows;
const poolOf = (actor, name) => actor.poolSnapshot().find(p => p.name === name) ?? null;

/** Fill a pool to its maximum. */
async function fill(actor, name) {
  const pool = await until(() => poolOf(actor, name), `${actor.name}'s ${name}`);
  await actor.updatePool({ itemId: pool.itemId, kind: pool.kind, value: pool.max });
  await until(() => poolOf(actor, name).value === pool.max, `${name} full`);
  return poolOf(actor, name);
}

/** A Druid at a level, with these talents taken at these ranks, waiting for what each grants. */
async function druidAt(name, { level = 5, ranks = {}, spells = [], abilities = { wis: 16 } } = {}) {
  const druid = await makeCharacter({ name, classes: [["Druid", level]], spells, abilities });
  await until(() => featureNamed(druid, "Shapeshift"), "Shapeshift granted");
  for (const [talent, rank] of Object.entries(ranks)) {
    const t = await until(() => talentNamed(druid, talent), `${talent} on the sheet`);
    await t.update({ "system.taken": rank });
    await until(() => talentNamed(druid, talent)?.system?.taken === rank, `${talent} at rank ${rank}`);
  }
  await settle();
  return druid;
}

/**
 * **PRESS A FEATURE'S USE ON THE SHEET** (the Combat tab's own control), the roll dialog skipped and the die pinned.
 * Answers `{card, done}`: `card` resolves to the feature card, or null after `ms`; `done` restores the setting.
 */
async function pressFeature(actor, featureName, { targets = [], face = 15, ms = 30000 } = {}) {
  const feature = await until(() => featureNamed(actor, featureName), `${featureName} granted`);
  if (canvas?.scene || targets.length) canvas.tokens?.setTargets(targets.map(t => t.id));
  const sheet = await openSheet(actor);
  const control = sheet.element.querySelector(`section[data-tab="combat"] [data-item-id="${feature.id}"] [data-action="useFeature"]`)
    ?? sheet.element.querySelector(`[data-item-id="${feature.id}"] [data-action="useFeature"]`);
  if (!control) throw new Error(`the sheet draws no Use for ${featureName}`);
  const before = game.settings.get("azeroth-rpg", ROLL_DIALOG_SETTING);
  await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "skip");
  const unpin = pinDie(face);
  const card = untilHook("createChatMessage", ms, m => m.speaker?.actor === actor.id && m.flags?.["azeroth-rpg"]?.kind === "feature")
    .then(([c]) => { made.push(c); return c; }).catch(() => null);
  control.click();
  const done = async () => {
    unpin();
    if (canvas?.scene) canvas.tokens?.setTargets([]);
    await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, before);
    await sheet.close();
  };
  return { feature, card, done };
}

/** The chooser's travel row for a kind, by its whole drawn text (a Stag form and the Stag travel shape share a name). */
function travelOption(app, kind) {
  const name = game.i18n.localize(`AZEROTH.Druid.Travel.Name.${kind}`);
  const select = app.element.querySelector("#azeroth-choose-select");
  return [...(select?.options ?? [])].find(o => {
    const text = o.textContent.trim();
    return text.startsWith(`${name} (`) && (text.includes(game.i18n.localize("AZEROTH.Druid.Travel.Tag"))
      || text.includes(game.i18n.localize("AZEROTH.Druid.Travel.FightTag")));
  }) ?? null;
}

/** Take a travel shape through Shapeshift's Use on the sheet. */
async function takeTravel(druid, kind = "stag") {
  const { feature, card, done } = await pressFeature(druid, "Shapeshift");
  try {
    const app = await chooser(feature);
    const option = travelOption(app, kind);
    if (!option) throw new Error(`Shapeshift's chooser offers no ${kind} travel shape`);
    if (option.disabled) throw new Error(`the ${kind} travel shape is greyed: ${option.textContent.trim()}`);
    app.element.querySelector("#azeroth-choose-select").value = option.value;
    app.element.querySelector('button[data-action="choose"]').click();
    await until(() => druid.shape?.kind === kind, `${druid.name} in the ${kind}`);
    return await card;
  } finally {
    await done();
  }
}

/** A target snapshot for a world actor, in the shape the roll dialog builds. */
function snapshotOf(actor) {
  const s = actor.system ?? {};
  return {
    tokenId: null, sceneId: null, actorId: actor.id, name: actor.name, defense: s.defense ?? 10,
    apByLocation: { body: s.ap?.body ?? 0, head: s.ap?.head ?? 0, limb: s.ap?.limb ?? 0 },
    absent: [], wardBySchool: {}, immune: [], vulnerable: [], statuses: [...(actor.statuses ?? [])],
    size: s.size ?? null, swarm: false, creatureType: s.creatureType ?? null, acted: null
  };
}

/** The bestiary's forms, its Elite beasts, read off the pack index. */
async function bestiaryRows() {
  const index = await game.packs.get("azeroth-rpg.bestiary").getIndex({ fields: ["system.creatureType", "system.weightClass", "system.tier", "system.isBoss"] });
  const rows = index.map(e => ({ uuid: e.uuid, name: e.name, creatureType: e.system?.creatureType ?? null, weightClass: e.system?.weightClass ?? null, tier: e.system?.tier ?? 1, isBoss: e.system?.isBoss === true }));
  // Names no other name starts, so a chooser's text match is exact.
  const clean = r => !rows.some(o => o !== r && o.name.startsWith(r.name));
  return {
    forms: rows.filter(r => isShapeshiftForm(r) && Number(r.tier) === 1 && clean(r)).sort((a, b) => a.name.localeCompare(b.name)),
    elite: rows.find(r => r.creatureType === "beast" && r.weightClass === "elite" && !r.isBoss) ?? null
  };
}

export function druidReworkBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("The Druid rework (0.20.0)", function () {
    let restore = null;
    before(async function () {
      this.timeout(30000);
      restore = game.settings.get("azeroth-rpg", ROLL_DIALOG_SETTING);
    });
    after(async function () {
      this.timeout(180000);
      for (const app of [...foundry.applications.instances.values()]) {
        if (app.element?.id?.startsWith("azeroth-roll-") || app.element?.id?.startsWith("azeroth-choose-")) await app.close().catch(() => {});
      }
      if (restore !== null) await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, restore);
      for (const doc of made.filter(d => d instanceof Combat)) await doc.delete().catch(() => {});
      await drainAreaWork();
      await cleanup();
    });

    /* ---- Travel shapes ------------------------------------------------- */

    it("TRAVEL: the Stag from the sheet keeps the Druid's own Defense and Armor Points, moves at 70, and ends on damage", async function () {
      this.timeout(180000);
      // A Druid of Dexterity 8 in no suit: a Defense below the Stag block's, so a better-of would show.
      const druid = await druidAt("ZZ DR Stag", { level: 3, abilities: { wis: 16, dex: 8 } });
      const stag = await fromPack("azeroth-rpg.bestiary", "Stag");
      const own = { defense: druid.system.defense, ap: { ...druid.system.ap }, size: druid.system.size };
      assert.isAbove(stag.system.defense, own.defense, "the fixture's Defense is not below the Stag's: the case proves nothing");
      await sceneWith([{ actor: druid, x: 500, y: 500 }]);
      const card = await takeTravel(druid, "stag");
      assert.ok(card, "Shapeshift posted no card for the travel shape");
      assert.equal(druid.shape.kind, "stag");
      assert.equal(druid.system.defense, own.defense, "a travel shape took the block's Defense (the architect's finding)");
      assert.deepEqual({ ...druid.system.ap }, own.ap, "a travel shape took the block's Armor Points");
      assert.equal(druid.system.size, own.size, "a travel shape took the block's size");
      assert.equal(druid.system.speed, 70, "the Stag's row is Speed 70");
      assert.deepEqual(druid.readyWeapons(), [], "a travel shape makes no attack, so nothing is in hand");
      const effect = druid.effects.find(e => e.getFlag("azeroth-rpg", "shape")?.kind === "stag");
      assert.ok(effect, "no shape effect on the Druid");
      assert.equal(effect.img, stag.img, "the effect does not wear the Stag's art");
      // 02: *It ends when you take damage.*
      await druid.applyDamage(2, { attack: false });
      await until(() => !druid.shape, "the Stag ended by damage");
      assert.equal(druid.system.defense, own.defense);
    });

    it("TRAVEL: refused in words in a started fight (the row greyed), and ended when a fight the Druid is in begins", async function () {
      this.timeout(240000);
      const druid = await druidAt("ZZ DR Fight", { level: 7 });
      const ghoul = await makeNpc("Plagued Ghoul");
      await sceneWith([{ actor: druid, x: 500, y: 500 }, { actor: ghoul, x: 1500, y: 500, side: "hostile" }]);
      await takeTravel(druid, "strigidOwl");
      assert.isAtLeast(druid.system.flyingSpeed ?? 0, 150, "the Strigid owl flies at the tier's pace plus 30");
      // A fight begins: the travel shape ends.
      const combat = await fightWith([druid, ghoul]);
      await until(() => !druid.shape, "the travel shape ended at the fight's start");
      // In the fight, on the Druid's turn: every travel row is listed and greyed with its reason in words.
      await nextTurnUntil(druid, combat);
      const { feature, card, done } = await pressFeature(druid, "Shapeshift", { ms: 3000 });
      try {
        const app = await chooser(feature);
        const option = travelOption(app, "stag");
        assert.ok(option, "the chooser lists no Stag travel row in a fight");
        assert.isTrue(option.disabled, "the Stag is offered in a started fight");
        assert.include(option.textContent, game.i18n.localize("AZEROTH.Druid.Travel.FightTag"), "the greyed row does not say why");
        await app.close();
        assert.isNull(await card, "a refused travel shape posted a card");
      } finally {
        await done();
      }
      assert.isNull(druid.shape, "a travel shape was taken in a fight");
    });

    /* ---- The Long Rest trade ------------------------------------------- */

    it("TRADE: the Forms panel's Trade a form after a Long Rest swaps one form; an Elite beast is refused", async function () {
      this.timeout(180000);
      const druid = await druidAt("ZZ DR Trade", { level: 5 });
      const item = featureNamed(druid, "Shapeshift");
      const { forms, elite } = await bestiaryRows();
      assert.isAtLeast(forms.length, 3, "the bestiary carries too few forms for the case");
      const [a, b, c] = forms;
      await item.update({ "system.known": [{ uuid: a.uuid, name: a.name }, { uuid: b.uuid, name: b.name }] });
      const sheet = await openSheet(druid);
      const button = () => sheet.element.querySelector('[data-druid-panel] [data-action="druidTradeForm"]');
      assert.ok(button(), "the Combat tab draws no Forms panel");
      assert.isTrue(button().disabled, "Trade a form is pressable before a Long Rest");
      assert.include(sheet.element.querySelector("[data-druid-panel]").textContent, game.i18n.format("AZEROTH.Druid.Forms.Known", { n: 2, max: 3 }));
      await druid.longRest();
      await until(() => button() && !button().disabled, "Trade a form opened by the Long Rest");
      // The architect's finding: an Elite beast is refused by the chooser's own eligibility, whoever asks.
      if (elite) {
        const said = await warnings(() => tradeForm(druid, { give: a.name, take: elite.name }));
        assert.include(said.join(" "), game.i18n.localize(TRADE_REFUSALS.notForm), "an Elite beast was not refused in words");
        assert.deepEqual(item.system.known.map(k => k.name), [a.name, b.name], "a refused trade wrote the forms");
      }
      button().click();
      await pick(await chooser(item), a.name);
      await pick(await chooser(item), c.name);
      await until(() => item.system.known.some(k => k.name === c.name), `${c.name} learned`);
      assert.deepEqual(item.system.known.map(k => k.name), [c.name, b.name], "the trade did not put the new form where the old stood");
      await until(() => button()?.disabled, "Trade a form greyed after the trade");
      assert.include(sheet.element.querySelector("[data-druid-trade]").textContent, game.i18n.localize("AZEROTH.Druid.Forms.TradeUsed"));
      await sheet.close();
    });

    /* ---- Oakskin ------------------------------------------------------- */

    it("OAKSKIN: pressed from the incoming card, 3 Mana, the blow lowered by twice the tier and 1 Armor Point more", async function () {
      this.timeout(180000);
      const druid = await druidAt("ZZ DR Oakskin", { level: 7 });
      await until(() => featureNamed(druid, "Oakskin"), "Oakskin granted");
      const attacker = await makeNpc("Plagued Ghoul");
      await fill(druid, "mana");
      const manaBefore = poolOf(druid, "mana").value;
      const apBefore = druid.system.ap.body;
      const healthBefore = druid.system.health.value;
      const target = snapshotOf(druid);
      const unpin = pinDie(18);
      let card;
      try {
        card = await workflows().rollTest({
          actor: attacker, kind: "attack", dc: 5, title: "ZZ Oakskin blow", targets: [target], reactions: reactionRows([target]),
          modifiers: [{ label: "AZEROTH.Sheet.AttackBonus", value: 3 }], damage: { rating: 12, kind: "physical" }
        });
      } finally {
        unpin();
      }
      made.push(card);
      const damage = card.getFlag("azeroth-rpg", "damageByTarget")?.[0]?.damage ?? 0;
      const cut = 2 * druid.system.tier;
      assert.isAbove(damage, cut, "the blow is too light for Oakskin to show");
      const { release } = await pressCard(card, 'button[data-action="druidOakskin"][data-target-index="0"]');
      try {
        await until(() => card.getFlag("azeroth-rpg", "damageByTarget")?.[0]?.reaction === "oakskin", "the card's row answered by Oakskin");
      } finally {
        await release();
      }
      const row = card.getFlag("azeroth-rpg", "damageByTarget")[0];
      assert.equal(row.to, damage - cut, "the row is not lowered by twice the tier");
      assert.equal(poolOf(druid, "mana").value, manaBefore - 3, "Oakskin did not cost 3 Mana");
      await until(() => druid.system.ap.body === apBefore + 1, "1 Armor Point more at the Body");
      assert.ok(druid.effects.find(e => e.getFlag("azeroth-rpg", "oakskin")?.messageId === card.id), "no Oakskin effect names the card");
      const { release: r2 } = await pressCard(card, 'button[data-action="applyDamage"][data-target-index="0"]');
      try {
        await until(() => druid.system.health.value < healthBefore, "the blow landing");
      } finally {
        await r2();
      }
      assert.equal(druid.system.health.value, Math.max(0, healthBefore - (damage - cut)), "the blow landed at more than the lowered number");
    });

    /* ---- Second Spring ------------------------------------------------- */

    it("SECOND SPRING: refused on an ally dead over a minute with nothing spent; an ally dead within it stands at 1 Health", async function () {
      this.timeout(240000);
      const druid = await druidAt("ZZ DR Spring", { level: 17 });
      await until(() => featureNamed(druid, "Second Spring"), "Second Spring granted");
      const ally = await makeCharacter({ name: "ZZ DR Fallen", classes: [["Warrior", 5]] });
      await druid.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: druid, x: 500, y: 500 }, { actor: ally, x: 600, y: 500 }]);
        await fill(druid, "mana");
        const now = game.time.worldTime;
        await ally.update({ "system.health.value": 0, "system.deathSteps": 3, "flags.azeroth-rpg.thirdStep": { time: now - 120 } });
        // The death watch may stamp its own time of death as the ally falls; the case sets it after, two minutes back.
        await new Promise(r => setTimeout(r, 1500));
        await ally.setFlag("azeroth-rpg", "diedAt", now - 120);
        const mana = poolOf(druid, "mana").value;
        const said = await warnings(async () => {
          const { card, done } = await pressFeature(druid, "Second Spring", { targets: [tokenOf(ally)], face: 20, ms: 3000 });
          try { assert.isNull(await card, "a refused Second Spring posted a card"); } finally { await done(); }
        });
        assert.include(said.join(" "), game.i18n.format("AZEROTH.Druid.SecondSpring.Late", { name: druid.name, target: ally.name, feature: "Second Spring", feet: 30 }), "the refusal is not said in words");
        assert.equal(poolOf(druid, "mana").value, mana, "a refused Second Spring spent Mana");
        assert.equal(ally.system.health.value, 0);
        // Dead within the minute.
        await ally.update({ "flags.azeroth-rpg.thirdStep": { time: game.time.worldTime }, "flags.azeroth-rpg.diedAt": game.time.worldTime });
        const { card, done } = await pressFeature(druid, "Second Spring", { targets: [tokenOf(ally)], face: 20 });
        try {
          assert.ok(await card, "Second Spring posted no card");
        } finally {
          await done();
        }
        await until(() => ally.system.health.value === 1, "the ally at 1 Health");
        assert.equal(ally.system.deathSteps, 0, "the Death Steps were not cleared");
        assert.equal(poolOf(druid, "mana").value, mana - 10, "Second Spring did not cost 10 Mana");
        assert.equal(featureNamed(druid, "Second Spring").system.uses.value, 0, "the once-a-Long-Rest use was not struck");
      } finally {
        await druid.setParty(false).catch(() => {});
        await ally.setParty(false).catch(() => {});
      }
    });

    /* ---- Typhoon ------------------------------------------------------- */

    for (const [rank, face, moved, prone] of [[1, 1, 200, false], [2, 1, 400, true], [2, 20, 0, false]]) {
      it(`TYPHOON at rank ${rank}: a ${face === 1 ? "FAILED" : "successful"} Body Test ${moved ? `pushes ${moved / 20} feet` : "moves nothing"}${prone ? " and lays Prone" : ", no Prone"}`, async function () {
        this.timeout(240000);
        const druid = await druidAt(`ZZ DR Typhoon ${rank}-${face}`, { level: 9, ranks: { Typhoon: rank } });
        await until(() => featureNamed(druid, "Typhoon"), "Typhoon granted");
        const ghoul = await makeNpc("Plagued Ghoul");
        await sceneWith([{ actor: druid, x: 500, y: 500 }, { actor: ghoul, x: 700, y: 500, side: "hostile" }]);
        await fill(druid, "mana");
        const token = tokenOf(ghoul);
        const x0 = token.document.x;
        const { card, done } = await pressFeature(druid, "Typhoon", { targets: [token], face: 20 });
        let posted;
        try { posted = await card; } finally { await done(); }
        assert.ok(posted, "Typhoon posted no card");
        // The Casting Test pushes nobody: the failed Resist does.
        await settle();
        assert.equal(token.document.x, x0, "the Casting Test pushed the creature");
        const { release } = await pressCard(posted, 'button[data-action="resistTest"][data-target-index="0"]', { face });
        try {
          if (moved) await until(() => token.document.x === x0 + moved, `the creature pushed ${moved / 20} feet`);
          else await new Promise(r => setTimeout(r, 3000));
        } finally {
          await release();
        }
        assert.equal(token.document.x, x0 + moved, "the push is not the rank's ten feet a rank on a failure");
        await new Promise(r => setTimeout(r, 500));
        assert.equal(ghoul.statuses.has("prone"), prone, prone ? "rank 2's failed Test laid no Prone" : "Prone landed where it must not");
      });
    }

    /* ---- Tranquillity -------------------------------------------------- */

    it("TRANQUILLITY: the heal's Apply ends Frightened and Charmed on the ally it reaches", async function () {
      this.timeout(240000);
      const druid = await druidAt("ZZ DR Tranquil", { level: 9, ranks: { Tranquillity: 1 } });
      await until(() => featureNamed(druid, "Tranquillity"), "Tranquillity granted");
      const ally = await makeCharacter({ name: "ZZ DR Shaken", classes: [["Warrior", 5]], conditions: ["frightened", "charmed"] });
      await druid.setParty(true);
      await ally.setParty(true);
      try {
        await sceneWith([{ actor: druid, x: 500, y: 500 }, { actor: ally, x: 600, y: 500 }]);
        // 04: twice the Druid's tier plus the casting modifier. The ally starts at 1, so nothing is lost to the maximum.
        const heals = 2 * druid.system.tier + druid.system.abilities.wis.mod;
        assert.isAbove(ally.system.health.max, 1 + heals, "the fixture has no room for the whole heal");
        await ally.update({ "system.health.value": 1 });
        await fill(druid, "mana");
        const { card, done } = await pressFeature(druid, "Tranquillity", { targets: [tokenOf(ally)] });
        let posted;
        try { posted = await card; } finally { await done(); }
        assert.ok(posted, "Tranquillity posted no card");
        assert.sameMembers(posted.getFlag("azeroth-rpg", "endsConditions") ?? [], ["charmed", "frightened"], "the card carries no conditions to end");
        const index = (posted.getFlag("azeroth-rpg", "targets") ?? []).findIndex(t => t.actorId === ally.id);
        assert.isAtLeast(index, 0, "the card names no row for the ally");
        const { release } = await pressCard(posted, `button[data-action="applyHealing"][data-target-index="${index}"]`);
        try {
          await until(() => !ally.statuses.has("frightened") && !ally.statuses.has("charmed"), "Frightened and Charmed ended");
          await until(() => ally.system.health.value > 1, "the heal landed");
          assert.equal(ally.system.health.value, 1 + heals, "Tranquillity restores twice the tier plus the casting modifier");
        } finally {
          await release();
        }
      } finally {
        await druid.setParty(false).catch(() => {});
        await ally.setParty(false).catch(() => {});
      }
    });

    /* ---- Tree of Life (O-143) ------------------------------------------ */

    it("TREE OF LIFE: the card's Apply lays AP 4 at every location and Ward 4 against every school", async function () {
      this.timeout(180000);
      const druid = await druidAt("ZZ DR Tree", { level: 17, spells: ["Tree of Life"] });
      await fill(druid, "mana");
      const spell = await until(() => druid.items.find(i => i.type === "spell" && i.name === "Tree of Life"), "Tree of Life known");
      assert.isAbove(spell.system.applies?.changes?.length ?? 0, 0, "the held spell carries no change");
      const sheet = await openSheet(druid);
      const control = sheet.element.querySelector(`[data-item-id="${spell.id}"] [data-action="castSpell"]`);
      assert.ok(control, "the sheet draws no Cast for Tree of Life");
      const before = game.settings.get("azeroth-rpg", ROLL_DIALOG_SETTING);
      await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, "skip");
      const unpin = pinDie(20);
      let posted;
      try {
        const card = untilHook("createChatMessage", 30000, m => m.speaker?.actor === druid.id && m.flags?.["azeroth-rpg"]?.kind === "spell").then(([c]) => c);
        control.click();
        posted = await card;
        made.push(posted);
      } finally {
        unpin();
        await game.settings.set("azeroth-rpg", ROLL_DIALOG_SETTING, before);
        await sheet.close();
      }
      const { release } = await pressCard(posted, 'button[data-action="applySpellEffect"]');
      try {
        await until(() => druid.effects.some(e => e.name === "Tree of Life"), "Tree of Life laid");
      } finally {
        await release();
      }
      await until(() => druid.system.ap.body >= 4, "AP 4 at the Body");
      for (const loc of ["body", "head", "limb"]) assert.isAtLeast(druid.system.ap[loc], 4, `AP at ${loc}`);
      for (const school of ["fire", "frost", "arcane", "nature", "shadow", "holy", "fel"]) assert.isAtLeast(druid.system.ward?.[school] ?? 0, 4, `Ward against ${school}`);
    });

    /* ---- The architect's review of Phases 4 and 5: the death watch's stamp and the GM's handler ---- */

    it("SECOND SPRING READS THE DEATH WATCH: an ally marked dead is stamped on the GM's client, refused in words with no stamp, and called back through the GM's handler", async function () {
      this.timeout(300000);
      const druid = await druidAt("ZZ DR Spring Watch", { level: 17 });
      await until(() => featureNamed(druid, "Second Spring"), "Second Spring granted");
      const ally = await makeCharacter({ name: "ZZ DR Watched", classes: [["Warrior", 5]] });
      await druid.setParty(true);
      await ally.setParty(true);
      const handler = CONFIG.queries[DRUID_QUERY];
      const asked = [];
      CONFIG.queries[DRUID_QUERY] = (payload, options) => { asked.push(payload?.act ?? null); return handler(payload, options); };
      try {
        await sceneWith([{ actor: druid, x: 500, y: 500 }, { actor: ally, x: 600, y: 500 }]);
        await fill(druid, "mana");
        // At its last Death Step with no time on the step, so the death watch's stamp is the only time there is.
        await ally.update({ "system.health.value": 0, "system.deathSteps": 3 });
        if (ally.getFlag("azeroth-rpg", "thirdStep")) await ally.unsetFlag("azeroth-rpg", "thirdStep");
        if (ally.getFlag("azeroth-rpg", DIED_AT_FLAG) !== undefined) await ally.unsetFlag("azeroth-rpg", DIED_AT_FLAG);
        const defeated = CONFIG.specialStatusEffects?.DEFEATED ?? "dead";
        const t0 = game.time.worldTime;
        await ally.toggleStatusEffect(defeated, { active: true });
        const stamped = await until(() => {
          const v = ally.getFlag("azeroth-rpg", DIED_AT_FLAG);
          return v !== undefined && v !== null && Number.isFinite(Number(v)) ? { at: Number(v) } : null;
        }, "the death watch's stamp on the GM's client", 30000);
        assert.isAtLeast(stamped.at, t0, "the stamp is older than the death");
        // No time of death: refused in its own words, nothing spent.
        await ally.unsetFlag("azeroth-rpg", DIED_AT_FLAG);
        if (ally.getFlag("azeroth-rpg", "thirdStep")) await ally.unsetFlag("azeroth-rpg", "thirdStep");
        const mana = poolOf(druid, "mana").value;
        const said = await warnings(async () => {
          const { card, done } = await pressFeature(druid, "Second Spring", { targets: [tokenOf(ally)], face: 20, ms: 3000 });
          try { assert.isNull(await card, "Second Spring posted a card with no time of death"); } finally { await done(); }
        });
        assert.include(said.join(" "), game.i18n.format("AZEROTH.Druid.SecondSpring.Unrecorded", { name: druid.name, target: ally.name, feature: "Second Spring", feet: 30 }),
          "a death with no time recorded was not refused in its own words");
        assert.equal(poolOf(druid, "mana").value, mana, "a refused Second Spring spent Mana");
        // The watch's stamp back, and the ally another client's: the return is written through the GM's handler.
        await ally.setFlag("azeroth-rpg", DIED_AT_FLAG, stamped.at);
        Object.defineProperty(ally, "isOwner", { get: () => false, configurable: true });
        try {
          const { card, done } = await pressFeature(druid, "Second Spring", { targets: [tokenOf(ally)], face: 20 });
          try { assert.ok(await card, "Second Spring posted no card"); } finally { await done(); }
          await until(() => ally.system.health.value === 1, "the ally at 1 Health", 30000);
        } finally {
          delete ally.isOwner;
        }
        assert.include(asked, "secondSpring", "the return was not written through the GM's handler");
        assert.isFalse(ally.statuses.has(defeated), "the defeated mark stayed on the returned ally");
        assert.equal(ally.getFlag("azeroth-rpg", DIED_AT_FLAG) ?? null, null, "the time of death outlived the return");
      } finally {
        CONFIG.queries[DRUID_QUERY] = handler;
        await druid.setParty(false).catch(() => {});
        await ally.setParty(false).catch(() => {});
      }
    });

    it("TRANQUILLITY ON THE GM'S CLIENT: the Apply on an ally another client owns ends Frightened and Charmed through the GM's handler", async function () {
      this.timeout(240000);
      const druid = await druidAt("ZZ DR Tranquil GM", { level: 9, ranks: { Tranquillity: 1 } });
      await until(() => featureNamed(druid, "Tranquillity"), "Tranquillity granted");
      const ally = await makeCharacter({ name: "ZZ DR Shaken GM", classes: [["Warrior", 5]], conditions: ["frightened", "charmed"] });
      await druid.setParty(true);
      await ally.setParty(true);
      const handler = CONFIG.queries[DRUID_QUERY];
      const asked = [];
      CONFIG.queries[DRUID_QUERY] = (payload, options) => { asked.push(payload?.act ?? null); return handler(payload, options); };
      try {
        await sceneWith([{ actor: druid, x: 500, y: 500 }, { actor: ally, x: 600, y: 500 }]);
        await ally.update({ "system.health.value": Math.max(1, ally.system.health.max - 5) });
        await fill(druid, "mana");
        const { card, done } = await pressFeature(druid, "Tranquillity", { targets: [tokenOf(ally)] });
        let posted;
        try { posted = await card; } finally { await done(); }
        assert.ok(posted, "Tranquillity posted no card");
        const index = (posted.getFlag("azeroth-rpg", "targets") ?? []).findIndex(t => t.actorId === ally.id);
        assert.isAtLeast(index, 0, "the card names no row for the ally");
        Object.defineProperty(ally, "isOwner", { get: () => false, configurable: true });
        try {
          const { release } = await pressCard(posted, `button[data-action="applyHealing"][data-target-index="${index}"]`);
          try {
            await until(() => !ally.statuses.has("frightened") && !ally.statuses.has("charmed"), "Frightened and Charmed ended", 30000);
          } finally {
            await release();
          }
        } finally {
          delete ally.isOwner;
        }
        assert.include(asked, "tranquil", "the conditions were not ended through the GM's handler");
      } finally {
        CONFIG.queries[DRUID_QUERY] = handler;
        await druid.setParty(false).catch(() => {});
        await ally.setParty(false).catch(() => {});
      }
    });
  });
}
