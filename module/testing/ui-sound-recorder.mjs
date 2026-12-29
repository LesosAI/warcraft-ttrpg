/**
 * THE PLAYER THAT MAKES NO NOISE: stands in for `helpers/ui-sound.mjs`'s own player whole, as
 * `animation-recorder.mjs` does for the pictures, so a batch presses the real control and reads back
 * the keys the interface would have played.
 *
 * ```js
 * const recorder = new RecordingSounder();
 * const previous = game.system.azeroth.sounds.setSounder(recorder);
 * // ... press something ...
 * recorder.take();                 // the keys since the last take, oldest first
 * game.system.azeroth.sounds.setSounder(previous);
 * ```
 */
export class RecordingSounder {
  keys = [];

  /** Whether core's audio stands unlocked; a headless page never unlocks it. */
  unlocked = true;

  ready() { return this.unlocked; }

  play(key) { this.keys.push(key); }

  /** The keys since the last take, and forget them. */
  take() { return this.keys.splice(0); }
}
