/**
 * **FALSE PERCEPTIONS** (the immersion plan's Phase 5). When a scene is activated, a character past a
 * corruption threshold may be shown one thing that is not there. That character's player and the GM see
 * it, and nobody else does.
 *
 * This module is the law: who is rolled, the odds, the table, whose double is drawn, and where a thing
 * may stand. The writes are `effects/perceptions.mjs` and the drawing is `canvas/perceptions.mjs`.
 *
 * Fel shows something that offers and Undeath something that waits, and both keep to people and things a
 * village has: no demon and no walking corpse is on either row. The Void shows something that is there.
 */

import { AZEROTH } from "../config.mjs";
import { voicesFor, pickOne } from "./corruption-voices.mjs";
import { judgesTargets, rangeInText } from "./range.mjs";

const NS = "azeroth-rpg";
/** The token flag that makes a token a false perception: who sees it, what it is, and which activation put it there. */
export const PERCEPTION_FLAG = "perception";
/** The scene flag: whether the roll may place one here, and what the last activation still owes. */
export const PERCEPTIONS_FLAG = "perceptions";

const ART = "systems/azeroth-rpg/assets/art/perceptions";

/**
 * **THE CHANCE, in the hundred, at each threshold.** MY READING: the plan prints these as its own reading.
 * The Fel and the Undeath are the subtler tracks (*"fel and undeath should be more subtle"*).
 */
export const CHANCES = Object.freeze({
  fel: Object.freeze({ 5: 15, 10: 25, 15: 35 }),
  undeath: Object.freeze({ 5: 15, 10: 25, 15: 35 }),
  void: Object.freeze({ 5: 20, 10: 40, 15: 60 })
});

/** How far from the character a thing stands, in feet: nearest and farthest. */
export const DISTANCES = Object.freeze({
  fel: Object.freeze([40, 60]),
  undeath: Object.freeze([40, 60]),
  void: Object.freeze([20, 60])
});

/** The tracks whose things fade in while the player looks elsewhere. The Void's simply stands there. */
export const SUBTLE_TRACKS = Object.freeze(["fel", "undeath"]);

/** The slight grey laid over a villager or a double the Undeath shows: Foundry's own token tint. */
export const GREY_TINT = "#c2c7c4";

/**
 * **EVERY THING THE TABLE CAN SHOW.**
 *
 * - `entry`: a creature of the bestiary, by the name of its pack entry; the token takes its art and size;
 * - `art`: a picture of the system's own, with its size in squares;
 * - `double`: a copy of a player character's token, `self` or `ally`.
 *
 * `stance` is the colour its border takes on hover: `neutral` for what only watches or lies there, and
 * `hostile` for the Void's creatures. A double takes the colour of the character it copies.
 * A creature shows its name where the pack's own entry does, and `named: false` things show none. `ownName` shows
 * the name of the character who sees it.
 */
export const PIECES = Object.freeze({
  villager: { entry: "Pyrewood Villager", stance: "neutral" },
  guard: { entry: "Town Guard", stance: "neutral" },
  hoofprints: { art: `${ART}/hoofprints.webp`, width: 1, height: 2, stance: "neutral", named: false },
  stranger: { art: `${ART}/stranger.webp`, width: 1, height: 1, stance: "neutral" },
  strangerHorned: { art: `${ART}/stranger-horned.webp`, width: 1, height: 1, stance: "neutral" },
  ownDouble: { double: "self" },
  bird: { entry: "Carrion Bird", stance: "neutral", named: false },
  bowl: { art: `${ART}/bowl.webp`, width: 0.5, height: 0.5, stance: "neutral", named: false },
  greyVillager: { entry: "Lordaeron Refugee", stance: "neutral", grey: true },
  grave: { art: `${ART}/grave.webp`, width: 1, height: 2, stance: "neutral", named: false },
  greyDouble: { double: "ally", grey: true },
  headstone: { art: `${ART}/headstone.webp`, width: 1, height: 2, stance: "neutral", ownName: true },
  voidwalker: { entry: "Voidwalker", stance: "hostile" },
  shade: { entry: "Shade", stance: "hostile" },
  acolyte: { entry: "Twilight Acolyte", stance: "hostile" },
  allyDouble: { double: "ally" },
  mindslayer: { entry: "Qiraji Mindslayer", stance: "hostile" },
  brainwasher: { entry: "Qiraji Brainwasher", stance: "hostile" }
});

/** What each track shows at the highest threshold a character has crossed. One of the row is drawn, each as likely. */
export const TABLE = Object.freeze({
  fel: Object.freeze({
    5: Object.freeze(["villager", "guard", "hoofprints"]),
    10: Object.freeze(["stranger"]),
    15: Object.freeze(["strangerHorned", "ownDouble"])
  }),
  undeath: Object.freeze({
    5: Object.freeze(["bird", "bowl"]),
    10: Object.freeze(["greyVillager", "grave"]),
    15: Object.freeze(["greyDouble", "headstone"])
  }),
  void: Object.freeze({
    5: Object.freeze(["voidwalker", "shade"]),
    10: Object.freeze(["acolyte", "allyDouble"]),
    15: Object.freeze(["mindslayer", "brainwasher", "allyDouble"])
  })
});

/** The tracks in config's order, each with every piece its rows hold, once. What the GM's window lists. */
export function piecesByTrack() {
  return Object.keys(AZEROTH.corruptionTracks).filter(track => TABLE[track]).map(track => ({
    track, keys: [...new Set(Object.values(TABLE[track]).flat())]
  }));
}

/** The track a piece belongs to, or null. */
export function trackOfPiece(key) {
  return piecesByTrack().find(row => row.keys.includes(key))?.track ?? null;
}

/**
 * **A RANDOM NUMBER THAT IS THE SAME FOR THE SAME WORDS** (FNV-1a into mulberry32), so a character's roll
 * at one activation comes out the same in every tab the GM has open.
 * @param {string} words
 * @returns {() => number}  each call in [0, 1)
 */
export function seededRandom(words) {
  let h = 0x811c9dc5;
  for (const ch of String(words)) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let x = Math.imul(h ^ (h >>> 15), 1 | h);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** The id of the token one activation shows one character: the same in every tab, so it is made once. */
export function perceptionId(activation, actorId) {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const random = seededRandom(`${activation}:${actorId}:token`);
  return Array.from({ length: 16 }, () => letters[Math.floor(random() * letters.length)]).join("");
}

/** Whether this creature is one the roll asks: a player's character, past a threshold on some track. */
export function isRolled({ type, hasPlayerOwner, corruption }) {
  return type === "character" && hasPlayerOwner === true && voicesFor(corruption).length > 0;
}

/**
 * **ONE CHARACTER'S ROLL.** Past a threshold on two tracks, the track is drawn first and only its chance is
 * rolled. A double of an ally needs another player character: with none, the row's other things are drawn.
 *
 * @param {{corruption: object, allies?: number, random: () => number}} o
 * @returns {{track: string, threshold: number, key: string}|null}  null is a miss
 */
export function rollPerception({ corruption, allies = 0, random }) {
  const voice = pickOne(voicesFor(corruption), random);
  if (!voice) return null;
  const chance = CHANCES[voice.track]?.[voice.threshold] ?? 0;
  if (!(random() * 100 < chance)) return null;
  const key = pickOne((TABLE[voice.track]?.[voice.threshold] ?? []).filter(k => PIECES[k].double !== "ally" || allies > 0), random);
  return key ? { track: voice.track, threshold: voice.threshold, key } : null;
}

/* -------------------------------------------- */
/*  Who sees it                                  */
/* -------------------------------------------- */

/**
 * The users a perception is shown to besides the GM: those who play the character as their own, else its
 * owners. MY READING: a player who may open a friend's sheet is not that character.
 *
 * @param {string|null} actorId
 * @param {Array<{id: string, isGM: boolean, characterId: string|null, owns: boolean}>} users
 * @returns {string[]}
 */
export function seersOf(actorId, users = []) {
  if (!actorId) return [];
  const players = users.filter(u => !u.isGM);
  const own = players.filter(u => u.characterId === actorId);
  return (own.length ? own : players.filter(u => u.owns)).map(u => u.id);
}

/* -------------------------------------------- */
/*  Where it stands                              */
/* -------------------------------------------- */

const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Whether a wall's segment touches a rectangle. */
export function wallInRect([ax, ay, bx, by], { x, y, width, height }) {
  // Liang and Barsky's clip: the part of the segment inside each pair of sides, narrowed until none is left.
  let t0 = 0;
  let t1 = 1;
  for (const [d, low, high] of [[bx - ax, x - ax, x + width - ax], [by - ay, y - ay, y + height - ay]]) {
    if (d === 0) {
      if (low > 0 || high < 0) return false;
      continue;
    }
    const [near, far] = d > 0 ? [low / d, high / d] : [high / d, low / d];
    t0 = Math.max(t0, near);
    t1 = Math.min(t1, far);
    if (t0 > t1) return false;
  }
  return true;
}

/**
 * **WHETHER A THING MAY STAND ON A RECTANGLE OF THE BOARD**: inside the scene, on nobody, and with no wall
 * through it. A wall along its edge is a wall it stands against, so the rectangle is read a little inside.
 */
export function clearGround(rect, { bounds, tokens = [], walls = [] }) {
  if (rect.x < bounds.x || rect.y < bounds.y || rect.x + rect.width > bounds.x + bounds.width || rect.y + rect.height > bounds.y + bounds.height) return false;
  const inside = { x: rect.x + 2, y: rect.y + 2, width: Math.max(rect.width - 4, 1), height: Math.max(rect.height - 4, 1) };
  if (tokens.some(t => overlaps(inside, t))) return false;
  return !walls.some(c => wallInRect(c, inside));
}

/**
 * **WHETHER THE CHARACTER COULD SEE A THING THERE.** The walls are asked apart from this. A scene with no token
 * vision shows everything. On one with it, the spot must be inside the token's own sight, or lit: by the
 * scene's light, where the scene is not too dark for it, or by a light whose reach covers it.
 *
 * @param {{tokenVision: boolean, sighted: boolean, sightFeet: number, feet: number, global: boolean, lit: boolean}} o
 */
export function canBeSeenAt({ tokenVision, sighted, sightFeet, feet, global, lit }) {
  if (!tokenVision) return true;
  if (!sighted) return false;
  return feet <= (sightFeet === null ? Infinity : sightFeet) || global || lit;
}

/** One rectangle of those that pass, each as likely, or null where none does. */
export function pickSpot(spots, passes, random) {
  const left = [...spots];
  while (left.length) {
    const i = Math.min(left.length - 1, Math.floor(random() * left.length));
    const [spot] = left.splice(i, 1);
    if (passes(spot)) return spot;
  }
  return null;
}

/* -------------------------------------------- */
/*  Fading in                                    */
/* -------------------------------------------- */

/** How long a subtle thing takes to be there, how long it waits for the player to look elsewhere, and how often it is asked. */
export const FADE = Object.freeze({ overMs: 8000, waitMs: 30000, everyMs: 100 });

/** Whether a point of the screen is outside its middle half, where the player is taken to be looking. */
export function isAside({ x, y }, { width, height }) {
  return x < width / 4 || x > width * 3 / 4 || y < height / 4 || y > height * 3 / 4;
}

/**
 * One look at a fading thing. It starts once it is out of the middle of the screen, or once it has waited long
 * enough, and then goes on whatever the player does.
 * @param {{since: number, begun: number|null}} row
 * @returns {{begun: number|null, share: number}}  share is 0 (not there) to 1 (there)
 */
export function fadeStep({ since, begun }, { now, aside }) {
  const from = begun ?? (aside || now - since >= FADE.waitMs ? now : null);
  return { begun: from, share: from === null ? 0 : Math.min((now - from) / FADE.overMs, 1) };
}

/* -------------------------------------------- */
/*  A hold on what is not there                  */
/* -------------------------------------------- */

/** Whether a spell's Target line asks for a creature to be named, so a cast at one that is not there is refused. */
export const spellNamesCreature = line => judgesTargets(line)
  && /\b(creatures?|targets?|all(?:y|ies)|enem(?:y|ies)|demons?|elementals?|undead|humanoids?|corpses?)\b/i.test(line);

/** Whether a feature's, an ability's or a Signature's words name the creature it is used on. */
export const textNamesCreature = text => rangeInText(text)?.kind === "target";

/* -------------------------------------------- */
/*  What the scene remembers                     */
/* -------------------------------------------- */

/** The scene flag as it is read: placing is allowed unless a GM turned it off, and an odd shape owes nothing. */
export function perceptionsState(flag) {
  const list = value => (Array.isArray(value) ? value : []);
  return {
    allowed: flag?.allowed !== false,
    activation: typeof flag?.activation === "string" ? flag.activation : null,
    waiting: list(flag?.waiting).filter(id => typeof id === "string"),
    owed: list(flag?.owed).filter(row => row && typeof row.actorId === "string" && PIECES[row.key])
  };
}

/**
 * The flag of a false perception, or null for any other token. Takes a document or its data. **A token with an
 * actor is a creature that is there**, whatever flag it carries: a GM who sets a Represented Actor on one, or
 * makes a prototype of one, has made it real, and nothing here hides it or takes it away.
 */
export function perceptionOf(token) {
  if (token?.actorId) return null;
  const flag = token?.flags?.[NS]?.[PERCEPTION_FLAG];
  return flag && typeof flag === "object" ? flag : null;
}

/**
 * **WHETHER A FALSE PERCEPTION GOES.** At an activation, everything on every other scene does, and so does what
 * an earlier roll put on the scene now activated. MY READING: a thing the GM placed there by hand beforehand was
 * meant for that scene, so it stays. At a world's load the GM's own placings stay wherever they are.
 * A copy, made when a scene is duplicated, always goes.
 *
 * @param {{sceneId: string, activeId: string|null, activation: string|null, flag: object, activating?: boolean}} o
 */
export function hasEnded({ sceneId, activeId, activation, flag, activating = false }) {
  if (flag.sceneId !== sceneId) return true;
  if (flag.source === "gm") return activating && sceneId !== activeId;
  return sceneId !== activeId || flag.activation !== activation;
}
