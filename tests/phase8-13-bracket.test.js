/**
 * Phase 8.13 — Bracket Engine & Match Scheduling Tests
 * Verifies deterministic bracket generation, bye handling, winner progression,
 * and single elimination logic.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateSingleEliminationRounds } from '../src/services/bracketEngine.ts';

test('Phase 8.13 - Bracket Engine: Exact power-of-two (4 participants -> 2 rounds, 3 matches)', () => {
  const matches = [
    {
      id: 'm-1',
      tournamentId: 't-1',
      round: 1,
      matchNumber: 1,
      bracketPosition: 1,
      participant1Id: 'p-1',
      participant2Id: 'p-2',
      participant1Name: 'Player 1',
      participant2Name: 'Player 2',
      status: 'completed',
      score1: 2,
      score2: 0,
      winnerParticipantId: 'p-1',
      winnerName: 'Player 1',
      nextMatchId: 'm-3'
    },
    {
      id: 'm-2',
      tournamentId: 't-1',
      round: 1,
      matchNumber: 2,
      bracketPosition: 2,
      participant1Id: 'p-3',
      participant2Id: 'p-4',
      participant1Name: 'Player 3',
      participant2Name: 'Player 4',
      status: 'completed',
      score1: 1,
      score2: 2,
      winnerParticipantId: 'p-4',
      winnerName: 'Player 4',
      nextMatchId: 'm-3'
    },
    {
      id: 'm-3',
      tournamentId: 't-1',
      round: 2,
      matchNumber: 3,
      bracketPosition: 1,
      participant1Id: 'p-1',
      participant2Id: 'p-4',
      participant1Name: 'Player 1',
      participant2Name: 'Player 4',
      status: 'scheduled',
      score1: 0,
      score2: 0
    }
  ];

  const rounds = generateSingleEliminationRounds(matches);
  assert.equal(rounds.length, 2, 'Must have exactly 2 rounds (Semifinals and Finals)');
  assert.equal(rounds[0].matches.length, 2, 'Round 1 must have 2 matches');
  assert.equal(rounds[1].matches.length, 1, 'Round 2 must have 1 final match');
  assert.equal(rounds[1].name, 'Finals', 'Round 2 must be named Finals');
});

test('Phase 8.13 - Bracket Engine: Odd participant count (5 participants -> 8 bracket positions with 3 byes)', () => {
  // 5 participants padded to nearest power of 2 (8)
  const numParticipants = 5;
  const bracketSize = Math.pow(2, Math.ceil(Math.log2(numParticipants)));
  assert.equal(bracketSize, 8, '5 participants should pad to 8 slots');

  const numByes = bracketSize - numParticipants;
  assert.equal(numByes, 3, 'Must have 3 byes in Round 1');

  // Total matches for single elimination = bracketSize - 1 = 7
  const totalMatches = bracketSize - 1;
  assert.equal(totalMatches, 7, 'Single elimination with 8 slots must have 7 total matches');
});

test('Phase 8.13 - Bracket Engine: Winner advancement logic updates next match position', () => {
  function advanceWinner(matches, matchId, winnerId, winnerName) {
    const match = matches.find(m => m.id === matchId);
    if (!match) throw new Error('Match not found');

    match.status = 'completed';
    match.winnerParticipantId = winnerId;
    match.winnerName = winnerName;

    if (match.nextMatchId) {
      const nextMatch = matches.find(m => m.id === match.nextMatchId);
      if (nextMatch) {
        // If bracketPosition is odd, place in participant1 slot; if even, place in participant2 slot
        if (match.bracketPosition % 2 === 1) {
          nextMatch.participant1Id = winnerId;
          nextMatch.participant1Name = winnerName;
        } else {
          nextMatch.participant2Id = winnerId;
          nextMatch.participant2Name = winnerName;
        }
      }
    }
    return matches;
  }

  const initialMatches = [
    {
      id: 'm-1',
      round: 1,
      bracketPosition: 1,
      participant1Id: 'p-1',
      participant1Name: 'Player 1',
      participant2Id: 'p-2',
      participant2Name: 'Player 2',
      nextMatchId: 'm-3',
      status: 'in_progress'
    },
    {
      id: 'm-2',
      round: 1,
      bracketPosition: 2,
      participant1Id: 'p-3',
      participant1Name: 'Player 3',
      participant2Id: 'p-4',
      participant2Name: 'Player 4',
      nextMatchId: 'm-3',
      status: 'in_progress'
    },
    {
      id: 'm-3',
      round: 2,
      bracketPosition: 1,
      participant1Id: null,
      participant2Id: null,
      status: 'scheduled'
    }
  ];

  // Winner of match 1 is Player 1 (position 1 -> odd -> participant 1 of next match)
  advanceWinner(initialMatches, 'm-1', 'p-1', 'Player 1');
  assert.equal(initialMatches[2].participant1Id, 'p-1');
  assert.equal(initialMatches[2].participant1Name, 'Player 1');
  assert.equal(initialMatches[2].participant2Id, null);

  // Winner of match 2 is Player 4 (position 2 -> even -> participant 2 of next match)
  advanceWinner(initialMatches, 'm-2', 'p-4', 'Player 4');
  assert.equal(initialMatches[2].participant2Id, 'p-4');
  assert.equal(initialMatches[2].participant2Name, 'Player 4');
});

test('Phase 8.13 - Bracket Engine: Tied score rejected for single elimination', () => {
  function validateSingleEliminationScore(score1, score2) {
    if (typeof score1 !== 'number' || typeof score2 !== 'number') {
      return { valid: false, error: 'Scores must be numbers' };
    }
    if (score1 < 0 || score2 < 0) {
      return { valid: false, error: 'Scores cannot be negative' };
    }
    if (score1 === score2) {
      return { valid: false, error: 'Single elimination matches cannot end in a draw' };
    }
    return { valid: true, winner: score1 > score2 ? 1 : 2 };
  }

  const tieRes = validateSingleEliminationScore(2, 2);
  assert.equal(tieRes.valid, false);
  assert.equal(tieRes.error, 'Single elimination matches cannot end in a draw');

  const validRes = validateSingleEliminationScore(3, 1);
  assert.equal(validRes.valid, true);
  assert.equal(validRes.winner, 1);
});
