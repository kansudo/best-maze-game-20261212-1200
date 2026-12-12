// Seeded randomness: every floor of The Cartographer's Descent is rebuilt
// from a short seed string, so a run can be shared as text ("ember-4213")
// and replayed exactly. No Math.random anywhere in level generation.

/** Hash a seed string to a 32-bit integer (FNV-1a plus a final avalanche). */
export function hashSeed(text) {
  let h = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x21f0aaad);
  h ^= h >>> 15;
  return h >>> 0;
}

/** A mulberry32 generator: tiny, fast, and stable across browsers. */
export function makeRng(seedText) {
  let state = hashSeed(seedText) || 1;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    /** Integer in [0, n). */
    int: (n) => Math.floor(next() * n),
    /** Integer in [lo, hi], both ends included. */
    range: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    /** Float in [lo, hi). */
    float: (lo, hi) => lo + next() * (hi - lo),
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    },
  };
}

/** Deterministic 0..1 value for one cell, for floor decoration that must not
 *  depend on draw order. */
export function cellHash(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const SEED_WORDS = [
  'ember', 'velvet', 'harbor', 'willow', 'cobalt', 'saffron', 'meridian',
  'tundra', 'lantern', 'quartz', 'juniper', 'cinder', 'marble', 'zephyr',
  'topaz', 'hollow', 'sable', 'coral', 'fern', 'onyx',
];

/** A friendly shareable seed like "quartz-7319". */
export function friendlySeed(rng) {
  return `${rng.pick(SEED_WORDS)}-${rng.range(1000, 9999)}`;
}
