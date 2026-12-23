/**
 * Bound creatures: the door (D-643).
 *
 * A feature's pick - the Companion's beast, the Bound Demon's demon, the
 * Elemental Bond's elemental, the Totem's totem - and a talent's summons
 * make a WORLD ACTOR the bond links: in the Bound folder, owned by the
 * character's owners, its token friendly and linked for a held creature,
 * carrying `flags.azeroth-rpg.bond` back to the owner, and recorded on the
 * feature's `known`. The owner's talents ride it as Active Effects
 * (`rules/bound.mjs#boundEffects`), refreshed by `syncBoundFor` after every
 * feature sync and at every fight's end.
 *
 * A player cannot create a world actor, so a player's bind goes through
 * v14's `User#query` to the active GM's client (`CONFIG.queries`, registered
 * in `module/queries.mjs`); a GM's runs the handler directly. The handler
 * checks what the caller may do before it writes anything.
 */

import { AZEROTH } from "../config.mjs";
import { bondedDefenses } from "../rules/npc-wards.mjs";
import { BOUND_DEMON, bindingFor, bossRefusal, boundEffects, boundSignatureEffects, capacity, creatureDown, demonGate, demonRoleBase, demonsToSend, dismissRefusal, eligible, healthAfterMaxChange, heldDemonRefusal, releaseDeletes, resummons, standingDemons, strayTokens } from "../rules/bound.mjs";
// The Warlock's second-class level, for Bound Demon's greater demons (D-2222).
import { secondaryLevel } from "../rules/progression.mjs";
// A dismissal takes tokens off through the GM's client (O-789): asked before the Half-Action.
import { gmAbsentFor } from "../rules/gm-writes.mjs";
// Dark Minion's count, judged on the GM's client (the B2 review).
import { raiseRefusal, raiseRowsFor } from "../rules/raise.mjs";
// The Necromancer's lead, read by the bound sync for 04's Bone Vanguard (Phase 4c-T).
import { HORDE_LEAD_FLAG, leadFor } from "../rules/horde.mjs";
import { hordeMember } from "../rules/necromancer-features.mjs";
import { prototypeTokenFor } from "../rules/bestiary.mjs";
// A thrall's bond (04's Thrall of the Banshee; the lead's ruling of 2026-10-22).
import { THRALL_FLAG, isThrallBond } from "../rules/legacy-uses.mjs";
import { commandDemonReturn } from "../rules/command-demon-return.mjs";
import { commandDemonRangeRefusal } from "../effects/command-demon-range.mjs";
import { verifyCommandDemonSight } from "../effects/command-demon-sight-query.mjs";
// 02's Aspect of the Beast (the Ranger rework): the companion's damage while the owner holds it.
import { beastDamageOf } from "../effects/ranger-aspects.mjs";

export const BIND_QUERY = "azeroth-rpg.bind";
export const UNBIND_QUERY = "azeroth-rpg.unbind";
export const RELEASE_COMMAND_QUERY = "azeroth-rpg.releaseCommandDemon";
export const DISMISS_QUERY = "azeroth-rpg.dismissBound";
const FLAG = "bond";
const releasingCommands = new Set();
const commandingDemons = new Set();

/**
 * The world actor behind a token's synthetic one (D-650). A bond lives on
 * the world actor: a token placed before the bond carries none, and a
 * release pressed on a token's sheet must reach the world, or the slot
 * stays full.
 */
export function worldActorOf(actor) {
  if (!actor) return null;
  return actor.isToken ? (game.actors.get(actor.id) ?? actor) : actor;
}

/**
 * The bond a creature carries, or null - read off the world actor, and **a thrall's off
 * its own token** (04's Thrall of the Banshee; the lead, 2026-10-22: *"Have the
 * creature stat block for the token set to bound to the player by GM who can then
 * remove it"*): a thrall is ONE creature, so its bond is written on the token's own
 * actor - an unlinked token's delta - and read there where the world actor carries
 * none. No other bond is ever written on a token.
 */
export function bondOf(actor) {
  const world = worldActorOf(actor)?.getFlag?.("azeroth-rpg", FLAG) ?? null;
  if (world) return world;
  const own = actor?.isToken ? (actor.getFlag?.("azeroth-rpg", FLAG) ?? null) : null;
  return isThrallBond(own) ? own : null;
}

/**
 * **A THRALL'S BOND, WRITTEN** (the lead's ruling of 2026-10-22): `rules/legacy-uses.mjs
 * #thrallBond`'s record on the token's own actor, on the client that may write it - the
 * GM's (`effects/legacy-uses.mjs#bindThrall` runs there alone). No ownership, no folder,
 * no prototype token: the bond is the stat block's mark, the tracker's side and
 * Initiative, and the GM's release.
 *
 * @param {Actor} actor  the token's own actor
 * @param {object} bond  `thrallBond`'s
 */
export async function writeThrallBond(actor, bond) {
  if (!actor?.isOwner || !isThrallBond(bond)) return null;
  await actor.update({ [`flags.azeroth-rpg.${FLAG}`]: bond });
  return actor;
}

/**
 * **A THRALL RELEASED** (the lead: *"... by GM who can then remove it"*; the Charmed's
 * one minute): the token's side put back, the bond taken off, and - pressed from the
 * banner - the thrall's Charmed ended with it, so the two never part. Idempotent: the
 * Charmed's deletion runs this again and finds no bond.
 *
 * @param {Actor} actor  the token's own actor (or a linked thrall's world actor)
 * @param {{endCharmed?: boolean}} [o]
 * @returns {Promise<Actor|null>}
 */
export async function releaseThrallBond(actor, { endCharmed = true } = {}) {
  const bond = actor?.getFlag?.("azeroth-rpg", FLAG) ?? null;
  if (!isThrallBond(bond) || !actor.isOwner) return null;
  const expectedBond = JSON.stringify(bond);
  const unchanged = () => actor.isOwner && JSON.stringify(actor.getFlag("azeroth-rpg", FLAG)) === expectedBond;
  const restore = bond.restore ?? {};
  let token = null;
  try {
    token = restore.tokenUuid ? await fromUuid(restore.tokenUuid) : null;
  } catch {
    token = null;
  }
  if (!unchanged() || (restore.tokenUuid && token?.documentName !== "Token")) return null;
  if (token?.documentName === "Token" && Number.isInteger(restore.disposition) && token.disposition !== restore.disposition) {
    await token.update({ disposition: restore.disposition });
  }
  if (!unchanged() || (token && Number.isInteger(restore.disposition) && token.disposition !== restore.disposition)) return null;
  await actor.unsetFlag("azeroth-rpg", FLAG);
  if (!actor.isOwner || actor.getFlag("azeroth-rpg", FLAG)) return null;
  if (endCharmed) {
    const ids = (actor.effects ?? []).filter(e => e.flags?.["azeroth-rpg"]?.[THRALL_FLAG]).map(e => e.id);
    if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
    if (ids.some(id => actor.effects.some(e => e.id === id))) return null;
  }
  ui.notifications?.info(game.i18n.format("AZEROTH.Thrall.Released", { name: actor.name, owner: bond.ownerName ?? "" }));
  return actor;
}

/** The names of what an owner holds of a kind, for a refusal or a note. */
export function heldNames(owner, kind = null) {
  return boundOf(owner, kind).map(a => a.name);
}

/** The world actors bound to an owner, of one kind or every kind. */
export function boundOf(owner, kind = null) {
  if (!owner) return [];
  return game.actors.filter(a => {
    const b = bondOf(a);
    return b && b.ownerUuid === owner.uuid && (!kind || b.kind === kind);
  });
}

/** How many of a kind count against the owner's capacity. */
export function boundCount(owner, kind) {
  return boundOf(owner, kind).filter(a => !bondOf(a)?.uncounted).length;
}

/**
 * The owner's demons as `rules/bound.mjs#heldDemonRefusal` and `#standingDemons` read them (D-2240):
 * the bond's entry, span and count, whether it is down, and - with a scene - where its first token
 * stands in that scene's token collection (the order the tokens were made in).
 *
 * @param {Actor} owner
 * @param {Scene|null} [scene]
 * @returns {Array<{uuid: string, name: string, actor: Actor, entryUuid: string|null, entryName: string|null,
 *   until: string|null, uncounted: boolean, down: boolean, order: number|null}>}
 */
export function heldDemonRows(owner, scene = null) {
  const order = new Map();
  let i = 0;
  for (const t of scene?.tokens ?? []) {
    if (!order.has(t.actorId)) order.set(t.actorId, i);
    i += 1;
  }
  return boundOf(owner, "demon").map(a => {
    const bond = bondOf(a);
    return {
      uuid: a.uuid, name: a.name, actor: a, entryUuid: bond?.entryUuid ?? null, entryName: bond?.entryName ?? null,
      until: bond?.until ?? null, uncounted: bond?.uncounted === true,
      down: creatureDown({ health: a.system?.health ?? null, statuses: a.statuses ?? [], defeated: CONFIG.specialStatusEffects?.DEFEATED ?? "dead" }),
      order: order.has(a.id) ? order.get(a.id) : null
    };
  });
}

/**
 * **A SUMMONING PAST THE CAPACITY SENDS THE EARLIEST STANDING DEMON AWAY** (D-2240; the lead: *"the
 * previous demon type is removed from the active scene"*). Run on the GM's client by the summon door
 * once the incoming demon's token stands: the owner's other held demons standing on that scene, the
 * capacity read off the owner's own talents here (never the asker's word), and each one sent away
 * taken off the board through `takeTokensOff` - the world actor and its bond kept, as a Dismiss keeps
 * them. Resolves to what went, in the order it went.
 *
 * @param {Actor} owner  the warlock
 * @param {Scene} scene  the scene the incoming demon was placed on
 * @param {{incoming?: Actor|null}} [o]
 * @returns {Promise<Array<{uuid: string, name: string, removed: number}>>}
 */
export async function sendAwayOverRoom(owner, scene, { incoming = null } = {}) {
  if (!owner || !scene) return [];
  const room = capacity("demon", { level: owner.system?.level ?? 1, talents: talentsOf(owner) });
  const standing = standingDemons(heldDemonRows(owner, scene), { exclude: incoming?.uuid ?? null });
  const out = [];
  for (const row of demonsToSend(standing, room)) {
    out.push({ uuid: row.uuid, name: row.name, removed: await takeTokensOff(row.actor) });
  }
  return out;
}

/**
 * The owner's talents as the rule reads them: by identifier for the rows keyed so
 * (D-643's), and with the class, the people and the name so a row read by KIND
 * finds them (the Legacy branches' door 6: a construct's capacity and its numbers,
 * door 20's attack patch).
 */
function talentsOf(owner) {
  return owner.items.filter(i => i.type === "talent").map(i => ({
    identifier: i.system.identifier, taken: i.system.taken ?? 0,
    className: i.system.className ?? "", race: i.system.race ?? null, name: i.name
  }));
}

/**
 * An Actor folder by localised name, found or made.
 *
 * **THE `await` IS LOAD-BEARING.** Without it the `??` yields the PROMISE
 * `Folder.create` returns, every caller reads `folder?.id` off a Promise and
 * gets `undefined`, and the creature is made at the root — so the very first
 * creature anybody bound, the one that had to create the folder, never went
 * into it (found while chasing the lead's *generated items aren't staying in
 * their folder*, 2026-09-07).
 */
export async function actorFolder(key) {
  const name = game.i18n.localize(key);
  const held = game.folders.find(f => f.type === "Actor" && f.name === name);
  return held ?? await Folder.create({ name, type: "Actor" });
}

/** The Bound folder, found or made. */
async function boundFolder() {
  return actorFolder("AZEROTH.Bound.Folder");
}

/**
 * The Unbound folder, found or made (the lead, 2026-09-07).
 *
 * A released creature stayed in Bound with no bond on it, so the folder
 * gathered every creature anybody had ever bound and said nothing about which
 * were still held. A release moves it out.
 */
async function unboundFolder() {
  return actorFolder("AZEROTH.Bound.UnboundFolder");
}

/** The ownership a bound creature takes: every non-GM owner of the character, at OWNER. */
function ownershipFor(owner) {
  const OWNER = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  const out = { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE };
  for (const [userId, level] of Object.entries(owner.ownership ?? {})) {
    if (userId === "default" || level < OWNER || game.users.get(userId)?.isGM) continue;
    out[userId] = OWNER;
  }
  return out;
}

/**
 * **THE WEIGHT CLASS OF THE 14 ENTRY A WORLD CREATURE WAS MADE FROM** (D-1804, read as
 * D-1798 reads an elemental's family): `_stats.compendiumSource`, else its bond's
 * `entryUuid`, looked up synchronously - a loaded document or the pack's index entry,
 * which carries `system.weightClass` once any chooser has read the index. Null where
 * neither names a bestiary entry or the entry is not to hand.
 *
 * @param {Actor} actor
 * @returns {string|null}
 */
export function sourceWeightClassOf(actor) {
  for (const uuid of [actor?._stats?.compendiumSource, bondOf(actor)?.entryUuid]) {
    if (typeof uuid !== "string" || !uuid.startsWith("Compendium.azeroth-rpg.bestiary.")) continue;
    const found = fromUuidSync(uuid, { strict: false });
    const weight = found?.system?.weightClass ?? null;
    if (typeof weight === "string" && weight) return weight;
  }
  return null;
}

/**
 * Make the world actor for a bond. `entry` is a bestiary document; `block`
 * is `{name, img, system}` for a creature 14 prints no block for (a totem,
 * built by `rules/bound.mjs#totemBlock`). One actor stands for a multiple
 * summon, its tokens unlinked so each carries its own Health.
 */
export async function createBoundActor({ owner, feature = null, entry = null, block = null, kind, until = null, uncounted = false, school = null, count = 1, sourceName = null, halfActions = null, raise = null, raiseId = null, linkedAs = null, folderId = null, bondExtra = null, transform = null }) {
  const raw = entry
    ? entry.toObject()
    : { name: block.name, type: "npc", img: block.img ?? "icons/svg/mystery-man.svg", system: block.system };
  // **A HORDE CREATURE IS MADE FROM ITS BLOCK, CHANGED** (02 §7's Command the Dead; the
  // Necromancer plan's door 3): Loose Bones struck, its grafts stamped, its Health doubled by
  // Masterwork Abomination - the caller's `transform` over the block's own data.
  const data = typeof transform === "function" ? (transform(raw) ?? raw) : raw;
  delete data._id;
  const folder = folderId ? null : await boundFolder();
  // A horde creature is ONE linked actor however long it stands (`linkedAs`), so its Health and
  // effects follow it between scenes; anything else keeps D-643's rule.
  const linked = typeof linkedAs === "boolean" ? linkedAs : count === 1 && until === null;
  const actor = await Actor.create({
    ...data,
    folder: folderId ?? folder?.id ?? null,
    ownership: ownershipFor(owner),
    prototypeToken: { ...prototypeTokenFor({ name: data.name, img: data.img, size: data.system?.size ?? "medium" }), disposition: 1, actorLink: linked },
    flags: {
      ...(data.flags ?? {}),
      "azeroth-rpg": {
        ...(data.flags?.["azeroth-rpg"] ?? {}),
        [FLAG]: {
          ownerUuid: owner.uuid, ownerName: owner.name, kind,
          // What made it: the feature, or - a creature no feature called, Dark
          // Minion's risen dead (the Legacy branches' door 5) - the talent's name.
          sourceId: feature?.id ?? null, sourceName: feature?.name ?? (typeof sourceName === "string" && sourceName ? sourceName : null),
          entryUuid: entry?.uuid ?? null, entryName: data.name,
          until, uncounted, school, count, since: Date.now(),
          // The Half-Actions each takes a turn of its own, where fewer than 05's two
          // (04's Pocket Factory, door 6: *each takes one Half-Action a turn of its
          // own*); `AzerothCombatant#_turnFacts` reads it.
          ...(Number.isInteger(halfActions) && halfActions >= 0 && halfActions < 2 ? { halfActions } : {}),
          // **A RAISED DEAD NAMES ITS RAISE AND ITS CARRIER** (07 §17; the Death Knight plan):
          // which raise made it, so a recast collapses that raise alone, and the carrier on the
          // knight whose span is its clock (`rules/raise.mjs#RAISE_FLAG`).
          ...(kind === "raised" && typeof raise === "string" && raise ? { raise, raiseId: typeof raiseId === "string" && raiseId ? raiseId : null } : {}),
          // A horde raise's own marks (`effects/necromancer-horde.mjs`): `horde`, `keepsReaction`,
          // `outside`, `grafts`, `places` - plain data only.
          ...(bondExtra && typeof bondExtra === "object" ? bondExtra : {})
        }
      }
    }
  });
  if (feature) {
    const known = (feature.system.known ?? []).map(k => ({ uuid: k.uuid, name: k.name }));
    await feature.update({ "system.known": [...known, { uuid: actor.uuid, name: actor.name }] });
  }
  return actor;
}

/**
 * The GM-side handler of a bind (`CONFIG.queries`): the caller must own the
 * character, the entry must be 14's, and the kind must have room. Throws
 * with the reason, which travels back to the caller as the refusal.
 */
export async function bindQueryHandler({ ownerUuid, featureId = null, entryUuid = null, block = null, kind, until = null, uncounted = false, school = null, count = 1, sourceName = null, halfActions = null } = {}, { user = null } = {}) {
  const owner = await fromUuid(ownerUuid);
  if (!owner || owner.documentName !== "Actor") throw new Error(game.i18n.localize("AZEROTH.Bound.NoOwner"));
  if (user && !owner.testUserPermission(user, "OWNER")) throw new Error(game.i18n.localize("AZEROTH.Bound.NotOwner"));
  const entry = entryUuid ? await fromUuid(entryUuid) : null;
  if (entryUuid && (!entry || entry.documentName !== "Actor" || entry.pack !== "azeroth-rpg.bestiary")) {
    throw new Error(game.i18n.format("AZEROTH.Bound.NoEntry", { name: entryUuid }));
  }
  if (!entry && !block?.system) throw new Error(game.i18n.format("AZEROTH.Bound.NoEntry", { name: block?.name ?? "" }));
  // **A BOSS IS NEVER BOUND, CALLED OR RAISED FOR A CHARACTER** (D-1804; the lead,
  // 2026-11-22: *"boss's like King Mosh can't be shapeshift or summon targets"*): every
  // kind, judged here off the entry's own block, so a payload naming a Boss binds nothing
  // whatever menu it came from.
  if (bossRefusal(entry?.system ?? block?.system ?? {})) {
    throw new Error(game.i18n.format("AZEROTH.Bound.Boss", { name: entry?.name ?? block?.name ?? "" }));
  }
  const feature = featureId ? owner.items.get(featureId) ?? null : null;
  // **BOUND DEMON'S GREATER DEMONS, JUDGED HERE** (02's Greater Demon after the class adjustment
  // pass, D-2222): the Infernal from 11, the Doomguard from 15, the Felguard only with its talent -
  // off the owner's own level and talents on this client, never the asker's word, so a payload
  // naming the Doomguard binds nothing at level 12. The menu greys the same rows (`demonGate`).
  if (kind === "demon" && entry && feature?.name === BOUND_DEMON) {
    const classes = owner.classItems ?? [];
    const classIndex = classes.findIndex(c => c.id === (feature.getFlag?.("azeroth-rpg", "feature")?.classId ?? null));
    const at = classIndex <= 0 ? (owner.system.level ?? 1) : secondaryLevel(owner.system.level ?? 1);
    const gate = demonGate(entry.name, { level: at, talents: talentsOf(owner), via: "bound" });
    if (gate && !gate.available) {
      throw new Error(gate.reason === "Talent"
        ? game.i18n.format("AZEROTH.Bound.Refuse.NeedsTalent", { name: entry.name })
        : game.i18n.format("AZEROTH.Bound.Refuse.NotYet", { name: entry.name, level: gate.level }));
    }
  }
  // **A CONSTRUCT IS ONE OF THE TABLE'S, AT THE TINKER'S TIER** (04's The Bench; the B2
  // review: only the capacity was judged here, so a uuid named any creature): judged on
  // this client off the entry's own name and the owner's tier.
  if (kind === "construct") {
    const fit = eligible("construct", { name: entry?.name ?? block?.name ?? "" }, { tier: owner.system?.tier ?? 1 });
    if (!fit.ok) throw new Error(game.i18n.format(fit.reason === "Tier" ? "AZEROTH.Construct.Refuse.Tier" : "AZEROTH.Construct.Refuse.NotOnTable", { name: entry?.name ?? block?.name ?? "" }));
  }
  // **AN ELEMENTAL IS ONE OF THE FOUR FAMILIES** (D-1796): judged here off the entry's own
  // name, so a payload naming a named leader, a plant or a tar creature binds nothing. The
  // tier stays the menu's, as it was.
  if (kind === "elemental") {
    const name = entry?.name ?? block?.name ?? "";
    const fit = eligible("elemental", { name, weightClass: entry?.system?.weightClass ?? block?.system?.weightClass ?? null });
    if (!fit.ok) throw new Error(game.i18n.format("AZEROTH.Bound.NotElementalFamily", { name }));
  }
  const room = capacity(kind, { level: owner.system.level ?? 1, talents: talentsOf(owner) });
  // **ONE OF EACH DEMON, NEVER A COUNT** (D-2240; the lead: *"The limitation should be how many
  // separate demons are active on the scene at one time, not bound in total."*): a demon is refused
  // only where one of its kind is held already; the capacity is how many STAND, judged by the summon
  // door (`sendAwayOverRoom`).
  if (kind === "demon" && !uncounted) {
    const twin = heldDemonRefusal({ entryUuid: entry?.uuid ?? null, entryName: entry?.name ?? block?.name ?? null }, heldDemonRows(owner));
    if (twin) throw new Error(game.i18n.format("AZEROTH.Bound.SameDemon", { owner: owner.name, name: twin.held.name }));
  } else if (!uncounted && boundCount(owner, kind) >= room) {
    throw new Error(game.i18n.format("AZEROTH.Bound.Full", { owner: owner.name, count: room, kind: game.i18n.localize(AZEROTH.boundKinds[kind] ?? kind), names: heldNames(owner, kind).join(", ") }));
  }
  // **A RAISE'S OWN COUNT, JUDGED HERE** (04's Dark Minion: *You may control one per
  // rank*; the B2 review): the cap is read off the OWNER's talents on this client -
  // never the asker's word - with the raises already in flight counted, so two
  // creatures dropping at once cannot both rise past it.
  const raise = kind === "summon" && sourceName ? (raiseRowsFor(talentsOf(owner)).find(r => r.name === sourceName) ?? null) : null;
  const flightKey = raise ? `${owner.uuid}|${sourceName}` : null;
  if (raise) {
    const held = boundOf(owner, "summon").filter(a => bondOf(a)?.sourceName === sourceName).length + (RAISES_IN_FLIGHT.get(flightKey) ?? 0);
    const refused = raiseRefusal({ held, count: raise.count });
    if (refused) throw new Error(game.i18n.format(refused, { name: entry?.name ?? block?.name ?? "", talent: raise.name, n: raise.count }));
    RAISES_IN_FLIGHT.set(flightKey, (RAISES_IN_FLIGHT.get(flightKey) ?? 0) + 1);
  }
  try {
    const actor = await createBoundActor({ owner, feature, entry, block, kind, until, uncounted, school, count, sourceName, halfActions });
    return { uuid: actor.uuid };
  } finally {
    if (flightKey) {
      const left = (RAISES_IN_FLIGHT.get(flightKey) ?? 1) - 1;
      if (left > 0) RAISES_IN_FLIGHT.set(flightKey, left);
      else RAISES_IN_FLIGHT.delete(flightKey);
    }
  }
}

/** The raises this client is making now, by owner and talent, counted against the cap (the B2 review). */
const RAISES_IN_FLIGHT = new Map();

/** The GM-side handler of a release that deletes: a called creature and its tokens. */
export async function unbindQueryHandler({ uuid } = {}, { user = null } = {}) {
  const bound = await fromUuid(uuid);
  if (!bound || bound.documentName !== "Actor") return { deleted: false };
  const owner = bondOf(bound)?.ownerUuid ? await fromUuid(bondOf(bound).ownerUuid) : null;
  if (user && !(bound.testUserPermission(user, "OWNER") || owner?.testUserPermission(user, "OWNER"))) {
    throw new Error(game.i18n.localize("AZEROTH.Bound.NotOwner"));
  }
  for (const scene of game.scenes) {
    const ids = scene.tokens.filter(t => t.actorId === bound.id).map(t => t.id);
    if (ids.length) await scene.deleteEmbeddedDocuments("Token", ids);
  }
  await bound.delete();
  return { deleted: true };
}

/** Run a query on the GM's client, or the handler here where this client is a GM. */
async function askGM(name, handler, payload) {
  if (game.user.isGM) return handler(payload, { user: game.user });
  const gm = game.users.activeGM;
  if (!gm) throw new Error(game.i18n.localize("AZEROTH.Bound.NoGM"));
  return gm.query(name, payload, { timeout: 15000 });
}

/** Whether a creature has a token on any scene (the world's, never the canvas). */
function standsAnywhere(actor) {
  const world = worldActorOf(actor);
  return Boolean(world) && (game.scenes ?? []).some(scene => scene.tokens.some(t => t.actorId === world.id));
}

/**
 * **A HELD CREATURE'S TOKENS, TAKEN OFF** (O-789): every token of the world actor on every scene
 * but those kept, each scene through its own `deleteEmbeddedDocuments`, so a scene nobody is
 * viewing loses its token too. Its combatants go first, in every fight that holds one of them:
 * core runs `_onExit` for a deleted combatant, and with it `AzerothCombat#_leaveFight`, so the
 * creature leaves a fight exactly as any combatant does. The world actor and its bond stay.
 * Run on a client that may delete tokens: the GM's (`TOKEN_DELETE` is an Assistant's).
 *
 * @param {Actor} actor
 * @param {{keep?: string[]}} [o]  token ids to leave standing
 * @returns {Promise<number>} how many tokens came off
 */
export async function takeTokensOff(actor, { keep = [], deleteOptions = {} } = {}) {
  const world = worldActorOf(actor);
  if (!world) return 0;
  const tokens = [];
  for (const scene of game.scenes ?? []) for (const t of scene.tokens) tokens.push({ sceneId: scene.id, id: t.id, actorId: t.actorId });
  let removed = 0;
  for (const { sceneId, ids } of strayTokens(tokens, { actorId: world.id, keep })) {
    const scene = game.scenes.get(sceneId);
    if (!scene) continue;
    const gone = new Set(ids);
    for (const fight of game.combats ?? []) {
      const out = fight.combatants.filter(c => gone.has(c.tokenId) && (!c.sceneId || c.sceneId === sceneId)).map(c => c.id);
      if (out.length) await fight.deleteEmbeddedDocuments("Combatant", out);
    }
    const left = ids.filter(id => scene.tokens.has(id));
    // A caller's own options ride the delete (a Dragonling's collapse names its picture, Phase 13).
    if (left.length) await scene.deleteEmbeddedDocuments("Token", left, { ...deleteOptions });
    removed += left.length;
  }
  return removed;
}

/**
 * The GM-side handler of a dismissal (`DISMISS_QUERY`; O-789): judged again here off the creature
 * as it stands - a held demon of a character the caller owns, standing somewhere - then its tokens
 * taken off. The Half-Action was spent on the asking client.
 */
export async function dismissQueryHandler({ uuid } = {}, { user = null } = {}) {
  const bound = worldActorOf(await fromUuid(uuid));
  if (!bound || bound.documentName !== "Actor") throw new Error(game.i18n.localize("AZEROTH.Bound.Dismiss.Gone"));
  const bond = bondOf(bound);
  const owner = bond?.ownerUuid ? await fromUuid(bond.ownerUuid) : null;
  if (user && !(bound.testUserPermission(user, "OWNER") || owner?.testUserPermission(user, "OWNER"))) {
    throw new Error(game.i18n.localize("AZEROTH.Bound.NotOwner"));
  }
  if (!resummons(bond)) throw new Error(game.i18n.format("AZEROTH.Bound.Dismiss.NotHeld", { name: bound.name, owner: bond?.ownerName ?? "" }));
  return { removed: await takeTokensOff(bound) };
}

/**
 * **DISMISS A HELD DEMON** (02's Bound Demon: *dismissing it is a Half-Action*; O-789). The one
 * dismissal door, pressed from the demon's banner. Everything is judged before the Half-Action
 * (`rules/bound.mjs#dismissRefusal`, D-768's order): a held demon, standing on some scene, a GM
 * online where this client is a player, and the owner's turn having a Half-Action - asked through
 * `workflows.turnBudgetRefusal` and paid through `workflows.spendTurnBudget`, which free a GM out of
 * the turn as every Use does. Then its tokens come off every scene and out of every fight, through
 * the GM's client for a player. The world actor and the bond stay, so the next **Bound Demon**
 * summons the same demon again (D-2196).
 *
 * @param {Actor} creature  the demon, or a token's actor of it
 * @returns {Promise<{removed: number}|null>}
 */
export async function dismissBound(creature) {
  const bound = worldActorOf(creature);
  const bond = bondOf(bound);
  const owner = bond?.ownerUuid ? await fromUuid(bond.ownerUuid) : null;
  const words = { name: bound?.name ?? "", owner: owner?.name ?? bond?.ownerName ?? "" };
  const workflows = game.system.azeroth.workflows;
  const refused = dismissRefusal({
    bond: owner ? bond : null,
    standing: standsAnywhere(bound),
    gmAbsent: gmAbsentFor({ owned: [false], isGM: game.user.isGM, gmActive: Boolean(game.users.activeGM) }),
    budget: owner ? workflows.turnBudgetRefusal(owner, "half") : null
  });
  if (refused) {
    if (refused.reason === "Budget") ui.notifications?.warn(game.i18n.format(refused.budget.reason, refused.budget.params ?? {}));
    else ui.notifications?.warn(game.i18n.format({ NotHeld: "AZEROTH.Bound.Dismiss.NotHeld", NotStanding: "AZEROTH.Bound.Dismiss.NotStanding", NoGM: "AZEROTH.Bound.Dismiss.NoGM" }[refused.reason], words));
    return null;
  }
  // The turn the Half-Action is paid in, read before the spend (O-789's refund).
  const { paidStampFor, giveBackTurn } = await import("../effects/turn-refund.mjs");
  const paid = paidStampFor(owner, "half");
  if (!(await workflows.spendTurnBudget(owner, "half"))) return null;
  let result = null;
  let failure = null;
  try {
    result = await askGM(DISMISS_QUERY, dismissQueryHandler, { uuid: bound.uuid });
  } catch (err) {
    failure = err?.message ?? String(err);
  }
  // **A FAILED WRITE GIVES THE HALF-ACTION BACK** (O-789; the lead: *"it should, doesn't need to
  // post a card"*): the query threw, no GM answered, or no token came off. The world is read again
  // first, since a query can time out after the GM wrote: a demon standing nowhere now was
  // dismissed, and nothing goes back.
  if (failure !== null || !((Number(result?.removed) || 0) > 0)) {
    const landed = !standsAnywhere(bound);
    if (landed) {
      ui.notifications?.info(game.i18n.format("AZEROTH.Bound.Dismiss.Done", words));
      return result ?? { removed: 0 };
    }
    const back = await giveBackTurn(owner, { action: "half", paid, landed });
    const reason = failure ?? game.i18n.localize("AZEROTH.Bound.Dismiss.NothingRemoved");
    ui.notifications?.warn(game.i18n.format(back.given ? "AZEROTH.Bound.Dismiss.FailedRefunded" : "AZEROTH.Bound.Dismiss.Failed", { ...words, reason }));
    return null;
  }
  ui.notifications?.info(game.i18n.format("AZEROTH.Bound.Dismiss.Done", words));
  return result;
}

/**
 * Bind a creature to a character: the actor made through the GM where it
 * must be, the owner's talents laid on it, the refusal shown where there is
 * one. Resolves to the bound actor, or null.
 */
export async function bind({ owner, feature = null, entry = null, block = null, kind, until = null, uncounted = false, school = null, count = 1, sourceName = null, halfActions = null }) {
  const payload = {
    ownerUuid: owner.uuid, featureId: feature?.id ?? null, entryUuid: entry?.uuid ?? null, block,
    kind, until, uncounted, school, count, sourceName, halfActions
  };
  let uuid;
  try {
    ({ uuid } = await askGM(BIND_QUERY, bindQueryHandler, payload));
  } catch (err) {
    ui.notifications?.warn(err.message);
    return null;
  }
  const actor = await fromUuid(uuid);
  await syncBoundFor(owner);
  // A bond made or released moves the owner's own passives that wait on one (04's Demonic Knowledge's
  // *While you control a Bound Demon*; the class talent audit, D-1891). A totem's own line below
  // syncs for it; a failure is a warning, the bond already made (CLAUDE.md §16).
  if (kind !== "totem") await owner.syncTalentEffects?.()?.catch?.(err => console.warn("azeroth-rpg | talent effects", err));
  // A totem standing moves the owner's own passives (04's Earthen Shield, D-774).
  if (kind === "totem") await owner.syncTalentEffects?.()?.catch?.(err => console.error("azeroth-rpg | talent effects", err));
  ui.notifications?.info(game.i18n.format("AZEROTH.Bound.Bound", { owner: owner.name, name: actor?.name ?? "" }));
  return actor;
}

/**
 * The owner's feature that binds a kind - Companion for a companion, Bound
 * Demon for a demon, Elemental Bond, Totem - or null.
 */
export function featureForKind(owner, kind) {
  return (owner?.items ?? []).find(i => i.type === "feature" && bindingFor({ name: i.name, choice: i.system?.choice ?? null })?.kind === kind) ?? null;
}

/**
 * Bind a creature that already stands in the world (D-649): a Boar dragged
 * in from 14, a companion picked before the door existed. The bond flag is
 * written onto it, the character's owners take ownership, the token goes
 * friendly and linked, the actor moves to the Bound folder, the owner's
 * feature learns it, and the owner's talents lay their effects. Held until
 * released. Refused at capacity, and where this client cannot write the
 * creature.
 */
export async function adopt({ owner, actor, kind, feature = null, until = null, uncounted = false, school = null }) {
  actor = worldActorOf(actor);
  // A thrall is bound by its own door, on the token (`writeThrallBond`), never adopted:
  // adopt links and turns every token of the world actor for good.
  if (!owner || owner.type !== "character" || !actor || actor.type !== "npc" || !AZEROTH.boundKinds[kind] || kind === "thrall") return null;
  if (!actor.isOwner) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Bound.NotOwner"));
    return null;
  }
  // **A BOSS IS NEVER ADOPTED** (D-1804): the banner's Bind to, a menu's world creature and
  // Command Demon all come through here. Its own weight class (a GM's homebrew Boss is
  // one) or the 14 entry it was made from.
  if (bossRefusal({ weightClass: actor.system?.weightClass ?? null, sourceWeightClass: sourceWeightClassOf(actor) })) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Bound.Boss", { name: actor.name }));
    return null;
  }
  // **AN ELEMENTAL IS ONE OF THE FOUR FAMILIES** (D-1796): a creature standing in the world
  // is judged by its name or the 14 entry it was made from, so the banner's Bind to cannot
  // bond what Elemental Bond's menu refuses. No tier gate here, as for every other kind.
  if (kind === "elemental") {
    const made = actor._stats?.compendiumSource ?? null;
    const sourceName = typeof made === "string" && made.startsWith("Compendium.azeroth-rpg.bestiary.") ? (fromUuidSync(made, { strict: false })?.name ?? null) : null;
    if (!eligible("elemental", { name: actor.name, sourceName, weightClass: actor.system?.weightClass ?? null }).ok) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.Bound.NotElementalFamily", { name: actor.name }));
      return null;
    }
  }
  const room = capacity(kind, { level: owner.system.level ?? 1, talents: talentsOf(owner) });
  // **A CREATURE THAT COUNTS AGAINST NOTHING** (04's Command Demon: *does not
  // count against the number of Bound Demons you may hold*; D-775) is bound at any
  // count, as Ritual of Summoning's three are (D-643).
  // **ONE OF EACH DEMON** (D-2240): a held demon is refused a twin, never a count.
  const adoptedFrom = actor._stats?.compendiumSource ?? null;
  const twin = kind === "demon" && !uncounted ? heldDemonRefusal({
    uuid: actor.uuid, entryName: actor.name,
    entryUuid: typeof adoptedFrom === "string" && adoptedFrom.startsWith("Compendium.azeroth-rpg.bestiary.") ? adoptedFrom : null
  }, heldDemonRows(owner)) : null;
  if (twin) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Bound.SameDemon", { owner: owner.name, name: twin.held.name }));
    return null;
  }
  if (kind !== "demon" && !uncounted && boundCount(owner, kind) >= room) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Bound.Full", { owner: owner.name, count: room, kind: game.i18n.localize(AZEROTH.boundKinds[kind]), names: heldNames(owner, kind).join(", ") }));
    return null;
  }
  const folder = await boundFolder();
  const source = actor._stats?.compendiumSource ?? null;
  const commandReturn = kind === "demon" && until === "longRest" && uncounted === true ? {
    version: 1, ownership: structuredClone(actor.ownership ?? {}), granted: ownershipFor(owner),
    disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY, prototype: actor.prototypeToken.disposition,
    // UUIDs are values: Foundry expands dots in object keys during updates.
    tokens: [...game.scenes].flatMap(scene => scene.tokens.filter(t => t.actorId === actor.id)
      .map(t => ({ uuid: t.uuid, disposition: t.disposition })))
  } : null;
  await actor.update({
    folder: folder?.id ?? actor.folder?.id ?? null,
    ownership: { ...(actor.ownership ?? {}), ...ownershipFor(owner) },
    "prototypeToken.disposition": CONST.TOKEN_DISPOSITIONS.FRIENDLY,
    "prototypeToken.actorLink": true,
    [`flags.azeroth-rpg.${FLAG}`]: {
      ownerUuid: owner.uuid, ownerName: owner.name, kind,
      sourceId: feature?.id ?? null, sourceName: feature?.name ?? null,
      entryUuid: typeof source === "string" && source.startsWith("Compendium.azeroth-rpg.bestiary.") ? source : null, entryName: actor.name,
      // *Bound to you until your next Long Rest* (04's Command Demon, D-775):
      // `releaseAtLongRest` reads it.
      until: until === "longRest" ? "longRest" : null, uncounted: uncounted === true,
      // Demonic Aegis's school, chosen at the pick (04 at rank 2; D-775).
      school: typeof school === "string" && school ? school : null, count: 1, since: Date.now(),
      ...(commandReturn ? { commandReturn } : {})
    }
  });
  if (feature && !(feature.system.known ?? []).some(k => k.uuid === actor.uuid)) {
    const known = (feature.system.known ?? []).map(k => ({ uuid: k.uuid, name: k.name }));
    await feature.update({ "system.known": [...known, { uuid: actor.uuid, name: actor.name }] });
  }
  // Its tokens already on the table follow the world actor from here: linked, and friendly.
  for (const scene of game.scenes) {
    const updates = scene.tokens.filter(t => t.actorId === actor.id && (!t.actorLink || t.disposition !== CONST.TOKEN_DISPOSITIONS.FRIENDLY))
      .map(t => ({ _id: t.id, actorLink: true, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY }));
    if (updates.length) await scene.updateEmbeddedDocuments("Token", updates);
  }
  await syncBoundFor(owner);
  // A bond made or released moves the owner's own passives that wait on one (04's Demonic Knowledge's
  // *While you control a Bound Demon*; the class talent audit, D-1891). A totem's own line below
  // syncs for it; a failure is a warning, the bond already made (CLAUDE.md §16).
  if (kind !== "totem") await owner.syncTalentEffects?.()?.catch?.(err => console.warn("azeroth-rpg | talent effects", err));
  if (kind === "totem") await owner.syncTalentEffects?.()?.catch?.(err => console.error("azeroth-rpg | talent effects", err));
  ui.notifications?.info(game.i18n.format("AZEROTH.Bound.Bound", { owner: owner.name, name: actor.name }));
  return actor;
}

/** The query Command Demon's bind of a creature this client does not own goes through (D-775). */
export const ADOPT_QUERY = "azeroth-rpg.adopt";

/**
 * The GM-side handler of Command Demon's bind (04: *On success that Demon is Bound
 * to you until your next Long Rest and does not count against the number of Bound
 * Demons you may hold*; D-775). The asker must own the warlock, and the creature is
 * judged again here: an NPC, a demon, held by nobody. Throws with the reason.
 *
 * @returns {Promise<{uuid: string}>}
 */
export async function adoptQueryHandler({ ownerUuid = null, actorUuid = null, featureId = null, placement = null } = {}, { user = null } = {}) {
  if (!game.user.isGM || !user) throw new Error(game.i18n.localize("AZEROTH.Bound.NotOwner"));
  const owner = ownerUuid ? await fromUuid(ownerUuid) : null;
  if (owner?.documentName !== "Actor" || owner.type !== "character") throw new Error(game.i18n.localize("AZEROTH.Bound.NoOwner"));
  if (!owner.testUserPermission(user, "OWNER")) throw new Error(game.i18n.localize("AZEROTH.Bound.NotOwner"));
  const target = worldActorOf(actorUuid ? await fromUuid(actorUuid) : null);
  if (!owner.testUserPermission(user, "OWNER")) throw new Error(game.i18n.localize("AZEROTH.Bound.NotOwner"));
  if (target?.documentName !== "Actor" || target.type !== "npc") throw new Error(game.i18n.localize("AZEROTH.Card.TargetGone"));
  if (commandingDemons.has(target.uuid)) throw new Error(game.i18n.localize("AZEROTH.CommandDemon.Pending"));
  if (releasingCommands.has(target.uuid)) throw new Error(game.i18n.localize("AZEROTH.CommandDemon.ReleasePending"));
  commandingDemons.add(target.uuid);
  try {
    if (target.system?.creatureType !== "demon") throw new Error(game.i18n.format("AZEROTH.CommandDemon.NotDemon", { target: target.name }));
    if (bondOf(target)) throw new Error(game.i18n.format("AZEROTH.CommandDemon.Bound", { target: target.name }));
    // A Boss demon is never bound (D-1804): judged here too, in words, not left to `adopt`.
    if (bossRefusal({ weightClass: target.system?.weightClass ?? null, sourceWeightClass: sourceWeightClassOf(target) })) {
      throw new Error(game.i18n.format("AZEROTH.CommandDemon.Boss", { target: target.name }));
    }
    const feature = featureId ? owner.items.get(featureId) ?? null : null;
    // Read the granting talent now: a feature can outlive a refund while its
    // asynchronous class-feature sync is pending. The class's Bound Demon is
    // not authority to grant this temporary, uncounted command.
    const talentId = feature?.getFlag("azeroth-rpg", "feature")?.talentId;
    const talent = talentId ? owner.items.get(talentId) : null;
    if (feature?.type !== "feature" || feature.system?.identifier !== "command-demon"
      || talent?.type !== "talent" || talent.system?.identifier !== "command-demon"
      || talent.system?.className !== "Warlock" || !(talent.system?.taken > 0)) {
      throw new Error(game.i18n.localize("AZEROTH.CommandDemon.NoTalent"));
    }
    const rangeRefusal = commandDemonRangeRefusal(owner, target, placement);
    if (rangeRefusal) throw new Error(game.i18n.localize(rangeRefusal));
    const sightRefusal = await verifyCommandDemonSight(owner, target, placement, user);
    if (sightRefusal) throw new Error(game.i18n.localize(sightRefusal));
    if (!owner.testUserPermission(user, "OWNER")) throw new Error(game.i18n.localize("AZEROTH.Bound.NotOwner"));
    if (owner.items.get(featureId) !== feature || owner.items.get(talentId) !== talent || !(talent.system.taken > 0)
      || feature.system.identifier !== "command-demon" || talent.system.identifier !== "command-demon"
      || talent.system.className !== "Warlock" || feature.getFlag("azeroth-rpg", "feature")?.talentId !== talentId) {
      throw new Error(game.i18n.localize("AZEROTH.CommandDemon.NoTalent"));
    }
    if (target.system.creatureType !== "demon" || bondOf(target)) throw new Error(game.i18n.format("AZEROTH.CommandDemon.Refused", { target: target.name }));
    const moved = commandDemonRangeRefusal(owner, target, placement);
    if (moved) throw new Error(game.i18n.localize(moved));
    const made = await adopt({ owner, actor: target, kind: "demon", feature, until: "longRest", uncounted: true });
    if (!made) throw new Error(game.i18n.format("AZEROTH.CommandDemon.Refused", { target: target.name }));
    return { uuid: made.uuid };
  } finally {
    commandingDemons.delete(target.uuid);
  }
}

/**
 * **COMMAND DEMON'S BIND** (04, D-775): D-649's adopt, held until the warlock's next
 * Long Rest and counted against nothing - here where this client may write the
 * demon, through the active GM's client otherwise (`ADOPT_QUERY`), never
 * `game.socket`. The refusal is said in words.
 *
 * @param {{owner: Actor, actor: Actor, feature?: Item|null}} o
 * @returns {Promise<Actor|null>}
 */
export async function commandDemon({ owner, actor, feature = null, placement = null }) {
  const target = worldActorOf(actor);
  if (!owner || !target) return null;
  try {
    const { uuid } = await askGM(ADOPT_QUERY, adoptQueryHandler, { ownerUuid: owner.uuid, actorUuid: target.uuid, featureId: feature?.id ?? null, placement });
    return uuid ? await fromUuid(uuid) : null;
  } catch (err) {
    ui.notifications?.warn(err.message);
    return null;
  }
}

/**
 * **WHAT A LONG REST RELEASES** (04's Command Demon: *Bound to you until your next
 * Long Rest*; D-775): every bond the owner holds *until* one, through the one
 * release door - the creature unbound and left standing.
 *
 * @param {Actor} owner
 */
export async function releaseAtLongRest(owner) {
  for (const bound of boundOf(owner)) {
    // **THE HORDE COLLAPSES AT THE LONG REST** (07 §17's table: *Until your next Long Rest*; The
    // Dead Rise's hour cannot outlast it): through each creature's carrier, not by choice.
    if (bondOf(bound)?.kind === "raised" && bondOf(bound)?.horde === true) {
      const { collapseHordeMember } = await import("../effects/necromancer-horde.mjs");
      await collapseHordeMember(owner, bound, { byChoice: false, reason: "longRest" });
      continue;
    }
    if (bondOf(bound)?.until === "longRest") await release(owner, bound.uuid);
  }
}

/**
 * **A NECROMANCER'S OWN ACTORS FOLDER** (the lead: *"The horde should go into their own folder on
 * actors and be bound to the caster"*): one folder a caster, named for them, inside the Bound
 * folder, found by the caster's uuid on its flag so a renamed character keeps its folder. Made
 * once: two raises at one moment share the one creation.
 *
 * @param {Actor} owner
 * @returns {Promise<Folder|null>}
 */
export async function hordeFolder(owner) {
  if (!owner) return null;
  const held = game.folders.find(f => f.type === "Actor" && f.getFlag?.("azeroth-rpg", "hordeOf") === owner.uuid);
  if (held) return held;
  if (HORDE_FOLDERS.has(owner.uuid)) return HORDE_FOLDERS.get(owner.uuid);
  const made = (async () => {
    const parent = await boundFolder();
    return Folder.create({
      name: game.i18n.format("AZEROTH.Horde.Folder", { name: owner.name }), type: "Actor",
      folder: parent?.id ?? null, flags: { "azeroth-rpg": { hordeOf: owner.uuid } }
    });
  })();
  HORDE_FOLDERS.set(owner.uuid, made);
  try {
    return await made;
  } finally {
    HORDE_FOLDERS.delete(owner.uuid);
  }
}

/** The horde folders being made on this client, by caster (one creation each). */
const HORDE_FOLDERS = new Map();

/** A temporary command's permission grant ends on the GM, even when the
 * player's Long Rest initiated it. Keep the bond until the final actor write
 * so a failed token/folder/effect cleanup can be retried without guessing. */
export async function releaseCommandQueryHandler({ ownerUuid, actorUuid } = {}, { user } = {}) {
  if (!game.user?.isGM) throw new Error(game.i18n.localize("AZEROTH.Bound.NoGM"));
  const owner = ownerUuid ? await fromUuid(ownerUuid) : null;
  const actor = worldActorOf(actorUuid ? await fromUuid(actorUuid) : null);
  if (owner?.documentName !== "Actor" || actor?.documentName !== "Actor" || !user
    || !owner.testUserPermission(user, "OWNER")) throw new Error(game.i18n.localize("AZEROTH.Bound.NotOwner"));
  // The bond may not exist yet, or may have been written before adoption's
  // feature/effect/token writes finish. Neither state permits release to race it.
  if (commandingDemons.has(actor.uuid)) throw new Error(game.i18n.localize("AZEROTH.CommandDemon.Pending"));
  const bond = bondOf(actor);
  if (!bond) return { released: true };
  if (bond.ownerUuid !== owner.uuid || bond.kind !== "demon" || bond.until !== "longRest" || bond.uncounted !== true)
    throw new Error(game.i18n.localize("AZEROTH.Bound.NotOwner"));
  if (releasingCommands.has(actor.uuid)) throw new Error(game.i18n.localize("AZEROTH.CommandDemon.ReleasePending"));
  releasingCommands.add(actor.uuid);
  const expected = JSON.stringify(bond);
  const valid = () => {
    if (!owner.testUserPermission(user, "OWNER") || JSON.stringify(bondOf(actor)) !== expected)
      throw new Error(game.i18n.localize("AZEROTH.CommandDemon.ReleaseChanged"));
  };
  const current = () => ({ ownership: actor.ownership, prototype: actor.prototypeToken.disposition,
    tokens: [...game.scenes].flatMap(scene => scene.tokens.filter(t => t.actorId === actor.id)
      .map(t => ({ uuid: t.uuid, disposition: t.disposition }))) });
  try {
    const plan = bond.commandReturn ? commandDemonReturn(bond.commandReturn, current()) : null;
    if (bond.commandReturn && !plan) throw new Error(game.i18n.localize("AZEROTH.CommandDemon.ReturnReview"));
    for (const feature of owner.items.filter(i => i.type === "feature" && (i.system.known ?? []).some(k => k.uuid === actor.uuid))) {
      valid();
      await feature.update({ "system.known": feature.system.known.filter(k => k.uuid !== actor.uuid).map(k => ({ uuid: k.uuid, name: k.name })) });
    }
    const effects = actor.effects.filter(e => e.getFlag("azeroth-rpg", FLAG)).map(e => e.id);
    valid(); if (effects.length) await actor.deleteEmbeddedDocuments("ActiveEffect", effects);
    for (const row of plan?.tokens ?? []) {
      valid();
      const token = await fromUuid(row.uuid);
      if (token?.actorId === actor.id && token.disposition === bond.commandReturn.disposition)
        await token.update({ disposition: row.disposition });
    }
    const folder = await boundFolder();
    valid();
    if (folder?.id && actor.folder?.id === folder.id) {
      const unbound = await unboundFolder();
      valid(); if (unbound?.id) await actor.update({ folder: unbound.id });
    }
    valid();
    const finalPlan = bond.commandReturn ? commandDemonReturn(bond.commandReturn, current()) : null;
    if (bond.commandReturn && !finalPlan) throw new Error(game.i18n.localize("AZEROTH.CommandDemon.ReturnReview"));
    if (finalPlan?.tokens.length) throw new Error(game.i18n.localize("AZEROTH.CommandDemon.ReleaseChanged"));
    await actor.update({ ...(finalPlan?.actor ?? {}), "flags.azeroth-rpg.-=bond": null });
    if (bondOf(actor)) throw new Error(game.i18n.localize("AZEROTH.CommandDemon.ReleaseUnconfirmed"));
    if (!bond.commandReturn) ui.notifications?.warn(game.i18n.localize("AZEROTH.CommandDemon.LegacyPermissions"));
    ui.notifications?.info(game.i18n.format("AZEROTH.Bound.Released", { owner: owner.name, name: actor.name }));
    return { released: true };
  } finally { releasingCommands.delete(actor.uuid); }
}

/**
 * Release a bond: the owner's effects and the flag come off a held creature,
 * which stays in the folder; a creature called for the encounter goes, with
 * its tokens. The feature's `known` forgets it either way.
 */
export async function release(owner, uuid, { byChoice = true } = {}) {
  // **A THRALL IS RELEASED ON ITS OWN TOKEN** (the lead's ruling of 2026-10-22): its bond
  // is the token's actor's, never the world actor's, and its side and Charmed go with it.
  let named = null;
  try {
    named = uuid ? await fromUuid(uuid) : null;
  } catch {
    named = null;
  }
  if (named?.documentName === "Actor" && isThrallBond(named.getFlag?.("azeroth-rpg", FLAG) ?? null)) return releaseThrallBond(named);
  const commanded = worldActorOf(named), commandBond = bondOf(commanded);
  if (commandBond?.kind === "demon" && commandBond.until === "longRest" && commandBond.uncounted === true) {
    const result = await askGM(RELEASE_COMMAND_QUERY, releaseCommandQueryHandler, { ownerUuid: owner.uuid, actorUuid: commanded.uuid });
    return result?.released ? commanded : null;
  }
  for (const feature of owner.items.filter(i => i.type === "feature" && (i.system.known ?? []).some(k => k.uuid === uuid))) {
    await feature.update({ "system.known": feature.system.known.filter(k => k.uuid !== uuid).map(k => ({ uuid: k.uuid, name: k.name })) });
  }
  // A token's uuid resolves to its synthetic actor; the bond is the world's (D-650).
  const bound = worldActorOf(await fromUuid(uuid));
  if (!bound) return null;
  const bond = bondOf(bound);
  // **A HORDE CREATURE RELEASED BY HAND COLLAPSES THROUGH ITS CARRIER** (02 §7: *You may dismiss
  // any of your raised dead at any time*), so the collapse plays. **Whether it is by the
  // Necromancer's choice is the caller's** (the lead's Q4 of the 4b review, *"I agree"*): the
  // player's dismissal is; the GM's Release on the creature's banner is not (`byChoice: false`).
  if (bond?.kind === "raised" && bond.horde === true) {
    const { collapseHordeMember } = await import("../effects/necromancer-horde.mjs");
    await collapseHordeMember(owner, bound, { byChoice: byChoice === true, reason: byChoice === true ? "dismiss" : "release" });
    return null;
  }
  // A raised dead COLLAPSES (07 §17): released by its clock, a recast or a Long Rest, it goes
  // with its tokens exactly as a creature called for the encounter does; and a totem on its minute
  // (02 §7, D-2226) goes the same way (`releaseDeletes`).
  if (releaseDeletes(bond)) {
    try {
      await askGM(UNBIND_QUERY, unbindQueryHandler, { uuid: bound.uuid });
    } catch (err) {
      ui.notifications?.warn(err.message);
    }
    return null;
  }
  const effects = bound.effects.filter(e => e.getFlag("azeroth-rpg", FLAG)).map(e => e.id);
  if (effects.length && bound.isOwner) await bound.deleteEmbeddedDocuments("ActiveEffect", effects);
  if (bound.isOwner) await bound.unsetFlag("azeroth-rpg", FLAG);
  // Out of Bound and into Unbound: the folder is what says which creatures are
  // still held, and a released one that stays in it says the opposite. Only
  // where it is IN the Bound folder, so a creature adopted from the world
  // (D-649) goes back to wherever it came from rather than being swept up.
  if (bound.isOwner) {
    const from = await boundFolder();
    if (from?.id && bound.folder?.id === from.id) {
      const to = await unboundFolder();
      if (to?.id) await bound.update({ folder: to.id });
    }
  }
  // A totem gone moves the owner's own passives (04's Earthen Shield, D-774).
  if (bond?.kind === "totem") await owner.syncTalentEffects?.()?.catch?.(err => console.error("azeroth-rpg | talent effects", err));
  ui.notifications?.info(game.i18n.format("AZEROTH.Bound.Released", { owner: owner.name, name: bound.name }));
  return bound;
}

/**
 * **A BOUND TOTEM DELETED** (04's Earthen Shield: *While a totem of yours
 * stands*; D-774): a totem destroyed, or one the fight's end took (`_leaveFight`
 * deletes what was called for the encounter, D-643), moves its owner's passives.
 * Run on the active GM's client alone, which may write every owner, so two
 * clients never sync one character at once.
 */
export function registerBoundHooks() {
  // **A RAISE'S CLOCK** (07 §17: *The dead it raises collapse when its duration ends*): the
  // carrier on the knight ending - its span out, a recast, a Long Rest, a hand - collapses
  // the dead it carries, and the last of them gone takes the carrier with it. The active GM
  // alone, which may delete every token (`effects/death-knight-necromancy.mjs`).
  Hooks.on("deleteActiveEffect", (effect, options = {}) => {
    if (!game.users?.activeGM?.isSelf) return;
    const raised = effect?.flags?.["azeroth-rpg"]?.raised ?? null;
    if (!raised?.raiseId) return;
    // **A HORDE CREATURE'S CARRIER SAYS HOW IT WENT** (02 §7's Command the Dead): a dismissal, a
    // collapse chosen at the places, a Dark Ritual - by the Necromancer's choice - or its span, a
    // Long Rest, its death. The deleting client's operation carries it (`HORDE_COLLAPSE_OPTION`).
    if (raised.horde === true) {
      const how = options?.azerothHordeCollapse ?? {};
      import("../effects/death-knight-necromancy.mjs")
        .then(m => m.collapseRaise(raised.raiseId, { byChoice: how.byChoice === true, reason: typeof how.reason === "string" ? how.reason : "span", by: how.by ?? null, ownerUuid: effect?.parent?.uuid ?? null }))
        .catch(err => console.warn("azeroth-rpg | a horde creature's collapse", err));
      return;
    }
    import("../effects/death-knight-necromancy.mjs")
      .then(m => m.collapseRaise(raised.raiseId))
      .catch(err => console.warn("azeroth-rpg | a raise's collapse", err));
  });
  // **A SCENE DELETED STRANDS NO RAISE** (the F3 review): core deletes the scene's tokens and
  // leaves the raised world actor and its carrier; a raise with no dead left on any scene
  // collapses (`effects/death-knight-necromancy.mjs#collapseStranded`).
  Hooks.on("deleteScene", scene => {
    if (!game.users?.activeGM?.isSelf) return;
    import("../effects/death-knight-necromancy.mjs")
      .then(m => m.collapseStranded(scene))
      .catch(err => console.warn("azeroth-rpg | a raise's scene", err));
  });
  Hooks.on("deleteActor", actor => {
    if (!game.users?.activeGM?.isSelf) return;
    const raisedBond = actor?.getFlag?.("azeroth-rpg", FLAG) ?? null;
    if (raisedBond?.kind === "raised" && raisedBond.raiseId) {
      import("../effects/death-knight-necromancy.mjs")
        .then(m => m.dropEmptyCarrier(raisedBond))
        .catch(err => console.warn("azeroth-rpg | a raise's carrier", err));
    }
  });
  Hooks.on("deleteActor", actor => {
    if (!game.users?.activeGM?.isSelf) return;
    const bond = actor?.getFlag?.("azeroth-rpg", FLAG) ?? null;
    if (bond?.kind !== "totem" || !bond.ownerUuid) return;
    let owner = null;
    try {
      owner = fromUuidSync(bond.ownerUuid);
    } catch {
      owner = null;
    }
    owner?.syncTalentEffects?.()?.catch?.(err => console.error("azeroth-rpg | talent effects", err));
  });
}

const sameChanges = (a, b) => JSON.stringify((a ?? []).map(c => [c.key, c.type, String(c.value)]))
  === JSON.stringify((b ?? []).map(c => [c.key, c.type, String(c.value)]));

/**
 * Lay the owner's talents on every creature bound to them (D-643): one
 * Active Effect per talent, created, updated or deleted as the ranks and
 * the fight's buffs say, and the creature's Health kept in step with a
 * maximum that moved. `encounter` names the buffs switched on for this
 * fight by talent identifier; null clears them.
 */
export async function syncBoundFor(owner, { encounter } = {}) {
  if (owner?.type !== "character") return { updated: 0 };
  if (encounter === null) await owner.unsetFlag("azeroth-rpg", "boundEncounter");
  else if (encounter && typeof encounter === "object") {
    await owner.setFlag("azeroth-rpg", "boundEncounter", { ...(owner.getFlag("azeroth-rpg", "boundEncounter") ?? {}), ...encounter });
  }
  const active = owner.getFlag("azeroth-rpg", "boundEncounter") ?? {};
  const talents = talentsOf(owner);
  const snapshot = {
    healthMax: owner.system.health?.max ?? 0,
    tier: owner.system.tier ?? 1,
    wildBond: owner.items.some(i => i.type === "feature" && i.name === "Wild Bond"),
    // 02's Aspect of the Beast: *Your companion's attacks deal 1 more damage* (Master of Wilds: the tier).
    beastDamage: beastDamageOf(owner),
    // Whether the owner wears Metamorphosis (02 §7, D-769): Demonic
    // Ascendance's *While you hold that form, your Bound Demons add your tier to
    // their damage*. It was `false` and nothing set it.
    inMetamorphosis: owner.shape?.kind === "metamorphosis",
    // And the shape itself (the Legacy branches' B2): 04's Gnomish Battle Rig,
    // *While you wear it, your constructs add your tier to their damage*.
    shapeKind: owner.shape?.kind ?? null,
    // **THE NECROMANCER'S LEAD AND SURGES** (Phase 4c-T): Bone Vanguard reads the lead, Ghoul Frenzy
    // and Commander of Bone their Empowered surges (`rules/necromancer-talents.mjs#raisedTalentRows`).
    hordeLead: leadFor({
      flag: owner.getFlag("azeroth-rpg", HORDE_LEAD_FLAG) ?? null,
      members: boundOf(owner, "raised").map(a => hordeMember({ id: a.id, name: a.name, health: a.system?.health?.value ?? null, bond: bondOf(a) })).filter(m => m && !(typeof m.health === "number" && m.health <= 0))
    }),
    surges: [...(owner.effects ?? [])].filter(e => e.active !== false && !e.disabled).map(e => e.flags?.["azeroth-rpg"]?.necroSurge?.key).filter(Boolean).sort()
  };
  let touched = 0;
  for (const bound of boundOf(owner)) {
    if (!bound.isOwner) continue;
    const bond = bondOf(bound);
    // A thrall takes none of its owner's talents or Signatures (the lead's ruling of
    // 2026-10-22): it is the GM's creature, obeying for a minute.
    if (isThrallBond(bond)) continue;
    // The school chosen at the summoning rides the bond (04's Demonic Aegis at rank
    // 2, D-775), and `boundEffects` lays its Ward.
    const creature = { name: bound.name, ap: bound._source.system?.ap ?? {}, weightClass: bound.system.weightClass, tier: bound.system.tier, school: bond?.school ?? null, id: bound.id, entry: bond?.entryName ?? null,
      // The STORED block a bound demon's numbers are measured from (02's table, D-2234): `_source`, never
      // the prepared data, which already carries the effect (`rules/bound.mjs#demonRoleBase`).
      base: bond?.kind === "demon" ? demonRoleBase({
        ...bound._source.system, ...bondedDefenses(bound._source.system ?? {}, bond, bound._stats?.compendiumSource, bound.name)
      }) : null,
      // And the ENTRY it was made from or adopted out of, which names its row in that table where the
      // name may not (a demon renamed, or a world actor named for itself; `demonRoleEntry`): the bond's
      // record, else the actor's own compendium source.
      entryUuid: bond?.entryUuid ?? bound._stats?.compendiumSource ?? null };
    // **AND WHAT THE OWNER IS WEARING** (D-698). Four Ahn'Qiraj set bonuses
    // improve a bound creature, and a Signature had no way to reach one; the
    // rows are in `boundEffects`' own shape and are diffed beside the
    // talents, keyed by the ITEM rather than by a talent identifier.
    const desired = [
      ...boundEffects(bond.kind, snapshot, talents, creature, active),
      // A row naming a creature type reaches a bound creature of that type alone (the
      // Skull of Gul'dan's *A DEMON bound to a Warlock*; D-911).
      ...boundSignatureEffects(owner.system?.signatureEffects?.bound ?? [], { creatureType: bound.system?.creatureType ?? null })
    ];
    const held = bound.effects.filter(e => e.getFlag("azeroth-rpg", FLAG)?.talent);
    const oldMax = bound.system.health?.max ?? 0;
    const creates = [];
    const updates = [];
    for (const d of desired) {
      const data = {
        name: d.name ? `${game.i18n.localize(d.label)} (${d.name})` : game.i18n.localize(d.label),
        img: "icons/svg/aura.svg", origin: owner.uuid,
        system: { changes: d.changes },
        flags: { "azeroth-rpg": { [FLAG]: { talent: d.talent, encounter: d.encounter } } }
      };
      const have = held.find(e => e.getFlag("azeroth-rpg", FLAG).talent === d.talent);
      if (!have) creates.push(data);
      else if (!sameChanges(have.system?.changes, d.changes)) updates.push({ _id: have.id, ...data });
    }
    const deletes = held.filter(e => !desired.some(d => d.talent === e.getFlag("azeroth-rpg", FLAG).talent)).map(e => e.id);
    if (!creates.length && !updates.length && !deletes.length) continue;
    if (deletes.length) await bound.deleteEmbeddedDocuments("ActiveEffect", deletes);
    if (updates.length) await bound.updateEmbeddedDocuments("ActiveEffect", updates);
    if (creates.length) await bound.createEmbeddedDocuments("ActiveEffect", creates);
    touched++;
    const newMax = bound.system.health?.max ?? 0;
    const value = healthAfterMaxChange(bound.system.health?.value ?? 0, oldMax, newMax);
    if (value !== (bound.system.health?.value ?? 0)) await bound.update({ "system.health.value": value });
  }
  return { updated: touched };
}

/** A fight's end (D2 §7): the buffs bought for it lapse and the creatures called for it go. */
export async function endBoundEncounter(owner) {
  if (owner?.type !== "character") return;
  // **AN OWNER ALREADY GONE WRITES NOTHING** (run F4b; the page error runs F3 and F4a recorded):
  // core calls `_onExit` for every combatant as a fight is deleted, and an owner deleted first (a
  // teardown, a GM's cleanup) was written to here - *Actor id ... does not exist*.
  const here = () => (owner.isToken ? Boolean(owner.token?.parent?.tokens?.has?.(owner.token.id)) : game.actors?.has?.(owner.id) === true);
  if (!here()) return;
  for (const bound of boundOf(owner)) {
    if (bondOf(bound)?.until === "encounter") await release(owner, bound.uuid);
  }
  if (!here()) return;
  await syncBoundFor(owner, { encounter: null });
}

/** Every bond an owner holds, released - for the owner's own deletion. */
export async function releaseAll(owner) {
  for (const bound of boundOf(owner)) await release(owner, bound.uuid);
}
