/**
 * WHAT THE WORLD SAYS HAPPENED, in the shapes the law reads (D-729).
 *
 * `rules/animation.mjs` is pure and knows nothing about Foundry: it takes a
 * RECORD (one completed action) and FACTS (what this client can see), or a
 * STATE (what the world currently holds), and answers with pictures. This is
 * the reader that builds all three, and it is the only place in
 * `module/animation/` that touches a document.
 *
 * Everything it reads was written where the action happened (D-724 to D-726):
 * `source` and `strike` on the card, `cast`, `identifier` and `success` on a
 * spell card, `cast` on the Region a card placed and on the effect it laid,
 * `cast` and `targets` on the Sustain entry, and the per-target Resist record.
 * **A missing key means NOTHING RECORDED** - never a guess. That is why a
 * wrong creature is impossible here rather than merely unlikely.
 *
 * Two things this file is careful about:
 *
 *  - **`visible` is `token.visible && !(doc.hidden && !isGM)`, never
 *    `Token#isVisible`.** The latter re-runs vision testing from the token's
 *    own point of view and answers a different question; `visible` is what the
 *    board is actually drawing for this reader.
 *  - **One entry per (effect, token) PAIR.** A linked actor standing on the
 *    board twice is two creatures wearing one effect, and collapsing them to
 *    one would leave the second bare.
 *
 * **AND WHAT A FEATURE'S DOORS RECORDED** (the Legacy branches' door 2;
 * `rules/animation-records.mjs` is its law): a feature's or a creature ability's
 * card (`source`, `featureKey`, `casting`, `success`, `steps`, `risen`, `hold`),
 * the steps on a spell's card, an attack card's `fromFeature`, `patchedBy` and
 * `ridden`, Hold the Thread's card and a raise's, a Region a feature placed, the
 * catch a floor records on its effect, and the states every Legacy door lays -
 * which name the feature that laid them by its NAME, `source: item.name`, so the
 * key is that name's slug and no second record is needed.
 */

import { ESSENCE_GAIN_OPTION, SOUL_HARVEST_KEY, SOUL_HARVEST_OPTION, regionPrivacyKey } from "../rules/animation-records.mjs";
import { COLLAPSE_OPTION, collapseRecordFor, essenceGainRecord, raisedWithRecords } from "../rules/necromancer-animations.mjs";
import { pixelsPerFoot } from "../canvas/regions.mjs";
import { loopIdentifiers } from "../rules/animation-table.mjs";
import {
  CONDITION_MARK_FLAGS, abilityKeyOf, actorIdOfUuid, anchorVisible, cleanFromFeature, cleanHold, cleanRisen, cleanSteps,
  featurePrivacyKey, hitKeysOf, regionShown, slugOf, stateCast, stateEntriesOf, stateLayerOf, tokenRef,
  // The Death Knight's rune flare (run F5).
  RUNE_PREFIX, RUNE_SPEND_OPTION, cleanRuneSpend,
  // Corpse Burst's corpse and Death Grip's pull (D-1014, D-1015).
  FORCED_MOVE_OPTION, cleanCorpse, cleanForcedMoveCue, attackPrivacyKey, FLARE_CARD_WAIT_MS,
  LEVEL_UP_KEY
} from "../rules/animation-records.mjs";
import { CHALLENGE_FLAG, WATCH_FLAG } from "../rules/marks.mjs";
import { TRAP_FLAG } from "../rules/traps.mjs";
import { FLOOR_FLAG } from "../rules/blow-doors.mjs";
import { CUTTING_GEAR } from "../rules/escapes.mjs";
import { librariesOn, soundsOn, stillMotion } from "./availability.mjs";
import { LEVEL_UP_CARD, levelUpRows } from "../rules/level-gains.mjs";
import { reflectionPaths } from "../rules/reflection.mjs";
// The Sovereign's claws coming out (02 §7; D-1168).
import { CLAWS_EQUIP_CUE, clawsEquipCue } from "../rules/claws.mjs";
// The Sovereign's prey mark, standing on the prey (the San'layn and Sovereign plan's C14).
import { PREY_FLAG, preyMarkState, sovereignCardCue } from "../rules/sovereign-animations.mjs";
import { demonHunterCardCue } from "../rules/demon-hunter-animations.mjs";
// The Witch Hunter's Signs filed by the Sign used, its own cards, and the Ash ring under Ashen Ring (wave 3, D-2096).
import { ashRingKeyOf, witchHunterCardCue, witchHunterCardKey } from "../rules/witch-hunter-animations.mjs";
// The Spellbreaker's Arcane Siphon card, and Reroute the Weave on it (slice SB-D).
import { spellbreakerCardCue } from "../rules/spellbreaker-feature-animations.mjs";
import { voidcallerCardCue } from "../rules/voidcaller-feature-animations.mjs";
// The Soulwarden's own cards and its Worthy Foe's mark (slice SW-D).
import { WORTHY_FOE_MARK_KIND, soulwardenCardCue, worthyFoeCastOf } from "../rules/soulwarden-feature-animations.mjs";
import { SW_FEATURES, WORTHY_FOE_FLAG } from "../rules/soulwarden-features.mjs";
import { itemCardCue } from "../rules/item-use-animations.mjs";
// The Rogue's, the Druid's and the Ranger's cards, Aspects and shapes (the rework's Phase 6).
import { RDR_FEATURE_ANIMATIONS, aspectCueEvents, aspectMarks, rdrCardEvents, shapeLeftState, sprintCueEvents } from "../rules/rdr-feature-animations.mjs";
import { evasionFor } from "../effects/evasion.mjs";
import { ASPECT_FLAG } from "../rules/aspects.mjs";
import { SHAPE_KINDS } from "../rules/shapes.mjs";

/**
 * The spells whose row loops on a recorded Resilience Test, which is the only
 * binding `state.resists` feeds. **Empty in the shipped table** (D-727), so
 * `resistsFor` never walks chat; a row the lead later picks fills it and
 * nothing else changes.
 */
const RESISTED_IDENTIFIERS = new Set(loopIdentifiers("sustain-resisted"));

/* ------------------------------------------------------------------ */
/*  What this client may not see (D-729)                               */
/* ------------------------------------------------------------------ */

/**
 * THE CASTS WHOSE CARD THIS CLIENT MAY NOT READ.
 *
 * `plan` refuses a cue on a card that is not `isContentVisible`, and a LOOP had
 * no such gate: a GM casting Immolation on a visible NPC as a blind or private
 * roll hid the card and then stood a flame over the creature on every screen,
 * because the loop is computed from the caster's `sustaining` FLAG, which a
 * player can read where the card is hidden from them. That is the design
 * document's sixth integration rule - *private rolls must not broadcast hidden
 * results through effects or sound* - and it is the one gate the world state
 * cannot supply on its own, because the world state is not what was private.
 *
 * **THE RULE: a loop is dropped only where this client KNOWS the cast's card
 * and may not read it.** A cast this client knows no card for still plays - a
 * held Sustain whose card the GM cleared is world state, not a private roll,
 * and treating an unknown card as private would silently stop every loop in a
 * world whose chat had been swept. The set therefore only ever grows from cards
 * this client has actually seen, and a card that IS readable takes its cast
 * back out again.
 */
const PRIVATE_CASTS = new Set();

/** Whether chat has been read for what this client may not see. */
let privacySeeded = false;

/**
 * THE SET `visibleLoops` FILTERS BY, and it seeds itself.
 *
 * **The seeding window is the whole risk of the gate.** `visibleLoops` takes an
 * empty set as *nothing is private* - a pure function cannot fail closed
 * without breaking every loop for a caller that omits the option - so a reader
 * asking before chat has been read would be told a private cast is public, ONCE,
 * and play it. The one reliable guard is here rather than in a hook order: the
 * first reader to ask, whoever it is and whenever, reads chat first. The
 * director's own walk at `ready` and at the settle gate then finds this already
 * done and costs nothing.
 */
export function privateCasts() {
  if (!privacySeeded && game.messages) seedPrivacy();
  return PRIVATE_CASTS;
}

/** Read chat once for what this client may not see. Returns whether it walked. */
export function seedPrivacy() {
  if (privacySeeded) return false;
  privacySeeded = true;
  for (const message of game.messages?.contents ?? []) notePrivacy(message, { at: 0 });
  return true;
}

/** Say the walk has been made, for a caller that folded it into its own. */
export function markPrivacySeeded() {
  privacySeeded = true;
}

/**
 * **THE LAST FEATURE CARD THIS CLIENT SAW, BY (USER, FEATURE)** (the B4 review): when it
 * arrived and whether it was private here. `rules/animation-records.mjs
 * #stateCueVerdict` reads it, so a state laid before its Use's card waits for the card.
 */
const FEATURE_CARDS = new Map();

/**
 * Take note of one card's privacy. Called for every card as it arrives and for
 * every card already in chat at `ready`.
 *
 * **AND A FEATURE'S CARD NOTES ITS (USER, FEATURE) PAIR** (the B4 review: D-729's rule
 * never reached a feature, whose states and loops carry no `cast`): a Use's card this
 * client may not read puts `feature:<actor>:<key>` in the same set, which every loop
 * and every cue of what that Use laid is filtered by - and a readable card of the same
 * pair takes it back out, as a readable spell card takes its cast.
 */
export function notePrivacy(message, { at = Date.now() } = {}) {
  const flags = flagsOf(message);
  const hidden = message?.isContentVisible === false;
  const cast = flags.cast ?? null;
  if (cast) {
    if (hidden) PRIVATE_CASTS.add(cast);
    else PRIVATE_CASTS.delete(cast);
  }
  const key = cardPrivacyKey(message);
  if (!key) return;
  if (hidden) PRIVATE_CASTS.add(key);
  else PRIVATE_CASTS.delete(key);
  // `at` is when THIS client saw it arrive; a card read out of chat at `ready` is 0, so
  // it never speaks for a state laid now (`stateCueVerdict`'s freshness). `ownBlind`: this
  // client's own blind card, whose content core keeps from its author (O-394).
  const ownBlind = hidden && message?.blind === true && message?.isAuthor === true;
  FEATURE_CARDS.set(key, { at, private: hidden, ...(ownBlind ? { ownBlind: true } : {}) });
}

/**
 * The (user, feature) pair a feature's or a creature ability's card names: its speaker's
 * actor and its `featureKey`. **And an attack card's (user, attack) pair** (O-394), which the
 * runes its riders spent name too (`attackPrivacyKey`); a Parry spends no rider. Null for any
 * other card.
 */
export function cardPrivacyKey(message) {
  const flags = flagsOf(message);
  if (flags.kind === "attack" && flags.parry !== true) return attackPrivacyKey(message?.speaker?.actor ?? null);
  if (flags.kind !== "feature" && flags.kind !== "ability") return null;
  // A Witch Hunter's Sign card is noted under the Sign used, the key its states and its cone's Region carry.
  return featurePrivacyKey(message?.speaker?.actor ?? null, witchHunterCardKey(flags)?.key ?? flags.featureKey ?? null);
}

/** The last feature card noted for one pair, or null. */
export function featureCardSeen(key) {
  return key ? FEATURE_CARDS.get(key) ?? null : null;
}

/** Whether this client knows the pair's last card was private. */
function pairPrivate(key) {
  return Boolean(key) && privateCasts().has(key);
}

/** The flags every record is read out of. */
function flagsOf(document) {
  return document?.flags?.["azeroth-rpg"] ?? {};
}

/** The scene being looked at. */
function viewed() {
  return canvas?.scene ?? null;
}

/* ------------------------------------------------------------------ */
/*  Facts: what this client can see                                    */
/* ------------------------------------------------------------------ */

/**
 * Every token on the viewed scene, as the law wants them: CENTRES in pixels,
 * pixel width and height, and whether this reader can see it.
 */
export function tokenFacts(ids = null) {
  const out = {};
  const isGM = game.user?.isGM === true;
  const wanted = ids instanceof Set ? ids : null;
  for (const token of canvas?.tokens?.placeables ?? []) {
    const id = token?.id;
    if (!id || (wanted && !wanted.has(id))) continue;
    const doc = token.document;
    const centre = token.center ?? null;
    if (!centre) continue;
    out[id] = {
      x: centre.x,
      y: centre.y,
      width: token.w ?? 0,
      height: token.h ?? 0,
      // NOT `Token#isVisible`: that asks whether the token WOULD be seen from
      // its own vision test. `visible` is what is on the screen, and the
      // hidden clause is what keeps a GM's hidden creature from being given
      // away by a flame standing over it. **A token still DRAWING is read off
      // its document** (the B4 review): `PlaceableObject#draw` holds `visible`
      // and `renderable` false until its texture is in, which refused every
      // `rise` cue on a summon whose art was not cached.
      visible: anchorVisible({ visible: token.visible === true, drawing: token.renderable === false, hidden: doc?.hidden === true, isGM })
    };
  }
  return out;
}

/**
 * The facts one `plan` call needs. `contentVisible` rides on the record so a
 * card the chat selector hid never announces itself on the board.
 *
 * **`libraries` is not optional.** `plan` treats a missing list as *every
 * library is on*, which is the opposite of what a disabled module means.
 */
export function factsFor(record = null, ids = null) {
  return {
    sceneId: viewed()?.id ?? null,
    contentVisible: record?.contentVisible !== false,
    soundsOn: soundsOn(),
    libraries: librariesOn(),
    pxPerFt: pixelsPerFoot(viewed()),
    tokens: tokenFacts(ids)
  };
}

/* ------------------------------------------------------------------ */
/*  Records: one completed action                                      */
/* ------------------------------------------------------------------ */

/**
 * The spell card one join answers to: by its own id, then by a scan on `cast`.
 *
 * A GM who clears chat mid-fight orphans the card, and the scan finds nothing;
 * the caller then reads the cast as unproven, which is what makes a Region
 * placed from a card nobody can check play nothing at all.
 */
export function linkedCard(messageId, cast) {
  const byId = messageId ? game.messages?.get(messageId) ?? null : null;
  const flags = flagsOf(byId);
  if (byId && flags.kind === "spell" && (!cast || flags.cast === cast)) return byId;
  if (!cast) return null;
  for (const message of game.messages?.contents ?? []) {
    const f = flagsOf(message);
    if (f.kind === "spell" && f.cast === cast) return message;
  }
  return null;
}

/** An attack card's own verdict: the Attack Test's margin, not its SL (D-678). */
function hitOf(message) {
  return message?.rolls?.[0]?.outcome?.success === true;
}

/**
 * ONE COMPLETED ACTION, off its own card: the card's PRIMARY record.
 *
 * An attack, a spell and - since the Legacy branches' door 2 - a feature's or a
 * creature ability's Use, Hold the Thread's card and a raise's card animate; every
 * other card - a Signature, a skill Test, a rest - returns null, and `plan` would
 * answer `no-row` for it anyway. **A missing key is nothing recorded**: a feature
 * card posted before door 2 names no `featureKey` and answers `no-row`.
 *
 * `cardRecords` is the whole list a card implies - this record, then the `hit`,
 * `arrive`, `rise` and `hold` records its own facts add.
 */
export function cardRecord(message) {
  const flags = flagsOf(message);
  const contentVisible = message?.isContentVisible !== false;
  if (flags.kind === "attack") {
    const fromFeature = cleanFromFeature(flags.fromFeature);
    return {
      trigger: "cast",
      kind: "attack",
      contentVisible,
      sceneId: flags.source?.sceneId ?? null,
      parry: flags.parry === true,
      hit: hitOf(message),
      strike: flags.strike ?? null,
      // What drew the blow beside its form (door 2): the feature card it was made
      // from - **carrying THAT card's verdict** (the B4 review: a Use whose Casting
      // Test failed still drew its strike and cued its hit), the bound attack patches
      // that shaped it, and the riders it carried (a rider's row may draw the blow too:
      // 04's Black Arrow, Storm Bolt, Shadow Strike).
      fromFeature: fromFeature ? { ...fromFeature, success: featureCardLanded(fromFeature.messageId) } : null,
      patchedBy: Array.isArray(flags.patchedBy) ? flags.patchedBy.filter(k => typeof k === "string" && k) : [],
      ridden: Array.isArray(flags.ridden) ? flags.ridden.filter(k => typeof k === "string" && k) : [],
      source: flags.source ?? null,
      targets: Array.isArray(flags.targets) ? flags.targets : []
    };
  }
  if (flags.kind === "spell") {
    const relayPlacement = flags.spellRelayPlacement;
    const relayOrigin = relayPlacement?.sceneId === flags.source?.sceneId
      && Number.isFinite(relayPlacement?.origin?.x) && Number.isFinite(relayPlacement?.origin?.y)
      ? { sceneId: relayPlacement.sceneId, x: relayPlacement.origin.x, y: relayPlacement.origin.y,
        ...(Number.isFinite(relayPlacement.rotation) ? { rotation: relayPlacement.rotation } : {}) }
      : null;
    return {
      trigger: "cast",
      kind: "spell",
      contentVisible,
      sceneId: flags.source?.sceneId ?? null,
      identifier: flags.identifier ?? null,
      cast: flags.cast ?? null,
      // A cast that did nothing (07's Aegis with no Prismatic Shield; O-974) has no picture.
      success: flags.success === true && flags.noEffect !== true,
      area: flags.area ?? null,
      source: flags.source ?? null,
      // The caster remains `source` for identity. Relay's reviewed placement
      // supplies the visual launch point for the same spell card.
      relayOrigin,
      targets: Array.isArray(flags.targets) ? flags.targets : [],
      // Where the spell moved its caster and its party (Shadow Walk, Dark Passage).
      steps: cleanSteps(flags.steps),
      // **WHAT A RAISE SPELL STOOD UP** (07 §17, run F5): the tokens the raise door placed,
      // which a `rise` record plays on (`cardRecords`). A missing key is nothing raised.
      risen: cleanRisen(flags.risen),
      // **WHERE THE CORPSE A MARKING SPELL CHOSE LAY** (07 §17's Corpse Burst; D-1014): a
      // `corpse` placement reads it. A card written before it recorded none.
      ...(cleanCorpse(flags.corpse) ? { corpse: cleanCorpse(flags.corpse) } : {})
    };
  }
  // **A USE** (door 2): a feature's card, or a creature ability's - one table, the
  // ability's key under `ability:`. A Use that made a Casting Test animates only on
  // its success; one that made none is its own proof.
  if (flags.kind === "feature" || flags.kind === "ability") {
    const casting = flags.casting === true;
    // **A WITCH HUNTER'S SIGN** (02 §7's Signs; wave 3, D-2096): one feature holds three Signs, so the card is filed
    // under the Sign it recorded (`whSign`), with the Empowered state **Greater Signs** paid for.
    const sign = witchHunterCardKey(flags);
    return featureRecord({
      trigger: "use", contentVisible,
      sceneId: flags.source?.sceneId ?? null,
      identifier: sign?.key ?? flags.featureKey ?? null,
      ...(sign?.states.length ? { states: sign.states } : {}),
      casting,
      success: casting ? flags.success === true : flags.success !== false,
      area: flags.area ?? null,
      source: tokenRef(flags.source),
      targets: Array.isArray(flags.targets) ? flags.targets : [],
      steps: cleanSteps(flags.steps),
      risen: cleanRisen(flags.risen),
      hold: cleanHold(flags.hold)
    });
  }
  // **A TALENT'S EVENT NO USE CARD RECORDS** (the class talent audit's wave-2 review): 04's Dark
  // Harvest at the turn start and Shattering Cold's Stun (`effects/feature-events.mjs`), played as
  // the talent's `use` from the token it happened at to the creatures it reached.
  if (flags.kind === "featureEvent") {
    const targets = (Array.isArray(flags.targets) ? flags.targets : []).map(tokenRef).filter(Boolean);
    const source = tokenRef(flags.source) ?? rdrSpeakerSource(message, flags.featureKey);
    return featureRecord({
      trigger: "use", contentVisible,
      sceneId: flags.source?.sceneId ?? targets[0]?.sceneId ?? source?.sceneId ?? null,
      identifier: flags.featureKey ?? null,
      source,
      targets
    });
  }
  // **THE PARTY LEVELS** (`effects/level-up.mjs`): a column of light on each character standing on the
  // scene this client is viewing, and none for a user who asked for stillness.
  if (flags.kind === LEVEL_UP_CARD) {
    if (stillMotion()) return null;
    const targets = levelUpRows(message).map(r => tokenOfUuid(r.uuid)).filter(Boolean);
    return targets.length ? featureRecord({
      trigger: "use", contentVisible, sceneId: targets[0].sceneId, identifier: LEVEL_UP_KEY, targets
    }) : null;
  }
  // **A DEATH STEP HELD BACK** (04's Hold the Thread; `AzerothActor#takeDeathStep`):
  // the holder who answered and the creature it spared.
  if (flags.kind === "deathHold") {
    const targets = (Array.isArray(flags.targets) ? flags.targets : []).map(tokenRef).filter(Boolean);
    return featureRecord({
      trigger: "hold", contentVisible,
      sceneId: flags.source?.sceneId ?? targets[0]?.sceneId ?? null,
      identifier: flags.featureKey ?? null,
      source: tokenRef(flags.source),
      targets
    });
  }
  // **A SUMMON'S ARRIVAL CARD** (04's Dark Minion's raise, `effects/after-blow.mjs`;
  // a creature's summon placed from its card, `dice/chat.mjs#placeSummonFromCard`):
  // the tokens that rose, and the key of what called them.
  if (flags.kind === "summon") {
    const risen = cleanRisen(flags.risen);
    return featureRecord({
      trigger: "rise", contentVisible,
      sceneId: flags.source?.sceneId ?? risen[0]?.sceneId ?? null,
      identifier: flags.featureKey ?? null,
      source: tokenRef(flags.source),
      risen
    });
  }
  // **THE DEATH KNIGHT'S TWO CARDS THAT ARE NO USE CARD** (02 §7, run F5): Inscribed
  // Runeweapon's inscription (`effects/death-knight.mjs#useInscription`) and a mount worked over a
  // Long Rest (`effects/mount-works.mjs#useMountWork`: Deathcharger, Charger's Blessing, Ritual of
  // the Steed), each speaking from the knight's token, the mount work carrying the kind chosen as
  // the state its row's cue answers. A feature with no row says `no-row`.
  if (flags.kind === "inscription" || flags.kind === "mountWork") {
    const source = speakerToken(message);
    const inscription = flags.kind === "inscription";
    const option = typeof flags.option === "string" && flags.option ? flags.option : null;
    return featureRecord({
      trigger: "use", contentVisible,
      sceneId: source?.sceneId ?? null,
      identifier: inscription ? "inscribed-runeweapon" : (slugOf(flags.feature ?? "") || null),
      source,
      ...(!inscription && option ? { states: [option] } : {})
    });
  }
  // **A CONSTRUCT'S CUTTING GEAR** (14 §13's Tinker constructs; the lead, 2026-10-22):
  // its own card (`effects/legacy-uses.mjs#useCuttingGear`), which names the construct
  // as its SPEAKER - `ChatMessage.getSpeaker` records the token it spoke from, at the
  // moment it spoke - and nothing else; the ability's key is its name's.
  if (flags.kind === "cuttingGear") {
    const source = speakerToken(message);
    return featureRecord({
      trigger: "use", contentVisible,
      sceneId: source?.sceneId ?? null,
      identifier: abilityKeyOf(CUTTING_GEAR.name),
      source
    });
  }
  // **A SOVEREIGN DOOR'S OWN CARD** (02 §7 and 04; the plan's C14): Too Beautiful to Die's hold, Royal Due,
  // Tasting Bite and Latch On landed, the latch's drain, Blood Prison's tear and a blood curse thrown off -
  // each speaking from the token it names, its creature resolved off the uuid the card carries
  // (`rules/sovereign-animations.mjs#sovereignCardCue`). Any other `sovereign` card plays nothing.
  const sov = sovereignCardCue(flags);
  if (sov) {
    const source = speakerToken(message);
    // Hemoplague's spread names every creature it reached (`targetUuids`, D-1392); every other card one.
    const targets = sov.self ? [source] : (Array.isArray(sov.targetUuids) ? sov.targetUuids : [sov.targetUuid]).map(tokenOfUuid);
    const named = targets.filter(Boolean);
    return featureRecord({
      trigger: sov.trigger, contentVisible,
      sceneId: source?.sceneId ?? named[0]?.sceneId ?? null,
      identifier: sov.key,
      source,
      targets: named
    });
  }
  // **A DEMON HUNTER DOOR'S OWN CARD** (the Demon Hunter plan's Phase 6; D-1580): Devour Soul's landed devour,
  // speaking from the hunter's token and naming the creature whose soul was taken
  // (`rules/demon-hunter-animations.mjs#demonHunterCardCue`). Any other `demonHunterCard` card plays nothing.
  const dh = demonHunterCardCue(flags);
  if (dh) {
    const source = speakerToken(message);
    const named = [tokenOfUuid(dh.targetUuid)].filter(Boolean);
    return featureRecord({
      trigger: dh.trigger, contentVisible,
      sceneId: source?.sceneId ?? named[0]?.sceneId ?? null,
      identifier: dh.key,
      source,
      targets: named
    });
  }
  // **A WITCH HUNTER DOOR'S OWN CARD** (wave 3, D-2096): a brew drunk or an oil laid (`whBrewUse`), the Medallion's
  // whispered sense and Read the Trail's card (`witchHunterCard`), each speaking from the hunter's token
  // (`rules/witch-hunter-animations.mjs#witchHunterCardCue`). A whispered card is no content to a reader it was not
  // whispered to, so the law refuses it as `hidden` there.
  const wh = witchHunterCardCue(flags);
  if (wh) {
    const source = speakerToken(message);
    return featureRecord({ trigger: wh.trigger, contentVisible, sceneId: source?.sceneId ?? null, identifier: wh.key, source });
  }
  // **A SPELLBREAKER DOOR'S OWN CARD** (slice SB-D): Arcane Siphon's success, speaking from the Spellbreaker's token and
  // naming the caster it drew on, rerouted or not (`rules/spellbreaker-feature-animations.mjs#spellbreakerCardCue`).
  const sb = spellbreakerCardCue(flags);
  if (sb) {
    const source = speakerToken(message);
    const named = [tokenOfUuid(sb.casterUuid)].filter(Boolean);
    return featureRecord({ trigger: sb.trigger, contentVisible, sceneId: source?.sceneId ?? named[0]?.sceneId ?? null, identifier: sb.key, source, targets: named });
  }
  // **A VOIDCALLER'S BRIMMING CARD** (slice VC-D): the prompt, the free line under the Face Beneath, or Spill Over's
  // offer, each speaking from the Voidcaller's token (`rules/voidcaller-feature-animations.mjs#voidcallerCardCue`).
  const vc = voidcallerCardCue(flags);
  if (vc) {
    const source = speakerToken(message);
    return featureRecord({ trigger: vc.trigger, contentVisible, sceneId: source?.sceneId ?? null, identifier: vc.key, source });
  }
  // **A SOULWARDEN DOOR'S OWN CARD** (slice SW-D): the fall's, the moved blow's, the Halls' and the claim's end, each
  // from the creature its own uuid names (a linked actor's speaker names no token), else the speaker's token
  // (`rules/soulwarden-feature-animations.mjs#soulwardenCardCue`).
  const sw = soulwardenCardCue(flags);
  if (sw) {
    const source = tokenOfUuid(sw.sourceUuid) ?? speakerToken(message);
    const named = [tokenOfUuid(sw.targetUuid)].filter(Boolean);
    return featureRecord({ trigger: sw.trigger, contentVisible, sceneId: source?.sceneId ?? named[0]?.sceneId ?? null, identifier: sw.key, source, targets: named });
  }
  // **AN ITEM'S OR A CONSUMABLE'S OWN CARD** (the Epic riders and items plan, Phase 13): a `useGear` card's
  // `itemUse`, a remedy's or a Healer's Kit's, a special thing's, and each Device mode's tick card
  // (`rules/item-use-animations.mjs#itemCardCue`). The tokens are the ones the door wrote; an actor's uuid is
  // read to its token; the speaker's token is the last word. A Device's area plays on the card as a Region
  // would, from the shape the door copied before it took the Region away.
  const item = itemCardCue(flags, { id: message?.id ?? null });
  if (item) {
    const source = tokenRef(item.source) ?? tokenOfUuid(item.sourceUuid) ?? speakerToken(message) ?? tokenOfUuid(flags.actorUuid ?? null);
    const written = (item.targets ?? []).map(tokenRef).filter(Boolean);
    const named = written.length ? written : (item.targetUuids ?? []).map(tokenOfUuid).filter(Boolean);
    return featureRecord({ trigger: item.trigger, contentVisible, sceneId: source?.sceneId ?? named[0]?.sceneId ?? item.region?.sceneId ?? null,
      identifier: item.key, source, targets: named, states: item.states ?? [],
      ...(item.region ? { region: item.region } : {}) });
  }
  return null;
}

/**
 * The token one uuid names, as a record keeps one: a token's own, or an actor's (a synthetic actor's
 * token, else its token on the viewed scene). Null where it names neither.
 */
function tokenOfUuid(uuid) {
  if (!uuid) return null;
  let doc = null;
  try { doc = globalThis.fromUuidSync?.(uuid) ?? null; } catch { doc = null; }
  if (doc?.documentName === "Token") return tokenRef({ sceneId: doc.parent?.id ?? null, tokenId: doc.id });
  if (doc?.documentName !== "Actor") return null;
  if (doc.isToken && doc.token) return tokenRef({ sceneId: doc.token.parent?.id ?? null, tokenId: doc.token.id });
  const tokenId = ownTokenIdsOf(doc)[0] ?? null;
  return tokenId ? tokenRef({ sceneId: viewed()?.id ?? null, tokenId }) : null;
}

/** A Rogue's card, as its events (`rdrCardEvents`): at the speaker's token, or from the token its door wrote. */
function rdrCardRecords(message) {
  const flags = flagsOf(message);
  const contentVisible = message?.isContentVisible !== false;
  return rdrCardEvents(flags).map(e => {
    const source = e.fromSpeaker ? speakerToken(message) : tokenRef(e.source);
    const targets = (e.targets ?? []).map(tokenRef).filter(Boolean);
    return featureRecord({ trigger: "use", contentVisible, sceneId: source?.sceneId ?? targets[0]?.sceneId ?? null,
      identifier: e.identifier, source, targets, states: e.states ?? [] });
  });
}

/**
 * **SNAKE TRAP'S SNAKES** (04's Survival; the rework's Phase 6): read off the Snare card's own update, where
 * `effects/snare-trigger.mjs` writes the trigger it resolved, on a Snare that carries Snake Trap's poison - one `use`
 * record under `snake-trap` at the creature caught. Any other card update implies nothing.
 *
 * @param {ChatMessage} message
 * @param {object} changed  the update's diff, as `updateChatMessage` hands it
 * @returns {object[]}
 */
export function snakeTrapRecords(message, changed) {
  const flags = flagsOf(message);
  // The update's diff carries only what moved inside the record (the phase and the condition), so the phase is read
  // off the diff and the creature caught off the card's whole record.
  const moved = changed?.flags?.["azeroth-rpg"]?.snareTrigger ?? null;
  const trigger = { ...(flags.snareTrigger ?? {}), ...(moved ?? {}) };
  if (!flags.snakeTrap || flags.featureKey !== "snare" || moved?.phase !== "resolved") return [];
  const caught = tokenOfUuid(trigger.tokenUuid ?? null);
  if (!caught) return [];
  return [featureRecord({ trigger: "use", contentVisible: message?.isContentVisible !== false, sceneId: caught.sceneId,
    identifier: "snake-trap", source: caught, targets: [caught] })];
}

/**
 * **SPRINT'S FREE MOVE** (02 §7's Rogue): read off the operation of the combatant update that spends it
 * (`documents/combat.mjs#spendMovement`) - one `use` record under `sprint` at the Rogue's token.
 *
 * @param {object} options  an `updateCombatant` hook's operation options
 * @returns {object[]}
 */
export function sprintRecords(options = {}) {
  return sprintCueEvents(options).map(e => featureRecord({ trigger: "use", sceneId: e.source.sceneId, identifier: e.identifier, source: tokenRef(e.source) }));
}

/**
 * **EVASION** (02 §7's Rogue: *On a successful Reflex Resilience Test from an attack or spell, you instead take no
 * damage*): read off the write that records the Test on the card that asked for it, where the feature spares its
 * holder the damage (`effects/evasion.mjs#evasionFor`) - one `use` record under `evasion` at each creature spared. A
 * failed Test, another Resilience and any other card update imply nothing.
 *
 * @param {ChatMessage} message
 * @param {object} changed  the update's diff, as `updateChatMessage` hands it
 * @returns {object[]}
 */
export function evasionRecords(message, changed) {
  const written = changed?.flags?.["azeroth-rpg"]?.resists ?? null;
  if (!written || typeof written !== "object") return [];
  const flags = flagsOf(message);
  const out = [];
  for (const key of Object.keys(written)) {
    const entry = flags.resists?.[key] ?? null;
    if (!entry || entry.success !== true) continue;
    const scene = game.scenes?.get?.(entry.sceneId ?? flags.source?.sceneId ?? "") ?? viewed();
    const token = entry.tokenId ? scene?.tokens?.get?.(entry.tokenId) ?? null : null;
    const actor = token?.actor ?? game.actors?.get?.(entry.actorId ?? "") ?? null;
    if (!evasionFor(actor, flags, entry)) continue;
    const source = token ? tokenRef({ sceneId: scene.id, tokenId: token.id }) : tokenOfUuid(actor.uuid);
    if (source) out.push(featureRecord({ trigger: "use", contentVisible: message?.isContentVisible !== false, sceneId: source.sceneId, identifier: "evasion", source }));
  }
  return out;
}

/**
 * **AN ASPECT TAKEN** (02 §7's Aspects; the rework's Phase 6): read off the operation of the Ranger's own update,
 * where `effects/ranger-aspects.mjs` writes the Aspect taken - one `use` record under the Aspect's key.
 *
 * @param {object} options  an `updateActor` hook's operation options
 * @returns {object[]}
 */
export function aspectRecords(options = {}) {
  return aspectCueEvents(options).map(e => featureRecord({ trigger: "use", sceneId: e.source.sceneId, identifier: e.identifier, source: tokenRef(e.source) }));
}

/**
 * **A SHAPESHIFT FORM LEFT** (02 §7; the rework's Phase 6): the shape's effect deleted, by any door - one `effect`
 * record under `shapeshift` on every token the Druid stands on here, carrying the leaving's state (a travel shape's
 * own, `shapeLeft` for a beast). An Avatar, a Metamorphosis or any other effect implies nothing.
 *
 * @param {ActiveEffect} effect
 * @returns {object[]}
 */
export function shapeLeaveRecords(effect) {
  const shape = flagsOf(effect).shape ?? null;
  if (!shape || SHAPE_KINDS[shape.kind]?.feature !== "Shapeshift") return [];
  const actor = effect?.parent?.documentName === "Actor" ? effect.parent : null;
  const sceneId = viewed()?.id ?? null;
  const identifier = "shapeshift";
  const privacy = featurePrivacyKey(actor?.id ?? null, identifier);
  return tokenIdsOf(actor).map(tokenId => featureRecord({
    trigger: "effect", sceneId, identifier, contentVisible: !pairPrivate(privacy), source: tokenRef({ sceneId, tokenId }),
    effect: { id: effect.id, sceneId, tokenId, actorId: actor?.id ?? null }, states: [shapeLeftState(shape.kind)],
    ...(privacy ? { privacy } : {})
  }));
}

/** The cast an Aspect's mark is keyed on: one a Ranger and an Aspect. */
const aspectCastOf = (actorId, key) => `aspect:${actorId}:${key}`;

/** The token a card's speaker names, as a record keeps one, or null. */
/**
 * A Rogue, Druid or Ranger event posted with no token (Deterrence's Focus, `effects/ranger-rework.mjs`): the speaking
 * actor's own token on the viewed scene, so the event plays where the Ranger stands (the rework's Phase 6). Only the
 * three classes' rows read it; every other event keeps its own anchor or none.
 */
function rdrSpeakerSource(message, key) {
  if (!key || !Object.hasOwn(RDR_FEATURE_ANIMATIONS, key)) return null;
  const actorId = message?.speaker?.actor ?? null;
  return speakerToken(message) ?? (actorId ? tokenOfUuid(game.actors?.get(actorId)?.uuid ?? null) : null);
}

function speakerToken(message) {
  const speaker = message?.speaker ?? null;
  return speaker?.token ? tokenRef({ sceneId: speaker.scene ?? null, tokenId: speaker.token }) : null;
}

/**
 * **WHETHER THE FEATURE CARD AN ATTACK WAS MADE FROM LANDED ITS USE** (the B4 review): a
 * Use that made a Casting Test landed on its success, and one that made none is its own
 * proof - `cardRecord`'s own reading of a Use's card. **A card that is gone is a Use
 * that cannot be proven**, and reads as one that failed: the attack then plays its own
 * form, and the feature's `hit` cue does not play (the spell's rule, D-728).
 */
function featureCardLanded(messageId) {
  const card = messageId ? game.messages?.get(messageId) ?? null : null;
  const flags = flagsOf(card);
  if (!card || (flags.kind !== "feature" && flags.kind !== "ability")) return false;
  return flags.casting === true ? flags.success === true : flags.success !== false;
}

/**
 * A feature record with every key `plan` reads, the absent ones empty. `states` are the
 * flags a laid state's arrival named its feature in (`rules/animation-records.mjs
 * #stateEntriesOf`), which a row's `state` reads; `privacy` the (user, feature) pair a
 * state's record answers to (`featurePrivacyKey`), which the director holds a state's
 * cue against until its Use's card has said whether it was private.
 */
function featureRecord({
  trigger, contentVisible = true, sceneId = null, identifier = null, casting = false, success = true,
  area = null, source = null, targets = [], steps = [], risen = [], hold = null, hit = undefined,
  effect = undefined, region = undefined, states = undefined, privacy = undefined
} = {}) {
  return {
    trigger, kind: "feature", contentVisible, sceneId, identifier, casting, success, area, source,
    targets, steps, risen, hold,
    ...(hit !== undefined ? { hit } : {}),
    ...(effect !== undefined ? { effect } : {}),
    ...(region !== undefined ? { region } : {}),
    ...(states !== undefined ? { states } : {}),
    ...(privacy !== undefined ? { privacy } : {})
  };
}

/**
 * **EVERY RECORD ONE CARD IMPLIES** (the Legacy branches' door 2), each planned on
 * its own:
 *
 * - the card's primary record (`cardRecord`);
 * - on an attack that is no Parry, a `hit` record for each key its hit answers to
 *   (`rules/animation-records.mjs#hitKeysOf`: the feature card it was made from, the
 *   bound attack patches, the riders), carrying the blow's own verdict - a miss is
 *   the law's `missed`, said rather than silent;
 * - on a spell's card or a Use's that recorded a step, an `arrive` record;
 * - on a Use's card that stood something up, a `rise` record, and one that turned a
 *   hit into a miss, a `hold` record on the user it held.
 *
 * @param {ChatMessage} message
 * @returns {object[]}
 */
export function cardRecords(message) {
  // **THE ROGUE'S OWN CARDS** (the rework's Phase 6): Poison Craft's and Tricks of the Trade's, each filed under
  // the event its door names (`rules/rdr-feature-animations.mjs#rdrCardEvents`).
  const rdr = rdrCardRecords(message);
  if (rdr.length) return rdr;
  const primary = cardRecord(message);
  if (!primary) return [];
  const out = [primary];
  if (primary.kind === "spell") {
    const paths = reflectionPaths(flagsOf(message));
    if (paths.length) {
      // The spell travels to the protected creature; only its returned payload
      // targets the caster. The second cue is an indicator, not a second cast.
      primary.targets = [...primary.targets];
      for (const path of paths) {
        primary.targets[path.index] = path.source;
        out.push(featureRecord({ trigger: "use", contentVisible: primary.contentVisible,
          sceneId: primary.sceneId, identifier: "ability:reflection-return",
          source: tokenRef(path.source), targets: [tokenRef(path.target)] }));
      }
    }
  }
  if (primary.kind === "attack" && primary.parry !== true) {
    for (const key of hitKeysOf(flagsOf(message))) {
      // **THE FEATURE CARD'S OWN VERDICT** (the B4 review): the key the attack was made
      // from answers to that card's Use, and a Use that failed - or a card that is gone -
      // plays no `hit` cue. A patch or a rider has no card behind it, and is the blow's.
      const fromThat = primary.fromFeature?.key === key;
      out.push(featureRecord({
        trigger: "hit", contentVisible: primary.contentVisible, sceneId: primary.sceneId, identifier: key,
        success: fromThat ? primary.fromFeature.success === true : true,
        source: tokenRef(primary.source), targets: primary.targets, hit: primary.hit === true
      }));
    }
    return out;
  }
  const isUse = primary.kind === "feature" && primary.trigger === "use";
  if ((primary.kind === "spell" || isUse) && primary.steps?.length) out.push({ ...primary, trigger: "arrive" });
  if ((primary.kind === "spell" || isUse) && primary.risen?.length) out.push({ ...primary, trigger: "rise" });
  // **WHAT TOUCHED THE HORDE AS IT ROSE** (the animation contract's section 1): the graft stitching
  // and Deathly Vigor's skin on the tokens the raise card names, carrying the card's verdict.
  // A plague ghoul's summon card carries it too (Grafted Flesh on the rising; the 4b review's S9).
  if (primary.kind === "spell" || flagsOf(message).kind === "summon") out.push(...raisedWithRecords(flagsOf(message), primary));
  if (isUse && primary.hold) out.push({ ...primary, trigger: "hold", targets: primary.source ? [primary.source] : [] });
  return out;
}

/** A Region's own shape, as plain data the geometry helpers read. */
function shapeOf(region) {
  const shape = region?.shapes?.[0] ?? null;
  if (!shape?.type) return null;
  const out = { type: shape.type, x: shape.x ?? null, y: shape.y ?? null };
  if (shape.type === "circle") out.radius = shape.radius ?? null;
  else if (shape.type === "cone") {
    out.radius = shape.radius ?? null;
    out.angle = shape.angle ?? null;
    out.rotation = shape.rotation ?? 0;
  } else if (shape.type === "line") {
    out.length = shape.length ?? null;
    out.width = shape.width ?? null;
    out.rotation = shape.rotation ?? 0;
  }
  return out;
}

/**
 * The half of a spell record that comes off the card rather than off the join.
 *
 * **A CARD THAT IS GONE IS A CAST THAT CANNOT BE PROVEN**, and an unproven
 * cast reads as a failure: `plan` answers `failed-cast`. That is the safe way
 * round - 07 §8 charges the Mana for a failed Casting Test and the card still
 * offers Place area, so a Region with no card to check must not draw the
 * picture a success would.
 */
function castParts(card, flags) {
  const f = flagsOf(card);
  return {
    identifier: flags.identifier ?? f.identifier ?? null,
    cast: flags.cast ?? f.cast ?? null,
    success: f.success === true,
    area: f.area ?? null,
    source: flags.source ?? f.source ?? null,
    targets: Array.isArray(f.targets) ? f.targets : [],
    contentVisible: card ? card.isContentVisible !== false : true
  };
}

/**
 * A REGION PLACED FROM A CARD. A measured area or a totem's aura carries no `cast`.
 *
 * **AND A REGION A FEATURE PLACED** (the Legacy branches' door 2), which is the
 * feature's own record before it is a cast's: the key `regionFlagsFromCard` copies
 * off a feature's card - only where the Use did not fail, so a Region carrying one is
 * itself the proof - or the key a trap names (04's Shadow Trap, placed after the
 * payment). Its anchor is the one the Region recorded, else the trap's setter.
 */
export function regionRecord(region) {
  const flags = flagsOf(region);
  const featureKey = featureKeyOfRegion(flags);
  // **A REGION THIS READER IS NOT SHOWN ANNOUNCES NOTHING** (the B4 review's MUST-FIX):
  // a GM's hidden trap, or one set to the GM's or its observers' eyes, plays no cue on
  // a board that does not draw it - for a feature's Region and a spell's alike.
  const shown = regionShownHere(region);
  if (featureKey) {
    const privacy = featurePrivacyKey(actorIdOfUuid(regionLayerUuid(flags)), privacyKeyOfRegion(flags) ?? featureKey);
    const record = featureRecord({
      trigger: "region",
      contentVisible: shown,
      sceneId: region?.parent?.id ?? null,
      identifier: featureKey,
      source: tokenRef(flags.source) ?? sourceOfUuid(flags[TRAP_FLAG]?.setter ?? null),
      region: { id: region.id, sceneId: region?.parent?.id ?? null, shape: shapeOf(region) },
      // A Breath's school and shape (stage 2B): the state its `region` cue answers.
      ...(typeof flags.breathState === "string" && flags.breathState ? { states: [flags.breathState] } : {}),
      ...(privacy ? { privacy } : {})
    });
    // A trap is set BEFORE its Use's card is posted: the director holds its cue for the
    // card, which says whether this reader may see the Use (the B4 review).
    return privacy ? { ...record, awaitCard: true } : record;
  }
  if (!flags.cast) return null;
  const card = linkedCard(flags.messageId ?? null, flags.cast);
  const parts = castParts(card, flags);
  return {
    trigger: "region",
    kind: "spell",
    sceneId: region?.parent?.id ?? null,
    ...parts,
    contentVisible: parts.contentVisible && shown,
    region: { id: region.id, sceneId: region?.parent?.id ?? null, shape: shapeOf(region) }
  };
}

/**
 * Whether a Region is drawn for this reader off the Region layer (`rules/animation-records
 * .mjs#regionShown`, v14's `Region#isVisible` less the layer's own branches).
 */
function regionShownHere(region) {
  const isGM = game.user?.isGM === true;
  let isObserver = isGM;
  try {
    isObserver = isGM || region?.testUserPermission?.(game.user, "OBSERVER") === true;
  } catch {
    isObserver = isGM;
  }
  return regionShown({ hidden: region?.hidden === true, visibility: region?.visibility, isGM, isObserver });
}

/** Who placed a feature's Region: the card's caster, else a trap's setter. */
function regionLayerUuid(flags) {
  return flags?.caster ?? flags?.[TRAP_FLAG]?.setter ?? null;
}

/** The token a document's holder is standing on, on the viewed scene. */
function tokenIdsOf(actor) {
  if (!actor) return [];
  const sceneId = viewed()?.id ?? null;
  if (actor.isToken) {
    const doc = actor.token ?? null;
    return doc && doc.parent?.id === sceneId ? [doc.id] : [];
  }
  return (actor.getActiveTokens?.(false, true) ?? [])
    .filter(doc => doc?.parent?.id === sceneId)
    .map(doc => doc.id);
}

/** Where an effect came FROM, for a channel drawn back to its caster. */
function originSource(effect) {
  return sourceOfUuid(effect?.origin ?? null);
}

/**
 * The token, on the viewed scene, of the actor (or the item's actor) one uuid
 * names: an effect's `origin`, a trap's setter, a floor's holder.
 */
function sourceOfUuid(uuid) {
  if (!uuid) return null;
  let actor = null;
  try { actor = fromUuidSync(uuid); } catch { actor = null; }
  const carrier = actor?.documentName === "Actor" ? actor : actor?.actor ?? null;
  const tokenId = tokenIdsOf(carrier)[0] ?? null;
  return tokenId ? { sceneId: viewed()?.id ?? null, tokenId } : null;
}

/**
 * The feature key a Region records, or null: a feature card's, else a trap's. A Witch Hunter's Ash ring carrying 04's
 * Ashen Ring is filed under the talent (`rules/witch-hunter-animations.mjs#ashRingKeyOf`), off what the Region
 * recorded when it was placed.
 */
function featureKeyOfRegion(flags) {
  const key = ashRingKeyOf(flags) ?? flags?.[TRAP_FLAG]?.identifier ?? null;
  return typeof key === "string" && key ? key : null;
}

/**
 * The key a Region's privacy pair is noted under: its Use card's own key, never a talent's that only reshaped it -
 * the Region's named privacy key first (04's Firestream names its Ember Sign card's `ember-sign`; wave 2d-A, D-2133),
 * through the one reading (`rules/animation-records.mjs#regionPrivacyKey`).
 */
function privacyKeyOfRegion(flags) {
  return regionPrivacyKey(flags, flags?.[TRAP_FLAG]?.identifier ?? null);
}

/**
 * The actor's OWN tokens on the viewed scene - its synthetic token, or its LINKED
 * ones - never an unlinked copy of its world actor, which is another creature.
 */
function ownTokenIdsOf(actor) {
  if (!actor) return [];
  const sceneId = viewed()?.id ?? null;
  if (actor.isToken) {
    const doc = actor.token ?? null;
    return doc && doc.parent?.id === sceneId ? [doc.id] : [];
  }
  return (actor.getActiveTokens?.(true, true) ?? [])
    .filter(doc => doc?.parent?.id === sceneId)
    .map(doc => doc.id);
}

/**
 * The features a state's flags name for what laid it, each key once
 * (`rules/animation-records.mjs#stateEntriesOf`): the key, the name, the FLAGS that
 * named it (`states`, sorted - what a row's `state` reads) and the (user, feature) pair
 * its privacy answers to.
 *
 * @param {object} flags
 * @param {string[]|null} [only]
 * @param {string|null} [origin]  the effect's `origin`, the layer where no flag names one
 * @returns {Array<{identifier: string, name: string, states: string[], privacy: string|null}>}
 */
function stateNames(flags, only = null, origin = null) {
  const out = new Map();
  for (const entry of stateEntriesOf(flags, { only })) {
    const key = slugOf(entry.name);
    if (!key) continue;
    const held = out.get(key) ?? { identifier: key, name: entry.name, states: [], privacy: null };
    if (!held.states.includes(entry.flag)) held.states.push(entry.flag);
    held.privacy ??= featurePrivacyKey(actorIdOfUuid(stateLayerOf(entry, origin)), key);
    out.set(key, held);
  }
  return [...out.values()].map(s => ({ ...s, states: s.states.sort() }));
}

/**
 * **A STATE A FEATURE LAID, ARRIVING** (the Legacy branches' door 2): one `effect`
 * record a feature its flags name, on EVERY token the effect's holder stands on here -
 * the loop stands on each (the B4 review: the cue played on the first alone), each
 * carrying the flags that named it (`states`) and its privacy pair.
 */
function featureEffectRecords(effect, flags, only = null, { born = "create" } = {}) {
  const named = stateNames(flags, only, effect?.origin ?? null);
  if (!named.length) return [];
  const actor = effect?.parent?.documentName === "Actor" ? effect.parent : null;
  const tokenIds = tokenIdsOf(actor);
  const sceneId = viewed()?.id ?? null;
  const source = originSource(effect);
  const out = [];
  for (const { identifier, states, privacy } of named) {
    for (const tokenId of tokenIds.length ? tokenIds : [null]) {
      const record = featureRecord({
        trigger: "effect", sceneId, identifier, source,
        // **A STATE BORN WITH ITS EFFECT MAY HAVE BEEN LAID BEFORE ITS USE'S CARD**: the
        // director holds it for the card (`awaitCard`). A condition's marks arrive by a
        // card's own button - the card is in - and are judged by what it said.
        contentVisible: born === "update" ? !pairPrivate(privacy) : true,
        effect: { id: effect.id, sceneId, tokenId, actorId: actor?.id ?? null },
        states, ...(privacy ? { privacy } : {})
      });
      out.push(born === "create" && privacy ? { ...record, awaitCard: true } : record);
    }
  }
  return out;
}

/**
 * **THE RUNE FLARE'S RECORDS** (02 §7: every rune spent, for any reason; run F5): read off the
 * operation of the update that spent them, where the one rune door wrote what it spent and from
 * which token (`documents/runes.mjs#spendRunesOn`, `rules/animation-records.mjs
 * #RUNE_SPEND_OPTION`) - one `use` record a kind, under `rune:<kind>`. An update that names no
 * spend implies nothing.
 *
 * @param {object} options  an `updateActor` hook's operation options
 * @returns {object[]}
 */
/**
 * **THE CLAWS COMING OUT** (02 §7's Blood-Forged Claws; the plan's C14; D-1168): read off the
 * claws' own equip update, where the sheet's Equip toggle named the token
 * (`rules/claws.mjs#CLAWS_EQUIP_OPTION`) - one `use` record under `claws-equip` at the
 * Sovereign. Any other item update, and the claws taken off, imply nothing.
 *
 * @param {Item} item
 * @param {object} changed
 * @param {object} options  an `updateItem` hook's operation options
 * @returns {object[]}
 */
export function clawsEquipRecords(item, changed, options = {}) {
  const at = clawsEquipCue(item, changed, options);
  if (!at) return [];
  return [featureRecord({ trigger: "use", sceneId: at.sceneId, identifier: CLAWS_EQUIP_CUE, source: { sceneId: at.sceneId, tokenId: at.tokenId } })];
}

export function runeSpendRecords(options = {}) {
  const spend = cleanRuneSpend(options?.[RUNE_SPEND_OPTION] ?? null);
  if (!spend) return [];
  const source = { sceneId: spend.sceneId, tokenId: spend.tokenId };
  // **A USE'S RUNES FLARE ONLY WHERE ITS CARD MAY BE READ** (D-1013, O-382): the spend is written
  // before the Use's card, so a flare carrying the Use's (user, feature) pair waits for that card,
  // exactly as a state laid before it does (`awaitCard`, `stateCueVerdict`), and a card this client
  // may not read refuses it as `hidden`. **Only a card that arrives AFTER the flare speaks for it**
  // (`cardFreshMs: 0`): the spend always lands before its own card, so a card seen earlier is an
  // earlier Use's, and a second Use made within ten seconds must not take the first one's privacy.
  return spend.kinds.map(kind => {
    const record = featureRecord({
      trigger: "use", sceneId: spend.sceneId, identifier: `${RUNE_PREFIX}${kind}`, source,
      ...(spend.privacy ? { privacy: spend.privacy } : {})
    });
    // O-395 and the close review's finding 5: a longer wait (`FLARE_CARD_WAIT_MS`), HIDDEN where it
    // ends with no card (`cardFailClosed`), and a blind card's own author sees their own (O-394).
    return spend.privacy ? { ...record, awaitCard: true, cardFreshMs: 0, cardWaitMs: FLARE_CARD_WAIT_MS, cardFailClosed: true, cardOwnBlind: true } : record;
  });
}

/**
 * **THE ESSENCE WISP'S RECORD** (02 §7's Necromancer; the animation contract's §2): read off the
 * operation of the pool write that raised the Essence, where the death watch wrote the gain
 * (`effects/death-watch.mjs`, `rules/animation-records.mjs#ESSENCE_GAIN_OPTION`) - one `use`
 * record under `essence:gain`, the wisp running from the corpse to the Necromancer. An update that
 * names no gain (a GM's hand, a refund) implies nothing.
 *
 * @param {object} options  an `updateActor` hook's operation options
 * @returns {object[]}
 */
export function essenceGainRecords(options = {}) {
  const record = essenceGainRecord(options?.[ESSENCE_GAIN_OPTION] ?? null);
  return record ? [record] : [];
}

/**
 * **SOUL HARVEST'S WISP** (02 §7's Warlock; the Necromancer plan's Phase 7): read off the operation
 * of the Mana write the death watch made for it (`effects/death-watch.mjs#deathWatchQueryHandler`,
 * `rules/animation-records.mjs#SOUL_HARVEST_OPTION`) - one `use` record under `soul-harvest`, in
 * the Essence wisp's shape, from the corpse to the Warlock. Any other Mana write implies nothing.
 *
 * @param {object} options  an `updateActor` hook's operation options
 * @returns {object[]}
 */
export function soulHarvestRecords(options = {}) {
  const record = essenceGainRecord(options?.[SOUL_HARVEST_OPTION] ?? null, SOUL_HARVEST_KEY);
  return record ? [record] : [];
}

/**
 * **A RAISED DEAD COLLAPSING** (02 §7's Command the Dead; the animation contract's section 3): read
 * off the operation of the Token delete that removed it, where the collapse door wrote the bodies
 * (`effects/necromancer-horde.mjs#collapseHordeTokens`) - one `use` record under `horde:collapse`.
 * A token deleted with no cue (a GM's hand delete, a scene's deletion) implies nothing.
 *
 * @param {TokenDocument} token
 * @param {object} options  a `deleteToken` hook's operation options
 * @returns {object[]}
 */
export function collapseRecords(token, options = {}) {
  const record = collapseRecordFor(options?.[COLLAPSE_OPTION] ?? null, token?.id ?? null);
  return record ? [record] : [];
}

/**
 * **A FORCED MOVE'S RECORD** (02's Death Grip, on its failed Test; D-1015, O-383; every push and pull
 * since O-397): read off the operation of the token's own displacement, where the one
 * forced-movement door wrote it (`effects/forced-movement.mjs#forceMove`,
 * `rules/animation-records.mjs#FORCED_MOVE_OPTION`) - an `arrive` record for the feature (or for
 * `FORCED_MOVE_KEY` where no feature was named), carrying the move as a `pull` or `push` step and
 * the cause's token as its source where the caller named it. The Use's card arrived before its creature's Test, so its privacy is already known here:
 * a pair this client knows was private refuses the pull as `hidden`, the rule an update's state cue
 * follows. A displacement that names no pull implies nothing.
 *
 * @param {object} options  an `updateToken` hook's operation options
 * @returns {object[]}
 */
export function forcedMoveRecords(options = {}) {
  const cue = cleanForcedMoveCue(options?.[FORCED_MOVE_OPTION] ?? null);
  if (!cue) return [];
  return [featureRecord({
    trigger: "arrive", sceneId: cue.step.sceneId ?? cue.by?.sceneId ?? null, identifier: cue.key,
    contentVisible: !pairPrivate(cue.privacy ?? null), source: cue.by, steps: [cue.step],
    ...(cue.privacy ? { privacy: cue.privacy } : {})
  })];
}

/**
 * **EVERY CUE AN EFFECT'S CREATION IMPLIES**: the spell's (`effectRecord`, the
 * `cast|effect` fallback) on every token its holder stands on here, and one for each
 * feature whose state it is.
 *
 * @param {ActiveEffect} effect
 * @returns {object[]}
 */
export function effectRecords(effect) {
  const out = [];
  const spell = effectRecord(effect);
  if (spell) {
    // ONE A TOKEN, as the loop stands one a token (the B4 review, pulled in for the
    // spells beside the features): a linked actor on the board twice is two creatures.
    const actor = effect?.parent?.documentName === "Actor" ? effect.parent : null;
    const tokenIds = tokenIdsOf(actor);
    if (tokenIds.length > 1) {
      for (const tokenId of tokenIds) out.push({ ...spell, effect: { ...spell.effect, tokenId } });
    } else out.push(spell);
  }
  out.push(...featureEffectRecords(effect, flagsOf(effect)));
  return out;
}

/**
 * **EVERY CUE AN EFFECT'S UPDATE IMPLIES** (the Legacy branches' door 2), read off
 * the update's own diff and nothing else - an effect is written for many reasons,
 * and only two of them are events:
 *
 * - **a floor caught a blow** (`effects/blow-doors.mjs#aegisFloor` writes its catch
 *   count each time; 04's Big Bad Voodoo's aura floor): a `hold` record on the
 *   creature held, from whoever's floor it is;
 * - **a condition's landing marks arrived** (`effects/inflict.mjs` writes them after
 *   the condition is toggled on): an `effect` record for each feature they name -
 *   04's Bad Mojo's Stun, Serpent Ward's Poisoned - read from `CONDITION_MARK_FLAGS`
 *   alone, so an aura rewritten on its door's every pass cues nothing.
 *
 * @param {ActiveEffect} effect
 * @param {object} changed  the update's diff, as `updateActiveEffect` hands it
 * @returns {object[]}
 */
export function effectUpdateRecords(effect, changed) {
  const diff = changed?.flags?.["azeroth-rpg"] ?? null;
  if (!diff || typeof diff !== "object") return [];
  const out = [];
  const caught = diff[FLOOR_FLAG];
  if (caught && typeof caught === "object" && Object.hasOwn(caught, "caught")) {
    const hold = floorHoldRecord(effect);
    if (hold) out.push(hold);
  }
  out.push(...featureEffectRecords(effect, diff, CONDITION_MARK_FLAGS, { born: "update" }));
  // **A SHAPESHIFT FORM CHANGED IN PLACE** (the rework's Phase 6): `documents/shapes.mjs#takeShape` rewrites the
  // effect for the new form, which is a taking of that form.
  const shape = flagsOf(effect).shape ?? null;
  if (diff.shape && typeof diff.shape === "object" && Object.hasOwn(diff.shape, "kind") && SHAPE_KINDS[shape?.kind]?.feature === "Shapeshift") {
    out.push(...featureEffectRecords(effect, flagsOf(effect), ["shape"], { born: "update" }));
  }
  return out;
}

/**
 * A floor's catch, as a `hold` record: on the creature held - EVERY token it stands on
 * here (the B4 review) - from the floor's holder, under the holder's privacy pair.
 */
function floorHoldRecord(effect) {
  const floor = flagsOf(effect)[FLOOR_FLAG] ?? null;
  const identifier = slugOf(floor?.name ?? "");
  if (!identifier) return null;
  const actor = effect?.parent?.documentName === "Actor" ? effect.parent : null;
  const tokenIds = tokenIdsOf(actor);
  const sceneId = viewed()?.id ?? null;
  const privacy = featurePrivacyKey(actorIdOfUuid(floor?.by ?? null), identifier);
  return featureRecord({
    trigger: "hold", sceneId, identifier,
    contentVisible: !pairPrivate(privacy),
    source: sourceOfUuid(floor?.by ?? null),
    targets: tokenIds.map(tokenId => ({ sceneId, tokenId })),
    effect: { id: effect.id, sceneId, tokenId: tokenIds[0] ?? null, actorId: actor?.id ?? null },
    ...(privacy ? { privacy } : {})
  });
}

/**
 * AN EFFECT LAID BY A CARD'S Apply.
 *
 * This is the `cast|effect` fallback's anchor: a buff with no recorded target
 * is animated on whoever it landed on. `plan` refuses it where the cast DID
 * record targets (`recorded-targets`), so the two never both fire.
 */
export function effectRecord(effect) {
  const flags = flagsOf(effect);
  if (!flags.cast) return null;
  const card = linkedCard(flags.messageId ?? null, flags.cast);
  const actor = effect?.parent?.documentName === "Actor" ? effect.parent : null;
  const tokenId = tokenIdsOf(actor)[0] ?? null;
  return {
    trigger: "effect",
    kind: "spell",
    sceneId: viewed()?.id ?? null,
    ...castParts(card, flags),
    // Each committed utility carrier announces only its own recipient. The
    // whole original target list here would replay all six recipients six times.
    ...(flags.utilitySpell ? {targets: []} : {}),
    effect: { id: effect.id, sceneId: viewed()?.id ?? null, tokenId, actorId: actor?.id ?? null }
  };
}

/**
 * A RESILIENCE TEST RECORDED ON A SPELL CARD (D-726).
 *
 * The law plays a `resist` cue only for a FAILED Test - 07's transformations
 * and banishments wait for one - and answers `resisted` for a success, which
 * is a word rather than a silence.
 *
 * @param {ChatMessage} message  the spell card
 * @param {object} entry  one `flags.azeroth-rpg.resists.<key>` record
 */
export function resistCueRecord(message, entry) {
  const flags = flagsOf(message);
  if (flags.kind !== "spell" || !entry?.key) return null;
  return {
    trigger: "resist",
    kind: "spell",
    contentVisible: message?.isContentVisible !== false,
    sceneId: flags.source?.sceneId ?? entry.sceneId ?? null,
    identifier: flags.identifier ?? null,
    cast: flags.cast ?? null,
    success: flags.success === true,
    area: flags.area ?? null,
    source: flags.source ?? null,
    targets: Array.isArray(flags.targets) ? flags.targets : [],
    resist: {
      tokenId: entry.tokenId ?? null,
      actorId: entry.actorId ?? null,
      success: entry.success === true
    }
  };
}

/* ------------------------------------------------------------------ */
/*  State: what the world currently holds                              */
/* ------------------------------------------------------------------ */

/**
 * Every actor that could be holding a Sustain or wearing a laid effect: the
 * world's own, and the unlinked actors standing on the viewed scene.
 *
 * The same two lists `liftSpellEffects` walks, and for the same reason -
 * a Sustain is held by an actor, and an actor is either the world's or a
 * token's.
 */
function carriers() {
  const seen = new Set();
  const out = [];
  for (const actor of game.actors ?? []) {
    if (actor && !seen.has(actor.uuid)) { seen.add(actor.uuid); out.push(actor); }
  }
  for (const token of viewed()?.tokens ?? []) {
    const actor = token.actor;
    if (actor && !seen.has(actor.uuid)) { seen.add(actor.uuid); out.push(actor); }
  }
  return out;
}

/**
 * THE RESILIENCE TESTS RECORDED FOR THE CASTS CURRENTLY HELD.
 *
 * **ONLY THE CASTS OF A SPELL WHOSE ROW ACTUALLY TAKES A `sustain-resisted`
 * LOOP**, and the shipped table has none (D-727), so on every world today this
 * is handed an empty set and does not touch chat at all. That matters: the
 * walk is thousands of messages on a long session's log, and the reconcile
 * runs on every token move, every effect and every Region change while a fight
 * is going on. Gating it on the Sustain alone would have walked the log on
 * every stride of a held Blizzard, for a binding nothing uses.
 *
 * Newest first, because a re-rolled Test is the one the table accepted (D-726).
 */
function resistsFor(casts) {
  if (!casts.size) return [];
  const out = [];
  const messages = game.messages?.contents ?? [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const flags = flagsOf(messages[i]);
    if (flags.kind !== "spell" || !flags.cast || !casts.has(flags.cast)) continue;
    for (const record of Object.values(flags.resists ?? {})) {
      if (!record?.key) continue;
      out.push({
        cast: flags.cast,
        tokenId: record.tokenId ?? null,
        actorId: record.actorId ?? null,
        sceneId: record.sceneId ?? null,
        success: record.success === true
      });
    }
  }
  return out;
}

/**
 * WHAT THE WORLD HOLDS, as `loopsFor` reads it.
 *
 * Every ending falls out of this: a Sustain dropped by any of its five paths
 * is an entry that is no longer here, a deleted effect is a row that is gone,
 * a deleted Region the same, and a scene change rebuilds the whole snapshot.
 * There is no "end the loop" code path anywhere in this layer.
 *
 * @param {{resisted?: Set<string>}} [options]  which identifiers take a
 *   `sustain-resisted` loop. Defaults to the shipped table's (an empty set);
 *   a caller injecting a table into `loopsFor` passes the matching set here,
 *   or the loop it added would find no record to stand on.
 */
export function stateSnapshot({ resisted = RESISTED_IDENTIFIERS } = {}) {
  const scene = viewed();
  const sceneId = scene?.id ?? null;
  const sustains = [];
  const effects = [];
  const regions = [];
  // **THE MARKS A FEATURE NAMES A CREATURE WITH** (04's The Challenge and The Long
  // Watch; the Legacy branches' doors 2 and 18), on the creature marked: read off
  // the user whether or not the user stands on this board, since the marked
  // creature is the one that has to.
  const marks = [];

  for (const actor of carriers()) {
    for (const entry of actor.getFlag?.("azeroth-rpg", "sustaining") ?? []) {
      if (!entry?.cast) continue;
      // **A SPELL'S SUSTAIN NAMES ITS SPELL; A FEATURE'S NAMES NONE** (`castSpell`
      // writes `spellId`, `holdUseSustain` and Flametongue's door `null`), and a
      // feature's anchors on the holder's own tokens where no source was recorded.
      const feature = !entry.spellId;
      sustains.push({
        cast: entry.cast,
        identifier: entry.identifier ?? null,
        name: entry.name ?? null,
        actorId: actor.id,
        source: entry.source ?? null,
        targets: Array.isArray(entry.targets) ? entry.targets : [],
        kind: feature ? "feature" : "spell",
        ...(feature && !entry.source?.tokenId ? { tokenIds: ownTokenIdsOf(actor) } : {}),
        // The holder's privacy pair for what its Use began (the B4 review).
        ...(feature ? { privacy: featurePrivacyKey(actor.id, entry.identifier ?? null) } : {})
      });
    }
    // The Long Watch: the user's own flag, on the creature watched, seen only where
    // this client owns the user (the lead: *"Yes"*).
    const watch = markRow("watch", actor.getFlag?.("azeroth-rpg", WATCH_FLAG) ?? null, { cast: actor.id, owned: actor.isOwner === true, actorId: actor.id });
    if (watch) marks.push(watch);
    // The Sovereign's prey (02 §7's Hunt Mortal), on the creature marked, seen by every reader.
    const prey = preyRowOf(actor);
    if (prey) marks.push(prey);
    // The Soulwarden's Worthy Foe (02 §7), on the creature its flag names, seen by every reader (slice SW-D).
    const foe = worthyFoeRowOf(actor);
    if (foe) marks.push(foe);
    // The Ranger's Aspects held (02 §7; the rework's Phase 6), each a mark on the Ranger's own token, seen by every
    // reader, ended by the drop that takes it out of the record (D-729).
    for (const aspect of aspectMarks(actor.getFlag?.("azeroth-rpg", ASPECT_FLAG) ?? null)) {
      const tokenId = ownTokenIdsOf(actor)[0] ?? null;
      const row = markRow("aspect", { tokenId, sceneId, source: aspect.name }, { cast: aspectCastOf(actor.id, aspect.key), owned: true, actorId: actor.id });
      if (row) marks.push(row);
    }
    for (const effect of actor.effects ?? []) {
      if (effect.active === false) continue;
      const challenge = markRow("challenge", flagsOf(effect)[CHALLENGE_FLAG] ?? null, { cast: effect.id, owned: true, actorId: actor.id });
      if (challenge) marks.push(challenge);
    }
    const tokenIds = tokenIdsOf(actor);
    if (!tokenIds.length) continue;
    for (const effect of actor.effects ?? []) {
      const flags = flagsOf(effect);
      // **A STATE A FEATURE LAID** (door 2): by the name its own flags give for its
      // source - one row a (key, token) pair, keyed by the effect AND the key.
      if (!flags.cast) {
        const named = stateNames(flags, null, effect.origin ?? null);
        if (!named.length) continue;
        const source = originSource(effect);
        for (const { identifier, name, states, privacy } of named) {
          for (const tokenId of tokenIds) {
            effects.push({
              id: effect.id, cast: stateCast(effect.id, identifier), identifier, kind: "feature",
              active: effect.active !== false, sceneId, tokenId, actorId: actor.id, name, source,
              // Which of the feature's states this is (a row's `state`), and whose Use
              // laid it, for its privacy (the B4 review).
              states, privacy
            });
          }
        }
        continue;
      }
      const source = originSource(effect);
      // ONE ROW PER (EFFECT, TOKEN) PAIR: a linked actor standing on the board
      // twice wears one effect and is two creatures.
      for (const tokenId of tokenIds) {
        effects.push({
          id: effect.id,
          cast: flags.cast,
          identifier: flags.identifier ?? null,
          active: effect.active !== false,
          sceneId,
          tokenId,
          actorId: actor.id,
          name: flags.spellName ?? effect.name ?? null,
          ...(flags.identifier === "lightning-shield" && flags.lightningShield
            ? { charges: flags.lightningShield.charges } : {}),
          source
        });
      }
    }
  }

  for (const region of scene?.regions ?? []) {
    const flags = flagsOf(region);
    // **WHETHER THIS READER IS SHOWN THE REGION** (the B4 review's MUST-FIX): v14's
    // `Region#isVisible` off the layer (`regionShown`) - a GM's hidden trap is the GM's
    // alone, an OBSERVER one stands for whoever the Region's own ownership lets observe
    // it, and the GM's own rule holds for a spell's Region as for a feature's.
    const shown = regionShownHere(region);
    // **A REGION A FEATURE PLACED** (door 2), keyed by the Region itself: it is the
    // state, and no cast stands behind a trap.
    const featureKey = featureKeyOfRegion(flags);
    if (featureKey) {
      regions.push({
        id: region.id, sceneId, cast: region.id, identifier: featureKey, kind: "feature",
        name: region.name ?? null, shape: shapeOf(region), shown,
        privacy: featurePrivacyKey(actorIdOfUuid(regionLayerUuid(flags)), privacyKeyOfRegion(flags) ?? featureKey)
      });
    }
    if (!flags.cast) continue;
    regions.push({
      id: region.id,
      sceneId,
      cast: flags.cast,
      identifier: flags.identifier ?? null,
      shape: shapeOf(region),
      shown
    });
  }

  return {
    sceneId,
    isGM: game.user?.isGM === true,
    pxPerFt: pixelsPerFoot(scene),
    tokens: tokenFacts(),
    sustains,
    effects,
    regions,
    marks,
    // See `resistsFor`: the casts of a SUSTAIN WHOSE ROW TAKES THAT BINDING,
    // never every held Sustain. The shipped table makes this an empty set.
    resists: resistsFor(new Set(sustains.filter(s => resisted.has(s.identifier)).map(s => s.cast)))
  };
}

/** The cast a Sovereign's prey loop is keyed on: one a Sovereign, so a new mark replaces the old. */
const preyCastOf = actor => `prey${actor.id}`;

/**
 * **THE SOVEREIGN'S PREY, AS A MARK** (02 §7's Hunt Mortal; the plan's C14): the mark while it stands
 * (`rules/sovereign-animations.mjs#preyMarkState`, CORE's own `preyActive`), on the token the flag
 * recorded or, for a mark made on an actor alone, that actor's token on the viewed scene. Null where no
 * mark stands or no token of the prey is here.
 */
function preyRowOf(actor) {
  const raw = actor.getFlag?.("azeroth-rpg", PREY_FLAG) ?? null;
  if (!raw) return null;
  let prey = null;
  try { prey = globalThis.fromUuidSync?.(raw.actorUuid ?? "") ?? null; } catch { prey = null; }
  const dead = Number(prey?.system?.health?.value) <= 0
    || prey?.statuses?.has?.(globalThis.CONFIG?.specialStatusEffects?.DEFEATED ?? "dead") === true;
  const liveCombats = [...(game.combats ?? [])].filter(c => c?.started).map(c => c.id);
  const state = preyMarkState(raw, { liveCombats, now: Number(game.time?.worldTime) || 0, preyDead: dead });
  if (!state) return null;
  const sceneId = state.sceneId ?? viewed()?.id ?? null;
  const tokenId = state.tokenId ?? (prey ? ownTokenIdsOf(prey)[0] ?? null : null);
  return markRow("prey", { tokenId, sceneId, source: state.source }, { cast: preyCastOf(actor), owned: true, actorId: actor.id });
}

/**
 * **THE SOULWARDEN'S WORTHY FOE, AS A MARK** (02 §7; slice SW-D): the creature the Soulwarden's flag names
 * (`soulwarden-features.mjs#WORTHY_FOE_FLAG`, `cleanMark`'s `{tokenId, sceneId, actorId, name}`), filed under the
 * feature's own name. The doors clear the flag when the foe falls, the fight ends or another is named, and the
 * reconciler ends the loop with it (D-729). Null where no foe is named or the flag names no token.
 */
function worthyFoeRowOf(actor) {
  const raw = actor.getFlag?.("azeroth-rpg", WORTHY_FOE_FLAG) ?? null;
  if (!raw?.tokenId) return null;
  return markRow(WORTHY_FOE_MARK_KIND, { tokenId: raw.tokenId, sceneId: raw.sceneId ?? null, source: SW_FEATURES.worthyFoe }, { cast: worthyFoeCastOf(actor.id), owned: true, actorId: actor.id });
}

/**
 * One mark as the snapshot keeps it: the feature's key off the name the mark
 * records (`source`, written by `workflows.useFeature` beside the creature), the
 * creature marked, and whether this client may see it. Null for a mark that names
 * no creature or no feature - one laid before door 2 recorded its source.
 */
function markRow(kind, raw, { cast, owned, actorId = null }) {
  const tokenId = typeof raw?.tokenId === "string" && raw.tokenId ? raw.tokenId : null;
  const identifier = slugOf(raw?.source ?? "");
  if (!tokenId || !identifier || !cast) return null;
  return {
    kind, identifier, cast, owned: owned === true, name: raw.source,
    target: { sceneId: typeof raw.sceneId === "string" && raw.sceneId ? raw.sceneId : null, tokenId },
    // The marker's privacy pair (the B4 review): the mark is carried by the user.
    privacy: featurePrivacyKey(actorId, identifier)
  };
}

/**
 * **EVERY FEATURE LOOP'S CAST THE WORLD STILL HOLDS, on any scene** (the director's
 * pruning, `liveCasts`'s other half): a state's `effect.key`, a mark's (the Challenge's
 * effect, the Long Watch's warden), a feature's Region. A feature's Sustain is a
 * `sustaining` entry, which `liveCasts` reads already.
 *
 * @returns {Set<string>}
 */
export function liveFeatureCasts() {
  const casts = new Set();
  const seen = new Set();
  const carriers = [...(game.actors ?? [])];
  for (const scene of game.scenes ?? []) {
    for (const region of scene.regions ?? []) if (featureKeyOfRegion(flagsOf(region))) casts.add(region.id);
    for (const token of scene.tokens ?? []) if (token.actor) carriers.push(token.actor);
  }
  for (const actor of carriers) {
    if (!actor || seen.has(actor.uuid)) continue;
    seen.add(actor.uuid);
    if (actor.getFlag?.("azeroth-rpg", WATCH_FLAG)) casts.add(actor.id);
    if (actor.getFlag?.("azeroth-rpg", PREY_FLAG)) casts.add(preyCastOf(actor));
    if (actor.getFlag?.("azeroth-rpg", WORTHY_FOE_FLAG)) casts.add(worthyFoeCastOf(actor.id));
    for (const aspect of aspectMarks(actor.getFlag?.("azeroth-rpg", ASPECT_FLAG) ?? null)) casts.add(aspectCastOf(actor.id, aspect.key));
    for (const effect of actor.effects ?? []) {
      const flags = flagsOf(effect);
      if (flags[CHALLENGE_FLAG]) casts.add(effect.id);
      if (flags.cast) continue;
      for (const { identifier } of stateNames(flags)) casts.add(stateCast(effect.id, identifier));
    }
  }
  return casts;
}
