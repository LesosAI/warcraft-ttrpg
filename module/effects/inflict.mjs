/**
 * **A CONDITION LAID ON THE TARGET WITH THE BLOW, WITH NO BUTTON PRESSED**
 * (D-770; the lead, 2026-10-03: *"Lands automatically"*).
 *
 * Mangle's and Rip's Bleeding and Feral Charge's Prone at rank 2 land on a hit
 * as the attack's card is written, and the card says what landed. The write is
 * the card's own Inflict door - `effects/durations.mjs#applyCondition`, which
 * `dice/chat.mjs#applyConditionFromCard` calls - so a value, a condition the
 * target already has and the A1 refusals behave exactly as a press of the
 * button would. Only who presses has changed.
 *
 * ## A player cannot write on the GM's creature
 *
 * The write runs here for whoever owns the target and asks the active GM's
 * client otherwise, through `CONFIG.queries` exactly as a laid Bane does
 * (`effects/banes.mjs`, D-693) - never `game.socket`. The handler checks that
 * the asking user owns the creature that struck, because core checks only
 * `QUERY_USER`. A refusal is returned rather than thrown at the caller, so the
 * card can say it in words.
 */

import { AZEROTH } from "../config.mjs";
import { applyCondition } from "./durations.mjs";
import { conditionEffectOf } from "../rules/condition-carriers.mjs";
import { NO_CASTING_FLAG, PARALYTIC_FLAG } from "../rules/class-talents.mjs";
import { SNARE_FLAG } from "../rules/class-features.mjs";
// What a landed condition carries since D-778: the Test 07 gives a held or Stunned
// creature to end it, and Permafrost's feet on a Slowed.
import { ESCAPE_FLAG, SHED_DC_FLAG, cleanEscape, cleanShedDc, higherShedDc } from "../rules/escapes.mjs";
import { SLOWED_FEET_FLAG } from "../rules/slowing.mjs";
import { addSlowedFeet } from "./speed-drop.mjs";
// Who laid a condition, on its own effect (the Legacy branches' door 17).
import { LAID_BY_FLAG, laidByWith } from "../rules/talent-gates.mjs";
// 08 §20 (D-911): a condition refused from one source, and a mark the damage door ends.
import { ENDS_ON_DAMAGE_FLAG, refusedFromSource } from "../rules/signatures.mjs";
import { beingMovedBy } from "./forced-movement.mjs";
import { hollowCalmRefuses } from "../rules/voidcaller-spell-states.mjs";
// 07 §14's N'Zoth's Maw (*no creature can see, target or affect it*; VC-C3).
import { refuseMaw } from "./maw-shield.mjs";
import { refusePetrified } from "./petrification.mjs";
import { SB_CONTROL_STATE } from "../rules/spellbreaker-feature-animations.mjs";
import { VC_FEAR_STATE, VC_STUN_STATE, cleanVcMark } from "../rules/voidcaller-feature-animations.mjs";
import { anchoredBy } from "../rules/enchantments.mjs";
// R8: Bleeding by source (the class talent audit; D-1866).
import { BLEED_SOURCES_FLAG, BLEED_SOURCE_MARK, UNSOURCED, bleedLayered, bleedLayers, bleedReconciled, bleedTotal } from "../rules/bleeding.mjs";

export const INFLICT_QUERY = "azeroth-rpg.inflictCondition";

/**
 * **WHAT A LANDED CONDITION MAY CARRY ON ITS EFFECT** (D-773), and nothing else:
 * Garrote's *cannot cast while that Bleeding lasts* (`noCasting`) and Paralytic's
 * Entangled *until it passes a Resilience Test against your poisons* (`paralytic`,
 * the poisoner whose passed Test ends it). A query carries only these keys.
 * **And since D-778**: the escape 07 gives a held or Stunned creature (`escape`,
 * `rules/escapes.mjs#cleanEscape`) and the feet 04's Permafrost adds to a Slowed
 * (`slowedFeet`, `{feet, source}`).
 */
// And 08 §20's Emerald Slumber's *until it takes damage* (D-911): `endsOnDamage`, which
// `AzerothActor#applyDamage` ends on the next blow that lands.
// R8's source of a Bleeding (D-1866): read by the landing, never written onto the effect as a mark.
const MARKS = Object.freeze([NO_CASTING_FLAG, PARALYTIC_FLAG, SNARE_FLAG, ENDS_ON_DAMAGE_FLAG, BLEED_SOURCE_MARK]);

/** The marks a request carries, cleaned: each a `{source}` object, or dropped. */
function cleanMarks(marks) {
  const out = {};
  for (const key of MARKS) {
    const raw = marks?.[key] ?? null;
    if (raw && typeof raw === "object" && typeof raw.source === "string" && raw.source) out[key] = { source: raw.source };
  }
  // The Spellbreaker's Control Magic on the Charmed it lays (slice SB-D): `{source: "Control Magic"}`, which names the
  // feature for its chains (`rules/spellbreaker-feature-animations.mjs#SB_CONTROL_STATE`). Only that one name.
  const control = marks?.[SB_CONTROL_STATE] ?? null;
  if (control && typeof control === "object" && control.source === "Control Magic") out[SB_CONTROL_STATE] = { source: control.source };
  // A Voidcaller feature's mark on the Frightened or the Stun it lays (slice VC-D): `{source}` naming one of the class's
  // marking features (`rules/voidcaller-feature-animations.mjs#cleanVcMark`), for its picture.
  for (const key of [VC_FEAR_STATE, VC_STUN_STATE]) {
    const mark = cleanVcMark(marks?.[key] ?? null);
    if (mark) out[key] = mark;
  }
  const escape = cleanEscape(marks?.[ESCAPE_FLAG] ?? null);
  if (escape) out[ESCAPE_FLAG] = escape;
  // The DC a Poisoned is shed against, where its layer named one (04's Serpent Ward;
  // the Legacy branches' door 20): `{dc, source}`.
  const shed = cleanShedDc(marks?.[SHED_DC_FLAG] ?? null);
  if (shed) out[SHED_DC_FLAG] = shed;
  const feet = Math.max(0, Math.trunc(Number(marks?.[SLOWED_FEET_FLAG]?.feet)) || 0);
  if (feet > 0) out[SLOWED_FEET_FLAG] = { feet, source: String(marks[SLOWED_FEET_FLAG].source ?? "") };
  return out;
}

/**
 * A span as a query may carry it: a ready-made `{duration, start}` (the STRIKER's
 * next turn start, Concussive Shot's *until your next turn*; D-773), or one of the
 * two keywords `applyCondition` reads, or none.
 */
function cleanUntil(until) {
  // And *until the end of its turn* (04's Relentless Advance, run F4a), which `applyCondition` reads.
  if (until === "endOfNextTurn" || until === "nextTurn" || until === "endOfRound" || until === "encounter" || until === "endOfTurn") return until;
  // D-778's turn-keyed spans that end out of a fight too (the close review's finding 2).
  if (until === "endOfNextTurnOrRound" || until === "nextTurnOrRound") return until;
  if (until && typeof until === "object" && until.duration && until.start) {
    return { duration: { ...until.duration }, start: { ...until.start } };
  }
  return null;
}

/** A condition's value as the door takes it: a whole number above 0, or none. */
function valueOf(value) {
  if (value === null || value === undefined) return null;
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * What one landing came to, for the card: the creature, the condition, whether
 * it took, and why not. `reason` is `immune` (the creature cannot be it: 10's
 * rungs, 14's passives, a block's immunities), `refused` (the door laid nothing),
 * `gone` (no such creature now) or `error` (the write failed, said already).
 */
function landing(name, id, value, landed, reason = null, { had = null, prior = null, laidByAdded = null } = {}) {
  // **WHAT THE CREATURE HELD BEFORE** (D-779): whether it already had the condition
  // and at what value, so a Parry that holds can take back what this blow laid
  // (`rules/class-answers.mjs#parryUndoes`). **And the layer this landing ADDED to
  // its `laidBy`** (the B1 review): a creature that already had the condition keeps
  // the effect when the hit is withdrawn, and the striker this landing named on it
  // has to come back off (`rules/miss.mjs#missUndoes`' `strips`).
  return {
    name: String(name ?? ""), id, value: valueOf(value), landed, reason, had: typeof had === "boolean" ? had : null, prior: valueOf(prior),
    laidByAdded: typeof laidByAdded === "string" && laidByAdded ? laidByAdded : null
  };
}

/**
 * Lay it here; the caller has already established that this client may.
 * An immunity is asked first, so the card can say so: the actor's own door
 * would refuse it too, in 10-CORRUPTION's words, which are wrong for a block.
 */
async function inflictHere({ victim, id, value, until = null, marks = {}, byUuid = null }) {
  if ((victim.system?.conditionImmunities ?? []).includes(id)) return landing(victim.name, id, value, false, "immune");
  // **A CONDITION REFUSED FROM ONE KIND OF SOURCE** (08 §20's Quel'Serrar, Dragonslayer's
  // Nerve: *A dragonkin cannot make you Frightened*; D-911): judged against the creature
  // that lays it, where the door knows one - a hand-toggled condition names nobody.
  if (refusedFromSource(victim.system?.signatureEffects?.refusesFrom ?? [], id, layerTypeOf(byUuid)) !== null) {
    return landing(victim.name, id, value, false, "immune");
  }
  // **07 §14's HOLLOW CALM** (*cannot be Frightened by any creature but you*; VC-C2): judged against the creature
  // that lays it, where the door knows one.
  if (hollowCalmRefuses([...(victim.effects ?? [])], id, byUuid)) return landing(victim.name, id, value, false, "immune");
  // **07 §14's N'ZOTH'S MAW** (*no creature can ... affect it*; VC-C3): no blow, rider or Inflict lays a condition on a
  // creature under the ground (the Prone it returns with is laid once the Maw has ended).
  if (refuseMaw(victim, { by: byUuid ? { uuid: byUuid } : null })) return landing(victim.name, id, value, false, "maw");
  // **08 §12's POTION OF PETRIFICATION** (*You cannot be harmed*; D-2553): no condition lands, said in words.
  if (refusePetrified(victim, "condition")) return landing(victim.name, id, value, false, "petrified");
  // **05's BEING MOVED, ITS PRONE HALF** (*cannot be ... knocked Prone against your will by
  // anything more than one size smaller than you*; the lead, D-913: *"Enforce it, include
  // Prone, exempt willing allies"*): judged against the creature that lays it, where the
  // door knows one - the push's own reading (`effects/forced-movement.mjs#beingMovedBy`).
  if (id === "prone" && byUuid) {
    const by = actorAt(byUuid);
    // 05's size rule alone: a creature's own *cannot be moved* is a forced move's refusal, and
    // its Prone is refused, where it is, by its own condition immunities.
    if (by && beingMovedBy(victim, by) === "outsized") return landing(victim.name, id, value, false, "outsized");
    // 08 §5's Anchored (Greater): *nothing knocks you Prone against your will*, whoever else lays it.
    if (byUuid !== victim.uuid && anchoredBy(victim)?.noProne) return landing(victim.name, id, value, false, "anchored");
  }
  // What stood before is the condition's OWN effect (D-997): a carrier holding the status (Frost
  // Fever's Slowed) is not it, so a hit that lays the condition beside a carrier laid it fresh, and
  // a withdrawn hit takes that one back off.
  const ownBefore = conditionEffectOf(victim.effects ?? [], id);
  const had = Boolean(ownBefore);
  const prior = had ? (ownBefore.getFlag?.("azeroth-rpg", "value") ?? null) : null;
  const effect = await applyCondition(victim, id, { value: valueOf(value), until: cleanUntil(until) });
  // What the landed effect carries beside its value (D-773): written onto the
  // effect the condition rides, so the mark ends with the condition.
  const kept = cleanMarks(marks);
  const { [SLOWED_FEET_FLAG]: slowedFeet = null, ...flagsOnly } = kept;
  // **WHO LAID IT** (the Legacy branches' door 17: Cursed Prey's *a condition that
  // you or one of your totems laid*; door 24's *that you have Entangled*): the
  // striker's uuid appended to the effect's `laidBy`, in the marks' own write - and
  // recorded as ADDED by this landing, so a withdrawn hit takes exactly it back off.
  let laidByAdded = null;
  if (effect && typeof byUuid === "string" && byUuid) {
    const held = effect.flags?.["azeroth-rpg"]?.[LAID_BY_FLAG] ?? [];
    const next = laidByWith(held, byUuid);
    if (next.length !== laidByWith(held, null).length) {
      flagsOnly[LAID_BY_FLAG] = next;
      laidByAdded = byUuid;
    }
  }
  // **THE HIGHEST DC WINS** (the lead, 2026-10-22, on a Poisoned whose layers name
  // different DCs to shed it: *"Highest DC wins"*): a layer's DC is kept only where
  // it is higher than the one the effect already carries, and a layer naming none
  // leaves the held one alone (`rules/escapes.mjs#higherShedDc`).
  if (effect && flagsOnly[SHED_DC_FLAG]) {
    const heldShed = cleanShedDc(effect.flags?.["azeroth-rpg"]?.[SHED_DC_FLAG] ?? null);
    const kept = higherShedDc(heldShed, flagsOnly[SHED_DC_FLAG]);
    if (heldShed && kept && kept.dc === heldShed.dc && kept.source === heldShed.source) delete flagsOnly[SHED_DC_FLAG];
    else flagsOnly[SHED_DC_FLAG] = kept;
  }
  // **R8: BLEEDING FROM ONE SOURCE REFRESHES, FROM TWO IT ADDS** (the class talent audit; D-1866):
  // a Bleeding is laid as its source's layer (`marks.bleedSource`, or the unsourced layer) and the
  // condition's value is the layers' sum (`rules/bleeding.mjs`).
  const bleedMark = flagsOnly[BLEED_SOURCE_MARK] ?? null;
  delete flagsOnly[BLEED_SOURCE_MARK];
  const layeredBefore = had ? (ownBefore.flags?.["azeroth-rpg"]?.[BLEED_SOURCES_FLAG] ?? null) : null;
  // Every Bleeding is layered, an unsourced one too: two unsourced Bleedings add (A1; the wave 1 review).
  // **AND A SCORCHED THAT NAMES ITS SOURCE** (04's Flametongue: *A creature holds no more
  // Scorched from this talent than that*; the class talent audit, D-1886): A1 adds Scorched
  // from separate sources as it adds Bleeding, so a sourced Scorched takes the same layers.
  if (effect && (id === "bleeding" || (id === "scorched" && bleedMark))) {
    // Held first to what the condition still carries (`bleedReconciled`): a cure or a withdrawn hit
    // lowered the value and left the layers, and no removed amount may come back.
    const held = had ? bleedReconciled(bleedLayers({ [BLEED_SOURCES_FLAG]: layeredBefore, value: prior }), prior ?? 1) : {};
    const layers = bleedLayered(held, { source: bleedMark?.source ?? UNSOURCED, value: valueOf(value) ?? 1 });
    await effect.update({ [`flags.azeroth-rpg.${BLEED_SOURCES_FLAG}`]: layers, "flags.azeroth-rpg.value": bleedTotal(layers) });
  }
  if (effect && Object.keys(flagsOnly).length) {
    await effect.update(Object.fromEntries(Object.entries(flagsOnly).map(([k, v]) => [`flags.azeroth-rpg.${k}`, v])));
  }
  // Permafrost's feet on a Slowed (D-778): changes of their own on the same effect.
  if (effect && id === "slowed" && slowedFeet) await addSlowedFeet(effect, slowedFeet);
  // **DREAD SPREADS** (02 §7's Voidcaller: *Once a round, when a creature becomes Frightened of you*): this landing
  // named a striker new on the Frightened, so a Voidcaller holding the feature is offered its spread.
  if (effect && id === "frightened" && laidByAdded) {
    try {
      const { dreadSpreadsOffer } = await import("./voidcaller-features.mjs");
      await dreadSpreadsOffer({ victim, byUuid: laidByAdded });
    } catch (err) {
      console.warn("azeroth-rpg | Dread Spreads' offer failed", err);
    }
    // **04's TREMBLING HANDS** (agent VC-B): the bar on the Frightened's own effect (`vcStampFear`).
    try {
      const { vcStampFear } = await import("./voidcaller-talents.mjs");
      await vcStampFear({ victim, byUuid: laidByAdded, effect });
    } catch (err) {
      console.warn("azeroth-rpg | Trembling Hands' bar failed", err);
    }
  }
  return landing(victim.name, id, value, Boolean(effect), effect ? null : "refused", { had, prior, laidByAdded });
}

/** The actor a uuid names, quietly, or null. */
function actorAt(uuid) {
  if (typeof uuid !== "string" || !uuid) return null;
  try {
    const doc = fromUuidSync(uuid);
    return doc?.documentName === "Actor" ? doc : null;
  } catch {
    return null;
  }
}

/** The type of the creature a uuid names, for a refusal scoped to its source (D-911). */
function layerTypeOf(uuid) {
  if (typeof uuid !== "string" || !uuid) return null;
  try {
    const doc = fromUuidSync(uuid);
    return doc?.documentName === "Actor" ? (doc.system?.creatureType ?? null) : null;
  } catch {
    return null;
  }
}

/**
 * The GM-side handler. Throws with the reason, which travels back to the
 * caller as the refusal.
 */
export async function inflictQueryHandler({ victimUuid, id, value = null, originUuid = null, until = null, marks = {} } = {}, { user = null } = {}) {
  const victim = victimUuid ? await fromUuid(victimUuid) : null;
  if (!victim || victim.documentName !== "Actor") throw new Error(game.i18n.localize("AZEROTH.Card.TargetGone"));
  if (!AZEROTH.conditions?.[id]) throw new Error(game.i18n.format("AZEROTH.Rider.Inflict.Unknown", { condition: String(id ?? "") }));
  // The striker has to be the asker's; the target is the GM's business.
  if (user) {
    const origin = originUuid ? await fromUuid(originUuid) : null;
    if (origin?.documentName !== "Actor" || !origin.testUserPermission(user, "OWNER")) {
      throw new Error(game.i18n.format("AZEROTH.Reaction.Refuse.NotYours", { name: origin?.name ?? "" }));
    }
  }
  return inflictHere({ victim, id, value, until, marks, byUuid: originUuid });
}

/**
 * Lay a condition on a creature the blow struck, and say what came of it.
 *
 * @param {object} o
 * @param {Actor|null} o.victim
 * @param {string} o.id          an `AZEROTH.conditions` key
 * @param {number|null} [o.value]
 * @param {Actor|null} [o.by]    the creature that struck
 * @param {string} [o.name]      the target's name as the card's row names it - its
 *   TOKEN's - which the landing reports; the actor's own name only where none is given
 * @param {object|string|null} [o.until]  the condition's span (D-773): the striker's
 *   next turn start, as `effects/durations.mjs#untilNextTurn` builds it, or none
 * @param {Record<string, {source: string}>} [o.marks]  what the landed effect
 *   carries (`MARKS`: Garrote's no casting, Paralytic's poisoner)
 * @returns {Promise<{name: string, id: string, value: number|null, landed: boolean, reason: string|null}>}
 */
export async function inflictCondition({ victim, id, value = null, by = null, name = "", until = null, marks = {} } = {}) {
  // **THE CREATURE AS THE CARD'S ROW NAMES IT** (the lead, 2026-10-23: *"The token's
  // name"*). Every caller hands the row's own name - a token's - and the landing used
  // to report the ACTOR's, so Thunder Clap's card said *ZZ Plagued Ghoul gains Slowed*
  // twice under rows named *Ghoul beside* and *Ghoul at 10 ft*, and two creatures of
  // one kind could not be told apart. The GM's handler cannot know the card's name, so
  // the name is laid on here, on every path, the actor's kept where none was given.
  const named = row => (name ? { ...row, name: String(name) } : row);
  if (!victim) return landing(name, id, value, false, "gone");
  if (!AZEROTH.conditions?.[id]) return named(landing(victim.name, id, value, false, "refused"));
  try {
    if (victim.isOwner) return named(await inflictHere({ victim, id, value, until, marks, byUuid: by?.uuid ?? null }));
    const gm = game.users.activeGM;
    if (!gm) throw new Error(game.i18n.localize("AZEROTH.Rider.Inflict.NoGM"));
    const done = await gm.query(INFLICT_QUERY, { victimUuid: victim.uuid, id, value: valueOf(value), originUuid: by?.uuid ?? null, until: cleanUntil(until), marks: cleanMarks(marks) }, { timeout: 15000 });
    return named(done && typeof done === "object"
      ? landing(done.name ?? victim.name, id, value, done.landed === true, done.reason ?? null, { had: done.had ?? null, prior: done.prior ?? null, laidByAdded: done.laidByAdded ?? null })
      : landing(victim.name, id, value, false, "error"));
  } catch (err) {
    ui.notifications?.warn(err.message);
    return named(landing(victim.name, id, value, false, "error"));
  }
}
