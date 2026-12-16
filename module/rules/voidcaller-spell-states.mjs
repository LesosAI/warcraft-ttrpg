/**
 * **WHAT THE VOIDCALLER'S SPELLS LEAVE STANDING** (07 §14; the three-classes plan, VC-C2). Pure: no Foundry import.
 * The doors are `effects/voidcaller-spell-states.mjs`; the census is `rules/voidcaller-spells.mjs`.
 *
 * - **The compelled attack** (Gibbering Chorus, Riot of Voices, Madness of Yogg-Saron): *makes its first Attack Test
 *   against the creature nearest to it other than itself, ally or not* / *makes one attack against the creature nearest
 *   to it ... and takes no other action*. A mark on the creature, judged at the attack door before the budget.
 * - **Night Terror's spoiled Long Rest**: *that Long Rest restores no Health, Mana or Power, does not refresh its
 *   Resolve and removes no Fatigue*, once each Long Rest.
 * - **Lure of the Deep's point**: *Choose a point within 60 feet of the target ... it spends its next turn moving toward
 *   that point ... both its Half-Actions to Move and takes no Reaction until its turn ends. Damage it takes ends the spell*.
 * - **Hollow Calm**: *cannot be Frightened by any creature but you, and each has a Boon on Spirit Resilience Tests
 *   against being Charmed*.
 * - **Devouring Dark**: *Each Sustained spell of tier 3 or lower whose area overlaps the area ends. Each effect of a
 *   spell of tier 3 or lower on a creature in the area ends. In a fight, gain 1 Murmur for each spell ended this way.*
 * - **Lidless Watch's sight**: *You see in every direction at once, and you see in darkness out to 30 feet*.
 * - **Gaze of C'Thun's sight**: *You and your allies see invisible creatures in the area*.
 * - **N'Zoth's Maw**: *it sinks into the ground ... takes 8 Shadow damage at the end of each of its turns. When the
 *   duration ends it returns Prone in the space it left, or the nearest open space*.
 * - **Between the Walls' Fatigue Test**, **What the Walls Heard's once a day in a place** and **Overheard Thoughts'
 *   Mindstatic**: the mechanical halves of three spells whose answer stays the GM's.
 */

const flat = html => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
// A null, an undefined or an empty string is no number (`Number(null)` is 0, which read an unmeasured creature as nearest).
const numberOrNull = n => (n === null || n === undefined || n === "" ? null : (Number.isFinite(Number(n)) ? Number(n) : null));
const whole = n => { const v = numberOrNull(n); return v === null ? null : Math.trunc(v); };
const SCOPE = "azeroth-rpg";

/** The flags every state below rides on its own Active Effect. */
export const VC_STATE = Object.freeze({
  compelled: "vcCompelled",
  nightTerror: "vcNightTerror",
  lure: "vcLure",
  maw: "vcMaw",
  lidless: "vcLidless",
  wallsHeard: "vcWallsHeard"
});

/** The spells whose doors live here, by identifier. */
export const VC_STATE_SPELLS = Object.freeze({
  lidless: "lidless-watch",
  chorus: "gibbering-chorus",
  riot: "riot-of-voices",
  madness: "madness-of-yogg-saron",
  nightTerror: "night-terror",
  lure: "lure-of-the-deep",
  hollowCalm: "hollow-calm",
  devour: "devouring-dark",
  between: "between-the-walls",
  gaze: "gaze-of-cthun",
  maw: "nzoths-maw",
  overheard: "overheard-thoughts",
  wallsHeard: "what-the-walls-heard",
  mindstatic: "mindstatic"
});

/** Whether an effect stands (not switched off, suppressed or expired). */
export function stands(e) {
  return Boolean(e) && e.disabled !== true && e.active !== false && e.isSuppressed !== true && e.duration?.expired !== true;
}

/** The flag record of the first standing effect carrying `flag`, or null. */
export function stateOf(effects = [], flag) {
  for (const e of effects ?? []) {
    if (!stands(e)) continue;
    const rec = e?.flags?.[SCOPE]?.[flag];
    if (rec && typeof rec === "object") return rec;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/*  The compelled attack                                                */
/* ------------------------------------------------------------------ */

/**
 * **THE COMPELLED ATTACK, READ** off 07's words: `first` for Gibbering Chorus (its first Attack Test goes at the
 * nearest creature, the rest of its turn is its own), `only` for Riot of Voices and Madness of Yogg-Saron (one attack
 * at the nearest and no other action). `span` is `nextTurn` or `duration` (*for the duration, on each of its turns*),
 * and `repeats` where *It repeats the Test at the end of each of its turns*.
 * @returns {{mode: "first"|"only", span: "nextTurn"|"duration", repeats: boolean}|null}
 */
export function readCompelled(effect = "") {
  const t = flat(effect);
  if (/makes its first Attack Test against the creature nearest to it other than itself/i.test(t)) {
    return { mode: "first", span: "nextTurn", repeats: false };
  }
  if (!/makes one attack against the creature nearest to it other than itself, ally or not, and takes no other action/i.test(t)) return null;
  return {
    mode: "only",
    span: /\bfor the duration, on each of its turns\b/i.test(t) ? "duration" : "nextTurn",
    repeats: /\brepeats the Test at the end of each of its turns\b/i.test(t)
  };
}

/**
 * **THE NEAREST CREATURES** other than the one compelled: the keys of every row at the least distance (a tie keeps
 * every creature at it - *the creature nearest*, and two at one distance are both nearest; MY READING). A row with
 * no measured distance is left out.
 *
 * @param {Array<{key: string, feet: number|null}>} rows
 * @returns {Set<string>}
 */
export function nearestOf(rows = []) {
  const measured = (rows ?? []).filter(r => r && typeof r.key === "string" && numberOrNull(r.feet) !== null);
  if (!measured.length) return new Set();
  const least = Math.min(...measured.map(r => Number(r.feet)));
  return new Set(measured.filter(r => Number(r.feet) <= least + 1e-6).map(r => r.key));
}

/**
 * **WHETHER THE COMPELLED CREATURE MAY DO THIS, ON ITS OWN TURN** - the reason key, or null.
 *
 * - `nearest`: an attack aimed at anyone but the nearest creature (or at nobody), while the mark binds the attack;
 * - `oneAttack`: a second attack under `only`;
 * - `noOtherAction`: any other action under `only` (a Move is not refused: *makes one attack against the creature
 *   nearest*, and a creature must reach it to attack it; MY READING, O-915).
 *
 * Nothing is judged off its turn (*on its next turn*), nor once Gibbering Chorus' first Attack Test is made, nor where
 * no creature could be measured (the table's call).
 *
 * @param {{mark: object|null, onTurn: boolean, isAttack: boolean, targetKeys?: string[], nearest?: Set<string>, attacksMade?: number}} o
 * @returns {"nearest"|"oneAttack"|"noOtherAction"|null}
 */
export function compelledRefusal({ mark = null, onTurn = false, isAttack = false, targetKeys = [], nearest = new Set(), attacksMade = 0 } = {}) {
  if (!mark || onTurn !== true) return null;
  if (mark.mode === "first" && mark.spent === true) return null;
  if (!isAttack) return mark.mode === "only" ? "noOtherAction" : null;
  if (mark.mode === "only" && (Number(attacksMade) || 0) >= 1) return "oneAttack";
  if (!(nearest instanceof Set) || nearest.size === 0) return null;
  const keys = (targetKeys ?? []).filter(k => typeof k === "string" && k);
  if (!keys.length || keys.some(k => !nearest.has(k))) return "nearest";
  return null;
}

/* ------------------------------------------------------------------ */
/*  Night Terror                                                        */
/* ------------------------------------------------------------------ */

/** **NIGHT TERROR, READ**: the spoiled Long Rest, and the hours the dream waits for it (*Instant, 8 hours*). */
export function readNightTerror(effect = "", durationText = "") {
  const t = flat(effect);
  if (!/that Long Rest restores no Health, Mana or Power/i.test(t)) return null;
  const hours = whole(/(\d+)\s*hours?/i.exec(String(durationText ?? ""))?.[1]) ?? 8;
  return { hours, once: /can be affected once each Long Rest/i.test(t) };
}

/**
 * **WHETHER NIGHT TERROR MAY BE CAST ON THIS CREATURE**: `once` where a dream already waits on it (*A creature can be
 * affected once each Long Rest*), `sleepless` for a creature that does not sleep (an undead or a construct, MY
 * READING: 07 names no list), else null. A creature with no mind is the card's (`readMindless`).
 */
export function nightTerrorRefusal({ marked = false, kinds = [] } = {}) {
  if (marked) return "once";
  const set = new Set(kinds ?? []);
  if (set.has("undead") || set.has("construct")) return "sleepless";
  return null;
}

/* ------------------------------------------------------------------ */
/*  Lure of the Deep                                                    */
/* ------------------------------------------------------------------ */

/** **LURE OF THE DEEP, READ**: *Choose a point within N feet of the target*. */
export function readLure(effect = "") {
  const t = flat(effect);
  const m = /Choose a point within (\d+) feet of the target/i.exec(t);
  if (!m || !/moving toward that point/i.test(t)) return null;
  return { feet: whole(m[1]), endsOnDamage: /Damage it takes ends the spell/i.test(t) };
}

/** A point picked too far from the target: `far`, else null (an unmeasured point is the table's). */
export function lurePointRefusal(feet, max) {
  if (feet === null || feet === undefined || !Number.isFinite(Number(feet))) return null;
  return Number(feet) > Number(max) + 1e-6 ? "far" : null;
}

/** **HOW FAR THE LURED CREATURE GOES**: both Half-Actions to Move (twice its Speed), never past the point. */
export function lureMoveFeet({ speed = 30, toPoint = null } = {}) {
  const pace = Math.max(0, Number(speed) || 0) * 2;
  if (toPoint === null || toPoint === undefined || !Number.isFinite(Number(toPoint))) return pace;
  return Math.max(0, Math.min(pace, Number(toPoint)));
}

/* ------------------------------------------------------------------ */
/*  Hollow Calm                                                         */
/* ------------------------------------------------------------------ */

/** The casters of every standing Hollow Calm on a creature (its effects' `origin`). */
export function hollowCalmCasters(effects = []) {
  return (effects ?? []).filter(e => stands(e) && e?.flags?.[SCOPE]?.identifier === VC_STATE_SPELLS.hollowCalm)
    .map(e => (typeof e.origin === "string" ? e.origin : null));
}

/**
 * **WHETHER HOLLOW CALM REFUSES THIS FRIGHTENED**: a Frightened laid by a known creature that laid none of the Hollow
 * Calms the creature holds. A condition laid by nobody (a GM's hand) is not refused (MY READING, as 08 §20's
 * Dragonslayer's Nerve is judged only where the door knows the source).
 */
export function hollowCalmRefuses(effects = [], id = null, byUuid = null) {
  if (id !== "frightened" || typeof byUuid !== "string" || !byUuid) return false;
  const casters = hollowCalmCasters(effects);
  if (!casters.length) return false;
  return !casters.includes(byUuid);
}

/** **HOLLOW CALM'S BOON**: 1 on a Spirit Resilience Test against a spell or feature whose failure lays Charmed. */
export function hollowCalmBoon(effects = [], { resilience = null, lays = [] } = {}) {
  if (resilience !== "spirit" || !(lays ?? []).includes("charmed")) return 0;
  return hollowCalmCasters(effects).length ? 1 : 0;
}

/* ------------------------------------------------------------------ */
/*  Devouring Dark                                                      */
/* ------------------------------------------------------------------ */

/** **DEVOURING DARK, READ**: the highest tier it ends, and the Murmur it gives in a fight. */
export function readDevour(effect = "") {
  const t = flat(effect);
  const m = /Each Sustained spell of tier (\d+) or lower whose area overlaps the area ends/i.exec(t);
  if (!m) return null;
  return { maxTier: whole(m[1]), murmur: /In a fight, gain 1 Murmur for each spell ended/i.test(t) };
}

/**
 * **WHAT DEVOURING DARK ENDS**: the rows of tier `maxTier` or lower that the Dispel judgement passed, one row per
 * SPELL (a cast's several effects are one spell; the key the door gives it), sorted by name then key so the card
 * reads the same on every client.
 *
 * @param {Array<{key: string, name: string, tier: number|null, ok: boolean}>} rows
 * @returns {Array<object>}
 */
export function devourPicks(rows = [], maxTier = 3) {
  const out = new Map();
  for (const r of rows ?? []) {
    if (!r || r.ok !== true || typeof r.key !== "string") continue;
    const tier = whole(r.tier);
    if (tier === null || tier > maxTier) continue;
    if (!out.has(r.key)) out.set(r.key, { ...r, tier });
  }
  return [...out.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)) || a.key.localeCompare(b.key));
}

/** The Murmur Devouring Dark gives: one a spell ended, in a fight only. */
export function devourMurmur(ended = 0, inFight = false) {
  return inFight ? Math.max(0, whole(ended) ?? 0) : 0;
}

/* ------------------------------------------------------------------ */
/*  Lidless Watch                                                       */
/* ------------------------------------------------------------------ */

/** **LIDLESS WATCH, READ**: *see in every direction at once* and the feet it sees in darkness. */
export function readLidless(effect = "") {
  const t = flat(effect);
  const m = /you see in darkness out to (\d+) feet/i.exec(t);
  if (!m || !/see in every direction at once/i.test(t)) return null;
  return { feet: whole(m[1]), angle: 360 };
}

/**
 * **THE TOKEN WRITE LIDLESS WATCH MAKES**, never lowering what the token has: the sight on, its angle a full circle
 * (*every direction at once*), its range raised to the feet and its mode darkvision where it was the basic one. The
 * `prior` is what a withdrawal puts back. Null where there is nothing to change.
 *
 * @param {{sight?: {enabled?: boolean, range?: number, angle?: number, visionMode?: string}}} doc
 */
export function lidlessPatch(doc = {}, { feet = 30, angle = 360 } = {}) {
  const sight = doc?.sight ?? {};
  const prior = { enabled: sight.enabled === true, range: Number(sight.range) || 0, angle: Number(sight.angle) || 360, visionMode: sight.visionMode ?? "basic" };
  const patch = {};
  if (prior.enabled !== true) patch["sight.enabled"] = true;
  if (!(prior.range >= feet)) patch["sight.range"] = feet;
  if (prior.angle < angle) patch["sight.angle"] = angle;
  if (prior.visionMode === "basic" || !prior.visionMode) patch["sight.visionMode"] = "darkvision";
  return Object.keys(patch).length ? { patch, prior } : null;
}

/**
 * **LIDLESS WATCH'S BOON, AS A LINE** on a Perception Test while the spell stands on the roller: unticked, since
 * whether the Test is to notice a hiding creature is the table's (D2 §12). Null otherwise.
 */
export function lidlessLine(effects = [], { kind = "skill", skill = null } = {}) {
  if (kind !== "skill" || skill !== "perception") return null;
  const held = (effects ?? []).find(e => stands(e) && e?.flags?.[SCOPE]?.identifier === VC_STATE_SPELLS.lidless);
  if (!held) return null;
  return { id: "vc-lidless-watch", name: held.name ?? "", boons: 1, banes: 0, modifier: 0, checked: false };
}

/** What a withdrawn Lidless Watch writes back: the prior sight, or null. */
export function lidlessRestore(mark = null) {
  if (!mark || typeof mark !== "object") return null;
  return {
    "sight.enabled": mark.enabled === true,
    "sight.range": Number(mark.range) || 0,
    "sight.angle": Number(mark.angle) || 360,
    "sight.visionMode": typeof mark.visionMode === "string" && mark.visionMode ? mark.visionMode : "basic"
  };
}

/* ------------------------------------------------------------------ */
/*  Gaze of C'Thun                                                      */
/* ------------------------------------------------------------------ */

/**
 * **WHO SEES THROUGH AN INVISIBLE CREATURE IN THE GAZE**: the caster and every ally of the caster on the scene - a
 * creature whose token shares the caster's token's disposition (MY READING of *your allies* on the board, as the
 * area doors read a side out of a fight), never a creature with no disposition.
 *
 * @param {{casterUuid: string, casterDisposition: number|null, others?: Array<{uuid: string, disposition: number}>}} o
 * @returns {string[]}  sorted
 */
export function gazeSeers({ casterUuid = null, casterDisposition = null, others = [] } = {}) {
  const out = new Set();
  if (typeof casterUuid === "string" && casterUuid) out.add(casterUuid);
  if (Number.isFinite(Number(casterDisposition))) {
    for (const o of others ?? []) {
      if (typeof o?.uuid === "string" && o.uuid && Number(o.disposition) === Number(casterDisposition)) out.add(o.uuid);
    }
  }
  return [...out].sort();
}

/* ------------------------------------------------------------------ */
/*  N'Zoth's Maw                                                        */
/* ------------------------------------------------------------------ */

/** **N'ZOTH'S MAW, READ**: the damage at the end of each of its turns, under the ground. */
export function readMaw(effect = "") {
  const t = flat(effect);
  if (!/sinks into the ground/i.test(t)) return null;
  const m = /takes (\d+) (\w+) damage at the end of each of its turns/i.exec(t);
  if (!m) return null;
  return { amount: whole(m[1]), type: m[2].toLowerCase(), prone: /returns\s+Prone/i.test(t), noBody: /does not return, and leaves no body/i.test(t) };
}

/**
 * **UNDER THE MAW, NO CREATURE CAN SEE, TARGET OR AFFECT IT** (07 §14: *While under the ground it takes no actions or
 * Reactions, no creature can see, target or affect it*; slice VC-C3, closing O-917). The ONE reading of the state: true
 * while a standing effect carries the Maw's carrier flag. Every door that targets, strikes, heals, lays a condition on,
 * moves or gathers a creature asks it through `effects/maw-shield.mjs`, never by reading the flag itself.
 *
 * @param {Array<object>} effects  the creature's effects
 */
export function underMaw(effects = []) {
  return stateOf(effects, VC_STATE.maw) !== null;
}

/**
 * **WHETHER THE MAW KEEPS THIS OFF THE CREATURE**: true while it is under, save for two things - the Maw's own 8 Shadow
 * at the end of its turns (`own`: *it takes 8 Shadow damage at the end of each of its turns* comes from the Maw, which
 * is no creature) and what the creature's own body does to itself (`self`; MY READING: *no creature* is any OTHER
 * creature, and a regeneration of its own is not another affecting it).
 *
 * @param {Array<object>} effects
 * @param {{own?: boolean, self?: boolean}} [o]
 */
export function mawShields(effects = [], { own = false, self = false } = {}) {
  if (own === true || self === true) return false;
  return underMaw(effects);
}

/**
 * **THE NEAREST OPEN SPACE** (*returns Prone in the space it left, or the nearest open space*): the top-left, on the
 * scene's grid, of the space nearest `at` that no other token's footprint overlaps. Searched ring by ring out from
 * `at`, each ring in a fixed order, so every client finds the same square. Null where nothing within `rings` is open.
 *
 * @param {{x: number, y: number}} at  the top-left the creature left
 * @param {Array<{x: number, y: number, w: number, h: number}>} occupied  other footprints, in pixels
 * @param {{size: number, w?: number, h?: number, rings?: number}} o  the grid size and the creature's own footprint
 */
export function openSpaceNear(at, occupied = [], { size = 100, w = 1, h = 1, rings = 12 } = {}) {
  const px = Number(at?.x);
  const py = Number(at?.y);
  if (!Number.isFinite(px) || !Number.isFinite(py) || !(size > 0)) return null;
  const width = w * size;
  const height = h * size;
  const free = (x, y) => !(occupied ?? []).some(o => x < o.x + o.w - 1e-6 && x + width > o.x + 1e-6 && y < o.y + o.h - 1e-6 && y + height > o.y + 1e-6);
  if (free(px, py)) return { x: px, y: py };
  for (let r = 1; r <= rings; r++) {
    const ring = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      ring.push({ dx, dy, d: Math.hypot(dx, dy) });
    }
    ring.sort((a, b) => a.d - b.d || a.dy - b.dy || a.dx - b.dx);
    for (const { dx, dy } of ring) {
      const x = px + dx * size;
      const y = py + dy * size;
      if (free(x, y)) return { x, y };
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/*  Between the Walls, What the Walls Heard, Overheard Thoughts         */
/* ------------------------------------------------------------------ */

/** **BETWEEN THE WALLS' TEST, READ**: *Each target makes a Spirit Resilience Test against DC 15. On a failure it gains 1 Fatigue.* */
export function readWallsFatigue(effect = "") {
  const t = flat(effect);
  const m = /Each target makes a (\w+) Resilience Test against DC (\d+)\. On a failure it gains (\d+) Fatigue/i.exec(t);
  if (!m) return null;
  return { resilience: m[1].toLowerCase(), dc: whole(m[2]), fatigue: whole(m[3]) };
}

/** **WHAT THE WALLS HEARD'S LIMIT, READ**: *You may cast it in the same place once a day*. */
export function readOnceADayHere(effect = "") {
  return /You may cast it in the same place once a day/i.test(flat(effect));
}

/** A day of the world's clock, in seconds. */
export const DAY_SECONDS = 86400;

/**
 * **WHETHER WHAT THE WALLS HEARD WAS CAST HERE TODAY**: a prior casting on the same scene whose centre lies within
 * `feet` of this one (the area's own radius: *the same place*, MY READING) and less than a day of the world's clock
 * ago. `heard` is the caster's record, `[{sceneId, x, y, at}]`, `per` the scene's pixels a foot.
 * @returns {"today"|null}
 */
export function wallsHeardRefusal(heard = [], { sceneId = null, x = 0, y = 0, now = 0, feet = 30, per = 20 } = {}) {
  for (const h of heard ?? []) {
    if (!h || h.sceneId !== sceneId) continue;
    if (!(Number(now) - Number(h.at) < DAY_SECONDS)) continue;
    const dist = Math.hypot(Number(h.x) - Number(x), Number(h.y) - Number(y)) / (Number(per) || 1);
    if (dist <= feet + 1e-6) return "today";
  }
  return null;
}

/** The record kept after a casting: today's entries only, with this one added. */
export function wallsHeardRecord(heard = [], entry = {}, now = 0) {
  const kept = (heard ?? []).filter(h => h && Number(now) - Number(h.at) < DAY_SECONDS);
  return [...kept, { sceneId: entry.sceneId ?? null, x: Math.round(Number(entry.x) || 0), y: Math.round(Number(entry.y) || 0), at: Number(now) || 0 }];
}

/**
 * **OVERHEARD THOUGHTS AND MINDSTATIC** (*A target inside the boundary of Mindstatic, or with that boundary between
 * you, cannot be read*): refused where the target stands inside a Mindstatic, or the caster does and the target does
 * not (the boundary between them). Two creatures both outside a Mindstatic are not judged by the line between them
 * (MY READING: a circle's boundary is between two creatures when one is in and one out).
 */
export function mindstaticRefusal({ targetInside = false, casterInside = false } = {}) {
  if (targetInside) return "inside";
  if (casterInside) return "between";
  return null;
}
