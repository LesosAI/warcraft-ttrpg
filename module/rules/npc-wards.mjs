/** D-2243. A released creature uses the wild block. A bond keeps its original base
 * before talents, gear, demon role and tier effects. No character data is involved. */
import { WARD_HISTORY } from "./npc-ward-history.mjs";

const byId = new Map(WARD_HISTORY.map(row => [row[0], row]));
const byName = new Map(WARD_HISTORY.map(row => [row[1], row]));

/** A source takes precedence over a rename. Never match a different pack by name. */
export function wardRecord(uuid, name) {
  if (!uuid) return byName.get(name);
  const id = /^Compendium\.azeroth-rpg\.bestiary\.(?:Actor\.)?([a-zA-Z0-9]{16})$/.exec(uuid)?.[1];
  return byId.get(id);
}

/** Return only fields that would change. Treat Ward and immunity to one school
 * together, leaving other schools (including a GM's edits) independent. */
export function reviseDefenses(raw, record, reverse = false) {
  if (!record) return {};
  const [, , oldWard, oldImmune, newWard, newImmune] = record;
  const [from, before, to, after] = reverse
    ? [newWard, newImmune, oldWard, oldImmune]
    : [oldWard, oldImmune, newWard, newImmune];
  const ward = { ...raw.ward };
  const immune = new Set(raw.immune ?? []);
  const patch = {};
  for (const school of new Set([...Object.keys(from), ...Object.keys(to), ...before, ...after])) {
    if (ward[school] !== from[school] || immune.has(school) !== before.includes(school)) continue;
    if (!reverse && raw.vulnerable?.includes(school) && (to[school] || after.includes(school))) continue;
    if (from[school] !== to[school]) {
      if (to[school] === undefined) delete ward[school];
      else ward[school] = to[school];
      patch.ward = ward;
    }
    if (before.includes(school) !== after.includes(school)) {
      if (after.includes(school)) immune.add(school);
      else immune.delete(school);
      patch.immune = [...immune];
    }
  }
  return patch;
}

/** A temporary thrall still uses its own battlefield defenses. */
export function bondedDefenses(raw, bond, source, name) {
  if (!bond?.kind || bond.kind === "thrall") return {};
  return reviseDefenses(raw, wardRecord(bond.entryUuid ?? source, bond.entryName ?? name), true);
}
