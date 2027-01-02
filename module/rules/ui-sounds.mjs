/**
 * THE INTERFACE'S OWN SOUNDS (the immersion plan's Phase 3): which there are, which one a thing makes,
 * and whether one plays now. Pure; `helpers/ui-sound.mjs` is the one door that makes a noise.
 *
 * A sound answers something this user just did, or a notice meant for this user. The files are
 * `assets/audio/ui/<key>.wav`, and `tools/ui-sound/manifest.json` records how each was made.
 */

/** The ten materials an item can sound like: each has an `-up` and a `-down`. */
export const MATERIALS = Object.freeze([
  "cloth", "leather", "chain", "plate", "blade", "wood", "potion", "paper", "ring", "food"
]);

/** Every key, and the moment that plays it. */
export const UI_SOUNDS = Object.freeze({
  "sheet-open": "a character sheet opens",
  "sheet-close": "a character sheet closes",
  "book-open": "the Players Handbook opens",
  "book-close": "the Players Handbook closes",
  "map-open": "the world map opens",
  "auction-open": "the auction house opens",
  "auction-close": "the auction house closes",
  tab: "a tab of the character sheet is pressed",
  "page-turn": "a page of the Players Handbook is turned",
  "talent-learn": "a talent point is spent",
  "bag-open": "a bag's tile is pressed",
  "bag-close": "another tile is pressed while a bag is picked",
  tidy: "Clean Up Bags moves something",
  ...Object.fromEntries(MATERIALS.flatMap(m => [
    [`${m}-up`, `a ${m} thing is picked up or taken off`],
    [`${m}-down`, `a ${m} thing is put down or put on`]
  ])),
  "coins-few": "your coin moves by less than a silver",
  "coins-many": "your coin moves by a silver or more",
  offer: "loot is offered to you",
  request: "your request is sent",
  refused: "something you did is refused",
  "level-up": "the GM levels the party"
});

/** MY READING: a silver (100 copper, eight days' wage) and up is the large sum. */
export const COINS_MANY = 100;

/** A second ask for the same sound inside this is the same sound. */
export const REPEAT_MS = 120;

/** A key with a longer one. An arrow key held against a refused move is refused again at every step. */
export const REPEAT_OF = Object.freeze({ refused: 600 });

/** MY READING: how long after a press a refusal or a closing window is still its answer. */
export const ACT_MS = 3000;

/** MY READING: a window may take longer than that to draw the first time. */
export const OPEN_MS = 15000;

/* -------------------------------------------- */
/*  What a thing sounds like                     */
/* -------------------------------------------- */

const PHYSICAL = new Set(["weapon", "armor", "gear"]);

/** 08 §8's categories. A shield carries none and is struck like plate (MY READING). */
const ARMOR = Object.freeze({ cloth: "cloth", leather: "leather", studded: "leather", mail: "chain", plate: "plate" });

/** A worn thing out of the Classic record says what it is made of. */
const CLASSIC_ARMOR = Object.freeze({ Cloth: "cloth", Leather: "leather", Mail: "chain", Plate: "plate" });

/** The Classic record's weapon groups that carry no weapon type of ours. */
const CLASSIC_WEAPON = Object.freeze({
  Bow: "wood", Crossbow: "wood", Gun: "wood", Wand: "wood", Mace: "blade", Thrown: "blade"
});

/** Weapon types. Hafted wood is wood, a head or an edge is metal (MY READING for the hafts). */
const WEAPON_TYPE = Object.freeze({
  sword: "blade", dagger: "blade", axe: "blade", glaive: "blade", polearm: "blade", spear: "blade",
  mace: "blade", hammer: "blade", flail: "blade", fist: "blade",
  staff: "wood", club: "wood", whip: "leather"
});

/** Slots whose things are one kind of small or soft thing. */
const SLOT = Object.freeze({
  finger: "ring", neck: "ring", trinket: "ring", back: "cloth", clothing: "cloth", tabard: "cloth"
});

const PROVISION = Object.freeze({
  food: "food", hotMeal: "food", foodAndDrink: "food", drink: "potion", blood: "potion"
});

/** A thing to read, wherever it is shelved. */
const READ = /\b(?:tome|book|codex|grimoire|libram|psalter|folio)\b/i;

/**
 * Words of a name, in the order they are asked, for the shelves that hold many kinds of thing. A name
 * none of them reads has no material, and the census fails until somebody says what it is.
 */
const WORDS = Object.freeze([
  ["leather", /\b(?:bandolier|powder horn)\b/i],
  ["potion", /\b(?:vials?|phial|flask|waterskin|potion|elixir|draught|tea|ink, a pot|war-paint|urn|rocket fuel|essence of undeath)\b/i],
  ["paper", /\b(?:cards|pact|contract|parchment|sealing wax|forger's case)\b/i],
  ["chain", /\b(?:caltrops|grappling hook|hunting trap|manacles|censer|fused wiring)\b|\(chain\)/i],
  ["plate", /\b(?:cook pot|mess kit|lanterns?|lamp|strongbox|smith's tools|crowbar|bar)\b/i],
  ["blade", /\bbloodglaive\b/i],
  ["wood", new RegExp("\\b(?:firewood|shovel|snowshoes|barrel|chest|handcart|candles?|torch|signal flare|lute|flute|drum|war-drum|horn|"
    + "rattle|enchanter's rod|rod|stick|cane|scept(?:er|re)|(?:great)?staff|doomshot|pole|stake|wand|fetish|casket|idol|totem|mask|brand|"
    + "carved|bones?|fang|claw|spine|thigh|limb|improvised|rockshard pellets|"
    + "clan-stone|ogre-script tablet|whetstone|bonecharm)\\b", "i")],
  ["cloth", new RegExp("\\b(?:rope|line|cord|fuse|bedroll|blanket|cold-weather gear|netting|hammock|tent|wrap|cloak|fishing net|"
    + "goblin net|net|bolas?|blindfold|banner|standard|linen bag|mageweave bag|runecloth bag|woolen bag|sack|"
    + "mageweave boots|shadow silk|snowball)\\b", "i")],
  ["leather", new RegExp("\\b(?:kit|tools|backpack|pouch|case|satchel|bag|quiver|saddlebags|bagpipes|"
    + "seed-cache|surveyor's chain|enchanted leather|venom sac|flame sac|reagents|charcoal|tanning salts|spawn|hand)\\b", "i")],
  ["ring", new RegExp("\\b(?:dice|runestones|everburning stone|magnifying glass|mirror|sand-clock|hourglass|whistle|spyglass|"
    + "soap|tinderbox|seal|token|hunt-token|king's-token|cipher-ring|phylactery|beads|rune blank|orb|globe|sphere|skull|"
    + "stone|drakestone|gem|eyes?|heart|might|scope|aquamarine|pearl|sapphire|opal|moonstone|shadowgem|bullets|"
    + "elemental fire|broodstone|bloodglass|focus|godstone|reliquary)\\b", "i")]
]);

/**
 * 08's shelves whose things are alike: the shelf's material, and the names on it that are something
 * else. Every other shelf is read by `WORDS`.
 */
const SHELVES = Object.freeze([
  [/^7 — (?:Bow or sling|Crossbow or firearm)$/, "wood", []],
  [/^7 — Ammunition$/, "wood", [["leather", /powder/i], ["ring", /bullets/i]]],
  [/^7 — Thrown weapon$/, "blade", [["cloth", /\bnet\b|\bbolas?\b/i], ["wood", /boomerang/i]]],
  [/· (?:Elixirs|Poisons|Remedies|Restoratives|Utility draughts|Witch hunter's brews)$/, "potion", [["leather", /\b(?:dust|powder)\b/i], ["cloth", /poultice/i]]],
  [/· Special provisions and utility consumables$/, "potion", [["ring", /soul|rune/i]]],
  [/· Bandages and dressings$/, "cloth", []],
  [/· Enchanted goods$/, "potion", [["ring", /rune|charm/i], ["leather", /dust/i]]],
  [/· Field gear$/, "cloth", [["leather", /hide|harness/i]]],
  [/· Devices$/, "plate", [["wood", /target dummy/i], ["leather", /goggles|boots/i], ["ring", /spyglass|clockwork eye|gyro-compass/i]]],
  [/· Explosives$/, "plate", [["wood", /dynamite|stick/i], ["leather", /satchel|powder/i], ["potion", /flask/i]]],
  [/· Stones and oils$/, "potion", [["wood", /stone/i], ["leather", /kit/i]]],
  [/^14 · Written things/, "paper", []],
  [/· Harness and barding$/, "leather", [["chain", /mail/i], ["plate", /plate|horseshoes/i], ["cloth", /padded|caparison/i]]],
  [/· Vehicles$/, "wood", [["plate", /mechanostrider/i]]],
  [/· (?:Trained mounts|War mounts|Working animals)$/, "leather", []],
  [/· Cloth and hides$/, "cloth", [["leather", /leather/i]]],
  [/· Fish and game$/, "food", [["potion", /milk|water|stout/i]]],
  [/· Herbs$/, "paper", []],
  [/· Ore and metal$/, "plate", []],
  [/· Stone and powder$/, "wood", [["leather", /powder/i]]],
  [/· Stones and essences$/, "ring", [["cloth", /dust/i]]]
]);

const wordOf = name => WORDS.find(([, words]) => words.test(name))?.[0] ?? null;

/**
 * What a thing sounds like, and the rule that said so: `{material, rule}`, or null for what is not a
 * thing (a talent, a spell) and for a pack thing no rule reads.
 *
 * @param {{type: string, name?: string, system?: object, flags?: object}} item
 */
export function materialRule(item) {
  if (!item || !PHYSICAL.has(item.type)) return null;
  const sys = item.system ?? {};
  const name = String(item.name ?? "");
  const section = String(sys.source?.section ?? "");
  const classic = item.flags?.["azeroth-rpg"]?.classic ?? null;
  const said = (material, rule) => (material ? { material, rule } : null);

  if (item.type === "armor") {
    return said(ARMOR[sys.category] ?? "plate", ARMOR[sys.category] ? "armor category" : "shield");
  }

  if (item.type === "weapon") {
    if (/^(?:unarmed|sovereign-claws)$/.test(sys.identifier ?? "")) return said("leather", "a hand");
    const typed = WEAPON_TYPE[sys.weaponType];
    if (typed) return said(typed, "weapon type");
    if (sys.launcher) return said("wood", "launcher");
    if (CLASSIC_WEAPON[classic?.subclass]) return said(CLASSIC_WEAPON[classic.subclass], "Classic weapon group");
  } else {
    if (PROVISION[sys.provision]) return said(PROVISION[sys.provision], "provision");
  }

  // A recipe is a page, whatever the thing it teaches is called (0.23.0).
  if (sys.recipe) return said("paper", "a recipe");
  if (READ.test(name)) return said("paper", "a thing to read");
  if (SLOT[sys.slot]) return said(SLOT[sys.slot], "slot");
  const shelf = shelfOf(section);
  if (shelf) {
    const other = shelf[2].find(([, words]) => words.test(name));
    return said(other?.[0] ?? shelf[1], other ? "a name on its shelf" : "shelf");
  }
  if (sys.slot && CLASSIC_ARMOR[classic?.subclass]) return said(CLASSIC_ARMOR[classic.subclass], "Classic armor group");
  if (sys.slot) return said(wornWord(name), "a worn thing's name");
  // What is held in the off hand is a stone, a globe or a charm where its name says nothing else.
  if (item.type === "weapon" && /Off-hand/.test(classic?.slot ?? "")) return said(wordOf(name) ?? "ring", "held in the off hand");
  const word = wordOf(name);
  if (word) return said(word, "name");
  // A thing somebody made by hand stands on no shelf. A pack thing never reaches this (the census).
  if (!section) return said(item.type === "weapon" ? "blade" : "leather", "hand-made");
  return null;
}

/** A worn thing that names no material but in its own words: a head, a shoulder, a hand, a leg, a foot, a waist, a wrist. */
function wornWord(name) {
  // 08 §11's leather pieces say what they are; its forged ones are metal (D-2656).
  if (/^leather /i.test(name)) return "leather";
  if (/gauntlets|crown|helm\b|girdle|legguards|pauldrons|sabatons|vambraces/i.test(name)) return "plate";
  if (/circlet|goggles/i.test(name)) return "ring";
  if (/mantle|sash|blindfold|leggings|hat\b|headdress/i.test(name)) return "cloth";
  if (/belt|boots|bracers|gloves/i.test(name)) return "leather";
  if (/mask/i.test(name)) return "wood";
  return null;
}

const shelfOf = section => SHELVES.find(([shelf]) => shelf.test(section)) ?? null;

/** What a thing sounds like: one of `MATERIALS`, or null for no sound. */
export function materialOf(item) {
  return materialRule(item)?.material ?? null;
}

/** The key a thing plays as it is picked up (`up`) or put down (`down`), or null. */
export function itemKey(item, way) {
  const material = materialOf(item);
  return material && (way === "up" || way === "down") ? `${material}-${way}` : null;
}

/* -------------------------------------------- */
/*  Coin                                         */
/* -------------------------------------------- */

/** The sound of a purse moving from `was` to `now` copper, either way, or null where it did not move. */
export function coinKey(was, now) {
  const moved = Math.abs((Number(now) || 0) - (Number(was) || 0));
  if (!moved) return null;
  return moved >= COINS_MANY ? "coins-many" : "coins-few";
}

/**
 * Does this client hear a character's coin move? The player whose character it is, or an owner of one
 * that is nobody's character. A GM hears only a write of their own on a sheet they have open.
 */
export function hearsCoin({ gm = false, own = false, others = false, owner = false, mine = false, open = false } = {}) {
  if (gm) return mine && open;
  return own || (owner && !others);
}

/* -------------------------------------------- */
/*  Whether one plays                            */
/* -------------------------------------------- */

/** Does this key play now: a known key, switched on, sound unlocked, and no echo of itself? */
export function maySound({ key, on = true, ready = true, last = null, now = 0 } = {}) {
  if (!Object.hasOwn(UI_SOUNDS, key ?? "")) return false;
  if (!on || !ready) return false;
  return last === null || now - last >= (REPEAT_OF[key] ?? REPEAT_MS);
}

/** Did this user press something in the last `ms`? */
export function actedWithin(at, now, ms = ACT_MS) {
  return at !== null && at !== undefined && now - at <= ms;
}

/** Did a write come back with something changed? An empty batch and a vetoed update did not. */
export function changed(result) {
  return Array.isArray(result) ? result.length > 0 : Boolean(result);
}
