/**
 * LEVEL UP THE PARTY: the GM's window, and its button in the Actor directory's footer.
 *
 * The Party with each character's level and the next, all ticked. A character with no class, or at the
 * highest level, is listed and greyed with the reason in words. The law is `rules/level-gains.mjs` and
 * the one writer `effects/level-up.mjs#levelParty`, which judges each character again against the level
 * this window showed, so a level given meanwhile is never given twice.
 */

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

import { levelRefusal } from "../rules/level-gains.mjs";
import { levelParty, levelStanding } from "../effects/level-up.mjs";
import { CREATOR_BUTTON_CLASS } from "./creator-button.mjs";

const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

const REASONS = Object.freeze({
  classless: "AZEROTH.LevelUp.Reason.Classless",
  top: "AZEROTH.LevelUp.Reason.Top",
  moved: "AZEROTH.LevelUp.Reason.Moved",
  failed: "AZEROTH.LevelUp.Reason.Failed",
  gone: "AZEROTH.LevelUp.Reason.Gone"
});

export class AzerothPartyLevel extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "azeroth-party-level",
    classes: ["azeroth", "azeroth-roll-dialog", "azeroth-forge", "azeroth-party-level"],
    tag: "form",
    window: { title: "AZEROTH.LevelUp.Title", icon: "fa-solid fa-angles-up", resizable: true },
    position: { width: 440, height: "auto" },
    form: { handler: AzerothPartyLevel.#onSubmit, submitOnChange: false, closeOnSubmit: false }
  };

  static PARTS = { body: { template: "systems/azeroth-rpg/templates/dialog/party-level.hbs" } };

  /** The characters the GM unticked. Everyone else goes up, one who joins the Party meanwhile included. */
  #left = new Set();

  /** Why each character the last press refused did not go up, by id, until its tick is moved or the button is pressed. */
  #notes = new Map();

  /** The rows as last drawn: what the GM was shown is what the press is judged against. */
  #rows = [];

  #busy = false;

  /** The hooks that keep an open window true, by hook name. */
  #hooks = [];

  /** The characters who go up if the button is pressed now, each with the level shown. */
  get picks() {
    return this.#rows.filter(r => r.checked).map(r => ({ id: r.id, name: r.name, from: r.level }));
  }

  /** @override */
  async _prepareContext() {
    this.#rows = game.actors.filter(a => a.isParty)
      .sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang))
      .map(actor => {
        const standing = levelStanding(actor);
        const refusal = levelRefusal(standing);
        return {
          id: actor.id, fieldId: `${this.id}-${actor.id}`, name: actor.name, img: actor.img,
          classes: actor.items.filter(i => i.type === "class").map(i => i.name).join(", "),
          level: standing.level, next: standing.level + 1,
          reason: refusal ? t(REASONS[refusal]) : null,
          note: refusal ? null : (this.#notes.get(actor.id) ?? null),
          checked: !refusal && !this.#left.has(actor.id)
        };
      });
    const n = this.picks.length;
    return {
      rows: this.#rows,
      ready: n > 0 && !this.#busy,
      reason: this.#busy ? t("AZEROTH.LevelUp.Working") : (this.#rows.length && !n ? t("AZEROTH.LevelUp.NoneTicked") : ""),
      confirm: n === 1 ? t("AZEROTH.LevelUp.ConfirmOne") : t("AZEROTH.LevelUp.Confirm", { n })
    };
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender?.(context, options);
    for (const box of this.element.querySelectorAll("[data-level-pick]")) {
      box.addEventListener("change", () => {
        this.#left[box.checked ? "delete" : "add"](box.dataset.levelPick);
        this.#notes.delete(box.dataset.levelPick);
        this.render();
      });
    }
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender?.(context, options);
    const redraw = foundry.utils.debounce(() => { if (this.rendered && !this.#busy) this.render(); }, 50);
    this.#hooks = ["createActor", "updateActor", "deleteActor", "createItem", "deleteItem"]
      .map(name => [name, Hooks.on(name, redraw)]);
  }

  /** @override */
  _onClose(options) {
    super._onClose?.(options);
    for (const [name, id] of this.#hooks) Hooks.off(name, id);
    this.#hooks = [];
  }

  static async #onSubmit() {
    await this.apply();
  }

  /**
   * Raise everyone ticked, then close. Where somebody did not go up the window stays, with those who did
   * unticked, so a second press raises only the rest. A press while one is running raises nobody.
   * @returns {Promise<object|null>}  what `levelParty` answered
   */
  async apply() {
    const picks = this.picks;
    if (this.#busy || !picks.length) return null;
    this.#busy = true;
    this.#notes.clear();
    let done = null;
    try {
      this.render();
      done = await levelParty(picks);
    } finally {
      this.#busy = false;
    }
    if (!done) ui.notifications.warn(t("AZEROTH.LevelUp.StillWorking"));
    for (const { uuid } of done?.raised ?? []) this.#left.add(foundry.utils.parseUuid(uuid).id);
    for (const { id, name, reason } of done?.refused ?? []) {
      const words = t(REASONS[reason]);
      this.#notes.set(id, words);
      // A level somebody else gave is not asked for again unless the GM ticks it.
      if (reason === "moved") this.#left.add(id);
      // Nobody is there to read a row that is gone, or a window that was closed.
      if (reason === "gone" || !this.rendered) ui.notifications.warn(t("AZEROTH.LevelUp.Skipped", { name, reason: words }));
    }
    if (done && !done.refused.length) await this.close();
    else if (this.rendered) await this.render();
    return done;
  }
}

/* -------------------------------------------- */
/*  The button                                   */
/* -------------------------------------------- */

/** Marks our button so a re-render does not stack a second one. */
export const PARTY_LEVEL_BUTTON_CLASS = "azeroth-level-party";

/**
 * Put the button beside New character, for a GM.
 * @param {HTMLElement} element  the directory's rendered element
 * @returns {boolean}  whether a button was added
 */
export function addPartyLevelButton(element) {
  if (!game.user?.isGM) return false;
  const footer = element?.querySelector("footer.directory-footer");
  if (!footer || footer.querySelector(`.${PARTY_LEVEL_BUTTON_CLASS}`)) return false;
  const button = document.createElement("button");
  button.type = "button";
  button.classList.add(PARTY_LEVEL_BUTTON_CLASS);
  button.innerHTML = `<i class="fa-solid fa-angles-up" inert></i><span>${t("AZEROTH.LevelUp.Title")}</span>`;
  // No `data-action`: an unknown one is swallowed by the directory's own click handler.
  button.addEventListener("click", () => {
    const open = foundry.applications.instances.get(AzerothPartyLevel.DEFAULT_OPTIONS.id);
    (open ?? new AzerothPartyLevel()).render({ force: true });
  });
  const creator = footer.querySelector(`.${CREATOR_BUTTON_CLASS}`);
  if (creator) creator.after(button);
  else footer.prepend(button);
  return true;
}

export function registerPartyLevelButton() {
  Hooks.on("renderActorDirectory", (app, element) => addPartyLevelButton(element));
}
