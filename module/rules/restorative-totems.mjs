/**
 * **02's HEALING STREAM HEALS EVERY ALLY IN REACH AT THE START OF EACH ROUND** (D-2539; the lead:
 * *"Healing stream totem should heal every friendly target in the radius for 1 at the start of each
 * round, instead of just 1 friendly target"*). No Foundry dependencies.
 *
 * 02: *At the start of each round, every ally within 30 feet of the totem recovers 1 Health*; 04's
 * Healing Stream Totem talent: *restores 1 more Health per rank*. The pulse is
 * `effects/restorative-totems.mjs#healingStreamRound`, called from `AzerothCombat#_onStartRound` on
 * the active GM's client: no button, no chooser, no charges and no claim. This is its law:
 *
 * - **The amount** is `1 + rank`, the rank capped at 2 (`HEALING_STREAM_MAX_RANK`).
 * - **Who** is every ally of the SHAMAN (`rules/distance.mjs#countsAsAlly`, the shaman counting as
 *   their own ally, D-755) standing within reach of the totem on its scene and level, hurt, not in
 *   Ice Block, not a spirit, not refused by the undead healing rule, and not a totem
 *   (`healingStreamRefusal`). A linked actor with several tokens is healed once
 *   (`healingStreamTargets`).
 * - **Once a round a totem**: the round's key (`restorativeTotemRoundKey`) is recorded on the fight
 *   before anything is healed, so a second round start or a reload heals nobody twice.
 *
 * **MANA TIDE IS NOT HERE** (O-797): its Mana is the aura door's laid tick (`rules/totems.mjs`
 * `#totemAuraFor`), so nothing here can give it a second time.
 *
 * **THE KEY IS READ THROUGH `bareName`** (O-799): a live bond records the bestiary entry's name
 * (`documents/bound.mjs#createBoundActor`: `entryName: data.name`, so `Healing Stream Totem`),
 * and 02 prints `Healing Stream`.
 */
import {talentEffect} from "./talent-effects.mjs";
import {bareName} from "./totems.mjs";

const DEFINITIONS = Object.freeze({
  "Healing Stream": Object.freeze({identifier: "healing-stream-totem", amount: 1, range: 30})
});

/** The highest rank 04's Healing Stream Totem talent counts. */
export const HEALING_STREAM_MAX_RANK = 2;

/** The fight's flag a round's heals are recorded under, one row a totem a round (D-2539). */
export const RESTORATIVE_TOTEM_FLAG = "restorativeTotemUses";

/** The flag a round's result card carries its record under (`flags.azeroth-rpg.healingStreamRound`). */
export const HEALING_STREAM_CARD = "healingStreamRound";

/**
 * What a bound Healing Stream Totem restores, read off the bond and the shaman's taken talents,
 * or null for any other bond. Read the bound entry, not its editable actor display name.
 *
 * @param {{kind: string, entryName: string, ownerUuid: string}} bond
 * @param {Array<object>} [talents]  the shaman's `takenTalents()`
 * @returns {{name: string, identifier: string, ownerUuid: string, resource: string, rank: number,
 *   amount: number, range: number}|null}
 */
export function restorativeTotem(bond, talents = []) {
  if (bond?.kind !== "totem" || !bond.ownerUuid) return null;
  const key = bareName(bond.entryName ?? "");
  const definition = Object.hasOwn(DEFINITIONS, key) ? DEFINITIONS[key] : null;
  if (!definition) return null;
  const rank = Math.max(0, ...(talents ?? []).filter(t => String(t?.className).toLowerCase() === "shaman"
    && t.identifier === definition.identifier && talentEffect(t.className,t.identifier)?.restorativeTotem===key)
    .map(t => Math.min(HEALING_STREAM_MAX_RANK, Math.max(0, Math.trunc(Number(t.taken)) || 0))));
  return {
    name: key, identifier: definition.identifier, ownerUuid: bond.ownerUuid,
    resource: "health", rank,
    amount: definition.amount + rank,
    range: definition.range
  };
}

/**
 * One totem token's round: the durable identity a reload or a second round start cannot heal
 * twice under. Null where any part is missing.
 */
export function restorativeTotemRoundKey({combatId, round, sourceUuid} = {}) {
  if (!combatId || !sourceUuid || !Number.isInteger(round) || round < 1) return null;
  return JSON.stringify([combatId, round, sourceUuid]);
}

/**
 * The fight's records worth keeping at this round: this round's rows alone, so the flag never grows
 * past the totems standing. A row from an older round, or of the retired card's shape (its `round`
 * was a key string), is dropped.
 *
 * @param {Array<{key: string, round: number}>|*} records  the fight's `RESTORATIVE_TOTEM_FLAG`
 * @param {number} round
 */
export function roundRecords(records, round) {
  return (Array.isArray(records) ? records : [])
    .filter(row => row && typeof row.key === "string" && Number.isInteger(row.round) && row.round === round)
    .map(row => ({key: row.key, round: row.round}));
}

/**
 * Why this creature recovers nothing from this totem this round, or null where it does. Every fact
 * is the adapter's, read off the totem's own scene.
 *
 * @param {{restoration: object|null, source: {sceneId: string, health: number, defeated?: boolean},
 *   target: {sceneId: string, sameLevel?: boolean, ally?: boolean, totem?: boolean, spirit?: boolean,
 *   iceBlock?: boolean, hurt?: boolean, undead?: string|null}, distance: number}} facts
 * @returns {string|null}  `missing`, `sourceInactive`, `totem`, `spirit`, `enemy`, `scene`, `level`,
 *   `range`, `iceBlock`, `unhurt` or `undead`
 */
export function healingStreamRefusal({restoration, source, target, distance} = {}) {
  if (!restoration || !source?.sceneId || !target?.sceneId) return "missing";
  if (source.defeated || !Number.isFinite(source.health) || source.health <= 0) return "sourceInactive";
  // A totem is none of a totem's targets (02: *You count as an ally; a totem does not*).
  if (target.totem === true) return "totem";
  // A spirit is outside the scene's physical restoration.
  if (target.spirit === true) return "spirit";
  if (target.ally !== true) return "enemy";
  if (source.sceneId !== target.sceneId) return "scene";
  if (target.sameLevel === false) return "level";
  if (!Number.isFinite(distance) || distance < 0 || distance > restoration.range) return "range";
  if (target.iceBlock === true) return "iceBlock";
  // A creature at its Health maximum is passed over: there is nothing to restore.
  if (target.hurt === false) return "unhurt";
  if (target.undead) return "undead";
  return null;
}

/**
 * **EVERY ALLY IN REACH, EACH ONCE** (D-2539). `rows` is one row a token on the totem's scene, each
 * carrying `actorUuid`, `name` and `refusal` (`healingStreamRefusal`'s answer). A linked actor with
 * several tokens is one Health pool, so it is healed once where ANY of its tokens is in reach. The
 * answer is sorted by name, then uuid, so the card reads the same on every run.
 *
 * @param {object|null} restoration  `restorativeTotem`'s answer
 * @param {Array<{actorUuid: string, name?: string, refusal: string|null}>} rows
 * @returns {Array<object>}  the first in-reach row of each actor healed
 */
export function healingStreamTargets(restoration, rows = []) {
  if (!restoration || !(restoration.amount > 0)) return [];
  const chosen = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row?.actorUuid || row.refusal || chosen.has(row.actorUuid)) continue;
    chosen.set(row.actorUuid, row);
  }
  return [...chosen.values()].sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? ""))
    || String(a.actorUuid).localeCompare(String(b.actorUuid)));
}

/**
 * Whether an ability card is a Use of a Healing Stream Totem's own Healing Stream ability. Since
 * D-2539 the ability is passive (`rules/ability-automation.mjs`'s own door), so only a totem bound
 * before the change still draws a Use; its Apply refuses in words (`dice/chat.mjs`), because the
 * round's start is what heals.
 *
 * @param {{kind?: string, title?: string}} flags  the ability card's `flags["azeroth-rpg"]`
 * @param {object|null} bond                      the speaker's bond (`documents/bound.mjs#bondOf`)
 */
export function isHealingStreamUse(flags = {}, bond = null) {
  const restoration = restorativeTotem(bond);
  return flags?.kind === "ability" && restoration !== null && bareName(String(flags.title ?? "")) === restoration.name;
}
