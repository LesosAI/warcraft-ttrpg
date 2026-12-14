/** D-2243. Update stock wild defenses only. Bonds prepare their separate base on
 * read, so releasing a creature restores its wild defenses without another edit. */
import { reviseDefenses, wardRecord } from "../rules/npc-wards.mjs";
import { packSystems, rawSystem, walkWorld } from "./walk.mjs";

export const VERSION = "0.18.14";

export function planWardUpdate(doc) {
  if (doc.type !== "npc") return null;
  const base = doc.isToken ? doc.token?.baseActor ?? doc : doc;
  const data = base._source ?? base;
  const bond = data.flags?.["azeroth-rpg"]?.bond;
  const uuid = bond?.entryUuid ?? data._stats?.compendiumSource ?? base._stats?.compendiumSource ?? data.flags?.core?.sourceId;
  const raw = rawSystem(doc);
  // Unattributed homebrew can share a name with a pack entry.
  if (!uuid && !bond?.entryName && raw.source?.document !== "14-BESTIARY") return null;
  const record = wardRecord(uuid, bond?.entryName ?? base.name);
  const patch = reviseDefenses(raw, record);
  if (!patch.ward && !patch.immune) return null;
  const update = {};
  // A plain merge retains obsolete schools such as a Flamewaker's Fire Ward.
  if (patch.ward) update["system.ward"] = globalThis.foundry?.data?.operators?.ForcedReplacement?.create?.(patch.ward) ?? patch.ward;
  if (patch.immune) update["system.immune"] = patch.immune;
  // The original advice explicitly denies immunity. Preserve any custom text.
  if (record[1] === "Flamewaker" && patch.immune?.includes("fire")
      && raw.tactics?.endsWith("Its Fire Ward offers protection, not immunity.</p>")) {
    update["system.tactics"] = raw.tactics.replace("Its Fire Ward offers protection, not immunity.</p>", "Fire cannot harm it.</p>");
  }
  return update;
}

export async function migrate(log = console.log) {
  const { byName } = await packSystems("azeroth-rpg.bestiary");
  if (byName.get("Risen Zombie")?.ward?.shadow !== 3 || byName.get("Felhunter")?.ward?.fel !== 7
      || !byName.get("Flamewaker")?.immune?.includes("fire")) {
    return { deferred: true, reason: game.i18n.localize("AZEROTH.Migration.BestiaryWardsPackStale") };
  }
  return walkWorld({ actor: planWardUpdate }, log);
}
