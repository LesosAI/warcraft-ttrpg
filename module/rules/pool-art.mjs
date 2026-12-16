/**
 * **THE THREE KEPT POOLS AS PICTURES** (the three-classes plan, groundwork phase G): the Soulwarden's Valor,
 * the Voidcaller's Murmur and the Spellbreaker's Spellcharge draw one picture a point of the cap on the
 * character sheet's pool bar (`templates/actor/partials/pool.hbs`), lit where a point is held and dark where
 * it is not. Pure, no Foundry imports (CLAUDE.md §3); the sheet hands its localised words in a bag.
 *
 * - **Valor**: a winged spear, state 4 lit and state 0 dark; the pool's emblem takes the state its fill reaches.
 * - **Murmur**: an Old God's eye, open and glowing where held, shut and dark where not; the emblem likewise.
 * - **Spellcharge**: the glyph in its school's colour where held (02 §7: *each point records the school it
 *   came from*), the dark glyph where not.
 *
 * **Colour is never the only carrier** (CLAUDE.md §12): every picture carries its words in core's tooltip and
 * an `aria-label` - the school's name on a Spellcharge point, held or empty on every point - and the bar's own
 * count is text beside it.
 *
 * The files are `assets/art/resources/<name>.png`, tracked and on `tools/publish/lib.mjs#INCLUDE`;
 * `pool-art.test.mjs` holds every path this module can answer to a file on disk, because an `<img>` that
 * 404s is a console error and the smoke run fails on one.
 */

import { MURMUR } from "./murmur.mjs";
import { SPELLCHARGE, SPELLCHARGE_SCHOOLS, glyphsOf } from "./spellcharge.mjs";
import { VALOR } from "./valor.mjs";

/** Where the pictures are served from, relative to Foundry's route root. */
export const RESOURCE_ART_ROOT = "systems/azeroth-rpg/assets/art/resources";

/** The pools drawn as pictures. */
export const ART_POOLS = Object.freeze([VALOR, MURMUR, SPELLCHARGE]);

/** The highest state of a Valor or Murmur picture (`<pool>-0.png` to `<pool>-4.png`). */
export const TOP_STATE = 4;

/** Whether a pool draws as pictures. */
export function drawsArt(name) {
  return ART_POOLS.includes(name);
}

/** Every file this module can answer, as `assets/art/resources/` names it. */
export function artFiles() {
  const out = [];
  for (const pool of [VALOR, MURMUR]) for (let i = 0; i <= TOP_STATE; i += 1) out.push(`${pool}-${i}.png`);
  for (const s of SPELLCHARGE_SCHOOLS) out.push(`${SPELLCHARGE}-${s}.png`);
  out.push(`${SPELLCHARGE}-empty.png`);
  return out;
}

const src = file => `${RESOURCE_ART_ROOT}/${file}`;
const int = v => Math.max(0, Math.trunc(Number(v)) || 0);

/**
 * The state a fill reaches, 0 to 4: nothing held is 0, a full pool 4, and anything between rounds to the
 * nearest state, never 0 for a point held and never 4 short of the cap.
 *
 * @param {number} value
 * @param {number} cap
 */
export function fillState(value, cap) {
  const v = int(value), c = int(cap);
  if (!v || !c) return 0;
  if (v >= c) return TOP_STATE;
  return Math.min(TOP_STATE - 1, Math.max(1, Math.round((TOP_STATE * v) / c)));
}

/**
 * One segment a point of the cap, in `pool.hbs`' shape: `{filled, kind, label, art}`. Spellcharge's held
 * points come first in `SPELLCHARGE_SCHOOLS`' order (`glyphsOf`), each named for its school.
 *
 * @param {{name: string, value: number, max: number, schools?: object|null}} pool
 * @param {{held: string, empty: string, schools?: object}} words  `schools` maps a school to its point's words
 * @returns {Array<{filled: boolean, kind: string, label: string, art: string}>}
 */
export function artSegments({ name, value = 0, max = 0, schools = null } = {}, words = {}) {
  const held = int(value), cap = Math.max(int(max), 0);
  if (name === SPELLCHARGE) {
    return glyphsOf({ record: schools, value: held, cap }).map(g => g.filled
      ? { filled: true, kind: `charge-${g.school}`, label: words.schools?.[g.school] ?? g.school, art: src(`${SPELLCHARGE}-${g.school}.png`) }
      : { filled: false, kind: "charge-empty", label: words.empty ?? "", art: src(`${SPELLCHARGE}-empty.png`) });
  }
  if (name !== VALOR && name !== MURMUR) return [];
  const length = Math.max(cap, held);
  return Array.from({ length }, (_, i) => i < held
    ? { filled: true, kind: `${name}-held`, label: words.held ?? "", art: src(`${name}-${TOP_STATE}.png`) }
    : { filled: false, kind: `${name}-empty`, label: words.empty ?? "", art: src(`${name}-0.png`) });
}

/**
 * The emblem beside the pool's label: Valor's and Murmur's state by fill, decorative (the count is text beside
 * it). Spellcharge has none, since a point's school is what its glyph shows. Null for any other pool.
 *
 * @param {{name: string, value: number, max: number}} pool
 * @returns {{src: string, state: number}|null}
 */
export function poolEmblem({ name, value = 0, max = 0 } = {}) {
  if (name !== VALOR && name !== MURMUR) return null;
  const state = fillState(value, max);
  return { src: src(`${name}-${state}.png`), state };
}
