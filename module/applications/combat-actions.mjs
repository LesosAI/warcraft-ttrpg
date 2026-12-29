/**
 * The fight's controls (D-627, D-694): Guard, Disengage, Ready, the Ranger's
 * mark, leaving a shape (D-769), a rider paid before the blow (D-770). Shared by
 * the Combat tab and the tracker row; the
 * rules are in `rules/momentum.mjs` and `rules/reactions.mjs`, and this is the
 * Foundry around them.
 */

import { AZEROTH } from "../config.mjs";
import { lossOnGuard } from "../rules/momentum.mjs";
import { canReact, readyEntry } from "../rules/reactions.mjs";
// Who holds a mover with Anchor (04, D-772).
import { allyOf } from "../canvas/engaged.mjs";
// 02's Quarry carried to the next mark (the class adjustment pass, D-2229).
import { QUARRY_DOWN_FLAG, quarryKept } from "../rules/class-pass.mjs";
import { reactionStateOf, rollWithDialog, unansweredOf } from "./actions.mjs";
// Hiding (D-717): the law, and the one place the status is written.
import { STEALTH_SKILL, markStealth, stealthAllowed } from "../rules/stealth.mjs";
// A Skill Test's rows come through one door (05 §1, D-810).
import { skillRowsFor } from "../rules/skills.mjs";
import { conceal, isHidden, reveal } from "../effects/stealth.mjs";
// A shape is left through its one writer (D-769).
import { leaveShape, shapeLabel, swiftLeaveCounter } from "../documents/shapes.mjs";
import { FREE_SHIFT_MARK, SAVAGE_SHIFT, freeShift, leaveCost } from "../rules/shapes.mjs";
// What the next spell that turn was promised (04's Predator's Swiftness, D-771).
import { nextSpellGrants } from "../rules/talent-effects.mjs";
import { layNextSpell } from "../effects/next-spell.mjs";
// A rider paid before the blow (D-770; the lead: *"Either order"*).
import { RIDER_REFUSALS, primeJudgement, settleRiders } from "../rules/riders.mjs";
import { poolLabel, riderReason } from "../helpers/rider-words.mjs";
// The Spirit Realm closes the fight's own controls (06 §10; the B3 review).
import { realmRefusalFor } from "../effects/spirit-realm.mjs";
// R6's readied Attack (the class talent audit; D-1864).
import { ATTACKS_PER_TURN, readiedAttackRefusal } from "../rules/initiative.mjs";
// 02's Warrior Charge pressed before the blow (D-2540).
import { CHARGE_FEATURE, CHARGE_PRIMED_FLAG, CHARGE_REFUSALS, CHARGE_TURN_MARK, chargeJudgement, chargeMoment } from "../rules/warrior-charge.mjs";
import { turnMark } from "../rules/class-answers.mjs";
import { refuseFalseHold } from "../effects/perceptions.mjs";

const { DialogV2 } = foundry.applications.api;

function fightOf(actor) {
  return actor.activeFight?.() ?? null;
}

/**
 * **THE SPIRIT REALM REFUSES THE FIGHT'S OWN CONTROLS** (06 §10: *You cannot touch the
 * living world*; the B3 review): Guard, Disengage, Ready, Hide, the Ranger's mark and a
 * rider paid before the blow are the living world's - the realm's one Half-Action is
 * spent on 06 §10's own five - so each is refused in words before anything is asked or
 * spent. True where it was refused.
 *
 * @param {Actor} actor
 * @returns {boolean}
 */
function realmBars(actor) {
  const spirit = realmRefusalFor(actor, "action");
  if (spirit) ui.notifications?.warn(spirit);
  return Boolean(spirit);
}

function combatantOf(actor) {
  const combat = fightOf(actor);
  return combat ? combat.getCombatantsByActor(actor)?.[0] ?? null : null;
}

/**
 * Guard (05 SS10, SS11): a Half-Action; attackers have a Bane against you
 * until your next turn; you lose all Momentum - unless Unbroken keeps the
 * Rage, once an encounter, which is asked and never assumed.
 *
 * Every button works outside a fight (the lead, 2026-09-04): the tracker's
 * budget is spent only where there is a tracker, and the state, the loss
 * and the card land either way.
 */
export async function guard(actor) {
  if (realmBars(actor)) return null;
  const combatant = combatantOf(actor);
  if (combatant) {
    // A GM out of the creature's turn spends nothing (O-787; `workflows.spendOrFreeOfTurn`).
    const spent = await game.system.azeroth.workflows.spendOrFreeOfTurn(actor, combatant, "half");
    if (!spent.ok) return null;
  }
  if (!actor.statuses?.has("guarded")) await actor.toggleStatusEffect("guarded", { active: true });
  const unbroken = actor.items?.find(i => i.type === "feature" && i.name === "Unbroken") ?? null;
  let kept = false;
  if (unbroken?.system?.uses?.per && unbroken.system.available) {
    kept = await DialogV2.confirm({
      window: { title: unbroken.name },
      content: `<p>${game.i18n.localize("AZEROTH.Combat.UnbrokenAsk")}</p>`,
      rejectClose: false
    }) === true;
    if (kept) await unbroken.update({ "system.uses.value": Math.max(0, unbroken.system.uses.value - 1) });
  }
  const pools = (actor.poolSnapshot?.() ?? []).filter(p => p.kind === "momentum" && (p.value ?? 0) > 0);
  const updates = pools
    .map(p => ({ itemId: p.itemId, kind: "momentum", value: lossOnGuard(p, { unbroken: kept }) }))
    .filter((u, i) => u.value !== pools[i].value);
  if (updates.length) await actor.updatePool(updates);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p class="azeroth-drain">${game.i18n.format(kept ? "AZEROTH.Combat.GuardedKept" : "AZEROTH.Combat.GuardedCard", { name: actor.name })}</p>`,
    flags: { "azeroth-rpg": { kind: "guard" } }
  });
  return true;
}

/**
 * Disengage (05's Half-Action table, D-694): *Move up to your Speed without
 * provoking Opportunity Attacks.*
 *
 * **The Half-Action paid here IS the Move.** 05 does not give Disengage a cost
 * of its own on top of moving - it is a Move that provokes nothing - so the
 * combatant's `moveHalves` is stepped with it and `spendMovement` finds the
 * first Speed's worth of feet already paid for. Without that a Disengage and
 * the walk it buys would take the whole turn, and a character could never
 * disengage and do anything else.
 *
 * The state is lifted at the END of the mover's own turn (`_onEndTurn`): it
 * pays for a Move that turn and nothing more.
 *
 * **The Half-Action and the Move are one write** (D-761),
 * `AzerothCombatant#spendMoveAction`: two writes left the limit reading the
 * Half-Action spent and the Move not yet paid, and a drag straight after the
 * press was refused a Move it had just bought.
 */
export async function disengage(actor) {
  if (realmBars(actor)) return null;
  // **WHAT BARS A DISENGAGE, ASKED AT THE ONE DOOR EVERY DISENGAGE ASKS** (the F4b review, S5):
  // an Anchor the creature is Engaged with (04's Anchor, D-772), Heavy Hours' Decay at rank 2,
  // Relentless Advance over a Slowed creature within reach, and Chains of Ice's own Slowed -
  // refused in words before the Half-Action is spent (D-768's order).
  const { refuseDisengage } = await import("../effects/disengage-bars.mjs");
  if (await refuseDisengage(actor)) return null;
  const combatant = combatantOf(actor);
  if (combatant) {
    const spent = await combatant.spendMoveAction();
    if (!spent.ok) return null;
  }
  if (!actor.statuses?.has("disengaging")) await actor.toggleStatusEffect("disengaging", { active: true });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p class="azeroth-drain">${game.i18n.format("AZEROTH.Combat.DisengagedCard", { name: actor.name })}</p>`,
    flags: { "azeroth-rpg": { kind: "disengage" } }
  });
  return true;
}

/**
 * **A STEALTH TEST, OPPOSED** (05 §5's Opposed DC; D-717's Hide): the spec the
 * roll dialog takes - Hide's own, and 04's Preparation's (*make a Stealth Test,
 * opposed by Perception*; D-773), so the two cannot read the Test differently.
 *
 * @param {Actor} actor
 */
export function stealthTestSpec(actor) {
  return {
    kind: "skill",
    skill: STEALTH_SKILL,
    dc: AZEROTH.OPPOSED_DC,
    title: game.i18n.localize(AZEROTH.skills[STEALTH_SKILL]),
    // The one door (05 §1, D-810): the skill modifier, the Proficiency Bonus and
    // the Rank, read off either kind of actor (`rules/skills.mjs#skillRankOf`).
    modifiers: skillRowsFor(actor, STEALTH_SKILL)
  };
}

/**
 * Hide (D-717): a free Stealth Test, once a round.
 *
 * **THE BOOK HAS NO HIDDEN CONDITION** and this does not add one (O-113). 02
 * §8 gives Stealth as *moving unseen and unheard, opposed by Perception*, 05
 * §5 sets an Opposed Test at DC 12, and what carries the result is CORE's own
 * `invisible` status - the one thing in Foundry that takes a token off the
 * other players' screens while its owner keeps control and vision of it.
 *
 * **It spends nothing.** The lead's ruling: the button sits beside Guard,
 * Disengage and Ready and costs no Half-Action, so the round is the only bound
 * and the combatant's own round flag is what counts it - the same flag 08 §5's
 * Fast has been marked on since D-662, rather than a second clock.
 *
 * The DC travels to the dialog, which is the authority on it (D-601); a
 * dismissed dialog rolls nothing, spends nothing and marks nothing.
 */
export async function hide(actor, event = null) {
  if (realmBars(actor)) return null;
  const combat = fightOf(actor);
  const combatant = combatantOf(actor);
  const may = stealthAllowed(combatant?.getFlag("azeroth-rpg", "round") ?? null, combat?.round ?? null);
  if (!may.ok) {
    ui.notifications?.warn(game.i18n.localize(may.reason));
    return null;
  }
  const card = await rollWithDialog(actor, stealthTestSpec(actor), event);
  if (!card) return null;
  if (combat && combatant?.isOwner) {
    await combatant.setFlag("azeroth-rpg", "round",
      markStealth(combatant.getFlag("azeroth-rpg", "round") ?? null, combat.round));
  }
  if (card.rolls?.[0]?.outcome?.success !== true) return card;
  await conceal(actor);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p class="azeroth-drain">${game.i18n.format("AZEROTH.Combat.Hid", { name: actor.name })}</p>`,
    flags: { "azeroth-rpg": { kind: "stealth" } }
  });
  return card;
}

/**
 * Step out of hiding by hand (D-717): the chip's x on the Combat tab.
 *
 * `force`, because the chip is drawn off the STATUS and so appears for a GM's
 * own hand-toggled invisibility too - and a control that draws and does
 * nothing is the fault this system keeps fixing (D-681). Attacking and casting
 * reveal through the same door without `force`, so a wraith that was made
 * invisible by the GM stays invisible when it swings.
 */
export async function clearHidden(actor) {
  if (!isHidden(actor)) return null;
  await reveal(actor, { force: true });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p class="azeroth-drain">${game.i18n.format("AZEROTH.Combat.Revealed", { name: actor.name })}</p>`,
    flags: { "azeroth-rpg": { kind: "stealth" } }
  });
  return true;
}

/**
 * Ready (05's Half-Action table, D-694): *Name a trigger and an action. When
 * the trigger occurs, spend your Reaction to take it.*
 *
 * **Both halves are prose and stay prose** (D2 §12). Nothing here detects a
 * trigger and nothing ever will: a vocabulary of triggers would be the tool
 * deciding what a table may wait for. The entry is a record, the card carries
 * the words, and somebody presses the button when it happens.
 *
 * The dialog opens BEFORE the Half-Action is paid, so a dismissed one costs
 * nothing - the same bargain every roll dialog makes.
 */
export async function ready(actor) {
  // Refused before the dialog opens, so nothing is asked for nothing.
  if (realmBars(actor)) return null;
  // A creature under Hex or Polymorph readies nothing it could take (D-808).
  if (actor?.refuseForcedShape?.("ready")) return null;
  const asked = await askForReady();
  if (!asked) return null;
  return readyWith(actor, asked);
}

/**
 * The half of Ready that does not ask, so a test drives it without clicking
 * (CLAUDE.md §5's `apply(state)`) and a macro can name both halves.
 */
export async function readyWith(actor, { trigger = "", action = "", attack = false } = {}) {
  if (realmBars(actor)) return null;
  if (actor?.refuseForcedShape?.("ready")) return null;
  const combat = fightOf(actor);
  const combatant = combatantOf(actor);
  if (!combat || !combatant) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Combat.ReadyNeedsFight"));
    return null;
  }
  const made = readyEntry({ trigger, action, attack, round: combat.round, turn: combat.turn });
  if (!made.ok) {
    ui.notifications?.warn(game.i18n.localize(made.reason));
    return null;
  }
  // A GM out of the creature's turn spends nothing (O-787; `workflows.spendOrFreeOfTurn`).
  const spent = await game.system.azeroth.workflows.spendOrFreeOfTurn(actor, combatant, "half");
  if (!spent.ok) return null;
  await combatant.setFlag("azeroth-rpg", "ready", made.entry);
  await postReadyCard(actor, made.entry);
  return made.entry;
}

/** The two prose fields, in `canvas/measure.mjs`'s dialog shape. */
async function askForReady() {
  const trigger = game.i18n.localize("AZEROTH.Combat.ReadyTrigger");
  const action = game.i18n.localize("AZEROTH.Combat.ReadyAction");
  return DialogV2.wait({
    id: "azeroth-ready-dialog",
    classes: ["azeroth", "azeroth-roll-dialog"],
    window: { title: game.i18n.localize("AZEROTH.Combat.ReadyTitle") },
    position: { width: 420 },
    content: `<div class="azeroth-dialog">
      <div class="azeroth-dialog-row"><label for="azeroth-ready-trigger">${trigger}</label>
        <input type="text" id="azeroth-ready-trigger" name="trigger" autofocus
               placeholder="${game.i18n.localize("AZEROTH.Combat.ReadyTriggerHint")}"></div>
      <div class="azeroth-dialog-row"><label for="azeroth-ready-action">${action}</label>
        <input type="text" id="azeroth-ready-action" name="action"
               placeholder="${game.i18n.localize("AZEROTH.Combat.ReadyActionHint")}"></div>
      <div class="azeroth-dialog-row"><label for="azeroth-ready-attack">${game.i18n.localize("AZEROTH.Combat.ReadyIsAttack")}</label>
        <input type="checkbox" id="azeroth-ready-attack" name="attack"></div>
    </div>`,
    rejectClose: false,
    buttons: [{
      action: "ready", label: "AZEROTH.Combat.ReadySave", default: true,
      callback: (event, button) => ({
        trigger: button.form.elements.trigger?.value ?? "",
        action: button.form.elements.action?.value ?? "",
        // R6 (the class talent audit's final review): the readier says whether it is an Attack; nothing reads the words.
        attack: button.form.elements.attack?.checked === true
      })
    }]
  });
}

/**
 * The offer, as a card. **The button belongs to whoever owns the readier** -
 * `dice/chat.mjs` strips a `data-reaction-owner` row from every other client -
 * and the GM owns every actor, so the table's own call to fire it is a click
 * either way.
 */
async function postReadyCard(actor, entry) {
  const { renderTemplate } = foundry.applications.handlebars;
  const content = await renderTemplate("systems/azeroth-rpg/templates/chat/reaction-card.hbs", {
    cardClass: "azeroth-card-attack",
    title: game.i18n.localize("AZEROTH.Reaction.Readied"),
    name: actor.name,
    // **TWO LABELLED LINES, never a sentence the trigger is dropped into.**
    // 05 says *name a trigger*, so the words are the player's and any frame
    // built around them reads as broken English half the time: *is waiting for
    // he steps out from behind the pillar* was the first one this printed. The
    // card's band already says whose it is.
    text: game.i18n.format("AZEROTH.Combat.ReadyCard", { trigger: entry.trigger }),
    detail: game.i18n.format("AZEROTH.Combat.ReadyCardAction", { action: entry.action }),
    note: game.i18n.localize("AZEROTH.Reaction.ReadiedNote"),
    ownerUuid: actor.uuid,
    readied: true
  });
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content,
    flags: { "azeroth-rpg": { kind: "reaction", reaction: "readied", actorUuid: actor.uuid } }
  });
}

/** Stand down: the readied action is dropped and the Half-Action stays spent. */
export async function clearReady(actor) {
  const combatant = combatantOf(actor);
  if (combatant?.getFlag("azeroth-rpg", "ready")) await combatant.unsetFlag("azeroth-rpg", "ready");
  return null;
}

/**
 * *The action you named, when the trigger fires* (06 §6).
 *
 * The trigger is the table's judgement, so this is only ever reached by a
 * press. It spends the Reaction, says in chat what was taken, and drops the
 * entry - what the action IS stays prose, and the player does it through the
 * doors they would have used on their turn.
 */
export async function takeReadied(actor, { messageId = null } = {}) {
  if (!actor) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Reaction.Refuse.Gone"));
    return null;
  }
  if (!actor.isOwner) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Reaction.Refuse.NotYours", { name: actor.name }));
    return null;
  }
  // A creature under Hex or Polymorph takes no Reaction (D-808), before it is spent.
  if (actor.refuseForcedShape?.("reaction")) return null;
  // **AGAINST WHOM** (door 14, the B1 review: no creature may take a Reaction against one
  // Wind Walk or Bladestorm holds): the trigger is the table's to name, so the readied
  // action answers the creature the user has targeted, and is refused against one the
  // state holds - a creature this client counts as the user's ally is answered FOR.
  const aimed = [...(game.user?.targets ?? [])].find(t => t.actor)?.actor ?? null;
  const against = aimed && aimed.uuid !== actor.uuid && !allyOf(actor, aimed) ? aimed : null;
  const may = canReact("readied", reactionStateOf(actor, { messageId, against }));
  if (!may.ok) {
    ui.notifications?.warn(game.i18n.format(may.reason, {
      name: actor.name, reaction: game.i18n.localize(AZEROTH.reactions.readied), source: unansweredOf(against).join(", ")
    }));
    return null;
  }
  // **A READIED ATTACK IS JUDGED BEFORE THE REACTION IS SPENT** (R6; the wave 1 review): one that
  // would be the turn's third Attack is refused in words with nothing spent - an action the Ready door
  // recorded as an Attack (the entry's `attack`), never one guessed from its words (the final review).
  const readyNow = combatantOf(actor);
  const readiedRefusal = readyNow ? readiedAttackRefusal(readyNow.budget ?? null, readyNow.getFlag?.("azeroth-rpg", "ready") ?? null) : null;
  if (readiedRefusal) {
    ui.notifications?.warn(game.i18n.format(readiedRefusal, { n: ATTACKS_PER_TURN }));
    return null;
  }
  if (!(await game.system.azeroth.workflows.spendTurnBudget(actor, "reaction"))) return null;
  await actor.setFlag("azeroth-rpg", "reacted", { messageId: messageId ?? null, reaction: "readied" });
  // **THE ACTION THE READY PAID FOR, TAKEN NOW** (05: *When the trigger occurs, spend
  // your Reaction to take it*; the lead: *"Refuse off-turn Half-Actions"*): the
  // Half-Action the Ready spent on the readier's turn, handed back to be taken at once,
  // so the door the action is taken through - an attack, a cast, a Use - charges
  // nothing more and is not refused outside the readier's turn
  // (`rules/initiative.mjs#grantAtOnce`). The turn's reset takes an unspent one away.
  const readier = combatantOf(actor);
  if (readier?.isOwner) await readier.grantAtOnce(1);
  await clearReady(actor);
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p class="azeroth-drain">${game.i18n.format("AZEROTH.Reaction.ReadiedTaken", { name: actor.name, action: may.with })}</p>`,
    flags: { "azeroth-rpg": { kind: "reaction", reaction: "readied" } }
  });
}

/**
 * The Ranger's mark (02 SS7): free, once a turn in a fight; Quarry builds
 * only against it, and marking anything else empties the pool. The mark is
 * the first targeted token. **It ends when the creature drops to 0 Health or the
 * encounter ends** (the class adjustment pass, D-2229; it used to outlive the
 * fight): the death watch turns it into a `markDown` record of where in the fight
 * it dropped, and the next creature marked before the end of the Ranger's next
 * turn keeps the Quarry (`rules/class-pass.mjs#quarryKept`); `effects/class-pass.mjs`
 * clears both when the fight is deleted.
 */
export async function markQuarry(actor) {
  const quarry = (actor.poolSnapshot?.() ?? []).find(p => p.kind === "momentum" && p.name === "quarry") ?? null;
  if (!quarry) return null;
  if (realmBars(actor)) return null;
  if (refuseFalseHold(actor, game.i18n.localize("AZEROTH.Combat.Mark"))) return null;
  const token = [...(game.user?.targets ?? [])][0] ?? null;
  if (!token) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Card.NoTargets"));
    return null;
  }
  const combatant = combatantOf(actor);
  const combat = fightOf(actor);
  if (combatant && combat) {
    const marked = combatant.getFlag("azeroth-rpg", "marked");
    if (marked && marked.round === combat.round && marked.turn === combat.turn) {
      ui.notifications?.warn(game.i18n.localize("AZEROTH.Combat.MarkedThisTurn"));
      return null;
    }
  }
  const current = actor.getFlag("azeroth-rpg", "mark") ?? null;
  const down = actor.getFlag("azeroth-rpg", QUARRY_DOWN_FLAG) ?? null;
  const next = { tokenId: token.id, actorId: token.actor?.id ?? null, name: token.name };
  // **WHETHER THE NEW MARK KEEPS THE QUARRY** (02: *Marking a different creature empties your Quarry. When
  // your mark drops to 0 Health, the next creature you mark before the end of your next turn keeps your
  // Quarry*): a mark the death watch missed (no GM online when it fell) that stands at 0 Health now counts as
  // dropped now (MY READING: the lenient side, since its drop cannot be placed).
  const markActor = current ? (canvas?.tokens?.get?.(current.tokenId)?.actor ?? (current.actorId ? game.actors?.get(current.actorId) : null)) : null;
  const fallenNow = Boolean(current && markActor && (Number(markActor.system?.health?.value) || 0) <= 0);
  const dropped = fallenNow ? { combatId: combat?.id ?? null, round: combat?.round ?? 0, turn: combat?.turn ?? 0 }
    : (!current && down ? down : null);
  const same = Boolean(current && current.tokenId === next.tokenId);
  const rangerTurn = combat && combatant ? (combat.turns ?? []).findIndex(c => c.id === combatant.id) : null;
  const kept = (!current && !down) || quarryKept({
    same,
    down: dropped && (!combat || dropped.combatId === combat.id) ? { round: dropped.round ?? 0, turn: dropped.turn ?? 0 } : null,
    rangerTurn: rangerTurn !== null && rangerTurn >= 0 ? rangerTurn : null,
    now: combat ? { round: combat.round, turn: combat.turn } : null,
    // Out of a fight there is no turn to keep it to, and a different mark empties the pool as it always did.
    inFight: true
  });
  if (!kept && quarry.value > 0) {
    await actor.updatePool({ itemId: quarry.itemId, kind: "momentum", value: 0 });
  }
  await actor.setFlag("azeroth-rpg", "mark", next);
  if (down) await actor.unsetFlag("azeroth-rpg", QUARRY_DOWN_FLAG);
  if (combatant?.isOwner && combat) await combatant.setFlag("azeroth-rpg", "marked", { round: combat.round, turn: combat.turn });
  return next;
}

export async function clearMark(actor) {
  if (actor.getFlag("azeroth-rpg", "mark")) await actor.unsetFlag("azeroth-rpg", "mark");
  return null;
}

/**
 * **A RIDER PAID BEFORE THE BLOW** (04's Feral Charge; the lead, 2026-10-03:
 * *"Either order"*): the Combat tab's control. 04 says *Once a round, as part
 * of an attack, spend 2 Ferocity to move up to your Speed*, and a druid charges
 * BEFORE the blow lands - so the spend may be paid here, on the character's own
 * turn in a fight, and the next attack that turn is the charge: no second
 * payment, its hit lands what the rank says (rank 2's Prone), its dialog line
 * drawn as already paid. Ticking the line on the attack is the other order,
 * and whichever is used first pays.
 *
 * D-768's order, through the doors that already exist (D-761) and nothing
 * beside them: the JUDGEMENT (`rules/riders.mjs#primeJudgement`: the line as
 * the attack's dialog would draw it - the pool, the form, the once-a-round gate
 * - a fight, the character's own turn); then the round's record, the ONE gate
 * both doors read, through the queued `markRoundRiders`, which answers whether
 * this press marked it or found it spent by an attack in flight; then the pool,
 * read now (the review's item D); then the free Move through `grantFreeMove`;
 * then the card.
 *
 * @param {Actor} actor
 * @param {string} identifier  the rider's talent identifier
 * @returns {Promise<{identifier: string, spent: number}|null>}
 */
export async function primeRider(actor, identifier) {
  if (realmBars(actor)) return null;
  const combat = fightOf(actor);
  const combatant = combatantOf(actor);
  const line = (actor?.riderLines?.() ?? []).find(l => l.identifier === identifier) ?? null;
  const judged = primeJudgement(line, { inFight: Boolean(combat && combatant), onTurn: combatant?.isCurrentTurn === true });
  if (!judged.ok) {
    ui.notifications?.warn(riderReason(judged.reason) ?? game.i18n.localize(RIDER_REFUSALS.gone));
    return null;
  }
  if (!combatant.isOwner) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Reaction.Refuse.NotYours", { name: actor.name }));
    return null;
  }
  const marked = await combatant.markRoundRiders([identifier], { prime: true });
  if (!(marked?.added ?? []).includes(identifier)) {
    ui.notifications?.warn(riderReason({ key: RIDER_REFUSALS.once, params: { name: line.name, pool: line.pool, cost: line.cost ?? 0, value: 0 } }));
    return null;
  }
  const settled = settleRiders({ paid: [{ identifier, name: line.name, pool: line.pool, spent: line.cost ?? 0, line }] }, { pools: actor.poolSnapshot?.() ?? [] });
  if (settled.writes.length) await actor.updatePool(settled.writes);
  if (line.move === "speed") await combatant.grantFreeMove(1);
  const spent = settled.paid[0]?.spent ?? 0;
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p class="azeroth-drain">${game.i18n.format("AZEROTH.Rider.Prime.Card", { name: line.name, n: spent, pool: poolLabel(line.pool) })}</p>`,
    flags: { "azeroth-rpg": { kind: "rider", rider: identifier, primed: true, spent } }
  });
  return { identifier, spent };
}

/**
 * The facts 02's Charge is judged on (D-2540), read once for the Combat tab's
 * control and its press: the feature, the fight, the combatant, the turn's free
 * mark (`identifier@<turn>` on the round's record) and the judgement.
 *
 * @param {Actor} actor
 */
export function chargeFacts(actor) {
  const charge = actor?.items?.find(i => i.type === "feature" && i.name === CHARGE_FEATURE) ?? null;
  const combat = fightOf(actor);
  const combatant = combat ? combatantOf(actor) : null;
  const record = combatant?.getFlag("azeroth-rpg", "round") ?? {};
  const used = combat && record.number === combat.round ? (record.once ?? []) : [];
  const mark = combat && combatant ? turnMark(CHARGE_TURN_MARK, combat.turn, used) : null;
  const primed = Boolean(charge) && actor.chargePrimedLive?.() === true;
  const judged = chargeJudgement({
    held: Boolean(charge),
    usesLeft: charge?.system?.uses?.value ?? 0,
    inFight: Boolean(combat && combatant),
    onTurn: combatant?.isCurrentTurn === true,
    owner: combatant?.isOwner === true,
    primed,
    turnMarkFree: Boolean(mark)
  });
  return { charge, combat, combatant, mark, primed, ...judged };
}

/** A Charge refusal in words. */
function chargeReason(key, actor, charge) {
  return key ? game.i18n.format(key, { name: actor?.name ?? "", feature: charge?.name ?? CHARGE_FEATURE }) : null;
}

/**
 * The Combat tab's Charge control (D-2540), or null where it is not drawn: a
 * character holding Charge, in a fight (D-711 phase 2's rule: a control that
 * could never be pressed is not drawn). Greyed with its reason in words (D5),
 * or the chip while a pressed Charge waits for its maneuver.
 *
 * @param {Actor} actor
 * @returns {{label: string, tip: string, chip: string, primed: boolean, available: boolean, reason: string|null}|null}
 */
export function warriorChargeControl(actor) {
  const facts = chargeFacts(actor);
  if (!facts.charge || !facts.combatant) return null;
  return {
    label: game.i18n.localize("AZEROTH.WarriorCharge.Button"),
    tip: game.i18n.localize("AZEROTH.WarriorCharge.Tip"),
    chip: game.i18n.localize("AZEROTH.WarriorCharge.Chip"),
    primed: facts.primed,
    available: facts.ok,
    reason: facts.ok || facts.primed ? null : chargeReason(facts.reason, actor, facts.charge)
  };
}

/**
 * **CHARGE, PRESSED BEFORE THE BLOW** (02 §7: *You may move up to your Speed in
 * a straight line immediately before the attack it is spent on*; the lead: *"When
 * a warrior charges, it spends their half action but doesn't allow an attack as
 * part of it after their movement."*; D-2540). 04 Feral Charge's shape
 * (`primeRider`), through the doors that already exist:
 *
 * D-768's order. The JUDGEMENT (`rules/warrior-charge.mjs#chargeJudgement`: a
 * fight, the character's own turn, this client owns the combatant, a use left,
 * none primed, none pressed this turn); then the turn's mark CLAIMED through the
 * queued `markRoundOnce` (`identifier@<turn>`), so two presses in flight cannot
 * both pass; then Charge's use struck; then the primed record on the actor
 * (`chargePrimed {combatId, round, turn}`, read by `AzerothActor#chargePrimedLive`,
 * which keeps the free Overbear or Sunder open for the rest of the turn and which
 * `useManeuver` spends in place of a second use); then the turn's free Move
 * through `grantFreeMove`; then a public card. No Half-Action is spent.
 *
 * MY READING (O-936): the use is struck at the press; the primed maneuver lasts
 * the turn; one Charge a turn; the straight line and the timing are the table's
 * call (D2 §12), said on the card.
 *
 * @param {Actor} actor
 * @returns {Promise<{primed: true}|null>}
 */
export async function primeCharge(actor) {
  if (realmBars(actor)) return null;
  const facts = chargeFacts(actor);
  if (!facts.ok) {
    ui.notifications?.warn(chargeReason(facts.reason, actor, facts.charge));
    return null;
  }
  const { charge, combat, combatant } = facts;
  const claimed = await combatant.markRoundOnce(facts.mark);
  if (claimed?.added !== true) {
    ui.notifications?.warn(chargeReason(CHARGE_REFUSALS.once, actor, charge));
    return null;
  }
  // A free Overbear or Sunder in flight may have struck the last use since the judgement.
  const left = Number(charge.system?.uses?.value) || 0;
  if (left <= 0) {
    ui.notifications?.warn(chargeReason(CHARGE_REFUSALS.uses, actor, charge));
    return null;
  }
  await charge.update({ "system.uses.value": left - 1 });
  await actor.setFlag("azeroth-rpg", CHARGE_PRIMED_FLAG, chargeMoment(combat));
  await combatant.grantFreeMove(1);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p class="azeroth-drain">${game.i18n.format("AZEROTH.WarriorCharge.Card", { name: actor.name })}</p>`,
    flags: { "azeroth-rpg": { kind: "warriorCharge", primed: true } }
  });
  return { primed: true };
}

/**
 * **LEAVE THE SHAPE** (02 §7, D-769; the lead, 2026-10-03: *"Half-Action to
 * leave"*). The Combat tab's chip, the banner's Leave and the sheet's own
 * effect list all press this; `documents/shapes.mjs#leaveShape` is the one
 * writer - the effect goes, Ferocity with a Shapeshift form, and every token is
 * put back.
 *
 * D-768's order: the judgement (a shape to leave), then the price, then the
 * write, so a refused Half-Action leaves the shape standing. The price is
 * `rules/shapes.mjs#leaveCost`: nothing out of a fight, else a Half-Action
 * through `spendTurnBudget` - or, for a Shapeshift form, a use of 04's
 * Predator's Swiftness where one is left (*once per Short Rest, leaving a
 * Shapeshift form costs no action*), said in words. A change of shape, a rest,
 * 0 Health and a hand delete from core's HUD or effect sheet do not come here
 * and cost nothing.
 */
export async function leaveShapeControl(actor) {
  const shape = actor?.shape ?? null;
  if (!shape) return null;
  // **A SHAPE SOMEBODY ELSE LAID IS NOT LEFT BY ITS WEARER** (D-808; the lead: *"a
  // Hex is ended by ending the Sustain, not by hand-deleting, unless a GM"*): refused
  // in words, and a GM's Leave takes it off at no cost - the table's override.
  if (shape.forced) {
    if (actor.refuseForcedShape?.("leave")) return null;
    await leaveShape(actor);
    return null;
  }
  const swift = swiftLeaveCounter(actor);
  // **SAVAGE SHIFT'S ROUND REACHES THE LEAVE** (D-779; the lead, 2026-10-03, on
  // O-167: *"Yes"*): the one allowance a free shift takes, judged by the shift's
  // own reading and marked through the queued door; a mark another press took
  // first leaves this leave to pay as any leave does.
  const mine = combatantOf(actor);
  const fight = mine ? fightOf(actor) : null;
  const savage = Boolean(mine?.isOwner) && freeShift({
    kind: shape.kind,
    savageShift: actor.talentRanks?.(SAVAGE_SHIFT) ?? 0,
    inFight: Boolean(mine),
    onTurn: fight?.combatant?.id === mine?.id,
    used: ((r => (r.number === fight?.round ? r.once ?? [] : []))(mine?.getFlag("azeroth-rpg", "round") ?? {}))
  });
  let cost = leaveCost({
    kind: shape.kind,
    inFight: Boolean(mine),
    swiftLeft: swift?.system?.uses?.value ?? 0,
    savage
  });
  if (cost === "savage") {
    if ((await mine.markRoundOnce(FREE_SHIFT_MARK))?.added === true) {
      ui.notifications?.info(game.i18n.format("AZEROTH.Shape.LeftSavage", { name: actor.name, form: shapeLabel(shape), talent: SAVAGE_SHIFT }));
      await leaveShape(actor);
      return null;
    }
    cost = leaveCost({ kind: shape.kind, inFight: true, swiftLeft: swift?.system?.uses?.value ?? 0 });
  }
  if (cost === "counter") {
    const remaining = Math.max(0, (swift.system.uses.value ?? 1) - 1);
    await swift.update({ "system.uses.value": remaining });
    if (actor.items.get(swift.id) !== swift || swift.system.uses.value !== remaining) {
      ui.notifications?.warn(game.i18n.localize("AZEROTH.Shape.SwiftPaymentUnconfirmed"));
      return null;
    }
    ui.notifications?.info(game.i18n.format("AZEROTH.Shape.LeftSwift", { name: actor.name, form: shapeLabel(shape), talent: swift.name }));
    // *... and your next spell that turn costs 2 Mana less* (04's Predator's
    // Swiftness, D-771): laid where the counter is spent, held to this turn.
    const grants = nextSpellGrants(actor.takenTalents?.() ?? [], { on: "swiftLeave" });
    if (grants.length) await layNextSpell(actor, grants);
  } else if (cost === "half") {
    if (!(await game.system.azeroth.workflows.spendTurnBudget(actor, "half"))) return null;
  }
  await leaveShape(actor);
  return null;
}
