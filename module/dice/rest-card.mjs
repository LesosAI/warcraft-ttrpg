/**
 * The rest card (D-623): who rested and what came back. No buttons - a rest
 * has nothing left to decide once it is taken.
 */

import { AZEROTH } from "../config.mjs";
import { spanWords } from "../effects/world-clock.mjs";

const { renderTemplate } = foundry.applications.handlebars;

export const REST_TEMPLATE = "systems/azeroth-rpg/templates/chat/rest-card.hbs";

/**
 * @param {object} o
 * @param {Actor} o.actor
 * @param {"short"|"long"} o.kind
 * @param {object[]} [o.gains]      From `rules/rest.mjs`.
 * @param {string[]} [o.restored]   Names whose uses came back.
 * @param {number} [o.cleared]      Sundered effects removed.
 * @param {boolean} [o.diseased]
 * @param {number|null} [o.count]   Short Rests since the last Long Rest.
 * @param {string|null} [o.ate]     The food spent on this rest (D-733).
 * @param {string|null} [o.drank]   The drink spent on this rest (D-733).
 */
/** A signed amount for a card line: `+3`, `−1`. */
const signed = n => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);

/**
 * **THE SHORT REST'S OWN RECOVERY, IN ITS PARTS** (05 §16, 08 §12; D-2178; the plan: *"The card shows
 * three lines, Tier, Food and Constitution ×N, so the quality term is visible"*). A short rest's
 * `health` gain carries `tier`, `con` and `multiplier` (`rules/rest.mjs#shortRest`): where the two
 * terms are exactly what moved, the card prints them as two lines, *Tier* and *Constitution ×N*
 * (plain *Constitution* where nothing eaten carried a quality); the food's own Health and the hot
 * meal's tier again follow on their own lines. **THE LINES ADD UP TO WHAT MOVED**: where the
 * maximum swallowed part of it, the card prints the one Health line that did move and says in words
 * what the two terms were. A Long Rest's gain carries no parts and prints its Health line as before.
 */
function healthLines(g, flags) {
  const health = { label: game.i18n.localize("AZEROTH.Rest.Health"), value: `+${g.amount}` };
  if (!Number.isFinite(g.tier) || !Number.isFinite(g.con)) return [health];
  const hasQuality = g.multiplier !== null && g.multiplier !== undefined;
  const conLabel = hasQuality
    ? game.i18n.format("AZEROTH.Rest.ConTag", { m: g.multiplier })
    : game.i18n.localize("AZEROTH.Rest.Constitution");
  if (g.tier + g.con !== g.amount) {
    flags.push(game.i18n.format("AZEROTH.Rest.HealthCapped", { tier: g.tier, con: signed(g.con), label: conLabel }));
    return [health];
  }
  const out = [{ label: game.i18n.localize("AZEROTH.Rest.Tier"), value: `+${g.tier}` }];
  // A food's quality is said even where it gives nothing (Constitution +1 at ×0.5 is 0), so the
  // reader sees why; with no quality and no modifier the line is noise and is left off.
  if (hasQuality || g.con !== 0) out.push({ label: conLabel, value: signed(g.con) });
  return out;
}

/** The words for each line an Epic provision's rider puts on the card (`rules/provision-riders.mjs#riderLines`). */
const RIDER_CARD = Object.freeze({
  tempHealth: "AZEROTH.ProvisionRider.Card.TempHealth",
  fatigue: "AZEROTH.ProvisionRider.Card.Fatigue",
  fatigueNone: "AZEROTH.ProvisionRider.Card.FatigueNone",
  ward: "AZEROTH.ProvisionRider.Card.Ward",
  cold: "AZEROTH.ProvisionRider.Card.Cold",
  spellpower: "AZEROTH.ProvisionRider.Card.Spellpower",
  boonResilience: "AZEROTH.ProvisionRider.Card.BoonResilience",
  boonCasting: "AZEROTH.ProvisionRider.Card.BoonCasting",
  nextSpell: "AZEROTH.ProvisionRider.Card.NextSpell",
  table: "AZEROTH.ProvisionRider.Card.Table"
});

function riderLine(g) {
  const school = g.school && AZEROTH.schools[g.school] ? game.i18n.localize(AZEROTH.schools[g.school]) : "";
  const resilience = g.resilience && AZEROTH.resiliences?.[g.resilience] ? game.i18n.localize(AZEROTH.resiliences[g.resilience]) : "";
  return game.i18n.format(RIDER_CARD[g.code] ?? RIDER_CARD.table, {
    name: g.name ?? "", n: g.n ?? 0, school, resilience, span: g.seconds ? spanWords(g.seconds) : "", text: g.text ?? ""
  });
}

export async function restCard({
  actor, kind, gains = [], restored = [], cleared = 0, diseased = false, count = null,
  ate = null, drank = null, blood = null
}) {
  const lines = [];
  // What was NOT recovered, and why (D-733). A rest that gives nothing back
  // has to say which half was missing, or it reads as a broken button.
  const flags = [];
  // **WHERE A SAN'LAYN'S BLOOD CAME FROM** (02 §5; D-1141, D-1143): the feedings since the last
  // rest, a living source the GM approved (the line the window ticks, printed for the GM), and the
  // vials drunk. `bloodLines` is what the card prints beside *Ate* and *Drank*.
  const bloodLines = [];
  if (blood?.met) {
    if (blood.since > 0) bloodLines.push(game.i18n.format("AZEROTH.Rest.BloodSince", { n: blood.since }));
    if (blood.fresh > 0) bloodLines.push(game.i18n.format("AZEROTH.Rest.BloodFresh", { n: blood.fresh }));
    if (blood.vials?.length) bloodLines.push(game.i18n.format("AZEROTH.Rest.BloodVials", { names: blood.vials.join(", ") }));
    if (!bloodLines.length && blood.needed === 0) bloodLines.push(game.i18n.localize("AZEROTH.Rest.BloodNoneNeeded"));
  }
  for (const g of gains) {
    if (g.kind === "health") lines.push(...healthLines(g, flags));
    // 08 \u00a712's hot meal and feast: *Health equal to your tier again*, beside
    // the Health it was added to.
    else if (g.kind === "tierAgain") lines.push({ label: game.i18n.localize("AZEROTH.Rest.TierAgain"), value: `+${g.amount}` });
    // The food's Health off 08 §12's table by its price (D-2177; it retired the food's tier), on its own line.
    else if (g.kind === "food") lines.push({ label: game.i18n.localize("AZEROTH.Rest.Food"), value: `+${g.amount}` });
    else if (g.kind === "pool") lines.push({ label: game.i18n.localize(AZEROTH.poolTypes[g.name] ?? g.name), value: `+${g.amount}` });
    else if (g.kind === "fatigue") lines.push({ label: game.i18n.localize("AZEROTH.Rest.Fatigue"), value: `\u2212${Math.abs(g.amount)}` });
    else if (g.kind === "noFood") flags.push(game.i18n.localize("AZEROTH.Rest.NoFood"));
    else if (g.kind === "noDrink") flags.push(game.i18n.localize("AZEROTH.Rest.NoDrink"));
    // A pool no rest refills (the Sovereign's Vitae: *"Feeding only"*, R9), said so the rest does not
    // read as a pool forgotten.
    else if (g.kind === "noRefill") flags.push(game.i18n.format("AZEROTH.Rest.NoRefill", { pool: game.i18n.localize(AZEROTH.poolTypes[g.name] ?? g.name) }));
    // What a talent added to the Mana line above (04's Light's Reserve, D-772),
    // said beside it so the number reads as what it is.
    else if (g.kind === "talentMana") flags.push(game.i18n.format("AZEROTH.Rest.TalentMana", { name: g.name ?? "", n: g.amount ?? 0 }));
    // Sand empties when a rest finishes (D-848), and the card says how much went.
    else if (g.kind === "sandEmptied") lines.push({ label: game.i18n.localize("AZEROTH.Pool.Sand"), value: `\u2212${Math.abs(g.amount)}` });
    // Runic Power empties when a Long Rest finishes, and only then (D-943).
    else if (g.kind === "runicPowerEmptied") lines.push({ label: game.i18n.localize("AZEROTH.Pool.RunicPower"), value: `\u2212${Math.abs(g.amount)}` });
    // Hatred empties when a Short or Long Rest finishes (the Demon Hunter plan's R2), and the Fel it
    // gave is said beside it; the Fel's own card follows from the unresisted door.
    else if (g.kind === "hatredEmptied") lines.push({ label: game.i18n.localize("AZEROTH.Pool.Hatred"), value: `\u2212${Math.abs(g.amount)}` });
    // Valor, Murmur and Spellcharge empty when a Short or Long Rest finishes (D-2253 to D-2255).
    else if (g.kind === "valorEmptied") lines.push({ label: game.i18n.localize("AZEROTH.Pool.Valor"), value: `−${Math.abs(g.amount)}` });
    else if (g.kind === "murmurEmptied") lines.push({ label: game.i18n.localize("AZEROTH.Pool.Murmur"), value: `−${Math.abs(g.amount)}` });
    else if (g.kind === "spellchargeEmptied") lines.push({ label: game.i18n.localize("AZEROTH.Pool.Spellcharge"), value: `−${Math.abs(g.amount)}` });
    else if (g.kind === "hatredFel") flags.push(game.i18n.format("AZEROTH.Rest.HatredFel", { n: g.held ?? 0, fel: g.fel ?? 0 }));
    // 02's Blessing (the class adjustment pass, D-2227): Wisdom's Mana or Power at a Short Rest, and the
    // blessings a Paladin's Long Rest ended - or could not reach, with no GM to write them.
    else if (g.kind === "blessingWisdom") flags.push(game.i18n.format("AZEROTH.Rest.BlessingWisdom", { name: g.name ?? "", n: g.amount ?? 0, pool: game.i18n.localize(AZEROTH.poolTypes[g.pool] ?? g.pool ?? "") }));
    else if (g.kind === "blessingsEnded") flags.push(game.i18n.format("AZEROTH.Rest.BlessingsEnded", { n: g.amount ?? 0 }));
    else if (g.kind === "blessingsStranded") flags.push(game.i18n.localize("AZEROTH.Rest.BlessingsStranded"));
    // A character who does not eat or drink recovered with neither (D-946), said so the
    // rest does not read as a meal forgotten.
    else if (g.kind === "needsNoFood") flags.push(game.i18n.localize("AZEROTH.Rest.NeedsNoFood"));
    // The runes a Long Rest refilled (D-943).
    else if (g.kind === "runesRefilled") lines.push({ label: game.i18n.localize("AZEROTH.Pool.Runes"), value: `+${g.amount}` });
    // And the inscription window the rest opened (D-950), said so the knight knows it may.
    else if (g.kind === "inscribeOpen") flags.push(game.i18n.localize("AZEROTH.Rest.InscribeOpen"));
    // The Witch Hunter's brewing and the Tome's learning chance the rest opened (02 §7; wave 2a-A), said so the
    // hunter knows they may (`effects/witch-hunter-brews.mjs#witchHunterRest`).
    else if (g.kind === "brewOpen") flags.push(game.i18n.format("AZEROTH.Rest.BrewOpen", { n: g.doses ?? 0 }));
    else if (g.kind === "tomeLearnOpen") flags.push(game.i18n.localize("AZEROTH.Rest.TomeLearnOpen"));
    // 02's Shapeshift's Long Rest trade (0.20.0), said so the Druid knows they may (`effects/druid-rework.mjs#druidRest`).
    else if (g.kind === "formTradeOpen") flags.push(game.i18n.localize("AZEROTH.Rest.FormTradeOpen"));
    // 02's Poison Craft (the Rogue rework, 0.20.0): the window the rest opened (`effects/rogue-rework.mjs#rogueRest`).
    else if (g.kind === "poisonCraftOpen") flags.push(game.i18n.localize("AZEROTH.Rest.PoisonCraftOpen"));
    // A San'layn's rest without its blood (02 §5; D-1141, D-1144): what it did not restore.
    else if (g.kind === "nightTerror") flags.push(game.i18n.localize("AZEROTH.Rest.NightTerror"));
    else if (g.kind === "noBlood") flags.push(game.i18n.localize(kind === "long" ? "AZEROTH.Rest.NoBloodLong" : "AZEROTH.Rest.NoBlood"));
    // The hour or the eight hours the rest took (05 §16; D-2241). A flag, so it never counts as a recovery
    // and *Nothing to recover* still says so.
    else if (g.kind === "restTime") flags.push(game.i18n.format("AZEROTH.Rest.TimePasses", { span: spanWords(g.seconds) }));
    // An Epic provision's rider (08 §12; D-2551): what it does, in words, one line a part, and the rider an
    // earlier pick of this rest gave up to a later one in the same slot (one food rider and one drink rider; D-2554).
    else if (g.kind === "provisionRider") flags.push(riderLine(g));
    else if (g.kind === "provisionRiderReplaced") flags.push(game.i18n.format("AZEROTH.ProvisionRider.Card.Replaced", {
      name: g.name ?? "", by: g.by ?? "", slot: game.i18n.localize(g.slot === "drink" ? "AZEROTH.ProvisionRider.Slot.Drink" : "AZEROTH.ProvisionRider.Slot.Food")
    }));
  }
  if (kind === "long" && actor.type === "character" && actor.system?.resolve != null) {
    lines.push({ label: game.i18n.localize("AZEROTH.Rest.Resolve"), value: String(actor.system.resolve) });
  }
  const max = AZEROTH.SHORT_RESTS_PER_DAY;
  const content = await renderTemplate(REST_TEMPLATE, {
    title: game.i18n.localize(kind === "long" ? "AZEROTH.Sheet.LongRest" : "AZEROTH.Sheet.ShortRest"),
    name: actor.name,
    lines,
    restored: restored.length ? restored.join(", ") : null,
    cleared,
    diseased,
    count: kind === "short" && count ? { value: count, max, over: count > max } : null,
    ate,
    drank,
    bloodLines,
    flags,
    // A capped rest that ate still ate: without the two picks here the card
    // would print *Nothing to recover.* over the meal (D-733).
    nothing: !lines.length && !restored.length && !cleared && !diseased && !ate && !drank && !bloodLines.length
  });
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content,
    flags: { "azeroth-rpg": { kind: "rest", rest: kind } }
  });
}
