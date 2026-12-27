import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Gamepad2,
  Plus,
  Minus,
  Check,
  ChevronRight,
  ChevronLeft,
  Info,
  AlertTriangle,
  Sparkles,
  Search,
  RotateCcw,
  User,
  Phone,
  Mail,
  UtensilsCrossed,
  ShieldCheck,
  RefreshCw,
  CheckCircle2
} from 'lucide-react';
import { Section } from '../components/ui/Section';
import { SectionHeading } from '../components/ui/SectionHeading';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Input } from '../components/ui/Input';
import { FormField } from '../components/ui/FormField';
import { useToast } from '../components/ui/useToast';
import { formatINR } from '../lib/utils';
import {
  calculateEstimatedPrice,
  createPendingBooking,
  getBookingByCode,
  bypassPaymentAndConfirmBooking,
  fetchStationCategories,
  type BookingDetails,
  type StationCategoryItem
} from '../services/bookingDomainService';
import {
  computeDayAvailability,
  type ComputedTimeSlot,
  type OperatingScheduleInfo
} from '../services/availabilityService';
import { getStationPricingTiers, type StationPricingTier } from '../services/stationsService';
import { getMenuItems } from '../services/menuService';
import { getCurrentProfile } from '../services/authService';
import type { MenuItem } from '../config/arenaosData';
import { BookingConfirmedPass } from '../features/booking/BookingConfirmedPass';
import { XpPreviewBadge } from '../features/booking/XpPreviewBadge';

export const BookPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCategory = (searchParams.get('station') as 'ps5' | 'ps4' | 'pool') || 'ps5';
  const queryRef = searchParams.get('ref');
  const isDemoMode = searchParams.get('demo') === 'true';
  const setIsDemoMode = useCallback((val: boolean) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (val) {
        next.set('demo', 'true');
      } else {
        next.delete('demo');
      }
      return next;
    });
  }, [setSearchParams]);
  const { showToast } = useToast();

  // Active Lookup Pass State (if navigating to existing booking)
  const [activeBooking, setActiveBooking] = useState<BookingDetails | null>(null);
  const [isLookingUpBooking, setIsLookingUpBooking] = useState(() => Boolean(queryRef));
  const [searchCodeInput, setSearchCodeInput] = useState(queryRef || '');
  const [lookupPhoneInput, setLookupPhoneInput] = useState('');
  const [requiresPhonePrompt, setRequiresPhonePrompt] = useState(false);

  // Wizard Step State (1: Experience, 2: Date & Slots, 3: Player Details, 4: Add-ons & Chow, 5: Review & Hold)
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);

  // Authoritative Database Entities
  const [categories, setCategories] = useState<StationCategoryItem[]>([]);
  const [pricingTiers, setPricingTiers] = useState<StationPricingTier[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [isLoadingEntities, setIsLoadingEntities] = useState(true);

  // Step 1: Experience & Duration
  const [selectedCategory, setSelectedCategory] = useState<'ps5' | 'ps4' | 'pool'>(
    ['ps5', 'ps4', 'pool'].includes(initialCategory) ? initialCategory : 'ps5'
  );
  const [duration, setDuration] = useState<30 | 60>(60);

  // Step 2: Date & Slots
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const today = new Date();
    return today.toISOString().split('T')[0];
  });
  const [availableSlots, setAvailableSlots] = useState<ComputedTimeSlot[]>([]);
  const [scheduleInfo, setScheduleInfo] = useState<OperatingScheduleInfo | null>(null);
  const [inventoryMessage, setInventoryMessage] = useState<string | null>(null);
  const [totalStations, setTotalStations] = useState<number>(0);
  const [isSlotLoading, setIsSlotLoading] = useState(false);
  const [slotFetchError, setSlotFetchError] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<ComputedTimeSlot | null>(null);

  // Step 3: Customer Details
  const [guestName, setGuestName] = useState<string>('');
  const [guestPhone, setGuestPhone] = useState<string>('');
  const [guestEmail, setGuestEmail] = useState<string>('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  // Step 4: Addons & Gamer Chow
  const [extraControllers, setExtraControllers] = useState<number>(0);
  const [hasSteeringWheelRaw, setHasSteeringWheel] = useState<boolean>(false);
  const hasSteeringWheel = selectedCategory === 'ps5' ? hasSteeringWheelRaw : false;
  const [selectedFoodIds, setSelectedFoodIds] = useState<string[]>([]);

  // Step 5: Submission & Hold Creation State
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Load Authoritative Database Entities on Mount
  useEffect(() => {
    let isMounted = true;
    async function loadAuthoritativeEntities() {
      setIsLoadingEntities(true);
      try {
        const [cats, tiers, menu, profile] = await Promise.all([
          fetchStationCategories(),
          getStationPricingTiers(),
          getMenuItems(),
          getCurrentProfile()
        ]);

        if (isMounted) {
          setCategories(cats);
          setPricingTiers(tiers);
          setMenuItems(menu);
          if (profile) {
            if (profile.full_name) setGuestName(profile.full_name);
            if (profile.phone) setGuestPhone(profile.phone);
          }
        }
      } catch (err) {
        console.warn('Error loading initial business entities:', err);
      } finally {
        if (isMounted) setIsLoadingEntities(false);
      }
    }

    loadAuthoritativeEntities();
    return () => {
      isMounted = false;
    };
  }, []);

  // 1. Direct Reference Lookup on URL parameter ?ref=
  useEffect(() => {
    if (!queryRef) return;
    let isCancelled = false;
    getBookingByCode(queryRef).then((res) => {
      if (isCancelled) return;
      setIsLookingUpBooking(false);
      if (res.success && res.booking) {
        setActiveBooking(res.booking);
      } else if (res.error?.includes('Unauthorized') || res.error?.includes('phone')) {
        setRequiresPhonePrompt(true);
        setSearchCodeInput(queryRef);
        showToast({
          type: 'warning',
          title: 'Verification Required',
          message: 'Please enter the phone number associated with this reservation.'
        });
      } else {
        showToast({
          type: 'error',
          title: 'Booking Not Found',
          message: res.error || 'Could not find booking reference.'
        });
      }
    });
    return () => {
      isCancelled = true;
    };
  }, [queryRef, showToast]);

  // 2. Authoritative Availability Matrix Computation
  useEffect(() => {
    let isCancelled = false;

    queueMicrotask(async () => {
      if (isCancelled) return;
      setIsSlotLoading(true);
      setSlotFetchError(null);
      setSelectedSlot(null);

      try {
        const matrix = await computeDayAvailability({
          dateString: selectedDate,
          categorySlug: selectedCategory,
          durationMinutes: duration,
          isDemoMode
        });
        if (!isCancelled) {
          setScheduleInfo(matrix.schedule);
          setAvailableSlots(matrix.slots);
          setInventoryMessage(matrix.message || null);
          setTotalStations(matrix.totalStations);
          setIsSlotLoading(false);
        }
      } catch {
        if (!isCancelled) {
          setSlotFetchError('Unable to connect to live booking engine. Please retry.');
          setAvailableSlots([]);
          setIsSlotLoading(false);
        }
      }
    });

    return () => {
      isCancelled = true;
    };
  }, [selectedDate, selectedCategory, duration, isDemoMode]);

  const handleRetrySlots = useCallback(() => {
    setIsSlotLoading(true);
    setSlotFetchError(null);
    setSelectedSlot(null);
    computeDayAvailability({
      dateString: selectedDate,
      categorySlug: selectedCategory,
      durationMinutes: duration,
      isDemoMode
    })
      .then((matrix) => {
        setScheduleInfo(matrix.schedule);
        setAvailableSlots(matrix.slots);
        setInventoryMessage(matrix.message || null);
        setTotalStations(matrix.totalStations);
        setIsSlotLoading(false);
      })
      .catch(() => {
        setSlotFetchError('Unable to connect to live booking engine. Please retry.');
        setAvailableSlots([]);
        setIsSlotLoading(false);
      });
  }, [selectedDate, selectedCategory, duration, isDemoMode]);

  // Next 7 Days Date Selector (Computed once on initialization)
  const [availableDates] = useState(() => {
    const dates = [];
    const today = new Date();
    for (let i = 0; i < 7; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() + i);
      const isoStr = d.toISOString().split('T')[0];
      const weekday = d.toLocaleDateString('en-IN', { weekday: 'short' });
      const dayNum = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      dates.push({ iso: isoStr, label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : weekday, sub: dayNum });
    }
    return dates;
  });

  // Authoritative Pricing Map derived from database pricing_tiers
  const authoritativeRates = useMemo(() => {
    const ratesMap: Record<string, Record<30 | 60, number>> = {
      ps5: { 30: 70, 60: 120 },
      ps4: { 30: 60, 60: 100 },
      pool: { 30: 100, 60: 180 }
    };

    for (const tier of pricingTiers) {
      if (ratesMap[tier.categorySlug]) {
        for (const rate of tier.rates) {
          if (rate.durationMinutes === 30 || rate.durationMinutes === 60) {
            ratesMap[tier.categorySlug][rate.durationMinutes] = rate.price;
          }
        }
      }
    }

    return ratesMap;
  }, [pricingTiers]);

  // Real-time Estimated Price Breakdown (UX only; verified on server)
  const estimatedPrice = useMemo(() => {
    return calculateEstimatedPrice({
      categorySlug: selectedCategory,
      durationMinutes: duration,
      extraControllersCount: extraControllers,
      hasSteeringWheel,
      selectedFoodItemIds: selectedFoodIds
    });
  }, [selectedCategory, duration, extraControllers, hasSteeringWheel, selectedFoodIds]);

  const handleToggleFood = (id: string) => {
    setSelectedFoodIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleLookupBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = searchCodeInput.trim().toUpperCase();
    if (!cleanCode) return;

    setIsLookingUpBooking(true);
    const res = await getBookingByCode(cleanCode, lookupPhoneInput.trim() || undefined);
    setIsLookingUpBooking(false);

    if (res.success && res.booking) {
      setActiveBooking(res.booking);
      setRequiresPhonePrompt(false);
      setSearchParams({ ref: res.booking.bookingCode });
    } else if (res.error?.includes('Unauthorized') || res.error?.includes('phone')) {
      setRequiresPhonePrompt(true);
      showToast({
        type: 'warning',
        title: 'Guest Phone Verification Required',
        message: 'Please provide the guest phone number registered with this booking.'
      });
    } else {
      showToast({
        type: 'error',
        title: 'Booking Not Found',
        message: res.error || `Could not find booking with code ${cleanCode}`
      });
    }
  };

  // Customer Details Validation
  const validateCustomerStep = (): boolean => {
    let isValid = true;
    setNameError(null);
    setPhoneError(null);
    setEmailError(null);

    const cleanName = guestName.trim();
    if (!cleanName || cleanName.length < 2) {
      setNameError('Please enter a valid player name (at least 2 characters).');
      isValid = false;
    }

    const cleanPhone = guestPhone.replace(/\D/g, '');
    if (!cleanPhone || cleanPhone.length < 10) {
      setPhoneError('Please enter a valid 10-digit mobile phone number.');
      isValid = false;
    }

    const cleanEmail = guestEmail.trim();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setEmailError('Please enter a valid email address or leave blank.');
      isValid = false;
    }

    return isValid;
  };

  const handleCreatePendingReservation = async () => {
    if (!selectedSlot) {
      showToast({
        type: 'warning',
        title: 'Time Slot Required',
        message: 'Please choose an available time slot.'
      });
      setStep(2);
      return;
    }

    if (!validateCustomerStep()) {
      showToast({
        type: 'warning',
        title: 'Player Details Required',
        message: 'Please complete your contact information.'
      });
      setStep(3);
      return;
    }

    setIsSubmitting(true);
    const result = await createPendingBooking({
      categorySlug: selectedCategory,
      durationMinutes: duration,
      startTime: selectedSlot.isoStartTime,
      guestName: guestName.trim(),
      guestPhone: guestPhone.trim(),
      guestEmail: guestEmail.trim() || undefined,
      extraControllersCount: extraControllers,
      hasSteeringWheel,
      selectedFoodItemIds: selectedFoodIds,
      isDemo: isDemoMode
    });

    if (result.success && result.bookingCode) {
      // Direct payment bypass: auto-mark payment successful and issue digital pass
      const bypassRes = await bypassPaymentAndConfirmBooking(result.bookingCode, guestPhone.trim());
      setIsSubmitting(false);

      showToast({
        type: 'success',
        title: 'Reservation Confirmed & Paid',
        message: `Digital Pass ${result.bookingCode} confirmed. Razorpay payment bypassed.`
      });

      // Query authoritative booking state to render confirmed pass
      const confirmedBooking = bypassRes.booking || (await getBookingByCode(result.bookingCode, guestPhone.trim())).booking;
      if (confirmedBooking) {
        setActiveBooking(confirmedBooking);
        setSearchParams((prev) => {
          const next = new URLSearchParams(prev);
          next.set('ref', confirmedBooking.bookingCode);
          if (isDemoMode) next.set('demo', 'true');
          return next;
        });
      }
    } else {
      setIsSubmitting(false);
      showToast({
        type: 'error',
        title: 'Reservation Failed',
        message: result.message || 'The selected slot could not be reserved.'
      });
      // Refresh slot availability upon conflict
      handleRetrySlots();
    }
  };

  return (
    <div className="min-h-screen py-8 sm:py-14">
      <Section className="relative z-10">
        <div className="max-w-4xl mx-auto space-y-6 sm:space-y-8">
          {/* Header & Quick Lookup */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border/60 pb-6">
            <div>
              <SectionHeading
                badge="LOUNGE RESERVATION PASS"
                title="Reserve Your Station"
                subtitle="Book high-performance PlayStation 5, PlayStation 4, and tournament pool table sessions with real-time bay allocation."
              />
            </div>

            {/* Quick Find Reference Code Search */}
            <form onSubmit={handleLookupBooking} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 self-stretch sm:self-auto">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-foreground-subtle absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="ARENAOS-BKG-XXXX..."
                  value={searchCodeInput}
                  onChange={(e) => setSearchCodeInput(e.target.value)}
                  aria-label="Booking Reference Code"
                  className="pl-8 pr-3 py-2 text-xs bg-surface-subtle border border-border/60 rounded-xl font-mono text-foreground focus:outline-none focus:border-brand-primary uppercase w-full sm:w-44"
                />
              </div>

              {requiresPhonePrompt && (
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-foreground-subtle absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    inputMode="tel"
                    placeholder="Phone (10 digits)..."
                    value={lookupPhoneInput}
                    onChange={(e) => setLookupPhoneInput(e.target.value)}
                    aria-label="Guest Phone Number"
                    className="pl-8 pr-3 py-2 text-xs bg-surface-subtle border border-brand-primary/60 rounded-xl font-mono text-foreground focus:outline-none focus:border-brand-primary w-full sm:w-40"
                  />
                </div>
              )}

              <Button type="submit" variant="outline" size="sm" disabled={isLookingUpBooking} className="text-xs">
                {isLookingUpBooking ? 'Searching...' : 'Find Pass'}
              </Button>
            </form>
          </div>

          {/* VIEW A: ACTIVE DIGITAL PASS VIEW */}
          {activeBooking ? (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setActiveBooking(null);
                    setSearchParams({});
                    setStep(1);
                  }}
                  className="text-xs text-foreground-subtle hover:text-foreground"
                >
                  <ChevronLeft className="w-4 h-4 mr-1" />
                  <span>Start New Booking</span>
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    if (activeBooking) {
                      const res = await getBookingByCode(activeBooking.bookingCode, activeBooking.guestPhone);
                      if (res.success && res.booking) {
                        setActiveBooking(res.booking);
                        showToast({ type: 'info', title: 'Pass Refreshed', message: 'Latest database state synchronized.' });
                      }
                    }
                  }}
                  className="text-xs gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Refresh Status</span>
                </Button>
              </div>

              <BookingConfirmedPass
                booking={activeBooking}
                onRefresh={async () => {
                  if (activeBooking) {
                    const res = await getBookingByCode(activeBooking.bookingCode, activeBooking.guestPhone);
                    if (res.success && res.booking) setActiveBooking(res.booking);
                  }
                }}
                onNewBooking={() => {
                  setActiveBooking(null);
                  setSearchParams({});
                  setStep(1);
                }}
              />
            </div>
          ) : (
            /* VIEW B: 5-STEP CUSTOMER BOOKING WIZARD */
            <div className="space-y-6 sm:space-y-8">
              {/* Client Demo Mode / Hardware Notice Banner */}
              {isDemoMode ? (
                <div className="p-4 rounded-2xl bg-brand-gold/15 border border-brand-gold/40 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm">
                  <div className="flex items-start gap-2.5">
                    <Sparkles className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-brand-gold font-mono uppercase tracking-wider flex items-center gap-2">
                        <span>Client Demonstration Mode Active</span>
                        <Badge variant="warning" className="text-[9px] py-0 px-1 font-mono uppercase font-bold">
                          DEMO ONLY — NOT REAL AVAILABILITY
                        </Badge>
                      </div>
                      <p className="text-foreground-subtle text-[11px] mt-0.5 leading-relaxed">
                        Demonstrating slot selection engine with deterministic test slots (11:00 AM – 11:00 PM IST; unconfirmed preview schedule) and isolated demo passes (<span className="font-mono text-foreground font-semibold">DEMO-BKG-...</span>). No production records or real payments are touched.
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setIsDemoMode(false);
                      setSearchParams((prev) => {
                        const next = new URLSearchParams(prev);
                        next.delete('demo');
                        return next;
                      });
                    }}
                    className="text-xs whitespace-nowrap border-brand-gold/40 text-brand-gold hover:bg-brand-gold/10 shrink-0"
                  >
                    Exit Demo Mode
                  </Button>
                </div>
              ) : (!scheduleInfo?.isConfirmed || totalStations === 0 || availableSlots.length === 0) ? (
                <div className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm">
                  <div className="flex items-start gap-2.5">
                    <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-blue-300 tracking-tight">
                        Hardware Inventory Notice ({totalStations} Physical Stations Configured)
                      </div>
                      <p className="text-foreground-subtle text-[11px] mt-0.5 leading-relaxed">
                        Lounge station inventory and operating hours are pending final client confirmation. You can switch to Client Demonstration Mode to test interactive slot selection, booking workflows, and isolated demo pass generation.
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setIsDemoMode(true);
                      setSearchParams((prev) => {
                        const next = new URLSearchParams(prev);
                        next.set('demo', 'true');
                        return next;
                      });
                    }}
                    className="text-xs whitespace-nowrap gap-1.5 shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Switch to Client Demo Slots</span>
                  </Button>
                </div>
              ) : null}

              {/* Step Progress Indicators */}
              <div className="overflow-x-auto pb-2 scrollbar-none" role="tablist" aria-label="Booking steps">
                <div className="flex items-center justify-between min-w-[500px] px-2 py-2 rounded-xl bg-surface-subtle/80 border border-border/80 text-xs font-sans">
                  {[
                    { s: 1, label: '1. Experience' },
                    { s: 2, label: '2. Date & Time' },
                    { s: 3, label: '3. Player' },
                    { s: 4, label: '4. Add-ons & Chow' },
                    { s: 5, label: '5. Summary & Hold' }
                  ].map((item) => (
                    <button
                      key={item.s}
                      type="button"
                      role="tab"
                      aria-selected={step === item.s}
                      onClick={() => item.s < step && setStep(item.s as any)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all ${
                        step === item.s
                          ? 'bg-brand-primary text-white font-semibold shadow-sm'
                          : step > item.s
                          ? 'text-foreground-muted hover:text-white hover:bg-white/5 cursor-pointer'
                          : 'text-foreground-subtle/50 cursor-default'
                      }`}
                    >
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* STEP 1: EXPERIENCE & DURATION */}
              {step === 1 && (
                <Card variant="interactive" className="p-5 sm:p-8 space-y-6">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-bold font-heading text-foreground">
                        Step 1: Choose Your Experience
                      </h3>
                      <p className="text-xs text-foreground-subtle mt-1">
                        Authoritative live pricing for lounge console bays and tournament pool tables.
                      </p>
                    </div>
                    {isLoadingEntities && (
                      <div className="text-[11px] font-mono text-brand-cyan flex items-center gap-1.5 animate-pulse shrink-0">
                        <RefreshCw className="w-3 h-3 animate-spin" />
                        <span>Syncing rates...</span>
                      </div>
                    )}
                  </div>

                  {/* Category Selection Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                    {[
                      {
                        slug: 'ps5',
                        fallbackTitle: 'PlayStation 5',
                        badge: 'NEXT-GEN 4K HDR',
                        fallbackDesc: 'Ultra 4K HDR displays with DualSense wireless haptics'
                      },
                      {
                        slug: 'ps4',
                        fallbackTitle: 'PlayStation 4',
                        badge: 'COUCH MULTIPLAYER',
                        fallbackDesc: 'Classic competitive fighting, sports, and multiplayer titles'
                      },
                      {
                        slug: 'pool',
                        fallbackTitle: 'Tournament Pool',
                        badge: 'REGULATION SLATE',
                        fallbackDesc: 'Precision slate 8-ball and 9-ball billiard tournament tables'
                      }
                    ].map((catDef) => {
                      const dbCat = categories.find((c) => c.slug === catDef.slug);
                      const cat = {
                        slug: catDef.slug,
                        title: dbCat?.name || catDef.fallbackTitle,
                        badge: catDef.badge,
                        desc: dbCat?.description || catDef.fallbackDesc
                      };
                      const isSelected = selectedCategory === cat.slug;
                      const catRates = authoritativeRates[cat.slug] || { 30: 70, 60: 120 };

                      return (
                        <div
                          key={cat.slug}
                          role="button"
                          tabIndex={0}
                          aria-pressed={isSelected}
                          onClick={() => setSelectedCategory(cat.slug as any)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedCategory(cat.slug as any);
                            }
                          }}
                          className={`p-5 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between ${
                            isSelected
                              ? 'bg-brand-primary/10 border-brand-primary shadow-lg shadow-brand-primary/10 ring-1 ring-brand-primary'
                              : 'bg-surface-subtle/60 border-border/60 hover:border-border'
                          }`}
                        >
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <Badge variant={isSelected ? 'blue' : 'muted'} className="text-[10px]">
                                {cat.badge}
                              </Badge>
                              {isSelected && <Check className="w-4 h-4 text-brand-primary" />}
                            </div>
                            <h4 className="font-bold text-base text-foreground font-heading">
                              {cat.title}
                            </h4>
                            <p className="text-xs text-foreground-subtle leading-relaxed">
                              {cat.desc}
                            </p>
                          </div>
                          <div className="mt-4 pt-3 border-t border-border/40 font-display text-xs font-semibold text-slate-200">
                            ₹{catRates[30]} / 30m • ₹{catRates[60]} / 1h
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Duration Selector */}
                  <div className="space-y-3 pt-2">
                    <label className="text-xs font-semibold text-foreground uppercase tracking-wider block">
                      Select Session Duration
                    </label>
                    <div className="grid grid-cols-2 gap-3 sm:gap-4 max-w-md">
                      {[30, 60].map((mins) => {
                        const price = authoritativeRates[selectedCategory]?.[mins as 30 | 60] || (mins === 30 ? 70 : 120);
                        return (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => setDuration(mins as 30 | 60)}
                            className={`p-3.5 rounded-xl border text-center transition-all ${
                              duration === mins
                                ? 'bg-brand-primary border-brand-primary text-white font-semibold shadow-sm'
                                : 'bg-surface-subtle border-border/60 text-foreground-muted hover:text-white hover:border-white/20 text-xs font-medium'
                            }`}
                          >
                            <div className="text-sm font-bold font-display">{mins} Minutes</div>
                            <div className="text-xs mt-0.5 opacity-80">{formatINR(price)}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Navigation */}
                  <div className="flex justify-end pt-4 border-t border-border/60">
                    <Button variant="primary" onClick={() => setStep(2)} className="gap-2">
                      <span>Continue to Date & Slots</span>
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </div>
                </Card>
              )}

              {/* STEP 2: DATE & TIME SLOTS */}
              {step === 2 && (
                <Card variant="interactive" className="p-5 sm:p-8 space-y-6">
                  <div>
                    <h3 className="text-lg font-bold font-heading text-foreground">
                      Step 2: Choose Date & Time Window
                    </h3>
                    <p className="text-xs text-foreground-subtle mt-1">
                      Real-time capacity verified by live Supabase availability engine.
                    </p>
                  </div>

                  {/* Date Selector Carousel */}
                  <div className="space-y-2">
                    <label className="text-xs font-mono font-semibold text-foreground uppercase tracking-wider block">
                      Reservation Date
                    </label>
                    <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
                      {availableDates.map((item) => (
                        <button
                          key={item.iso}
                          type="button"
                          onClick={() => setSelectedDate(item.iso)}
                          className={`p-2.5 rounded-xl border text-center transition-all ${
                            selectedDate === item.iso
                              ? 'bg-brand-primary/20 border-brand-primary text-foreground font-bold shadow-md'
                              : 'bg-surface-subtle/70 border-border/60 text-foreground-subtle hover:text-foreground'
                          }`}
                        >
                          <div className="text-[11px] font-mono uppercase">{item.label}</div>
                          <div className="text-xs font-bold mt-0.5 font-heading">{item.sub}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Inventory Notice Banner if stations are being configured */}
                  {inventoryMessage && (
                    <div className="p-4 rounded-xl bg-brand-gold/10 border border-brand-gold/30 text-xs text-brand-gold flex items-start gap-2.5">
                      <Info className="w-4 h-4 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <div className="font-semibold">Station Inventory Notice</div>
                        <p className="text-foreground-subtle text-[11px] leading-relaxed">
                          {inventoryMessage}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Network / Availability Fetch Error */}
                  {slotFetchError && (
                    <div className="p-4 rounded-xl bg-status-error/10 border border-status-error/30 text-xs text-status-error flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>{slotFetchError}</span>
                      </div>
                      <Button variant="outline" size="sm" onClick={handleRetrySlots} className="text-xs">
                        <RefreshCw className="w-3.5 h-3.5 mr-1" />
                        Retry
                      </Button>
                    </div>
                  )}

                  {/* Time Slots Grid */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-mono font-semibold text-foreground uppercase tracking-wider">
                          Available Start Times ({duration}m session)
                        </label>
                        {isDemoMode && (
                          <Badge variant="warning" className="text-[9px] py-0 px-1 font-mono uppercase font-bold">
                            DEMO ONLY — NOT REAL AVAILABILITY
                          </Badge>
                        )}
                      </div>
                      {scheduleInfo && (
                        <span className="text-[11px] font-mono text-foreground-subtle">
                          {scheduleInfo.openTime && scheduleInfo.closeTime
                            ? `${scheduleInfo.openTime} – ${scheduleInfo.closeTime} IST`
                            : isDemoMode
                            ? '11:00 AM – 11:00 PM IST (Preview Schedule)'
                            : 'Lounge Hours'}
                        </span>
                      )}
                    </div>

                    {isSlotLoading ? (
                      <div className="py-12 text-center text-xs font-mono text-foreground-subtle flex flex-col items-center gap-2 animate-pulse">
                        <RefreshCw className="w-5 h-5 animate-spin text-brand-cyan" />
                        <span>Checking real-time capacity with Supabase...</span>
                      </div>
                    ) : availableSlots.length === 0 ? (
                      <div className="p-8 text-center rounded-2xl bg-surface-subtle border border-border/60 space-y-2">
                        <AlertTriangle className="w-8 h-8 text-brand-gold mx-auto" />
                        <h4 className="text-sm font-bold text-foreground">No Slots Available for this Selection</h4>
                        <p className="text-xs text-foreground-subtle max-w-sm mx-auto">
                          Physical station inventory is being configured or all capacity is occupied. Please select another date or duration.
                        </p>
                        <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
                          <Button variant="outline" size="sm" onClick={handleRetrySlots} className="text-xs">
                            Refresh Capacity
                          </Button>
                          {!isDemoMode && (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => {
                                setIsDemoMode(true);
                                setSearchParams((prev) => {
                                  const next = new URLSearchParams(prev);
                                  next.set('demo', 'true');
                                  return next;
                                });
                              }}
                              className="text-xs gap-1.5"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>Switch to Client Demo Slots</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-h-72 overflow-y-auto pr-1">
                        {availableSlots.map((slot) => {
                          const isSelected = selectedSlot?.isoStartTime === slot.isoStartTime;
                          return (
                            <button
                              key={slot.isoStartTime}
                              type="button"
                              disabled={!slot.isAvailable}
                              onClick={() => setSelectedSlot(slot)}
                              className={`p-3 rounded-xl border text-left transition-all ${
                                isSelected
                                  ? 'bg-brand-primary border-brand-primary text-white shadow-sm ring-1 ring-brand-primary/50'
                                  : slot.isAvailable
                                  ? 'bg-surface-subtle border-border/60 text-foreground hover:border-white/30'
                                  : 'bg-surface-subtle/30 border-border/30 text-foreground-subtle/40 cursor-not-allowed opacity-60'
                              }`}
                            >
                              <div className="font-display text-xs font-bold">{slot.timeLabel}</div>
                              <div className="text-[10px] mt-1 text-foreground-subtle">
                                {slot.isAvailable
                                  ? `${slot.availableCapacity} bays open`
                                  : slot.unavailabilityReason === 'PAST_TIME'
                                  ? 'Past time'
                                  : 'Capacity full'}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Navigation */}
                  <div className="flex justify-between pt-4 border-t border-border/60">
                    <Button variant="outline" onClick={() => setStep(1)} className="gap-1.5">
                      <ChevronLeft className="w-4 h-4" />
                      <span>Back</span>
                    </Button>
                    <Button
                      variant="primary"
                      disabled={!selectedSlot}
                      onClick={() => setStep(3)}
                      className="gap-2"
                    >
                      <span>Continue to Player Details</span>
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </div>
                </Card>
              )}

              {/* STEP 3: CUSTOMER / PLAYER DETAILS */}
              {step === 3 && (
                <Card variant="interactive" className="p-5 sm:p-8 space-y-6">
                  <div>
                    <h3 className="text-lg font-bold font-heading text-foreground">
                      Step 3: Player Identification
                    </h3>
                    <p className="text-xs text-foreground-subtle mt-1">
                      Required for authoritative booking ownership, hold verification, and counter pass check-in.
                    </p>
                  </div>

                  <div className="space-y-4 max-w-md">
                    <FormField label="Player Full Name / Gamer Tag" required error={nameError || undefined}>
                      <div className="relative">
                        <User className="w-4 h-4 text-foreground-subtle absolute left-3 top-1/2 -translate-y-1/2" />
                        <Input
                          type="text"
                          autoComplete="name"
                          placeholder="e.g. Aarav Sharma"
                          value={guestName}
                          onChange={(e) => {
                            setGuestName(e.target.value);
                            if (nameError) setNameError(null);
                          }}
                          className="pl-9"
                        />
                      </div>
                    </FormField>

                    <FormField
                      label="Contact / WhatsApp Phone Number"
                      required
                      hint="Required for booking verification, check-in lookup, and hold management."
                      error={phoneError || undefined}
                    >
                      <div className="relative">
                        <Phone className="w-4 h-4 text-foreground-subtle absolute left-3 top-1/2 -translate-y-1/2" />
                        <Input
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          placeholder="10-digit mobile number (e.g. 9876543210)"
                          value={guestPhone}
                          onChange={(e) => {
                            setGuestPhone(e.target.value);
                            if (phoneError) setPhoneError(null);
                          }}
                          className="pl-9 font-mono"
                        />
                      </div>
                    </FormField>

                    <FormField
                      label="Email Address (Optional)"
                      hint="Used for booking confirmation receipts."
                      error={emailError || undefined}
                    >
                      <div className="relative">
                        <Mail className="w-4 h-4 text-foreground-subtle absolute left-3 top-1/2 -translate-y-1/2" />
                        <Input
                          type="email"
                          inputMode="email"
                          autoComplete="email"
                          placeholder="e.g. player@example.com"
                          value={guestEmail}
                          onChange={(e) => {
                            setGuestEmail(e.target.value);
                            if (emailError) setEmailError(null);
                          }}
                          className="pl-9"
                        />
                      </div>
                    </FormField>
                  </div>

                  {/* Privacy / Security Notice */}
                  <div className="p-3.5 rounded-xl bg-surface-subtle border border-border/40 text-xs text-foreground-subtle flex items-start gap-2 max-w-md">
                    <ShieldCheck className="w-4 h-4 text-status-success shrink-0 mt-0.5" />
                    <span>
                      Zero spam guarantee. Phone number is used exclusively for station verification and counter check-in authentication.
                    </span>
                  </div>

                  <div className="flex justify-between pt-4 border-t border-border/60">
                    <Button variant="outline" onClick={() => setStep(2)} className="gap-1.5">
                      <ChevronLeft className="w-4 h-4" />
                      <span>Back</span>
                    </Button>
                    <Button
                      variant="primary"
                      onClick={() => {
                        if (validateCustomerStep()) {
                          setStep(4);
                        }
                      }}
                      className="gap-2"
                    >
                      <span>Continue to Add-ons</span>
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </div>
                </Card>
              )}

              {/* STEP 4: PERIPHERAL ADD-ONS & GAMER CHOW */}
              {step === 4 && (
                <Card variant="interactive" className="p-5 sm:p-8 space-y-6">
                  <div>
                    <h3 className="text-lg font-bold font-heading text-foreground">
                      Step 4: Add-ons & Gamer Chow
                    </h3>
                    <p className="text-xs text-foreground-subtle mt-1">
                      Customize controllers, cockpit rigs, or pre-order fresh snacks for your session.
                    </p>
                  </div>

                  {/* Peripherals Section */}
                  <div className="space-y-3">
                    <div className="text-xs font-mono font-semibold text-foreground uppercase tracking-wider">
                      Hardware & Peripherals
                    </div>

                    <div className="space-y-3">
                      {/* Extra Controller Add-on */}
                      <div className="p-4 rounded-xl bg-surface-subtle border border-border/60 flex items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Gamepad2 className="w-4 h-4 text-brand-primary" />
                            <h4 className="font-bold text-sm text-foreground">Extra Wireless Controller</h4>
                            <Badge variant="muted" className="text-[10px]">₹30 each</Badge>
                          </div>
                          <p className="text-xs text-foreground-subtle">
                            DualSense or DualShock 4 wireless controller for multiplayer couch co-op.
                          </p>
                        </div>

                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            disabled={extraControllers <= 0}
                            onClick={() => setExtraControllers((prev) => Math.max(0, prev - 1))}
                            aria-label="Decrease extra controllers"
                            className="w-8 h-8 rounded-lg border border-border/60 bg-surface flex items-center justify-center text-foreground hover:bg-surface-subtle disabled:opacity-30"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="font-mono font-bold text-sm text-foreground w-4 text-center">
                            {extraControllers}
                          </span>
                          <button
                            type="button"
                            disabled={extraControllers >= 3}
                            onClick={() => setExtraControllers((prev) => Math.min(3, prev + 1))}
                            aria-label="Increase extra controllers"
                            className="w-8 h-8 rounded-lg border border-border/60 bg-surface flex items-center justify-center text-foreground hover:bg-surface-subtle disabled:opacity-30"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Steering Wheel Add-on (PS5 only) */}
                      <div
                        className={`p-4 rounded-xl border flex items-center justify-between gap-4 transition-all ${
                          selectedCategory === 'ps5'
                            ? 'bg-surface-subtle border-border/60'
                            : 'bg-surface-subtle/30 border-border/30 opacity-50 cursor-not-allowed'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Sparkles className="w-4 h-4 text-brand-cyan" />
                            <h4 className="font-bold text-sm text-foreground">Steering Wheel Cockpit Rig</h4>
                            <Badge variant="muted" className="text-[10px]">₹50</Badge>
                            {selectedCategory !== 'ps5' && (
                              <Badge variant="warning" className="text-[9px]">PS5 Only</Badge>
                            )}
                          </div>
                          <p className="text-xs text-foreground-subtle">
                            Force-feedback racing wheel and pedal cockpit setup for Gran Turismo.
                          </p>
                        </div>

                        <div className="shrink-0">
                          <button
                            type="button"
                            disabled={selectedCategory !== 'ps5'}
                            onClick={() => setHasSteeringWheel((prev) => !prev)}
                            className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold transition-all ${
                              hasSteeringWheel
                                ? 'bg-brand-primary text-white border-brand-primary shadow-sm'
                                : 'bg-surface border-border/60 text-foreground hover:bg-surface-subtle'
                            }`}
                          >
                            {hasSteeringWheel ? 'Added (+₹50)' : 'Add +₹50'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Gamer Chow Section */}
                  <div className="space-y-3 pt-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <UtensilsCrossed className="w-4 h-4 text-brand-gold" />
                        <span className="text-xs font-semibold text-foreground uppercase tracking-wider">
                          Gamer Chow Snack Bar
                        </span>
                      </div>
                      {selectedFoodIds.length > 0 && (
                        <Badge variant="blue" className="text-xs">
                          {selectedFoodIds.length} items ({formatINR(estimatedPrice.foodAmount)})
                        </Badge>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-1">
                      {menuItems.map((item) => {
                        const isAdded = selectedFoodIds.includes(item.id);
                        return (
                          <div
                            key={item.id}
                            role="button"
                            tabIndex={0}
                            aria-pressed={isAdded}
                            onClick={() => handleToggleFood(item.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleToggleFood(item.id);
                              }
                            }}
                            className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-start justify-between gap-3 ${
                              isAdded
                                ? 'bg-brand-primary/10 border-brand-primary'
                                : 'bg-surface-subtle border-border/60 hover:border-border'
                            }`}
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`w-2 h-2 rounded-full ${
                                    item.isVeg ? 'bg-status-success' : 'bg-status-error'
                                  }`}
                                />
                                <h5 className="font-bold text-xs text-foreground">{item.name}</h5>
                              </div>
                              <p className="text-[11px] text-foreground-subtle line-clamp-1">
                                {item.description}
                              </p>
                              <div className="font-display text-xs text-white font-semibold">
                                {formatINR(item.price)}
                              </div>
                            </div>

                            <div
                              className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${
                                isAdded
                                  ? 'bg-brand-primary border-brand-primary text-white'
                                  : 'border-border/60 bg-surface'
                              }`}
                            >
                              {isAdded && <Check className="w-3.5 h-3.5" />}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex justify-between pt-4 border-t border-border/60">
                    <Button variant="outline" onClick={() => setStep(3)} className="gap-1.5">
                      <ChevronLeft className="w-4 h-4" />
                      <span>Back</span>
                    </Button>
                    <Button variant="primary" onClick={() => setStep(5)} className="gap-2">
                      <span>Review Booking Summary</span>
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </div>
                </Card>
              )}

              {/* STEP 5: BOOKING SUMMARY & 10-MINUTE HOLD CREATION */}
              {step === 5 && (
                <Card variant="interactive" className="p-5 sm:p-8 space-y-6">
                  <div>
                    <h3 className="text-lg font-bold font-heading text-foreground">
                      Step 5: Review & Lock Reservation
                    </h3>
                    <p className="text-xs text-foreground-subtle mt-1">
                      Authoritative price breakdown. Locking slot reserves capacity on the server for 10 minutes.
                    </p>
                  </div>

                  {/* Summary Breakdown Card */}
                  <div className="p-5 rounded-xl bg-surface-subtle/80 border border-border/80 space-y-4 text-xs font-sans">
                    <div className="flex justify-between items-center text-sm font-bold font-heading text-foreground border-b border-border/40 pb-3">
                      <span>{estimatedPrice.breakdown.stationLabel}</span>
                      <span className="font-display font-semibold text-white">
                        {formatINR(estimatedPrice.baseStationAmount)}
                      </span>
                    </div>

                    <div className="space-y-1.5 text-foreground-subtle">
                      <div className="flex justify-between">
                        <span>Date & Time:</span>
                        <span className="text-foreground font-semibold">
                          {selectedDate} at {selectedSlot?.timeLabel}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Player Name:</span>
                        <span className="text-foreground font-semibold">{guestName}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Contact Phone:</span>
                        <span className="text-foreground font-semibold">{guestPhone}</span>
                      </div>
                    </div>

                    {(extraControllers > 0 || hasSteeringWheel) && (
                      <div className="border-t border-border/40 pt-3 space-y-1.5 text-foreground-subtle">
                        <div className="text-[11px] font-bold text-foreground uppercase tracking-wider">
                          Peripherals & Loadout:
                        </div>
                        {extraControllers > 0 && (
                          <div className="flex justify-between">
                            <span>Extra Controller x{extraControllers}</span>
                            <span>{formatINR(estimatedPrice.breakdown.controllerAddonTotal)}</span>
                          </div>
                        )}
                        {hasSteeringWheel && (
                          <div className="flex justify-between">
                            <span>Steering Wheel Cockpit Rig</span>
                            <span>{formatINR(estimatedPrice.breakdown.wheelAddonTotal)}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {estimatedPrice.breakdown.foodItems.length > 0 && (
                      <div className="border-t border-border/40 pt-3 space-y-1.5 text-foreground-subtle">
                        <div className="text-[11px] font-bold text-foreground uppercase tracking-wider">
                          Gamer Chow:
                        </div>
                        {estimatedPrice.breakdown.foodItems.map((f) => (
                          <div key={f.id} className="flex justify-between">
                            <span>{f.name}</span>
                            <span>{formatINR(f.price)}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="border-t border-border/60 pt-3 flex justify-between items-center text-base font-bold text-foreground">
                      <span>Total Amount</span>
                      <span className="text-white text-lg font-display font-bold">
                        {formatINR(estimatedPrice.totalAmount)}
                      </span>
                    </div>
                  </div>

                  {/* Loyalty XP Preview Badge */}
                  <div className="flex justify-between items-center pt-1">
                    <span className="text-xs text-foreground-subtle">Estimated Lounge Loyalty XP:</span>
                    <XpPreviewBadge amount={estimatedPrice.totalAmount} />
                  </div>

                  {/* Payment Bypass Guarantee Banner */}
                  <div className="p-4 rounded-xl bg-status-success/10 border border-status-success/30 text-xs text-status-success space-y-1.5">
                    <div className="font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Payment Bypass Active • Instant Pass Issuance</span>
                    </div>
                    <p className="text-[11px] text-foreground-subtle leading-relaxed">
                      Razorpay payment step is currently bypassed. Confirming will mark your reservation as paid and immediately issue your verified QR digital pass.
                    </p>
                  </div>

                  {/* Navigation & Submit CTA */}
                  <div className="flex justify-between pt-4 border-t border-border/60">
                    <Button variant="outline" onClick={() => setStep(4)} disabled={isSubmitting}>
                      <ChevronLeft className="w-4 h-4 mr-1" />
                      <span>Back</span>
                    </Button>

                    <Button
                      variant="primary"
                      disabled={isSubmitting}
                      onClick={handleCreatePendingReservation}
                      className="gap-2 px-6 font-semibold tracking-wide bg-brand-primary hover:bg-blue-600 text-white shadow-sm"
                    >
                      <span>{isSubmitting ? 'Confirming Reservation...' : 'Confirm & Issue Digital Pass'}</span>
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </div>
                </Card>
              )}
            </div>
          )}
        </div>
      </Section>
    </div>
  );
};

export default BookPage;
