/**
 * ESPL Single Elimination Bracket Engine
 * Phase 8.13: Deterministic tournament bracket calculation and round generation.
 *
 * Handles:
 * - Deterministic seed placements
 * - Powers of two round trees
 * - Byes distribution for odd participant counts
 * - Round labelling (Finals, Semifinals, Quarterfinals, Round of 16, etc.)
 */

export interface BracketParticipant {
  id: string;
  name: string;
  seed: number;
}

export interface BracketNode {
  id: string;
  round: number;
  matchNumber: number;
  participant1: BracketParticipant | null;
  participant2: BracketParticipant | null;
  score1: number;
  score2: number;
  winnerId: string | null;
  status: 'scheduled' | 'in_progress' | 'completed' | 'bye';
  nextMatchId?: string | null;
}

export interface BracketRound {
  roundNumber: number;
  name: string;
  matches: BracketNode[];
}

/**
 * Returns canonical round label based on round index and total rounds.
 */
export function getRoundLabel(roundNumber: number, totalRounds: number): string {
  const diff = totalRounds - roundNumber;
  switch (diff) {
    case 0:
      return 'Finals';
    case 1:
      return 'Semifinals';
    case 2:
      return 'Quarterfinals';
    case 3:
      return 'Round of 16';
    case 4:
      return 'Round of 32';
    default:
      return `Round ${roundNumber}`;
  }
}

/**
 * Calculate the nearest power of 2 greater than or equal to participant count.
 */
export function getNextPowerOfTwo(n: number): number {
  if (n <= 2) return 2;
  let power = 2;
  while (power < n) {
    power *= 2;
  }
  return power;
}

/**
 * Deterministically generates a single elimination round 1 bracket pairings.
 * Automatically distributes byes if count is not a power of two.
 */
export function generateSingleEliminationRounds(
  participants: { id: string; name: string }[]
): BracketRound[] {
  if (!participants || participants.length < 2) {
    return [];
  }

  const count = participants.length;
  const bracketSize = getNextPowerOfTwo(count);
  const totalRounds = Math.log2(bracketSize);

  // Seed participants in order
  const seeded: (BracketParticipant | null)[] = participants.map((p, idx) => ({
    id: p.id,
    name: p.name,
    seed: idx + 1
  }));

  // Pad with byes if count < bracketSize
  while (seeded.length < bracketSize) {
    seeded.push(null); // Null represents a BYE
  }

  const rounds: BracketRound[] = [];

  // Generate Round 1 matches
  const round1Matches: BracketNode[] = [];
  const numRound1Matches = bracketSize / 2;

  for (let i = 0; i < numRound1Matches; i++) {
    const p1 = seeded[i * 2];
    const p2 = seeded[i * 2 + 1];

    const isBye = !p1 || !p2;
    const winnerId = isBye ? (p1 ? p1.id : p2 ? p2.id : null) : null;

    round1Matches.push({
      id: `r1-m${i + 1}`,
      round: 1,
      matchNumber: i + 1,
      participant1: p1,
      participant2: p2,
      score1: 0,
      score2: 0,
      winnerId,
      status: isBye ? 'bye' : 'scheduled'
    });
  }

  rounds.push({
    roundNumber: 1,
    name: getRoundLabel(1, totalRounds),
    matches: round1Matches
  });

  // Generate skeleton for subsequent rounds
  let prevRoundMatches = round1Matches;
  for (let r = 2; r <= totalRounds; r++) {
    const roundMatches: BracketNode[] = [];
    const numMatches = prevRoundMatches.length / 2;

    for (let m = 0; m < numMatches; m++) {
      roundMatches.push({
        id: `r${r}-m${m + 1}`,
        round: r,
        matchNumber: m + 1,
        participant1: null,
        participant2: null,
        score1: 0,
        score2: 0,
        winnerId: null,
        status: 'scheduled'
      });
    }

    rounds.push({
      roundNumber: r,
      name: getRoundLabel(r, totalRounds),
      matches: roundMatches
    });

    prevRoundMatches = roundMatches;
  }

  return rounds;
}
