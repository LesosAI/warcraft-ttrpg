/**
 * **THE RANGER'S ASPECTS** (02 *Ranger*, the **Aspects** feature and table;
 * 04's ten Aspect clauses; D-2577, the Rogue, Druid and Ranger rework). Pure
 * functions, no Foundry imports (CLAUDE.md §3).
 *
 * 02: *You know the Aspect of the Hawk and the Aspect of the Monkey from the
 * Aspects table. Once a turn, using no action, you may take one Aspect you know
 * or drop the one you hold. You hold one at a time, and it lasts until you drop
 * it or take another.* Later features teach the Cheetah and the Beast (7), the
 * Pack (11) and the Wild (17), and Wild Bond (20) lets the Ranger hold two.
 *
 * The Hawk and the Beast give 1 damage at every level (the lead: *"keep Hawk
 * and Beast at +1 at every level"*, D-2582); Deadeye and Master of Wilds put
 * the tier in place of that 1.
 *
 * This module is the law: what is known, what may be held, what each Aspect
 * gives, the Cheetah's loss, and the ten talents' clauses as data. The Combat
 * tab's control, the banner chip and every reader of a payload are Phase 4's.
 */

import { aura } from "./auras.mjs";

/**
 * The six Aspects, each with the class feature that teaches it and what it
 * gives. A payload's numbers are 02's table, read back by `aspects.test.mjs`.
 */
export const ASPECTS = Object.freeze({
  hawk: Object.freeze({
    level: 3, feature: "Aspects",
    // *Your ranged weapon attacks deal 1 more damage.*
    payload: Object.freeze({ rangedDamage: 1 })
  }),
  monkey: Object.freeze({
    level: 3, feature: "Aspects",
    // *While you wield a melee weapon, your Defense rises by 1 against melee
    // attacks, and a successful Parry gives you 1 Focus.*
    payload: Object.freeze({ wields: "melee", meleeDefense: 1, parryGain: Object.freeze({ pool: "focus", amount: 1 }) })
  }),
  cheetah: Object.freeze({
    level: 7, feature: "Aspects of the Cheetah and the Beast",
    // *Your Speed rises by 10 feet. At the start of your turn you gain your Focus
    // even if you moved during your last turn, if you were not Engaged. When you
    // take damage, you lose this Aspect's benefits until the start of your next turn.*
    payload: Object.freeze({ speed: 10, focusAfterMove: Object.freeze({ unlessEngaged: true }), lostOnDamage: true })
  }),
  beast: Object.freeze({
    level: 7, feature: "Aspects of the Cheetah and the Beast",
    // *Your companion's attacks deal 1 more damage, and you have a Boon on Tests
    // to follow a trail while it is within 30 feet.*
    payload: Object.freeze({ companionDamage: 1, trailBoon: Object.freeze({ feet: 30 }) })
  }),
  pack: Object.freeze({
    level: 11, feature: "Aspect of the Pack",
    // *You, your companion and each ally within 30 feet of you have 10 feet more Speed.*
    payload: Object.freeze({ aura: aura({ feet: 30, speed: 10 }) })
  }),
  wild: Object.freeze({
    level: 17, feature: "Aspect of the Wild",
    // *You, your companion and each ally within 30 feet of you have Ward 2 against
    // Nature and a Boon on Body Resilience Tests against poison and disease.* The
    // Ward is the aura door's ADDED Ward (`ward`), never `schoolArmor`, which the
    // plan named: Ward is what the sentence gives. The Boon's *against poison and
    // disease* is no A1 condition list `cleanBoon` can carry (disease is not a
    // condition), so `poisonBoon` is carried beside the aura for Phase 4's door.
    payload: Object.freeze({
      aura: aura({ feet: 30, ward: { schools: ["nature"], amount: 2 } }),
      poisonBoon: Object.freeze({ resilience: "body", boons: 1, against: Object.freeze(["poison", "disease"]) })
    })
  })
});

/** The order a chooser lists them in: 02's table's. */
export const ASPECT_ORDER = Object.freeze(["hawk", "monkey", "cheetah", "beast", "pack", "wild"]);

/** *You hold one at a time*; Wild Bond: *You may hold two Aspects from Aspects at once.* */
export const ASPECT_CAPACITY = Object.freeze({ base: 1, wildBond: 2 });

/** The feature that raises the capacity. */
export const WILD_BOND = "Wild Bond";

/** Out of a fight, the Cheetah's loss lasts one round of the world's clock (MY READING). */
export const CHEETAH_LOSS_SECONDS = 6;

/** The refusals a take is judged by, lang keys under `AZEROTH.Aspect.Refuse`. */
export const ASPECT_REFUSALS = Object.freeze({
  unknown: "AZEROTH.Aspect.Refuse.Unknown",
  once: "AZEROTH.Aspect.Refuse.OncePerTurn",
  held: "AZEROTH.Aspect.Refuse.AlreadyHeld"
});

/** The Aspects the class features held teach (read by name, as the sync grants them). */
export function aspectsKnown(features = []) {
  const held = new Set(features);
  return ASPECT_ORDER.filter(key => held.has(ASPECTS[key].feature));
}

/** The Aspects a Ranger of this level knows, as the sync grants the features. */
export function aspectsAtLevel(level) {
  const lv = Math.trunc(Number(level)) || 0;
  return ASPECT_ORDER.filter(key => ASPECTS[key].level <= lv);
}

/** How many Aspects may be held at once. */
export function aspectCapacity(features = []) {
  return new Set(features).has(WILD_BOND) ? ASPECT_CAPACITY.wildBond : ASPECT_CAPACITY.base;
}

/**
 * Whether the creature HOLDS an Aspect. `facts.aspects` is the list held
 * (the Ranger's own record; Phase 4 stores it).
 *
 * @param {{aspects?: string[]}} facts
 * @param {string} key
 */
export function aspectHeld(facts, key) {
  return Array.isArray(facts?.aspects) && facts.aspects.includes(key);
}

/**
 * Whether an Aspect's benefits apply now: held, and for the Cheetah not lost
 * to damage (`cheetahLost`). Every reader of a payload asks this.
 *
 * @param {{aspects?: string[], cheetahLoss?: object|null}} facts
 * @param {string} key
 * @param {object} [now]  `cheetahLost`'s clock
 */
export function aspectActive(facts, key, now = {}) {
  if (!aspectHeld(facts, key)) return false;
  if (key === "cheetah" && cheetahLost(facts?.cheetahLoss ?? null, now)) return false;
  return true;
}

/** The payload of an Aspect, or null. */
export function aspectPayload(key) {
  return ASPECTS[key]?.payload ?? null;
}

/**
 * **ONE TAKE OR DROP A TURN.** `take` is the Aspect taken (null to drop only);
 * `drop` the one let go. Answers one of:
 * - `{unchanged: true, aspects}`: nothing named, or a drop of what is not held
 *   (the architect's review: a no-op is a no-op, and spends no turn's change);
 * - `{refusal}`: a lang key, nothing written;
 * - `{ask: "drop", choices}`: a take at a full hold of two (Wild Bond) that
 *   names nothing to let go of - the door asks which through the one chooser
 *   rather than dropping one in silence (the brief; 02 says nothing of which);
 * - `{aspects}`: the new list. At a hold of one a take replaces the one held
 *   (02: *it lasts until you drop it or take another*).
 */
export function aspectChange({ known = [], held = [], take = null, drop = null, capacity = 1, usedThisTurn = false } = {}) {
  const now = (Array.isArray(held) ? held : []).filter(k => ASPECT_ORDER.includes(k));
  const dropping = drop && now.includes(drop) ? drop : null;
  if (!take && !dropping) return { unchanged: true, aspects: now };
  if (usedThisTurn) return { refusal: ASPECT_REFUSALS.once };
  if (!take) return { aspects: now.filter(k => k !== dropping) };
  if (!known.includes(take)) return { refusal: ASPECT_REFUSALS.unknown };
  if (now.includes(take)) return { refusal: ASPECT_REFUSALS.held };
  const cap = Math.max(1, Math.trunc(Number(capacity)) || 1);
  const next = dropping ? now.filter(k => k !== dropping) : now;
  if (next.length < cap) return { aspects: [...next, take] };
  if (cap === 1) return { aspects: [take] };
  return { ask: "drop", choices: next };
}

/**
 * **THE CHEETAH'S LOSS, AS A MARK** (*When you take damage, you lose this
 * Aspect's benefits until the start of your next turn*). In a fight it is the
 * round at whose start of the Ranger's turn the benefits return: this round if
 * the Ranger's turn has not started yet, else the next. Out of one, a moment
 * of the world's clock (`CHEETAH_LOSS_SECONDS`). Phase 4's damage door writes
 * it; O-971 (whether a hit blocks the turn-start Focus gain) is open.
 */
export function cheetahLossMark({ combatId = null, round = 0, turnStarted = false, worldTime = 0 } = {}) {
  if (combatId) return { combatId, round: (Math.trunc(Number(round)) || 0) + (turnStarted ? 1 : 0) };
  return { worldTime: (Number(worldTime) || 0) + CHEETAH_LOSS_SECONDS };
}

/**
 * Whether a loss mark still stands. In its fight: before its round, or in its
 * round before the Ranger's turn starts. Out of a fight: before its moment. A
 * mark from another fight, or a fight mark read out of a fight, has ended.
 */
export function cheetahLost(mark, { combatId = null, round = 0, turnStarted = false, worldTime = 0 } = {}) {
  if (!mark || typeof mark !== "object") return false;
  if (mark.combatId) {
    if (combatId !== mark.combatId) return false;
    const r = Math.trunc(Number(round)) || 0;
    if (r < mark.round) return true;
    return r === mark.round && !turnStarted;
  }
  return (Number(worldTime) || 0) < (Number(mark.worldTime) || 0);
}

/**
 * **04's TEN ASPECT CLAUSES**, as data: each talent's sentence that changes
 * while an Aspect is held. The talent's own row in `talent-effects.mjs`
 * carries its clause as `aspect` (one home: this table), and Phase 5's readers
 * ask `aspectActive` before they read it. `minRank` where 04 says *At rank 2*.
 */
export const ASPECT_CLAUSES = Object.freeze({
  // *At rank 2, while you hold the Aspect of the Hawk, the Boon from Steady
  // applies to every ranged attack you make that turn.*
  "steady-aim": Object.freeze({ aspect: "hawk", minRank: 2, steadyAll: "ranged" }),
  // *At rank 2, while you hold the Aspect of the Hawk, your ranged attacks
  // ignore the Bane for long range.*
  "longshot": Object.freeze({ aspect: "hawk", minRank: 2, ignoresLongRange: true }),
  // *While your Quarry is full, the Aspect of the Hawk adds your tier to your
  // ranged attacks' damage in place of its own number.*
  "deadeye": Object.freeze({ aspect: "hawk", when: "quarryFull", replaces: "rangedDamage", amount: "tier" }),
  // *While you hold the Aspect of the Beast, it costs 1 Focus.*
  "sic-em": Object.freeze({ aspect: "beast", cost: Object.freeze({ pool: "focus", amount: 1 }) }),
  // *While you hold the Aspect of the Pack, your companion's Speed rises by 20
  // feet rather than 10.*
  "pack-tactics": Object.freeze({ aspect: "pack", companionSpeed: 20 }),
  // *The Aspect of the Beast adds your tier to your companion's damage in place
  // of its own number.*
  "master-of-wilds": Object.freeze({ aspect: "beast", replaces: "companionDamage", amount: "tier" }),
  // *While you hold the Aspect of the Cheetah, damage from a creature held by
  // your Snare does not take that Aspect's benefits from you.*
  "trapper": Object.freeze({ aspect: "cheetah", snaredKeeps: true }),
  // *While you hold the Aspect of the Monkey, it costs 1 Focus.*
  "wing-clip": Object.freeze({ aspect: "monkey", cost: Object.freeze({ pool: "focus", amount: 1 }) }),
  // *While you hold the Aspect of the Monkey, a melee attack that misses you
  // while it lasts gives you 1 Focus, once a round.*
  "deterrence": Object.freeze({ aspect: "monkey", missGain: Object.freeze({ pool: "focus", amount: 1, melee: true, once: "round" }) }),
  // *Your Aspect of the Pack and Aspect of the Wild from Aspects reach 60 feet.*
  "master-of-the-land": Object.freeze({ aspects: Object.freeze(["pack", "wild"]), feet: 60 })
});

/** The Aspects a clause reads. */
export function clauseAspects(clause) {
  if (!clause) return [];
  return clause.aspects ? [...clause.aspects] : clause.aspect ? [clause.aspect] : [];
}

/**
 * An Aspect's damage number with the clauses laid over it: 1, or the tier
 * where Deadeye (with a full Quarry) or Master of Wilds replaces it.
 *
 * @param {"rangedDamage"|"companionDamage"} kind
 * @param {{clauses?: object[], tier?: number, quarryFull?: boolean}} o
 */
export function aspectDamage(kind, { clauses = [], tier = 1, quarryFull = false } = {}) {
  const base = kind === "rangedDamage" ? ASPECTS.hawk.payload.rangedDamage : ASPECTS.beast.payload.companionDamage;
  const swap = clauses.some(c => c?.replaces === kind && (c.when !== "quarryFull" || quarryFull));
  return swap ? Math.max(1, Math.trunc(Number(tier)) || 1) : base;
}

/** An aura Aspect's reach with Master of the Land: 60 feet in place of 30. */
export function aspectReach(key, clauses = []) {
  const a = ASPECTS[key]?.payload?.aura;
  if (!a) return null;
  const wide = clauses.find(c => clauseAspects(c).includes(key) && Number(c.feet) > a.feet);
  return wide ? Number(wide.feet) : a.feet;
}

/* ------------------------------------------------------------------ */
/*  The record, the clock, the clauses taken and the aura sources       */
/*  (Phase 4 and 5's doors read these; the law stays here)              */
/* ------------------------------------------------------------------ */

/** The actor flag (`flags.azeroth-rpg.aspects`) that holds `{held, loss}`. */
export const ASPECT_FLAG = "aspects";

/** The class whose talents carry the ten clauses (04's Ranger trees). */
export const ASPECT_CLASS = "Ranger";

/**
 * The stored record, cleaned: `held` the Aspects held (known keys, once each,
 * in the order taken), `loss` the Cheetah's loss mark or null.
 */
export function aspectRecordOf(raw) {
  const held = [];
  for (const k of Array.isArray(raw?.held) ? raw.held : []) {
    if (ASPECT_ORDER.includes(k) && !held.includes(k)) held.push(k);
  }
  const loss = raw?.loss && typeof raw.loss === "object" ? { ...raw.loss } : null;
  return { held, loss };
}

/** The facts every reader takes: `{aspects, cheetahLoss}`. */
export function aspectFacts(raw) {
  const rec = aspectRecordOf(raw);
  return { aspects: rec.held, cheetahLoss: rec.loss };
}

/**
 * The Cheetah's clock off a plain fight: `{combatId, round, turnStarted,
 * worldTime}`. `turnStarted` is whether the creature's own place in this
 * round's order has come (its index at or before the current turn).
 *
 * @param {{fight?: {id: string, round: number, turn: number|null, turns: Array<{actorId?: string}>}|null,
 *   actorId?: string, worldTime?: number}} o
 */
export function aspectClock({ fight = null, actorId = null, worldTime = 0 } = {}) {
  if (!fight?.id) return { worldTime: Number(worldTime) || 0 };
  const index = (fight.turns ?? []).findIndex(c => c?.actorId === actorId);
  const turn = Number.isInteger(fight.turn) ? fight.turn : -1;
  return {
    combatId: fight.id, round: Math.trunc(Number(fight.round)) || 0,
    turnStarted: index >= 0 && index <= turn, worldTime: Number(worldTime) || 0
  };
}

/**
 * The clauses of the talents taken, each with its talent's identifier and
 * rank, where the rank reaches the clause's `minRank` (04's *At rank 2*).
 *
 * @param {Array<{identifier?: string, className?: string, taken?: number}>} talents
 */
export function takenClauses(talents = []) {
  const out = [];
  for (const t of talents ?? []) {
    const clause = ASPECT_CLAUSES[t?.identifier];
    if (!clause) continue;
    if (t.className && t.className !== ASPECT_CLASS) continue;
    const rank = Math.trunc(Number(t.taken)) || 0;
    if (rank < (clause.minRank ?? 1)) continue;
    out.push({ id: t.identifier, rank, ...clause });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * The clause of one talent that bears NOW: taken at its rank and its Aspect
 * active. Null otherwise.
 */
export function clauseActive(clauses, id, facts, now = {}) {
  const c = (clauses ?? []).find(x => x.id === id);
  if (!c) return null;
  return clauseAspects(c).some(k => aspectActive(facts, k, now)) ? c : null;
}

/** The group an Aspect's aura is laid under, one row a creature whoever holds it. */
export function aspectAuraGroup(key) {
  return `aspect:${key}`;
}

/**
 * **THE PACK'S AND THE WILD'S AURAS AS SOURCES** for the one aura door
 * (`effects/auras.mjs#auraSourcesOf`). Master of the Land widens both to 60
 * feet (`aspectReach`); Pack Tactics gives the companion 20 feet *rather than
 * 10* as a second row in the SAME group, reaching only the holder's companion
 * (`who.companion`), so `strongestPerGroup` lays the 20 and never both.
 *
 * @param {{uuid: string, facts: object, clauses?: object[]}} o
 * @returns {Array<{key: string, group: string, aspect: string, aura: object}>}
 */
export function aspectAuraSources({ uuid, facts, clauses = [] } = {}) {
  const out = [];
  if (!uuid) return out;
  for (const key of ["pack", "wild"]) {
    if (!aspectActive(facts, key)) continue;
    const base = ASPECTS[key].payload.aura;
    const feet = aspectReach(key, clauses);
    const group = aspectAuraGroup(key);
    const made = key === "pack" ? aura({ feet, speed: base.speed }) : aura({ feet, ward: base.ward });
    out.push({ key: `${uuid}:${group}`, group, aspect: key, aura: made });
    const tactics = key === "pack" ? clauses.find(c => Number(c?.companionSpeed) > 0) : null;
    if (tactics) {
      out.push({ key: `${uuid}:${group}:companion`, group, aspect: key,
        aura: aura({ feet, speed: Number(tactics.companionSpeed), who: { companion: true } }) });
    }
  }
  return out;
}

/**
 * **WHETHER A TEST IS ONE THE WILD'S BOON REACHES** (*a Boon on Body Resilience
 * Tests against poison and disease*): a Body Resilience Test whose purpose is a
 * poison (`poison`, `poisoned`), a disease's weekly Test (`relapse`) or an
 * ability card's affliction (`afflict` naming `poison` or `disease`).
 */
export function wildBoonBears({ resilience = null, purpose = null, afflict = null } = {}) {
  if (resilience !== "body") return false;
  if (["poison", "poisoned", "relapse"].includes(purpose)) return true;
  return afflict === "poison" || afflict === "disease";
}

/**
 * The Combat tab's Aspect panel as rows: every Aspect of 02's table, known or
 * not, with whether it is held, whether a take or drop is open, and the reason
 * in words where it is not (a lang key). `usedThisTurn` greys every change.
 */
export function aspectPanel({ known = [], facts = {}, capacity = 1, usedThisTurn = false, now = {} } = {}) {
  const held = facts.aspects ?? [];
  return ASPECT_ORDER.map(key => {
    const isKnown = known.includes(key);
    const isHeld = held.includes(key);
    const lost = key === "cheetah" && isHeld && !aspectActive(facts, key, now);
    const why = !isKnown ? "AZEROTH.Aspect.Panel.NotYet" : usedThisTurn ? ASPECT_REFUSALS.once : null;
    return { key, level: ASPECTS[key].level, known: isKnown, held: isHeld, lost, open: isKnown && !usedThisTurn, why };
  }).map(row => ({ ...row, capacity }));
}
