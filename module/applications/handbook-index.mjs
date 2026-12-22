import { categoryOf, chapterTitle, normalize, plainHeading, prepareEntry } from "../rules/handbook.mjs";
import { isImportedChapter } from "./rules-journals.mjs";

export const readable = doc => Boolean(doc?.testUserPermission(game.user, "OBSERVER"));
const visibleText = s => s.replace(/@UUID\[[^\]]+\]\{([^}]+)\}/g, "$1").replace(/\s+/g, " ").trim();
const clean = s => s.replace(/\.$/, "").trim();
const byChapter = (a, b) => a.name.localeCompare(b.name);
const icons = {
  "01": "scroll_01", "02": "helmet_06", "03": "hammer_04", "04": "misc_gem_diamond_01",
  "05": "misc_book_01", "06": "sword_04", "07": "misc_book_09", "08": "misc_bag_01",
  "09": "misc_map_01", "10": "misc_gem_bloodstone_01", "11": "misc_coin_02",
  "12": "misc_book_10", "12A": "misc_gem_sapphire_01", "12B": "misc_gem_ruby_02",
  "13": "misc_book_11", "14": "misc_monsterclaw_03", "15": "scroll_03", A1: "potion_03"
};
const iconFor = code => `systems/azeroth-rpg/assets/art/items/inv_${icons[code] ?? "misc_book_01"}.png`;

/** Index only the current user's readable world copies. A hidden page, archive
 * or secret must contribute nothing, including labels, highlights or snippets. */
export function buildHandbook() {
  const entries = [], chapters = [], byId = new Map(), byLink = new Map();
  for (const doc of game.journal.filter(j => isImportedChapter(j) && j.getFlag("azeroth-rpg", "handbook")
      && readable(j)).sort(byChapter)) {
    const chapter = doc.name;
    const code = chapter.split("-")[0];
    const title = chapterTitle(chapter);
    const group = { chapter, code, title, icon: iconFor(code), pages: [], category: categoryOf(code) };
    const source = doc.getFlag("azeroth-rpg", "sourceId");
    const packKey = "Compendium.azeroth-rpg.rules.JournalEntry." + source;
    for (const page of doc.pages.filter(p => p.type === "text" && readable(p)).sort((a,b) => a.sort - b.sort)) {
      const parts = indexPage(page, group);
      if (!parts.length) continue;
      const head = parts[0];
      group.pages.push({ title: page.name, id: head.id, parts });
      for (const e of parts) {
        byId.set(e.id, e);
        byLink.set(page.uuid + (e.anchor ? "#" + e.anchor : ""), e);
        byLink.set(packKey + ".JournalEntryPage." + page.id + (e.anchor ? "#" + e.anchor : ""), e);
        e.order = entries.length;
        entries.push(e);
      }
    }
    if (!group.pages.length) continue;
    group.id = group.pages[0].id;
    byLink.set(doc.uuid, byId.get(group.id));
    byLink.set(packKey, byId.get(group.id));
    chapters.push(group);
  }
  return { chapters, entries, byId, byLink };
}

function indexPage(page, group) {
  const { code, chapter, category } = group;
  const title = plainHeading(page.name);
  const section = code + "." + page.name.split(".")[0];
  const template = document.createElement("template");
  template.innerHTML = page.text.content;
  const root = template.content;
  if (!page.isOwner) root.querySelectorAll(".secret:not(.revealed)").forEach(node => node.remove());
  if (!root.textContent.trim()) return [];
  const toc = page.constructor.buildTOC([...root.children], { includeElement: true });
  const anchors = new Map(Object.values(toc).map(item => [item.element, item.slug]));
  const entries = [];
  let parent = "", nodes = [];
  let current = { title, anchor: "", depth: 2, breadcrumb: group.title };
  function flush() {
    const id = page.id + (current.anchor ? "#" + current.anchor : "");
    const names = [], text = [], talents = [];
    for (const node of nodes) {
      const rows = node.querySelectorAll("tbody tr");
      if (rows.length) {
        text.push([...node.querySelectorAll("th")].map(th => th.textContent).join(" "));
        for (const row of rows) {
          const cells = [...row.cells].map(c => c.textContent.trim());
          text.push(cells.join(" "));
          const headers = [...row.closest("table").querySelectorAll("thead th")].map(th => th.textContent);
          const label = cells[headers[0] === "Tier" ? 1 : 0];
          if (headers[1] === "Talent") talents.push(label);
          if (label && label.length < 75 && !/^\d/.test(label)) names.push(clean(label));
        }
      } else text.push(node.textContent);
      const lead = node.querySelector("strong:first-child");
      if (lead && lead.textContent.length < 65 && node.textContent.startsWith(lead.textContent)) {
        names.push(clean(lead.textContent));
      }
    }
    entries.push(prepareEntry({ ...current, id, page, category, chapter, code, section, icon: group.icon,
      names, talents, text: visibleText(text.join(" ")), html: nodes.map(n => n.outerHTML).join("") }));
    nodes = [];
  }
  for (const node of root.children) {
    if (!anchors.has(node)) { nodes.push(node); continue; }
    flush();
    const depth = Number(node.tagName[1]);
    if (depth === 3) parent = "";
    current = { title: node.textContent, depth, anchor: anchors.get(node),
      breadcrumb: [group.title, title, parent].filter(Boolean).join(" › ") };
    if (depth === 3) parent = current.title;
  }
  flush();
  return entries;
}

export function indexLinks(entry, entries) {
  const links = [];
  const link = (e, label) => links.push({ id: e.id, label, context: e.breadcrumb });
  if (entry.section === "07.18" || entry.section === "04.3" || (entry.section === "08.5" && !entry.anchor)) {
    for (const e of entries) {
      if (e.chapter !== entry.chapter || e.depth !== 4) continue;
      if (entry.section === "04.3") {
        for (const name of e.talents) link(e, name);
      } else if (entry.section === "07.18" || e.section === "08.5") link(e, e.title);
    }
    return links.sort((a, b) => a.label.localeCompare(b.label));
  }
  for (let i = entry.order + 1; i < entries.length; ++i) {
    const next = entries[i];
    if (next.page !== entry.page || next.depth <= entry.depth) break;
    if (next.depth === entry.depth + 1) link(next, next.title);
  }
  return links;
}

const PACKS = {
  "02": ["classes", "races", "talents"], "03": ["professions"], "04": ["talents", "gadgets"],
  "07": ["spells"], "08": ["traits", "weapons", "armor", "gear", "services", "affixes"],
  "14": ["bestiary"], "15": ["legacies"], A1: ["conditions"]
};

/** Resolve only the displayed subsection, with pack visibility checked on every use. */
export async function documentsFor(entry, cache) {
  const links = [];
  const wanted = new Set([entry.key, ...(entry.labels.length <= 40 ? entry.labels : [])]);
  for (const key of PACKS[entry.code] ?? []) {
    const pack = game.packs.get("azeroth-rpg." + key);
    if (!pack?.visible) continue;
    if (!cache.has(key)) {
      const lookup = new Map();
      for (const item of await pack.getIndex({ fields: key === "bestiary" ? ["system.art"] : [] })) {
        const name = normalize(item.name).replace(/ x$/, "");
        if (!lookup.has(name)) lookup.set(name, []);
        lookup.get(name).push({ uuid: pack.getUuid(item._id), name: item.name, img: item.img, art: item.system?.art });
      }
      cache.set(key, lookup);
    }
    for (const name of wanted) links.push(...(cache.get(key).get(name) ?? []));
  }
  return links;
}
