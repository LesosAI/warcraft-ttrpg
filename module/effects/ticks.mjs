/**
 * DAMAGE OR HEALING LAID ON A CREATURE, WHERE IT TOUCHES THE BOARD (D-770; the
 * lead, 2026-10-03: *"Build the tick now"*). `rules/ticks.mjs` is the law; this
 * is the reading of a creature's effects, the writes and the words.
 *
 * - **`landTicks`** is what `AzerothCombat#_turnTicks` calls at the start of the
 *   CARRIER's turn, on the active GM's client, beside the area's ticks
 *   (D-756). A typed tick goes through the one door an area's damage and
 *   healing take (`effects/area-strikes.mjs#strikeFromArea`): Ward, Immune,
 *   Vulnerable, an ally's aura after the Ward and what the caster stands on -
 *   Spellpower on a spell's ongoing damage at every tier (07 §9, D-2220) or where the entry
 *   says so - then `applyDamage({attack: false, by})`, where Phase 0's
 *   `afterBlow` runs once, or `applyHealing({from, spell: true})`. An untyped
 *   tick (08 §12's poisons) lands its printed number through `applyDamage`
 *   alone. Then the countdown, and the effect goes at 0.
 * - **`layTickOn`** lays a tick a door of its own carries: a poison's failed
 *   Resilience Test (O-114). A spell's tick rides D-657's own door, the card's
 *   Apply (`dice/chat.mjs#applySpellEffectFromCard`).
 * - **`endTick`** removes one healing tick the caster laid, and
 *   **`endTickAndHeal`** is Swiftmend's door (D-771): *end one of your ongoing
 *   healing effects on a friendly target. That target immediately restores
 *   Health* - here where this client owns the target, on the active GM's client
 *   through `CONFIG.queries` (`END_TICK_QUERY`) where it does not, and
 *   `tickLaidBy` the judgement asked before anything is paid.
 *
 * **Nothing here throws into the turn** (D-757's lesson): a caster who has
 * been deleted lands the tick with no standing bonus and no hand behind the
 * blow, a creature or an effect gone while the turn's work awaited is left
 * alone, and a write that fails is said in the console and the next tick still
 * lands.
 */

import { AZEROTH } from "../config.mjs";
import { hasTick, manaTickGain, tickCountdown, tickHasClock, tickLanding, tickLandings, tickLineParts, tickToEnd, ticksDue } from "../rules/ticks.mjs";
// 02 §7's Mana Tide (O-784): the one reading of which pool is Mana, and the pool queue's delta.
import { manaPool } from "../rules/pools.mjs";
import { adjustPool } from "../documents/pool-writes.mjs";
// 04's Drawn Across on the hand that laid an untyped tick (the B3 review).
import { dealtHalvedBy, halvedAmount } from "../rules/legacy-uses.mjs";
import { strikeFromArea } from "./area-strikes.mjs";
// A spell's Casting Test SL on its tick's first landing (07 §9, D-2219).
import { tickSlLanding } from "../rules/spell-sl.mjs";
import { actorInWorld } from "../canvas/in-world.mjs";
import { spellTiming } from "./durations.mjs";
import { MIND_FLAY_FLAG } from "../rules/qiraji-mind-flay.mjs";
import { mindFlayChannelLive } from "./qiraji-mind-flay-lifecycle.mjs";
import { sustainedSpellLive } from "./sustained-spells.mjs";
import { allyOf } from "../canvas/engaged.mjs";
import { talentEffect } from "../rules/talent-effects.mjs";
import { evaluateAmount } from "../rules/class-features.mjs";

/** The flag a laid tick lives under, in the system's scope. */
export const TICK_FLAG = "tick";

/** The icon a poison's tick wears where the poison names none. */
const POISON_ICON = "icons/svg/poison.svg";

/** A laid tick off an effect, or null. */
function tickOn(effect) {
  const tick = effect?.flags?.["azeroth-rpg"]?.[TICK_FLAG] ?? null;
  return hasTick(tick) ? tick : null;
}

/**
 * The effects on an actor carrying a laid tick. **A suppressed or disabled
 * effect lands nothing** (`ActiveEffect#active`), as a laid Bane lays nothing.
 *
 * @param {Actor} actor
 * @param {{all?: boolean}} [o]  every one, switched off or not (the replace and the end read them all)
 */
export function tickEffectsOf(actor, { all = false } = {}) {
  return (actor?.effects ?? []).filter(e => (all || e.active !== false) && tickOn(e));
}

/** The actor a laid tick names as its hand, or null where it is gone (D-757). */
function handOf(uuid) {
  if (!uuid) return null;
  try {
    const doc = fromUuidSync(uuid);
    return doc?.documentName === "Actor" ? doc : null;
  } catch {
    return null;
  }
}

/**
 * **LAND EVERY TICK THE CREATURE CARRIES**, damage before healing, and count
 * each one down. One line each for the turn's card.
 *
 * @param {Actor} actor
 * @returns {Promise<string[]>}
 */
export async function landTicks(actor, {combat = null, combatant = null} = {}) {
  const lines = [];
  if (!actor || !actorInWorld(actor)) return lines;
  const due = ticksDue(tickEffectsOf(actor).map(e => ({ id: e.id, tick: tickOn(e) })));
  for (const { id, tick } of due) {
    // A creature one tick has just killed takes nothing more - neither a blow
    // on the dead nor a heal that stands it up (14) - and one that has left
    // the world while this turn's work awaited is written nothing (D-757).
    if (!actorInWorld(actor)) break;
    if (actor.type === "npc" && (actor.system?.health?.value ?? 0) <= 0) break;
    if (!actor.effects.get(id)) continue;
    try {
      // A channel needs its living caster and recorded tokens at the instant
      // damage lands. Hook cleanup can still be waiting on another write.
      const carrier = actor.effects.get(id);
      if(tick.equipmentExplosive){
        const {landExplosiveTick}=await import("./equipment-explosives.mjs");
        await landExplosiveTick({actor,carrier,tick,combat});
        continue;
      }
      if (!sustainedSpellLive(carrier)) continue;
      const channel = carrier?.flags?.["azeroth-rpg"]?.[MIND_FLAY_FLAG];
      // Dedicated channels persist their pulse claim before damage; the
      // ordinary countdown must not apply the same damage a second time.
      if (channel && carrier.flags["azeroth-rpg"].qirajiMindFlayClock) continue;
      if (channel && !mindFlayChannelLive(channel, carrier)) continue;
      const hand = handOf(tick.source);
      // A class feature's tick (02's Regrowth, 04's Wild Growth; D-771) heals
      // as the feature does: Gift of Nature reaches it, a spell's Vestments do not.
      // And whether a SPELL laid it (its card stamped `castUuid`) and whether it is
      // 04's Ignite (D-775): Shadowburn, Burning Soul and Ignite read them.
      const spell = {
        name: tick.name || actor.effects.get(id)?.name || "",
        // A Physical tick's spell school, for its Spellpower (the 2a review, L1); else the tick's type.
        school: tick.type === "physical" ? (tick.spellSchool ?? tick.type) : (tick.type ?? null), takesSpellpower: tick.spellpower === true, feature: tick.via === "feature",
        isSpell: Boolean(tick.castUuid) && tick.via !== "feature", ignite: tick.ignite === true,
        // A heal tick's spell school (O-333): a Death Knight is healed by another creature's
        // Death spell alone, so the school rides to the one healing door.
        castSchool: tick.castSchool ?? null,
        // An item's own tick (08 §20's Hand of Ragnaros; D-911) takes no spell's bonus.
        item: tick.via === "item",
        // D-779: the schools 04's Divine Aegis was named for at the cast, and 04's
        // Miracle's heal nothing reduces, both read at the one healing door.
        aegis: tick.aegis ?? null, unreduced: tick.unreduced === true
      };
      if (tick.signatureHealingCast) {
        const {landSignatureHealingTick}=await import('./signature-healing-ticks.mjs');
        const result=await landSignatureHealingTick({actor,carrier,tick,combat,combatant,caster:hand,spell});
        if(result.ok)lines.push(...result.lines);
        else console.warn('azeroth-rpg | signature healing tick unresolved',result.reason);
        continue;
      }
      if (tick.signatureCast) {
        const {landSignatureTick} = await import("./signature-ticks.mjs");
        const result = await landSignatureTick({actor,carrier,tick,combat,combatant,caster:hand,spell});
        if (result.ok) lines.push(...result.lines);
        else console.warn("azeroth-rpg | signature tick unresolved", result.reason);
        continue;
      }
      // **04's DEVOURING PLAGUE** (the lead, 2026-10-03, on O-186: *"tick on cast, and
      // 1 turn after."*; D-779): a tick still carrying doubled landings deals twice its
      // number, and one fewer is left (`rules/ticks.mjs#tickLanding`).
      const landing = tickLanding(tick);
      let amount = landing.amount;
      // 02 §7's Potent rides the first landing alone, and is spent there (the Necromancer plan).
      if (landing.potent) {
        const still = actor.effects.get(id);
        if (still) await still.update({ [`flags.azeroth-rpg.${TICK_FLAG}.potent`]: 0 });
      }
      // **THE CAST'S SUCCESS LEVEL RIDES THE FIRST LANDING ALONE** (07 §9; D-2219: *A spell that
      // deals damage over time adds the Success Level once, when its damage first lands*): spent
      // here, as Potent is, and carried by the first landing of this turn only.
      const slLanding = tickSlLanding(tick);
      if (slLanding.spend) {
        const still = actor.effects.get(id);
        if (still) await still.update({ [`flags.azeroth-rpg.${TICK_FLAG}.castSl`]: 0 });
      }
      if (landing.doubled) {
        lines.push(game.i18n.format("AZEROTH.DevouringPlague.Doubled", { name: actor.name, source: spell.name, n: amount }));
        const still = actor.effects.get(id);
        if (still) await still.update({ [`flags.azeroth-rpg.${TICK_FLAG}.doubled`]: landing.left });
      }
      // **ONE EXTRA LANDING** (02's Recurrence, 08 §20's Echo; the lead, D-913: *"One extra
      // landing of the tick"*): the same landing once more, its count of rounds untouched.
      const landings = tickLandings(tick);
      if (landings.times > 1) {
        const still = actor.effects.get(id);
        if (still) await still.update({ [`flags.azeroth-rpg.${TICK_FLAG}.extra`]: landings.extraLeft });
        lines.push(game.i18n.format("AZEROTH.Chrono.AgainTick", { name: actor.name, spell: spell.name, source: tick.extraSource ?? "" }));
      }
      for (let landed = 0; landed < landings.times; landed++) {
      if (landed > 0 && (!actorInWorld(actor) || (actor.type === "npc" && (actor.system?.health?.value ?? 0) <= 0))) break;
      if (landed > 0 && landing.potent) amount = landing.amount - landing.potent;
      if (tick.kind === "damage" && tick.type) {
        // A Smolder split at its cast (04's Smoldering Life; stage 3A) carries the split.
        const plagueBefore = tick.plague === "bloodPlague" ? (actor.system?.health?.value ?? 0) + (Number(actor.system?.health?.temp) || 0) : null;
        const firstSl = landed === 0 ? slLanding.sl : 0;
        for (const line of await strikeFromArea({ actor, caster: hand, spell, damage: { rating: amount, school: tick.type, sl: firstSl }, split: tick.split ?? null })) lines.push(line);
        // **BLOOD PLAGUE SPREADS** (D-962; the lead: *"Have blood plague trigger a body resilience
        // test against caster DC to targets within 5ft. On a failure they contract blood plague
        // as well."*): each time it deals its damage, the knight's door posts the Tests.
        if (plagueBefore !== null && plagueBefore > (actor.system?.health?.value ?? 0) + (Number(actor.system?.health?.temp) || 0)) {
          // **04's SANGUINE PLAGUE** (*When your Blood Plague damages a creature, you immediately
          // regain Health equal to the damage it dealt*; run F4a): in the same moment, the knight's
          // own talent through the one healing door. Guarded: the tick stands.
          const dealtNow = plagueBefore - ((actor.system?.health?.value ?? 0) + (Number(actor.system?.health?.temp) || 0));
          try {
            const { sanguinePlagueAfter } = await import("./death-knight-talents.mjs");
            const said = await sanguinePlagueAfter(hand, dealtNow);
            if (said) lines.push(said);
          } catch (err) {
            console.warn("azeroth-rpg | Sanguine Plague", err);
          }
          const { spreadBloodPlague } = await import("./death-knight.mjs");
          lines.push(...await spreadBloodPlague({ carrier: actor, knight: hand }));
        }
      } else if (tick.kind === "damage") {
        // 08 §12's *N damage a turn*, which names no type: the printed number
        // lands, and no Armor Point or Ward reduces it (D-770, a reading for
        // the lead). A blow of no type and no attack, by the poisoner's hand -
        // **halved where that hand is under 04's Drawn Across** (*the damage it deals
        // is halved, rounded down*; the B3 review: no `resolveDamage` meets it).
        const dealt = halvedAmount(amount, dealtHalvedBy(hand));
        if (dealt > 0) await actor.applyDamage(dealt, { struck: true, attack: false, location: "body", type: null, by: hand });
        lines.push(game.i18n.format("AZEROTH.Tick.Untyped", { name: actor.name, amount: dealt, source: spell.name }));
      } else if (tick.kind === "mana") {
        // **02 §7's MANA TIDE** (O-784): Mana on the creature's Mana pool alone, judged by the pure
        // law (`rules/ticks.mjs#manaTickGain`: a Mana pool, not down, to its maximum) and written
        // as ONE delta inside the pool queue (`pool-writes.mjs#adjustPool`, D-1086). This runs on
        // the active GM's client, as every turn-start beat does (D-627), so no query is needed.
        // The line says what moved, and nothing where nothing did.
        const defeated = CONFIG.specialStatusEffects?.DEFEATED ?? "dead";
        const pool = manaPool(actor.poolSnapshot?.() ?? []);
        const gain = manaTickGain({ pool, amount, down: actor.statuses?.has?.(defeated) === true });
        if (gain > 0) {
          const moved = await adjustPool(actor, { kind: pool.kind, name: pool.name, itemId: pool.itemId ?? null }, gain);
          const n = Math.max(0, (moved?.after ?? 0) - (moved?.before ?? 0));
          if (n > 0) lines.push(game.i18n.format("AZEROTH.Tick.Mana", { name: actor.name, n, source: spell.name }));
        }
      } else {
        // **08 §20's THE DREAM'S BOUNTY** (the Idol of the Dreamer: *A spell cast by a
        // Druid carrying it that restores Health at the start of a creature's turn
        // restores 1 more Health each time*; D-911): a SPELL's heal tick, off the
        // caster's aggregate as it stands now, so the Idol set down gives nothing more.
        const bounty = spell.isSpell ? Math.max(0, Math.trunc(Number(hand?.system?.signatureEffects?.tickHealBonus)) || 0) : 0;
        for (const line of await strikeFromArea({ actor, caster: hand, spell, heal: amount + bounty })) lines.push(line);
      }
      }
      // THE COUNTDOWN: one a turn start, and the effect goes at its last.
      const next = tickCountdown(tick);
      const still = actor.effects.get(id);
      if (!next || !still || !actorInWorld(actor)) continue;
      if (next.delete) {
        await still.delete();
        lines.push(game.i18n.format("AZEROTH.Tick.Ended", { name: actor.name, source: spell.name }));
      } else {
        // A RISING tick (07's Agonizing Flames, D-1500) writes the next landing's amount
        // beside its count, in the same update (`rules/ticks.mjs#tickCountdown`).
        // A sustained rising tick (Soul Reaper; D-1712) has no count, so only its amount moves.
        await still.update({
          ...(next.rounds !== undefined ? { [`flags.azeroth-rpg.${TICK_FLAG}.rounds`]: next.rounds } : {}),
          ...(next.amount !== undefined ? { [`flags.azeroth-rpg.${TICK_FLAG}.amount`]: next.amount } : {})
        });
      }
    } catch (err) {
      console.warn("azeroth-rpg | a tick did not land", err);
    }
  }
  return lines;
}

/**
 * **LAY A TICK BY A DOOR OF ITS OWN** (08 §12's poisons after a failed Test,
 * O-114): one Active Effect named for what laid it, carrying the tick and the
 * span the caller worked out. A second laying of the same thing by the same
 * hand replaces the first - D-657's rule for a spell cast twice.
 *
 * @param {Actor} actor
 * @param {{tick: object, img?: string|null, origin?: string|null, timing?: object}} o
 * @returns {Promise<ActiveEffect|null>}
 */
export async function layTickOn(actor, { tick, img = null, origin = null, timing = {}, replace = true } = {}) {
  if (!actor || !hasTick(tick) || !actorInWorld(actor)) return null;
  const stale = (replace ? tickEffectsOf(actor, { all: true }) : [])
    .filter(e => {
      const held = tickOn(e);
      return held.name === tick.name && (held.source ?? null) === (tick.source ?? null);
    })
    .map(e => e.id);
  if (stale.length) await actor.deleteEmbeddedDocuments("ActiveEffect", stale);
  if (!actorInWorld(actor) || stale.some(id => actor.effects.get(id))) return null;
  const [made] = await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: tick.name || game.i18n.localize("AZEROTH.Tick.Label"),
    img: img ?? POISON_ICON,
    origin,
    description: "",
    ...(timing ?? {}),
    flags: { "azeroth-rpg": { [TICK_FLAG]: foundry.utils.deepClone(tick) } }
  }]);
  return made && actorInWorld(actor) && actor.effects.get(made.id) === made ? made : null;
}

/**
 * **END ONE TICK OF THIS KIND THAT THIS HAND LAID** (Swiftmend, D-771): the
 * one named, else the first by id (`rules/ticks.mjs#tickToEnd`). Refused in
 * words where this client may not write on the creature. Resolves to what was
 * ended, or null.
 *
 * @param {Actor} target
 * @param {{from?: Actor|string|null, kind?: "heal"|"damage", effectId?: string|null}} [o]
 * @returns {Promise<{id: string, name: string, tick: object}|null>}
 */
export async function endTick(target, { from = null, kind = "heal", effectId = null } = {}) {
  if (!target || !actorInWorld(target)) return null;
  const hand = typeof from === "string" ? from : (from?.uuid ?? null);
  const rows = tickEffectsOf(target, { all: true }).map(e => ({ id: e.id, tick: tickOn(e) }));
  const id = tickToEnd(rows, { from: hand, kind, id: effectId });
  if (!id) return null;
  if (!target.isOwner) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Tick.NotYours", { name: target.name }));
    return null;
  }
  const effect = target.effects.get(id);
  if (!effect) return null;
  const tick = foundry.utils.deepClone(tickOn(effect));
  const name = effect.name;
  const deleted = await effect.delete();
  if (deleted?.id !== id || !actorInWorld(target) || target.effects.has(id)) return null;
  return { id, name, tick };
}

/** The query that ends a tick, and gives what ending it gives, on the GM's client (D-771). */
export const END_TICK_QUERY = "azeroth-rpg.endTick";

/**
 * **A POISON'S TICK TAKES HOLD** (08 §12, O-114): the ONE landing a failed
 * Resilience Test (`dice/chat.mjs#rollResists`) and 04's Coated Blades at rank 2
 * (*the poison needs no Test to take hold*; D-773) both use. *For 3 turns* is
 * counted at the creature's turn starts, so a counted poison on a creature in no
 * fight has nothing to end it and is not laid (the D-770 review, item A); the
 * span is the creature's own rounds.
 *
 * @param {Actor} actor  the creature the poison takes
 * @param {object} tick  the laid tick the card stamped
 * @returns {Promise<{landed: boolean, reason: "noTick"|"noClock"|"refused"|null}>}
 */
export async function poisonTakesHold(actor, tick) {
  if (!actor || !hasTick(tick)) return { landed: false, reason: "noTick" };
  const rounds = tick.rounds ?? null;
  if (!tickHasClock(tick, { duration: rounds ? { value: rounds, units: "rounds" } : null, carrierInFight: Boolean(actor.activeFight?.()) })) {
    return { landed: false, reason: "noClock" };
  }
  const timing = rounds ? (spellTiming(actor, { value: rounds, units: "rounds", expiry: "turnEnd" }) ?? {}) : {};
  const made = await layTickOn(actor, { tick, origin: tick.source ?? null, timing });
  return { landed: Boolean(made), reason: made ? null : "refused", effectId: made?.id ?? null };
}

/** The query that lays a poison's tick with no Test, on the GM's client (D-773). */
export const LAY_POISON_QUERY = "azeroth-rpg.layPoison";

/**
 * The GM-side handler: the asker must own the poisoner, whose hand the tick
 * records (`tick.source`), and the creature is the GM's to write.
 */
export async function layPoisonQueryHandler({ victimUuid = null, tick = null } = {}, { user = null } = {}) {
  const victim = victimUuid ? await fromUuid(victimUuid) : null;
  if (!victim || victim.documentName !== "Actor") throw new Error(game.i18n.localize("AZEROTH.Card.TargetGone"));
  if (!hasTick(tick)) throw new Error(game.i18n.localize("AZEROTH.Card.TargetGone"));
  const poisoner = tick.source ? await fromUuid(tick.source) : null;
  if (user && (poisoner?.documentName !== "Actor" || !poisoner.testUserPermission(user, "OWNER"))) {
    throw new Error(game.i18n.format("AZEROTH.Reaction.Refuse.NotYours", { name: poisoner?.name ?? "" }));
  }
  return poisonTakesHold(victim, tick);
}

/**
 * **A POISON WITH NO TEST, LANDED ON THE CREATURE STRUCK** (04's Coated Blades at
 * rank 2, D-773): here where this client owns it, through the active GM's client
 * otherwise (`LAY_POISON_QUERY`), never `game.socket`.
 *
 * @param {{victim: Actor|null, tick: object}} o
 * @returns {Promise<{landed: boolean, reason: string|null}>}
 */
export async function layPoison({ victim = null, tick = null } = {}) {
  if (!victim) return { landed: false, reason: "gone" };
  if (victim.isOwner) return poisonTakesHold(victim, tick);
  const gm = game.users?.activeGM ?? null;
  if (!gm) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Tick.NoGM", { name: victim.name }));
    return { landed: false, reason: "error" };
  }
  try {
    const done = await gm.query(LAY_POISON_QUERY, { victimUuid: victim.uuid, tick: foundry.utils.deepClone(tick) }, { timeout: 15000 });
    return done && typeof done === "object" ? { landed: done.landed === true, reason: done.reason ?? null, effectId: done.effectId ?? null } : { landed: false, reason: "error" };
  } catch (err) {
    ui.notifications?.warn(err.message);
    return { landed: false, reason: "error" };
  }
}

/**
 * **A TICK A HAND LAYS BY A DOOR OF ITS OWN** (04's Ignite, D-775): the door Coated
 * Blades' poison takes (`layPoison`), which judges nothing about poisons - the
 * tick's clock (`poisonTakesHold`), and on the GM's client that the asker owns the
 * hand the tick records (`layPoisonQueryHandler`). One door, two names, so a reader
 * of Ignite's call does not take it for a poison.
 */
export const layTickBy = (o = {}) => layPoison(o);

/**
 * Whether a creature carries a tick of this kind that this hand laid - the
 * judgement Swiftmend asks BEFORE anything is paid (D-768's order, D-771). It
 * reads every effect, switched off or not, as `endTick` does.
 *
 * @param {Actor|null} target
 * @param {{from?: Actor|string|null, kind?: "heal"|"damage"}} [o]
 * @returns {{id: string, name: string}|null}
 */
export function tickLaidBy(target, { from = null, kind = "heal" } = {}) {
  if (!target) return null;
  const hand = typeof from === "string" ? from : (from?.uuid ?? null);
  const rows = tickEffectsOf(target, { all: true }).map(e => ({ id: e.id, tick: tickOn(e) }));
  const id = tickToEnd(rows, { from: hand, kind });
  if (!id) return null;
  return { id, name: target.effects.get(id)?.name ?? "" };
}

/**
 * Where this client may write the creature: end the tick, then give the heal.
 * Nothing is healed where nothing was ended.
 */
async function endAndHealHere({ target, from, kind, heal, effectId = null }) {
  const ended = await endTick(target, { from, kind, effectId });
  if (!ended) return { ended: null, healed: 0 };
  const before = target.system?.health?.value ?? 0;
  const amount = Math.max(0, Math.trunc(Number(heal)) || 0);
  if (amount > 0) await target.applyHealing(amount, { from: typeof from === "string" ? null : from, givenBy: typeof from === "string" || !from ? "other" : null, feature: true });
  const healed = Math.max(0, (target.system?.health?.value ?? before) - before);
  return { ended: { id: ended.id, name: ended.name }, healed };
}

/**
 * The GM-side handler: the asker must own the hand that laid the tick (the
 * caster), and the creature is the GM's to write. A refusal travels back as the
 * thrown error.
 */
export async function endTickQueryHandler({ targetUuid = null, casterUuid = null, kind = "heal", heal = 0, effectId = null } = {}, { user = null } = {}) {
  const writerId = game.user?.id;
  if (!game.user?.isGM || game.users?.activeGM?.id !== writerId) throw new Error(game.i18n.localize("AZEROTH.Card.TargetGone"));
  const target = targetUuid ? await fromUuid(targetUuid) : null;
  if (!target || target.documentName !== "Actor") throw new Error(game.i18n.localize("AZEROTH.Card.TargetGone"));
  const caster = casterUuid ? await fromUuid(casterUuid) : null;
  if (user && (caster?.documentName !== "Actor" || !caster.testUserPermission(user, "OWNER"))) {
    throw new Error(game.i18n.format("AZEROTH.Reaction.Refuse.NotYours", { name: caster?.name ?? "" }));
  }
  const talent = caster?.takenTalents?.().find(t => talentEffect(t.className, t.identifier, t.race)?.onUse?.ends === "healTick");
  const rule = talent && talentEffect(talent.className, talent.identifier, talent.race);
  const expected = rule?.grants?.heal ? evaluateAmount(rule.grants.heal, {
    tier: caster.system?.tier ?? 1, level: caster.system?.level ?? 1, rank: talent.taken, sl: 0
  }) : null;
  if (!talent || kind !== "heal" || typeof effectId !== "string" || !effectId || heal !== expected
    || game.user.id !== writerId || game.users?.activeGM?.id !== writerId)
    throw new Error(game.i18n.format("AZEROTH.Swiftmend.NoTick", { name: "Swiftmend", target: target.name }));
  if (caster.uuid !== target.uuid && !allyOf(caster, target))
    throw new Error(game.i18n.format("AZEROTH.Laid.NotFriendly", { name: "Swiftmend", target: target.name }));
  return endAndHealHere({ target, from: caster ?? casterUuid, kind, heal, effectId });
}

/**
 * **END ONE OF YOUR ONGOING HEALING EFFECTS, AND HEAL AT ONCE** (04's
 * Swiftmend: *end one of your ongoing healing effects on a friendly target.
 * That target immediately restores Health equal to twice your tier plus your
 * rank*; D-771). Here where this client owns the target, through the active
 * GM's client otherwise (`END_TICK_QUERY`). Resolves to what was ended and
 * healed - `ended` null where nothing was.
 *
 * @param {{target: Actor, from: Actor, kind?: "heal"|"damage", heal?: number}} o
 * @returns {Promise<{ended: {id: string, name: string}|null, healed: number}>}
 */
export async function endTickAndHeal({ target, from, kind = "heal", heal = 0, effectId = null } = {}) {
  if (!target || !from) return { ended: null, healed: 0 };
  const gm = game.users?.activeGM ?? null;
  if (!target.isOwner && !gm) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Tick.NoGM", { name: target.name }));
    return { ended: null, healed: 0 };
  }
  try {
    if (target.isOwner) return await endAndHealHere({ target, from, kind, heal, effectId });
    const done = await gm.query(END_TICK_QUERY, { targetUuid: target.uuid, casterUuid: from.uuid, kind, heal, effectId }, { timeout: 15000 });
    return done && typeof done === "object" ? { ended: done.ended ?? null, healed: Number(done.healed) || 0 } : { ended: null, healed: 0 };
  } catch (err) {
    ui.notifications?.warn(err.message);
    return { ended: null, healed: 0 };
  }
}

/**
 * The card's *Each turn* line for a laid tick, in words: what lands, and for
 * how long. Null where there is no tick.
 *
 * @param {object} tick  a laid tick (`rules/ticks.mjs#layTick`)
 * @returns {{text: string, note: string}|null}
 */
export function tickWords(tick) {
  const parts = tickLineParts(tick);
  if (!parts) return null;
  const text = parts.kind === "heal"
    ? game.i18n.format("AZEROTH.Tick.Line.heal", { amount: parts.amount })
    : parts.type
      ? game.i18n.format("AZEROTH.Tick.Line.damage", { amount: parts.amount, type: game.i18n.localize(AZEROTH.schools[parts.type] ?? parts.type) })
      : game.i18n.format("AZEROTH.Tick.Line.untyped", { amount: parts.amount });
  const span = parts.span === "rounds"
    ? game.i18n.format("AZEROTH.Tick.Span.rounds", { n: parts.rounds })
    : game.i18n.localize(`AZEROTH.Tick.Span.${parts.span}`);
  const note = [span, parts.spellpower ? game.i18n.localize("AZEROTH.Tick.Spellpower") : null, game.i18n.localize("AZEROTH.Tick.LaidBy")]
    .filter(Boolean).join(" · ");
  return { text, note };
}
