/**
 * Cryptographic helpers for Supabase Edge Functions.
 * 
 * Uses the standard Web Cryptography API (crypto.subtle) so it is compatible
 * with both Deno runtime and Node.js (v18+) without third-party dependencies.
 */

/**
 * Constant-time string comparison to defend against timing attacks.
 */
export function constantTimeEquals(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

/**
 * Compute HMAC-SHA256 of text using the standard Web Crypto API.
 * Returns lowercase hex-encoded digest.
 */
export async function computeHmacSha256(data: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const keyData = enc.encode(secret);
  const msgData = enc.encode(data);

  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signatureBuffer = await globalThis.crypto.subtle.sign('HMAC', cryptoKey, msgData);
  const hashArray = Array.from(new Uint8Array(signatureBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Validates a Meta X-Hub-Signature-256 header against the raw request body.
 * 
 * Meta signature format: "sha256=<hex_digest>"
 */
export async function verifyMetaHubSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  appSecret: string | null | undefined
): Promise<{ valid: boolean; reason?: string }> {
  if (!appSecret || !appSecret.trim()) {
    return { valid: false, reason: 'APP_SECRET_UNCONFIGURED' };
  }

  if (!signatureHeader || !signatureHeader.trim()) {
    return { valid: false, reason: 'MISSING_SIGNATURE_HEADER' };
  }

  const prefix = 'sha256=';
  if (!signatureHeader.startsWith(prefix)) {
    return { valid: false, reason: 'INVALID_SIGNATURE_PREFIX' };
  }

  const providedDigest = signatureHeader.slice(prefix.length).trim().toLowerCase();
  if (providedDigest.length !== 64) {
    return { valid: false, reason: 'INVALID_SIGNATURE_LENGTH' };
  }

  const expectedDigest = await computeHmacSha256(rawBody, appSecret);
  const isMatch = constantTimeEquals(expectedDigest, providedDigest);

  if (!isMatch) {
    return { valid: false, reason: 'SIGNATURE_MISMATCH' };
  }

  return { valid: true };
}
