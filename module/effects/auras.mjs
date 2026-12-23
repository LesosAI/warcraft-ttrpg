/**
 * What stands on SOMEBODY ELSE, where it touches the canvas: 08 §20's Bulwark
 * of Tyr's Hand (D-696), and every aura a class feature or a talent lays
 * (D-755). `rules/auras.mjs` is the law; this is the reading of the holder,
 * the measurement, the write and the nudge.
 *
 * ## Two patterns, and this is a third of neither
 *
 * `effects/passives.mjs` measures the field for a creature's own passive and
 * writes NOTHING - it resets the actor and lets the model re-derive.
 * `effects/banes.mjs` writes an Active Effect onto another creature, flagged,
 * and does it through `CONFIG.queries` because a PLAYER presses the button that
 * lays it. This is the two halves together: it measures like the first and
 * writes like the second.
 *
 * **There is no query here, and that is the point.** Nobody presses anything -
 * an aura is derived state the world keeps, so ONE client keeps it, and that is
 * the active GM's, exactly as v14's combat lifecycle is active-GM-only (D-627).
 * A query would be a door nobody ever opens, which is the shape D-681 keeps
 * finding.
 *
 * ## Three sources, one door (D-755)
 *
 * `auraSourcesOf` reads every aura a creature HOLDS: a worn thing's Signature
 * (D-696), a class feature's stamped `system.aura` (02 §7's Aura of Resolve,
 * widened by Wide Aura), and a taken talent's row (Avenging Bulwark, Demonic
 * Pact, Tree of Life). `holderFacts` reads what their gates and numbers need -
 * a shield equipped, a spell's laid effect, the holder's own Body Armor Points -
 * and `rules/auras.mjs#ownerAuras` judges them. There is no second system: the
 * Bulwark of Tyr's Hand goes through the same pass as Aura of Resolve.
 *
 * ## Who, from where, and what happens with no token
 *
 * **Allies, the holder among them** (the lead, 2026-09-26, reversing
 * 2026-09-25's *allies, never the holder*): `countsAsAlly` over
 * `canvas/engaged.mjs#allyStandingOf` - in the holder's own fight the
 * tracker's side, out of one the Party and what it has bound - and the holder
 * is their own ally. D-696's own `party` aura keeps its roster, and its
 * *every OTHER member of your party* leaves its bearer out (`excludesHolder`).
 *
 * **Measured from the holder, or from their demon** (`centre`): Demonic Pact
 * is *within 20 feet of it*, so the warlock needs no token of their own, and
 * the owner of anything bound on the scene is read as a holder whether they
 * stand there or not.
 *
 * Core's `measurePath` between the nearest squares two tokens occupy, the way
 * every distance in this system is measured (D-669, D-732: never between the
 * centres, which let a big token's footprint push the aura away), and ONLY
 * through `canvas/footprints.mjs`. **A centre with no token reaches nobody and
 * its auras are lifted**, and so is an ally who has left. That is the OPPOSITE
 * of `passives.mjs`' ruling that a creature with no token keeps its passive,
 * and deliberately: a passive is the creature's own state, while an aura IS a
 * distance from a body. Somebody nobody has placed is standing nowhere.
 *
 * **The viewed scene only, and only what stands on it** (O-142, D-755's
 * review): a pass reads the canvas the active GM is looking at, as it always
 * has, and touches only the creatures with a token there - plus any that this
 * scene laid an aura on and that have since left it (`rules/auras.mjs
 * #auraLaidHere`, off the `scene` every laid effect names). A party standing on
 * another scene keeps what it was last laid while the GM looks at a prep map.
 *
 * ## Why it is diffed
 *
 * A token nudged one square must not delete and re-create an effect on every
 * ally in the room - the sheets would flicker and the log would fill. `diffAuras`
 * keeps an effect that still says the same thing, which is `syncBound`'s own
 * rule (D-643), and leaves one a GM has switched off exactly as it is.
 */

import { AZEROTH } from "../config.mjs";
import { PARANOIA, paranoiaSource } from "../rules/paranoia.mjs";
import { SHIELD_WALL_FLAG, shieldAuraSources } from "../rules/blocks.mjs";
import { DETERRED_FLAG } from "./talent-states.mjs";
import { HEALING_AREA_WARD, healingAreaWardSource } from "../rules/healing-area-ward.mjs";
import {
  AURA_FALLBACK_ICON, AURA_FLAG, AURA_ICONS, AURA_VERSION, auraCentreOf, auraChanges, auraGives, auraLaidHere, auraPayloadOf, auraPlan,
  diffAuras, excludesHolder, followUp, ownerAuras, payloadFromFlag, strongestPerGroup, totemStands
} from "../rules/auras.mjs";
// A counted aura's five are judged once a round and held between (O-784): the round's stamp,
// the held choice, the stamp a kept effect takes, and 05's six seconds for a clock round.
import { auraRestamps, auraRoundStamp, heldMostReached } from "../rules/auras.mjs";
import { ROUND_SECONDS } from "../rules/area-ticks.mjs";
import { countsAsAlly, countsAsEnemy } from "../rules/distance.mjs";
import { auraSpellGates, talentAuraOf, talentAurasFor } from "../rules/talent-effects.mjs";
import { feetBetweenFootprints, footprintOf } from "../canvas/footprints.mjs";
import { allyStandingOf, combatantIn } from "../canvas/engaged.mjs";
// The ONE wait for a moving token to arrive (the final review of D-757).
import { arrived } from "../canvas/arrival.mjs";
import { bondOf, boundOf, worldActorOf } from "../documents/bound.mjs";
// The Ranger's Aspect of the Pack and Aspect of the Wild (the Rogue, Druid and Ranger rework).
import { aspectAuraSourcesOf } from "./aspect-auras.mjs";
// What a placed area lays on a creature while it remains (D-757): the law, the
// metal Crucible asks after, the area's record and who stands to its caster.
import { hasAreaTick, riderPayload, ridersFor } from "../rules/area-ticks.mjs";
import { wearsMetal } from "../rules/armor.mjs";
import { meldsGear } from "../rules/shapes.mjs";
import { ARMED_FLAG, actorOf, areaRecord, casterTokenOn, staleIn, worldClock } from "../canvas/sustained-areas.mjs";
import { kindsOfActor, relationTo } from "./area-strikes.mjs";
// Whether a creature the pass writes to is still in the world (the full-suite fix of D-757).
import { actorInWorld, sceneInWorld } from "../canvas/in-world.mjs";
// A floor under Health an aura lays, in 07's Aegis floor's own flag (the Legacy
// branches' door 12: 04's Big Bad Voodoo).
import { FLOOR_FLAG } from "../rules/blow-doors.mjs";
import { AURA_ENDS_FLAG, auraTickFlag, healthFloorFlag, carriesHealTick } from "../rules/auras.mjs";
// The Immune an area strips while a creature remains in it (02's Ash Sign; wave 2a-B, D-2072): the strip's own flag.
import { REMAINS_FLAG } from "../rules/laid-immune.mjs";

/** Whether this creature carries a heal over time laid by `uuid` (04's Heart of the Grove, D-1892). */
function carriesHealTickBy(actor, uuid) {
  return carriesHealTick([...(actor?.effects ?? [])].map(e => ({ active: e.active, disabled: e.disabled, flags: e.flags })), uuid);
}
// Hand of Ragnaros's turn-start damage rides the laid tick's own flag (D-911), and
// Rivendare's Dread reads *living* as Chain Lightning does.
import { TICK_FLAG } from "./ticks.mjs";
import { chainLightningLiving } from "../rules/chain-lightning.mjs";
// A Legendary's aura reads ITS run's words, not every run the item prints (D-910).
import { runProse } from "../rules/signatures.mjs";
// An unidentified thing's aura still reaches its allies and names no more than its kind (D-1435).
import { isUnidentified } from "../rules/identify.mjs";
// 07 §12's Temporal Sanctuary and Bastion of Hours (O-265, the 2a fix stage): the sources a laid
// effect holds up, the `immuneTo` flag Temporal Sanctuary lays and the Taunt Bane Bastion lays.
import { sandAuraSources } from "./sand-auras.mjs";
import { SAND_AURA_FLAG } from "../rules/sand-auras.mjs";
// 07's Resistance Aura (D-2232): the aura a held Sustain gives, read off the caster's `sustaining` entry.
import { spellAuraSources } from "../rules/sustained-auras.mjs";
import { IMMUNE_FLAG } from "../rules/legacy-uses.mjs";
import { LAID_BANE_FLAG } from "../rules/banes.mjs";
// The Death Knight's two laid presences (02 §7's Unholy Presence and March of the Damned; doors
// 10 and 12), the Difficult-ground flag March lays on its allies, and the undead reading.
import { presenceAuraSources } from "../rules/death-knight.mjs";
import { IGNORES_GROUND_FLAG } from "../rules/area-ground.mjs";
// What a shaman's totem lays on the friendly creatures round it (02 §7's Totems table; the
// lead's play-test: Stoneskin's Armor Point reached nobody).
import { totemAuraFor, totemAuraGroup, totemRowOf } from "../rules/totems.mjs";
// Mana Tide reaches only a creature holding a Mana pool (O-784): the one reading of which pool is Mana.
import { manaPool } from "../rules/pools.mjs";
// 07 §14's N'Zoth's Maw (*no creature can see, target or affect it*; VC-C3): no aura reaches a creature under the ground.
import { unreachable } from "./maw-shield.mjs";
import { VC_STATE } from "../rules/voidcaller-spell-states.mjs";

/** The pass in flight, and whether anything asked for another while it ran. */
let RUNNING = null;
let PENDING = false;

/**
 * How many follow-up passes have run in a row. An aura that reads its holder's
 * own Armor Points (Avenging Bulwark) changes when another aura's floor lands
 * on that holder (Tree of Life), and the pass that wrote the floor worked the
 * Bulwark out from the Armor Points before it. One more pass settles it;
 * `rules/auras.mjs#followUp` is the law, and its ceiling is what stops a fault
 * ever making it two thousand.
 */
let FOLLOWING = 0;

/** An item's or a talent's words, plain, for the effect's own description. */
function plain(html) {
  return String(html ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * EVERY AURA ONE CREATURE HOLDS, before any gate is judged (D-696, D-755),
 * each keyed by the holder AND the source, so a second pass finds the same
 * effect and leaves it alone.
 *
 * - **What is worn** keeps D-696's key and its own `group` - two Bulwarks of
 *   Tyr's Hand are two things worn and they stack. *Every other member of YOUR
 *   party* needs a party, so a creature that looted the plate off a corpse
 *   shields nobody.
 * - **A class feature's** is the stamp the sync wrote, Wide Aura's feet in it.
 * - **A talent's** is its row at the rank taken (`talentAurasFor`).
 *
 * The group of the last two is the SOURCE, with no holder in it, which is what
 * makes two Paladins give one Boon (`strongestPerGroup`).
 *
 * @param {Actor} actor
 * @returns {Array<{key: string, group: string, name: string, origin: string,
 *   img: string, text: string, aura: object}>}
 */
export function auraSourcesOf(actor) {
  if (!actor) return [];
  const out = [];
  for (const effect of actor.effects ?? []) {
    const source = healingAreaWardSource(effect, actor.uuid);
    if (source) out.push(source);
  }
  const paranoia = paranoiaSource({ uuid: actor.uuid, type: actor.type, health: actor.system?.health?.value,
    abilities: actor.system?.creatureAbilities, img: actor.img || AURA_FALLBACK_ICON });
  if (paranoia) out.push(paranoia);
  // 14's two shields that reach an ally (O-793): the Scarlet Defender's standing +1 Defense, and
  // Olaf's Shield Wall while the wall his Boss Action laid stands.
  out.push(...shieldAurasOf(actor));
  for (const row of actor.system?.signatureEffects?.auras ?? []) {
    if (row.targets === "party" && actor.isParty !== true) continue;
    const item = actor.items?.get?.(row.key) ?? null;
    const key = `${actor.uuid}:${row.key}`;
    // The run's own words decide *other than you*; an UNIDENTIFIED thing lays none of them on
    // anybody's effect (08 §4; D-1435), and its row's name is already *an unidentified item*.
    const words = plain(runProse(item?.system?.signature ?? "", row.label ?? ""));
    const text = isUnidentified(item) ? "" : words;
    out.push({
      key, group: key, name: row.name, origin: actor.uuid,
      img: item?.img || AURA_FALLBACK_ICON, text,
      // *Every OTHER member of your party* (08 §20's Bulwark of Tyr's Hand):
      // the one aura the book writes that leaves its bearer out, read off the
      // Signature's own words (the lead, 2026-09-26).
      // Atiesh's spell Damage Rating and the Hammer of the Lightbringer's Shadow
      // Ward floor ride the same row (D-910): the payloads a class feature's
      // aura already lays, read by the same `auraPayloadOf`.
      // **AND THE LEGENDARY READERS' FIVE** (D-911): Warchief's Hammer's Boon,
      // Rivendare's Dread's Bane, The Black Hand Raised's attack Damage Rating,
      // Hand of Ragnaros's turn-start damage, and who among those in reach.
      aura: {
        feet: row.feet, targets: row.targets, centre: "self", damageReduction: row.damageReduction,
        spellDamage: row.spellDamage ?? null, floor: row.floor ?? null, excludeOwner: excludesHolder(words),
        boon: row.boon ?? null, bane: row.bane ?? null, attackDamage: row.attackDamage ?? null,
        tick: row.tick ?? null, who: row.who ?? null,
        // The Darkmaster's Rod's *ends Frightened at the start of its turn* (D-2158).
        ends: row.ends ?? []
      }
    });
  }
  for (const item of actor.items ?? []) {
    if (item.type !== "feature" || !item.system?.aura?.feet) continue;
    const id = item.system.identifier || item.name;
    out.push({
      key: `${actor.uuid}:feature:${id}`, group: `feature:${id}`, name: item.name, origin: actor.uuid,
      img: AURA_ICONS[id] ?? (item.img || AURA_FALLBACK_ICON), text: plain(item.system.description),
      aura: item.system.aura
    });
  }
  for (const { talent, identifier, name, aura } of talentAurasFor(actor.takenTalents?.() ?? [], undefined, { tier: actor.system?.tier ?? 1 })) {
    const item = actor.items?.get?.(talent.id) ?? null;
    out.push({
      key: `${actor.uuid}:talent:${identifier}`, group: `talent:${identifier}`, name, origin: actor.uuid,
      img: item?.img || AURA_FALLBACK_ICON, text: plain(talent.effect), aura
    });
  }
  // **A SUSTAINED SAND SPELL'S AURA** (07 §12: Temporal Sanctuary, Bastion of Hours; O-265): the
  // caster's own laid effect, stamped by the card's Apply, held up while it stands.
  for (const source of sandAuraSources(actor)) out.push(source);
  // **A SUSTAINED SPELL'S AURA** (07's Resistance Aura, D-2232; the lead, 2026-12-06: *"Aura should apply as
  // allies come in and out of the radius."*): one source for each held cast, keyed by the cast, for as long
  // as the caster's `sustaining` entry stands. Every door that ends the Sustain removes the entry, and the
  // next pass lifts the Ward; the aura has no lift of its own.
  for (const source of spellAuraSourcesOf(actor)) out.push(source);
  // **THE DEATH KNIGHT'S PRESENCES** (02 §7's Unholy Presence and March of the Damned; doors 10
  // and 12): the knight's own laid effect, held up while it stands, one source a radius.
  for (const source of presenceAuraSources(plainEffects(actor), { uuid: actor.uuid, name: actor.name })) {
    out.push({ ...source, img: (actor.effects ?? []).find?.(e => e.flags?.["azeroth-rpg"]?.deathKnightPresence)?.img || AURA_FALLBACK_ICON });
  }
  // **THE SHAMAN'S TOTEMS** (02 §7: Stoneskin, Windfury, Tremor, Mana Tide): one source for each kind of
  // totem bound to them, measured from every standing token of it.
  for (const source of totemAuraSources(actor)) out.push(source);
  // **THE RANGER'S ASPECT OF THE PACK AND OF THE WILD** (02's Aspects table; the Ranger rework).
  for (const source of aspectAuraSourcesOf(actor)) out.push(source);
  return out;
}

/**
 * **WHAT A SHAMAN'S BOUND TOTEMS LAY** (02 §7's Totems table): for each totem bound to this
 * creature whose own row `rules/totems.mjs#totemAuraFor` reads, one source keyed by the holder
 * and the totem's kind - two Stoneskin totems are one aura measured from the nearer, and two
 * shamans' Stoneskins give a creature one row (`strongestPerGroup`). The holder is the SHAMAN,
 * so who is friendly is theirs (`countsAsAlly`), and the centre is the totem's token
 * (`centresOf`'s `boundTotem`), which stands nowhere once destroyed, released or deleted.
 * Only a character holds a totem (`documents/bound.mjs#bind`), which keeps the world sweep
 * `boundOf` makes off every other creature.
 *
 * @param {Actor} actor
 * @returns {Array<object>}
 */
function totemAuraSources(actor) {
  if (!actor || actor.type !== "character") return [];
  const totems = boundOf(worldActorOf(actor), "totem")
    .sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? "")) || String(a.id).localeCompare(String(b.id)));
  const out = new Map();
  for (const totem of totems) {
    const row = totemRowOf(totem.system?.creatureAbilities ?? []);
    // 04's Mana Tide Totem talent raises the Mana Tide's tick and reach (O-784); every other totem reads its row alone,
    // and Windfury's *half your tier, rounded up* the shaman's own tier (the class adjustment pass, ruling 6).
    const descriptor = row ? totemAuraFor(row, { talents: actor.takenTalents?.() ?? [], tier: actor.system?.tier ?? 1 }) : null;
    if (!descriptor) continue;
    const group = totemAuraGroup(row.name);
    const key = `${actor.uuid}:${group}`;
    if (out.has(key)) continue;
    out.set(key, { key, group, name: totem.name, origin: actor.uuid, img: totem.img || AURA_FALLBACK_ICON, text: plain(row.description), aura: descriptor });
  }
  return [...out.values()];
}

/** An actor's effects as the pure readers take them. */
function plainEffects(actor) {
  return [...(actor?.effects ?? [])].map(e => ({ id: e.id, active: e.active, disabled: e.disabled, flags: e.flags, description: e.description ?? "" }));
}

/** Whether this creature holds an aura at all, before any gate is judged. */
/** 14's shield auras a creature holds now (`rules/blocks.mjs#shieldAuraSources`), its own words the text. */
function shieldAurasOf(actor) {
  if (actor?.type !== "npc") return [];
  const walls = [...(actor.effects ?? [])].filter(e => e.active !== false && e.flags?.["azeroth-rpg"]?.[SHIELD_WALL_FLAG])
    .map(e => e.flags["azeroth-rpg"][SHIELD_WALL_FLAG]);
  const abilities = actor.system?.creatureAbilities ?? [];
  return shieldAuraSources({ uuid: actor.uuid, type: actor.type, health: actor.system?.health?.value, abilities, walls,
    img: actor.img || AURA_FALLBACK_ICON }).map(source => {
    const row = abilities.find(a => a?.name === source.name) ?? (actor.system?.bossActions ?? []).find(a => a?.name === source.name) ?? null;
    return { ...source, text: plain(row?.description ?? "") };
  });
}

/** The held Sustains' auras (`rules/sustained-auras.mjs`), each in the spell's own icon where the caster holds the item. */
function spellAuraSourcesOf(actor) {
  return spellAuraSources(actor?.getFlag?.("azeroth-rpg", "sustaining") ?? [], { uuid: actor?.uuid },
    entry => actor?.items?.get?.(entry.spellId)?.img || AURA_FALLBACK_ICON);
}

function holdsAura(actor) {
  if (!actor) return false;
  if (spellAuraSourcesOf(actor).length) return true;
  if (shieldAurasOf(actor).length) return true;
  if ([...(actor.effects ?? [])].some(e => healingAreaWardSource(e, actor.uuid))) return true;
  if ((actor.system?.signatureEffects?.auras ?? []).length) return true;
  if (sandAuraSources(actor).length) return true;
  if (presenceAuraSources(plainEffects(actor), { uuid: actor.uuid }).length) return true;
  if (totemAuraSources(actor).length) return true;
  if (aspectAuraSourcesOf(actor).length) return true;
  for (const item of actor.items ?? []) {
    if (item.type === "feature" && item.system?.aura?.feet) return true;
    if (item.type === "talent" && (item.system?.taken ?? 0) > 0 && talentAuraOf(item.system)) return true;
  }
  return false;
}

/** The identifier of the spell a laid effect is, or null (D-657, D-724). */
function spellOf(effect) {
  const flags = effect?.flags?.["azeroth-rpg"] ?? {};
  if (!flags.spell) return null;
  return flags.identifier || (flags.spellName ? String(flags.spellName).slugify() : null);
}

/**
 * What a holder's gates and numbers read, as plain facts for `ownerAuras`:
 *
 * - `shield`, an equipped shield (Avenging Bulwark's *while you carry a
 *   shield*), read exactly as `syncTalentEffects` reads Shield of Faith's;
 * - `spells`, the identifiers of the spells whose laid effect the holder is
 *   carrying and has not switched off (Tree of Life's *while the druid is a
 *   tree*);
 * - `bodyAP`, the holder's CURRENT Body Armor Points, prepared and after every
 *   effect, because the Bulwark gives *your Armor Points*;
 * - `sustains`, the identifiers of the Sustains the holder holds (04's Big Bad Voodoo:
 *   *While you Sustain it*; the Legacy branches' door 12), off the `sustaining` flag
 *   every door that ends a Sustain clears.
 */
function holderFacts(actor) {
  const spells = new Set();
  for (const effect of actor?.effects ?? []) {
    if (effect.active === false) continue;
    const id = spellOf(effect);
    if (id) spells.add(id);
  }
  // A shield melded into a shape is in nobody's hand (D-769, the review): the
  // same rule Shield of Faith's gate and the Block keep.
  const shape = actor?.type === "character" ? (actor.shape ?? null) : null;
  return {
    shield: !(shape && meldsGear(shape.kind))
      && (actor?.items ?? []).some(i => i.type === "armor" && i.system?.shield === true && i.system?.equipped === true),
    spells: [...spells].sort(),
    // A Shapeshift form worn (04's Heart of the Grove's `notForm` gate; D-1892): the Avatar
    // is not one (D-251, D-769).
    form: shape?.kind === "shapeshift",
    bodyAP: Math.max(0, Math.trunc(Number(actor?.system?.ap?.body ?? 0)) || 0),
    sustains: [...new Set((actor?.getFlag?.("azeroth-rpg", "sustaining") ?? []).map(e => e?.identifier).filter(id => typeof id === "string" && id))].sort()
  };
}

/**
 * The aura effects standing on one actor, as `diffAuras` reads them: what each
 * gives, and the words `auraSignature` compares beside it - whose it says it
 * is, how far it says it reaches, and which scene laid it (D-755's review).
 */
function heldAuras(actor) {
  const out = [];
  for (const effect of actor?.effects ?? []) {
    const raw = effect.flags?.["azeroth-rpg"]?.[AURA_FLAG] ?? null;
    if (!raw) continue;
    out.push({
      id: effect.id,
      key: String(raw.key ?? ""),
      group: raw.group ?? null,
      v: raw.v ?? null,
      owner: String(raw.owner ?? ""),
      feet: raw.feet ?? null,
      scene: raw.scene ?? null,
      // The round a counted aura's choice was made in (O-784; `heldMostReached`).
      round: raw.round ?? null,
      disabled: effect.disabled === true,
      ...payloadFromFlag(raw),
      changes: (effect.system?.changes ?? []).map(c => ({ key: c.key, type: c.type, value: c.value, phase: c.phase }))
    });
  }
  return out;
}

/**
 * Whether a pass over this scene may lift a laid aura from a creature with NO
 * token on it: only what this scene laid, or what names no scene or a scene
 * the world no longer has (`rules/auras.mjs#auraLaidHere`, O-142).
 */
function laidHere(stamp, scene) {
  return auraLaidHere(stamp, scene?.id ?? null, id => Boolean(game.scenes?.has?.(id)));
}

/** A Boon's Test, in words: *Spirit Resilience Tests*, *Attack Tests*. */
function boonTest(boon) {
  if (boon.kind === "skill" && boon.condition) return game.i18n.localize(boon.condition);
  // *A Boon on Resilience Tests* (04's Burial Ground; door 25): every Resilience.
  if (boon.kind === "resilience" && boon.resilience === "all") return game.i18n.localize("AZEROTH.Aura.BoonResilienceAll");
  if (boon.kind === "resilience") {
    return game.i18n.format("AZEROTH.Aura.BoonResilience", { resilience: game.i18n.localize(AZEROTH.resiliences[boon.resilience] ?? boon.resilience) });
  }
  return game.i18n.format("AZEROTH.Aura.BoonKind", { kind: game.i18n.localize(AZEROTH.testKinds[boon.kind] ?? boon.kind) });
}

/**
 * The effect's own words: the book's sentence, then what it comes to here -
 * the reach Wide Aura set, the Armor Points the Paladin has now.
 */
function auraDescription(row, shown = {}) {
  const lines = [];
  if (shown.text) lines.push(foundry.utils.escapeHTML(shown.text));
  const owner = shown.ownerName ?? "";
  // An aura on its holder alone says its own condition instead (D-772).
  if (shown.feet && !shown.holderOnly) {
    const totem = auraCentreOf(shown.centre);
    lines.push(totem.kind === "boundTotem"
      ? game.i18n.format("AZEROTH.Aura.ReachTotem", { feet: shown.feet, owner, totem: totem.name ?? "" })
      : game.i18n.format(shown.centre === "boundDemon" ? "AZEROTH.Aura.ReachDemon" : "AZEROTH.Aura.Reach", { feet: shown.feet, owner }));
  }
  // An area's rider (D-757): it stands while the creature is inside.
  if (shown.centre === "region") lines.push(game.i18n.format("AZEROTH.Aura.Inside", { area: shown.area ?? "" }));
  const p = auraPayloadOf(row);
  if (p.boon?.against?.length) {
    const conditions = game.i18n.getListFormatter().format(p.boon.against.map(c => game.i18n.localize(AZEROTH.conditions[c] ?? c)));
    lines.push(game.i18n.format("AZEROTH.Aura.BoonAgainst", { n: p.boon.boons, conditions }));
  } else if (p.boon) lines.push(game.i18n.format("AZEROTH.Aura.Boon", { n: p.boon.boons, test: boonTest(p.boon) }));
  if (p.bane) {
    const test = p.bane.kind === "all" ? game.i18n.localize("AZEROTH.Aura.BaneAll") : boonTest(p.bane);
    lines.push(game.i18n.format(p.bane.judged ? "AZEROTH.Aura.BaneJudged" : "AZEROTH.Aura.Bane", { n: p.bane.banes, test }));
  }
  if (p.ward) {
    const schools = game.i18n.getListFormatter().format(p.ward.schools.map(s => game.i18n.localize(AZEROTH.schools[s] ?? s)));
    lines.push(game.i18n.format("AZEROTH.Aura.WardAdd", { ward: p.ward.amount, schools }));
  }
  if (p.speed) lines.push(game.i18n.format("AZEROTH.Aura.Speed", { feet: p.speed }));
  if (p.healing === "half") lines.push(game.i18n.localize("AZEROTH.Aura.HealingHalved"));
  if (p.standFree) lines.push(game.i18n.localize("AZEROTH.Aura.StandFree"));
  // 02's Ash Sign (D-2072): the Immune types the ring takes off while the creature stands in it.
  if (p.loseImmune) lines.push(game.i18n.format("AZEROTH.Aura.LosesImmune", { types: game.i18n.getListFormatter().format(p.loseImmune.map(t => game.i18n.localize(AZEROTH.damageTypes[t] ?? t))) }));
  if (p.schoolArmor) {
    const schools = game.i18n.getListFormatter().format(p.schoolArmor.schools.map(s => game.i18n.localize(AZEROTH.schools[s] ?? s)));
    lines.push(game.i18n.format("AZEROTH.Aura.SchoolArmor", { ap: p.schoolArmor.amount, schools, owner }));
  }
  if (p.floor?.ap) lines.push(game.i18n.format("AZEROTH.Aura.FloorAP", { ap: p.floor.ap }));
  if (p.floor?.ward) lines.push(game.i18n.format("AZEROTH.Aura.FloorWard", { ward: p.floor.ward }));
  if (p.spellDamage) lines.push(game.i18n.format("AZEROTH.Aura.SpellDamage", { n: p.spellDamage }));
  // Sacred Duty's says its own condition (D-772); a totem's Stoneskin adds at every location.
  if (p.armor) lines.push(game.i18n.format(shown.holderOnly ? "AZEROTH.Aura.Armor" : "AZEROTH.Aura.ArmorAdd", { ap: p.armor, feet: shown.feet ?? 0 }));
  // 02 §7's Windfury totem.
  if (p.attackTest) lines.push(game.i18n.format("AZEROTH.Aura.AttackTest", { n: p.attackTest }));
  if (p.defense) lines.push(game.i18n.format("AZEROTH.Aura.Defense", { n: p.defense }));
  if (p.deter) lines.push(game.i18n.format("AZEROTH.Aura.Deter", { n: p.deter }));
  // A totem's *Up to 5 targets*: which five, in words (MY READING, `mostReached`), held a round (O-784).
  if (shown.most) lines.push(game.i18n.format("AZEROTH.Aura.Nearest", { n: shown.most }));
  if (p.damageReduction) lines.push(game.i18n.format("AZEROTH.Signature.Aura.Text", { n: p.damageReduction }));
  // A floor under Health (04's Big Bad Voodoo; door 12).
  if (p.healthFloor) lines.push(game.i18n.format("AZEROTH.Aura.HealthFloor", { n: p.healthFloor, owner }));
  // 07 §12's Temporal Sanctuary and Bastion of Hours (O-265).
  if (p.immune) lines.push(game.i18n.localize("AZEROTH.Aura.Immune"));
  if (p.hold) lines.push(game.i18n.localize("AZEROTH.Aura.Hold"));
  if (p.taunt) lines.push(game.i18n.format("AZEROTH.Aura.Taunt", { n: p.taunt.banes, owner }));
  // The Legendary readers (D-911).
  if (p.attackDamage) lines.push(game.i18n.format("AZEROTH.Aura.AttackDamage", { n: p.attackDamage }));
  if (p.tick?.damage) lines.push(game.i18n.format("AZEROTH.Aura.Tick", { n: p.tick.damage, type: game.i18n.localize(AZEROTH.damageTypes[p.tick.type] ?? p.tick.type), owner }));
  // The Death Knight's presences (doors 10 and 12).
  if (p.tick?.heal) lines.push(game.i18n.format("AZEROTH.Aura.TickHeal", { n: p.tick.heal, owner }));
  // 02 §7's Mana Tide (O-784).
  if (p.tick?.mana) lines.push(game.i18n.format("AZEROTH.Aura.TickMana", { n: p.tick.mana, owner }));
  if (p.ignoresGround) lines.push(game.i18n.localize("AZEROTH.Aura.IgnoresGround"));
  if (p.unmovable) lines.push(game.i18n.localize("AZEROTH.Aura.Unmovable"));
  if (p.meleeTyped) lines.push(game.i18n.format("AZEROTH.Aura.MeleeTyped", { n: p.meleeTyped.amount, type: game.i18n.localize(AZEROTH.damageTypes[p.meleeTyped.type] ?? p.meleeTyped.type) }));
  return lines.map(line => `<p>${line}</p>`).join("");
}

/**
 * **WHETHER A CREATURE IS THIS HOLDER'S OWN RAISED DEAD** (The Darkmaster's Rod: *Each of your
 * raised dead*; D-2158): its bond is the `raised` kind and names the holder.
 *
 * @param {Actor} actor
 * @param {string} holderUuid
 */
function raisedBy(actor, holderUuid) {
  const bond = bondOf(actor);
  return bond?.kind === "raised" && bond.ownerUuid === holderUuid;
}

/** Whether a creature is this holder's own companion (02's Companion; the Ranger rework). */
function companionOf(actor, holderUuid) {
  const bond = bondOf(actor);
  return bond?.kind === "companion" && bond.ownerUuid === holderUuid;
}

/**
 * The create data for one laid aura: named for the source and its holder -
 * *Aura of Resolve (Uther)* - wearing the source's own picture, and carrying
 * the changes THIS candidate takes and the flag every reader and the diff read.
 */
function auraData(row, shown = {}) {
  const owner = row.owner ?? shown.ownerName ?? "";
  // **A FLOOR UNDER HEALTH IS 07's AEGIS FLOOR'S OWN FLAG** (04's Big Bad Voodoo: *no
  // ally within 20 feet of you other than yourself may be reduced below 1 Health by any
  // source*; the Legacy branches' door 12): written beside the aura's, so the ONE hold
  // at 1 (`effects/blow-doors.mjs#aegisFloor`) holds the ally with no second door, at
  // the damage door and where Health is lost alike. It never refuses a Critical Injury
  // (`noCritical` false: *It does not stop a Critical Injury or anything a Critical
  // Injury does*), and a Critical Injury's own drop to 0 is written straight and never
  // meets it.
  const floor = healthFloorFlag(row, { by: row.origin ?? null, name: row.name ?? "" });
  // **HAND OF RAGNAROS** (D-911): the laid tick's own flag beside the aura's, so
  // `effects/ticks.mjs#landTicks` lands the Fire at this creature's turn start
  // with Ward, and the aura's diff lifts it the moment the creature steps away.
  const tick = auraTickFlag(row, { by: row.origin ?? null, name: row.name ?? "" });
  // **THE TWO SAND AURAS' FLAGS, BESIDE THE AURA'S** (07 §12; O-265): Temporal Sanctuary's
  // conditions refused, read by `toggleStatusEffect` exactly as Pristine Timeline's are, and
  // Bastion of Hours' Taunt Bane in `effects/banes.mjs`' own shape - lasting, never spent, sparing
  // the holder - so the roll dialog's reader takes it with no door of its own.
  const p = auraPayloadOf(row);
  const sandFlags = {
    ...(p.immune ? { [IMMUNE_FLAG]: { conditions: [...p.immune.conditions] } } : {}),
    ...(p.taunt ? { [LAID_BANE_FLAG]: { kind: "attack", banes: p.taunt.banes, source: row.name ?? "", except: { ...p.taunt.except }, lasting: true } } : {}),
    // March of the Damned's *ignore Difficult ground* (door 12): the flag a laid effect already
    // carries for it (`canvas/behaviors.mjs#movementFactsOf`), lifted with the aura.
    ...(p.ignoresGround ? { [IGNORES_GROUND_FLAG]: true } : {}),
    // 02's Ash Sign (*A creature in the ring loses **Immune (Physical)***; D-2072): `laid-immune.mjs`' own flag, which
    // both actor models read through `withoutLaidImmune`, beside the aura's and lifted with it.
    ...(p.loseImmune ? { [REMAINS_FLAG]: { loseImmune: [...p.loseImmune], source: row.name ?? "" } } : {}),
    // The Darkmaster's Rod's *ends Frightened at the start of its turn* (D-2158): the conditions
    // `AzerothCombat#_onStartTurn` ends on this creature, lifted with the aura.
    ...(p.ends ? { [AURA_ENDS_FLAG]: [...p.ends] } : {}),
    // 14's Olaf (O-793): Deterrence's own flag, read by the roll dialog on an attack at this
    // creature, lifted with the aura.
    ...(p.deter ? { [DETERRED_FLAG]: { banes: p.deter, source: row.name ?? "" } } : {})
  };
  return {
    name: game.i18n.format("AZEROTH.Aura.EffectName", { source: row.name, owner }),
    img: shown.img || AURA_FALLBACK_ICON,
    origin: row.origin ?? null,
    description: auraDescription(row, shown),
    // **WITHOUT THIS CORE NEVER DRAWS IT.** `Token#_drawEffects` (14.367) draws
    // an effect at ALWAYS, or at CONDITIONAL only while it is temporary, and an
    // aura has no duration - it lasts while the ally stands in it.
    showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS,
    // Real changes where the payload is a NUMBER (CLAUDE.md §6), every one
    // `final`; a Boon is dice and rides on the flag alone.
    system: { changes: row.changes ?? [] },
    flags: { "azeroth-rpg": { [AURA_FLAG]: {
      key: row.key, group: row.group ?? row.key, source: row.name, owner,
      payload: auraPayloadOf(row), v: row.v ?? null,
      // What `auraSignature` compares beside the payload (D-755's review): the
      // reach the text states, and the scene whose pass laid it, which is the
      // one pass that may lift it from a creature that has since left.
      feet: row.feet ?? null, scene: row.scene ?? null,
      // A counted aura's round stamp (02 §7's totems; O-784): who holds it this round.
      ...(row.round ? { round: row.round } : {})
    }, ...(floor ? { [FLOOR_FLAG]: floor } : {}), ...(tick ? { [TICK_FLAG]: tick } : {}), ...sandFlags } }
  };
}

/**
 * Every actor an aura on this scene could reach or is already standing on, and
 * which of them have a token here.
 *
 * The scene's tokens are the candidates. **An actor who has left still has to
 * be visited**, or the effect it is carrying would sit on it forever - so the
 * world's own actors are swept for one, which is a handful at most.
 *
 * **BUT ONLY FOR WHAT THIS SCENE LAID ON IT** (D-755's review, O-142). The
 * sweep used to take every world actor wearing an aura, and a creature with no
 * token here is reached by nothing here, so the GM viewing a prep map lifted
 * every aura off a party standing on another scene - and laid them all again
 * on the way back. A creature with no token here is visited only for an effect
 * `laidHere` says this pass owns.
 *
 * @returns {{candidates: Actor[], placed: Set<string>}}  `placed` holds the
 *   uuid of every candidate with a token on the scene
 */
function candidateActors(scene) {
  const byUuid = new Map();
  const placed = new Set();
  for (const token of scene?.tokens ?? []) {
    const actor = token.actor;
    if (!actor) continue;
    placed.add(actor.uuid);
    if (!byUuid.has(actor.uuid)) byUuid.set(actor.uuid, actor);
  }
  for (const actor of game.actors ?? []) {
    if (byUuid.has(actor.uuid)) continue;
    if (heldAuras(actor).some(row => laidHere(row.scene, scene))) byUuid.set(actor.uuid, actor);
  }
  return { candidates: [...byUuid.values()], placed };
}

/**
 * Everybody whose auras this pass reads: every candidate, and the OWNER of
 * anything bound on the scene - Demonic Pact is measured from the demon, and
 * the warlock who holds it need not be standing here at all.
 */
function holdersOn(scene, candidates) {
  const byUuid = new Map(candidates.map(actor => [actor.uuid, actor]));
  for (const token of scene?.tokens ?? []) {
    const ownerUuid = token.actor ? (bondOf(token.actor)?.ownerUuid ?? null) : null;
    if (!ownerUuid || byUuid.has(ownerUuid)) continue;
    const owner = fromUuidSync(ownerUuid);
    if (owner?.documentName === "Actor") byUuid.set(ownerUuid, owner);
  }
  return [...byUuid.values()];
}

/** The first token this actor has on the scene, or null. */
function tokenOn(scene, actor) {
  if (!actor) return null;
  if (actor.isToken) return actor.token?.parent?.id === scene?.id ? actor.token?.object ?? null : null;
  return (actor.getActiveTokens?.() ?? []).find(t => t.document?.parent?.id === scene?.id) ?? null;
}

/**
 * Where one aura is measured FROM: the holder's own token, or every token of
 * every demon bound to them on this scene. None is an aura that reaches nobody.
 */
function centresOf(scene, holder, centre) {
  if (centre === "boundDemon") {
    const demons = new Set(boundOf(worldActorOf(holder), "demon").map(actor => actor.id));
    if (!demons.size) return [];
    return (scene?.tokens ?? []).filter(t => demons.has(t.actorId)).map(t => t.object).filter(Boolean);
  }
  // **A TOTEM THE HOLDER STANDS** (04's Loa Drum: *While your **Tremor** totem
  // stands, every enemy within 30 feet of it*; the Legacy branches' door 20): every
  // token of a totem bound to the holder whose name holds the centre's word. A
  // totem not planted on this scene is a centre that reaches nobody.
  const named = auraCentreOf(centre);
  if (named.kind === "boundTotem") {
    const word = String(named.name ?? "").toLowerCase();
    const totems = new Set(boundOf(worldActorOf(holder), "totem").filter(a => !word || String(a.name ?? "").toLowerCase().includes(word)).map(actor => actor.id));
    if (!totems.size) return [];
    // **A DESTROYED TOTEM CENTRES NOTHING** (the B2 review: Loa Drum's *While your Tremor
    // totem stands*): a totem token at 0 Health, or defeated in the tracker or by its
    // status, is no centre (`rules/auras.mjs#totemStands`).
    const defeated = CONFIG.specialStatusEffects?.DEFEATED ?? "dead";
    return (scene?.tokens ?? []).filter(t => totems.has(t.actorId) && totemStands({
      health: t.actor?.system?.health?.value ?? null,
      defeated: t.actor?.statuses?.has?.(defeated) === true || t.combatant?.isDefeated === true
    })).map(t => t.object).filter(Boolean);
  }
  const own = tokenOn(scene, holder);
  return own ? [own] : [];
}

/**
 * Whether a creature is DOWN for a counted aura's five (O-784): defeated by its status or in the
 * tracker, or a creature (never a character, whom 0 Health leaves dying rather than dead) at
 * 0 Health. A down creature takes no place and a held one loses its place at once.
 */
function downOf(actor, combatant) {
  const defeated = CONFIG.specialStatusEffects?.DEFEATED ?? "dead";
  if (actor?.statuses?.has?.(defeated) === true || combatant?.isDefeated === true) return true;
  const health = actor?.system?.health?.value;
  return actor?.type === "npc" && typeof health === "number" && health <= 0;
}

/**
 * Who carries one source's laid effect on this scene now, with the round it was chosen in
 * (`heldMostReached`'s `held`), read off the effects the pass is about to diff.
 */
function heldChoice(people, key, scene, heldOf) {
  const out = [];
  for (const { actor } of people) {
    const row = heldOf(actor).find(r => r.key === key && r.scene === scene?.id);
    if (row) out.push({ uuid: actor.uuid, round: row.round ?? null });
  }
  return out;
}

/** The locations a creature HAS: a null is no such location (06 §2), and a floor never makes one. */
function apLocationsOf(actor) {
  const ap = actor?.system?.ap ?? {};
  return Object.keys(AZEROTH.locations).filter(k => ap[k] !== null && ap[k] !== undefined);
}

/**
 * Feet between two placed tokens, or null where either is not placed: between
 * the nearest spaces they occupy and in three dimensions, as every distance is
 * (D-732). A token off the grid measures nothing, exactly as `enemyDistances`
 * has it. **Each token's footprint is laid out once a pass**: `footprints` is
 * the pass's own map, and a room of bearers and allies measures pairs, never
 * layouts.
 */
function feetBetween(from, to, footprints) {
  if (!from || !to || !canvas?.grid) return null;
  const scene = from.document?.parent ?? null;
  if (!scene || to.document?.parent?.id !== scene.id) return null;
  const layout = token => {
    if (!footprints.has(token.id)) footprints.set(token.id, footprintOf(token));
    return footprints.get(token.id);
  };
  return feetBetweenFootprints(layout(from), layout(to), scene.grid);
}

/** The nearest of an aura's centres to one token, or null where none measured. */
function nearestFeet(centres, to, footprints, { sameLevel = false } = {}) {
  let best = null;
  for (const from of centres) {
    if (sameLevel) {
      const origin = from?.document, target = to?.document;
      const level = origin?._source?.level;
      if (!origin?.parent || origin.parent !== target?.parent || typeof level !== "string"
        || level !== target?._source?.level || !origin.parent.levels?.get(level)) continue;
    }
    const feet = feetBetween(from, to, footprints);
    if (feet !== null && (best === null || feet < best)) best = feet;
  }
  return best;
}

/**
 * The placed areas on this scene that lay something on a creature WHILE it
 * remains (D-757), and that still stand - the sweep's own judgement
 * (`staleIn`), so a Region a moment from deletion lays nothing.
 */
function standingAreas(scene) {
  const out = [];
  const now = worldClock();
  for (const region of scene?.regions ?? []) {
    const f = region.flags?.["azeroth-rpg"] ?? {};
    if (!f.cast || !hasAreaTick(f.areaTick) || !(f.areaTick.remains ?? []).length) continue;
    const row = areaRecord(region);
    if (row && (row.transferPending === true || staleIn(scene, [row], now).length)) continue;
    out.push(region);
  }
  return out;
}

/** Whether a creature wears metal armor (07's Crucible), off what it has equipped. */
function metalOf(actor) {
  return wearsMetal((actor?.items ?? []).map(i => ({
    type: i.type, equipped: i.system?.equipped === true, shield: i.system?.shield === true, category: i.system?.category ?? null
  })));
}

/**
 * **WHAT THE AREAS ON THIS SCENE LAY ON WHO STANDS IN THEM** (D-757): the aura
 * door's third centre, the placed area itself. Insect Swarm's Bane, Hallowed
 * Ground's Ward and Boon, Hoarfrost's and Slagfall's Speed, Graveblight's halved
 * healing, Tidecall's free stand, Crucible's metal and Rimebind's every-Test
 * Bane. `rules/area-ticks.mjs#ridersFor` and `riderPayload` are the law; this
 * reads who is inside - the token's DOCUMENT through `testInsideRegion`
 * (14.367), never the interpolated position - who they are to the caster
 * (`relationTo`, the caster an ally in their own area), what they are, and
 * which riders their turns there have armed (`sustained-areas.mjs#armAreas`).
 *
 * **One row per spell and rider on a creature, whoever cast it** (`group`), as
 * two Paladins give one Boon (D-755): two Insect Swarms overlapping lay one
 * Bane. Keyed by the cast, so a recast replaces its own rows.
 *
 * @param {Scene} scene
 * @param {Array<{actor: Actor, token: Token|null}>} people  every creature with a token here
 * @returns {{wanted: Map<string, object[]>, shown: Map<string, object>}}
 */
function areaRows(scene, people) {
  const wanted = new Map();
  const shown = new Map();
  for (const region of standingAreas(scene)) {
    const f = region.flags["azeroth-rpg"];
    const caster = actorOf(f.caster);
    const casterToken = casterTokenOn(scene, f.source ?? null, caster);
    const spellName = f.spell?.name ?? region.name;
    const owner = caster?.name ?? "";
    const identifier = f.identifier || String(spellName ?? "").slugify();
    const armedAll = f[ARMED_FLAG] ?? {};
    for (const { actor, token } of people) {
      const doc = token?.document ?? null;
      if (!doc) continue;
      let inside = false;
      try {
        inside = doc.testInsideRegion(region);
      } catch {
        inside = false;
      }
      if (!inside) continue;
      const relation = caster ? relationTo({ caster, casterToken, actor, token: doc }) : "other";
      const candidate = { type: actor.type, apLocations: apLocationsOf(actor) };
      // The creature's own uuid, for a rider on the creatures the caster chose (07's Barrier, D-779).
      const riders = ridersFor(f.areaTick, { relation, kinds: kindsOfActor(actor), armed: armedAll[doc.id] ?? [], metal: metalOf(actor), uuid: actor.uuid });
      for (const { index, row, judged } of riders) {
        const base = riderPayload(row, { judged });
        // **04's PERMAFROST ON THE AREA'S OWN DROP** (*Your effects that reduce Speed
        // reduce it 5 feet further per rank*; D-778, O-165): Hoarfrost's *its Speed
        // drops by 10 feet until it leaves* drops the caster's feet further, off the
        // record the cast wrote on the area (`dice/chat.mjs#regionFlagsFromCard`).
        const further = Number(base?.speed) < 0 ? Math.max(0, Math.trunc(Number(f.slowing?.feet)) || 0) : 0;
        const payload = further > 0 ? { ...base, speed: base.speed - further } : base;
        if (!auraGives(payload, candidate)) continue;
        const key = `area:${f.cast}:${index}`;
        wanted.set(actor.uuid, [...(wanted.get(actor.uuid) ?? []), {
          key, group: `area:${identifier}:${index}`, name: spellName, origin: f.caster ?? null,
          ...auraPayloadOf(payload), changes: auraChanges(payload, candidate), v: AURA_VERSION,
          owner, feet: null, scene: scene.id
        }]);
        shown.set(key, { img: f.spell?.img || AURA_FALLBACK_ICON, text: "", ownerName: owner, centre: "region", area: spellName });
      }
    }
  }
  return { wanted, shown };
}

/**
 * Bring every aura on this scene into line with where the tokens are.
 *
 * Runs on the **active GM's client only**: it writes on other people's actors,
 * and two clients doing that at once would lay the effect twice.
 *
 * **ONE PASS AT A TIME, AND ONE MORE AFTERWARDS IF ANYTHING ASKED.** A dozen
 * hooks feed this and a single drop of an item raises three of them, so two
 * passes overlapped, each read the same effect as stale and each deleted it -
 * which Foundry answers with *ActiveEffect "..." does not exist!* on the
 * second. The latch below is what the live run found; a Vitest could not have,
 * because the law it wraps is perfectly correct in isolation.
 *
 * @param {Scene|null} scene
 * @returns {Promise<number>} how many actors were written to
 */
export function syncAuras(scene) {
  if (RUNNING) {
    PENDING = true;
    return RUNNING;
  }
  RUNNING = syncAurasNow(scene)
    // A hook handler's rejection is an UNHANDLED one, and the e2e smoke test
    // fails on any page error - so a pass that throws says so and gives back a
    // count rather than taking the run down with it.
    .catch(err => {
      console.warn("azeroth-rpg | the aura pass did not finish", err);
      return { touched: 0, again: false };
    })
    .then(({ touched, again }) => {
      // A holder whose aura reads its own Armor Points had them moved by this
      // pass's own writes: one more, and never more than two in a row - and a
      // pass that asks AT the ceiling starts the count again, or every later
      // convergence in the session would be refused (D-755's review).
      const next = followUp(FOLLOWING, again);
      FOLLOWING = next.count;
      if (next.again) PENDING = true;
      return touched;
    })
    .finally(() => {
      RUNNING = null;
      if (PENDING) {
        PENDING = false;
        syncAuras(canvas?.scene ?? null);
      }
    });
  return RUNNING;
}

/** Whether a pass is running, or one has been asked for behind it. */
export function aurasBusy() {
  return RUNNING !== null || PENDING;
}

/**
 * **UNTIL NO PASS IS RUNNING OR OWED** (the full-suite fix of D-757): a pass
 * that finishes with another asked for starts it before it resolves, so this
 * waits until the latch is empty. A batch deleting its scene waits here first
 * (`testing/fixtures.mjs#drainAreaWork`).
 */
export async function aurasIdle() {
  while (RUNNING) await Promise.resolve(RUNNING).catch(() => 0);
}

/** One pass. `syncAuras` above is the latch; this is the work. */
async function syncAurasNow(scene) {
  const nothing = { touched: 0, again: false };
  if (!scene || !canvas?.ready || canvas.scene?.id !== scene.id || !sceneInWorld(scene)) return nothing;
  if (!game.users?.activeGM?.isSelf) return nothing;

  const { candidates, placed } = candidateActors(scene);
  if (!candidates.length) return nothing;
  const holders = holdersOn(scene, candidates);

  // What each candidate should be carrying, from every holder at once. Every
  // token's footprint is laid out once for the whole pass (D-732's review).
  const wanted = new Map();
  const shown = new Map();
  const armourRead = new Map();
  const footprints = new Map();
  // What each creature carries now, read once a pass: a counted aura's held choice (O-784).
  const heldCache = new Map();
  const heldOf = actor => {
    if (!heldCache.has(actor.uuid)) heldCache.set(actor.uuid, heldAuras(actor));
    return heldCache.get(actor.uuid);
  };
  for (const holder of holders) {
    const offered = auraSourcesOf(holder);
    if (!offered.length) continue;
    const facts = holderFacts(holder);
    const standing = ownerAuras(offered, facts);
    if (!standing.length) continue;
    if (standing.some(source => source.readsOwnArmor)) armourRead.set(holder.uuid, facts.bodyAP);
    const byKey = new Map(offered.map(source => [source.key, source]));
    // WHO IS AN ALLY is the holder's question, in the holder's own fight.
    const fight = holder.activeFight?.() ?? null;
    const own = tokenOn(scene, holder);
    const holderStanding = allyStandingOf({ token: own, actor: holder, combatant: combatantIn(fight, holder, own), fight });
    // **07 §14's N'ZOTH'S MAW** (VC-C3): another's aura reaches nobody under the ground, so what it laid there comes
    // off at this pass; a holder's own aura on itself is its own.
    const people = candidates.filter(actor => actor.uuid === holder.uuid || !unreachable(actor)).map(actor => {
      const token = tokenOn(scene, actor);
      const combatant = combatantIn(fight, actor, token);
      return { actor, token, standing: allyStandingOf({ token, actor, combatant, fight }), down: downOf(actor, combatant) };
    });
    // **THE ROUND A COUNTED AURA'S FIVE ARE HELD FOR** (O-784): the holder's fight's round, or
    // a round of the world's clock out of one.
    const roundStamp = auraRoundStamp({
      fight: fight ? { id: fight.id, round: fight.round, started: fight.started === true } : null,
      time: game.time?.worldTime ?? 0, roundSeconds: ROUND_SECONDS
    });
    for (const source of standing) {
      const centres = centresOf(scene, holder, source.centre);
      if (!centres.length) continue;
      const measured = people.map(({ actor, token, standing: theirs, down }) => ({
        uuid: actor.uuid,
        // Down for a totem's five (O-784): `mostReached` and `heldMostReached` read it; no
        // other aura does.
        down,
        self: actor.uuid === holder.uuid,
        party: actor.isParty === true,
        ally: countsAsAlly(holderStanding, theirs),
        // The holder's ENEMY (door 20's Loa Drum), the tracker's sides in a fight and
        // FRIENDLY against HOSTILE outside one; the pass runs on the GM's client, so
        // a hidden creature counts.
        enemy: countsAsEnemy(holderStanding, theirs, { gm: true }),
        feet: nearestFeet(centres, token, footprints, { sameLevel: source.group === PARANOIA.group }),
        type: actor.type,
        apLocations: apLocationsOf(actor),
        // A totem's *Up to 5* takes the nearest, a tie to the name (`rules/auras.mjs#mostReached`),
        // and a totem is none of a totem's targets (`spareTotems`).
        name: actor.name ?? "",
        totem: bondOf(actor)?.kind === "totem",
        // Who among those in reach (D-911): the people's faction (02 §1), and
        // whether it lives - 07's Chain Lightning's own reading, never a second.
        ...(source.who ? {
          factions: actor.signatureState?.factions ?? [],
          living: chainLightningLiving({
            creatureType: actor.system?.creatureType ?? null,
            race: actor.raceItem?.system?.identifier ?? actor.raceItem?.name ?? actor.system?.race ?? null,
            statuses: [...(actor.statuses ?? [])]
          }),
          // *Each undead ally* (doors 10 and 12): `kindsOf`'s reading, the Death Knight among it.
          undead: kindsOfActor(actor).has("undead"),
          // *Who carries one of your ongoing healing effects* (04's Heart of the Grove, D-1892):
          // an active laid heal tick whose hand is the holder's.
          ...(source.who.healTick === true ? { healTick: carriesHealTickBy(actor, holder.uuid) } : {}),
          // *Each of your raised dead* (The Darkmaster's Rod; D-2158): the holder's own `raised`
          // bond, read off the world actor (`bondOf`), never a guess off the name.
          ...(source.who.raised === true ? { raised: raisedBy(actor, holder.uuid) } : {}),
          // *May recover 2 Mana* (02 §7's Mana Tide; O-784): a Mana pool by `manaPool`'s reading,
          // never Hatred, Energy, Runic Power or a Momentum pool.
          ...(source.who.mana === true ? { mana: Boolean(manaPool(actor.poolSnapshot?.() ?? [])) } : {}),
          // *Your Shieldmate* (04's Oathbound; agent SW-B): the holder's own Shieldmate Oath flag names this creature.
          ...(source.who.shieldmate === true ? { shieldmate: (holder.getFlag?.("azeroth-rpg", "swShieldmate")?.uuid ?? null) === actor.uuid } : {}),
          // *Your companion* (04's Pack Tactics under the Aspect of the Pack): the holder's own `companion` bond.
          ...(source.who.companion === true ? { companion: companionOf(actor, holder.uuid) } : {})
        } : {})
      }));
      // **AN AURA ON ITS HOLDER ALONE** (04's Sacred Duty, D-772): it stands on
      // the holder while ANOTHER ally is within its feet - measured off the same
      // candidates and the same footprints as every other aura.
      if (source.holderOnly) {
        const near = measured.some(c => !c.self && c.ally === true && typeof c.feet === "number" && c.feet <= source.feet);
        for (const c of measured) if (c.self) c.allyNear = near;
      }
      // **A COUNTED AURA'S FIVE, ONCE A ROUND** (02 §7's totems; O-784, the lead: *"have it check
      // once per round, so its only one refresh per entire round"*): held off the stamps its laid
      // effects carry, judged afresh at a new round or where nothing is held yet.
      const counted = Number(source.most) > 0;
      const choice = counted
        ? heldMostReached(source, measured, Number(source.most), { held: heldChoice(people, source.key, scene, heldOf), round: roundStamp })
        : null;
      const plan = auraPlan([source], measured, choice ? { chosen: new Map([[source.key, choice.members]]) } : undefined);
      const offer = byKey.get(source.key) ?? {};
      shown.set(source.key, { img: offer.img, text: offer.text, ownerName: holder.name, feet: source.feet, centre: source.centre, holderOnly: source.holderOnly === true, most: source.most ?? null });
      // WHAT THE EFFECT WILL SAY beside what it gives, for the diff to compare
      // (D-755's review): the holder's name as it is NOW, so a rename re-lays
      // it; the reach its text states, so Wide Aura does; and this scene,
      // which is the one pass that may lift it once its bearer has left.
      for (const [uuid, laid] of plan) {
        const said = laid.map(row => ({ ...row, owner: holder.name, feet: source.feet, scene: scene.id, ...(choice?.round ? { round: choice.round } : {}) }));
        wanted.set(uuid, [...(wanted.get(uuid) ?? []), ...said]);
      }
    }
  }

  // **AND WHAT THE PLACED AREAS LAY ON WHO STANDS IN THEM** (D-757): the same
  // effect, the same diff, the same one writer.
  const inArea = areaRows(scene, candidates.filter(actor => placed.has(actor.uuid)).map(actor => ({ actor, token: tokenOn(scene, actor) })));
  for (const [uuid, rows] of inArea.wanted) wanted.set(uuid, [...(wanted.get(uuid) ?? []), ...rows]);
  for (const [key, said] of inArea.shown) shown.set(key, said);

  let touched = 0;
  for (const actor of candidates) {
    // THE PASS READ THE WORLD ONCE AND WRITES IT ONE CREATURE AT A TIME (the
    // full-suite fix of D-757, `canvas/in-world.mjs`): a scene deleted under
    // it ends the pass, and a creature whose token or scene has gone is written
    // to by nobody - the server refuses a write into a deleted scene however
    // the promise is caught. What this scene laid on a world actor is lifted
    // by a later pass (`laidHere` reads a scene the world no longer has).
    if (!sceneInWorld(scene)) break;
    // A creature with a token here is this pass's whole; one without is here
    // only for what THIS scene laid on it, and what another scene laid stays
    // exactly as it was laid (O-142).
    const held = placed.has(actor.uuid) ? heldAuras(actor) : heldAuras(actor).filter(row => laidHere(row.scene, scene));
    const want = strongestPerGroup(wanted.get(actor.uuid) ?? []);
    const { create, remove } = diffAuras(want, held);
    // A kept totem aura chosen again at a new round takes the new round's stamp in place (O-784).
    const restamp = auraRestamps(want, held, remove);
    if (!create.length && !remove.length && !restamp.length) continue;
    try {
      // The world moves while this awaits: an actor deleted, a token removed,
      // an effect already gone. None of that is a fault, and the next pass
      // reads whatever is there then.
      //
      // **NO FLOATING TEXT** (`animate: false`, read by 14.367's
      // `ActiveEffect#_onCreate`/`_onDelete`). Core floats *+(name)* off the
      // token for every effect with a change, and an aura comes and goes with
      // every step across its edge: text on each one is noise over a board in
      // motion, and one still animating when the scene is torn down throws in
      // PIXI. The icon on the token (`showIcon`) is the standing sign.
      const lift = remove.filter(id => actor.effects?.has?.(id));
      if (lift.length && actorInWorld(actor)) await actor.deleteEmbeddedDocuments("ActiveEffect", lift, { animate: false });
      if (create.length && actorInWorld(actor)) await actor.createEmbeddedDocuments("ActiveEffect", create.map(row => auraData(row, shown.get(row.key))), { animate: false });
      // The stamp alone, in place: `effectMoves` answers an aura's own write only for a GM's
      // switch back on, so this raises no second pass.
      const stamps = restamp.filter(r => actor.effects?.has?.(r.id));
      if (stamps.length && actorInWorld(actor)) {
        await actor.updateEmbeddedDocuments("ActiveEffect", stamps.map(r => ({ _id: r.id, [`flags.azeroth-rpg.${AURA_FLAG}.round`]: r.round })), { animate: false });
      }
      touched++;
    } catch (err) {
      console.debug(`azeroth-rpg | the aura on ${actor.name} moved while it was being written`, err);
    }
  }

  // **CONVERGENCE** (D-755): a holder whose aura read its own Armor Points,
  // and whose Armor Points this pass's own writes have just moved - a Tree of
  // Life's floor landing on a Paladin carrying Avenging Bulwark.
  const again = [...armourRead].some(([uuid, read]) => {
    const holder = holders.find(h => h.uuid === uuid);
    return Boolean(holder) && holderFacts(holder).bodyAP !== read;
  });
  return { touched, again };
}

/** Whether a flag was written or cleared in an update's changes, either way core spells a clear. */
function flagMoved(changes, key) {
  const flags = changes?.flags?.["azeroth-rpg"] ?? {};
  return key in flags || `-=${key}` in flags;
}

/**
 * Register at init. Every hook here is a change to who is standing where, to
 * who is whose ally, or to whether a gate still holds.
 *
 * `belowHalfHealth` is the gate 08 §20 writes, so a bearer taking a blow turns
 * the aura ON for everybody around them and nothing else would have re-derived
 * it - which is D-691's `refreshNearby` lesson in a second place. An item
 * equipped, taken off or dropped moves it the same way.
 */
export function registerAuraHooks() {
  const nudge = () => syncAuras(canvas?.scene ?? null);
  // **A WORLD THAT HAS JUST LOADED HAS NEVER BEEN SYNCED.** Every other hook
  // here is a CHANGE, and a change is not what a fresh canvas is: without this
  // an aura laid before the last reload would sit stale, and one that should be
  // standing would not appear until somebody moved. It is the same repair pass
  // a rule enforced only on create always needs (CLAUDE.md §15).
  Hooks.on("canvasReady", () => syncAuras(canvas?.scene ?? null));
  Hooks.on("createToken", nudge);
  Hooks.on("deleteToken", nudge);
  // **`moveToken` FIRES AS THE MOVE STARTS**, and a token's document position
  // is interpolated while it travels (v14, D-669) - so measuring here reads
  // where the token was a moment ago, and nothing would ever read it again once
  // it arrived. The aura then stayed on an ally who had walked forty-five feet
  // away, which is the fault the live test found and no unit test could.
  //
  // Both passes run: the first is what makes a step INTO the aura feel
  // immediate, and `arrived` (`canvas/arrival.mjs`, the one wait, polled on the
  // active GM's client alone) is what makes a step OUT of it true.
  Hooks.on("moveToken", (document, movement) => {
    nudge();
    arrived(document, movement).then(nudge, () => {});
  });
  Hooks.on("stopToken", nudge);
  // The same wait off the plain document write, because a scripted
  // `update({x})` is a move too and this is the belt to that brace. A token
  // that changes sides - its disposition - changes who is whose ally out of a
  // fight (D-755), and a height changes a three-dimensional distance (D-732).
  Hooks.on("updateToken", (document, changes) => {
    if (["disposition", "level", "actorId", "actorLink"].some(key => key in changes)) nudge();
    if (!("x" in changes) && !("y" in changes) && !("elevation" in changes)) return;
    arrived(document).then(nudge, () => {});
  });
  Hooks.on("updateActor", (actor, changes) => {
    const moved = foundry.utils.hasProperty(changes, "system.health.value")
      || foundry.utils.hasProperty(changes, "system.creatureAbilities")
      || Object.hasOwn(changes, "system.creatureAbilities")
      || flagMoved(changes, "party")
      // A bond made or released moves Demonic Pact's centre and who is bound to
      // the Party (D-643, D-755).
      || flagMoved(changes, "bond")
      // A HOLDER RENAMED (D-755's review): every ally in reach carries
      // *Aura of Resolve (Uther)*, and `auraSignature` compares the name, so
      // the pass re-lays each under the new one. The pass renames nothing, so
      // this cannot answer itself.
      || ("name" in (changes ?? {}) && holdsAura(actor))
      // A SUSTAIN TAKEN OR ENDED (04's Big Bad Voodoo, *While you Sustain it*; door 12):
      // the gate an aura of the holder's reads. **WHATEVER THE HOLDER HOLDS AFTER IT** (07's
      // Resistance Aura, D-2232): a Sustain that WAS the aura leaves nothing for `holdsAura` to
      // find once it ends, and the pass is what lifts its Ward from every ally.
      || flagMoved(changes, "sustaining")
      // A SHIELDMATE NAMED (04's Oathbound, *your Shieldmate ... while it is within 10 feet of you*; agent SW-B):
      // the creature the aura's `who.shieldmate` gate reads moved.
      || flagMoved(changes, "swShieldmate")
      // AN ASPECT TAKEN OR DROPPED (02's Aspects; the Ranger rework): the Pack's and the Wild's sources.
      || flagMoved(changes, "aspects");
    if (moved) nudge();
  });
  // **A BOUND CREATURE DELETED** (02 §7's totems, Demonic Pact's demon): core leaves its tokens
  // standing with no actor, so no token hook fires, and the centre it was is gone.
  Hooks.on("deleteActor", actor => { if (bondOf(actor)) nudge(); });
  // **07 §14's N'ZOTH'S MAW TAKEN OR ENDED** (VC-C3): a creature that sinks leaves every aura's reach, and one that
  // returns comes back into it.
  const mawCarrier = effect => Boolean(effect?.flags?.["azeroth-rpg"]?.[VC_STATE.maw]);
  Hooks.on("createActiveEffect", effect => { if (mawCarrier(effect)) nudge(); });
  Hooks.on("deleteActiveEffect", effect => { if (mawCarrier(effect)) nudge(); });

  // **WHO IS AN ALLY IN A FIGHT IS THE TRACKER'S** (D-755): a combatant in or
  // out, a side moved, one defeated, the fight started or ended. `combatStart`
  // fires on the starting client alone, so the start is read off the round.
  Hooks.on("createCombatant", nudge);
  Hooks.on("deleteCombatant", nudge);
  Hooks.on("updateCombatant", (combatant, changes) => {
    if ("defeated" in (changes ?? {}) || flagMoved(changes, "side")) nudge();
  });
  // **AND EVERY NEW ROUND** (O-784): a totem's five are judged again at the top of each round
  // and held between, so the pass runs when the round moves, on the active GM's client as the
  // round's own work does (`AzerothCombat#_onStartRound` runs after this same update).
  Hooks.on("updateCombat", (combat, changes) => {
    if ("round" in (changes ?? {})) nudge();
  });
  Hooks.on("deleteCombat", nudge);
  // **A ROUND OF THE WORLD'S CLOCK, OUT OF A FIGHT** (O-784): 05's six seconds, the clock round
  // `durations.mjs#clockRounds` reads. Only a crossing into a new round asks for a pass.
  Hooks.on("updateWorldTime", (worldTime, dt) => {
    const now = Math.floor((Number(worldTime) || 0) / ROUND_SECONDS);
    const was = Math.floor(((Number(worldTime) || 0) - (Number(dt) || 0)) / ROUND_SECONDS);
    if (now !== was) nudge();
  });

  // **A PLACED AREA THAT LAYS SOMETHING WHILE A CREATURE REMAINS** (D-757): one
  // placed, taken away, grown or moved, and a rider armed at a turn in it.
  const laysRiders = region => (region?.flags?.["azeroth-rpg"]?.areaTick?.remains ?? []).length > 0;
  Hooks.on("createRegion", region => { if (laysRiders(region)) nudge(); });
  Hooks.on("deleteRegion", region => { if (laysRiders(region)) nudge(); });
  Hooks.on("updateRegion", (region, changes) => {
    if (!laysRiders(region)) return;
    if ("shapes" in (changes ?? {}) || flagMoved(changes, ARMED_FLAG)) nudge();
  });

  // **ONLY AN ITEM THAT MOVES AN AURA.** Every item write on every actor raised
  // this at first, and the creator alone embeds forty in a batch - a full pass
  // each, all of them awaiting document writes. What can move one: a worn thing
  // that lays one (D-696); a class feature's, arriving, leaving or restamped;
  // a talent with one, taken or untaken; and a suit or a shield on somebody who
  // holds one - Avenging Bulwark's gate and its number (D-755).
  const itemMoves = (item, changes = null) => {
    const actor = item?.parent;
    if (actor?.documentName !== "Actor") return false;
    if (item.system?.signatureEffect?.aura?.feet) return true;
    if (item.type === "feature") return Boolean(item.system?.aura?.feet) || foundry.utils.hasProperty(changes ?? {}, "system.aura");
    if (item.type === "talent" && talentAuraOf(item.system)) {
      return changes ? foundry.utils.hasProperty(changes, "system.taken") : (item.system?.taken ?? 0) > 0;
    }
    return item.type === "armor" && holdsAura(actor);
  };
  Hooks.on("createItem", item => { if (itemMoves(item)) nudge(); });
  Hooks.on("updateItem", (item, changes) => { if (itemMoves(item, changes)) nudge(); });
  Hooks.on("deleteItem", item => { if (itemMoves(item)) nudge(); });

  // **AN EFFECT THAT MOVES AN AURA** (D-755): a spell's laid effect a gate
  // waits on (Tree of Life), or anything on a holder - a Stoneskin raising the
  // Paladin's Armor Points raises the Bulwark. NEVER an aura's own effect: this
  // pass writes those, and reading its own writes back would be a loop.
  //
  // **EXCEPT ONE A GM SWITCHES BACK ON** (D-755's review). The diff leaves a
  // switched-off aura exactly as it is while it is wanted, whatever it says, so
  // one switched off while the Paladin's Armor Points moved came back on
  // carrying the old number and stood that way until somebody walked. The pass
  // creates and deletes and never writes `disabled`, so this cannot answer
  // itself; switching one OFF needs nothing, since the diff keeps it anyway.
  const gates = auraSpellGates();
  const effectMoves = (effect, changes = null) => {
    if (effect?.flags?.["azeroth-rpg"]?.[AURA_FLAG]) return changes?.disabled === false;
    if (effect?.flags?.["azeroth-rpg"]?.[HEALING_AREA_WARD]) return true;
    // A sand aura's carrier laid, lifted or switched (O-265).
    if (effect?.flags?.["azeroth-rpg"]?.[SAND_AURA_FLAG]) return true;
    // 14's Olaf's Shield Wall laid or ended (O-793).
    if (effect?.flags?.["azeroth-rpg"]?.[SHIELD_WALL_FLAG]?.deter) return true;
    // The Death Knight's presence or march laid, lifted or switched (doors 10 and 12).
    if (effect?.flags?.["azeroth-rpg"]?.deathKnightPresence) return true;
    // A heal over time laid or lifted on anybody (04's Heart of the Grove reaches only the
    // allies carrying one; the class talent audit, D-1892).
    if (effect?.flags?.["azeroth-rpg"]?.tick?.kind === "heal") return true;
    // A creature marked defeated, or brought back: it loses its place in a totem's held five at
    // once (O-784), whoever it is, out of a fight as in one.
    if (effect?.statuses?.has?.(CONFIG.specialStatusEffects?.DEFEATED ?? "dead") === true) return true;
    let actor = effect?.parent ?? null;
    if (actor?.documentName === "Item") actor = actor.parent ?? null;
    if (actor?.documentName !== "Actor") return false;
    // A totem marked defeated by its status, or brought back, out of a fight (`totemStands`):
    // the tracker's `defeated` is the combatant hook's, and this is the status's.
    if (bondOf(actor)?.kind === "totem") return true;
    const spell = spellOf(effect);
    return Boolean(spell && gates.has(spell)) || holdsAura(actor);
  };
  Hooks.on("createActiveEffect", effect => { if (effectMoves(effect)) nudge(); });
  Hooks.on("updateActiveEffect", (effect, changes) => { if (effectMoves(effect, changes)) nudge(); });
  Hooks.on("deleteActiveEffect", effect => { if (effectMoves(effect)) nudge(); });
}
