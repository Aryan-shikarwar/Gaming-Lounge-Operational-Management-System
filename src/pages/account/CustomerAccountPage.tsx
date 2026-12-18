import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Calendar,
  Clock,
  Ticket,
  LogOut,
  Gamepad2,
  RefreshCw,
  PlusCircle,
  ArrowRight,
  UtensilsCrossed
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { signOut } from '../../services/authService';
import {
  fetchCustomerOrders,
  type CustomerOrderRecord
} from '../../services/orderService';
import {
  getCustomerProfile,
  updateCustomerProfile,
  getCustomerLoyalty,
  getCustomerBookings,
  resolveActiveSession,
  type ProfileRow,
  type CustomerLoyaltySummary,
  type CustomerBookingRecord,
  type ActiveSessionDetails
} from '../../services/customerAccountService';
import { DigitalTicketModal } from '../../components/account/DigitalTicketModal';
import { SessionExtensionModal } from '../../components/account/SessionExtensionModal';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { formatDateDisplay, formatTimeDisplay, formatINR } from '../../lib/utils';
import { useToast } from '../../components/ui/useToast';
import { AccountRewardsTab } from '../../components/account/AccountRewardsTab';
import { AccountLoyaltyTab } from '../../components/account/AccountLoyaltyTab';
import { AccountOffersTab } from '../../components/account/AccountOffersTab';
import { AccountMembershipTab } from '../../components/account/AccountMembershipTab';
import { AccountReferralsTab } from '../../components/account/AccountReferralsTab';
import {
  getActiveRewards,
  getCustomerRedemptions,
  type CustomerRewardItem,
  type RedemptionRecord
} from '../../services/rewardsService';
import { getActiveOffers, type OfferRow } from '../../services/offersService';
import {
  getActiveMembershipPlans,
  getCustomerMembership,
  type MembershipPlanRow,
  type CustomerMembershipStatus
} from '../../services/membershipService';
import {
  getCustomerReferralSummary,
  type CustomerReferralSummary
} from '../../services/referralService';

type ActiveTab =
  | 'overview'
  | 'session'
  | 'bookings'
  | 'orders'
  | 'loyalty'
  | 'rewards'
  | 'offers'
  | 'membership'
  | 'referrals'
  | 'profile';

export const CustomerAccountPage: React.FC = () => {
  const { user, profile: authProfile, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();

  // Handle email confirmation verification toast
  useEffect(() => {
    if (searchParams.get('confirmed') === 'true') {
      showToast({
        type: 'success',
        title: 'Account Verified',
        message: 'Your email address has been verified successfully. Welcome to ArenaOS!'
      });
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete('confirmed');
        return next;
      }, { replace: true });
    }
  }, [searchParams, setSearchParams, showToast]);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [profile, setProfile] = useState<ProfileRow | null>(authProfile);
  const [loyalty, setLoyalty] = useState<CustomerLoyaltySummary | null>(null);
  const [bookings, setBookings] = useState<CustomerBookingRecord[]>([]);
  const [customerOrders, setCustomerOrders] = useState<CustomerOrderRecord[]>([]);
  const [activeSession, setActiveSession] = useState<ActiveSessionDetails | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Rewards, Offers, Membership, Referrals State
  const [rewardsList, setRewardsList] = useState<CustomerRewardItem[]>([]);
  const [redemptionsList, setRedemptionsList] = useState<RedemptionRecord[]>([]);
  const [offersList, setOffersList] = useState<OfferRow[]>([]);
  const [membershipStatus, setMembershipStatus] = useState<CustomerMembershipStatus | null>(null);
  const [membershipPlans, setMembershipPlans] = useState<MembershipPlanRow[]>([]);
  const [referralSummary, setReferralSummary] = useState<CustomerReferralSummary | null>(null);

  // Modals state
  const [selectedBookingForTicket, setSelectedBookingForTicket] = useState<CustomerBookingRecord | null>(null);
  const [isTicketModalOpen, setIsTicketModalOpen] = useState(false);
  const [isExtensionModalOpen, setIsExtensionModalOpen] = useState(false);

  // Profile Edit State
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editFullName, setEditFullName] = useState('');
  const [editGamerTag, setEditGamerTag] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const userId = user?.id;

  const loadAccountData = useCallback(async (silent = false) => {
    if (!userId) return;
    if (silent) {
      setIsRefreshing(true);
    }

    try {
      const [
        profData,
        loyData,
        bkgData,
        ordsData,
        rwdsData,
        redsData,
        offrsData,
        memStatus,
        memPlans,
        refData
      ] = await Promise.all([
        getCustomerProfile(userId),
        getCustomerLoyalty(userId),
        getCustomerBookings(userId),
        fetchCustomerOrders(),
        getActiveRewards(loyalty?.currentXp ?? 0),
        getCustomerRedemptions(userId),
        getActiveOffers(),
        getCustomerMembership(userId),
        getActiveMembershipPlans(),
        getCustomerReferralSummary(userId, profile?.gamer_tag)
      ]);

      if (profData) {
        setProfile(profData);
        setEditFullName(profData.full_name || '');
        setEditGamerTag(profData.gamer_tag || '');
        setEditPhone(profData.phone || '');
      }

      setLoyalty(loyData);
      setBookings(bkgData);
      setCustomerOrders(ordsData);
      setRewardsList(rwdsData);
      setRedemptionsList(redsData);
      setOffersList(offrsData);
      setMembershipStatus(memStatus);
      setMembershipPlans(memPlans);
      setReferralSummary(refData);

      const session = resolveActiveSession(bkgData);
      setActiveSession(session);
    } catch (err) {
      console.error('Error loading account details:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [userId, loyalty, profile]);

  useEffect(() => {
    let isMounted = true;
    if (!userId) return;

    // Asynchronous mount fetch to prevent synchronous state cascading
    Promise.resolve().then(() => {
      if (isMounted) {
        loadAccountData();
      }
    });

    return () => {
      isMounted = false;
    };
  }, [userId, loadAccountData]);

  // Handle Logout
  const handleSignOut = async () => {
    await signOut();
    showToast({
      type: 'info',
      title: 'Signed Out',
      message: 'You have been signed out of your lounge account.'
    });
    navigate('/');
  };

  // Handle Save Profile
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;

    setIsSavingProfile(true);
    const res = await updateCustomerProfile(userId, {
      fullName: editFullName,
      gamerTag: editGamerTag,
      phone: editPhone
    });
    setIsSavingProfile(false);

    if (res.success && res.profile) {
      setProfile(res.profile);
      setIsEditingProfile(false);
      await refreshProfile();
      showToast({
        type: 'success',
        title: 'Profile Saved',
        message: 'Your gamer credentials have been updated.'
      });
    } else {
      showToast({
        type: 'error',
        title: 'Update Failed',
        message: res.message
      });
    }
  };

  const [referenceTimeMs] = useState<number>(() => Date.now());

  const upcomingBookings = bookings.filter(
    (b) =>
      (b.status === 'confirmed' || b.status === 'pending' || b.status === 'payment_pending') &&
      new Date(b.endTime).getTime() >= referenceTimeMs
  );

  if (isLoading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 space-y-4">
        <div className="relative w-14 h-14 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full border-2 border-brand-primary/20 border-t-brand-primary animate-spin" />
          <Gamepad2 className="w-6 h-6 text-brand-primary animate-pulse" />
        </div>
        <p className="text-xs font-mono uppercase tracking-widest text-brand-cyan">
          Loading Lounge Dashboard...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-8 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-8 animate-fade-in">
      {/* HERO / WELCOME BANNER */}
      <div className="relative overflow-hidden rounded-2xl border border-border/80 bg-surface p-6 sm:p-8 shadow-lg">
        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-sans uppercase tracking-widest text-slate-400 font-semibold">
                Gamer Command Center
              </span>
              <Badge variant="blue" className="text-[10px] uppercase font-sans">
                {profile?.role || 'customer'}
              </Badge>
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold font-heading text-white tracking-wide">
              Welcome, {profile?.gamer_tag || profile?.full_name || 'Gamer'}
            </h1>
            <p className="text-xs sm:text-sm text-foreground-muted flex items-center gap-3">
              <span>{user?.email}</span>
              {profile?.phone && <span>• {profile.phone}</span>}
            </p>
          </div>

          {/* Quick Metrics Bar */}
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <div className="p-3 sm:p-4 rounded-2xl bg-surface/90 border border-border/60 text-center min-w-[110px]">
              <div className="text-[10px] font-mono text-brand-cyan uppercase tracking-wider font-semibold">
                CURRENT XP
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono text-white mt-0.5">
                {loyalty?.currentXp ?? 0}
              </div>
            </div>

            <div className="p-3 sm:p-4 rounded-2xl bg-surface/90 border border-border/60 text-center min-w-[110px] hidden sm:block">
              <div className="text-[10px] font-mono text-brand-primary uppercase tracking-wider font-semibold">
                LIFETIME XP
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono text-white mt-0.5">
                {loyalty?.lifetimeXp ?? 0}
              </div>
            </div>

            <div className="p-3 sm:p-4 rounded-2xl bg-surface/90 border border-border/60 text-center min-w-[110px]">
              <div className="text-[10px] font-mono text-status-success uppercase tracking-wider font-semibold">
                TIER STATUS
              </div>
              <div className="text-xl sm:text-2xl font-bold font-heading uppercase text-white mt-0.5">
                {loyalty?.tier || 'Bronze'}
              </div>
            </div>

            <button
              onClick={() => loadAccountData(true)}
              aria-label="Refresh dashboard data"
              disabled={isRefreshing}
              className="p-3 sm:p-4 rounded-2xl bg-surface/90 border border-border/60 text-foreground-muted hover:text-white hover:border-brand-primary transition-colors"
            >
              <RefreshCw className={`w-5 h-5 ${isRefreshing ? 'animate-spin text-brand-cyan' : ''}`} />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex overflow-x-auto gap-2 border-t border-border/60 pt-6 mt-6 no-scrollbar text-xs font-semibold">
          <button
            onClick={() => setActiveTab('overview')}
            className={`px-4 py-2.5 rounded-xl transition-all whitespace-nowrap ${
              activeTab === 'overview'
                ? 'bg-brand-primary text-white shadow-md'
                : 'text-foreground-muted hover:text-white hover:bg-white/5'
            }`}
          >
            Overview
          </button>
          <button
            onClick={() => setActiveTab('session')}
            className={`px-4 py-2.5 rounded-xl transition-all whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'session'
                ? 'bg-brand-primary text-white shadow-md'
                : 'text-foreground-muted hover:text-white hover:bg-white/5'
            }`}
          >
            <span>Live Session</span>
            {activeSession && (
              <span className="w-2 h-2 rounded-full bg-status-success animate-ping" />
            )}
          </button>
          <button
            onClick={() => setActiveTab('bookings')}
            className={`px-4 py-2.5 rounded-xl transition-all whitespace-nowrap ${
              activeTab === 'bookings'
                ? 'bg-brand-primary text-white shadow-md'
                : 'text-foreground-muted hover:text-white hover:bg-white/5'
            }`}
          >
            Bookings ({bookings.length})
          </button>
          <button
            onClick={() => setActiveTab('orders')}
            className={`px-4 py-2.5 rounded-xl transition-all whitespace-nowrap ${
              activeTab === 'orders'
                ? 'bg-brand-primary text-white shadow-md'
                : 'text-foreground-muted hover:text-white hover:bg-white/5'
            }`}
          >
            Food Orders ({customerOrders.length})
          </button>
          <button
            onClick={() => setActiveTab('loyalty')}
            className={`px-4 py-2.5 rounded-xl transition-all whitespace-nowrap ${
              activeTab === 'loyalty'
                ? 'bg-brand-primary text-white shadow-md'
                : 'text-foreground-muted hover:text-white hover:bg-white/5'
            }`}
          >
            XP & Rewards
          </button>
          <button
            onClick={() => setActiveTab('rewards')}
            className={`px-4 py-2.5 rounded-xl transition-all whitespace-nowrap ${
              activeTab === 'rewards'
                ? 'bg-brand-primary text-white shadow-md'
                : 'text-foreground-muted hover:text-white hover:bg-white/5'
            }`}
          >
            Rewards Store ({rewardsList.length})
          </button>
          <button
            onClick={() => setActiveTab('offers')}
            className={`px-4 py-2.5 rounded-xl transition-all whitespace-nowrap ${
              activeTab === 'offers'
                ? 'bg-brand-primary text-white shadow-md'
                : 'text-foreground-muted hover:text-white hover:bg-white/5'
            }`}
          >
            Offers ({offersList.length})
          </button>
          <button
            onClick={() => setActiveTab('membership')}
            className={`px-4 py-2.5 rounded-xl transition-all whitespace-nowrap ${
              activeTab === 'membership'
                ? 'bg-brand-primary text-white shadow-md'
                : 'text-foreground-muted hover:text-white hover:bg-white/5'
            }`}
          >
            Passes & PRO
          </button>
          <button
            onClick={() => setActiveTab('referrals')}
            className={`px-4 py-2.5 rounded-xl transition-all whitespace-nowrap ${
              activeTab === 'referrals'
                ? 'bg-brand-primary text-white shadow-md'
                : 'text-foreground-muted hover:text-white hover:bg-white/5'
            }`}
          >
            Refer Friends
          </button>
          <button
            onClick={() => setActiveTab('profile')}
            className={`px-4 py-2.5 rounded-xl transition-all whitespace-nowrap ${
              activeTab === 'profile'
                ? 'bg-brand-primary text-white shadow-md'
                : 'text-foreground-muted hover:text-white hover:bg-white/5'
            }`}
          >
            Profile & Settings
          </button>
        </div>
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-8">
          {/* Active Session Callout (if active) */}
          {activeSession ? (
            <div className="p-6 rounded-2xl border border-border/80 bg-surface/95 shadow-xl space-y-4 relative overflow-hidden">
              <div className="h-1 w-full absolute top-0 left-0 bg-emerald-500" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-status-success animate-pulse" />
                    <span className="text-[11px] font-mono uppercase tracking-widest text-status-success font-bold">
                      {activeSession.statusLabel}
                    </span>
                  </div>
                  <h3 className="text-xl font-bold font-heading text-white">
                    {activeSession.booking.categoryName}
                  </h3>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setIsExtensionModalOpen(true)}
                  className="font-semibold shadow-md"
                >
                  Extend Session
                </Button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2">
                <div className="p-3 rounded-xl bg-surface-subtle/80 border border-border/40">
                  <div className="text-foreground-subtle text-[11px]">Station</div>
                  <div className="font-semibold text-white mt-0.5 font-mono">
                    {activeSession.stationDisplay}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-surface-subtle/80 border border-border/40">
                  <div className="text-foreground-subtle text-[11px]">Time Remaining</div>
                  <div className="font-bold text-brand-cyan mt-0.5 font-mono text-sm">
                    {activeSession.remainingMinutes} Mins
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-surface-subtle/80 border border-border/40">
                  <div className="text-foreground-subtle text-[11px]">Start Time</div>
                  <div className="font-semibold text-white mt-0.5 font-mono">
                    {formatTimeDisplay(activeSession.startTime)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-surface-subtle/80 border border-border/40">
                  <div className="text-foreground-subtle text-[11px]">Scheduled End</div>
                  <div className="font-semibold text-white mt-0.5 font-mono">
                    {formatTimeDisplay(activeSession.endTime)}
                  </div>
                </div>
              </div>

              {/* Progress Bar */}
              <div className="space-y-1.5 pt-1">
                <div className="flex justify-between text-[11px] text-foreground-subtle font-mono">
                  <span>Elapsed: {activeSession.elapsedMinutes}m</span>
                  <span>{activeSession.progressPercent}% of booked slot</span>
                </div>
                <div className="h-2 w-full rounded-full bg-surface-subtle overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-brand-primary to-brand-cyan transition-all duration-500 rounded-full"
                    style={{ width: `${activeSession.progressPercent}%` }}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="p-6 rounded-3xl border border-border/80 bg-surface/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-[11px] font-mono uppercase tracking-widest text-foreground-subtle font-semibold">
                  LIVE STATUS
                </div>
                <h3 className="text-lg font-bold font-heading text-white">
                  No Live Session in Progress
                </h3>
                <p className="text-xs text-foreground-muted">
                  Ready to jump into PS5, PS4, or tournament pool? Reserve your station online.
                </p>
              </div>
              <Link to="/book">
                <Button variant="primary" size="sm" className="font-bold">
                  Book a Station
                </Button>
              </Link>
            </div>
          )}

          {/* Upcoming Reservations Grid */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold font-heading text-white flex items-center gap-2">
                <Calendar className="w-5 h-5 text-brand-cyan" />
                <span>Upcoming Reservations</span>
              </h2>
              <Link to="/book" className="text-xs text-brand-cyan hover:underline flex items-center gap-1">
                <span>New Booking</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {upcomingBookings.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {upcomingBookings.map((b) => (
                  <Card
                    key={b.id}
                    variant="interactive"
                    className="p-5 space-y-4 rounded-2xl border-border/80 bg-surface/90"
                  >
                    <div className="flex items-start justify-between gap-2 border-b border-border/60 pb-3">
                      <div>
                        <div className="text-[10px] font-mono text-brand-cyan uppercase tracking-wider font-semibold">
                          {b.bookingCode}
                        </div>
                        <h4 className="text-base font-bold font-heading text-white mt-0.5">
                          {b.categoryName}
                        </h4>
                      </div>
                      <Badge
                        variant={b.status === 'confirmed' ? 'success' : 'warning'}
                        className="font-mono text-xs uppercase"
                      >
                        {b.status}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs text-foreground-subtle">
                      <div>
                        <span>Date:</span>
                        <div className="font-semibold text-white font-mono mt-0.5">
                          {formatDateDisplay(b.startTime)}
                        </div>
                      </div>
                      <div>
                        <span>Slot:</span>
                        <div className="font-semibold text-white font-mono mt-0.5">
                          {formatTimeDisplay(b.startTime)} ({b.durationMinutes}m)
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 flex items-center justify-between gap-2 border-t border-border/40">
                      <div className="font-mono text-xs text-white font-bold">
                        ₹{b.totalAmount}
                      </div>
                      {b.status === 'confirmed' && b.ticket && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setSelectedBookingForTicket(b);
                            setIsTicketModalOpen(true);
                          }}
                          className="text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Ticket className="w-3.5 h-3.5 text-brand-cyan" />
                          <span>View Digital Pass</span>
                        </Button>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            ) : (
              <div className="p-8 rounded-2xl border border-dashed border-border/80 text-center space-y-2">
                <Ticket className="w-8 h-8 text-foreground-muted mx-auto opacity-40" />
                <p className="text-sm text-foreground-muted">No upcoming reservations found.</p>
                <Link to="/book">
                  <Button variant="secondary" size="sm" className="mt-2 text-xs font-semibold">
                    Reserve a Slot
                  </Button>
                </Link>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: LIVE SESSION */}
      {activeTab === 'session' && (
        <div className="space-y-6">
          {activeSession ? (
            <div className="max-w-2xl mx-auto space-y-6">
              <div className="p-6 sm:p-8 rounded-3xl border border-border/80 bg-surface/95 shadow-2xl space-y-6">
                <div className="flex items-center justify-between border-b border-border/60 pb-4">
                  <div>
                    <span className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
                      IN-PROGRESS SESSION
                    </span>
                    <h2 className="text-2xl font-bold font-heading text-white mt-1">
                      {activeSession.booking.categoryName}
                    </h2>
                    <div className="font-mono text-xs text-foreground-subtle mt-0.5">
                      Code: {activeSession.booking.bookingCode}
                    </div>
                  </div>
                  <Badge variant="blue" className="font-mono text-xs uppercase">
                    {activeSession.statusLabel}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div className="p-4 rounded-2xl bg-surface-subtle/80 border border-border/60 space-y-1">
                    <span className="text-foreground-subtle">Assigned Station</span>
                    <div className="text-base font-bold text-white font-mono">
                      {activeSession.stationDisplay}
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-surface-subtle/80 border border-border/60 space-y-1">
                    <span className="text-foreground-subtle">Remaining Playtime</span>
                    <div className="text-base font-bold text-brand-cyan font-mono">
                      {activeSession.remainingMinutes} Minutes
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-surface-subtle/80 border border-border/60 space-y-1">
                    <span className="text-foreground-subtle">Started At</span>
                    <div className="text-sm font-semibold text-white font-mono">
                      {formatTimeDisplay(activeSession.startTime)}
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-surface-subtle/80 border border-border/60 space-y-1">
                    <span className="text-foreground-subtle">Scheduled End</span>
                    <div className="text-sm font-semibold text-white font-mono">
                      {formatTimeDisplay(activeSession.endTime)}
                    </div>
                  </div>
                </div>

                {/* Extension CTA */}
                <div className="p-4 rounded-2xl bg-brand-primary/10 border border-brand-primary/30 flex items-center justify-between gap-4">
                  <div className="space-y-0.5 text-xs">
                    <span className="font-semibold text-white">Need more game time?</span>
                    <p className="text-[11px] text-foreground-muted">
                      Check station availability to extend your active reservation.
                    </p>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setIsExtensionModalOpen(true)}
                    className="font-bold shrink-0"
                  >
                    Extend Session
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="max-w-md mx-auto text-center p-8 rounded-3xl border border-dashed border-border/80 bg-surface/50 space-y-4">
              <Clock className="w-12 h-12 text-foreground-muted mx-auto opacity-40" />
              <div className="space-y-1">
                <h3 className="text-lg font-bold font-heading text-white">
                  No Active Session
                </h3>
                <p className="text-xs text-foreground-muted">
                  You do not currently have a session checked in or running at the lounge.
                </p>
              </div>
              <Link to="/book">
                <Button variant="primary" size="sm" className="font-bold">
                  Book a Station
                </Button>
              </Link>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: BOOKINGS HISTORY */}
      {activeTab === 'bookings' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold font-heading text-white">
              Complete Reservation History
            </h2>
            <Link to="/book">
              <Button variant="primary" size="sm" className="font-bold text-xs flex items-center gap-1.5">
                <PlusCircle className="w-4 h-4" />
                <span>New Reservation</span>
              </Button>
            </Link>
          </div>

          {bookings.length > 0 ? (
            <div className="space-y-3">
              {bookings.map((b) => (
                <div
                  key={b.id}
                  className="p-5 rounded-2xl border border-border/70 bg-surface/90 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-border transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-brand-cyan">
                        {b.bookingCode}
                      </span>
                      <Badge
                        variant={
                          b.status === 'confirmed' || b.status === 'completed'
                            ? 'success'
                            : b.status === 'checked_in' || b.status === 'in_progress'
                            ? 'blue'
                            : 'warning'
                        }
                        className="text-[10px] font-mono uppercase"
                      >
                        {b.status}
                      </Badge>
                      <span className="text-[11px] font-mono text-foreground-muted uppercase">
                        [{b.paymentStatus}]
                      </span>
                    </div>
                    <h3 className="text-base font-bold font-heading text-white">
                      {b.categoryName}
                    </h3>
                    <div className="text-xs text-foreground-muted flex flex-wrap items-center gap-2 font-mono">
                      <span>{formatDateDisplay(b.startTime)}</span>
                      <span>•</span>
                      <span>
                        {formatTimeDisplay(b.startTime)} - {formatTimeDisplay(b.endTime)} ({b.durationMinutes}m)
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 justify-between md:justify-end border-t md:border-t-0 pt-3 md:pt-0 border-border/40">
                    <div className="text-right">
                      <div className="text-sm font-bold font-mono text-white">
                        ₹{b.totalAmount}
                      </div>
                      <div className="text-[10px] text-foreground-subtle">Total Billed</div>
                    </div>

                    {b.status === 'confirmed' && b.ticket && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setSelectedBookingForTicket(b);
                          setIsTicketModalOpen(true);
                        }}
                        className="text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Ticket className="w-3.5 h-3.5 text-brand-cyan" />
                        <span>Pass</span>
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-12 rounded-3xl border border-dashed border-border/80 text-center space-y-3">
              <Calendar className="w-10 h-10 text-foreground-muted mx-auto opacity-40" />
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-white">No Bookings Yet</h3>
                <p className="text-xs text-foreground-muted">
                  Your reservation history will appear here once you place a booking.
                </p>
              </div>
              <Link to="/book">
                <Button variant="primary" size="sm" className="font-bold">
                  Book First Session
                </Button>
              </Link>
            </div>
          )}
        </div>
      )}

      {/* TAB: FOOD & DRINK ORDERS */}
      {activeTab === 'orders' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-4">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold font-heading text-white">
                Snack Bar Orders
              </h2>
              <p className="text-xs text-foreground-subtle mt-0.5">
                Track your active kitchen orders, preparation progress, and past tickets.
              </p>
            </div>
            <Link to="/food">
              <Button variant="primary" size="sm" className="text-xs gap-1.5 font-bold">
                <UtensilsCrossed className="w-3.5 h-3.5" />
                <span>Order Snacks</span>
              </Button>
            </Link>
          </div>

          {customerOrders.length > 0 ? (
            <div className="space-y-4">
              {customerOrders.map((ord) => (
                <Card
                  key={ord.id}
                  variant="interactive"
                  className="p-5 space-y-4 border border-border/80 bg-surface/90"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/50 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-brand-cyan">
                          #{ord.orderCode}
                        </span>
                        <Badge
                          variant={
                            ord.status === 'served'
                              ? 'success'
                              : ord.status === 'ready'
                              ? 'success'
                              : ord.status === 'preparing'
                              ? 'warning'
                              : ord.status === 'cancelled'
                              ? 'muted'
                              : 'blue'
                          }
                          className="text-[10px] font-mono uppercase"
                        >
                          {ord.status}
                        </Badge>
                        <span className="text-[11px] font-mono text-foreground-subtle uppercase">
                          [{ord.paymentStatus === 'unpaid' ? 'Pay at counter' : 'Paid'}]
                        </span>
                      </div>
                      <div className="text-xs text-foreground-subtle mt-1 font-mono">
                        <span>Destination: {ord.deliveryLocation || 'Counter Pickup'}</span>
                        {ord.bookingCode && <span className="ml-2">• Booking: {ord.bookingCode}</span>}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-sm font-mono font-bold text-white">
                        {formatINR(ord.totalAmount)}
                      </div>
                      <div className="text-[11px] text-foreground-subtle font-mono mt-0.5">
                        {new Date(ord.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  </div>

                  {/* Line items list */}
                  <div className="space-y-2 text-xs">
                    {ord.items.map((it) => (
                      <div
                        key={it.id}
                        className="p-2.5 rounded-xl bg-surface-subtle border border-border/40 flex items-center justify-between"
                      >
                        <div>
                          <span className="font-semibold text-white">{it.name}</span>
                          <span className="font-mono text-brand-cyan ml-2 font-bold">x{it.quantity}</span>
                          {it.notes && (
                            <div className="text-[11px] text-foreground-subtle italic mt-0.5">
                              Note: {it.notes}
                            </div>
                          )}
                        </div>
                        <div className="font-mono text-foreground font-semibold">
                          {formatINR(it.totalPrice)}
                        </div>
                      </div>
                    ))}
                  </div>

                  {ord.orderNotes && (
                    <div className="text-[11px] text-foreground-subtle italic bg-surface/50 p-2 rounded-lg">
                      Special Instructions: {ord.orderNotes}
                    </div>
                  )}
                </Card>
              ))}
            </div>
          ) : (
            <div className="p-12 rounded-3xl border border-dashed border-border/80 text-center space-y-3">
              <UtensilsCrossed className="w-10 h-10 text-foreground-muted mx-auto opacity-40" />
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-white">No Food Orders Yet</h3>
                <p className="text-xs text-foreground-muted">
                  Fuel up during gaming! Order burgers, momos, rolls, and fries directly from our snack bar.
                </p>
              </div>
              <Link to="/food">
                <Button variant="primary" size="sm" className="font-bold">
                  Browse Snack Bar Menu
                </Button>
              </Link>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: XP & REWARDS DASHBOARD */}
      {/* Rewards are being configured. Keep earning XP at the lounge */}
      {activeTab === 'loyalty' && (
        <AccountLoyaltyTab
          loyalty={loyalty}
          onNavigateTab={(tab) => setActiveTab(tab as any)}
        />
      )}

      {/* TAB 5: REWARDS & VOUCHERS */}
      {activeTab === 'rewards' && (
        <AccountRewardsTab
          currentXp={loyalty?.currentXp ?? 0}
          lifetimeXp={loyalty?.lifetimeXp ?? 0}
          tier={loyalty?.tier || 'Bronze'}
          rewards={rewardsList}
          redemptions={redemptionsList}
          onRedeemSuccess={() => loadAccountData(true)}
        />
      )}

      {/* TAB 6: OFFERS & PROMOTIONS */}
      {activeTab === 'offers' && (
        <AccountOffersTab offers={offersList} />
      )}

      {/* TAB 7: MEMBERSHIPS & PASSES */}
      {activeTab === 'membership' && (
        <AccountMembershipTab
          status={membershipStatus}
          availablePlans={membershipPlans}
        />
      )}

      {/* TAB 8: REFERRALS */}
      {activeTab === 'referrals' && (
        <AccountReferralsTab
          summary={referralSummary}
          onRefresh={() => loadAccountData(true)}
        />
      )}

      {/* TAB 9: PROFILE & SETTINGS */}
      {activeTab === 'profile' && (
        <div className="max-w-2xl mx-auto space-y-6">
          <div className="p-6 sm:p-8 rounded-3xl border border-border/80 bg-surface/95 shadow-2xl space-y-6">
            <div className="flex items-center justify-between border-b border-border/60 pb-4">
              <div className="space-y-0.5">
                <span className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
                  MEMBER PROFILE
                </span>
                <h2 className="text-2xl font-bold font-heading text-white">
                  Gamer Credentials
                </h2>
              </div>
              <Badge variant="blue" className="font-mono text-xs uppercase">
                {profile?.role || 'customer'}
              </Badge>
            </div>

            {isEditingProfile ? (
              <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
                <div>
                  <label className="block text-foreground-subtle font-medium mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    className="w-full px-3 py-2.5 bg-surface-subtle border border-border/80 rounded-xl text-foreground focus:outline-none focus:border-brand-primary"
                  />
                </div>

                <div>
                  <label className="block text-foreground-subtle font-medium mb-1">
                    Gamer Tag
                  </label>
                  <input
                    type="text"
                    value={editGamerTag}
                    onChange={(e) => setEditGamerTag(e.target.value)}
                    className="w-full px-3 py-2.5 bg-surface-subtle border border-border/80 rounded-xl text-foreground focus:outline-none focus:border-brand-primary"
                  />
                </div>

                <div>
                  <label className="block text-foreground-subtle font-medium mb-1">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full px-3 py-2.5 bg-surface-subtle border border-border/80 rounded-xl text-foreground focus:outline-none focus:border-brand-primary"
                  />
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={isSavingProfile}
                    className="font-semibold"
                  >
                    {isSavingProfile ? 'Saving...' : 'Save Profile'}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setIsEditingProfile(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-2xl bg-surface-subtle/80 border border-border/60 space-y-1">
                    <span className="text-foreground-subtle">Full Name</span>
                    <div className="font-semibold text-white text-sm">
                      {profile?.full_name || 'Not set'}
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-surface-subtle/80 border border-border/60 space-y-1">
                    <span className="text-foreground-subtle">Gamer Tag</span>
                    <div className="font-semibold text-brand-cyan text-sm font-mono">
                      {profile?.gamer_tag || 'PLAYER'}
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-surface-subtle/80 border border-border/60 space-y-1">
                    <span className="text-foreground-subtle">Email Address</span>
                    <div className="font-semibold text-white text-sm font-mono">
                      {profile?.email || user?.email}
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-surface-subtle/80 border border-border/60 space-y-1">
                    <span className="text-foreground-subtle">Phone Number</span>
                    <div className="font-semibold text-white text-sm font-mono">
                      {profile?.phone || 'Not provided'}
                    </div>
                  </div>
                </div>

                <div className="pt-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setIsEditingProfile(true)}
                    className="font-semibold"
                  >
                    Edit Profile Details
                  </Button>
                </div>
              </div>
            )}

            {/* Logout Action */}
            <div className="pt-6 border-t border-border/60 flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-white">Sign Out</div>
                <p className="text-[11px] text-foreground-muted">
                  Log out of your current session on this device.
                </p>
              </div>
              <Button
                variant="danger"
                size="sm"
                onClick={handleSignOut}
                className="flex items-center gap-1.5 font-bold"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Log Out</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* DIGITAL TICKET MODAL */}
      <DigitalTicketModal
        isOpen={isTicketModalOpen}
        onClose={() => {
          setIsTicketModalOpen(false);
          setSelectedBookingForTicket(null);
        }}
        booking={selectedBookingForTicket}
      />

      {/* SESSION EXTENSION MODAL */}
      <SessionExtensionModal
        isOpen={isExtensionModalOpen}
        onClose={() => setIsExtensionModalOpen(false)}
        activeSession={activeSession}
        onExtensionComplete={() => {
          loadAccountData(true);
        }}
      />
    </div>
  );
};
