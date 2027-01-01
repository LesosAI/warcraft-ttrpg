/**
 * **THE CLASS ADJUSTMENT PASS** (D-2219 to D-2230; the plan's phase 2). The pure law for what the pass
 * adds to 02 §6 and 04, read by the doors that already exist:
 *
 * - **Presence of Mind** (the Mage, level 3): *Once per Short Rest, you may cast a spell that costs an
 *   action as a Half-Action* - a line on the cast dialog, judged before the cast pays (`presenceOfMind`);
 * - **Arcane Mastery** (the Mage, level 20): *As a Full Action, spend 20 Mana. Until your next Short Rest or
 *   Long Rest, your spells and features that cost Mana cost half as much, rounded up, to a minimum of 1*
 *   (`arcaneMasteryPrice`, `ARCANE_MASTERY`);
 * - **Blessing** (the Paladin, level 3) and 04's **Greater Blessing**: the three blessings keyed by their
 *   OWN identifiers (`BLESSING_OPTIONS`; O-801 - *Blessing of Might* and *Blessing of Kings* were also
 *   spell names in 07 until D-2232 retired both, and nothing here looks a blessing up by name), what each
 *   gives at a tier and a rank
 *   (`blessingAmount`), the one-blessing-of-yours rule (`blessingReplaces`), Kings on a Resilience Test
 *   (`kingsBonus`), Might once a round on a weapon hit (`mightBonus`) and Wisdom at a Short Rest
 *   (`wisdomRegain`);
 * - **Quarry** (the Ranger, level 1): *When your mark drops to 0 Health, the next creature you mark before
 *   the end of your next turn keeps your Quarry* (`quarryKept`);
 * - **a talent that changes a class feature you do not hold yet does nothing until you gain it** (04's
 *   opening, D-2221): `unheldFeatures`, reading a talent's `modifies` patches or, where they do not say it, the
 *   hand-reviewed `TALENT_FEATURE_DEPENDS`.
 *
 * No Foundry imports.
 */

/** A whole number at least 0. */
const whole = n => Math.max(0, Math.trunc(Number(n)) || 0);

/* -------------------------------------------- */
/*  Presence of Mind                             */
/* -------------------------------------------- */

/** 02 §6's Presence of Mind: an action spell cast as a Half-Action, once per Short Rest. */
export const PRESENCE_OF_MIND = Object.freeze({ feature: "Presence of Mind", key: "presence-of-mind", from: "action", to: "half", per: "short" });

/** The refusals Presence of Mind says in words (lang keys). */
export const PRESENCE_REFUSALS = Object.freeze({
  notAction: "AZEROTH.PresenceOfMind.Refuse.NotAction",
  spent: "AZEROTH.PresenceOfMind.Refuse.Spent"
});

/**
 * **WHETHER PRESENCE OF MIND MAY TAKE THIS CAST** (02 §6): a spell whose own cost is an action, and a use
 * left. Judged at the dialog and again at the cast, before anything is paid.
 *
 * @param {{held?: boolean, usesLeft?: number, spellAction?: string|null}} o
 * @returns {{offered: boolean, ok: boolean, reason: string|null}}
 *   `offered` false where the line is not drawn at all (the feature not held, or a spell that is not an action)
 */
export function presenceOfMind({ held = false, usesLeft = 0, spellAction = null } = {}) {
  if (held !== true) return { offered: false, ok: false, reason: null };
  if (spellAction !== PRESENCE_OF_MIND.from) return { offered: false, ok: false, reason: PRESENCE_REFUSALS.notAction };
  if (whole(usesLeft) < 1) return { offered: true, ok: false, reason: PRESENCE_REFUSALS.spent };
  return { offered: true, ok: true, reason: null };
}

/* -------------------------------------------- */
/*  Arcane Mastery                               */
/* -------------------------------------------- */

/**
 * 02 §6's Arcane Mastery: the flag its state carries on the Mage. The rests that end it are the laid effect's
 * `restEnds: "short"`, read by the one rest door (`rules/rest-ends.mjs#endsAtRest`: a Short Rest and a Long Rest).
 */
export const ARCANE_MASTERY = Object.freeze({ feature: "Arcane Mastery", key: "arcane-mastery", flag: "arcaneMastery" });

/**
 * **WHAT A MANA PRICE COMES TO UNDER ARCANE MASTERY** (02 §6: *cost half as much, rounded up, to a minimum
 * of 1*). A price of nothing stays nothing: a spell that costs no Mana is not one *that costs Mana*.
 *
 * @param {number} mana  the price the cast or the Use would otherwise take
 * @returns {number}
 */
export function arcaneMasteryPrice(mana) {
  const n = whole(mana);
  return n <= 0 ? 0 : Math.max(1, Math.ceil(n / 2));
}

/**
 * Whether the Mage holds Arcane Mastery's state: an active effect carrying its flag.
 *
 * @param {Array<{active?: boolean, disabled?: boolean, flags?: object}>} effects  the actor's effects
 * @returns {boolean}
 */
export function arcaneMasteryHeld(effects = []) {
  return [...(effects ?? [])].some(e => e && e.active !== false && e.disabled !== true && Boolean(e.flags?.["azeroth-rpg"]?.[ARCANE_MASTERY.flag]));
}

/* -------------------------------------------- */
/*  Blessing                                     */
/* -------------------------------------------- */

/** 02 §6's Blessing and 04's Greater Blessing: the feature, the talent, the flag and the reach. */
export const BLESSING = Object.freeze({
  feature: "Blessing", key: "blessing", talent: "greater-blessing", flag: "blessing",
  // Greater Blessing at rank 2: *every friendly target within 30 feet of you*.
  feet: 30
});

/**
 * **THE THREE BLESSINGS, KEYED BY THEIR OWN IDENTIFIERS** (O-801, closed by D-2232): 07 printed spells
 * named *Blessing of Might* and *Blessing of Kings*, so a resolver that looked an option up by name in the
 * spells pack found the spell. D-2232 replaced both with Hand of Protection and Resistance Aura; the key
 * stays the identifier. Every reader takes `key`; `name` is the lang key the chooser draws.
 */
export const BLESSING_OPTIONS = Object.freeze([
  Object.freeze({ key: "blessing-option-might", kind: "might", name: "AZEROTH.Blessing.Might", text: "AZEROTH.Blessing.MightText" }),
  Object.freeze({ key: "blessing-option-wisdom", kind: "wisdom", name: "AZEROTH.Blessing.Wisdom", text: "AZEROTH.Blessing.WisdomText" }),
  Object.freeze({ key: "blessing-option-kings", kind: "kings", name: "AZEROTH.Blessing.Kings", text: "AZEROTH.Blessing.KingsText" })
]);

/**
 * **THE FLAG EACH BLESSING IS LAID UNDER**: one key a kind, so each stands its own picture (the reconciler
 * names an effect's state by its flag key, `animation-records.mjs#stateEntriesOf`) and a reader finds a kind
 * without reading every flag.
 */
export const BLESSING_FLAGS = Object.freeze({ might: "blessingMight", wisdom: "blessingWisdom", kings: "blessingKings" });

/**
 * Every blessing a creature holds, as the flag values (each with its `kind`), off its ACTIVE effects.
 *
 * @param {Array<{active?: boolean, disabled?: boolean, flags?: object}>} effects
 * @returns {Array<{key: string, kind: string, by: string, amount: number, source: string}>}
 */
export function blessingFlagsOf(effects = []) {
  const out = [];
  for (const e of effects ?? []) {
    if (!e || e.active === false || e.disabled === true) continue;
    const f = e.flags?.["azeroth-rpg"] ?? {};
    for (const [kind, key] of Object.entries(BLESSING_FLAGS)) {
      const v = f[key];
      if (v && typeof v === "object") out.push({ ...v, kind });
    }
  }
  return out;
}

/**
 * The blessing effects a creature holds, each `{id, flag}`, for `blessingReplaces` and the Long Rest's sweep.
 *
 * @param {Array<{id?: string, _id?: string, flags?: object}>} effects
 * @returns {Array<{id: string, flag: object}>}
 */
export function blessingEffectsOf(effects = []) {
  const out = [];
  for (const e of effects ?? []) {
    const f = e?.flags?.["azeroth-rpg"] ?? {};
    const key = Object.values(BLESSING_FLAGS).find(k => f[k] && typeof f[k] === "object");
    if (key) out.push({ id: String(e.id ?? e._id ?? ""), flag: f[key] });
  }
  return out;
}

/** The blessing an identifier names, or null. Never by name (O-801). */
export function blessingOption(key) {
  return BLESSING_OPTIONS.find(o => o.key === key) ?? null;
}

/**
 * **WHAT A BLESSING GIVES** (02 §6 and 04's Greater Blessing): Might and Kings 1, or 2 from tier 3, and 1 more
 * with Greater Blessing; Wisdom twice the Paladin's tier, and the tier more with Greater Blessing. Read off the
 * Paladin at the Use and stamped on the blessing, so a level gained later does not reach back (MY READING:
 * *it lasts until your next Long Rest* is one blessing given once).
 *
 * @param {string} kind  `might` | `wisdom` | `kings`
 * @param {{tier?: number, rank?: number}} o  the Paladin's tier and Greater Blessing's rank (0 for none)
 * @returns {number}
 */
export function blessingAmount(kind, { tier = 1, rank = 0 } = {}) {
  const t = Math.max(1, whole(tier));
  const greater = whole(rank) >= 1;
  if (kind === "wisdom") return 2 * t + (greater ? t : 0);
  if (kind === "might" || kind === "kings") return (t >= 3 ? 2 : 1) + (greater ? 1 : 0);
  return 0;
}

/**
 * **WISDOM'S MANA AT THE START OF A TURN** (02 §6: *at the start of each of its turns in a fight, the target
 * regains 1 Mana*; 04's Greater Blessing: *2 Mana at each turn instead of 1*; D-2641, over D-2634's tier step;
 * the lead: *"Greater blessing should give 2 mana per round, not 3. Blessing of wisdom should give 1 mana per
 * round"*). The same at every tier.
 *
 * @param {number} rank  Greater Blessing's rank (0 for none)
 * @returns {number}
 */
export function wisdomTurnMana(rank = 0) {
  return whole(rank) >= 1 ? 2 : 1;
}

/**
 * **WHAT WISDOM GIVES THIS CREATURE AT ITS TURN** (D-2634): the highest turn amount it holds. Two Paladins' do
 * not add, as two Kings do not. A blessing laid before the turn amount existed carries none and gives 1, the
 * amount every tier gives at least; its next blessing carries the Paladin's own.
 *
 * @param {Array<object>} flags  the creature's active blessing flags
 * @returns {number}
 */
export function wisdomAtTurn(flags = []) {
  return (flags ?? []).filter(f => f?.kind === "wisdom" && whole(f.amount) > 0)
    .reduce((best, f) => Math.max(best, Math.max(1, whole(f.turn))), 0);
}

/**
 * **THE USES A BLESSING HOLDS** (02 §6: *a number of times each Long Rest equal to your Charisma modifier, at
 * least 1*): the descriptor's expression, read by `usesMaxFor` with the Charisma modifier in scope.
 */
export const BLESSING_USES = Object.freeze({ max: "max(cha,1)", per: "long" });

/**
 * **A NEW BLESSING OF YOURS REPLACES THE OLD** (02 §6: *A creature holds one of your blessings at a time, and
 * a new one replaces it*): the ids of the blessings on one creature this Paladin gave. Another Paladin's stay.
 *
 * @param {Array<{id: string, flag: {by?: string}|null}>} held  the creature's blessing effects
 * @param {string} by  the Paladin's uuid
 * @returns {string[]}  sorted
 */
export function blessingReplaces(held = [], by = "") {
  return (held ?? []).filter(h => h?.id && h.flag && h.flag.by === by).map(h => String(h.id)).sort();
}

/**
 * **THE BLESSINGS A PALADIN'S LONG REST ENDS** (*It lasts until your next Long Rest*): every blessing that
 * Paladin gave, wherever it stands. *Your* Long Rest is the Paladin's (MY READING, for the lead).
 *
 * @param {Array<{id: string, flag: {by?: string}|null}>} held
 * @param {string} by
 * @returns {string[]}
 */
export function blessingsEndedBy(held = [], by = "") {
  return blessingReplaces(held, by);
}

/** The blessings of one kind among those a creature holds, each `{amount, by, source}`. */
function ofKind(flags = [], kind) {
  return (flags ?? []).filter(f => f && typeof f === "object" && f.kind === kind)
    .map(f => ({ amount: whole(f.amount), by: String(f.by ?? ""), source: String(f.source ?? "") }));
}

/**
 * **KINGS ON A RESILIENCE TEST** (*the target adds 1 to every Resilience Test, or 2 from tier 3*): the highest
 * Kings the creature holds. Two Paladins' Kings do not add (MY READING: a creature holds one of EACH Paladin's
 * blessings, and two of one kind are the same blessing twice).
 *
 * @param {Array<object>} flags  the creature's active blessing flags
 * @returns {{amount: number, source: string|null}}
 */
export function kingsBonus(flags = []) {
  const best = ofKind(flags, "kings").sort((a, b) => b.amount - a.amount || a.source.localeCompare(b.source))[0] ?? null;
  return best && best.amount > 0 ? { amount: best.amount, source: best.source } : { amount: 0, source: null };
}

/**
 * **MIGHT ON A WEAPON HIT, ONCE A ROUND** (*once a round, when the target hits with a weapon attack, that
 * attack deals 1 more damage, or 2 from tier 3*): the highest Might, where the round's record does not hold
 * the mark (`MIGHT_ROUND`) and the blow is a weapon attack that hit.
 *
 * @param {Array<object>} flags
 * @param {{weapon?: boolean, hit?: boolean, spent?: boolean}} o  `spent` the round's mark already held
 * @returns {{amount: number, source: string|null}}
 */
export function mightBonus(flags = [], { weapon = false, hit = false, spent = false } = {}) {
  if (weapon !== true || hit !== true || spent === true) return { amount: 0, source: null };
  const best = ofKind(flags, "might").sort((a, b) => b.amount - a.amount || a.source.localeCompare(b.source))[0] ?? null;
  return best && best.amount > 0 ? { amount: best.amount, source: best.source } : { amount: 0, source: null };
}

/** The round's mark Might is claimed under, once a round. */
export const MIGHT_ROUND = "blessing-of-might";

/**
 * **WISDOM AT A SHORT REST** (*when the target finishes a Short Rest, it regains Mana equal to twice your
 * tier, and a target with no Mana regains that much of its Power instead*): the pool and the amount, as a
 * delta for `adjustPool`. The Mana pool is `pools.mjs#manaPool`'s; with none, the first Power pool by name.
 * Every Wisdom the creature holds gives (one per Paladin), highest first.
 *
 * @param {Array<object>} flags  the creature's active blessing flags
 * @param {{mana?: object|null, powers?: Array<object>}} o  `mana` the creature's Mana pool, `powers` its Power pools
 * @returns {Array<{pool: {kind: string, name: string, itemId: string|null}, amount: number, source: string}>}
 */
export function wisdomRegain(flags = [], { mana = null, powers = [] } = {}) {
  const wis = ofKind(flags, "wisdom").filter(w => w.amount > 0).sort((a, b) => b.amount - a.amount || a.source.localeCompare(b.source));
  if (!wis.length) return [];
  const pool = mana ?? [...(powers ?? [])].filter(p => p?.kind === "power").sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? "")))[0] ?? null;
  if (!pool) return [];
  return wis.map(w => ({ pool: { kind: pool.kind, name: pool.name, itemId: pool.itemId ?? null }, amount: w.amount, source: w.source }));
}

/**
 * **WHOM ONE USE BLESSES** (02 §6, and Greater Blessing at rank 2: *one use blesses every friendly target
 * within 30 feet of you with the same blessing*): the creature targeted, or at rank 2 every ally in reach
 * (the Paladin counts, `distance.mjs#countsAsAlly`; D-755). Sorted by uuid so the writes run in one order.
 *
 * @param {{rank?: number, targeted?: Array<{uuid: string}>, inReach?: Array<{uuid: string}>}} o
 * @returns {{targets: Array<object>, reason: string|null}}
 */
export function blessingTargets({ rank = 0, targeted = [], inReach = [] } = {}) {
  if (whole(rank) >= 2) {
    const seen = new Map();
    for (const c of inReach ?? []) if (c?.uuid && !seen.has(c.uuid)) seen.set(c.uuid, c);
    const targets = [...seen.values()].sort((a, b) => a.uuid.localeCompare(b.uuid));
    return targets.length ? { targets, reason: null } : { targets: [], reason: "AZEROTH.Blessing.Refuse.NoneInReach" };
  }
  const one = (targeted ?? []).filter(c => c?.uuid);
  if (one.length !== 1) return { targets: [], reason: "AZEROTH.Blessing.Refuse.OneTarget" };
  return { targets: [one[0]], reason: null };
}

/** The flag a blessing effect carries, keyed by the Paladin who gave it (`BLESSING.flag`). */
export function blessingFlag({ option, by, amount, source, turn = 0 }) {
  const o = blessingOption(option);
  if (!o) return null;
  const flag = { key: o.key, kind: o.kind, by: String(by ?? ""), amount: whole(amount), source: String(source ?? "") };
  // Wisdom alone also gives at a turn, stamped as the amount is: read off the Paladin at the Use (D-2634).
  return o.kind === "wisdom" ? { ...flag, turn: Math.max(1, whole(turn)) } : flag;
}

/* -------------------------------------------- */
/*  Quarry                                       */
/* -------------------------------------------- */

/** The flag the death watch writes on a Ranger whose mark dropped to 0 Health: where in the fight it dropped. */
export const QUARRY_DOWN_FLAG = "markDown";

/**
 * **WHETHER A DEATH-WATCH EVENT IS THE MARK DROPPING TO 0 HEALTH** (02's Quarry: *The mark ends when the creature
 * drops to 0 Health*; the cleanup's review). The death watch hands three kinds of event (`rules/death-watch.mjs`):
 * a creature that became a corpse (`died`), one of the raised dead dropping to 0 (`raisedDown`, never a corpse)
 * and, to its own listeners, a character dropping to 0 (`onCharacterDown`, `character: true`). Each is the mark at
 * 0 Health; a creature's Health falling without any of them (a creature marked by no rule of death) is not read.
 *
 * @param {{died?: boolean, raisedDown?: boolean, after?: number|null}|null} event
 * @param {{character?: boolean}} [o]  the event came from the character listeners
 * @returns {boolean}
 */
export function quarryMarkDropped(event, { character = false } = {}) {
  if (!event || typeof event !== "object") return false;
  if (character) return typeof event.after === "number" && Number.isFinite(event.after) && event.after <= 0;
  return event.died === true || event.raisedDown === true;
}

/**
 * **A NEW MARK KEEPS THE QUARRY** (02 §6: *Marking a different creature empties your Quarry. When your mark
 * drops to 0 Health, the next creature you mark before the end of your next turn keeps your Quarry*). The
 * window is read off the drop's place in the turn order: a drop before the Ranger's turn in a round runs to
 * the end of that turn; a drop during or after it runs to the end of the Ranger's turn in the next round.
 *
 * @param {{same?: boolean, down?: {round: number, turn: number}|null, rangerTurn?: number|null,
 *   now?: {round: number, turn: number}|null, inFight?: boolean}} o
 *   `same` the new mark is the creature already marked; `down` where in the fight the old mark dropped;
 *   `rangerTurn` the Ranger's index in the turn order; `now` the fight's place
 * @returns {boolean}  true where the Quarry stays
 */
export function quarryKept({ same = false, down = null, rangerTurn = null, now = null, inFight = true } = {}) {
  if (same === true) return true;
  // Out of a fight there is no Quarry to keep (*You start every fight at 0 Quarry*), and none to lose.
  if (inFight !== true) return true;
  if (!down || !now || rangerTurn === null || rangerTurn === undefined) return false;
  const dr = whole(down.round);
  const dt = whole(down.turn);
  const rt = whole(rangerTurn);
  const nr = whole(now.round);
  const nt = whole(now.turn);
  // The round and turn the window closes at the end of.
  const endRound = dt < rt ? dr : dr + 1;
  if (nr < endRound) return true;
  if (nr > endRound) return false;
  return nt <= rt;
}

/* -------------------------------------------- */
/*  A talent on a feature not held               */
/* -------------------------------------------- */

/**
 * A class name as `talent-effects.mjs#classKey` keys it ("Demon Hunter" is `demon-hunter`). Copied rather than
 * imported: `talent-effects.mjs` imports `class-features.mjs`, which imports this file, so the import would be a
 * cycle. `class-pass.test.mjs` holds the two to the same answer for every class.
 */
const keyOf = name => String(name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

/** A dependency: the class features the talent works on (ANY one held is enough), or a talent that does the same. */
const needs = (features, orTalents = []) => Object.freeze({ features: Object.freeze([...features]), orTalents: Object.freeze([...orTalents]) });

/** A talent that stands alone although its row patches a later feature: it never greys, and says why. */
const standsAlone = reason => Object.freeze({ features: Object.freeze([]), orTalents: Object.freeze([]), reason });

/**
 * **WHAT A TALENT NEEDS, WHERE ITS `modifies` PATCHES DO NOT SAY IT** (04: *A talent that changes a class feature
 * you do not hold yet does nothing until you gain it*; D-2221, the reviewer's Rend Armor). Hand-reviewed against
 * 04's text, keyed `class -> talent identifier`. An entry here is the talent's WHOLE dependency and replaces what
 * its `modifies` patches would say: the rows below either change a feature through an `inline` door (no patch to
 * read) or patch a feature they do not need. Read by `unheldFeatures` alone, so it greys a tile and never changes
 * what a talent does. `class-pass.test.mjs` holds it to the pack: every talent whose text names one of its own
 * class's later features in bold is a patch, a row here, a `talents.mjs#FEATURE_GATES` gate or a reviewed
 * exclusion with its reason.
 */
export const TALENT_FEATURE_DEPENDS = Object.freeze({
  "demon-hunter": Object.freeze({
    // *While you are in the demon's shape Demon Unleashed or Gift of the Skull gives you*: either shape is enough.
    "chaos-blast": needs(["Demon Unleashed"], ["gift-of-the-skull"]),
    "wings-of-the-betrayer": needs(["Demon Unleashed"], ["gift-of-the-skull"]),
    // Fall Upon Them is not here: its patch reads Hunter's Leap, and its Requires chain (Wings of the Betrayer, then
    // Gift of the Skull) gives it the demon's shape before it can be taken (`talent-feature-depends.test.mjs`).
    // *When you devour a soul with Soul Hunger or Devour Soul*: the talent Soul Hunger devours as well as the feature.
    "hoarded-soul": needs(["Devour Soul"], ["soul-hunger"]),
    "feast-of-souls": needs(["Devour Soul"], ["soul-hunger"]),
    // *You can devour souls*: its row patches Devour Soul for the feature's extra Health, and the talent's own devour
    // works without it.
    "soul-hunger": standsAlone("devours souls on its own; its patch on Devour Soul is only the extra Health")
  }),
  druid: Object.freeze({
    // *You begin each Shapeshift form with Ferocity equal to your tier*: works without the Avatar of the Wild, whose
    // patch only makes it a Half-Action. The Avatar no longer needs this talent (0.20.0, D-2569).
    "heart-of-the-wild": standsAlone("its Ferocity in every Shapeshift form works without the Avatar of the Wild; the patch only makes the Avatar a Half-Action"),
    // 0.20.0: Typhoon is a Use of its own (a 30-foot cone); its patch on Hurricane is only the push and the Prone
    // Hurricane takes once the feature arrives.
    typhoon: standsAlone("its own Use works without Hurricane; the patch only gives Hurricane the same push and Prone")
  }),
  necromancer: Object.freeze({
    "grim-sacrament": needs(["Dark Ritual"])
  }),
  warrior: Object.freeze({
    // *Your Sunder strips 1 more Armor Point*, through `martial` doors with no patch (`talent-effects.mjs`).
    "rend-armor": needs(["Sunder Armor"]),
    "sundering-blows": needs(["Sunder Armor"])
  }),
  "witch-hunter": Object.freeze({
    "ashen-ring": needs(["Ash Sign"]),
    "deep-lull": needs(["Lull Sign"]),
    "refined-decoctions": needs(["Decoctions"])
  })
});

/**
 * **WHAT ONE TALENT NEEDS** (D-2221): the hand table's entry where it has one, else the features its `modifies`
 * patches name.
 *
 * @param {object|null} row  the talent's `talent-effects.mjs` row
 * @param {{className?: string|null, identifier?: string|null}} [o]
 * @returns {{features: string[], orTalents: string[], reason?: string}}
 */
export function featureDependency(row, { className = null, identifier = null } = {}) {
  const own = className && identifier ? TALENT_FEATURE_DEPENDS[keyOf(className)]?.[identifier] : null;
  if (own) return own;
  const mods = row?.modifies ? (Array.isArray(row.modifies) ? row.modifies : [row.modifies]) : [];
  return { features: [...new Set(mods.map(m => m?.feature).filter(f => typeof f === "string" && f))].sort(), orTalents: [] };
}

/**
 * **THE CLASS FEATURES A TALENT CHANGES THAT THE CHARACTER DOES NOT HOLD YET** (04: *A talent that changes a
 * class feature you do not hold yet does nothing until you gain it*; D-2221): the features it works on, where the
 * character holds NONE of them and no talent that stands in for them. A talent that changes two features and
 * finds one held does something (Serendipity's Mend at level 1, before Mass Mend), so it is not greyed. The tree
 * greys such a talent with these names in words, and the readers of its rows leave it alone until the feature
 * arrives. It never refuses a Learn.
 *
 * @param {object|null} row  the talent's `talent-effects.mjs` row
 * @param {Iterable<string>} held  the names of the class features the character holds
 * @param {{className?: string|null, identifier?: string|null, taken?: Iterable<string>}} [o]
 *   the talent's class and identifier (for `TALENT_FEATURE_DEPENDS`), and the identifiers of the talents taken
 * @returns {string[]}  sorted
 */
export function unheldFeatures(row, held = [], { className = null, identifier = null, taken = [] } = {}) {
  const dep = featureDependency(row, { className, identifier });
  if (!dep.features.length) return [];
  const have = new Set([...(held ?? [])].map(String));
  if (dep.features.some(f => have.has(f))) return [];
  const mine = new Set([...(taken ?? [])].map(String));
  if (dep.orTalents.some(t => mine.has(t))) return [];
  return [...dep.features].sort();
}
