import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Gamepad2,
  Plus,
  Edit,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  RefreshCw,
  Upload,
  Image as ImageIcon,
  Users,
  Search,
  X
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Textarea } from '../../components/ui/Textarea';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../hooks/useAuth';
import {
  fetchAdminGames,
  createAdminGame,
  updateAdminGame,
  archiveAdminGame,
  toggleGameAvailability,
  toggleGamePublish,
  uploadGameCoverArtwork,
  type CreateGamePayload
} from '../../services/adminService';
import type { GameItem } from '../../config/arenaosData';

export const AdminGamesPage: React.FC = () => {
  const { role, isAdmin } = useAuth();
  const isAuthorized = isAdmin || role === 'manager' || role === 'admin' || role === 'owner';

  const [games, setGames] = useState<GameItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [platformFilter, setPlatformFilter] = useState<'all' | 'ps5' | 'ps4' | 'wheel'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'available' | 'unavailable' | 'published' | 'draft'>('all');

  // Modal State for Add / Edit
  const [isUpsertModalOpen, setIsUpsertModalOpen] = useState<boolean>(false);
  const [editingGame, setEditingGame] = useState<GameItem | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [formErrors, setFormErrors] = useState<string[]>([]);

  // Form Fields
  const [formTitle, setFormTitle] = useState<string>('');
  const [formSlug, setFormSlug] = useState<string>('');
  const [formPlatform, setFormPlatform] = useState<string>('PS5');
  const [formGenre, setFormGenre] = useState<string>('Competitive Fighter');
  const [formTag, setFormTag] = useState<string>('1v1 Fighting');
  const [formPlayers, setFormPlayers] = useState<string>('1-2 Players');
  const [formDescription, setFormDescription] = useState<string>('');
  const [formCoverUrl, setFormCoverUrl] = useState<string>('');
  const [formStoragePath, setFormStoragePath] = useState<string>('');
  const [formFeatured, setFormFeatured] = useState<boolean>(false);
  const [formIsActive, setFormIsActive] = useState<boolean>(true);
  const [formIsAvailable, setFormIsAvailable] = useState<boolean>(true);

  // Image Uploading State
  const [isUploadingImage, setIsUploadingImage] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Archive Confirmation Modal State
  const [archiveTargetGame, setArchiveTargetGame] = useState<GameItem | null>(null);
  const [isArchiving, setIsArchiving] = useState<boolean>(false);

  const loadGames = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await fetchAdminGames();
      setGames(data);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to load games from database.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    fetchAdminGames().then((data) => {
      if (isMounted) {
        setGames(data);
        setIsLoading(false);
      }
    }).catch((err: any) => {
      if (isMounted) {
        setErrorMessage(err?.message || 'Failed to load games.');
        setIsLoading(false);
      }
    });

    return () => {
      isMounted = false;
    };
  }, []);

  const openCreateModal = () => {
    setEditingGame(null);
    setFormTitle('');
    setFormSlug('');
    setFormPlatform('PS5');
    setFormGenre('Competitive Fighter');
    setFormTag('1v1 Fighting');
    setFormPlayers('1-2 Players');
    setFormDescription('');
    setFormCoverUrl('');
    setFormStoragePath('');
    setFormFeatured(false);
    setFormIsActive(true);
    setFormIsAvailable(true);
    setFormErrors([]);
    setUploadError(null);
    setIsUpsertModalOpen(true);
  };

  const openEditModal = (game: GameItem) => {
    setEditingGame(game);
    setFormTitle(game.title);
    setFormSlug(game.slug || '');
    setFormPlatform(game.platform);
    setFormGenre(game.genre);
    setFormTag(game.tag || game.genre);
    setFormPlayers(game.players || '1-2 Players');
    setFormDescription(game.description || '');
    setFormCoverUrl(game.coverImageUrl || '');
    setFormStoragePath(game.storagePath || '');
    setFormFeatured(Boolean(game.featured));
    setFormIsActive(game.isActive !== undefined ? Boolean(game.isActive) : true);
    setFormIsAvailable(game.isAvailable !== undefined ? Boolean(game.isAvailable) : true);
    setFormErrors([]);
    setUploadError(null);
    setIsUpsertModalOpen(true);
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError(null);
    setIsUploadingImage(true);
    const slug = formSlug || formTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'game';

    const res = await uploadGameCoverArtwork(file, slug);
    if (!res.success) {
      setUploadError(res.error || 'Failed to upload artwork.');
    } else {
      if (res.publicUrl) setFormCoverUrl(res.publicUrl);
      if (res.storagePath) setFormStoragePath(res.storagePath);
    }
    setIsUploadingImage(false);
  };

  const handleSaveGame = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: string[] = [];

    if (!formTitle.trim() || formTitle.trim().length < 2) {
      errors.push('Game title must be at least 2 characters.');
    }
    if (!formGenre.trim()) {
      errors.push('Game genre is required.');
    }
    if (!['PS5', 'PS4', 'PS5 / PS4', 'PS5 (Steering Wheel)'].includes(formPlatform)) {
      errors.push('Invalid platform selected.');
    }

    if (errors.length > 0) {
      setFormErrors(errors);
      return;
    }

    setIsSubmitting(true);
    setFormErrors([]);

    const payload: CreateGamePayload = {
      title: formTitle.trim(),
      slug: formSlug.trim() || undefined,
      platform: formPlatform,
      genre: formGenre.trim(),
      tag: formTag.trim(),
      players: formPlayers.trim() || '1-2 Players',
      description: formDescription.trim(),
      coverImageUrl: formCoverUrl.trim() || undefined,
      storagePath: formStoragePath || undefined,
      featured: formFeatured,
      isActive: formIsActive,
      isAvailable: formIsAvailable
    };

    if (editingGame) {
      const res = await updateAdminGame(editingGame.id, payload);
      if (!res.success) {
        setFormErrors([res.error || 'Failed to update game.']);
        setIsSubmitting(false);
        return;
      }
    } else {
      const res = await createAdminGame(payload);
      if (!res.success) {
        setFormErrors([res.error || 'Failed to create game.']);
        setIsSubmitting(false);
        return;
      }
    }

    setIsSubmitting(false);
    setIsUpsertModalOpen(false);
    loadGames();
  };

  const handleToggleAvailability = async (game: GameItem) => {
    const newStatus = !(game.isAvailable !== false);
    // Optimistic UI update
    setGames((prev) =>
      prev.map((g) => (g.id === game.id ? { ...g, isAvailable: newStatus } : g))
    );
    await toggleGameAvailability(game.id, newStatus);
  };

  const handleTogglePublish = async (game: GameItem) => {
    const newActive = !(game.isActive !== false);
    // Optimistic UI update
    setGames((prev) =>
      prev.map((g) => (g.id === game.id ? { ...g, isActive: newActive } : g))
    );
    await toggleGamePublish(game.id, newActive);
  };

  const handleConfirmArchive = async () => {
    if (!archiveTargetGame) return;
    setIsArchiving(true);
    await archiveAdminGame(archiveTargetGame.id);
    setIsArchiving(false);
    setArchiveTargetGame(null);
    loadGames();
  };

  // Filtered games
  const filteredGames = useMemo(() => {
    return games.filter((g) => {
      const matchesSearch =
        searchQuery.trim() === '' ||
        g.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        g.genre.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (g.tag && g.tag.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesPlatform =
        platformFilter === 'all' ||
        (platformFilter === 'ps5' && (g.platform.includes('PS5') || g.platform === 'PS5')) ||
        (platformFilter === 'ps4' && (g.platform.includes('PS4') || g.platform === 'PS4')) ||
        (platformFilter === 'wheel' && g.platform.toLowerCase().includes('steering'));

      const isAvail = g.isAvailable !== false;
      const isPub = g.isActive !== false;

      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'available' && isAvail) ||
        (statusFilter === 'unavailable' && !isAvail) ||
        (statusFilter === 'published' && isPub) ||
        (statusFilter === 'draft' && !isPub);

      return matchesSearch && matchesPlatform && matchesStatus;
    });
  }, [games, searchQuery, platformFilter, statusFilter]);

  // Statistics
  const totalCount = games.length;
  const availableCount = games.filter((g) => g.isAvailable !== false).length;
  const ps5Count = games.filter((g) => g.platform.includes('PS5')).length;
  const ps4Count = games.filter((g) => g.platform.includes('PS4')).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
              LOUNGE ENTERTAINMENT CATALOG
            </span>
            <Badge variant="cyan" className="font-mono text-[9px] py-0">
              Database-Backed
            </Badge>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-foreground mt-0.5">
            Games & Experiences Management
          </h1>
          <p className="text-xs text-foreground-subtle mt-1 max-w-xl">
            Configure lounge game titles, upload cover artwork to storage, toggle availability, and set platform compatibility.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={loadGames}
            disabled={isLoading}
            className="text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>

          {isAuthorized && (
            <Button
              variant="primary"
              size="sm"
              onClick={openCreateModal}
              className="text-xs gap-1.5 font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add New Game</span>
            </Button>
          )}
        </div>
      </div>

      {/* KPI Overview Summary Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card variant="interactive" className="p-4 space-y-1">
          <div className="text-[11px] font-mono uppercase text-foreground-subtle">Total Registered</div>
          <div className="text-2xl font-bold font-mono text-foreground">{totalCount}</div>
          <div className="text-[10px] text-foreground-subtle">In catalog database</div>
        </Card>

        <Card variant="interactive" className="p-4 space-y-1">
          <div className="text-[11px] font-mono uppercase text-foreground-subtle">Available to Play</div>
          <div className="text-2xl font-bold font-mono text-status-success">{availableCount}</div>
          <div className="text-[10px] text-foreground-subtle">{totalCount - availableCount} under maintenance</div>
        </Card>

        <Card variant="interactive" className="p-4 space-y-1">
          <div className="text-[11px] font-mono uppercase text-foreground-subtle">PlayStation 5</div>
          <div className="text-2xl font-bold font-mono text-brand-primary">{ps5Count}</div>
          <div className="text-[10px] text-foreground-subtle">Next-Gen Ultra 4K titles</div>
        </Card>

        <Card variant="interactive" className="p-4 space-y-1">
          <div className="text-[11px] font-mono uppercase text-foreground-subtle">PlayStation 4</div>
          <div className="text-2xl font-bold font-mono text-brand-cyan">{ps4Count}</div>
          <div className="text-[10px] text-foreground-subtle">Compatible console titles</div>
        </Card>
      </div>

      {/* Physical Station Availability Note */}
      <div className="p-3.5 rounded-xl bg-surface border border-border/60 flex items-start gap-2.5 text-xs text-foreground-subtle">
        <AlertTriangle className="w-4 h-4 text-brand-cyan shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-foreground">Physical Station Inventory Separation: </span>
          The game catalog represents supported software titles in the lounge. Physical bays are allocated dynamically at check-in. Marking a game available denotes title readiness, not an exclusive hardware bay reservation.
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <Card variant="interactive" className="p-4 bg-surface/80">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          {/* Search */}
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-foreground-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by title, genre, or mode..."
              className="pl-9 text-xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-foreground-subtle hover:text-foreground"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Platform Filter Buttons */}
          <div className="md:col-span-4 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            {[
              { id: 'all', label: `All (${games.length})` },
              { id: 'ps5', label: 'PS5' },
              { id: 'ps4', label: 'PS4' },
              { id: 'wheel', label: 'Cockpit' }
            ].map((p) => (
              <Button
                key={p.id}
                variant={platformFilter === p.id ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setPlatformFilter(p.id as any)}
                className="text-xs py-1 px-3 shrink-0"
              >
                {p.label}
              </Button>
            ))}
          </div>

          {/* Status Filter Dropdown */}
          <div className="md:col-span-3">
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="text-xs"
            >
              <option value="all">All Statuses</option>
              <option value="available">Available in Lounge</option>
              <option value="unavailable">Under Maintenance / Hold</option>
              <option value="published">Published Online</option>
              <option value="draft">Draft / Unpublished</option>
            </Select>
          </div>
        </div>
      </Card>

      {/* Error Message */}
      {errorMessage && (
        <div className="p-4 rounded-xl bg-status-error/10 border border-status-error/30 flex items-center justify-between text-xs text-status-error">
          <span>{errorMessage}</span>
          <Button variant="outline" size="sm" onClick={loadGames} className="text-xs">
            Retry
          </Button>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading && (
        <div className="py-12 text-center space-y-3">
          <RefreshCw className="w-6 h-6 animate-spin text-brand-cyan mx-auto" />
          <p className="text-xs text-foreground-subtle font-mono">Loading games catalogue from database...</p>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && filteredGames.length === 0 && (
        <div className="py-12 text-center p-8 rounded-xl bg-surface border border-border/60 space-y-3">
          <Gamepad2 className="w-8 h-8 text-foreground-subtle mx-auto opacity-50" />
          <h4 className="text-sm font-bold text-foreground">No Games Found</h4>
          <p className="text-xs text-foreground-subtle max-w-sm mx-auto">
            No games match your search query or filter selection.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSearchQuery('');
              setPlatformFilter('all');
              setStatusFilter('all');
            }}
            className="text-xs mt-2"
          >
            Clear Filters
          </Button>
        </div>
      )}

      {/* Games Management Grid */}
      {!isLoading && filteredGames.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredGames.map((game) => (
            <Card key={game.id} variant="interactive" className="p-5 flex flex-col justify-between space-y-3">
              <div className="space-y-3">
                {/* Header row */}
                <div className="flex items-start justify-between gap-2 border-b border-border/40 pb-2.5">
                  <div>
                    <h4 className="text-sm font-bold text-foreground line-clamp-1">{game.title}</h4>
                    <div className="text-[11px] font-mono text-brand-cyan">{game.genre}</div>
                  </div>
                  <Badge variant="blue" className="text-[10px] font-mono shrink-0">
                    {game.platform}
                  </Badge>
                </div>

                {/* Cover Preview Container */}
                <div className="w-full h-32 rounded-lg bg-surface-subtle border border-border/40 overflow-hidden relative flex items-center justify-center">
                  {game.coverImageUrl ? (
                    <img
                      src={game.coverImageUrl}
                      alt={game.title}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="text-center p-3 text-foreground-subtle">
                      <ImageIcon className="w-8 h-8 mx-auto opacity-40 mb-1" />
                      <span className="text-[10px] font-mono">No cover art uploaded</span>
                    </div>
                  )}

                  {/* Badges on cover preview */}
                  <div className="absolute top-2 left-2 flex items-center gap-1">
                    {game.featured && (
                      <Badge variant="warning" className="text-[9px] py-0 font-mono">
                        FEATURED
                      </Badge>
                    )}
                  </div>

                  <div className="absolute bottom-2 left-2 flex items-center gap-1">
                    <span
                      className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded shadow ${
                        game.isAvailable !== false
                          ? 'bg-status-success/90 text-white'
                          : 'bg-status-warning/90 text-black'
                      }`}
                    >
                      {game.isAvailable !== false ? 'AVAILABLE' : 'UNAVAILABLE'}
                    </span>
                    <span
                      className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded shadow ${
                        game.isActive !== false
                          ? 'bg-brand-cyan/90 text-black'
                          : 'bg-foreground-subtle/90 text-white'
                      }`}
                    >
                      {game.isActive !== false ? 'PUBLISHED' : 'DRAFT'}
                    </span>
                  </div>
                </div>

                {/* Description */}
                <p className="text-xs text-foreground-subtle leading-relaxed line-clamp-2">
                  {game.description || `${game.tag} console title available for lounge booking.`}
                </p>

                {/* Meta details */}
                <div className="flex items-center justify-between text-xs text-foreground-subtle pt-1 font-mono">
                  <span className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-brand-cyan" />
                    <span>{game.players || '1-2 Players'}</span>
                  </span>
                  <span className="text-[10px] text-foreground-subtle">
                    Tag: {game.tag || game.genre}
                  </span>
                </div>
              </div>

              {/* Action Controls for Authorized Staff */}
              <div className="pt-3 border-t border-border/40 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {/* Availability Toggle */}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleToggleAvailability(game)}
                    title={game.isAvailable !== false ? 'Mark as Unavailable' : 'Mark as Available'}
                    className={`text-xs p-1.5 h-7 ${
                      game.isAvailable !== false
                        ? 'text-status-success hover:bg-status-success/10'
                        : 'text-status-warning hover:bg-status-warning/10'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </Button>

                  {/* Publish Toggle */}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleTogglePublish(game)}
                    title={game.isActive !== false ? 'Unpublish from Public Site' : 'Publish to Public Site'}
                    className={`text-xs p-1.5 h-7 ${
                      game.isActive !== false
                        ? 'text-brand-cyan hover:bg-brand-cyan/10'
                        : 'text-foreground-subtle hover:bg-surface-subtle'
                    }`}
                  >
                    {game.isActive !== false ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </Button>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openEditModal(game)}
                    className="text-xs gap-1 py-1 h-7"
                  >
                    <Edit className="w-3 h-3" />
                    <span>Edit</span>
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setArchiveTargetGame(game)}
                    className="text-xs p-1.5 h-7 text-status-error hover:bg-status-error/10 hover:border-status-error/30"
                    title="Soft Archive Game"
                  >
                    <Trash2 className="w-3 h-3" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Add / Edit Game Modal */}
      {isUpsertModalOpen && (
        <Modal
          isOpen={isUpsertModalOpen}
          onClose={() => setIsUpsertModalOpen(false)}
          title={editingGame ? 'Edit Game Metadata' : 'Add New Game Title'}
          size="lg"
        >
          <form onSubmit={handleSaveGame} className="space-y-4 text-xs">
            {formErrors.length > 0 && (
              <div className="p-3 rounded-lg bg-status-error/10 border border-status-error/30 text-status-error space-y-1">
                {formErrors.map((err, i) => (
                  <p key={i}>• {err}</p>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Title */}
              <div className="space-y-1">
                <label className="font-semibold text-foreground">
                  Game Title <span className="text-status-error">*</span>
                </label>
                <Input
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. EA Sports FC 25"
                  required
                />
              </div>

              {/* Slug */}
              <div className="space-y-1">
                <label className="font-semibold text-foreground">
                  URL Slug <span className="text-foreground-subtle font-normal">(auto-generated if empty)</span>
                </label>
                <Input
                  value={formSlug}
                  onChange={(e) => setFormSlug(e.target.value)}
                  placeholder="e.g. ea-sports-fc-25"
                />
              </div>

              {/* Platform */}
              <div className="space-y-1">
                <label className="font-semibold text-foreground">
                  Platform Assignment <span className="text-status-error">*</span>
                </label>
                <Select
                  value={formPlatform}
                  onChange={(e) => setFormPlatform(e.target.value)}
                >
                  <option value="PS5">PlayStation 5 (PS5)</option>
                  <option value="PS4">PlayStation 4 (PS4)</option>
                  <option value="PS5 / PS4">Dual Support (PS5 / PS4)</option>
                  <option value="PS5 (Steering Wheel)">PS5 (Steering Wheel Cockpit)</option>
                </Select>
              </div>

              {/* Genre */}
              <div className="space-y-1">
                <label className="font-semibold text-foreground">
                  Genre <span className="text-status-error">*</span>
                </label>
                <Input
                  value={formGenre}
                  onChange={(e) => setFormGenre(e.target.value)}
                  placeholder="e.g. Sports Simulation, Fighting"
                  required
                />
              </div>

              {/* Highlight Tag */}
              <div className="space-y-1">
                <label className="font-semibold text-foreground">Highlight Tag</label>
                <Input
                  value={formTag}
                  onChange={(e) => setFormTag(e.target.value)}
                  placeholder="e.g. Competitive Football, Sim Racing"
                />
              </div>

              {/* Player Count */}
              <div className="space-y-1">
                <label className="font-semibold text-foreground">Supported Players</label>
                <Input
                  value={formPlayers}
                  onChange={(e) => setFormPlayers(e.target.value)}
                  placeholder="e.g. 1-2 Players, 1-4 Players"
                />
              </div>
            </div>

            {/* Description */}
            <div className="space-y-1">
              <label className="font-semibold text-foreground">Description & Gameplay Highlights</label>
              <Textarea
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                rows={3}
                placeholder="Brief summary of gameplay, DualSense features, and game modes..."
              />
            </div>

            {/* Cover Artwork Upload & Storage */}
            <div className="space-y-2 p-3.5 rounded-xl bg-surface border border-border/60">
              <label className="font-semibold text-foreground block">
                Cover Artwork (Supabase Storage: &apos;games&apos; bucket)
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <label className="cursor-pointer">
                  <input
                    type="file"
                    accept="image/png, image/jpeg, image/webp"
                    onChange={handleImageFileChange}
                    className="hidden"
                    disabled={isUploadingImage}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isUploadingImage}
                    className="text-xs gap-1.5 pointer-events-none"
                  >
                    <Upload className={`w-3.5 h-3.5 ${isUploadingImage ? 'animate-spin' : ''}`} />
                    <span>{isUploadingImage ? 'Uploading...' : 'Upload Image File (Max 5MB)'}</span>
                  </Button>
                </label>

                {formCoverUrl && (
                  <span className="text-[11px] text-status-success font-mono flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Cover image set
                  </span>
                )}
              </div>

              {uploadError && (
                <p className="text-[11px] text-status-error font-medium">Upload Error: {uploadError}</p>
              )}

              {/* Optional Direct URL */}
              <div className="pt-1">
                <Input
                  value={formCoverUrl}
                  onChange={(e) => setFormCoverUrl(e.target.value)}
                  placeholder="Or provide direct image URL..."
                  className="text-xs"
                />
              </div>
            </div>

            {/* Checkbox Options */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <label className="flex items-center gap-2 p-2.5 rounded-lg bg-surface border border-border/50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formIsAvailable}
                  onChange={(e) => setFormIsAvailable(e.target.checked)}
                  className="rounded text-brand-cyan focus:ring-brand-cyan"
                />
                <div>
                  <span className="font-semibold text-foreground block">Available</span>
                  <span className="text-[10px] text-foreground-subtle block">Ready in lounge</span>
                </div>
              </label>

              <label className="flex items-center gap-2 p-2.5 rounded-lg bg-surface border border-border/50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formIsActive}
                  onChange={(e) => setFormIsActive(e.target.checked)}
                  className="rounded text-brand-cyan focus:ring-brand-cyan"
                />
                <div>
                  <span className="font-semibold text-foreground block">Published</span>
                  <span className="text-[10px] text-foreground-subtle block">Visible on website</span>
                </div>
              </label>

              <label className="flex items-center gap-2 p-2.5 rounded-lg bg-surface border border-border/50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formFeatured}
                  onChange={(e) => setFormFeatured(e.target.checked)}
                  className="rounded text-brand-primary focus:ring-brand-primary"
                />
                <div>
                  <span className="font-semibold text-foreground block">Featured</span>
                  <span className="text-[10px] text-foreground-subtle block">Spotlight title</span>
                </div>
              </label>
            </div>

            {/* Modal Actions */}
            <div className="pt-4 flex items-center justify-end gap-3 border-t border-border/40">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsUpsertModalOpen(false)}
                disabled={isSubmitting}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={isSubmitting}
                className="text-xs gap-1.5 font-semibold"
              >
                {isSubmitting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>{editingGame ? 'Update Game Metadata' : 'Create Game Title'}</span>
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Archive Confirmation Modal */}
      {archiveTargetGame && (
        <Modal
          isOpen={Boolean(archiveTargetGame)}
          onClose={() => setArchiveTargetGame(null)}
          title="Archive Game Title"
          size="sm"
        >
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-status-error/10 border border-status-error/30 text-status-error flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Confirm Soft Archive</p>
                <p className="text-[11px] mt-0.5 text-foreground-subtle">
                  Are you sure you want to archive <strong>{archiveTargetGame.title}</strong>? This game will be hidden from the public catalogue and counter lists, but historical tournament records and booking references will remain intact.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setArchiveTargetGame(null)}
                disabled={isArchiving}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleConfirmArchive}
                disabled={isArchiving}
                className="text-xs bg-status-error hover:bg-status-error/90 text-white font-semibold"
              >
                {isArchiving ? 'Archiving...' : 'Confirm Archive'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
