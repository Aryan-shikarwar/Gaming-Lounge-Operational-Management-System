/**
 * Authoritative Tournaments Service
 * Phase 8.13: Tournaments, Squad Teams, Brackets, Match Results, and Leaderboards.
 *
 * CRITICAL SAFETY RULES:
 * 1. Zero fake tournaments, participants, winners, or match scores seeded.
 * 2. If no tournaments are published, returns an honest empty list.
 * 3. Client never independently sets match scores, winners, or standings (server-authoritative).
 * 4. Razorpay payment boundary preserved; paid entry fee guidance provided without fake payment simulation.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import type { Database } from '../types/database.types';

const db = supabase as any;

export type TournamentRow = Database['public']['Tables']['tournaments']['Row'];
export type TournamentRegistrationRow = Database['public']['Tables']['tournament_registrations']['Row'];
export type LeaderboardRow = Database['public']['Tables']['leaderboards']['Row'];

export interface TournamentDetailItem {
  id: string;
  slug?: string | null;
  title: string;
  gameTitle: string;
  gameId?: string | null;
  description: string | null;
  rules: string | null;
  entryFee: number;
  prizePool: number;
  prizeDescription?: string | null;
  maxParticipants: number;
  currentParticipantsCount: number;
  bracketType: string;
  participationMode: 'solo' | 'team';
  teamSize: number;
  status: 'draft' | 'upcoming' | 'registration_open' | 'registrations_closed' | 'in_progress' | 'completed' | 'cancelled';
  startTime: string;
  endTime: string | null;
  registrationOpenAt?: string | null;
  registrationCloseAt?: string | null;
  coverImageUrl?: string | null;
  featured: boolean;
  isRegistered?: boolean;
}

export interface TournamentMatchItem {
  id: string;
  tournamentId: string;
  round: number;
  matchNumber: number;
  bracketPosition: number;
  participant1Id?: string | null;
  participant2Id?: string | null;
  participant1Name?: string | null;
  participant2Name?: string | null;
  team1Id?: string | null;
  team2Id?: string | null;
  team1Name?: string | null;
  team2Name?: string | null;
  scheduledAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  status: 'scheduled' | 'in_progress' | 'completed' | 'disputed' | 'cancelled' | 'bye';
  score1: number;
  score2: number;
  winnerParticipantId?: string | null;
  winnerTeamId?: string | null;
  winnerName?: string | null;
  nextMatchId?: string | null;
  notes?: string | null;
}

export interface TournamentStandingItem {
  id: string;
  tournamentId: string;
  participantId?: string | null;
  participantName: string;
  teamId?: string | null;
  teamName?: string | null;
  rank: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  points: number;
  scoreDifferential: number;
  prizeAwarded?: string | null;
}

export interface TournamentRegistrationResult {
  success: boolean;
  registrationId?: string;
  teamId?: string;
  errorCode?:
    | 'UNAUTHORIZED'
    | 'TOURNAMENT_NOT_FOUND'
    | 'REGISTRATION_CLOSED'
    | 'REGISTRATION_NOT_STARTED'
    | 'REGISTRATION_EXPIRED'
    | 'ALREADY_REGISTERED'
    | 'CAPACITY_REACHED'
    | 'TEAM_NAME_REQUIRED'
    | 'REGISTRATION_RPC_NOT_DEPLOYED'
    | 'UNKNOWN_ERROR';
  message: string;
}

/**
 * Fetch all published tournaments visible to customers.
 * Filters out draft tournaments.
 */
export async function getPublishedTournaments(
  currentUserId?: string | null
): Promise<TournamentDetailItem[]> {
  if (!isSupabaseConfigured()) {
    return [];
  }

  try {
    const { data, error } = await db
      .from('tournaments')
      .select('*, registrations:tournament_registrations(id, user_id, status)')
      .neq('status', 'draft')
      .order('start_time', { ascending: true });

    if (error) {
      console.warn('Error fetching tournaments catalog:', error.message);
      return [];
    }

    if (!data || data.length === 0) {
      return [];
    }

    return (data as any[]).map((t) => {
      const activeRegs = (t.registrations || []).filter((r: any) => r.status !== 'cancelled');
      const isRegistered = currentUserId
        ? activeRegs.some((r: any) => r.user_id === currentUserId)
        : false;

      return {
        id: t.id,
        slug: t.slug || null,
        title: t.title || 'ESPL Tournament',
        gameTitle: t.game_title || 'Competitive Gaming',
        gameId: t.game_id || null,
        description: t.description || null,
        rules: t.rules || null,
        entryFee: Number(t.entry_fee || 0),
        prizePool: Number(t.prize_pool || 0),
        prizeDescription: t.prize_description || null,
        maxParticipants: Number(t.max_participants || 16),
        currentParticipantsCount: activeRegs.length,
        bracketType: t.bracket_type || 'single_elimination',
        participationMode: (t.participation_mode as 'solo' | 'team') || 'solo',
        teamSize: Number(t.team_size || 1),
        status: t.status || 'upcoming',
        startTime: t.start_time,
        endTime: t.end_time || null,
        registrationOpenAt: t.registration_open_at || null,
        registrationCloseAt: t.registration_close_at || null,
        coverImageUrl: t.cover_image_url || null,
        featured: Boolean(t.featured),
        isRegistered
      };
    });
  } catch (err) {
    console.error('Failed to query published tournaments:', err);
    return [];
  }
}

/**
 * Fetch detailed view for a single tournament by ID or slug.
 */
export async function getTournamentDetails(
  idOrSlug: string,
  currentUserId?: string | null
): Promise<TournamentDetailItem | null> {
  if (!isSupabaseConfigured() || !idOrSlug) return null;

  try {
    let query = db
      .from('tournaments')
      .select('*, registrations:tournament_registrations(id, user_id, status)');

    // Check if UUID
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
    if (isUuid) {
      query = query.eq('id', idOrSlug);
    } else {
      query = query.eq('slug', idOrSlug);
    }

    const { data, error } = await query.maybeSingle();
    if (error || !data) return null;

    const t = data as any;
    const activeRegs = (t.registrations || []).filter((r: any) => r.status !== 'cancelled');
    const isRegistered = currentUserId
      ? activeRegs.some((r: any) => r.user_id === currentUserId)
      : false;

    return {
      id: t.id,
      slug: t.slug || null,
      title: t.title || 'ESPL Tournament',
      gameTitle: t.game_title || 'Competitive Gaming',
      gameId: t.game_id || null,
      description: t.description || null,
      rules: t.rules || null,
      entryFee: Number(t.entry_fee || 0),
      prizePool: Number(t.prize_pool || 0),
      prizeDescription: t.prize_description || null,
      maxParticipants: Number(t.max_participants || 16),
      currentParticipantsCount: activeRegs.length,
      bracketType: t.bracket_type || 'single_elimination',
      participationMode: (t.participation_mode as 'solo' | 'team') || 'solo',
      teamSize: Number(t.team_size || 1),
      status: t.status || 'upcoming',
      startTime: t.start_time,
      endTime: t.end_time || null,
      registrationOpenAt: t.registration_open_at || null,
      registrationCloseAt: t.registration_close_at || null,
      coverImageUrl: t.cover_image_url || null,
      featured: Boolean(t.featured),
      isRegistered
    };
  } catch (err) {
    console.error('Failed to get tournament details:', err);
    return null;
  }
}

/**
 * Fetch tournaments registered by a specific customer.
 */
export async function getCustomerTournaments(userId: string): Promise<TournamentDetailItem[]> {
  if (!isSupabaseConfigured() || !userId) return [];

  try {
    const { data, error } = await db
      .from('tournament_registrations')
      .select('*, tournament:tournaments(*)')
      .eq('user_id', userId)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false });

    if (error || !data) return [];

    return (data as any[])
      .filter((item) => item.tournament)
      .map((item) => {
        const t = item.tournament;
        return {
          id: t.id,
          slug: t.slug || null,
          title: t.title || 'ESPL Tournament',
          gameTitle: t.game_title || 'Competitive Gaming',
          gameId: t.game_id || null,
          description: t.description || null,
          rules: t.rules || null,
          entryFee: Number(t.entry_fee || 0),
          prizePool: Number(t.prize_pool || 0),
          prizeDescription: t.prize_description || null,
          maxParticipants: Number(t.max_participants || 16),
          currentParticipantsCount: 0,
          bracketType: t.bracket_type || 'single_elimination',
          participationMode: (t.participation_mode as 'solo' | 'team') || 'solo',
          teamSize: Number(t.team_size || 1),
          status: t.status || 'upcoming',
          startTime: t.start_time,
          endTime: t.end_time || null,
          registrationOpenAt: t.registration_open_at || null,
          registrationCloseAt: t.registration_close_at || null,
          coverImageUrl: t.cover_image_url || null,
          featured: Boolean(t.featured),
          isRegistered: true
        };
      });
  } catch (err) {
    console.error('Failed to get customer tournaments:', err);
    return [];
  }
}

/**
 * Register for a tournament (Server-authoritative RPC).
 */
export async function registerForTournament(
  tournamentId: string,
  options?: { teamName?: string; teamTag?: string }
): Promise<TournamentRegistrationResult> {
  if (!isSupabaseConfigured()) {
    return {
      success: false,
      errorCode: 'UNAUTHORIZED',
      message: 'Supabase client is not configured.'
    };
  }

  try {
    const { data, error } = await db.rpc('register_for_tournament', {
      p_tournament_id: tournamentId,
      p_team_name: options?.teamName || null,
      p_team_tag: options?.teamTag || null
    });

    if (error) {
      if (error.code === 'PGRST202') {
        return {
          success: false,
          errorCode: 'REGISTRATION_RPC_NOT_DEPLOYED',
          message: 'Tournament registration stored procedure is pending database deployment.'
        };
      }
      return {
        success: false,
        errorCode: 'UNKNOWN_ERROR',
        message: error.message
      };
    }

    const payload = data as any;
    if (!payload.success) {
      return {
        success: false,
        errorCode: payload.error_code || 'UNKNOWN_ERROR',
        message: payload.message || 'Registration rejected.'
      };
    }

    return {
      success: true,
      registrationId: payload.registration_id,
      teamId: payload.team_id,
      message: payload.message || 'Registration confirmed!'
    };
  } catch (err: any) {
    return {
      success: false,
      errorCode: 'UNKNOWN_ERROR',
      message: err.message || 'Registration failed.'
    };
  }
}

/**
 * Fetch matches for a tournament.
 */
export async function getTournamentMatches(tournamentId: string): Promise<TournamentMatchItem[]> {
  if (!isSupabaseConfigured() || !tournamentId) return [];

  try {
    const { data, error } = await db
      .from('tournament_matches')
      .select('*, p1:profiles!tournament_matches_participant1_id_fkey(gamer_tag, full_name), p2:profiles!tournament_matches_participant2_id_fkey(gamer_tag, full_name), t1:tournament_teams!tournament_matches_team1_id_fkey(name), t2:tournament_teams!tournament_matches_team2_id_fkey(name)')
      .eq('tournament_id', tournamentId)
      .order('round', { ascending: true })
      .order('match_number', { ascending: true });

    if (error || !data) {
      return [];
    }

    return (data as any[]).map((m) => {
      const p1Name = m.p1?.gamer_tag || m.p1?.full_name || 'TBD';
      const p2Name = m.p2?.gamer_tag || m.p2?.full_name || 'TBD';
      const t1Name = m.t1?.name || 'TBD';
      const t2Name = m.t2?.name || 'TBD';

      let winnerName: string | null = null;
      if (m.winner_participant_id) {
        winnerName = m.winner_participant_id === m.participant1_id ? p1Name : p2Name;
      } else if (m.winner_team_id) {
        winnerName = m.winner_team_id === m.team1_id ? t1Name : t2Name;
      }

      return {
        id: m.id,
        tournamentId: m.tournament_id,
        round: m.round,
        matchNumber: m.match_number,
        bracketPosition: m.bracket_position,
        participant1Id: m.participant1_id,
        participant2Id: m.participant2_id,
        participant1Name: p1Name,
        participant2Name: p2Name,
        team1Id: m.team1_id,
        team2Id: m.team2_id,
        team1Name: t1Name,
        team2Name: t2Name,
        scheduledAt: m.scheduled_at,
        startedAt: m.started_at,
        completedAt: m.completed_at,
        status: m.status,
        score1: m.score1 ?? 0,
        score2: m.score2 ?? 0,
        winnerParticipantId: m.winner_participant_id,
        winnerTeamId: m.winner_team_id,
        winnerName,
        nextMatchId: m.next_match_id,
        notes: m.notes
      };
    });
  } catch (err) {
    console.error('Failed to get tournament matches:', err);
    return [];
  }
}

/**
 * Fetch standings for a tournament.
 */
export async function getTournamentStandings(tournamentId: string): Promise<TournamentStandingItem[]> {
  if (!isSupabaseConfigured() || !tournamentId) return [];

  try {
    const { data, error } = await db
      .from('tournament_standings')
      .select('*, user:profiles!tournament_standings_user_id_fkey(gamer_tag, full_name), team:tournament_teams!tournament_standings_team_id_fkey(name)')
      .eq('tournament_id', tournamentId)
      .order('rank', { ascending: true })
      .order('points', { ascending: false });

    if (error || !data) return [];

    return (data as any[]).map((s) => ({
      id: s.id,
      tournamentId: s.tournament_id,
      participantId: s.user_id,
      participantName: s.user?.gamer_tag || s.user?.full_name || 'Participant',
      teamId: s.team_id,
      teamName: s.team?.name || null,
      rank: s.rank,
      matchesPlayed: s.matches_played,
      wins: s.wins,
      losses: s.losses,
      draws: s.draws,
      points: s.points,
      scoreDifferential: s.score_differential,
      prizeAwarded: s.prize_awarded
    }));
  } catch (err) {
    console.error('Failed to get tournament standings:', err);
    return [];
  }
}

// ==============================================================================
// ADMIN OPERATIONS
// ==============================================================================

/**
 * Admin: Fetch all tournaments including draft and cancelled.
 */
export async function getAllTournamentsAdmin(): Promise<TournamentDetailItem[]> {
  if (!isSupabaseConfigured()) return [];

  try {
    const { data, error } = await db
      .from('tournaments')
      .select('*, registrations:tournament_registrations(id, user_id, status)')
      .order('created_at', { ascending: false });

    if (error || !data) return [];

    return (data as any[]).map((t) => {
      const activeRegs = (t.registrations || []).filter((r: any) => r.status !== 'cancelled');
      return {
        id: t.id,
        slug: t.slug || null,
        title: t.title,
        gameTitle: t.game_title,
        gameId: t.game_id || null,
        description: t.description || null,
        rules: t.rules || null,
        entryFee: Number(t.entry_fee || 0),
        prizePool: Number(t.prize_pool || 0),
        prizeDescription: t.prize_description || null,
        maxParticipants: Number(t.max_participants || 16),
        currentParticipantsCount: activeRegs.length,
        bracketType: t.bracket_type || 'single_elimination',
        participationMode: (t.participation_mode as 'solo' | 'team') || 'solo',
        teamSize: Number(t.team_size || 1),
        status: t.status,
        startTime: t.start_time,
        endTime: t.end_time || null,
        registrationOpenAt: t.registration_open_at || null,
        registrationCloseAt: t.registration_close_at || null,
        coverImageUrl: t.cover_image_url || null,
        featured: Boolean(t.featured)
      };
    });
  } catch (err) {
    console.error('Failed to get admin tournaments:', err);
    return [];
  }
}

/**
 * Admin: Create a new tournament.
 */
export async function createTournamentAdmin(payload: {
  title: string;
  gameTitle: string;
  gameId?: string | null;
  description?: string;
  rules?: string;
  entryFee: number;
  prizePool: number;
  prizeDescription?: string;
  maxParticipants: number;
  bracketType: string;
  participationMode: 'solo' | 'team';
  teamSize?: number;
  status: TournamentDetailItem['status'];
  startTime: string;
  endTime?: string;
  featured?: boolean;
}): Promise<{ success: boolean; data?: any; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Database not connected' };
  }

  try {
    const slug = payload.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') + '-' + Math.random().toString(36).substring(2, 6);

    const { data, error } = await db
      .from('tournaments')
      .insert({
        title: payload.title,
        game_title: payload.gameTitle,
        game_id: payload.gameId || null,
        slug,
        description: payload.description || null,
        rules: payload.rules || null,
        entry_fee: payload.entryFee,
        prize_pool: payload.prizePool,
        prize_description: payload.prizeDescription || null,
        max_participants: payload.maxParticipants,
        bracket_type: payload.bracketType,
        participation_mode: payload.participationMode,
        team_size: payload.teamSize || 1,
        status: payload.status,
        start_time: payload.startTime,
        end_time: payload.endTime || null,
        featured: payload.featured || false
      })
      .select()
      .single();

    if (error) throw error;
    return { success: true, data };
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create tournament' };
  }
}

/**
 * Admin: Update tournament status.
 */
export async function updateTournamentStatusAdmin(
  tournamentId: string,
  newStatus: TournamentDetailItem['status']
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { success: false, error: 'Database not connected' };

  try {
    const { error } = await db
      .from('tournaments')
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', tournamentId);

    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Admin: Deterministically generate single elimination bracket.
 */
export async function generateBracketAdmin(
  tournamentId: string
): Promise<{ success: boolean; message?: string; error?: string }> {
  if (!isSupabaseConfigured()) return { success: false, error: 'Database not connected' };

  try {
    const { data, error } = await db.rpc('generate_single_elimination_bracket', {
      p_tournament_id: tournamentId
    });

    if (error) throw error;
    const payload = data as any;
    if (!payload.success) throw new Error(payload.message || 'Bracket generation failed');

    return { success: true, message: payload.message };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Admin: Submit official match result and advance winner.
 */
export async function submitMatchResultAdmin(
  matchId: string,
  score1: number,
  score2: number,
  notes?: string
): Promise<{ success: boolean; message?: string; error?: string }> {
  if (!isSupabaseConfigured()) return { success: false, error: 'Database not connected' };

  try {
    const { data, error } = await db.rpc('submit_match_result', {
      p_match_id: matchId,
      p_score1: score1,
      p_score2: score2,
      p_notes: notes || null
    });

    if (error) throw error;
    const payload = data as any;
    if (!payload.success) throw new Error(payload.message || 'Result submission failed');

    return { success: true, message: payload.message };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Admin: Update tournament details.
 */
export async function updateTournamentAdmin(
  tournamentId: string,
  payload: Partial<{
    title: string;
    gameTitle: string;
    gameId?: string | null;
    description?: string;
    rules?: string;
    entryFee: number;
    prizePool: number;
    prizeDescription?: string;
    maxParticipants: number;
    bracketType: string;
    participationMode: 'solo' | 'team';
    teamSize?: number;
    status: TournamentDetailItem['status'];
    startTime: string;
    endTime?: string;
    featured?: boolean;
  }>
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { success: false, error: 'Database not connected' };

  try {
    const updateObj: Record<string, any> = { updated_at: new Date().toISOString() };
    if (payload.title !== undefined) updateObj.title = payload.title;
    if (payload.gameTitle !== undefined) updateObj.game_title = payload.gameTitle;
    if (payload.gameId !== undefined) updateObj.game_id = payload.gameId;
    if (payload.description !== undefined) updateObj.description = payload.description;
    if (payload.rules !== undefined) updateObj.rules = payload.rules;
    if (payload.entryFee !== undefined) updateObj.entry_fee = payload.entryFee;
    if (payload.prizePool !== undefined) updateObj.prize_pool = payload.prizePool;
    if (payload.prizeDescription !== undefined) updateObj.prize_description = payload.prizeDescription;
    if (payload.maxParticipants !== undefined) updateObj.max_participants = payload.maxParticipants;
    if (payload.bracketType !== undefined) updateObj.bracket_type = payload.bracketType;
    if (payload.participationMode !== undefined) updateObj.participation_mode = payload.participationMode;
    if (payload.teamSize !== undefined) updateObj.team_size = payload.teamSize;
    if (payload.status !== undefined) updateObj.status = payload.status;
    if (payload.startTime !== undefined) updateObj.start_time = payload.startTime;
    if (payload.endTime !== undefined) updateObj.end_time = payload.endTime;
    if (payload.featured !== undefined) updateObj.featured = payload.featured;

    const { error } = await db
      .from('tournaments')
      .update(updateObj)
      .eq('id', tournamentId);

    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Admin: Get registrations for a tournament.
 */
export async function getTournamentRegistrationsAdmin(tournamentId: string): Promise<any[]> {
  if (!isSupabaseConfigured() || !tournamentId) return [];

  try {
    const { data, error } = await db
      .from('tournament_registrations')
      .select('*, profile:profiles(gamer_tag, full_name, phone_number), team:tournament_teams(name)')
      .eq('tournament_id', tournamentId)
      .order('registered_at', { ascending: true });

    if (error || !data) return [];
    return data;
  } catch (err) {
    console.error('Failed to get registrations:', err);
    return [];
  }
}

