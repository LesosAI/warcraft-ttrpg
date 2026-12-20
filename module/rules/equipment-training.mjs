/** Equipment training, shared by the creator, owned-item UI and roll defaults.
 * Armor access includes every lighter category (lead ruling, 2026-10-29).
 * Class tracks combine; only taken talents grant additional training.
 */
import { armorAccessFor } from "./class-talents.mjs";
import { strikeFor, weaponFacts } from "./strikes.mjs";
import { gripOf } from "./worn.mjs";
import { sectionParts } from "./weight.mjs";
import { meldsGear } from "./shapes.mjs";
import { isUnarmed } from "./unarmed.mjs";
import { AZEROTH } from "../config.mjs";

const ARMOR_ORDER = Object.keys(AZEROTH.armorCategories);
const sysOf = item => item?.system ?? item ?? {};

export function trainingProfile({ classes = [], talents = [], extraArmor = [], extraShields = false, rowOf = undefined } = {}) {
  const rows = classes.map(sysOf);
  const talentRows = talents.map(t => ({ name: t.name, ...sysOf(t) }));
  // `rowOf` is `armorAccessFor`'s own seam (its default is the talent table).
  const byTalent = armorAccessFor(talentRows, rowOf);
  const access = [...rows.flatMap(c => c.armor ?? []), ...extraArmor, ...byTalent.categories];
  const ceiling = Math.max(0, ...access.map(c => ARMOR_ORDER.indexOf(c)));
  return {
    known: rows.length > 0,
    armor: ARMOR_ORDER.slice(0, ceiling + 1),
    // A shield by class, or by a talent taken (D-855: Bronzed Steel's *carry a
    // shield*), or by the creator's talent pick (`extraShields`).
    shields: rows.some(c => c.shields === true) || extraShields === true || byTalent.shields,
    weapons: [...new Set(rows.flatMap(c => String(c.weapons ?? "").toLowerCase().split(",").map(s => s.trim()).filter(Boolean)))]
  };
}

/** Read active class tracks rather than treating every embedded class as active. */
export function actorTraining(actor) {
  const items = Array.from(actor?.items ?? []);
  const classes = actor?.classItems ?? (Array.isArray(actor?.system?.classes)
    ? actor.system.classes.map(c => items.find(i => (i.id ?? i._id) === c.itemId && i.type === "class")).filter(Boolean)
    : items.filter(i => i.type === "class"));
  const profile = trainingProfile({ classes, talents: items.filter(i => i.type === "talent") });
  return { ...profile, known: actor?.type === "character" && profile.known };
}

// **"blowguns"** is 02's Rogue row (D-2544; 08 §7: the blowgun is *carried by Ravenholdt's
// assassins*): the Blowgun by its launcher, and its darts through their `fits`.
function launcherAccess(launcher, access) {
  return access.includes("any") || (launcher === "bow" && access.includes("bows"))
    || (["crossbow", "heavyCrossbow", "handCrossbow"].includes(launcher) && access.includes("crossbows"))
    || (launcher === "firearm" && access.includes("firearms"))
    || (launcher === "blowgun" && access.includes("blowguns"));
}

/**
 * **08 §7's Light implements, by name, lowercased** (D-2545): the base a Classic find is converted onto
 * names one of these where the find is a held implement. `equipment-training.test.mjs` holds the list to
 * the weapons pack's Implement table both ways, so a new Light implement fails it until it is named here.
 */
export const LIGHT_IMPLEMENT_BASES = Object.freeze([
  "antler fetish", "censer", "moonwell stone", "orb", "rod", "sceptre", "sealed casket", "skull-set wand", "wand"
]);

/** Use the existing base/Classic classifier so a named dagger stays a dagger. */
export function weaponTraining(item, access = []) {
  if (access.includes("any") || item?.natural) return true;
  const sys = sysOf(item);
  const doc = item?.system ? item : { ...item, system: sys };
  // An unarmed strike is always trained (C15; D-1162): 08 §7's Unarmed and the Sovereign's Claws.
  if (isUnarmed(item) || isUnarmed({ ...item, system: sys })) return true;
  if (sys.launcher) return launcherAccess(sys.launcher, access);
  if (sys.fits?.length) return sys.fits.some(k => launcherAccess(k, access));
  const facts = weaponFacts(doc);
  const form = strikeFor(facts, { mode: "melee" }).form;
  const classic = String(facts.subclass ?? "").toLowerCase();
  // Classic's real subclass takes precedence over its conversion base/type.
  const type = classic === "dagger" ? "dagger" : (sys.weaponType ?? "");
  const words = [sys.identifier, item?.name, facts.base].filter(Boolean).join(" ").toLowerCase();
  const dagger = classic === "dagger" || type === "dagger" || form === "dagger";
  const sword = !dagger && (type === "sword" || ["sword", "shortsword", "greatsword", "rapier", "scimitar"].includes(form));
  const staff = type === "staff" || form === "quarterstaff" || classic === "staff";
  const mace = classic === "mace" || type === "mace" || form === "mace" || form === "wrench";
  const hammer = type === "hammer" || ["hammer", "warhammer", "maul"].includes(form);
  const axe = type === "axe" || ["axe", "greataxe", "thrown-axe"].includes(form);
  const polearm = type === "polearm" || classic === "polearm" || ["halberd", "scythe"].includes(form);
  // **"sickles"** and **"scythes"** are 02's Necromancer row (*Daggers, maces, staves, wands, sickles,
  // scythes*; the lead: *"Add sickles and scythes"*): the Sickle's form or a name holding
  // *sickle*, and the `scythe` form or a name holding *scythe* - the Scythe, the Amani war-scythe
  // and a Classic find named for one - and no other axe or polearm. A word the reader lacks gives
  // every such weapon the untrained Bane, which is how the Chronomancer's *swords* went live.
  const sickle = form === "sickle" || /\bsickles?\b/.test(words);
  const scythe = form === "scythe" || /scythe/.test(words);
  const light = /\bLight\b/i.test((sys.traits ?? []).join(" "));
  // **An implement held in one hand is a wand** (D-2545). 08 §7's Implements: *02-CHARACTER-OPTIONS
  // gives the Priest, the Mage and the Warlock proficiency in staves and wands, and these are the items
  // it means.* The Censer, the Orb, the Rod, the Antler fetish, the Sealed casket and the Moonwell stone
  // carry no weapon type and no *wand* in their names, so no class was trained in them. An item filed
  // under the Implement table with the Light trait counts under `wands`; the staff-shaped implements are
  // Versatile and already count under `staves`. MY READING: 08 gives an implement's grip by its table and
  // its trait; `gripOf` answers *hand-and-a-half* for the six Versatile implements and *one-handed* for the
  // rest by the table, so the grip cannot tell a wand from a staff and the Light trait is the test.
  // **A Classic find converted onto a Light implement counts too** (the code review): its section is
  // `Classic · <Zone>`, so the table test misses it, and its conversion base (`weaponFacts(doc).base`,
  // `Orb, one-handed`) is what names the implement. The Orb of the Forgotten Seer, Sapphiron's Left
  // Eye and the Royal Scepter of Vek'lor are the Priest's, the Mage's and the Warlock's as the Orb is.
  const implement = sectionParts(sys.source?.section).at(-1) === "Implement";
  const onLightImplement = LIGHT_IMPLEMENT_BASES.includes(String(facts.base ?? "").split(",")[0].trim().toLowerCase());
  const wand = classic === "wand" || /\bwand\b/.test(words) || (implement && light) || onLightImplement;
  const claw = type === "fist" || classic === "fist weapon" || /\bclaws?\b/.test(words);
  // **"glaives"** and **"fist weapons"** are 02's Demon Hunter row (*Glaives, blades, daggers, fist
  // weapons, scythes*; the lead, R10 and C1): 08's Glaive type or a name holding *glaive* (the
  // Moonglaive, the Warglaive, the seven glaives of C59), and 08's Fist type or a Classic fist weapon.
  const glaive = type === "glaive" || /glaive/.test(words);
  const fist = type === "fist" || classic === "fist weapon";
  // **"spears"** is 02's Soulwarden row (*Spears, polearms, swords, axes, thrown*; the three-classes plan):
  // 08's Spear type or the `spear` strike form, which holds the spear, the boar spear, the pike, the
  // lance, the trident and the javelin (`strikes.mjs`).
  const spear = type === "spear" || form === "spear" || /\bspears?\b/.test(words);
  const thrown = classic === "thrown" || (sys.traits ?? []).some(t => /^Thrown\b/i.test(t));
  const grip = gripOf(doc);
  const shortBlade = dagger || (sword && (form === "shortsword" || light));
  // **"light clubs"** is 02's Rogue row (D-2544; the lead: *"Light clubs"*): 08's Club type with the
  // Light trait, the `short blades` test, so the Club and the Blackjack and never the Greatclub, the
  // Ogre club or the Gordunni stone-club. **"whips"** is the Warlock's (D-2544): 08's Whip type.
  const lightClub = type === "club" && light;
  const whip = type === "whip";
  const oneHanded = ["light", "one-handed", "hand-and-a-half"].includes(grip);
  // **"swords"** is 02's Chronomancer row (*Daggers, swords, staves, wands*): every sword, short
  // or long, and no dagger, which is its own word on the same row (the live fix: the word was in
  // no branch, so every sword a Chronomancer drew carried the untrained Bane).
  // **The `one-handed` prefix** (D-2544; the lead: *"One-handed only"* for the Mage's and the Warlock's
  // swords and the Demon Hunter's axes): `one-handed <word>` matches what `<word>` matches, and only in
  // one hand - light, one-handed or hand-and-a-half, so a Versatile Longsword or Battleaxe counts and a
  // Greatsword or Greataxe does not. `one-handed melee` keeps its own meaning: *melee* is no word here.
  // A launcher is judged before this list, so the prefix reads melee words only (O-836 stays open).
  const wordMatches = word => {
    if (word !== "one-handed melee" && word.startsWith("one-handed ")) return oneHanded && wordMatches(word.slice("one-handed ".length));
    switch (word) {
      case "daggers": return dagger;
      case "swords": return sword;
      case "blades": return dagger || sword || type === "glaive";
      case "short blades": return shortBlade;
      case "staves": return staff;
      case "maces": return mace;
      case "hammers": return hammer;
      case "axes": return axe;
      case "polearms": return polearm;
      case "wands": return wand;
      case "claws": return claw;
      case "thrown": return thrown;
      case "sickles": return sickle;
      case "scythes": return scythe;
      case "glaives": return glaive;
      case "fist weapons": return fist;
      case "spears": return spear;
      case "light clubs": return lightClub;
      case "whips": return whip;
      case "one-handed melee": return oneHanded;
      default: return false;
    }
  };
  return access.some(wordMatches);
}

/** Null means no training warning. Gear and NPCs have no class-training penalty. */
export function trainingWarning(item, profile) {
  if (!item || !profile?.known) return null;
  const sys = sysOf(item);
  if (item.type === "armor") {
    if (sys.shield) return profile.shields ? null : "shield";
    return profile.armor.includes(sys.category ?? "none") ? null : "armor";
  }
  return item.type === "weapon" && !weaponTraining(item, profile.weapons) ? "weapon" : null;
}

/** One untrained Bane, naming every contributing item, not one Bane per item. */
export function untrainedForRoll(actor, { kind, weaponId = null } = {}) {
  const profile = actorTraining(actor);
  if (!profile.known) return [];
  const items = Array.from(actor?.items ?? []);
  const melded = meldsGear(actor?.shape?.kind);
  const using = items.filter(i => (kind === "attack" && weaponId && (i.id ?? i._id) === weaponId)
    || (!melded && i.type === "armor" && sysOf(i).equipped === true));
  return [...new Set(using.filter(i => trainingWarning(i, profile)).map(i => i.name))];
}
