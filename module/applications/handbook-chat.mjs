import { readable, indexLinks } from "./handbook-index.mjs";

const t = key => game.i18n.localize("AZEROTH.Handbook." + key);
const allowed = new Set(["P", "BR", "STRONG", "EM", "B", "I", "UL", "OL", "LI", "BLOCKQUOTE",
  "CODE", "TABLE", "THEAD", "TBODY", "TR", "TH", "TD", "HR", "SUP", "SUB", "S"]);

/** Public copies are a deliberate GM disclosure when any reader lacks access. */
export function canPost(entry) {
  const page = entry?.page;
  if (!page || !readable(page) || !readable(page.parent)) return false;
  if (game.user.isGM) return true;
  return game.users.every(user => user.isGM || (page.parent.testUserPermission(user, "OBSERVER")
    && page.testUserPermission(user, "OBSERVER")));
}

// Chat is enriched a second time on every client. Never copy a live roll,
// embedded document, document link, controls, hidden content or arbitrary attributes.
export function inertText(text) {
  return text.replace(/@\w+\[[^\]]+\](?:\{([^}]*)\})?/g, (_, label) => label ?? "")
    .replace(/\[\[/g, "[\u200b[").replace(/@(?=\w+\[)/g, "@\u200b");
}

function copyNode(node, parent) {
  if (node.nodeType === Node.TEXT_NODE) {
    parent.append(inertText(node.data));
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE || node.matches(
    ".secret:not(.revealed),[hidden],.gm-only,[data-gm-only],script,style,button,form,iframe,template"
  )) return;
  if (allowed.has(node.tagName)) {
    const tag = document.createElement(node.localName);
    parent.append(tag);
    parent = tag;
  }
  for (const child of node.childNodes) copyNode(child, parent);
}

export async function handbookCard(entry, entries) {
  const source = document.createElement("template");
  source.innerHTML = entry.html;
  const body = document.createElement("div");
  for (const node of source.content.childNodes) copyNode(node, body);
  if (!body.textContent.trim() || ["04.3", "07.18"].includes(entry.section)) {
    const list = document.createElement("ul");
    for (const item of indexLinks(entry, entries)) {
      const li = document.createElement("li");
      li.textContent = inertText(item.label);
      list.append(li);
    }
    if (list.childElementCount) body.append(list);
  }
  if (!body.textContent.trim()) return null;
  return foundry.applications.handlebars.renderTemplate("systems/azeroth-rpg/templates/chat/handbook-card.hbs", {
    title: inertText(entry.title), path: inertText(entry.breadcrumb), body: body.innerHTML, icon: entry.icon
  });
}

export async function postHandbookEntry(entry, index) {
  if (!canPost(entry)) return ui.notifications.warn(t("Unavailable"));
  const content = await handbookCard(entry, index.entries);
  if (!content) return ui.notifications.warn(t("NoExcerpt"));
  const confirmed = await foundry.applications.api.DialogV2.confirm({
    window: { title: t("Post") }, classes: ["ph-post-preview"],
    position: { width: 380 }, modal: true, rejectClose: false,
    content: "<p>" + foundry.utils.escapeHTML(t("PostNotice")) + "</p>" + content,
    yes: { label: t("Post"), icon: "fa-solid fa-comment" }, no: { label: "COMMON.Cancel" }
  });
  if (!confirmed) return;
  if (!canPost(entry) || game.journal.get(entry.page.parent.id)?.pages.get(entry.page.id) !== entry.page) {
    return ui.notifications.warn(t("Unavailable"));
  }
  const message = await ChatMessage.create({
    content, style: CONST.CHAT_MESSAGE_STYLES.OOC, whisper: [], blind: false
  }, { messageMode: "public", chatBubble: false });
  if (!message) ui.notifications.warn(t("PostFailed"));
}
