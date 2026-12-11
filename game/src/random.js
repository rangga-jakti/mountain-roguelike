// random.js: a small seeded RNG (mulberry32) so every seed builds the same mountain.
// Nothing here touches the DOM; world.js and the playtests import this file directly.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A tiny wrapper around mulberry32 with the helpers the world builder needs. */
export class RNG {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.nextFloat = mulberry32(this.seed);
  }
  /** A float in [0, 1). */
  float() {
    return this.nextFloat();
  }
  /** An integer in [min, max] inclusive. */
  int(min, max) {
    return min + Math.floor(this.nextFloat() * (max - min + 1));
  }
  /** One element of `items`, uniformly. */
  pick(items) {
    return items[Math.floor(this.nextFloat() * items.length)];
  }
  /** True with probability `p`. */
  chance(p) {
    return this.nextFloat() < p;
  }
  /** A shuffled copy of `items` (Fisher-Yates, driven by this RNG). */
  shuffle(items) {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.nextFloat() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }
}
