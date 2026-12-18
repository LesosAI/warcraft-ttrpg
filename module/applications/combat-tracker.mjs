/**
 * The combat tracker, group-based (D-2529, D-256, D-012).
 *
 * Core's tracker lists combatants in initiative order with a roll button.
 * Here initiative is never rolled and a round is played in four turn groups -
 * Bosses, Elites, the Party, Enemies - so the list is drawn under one
 * header a group (`rules/initiative.mjs#turnGroupSections`: Bosses and Elites
 * only where the fight holds one), each row carrying its turn budget as pips -
 * two Half-Actions and a Reaction - with the spends beside them, and its
 * primary Momentum pool. The GM can move a combatant to the other side, which is
 * 06's call on a neutral creature and moves it between the Party and the
 * enemy groups.
 *
 * Extends core rather than replacing it: the header and footer parts are
 * core's, `_prepareTrackerContext` builds core's turns and this groups them.
 */

import { AZEROTH } from "../config.mjs";
import { turnGroupSections } from "../rules/initiative.mjs";
import { guard } from "./combat-actions.mjs";

const { CombatTracker } = foundry.applications.sidebar.tabs;

export class AzerothCombatTracker extends CombatTracker {
  /** @inheritDoc */
  static DEFAULT_OPTIONS = {
    actions: {
      spendHalf: AzerothCombatTracker.#onSpend,
      spendReaction: AzerothCombatTracker.#onSpend,
      spendFull: AzerothCombatTracker.#onSpend,
      // The GM's undo on a spend the table decided did not happen (D-718).
      restoreHalf: AzerothCombatTracker.#onRestore,
      restoreReaction: AzerothCombatTracker.#onRestore,
      guard: AzerothCombatTracker.#onGuard,
      toggleSide: AzerothCombatTracker.#onToggleSide,
      // The Party into the fight in one click (2026-09-06).
      addParty: AzerothCombatTracker.#onAddParty
    }
  };

  /** @inheritDoc */
  static PARTS = {
    ...super.PARTS,
    tracker: {
      template: "systems/azeroth-rpg/templates/combat/tracker.hbs",
      scrollable: [""]
    }
  };

  /* -------------------------------------------- */

  /**
   * **ANOTHER FIGHT'S UPDATE SCROLLS NOTHING** (run F4b; the page error runs F3 and F4a recorded).
   * Core 14.367's `CombatTracker#_onRender` reads `"turn" in data` where `data` is the render data
   * of the VIEWED fight, found in `renderData` - and an `updateCombat` render for another fight
   * (two batches' fights at once, or a GM's second encounter) carries none, so `data` is undefined
   * and the `in` throws as a page error. Such a render has no active row of the viewed fight to
   * scroll into view, so its context is renamed for core's scroll check alone; everything else
   * renders as core renders it.
   *
   * **REMOVE THIS OVERRIDE** when core's `client/applications/sidebar/tabs/combat-tracker.mjs`
   * (14.367, lines 186-188) stops reading `"turn" in data` on a `data` that `renderData.find` may
   * leave undefined - it is a workaround for that one line and nothing else.
   * @inheritDoc
   */
  async _onRender(context, options) {
    const other = Array.isArray(options?.renderData) && options.renderContext === "updateCombat"
      && !options.renderData.some(d => d?._id === this.viewed?.id);
    return super._onRender(context, other ? { ...options, renderContext: "updateCombatOther" } : options);
  }

  /* -------------------------------------------- */

  /** A row identifies a turn slot as well as its shared combatant. Core already
   * determines the active row by index, including adjacent turns of one actor.
   * Its turn group is the SLOT's (D-2529), so an Elemental Mastery turn is drawn
   * with its owner; the combatant's own is the fallback for a slot without one. */
  async _prepareTurnContext(combat, combatant, index) {
    const context = await super._prepareTurnContext(combat, combatant, index);
    const slot = combat.turnSlots?.[index];
    return { ...context, turnIndex: index, turnSlot: slot?.key ?? `normal:${combatant.id}`,
      extraTurn: slot?.extra === true, slotGroup: slot?.group ?? combatant.group };
  }

  /** @inheritDoc */
  async _prepareTrackerContext(context, options) {
    await super._prepareTrackerContext(context, options);
    const combat = this.viewed;
    if (!combat) return;

    // Core's turns, decorated with what the side-based tracker draws.
    const byId = new Map(combat.turns.map(c => [c.id, c]));
    for (const turn of context.turns ?? []) {
      const combatant = byId.get(turn.id);
      if (!combatant) continue;
      const budget = combatant.budget;
      // Every Momentum pool the actor holds, a creature's included (D-627).
      const momenta = (combatant.actor?.poolSnapshot?.() ?? []).filter(p => p.kind === "momentum")
        .map(p => ({ name: game.i18n.localize(AZEROTH.momentumTypes[p.name] ?? p.name), value: p.value, max: p.max }));
      Object.assign(turn, {
        group: turn.slotGroup ?? combatant.group,
        budget: {
          halfActions: budget.halfActions,
          reactions: budget.reactions,
          halves: Array.from({ length: AZEROTH.HALF_ACTIONS_PER_TURN ?? 2 }, (_, i) => ({ spent: i >= budget.halfActions })),
          reaction: { spent: budget.reactions < 1 },
          // What there is to put back (D-718). A restore button with nothing to
          // restore would refuse on every press, so it is drawn only where the
          // spend happened - and only for the GM, below.
          halfSpent: budget.halfActions < (AZEROTH.HALF_ACTIONS_PER_TURN ?? 2),
          reactionSpent: budget.reactions < (AZEROTH.REACTIONS_PER_TURN ?? 1)
        },
        momenta,
        canSpend: turn.isOwner && !turn.isDefeated
      });
    }

    // **ONE HEADER A TURN GROUP, IN THE ORDER THEY ACT** (D-2529): Bosses, Elites,
    // the Party, Enemies; Bosses and Elites only where a row holds one. Built
    // from `context.turns`, which core has already filtered to what this user may
    // see (`combatant.visible`), never from `combat.combatants`: a Boss hidden from
    // the players draws no *Bosses* header for them. The rows keep their turn order.
    context.groups = turnGroupSections(context.turns ?? []);
    context.isGM = game.user.isGM;
    // Core runs the turn's work on the active GM's client alone (D-627).
    context.noGM = !game.users.activeGM;
    // The Party's button: a GM, a fight, and a marked character not yet in it.
    const inFight = new Set(combat.combatants.map(c => c.actorId));
    context.partyToAdd = game.user.isGM ? game.actors.filter(a => a.isParty && !inFight.has(a.id)).length : 0;
  }

  /** Every marked character into the viewed fight (2026-09-06). */
  static async #onAddParty() {
    if (!game.user.isGM || !this.viewed) return null;
    const added = await this.viewed.addParty();
    if (!added.length) ui.notifications?.info(game.i18n.localize("AZEROTH.Combat.PartyAllIn"));
    return added;
  }

  /* -------------------------------------------- */

  /** A spend from the row's budget; the rule refuses with a reason (06 SS6, D-255). */
  static async #onSpend(event, target) {
    const combatant = this.viewed?.combatants.get(target.closest("[data-combatant-id]")?.dataset.combatantId);
    if (!combatant?.isOwner) return null;
    const cost = { spendHalf: "half", spendReaction: "reaction", spendFull: "full" }[target.dataset.action];
    return combatant.spendAction(cost);
  }

  /**
   * Put a Half-Action or the Reaction back (D-718).
   *
   * **The GM's alone**, checked here and again on the combatant: this is an
   * undo for a spend the table decided did not happen, and a player must not be
   * able to refund their own turn. The rule caps it at the turn's own maximum,
   * so it can never buy a third Half-Action.
   */
  static async #onRestore(event, target) {
    if (!game.user.isGM) return null;
    const combatant = this.viewed?.combatants.get(target.closest("[data-combatant-id]")?.dataset.combatantId);
    if (!combatant) return null;
    const cost = { restoreHalf: "half", restoreReaction: "reaction" }[target.dataset.action];
    // **AN UNDONE HALF-ACTION GIVES THE TURN'S ATTACK BACK ONLY WHERE IT BOUGHT ONE** (R6; the class talent
    // audit's final review): the budget records what each Half-Action paid for, and `rules/initiative.mjs
    // #restore` reads the last one inside the combatant's queued write - never a guess off the count here.
    return combatant.restoreAction(cost);
  }

  /** Guard from the row (05 SS10, D-627): a Half-Action, a Bane on attackers, all Momentum gone. */
  static async #onGuard(event, target) {
    const combatant = this.viewed?.combatants.get(target.closest("[data-combatant-id]")?.dataset.combatantId);
    if (!combatant?.isOwner || !combatant.actor) return null;
    return guard(combatant.actor);
  }

  /** Move a combatant to the other side - the GM's call on a neutral (06). */
  static async #onToggleSide(event, target) {
    if (!game.user.isGM) return null;
    const combatant = this.viewed?.combatants.get(target.closest("[data-combatant-id]")?.dataset.combatantId);
    if (!combatant) return null;
    await combatant.setSide(combatant.side === "friendly" ? "hostile" : "friendly");
    this.viewed.setupTurns();
    return this.render();
  }
}
