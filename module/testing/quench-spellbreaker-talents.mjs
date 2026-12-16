/**
 * **THE SPELLBREAKER'S THIRTY-SIX TALENTS, THROUGH THE REAL DOORS** (04-TALENTS; the three-classes plan, slice SB-B).
 * Every case makes its own Human Spellbreaker (`ZZ SBT ...`) with the talent taken at its rank and presses what a player
 * presses: the sheet's Use, the weapon's Attack, the Arcane Siphon row, the spell card's Resist. The one chooser is
 * answered through SB-A's `setSpellbreakerPick` seam, so no case waits on a dialog. Where a rank is the point, the case
 * reads the talent at two ranks, so an assertion fails if the rank does nothing.
 *
 * Needs the Spellbreaker in the classes pack (`packs:parse` and `packs:build`).
 * Run alone with `QUENCH_BATCH=azeroth-rpg.spellbreaker-talents`.
 */

import { cleanup, made, openSheet, pinDie, settle, makeCharacter, makeNpc, tokenData, tokenDrawn, untilHook } from "./fixtures.mjs";
import { castFromSheet, featureNamed, nextTurnUntil, pressCard, pressUse, sceneWith, textOf, tokenOf, until, viewFight } from "./quench-chronomancer-common.mjs";
import { bankMana, castOk, choose, creature, resist } from "./quench-necromancer-spells.mjs";
import { pursuitFeet, recoilDamage } from "../rules/spellbreaker-talents.mjs";
import { SPELL_WARD_FLAG } from "../rules/spellbreaker-spells.mjs";
import { RecordingPlayer } from "./animation-recorder.mjs";
import { animationAvailability } from "../animation/availability.mjs";

const SCOPE = "azeroth-rpg";
const chargeOf = actor => actor.poolSnapshot().find(p => p.kind === "momentum" && p.name === "spellcharge") ?? null;
const manaOf = actor => actor.poolSnapshot().find(p => p.kind === "power" && p.name === "mana") ?? null;
const held = (actor, school) => chargeOf(actor)?.schools?.[school] ?? 0;
const health = actor => actor.system.health.value;
const talentOf = (actor, identifier) => actor.items.find(i => i.type === "talent" && i.system?.identifier === identifier) ?? null;

/** A talent set to a rank, waited for, the grant sync settled. */
async function atRank(actor, identifier, taken) {
  const talent = await until(() => talentOf(actor, identifier), `${identifier} embedded`);
  if (talent.system?.taken !== taken) await talent.update({ "system.taken": taken });
  await until(() => talentOf(actor, identifier)?.system?.taken === taken, `${identifier} at rank ${taken}`);
  await settle();
}

/** A Human Spellbreaker at a level, a Longsword ready, its talents at their ranks and its Mana full. */
async function breaker(name, level, ranks = {}) {
  const sb = await makeCharacter({ name, classes: [["Spellbreaker", level]], race: "Human", weapons: ["Longsword"], abilities: { str: 14, dex: 12, con: 12, int: 16 } });
  await sb._talentGrant;
  await until(() => chargeOf(sb) && manaOf(sb), `${name}'s pools`);
  const sword = await until(() => sb.items.find(i => i.type === "weapon" && i.name === "Longsword"), "the Longsword");
  await sword.update({ "system.equipped": true });
  for (const [identifier, taken] of Object.entries(ranks)) await atRank(sb, identifier, taken);
  await fillMana(sb);
  return sb;
}

async function fillMana(actor) {
  const mana = manaOf(actor);
  if (!mana) return;
  await actor.updatePool({ itemId: mana.itemId, kind: "power", value: mana.max });
  await until(() => manaOf(actor).value === mana.max, "a full Mana pool");
}

/** A Mage who casts Frostbolt, its Mana full. */
async function frostMage(name) {
  const mage = await makeCharacter({ name, classes: [["Mage", 5]], race: "Human", spells: ["Frostbolt"], abilities: { int: 16, con: 12 } });
  await until(() => manaOf(mage) && mage.items.some(i => i.type === "spell" && i.name === "Frostbolt"), "the Mage's Frostbolt");
  await fillMana(mage);
  return mage;
}

/** A plain ally, a Warrior. */
async function ally(name) {
  return makeCharacter({ name, classes: [["Warrior", 5]], race: "Human" });
}

/** Spellcharge by a GM's hand, through the named `hand` door. */
async function charge(actor, school, n) {
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const done = await adjustPool(actor, { kind: "momentum", name: "spellcharge" }, n, { school, options: { spellchargeGain: "hand" } });
  if (!done.ok) throw new Error(`no Spellcharge by hand: ${done.reason}`);
  await until(() => held(actor, school) >= n, `${n} ${school} Spellcharge`);
}

/** The Arcane Siphon row posted for this Spellbreaker after a spell card. */
const siphonOffer = (sb, spellCard) => until(() => game.messages.contents.find(m => m.flags?.[SCOPE]?.siphon?.by === sb.uuid && m.flags[SCOPE].siphon.spellMessageId === spellCard.id), "Arcane Siphon's row", 20000);

/**
 * What the doors said while a step ran: every notification and console warning, so a case that times out says why
 * rather than only what it waited for.
 */
function heard() {
  const said = [];
  const n = ui.notifications;
  const kept = { info: n.info, warn: n.warn, error: n.error, cw: console.warn, ce: console.error };
  for (const k of ["info", "warn", "error"]) n[k] = function (m, ...rest) { said.push(`${k}: ${m}`); return kept[k].call(this, m, ...rest); };
  console.warn = (...a) => { said.push(`console.warn: ${a.map(x => x?.stack ?? String(x)).join(" ")}`); kept.cw(...a); };
  console.error = (...a) => { said.push(`console.error: ${a.map(x => x?.stack ?? String(x)).join(" ")}`); kept.ce(...a); };
  const stop = () => { n.info = kept.info; n.warn = kept.warn; n.error = kept.error; console.warn = kept.cw; console.error = kept.ce; };
  return { said, stop };
}

/** Wait, and on a timeout say what the doors said and what the card holds. */
async function untilSaid(fn, what, ear, card = null, ms = 15000) {
  try {
    return await until(fn, what, ms);
  } catch (err) {
    const flags = card ? JSON.stringify(game.messages.get(card.id)?.flags?.[SCOPE] ?? {}).slice(0, 1500) : "";
    throw new Error(`${err.message}; heard: ${ear.said.join(" | ").slice(0, 2500) || "nothing"}${card ? `; card flags: ${flags}` : ""}`);
  }
}

/** The Spellbreaker's Attack pressed on the sheet at a pinned face, the hit's card returned. */
async function attackFrom(sb, victim, face = 20) {
  const sword = sb.items.find(i => i.type === "weapon" && i.name === "Longsword");
  canvas.tokens.setTargets([tokenOf(victim).id]);
  const { ROLL_DIALOG_SETTING } = await import("../settings.mjs");
  const sheet = await openSheet(sb);
  const control = sheet.element.querySelector(`section[data-tab="combat"] [data-item-id="${sword.id}"] [data-action="rollAttack"]`)
    ?? sheet.element.querySelector(`[data-item-id="${sword.id}"] [data-action="rollAttack"]`);
  if (!control) throw new Error("the Combat tab draws no Attack for the Longsword");
  const setting = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
  await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "skip");
  const unpin = pinDie(face);
  const posted = new Promise(res => { const id = Hooks.on("createChatMessage", m => { if (m.flags?.[SCOPE]?.kind === "attack" && m.speaker?.actor === sb.id) { Hooks.off("createChatMessage", id); made.push(m); res(m); } }); });
  try {
    control.click();
    return await posted;
  } finally {
    unpin();
    canvas.tokens.setTargets([]);
    await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, setting);
    await sheet.close();
  }
}

/* ---- What the SB-B2 cases read (agent SB-B2: one live case for each of the 21 talents held by Vitest alone) ---- */

/** The first creature's resolved blow on an attack card, its typed parts, and the blow's own share. */
const blowOf = card => card?.flags?.[SCOPE]?.damageByTarget?.[0] ?? null;
const partOf = (card, type) => (blowOf(card)?.parts ?? []).find(p => p.type === type) ?? null;
const mainOf = card => Number(blowOf(card)?.mainDamage ?? blowOf(card)?.damage ?? 0);
/** The name the card's first row prints (the door's `target` in every line). */
const rowName = card => card?.flags?.[SCOPE]?.targets?.[0]?.name ?? "";

/**
 * A once-a-turn or once-a-round claim made out of a fight given back: the door stamps the world's second on the
 * Spellbreaker (`${mark}At`) and refuses inside six seconds, and the world's clock stands still in a batch. A stamp
 * far in the past is the stamp of a turn long gone.
 */
async function freshClaims(actor, ...marks) {
  for (const mark of marks) await actor.setFlag(SCOPE, `${mark}At`, -100000);
}

/** A Ward against a school laid on a creature by hand, waited for. */
async function wardOn(actor, school, n) {
  const before = Number(actor.system.ward?.[school] ?? 0);
  await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: `ZZ Ward ${school}`, img: "icons/svg/shield.svg",
    system: { changes: [{ key: `system.ward.${school}`, type: "add", value: String(n), phase: "final" }] }
  }]);
  await until(() => Number(actor.system.ward?.[school] ?? 0) === before + n, `Ward ${n} against ${school} on ${actor.name}`);
}

/** An effect a spell of a school laid, as Transference's own case lays one. */
async function spellEffectOn(actor, name, school = "frost") {
  const [laid] = await actor.createEmbeddedDocuments("ActiveEffect", [{
    name, img: "icons/svg/aura.svg",
    system: { changes: [{ key: "system.abilities.int.value", type: "add", value: "1", phase: "initial" }] },
    flags: { [SCOPE]: { spell: name, castSchool: school } }
  }]);
  return laid;
}

/** Spellcharge of a school brought to exactly `n` by hand. */
async function holdExactly(actor, school, n) {
  const now = held(actor, school);
  if (now < n) {
    const { adjustPool } = await import("../documents/pool-writes.mjs");
    const done = await adjustPool(actor, { kind: "momentum", name: "spellcharge" }, n - now, { school, options: { spellchargeGain: "hand" } });
    if (!done.ok) throw new Error(`no Spellcharge by hand: ${done.reason}`);
  }
  await until(() => held(actor, school) === n, `${n} ${school} Spellcharge held`);
}

/** A Mana pool set by hand. */
async function setMana(actor, value) {
  const mana = manaOf(actor);
  await actor.updatePool({ itemId: mana.itemId, kind: "power", value });
  await until(() => manaOf(actor).value === value, `${actor.name}'s Mana at ${value}`);
}

/** A Spellbreaker who knows spells, made the way the spells batch makes one, its talents at their ranks. */
async function castingBreaker(name, level, spells, ranks = {}) {
  const sb = await makeCharacter({ name, classes: [["Spellbreaker", level]], race: "Human", spells, abilities: { str: 14, dex: 12, con: 12, int: 16 } });
  await sb._talentGrant;
  await until(() => manaOf(sb)?.max > 0 && spells.every(s => sb.items.some(i => i.type === "spell" && i.name === s)), `${name}'s Mana and spells`);
  for (const [identifier, taken] of Object.entries(ranks)) await atRank(sb, identifier, taken);
  await bankMana(sb);
  return sb;
}

/** A Warlock who casts Fear (a Spirit Resilience Test, Frightened on a failure), its Mana full. */
async function fearWarlock(name) {
  const warlock = await makeCharacter({ name, classes: [["Warlock", 5]], race: "Human", spells: ["Fear"], abilities: { int: 16, cha: 16 } });
  await until(() => manaOf(warlock)?.max > 0 && warlock.items.some(i => i.type === "spell" && i.name === "Fear"), `${name}'s Fear`);
  await fillMana(warlock);
  return warlock;
}

/** The siphoned card a Siphon press posts for this Spellbreaker. */
const siphonedCard = sb => untilHook("createChatMessage", 30000, m => m.flags?.[SCOPE]?.siphoned?.by === sb.uuid).then(([m]) => { made.push(m); return m; });

/** The Arcane Siphon row pressed at a pinned face; the card it posted. */
async function siphonAt(sb, offer, face) {
  const posted = siphonedCard(sb);
  const { release } = await pressCard(offer, 'button[data-sb-press="siphon"]', { face });
  try { return await posted; } finally { await release(); }
}

/** The Casting Test on a spell card. */
const castingRoll = card => (card?.rolls ?? []).find(r => r.options?.kind === "casting") ?? card?.rolls?.[0] ?? null;

/**
 * The sheet's own Cast with the roll dialog OPEN: the dialog is handed to `inspect` before its Roll is pressed, so a
 * case reads what the dialog drew (an automatic line) and the card the roll posted.
 */
async function castInspecting(actor, spellName, { targets = [], face = 15, inspect = () => null } = {}) {
  const spell = actor.items.find(i => i.type === "spell" && i.name === spellName);
  if (!spell) throw new Error(`${actor.name} holds no ${spellName}`);
  canvas.tokens.setTargets(targets.map(t => t.id));
  const { ROLL_DIALOG_SETTING } = await import("../settings.mjs");
  const sheet = await openSheet(actor);
  const control = sheet.element.querySelector(`section[data-tab="spells"] [data-item-id="${spell.id}"] [data-action="castSpell"]`)
    ?? sheet.element.querySelector(`[data-item-id="${spell.id}"] [data-action="castSpell"]`);
  if (!control) throw new Error(`the sheet draws no Cast for ${spellName}`);
  const before = game.settings.get(SCOPE, ROLL_DIALOG_SETTING);
  await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, "always");
  const unpin = pinDie(face);
  const posted = untilHook("createChatMessage", 30000, m => m.speaker?.actor === actor.id && m.flags?.[SCOPE]?.kind === "spell").then(([m]) => { made.push(m); return m; });
  try {
    control.click();
    const dialog = await until(() => {
      const d = foundry.applications.instances.get(`azeroth-roll-${actor.id}`);
      return d?.rendered && d.element?.querySelector('button[data-action="roll"]') ? d : null;
    }, `${spellName}'s roll dialog`);
    const seen = inspect(dialog.element);
    dialog.element.querySelector('button[data-action="roll"]').click();
    return { card: await posted, seen };
  } finally {
    unpin();
    if (canvas?.scene) canvas.tokens.setTargets([]);
    await game.settings.set(SCOPE, ROLL_DIALOG_SETTING, before);
    await sheet.close();
  }
}

/** The whispered row a talent posted on a cast (`flags[key].by` this Spellbreaker), or null after `ms`. */
async function rowFor(key, sb, test = () => true, ms = 15000) {
  try {
    return await until(() => game.messages.contents.find(m => m.flags?.[SCOPE]?.[key]?.by === sb.uuid && test(m.flags[SCOPE][key])) ?? null, `${key} row for ${sb.name}`, ms);
  } catch { return null; }
}

export function spellbreakerTalentsBatch(context) {
  const { describe, it, assert, before, after, afterEach } = context;

  describe("The Spellbreaker's talents through the sheet, the card and the Resist (04, slice SB-B)", function () {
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

    it("GRANTS: the six talents that give a Use draw it on the Combat tab while taken, and take it back at rank 0", async function () {
      this.timeout(180000);
      const ids = ["silencing-strike", "break-the-caster", "release-the-hoard", "lend-the-charge", "bastion-of-dalaran", "shield-of-dalaran"];
      const names = ["Silencing Strike", "Break the Caster", "Release the Hoard", "Lend the Charge", "Bastion of Dalaran", "Shield of Dalaran"];
      const sb = await breaker("ZZ SBT Grants", 20, Object.fromEntries(ids.map(id => [id, 1])));
      for (const name of names) assert.ok(await until(() => featureNamed(sb, name), name), `${name} granted`);
      const sheet = await openSheet(sb);
      try {
        for (const name of names) {
          const f = featureNamed(sb, name);
          assert.ok(sheet.element.querySelector(`section[data-tab="combat"] [data-item-id="${f.id}"] [data-action="useFeature"]`), `${name}'s Use is drawn`);
        }
      } finally { await sheet.close(); }
      await atRank(sb, "lend-the-charge", 0);
      await until(() => !featureNamed(sb, "Lend the Charge"), "Lend the Charge withdrawn at rank 0");
    });

    it("WARDING DRILL and CIRCLE KEEPER teach Quick Ward and Ley Circle", async function () {
      this.timeout(120000);
      const sb = await breaker("ZZ SBT Learn", 20, { "warding-drill": 1, "circle-keeper": 1 });
      await until(() => sb.items.some(i => i.type === "spell" && i.name === "Quick Ward"), "Quick Ward learned");
      await until(() => sb.items.some(i => i.type === "spell" && i.name === "Ley Circle"), "Ley Circle learned");
    });

    it("HUNGERING STEEL raises the Spellcharge cap by 1 a rank", async function () {
      this.timeout(120000);
      const sb = await breaker("ZZ SBT Hunger", 20);
      const base = chargeOf(sb).max;
      await atRank(sb, "hungering-steel", 2);
      await until(() => chargeOf(sb).max === base + 2, "the cap 2 higher at rank 2");
    });

    it("STOLEN WARD: Ward against a school equal to the Spellcharge of it held, to no more than the rank", async function () {
      this.timeout(120000);
      const sb = await breaker("ZZ SBT Stolen", 20, { "stolen-ward": 1 });
      const before = Number(sb.system.ward?.frost ?? 0);
      await charge(sb, "frost", 2);
      await until(() => Number(sb.system.ward?.frost ?? 0) === before + 1, "Ward 1 against Frost at rank 1");
      await atRank(sb, "stolen-ward", 2);
      await until(() => Number(sb.system.ward?.frost ?? 0) === before + 2, "Ward 2 at rank 2");
    });

    it("RELEASE THE HOARD: 3 Spellcharge of one school spent, the enemies within 10 feet on the card with damage of that school", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SBT Hoard", 20, { "release-the-hoard": 1 });
      const mage = await frostMage("ZZ SBT Hoard Mage");
      const far = await frostMage("ZZ SBT Hoard Far");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 900, y: 1000, side: "hostile" }, { actor: far, x: 1800, y: 1000, side: "hostile" }]);
      await charge(sb, "fire", 3);
      seam.setSpellbreakerPick(kind => (kind === "releaseTheHoard" ? "fire" : "none"));
      const { card } = await pressUse(sb, "Release the Hoard");
      const used = await card;
      assert.ok(used, "the Use posted its card");
      await until(() => held(sb, "fire") === 0, "the 3 Fire spent");
      const rows = used.flags[SCOPE].targets ?? [];
      assert.ok(rows.some(r => r.name === mage.name), "the near enemy is on the card");
      assert.notOk(rows.some(r => r.name === far.name), "the far one is not");
      assert.include(JSON.stringify(used.flags[SCOPE]), "\"fire\"", "the damage is Fire");
    });

    it("LEND THE CHARGE: Spellcharge spent for an ally's Ward of that school, the spend plus the rank", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SBT Lend", 20, { "lend-the-charge": 1 });
      const friend = await ally("ZZ SBT Lend Ally");
      // Out of a fight an ally is a Party member (`rules/distance.mjs#countsAsAlly`, D-658).
      for (const member of [sb, friend]) await member.setFlag(SCOPE, "party", true);
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: friend, x: 1100, y: 1000 }]);
      await charge(sb, "frost", 2);
      const before = Number(friend.system.ward?.frost ?? 0);
      seam.setSpellbreakerPick(kind => (kind === "lendTheCharge" ? "frost:2" : "none"));
      const ear = heard();
      try {
        const { card } = await pressUse(sb, "Lend the Charge", [tokenOf(friend)]);
        const used = await card;
        assert.ok(used, `the Use posted its card; heard: ${ear.said.join(" | ") || "nothing"}`);
        await untilSaid(() => held(sb, "frost") === 0, "the 2 Frost spent", ear, used);
        await untilSaid(() => Number(friend.system.ward?.frost ?? 0) === before + 3, "Ward 3 against Frost on the ally (2 spent + rank 1)", ear, used);
      } finally { ear.stop(); }
    });

    it("BASTION OF DALARAN: 8 Mana, the carrier on the Spellbreaker, and Ward 2 against every school at rank 2", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SBT Bastion", 20, { "bastion-of-dalaran": 2 });
      await sceneWith([{ actor: sb, x: 800, y: 1000 }]);
      const mana = manaOf(sb).value;
      const fire = Number(sb.system.ward?.fire ?? 0);
      const { card } = await pressUse(sb, "Bastion of Dalaran");
      assert.ok(await card, "the Use posted its card");
      await until(() => manaOf(sb).value === mana - 8, "8 Mana paid");
      await until(() => sb.effects.some(e => e.flags?.[SCOPE]?.sbBastion), "the Bastion's carrier");
      await until(() => Number(sb.system.ward?.fire ?? 0) === fire + 2, "Ward 2 against Fire");
    });

    it("SHIELD OF DALARAN: 12 Mana and a minute's carrier naming its 20 feet", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SBT Shield", 20, { "shield-of-dalaran": 1 });
      await sceneWith([{ actor: sb, x: 800, y: 1000 }]);
      const mana = manaOf(sb).value;
      const { card } = await pressUse(sb, "Shield of Dalaran");
      assert.ok(await card, "the Use posted its card");
      await until(() => manaOf(sb).value === mana - 12, "12 Mana paid");
      const carrier = await until(() => sb.effects.find(e => e.flags?.[SCOPE]?.sbShield), "the Shield's carrier");
      assert.equal(carrier.flags[SCOPE].sbShield.feet, 20, "the carrier names 20 feet");
    });

    it("BREAK THE CASTER: 4 Spellcharge, and a failed Spirit Test loses all its Power and is Silenced", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SBT Break", 20, { "break-the-caster": 1 });
      const mage = await frostMage("ZZ SBT Break Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 900, y: 1000, side: "hostile" }]);
      await charge(sb, "frost", 4);
      const ear = heard();
      try {
        const { card } = await pressUse(sb, "Break the Caster", [tokenOf(mage)]);
        const used = await card;
        assert.ok(used, `the Use posted its card; heard: ${ear.said.join(" | ") || "nothing"}`);
        await untilSaid(() => (chargeOf(sb).value ?? 0) === 0, "the 4 Spellcharge spent", ear, used);
        // The die stays pinned and the dialog skipped until the Test has landed: the Resist's handler awaits several
        // doors before it reaches the dialog, and a release before then opens a dialog that waits for ever.
        const { release } = await pressCard(used, 'button[data-action="resistTest"]', { face: 1 });
        try {
          await untilSaid(() => manaOf(mage).value === 0, "the Mage's Power gone", ear, used);
          await untilSaid(() => mage.statuses.has("silenced"), "the Mage Silenced", ear, used);
        } finally { await release(); }
      } finally { ear.stop(); }
    });

    it("SILENCING STRIKE: a hit spends 2 Spellcharge and a failed Spirit Test Silences the creature struck", async function () {
      this.timeout(240000);
      const sb = await breaker("ZZ SBT Silence", 20, { "silencing-strike": 1 });
      const mage = await frostMage("ZZ SBT Silence Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 900, y: 1000, side: "hostile" }]);
      await charge(sb, "arcane", 2);
      seam.setSpellbreakerPick(kind => (kind === "silencingStrike" ? "yes" : "none"));
      const feature = new Promise(res => { const id = Hooks.on("createChatMessage", m => { if (m.flags?.[SCOPE]?.kind === "feature" && m.speaker?.actor === sb.id) { Hooks.off("createChatMessage", id); made.push(m); res(m); } }); });
      const ear = heard();
      try {
        await attackFrom(sb, mage, 20);
        const used = await feature;
        assert.include(textOf(used), "Silencing Strike", "the talent's card");
        await untilSaid(() => held(sb, "arcane") === 0, "the 2 Spellcharge spent", ear, used);
        const { release } = await pressCard(used, 'button[data-action="resistTest"]', { face: 1 });
        try {
          await untilSaid(() => mage.statuses.has("silenced"), "the Mage Silenced", ear, used);
        } finally { await release(); }
      } finally { ear.stop(); }
    });

    it("NULL PRESENCE: an enemy within 10 feet pays 1 more Mana a rank for its spell", async function () {
      this.timeout(240000);
      const sb = await breaker("ZZ SBT Null", 20);
      const mage = await frostMage("ZZ SBT Null Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 900, y: 1000, side: "hostile" }]);
      seam.setSpellbreakerPick(() => "none");
      const spent = async () => {
        await fillMana(mage);
        const before = manaOf(mage).value;
        await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
        await settle();
        return before - manaOf(mage).value;
      };
      const at0 = await spent();
      await atRank(sb, "null-presence", 2);
      const at2 = await spent();
      assert.equal(at2 - at0, 2, `rank 2 cost ${at2}, rank 0 ${at0}`);
    });

    it("WARDING PRESENCE: an ally within 10 feet has Ward 1 against every school, the Spellbreaker none of its own", async function () {
      this.timeout(180000);
      const sb = await breaker("ZZ SBT Presence", 20, { "warding-presence": 1 });
      const friend = await ally("ZZ SBT Presence Ally");
      const before = Number(friend.system.ward?.shadow ?? 0);
      const own = Number(sb.system.ward?.shadow ?? 0);
      for (const member of [sb, friend]) await member.setFlag(SCOPE, "party", true);
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: friend, x: 900, y: 1000 }]);
      try {
        await until(() => Number(friend.system.ward?.shadow ?? 0) === before + 1, "Ward 1 against Shadow on the ally", 30000);
      } catch (err) {
        const { auraSourcesOf } = await import("../effects/auras.mjs");
        const sources = JSON.stringify(auraSourcesOf(sb) ?? []).slice(0, 1500);
        throw new Error(`${err.message}; the ally's Ward ${JSON.stringify(friend.system.ward)}; its effects: ${[...friend.effects].map(e => e.name).join(", ") || "none"}; the Spellbreaker's sources: ${sources}; taken: ${JSON.stringify((sb.takenTalents?.() ?? []).map(t => [t.identifier, t.taken]))}`);
      }
      assert.equal(Number(sb.system.ward?.shadow ?? 0), own, "nothing on the Spellbreaker (other than you)");
    });

    it("READY CATCH, MAGIC EATER and HARDENED BY MAGIC: a successful Siphon costs 1 less Mana, heals the tier and lays Ward 1", async function () {
      this.timeout(240000);
      const sb = await breaker("ZZ SBT Siphon", 20, { "ready-catch": 1, "magic-eater": 1, "hardened-by-magic": 1 });
      const mage = await frostMage("ZZ SBT Siphon Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }]);
      await sb.update({ "system.health.value": Math.max(1, health(sb) - 10) });
      const hp = health(sb);
      const frostWard = Number(sb.system.ward?.frost ?? 0);
      const card = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      const offer = await siphonOffer(sb, card);
      const mana = manaOf(sb).value;
      const posted = new Promise(res => { const id = Hooks.on("createChatMessage", m => { if (m.flags?.[SCOPE]?.siphoned?.by === sb.uuid) { Hooks.off("createChatMessage", id); made.push(m); res(m); } }); });
      const { release } = await pressCard(offer, 'button[data-sb-press="siphon"]', { face: 20 });
      const result = await posted;
      await release();
      assert.isTrue(result.flags[SCOPE].siphoned.passed, "the siphon succeeded");
      await until(() => manaOf(sb).value === mana - 1, "1 Mana paid (2 less Ready Catch's 1)");
      await until(() => health(sb) === hp + 1, "Frostbolt's tier 1 healed");
      await until(() => Number(sb.system.ward?.frost ?? 0) === frostWard + 1, "Ward 1 against Frost");
    });

    /* ------------------------------------------------------------------ */
    /*  SB-B2: one live case for each talent the Vitest held alone          */
    /* ------------------------------------------------------------------ */

    it("DEEP BURN: Feedback Strike burns 1 more Power a rank (2, 3 and 4 at ranks 1 to 3), and the card's Arcane is the Power lost", async function () {
      this.timeout(300000);
      const sb = await breaker("ZZ SBT Deep Burn", 4, { "deep-burn": 1 });
      const mage = await frostMage("ZZ SBT Deep Burn Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 900, y: 1000, side: "hostile" }]);
      await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      await until(() => mage.getFlag(SCOPE, "lastCast")?.school === "frost", "the cast recorded on the Mage");
      for (const rank of [1, 2, 3]) {
        await atRank(sb, "deep-burn", rank);
        await freshClaims(sb, "feedback-strike");
        await fillMana(mage);
        const before = manaOf(mage).value;
        const card = await attackFrom(sb, mage, 20);
        await until(() => manaOf(mage).value === before - (1 + rank), `Deep Burn rank ${rank}: ${1 + rank} Power burned`);
        assert.equal(partOf(card, "arcane")?.amount, 1 + rank, `Deep Burn rank ${rank}: 1 Arcane for each Power lost on the card`);
      }
    });

    it("MANA TAP: a Feedback Strike that burns Power gives the Spellbreaker 1 Mana a rank, said on the card", async function () {
      this.timeout(240000);
      const sb = await breaker("ZZ SBT Mana Tap", 4, { "mana-tap": 1 });
      const mage = await frostMage("ZZ SBT Mana Tap Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 900, y: 1000, side: "hostile" }]);
      await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      await until(() => mage.getFlag(SCOPE, "lastCast")?.school === "frost", "the cast recorded on the Mage");
      for (const rank of [1, 2]) {
        await atRank(sb, "mana-tap", rank);
        await freshClaims(sb, "feedback-strike");
        await fillMana(mage);
        await setMana(sb, 0);
        const card = await attackFrom(sb, mage, 20);
        await until(() => manaOf(sb).value === rank, `Mana Tap rank ${rank}: ${rank} Mana regained`);
        assert.include(textOf(card), game.i18n.format("AZEROTH.SbTalent.ManaTap", { name: sb.name, n: rank, talent: "Mana Tap" }), `Mana Tap rank ${rank}: the card says so`);
      }
    });

    it("OVERDRAW: a burn past the Power held empties it and deals Arcane equal to the tier plus the Spellcharge held before the hit", async function () {
      this.timeout(240000);
      const sb = await breaker("ZZ SBT Overdraw", 4, { "deep-burn": 1, overdraw: 1 });
      const mage = await frostMage("ZZ SBT Overdraw Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 900, y: 1000, side: "hostile" }]);
      await holdExactly(sb, "fire", 2);
      await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      await until(() => mage.getFlag(SCOPE, "lastCast")?.school === "frost", "the cast recorded on the Mage");
      await setMana(mage, 1);
      await freshClaims(sb, "feedback-strike");
      const tier = Number(sb.system.tier);
      const card = await attackFrom(sb, mage, 20);
      await until(() => manaOf(mage).value === 0, "Overdraw: the 1 Power held is all lost");
      const extra = tier + 2;
      assert.include(textOf(card), game.i18n.format("AZEROTH.SbTalent.Overdraw", { target: rowName(card), n: extra }), `Overdraw: ${extra} Arcane (tier ${tier} + 2 Spellcharge) said on the card`);
      assert.equal(partOf(card, "arcane")?.amount, 1 + extra, "the blow carries the 1 Power lost plus Overdraw's Arcane");
    });

    it("HUNT THE CASTER: 1 extra damage a rank against a creature that cast since your last turn, and none against one that did not", async function () {
      this.timeout(240000);
      const sb = await breaker("ZZ SBT Hunt", 4, { "hunt-the-caster": 1 });
      const mage = await frostMage("ZZ SBT Hunt Mage");
      const quiet = await frostMage("ZZ SBT Hunt Quiet");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 900, y: 1000, side: "hostile" }, { actor: quiet, x: 800, y: 1100, side: "hostile" }]);
      await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
      await until(() => mage.getFlag(SCOPE, "lastCast")?.school === "frost", "the cast recorded on the Mage");
      const first = await attackFrom(sb, mage, 20);
      assert.include(textOf(first), game.i18n.format("AZEROTH.SbTalent.Hunt", { n: 1, target: rowName(first) }), "rank 1: 1 extra damage, said on the card");
      await atRank(sb, "hunt-the-caster", 2);
      const second = await attackFrom(sb, mage, 20);
      assert.include(textOf(second), game.i18n.format("AZEROTH.SbTalent.Hunt", { n: 2, target: rowName(second) }), "rank 2: 2 extra damage, said on the card");
      assert.equal(mainOf(second) - mainOf(first), 1, `the blow's own share rose by 1 from rank 1 (${mainOf(first)}) to rank 2 (${mainOf(second)})`);
      const none = await attackFrom(sb, quiet, 20);
      assert.notInclude(textOf(none), "Hunt the Caster", "no extra damage against a creature that cast nothing");
    });

    it("TURNED MAGIC: Spellstrike deals 1 more damage a rank (3, 4 and 5 for one point at ranks 1 to 3)", async function () {
      this.timeout(300000);
      const sb = await breaker("ZZ SBT Turned", 4, { "turned-magic": 1 });
      const quiet = await frostMage("ZZ SBT Turned Target");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: quiet, x: 900, y: 1000, side: "hostile" }]);
      seam.setSpellbreakerPick((kind, options) => (kind === "spellstrike" ? (options.find(o => o.key === "fire:1")?.key ?? "none") : "none"));
      for (const rank of [1, 2, 3]) {
        await atRank(sb, "turned-magic", rank);
        await holdExactly(sb, "fire", 1);
        const card = await attackFrom(sb, quiet, 20);
        assert.equal(partOf(card, "fire")?.amount, 2 + rank, `Turned Magic rank ${rank}: one point of Fire deals ${2 + rank}`);
        await until(() => held(sb, "fire") === 0, "the Fire point spent");
      }
    });

    it("BRIMMING STEEL: Spellstrike may spend up to the tier plus the rank (1, 2 and 3 points at tier 1)", async function () {
      this.timeout(300000);
      const sb = await breaker("ZZ SBT Brimming", 1);
      const quiet = await frostMage("ZZ SBT Brimming Target");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: quiet, x: 900, y: 1000, side: "hostile" }]);
      assert.equal(Number(sb.system.tier), 1, "a level 1 Spellbreaker is tier 1");
      let offered = 0;
      seam.setSpellbreakerPick((kind, options) => {
        if (kind !== "spellstrike") return "none";
        const fire = options.filter(o => o.key.startsWith("fire:")).map(o => Number(o.key.split(":")[1]));
        offered = Math.max(0, ...fire);
        return offered ? `fire:${offered}` : "none";
      });
      for (const rank of [0, 1, 2]) {
        await atRank(sb, "brimming-steel", rank);
        await holdExactly(sb, "fire", 3);
        const card = await attackFrom(sb, quiet, 20);
        assert.equal(offered, 1 + rank, `Brimming Steel rank ${rank}: up to ${1 + rank} points offered`);
        assert.equal(partOf(card, "fire")?.amount, 2 * (1 + rank), `Brimming Steel rank ${rank}: ${1 + rank} points deal ${2 * (1 + rank)}`);
      }
    });

    it("TWIN SCHOOLS: one hit spends two schools, each meeting its own Ward; without the talent the second is never asked", async function () {
      this.timeout(300000);
      const sb = await breaker("ZZ SBT Twin", 5);
      const quiet = await frostMage("ZZ SBT Twin Target");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: quiet, x: 900, y: 1000, side: "hostile" }]);
      await wardOn(quiet, "fire", 3);
      const asked = [];
      // The first Spellstrike of the Attack takes Fire, its twin Frost; Extra Attack's second roll takes nothing.
      const answer = () => {
        let first = true;
        return (kind, options) => {
          asked.push(kind);
          if (kind === "spellstrike" && first) { first = false; return options.find(o => o.key === "fire:1")?.key ?? "none"; }
          if (kind === "spellstrikeTwin") return options.find(o => o.key === "frost:1")?.key ?? "none";
          return "none";
        };
      };
      await holdExactly(sb, "fire", 1);
      await holdExactly(sb, "frost", 1);
      seam.setSpellbreakerPick(answer());
      const plain = await attackFrom(sb, quiet, 20);
      assert.notInclude(asked, "spellstrikeTwin", "rank 0: no second school is asked");
      assert.isNull(partOf(plain, "frost"), "rank 0: no Frost on the blow");
      await atRank(sb, "twin-schools", 1);
      await holdExactly(sb, "fire", 1);
      await holdExactly(sb, "frost", 1);
      asked.length = 0;
      seam.setSpellbreakerPick(answer());
      const card = await attackFrom(sb, quiet, 20);
      assert.include(asked, "spellstrikeTwin", "Twin Schools asks for a second school");
      const fire = partOf(card, "fire");
      const frost = partOf(card, "frost");
      assert.deepEqual([fire?.amount, fire?.ward, fire?.damage], [2, 3, 0], "the Fire meets the creature's Ward 3 against Fire");
      assert.deepEqual([frost?.amount, frost?.ward, frost?.damage], [2, 0, 2], "the Frost meets its own Ward (none) and lands whole");
    });

    it("PIERCING RETURN: Spellstrike's damage ignores 1 Ward a rank (Ward 3 meets as 2, then 1)", async function () {
      this.timeout(240000);
      const sb = await breaker("ZZ SBT Piercing", 4, { "piercing-return": 1 });
      const quiet = await frostMage("ZZ SBT Piercing Target");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: quiet, x: 900, y: 1000, side: "hostile" }]);
      await wardOn(quiet, "fire", 3);
      seam.setSpellbreakerPick((kind, options) => (kind === "spellstrike" ? (options.find(o => o.key === "fire:1")?.key ?? "none") : "none"));
      for (const rank of [1, 2]) {
        await atRank(sb, "piercing-return", rank);
        await holdExactly(sb, "fire", 1);
        const fire = partOf(await attackFrom(sb, quiet, 20), "fire");
        assert.equal(fire?.ward, 3 - rank, `Piercing Return rank ${rank}: Ward ${3 - rank} met`);
        assert.equal(fire?.damage, Math.max(0, 2 - (3 - rank)), `Piercing Return rank ${rank}: ${Math.max(0, 2 - (3 - rank))} of the 2 lands`);
      }
    });

    it("EDGE OF NOTHING: Spellstrike ignores all Ward, and once a round ends one spell effect on the target for 1 Spellcharge of its school", async function () {
      this.timeout(240000);
      const sb = await breaker("ZZ SBT Edge", 4, { "edge-of-nothing": 1 });
      const quiet = await frostMage("ZZ SBT Edge Target");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: quiet, x: 900, y: 1000, side: "hostile" }]);
      await wardOn(quiet, "fire", 3);
      const first = await spellEffectOn(quiet, "ZZ Edge Glamour");
      seam.setSpellbreakerPick((kind, options) => (kind === "spellstrike" ? (options.find(o => o.key === "fire:1")?.key ?? "none")
        : kind === "edgeOfNothing" ? (options.find(o => o.key !== "none")?.key ?? "none") : "none"));
      await freshClaims(sb, "edge-of-nothing");
      await holdExactly(sb, "fire", 1);
      const frost = held(sb, "frost");
      const card = await attackFrom(sb, quiet, 20);
      const fire = partOf(card, "fire");
      assert.deepEqual([fire?.ward, fire?.damage], [0, 2], "the Fire meets no Ward at all");
      await until(() => !quiet.effects.has(first.id), "the spell's effect ended on the target");
      await until(() => held(sb, "frost") === frost + 1, "1 Frost Spellcharge, the effect's school");
      assert.include(textOf(card), game.i18n.format("AZEROTH.SbTalent.Edge.Done", { effect: first.name, target: rowName(card) }), "the card says so");
      // The same round: the Ward is still ignored, and the effect stays.
      const second = await spellEffectOn(quiet, "ZZ Edge Second");
      await holdExactly(sb, "fire", 1);
      const again = await attackFrom(sb, quiet, 20);
      assert.equal(partOf(again, "fire")?.ward, 0, "the Ward is ignored on every hit");
      assert.include(textOf(again), game.i18n.localize("AZEROTH.SbTalent.Edge.Used"), "a second end in the round is refused in words");
      assert.isTrue(quiet.effects.has(second.id), "and the second effect stands");
    });

    it("SPELL SNATCH: once a round a hit moves a spell effect from the creature to the Spellbreaker for 2 Mana, no Half-Action and no Test", async function () {
      this.timeout(240000);
      const sb = await breaker("ZZ SBT Snatch", 4, { "spell-snatch": 1 });
      const quiet = await frostMage("ZZ SBT Snatch Target");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: quiet, x: 900, y: 1000, side: "hostile" }]);
      const first = await spellEffectOn(quiet, "ZZ Snatched Glamour");
      seam.setSpellbreakerPick((kind, options) => (kind === "spellSnatch" ? (options.find(o => o.key !== "none")?.key ?? "none") : "none"));
      await freshClaims(sb, "spell-snatch");
      const mana = manaOf(sb).value;
      const card = await attackFrom(sb, quiet, 20);
      await until(() => sb.effects.some(e => e.name === first.name), "the effect moved to the Spellbreaker");
      assert.isFalse(quiet.effects.has(first.id), "and off the creature struck");
      await until(() => manaOf(sb).value === mana - 2, "Transference's 2 Mana paid");
      assert.include(textOf(card), game.i18n.format("AZEROTH.SbTalent.Snatch.Done", { effect: first.name, target: rowName(card), n: 2 }), "the card says so");
      const second = await spellEffectOn(quiet, "ZZ Snatched Second");
      const again = await attackFrom(sb, quiet, 20);
      assert.include(textOf(again), game.i18n.localize("AZEROTH.SbTalent.Snatch.Used"), "a second Snatch in the round is refused in words");
      assert.isTrue(quiet.effects.has(second.id), "the second effect stays where it is");
      assert.equal(manaOf(sb).value, mana - 2, "and nothing more is paid");
    });

    it("WEAVE READER: a cast within 60 feet is whispered with its school and tier; at rank 2 the Siphon's Casting Test takes a Boon against a school held", async function () {
      this.timeout(300000);
      const sb = await breaker("ZZ SBT Reader", 4, { "weave-reader": 1 });
      const far = await breaker("ZZ SBT Reader Far", 4, { "weave-reader": 1 });
      const mage = await frostMage("ZZ SBT Reader Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1800, y: 1000, side: "hostile" }, { actor: far, x: 3300, y: 1000 }]);
      await holdExactly(sb, "frost", 1);
      const readFor = async rank => {
        await fillMana(mage);
        await fillMana(sb);
        const card = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
        const cast = card.flags[SCOPE].cast ?? card.id;
        const whisper = await rowFor("sbReader", sb, r => r.cast === cast);
        assert.ok(whisper, `rank ${rank}: the cast within 60 feet is whispered`);
        assert.equal(whisper.flags[SCOPE].sbReader.rank, rank, `the whisper is rank ${rank}'s`);
        const words = textOf(whisper);
        assert.include(words, mage.name, "the whisper names the caster");
        assert.include(words, "tier 1", "and the spell's tier");
        assert.isNull(await rowFor("sbReader", far, r => r.cast === cast, 2500), "nothing is whispered 75 feet away");
        const offer = await siphonOffer(sb, card);
        const result = await siphonAt(sb, offer, 20);
        return result.rolls?.[0] ?? null;
      };
      const one = await readFor(1);
      assert.equal(Number(one?.options?.boons ?? 0), 0, "rank 1: no Boon on the Siphon's Test");
      await atRank(sb, "weave-reader", 2);
      const two = await readFor(2);
      assert.equal(Number(two?.options?.boons ?? 0), 1, "rank 2: a Boon on the Siphon's Test against a school held");
      assert.ok((two?.options?.provenance ?? []).some(p => p.formula === game.i18n.localize("AZEROTH.SbTalent.ReaderBoon")), "and the roll names Weave Reader");
    });

    it("RECOIL: a successful Siphon deals the caster Arcane equal to the tier a rank", async function () {
      this.timeout(300000);
      const sb = await breaker("ZZ SBT Recoil", 11, { recoil: 1 });
      const mage = await frostMage("ZZ SBT Recoil Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 1300, y: 1000, side: "hostile" }]);
      const tier = Number(sb.system.tier);
      for (const rank of [1, 2]) {
        await atRank(sb, "recoil", rank);
        await fillMana(mage);
        await fillMana(sb);
        const hp = health(mage);
        const card = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(sb)], face: 15 });
        const result = await siphonAt(sb, await siphonOffer(sb, card), 20);
        assert.isTrue(result.flags[SCOPE].siphoned.passed, `rank ${rank}: the siphon succeeded`);
        const n = recoilDamage(tier, rank);
        assert.equal(n, tier * rank, "the rule is the tier a rank");
        await until(() => health(mage) === hp - n, `Recoil rank ${rank}: the caster takes ${n} Arcane (tier ${tier})`);
        assert.include(textOf(result), game.i18n.format("AZEROTH.SbTalent.Recoil", { target: mage.name, n }), "the Siphon's card says so");
      }
    });

    it("CASTER'S PURSUIT: a caster within 30 feet draws a Reaction move toward it, half the Speed at rank 1 and the whole Speed at rank 2", async function () {
      this.timeout(240000);
      const near = await breaker("ZZ SBT Pursuit One", 4, { "casters-pursuit": 1 });
      const swift = await breaker("ZZ SBT Pursuit Two", 4, { "casters-pursuit": 2 });
      const far = await breaker("ZZ SBT Pursuit Far", 4, { "casters-pursuit": 1 });
      const mage = await frostMage("ZZ SBT Pursuit Mage");
      await sceneWith([{ actor: near, x: 800, y: 1000 }, { actor: mage, x: 1400, y: 1000, side: "hostile" }, { actor: swift, x: 2000, y: 1000 }, { actor: far, x: 2700, y: 1000 }]);
      const card = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(near)], face: 15 });
      const cast = card.flags[SCOPE].cast ?? card.id;
      const speed = Number(near.system.speed?.value ?? near.system.speed ?? 30);
      for (const [sb, rank, sign] of [[near, 1, 1], [swift, 2, -1]]) {
        const offer = await rowFor("pursuit", sb, r => r.cast === cast);
        assert.ok(offer, `rank ${rank}: the caster 30 feet away draws the offer`);
        const doc = tokenOf(sb).document;
        const x0 = doc.x;
        const feet = Math.min(pursuitFeet(speed, rank), 30 - 5);
        assert.equal(feet, rank === 1 ? 15 : 25, `rank ${rank}: ${rank === 1 ? "half the Speed" : "the whole Speed, stopping beside the caster"}`);
        const { release } = await pressCard(offer, 'button[data-sb-press="pursuit"]');
        try {
          await until(() => doc.x === x0 + sign * feet * 20, `${sb.name} moved ${feet} feet toward the caster`);
        } finally { await release(); }
      }
      assert.isNull(await rowFor("pursuit", far, r => r.cast === cast, 2500), "a Spellbreaker 65 feet away draws none");
    });

    it("BOUND THRALL: Control Magic reaches 60 feet with a Bane on the creature's Test, and at rank 2 keeping it costs no Spellcharge", async function () {
      this.timeout(420000);
      const sb = await breaker("ZZ SBT Thrall", 9);
      const owner = await frostMage("ZZ SBT Thrall Owner");
      const scene = await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: owner, x: 2600, y: 1000, side: "hostile" }]);
      const base = await makeNpc("Raptor");
      await base.update({ [`flags.${SCOPE}.summonedFrom`]: owner.uuid, "system.tier": 2 });
      const [doc] = await scene.createEmbeddedDocuments("Token", [await tokenData(base, { x: 1700, y: 1000, actorLink: false, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE })]);
      await until(() => tokenDrawn(doc.object), "the Raptor's token");
      // 45 feet: past Control Magic's own 30, inside Bound Thrall's 60.
      const ear = heard();
      let refusedAt = null;
      try {
        const mana = manaOf(sb).value;
        const { card } = await pressUse(sb, "Control Magic", [doc.object], 15);
        assert.isNull(await card, "rank 0: no card at 45 feet");
        // The Use's own range door refuses first (`AZEROTH.Range.Refused`, the feature's 30 feet),
        // before Control Magic's judgement is reached; either is the refusal in words.
        const words = [
          game.i18n.format("AZEROTH.Range.Refused", { target: doc.name, distance: 45, name: "Control Magic", feet: 30 }),
          game.i18n.format("AZEROTH.Spellbreaker.Control.Refuse.far", { feature: "Control Magic", feet: 30 })
        ];
        refusedAt = ear.said.find(s => words.some(w => s.includes(w)));
        assert.ok(refusedAt, `rank 0: refused in words at 30 feet; heard: ${ear.said.join(" | ")}`);
        assert.equal(manaOf(sb).value, mana, "and nothing spent");
      } finally { ear.stop(); }
      await atRank(sb, "bound-thrall", 1);
      // The Raptor fights too: a turn-keyed Charm on a creature OUT of the fight is ended by core at the first
      // advance of the world's clock (14.367 `ActiveEffect#isExpiryEvent`, *Outside of combat, treat any time
      // advancement as satisfying in-combat expiry events*), so the keep would find nothing to keep.
      const combat = await Combat.create({});
      made.push(combat);
      await combat.activate();
      await combat.createEmbeddedDocuments("Combatant", [
        ...[sb, owner].map(a => ({ actorId: a.id, sceneId: scene.id, tokenId: tokenOf(a)?.id })),
        { actorId: base.id, sceneId: scene.id, tokenId: doc.id }
      ]);
      const started = untilHook("combatTurnChange", 60000, c => c.id === combat.id);
      await combat.startCombat();
      await started;
      await until(() => combat.combatants.every(c => c.getFlag(SCOPE, "budget") !== undefined), "every combatant's budget", 30000);
      await viewFight(combat);
      if (combat.combatant?.actor?.id !== sb.id) await nextTurnUntil(sb, combat);
      const { card } = await pressUse(sb, "Control Magic", [doc.object], 15);
      const used = await card;
      assert.ok(used, "rank 1: the Use reaches 45 feet");
      const rolled = untilHook("createChatMessage", 30000, m => m.flags?.[SCOPE]?.kind === "resilience").then(([m]) => { made.push(m); return m; });
      const { release } = await pressCard(used, 'button[data-action="resistTest"]', { face: 1 });
      let test;
      try {
        test = await rolled;
        await until(() => doc.actor.statuses.has("charmed"), "the Raptor Charmed");
      } finally { await release(); }
      assert.equal(Number(test.rolls?.[0]?.options?.banes ?? 0), 1, "the creature's Spirit Test carries Bound Thrall's Bane");
      await until(() => sb.getFlag(SCOPE, "controlMagic")?.creatureUuid === doc.actor.uuid, "the Spellbreaker's Control Magic record");
      // The keep is offered at the start of the Spellbreaker's next turn; it holds no Spellcharge.
      if (combat.combatant?.actor?.id === sb.id) await nextTurnUntil(owner, combat);
      const since = Date.now();
      await nextTurnUntil(sb, combat);
      const keep = await until(() => game.messages.contents.find(m => m.flags?.[SCOPE]?.keep?.by === sb.uuid && m.timestamp >= since - 1000) ?? null, "the keep's card", 20000);
      assert.equal(chargeOf(sb).value ?? 0, 0, "the Spellbreaker holds no Spellcharge");
      const ear2 = heard();
      try {
        const one = await pressCard(keep, 'button[data-sb-press="keep"]');
        await one.release();
        await untilSaid(() => ear2.said.some(s => s.includes(game.i18n.format("AZEROTH.Spellbreaker.Control.Keep.Refuse.short", { n: 1 }))), "rank 1: the keep refused for want of 1 Spellcharge", ear2);
        await atRank(sb, "bound-thrall", 2);
        const two = await pressCard(keep, 'button[data-sb-press="keep"]');
        await two.release();
        await untilSaid(() => ear2.said.some(s => s.includes(game.i18n.format("AZEROTH.Spellbreaker.Control.Keep.Kept", { target: doc.actor.name, name: sb.name }))), "rank 2: kept with no Spellcharge", ear2);
        // **FIX-2, R2 m11**: the keep is claimed on the card, so the same card keeps the creature once.
        assert.isTrue(Boolean(game.messages.get(keep.id)?.flags?.[SCOPE]?.pressed?.keep), "the press is recorded on the card");
        const three = await pressCard(keep, 'button[data-sb-press="keep"]');
        await three.release();
        await untilSaid(() => ear2.said.some(s => s.includes(game.i18n.format("AZEROTH.TalentLine.Pressed", { name: game.i18n.localize("AZEROTH.Spellbreaker.Control.Keep.Press") }))), "a second keep from the same card refused", ear2);
      } finally { ear2.stop(); }
      assert.isTrue(doc.actor.statuses.has("charmed"), "the Raptor stays Charmed");
    });

    it("STEP INTO THE SPELL: a spell aimed at one ally within 10 feet (20 at rank 2) can be Siphoned; the Spellbreaker becomes its target and the ally is spared", async function () {
      this.timeout(300000);
      const sb = await breaker("ZZ SBT Step", 4, { "step-into-the-spell": 1 });
      const friend = await ally("ZZ SBT Step Ally");
      const mage = await frostMage("ZZ SBT Step Mage");
      for (const member of [sb, friend]) await member.setFlag(SCOPE, "party", true);
      // The ally 15 feet from the Spellbreaker: past rank 1's 10, inside rank 2's 20.
      await sceneWith([{ actor: friend, x: 1000, y: 1000 }, { actor: sb, x: 1300, y: 1000 }, { actor: mage, x: 1700, y: 1000, side: "hostile" }]);
      const first = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(friend)], face: 15 });
      assert.isNull(await rowFor("siphon", sb, r => r.spellMessageId === first.id, 3000), "rank 1: no Siphon for an ally 15 feet away");
      await atRank(sb, "step-into-the-spell", 2);
      await fillMana(mage);
      const card = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(friend)], face: 15 });
      const offer = await rowFor("siphon", sb, r => r.spellMessageId === card.id);
      assert.ok(offer, "rank 2: the Siphon is offered for the ally");
      assert.equal(offer.flags[SCOPE].siphon.step, friend.uuid, "the row names the ally stepped for");
      const result = await siphonAt(sb, offer, 20);
      assert.isTrue(result.flags[SCOPE].siphoned.passed, "the siphon succeeded");
      await until(() => card.flags[SCOPE].targets?.[0]?.sbSteppedFor === friend.uuid, "the spell card's row now names the Spellbreaker");
      const hp = [health(friend), health(sb)];
      const { release } = await pressCard(card, 'button[data-action="applyDamage"][data-target-index="0"]');
      await release();
      await settle();
      await new Promise(r => setTimeout(r, 1500));
      assert.deepEqual([health(friend), health(sb)], hp, "the siphoned spell lands on nobody: the ally spared, the Spellbreaker's Siphon held");
    });

    it("BRACED AGAINST MAGIC: a spell the Step turned on the Spellbreaker deals 2 less damage a rank", async function () {
      this.timeout(300000);
      const sb = await breaker("ZZ SBT Braced", 4, { "step-into-the-spell": 2, "braced-against-magic": 1 });
      const friend = await ally("ZZ SBT Braced Ally");
      const mage = await frostMage("ZZ SBT Braced Mage");
      for (const member of [sb, friend]) await member.setFlag(SCOPE, "party", true);
      await sceneWith([{ actor: friend, x: 1000, y: 1000 }, { actor: sb, x: 1300, y: 1000 }, { actor: mage, x: 1700, y: 1000, side: "hostile" }]);
      const landed = {};
      for (const rank of [1, 2]) {
        await atRank(sb, "braced-against-magic", rank);
        await fillMana(mage);
        await fillMana(sb);
        const card = await castFromSheet(mage, "Frostbolt", { targets: [tokenOf(friend)], face: 15 });
        const offer = await rowFor("siphon", sb, r => r.spellMessageId === card.id);
        assert.ok(offer, `rank ${rank}: the Step's Siphon is offered`);
        const result = await siphonAt(sb, offer, 1);
        assert.isFalse(result.flags[SCOPE].siphoned.passed, `rank ${rank}: the siphon failed, so the spell lands on the Spellbreaker`);
        const row = await until(() => (card.flags[SCOPE].targets?.[0]?.sbSteppedFor === friend.uuid ? card.flags[SCOPE].targets[0] : null), "the row turned on the Spellbreaker");
        assert.equal(row.sbBraced, 2 * rank, `rank ${rank}: ${2 * rank} less`);
        landed[rank] = Number(row.damage);
        const hp = [health(friend), health(sb)];
        const { release } = await pressCard(card, 'button[data-action="applyDamage"][data-target-index="0"]');
        try {
          if (landed[rank] > 0) await until(() => health(sb) === hp[1] - landed[rank], `the Spellbreaker takes the row's ${landed[rank]}`);
        } finally { await release(); }
        await new Promise(r => setTimeout(r, 750));
        assert.equal(health(friend), hp[0], "the ally takes nothing");
        assert.equal(health(sb), hp[1] - landed[rank], `the Spellbreaker takes exactly the row's ${landed[rank]}`);
      }
      assert.equal(landed[2], Math.max(0, landed[1] - 2), `rank 2 lands 2 less than rank 1 (${landed[1]} then ${landed[2]})`);
    });

    it("ANSWERING WARD: the Reaction gives an ally within 30 feet a Boon on its Test against a spell; at rank 2 a success gives 1 Spellcharge of the school", async function () {
      this.timeout(360000);
      const sb = await breaker("ZZ SBT Answer", 4, { "answering-ward": 1 });
      const friend = await ally("ZZ SBT Answer Ally");
      const warlock = await fearWarlock("ZZ SBT Answer Warlock");
      for (const member of [sb, friend]) await member.setFlag(SCOPE, "party", true);
      await sceneWith([{ actor: friend, x: 1000, y: 1000 }, { actor: sb, x: 1100, y: 1000 }, { actor: warlock, x: 1500, y: 1000, side: "hostile" }]);
      const fearAt = async () => {
        await fillMana(warlock);
        const card = await castFromSheet(warlock, "Fear", { targets: [tokenOf(friend)], face: 20 });
        assert.notEqual(card.flags[SCOPE].success, false, "Fear went off");
        return card;
      };
      // Unanswered: the ally's own Boons.
      const plainCard = await fearAt();
      assert.ok(await rowFor("answer", sb, r => r.spellMessageId === plainCard.id), "the offer is posted for the ally named");
      const plain = Number((await resist(plainCard, 0, 20)).rolls?.[0]?.options?.boons ?? 0);
      const answered = async rank => {
        const card = await fearAt();
        const offer = await rowFor("answer", sb, r => r.spellMessageId === card.id);
        const { release } = await pressCard(offer, `button[data-sb-press="answer"][data-sb-ally="${friend.uuid}"]`);
        try { await until(() => friend.getFlag(SCOPE, "sbAnswered")?.[card.id], `rank ${rank}: the Boon marked on the ally`); } finally { await release(); }
        const shadow = held(sb, "shadow");
        const test = await resist(card, 0, 20);
        assert.equal(Number(test.rolls?.[0]?.options?.boons ?? 0), plain + 1, `rank ${rank}: one Boon more than unanswered`);
        await until(() => !friend.getFlag(SCOPE, "sbAnswered")?.[card.id], "the Boon spent by the Test");
        return { shadow, after: () => held(sb, "shadow") };
      };
      const one = await answered(1);
      await new Promise(r => setTimeout(r, 1000));
      assert.equal(one.after(), one.shadow, "rank 1: no Spellcharge for the success");
      await atRank(sb, "answering-ward", 2);
      const two = await answered(2);
      await until(() => two.after() === two.shadow + 1, "rank 2: 1 Shadow Spellcharge, the spell's school, for the success");
    });

    it("SPELLPROOF MIND: a Boon on Resilience Tests against spells; at rank 2 a failed Test against Fear does not make the Spellbreaker Frightened", async function () {
      this.timeout(360000);
      const sb = await breaker("ZZ SBT Spellproof", 4);
      const friend = await ally("ZZ SBT Spellproof Ally");
      const warlock = await fearWarlock("ZZ SBT Spellproof Warlock");
      await sceneWith([{ actor: sb, x: 1000, y: 1000 }, { actor: friend, x: 1000, y: 1200 }, { actor: warlock, x: 1300, y: 1000, side: "hostile" }]);
      const fearAt = async target => {
        await fillMana(warlock);
        return castFromSheet(warlock, "Fear", { targets: [tokenOf(target)], face: 20 });
      };
      const boonsAt = async rank => {
        await atRank(sb, "spellproof-mind", rank);
        return Number((await resist(await fearAt(sb), 0, 20)).rolls?.[0]?.options?.boons ?? 0);
      };
      const at0 = await boonsAt(0);
      assert.equal(await boonsAt(1), at0 + 1, "rank 1: a Boon on the Test against a spell");
      await atRank(sb, "spellproof-mind", 2);
      const ear = heard();
      try {
        const test = await resist(await fearAt(sb), 0, 1);
        assert.isFalse(test.rolls?.[0]?.outcome?.success ?? false, "the Test failed");
        await untilSaid(() => ear.said.some(s => s.includes("Spellproof Mind") && s.includes(sb.name)), "rank 2: the refusal said in words", ear);
      } finally { ear.stop(); }
      await new Promise(r => setTimeout(r, 750));
      assert.isFalse(sb.statuses.has("frightened"), "rank 2: the spell did not make the Spellbreaker Frightened");
      // The door lands for anyone else: the same failure Frightens the ally.
      await resist(await fearAt(friend), 0, 1);
      await until(() => friend.statuses.has("frightened"), "the ally without the talent is Frightened");
    });

    it("DEAD ZONE: an enemy within 10 feet of the Spellbreaker casts with a Bane, an automatic line on its own dialog", async function () {
      this.timeout(240000);
      const sb = await breaker("ZZ SBT Dead Zone", 4);
      const mage = await frostMage("ZZ SBT Dead Zone Mage");
      await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 900, y: 1000, side: "hostile" }]);
      const read = el => {
        const box = el.querySelector('input[name="line-sbDeadZone"]');
        return box ? { checked: box.checked, words: box.closest("label")?.textContent?.replace(/\s+/g, " ") ?? "" } : null;
      };
      await fillMana(mage);
      const plain = await castInspecting(mage, "Frostbolt", { targets: [tokenOf(sb)], inspect: read });
      assert.isNull(plain.seen, "rank 0: no Dead Zone line");
      await atRank(sb, "dead-zone", 1);
      await fillMana(mage);
      const zone = await castInspecting(mage, "Frostbolt", { targets: [tokenOf(sb)], inspect: read });
      assert.ok(zone.seen?.checked, "rank 1: the Dead Zone line is drawn, automatic and ticked");
      assert.include(zone.seen.words, "Dead Zone", "and named");
      assert.equal(Number(castingRoll(zone.card)?.options?.banes ?? 0), Number(castingRoll(plain.card)?.options?.banes ?? 0) + 1, "the Casting Test carries one Bane more");
    });

    it("DEEP WARDS: Quick Ward's Ward rises by 1 a rank", async function () {
      this.timeout(300000);
      const sb = await castingBreaker("ZZ SBT Deep Wards", 1, ["Quick Ward"]);
      const mage = await frostMage("ZZ SBT Deep Wards Mage");
      const friend = await creature("Bandit", "SBT Deep Wards Ally", { hp: 60 });
      await sceneWith([{ actor: sb, x: 1000, y: 1000 }, { actor: friend, x: 1100, y: 1000 }, { actor: mage, x: 1500, y: 1000, side: "hostile" }]);
      const amounts = [];
      for (const rank of [0, 1, 2]) {
        await atRank(sb, "deep-wards", rank);
        await bankMana(sb);
        await bankMana(mage);
        for (const e of friend.effects.filter(x => x.flags?.[SCOPE]?.[SPELL_WARD_FLAG])) await e.delete();
        const bolt = await castOk(mage, "Frostbolt", { targets: [friend] });
        await castOk(sb, "Quick Ward", { targets: [friend] });
        const laid = await until(() => friend.effects.find(e => e.flags?.[SCOPE]?.[SPELL_WARD_FLAG]?.messageId === bolt.id), `rank ${rank}: Quick Ward on the ally`);
        amounts.push(Number(laid.flags[SCOPE][SPELL_WARD_FLAG].amount));
      }
      assert.deepEqual(amounts, [amounts[0], amounts[0] + 1, amounts[0] + 2], `Quick Ward's Ward at ranks 0, 1 and 2: ${amounts.join(", ")}`);
    });

    it("ANCHOR THE CIRCLE and DEEP WARDS: Ley Circle centred on the Spellbreaker moves with it, and at Deep Wards rank 2 its Ward is 4", async function () {
      this.timeout(300000);
      const sb = await castingBreaker("ZZ SBT Anchor", 5, ["Ley Circle"], { "anchor-the-circle": 1, "deep-wards": 2 });
      await sceneWith([{ actor: sb, x: 1000, y: 1000 }]);
      const before = Number(sb.system.ward?.frost ?? 0);
      const asked = [];
      seam.setSpellbreakerPick((kind, options) => { asked.push(kind); return kind === "anchorTheCircle" ? "self" : "none"; });
      const card = await castOk(sb, "Ley Circle", { steps: [choose("Frost")] });
      const created = untilHook("createRegion", 30000);
      const { release } = await pressCard(card, 'button[data-action="placeArea"]');
      let region;
      try { [region] = await created; } finally { await release(); }
      assert.include(asked, "anchorTheCircle", "Anchor the Circle asks where the circle stands");
      const token = tokenOf(sb).document;
      assert.equal(region.attachment?.token?.id ?? region._source?.attachment?.token, token.id, "the circle is attached to the Spellbreaker's token");
      await until(() => Number(sb.system.ward?.frost ?? 0) === before + 4, "Ward 4 against Frost inside (the circle's 2 and Deep Wards' 2)", 20000);
      const x0 = region.shapes?.[0]?.x;
      const to = { x: token.x + 300, y: token.y };
      await token.move(to);
      await until(() => token.x === to.x, "the Spellbreaker moved 15 feet");
      await until(() => region.shapes?.[0]?.x === x0 + 300, "the circle moved with it");
      await settle();
      await until(() => Number(sb.system.ward?.frost ?? 0) === before + 4, "and the Ward stands where it now is");
    });

    it("THE TALENTS' PICTURES: each of the six talent Uses plays its cue with an effect step and a sound step, read back through the recorder", async function () {
      this.timeout(420000);
      const { ANIMATIONS_SETTING, ANIMATION_LOOPS_SETTING, ANIMATION_SOUNDS_SETTING } = await import("../settings.mjs");
      const keep = {};
      for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) {
        keep[key] = game.settings.get(SCOPE, key);
        await game.settings.set(SCOPE, key, true);
      }
      keep.photosensitive = game.settings.get("core", "photosensitiveMode");
      if (keep.photosensitive) await game.settings.set("core", "photosensitiveMode", false);
      const spy = new RecordingPlayer();
      const director = game.system.azeroth.animations.director;
      const previous = director.setPlayer(spy);
      try {
        const ids = ["silencing-strike", "break-the-caster", "release-the-hoard", "lend-the-charge", "bastion-of-dalaran", "shield-of-dalaran"];
        const sb = await breaker("ZZ SBT Pictures", 20, Object.fromEntries(ids.map(id => [id, 1])));
        const friend = await ally("ZZ SBT Pictures Ally");
        const mage = await frostMage("ZZ SBT Pictures Mage");
        for (const member of [sb, friend]) await member.setFlag(SCOPE, "party", true);
        await sceneWith([{ actor: sb, x: 800, y: 1000 }, { actor: mage, x: 900, y: 1000, side: "hostile" }, { actor: friend, x: 800, y: 1200 }]);
        const start = Date.now();
        while (Date.now() - start < 8000) {
          const state = animationAvailability();
          if (state.ok || !["unsettled", "noCanvas"].includes(state.reason)) break;
          await new Promise(r => setTimeout(r, 100));
        }
        const availability = animationAvailability();
        if (!availability.ok) this.skip(`the animation libraries are not active here (${availability.reason}): the read-back is the Vitest's alone`);
        seam.setSpellbreakerPick(kind => ({ releaseTheHoard: "fire", lendTheCharge: "frost:2", silencingStrike: "yes" })[kind] ?? "none");
        const press = async (name, targets = []) => { await fillMana(sb); const { card } = await pressUse(sb, name, targets); assert.ok(await card, `${name} posted its card`); };
        await press("Bastion of Dalaran");
        await press("Shield of Dalaran");
        await holdExactly(sb, "fire", 3);
        await press("Release the Hoard");
        await holdExactly(sb, "frost", 2);
        await press("Lend the Charge", [tokenOf(friend)]);
        await holdExactly(sb, "arcane", 4);
        await press("Break the Caster", [tokenOf(mage)]);
        await holdExactly(sb, "arcane", 2);
        const silence = untilHook("createChatMessage", 60000, m => m.flags?.[SCOPE]?.kind === "feature" && m.speaker?.actor === sb.id).then(([m]) => { made.push(m); return m; });
        await attackFrom(sb, mage, 20);
        assert.include(textOf(await silence), "Silencing Strike", "Silencing Strike's card");
        await new Promise(r => setTimeout(r, 2000));
        for (const id of ids) {
          const mine = spy.cues.filter(c => c.record?.identifier === id && (c.record?.trigger ?? "use") === "use");
          const skips = spy.skips.filter(s => s.record?.identifier === id).map(s => s.skip);
          assert.ok(mine.length > 0, `${id}: a cue keyed to the talent (skips: ${skips.join(", ") || "none"})`);
          const steps = mine.flatMap(c => c.steps);
          assert.ok(steps.some(s => s.kind === "effect"), `${id}: an effect step`);
          assert.ok(steps.some(s => s.kind === "sound"), `${id}: a sound step`);
          if (globalThis.Sequencer?.Database?.entryExists) {
            for (const s of steps) assert.ok(Sequencer.Database.entryExists(s.asset), `${id}: ${s.asset} is in the running database`);
          }
        }
      } finally {
        director.setPlayer(previous);
        if (keep.photosensitive) await game.settings.set("core", "photosensitiveMode", true);
        for (const key of [ANIMATIONS_SETTING, ANIMATION_SOUNDS_SETTING, ANIMATION_LOOPS_SETTING]) await game.settings.set(SCOPE, key, keep[key]);
      }
    });
  });
}
