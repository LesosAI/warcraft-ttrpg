/**
 * THE ONE DOOR FOR AN INTERFACE SOUND (the immersion plan's Phase 3). `rules/ui-sounds.mjs` says which
 * sounds there are and which plays; this plays it, for this user alone.
 *
 * - **Core's Interface channel** (14.367 `audio/helper.mjs#play`, `channel: "interface"`, no socket),
 *   so the Interface volume slider governs it. The user's own setting turns the set off.
 * - **The file is fetched and decoded here**, and handed to core in its buffer cache. Core's own
 *   `Sound#load` logs a console error for a file it cannot read; here a missing file, or one that will
 *   not decode, is remembered and that key stays silent until the page is loaded again. A request the
 *   network dropped is made again at the next play.
 * - **Nothing before the first press**: until core unlocks its audio context a sound is dropped, never
 *   queued to burst out later.
 *
 * A test swaps the player for `testing/ui-sound-recorder.mjs` through `setSounder`.
 */

import {
  ACT_MS, OPEN_MS, actedWithin, changed, coinKey, hearsCoin, itemKey, maySound
} from "../rules/ui-sounds.mjs";
import { newestPlayerRequestAt } from "./player-requests.mjs";

/** The client setting that turns the set on or off for this user (`settings.mjs`). */
export const UI_SOUNDS_SETTING = "interfaceSounds";

/** On an actor's write: its coin moves in silence (the creator, the settle of an offer). */
export const QUIET_COIN = "azerothQuietCoin";

/** On an actor's write: what each purse held before it, and whether a player's request made it, by actor id. */
const COIN_WAS = "azerothCoinWas";

const FOLDER = "systems/azeroth-rpg/assets/audio/ui/";

/** Every file sits at one loudness, so one volume serves the set; the slider does the rest. */
const VOLUME = 0.8;

const now = () => performance.now();

/* -------------------------------------------- */
/*  The player                                   */
/* -------------------------------------------- */

export class CorePlayer {
  /** key -> a promise of its AudioBuffer, or of null where the file could not be read. */
  #buffers = new Map();

  ready() {
    return Boolean(game.audio && !game.audio.locked && game.audio.interface);
  }

  play(key) {
    const src = `${FOLDER}${key}.wav`;
    return this.#buffer(key, src).then(buffer => {
      if (!buffer) return null;
      // Core drops the oldest buffers when its cache fills: this one is put back.
      if (!game.audio.buffers.getBuffer(src)) game.audio.buffers.setBuffer(src, buffer);
      return foundry.audio.AudioHelper.play({ src, volume: VOLUME, channel: "interface", loop: false }, false);
    }).catch(() => null);
  }

  #buffer(key, src) {
    if (!this.#buffers.has(key)) this.#buffers.set(key, this.#load(key, src));
    return this.#buffers.get(key);
  }

  async #load(key, src) {
    let bytes;
    try {
      const response = await fetch(foundry.utils.getRoute(src));
      bytes = response.ok ? await response.arrayBuffer() : null;
    } catch {
      // The network failed, not the file: the next play asks again.
      this.#buffers.delete(key);
      return null;
    }
    try {
      return bytes && await game.audio.interface.decodeAudioData(bytes);
    } catch {
      return null;
    }
  }
}

let player = new CorePlayer();
let last = new Map();

/** Swap the player, and answer the one that stood: a batch hands in a recorder and puts this back. */
export function setSounder(next) {
  const previous = player;
  player = next ?? new CorePlayer();
  last = new Map();
  return previous;
}

function switchedOn() {
  try {
    return game.settings.get("azeroth-rpg", UI_SOUNDS_SETTING) !== false;
  } catch {
    return false;
  }
}

/**
 * Play one of `UI_SOUNDS` for this user. Answers whether it was asked of the player.
 *
 * @param {string|null} key
 */
export function playUI(key) {
  const at = now();
  if (!maySound({ key, on: switchedOn(), ready: player.ready(), last: last.get(key) ?? null, now: at })) return false;
  last.set(key, at);
  try {
    void Promise.resolve(player.play(key)).catch(() => {});
  } catch (err) {
    console.warn("azeroth-rpg | interface sound", err);
  }
  return true;
}

/* -------------------------------------------- */
/*  What this user just did                      */
/* -------------------------------------------- */

/** When this user last pressed, dropped or typed anything, here or in a sheet in its own window. */
let acted = null;

const PRESSES = ["pointerdown", "click", "dblclick", "contextmenu", "keydown", "change", "dragstart", "drop"];

const onPress = () => { acted = now(); };

/** One function and one phase: the browser drops a second registration on the same window. */
const listenIn = win => { for (const type of PRESSES) win.addEventListener(type, onPress, { capture: true, passive: true }); };

/**
 * Is this client working for a player and not for its own user? A request waiting on a dialog does not
 * silence a GM who has pressed something since it came.
 */
function forAPlayer() {
  const since = newestPlayerRequestAt();
  return since !== null && (acted === null || acted < since);
}

/**
 * A window that opens or closes: heard where this user pressed something for it. A sheet core shuts
 * because another client deleted its actor is silent, and so is a window that opens itself at login.
 *
 * @param {string} key
 * @param {{opens?: boolean}} [options]
 */
export function playWindow(key, { opens = false } = {}) {
  return actedWithin(acted, now(), opens ? OPEN_MS : ACT_MS) ? playUI(key) : false;
}

/* -------------------------------------------- */
/*  Refusals                                     */
/* -------------------------------------------- */

/** How many refusals this user has been shown, so a door can tell one stood in its way. */
let refusals = 0;

/**
 * The refusals' one seam. The system refuses through some eighteen hundred separate
 * `ui.notifications.warn` calls, so the notifier itself is what hears them all: a WARNING shown to
 * this user within `ACT_MS` of their own press. A GM's client answering a player's request is not the
 * GM being refused (`forAPlayer`).
 */
function withRefusals(Notifier) {
  return class AzerothNotifications extends Notifier {
    notify(message, type, options) {
      const shown = super.notify(message, type, options);
      if (type === "warning" && actedWithin(acted, now()) && !forAPlayer()) {
        refusals += 1;
        playUI("refused");
      }
      return shown;
    }
  };
}

/* -------------------------------------------- */
/*  Things                                       */
/* -------------------------------------------- */

/** A thing is picked up: the start of a drag. */
export const playPickUp = item => playUI(itemKey(item, "up"));

/**
 * Do `work` to a thing and play its one sound if something changed: `down` for put down or put on,
 * `up` for taken off. A refusal said on the way has made its own sound, and that is the only one.
 *
 * @param {Item} item
 * @param {"up"|"down"} way
 * @param {() => Promise<any>} work   answers what it wrote; empty or null is nothing
 */
export async function itemSound(item, way, work) {
  // Read first: a thing poured into another stack is gone when the work is done.
  const key = itemKey(item, way);
  const before = refusals;
  const result = await work();
  if (key && refusals === before && changed(result)) playUI(key);
  return result;
}

/* -------------------------------------------- */
/*  Coin                                         */
/* -------------------------------------------- */

function coinBefore(actor, changes, options) {
  // An unlinked token's own copy of an actor holds nobody's purse.
  if (actor.isToken || actor.type !== "character" || !foundry.utils.hasProperty(changes, "system.coin")) return;
  options[COIN_WAS] = {
    ...options[COIN_WAS],
    [actor.id]: { coin: Number(actor._source.system.coin) || 0, asked: forAPlayer() }
  };
}

function coinAfter(actor, changes, options, userId) {
  const was = options[COIN_WAS]?.[actor.id];
  if (!was || options[QUIET_COIN]) return;
  const heard = hearsCoin({
    gm: game.user.isGM,
    own: game.user.character?.id === actor.id,
    others: game.users.some(u => !u.isSelf && !u.isGM && u.character?.id === actor.id),
    owner: actor.isOwner,
    // A player's request the GM's client answers is not the GM's own act.
    mine: userId === game.user.id && !was.asked,
    open: Boolean(actor.sheet?.rendered)
  });
  if (heard) playUI(coinKey(was.coin, Number(actor._source.system.coin) || 0));
}

/* -------------------------------------------- */

/** Called once at `init`, before core builds its notifier. */
export function registerUISounds() {
  listenIn(window);
  Hooks.on("openDetachedWindow", (id, win) => listenIn(win));
  CONFIG.ui.notifications = withRefusals(CONFIG.ui.notifications);
  Hooks.on("preUpdateActor", coinBefore);
  Hooks.on("updateActor", coinAfter);
}
