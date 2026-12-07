/**
 * The world map's BAKED region grid (D-2233). Pure, no Foundry imports
 * (CLAUDE.md §3): the bake tool, the window and the Vitest all read it.
 *
 * **A player's client never works out the partition.** Doing it at runtime
 * meant decoding a 21-megapixel plate onto a scratch canvas, reading 85 MB of
 * pixels back and running `landMask`, `assignOwners` and `borderMask` over
 * them, about a second of frozen main thread and 400 MB of transient memory a
 * continent, on every client, every session. `npm run map:bake`
 * (`tools/map/bake-plates.mjs`) runs that same pure geometry ONCE, at the
 * plate's FULL resolution so the coastline is the plate's own pixel for pixel,
 * then halves the answer and writes one small file a continent beside the
 * plate. The window reads that file and nothing else.
 *
 * **Half, never a quarter.** The overlays are stretched over the plate by
 * CSS, and the window zooms to eight times: at a quarter the lit region's
 * edge shows stair-steps at that zoom, at half it does not.
 *
 * **The file says what it was baked from.** Its header carries a SHA-256 of
 * every input the partition depends on (the seeds in order, the exclusions,
 * the plate's size and its own SHA-256, the geometry's thresholds and the
 * border ratio). The Vitest recomputes it from the files on disk and fails
 * when any of them has moved without a re-bake; the window recomputes it
 * from what it imported and, where it disagrees, warns and works the
 * partition out from the plate at half resolution instead, so a seed moved in
 * the boundary editor is never a broken map.
 */

import {
  MIN_ISLAND, MIN_LAKE, SEA_BLUE_BIAS, SEA_TOLERANCE,
  assignOwners, borderMask, landMask, regionBounds
} from "./map-geometry.mjs";
import { regionsOn } from "./regions.mjs";

/** Bumped whenever the byte layout or the halving rule changes; a stale format is a stale bake. */
export const GRID_FORMAT = 1;

/** The grid is the plate divided by this, on both axes. */
export const GRID_SCALE = 2;

/** A cell's low seven bits are its owner's seed index; this value is the sea. */
export const SEA_CELL = 0x7f;

/** The high bit marks a border cell. The sea never carries it. */
export const BORDER_BIT = 0x80;

/** The most seeds one plate may carry: indices 0 to 126, with 127 the sea. */
export const MAX_SEEDS = SEA_CELL;

const MAGIC = [0x41, 0x5a, 0x4d, 0x47]; // "AZMG"

/**
 * How wide a lit region's edge is drawn, as a fraction of the grid's width.
 *
 * **Never a pixel count.** It was 2, tuned against the 828px plates, and 2
 * pixels of a 3264px plate is a quarter of that on screen: sub-pixel at the
 * fit zoom, which is the fault that made the whole partition invisible the
 * first time round. The ratio is what was tuned, so the ratio is what is
 * stored, and the border is the same width on screen at any resolution (D-684):
 * 8 pixels of the full plate, 4 of the half grid, the same eight-hundredths of
 * an inch on the page.
 */
export const BORDER_RATIO = 2 / 828;

/** The border for one grid, in that grid's own cells. */
export const borderFor = width => Math.max(1, Math.round(BORDER_RATIO * width));

/**
 * The grid for one plate, and so the size of every overlay canvas.
 *
 * **The overlays are sized from this and nothing else.** At the full plate the
 * two of them held 170 MB of backing store a continent; `map-grid.test.mjs`
 * fails a `width` the window assigns a canvas from anywhere but here.
 */
export function gridSize(meta) {
  return {
    width: Math.ceil(meta.width / GRID_SCALE),
    height: Math.ceil(meta.height / GRID_SCALE)
  };
}

/** The seeds a plate carries, in the order a grid indexes them. */
export function plateSeeds(continent, shapes) {
  return regionsOn(continent)
    .filter(r => shapes.seeds[r.key])
    .map(r => ({ key: r.key, x: shapes.seeds[r.key][0], y: shapes.seeds[r.key][1] }));
}

/**
 * Give every land pixel of a picture to its nearest seed, -1 for the sea.
 *
 * The seeds go IN to the mask, so the size filter cannot take an island a
 * region stands on: the Isle of Quel'Danas is smaller than some of the noise.
 */
export function partition({ data, width, height }, { exclude = [], seeds }) {
  const land = landMask({ data, width, height }, { exclude, keep: seeds });
  return assignOwners({ width, height, land, seeds });
}

/**
 * Halve an owner grid by majority: each cell takes the owner of most of the
 * (up to) four pixels under it, the sea counting as an owner, and a tie goes
 * to the first of them in reading order. Deterministic, so a re-bake of the
 * same inputs writes the same bytes.
 */
export function halveOwners(owners, width, height) {
  const w = Math.ceil(width / 2);
  const h = Math.ceil(height / 2);
  const out = new Int16Array(w * h);
  const vals = [0, 0, 0, 0];
  for (let y = 0; y < h; y++) {
    const y0 = y * 2;
    const y1 = Math.min(height - 1, y0 + 1);
    for (let x = 0; x < w; x++) {
      const x0 = x * 2;
      const x1 = Math.min(width - 1, x0 + 1);
      vals[0] = owners[(y0 * width) + x0];
      vals[1] = owners[(y0 * width) + x1];
      vals[2] = owners[(y1 * width) + x0];
      vals[3] = owners[(y1 * width) + x1];
      // A cell at the right or bottom edge of an odd picture repeats a pixel;
      // repeating it is the same as counting it twice, which is harmless
      // because the edges of both plates are open sea.
      let best = vals[0];
      let bestCount = 0;
      for (let i = 0; i < 4; i++) {
        let count = 0;
        for (let j = 0; j < 4; j++) if (vals[j] === vals[i]) count++;
        if (count > bestCount) { best = vals[i]; bestCount = count; }
      }
      out[(y * w) + x] = best;
    }
  }
  return out;
}

/** The borders and the boxes for an owner grid, at that grid's own resolution. */
export function finishGrid(owners, width, height, count) {
  return {
    owners,
    borders: borderMask(owners, width, height, borderFor(width)),
    bounds: regionBounds(owners, count, width, height)
  };
}

/**
 * Everything a grid depends on, as one canonical string. Key order is fixed
 * by construction, so the same inputs always hash the same.
 */
export function gridHashInput({ continent, meta, seeds, plateSha256 }) {
  return JSON.stringify({
    format: GRID_FORMAT,
    scale: GRID_SCALE,
    continent,
    plate: { width: meta.width, height: meta.height, sha256: plateSha256 },
    exclude: (meta.exclude ?? []).map(({ x, y, w, h }) => [x, y, w, h]),
    seeds: seeds.map(s => [s.key, s.x, s.y]),
    geometry: {
      seaTolerance: SEA_TOLERANCE,
      seaBlueBias: SEA_BLUE_BIAS,
      minIsland: MIN_ISLAND,
      minLake: MIN_LAKE,
      borderRatio: BORDER_RATIO
    }
  });
}

/** The hash a grid's header must carry for these inputs. */
export function gridHash(inputs) {
  return sha256Hex(new TextEncoder().encode(gridHashInput(inputs)));
}

/**
 * Why a grid cannot be used for these inputs, in words, or null where it can.
 *
 * The plate's own SHA-256 is taken from the header rather than recomputed:
 * the window would have to fetch and hash six megabytes to check it, and the
 * Vitest checks it against the file on disk instead.
 */
export function gridStale(header, { continent, meta, seeds }) {
  if (!header || header.format !== GRID_FORMAT) return "was baked in an older format";
  if (header.continent !== continent) return `was baked for ${header.continent}`;
  const size = gridSize(meta);
  if (header.width !== size.width || header.height !== size.height) {
    return `is ${header.width}x${header.height} where the plate wants ${size.width}x${size.height}`;
  }
  const keys = seeds.map(s => s.key);
  if (JSON.stringify(header.keys) !== JSON.stringify(keys)) return "names other regions than the seed file";
  const want = gridHash({ continent, meta, seeds, plateSha256: header.plateSha256 });
  if (header.hash !== want) return "was baked from other seeds, exclusions or thresholds";
  return null;
}

/**
 * Pack a grid: the magic, a little-endian header length, the header as UTF-8
 * JSON, then one byte a cell (owner index, `SEA_CELL` for the sea, the border
 * flag in the high bit). The bake gzips what this returns.
 */
export function encodeGrid({ owners, borders, width, height }, header) {
  if (owners.length !== width * height) throw new Error(`owners hold ${owners.length} cells, not ${width}x${height}`);
  const head = new TextEncoder().encode(JSON.stringify({ ...header, width, height }));
  const out = new Uint8Array(8 + head.length + (width * height));
  out.set(MAGIC, 0);
  new DataView(out.buffer).setUint32(4, head.length, true);
  out.set(head, 8);
  const base = 8 + head.length;
  for (let i = 0; i < owners.length; i++) {
    const owner = owners[i];
    if (owner >= MAX_SEEDS) throw new Error(`owner ${owner} does not fit in seven bits`);
    out[base + i] = owner < 0 ? SEA_CELL : (owner | (borders[i] ? BORDER_BIT : 0));
  }
  return out;
}

/**
 * Unpack a grid into what the window reads: `owners` (-1 for the sea),
 * `borders` (1 on a border cell) and each region's bounding box, in one pass.
 */
export function decodeGrid(bytes) {
  if (bytes.length < 8 || MAGIC.some((b, i) => bytes[i] !== b)) throw new Error("not a region grid");
  const length = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + length)));
  const { width, height } = header;
  const cells = bytes.subarray(8 + length);
  if (cells.length !== width * height) throw new Error(`holds ${cells.length} cells, not ${width}x${height}`);
  const count = header.keys?.length ?? 0;
  const owners = new Int8Array(width * height);
  const borders = new Uint8Array(width * height);
  const boxes = Array.from({ length: count }, () => ({ x0: Infinity, y0: Infinity, x1: -1, y1: -1 }));
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const cell = cells[row + x];
      const owner = cell & SEA_CELL;
      if (owner === SEA_CELL) {
        owners[row + x] = -1;
        continue;
      }
      if (owner >= count) throw new Error(`cell ${row + x} names seed ${owner} of ${count}`);
      owners[row + x] = owner;
      if (cell & BORDER_BIT) borders[row + x] = 1;
      const b = boxes[owner];
      if (x < b.x0) b.x0 = x;
      if (x > b.x1) b.x1 = x;
      if (y < b.y0) b.y0 = y;
      if (y > b.y1) b.y1 = y;
    }
  }
  return { header, width, height, owners, borders, bounds: boxes.map(b => (b.x1 < 0 ? null : b)) };
}

/**
 * A fetched grid's bytes, gunzipped through the platform's own
 * `DecompressionStream` (no dependency). A server that already took the gzip
 * off in transit hands over the raw grid, so the magic decides, not the name.
 */
export async function inflateGrid(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/* -------------------------------------------- */
/*  SHA-256                                      */
/* -------------------------------------------- */

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

/**
 * SHA-256 of some bytes, as lowercase hex. Pure JavaScript, because
 * `crypto.subtle` exists only in a secure context and a table on a LAN
 * reaches Foundry over plain http.
 */
export function sha256Hex(bytes) {
  const length = bytes.length;
  const padded = new Uint8Array((((length + 9) + 63) >> 6) << 6);
  padded.set(bytes);
  padded[length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(length / 0x20000000), false);
  view.setUint32(padded.length - 4, (length << 3) >>> 0, false);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ]);
  const W = new Uint32Array(64);
  const rotr = (v, n) => (v >>> n) | (v << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(off + (i * 4), false);
    for (let i = 16; i < 64; i++) {
      const a = W[i - 15];
      const b = W[i - 2];
      const s0 = rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3);
      const s1 = rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  return [...H].map(v => v.toString(16).padStart(8, "0")).join("");
}
