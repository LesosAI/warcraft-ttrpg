/**
 * **THE VOIDCALLER'S SPELLS, AND WHAT EACH ONE DOES AT THE TABLE** (07 §14, *Restricted Voidcaller*; the
 * three-classes plan, VC-C). Pure: no Foundry imports (CLAUDE.md §3).
 *
 * Most of the Voidcaller's spells ride the doors every spell already rides, off the descriptors the parser
 * stamps on the pack (`tools/parse-book/spells.mjs`): the card's damage and its Resist (`damage`, `test`,
 * `onFail`), the forced move (`rules/forced-movement.mjs#readForced`), the escape (`rules/escapes.mjs`), the
 * area's tick (`areaTick`) and its ground (`areaGround`), the upkeep (`rules/upkeep.mjs`). What no descriptor
 * carries is read here, off 07's own words, and written by `effects/voidcaller-spells.mjs`:
 * - *A creature with no mind is unaffected* / *takes the damage and nothing else* (`readMindless`): a mindless
 *   creature's failure lays nothing (and, for *unaffected*, its tick lays nothing either);
 * - the tick a FAILED Test lays (`readFailTick`): Gnawing Whisper's 2 Shadow for the minute, with its repeat Test
 *   on the carrier, and Drowning Dark's 4 Shadow riding the Entangled the failure laid;
 * - Breaking Point's *if it is **Frightened** of you, it is also **Stunned*** (`readAlsoStunned`);
 * - Voice That Breaks' *takes only one Half-Action on its next turn* (`readHalfOnly`, `halfOnlyTurn`);
 * - False Friend's Boon on Persuasion and Deception against the creature it Charmed (`readCharmBoon`).
 *
 * **`VC_SPELL_AUTOMATION` IS THE CENSUS** (`voidcaller-spells.test.mjs`), in the Necromancer's shape
 * (`necromancer-spells.mjs`): every spell the Voidcaller may hold - the 28 07 §14 restricts to it, the 27 Shadow
 * spells it shares with the Priest and the Warlock, and the three open ones - names the doors that carry it, a
 * `table` clause, or a `reason` under a ceiling that may only fall. `VC_SPELL_DOORS` names each door's call site
 * BY FUNCTION, comments blanked.
 */

/** HTML to one flat line, bold kept as `**`. */
function flat(text) {
  return String(text ?? "").replace(/<\/?(?:strong|b)>/g, "**").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

/** HTML to one flat line, bold dropped. */
const plain = text => flat(text).replace(/\*\*/g, "");

/** A whole number at or above nothing. */
const whole = v => Math.max(0, Math.trunc(Number(v)) || 0);

/* ------------------------------------------------------------------ */
/*  Whose cast the Voidcaller doors carry                              */
/* ------------------------------------------------------------------ */

/** The class's name as 07's Restricted line and `system.classes` write it. */
export const VOIDCALLER = "Voidcaller";

/** **THE 28 SPELLS 07 §14 RESTRICTS TO THE VOIDCALLER**, by identifier in 07's order (tier 1 to 5). */
export const VC_OWN_SPELLS = Object.freeze([
  "unsound-word", "gnawing-whisper", "clutching-dark", "lidless-watch", "shudder", "false-friend", "glimpse", "overheard-thoughts",
  "voice-that-breaks", "seizing-dark", "gibbering-chorus", "night-terror", "what-the-walls-heard", "lure-of-the-deep", "pall-of-whispers",
  "the-ground-opens", "riot-of-voices", "drowning-dark", "breaking-point", "hollow-calm", "devouring-dark",
  "sight-of-the-deep", "the-deep-rises", "between-the-walls", "lost-in-the-dark",
  "gaze-of-cthun", "madness-of-yogg-saron", "nzoths-maw"
]);

/** **THE 27 SHADOW SPELLS THE VOIDCALLER SHARES** with the Priest and the Warlock (07's Restricted lines name it). */
export const VC_SHARED_SPELLS = Object.freeze([
  "fear", "mind-blast", "mind-vision", "psychic-scream", "shadow-walk",
  "borrowed-voice", "distant-mind", "horrify", "mind-flay", "mind-sear", "mind-soothe", "phantom-footsteps", "umbra",
  "dominate", "mindfetter", "nightreach", "thoughtsteal",
  "blackout", "dispersion", "puppet", "rewrite", "void-tide",
  "entropy", "faceless", "the-deep", "void-eruption", "void-rift"
]);

/** The three open Shadow spells every Shadow caster may learn (an empty Restricted line names the three classes). */
export const VC_OPEN_SPELLS = Object.freeze(["shadow-ward", "dark-passage", "the-whisper"]);

/**
 * Whether the Voidcaller doors carry this cast: a spell the Voidcaller ALONE holds for any caster (a creature's
 * Spells line included); a spell it shares only where the caster holds the Voidcaller class. None of the shared
 * spells has a Voidcaller door, so the Priest and the Warlock cast them exactly as before.
 *
 * @param {string[]} spellClasses   the spell's `system.classes`
 * @param {string[]} casterClasses  the caster's class names; none for a creature
 */
export function voidcallerCaster(spellClasses = [], casterClasses = []) {
  const classes = Array.isArray(spellClasses) ? spellClasses : [];
  if (!classes.includes(VOIDCALLER)) return false;
  if (classes.every(c => c === VOIDCALLER)) return true;
  return (Array.isArray(casterClasses) ? casterClasses : []).includes(VOIDCALLER);
}

/**
 * **THE CAST IS ONE A VOIDCALLER DOOR CARRIES**: in scope and one of the 28 (the hot path's predicate, asked before
 * the module loads).
 *
 * @param {{classes?: string[], identifier?: string}} sys
 * @param {string[]} casterClasses
 */
export function vcSpellCast(sys = {}, casterClasses = []) {
  return VC_OWN_SPELLS.includes(sys?.identifier) && voidcallerCaster(sys?.classes ?? [], casterClasses);
}

/** Whether a spell card's flags carry a Voidcaller plan (the Resist door's guard, read before any import). */
export function vcCardFlags(flags = {}) {
  return Boolean(flags && flags.kind === "spell" && flags.voidcallerSpell && typeof flags.voidcallerSpell === "object");
}

/* ------------------------------------------------------------------ */
/*  07 §14's words, read                                               */
/* ------------------------------------------------------------------ */

/**
 * **A CREATURE WITH NO MIND** (07 §14): `unaffected` for *A creature with no mind is unaffected*, `damage` for *A
 * creature with no mind takes the damage and nothing else*, null where the entry says neither.
 * @returns {"unaffected"|"damage"|null}
 */
export function readMindless(effect = "") {
  const t = plain(effect);
  if (/\bA creature with no mind is unaffected\b/.test(t)) return "unaffected";
  // Night Terror's *A creature that does not sleep, and a creature with no mind, is unaffected* (VC-C2).
  if (/\band a creature with no mind, is unaffected\b/.test(t)) return "unaffected";
  if (/\bA creature with no mind takes the damage and nothing else\b/.test(t)) return "damage";
  return null;
}

/**
 * **WHAT A MINDLESS RESISTER IS SPARED** (07 §14): every condition and rider the failure lays, and for an
 * *unaffected* entry the damage too. Null where the creature has a mind or the entry spares nothing.
 *
 * @param {"unaffected"|"damage"|null} read
 * @param {boolean} mindless
 * @returns {{statuses: true, damage: boolean}|null}
 */
export function mindlessSpares(read, mindless) {
  if (!mindless || !read) return null;
  return { statuses: true, damage: read === "unaffected" };
}

/**
 * **THE TICK A FAILED TEST LAYS** (07 §14): Gnawing Whisper's *On a failure it takes 2 Shadow damage at the start of
 * each of its turns for the duration* (`span: "duration"`, ended by the repeat Test on its own carrier), and Drowning
 * Dark's *On a failure it is **Entangled** while you are sustaining this spell, and it takes 4 Shadow damage at the
 * start of each of its turns* (`span: "sustain"`, riding the Entangled the failure laid).
 * @returns {{amount: number, type: string, span: "duration"|"sustain", rides: string|null, repeats: boolean}|null}
 */
export function readFailTick(effect = "") {
  const t = flat(effect);
  const repeats = /\bIt repeats the Test at the end of each of its turns, and a success ends the spell\b/.test(t);
  let m = /\bOn a failure it takes (\d+) ([A-Z][a-z]+) damage at the start of each of its turns for the duration\b/.exec(t);
  if (m) return { amount: Number(m[1]), type: m[2].toLowerCase(), span: "duration", rides: null, repeats };
  m = /\bOn a failure it is \*\*(\w+)\*\* while you are sustaining this spell, and it takes (\d+) ([A-Z][a-z]+) damage at the start of each of its turns\b/.exec(t);
  if (m) return { amount: Number(m[2]), type: m[3].toLowerCase(), span: "sustain", rides: m[1].toLowerCase(), repeats };
  return null;
}

/**
 * The tick record a failed Test lays (`effects/ticks.mjs`' carrier), in Inner Demon's shape: `rounds` the minute for
 * a timed span, null for a Sustain (it ends with the Sustain, through the condition it rides).
 */
export function failTick(read, { rounds = 10, source = null, cast = null, name = "", castUuid = null } = {}) {
  if (!read) return null;
  return {
    kind: "damage", type: read.type, amount: whole(read.amount), rounds: read.span === "sustain" ? null : Math.max(1, whole(rounds) || 10),
    until: "", when: "startOfTurn", spellpower: false, source, castUuid, cast, name: String(name ?? "")
  };
}

/**
 * **BREAKING POINT** (*It takes 7 Shadow damage, and on a failure, if it is **Frightened** of you, it is also
 * **Stunned** until the end of its next turn*): the condition the creature must already carry from the caster, and
 * the one the failure then lays.
 * @returns {{holds: string, of: "caster", lays: string, until: "endOfNextTurn"}|null}
 */
export function readAlsoStunned(effect = "") {
  const m = /\bon a failure, if it is \*\*(\w+)\*\* of you, it is also \*\*(\w+)\*\* until the end of its next turn\b/i.exec(flat(effect));
  return m ? { holds: m[1].toLowerCase(), of: "caster", lays: m[2].toLowerCase(), until: "endOfNextTurn" } : null;
}

/**
 * Whether a creature is Frightened of a caster: an active effect holding the status whose origin, laying caster or
 * escape names that caster. A Frightened with no source named counts for nobody.
 *
 * @param {Array<{statuses?: Iterable<string>, origin?: string|null, flags?: object, disabled?: boolean, active?: boolean}>} effects
 * @param {string} status
 * @param {string|null} casterUuid
 */
export function heldOf(effects = [], status = "frightened", casterUuid = null) {
  if (!casterUuid) return false;
  return (effects ?? []).some(e => {
    if (!e || e.disabled === true || e.active === false || ![...(e.statuses ?? [])].includes(status)) return false;
    const f = e.flags?.["azeroth-rpg"] ?? {};
    const laid = Array.isArray(f.laidBy) ? f.laidBy : [];
    return [e.origin, ...laid, f.escape?.by].some(u => typeof u === "string" && u && (u === casterUuid || u.startsWith(`${casterUuid}.`)));
  });
}

/** **VOICE THAT BREAKS** (*on a failure it also takes only one Half-Action on its next turn*). */
export function readHalfOnly(effect = "") {
  return /\bon a failure it also takes only one Half-Action on its next turn\b/.test(plain(effect));
}

/** The flag the mark Voice That Breaks lays wears: `{by, source}`. */
export const HALF_ONLY_FLAG = "vcHalfOnly";

/**
 * The Half-Actions a turn opens with, under Voice That Breaks' mark: one where the mark stands, else what the
 * combatant takes of its own (`null` is 05's two, left to `freshTurn`).
 *
 * @param {Array<{flags?: object, disabled?: boolean, active?: boolean}>} effects
 * @param {number|null} own
 */
export function halfOnlyTurn(effects = [], own = null) {
  const marked = (effects ?? []).some(e => e && e.disabled !== true && e.active !== false && e.flags?.["azeroth-rpg"]?.[HALF_ONLY_FLAG]);
  if (!marked) return own;
  return Math.min(Number.isInteger(own) ? own : 2, 1);
}

/**
 * **FALSE FRIEND'S BOON** (*While it is Charmed, you have a Boon on Persuasion and Deception Tests to talk it into
 * something that would not harm it*).
 * @returns {{condition: string, skills: string[]}|null}
 */
export function readCharmBoon(effect = "") {
  const m = /\bWhile it is (\w+), you have a Boon on (\w+) and (\w+) Tests to talk it into something that would not harm it\b/.exec(plain(effect));
  return m ? { condition: m[1].toLowerCase(), skills: [m[2].toLowerCase(), m[3].toLowerCase()] } : null;
}

/** The flag a False Friend Charmed wears: `{by, source}`. */
export const FALSE_FRIEND_FLAG = "vcFalseFriend";

/**
 * The Boon a skill Test takes against a creature the roller's False Friend Charmed: one, on Persuasion and
 * Deception, while the Charmed stands; null otherwise.
 *
 * @param {Array<object>} targetEffects  the target's effects
 * @param {string|null} rollerUuid
 * @param {string|null} skill
 */
export function falseFriendBoon(targetEffects = [], rollerUuid = null, skill = null) {
  if (!rollerUuid || !["persuasion", "deception"].includes(skill)) return null;
  const held = (targetEffects ?? []).some(e => e && e.disabled !== true && e.active !== false && [...(e.statuses ?? [])].includes("charmed")
    && e.flags?.["azeroth-rpg"]?.[FALSE_FRIEND_FLAG]?.by === rollerUuid);
  return held ? { boons: 1 } : null;
}

/** False Friend's span out of a fight (*or for 1 minute if it is not in a fight*), in minutes, or null. */
export function readOutOfFightMinutes(effect = "") {
  const m = /\bor for (\d+) minutes? if it is not in a fight\b/.exec(plain(effect));
  return m ? Number(m[1]) : null;
}

/**
 * **WHERE A VOIDCALLER SPELL'S DAMAGE IS NOT THE CAST'S** (`area-ticks.mjs#castDealsDamage`): Gnawing Whisper's and
 * Drowning Dark's number lands at the failed creature's turns (the failed Test's tick), and Pall of Whispers' and The
 * Deep Rises' at each creature's turn in the area (the area's Test). The card deals none of them at the cast.
 *
 * @param {{effect?: string, identifier?: string}} sys
 */
export function vcDamageNotCast(sys = {}) {
  if (readFailTick(sys?.effect ?? "")) return true;
  return ["pall-of-whispers", "the-deep-rises"].includes(sys?.identifier);
}

/* ------------------------------------------------------------------ */
/*  The census                                                         */
/* ------------------------------------------------------------------ */

/**
 * **EVERY SPELL THE VOIDCALLER MAY HOLD, THE DOORS THAT CARRY IT, AND WHAT IS NOT BUILT YET**. `doors` names the
 * machinery (a descriptor the pack carries, or a door by name); `table` is a clause left to the GM; `reason` says
 * what is not built, under `VC_SPELL_REASON_CEILING`, which may only fall. A shared spell names `shared:asCast`: the
 * Voidcaller casts it through the same doors as its home class, and no Voidcaller door touches it.
 */
export const VC_SPELL_AUTOMATION = Object.freeze({
  /* ---- 07 §14, tier 1 ---- */
  "unsound-word": { doors: ["card:damage", "card:resist", "onFail:frightened", "vc:mindless"] },
  "gnawing-whisper": { doors: ["card:resist", "vc:mindless", "vc:failTick", "vc:spellEscape"] },
  "clutching-dark": { doors: ["card:resist", "onFail:entangled", "forced:fail"] },
  "lidless-watch": { doors: ["upkeep:mana", "vc:lidless"] },
  "shudder": { doors: ["card:damage", "card:resist", "onFail:frightened", "vc:mindless"] },
  "false-friend": { doors: ["card:resist", "onFail:charmed", "vc:mindless", "vc:charmBoon"] },
  "glimpse": { doors: ["card:resist", "onFail:blinded", "vc:mindless"] },
  "overheard-thoughts": { doors: ["card:resist", "vc:mindless", "vc:overheard"], reason: "the GM tells the caster, in a few words each, what the target has thought about and wanted in the last 10 minutes (the page's own call; the door prompts the GM)" },
  /* ---- 07 §14, tier 2 ---- */
  "voice-that-breaks": { doors: ["card:damage", "card:resist", "vc:mindless", "vc:halfOnly"] },
  "seizing-dark": { doors: ["card:resist", "onFail:entangled", "forced:fail"] },
  "gibbering-chorus": { doors: ["card:damage", "card:resist", "vc:mindless", "vc:compelled"] },
  "night-terror": { doors: ["card:resist", "vc:mindless", "vc:nightTerror"] },
  "what-the-walls-heard": { doors: ["vc:wallsHeard"], reason: "the GM chooses which three things said aloud in the area during the last day the caster hears (the page's own call; the door prompts the GM)" },
  "lure-of-the-deep": { doors: ["card:resist", "vc:mindless", "vc:lure"] },
  "pall-of-whispers": { doors: ["areaTick", "upkeep:mana"] },
  /* ---- 07 §14, tier 3 ---- */
  "the-ground-opens": { doors: ["areaTick", "areaGround:difficult", "upkeep:mana"] },
  "riot-of-voices": { doors: ["card:resist", "vc:mindless", "vc:compelled"] },
  "drowning-dark": { doors: ["card:resist", "onFail:entangled", "vc:failTick", "escape:turnEnd", "upkeep:mana"] },
  "breaking-point": { doors: ["card:damage", "card:resist", "vc:mindless", "vc:alsoStunned"] },
  "hollow-calm": { doors: ["vc:hollowCalm"] },
  "devouring-dark": { doors: ["vc:devour"] },
  /* ---- 07 §14, tier 4 ---- */
  "sight-of-the-deep": { doors: ["card:damage", "card:resist", "onFail:frightened", "escape:turnEnd", "vc:mindless"] },
  "the-deep-rises": { doors: ["areaTick", "upkeep:mana"] },
  "between-the-walls": { doors: ["vc:between"], reason: "the GM decides whether anything in the dark noticed you pass, and what it does about it (the page's own call); the move to a place within 10 miles is the table's token move" },
  "lost-in-the-dark": { doors: ["card:resist", "onFail:stunned", "escape:turnEnd", "vc:mindless", "upkeep:mana"] },
  /* ---- 07 §14, tier 5 ---- */
  "gaze-of-cthun": { doors: ["areaTick", "upkeep:mana", "vc:gaze"] },
  "madness-of-yogg-saron": { doors: ["card:resist", "vc:mindless", "vc:compelled", "vc:spellEscape"] },
  "nzoths-maw": { doors: ["card:resist", "vc:maw"] },
  /* ---- the 27 spells the Voidcaller shares ---- */
  "fear": { doors: ["shared:asCast", "card:resist", "onFail:frightened"] },
  "mind-blast": { doors: ["shared:asCast", "card:damage", "card:resist", "onFail:slowed"] },
  "mind-vision": { doors: ["shared:asCast", "card:resist"] },
  "psychic-scream": { doors: ["shared:asCast", "card:resist", "onFail:frightened"] },
  "shadow-walk": { doors: ["shared:asCast"] },
  "borrowed-voice": { doors: ["shared:asCast"] },
  "distant-mind": { doors: ["shared:asCast", "card:resist"] },
  "horrify": { doors: ["shared:asCast", "card:resist", "onFail:stunned"] },
  "mind-flay": { doors: ["shared:asCast", "card:damage", "tick"] },
  "mind-sear": { doors: ["shared:asCast", "card:damage", "card:resist"] },
  "mind-soothe": { doors: ["shared:asCast", "card:resist"] },
  "phantom-footsteps": { doors: ["shared:asCast", "card:resist"] },
  "umbra": { doors: ["shared:asCast"] },
  "dominate": { doors: ["shared:asCast", "card:resist", "onFail:charmed"] },
  "mindfetter": { doors: ["shared:asCast", "card:resist"] },
  "nightreach": { doors: ["shared:asCast"] },
  "thoughtsteal": { doors: ["shared:asCast", "card:resist"] },
  "blackout": { doors: ["shared:asCast", "areaTick"] },
  "dispersion": { doors: ["shared:asCast"] },
  "puppet": { doors: ["shared:asCast", "card:resist"] },
  "rewrite": { doors: ["shared:asCast", "card:resist"] },
  "void-tide": { doors: ["shared:asCast", "card:damage", "card:resist"] },
  "entropy": { doors: ["shared:asCast", "card:damage"] },
  "faceless": { doors: ["shared:asCast", "card:resist"] },
  "the-deep": { doors: ["shared:asCast", "areaTick"] },
  "void-eruption": { doors: ["shared:asCast", "card:damage", "card:resist", "onFail:stunned"] },
  "void-rift": { doors: ["shared:asCast", "card:damage", "areaTick"] },
  /* ---- the three open Shadow spells ---- */
  "shadow-ward": { doors: ["shared:asCast"] },
  "dark-passage": { doors: ["shared:asCast"] },
  "the-whisper": { doors: ["shared:asCast"] }
});

/** How many spells leave a clause to the table: none yet. A ceiling that may only fall. */
export const VC_SPELL_TABLE_CEILING = 0;

/** How many spells carry a `reason` - something of theirs not built yet. A ceiling that may only fall. */
export const VC_SPELL_REASON_CEILING = 3;

/**
 * **A DESCRIPTOR DOOR**: a label the pack's own descriptor proves (`voidcaller-spells.test.mjs` reads the spell's YAML
 * for it), and the generic card or area door every spell rides.
 */
export const VC_DESCRIPTOR_PREFIXES = Object.freeze(["card:damage", "card:resist", "onFail:", "areaTick", "areaGround:", "tick"]);

/**
 * **WHERE EVERY OTHER DOOR IS CALLED**: a label a row names that no descriptor proves, with the call sites that carry
 * it - each `{file, fn, contains}` a fragment the census finds INSIDE the named function of that file, comments
 * blanked (`tools/strip-comments.mjs`), so a label is a caller.
 */
export const VC_SPELL_DOORS = Object.freeze({
  "shared:asCast": [
    { file: "module/dice/workflows.mjs", fn: "castSpell", contains: "const vcCast = vcSpellCast(sys, actor?.classNames ?? []);" }
  ],
  "upkeep:mana": [
    { file: "module/dice/workflows.mjs", fn: "castSpell", contains: "upkeep: readUpkeep(sys.effect)" },
    { file: "module/documents/combat.mjs", fn: "_turnTicks", contains: "upkeepOf(entry, actor.items?.get?.(entry?.spellId)?.system ?? null)," }
  ],
  "escape:turnEnd": [
    { file: "module/dice/chat.mjs", fn: "rollResists", contains: "if (effect && escape?.condition === id) await effect.setFlag(\"azeroth-rpg\", ESCAPE_FLAG, escape);" },
    { file: "module/documents/combat.mjs", fn: "_onEndTurn", contains: "await this._escapePrompts(combatant, \"turnEnd\")" }
  ],
  "forced:fail": [
    { file: "module/dice/chat.mjs", fn: "rollResists", contains: "const forced = cleanForced(flags.forced ?? null);" }
  ],
  "vc:mindless": [
    { file: "module/dice/chat.mjs", fn: "rollResists", contains: "const vcSpared = vcCardFlags(flags) ? mindlessSpares(flags.voidcallerSpell.mindless ?? null, hasNoMind(actor.system ?? {})) : null;" },
    { file: "module/effects/voidcaller-spells.mjs", fn: "vcSpellAfterResist", contains: "if (mindlessSpares(plan.mindless ?? null, hasNoMind(actor.system ?? {}))) return lines;" }
  ],
  "vc:failTick": [
    { file: "module/effects/voidcaller-spells.mjs", fn: "vcSpellAfterResist", contains: "const read = readFailTick(effect);" },
    { file: "module/dice/chat.mjs", fn: "rollResists", contains: "await vcSpellAfterResist({ message, actor, maker: casterOf(message), laid: laidByFailure, result });" }
  ],
  "vc:spellEscape": [
    { file: "module/effects/voidcaller-spells.mjs", fn: "vcSpellAfterResist", contains: "[ESCAPE_FLAG]: escapeRecord({ condition: SPELL_ESCAPE, on: \"turnEnd\", resilience: plan.resilience ?? \"spirit\", banes: 0 }," },
    { file: "module/rules/escapes.mjs", fn: "escapeOfEffect", contains: "if (escape?.condition === SPELL_ESCAPE)" }
  ],
  "vc:alsoStunned": [
    { file: "module/effects/voidcaller-spells.mjs", fn: "vcSpellAfterResist", contains: "const also = readAlsoStunned(effect);" }
  ],
  "vc:halfOnly": [
    { file: "module/effects/voidcaller-spells.mjs", fn: "vcSpellAfterResist", contains: "if (readHalfOnly(effect)) {" },
    { file: "module/documents/combat.mjs", fn: "_turnFacts", contains: "halfActions: halfOnlyTurn(this.actor?.effects ?? [], this._ownHalfActions())" }
  ],
  "vc:lidless": [
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "registerVcSpellStateHooks", contains: "if (lidless(effect)) syncLidless(actor)" },
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "syncLidless", contains: "const out = lidlessPatch(doc, read);" },
    { file: "module/applications/roll-dialog.mjs", fn: "prepareRoll", contains: "const lidless = lidlessLine([...(actor.effects ?? [])], { kind: test.kind ?? \"skill\", skill: spec.skill ?? null });" }
  ],
  "vc:compelled": [
    { file: "module/effects/voidcaller-spells.mjs", fn: "vcSpellAfterResist", contains: "lines.push(...await vcStatesAfterResist({ message, actor, caster }));" },
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "vcStatesAfterResist", contains: "const compelled = readCompelled(effect);" },
    { file: "module/dice/workflows.mjs", fn: "rollTest", contains: "vcCompelledAttack({ actor, list, combatant: vcCompelledHere })" },
    { file: "module/dice/workflows.mjs", fn: "rollTest", contains: "vcCompelledSpent({ actor, combatant: vcCompelledHere })" },
    { file: "module/dice/workflows.mjs", fn: "spendTurnBudget", contains: "const why = compelledRefusal({ mark, onTurn: combatant.isCurrentTurn === true, isAttack: spendOptions?.isAttack === true });" },
    { file: "module/dice/workflows.mjs", fn: "turnBudgetRefusal", contains: "compelledRefusal({ mark: stateOf([...(actor?.effects ?? [])], VC_STATE.compelled)" }
  ],
  "vc:nightTerror": [
    { file: "module/effects/voidcaller-spells.mjs", fn: "judgeVcSpell", contains: "const states = await judgeVcStates({ actor, spell, list, source });" },
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "judgeVcStates", contains: "const why = nightTerrorRefusal({" },
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "vcStatesAfterResist", contains: "if (readNightTerror(effect, flags.duration?.text ?? \"\")) {" },
    { file: "module/documents/actor.mjs", fn: "longRest", contains: "const spoiled = await nightTerrorAtRest(this);" },
    { file: "module/rules/rest.mjs", fn: "longRest", contains: "const starved = withheld === true || spoiled === true;" }
  ],
  "vc:lure": [
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "judgeVcStates", contains: "if (lurePointRefusal(feetToPoint(token, p), lure.feet) === null) return true;" },
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "vcStatesAfterResist", contains: "[VC_BAR_FLAG]: { reaction: true, source: spell }," },
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "vcSpellsTurnStart", contains: "const feet = lureMoveFeet({ speed, toPoint: feetToPoint(token, lure.point) });" },
    { file: "module/documents/combat.mjs", fn: "_onStartTurn", contains: "m.vcSpellsTurnStart(combatant)" },
    { file: "module/documents/actor.mjs", fn: "_legendaryAfterBlow", contains: "e.flags?.[\"azeroth-rpg\"]?.[ENDS_ON_DAMAGE_FLAG]" }
  ],
  "vc:hollowCalm": [
    { file: "module/effects/inflict.mjs", fn: "inflictHere", contains: "if (hollowCalmRefuses([...(victim.effects ?? [])], id, byUuid))" },
    { file: "module/dice/chat.mjs", fn: "rollResists", contains: "if (hollowCalmRefuses([...(actor.effects ?? [])], id, casterOf(message)?.uuid ?? null)) {" },
    { file: "module/dice/chat.mjs", fn: "rollResists", contains: "const calmBoon = hollowCalmBoon([...(actor.effects ?? [])], { resilience, lays: calmLays });" },
    { file: "module/dice/chat.mjs", fn: "applyConditionFromCard", contains: "if (layer && hollowCalmRefuses([...(actor.effects ?? [])], id, layer.uuid ?? null)) {" },
    { file: "module/effects/area-strikes.mjs", fn: "landCondition", contains: "if (hollowCalmRefuses([...(actor.effects ?? [])], id, caster?.uuid ?? null)) return null;" }
  ],
  "vc:devour": [
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "registerVcSpellStateHooks", contains: "devourArea(region)" },
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "devourArea", contains: "const picks = devourPicks(rows, read.maxTier);" },
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "devourArea", contains: "murmurGain: \"devouringDark\"" }
  ],
  "vc:between": [
    { file: "module/dice/workflows.mjs", fn: "castSpell", contains: "raiseLines.push(...await vcStatesAfterCast({ actor, spell, plan: vcPlan, list }));" },
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "vcStatesAfterCast", contains: "readWallsFatigue(sys.effect)" },
    { file: "module/dice/chat.mjs", fn: "rollResists", contains: "vcSpellPromptAfter({ message, actor, passed })" },
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "vcSpellPromptAfter", contains: "\"system.fatigue\": (Number(actor.system?.fatigue) || 0) + fatigue" }
  ],
  "vc:gaze": [
    { file: "module/effects/demon-hunter-sight.mjs", fn: "dhRevealTo", contains: "for (const uuid of cthunSeersOf(doc)) out.add(uuid);" },
    { file: "module/effects/demon-hunter-sight.mjs", fn: "cthunSeersOf", contains: "out.push(...gazeSeers({" }
  ],
  "vc:maw": [
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "vcStatesAfterResist", contains: "const maw = readMaw(effect);" },
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "registerVcSpellStateHooks", contains: "if (maw(effect)) mawSink(actor)" },
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "registerVcSpellStateHooks", contains: "mawReturn(actor, effect.flags[SCOPE][VC_STATE.maw])" },
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "vcSpellsTurnEnd", contains: "const lines = await strikeFromArea({" },
    { file: "module/documents/combat.mjs", fn: "_onEndTurn", contains: "m.vcSpellsTurnEnd(combatant)" },
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "vcSpellsTurnStart", contains: "if (stateOf(effects, VC_STATE.maw)) {" }
  ],
  "vc:overheard": [
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "judgeVcStates", contains: "const why = mindstaticRefusal({" },
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "vcStatesAfterResist", contains: "if (id === VC_STATE_SPELLS.overheard) {" }
  ],
  "vc:wallsHeard": [
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "judgeVcStates", contains: "if (wallsHeardRefusal(actor.getFlag?.(SCOPE, VC_STATE.wallsHeard) ?? [], {" },
    { file: "module/effects/voidcaller-spell-states.mjs", fn: "vcStatesAfterCast", contains: "wallsHeardRecord(actor.getFlag(SCOPE, VC_STATE.wallsHeard) ?? [], at," }
  ],
  "vc:charmBoon": [
    { file: "module/effects/voidcaller-spells.mjs", fn: "vcSpellAfterResist", contains: "const charm = readCharmBoon(effect);" },
    { file: "module/applications/roll-dialog.mjs", fn: "skillTargetBoons", contains: "const friend = uuid ? falseFriendBoon(fromUuidSync(uuid)?.effects ?? [], actor?.uuid ?? null, skill) : null;" }
  ]
});
