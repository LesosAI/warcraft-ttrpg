/**
 * WHAT A LEVEL GIVES, AND WHO MAY TAKE ONE (02 §6, §9; the immersion plan's Phase 4).
 *
 * Pure. Nothing here works a level's numbers out: a character is read before the level and again after
 * it, as plain numbers, and the gains are what moved. The card and the banner therefore say what the
 * sheet says, whatever a talent, an item or a second class does to a maximum.
 */

import { LEVEL_MAX } from "./progression.mjs";

/** The party card's kind, at `flags.azeroth-rpg.kind`. */
export const LEVEL_UP_CARD = "levelUp";

const whole = value => Math.trunc(Number(value)) || 0;

/**
 * Why a character cannot take the next level, or null.
 *
 * @param {{level: number, hasClass: boolean}} facts
 * @param {number|null} [from]  the level the window showed, where one was shown
 * @returns {"classless"|"top"|"moved"|null}
 */
export function levelRefusal({ level = 1, hasClass = false } = {}, from = null) {
  if (!hasClass) return "classless";
  // Judged against what the GM was shown, so a second press never gives a second level.
  if (from !== null && whole(level) !== whole(from)) return "moved";
  return whole(level) >= LEVEL_MAX ? "top" : null;
}

/**
 * One character as plain numbers, holding on to nothing the actor will change under it.
 *
 * `features` are the class features held, keyed by the class that gives them; a feature a talent grants
 * is left out, because no level brings one.
 */
export function levelFacts({
  level = 1, tier = 1, proficiency = 0, health = 0, talentPoints = 0, racialTalents = 0, pools = [], features = []
} = {}) {
  return {
    level: whole(level), tier: whole(tier), proficiency: whole(proficiency), health: whole(health),
    talentPoints: whole(talentPoints), racialTalents: whole(racialTalents),
    pools: pools.map(p => ({ itemId: p.itemId ?? null, kind: p.kind, name: p.name, max: whole(p.max) })),
    features: features.filter(f => f.name && !f.talentId)
      .map(f => ({ classId: f.classId ?? null, name: f.name, by: f.by ?? "", level: whole(f.level) }))
  };
}

const moved = (from, to) => (from === to ? null : { from, to });

/**
 * What moved between two readings: each number as `{from, to}` or null where it stood still, the pools
 * whose maximum moved, and the class features that are new.
 *
 * A pool is matched by its class and its kind, so two Mana pools stay two. A feature that only had its
 * numbers restated is the same feature.
 */
export function levelGains(before, after) {
  const was = (list, same) => list.find(same) ?? null;
  return {
    level: { from: before.level, to: after.level },
    health: moved(before.health, after.health),
    tier: moved(before.tier, after.tier),
    proficiency: moved(before.proficiency, after.proficiency),
    talentPoints: Math.max(0, after.talentPoints - before.talentPoints),
    racialTalents: Math.max(0, after.racialTalents - before.racialTalents),
    pools: after.pools.map(p => {
      const old = was(before.pools, b => b.itemId === p.itemId && b.kind === p.kind && b.name === p.name);
      return { name: p.name, from: old?.max ?? 0, to: p.max };
    }).filter(p => p.from !== p.to),
    features: after.features
      .filter(f => !was(before.features, b => b.classId === f.classId && b.name === f.name))
      .sort((a, b) => a.level - b.level || a.by.localeCompare(b.by) || a.name.localeCompare(b.name))
      .map(f => ({ name: f.name, by: f.by }))
  };
}

/**
 * The characters a chat message says leveled, or none: a party card, posted by a GM, that this user can
 * read. The banner, the fanfare and the column on the map all ask this.
 */
export function levelUpRows(message) {
  const flags = message?.flags?.["azeroth-rpg"];
  if (flags?.kind !== LEVEL_UP_CARD || message.author?.isGM !== true || message.isContentVisible === false) return [];
  return (Array.isArray(flags.rows) ? flags.rows : []).filter(r => r?.uuid && r.gains?.level);
}

/**
 * Whose banners this user sees, in order: the character assigned to them, then each other one they own.
 * A GM owns everybody, so a GM sees only a character assigned to them.
 *
 * @param {{uuid: string}[]} rows
 * @param {{gm: boolean, character: string|null, owned: string[]}} user
 */
export function bannerRows(rows = [], { gm = false, character = null, owned = [] } = {}) {
  const mine = rows.filter(r => character !== null && r.uuid === character);
  if (gm) return mine;
  return [...mine, ...rows.filter(r => r.uuid !== character && owned.includes(r.uuid))];
}
