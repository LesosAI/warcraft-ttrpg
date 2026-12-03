/**
 * Well Fed (D-1922). Pure, no Foundry imports (CLAUDE.md §3).
 *
 * The lead: *"Well Fed gives +1 SL on any test until the next short rest."* A
 * cooked food from Wilderness Survival lays it; you hold one at a time; a
 * Short Rest ends it, and the rest's own cooked food lays a new one after.
 *
 * **It rides the roll pipeline, never a stat** (CLAUDE.md §6): the carrier is
 * an Active Effect flagged `flags.azeroth-rpg.wellFed` with no `system.changes`,
 * `rollTest` reads it as a ticked automatic line, and the +1 is added to the
 * Success Level AFTER `resolution.mjs` has worked it out - never to the total
 * or the margin, because success is read off the margin (D-678). A failure
 * stays a failure; its SL rises by one.
 */

import { SL_CAP } from "./resolution.mjs";

/** What Well Fed adds to a Test's SL. */
export const WELL_FED_SL = 1;

/** The flag on the carrier effect (`flags.azeroth-rpg.wellFed`). */
export const WELL_FED_FLAG = "wellFed";

/** Whether an effect is the Well Fed carrier. */
export function isWellFedEffect(effect) {
  return Boolean(effect?.flags?.["azeroth-rpg"]?.[WELL_FED_FLAG]);
}

/**
 * Whether a creature is Well Fed: its effects (documents or plain
 * `{flags, disabled}`), a disabled carrier counting for nothing.
 */
export function isWellFed(effects = []) {
  for (const e of effects ?? []) if (isWellFedEffect(e) && e.disabled !== true) return true;
  return false;
}

/**
 * The roll dialog's automatic line for Well Fed, ticked, or null. Takes the
 * creature's effects, or `true`/`false` where the caller already knows.
 *
 * @returns {{key: string, label: string, sl: number, automatic: true, checked: true}|null}
 */
export function wellFedLine(effectsOrFed = []) {
  const fed = typeof effectsOrFed === "boolean" ? effectsOrFed : isWellFed(effectsOrFed);
  if (!fed) return null;
  return { key: "wellFed", label: "AZEROTH.WellFed.Line", sl: WELL_FED_SL, automatic: true, checked: true };
}

/**
 * The SL after Well Fed: +1 where fed, under 05 §2's one cap (`resolution.mjs#SL_CAP`, 10).
 * Well Fed had a cap of its own (D-1980) until the lead raised the whole cap to 10 (O-699:
 * *"raise the SL whole cap"*), so an SL already at the cap stays there. The SUCCESS is
 * untouched, because the caller reads it off the margin.
 */
export function applyWellFed(sl, { fed = true } = {}) {
  const n = Math.trunc(Number(sl)) || 0;
  if (!fed) return n;
  return Math.min(Math.max(SL_CAP, n), n + WELL_FED_SL);
}

/**
 * A rolled outcome with Well Fed applied: the SL rises, `success` is copied
 * unchanged, and `wellFed` records the bonus for the card (*SL 2 (+1 Well
 * Fed)*). Never mutates.
 *
 * **`wellFed` IS WHAT WAS ADDED** (the final review's minor 2): 0 for an SL already at the cap,
 * where it recorded 1 and the card printed *SL 10 (+1 Well Fed)* over a +1 that added nothing. A
 * card draws nothing for 0.
 */
export function withWellFed(outcome, { fed = true } = {}) {
  if (!outcome || !fed) return outcome;
  const from = Math.trunc(Number(outcome.sl)) || 0;
  const sl = applyWellFed(from, { fed: true });
  return { ...outcome, sl, wellFed: Math.max(0, sl - from) };
}

/** 08 §12's Feast, for six, as `effects/shared-feast.mjs` names it: by its identifier on 08's own copy. */
export const FEAST_IDENTIFIER = "feast-for-six";

/**
 * Whether an item is 08 §12's Feast, for six: the shared-feast door's own reading (identifier,
 * the hot-meal kind and 08's copy), so a lone Feast and a shared one are the same thing.
 */
export function isFeast(item) {
  const sys = item?.system ?? null;
  return Boolean(sys) && item?.type === "gear" && sys.identifier === FEAST_IDENTIFIER
    && sys.provision === "hotMeal" && sys.source?.document === "08-EQUIPMENT";
}

/**
 * **WHAT A SHORT REST'S MEAL LEAVES BEHIND** (D-1922; 08 §12; the review's M8):
 * the Well Fed a rest lays once it is over, as `{source, img}`, or null. Four doors, in order:
 *
 * - **a cooked food eaten as the rest's food** (its Use says `wellFed`);
 * - **a Feast eaten alone** (D-2181): 08 §12's entry makes *every participant* Well Fed, and one
 *   participant is a participant. Only the shared path laid it before;
 * - **a shared Feast** (08 §12: *each participant gains the hot-meal recovery once for that rest
 *   and is Well Fed*);
 * - **a cooked dish drunk as the rest's drink** (D-2181, MY READING of 08 §12's *A dish on a Cooked
 *   food table makes the eater Well Fed*): Goldthorn Tea, which counts as drink alone, read only
 *   the food pick before.
 *
 * A plain meal and a plain drink lay nothing.
 *
 * @param {{eaten?: object|null, drunk?: object|null, feast?: {name?: string, img?: string}|null}} o
 * @returns {{source: string, img: string|null}|null}
 */
export function restWellFed({ eaten = null, drunk = null, feast = null } = {}) {
  const laid = item => ({ source: String(item.name ?? ""), img: item.img ?? null });
  if (eaten?.system?.use?.wellFed === true) return laid(eaten);
  if (isFeast(eaten)) return laid(eaten);
  if (feast && typeof feast === "object") return laid(feast);
  if (drunk?.system?.use?.wellFed === true) return laid(drunk);
  return null;
}
