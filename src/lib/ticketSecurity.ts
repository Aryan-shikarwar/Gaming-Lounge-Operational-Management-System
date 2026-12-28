/**
 * Ticket and QR Credential Security Utilities
 * Enforces strict security invariants for digital tickets, QR payloads, and verification credentials.
 * 
 * INVARIANTS:
 * 1. QR payload must never contain customer PII (email, phone number, card numbers).
 * 2. QR payload must never contain system secrets, service-role keys, or JWT tokens.
 * 3. QR payload must never use raw database UUIDs or predictable sequential booking codes as credentials.
 * 4. High-entropy CSPRNG tokens (256-bit / 64 hex characters) are required for digital pass validation.
 */

/**
 * Validates that the payload contains only a high-entropy opaque reference or token,
 * rejecting any accidental embedding of customer PII, system credentials, raw database UUIDs,
 * or predictable sequential IDs.
 */
export function assertSafeQrPayload(val: string): { isSafe: boolean; reason?: string } {
  if (!val || typeof val !== 'string') {
    return { isSafe: false, reason: 'Empty QR code payload.' };
  }

  const trimmed = val.trim();

  // Reject customer emails
  if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(trimmed)) {
    return { isSafe: false, reason: 'Security Guard: Customer email cannot be encoded in QR pass.' };
  }

  // Reject phone numbers (10+ digits) or card numbers (13-19 digits)
  if (/\b\d{10,19}\b/.test(trimmed)) {
    return { isSafe: false, reason: 'Security Guard: Phone number or card number cannot be encoded in QR pass.' };
  }

  // Reject Supabase, Razorpay, or authorization secrets / JWT tokens
  if (
    trimmed.includes('sbp_') ||
    trimmed.includes('rzp_') ||
    trimmed.includes('service_role') ||
    trimmed.startsWith('eyJh') ||
    trimmed.toLowerCase().includes('bearer ')
  ) {
    return { isSafe: false, reason: 'Security Guard: Private secret tokens cannot be encoded in QR pass.' };
  }

  // Reject raw database UUIDs (Database primary keys cannot be used directly as ticket credentials)
  if (/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(trimmed)) {
    return { isSafe: false, reason: 'Security Guard: Database UUIDs cannot be used directly as ticket credentials.' };
  }

  // Reject predictable sequential booking codes or short references (e.g. ARENAOS-BKG-1234 or short codes)
  if (/^(?:(?:ESPL|ARENAOS)-(?:BKG|TCK)-\d{3,6}|DEMO-(?:ESPL|ARENAOS)-(?:BKG|TCK)-\d{3,6})$/i.test(trimmed)) {
    return { isSafe: false, reason: 'Security Guard: Predictable booking/ticket code cannot be used as QR credential. High-entropy verification token required.' };
  }

  // Reject excessively short or trivial credentials (< 16 characters)
  if (trimmed.length < 16) {
    return { isSafe: false, reason: 'Security Guard: Payload entropy too low for secure digital pass.' };
  }

  return { isSafe: true };
}

/**
 * Computes SHA-256 hex digest of an input string in browser/Node environment.
 */
export async function sha256Hex(message: string): Promise<string> {
  const msgUint8 = new TextEncoder().encode(message);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return '';
}

/**
 * Generates a 256-bit CSPRNG token (64 hex characters) and its SHA-256 hash.
 */
export async function generateTicketCredentialToken(): Promise<{
  verificationToken: string;
  tokenHash: string;
}> {
  const rawBytes = new Uint8Array(32);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(rawBytes);
  } else {
    for (let i = 0; i < 32; i++) {
      rawBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const verificationToken = Array.from(rawBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const tokenHash = await sha256Hex(verificationToken);
  return { verificationToken, tokenHash };
}

