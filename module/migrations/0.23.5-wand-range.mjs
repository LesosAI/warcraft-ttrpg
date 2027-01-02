/**
 * Migration to 0.23.5: a wand shoots (08 §7; D-2657). A wand a world already holds had no Range,
 * so it was swung. Each takes the book's 20 feet; a Range a GM typed is kept.
 *
 * A wand is read off the item itself (its identifier or its base), so no pack is needed. A forged
 * wand's stashed base takes the Range too, or forging it again would take it back. Idempotent.
 */

import { rawSystem, walkWorld } from "./walk.mjs";
import { isWand } from "../rules/wands.mjs";

export const VERSION = "0.23.5";

export const WAND_RANGE = 20;

/** The update one held weapon takes, or null. */
export function changesFor(system, flags) {
  if (!system || !isWand({ identifier: system.identifier, base: flags?.base, subclass: flags?.classic?.subclass })) return null;
  const out = {};
  if (system.range === null || system.range === undefined) out["system.range"] = WAND_RANGE;
  const stash = flags?.generated?.base?.system;
  if (stash && (stash.range === null || stash.range === undefined)) {
    out["flags.azeroth-rpg.generated.base.system.range"] = WAND_RANGE;
  }
  return Object.keys(out).length ? out : null;
}

export async function migrate(log = console.log) {
  return walkWorld({
    item: doc => {
      if (doc.type !== "weapon") return null;
      const changes = changesFor(rawSystem(doc), doc.flags?.["azeroth-rpg"]);
      if (changes) log(`azeroth-rpg | ${VERSION}: ${doc.name} (${doc.id}) shoots at ${WAND_RANGE} feet`);
      return changes;
    }
  }, log);
}
