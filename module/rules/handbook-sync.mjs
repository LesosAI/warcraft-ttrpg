/** Only stamped, complete pack builds may change the active edition. */
export function completeEdition(chapters) {
  const marker = chapters[0]?.flags?.["azeroth-rpg"]?.handbook;
  return Boolean(marker?.edition && marker.chapters === chapters.length
    && new Set(chapters.map(c => c.name)).size === chapters.length
    && chapters.every(c => {
      const flags = c.flags?.["azeroth-rpg"];
      return flags?.chapter === c.name && flags.handbook?.edition === marker.edition
        && flags.handbook.chapters === chapters.length && flags.handbook.pages === c.pages.length
        && c.pages.length && c.pages.every(p => p._id && p.name && p.type === "text"
          && typeof p.text?.content === "string" && p.text.content.trim());
    }));
}

/**
 * True when every pack chapter already has a world copy stamped with the same
 * edition and nothing else is imported, so the full page comparison can wait for
 * the next edition or a manual refresh. It reads only the pack index (name, id
 * and edition stamp) and the world's imported chapters, which keeps the check
 * off the 18 large journals the comparison would load on every GM login.
 *
 * @param {{_id: string, name: string, flags?: object}[]} pack  the pack's index entries
 * @param {{sourceId: string, name: string, edition: string}[]} held  every imported world chapter
 */
export function editionCurrent(pack, held) {
  const stamps = pack.map(entry => entry.flags?.["azeroth-rpg"]?.handbook);
  const marker = stamps[0];
  if (!pack.length || !marker?.edition) return false;
  if (stamps.some(s => s?.edition !== marker.edition || s.chapters !== pack.length)) return false;
  if (held.length !== pack.length) return false;
  const bySource = new Map(held.map(h => [h.sourceId, h]));
  return pack.every(entry => {
    const copy = bySource.get(entry._id);
    return Boolean(copy) && copy.name === entry.name && copy.edition === marker.edition;
  });
}

/** Keep IDs on matching pages so notes and shared links survive an update.
 * Snapshot the whole previous chapter before changing prose or retiring pages. */
export function reconcilePages(held, source, inherit = -1) {
  const remaining = new Map(held.map(p => [p._id, p]));
  const create = [], update = [];
  for (const page of source) {
    const old = remaining.get(page._id);
    if (!old) {
      create.push({ ...page, ownership: { default: inherit } });
      continue;
    }
    remaining.delete(page._id);
    const { _id, name, type, text, title, sort } = page;
    if (old.name !== name || old.type !== type || old.text?.content !== text.content
        || old.text?.format !== text.format || old.title?.level !== title.level
        || old.title?.show !== title.show || old.sort !== sort) {
      update.push({ _id, name, type, text, title, sort });
    }
  }
  return { create, update, retire: [...remaining.keys()] };
}
