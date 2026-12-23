/**
 * **THE DRUID REWORK, PURE** (0.20.0; Phases 4 and 5 of the Rogue / Druid / Ranger rework).
 *
 * Every rule here is plain data in, plain data out: no Foundry import, a Vitest beside it
 * (`druid-rework.test.mjs`). The doors that read these live in `effects/druid-rework.mjs`.
 *
 * - **Typhoon's push on a FAILED Test** (04: *each creature in a 30-foot cone makes a Body
 *   Resilience Test against your Spell DC or is pushed 10 feet per rank ... Your Hurricane
 *   class feature pushes and knocks down in the same way*): `druidFailPush`, the record the
 *   card carries for its Resist door.
 */

import { travelMovement } from "./shapes.mjs";

/**
 * **THE PUSH THE CARD'S FAILED RESIST MAKES**, or null. Read off the Use's own reading of its
 * granting talent (`class-talents.mjs#onUsePriestShaman`'s `push`, Typhoon's own Use) or of a
 * feature's patch (`pushFor`, Typhoon on Hurricane), and only where that push says `onFail`.
 * `from` is `user` (away from the user's token: Typhoon's cone is from you) or `area` (away
 * from the centre of the area the card placed: Hurricane).
 *
 * @param {{ps?: {push?: object|null}|null, areaPush?: object|null, item?: {name?: string}|null, sourceUuid?: string|null}} o
 * @returns {{feet: number, from: "user"|"area", by: string, source: string|null}|null}
 */
export function druidFailPush({ ps = null, areaPush = null, item = null, sourceUuid = null } = {}) {
  const own = ps?.push ?? null;
  if (own && own.onFail === true && Number(own.feet) > 0) {
    return { feet: Math.trunc(Number(own.feet)), from: own.from === "area" ? "area" : "user", by: String(item?.name ?? ""), source: sourceUuid ?? null };
  }
  if (areaPush && areaPush.onFail === true && Number(areaPush.feet) > 0) {
    return { feet: Math.trunc(Number(areaPush.feet)), from: areaPush.from === "user" ? "user" : "area", by: (areaPush.by ?? []).join(", "), source: sourceUuid ?? null };
  }
  return null;
}

/**
 * A card's `failPush` as it may stand, cleaned, or null.
 *
 * @param {unknown} raw
 */
export function cleanFailPush(raw) {
  if (!raw || typeof raw !== "object") return null;
  const feet = Math.trunc(Number(raw.feet)) || 0;
  if (feet <= 0) return null;
  return { feet, from: raw.from === "area" ? "area" : "user", by: typeof raw.by === "string" ? raw.by : "", source: typeof raw.source === "string" && raw.source ? raw.source : null };
}

/**
 * **WHAT A TRAVEL SHAPE'S ROW GIVES THE CHARACTER'S DERIVED MOVEMENT** (02's travel shapes:
 * *you keep your own statistics apart from what its row gives*), read by `CharacterData`
 * through `rules/shapes.mjs#travelMovement`. The Stag: Speed 70. The Reef shark: Speed 70
 * swum (`swim`, one times the Speed), *only swims* (`aquaticOnly`, a walking pace of 0) and
 * breathes water. The Strigid owl: a flying pace of the tier's plus 30 and the character's
 * own Speed on the ground. Null for any other kind.
 *
 * @param {string} kind
 * @param {{tier?: number}} o
 * @returns {{speed?: number, fly?: number, senses: string[]}|null}
 */
export function travelReading(kind, { tier = 1 } = {}) {
  const m = travelMovement(kind, { tier });
  if (!m) return null;
  const out = { senses: [] };
  if (Number(m.speed) > 0) out.speed = Number(m.speed);
  if (Number(m.swim) > 0) {
    out.speed = Number(m.swim);
    out.senses.push("swim");
  }
  if (m.swimOnly) out.senses.push("aquaticOnly");
  if (m.breathesWater) out.senses.push("waterBreathing");
  if (Number(m.fly) > 0) out.fly = Number(m.fly);
  return out;
}

/* -------------------------------------------- */
/*  Oakskin (02, level 7)                        */
/* -------------------------------------------- */

/**
 * **02's OAKSKIN**: *As a Reaction when an attack or a spell deals damage to you, spend 3 Mana. Reduce
 * that damage by twice your tier, and you have 1 more Armor Point at every location until the start of
 * your next turn.* The Mana is the feature row's (`class-features.mjs`, paid by `useFeature` in Ferocity in
 * a Shapeshift form); these are the rest of its numbers.
 */
export const OAKSKIN = Object.freeze({ perTier: 2, ap: 1, kinds: Object.freeze(["attack", "spell"]) });

/** The refusals Oakskin's press is judged by, lang keys under `AZEROTH.Druid.Oakskin`. */
export const OAKSKIN_REFUSALS = Object.freeze({
  card: "AZEROTH.Druid.Oakskin.FromCard",
  kind: "AZEROTH.Druid.Oakskin.NotDamage",
  own: "AZEROTH.Druid.Oakskin.NotYours",
  damage: "AZEROTH.Druid.Oakskin.NoDamage",
  answered: "AZEROTH.Druid.Oakskin.Answered",
  applied: "AZEROTH.Druid.Oakskin.Applied"
});

/**
 * **WHY OAKSKIN CANNOT ANSWER THIS ROW**, a lang key or null. Asked before anything is paid, and again
 * when the card draws the row.
 *
 * @param {{named?: boolean, kind?: string|null, notAttack?: boolean, own?: boolean, row?: object|null, stage?: string|null}} o
 *   `row` the card's `damageByTarget` row; `stage` the tracked attack's stage for the row, where the card tracks one
 */
export function oakskinRefusal({ named = false, kind = null, notAttack = false, own = false, row = null, stage = null } = {}) {
  if (!named) return OAKSKIN_REFUSALS.card;
  if (!OAKSKIN.kinds.includes(kind) || notAttack === true) return OAKSKIN_REFUSALS.kind;
  if (!own) return OAKSKIN_REFUSALS.own;
  const damage = Math.trunc(Number(row?.damage)) || 0;
  if (!row || damage <= 0 || row.hit === false || row.withdrawn === true) return OAKSKIN_REFUSALS.damage;
  if (row.reaction) return OAKSKIN_REFUSALS.answered;
  if (stage && stage !== "pending") return OAKSKIN_REFUSALS.applied;
  return null;
}

/** What Oakskin takes off the blow: twice the tier. */
export function oakskinAmount(tier = 1) {
  return OAKSKIN.perTier * Math.max(1, Math.trunc(Number(tier)) || 1);
}

/**
 * The mark Oakskin leaves on the Druid (`flags.azeroth-rpg.mitigate`, the one lane a Parry and a Block
 * ride, spent by the card's own Apply at `AzerothActor#applyDamage`).
 *
 * @param {{name?: string, tier?: number, messageId: string}} o
 */
export function oakskinMark({ name = "", tier = 1, messageId } = {}) {
  return { name: String(name), halve: false, amount: oakskinAmount(tier), negate: false, reaction: "oakskin", messageId: String(messageId ?? "") };
}

/**
 * The Armor Point changes Oakskin lays (`final`, so they land after the derived Armor Points): one at every
 * location the creature has.
 *
 * @param {string[]} locations
 */
export function oakskinChanges(locations = []) {
  return (locations ?? []).map(location => ({ key: `system.ap.${location}`, type: "add", value: String(OAKSKIN.ap), phase: "final" }));
}

/* -------------------------------------------- */
/*  Second Spring (02, level 17)                 */
/* -------------------------------------------- */

/**
 * **02's SECOND SPRING**: *one ally within 30 feet who died within the last minute returns to life at 1
 * Health, keeping its Critical Injuries.* The Mana, the action, the DC 20 Casting Test and the once a Long
 * Rest are the feature row's.
 */
export const SECOND_SPRING = Object.freeze({ feet: 30, seconds: 60, health: 1 });

/** The refusals Second Spring is judged by, lang keys under `AZEROTH.Druid.SecondSpring`. */
export const SECOND_SPRING_REFUSALS = Object.freeze({
  one: "AZEROTH.Druid.SecondSpring.One",
  self: "AZEROTH.Druid.SecondSpring.Self",
  ally: "AZEROTH.Druid.SecondSpring.NotAlly",
  dead: "AZEROTH.Druid.SecondSpring.NotDead",
  late: "AZEROTH.Druid.SecondSpring.Late",
  unrecorded: "AZEROTH.Druid.SecondSpring.Unrecorded",
  far: "AZEROTH.Druid.SecondSpring.Far"
});

/** The flag the death watch stamps a creature's death time in (world seconds). */
export const DIED_AT_FLAG = "diedAt";

/**
 * **WHETHER A CREATURE IS DEAD, AND WHEN IT DIED** (MY READING of *died within the last minute*): a character
 * is dead at its last Death Step (05's Dying track, `deathSteps >= deathStepLimit`), at the time its third step
 * recorded (`flags.azeroth-rpg.thirdStep.time`), or under the defeated mark; any other creature is dead as
 * `raise.mjs#isCorpse` reads a corpse (the defeated mark, or 0 Health). The time is the latest of the third
 * step's and the death watch's stamp (`DIED_AT_FLAG`), in world seconds; null where neither was recorded.
 *
 * @param {{character?: boolean, steps?: number, limit?: number, thirdStepTime?: number|null, defeated?: boolean,
 *   health?: number|null, diedAt?: number|null}} o
 * @returns {{dead: boolean, at: number|null}}
 */
export function deathOf({ character = true, steps = 0, limit = 3, thirdStepTime = null, defeated = false, health = null, diedAt = null } = {}) {
  const lastStep = character && (Math.trunc(Number(steps)) || 0) >= Math.max(1, Math.trunc(Number(limit)) || 3);
  const corpse = defeated === true || (!character && typeof health === "number" && Number.isFinite(health) && health <= 0);
  const dead = lastStep || corpse;
  const times = [lastStep ? thirdStepTime : null, diedAt]
    .filter(t => t !== null && t !== undefined && t !== "" && Number.isFinite(Number(t))).map(Number);
  return { dead, at: dead && times.length ? Math.max(...times) : null };
}

/**
 * **WHY SECOND SPRING CANNOT CALL THIS CREATURE BACK**, a lang key or null: one creature named, not the Druid,
 * an ally (D-755's one reading), dead, dead no more than a minute of world time ago, within 30 feet. An
 * unmeasured distance (no token on the board) is not refused, as 04's Ancestral Spirit reads it.
 *
 * @param {{named?: number, self?: boolean, ally?: boolean, dead?: boolean, at?: number|null, now?: number,
 *   distance?: number|null}} o
 */
export function secondSpringRefusal({ named = 0, self = false, ally = false, dead = false, at = null, now = 0, distance = null } = {}) {
  if ((Math.trunc(Number(named)) || 0) !== 1) return SECOND_SPRING_REFUSALS.one;
  if (self) return SECOND_SPRING_REFUSALS.self;
  if (!ally) return SECOND_SPRING_REFUSALS.ally;
  if (!dead) return SECOND_SPRING_REFUSALS.dead;
  // A death with no time recorded (the death watch runs on the active GM's client and saw none) is refused in its
  // own words, never as *more than a minute ago*, which it may not be (the fix pass; MY READING).
  if (at === null || at === undefined || at === "" || !Number.isFinite(Number(at))) return SECOND_SPRING_REFUSALS.unrecorded;
  if (Number(now) - Number(at) > SECOND_SPRING.seconds) return SECOND_SPRING_REFUSALS.late;
  if (distance !== null && (typeof distance !== "number" || distance > SECOND_SPRING.feet)) return SECOND_SPRING_REFUSALS.far;
  return null;
}

/* -------------------------------------------- */
/*  Tranquillity (04)                            */
/* -------------------------------------------- */

/**
 * **THE CONDITIONS A HEAL ENDS** (04's Tranquillity: *... and **Frightened** and **Charmed** end on it*), off
 * the granting talent's `onUse.endsConditions`, cleaned to condition keys the caller knows; an empty list for
 * any other Use.
 *
 * @param {unknown} raw
 * @param {string[]} known  the condition keys (`AZEROTH.conditions`)
 */
export function endsConditionsOf(raw, known = []) {
  if (!Array.isArray(raw)) return [];
  const set = new Set(known ?? []);
  return [...new Set(raw.filter(c => typeof c === "string" && set.has(c)))].sort();
}

/* -------------------------------------------- */
/*  Every-school Wards, restamped (O-143, O-974) */
/* -------------------------------------------- */

/**
 * The spells whose `applies.changes` 0.20.0 newly reads off 07: Tree of Life's AP 4 and Ward 4 (O-143), Soulshield's
 * Ward 4 and Aegis's Ward 2 against every school (O-974).
 */
export const RESTAMPED_SPELLS = Object.freeze(["tree-of-life", "soulshield", "aegis"]);

/**
 * **A HELD COPY OF ONE OF THESE TAKES ITS PACK COPY'S CHANGES** (migration 0.20.0, D-665's rule): the update, or null. Only
 * where the held copy still stores the old pack value (no change at all, which every pack before 0.20.0 carried);
 * a GM's own changes are kept, and a copy that already has them writes nothing, so a second run is a no-op.
 *
 * @param {object|null} raw   the held spell's stored system
 * @param {object|null} pack  the pack copy's system
 * @returns {{"system.applies.changes": object[]}|null}
 */
export function spellAppliesRestamp(raw, pack) {
  if (!raw || !RESTAMPED_SPELLS.includes(raw.identifier)) return null;
  const next = pack?.applies?.changes;
  if (!Array.isArray(next) || !next.length) return null;
  const held = raw.applies?.changes;
  if (Array.isArray(held) && held.length) return null;
  return { "system.applies.changes": next.map(c => ({ ...c })) };
}

/* -------------------------------------------- */
/*  The Combat tab's Forms panel                 */
/* -------------------------------------------- */

/** The trade window's three states the panel says in words, lang keys under `AZEROTH.Druid.Forms`. */
export const FORMS_TRADE_STATES = Object.freeze({ open: "TradeOpen", used: "TradeUsed", closed: "TradeClosed" });

/**
 * **THE DRUID'S FORMS PANEL, AS FACTS** (0.20.0; the Combat tab, beside the other class panels): the forms known
 * against 02's count at the Druid's level, the Long Rest trade's state (`open` while this rest's window stands
 * untraded, `used` once traded, `closed` otherwise), whether **Trade a form** may be pressed, and the shape worn now
 * (`travel` names a travel shape's kind). Pure; `effects/druid-rework.mjs#druidPanelFor` reads the world and words it.
 *
 * @param {{known?: string[], max?: number, window?: {traded?: boolean}|null, shape?: {kind?: string, forms?: object[]}|null,
 *   travelKinds?: string[]}} o
 * @returns {{known: string[], count: number, max: number, trade: string, canTrade: boolean,
 *   current: {name: string, travel: string|null}|null}}
 */
export function druidPanel({ known = [], max = 0, window = null, shape = null, travelKinds = [] } = {}) {
  const names = (Array.isArray(known) ? known : []).map(String).filter(Boolean);
  const trade = !window ? "closed" : window.traded === true ? "used" : "open";
  const kind = shape?.kind ?? null;
  const travel = kind && travelKinds.includes(kind) ? kind : null;
  const forms = (shape?.forms ?? []).map(f => f?.name).filter(Boolean);
  const current = kind ? { name: forms.join(" / "), travel } : null;
  return {
    known: names, count: names.length, max: Math.max(0, Math.trunc(Number(max)) || 0),
    trade, canTrade: trade === "open" && names.length > 0, current
  };
}
