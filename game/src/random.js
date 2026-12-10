// A small seeded random number generator (mulberry32): the same seed gives the same pass,
// the same quest and the same combat rolls, which is what makes the screenshot scenes
// repeatable and the run fair to re-climb.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** An integer in [0, n): the dice the world rolls for damage and wandering. */
export function rollInt(random, n) {
  return Math.floor(random() * n);
}
