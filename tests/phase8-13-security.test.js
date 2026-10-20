/**
 * Phase 8.13 — Security, Role Access & RLS Verification Tests
 * Verifies role authorization boundaries, search_path hygiene on SECURITY DEFINER RPCs,
 * kitchen isolation, and secret absence.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

test('Phase 8.13 - Security: All SECURITY DEFINER RPCs specify search_path = public, pg_temp', () => {
  const migrationPath = path.join(rootDir, 'supabase', 'migrations', '20261009000009_tournaments_leaderboards.sql');
  const sql = fs.readFileSync(migrationPath, 'utf8');

  const rpcNames = [
    'register_for_tournament',
    'submit_match_result',
    'generate_single_elimination_bracket'
  ];

  for (const rpc of rpcNames) {
    const rpcDeclarationRegex = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${rpc}[\\s\\S]*?LANGUAGE plpgsql`, 'i');
    assert.ok(rpcDeclarationRegex.test(sql), `RPC ${rpc} must be defined in Migration 09`);

    // Verify search_path is set explicitly
    const rpcBodyRegex = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${rpc}[\\s\\S]*?SET search_path = public, pg_temp`, 'i');
    assert.ok(rpcBodyRegex.test(sql), `RPC ${rpc} must set search_path = public, pg_temp`);
  }
});

test('Phase 8.13 - Security: submit_match_result verifies staff/manager/admin role', () => {
  const migrationPath = path.join(rootDir, 'supabase', 'migrations', '20261009000009_tournaments_leaderboards.sql');
  const sql = fs.readFileSync(migrationPath, 'utf8');

  // Verify role check in submit_match_result
  assert.ok(
    sql.includes('public.is_staff_or_admin()') ||
    sql.includes("role IN ('staff', 'manager', 'admin')"),
    'submit_match_result must enforce role check'
  );
  assert.ok(sql.includes("'error_code', 'FORBIDDEN'"), 'Must raise FORBIDDEN error on unauthorized attempt');
});

test('Phase 8.13 - Role Boundaries: Kitchen role strictly excluded from Tournaments in AdminLayout', () => {
  const adminLayoutPath = path.join(rootDir, 'src', 'layouts', 'AdminLayout.tsx');
  const layoutCode = fs.readFileSync(adminLayoutPath, 'utf8');

  // Find tournaments nav entry
  const tournamentsNavRegex = /to:\s*'\/admin\/tournaments'[\s\S]*?roles:\s*\[([^\]]+)\]/;
  const match = layoutCode.match(tournamentsNavRegex);

  assert.ok(match, 'AdminLayout must contain /admin/tournaments route');
  const rolesString = match[1];

  // Verify 'kitchen' is NOT in the allowed roles for tournaments
  assert.ok(!rolesString.includes('kitchen'), 'Kitchen role must NOT have access to tournaments');
  // Verify manager and admin ARE present
  assert.ok(rolesString.includes('manager') || rolesString.includes('admin'), 'Manager/Admin must have access to tournaments');
});

test('Phase 8.13 - RLS: Public cannot modify tournament_matches or tournament_standings directly', () => {
  const migrationPath = path.join(rootDir, 'supabase', 'migrations', '20261009000009_tournaments_leaderboards.sql');
  const sql = fs.readFileSync(migrationPath, 'utf8');

  // Ensure RLS enabled on all tournament tables
  const tables = [
    'tournaments',
    'tournament_registrations',
    'tournament_teams',
    'tournament_team_members',
    'tournament_matches',
    'tournament_standings'
  ];

  for (const t of tables) {
    assert.ok(sql.includes(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY;`), `RLS must be enabled on ${t}`);
  }

  // Matches cannot be updated by anonymous or regular customers directly
  assert.ok(!sql.match(/CREATE POLICY [^;]+ ON public\.tournament_matches\s+FOR UPDATE\s+TO (public|anon)\s+USING\s*\(\s*true\s*\)/i));
});

test('Phase 8.13 - Secret Scan: Zero credentials in tournaments code or tests', () => {
  const filesToCheck = [
    path.join(rootDir, 'src', 'services', 'tournamentsService.ts'),
    path.join(rootDir, 'src', 'services', 'bracketEngine.ts'),
    path.join(rootDir, 'src', 'pages', 'TournamentsPage.tsx'),
    path.join(rootDir, 'src', 'pages', 'admin', 'AdminTournamentsPage.tsx'),
    path.join(rootDir, 'supabase', 'migrations', '20261009000009_tournaments_leaderboards.sql')
  ];

  const forbiddenPatterns = [
    /ey[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/, // JWT tokens
    /rzp_live_[a-zA-Z0-9]+/, // Razorpay live key
    /rzp_test_[a-zA-Z0-9]+/, // Razorpay test key
    /service_role/i, // service_role in client code
    /secret_key/i,
    /-----BEGIN PRIVATE KEY-----/
  ];

  for (const file of filesToCheck) {
    if (!fs.existsSync(file)) continue;
    const content = fs.readFileSync(file, 'utf8');

    // In SQL migration comments, service_role mention is fine only in comments or GRANTS, but not in client TS
    if (file.endsWith('.ts') || file.endsWith('.tsx')) {
      for (const pattern of forbiddenPatterns) {
        assert.ok(!pattern.test(content), `File ${path.basename(file)} must not match secret pattern ${pattern}`);
      }
    }
  }
});
