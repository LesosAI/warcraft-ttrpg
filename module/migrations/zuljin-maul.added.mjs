/**
 * **ZUL'JIN'S BEAR'S MAUL, ADDED AFTER THE EARLIER BESTIARY PASSES** (D-2653; the lead: *"Zul'jin's bear needs to have
 * a bear attack."*). No migration: the Shapes of the Loa form brings the maul to a Zul'jin already in a world
 * (`rules/creature-forms.mjs`). An earlier migration's test, which compares today's pack with an older one, takes the
 * row and its words off the pack copy first.
 */
export function withoutBearMaul(doc) {
  if (doc?.name !== "Zul'jin") return doc;
  const out = structuredClone(doc);
  out.system.attacks = out.system.attacks.filter(a => a.name !== "Bear's maul");
  for (const row of out.system.creatureAbilities) {
    row.description = row.description.replace("and the bear's maul, the lynx claws and the", "and the lynx claws and the");
  }
  return out;
}
