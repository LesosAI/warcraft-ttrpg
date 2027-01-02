import { openHandbook, invalidateHandbook, registerPreferences } from "./handbook.mjs";
import { publishHandbook } from "./handbook-publish.mjs";
import { isImportedChapter } from "./rules-journals.mjs";
import { isUnidentified } from "../rules/identify.mjs";

const title = "AZEROTH.Handbook.Title";

export async function refreshHandbook(manual = false) {
  try {
    const report = await publishHandbook({ force: manual });
    if (report && (manual || report.archived)) ui.notifications.info(game.i18n.format("AZEROTH.Handbook.Updated", report));
    if (!report && manual) ui.notifications.warn(game.i18n.localize("AZEROTH.Handbook.ActiveGM"));
    return report;
  } catch (error) {
    console.warn("azeroth-rpg | Players Handbook", error);
    ui.notifications.error(game.i18n.localize("AZEROTH.Handbook.Failed") + " " + error.message, { permanent: true });
  }
}

function button(target, withLabel = false) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = withLabel ? "azeroth-open-handbook" : "ph-reference";
  el.dataset.tooltip = title;
  el.setAttribute("aria-label", game.i18n.localize(title));
  el.innerHTML = '<i class="fa-solid fa-book-open" aria-hidden="true"></i>';
  if (withLabel) el.append(game.i18n.localize(title));
  el.addEventListener("click", event => {
    event.stopPropagation();
    openHandbook(target);
  });
  return el;
}

function reference(node, target) {
  if (node && !node.querySelector(".ph-reference")) node.append(button(target));
}

function traitLink(name) {
  const query = name.replace(/\s*(?:\(\d+\s*ft\)|\d+|\(range\))$/i, "").trim();
  const link = button({ query, chapter: "08-EQUIPMENT" });
  link.textContent = name;
  link.setAttribute("aria-label", game.i18n.localize(title) + " · " + name);
  link.classList.add("ph-trait");
  return link;
}

function actorLinks(app, el) {
  for (const span of el.querySelectorAll(".azeroth-weapon-traits")) {
    if (span.children.length || !span.textContent.trim()) continue;
    const names = span.textContent.split(", ");
    // *Reload* stays plain words: as a link it read as the button that loads the weapon (the lead's report).
    const part = s => /^reload\b/i.test(s.trim()) ? s : traitLink(s);
    span.replaceChildren(...names.flatMap((s, i) => i ? [", ", part(s)] : [part(s)]));
  }
  for (const header of el.querySelectorAll(".azeroth-panel-heading,.azeroth-overview-heading")) {
    if (header.textContent.trim() === game.i18n.localize("AZEROTH.Sheet.ArmorPoints")) reference(header, { section: "06.4" });
  }
  for (const label of el.querySelectorAll(".azeroth-pool-label")) {
    const pool = label.closest(".azeroth-pool");
    reference(label, { section: pool?.querySelector('[data-kind="power"]') || pool?.matches(".is-mana,.is-energy,.is-focus") ? "05.12" : "05.11" });
  }
  for (const label of el.querySelectorAll(".azeroth-track-label")) {
    reference(label, { query: label.textContent.trim(), chapter: "10-CORRUPTION" });
  }
  for (const label of el.querySelectorAll(".azeroth-prof-name")) {
    reference(label, { query: label.textContent.trim(), chapter: "03-PROFESSIONS" });
  }
  for (const row of el.querySelectorAll(".azeroth-condition[data-condition]")) {
    reference(row, { query: row.dataset.condition, chapter: "A1-CONDITIONS" });
  }
  for (const row of el.querySelectorAll(".azeroth-spell[data-item-id]")) {
    const item = app.document.items.get(row.dataset.itemId);
    const img = row.querySelector(":scope > img");
    if (!item || !img || img.closest(".ph-reference")) continue;
    const link = button({ query: item.name, chapter: "07-MAGIC" });
    img.replaceWith(link);
    link.replaceChildren(img);
  }
}

function route(event) {
  if (event.button !== 0 || event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) return;
  const a = event.target.closest?.("a.content-link[data-uuid]");
  if (!a) return;
  const uuid = a.dataset.uuid;
  const worldId = uuid.startsWith("JournalEntry.") && uuid.split(".")[1];
  if (!uuid.startsWith("Compendium.azeroth-rpg.rules.JournalEntry.") &&
      !(worldId && isImportedChapter(game.journal.get(worldId)))) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  openHandbook({ uuid: uuid + (a.dataset.hash ? "#" + a.dataset.hash : "") });
}

export function registerHandbook() {
  registerPreferences();
  game.keybindings.register("azeroth-rpg", "handbook", {
    name: title, editable: [{ key: "KeyH", modifiers: ["Shift"] }],
    onDown: () => { openHandbook(); return true; }
  });
  Hooks.on("renderJournalDirectory", (_app, el) => {
    const footer = el.querySelector("footer.directory-footer");
    if (footer && !footer.querySelector(".azeroth-open-handbook")) footer.prepend(button({}, true));
  });
  Hooks.on("renderAzerothCharacterSheet", actorLinks);
  Hooks.on("renderAzerothNpcSheet", (app, el) => {
    actorLinks(app, el);
    if (game.user.isGM) reference(el.querySelector(".azeroth-banner-npc"), { query: app.document.name, chapter: "14-BESTIARY" });
  });
  Hooks.on("renderAzerothItemSheet", (app, el) => {
    const item = app.document;
    if (isUnidentified(item)) return;
    reference(el.querySelector(".azeroth-item__type"), { query: item.name, chapter: item.system.source?.document });
    for (const tag of el.querySelectorAll('.azeroth-item__tags[data-path$="traits"] .azeroth-item__tag')) {
      const node = tag.firstChild;
      if (node?.nodeType === Node.TEXT_NODE && node.textContent.trim()) node.replaceWith(traitLink(node.textContent.trim()));
    }
  });
  Hooks.on("renderChatMessageHTML", (_message, el) => {
    const card = el.querySelector(".azeroth-card");
    if (card?.dataset.messageKind === "handbook") return;
    const text = card?.querySelector(".azeroth-card-title")?.textContent.trim();
    if (!text) return;
    const section = { attack: "06.1", critical: "06.8", corruption: "10.1", test: "05.1" }[card.dataset.messageKind];
    reference(card.querySelector(".azeroth-card-band"), section ? { section } : { query: text });
  });
  for (const action of ["create", "update", "delete"]) {
    for (const type of ["JournalEntry", "JournalEntryPage"]) {
      Hooks.on(action + type, doc => {
        if (isImportedChapter(doc.parent ?? doc) || doc.getFlag("azeroth-rpg", "archive")) invalidateHandbook();
      });
    }
  }
  document.addEventListener("click", route, true);
}
