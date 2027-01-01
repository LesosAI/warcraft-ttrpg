/**
 * **THE CLASS ADJUSTMENT PASS'S DOORS** (D-2219 to D-2230; the plan's phase 2). The Foundry side of
 * `rules/class-pass.mjs`:
 *
 * - **Arcane Mastery** (02's Mage, level 20): the Use lays ONE effect on the Mage carrying the
 *   `arcaneMastery` flag and `restEnds: "short"`, so `AzerothActor#clearRestEnds` ends it at the next Short
 *   or Long Rest (`rules/rest-ends.mjs#endsAtRest`); `castSpell`, the cast dialog and `featurePayment` halve a
 *   Mana price while it stands. A second Use while it stands is refused in words with nothing spent.
 * - **Blessing** (02's Paladin, level 3) and 04's **Greater Blessing**: the option chosen through the one
 *   chooser before anything is paid; one effect a creature, flagged by kind (`BLESSING_FLAGS`), its amount
 *   stamped from the Paladin's tier and rank at the Use; a creature this client does not own is blessed on
 *   the active GM's client (`BLESSING_QUERY`), judged again there against the Use's record on the feature
 *   and the amount worked out there, never taken from the request. Might rides the attack door
 *   (`blessingMightRow`), Kings every Resilience Test's rows (`workflows.mjs#resilienceModifiers`), Wisdom the Short Rest
 *   (`wisdomAtShortRest`), and the Paladin's Long Rest ends every blessing they gave (`endBlessingsGivenBy`).
 * - **Quarry** (02's Ranger): the death watch records where in the fight the mark dropped
 *   (`QUARRY_DOWN_FLAG`), so `combat-actions.mjs#markQuarry` can keep the Quarry for the next mark
 *   (`quarryKept`), and the mark ends with the encounter.
 */

import {
  ARCANE_MASTERY, BLESSING, BLESSING_FLAGS, BLESSING_OPTIONS, arcaneMasteryHeld, blessingAmount, wisdomAtTurn, wisdomTurnMana,
  blessingEffectsOf, blessingFlag, blessingFlagsOf, blessingOption, blessingReplaces, blessingTargets,
  blessingsEndedBy, mightBonus, QUARRY_DOWN_FLAG, quarryMarkDropped, wisdomRegain
} from "../rules/class-pass.mjs";
import { patchRowsOf } from "../rules/class-talents.mjs";
import { allyOf, creaturesWithin, feetBetweenActors } from "../canvas/engaged.mjs";
import { gmAbsentFor } from "../rules/gm-writes.mjs";
import { manaPool } from "../rules/pools.mjs";

const SCOPE = "azeroth-rpg";

/** The query a blessing, and the Long Rest's sweep, are written through on the active GM's client. */
export const BLESSING_QUERY = "azeroth-rpg.blessing";

/** The flag the death watch writes on a Ranger whose mark dropped to 0 Health (02's Quarry, D-2229). */
export { QUARRY_DOWN_FLAG };

/** The Use's record on the Blessing feature, against which the GM's client writes a blessing it is asked for. */
const BLESSING_USE_FLAG = "blessingUse";

/** The round mark Might's fired row is claimed under (`workflows.mjs#spendLimitedRows` reads `per`). */
const MIGHT_ROW_KEY = "blessing";

const whole = n => Math.max(0, Math.trunc(Number(n)) || 0);

/** A creature's first token on the viewed scene, or null. */
const tokenOf = actor => actor?.getActiveTokens?.(true)?.[0] ?? null;

/** The actor a card or target row names, or null. */
function actorOfRow(t) {
  if (!t) return null;
  if (t.actor?.documentName === "Actor") return t.actor;
  if (t.document?.actor) return t.document.actor;
  if (t.sceneId && t.tokenId) return game.scenes?.get(t.sceneId)?.tokens?.get(t.tokenId)?.actor ?? null;
  if (t.uuid && typeof fromUuidSync === "function") {
    const doc = fromUuidSync(t.uuid);
    if (doc?.documentName === "Actor") return doc;
    if (doc?.actor) return doc.actor;
  }
  return t.actorId ? (game.actors?.get(t.actorId) ?? null) : null;
}

/** Whether this client is the one the GM's writes are made on. */
const isWriter = () => game.user?.isGM === true && game.users?.activeGM?.id === game.user.id;

/** Greater Blessing's rank on this Paladin: the patch on the Blessing feature (04; `patchRowsOf`). */
export function greaterBlessingRank(actor) {
  const rows = patchRowsOf(actor?.takenTalents?.() ?? [], BLESSING.feature).filter(r => r.patch?.greater === true);
  return rows.reduce((n, r) => Math.max(n, whole(r.rank)), 0);
}

/** The localised name of a blessing option. */
const optionName = o => game.i18n.localize(o?.name ?? "");

/* -------------------------------------------- */
/*  The Use                                      */
/* -------------------------------------------- */

/**
 * **WHAT ARCANE MASTERY OR A BLESSING NEEDS, JUDGED BEFORE ANYTHING IS PAID** (D-768's order). Null refuses
 * the Use, said in words; a plan carries what the landing needs.
 *
 * @param {{actor: Actor, item: Item, onUse: object, list?: Array}} o
 * @returns {Promise<object|null>}
 */
export async function judgeClassPassUse({ actor, item, onUse, list = [] } = {}) {
  const kind = onUse?.classPass ?? null;
  if (kind === "arcaneMastery") {
    if (arcaneMasteryHeld([...(actor?.effects ?? [])])) {
      ui.notifications?.warn(game.i18n.format("AZEROTH.ArcaneMastery.Refuse.Standing", { name: actor.name, feature: item.name }));
      return null;
    }
    return { key: kind };
  }
  if (kind !== "blessing") return { key: null };
  const rank = greaterBlessingRank(actor);
  // Whom it blesses: the one creature targeted, or at rank 2 every ally within 30 feet (the Paladin counts,
  // `distance.mjs#countsAsAlly`; D-755).
  const targeted = (list ?? []).map(actorOfRow).filter(Boolean).map(a => ({ uuid: a.uuid, actor: a }));
  const inReach = whole(rank) >= 2
    ? creaturesWithin(actor, BLESSING.feet, { who: "ally" }).map(c => ({ uuid: c.actor.uuid, actor: c.actor, token: c.token }))
    : [];
  const picked = blessingTargets({ rank, targeted, inReach });
  if (picked.reason) {
    ui.notifications?.warn(game.i18n.format(picked.reason, { name: actor.name, feature: item.name, feet: BLESSING.feet }));
    return null;
  }
  // *A friendly target*: the one targeted must be the Paladin or an ally (the gathered ones already are).
  const unfriendly = picked.targets.find(t => t.actor.uuid !== actor.uuid && !allyOf(actor, t.actor));
  if (unfriendly) {
    ui.notifications?.warn(game.i18n.format("AZEROTH.Blessing.Refuse.NotFriendly", { name: unfriendly.actor.name, feature: item.name }));
    return null;
  }
  // A write on a creature this client does not own needs a GM, asked before anything is paid (D-774's review).
  if (gmAbsentFor({ owned: picked.targets.map(t => t.actor.isOwner === true), isGM: game.user?.isGM === true, gmActive: Boolean(game.users?.activeGM) })) {
    ui.notifications?.warn(game.i18n.localize("AZEROTH.Blessing.Refuse.NoGM"));
    return null;
  }
  // The blessing, chosen through the one chooser (D-673); a dismissed chooser costs nothing.
  const { chooseOption } = await import("../dice/workflows.mjs");
  const tier = actor.system?.tier ?? 1;
  const choice = await chooseOption(item, BLESSING_OPTIONS.map(o => ({
    key: o.key, name: optionName(o),
    description: game.i18n.format(o.text, { n: blessingAmount(o.kind, { tier, rank }), turn: wisdomTurnMana(rank) })
  })), null, { prompt: picked.targets.length === 1
    ? game.i18n.format("AZEROTH.Blessing.PromptOne", { name: actor.name })
    : game.i18n.format("AZEROTH.Blessing.Prompt", { name: actor.name, n: picked.targets.length }) });
  const option = blessingOption((Array.isArray(choice) ? choice[0] : choice)?.key ?? null);
  if (!option) return null;
  return { key: kind, option: option.key, rank, targets: picked.targets.map(t => t.actor) };
}

/**
 * **ARCANE MASTERY OR A BLESSING, NOW THAT IT IS PAID FOR**: the lines the card prints.
 *
 * @param {{actor: Actor, item: Item, plan: object}} o
 * @returns {Promise<string[]>}
 */
export async function landClassPassUse({ actor, item, plan } = {}) {
  const lines = [];
  if (plan?.key === "arcaneMastery") {
    await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: item.name, img: item.img, origin: actor.uuid, description: game.i18n.localize("AZEROTH.ArcaneMastery.Effect"),
      showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON?.ALWAYS ?? 2,
      flags: { [SCOPE]: { [ARCANE_MASTERY.flag]: { source: ARCANE_MASTERY.feature, by: actor.uuid }, restEnds: "short" } }
    }]);
    lines.push(game.i18n.format("AZEROTH.ArcaneMastery.Landed", { name: actor.name }));
    return lines;
  }
  if (plan?.key !== "blessing") return lines;
  const option = blessingOption(plan.option);
  if (!option) return lines;
  const amount = blessingAmount(option.kind, { tier: actor.system?.tier ?? 1, rank: plan.rank ?? 0 });
  // **THE USE'S RECORD, WRITTEN NOW IT IS PAID** (Mercy of Uther's shape): the GM's client blesses a creature
  // this client does not own only against this record - this Use's id, its blessing and its creatures - and
  // claims each creature off it once.
  const useId = foundry.utils.randomID();
  const others = (plan.targets ?? []).filter(t => !t.isOwner);
  if (others.length) await item.setFlag(SCOPE, BLESSING_USE_FLAG, { id: useId, option: option.key, targets: others.map(t => t.uuid).sort(), claimed: [] });
  const blessed = [];
  for (const target of plan.targets ?? []) {
    let ok = false;
    if (target.isOwner) ok = await writeBlessing({ by: actor, target, option, amount, rank: plan.rank ?? 0, img: item.img });
    else {
      try {
        const answer = await game.users.activeGM.query(BLESSING_QUERY, {
          act: "bless", byUuid: actor.uuid, targetUuid: target.uuid, itemId: item.id, useId
        }, { timeout: 15000 });
        ok = answer?.ok === true;
      } catch (err) {
        console.warn("azeroth-rpg | Blessing on the GM's client", err);
        ok = false;
      }
    }
    lines.push(game.i18n.format(ok ? "AZEROTH.Blessing.Landed" : "AZEROTH.Blessing.NotLanded", { name: target.name, blessing: optionName(option), n: amount }));
    if (ok) blessed.push(target);
  }
  // **GREATER BLESSING'S RING** (04, rank 2): a public card naming every creature blessed, which plays the
  // talent's `use` cue - the ring from the Paladin and the light on each (`rules/class-pass-animations.mjs`).
  if (whole(plan.rank) >= 2 && blessed.length) {
    const { postFeatureEvent } = await import("./feature-events.mjs");
    await postFeatureEvent({
      actor, token: tokenOf(actor), featureKey: BLESSING.talent,
      lines: [game.i18n.format("AZEROTH.Blessing.GreaterEvent", { name: actor.name, blessing: optionName(option), n: blessed.length })],
      targets: blessed.map(tokenOf).filter(Boolean)
    });
  }
  return lines;
}

/**
 * **ONE BLESSING WRITTEN ON ONE CREATURE** (02: *A creature holds one of your blessings at a time, and a new
 * one replaces it*): the new effect created FIRST and this Paladin's earlier blessing on the creature deleted
 * after (D-745's order: a failed create leaves the old one standing). True where it stands.
 */
export async function writeBlessing({ by, target, option, amount, rank = 0, img = null }) {
  const turn = wisdomTurnMana(rank);
  const flag = blessingFlag({ option: option.key, by: by.uuid, amount, source: BLESSING.feature, turn });
  if (!flag || !target?.isOwner) return false;
  const old = blessingReplaces(blessingEffectsOf([...(target.effects ?? [])]), by.uuid);
  const made = await target.createEmbeddedDocuments("ActiveEffect", [{
    name: optionName(option), img: img ?? "icons/svg/angel.svg", origin: by.uuid,
    description: game.i18n.format(option.text, { n: amount, turn }),
    showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON?.ALWAYS ?? 2,
    flags: { [SCOPE]: { [BLESSING_FLAGS[option.kind]]: flag } }
  }]);
  if (!made?.length) return false;
  const gone = old.filter(id => target.effects?.get(id));
  if (gone.length) await target.deleteEmbeddedDocuments("ActiveEffect", gone);
  return true;
}

/* -------------------------------------------- */
/*  What a blessing does                         */
/* -------------------------------------------- */

/**
 * **BLESSING OF MIGHT ON A WEAPON HIT** (02: *once a round, when the target hits with a weapon attack, that
 * attack deals 1 more damage, or 2 from tier 3*): a fired row of the card, its `extraDamage` riding the
 * Rating, `per: "round"` so the attack door claims it on the round's record and gives it back with a
 * withdrawn hit (`spendLimitedRows`, O-171). Null where nothing fires.
 *
 * @param {{actor: Actor, weapon: boolean, hit: boolean, damage: object|null}} o
 * @returns {object|null}
 */
export function blessingMightRow({ actor, weapon = false, hit = false, damage = null } = {}) {
  if (!actor || !damage) return null;
  const name = game.i18n.localize("AZEROTH.Blessing.Might");
  const fight = actor.activeFight?.() ?? null;
  const mine = fight?.started ? (fight.getCombatantsByActor?.(actor)?.[0] ?? null) : null;
  const round = mine?.getFlag?.(SCOPE, "round") ?? {};
  const spent = round.number === fight?.round && (round.once ?? []).includes(`signature:${MIGHT_ROW_KEY}:${name}`);
  const got = mightBonus(blessingFlagsOf([...(actor.effects ?? [])]), { weapon, hit, spent });
  if (!got.amount) return null;
  return { key: MIGHT_ROW_KEY, name, per: "round", text: game.i18n.format("AZEROTH.Blessing.MightHit", { n: got.amount }), extraDamage: got.amount };
}

/**
 * **BLESSING OF WISDOM AT THE START OF A TURN** (02: *at the start of each of its turns in a fight, the target
 * regains 1 Mana*, and 2 with Greater Blessing; D-2641): Mana alone, one delta through the pool's queue, so a spend or a
 * gain landing beside it is never written over. `AzerothCombat#_effectTicks` calls it on the active GM's
 * client, as every turn-start beat runs (D-627). A creature with no Mana gains nothing here. The card's lines,
 * saying what moved.
 *
 * @param {Actor} actor
 * @returns {Promise<string[]>}
 */
export async function wisdomAtTurnStart(actor) {
  const n = wisdomAtTurn(blessingFlagsOf([...(actor?.effects ?? [])]));
  if (!n) return [];
  const pool = manaPool(actor.poolSnapshot?.() ?? []);
  if (!pool) return [];
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const done = await adjustPool(actor, { kind: pool.kind, name: pool.name, itemId: pool.itemId ?? null }, n);
  const moved = Math.max(0, (done?.after ?? 0) - (done?.before ?? 0));
  return moved > 0 ? [game.i18n.format("AZEROTH.Use.RegenMana", { name: actor.name, n: moved, source: game.i18n.localize("AZEROTH.Blessing.Wisdom") })] : [];
}

/**
 * **BLESSING OF WISDOM AT A SHORT REST** (02: *when the target finishes a Short Rest, it also regains Mana equal to
 * twice your tier, and a target with no Mana regains that much of its Power instead*): through `adjustPool`, a
 * delta in the actor's own pool queue, after the rest's own pools are written. The rest card's gains.
 *
 * @param {Actor} actor
 * @returns {Promise<Array<{kind: string, name: string, pool: string, amount: number}>>}
 */
export async function wisdomAtShortRest(actor) {
  const flags = blessingFlagsOf([...(actor?.effects ?? [])]);
  if (!flags.some(f => f.kind === "wisdom")) return [];
  const pools = actor.poolSnapshot?.() ?? [];
  const gains = wisdomRegain(flags, { mana: manaPool(pools), powers: pools });
  if (!gains.length) return [];
  const { adjustPool } = await import("../documents/pool-writes.mjs");
  const out = [];
  for (const g of gains) {
    const done = await adjustPool(actor, g.pool, g.amount);
    const n = Math.max(0, (done?.after ?? 0) - (done?.before ?? 0));
    out.push({ kind: "blessingWisdom", name: game.i18n.localize("AZEROTH.Blessing.Wisdom"), pool: g.pool.name, amount: n });
  }
  return out;
}

/**
 * **A PALADIN'S LONG REST ENDS EVERY BLESSING THEY GAVE** (02: *It lasts until your next Long Rest*): deleted
 * here on every creature this client owns, and on the active GM's client for the rest (`BLESSING_QUERY`'s
 * `sweep`). Answers how many went, and whether some could not be reached.
 *
 * @param {Actor} paladin
 * @returns {Promise<{ended: number, stranded: boolean}>}
 */
export async function endBlessingsGivenBy(paladin) {
  if (!paladin?.uuid) return { ended: 0, stranded: false };
  if (isWriter()) return { ended: await sweepHere(paladin.uuid), stranded: false };
  let ended = 0;
  let unowned = false;
  for (const actor of everyActor()) {
    const ids = blessingsEndedBy(blessingEffectsOf([...(actor.effects ?? [])]), paladin.uuid);
    if (!ids.length) continue;
    if (!actor.isOwner) {
      unowned = true;
      continue;
    }
    await actor.deleteEmbeddedDocuments("ActiveEffect", ids.filter(id => actor.effects?.get(id)));
    ended += ids.length;
  }
  if (!unowned) return { ended, stranded: false };
  if (!game.users?.activeGM) return { ended, stranded: true };
  try {
    const answer = await game.users.activeGM.query(BLESSING_QUERY, { act: "sweep", byUuid: paladin.uuid }, { timeout: 15000 });
    return { ended: ended + whole(answer?.ended), stranded: false };
  } catch (err) {
    console.warn("azeroth-rpg | Blessings ended on the GM's client", err);
    return { ended, stranded: true };
  }
}

/** Every actor a blessing may stand on: the world's, and each unlinked token's on every scene. */
function everyActor() {
  const out = [...(game.actors ?? [])];
  for (const scene of game.scenes ?? []) {
    for (const token of scene.tokens ?? []) if (!token.actorLink && token.actor) out.push(token.actor);
  }
  return out;
}

/** The sweep on this (the writer's) client. */
async function sweepHere(byUuid) {
  let ended = 0;
  for (const actor of everyActor()) {
    const ids = blessingsEndedBy(blessingEffectsOf([...(actor.effects ?? [])]), byUuid).filter(id => actor.effects?.get(id));
    if (!ids.length) continue;
    await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
    ended += ids.length;
  }
  return ended;
}

/* -------------------------------------------- */
/*  The GM's client                              */
/* -------------------------------------------- */

/**
 * **THE GM'S CLIENT, ASKED** (`BLESSING_QUERY`). The asker owns the Paladin in every case:
 *
 * - `bless`: the Blessing feature named is the Paladin's own, its Use's record names this request and this
 *   creature unclaimed, and the creature is friendly to the Paladin - claimed, then written, the amount worked
 *   out here off the Paladin's tier and Greater Blessing (never the request's);
 * - `sweep`: every blessing the Paladin gave is deleted (their Long Rest).
 *
 * Throws with the reason, in words.
 */
export async function blessingQueryHandler(data = {}, { user = null } = {}) {
  if (!isWriter() || !user?.id) throw new Error(game.i18n.localize("AZEROTH.Blessing.QueryAuthority"));
  const by = data.byUuid ? await fromUuid(data.byUuid) : null;
  if (by?.documentName !== "Actor" || !by.testUserPermission(user, "OWNER")) throw new Error(game.i18n.format("AZEROTH.Reaction.Refuse.NotYours", { name: by?.name ?? "" }));
  if (data.act === "sweep") return { ended: await sweepHere(by.uuid) };
  if (data.act !== "bless") throw new Error(game.i18n.localize("AZEROTH.Blessing.QueryAuthority"));
  const target = data.targetUuid ? await fromUuid(data.targetUuid) : null;
  if (target?.documentName !== "Actor") throw new Error(game.i18n.localize("AZEROTH.Card.TargetGone"));
  const feature = data.itemId ? (by.items?.get?.(data.itemId) ?? null) : null;
  if (feature?.type !== "feature" || feature.name !== BLESSING.feature) throw new Error(game.i18n.format("AZEROTH.Blessing.Refuse.NoFeature", { name: by.name }));
  const record = feature.getFlag?.(SCOPE, BLESSING_USE_FLAG) ?? null;
  const option = blessingOption(record?.option ?? null);
  if (!record || record.id !== data.useId || !option || !(record.targets ?? []).includes(target.uuid) || (record.claimed ?? []).includes(target.uuid)) {
    throw new Error(game.i18n.format("AZEROTH.Blessing.Refuse.Record", { name: target.name }));
  }
  if (target.uuid !== by.uuid && !allyOf(by, target)) throw new Error(game.i18n.format("AZEROTH.Blessing.Refuse.NotFriendly", { name: target.name, feature: feature.name }));
  const rank = greaterBlessingRank(by);
  // At rank 2 the creatures gathered stand within 30 feet of the Paladin, measured again here.
  if (whole(rank) >= 2 && target.uuid !== by.uuid) {
    const feet = feetBetweenActors(by, target);
    if (feet === null || feet > BLESSING.feet) throw new Error(game.i18n.format("AZEROTH.Blessing.Refuse.TooFar", { name: target.name, feet: BLESSING.feet }));
  }
  await feature.setFlag(SCOPE, BLESSING_USE_FLAG, { ...record, claimed: [...(record.claimed ?? []), target.uuid] });
  const amount = blessingAmount(option.kind, { tier: by.system?.tier ?? 1, rank });
  return { ok: await writeBlessing({ by, target, option, amount, rank, img: feature.img }) };
}

/* -------------------------------------------- */
/*  Quarry                                       */
/* -------------------------------------------- */

/** Whether a Ranger's `mark` names this creature: its token where the mark recorded one, else its actor. */
function markNames(mark, actor) {
  if (!mark || !actor) return false;
  // A token's synthetic actor names its token; a linked actor names whichever of its tokens stands.
  const tokenIds = [actor.token?.id, ...(actor.getActiveTokens?.(false, true) ?? []).map(t => t.id)].filter(Boolean);
  if (mark.tokenId) return tokenIds.includes(mark.tokenId);
  return mark.actorId === actor.id;
}

/** The started fight a Ranger stands in, or null. */
function fightOfActor(actor) {
  return [...(game.combats ?? [])].find(c => c.started && (c.getCombatantsByActor?.(actor)?.length ?? 0) > 0) ?? null;
}

/**
 * **THE MARK DROPS TO 0 HEALTH** (02's Quarry: *The mark ends when the creature drops to 0 Health ... When your
 * mark drops to 0 Health, the next creature you mark before the end of your next turn keeps your Quarry*): on
 * the death watch, on the active GM's client. The `mark` ends and `markDown` records where in the Ranger's
 * fight it dropped, which `markQuarry` reads.
 */
export async function quarryMarkDown(event = {}, { character = false } = {}) {
  if (!quarryMarkDropped(event, { character }) || !event.actor || !isWriter()) return;
  for (const ranger of game.actors ?? []) {
    if (ranger.type !== "character") continue;
    const mark = ranger.getFlag?.(SCOPE, "mark") ?? null;
    if (!markNames(mark, event.actor)) continue;
    const fight = fightOfActor(ranger);
    await ranger.update({
      [`flags.${SCOPE}.mark`]: foundry.data.operators.ForcedDeletion.create(),
      [`flags.${SCOPE}.${QUARRY_DOWN_FLAG}`]: { ...mark, combatId: fight?.id ?? null, round: fight?.round ?? null, turn: fight?.turn ?? null }
    });
  }
}

/**
 * **THE MARK ENDS WITH THE ENCOUNTER** (02's Quarry): the active GM's client clears the mark and any drop
 * record on every character the fight held, when the fight is deleted.
 */
async function quarryFightOver(combat) {
  if (!isWriter()) return;
  const seen = new Set();
  for (const c of combat?.combatants ?? []) {
    const actor = c.actor;
    if (!actor || actor.type !== "character" || seen.has(actor.uuid)) continue;
    seen.add(actor.uuid);
    const flags = actor.flags?.[SCOPE] ?? {};
    if (!flags.mark && !flags[QUARRY_DOWN_FLAG]) continue;
    const patch = {};
    if (flags.mark) patch[`flags.${SCOPE}.mark`] = foundry.data.operators.ForcedDeletion.create();
    if (flags[QUARRY_DOWN_FLAG]) patch[`flags.${SCOPE}.${QUARRY_DOWN_FLAG}`] = foundry.data.operators.ForcedDeletion.create();
    await actor.update(patch);
  }
}

/** Register the doors' hooks once at init: the Quarry's drop on the death watch, and its end with the fight. */
export function registerClassPassHooks() {
  // A creature's death, one of the raised dead dropping, and a character's drop to 0 are each the mark at 0 Health.
  import("./death-watch.mjs").then(m => {
    m.onDeath(event => quarryMarkDown(event));
    m.onCharacterDown(event => quarryMarkDown(event, { character: true }));
  }).catch(err => console.warn("azeroth-rpg | Quarry on the death watch", err));
  Hooks.on("deleteCombat", combat => {
    quarryFightOver(combat).catch(err => console.warn("azeroth-rpg | Quarry at the fight's end", err));
  });
}
