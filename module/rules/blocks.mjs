/**
 * **WHETHER A CREATURE MAY BLOCK, AND WHAT ITS BLOCK TAKES OFF** (06 §6). Pure: no Foundry.
 *
 * The lead's 786: *"Kurzen Jungle Fighter was given a shield and their shield block trait to
 * improve it did nothing. this should be fixed for all"*. 14's jungle fighter prints
 * **Improved Blocking** (*The jungle fighter carries a shield. When it Blocks, the blow deals
 * 6 less damage in place of 4.*), and nothing read a creature's ability when it Blocked: the
 * Block took 4 off with a shield item in hand and was refused without one.
 *
 * `blockFor` is the ONE reading, for a character and a creature alike, and every door asks it:
 * `applications/actions.mjs#blockOf` (which `blockOffFor` and `reactionStateOf` read, so the
 * attack card's Block button, `reactWithDialog` and the GM's tracked Block handler all take it)
 * and the creature sheet's Block line (`applications/npc-sheet.mjs`). `blocks.test.mjs` holds
 * each consumer to it by source.
 *
 * What it reads:
 *
 * | Source | Says | Read as |
 * |---|---|---|
 * | 06 §6 | *Block: a shield; reduce the damage of one attack by 4* | `canBlock` needs a shield; 4 |
 * | 02 §7's Shieldbearer | *Block reduces damage by 5 rather than 4* | a base of 5 |
 * | 08 §5's Deflecting | *Lesser: 6 rather than 4. Greater: 8* | a base off the shield's own trait |
 * | 14's Kurzen Jungle Fighter | *carries a shield ... 6 less damage in place of 4* | a shield, and a base of 6 |
 * | 08 §20, 04 | Drillborer Disk's *a further 2*, Redoubt, Shield Wall, Grinding Block | the `bonus` |
 *
 * **Every *rather than 4* replaces the four, so the highest stands** (MY READING, for the lead:
 * Shieldbearer's 5 and a Deflecting shield's 6 do not add; the Disk's *a further 2* does).
 *
 * **A CREATURE'S ABILITY IS READ BY ITS LABEL** off `CREATURE_BLOCKS`, a hand table, never off
 * the stored descriptor, so no world's copy of a creature needs a migration for it: the label is
 * what 14 prints and what the pack and every world copy already hold. 14 gave the jungle fighter
 * its creature's name in front of the label for exactly this, so the key reaches no other block
 * (Sergeant Bly and Loro print an **Improved Blocking** that is a different rule, below).
 */

import { BLOCK_REDUCTION, SHIELDBEARER, SHIELDBEARER_REDUCTION, blockReduction } from "./reactions.mjs";
// A bearer's melee rows are the ones struck in the hand (D-731's reading of a row).
import { rowAttackModes } from "./strikes.mjs";
import { namedShare } from "./named-school.mjs";

/** 08 §5's Deflecting, by grade: *Block reduces damage by 6 rather than 4*, and 8 at Greater. */
export const DEFLECTING_BASE = Object.freeze({ lesser: 6, greater: 8 });

/**
 * The base a shield's own traits set, or null: the higher Deflecting it carries. 08 §5 stores
 * the trait with its grade (`Deflecting (Lesser)`), and a bare `Deflecting` names no number, so
 * it is read as nothing rather than guessed at.
 *
 * @param {string[]} traits
 * @returns {number|null}
 */
export function deflectingBase(traits = []) {
  let best = null;
  for (const trait of traits ?? []) {
    const m = /^\s*Deflecting\s*\((Lesser|Greater)\)\s*$/i.exec(String(trait ?? ""));
    if (!m) continue;
    const base = DEFLECTING_BASE[m[1].toLowerCase()];
    if (best === null || base > best) best = base;
  }
  return best;
}

/**
 * **A CREATURE'S ABILITIES THAT CHANGE ITS BLOCK**, by the label 14 prints. `base` is the number
 * that stands *in place of 4*; `carriesShield` is that the words say the creature carries one,
 * so it may Block with no shield item on its Gear tab (MY READING of *The jungle fighter carries
 * a shield*, for the lead: the ability IS the shield, and an item added by hand Blocks for the
 * same 6).
 */
export const CREATURE_BLOCKS = Object.freeze({
  "Kurzen Jungle Fighter Improved Blocking": Object.freeze({ base: 6, carriesShield: true })
});

/** The row `CREATURE_BLOCKS` holds for this label, or null. */
export function creatureBlockOf(name) {
  const key = String(name ?? "").trim();
  return Object.hasOwn(CREATURE_BLOCKS, key) ? CREATURE_BLOCKS[key] : null;
}

/**
 * **THE ONE READING OF A BLOCK** (06 §6; the lead's 786).
 *
 * @param {object} o
 * @param {Array<{name?: string, id?: string, equipped?: boolean, shield?: boolean, traits?: string[]}>} [o.shields]
 *   the actor's armor items' rows; only an equipped shield is held (`reactions.mjs#shieldsHeld`'s test)
 * @param {Array<{name?: string}|string>} [o.abilities]  a creature's abilities and Boss Actions, or their labels
 * @param {boolean} [o.shieldbearer]  02 §7's Shieldbearer is held
 * @param {number} [o.bonus]  what a Signature and the talents add (`blockBonus`, `blockBonusFor`)
 * @param {{bears?: boolean, name?: string|null}|null} [o.bearer]  `shieldBearerOf`'s answer for a
 *   creature: 14 says it carries a shield (its attack row, an ability or its lore), so it Blocks
 *   with no shield item (the lead's 795)
 * @returns {{canBlock: boolean, reduction: number, base: number, with: string|null,
 *   carried: string|null, by: string|null}}
 *   `with` names the held shield the Block is made with; `carried` the ability whose words give the
 *   creature its shield where none is held; `by` what set the base, where something replaced the 4.
 */
export function blockFor({ shields = [], abilities = [], shieldbearer = false, bonus = 0, bearer = null } = {}) {
  const held = (shields ?? [])
    .filter(s => s?.equipped === true && s?.shield === true)
    .map(s => ({ name: String(s.name ?? ""), id: String(s.id ?? s._id ?? ""), base: deflectingBase(s.traits) }))
    // The shield that Blocks hardest, then by name and id: the order a collection hands over is
    // not stable across a re-sync, and a person reads which shield the card names.
    .sort((a, b) => (b.base ?? 0) - (a.base ?? 0) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const rows = (abilities ?? [])
    .map(a => String(typeof a === "string" ? a : a?.name ?? "").trim())
    .filter(name => creatureBlockOf(name))
    .sort((a, b) => a.localeCompare(b))
    .map(name => ({ name, ...creatureBlockOf(name) }));
  const shield = held[0] ?? null;
  // **A SHIELD 14 GIVES THE CREATURE** (the lead's 795: *"if a creatures lore or attack is related
  // to a shield it should be able to block and parry"*): one more way to carry it, beside a held
  // shield and Kurzen's words, and never a second reading of the number.
  const bears = bearer?.bears === true;
  const carrier = rows.find(r => r.carriesShield === true)
    ?? (bears ? { name: String(bearer.name ?? "") } : null);
  const canBlock = Boolean(shield) || Boolean(carrier);
  // What replaces the four, highest first; the first named wins a tie (the shield before the
  // ability, the ability before the feature), since any of them is a true account of the number.
  const bases = [];
  if (shield?.base) bases.push({ by: shield.name, base: shield.base });
  for (const row of rows) if (row.base) bases.push({ by: row.name, base: row.base });
  if (shieldbearer === true) bases.push({ by: SHIELDBEARER, base: SHIELDBEARER_REDUCTION });
  const top = bases.reduce((best, b) => (b.base > (best?.base ?? BLOCK_REDUCTION) ? b : best), null);
  const base = top?.base ?? BLOCK_REDUCTION;
  return {
    canBlock,
    reduction: blockReduction({ bonus, base }),
    base,
    with: shield?.name ?? null,
    carried: shield ? null : (carrier?.name ?? null),
    by: top?.by ?? null
  };
}

/* -------------------------------------------- */
/*  14's Shield Block: one hit, no damage        */
/* -------------------------------------------- */

/**
 * **14's SHIELD BLOCK, ON THE ONE-ATTACK MARK** (the lead's 786). The Scourge Warder's *Once per
 * encounter, as a Reaction, when an attack hits the warder, the warder takes no damage from it*
 * and the Anvilrage Guardsman's *... the attack deals no damage* are a hit answered whole, which
 * is the mark `AzerothActor#applyDamage` already spends for a Parry that holds (`negate`). The
 * Use's own descriptor prices it (a Reaction, once an encounter) and `workflows.useAbility` lays
 * the mark after it is paid; the next attack that lands on the creature spends it.
 *
 * Anger'rel's Boss Action of the same family (*The next attack that hits Anger'rel this round
 * deals no damage*) is NOT here: the mark stands until a blow spends it and *this round* is a span
 * no mark carries (`SHIELD_WORDS`).
 */
export const SHIELD_ANSWERS = Object.freeze({
  "Warder Shield Block": Object.freeze({ negate: true }),
  "Anvilrage Shield Block": Object.freeze({ negate: true })
});

/** The row `SHIELD_ANSWERS` holds for this label, or null. */
export function shieldAnswerOf(name) {
  const key = String(name ?? "").trim();
  return Object.hasOwn(SHIELD_ANSWERS, key) ? SHIELD_ANSWERS[key] : null;
}

/**
 * The mark a Shield Block lays: Battlegear's shape (no card of its own, so the next attack that
 * lands spends it), negating as a Parry that holds does.
 *
 * @param {string} name  the ability's label, which the notification names when the mark is spent
 */
export function shieldAnswerMark(name, messageId = null) {
  // **PRESSED FROM THE ATTACK'S OWN CARD** (O-793): the mark names that card, so only its Apply
  // spends it (`reactions.mjs#markAnswers`) and the card's row says what it did.
  if (typeof messageId === "string" && messageId) {
    return { name: String(name ?? ""), halve: false, amount: null, negate: true, messageId, reaction: "shieldBlock" };
  }
  return { name: String(name ?? ""), halve: false, amount: null, negate: true, messageId: null };
}

/* -------------------------------------------- */
/*  14's shield rows that are no Block (O-793)   */
/* -------------------------------------------- */

/** Once an encounter, the count 14 writes on every Shield Wall that names one. */
const ONCE_AN_ENCOUNTER = Object.freeze({ max: 1, per: "encounter" });

/**
 * **EVERY SHIELD ROW IN 14 THAT DOES SOMETHING A BLOCK DOES NOT, BY ITS LABEL** (O-793; the
 * lead: *"fix"*). Read by label as `CREATURE_BLOCKS` is, so nothing stored in a world moves and no
 * migration is owed: `shieldAutomation` lays the row's price over what the pack stores, and the
 * door is `workflows.useAbility`, which judges, pays and strikes the use as it does for every
 * other ability, then lays what the `door` names.
 *
 * - `door: "answer"`: the one-attack mark (`shieldAnswerMark`), negating the attack the card
 *   records. Pressed from that attack's card alone (`card`).
 * - `door: "span"`: a shield wall, one Active Effect on the creature carrying `SHIELD_WALL_FLAG`,
 *   read at the one damage door (`AzerothActor#applyDamage`) through `wallCut`. `cut` is
 *   `halve` (rounded down, before Armor Points and Ward where the card recorded the blow, as
 *   Icebound Fortitude halves) or `negate` with a `count` of blows. `scope` says which blows:
 *   `attack` (*every attack*), `weapon` (*every weapon hit*) or `every` (*every source*, *all
 *   damage*). `span` is the effect's: `endOfNextTurn`, `startOfNextTurn` or `endOfRound`, on the
 *   world's clock out of a fight (`effects/durations.mjs`).
 * - `door: "bane"`: attack Tests against the creature take `banes` Bane for the span, Deterrence's
 *   flag (`effects/talent-states.mjs#DETERRED_FLAG`), read by the roll dialog and never a change.
 * - `door: "aura"`: the wall effect is the source of an aura (`shieldAuraSources`), so the
 *   allies within `feet` take the Bane as long as it stands, the one aura door laying it.
 *
 * `trigger` is the row's *when*: `atMost` (*falls to 29 Health or less*), `half` (*half his
 * Health or less*), and `byThisAttack` where the attack the card records must be the one that
 * brings him there (Mograine: *halves the damage of that attack and of every attack*).
 *
 * MY READING: a *Reaction when he falls to half his Health* is pressed after the blow that took
 * him there and judged on the Health he holds; *the first time* (Blaumeux) is once an encounter.
 */
export const SHIELD_DOORS = Object.freeze({
  "Warder Shield Block": Object.freeze({ door: "answer", card: true, action: "reaction", uses: ONCE_AN_ENCOUNTER }),
  "Anvilrage Shield Block": Object.freeze({ door: "answer", card: true, action: "reaction", uses: ONCE_AN_ENCOUNTER }),
  "Mograine Shield Wall": Object.freeze({ door: "span", card: true, cut: "halve", scope: "attack", span: "endOfNextTurn",
    trigger: Object.freeze({ half: true, byThisAttack: true }), action: "reaction", uses: ONCE_AN_ENCOUNTER }),
  "Anger'rel Shield Wall": Object.freeze({ door: "span", cut: "halve", scope: "attack", span: "endOfNextTurn",
    trigger: Object.freeze({ atMost: 29 }), action: "reaction", uses: ONCE_AN_ENCOUNTER }),
  "Korth'azz Shield Wall": Object.freeze({ door: "span", cut: "halve", scope: "every", span: "endOfNextTurn",
    trigger: Object.freeze({ half: true }), action: "reaction", uses: ONCE_AN_ENCOUNTER }),
  "Zeliek Shield Wall": Object.freeze({ door: "span", cut: "halve", scope: "every", span: "endOfNextTurn",
    trigger: Object.freeze({ half: true }), action: "reaction", uses: ONCE_AN_ENCOUNTER }),
  "Blaumeux Shield Wall": Object.freeze({ door: "span", cut: "halve", scope: "every", span: "endOfNextTurn",
    trigger: Object.freeze({ half: true }), action: "reaction", uses: ONCE_AN_ENCOUNTER }),
  "Deepfury Shield Wall": Object.freeze({ door: "span", cut: "halve", scope: "attack", span: "startOfNextTurn", uses: ONCE_AN_ENCOUNTER }),
  "Loro Improved Blocking": Object.freeze({ door: "span", cut: "halve", scope: "weapon", span: "startOfNextTurn" }),
  "Shield Block": Object.freeze({ door: "span", cut: "negate", count: 1, scope: "attack", span: "endOfRound" }),
  "Improved Blocking": Object.freeze({ door: "bane", banes: 1, span: "startOfNextTurn", action: "half" }),
  "Shield Wall": Object.freeze({ door: "aura", deter: 1, feet: 5, scope: "attack", span: "endOfRound" })
});

/** The row `SHIELD_DOORS` holds for this label, or null. */
export function shieldDoorOf(name) {
  const key = String(name ?? "").trim();
  return Object.hasOwn(SHIELD_DOORS, key) ? SHIELD_DOORS[key] : null;
}

/**
 * The descriptor `workflows.useAbility` prices a shield row by: what the pack stores, with the
 * table's kind, action and count laid over it, or null for a row the table does not hold. The
 * count's `value` stays the stored one, so a use struck stays struck; a row the pack stored with
 * no count (Blaumeux's *the first time*) takes the table's whole.
 *
 * @param {{name?: string, automation?: object}|null} row
 * @returns {object|null}
 */
export function shieldAutomation(row) {
  const spec = shieldDoorOf(row?.name);
  if (!spec) return null;
  const stored = row?.automation && typeof row.automation === "object" ? row.automation : {};
  const out = { ...stored, kind: "utility", reason: null, casting: false };
  if (Object.hasOwn(spec, "action")) out.action = spec.action;
  else out.action = stored.action ?? null;
  if (spec.uses) {
    const max = spec.uses.max;
    const had = Number.isInteger(stored.uses?.value) ? stored.uses.value : null;
    out.uses = { max, per: spec.uses.per, value: had === null ? max : Math.max(0, Math.min(max, had)) };
  }
  return out;
}

/**
 * The rows an attack's card offers a creature it hit (O-793): every ability `SHIELD_DOORS` says is
 * pressed on the card, with a use left, by its index on the creature's abilities. The press judges
 * everything again.
 *
 * @param {Array<{name?: string, automation?: object}>} abilities  the creature's `creatureAbilities`
 * @returns {Array<{index: number, name: string}>}
 */
export function shieldCardRows(abilities = []) {
  const out = [];
  (abilities ?? []).forEach((row, index) => {
    if (shieldDoorOf(row?.name)?.card !== true) return;
    const a = shieldAutomation(row);
    if ((a?.uses?.max ?? 0) > 0 && !((a.uses.value ?? 0) > 0)) return;
    out.push({ index, name: String(row.name) });
  });
  return out;
}

/**
 * Whether a shield row may be pressed now, before anything is paid (D-768): the card it must be
 * pressed on, and its *when*. Null where it may; otherwise the lang key and its parameters.
 *
 * @param {object|null} spec  `shieldDoorOf`'s row
 * @param {{health?: number, max?: number, pending?: number|null, answers?: object|null}} o
 *   `pending` the damage the card's row would deal this creature, where `answers` names one
 * @returns {{key: string, params?: object}|null}
 */
export function shieldDoorRefusal(spec, { health = 0, max = 0, pending = null, answers = null } = {}) {
  if (!spec) return null;
  if (spec.card === true && !(answers?.messageId)) return { key: "AZEROTH.ShieldDoor.Refuse.Card" };
  const now = Math.max(0, Math.trunc(Number(health)) || 0);
  if (!(now > 0)) return { key: "AZEROTH.ShieldDoor.Refuse.Down" };
  const t = spec.trigger ?? null;
  if (!t) return null;
  let after = now;
  if (t.byThisAttack === true) {
    if (pending === null || pending === undefined || pending === "" || !Number.isFinite(Number(pending))) return { key: "AZEROTH.ShieldDoor.Refuse.NoDamage" };
    after = now - Math.max(0, Math.trunc(Number(pending)) || 0);
  }
  if (Number.isFinite(Number(t.atMost)) && after > Number(t.atMost)) return { key: "AZEROTH.ShieldDoor.Refuse.AtMost", params: { n: Number(t.atMost) } };
  if (t.half === true) {
    const half = Math.floor((Math.max(0, Math.trunc(Number(max)) || 0)) / 2);
    if (after > half) return { key: t.byThisAttack === true ? "AZEROTH.ShieldDoor.Refuse.NotBrought" : "AZEROTH.ShieldDoor.Refuse.Half", params: { n: half } };
  }
  return null;
}

/** The flag a shield wall's Active Effect carries (`{name, cut, scope, count?, deter?, feet?}`). */
export const SHIELD_WALL_FLAG = "shieldWall";

/** What one wall's effect carries: the table's words, nothing the press could change. */
export function shieldWallData(name, spec) {
  if (!spec || !["span", "aura"].includes(spec.door)) return null;
  return {
    name: String(name ?? ""),
    cut: spec.door === "aura" ? "none" : spec.cut,
    scope: spec.scope ?? "attack",
    ...(spec.cut === "negate" ? { count: Math.max(1, Math.trunc(Number(spec.count)) || 1) } : {}),
    ...(spec.door === "aura" ? { deter: Math.max(1, Math.trunc(Number(spec.deter)) || 1), feet: Math.max(5, Number(spec.feet) || 5) } : {})
  };
}

/**
 * Whether a wall answers this blow: `every` any blow, `attack` an attack that landed, `weapon` an
 * attack that is no spell (Withering Contempt's reading, `sovereign-talents.mjs#isWeaponBlow`,
 * handed in as `weapon`).
 */
export function wallAnswers(wall, { struck = false, attack = false, weapon = false } = {}) {
  if (!wall || !["halve", "negate"].includes(wall.cut)) return false;
  // A wall scoped to a school answers that school's share alone (`schoolWallCuts`), never the whole blow.
  if (wall.school) return false;
  if (wall.scope === "every") return true;
  if (wall.scope === "weapon") return weapon === true;
  return struck === true && attack === true;
}

/**
 * **WHAT THE WALLS STANDING ON A CREATURE DO TO ONE BLOW** (O-793): a negating wall with a blow
 * left first (*the next attack ... deals no damage*), else a halving one; never both, never two
 * halvings - two walls are one shield. Sorted by name so the one named is the same every time.
 *
 * @param {Array<{id?: string, wall: object}>} walls  the effects' flags, with the effect's id
 * @param {{struck?: boolean, attack?: boolean, weapon?: boolean}} blow
 * @returns {{id: string|null, wall: object, negate: boolean, halve: boolean}|null}
 */
export function wallCut(walls = [], blow = {}) {
  const live = (walls ?? []).filter(w => wallAnswers(w?.wall, blow))
    .sort((a, b) => String(a.wall.name).localeCompare(String(b.wall.name)) || String(a.id ?? "").localeCompare(String(b.id ?? "")));
  const negate = live.find(w => w.wall.cut === "negate" && (w.wall.count ?? 1) > 0) ?? null;
  if (negate) return { id: negate.id ?? null, wall: negate.wall, negate: true, halve: false };
  const halve = live.find(w => w.wall.cut === "halve") ?? null;
  return halve ? { id: halve.id ?? null, wall: halve.wall, negate: false, halve: true } : null;
}

/**
 * **A WALL SCOPED TO A SCHOOL** (07's Prismatic Cascade: *the first time each target would take damage
 * of that school it takes none at all*; D-2237): a negating wall carrying `school`, with a blow left,
 * answers the first blow that carries damage of that school, and takes that school's share of it
 * (`named-school.mjs#namedShare`) - the rest of the blow lands. One wall a school, sorted by name and
 * id so the one spent is the same every time; a blow carrying none of the school spends nothing.
 *
 * @param {Array<{id?: string, wall: object}>} walls
 * @param {{amount: number, type?: string|null, parts?: Array|null}} blow
 * @returns {Array<{id: string|null, wall: object, school: string}>}
 */
export function schoolWallCuts(walls = [], { amount = 0, type = null, parts = null } = {}) {
  const out = [];
  const live = (walls ?? []).filter(w => w?.wall?.cut === "negate" && typeof w.wall.school === "string" && w.wall.school
    && (Math.trunc(Number(w.wall.count ?? 1)) || 0) > 0)
    .sort((a, b) => String(a.wall.name).localeCompare(String(b.wall.name)) || String(a.id ?? "").localeCompare(String(b.id ?? "")));
  for (const w of live) {
    if (out.some(o => o.school === w.wall.school)) continue;
    if (namedShare({ amount, type, parts, school: w.wall.school }) <= 0) continue;
    out.push({ id: w.id ?? null, wall: w.wall, school: w.wall.school });
  }
  return out;
}

/**
 * **14's STANDING STANCES** (O-793): *Every attack that hits him deals 1 less damage* (Kam
 * Deepfury's Defensive Stance). Only an ATTACK that landed, so never through
 * `system.damageReduction`, which every source meets.
 */
export const SHIELD_STANCES = Object.freeze({ "Deepfury Defensive Stance": 1 });

/** What a creature's stances take off an attack that hit it: the largest, once. */
export function attackLessOf(abilities = []) {
  let best = 0;
  for (const a of abilities ?? []) {
    const name = String(typeof a === "string" ? a : a?.name ?? "").trim();
    if (Object.hasOwn(SHIELD_STANCES, name)) best = Math.max(best, SHIELD_STANCES[name]);
  }
  return best;
}

/**
 * **14's SHIELDS THAT REACH AN ALLY, AS AURA SOURCES** (O-793; D-696's one door): the Scarlet
 * Defender's *While the defender holds its shield, an ally adjacent to it takes +1 to Defense*
 * (gated on the shield it holds, `+1 Defense` on every ally within 5 feet, never itself), and
 * Olaf's *Until the end of the round, every attack against Olaf or an ally within 5 feet of him
 * takes Bane* (while the wall his Boss Action laid stands, Olaf included). `paranoia.mjs`' shape.
 *
 * @param {{uuid?: string, type?: string, health?: number, abilities?: Array, walls?: Array, img?: string}} o
 *   `walls` the `SHIELD_WALL_FLAG` flags standing on the creature
 * @returns {Array<{key: string, group: string, name: string, origin: string, img: string, text: string, aura: object}>}
 */
export function shieldAuraSources({ uuid, type, health, abilities = [], walls = [], img = "icons/svg/shield.svg" } = {}) {
  if (type !== "npc" || typeof uuid !== "string" || !uuid.trim() || !(Number(health) > 0)) return [];
  const out = [];
  const named = new Set((abilities ?? []).map(a => String(a?.name ?? "").trim()));
  if (named.has(DEFENDER_WALL.name)) {
    out.push({ key: `${uuid}:${DEFENDER_WALL.group}`, group: DEFENDER_WALL.group, name: DEFENDER_WALL.name, origin: uuid, img,
      text: DEFENDER_WALL.text, aura: DEFENDER_WALL.aura });
  }
  for (const wall of [...(walls ?? [])].sort((a, b) => String(a?.name).localeCompare(String(b?.name)))) {
    if (!(wall?.deter > 0)) continue;
    const group = `shieldWall:${String(wall.name).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    out.push({ key: `${uuid}:${group}`, group: `${uuid}:${group}`, name: String(wall.name), origin: uuid, img, text: "",
      aura: { feet: wall.feet ?? 5, targets: "allies", centre: "self", excludeOwner: false, deter: wall.deter } });
  }
  return out;
}

/** The Scarlet Defender's row, as an aura source carries it. */
export const DEFENDER_WALL = Object.freeze({
  name: "Defender Shield Wall",
  group: "defenderShieldWall",
  text: "",
  aura: Object.freeze({ feet: 5, targets: "allies", centre: "self", excludeOwner: true, gate: "shield", defense: 1 })
});

/**
 * **14's SHIELD THE OTHERS, AS A MOVE** (O-793; D-777's one door): *As a Reaction when an ally
 * within 5 feet of Olaf is hit by an attack, Olaf takes the hit in its place*. The row
 * `effects/blow-doors.mjs#movesOf` adds for a creature that holds it: the whole hit, an attack's
 * alone, for the Reaction and nothing else.
 *
 * **14's STAND BETWEEN IS THE SAME MOVE** (D-2236; the lead: *"Settle them from lore and build the
 * groups you recommend"*): nine Defenders whose lore puts them between a threat and the others print
 * *As a Reaction when an ally within 5 feet of the <creature> is hit by an attack, the <creature>
 * takes the hit in its place*, Olaf's sentence with the creature's own name, so it is read by this
 * one row and needs no door of its own. It speaks of no shield, so it is not a shield word
 * (`SHIELD_WORDS`) and makes nothing a shield bearer.
 */
export const SHIELD_MOVES = Object.freeze({
  "Shield the Others": Object.freeze({ kind: "shieldOthers", feet: 5 }),
  "Stand Between": Object.freeze({ kind: "shieldOthers", feet: 5 })
});

/** The moves a creature's own abilities give it, sorted by label. */
export function shieldMovesOf(abilities = []) {
  return [...new Set((abilities ?? []).map(a => String(a?.name ?? "").trim()))]
    .filter(name => Object.hasOwn(SHIELD_MOVES, name))
    .sort((a, b) => a.localeCompare(b))
    .map(name => ({ kind: SHIELD_MOVES[name].kind, name, feet: SHIELD_MOVES[name].feet, cost: { pool: null, amount: 0 } }));
}

/**
 * **08 §5's FLEXIBLE** (*The target's shield grants no Armor Points against your attacks and
 * cannot **Block** them*; O-793): whether a weapon's or an attack row's traits carry it. A trait is
 * a name, `Flexible` alone (08 prints no rating on it).
 */
export function flexibleTraits(traits = []) {
  return (Array.isArray(traits) ? traits : []).some(t => /^flexible\b/i.test(String(typeof t === "string" ? t : t?.name ?? "").trim()));
}

/**
 * **WHETHER THE ATTACK A CARD RECORDS WAS FLEXIBLE** (08 §5: *The target's shield grants no Armor
 * Points against your attacks and cannot **Block** them*; O-793): the weapon the strike record
 * names on the striker, else the attack row it names, read through `rules/blocks.mjs
 * #flexibleTraits`. The strike record carries no traits, so the striker's own item or row is the
 * one place they are. False where neither is found.
 *
 * @param {object|null} strike    the card's `strike` (`rules/strikes.mjs`)
 * @param {{items?: {get?: Function}, system?: object}|null} attacker  the card's speaker
 * @returns {boolean}
 */
export function strikeIsFlexible(strike, attacker) {
  if (!strike || !attacker) return false;
  const weapon = strike.weapon?.id ? (attacker.items?.get?.(strike.weapon.id) ?? null) : null;
  if (weapon) return flexibleTraits(weapon.system?.traits);
  const rows = attacker.system?.attacks ?? [];
  const at = Number.isInteger(strike.row?.index) ? rows[strike.row.index] : null;
  const row = at && (!strike.row?.name || at.name === strike.row.name) ? at
    : (strike.row?.name ? rows.find(r => r?.name === strike.row.name) ?? null : null);
  return row ? flexibleTraits(row.traits) : false;
}

/* -------------------------------------------- */
/*  The census: every shield word in 14          */
/* -------------------------------------------- */

/**
 * Whether a creature ability's words speak of 06's Block or of a shield: *Block* with its capital
 * (14 writes a stat block in lower case: *uses the body's block*), or *shield* in any case.
 */
export function namesBlockOrShield(text) {
  const s = String(text ?? "");
  return /\bBlock(?:s|ed|ing)?\b/.test(s) || /\bshields?\b/i.test(s);
}

/**
 * **EVERY CREATURE ABILITY IN 14 THAT SPEAKS OF A BLOCK OR A SHIELD, AND WHAT IS DONE WITH IT**
 * (the lead's 786: *"this should be fixed for all"*). Keyed `Creature / Ability`, as
 * `bestiary-automation.test.mjs` names a row; `blocks.test.mjs` holds the table to the pack both
 * ways, so a new shield word in 14 fails until it is read here.
 *
 * - `built: "block"`: `CREATURE_BLOCKS`, read by `blockFor`.
 * - `built: "answer"`: `SHIELD_ANSWERS`, laid by `workflows.useAbility`.
 * - `built: "own"`: the shield is the instrument or the name, and the ability's own descriptor or
 *   door does what the words say (a bash's Test, Locked Shields' Defense, a spell by name).
 * - `built: "span"`, `"bane"`, `"aura"`: `SHIELD_DOORS`, priced and laid by `workflows.useAbility`
 *   (O-793). `built: "stance"`: `SHIELD_STANCES`, read by `AzerothActor#applyDamage`.
 *   `built: "move"`: `SHIELD_MOVES`, the move `effects/blow-doors.mjs#movesOf` offers.
 * - `reason: "magic"`: a barrier of magic, not a shield carried: temporary Health, Ward, a spell
 *   turned. Not the Block's business.
 * - `reason: "span"`: halves or stops every blow for a span (*until the end of his next turn*,
 *   *this round*). No creature-side carrier halves the blows a span holds, and a mark has no span.
 * - `reason: "againstBane"`: attack Tests against it take Bane for a span. The exposure door lays
 *   Boons against a creature (`EXPOSED_FLAG`) and no Bane.
 * - `reason: "attackReduction"`: every attack that hits deals less. `system.damageReduction` is
 *   every SOURCE, a hazard included, so it would take off more than the words do.
 * - `reason: "aura"`: what the shield gives lands on an ally.
 *
 * The `span`, `againstBane`, `attackReduction` and `aura` rows are a shield's mechanic left
 * unbuilt, and `blocks.test.mjs` holds their count under a ceiling that may only fall.
 */
export const SHIELD_WORDS = Object.freeze({
  "Kurzen Jungle Fighter / Kurzen Jungle Fighter Improved Blocking": { built: "block" },
  "Scourge Warder / Warder Shield Block": { built: "answer" },
  "Anvilrage Guardsman / Anvilrage Shield Block": { built: "answer" },

  "Alliance Footman / Locked Shields": { built: "own" },
  "Guard Mol'dar / Mol'dar Shield Bash": { built: "own" },
  "Guard Mol'dar / Shield Charge": { built: "own" },
  "Guard Slip'kik / Slip'kik Shield Bash": { built: "own" },
  "Jed Runewatcher / Jed Shield Bash": { built: "own" },
  "Kam Deepfury / Deepfury Shield Slam": { built: "own" },
  "Kul Tiras Marine / Kul Tiras Marine Shield Bash": { built: "own" },
  "Loro / Loro Shield Slam": { built: "own" },
  "Olaf / Olaf Shield Slam": { built: "own" },
  "Razorfen Battleguard / Battleguard Slam": { built: "own" },
  "Scarlet Defender / Defender Shield Bash": { built: "own" },
  "Scarlet Knight / Shield Slam": { built: "own" },
  "Sergeant Bly / Bly Shield Bash": { built: "own" },
  "Skullsplitter Warrior / Shield Bash": { built: "own" },
  "Hate'rel / Hate'rel Shadow Shield": { built: "own" },
  "High Interrogator Gerstahn / Gerstahn Shadow Shield": { built: "own" },
  "Imp / Fire Shield": { built: "own" },
  "Lesser Infernal / Lesser Infernal Fire Shield": { built: "own" },
  "Majordomo Executus / Majordomo's Damage Shield": { built: "own" },
  "Mechano-Frostwalker / Ice Shield": { built: "own" },
  "Wailing Banshee / Anti-Magic Shield": { built: "own" },

  "Bleakheart Shadowstalker / Shadow Shield": { reason: "magic" },
  "Eviscerator / Eviscerator Anti-Magic Shield": { reason: "magic" },
  "Hakkari Priest / Hakkari Anti-Magic Shield": { reason: "magic" },
  "Marduk Blackpool / Marduk Shadow Shield": { reason: "magic" },
  "Princess Moira Bronzebeard / A Wife's Shield": { reason: "magic" },
  "Scourge Warder / Warder Shadow Shield": { reason: "magic" },
  "Shadowfang Moonwalker / Moonwalker Anti-Magic Shield": { reason: "magic" },

  "Anger'rel / Anger'rel Shield Wall": { built: "span" },
  "Anger'rel / Shield Block": { built: "span" },
  "Highlord Mograine / Mograine Shield Wall": { built: "span" },
  "Kam Deepfury / Deepfury Shield Wall": { built: "span" },
  "Lady Blaumeux / Blaumeux Shield Wall": { built: "span" },
  "Loro / Loro Improved Blocking": { built: "span" },
  "Sir Zeliek / Zeliek Shield Wall": { built: "span" },
  "Thane Korth'azz / Korth'azz Shield Wall": { built: "span" },
  "Sergeant Bly / Improved Blocking": { built: "bane" },
  "Kam Deepfury / Deepfury Defensive Stance": { built: "stance" },
  "Olaf / Shield Wall": { built: "aura" },
  "Olaf / Shield the Others": { built: "move" },
  "Scarlet Defender / Defender Shield Wall": { built: "aura" }
});

/** The reasons that are a shield's own mechanic left unbuilt, which the ceiling counts. */
export const SHIELD_UNBUILT = Object.freeze(["span", "againstBane", "attackReduction", "aura"]);

/* -------------------------------------------- */
/*  14's shield bearers: Block and Parry (O-795) */
/* -------------------------------------------- */

/**
 * **THE ABILITY LABELS THAT SAY A CREATURE CARRIES A SHIELD** (the lead's 795: *"if a creatures
 * lore or attack is related to a shield it should be able to block and parry. Fix this."*). Every
 * `SHIELD_WORDS` row whose shield is a shield held - a bash, a slam, a wall, a stance - and none of
 * the barriers of magic (*Shadow Shield*, *Anti-Magic Shield*, *Fire Shield*, *Ice Shield*,
 * *Damage Shield*, *A Wife's Shield*), which are a spell and not a thing in the hand. Read by label,
 * as `CREATURE_BLOCKS` is, so a world copy needs no migration; `blocks.test.mjs` holds the list to
 * D-2209's verdicts both ways.
 */
export const SHIELD_BEARING_LABELS = Object.freeze([
  "Anger'rel Shield Wall", "Anvilrage Shield Block", "Battleguard Slam", "Blaumeux Shield Wall", "Bly Shield Bash",
  "Defender Shield Bash", "Defender Shield Wall", "Deepfury Defensive Stance", "Deepfury Shield Slam", "Deepfury Shield Wall",
  "Improved Blocking", "Jed Shield Bash", "Korth'azz Shield Wall", "Kul Tiras Marine Shield Bash",
  "Kurzen Jungle Fighter Improved Blocking", "Locked Shields", "Loro Improved Blocking", "Loro Shield Slam",
  "Mograine Shield Wall", "Mol'dar Shield Bash", "Olaf Shield Slam", "Shield Bash", "Shield Block", "Shield Charge",
  "Shield Slam", "Shield Wall", "Shield the Others", "Slip'kik Shield Bash", "Warder Shield Block", "Zeliek Shield Wall"
]);

/** An attack row named for a shield (*Shield bash*, *Spiked shield*, *Viking shield*, *Shield rim*). */
export function shieldRowName(name) {
  return /\bshields?\b/i.test(String(name ?? ""));
}

/**
 * **EVERY CREATURE IN 14 THAT CARRIES A SHIELD, AND WHY** (O-795), by name, with the words that say
 * so. `by` is the first thing `shieldBearerOf` finds it by: `attack` (a row named for a shield),
 * `ability` (a `SHIELD_BEARING_LABELS` label), `item` (an equipped shield, 14's *Equipment. Shield
 * (equipped)*) or `lore` (the lore, tactics, ecology or behavior says it carries one). A `lore`
 * row names the creature's pack id too, which is all a renamed world copy still holds of it
 * (`_stats.compendiumSource`). `blocks.test.mjs` holds the table to the pack both ways with
 * `NOT_SHIELD`, so a new shield word in 14 fails until it is read.
 *
 * MY READING, for the lead: a `Shield Wall` ability is related to a shield even where no sentence
 * says the creature holds one (Highlord Mograine, Sir Zeliek, Thane Korth'azz), and a creature whose
 * lore gives it a shield is a bearer even where it fights with a two-handed weapon (Highlord
 * Mograine's Corrupted Ashbringer, the Scarlet Myrmidon's Greataxe).
 */
export const SHIELD_BEARERS = Object.freeze({
  "Alliance Footman": Object.freeze({ by: "attack", quote: "Shield bash" }),
  "Anger'rel": Object.freeze({ by: "attack", quote: "Spectral shield" }),
  "Anvilrage Guardsman": Object.freeze({ by: "attack", quote: "Shield bash; mail, a shield and a blade" }),
  "Argent Defender": Object.freeze({ by: "item", quote: "Equipment. Shield (equipped)" }),
  "Atal'ai Warrior": Object.freeze({ by: "lore", id: "7oyovmh25uI1rUHo", quote: "wear the sect's serpent on the shield arm" }),
  "Deathknight Understudy": Object.freeze({ by: "attack", quote: "Shield bash" }),
  "Fineous Darkvire": Object.freeze({ by: "attack", quote: "Shield edge" }),
  "Frostwolf Guardian": Object.freeze({ by: "lore", id: "uOJsyaischAhDa4d", quote: "Takes the blow behind its shield and gives it back." }),
  "Gath'Ilzogg": Object.freeze({ by: "attack", quote: "Shield slam" }),
  "General Angerforge": Object.freeze({ by: "attack", quote: "Shield bash" }),
  "Guard Fengus": Object.freeze({ by: "attack", quote: "Shield rim" }),
  "Guard Mol'dar": Object.freeze({ by: "attack", quote: "Shield rim" }),
  "Guard Slip'kik": Object.freeze({ by: "attack", quote: "Shield rim" }),
  "Highlord Mograine": Object.freeze({ by: "ability", quote: "Mograine Shield Wall" }),
  "Jed Runewatcher": Object.freeze({ by: "attack", quote: "Shield rim" }),
  "Kam Deepfury": Object.freeze({ by: "attack", quote: "Shield rim; Kam fights behind his shield" }),
  "Kul Tiras Marine": Object.freeze({ by: "ability", quote: "strikes one creature within 5 feet with its shield" }),
  "Kurzen Jungle Fighter": Object.freeze({ by: "ability", quote: "The jungle fighter carries a shield." }),
  "Lady Blaumeux": Object.freeze({ by: "ability", quote: "she raises her shield as a Reaction" }),
  "Loro": Object.freeze({ by: "attack", quote: "Shield bash" }),
  "Olaf": Object.freeze({ by: "attack", quote: "Viking shield" }),
  "Razorfen Battleguard": Object.freeze({ by: "attack", quote: "Spiked shield" }),
  "Scarlet Defender": Object.freeze({ by: "attack", quote: "Shield edge" }),
  "Scarlet Knight": Object.freeze({ by: "ability", quote: "Shield Slam; while holding an equipped shield" }),
  "Scarlet Myrmidon": Object.freeze({ by: "lore", id: "aw1tQ4IN2YgFWWnn", quote: "they carry his marks on their shields" }),
  "Scarlet Praetorian": Object.freeze({ by: "item", quote: "A praetorian in plate and shield" }),
  "Scourge Warder": Object.freeze({ by: "ability", quote: "Warder Shield Block; enough of the mind left to hold a door, a shield and an order" }),
  "Sergeant Bly": Object.freeze({ by: "ability", quote: "Bly raises his shield" }),
  "Sir Zeliek": Object.freeze({ by: "ability", quote: "Zeliek Shield Wall" }),
  "Skullsplitter Warrior": Object.freeze({ by: "ability", quote: "Their warriors fight with an axe and a shield." }),
  "Thane Korth'azz": Object.freeze({ by: "ability", quote: "Korth'azz Shield Wall" })
});

/**
 * **EVERY CREATURE WHOSE WORDS NAME A SHIELD AND THAT CARRIES NONE** (O-795), by name, with the
 * reason: a barrier of magic, a shield it strikes or breaks, another creature's shield, a figure of
 * speech, or an ally it shields by spell.
 */
export const NOT_SHIELD = Object.freeze({
  "Abomination": "a figure of speech: the Scourge's answer to a shield wall",
  "Blackrock Summoner": "a spell: Fire Shield",
  "Bleakheart Shadowstalker": "a spell: Shadow Shield shields an ally",
  "Burning Blade Summoner": "a figure of speech: the imp is the summoner's shield",
  "Dark Iron Ambassador": "a spell: Fire Shield",
  "Deathmaw": "another's shield: its prey is not the shield wall",
  "Dust Stormer": "a spell: Lightning Shield",
  "Elder Stranglethorn Tiger": "the party's shield: fight it with a shield in front",
  "Eviscerator": "a spell: Anti-Magic Shield",
  "Hakkari Priest": "a spell: Anti-Magic Shield",
  "Hate'rel": "a spell: Shadow Shield",
  "High Inquisitor Fairbanks": "a spell: shields himself with the Light",
  "High Interrogator Gerstahn": "a spell: Shadow Shield",
  "Imp": "a spell: Fire Shield on an ally",
  "Instructor Razuvious": "another's shield: his blows are meant for an understudy's shield",
  "Kul Tiras Sailor": "the party's shield: meet the charge with a shield",
  "Lesser Infernal": "a spell: Fire Shield",
  "Majordomo Executus": "a spell: Damage Shield on his allies",
  "Marduk Blackpool": "a spell: Shadow Shield",
  "Mechano-Frostwalker": "a spell: Ice Shield is Frost Armor",
  "Murloc Oracle": "a spell: shields the murloc in front",
  "Princess Moira Bronzebeard": "a spell: A Wife's Shield",
  "Qiraji Champion": "breaks shields: pincers edged to split shields and armor",
  "Red Drake": "a spell: Fire Shield on the wounded",
  "Scarlet Abbot": "a spell: shields whoever the party is beating on",
  "Scarlet Commander Mograine": "a spell: Divine Shield",
  "Scarlet Evoker": "a spell: a burning shield is Fire Shield",
  "Shadowfang Moonwalker": "a spell: Anti-Magic Shield",
  "Skullsplitter Mystic": "another's shield: behind the warriors' shields",
  "Vem": "another's shield: does little harm to a shield",
  "Venture Co. Geologist": "a spell: Fire Shield",
  "Vilebranch Scalper": "the party's shield: keep the casters behind somebody with a shield",
  "Wailing Banshee": "a spell: Anti-Magic Shield",
  "Walking Bomb": "the party's cover: a solid barrier can shield someone",
  "Weaver": "the party's act: free it or shield it",
  "Whirling Invader": "a spell: Lightning Shield"
});

/** The pack id a compendium source names, or null (`Compendium.azeroth-rpg.bestiary.Actor.<id>`). */
function packIdOf(source) {
  const m = /\.Actor\.([A-Za-z0-9]{16})$/.exec(String(source ?? ""));
  return m ? m[1] : null;
}

/**
 * **WHETHER 14 GIVES THIS CREATURE A SHIELD** (the lead's 795), read off the stored block so a world
 * copy needs no migration: an attack row named for a shield first, then an ability or Boss Action
 * labelled in `SHIELD_BEARING_LABELS`, then an equipped shield item, then a `lore` row of
 * `SHIELD_BEARERS` by the creature's name or by the pack id its compendium source names. A character
 * is never a bearer here: it Blocks and Parries with the things it holds.
 *
 * @param {{type?: string, name?: string, system?: object, items?: Iterable<object>,
 *   _stats?: {compendiumSource?: string|null}, flags?: object}|null} actor
 * @returns {{bears: boolean, by: "attack"|"ability"|"item"|"lore"|null, name: string|null}}
 */
export function shieldBearerOf(actor) {
  const none = { bears: false, by: null, name: null };
  if (!actor || actor.type !== "npc") return none;
  const sys = actor.system ?? {};
  const row = (sys.attacks ?? []).find(a => shieldRowName(a?.name));
  if (row) return { bears: true, by: "attack", name: String(row.name) };
  const labels = new Set(SHIELD_BEARING_LABELS);
  const ability = [...(sys.creatureAbilities ?? []), ...(sys.bossActions ?? [])].find(a => labels.has(String(a?.name ?? "").trim()));
  if (ability) return { bears: true, by: "ability", name: String(ability.name).trim() };
  const item = [...(actor.items ?? [])].find(i => i?.type === "armor" && i.system?.shield === true && i.system?.equipped === true);
  if (item) return { bears: true, by: "item", name: String(item.name ?? "") };
  const id = packIdOf(actor._stats?.compendiumSource) ?? packIdOf(actor.flags?.core?.sourceId);
  const lore = Object.entries(SHIELD_BEARERS).find(([name, r]) => r.by === "lore" && (name === actor.name || (id && r.id === id)));
  if (lore) return { bears: true, by: "lore", name: lore[0] };
  return none;
}

/**
 * **THE ROWS A SHIELD BEARER PARRIES WITH** (the lead's 795): its melee rows, which count as the
 * melee weapon in hand 06 §6 asks for (D-769's precedent: a shape's rows are *held and melee by
 * nature, so a natural attack parries*). A row named for a shield first, then the block's order, so
 * `canReact`'s `meleeWeapons[0]` is the row the creature strikes with. A row struck only by a throw
 * or a shot never parries.
 *
 * @param {Array<{name?: string, traits?: string[], range?: number|null}>} attacks
 * @returns {Array<{index: number, name: string, row: object}>}
 */
export function bearerParryRows(attacks = []) {
  return (attacks ?? [])
    .map((row, index) => ({ index, name: String(row?.name ?? ""), row }))
    .filter(r => r.name && rowAttackModes(r.row).includes("hand"))
    .sort((a, b) => (shieldRowName(b.name) ? 1 : 0) - (shieldRowName(a.name) ? 1 : 0) || a.index - b.index);
}
