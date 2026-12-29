/**
 * THE PARTY LEVELS: the GM's one door for it (02 §9: *granted, and the whole party at once*).
 *
 * `applications/party-level.mjs` hands it the characters ticked. Each is raised through
 * `AzerothActor#setLevel`, its class features are waited for, and what it gained is read off the
 * character itself, before and after. Then one public card goes up for all of them, and every client
 * plays the moment from that card: the banner and the fanfare (`applications/level-banner.mjs`) and the
 * light on the map (`animation/records.mjs`). A level changed on a sheet posts no card and stays quiet.
 */

import { LEVEL_UP_CARD, levelFacts, levelGains, levelRefusal } from "../rules/level-gains.mjs";
import { racialPicksFor, talentPointsHeld } from "../rules/talents.mjs";
import { gainWords } from "../helpers/level-words.mjs";

const NS = "azeroth-rpg";
const CARD_TEMPLATE = "systems/azeroth-rpg/templates/chat/level-card.hbs";

/** One party level at a time on this client: a second press while one runs raises nobody. */
let running = false;

/** What `levelRefusal` reads off a character. */
export function levelStanding(actor) {
  return { level: actor.system?.level ?? 1, hasClass: (actor.system?.classes ?? []).length > 0 };
}

/** One character as it stands, for the comparison. */
function readFacts(actor) {
  const s = actor.system;
  const items = actor.items;
  return levelFacts({
    level: s.level, tier: s.tier, proficiency: s.proficiency, health: s.health?.max,
    talentPoints: talentPointsHeld(s.level, actor.getFlag(NS, "talentPoints")),
    // A racial talent needs a race to take it from.
    racialTalents: items.some(i => i.type === "race") ? racialPicksFor(s.level) : 0,
    pools: actor.poolSnapshot(),
    features: items.filter(i => i.type === "feature").map(i => {
      const { classId, talentId } = i.getFlag(NS, "feature") ?? {};
      return { classId, talentId, name: i.name, by: items.get(classId)?.name, level: i.system.level };
    })
  });
}

/** Why a character did not go up, read off where it stands now: nothing moved, somebody else moved it, or it is gone. */
function whyNot(actor, from) {
  if (!game.actors.has(actor.id)) return "gone";
  return levelStanding(actor).level === from ? "failed" : "moved";
}

/**
 * Raise one character one level.
 * @returns {Promise<{row: object}|{reason: string}>}  what it gained, or why it did not go up
 */
async function raise(actor, from) {
  // Whatever the character was already owed lands first, so the level is not credited with it.
  await actor.syncClassFeatures();
  // That took time, so the character is judged again as it stands.
  const reason = levelRefusal(levelStanding(actor), from);
  if (reason) return { reason };
  const before = readFacts(actor);
  // The level itself says whether it was given: a refused write answers nothing, and one that landed can still throw.
  try {
    await actor.setLevel(from + 1);
  } catch (err) {
    console.warn(`${NS} | raising ${actor.name} answered with an error`, err);
  }
  if (!game.actors.has(actor.id) || levelStanding(actor).level !== from + 1) return { reason: whyNot(actor, from) };
  // `setLevel` starts this and does not wait for it. It answers nothing where it failed.
  const synced = await actor.syncClassFeatures().catch(() => null);
  return {
    row: {
      uuid: actor.uuid, name: actor.name, img: actor.img,
      gains: levelGains(before, readFacts(actor)),
      incomplete: !synced
    }
  };
}

/** The one public card, or nothing where it was refused. */
async function postCard(rows) {
  const content = await foundry.applications.handlebars.renderTemplate(CARD_TEMPLATE, {
    rows: rows.map(r => ({ ...r, ...gainWords(r.gains) }))
  });
  return ChatMessage.create({
    speaker: { alias: game.i18n.localize("AZEROTH.LevelUp.Speaker") },
    content, flags: { [NS]: { kind: LEVEL_UP_CARD, rows } }
  });
}

/**
 * Raise each of these characters one level and tell the table.
 *
 * A card that cannot be posted is said in words, and the levels stand.
 *
 * @param {{id: string, from: number, name?: string}[]} picks  each with the level the GM was shown
 * @returns {Promise<{raised: object[], refused: {id: string, name: string, reason: string}[]}|null>}  null where this
 *   user is no GM or a party level is already running
 */
export async function levelParty(picks = []) {
  if (!game.user?.isGM || running) return null;
  running = true;
  const raised = [];
  const refused = [];
  try {
    for (const { id, from, name = id } of picks) {
      const actor = game.actors.get(id);
      if (!actor) {
        refused.push({ id, name, reason: "gone" });
        continue;
      }
      let reason = levelRefusal(levelStanding(actor), from);
      if (!reason) {
        try {
          const out = await raise(actor, from);
          if (out.row) raised.push(out.row);
          reason = out.reason ?? null;
        } catch (err) {
          console.warn(`${NS} | could not level ${actor.name}`, err);
          reason = whyNot(actor, from);
        }
      }
      if (reason) refused.push({ id, name: actor.name, reason });
    }
    if (raised.length) {
      const card = await postCard(raised).catch(err => { console.warn(`${NS} | no party level card`, err); });
      if (!card) ui.notifications.warn(game.i18n.localize("AZEROTH.LevelUp.NoCard"));
    }
  } finally {
    running = false;
  }
  return { raised, refused };
}
