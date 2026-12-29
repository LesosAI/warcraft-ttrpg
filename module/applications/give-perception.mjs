/**
 * GIVE A FALSE PERCEPTION: the GM's window, from a character's right click in the Actor directory.
 *
 * Everything the corruption table can show, by track, or any creature of the bestiary, for a character with
 * corruption or without. It goes where the GM presses on the map, or on a square found as the roll finds one.
 * The law is `rules/perceptions.mjs` and the one writer `effects/perceptions.mjs#givePerception`.
 */

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

import { PIECES, piecesByTrack } from "../rules/perceptions.mjs";
import { alliesOf, clearPerceptions, givePerception, perceptionsOn } from "../effects/perceptions.mjs";
import { tokenFor } from "../effects/corruption-voices.mjs";
import { pickPoint } from "../canvas/place.mjs";

const BESTIARY = "azeroth-rpg.bestiary";
const CREATURE = "creature";
const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

const REASONS = Object.freeze({
  gone: "AZEROTH.Perception.Give.Reason.Gone",
  noToken: "AZEROTH.Perception.Give.Reason.NoToken",
  noSpot: "AZEROTH.Perception.Give.Reason.NoSpot",
  noScene: "AZEROTH.Perception.Give.Reason.NoScene"
});

export class AzerothGivePerception extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "azeroth-give-perception",
    classes: ["azeroth", "azeroth-roll-dialog", "azeroth-forge", "azeroth-give-perception"],
    tag: "form",
    window: { title: "AZEROTH.Perception.Give.Title", icon: "fa-solid fa-ghost", resizable: true },
    position: { width: 560, height: "auto" },
    form: { handler: AzerothGivePerception.#onPlaceOnMap, submitOnChange: false, closeOnSubmit: false },
    actions: {
      chooseCreature: AzerothGivePerception.#onChooseCreature,
      placeForMe: AzerothGivePerception.#onPlaceForMe,
      clearPerceptions: AzerothGivePerception.#onClear
    }
  };

  static PARTS = { body: { template: "systems/azeroth-rpg/templates/dialog/give-perception.hbs", scrollable: [".azeroth-perception-tracks"] } };

  #actorId;

  /** A key of `PIECES`, or `creature` for the bestiary's. */
  #pick = null;
  /** The bestiary's entry: `{uuid, name, img}`. */
  #creature = null;
  #doubleId = null;
  #reason = null;
  #busy = false;
  #hooks = [];

  constructor({ actor, ...options } = {}) {
    super(options);
    this.#actorId = actor?.id ?? null;
  }

  get actor() {
    return game.actors.get(this.#actorId) ?? null;
  }

  /** @override */
  get title() {
    return t("AZEROTH.Perception.Give.TitleFor", { name: this.actor?.name ?? "" });
  }

  /** Ask for another character in the window that is open. */
  about(actor) {
    if (actor.id === this.#actorId) return;
    this.#actorId = actor.id;
    this.#doubleId = null;
    this.#reason = null;
  }

  /** @override */
  async _prepareContext() {
    const { actor } = this;
    const scene = canvas.ready ? canvas.scene : null;
    // The likeliest first, then everyone else a player holds: the GM's pick is wider than the roll's.
    const likely = alliesOf(actor, scene);
    const allies = [...likely, ...game.actors.filter(a => a.type === "character" && a.hasPlayerOwner && a.id !== actor?.id && !likely.includes(a))];
    if (!allies.some(a => a.id === this.#doubleId)) this.#doubleId = allies[0]?.id ?? null;
    if (PIECES[this.#pick]?.double === "ally" && !allies.length) this.#pick = null;

    const art = new Map((await game.packs.get(BESTIARY)?.getIndex({ fields: ["prototypeToken.texture.src"] }))
      ?.map(e => [e.name, e.prototypeToken?.texture?.src ?? e.img]) ?? []);
    const faceOf = piece => piece.art ?? (piece.entry ? art.get(piece.entry)
      : (piece.double === "self" ? actor : game.actors.get(this.#doubleId ?? ""))?.prototypeToken.texture.src);

    const tracks = piecesByTrack().map(({ track, keys }) => ({
      track,
      label: t(CONFIG.AZEROTH.corruptionTracks[track]),
      pieces: keys.map(key => ({
        key, fieldId: `${this.id}-${key}`, img: faceOf(PIECES[key]) ?? "icons/svg/mystery-man.svg", grey: PIECES[key].grey === true,
        label: t(`AZEROTH.Perception.Pick.${key}`), checked: this.#pick === key,
        // A double of an ally with nobody to copy says so.
        barred: PIECES[key].double === "ally" && !allies.length
      }))
    }));
    const chosen = this.#pick === CREATURE ? this.#creature : PIECES[this.#pick];
    const standing = perceptionsOn(scene).length;
    const refusal = !actor ? "gone" : (!scene ? "noScene" : null);
    const tokenless = !refusal && !tokenFor(actor, scene);
    return {
      name: actor?.name ?? "", scene: scene?.name ?? "", tracks, creature: this.#creature, creatureChecked: this.#pick === CREATURE,
      whose: PIECES[this.#pick]?.double === "ally" ? allies.map(a => ({ id: a.id, name: a.name, selected: a.id === this.#doubleId })) : null,
      ready: !!chosen && !refusal && !this.#busy,
      readyForMe: !!chosen && !refusal && !tokenless && !this.#busy,
      reason: refusal ? t(REASONS[refusal]) : (this.#reason ? t(REASONS[this.#reason], { name: actor.name })
        : (tokenless ? t(REASONS.noToken, { name: actor.name }) : (chosen ? "" : t("AZEROTH.Perception.Give.ChooseFirst")))),
      standing, clear: t("AZEROTH.Perception.Give.Clear", { n: standing })
    };
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender?.(context, options);
    for (const radio of this.element.querySelectorAll("[data-perception-pick]")) {
      radio.addEventListener("change", () => {
        this.#pick = radio.value;
        this.#reason = null;
        this.render();
      });
    }
    this.element.querySelector("[data-perception-double]")?.addEventListener("change", event => {
      this.#doubleId = event.currentTarget.value;
      this.render();
    });
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender?.(context, options);
    const redraw = foundry.utils.debounce(() => { if (this.rendered && !this.#busy) this.render({ window: { title: this.title } }); }, 50);
    this.#hooks = ["canvasReady", "createToken", "deleteToken", "deleteActor"].map(name => [name, Hooks.on(name, redraw)]);
  }

  /** @override */
  _onClose(options) {
    super._onClose?.(options);
    for (const [name, id] of this.#hooks) Hooks.off(name, id);
    this.#hooks = [];
  }

  static async #onChooseCreature() {
    const { AzerothCompendiumBrowser } = await import("./compendium-browser.mjs");
    return AzerothCompendiumBrowser.browse({
      category: "bestiary",
      pick: {
        title: t("AZEROTH.Perception.Give.ChooseCreature"),
        onPick: doc => {
          if (doc?.documentName !== "Actor") return;
          this.#creature = { uuid: doc.uuid, name: doc.name, img: doc.prototypeToken.texture.src || doc.img };
          this.#pick = CREATURE;
          this.#reason = null;
          this.render();
        }
      }
    });
  }

  static async #onPlaceOnMap() {
    if (this.#busy) return;
    this.#busy = true;
    let point = null;
    const scene = canvas.scene;
    try {
      await this.minimize();
      point = await pickPoint({ hint: t("AZEROTH.Perception.Give.PressTheMap") });
    } finally {
      this.#busy = false;
    }
    // Closed, or the map changed, while the press was waited for.
    if (!this.rendered) return;
    if (point && canvas.scene === scene) await this.apply({ point });
    if (this.rendered) {
      await this.maximize();
      await this.render();
    }
  }

  static async #onPlaceForMe() {
    await this.apply();
  }

  static async #onClear() {
    await clearPerceptions(canvas.scene);
    if (this.rendered) await this.render();
  }

  /**
   * Place what is chosen, then close. Where it could not be placed the window stays and says why.
   * @param {{point?: {x: number, y: number}|null}} [o]
   * @returns {Promise<TokenDocument|null>}
   */
  async apply({ point = null } = {}) {
    if (this.#busy || !this.#pick) return null;
    this.#busy = true;
    this.#reason = null;
    let done = null;
    try {
      const pick = this.#pick === CREATURE ? { entryUuid: this.#creature?.uuid } : { key: this.#pick, doubleId: this.#doubleId };
      done = await givePerception({ actor: this.actor, ...pick, point });
    } finally {
      this.#busy = false;
    }
    if (done.token) await this.close();
    else {
      this.#reason = done.reason;
      if (this.rendered) await this.render();
    }
    return done.token ?? null;
  }
}

/** Open the window for a character, or turn the one that is open to them. */
export async function openGivePerception(actor) {
  if (!game.user.isGM || actor?.type !== "character") return null;
  const open = foundry.applications.instances.get(AzerothGivePerception.DEFAULT_OPTIONS.id);
  open?.about(actor);
  const app = open ?? new AzerothGivePerception({ actor });
  await app.render({ force: true, window: { title: app.title } });
  return app;
}

export function registerGivePerception() {
  Hooks.on("getActorContextOptions", (app, options) => {
    const actorOf = li => game.actors.get(li.dataset.entryId);
    options.push({
      label: "AZEROTH.Perception.Give.Title",
      icon: "fa-solid fa-ghost",
      visible: li => game.user.isGM && actorOf(li)?.type === "character",
      onClick: (event, li) => openGivePerception(actorOf(li))
    });
  });
}
