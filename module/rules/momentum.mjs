/**
 * Momentum (05 SS11, 02 SS7; D-627). Pure: no Foundry imports.
 *
 * This file holds what the fight's lifecycle needs of the pools: what they
 * hold as a fight begins, and what a Critical Injury or Guard leaves. The
 * gains on a hit and the class drains join it in D-627's second half.
 */

// The ONE hold at 1 Health (D-777): Unkillable's floor reads it.
import { heldAt } from "./blow-doors.mjs";
// Sand empties ONLY at a rest or when its Hourglass leaves the slot (D-848):
// every lifecycle step below asks `sandSurvives` rather than restating it.
import { SAND, sandCap } from "./sand.mjs";
// **AND RUNIC POWER, BY THE SAME RULE** (D-943): the kept pools are ONE pool-keyed list
// (`kept-pools.mjs`), Sand emptied by a rest or its Hourglass leaving, Runic Power by a
// Long Rest alone. Every lifecycle step below asks it.
import { isKeptPool, keptAfter, keptSurvives } from "./kept-pools.mjs";
// Runic Power's cap, and the rule that 05 §11's universal gains never reach it (D-943).
import { RUNIC_POWER, gainsByUniversalTriggers, runicPowerCap } from "./runes.mjs";
// Essence's cap, 3 plus Constitution and never below 3 (the Necromancer plan; the lead).
import { ESSENCE, essenceCap } from "./essence.mjs";
// Tribute's cap, 3 plus Charisma and never below 3, the Throne's 2 and the Crown's doubling (02 §7).
import { TRIBUTE, CRIMSON_THRONE, tributeCap } from "./tribute.mjs";
// Hatred's cap, 5 plus 2 for each 5 Fel Corruption held (the Demon Hunter plan's R5 and C5).
import { HATRED, hatredCap } from "./hatred.mjs";
// Tempo's cap, 5, 8 with Ursine Fury and 10 while The Last Hunt stands (the Witch Hunter plan's R1).
import { TEMPO, URSINE_FURY, tempoCap } from "./tempo.mjs";
// The three pools of 0.19.0 (D-2253 to D-2255): Valor's cap by tier, Murmur's 6, Spellcharge's 5 (10 while
// Spell Immunity stands).
import { VALOR, valorCap } from "./valor.mjs";
import { MURMUR, MURMUR_CAP } from "./murmur.mjs";
import { SPELLCHARGE, spellchargeCap } from "./spellcharge.mjs";
// 04's Hungering Steel (*Your Spellcharge cap rises by 1 per rank*; agent SB-B).
import { HUNGERING_STEEL } from "./spellbreaker-talents.mjs";

/**
 * **THE POOLS THE GUARD ACTION LEAVES ALONE** (the lead, R18: *"guard does not empty it"*; the San'layn
 * and Sovereign plan's T3). 05 §11 empties Momentum on a Guard; Tribute is the class exception. A
 * Critical Injury and the fight's end still empty it, so it is not a KEPT pool (`kept-pools.mjs`):
 * only the Guard step asks this list. Sand's, Runic Power's and Essence's own rules are unchanged.
 */
// Hatred too (the Demon Hunter plan: *A Critical Injury and Guard leave it alone*). It is a KEPT pool
// as well (`kept-pools.mjs#EMPTIED_BY.hatred`), so the kept rule answers first; it is named here so
// the Guard step's own list says it.
// Valor (the Soulwarden page: Guard is not among what empties it) and Spellcharge (the Spellbreaker page: *The
// **Guard** action leaves it alone*) too, D-2253 and D-2255; both are KEPT pools as well, so the kept rule answers
// first. Murmur is NOT here: the Voidcaller page empties it *when you take the **Guard** action* (D-2254).
export const GUARD_KEEPS = Object.freeze([TRIBUTE, HATRED, VALOR, SPELLCHARGE]);

/**
 * What every pool holds as a fight starts (02 SS7): Momentum at 0 - Zeal at
 * Fanaticism's 3 where the talent says so - and Energy and Focus full ("you
 * begin every fight full"). Returns only the pools that move.
 *
 * **AND A FANATIC'S ZEAL CARRIES INTO THE NEXT FIGHT** (D-779; the lead,
 * 2026-10-03, on O-172: *"Yes"* to *does the Zeal kept out of one fight carry
 * into the next?*): `keepsZeal` (Fanaticism at rank 1) leaves the Zeal as the
 * last fight left it. Rank 2's *begin every fight holding 3* is left as built -
 * `zealStart` sets it - because whether the 3 is a floor or a reset is still
 * the lead's (CLARIFY, O-172).
 *
 * @param {{itemId: string|null, kind: "power"|"momentum", name: string, value: number, max: number}[]} pools
 * @param {{zealStart?: number, keepsZeal?: boolean}} [o]
 */
export function fightStart(pools = [], { zealStart = 0, keepsZeal = false } = {}) {
  const updates = [];
  for (const p of pools) {
    if (p.kind === "momentum") {
      // Sand does not start a fight at 0 (the lead: *"It should only drain on a
      // short or long rest"*, D-848).
      // Nor Runic Power (the lead: *Runic Power keeps out of fights*, D-943).
      if (keptSurvives(p.name, "fightStart")) continue;
      if (p.name === "zeal" && keepsZeal && !(Number(zealStart) > 0)) continue;
      const value = p.name === "zeal" ? Math.max(0, Math.min(p.max ?? 0, zealStart)) : 0;
      if (value !== (p.value ?? 0)) updates.push({ itemId: p.itemId, kind: "momentum", value });
    } else if (p.kind === "power" && (p.name === "energy" || p.name === "focus") && (p.value ?? 0) < (p.max ?? 0)) {
      updates.push({ itemId: p.itemId, kind: "power", value: p.max });
    }
  }
  return updates;
}

/**
 * Momentum decay. A Critical Injury costs all of it, and so does the Guard
 * action (05 SS11). The Warrior's end-of-round drain is the class's own.
 *
 * **EXCEPT SAND** (D-848; the orchestrator's literal reading of the lead's
 * *"It should only drain on a short or long rest"*, open as O-259): `pool`
 * names the pool, and Sand keeps its value through a Critical Injury and a
 * Guard. A caller that passes no pool is the old reading, unchanged.
 */
export function momentumAfter(value, { criticalInjury = false, guarded = false, pool = null } = {}) {
  // A KEPT pool - Sand, and Runic Power (the lead: a Critical Injury and Guard leave it
  // alone, *"yes"*; D-943) - holds through both, by the one list (`kept-pools.mjs`).
  if (isKeptPool(pool)) {
    const event = criticalInjury ? "criticalInjury" : (guarded ? "guard" : null);
    if (!event || keptSurvives(pool, event)) return keptAfter(pool, value, event);
  }
  // Tribute survives a Guard (R18) and still empties on a Critical Injury.
  if (guarded && !criticalInjury && GUARD_KEEPS.includes(pool)) return Math.max(0, value);
  if (criticalInjury || guarded) return 0;
  return Math.max(0, value);
}

/* -------------------------------------------- */
/*  The map (05 SS11, 02 SS7, 04; D-627)          */
/* -------------------------------------------- */

/** The universal gain: +1 on a hit with an Attack Test, +1 more at SL 2 or higher. */
export function hitGain(sl = 0) {
  return 1 + ((Math.trunc(Number(sl)) || 0) >= 2 ? 1 : 0);
}

/**
 * What each Momentum pool gains from a hit. Every pool the actor holds gains
 * by its own trigger (the lead's ruling): Rage, Zeal and Combo Points on any
 * hit; Quarry only against the mark; Ferocity only in a form. An off-hand
 * attack builds none (06 SS2), and neither does a feature that says so.
 * A hit absorbed to nothing is still a hit (06 SS4).
 *
 * **`extra` IS SUBJECT TO THE OFF-HAND RULE AND `always` IS NOT** (D-696).
 * 08 SS5's Fast rides `extra` and is refused off the hand with everything else,
 * which is 06 SS2 as written. Dal'Rend's Sacred Charge is the other case: *gain
 * 1 additional Momentum ... if the blow was an Off-Hand Attack*, which is a
 * specific rule beating the general one and names the off hand as the very
 * thing it pays for. Riding it on `extra` would have made half that Signature
 * dead on the branch it was written for - right code with no caller, and with
 * a passing unit test (D-681).
 *
 * A feature that says the character builds none still refuses `always`: that
 * is not the off-hand rule, it is a rule about the character.
 *
 * **`poolExtra` IS A FURTHER GAIN INTO ONE POOL BY NAME** (04's Primal Fury:
 * *gain 1 further Ferocity per rank*; D-771), beside the gain every pool takes
 * and under the same rules: refused on an off-hand blow, as `extra` is (MY
 * READING, for the lead - 06 §2's off hand builds none), and into a pool only
 * where that pool builds at all (Ferocity in a form).
 *
 * **`hitBase: false` LEAVES OUT 05 §11's OWN GAIN** (D-2538; the lead: *"Fast should
 * trigger on an extra attacks hit"*). Extra Attack's second roll builds no Momentum
 * (06 §1), but 08 §5's Fast point still lands on its hit, once a round: the door
 * hands the point as `extra` with `hitBase: false`, so only the Fast point is given.
 *
 * @returns {{itemId: string|null, kind: "momentum", name: string, value: number, gained: number}[]}
 */
export function gainOnHit({ pools = [], sl = 0, offHand = false, againstMark = false, inForm = false, builds = true, extra = 0, always = 0, poolExtra = {}, hitBase = true } = {}) {
  if (!builds) return [];
  const whatever = Math.max(0, Math.trunc(Number(always)) || 0);
  // 06 SS2: an off-hand attack builds none, except what a rule grants FOR
  // being off-hand.
  const gain = offHand
    ? whatever
    : (hitBase ? hitGain(sl) : 0) + Math.max(0, Math.trunc(Number(extra)) || 0) + whatever;
  const further = name => (offHand ? 0 : Math.max(0, Math.trunc(Number(poolExtra?.[name])) || 0));
  const out = [];
  for (const p of pools) {
    if (p.kind !== "momentum") continue;
    if (p.name === "quarry" && !againstMark) continue;
    if (p.name === "ferocity" && !inForm) continue;
    // **RUNIC POWER IS GAINED ONLY BY SPENDING A RUNE** (the lead: *"Runic Power is only
    // gained by consuming runes"*; D-943): 05 §11's +1 for a hit and +1 more at SL 2 never
    // reach it, nor Fast's `extra` nor a Signature's `always`. A row that NAMES it
    // (`poolExtra.runicPower`, *"talents or features can exempt from this rule"*) still does.
    const total = (gainsByUniversalTriggers(p.name) ? gain : 0) + further(p.name);
    if (total <= 0) continue;
    const value = Math.min(p.max ?? 0, (p.value ?? 0) + total);
    if (value > (p.value ?? 0)) out.push({ itemId: p.itemId, kind: "momentum", name: p.name, value, gained: value - (p.value ?? 0) });
  }
  return out;
}

/**
 * **WHETHER A FURTHER GAIN GAINS ANYTHING** (D-779; the lead, 2026-10-03, on
 * O-171: *"No."* to *does a hit that gains nothing spend Once during your
 * turn?*). Primal Fury's *once during your turn* - and every once-a-turn or
 * once-a-round further gain that rides `poolExtra` - is spent only where the
 * row's own amount raises its pool past what the hit gives without it: a pool
 * already full, or filled by 05's own gain, leaves the once for a later hit.
 *
 * `args` is exactly what the door hands `gainOnHit`, with `poolExtra` holding
 * this row's amount among the rest. A Power pool (Aimed Volley's Focus) is
 * returned by `class-talents.mjs#powerReturns`, so its room is read here the
 * same way: the pool's value with the further amounts, against without.
 *
 * @param {object} args  `gainOnHit`'s arguments, this row's amount included
 * @param {string} pool  the pool the row names
 * @param {number} amount  the row's amount
 * @returns {boolean}
 */
export function furtherGains(args = {}, pool = null, amount = 0) {
  const n = Math.max(0, Math.trunc(Number(amount)) || 0);
  if (!pool || !n) return false;
  const held = (args.pools ?? []).find(p => p?.name === pool) ?? null;
  if (!held) return false;
  const withRow = { ...(args.poolExtra ?? {}) };
  const without = { ...withRow, [pool]: Math.max(0, (Math.trunc(Number(withRow[pool])) || 0) - n) };
  const before = Number(held.value) || 0;
  const valueWith = extra => {
    if (held.kind === "power") {
      const add = Math.max(0, Math.trunc(Number(extra[pool])) || 0);
      return Math.min(Number(held.max) || 0, before + add);
    }
    return gainOnHit({ ...args, poolExtra: extra }).find(g => g.name === pool)?.value ?? before;
  };
  return valueWith(withRow) > valueWith(without);
}

/**
 * Rage when a blow reaches Health (02 SS7): +1, and +1 more per rank of Enrage (04).
 *
 * **AND RUNIC POWER WHILE AN UNHOLY PRESENCE STANDS** (02 §7: *While your presence lasts, once a
 * round, when a blow damages you, gain 1 Runic Power*; the Death Knight plan's door 10): the
 * exemption the lead allowed (*"talents or features can exempt from this rule as an additonal way
 * to gain runic power"*), `presence` its amount - the caller has judged the presence and taken the
 * round's mark (`rules/death-knight.mjs#FEEDS_ON_BLOWS_MARK`), and writes it through the named
 * door (`runicGain: "feedsOnBlows"`).
 */
export function gainWhenStruck({ pools = [], damage = 0, enrageRanks = 0, presence = 0 } = {}) {
  if (!(damage > 0)) return [];
  const out = [];
  const fed = Math.max(0, Math.trunc(Number(presence)) || 0);
  for (const p of pools) {
    if (p.kind !== "momentum") continue;
    const add = p.name === "rage" ? 1 + Math.max(0, Math.trunc(enrageRanks) || 0) : (p.name === "runicPower" ? fed : 0);
    if (!add) continue;
    const value = Math.min(p.max ?? 0, (p.value ?? 0) + add);
    if (value > (p.value ?? 0)) out.push({ itemId: p.itemId, kind: "momentum", name: p.name, value, gained: value - (p.value ?? 0) });
  }
  return out;
}

/**
 * **WHAT A SIGNATURE ADDS TO THE STRUCK GAIN** (08 §20's The Destroyer's Temper:
 * *gains 1 more Rage the first time each round an attack reduces their Health*;
 * D-911): each row's pool raised by its amount ON TOP of what `gainWhenStruck`
 * already gave, capped at the pool's maximum. The once-a-round is the caller's.
 *
 * @param {{pools?: Array<object>, gains?: Array<object>, rows?: Array<{pool: string, amount: number}>}} o
 * @returns {Array<{itemId: string, kind: string, name: string, value: number, gained: number}>}
 */
export function gainOnHurt({ pools = [], gains = [], rows = [] } = {}) {
  const out = [];
  for (const row of rows ?? []) {
    const n = Math.max(0, Math.trunc(Number(row?.amount)) || 0);
    if (!n || !row?.pool) continue;
    const pool = (pools ?? []).find(p => p.kind === "momentum" && p.name === row.pool) ?? null;
    if (!pool) continue;
    const held = out.find(g => g.itemId === pool.itemId && g.name === pool.name)
      ?? (gains ?? []).find(g => g.itemId === pool.itemId && g.name === pool.name) ?? null;
    const from = held ? held.value : (pool.value ?? 0);
    const value = Math.min(pool.max ?? 0, from + n);
    if (value <= from) continue;
    const next = { itemId: pool.itemId, kind: "momentum", name: pool.name, value, gained: value - (pool.value ?? 0) };
    const at = out.findIndex(g => g.itemId === pool.itemId && g.name === pool.name);
    if (at >= 0) out[at] = next;
    else out.push(next);
  }
  return out;
}

/**
 * Rage at a round's end (02 SS7): drains 2 in a round the Warrior neither
 * struck nor was struck; not below half Health with Frenzy or Deathwish (04).
 * Any other pool is left as it stands.
 */
export function drainAtRoundEnd(pool, { struck = false, wasStruck = false, belowHalf = false, holdsBelowHalf = false } = {}) {
  const value = pool?.value ?? 0;
  if (pool?.name !== "rage") return value;
  if (struck || wasStruck) return value;
  if (belowHalf && holdsBelowHalf) return value;
  return Math.max(0, value - 2);
}

/**
 * **THE POOLS THAT EMPTY AFTER TWO ROUNDS WITHOUT A HIT**: 02 §7's Combo Points (*lose them all if
 * you go two rounds without striking anything*) and the Witch Hunter's Tempo (*When two rounds pass
 * in which you hit nothing, it empties*; the Witch Hunter plan's R1). `decaysIdle` is the one test a
 * caller asks; `combat.mjs`'s round-end drain names Combo Points by hand today, and wave 2a moves it
 * onto this list.
 */
export const IDLE_DECAY_POOLS = Object.freeze(["comboPoints", TEMPO]);

/** Whether a Momentum pool empties after two rounds without a hit. */
export function decaysIdle(name) {
  return IDLE_DECAY_POOLS.includes(name);
}

/**
 * **A HIT THAT BUILDS NO MOMENTUM STILL COUNTS AS A HIT FOR THE IDLE DRAIN** (02 §7's Combo Points: *lose them all if
 * you go two rounds without striking anything*; the Witch Hunter's Tempo, *two rounds pass in which you hit nothing*;
 * the architect review's A2, wave 2d-A, D-2132). Whirling Steel's hits give no Tempo and Extra Attack's second roll
 * builds no Momentum (06 §1), yet each strikes something, so each marks the round's last hit. The attack door asks
 * this where the Momentum gain is withheld (`gainsMomentum: false`); the gain's own branch marks the round as before.
 * A Parry is no attack (06 §6), a blow with no damage strikes nothing, and an off-hand blow that builds nothing keeps
 * 06 §2's reading the gain's branch already gives it.
 *
 * @param {{inFight?: boolean, attack?: boolean, hit?: boolean, parry?: boolean, offHandBuildsNone?: boolean}} o
 * @returns {boolean}
 */
export function hitMarksIdleRound({ inFight = false, attack = false, hit = false, parry = false, offHandBuildsNone = false } = {}) {
  return inFight === true && attack === true && hit === true && parry !== true && offHandBuildsNone !== true;
}

/**
 * Combo Points (02 SS7): all of them go after two rounds without a hit. And Tempo, by the same rule.
 *
 * **A POOL BUILT WITH NO HIT YET** (MY READING, for the lead): a fight's first hit sets
 * `lastHitRound`, and with none the old reading keeps the pool. Tempo can be held with no hit made -
 * 04's Bear's Wrath and Steel Guard give it on a blow taken and a Parry - so a caller that hands
 * `firstRound` reads *no hit yet* as a last hit the round before `firstRound`: a pool built in the
 * first round and never added to by a hit empties at the end of the next. A caller that hands no
 * `firstRound` reads exactly as before.
 *
 * **`firstRound` IS THE ROUND THE CREATURE ENTERED THE FIGHT** (the Witch Hunter's final architect
 * review, finding 3): `combat.mjs#_onEndRound` hands Tempo the combatant's `enteredRound`, so a Witch
 * Hunter who joins at round 5 and builds Tempo off a Parry that round keeps it to the end of round 6
 * (*two rounds pass in which you hit nothing*: rounds 5 and 6), where the fight's round 1 emptied it at
 * the end of round 5. With both given, the later of the last hit and the round before the entry counts.
 *
 * @param {{name?: string, value?: number}} pool
 * @param {{round?: number, lastHitRound?: number|null, firstRound?: number|null}} [o]
 * @returns {number}  what the pool holds after the round's end
 */
export function idleDecay(pool, { round = 1, lastHitRound = null, firstRound = null } = {}) {
  const value = pool?.value ?? 0;
  if (!decaysIdle(pool?.name) || value === 0) return value;
  const entry = firstRound === null || firstRound === undefined || !Number.isFinite(Number(firstRound)) ? null : Number(firstRound) - 1;
  let last = lastHitRound;
  if (last === null || last === undefined) {
    if (entry === null) return value;
    last = entry;
  } else if (entry !== null) {
    last = Math.max(Number(last), entry);
  }
  return round - last >= 2 ? 0 : value;
}

/**
 * Guard (05 SS11) costs all of it; Unbroken keeps the Rage, once an encounter
 * (02 SS7). Sand survives a Guard (D-848, O-259).
 */
export function lossOnGuard(pool, { unbroken = false } = {}) {
  if (unbroken && pool?.name === "rage") return pool.value ?? 0;
  // A kept pool survives a Guard (Sand, D-848; Runic Power, D-943).
  if (keptSurvives(pool?.name, "guard")) return pool.value ?? 0;
  // Tribute survives a Guard (the lead, R18: *"guard does not empty it"*).
  if (GUARD_KEEPS.includes(pool?.name)) return pool.value ?? 0;
  return 0;
}

/** Hammer of Justice (04): spend 5 or more Zeal at once and 1 a rank returns. */
export function refundOnSpend(pool, spent = 0, ranks = 0) {
  if (pool?.name !== "zeal" || spent < HAMMER_OF_JUSTICE_SPEND || ranks <= 0) return pool?.value ?? 0;
  return Math.min(pool.max ?? 0, (pool.value ?? 0) + Math.trunc(ranks));
}

/** Hammer of Justice's *5 or more Zeal at once* (04), the one number both its ranks read. */
export const HAMMER_OF_JUSTICE_SPEND = 5;

/** The 07 spell Hammer of Justice's rank 2 applies, by name. */
export const HAMMER_OF_JUSTICE_SPELL = "Hammer of Justice";

/**
 * **HAMMER OF JUSTICE AT RANK 2** (04: *At rank 2, a spell or feature of yours
 * that cost 5 or more Zeal also applies Hammer of Justice to its target, or to
 * one target of your choice if it had several, costing no Mana and no
 * action*; D-772). Whether this use does.
 *
 * @param {{pool?: string|null, spent?: number, ranks?: number}} o
 */
export function appliesHammerOfJustice({ pool = null, spent = 0, ranks = 0 } = {}) {
  return pool === "zeal" && (Math.trunc(Number(spent)) || 0) >= HAMMER_OF_JUSTICE_SPEND && (Math.trunc(Number(ranks)) || 0) >= 2;
}

/**
 * **WHAT LEAVES A FIGHT WITH A COMBATANT** (05 §11, 02 §7; D-627): every
 * Momentum pool goes to 0 - 02's *drains 2 a round out of combat* and Rage's
 * *gone within three rounds*, taken at once since nothing counts a round
 * outside one.
 *
 * **EXCEPT A FANATIC'S ZEAL** (04's Fanaticism at rank 1: *Your Zeal does not
 * drain out of combat*; D-772). It was emptied with the rest. **Whether the Zeal
 * a Paladin carries out of one fight is there when the next begins is a
 * QUESTION for the lead** - 02 says *You start every fight at 0 Zeal* and rank
 * 2 *you begin every fight holding 3* - so `fightStart` still sets it as 02 and
 * rank 2 say, and this keeps it only between the fights.
 *
 * @param {Array<{itemId: string|null, kind: string, name: string, value: number}>} pools
 * @param {{keepsZeal?: boolean}} [o]
 * @returns {Array<{itemId: string|null, kind: "momentum", value: 0}>}  only the pools that move
 */
export function leaveFightPools(pools = [], { keepsZeal = false } = {}) {
  return (pools ?? [])
    .filter(p => p?.kind === "momentum" && (p.value ?? 0) > 0)
    .filter(p => !(keepsZeal && p.name === "zeal"))
    // Sand and Runic Power are not emptied by a fight's end (D-848, D-943).
    .filter(p => !keptSurvives(p.name, "fightEnd"))
    .map(p => ({ itemId: p.itemId, kind: "momentum", value: momentumAfter(0) }));
}

/**
 * 04's Killing Blow: *When you reduce a target below half Health, gain 3 Rage* (the class
 * talent audit's T2, D-1870; it was 6). The Rage the ATTACKER gains for one blow, or 0
 * (D-627, D-768).
 */
export const KILLING_BLOW_RAGE = 3;
export function killingBlowRage({ before = 0, after = 0, max = 0, ranks = 0 } = {}) {
  if (!(Number(ranks) > 0)) return 0;
  return before >= max / 2 && after < max / 2 ? KILLING_BLOW_RAGE : 0;
}

/**
 * 02 §7: a Paladin gains *2 whenever a friendly target within 20 feet is
 * reduced to 0 Health*.
 */
export const ZEAL_FRIENDLY_DOWN = 2;

/**
 * **WHETHER 02's FALLEN-FRIEND ZEAL COUNTS THE PALADIN THEMSELF: NO** (D-768).
 * The sentence is *a friendly target within 20 feet*, Righteous Fury's own
 * wording, and the lead's D-755 reading makes the holder their own ally unless
 * the words say *other than you* - so it was asked. Asked whether a Paladin
 * reduced to 0 gains the 2 Zeal, the lead answered *"Others only"* (2026-10-03).
 * Righteous Fury still counts the Paladin.
 */
export const ZEAL_DOWN_COUNTS_SELF = false;

/**
 * The Zeal ONE Paladin gains for one blow that landed within 20 feet (02 §7,
 * 04's Righteous Fury; D-627, D-768): 2 when the friendly target is reduced to
 * 0, and Righteous Fury's 1 per rank *whenever a friendly target within 20
 * feet takes damage*.
 *
 * **RIGHTEOUS FURY COUNTS THE PALADIN** (D-768): *a friendly target* with no
 * *other than you*, and the lead's D-755 reading of 04's *friendly targets*
 * makes the holder their own ally. `afterBlow` skipped the struck creature for
 * every ally it walked, so a Paladin taking a blow never gained the Zeal.
 *
 * @param {{before: number, after: number, self?: boolean, righteousFury?: number}} o
 * @returns {number}
 */
export function zealFromBlow({ before = 0, after = 0, self = false, righteousFury = 0 } = {}) {
  let gain = 0;
  if (after === 0 && before > 0 && (!self || ZEAL_DOWN_COUNTS_SELF)) gain += ZEAL_FRIENDLY_DOWN;
  if (before > after) gain += Math.max(0, Math.trunc(Number(righteousFury) || 0));
  return gain;
}

/**
 * 02 §7's Unkillable: *While you have Rage remaining, no single blow can reduce
 * you below 1 Health. Each time this saves you, lose all Rage.* The damage that
 * lands after the floor, and whether the floor saved them - which empties the
 * Rage (D-627, D-768).
 *
 * @param {{before: number, amount: number, rage: number, holds: boolean}} o
 * @returns {{amount: number, saved: boolean}}
 */
export function unkillableFloor({ before = 0, amount = 0, rage = 0, holds = false } = {}) {
  if (!holds || !(rage > 0)) return { amount, saved: false };
  // The ONE hold every catch in the system reads (D-777): `blow-doors.mjs#heldAt`.
  const held = heldAt({ before, amount, stay: 1 });
  return held.saved ? { amount: held.amount, saved: true } : { amount, saved: false };
}

/**
 * A pool's cap with the talents that lift it (04): Zealotry caps Zeal at 15. `ranks` is a
 * name-to-ranks lookup. **Hunter's Mark no longer lifts the Quarry cap** (the class talent
 * audit, D-1870: *Your attacks against your marked target add 1 to their damage per rank* -
 * a damage line gated on the `quarried` fact, `talent-effects.mjs`).
 *
 * **Sand's cap is the Hourglass's** (08 §9, D-848): `hourglass` is the one in the
 * Ranged slot (`sand.mjs#equippedHourglass`), and with none the cap is 0 - the
 * class item's printed 5 is the Common glass's and is never read on its own.
 */
export function capFor(pool, ranks = () => 0, { hourglass = null, chaMod = 0, conMod = 0, crowned = false, fel = 0, lastHunt = false, tier = 1, spellImmunity = false } = {}) {
  // **VALOR'S CAP IS THE TIER'S: 3, 5, 8, 10** (the Soulwarden page, D-2253): `tier` the character's. The class
  // item's printed cap is the tier 1 rung.
  if (pool?.name === VALOR) return valorCap(tier);
  // **MURMUR'S CAP IS 6** (the Voidcaller page, D-2254), whatever the class item prints.
  if (pool?.name === MURMUR) return MURMUR_CAP;
  // **SPELLCHARGE'S CAP IS 5, 10 WHILE SPELL IMMUNITY STANDS** (the Spellbreaker page, D-2255): `spellImmunity`
  // the effect's flag, handed in by the caller (`spellcharge.mjs#spellImmunityStands`).
  // 04's Hungering Steel lifts both caps by its rank (MY READING: *Your Spellcharge cap* is whichever stands).
  if (pool?.name === SPELLCHARGE) return spellchargeCap({ spellImmunity: spellImmunity === true }) + (Math.trunc(Number(ranks(HUNGERING_STEEL.name))) || 0) * HUNGERING_STEEL.perRank;
  // **TEMPO'S CAP IS 5, 8 WITH URSINE FURY, 10 WHILE THE LAST HUNT STANDS** (the Witch Hunter plan's
  // R1; 04's Ursine Fury, 02's The Last Hunt): `lastHunt` the feature's standing flag, handed in by
  // the caller. The class item's printed 5 is the base.
  if (pool?.name === TEMPO) return tempoCap({ ursineFury: ranks(URSINE_FURY) > 0, lastHunt: lastHunt === true });
  // **HATRED'S CAP IS 5 PLUS 2 FOR EACH 5 FEL CORRUPTION HELD** (the Demon Hunter plan's R5, C5):
  // `fel` is `hatred.mjs#felFor`'s reading, the one every Fel-scaling door asks. The class item's
  // printed 5 is the base.
  if (pool?.name === HATRED) return hatredCap(fel);
  // **TRIBUTE'S CAP IS 3 PLUS CHARISMA, NEVER BELOW 3** (02 §7; the plan's T1): 2 more with The
  // Crimson Throne (04), doubled while Crowned in Blood stands (`crowned`, its effect's flag). The
  // class item's printed 3 is the floor.
  if (pool?.name === TRIBUTE) return tributeCap({ chaMod, throne: ranks(CRIMSON_THRONE) > 0, crowned });
  if (pool?.name === SAND) return sandCap(hourglass);
  // **RUNIC POWER'S CAP IS 10 PLUS CHARISMA, NEVER BELOW 10** (the lead; D-943): `chaMod`
  // the character's Charisma modifier. The class item's printed 10 is the floor.
  if (pool?.name === RUNIC_POWER) return runicPowerCap(chaMod);
  // **ESSENCE'S CAP IS 3 PLUS CONSTITUTION, NEVER BELOW 3** (the lead: *"base plus
  // Constitution modifier"*, the base *3, never below 3*): `conMod` the character's
  // Constitution modifier. The class item's printed 3 is the floor.
  if (pool?.name === ESSENCE) return essenceCap(conMod);
  const max = pool?.max ?? 0;
  if (pool?.name === "zeal" && ranks("Zealotry") > 0) return 15;
  return max;
}
