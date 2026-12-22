/**
 * **A CONSUMABLE'S LASTING BOON, AND WHAT IT LETS THE DRINKER SEE** (08 section 12's Elixirs and Utility
 * draughts; the lead: *"Epic riders and all item/consumable uses must be automated"*; D-2552). Pure: no
 * Foundry imports (CLAUDE.md section 3).
 *
 * Three descriptors ride `system.use`, stamped by the parser off the item's own Effect run
 * (`consumables.mjs#seedUse`) and read by the one door that runs the item (`workflows.useGear`):
 *
 * | key      | 08's words                                                  | what it is                         |
 * |----------|-------------------------------------------------------------|------------------------------------|
 * | `boon`   | *A Boon on Perception Tests to find demons within 120 feet* | `{test, skill, gate, within}`      |
 * | `immune` | *End **Frightened**, and take no more for a minute*        | the condition ids the drink refuses |
 * | `sees`   | *End **Blinded**, and see the invisible for a minute*      | `"invisible"`                      |
 *
 * **A BOON IS A LINE ON THE ROLL DIALOG, NEVER A NUMBER** (CLAUDE.md section 6): `useGear` lays a carrier
 * effect for the drink's span wearing `flags.azeroth-rpg.consumableBoon`, and `consumableBoonLines` draws
 * it on every Test of the named skill while it stands. 08 names a purpose beside each Boon (*to notice
 * the hidden*, *to find demons*), and D2 section 12 leaves the table's call to the table: the line is
 * ticked only where the roll's own facts answer the purpose (a first target of the named type, measured
 * within the feet; a first target under lesser invisibility), unticked where they cannot say, and not
 * drawn where they say no.
 */

import { AZEROTH } from "../config.mjs";
import { gateHolds, targetFactsOf } from "./talent-gates.mjs";

/** The flag a consumable's Boon carrier wears: `{version: 1, identifier, name, test, skill, gate, within}`. */
export const CONSUMABLE_BOON_FLAG = "consumableBoon";

/** The flag a consumable's sight carrier wears: `{version: 1, identifier, name, sees}`. */
export const CONSUMABLE_SIGHT_FLAG = "consumableSight";

/** The token's own mark while the sight is written: `{prior}`, the See Invisibility it held before. */
export const SEE_INVISIBLE_MARK = "consumableSeeInvisible";

/** What a Boon's purpose may be, as 08 words it. */
export const BOON_GATES = Object.freeze(["hidden", "demon", "undead", "lesserInvisibility"]);

/** What a drink lets its drinker see. */
export const SIGHTS = Object.freeze(["invisible"]);

/** The Test kinds a consumable's Boon names. */
export const BOON_TESTS = Object.freeze(["skill"]);

/** A skill's key from its name in the book: *Perception* is `perception`, *Spirit Lore* is `spiritLore`. */
function skillKey(words) {
  const parts = String(words ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return null;
  const key = parts.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join("");
  return Object.hasOwn(AZEROTH.skills ?? {}, key) ? key : null;
}

/** The purpose a Boon names, read strictly. An unknown phrase is no Boon at all. */
const GATE_READERS = [
  [/^to notice the hidden$/i, () => ({ gate: "hidden", within: null })],
  [/^to find demons within (\d+) feet$/i, m => ({ gate: "demon", within: Number(m[1]) })],
  [/^to find the undead within (\d+) feet$/i, m => ({ gate: "undead", within: Number(m[1]) })],
  [/^against lesser invisibility$/i, () => ({ gate: "lesserInvisibility", within: null })]
];

/**
 * **READ A BOON OFF AN EFFECT RUN** (*A Boon on Perception Tests to find demons within 120 feet, for an
 * hour*). The span is `durationIn`'s and is not read here. Null where the run is not one sentence of
 * this shape, names a skill the system lacks, or a purpose `GATE_READERS` does not know.
 *
 * @param {string} effect  the item's Effect run, flattened
 * @returns {{test: "skill", skill: string, gate: string, within: number|null}|null}
 */
export function readBoon(effect) {
  const m = /^A Boon on ([A-Z][A-Za-z ]*?) Tests (.+?), for (?:an?|one|two|five|ten|\d+) (?:minute|hour)s?\.?$/.exec(String(effect ?? "").trim());
  if (!m) return null;
  const skill = skillKey(m[1]);
  if (!skill) return null;
  const reader = GATE_READERS.find(([re]) => re.test(m[2]));
  if (!reader) return null;
  return { test: "skill", skill, ...reader[1](reader[0].exec(m[2])) };
}

/** *and take no more* after an *End **X*** names the same conditions as a refusal for the span. */
export function readImmune(effect, ends = []) {
  return /\band take no more\b/i.test(String(effect ?? "")) && Array.isArray(ends) ? [...ends] : [];
}

/** *see the invisible* is the one sight a drink gives. */
export function readSees(effect) {
  return /\bsee the invisible\b/i.test(String(effect ?? "")) ? "invisible" : null;
}

const num = v => {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? n : null;
};
const oneOf = (v, keys) => (typeof v === "string" && keys.includes(v) ? v : null);

/**
 * **A STORED BOON MADE VALID, ONLY THE KEYS THAT ARE THERE** (CLAUDE.md section 15: `migrateData` runs
 * over partial update data). A non-object is null; every key of an object is cleaned only where present.
 */
export function cleanBoon(raw) {
  if (raw === null || raw === undefined || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {};
  if ("test" in raw) out.test = oneOf(raw.test, BOON_TESTS);
  if ("skill" in raw) out.skill = typeof raw.skill === "string" && Object.hasOwn(AZEROTH.skills ?? {}, raw.skill) ? raw.skill : null;
  if ("gate" in raw) out.gate = oneOf(raw.gate, BOON_GATES);
  if ("within" in raw) out.within = num(raw.within);
  return out;
}

/** A stored refusal list made valid: condition ids the vocabulary knows (all strings where none is given). */
export function cleanImmune(raw, conditions = []) {
  return Array.isArray(raw) ? raw.filter(id => typeof id === "string" && id && (!conditions.length || conditions.includes(id))) : [];
}

/** A stored sight made valid. */
export function cleanSees(raw) {
  return oneOf(raw, SIGHTS);
}

/** The carrier's flag for a drink's Boon, or null where the descriptor is incomplete. */
export function boonCarrierFlag(boon, { identifier = "", name = "" } = {}) {
  const b = cleanBoon(boon);
  if (!b?.test || !b.skill || !b.gate) return null;
  return { version: 1, identifier: String(identifier), name: String(name), test: b.test, skill: b.skill, gate: b.gate, within: b.within ?? null };
}

/** Whether an effect is acting now: present, switched on, unexpired. */
function acting(effect) {
  return Boolean(effect) && effect.disabled !== true && effect.active !== false && effect.isSuppressed !== true && effect.duration?.expired !== true;
}

/**
 * **THE LINES A DRINK'S BOON DRAWS ON THIS TEST** (`roll-dialog.mjs#prepareRoll`). One line a carrier, on
 * a Test of the carrier's kind and skill alone, a second drink of the same item counted once.
 *
 * - `hidden`: whether this Test is to notice a hidden creature is the table's: unticked.
 * - `demon`, `undead`: through the one type gate (`talent-gates.mjs#gateHolds`'s `targetType`, the type
 *   gate `type-boons.mjs` reads). A first target of the type, measured within the feet: ticked. No
 *   target, a type that cannot be read, or a distance not measured: unticked. A first target of
 *   another type, or measured past the feet: no line.
 * - `lesserInvisibility`: a first target under lesser invisibility: ticked; no target: unticked; a
 *   target that is not: no line.
 *
 * @param {{effects?: Iterable<object>, kind?: string, skill?: string|null, target?: object|null, feet?: number|null}} o
 *   `target` the first target snapshot (`roll-dialog.mjs#targetSnapshots`), `feet` the distance to it
 * @returns {Array<{id: string, label: string, name: string, boons: number, banes: number, modifier: number, checked: boolean}>}
 */
export function consumableBoonLines({ effects = [], kind = "skill", skill = null, target = null, feet = null } = {}) {
  const out = [];
  const seen = new Set();
  for (const effect of effects ?? []) {
    if (!acting(effect)) continue;
    const flag = effect.flags?.["azeroth-rpg"]?.[CONSUMABLE_BOON_FLAG];
    if (flag?.version !== 1 || flag.test !== kind || !flag.skill || flag.skill !== skill || !BOON_GATES.includes(flag.gate)) continue;
    const key = flag.identifier || flag.name;
    if (seen.has(key)) continue;
    let checked = false;
    if (flag.gate === "demon" || flag.gate === "undead") {
      const holds = target ? gateHolds({ targetType: flag.gate }, { target: targetFactsOf(target) }) : null;
      if (holds === false) continue;
      const measured = Number.isFinite(Number(feet)) && feet !== null;
      const within = num(flag.within);
      if (holds === true && measured && within !== null && Number(feet) > within) continue;
      checked = holds === true && (within === null || measured);
    } else if (flag.gate === "lesserInvisibility") {
      if (target && target.lesserInvisible !== true) continue;
      checked = Boolean(target) && target.lesserInvisible === true;
    }
    seen.add(key);
    out.push({
      id: `consumable-boon:${effect.id ?? effect._id ?? key}`,
      label: `AZEROTH.ConsumableBoon.Line.${flag.gate}`,
      name: flag.name || flag.identifier,
      boons: 1, banes: 0, modifier: 0, checked
    });
  }
  return out;
}

/** Whether an effect is a drink's sight carrier, acting now. */
export function sightActs(effects = []) {
  for (const effect of effects ?? []) {
    if (!acting(effect)) continue;
    if (effect.flags?.["azeroth-rpg"]?.[CONSUMABLE_SIGHT_FLAG]?.sees === "invisible") return true;
  }
  return false;
}

/**
 * **WHAT A TOKEN SEES BY WHILE THE DRINK ACTS** (*see the invisible for a minute*): core's
 * `seeInvisibility` detection mode, switched on, with no range (14.367 `TokenDocument#_prepareDetectionModes`:
 * *A null value is treated as unlimited range*; 08 gives the drink none), and the token's own mark holding
 * the See Invisibility it held before (Spectral Sight's, Eyes in the Walls'), so the withdrawal puts that
 * back. Null where the token already carries the mark: nothing to write.
 *
 * @param {object} token  the plain source
 * @returns {Record<string, unknown>|null}
 */
export function seeInvisiblePatch(token = {}) {
  if (token?.flags?.["azeroth-rpg"]?.[SEE_INVISIBLE_MARK] !== undefined) return null;
  const prior = token?.detectionModes?.seeInvisibility ?? null;
  return {
    "detectionModes.seeInvisibility": { enabled: true, range: null },
    [`flags.azeroth-rpg.${SEE_INVISIBLE_MARK}`]: { prior: prior ? { enabled: prior.enabled !== false, range: prior.range ?? null } : null }
  };
}

/**
 * **THE SIGHT PUT BACK** once the drink ends: the token's `detectionModes` with See Invisibility as it
 * stood before the drink, or without it where it had none, handed back whole for the door to replace
 * (a TypedObjectField key cannot be deleted by a dotted path). Null for a token the drink never wrote.
 *
 * @param {object} token  the plain source
 * @returns {{detectionModes: object}|null}
 */
export function seeInvisibleWithdrawn(token = {}) {
  const mark = token?.flags?.["azeroth-rpg"]?.[SEE_INVISIBLE_MARK];
  if (mark === undefined) return null;
  const modes = { ...(token?.detectionModes ?? {}) };
  if (mark?.prior) modes.seeInvisibility = { enabled: mark.prior.enabled !== false, range: mark.prior.range ?? null };
  else delete modes.seeInvisibility;
  return { detectionModes: modes };
}
