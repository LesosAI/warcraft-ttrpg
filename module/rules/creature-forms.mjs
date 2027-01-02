/**
 * **14's CREATURES THAT CHANGE SHAPE** (the lead: *"Druid of the Fang snake form ability did not turn it into a
 * snake and do what the trait said. Fix this and look for other similar traits"*). A trait row's label is the key,
 * and each form does only what the creature's own block says it does. Read at the door and at data preparation, as
 * `rules/blocks.mjs#shieldAutomation` is, so a creature already in a world has it with no migration.
 *
 * A trait's `way` says how the creature changes:
 * - `once`: pressed, and it stays (the row's stored uses count it);
 * - `toggle`: pressed to take the form and again to leave it;
 * - `choose`: pressed to pick a form or the creature's own;
 * - `press`: pressed, and it ends by itself (`span`);
 * - `health`: taken when Health reaches the mark (`at`), once an encounter;
 * - `quarters`: the form follows Health, up and down;
 * - `opens`: the creature begins a fight in it and sheds it at a Health mark. `beginsIn` names the opening form
 *   whose rules hold from the start, before any fight puts its art on the token.
 *
 * A form's rules: `speed`, `apBonus` (every location it has), `apMultiply`, `immobile`, `noAction`, `only` (the
 * attack rows it may use), `barred` (rows it may not), `rename` (a row as the form strikes with it), `added` (rows the
 * form brings), `casts` (the spells it may cast; `[]` none), `immune`, `weaponHalf`, `spellDamage`, `attackBoon`,
 * `size`, `creatureType`, `onHit` (a condition a wounding row lays past a Resilience Test), `flies` (false: no
 * flying pace), `silences` (rows of the block that stop while it stands), `look` (the 14 entry whose token art it
 * wears) and `tint`.
 */

const row = o => Object.freeze(o);

/** Every form-changing trait in 14-BESTIARY. */
export const CREATURE_FORMS = Object.freeze({
  // *Once per encounter, as a Half-Action, the druid takes the shape of a serpent until the end of the encounter. In
  // it the druid attacks with a bite at +6 with Damage Rating 6, its Speed is 40 ft, and it casts no spells. A
  // creature the bite wounds is Poisoned 1 unless it passes a Resilience (Body) Test at DC 16.*
  "Serpent Form": row({
    way: "once", action: "half",
    forms: {
      serpent: row({
        name: "Serpent Form", look: "Deviate Viper", speed: 40, casts: [],
        added: [row({ name: "Serpent bite", bonus: 6, damage: 6, traits: [], range: null })],
        only: ["Serpent bite"],
        onHit: row({ row: "Serpent bite", name: "Serpent bite", condition: "poisoned", value: 1, resilience: "body", dc: 16 })
      })
    }
  }),
  // *Once Cobrahn is below half his Health, he takes the shape of a great serpent for the rest of the encounter. In it
  // his claw attack is a bite with +1 Damage Rating, his Speed is 40 ft, and he casts no spells.*
  "Cobrahn Serpent Form": row({
    way: "health", at: row({ below: "half" }),
    forms: {
      serpent: row({
        name: "Cobrahn Serpent Form", look: "Deviate Viper", speed: 40, casts: [],
        rename: { "Serpent claw": row({ name: "Serpent bite", damage: 1 }) }
      })
    }
  }),
  // *When Venoxis drops to half his Health he takes the shape of a great serpent. From then on he casts nothing and
  // fights with the fangs, which he does not use before.*
  "Aspect of Hethiss": row({
    way: "health", at: row({ atOrBelow: "half" }),
    own: row({ barred: ["Serpent's fangs"] }),
    forms: { serpent: row({ name: "Aspect of Hethiss", look: "Razzashi Cobra", casts: [], only: ["Serpent's fangs"] }) }
  }),
  // *When Arlokk drops to half her Health she becomes a great panther. The curved blades end and the Panther's claws
  // are her attack from then on. She does not use the claws before.*
  "Aspect of Bethekk": row({
    way: "health", at: row({ atOrBelow: "half" }),
    own: row({ barred: ["Panther's claws"] }),
    forms: { panther: row({ name: "Aspect of Bethekk", look: "Zulian Prowler", only: ["Panther's claws"] }) }
  }),
  // *When Thekal drops to half his Health, Lor'Khan and Zath fall and he rises in the shape of a great tiger. Thekal's
  // blade and Zath's blades end, and the Tiger's claws are his attack from then on. He does not use the claws before.*
  // The Zealots' healing is Lor'Khan's, so it ends where Lor'Khan falls.
  "Aspect of Shirvallah": row({
    way: "health", at: row({ atOrBelow: "half" }),
    own: row({ barred: ["Tiger's claws"] }),
    forms: { tiger: row({ name: "Aspect of Shirvallah", look: "Elder Stranglethorn Tiger", only: ["Tiger's claws"], silences: ["The Zealots"] }) }
  }),
  // *Jeklik begins the encounter in the shape of a great bat. In it she fights with the claws and casts nothing. When
  // she drops to half her Health she takes her own shape: she loses the flying pace and the claws, fights with the
  // knife, and casts.* And Blood Leech is *a Half-Action in the bat's shape*.
  "Aspect of Hir'eek": row({
    way: "opens", at: row({ atOrBelow: "half" }), beginsIn: "bat",
    own: row({ barred: ["Bat's claws"], flies: false }),
    needs: { "Blood Leech": ["bat"] },
    forms: { bat: row({ name: "Bat shape", look: "Plague Bat", casts: [], barred: ["Ritual knife"] }) }
  }),
  // *As a Half-Action, Mar'li takes the shape of a great spider or leaves it. In the spider's shape she casts nothing
  // and fights with the fangs; in her own she fights with the knife and casts.*
  "Aspect of Shadra": row({
    way: "toggle", action: "half",
    own: row({ barred: ["Spider's fangs"] }),
    forms: { spider: row({ name: "Aspect of Shadra", look: "Giant Spider", casts: [], only: ["Spider's fangs"] }) }
  }),
  // *As a Half-Action, Alzzin takes the shape of a bear or a dire wolf, or returns to his own. He casts spells only in
  // his own shape, uses the bear's maul only as a bear and the wolf's bite only as a wolf, and takes +1 to Armor
  // Points as a bear.* And Wild Regeneration is *a Half-Action in the bear's shape*.
  "Wildshaper": row({
    way: "choose", action: "half",
    own: row({ barred: ["Bear's maul", "Wolf's bite"] }),
    needs: { "Alzzin Wild Regeneration": ["bear"] },
    forms: {
      bear: row({ name: "Bear shape", look: "Ironfur Bear", casts: [], barred: ["Wolf's bite"], apBonus: 1 }),
      wolf: row({ name: "Dire wolf shape", look: "Slavering Worg", casts: [], barred: ["Bear's maul"] })
    }
  }),
  // *At the start of his turn Zul'jin may take the shape of the bear, the lynx or the dragonhawk, or return to his
  // own. His axes need his own shape, and the bear's maul, the lynx claws and the dragonhawk flame need theirs.* The
  // Bear Roars takes the bear's shape. The maul is a row of the block and `added` too, so a Zul'jin already in a world,
  // whose stored rows lack it, has it.
  "Shapes of the Loa": row({
    way: "choose", action: null,
    own: row({ barred: ["Bear's maul", "Lynx claws", "Dragonhawk flame"] }),
    also: { "The Bear Roars": "bear" },
    forms: {
      bear: row({
        name: "Bear shape", look: "Black Bear", only: ["Bear's maul"],
        added: [row({ name: "Bear's maul", bonus: 8, damage: 9, traits: ["Heavy", "Shove"], range: null })]
      }),
      lynx: row({ name: "Lynx shape", look: "Nightsaber", only: ["Lynx claws"] }),
      dragonhawk: row({ name: "Dragonhawk shape", look: "Wind Serpent", only: ["Dragonhawk flame"] })
    }
  }),
  // *From three quarters of his Health down to half he is a bear and takes +2 to Armor Points at every location. From
  // half down to a quarter he is a cat, and his attack Tests take Boon. Below a quarter he is a faerie dragon: he casts
  // no spells, and only then may he take Reflection and Grayhoof Sleep as Boss Actions.*
  "Four Shapes": row({
    way: "quarters",
    needs: { "Reflection": ["dragon"], "Grayhoof Sleep": ["dragon"] },
    forms: {
      bear: row({ name: "Bear shape", look: "Ironfur Bear", apBonus: 2 }),
      cat: row({ name: "Cat shape", look: "Frostsaber", attackBoon: true }),
      dragon: row({ name: "Faerie dragon shape", look: "Sprite Dragon", casts: [] })
    }
  }),
  // *As a Half-Action the gargoyle folds and becomes stone: its Armor Points double, it takes no other action, and it
  // may end the stoneform at the start of any of its turns.*
  "Stoneform": row({
    way: "toggle", action: "half", leaveAction: null,
    forms: { stone: row({ name: "Stoneform", apMultiply: 2, immobile: true, noAction: true, casts: [], only: [], tint: "#8f8f8f" }) }
  }),
  // *Until the start of his next turn, Stonespine's Armor Points double and he cannot move.*
  "Stonespine Stoneform": row({
    way: "press", span: "nextTurn",
    forms: { stone: row({ name: "Stonespine Stoneform", apMultiply: 2, immobile: true, tint: "#8f8f8f" }) }
  }),
  // *Once per encounter, when Theka drops to 64 Health or fewer, his skin sets into a scarab's shell. For 2 rounds he
  // takes no Physical damage and no Shadow damage.*
  "Theka Transform": row({
    way: "health", at: row({ atOrBelow: 64 }), span: 2,
    forms: { shell: row({ name: "Theka Transform", immune: ["physical", "shadow"], tint: "#b88a4a" }) }
  }),
  // *The first time Kalendris drops to half his Health or below, he takes shadow form until the encounter ends. Weapon
  // attacks deal him half damage, and his spells deal 2 more Shadow damage.*
  "Shadowform": row({
    way: "health", at: row({ atOrBelow: "half" }),
    forms: { shadow: row({ name: "Shadowform", weaponHalf: true, spellDamage: row({ school: "shadow", amount: 2 }), tint: "#7a55b0" }) }
  }),
  // *Balnazzar opens the encounter in Grand Crusader Saidan Dathrohan's body. While he wears it he is Medium, a spell
  // or feature that reads his type reads Humanoid, and he casts only Mind Blast. When he first falls to 90 Health or
  // below he sheds the body as a free action, becomes a Large Demon again, and casts Psychic Scream without paying its
  // Mana.* Crusader's Hammer is *only while he wears Dathrohan's face*.
  "Dathrohan's Face": row({
    way: "opens", at: row({ atOrBelow: 90 }), cast: "Psychic Scream",
    needs: { "Crusader's Hammer": ["dathrohan"] },
    forms: { dathrohan: row({ name: "Dathrohan's Face", size: "medium", creatureType: "humanoid", casts: ["Mind Blast"] }) }
  })
});

/** The trait labels above, for a row's button and the census. */
export const FORM_TRAITS = Object.freeze(Object.keys(CREATURE_FORMS));

const rowsOf = system => [...(system?.creatureAbilities ?? []), ...(system?.bossActions ?? [])];

/** The form-changing trait this creature's block prints, or null (no block prints two). */
export function formTraitOf(system) {
  return rowsOf(system).find(r => Object.hasOwn(CREATURE_FORMS, r?.name ?? ""))?.name ?? null;
}

/** The trait a pressed row belongs to: itself, or the one whose `also` names it. */
export function formPressOf(system, name) {
  if (Object.hasOwn(CREATURE_FORMS, name ?? "")) return { trait: name, form: null, direct: true };
  const trait = formTraitOf(system);
  const form = trait ? CREATURE_FORMS[trait].also?.[name] ?? null : null;
  return form ? { trait, form, direct: false } : null;
}

/**
 * **WHAT STANDS NOW**: the rules of the form worn, or of the creature's own shape, with `needs` carried so a Boss
 * Action tied to a form is judged in either. Null for a creature with no such trait.
 *
 * @param {object} system
 * @param {{trait?: string, form?: string}|null} worn  the shape effect's record
 * @param {{shed?: boolean}} [o]  whether an opening form has already been shed this encounter
 */
export function formRulesFor(system, worn = null, { shed = false } = {}) {
  const trait = formTraitOf(system);
  if (!trait) return null;
  const spec = CREATURE_FORMS[trait];
  const begins = spec.beginsIn && !shed && !atMark(spec.at, system?.health ?? {}) ? spec.beginsIn : null;
  const form = worn?.trait === trait && spec.forms[worn.form] ? worn.form : begins;
  const rules = form ? spec.forms[form] : spec.own ?? {};
  return { ...rules, trait, form, needs: spec.needs ?? null, added: rules.added ?? [] };
}

/**
 * Whether the form worn lets this attack row swing, and the row as it swings.
 *
 * @returns {{ok: boolean, row: object}}
 */
export function formAttack(rules, attack) {
  const name = attack?.name ?? "";
  if (!rules) return { ok: true, row: attack };
  if (rules.noAction) return { ok: false, row: attack };
  const renamed = Object.entries(rules.rename ?? {}).find(([from, to]) => from === name || to.name === name);
  if (Array.isArray(rules.only) && !rules.only.includes(name)) return { ok: false, row: attack };
  if ((rules.barred ?? []).includes(name)) return { ok: false, row: attack };
  if (!renamed || renamed[0] !== name) return { ok: true, row: attack };
  const to = renamed[1];
  return { ok: true, row: { ...attack, name: to.name, damage: (Number(attack.damage) || 0) + (to.damage ?? 0) } };
}

/** Whether the form worn lets it cast this spell. */
export function formCasts(rules, spellName) {
  if (!rules || !Array.isArray(rules.casts)) return true;
  return rules.casts.includes(spellName);
}

/** Whether the form worn lets it use this ability or Boss Action. The trait's own row is always open. */
export function formUses(rules, name) {
  if (!rules || name === rules.trait) return true;
  const needs = rules.needs?.[name];
  if (needs) return needs.includes(rules.form);
  return rules.noAction !== true;
}

/** Whether a Health value has reached a mark (`below`/`atOrBelow`, a number or `half`). */
export function atMark(at, { value, max } = {}) {
  if (!at || !Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return false;
  const mark = at.below ?? at.atOrBelow;
  const n = mark === "half" ? max / 2 : Number(mark);
  return at.below !== undefined ? value < n : value <= n;
}

/** Mor Grayhoof's form for a Health value: null is his own shape (above three quarters). */
export function quarterForm({ value, max } = {}) {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return null;
  if (value > max * 0.75) return null;
  if (value >= max * 0.5) return "bear";
  if (value >= max * 0.25) return "cat";
  return "dragon";
}
