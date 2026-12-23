/**
 * **WHAT THE ROGUE / DRUID / RANGER REWORK HAS NOT YET BUILT** (D-2563 to D-2582; D-2576 makes every door part of
 * the build). Phase 3 laid the law, the data, the parser, the packs and the migration; the doors are Phase 4's and
 * the talent readers Phase 5's. Every row names the feature or talent, the phase and what is missing, and
 * `rdr-pending.test.mjs` holds it to the packs, to `class-features.mjs` and to `talent-effects.mjs`, so a row can
 * neither name a thing the packs lack nor go missing while a stamp still points here.
 *
 * Data only, with no Foundry import. A row leaves this list in the change that builds its door, and the test
 * that holds the list fails a row whose stamp or talent row no longer points here.
 */

/** A class feature whose Phase 3 stamp is a passive with a note, waiting on its door. The Rogue's six have theirs (0.20.0). */
export const RDR_PENDING_FEATURES = Object.freeze([
]);

/** A talent whose Phase 3 row carries a payload no door reads yet. */
export const RDR_PENDING_TALENTS = Object.freeze([
]);

/** The live batches that still test the retired talents' words (Quench was not run in Phase 3). */
export const RDR_PENDING_QUENCH = Object.freeze([
]);
