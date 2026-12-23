/**
 * **THE ROGUE'S DOORS, AS LAW** (02 *Rogue*: the Finishers table, Tricks of the Trade; 04's Ambidexterity and
 * Ghostly Strike; the Rogue, Druid and Ranger rework, Phases 4 and 5). Pure, with no Foundry import
 * (CLAUDE.md §3): what the attack dialog's finisher lines offer, what a finisher's hit lays, and who may press
 * Tricks of the Trade. `effects/rogue-rework.mjs` is the write.
 */

import { FINISHER_ORDER, KIDNEY_STUN_AT, SLICE_DAMAGE, exposeArmorLoss, kidneyShotCondition } from "./finishers.mjs";
import { POISON_KIT, knownRefusal, knownSlots, poisonTestDC } from "./poison-craft.mjs";
import { admit, isPoison } from "./slots.mjs";

/** The flag Slice and Dice's laid effect stands under, on the Rogue (or a construct's tinker). */
export const SLICE_FLAG = "sliceAndDice";

/** The flag Expose Armor's laid effect stands under, on the creature struck. */
export const EXPOSE_FLAG = "exposeArmor";

/** The card flag a Kidney Shot's Resist row reads. */
export const KIDNEY_CARD_FLAG = "kidneyShots";

/** The card flag Tricks of the Trade's button reads, and the press it is claimed under. */
export const TRICKS_CARD_FLAG = "tricks";

/** The round mark Tricks of the Trade's once a round is claimed under, on the Rogue's combatant. */
export const TRICKS_ROUND = "tricks-of-the-trade";

/** The next-attack promise's source (`rules/next-attack.mjs`), on the ally. */
export const TRICKS_SOURCE = "tricks-of-the-trade";

/** 02: *you may spend 2 Energy. One ally you can see gains a Boon on its next attack against that creature.* */
export const TRICKS = Object.freeze({ feature: "Tricks of the Trade", energy: 2, boons: 1, lasts: "untilOwnTurn" });

/** The finishers whose hit lays something on the creature struck: a write a GM makes on a creature this client does not own. */
export const FINISHERS_ON_TARGET = Object.freeze(["exposeArmor", "rupture", "shackle"]);

/** Expose Armor's span: *For 1 minute*. */
export const EXPOSE_SPAN = Object.freeze({ value: 1, units: "minutes" });

/** The Armor Point locations a creature may carry (06 §2). */
export const AP_LOCATIONS = Object.freeze(["body", "head", "limb"]);

/**
 * **THE FINISHER A ROLL NAMES** (`rollTest`'s `finisherMode`): a key of `FINISHER_ORDER`, with the three words
 * the door took before the rework kept as aliases (`damage` is Eviscerate, `bleeding` Rupture), so an older
 * caller (a macro, a Quench case) still names one. Null for anything else.
 *
 * @param {string|null} mode
 * @returns {string|null}
 */
export function finisherKeyOf(mode) {
  if (mode === null || mode === undefined || mode === "" || mode === "damage") return "eviscerate";
  if (mode === "bleeding") return "rupture";
  return FINISHER_ORDER.includes(mode) ? mode : null;
}

/**
 * **THE ATTACK DIALOG'S FINISHER LINES** (02: *you may spend all your Combo Points on one finisher you know from
 * the Finishers table*): every finisher in the table's order, one tickable, each greyed with its reason in words
 * where it cannot be spent - `unknown` (not known), `noPoints` (no Combo Points to spend). Death Mark's free spend
 * (04: *your Eviscerate or Rupture against it costs no Combo Points and counts as having spent five*) frees only
 * the finishers its patch names (`only`).
 *
 * @param {{value?: number}|null} pool  the payer's Combo Points
 * @param {string[]} known  `finishers.mjs#finishersKnown`'s keys
 * @param {{mark?: {name: string, counts: number, only?: string[]|null}|null, marked?: boolean}} [o]
 * @returns {Array<{key: string, available: boolean, reason: string|null, spends: number, counts: number, free: string|null,
 *   labelKey: string, effectKey: string, reasonKey: string|null}>}  the three keys are `lang/en.json`'s, so the
 *   template localizes them and this module stays pure
 */
export function finisherLines(pool, known = [], { mark = null, marked = false } = {}) {
  const value = Math.max(0, Math.trunc(Number(pool?.value)) || 0);
  const knows = new Set(known ?? []);
  return FINISHER_ORDER.map(key => {
    const free = marked && mark && (!Array.isArray(mark.only) || mark.only.includes(key)) ? mark : null;
    const keys = reason => ({ labelKey: `AZEROTH.Finisher.Name.${key}`, effectKey: `AZEROTH.Finisher.Effect.${key}`, reasonKey: reason ? `AZEROTH.Finisher.Line.${reason}` : null });
    if (!knows.has(key)) return { key, available: false, reason: "unknown", spends: 0, counts: 0, free: null, ...keys("unknown") };
    if (free) return { key, available: true, reason: null, spends: 0, counts: Math.max(1, Math.trunc(Number(free.counts)) || 5), free: free.name, ...keys(null) };
    if (value < 1) return { key, available: false, reason: "noPoints", spends: 0, counts: 0, free: null, ...keys("noPoints") };
    return { key, available: true, reason: null, spends: value, counts: value, free: null, ...keys(null) };
  });
}

/**
 * **THE ROLL'S JUDGEMENT OF THE FINISHER IT WAS HANDED**, again at the door (a dialog is a record of a moment):
 * a key of `AZEROTH.Finisher.Refuse`, or null. `free` is the Death Mark name the dialog read.
 *
 * @param {{key: string|null, known: string[], free?: string|null, mark?: {only?: string[]|null}|null,
 *   bleeding?: object|null, shackle?: object|null}} o
 */
export function finisherRefusal({ key, known = [], free = null, mark = null, bleeding = null, shackle = null } = {}) {
  if (!key) return "unknown";
  if (!(known ?? []).includes(key)) return "unknown";
  if (free && Array.isArray(mark?.only) && !mark.only.includes(key)) return "markOnly";
  if (key === "rupture" && !bleeding) return "unknown";
  if (key === "shackle" && !shackle) return "unknown";
  return null;
}

/**
 * **SLICE AND DICE'S LAID EFFECT**: *For X rounds, your weapon attacks deal 1 more damage* - a `final` add on
 * the attack lane (`system.damageBonus.attack.all`), the lane the attack door reads, and the flag the second
 * roll of Extra Attack and Ambidexterity read. A creature's lane is its scalar `system.damageBonus`.
 *
 * @param {{x: number, character?: boolean}} o
 */
export function sliceAndDiceChanges({ character = true } = {}) {
  return [{ key: character ? "system.damageBonus.attack.all" : "system.damageBonus", type: "add", value: String(SLICE_DAMAGE), phase: "final" }];
}

/**
 * **EXPOSE ARMOR AT EVERY LOCATION, NEVER ADDING TO SUNDER** (02: *It does not add to Sunder*): the points
 * taken at each location are the greater of the two (`finishers.mjs#armorLossWithSunder`), so the change this
 * effect carries is what Expose Armor takes PAST what the creature's Sunder already takes there. Recomputed
 * whenever a Sunder comes or goes (`effects/rogue-rework.mjs#reconcileExposed`).
 *
 * @param {number} exposed   Expose Armor's loss (half of X, rounded up)
 * @param {number} sundered  the creature's Sunder at every location (the sum of its Sundered effects)
 * @returns {Array<object>}  `final` adds on `system.ap.<location>`, none where Sunder already takes as much
 */
export function exposeChanges(exposed = 0, sundered = 0) {
  const past = Math.max(0, (Math.trunc(Number(exposed)) || 0) - Math.max(0, Math.trunc(Number(sundered)) || 0));
  if (!past) return [];
  return AP_LOCATIONS.map(location => ({ key: `system.ap.${location}`, type: "add", value: String(-past), phase: "final" }));
}

/** Expose Armor's points for X: half of X, rounded up. */
export function exposeFor(x) {
  return exposeArmorLoss(x);
}

/** 02's Rogue: *Combo Points, capped at 5*. The most X a finisher can spend. */
export const COMBO_POINT_CAP = 5;

/**
 * **THE MOST EXPOSE ARMOR CAN TAKE** (half of 5, rounded up: 3). The GM's handler clamps a request to it, so a
 * payload can never ask for more than a real finisher can (D-982: the GM's client clamps to the card's row, never
 * the payload).
 */
export const EXPOSE_MOST = exposeArmorLoss(COMBO_POINT_CAP);

/** An Expose Armor request as the GM's handler takes it: a whole number from 0 to `EXPOSE_MOST`. */
export function exposeRequested(ap) {
  return Math.min(EXPOSE_MOST, Math.max(0, Math.trunc(Number(ap)) || 0));
}

/**
 * **WHAT SUNDER TAKES AT A LOCATION**, off a creature's effects as plain data: the sum of every active Sundered
 * effect's change on `system.ap.body` (Sunder takes the same at every location).
 *
 * @param {Array<{active?: boolean, disabled?: boolean, flags?: object, changes?: Array<object>}>} effects
 */
export function sunderedTotal(effects = []) {
  let n = 0;
  for (const e of effects ?? []) {
    if (e?.active === false || e?.disabled === true || e?.flags?.["azeroth-rpg"]?.sundered !== true) continue;
    for (const c of e.changes ?? []) if (c?.key === "system.ap.body") n += Math.max(0, -(Math.trunc(Number(c.value)) || 0));
  }
  return n;
}

/**
 * **KIDNEY SHOT'S FAILURE** (02: *On a failure it loses its Reaction and is Slowed until the end of its next turn.
 * If X is 4 or more, it is Stunned until the end of its next turn instead. A Boss is never Stunned by it.*): the
 * condition laid; the Reaction is lost either way.
 */
export function kidneyFailure(x, { boss = false } = {}) {
  return { condition: kidneyShotCondition(x, { boss }), loseReaction: true, stunAt: KIDNEY_STUN_AT };
}

/**
 * **GHOSTLY STRIKE'S BANE** (04: *A creature takes a Bane on its Test against a Kidney Shot you make while
 * hidden*): read off the Rogue's taken talents where the Kidney Shot was made hidden, the talent named.
 *
 * @param {Array<{name?: string, identifier: string, className?: string, taken: number}>} talents
 * @param {{hidden?: boolean}} o
 * @param {(cls: string, id: string, race?: string|null) => object|null} rowOf
 * @returns {{banes: number, names: string[]}}
 */
export function ghostlyKidneyBanes(talents = [], { hidden = false } = {}, rowOf) {
  const out = { banes: 0, names: [] };
  for (const t of talents ?? []) {
    if (!(Math.trunc(Number(t?.taken)) > 0)) continue;
    const row = rowOf?.(t.className, t.identifier, t.race ?? null)?.kidneyShot ?? null;
    if (!row) continue;
    if (row.when === "hidden" && !hidden) continue;
    out.banes += Math.max(0, Math.trunc(Number(row.banes)) || 0);
    out.names.push(t.name ?? t.identifier);
  }
  return out;
}

/**
 * **AMBIDEXTERITY'S WAIVER** (04: *While your Slice and Dice lasts, that attack takes no −2 for a weapon without
 * Light*): read off the striker's taken talents and whether a Slice and Dice of theirs stands.
 *
 * @returns {{waived: boolean, by: string[]}}
 */
export function ambidexterityWaiver(talents = [], { sliceAndDice = false } = {}, rowOf) {
  if (!sliceAndDice) return { waived: false, by: [] };
  const by = [];
  for (const t of talents ?? []) {
    if (!(Math.trunc(Number(t?.taken)) > 0)) continue;
    if (rowOf?.(t.className, t.identifier, t.race ?? null)?.sliceAndDice?.offHandNoPenalty === true) by.push(t.name ?? t.identifier);
  }
  return { waived: by.length > 0, by };
}

/**
 * **WHETHER THE SECOND ROLL OF EXTRA ATTACK BUILDS COMBO POINTS** (Slice and Dice: *the second roll of your
 * Extra Attack builds Combo Points*): only while the striker's Slice and Dice stands.
 */
export function secondRollBuilds({ secondRoll = false, sliceAndDice = false } = {}) {
  return secondRoll === true && sliceAndDice === true;
}

/**
 * **WHO MAY PRESS TRICKS OF THE TRADE, AND WHEN** (02: *Once a round, when your attack hits a creature, you may
 * spend 2 Energy. One ally you can see gains a Boon on its next attack against that creature before the start of
 * your next turn*). A key of `AZEROTH.Rogue.Tricks.Refuse`, or null. In a fight only (MY READING: *once a round* and
 * *before the start of your next turn* are both turn order's, and the next-attack lane holds nothing outside one).
 *
 * @param {{held: boolean, hit: boolean, inFight: boolean, marked: boolean, energy: number, sameFight?: boolean}} o
 */
export function tricksRefusal({ held = false, hit = false, inFight = false, sameFight = true, marked = false, energy = 0 } = {}) {
  if (!held) return "notHeld";
  if (!hit) return "noHit";
  if (!inFight || !sameFight) return "noFight";
  if (marked) return "once";
  if ((Math.trunc(Number(energy)) || 0) < TRICKS.energy) return "energy";
  return null;
}

/**
 * **THE PROMISE TRICKS OF THE TRADE LAYS ON THE ALLY** (`rules/next-attack.mjs#nextAttackEntry`'s grant): one
 * Boon on its next attack against the creature struck (`targetKey`, the struck token's id or else its actor's),
 * standing until the start of the Rogue's next turn (`untilOwnTurn`, with the Rogue's own turn index as `own`).
 */
export function tricksGrant({ name = TRICKS.feature, targetKey = null } = {}) {
  return { source: TRICKS_SOURCE, name, boons: TRICKS.boons, lasts: TRICKS.lasts, ...(targetKey ? { targetKey: String(targetKey) } : {}) };
}

/**
 * **TRICKS OF THE TRADE, JUDGED AGAIN ON THE GM'S CLIENT** (D-982's shape: the GM's handler reads the card it
 * answers, never the payload). The asker has already claimed the card and marked the round before it asks, so the
 * GM's client finds both: a card that carries the row, pressed, spoken by the Rogue named; the round's mark on the
 * Rogue's combatant in the row's round; an ally that is neither the Rogue nor the creature struck. A key of
 * `AZEROTH.Rogue.Tricks.Refuse` (or a `AZEROTH.Card` key), or null.
 *
 * @param {{row: object|null, pressed: boolean, speakerIsRogue: boolean, marked: boolean, sameRound: boolean,
 *   ally: boolean, allyIsRogue: boolean, allyIsStruck: boolean}} o
 */
export function tricksLayRefusal({ row = null, pressed = false, speakerIsRogue = false, marked = false, sameRound = false, ally = false, allyIsRogue = false, allyIsStruck = false } = {}) {
  if (!row || !speakerIsRogue) return "AZEROTH.Card.NotYours";
  if (!pressed || !marked || !sameRound) return "AZEROTH.Rogue.Tricks.Refuse.noFight";
  if (!ally || allyIsRogue || allyIsStruck) return "AZEROTH.Rogue.Tricks.Refuse.noAlly";
  return null;
}

/**
 * **GHOSTLY STRIKE'S BANE, ON THE RESIST** (`dice/chat.mjs#rollResists`, purpose `kidney`): the Banes the card's
 * Kidney Shot row recorded at the hit (`ghostlyKidneyBanes`, read while the Rogue was hidden), merged into the
 * Test's talent Banes. Anything else is handed back as it came.
 *
 * @param {{banes: number, names: string[]}|null} talentBanes
 * @param {object} flags  the card's `azeroth-rpg` flags
 * @param {number|string} index  the button's `data-kidney-index`
 * @param {string|null} purpose
 */
export function kidneyResistBanes(talentBanes, flags = {}, index = null, purpose = null) {
  if (purpose !== "kidney") return talentBanes;
  const row = (flags?.[KIDNEY_CARD_FLAG] ?? [])[Math.trunc(Number(index))] ?? null;
  const banes = Math.max(0, Math.trunc(Number(row?.banes)) || 0);
  if (!banes) return talentBanes;
  const names = Array.isArray(row.banesBy) ? row.banesBy.map(String) : [];
  return talentBanes ? { banes: talentBanes.banes + banes, names: [...talentBanes.names, ...names] } : { banes, names };
}

/* ------------------------------------------------------------------ */
/*  Sprint and Evasion, as law                                          */
/* ------------------------------------------------------------------ */

/** 02's **Evasion** (level 7): the feature and the Resilience it answers. */
export const EVASION = Object.freeze({ feature: "Evasion", resilience: "reflex" });

/**
 * **WHETHER EVASION SPARES A CREATURE A CARD'S DAMAGE** (02: *On a successful Reflex Resilience Test from an attack or
 * spell, you instead take no damage*): the feature held, a card whose damage halves on a passed Test, and the Reflex
 * Test that card recorded passed. A failure, another Resilience and a creature with no Test recorded are not
 * Evasion's: the Apply reads them as it always did. MY READING: *an attack or spell* is any card that asks for the
 * Test and deals the damage, a creature's ability and a bomb among them.
 *
 * @param {{holds?: boolean, halfOnPass?: boolean, resilience?: string|null, success?: boolean|null}} o
 */
export function evasionSpares({ holds = false, halfOnPass = false, resilience = null, success = null } = {}) {
  return holds === true && halfOnPass === true && success === true && resilience === EVASION.resilience;
}

/**
 * **WHETHER THE MOVE JUST CHARGED WAS SPRINT'S** (02, level 3: *On your first turn of a fight you may Move once
 * without spending a Half-Action*): the turn holds Sprint's free Move (`AzerothCombatant#_freeMoves`), nothing had
 * been paid this turn, and the charge took a free Move off the budget. A free Move a rider or a Use granted later in
 * the turn is not Sprint's, because the free Move is always the first one spent (`initiative.mjs#spend`).
 *
 * @param {{sprint?: number, paid?: number, before?: object|null, after?: object|null}} o
 */
export function sprintSpent({ sprint = 0, paid = 0, before = null, after = null } = {}) {
  const count = b => Math.max(0, Math.trunc(Number(b?.freeMove)) || 0);
  return Number(sprint) > 0 && !(Number(paid) > 0) && count(after) < count(before);
}

/* ------------------------------------------------------------------ */
/*  Poison Craft's window, as law                                       */
/* ------------------------------------------------------------------ */

/** The flag the poisons a Rogue knows stand under, on the Rogue (identifiers, sorted). */
export const POISONS_KNOWN_FLAG = "poisonsKnown";

/** The flag Poison Craft's window stands under: `{generation, rest, open, claim}`, keyed by the rest's generation. */
export const POISON_WINDOW_FLAG = "poisonCraftWindow";

/**
 * **POISON CRAFT'S ONE TEST A REST, CLAIMED BEFORE THE ROLL** (02: *When you finish a Short or Long Rest ... make a
 * Poison Test*; the architect's review S1). The window is closed with a claim stamp before the roll dialog opens, so
 * a second press, a second window or a double click finds it closed. Null where the window is not open.
 *
 * @param {{open?: boolean}|null} window
 * @param {string} claim  a fresh id for this press
 */
export function poisonWindowClaimed(window, claim) {
  if (!window || typeof window !== "object" || window.open !== true || !claim) return null;
  return { ...window, open: false, claim: String(claim) };
}

/**
 * **THE CLAIM GIVEN BACK** where the roll dialog was dismissed or the judgement after it refused: the window opened
 * again, only while it still carries THIS press's claim (a new rest's window, or another press's, is left alone).
 * Null where nothing is given back.
 */
export function poisonWindowReopened(window, claim) {
  if (!window || typeof window !== "object" || window.open !== false || !claim || window.claim !== String(claim)) return null;
  return { ...window, open: true, claim: null };
}

/** The flag a made dose carries: who made it, and at what Spell DC. */
export const MADE_DOSE_FLAG = "poisonCraft";

/**
 * **08's POISONS, AS THE CATALOGUE READS THEM**: every gear document whose section is 08 §12's *Poisons*, with its
 * recipe tier (`system.craft.tier`, stamped by the parser), sorted by tier, then name, then identifier.
 *
 * @param {Array<object>} docs  the gear pack's documents or index rows (plain data)
 * @returns {Array<{identifier: string, name: string, tier: number, img: string|null}>}
 */
export function poisonCatalogue(docs = []) {
  const out = [];
  const seen = new Set();
  for (const d of docs ?? []) {
    if (!isPoison(d)) continue;
    const identifier = d?.system?.identifier;
    if (typeof identifier !== "string" || !identifier || seen.has(identifier)) continue;
    seen.add(identifier);
    const tier = Math.min(4, Math.max(1, Math.trunc(Number(d?.system?.craft?.tier)) || 1));
    out.push({ identifier, name: String(d.name ?? identifier), tier, img: d.img ?? null });
  }
  return out.sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name) || a.identifier.localeCompare(b.identifier));
}

/**
 * **THE POISONS-KNOWN CHOOSER'S ROWS** (02: *You know two poisons of recipe tier 1 ... Each time you reach a new
 * tier you learn three more, of that tier or lower*): every poison of the catalogue, the ones known greyed
 * `known`, the ones above the character's tier greyed `tooHigh`, and how many picks are open (`open`, 0 where the
 * tier gives none). The whole set is judged again by `poisonsLearnRefusal` before the one write.
 *
 * @param {Array<{identifier: string, tier: number}>} catalogue
 * @param {string[]} known  the identifiers known
 * @param {number} tier
 */
export function poisonsToLearn(catalogue = [], known = [], tier = 1) {
  const knows = new Set(known ?? []);
  const held = (catalogue ?? []).filter(p => knows.has(p.identifier)).length;
  const open = Math.max(0, knownSlots(tier).length - held);
  const top = Math.min(4, Math.max(1, Math.trunc(Number(tier)) || 1));
  const rows = (catalogue ?? []).map(p => ({
    ...p,
    refusal: knows.has(p.identifier) ? "known" : p.tier > top ? "tooHigh" : null
  }));
  return { open, rows };
}

/**
 * **THE WHOLE SET, JUDGED BEFORE THE ONE WRITE**: the known poisons with the picks added, against the tier's slots
 * (`poison-craft.mjs#knownRefusal`). A key of `AZEROTH.PoisonCraft.Learn.Refuse`, or null.
 *
 * @param {Array<{identifier: string, tier: number}>} catalogue
 * @param {string[]} known
 * @param {string[]} picks
 * @param {number} tier
 */
export function poisonsLearnRefusal(catalogue = [], known = [], picks = [], tier = 1) {
  if (!picks?.length) return "none";
  const byId = new Map((catalogue ?? []).map(p => [p.identifier, p]));
  if (picks.some(id => !byId.has(id))) return "unknown";
  const all = [...new Set([...(known ?? []).filter(id => byId.has(id)), ...picks])];
  if (all.length !== (known ?? []).filter(id => byId.has(id)).length + new Set(picks).size) return "known";
  return knownRefusal(all.map(id => byId.get(id).tier), tier);
}

/**
 * **WHAT THE CHARACTER CARRIES THAT THE TEST READS**: the kit's rarity (null where no Poisoner's kit is carried; the
 * best one where several are) and the materials held by identifier, summed over quantities.
 *
 * @param {Array<object>} items  plain item data (`toObject()`), or documents
 */
export function poisonCraftHolding(items = []) {
  const RANK = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };
  let kitRarity = null;
  const held = {};
  for (const i of items ?? []) {
    const sys = i?.system ?? {};
    const id = sys.identifier;
    if (typeof id !== "string" || !id) continue;
    if (id === POISON_KIT) {
      const r = typeof sys.rarity === "string" ? sys.rarity : "common";
      if (kitRarity === null || (RANK[r] ?? 0) > (RANK[kitRarity] ?? 0)) kitRarity = r;
    }
    held[id] = (held[id] ?? 0) + Math.max(0, Math.trunc(Number(sys.quantity ?? 1)) || 0);
  }
  return { kitRarity, held };
}

/**
 * **WHETHER THIS MANY DOSES FIT THE BAGS** (*A poison stacks two to a slot*; the bags' law, `slots.mjs#admit`),
 * judged BEFORE the Test against the worst case: a new stack of `count` doses of the poison, laid into the bags
 * as they stand.
 *
 * @param {Array<object>} items  the character's items as rows (`toObject()` with `id`)
 * @param {number} base  the base pack's wells
 * @param {object} dose  the poison's pack data
 * @param {number} count
 */
export function dosesFit(items = [], base = 16, dose = null, count = 1) {
  if (!dose) return false;
  const n = Math.max(1, Math.trunc(Number(count)) || 1);
  const row = { ...dose, id: "rogueDoseProbe0000", _id: "rogueDoseProbe0000",
    system: { ...(dose.system ?? {}), quantity: n, container: null, well: null, equipped: false } };
  return admit(items, base, [row]).every(r => r.ok);
}

/**
 * **WHAT A POISON TEST MADE, ONE LINE A POISON** (02's Poisoner makes *a second batch ... of the same poison or
 * another*): two batches of the same poison are one line, the doses summed and the batches counted, so the card never
 * prints the same sentence twice. In the order they were made.
 *
 * @param {Array<{identifier: string, name: string, doses: number}>} made
 * @returns {Array<{identifier: string, name: string, doses: number, batches: number}>}
 */
export function madeLines(made = []) {
  const out = [];
  for (const m of made ?? []) {
    const doses = Math.max(0, Math.trunc(Number(m?.doses)) || 0);
    if (!doses) continue;
    const row = out.find(r => r.identifier === m.identifier);
    if (row) { row.doses += doses; row.batches += 1; }
    else out.push({ identifier: m.identifier, name: m.name, doses, batches: 1 });
  }
  return out;
}

/** The lang key one of `madeLines`' rows is said with: one dose, several, or two batches of the one poison. */
export const madeLineKey = row => (row.batches > 1 ? "AZEROTH.PoisonCraft.MadeBatches"
  : (row.doses === 1 ? "AZEROTH.PoisonCraft.MadeOne" : "AZEROTH.PoisonCraft.Made"));

/**
 * **THE WINDOW'S ROWS**: every poison known with its recipe tier, the Test's DC and its refusal where the kit,
 * the materials or the bags refuse it - each judged before anything is rolled (D-745's order).
 *
 * @param {Array<{identifier: string, name: string, tier: number}>} known  the catalogue rows known
 * @param {(row: object) => string|null} refuse  the door's whole judgement of one row, a lang key or null
 */
export function poisonCraftRows(known = [], refuse = () => null) {
  return (known ?? []).map(p => ({ ...p, dc: poisonTestDC(p.tier), refusal: refuse(p) ?? null }));
}
