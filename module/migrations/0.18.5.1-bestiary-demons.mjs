/**
 * Migration to 0.18.5.1 - the Warlock's greater demons and the Windfury Totem, on the creatures a world
 * already holds (the class adjustment pass, rulings 1, 2 and 12; D-2222, D-2226).
 *
 * 14 section 11 rewrote three blocks and section 13 one: the **Doomguard** is a tier 3 caster (Health 77,
 * Defense 17, AP 3 / 2 / 2, Ward 3 Fel and 3 Shadow, Power 16, a Doomblade of +6 and 6, Spells at DC 17
 * with Cripple, Curse of Ruin and Chaosbrand, War Stomp and Names You at DC 17, Slowed among what it
 * inflicts); the **Infernal** has AP 8 / 4 / 4 and Ward 4 (Fel); the **Felguard** has AP 6 / 4 / 4, Power 6,
 * Spells (DC 15) Demonhide and Howl of Terror, Frightened among what it inflicts, and two new abilities,
 * **Felstorm** and **Axe Toss**; the **Windfury Totem** adds half the shaman's tier, rounded up. 14 section
 * 11 says *"One block serves both meetings"*, so a wild demon a GM dragged out and a warlock's bound one
 * are the same creature, and every NPC in the world - world actors, the unlinked tokens on every scene
 * and the creatures in unlocked world packs (`walk.mjs`), a bound creature included - is read against
 * its PACK COPY (D-665).
 *
 * The law is 0.16.1.1's, used whole (`0.16.1.1-bestiary-audit-law.mjs#planCreature`):
 *
 * 1. **The old value is recorded, the new one is read off the pack.** `BEFORE` holds, for each of the
 *    four entries, only the OLD value of each stored field that moved, as a marker (a short value
 *    literally, a long one and every row as a fingerprint), generated from HEAD's `packs-src/bestiary`
 *    against the re-parsed one by the law's own `changedFields`, `rowOps` and `markerOf`.
 * 2. **A field is written only where the stored value is still the old pack's.** A field equal to the
 *    new value has nothing to do; a field equal to neither is a GM's own and is kept and logged. A
 *    pool's value follows its maximum only where the creature stood at full (the Doomguard's Health
 *    80 to 77, its Power 8 to 16; the Felguard's Power, never held before, opens full at 6).
 * 3. **A row list is judged row by row, by name**: Doomblade, War Stomp, Names You and the Windfury row
 *    are restamped from the pack only where they still hold the old row; Felstorm and Axe Toss are
 *    added only where no row of that name stands, so the pack's own descriptor (Felstorm's reach
 *    plan, Axe Toss's own door) arrives with them.
 * 4. **A bound creature keeps its Initiative** (it acts on its owner's, D-643).
 * 5. **Idempotent**: once written, every field equals the pack's and nothing is planned again.
 *
 * **A PACK BUILT BEFORE THE PASS DEFERS AND STAMPS NOTHING** (0.18.4's answer): the chain runs this as
 * soon as the code is present, and a pass over an old pack would read every creature as current or as
 * a GM's own. It answers `{deferred: true, reason}`, writes nothing and raises no error, and
 * `runMigrations` leaves the world setting below 0.18.5.1 so the step runs again once the pack is
 * rebuilt. Every document touched is logged.
 */

import { BESTIARY_PACK, entryFor, initiativeDerived, planCreature } from "./0.16.1.1-bestiary-audit-law.mjs";
import { packSystems, rawSystem, walkWorld } from "./walk.mjs";

/** The migration's version, as the chain names it. */
export const VERSION = "0.18.5.1";

export { BESTIARY_PACK };

/**
 * **THE BEFORE TABLE**: the old pack value of every field and row the pass moved, by entry id. Generated
 * from `git show HEAD:packs-src/bestiary/<entry>.yaml` (release 0.18.4, commit 32ccc362c) against the
 * re-parsed source by 0.16.1.1's `changedFields`, `rowOps` and `markerOf`; `0.18.5.1-bestiary-demons.test.mjs`
 * regenerates it from the same two sources and fails on any difference.
 */
export const BEFORE = Object.freeze({
  creatures: Object.freeze({
    sXqGXCfDVPsmmPiZ: Object.freeze({
      name: "Doomguard",
      fields: Object.freeze({
        tier: 2,
        "health.max": 80,
        defense: 14,
        ap: Object.freeze({ body: 5, head: 4, limb: 3 }),
        ward: Object.freeze({ fel: 4 }),
        spells: Object.freeze({ "#": "101rwa3nggt.28mj8whxpjf" }),
        inflicts: Object.freeze(["frightened", "stunned"]),
        "power.max": 8,
        behavior: Object.freeze({ "#": "1rd8ljizs8.bi10bbcnm2" }),
        tactics: Object.freeze({ "#": "1z9bvnbjdsw.2g8pxur6tqv" })
      }),
      rows: Object.freeze({
        attacks: Object.freeze([
          Object.freeze({ name: "Doomblade", to: "Doomblade", was: Object.freeze({ "#": "egbobf7vd.1atsieu92sv" }) })
        ]),
        creatureAbilities: Object.freeze([
          Object.freeze({ name: "War Stomp", to: "War Stomp", was: Object.freeze({ "#": "234krwrk41k.8olcz2nqfb" }) }),
          Object.freeze({ name: "Names You", to: "Names You", was: Object.freeze({ "#": "1tgp1us1a4p.1agqb5u05d3" }) })
        ])
      })
    }),
    CjkaCPz4yTCVKYRC: Object.freeze({
      name: "Infernal",
      fields: Object.freeze({
        ap: Object.freeze({ body: 6 }),
        ward: Object.freeze({ fire: 4 }),
        tactics: Object.freeze({ "#": "2fue2rpzyak.tuix33vw8n" })
      }),
      rows: Object.freeze({})
    }),
    vaH2nS8Fb12hPIbj: Object.freeze({
      name: "Felguard",
      fields: Object.freeze({
        ap: Object.freeze({ body: 5, head: 4, limb: 3 }),
        spells: Object.freeze({ names: Object.freeze([]) }),
        inflicts: Object.freeze(["prone"]),
        "power.max": null
      }),
      rows: Object.freeze({
        creatureAbilities: Object.freeze([
          Object.freeze({ name: null, to: "Felstorm" }),
          Object.freeze({ name: null, to: "Axe Toss" })
        ])
      })
    }),
    d6V8xARxSz0grz9e: Object.freeze({
      name: "Windfury Totem",
      fields: Object.freeze({}),
      rows: Object.freeze({
        creatureAbilities: Object.freeze([
          Object.freeze({ name: "Windfury", to: "Windfury", was: Object.freeze({ "#": "io4saeidno.1cz0op6asqq" }) })
        ])
      })
    })
  })
});

/**
 * Values only a pack compiled after the pass AND after `packs:parse` read this pass's own seeds holds: the
 * Doomguard's tier 3, the Windfury row's half tier, Felstorm's reach plan (`rules/creature-plans.mjs`) and
 * Axe Toss stamped as its own door (`rules/ability-automation.mjs#OWN_DOOR`, no reason).
 */
export const DEMON_SENTINELS = Object.freeze([
  Object.freeze({ name: "Doomguard", says: "tier 3", holds: s => s?.tier === 3 }),
  Object.freeze({ name: "Windfury Totem", says: "half the shaman's tier",
    holds: s => /half the shaman's tier/i.test((s?.creatureAbilities ?? []).find(r => r?.name === "Windfury")?.description ?? "") }),
  Object.freeze({ name: "Felguard", says: "Felstorm's reach plan",
    holds: s => (s?.creatureAbilities ?? []).find(r => r?.name === "Felstorm")?.automation?.plan?.attack?.allowance === "reach" }),
  Object.freeze({ name: "Felguard", says: "Axe Toss as its own door",
    holds: s => {
      const a = (s?.creatureAbilities ?? []).find(r => r?.name === "Axe Toss")?.automation;
      return a?.kind === "utility" && a.action === "reaction" && !a.reason;
    } })
]);

/**
 * The sentinels a pack fails, by name and value: empty where the pack carries the pass.
 *
 * @param {Map<string, object>|null|undefined} byName  the pack's systems by creature name
 * @returns {string[]}
 */
export function missingSentinels(byName) {
  return DEMON_SENTINELS.filter(s => !s.holds(byName?.get?.(s.name) ?? null)).map(s => `${s.name} (${s.says})`);
}

/**
 * What a stale bestiary pack answers (`index.mjs#migrationOutcome`): deferred, with the reason in words.
 *
 * @param {(key: string) => string} [localize]
 * @returns {{deferred: true, reason: string}}
 */
export function demonsDeferred(localize = key => game.i18n.localize(key)) {
  return { deferred: true, reason: localize("AZEROTH.Migration.BestiaryDemonsPackStale") };
}

/** Where a stored creature says it was dragged from: core's record, or the flag before it. */
function sourceOf(doc) {
  const source = doc?._source ?? {};
  return source._stats?.compendiumSource ?? doc?._stats?.compendiumSource ?? source.flags?.core?.sourceId ?? null;
}

export async function migrate(log = console.log, table = BEFORE) {
  const bestiary = await packSystems(BESTIARY_PACK);
  const missing = missingSentinels(bestiary.byName);
  if (missing.length) {
    console.warn(bestiary.byName.size
      ? `azeroth-rpg | ${VERSION}: ${BESTIARY_PACK} predates the greater demons and the Windfury Totem of the class adjustment pass (it lacks ${missing.join(", ")}), so no creature was changed.`
      : `azeroth-rpg | ${VERSION}: ${BESTIARY_PACK} is not available, so no creature was changed.`);
    return demonsDeferred();
  }
  const counts = { creatures: 0, fields: 0, kept: 0, unmatched: 0 };
  const touched = await walkWorld({
    actor: doc => {
      if (doc.type !== "npc") return null;
      const source = sourceOf(doc);
      const flags = doc?._source?.flags ?? doc?.flags ?? null;
      const entryName = flags?.["azeroth-rpg"]?.bond?.entryName ?? null;
      // A source naming another entry answers null (`entryFor`), so a renamed copy of a Felguard Elite is never read as a Felguard.
      const entry = entryFor({ name: doc.name, source, entryName }, table);
      if (!entry) return null;
      const plan = planCreature(rawSystem(doc), bestiary.byName.get(entry.name) ?? null, entry, { derivedInitiative: initiativeDerived(flags) });
      const where = `${doc.name} (${doc.uuid ?? doc.id})`;
      if (plan.written.length) log(`azeroth-rpg | ${VERSION}: ${where} takes the ${entry.name}'s new block: ${plan.written.join(", ")}`);
      if (plan.kept.length) log(`azeroth-rpg | ${VERSION}: ${where} keeps its own ${plan.kept.join(", ")}: neither the old pack copy nor the new one`);
      if (plan.unmatched.length) log(`azeroth-rpg | ${VERSION}: ${where} holds no row to restamp for ${plan.unmatched.join(", ")}`);
      if (plan.update) counts.creatures++;
      counts.fields += plan.written.length;
      counts.kept += plan.kept.length;
      counts.unmatched += plan.unmatched.length;
      return plan.update;
    }
  }, log);
  log(`azeroth-rpg | ${VERSION}: ${counts.creatures} creature(s) restamped, ${counts.fields} field(s) or row(s) written, `
    + `${counts.kept} kept as a GM's own, ${counts.unmatched} row(s) unmatched`);
  if ((counts.creatures || counts.kept) && globalThis.game?.i18n) {
    globalThis.ui?.notifications?.info(game.i18n.format("AZEROTH.Migration.BestiaryDemons", {
      creatures: counts.creatures, kept: counts.kept
    }), { permanent: true });
  }
  return touched;
}
