/**
 * **THE ONE DOOR AN EPIC PROVISION'S RIDER GOES THROUGH** (08 section 12, *Epic provisions*; the
 * lead: *"Epic riders and all item/consumable uses must be automated"*; D-2551).
 *
 * A rider is taken at the Short Rest, with the food or drink that carries it (MY READING: 08 gives
 * no Epic dish a Half-Action of its own, so there is no Use button for one). `AzerothActor#shortRest`
 * calls three things here, in this order:
 *
 * 1. `judgeProvisionRiders` BEFORE anything is spent: what the picks carry, and the one choice a
 *    rider asks (Elderspring Water's school, through the one chooser, `workflows.chooseOption`). A
 *    dismissed chooser refuses the whole rest with nothing spent.
 * 2. `provisionRiderGains` for the rest card: what the rider does, in words, one line a part.
 * 3. `layProvisionRiders` AFTER `world-clock.mjs#passRestTime`, so every span starts when the rest
 *    ENDS and none burns its hour during the rest (MY READING; a rest moves the clock an hour at its
 *    end). The start is the time the rest's clock write answered with.
 *
 * **A FOOD RIDER AND A DRINK RIDER, EACH IN ITS OWN SLOT** (the lead: *"epic food and drink riders
 * should have their own buff 'slot', so they can both be used together"*; D-2554, superseding D-2551's
 * one special-food slot): every carrier a rider lays wears `flags.azeroth-rpg.provisionRider` with its
 * `slot`, and a new food rider deletes only the food slot's carriers before it is laid, a new drink
 * rider only the drink slot's. 08 section 12's special-food benefits are a slot apart (MY READING,
 * D-2554): a rider never deletes one, and `special-equipment.mjs#timed` never deletes a rider. Only a
 * character's rest lays anything: a creature's rest takes no provisions (D-733).
 *
 * The carriers, for the animation phase: `flags.azeroth-rpg.provisionRider {version, identifier,
 * kind, school, slot}` on every one; the cold carrier also wears `utilityDraught {kind:
 * "environmentalCold"}` and `ignoreEnvironmentalCold`, Frostwolf warming draught's own two flags; a
 * `boon` carrier wears `laidBoon {kind, boons, source, lasting?, resilience?}` (`rules/banes.mjs`), and
 * a `nextSpell` carrier holds the entry on the actor's `nextSpell` flag that names it as `carrier`
 * (D-2552).
 */

import { AZEROTH } from "../config.mjs";
import {
  BUILT_RIDER_KINDS, RIDER_FLAG, RIDER_SLOTS, fatigueAfterRider, heldRidersReplaced, partsToChoose, riderCarrierHolds, riderLaidBoon, riderLines,
  riderNextSpell, riderOf, riderSeconds, riderSlots, riderWardChange, tempHealthOf
} from "../rules/provision-riders.mjs";
import { LAID_BOON_FLAG } from "../rules/banes.mjs";
import { schoolSpellpower, schoolSpellpowerChange } from "../rules/consumable-schools.mjs";
import { UTILITY_DRAUGHT_FLAG } from "../rules/utility-draughts.mjs";
import { TEMP_FLAG } from "../rules/temporary-health.mjs";
import { flatten, runAfter } from "../rules/consumables.mjs";
import { writeConsumableEffect } from "./consumable-effect.mjs";
import { ITEM_CUE_OPTION, actorTokenRef } from "../rules/item-use-animations.mjs";

const NS = "azeroth-rpg";
const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/** What one consumed item is, read BEFORE the spend: an item spent to nothing is gone after it. */
function snapshotOf(item) {
  if (!item) return null;
  return {
    id: item.id,
    name: item.name,
    img: item.img ?? null,
    identifier: item.system?.identifier || item.name,
    description: item.system?.description ?? "",
    effect: runAfter(flatten(item.system?.description ?? ""), "Effect") ?? "",
    quantity: item.system?.quantity ?? null,
    rider: riderOf(item),
    // The slot the rider holds is read off the provision kind (D-2554): food, hot meal or both, else drink.
    provision: item.system?.provision ?? null
  };
}

/**
 * **JUDGE THE RIDERS A REST'S PICKS CARRY, BEFORE ANYTHING IS SPENT.** A dish named as the food and
 * the drink is one item. Where the rider asks a school, the chooser asks now, and the item is read
 * again after it: a dismissed chooser, or an item changed while it stood open, refuses the rest.
 *
 * @param {Actor} actor
 * @param {Item|null} eaten
 * @param {Item|null} drunk
 * @returns {Promise<{ok: boolean, replaces?: boolean, riders?: object[], replaced?: object[]}>}
 */
export async function judgeProvisionRiders(actor, eaten, drunk) {
  if (actor?.type !== "character") return { ok: true, replaces: false, riders: [], replaced: [] };
  const consumed = [eaten, drunk && drunk !== eaten ? drunk : null].map(snapshotOf).filter(Boolean);
  const slots = riderSlots(consumed);
  if (!slots.riders.length) return { ok: true, replaces: false, riders: [], replaced: [] };
  const riders = [];
  // What each rider item IS before any chooser opens, so the read after it can tell an item swapped for another.
  const before = new Map(slots.riders.map(r => [r.id, actor.items.get(r.id) ?? null]));
  // The food's rider is judged first, then the drink's, as the rest takes them; each asks its own choice.
  for (const held of slots.riders) {
    const from = { ...held, parts: held.rider.map(p => ({ ...p, span: { ...(p.span ?? {}) } })), chosen: {} };
    const asks = partsToChoose(from.parts);
    if (asks.length) {
      const item = before.get(from.id);
      const schools = Object.keys(AZEROTH.schools);
      const { chooseOption } = await import("../dice/workflows.mjs");
      for (const p of asks) {
        const choice = await chooseOption(item, schools.map(key => ({ key, name: t(AZEROTH.schools[key]), description: "" })), null,
          { prompt: t("AZEROTH.ProvisionRider.ChooseSchool", { name: from.name }) });
        if (!choice || !schools.includes(choice.key)) {
          ui.notifications?.warn(t("AZEROTH.ProvisionRider.Dismissed", { name: from.name }));
          return { ok: false };
        }
        from.chosen[from.parts.indexOf(p)] = choice.key;
      }
    }
    riders.push(from);
  }
  // Read every rider item again after the choosers: an item may have been spent, traded or changed while one stood open.
  if (riders.some(r => partsToChoose(r.parts).length)) {
    for (const from of riders) {
      const now = actor.items.get(from.id);
      if (!now || now !== before.get(from.id) || (now.system?.quantity ?? null) !== from.quantity || JSON.stringify(riderOf(now)) !== JSON.stringify(from.rider)) {
        ui.notifications?.warn(t("AZEROTH.Use.Changed"));
        return { ok: false };
      }
    }
  }
  return { ok: true, replaces: true, riders, replaced: slots.replaced };
}

/**
 * The rest card's lines for what each rider does (`dice/rest-card.mjs`, kind `provisionRider`), the
 * food's then the drink's, worked out from the Fatigue the rest itself left; a rider an earlier pick of
 * this rest gave up to a later one in the same slot is named first.
 */
export function provisionRiderGains(actor, judged) {
  if (actor?.type !== "character" || !judged?.riders?.length) return [];
  const s = actor.system ?? {};
  const facts = { tier: s.tier ?? 1, fatigue: s.fatigue ?? 0, floor: s.fatigueFloor ?? 0, restFloor: s.restFatigueFloor ?? 0 };
  const lines = judged.riders.flatMap(from => riderLines(from, facts).map(l => ({ kind: "provisionRider", ...l, text: from.effect })));
  // A rider an earlier rest laid and this rest's clears (D-2554, at any rest), read off the carriers `clearSlot`
  // deletes through the same `riderCarrierHolds`, then a rider an earlier pick of this rest gave up.
  const held = slotCarriers(actor).map(e => ({ id: e.id, name: e.name, flag: e.flags?.[NS]?.[RIDER_FLAG] ?? null }));
  const replaced = [...heldRidersReplaced(judged.riders, held), ...(judged.replaced ?? [])];
  for (const r of [...replaced].reverse()) lines.unshift({ kind: "provisionRiderReplaced", name: r.name, by: r.by, slot: r.slot });
  return lines;
}

/**
 * Every carrier a rider laid in one slot (D-2554), or in either where no slot is named. An 08 special
 * food's effect is never one: it holds a slot of its own.
 */
export function slotCarriers(actor, slot = null) {
  return [...(actor?.effects ?? [])].filter(e => {
    const flag = e.flags?.[NS]?.[RIDER_FLAG];
    if (!flag) return false;
    return slot === null ? true : riderCarrierHolds(flag, slot);
  });
}

/**
 * **EMPTY ONE RIDER SLOT.** A carrier that holds this character's temporary Health ends it first
 * (`endTemporaryHealth`), so its deletion's own hook finds nothing left to end and a new grant laid
 * straight after is never written over.
 */
async function clearSlot(actor, slot) {
  const gone = slotCarriers(actor, slot);
  if (!gone.length) return 0;
  const record = actor.getFlag(NS, TEMP_FLAG) ?? null;
  const held = gone.find(e => record?.effectId && e.id === record.effectId);
  if (held) await actor.endTemporaryHealth({ kind: "effectGone", effectId: held.id });
  await actor.deleteEmbeddedDocuments("ActiveEffect", gone.map(e => e.id));
  return gone.length;
}

/** One carrier's data: named for the item, spanning the part's time from the rest's end. */
function carrierData(actor, from, part, { start, name = from.name, changes = [], flags = {}, school = null }) {
  const seconds = riderSeconds(part.span);
  return {
    name, img: from.img, origin: actor.uuid, disabled: false, transfer: false,
    description: from.description,
    system: { changes },
    ...(seconds ? { duration: { value: part.span.value, units: part.span.units }, start: { time: start } } : {}),
    flags: { [NS]: { consumable: from.identifier, [RIDER_FLAG]: { version: 1, identifier: from.identifier, kind: part.kind, school, slot: from.slot ?? null, name: from.name }, ...flags } }
  };
}

/**
 * **LAY THE RIDERS, ONCE THE REST HAS ENDED.** `start` is the world's time the rest ended at (what the
 * clock write answered with, else the clock now). The food's rider, then the drink's, each emptying its
 * own slot first and no other (D-2554). Never throws: a rider whose carrier cannot be written is said in
 * words, the other rider is still laid, and the rest stands.
 *
 * @param {Actor} actor
 * @param {object} judged  `judgeProvisionRiders`' answer
 * @param {{start?: number}} [o]
 * @returns {Promise<{laid: string[]}>}  the kinds laid
 */
export async function layProvisionRiders(actor, judged, { start = null } = {}) {
  const laid = [];
  if (actor?.type !== "character" || !judged?.replaces) return { laid };
  const at = Number.isFinite(Number(start)) && start !== null ? Math.trunc(Number(start)) : (game.time?.worldTime ?? 0);
  for (const from of judged.riders ?? []) {
    if (!RIDER_SLOTS.includes(from?.slot)) continue;
    try {
      await clearSlot(actor, from.slot);
      await layRider(actor, from, at, laid);
    } catch (error) {
      console.warn("azeroth-rpg | an Epic provision's rider", error);
      ui.notifications?.warn(t("AZEROTH.ProvisionRider.Failed", { name: from?.name ?? "", reason: error?.message ?? "" }));
    }
  }
  return { laid };
}

/** One rider's parts, laid in order into its own slot (`layProvisionRiders`). */
async function layRider(actor, from, at, laid) {
  const schools = Object.keys(AZEROTH.schools);
  for (const [i, part] of from.parts.entries()) {
    if (!BUILT_RIDER_KINDS.includes(part.kind)) continue;
    if (part.kind === "tempHealth") {
      // 05's temporary Health, carried by an effect for its hour: the effect's end ends it (D-777).
      const carrier = await writeConsumableEffect(actor, carrierData(actor, from, part, { start: at }));
      const got = await actor.grantTemporaryHealth(tempHealthOf(part, { tier: actor.system?.tier ?? 1 }), { source: from.name, span: "effect", effectId: carrier.id });
      if (!got.landed) await actor.deleteEmbeddedDocuments("ActiveEffect", [carrier.id]);
      else laid.push(part.kind);
    } else if (part.kind === "fatigue") {
      const s = actor.system ?? {};
      const after = fatigueAfterRider(part, { fatigue: s.fatigue ?? 0, floor: s.fatigueFloor ?? 0, restFloor: s.restFatigueFloor ?? 0 });
      if (after.removed > 0) {
        // The rider's picture rides the write (Phase 13; `rules/item-use-animations.mjs#itemCueRecords`).
        const at = actorTokenRef(actor);
        await actor.update({ "system.fatigue": after.fatigue },
          at ? { [ITEM_CUE_OPTION]: { key: "item-rider", states: ["fatigue"], sceneId: at.sceneId, tokenId: at.tokenId } } : {});
      }
      laid.push(part.kind);
    } else if (part.kind === "ward") {
      const change = riderWardChange(part, schools);
      if (!change) continue;
      await writeConsumableEffect(actor, carrierData(actor, from, part, {
        start: at, changes: [change], school: part.school, name: `${from.name} (${t(AZEROTH.schools[part.school])})`
      }));
      laid.push(part.kind);
    } else if (part.kind === "cold") {
      // Frostwolf warming draught's own carrier (`effects/utility-draughts.mjs`): shown on the token, read by the
      // environmental cold capability. 05 has no cold rule of its own, so it changes no number.
      const seconds = riderSeconds(part.span) ?? 0;
      await writeConsumableEffect(actor, carrierData(actor, from, part, {
        start: at,
        flags: {
          [UTILITY_DRAUGHT_FLAG]: { version: 1, kind: "environmentalCold", expiresAt: at + seconds },
          ignoreEnvironmentalCold: { source: from.name, by: actor.uuid }
        }
      }));
      laid.push(part.kind);
    } else if (part.kind === "spellpower") {
      const school = from.chosen?.[i] ?? part.school ?? null;
      const change = schoolSpellpowerChange(schoolSpellpower(part.amount, part.span), school, schools);
      if (!change) continue;
      await writeConsumableEffect(actor, carrierData(actor, from, part, {
        start: at, changes: [change], school, name: `${from.name} (${t(AZEROTH.schools[school])})`
      }));
      laid.push(part.kind);
    } else if (part.kind === "boon") {
      // A laid Boon the roll dialog reads (`rules/banes.mjs`): a Resilience Boon lasting its hour, a
      // Casting Boon spent by the next Casting Test (`effects/banes.mjs#spendLaidBoons`).
      const boon = riderLaidBoon(part, { source: from.name });
      if (!boon) continue;
      await writeConsumableEffect(actor, carrierData(actor, from, part, { start: at, flags: { [LAID_BOON_FLAG]: boon } }));
      laid.push(part.kind);
    } else if (part.kind === "nextSpell") {
      // The carrier first, so the entry can name it: the drink slot emptied by another drink's rider ends
      // the discount, and the spell that takes the discount deletes the carrier (`workflows.castSpell`).
      const carrier = await writeConsumableEffect(actor, carrierData(actor, from, part, { start: at }));
      const entry = riderNextSpell(part, { identifier: from.identifier, name: from.name, start: at, carrier: carrier?.id ?? null });
      if (!entry || !carrier) {
        if (carrier) await actor.deleteEmbeddedDocuments("ActiveEffect", [carrier.id]);
        continue;
      }
      const { layNextSpell } = await import("./next-spell.mjs");
      await layNextSpell(actor, [entry]);
      laid.push(part.kind);
    }
  }
}
