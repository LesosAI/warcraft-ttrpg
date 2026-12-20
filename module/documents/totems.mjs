/**
 * Planting a totem (02 §7, D-708).
 *
 * D-643 made a totem a bound world actor and stopped there: the Shaman's
 * Totem feature made an Actor in the *Bound* folder, posted a card, and put
 * nothing on the table. **A totem is a thing that stands somewhere** — 02 §7
 * is explicit, *as a Half-Action, you may place a totem within 5 feet of
 * you* — and every row of the table then measures from it. So the pick
 * places one token beside the shaman and draws the ground it holds.
 *
 * **The aura is a Scene Region, through the grammar the cards already use**
 * (D-616). `rules/totems.mjs#totemAura` reads the radius off 02's own row and
 * writes it in 07 §9's phrasing; `canvas/regions.mjs#regionDataFor` turns
 * that into a v14 Region. The Region is ATTACHED to the totem's token, which
 * is what makes it follow a drag: core rewrites an attached Region's shapes
 * on every move (`client/documents/token.mjs#computeAttachedRegionUpdates`,
 * verified at 14.367) and deletes it with the token
 * (`TokenDocument._onDeleteOperation`). **A totem stands for 1 minute or until it
 * is destroyed** (02 §7 after the class adjustment pass, D-2226): the planting
 * lays ONE clock carrier on the shaman (`rules/totems.mjs#TOTEM_CLOCK_FLAG`,
 * `effects/durations.mjs#minuteSpan`), whose deletion takes the totem and its
 * tokens off (`registerTotemHooks`, `fellTotem`), and the Region goes with them
 * through core. The fight's end no longer takes a totem. A totem **Totem
 * Mastery** placed also falls once the shaman is more than 60 feet from it
 * (`rules/totems.mjs#masteryHoldDrops`), judged after every move of either.
 *
 * **The write goes through `CONFIG.queries`**, as D-643's binding does:
 * `TOKEN_CREATE` is an ASSISTANT permission at 14.367, so a player's totem
 * has to be placed on the active GM's client. The handler checks what the
 * caller may do before it writes anything, and takes NOTHING from the payload
 * it can read off a document instead — the label is the totem actor's own
 * name and the radius is bounded.
 *
 * **The Region is the picture; what the totem DOES is laid elsewhere.** Stoneskin,
 * Windfury, Tremor and Mana Tide reach the friendly creatures round the planted
 * token through the one aura door (`effects/auras.mjs`, `rules/totems.mjs
 * #totemAuraOf`), measured footprint to footprint from the token this places;
 * Searing attacks off the totem's own block, Healing Stream heals at each round's start
 * (`effects/restorative-totems.mjs#healingStreamRound`, D-2539), and
 * Grounding records why nothing lands (`TOTEM_REASONS`).
 */

import { bondOf, worldActorOf } from "./bound.mjs";
import { regionDataFor } from "../canvas/regions.mjs";
// The minute a totem stands, its carrier, and the fight-only gate (the class adjustment pass, D-2226).
import { minuteSpan } from "../effects/durations.mjs";
import { TOTEM_CLOCK_FLAG, TOTEM_MINUTES, masteryHoldDrops, totemClockFlag, turnTotemGate } from "../rules/totems.mjs";
// A totem's fall, measured hold and its cue (the class adjustment pass, D-2226).
import { arrived } from "../canvas/arrival.mjs";
import { feetApart } from "../canvas/footprints.mjs";
import { TOTEM_FALL_OPTION, totemFallCue } from "../rules/class-pass-creature-animations.mjs";
// The ring every placed creature takes (the Legacy branches' door 4).
import { RINGS, ringSpots } from "../rules/summon-places.mjs";

export const PLANT_TOTEM_QUERY = "azeroth-rpg.plantTotem";

// Where a totem is planted, in grid squares out from the shaman: 02 §7 says
// *within 5 feet of you*, so the first ring is the whole of what the rule
// allows; the outer rings are the fallback when every adjacent square is
// occupied, and the GM drags it from there. The ring is `rules/summon-places.mjs`'s
// (`RING`, `RINGS`), one law since door 4.

/** A radius past this is not a totem's, and is refused rather than drawn. */
const MAX_FEET = 1000;

/**
 * The token the owner is standing on, and the scene it is on.
 *
 * **NOT `getActiveTokens`.** That reads `canvas.scene`, and this handler runs
 * on the ACTIVE GM's client for a player's pick — the GM may be looking at a
 * different scene entirely, and the totem belongs where the shaman is. The
 * viewed scene is preferred, then the active one, then any scene holding a
 * token of theirs.
 */
export function ownerToken(owner) {
  if (!owner) return null;
  if (owner.isToken) return owner.token;
  const world = worldActorOf(owner);
  const seen = new Set();
  const scenes = [canvas?.scene ?? null, game.scenes?.active ?? null, ...(game.scenes ?? [])];
  for (const scene of scenes) {
    if (!scene || seen.has(scene.id)) continue;
    seen.add(scene.id);
    const token = scene.tokens.find(t => t.actorId === world.id);
    if (token) return token;
  }
  return null;
}

/** Every token of an actor, anywhere, so a second planting can be refused. */
function tokensOf(actor) {
  const out = [];
  for (const scene of game.scenes ?? []) {
    for (const token of scene.tokens) if (token.actorId === actor.id) out.push(token);
  }
  return out;
}

/**
 * The first square beside the shaman with nothing standing in it and the whole
 * footprint still on the canvas. Falls back to the first ring position,
 * stacked, rather than refusing to plant at all — a shaman fighting in a
 * doorway still gets a totem, and the GM drags it a square.
 */
export function freeSpot(scene, from, size) {
  const gx = scene.grid.sizeX ?? scene.grid.size;
  const gy = scene.grid.sizeY ?? scene.grid.size;
  const standing = scene.tokens.map(t => ({ x: t.x, y: t.y, ...t.getSize() }));
  // `Scene#dimensions` is computed in `prepareBaseData` for every scene,
  // viewed or not (client/documents/scene.mjs, 14.367), so a totem planted on
  // a scene the GM is not looking at still lands on the board.
  const board = scene.dimensions?.rect ?? null;
  // **ONE RING FOR EVERY PLACED CREATURE** (the Legacy branches' door 4): the
  // squares round the shaman, ring by ring, and the first ring's first square
  // where every one is taken - `rules/summon-places.mjs#ringSpots`, the law the
  // summon door's picked point reads too.
  return ringSpots({ origin: from, count: 1, cell: { w: gx, h: gy }, size, standing, board, includeOrigin: false, rings: RINGS })[0];
}

/**
 * The GM-side handler (`CONFIG.queries`): plant the bound totem beside its
 * owner and draw the ground it holds. Throws with the reason, which travels
 * back to the caller as the refusal.
 */
export async function plantTotemQueryHandler({ ownerUuid, totemUuid, feet = null, color = null, mastery = false } = {}, { user = null } = {}) {
  const owner = worldActorOf(await fromUuid(ownerUuid));
  if (!owner || owner.documentName !== "Actor") throw new Error(game.i18n.localize("AZEROTH.Bound.NoOwner"));
  if (user && !owner.testUserPermission(user, "OWNER")) throw new Error(game.i18n.localize("AZEROTH.Bound.NotOwner"));

  // The totem must be a creature bound to THIS owner: the payload names a
  // uuid and a uuid is not a permission.
  const totem = worldActorOf(await fromUuid(totemUuid));
  const bond = totem ? bondOf(totem) : null;
  if (!totem || totem.documentName !== "Actor" || bond?.ownerUuid !== owner.uuid) {
    throw new Error(game.i18n.format("AZEROTH.Totem.NoTotem", { owner: owner.name }));
  }

  const standing = tokensOf(totem);
  if (standing.length) {
    throw new Error(game.i18n.format("AZEROTH.Totem.Standing", { name: totem.name, scene: standing[0].parent?.name ?? "" }));
  }

  const anchor = ownerToken(owner);
  const scene = anchor?.parent ?? null;
  if (!anchor || !scene) throw new Error(game.i18n.format("AZEROTH.Totem.NoGround", { owner: owner.name, name: totem.name }));

  const prototype = totem.prototypeToken.toObject();
  // `PrototypeToken` is a DataModel of its own and carries no `getSize`
  // (14.367); the footprint is its square count times the grid.
  const size = {
    width: Math.max(1, prototype.width ?? 1) * (scene.grid.sizeX ?? scene.grid.size),
    height: Math.max(1, prototype.height ?? 1) * (scene.grid.sizeY ?? scene.grid.size)
  };
  const spot = freeSpot(scene, { x: anchor.x, y: anchor.y }, size);
  const [placed] = await scene.createEmbeddedDocuments("Token", [{
    ...prototype,
    actorId: totem.id,
    // The bond decided whether this creature's tokens are linked (D-643): a
    // totem lasts the encounter, so its token is its own copy.
    actorLink: prototype.actorLink,
    // The shaman's own side, which is what 02 §7 means by *your* totem; a
    // token has no side of its own beyond its disposition (D-658).
    disposition: anchor.disposition,
    elevation: anchor.elevation,
    ...spot
  }]);

  // Into the fight beside the shaman, where there is one. A bound creature
  // acts on its owner's Initiative (D2 §7, D-643), which `derivedInitiative`
  // reads off the bond, so nothing is written here.
  const fight = game.combats?.find(c => c.combatants.some(cb => cb.tokenId === anchor.id)) ?? null;
  if (fight && !fight.combatants.some(cb => cb.tokenId === placed.id)) {
    await fight.createEmbeddedDocuments("Combatant", [{ tokenId: placed.id, sceneId: scene.id, actorId: totem.id }]);
  }

  // The ground it holds. A totem whose row names no distance — none of 02's
  // seven, but a GM may write one — stands and draws nothing.
  const radius = Number(feet);
  let region = null;
  if (Number.isFinite(radius) && radius > 0 && radius <= MAX_FEET) {
    const centre = placed.getCenterPoint();
    const data = regionDataFor({
      areaText: `A ${Math.round(radius)} ft radius centered on you`,
      title: game.i18n.format("AZEROTH.Totem.AuraName", { name: totem.name, feet: Math.round(radius) }),
      color: /^#[0-9a-fA-F]{6}$/.test(String(color ?? "")) ? color : null,
      scene,
      origin: { x: centre.x, y: centre.y },
      token: placed
    });
    if (data) {
      // Which totem this ground belongs to, for a reader and for a repair.
      data.flags["azeroth-rpg"].totemOf = totem.uuid;
      [region] = await scene.createEmbeddedDocuments("Region", [data]);
    }
  }

  // **ITS MINUTE** (02 §7, D-2226: *stands for 1 minute or until it is destroyed*): one carrier on
  // the shaman, spanned by `minuteSpan` (ten of the fight's rounds, or a minute of the world's
  // clock), naming the totem and whether **Totem Mastery** placed it (its 60-foot hold). A totem
  // 04's Tide of the Ancestors sets keeps its own span (`until: "encounter"`) and takes none. The
  // payload's `mastery` only ever makes a totem MORE fragile, so it is taken as sent.
  const clock = bond?.until === "minute" ? totemClockFlag({ totemUuid: totem.uuid, totemName: totem.name, mastery: mastery === true }) : null;
  if (clock) {
    const span = minuteSpan(owner, TOTEM_MINUTES);
    await owner.createEmbeddedDocuments("ActiveEffect", [{
      name: game.i18n.format("AZEROTH.Totem.ClockName", { name: totem.name }),
      img: totem.img || "icons/svg/clockwork.svg",
      origin: owner.uuid,
      ...(span ?? {}),
      flags: { "azeroth-rpg": { [TOTEM_CLOCK_FLAG]: clock } }
    }], { animate: false });
  }

  return {
    placed: true,
    tokenId: placed.id,
    sceneId: scene.id,
    sceneName: scene.name,
    regionId: region?.id ?? null,
    feet: region ? Math.round(radius) : null,
    name: totem.name,
    inFight: Boolean(fight?.started),
    mastery: Boolean(clock?.mastery)
  };
}

/**
 * Plant a bound totem beside its owner: here for a GM, on the active GM's
 * client for a player. The refusal is SHOWN rather than thrown — a totem that
 * could not be planted is still bound, and the caller carries on.
 *
 * **THE REASON TRAVELS BACK.** A refusal that came home as a bare `null` left
 * the card printing *no token on a scene* whatever had actually happened —
 * no GM online, a totem already standing — which is a wrong sentence rather
 * than a missing one.
 *
 * @param {object} options
 * @param {Actor} options.owner   The shaman.
 * @param {Actor} options.totem   The bound world actor.
 * @param {object|null} [options.aura]  From `rules/totems.mjs#totemAura`.
 * @returns {Promise<{placed: boolean, reason?: string}>}
 */
export async function plantTotem({ owner, totem, aura = null, quiet = false, mastery = false } = {}) {
  if (!owner || !totem) return { placed: false, reason: game.i18n.localize("AZEROTH.Bound.NoOwner") };
  const payload = {
    ownerUuid: worldActorOf(owner).uuid,
    totemUuid: worldActorOf(totem).uuid,
    feet: aura?.feet ?? null,
    color: aura?.color ?? null,
    mastery: mastery === true
  };
  try {
    if (game.user.isGM) return await plantTotemQueryHandler(payload, { user: game.user });
    const gm = game.users.activeGM;
    if (!gm) throw new Error(game.i18n.localize("AZEROTH.Bound.NoGM"));
    return await gm.query(PLANT_TOTEM_QUERY, payload, { timeout: 15000 });
  } catch (err) {
    if (!quiet) ui.notifications?.warn(err.message);
    return { placed: false, reason: err.message };
  }
}

/**
 * The line the feature's card prints for a totem that was planted, or the one
 * it prints for a shaman with no token on any scene. Never a button: the
 * totem is already standing, and a control that does nothing is worse than
 * no control at all (D-681).
 */
export function plantedLine({ owner, totem, placed }) {
  const name = totem?.uuid ? `@UUID[${totem.uuid}]{${totem.name}}` : (totem?.name ?? "");
  if (!placed?.placed) {
    return placed?.reason ?? game.i18n.format("AZEROTH.Totem.NoGround", { owner: owner.name, name: totem?.name ?? "" });
  }
  const line = placed.feet
    ? game.i18n.format("AZEROTH.Totem.PlantedAura", { owner: owner.name, name, feet: placed.feet })
    : game.i18n.format("AZEROTH.Totem.Planted", { owner: owner.name, name });
  // **SAID IN WORDS** (02 §7, D-2226): how long it stands, its 60-foot hold where **Totem Mastery**
  // placed it, and - for a totem whose effect happens on a turn, planted out of a fight - that it
  // does nothing until one starts.
  const parts = [line, game.i18n.localize(placed.mastery ? "AZEROTH.Totem.StandsMastery" : "AZEROTH.Totem.StandsMinute")];
  const gate = turnTotemGate(totem?.name ?? placed.name ?? "", { inFight: placed.inFight === true });
  if (!gate.works) parts.push(game.i18n.format("AZEROTH.Totem.OnlyInFight", { name: totem?.name ?? placed.name ?? "" }));
  return parts.join(" ");
}

/**
 * The operation key a clock carrier's deletion carries when the 60-foot hold broke (`judgeMasteryHold`), so
 * the fall says why in words. A carrier deleted any other way - its minute over through core's expiry, a
 * GM's hand - is the minute's.
 */
export const TOTEM_HOLD_OPTION = "azerothTotemHold";

/** The operation key the clean-up of a totem already gone carries, so its carriers' deletion fells nothing. */
const TOTEM_GONE_OPTION = "azerothTotemGone";

/** Falls under way, by totem uuid, and carriers being deleted, by id, so two passes never delete twice. */
const FELLING = new Set();
const DROPPING = new Set();

/** The world actor a uuid names, or null where it does not resolve. */
async function worldFrom(uuid) {
  try {
    return typeof uuid === "string" && uuid ? worldActorOf(await fromUuid(uuid)) : null;
  } catch {
    return null;
  }
}

/**
 * **A TOTEM FALLS** (02 §7 after the class adjustment pass: *A totem stands for 1 minute or until it is
 * destroyed*; *Totems you place with **Totem Mastery** hold only while you stay within 60 feet of them*).
 * On the active GM's client: the shaman's feature forgets it, its combatants leave every fight, its tokens
 * come off with the fall's cue on the delete (`TOTEM_FALL_OPTION`, each body's centre recorded because the
 * token is gone before any client draws), and the actor is deleted, which moves the shaman's passives
 * (`documents/bound.mjs#registerBoundHooks`) and the aura door's laid effects with it.
 *
 * @param {string} totemUuid
 * @param {{why?: "span"|"hold"}} [o]
 * @returns {Promise<boolean>} whether a totem fell
 */
export async function fellTotem(totemUuid, { why = "span" } = {}) {
  if (typeof totemUuid !== "string" || FELLING.has(totemUuid)) return false;
  const totem = await worldFrom(totemUuid);
  if (!totem || totem.documentName !== "Actor" || !game.actors?.has?.(totem.id)) return false;
  FELLING.add(totemUuid);
  try {
    const owner = await worldFrom(bondOf(totem)?.ownerUuid ?? null);
    for (const feature of (owner?.items ?? []).filter(i => i.type === "feature" && (i.system.known ?? []).some(k => k.uuid === totem.uuid))) {
      await feature.update({ "system.known": feature.system.known.filter(k => k.uuid !== totem.uuid).map(k => ({ uuid: k.uuid, name: k.name })) });
    }
    const anchor = owner ? ownerToken(owner) : null;
    const by = anchor ? { sceneId: anchor.parent?.id ?? null, tokenId: anchor.id } : null;
    for (const scene of game.scenes ?? []) {
      const tokens = scene.tokens.filter(t => t.actorId === totem.id);
      if (!tokens.length) continue;
      const ids = tokens.map(t => t.id);
      for (const fight of game.combats ?? []) {
        const out = fight.combatants.filter(c => ids.includes(c.tokenId)).map(c => c.id);
        if (out.length) await fight.deleteEmbeddedDocuments("Combatant", out);
      }
      const sizeX = scene.grid?.sizeX ?? scene.grid?.size ?? 100;
      const sizeY = scene.grid?.sizeY ?? scene.grid?.size ?? 100;
      const left = tokens.filter(t => scene.tokens.has(t.id));
      if (!left.length) continue;
      const bodies = left.map(t => ({ sceneId: scene.id, tokenId: t.id, from: { x: t.x, y: t.y }, width: t.width, height: t.height, sizeX, sizeY }));
      const fall = totemFallCue({ by, bodies });
      await scene.deleteEmbeddedDocuments("Token", left.map(t => t.id), fall ? { [TOTEM_FALL_OPTION]: fall } : {});
    }
    if (game.actors.has(totem.id)) await totem.delete();
    ui.notifications?.info(game.i18n.format(why === "hold" ? "AZEROTH.Totem.FellHold" : "AZEROTH.Totem.FellSpan", { name: totem.name }));
    return true;
  } finally {
    FELLING.delete(totemUuid);
  }
}

/**
 * **TOTEM MASTERY'S 60-FOOT HOLD, JUDGED** after a move of the shaman or of one of their totems: every clock
 * carrier that names a **Totem Mastery** totem is measured footprint to footprint from the shaman's token
 * (`canvas/footprints.mjs#feetApart`), and the ones past 60 feet are deleted with `TOTEM_HOLD_OPTION`, which
 * fells their totems. A totem on another scene, or a shaman with no token, is not measured and holds (D-669).
 *
 * @param {TokenDocument} document  the token that moved
 * @returns {Promise<string[]>} the totem uuids that fell
 */
export async function judgeMasteryHold(document) {
  if (!game.users?.activeGM?.isSelf || !document?.actorId) return [];
  let owner = worldActorOf(document.actor ?? game.actors?.get(document.actorId) ?? null);
  const bond = owner ? bondOf(owner) : null;
  if (bond?.kind === "totem") owner = await worldFrom(bond.ownerUuid ?? null);
  if (!owner?.effects) return [];
  const carriers = owner.effects.filter(e => e.flags?.["azeroth-rpg"]?.[TOTEM_CLOCK_FLAG]?.mastery === true && !DROPPING.has(e.id));
  if (!carriers.length) return [];
  const anchor = ownerToken(owner);
  const rows = [];
  for (const effect of carriers) {
    const flag = effect.flags["azeroth-rpg"][TOTEM_CLOCK_FLAG];
    const totem = await worldFrom(flag.totemUuid);
    const tokens = anchor && totem ? anchor.parent.tokens.filter(t => t.actorId === totem.id) : [];
    const feet = tokens.map(t => feetApart(anchor, t)).filter(Number.isFinite);
    rows.push({ totemUuid: flag.totemUuid, mastery: true, feet: feet.length ? Math.min(...feet) : null, id: effect.id });
  }
  const drops = masteryHoldDrops(rows);
  const ids = rows.filter(r => drops.includes(r.totemUuid) && owner.effects.has(r.id)).map(r => r.id);
  if (!ids.length) return [];
  for (const id of ids) DROPPING.add(id);
  try {
    await owner.deleteEmbeddedDocuments("ActiveEffect", ids, { [TOTEM_HOLD_OPTION]: true });
  } finally {
    for (const id of ids) DROPPING.delete(id);
  }
  return drops;
}

/**
 * The hooks that end a totem, on the active GM's client alone (registered in `azeroth.mjs`):
 *
 * - a clock carrier deleted - its minute over (core's expiry), a broken hold, a GM's hand - fells its totem;
 * - a move of the shaman or of a totem judges **Totem Mastery**'s hold once the token has arrived
 *   (`canvas/arrival.mjs#arrived`, the aura door's wait), a scripted `update({x})` included;
 * - a totem deleted any other way (destroyed, released by hand) takes its carrier off the shaman.
 */
export function registerTotemHooks() {
  Hooks.on("deleteActiveEffect", (effect, options = {}) => {
    if (!game.users?.activeGM?.isSelf || options?.[TOTEM_GONE_OPTION]) return;
    const flag = effect?.flags?.["azeroth-rpg"]?.[TOTEM_CLOCK_FLAG] ?? null;
    if (!flag?.totemUuid) return;
    fellTotem(flag.totemUuid, { why: options?.[TOTEM_HOLD_OPTION] ? "hold" : "span" })
      .catch(err => console.warn("azeroth-rpg | a totem's fall", err));
  });
  const judge = document => judgeMasteryHold(document).catch(err => console.warn("azeroth-rpg | Totem Mastery's hold", err));
  Hooks.on("moveToken", (document, movement) => {
    if (!game.users?.activeGM?.isSelf) return;
    arrived(document, movement).then(ok => (ok ? judge(document) : null), () => {});
  });
  Hooks.on("updateToken", (document, changes) => {
    if (!game.users?.activeGM?.isSelf || !("x" in changes || "y" in changes || "elevation" in changes)) return;
    arrived(document).then(ok => (ok ? judge(document) : null), () => {});
  });
  Hooks.on("deleteActor", actor => {
    if (!game.users?.activeGM?.isSelf) return;
    const bond = actor?.getFlag?.("azeroth-rpg", "bond") ?? null;
    if (bond?.kind !== "totem" || !bond.ownerUuid) return;
    worldFrom(bond.ownerUuid).then(owner => {
      const ids = (owner?.effects ?? []).filter(e => e.flags?.["azeroth-rpg"]?.[TOTEM_CLOCK_FLAG]?.totemUuid === actor.uuid).map(e => e.id);
      return ids.length ? owner.deleteEmbeddedDocuments("ActiveEffect", ids, { [TOTEM_GONE_OPTION]: true }) : null;
    }).catch(err => console.warn("azeroth-rpg | a fallen totem's clock", err));
  });
}
