import React, { useState, useEffect, useCallback } from 'react';
import {
  Monitor,
  Plus,
  RefreshCw,
  Power,
  X,
  User,
  LogOut,
  AlertTriangle,
  Phone,
  Sparkles
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { FormField } from '../../components/ui/FormField';
import { useToast } from '../../components/ui/useToast';
import {
  fetchAdminStations,
  createStation,
  updateStation,
  toggleStationActive,
  fetchActiveSessions,
  calculateSessionTimeRemaining,
  maskPhoneNumber,
  type AdminStationItem,
  type ActiveSessionItem
} from '../../services/adminService';
import { fetchConfiguredStationCategories, type StationCategoryItem } from '../../services/bookingDomainService';
import { CheckoutConfirmModal } from '../../components/admin/CheckoutConfirmModal';
import { formatTimeDisplay } from '../../lib/utils';

export const AdminStationsPage: React.FC = () => {
  const { showToast } = useToast();
  const [stations, setStations] = useState<AdminStationItem[]>([]);
  const [stationsLoaded, setStationsLoaded] = useState(false);
  const [categories, setCategories] = useState<StationCategoryItem[]>([]);
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const [activeSessions, setActiveSessions] = useState<ActiveSessionItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(() => Date.now());

  // Checkout Modal State
  const [selectedCheckoutSession, setSelectedCheckoutSession] = useState<ActiveSessionItem | null>(null);
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);

  // Modal State for Station Bay Creation
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newStationCode, setNewStationCode] = useState('');
  const [newStationName, setNewStationName] = useState('');
  const [newCategoryId, setNewCategoryId] = useState('');
  const [newHardwareNotes, setNewHardwareNotes] = useState('');
  const [newDisplayOrder, setNewDisplayOrder] = useState('0');

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    setStationsLoaded(false);
    setCategoriesLoaded(false);
    const results = await Promise.allSettled([
      fetchAdminStations(),
      fetchConfiguredStationCategories(),
      fetchActiveSessions()
    ]);
    const [stationsResult, categoriesResult, sessionsResult] = results;
    const errors: string[] = [];

    if (stationsResult.status === 'fulfilled') {
      setStations(stationsResult.value);
      setStationsLoaded(true);
    } else {
      setStations([]);
      errors.push(stationsResult.reason instanceof Error ? stationsResult.reason.message : 'Station inventory query failed.');
    }

    if (categoriesResult.status === 'fulfilled') {
      setCategories(categoriesResult.value);
      setCategoriesLoaded(true);
      setNewCategoryId((currentCategoryId) =>
        categoriesResult.value.some((category) => category.id === currentCategoryId)
          ? currentCategoryId
          : categoriesResult.value[0]?.id || ''
      );
    } else {
      setCategories([]);
      errors.push(categoriesResult.reason instanceof Error ? categoriesResult.reason.message : 'Station category query failed.');
    }

    if (sessionsResult.status === 'fulfilled') {
      setActiveSessions(sessionsResult.value);
    } else {
      setActiveSessions([]);
      errors.push(sessionsResult.reason instanceof Error ? sessionsResult.reason.message : 'Active session query failed.');
    }
    setLoadError(errors.length > 0 ? errors.join(' ') : null);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);

    // Keep session countdown timers updated every 30s
    const ticker = setInterval(() => {
      setCurrentTimeMs(Date.now());
    }, 30000);

    // Reconcile on window focus or visibility restoration
    const handleReconciliation = () => {
      if (document.visibilityState === 'visible') {
        setCurrentTimeMs(Date.now());
        loadData();
      }
    };
    document.addEventListener('visibilitychange', handleReconciliation);
    window.addEventListener('focus', handleReconciliation);

    return () => {
      clearTimeout(timer);
      clearInterval(ticker);
      document.removeEventListener('visibilitychange', handleReconciliation);
      window.removeEventListener('focus', handleReconciliation);
    };
  }, [loadData]);

  const handleCreateStation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStationCode.trim() || !newStationName.trim() || !newCategoryId) {
      showToast({ type: 'warning', title: 'Missing Fields', message: 'Station code, name, and category are required.' });
      return;
    }

    setIsSubmitting(true);
    const result = await createStation({
      stationCode: newStationCode.trim().toUpperCase(),
      name: newStationName.trim(),
      categoryId: newCategoryId,
      hardwareNotes: newHardwareNotes.trim() || undefined,
      displayOrder: parseInt(newDisplayOrder, 10) || 0
    });
    setIsSubmitting(false);

    if (result.success) {
      showToast({ type: 'success', title: 'Station Created', message: `Station ${newStationCode.toUpperCase()} added to inventory.` });
      setIsCreateModalOpen(false);
      setNewStationCode('');
      setNewStationName('');
      setNewHardwareNotes('');
      setNewDisplayOrder('0');
      loadData();
    } else {
      showToast({ type: 'error', title: 'Creation Failed', message: result.error || 'Could not register station bay.' });
    }
  };

  const handleToggleActive = async (station: AdminStationItem) => {
    const nextState = !station.isActive;
    const res = await toggleStationActive(station.id, nextState);
    if (res.success) {
      showToast({
        type: 'info',
        title: nextState ? 'Station Activated' : 'Station Deactivated',
        message: `${station.stationCode} is now ${nextState ? 'active in booking capacity' : 'hidden from bookable capacity'}.`
      });
      loadData();
    } else {
      showToast({ type: 'error', title: 'Update Failed', message: res.error || 'Failed to toggle station.' });
    }
  };

  const handleStatusChange = async (station: AdminStationItem, newStatus: 'available' | 'maintenance' | 'offline') => {
    const res = await updateStation(station.id, { status: newStatus });
    if (res.success) {
      showToast({ type: 'success', title: 'Status Updated', message: `${station.stationCode} set to ${newStatus.toUpperCase()}.` });
      loadData();
    } else {
      showToast({ type: 'error', title: 'Update Failed', message: res.error || 'Failed to update station status.' });
    }
  };

  const handleOpenCheckout = (session: ActiveSessionItem) => {
    setSelectedCheckoutSession(session);
    setIsCheckoutModalOpen(true);
  };

  const filteredStations = stations.filter((s) => {
    if (selectedCategoryFilter === 'all') return true;
    return s.categoryId === selectedCategoryFilter;
  });

  const overdueSessionsCount = activeSessions.filter((s) => {
    const t = calculateSessionTimeRemaining(s.endTime, currentTimeMs);
    return t.isOverdue;
  }).length;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
            PHYSICAL RESOURCE MANAGEMENT
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-foreground mt-0.5">
            Station Inventory & Bays
          </h1>
          <p className="text-xs text-foreground-subtle mt-1">
            Configure physical PS5, PS4, and Pool table bays in the lounge with live session tracking and checkout.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={loadData}
            disabled={isLoading}
            className="text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>

          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsCreateModalOpen(true)}
            disabled={isLoading || !stationsLoaded || !categoriesLoaded || categories.length === 0}
            className="text-xs gap-1.5 font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Station Bay</span>
          </Button>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="p-4 rounded-2xl bg-status-error/10 border border-status-error/30 text-xs">
          <p className="font-semibold text-status-error">Station inventory could not be loaded</p>
          <p className="text-foreground-subtle mt-1">{loadError}</p>
        </div>
      )}

      {!isLoading && categoriesLoaded && categories.length === 0 && (
        <div role="status" className="p-4 rounded-2xl bg-status-warning/10 border border-status-warning/30 text-xs">
          <p className="font-semibold text-status-warning">No active station categories are configured.</p>
          <p className="text-foreground-subtle mt-1">
            Confirm the station category schema and seed migration before registering physical stations.
          </p>
        </div>
      )}

      {/* Active Lounge Sessions Overview Banner */}
      {activeSessions.length > 0 && (
        <Card variant="interactive" className="p-5 border-brand-cyan/40 bg-gradient-to-br from-brand-cyan/10 via-surface to-surface space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-cyan/20 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-brand-cyan/20 border border-brand-cyan/40 flex items-center justify-center text-brand-cyan">
                <Sparkles className="w-4 h-4 animate-pulse" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <span>Live Lounge Sessions</span>
                  <Badge variant="blue" className="text-[10px] font-mono py-0">
                    {activeSessions.length} {activeSessions.length === 1 ? 'Bay In Play' : 'Bays In Play'}
                  </Badge>
                  {overdueSessionsCount > 0 && (
                    <Badge variant="error" className="text-[10px] font-mono py-0 animate-pulse">
                      {overdueSessionsCount} OVERDUE
                    </Badge>
                  )}
                </h3>
                <p className="text-[11px] text-foreground-subtle">
                  Authoritative active sessions currently occupying gaming pods or pool tables.
                </p>
              </div>
            </div>

            <div className="text-xs text-foreground-subtle font-mono">
              Auto-updating every 30s
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {activeSessions.map((session) => {
              const timeInfo = calculateSessionTimeRemaining(session.endTime, currentTimeMs);
              return (
                <div
                  key={session.checkinId}
                  className={`p-3.5 rounded-xl border transition-all text-xs space-y-2.5 ${
                    timeInfo.isOverdue
                      ? 'bg-status-error/10 border-status-error/50 shadow-sm shadow-status-error/10'
                      : 'bg-surface-subtle border-border/60 hover:border-brand-cyan/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 font-mono">
                        <span className="font-bold text-brand-cyan text-sm">{session.stationCode}</span>
                        <span className="text-foreground-subtle text-[11px]">({session.categoryName})</span>
                      </div>
                      <div className="font-semibold text-foreground mt-0.5 flex items-center gap-1">
                        <User className="w-3 h-3 text-foreground-subtle" />
                        <span>{session.guestName}</span>
                      </div>
                    </div>

                    <Badge
                      variant={timeInfo.isOverdue ? 'error' : 'blue'}
                      className={`font-mono text-[10px] shrink-0 ${timeInfo.isOverdue ? 'animate-pulse' : ''}`}
                    >
                      {timeInfo.isOverdue ? `+${timeInfo.overdueMinutes}m OVERDUE` : timeInfo.formattedRemaining}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-foreground-subtle bg-surface/60 p-2 rounded-lg border border-border/40">
                    <div>
                      <span className="block text-[10px] uppercase text-foreground-subtle/80">Phone</span>
                      <span className="text-foreground font-medium">{maskPhoneNumber(session.guestPhone)}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase text-foreground-subtle/80">Scheduled End</span>
                      <span className="text-foreground font-medium">{formatTimeDisplay(session.endTime)}</span>
                    </div>
                  </div>

                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => handleOpenCheckout(session)}
                    className="w-full text-xs font-semibold gap-1.5 bg-status-error/90 hover:bg-status-error text-white border-0 py-1.5"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Check Out & Release Bay</span>
                  </Button>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedCategoryFilter('all')}
          className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
            selectedCategoryFilter === 'all'
              ? 'bg-brand-cyan text-black font-semibold'
              : 'bg-surface border border-border/60 text-foreground-subtle hover:text-foreground'
          }`}
        >
          All Categories ({stations.length})
        </button>
        {categories.map((cat) => {
          const count = stations.filter((s) => s.categoryId === cat.id).length;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategoryFilter(cat.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                selectedCategoryFilter === cat.id
                  ? 'bg-brand-cyan text-black font-semibold'
                  : 'bg-surface border border-border/60 text-foreground-subtle hover:text-foreground'
              }`}
            >
              {cat.name} ({count})
            </button>
          );
        })}
      </div>

      {/* Stations Table / List */}
      {isLoading ? (
        <div className="p-12 text-center text-xs text-foreground-subtle space-y-2">
          <RefreshCw className="w-6 h-6 animate-spin text-brand-cyan mx-auto" />
          <div>Loading physical station records and active sessions from Supabase...</div>
        </div>
      ) : filteredStations.length === 0 && stationsLoaded ? (
        <Card variant="interactive" className="p-10 text-center space-y-4 max-w-lg mx-auto border-border/80">
          <div className="w-12 h-12 rounded-full bg-brand-cyan/10 border border-brand-cyan/30 text-brand-cyan flex items-center justify-center mx-auto">
            <Monitor className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-foreground">No stations configured yet</h3>
            <p className="text-xs text-foreground-subtle mt-1 leading-relaxed">
              Physical station inventory has not been seeded to preserve data integrity. Use the &quot;Add Station Bay&quot; button above to configure your physical PS5, PS4, or Pool table stations.
            </p>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsCreateModalOpen(true)}
            disabled={!categoriesLoaded || categories.length === 0}
            className="text-xs gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Register First Station</span>
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredStations.map((station) => {
            const activeSession = activeSessions.find((s) => s.stationId === station.id);
            const timeInfo = activeSession ? calculateSessionTimeRemaining(activeSession.endTime, currentTimeMs) : null;
            const isStationOverdue = timeInfo?.isOverdue ?? false;

            return (
              <Card
                key={station.id}
                variant="interactive"
                className={`p-5 space-y-4 transition-all ${
                  isStationOverdue
                    ? 'border-status-error/50 bg-gradient-to-b from-status-error/5 to-surface'
                    : station.status === 'occupied'
                    ? 'border-brand-cyan/40 bg-gradient-to-b from-brand-cyan/5 to-surface'
                    : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2 border-b border-border/40 pb-3">
                  <div>
                    <div className="font-mono text-xs font-bold text-brand-cyan">
                      {station.stationCode}
                    </div>
                    <h4 className="text-base font-bold text-foreground mt-0.5">{station.name}</h4>
                    <div className="text-[11px] text-foreground-subtle font-mono mt-0.5">
                      {station.categoryName}
                    </div>
                  </div>

                  <div className="text-right space-y-1">
                    <Badge
                      variant={
                        !station.isActive
                          ? 'muted'
                          : isStationOverdue
                          ? 'error'
                          : station.status === 'available'
                          ? 'success'
                          : station.status === 'occupied'
                          ? 'blue'
                          : 'warning'
                      }
                      className={`font-mono text-[10px] uppercase ${isStationOverdue ? 'animate-pulse' : ''}`}
                    >
                      {!station.isActive
                        ? 'INACTIVE'
                        : isStationOverdue
                        ? 'OVERDUE'
                        : station.status.toUpperCase()}
                    </Badge>
                  </div>
                </div>

                {station.hardwareNotes && (
                  <div className="p-2.5 rounded-lg bg-surface-subtle border border-border/40 text-[11px] text-foreground-subtle leading-relaxed">
                    <span className="font-semibold text-foreground">Notes: </span>
                    {station.hardwareNotes}
                  </div>
                )}

                {/* Active Session Embedded Details Card */}
                {station.status === 'occupied' && activeSession && (
                  <div className="p-3 rounded-xl bg-surface border border-border/60 space-y-2 text-xs">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono text-foreground-subtle uppercase">Occupied By</span>
                      <Badge
                        variant={isStationOverdue ? 'error' : 'blue'}
                        className={`text-[10px] font-mono py-0 ${isStationOverdue ? 'animate-pulse' : ''}`}
                      >
                        {timeInfo?.formattedRemaining}
                      </Badge>
                    </div>

                    <div className="font-semibold text-foreground flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-brand-cyan" />
                        {activeSession.guestName}
                      </span>
                      <span className="font-mono text-foreground-subtle text-[11px] flex items-center gap-1">
                        <Phone className="w-3 h-3" />
                        {maskPhoneNumber(activeSession.guestPhone)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-mono text-foreground-subtle pt-1 border-t border-border/30">
                      <span>Ends: {formatTimeDisplay(activeSession.endTime)}</span>
                      <span>Ref: {activeSession.bookingCode}</span>
                    </div>

                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleOpenCheckout(activeSession)}
                      className="w-full text-xs font-semibold gap-1.5 mt-2 bg-status-error/90 hover:bg-status-error text-white border-0 shadow-sm"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>End Session & Check Out</span>
                    </Button>
                  </div>
                )}

                {/* Station is marked occupied, but no active check_in row found (Manual override / Legacy state) */}
                {station.status === 'occupied' && !activeSession && (
                  <div className="p-3 rounded-xl bg-status-warning/10 border border-status-warning/30 space-y-2 text-xs">
                    <div className="flex items-center gap-1.5 text-status-warning font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Manual Bay Occupancy</span>
                    </div>
                    <p className="text-[11px] text-foreground-subtle">
                      No active digital check-in registered for this bay.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleStatusChange(station, 'available')}
                      className="w-full text-xs font-semibold gap-1 text-status-success border-status-success/30 hover:bg-status-success/10"
                    >
                      <span>Release Bay to Available</span>
                    </Button>
                  </div>
                )}

                {/* Action Toolbar */}
                <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                  {/* Status Switcher */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleStatusChange(station, 'available')}
                      disabled={!station.isActive || station.status === 'available'}
                      className={`px-2 py-1 rounded text-[10px] font-mono font-semibold transition-colors ${
                        station.status === 'available'
                          ? 'bg-status-success/20 text-status-success'
                          : 'text-foreground-subtle hover:text-foreground hover:bg-surface'
                      }`}
                      title="Mark Station Available"
                    >
                      Available
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStatusChange(station, 'maintenance')}
                      disabled={!station.isActive || station.status === 'maintenance'}
                      className={`px-2 py-1 rounded text-[10px] font-mono font-semibold transition-colors ${
                        station.status === 'maintenance'
                          ? 'bg-status-warning/20 text-status-warning'
                          : 'text-foreground-subtle hover:text-foreground hover:bg-surface'
                      }`}
                      title="Mark Station in Maintenance"
                    >
                      Maintenance
                    </button>
                  </div>

                  {/* Active Toggle (Preserves Historical Booking Integrity) */}
                  <button
                    type="button"
                    onClick={() => handleToggleActive(station)}
                    className={`p-1.5 rounded-lg border transition-colors ${
                      station.isActive
                        ? 'border-status-success/30 text-status-success hover:bg-status-success/10'
                        : 'border-status-error/30 text-status-error hover:bg-status-error/10'
                    }`}
                    title={station.isActive ? 'Deactivate Station (Hides from booking capacity)' : 'Activate Station'}
                  >
                    <Power className="w-3.5 h-3.5" />
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* CREATE STATION MODAL */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <Card variant="interactive" className="w-full max-w-md p-6 space-y-5 rounded-3xl bg-surface border-border shadow-2xl">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <Monitor className="w-5 h-5 text-brand-cyan" />
                <h3 className="text-base font-bold text-foreground">Add Physical Station Bay</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="text-foreground-subtle hover:text-foreground p-1"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateStation} className="space-y-4 text-xs">
              <FormField label="Experience Category" required>
                <select
                  value={newCategoryId}
                  onChange={(e) => setNewCategoryId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border text-foreground font-mono focus:outline-none focus:ring-2 focus:ring-brand-cyan"
                  required
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.slug.toUpperCase()})
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField label="Station Code" required hint="e.g. PS5-01, PS4-02, POOL-01">
                <Input
                  value={newStationCode}
                  onChange={(e) => setNewStationCode(e.target.value)}
                  placeholder="PS5-01"
                  className="font-mono text-sm uppercase"
                  required
                />
              </FormField>

              <FormField label="Display Bay Name" required hint="e.g. Bay 1 - OLED Gaming Pod">
                <Input
                  value={newStationName}
                  onChange={(e) => setNewStationName(e.target.value)}
                  placeholder="Bay 1 - OLED Station"
                  required
                />
              </FormField>

              <FormField label="Hardware & Peripherals Notes" hint="Optional notes about screen, headsets, controllers">
                <Input
                  value={newHardwareNotes}
                  onChange={(e) => setNewHardwareNotes(e.target.value)}
                  placeholder="Sony 4K OLED, DualSense Charging Dock"
                />
              </FormField>

              <div className="pt-2 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsCreateModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={isSubmitting}
                  className="font-semibold"
                >
                  {isSubmitting ? 'Registering...' : 'Save Station'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* CHECKOUT CONFIRMATION MODAL */}
      <CheckoutConfirmModal
        isOpen={isCheckoutModalOpen}
        onClose={() => {
          setIsCheckoutModalOpen(false);
          setSelectedCheckoutSession(null);
        }}
        session={selectedCheckoutSession}
        onCheckoutComplete={(res) => {
          if (res.success) {
            showToast({
              type: 'success',
              title: 'Station Bay Released',
              message: `${res.stationCode} session closed. Station is now available for new bookings.`
            });
            loadData();
          }
        }}
      />
    </div>
  );
};
