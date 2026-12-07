// Lantern League — deterministic seeded random numbers.
// One job: every "random" choice in the game flows from a seed, so a given
// (seed, tick) always plays out the same way. Screenshots stay reproducible.

/** Mulberry32: a tiny 32-bit PRNG with good-enough distribution. */
export function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A small helper object around one PRNG stream. */
export function makeRng(seed) {
  const next = createRng(seed);
  return {
    next,
    /** Float in [min, max). */
    range(min, max) {
      return min + (max - min) * next();
    },
    /** True with probability p. */
    chance(p) {
      return next() < p;
    },
    /** One element of arr, uniformly. */
    pick(arr) {
      return arr[Math.floor(next() * arr.length)];
    },
    /** Integer in [min, max]. */
    int(min, max) {
      return min + Math.floor(next() * (max - min + 1));
    },
  };
}
