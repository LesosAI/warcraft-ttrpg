/**
 * THE MOMENT A CHARACTER LEVELS, on the player's own screen: a gold banner for six seconds and the
 * fanfare, once, from the party card (`effects/level-up.mjs`).
 *
 * It has its own listener on the card because the animation layer goes quiet with Sequencer off, with
 * no board, or for a user who asked for stillness, and none of those should cost a player the news. A
 * user who asked for stillness gets the banner without its movement.
 *
 * It stands on the page, outside every window: it takes no focus and stops no work, and a click puts it
 * away.
 */

import { bannerRows, levelUpRows } from "../rules/level-gains.mjs";
import { gainWords } from "../helpers/level-words.mjs";
import { playUI } from "../helpers/ui-sound.mjs";
import { stillMotion } from "../animation/availability.mjs";

/** How long a banner stands, in milliseconds. */
export const BANNER_MS = 6000;

const BANNER_ID = "azeroth-level-banner";

const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** One character's banner. */
function build(row, { own, still }) {
  const words = gainWords(row.gains);
  const banner = el("div", `azeroth${still ? " is-still" : ""}`);
  banner.id = BANNER_ID;
  banner.dataset.levelActor = row.uuid;
  banner.setAttribute("role", "status");

  const portrait = el("img", "azeroth-level-banner-portrait");
  portrait.src = row.img;
  portrait.alt = "";
  const heading = el("p", "azeroth-level-banner-heading", own
    ? t("AZEROTH.LevelUp.Reached", { n: words.level })
    : t("AZEROTH.LevelUp.ReachedOther", { name: row.name, n: words.level }));

  const gains = el("ul", "azeroth-level-banner-gains");
  for (const n of words.numbers) {
    const li = el("li", "", `${n.label} ${n.from} → `);
    li.append(el("strong", "", n.to));
    gains.append(li);
  }
  for (const pick of words.picks) gains.append(el("li", "", pick));

  banner.append(portrait, heading, gains);
  if (words.features.length) {
    const features = el("p", "azeroth-level-banner-features", `${t("AZEROTH.LevelUp.NewFeatures")} `);
    // Each name stays whole; a line breaks between two.
    words.features.forEach((name, i) => features.append(i ? ", " : "", el("strong", "", name)));
    banner.append(features);
  }
  const open = el("button", "azeroth-level-banner-open", t("AZEROTH.LevelUp.OpenProgress"));
  open.type = "button";
  banner.append(open);
  return banner;
}

/** The banner standing now: its element and how to take it down. */
let standing = null;

/** Show one banner and resolve when it is gone. */
function show(row, options) {
  return new Promise(resolve => {
    const banner = build(row, options);
    let timer = null;
    const down = () => {
      clearTimeout(timer);
      banner.remove();
      if (standing?.banner === banner) standing = null;
      resolve();
    };
    // The pointer and the keyboard each hold it, and the six seconds start again when both have left.
    const held = { pointer: false, focus: false };
    const wait = () => {
      clearTimeout(timer);
      if (!held.pointer && !held.focus) timer = setTimeout(down, BANNER_MS);
    };
    for (const [type, by, on] of [["pointerenter", "pointer", true], ["pointerleave", "pointer", false],
      ["focusin", "focus", true], ["focusout", "focus", false]]) {
      banner.addEventListener(type, () => { held[by] = on; wait(); });
    }
    banner.addEventListener("click", event => {
      const progress = event.target.closest(".azeroth-level-banner-open");
      down();
      if (progress) openProgress(row.uuid);
    });
    standing = { banner, down };
    document.body.append(banner);
    wait();
  });
}

async function openProgress(uuid) {
  const actor = await fromUuid(uuid);
  await actor?.sheet?.render({ force: true, tab: { primary: "progress" } });
  actor?.sheet?.bringToFront?.();
}

/** Which run of banners is current: a newer card ends the older one's. */
let run = 0;

/** Play the moment one chat message holds, for this user. */
export async function onLevelCard(message) {
  const rows = levelUpRows(message);
  if (!rows.length) return;
  playUI("level-up");
  const character = game.user.character?.uuid ?? null;
  const mine = bannerRows(rows, {
    gm: game.user.isGM, character,
    owned: rows.map(r => r.uuid).filter(uuid => fromUuidSync(uuid)?.isOwner)
  });
  const turn = ++run;
  standing?.down();
  for (const row of mine) {
    if (turn !== run) return;
    await show(row, { own: row.uuid === character, still: stillMotion() });
  }
}

export function registerLevelBanner() {
  Hooks.on("createChatMessage", message => { onLevelCard(message); });
}
