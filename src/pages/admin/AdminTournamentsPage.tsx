import React, { useState, useEffect } from 'react';
import {
  Trophy,
  Plus,
  RefreshCw,
  Edit2,
  Calendar,
  Users,
  Layers,
  Award,
  AlertCircle,
  Eye
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { useToast } from '../../components/ui/useToast';
import {
  getAllTournamentsAdmin,
  createTournamentAdmin,
  updateTournamentAdmin,
  updateTournamentStatusAdmin,
  generateBracketAdmin,
  submitMatchResultAdmin,
  getTournamentRegistrationsAdmin,
  getTournamentMatches,
  getTournamentStandings,
  type TournamentDetailItem,
  type TournamentMatchItem,
  type TournamentStandingItem
} from '../../services/tournamentsService';
import { fetchAdminGames } from '../../services/adminService';
import type { GameItem } from '../../config/arenaosData';

export const AdminTournamentsPage: React.FC = () => {
  const { showToast } = useToast();
  const [tournaments, setTournaments] = useState<TournamentDetailItem[]>([]);
  const [games, setGames] = useState<GameItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'registration_open' | 'in_progress' | 'completed' | 'cancelled'>('all');

  // Create / Edit Modal State
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingTournament, setEditingTournament] = useState<TournamentDetailItem | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form Fields
  const [formTitle, setFormTitle] = useState('');
  const [formGameTitle, setFormGameTitle] = useState('');
  const [formGameId, setFormGameId] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formRules, setFormRules] = useState('');
  const [formEntryFee, setFormEntryFee] = useState<number>(0);
  const [formPrizePool, setFormPrizePool] = useState<number>(0);
  const [formPrizeDesc, setFormPrizeDesc] = useState('');
  const [formMaxParticipants, setFormMaxParticipants] = useState<number>(16);
  const [formBracketType, setFormBracketType] = useState('single_elimination');
  const [formParticipationMode, setFormParticipationMode] = useState<'solo' | 'team'>('solo');
  const [formTeamSize, setFormTeamSize] = useState<number>(1);
  const [formStatus, setFormStatus] = useState<TournamentDetailItem['status']>('draft');
  const [formStartTime, setFormStartTime] = useState('');
  const [formEndTime, setFormEndTime] = useState('');
  const [formFeatured, setFormFeatured] = useState(false);

  // Management Drawer State
  const [activeTournament, setActiveTournament] = useState<TournamentDetailItem | null>(null);
  const [activeTab, setActiveTab] = useState<'matches' | 'registrations' | 'standings'>('matches');
  const [tournamentMatches, setTournamentMatches] = useState<TournamentMatchItem[]>([]);
  const [tournamentRegistrations, setTournamentRegistrations] = useState<any[]>([]);
  const [tournamentStandings, setTournamentStandings] = useState<TournamentStandingItem[]>([]);
  const [isDrawerLoading, setIsDrawerLoading] = useState(false);

  // Result Scoring Modal State
  const [scoringMatch, setScoringMatch] = useState<TournamentMatchItem | null>(null);
  const [score1, setScore1] = useState(0);
  const [score2, setScore2] = useState(0);
  const [scoreNotes, setScoreNotes] = useState('');
  const [isScoringSubmitting, setIsScoringSubmitting] = useState(false);

  // Status Change Confirmation
  const [statusConfirmTarget, setStatusConfirmTarget] = useState<{ id: string; status: TournamentDetailItem['status'] } | null>(null);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [tList, gList] = await Promise.all([
        getAllTournamentsAdmin(),
        fetchAdminGames()
      ]);
      setTournaments(tList);
      setGames(gList);
    } catch {
      showToast({ type: 'error', title: 'Load Error', message: 'Failed to load tournament data.' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let isMounted = true;
    Promise.all([getAllTournamentsAdmin(), fetchAdminGames()])
      .then(([tList, gList]) => {
        if (isMounted) {
          setTournaments(tList || []);
          setGames(gList || []);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        console.warn('Failed to load tournaments or games:', err);
        if (isMounted) setIsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const openCreateModal = () => {
    setEditingTournament(null);
    setFormTitle('');
    setFormGameTitle('');
    setFormGameId('');
    setFormDescription('');
    setFormRules('');
    setFormEntryFee(0);
    setFormPrizePool(0);
    setFormPrizeDesc('');
    setFormMaxParticipants(16);
    setFormBracketType('single_elimination');
    setFormParticipationMode('solo');
    setFormTeamSize(1);
    setFormStatus('draft');
    setFormStartTime(new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 16));
    setFormEndTime('');
    setFormFeatured(false);
    setIsFormModalOpen(true);
  };

  const openEditModal = (t: TournamentDetailItem) => {
    setEditingTournament(t);
    setFormTitle(t.title);
    setFormGameTitle(t.gameTitle);
    setFormGameId(t.gameId || '');
    setFormDescription(t.description || '');
    setFormRules(t.rules || '');
    setFormEntryFee(t.entryFee);
    setFormPrizePool(t.prizePool);
    setFormPrizeDesc(t.prizeDescription || '');
    setFormMaxParticipants(t.maxParticipants);
    setFormBracketType(t.bracketType);
    setFormParticipationMode(t.participationMode);
    setFormTeamSize(t.teamSize);
    setFormStatus(t.status);
    setFormStartTime(t.startTime ? new Date(t.startTime).toISOString().slice(0, 16) : '');
    setFormEndTime(t.endTime ? new Date(t.endTime).toISOString().slice(0, 16) : '');
    setFormFeatured(t.featured);
    setIsFormModalOpen(true);
  };

  const handleGameSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selectedId = e.target.value;
    setFormGameId(selectedId);
    const found = games.find((g) => g.id === selectedId);
    if (found) {
      setFormGameTitle(found.title);
    }
  };

  const handleSaveTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim() || !formGameTitle.trim() || !formStartTime) {
      showToast({ type: 'error', title: 'Validation Error', message: 'Title, Game, and Start Time are required.' });
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingTournament) {
        const res = await updateTournamentAdmin(editingTournament.id, {
          title: formTitle.trim(),
          gameTitle: formGameTitle.trim(),
          gameId: formGameId || null,
          description: formDescription.trim(),
          rules: formRules.trim(),
          entryFee: formEntryFee,
          prizePool: formPrizePool,
          prizeDescription: formPrizeDesc.trim(),
          maxParticipants: formMaxParticipants,
          bracketType: formBracketType,
          participationMode: formParticipationMode,
          teamSize: formParticipationMode === 'team' ? formTeamSize : 1,
          status: formStatus,
          startTime: new Date(formStartTime).toISOString(),
          endTime: formEndTime ? new Date(formEndTime).toISOString() : undefined,
          featured: formFeatured
        });

        if (!res.success) throw new Error(res.error);
        showToast({ type: 'success', title: 'Tournament Updated', message: `${formTitle} has been saved.` });
      } else {
        const res = await createTournamentAdmin({
          title: formTitle.trim(),
          gameTitle: formGameTitle.trim(),
          gameId: formGameId || null,
          description: formDescription.trim(),
          rules: formRules.trim(),
          entryFee: formEntryFee,
          prizePool: formPrizePool,
          prizeDescription: formPrizeDesc.trim(),
          maxParticipants: formMaxParticipants,
          bracketType: formBracketType,
          participationMode: formParticipationMode,
          teamSize: formParticipationMode === 'team' ? formTeamSize : 1,
          status: formStatus,
          startTime: new Date(formStartTime).toISOString(),
          endTime: formEndTime ? new Date(formEndTime).toISOString() : undefined,
          featured: formFeatured
        });

        if (!res.success) throw new Error(res.error);
        showToast({ type: 'success', title: 'Tournament Created', message: `${formTitle} created successfully.` });
      }

      setIsFormModalOpen(false);
      await loadData();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Save Failed', message: err.message || 'Operation failed' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const openDrawer = async (t: TournamentDetailItem) => {
    setActiveTournament(t);
    setActiveTab('matches');
    setIsDrawerLoading(true);
    try {
      const [matches, regs, standings] = await Promise.all([
        getTournamentMatches(t.id),
        getTournamentRegistrationsAdmin(t.id),
        getTournamentStandings(t.id)
      ]);
      setTournamentMatches(matches);
      setTournamentRegistrations(regs);
      setTournamentStandings(standings);
    } catch {
      showToast({ type: 'error', title: 'Drawer Error', message: 'Failed to load details.' });
    } finally {
      setIsDrawerLoading(false);
    }
  };

  const reloadDrawerData = async (tId: string) => {
    setIsDrawerLoading(true);
    try {
      const [matches, regs, standings] = await Promise.all([
        getTournamentMatches(tId),
        getTournamentRegistrationsAdmin(tId),
        getTournamentStandings(tId)
      ]);
      setTournamentMatches(matches);
      setTournamentRegistrations(regs);
      setTournamentStandings(standings);
    } finally {
      setIsDrawerLoading(false);
    }
  };

  const handleGenerateBracket = async () => {
    if (!activeTournament) return;
    setIsDrawerLoading(true);
    try {
      const res = await generateBracketAdmin(activeTournament.id);
      if (!res.success) throw new Error(res.error);
      showToast({ type: 'success', title: 'Bracket Generated', message: res.message || 'Single elimination bracket created.' });
      await reloadDrawerData(activeTournament.id);
      await loadData();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Bracket Generation Failed', message: err.message || 'Error creating bracket' });
    } finally {
      setIsDrawerLoading(false);
    }
  };

  const handleOpenScoreModal = (m: TournamentMatchItem) => {
    setScoringMatch(m);
    setScore1(m.score1 || 0);
    setScore2(m.score2 || 0);
    setScoreNotes(m.notes || '');
  };

  const handleSubmitScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scoringMatch || !activeTournament) return;

    if (score1 === score2) {
      showToast({ type: 'error', title: 'Tie Not Allowed', message: 'Single elimination matches must produce a definitive winner.' });
      return;
    }

    setIsScoringSubmitting(true);
    try {
      const res = await submitMatchResultAdmin(scoringMatch.id, score1, score2, scoreNotes);
      if (!res.success) throw new Error(res.error);
      showToast({ type: 'success', title: 'Score Submitted', message: res.message || 'Winner advanced to next round.' });
      setScoringMatch(null);
      await reloadDrawerData(activeTournament.id);
    } catch (err: any) {
      showToast({ type: 'error', title: 'Scoring Failed', message: err.message || 'Could not submit score.' });
    } finally {
      setIsScoringSubmitting(false);
    }
  };

  const handleStatusTransition = async (tournamentId: string, newStatus: TournamentDetailItem['status']) => {
    try {
      const res = await updateTournamentStatusAdmin(tournamentId, newStatus);
      if (!res.success) throw new Error(res.error);
      showToast({ type: 'success', title: 'Status Updated', message: `Tournament transition to ${newStatus}.` });
      setStatusConfirmTarget(null);
      await loadData();
      if (activeTournament && activeTournament.id === tournamentId) {
        setActiveTournament((prev) => prev ? { ...prev, status: newStatus } : null);
      }
    } catch (err: any) {
      showToast({ type: 'error', title: 'Transition Failed', message: err.message || 'Could not update status.' });
    }
  };

  const filteredTournaments = tournaments.filter((t) => {
    if (statusFilter === 'all') return true;
    return t.status === statusFilter;
  });

  const getStatusBadge = (status: TournamentDetailItem['status']) => {
    switch (status) {
      case 'registration_open':
        return <Badge variant="success">REGISTRATION OPEN</Badge>;
      case 'in_progress':
        return <Badge variant="warning">LIVE / IN PROGRESS</Badge>;
      case 'completed':
        return <Badge variant="muted">COMPLETED</Badge>;
      case 'cancelled':
        return <Badge variant="muted">CANCELLED</Badge>;
      case 'draft':
      default:
        return <Badge variant="purple">DRAFT</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
            ESPORTS OPERATIONS & BRACKET MANAGEMENT
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-foreground mt-0.5">
            Tournaments & Competitions
          </h1>
          <p className="text-xs text-foreground-subtle mt-1">
            Authoritative tournament lifecycle, deterministic single-elimination brackets, and official match scoring.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={loadData}
            disabled={isLoading}
            className="flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={openCreateModal}
            className="flex items-center gap-1.5 bg-brand-cyan hover:bg-brand-cyan-hover text-background font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            New Tournament
          </Button>
        </div>
      </div>

      {/* METRIC STRIP */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="p-4 bg-surface/50 border-border/60">
          <div className="text-[11px] font-mono uppercase text-foreground-subtle">Total Tournaments</div>
          <div className="text-2xl font-bold font-heading text-foreground mt-1">{tournaments.length}</div>
        </Card>
        <Card className="p-4 bg-surface/50 border-border/60">
          <div className="text-[11px] font-mono uppercase text-brand-cyan">Reg. Open</div>
          <div className="text-2xl font-bold font-heading text-brand-cyan mt-1">
            {tournaments.filter((t) => t.status === 'registration_open').length}
          </div>
        </Card>
        <Card className="p-4 bg-surface/50 border-border/60">
          <div className="text-[11px] font-mono uppercase text-brand-gold">In Progress</div>
          <div className="text-2xl font-bold font-heading text-brand-gold mt-1">
            {tournaments.filter((t) => t.status === 'in_progress').length}
          </div>
        </Card>
        <Card className="p-4 bg-surface/50 border-border/60">
          <div className="text-[11px] font-mono uppercase text-foreground-subtle">Completed</div>
          <div className="text-2xl font-bold font-heading text-foreground-subtle mt-1">
            {tournaments.filter((t) => t.status === 'completed').length}
          </div>
        </Card>
      </div>

      {/* STATUS TABS */}
      <div className="flex flex-wrap gap-2 border-b border-border/60 pb-3">
        {(['all', 'draft', 'registration_open', 'in_progress', 'completed', 'cancelled'] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 text-xs font-mono uppercase tracking-wider rounded-md transition-colors ${
              statusFilter === s
                ? 'bg-brand-cyan/20 text-brand-cyan border border-brand-cyan/40 font-semibold'
                : 'text-foreground-subtle hover:text-foreground hover:bg-surface'
            }`}
          >
            {s.replace('_', ' ')}
          </button>
        ))}
      </div>

      {/* TOURNAMENTS LIST */}
      {filteredTournaments.length === 0 ? (
        <Card className="p-12 text-center bg-surface/30 border-dashed border-border/80">
          <Trophy className="w-12 h-12 text-foreground-subtle/40 mx-auto mb-3" />
          <h3 className="text-base font-semibold font-heading text-foreground">
            No Tournaments Found
          </h3>
          <p className="text-xs text-foreground-subtle mt-1 max-w-md mx-auto">
            {tournaments.length === 0
              ? 'No esports tournaments have been created in the database yet. Click "New Tournament" to launch an event.'
              : `No tournaments match the selected status filter (${statusFilter}).`}
          </p>
          {tournaments.length === 0 && (
            <Button
              size="sm"
              onClick={openCreateModal}
              className="mt-4 bg-brand-cyan text-background font-semibold"
            >
              Create Tournament
            </Button>
          )}
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredTournaments.map((t) => (
            <Card
              key={t.id}
              className="p-5 bg-surface/40 hover:bg-surface/60 border-border/70 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-2 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {getStatusBadge(t.status)}
                  <Badge variant="cyan" className="text-[10px] font-mono">
                    {t.participationMode.toUpperCase()} ({t.participationMode === 'team' ? `${t.teamSize}v${t.teamSize}` : '1v1'})
                  </Badge>
                  {t.featured && (
                    <Badge variant="warning" className="text-[10px] font-mono">FEATURED</Badge>
                  )}
                  <span className="text-xs text-brand-cyan font-mono font-semibold ml-1">
                    {t.gameTitle}
                  </span>
                </div>

                <div>
                  <h3 className="text-lg font-bold font-heading text-foreground truncate">
                    {t.title}
                  </h3>
                  {t.description && (
                    <p className="text-xs text-foreground-subtle line-clamp-1 mt-0.5">
                      {t.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-foreground-subtle">
                  <div className="flex items-center gap-1.5 font-mono">
                    <Calendar className="w-3.5 h-3.5 text-brand-cyan" />
                    <span>{new Date(t.startTime).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono">
                    <Users className="w-3.5 h-3.5 text-brand-cyan" />
                    <span>
                      {t.currentParticipantsCount} / {t.maxParticipants} Registered
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-brand-gold">
                    <Award className="w-3.5 h-3.5" />
                    <span>
                      {t.entryFee === 0 ? 'Free Entry' : `₹${t.entryFee} Entry`} | {t.prizePool > 0 ? `₹${t.prizePool} Prize` : 'Bragging Rights'}
                    </span>
                  </div>
                </div>
              </div>

              {/* ACTIONS */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openDrawer(t)}
                  className="flex items-center gap-1 text-xs border-brand-cyan/40 hover:border-brand-cyan text-brand-cyan"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Manage Brackets
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openEditModal(t)}
                  className="flex items-center gap-1 text-xs"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  Edit
                </Button>

                {/* Status Transitions */}
                {t.status === 'draft' && (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => setStatusConfirmTarget({ id: t.id, status: 'registration_open' })}
                    className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white"
                  >
                    Open Reg
                  </Button>
                )}
                {t.status === 'registration_open' && (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => setStatusConfirmTarget({ id: t.id, status: 'in_progress' })}
                    className="text-xs bg-brand-gold hover:bg-brand-gold/90 text-background font-semibold"
                  >
                    Start Event
                  </Button>
                )}
                {t.status === 'in_progress' && (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => setStatusConfirmTarget({ id: t.id, status: 'completed' })}
                    className="text-xs bg-purple-600 hover:bg-purple-500 text-white"
                  >
                    Finish
                  </Button>
                )}
                {t.status !== 'cancelled' && t.status !== 'completed' && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setStatusConfirmTarget({ id: t.id, status: 'cancelled' })}
                    className="text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-950/30"
                  >
                    Cancel
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      {isFormModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto">
          <Card className="w-full max-w-2xl bg-surface border-border p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-border/60 pb-3 mb-5">
              <div className="flex items-center gap-2">
                <Trophy className="w-5 h-5 text-brand-cyan" />
                <h2 className="text-lg font-bold font-heading text-foreground">
                  {editingTournament ? 'Edit Tournament' : 'Create New Tournament'}
                </h2>
              </div>
              <button
                onClick={() => setIsFormModalOpen(false)}
                className="text-foreground-subtle hover:text-foreground text-sm font-mono"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveTournament} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-foreground-subtle uppercase">Tournament Title *</label>
                  <Input
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="e.g. Tekken 8 Steel City Clash"
                    className="mt-1 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground-subtle uppercase">Game Title *</label>
                  {games.length > 0 ? (
                    <select
                      value={formGameId}
                      onChange={handleGameSelect}
                      className="w-full mt-1 bg-surface-raised border border-border rounded-md px-3 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-brand-cyan"
                    >
                      <option value="">-- Select from lounge games or custom --</option>
                      {games.map((g) => (
                        <option key={g.id} value={g.id}>{g.title} ({g.platform})</option>
                      ))}
                    </select>
                  ) : (
                    <Input
                      required
                      value={formGameTitle}
                      onChange={(e) => setFormGameTitle(e.target.value)}
                      placeholder="e.g. EA FC 25 / Tekken 8"
                      className="mt-1 text-xs"
                    />
                  )}
                  {games.length > 0 && !formGameId && (
                    <Input
                      required
                      value={formGameTitle}
                      onChange={(e) => setFormGameTitle(e.target.value)}
                      placeholder="Custom Game Name"
                      className="mt-1 text-xs"
                    />
                  )}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-foreground-subtle uppercase">Description</label>
                <textarea
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Official lounge rules, match format summary, stage details..."
                  className="w-full mt-1 bg-surface-raised border border-border rounded-md p-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-brand-cyan"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs font-semibold text-foreground-subtle uppercase">Participation Mode</label>
                  <select
                    value={formParticipationMode}
                    onChange={(e) => setFormParticipationMode(e.target.value as any)}
                    className="w-full mt-1 bg-surface-raised border border-border rounded-md px-3 py-2 text-xs text-foreground"
                  >
                    <option value="solo">Solo (1v1)</option>
                    <option value="team">Team / Squad</option>
                  </select>
                </div>
                {formParticipationMode === 'team' && (
                  <div>
                    <label className="text-xs font-semibold text-foreground-subtle uppercase">Team Size</label>
                    <Input
                      type="number"
                      min={2}
                      max={8}
                      value={formTeamSize}
                      onChange={(e) => setFormTeamSize(parseInt(e.target.value, 10) || 2)}
                      className="mt-1 text-xs"
                    />
                  </div>
                )}
                <div>
                  <label className="text-xs font-semibold text-foreground-subtle uppercase">Max Participants</label>
                  <select
                    value={formMaxParticipants}
                    onChange={(e) => setFormMaxParticipants(parseInt(e.target.value, 10))}
                    className="w-full mt-1 bg-surface-raised border border-border rounded-md px-3 py-2 text-xs text-foreground"
                  >
                    <option value={4}>4 Slots</option>
                    <option value={8}>8 Slots</option>
                    <option value={16}>16 Slots</option>
                    <option value={32}>32 Slots</option>
                    <option value={64}>64 Slots</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground-subtle uppercase">Bracket Format</label>
                  <select
                    value={formBracketType}
                    onChange={(e) => setFormBracketType(e.target.value)}
                    className="w-full mt-1 bg-surface-raised border border-border rounded-md px-3 py-2 text-xs text-foreground"
                  >
                    <option value="single_elimination">Single Elimination</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs font-semibold text-foreground-subtle uppercase">Entry Fee (₹)</label>
                  <Input
                    type="number"
                    min={0}
                    value={formEntryFee}
                    onChange={(e) => setFormEntryFee(parseInt(e.target.value, 10) || 0)}
                    placeholder="0 = Free"
                    className="mt-1 text-xs"
                  />
                  <span className="text-[10px] text-foreground-subtle">0 for free admission</span>
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground-subtle uppercase">Prize Pool (₹)</label>
                  <Input
                    type="number"
                    min={0}
                    value={formPrizePool}
                    onChange={(e) => setFormPrizePool(parseInt(e.target.value, 10) || 0)}
                    className="mt-1 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground-subtle uppercase">Prize Description</label>
                  <Input
                    value={formPrizeDesc}
                    onChange={(e) => setFormPrizeDesc(e.target.value)}
                    placeholder="e.g. 1st: Trophy + ₹3000"
                    className="mt-1 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-foreground-subtle uppercase">Start Time *</label>
                  <Input
                    type="datetime-local"
                    required
                    value={formStartTime}
                    onChange={(e) => setFormStartTime(e.target.value)}
                    className="mt-1 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground-subtle uppercase">Initial Status</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as any)}
                    className="w-full mt-1 bg-surface-raised border border-border rounded-md px-3 py-2 text-xs text-foreground"
                  >
                    <option value="draft">Draft (Private)</option>
                    <option value="registration_open">Registration Open (Public)</option>
                    <option value="in_progress">In Progress</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-foreground-subtle uppercase">Official Rules & Terms</label>
                <textarea
                  rows={2}
                  value={formRules}
                  onChange={(e) => setFormRules(e.target.value)}
                  placeholder="Fair play rules, disqualification policy, controller specifications..."
                  className="w-full mt-1 bg-surface-raised border border-border rounded-md p-2.5 text-xs text-foreground"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="featuredCheck"
                  checked={formFeatured}
                  onChange={(e) => setFormFeatured(e.target.checked)}
                  className="rounded border-border text-brand-cyan focus:ring-brand-cyan"
                />
                <label htmlFor="featuredCheck" className="text-xs text-foreground">
                  Feature this tournament on homepage and top of listings
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-border/60">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsFormModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isSubmitting}
                  className="bg-brand-cyan text-background font-semibold"
                >
                  {isSubmitting ? 'Saving...' : editingTournament ? 'Save Changes' : 'Create Tournament'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* OPERATIONS / BRACKET MANAGEMENT DRAWER */}
      {activeTournament && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/80 backdrop-blur-sm p-0">
          <div className="w-full max-w-4xl h-full bg-surface border-l border-border flex flex-col overflow-hidden shadow-2xl">
            {/* DRAWER HEADER */}
            <div className="p-6 border-b border-border/70 flex items-center justify-between bg-surface/90">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant="cyan" className="text-[10px] font-mono">
                    {activeTournament.gameTitle}
                  </Badge>
                  {getStatusBadge(activeTournament.status)}
                </div>
                <h2 className="text-xl font-bold font-heading text-foreground">
                  {activeTournament.title}
                </h2>
                <div className="text-xs text-foreground-subtle flex items-center gap-3 font-mono">
                  <span>Capacity: {activeTournament.currentParticipantsCount}/{activeTournament.maxParticipants}</span>
                  <span>Format: {activeTournament.bracketType}</span>
                </div>
              </div>
              <button
                onClick={() => setActiveTournament(null)}
                className="text-foreground-subtle hover:text-foreground text-sm font-mono p-2"
              >
                ✕ Close
              </button>
            </div>

            {/* DRAWER TABS & ACTIONS */}
            <div className="px-6 py-3 border-b border-border/60 flex items-center justify-between gap-4 bg-surface-raised/40">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveTab('matches')}
                  className={`px-3 py-1.5 text-xs font-mono uppercase tracking-wider rounded transition-colors ${
                    activeTab === 'matches'
                      ? 'bg-brand-cyan/20 text-brand-cyan font-bold border border-brand-cyan/40'
                      : 'text-foreground-subtle hover:text-foreground'
                  }`}
                >
                  Matches & Bracket ({tournamentMatches.length})
                </button>
                <button
                  onClick={() => setActiveTab('registrations')}
                  className={`px-3 py-1.5 text-xs font-mono uppercase tracking-wider rounded transition-colors ${
                    activeTab === 'registrations'
                      ? 'bg-brand-cyan/20 text-brand-cyan font-bold border border-brand-cyan/40'
                      : 'text-foreground-subtle hover:text-foreground'
                  }`}
                >
                  Registrations ({tournamentRegistrations.length})
                </button>
                <button
                  onClick={() => setActiveTab('standings')}
                  className={`px-3 py-1.5 text-xs font-mono uppercase tracking-wider rounded transition-colors ${
                    activeTab === 'standings'
                      ? 'bg-brand-cyan/20 text-brand-cyan font-bold border border-brand-cyan/40'
                      : 'text-foreground-subtle hover:text-foreground'
                  }`}
                >
                  Standings ({tournamentStandings.length})
                </button>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => reloadDrawerData(activeTournament.id)}
                  disabled={isDrawerLoading}
                  className="text-xs"
                >
                  <RefreshCw className={`w-3 h-3 ${isDrawerLoading ? 'animate-spin' : ''}`} />
                </Button>
                {tournamentMatches.length === 0 && (
                  <Button
                    size="sm"
                    onClick={handleGenerateBracket}
                    disabled={isDrawerLoading}
                    className="text-xs bg-brand-cyan text-background font-semibold"
                  >
                    Generate Single Elimination Bracket
                  </Button>
                )}
              </div>
            </div>

            {/* DRAWER CONTENT BODY */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {isDrawerLoading ? (
                <div className="py-20 text-center text-xs text-foreground-subtle font-mono">
                  <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-brand-cyan" />
                  Loading tournament operations data...
                </div>
              ) : activeTab === 'matches' ? (
                <div>
                  {tournamentMatches.length === 0 ? (
                    <Card className="p-8 text-center bg-surface-raised/30 border-dashed border-border/80">
                      <Layers className="w-10 h-10 text-foreground-subtle/40 mx-auto mb-2" />
                      <h4 className="text-sm font-semibold font-heading text-foreground">
                        Bracket Not Yet Seeded
                      </h4>
                      <p className="text-xs text-foreground-subtle mt-1 max-w-sm mx-auto">
                        Once registrations are locked, generate the bracket to populate matches and advance winners.
                      </p>
                      <Button
                        size="sm"
                        onClick={handleGenerateBracket}
                        className="mt-4 bg-brand-cyan text-background font-semibold"
                      >
                        Generate Bracket Now
                      </Button>
                    </Card>
                  ) : (
                    <div className="space-y-4">
                      {/* Group matches by round */}
                      {Array.from(new Set(tournamentMatches.map((m) => m.round))).sort().map((rnd) => {
                        const roundMatches = tournamentMatches.filter((m) => m.round === rnd);
                        return (
                          <div key={rnd} className="space-y-2">
                            <div className="text-xs font-mono uppercase font-bold text-brand-cyan tracking-wider flex items-center gap-2">
                              <span>Round {rnd}</span>
                              <div className="h-px flex-1 bg-border/60" />
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {roundMatches.map((m) => (
                                <Card
                                  key={m.id}
                                  className="p-3.5 bg-surface-raised/40 border-border/80 flex flex-col justify-between space-y-3"
                                >
                                  <div className="flex items-center justify-between text-[11px] font-mono text-foreground-subtle">
                                    <span>Match #{m.matchNumber} (Pos {m.bracketPosition})</span>
                                    <Badge
                                      variant={m.status === 'completed' ? 'success' : m.status === 'bye' ? 'cyan' : 'warning'}
                                      className="text-[9px]"
                                    >
                                      {m.status.toUpperCase()}
                                    </Badge>
                                  </div>

                                  <div className="space-y-1.5 text-xs">
                                    {/* Participant 1 */}
                                    <div className={`p-2 rounded flex items-center justify-between ${
                                      m.winnerParticipantId === m.participant1Id && m.participant1Id
                                        ? 'bg-emerald-950/40 border border-emerald-500/40 font-bold text-emerald-300'
                                        : 'bg-background/40'
                                    }`}>
                                      <span className="truncate">
                                        {m.team1Name || m.participant1Name || 'TBD (Pending Previous Round)'}
                                      </span>
                                      <span className="font-mono font-bold text-brand-gold ml-2">{m.score1}</span>
                                    </div>
                                    {/* Participant 2 */}
                                    <div className={`p-2 rounded flex items-center justify-between ${
                                      m.winnerParticipantId === m.participant2Id && m.participant2Id
                                        ? 'bg-emerald-950/40 border border-emerald-500/40 font-bold text-emerald-300'
                                        : 'bg-background/40'
                                    }`}>
                                      <span className="truncate">
                                        {m.team2Name || m.participant2Name || (m.status === 'bye' ? 'BYE (Automatic Advance)' : 'TBD (Pending Previous Round)')}
                                      </span>
                                      <span className="font-mono font-bold text-brand-gold ml-2">{m.score2}</span>
                                    </div>
                                  </div>

                                  {m.status !== 'bye' && (
                                    <div className="flex items-center justify-between pt-1 border-t border-border/40">
                                      <span className="text-[10px] text-foreground-subtle font-mono">
                                        {m.winnerName ? `Winner: ${m.winnerName}` : 'Unplayed'}
                                      </span>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => handleOpenScoreModal(m)}
                                        className="text-[11px] h-7 px-2 border-brand-cyan/30 text-brand-cyan"
                                      >
                                        {m.status === 'completed' ? 'Edit Result' : 'Enter Score'}
                                      </Button>
                                    </div>
                                  )}
                                </Card>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : activeTab === 'registrations' ? (
                <div>
                  {tournamentRegistrations.length === 0 ? (
                    <Card className="p-8 text-center bg-surface-raised/30 border-dashed border-border/80">
                      <Users className="w-10 h-10 text-foreground-subtle/40 mx-auto mb-2" />
                      <h4 className="text-sm font-semibold font-heading text-foreground">
                        No Registrations Recorded
                      </h4>
                      <p className="text-xs text-foreground-subtle mt-1">
                        When lounge customers register online or via staff desk, their details will appear here.
                      </p>
                    </Card>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-surface-raised text-foreground-subtle font-mono uppercase text-[10px]">
                          <tr>
                            <th className="p-2.5">Participant / Gamer Tag</th>
                            <th className="p-2.5">Team</th>
                            <th className="p-2.5">Phone</th>
                            <th className="p-2.5">Status</th>
                            <th className="p-2.5">Payment</th>
                            <th className="p-2.5">Registered At</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                          {tournamentRegistrations.map((reg) => (
                            <tr key={reg.id} className="hover:bg-surface-raised/30">
                              <td className="p-2.5 font-bold text-foreground">
                                {reg.profile?.gamer_tag || reg.profile?.full_name || 'Guest Player'}
                              </td>
                              <td className="p-2.5 text-foreground-subtle">
                                {reg.team?.name || '— Solo —'}
                              </td>
                              <td className="p-2.5 font-mono text-foreground-subtle">
                                {reg.profile?.phone_number || '—'}
                              </td>
                              <td className="p-2.5">
                                <Badge variant={reg.status === 'confirmed' ? 'success' : 'muted'} className="text-[9px]">
                                  {reg.status}
                                </Badge>
                              </td>
                              <td className="p-2.5">
                                <Badge variant={reg.payment_status === 'paid' ? 'success' : 'warning'} className="text-[9px]">
                                  {reg.payment_status === 'paid' ? 'Paid' : 'Front Desk / Pending'}
                                </Badge>
                              </td>
                              <td className="p-2.5 font-mono text-foreground-subtle text-[10px]">
                                {new Date(reg.registered_at).toLocaleString('en-IN')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : (
                /* STANDINGS TAB */
                <div>
                  {tournamentStandings.length === 0 ? (
                    <Card className="p-8 text-center bg-surface-raised/30 border-dashed border-border/80">
                      <Award className="w-10 h-10 text-foreground-subtle/40 mx-auto mb-2" />
                      <h4 className="text-sm font-semibold font-heading text-foreground">
                        Standings Empty
                      </h4>
                      <p className="text-xs text-foreground-subtle mt-1">
                        Official standings are derived automatically as matches complete.
                      </p>
                    </Card>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-surface-raised text-foreground-subtle font-mono uppercase text-[10px]">
                          <tr>
                            <th className="p-2.5">Rank</th>
                            <th className="p-2.5">Competitor</th>
                            <th className="p-2.5">Played</th>
                            <th className="p-2.5">W - L - D</th>
                            <th className="p-2.5">Points</th>
                            <th className="p-2.5">Diff</th>
                            <th className="p-2.5">Prize</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                          {tournamentStandings.map((s) => (
                            <tr key={s.id} className="hover:bg-surface-raised/30 font-mono">
                              <td className="p-2.5 font-bold text-brand-gold">#{s.rank}</td>
                              <td className="p-2.5 font-sans font-semibold text-foreground">
                                {s.participantName} {s.teamName && `(${s.teamName})`}
                              </td>
                              <td className="p-2.5 text-foreground-subtle">{s.matchesPlayed}</td>
                              <td className="p-2.5 text-foreground-subtle">{s.wins} - {s.losses} - {s.draws}</td>
                              <td className="p-2.5 font-bold text-brand-cyan">{s.points}</td>
                              <td className="p-2.5 text-foreground-subtle">{s.scoreDifferential > 0 ? `+${s.scoreDifferential}` : s.scoreDifferential}</td>
                              <td className="p-2.5 text-brand-gold font-sans">{s.prizeAwarded || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SCORE SUBMISSION MODAL */}
      {scoringMatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <Card className="w-full max-w-md bg-surface border-border p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border/60 pb-3 mb-4">
              <h3 className="text-base font-bold font-heading text-foreground">
                Enter Official Match Result
              </h3>
              <button
                onClick={() => setScoringMatch(null)}
                className="text-foreground-subtle hover:text-foreground text-xs font-mono"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitScore} className="space-y-4">
              <p className="text-xs text-foreground-subtle">
                Match #{scoringMatch.matchNumber} (Round {scoringMatch.round}). Advancing winner requires non-tied score.
              </p>

              <div className="space-y-3 bg-surface-raised/50 p-4 rounded-lg border border-border/60">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-xs font-bold text-foreground truncate">
                    {scoringMatch.team1Name || scoringMatch.participant1Name || 'Participant 1'}
                  </span>
                  <Input
                    type="number"
                    min={0}
                    value={score1}
                    onChange={(e) => setScore1(parseInt(e.target.value, 10) || 0)}
                    className="w-20 text-center font-mono font-bold text-sm"
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-xs font-bold text-foreground truncate">
                    {scoringMatch.team2Name || scoringMatch.participant2Name || 'Participant 2'}
                  </span>
                  <Input
                    type="number"
                    min={0}
                    value={score2}
                    onChange={(e) => setScore2(parseInt(e.target.value, 10) || 0)}
                    className="w-20 text-center font-mono font-bold text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-foreground-subtle uppercase">Official Match Notes</label>
                <Input
                  value={scoreNotes}
                  onChange={(e) => setScoreNotes(e.target.value)}
                  placeholder="e.g. 2-1 Overtime, Bay #3"
                  className="mt-1 text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-border/60">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setScoringMatch(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isScoringSubmitting}
                  className="bg-brand-cyan text-background font-semibold"
                >
                  {isScoringSubmitting ? 'Submitting...' : 'Confirm & Advance'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* STATUS TRANSITION CONFIRMATION MODAL */}
      {statusConfirmTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <Card className="w-full max-w-sm bg-surface border-border p-5 shadow-2xl">
            <div className="flex items-center gap-2 text-brand-gold mb-2">
              <AlertCircle className="w-5 h-5" />
              <h4 className="text-sm font-bold font-heading text-foreground">Confirm Status Change</h4>
            </div>
            <p className="text-xs text-foreground-subtle">
              Are you sure you want to transition this tournament to <strong className="text-brand-cyan uppercase">{statusConfirmTarget.status}</strong>?
            </p>
            <div className="flex items-center justify-end gap-2 mt-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setStatusConfirmTarget(null)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                className="bg-brand-cyan text-background font-semibold"
                onClick={() => handleStatusTransition(statusConfirmTarget.id, statusConfirmTarget.status)}
              >
                Confirm
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
};
