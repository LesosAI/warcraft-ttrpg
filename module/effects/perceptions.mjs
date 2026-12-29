/**
 * **FALSE PERCEPTIONS, PLACED AND TAKEN AWAY** (the immersion plan's Phase 5). The law is
 * `rules/perceptions.mjs`; how one is drawn, and for whom, is `canvas/perceptions.mjs`.
 *
 * **The roll rides the activation.** The client that activates a scene writes who is to be rolled into the
 * same update (`onPreActivate`), so there is one write and one roll. The ACTIVE GM's client answers it: it
 * takes down what the last scene left, rolls each character whose token stands on the map, and places what
 * hits. A character with no token waits on the scene's flag and is rolled when one is placed. A hit with
 * nowhere to stand (no clear square, or none the character could see) is owed, and is tried again as the
 * board changes. Nothing is said to anybody.
 *
 * **The token has no actor**, so no aura, count, charge or area of the system's reads it: every one of them
 * asks for the actor first. The tracker refuses it here.
 *
 * **Trying to use something on one** (`refuseFalseHold`) is refused before anything is spent, in words that
 * would fit a target hard to make out, and the GM alone is told. An attack goes ahead at nobody and the GM is
 * told (`strikeOrNothing`). MY READING: the refusal's words are the same for the player whatever they tried.
 */

import {
  DISTANCES, GREY_TINT, PERCEPTIONS_FLAG, PERCEPTION_FLAG, PIECES, SUBTLE_TRACKS, canBeSeenAt, clearGround, hasEnded, isRolled,
  perceptionId, perceptionOf, perceptionsState, pickSpot, rollPerception, seededRandom, seersOf, trackOfPiece
} from "../rules/perceptions.mjs";
import { pickOne } from "../rules/corruption-voices.mjs";
import { litLights, widestLight } from "../rules/light-sources.mjs";
import { corruptionOf, tokenFor } from "./corruption-voices.mjs";
import { feetBetweenFootprints, footprintOf } from "../canvas/footprints.mjs";
import { sightBlocked } from "../canvas/sight-line.mjs";
import { answeringPlayerRequest } from "../helpers/player-requests.mjs";
import { falsePerceptions } from "../settings.mjs";

const NS = "azeroth-rpg";
const BESTIARY = "azeroth-rpg.bestiary";

/** The query a player's client tells the active GM through. */
export const PERCEPTION_QUERY = "azeroth-rpg.falsePerception";

/** The kind of the GM's whispered line. */
export const PERCEPTION_CARD = "falsePerception";

const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));
const isActiveGM = () => game.users?.activeGM?.isSelf === true;
const stateOf = scene => perceptionsState(scene?.flags?.[NS]?.[PERCEPTIONS_FLAG]);

/** The die of one character's roll at one activation. A test puts its own in this one's place. */
let dieFor = (activation, actorId) => seededRandom(`${activation}:${actorId}`);
export function setPerceptionDie(fn) {
  const was = dieFor;
  dieFor = fn;
  return was;
}

/* -------------------------------------------- */
/*  Who, and whose double                        */
/* -------------------------------------------- */

const rolledActors = () => game.actors
  .filter(a => isRolled({ type: a.type, hasPlayerOwner: a.hasPlayerOwner, corruption: corruptionOf(a) }))
  .sort((a, b) => a.id.localeCompare(b.id));

/**
 * Whose double may stand for *an ally*: the marked Party's other characters, else every other player's. MY
 * READING: one that has a token on this scene is asked for first, since that is the face the player knows here.
 */
export function alliesOf(actor, scene = null) {
  const others = game.actors.filter(a => a.type === "character" && a.hasPlayerOwner && a.id !== actor?.id)
    .sort((a, b) => a.id.localeCompare(b.id));
  const party = others.filter(a => a.isParty);
  const known = party.length ? party : others;
  const here = scene ? known.filter(a => tokenFor(a, scene)) : [];
  return here.length ? here : known;
}

/* -------------------------------------------- */
/*  The token                                    */
/* -------------------------------------------- */

const LOOKS = ["width", "height", "depth", "shape", "texture", "ring"];
const looksOf = source => Object.fromEntries(LOOKS.filter(key => source[key] !== undefined).map(key => [key, foundry.utils.deepClone(source[key])]));

/** A creature of the bestiary, by its uuid or its name. */
async function entryOf({ uuid = null, name = null }) {
  if (uuid) return fromUuid(uuid);
  const pack = game.packs.get(BESTIARY);
  const row = (await pack?.getIndex())?.find(e => e.name === name);
  return row ? pack.getDocument(row._id) : null;
}

/** The mode a copied nameplate takes, so the player reads it exactly where they would read the original's. */
function copiedDisplay(mode, owns) {
  const M = CONST.TOKEN_DISPLAY_MODES;
  if (mode === M.OWNER_HOVER) return owns ? M.HOVER : M.NONE;
  if (mode === M.OWNER) return owns ? M.ALWAYS : M.NONE;
  return mode === M.CONTROL ? M.NONE : mode;
}

/** Where a creature of no entry shows its name: where the world shows every creature's. The bestiary itself says nothing. */
const creatureDisplay = () => game.settings.get("core", "prototypeTokenOverrides")?.npc?.displayName ?? CONST.TOKEN_DISPLAY_MODES.NONE;

/** Whether a player this is shown to owns the character it copies. */
function seerOwns(actor, original) {
  const users = game.users.map(u => ({ id: u.id, isGM: u.isGM, characterId: u.character?.id ?? null, owns: actor.testUserPermission(u, "OWNER") }));
  return seersOf(actor.id, users).some(id => original.testUserPermission(game.users.get(id), "OWNER"));
}

/** How the thing looks and what it is called, or null where its creature or its original is gone. */
async function appearanceOf({ actor, key, entryUuid, doubleId, scene }) {
  const M = CONST.TOKEN_DISPLAY_MODES;
  const D = CONST.TOKEN_DISPOSITIONS;
  if (entryUuid) {
    const entry = await entryOf({ uuid: entryUuid });
    if (!entry) return null;
    return { ...looksOf(entry.prototypeToken.toObject()), name: entry.name, disposition: entry.prototypeToken.disposition, displayName: entry.prototypeToken.displayName };
  }
  const piece = PIECES[key];
  if (!piece) return null;
  let look = null;
  if (piece.double) {
    const original = piece.double === "self" ? actor : game.actors.get(doubleId ?? "");
    if (!original) return null;
    // What stands on a map is what the table knows: a shape taken, a size changed.
    const placed = tokenFor(original, scene);
    const source = (placed && !placed.hidden ? placed : original.prototypeToken).toObject();
    look = { ...looksOf(source), name: source.name, disposition: source.disposition, displayName: copiedDisplay(source.displayName, seerOwns(actor, original)) };
  } else {
    const entry = piece.entry ? await entryOf({ name: piece.entry }) : null;
    if (piece.entry && !entry) return null;
    look = entry ? looksOf(entry.prototypeToken.toObject())
      : { width: piece.width, height: piece.height, texture: { src: piece.art, fit: "contain" } };
    look.name = piece.ownName ? actor.name : t(`AZEROTH.Perception.Piece.${key}`);
    look.disposition = piece.stance === "hostile" ? D.HOSTILE : D.NEUTRAL;
    // A name where no real creature of the pack shows one would give it away.
    look.displayName = piece.ownName ? M.HOVER : entry ? entry.prototypeToken.displayName : piece.named === false ? M.NONE : creatureDisplay();
  }
  if (piece.grey) look.texture = { ...look.texture, tint: GREY_TINT };
  return look;
}

/** The whole token: seen by one, with no actor, no sight, no light and no bars. */
function tokenOf({ look, spot, flag, id = null, level = null }) {
  return {
    ...(id ? { _id: id } : {}),
    ...look,
    x: spot.x, y: spot.y, elevation: spot.elevation ?? 0, ...(level ? { level } : {}),
    actorId: null, actorLink: true, displayBars: CONST.TOKEN_DISPLAY_MODES.NONE,
    sight: { enabled: false }, light: { bright: 0, dim: 0 },
    flags: { [NS]: { [PERCEPTION_FLAG]: flag } }
  };
}

/* -------------------------------------------- */
/*  Where it stands                              */
/* -------------------------------------------- */

const rectOf = (token, data = {}) => {
  const at = { x: data.x ?? token.x, y: data.y ?? token.y };
  return { ...at, ...token.getSize({ width: data.width ?? token.width, height: data.height ?? token.height }) };
};
const middle = rect => ({ x: rect.x + (rect.width / 2), y: rect.y + (rect.height / 2) });

/** Every light on the scene that could show the spot: the map's own, and what the tokens on it shed or carry. */
function lightsOf(scene) {
  const px = scene.dimensions.distancePixels;
  const dark = scene.environment.darknessLevel;
  const burns = config => !config?.negative && dark >= (config?.darkness?.min ?? 0) && dark <= (config?.darkness?.max ?? 1);
  const out = [];
  for (const light of scene.lights) {
    const reach = Math.max(light.config.bright, light.config.dim);
    if (!light.hidden && reach > 0 && burns(light.config)) out.push({ x: light.x, y: light.y, reach: reach * px, walls: light.walls !== false });
  }
  for (const token of scene.tokens) {
    if (token.hidden) continue;
    const carried = widestLight(litLights(token.actor));
    const own = burns(token.light) ? Math.max(token.light.bright, token.light.dim) : 0;
    const reach = Math.max(own, carried?.bright ?? 0, carried?.dim ?? 0);
    if (!(reach > 0)) continue;
    const rect = rectOf(token);
    out.push({ ...middle(rect), reach: (reach * px) + (rect.width / 2), walls: true });
  }
  return out;
}

/** Every place of the grid in reach of the token where a thing of this size would lie on whole squares. */
function spotsAbout(scene, seer, size, farFeet) {
  const { grid, dimensions } = scene;
  const own = rectOf(seer);
  const reach = (farFeet * dimensions.distancePixels) + (2 * grid.size);
  const box = { x: own.x - reach, y: own.y - reach, width: own.width + (2 * reach), height: own.height + (2 * reach) };
  // A thing smaller than a square lies in the middle of it.
  const inset = side => (side < 1 ? (1 - side) * grid.size / 2 : 0);
  const { width, height } = seer.getSize(size);
  const at = (x, y) => ({ x: Math.round(x + inset(size.width)), y: Math.round(y + inset(size.height)), width, height });
  const spots = [];
  if (grid.isGridless) {
    for (let x = box.x; x < box.x + box.width; x += grid.size) for (let y = box.y; y < box.y + box.height; y += grid.size) spots.push(at(x, y));
    return spots;
  }
  const [i0, j0, i1, j1] = grid.getOffsetRange(box);
  for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
    const { x, y } = grid.getTopLeftPoint({ i, j });
    spots.push(at(x, y));
  }
  return spots;
}

/**
 * **A SQUARE FOR IT, OR NULL**: at the track's distance from the character's token, on the same level, clear of
 * every token and wall, in the character's line of sight, and somewhere they could see. MY READING: a square
 * inside a Region that does something is left alone, since a token arriving there would set it off.
 */
export function findSpot(scene, seer, size, [near, far], random) {
  const own = footprintOf(seer);
  const from = middle(rectOf(seer));
  const tokens = scene.tokens.filter(o => o.level === seer.level).map(o => rectOf(o));
  const walls = scene.walls.filter(w => (w.move || w.sight) && !(w.door > 0 && w.ds === 1)).map(w => w.c);
  const acting = scene.regions.filter(r => r.behaviors.some(b => !b.disabled));
  const lights = lightsOf(scene);
  const { globalLight, darknessLevel } = scene.environment;
  const global = globalLight.enabled && darknessLevel >= globalLight.darkness.min && darknessLevel <= globalLight.darkness.max;
  const passes = rect => {
    const feet = feetBetweenFootprints(own, footprintOf(seer, { x: rect.x, y: rect.y, ...size }), scene.grid);
    if (feet === null || feet < near || feet > far) return false;
    if (!clearGround(rect, { bounds: scene.dimensions.sceneRect, tokens, walls })) return false;
    const to = middle(rect);
    if (sightBlocked(from, to, scene) || acting.some(r => r.testPoint({ ...to, elevation: seer.elevation }))) return false;
    const lit = !global && lights.some(l => Math.hypot(l.x - to.x, l.y - to.y) <= l.reach && !(l.walls && sightBlocked(l, to, scene)));
    return canBeSeenAt({
      tokenVision: scene.tokenVision, sighted: seer.sight.enabled, sightFeet: seer.sight.range, feet, global, lit
    });
  };
  const spot = pickSpot(spotsAbout(scene, seer, size, far), passes, random);
  return spot ? { x: spot.x, y: spot.y, elevation: seer.elevation } : null;
}

/* -------------------------------------------- */
/*  The roll                                     */
/* -------------------------------------------- */

/** One thing at a time on this client, so two changes to the board never place one hit twice. */
let line = Promise.resolve();
function inOrder(work) {
  line = line.then(work).catch(error => console.warn("azeroth-rpg | false perceptions", error));
  return line;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Write what the scene still waits for and owes, and tell nobody's board to draw again for it. */
async function remember(scene, state, { waiting, owed }) {
  if (same([state.waiting, state.owed], [waiting, owed])) return;
  await scene.update({ [`flags.${NS}.${PERCEPTIONS_FLAG}`]: { waiting, owed } }, { render: false });
}

/** Roll every character who was waiting and has a token now, then place every hit that has somewhere to stand. */
async function settle(scene) {
  const state = stateOf(scene);
  if (!scene?.active || !state.activation || !(state.waiting.length + state.owed.length)) return;
  if (!falsePerceptions() || !state.allowed) return;
  const waiting = [];
  const hits = [...state.owed];
  for (const id of state.waiting) {
    const actor = game.actors.get(id);
    if (!actor) continue;
    if (!tokenFor(actor, scene)) {
      waiting.push(id);
      continue;
    }
    const allies = alliesOf(actor, scene);
    const random = dieFor(state.activation, id);
    const hit = rollPerception({ corruption: corruptionOf(actor), allies: allies.length, random });
    if (hit) hits.push({ actorId: id, ...hit, ...(PIECES[hit.key].double === "ally" ? { doubleId: pickOne(allies, random).id } : {}) });
  }
  const owed = [];
  for (const hit of hits) if (!(await placeHit(scene, state.activation, hit))) owed.push(hit);
  await remember(scene, state, { waiting, owed });
}

/** Whether a hit is done with: placed, already placed, or never to be placed because its character or its picture is gone. */
async function placeHit(scene, activation, hit) {
  const actor = game.actors.get(hit.actorId);
  const id = perceptionId(activation, hit.actorId);
  if (!actor || scene.tokens.has(id)) return true;
  const seer = tokenFor(actor, scene);
  if (!seer) return false;
  const look = await appearanceOf({ actor, ...hit, scene });
  if (!look) return true;
  const spot = findSpot(scene, seer, { width: look.width, height: look.height }, DISTANCES[hit.track], seededRandom(`${id}:${seer.x}:${seer.y}`));
  if (!spot) return false;
  const flag = { actorId: actor.id, source: "roll", key: hit.key, track: hit.track, activation, sceneId: scene.id, subtle: SUBTLE_TRACKS.includes(hit.track) };
  try {
    await scene.createEmbeddedDocuments("Token", [tokenOf({ look, spot, flag, id, level: seer.level })], { keepId: true });
  } catch (error) {
    // The same GM's second tab placed it first and the server keeps one. Its token is on its way here: a hit still
    // missing after that is owed, and is found standing at the next look.
    for (let i = 0; i < 20 && !scene.tokens.has(id); i++) await new Promise(resolve => setTimeout(resolve, 100));
    if (!scene.tokens.has(id)) console.warn("azeroth-rpg | a false perception was not placed", error);
    return scene.tokens.has(id);
  }
  return true;
}

/* -------------------------------------------- */
/*  Ending                                       */
/* -------------------------------------------- */

/** Take tokens off a scene. One the same GM's other tab took off first is gone, which is all that was asked. */
async function takeDown(scene, ids) {
  if (!ids.length) return;
  try {
    await scene.deleteEmbeddedDocuments("Token", ids);
  } catch (error) {
    for (let i = 0; i < 20 && ids.some(id => scene.tokens.has(id)); i++) await new Promise(resolve => setTimeout(resolve, 100));
    if (ids.some(id => scene.tokens.has(id))) throw error;
  }
}

/** Take down everything that has ended, on every scene. */
async function sweep({ activating = false } = {}) {
  const active = game.scenes.active;
  const { activation } = stateOf(active);
  for (const scene of game.scenes) {
    const ids = scene.tokens.filter(token => {
      const flag = perceptionOf(token);
      return flag && hasEnded({ sceneId: scene.id, activeId: active?.id ?? null, activation, flag, activating });
    }).map(token => token.id);
    await takeDown(scene, ids);
  }
}

/** The false perceptions standing on a scene. */
export const perceptionsOn = scene => scene?.tokens.filter(token => perceptionOf(token)) ?? [];

/**
 * **CLEAR FALSE PERCEPTIONS**: every one on the scene goes now. MY READING: what the scene still waited for or
 * owed goes with them, or one the GM had just cleared would be followed by the next.
 * @returns {Promise<number>}  how many went
 */
export async function clearPerceptions(scene = canvas.scene) {
  if (!game.user.isGM || !scene) return 0;
  let n = 0;
  await inOrder(async () => {
    await remember(scene, stateOf(scene), { waiting: [], owed: [] });
    const ids = perceptionsOn(scene).map(token => token.id);
    await takeDown(scene, ids);
    n = ids.length;
  });
  return n;
}

/* -------------------------------------------- */
/*  The GM's own pick                            */
/* -------------------------------------------- */

/**
 * **GIVE ONE CHARACTER A FALSE PERCEPTION**, corrupted or not: a thing of the table or any creature of the
 * bestiary, at the point the GM pressed, or on a square found as the roll finds one.
 *
 * @param {{actor: Actor, key?: string, entryUuid?: string, doubleId?: string, point?: {x: number, y: number}|null, scene?: Scene}} o
 * @returns {Promise<{token: TokenDocument}|{reason: string}>}  the reason is a key of the window's words
 */
export async function givePerception({ actor, key = null, entryUuid = null, doubleId = null, point = null, scene = canvas.scene } = {}) {
  if (!game.user.isGM || !scene || actor?.type !== "character") return { reason: "gone" };
  const look = await appearanceOf({ actor, key, entryUuid, doubleId, scene });
  if (!look) return { reason: "gone" };
  const track = entryUuid ? null : trackOfPiece(key);
  const seer = tokenFor(actor, scene);
  let spot = null;
  if (point) {
    const { width, height } = scene.grid.isGridless ? { width: 0, height: 0 } : { width: look.width, height: look.height };
    // The square pressed is the middle of the thing, or as near it as the grid gives.
    const size = scene.grid.size;
    const at = scene.grid.isGridless
      ? { x: point.x - (look.width * size / 2), y: point.y - (look.height * size / 2) }
      : scene.grid.getTopLeftPoint({ x: point.x - (Math.max(width - 1, 0) * size / 2), y: point.y - (Math.max(height - 1, 0) * size / 2) });
    const inset = side => (side > 0 && side < 1 ? (1 - side) * size / 2 : 0);
    spot = { x: Math.round(at.x + inset(width)), y: Math.round(at.y + inset(height)), elevation: seer?.elevation ?? 0 };
  } else {
    if (!seer) return { reason: "noToken" };
    spot = findSpot(scene, seer, { width: look.width, height: look.height }, DISTANCES[track] ?? DISTANCES.void, Math.random);
    if (!spot) return { reason: "noSpot" };
  }
  const flag = { actorId: actor.id, source: "gm", key: key ?? "bestiary", track, activation: null, sceneId: scene.id, subtle: SUBTLE_TRACKS.includes(track) };
  const level = seer?.level ?? (scene.id === canvas.scene?.id ? canvas.level?.id : null) ?? null;
  const [token] = await scene.createEmbeddedDocuments("Token", [tokenOf({ look, spot, flag, level })]);
  return token ? { token } : { reason: "gone" };
}

/* -------------------------------------------- */
/*  A hold on what is not there                  */
/* -------------------------------------------- */

const heldTokens = () => [...(game.user?.targets ?? [])];

/** The GM's whispered line. The active GM's client writes it, so the player's own says and shows nothing. */
async function whisper({ kind, actor, use = "", id = null }) {
  const words = kind === "attack" ? t("AZEROTH.Perception.Attacked", { name: actor.name }) : t("AZEROTH.Perception.Tried", { name: actor.name, use });
  const line = document.createElement("p");
  line.textContent = words;
  return ChatMessage.create({ ...(id ? { _id: id } : {}), content: line.outerHTML, whisper: ChatMessage.getWhisperRecipients("GM").map(u => u.id), flags: { [NS]: { kind: PERCEPTION_CARD } } }, { keepId: Boolean(id) });
}

/**
 * The active GM's side: the asker must own whoever tried. Every tab that GM has open answers, so the line takes the
 * asker's `id` and is one line however many write it. An id some message already has writes nothing.
 */
export async function perceptionQueryHandler({ kind, actorUuid, use, id = null } = {}, { user = null } = {}) {
  const actor = actorUuid ? await fromUuid(actorUuid) : null;
  if (actor?.documentName !== "Actor" || !["attack", "use"].includes(kind)) return { ok: false };
  if (user && !actor.testUserPermission(user, "OWNER")) return { ok: false };
  const own = /^[A-Za-z0-9]{16}$/.test(id ?? "") ? id : null;
  if (own && game.messages.has(own)) return { ok: true };
  try {
    await whisper({ kind, actor, use: String(use ?? "").slice(0, 120), id: own });
  } catch (error) {
    if (!own) throw error;
    console.warn("azeroth-rpg | another tab wrote this line first", error);
  }
  return { ok: true };
}

/** Tell the GM. With none online there is nobody to tell, and the player's screen says nothing of it. */
async function tellGM(told) {
  const data = { ...told, id: foundry.utils.randomID() };
  try {
    const gm = game.users.activeGM;
    if (gm?.isSelf) await perceptionQueryHandler(data);
    else await gm?.query(PERCEPTION_QUERY, data, { timeout: 15000 });
  } catch (error) {
    console.warn("azeroth-rpg | a false perception could not be told to the GM", error);
  }
}

/**
 * **A USE THAT NEEDS A TARGET FINDS NONE THERE.** The one reader every door with a target asks, before
 * anything is spent: true where this user holds a false perception as a target, in the same plain words
 * whatever was tried. `targets` is what the door was handed: a card that names its own creatures is not read
 * off what the user holds, so it goes on.
 *
 * @param {Actor} actor  who tries
 * @param {string} use   what they tried, for the GM
 * @param {{needs?: boolean, targets?: Array<object>|null}} [o]
 */
export function refuseFalseHold(actor, use, { needs = true, targets = null } = {}) {
  // A player's request is answered on the GM's client, whose targets are the GM's.
  if (!needs || answeringPlayerRequest()) return false;
  const held = heldTokens();
  if (!held.some(token => perceptionOf(token.document))) return false;
  if ((targets ?? []).some(row => !held.some(token => token.id === (row?.tokenId ?? row?.id)))) return false;
  ui.notifications.warn(t("AZEROTH.Perception.NoHold"));
  void tellGM({ kind: "use", actorUuid: actor?.uuid ?? null, use });
  return true;
}

/**
 * **AN ATTACK AT WHAT IS NOT THERE GOES AHEAD, AT NOBODY.** `make` is the attack; the GM is told once it has been
 * made, so a closed dialog says nothing.
 */
export async function strikeOrNothing(actor, targets, make) {
  const held = targets ? [] : heldTokens();
  const atNothing = held.length > 0 && held.every(token => perceptionOf(token.document));
  const made = await make();
  if (atNothing && made) void tellGM({ kind: "attack", actorUuid: actor.uuid });
  return made;
}

/* -------------------------------------------- */
/*  The doors                                    */
/* -------------------------------------------- */

/** Who is to be rolled goes in with the activation itself, so a second press of an active scene rolls nobody. */
function onPreActivate(scene, changes) {
  if (changes.active !== true || scene._source.active) return;
  const { allowed } = perceptionsState({ ...scene.flags?.[NS]?.[PERCEPTIONS_FLAG], ...changes.flags?.[NS]?.[PERCEPTIONS_FLAG] });
  const waiting = falsePerceptions() && allowed ? rolledActors().map(a => a.id) : [];
  foundry.utils.mergeObject(changes, { flags: { [NS]: { [PERCEPTIONS_FLAG]: { activation: foundry.utils.randomID(), waiting, owed: [] } } } });
}

export function registerPerceptions() {
  Hooks.on("preUpdateScene", onPreActivate);
  Hooks.on("updateScene", (scene, changes) => {
    if (changes.active === true && isActiveGM()) void inOrder(async () => { await sweep({ activating: true }); await settle(scene); });
  });

  // The board moved on: somebody's token was placed, or there may be a square or a light now.
  const again = foundry.utils.debounce(() => {
    const scene = game.scenes.active;
    if (scene && isActiveGM()) void inOrder(() => settle(scene));
  }, 1000);
  const changed = document => {
    const scene = document.documentName === "Scene" ? document : document.parent;
    const { waiting, owed } = stateOf(scene);
    if (scene?.active && isActiveGM() && waiting.length + owed.length) again();
  };
  for (const hook of ["createToken", "updateToken", "deleteToken", "createAmbientLight", "updateAmbientLight", "updateWall", "deleteWall"]) Hooks.on(hook, changed);
  Hooks.on("updateScene", (scene, changes) => { if (changes.environment || "tokenVision" in changes) changed(scene); });

  Hooks.once("ready", () => { if (isActiveGM()) void inOrder(async () => { await sweep(); await settle(game.scenes.active); }); });

  // It cannot join a fight.
  Hooks.on("preCreateCombatant", combatant => {
    if (!perceptionOf(combatant.token)) return;
    ui.notifications.warn(t("AZEROTH.Perception.NoFight"));
    return false;
  });

  // **Clear false perceptions**, on a scene's right click in the navigation bar and in the directory.
  Hooks.on("getSceneContextOptions", (app, options) => {
    const sceneOf = li => game.scenes.get(li.dataset.sceneId ?? li.dataset.entryId);
    options.push({
      label: "AZEROTH.Perception.Clear",
      icon: "fa-solid fa-eye-slash",
      visible: li => game.user.isGM && perceptionsOn(sceneOf(li)).length > 0,
      onClick: (event, li) => clearPerceptions(sceneOf(li))
    });
  });
}
