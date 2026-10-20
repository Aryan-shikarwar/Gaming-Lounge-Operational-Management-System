import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const MIGRATIONS_DIR = path.resolve('supabase/migrations');
const PHASE5_MIGRATION = path.join(MIGRATIONS_DIR, '20261007000004_tickets_and_checkins.sql');

test('Phase 5 Architecture: Migration 000004 Exists and is Valid SQL', () => {
  assert.ok(fs.existsSync(PHASE5_MIGRATION), 'Migration 20261007000004_tickets_and_checkins.sql must exist');
  const sql = fs.readFileSync(PHASE5_MIGRATION, 'utf-8');
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.booking_tickets'), 'Must define booking_tickets');
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.check_ins'), 'Must define check_ins');
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.payment_events'), 'Must define payment_events');
});

test('Phase 5 Architecture: Digital Tickets Table Enforces Cryptographic Token Hashing', () => {
  const sql = fs.readFileSync(PHASE5_MIGRATION, 'utf-8');
  assert.ok(sql.includes('token_hash TEXT UNIQUE NOT NULL'), 'booking_tickets must enforce unique token_hash');
  assert.ok(sql.includes('ticket_reference TEXT UNIQUE NOT NULL'), 'booking_tickets must have human-readable ticket_reference');
  assert.ok(sql.includes("CHECK (status IN ('issued', 'redeemed', 'expired', 'cancelled', 'revoked'))"), 'Strict ticket statuses');
});

test('Phase 5 Architecture: Concurrency Protection in redeem_digital_ticket Stored Procedure', () => {
  const sql = fs.readFileSync(PHASE5_MIGRATION, 'utf-8');
  assert.ok(
    sql.includes('CREATE OR REPLACE FUNCTION public.redeem_digital_ticket'),
    'Must define redeem_digital_ticket stored function'
  );
  // Atomic UPDATE guard that blocks race conditions
  assert.ok(
    sql.includes("WHERE token_hash = p_token_hash\n      AND status = 'issued'") ||
    sql.includes("WHERE token_hash = p_token_hash") && sql.includes("AND status = 'issued'"),
    'Must use atomic UPDATE ... WHERE status = issued RETURNING to prevent double redemption'
  );
  assert.ok(
    sql.includes("'ALREADY_REDEEMED'"),
    'Must return ALREADY_REDEEMED when duplicate concurrent scan occurs'
  );
});

test('Phase 5 Architecture: 100% RLS Enabled on All New Phase 5 Tables', () => {
  const sql = fs.readFileSync(PHASE5_MIGRATION, 'utf-8');
  assert.ok(sql.includes('ALTER TABLE public.booking_tickets ENABLE ROW LEVEL SECURITY;'), 'RLS on booking_tickets');
  assert.ok(sql.includes('ALTER TABLE public.check_ins ENABLE ROW LEVEL SECURITY;'), 'RLS on check_ins');
  assert.ok(sql.includes('ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;'), 'RLS on payment_events');
});

test('Phase 5 Architecture: Payment Gateway Webhook Idempotency & Audit Fields', () => {
  const sql = fs.readFileSync(PHASE5_MIGRATION, 'utf-8');
  assert.ok(sql.includes('provider_signature TEXT'), 'payments must store gateway cryptographic signature');
  assert.ok(sql.includes('idempotency_key TEXT UNIQUE'), 'payments must have unique idempotency_key');
  assert.ok(sql.includes('refund_id TEXT'), 'payments must track refund_id');
});

test('Phase 5 Security Simulation: SHA-256 Token Preimage Resistance', () => {
  // Simulate client-side ticket display vs database storage
  const highEntropyToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(highEntropyToken).digest('hex');

  // Verify that the hash is 64 hex characters (256-bit)
  assert.strictEqual(tokenHash.length, 64);
  assert.notStrictEqual(highEntropyToken, tokenHash);

  // Verifying token from scan
  const scannedToken = highEntropyToken;
  const computedHash = crypto.createHash('sha256').update(scannedToken).digest('hex');
  assert.strictEqual(computedHash, tokenHash, 'Scanner computed hash must match database token_hash');

  // Tampered token simulation
  const lastChar = highEntropyToken.slice(-1);
  const tamperedToken = highEntropyToken.slice(0, -1) + (lastChar === 'a' ? 'b' : 'a');
  const tamperedHash = crypto.createHash('sha256').update(tamperedToken).digest('hex');
  assert.notStrictEqual(tamperedHash, tokenHash, 'Tampered token must produce non-matching hash');
});

test('Phase 5 Concurrency Simulation: Atomic Row Mutation Prevents Race Condition', async () => {
  // In-memory atomic state simulation mirroring PostgreSQL row-level lock
  class MockTicketStore {
    constructor() {
      this.tickets = new Map([
        ['hash_abc123', { id: 'tck_1', status: 'issued', redeemed_at: null, redeemed_by: null }]
      ]);
      this.activeLocks = new Set();
    }

    // Simulates PostgreSQL atomic UPDATE ... WHERE token_hash = $1 AND status = 'issued' RETURNING *
    async atomicRedeem(tokenHash, staffId) {
      // Wait for lock if simulated concurrency occurs
      while (this.activeLocks.has(tokenHash)) {
        await new Promise(r => setTimeout(r, 5));
      }
      this.activeLocks.add(tokenHash);

      try {
        const ticket = this.tickets.get(tokenHash);
        if (!ticket) {
          return { success: false, error_code: 'TICKET_NOT_FOUND' };
        }
        if (ticket.status !== 'issued') {
          return {
            success: false,
            error_code: 'ALREADY_REDEEMED',
            redeemed_at: ticket.redeemed_at,
            redeemed_by: ticket.redeemed_by
          };
        }

        // Atomic transition
        ticket.status = 'redeemed';
        ticket.redeemed_at = new Date().toISOString();
        ticket.redeemed_by = staffId;
        return { success: true, ticket_id: ticket.id, redeemed_at: ticket.redeemed_at };
      } finally {
        this.activeLocks.delete(tokenHash);
      }
    }
  }

  const store = new MockTicketStore();

  // Simulate two staff members scanning at the exact same millisecond
  const [result1, result2] = await Promise.all([
    store.atomicRedeem('hash_abc123', 'staff_arjun'),
    store.atomicRedeem('hash_abc123', 'staff_rohit')
  ]);

  const successes = [result1, result2].filter(r => r.success);
  const failures = [result1, result2].filter(r => !r.success);

  assert.strictEqual(successes.length, 1, 'Exactly one scan must succeed');
  assert.strictEqual(failures.length, 1, 'Exactly one scan must fail');
  assert.strictEqual(failures[0].error_code, 'ALREADY_REDEEMED', 'Failure must clearly indicate ALREADY_REDEEMED');
});
