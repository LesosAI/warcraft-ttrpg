/**
 * **THE SPELLBREAKER'S CLASS FEATURES, AS LAW** (02 §7; the signed-off review page of 2026-12-15; the
 * three-classes plan's Spellbreaker sections). Pure: no Foundry imports (CLAUDE.md §3). The doors are
 * `effects/spellbreaker-features.mjs`; the pool is `rules/spellcharge.mjs` (G's) and its one writer
 * `documents/pool-writes.mjs#adjustPool`.
 *
 * Every number a door uses lives in a frozen row here, held to the pack's own text by the Vitest beside this
 * file, which reads `packs-src/classes/spellbreaker.yaml`.
 *
 * **MY READINGS** (for the lead; each is repeated in the report):
 * - *has cast a spell since the start of its last turn*: a spell card posted by the creature (a failed Casting
 *   Test included: 07 §8 says the Mana is spent, so the spell was cast). In a fight the start of its last turn is
 *   worked out off the fight's own order (`lastTurnStart`); out of a fight the record holds for 10 minutes of the
 *   world's clock (`CAST_RECORD.clockSeconds`).
 * - Feedback Strike's Power comes from the creature's Mana where it holds Mana, else from the Power pool holding
 *   the most, never the Death Knight's runes (Mana Rend's reading of *Mana, Energy, Focus and a creature's Power
 *   pool all count as Power*).
 * - Feedback Strike's Arcane damage and Spellstrike's extra damage ride the blow as typed amounts (D-777's
 *   `extras`): the target's Ward against that school takes from them and its Armor Points do not.
 * - *When a rule names no spell*: where the creature holds spells of more than one school, the school held by the
 *   most of them, ties in `SPELLCHARGE_SCHOOLS`' order, and the card names it as the GM's to change.
 * - Interrupting Strike's *reduce the Success Level by your tier*: the Test's SL falls by the tier and a Test whose
 *   SL falls below 0 fails (`slShifted`).
 */

import { SPELLCHARGE_SCHOOLS, chargeSchool, FALLBACK_SCHOOL } from "./spellcharge.mjs";

const int = v => Math.max(0, Math.trunc(Number(v)) || 0);
const tierOf = t => Math.max(1, Math.min(4, Math.trunc(Number(t)) || 1));

/** The class's identifier and 02's name for it. */
export const SPELLBREAKER_CLASS = Object.freeze({ identifier: "spellbreaker", name: "Spellbreaker" });

/** *Once each turn, when your weapon attack hits ... it loses 1 Power and takes 1 Arcane damage for each Power it lost.* */
export const FEEDBACK_STRIKE = Object.freeze({
  feature: "Feedback Strike", level: 1, power: 1, damagePerPower: 1, type: "arcane", gain: 1, gainSource: "feedbackStrike",
  /** The turn's once, on the combatant's round record (`markRoundOnce`), suffixed with the turn. */
  mark: "feedback-strike"
});

/** *As a Reaction, spend 2 Mana ... Casting Test against the caster's Spell DC ... Spellcharge equal to its tier.* */
export const ARCANE_SIPHON = Object.freeze({ feature: "Arcane Siphon", level: 1, mana: 2, action: "reaction", gainSource: "siphon" });

/** *spend Spellcharge of one school, up to your tier ... 2 extra damage of that school for each Spellcharge you spent.* */
export const SPELLSTRIKE = Object.freeze({ feature: "Spellstrike", level: 1, identifier: "spellstrike", perPoint: 2 });

/** *As a Half-Action, spend 2 Mana ... within 30 feet ... 1 Spellcharge of its school.* */
export const TRANSFERENCE = Object.freeze({ feature: "Transference", level: 3, mana: 2, feet: 30, action: "half", gain: 1, gainSource: "transference" });

/** *Two attacks each time you Attack.* */
export const EXTRA_ATTACK = Object.freeze({ feature: "Extra Attack", level: 5 });

/**
 * *As an action, spend 6 Mana ... within 30 feet ... Charmed by you until the end of your next turn ... spend 1
 * Spellcharge to keep it Charmed ... for no more than 1 minute in all.*
 */
export const CONTROL_MAGIC = Object.freeze({ feature: "Control Magic", level: 9, mana: 6, feet: 30, action: "action", keep: 1, seconds: 60, flag: "controlMagic" });

/** *As a Reaction ... reduce the Success Level of its Casting Test by your tier ... half your Intelligence modifier, at least 1.* */
export const INTERRUPTING_STRIKE = Object.freeze({ feature: "Interrupting Strike", level: 11, action: "reaction", flag: "interruptingStrike" });

/** *spend 2 Spellcharge of that spell's school, and the spell's caster becomes its target in your place.* */
export const REROUTE_THE_WEAVE = Object.freeze({ feature: "Reroute the Weave", level: 14, cost: 2 });

/** *As a Half-Action, spend 12 Mana. Each enemy within 20 feet ... 1 Arcane damage for each 2 Power it lost.* */
export const FEEDBACK_SURGE = Object.freeze({ feature: "Feedback Surge", level: 17, mana: 12, feet: 20, action: "half", type: "arcane", perDamage: 2, gain: 1, gainSource: "surge" });

/** *Once per Short Rest, as a Half-Action, spend 15 Mana. For 10 minutes ... 1 Spellcharge ... capped at 10.* */
export const SPELL_IMMUNITY = Object.freeze({ feature: "Spell Immunity", level: 20, mana: 15, minutes: 10, action: "half", per: "short", gain: 1, gainSource: "immunity" });

/** The page's gain list: *Ward reduces damage of a school dealt to you: 1 Spellcharge of that school, once a round.* */
export const WARD_GAIN = Object.freeze({ gain: 1, gainSource: "ward", mark: "spellbreaker-ward" });

/** The ten, in 02's order. */
export const SB_FEATURE_NAMES = Object.freeze([
  FEEDBACK_STRIKE.feature, ARCANE_SIPHON.feature, SPELLSTRIKE.feature, TRANSFERENCE.feature, EXTRA_ATTACK.feature,
  CONTROL_MAGIC.feature, INTERRUPTING_STRIKE.feature, REROUTE_THE_WEAVE.feature, FEEDBACK_SURGE.feature, SPELL_IMMUNITY.feature
]);

/* ------------------------------------------------------------------ */
/*  The cast record                                                     */
/* ------------------------------------------------------------------ */

/**
 * **THE ONE RECORD OF WHAT A CREATURE HAS CAST** (Feedback Strike's *has cast a spell since the start of its last
 * turn*, Feedback Surge's and Sapping Thread's *the spell that creature cast most recently in this fight*): an actor
 * flag the active GM's client writes when a spell card is posted (`effects/spellbreaker-features.mjs
 * #recordCastFromCard`). One entry, the most recent cast.
 */
export const CAST_RECORD = Object.freeze({ flag: "lastCast", clockSeconds: 600 });

/**
 * A cast record entry, cleaned. Null where it names no school.
 *
 * @param {{school?: string|null, name?: string, tier?: number|null, combatId?: string|null, round?: number|null, turn?: number|null, time?: number}} o
 * @returns {object|null}
 */
export function castEntry({ school = null, name = "", tier = null, combatId = null, round = null, turn = null, time = 0 } = {}) {
  if (!school) return null;
  return {
    school: chargeSchool(school), name: String(name ?? ""), tier: tier === null || tier === undefined ? null : int(tier),
    combatId: combatId ?? null, round: Number.isInteger(round) ? round : null, turn: Number.isInteger(turn) ? turn : null,
    time: Number(time) || 0
  };
}

/**
 * **THE START OF A CREATURE'S LAST TURN** in a fight: its own turn this round where the fight has reached it, else
 * its turn last round. Null where it has had no turn yet in this fight (round 1 before its place).
 *
 * @param {{round: number, turn: number, place: number}} o  `place` is the creature's index in the fight's order
 * @returns {{round: number, turn: number}|null}
 */
export function lastTurnStart({ round = 1, turn = 0, place = 0 } = {}) {
  const r = Math.trunc(Number(round)) || 0;
  const t = Math.trunc(Number(turn)) || 0;
  const p = Math.trunc(Number(place)) || 0;
  if (p <= t) return { round: r, turn: p };
  if (r <= 1) return null;
  return { round: r - 1, turn: p };
}

/**
 * **WHETHER THE RECORD SAYS IT CAST SINCE THE START OF ITS LAST TURN.** In a fight: the record is this fight's and
 * no earlier than the start of the creature's last turn (or any cast in this fight, where it has had no turn yet).
 * Out of a fight: a cast within the last 10 minutes of the world's clock (MY READING).
 *
 * @param {{record?: object|null, fight?: {id: string, round: number, turn: number, place: number}|null, now?: number}} o
 * @returns {boolean}
 */
export function castSinceLastTurn({ record = null, fight = null, now = 0 } = {}) {
  if (!record?.school) return false;
  if (fight?.id) {
    if (record.combatId !== fight.id) return false;
    const start = lastTurnStart(fight);
    if (!start) return true;
    if (record.round === null || record.turn === null) return false;
    return record.round > start.round || (record.round === start.round && record.turn >= start.turn);
  }
  return Number(now) - (Number(record.time) || 0) <= CAST_RECORD.clockSeconds && Number(now) >= (Number(record.time) || 0);
}

/**
 * **WHEN A RULE NAMES NO SPELL** (the page: *take the school of the spell that creature cast most recently in this
 * fight. If it has cast none, take the school of a spell it holds, which the GM names. If it holds no spell, take
 * Arcane.*). `held` is the schools of the spells the creature holds, one entry a spell.
 *
 * @param {{record?: object|null, fightId?: string|null, held?: string[]}} o
 * @returns {{school: string, from: "cast"|"held"|"gm"|"none"}}  `gm` where the GM may name another of several
 */
export function schoolNamingNoSpell({ record = null, fightId = null, held = [] } = {}) {
  if (record?.school && (fightId ? record.combatId === fightId : true)) return { school: chargeSchool(record.school), from: "cast" };
  const counts = new Map();
  for (const s of held ?? []) {
    const c = chargeSchool(s);
    if (!s) continue;
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  if (!counts.size) return { school: FALLBACK_SCHOOL, from: "none" };
  let best = null;
  for (const s of SPELLCHARGE_SCHOOLS) if (counts.has(s) && (best === null || counts.get(s) > counts.get(best))) best = s;
  return { school: best, from: counts.size > 1 ? "gm" : "held" };
}

/* ------------------------------------------------------------------ */
/*  Feedback Strike                                                     */
/* ------------------------------------------------------------------ */

/**
 * **THE POWER FEEDBACK STRIKE BURNS** off a creature's pools (`poolSnapshot` rows): Mana where it holds Mana, else
 * the Power pool holding the most, never the runes. `burn` is 1 plus whatever a talent's patch adds (Deep Burn, slice
 * B); `overdraw` is Overdraw's patch, `{tier, held}`, read where the creature would lose more than it holds.
 *
 * @param {Array<object>} pools
 * @param {{burn?: number, overdraw?: {tier: number, held: number}|null}} [o]
 * @returns {{pool: object|null, lost: number, damage: number, overdrawn: boolean}}
 */
export function feedbackPlan(pools = [], { burn = FEEDBACK_STRIKE.power, overdraw = null } = {}) {
  const power = (Array.isArray(pools) ? pools : []).filter(p => p?.kind === "power" && p.name !== "runes" && Number.isFinite(Number(p.value)));
  const mana = power.find(p => p.name === "mana") ?? null;
  const pool = mana ?? [...power].sort((a, b) => int(b.value) - int(a.value) || String(a.itemId ?? "").localeCompare(String(b.itemId ?? "")))[0] ?? null;
  const held = int(pool?.value);
  const want = Math.max(0, Math.trunc(Number(burn)) || 0);
  const lost = Math.min(want, held);
  const overdrawn = Boolean(overdraw) && want > held;
  const extra = overdrawn ? tierOf(overdraw.tier) + int(overdraw.held) : 0;
  return { pool: lost > 0 ? pool : (pool ?? null), lost, damage: lost * FEEDBACK_STRIKE.damagePerPower + extra, overdrawn };
}

/* ------------------------------------------------------------------ */
/*  Spellstrike                                                         */
/* ------------------------------------------------------------------ */

/**
 * **THE MOST SPELLSTRIKE MAY SPEND**: *up to your tier*, plus what a talent adds (Brimming Steel's rank, slice B).
 *
 * @param {{tier?: number, more?: number}} o
 */
export function spellstrikeCap({ tier = 1, more = 0 } = {}) {
  return tierOf(tier) + int(more);
}

/**
 * **THE CHOOSER'S ROWS FOR SPELLSTRIKE**: one row a (school, count) the record can pay, count from 1 to the cap,
 * schools in `SPELLCHARGE_SCHOOLS`' order. `perPoint` and `more` are the patch's (Turned Magic, slice B).
 *
 * @param {{record?: object|null, tier?: number, more?: number, perPoint?: number, plus?: number}} o
 * @returns {Array<{key: string, school: string, points: number, damage: number}>}
 */
export function spellstrikeRows({ record = null, tier = 1, more = 0, perPoint = SPELLSTRIKE.perPoint, plus = 0 } = {}) {
  const cap = spellstrikeCap({ tier, more });
  const out = [];
  for (const s of SPELLCHARGE_SCHOOLS) {
    const held = int(record?.[s]);
    for (let n = 1; n <= Math.min(held, cap); n++) out.push({ key: `${s}:${n}`, school: s, points: n, damage: spellstrikeDamage({ points: n, perPoint, plus }) });
  }
  return out;
}

/**
 * Spellstrike's extra damage: 2 a point (Turned Magic adds `plus`, once a hit, slice B's reading).
 *
 * @param {{points?: number, perPoint?: number, plus?: number}} o
 */
export function spellstrikeDamage({ points = 0, perPoint = SPELLSTRIKE.perPoint, plus = 0 } = {}) {
  const p = int(points);
  return p > 0 ? p * int(perPoint) + int(plus) : 0;
}

/* ------------------------------------------------------------------ */
/*  Arcane Siphon and Reroute the Weave                                 */
/* ------------------------------------------------------------------ */

/** Arcane Siphon's gain: *Spellcharge of the spell's school equal to its tier.* */
export function siphonGain(tier) {
  return Math.max(1, int(tier));
}

/**
 * **WHETHER ARCANE SIPHON MAY BE PRESSED** on a spell card's row (judged before anything is spent). Every refusal in
 * words: `noFeature`, `notTarget` (the spell names the presser on no row), `ownSpell`, `notEnemy`, `failedCast` (a
 * spell that did not go off affects nobody), `done` (the row already siphoned or resolved), `noMana`.
 *
 * @param {object} o
 * @returns {string|null}
 */
export function siphonRefusal({ holds = false, targeted = false, own = false, enemy = true, success = true, done = false, mana = 0, cost = ARCANE_SIPHON.mana, immune = false } = {}) {
  if (!holds) return "noFeature";
  if (!success) return "failedCast";
  if (own) return "ownSpell";
  if (!targeted) return "notTarget";
  if (!enemy) return "notEnemy";
  if (done) return "done";
  if (!immune && int(mana) < int(cost)) return "noMana";
  return null;
}

/**
 * **WHETHER REROUTE THE WEAVE MAY FOLLOW A SUCCESSFUL SIPHON** (*a spell whose only target is you ... spend 2
 * Spellcharge of that spell's school*).
 *
 * @param {{holds?: boolean, targets?: number, held?: number, area?: boolean, casterPresent?: boolean}} o
 * @returns {string|null}
 */
export function rerouteRefusal({ holds = false, targets = 0, held = 0, area = false, casterPresent = true } = {}) {
  if (!holds) return "noFeature";
  if (area || int(targets) !== 1) return "notAlone";
  if (int(held) < REROUTE_THE_WEAVE.cost) return "short";
  if (!casterPresent) return "noCaster";
  return null;
}

/* ------------------------------------------------------------------ */
/*  Interrupting Strike                                                 */
/* ------------------------------------------------------------------ */

// *half your Intelligence modifier, rounded down, at least 1*: the count is the feature row's own `uses.max`
// (`rules/class-features.mjs`, `max(floor(int/2),1)`), read by the uses door; FIX-2 removed a second copy here.

/**
 * **A SUCCESS LEVEL REDUCED** (Interrupting Strike: *reduce the Success Level of its Casting Test by your tier*,
 * MY READING: an SL below 0 is a failure). A failed Test stays a failure and its SL falls too.
 *
 * @param {{sl: number, success: boolean}} outcome
 * @param {number} by
 * @returns {{sl: number, success: boolean}}
 */
export function slShifted({ sl = 0, success = false } = {}, by = 0) {
  const n = Math.max(0, Math.trunc(Number(by)) || 0);
  const next = (Math.trunc(Number(sl)) || 0) - n;
  return { sl: next, success: success === true && next >= 0 };
}

/**
 * **HOW LONG INTERRUPTING STRIKE'S MARK STANDS** (*When a creature within your reach makes a Casting Test, you may use
 * your Reaction to make one weapon attack against it before it rolls. If your attack hits, reduce the Success Level of
 * its Casting Test*; FIX-2, R2 m8). The page names one Test, the one being made, and no span, so the mark answers only
 * the Casting Test of the turn it was laid in. MY READING (O-851): in a fight it stands for the round and turn it was
 * laid in (`at.combatId`, `at.round`, `at.turn`, the caster's own fight); out of one for one round of the world's
 * clock (6 seconds). A mark with no stamp (laid before FIX-2) is stale. A stale mark is taken off and lowers nothing.
 *
 * @param {object|null} mark  `{tier, at: {combatId, round, turn, time}}`
 * @param {{fight?: {id: string, round: number, turn: number}|null, now?: number}} o
 * @returns {boolean}
 */
export function interruptMarkLive(mark, { fight = null, now = 0 } = {}) {
  if (!mark || !(int(mark.tier) > 0)) return false;
  const at = mark.at ?? null;
  if (!at || typeof at !== "object") return false;
  if (at.combatId) return Boolean(fight && fight.id === at.combatId && int(fight.round) === int(at.round) && int(fight.turn) === int(at.turn));
  const time = Number(at.time);
  if (!Number.isFinite(time)) return false;
  return Number(now) >= time && Number(now) - time < 6;
}

/** The stamp `interruptMarkLive` reads, taken where the mark is written: the caster's started fight, else the clock. */
export function interruptStamp({ fight = null, now = 0 } = {}) {
  return fight?.id ? { combatId: fight.id, round: int(fight.round), turn: int(fight.turn), time: Number(now) || 0 } : { combatId: null, round: null, turn: null, time: Number(now) || 0 };
}

/* ------------------------------------------------------------------ */
/*  Feedback Surge                                                      */
/* ------------------------------------------------------------------ */

/**
 * **WHAT FEEDBACK SURGE TAKES FROM ONE CREATURE** (*On a failure it loses Power equal to your tier plus your
 * Intelligence modifier. On a success it loses half that, rounded down. Each creature takes 1 Arcane damage for
 * each 2 Power it lost*): never more than it holds.
 *
 * @param {{tier?: number, intMod?: number, success?: boolean, held?: number}} o
 * @returns {{want: number, lost: number, damage: number}}
 */
export function surgeLoss({ tier = 1, intMod = 0, success = false, held = 0 } = {}) {
  const full = Math.max(0, tierOf(tier) + (Math.trunc(Number(intMod)) || 0));
  const want = success ? Math.floor(full / 2) : full;
  const lost = Math.min(want, int(held));
  return { want, lost, damage: Math.floor(lost / FEEDBACK_SURGE.perDamage) };
}

/* ------------------------------------------------------------------ */
/*  Control Magic                                                       */
/* ------------------------------------------------------------------ */

/**
 * **WHETHER CONTROL MAGIC MAY BE AIMED** (*a creature you can see within 30 feet that another creature's spell,
 * feature or ability summoned, raised or bound. It cannot be a character*).
 *
 * @param {object} o
 * @returns {string|null}
 */
export function controlRefusal({ named = 0, character = false, bound = false, ownBond = false, feet = null, reach = CONTROL_MAGIC.feet, seen = true, already = false } = {}) {
  if (int(named) !== 1) return "noTarget";
  if (character) return "character";
  if (!bound) return "notBound";
  if (ownBond) return "ownBond";
  if (!seen) return "unseen";
  if (feet !== null && Number(feet) > reach) return "far";
  if (already) return "already";
  return null;
}

/** *A creature of a higher tier than yours and a Boss succeed on the Test without rolling.* */
export function controlAutoSucceeds({ targetTier = 1, tier = 1, boss = false } = {}) {
  return boss === true || (Math.trunc(Number(targetTier)) || 1) > tierOf(tier);
}

/**
 * **WHETHER A KEEP IS STILL INSIDE THE MINUTE** (*for no more than 1 minute in all*): the seconds since the first
 * Charm, in rounds of 6 seconds in a fight or the world's clock out of one.
 *
 * @param {{since?: number, now?: number, rounds?: number|null}} o
 */
export function controlKeepAllowed({ since = 0, now = 0, rounds = null } = {}) {
  if (rounds !== null && rounds !== undefined) return int(rounds) * 6 < CONTROL_MAGIC.seconds;
  return Number(now) - Number(since) < CONTROL_MAGIC.seconds;
}

/* ------------------------------------------------------------------ */
/*  Transference                                                        */
/* ------------------------------------------------------------------ */

/**
 * **WHETHER TRANSFERENCE MAY BE USED** (*choose an effect that a spell laid on a creature within 30 feet of you. Move
 * it to yourself or to any other creature within 30 feet of you*): two creatures, the first carrying the effect,
 * both within 30 feet, never the same creature.
 *
 * @param {object} o
 * @returns {string|null}
 */
export function transferenceRefusal({ named = 0, fromFeet = null, toFeet = null, same = false, effects = 0 } = {}) {
  if (int(named) < 1 || int(named) > 2) return "noTargets";
  if (same) return "same";
  if (fromFeet !== null && Number(fromFeet) > TRANSFERENCE.feet) return "far";
  if (toFeet !== null && Number(toFeet) > TRANSFERENCE.feet) return "far";
  if (int(effects) < 1) return "noEffect";
  return null;
}

/* ------------------------------------------------------------------ */
/*  What stops a spell                                                  */
/* ------------------------------------------------------------------ */

/**
 * **WHETHER A SPELL REACHES THIS CREATURE** (02's Arcane Siphon: *On a success the spell does not affect you*; Spell
 * Immunity: *no spell affects you unless you choose to let it*):
 * - `own`: the Spellbreaker's own spell always reaches it;
 * - `siphoned`: the Spellbreaker's record holds the cast;
 * - `immune`: Spell Immunity stands and the Spellbreaker did not choose to let the spell through. `lets` is the
 *   choice (FIX-2, R2 m10: the door asks it through the one chooser, once a cast): true lets it through, false stops
 *   it, and null - no answer, or no cast to remember the answer by - falls back to the side, MY READING (O-852): an
 *   ally's spell is let through and an enemy's is stopped.
 *
 * @param {{siphoned?: boolean, immune?: boolean, own?: boolean, ally?: boolean, lets?: boolean|null}} o
 * @returns {"siphon"|"immunity"|null}
 */
export function stoppedBy({ siphoned = false, immune = false, own = false, ally = false, lets = null } = {}) {
  if (own) return null;
  if (siphoned) return "siphon";
  if (immune && !(lets === null || lets === undefined ? ally === true : lets === true)) return "immunity";
  return null;
}

/**
 * **WHETHER A CAST'S RECORD IS A SIPHON** on the Spellbreaker's `sbSiphoned` map: a record Arcane Siphon wrote, never
 * Step Into the Spell's failed `stepped`, Spell Immunity's counted `immune` or its `let` choice (FIX-2: the map is
 * one record a cast, so Spell Immunity's own marks must not read back as a siphon on the cast's next landing).
 */
export function siphonedRecord(record) {
  return Boolean(record && typeof record === "object" && !record.stepped && !record.immune && !record.let);
}

/* ------------------------------------------------------------------ */
/*  The Combat tab's panel                                              */
/* ------------------------------------------------------------------ */

/**
 * **WHETHER FEEDBACK STRIKE HAS FIRED THIS TURN** (02: *once a turn*), read the way the door claims it: in a fight, the
 * combatant's round record holds `feedback-strike@<turn>` for this round; out of one, the actor's `feedback-strikeAt`
 * stamp is under 6 seconds of the world's clock old.
 *
 * @param {{inFight?: boolean, round?: object|null, number?: number, turn?: number|null, lastAt?: number|null, now?: number}} o
 * @returns {boolean}
 */
export function feedbackSpent({ inFight = false, round = null, number = 0, turn = null, lastAt = null, now = 0 } = {}) {
  if (inFight) return round?.number === number && (round?.once ?? []).includes(`${FEEDBACK_STRIKE.mark}@${turn}`);
  const last = Number(lastAt);
  return lastAt !== null && Number.isFinite(last) && now >= last && now - last < 6;
}

/**
 * **THE SPELLBREAKER'S COMBAT PANEL, AS WORDS TO LOCALISE** (D-2310's mock-up, slice SB-A): Spellstrike's cap and its
 * damage a point, and Feedback Strike's once a turn. Each line is a key with its data; the sheet localises them.
 * A line is drawn only for a feature the character holds.
 *
 * @param {{tier?: number, more?: number, perPoint?: number, held?: {spellstrike?: boolean, feedback?: boolean}, feedbackUsed?: boolean}} o
 * @returns {Array<{key: string, data: object}>}
 */
export function panelLines({ tier = 1, more = 0, perPoint = SPELLSTRIKE.perPoint, held = {}, feedbackUsed = false } = {}) {
  const lines = [];
  if (held.spellstrike) lines.push({ key: "AZEROTH.Spellbreaker.Panel.Spellstrike", data: { n: spellstrikeCap({ tier, more }), per: int(perPoint) } });
  if (held.feedback) lines.push({ key: feedbackUsed ? "AZEROTH.Spellbreaker.Panel.FeedbackUsed" : "AZEROTH.Spellbreaker.Panel.FeedbackReady", data: {} });
  return lines;
}

/* ------------------------------------------------------------------ */
/*  The Ward's gain                                                     */
/* ------------------------------------------------------------------ */

/**
 * **THE SCHOOL WARD TOOK DAMAGE OF** (*Ward reduces damage of a school dealt to you*): the first lane - the blow's
 * own type, then each typed second amount - whose Ward took something and whose type is one of the seven schools.
 * Physical damage has no Ward and gives nothing.
 *
 * @param {{type?: string|null, wardTook?: number, parts?: Array<{type: string, wardTook?: number}>}} o
 * @returns {string|null}
 */
export function wardGainSchool({ type = null, wardTook = 0, parts = [] } = {}) {
  const lanes = [{ type, wardTook }, ...(parts ?? [])];
  for (const lane of lanes) {
    const s = String(lane?.type ?? "").toLowerCase();
    if (int(lane?.wardTook) > 0 && SPELLCHARGE_SCHOOLS.includes(s)) return s;
  }
  return null;
}
