/**
 * **THE GLOW OF WHAT A TOKEN'S BEARER HAS LIT** (D-2593): a light source of its own beside the token's,
 * the shape `canvas/elunes-light.mjs` set, so nothing is written on the token and nothing is left on it.
 * `rules/light-sources.mjs#litLights` says what is lit, `widestLight` which one is drawn.
 *
 * Each client works it out from the actor's own effects, so a token of a linked or an unlinked actor
 * glows on whatever scene it stands, for as long as the effect stands. The token's own light, Elune's
 * Light and a Corpse Candle are other sources and are untouched.
 *
 * It moves as core's own sources do (`Token#_onAnimationUpdate`, 14.367): a frame at a time under the
 * Vision Animation setting, and once at the end of the movement where a player has that switched off.
 */

import { lightSourceOf, litLights, widestLight } from "../rules/light-sources.mjs";
import { shedsLight } from "../rules/enchantments.mjs";

const SCOPE = "azeroth-rpg";

/** Core's flicker for an open flame, slow enough to read by. */
const flicker = type => (type ? { type, speed: 2, intensity: 2 } : { type: null });

export function tokenLightTokenClass(BaseToken) {
  return class TokenLightToken extends BaseToken {
    initializeLightSource(options = {}) {
      super.initializeLightSource(options);
      this.refreshTokenLight(options);
      this.tokenLightFresh = true;
    }

    _onAnimationUpdate(changed, context) {
      // Core initializes the sources itself in a frame that moves a token which sees or sheds light.
      this.tokenLightFresh = false;
      super._onAnimationUpdate(changed, context);
      if (this.tokenLightFresh || !this.tokenLightSource || !game.settings.get("core", "visionAnimation")) return;
      if (["x", "y", "elevation", "level", "width", "height", "depth"].some(key => key in changed))
        this.refreshTokenLight();
    }

    refreshTokenLight(options = {}) {
      // Reading a status builds an unlinked token's actor, which applies its statuses and comes back here.
      if (this.tokenLightReading) return;
      this.tokenLightReading = true;
      try { this.drawTokenLight(options); } finally { this.tokenLightReading = false; }
    }

    drawTokenLight({ deleted = false } = {}) {
      const dark = deleted || this.destroyed || this.isPreview || this.document.hidden
        || this.document.hasStatusEffect(CONFIG.specialStatusEffects.BURROW);
      const light = dark ? null : widestLight(litLights(this.actor));
      if (!light) {
        if (!this.tokenLightSource) return;
        this.tokenLightSource.destroy();
        this.tokenLightSource = undefined;
      } else {
        this.tokenLightSource ??= new CONFIG.Canvas.lightSourceClass({ sourceId: `${this.sourceId}.tokenLight`, object: this });
        this.tokenLightSource.initialize({ ...this.document.getLightOrigin(), level: this.document.level,
          bright: this.getLightRadius(light.bright), dim: this.getLightRadius(light.dim), angle: 360, walls: true,
          color: light.color, alpha: 0.3, animation: flicker(light.animation), seed: this.document.getFlag("core", "animationSeed"),
          externalRadius: this.externalRadius, preview: false, disabled: false });
        this.tokenLightSource.add();
      }
      canvas.perception.update({ refreshLighting: true, refreshVision: true });
    }
  };
}

export function registerTokenLightHooks() {
  CONFIG.Token.objectClass = tokenLightTokenClass(CONFIG.Token.objectClass);
  // An unlinked token's actor inherits its base actor's effects and items, so a change on the base
  // reaches every token made from it.
  const refresh = actor => {
    if (!actor) return;
    for (const token of globalThis.canvas?.tokens?.placeables ?? [])
      if (token.actor?.uuid === actor.uuid || (!actor.isToken && token.document.actorId === actor.id)) token.refreshTokenLight?.();
  };
  for (const event of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"])
    // And a shape taken or left, which puts an enchanted weapon out of the hand or back in it.
    Hooks.on(event, effect => { if (effect.flags?.[SCOPE]?.light || effect.flags?.[SCOPE]?.shape) refresh(effect.parent); });
  for (const event of ["createItem", "deleteItem"])
    Hooks.on(event, item => { if (lightSourceOf(item) || shedsLight(item)) refresh(item.parent); });
  // 08 §5's Everbright and Flaming: drawn, put away, oiled or wiped clean.
  Hooks.on("updateItem", (item, changes) => {
    const sys = changes?.system ?? {};
    if ("equipped" in sys || "traits" in sys || "grants" in sys || changes?.flags?.[SCOPE]) refresh(item.parent);
  });
  Hooks.on("updateToken", document => {
    const token = document.object;
    if (!token?.refreshTokenLight) return;
    token.refreshTokenLight();
    // With Vision Animation off no frame moves the glow, and core moves its own sources only for a token
    // that sees or sheds light, so the glow goes to where the token stopped.
    if (token.tokenLightSource && !game.settings.get("core", "visionAnimation"))
      token.movementAnimationPromise?.finally(() => token.refreshTokenLight());
  });
  // Deferred: core applies a status while it is still building the token's actor.
  Hooks.on("applyTokenStatusEffect", token => queueMicrotask(() => token.refreshTokenLight?.()));
}
