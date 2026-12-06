import {reloadCost, reloadRemaining, rowReloadSlug} from "../rules/reload.mjs";
// 08 §20's Dark Iron Hands (D-911): *A dwarf firing it ignores its Reload.*
import {signatureEffects} from "../rules/signatures.mjs";
// A block row linked to an owned 08 weapon reloads through that weapon.
import {npcArmamentFor} from "../rules/npc-armament.mjs";
// The block row a Boss Action names (O-792).
import {namedAttackRow} from "../rules/boss-reloads.mjs";

export const RELOAD_FLAG = "reload";

/**
 * **A CREATURE'S OWN ROW IS A RELOAD CARRIER** (08 §5's Reload (X); the lead's
 * playtest: *"NPCs are unable to reload weapons that have that trait"*). 14's attack
 * rows are no items, so a row's reload state lives on the creature, under
 * `flags.azeroth-rpg.rowReload.<slug>`, and one carrier per row stands in for the
 * weapon document every reload door already takes: the same lock, receipt, payment,
 * shot reservation and GM review, never a second copy of them. A row's reference is
 * `row:<slug>`; an embedded id never starts with it.
 */
export const ROW_RELOAD_PREFIX = "row:";
/** Joins the creature's uuid and the row's slug; a Foundry uuid never holds `#`. */
export const ROW_RELOAD_UUID = "#attackRow:";
export const ROW_RELOAD_FLAG = "rowReload";

const carriers = new WeakMap();

function gunDrillOf(actor) {
  return Array.from(actor?.items ?? []).some(item => item.type === "talent"
    && item.system?.identifier === "gun-drill"
    && String(item.system?.race ?? "").toLowerCase() === "dwarf"
    && Number(item.system?.taken) > 0);
}

/** The one row of the creature's block whose name gives this slug, or null. */
function rowFor(actor, slug) {
  const rows = (actor?.system?.attacks ?? []).filter(row => rowReloadSlug(row?.name) === slug);
  return rows.length === 1 ? rows[0] : null;
}

function rowStore(actor, slug) {
  return actor?.flags?.["azeroth-rpg"]?.[ROW_RELOAD_FLAG]?.[slug] ?? null;
}

/**
 * The carrier for one row: identity-stable for a given creature object, so the
 * reload doors' `current.weapon === weapon` checks hold across reads. It reads and
 * writes the row's own flags and nothing else.
 */
function rowCarrier(actor, slug) {
  let byActor = carriers.get(actor);
  if (!byActor) { byActor = new Map(); carriers.set(actor, byActor); }
  let carrier = byActor.get(slug);
  if (carrier) return carrier;
  const path = `flags.azeroth-rpg.${ROW_RELOAD_FLAG}.${slug}.`;
  carrier = Object.freeze({
    type: "attackRow",
    id: `${ROW_RELOAD_PREFIX}${slug}`,
    get parent() { return actor; },
    get uuid() { return `${actor.uuid}${ROW_RELOAD_UUID}${slug}`; },
    get name() { return rowFor(actor, slug)?.name ?? slug; },
    get isOwner() { return actor.isOwner === true; },
    get flags() { return {"azeroth-rpg": {...(rowStore(actor, slug) ?? {})}}; },
    getFlag(scope, key) {
      if (scope !== "azeroth-rpg") return undefined;
      return String(key).split(".").reduce((at, part) => at?.[part], rowStore(actor, slug) ?? undefined);
    },
    setFlag(scope, key, value) {
      if (scope !== "azeroth-rpg") throw new Error("A row's reload carrier writes only its own flags");
      return actor.setFlag(scope, `${ROW_RELOAD_FLAG}.${slug}.${key}`, value);
    },
    update(data = {}) {
      const out = {};
      for (const [key, value] of Object.entries(data)) {
        if (!key.startsWith("flags.azeroth-rpg.")) throw new Error("A row's reload carrier writes only its own flags");
        out[`${path}${key.slice("flags.azeroth-rpg.".length)}`] = value;
      }
      return actor.update(out);
    }
  });
  byActor.set(slug, carrier);
  return carrier;
}

/**
 * The reference a creature's block row reloads under, or null: a row whose traits
 * carry 08 §5's Reload (X), whose name is unique on the block, and that is not
 * linked to an owned 08 weapon (that row reloads through the weapon). A bare
 * `Reload` with no X has no cost to read and stays untracked (`reloadCost`).
 */
export function rowReloadRef(actor, row) {
  if (!row || reloadCost(row.traits ?? []) === null) return null;
  if (npcArmamentFor(actor, row)) return null;
  const slug = rowReloadSlug(row.name);
  if (!slug || rowFor(actor, slug) !== row) return null;
  return `${ROW_RELOAD_PREFIX}${slug}`;
}

/**
 * **THE RELOAD REFERENCE OF A BLOCK ROW NAMED BY A BOSS ACTION** (O-792: Cut and Reload's
 * *reloads the flintlock pistol*, Covering Fire's rifle): the linked 08 weapon's id where the row
 * is armed with one (null where that weapon is not equipped), else the row's own `row:<slug>`.
 * Null where the creature holds no one row of that name, or the row carries no Reload (X).
 *
 * @param {Actor} actor
 * @param {string} name
 * @returns {string|null}
 */
export function reloadRefForRowName(actor, name) {
  const row = namedAttackRow(actor?.system?.attacks ?? [], name);
  if (!row) return null;
  const armament = npcArmamentFor(actor, row);
  if (armament) return armament.weapon ? armament.weapon.id : null;
  return rowReloadRef(actor, row);
}

/** Resolve the live embedded weapon, never trust a dialog's trait/talent snapshot.
 * Keep this read-only: firing and reloading must share an authoritative lock.
 * A `row:<slug>` reference answers the creature's block row through its carrier.
 */
export function weaponReloadState(actor, weaponId) {
  if (typeof weaponId === "string" && weaponId.startsWith(ROW_RELOAD_PREFIX)) {
    const slug = weaponId.slice(ROW_RELOAD_PREFIX.length);
    const row = slug ? rowFor(actor, slug) : null;
    if (!row || rowReloadRef(actor, row) !== weaponId) return null;
    const gunDrill = gunDrillOf(actor);
    const cost = reloadCost(row.traits ?? [], {gunDrill});
    const state = rowStore(actor, slug)?.[RELOAD_FLAG] ?? null;
    return {weapon: rowCarrier(actor, slug), cost, state, remaining: reloadRemaining(cost, state), gunDrill};
  }
  const weapon = actor?.items?.get?.(weaponId);
  if (!weapon || weapon.type !== "weapon" || weapon.parent !== actor) return null;
  const gunDrill = gunDrillOf(actor);
  // **A SIGNATURE THAT IGNORES THE WEAPON'S OWN RELOAD** (the Emperor's Thunder's Dark
  // Iron Hands; D-911): THIS weapon's descriptor alone, its gate judged on the bearer,
  // so a second gun in the other hand reloads as it always did.
  const ignores = weapon.system?.equipped === true
    && signatureEffects([weapon], actor.signatureState ?? {}, {weaponId: weapon.id}).ignoresReload === true;
  const cost = ignores ? null : reloadCost(weapon.system?.traits ?? [], {gunDrill});
  const state = weapon.flags?.["azeroth-rpg"]?.[RELOAD_FLAG] ?? null;
  const remaining = reloadRemaining(cost, state);
  return {weapon, cost, state, remaining, gunDrill};
}

/**
 * The reload carrier a query names by uuid: an embedded weapon of the actor it
 * resolves to, or a creature's row (`<actor uuid>#attackRow:<slug>`). Null for
 * anything else. Shared by every reload query handler.
 */
export async function reloadCarrierFor(uuid, resolve) {
  if (typeof uuid !== "string" || !uuid || typeof resolve !== "function") return null;
  const at = uuid.indexOf(ROW_RELOAD_UUID);
  if (at > 0) {
    const actor = await resolve(uuid.slice(0, at));
    const slug = uuid.slice(at + ROW_RELOAD_UUID.length);
    return actor && slug ? weaponReloadState(actor, `${ROW_RELOAD_PREFIX}${slug}`)?.weapon ?? null : null;
  }
  const weapon = await resolve(uuid);
  const actor = weapon?.parent;
  return weapon?.type === "weapon" && actor?.items?.get?.(weapon.id) === weapon ? weapon : null;
}
