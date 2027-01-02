/**
 * Azeroth RPG — system entry point.
 * Private, unpublished system. See CLAUDE.md for architecture rules.
 */

import { AZEROTH } from "./config.mjs";
import { CharacterData } from "./data/actor/character.mjs";
import { NpcData } from "./data/actor/npc.mjs";
import { ITEM_DATA_MODELS } from "./data/item/index.mjs";
import { AzerothActor } from "./documents/actor.mjs";
import { AzerothItem } from "./documents/item.mjs";
import { AzerothCombat, AzerothCombatant, onMoveToken, onPreMoveToken, remainingMovement } from "./documents/combat.mjs";
import { registerRoll } from "./dice/azeroth-roll.mjs";
import { registerConditions } from "./effects/conditions.mjs";
import { registerCreatureFormHooks } from "./effects/creature-forms.mjs";
import { registerPoolChange } from "./effects/pool-change.mjs";
import { registerChatHooks } from "./dice/chat.mjs";
import { registerPassiveHooks } from "./effects/passives.mjs";
import { registerAuraHooks } from "./effects/auras.mjs";
import { registerSustainedAreaHooks } from "./canvas/sustained-areas.mjs";
// 07 §12's Sandwall: the sight-blocking Wall along its line (O-267, the 2a fix stage).
import { registerSandWallHooks } from "./canvas/sand-walls.mjs";
import { registerSustainedSpellHooks } from "./effects/sustained-spells.mjs";
import { registerSpellstealReview } from "./applications/spellsteal-review.mjs";
import { registerHungerMasteredReview } from "./applications/hunger-mastered-review.mjs";
import { registerSoulLinkHooks } from "./effects/soul-link.mjs";
import { registerImageProjectionHooks } from "./effects/image-projection-lifecycle.mjs";
import { registerProjectionProtectionHooks } from "./effects/image-projection-protection.mjs";
import { registerIceBlockProtectionHooks } from "./effects/ice-block-protection.mjs";
import {registerDispersionProtectionHooks} from "./effects/dispersion-protection.mjs";
// A deleted scene's tokens leave core's effect registry, and a write the area
// and aura passes owe a deleted scene is never sent (the full-suite fix of D-757).
import { registerDurationHooks } from "./effects/durations.mjs";
import { registerNpcSearingTotemHooks } from "./documents/npc-searing-totem-hooks.mjs";
import { registerCarrionScarabHooks } from "./documents/carrion-scarab-lifecycle.mjs";
import { registerFelShodHooks } from "./canvas/fel-shod.mjs";
import { registerReflectionHooks } from "./effects/reflection.mjs";
import { registerVeknissHooks } from "./effects/vekniss.mjs";
import { registerBloodpetalHooks } from "./effects/bloodpetal.mjs";
import { registerBloodHooks } from "./effects/blood.mjs";
import { registerDredgePoisonHooks } from "./effects/dredge-poison.mjs";
import { registerAfflictionHooks } from "./effects/affliction-clock.mjs";
// 08 §5's Plaguebound on the world's clock (D-911).
import { registerTraitClockHooks } from "./effects/trait-clock.mjs";
// 14 §1's Boss Actions (D-809): a side switched back, copies gone with the fight.
import { registerBossDoorHooks } from "./effects/boss-doors.mjs";
import { registerVirulentPoisonHooks } from "./effects/virulent-poison.mjs";
import { registerFireguardBurnHooks } from "./effects/fireguard-burn.mjs";
import { registerFleshRotHooks } from "./effects/flesh-rot.mjs";
import { registerToxicPoisonHooks } from "./effects/toxic-horror.mjs";
import { registerVirulentHitHooks } from "./effects/virulent-hit.mjs";
import { registerLightningShieldReviewHooks } from "./effects/lightning-shield-review.mjs";
import { registerFireShieldReviewHooks } from "./effects/fire-shield-review.mjs";
import { registerWildRegenerationHooks } from "./effects/wild-regeneration.mjs";
import { registerMindFlayClockHooks } from "./effects/qiraji-mind-flay-clock.mjs";
import { registerDestroyerEncounterHooks } from "./effects/obsidian-encounter.mjs";
import { registerMindFlayLifecycleHooks } from "./effects/qiraji-mind-flay-lifecycle.mjs";
import { registerDreadlordSleepHooks } from "./effects/dreadlord-sleep.mjs";
import { registerConsumeShadowsHooks } from "./effects/consume-shadows-hooks.mjs";
import { registerLesserInvisibilityHooks } from "./effects/lesser-invisibility-hooks.mjs";
import { registerCoreHoundPackHooks } from "./effects/core-hound-pack-hooks.mjs";
import { registerMaggotGooHooks } from "./effects/maggot-goo-hooks.mjs";
import { registerMindslayerDeathHooks } from "./effects/mindslayer-death-hooks.mjs";
import { registerAberrationDeathHooks } from "./effects/arcane-aberration-death-hooks.mjs";
import { registerBleakheartHooks } from "./effects/bleakheart-hooks.mjs";
import { registerMobileAlertHooks } from "./effects/mobile-alert-hooks.mjs";
import { registerNpcSneakHooks } from "./effects/npc-sneak.mjs";
import { registerWhirlwindInterruptions } from "./effects/syndicate-whirlwind-interruptions.mjs";
import { registerWhirlwindLifecycle } from "./effects/syndicate-whirlwind-lifecycle.mjs";
import { registerCrushridgeDeathHooks } from "./effects/crushridge-death-hooks.mjs";
import { registerDeathWatch } from "./effects/death-watch.mjs";
// A corrupted player character says a line now and then, and after a rest (D-2541).
import { registerCorruptionVoices } from "./effects/corruption-voices.mjs";
import { registerCrushridgeHelpHooks } from "./effects/crushridge-call-for-kin.mjs";
import { registerMobileFlareVisibility } from "./effects/mobile-alert-visibility.mjs";
// 07 §15's Hunter's Brand, Hunting Ground and Gaze of the Sightless: core's invisibility answered for the hunter (D-1544).
import { registerHunterSight } from "./effects/demon-hunter-sight.mjs";
import { registerTokenShrinkHooks } from "./canvas/token-shrink.mjs";
import { registerElunesLightHooks } from "./canvas/elunes-light.mjs";
import { registerCorpseCandle } from "./canvas/corpse-candle.mjs";
import { registerTokenLightHooks } from "./canvas/token-light.mjs";
import { registerDaylightHooks, resumeClock } from "./effects/daylight.mjs";
import { lightItem, putOut, registerLightSourceHooks, shutterLight } from "./effects/light-sources.mjs";
import { registerDaylightDial } from "./applications/daylight-dial.mjs";
import { registerLevelBanner } from "./applications/level-banner.mjs";
import { registerPartyLevelButton } from "./applications/party-level.mjs";
import { registerSceneSettings } from "./applications/scene-settings.mjs";
import { openGivePerception, registerGivePerception } from "./applications/give-perception.mjs";
import { registerPerceptionTokens } from "./canvas/perceptions.mjs";
import { livingReport, registerLivingScenes } from "./canvas/living-scenes.mjs";
import { clearPerceptions, givePerception, registerPerceptions } from "./effects/perceptions.mjs";
import { playUI, registerUISounds, setSounder } from "./helpers/ui-sound.mjs";
import { registerTempHealthHud } from "./canvas/hud-temp.mjs";
import { registerSentinelPackHooks } from "./effects/anubisath-pack-hooks.mjs";
import { registerSentinelStrikeHooks } from "./effects/sentinel-mortal-strike.mjs";
import { registerSentinelMendingHooks } from "./effects/sentinel-mending.mjs";
import { registerSentinelEnrageHooks } from "./effects/sentinel-enrage.mjs";
import { registerSerratedBiteHooks } from "./effects/serrated-bite.mjs";
import { registerFrostShotHooks } from "./effects/frost-shot.mjs";
import { registerFrostArmorHooks } from "./effects/frost-armor.mjs";
import { registerFrostShotChange } from "./effects/frost-shot-change.mjs";
import { registerAncientDespairMovement } from "./effects/ancient-despair-movement.mjs";
import { registerSeductionMovement } from "./effects/seduction-movement.mjs";
import { registerTarReactionHooks } from "./effects/tar-reactions.mjs";
import { registerInWorldHooks } from "./canvas/in-world.mjs";
// Difficult ground and what a foot costs (D-757): the terrain, the movement
// actions and the Region behavior at `init`, and what entering an area does.
import { registerMovementCosts } from "./canvas/behaviors.mjs";
import { registerAreaStrikeHooks } from "./effects/area-strikes.mjs";
import { registerStruckTestHooks } from "./effects/struck-tests.mjs";
// The damage door's rulings (D-777): temporary Health that ends with the effect
// carrying it, and 07's Aegis floor's heal when it goes.
import { registerTemporaryHealthHooks } from "./effects/temporary-health.mjs";
// A thrall released when its Charmed ends (the Legacy branches' door 25).
import { registerLegacyUseHooks } from "./effects/legacy-uses.mjs";
// D-779: Undying Rage's fall when its held rounds run out, and Bracing lifted by a move.
import { registerClassAnswerHooks } from "./effects/class-answers.mjs";
import { registerMeasureControls } from "./canvas/measure.mjs";
// A view that is not the board may be pressed for a pick (D-763), and the pick
// waiting is announced and may be cancelled from outside (D-767).
import { cancelPick, pickState, registerPickSurface } from "./canvas/place.mjs";
// The animation layer (D-729, D-730): cues each client plays for itself, loops
// each client reconciles against the world, and the door that stops one.
import { animations, registerAnimationHooks } from "./animation/director.mjs";
import { registerAnimationControl } from "./animation/control.mjs";
import { registerAnimationWindowHooks } from "./applications/animations.mjs";
import * as workflows from "./dice/workflows.mjs";
import { registerChronoHooks } from "./effects/chronomancer.mjs";
// 04's Guardian of Time (stage 2c): Turned Aside's Sand on a miss, and Distortion Field's ground.
import { registerGuardianHooks } from "./effects/guardian.mjs";
// The Ranger rework: the Aspects' clock and redraws, and Deterrence's miss under the Monkey.
import { registerRangerHooks } from "./effects/ranger-rework.mjs";
import { registerFieldHooks } from "./canvas/distortion-field.mjs";
// 02's Recall marked on the board (D-889; the lead's play-test).
import { registerRecallMarkerHooks } from "./canvas/recall-marker.mjs";
// 07 §9's Decay re-laid where a creature's locations move, and Temporal Sanctuary's held effects (stage 2a fix).
import { registerDecayHooks } from "./effects/decay.mjs";
import { registerSandAuraHooks } from "./effects/sand-auras.mjs";
// The hotbar (the lead, 2026-09-13): the system had no macro code at all.
import * as macros from "./macros.mjs";
import { promptExposure } from "./effects/exposure-prompt.mjs";
import { advanceClock, spanWords } from "./effects/world-clock.mjs";
import { parseSpan } from "./rules/world-time.mjs";
import { registerHotbarDrop } from "./macros.mjs";
import { attackWithDialog, castWithDialog, npcAttackWithDialog } from "./applications/actions.mjs";
import * as affixes from "./rules/affixes.mjs";
import { AzerothRoll } from "./dice/azeroth-roll.mjs";
import { preloadTemplates, registerHelpers } from "./helpers/handlebars.mjs";
import { registerMindControlHooks } from "./effects/mind-control-hooks.mjs";
import { registerEnslaveClock } from './effects/enslave-clock.mjs';
import { registerMindSootheReceipts } from './effects/mind-soothe.mjs';
import { registerDominationDeletion } from './effects/domination-deletion.mjs';
import { registerElunesRegardHooks } from "./effects/elunes-regard.mjs";
import { registerMilitiaDrillHooks } from "./effects/militia-drill.mjs";
import { registerChromaticTalentHooks } from "./effects/chromatic-talents.mjs";
import { AzerothCharacterSheet } from "./applications/character-sheet.mjs";
import { AzerothNpcSheet } from "./applications/npc-sheet.mjs";
import { AzerothItemSheet } from "./applications/item-sheet.mjs";
import { AzerothCompendiumBrowser, CATEGORIES } from "./applications/compendium-browser.mjs";
import { registerBrowserButton } from "./applications/browser-button.mjs";
import { AzerothCharacterCreator } from "./applications/creator.mjs";
import { registerCreatorButton } from "./applications/creator-button.mjs";
import { registerQueries } from "./queries.mjs";
import { registerSchoolExpansion } from "./effects/school-expansion.mjs";
import { recoverStarfallOffers, registerStarfallRecoveryHooks } from "./effects/starfall-recovery.mjs";
import * as bound from "./documents/bound.mjs";
// A totem's minute and Totem Mastery's hold, and the Doomguard that broke its binding (the class adjustment pass).
import { registerTotemHooks } from "./documents/totems.mjs";
import { registerDoomguardHooks } from "./effects/doomguard-binding.mjs";
// A shape is one Active Effect and one writer (02 §7, D-769).
import * as shapes from "./documents/shapes.mjs";
// Damage or healing laid on a creature at the start of each of its turns (D-770).
import { endTick, endTickAndHeal, landTicks, layTickOn, tickEffectsOf, tickLaidBy } from "./effects/ticks.mjs";
import { AzerothNpcGenerator } from "./applications/npc-generator.mjs";
import { AzerothLootGenerator } from "./applications/loot-generator.mjs";
import * as loot from "./rules/loot.mjs";
import * as lootOffer from "./documents/loot-offer.mjs";
import { AzerothLootOffer, registerLootOfferHooks } from "./applications/loot-offer.mjs";
import { registerLootOfferFolderDoor } from "./applications/loot-offer-folder.mjs";
import * as auction from "./documents/auction.mjs";
import * as trade from "./documents/trade.mjs";
import { AzerothTradeWindow, openTradeFor, registerTradeHooks } from "./applications/trade-window.mjs";
import { AzerothAuctionHouse, registerAuctionHouseHooks } from "./applications/auction-house.mjs";
import { AzerothAuctionSetup } from "./applications/auction-setup.mjs";
import { registerGeneratorButton } from "./applications/npc-generator-button.mjs";
// The GM's downtime toggle, drawn only while crafting is held to downtime (D-1914).
import { registerDowntimeButton } from "./applications/downtime-button.mjs";
import { registerLootButton } from "./applications/loot-generator-button.mjs";
import { AzerothRecipeMaker, openRecipeMaker, registerRecipeButton } from "./applications/recipe-maker.mjs";
import { registerIdentifyDirectory } from "./applications/identify-directory.mjs";
import { registerWorldMapButton } from "./applications/world-map-button.mjs";
import { registerRulesJournalsButton } from "./applications/rules-journals-button.mjs";
import { openHandbook } from "./applications/handbook.mjs";
import { registerHandbook, refreshHandbook } from "./applications/handbook-hooks.mjs";
import * as bestiary from "./rules/bestiary.mjs";
import { runMigrations, pending, SETTING_KEY } from "./migrations/index.mjs";
import { registerSettings } from "./settings.mjs";
// A player's request answered on this client is never the GM's own action (O-787).
import { playerWatchStanding, watchPlayerRequests } from "./helpers/player-requests.mjs";
import { AzerothCombatTracker } from "./applications/combat-tracker.mjs";
import { registerPauseVideo } from "./applications/pause-video.mjs";
import { registerQuenchTests } from "./testing/quench-tests.mjs";
import { ROUND_SECONDS } from "./rules/area-ticks.mjs";

// No-op unless the Quench module is active — safe in production worlds.
registerQuenchTests();

Hooks.once("init", () => {
  console.log("azeroth-rpg | Initializing Azeroth RPG system");

  CONFIG.AZEROTH = AZEROTH;

  // Document classes. AzerothActor's prepareBaseData calls super, which is
  // load-bearing on V14: Actor#prepareBaseData clears the Active Effect phase
  // tracker and skipping it throws on the second data preparation.
  CONFIG.Actor.documentClass = AzerothActor;
  registerMobileFlareVisibility();
  registerHunterSight();
  CONFIG.Item.documentClass = AzerothItem;
  // Side-based turn order. Initiative is never rolled (D-256), so the sort is
  // replaced rather than the formula configured.
  CONFIG.Combat.documentClass = AzerothCombat;
  CONFIG.Combatant.documentClass = AzerothCombatant;
  CONFIG.Combat.initiative = { formula: null, decimals: 0 };
  // The side-based tracker. `ui.combat` is instantiated at setup, so the
  // override has to land at init.
  CONFIG.ui.combat = AzerothCombatTracker;

  // Data models — no template.json; every subtype is a TypeDataModel.
  Object.assign(CONFIG.Actor.dataModels, {
    character: CharacterData,
    npc: NpcData
  });
  Object.assign(CONFIG.Item.dataModels, ITEM_DATA_MODELS);

  // Conditions become status effects. V14 keys CONFIG.statusEffects by id
  // where V13 had an array.
  registerConditions();
  // A pool's cap raised by an effect is the system's own change type (2026-09-06).
  registerPoolChange();
  registerFrostShotChange();
  // A condition the system applied with a duration goes when it expires
  // (D-628) rather than lingering suppressed on the sheet. Only effects the
  // system creates carry a duration.
  CONFIG.ActiveEffect.expiryAction = "delete";
  // And a scene deleted takes its unlinked tokens' timed effects out of core's
  // registry, as core does for a token deleted on its own: left in it, the
  // next expiry deletes them in a batch the server refuses.
  registerDurationHooks();
  // **A ROUND IS SIX SECONDS OF THE WORLD'S CLOCK** (05: *Round - ~6 seconds*; O-289, D-893;
  // the lead, 2026-11-10: *"6 second round is fine."*). Core then advances the clock six
  // seconds at every round of every fight (`Combat#getTimeDelta`, 14.367), and reframes a
  // span counted in rounds as seconds once its fight is over
  // (`ActiveEffect#_prepareCombatBasedDuration`). `turnTime` stays 0: a turn has no length
  // of its own, so the clock moves once a round and never twice.
  CONFIG.time.roundTime = ROUND_SECONDS;
  // The Chronomancer's offers and its suspensions' ends (stage 2b).
  registerChronoHooks();
  registerGuardianHooks();
  registerRangerHooks();
  registerFieldHooks();
  registerRecallMarkerHooks();
  registerDecayHooks();
  registerSandAuraHooks();
  registerReflectionHooks();
  registerVeknissHooks();
  registerBloodpetalHooks();
  // The San'layn's Open Vein unit lines on its card (02 §5; D-1149).
  registerBloodHooks();
  registerDredgePoisonHooks();
  registerAfflictionHooks();
  registerTraitClockHooks();
  registerBossDoorHooks();
  registerVirulentPoisonHooks();
  registerFireguardBurnHooks();
  registerFleshRotHooks();
  registerToxicPoisonHooks();
  registerVirulentHitHooks();
  registerLightningShieldReviewHooks();
  registerFireShieldReviewHooks();
  registerWildRegenerationHooks();
  registerMindFlayLifecycleHooks();
  registerMindFlayClockHooks();
  registerDestroyerEncounterHooks();
  registerDreadlordSleepHooks();
  registerConsumeShadowsHooks();
  registerLesserInvisibilityHooks();
  registerCoreHoundPackHooks();
  registerMaggotGooHooks();
  registerMindslayerDeathHooks();
  registerAberrationDeathHooks();
  registerBleakheartHooks();
  registerMobileAlertHooks();
  registerNpcSneakHooks();
  registerWhirlwindInterruptions();
  registerWhirlwindLifecycle();
  registerCrushridgeDeathHooks();
  // THE ONE DEATH OBSERVER (the Necromancer plan's door 1): the four creature listeners above
  // register on it, and it carries Essence and Soul Harvest.
  registerDeathWatch();
  registerCorruptionVoices();
  // 02 §7's horde: the death watch's Necromancer listeners, the phylactery and Enslave the Dead.
  import("./effects/necromancer-horde.mjs").then(m => m.registerHordeHooks()).catch(err => console.warn("azeroth-rpg | horde hooks", err));
  // 07 §17's Necromancer spells (run 4c-S): Soul Cage and Mark of the Grave on the death watch, Corpse
  // Candle's light and the markers put out, Deathmask's face put back, Contagion's daily spread.
  import("./effects/necromancer-spells.mjs").then(m => m.registerNecroSpellHooks()).catch(err => console.warn("azeroth-rpg | Necromancer spell hooks", err));
  // 02 §7's Sovereign (the San'layn and Sovereign plan's F2, C3, C4): the claw lane, the prey's death on the
  // death watch, and the claw hit's *Mark as prey*.
  import("./effects/sovereign-core.mjs").then(m => m.registerSovereignCore()).catch(err => console.warn("azeroth-rpg | Sovereign hooks", err));
  // The Sovereign's features and talents (Phase 5): the claw-hit talents, the death watch's offers, the offer
  // buttons and the latch's watch.
  import("./effects/sovereign-features.mjs").then(m => m.registerSovereignFeatures()).catch(err => console.warn("azeroth-rpg | Sovereign features", err));
  // The Sovereign's spells: held blood off a claw hit, and Royal Seal's door and sheet (D-1240).
  import("./effects/sovereign-spells.mjs").then(m => m.registerSovereignSpellHooks()).catch(err => console.warn("azeroth-rpg | Sovereign spell hooks", err));
  // 02 §7's Demon Hunter (the Demon Hunter plan's Phase 4a): Devour Soul on the death watch, I Have Prepared's end,
  // and Spectral Sight's token sight.
  import("./effects/demon-hunter-features.mjs").then(m => m.registerDemonHunterFeatures()).catch(err => console.warn("azeroth-rpg | Demon Hunter features", err));
  // The class adjustment pass (D-2229): the Quarry's mark dropping on the death watch, and its end with the fight.
  import("./effects/class-pass.mjs").then(m => m.registerClassPassHooks()).catch(err => console.warn("azeroth-rpg | class pass hooks", err));
  // The Witch Hunter's features (wave 2a-B): the Medallion's cast watcher, The Last Hunt's end, the Lull Sign's calm.
  import("./effects/witch-hunter-features.mjs").then(m => m.registerWitchHunterFeatures()).catch(err => console.warn("azeroth-rpg | Witch Hunter features", err));
  // 04's Demon Hunter talents (the Demon Hunter plan's Phase 5): Refuse the Legion's refused Charm, Betrayer's Bargain's
  // Fel, Eyes of the Nether's sight and Sight Beyond Sight's whisper.
  import("./effects/demon-hunter-talents.mjs").then(m => m.registerDemonHunterTalents()).catch(err => console.warn("azeroth-rpg | Demon Hunter talents", err));
  // 07 §15's Demon Hunter spells (the Demon Hunter plan's Phase 4b; D-1540): the hunter's sight, Immolation Aura's
  // entering strike and light, Agonizing Flames' way out and Inner Demon's torment.
  import("./effects/demon-hunter-spells.mjs").then(m => m.registerDemonHunterSpellHooks()).catch(err => console.warn("azeroth-rpg | Demon Hunter spell hooks", err));
  // 02 §7's Witch Hunter (the plan's wave 2a-A): the Tome's record of types defeated on the death watch, and Fadeleaf
  // drops' token sight as its carrier comes and goes.
  import("./effects/witch-hunter-tome.mjs").then(m => m.registerWitchHunterTome()).catch(err => console.warn("azeroth-rpg | Witch Hunter Tome", err));
  // 08 §20's The First Tome of Silver and Ash (D-2162): its two types chosen the first time it is carried.
  import("./effects/witch-hunter-tome.mjs").then(m => m.registerTomeTypes()).catch(err => console.warn("azeroth-rpg | the First Tome's types", err));
  import("./effects/witch-hunter-brews.mjs").then(m => m.registerWitchHunterBrews()).catch(err => console.warn("azeroth-rpg | Witch Hunter brews", err));
  // 08 section 12's Draught of clear sight (D-2552): the token's See Invisibility while its carrier acts.
  import("./effects/clear-sight.mjs").then(m => m.registerClearSight()).catch(err => console.warn("azeroth-rpg | the Draught of clear sight", err));
  // 02 §7's Spellbreaker (slice SB-A): the cast record and Arcane Siphon's offer on every spell card, Spell Immunity's
  // end clipping the Spellcharge, and Control Magic's keep at the Spellbreaker's turn start.
  import("./effects/spellbreaker-features.mjs").then(m => m.registerSpellbreakerFeatures()).catch(err => console.warn("azeroth-rpg | Spellbreaker features", err));
  // 04's Voidcaller talents (agent VC-B): Blind Panic on the death watch.
  import("./effects/voidcaller-talents.mjs").then(m => m.registerVoidcallerTalentHooks()).catch(err => console.warn("azeroth-rpg | Voidcaller talents", err));
  // 07 §14's Voidcaller spells (VC-C2): Lidless Watch's sight, N'Zoth's Maw's sinking and return, Devouring Dark's area.
  import("./effects/voidcaller-spell-states.mjs").then(m => m.registerVcSpellStateHooks()).catch(err => console.warn("azeroth-rpg | Voidcaller spell states", err));
  // N'Zoth's Maw's *no creature can see, target or affect it* (VC-C3): a target on it is let go, on every client.
  import("./effects/maw-shield.mjs").then(m => m.registerMawShieldHooks()).catch(err => console.warn("azeroth-rpg | N'Zoth's Maw's shield", err));
  // The Soulwarden's features (agent SW-A): the death watch's Valor, Stay the Fall and Claimed, Eyir's Chosen's flight.
  import("./effects/soulwarden-features.mjs").then(m => m.registerSoulwardenFeatures()).catch(err => console.warn("azeroth-rpg | Soulwarden features", err));
  // The Soulwarden's talents (agent SW-B): Hang on the Wind's descent, Snatch from the Fray's watch, the cards' presses.
  import("./effects/soulwarden-talents.mjs").then(m => m.registerSoulwardenTalents()).catch(err => console.warn("azeroth-rpg | Soulwarden talents", err));
  // The Rogue rework (0.20.0): Expose Armor worked out again as a Sunder comes and goes.
  import("./effects/rogue-rework.mjs").then(m => m.registerRogueRework()).catch(err => console.warn("azeroth-rpg | Rogue rework", err));
  registerCrushridgeHelpHooks();
  registerTokenShrinkHooks();
  registerElunesLightHooks();
  registerCorpseCandle();
  // Day and night, and what a character carries to see by (D-2589 to D-2594).
  registerTokenLightHooks();
  registerLightSourceHooks();
  registerDaylightHooks();
  registerDaylightDial();
  registerSceneSettings();
  // The animals and the drifting things of a scene or a Region (the immersion plan's Phase 6).
  registerLivingScenes();
  // What a corrupted character sees that is not there (the immersion plan's Phase 5).
  registerPerceptionTokens();
  registerPerceptions();
  registerGivePerception();
  // The interface's own sounds. At init: core builds its notifier from CONFIG at setup.
  registerUISounds();
  registerTempHealthHud();
  registerSentinelPackHooks();
  registerSentinelStrikeHooks();
  registerSentinelMendingHooks();
  registerSentinelEnrageHooks();
  registerSerratedBiteHooks();
  registerFrostShotHooks();
  registerFrostArmorHooks();
  registerAncientDespairMovement();
  registerSeductionMovement();
  registerTarReactionHooks();
  // A bound totem deleted moves its shaman's passives (04's Earthen Shield, D-774).
  bound.registerBoundHooks();
  // A totem's clock ending or its 60-foot hold breaking fells it (02 §7, D-2226); a loose Doomguard's carrier
  // ending returns it to the Nether (02's Greater Demon, D-2222).
  registerTotemHooks();
  registerDoomguardHooks();

  // The roll class that carries DC, Success Level, location and provenance.
  registerRoll();

  // A small public surface for macros, the sheets and the Quench batches.
  game.system.azeroth = {
    openHandbook,
    workflows, affixes, AzerothRoll, config: AZEROTH,
    browser: AzerothCompendiumBrowser, CATEGORIES,
    // The character creator (D-636) and the NPC generator (D-637), for the
    // batches and the shots; the bands beside them for a macro.
    creator: AzerothCharacterCreator,
    generator: AzerothNpcGenerator,
    bestiary,
    // The loot generator (D-666) and its law, for the batch and a macro.
    loot: AzerothLootGenerator,
    lootRules: loot,
    // The offer of loot (D-721): present, claim, finish and cancel, for the
    // batch and a macro. The window's own door is on the card and in the
    // generator; this is how a script reaches the doors behind them.
    lootOffer,
    // And the window itself, as `loot` is the generator's class: the batch
    // reads its rendered rows, and a macro may raise it.
    lootOfferWindow: AzerothLootOffer,
    // The auction house: its doors, the window everybody reads and the GM's own.
    auction,
    auctionWindow: AzerothAuctionHouse,
    auctionSetup: AzerothAuctionSetup,
    // Make a recipe (0.23.0): the window, and the call that opens it on an item.
    recipeMaker: AzerothRecipeMaker,
    openRecipeMaker,
    // A trade between two characters: its doors, its window, and the one call that begins it.
    trade: { ...trade, open: openTradeFor, Window: AzerothTradeWindow },
    // The bound-creature door (D-643): bind, release, sync, for the batches and a macro.
    bound,
    // The shape door (D-769): take, leave and the token reconciler, for the
    // batches and a macro. The class features are the players' door.
    shapes,
    // 08 §20's The First Tome of Silver and Ash (D-2162): its two types are chosen the first time a
    // Witch Hunter carries it; a GM chooses them again through this door (`force: true`).
    classItems: { chooseTomeTypes: (actor, item, options = {}) => import("./effects/witch-hunter-tome.mjs").then(m => m.chooseTomeTypes(actor, item, options)) },
    // The tick on a creature (D-770): what it carries, landing a turn's worth,
    // laying one by a door of its own, and ending one - and Swiftmend's door
    // (D-771), which ends a heal over time and heals at once, and asks first
    // whether one stands - for the batches and a macro.
    ticks: { endTick, endTickAndHeal, landTicks, layTickOn, tickEffectsOf, tickLaidBy },
    // The hotbar (the lead, 2026-09-13). A saved macro's command is one line
    // naming THIS surface, so a macro on the bar keeps working wherever the
    // module moves - a macro runs in core's sandbox, where an import of a
    // system path is legal and breaks silently on a rename.
    macros,
    // The three roll dialogs a sheet opens (the lead, 2026-09-28), for the
    // optional 3D module: a creature's attack row had no public door at all,
    // and a character's attack and cast were reachable only through a hotbar
    // item. The dialog stays the authority on DC, location and Boons (D-601).
    actions: { attackWithDialog, castWithDialog, npcAttackWithDialog },
    // What a token may still move this turn, read off the verdict a move is
    // refused by and writing nothing (D-762), for a view that shows the feet
    // left and stops a walker at the limit. The system still charges.
    movement: { remaining: remainingMovement },
    // A view drawn over the board (a 3D one) registered as a place a pick may
    // be pressed, and the aim it cannot otherwise see announced on
    // `azerothAimPreview` (D-763). `placeArea` stays the one writer. The pick
    // waiting is announced on `azerothPickState`, read by `pickState()`, and
    // cancelled as Escape cancels it by `cancelPick()` (D-767).
    canvas: { registerPickSurface, pickState, cancelPick },
    // The GM's exposure macro (`tools/macros/exposure-test.js`): asks the player who answers for each
    // ticked character to make the Test, so the roll dialog lists that player's own Boons, Banes and
    // class and race lines (2026-12-05).
    exposure: { prompt: promptExposure },
    // The GM's time macro (`tools/macros/advance-time.js`, D-2241): move the world's clock by a span either
    // way, read a typed span, say one in words. A rest moves it through `effects/world-clock.mjs#passRestTime`.
    time: { advance: advanceClock, parse: parseSpan, words: spanWords },
    // Hand a scene whose darkness was set by hand back to the clock (D-2590).
    daylight: { resume: resumeClock },
    // Light a carried thing, put it out, or close its hood (08 §11): the Gear row's own doors, for a macro.
    lights: { light: lightItem, putOut, shutter: shutterLight },
    // False perceptions: the GM's window for a character, one placed by a macro, and all of a scene's taken down.
    perceptions: { open: openGivePerception, give: givePerception, clear: clearPerceptions },
    // Living scenes: what this screen is drawing now, and why a set shows nothing.
    livingScenes: { report: livingReport },
    // The animation layer (D-729): the law, the tables, the records, the
    // reconciler and the stop door. `director.setPlayer` is how a batch swaps
    // the real Sequencer player for `testing/animation-recorder.mjs`.
    animations,
    // The interface's sounds: `play(key)` for this user, and the seam a batch swaps a recorder into.
    sounds: { play: playUI, setSounder },
    // False until the ready hook's migrations and feature sync have finished
    // (set in that hook's `finally`), for the e2e harness and a macro that must
    // not write while a migration is walking the world (B8b).
    readyWorkDone: false
  };
  // A player's bind runs on the GM's client through v14's User#query (D-643).
  registerQueries();
  registerSchoolExpansion();
  registerStarfallRecoveryHooks();

  // A sheet row dragged onto the hotbar (the lead, 2026-09-13). Core's own
  // `hotbarDrop` makes a macro that OPENS the item's sheet; this makes one
  // that swings it, and returns false so core's does not also land.
  registerHotbarDrop();

  // Sheets. ApplicationV2 only (CLAUDE.md §5); the V1 sheet is unregistered
  // so nothing falls back to it.
  const { DocumentSheetConfig } = foundry.applications.apps;
  DocumentSheetConfig.registerSheet(Actor, "azeroth-rpg", AzerothCharacterSheet, {
    types: ["character"],
    makeDefault: true,
    label: "AZEROTH.Sheet.Character"
  });
  DocumentSheetConfig.registerSheet(Actor, "azeroth-rpg", AzerothNpcSheet, {
    types: ["npc"],
    makeDefault: true,
    label: "AZEROTH.Sheet.Npc"
  });

  // EVERY compendium document is an Item. Registering no Item sheet leaves all
  // 1,339 of them opening with core's default, which knows nothing about these
  // DataModels. One sheet covers all twelve subtypes; what differs between them
  // is a field table, not a widget (see applications/item-fields.mjs).
  DocumentSheetConfig.registerSheet(Item, "azeroth-rpg", AzerothItemSheet, {
    makeDefault: true,
    label: "AZEROTH.Sheet.Item"
  });

  registerHelpers();
  registerChatHooks();
  // A creature's standing passive re-derives when what stands beside it moves
  // (D-691): data preparation is where the gate is judged, and nothing else
  // prepares a bystander's data.
  registerPassiveHooks();
  registerNpcSearingTotemHooks();
  registerCarrionScarabHooks();
  registerFelShodHooks();
  // A Signature that stands on somebody ELSE (08 §20's Bulwark of Tyr's Hand,
  // D-696): the same nudge as the passives above, plus the write - the effect
  // lands on the ally, so the active GM's client is the one that keeps it.
  registerAuraHooks();
  // An area goes when its spell does (D-756): a Sustain dropped by any of its
  // five writers, a timed area's span, a fight ended. The active GM's client
  // is the one that deletes.
  registerInWorldHooks();
  registerSustainedAreaHooks();
  registerSandWallHooks();
  registerSustainedSpellHooks();
  registerSpellstealReview();
  registerHungerMasteredReview();
  registerSoulLinkHooks();
  registerMindControlHooks();
  registerEnslaveClock();
  registerMindSootheReceipts();
  registerDominationDeletion();
  registerElunesRegardHooks();
  registerMilitiaDrillHooks();
  // 04's Court Guise (stage 3A): a guise ended by any delete of its effect is put back.
  registerChromaticTalentHooks();
  registerProjectionProtectionHooks();
  registerIceBlockProtectionHooks();
  registerDispersionProtectionHooks();
  registerImageProjectionHooks();
  // A shape on the board (D-769): a token placed for a shifted character wears
  // the shape, and a shape effect deleted by any door is leaving the shape.
  shapes.registerShapeHooks();
  // 14's creatures that change shape: Health marks, the fight's start and end (`effects/creature-forms.mjs`).
  registerCreatureFormHooks();
  // 05's temporary Health goes with the effect that carried it (D-777), on the client
  // that deleted the effect. A floor's end restores nothing since the class talent
  // audit's Benediction (D-1875).
  registerTemporaryHealthHooks();
  registerLegacyUseHooks();
  registerClassAnswerHooks();
  // 05 §10's movement costs and 07's Difficult ground (D-757). At `init`,
  // because core turns a movement action's `costMultiplier` into its cost
  // function in `Game#initializeConfig` and then freezes the actions, and it
  // builds a behavior's schema when it localises the data models - both after
  // `init` (14.367). Damage and Tests on ENTERING an area, and what a creature
  // holds *until it leaves*, on the active GM's client.
  registerMovementCosts();
  registerAreaStrikeHooks();
  // 07's Nature's Grasp (the B9a pass): the next melee hit on its holder asks the striker
  // a Test, on the active GM's client, and a hit turned into a miss lays it again.
  registerStruckTestHooks();
  // The Measure control (D-616): core hides its own in V14.
  registerMeasureControls();
  // The animation layer (D-729): the cue hooks, the loop reconciler and the
  // settle gate, plus the stop door on the Token controls and the window that
  // keeps itself in step (D-730). Registered here rather than at `ready`
  // because a cue is a hook and a card can be posted before `ready` resolves.
  registerAnimationHooks();
  registerAnimationControl();
  registerAnimationWindowHooks();
  // The browser is otherwise reachable only from the console.
  registerBrowserButton();
  // The character creator's sidebar door (D-636); a blank sheet is the other.
  registerCreatorButton();
  // Level up the party, beside New character, and the moment it plays on each player's screen.
  registerPartyLevelButton();
  registerLevelBanner();
  // The NPC generator's (D-637); an NPC's banner carries Rework.
  registerGeneratorButton();
  // The GM's downtime toggle (D-1914), only while the world enforces it.
  registerDowntimeButton();
  // The loot generator's (D-666), in the Item directory.
  registerLootButton();
  // Make a recipe (0.23.0), in the Item directory; the Forge carries its own button.
  registerRecipeButton();
  // A hidden thing in the Items sidebar reads by its kind for a player (08 §4; D-1435).
  registerIdentifyDirectory();
  // The offer of loot (D-721): the window that answers the world setting, and
  // the *Offer to players…* door on an Item folder's right click. The
  // generator's own button and the offered card's are registered with them.
  registerLootOfferHooks();
  registerLootOfferFolderDoor();
  // The auction house: its window, its button in the Item directory, and what a closed browser left half sold.
  registerAuctionHouseHooks();
  // Trades between characters: each side's window, and what a closed browser left half made.
  registerTradeHooks();
  // The world map's (D-680), in the JOURNAL directory beside the book's own
  // door (the lead, 2026-09-13), and the login opener.
  registerWorldMapButton();
  // The book into the Journals tab: 18 chapters that had only ever lived in
  // a compendium, which the Journals tab does not list.
  registerRulesJournalsButton();
  registerHandbook();
  // Swaps core's spinning icon for the system's own Game Paused animation.
  registerPauseVideo();

  registerSettings();
});

/**
 * The Party (the lead, 2026-09-06): a GM marks a character from the Actor
 * directory's right click, and the tracker and the combatant's side read
 * the flag. The hook name is core's own - `get<DocumentName>ContextOptions`,
 * fired by DocumentDirectory#_createContextMenu (verified at 14.367).
 */
// A token's move spends the turn's Move (2026-09-06).
Hooks.on("moveToken", (document, movement, operation, user) => onMoveToken(document, movement, operation, user));

// And a drag past what the turn's Half-Actions pay for is REFUSED (05 §10,
// D-718). `preMoveToken` fires on the moving client alone and a `false` return
// deletes the movement from the update (client/documents/token.mjs, 14.367);
// the handler is synchronous, so nothing inside it may be awaited.
Hooks.on("preMoveToken", (document, movement) => onPreMoveToken(document, movement));

Hooks.on("getActorContextOptions", (app, options) => {
  const actorOf = li => game.actors.get(li.dataset.entryId);
  options.push({
    label: "AZEROTH.Party.Mark",
    icon: "fa-solid fa-people-group",
    visible: li => { const a = actorOf(li); return game.user.isGM && a?.type === "character" && !a.isParty; },
    onClick: (event, li) => actorOf(li)?.setParty(true)
  }, {
    label: "AZEROTH.Party.Unmark",
    icon: "fa-solid fa-people-group",
    visible: li => { const a = actorOf(li); return game.user.isGM && a?.isParty === true; },
    onClick: (event, li) => actorOf(li)?.setParty(false)
  });
});

Hooks.once("setup", async () => {
  // Partials must be loaded before any card renders.
  await preloadTemplates();
});

/**
 * **THE DAMAGE PATH'S TWO DYNAMIC IMPORTS, LOADED AT `ready`** (O-285; the lead:
 * *"285, yes"*). `AzerothActor#applyDamage` imports the harm prevention and
 * Seduction's harm when a blow lands, so the first Apply of a session paid for
 * loading them. Started here and never awaited: nothing waits on it, and a failure
 * is a warning, since the damage path imports the same module again when it needs it.
 */
export const WARMED_DAMAGE_MODULES = Object.freeze(["./effects/harm-prevention.mjs", "./effects/seduction-harm.mjs"]);

function warmDamagePath() {
  for (const path of WARMED_DAMAGE_MODULES) {
    import(path).catch(err => console.warn(`azeroth-rpg | ${path} did not load early`, err));
  }
}

Hooks.once("ready", async () => {
  warmDamagePath();
  // **BEFORE ANY AWAIT** (O-787): core activates the `userQuery` listener just before it calls the ready
  // hooks, in the same tick, so no request is dispatched before the watch stands.
  watchPlayerRequests(game.socket, () => game.users);
  // Without the watch the GM's out-of-turn pass stays shut (it is closed by default), so say why.
  if (game.user?.isGM && !playerWatchStanding()) {
    console.warn("azeroth-rpg | Could not watch core's userQuery listener: the GM's free pass out of turn is off until Foundry's listener is found again.");
  }
  // **`game.ready` IS TRUE BEFORE THIS WORK IS DONE**: core calls the ready
  // hooks without awaiting them, so the migration chain and the feature sync
  // below run on after the world reports ready. `readyWorkDone` says when they
  // have finished, and the e2e harness's `joinAsGM` waits for it: the first
  // load after an upgrade ran migration 0.12.25 while a Quench batch made an
  // orc Warrior, and the migration, having read the orc's talents before the
  // class's grant landed, embedded Blademaster's twelve a second time (B8b).
  try {
    await runMigrations();
    if (game.user.isActiveGM && !pending(game.settings.get("azeroth-rpg", SETTING_KEY)).length) {
      await refreshHandbook();
    }
    // Every character's features are brought back into step with the table
    // (D-621): a descriptor that moved under a granted feature reaches the
    // world here, with no migration to write for it. Idempotent and quiet.
    if (game.user.isGM) {
      const touched = { created: 0, updated: 0, deleted: 0 };
      for (const actor of game.actors.filter(a => a.type === "character")) {
        const n = await actor.syncClassFeatures?.();
        for (const k of Object.keys(touched)) touched[k] += n?.[k] ?? 0;
        // And the Fatigue track's statuses (D-624), the same way.
        await actor.syncFatigue?.();
      }
      if (touched.created || touched.updated || touched.deleted) {
        console.log(`azeroth-rpg | features refreshed: ${touched.created} granted, ${touched.updated} restamped, ${touched.deleted} withdrawn`);
      }
    }
  } finally {
    if (game.system.azeroth) game.system.azeroth.readyWorkDone = true;
  }
  await recoverStarfallOffers();
  // Phase 7 lands the OFL faces (D5). Until then the fallback stack draws the
  // sheet, and this says so once rather than leaving a wrong face to be noticed.
  const faces = ["EB Garamond", "Alegreya", "Germania One"];
  const missing = faces.filter(f => !document.fonts?.check?.(`12px "${f}"`));
  if (missing.length) console.log(`azeroth-rpg | fonts not yet vendored (Phase 7): ${missing.join(", ")}`);
  console.log("azeroth-rpg | Ready");
});
