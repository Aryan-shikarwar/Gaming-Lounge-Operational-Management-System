import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  Search,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  ShieldAlert,
  ShieldCheck,
  RotateCcw,
  User,
  Monitor,
  RefreshCw,
  Layers,
  ArrowRight
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { FormField } from '../../components/ui/FormField';
import { useAuth, enterPreviewRole } from '../../hooks/useAuth';
import { isSupabaseConfigured } from '../../lib/supabase/client';
import { AuthModal } from '../../components/auth/AuthModal';
import { StaffCameraScanner } from './StaffCameraScanner';
import {
  lookupTicketForStaff,
  fetchAvailableStationsForCategory,
  redeemTicketByStaff,
  fetchRecentCheckIns,
  type TicketVerificationStatus,
  type VerifiedTicketDetails,
  type StationResource,
  type RecentCheckInItem
} from '../../services/checkInService';
import { formatINR } from '../../lib/utils';
import { useToast } from '../../components/ui/useToast';

export const StaffCheckInView: React.FC = () => {
  const { user, profile, isStaff, isAuthenticated, isLoading: isAuthLoading, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Search & Input Mode State
  const [activeTab, setActiveTab] = useState<'scan' | 'manual'>('scan');
  const [manualInput, setManualInput] = useState<string>('');
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [isRedeeming, setIsRedeeming] = useState<boolean>(false);

  // Verification & Station Allocation State
  const [verificationState, setVerificationState] = useState<TicketVerificationStatus | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [ticketDetails, setTicketDetails] = useState<VerifiedTicketDetails | null>(null);
  const [tokenHash, setTokenHash] = useState<string | null>(null);

  // Physical Stations for Target Category
  const [stations, setStations] = useState<StationResource[]>([]);
  const [isLoadingStations, setIsLoadingStations] = useState<boolean>(false);
  const [selectedStationId, setSelectedStationId] = useState<string>('');
  const [staffNotes, setStaffNotes] = useState<string>('');

  // Successful Check-In Receipt
  const [redemptionReceipt, setRedemptionReceipt] = useState<{
    checkinId: string;
    bookingCode: string;
    ticketReference: string;
    stationId: string;
    stationName?: string;
    checkedInAt: string;
  } | null>(null);

  // Recent Check-Ins Log
  const [recentCheckIns, setRecentCheckIns] = useState<RecentCheckInItem[]>([]);
  const [isLoadingRecent, setIsLoadingRecent] = useState<boolean>(false);

  const loadRecentCheckIns = useCallback(async () => {
    setIsLoadingRecent(true);
    const recents = await fetchRecentCheckIns(5);
    setRecentCheckIns(recents);
    setIsLoadingRecent(false);
  }, []);

  useEffect(() => {
    let isCancelled = false;
    if (isStaff) {
      fetchRecentCheckIns(5).then((recents) => {
        if (!isCancelled) {
          setRecentCheckIns(recents);
        }
      });
    }
    return () => {
      isCancelled = true;
    };
  }, [isStaff]);

  // Load physical stations whenever a valid ticket is loaded
  const loadStationsForTicket = useCallback(async (categoryId: string) => {
    setIsLoadingStations(true);
    setSelectedStationId('');
    const list = await fetchAvailableStationsForCategory(categoryId);
    setStations(list);
    setIsLoadingStations(false);

    // If there is an available station, pre-select the first available one
    const available = list.find((s) => s.status === 'available');
    if (available) {
      setSelectedStationId(available.id);
    }
  }, []);

  // Handler: Execute Ticket Lookup
  const handleVerify = async (queryValue: string) => {
    if (!queryValue.trim()) {
      showToast({ type: 'warning', title: 'Input Required', message: 'Please enter a ticket or booking reference.' });
      return;
    }

    setIsVerifying(true);
    setVerificationState(null);
    setStatusMessage(null);
    setTicketDetails(null);
    setTokenHash(null);
    setRedemptionReceipt(null);

    const result = await lookupTicketForStaff(queryValue.trim());
    setIsVerifying(false);

    setVerificationState(result.state);
    setStatusMessage(result.message || null);

    if (result.ticket) {
      setTicketDetails(result.ticket);
    }
    if (result.rawTokenHash) {
      setTokenHash(result.rawTokenHash);
    }

    if (result.state === 'VALID' && result.ticket) {
      await loadStationsForTicket(result.ticket.categoryId);
      showToast({ type: 'success', title: 'Ticket Verified', message: 'Pass is valid. Select a station to complete check-in.' });
    } else if (result.state === 'ALREADY_REDEEMED') {
      showToast({ type: 'warning', title: 'Already Redeemed', message: result.message || 'Ticket has already been redeemed.' });
    } else if (result.state === 'UNPAID') {
      showToast({ type: 'error', title: 'Payment Required', message: 'This booking has unconfirmed payment.' });
    } else if (result.state === 'EXPIRED') {
      showToast({ type: 'error', title: 'Ticket Expired', message: 'This ticket has expired.' });
    } else if (result.state === 'CANCELLED') {
      showToast({ type: 'error', title: 'Booking Cancelled', message: 'This booking was cancelled.' });
    } else {
      showToast({ type: 'error', title: 'Verification Failed', message: result.message || 'Invalid ticket pass.' });
    }
  };

  // Handler: Confirm Check-In & Station Allocation
  const handleRedeemTicket = async () => {
    if (!tokenHash) {
      showToast({ type: 'error', title: 'Missing Token', message: 'Ticket security token is required for redemption.' });
      return;
    }

    if (!selectedStationId) {
      showToast({ type: 'warning', title: 'Station Required', message: 'Please select a physical station before checking in.' });
      return;
    }

    setIsRedeeming(true);
    const result = await redeemTicketByStaff({
      tokenHash,
      stationId: selectedStationId,
      notes: staffNotes.trim() || undefined
    });
    setIsRedeeming(false);

    if (result.success && result.checkinId) {
      const assigned = stations.find((s) => s.id === selectedStationId);
      setVerificationState('VALID');
      setRedemptionReceipt({
        checkinId: result.checkinId,
        bookingCode: result.bookingCode || ticketDetails?.bookingCode || 'N/A',
        ticketReference: result.ticketReference || ticketDetails?.ticketReference || 'N/A',
        stationId: result.stationId || selectedStationId,
        stationName: assigned?.name || 'Assigned Station',
        checkedInAt: result.checkedInAt || new Date().toISOString()
      });
      showToast({ type: 'success', title: 'Check-In Complete', message: `Station ${assigned?.name || ''} successfully allocated.` });
      loadRecentCheckIns();
    } else {
      setVerificationState(result.state);
      setStatusMessage(result.message || 'Check-in redemption failed.');
      showToast({ type: 'error', title: 'Redemption Rejected', message: result.message || 'Could not complete check-in.' });
    }
  };

  // Reset for next customer
  const handleReset = () => {
    setVerificationState(null);
    setStatusMessage(null);
    setTicketDetails(null);
    setTokenHash(null);
    setRedemptionReceipt(null);
    setManualInput('');
    setStaffNotes('');
    setSelectedStationId('');
  };

  // 1. Loading Auth State
  if (isAuthLoading) {
    return (
      <Card variant="interactive" className="p-8 text-center max-w-xl mx-auto space-y-4">
        <RefreshCw className="w-8 h-8 text-brand-cyan animate-spin mx-auto" />
        <div className="text-sm font-semibold text-foreground">Verifying Staff Privileges...</div>
        <p className="text-xs text-foreground-subtle">Connecting to lounge authentication service...</p>
      </Card>
    );
  }

  // 2. Unauthenticated State
  if (!isAuthenticated) {
    return (
      <Card variant="interactive" className="p-8 text-center max-w-xl mx-auto space-y-4 border-status-error/30 bg-surface/95">
        <div className="w-12 h-12 rounded-full bg-status-error/10 border border-status-error/30 text-status-error flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold font-heading text-foreground">Staff Login Required</h2>
        <p className="text-xs text-foreground-subtle max-w-md mx-auto leading-relaxed">
          The digital check-in terminal is restricted to authorized lounge staff, managers, and game masters. Please log in with your credentials to access this terminal.
        </p>
        <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2.5">
          <Button variant="primary" size="sm" onClick={() => setAuthModalOpen(true)}>
            Sign In to Staff Portal
          </Button>
          {!isSupabaseConfigured() && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => enterPreviewRole('staff')}
              className="border-amber-500/40 text-amber-300 hover:bg-amber-500/10"
            >
              Preview Check-In Terminal
            </Button>
          )}
        </div>
        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          defaultMode="signin"
          onSuccess={() => {
            refreshProfile();
          }}
        />
      </Card>
    );
  }

  // 3. Unauthorized State (Authenticated Customer without Staff Role)
  if (!isStaff) {
    return (
      <Card variant="interactive" className="p-8 text-center max-w-xl mx-auto space-y-4 border-status-error/30 bg-surface/95">
        <div className="w-12 h-12 rounded-full bg-status-error/10 border border-status-error/30 text-status-error flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold font-heading text-foreground">Unauthorized Terminal Access</h2>
        <p className="text-xs text-foreground-subtle max-w-md mx-auto leading-relaxed">
          Your account ({user?.email || 'Customer'}) has role <span className="font-mono text-brand-cyan font-bold">customer</span>. Only authorized staff and lounge managers can perform digital ticket validation and station allocation.
        </p>
      </Card>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Staff Identity Ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-surface/80 border border-border/60">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-brand-cyan/10 border border-brand-cyan/30 text-brand-cyan flex items-center justify-center font-bold font-mono text-sm">
            {profile?.full_name ? profile.full_name.slice(0, 2).toUpperCase() : 'ST'}
          </div>
          <div>
            <div className="text-xs font-semibold text-foreground flex items-center gap-2">
              <span>{profile?.full_name || user?.email || 'Lounge Staff'}</span>
              <Badge variant="blue" className="text-[10px] font-mono uppercase tracking-wider py-0 px-2">
                {profile?.role || 'STAFF'}
              </Badge>
            </div>
            <div className="text-[11px] text-foreground-subtle font-mono">
              Terminal: Reception Station Master
            </div>
          </div>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={handleReset}
          className="text-xs text-foreground-subtle hover:text-foreground gap-1.5"
          title="Reset Scanner"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Terminal</span>
        </Button>
      </div>

      {/* Main Terminal Workspace */}
      {!redemptionReceipt ? (
        <Card variant="interactive" className="p-5 sm:p-7 space-y-6 rounded-3xl bg-surface/95 border-border/80 shadow-2xl">
          {/* Header & Modes Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
                COUNTER CHECK-IN TERMINAL
              </div>
              <h2 className="text-xl sm:text-2xl font-bold font-heading text-foreground mt-0.5">
                Scan or Enter Digital Ticket
              </h2>
            </div>

            {/* Input Mode Selector */}
            <div className="flex items-center p-1 rounded-xl bg-surface-subtle border border-border/60 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('scan')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  activeTab === 'scan'
                    ? 'bg-brand-cyan text-black font-semibold shadow-md'
                    : 'text-foreground-subtle hover:text-foreground'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Camera Scan</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('manual')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  activeTab === 'manual'
                    ? 'bg-brand-cyan text-black font-semibold shadow-md'
                    : 'text-foreground-subtle hover:text-foreground'
                }`}
              >
                <Search className="w-3.5 h-3.5" />
                <span>Manual Entry</span>
              </button>
            </div>
          </div>

          {/* SCANNER VIEW */}
          {activeTab === 'scan' && (
            <div className="space-y-4">
              <StaffCameraScanner
                isScanning={!ticketDetails && !isVerifying}
                onScan={(val) => {
                  handleVerify(val);
                }}
              />
              <p className="text-center text-[11px] text-foreground-subtle font-mono">
                Position customer&apos;s digital ticket QR pass within the viewfinder box.
              </p>
            </div>
          )}

          {/* MANUAL ENTRY VIEW */}
          {activeTab === 'manual' && (
            <div className="space-y-4 max-w-lg mx-auto">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleVerify(manualInput);
                }}
                className="space-y-3"
              >
                <FormField
                  label="Ticket Reference / Booking Code / Token"
                  required
                  hint="e.g. TCK-XXXX-PS5, BKG-XXXX, or paste 64-character verification token"
                >
                  <div className="flex gap-2">
                    <Input
                      value={manualInput}
                      onChange={(e) => setManualInput(e.target.value)}
                      placeholder="Enter ticket code or token..."
                      className="font-mono text-sm"
                      autoFocus
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={isVerifying || !manualInput.trim()}
                      className="gap-1.5 shrink-0 px-4"
                    >
                      {isVerifying ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Search className="w-4 h-4" />
                      )}
                      <span>Verify</span>
                    </Button>
                  </div>
                </FormField>
              </form>
            </div>
          )}

          {/* VERIFYING SPINNER */}
          {isVerifying && (
            <div className="p-6 rounded-2xl bg-surface-subtle border border-border/60 text-center space-y-2">
              <RefreshCw className="w-6 h-6 text-brand-cyan animate-spin mx-auto" />
              <div className="text-xs font-mono font-semibold text-foreground">
                Inspecting Cryptographic Ticket Pass...
              </div>
            </div>
          )}

          {/* STATE HANDLING BANNERS (Non-Valid States) */}
          {verificationState && verificationState !== 'VALID' && (
            <div className="space-y-4">
              {verificationState === 'ALREADY_REDEEMED' && (
                <div className="p-5 rounded-2xl bg-status-warning/10 border border-status-warning/30 space-y-2 text-status-warning">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <span>ALREADY REDEEMED • PREVIOUS CHECK-IN DETECTED</span>
                  </div>
                  <p className="text-xs leading-relaxed text-foreground-subtle">
                    {statusMessage || 'This ticket pass has already been redeemed and checked in at the lounge.'}
                  </p>
                  {ticketDetails && (
                    <div className="p-3 rounded-xl bg-surface border border-border/40 text-xs font-mono space-y-1 text-foreground">
                      <div>Pass Ref: {ticketDetails.ticketReference}</div>
                      <div>Booking: {ticketDetails.bookingCode}</div>
                      <div>Player: {ticketDetails.guestName}</div>
                      {ticketDetails.assignedStationName && (
                        <div>Assigned Bay: {ticketDetails.assignedStationName}</div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {verificationState === 'EXPIRED' && (
                <div className="p-5 rounded-2xl bg-status-error/10 border border-status-error/30 space-y-2 text-status-error">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <Clock className="w-5 h-5 shrink-0" />
                    <span>TICKET EXPIRED</span>
                  </div>
                  <p className="text-xs leading-relaxed text-foreground-subtle">
                    {statusMessage || 'This ticket has passed its scheduled duration plus grace period and is no longer valid for entry.'}
                  </p>
                </div>
              )}

              {verificationState === 'CANCELLED' && (
                <div className="p-5 rounded-2xl bg-status-error/10 border border-status-error/30 space-y-2 text-status-error">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <XCircle className="w-5 h-5 shrink-0" />
                    <span>BOOKING CANCELLED</span>
                  </div>
                  <p className="text-xs leading-relaxed text-foreground-subtle">
                    {statusMessage || 'This reservation was cancelled and the allocated capacity was released.'}
                  </p>
                </div>
              )}

              {verificationState === 'UNPAID' && (
                <div className="p-5 rounded-2xl bg-status-warning/10 border border-status-warning/30 space-y-2 text-status-warning">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <span>PAYMENT NOT CONFIRMED</span>
                  </div>
                  <p className="text-xs leading-relaxed text-foreground-subtle">
                    {statusMessage || 'This booking has unconfirmed payment. Physical check-in cannot proceed until authoritative payment verification occurs.'}
                  </p>
                </div>
              )}

              {verificationState === 'INVALID' && (
                <div className="p-5 rounded-2xl bg-status-error/10 border border-status-error/30 space-y-2 text-status-error">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <XCircle className="w-5 h-5 shrink-0" />
                    <span>INVALID / UNRECOGNIZED TICKET</span>
                  </div>
                  <p className="text-xs leading-relaxed text-foreground-subtle">
                    {statusMessage || 'No matching ticket or booking was located in the authoritative database.'}
                  </p>
                </div>
              )}

              {verificationState === 'STATION_OCCUPIED' && (
                <div className="p-5 rounded-2xl bg-status-warning/10 border border-status-warning/30 space-y-2 text-status-warning">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <span>STATION OCCUPIED</span>
                  </div>
                  <p className="text-xs leading-relaxed text-foreground-subtle">
                    Target gaming station is currently occupied by another active session. Please choose another station.
                  </p>
                </div>
              )}

              {verificationState === 'STATION_SLOT_CONFLICT' && (
                <div className="p-5 rounded-2xl bg-status-warning/10 border border-status-warning/30 space-y-2 text-status-warning">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <span>STATION SCHEDULE CONFLICT</span>
                  </div>
                  <p className="text-xs leading-relaxed text-foreground-subtle">
                    Station schedule overlaps with an existing reservation. Please select a different available bay.
                  </p>
                </div>
              )}

              <Button variant="outline" size="sm" onClick={handleReset} className="w-full justify-center">
                Scan Another Pass
              </Button>
            </div>
          )}

          {/* VALID TICKET & STATION ASSIGNMENT PANEL */}
          {verificationState === 'VALID' && ticketDetails && (
            <div className="space-y-6 pt-2 border-t border-border/60">
              {/* Ticket Summary Badge */}
              <div className="p-4 rounded-2xl bg-status-success/10 border border-status-success/30 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-6 h-6 text-status-success shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-foreground font-mono">
                      PASS VERIFIED: {ticketDetails.ticketReference}
                    </div>
                    <div className="text-[11px] text-foreground-subtle font-mono">
                      Booking Ref: {ticketDetails.bookingCode} • Paid: {formatINR(ticketDetails.totalAmount)}
                    </div>
                  </div>
                </div>
                <Badge variant="success" className="font-mono text-xs uppercase">
                  READY FOR CHECK-IN
                </Badge>
              </div>

              {/* Minimal Operational Booking Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-surface-subtle border border-border/40">
                  <div className="text-[11px] text-foreground-subtle flex items-center gap-1 mb-1">
                    <User className="w-3 h-3 text-brand-cyan" />
                    <span>Player Name</span>
                  </div>
                  <div className="font-semibold text-foreground truncate">{ticketDetails.guestName}</div>
                </div>

                <div className="p-3 rounded-xl bg-surface-subtle border border-border/40">
                  <div className="text-[11px] text-foreground-subtle flex items-center gap-1 mb-1">
                    <Layers className="w-3 h-3 text-brand-cyan" />
                    <span>Experience</span>
                  </div>
                  <div className="font-semibold text-foreground">{ticketDetails.categoryName}</div>
                </div>

                <div className="p-3 rounded-xl bg-surface-subtle border border-border/40 col-span-2 sm:col-span-1">
                  <div className="text-[11px] text-foreground-subtle flex items-center gap-1 mb-1">
                    <Clock className="w-3 h-3 text-brand-cyan" />
                    <span>Duration & Window</span>
                  </div>
                  <div className="font-semibold text-foreground font-mono">
                    {ticketDetails.durationMinutes}m ({new Date(ticketDetails.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
                  </div>
                </div>
              </div>

              {/* Physical Station Assignment Selector */}
              <div className="space-y-3 p-5 rounded-2xl bg-surface-subtle/70 border border-border/60">
                <div className="flex items-center justify-between">
                  <label htmlFor="station-select" className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Monitor className="w-4 h-4 text-brand-cyan" />
                    <span>Assign Physical Station / Resource</span>
                  </label>
                  {isLoadingStations && (
                    <span className="text-[11px] text-foreground-subtle font-mono flex items-center gap-1">
                      <RefreshCw className="w-3 h-3 animate-spin" /> Loading stations...
                    </span>
                  )}
                </div>

                {/* ZERO STATIONS STATE (STRICT AUDIT REQUIREMENT) */}
                {stations.length === 0 && !isLoadingStations ? (
                  <div className="p-4 rounded-xl bg-surface border border-border/60 text-center space-y-1.5">
                    <AlertTriangle className="w-5 h-5 text-status-warning mx-auto" />
                    <div className="text-xs font-semibold text-foreground">
                      No stations are currently configured.
                    </div>
                    <p className="text-[11px] text-foreground-subtle leading-relaxed max-w-sm mx-auto">
                      Physical station inventory has not yet been registered in the database for this category. Lounge management must create station records before assignment can complete.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <select
                      id="station-select"
                      value={selectedStationId}
                      onChange={(e) => setSelectedStationId(e.target.value)}
                      aria-label="Select physical station"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-border/80 text-foreground text-xs font-mono focus:outline-none focus:ring-2 focus:ring-brand-cyan"
                    >
                      <option value="" disabled>
                        -- Select an active station bay --
                      </option>
                      {stations.map((st) => (
                        <option
                          key={st.id}
                          value={st.id}
                          disabled={st.status === 'occupied' || st.status === 'maintenance' || st.status === 'offline'}
                        >
                          {st.stationCode} - {st.name} ({st.status.toUpperCase()})
                        </option>
                      ))}
                    </select>

                    {/* Staff Operational Notes */}
                    <div>
                      <Input
                        value={staffNotes}
                        onChange={(e) => setStaffNotes(e.target.value)}
                        placeholder="Staff notes (e.g. Extra controller given, headset inspected)..."
                        className="text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* Confirm Redemption CTA */}
                <div className="pt-2">
                  <Button
                    variant="primary"
                    size="md"
                    className="w-full justify-center gap-2 py-3 font-semibold"
                    disabled={isRedeeming || stations.length === 0 || !selectedStationId}
                    onClick={handleRedeemTicket}
                  >
                    {isRedeeming ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Authorizing Check-In in Supabase...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4" />
                        <span>Confirm Check-In & Allocate Station</span>
                        <ArrowRight className="w-4 h-4 ml-auto" />
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </Card>
      ) : (
        /* SUCCESS RECEIPT VIEW */
        <Card variant="interactive" className="p-6 sm:p-8 space-y-6 rounded-3xl bg-surface/95 border-status-success/30 shadow-2xl text-center">
          <div className="w-14 h-14 rounded-full bg-status-success/10 border border-status-success/30 text-status-success flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>

          <div className="space-y-1">
            <div className="text-xs font-mono uppercase tracking-widest text-status-success font-semibold">
              SERVER AUTHORIZATION CONFIRMED
            </div>
            <h2 className="text-2xl font-bold font-heading text-foreground">
              Customer Checked In Successfully
            </h2>
            <p className="text-xs text-foreground-subtle max-w-sm mx-auto">
              Physical station has been locked and digital ticket status updated to redeemed.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-surface border border-border/60 max-w-md mx-auto text-xs font-mono space-y-2 text-left">
            <div className="flex justify-between border-b border-border/40 pb-2">
              <span className="text-foreground-subtle">Assigned Bay:</span>
              <span className="font-bold text-brand-cyan">{redemptionReceipt.stationName}</span>
            </div>
            <div className="flex justify-between border-b border-border/40 pb-2">
              <span className="text-foreground-subtle">Booking Code:</span>
              <span className="text-foreground font-semibold">{redemptionReceipt.bookingCode}</span>
            </div>
            <div className="flex justify-between border-b border-border/40 pb-2">
              <span className="text-foreground-subtle">Ticket Ref:</span>
              <span className="text-foreground">{redemptionReceipt.ticketReference}</span>
            </div>
            <div className="flex justify-between pt-1">
              <span className="text-foreground-subtle">Check-in Time:</span>
              <span className="text-foreground">{new Date(redemptionReceipt.checkedInAt).toLocaleTimeString()}</span>
            </div>
          </div>

          <div className="pt-2">
            <Button
              variant="primary"
              size="md"
              className="w-full sm:w-auto px-8 justify-center gap-2"
              onClick={handleReset}
            >
              <span>Check In Next Player</span>
            </Button>
          </div>
        </Card>
      )}

      {/* Recent Check-Ins Activity Ledger */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs px-1">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-foreground font-mono uppercase tracking-wider">
              Today&apos;s Lounge Check-Ins
            </span>
            <Link
              to="/admin/stations"
              className="text-[11px] text-brand-cyan hover:underline font-mono"
            >
              (Live Bays & Checkout →)
            </Link>
          </div>
          <button
            type="button"
            onClick={loadRecentCheckIns}
            className="text-foreground-subtle hover:text-foreground text-[11px] inline-flex items-center gap-1"
          >
            <RefreshCw className={`w-3 h-3 ${isLoadingRecent ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {recentCheckIns.length === 0 ? (
          <div className="p-4 rounded-xl bg-surface/50 border border-border/40 text-center text-xs text-foreground-subtle font-mono">
            No check-in entries logged yet today.
          </div>
        ) : (
          <div className="space-y-2">
            {recentCheckIns.map((item) => {
              const isCompleted = item.status === 'completed';
              const isOvertime = item.status === 'overtime';
              return (
                <div
                  key={item.id}
                  className="p-3 rounded-xl bg-surface/80 border border-border/40 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-foreground font-mono">{item.bookingCode}</div>
                    <div className="text-[11px] text-foreground-subtle">
                      {item.guestName} • {item.categoryName} • Bay: {item.stationCode}
                    </div>
                  </div>
                  <div className="text-right">
                    <Badge
                      variant={isCompleted ? 'muted' : isOvertime ? 'warning' : 'success'}
                      className="text-[10px] font-mono py-0 uppercase"
                    >
                      {item.status || 'ACTIVE'}
                    </Badge>
                    <div className="text-[10px] text-foreground-subtle font-mono mt-1">
                      {new Date(item.checkedInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
