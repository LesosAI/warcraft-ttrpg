/**
 * The Forge (D-633): one window where a GM makes an item what the chapter
 * allows - the rarity, a prefix and a suffix (more on a Legendary), the grade
 * of an enchantment, a Signature, the spells the item casts and the Active
 * Effects it carries. `rules/forge.mjs` is the law and this is the form
 * around it; the summary prints every reason the book refuses, beside Apply.
 *
 * Opened from an item sheet's Forge button by the item's owner. The un-forged
 * base is stashed on the first Apply and every later one rebuilds from it, so
 * the price multiplier, a prefix's trait and the grants never compound (the
 * affix dialog's guard, kept - `flags.azeroth-rpg.generated` is shared).
 */

import { AZEROTH } from "../config.mjs";
import { affixOf } from "./affix-dialog.mjs";
import { rarityClass } from "../helpers/rarity.mjs";
import { attributeGradeOf, canGoOn, grantAtRarity } from "../rules/affixes.mjs";
import { SIGNATURE_KINDS, build, lawPriceFor, plan, provisionOf, spellCost, storageOf } from "../rules/forge.mjs";
import {
  SIGNATURE_PHRASES, SIGNATURE_PHRASE_GROUPS,
  emptySignature, hasSignature, isPressable, seedSignature, signatureEffectOf, signatureSummary
} from "../rules/signatures.mjs";
import { htmlFromProse, proseFromHtml } from "../rules/prose.mjs";
import { enchanterForgeState } from "../rules/enchanter-signatures.mjs";
import { coins } from "../helpers/coins.mjs";
import { bindPickers } from "./picker.mjs";
import { openRecipeMaker } from "./recipe-maker.mjs";
import { productRefusal } from "../rules/recipe-maker.mjs";
import { sectionTail } from "../rules/icons.mjs";
import { isScroll } from "../rules/scrolls.mjs";
// A trait that names a creature type or a school, and its picker (D-2533).
import { affixKindOf, affixTypesFromTraits, choicesFor, isChoice, randomValue, typedKindOf, typedTraitsIn, valueOf } from "../rules/typed-traits.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const TEMPLATE = "systems/azeroth-rpg/templates/dialog/forge.hbs";
const PHYSICAL = new Set(["weapon", "armor", "gear"]);
const NAMED = new Set(["epic", "legendary"]);
/** 08 §20 (D-686): a named Rare carries a Signature too, out of its own budget. */
const SIGNED = new Set(["rare", "epic", "legendary"]);

/** Kept as an export: the item sheet and the tests import the formatter from here. */
export { coins };

/**
 * The words behind a config key a summary line names - a condition, one of the
 * two refusal extras, the Bane a Signature cancels, or a Resilience. One
 * lookup rather than four branches at the call site, and a key with no entry
 * comes back as itself rather than as nothing.
 */
function labelForKey(key) {
  return AZEROTH.conditions[key] ?? AZEROTH.refusalExtras[key] ?? AZEROTH.cancellableBanes[key]
    ?? AZEROTH.resiliences[key] ?? key;
}

/**
 * A gate list in words, one string a clause (D-722). `workflows.mjs#gateWords`
 * is the same reading for the refusal notification; this one hands back the
 * list rather than a joined sentence, because the preview prints a clause a
 * line and the notification prints them in one run.
 */
function gateWords(gates) {
  return (gates ?? []).map(g => {
    const label = g?.kind ? AZEROTH.signatureGates[g.kind] ?? null : null;
    if (!label) return null;
    const kind = game.i18n.localize(label);
    return g.value ? game.i18n.format("AZEROTH.Signature.GateValue", { kind, value: g.value }) : kind;
  }).filter(Boolean);
}

export class AzerothForge extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["azeroth", "azeroth-roll-dialog", "azeroth-forge"],
    tag: "form",
    window: { title: "AZEROTH.Forge.Title", resizable: true },
    position: { width: 600, height: "auto" },
    form: { handler: AzerothForge.#onSubmit, submitOnChange: false, closeOnSubmit: false },
    actions: {
      forgeAddSpell: AzerothForge.#onAddSpell,
      // Three doors the lead asked for (2026-09-07): a spell picked in the
      // compendium browser rather than typed, a Signature taken off 08 §20's
      // own named items, and an effect copied from anything the packs hold.
      forgeBrowseSpell: AzerothForge.#onBrowseSpell,
      forgeTakeSignature: AzerothForge.#onTakeSignature,
      forgeBrowseEffect: AzerothForge.#onBrowseEffect,
      forgeRemoveSpell: AzerothForge.#onRemoveSpell,
      forgeAddEffect: AzerothForge.#onAddEffect,
      forgeEditEffect: AzerothForge.#onEditEffect,
      forgeRemoveEffect: AzerothForge.#onRemoveEffect,
      forgeMakeRecipe: AzerothForge.#onMakeRecipe,
      forgeReset: AzerothForge.#onReset
    }
  };

  static PARTS = { body: { template: TEMPLATE } };

  constructor({ item, ...options } = {}) {
    super({ ...options, id: `azeroth-forge-${String(item?.uuid ?? "").replaceAll(".", "-")}` });
    this.item = item;
  }

  /** The form's state between renders. */
  #state = null;
  #affixes = null;
  #spellIndex = null;

  /** @inheritDoc */
  get title() {
    return game.i18n.format("AZEROTH.Forge.TitleFor", { name: this.item.name });
  }

  /** A weapon, a suit or gear, by its owner; never an affix document itself. */
  static forgeable(item) {
    // **A SCROLL IS WRITTEN, NEVER FORGED** (08 §14; D-1436; the architect's review, must-fix
    // 4): `build` rebuilds `system.spells` without the writer's total, and the Epic gate on an
    // item that casts would refuse the save anyway. A GM writes one by dropping a spell on it.
    return Boolean(item) && PHYSICAL.has(item.type) && item.isOwner && !item.getFlag?.("azeroth-rpg", "affix") && !isScroll(item);
  }

  /** The current state (read-only), for the tests and the summary. */
  get state() {
    return this.#state ? foundry.utils.deepClone(this.#state) : null;
  }

  /* -------------------------------------------- */

  #signatures = null;
  #effectIndex = null;
  /** 02 §6's nine, for the class gate a Signature's own sentence may name. */
  #classNames = null;

  async #load() {
    if (!this.#classNames) {
      const pack = game.packs.get("azeroth-rpg.classes");
      this.#classNames = pack ? [...(await pack.getIndex())].map(e => e.name) : [];
    }
    if (!this.#affixes) {
      const pack = game.packs.get("azeroth-rpg.affixes");
      const docs = pack ? await pack.getDocuments() : [];
      this.#affixes = docs.map(affixOf).filter(a => a.kind === "prefix" || a.kind === "suffix");
    }
    if (!this.#signatures) {
      // 08 §20's own Signatures, so a GM can take one the book already wrote
      // instead of composing every one from nothing. Read across the three
      // equipment packs, deduplicated by text.
      //
      // Since D-685 the packs also hold the Classic finds, so this is
      // hundreds of Signatures rather than dozens and a row has to say WHERE
      // it came from: the instance, off the find's own two-part section.
      const seen = new Map();
      for (const id of ["azeroth-rpg.weapons", "azeroth-rpg.armor", "azeroth-rpg.gear"]) {
        const pack = game.packs.get(id);
        if (!pack) continue;
        for (const e of await pack.getIndex({ fields: ["system.signature", "system.signatureEffect", "system.source"] })) {
          const text = String(e.system?.signature ?? "").trim();
          const where = e.system?.source?.document === "Classic" ? sectionTail(e.system?.source?.section) : null;
          // THE DESCRIPTOR TRAVELS WITH THE SENTENCE. Taking one of 08 §20's
          // own Signatures used to copy the words and leave what they DO
          // behind, so Ashbringer's *doubled before Ward* arrived as prose on
          // an item that would never double anything. The hand-reviewed row is
          // better than any re-reading of the same sentence.
          if (text && !seen.has(text)) seen.set(text, { from: e.name, text, where, effect: e.system?.signatureEffect ?? null });
        }
      }
      this.#signatures = [...seen.values()].sort((a, b) => a.from.localeCompare(b.from));
    }
    if (!this.#effectIndex) {
      // Every effect the system holds, to copy: the conditions pack is the
      // whole of A1. `Add effect` made a BLANK one and nothing else, so every
      // effect had to be composed change by change (the lead, 2026-09-07).
      //
      // **THE CONDITIONS PACK IS THE ONLY ONE THAT HOLDS ANY** (D-681-shaped).
      // This used to call `getDocuments()` on talents, weapons, armor and gear
      // as well, on the belief that effects ride on items — a grep over
      // `packs-src` finds not one `effects:` in any of the fifteen packs, so
      // it loaded 2,749 documents to find zero, and 1,755 more since D-685.
      // The conditions pack holds real ActiveEffect documents (`!effects!`),
      // which is the branch below that ever fires.
      const out = [];
      for (const id of ["azeroth-rpg.conditions"]) {
        const pack = game.packs.get(id);
        if (!pack) continue;
        for (const doc of await pack.getDocuments()) {
          if (doc.documentName === "ActiveEffect") { out.push({ uuid: doc.uuid, name: doc.name, img: doc.img, from: null }); continue; }
          for (const fx of doc.effects ?? []) out.push({ uuid: fx.uuid, name: fx.name, img: fx.img, from: doc.name });
        }
      }
      this.#effectIndex = out.sort((a, b) => a.name.localeCompare(b.name));
    }
    if (!this.#spellIndex) {
      const pack = game.packs.get("azeroth-rpg.spells");
      const index = pack ? await pack.getIndex({ fields: ["system.tier"] }) : [];
      this.#spellIndex = index
        .map(e => ({ uuid: `Compendium.azeroth-rpg.spells.Item.${e._id}`, name: e.name, tier: e.system?.tier ?? 1 }))
        .sort((a, b) => a.name.localeCompare(b.name));
    }
  }

  /** The base the item is forged from: the stash of its first forging, else the item as it is. */
  get base() {
    const generated = this.item.getFlag("azeroth-rpg", "generated");
    if (generated?.base?.system) return foundry.utils.deepClone(generated.base);
    // An Enchanter's Signature laid in place (08 §18, D-2167): the item as it was before it, so the
    // Signature the state carries is added once and never on top of itself.
    const enchanted = enchanterForgeState(this.item.toObject(), emptySignature());
    if (enchanted) return enchanted.base;
    return { name: this.item.name, type: this.item.type, system: this.item.system.toObject() };
  }

  /** The state the window opens on: what the item already is. */
  #initialState() {
    const generated = this.item.getFlag("azeroth-rpg", "generated") ?? {};
    const sys = this.item.system;
    const prefixes = Array.isArray(generated.prefixes) ? generated.prefixes : (generated.prefix ? [generated.prefix] : []);
    // An Enchanter's Signature (08 §18, D-2167): its own kind, and its hand-reviewed descriptor kept
    // while the sentence is still the row's.
    const enchanted = enchanterForgeState(this.item.toObject());
    // **WHAT EACH TYPED TRAIT NAMES** (D-2533): the record of the last forging, else what the item's own
    // trait names say now. A typed prefix with neither is given one by `#fillTypes`.
    const chosen = prefixes.map(id => (this.#affixes ?? []).find(a => a.id === id)).filter(Boolean);
    const types = { ...affixTypesFromTraits(chosen, sys.traits ?? []), ...(generated.types ?? {}) };
    const baseTypes = {};
    for (const row of typedTraitsIn(this.base.system?.traits ?? [])) {
      const now = (sys.traits ?? [])[row.index];
      const value = typedKindOf(now) === row.kind ? valueOf(now, row.kind) : row.value;
      if (value) baseTypes[row.index] = value;
    }
    return {
      types,
      baseTypes,
      rarity: sys.rarity ?? "common",
      name: this.item.name,
      prefixes: [...prefixes],
      suffix: generated.suffix ?? null,
      greater: Array.isArray(generated.greater) ? [...generated.greater] : [],
      signatureKind: generated.signatureKind ?? enchanted?.kind ?? (sys.signature ? "alwaysOn" : null),
      // **THE BOX HOLDS PROSE, NOT HTML** (the lead, 2026-09-14). It loaded
      // `sys.signature` verbatim, so opening the Forge on any pack item showed
      // `<p>` and `<strong>` in a plain textarea and taught the GM to type
      // tags. `build` writes the paragraph back on Apply.
      signatureText: proseFromHtml(sys.signature ?? ""),
      // A Signature TAKEN off another item, with the descriptor it came with.
      // Held only while the text is still the text it came with: an edited
      // sentence is the GM's own and is read afresh by `seedSignature`. Kept
      // as PROSE too, so the comparison is prose against prose.
      signatureTaken: enchanted ? { text: proseFromHtml(enchanted.html), effect: enchanted.effect } : null,
      // The phrase guide is SHUT until it is asked for, and stays open once it
      // has been: every `[data-forge]` change re-renders the window, and a
      // panel opened to copy a phrasing out of would otherwise shut itself the
      // moment the box it was opened for was typed in (the creator's shelves,
      // 2026-09-06).
      phrasesOpen: false,
      spells: (sys.spells ?? []).map(s => ({
        uuid: s.uuid, name: s.name, tier: this.#tierOf(s.uuid), dc: s.dc ?? null, max: s.uses?.max ?? 1, per: s.uses?.per ?? null
      })),
      // THE TWO FREE OVERRIDES (D-2184, D-2177): what the item holds now, else what its last forging
      // recorded. Null is *read off the Holds column* and *read off the price*.
      wells: sys.capacity?.wells ?? generated.wells ?? null,
      restore: {
        health: sys.restore?.health ?? generated.restore?.health ?? null,
        mana: sys.restore?.mana ?? generated.restore?.mana ?? null
      }
    };
  }

  /**
   * **A TYPED PREFIX ALWAYS SHOWS A VALUE** (D-2533): one the state does not name yet is drawn at random
   * here, once, so the picker, the name in the summary and what Apply writes are the same value.
   */
  #fillTypes(state = this.#state) {
    if (!state) return;
    state.types ??= {};
    state.baseTypes ??= {};
    for (const id of state.prefixes ?? []) {
      const affix = (this.#affixes ?? []).find(a => a.id === id);
      const kind = affixKindOf(affix);
      if (kind && !isChoice(kind, state.types[affix.name])) state.types[affix.name] = randomValue(kind);
    }
  }

  #tierOf(uuid) {
    return this.#spellIndex?.find(e => e.uuid === uuid)?.tier ?? 1;
  }

  /**
   * The descriptor a taken Signature brought with it, or null.
   *
   * **Only while the sentence is still the one it came with.** The moment the
   * GM edits a word, the hand-reviewed row may no longer describe what the box
   * says, and a descriptor that disagrees with its own prose is worse than
   * none - so the text is read afresh instead.
   */
  #takenEffect(state) {
    const taken = state?.signatureTaken ?? null;
    if (!taken) return null;
    return taken.text === (state.signatureText ?? "") ? taken.effect ?? null : null;
  }

  /** The state as the rule reads it. */
  #proposal(state = this.#state) {
    const byId = id => (id ? this.#affixes.find(a => a.id === id) ?? null : null);
    const base = this.base;
    const effect = this.#takenEffect(state);
    const signature = state.signatureKind
      ? { kind: state.signatureKind, text: state.signatureText ?? "", effect }
      : (state.signatureText ? { kind: "alwaysOn", text: state.signatureText, effect } : null);
    return {
      base,
      rarity: state.rarity,
      prefixes: state.prefixes.map(byId).filter(Boolean),
      suffix: byId(state.suffix),
      greater: [...state.greater],
      // The value each typed trait names (D-2533).
      types: { ...(state.types ?? {}) },
      baseTypes: { ...(state.baseTypes ?? {}) },
      signature,
      spells: state.spells.map(s => ({ ...s })),
      name: state.name,
      // WHAT THE SENTENCE WILL FIRE. `build` seeds the descriptor beside the
      // prose now (D-692), and a class gate needs the roster to read.
      classes: this.#classNames ?? [],
      // The two free overrides, only where they reach (`storageOf`, `provisionOf`); undefined leaves
      // the base alone, so a sword is never handed a slot count.
      wells: storageOf(base) ? state.wells ?? null : undefined,
      restore: provisionOf(base)
        ? { health: state.restore?.health ?? null, mana: state.restore?.mana ?? null }
        : undefined,
      // **THE GM'S FORGE** (D-2188; the lead: *"forge on food - make them optional. The gm can
      // decide"*): a food or a drink may take affixes, a Signature and spells here, and only here.
      forge: true
    };
  }

  /**
   * **THE STORAGE FIELDSET** (the lead: *"configure how many bag slots it provides"*; D-2184): the
   * override, the count the Holds column gives as its placeholder, and what 08 §11's price law says
   * for the count shown, beside the plain fact that the override changes no price. Null where the
   * item holds nothing.
   */
  #storageContext(base, state, price) {
    const held = storageOf(base);
    if (!held) return null;
    const value = state.wells ?? null;
    const shown = Number.isInteger(value) ? value : held.derived;
    const law = lawPriceFor(shown);
    const current = coins(price) || game.i18n.localize("AZEROTH.Forge.NotSold");
    return {
      value: value ?? "",
      derived: held.derived,
      // A store or the Saddlebags give nothing until overridden; the reason is the sheet's own words.
      why: held.derived === 0 && held.reason ? game.i18n.localize(AZEROTH.holderReasons[held.reason] ?? "") : "",
      lawLine: law === null
        ? game.i18n.format("AZEROTH.Forge.Storage.NoLawPrice", { n: shown })
        : game.i18n.format("AZEROTH.Forge.Storage.LawPrice", { n: shown, price: coins(law) }),
      freeLine: game.i18n.format("AZEROTH.Forge.Storage.Free", { price: current })
    };
  }

  /**
   * **THE PROVISION FIELDSET** (the lead: *"Food and drink items should allow these values to be
   * configurable through the forge menu as well"*, *".5, x1, x1.5 etc"*; D-2177, D-2178): base
   * Health and Mana restored, each blank for *read off the price* with the price's own number as
   * its placeholder (read at the rarity being set, D-2546), and a food's quality multiplier in words
   * beside the rarity select. A drink takes no Constitution term, and it says so. Null where the item
   * is not food or drink.
   */
  #provisionContext(base, state) {
    const p = provisionOf(base, state.rarity);
    if (!p) return null;
    const rarity = game.i18n.localize(AZEROTH.rarities[state.rarity] ?? state.rarity);
    return {
      health: p.health ? { value: state.restore?.health ?? "", derived: p.derived.health } : null,
      mana: p.mana ? { value: state.restore?.mana ?? "", derived: p.derived.mana } : null,
      hotMeal: p.kind === "hotMeal",
      inputs: p.health || p.mana,
      quality: p.food
        ? game.i18n.format("AZEROTH.Forge.Provision.Multiplier", { rarity, m: p.multiplier })
        : game.i18n.localize("AZEROTH.Forge.Provision.DrinkNoQuality")
    };
  }

  /* -------------------------------------------- */

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    await this.#load();
    this.#state ??= this.#initialState();
    this.#fillTypes();
    const s = this.#state;
    const base = this.base;
    const proposal = this.#proposal(s);
    const p = plan(proposal);
    const named = NAMED.has(s.rarity);
    const legendary = s.rarity === "legendary";

    const prefixPool = this.#affixes.filter(a => a.kind === "prefix" && canGoOn(a, base, { forge: true }));
    const suffixPool = this.#affixes.filter(a => a.kind === "suffix" && canGoOn(a, base, { forge: true }));
    // WHAT IT WILL GRANT ON THIS ITEM, not what §6's table lists (D-701). The
    // cost is the suffix's own rung and does not move; the rarity says what
    // the rung delivers, so an Epic's *of the Bear* reads `+3 Strength (1)`.
    // `grantAtRarity` is the identity on every other family, so one call
    // serves the prefix rows as well.
    const option = (a, selected) => ({
      id: a.id,
      label: `${a.name} · ${grantAtRarity(a.grants, s.rarity, attributeGradeOf(a))} (${a.cost})`,
      selected
    });

    const chosen = s.prefixes.map(id => this.#affixes.find(a => a.id === id)).filter(Boolean);
    const rows = legendary ? chosen.length + 1 : 1;
    const prefixRows = [];
    for (let i = 0; i < rows; i++) {
      const affix = chosen[i] ?? null;
      const kind = affixKindOf(affix);
      prefixRows.push({
        index: i,
        options: prefixPool.map(a => option(a, a.id === affix?.id)),
        affix,
        greaterAllowed: named && Boolean(affix?.enchantment),
        greater: affix ? s.greater.includes(affix.name) : false,
        // The creature type a Whispering prefix senses, which the GM may change (D-2533).
        typed: kind ? {
          label: game.i18n.localize(`AZEROTH.Forge.TypedTrait.${kind}`),
          options: this.#typedOptions(kind, s.types?.[affix.name])
        } : null
      });
    }
    // And a typed trait the item carries of its own (D-2533): Blindfold of the Illidari's Demon.
    const baseTyped = typedTraitsIn(base.system?.traits ?? []).map(row => ({
      index: row.index,
      label: row.name.replace(/\s*\(.*$/, ""),
      kindLabel: game.i18n.localize(`AZEROTH.Forge.TypedTrait.${row.kind}`),
      options: this.#typedOptions(row.kind, s.baseTypes?.[row.index] ?? row.value)
    }));

    const perOptions = sp => Object.entries(AZEROTH.usesPer ?? {}).map(([value, label]) => ({
      value, label: game.i18n.localize(label), selected: value === sp.per
    }));

    return Object.assign(context, {
      canRecipe: !productRefusal(this.item),
      item: { name: this.item.name, img: this.item.img, type: game.i18n.localize(`TYPES.Item.${this.item.type}`) },
      rarityClass: rarityClass(s.rarity),
      rarities: Object.entries(AZEROTH.rarities).map(([value, label]) => ({
        value, label: game.i18n.localize(label), selected: value === s.rarity
      })),
      named,
      legendary,
      name: named ? (s.name ?? "") : p.name,
      prefixRows,
      baseTyped,
      suffixOptions: suffixPool.map(a => option(a, a.id === s.suffix)),
      signature: {
        allowed: SIGNED.has(s.rarity),
        kinds: Object.entries(SIGNATURE_KINDS).map(([value, k]) => ({
          value, label: game.i18n.localize(k.label), cost: k.cost, selected: value === s.signatureKind
        })),
        kind: s.signatureKind,
        text: s.signatureText ?? "",
        // 08 §20's own and the Classic finds', to take rather than to retype.
        // The instance rides the short line and the search term, so a reader
        // can ask for *Blackrock Depths* among hundreds; the whole line is
        // clipped at the same 90 characters it always was, so the row cannot
        // grow past the box.
        catalogue: (this.#signatures ?? []).map(x => {
          const line = x.where ? `${x.where} · ${x.text}` : x.text;
          return {
            from: x.from, text: x.text, where: x.where ?? null,
            search: `${x.from} ${x.where ?? ""} ${x.text}`.toLowerCase(),
            short: line.length > 90 ? `${line.slice(0, 90).replace(/\s+\S*$/, "")}…` : line
          };
        }),
        catalogueSearch: s.signatureSearch ?? "",
        // WHAT THE SYSTEM READ IN THOSE WORDS (D-692). A GM writing a
        // Signature at the bench had no way at all to tell whether anything
        // would fire: `build` kept the sentence and discarded the kind, so the
        // item came out with prose and an empty descriptor however carefully
        // it was phrased. This is the same `seedSignature` Apply will stamp,
        // over the same text, so what the box says is what the item gets.
        preview: this.#preview(s.signatureText ?? "", this.#takenEffect(s)),
        // AND WHAT IT UNDERSTANDS BEFORE A WORD IS TYPED (the lead,
        // 2026-09-14: *can we add an explanation on the creator to show what
        // trigger words and phrases are possible?*). The preview answers after
        // the fact and says nothing about what COULD be written, so the
        // phrasing had to be guessed at and a wrong guess read as a blank
        // preview. Every row is run through the reader by
        // `rules/signature-phrases.test.mjs`, so the panel cannot go stale.
        phrases: AzerothForge.#phrases(),
        phrasesOpen: Boolean(s.phrasesOpen)
      },
      // Every effect the packs hold, to copy whole (2026-09-07).
      effectCatalogue: (this.#effectIndex ?? []).map(e => ({
        uuid: e.uuid, name: e.name, img: e.img, from: e.from,
        search: `${e.name} ${e.from ?? ""}`.toLowerCase()
      })),
      effectSearch: s.effectSearch ?? "",
      spells: {
        allowed: named,
        rows: s.spells.map((sp, index) => ({
          ...sp, index,
          cost: legendary ? null : spellCost(sp),
          perOptions: perOptions(sp)
        })),
        // Every spell in 07, filtered inside the window as the GM types (D-638).
        options: this.#spellIndex.map(e => ({
          uuid: e.uuid, name: e.name, search: e.name.toLowerCase(),
          line: game.i18n.format("AZEROTH.Picker.Tier", { tier: e.tier })
        })),
        search: s.spellSearch ?? ""
      },
      // The two free overrides (D-2184, D-2177), each drawn only where it reaches.
      storage: this.#storageContext(base, s, p.price),
      provision: this.#provisionContext(base, s),
      effects: this.item.effects.map(e => ({
        id: e.id, name: e.name, img: e.img,
        changes: e.system?.changes?.length ?? 0
      })),
      summary: {
        ok: p.ok,
        reasons: p.reasons,
        notes: p.notes,
        spent: p.spent,
        band: p.band ? `${p.band.lo}–${p.band.hi}` : null,
        price: coins(p.price),
        baseBudget: Number(base.system?.budget) || 0,
        name: p.name
      },
      editable: this.item.isOwner
    });
  }

  /** A typed trait's choices, labelled: 14 §1's creature types or the seven damage schools. */
  #typedOptions(kind, value) {
    const labels = kind === "school" ? AZEROTH.schools : AZEROTH.creatureTypes;
    return choicesFor(kind).map(key => ({ value: key, label: game.i18n.localize(labels?.[key] ?? key), selected: key === value }));
  }

  /**
   * THE PHRASINGS THE READER UNDERSTANDS, grouped for the help panel.
   *
   * `rules/signatures.mjs#SIGNATURE_PHRASES` is the table and its Vitest runs
   * every example below through `seedSignature`, so a row here is a phrase
   * that really fires. This end does nothing but localise and shelve: the
   * groups come out in `SIGNATURE_PHRASE_GROUPS`' fixed order and one with no
   * row is not drawn, so a group emptied upstream leaves no bare heading.
   *
   * Static, because it depends on nothing about the item.
   */
  static #phrases() {
    const rows = group => SIGNATURE_PHRASES.filter(p => p.group === group).map(p => ({
      example: game.i18n.localize("AZEROTH.Forge.Phrases.Example." + p.key),
      reads: game.i18n.localize("AZEROTH.Forge.Phrases.Reads." + p.key)
    }));
    return SIGNATURE_PHRASE_GROUPS
      .map(group => ({ group, label: game.i18n.localize("AZEROTH.Forge.Phrases.Group." + group), rows: rows(group) }))
      .filter(g => g.rows.length);
  }

  /**
   * The seeded descriptor, in words, for the box under the Signature text.
   *
   * It says three things and no more: what KIND the sentence turned out to be,
   * what it is GATED on, and one line for every part that will fire. A preview
   * with no lines is the honest answer that nothing was read - the sentence is
   * still prose on the item sheet, which is where an unread Signature belongs.
   *
   * **AND ONE BLOCK PER GATED SENTENCE** (D-722; the lead, 2026-09-14: a gate
   * covers *only its own sentence*). The top-level `gates` are the trunk's now,
   * so a GM who typed two sentences sees the ungated half's lines bare and the
   * gated half's under its own gate - which is the whole point of the panel,
   * since the confusion that raised this was reading one gate as the item's.
   */
  #preview(text, taken = null) {
    const written = String(text ?? "").trim();
    if (!written) return null;
    // The same answer Apply will stamp: the taken row where one is held, the
    // words read afresh otherwise - and read over THE HTML `build` will store,
    // not over what the box holds, so what the preview says is what the item
    // gets down to the last clause.
    const d = signatureEffectOf({ signatureEffect: taken })
      ?? seedSignature({ name: this.#state?.name ?? this.item.name, text: htmlFromProse(written) }, { classes: this.#classNames ?? [] });
    return {
      fires: hasSignature(d),
      pressable: isPressable(d),
      kindLabel: hasSignature(d) ? AZEROTH.signatureKinds[d.kind] ?? null : null,
      reason: !hasSignature(d) && d.reason ? AZEROTH.signatureReasons[d.reason] ?? null : null,
      gates: gateWords(d.gates),
      // THE BUTTON'S OWN GATE, where the sentence that presses is not the
      // sentence the trunk is gated on (D-722). Empty otherwise: `pressGates`
      // falls back to the trunk's list, which the line above already prints.
      pressGates: (d.useGates ?? []).length ? gateWords(d.useGates) : [],
      // **THE BRANCHES ARE IN HERE TOO** (D-722). `signatureSummary` opens each
      // gated sentence with a `GatedBy` line and then says what that sentence
      // does, so the preview needs no second shape and a family added to the
      // summariser reaches a branch and the trunk at once.
      lines: signatureSummary(d).map(line => this.#line(line))
    };
  }

  /**
   * One summary line, localised. A key INSIDE a line is localised before the
   * sentence is built, so the window never prints a raw config key at a player
   * (D-608's own rule).
   */
  #line(line) {
    return game.i18n.format(`AZEROTH.Signature.Summary.${line.code}`, {
      ...line.params,
      ...(line.params.type ? { type: game.i18n.localize(AZEROTH.damageTypes[line.params.type] ?? line.params.type) } : {}),
      ...(line.params.school ? { school: game.i18n.localize(AZEROTH.schools[line.params.school] ?? line.params.school) } : {}),
      ...(line.params.attribute ? { attribute: game.i18n.localize(AZEROTH.abilities[line.params.attribute] ?? line.params.attribute) } : {}),
      ...(line.params.skill ? { skill: game.i18n.localize(AZEROTH.skills[line.params.skill] ?? line.params.skill) } : {}),
      ...(line.params.track ? { track: game.i18n.localize(AZEROTH.corruptionTracks[line.params.track] ?? line.params.track) } : {}),
      ...(line.params.pool ? { pool: game.i18n.localize(AZEROTH.poolTypes[line.params.pool] ?? line.params.pool) } : {}),
      ...(line.params.per ? { per: game.i18n.localize(AZEROTH.usesPer[line.params.per] ?? line.params.per) } : {}),
      ...(line.params.key ? { key: game.i18n.localize(labelForKey(line.params.key)) } : {}),
      // A `GatedBy` line carries its clauses as they are stored, because this
      // module is pure and `AZEROTH.signatureGates` is a table of lang keys.
      ...(line.params.gates ? { gates: gateWords(line.params.gates).join(" · ") } : {})
    });
  }

  /** @inheritDoc */
  _onRender(context, options) {
    super._onRender(context, options);
    for (const el of this.element.querySelectorAll("[data-forge]")) {
      el.addEventListener("change", () => {
        this.#readForm();
        this.render();
      });
    }
    bindPickers(this.element);
    // The phrase guide's own state, recorded and NEVER re-rendered on: the
    // `<details>` toggles itself, and a render here would fight the click that
    // opened it. The creator's shelves are the same shape (2026-09-06).
    const phrases = this.element.querySelector("details.azeroth-forge-phrases");
    phrases?.addEventListener("toggle", () => {
      if (this.#state) this.#state.phrasesOpen = phrases.open;
    });
  }

  /** Read the form into the state. Fields absent from the form keep their value. */
  #readForm() {
    const form = this.element;
    const s = this.#state;
    if (!form || !s) return;
    const el = name => form.elements?.[name] ?? null;
    if (el("rarity")) s.rarity = el("rarity").value;
    if (NAMED.has(s.rarity) && el("name")) s.name = el("name").value.trim() || s.name;
    const prefixes = [];
    for (const select of form.querySelectorAll("select[name^=prefix-]")) if (select.value) prefixes.push(select.value);
    s.prefixes = [...new Set(prefixes)];
    if (el("suffix")) s.suffix = el("suffix").value || null;
    if (el("spellSearch")) s.spellSearch = el("spellSearch").value;
    const greater = [];
    for (const box of form.querySelectorAll("input[name^=greater-]")) if (box.checked) greater.push(box.dataset.affixName);
    s.greater = greater;
    // The value each typed trait names (D-2533). A blank on the item's own trait keeps it as printed.
    s.types ??= {};
    for (const select of form.querySelectorAll("select[name^=type-]")) if (select.value) s.types[select.dataset.affixName] = select.value;
    s.baseTypes ??= {};
    for (const select of form.querySelectorAll("select[name^=basetype-]")) {
      const index = select.dataset.traitIndex;
      if (select.value) s.baseTypes[index] = select.value;
      else delete s.baseTypes[index];
    }
    if (el("signatureKind")) s.signatureKind = el("signatureKind").value || null;
    if (el("signatureText")) s.signatureText = el("signatureText").value;
    if (el("signatureSearch")) s.signatureSearch = el("signatureSearch").value;
    if (el("effectSearch")) s.effectSearch = el("effectSearch").value;
    // The two free overrides (D-2184, D-2177): blank is null, anything else a number `plan` judges
    // and refuses in words where it is not whole or not in range.
    const numberOrNull = input => {
      const raw = String(input?.value ?? "").trim();
      return raw === "" ? null : Number(raw);
    };
    if (el("wells")) s.wells = numberOrNull(el("wells"));
    if (el("restoreHealth") || el("restoreMana")) {
      s.restore = {
        health: el("restoreHealth") ? numberOrNull(el("restoreHealth")) : s.restore?.health ?? null,
        mana: el("restoreMana") ? numberOrNull(el("restoreMana")) : s.restore?.mana ?? null
      };
    }
    s.spells = s.spells.map((sp, i) => {
      const dc = el(`spell-dc-${i}`);
      const max = el(`spell-max-${i}`);
      const per = el(`spell-per-${i}`);
      return {
        ...sp,
        dc: dc ? (dc.value === "" ? null : Number(dc.value)) : sp.dc,
        max: max ? Math.max(0, Number(max.value) || 0) : sp.max,
        per: per ? (per.value || null) : sp.per
      };
    });
  }

  /* -------------------------------------------- */

  /**
   * Apply the state to the item. A partial `state` replaces what it names
   * (the tests drive the window this way); the form is read otherwise.
   * Resolves the plan, ok or not.
   */
  async apply(state = null) {
    await this.#load();
    this.#state ??= this.#initialState();
    if (state) this.#state = { ...this.#state, ...foundry.utils.deepClone(state) };
    this.#fillTypes();
    const proposal = this.#proposal();
    const p = plan(proposal);
    if (!p.ok) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.Forge.Refused", { reasons: p.reasons.join("; ") }));
      if (this.rendered) await this.render();
      return p;
    }
    const made = build(proposal);
    // What the item is doing right now is not the base's business.
    const current = this.item.system;
    // The GM's `bagSlotsEach` is the GM's, not the base's: a forge keeps it.
    for (const key of ["equipped", "offHand", "quantity", "bagSlotsEach"]) {
      if (key in made.system && current[key] !== undefined) made.system[key] = current[key];
    }
    const s = this.#state;
    await this.item.update({
      name: made.name,
      system: made.system,
      "flags.azeroth-rpg.grants": made.grants,
      "flags.azeroth-rpg.generated": {
        base: proposal.base,
        prefixes: [...s.prefixes],
        prefix: s.prefixes[0] ?? null,
        suffix: s.suffix,
        greater: [...s.greater],
        signatureKind: s.signatureKind,
        rarity: s.rarity,
        // The value each typed prefix names (D-2533), so a later rebuild keeps it.
        types: made.types ?? {},
        // Recorded so the window reopens on them; Reset writes the base back, which holds neither.
        wells: proposal.wells ?? null,
        restore: proposal.restore ?? null
      }
    });
    ui.notifications?.info(game.i18n.format("AZEROTH.Forge.Applied", { name: made.name }));
    if (this.rendered) await this.render();
    return p;
  }

  static async #onSubmit() {
    this.#readForm();
    return this.apply();
  }

  /** A picker row names its spell by uuid; the typed term is the fallback for a call with no row. */
  static async #onAddSpell(event, target) {
    this.#readForm();
    const input = this.element.querySelector("input[name=spellSearch]");
    const wanted = (input?.value ?? "").trim().toLowerCase();
    const uuid = target?.dataset?.uuid;
    const entry = (uuid ? this.#spellIndex.find(e => e.uuid === uuid) : null)
      ?? this.#spellIndex.find(e => e.name.toLowerCase() === wanted)
      ?? (wanted.length > 2 ? this.#spellIndex.find(e => e.name.toLowerCase().startsWith(wanted)) : null);
    if (!entry) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.Forge.NoSpell", { name: input?.value ?? "" }));
      return;
    }
    this.#state.spells.push({
      uuid: entry.uuid, name: entry.name, tier: entry.tier, dc: null, max: 1,
      // 08 §20 prices a tier 1 once per Short Rest and a tier 2 once per Long Rest.
      per: entry.tier >= 2 ? "long" : "short"
    });
    this.render();
  }

  static async #onRemoveSpell(event, target) {
    this.#readForm();
    this.#state.spells.splice(Number(target.dataset.index), 1);
    this.render();
  }

  /**
   * Pick a spell in the compendium browser (D-645's pick mode).
   *
   * The typed picker stays beside it: it is faster once you know the name,
   * and the browser is what you want when you do not.
   */
  static async #onBrowseSpell() {
    this.#readForm();
    return game.system.azeroth.browser.browse({
      category: "spells",
      pick: {
        title: game.i18n.localize("AZEROTH.Forge.PickSpell"),
        onPick: async doc => {
          this.#state.spells.push({ uuid: doc.uuid, name: doc.name, tier: doc.system?.tier ?? 1, dc: null, value: 0, max: 0, per: null });
          await this.render();
        }
      }
    });
  }

  /**
   * Take one of 08 §20's own Signatures into the text box, WITH WHAT IT DOES.
   *
   * The descriptor rides along and Apply stamps it, so a GM who takes
   * Ashbringer's sentence gets Ashbringer's doubling rather than a re-reading
   * of the same words - which would lose every shape 08 §20 states in words
   * rather than in digits.
   */
  static async #onTakeSignature(event, target) {
    this.#readForm();
    const row = (this.#signatures ?? [])[Number(target.dataset.index)] ?? null;
    if (!row?.text) return;
    // The catalogue holds the pack's HTML; the box holds prose. BOTH halves
    // take the prose, or `#takenEffect`'s equality would compare the pack's
    // `<p>…</p>` against what the box shows and drop the hand-reviewed
    // descriptor the moment it was taken.
    const prose = proseFromHtml(row.text);
    this.#state.signatureText = prose;
    this.#state.signatureTaken = { text: prose, effect: row.effect ?? null };
    this.#state.signatureKind ??= "alwaysOn";
    return this.render();
  }

  /**
   * Copy an effect the system already holds onto this item.
   *
   * The changes come with it, so a GM adds *Slowed* rather than composing it;
   * `Add effect` still makes a blank one for anything the packs have not
   * already written.
   */
  static async #onBrowseEffect(event, target) {
    this.#readForm();
    const source = await fromUuid(target.dataset.uuid);
    if (!source) return;
    const data = source.toObject();
    delete data._id;
    await this.item.createEmbeddedDocuments("ActiveEffect", [{
      ...data, transfer: true, origin: this.item.uuid, disabled: false
    }]);
    return this.render();
  }

  static async #onAddEffect() {
    this.#readForm();
    const [effect] = await this.item.createEmbeddedDocuments("ActiveEffect", [{
      name: this.item.name, img: this.item.img, transfer: true, origin: this.item.uuid
    }]);
    effect?.sheet?.render({ force: true });
    this.render();
  }

  static async #onEditEffect(event, target) {
    this.item.effects.get(target.dataset.effectId)?.sheet?.render({ force: true });
  }

  static async #onRemoveEffect(event, target) {
    this.#readForm();
    await this.item.deleteEmbeddedDocuments("ActiveEffect", [target.dataset.effectId]);
    this.render();
  }

  /** Make a recipe for the item as it stands: what is not applied yet is not in it. */
  static async #onMakeRecipe() { return openRecipeMaker(this.item); }

  /** Back to the base: the name, the numbers, no grants, no stash. */
  static async #onReset() {
    const base = this.base;
    await this.item.update({
      name: base.name,
      system: base.system,
      // v14's deletion operator: the `-=` key is deprecated, and a deprecation warning fails the smoke run.
      "flags.azeroth-rpg.generated": foundry.data.operators.ForcedDeletion.create(),
      "flags.azeroth-rpg.grants": foundry.data.operators.ForcedDeletion.create()
    });
    this.#state = null;
    ui.notifications?.info(game.i18n.format("AZEROTH.Forge.ResetDone", { name: base.name }));
    this.render();
  }
}
