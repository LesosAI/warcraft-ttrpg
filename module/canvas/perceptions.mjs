/**
 * **A FALSE PERCEPTION ON THE BOARD** (the immersion plan's Phase 5): a real token with no actor and a flag
 * that names the character it is shown to. Everything here is drawn per client off that flag; nothing is
 * written, and core gives the GM the move, the resize and the delete.
 *
 * - **The player it is shown to** has it through ordinary sight. A Fel or an Undeath thing fades in while
 *   they look elsewhere on the screen; the Void's is simply there. One that was placed while their board was
 *   still loading fades in the same way once it stands.
 * - **Every other player** has no token at all: not on the board, not under Alt, not in the Placeables tab.
 * - **The GM** sees it faded, with the words *Only Mira sees this* above it. The words carry it, not the fade.
 *
 * Core makes every user the OWNER of a token with no actor (`TokenDocument#getUserLevel`, 14.367), which
 * would let any player select and drag it, so the document class answers for a flagged one.
 */

import { FADE, PIECES, fadeStep, isAside, perceptionOf, seersOf } from "../rules/perceptions.mjs";

/** How solid a false perception is on the GM's board. */
const GM_ALPHA = 0.75;

/** What is fading in on this screen, by token id. */
const fading = new Map();
let watch = null;
/** What this screen has shown whole, by token id: it does not fade in twice. */
const shown = new Set();
/** The last scene this client saw activated. */
let activated = null;

/** Whether this user plays the character a perception is shown to. A GM is never asked: they see every one. */
export function isSeer(flag, user = game.user) {
  const actor = game.actors?.get(flag?.actorId ?? "") ?? null;
  return seersOf(actor?.id ?? null, game.users.map(u => ({
    id: u.id, isGM: u.isGM, characterId: u.character?.id ?? null, owns: actor?.testUserPermission(u, "OWNER") === true
  }))).includes(user.id);
}

/** How solid one is on this screen. */
const shareOf = (token, user = game.user) => (user.isGM ? GM_ALPHA : (fading.get(token.id)?.share ?? 1));

export function perceptionTokenClass(BaseToken) {
  return class PerceptionToken extends BaseToken {
    /** Its flag, or null for a token that is really there. */
    get perception() {
      return perceptionOf(this.document);
    }

    /** @override */
    get isVisible() {
      const flag = this.perception;
      if (flag && !game.user.isGM && (!isSeer(flag) || fading.get(this.id)?.share === 0)) {
        this.detectionFilter = null;
        return false;
      }
      return super.isVisible;
    }

    /** @override */
    _refreshState() {
      super._refreshState();
      const flag = this.perception;
      if (!flag) return;
      this.mesh.alpha *= shareOf(this);
      // Core shows a friendly token's planned path to every player, seen or not.
      if (this.ruler && !game.user.isGM && !isSeer(flag)) this.ruler.visible = false;
    }

    /** @override Core sets the alpha afresh here too, and every turn and every tick of the clock asks for it. */
    _refreshMesh() {
      super._refreshMesh();
      if (this.perception) this.mesh.alpha *= shareOf(this);
    }

    /** @override Core gives a player's character the Party's colour by its actor, and a double has none. */
    getDispositionColor() {
      const double = PIECES[this.perception?.key]?.double;
      if (double && this.document.disposition === CONST.TOKEN_DISPOSITIONS.FRIENDLY) return CONFIG.Canvas.dispositionColors.PARTY;
      return super.getDispositionColor();
    }

    /** @override And a player's own character the colour of what they own, which their own double shows them. */
    _getBorderColor() {
      const flag = this.perception;
      if (PIECES[flag?.key]?.double === "self" && !game.user.isGM && isSeer(flag)) return CONFIG.Canvas.dispositionColors.CONTROLLED;
      return super._getBorderColor();
    }

    /** @override */
    _getTooltipText() {
      const flag = this.perception;
      if (!flag || !game.user.isGM) return super._getTooltipText();
      return game.i18n.format("AZEROTH.Perception.OnlySees", { name: game.actors.get(flag.actorId)?.name ?? "" });
    }

    /** @override Core warns that a token with no actor has no sheet; a double click here does nothing at all. */
    _canView(user, event) {
      return this.perception ? false : super._canView(user, event);
    }
  };
}

export function perceptionDocumentClass(BaseDocument) {
  return class PerceptionTokenDocument extends BaseDocument {
    /** @override */
    getUserLevel(user) {
      if (!perceptionOf(this)) return super.getUserLevel(user);
      const { OWNER, NONE } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
      return (user ?? game.user).isGM ? OWNER : NONE;
    }
  };
}

/** One look at everything fading in on this screen. */
function look() {
  const now = Date.now();
  for (const [id, row] of fading) {
    const token = canvas.ready ? canvas.tokens.get(id) : null;
    if (!token) {
      if (now - row.since > FADE.waitMs * 2) fading.delete(id);
      continue;
    }
    const at = canvas.clientCoordinatesFromCanvas(token.center);
    Object.assign(row, fadeStep(row, { now, aside: isAside(at, { width: window.innerWidth, height: window.innerHeight }) }));
    if (row.share === 1) {
      fading.delete(id);
      shown.add(id);
    }
    token.renderFlags.set({ refreshState: true, refreshVisibility: true });
  }
  if (!fading.size) {
    clearInterval(watch);
    watch = null;
  }
}

/** Whether a thing fades in for this player. */
const fades = flag => Boolean(flag?.subtle) && !game.user.isGM && isSeer(flag);

function fadeIn(id) {
  fading.set(id, { since: Date.now(), begun: null, share: 0 });
  watch ??= setInterval(look, FADE.everyMs);
}

/** A thing put on the board this player is looking at fades in. */
function onCreate(document) {
  if (document.parent?.id === canvas.scene?.id && fades(perceptionOf(document))) fadeIn(document.id);
}

/**
 * **A BOARD DRAWN AFTER AN ACTIVATION** fades in what this screen has not shown yet, because an activation places
 * its things while the players' boards still load. One drawn at any other time, a page reloaded or a scene come
 * back to, has them standing there. Asked as the board begins to draw, so nothing shows for a moment, and again
 * when it stands, which is when the player starts to look.
 */
function onBoard() {
  if (game.user.isGM) return;
  for (const document of canvas.scene?.tokens ?? []) {
    if (shown.has(document.id) || !fades(perceptionOf(document))) continue;
    const row = fading.get(document.id);
    if (row) { if (row.begun === null) row.since = Date.now(); }
    else if (canvas.scene.id === activated) fadeIn(document.id);
    else shown.add(document.id);
  }
}

/** Who plays or owns a character may change while the board stands. */
function redraw() {
  if (!canvas?.ready) return;
  for (const token of canvas.tokens.placeables) {
    if (token.perception) token.renderFlags.set({ refreshState: true, refreshVisibility: true });
  }
}

export function registerPerceptionTokens() {
  CONFIG.Token.objectClass = perceptionTokenClass(CONFIG.Token.objectClass);
  CONFIG.Token.documentClass = perceptionDocumentClass(CONFIG.Token.documentClass);
  Hooks.on("createToken", onCreate);
  Hooks.on("updateScene", (scene, changes) => { if (changes.active === true) activated = scene.id; });
  Hooks.on("canvasInit", onBoard);
  Hooks.on("canvasReady", onBoard);
  Hooks.on("canvasTearDown", () => fading.clear());
  Hooks.on("updateUser", (user, changes) => { if ("character" in changes || "role" in changes) redraw(); });
  Hooks.on("updateActor", (actor, changes) => { if ("ownership" in changes) redraw(); });
}
