import React, { useState, useEffect } from 'react';
import { Section } from '../components/ui/Section';
import { SectionHeading } from '../components/ui/SectionHeading';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../components/ui/useToast';
import {
  getPublishedTournaments,
  getTournamentDetails,
  getTournamentMatches,
  getTournamentStandings,
  registerForTournament,
  type TournamentDetailItem,
  type TournamentMatchItem,
  type TournamentStandingItem
} from '../services/tournamentsService';
import { generateSingleEliminationRounds, type BracketRound } from '../services/bracketEngine';
import { Trophy, Award, ArrowRight, CheckCircle2, Gamepad2, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import { isSupabaseConfigured } from '../lib/supabase/client';

const PREVIEW_TOURNAMENTS: TournamentDetailItem[] = [
  {
    id: 'preview-fc24-weekend',
    slug: 'fc24-weekend-cup',
    title: 'FC 24 Weekend Showdown (Preview)',
    gameTitle: 'EA Sports FC 24 — PS5',
    description: 'Interactive showcase bracket demonstrating single-elimination seeding, entry tracking, and prize pool configuration.',
    rules: null,
    entryFee: 150,
    prizePool: 2500,
    maxParticipants: 16,
    currentParticipantsCount: 8,
    bracketType: 'single_elimination',
    participationMode: 'solo',
    teamSize: 1,
    status: 'registration_open',
    startTime: new Date(Date.now() + 86400000 * 3).toISOString(),
    endTime: null,
    featured: true,
    isRegistered: false
  },
  {
    id: 'preview-tekken8-clash',
    slug: 'tekken8-iron-fist',
    title: 'Iron Fist Arena — Tekken 8 (Preview)',
    gameTitle: 'Tekken 8 — PS5',
    description: '1v1 competitive fighter bracket with live referee score submission and automated winner advancement.',
    rules: null,
    entryFee: 100,
    prizePool: 1500,
    maxParticipants: 8,
    currentParticipantsCount: 8,
    bracketType: 'single_elimination',
    participationMode: 'solo',
    teamSize: 1,
    status: 'in_progress',
    startTime: new Date(Date.now() + 86400000).toISOString(),
    endTime: null,
    featured: true,
    isRegistered: false
  },
  {
    id: 'preview-8ball-pool',
    slug: '8-ball-master-series',
    title: '8-Ball Master Series (Preview)',
    gameTitle: 'Tournament Slate Pool',
    description: 'Weekend cue-sports knockout series hosted on tournament-grade 8-ball slate tables.',
    rules: null,
    entryFee: 200,
    prizePool: 3000,
    maxParticipants: 16,
    currentParticipantsCount: 4,
    bracketType: 'single_elimination',
    participationMode: 'solo',
    teamSize: 1,
    status: 'upcoming',
    startTime: new Date(Date.now() + 86400000 * 7).toISOString(),
    endTime: null,
    featured: false,
    isRegistered: false
  }
];

export const TournamentsPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [tournaments, setTournaments] = useState<TournamentDetailItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filterTab, setFilterTab] = useState<'all' | 'open' | 'active' | 'completed' | 'my'>('all');

  // Selected tournament state for details & registration
  const [selectedTournament, setSelectedTournament] = useState<TournamentDetailItem | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [activeDetailTab, setActiveDetailTab] = useState<'overview' | 'bracket' | 'standings'>('overview');

  // Registration modal form state
  const [teamName, setTeamName] = useState('');
  const [teamTag, setTeamTag] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);

  // Bracket and Standings data for selected tournament
  const [matches, setMatches] = useState<TournamentMatchItem[]>([]);
  const [standings, setStandings] = useState<TournamentStandingItem[]>([]);
  const [generatedBracket, setGeneratedBracket] = useState<BracketRound[]>([]);

  const loadTournaments = async () => {
    setIsLoading(true);
    const data = await getPublishedTournaments(user?.id);
    setTournaments(!isSupabaseConfigured() && data.length === 0 ? PREVIEW_TOURNAMENTS : data);
    setIsLoading(false);
  };

  useEffect(() => {
    let isMounted = true;
    getPublishedTournaments(user?.id).then((data) => {
      if (isMounted) {
        setTournaments(!isSupabaseConfigured() && data.length === 0 ? PREVIEW_TOURNAMENTS : data);
        setIsLoading(false);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [user?.id]);

  const openTournamentDetail = async (t: TournamentDetailItem) => {
    setSelectedTournament(t);
    setActiveDetailTab('overview');
    setIsDetailModalOpen(true);

    // Fetch matches and standings
    const [fetchedMatches, fetchedStandings] = await Promise.all([
      getTournamentMatches(t.id),
      getTournamentStandings(t.id)
    ]);
    setMatches(fetchedMatches);
    setStandings(fetchedStandings);

    // If matches are not in database yet, generate a preview bracket if participants exist
    if (fetchedMatches.length === 0 && t.currentParticipantsCount >= 2) {
      const mockSeeds = Array.from({ length: t.currentParticipantsCount }, (_, i) => ({
        id: `seed-${i + 1}`,
        name: `Seed #${i + 1}`
      }));
      setGeneratedBracket(generateSingleEliminationRounds(mockSeeds));
    } else {
      setGeneratedBracket([]);
    }
  };

  const openRegistration = (t: TournamentDetailItem) => {
    setSelectedTournament(t);
    setTeamName('');
    setTeamTag('');
    setIsRegisterModalOpen(true);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTournament) return;

    if (!user) {
      showToast({ type: 'warning', title: 'Sign In Required', message: 'Please log in to your gamer account to register for tournaments.' });
      return;
    }

    setIsRegistering(true);
    const res = await registerForTournament(selectedTournament.id, {
      teamName: selectedTournament.participationMode === 'team' ? teamName : undefined,
      teamTag: selectedTournament.participationMode === 'team' ? teamTag : undefined
    });

    if (res.success) {
      showToast({ type: 'success', title: 'Registration Confirmed', message: res.message });
      setIsRegisterModalOpen(false);
      loadTournaments();
      // Update selected tournament
      const updated = await getTournamentDetails(selectedTournament.id, user.id);
      if (updated) setSelectedTournament(updated);
    } else {
      showToast({ type: 'error', title: 'Registration Failed', message: res.message });
    }
    setIsRegistering(false);
  };

  const filteredTournaments = tournaments.filter((t) => {
    if (filterTab === 'open') return t.status === 'registration_open' || t.status === 'upcoming';
    if (filterTab === 'active') return t.status === 'in_progress';
    if (filterTab === 'completed') return t.status === 'completed';
    if (filterTab === 'my') return t.isRegistered;
    return true;
  });

  const getStatusBadge = (status: TournamentDetailItem['status']) => {
    switch (status) {
      case 'registration_open':
        return <Badge variant="success">REGISTRATION OPEN</Badge>;
      case 'in_progress':
        return <Badge variant="cyan">IN PROGRESS</Badge>;
      case 'completed':
        return <Badge variant="muted">COMPLETED</Badge>;
      case 'registrations_closed':
        return <Badge variant="warning">REGISTRATIONS CLOSED</Badge>;
      case 'cancelled':
        return <Badge variant="warning">CANCELLED</Badge>;
      default:
        return <Badge variant="purple">UPCOMING</Badge>;
    }
  };

  return (
    <div className="flex flex-col w-full py-6 sm:py-10">
      <Section background="transparent">
        <SectionHeading
          badge="COMPETITIVE ESPORTS & ARENA"
          badgeVariant="purple"
          title="Lounge Tournaments & Arena Cups"
          subtitle="Battle for community supremacy, titles, and prizes across console esports and slate pool brackets."
        />

        {/* Filter Navigation Bar */}
        <div className="flex flex-wrap items-center justify-center gap-2 mb-10">
          <Button
            variant={filterTab === 'all' ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => setFilterTab('all')}
            className="text-xs"
          >
            All Tournaments
          </Button>
          <Button
            variant={filterTab === 'open' ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => setFilterTab('open')}
            className="text-xs"
          >
            Registration Open
          </Button>
          <Button
            variant={filterTab === 'active' ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => setFilterTab('active')}
            className="text-xs"
          >
            Live Matches
          </Button>
          <Button
            variant={filterTab === 'completed' ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => setFilterTab('completed')}
            className="text-xs"
          >
            Completed Cups
          </Button>
          {user && (
            <Button
              variant={filterTab === 'my' ? 'primary' : 'ghost'}
              size="sm"
              onClick={() => setFilterTab('my')}
              className="text-xs gap-1.5"
            >
              <Trophy className="w-3.5 h-3.5 text-brand-cyan" />
              <span>My Tournaments</span>
            </Button>
          )}
        </div>

        {/* Tournament Cards Grid */}
        {isLoading ? (
          <div className="py-24 text-center font-mono text-xs text-foreground-muted animate-pulse">
            Loading official lounge tournaments catalog...
          </div>
        ) : filteredTournaments.length === 0 ? (
          <Card className="p-10 text-center border-border/60 bg-surface/60 max-w-2xl mx-auto my-6">
            <Trophy className="w-12 h-12 text-brand-purple mx-auto mb-4 opacity-70" />
            <h3 className="text-xl font-bold font-heading text-white">
              No Tournaments Currently Published
            </h3>
            <p className="text-xs text-foreground-muted max-w-md mx-auto mt-2 mb-6 leading-relaxed">
              Tournaments are configured by lounge organizers via the Admin Control Center. Book casual console and pool frames or explore our upcoming showcase brackets below.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link to="/book">
                <Button variant="primary" size="sm" className="text-xs font-semibold gap-1.5">
                  <span>Book Regular Gaming</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </Link>
              <Link to="/games">
                <Button variant="outline" size="sm" className="text-xs font-semibold">
                  View Console Games
                </Button>
              </Link>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-16">
            {filteredTournaments.map((t) => (
              <Card
                key={t.id}
                variant="elevated"
                className="flex flex-col border-border/80 hover:border-brand-purple/60 transition-all group"
              >
                <CardHeader>
                  <div className="flex items-center justify-between mb-2">
                    {getStatusBadge(t.status)}
                    <span className="text-xs font-sans text-slate-300 uppercase font-semibold">
                      {t.participationMode === 'team' ? `Squad (${t.teamSize}v${t.teamSize})` : 'Solo (1v1)'}
                    </span>
                  </div>
                  <CardTitle className="text-xl group-hover:text-brand-primary transition-colors font-display">
                    {t.title}
                  </CardTitle>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-brand-primary mt-1">
                    <Gamepad2 className="w-3.5 h-3.5" />
                    <span>{t.gameTitle}</span>
                  </div>
                  {t.description && (
                    <CardDescription className="mt-2 line-clamp-2">
                      {t.description}
                    </CardDescription>
                  )}
                </CardHeader>

                <CardContent className="mt-auto space-y-3">
                  <div className="p-4 rounded-xl bg-surface border border-border/80 space-y-2 text-xs font-sans">
                    <div className="flex justify-between items-center">
                      <span className="text-foreground-muted">Entry Fee:</span>
                      <span className="font-bold text-white font-display">
                        {t.entryFee === 0 ? 'FREE ENTRY' : `₹${t.entryFee}`}
                      </span>
                    </div>
                    {t.prizePool > 0 && (
                      <div className="flex justify-between items-center">
                        <span className="text-foreground-muted">Prize Pool:</span>
                        <span className="font-bold text-amber-400 font-display">
                          ₹{t.prizePool}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between items-center">
                      <span className="text-foreground-muted">Capacity:</span>
                      <span className="text-foreground">
                        {t.currentParticipantsCount} / {t.maxParticipants} slots
                      </span>
                    </div>
                    <div className="flex justify-between items-center border-t border-border/40 pt-2 text-[11px]">
                      <span className="text-foreground-muted">Starts:</span>
                      <span className="text-foreground-subtle">
                        {new Date(t.startTime).toLocaleDateString('en-IN', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </span>
                    </div>
                  </div>
                </CardContent>

                <CardFooter className="flex items-center gap-2 pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openTournamentDetail(t)}
                    className="w-1/2 text-xs"
                  >
                    View Details
                  </Button>

                  {t.isRegistered ? (
                    <div className="w-1/2 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Registered</span>
                    </div>
                  ) : t.status === 'registration_open' || t.status === 'upcoming' ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => openRegistration(t)}
                      disabled={t.currentParticipantsCount >= t.maxParticipants}
                      className="w-1/2 text-xs font-semibold"
                    >
                      {t.currentParticipantsCount >= t.maxParticipants ? 'Full' : 'Register Now'}
                    </Button>
                  ) : (
                    <Button variant="secondary" size="sm" disabled className="w-1/2 text-xs opacity-60">
                      Closed
                    </Button>
                  )}
                </CardFooter>
              </Card>
            ))}
          </div>
        )}
      </Section>

      {/* Tournament Details Modal */}
      {selectedTournament && (
        <Modal
          isOpen={isDetailModalOpen}
          onClose={() => setIsDetailModalOpen(false)}
          title={selectedTournament.title}
          size="lg"
        >
          <div className="space-y-6 text-xs">
            {/* Modal Tabs */}
            <div className="flex border-b border-border/60 pb-2 gap-3 text-xs">
              <button
                onClick={() => setActiveDetailTab('overview')}
                className={`font-semibold pb-1 border-b-2 transition-colors ${
                  activeDetailTab === 'overview'
                    ? 'border-brand-primary text-white'
                    : 'border-transparent text-foreground-muted hover:text-white'
                }`}
              >
                Overview & Rules
              </button>
              <button
                onClick={() => setActiveDetailTab('bracket')}
                className={`font-semibold pb-1 border-b-2 transition-colors ${
                  activeDetailTab === 'bracket'
                    ? 'border-brand-primary text-white'
                    : 'border-transparent text-foreground-muted hover:text-white'
                }`}
              >
                Match Bracket
              </button>
              <button
                onClick={() => setActiveDetailTab('standings')}
                className={`font-semibold pb-1 border-b-2 transition-colors ${
                  activeDetailTab === 'standings'
                    ? 'border-brand-primary text-white'
                    : 'border-transparent text-foreground-muted hover:text-white'
                }`}
              >
                Standings
              </button>
            </div>

            {/* Tab 1: Overview & Rules */}
            {activeDetailTab === 'overview' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-surface-subtle border border-border/60 font-mono">
                  <div>Game: <strong className="text-brand-cyan">{selectedTournament.gameTitle}</strong></div>
                  <div>Format: <strong className="text-white">{selectedTournament.bracketType.replace('_', ' ').toUpperCase()}</strong></div>
                  <div>Mode: <strong className="text-white">{selectedTournament.participationMode.toUpperCase()}</strong></div>
                </div>

                {selectedTournament.description && (
                  <div>
                    <h4 className="font-bold text-white mb-1">Description</h4>
                    <p className="text-foreground-muted leading-relaxed">{selectedTournament.description}</p>
                  </div>
                )}

                {selectedTournament.prizeDescription && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-200">
                    <div className="flex items-center gap-1.5 font-bold mb-0.5">
                      <Award className="w-4 h-4 text-amber-400" />
                      <span>Prize Details</span>
                    </div>
                    <p className="text-xs text-amber-300/90">{selectedTournament.prizeDescription}</p>
                  </div>
                )}

                <div>
                  <h4 className="font-bold text-white mb-1">Tournament Rules & Guidelines</h4>
                  <div className="p-3.5 rounded-xl bg-surface border border-border/60 text-foreground-muted leading-relaxed whitespace-pre-line font-mono text-[11px]">
                    {selectedTournament.rules ||
                      'Standard Lounge Tournament Conduct:\n1. All matches are played on dedicated lounge hardware.\n2. Referees verify match settings before start.\n3. Toxic behavior or match-fixing results in disqualification.\n4. Players must check in 15 minutes before their scheduled match.'}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: Bracket */}
            {activeDetailTab === 'bracket' && (
              <div className="space-y-4">
                {matches.length === 0 && generatedBracket.length === 0 ? (
                  <div className="py-12 text-center text-foreground-muted font-mono">
                    Official bracket has not been generated yet. It will be drawn once registrations close.
                  </div>
                ) : matches.length > 0 ? (
                  <div className="space-y-3">
                    {matches.map((m) => (
                      <div
                        key={m.id}
                        className="p-3 rounded-xl bg-surface border border-border/60 flex items-center justify-between"
                      >
                        <div className="font-mono text-foreground-subtle text-[11px]">
                          Round {m.round} • Match #{m.matchNumber}
                        </div>
                        <div className="flex items-center gap-4">
                          <span className={`font-semibold ${m.winnerName === m.participant1Name ? 'text-brand-cyan' : 'text-white'}`}>
                            {m.participant1Name} ({m.score1})
                          </span>
                          <span className="text-foreground-subtle font-mono text-[10px]">VS</span>
                          <span className={`font-semibold ${m.winnerName === m.participant2Name ? 'text-brand-cyan' : 'text-white'}`}>
                            {m.participant2Name} ({m.score2})
                          </span>
                        </div>
                        <Badge variant={m.status === 'completed' ? 'success' : 'muted'} size="sm">
                          {m.status.toUpperCase()}
                        </Badge>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-[11px] text-foreground-muted mb-2 font-mono">
                      Preliminary bracket simulation based on {selectedTournament.currentParticipantsCount} registered players:
                    </p>
                    {generatedBracket.map((rnd) => (
                      <div key={rnd.roundNumber} className="space-y-2">
                        <div className="font-bold text-white font-mono text-xs">{rnd.name}</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {rnd.matches.map((bm) => (
                            <div key={bm.id} className="p-2.5 rounded-lg bg-surface border border-border/50 text-[11px] flex justify-between">
                              <span>{bm.participant1?.name || 'TBD'}</span>
                              <span className="text-foreground-subtle">vs</span>
                              <span>{bm.participant2?.name || (bm.status === 'bye' ? 'BYE' : 'TBD')}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: Standings */}
            {activeDetailTab === 'standings' && (
              <div>
                {standings.length === 0 ? (
                  <div className="py-12 text-center text-foreground-muted font-mono">
                    Official standings will be compiled as tournament matches conclude.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-mono text-xs">
                      <thead className="border-b border-border/60 text-foreground-subtle">
                        <tr>
                          <th className="py-2">Rank</th>
                          <th className="py-2">Participant</th>
                          <th className="py-2">Played</th>
                          <th className="py-2">W - L</th>
                          <th className="py-2">Points</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/30">
                        {standings.map((s) => (
                          <tr key={s.id}>
                            <td className="py-2.5 font-bold text-brand-cyan">#{s.rank}</td>
                            <td className="py-2.5 font-semibold text-white">{s.participantName}</td>
                            <td className="py-2.5">{s.matchesPlayed}</td>
                            <td className="py-2.5">{s.wins} - {s.losses}</td>
                            <td className="py-2.5 font-bold text-amber-300">{s.points}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Registration Modal */}
      {selectedTournament && (
        <Modal
          isOpen={isRegisterModalOpen}
          onClose={() => setIsRegisterModalOpen(false)}
          title={`Register for ${selectedTournament.title}`}
          size="md"
        >
          <form onSubmit={handleRegisterSubmit} className="space-y-4 text-xs">
            <div className="p-3 rounded-xl bg-surface-subtle border border-border/60 space-y-1">
              <div className="text-white font-bold">{selectedTournament.title}</div>
              <div className="text-foreground-muted font-mono text-[11px]">
                {selectedTournament.gameTitle} • {selectedTournament.participationMode.toUpperCase()}
              </div>
              <div className="text-brand-cyan font-mono text-[11px] pt-1">
                Entry Fee: {selectedTournament.entryFee === 0 ? 'FREE ENTRY' : `₹${selectedTournament.entryFee}`}
              </div>
            </div>

            {selectedTournament.participationMode === 'team' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-foreground mb-1 font-semibold">Team / Clan Name *</label>
                  <input
                    type="text"
                    required
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    placeholder="e.g. Steel City Strikers"
                    className="w-full px-3 py-2 rounded-xl bg-surface border border-border/80 text-white outline-none focus:border-brand-primary"
                  />
                </div>
                <div>
                  <label className="block text-foreground mb-1 font-semibold">Clan Tag (Optional)</label>
                  <input
                    type="text"
                    maxLength={5}
                    value={teamTag}
                    onChange={(e) => setTeamTag(e.target.value.toUpperCase())}
                    placeholder="e.g. SCS"
                    className="w-full px-3 py-2 rounded-xl bg-surface border border-border/80 text-white font-mono uppercase outline-none focus:border-brand-primary"
                  />
                </div>
              </div>
            )}

            <div className="p-3 rounded-xl bg-brand-cyan/5 border border-brand-cyan/20 text-foreground-subtle flex items-start gap-2">
              <Info className="w-4 h-4 text-brand-cyan shrink-0 mt-0.5" />
              <div className="text-[11px] leading-relaxed">
                By registering, you commit to arriving at the lounge at least 15 minutes before match time.
                {selectedTournament.entryFee > 0 &&
                  ' Any applicable entry fee is payable at the front desk upon check-in.'}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsRegisterModalOpen(false)}
                disabled={isRegistering}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={isRegistering}
                className="font-semibold"
              >
                {isRegistering ? 'Confirming...' : 'Confirm Registration'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
