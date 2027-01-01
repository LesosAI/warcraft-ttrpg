/**
 * **WHAT 08 §5's ENCHANTMENTS WRITE** (release 0.23.0). `rules/enchantments.mjs` is the law; this is the
 * writing half, each clause through the door that already lays its kind:
 *
 * - Flaming's fire is a counted tick (`effects/ticks.mjs#layTickBy`), Frostbound's lost feet a Speed drop
 *   (`effects/speed-drop.mjs`) or Slowed (`effects/inflict.mjs`), Shadowed's Bane a laid one
 *   (`effects/banes.mjs`). Each asks the active GM's client itself for a creature the striker does not own.
 * - what a blade takes from its wielder (Blessed in a corrupted hand, Thirsting's day) and gives it
 *   (Thirsting's kill), and the Fatigue of Plaguebound's failed Test, is written on the wielder or the creature
 *   tested, by the client that is already writing it.
 *
 * Every line said here is public, so a hidden weapon is *an unidentified item* in it (D-1435).
 */

import { AZEROTH } from "../config.mjs";
import { clausesOf, dayEnd, heldBeyondDisarm, temperedSuit, thirstingHeld } from "../rules/enchantments.mjs";
import { chainLightningLiving } from "../rules/chain-lightning.mjs";
import { featureTick, layTick } from "../rules/ticks.mjs";
import { cardName, unidentifiedSource } from "../helpers/identify-words.mjs";
import { landedText } from "../helpers/rider-words.mjs";
import { layBane } from "./banes.mjs";
import { untilEndOfNextTurnOrRound } from "./durations.mjs";
import { inflictCondition } from "./inflict.mjs";
import { laySpeedDrop } from "./speed-drop.mjs";
import { layTickBy } from "./ticks.mjs";

const SCOPE = "azeroth-rpg";

/** The landing kinds `landEnchantment` carries; a lost Reaction goes through the attack door's own branch. */
export const ENCHANTMENT_LANDINGS = Object.freeze(["tick", "speedDrop", "slowed", "bane"]);

/** What a hidden thing is called on a card. */
const sourceOf = item => (cardName(item) === item?.name ? item.name : unidentifiedSource());

/** A line in the chat, in the actor's name. */
const tell = (actor, text) => ChatMessage.create({
  speaker: ChatMessage.getSpeaker({ actor }),
  content: `<p class="azeroth-drain">${foundry.utils.escapeHTML(text)}</p>`,
  flags: { [SCOPE]: { kind: "enchantment" } }
});

/**
 * **ONE LANDING OF A GRADED SCHOOL ENCHANTMENT** on one creature the card records.
 *
 * @param {object} l  one of `rules/enchantments.mjs#enchantmentLandings`
 * @param {{victim: Actor, by: Actor, name: string, source: string}} o
 * @returns {Promise<{text: string, landing?: object, hit?: object}>}  `landing` and `hit` are the card's
 *   records (`rules/miss.mjs`), so a Parry pressed afterwards takes back exactly what this laid
 */
export async function landEnchantment(l, { victim, by, name, source }) {
  const say = (key, data = {}) => game.i18n.format(`AZEROTH.Enchantment.Landed.${key}`, { name, source, ...data });
  if (l.kind === "tick") {
    const tick = layTick(featureTick({ kind: "damage", amount: String(l.amount), rounds: 1, type: l.type }), { source: by?.uuid ?? null, name: source });
    const laid = await layTickBy({ victim, tick });
    if (!laid.landed) return { text: say(laid.reason === "noClock" ? "TickNoClock" : "TickNot") };
    return { text: say("Tick", { n: l.amount }), hit: { kind: "mark", landed: true, effectId: laid.effectId ?? null, source } };
  }
  if (l.kind === "speedDrop") {
    const laid = await laySpeedDrop({ victim, feet: l.feet, source, by, span: untilEndOfNextTurnOrRound(victim), name });
    if (!laid?.landed) return { text: say("SpeedNot") };
    return { text: say("Speed", { feet: laid.feet }), hit: { kind: "speedDrop", landed: true, effectId: laid.effectId ?? null, source } };
  }
  if (l.kind === "slowed") {
    const landing = await inflictCondition({ victim, id: "slowed", by, name, until: "endOfNextTurnOrRound" });
    return { text: landedText(landing), landing };
  }
  const laid = await layBane({ victim, kind: l.bane.kind, resilience: l.bane.resilience, banes: 1, source, by });
  if (!laid) return { text: say("BaneNot") };
  return { text: say("Bane"), hit: { kind: "bane", landed: true, effectId: laid.effectId ?? null, source } };
}

/** Blessed (Greater) in the hand of somebody carrying Fel or Undeath: the Health this Attack took. */
export async function payBlessedToll(actor, n, source) {
  await actor.loseHealth(n);
  await tell(actor, game.i18n.format("AZEROTH.Enchantment.Toll", { name: actor.name, source, n }));
}

/** Fatigue an enchantment lays on a character, never past the track's end. Says what came of it. */
async function fatigue(actor, n, key, source) {
  const held = actor.system?.fatigue;
  if (actor.type !== "character" || !Number.isFinite(held)) {
    await tell(actor, game.i18n.format("AZEROTH.Enchantment.NoFatigue", { name: actor.name, source }));
    return 0;
  }
  const next = Math.min(AZEROTH.FATIGUE_MAX, held + n);
  if (next > held) await actor.update({ "system.fatigue": next });
  await tell(actor, game.i18n.format(`AZEROTH.Enchantment.${key}`, { name: actor.name, source, n: next - held }));
  return next - held;
}

/** Plaguebound's Body Resilience Test, failed (08 §5): 1 Fatigue. A creature has no Fatigue to take. */
export const plagueboundFailed = (actor, row) => fatigue(actor, row.fatigue, "Plagued", row.name);

/* ------------------------------------------------------------------------ Thirsting */

/** Whether a creature lives, 07's Chain Lightning's own reading. */
export function lives(actor) {
  return chainLightningLiving({
    creatureType: actor?.system?.creatureType ?? null,
    race: actor?.raceItem?.system?.identifier ?? actor?.raceItem?.name ?? actor?.system?.race ?? null,
    statuses: [...(actor?.statuses ?? [])]
  });
}

/**
 * **THIRSTING, FED** (08 §5: *When it reduces a living creature to 0 Health, by an attack or by an effect of
 * yours, recover Health equal to your tier*), on a client that may write the wielder. Every blade it holds is
 * fed today, and it recovers once.
 */
export async function thirstAfterKill(killer, victim) {
  const blades = thirstingHeld(killer);
  if (!blades.length || !lives(victim)) return 0;
  const now = game.time?.worldTime ?? 0;
  for (const item of blades) await item.setFlag(SCOPE, "traitClock", { ...(item.getFlag(SCOPE, "traitClock") ?? {}), day: dayEnd(now) });
  const before = killer.system?.health?.value ?? 0;
  await killer.applyHealing(killer.system?.tier ?? 1, { givenBy: killer });
  const n = (killer.system?.health?.value ?? 0) - before;
  if (n > 0) await tell(killer, game.i18n.format("AZEROTH.Enchantment.Fed", { name: killer.name, source: sourceOf(blades[0]), n }));
  return n;
}

/** Thirsting, unfed at a day's end (08 §5): 1 Fatigue. `effects/trait-clock.mjs` keeps the day. */
export const thirstUnfed = (actor, item) => fatigue(actor, clausesOf({ key: "thirsting", grade: "bound" }).fatigue, "Unfed", sourceOf(item));

/* ------------------------------------------------------------------------- refusals */

/** Does a Tempered suit keep this creature's Armor Points? Says so where it does. */
export function temperedHolds(actor) {
  const suit = temperedSuit(actor);
  if (suit) ui.notifications?.info(game.i18n.format("AZEROTH.Enchantment.Tempered.Holds", { name: actor.name }));
  return Boolean(suit);
}

/**
 * **A MANEUVER THAT COULD DO NOTHING** (06 §7's Disarm and Sunder against 08 §5's Sure-grip, Soulbound and
 * Tempered), in words, or null. Asked before the Momentum is spent, and refused only where it can do nothing
 * to anybody named.
 */
export function enchantmentManeuverRefusal(key, targets = []) {
  if (!targets.length) return null;
  if (key === "disarm" && targets.every(heldBeyondDisarm)) return game.i18n.localize("AZEROTH.Enchantment.Refuse.Disarm");
  if (key === "sunder" && targets.every(t => temperedSuit(t))) return game.i18n.format("AZEROTH.Enchantment.Tempered.Holds", { name: targets[0].name });
  return null;
}
