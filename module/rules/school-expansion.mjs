/** D-2242. These entries supply their own effects instead of prose inference. */
export const schoolExpansion = new Set([
  "burnt-offering",
  "rime-pursuit",
  "ley-concordance",
  "sand-needle",
  "index-of-dalaran",
  "gift-of-the-winds",
  "pack-trail",
  "earthbind",
  "veiled-thought",
  "nether-scar",
  "lights-reprisal",
  "votive-light",
  "ossuary-guard",
  "crimson-warrant"
]);

export function indexChoices(entries, known) {
  const learned = new Set(
    Array.from(known)
      .filter((item) => item.type === "spell")
      .map((item) => item.system?.identifier)
  );
  return Array.from(entries).filter(
    ({ system: s }) =>
      s &&
      s.tier >= 1 &&
      s.tier <= 4 &&
      ["fire", "frost", "arcane"].includes(s.school) &&
      s.identifier !== "index-of-dalaran" &&
      !learned.has(s.identifier)
  );
}

export function sandOpening(decay, caster, sl) {
  return sl >= 2 && decay?.by === caster && decay.value > 0 ? 1 + decay.value : 0;
}

export function guardSplit(damage, amount) {
  const transferred = Math.max(0, Math.min(4, damage, Math.floor(amount)));
  return { damage: damage - transferred, transferred };
}

export function pursuitStep(before, after, moved, reach) {
  return before > reach && after < before && moved > 0 && moved <= 10;
}
