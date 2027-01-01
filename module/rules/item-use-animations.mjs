/**
 * **EVERY ITEM AND CONSUMABLE USE THAT HAS SOMETHING TO SEE, AS DATA** (Phase 13 of the Epic riders and items
 * plan; the lead: *"Epic riders and all item/consumable uses must be automated ... and animated if relevant"*).
 *
 * Pure: no Foundry import. It holds four things, in the shapes the animation law already reads (D-723 to D-730):
 *
 *  - **the rows** (`ITEM_ANIMATIONS`), spread into `animation-table.mjs#FEATURE_ANIMATIONS`. A drink, a meal, a
 *    coating, a thrown explosive, a cure, each Device's mode and each Epic provision rider has a cue; every
 *    carrier a thing lays that is a state the board can show has a loop on its holder.
 *  - **the readers** that turn what a door WROTE into a record: `itemCardCue` (a card's flags), `itemCueRecords`
 *    (an actor update's option), `deviceGuardFallRecords` (a Dragonling's token delete). Nothing is inferred from
 *    what is selected now: the source token, the target, the Region's shape and the outcome were written where the
 *    action happened.
 *  - **the stamps** a door writes (`itemUseCardRecord`, `carrierItemUse`, `deviceRowKey`), so the writer and the
 *    reader agree on one vocabulary.
 *  - **the named skips** (`ITEM_NO_ROW`), each with its reason, under a ceiling that may only fall.
 *
 * A picture that lies on the ground plays under the tokens and a brief flash plays over them (D-2211): the
 * SnowMaster's cone and the Dragon Gun's flames are `below`, the Mortar's and the dispenser's blasts flash over.
 * Jinker's pack is never named here (D-727): its assets enter only through the lead's pick.
 */

/** An effect step. */
const fx = (asset, options = {}) => Object.freeze({ kind: "effect", asset, ...options });
/** A sound step. */
const snd = (asset, options = {}) => Object.freeze({ kind: "sound", asset, ...options });
/** A cue; a cue naming a `state` answers only a record that carries it. */
const cue = (trigger, steps, { state = null } = {}) => Object.freeze({ trigger, steps: Object.freeze(steps), ...(state ? { state } : {}) });
/** A loop; an `effect` loop names the state it follows. */
const loop = (binding, layers, { state = null } = {}) => Object.freeze({ binding, layers: Object.freeze(layers), ...(state ? { state } : {}) });
/** A strike recipe, `animation-table.mjs#strike`'s shape. */
const strike = ({ swing, impact = null, standIn = null }) => Object.freeze({
  swing: Object.freeze(swing), ...(impact ? { impact: Object.freeze(impact) } : {}), ...(standIn ? { standIn } : {})
});

/* ------------------------------------------------------------------ */
/*  The vocabulary the doors write                                     */
/* ------------------------------------------------------------------ */

/** The carrier flag a consumable's effect wears (`{key, look}`), written by `workflows.useGear` and its siblings. */
export const ITEM_USE_FLAG = "itemUse";
/** The operation option an actor update carries for a use that posts no card (an ordinary drink, a rider's Fatigue). */
export const ITEM_CUE_OPTION = "azerothItemCue";
/** The operation option a Dragonling's token delete carries (`effects/gear-devices.mjs#collapseGuard`). */
export const ITEM_GUARD_FALL_OPTION = "azerothDeviceGuardFall";

/** The flags this file reads, by the names their owners give them (held equal to theirs by the Vitest). */
export const READ_FLAGS = Object.freeze({
  rider: "provisionRider",
  special: "specialEquipment",
  deflector: "gearDeviceWard",
  shrink: "gearDeviceShrink",
  dispenser: "gearDeviceDispenser",
  affliction: "affliction",
  device: "gearDevice"
});

/** How a thing is taken: drunk, eaten, put on, put on a blade, thrown. */
export const CONSUME_STATES = Object.freeze(["drink", "eat"]);

/** The looks a consumable's carrier stands in (`carrierItemUse`), each a loop on the holder. */
export const CARRIER_LOOKS = Object.freeze(["buff", "ward", "sight", "immune", "boon", "power", "regen", "temp"]);

/** A rider kind (`rules/provision-riders.mjs#RIDER_KINDS`) and what plays for it. */
export const RIDER_CUES = Object.freeze({
  tempHealth: "effect", ward: "effect", spellpower: "effect", boon: "effect", nextSpell: "effect", fatigue: "use"
});
/** The rider kinds whose carrier stands as a loop (MY READING: a lasting number on the holder; a one-shot discount does not). */
export const RIDER_LOOPS = Object.freeze(["tempHealth", "ward", "spellpower", "boon"]);

/** A special-equipment state drink's two states (`rules/special-equipment.mjs#stateEntryOf`). */
export const SPECIAL_STATES = Object.freeze(["invisible", "petrified"]);

/** A Deflector's school, as the state word its card and its carrier carry. */
export function deflectorState(school) {
  return school === "fire" ? "fire" : school === "frost" ? "frost" : "ward";
}

/** The state names `rules/animation-records.mjs#stateEntriesOf` files a carrier under (their slug is the row key). */
export const ITEM_STATE_NAMES = Object.freeze({
  "item-elixir": "Item elixir",
  "item-draught": "Item draught",
  "item-rider": "Item rider",
  "item-state": "Item state",
  "item-poison": "Item poison",
  "item-deflector": "Item deflector",
  "item-gnomish-shrink-ray": "Item gnomish shrink ray",
  "item-goblin-bomb-dispenser": "Item goblin bomb dispenser"
});

/* ------------------------------------------------------------------ */
/*  The stamps                                                         */
/* ------------------------------------------------------------------ */

/** Whether a thing is eaten rather than drunk: 08 §12's food shelves, and a cooked meal. */
export function consumeState(use = {}, provision = null) {
  return use?.kind === "meal" || provision === "food" || provision === "hotMeal" ? "eat" : "drink";
}

/**
 * **WHAT A `useGear` CARD RECORDS OF ITS USE**, for the animation layer: the row key and the states its cues answer.
 * Null for a use that plays nothing from this card (a Manual's XP; a remedy, a Device and a special thing post their
 * own cards).
 *
 * @param {{use: object, provision?: string|null}} o
 * @returns {{key: string, states: string[]}|null}
 */
export function itemUseCardRecord({ use = null, provision = null } = {}) {
  const kind = use?.kind ?? null;
  const how = consumeState(use, provision);
  switch (kind) {
    case "restore": {
      const key = Number(use.heal?.health) > 0 ? "item-restore-health" : Number(use.heal?.mana) > 0 ? "item-restore-mana" : "item-restore";
      return { key, states: [how] };
    }
    case "elixir": return { key: "item-elixir", states: [how] };
    case "draught": return { key: "item-draught", states: [how] };
    case "meal": return { key: "item-meal", states: [how] };
    case "dressing": return { key: "item-dressing", states: ["apply"] };
    case "coating": return { key: "item-coating", states: ["oil"] };
    case "poison": return { key: "item-coating", states: ["poison"] };
    case "explosive": return { key: "item-explosive", states: ["throw"] };
    // A recipe is learned at its own door, whose card is `recipeLearned` (`itemCardCue`).
    case "recipe": return { key: "item-recipe", states: [] };
    default: return null;
  }
}

/**
 * **THE LOOK A CONSUMABLE'S CARRIER STANDS IN** (`ITEM_USE_FLAG`'s value): the row by the use's kind (a draught's
 * own, every other kind the elixir's), and the look by what the carrier holds - a Ward, a sense, an immunity, a
 * Boon, else a plain buff. `look` may be named outright (the Supreme Power, a regeneration, a Flask's temporary
 * Health).
 */
export function carrierItemUse(use = {}, { look = null, ward = false, sight = false, immune = false, boon = false } = {}) {
  const key = use?.kind === "draught" ? "item-draught" : "item-elixir";
  const chosen = look && CARRIER_LOOKS.includes(look) ? look
    : ward ? "ward" : sight ? "sight" : immune ? "immune" : boon ? "boon" : "buff";
  return Object.freeze({ key, look: chosen });
}

/** A utility draught's kind (`rules/utility-draughts.mjs#utilityDraught`) as a carrier look, or null where its carrier is fiction. */
export function utilityLook(kind) {
  return kind === "darkvision" ? "sight" : kind === "demonslaying" ? "boon" : kind === "fallProtection" ? "buff" : null;
}

/**
 * The token a use plays at, off the actor as a record keeps one: a token's own actor's token, else its first
 * active token. Plain reads only, so a door with no token (or a test's stub) cues nothing.
 */
export function actorTokenRef(actor) {
  const own = actor?.isToken ? (actor.token ?? null) : null;
  const doc = own ?? (typeof actor?.getActiveTokens === "function" ? actor.getActiveTokens(false, true)?.[0] ?? null : null);
  const id = doc?.id ?? null;
  return typeof id === "string" && id ? { sceneId: doc.parent?.id ?? null, tokenId: id } : null;
}

/** The row a Device's card plays, by its identifier and its mode. */
export function deviceRowKey(identifier, mode) {
  const id = typeof identifier === "string" ? identifier : "";
  if (mode === "ward") return "item-deflector";
  if (mode === "cure") return "item-recombobulator";
  if (mode === "guard") return "item-dragonling";
  if (mode === "drop") return "item-goblin-bomb-dispenser";
  if (mode === "setUp") return "item-goblin-mortar";
  if (mode === "mend") return "item-field-repair-bot";
  return id ? `item-${id}` : null;
}

/** The strike row a Device's ray draws, or null where the ray plays its weapon's own form (the Net-o-Matic's net). */
export function deviceStrikeKey(identifier) {
  return Object.hasOwn(ITEM_ANIMATIONS_BASE, `item-${identifier}`) && ITEM_ANIMATIONS_BASE[`item-${identifier}`].strike
    ? `item-${identifier}` : null;
}

/**
 * **WHERE A DEVICE'S AREA LAY**, in the shape `animation/records.mjs#shapeOf` writes and the law reads
 * (`region.shape`): one of a Region's own shapes, copied before the Region is deleted.
 */
export function regionShapeRecord(shape) {
  if (!shape?.type) return null;
  const n = v => (Number.isFinite(Number(v)) ? Number(v) : null);
  const out = { type: shape.type, x: n(shape.x), y: n(shape.y) };
  if (shape.type === "circle") out.radius = n(shape.radius);
  else if (shape.type === "cone") { out.radius = n(shape.radius); out.angle = n(shape.angle); out.rotation = n(shape.rotation) ?? 0; }
  else if (shape.type === "line") { out.length = n(shape.length); out.width = n(shape.width); out.rotation = n(shape.rotation) ?? 0; }
  else return null;
  return out.x === null || out.y === null ? null : out;
}

/* ------------------------------------------------------------------ */
/*  The readers                                                        */
/* ------------------------------------------------------------------ */

const ref = r => (r && typeof r.tokenId === "string" && r.tokenId ? { sceneId: typeof r.sceneId === "string" ? r.sceneId : null, tokenId: r.tokenId } : null);
const text = v => (typeof v === "string" && v ? v : null);
const words = v => (Array.isArray(v) ? v.filter(s => typeof s === "string" && s) : []);

/**
 * A special thing's way of being used, off its table row (`rules/special-equipment.mjs#SPECIAL_EQUIPMENT`): the
 * foods eaten, the worn things that have a Use, the Demonic Rune; everything else, the state drinks among them, is
 * drunk. `item-use-animations.test.mjs` holds the lists to the table.
 */
export const SPECIAL_FOODS = Object.freeze(["savory-deviate-delight", "dragonbreath-chili", "runn-tum-tuber-surprise"]);
export const SPECIAL_WORN = Object.freeze(["spider-belt", "gauntlets-of-the-sea", "luffa"]);

/** The state a special thing's card plays: eaten, worn, a rune, or drunk. */
export function specialState(key) {
  if (SPECIAL_FOODS.includes(key)) return "eat";
  if (SPECIAL_WORN.includes(key)) return "worn";
  if (key === "demonic-rune") return "rune";
  return "drink";
}

/**
 * **THE CUE ONE CARD'S FLAGS IMPLY**, or null: `{key, trigger, states, source?, targets?, sourceUuid?, targetUuids?,
 * region?}`. `source` and `targets` are token refs the door wrote; `sourceUuid` and `targetUuids` are actors the
 * reader resolves to their token. A card it does not know answers null and plays nothing.
 *
 * @param {object} flags  a card's `flags["azeroth-rpg"]`
 * @param {{id?: string}} [o]  the card's id, which names a Device's area as a Region's id would
 */
export function itemCardCue(flags = {}, { id = null } = {}) {
  const kind = flags?.kind ?? null;
  // A `useGear` card: its own record, or an Antivenom's cure.
  if (kind === "gear") {
    if (flags.antivenom && typeof flags.antivenom === "object") return { key: "item-cure", trigger: "use", states: ["drink"], sourceUuid: text(flags.cueActor) };
    const rec = flags.itemUse;
    if (!rec || typeof rec !== "object" || !text(rec.key) || !Object.hasOwn(ITEM_ANIMATIONS_BASE, rec.key)) return null;
    return { key: rec.key, trigger: "use", states: words(rec.states), source: ref(rec.source), sourceUuid: text(rec.sourceUuid),
      targets: (Array.isArray(flags.targets) ? flags.targets : []).map(ref).filter(Boolean) };
  }
  // A remedy's cure card (`effects/cures.mjs#cureRemedy`): only where it ended something.
  if (kind === "cure") {
    const c = flags.cure;
    if (!c || !text(c.remedy) || !(Array.isArray(c.ended) && c.ended.length)) return null;
    return { key: "item-cure", trigger: "use", states: ["apply"], targetUuids: [c.target].filter(text) };
  }
  // A Healer's Kit that stabilised a creature (`effects/healer-kit.mjs`).
  if (kind === "healerKit") return text(flags.targetUuid) ? { key: "item-dressing", trigger: "use", states: ["kit"], targetUuids: [flags.targetUuid] } : null;
  // A special thing's card (`effects/special-equipment.mjs`).
  if (kind === "specialEquipment") return text(flags.key) ? { key: "item-special", trigger: "use", states: [specialState(flags.key)], sourceUuid: text(flags.cueActor) } : null;
  // A recipe learned (`dice/profession-workflows.mjs#learnRecipe`).
  if (kind === "recipeLearned") return { key: "item-recipe", trigger: "use", states: [], sourceUuid: text(flags.cueActor) };
  // A Device's card: the tick card every mode posts, and the Salt Shaker's Test card.
  const d = flags[READ_FLAGS.device];
  if (!d || typeof d !== "object") return null;
  if (kind === "areaTest") {
    return d.mode === "test" ? { key: deviceRowKey(d.key, "test"), trigger: "use", states: [], source: null, sourceUuid: text(d.actorUuid),
      targets: [ref(d)].filter(Boolean) } : null;
  }
  if (kind !== "tick") return null;
  const at = ref(d);
  switch (d.mode) {
    case "attack":
      // The ray's own card is an attack card, drawn by its strike; only the Death Ray's 1 damage to its user posts here.
      // The record's token is the TARGET's (`gear-devices.mjs#useRay`), so the recoil reads the user's actor.
      return d.self === true ? { key: deviceRowKey(d.key, "attack"), trigger: "use", states: ["recoil"], source: null, sourceUuid: text(d.actorUuid) } : null;
    case "area":
    case "drop": {
      const shape = regionShapeRecord(d.shape);
      if (!shape || !id) return null;
      return { key: deviceRowKey(d.key, d.mode), trigger: "region", states: [], source: at, sourceUuid: text(d.actorUuid),
        region: { id, sceneId: text(d.sceneId), shape } };
    }
    case "remote": {
      const point = d.cue;
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || !id) return null;
      const radius = Number(point.radius) > 0 ? Number(point.radius) : 50;
      return { key: deviceRowKey(d.key, "remote"), trigger: "region", states: [], source: at, sourceUuid: text(d.actorUuid),
        region: { id, sceneId: text(d.sceneId), shape: { type: "circle", x: point.x, y: point.y, radius } } };
    }
    case "setUp": return { key: deviceRowKey(d.key, "setUp"), trigger: "use", states: ["setUp"], source: at, sourceUuid: text(d.actorUuid) };
    case "ward": return { key: deviceRowKey(d.key, "ward"), trigger: "use", states: [deflectorState(d.school)], source: at, sourceUuid: text(d.actorUuid) };
    case "cure": return { key: deviceRowKey(d.key, "cure"), trigger: "use", states: [], source: at, sourceUuid: text(d.actorUuid),
      targets: [ref({ sceneId: d.targetSceneId, tokenId: d.targetTokenId })].filter(Boolean), targetUuids: [d.target].filter(text) };
    case "cloak": return { key: deviceRowKey(d.key, "cloak"), trigger: "use", states: [], source: at, sourceUuid: text(d.actorUuid) };
    case "whenStruck":
      return d.landed === true ? { key: deviceRowKey(d.key, "whenStruck"), trigger: "use", states: [], source: at, sourceUuid: text(d.holderUuid),
        targetUuids: [d.attackerUuid].filter(text) } : null;
    case "guard":
      return { key: deviceRowKey(d.key, "guard"), trigger: "use", states: ["made"], source: at, sourceUuid: text(d.actorUuid),
        targets: [ref({ sceneId: d.sceneId, tokenId: d.creatureTokenId })].filter(Boolean), targetUuids: [d.creatureUuid].filter(text) };
    case "mend": return { key: deviceRowKey(d.key, "mend"), trigger: "use", states: [], source: at, sourceUuid: text(d.actorUuid) };
    default: return null;
  }
}

/** An item cue an actor update carries (`ITEM_CUE_OPTION`), cleaned: `{key, states, sceneId, tokenId}` or null. */
export function cleanItemCue(raw) {
  if (!raw || typeof raw !== "object") return null;
  const key = text(raw.key);
  const at = ref(raw);
  if (!key || !Object.hasOwn(ITEM_ANIMATIONS_BASE, key) || !at) return null;
  return { key, states: words(raw.states), sceneId: at.sceneId, tokenId: at.tokenId };
}

/** The `use` record an actor update's item cue implies, in `animation/records.mjs#featureRecord`'s shape. */
export function itemCueRecords(options = {}) {
  const c = cleanItemCue(options?.[ITEM_CUE_OPTION] ?? null);
  if (!c) return [];
  return [{
    trigger: "use", kind: "feature", contentVisible: true, sceneId: c.sceneId, identifier: c.key, casting: false, success: true,
    area: null, source: { sceneId: c.sceneId, tokenId: c.tokenId }, targets: [], steps: [], risen: [], hold: null, states: c.states
  }];
}

/**
 * **A DRAGONLING TAKEN OFF THE BOARD** (its hour, its user's Long Rest, a Dismiss, a second Use): the token's own
 * place, read off the token being deleted where the delete carries `ITEM_GUARD_FALL_OPTION`. A hidden token is
 * never drawn for a reader who could not see it (`hidden`).
 *
 * @param {{id?: string, x?: number, y?: number, width?: number, height?: number, hidden?: boolean, parent?: object}} token
 * @param {object} options  the `deleteToken` hook's operation options
 * @param {{gm?: boolean}} [o]
 */
export function deviceGuardFallRecords(token, options = {}, { gm = false } = {}) {
  if (!options?.[ITEM_GUARD_FALL_OPTION] || !token?.id) return [];
  if (token.hidden === true && !gm) return [];
  const size = Number(token.parent?.grid?.size) || 100;
  const w = (Number(token.width) || 1) * size;
  const h = (Number(token.height) || 1) * size;
  if (!Number.isFinite(Number(token.x)) || !Number.isFinite(Number(token.y))) return [];
  const sceneId = token.parent?.id ?? null;
  return [{
    trigger: "use", kind: "feature", contentVisible: true, sceneId, identifier: "item-dragonling", casting: false, success: true,
    area: null, source: null, targets: [], steps: [], risen: [], hold: null, states: ["collapse"],
    corpse: { sceneId, tokenId: token.id, x: Number(token.x) + w / 2, y: Number(token.y) + h / 2, width: w }
  }];
}

/* ------------------------------------------------------------------ */
/*  The rows                                                           */
/* ------------------------------------------------------------------ */

const DRINK = "psfx.consumables.potions-vials.drink-liquid.002";
const CORK = "psfx.consumables.potions-vials.cork-bottle.002";
const SIP = "psfx.consumables.food-and-drink.consume.drink.sip.polite.001";
const BITE = "psfx.consumables.food-and-drink.consume.food.bite.soft.001";
const CURE = "psfx.1st-level-spells.cure-wounds.v1.001";
const BLESS = "psfx.1st-level-spells.bless.v1.001";
const BOON = "psfx.conditions.boon.002.01";
const SHIELD = "psfx.1st-level-spells.shield-spell.intro.v1.003";
const CAST = "psfx.casting.generic.001";
const ZAP = "psfx.cantrips.shocking-grasp.v1.002";
const BEAM = "psfx.ranged-magic.generic.beam.001";
const BOOM = "psfx.3rd-level-spells.fireball.v1.001.explosion";
const BLUNT = "psfx.impacts.bludgeoning.v1";
const COLD = "psfx.impacts.magicaleffects.cold";
const MEND = "psfx.cantrips.mending.v1.001.with-cast";
const POISON = "psfx.cantrips.poison-spray.v1";

/**
 * A thing drunk or eaten: the picture on the user, with the cork and the swallow, or the bite. A sound follows the
 * picture it sits beside and is dropped where none drew before it (D-728), so the picture comes first.
 */
function consumed(picture, { scale = 0.85, filter = null } = {}) {
  const at = fx(picture, { place: "source", scale, delay: 250, ...(filter ? { filter } : {}) });
  return [
    cue("use", [at, snd(CORK, { volume: 0.35 }), snd(DRINK, { volume: 0.5, delay: 250 })], { state: "drink" }),
    cue("use", [at, snd(BITE, { volume: 0.55 })], { state: "eat" })
  ];
}

/** The loops a consumable's carrier stands in, one a look. */
const CARRIER_LOOPS = Object.freeze([
  loop("effect", [fx("jb2a.condition.boon.01.005.green", { place: "holder", scale: 1.1, opacity: 0.45 })], { state: "buff" }),
  loop("effect", [fx("jb2a.shield.01.loop.blue", { place: "holder", scale: 1.2, opacity: 0.4 })], { state: "ward" }),
  loop("effect", [fx("jb2a.detect_magic.circle.blue", { place: "holder", scale: 1.3, opacity: 0.35 })], { state: "sight" }),
  loop("effect", [fx("jb2a.aura_themed.01.orbit.loop.metal.01.grey", { place: "holder", scale: 1, opacity: 0.5 })], { state: "immune" }),
  loop("effect", [fx("jb2a.condition.boon.01.012.green", { place: "holder", scale: 1.1, opacity: 0.45, filter: "STAR_Y" })], { state: "boon" }),
  loop("effect", [fx("jb2a.condition.boon.01.010.green", { place: "holder", scale: 1.1, opacity: 0.45, filter: "PURPLE_B" })], { state: "power" }),
  loop("effect", [fx("jb2a.healing_generic.loop.greenorange", { place: "holder", scale: 0.8, opacity: 0.5 })], { state: "regen" }),
  loop("effect", [fx("jb2a.shield.01.loop.blue", { place: "holder", scale: 1.2, opacity: 0.4, filter: "WARM" })], { state: "temp" })
]);

const ITEM_ANIMATIONS_BASE = Object.freeze({
  /* ---- What a `useGear` card plays (08 §12) ---- */
  "item-restore-health": Object.freeze({ cues: Object.freeze(consumed("jb2a.healing_generic.200px.green", { scale: 0.9 })) }),
  "item-restore-mana": Object.freeze({ cues: Object.freeze(consumed("jb2a.healing_generic.200px.blue", { scale: 0.9 })) }),
  "item-restore": Object.freeze({ cues: Object.freeze(consumed("jb2a.on_token_buff.001.001.white", { scale: 0.8 })) }),
  "item-elixir": Object.freeze({ cues: Object.freeze(consumed("jb2a.on_token_buff.001.001.greenyellow", { scale: 0.9 })), loops: CARRIER_LOOPS }),
  "item-draught": Object.freeze({ cues: Object.freeze(consumed("jb2a.on_token_buff.001.001.blueteal", { scale: 0.9 })), loops: CARRIER_LOOPS }),
  "item-meal": Object.freeze({ cues: Object.freeze(consumed("jb2a.on_token_buff.001.001.orangeyellow", { scale: 0.8 })) }),
  "item-dressing": Object.freeze({ cues: Object.freeze([
    cue("use", [fx("jb2a.healing_generic.200px.yellow", { place: "target", fallback: "source", scale: 0.7 }), snd(CURE, { volume: 0.45 })], { state: "apply" }),
    cue("use", [fx("jb2a.healing_generic.200px.yellow", { place: "target", scale: 0.8 }), snd(CURE, { volume: 0.5 })], { state: "kit" })
  ]) }),
  "item-coating": Object.freeze({ cues: Object.freeze([
    cue("use", [fx("jb2a.glint.yellow.many", { place: "source", scale: 0.8, delay: 200 }), snd(CORK, { volume: 0.3 }), snd("psfx.impacts.slashing.v1", { volume: 0.3, delay: 250 })], { state: "oil" }),
    cue("use", [fx("jb2a.markers.poison.dark_green.02", { place: "source", scale: 0.6, delay: 200, hold: 900 }), snd(CORK, { volume: 0.3 }), snd(POISON, { volume: 0.3, delay: 250 })], { state: "poison" })
  ]) }),
  "item-explosive": Object.freeze({ cues: Object.freeze([
    cue("use", [
      fx("jb2a.throwable.throw.bomb.01.black", { place: "source>target", travel: "stretch", scale: 0.8 }),
      snd("psfx.weapon-swooshes.light.v1.group01", { volume: 0.35 }),
      fx("jb2a.explosion.01.orange", { place: "targets", scale: 0.9, waitFor: "travel", overlap: -150 }),
      snd(BOOM, { volume: 0.55, waitFor: "travel", overlap: -150 })
    ], { state: "throw" })
  ]) }),
  "item-cure": Object.freeze({ cues: Object.freeze([
    cue("use", [fx("jb2a.healing_generic.200px.green", { place: "source", scale: 0.8, delay: 250 }), snd(CORK, { volume: 0.35 }), snd(DRINK, { volume: 0.5, delay: 250 })], { state: "drink" }),
    cue("use", [fx("jb2a.healing_generic.200px.green", { place: "target", fallback: "source", scale: 0.8 }), snd(CURE, { volume: 0.45 })], { state: "apply" })
  ]) }),
  // An ordinary drink (08 §12's water, ale and the rest), whose door posts no card: a sip at the drinker.
  "item-drink": Object.freeze({ cues: Object.freeze([
    cue("use", [fx("jb2a.on_token_buff.001.001.white", { place: "source", scale: 0.6, opacity: 0.6 }), snd(SIP, { volume: 0.55 })], { state: "drink" })
  ]) }),
  // A recipe read and learned (08 §18's Recipes).
  "item-recipe": Object.freeze({ cues: Object.freeze([
    cue("use", [fx("jb2a.swirling_sparkles.01.blue", { place: "source", scale: 0.7, opacity: 0.8, filter: "WARM" }), snd(BOON, { volume: 0.35 })])
  ]) }),
  // 08 §12's and §11's special things (`rules/special-equipment.mjs`): drunk, eaten, a rune crushed, or worn.
  "item-special": Object.freeze({ cues: Object.freeze([
    ...consumed("jb2a.on_token_buff.001.001.pinkyellow", { scale: 0.85 }),
    cue("use", [fx("jb2a.on_token_buff.001.001.purplered", { place: "source", scale: 0.85 }), snd("psfx.impacts.magicaleffects.necrotic", { volume: 0.4 })], { state: "rune" }),
    cue("use", [fx("jb2a.shimmer.01.blue", { place: "source", scale: 1, opacity: 0.8 }), snd(CAST, { volume: 0.4 })], { state: "worn" })
  ]) }),
  // A special drink that puts its drinker in a state (08 §12's Lesser Invisibility Potion, the Potion of
  // Petrification; the Cloaking Device's carrier too): the shimmer or the stone as it lands, and the state on the
  // holder for as long as it lasts. JB2A's nearest; Jinker's conditions wait on the lead's pick (D-727).
  "item-state": Object.freeze({
    cues: Object.freeze([
      cue("effect", [fx("jb2a.shimmer.01.blue", { place: "effect", scale: 1.1, opacity: 0.8 }), snd(CAST, { volume: 0.3 })], { state: "invisible" }),
      cue("effect", [fx("jb2a.aura_themed.01.inward.complete.metal.01.grey", { place: "effect", scale: 1, filter: "DESATURATE" }), snd(BLUNT, { volume: 0.45 })], { state: "petrified" })
    ]),
    loops: Object.freeze([
      loop("effect", [fx("jb2a.condition.boon.02.001.refraction", { place: "holder", scale: 1.2, opacity: 0.45 })], { state: "invisible" }),
      loop("effect", [fx("jb2a.aura_themed.01.orbit.loop.metal.01.grey", { place: "holder", scale: 1.1, opacity: 0.7, filter: "DESATURATE" })], { state: "petrified" })
    ])
  }),
  // A poison landing on a creature (08 §13; D12): its carrier's arrival, the poison marker.
  "item-poison": Object.freeze({ cues: Object.freeze([
    cue("effect", [fx("jb2a.markers.poison.dark_green.01", { place: "effect", scale: 0.8, hold: 900, fadeOut: 300 }), snd(POISON, { volume: 0.4 })], { state: "poisonLanded" })
  ]) }),

  /* ---- An Epic provision's rider, laid at the rest door (D-2554) ---- */
  "item-rider": Object.freeze({
    cues: Object.freeze([
      cue("effect", [fx("jb2a.shield.01.intro.blue", { place: "effect", scale: 1.1, filter: "WARM" }), snd(SHIELD, { volume: 0.5 })], { state: "tempHealth" }),
      cue("effect", [fx("jb2a.shield.01.intro.blue", { place: "effect", scale: 1.1 }), snd(SHIELD, { volume: 0.5 })], { state: "ward" }),
      cue("effect", [fx("jb2a.on_token_buff.001.001.bluepurple", { place: "effect", scale: 0.9 }), snd(BLESS, { volume: 0.45 })], { state: "spellpower" }),
      cue("effect", [fx("jb2a.on_token_buff.001.001.orangeyellow", { place: "effect", scale: 0.9 }), snd(BOON, { volume: 0.45 })], { state: "boon" }),
      cue("effect", [fx("jb2a.swirling_sparkles.01.blue", { place: "effect", scale: 0.8 }), snd(CAST, { volume: 0.4 })], { state: "nextSpell" }),
      cue("use", [fx("jb2a.healing_generic.200px.yellow", { place: "source", scale: 0.8 }), snd(BLESS, { volume: 0.45 })], { state: "fatigue" })
    ]),
    loops: Object.freeze([
      loop("effect", [fx("jb2a.shield.01.loop.blue", { place: "holder", scale: 1.2, opacity: 0.35, filter: "WARM" })], { state: "tempHealth" }),
      loop("effect", [fx("jb2a.shield.01.loop.blue", { place: "holder", scale: 1.2, opacity: 0.35 })], { state: "ward" }),
      loop("effect", [fx("jb2a.condition.boon.01.010.green", { place: "holder", scale: 1.1, opacity: 0.4, filter: "PURPLE_B" })], { state: "spellpower" }),
      loop("effect", [fx("jb2a.condition.boon.01.012.green", { place: "holder", scale: 1.1, opacity: 0.4, filter: "STAR_Y" })], { state: "boon" })
    ])
  }),

  /* ---- 08 §13's Devices, by mode (D-2556 to D-2558) ---- */
  "item-gnomish-death-ray": Object.freeze({
    strike: strike({
      swing: { asset: "jb2a.energy_beam.normal.blue.01", place: "source>target", travel: "stretch", sound: snd(BEAM, { volume: 0.6 }) },
      impact: { asset: "jb2a.explosion.01.orange", place: "target", scale: 0.4, waitFor: "travel", overlap: -200, sound: snd("psfx.impacts.magicaleffects.fire", { volume: 0.4 }) },
      standIn: "visual"
    }),
    cues: Object.freeze([cue("use", [fx("jb2a.explosion.01.orange", { place: "source", scale: 0.35 }), snd(BOOM, { volume: 0.35 })], { state: "recoil" })])
  }),
  "item-discombobulator-ray": Object.freeze({
    strike: strike({
      swing: { asset: "jb2a.energy_beam.normal.bluepink.02", place: "source>target", travel: "stretch", sound: snd(BEAM, { volume: 0.5 }) },
      impact: { asset: "jb2a.static_electricity.01.blue", place: "target", scale: 0.8, waitFor: "travel", overlap: -200, sound: snd(ZAP, { volume: 0.4 }) },
      standIn: "visual"
    })
  }),
  "item-gnomish-shrink-ray": Object.freeze({
    strike: strike({
      swing: { asset: "jb2a.energy_beam.normal.blue.01", place: "source>target", travel: "stretch", scale: 0.35, sound: snd(BEAM, { volume: 0.35 }) },
      impact: { asset: "jb2a.swirling_sparkles.01.blue", place: "target", scale: 0.6, waitFor: "travel", overlap: -200, filter: "PURPLE_B", sound: snd(CAST, { volume: 0.35 }) },
      standIn: "visual"
    }),
    cues: Object.freeze([
      cue("effect", [fx("jb2a.swirling_sparkles.01.blue", { place: "effect", scale: 0.6, filter: "PURPLE_B" }), snd(CAST, { volume: 0.3 })], { state: "shrunk" })
    ]),
    loops: Object.freeze([loop("effect", [fx("jb2a.condition.boon.01.010.green", { place: "holder", scale: 0.7, opacity: 0.4, filter: "PURPLE_B" })], { state: "shrunk" })])
  }),
  "item-salt-shaker": Object.freeze({ cues: Object.freeze([
    cue("use", [fx("jb2a.swirling_sparkles.01.blue", { place: "target", scale: 0.8, filter: "DESATURATE" }), snd("psfx.cantrips.gust.v1", { volume: 0.25 })])
  ]) }),
  "item-snowmaster-9000": Object.freeze({ cues: Object.freeze([
    cue("region", [
      fx("jb2a.static_electricity.01.blue", { place: "source", scale: 0.5 }),
      fx("jb2a.cone_of_cold.blue", { place: "region-cone", below: true, opacity: 0.85 }),
      snd("psfx.5th-level-spells.cone-of-cold.v1.001", { volume: 0.5 })
    ])
  ]) }),
  "item-goblin-dragon-gun": Object.freeze({ cues: Object.freeze([
    cue("region", [
      fx("jb2a.breath_weapons.fire.cone.orange.01", { place: "region-cone", below: true }),
      snd("psfx.creature.dragons.attacks.breath.small.fire", { volume: 0.5 })
    ])
  ]) }),
  "item-goblin-mortar": Object.freeze({ cues: Object.freeze([
    cue("region", [
      fx("jb2a.smoke.puff.centered.grey", { place: "source", scale: 0.6 }),
      fx("jb2a.explosion.01.orange", { place: "region", delay: 600 }),
      snd(BOOM, { volume: 0.6, delay: 600 })
    ]),
    cue("use", [fx("jb2a.aura_themed.01.outward.complete.metal.01.grey", { place: "source", scale: 0.8 }), snd(BLUNT, { volume: 0.45 })], { state: "setUp" })
  ]) }),
  "item-goblin-bomb-dispenser": Object.freeze({
    cues: Object.freeze([cue("region", [
      fx("jb2a.explosion.shrapnel.bomb.01.black", { place: "region" }),
      snd(BOOM, { volume: 0.5 })
    ])]),
    loops: Object.freeze([loop("effect", [fx("jb2a.aura_themed.01.orbit.loop.metal.01.grey", { place: "holder", scale: 0.8, opacity: 0.4 })], { state: "dispensing" })])
  }),
  "item-deflector": Object.freeze({
    cues: Object.freeze([
      cue("use", [fx("jb2a.shield.01.intro.blue", { place: "source", scale: 1.3, filter: "FIRE_B" }), snd(SHIELD, { volume: 0.6 })], { state: "fire" }),
      cue("use", [fx("jb2a.shield.01.intro.blue", { place: "source", scale: 1.3, filter: "ICE_O" }), snd(SHIELD, { volume: 0.6 })], { state: "frost" }),
      cue("use", [fx("jb2a.shield.01.intro.blue", { place: "source", scale: 1.3 }), snd(SHIELD, { volume: 0.6 })], { state: "ward" })
    ]),
    loops: Object.freeze([
      loop("effect", [fx("jb2a.shield.01.loop.blue", { place: "holder", scale: 1.2, opacity: 0.4, filter: "FIRE_B" })], { state: "fire" }),
      loop("effect", [fx("jb2a.shield.01.loop.blue", { place: "holder", scale: 1.2, opacity: 0.4, filter: "ICE_O" })], { state: "frost" }),
      loop("effect", [fx("jb2a.shield.01.loop.blue", { place: "holder", scale: 1.2, opacity: 0.4 })], { state: "ward" })
    ])
  }),
  "item-recombobulator": Object.freeze({ cues: Object.freeze([
    cue("use", [
      fx("jb2a.static_electricity.01.blue", { place: "source", scale: 0.6 }),
      fx("jb2a.healing_generic.200px.blue", { place: "target", fallback: "source", scale: 0.9, delay: 200 }),
      snd(MEND, { volume: 0.6 })
    ])
  ]) }),
  "item-gnomish-cloaking-device": Object.freeze({ cues: Object.freeze([
    // The shimmer and the refraction are the carrier's own (`item-state`'s `invisible`), so the card adds the static.
    cue("use", [fx("jb2a.static_electricity.01.blue", { place: "source", scale: 0.6 }), snd(ZAP, { volume: 0.35 })])
  ]) }),
  "item-gyrofreeze-ice-reflector": Object.freeze({ cues: Object.freeze([
    cue("use", [fx("jb2a.impact.ground_crack.frost.01.white", { place: "target", scale: 0.8 }), fx("jb2a.markers.snowflake.blue.01", { place: "target", scale: 0.6, hold: 900 }), snd(COLD, { volume: 0.5 })])
  ]) }),
  "item-dragonling": Object.freeze({ cues: Object.freeze([
    cue("use", [
      fx("jb2a.static_electricity.01.blue", { place: "source", scale: 0.6 }),
      fx("jb2a.explosion.02.blue", { place: "target", scale: 0.6, delay: 250 }),
      snd(CAST, { volume: 0.5 })
    ], { state: "made" }),
    cue("use", [fx("jb2a.smoke.puff.centered.grey", { place: "corpse", scale: 0.8, opacity: 0.8 }), snd(BLUNT, { volume: 0.35 })], { state: "collapse" })
  ]) }),
  "item-field-repair-bot": Object.freeze({ cues: Object.freeze([
    cue("use", [fx("jb2a.swirling_sparkles.01.blue", { place: "source", scale: 0.8 }), snd(MEND, { volume: 0.5 })])
  ]) }),
  "item-gnomish-universal-remote": Object.freeze({ cues: Object.freeze([
    cue("region", [
      fx("jb2a.static_electricity.01.blue", { place: "source", scale: 0.4, opacity: 0.6 }),
      fx("jb2a.static_electricity.01.blue", { place: "region", scale: 0.7, delay: 250 }),
      snd(ZAP, { volume: 0.35 })
    ])
  ]) })
});

/** Every row, spread into `animation-table.mjs#FEATURE_ANIMATIONS`. */
export const ITEM_ANIMATIONS = ITEM_ANIMATIONS_BASE;

/** The keys no feature, spell or ability carries (`animation-table.test.mjs#VALID_KEYS` takes them). */
export const ITEM_EVENT_KEYS = Object.freeze(Object.keys(ITEM_ANIMATIONS_BASE));

/* ------------------------------------------------------------------ */
/*  The contract: what each key's door fires                           */
/* ------------------------------------------------------------------ */

const r = (triggers, door, marker, { states = [], bindings = [], hits = false } = {}) =>
  Object.freeze({ triggers: Object.freeze(triggers), states: Object.freeze(states), bindings: Object.freeze(bindings), hits, door, marker });

const GEAR = "module/dice/workflows.mjs";
const DEVICES = "module/effects/gear-devices.mjs";
const LOOKS = CARRIER_LOOKS;
const TAKEN = CONSUME_STATES;

/**
 * **WHAT EACH KEY'S DOOR WRITES** (`animation-table.test.mjs#firesOf` reads it): the triggers its records carry,
 * the states its carriers lay, the bindings its loops hold and whether an attack card records it drew the blow;
 * `door` is the file that writes it and `marker` a fragment that file holds, which `item-use-animations.test.mjs`
 * checks.
 */
export const ITEM_RECORDS = Object.freeze({
  "item-restore-health": r(["use"], GEAR, "itemUse: { ...itemCue", { states: TAKEN }),
  "item-restore-mana": r(["use"], GEAR, "itemUse: { ...itemCue", { states: TAKEN }),
  "item-restore": r(["use"], GEAR, "itemUse: { ...itemCue", { states: TAKEN }),
  "item-elixir": r(["use", "effect"], GEAR, "[ITEM_USE_FLAG]: carrierItemUse", { states: [...TAKEN, ...LOOKS], bindings: ["effect"] }),
  "item-draught": r(["use", "effect"], GEAR, "[ITEM_USE_FLAG]: carrierItemUse", { states: [...TAKEN, ...LOOKS], bindings: ["effect"] }),
  "item-meal": r(["use"], GEAR, "itemUse: { ...itemCue", { states: TAKEN }),
  "item-dressing": r(["use"], "module/effects/healer-kit.mjs", "kind:\"healerKit\"", { states: ["apply", "kit"] }),
  "item-coating": r(["use"], GEAR, "itemUse: { ...itemCue", { states: ["oil", "poison"] }),
  "item-explosive": r(["use"], GEAR, "itemUse: { ...itemCue", { states: ["throw"] }),
  "item-cure": r(["use"], "module/effects/cures.mjs", "cure: { remedy:", { states: ["drink", "apply"] }),
  "item-drink": r(["use"], "module/effects/ordinary-drinks.mjs", "[ITEM_CUE_OPTION]:{key:\"item-drink\"", { states: ["drink"] }),
  "item-recipe": r(["use"], "module/dice/profession-workflows.mjs", "cueActor: actor.uuid"),
  "item-special": r(["use"], "module/effects/special-equipment.mjs", "cueActor:actor.uuid", { states: ["drink", "eat", "rune", "worn"] }),
  "item-state": r(["effect"], "module/effects/special-equipment.mjs", "{state:entry.state}", { states: SPECIAL_STATES, bindings: ["effect"] }),
  "item-poison": r(["effect"], "module/rules/afflictions.mjs", "[AFFLICTION_FLAG]: structuredClone(aff)", { states: ["poisonLanded"] }),
  "item-rider": r(["use", "effect"], "module/effects/provision-riders.mjs", "[RIDER_FLAG]: { version: 1", {
    states: ["tempHealth", "ward", "spellpower", "boon", "nextSpell", "fatigue"], bindings: ["effect"] }),
  "item-gnomish-death-ray": r(["use"], DEVICES, "self: true", { hits: true, states: ["recoil"] }),
  "item-discombobulator-ray": r([], DEVICES, "deviceStrikeKey(item.system.identifier)", { hits: true }),
  "item-gnomish-shrink-ray": r(["effect"], DEVICES, "[SHRINK_DEVICE_FLAG]: { version: 1", { hits: true, states: ["shrunk"], bindings: ["effect"] }),
  "item-salt-shaker": r(["use"], DEVICES, "mode: \"test\""),
  "item-snowmaster-9000": r(["region"], DEVICES, "shape: regionShapeRecord"),
  "item-goblin-dragon-gun": r(["region"], DEVICES, "shape: regionShapeRecord"),
  "item-goblin-mortar": r(["region", "use"], DEVICES, "mode: \"setUp\"", { states: ["setUp"] }),
  "item-goblin-bomb-dispenser": r(["region", "effect"], DEVICES, "[DISPENSER_FLAG]: record", { states: ["dispensing"], bindings: ["effect"] }),
  "item-deflector": r(["use", "effect"], DEVICES, "[DEFLECTOR_FLAG]: record", { states: ["fire", "frost", "ward"], bindings: ["effect"] }),
  "item-recombobulator": r(["use"], DEVICES, "mode: \"cure\""),
  "item-gnomish-cloaking-device": r(["use"], DEVICES, "mode: \"cloak\""),
  "item-gyrofreeze-ice-reflector": r(["use"], DEVICES, "mode: \"whenStruck\""),
  "item-dragonling": r(["use"], DEVICES, "[ITEM_GUARD_FALL_OPTION]", { states: ["made", "collapse"] }),
  "item-field-repair-bot": r(["use"], DEVICES, "mode: \"mend\""),
  "item-gnomish-universal-remote": r(["region"], DEVICES, "cue: { x: point.x, y: point.y")
});

/* ------------------------------------------------------------------ */
/*  The named skips                                                    */
/* ------------------------------------------------------------------ */

/**
 * **WHAT PLAYS NOTHING, AND WHY**, by `<what>:<name>`: a consumable kind, a Device, a rider kind or a carrier flag.
 * The census in `item-use-animations.test.mjs` fails a thing that has neither a row nor a line here, and the count
 * sits under `ITEM_SKIP_CEILING`, which may only fall.
 */
export const ITEM_NO_ROW = Object.freeze({
  "kind:grant": "a Manual is read over days of study: nothing happens on the board, and the card says the XP",
  "kind:remedy": "a remedy posts its own cure card (`effects/cures.mjs#cureRemedy`), which plays the cure where it ended something",
  "kind:special": "a special thing posts its own card (`effects/special-equipment.mjs`), which plays by what the thing is",
  "kind:device": "a Device posts its own card for each mode, which plays by the mode (`deviceRowKey`)",
  "device:gnomish-net-o-matic-projector": "its shot is an attack card whose weapon records the net form, so the net strike plays (D-725)",
  "device:standing": "the Gyrofreeze's standing mode answers only when its holder is struck, and that card plays",
  "rider:cold": "a fiction carrier: no rule reads environmental cold (05 has none), so nothing on the board changes",
  "utility:environmentalCold": "a fiction carrier: no rule reads environmental cold (05 has none)",
  "utility:waterBreathing": "a fiction carrier: no rule reads breathing water",
  "carrier:gearDeviceGuard": "the Dragonling itself stands on the board; its making and its collapse play, and a loop on its user would only repeat it",
  "carrier:placedDevice": "a Target Dummy stands at a point, never on a token, and the loop law draws a layer on a token or a Region only",
  "carrier:wellFed": "Well Fed is +1 SL until the next rest, a number on every Test; the meal's own cue is its arrival",
  "door:rocket-boots": "the boots' own door moves the token, and the move is what the board shows",
  "door:spring-loaded-grapple": "the grapple's line is a placed point the board shows no token for, like the Dummy",
  "door:repair-kit-mechanical": "a repair kit mends an item over a rest; nothing happens on the board"
});

/** The most named skips there may be (Phase 13): a ceiling that may only fall. */
export const ITEM_SKIP_CEILING = 15;

/* ------------------------------------------------------------------ */
/*  The directions                                                     */
/* ------------------------------------------------------------------ */

/**
 * One sentence a row (`tools/animation/directions.mjs` spreads them): a row that loops says it stands *for as long
 * as* its state does and names no brief word; a row that only cues says *brief*.
 */
export const ITEM_DIRECTIONS = Object.freeze([
  ["item-restore-health", "A brief green healing glow on the drinker, with the cork and the swallow, or the bite of a food."],
  ["item-restore-mana", "A brief blue glow on the drinker, with the cork and the swallow."],
  ["item-restore", "A brief white glow on the user, with the cork and the swallow, or the bite of a food."],
  ["item-elixir", "A green glow on the drinker with the cork and the swallow, and the elixir's aura on them for as long as its effect lasts: a ward's shell, a sense's ring, a Boon's light, a regeneration's green."],
  ["item-draught", "A teal glow on the drinker with the cork and the swallow, and the draught's aura on them for as long as its effect lasts: a ward's shell, a sense's ring, an immunity's grey ring, a Boon's light."],
  ["item-meal", "A brief warm glow on the eater, with the bite."],
  ["item-dressing", "A brief yellow healing glow on the creature dressed, or the creature a Healer's Kit stabilised."],
  ["item-coating", "A brief glint along the blade at the user as an oil goes on, or a green poison mark as a poison does."],
  ["item-explosive", "A brief bomb thrown from the user to each creature named, and a burst where it lands."],
  ["item-cure", "A brief green healing glow where a remedy or an Antivenom ended a poison or a disease."],
  ["item-drink", "A brief sip at the drinker of an ordinary drink."],
  ["item-recipe", "A brief gold sparkle on the reader as a recipe is learned."],
  ["item-special", "A brief glow on the user of a special thing: the cork or the bite, a dark flare for a Demonic Rune, a shimmer for a thing worn."],
  ["item-state", "A shimmer or a grey stone ring as the drink lands, and the refraction or the stone on the drinker for as long as the state lasts."],
  ["item-poison", "A brief green poison mark on the creature a poison lands on."],
  ["item-rider", "A shell, a glow or sparkles on the character as an Epic dish's or drink's rider lands at the rest, and its aura on them for as long as a lasting rider stands."],
  ["item-gnomish-death-ray", "A brief blue beam from the user to the target, with a small explosion on a hit, and a small explosion at the user as the ray burns them."],
  ["item-discombobulator-ray", "A brief pink beam from the user to the target, with static on a hit."],
  ["item-gnomish-shrink-ray", "A thin blue beam from the user to the target with purple sparkles on a hit, and a small purple light on the shrunk creature for as long as it stays shrunk."],
  ["item-salt-shaker", "A brief grey sparkle of salt on the creature shaken at."],
  ["item-snowmaster-9000", "A brief cone of cold from the user, under the tokens."],
  ["item-goblin-dragon-gun", "A brief cone of flame from the user, under the tokens."],
  ["item-goblin-mortar", "A brief puff at the user and an explosion where the shell lands; a brief metal ring as it is set up."],
  ["item-goblin-bomb-dispenser", "A bomb's shrapnel at the user's feet at each drop, and a grey ring orbiting the user for as long as the dispenser runs."],
  ["item-deflector", "A shield rising on the user, red for fire and pale for frost, and its shell on them for as long as the Ward lasts."],
  ["item-recombobulator", "A brief static at the user and a blue healing glow on the creature whose condition it ended."],
  ["item-gnomish-cloaking-device", "A brief static at the user as the device turns on; the shimmer is the invisibility's own."],
  ["item-gyrofreeze-ice-reflector", "A brief frost crack and a snowflake on the attacker the reflector froze."],
  ["item-dragonling", "A brief static at the user and a blue explosion where the Dragonling stands up, and a grey puff where it stood when it is taken away."],
  ["item-field-repair-bot", "A brief blue sparkle at the user as the Repair Bot mends their Devices."],
  ["item-gnomish-universal-remote", "A brief static at the user and at the door it works."]
]);
