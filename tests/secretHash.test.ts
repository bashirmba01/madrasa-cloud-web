import { describe, it, expect } from 'vitest';
import { sha256Hex, hashSecret, verifySecret, needsRehash, isHashedSecret } from '../src/utils/secretHash';

describe('sha256Hex', () => {
  it('matches known vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('hashSecret / verifySecret', () => {
  it('hashes and verifies, rejects wrong candidate', () => {
    const h = hashSecret('correct horse');
    expect(isHashedSecret(h)).toBe(true);
    expect(h).not.toContain('correct horse');
    expect(verifySecret(h, 'correct horse')).toBe(true);
    expect(verifySecret(h, 'wrong')).toBe(false);
    expect(verifySecret(h, '')).toBe(false);
  });

  it('uses a random salt (same input hashes differently)', () => {
    expect(hashSecret('same')).not.toBe(hashSecret('same'));
  });

  it('legacy plaintext verifies once and flags rehash', () => {
    expect(verifySecret('legacy-plain', 'legacy-plain')).toBe(true);
    expect(verifySecret('legacy-plain', 'nope')).toBe(false);
    expect(needsRehash('legacy-plain')).toBe(true);
    expect(needsRehash(hashSecret('x'))).toBe(false);
    expect(needsRehash('')).toBe(false);
  });

  it('empty stored secret never matches', () => {
    expect(verifySecret('', 'anything')).toBe(false);
    expect(verifySecret(undefined, 'anything')).toBe(false);
    expect(hashSecret('')).toBe('');
  });
});
