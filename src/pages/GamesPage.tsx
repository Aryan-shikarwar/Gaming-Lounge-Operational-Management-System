import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  Gamepad2,
  Users,
  Sparkles,
  ArrowRight,
  RefreshCw,
  Info,
  CheckCircle2,
  AlertTriangle,
  X
} from 'lucide-react';
import { Section } from '../components/ui/Section';
import { SectionHeading } from '../components/ui/SectionHeading';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Input } from '../components/ui/Input';
import { ESPL_EXPERIENCES, type StationExperience, type GameItem } from '../config/esplData';
import { getStationExperiences } from '../services/stationsService';
import { fetchPublicGames } from '../services/adminService';

export const GamesPage: React.FC = () => {
  const [experiences, setExperiences] = useState<StationExperience[]>(ESPL_EXPERIENCES);
  const [games, setGames] = useState<GameItem[]>([]);
  const [isLoadingGames, setIsLoadingGames] = useState<boolean>(true);
  const [gamesError, setGamesError] = useState<string | null>(null);

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedPlatform, setSelectedPlatform] = useState<string>('all');
  const [selectedGenre, setSelectedGenre] = useState<string>('all');

  // Modal State for Game Detail View
  const [activeGameModal, setActiveGameModal] = useState<GameItem | null>(null);


  const loadGames = useCallback(async () => {
    setIsLoadingGames(true);
    setGamesError(null);
    try {
      const data = await fetchPublicGames();
      setGames(data);
    } catch (err: any) {
      setGamesError(err?.message || 'Failed to load games catalogue.');
    } finally {
      setIsLoadingGames(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    Promise.all([getStationExperiences(), fetchPublicGames()]).then(([expData, gameData]) => {
      if (isMounted) {
        if (expData && expData.length > 0) setExperiences(expData);
        if (gameData && gameData.length > 0) setGames(gameData);
        setIsLoadingGames(false);
      }
    }).catch(() => {
      if (isMounted) {
        setIsLoadingGames(false);
      }
    });

    return () => {
      isMounted = false;
    };
  }, []);

  // Compute distinct genres from loaded games
  const genres = useMemo(() => {
    const set = new Set<string>();
    games.forEach((g) => {
      if (g.genre) set.add(g.genre);
    });
    return Array.from(set).sort();
  }, [games]);

  // Filtered games list
  const filteredGames = useMemo(() => {
    return games.filter((g) => {
      const matchesSearch =
        searchQuery.trim() === '' ||
        g.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        g.genre.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (g.tag && g.tag.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (g.description && g.description.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesPlatform =
        selectedPlatform === 'all' ||
        (selectedPlatform === 'ps5' && (g.platform.includes('PS5') || g.platform === 'PS5')) ||
        (selectedPlatform === 'ps4' && (g.platform.includes('PS4') || g.platform === 'PS4')) ||
        (selectedPlatform === 'wheel' && g.platform.toLowerCase().includes('steering'));

      const matchesGenre = selectedGenre === 'all' || g.genre === selectedGenre;

      return matchesSearch && matchesPlatform && matchesGenre;
    });
  }, [games, searchQuery, selectedPlatform, selectedGenre]);

  return (
    <div className="flex flex-col w-full py-6 sm:py-10 space-y-12">
      {/* 1. Gaming Stations & Physical Lounge Amenities Section */}
      <Section background="transparent">
        <SectionHeading
          badge="CONSOLE & POOL CATALOGUE"
          badgeVariant="blue"
          title="Gaming Stations & Lounge Amenities"
          subtitle="Engineered for maximum immersion. Premium 4K high-refresh displays, responsive DualSense & DualShock controllers, and regulation slate pool tables."
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-16">
          {experiences.map((exp) => (
            <Card key={exp.id} variant="elevated" className="flex flex-col border-border/80">
              <div
                className={`h-2 w-full ${
                  exp.accentColor === 'blue'
                    ? 'bg-brand-blue'
                    : exp.accentColor === 'purple'
                    ? 'bg-brand-purple'
                    : exp.accentColor === 'cyan'
                    ? 'bg-brand-cyan'
                    : 'bg-brand-magenta'
                }`}
              />

              <CardHeader className="p-6">
                <div className="flex items-center justify-between mb-3">
                  <Badge variant={exp.accentColor as any}>{exp.badge}</Badge>
                  <span className="text-xs font-sans font-semibold text-slate-300">{exp.availableCountNote}</span>
                </div>
                <CardTitle className="text-2xl font-display">{exp.title}</CardTitle>
                <p className="text-sm font-semibold text-slate-300 mt-1">{exp.tagline}</p>
                <CardDescription className="text-sm mt-2">{exp.description}</CardDescription>
              </CardHeader>

              <CardContent className="p-6 pt-0 flex-1">
                <div className="p-4 rounded-xl bg-surface border border-border/80 mb-5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-foreground-subtle mb-3">
                    Station Specifications
                  </h4>
                  <ul className="space-y-2 text-xs sm:text-sm text-foreground-muted">
                    {exp.specs.map((spec, i) => (
                      <li key={i} className="flex items-center gap-2">
                        <span className="text-brand-primary font-bold">•</span>
                        <span>{spec}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="p-4 rounded-xl bg-surface-elevated border border-border/80">
                  <div className="text-xs font-bold uppercase tracking-wider text-white mb-2">
                    Confirmed Pricing
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {exp.pricing.map((p, idx) => (
                      <div key={idx} className="p-2.5 rounded-lg bg-surface border border-border/50 text-center">
                        <span className="text-xs text-foreground-subtle block">{p.duration}</span>
                        <span className="text-sm sm:text-base font-bold text-white font-display mt-0.5 block">
                          ₹{p.price}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>

              <CardFooter className="p-6 pt-0">
                <Link to={`/book?station=${exp.category}`} className="w-full">
                  <Button variant="primary" size="md" className="w-full font-semibold">
                    Reserve {exp.title} →
                  </Button>
                </Link>
              </CardFooter>
            </Card>
          ))}
        </div>

        {/* 2. Customer-Facing Dynamic Game Library Section */}
        <div id="game-library" className="rounded-2xl bg-surface-elevated/90 border border-border/80 p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
            <div>
              <div className="flex items-center gap-2">
                <Badge variant="purple" size="sm">ENTERTAINMENT LIBRARY</Badge>
                <span className="text-xs font-mono text-brand-cyan">
                  {filteredGames.length} {filteredGames.length === 1 ? 'Title' : 'Titles'} Available
                </span>
              </div>
              <h3 className="text-2xl sm:text-3xl font-bold font-heading text-foreground mt-1">
                Lounge Games Catalogue
              </h3>
              <p className="text-xs text-foreground-subtle mt-1 max-w-xl">
                Explore supported console titles available across our high-performance PS5 and PS4 bays.
              </p>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={loadGames}
              disabled={isLoadingGames}
              className="text-xs gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingGames ? 'animate-spin' : ''}`} />
              <span>Refresh Catalogue</span>
            </Button>
          </div>

          {/* Authoritative Inventory Disclaimer Banner */}
          <div className="p-3.5 rounded-xl bg-brand-cyan/5 border border-brand-cyan/20 flex items-start gap-2.5 text-xs text-foreground-subtle">
            <Info className="w-4 h-4 text-brand-cyan shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-foreground">Catalogue Verification Notice: </span>
              Titles shown represent supported competitive and co-op games in the ESPL lounge catalog. Physical console disc and digital installation on specific individual station bays are verified at the check-in desk upon arrival.
            </div>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            {/* Search Input */}
            <div className="md:col-span-5 relative">
              <Search className="w-4 h-4 text-foreground-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by game title, genre, or mode..."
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
                { id: 'all', label: 'All Platforms' },
                { id: 'ps5', label: 'PS5' },
                { id: 'ps4', label: 'PS4' },
                { id: 'wheel', label: 'Cockpit' }
              ].map((p) => (
                <Button
                  key={p.id}
                  variant={selectedPlatform === p.id ? 'primary' : 'outline'}
                  size="sm"
                  onClick={() => setSelectedPlatform(p.id)}
                  className="text-xs py-1 px-3 shrink-0"
                >
                  {p.label}
                </Button>
              ))}
            </div>

            {/* Genre Filter Dropdown */}
            <div className="md:col-span-3">
              <select
                value={selectedGenre}
                onChange={(e) => setSelectedGenre(e.target.value)}
                className="w-full bg-surface border border-border/80 rounded-lg px-3 py-2 text-xs text-foreground font-sans focus:outline-none focus:ring-1 focus:ring-brand-cyan cursor-pointer"
              >
                <option value="all">All Genres ({genres.length})</option>
                {genres.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Loading State */}
          {isLoadingGames && (
            <div className="py-12 text-center space-y-3">
              <RefreshCw className="w-6 h-6 animate-spin text-brand-cyan mx-auto" />
              <p className="text-xs text-foreground-subtle font-mono">Loading lounge game library...</p>
            </div>
          )}

          {/* Error State with Retry */}
          {gamesError && !isLoadingGames && (
            <div className="p-6 rounded-xl bg-status-error/10 border border-status-error/30 text-center space-y-3">
              <AlertTriangle className="w-6 h-6 text-status-error mx-auto" />
              <p className="text-xs text-status-error font-semibold">{gamesError}</p>
              <Button variant="outline" size="sm" onClick={loadGames} className="text-xs">
                Retry Loading
              </Button>
            </div>
          )}

          {/* Empty State */}
          {!isLoadingGames && !gamesError && filteredGames.length === 0 && (
            <div className="py-12 text-center p-8 rounded-xl bg-surface border border-border/60 space-y-3">
              <Gamepad2 className="w-8 h-8 text-foreground-subtle mx-auto opacity-50" />
              <h4 className="text-sm font-bold text-foreground">No Titles Match Your Filters</h4>
              <p className="text-xs text-foreground-subtle max-w-sm mx-auto">
                No games found matching &quot;{searchQuery}&quot; under the selected platform or genre.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedPlatform('all');
                  setSelectedGenre('all');
                }}
                className="text-xs mt-2"
              >
                Clear All Filters
              </Button>
            </div>
          )}

          {/* Dynamic Games Grid */}
          {!isLoadingGames && !gamesError && filteredGames.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {filteredGames.map((game) => (
                <div
                  key={game.id}
                  onClick={() => setActiveGameModal(game)}
                  className="group relative p-4 rounded-xl bg-surface border border-border/80 hover:border-white/20 hover:shadow-ambient transition-all flex flex-col justify-between cursor-pointer space-y-3"
                >
                  {/* Card Header with Badges */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-1.5 flex-wrap">
                      <span className="text-[10px] font-sans font-semibold text-slate-300 uppercase bg-white/5 border border-white/10 px-2 py-0.5 rounded">
                        {game.platform}
                      </span>

                      {game.featured && (
                        <span className="text-[9px] font-sans font-semibold text-brand-primary uppercase bg-brand-primary/10 border border-brand-primary/30 px-1.5 py-0.5 rounded flex items-center gap-0.5">
                          <Sparkles className="w-2.5 h-2.5" /> Featured
                        </span>
                      )}
                    </div>

                    {/* Game Cover Placeholder or Artwork */}
                    <div className="w-full h-32 rounded-lg bg-surface-elevated flex flex-col items-center justify-center border border-border/40 overflow-hidden relative group-hover:scale-[1.01] transition-transform">
                      {game.coverImageUrl ? (
                        <img
                          src={game.coverImageUrl}
                          alt={game.title}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <div className="text-center p-3 space-y-1">
                          <Gamepad2 className="w-8 h-8 text-slate-500 mx-auto" />
                          <span className="text-[10px] font-sans text-foreground-subtle uppercase block truncate max-w-[150px]">
                            {game.genre}
                          </span>
                        </div>
                      )}

                      {/* Availability Tag Badge */}
                      <div className="absolute bottom-2 left-2">
                        {game.isAvailable !== false ? (
                          <span className="text-[9px] font-sans bg-status-success/90 text-white font-medium px-1.5 py-0.5 rounded shadow">
                            Available in Lounge
                          </span>
                        ) : (
                          <span className="text-[9px] font-sans bg-status-warning/90 text-black font-medium px-1.5 py-0.5 rounded shadow">
                            Under Update
                          </span>
                        )}
                      </div>
                    </div>

                    <h4 className="text-sm font-bold text-foreground group-hover:text-blue-400 transition-colors line-clamp-1 mt-1 font-display">
                      {game.title}
                    </h4>
                    <p className="text-xs text-foreground-subtle line-clamp-2 leading-relaxed">
                      {game.description || `${game.tag} multiplayer game available at ESPL console bays.`}
                    </p>
                  </div>

                  {/* Card Footer */}
                  <div className="pt-2 border-t border-border/40 flex items-center justify-between text-xs text-foreground-subtle">
                    <span className="flex items-center gap-1 font-sans text-[11px]">
                      <Users className="w-3 h-3 text-foreground-muted" />
                      <span>{game.players || '1-2 Players'}</span>
                    </span>

                    <span className="text-[11px] text-brand-primary font-medium group-hover:underline flex items-center gap-0.5">
                      Details <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Section>

      {/* 3. Game Detail Modal */}
      {activeGameModal && (
        <Modal
          isOpen={Boolean(activeGameModal)}
          onClose={() => setActiveGameModal(null)}
          title={activeGameModal.title}
          size="md"
        >
          <div className="space-y-5 text-xs">
            {/* Modal Cover Image Container */}
            <div className="w-full h-44 rounded-xl bg-gradient-to-br from-surface to-surface-elevated border border-border/60 flex items-center justify-center overflow-hidden relative">
              {activeGameModal.coverImageUrl ? (
                <img
                  src={activeGameModal.coverImageUrl}
                  alt={activeGameModal.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="text-center p-4 space-y-1">
                  <Gamepad2 className="w-12 h-12 text-brand-cyan/70 mx-auto" />
                  <div className="font-bold text-sm text-foreground">{activeGameModal.title}</div>
                  <div className="text-[11px] text-foreground-subtle font-mono">{activeGameModal.genre}</div>
                </div>
              )}

              <div className="absolute top-3 right-3 flex items-center gap-1.5">
                <Badge variant="cyan">{activeGameModal.platform}</Badge>
                {activeGameModal.featured && <Badge variant="warning">FEATURED</Badge>}
              </div>
            </div>

            {/* Game Meta Attributes */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-center font-mono">
              <div className="p-2.5 rounded-lg bg-surface border border-border/50">
                <span className="text-[10px] text-foreground-subtle block uppercase">Genre</span>
                <span className="font-bold text-foreground block mt-0.5 truncate">{activeGameModal.genre}</span>
              </div>
              <div className="p-2.5 rounded-lg bg-surface border border-border/50">
                <span className="text-[10px] text-foreground-subtle block uppercase">Players</span>
                <span className="font-bold text-foreground block mt-0.5">{activeGameModal.players || '1-2 Players'}</span>
              </div>
              <div className="p-2.5 rounded-lg bg-surface border border-border/50 col-span-2 sm:col-span-1">
                <span className="text-[10px] text-foreground-subtle block uppercase">Lounge Status</span>
                <span className="font-bold text-status-success block mt-0.5">
                  {activeGameModal.isAvailable !== false ? 'Verified in Catalogue' : 'Maintenance'}
                </span>
              </div>
            </div>

            {/* Description & Gameplay Highlights */}
            <div className="space-y-2">
              <h5 className="font-bold uppercase tracking-wider text-foreground text-[11px] font-mono">
                Gameplay Overview & Highlights
              </h5>
              <p className="text-foreground-subtle text-xs leading-relaxed">
                {activeGameModal.description || 'Experience intense next-gen console gaming on dedicated 4K displays with DualSense wireless controllers at ESPL.'}
              </p>
            </div>

            {/* Station Compatibility & Desk Allocation Notice */}
            <div className="p-3.5 rounded-xl bg-surface border border-border/60 space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-foreground text-[11px] font-mono">
                <CheckCircle2 className="w-3.5 h-3.5 text-brand-cyan" />
                <span>Station Allocation & Compatibility</span>
              </div>
              <p className="text-[11px] text-foreground-subtle leading-normal">
                This title is supported on <strong>{activeGameModal.platform}</strong> stations. When reserving online or at the counter, choose a compatible bay to ensure full hardware support (including DualSense haptics or steering wheel cockpit controllers).
              </p>
            </div>

            {/* Actions */}
            <div className="pt-2 flex items-center justify-end gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActiveGameModal(null)}
                className="text-xs"
              >
                Close
              </Button>
              <Link
                to={
                  activeGameModal.platform.toLowerCase().includes('steering')
                    ? '/book?station=ps5'
                    : activeGameModal.platform.includes('PS5')
                    ? '/book?station=ps5'
                    : '/book?station=ps4'
                }
              >
                <Button variant="primary" size="sm" className="text-xs gap-1.5 font-semibold">
                  <span>Reserve Station for This Title</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </Link>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
