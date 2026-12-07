/**
 * Migration to 0.18.6.1 - the Paladin's two retired spells (D-2232; the lead, 2026-12-06: *"Replace the two
 * spells for the paladin with new utility or party buff options that fit the lore and do something different
 * than the blessings."*). 07 retired **Blessing of Kings** (Holy tier 2) and **Blessing of Might** (Holy tier
 * 3); **Resistance Aura** and **Hand of Protection** stand in their places, which closes O-801.
 *
 * What a world already holds, and what each takes:
 *
 * 1. **AN EMBEDDED COPY OF EITHER SPELL IS DELETED**, on a world actor, an unlinked token's actor and an actor
 *    in an unlocked world pack. A copy is matched by its name AND its pack identity: `type` spell, the pack's
 *    `identifier` and 07 as its `source.document` (`isRetiredSpell`). A GM's own spell that merely shares a
 *    name, and carries no 07 source, is left alone. **Nothing is granted in its place**: whether a Paladin
 *    learns Resistance Aura or Hand of Protection is the player's pick through the one learning door
 *    (`spell-access.mjs#spellLearnRefusal`), and a spell handed over here would skip it.
 * 2. **A WORLD ITEM OR AN UNLOCKED WORLD PACK'S ITEM** that is one of the two is deleted, matched the same way.
 * 3. **A CREATURE'S SPELLS LINE NAMES THE SUCCESSOR**: `system.spells.names` takes Resistance Aura for Blessing of
 *    Kings and Hand of Protection for Blessing of Might, in place (14's Scarlet Praetorian is the one block in
 *    the book that named either). A name the line already holds is not written twice.
 * 4. **EVERY ACTOR TOUCHED IS NAMED TO THE GMs** in ONE whispered chat line (`AZEROTH.Migration.PaladinSpellsDeleted`
 *    and `AZEROTH.Migration.PaladinSpellsSwapped`), and every document is logged.
 *
 * **A PACK BUILT BEFORE D-2232 DEFERS AND WRITES NOTHING** (0.18.5.2's answer): where the spells pack lacks
 * `resistance-aura` or `hand-of-protection`, or still holds `blessing-of-kings` or `blessing-of-might`, it
 * answers `{deferred: true, reason}` and `runMigrations` leaves the world setting below 0.18.6.1.
 *
 * Idempotent: a second run finds no retired spell and no retired name, and writes nothing.
 */

/** The migration's version, as the chain names it. */
export const VERSION = "0.18.6.1";

/** The pack a spell is read from. */
export const SPELLS_PACK = "azeroth-rpg.spells";

/** The two retired spells, by identifier: the name a copy carries and the spell that took its place. */
export const RETIRED_SPELLS = Object.freeze({
  "blessing-of-kings": Object.freeze({ name: "Blessing of Kings", successor: "Resistance Aura", successorId: "resistance-aura" }),
  "blessing-of-might": Object.freeze({ name: "Blessing of Might", successor: "Hand of Protection", successorId: "hand-of-protection" })
});

/** The chapter a pack spell names as its source. */
const SOURCE_DOCUMENT = "07-MAGIC";

const idOf = doc => doc?._id ?? doc?.id ?? null;
const escape = text => String(text ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const systemOf = doc => doc?._source?.system ?? doc?.system ?? {};

/**
 * Whether a stored item is a copy of a retired spell: a spell, the pack's identifier, the pack's name, and 07
 * as its source.
 *
 * @param {{type?: string, name?: string, system?: object, _source?: object}} doc
 * @returns {boolean}
 */
export function isRetiredSpell(doc) {
  if (doc?.type !== "spell") return false;
  const system = systemOf(doc);
  const retired = RETIRED_SPELLS[system?.identifier];
  return Boolean(retired) && doc.name === retired.name && system?.source?.document === SOURCE_DOCUMENT;
}

/**
 * The ids of the retired spells among some items, sorted so a run is deterministic.
 *
 * @param {Iterable<object>} items
 * @returns {string[]}
 */
export function retiredDeletes(items = []) {
  return [...(items ?? [])].filter(isRetiredSpell).map(idOf).filter(Boolean).sort();
}

/**
 * **A CREATURE'S SPELLS LINE WITH THE SUCCESSORS IN PLACE**, or null where it names neither retired spell.
 *
 * @param {string[]} names
 * @returns {{names: string[], swapped: string[]}|null}
 */
export function spellNamesSwap(names = []) {
  const list = Array.isArray(names) ? names.map(n => String(n ?? "")) : [];
  const byName = new Map(Object.values(RETIRED_SPELLS).map(r => [r.name, r.successor]));
  if (!list.some(n => byName.has(n))) return null;
  const out = [];
  const swapped = [];
  for (const n of list) {
    const next = byName.get(n) ?? n;
    if (byName.has(n)) swapped.push(n);
    if (!out.includes(next)) out.push(next);
  }
  return { names: out, swapped };
}

/**
 * Whether the spells pack carries D-2232: the two successors stand and the two retired spells are gone. The
 * faults in words, empty where the pack is current.
 *
 * @param {Iterable<string>} identifiers  every spell identifier the pack holds
 * @returns {string[]}
 */
export function packStale(identifiers = []) {
  const held = new Set(identifiers ?? []);
  const out = [];
  for (const [id, r] of Object.entries(RETIRED_SPELLS)) {
    if (!held.has(r.successorId)) out.push(`lacks ${r.successorId}`);
    if (held.has(id)) out.push(`still holds ${id}`);
  }
  return out;
}

/**
 * What a stale pack answers (`index.mjs#migrationOutcome`): deferred, with the reason in words.
 *
 * @param {(key: string) => string} [localize]
 * @returns {{deferred: true, reason: string}}
 */
export function paladinSpellsDeferred(localize = key => game.i18n.localize(key)) {
  return { deferred: true, reason: localize("AZEROTH.Migration.PaladinSpellsPackStale") };
}

/** The spell identifiers the spells pack holds, read off its index. */
async function packIdentifiers() {
  const pack = globalThis.game?.packs?.get(SPELLS_PACK) ?? null;
  if (!pack) return [];
  const index = await pack.getIndex({ fields: ["system.identifier"] });
  return [...index].map(e => e?.system?.identifier).filter(Boolean);
}

/** The line the GMs read for one actor: what was deleted and what its Spells line names now. */
function gmLine(actor, deleted, swapped) {
  const parts = [];
  if (deleted.length) parts.push(game.i18n.format("AZEROTH.Migration.PaladinSpellsDeleted", { name: actor.name, spells: deleted.join(", ") }));
  if (swapped.length) {
    const now = swapped.map(n => Object.values(RETIRED_SPELLS).find(r => r.name === n)?.successor ?? n);
    parts.push(game.i18n.format("AZEROTH.Migration.PaladinSpellsSwapped", { name: actor.name, spells: swapped.join(", "), successors: now.join(", ") }));
  }
  return parts.join(" ");
}

export async function migrate(log = console.log) {
  const stale = packStale(await packIdentifiers());
  if (stale.length) {
    console.warn(`azeroth-rpg | ${VERSION}: the spells pack predates D-2232 (it ${stale.join(", ")}), so no spell was changed.`);
    return paladinSpellsDeferred();
  }
  let touched = 0;
  const notes = [];

  // 1. The world's own items, then an unlocked world pack's.
  const worldIds = retiredDeletes(game.items ?? []);
  if (worldIds.length) {
    await Item.deleteDocuments(worldIds);
    log(`azeroth-rpg | ${VERSION}: ${worldIds.length} world spell item(s) deleted (Blessing of Kings, Blessing of Might)`);
    touched += worldIds.length;
  }

  /** One actor: its retired spells deleted and its Spells line swapped. */
  const visit = async (actor, where) => {
    const items = [...(actor.items ?? [])];
    const ids = retiredDeletes(items);
    const deleted = ids.map(id => items.find(i => idOf(i) === id)?.name ?? id);
    if (ids.length) {
      await actor.deleteEmbeddedDocuments("Item", ids, { render: false, azerothBags: "bypass" });
      log(`azeroth-rpg | ${VERSION}: ${where}, ${actor.name} (${actor.id}) - ${deleted.join(", ")} deleted`);
      touched += ids.length;
    }
    const swap = actor.type === "npc" ? spellNamesSwap(systemOf(actor)?.spells?.names) : null;
    if (swap) {
      await actor.update({ "system.spells.names": swap.names }, { render: false, diff: false });
      log(`azeroth-rpg | ${VERSION}: ${where}, ${actor.name} (${actor.id}) - the Spells line names ${swap.names.join(", ")}`);
      touched++;
    }
    if (ids.length || swap) notes.push(gmLine(actor, deleted, swap?.swapped ?? []));
  };

  for (const actor of game.actors ?? []) await visit(actor, "world actor");
  for (const scene of game.scenes ?? []) {
    for (const token of scene.tokens ?? []) {
      if (token.actorLink || !token.actor) continue;
      await visit(token.actor, `token on ${scene.name}`);
    }
  }
  for (const pack of game.packs ?? []) {
    if (pack.metadata?.packageType !== "world" || pack.locked) continue;
    if (pack.documentName === "Item") {
      const ids = retiredDeletes(await pack.getDocuments());
      if (ids.length) {
        await Item.deleteDocuments(ids, { pack: pack.collection });
        log(`azeroth-rpg | ${VERSION}: pack ${pack.metadata.id} - ${ids.length} spell item(s) deleted`);
        touched += ids.length;
      }
    } else if (pack.documentName === "Actor") {
      for (const actor of await pack.getDocuments()) await visit(actor, `pack ${pack.metadata.id}`);
    }
  }

  // 4. One whispered line to the GMs for each actor touched.
  const whisper = [...(game.users ?? [])].filter(u => u.isGM).map(u => u.id);
  for (const content of notes) {
    try {
      await globalThis.ChatMessage?.create({ content: `<p>${escape(content)}</p>`, whisper, speaker: { alias: "Azeroth RPG" } });
    } catch (err) {
      console.warn(`azeroth-rpg | ${VERSION}: the GM's note could not be posted: ${content}`, err);
    }
  }
  return touched;
}
