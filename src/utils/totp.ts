import QRCode from 'qrcode';

// Base32 RFC 4648 Alphabet
const BASE32_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32ToBytes(base32: string): Uint8Array {
  const clean = base32.toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  let index = 0;
  const output = new Uint8Array(Math.floor((clean.length * 5) / 8));

  for (let i = 0; i < clean.length; i++) {
    const val = BASE32_CHARS.indexOf(clean[i]);
    if (val === -1) continue;
    value = (value << 5) | val;
    bits += 5;
    if (bits >= 8) {
      output[index++] = (value >>> (bits - 8)) & 255;
      bits -= 8;
    }
  }
  return output;
}

export function bytesToBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_CHARS[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_CHARS[(value << (5 - bits)) & 31];
  }
  return output;
}

/**
 * Generates a fresh random Base32 secret (16 to 32 chars)
 */
export function generateRandomBase32Secret(length = 20): string {
  const bytes = new Uint8Array(length);
  window.crypto.getRandomValues(bytes);
  return bytesToBase32(bytes).slice(0, 32);
}

/**
 * Format secret into 4-character chunks for human readability
 */
export function formatSecretForDisplay(secret: string): string {
  const clean = secret.toUpperCase().replace(/[\s-]/g, '');
  return clean.match(/.{1,4}/g)?.join(' ') || clean;
}

/**
 * Generates standard RFC 6238 TOTP 6-digit code for a given timestamp
 */
export async function generateTOTPCode(
  secret: string,
  timeStepSeconds = 30,
  epochSeconds?: number
): Promise<string> {
  const keyBytes = base32ToBytes(secret);
  const epoch = epochSeconds !== undefined ? epochSeconds : Math.floor(Date.now() / 1000);
  const counter = Math.floor(epoch / timeStepSeconds);

  // 8-byte big endian buffer for counter
  const counterBuffer = new ArrayBuffer(8);
  const counterView = new DataView(counterBuffer);
  counterView.setBigUint64(0, BigInt(counter), false);

  // Import key for HMAC-SHA1
  const cryptoKey = await window.crypto.subtle.importKey(
    'raw',
    keyBytes as ArrayBufferView<ArrayBuffer>,
    { name: 'HMAC', hash: { name: 'SHA-1' } },
    false,
    ['sign']
  );

  // Compute HMAC signature
  const signature = await window.crypto.subtle.sign('HMAC', cryptoKey, counterBuffer);
  const hmac = new Uint8Array(signature);

  // Dynamic truncation (RFC 4226)
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = (binary % 1000000).toString().padStart(6, '0');
  return otp;
}

/**
 * Verifies a 6-digit user input against the TOTP secret with clock drift tolerance,
 * or against the emergency backup code.
 */
export async function verifyTOTPCode(
  inputCode: string,
  secret: string,
  backupCode?: string,
  windowTolerance = 1
): Promise<{ valid: boolean; reason?: 'totp' | 'backup' }> {
  const cleanInput = inputCode.replace(/[\s-]/g, '').trim();

  // Check emergency backup code first (if provided)
  if (backupCode) {
    const cleanBackup = backupCode.replace(/[\s-]/g, '').trim();
    if (cleanInput.toUpperCase() === cleanBackup.toUpperCase()) {
      return { valid: true, reason: 'backup' };
    }
  }

  // Must be 6 digits for TOTP
  if (cleanInput.length !== 6 || !/^\d{6}$/.test(cleanInput)) {
    return { valid: false };
  }

  const currentEpoch = Math.floor(Date.now() / 1000);
  for (let i = -windowTolerance; i <= windowTolerance; i++) {
    const testEpoch = currentEpoch + i * 30;
    const expected = await generateTOTPCode(secret, 30, testEpoch);
    if (expected === cleanInput) {
      return { valid: true, reason: 'totp' };
    }
  }

  return { valid: false };
}

/**
 * Standard otpauth URI for Google Authenticator / Microsoft Authenticator / 2FAS
 */
export function getOtpAuthUrl(
  account: string,
  issuer: string = 'School & University Portal',
  secret: string
): string {
  const cleanSecret = secret.toUpperCase().replace(/[\s-]/g, '');
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(
    account
  )}?secret=${cleanSecret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

/**
 * Generates an offline QR Code image data URL using the qrcode library
 */
export async function generateQrDataUrl(otpAuthUrl: string): Promise<string> {
  try {
    return await QRCode.toDataURL(otpAuthUrl, {
      width: 220,
      margin: 1.5,
      color: {
        dark: '#064E3B', // Dark emerald tone matching Islamic UI
        light: '#FFFFFF',
      },
    });
  } catch (err) {
    console.error('Failed to generate QR code data URL', err);
    return '';
  }
}
