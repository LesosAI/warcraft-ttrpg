import { enrich } from "../helpers/enrich.mjs";
import { excerpt, handbookSearch, normalize } from "../rules/handbook.mjs";
import { buildHandbook, documentsFor, indexLinks, readable } from "./handbook-index.mjs";
import { canPost, postHandbookEntry } from "./handbook-chat.mjs";
import { playUI, playWindow } from "../helpers/ui-sound.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const SYSTEM = "azeroth-rpg";
const t = key => game.i18n.localize("AZEROTH.Handbook." + key);
const esc = s => foundry.utils.escapeHTML(String(s));
const SETTINGS = "handbookPreferences";
const step = 40;
let reader;

export function openHandbook(target = {}) {
  reader ??= new PlayersHandbook();
  return reader.openAt(target);
}

export function invalidateHandbook() {
  reader?.invalidate();
}

export function registerPreferences() {
  game.settings.register(SYSTEM, SETTINGS, { scope: "client", config: false, type: Object, default: {} });
}

function highlight(root, term) {
  if (!term) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const parts = node.data.split(new RegExp("(" + RegExp.escape(term) + ")", "ig"));
    if (parts.length === 1) continue;
    node.replaceWith(...parts.map((part, i) => {
      if (!(i % 2)) return part;
      const mark = document.createElement("mark");
      mark.textContent = part;
      return mark;
    }));
  }
}

export class PlayersHandbook extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "azeroth-handbook", classes: ["azeroth", "azeroth-handbook"],
    window: { title: "AZEROTH.Handbook.Title", icon: "fa-solid fa-book-open", resizable: true },
    position: { width: 1080, height: 790 },
    actions: {
      handbookGo: PlayersHandbook.#onGo,
      handbookBack: PlayersHandbook.#onBack,
      handbookForward: PlayersHandbook.#onForward,
      handbookHome: PlayersHandbook.#onHome,
      handbookSave: PlayersHandbook.#onSave,
      handbookTheme: PlayersHandbook.#onTheme,
      handbookSize: PlayersHandbook.#onSize,
      handbookMenu: PlayersHandbook.#onMenu,
      handbookCopy: PlayersHandbook.#onCopy,
      handbookPost: PlayersHandbook.#onPost,
      handbookClear: PlayersHandbook.#onClear,
      handbookMore: PlayersHandbook.#onMore,
      handbookDocument: PlayersHandbook.#onDocument
    }
  };
  static PARTS = { body: { template: "systems/azeroth-rpg/templates/handbook.hbs", scrollable: [".ph-nav"] } };

  static #onGo(event, target) { return this.#go(target.dataset.id, target.dataset.term); }
  static #onBack() { this.#travel(-1); }
  static #onForward() { this.#travel(1); }
  static #onHome() { return this.#go(""); }
  static #onSave() { this.#toggleBookmark(); }
  static #onTheme() { this.#change({ dark: !this.#prefs.dark }); }
  static #onSize(event, target) { this.#change({ size: Math.min(24, Math.max(14, this.#prefs.size + Number(target.dataset.step))) }); }
  static #onMenu() { this.element.querySelector(".ph-layout").classList.toggle("ph-fold"); }
  static #onCopy() { return this.#copy(); }
  static async #onPost(event, target) {
    if (this.#posting || !this.#index) return;
    this.#posting = true;
    target.disabled = true;
    try {
      await postHandbookEntry(this.#index.byId.get(this.#id), this.#index);
    } catch (error) {
      console.warn("azeroth-rpg | Players Handbook chat", error);
      ui.notifications.error(t("PostFailed"));
    } finally {
      target.disabled = false;
      this.#posting = false;
    }
  }
  static #onClear() { this.#resetSearch(); }
  static #onMore() { this.#limit += step; this.#search(true); }
  static async #onDocument(event, target) {
    const doc = await fromUuid(target.dataset.uuid);
    if (doc && readable(doc)) await doc.sheet.render({ force: true });
  }

  #index;
  #posting = false;
  #catalogue = new Map();
  #prefs;
  #id = "";
  #term = "";
  #history = [{ id: "" }];
  #position = 0;
  #limit = step;
  #pendingSearch;
  #lastQuery;
  #location = "";
  #timer;
  #scroll = new Map();
  #key = game.world.id + "." + game.user.id;
  constructor() {
    super();
    const saved = game.settings.get(SYSTEM, SETTINGS)[this.#key];
    this.#prefs = { saved: [], recent: [], size: 17, dark: false, ...saved };
  }

  #store() {
    return game.settings.set(SYSTEM, SETTINGS, { ...game.settings.get(SYSTEM, SETTINGS), [this.#key]: this.#prefs });
  }

  #change(change) {
    Object.assign(this.#prefs, change);
    this.#store();
    this.render();
  }

  invalidate() {
    this.#index = undefined;
    this.#catalogue.clear();
    if (this.rendered) this.render();
  }

  async openAt({ id, uuid, query, section, chapter, search } = {}) {
    this.#index ??= buildHandbook();
    const { entries, byLink, byId } = this.#index;
    let item = byId.get(id) ?? byLink.get(uuid);
    if (section) item = entries.find(e => e.section === section && !e.anchor);
    if (query) {
      const hits = handbookSearch(entries, query, chapter);
      const hit = hits[0];
      if (hit?.rank >= 70 || (hits.length === 1 && hit)) item = hit.entry;
      else search = query;
    }
    if ((uuid || id || section) && !item) return ui.notifications.warn(t("Unavailable"));
    if (search) this.#pendingSearch = { query: search, chapter };
    if (item) return this.#go(item.id, query);
    await this.render({ force: true });
    this.bringToFront();
    return this;
  }

  #go(id, term = "") {
    if (id && !this.#index.byId.has(id)) return;
    if (this.#lastQuery && term) {
      this.#history.splice(++this.#position, Infinity, { id: this.#id, search: this.#lastQuery });
    }
    if (this.rendered && id !== this.#id) playUI("page-turn");
    if (id !== this.#id || this.#history[this.#position].search) {
      this.#history.splice(++this.#position, Infinity, { id, term });
    }
    this.#id = id;
    this.#term = term;
    if (id) {
      this.#prefs.recent = [id, ...this.#prefs.recent.filter(k => k !== id)].slice(0, 12);
      this.#store();
    }
    return this.render({ force: true }).then(() => { this.bringToFront(); return this; });
  }

  #travel(step) {
    const to = this.#history[this.#position + step];
    if (!to) return;
    if (to.id !== this.#id) playUI("page-turn");
    this.#position += step;
    this.#id = to.id;
    this.#term = to.term;
    this.#pendingSearch = to.search;
    this.render();
  }

  #toggleBookmark() {
    const saved = this.#prefs.saved;
    this.#change({ saved: saved.includes(this.#id) ? saved.filter(k => k !== this.#id) : [this.#id, ...saved] });
  }

  async #copy() {
    const entry = this.#index.byId.get(this.#id);
    if (!entry || !readable(entry.page) || !readable(entry.page.parent)) return;
    const ref = entry.page.uuid + (entry.anchor ? "#" + entry.anchor : "");
    // A copied link can be pasted into chat. Never put a GM-only title in its public label.
    await game.clipboard.copyPlainText("@UUID[" + ref + "]{" + t("Title") + "}");
    ui.notifications.info(t("Copied"));
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const index = this.#index ??= buildHandbook();
    const { byId, entries, chapters } = index;
    const entry = byId.get(this.#id);
    const list = ids => ids.map(k => byId.get(k)).filter(Boolean);
    const data = { ...context, chapters, categories: [...new Set(chapters.map(c => c.category))].map(key =>
      ({ key, label: game.i18n.localize("AZEROTH.Handbook.Categories." + key) })), saved: list(this.#prefs.saved), recent: list(this.#prefs.recent),
      size: this.#prefs.size, dark: this.#prefs.dark, bookmarked: this.#prefs.saved.includes(this.#id),
      back: this.#position > 0, forward: this.#position < this.#history.length - 1 };
    if (!entry) return data;
    const contents = indexLinks(entry, entries);
    const documents = await documentsFor(entry, this.#catalogue);
    const html = await enrich(entry.html, { relativeTo: entry.page, secrets: entry.page.isOwner });
    if (this.#index !== index || !readable(entry.page) || !readable(entry.page.parent)) return this._prepareContext(options);
    const parent = entry.anchor ? entries.slice(0, entry.order).findLast(e => e.depth < entry.depth && e.page === entry.page)
      : byId.get(chapters.find(c => c.chapter === entry.chapter).id);
    const portrait = documents.find(d => normalize(d.name) === entry.key)?.art;
    return { ...data, entry, contents, html, documents, portrait, parent, canPost: canPost(entry),
      previous: entries[entry.order - 1], next: entries[entry.order + 1] };
  }

  _onRender(context, options) {
    super._onRender(context, options);
    const el = this.element;
    const input = el.querySelector(".ph-query");
    const article = el.querySelector(".ph-article");
    const nav = el.querySelector(".ph-nav");
    const active = [...nav.querySelectorAll(".ph-section")].find(n => n.dataset.id === context.entry?.page.id);
    if (active) {
      active.closest("details").open = true;
      active.setAttribute("aria-current", "page");
      if (!this.#scroll.has("nav") || this.#location !== context.entry?.chapter) active.scrollIntoView({ block: "nearest" });
      this.#location = context.entry.chapter;
      this.#scroll.set("nav", true);
    }
    const key = this.#id;
    if (article) {
      this.#decorate(article, context);
      const mark = article.querySelector("mark");
      if (mark) mark.scrollIntoView({ block: "center" });
      else article.scrollTop = this.#scroll.get(key) ?? 0;
      article.addEventListener("scroll", () => this.#scroll.set(key, article.scrollTop), { passive: true });
    }
    clearTimeout(this.#timer);
    input.addEventListener("input", () => {
      clearTimeout(this.#timer);
      this.#timer = setTimeout(() => this.#search(), 110);
    });
    for (const select of el.querySelectorAll(".ph-tools select")) select.addEventListener("change", () => this.#search());
    el.querySelector(".ph-root").addEventListener("keydown", event => this.#keys(event));
    this.#lastQuery = undefined;
    if (this.#pendingSearch) {
      const { query, chapter, category } = this.#pendingSearch;
      this.#pendingSearch = null;
      input.value = query;
      if (chapter) el.querySelector(".ph-filter").value = chapter;
      if (category) el.querySelector(".ph-category").value = category;
      this.#search();
    }
    if (!context.entry || el.querySelector(".ph-results:not([hidden])")) input.focus();
  }

  #decorate(article, { entry }) {
    for (const node of article.querySelectorAll("a[data-uuid]")) {
      const match = this.#index.byLink.get(node.dataset.uuid);
      if (match) {
        node.dataset.action = "handbookGo";
        node.dataset.id = match.id;
      }
    }
    const body = article.querySelector(".ph-prose");
    const targets = new Map();
    for (const e of this.#index.entries) {
      if (e.key.length < 4 || e === entry || !e.anchor) continue;
      // Avoid turning ordinary words into links to unrelated table headings.
      if (e.code !== "A1" && e.chapter !== entry.chapter && !["07", "08"].includes(e.code)) continue;
      const existing = targets.get(e.key);
      if (existing?.code === "A1") continue;
      if (e.code === "A1" || !targets.has(e.key)) targets.set(e.key, e);
      else targets.set(e.key, null);
    }
    const related = new Set();
    for (const node of body.querySelectorAll("strong,td:first-child")) {
      if (node.closest("a") || node.childElementCount) continue;
      const dest = targets.get(normalize(node.textContent));
      if (!dest) continue;
      const link = document.createElement("button");
      link.type = "button";
      link.className = "ph-inline";
      link.dataset.action = "handbookGo";
      link.dataset.id = dest.id;
      link.textContent = node.textContent;
      node.replaceChildren(link);
      related.add(dest);
    }
    const aside = article.querySelector(".ph-related");
    for (const dest of [...related].slice(0, 12)) {
      const link = document.createElement("button");
      link.type = "button";
      link.dataset.action = "handbookGo";
      link.dataset.id = dest.id;
      link.textContent = dest.title;
      aside.append(link);
    }
    aside.hidden = !related.size;
    for (const table of body.querySelectorAll("table")) {
      const div = document.createElement("div");
      div.className = "ph-table";
      div.tabIndex = 0;
      table.replaceWith(div);
      div.append(table);
    }
    for (const quote of body.querySelectorAll("blockquote")) {
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = t("Note");
      details.open = true;
      quote.replaceWith(details);
      details.append(summary, quote);
    }
    highlight(body, this.#term);
  }

  #resetSearch() {
    const el = this.element;
    el.querySelector(".ph-query").value = "";
    for (const select of el.querySelectorAll(".ph-tools select")) select.value = "";
    this.#search();
    el.querySelector(".ph-query").focus();
  }

  #search(more = false) {
    if (!this.rendered || !this.#index) return;
    const root = this.element;
    const input = root.querySelector(".ph-query").value.trim();
    const chapter = root.querySelector(".ph-filter").value;
    const category = root.querySelector(".ph-category").value;
    const panel = root.querySelector(".ph-results");
    panel.hidden = !input && !chapter && !category;
    this.#lastQuery = panel.hidden ? undefined : { query: input, chapter, category };
    root.querySelector(".ph-reader").hidden = !panel.hidden;
    if (panel.hidden) return;
    if (!more) { this.#limit = step; panel.scrollTop = 0; }
    const hits = handbookSearch(this.#index.entries, input, chapter, category);
    const heading = hits.length ? game.i18n.format("AZEROTH.Handbook.Matches", { count: hits.length }) : t("Empty");
    panel.innerHTML = '<h2 role="status">' + esc(heading) + '</h2>';
    for (const { entry, query } of hits.slice(0, this.#limit)) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.action = "handbookGo";
      button.dataset.id = entry.id;
      button.dataset.term = query;
      button.innerHTML = "<small>" + esc(entry.breadcrumb) + "</small><b>" + esc(entry.title)
        + "</b><span>" + esc(excerpt(entry.text, query)) + "</span>";
      highlight(button, query);
      panel.append(button);
    }
    if (hits.length > this.#limit) {
      const moreButton = document.createElement("button");
      moreButton.type = "button";
      moreButton.dataset.action = "handbookMore";
      moreButton.textContent = t("More");
      panel.append(moreButton);
    }
  }

  #keys(event) {
    const input = this.element.querySelector(".ph-query");
    const panel = this.element.querySelector(".ph-results");
    if (event.key === "Escape" && !panel.hidden) {
      event.stopPropagation(); event.preventDefault(); this.#resetSearch(); return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
      event.preventDefault(); input.select(); return;
    }
    if (event.target === input && event.key === "Enter") {
      event.preventDefault(); this.#search();
      if (!panel.hidden) panel.querySelector("[data-id]")?.click();
    }
    if (!panel.hidden && ["ArrowDown", "ArrowUp"].includes(event.key)
      && (event.target === input || panel.contains(event.target))) {
      event.preventDefault();
      const buttons = [input, ...panel.querySelectorAll("button")];
      buttons[buttons.indexOf(event.target) + (event.key === "ArrowDown" ? 1 : -1)]?.focus();
    }
  }

  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    playWindow("book-open", { opens: true });
  }

  _onClose(options) {
    clearTimeout(this.#timer);
    reader = undefined;
    super._onClose(options);
  }

  async _preClose(options) {
    playWindow("book-close");
    await super._preClose(options);
  }
}
