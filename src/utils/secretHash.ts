/**
 * Synchronous salted iterated SHA-256 hashing for locally stored secrets
 * (user passwords, teacher passwords, student portal PINs, financial PIN).
 *
 * Why not WebCrypto PBKDF2? `crypto.subtle` is async-only, while the local
 * auth layer (dataService.authenticate / loginStudent) is synchronous and is
 * called from many sync code paths. This module implements SHA-256 in pure
 * TypeScript (no dependencies) and iterates it with a per-secret random salt.
 * It removes plaintext secrets from IndexedDB/localStorage and from cloud
 * sync payloads. Server-side auth remains the long-term home for credentials;
 * the stored format is versioned so a future migration can upgrade it.
 *
 * Format: s256i$<iterations>$<saltHex>$<hashHex>
 * Legacy plaintext values (no prefix) still verify once and are re-hashed
 * by callers via `needsRehash`.
 */

const PREFIX = 's256i';
const ITERATIONS = 2000;

const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

/** Pure-TS SHA-256 over a UTF-8 string. Returns lowercase hex. */
export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const withOne = bytes.length + 1;
  const paddedLen = Math.ceil((withOne + 8) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 4, bitLen >>> 0);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000));

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let block = 0; block < paddedLen; block += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(block + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => x.toString(16).padStart(8, '0')).join('');
}

function randomSaltHex(): string {
  const arr = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function iteratedHash(saltHex: string, plain: string, iterations: number): string {
  let h = sha256Hex(`${saltHex}:${plain}`);
  for (let i = 1; i < iterations; i++) h = sha256Hex(`${h}:${saltHex}`);
  return h;
}

export function isHashedSecret(value: unknown): boolean {
  return typeof value === 'string' && value.startsWith(`${PREFIX}$`);
}

/** Hash a plaintext secret for storage. Empty input stays empty. */
export function hashSecret(plain: string): string {
  const p = String(plain ?? '');
  if (!p) return '';
  if (isHashedSecret(p)) return p;
  const salt = randomSaltHex();
  return `${PREFIX}$${ITERATIONS}$${salt}$${iteratedHash(salt, p, ITERATIONS)}`;
}

/**
 * Verify a candidate against a stored secret.
 * Hashed values use the iterated hash; legacy plaintext values compare
 * directly (callers should re-hash on success — see needsRehash).
 */
export function verifySecret(stored: unknown, candidate: unknown): boolean {
  const s = typeof stored === 'string' ? stored : '';
  const c = typeof candidate === 'string' ? candidate.trim() : '';
  if (!s || !c) return false;
  if (isHashedSecret(s)) {
    const parts = s.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]) || ITERATIONS;
    const expected = iteratedHash(parts[2], c, iterations);
    // constant-time-ish comparison
    let diff = expected.length ^ parts[3].length;
    for (let i = 0; i < Math.min(expected.length, parts[3].length); i++) {
      diff |= expected.charCodeAt(i) ^ parts[3].charCodeAt(i);
    }
    return diff === 0;
  }
  return s.trim() === c;
}

/** True when a stored value is legacy plaintext that should be upgraded. */
export function needsRehash(stored: unknown): boolean {
  return typeof stored === 'string' && stored.length > 0 && !isHashedSecret(stored);
}
