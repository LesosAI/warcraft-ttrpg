import { completeEdition, editionCurrent, reconcilePages } from "../rules/handbook-sync.mjs";
import { importRulesJournals, isImportedChapter, RULES_PACK, worldChapter } from "./rules-journals.mjs";

const SYSTEM = "azeroth-rpg";
let running;

/**
 * The active GM is the only writer, including during an explicit refresh.
 * A login pass first asks whether every chapter already carries the pack's edition
 * and stops there if it does: the page comparison loads all eighteen chapters from
 * the pack and took about twelve seconds on every GM login. `force` (the Refresh
 * button) always runs the comparison, so it also restores a page edited by hand.
 */
export function publishHandbook({ force = false } = {}) {
  if (!game.user.isActiveGM) return Promise.resolve(null);
  if (running) return force ? running.then(() => publishHandbook({ force })) : running;
  return running = reconcile(force).finally(() => { running = null; });
}

/** The pack index carries each chapter's edition stamp, so no chapter is loaded to ask. */
async function currentChapters() {
  const pack = game.packs.get(RULES_PACK);
  if (!pack) return 0;
  const index = await pack.getIndex({ fields: [`flags.${SYSTEM}.handbook`] });
  const held = game.journal.filter(j => isImportedChapter(j) && j.getFlag(SYSTEM, "sourceId")).map(j => ({
    sourceId: j.getFlag(SYSTEM, "sourceId"), name: j.name, edition: j.getFlag(SYSTEM, "handbook")?.edition }));
  return editionCurrent([...index], held) ? index.size : 0;
}

async function archive(journal, retired = false) {
  const name = game.i18n.localize("AZEROTH.Handbook.Archive");
  const folder = game.folders.find(f => f.type === "JournalEntry" && f.name === name)
    ?? await Folder.create({ name, type: "JournalEntry" });
  const data = journal.toObject();
  const original = { id: journal.id, source: journal.getFlag(SYSTEM, "sourceId"),
    date: Date.now(), ownership: data.ownership, pageOwners: {} };
  const pages = data.pages.map(page => {
    original.pageOwners[page._id] = page.ownership;
    return { _id: page._id, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.INHERIT } };
  });
  const ownership = { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE };
  const flags = { ...data.flags[SYSTEM], sourcePack: null, sourceId: null, archive: original };
  if (retired) {
    const replace = foundry.data.operators.ForcedReplacement.create;
    await journal.update({ folder: folder.id, ownership: replace(ownership),
      [`flags.${SYSTEM}`]: flags, pages: pages.map(p => ({ _id: p._id, ownership: replace(p.ownership) })) });
  } else {
    delete data._id;
    data.flags[SYSTEM] = flags;
    for (const page of data.pages) page.ownership = { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.INHERIT };
    const copy = await JournalEntry.create({ ...data, folder: folder.id, ownership }, { keepEmbeddedIds: true });
    if (!copy || copy.pages.size !== data.pages.length || data.pages.some(p =>
      copy.pages.get(p._id)?.text?.content !== p.text?.content)) {
      throw new Error(game.i18n.localize("AZEROTH.Handbook.ArchiveFailed"));
    }
  }
  console.log(`azeroth-rpg | Archived ${journal.name} (${journal.id})`);
}

async function reconcile(force) {
  const current = force ? 0 : await currentChapters();
  if (current) return { changed: 0, archived: 0, chapters: current };
  const docs = await game.packs.get(RULES_PACK)?.getDocuments() ?? [];
  const sources = docs.map(d => d.toObject());
  if (!completeEdition(sources)) throw new Error(game.i18n.localize("AZEROTH.Handbook.Incomplete"));
  const { folder, added } = await importRulesJournals(docs);
  const active = new Set();
  let changed = 0, archived = 0;
  for (const source of sources) {
    const journal = worldChapter(source._id);
    if (!journal) throw new Error(`Missing chapter ${source.name}`);
    active.add(journal.id);
    const { create, update, retire } = reconcilePages(journal.pages.map(p => p.toObject()), source.pages);
    const stamp = source.flags[SYSTEM].handbook;
    if (update.length || retire.length || journal.name !== source.name) {
      await archive(journal);
      archived++;
    }
    if (create.length) await journal.createEmbeddedDocuments("JournalEntryPage", create, { keepId: true });
    if (update.length) await journal.updateEmbeddedDocuments("JournalEntryPage", update);
    if (retire.length) await journal.deleteEmbeddedDocuments("JournalEntryPage", retire);
    if (journal.name !== source.name || journal.folder?.id !== folder.id
        || journal.getFlag(SYSTEM, "handbook")?.edition !== stamp.edition) {
      await journal.update({ name: source.name, folder: folder.id, [`flags.${SYSTEM}.handbook`]: stamp });
    }
    if (create.length || update.length || retire.length || added.includes(source.name)) {
      console.log(`azeroth-rpg | ${source.name}: +${create.length} / revised ${update.length} / retired ${retire.length}`);
      changed++;
    }
  }
  // Never infer provenance from the folder, title or text of an unrelated journal.
  for (const old of game.journal.filter(j => isImportedChapter(j) && !active.has(j.id) && j.getFlag(SYSTEM, "sourceId"))) {
    await archive(old, true);
    archived++;
  }
  return { changed, archived, chapters: docs.length };
}
