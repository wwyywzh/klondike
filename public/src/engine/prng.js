/**
 * Deterministic 32-bit PRNG (Mulberry32) used for reproducible seeded deals.
 */
export function mulberry32(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function normalizeSeed(input) {
  if (typeof input === 'number' && Number.isFinite(input)) {
    const n = Math.abs(Math.floor(input)) >>> 0;
    return n === 0 ? 1 : n;
  }
  const str = String(input ?? '').trim();
  if (!str) return null;
  if (/^\d+$/.test(str)) {
    const parsed = Number.parseInt(str, 10);
    if (!Number.isFinite(parsed)) return null;
    const n = Math.abs(parsed) >>> 0;
    return n === 0 ? 1 : n;
  }
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const result = hash >>> 0;
  return result === 0 ? 1 : result;
}

export function randomSeed() {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    const val = buf[0] >>> 0;
    return val === 0 ? 1 : (val % 999999999) + 1;
  }
  return Math.max(1, Math.floor(Math.random() * 999999999));
}
