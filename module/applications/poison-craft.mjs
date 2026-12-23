/**
 * **POISON CRAFT'S WINDOW** (02 *Rogue*, level 3, Poison Craft; 14's Poisoner; 04's Master Poisoner; the Rogue, Druid and
 * Ranger rework, Phase 4). The second step of a Short or Long Rest, in the Forge's shape (D-633) as
 * `applications/brew-prepare.mjs` is for Field Brews: a private `#state` that survives renders, a pure law
 * (`rules/poison-craft.mjs`, `rules/rogue-rework.mjs`), `_onRender` binding `change` on the window's `data-*` controls,
 * a reason in words beside the submit, and an `apply(state)` the batches drive without clicking.
 *
 * Every poison known is a row with its recipe tier, the Test's DC and its refusal where the kit, the venom sacs or the
 * bags refuse it, judged before anything is rolled. Make poison hands the pick to `effects/rogue-rework.mjs
 * #makePoisons`, the one writer, which judges again, opens the roll dialog and asks Poisoner's second batch after it.
 */

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

import { poisonCraftRows } from "../rules/rogue-rework.mjs";
import { judgePoison, learnPoisons, makePoisons, poisonCraftFacts, poisonWindow } from "../effects/rogue-rework.mjs";

const TEMPLATE = "systems/azeroth-rpg/templates/dialog/poison-craft.hbs";

export class AzerothPoisonCraft extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["azeroth", "azeroth-roll-dialog", "azeroth-forge", "azeroth-poison-craft"],
    tag: "form",
    window: { title: "AZEROTH.PoisonCraft.Window.Title", resizable: true },
    position: { width: 480, height: "auto" },
    form: { handler: AzerothPoisonCraft.#onSubmit, submitOnChange: false, closeOnSubmit: false },
    actions: {
      poisonLearn: AzerothPoisonCraft.#onLearn
    }
  };

  static PARTS = { body: { template: TEMPLATE } };

  /** @param {{actor: Actor}} options */
  constructor({ actor, ...options } = {}) {
    super({ id: `azeroth-poison-craft-${actor?.id ?? "none"}`, ...options });
    this.actor = actor;
    this.#state = { poison: null };
  }

  #state;

  /** The current state (a copy), for the tests. */
  get state() {
    return foundry.utils.deepClone(this.#state);
  }

  /** Merge a partial state, the way the tests drive the window. */
  async setState(partial = {}) {
    this.#state = { ...this.#state, ...foundry.utils.deepClone(partial) };
    if (this.rendered) await this.render();
    return this.state;
  }

  /** @inheritDoc */
  get title() {
    return game.i18n.format("AZEROTH.PoisonCraft.Window.Named", { name: this.actor?.name ?? "" });
  }

  /** @override */
  async _prepareContext() {
    const actor = this.actor;
    const facts = await poisonCraftFacts(actor);
    const judged = new Map();
    for (const p of facts.known) judged.set(p.identifier, (await judgePoison(actor, p.identifier, facts)).refusal ?? null);
    const rows = poisonCraftRows(facts.known, p => judged.get(p.identifier)).map(r => ({
      ...r,
      reason: r.refusal ? game.i18n.localize(r.refusal) : null,
      tier: game.i18n.format("AZEROTH.PoisonCraft.Tier", { n: r.tier }),
      checked: r.identifier === this.#state.poison
    }));
    const picked = rows.find(r => r.identifier === this.#state.poison) ?? null;
    const open = Boolean(poisonWindow(actor));
    const reason = !open ? game.i18n.format("AZEROTH.PoisonCraft.Closed", { name: actor?.name ?? "" })
      : !picked ? game.i18n.localize("AZEROTH.PoisonCraft.Window.Pick")
        : picked.reason;
    return {
      rows,
      kit: facts.holding.kitRarity !== null,
      learnOpen: facts.learn.open,
      reason,
      ready: open && Boolean(picked) && !picked.refusal
    };
  }

  /** @override */
  _onRender(context, options) {
    super._onRender?.(context, options);
    for (const el of this.element.querySelectorAll("[data-poison-pick]")) {
      el.addEventListener("change", () => this.setState({ poison: el.value || null }));
    }
  }

  /** Learn poisons: the one chooser over 08's shelf, judged whole before the one write. */
  static async #onLearn() {
    await learnPoisons(this.actor);
    if (this.rendered) await this.render();
  }

  /** Make poison: the one writer, which judges again. */
  static async #onSubmit() {
    const done = await this.apply(this.#state);
    if (done?.ok) await this.close();
  }

  /**
   * **MAKE WITH THIS STATE** (the batches' door, and the submit's): `makePoisons`.
   *
   * @param {{poison: string|null, second?: string|null}} [state]
   */
  async apply(state = this.#state) {
    return makePoisons(this.actor, state);
  }
}
