/**
 * The Forge (D-633): what a GM may make of a weapon, a suit or a piece of
 * gear - its rarity, its prefixes and suffix, a Signature and the spells it
 * casts - checked against 08 §4 (the budget a rarity spends), §5 (what a
 * thing can carry, and a Greater School enchantment's cost to the blade),
 * §6 (one prefix and one suffix, where each may sit, what sells below Rare)
 * and §20 (a named item: the Signature table, an item that casts, and a
 * Legendary that spends no budget at all).
 *
 * `plan` returns REASONS rather than throwing, so the window prints them
 * beside Apply and the GM sees what the book refuses. `build` makes the item
 * data from an accepted plan. Both read plain objects: the affix shape the
 * pack carries on `flags.azeroth-rpg.affix`, and `{name, type, system}` for
 * the base. No Foundry imports (CLAUDE.md §3).
 */

import { AZEROTH } from "../config.mjs";
import { specialEquipmentOf } from "./special-equipment.mjs";
import {
  attributeGradeOf, attributeGrantAllowed, attributePointsIn, canGoOn, grantAtRarity,
  isAttributeAffix, nameFor, priceFor, RARITY_BAND
} from "./affixes.mjs";
import {
  emptySignature, gatesWithNothingBehind, pressedSentences, seedSignature, signatureEffectOf
} from "./signatures.mjs";
import { htmlFromProse } from "./prose.mjs";
// A trait that names a creature type or a school (D-2533): Whispering (Type), Runed (School).
import { affixKindOf, isChoice, resolveAffixTypes, typedKindOf, typedPrefixName, withValue } from "./typed-traits.mjs";
// An unarmed strike is never forged (the San'layn and Sovereign plan, C15; D-1162).
import { isUnarmed } from "./unarmed.mjs";
// The bag-slot override (D-2184) and the restoration override (D-2177), the Forge's two free fields.
import { HOLDER_REASONS, isMount, wellsOf } from "./slots.mjs";
import { WELLS_MAX, WELLS_MIN, cleanWells, containerPrice } from "./containers.mjs";
import {
  DRINK_KINDS, FOOD_KINDS, RESTORE_MAX, TABLE_HEALTH_KINDS, cleanRestore, derivedRestores, qualityMultiplier
} from "./provisions.mjs";

/** 08 §20's Signature table: what an Epic pays for one out of its budget. */
export const SIGNATURE_KINDS = Object.freeze({
  alwaysOn: { cost: 2, label: "AZEROTH.Forge.SignatureKind.AlwaysOn" },
  gated: { cost: 1, label: "AZEROTH.Forge.SignatureKind.Gated" },
  converting: { cost: 4, label: "AZEROTH.Forge.SignatureKind.Converting" },
  convertingGated: { cost: 3, label: "AZEROTH.Forge.SignatureKind.ConvertingGated" }
});

const RANK = Object.freeze({ common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 });

/**
 * 08 §20 prices two shapes of casting: a tier 1 spell once per Short Rest
 * is 2, a tier 2 once per Long Rest is 4. Anything else is the table's to
 * price, and comes back null.
 */
export function spellCost({ tier = 1, per = null } = {}) {
  if (tier === 1 && per === "short") return 2;
  if (tier === 2 && per === "long") return 4;
  return null;
}

/**
 * Whether a trait name is an ENCHANTMENT rather than a Form, Cut, Effect or
 * Mount trait: 08 §5 gives every enchantment but a Bound one a grade, and the
 * grade is written into the name (`Keen (Lesser)`). A Bound trait carries none
 * and is exempt from the count by §5's own row — *plus one Bound trait*.
 */
export function isEnchantmentTrait(name) {
  return /\((?:Lesser|Greater)\)\s*$/i.test(String(name ?? ""));
}

/** A Greater enchantment is 4 where Lesser is 2 (08 §4); the smith's three have no grade. */
export function affixCost(affix, { greater = false } = {}) {
  if (!affix) return 0;
  if (greater && affix.enchantment) return 4;
  return affix.cost ?? 0;
}

/**
 * The band a rarity spends inside. An Uncommon may overspend by a point - a
 * single Lesser enchantment at 2 is still Uncommon (08 §4) - and a Legendary
 * is not costed at all, which is null.
 *
 * **A FOUND Epic spends 4 to 7** (08 §20's *Found things*, the lead's own
 * call on 2026-09-09: *it is more important to make the item accurate, not
 * restricted by hard binary caps*). 106 finds lost their only Signature to the
 * band - Felstriker, Ironfoe, Demonfork, things that ARE their effect -
 * converting to plain weapons with a stat grant. It is a §20 exception and
 * nothing about a hand-forged item moves: 08 §4's table still stops every
 * other Epic at 5, and the book's own named items are checked against it.
 *
 * **AND A FOUND RARE SPENDS 2 TO 5** (the lead, the same day, extending the
 * call: *it is more important to make the item accurate, not restricted by
 * hard binary caps*). Raising the Epic recovered 83 of the 106; the 23 left
 * were all Rares, and six more Rares cannot afford a written Signature AT ALL
 * inside 08 §4's 3, because §20 prices a long-cooldown `Use:` as CONVERTING at
 * 4. A ceiling below the cheapest thing the table sells is not a budget.
 */
export function bandFor(rarity, { found = false } = {}) {
  if (rarity === "legendary") return null;
  const [lo, hi] = RARITY_BAND[rarity] ?? [0, 0];
  if (found && rarity === "epic") return { lo, hi: FOUND_EPIC_CEILING };
  if (found && rarity === "rare") return { lo, hi: FOUND_RARE_CEILING };
  return { lo, hi: rarity === "uncommon" ? hi + 1 : hi };
}

/**
 * What a found Epic may spend, against 08 §4's own 5. Measured off the finds
 * that lost a Signature: 27 of the 52 need 6 and 25 need 7 (D-692).
 */
export const FOUND_EPIC_CEILING = 7;

/**
 * What a found Rare may spend, against 08 §4's own 3. It is **5** rather than
 * 4 so a converting Signature is affordable BESIDE a one-point grant, which is
 * the shape a Classic find takes: a proc and the stat line the tooltip prints
 * over it. At 4 the fill would have to choose between them again.
 */
export const FOUND_RARE_CEILING = 5;

/**
 * Check a proposal against the chapter.
 *
 * @param {object} p
 * @param {{name: string, type: string, system: object}} p.base   The un-forged item.
 * @param {string} p.rarity
 * @param {object[]} p.prefixes      Affix shapes; more than one only on a Legendary.
 * @param {object|null} p.suffix
 * @param {string[]} p.greater       Names of the prefixes taken at Greater grade.
 * @param {{kind: string, text: string}|null} p.signature
 * @param {Array<{name: string, tier: number, per: string|null}>} p.spells
 * @param {string|null} p.name       A proper noun, honoured on an Epic or a Legendary.
 * @param {boolean} p.found          The item came out of a barrow rather than
 *                                   off a bench: 08 §5's ONE-ENCHANTMENT COUNT
 *                                   is skipped (D-690) and an Epic spends to 7
 *                                   rather than to 5 (D-692). Nothing else is.
 * @param {string[]} p.grants        The grant sentences the item will carry,
 *                                   where the caller composes them itself —
 *                                   the Classic conversion does. 08 §6's
 *                                   attribute band is judged against the
 *                                   rarity here (D-701); `build` derives its
 *                                   own from the same law, so the Forge passes
 *                                   nothing and the two cannot disagree.
 * @param {string[]} p.classes       02 §6's nine, for the gate a typed sentence
 *                                   may name. Only the one-button check below
 *                                   reads them; `build` takes its own copy.
 * @param {number|null} [p.wells]    The GM's bag-slot override (D-2184): a whole
 *                                   number from `WELLS_MIN` to `WELLS_MAX`, null for
 *                                   *what its Holds column gives*, undefined to leave
 *                                   the base alone. Free: the price does not move.
 * @param {{health?: number|null, mana?: number|null}} [p.restore]  The GM's
 *                                   restoration override (D-2177): each a whole number
 *                                   from 0 to `RESTORE_MAX`, or null for *read off the
 *                                   price*; undefined leaves the base alone. Free too.
 * @param {boolean} [p.forge]        The GM's Forge window is asking (D-2188): a food or a
 *                                   drink may then carry affixes, a Signature and spells,
 *                                   and `canGoOn` is asked with `{forge: true}`. The
 *                                   crafting bench and the loot generator never pass it,
 *                                   so a provision still takes nothing there (D-2185).
 * @param {Record<string,string>} [p.types]  The value each typed prefix names, keyed by the
 *                                   affix's name (D-2533): `{Whispering: "undead"}`. A value the
 *                                   kind does not take is refused; a typed prefix with none named
 *                                   is named without it here, and `build` draws one at random.
 * @param {Record<number,string>} [p.baseTypes]  A new value for a typed trait the BASE carries,
 *                                   keyed by the trait's index in `base.system.traits` (D-2533).
 * @returns {{ok: boolean, reasons: string[], notes: string[], spent: number, band: {lo: number, hi: number}|null, price: number|null, name: string|null}}
 */
export function plan({ base, rarity = "common", prefixes = [], suffix = null, greater = [], signature = null, spells = [], name = null, found = false, grants = [], classes = [], floor = true, wells = undefined, restore = undefined, forge = false, types = {}, baseTypes = {} } = {}) {
  const reasons = [];
  const notes = [];
  if (!base) return { ok: false, reasons: ["no base item"], notes, spent: 0, band: null, price: null, name: null };
  // The Forge's two free overrides (D-2184, D-2177): judged here so the window says why in words.
  reasons.push(...wellsReasons(base, wells), ...restoreReasons(base, restore));
  // 08 §7's Unarmed and the Sovereign's Claws are an unarmed strike, never a thing a
  // smith works (the plan's B.5: *not sold, looted, forged or coated*; D-1162).
  if (isUnarmed(base)) return { ok: false, reasons: ["an unarmed strike is never forged (08 §7)"], notes, spent: 0, band: null, price: null, name: null };
  if (specialEquipmentOf(base)?.slot
    && (prefixes.some(Boolean) || suffix))
    reasons.push("special designs carry their own effect and no affixes (08 §11)");
  if (!AZEROTH.rarities[rarity]) reasons.push(`no such rarity: ${rarity}`);
  // **A FOOD OR A DRINK AT THE BENCH TAKES A RARITY AND NOTHING ELSE** (08 §18: *it takes no affix
  // and spends no budget*; D-2185). `canGoOn` refuses a provision an affix too, but a Signature and a
  // spell never reach it, so it is said here for every provision. **THE GM'S FORGE IS THE EXCEPTION** (`forge: true`;
  // the lead: *"forge on food - make them optional. The gm can decide"*; D-2188): there a food or a
  // drink may carry affixes, a Signature and spells, and none is required.
  const provision = isProvisionBase(base);
  if (provision && !forge && (prefixes.some(Boolean) || suffix || signature || spells.length)) {
    reasons.push(`${base.name} is food or drink and takes a rarity and no affix, Signature or spell (08 §18)`);
  }

  const legendary = rarity === "legendary";
  const named = legendary || rarity === "epic";
  // 08 §20 (D-686): a named Rare carries a Signature and pays for it out of
  // its own budget of 2 to 3. Nothing else about a Rare moves - the name box
  // and an item that casts stay on `named` - and the band below is what
  // refuses a Signature the rarity cannot afford.
  const signed = named || rarity === "rare";
  const greaterSet = new Set(greater);
  const list = prefixes.filter(Boolean);

  // Where each may sit (08 §6), and what a grade may be (08 §6: Greater is not sold).
  if (list.length > 1 && !legendary && !found) reasons.push("only a Legendary carries more than one prefix (08 §6)");

  // 08 §5's limits table: **one enchantment at one grade**, whatever the item
  // is. It is a limit on what a SMITH will do — §20 already says a named item
  // may carry more than §5 allows, and a found item is a named item — so
  // `found` skips it and a Legendary is outside it by its own entry.
  //
  // Only what the proposal ADDS is judged. An item that was already carrying
  // two when it was dug up is not made illegal by being looked at.
  const adding = list.filter(a => a?.enchantment).length;
  if (adding && !legendary && !found) {
    const carried = (base.system?.traits ?? []).filter(isEnchantmentTrait).length;
    if (carried + adding > 1) {
      reasons.push(`${base.name} already carries an enchantment, and a thing carries one at one grade (08 §5)`);
    }
  }
  for (const affix of list) {
    if (affix.kind !== "prefix") reasons.push(`${affix.name} is a ${affix.kind}, not a prefix`);
    else if (!canGoOn(affix, base, { forge })) reasons.push(`${affix.name} does not go on ${base.name}`);
    if (greaterSet.has(affix.name)) {
      if (!affix.enchantment) reasons.push(`${affix.name} has no Greater grade`);
      else if (!named) reasons.push("a Greater grade appears only on Epic and Legendary items (08 §6)");
    }
  }
  // **A TYPED PREFIX NAMES A VALUE ITS KIND TAKES** (D-2533): Whispering a creature type of 14 §1's eight.
  for (const affix of list) {
    const kind = affixKindOf(affix);
    const given = types?.[affix.name];
    if (kind && given !== undefined && given !== null && !isChoice(kind, given)) reasons.push(`${affix.name} names no ${kind} called ${given}`);
  }
  // And a typed trait the base carries, where the GM sets its value at the bench.
  for (const [index, value] of Object.entries(baseTypes ?? {})) {
    const trait = (base.system?.traits ?? [])[Number(index)];
    const kind = typedKindOf(trait);
    if (!kind) reasons.push(`${base.name} carries no trait that names a type at ${index}`);
    else if (!isChoice(kind, value)) reasons.push(`${trait} names no ${kind} called ${value}`);
  }
  if (suffix) {
    if (suffix.kind !== "suffix") reasons.push(`${suffix.name} is a ${suffix.kind}, not a suffix`);
    else if (!canGoOn(suffix, base, { forge })) reasons.push(`${suffix.name} does not go on ${base.name}`);
  }
  for (const affix of [...list, suffix].filter(Boolean)) {
    if (affix.minimumRarity && (RANK[rarity] ?? 0) < (RANK[affix.minimumRarity] ?? 0)) {
      reasons.push(`${affix.name} does not appear below ${affix.minimumRarity} (08 §6)`);
    }
  }
  if (rarity === "common" && (list.length || suffix || signature || spells.length)) reasons.push("a Common item carries nothing (08 §4)");
  if (rarity === "uncommon" && list.length + (suffix ? 1 : 0) > 1) reasons.push("an Uncommon item carries one affix, prefix or suffix (08 §4)");
  if (signature && !signed) reasons.push("a Signature is written for a named Rare, an Epic or a Legendary (08 §20)");
  if (signature && !legendary && !SIGNATURE_KINDS[signature.kind]) reasons.push(`no such Signature kind: ${signature.kind}`);

  // **A SIGNATURE CARRIES ONE BUTTON** (D-722). Each sentence is read on its
  // own since the lead's call of 2026-09-14, and `seedSignature` lifts the
  // pressed sentence's `use` onto the trunk with its gate on `useGates` -
  // there is exactly one place to put it, because `AzerothActor#resetUses`
  // writes `system.signatureEffect.use.uses.value` by dotted path at every
  // rest. A second pressing sentence would be silently dropped, so the bench
  // says so instead of forging an item whose own words are half inert.
  //
  // **Only where the words are being READ.** A Signature taken off another
  // item or handed over by the Classic conversion arrives with its own
  // hand-reviewed descriptor and is never seeded, so it is never counted here.
  if (signature && !signature.effect) {
    // Over the HTML `build` will store, never over what the box holds, so the
    // bench refuses exactly what the item would have got.
    const stored = htmlFromProse(signature.text ?? "");
    const pressed = pressedSentences(stored, { classes });
    if (pressed.length > 1) {
      reasons.push(`a Signature carries one button and ${pressed.length} of its sentences press: `
        + pressed.map(s => `"${s}"`).join(" and "));
    }
    // AND A GATE READ OFF A SENTENCE THAT FIRES NOTHING is very probably a
    // sentence the GM meant to gate something else. A NOTE and not a reason:
    // *a Paladin's blade, forged in Stratholme* is a legal thing to write on a
    // Legendary, and `classic-loot.mjs` puts every one of its 1,755 finds
    // through this door - a false refusal there would drop them from the pack.
    for (const empty of gatesWithNothingBehind(stored, { classes })) {
      notes.push(`"${empty}" gates something and states no rule this system reads; `
        + "a gate covers only its own sentence (08 §20)");
    }
  }

  // 08 §6's attribute band, judged against the rarity (D-701). The COST is
  // the suffix's rung and is charged below like any other affix; this is the
  // other half of the same rule, and without it a `+5 Strength` on a Rare and
  // a `+1 Strength` on an Epic both reach a pack unremarked.
  const suffixRung = suffix && isAttributeAffix(suffix) ? Number(suffix.points ?? suffix.cost ?? 1) : null;
  for (const text of grants ?? []) {
    const points = attributePointsIn(text);
    if (points === null) continue;
    if (!attributeGrantAllowed(rarity, points, suffixRung)) {
      reasons.push(`${text} is not what a ${rarity} item grants (08 §6)`);
    }
  }

  // The spend (08 §4's exchange rate, §20's Signature and casting prices).
  // A base that already carries a budget - a named Epic from the pack -
  // has spent it; the forging adds to that.
  let spent = Number(base.system?.budget) || 0;
  for (const affix of list) spent += affixCost(affix, { greater: greaterSet.has(affix.name) });
  spent += affixCost(suffix);
  if (signature && !legendary) spent += SIGNATURE_KINDS[signature.kind]?.cost ?? 0;
  for (const spell of spells) {
    const label = spell.name || "a spell";
    if (!named) {
      reasons.push(`${label}: an item that casts is Epic or Legendary (08 §20)`);
      continue;
    }
    if (legendary) continue;
    const cost = spellCost(spell);
    if (cost === null) notes.push(`${label} at tier ${spell.tier ?? 1}, ${spell.per ? `once per ${spell.per}` : "unlimited"}, is not priced by 08 §20; the table sets it`);
    else spent += cost;
  }
  const band = bandFor(rarity, { found });
  if (band && spent > band.hi) reasons.push(`a spend of ${spent} is over ${rarity}'s budget of ${band.hi}`);
  // `floor: false` is a crafted item (D-2007; the lead: *"Remove the budget minimum"*): the budget is a
  // ceiling the crafter may leave unspent. The GM's Forge keeps the floor.
  // **AND A PROVISION SPENDS NO BUDGET** (08 §18; D-2185): its rarity is its quality, so the floor
  // that would refuse an Uncommon food for spending nothing is not its. What the GM's Forge puts on
  // one (D-2188) is still judged against the ceiling above; the floor stays off, because it is optional.
  if (floor && !provision && band && spent < band.lo) reasons.push(`a spend of ${spent} is under ${rarity}'s budget of ${band.lo}`);

  const price = legendary ? null : priceFor({ base, rarity });
  // Prefix, base, suffix below Epic (08 §4); a proper noun above it (08 §20). A typed prefix prints its
  // value inside the name, 08 §6's *Whispering (Undead) Longsword* (D-2533).
  const first = list[0] ? { ...list[0], name: typedPrefixName(list[0], types) } : null;
  const grammar = nameFor({ base, prefix: first, suffix });
  const finalName = named && name ? name : grammar;

  return { ok: reasons.length === 0, reasons, notes, spent, band, price, name: finalName };
}

/**
 * The item data an accepted plan makes. The base is never mutated, and the
 * numbers are computed from it every time, so a second forging never
 * compounds a first (the price multiplier applied twice was the fault the
 * affix dialog guarded against; this keeps the guard).
 *
 * **THE SIGNATURE'S DESCRIPTOR IS WRITTEN BESIDE ITS SENTENCE.** This line
 * kept `signature.text` and threw everything else away — the kind `plan()` had
 * just priced survived only as a memo on `flags.azeroth-rpg.generated`, and
 * `system.signatureEffect` came out of the forge empty however carefully the
 * GM had written the sentence. It is the original fault behind D-692: a
 * Signature that reached the sheet as prose and no roll in the game had heard
 * of. `rules/signatures.mjs#seedSignature` reads the sentence the GM typed and
 * only what its words unambiguously say; where they say nothing, the
 * descriptor is empty and the item's Signature is prose, which is honest and
 * is what the item sheet prints.
 *
 * `classes` is the roster a class gate may name (there is none in
 * `config.mjs`), handed in by the caller that has the pack open.
 *
 * **A TYPED PREFIX ALWAYS CARRIES A VALUE** (D-2533): `types` names one, else `random` draws one, so
 * a Whispering find senses a creature type the moment it exists. `types` on the answer is what was
 * used, for the caller to record on `flags.azeroth-rpg.generated.types`.
 *
 * @returns {{name: string, system: object, grants: string[], types: Record<string,string>}}
 */
export function build({ base, rarity = "common", prefixes = [], suffix = null, greater = [], signature = null, spells = [], name = null, classes = [], floor = true, wells = undefined, restore = undefined, forge = false, types = {}, baseTypes = {}, random = Math.random } = {}) {
  const resolved = resolveAffixTypes(prefixes, types, random);
  const proposal = plan({ base, rarity, prefixes, suffix, greater, signature, spells, name, classes, floor, wells, restore, forge, types: resolved, baseTypes });
  const legendary = rarity === "legendary";
  const greaterSet = new Set(greater);
  const system = clone(base.system ?? {});
  const grants = [];
  const traits = (system.traits ?? []).map((trait, index) => {
    const value = baseTypes?.[index];
    return value === undefined || value === null ? trait : withValue(trait, value);
  });

  for (const affix of prefixes.filter(Boolean)) {
    if (affix.enchantment) {
      const grade = greaterSet.has(affix.name) ? "Greater" : "Lesser";
      traits.push(withValue(`${affix.name} (${grade})`, resolved[affix.name]));
      // A Greater School enchantment costs the blade 1 Damage Rating; a
      // Legendary pays no Rating for one (08 §5).
      // **Fel-touched alone ADDS it**: 1 at Lesser and 2 at Greater, in place of the cost.
      if (typeof system.rating === "number") {
        if (affix.name === "Fel-touched") system.rating += grade === "Greater" ? 2 : 1;
        else if (grade === "Greater" && affix.family === "school" && !legendary) system.rating = Math.max(0, system.rating - 1);
      }
      continue;
    }
    // The smith's three: Sturdy, Honed, Reinforced (08 §6).
    if (/Damage Rating/i.test(affix.grants ?? "") && typeof system.rating === "number") system.rating += 1;
    if (/Armor Point/i.test(affix.grants ?? "") && system.category !== undefined) system.apBonus = (system.apBonus ?? 0) + 1;
    if (affix.grants) grants.push(affix.grants);
  }
  // **THE RARITY SAYS WHAT THE SUFFIX DELIVERS** (08 §6, D-701). The cost was
  // charged at the suffix's own rung in `plan` above and has not moved; this
  // is the sentence the item carries, which on an Epic or a Legendary is +3 to
  // +5 rather than §6's one point or two. Every other family — Ward,
  // Spellpower, a Boon on a skill, Fortitude — is unchanged, and
  // `grantAtRarity` is the identity on all of them.
  if (suffix?.grants) grants.push(grantAtRarity(suffix.grants, rarity, attributeGradeOf(suffix)));

  system.traits = traits;
  system.rarity = rarity;
  system.budget = legendary ? null : proposal.spent;
  system.cost = proposal.price;
  // **THE BOX TAKES FREE TYPING AND THIS IS WHERE IT IS FORMATTED** (the lead,
  // 2026-09-14). The Forge's text box is a plain `<textarea>` and this line
  // stored whatever was in it verbatim, so a GM who typed a sentence got a
  // bare sentence where every pack entry holds `<p>…</p>` — and one who opened
  // a pack item saw the tags and reasonably typed more of them.
  // `htmlFromProse` is the NPC generator's own pair, and it is idempotent, so
  // a caller handing HTML over (the loot generator's base, a fixture) is
  // untouched.
  const signatureText = htmlFromProse(signature?.text ?? "");
  system.signature = signatureText;
  // The descriptor sits at the key `forged()` already gives it, between the
  // sentence and the spells, so the assignment never moves it in the key order
  // `tools/check-packs.mjs` diffs byte for byte.
  //
  // A Signature TAKEN off another item brings its own hand-reviewed row; one
  // the GM typed is read off the words. Never both, and never a stale row: the
  // caller drops `effect` the moment the sentence is edited.
  //
  // **SEEDED OVER THE HTML THAT IS STORED**, never over what was typed: the
  // bold-name reader in `castFromText` accepts `<strong>` and `**` alike, so
  // the two readings agree, and seeding over the stored text is what keeps
  // "what the box says is what the item gets" literally true.
  system.signatureEffect = signatureText
    ? signatureEffectOf({ signatureEffect: signature?.effect })
      ?? seedSignature({ name: proposal.name, text: signatureText, section: system.source?.section ?? "" }, { classes })
    : emptySignature();
  system.spells = spells.map(s => ({
    uuid: s.uuid,
    name: s.name ?? "",
    dc: s.dc ?? null,
    uses: { value: s.max ?? 0, max: s.max ?? 0, per: s.per ?? null }
  }));
  // **THE TWO FREE OVERRIDES** (the lead: *"configure how many bag slots it provides"*, *"Food and
  // drink items should allow these values to be configurable through the forge menu as well"*;
  // D-2184, D-2177). Written over the cloned base at the keys the schema already gives them, so the
  // key order never moves; the price above is the base's and does not move with either. Undefined
  // leaves the base's own value, and a base the override does not reach is never written.
  if (wells !== undefined && storageOf(base)) {
    system.capacity = { ...(system.capacity ?? {}), wells: cleanWells(wells) };
  }
  if (restore !== undefined && provisionOf(base)) {
    system.restore = { health: null, mana: null, ...cleanRestore({ health: restore?.health ?? null, mana: restore?.mana ?? null }) };
  }

  return { name: proposal.name, system, grants, types: resolved };
}

/* -------------------------------------------- */
/*  The Forge's two free overrides               */
/* -------------------------------------------- */

/**
 * **WHETHER THE BAG-SLOT OVERRIDE REACHES THIS BASE, AND WHAT IT GIVES WITHOUT ONE** (D-2184): a
 * holder `slots.mjs#wellsOf` reads `capacity.wells` on - a container that holds by weight or by a
 * count of a kind it knows - and never a mount, whose Carries column is the ladder's alone. Null
 * for anything else. `derived` is what the Holds column gives with no override (0 for a store, or
 * for the Saddlebags with no mount), and `reason` is why it is 0, as `wellsOf` says it.
 *
 * @param {{type?: string, system?: object}} base
 * @returns {{derived: number, reason: string|null, of: string|null}|null}
 */
export function storageOf(base) {
  const sys = base?.system ?? null;
  if (!sys || isMount(sys)) return null;
  const capacity = sys.capacity ?? null;
  if (!capacity || typeof capacity !== "object") return null;
  const bare = { ...sys, capacity: { ...capacity, wells: null } };
  const held = wellsOf(bare, { mounted: true });
  if (held.reason === HOLDER_REASONS.notAHolder || held.reason === HOLDER_REASONS.unknownKind) return null;
  return { derived: held.wells, reason: held.reason, of: held.of };
}

/**
 * **WHAT 08 §11's PRICE LAW SAYS FOR THIS MANY SLOTS**, for the Forge's line beside the override:
 * `containerPrice` in copper, or null where the table prints no row. The Forge never writes it:
 * the override is free (D-2184).
 *
 * @param {number|null} wells
 * @returns {number|null}
 */
export function lawPriceFor(wells) {
  return wells === null || wells === undefined ? null : containerPrice(wells);
}

/**
 * **WHETHER THE RESTORATION OVERRIDE REACHES THIS BASE** (D-2177, D-2178): a food or a drink of 08
 * §12 (`system.provision`), never a Blood vial. `health` says the override's Health is read (a food
 * off the table; a hot meal gives the tier again in place of its own), `mana` that its Mana is (a
 * drink), `food` that its rarity multiplies the Constitution term, and `derived` is what it
 * restores with no override, off its Common price AT THE RARITY BEING SET: the rarity moves the row,
 * a drink's Mana included (08 §12's Quality table; D-2546). `multiplier` is the rarity's, for a food
 * only: a drink takes no Constitution term (08 §12).
 *
 * @param {{type?: string, system?: object}} base
 * @param {string} [rarity]  the rarity the Forge is setting; the base's own where absent
 * @returns {{kind: string, health: boolean, mana: boolean, food: boolean, derived: {health: number, mana: number}, multiplier: number|null}|null}
 */
export function provisionOf(base, rarity = undefined) {
  if (!isProvisionBase(base)) return null;
  const kind = base.system.provision;
  const food = FOOD_KINDS.includes(kind);
  const drink = DRINK_KINDS.includes(kind);
  if (!food && !drink) return null;
  const at = rarity ?? base.system.rarity ?? "common";
  return {
    kind,
    health: TABLE_HEALTH_KINDS.includes(kind),
    mana: drink,
    food,
    derived: derivedRestores({ ...base.system, restore: null }, at),
    multiplier: food ? qualityMultiplier(at) : null
  };
}

/** A whole number, or false: the two overrides refuse anything else in words. */
function whole(value) {
  const n = typeof value === "number" ? value : (typeof value === "string" && value.trim() !== "" ? Number(value) : NaN);
  return Number.isInteger(n) ? n : false;
}

/** The bag-slot override's refusals, in words (D-2184). */
function wellsReasons(base, wells) {
  if (wells === undefined || wells === null) return [];
  if (!storageOf(base)) return [`${base.name} holds nothing, so it takes no bag-slot count (08 §11)`];
  const n = whole(wells);
  if (n === false || n < WELLS_MIN || n > WELLS_MAX) {
    return [`a container gives a whole number of bag slots from ${WELLS_MIN} to ${WELLS_MAX}, and ${String(wells)} is not one`];
  }
  return [];
}

/** The restoration override's refusals, in words (D-2177). */
function restoreReasons(base, restore) {
  if (restore === undefined || restore === null) return [];
  const health = restore.health ?? null;
  const mana = restore.mana ?? null;
  if (health === null && mana === null) return [];
  const p = provisionOf(base);
  if (!p) return [`${base.name} is not food or drink, so it restores nothing on a Short Rest (08 §12)`];
  const out = [];
  const range = (label, v) => {
    const n = whole(v);
    if (n === false || n < 0 || n > RESTORE_MAX) out.push(`${label} restored is a whole number from 0 to ${RESTORE_MAX}, and ${String(v)} is not one`);
  };
  if (health !== null) {
    if (p.kind === "hotMeal") out.push(`${base.name} is a hot meal, which gives your tier again in place of Health of its own (08 §12)`);
    else if (!p.health) out.push(`${base.name} is a drink, which restores Mana and no Health (08 §12)`);
    else range("Health", health);
  }
  if (mana !== null) {
    if (!p.mana) out.push(`${base.name} is a food, which restores Health and no Mana (08 §12)`);
    else range("Mana", mana);
  }
  return out;
}

/**
 * Whether a base is 08 §12's food or drink (`system.provision`): a rarity is its quality. At the
 * bench and in a loot roll it takes nothing more (D-2185); in the GM's Forge it may (D-2188).
 */
export function isProvisionBase(base) {
  return base?.type === "gear" && typeof base?.system?.provision === "string" && Boolean(base.system.provision);
}

function clone(value) {
  return typeof structuredClone === "function" ? structuredClone(value) : JSON.parse(JSON.stringify(value));
}
