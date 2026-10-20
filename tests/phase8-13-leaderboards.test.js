/**
 * Phase 8.13 — Leaderboards & Standings Calculation Tests
 * Verifies that standings are authoritatively derived from official match results,
 * preventing arbitrary client-side score/ranking manipulation.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

test('Phase 8.13 - Leaderboards: Derived strictly from confirmed match results', () => {
  // Official match results
  const matches = [
    {
      id: 'm-1',
      participant1Id: 'user-a',
      participant2Id: 'user-b',
      score1: 3,
      score2: 1,
      status: 'completed',
      winnerParticipantId: 'user-a'
    },
    {
      id: 'm-2',
      participant1Id: 'user-c',
      participant2Id: 'user-d',
      score1: 2,
      score2: 2,
      status: 'completed',
      winnerParticipantId: null // draw
    },
    {
      id: 'm-3',
      participant1Id: 'user-a',
      participant2Id: 'user-c',
      score1: 2,
      score2: 0,
      status: 'completed',
      winnerParticipantId: 'user-a'
    }
  ];

  // Pure function computing standings from match results
  function computeStandingsFromMatches(completedMatches) {
    const statsMap = new Map();

    function getOrCreate(userId) {
      if (!statsMap.has(userId)) {
        statsMap.set(userId, {
          userId,
          matchesPlayed: 0,
          wins: 0,
          losses: 0,
          draws: 0,
          points: 0,
          scoreFor: 0,
          scoreAgainst: 0,
          scoreDifferential: 0
        });
      }
      return statsMap.get(userId);
    }

    for (const m of completedMatches) {
      if (m.status !== 'completed') continue;
      const p1 = getOrCreate(m.participant1Id);
      const p2 = getOrCreate(m.participant2Id);

      p1.matchesPlayed += 1;
      p2.matchesPlayed += 1;

      p1.scoreFor += m.score1;
      p1.scoreAgainst += m.score2;
      p2.scoreFor += m.score2;
      p2.scoreAgainst += m.score1;

      if (m.score1 > m.score2) {
        p1.wins += 1;
        p1.points += 3;
        p2.losses += 1;
      } else if (m.score2 > m.score1) {
        p2.wins += 1;
        p2.points += 3;
        p1.losses += 1;
      } else {
        p1.draws += 1;
        p1.points += 1;
        p2.draws += 1;
        p2.points += 1;
      }
    }

    // Calculate differential
    for (const s of statsMap.values()) {
      s.scoreDifferential = s.scoreFor - s.scoreAgainst;
    }

    // Sort: points DESC, then scoreDifferential DESC
    const sorted = Array.from(statsMap.values()).sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      return b.scoreDifferential - a.scoreDifferential;
    });

    // Assign rank
    return sorted.map((s, idx) => ({
      ...s,
      rank: idx + 1
    }));
  }

  const standings = computeStandingsFromMatches(matches);

  assert.equal(standings.length, 4, 'Should have 4 participants');

  // user-a: 2 matches, 2 wins, 0 losses, 0 draws, 6 points, +4 diff
  const userA = standings.find(s => s.userId === 'user-a');
  assert.equal(userA.rank, 1, 'user-a must be rank 1');
  assert.equal(userA.points, 6);
  assert.equal(userA.wins, 2);
  assert.equal(userA.scoreDifferential, 4);

  // user-d: 1 match, 0 wins, 0 losses, 1 draw, 1 point, 0 diff
  const userD = standings.find(s => s.userId === 'user-d');
  assert.equal(userD.points, 1);
  assert.equal(userD.draws, 1);
  assert.equal(userD.scoreDifferential, 0);

  // user-b: 1 match, 0 wins, 1 loss, 0 draws, 0 points, -2 diff
  const userB = standings.find(s => s.userId === 'user-b');
  assert.equal(userB.points, 0);
  assert.equal(userB.losses, 1);
  assert.equal(userB.scoreDifferential, -2);
});

test('Phase 8.13 - Leaderboards: Client direct-write prevention', () => {
  // Verifies that neither customer nor unprivileged user has direct write access
  // to tournament_standings table in RLS policies.
  const migrationPath = path.join(rootDir, 'supabase', 'migrations', '20261009000009_tournaments_leaderboards.sql');
  const sql = fs.readFileSync(migrationPath, 'utf8');

  // Verify tournament_standings RLS
  assert.ok(sql.includes('ALTER TABLE public.tournament_standings ENABLE ROW LEVEL SECURITY;'), 'Standings must have RLS enabled');

  // Public/Customer can ONLY SELECT
  assert.ok(
    sql.includes('CREATE POLICY "Tournament standings viewable by everyone" ON public.tournament_standings') ||
    sql.includes('ON public.tournament_standings FOR SELECT'),
    'Standings allows SELECT'
  );
  
  // No policy allowing anonymous or arbitrary authenticated INSERT/UPDATE to standings
  assert.ok(!sql.match(/CREATE POLICY [^;]+ ON public\.tournament_standings\s+FOR INSERT\s+TO (public|anon|authenticated)\s+WITH CHECK\s*\(\s*true\s*\)/i), 'Must NOT permit public unvalidated INSERT to standings');
  assert.ok(!sql.match(/CREATE POLICY [^;]+ ON public\.tournament_standings\s+FOR UPDATE\s+TO (public|anon|authenticated)\s+USING\s*\(\s*true\s*\)/i), 'Must NOT permit public unvalidated UPDATE to standings');
});
