/**
 * **A SCENE THAT FOLLOWS THE WORLD'S CLOCK** (D-2589, D-2590). `rules/daylight.mjs` is the law.
 *
 * The active GM's client is the one writer. It runs one pass over the world's scenes when the clock
 * moves, when a scene is activated, ticked, resumed or unlocked, and as the world loads, and writes a
 * scene's darkness only where the step is worth it.
 *
 * Core does the fading (14.367, verified on disk): `Scene#_onUpdate` reads the `animateDarkness`
 * option, animates `canvas.effects` on every client viewing the scene and returns before it
 * initializes the environment again. So the darkness travels in a write of its own, and the first
 * tick's Global Illumination in another. Core deletes a darkness from an update to a locked scene.
 *
 * `preUpdateScene` fires on the client that asks and receives the whole form, undiffed, so what a
 * hand on the darkness means is judged there and rides the same update. The clock's own writes carry
 * `CLOCK_WRITE` and are never judged.
 */

import { AZEROTH } from "../config.mjs";
import { sceneInWorld } from "../canvas/in-world.mjs";
import {
  FADE_MS, clockDrives, clockOf, darknessAt, firstLight, isDark, judgeSceneUpdate, needsWrite, phaseOf, secondsOfDay, sunIsUp
} from "../rules/daylight.mjs";

const NS = "azeroth-rpg";

/** The scene flag, and the option the clock's own writes carry. */
export const CLOCK_FLAG = "clock";
export const CLOCK_WRITE = "azerothDaylight";

const flagOf = scene => scene?.flags?.[NS]?.[CLOCK_FLAG] ?? null;
/** The STORED environment: the prepared one holds the value core is animating through. */
const envOf = scene => scene?._source?.environment ?? {};
const lightOf = scene => ({ enabled: envOf(scene).globalLight?.enabled, max: envOf(scene).globalLight?.darkness?.max });

/** The scene's record, clean. */
export const sceneClock = scene => clockOf(flagOf(scene));

/**
 * **IS THE SCENE THIS CLIENT IS LOOKING AT DARK NOW?** Read off the canvas, so it is true of a scene
 * the clock does not drive, one held by hand, a preview and the middle of a fade alike. Core fires
 * `darknessChange` on `canvas.environment` at every step (14.367): listen there to ask again.
 */
export const viewedSceneIsDark = () => canvas?.ready === true && isDark(canvas.environment.darknessLevel);

/** The calendar's own hours, as `rules/daylight.mjs#secondsOfDay` takes them. */
function timeNow(worldTime = game.time.worldTime) {
  const calendar = game.time.calendar;
  return { time: calendar.timeToComponents(worldTime), days: calendar.days };
}

/** A moment of the world's clock as `19:40`, off the calendar. */
export function clockWords(worldTime = game.time.worldTime) {
  const { time } = timeNow(worldTime);
  return [time.hour, time.minute].map(n => String(n).padStart(2, "0")).join(":");
}

/** What the dial draws: the time, the part of the day in words, and whether the sun is up. */
export function dayNow() {
  const { time, days } = timeNow();
  const seconds = secondsOfDay(time, days);
  return { time: clockWords(), phase: game.i18n.localize(AZEROTH.dayPhases[phaseOf(seconds)]), sun: sunIsUp(seconds) };
}

/** Every scene brought into step with the clock, by the active GM's client alone. */
async function reconcile() {
  if (!game.user?.isActiveGM) return;
  const { time, days } = timeNow();
  const next = darknessAt(secondsOfDay(time, days));
  const following = () => game.scenes.filter(scene => sceneClock(scene).follows && sceneInWorld(scene));
  // A scene made or imported with the box already ticked was never lit by a tick.
  const lights = following().filter(scene => !sceneClock(scene).lit).map(scene => {
    const { enabled, max } = firstLight(lightOf(scene));
    return { _id: scene.id, environment: { globalLight: { enabled, darkness: { max } } }, flags: { [NS]: { [CLOCK_FLAG]: { lit: true } } } };
  });
  // `render: false` keeps an open Scene Configuration from losing what the GM has typed in it.
  if (lights.length) await Scene.updateDocuments(lights, { [CLOCK_WRITE]: true, render: false });
  // Judged once the light has landed: a scene held, locked or deleted during that write is left alone.
  const darks = following()
    .filter(scene => clockDrives(sceneClock(scene), { locked: envOf(scene).darknessLock === true }) && needsWrite(envOf(scene).darknessLevel, next))
    .map(scene => ({ _id: scene.id, environment: { darknessLevel: next } }));
  if (darks.length) await Scene.updateDocuments(darks, { [CLOCK_WRITE]: true, render: false, animateDarkness: FADE_MS });
}

let running = null;
let owed = false;

/** One pass at a time; a clock that moves during one is read again by the next. */
export function syncDaylight() {
  owed = true;
  running ??= (async () => {
    try {
      while (owed) {
        owed = false;
        await reconcile();
      }
    } catch (error) {
      console.warn("azeroth-rpg | The scenes that follow the clock were not brought up to date.", error);
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Hand a held scene back to the clock. */
export async function resumeClock(scene) {
  if (!scene?.isOwner || !sceneClock(scene).held) return null;
  return scene.update({ flags: { [NS]: { [CLOCK_FLAG]: { held: false } } } }, { render: false });
}

/** Judge an update before it is sent, and write what follows from it into the same update. */
function onPreUpdateScene(scene, changes, options) {
  if (options?.[CLOCK_WRITE]) return;
  const env = changes.environment ?? {};
  const asked = {};
  const flag = changes.flags?.[NS]?.[CLOCK_FLAG];
  if (flag && typeof flag === "object") asked.clock = flag;
  if (Number.isFinite(env.darknessLevel)) asked.darkness = env.darknessLevel;
  if (typeof env.darknessLock === "boolean") asked.locks = env.darknessLock;
  asked.light = {};
  if (typeof env.globalLight?.enabled === "boolean") asked.light.enabled = env.globalLight.enabled;
  if (Number.isFinite(env.globalLight?.darkness?.max)) asked.light.max = env.globalLight.darkness.max;

  const judged = judgeSceneUpdate({ clock: flagOf(scene), darkness: envOf(scene).darknessLevel, light: lightOf(scene), changes: asked });
  if (judged.dropDarkness) delete changes.environment.darknessLevel;
  if (judged.clock) foundry.utils.mergeObject(changes, { flags: { [NS]: { [CLOCK_FLAG]: judged.clock } } });
  if (judged.light) {
    const { enabled, max } = judged.light;
    if (enabled !== undefined) foundry.utils.setProperty(changes, "environment.globalLight.enabled", enabled);
    if (max !== undefined) foundry.utils.setProperty(changes, "environment.globalLight.darkness.max", max);
  }
}

export function registerDaylightHooks() {
  Hooks.on("preUpdateScene", onPreUpdateScene);
  Hooks.on("updateWorldTime", () => { void syncDaylight(); });
  Hooks.on("createScene", scene => { if (sceneClock(scene).follows) void syncDaylight(); });
  Hooks.on("updateScene", (scene, changes, options) => {
    if (options?.[CLOCK_WRITE] || !sceneClock(scene).follows) return;
    if (changes.flags?.[NS]?.[CLOCK_FLAG] || changes.active === true || changes.environment?.darknessLock === false) void syncDaylight();
  });
  Hooks.once("ready", () => { void syncDaylight(); });
}
