/** Text-only search. The caller supplies exclusively readable sections. */
export const normalize = text => String(text ?? "").normalize("NFKD")
  .replace(/\p{M}/gu, "").toLowerCase().replace(/['’]/g, "")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const aliases = new Map([["ap", "armor points"], ["sl", "success levels"], ["dr", "damage rating"],
  ["hp", "health"], ["mana points", "mana"], ["armour", "armor"], ["dc", "difficulty"]]);
const preferred = new Map([
  ["called shot", "06.2"], ["called shots", "06.2"], ["hit location", "06.2"],
  ["armor points", "06.4"], ["damage rating", "06.4"], ["ward", "06.4"],
  ["momentum", "05.11"], ["encumbrance", "05.10"], ["overloaded", "05.10"],
  ["success levels", "05.2"], ["critical injury", "06.8"], ["critical injuries", "06.8"]
]);

export function prepareEntry(entry) {
  entry.key = normalize(entry.title).replace(/ x$/, "");
  entry.terms = normalize(entry.text);
  entry.path = normalize(entry.breadcrumb);
  entry.labels = (entry.names ?? []).map(normalize);
  return entry;
}

// One insertion, deletion, substitution or adjacent transposition.
function closeWord(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) ++i;
  if (a.length !== b.length) return a.length > b.length
    ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
  return a.slice(i + 1) === b.slice(i + 1)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

export function handbookSearch(entries, input, chapter = "", category = "") {
  const exact = /^".+"$/.test(input.trim());
  const raw = normalize(input);
  const query = exact ? raw : aliases.get(raw) ?? raw;
  const words = query.split(" ");
  const hits = [];
  for (const e of entries) {
    if ((chapter && e.chapter !== chapter) || (category && e.category !== category)) continue;
    let rank;
    if (!query) rank = 0;
    else if (!exact && preferred.get(query) === e.section && !e.anchor) rank = 110;
    else if (e.key === query) rank = 100;
    else if (e.labels.includes(query)) rank = 95;
    else if (e.key.startsWith(query)) rank = 90;
    else if (e.key.includes(query)) rank = 80;
    else if (e.terms.includes(query)) rank = 50;
    else if (e.path.includes(query)) rank = 35;
    else if (!exact && words.length > 1 && words.every(w =>
      e.path.includes(w) || e.key.includes(w) || e.terms.includes(w))) rank = 25;
    else if (!exact && query.length >= 4 && (closeWord(e.key, query) || e.labels.some(v => closeWord(v, query)))) rank = 70;
    else continue;
    hits.push({ entry: e, rank, query });
  }
  return hits.sort((a, b) => b.rank - a.rank);
}

export function excerpt(text, query) {
  const at = text.toLowerCase().indexOf(query);
  const start = Math.max(0, at - 56);
  return (start ? "…" : "") + text.slice(start, start + 170).trim() + (text.length > start + 170 ? "…" : "");
}

export function chapterTitle(name) {
  return name.split("-").slice(1).map(s => s === "GM" ? s : s === "AND" ? "and"
    : s.slice(0, 1) + s.slice(1).toLowerCase()).join(" ");
}

export const plainHeading = s => s.replace(/^\d+\.\s*/, "");

export function categoryOf(code) {
  if (["01","02","03","04","15"].includes(code)) return "Character";
  if (code.startsWith("12")) return "World";
  if (["13","14"].includes(code)) return "GM";
  if (code === "07") return "Magic";
  if (code === "08") return "Equipment";
  return "Rules";
}
