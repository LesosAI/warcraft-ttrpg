/**
 * What a level gave, in words: one reading for the party card and the player's banner.
 */

import { AZEROTH } from "../config.mjs";

const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/**
 * @param {object} gains  `rules/level-gains.mjs#levelGains`
 * @returns {{level: number, numbers: {label: string, from: string, to: string}[], picks: string[],
 *   features: string[]}}
 */
export function gainWords(gains) {
  const row = (label, change, sign = "") => ({ label, from: `${sign}${change.from}`, to: `${sign}${change.to}` });
  const numbers = [];
  if (gains.health) numbers.push(row(t("AZEROTH.Health.Label"), gains.health));
  for (const pool of gains.pools ?? []) numbers.push(row(t(AZEROTH.poolTypes[pool.name] ?? pool.name), pool));
  if (gains.tier) numbers.push(row(t("AZEROTH.LevelUp.Tier"), gains.tier));
  if (gains.proficiency) numbers.push(row(t("AZEROTH.LevelUp.Proficiency"), gains.proficiency, "+"));
  const picks = [];
  if (gains.talentPoints) {
    picks.push(gains.talentPoints === 1 ? t("AZEROTH.LevelUp.TalentPoint") : t("AZEROTH.LevelUp.TalentPoints", { n: gains.talentPoints }));
  }
  if (gains.racialTalents) {
    picks.push(gains.racialTalents === 1 ? t("AZEROTH.LevelUp.RacialTalent") : t("AZEROTH.LevelUp.RacialTalents", { n: gains.racialTalents }));
  }
  // Whose feature it is matters only where the level gave from two classes.
  const givers = new Set((gains.features ?? []).map(f => f.by));
  const features = (gains.features ?? [])
    .map(f => (givers.size > 1 ? t("AZEROTH.LevelUp.FeatureOf", { name: f.name, by: f.by }) : f.name));
  return { level: gains.level.to, numbers, picks, features };
}
