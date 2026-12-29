/**
 * **THE TIME OF DAY BESIDE THE SCENE CONTROLS** (D-2590): a sun or a moon, the hour and the part of
 * the day, on every client that is looking at a scene that follows the clock, and nowhere else.
 *
 * It stands beside core's `#scene-controls`, never inside it: core replaces that element's parts on
 * every render. The words say what the icon says, so the picture is never the only carrier.
 */

import { dayNow, sceneClock } from "../effects/daylight.mjs";

const ID = "azeroth-daylight-dial";

export function refreshDial() {
  const scene = canvas?.scene ?? null;
  const clock = sceneClock(scene);
  let dial = document.getElementById(ID);
  if (!scene || !clock.follows) return void dial?.remove();
  const controls = document.getElementById("scene-controls");
  if (!controls) return;
  if (!dial) {
    dial = document.createElement("div");
    dial.id = ID;
    dial.append(document.createElement("i"), document.createElement("span"), document.createElement("span"));
    const [icon, time, phase] = dial.children;
    icon.inert = true;
    time.className = "azeroth-dial-time";
    phase.className = "azeroth-dial-phase";
  }
  if (dial.previousElementSibling !== controls) controls.after(dial);
  const { time, phase, sun } = dayNow();
  const [icon, timeEl, phaseEl] = dial.children;
  icon.className = `fa-solid ${sun ? "fa-sun" : "fa-moon"}`;
  dial.classList.toggle("is-night", !sun);
  timeEl.textContent = time;
  phaseEl.textContent = phase;
  // The hold is the GM's business: a player is told the time and nothing about who set the light.
  const held = clock.held && game.user?.isGM === true;
  dial.dataset.tooltip = game.i18n.localize(held ? "AZEROTH.Daylight.Dial.Held" : "AZEROTH.Daylight.Dial.Tip");
  dial.dataset.tooltipDirection = "RIGHT";
}

export function registerDaylightDial() {
  for (const event of ["ready", "canvasReady", "canvasTearDown", "updateWorldTime", "renderSceneControls"]) Hooks.on(event, () => refreshDial());
  Hooks.on("updateScene", scene => { if (scene === canvas?.scene) refreshDial(); });
}
