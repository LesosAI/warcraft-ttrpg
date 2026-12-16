/**
 * **THE VOIDCALLER'S CLASS FEATURES, AS LAW** (02 §7's Voidcaller table, its *Murmur and the Void* section and
 * its **Unspeakable** table; 10's *The Voidcaller's Void*; the three-classes plan, slice VC-A). Pure: no Foundry
 * imports (CLAUDE.md §3). The doors are `effects/voidcaller-features.mjs`; Murmur's own numbers are
 * `rules/murmur.mjs`; the Voidcaller's Void ladder is `rules/corruption-effects.mjs#VOIDCALLER_VOID`.
 *
 * Every number a door reads lives in `VOIDCALLER_RULES` once, and `voidcaller-features.test.mjs` reads it back off
 * 02's own sentences.
 */

/** The class's identifier and its 02 name. */
export const VOIDCALLER_CLASS = "Voidcaller";

/** Every feature's number, one home each (02 §7). */
export const VOIDCALLER_RULES = Object.freeze({
  // *As a Half-Action, spend 2 Murmur. One creature you can see within 30 feet makes a Spirit Resilience Test against
  // your Spell DC. On a failure it is Frightened of you until the end of its next turn.*
  dreadGaze: Object.freeze({ name: "Dread Gaze", action: "half", pool: "murmur", cost: 2, feet: 30, resist: "spirit" }),
  // *Choose one benefit from the Unspeakable table for each 2 Murmur you spend. You may choose each benefit once a casting.*
  unspeakable: Object.freeze({ name: "Unspeakable", pool: "murmur", per: 2, hollowing: 2, school: "shadow" }),
  // *Spend 1 minute within 60 feet of a creature you can see, and spend 2 Mana.*
  hearTheDark: Object.freeze({ name: "Hear the Dark", pool: "mana", cost: 2, feet: 60, resist: "spirit", seconds: 60 }),
  // *you may use your Reaction and spend 3 Murmur before it rolls ... within 30 feet*
  voicesTurn: Object.freeze({ name: "The Voices Turn", action: "reaction", pool: "murmur", cost: 3, feet: 30, resist: "spirit" }),
  // *you may lower your Void by any amount up to your tier*
  unheard: Object.freeze({ name: "Unheard", track: "void" }),
  // *Once a round ... spend 1 Murmur. Each other enemy within 10 feet of it that can see it*
  dreadSpreads: Object.freeze({ name: "Dread Spreads", pool: "murmur", cost: 1, feet: 10, resist: "spirit" }),
  // *You cannot be Frightened or Charmed*
  nothingLeftToFear: Object.freeze({ name: "Nothing Left to Fear", immune: Object.freeze(["frightened", "charmed"]) }),
  // *As an action, spend 8 Mana. Choose a 40 ft radius you can see within 120 feet. For 1 minute*
  thousandEyes: Object.freeze({ name: "A Thousand Eyes", action: "action", pool: "mana", cost: 8, radius: 40, range: 120, seconds: 60, resist: "spirit" }),
  // *As an action, spend 12 Mana. Choose up to five creatures you can see within 60 feet.*
  unbearableTruth: Object.freeze({ name: "The Unbearable Truth", action: "action", pool: "mana", cost: 12, feet: 60, max: 5, resist: "spirit" }),
  // *As a Half-Action, spend 15 Mana and gain 1 Void ... For 1 minute ... Ward 8 (Shadow) ... within 30 feet of you*
  faceBeneath: Object.freeze({ name: "The Face Beneath", action: "half", pool: "mana", cost: 15, void: 1, ward: 8, school: "shadow", seconds: 60, feet: 30, resist: "spirit" })
});

/** The **Unspeakable** table's three benefits, in 02's order. */
export const UNSPEAKABLE_BENEFITS = Object.freeze(["dreadful", "insistent", "hollowing"]);

/** Hear the Dark's four questions, in 02's order (*what it fears most in this place, what it hides ..., whom it
 * answers to, or whether it means you or your allies harm*). The GM answers (D2 §12). */
export const HEAR_THE_DARK_QUESTIONS = Object.freeze(["fears", "hides", "answers", "harm"]);

/** The flag the Face Beneath's minute carries on the Voidcaller's effect. */
export const FACE_FLAG = "vcFace";
/** The flag A Thousand Eyes' minute carries: `{centre: {x, y, sceneId}, radius}`. */
export const EYES_FLAG = "vcEyes";
/** The actor flag Hear the Dark records the creatures it has heard since the last Long Rest under. */
export const HEARD_FLAG = "vcHeard";
/** The actor flag that says Brimming took the Reaction, read by the sheet's chip: `{round, combat}`. */
export const BRIMMED_FLAG = "vcBrimmed";
/** The prompt purposes the Voidcaller's Tests ride (`effects/prompts.mjs`, `dice/chat.mjs#rollResists`). */
export const VC_PURPOSES = Object.freeze({ brimming: "vcBrimming", dread: "vcDread", spreads: "vcSpreads", voices: "vcVoices", hear: "vcHear" });

const int = v => Math.trunc(Number(v)) || 0;

/** Whether a creature has no mind (14's *Mindless* type marker): *A creature with no mind is unaffected*. */
export function hasNoMind(system = {}) {
  return String(system?.typeMarker ?? "").toLowerCase() === "mindless";
}

/**
 * **UNSPEAKABLE, PRICED AND JUDGED** (*When you cast a Shadow spell, you may spend Murmur before you make its Casting
 * Test. Choose one benefit ... for each 2 Murmur ... each benefit once a casting. The Murmur is spent even if the
 * Casting Test fails*). Judged before the budget; the price is 2 a benefit.
 *
 * @param {{picks?: string[], murmur?: number, school?: string}} o
 * @returns {{picks: string[], cost: number, refusal: null|"notShadow"|"unknown"|"twice"|"short"}}
 */
export function unspeakablePlan({ picks = [], murmur = 0, school = "" } = {}) {
  const list = Array.isArray(picks) ? picks.filter(p => p !== null && p !== undefined && p !== "") : [];
  if (!list.length) return { picks: [], cost: 0, refusal: null };
  if (school !== VOIDCALLER_RULES.unspeakable.school) return { picks: [], cost: 0, refusal: "notShadow" };
  if (list.some(p => !UNSPEAKABLE_BENEFITS.includes(p))) return { picks: [], cost: 0, refusal: "unknown" };
  if (new Set(list).size !== list.length) return { picks: [], cost: 0, refusal: "twice" };
  const ordered = UNSPEAKABLE_BENEFITS.filter(b => list.includes(b));
  const cost = ordered.length * VOIDCALLER_RULES.unspeakable.per;
  if (Math.max(0, int(murmur)) < cost) return { picks: ordered, cost, refusal: "short" };
  return { picks: ordered, cost, refusal: null };
}

/** The phrase each benefit's line prints (`AZEROTH.TalentLine.Does.*`). */
const UNSPEAKABLE_DOES = Object.freeze({
  dreadful: "AZEROTH.TalentLine.Does.unspeakableDreadful",
  insistent: "AZEROTH.TalentLine.Does.unspeakableInsistent",
  hollowing: "AZEROTH.TalentLine.Does.unspeakableHollowing"
});

/**
 * **UNSPEAKABLE'S LINES ON A SHADOW SPELL'S DIALOG** (Fel Surge's shape, `castLineOffer`): one unticked line a
 * benefit, each 2 Murmur, greyed with its reason where fewer than 2 Murmur are held. None for a spell of another
 * school or a character without the feature. `castSpell` judges the ticked ones again, whole, through
 * `unspeakablePlan` before anything is paid.
 *
 * @param {{holds?: boolean, murmur?: number, school?: string}} o
 * @returns {Array<object>}  `talentLines` rows, kind `unspeakable`, each with its `benefit`
 */
export function unspeakableLines({ holds = false, murmur = 0, school = "" } = {}) {
  if (holds !== true || school !== VOIDCALLER_RULES.unspeakable.school) return [];
  const held = Math.max(0, int(murmur));
  const short = held < VOIDCALLER_RULES.unspeakable.per;
  return UNSPEAKABLE_BENEFITS.map(benefit => ({
    id: `talent-line-unspeakable-${benefit}`, identifier: `unspeakable-${benefit}`, name: VOIDCALLER_RULES.unspeakable.name,
    kind: "unspeakable", benefit, amount: VOIDCALLER_RULES.unspeakable.per, left: held, available: !short,
    reason: short ? "AZEROTH.Voidcaller.Unspeakable.Refuse.short" : null, doesKey: UNSPEAKABLE_DOES[benefit]
  }));
}

/** Hollowing's Ward pierce against Shadow: 2 while it is chosen, else 0. */
export function hollowingPierce(picks = []) {
  return (picks ?? []).includes("hollowing") ? VOIDCALLER_RULES.unspeakable.hollowing : 0;
}

/**
 * **UNHEARD'S CHOICES** (*lower your Void by any amount up to your tier ... cannot fall below 0*; 10: *Unheard
 * still lowers its Void at 20*): 0 to the lower of the tier and the Void held, in order.
 *
 * @param {{tier?: number, value?: number}} o
 * @returns {number[]}
 */
export function unheardChoices({ tier = 1, value = 0 } = {}) {
  const top = Math.max(0, Math.min(Math.max(1, Math.min(4, int(tier) || 1)), Math.min(20, Math.max(0, int(value)))));
  return Array.from({ length: top + 1 }, (_, i) => i);
}

/**
 * **WHAT UNHEARD TAKES OFF** (10: *the one exception to section 9's rule that an ended track cannot be reduced*):
 * the points, capped at the tier, floored at 0 - at 20 too.
 *
 * @param {{tier?: number, before?: number, points?: number}} o
 * @returns {{after: number, lost: number, refused: null|"none"}}
 */
export function unheardLowering({ tier = 1, before = 0, points = 0 } = {}) {
  const b = Math.min(20, Math.max(0, int(before)));
  const p = Math.min(Math.max(1, Math.min(4, int(tier) || 1)), Math.max(0, int(points)));
  if (!p || !b) return { after: b, lost: 0, refused: "none" };
  const after = Math.max(0, b - p);
  return { after, lost: b - after, refused: null };
}

/**
 * **WHETHER BRIMMING ASKS, AND HOW** (02's *Brimming*; *For the duration, **Brimming** asks you for no Test*):
 * `none` where the gain spilled nothing or the round already asked, `free` under The Face Beneath, `test`
 * otherwise. The Face Beneath's spill still takes the round's mark (MY READING: *once a round at most* counts
 * the asking, and the feature only waives the Test).
 *
 * @param {{brimming?: boolean, askedThisRound?: boolean, faceBeneath?: boolean}} o
 * @returns {"none"|"free"|"test"}
 */
export function brimmingStep({ brimming = false, askedThisRound = false, faceBeneath = false } = {}) {
  if (brimming !== true || askedThisRound === true) return "none";
  return faceBeneath === true ? "free" : "test";
}

/**
 * **HEAR THE DARK, JUDGED** (*You may use this on the same creature once between Long Rests. A creature with no
 * mind is unaffected*): one creature named, not the caster, with a mind, not heard since the last Long Rest.
 *
 * @param {{count?: number, self?: boolean, mindless?: boolean, heard?: string[], id?: string|null}} o
 * @returns {null|"noTarget"|"self"|"mindless"|"heard"}
 */
export function hearTheDarkRefusal({ count = 0, self = false, mindless = false, heard = [], id = null } = {}) {
  if (int(count) !== 1) return "noTarget";
  if (self) return "self";
  if (mindless) return "mindless";
  if (id && (heard ?? []).includes(id)) return "heard";
  return null;
}

/**
 * **THE VOICES TURN, JUDGED** before the attacker rolls: a Reaction left, 3 Murmur, the attacker within 30 feet
 * (unmeasured passes, as a card's distance does), with a mind, and not the Voidcaller itself.
 *
 * @returns {null|"self"|"reaction"|"murmur"|"far"|"mindless"}
 */
export function voicesTurnRefusal({ self = false, reactions = 0, murmur = 0, feet = null, mindless = false } = {}) {
  if (self) return "self";
  if (int(reactions) < 1) return "reaction";
  if (int(murmur) < VOIDCALLER_RULES.voicesTurn.cost) return "murmur";
  if (feet !== null && feet !== undefined && Number(feet) > VOIDCALLER_RULES.voicesTurn.feet) return "far";
  if (mindless) return "mindless";
  return null;
}

/**
 * **THE TURNED ATTACK'S NEW TARGETS** (*another creature of your choice within its reach or range, which may be its
 * own ally. If no other creature is there, the attack is lost*): every creature but the attacker and the creature
 * it meant, within `reach` feet (an unmeasured one counts), sorted by name for a stable chooser.
 *
 * @param {{others?: Array<{id: string, name?: string, feet?: number|null}>, attackerId?: string, targetId?: string, reach?: number}} o
 * @returns {Array<{id: string, name?: string, feet?: number|null}>}
 */
export function voicesTurnChoices({ others = [], attackerId = null, targetId = null, reach = 5 } = {}) {
  return (others ?? [])
    .filter(o => o?.id && o.id !== attackerId && o.id !== targetId)
    .filter(o => o.feet === null || o.feet === undefined || Number(o.feet) <= Number(reach))
    .sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? "")) || String(a.id).localeCompare(String(b.id)));
}

/**
 * **HOW FAR A TURNED ATTACK MAY GO** (*within its reach or range*): the farthest way the weapon or row may strike -
 * its reach in the hand (5 feet, 10 with Reach), and where it shoots or is thrown, twice its range (06's long band;
 * past it there is no attack to make). Read by the attack doors before `voicesTurnChoices` (FIX-2 M3).
 *
 * @param {{reach?: number|null, range?: number|null, thrown?: number|null}} o
 * @returns {number}
 */
export function voicesTurnReach({ reach = 5, range = null, thrown = null } = {}) {
  const feet = [Number(reach) || 5];
  for (const r of [range, thrown]) if (Number(r) > 0) feet.push(2 * Number(r));
  return Math.max(...feet);
}

/**
 * **DREAD SPREADS' CREATURES** (*Each other enemy within 10 feet of it that can see it ... A creature with no mind
 * is unaffected*): enemies of the Voidcaller, not the frightened one, within 10 feet of it, with a mind, that can see
 * it. `hidden` is the door's reading of the board's sight line from each to the frightened creature
 * (`canvas/sight-line.mjs#seesToken`, false where a wall stands between or it is Blinded; FIX-2 m3).
 *
 * @param {{others?: Array<{id: string, enemy?: boolean, feet?: number|null, mindless?: boolean, hidden?: boolean}>, frightenedId?: string}} o
 * @returns {string[]}
 */
export function dreadSpreadsTargets({ others = [], frightenedId = null } = {}) {
  return (others ?? [])
    .filter(o => o?.id && o.id !== frightenedId && o.enemy === true && o.mindless !== true && o.hidden !== true)
    .filter(o => o.feet !== null && o.feet !== undefined && Number(o.feet) <= VOIDCALLER_RULES.dreadSpreads.feet)
    .map(o => o.id)
    .sort();
}

/**
 * **WHAT A FAILED OR PASSED TEST LAYS** for the Voidcaller's dread (02 §7), by the feature that asked it:
 *
 * - `dread` (Dread Gaze, Dread Spreads, the Face Beneath): a failure is Frightened of you until the end of its next
 *   turn; under the Face Beneath, a creature already Frightened of you when it failed is Stunned until the end of
 *   its turn instead.
 * - `eyes` (A Thousand Eyes): a failure is Frightened of you until the end of its turn.
 * - `truth` (The Unbearable Truth): a failure is Stunned, a success Frightened of you, each until the end of its
 *   next turn.
 *
 * @param {{kind: "dread"|"eyes"|"face"|"truth", passed: boolean, frightenedOfYou?: boolean}} o
 * @returns {null|{condition: string, until: "targetTurnEnd"|"endOfTurn"}}
 */
export function dreadOutcome({ kind = "dread", passed = false, frightenedOfYou = false } = {}) {
  if (kind === "truth") return passed ? { condition: "frightened", until: "targetTurnEnd" } : { condition: "stunned", until: "targetTurnEnd" };
  if (passed) return null;
  if (kind === "eyes") return { condition: "frightened", until: "endOfTurn" };
  if (kind === "face" && frightenedOfYou) return { condition: "stunned", until: "endOfTurn" };
  return { condition: "frightened", until: "targetTurnEnd" };
}

/**
 * **WHICH STANDING DREAD ASKS A CREATURE WHOSE TURN STARTS** (the Face Beneath: *Each enemy that starts its turn
 * within 30 feet of you and can see you*; A Thousand Eyes: *Each enemy that starts its turn in the area*). An enemy
 * with a mind, measured, never a token hidden from the table. The Face's *can see you* is `sees`, read off the board's
 * sight line by the door (`canvas/sight-line.mjs#seesToken`; FIX-2 m3); the Eyes' area names no sight, so `sees` never
 * reaches it.
 *
 * @param {{enemy?: boolean, mindless?: boolean, hidden?: boolean, sees?: boolean, faceFeet?: number|null, face?: boolean,
 *   eyesFeet?: number|null, eyes?: boolean}} o
 * @returns {Array<"face"|"eyes">}
 */
export function standingDreadAsks({ enemy = false, mindless = false, hidden = false, sees = true, face = false, faceFeet = null, eyes = false, eyesFeet = null, eyesRadius = VOIDCALLER_RULES.thousandEyes.radius } = {}) {
  if (!enemy || mindless || hidden) return [];
  const out = [];
  if (face && sees !== false && faceFeet !== null && faceFeet !== undefined && Number(faceFeet) <= VOIDCALLER_RULES.faceBeneath.feet) out.push("face");
  if (eyes && eyesFeet !== null && eyesFeet !== undefined && Number(eyesFeet) <= (Number(eyesRadius) || VOIDCALLER_RULES.thousandEyes.radius)) out.push("eyes");
  return out;
}

/** Spoken to, at Void 10 (10's *The Voidcaller's Void*): the Fatigue it gives as the Void reaches it. */
export const SPOKEN_TO = Object.freeze({ at: 10, fatigue: 1 });

/**
 * **SPOKEN TO'S FATIGUE, TAKEN AS THE VOID REACHES IT** (10's table: *1 Fatigue that does not clear on a Long Rest. A
 * restorative tonic or any other treatment for Fatigue can take it away*; FIX-2 R2 m1, superseding D-2514's floor-only
 * reading). The Fatigue the write must add: 1 where a Voidcaller's Void rises from under 10 to 10 or more, else 0. The
 * rest's `restFatigueFloor` then keeps it, a treatment may take it, and reaching 10 again after **Unheard** took the
 * Void under gives it again (*Each one applies from the moment the Void reaches it*). Capped at `max` Fatigue.
 *
 * @param {{voidcaller?: boolean, before?: number, after?: number, fatigue?: number, max?: number}} o
 * @returns {number}  the Fatigue to add (0 or 1)
 */
export function spokenToFatigue({ voidcaller = false, before = 0, after = 0, fatigue = 0, max = 6 } = {}) {
  if (voidcaller !== true) return 0;
  if (!(int(before) < SPOKEN_TO.at && int(after) >= SPOKEN_TO.at)) return 0;
  return Math.max(0, Math.min(SPOKEN_TO.fatigue, int(max) - int(fatigue)));
}

/** The Face Beneath's Ward against Shadow, ADDED to what is there and capped at 10 by `ward.mjs#wardCap` after. */
export function faceWard(ward = {}) {
  ward.shadow = (Number(ward.shadow) || 0) + VOIDCALLER_RULES.faceBeneath.ward;
  return ward;
}
