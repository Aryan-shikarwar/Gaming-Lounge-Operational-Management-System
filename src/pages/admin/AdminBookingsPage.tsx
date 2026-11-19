import React, { useState, useEffect, useCallback } from 'react';
import {
  CalendarCheck,
  Plus,
  RefreshCw,
  AlertTriangle,
  Clock,
  X,
  User,
  CalendarX,
  CheckCircle2
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { FormField } from '../../components/ui/FormField';
import { useToast } from '../../components/ui/useToast';
import {
  fetchAdminStations,
  fetchAdminBookings,
  createManualBooking,
  createAdminOverrideBooking,
  checkExtensionAvailability,
  calculateAuthoritativeBookingRate,
  maskPhoneNumber,
  type AdminStationItem,
  type AdminBookingItem,
  type SessionExtensionResult
} from '../../services/adminService';
import { fetchStationCategories, type StationCategoryItem } from '../../services/bookingDomainService';
import { formatINR, formatTimeDisplay } from '../../lib/utils';
import { CancelBookingModal } from '../../components/admin/CancelBookingModal';

export const AdminBookingsPage: React.FC = () => {
  const { showToast } = useToast();
  const [stations, setStations] = useState<AdminStationItem[]>([]);
  const [categories, setCategories] = useState<StationCategoryItem[]>([]);
  const [bookings, setBookings] = useState<AdminBookingItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Cancellation Modal State
  const [selectedCancelBooking, setSelectedCancelBooking] = useState<AdminBookingItem | null>(null);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);

  // Manual Booking & Override Modal State
  const [isOverrideModalOpen, setIsOverrideModalOpen] = useState(false);
  const [overrideType, setOverrideType] = useState<'MANUAL_BOOKING' | 'TECHNICAL_BLOCK' | 'MAINTENANCE'>('MANUAL_BOOKING');
  const [overrideCategory, setOverrideCategory] = useState('');
  const [overrideStation, setOverrideStation] = useState('');
  const [overrideStartTime, setOverrideStartTime] = useState('');
  const [overrideDuration, setOverrideDuration] = useState<30 | 60>(60);
  const [overrideGuestName, setOverrideGuestName] = useState('');
  const [overrideGuestPhone, setOverrideGuestPhone] = useState('');
  const [overrideGuestEmail, setOverrideGuestEmail] = useState('');
  const [extraControllers, setExtraControllers] = useState<number>(0);
  const [hasSteeringWheel, setHasSteeringWheel] = useState<boolean>(false);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'counter_upi' | 'card' | 'unpaid'>('cash');
  const [paymentStatus, setPaymentStatus] = useState<'paid' | 'unpaid'>('unpaid');
  const [overrideNotes, setOverrideNotes] = useState('');
  const [isSubmittingOverride, setIsSubmittingOverride] = useState(false);

  // Extension Checker Tool State
  const [extensionStationId, setExtensionStationId] = useState('');
  const [extensionMinutes, setExtensionMinutes] = useState<30 | 60>(30);
  const [extensionResult, setExtensionResult] = useState<SessionExtensionResult | null>(null);
  const [isCheckingExtension, setIsCheckingExtension] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [stList, catList, bList] = await Promise.all([
        fetchAdminStations(),
        fetchStationCategories(),
        fetchAdminBookings({ status: statusFilter })
      ]);
      setStations(stList);
      setCategories(catList);
      setBookings(bList);
      if (catList.length > 0 && !overrideCategory) {
        setOverrideCategory(catList[0].id);
      }
      const now = new Date();
      setOverrideStartTime(new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Unable to load booking operations',
        message: err instanceof Error ? err.message : 'Station and booking data could not be loaded.'
      });
    } finally {
      setIsLoading(false);
    }
  }, [overrideCategory, showToast, statusFilter]);

  useEffect(() => {
    let isMounted = true;
    Promise.all([
      fetchAdminStations(),
      fetchStationCategories(),
      fetchAdminBookings({ status: statusFilter })
    ]).then(([stList, catList, bList]) => {
      if (isMounted) {
        setStations(stList);
        setCategories(catList);
        setBookings(bList);
        if (catList.length > 0) {
          setOverrideCategory(catList[0].id);
        }
        const now = new Date();
        setOverrideStartTime(new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
        setIsLoading(false);
      }
    }).catch((err) => {
      console.warn('Failed to load admin bookings data:', err);
      if (isMounted) {
        showToast({
          type: 'error',
          title: 'Unable to load booking operations',
          message: err instanceof Error ? err.message : 'Station and booking data could not be loaded.'
        });
        setIsLoading(false);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [showToast, statusFilter]);

  // Selected Category Info for Live Pricing
  const selectedCategoryObj = categories.find((c) => c.id === overrideCategory);
  const selectedCategorySlug = (selectedCategoryObj?.slug || 'ps5') as 'ps5' | 'ps4' | 'pool';

  const livePriceCalculation = calculateAuthoritativeBookingRate(
    selectedCategorySlug,
    overrideDuration,
    extraControllers,
    hasSteeringWheel
  );

  const handleCreateOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideCategory || !overrideStartTime || !overrideGuestName.trim()) {
      showToast({ type: 'warning', title: 'Missing Required Fields', message: 'Category, start time, and player name are required.' });
      return;
    }

    setIsSubmittingOverride(true);

    if (overrideType === 'MANUAL_BOOKING') {
      const result = await createManualBooking({
        categoryId: overrideCategory,
        stationId: overrideStation || undefined,
        startTime: new Date(overrideStartTime).toISOString(),
        durationMinutes: overrideDuration,
        guestName: overrideGuestName.trim(),
        guestPhone: overrideGuestPhone.trim() || 'COUNTER-WALKIN',
        guestEmail: overrideGuestEmail.trim() || undefined,
        extraControllers,
        hasSteeringWheel,
        paymentMethod,
        paymentStatus,
        staffNotes: overrideNotes.trim() || undefined
      });
      setIsSubmittingOverride(false);

      if (result.success && result.bookingCode) {
        showToast({
          type: 'success',
          title: 'Manual Booking Registered',
          message: `${result.bookingCode} confirmed for ${overrideGuestName.trim()} (${formatINR(result.totalAmount || 0)}).`
        });
        setIsOverrideModalOpen(false);
        resetModalFields();
        loadData();
      } else {
        showToast({
          type: 'error',
          title: 'Booking Failed',
          message: result.error || 'Failed to register manual booking.'
        });
      }
    } else {
      // Technical or Maintenance zero-cost block
      const result = await createAdminOverrideBooking({
        overrideType,
        categoryId: overrideCategory,
        stationId: overrideStation || undefined,
        startTime: new Date(overrideStartTime).toISOString(),
        durationMinutes: overrideDuration,
        guestName: overrideGuestName.trim(),
        guestPhone: overrideGuestPhone.trim() || undefined,
        notes: overrideNotes.trim() || undefined
      });
      setIsSubmittingOverride(false);

      if (result.success && result.bookingCode) {
        showToast({
          type: 'success',
          title: 'Override Block Created',
          message: `${overrideType} registered as ${result.bookingCode}.`
        });
        setIsOverrideModalOpen(false);
        resetModalFields();
        loadData();
      } else {
        showToast({
          type: 'error',
          title: 'Conflict Detected',
          message: result.error || 'Could not create reservation override.'
        });
      }
    }
  };

  const resetModalFields = () => {
    setOverrideGuestName('');
    setOverrideGuestPhone('');
    setOverrideGuestEmail('');
    setExtraControllers(0);
    setHasSteeringWheel(false);
    setPaymentStatus('unpaid');
    setPaymentMethod('cash');
    setOverrideNotes('');
  };

  const handleOpenCancelModal = (booking: AdminBookingItem) => {
    setSelectedCancelBooking(booking);
    setIsCancelModalOpen(true);
  };

  const handleCheckExtension = async () => {
    if (!extensionStationId) {
      showToast({ type: 'warning', title: 'Station Required', message: 'Select a physical station to test extension capacity.' });
      return;
    }

    setIsCheckingExtension(true);
    const nowIso = new Date().toISOString();
    const result = await checkExtensionAvailability(extensionStationId, nowIso, extensionMinutes);
    setIsCheckingExtension(false);
    setExtensionResult(result);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
            COUNTER OPERATIONS & DISPATCH
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-foreground mt-0.5">
            Bookings & Manual Overrides
          </h1>
          <p className="text-xs text-foreground-subtle mt-1">
            Authoritative manual bookings (walk-ins, phone, Instagram DM), cancellation, and GiST conflict protection.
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
            onClick={() => setIsOverrideModalOpen(true)}
            className="text-xs gap-1.5 font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Register Manual Booking</span>
          </Button>
        </div>
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'all', label: 'All Bookings' },
          { id: 'confirmed', label: 'Confirmed' },
          { id: 'checked_in', label: 'Checked In' },
          { id: 'completed', label: 'Completed' },
          { id: 'cancelled', label: 'Cancelled' }
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setStatusFilter(f.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
              statusFilter === f.id
                ? 'bg-brand-cyan text-black font-semibold'
                : 'bg-surface border border-border/60 text-foreground-subtle hover:text-foreground'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Section 1: Bookings Ledger */}
      <div className="space-y-4">
        <div className="flex items-center justify-between text-xs px-1 font-mono">
          <span className="font-semibold text-foreground uppercase tracking-wider">
            Reservations Ledger ({bookings.length})
          </span>
          <span className="text-foreground-subtle">
            Authoritative Server State
          </span>
        </div>

        {isLoading ? (
          <div className="p-12 text-center text-xs text-foreground-subtle space-y-2">
            <RefreshCw className="w-6 h-6 animate-spin text-brand-cyan mx-auto" />
            <div>Loading bookings ledger from Supabase...</div>
          </div>
        ) : bookings.length === 0 ? (
          <Card variant="interactive" className="p-8 text-center space-y-3">
            <CalendarCheck className="w-8 h-8 text-foreground-subtle mx-auto opacity-50" />
            <h4 className="text-sm font-bold text-foreground">Zero Active Production Bookings</h4>
            <p className="text-xs text-foreground-subtle max-w-md mx-auto leading-relaxed">
              In accordance with permanent engineering rules, no fake reservations are inserted. All bookings appear dynamically as customers or staff register them.
            </p>
            <div className="pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsOverrideModalOpen(true)}
                className="text-xs gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Record Walk-in Booking</span>
              </Button>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {bookings.map((b) => {
              const isEligibleForCancellation = ['confirmed', 'pending', 'payment_pending'].includes(b.status);
              return (
                <Card key={b.id} variant="interactive" className="p-5 space-y-3.5">
                  <div className="flex items-start justify-between gap-2 border-b border-border/40 pb-3">
                    <div>
                      <div className="font-mono text-xs font-bold text-brand-cyan">
                        {b.bookingCode}
                      </div>
                      <h4 className="text-base font-bold text-foreground mt-0.5 flex items-center gap-1.5">
                        <User className="w-4 h-4 text-brand-cyan" />
                        <span>{b.guestName}</span>
                      </h4>
                      <div className="text-[11px] text-foreground-subtle font-mono mt-0.5">
                        {maskPhoneNumber(b.guestPhone)}
                      </div>
                    </div>

                    <div className="text-right space-y-1">
                      <Badge
                        variant={
                          b.status === 'confirmed'
                            ? 'success'
                            : b.status === 'checked_in'
                            ? 'blue'
                            : b.status === 'completed'
                            ? 'muted'
                            : b.status === 'cancelled'
                            ? 'error'
                            : 'warning'
                        }
                        className="font-mono text-[10px] uppercase"
                      >
                        {b.status.toUpperCase()}
                      </Badge>
                      <div className="text-[10px] font-mono text-foreground-subtle">
                        {b.paymentStatus === 'paid' ? (
                          <span className="text-status-success font-semibold">PAID ({b.paymentMethod || 'COUNTER'})</span>
                        ) : (
                          <span className="text-amber-400">UNPAID</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-foreground-subtle bg-surface-subtle p-2.5 rounded-xl border border-border/40">
                    <div>
                      <span className="text-foreground-subtle/80 block uppercase text-[10px]">Experience</span>
                      <span className="text-foreground font-semibold">{b.categoryName}</span>
                    </div>
                    <div>
                      <span className="text-foreground-subtle/80 block uppercase text-[10px]">Station Bay</span>
                      <span className="text-foreground font-semibold">{b.stationCode || 'Flexible / Auto'}</span>
                    </div>
                    <div>
                      <span className="text-foreground-subtle/80 block uppercase text-[10px]">Start Time</span>
                      <span className="text-foreground">{formatTimeDisplay(b.startTime)}</span>
                    </div>
                    <div>
                      <span className="text-foreground-subtle/80 block uppercase text-[10px]">Duration</span>
                      <span className="text-foreground">{b.durationMinutes}m ({formatINR(b.totalAmount)})</span>
                    </div>
                  </div>

                  {b.cancellationReason && (
                    <div className="p-2 rounded-lg bg-status-error/10 border border-status-error/30 text-[11px] text-status-error font-mono">
                      <strong>Cancelled: </strong>{b.cancellationReason}
                    </div>
                  )}

                  {b.notes && (
                    <div className="text-[11px] text-foreground-subtle italic truncate">
                      Note: {b.notes}
                    </div>
                  )}

                  {/* Actions */}
                  {isEligibleForCancellation && (
                    <div className="pt-1">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleOpenCancelModal(b)}
                        className="w-full text-xs font-semibold gap-1.5 text-status-error hover:bg-status-error/10 border-status-error/30"
                      >
                        <CalendarX className="w-3.5 h-3.5" />
                        <span>Cancel Reservation</span>
                      </Button>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 2: Session Extension Feasibility Checker */}
      <div className="space-y-4 pt-4 border-t border-border/60">
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-foreground font-mono">
            Session Extension Capacity Checker
          </h3>
          <p className="text-xs text-foreground-subtle mt-0.5">
            Test whether an ongoing gaming session can safely be extended without conflicting with incoming reservations.
          </p>
        </div>

        <Card variant="interactive" className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <FormField label="Target Station Bay" required>
              <select
                value={extensionStationId}
                onChange={(e) => setExtensionStationId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border text-foreground font-mono"
              >
                <option value="">-- Select Physical Bay --</option>
                {stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.stationCode} - {s.name}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Requested Extension">
              <select
                value={extensionMinutes}
                onChange={(e) => setExtensionMinutes(parseInt(e.target.value, 10) as 30 | 60)}
                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border text-foreground font-mono"
              >
                <option value={30}>+30 Minutes Extension</option>
                <option value={60}>+60 Minutes (1 Hour) Extension</option>
              </select>
            </FormField>

            <div className="flex items-end">
              <Button
                variant="primary"
                size="md"
                onClick={handleCheckExtension}
                disabled={isCheckingExtension || !extensionStationId}
                className="w-full text-xs gap-1.5 font-semibold"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{isCheckingExtension ? 'Checking Capacity...' : 'Verify Feasibility'}</span>
              </Button>
            </div>
          </div>

          {extensionResult && (
            <div
              className={`p-3.5 rounded-xl border text-xs font-mono space-y-1 ${
                extensionResult.isAvailable
                  ? 'bg-status-success/10 border-status-success/40 text-status-success'
                  : 'bg-status-error/10 border-status-error/40 text-status-error'
              }`}
            >
              <div className="font-bold flex items-center gap-1.5">
                {extensionResult.isAvailable ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                <span>{extensionResult.isAvailable ? 'EXTENSION FEASIBLE' : 'EXTENSION CONFLICT'}</span>
              </div>
              <p className="text-[11px] leading-relaxed">{extensionResult.message}</p>
            </div>
          )}
        </Card>
      </div>

      {/* CREATE MANUAL BOOKING / OVERRIDE MODAL */}
      {isOverrideModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <Card variant="interactive" className="w-full max-w-lg p-6 space-y-5 rounded-3xl bg-surface border-border shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <CalendarCheck className="w-5 h-5 text-brand-cyan" />
                <div>
                  <h3 className="text-base font-bold text-foreground">Register Manual Booking / Override</h3>
                  <div className="text-[10px] text-brand-cyan font-mono">Authoritative Conflict Protection</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsOverrideModalOpen(false)}
                className="text-foreground-subtle hover:text-foreground p-1"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateOverride} className="space-y-4 text-xs">
              <FormField label="Classification" required>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'MANUAL_BOOKING', label: 'Walk-in / Phone' },
                    { id: 'TECHNICAL_BLOCK', label: 'Tech Block (₹0)' },
                    { id: 'MAINTENANCE', label: 'Maint Block (₹0)' }
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setOverrideType(t.id as any)}
                      className={`p-2 rounded-xl text-[11px] font-medium border text-center transition-colors ${
                        overrideType === t.id
                          ? 'bg-brand-cyan text-black font-bold border-brand-cyan shadow-sm'
                          : 'bg-surface-subtle border-border/60 text-foreground-subtle hover:text-foreground'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </FormField>

              <div className="grid grid-cols-2 gap-3">
                <FormField label="Experience Category" required>
                  <select
                    value={overrideCategory}
                    onChange={(e) => setOverrideCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border text-foreground font-mono"
                    required
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.slug.toUpperCase()})
                      </option>
                    ))}
                  </select>
                </FormField>

                <FormField label="Specific Station (Optional)">
                  <select
                    value={overrideStation}
                    onChange={(e) => setOverrideStation(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border text-foreground font-mono"
                  >
                    <option value="">Auto-Allocate or Flexible</option>
                    {stations
                      .filter((s) => !overrideCategory || s.categoryId === overrideCategory)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.stationCode} - {s.name}
                        </option>
                      ))}
                  </select>
                </FormField>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <FormField label="Start Date & Time" required>
                  <Input
                    type="datetime-local"
                    value={overrideStartTime}
                    onChange={(e) => setOverrideStartTime(e.target.value)}
                    className="font-mono text-xs"
                    required
                  />
                </FormField>

                <FormField label="Duration" required>
                  <select
                    value={overrideDuration}
                    onChange={(e) => setOverrideDuration(parseInt(e.target.value, 10) as 30 | 60)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border text-foreground font-mono"
                  >
                    <option value={30}>30 Minutes</option>
                    <option value={60}>60 Minutes (1 Hour)</option>
                  </select>
                </FormField>
              </div>

              {overrideType === 'MANUAL_BOOKING' && (
                <>
                  {/* Peripherals & Add-ons */}
                  <div className="p-3.5 rounded-2xl bg-surface-subtle border border-border/60 space-y-2">
                    <span className="font-semibold text-foreground block text-[11px] uppercase tracking-wider font-mono">
                      Gaming Add-Ons & Peripherals
                    </span>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] text-foreground-subtle block mb-1">
                          Extra Controllers (+₹30 each)
                        </label>
                        <select
                          value={extraControllers}
                          onChange={(e) => setExtraControllers(parseInt(e.target.value, 10))}
                          className="w-full px-3 py-1.5 rounded-xl bg-surface border border-border text-foreground font-mono"
                        >
                          <option value={0}>0 (Standard)</option>
                          <option value={1}>+1 Controller (₹30)</option>
                          <option value={2}>+2 Controllers (₹60)</option>
                          <option value={3}>+3 Controllers (₹90)</option>
                          <option value={4}>+4 Controllers (₹120)</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] text-foreground-subtle block mb-1">
                          Steering Wheel Rig (+₹50)
                        </label>
                        <button
                          type="button"
                          disabled={selectedCategorySlug !== 'ps5'}
                          onClick={() => setHasSteeringWheel(!hasSteeringWheel)}
                          className={`w-full py-1.5 px-3 rounded-xl border text-[11px] font-mono font-medium transition-colors ${
                            hasSteeringWheel
                              ? 'bg-brand-cyan text-black font-bold border-brand-cyan'
                              : 'bg-surface border-border text-foreground-subtle'
                          } ${selectedCategorySlug !== 'ps5' ? 'opacity-40 cursor-not-allowed' : ''}`}
                        >
                          {selectedCategorySlug !== 'ps5'
                            ? 'PS5 Only'
                            : hasSteeringWheel
                            ? 'Wheel Selected (+₹50)'
                            : 'No Wheel Rig'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Customer Information */}
                  <div className="grid grid-cols-2 gap-3">
                    <FormField label="Guest Name" required>
                      <Input
                        value={overrideGuestName}
                        onChange={(e) => setOverrideGuestName(e.target.value)}
                        placeholder="e.g. Rahul Sharma"
                        required
                      />
                    </FormField>

                    <FormField label="Contact Phone" required>
                      <Input
                        value={overrideGuestPhone}
                        onChange={(e) => setOverrideGuestPhone(e.target.value)}
                        placeholder="e.g. 9876543210"
                        className="font-mono"
                        required
                      />
                    </FormField>
                  </div>

                  {/* Payment Recording */}
                  <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-brand-cyan/5 border border-brand-cyan/20">
                    <FormField label="Payment Method">
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value as any)}
                        className="w-full px-3 py-1.5 rounded-xl bg-surface border border-border text-foreground font-mono"
                      >
                        <option value="cash">Cash at Counter</option>
                        <option value="counter_upi">Desk UPI QR</option>
                        <option value="card">Card Terminal</option>
                        <option value="unpaid">Pay Later</option>
                      </select>
                    </FormField>

                    <FormField label="Payment Status">
                      <select
                        value={paymentStatus}
                        onChange={(e) => setPaymentStatus(e.target.value as any)}
                        className="w-full px-3 py-1.5 rounded-xl bg-surface border border-border text-foreground font-mono font-semibold"
                      >
                        <option value="unpaid">Unpaid / Counter Tab</option>
                        <option value="paid">Settled Immediately</option>
                      </select>
                    </FormField>
                  </div>

                  {/* Authoritative Live Price Preview */}
                  <div className="p-3 rounded-xl bg-surface border border-border flex items-center justify-between font-mono">
                    <div className="text-[11px] text-foreground-subtle">
                      Rate: ₹{livePriceCalculation.baseStationAmount} + Addons: ₹{livePriceCalculation.addonsAmount}
                    </div>
                    <div className="text-sm font-bold text-foreground">
                      Total: <span className="text-brand-cyan">{formatINR(livePriceCalculation.totalAmount)}</span>
                    </div>
                  </div>
                </>
              )}

              {overrideType !== 'MANUAL_BOOKING' && (
                <FormField label="Block Title / Reason" required>
                  <Input
                    value={overrideGuestName}
                    onChange={(e) => setOverrideGuestName(e.target.value)}
                    placeholder="e.g. TV Repair / Tournament Setup"
                    required
                  />
                </FormField>
              )}

              <FormField label="Operational Notes" hint="Reason for reservation or special equipment requests">
                <Input
                  value={overrideNotes}
                  onChange={(e) => setOverrideNotes(e.target.value)}
                  placeholder="e.g. Booked via Instagram DM"
                />
              </FormField>

              <div className="pt-2 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsOverrideModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={isSubmittingOverride}
                  className="font-semibold"
                >
                  {isSubmittingOverride ? 'Registering...' : 'Confirm & Save'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* CANCELLATION MODAL */}
      <CancelBookingModal
        isOpen={isCancelModalOpen}
        onClose={() => {
          setIsCancelModalOpen(false);
          setSelectedCancelBooking(null);
        }}
        booking={selectedCancelBooking}
        onCancellationComplete={(bookingCode) => {
          showToast({
            type: 'info',
            title: 'Booking Cancelled',
            message: `Reservation ${bookingCode} has been cancelled and capacity freed.`
          });
          loadData();
        }}
      />
    </div>
  );
};
