/**
 * Enrich prose for display: `@UUID[...]{...}` becomes a content link, inline
 * rolls become buttons, secrets are stripped for a non-owner.
 *
 * Enrichment is async, so it is a module function called while a context is
 * prepared - never a Handlebars helper. Every prose field a template prints
 * with a triple-stash goes through here first; the NPC's abilities, the
 * spell card's effect and the talent card printed raw `@UUID[...]` text for
 * a whole pass because only the item description did (2026-09-02).
 *
 * @param {string|null|undefined} html
 * @param {object} [options]
 * @param {Document|null} [options.relativeTo]  Resolves relative links.
 * @param {boolean} [options.secrets]           Keep secret blocks.
 * @returns {Promise<string>}
 */
export async function enrich(html, { relativeTo = null, secrets = false } = {}) {
  if (html === null || html === undefined || html === "") return "";
  let content = String(html);
  // The mixed source pack is private. A player's links go directly to their
  // readable world edition, never to a pack that also contains the GM book.
  if (content.includes("Compendium.azeroth-rpg.rules.") && globalThis.game?.user && !game.user.isGM) {
    const { worldChapter } = await import("../applications/rules-journals.mjs");
    content = content.replace(/@UUID\[Compendium\.azeroth-rpg\.rules\.JournalEntry\.(\w+)(?:\.JournalEntryPage\.(\w+))?\]\{([^}]+)\}/g,
      (_, id, pageId, label) => {
        const journal = worldChapter(id);
        const dest = pageId ? journal?.pages.get(pageId) : journal;
        if (!journal?.testUserPermission(game.user, "OBSERVER") || !dest?.testUserPermission(game.user, "OBSERVER")) return label;
        return "@UUID[" + dest.uuid + "]{" + label + "}";
      });
  }
  return foundry.applications.ux.TextEditor.implementation.enrichHTML(content, { relativeTo, secrets });
}

/** Enrich every string in a list of `{description}` rows into `html`, keeping the rest. */
export async function enrichRows(rows, { relativeTo = null } = {}) {
  return Promise.all((rows ?? []).map(async row => ({
    ...row,
    html: await enrich(row?.description, { relativeTo })
  })));
}
