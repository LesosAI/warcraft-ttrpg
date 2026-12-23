/**
 * **THE POISONS AND THE KIT AS THE GEAR PACK HELD THEM IN RELEASE 0.19.6** (`git show e68d9a76a:packs-src/gear/`),
 * generated from git by the groundwork's script and held to git by `rdr-migration.test.mjs`: each key the rework moved,
 * at its OLD value. Migration 0.20.0 writes a held copy's new value only where it still stores this one
 * (`rules/rdr-migration.mjs#poisonRestamp`); the new values are read off the pack copy, never typed here.
 */
export const OLD_POISONS = Object.freeze({
  "apothecarys-rot": Object.freeze({ dc: 15, description: "<p>Royal Apothecary Society work in a green glass vial, labeled in a cramped hand meant for one reader.</p><p><strong>Effect.</strong> Body Resilience DC 15 or 3 damage a turn for 4 turns</p><p><strong>Carried.</strong> 3 damage</p>" }),
  "blade-venom": Object.freeze({ rating: 2, cost: 200, description: "<p>Dull green paste in a horn box, laid along a blade with a wooden spatula.</p><p><strong>Effect.</strong> +2 damage on each hit</p><p><strong>Carried.</strong> Not carried</p>" }),
  "blinding-powder": Object.freeze({ dc: 12, description: "<p>Ground glass and quicklime in a paper twist, shaken dry along the flat of a blade.</p><p><strong>Effect.</strong> Reflex Resilience DC 12 or <strong>Blinded</strong> until their next turn</p><p><strong>Carried.</strong> <strong>Blinded</strong></p>" }),
  "crippling-poison": Object.freeze({ description: "<p>Thin and colorless, kept in a flat vial no longer than a finger and dabbed on with a rag.</p><p><strong>Effect.</strong> <strong>Slowed</strong> until the target's next turn</p><p><strong>Carried.</strong> <strong>Slowed</strong></p>" }),
  "deathweed-extract": Object.freeze({ dc: 14, description: "<p>Dark green and acrid, reduced from a weed the Forsaken cultivate in the Undercity's lower halls.</p><p><strong>Effect.</strong> Body Resilience DC 14 or 4 damage a turn for 3 turns</p><p><strong>Carried.</strong> 4 damage</p>" }),
  "dulling-oil": Object.freeze({ description: "<p>Cloudy grey oil that takes the shine off an edge as it goes on.</p><p><strong>Effect.</strong> Bane on the target's next Attack Test</p><p><strong>Carried.</strong> Bane on its first Attack Test each turn</p>" }),
  "fear-toxin": Object.freeze({ dc: 12, description: "<p>Black extract in a jar under a thick wax cap, opened out of doors.</p><p><strong>Effect.</strong> Spirit Resilience DC 12 or <strong>Frightened</strong> for a minute</p><p><strong>Carried.</strong> <strong>Frightened</strong></p>" }),
  "gordunni-gut-rot": Object.freeze({ description: "<p>Brewed by Gordunni ogres in an iron pot, a yellow-brown slop decanted into whatever is to hand.</p><p><strong>Effect.</strong> Body Resilience DC 13 or <strong>Slowed</strong> for a minute</p><p><strong>Carried.</strong> <strong>Slowed</strong></p>" }),
  "hobbling-toxin": Object.freeze({ dc: 14, description: "<p>Pale paste that sets stiff in any flask it is left in, scraped out with a knife.</p><p><strong>Effect.</strong> Body Resilience DC 14 or <strong>Entangled</strong> until their next turn</p><p><strong>Carried.</strong> <strong>Entangled</strong></p>" }),
  "loa-blessed-venom": Object.freeze({ dc: 14, description: "<p>Prepared by a Gurubashi priest over days of chanting, and stoppered in a bone vial bound with red cord.</p><p><strong>Effect.</strong> Body Resilience DC 14 or <strong>Poisoned 2</strong></p><p><strong>Carried.</strong> <strong>Poisoned 2</strong></p>" }),
  "mind-numbing-poison": Object.freeze({ description: "<p>Syrup the grey of dishwater, with no smell at all, squeezed from a lead tube.</p><p><strong>Effect.</strong> Bane on the target's next Casting Test</p><p><strong>Carried.</strong> Bane on its first Casting Test each turn</p>" }),
  "poisoners-kit": Object.freeze({ description: "<p>Glass, gloves, a cloth mask and a padded rack that holds each stoppered vial apart from the next.</p><p><strong>Notes.</strong> Brewing poison. @UUID[Compendium.azeroth-rpg.rules.JournalEntry.sMC3bRtrO9LTuHWB]{11-DOWNTIME}</p>" }),
  "rot-of-the-marsh": Object.freeze({ dc: 12, description: "<p>Swamp water boiled down to a green-black sludge that smells of everything rotting in the reeds.</p><p><strong>Effect.</strong> Body Resilience DC 12 or 1 Fatigue</p><p><strong>Carried.</strong> 1 Fatigue an hour, even in a fight</p>" }),
  "serpents-tears": Object.freeze({ dc: 13, description: "<p>Gathered a drop at a time from a serpent's fangs, clear and slow, until one vial holds a season's work.</p><p><strong>Effect.</strong> Body Resilience DC 13 or 2 damage a turn for 3 turns</p><p><strong>Carried.</strong> 2 damage</p>" }),
  "silencing-draught": Object.freeze({ dc: 14, description: "<p>Milky blue and thin, brushed along a blade's edge with a feather.</p><p><strong>Effect.</strong> Spirit Resilience DC 14 or <strong>Silenced</strong> for a turn</p><p><strong>Carried.</strong> <strong>Silenced</strong></p>" }),
  "spiders-kiss": Object.freeze({ dc: 12, description: "<p>Milked from a living spider into a small flask, and the label names which spider.</p><p><strong>Effect.</strong> Body Resilience DC 12 or <strong>Numbed</strong> for a minute</p><p><strong>Carried.</strong> <strong>Numbed</strong></p>" }),
  "widows-draught": Object.freeze({ dc: 16, description: "<p>Clear as water, sold by the drop in a black vial with a glass stopper ground to fit.</p><p><strong>Effect.</strong> Body Resilience DC 16 or 6 damage a turn for 3 turns</p><p><strong>Carried.</strong> 6 damage</p>" }),
  "wound-poison": Object.freeze({ description: "<p>Brown and tarry, worked into the groove of a blade cut to hold it.</p><p><strong>Effect.</strong> Halve all healing the target receives for a minute</p><p><strong>Carried.</strong> Halve all healing it receives</p>" })
});

/**
 * **RELEASE 0.19.6'S TALENT AND CLASS VALUES, AS HASHES** (`git show e68d9a76a:packs-src/{talents,classes}/`,
 * `rules/rdr-migration.mjs#valueHash` of each key `talentRestamp` and `classRestamp` may overwrite), held to git by
 * `rdr-migration.test.mjs`. Migration 0.20.0 still overwrites a differing key (the rework needs the new words) and
 * logs *differed from the old pack copy; overwritten* where the held value's hash is not this one: a GM's own edit.
 * Keyed by `className/identifier` as release 0.19.6 stored it (a renamed talent under its old identifier).
 */
export const OLD_TALENT_HASHES = Object.freeze({
  "Druid/savage-shift": Object.freeze({"identifier": "1qzu1nkuqwz", "effect": "1hb7qz5je7d", "ranks": "yfwyujuwr8", "requires": "1omwfhr5hyy", "tier": "emhgni9yrs", "branch": "1wmvfwmpb9q"}),
  "Druid/tranquillity": Object.freeze({"identifier": "23876flasv5", "effect": "1o6ngxpusti", "ranks": "emhgni9yrs", "requires": "1omwfhr5hyy", "tier": "czc8jzrpb7", "branch": "27yvhw1460c"}),
  "Druid/typhoon": Object.freeze({"identifier": "mkvrlyg8u1", "effect": "1kv9z4e6hy8", "ranks": "yfwyujuwr8", "requires": "1omwfhr5hyy", "tier": "czc8jzrpb7", "branch": "fa7v9x6qai"}),
  "Ranger/deadeye": Object.freeze({"identifier": "krcvlcog7c", "effect": "15iz8hxe3tl", "ranks": "emhgni9yrs", "requires": "12haplr504s", "tier": "12xjnegmj2u", "branch": "ed955wwxbi"}),
  "Ranger/deterrence": Object.freeze({"identifier": "259sba47ypr", "effect": "1hzja8aa8on", "ranks": "yfwyujuwr8", "requires": "1omwfhr5hyy", "tier": "yfwyujuwr8", "branch": "1bt46pgy0j7"}),
  "Ranger/longshot": Object.freeze({"identifier": "1qhx6vtt6tc", "effect": "ku1p0onkpg", "ranks": "yfwyujuwr8", "requires": "1omwfhr5hyy", "tier": "emhgni9yrs", "branch": "ed955wwxbi"}),
  "Ranger/master-of-the-land": Object.freeze({"identifier": "1rewisqzw6x", "effect": "ukeztpw1do", "ranks": "emhgni9yrs", "requires": "29dwzwttbmu", "tier": "12xjnegmj2u", "branch": "1bt46pgy0j7"}),
  "Ranger/master-of-wilds": Object.freeze({"identifier": "aiim0j1jlw", "effect": "1mxthpulvye", "ranks": "emhgni9yrs", "requires": "18dui8zevh1", "tier": "12xjnegmj2u", "branch": "1htwmx4bme"}),
  "Ranger/pack-tactics": Object.freeze({"identifier": "7bg9jbsrtf", "effect": "1fvbe8wtlyo", "ranks": "yfwyujuwr8", "requires": "1omwfhr5hyy", "tier": "yfwyujuwr8", "branch": "1htwmx4bme"}),
  "Ranger/sic-em": Object.freeze({"identifier": "24hxrtrc3qa", "effect": "17pn1g750xt", "ranks": "emhgni9yrs", "requires": "1omwfhr5hyy", "tier": "emhgni9yrs", "branch": "1htwmx4bme"}),
  "Ranger/snake-trap": Object.freeze({"identifier": "oszupizyqx", "effect": "1dbkzb66tiu", "ranks": "yfwyujuwr8", "requires": "v2xq6n6mp2", "tier": "yfwyujuwr8", "branch": "1bt46pgy0j7"}),
  "Ranger/steady-aim": Object.freeze({"identifier": "xr00v1r3bw", "effect": "1yos4s6h8ni", "ranks": "yfwyujuwr8", "requires": "1omwfhr5hyy", "tier": "emhgni9yrs", "branch": "ed955wwxbi"}),
  "Ranger/trapper": Object.freeze({"identifier": "12v5tfx4yik", "effect": "1xwyvm5uvie", "ranks": "emhgni9yrs", "requires": "1omwfhr5hyy", "tier": "emhgni9yrs", "branch": "1bt46pgy0j7"}),
  "Ranger/wing-clip": Object.freeze({"identifier": "1j0da3zphh6", "effect": "1psvt45ydtg", "ranks": "czc8jzrpb7", "requires": "1omwfhr5hyy", "tier": "emhgni9yrs", "branch": "1bt46pgy0j7"}),
  "Rogue/death-mark": Object.freeze({"identifier": "259lcsa5qcp", "effect": "kt5vprgmf7", "ranks": "emhgni9yrs", "requires": "1278t6ufknc", "tier": "12xjnegmj2u", "branch": "1wm33ntyu1n"}),
  "Rogue/deft-hands": Object.freeze({"identifier": "1v9j8rchv4g", "effect": "1ovpcqh8dbj", "ranks": "emhgni9yrs", "requires": "1omwfhr5hyy", "tier": "emhgni9yrs", "branch": "1wm33ntyu1n"}),
  "Rogue/ghostly-strike": Object.freeze({"identifier": "26vpr8irca1", "effect": "1atycv1i7b4", "ranks": "emhgni9yrs", "requires": "1omwfhr5hyy", "tier": "czc8jzrpb7", "branch": "2d9cfkjewcx"}),
  "Rogue/perfect-timing": Object.freeze({"identifier": "1quogno3gvq", "effect": "1f8k76tn7l", "ranks": "emhgni9yrs", "requires": "12rlzaz0rs6", "tier": "yfwyujuwr8", "branch": "y86zwoc22s"}),
  "Rogue/preparation": Object.freeze({"identifier": "2a9hc4j1ms", "effect": "3jzthisp5g", "ranks": "yfwyujuwr8", "requires": "25siep7slrd", "tier": "yfwyujuwr8", "branch": "2d9cfkjewcx"}),
  "Rogue/rupture": Object.freeze({"identifier": "cheqyrrhwh", "effect": "tcrlmfq44p", "ranks": "yfwyujuwr8", "requires": "1omwfhr5hyy", "tier": "2c7vx37k0vh", "branch": "1wm33ntyu1n"}),
  "Rogue/shackle": Object.freeze({"identifier": "10uk3up83na", "effect": "lhllt5jy20", "ranks": "yfwyujuwr8", "requires": "1omwfhr5hyy", "tier": "czc8jzrpb7", "branch": "6l7tty1m33"}),
  "Rogue/shadow-dance": Object.freeze({"identifier": "3tdpuuhpc9", "effect": "p9botvsnbu", "ranks": "yfwyujuwr8", "requires": "sad6gwk8lp", "tier": "czc8jzrpb7", "branch": "2d9cfkjewcx"}),
  "Rogue/supercharge": Object.freeze({"identifier": "29ah100mkvn", "effect": "6stav5i1i6", "ranks": "yfwyujuwr8", "requires": "1omwfhr5hyy", "tier": "2c7vx37k0vh", "branch": "nupds397md"})
});

/** The same for the three classes the rework rewrote, keyed by identifier. */
export const OLD_CLASS_HASHES = Object.freeze({
  "druid": Object.freeze({"description": "14c3xrzvvln", "features": "1ci9llyog0n", "forms": "1c6t6fa3sea"}),
  "ranger": Object.freeze({"description": "1q9uekamzsr", "features": "1tw2ry8ikjm", "forms": "1mjsfpb3rfi"}),
  "rogue": Object.freeze({"description": "vfsk75dpy4", "features": "sdqjnxh6aa", "forms": "1mjsfpb3rfi"})
});
