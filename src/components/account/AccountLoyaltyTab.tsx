import React from 'react';
import {
  Sparkles,
  Award,
  Gamepad2,
  UtensilsCrossed,
  Users,
  Trophy,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Clock,
  ChevronRight
} from 'lucide-react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { formatDateDisplay } from '../../lib/utils';
import type { CustomerLoyaltySummary } from '../../services/customerAccountService';
import {
  getLoyaltyTierInfo,
  type LoyaltyTierInfo
} from '../../services/loyaltyPreviewService';
import { XpEarningChart } from './XpEarningChart';

interface AccountLoyaltyTabProps {
  loyalty: CustomerLoyaltySummary | null;
  onNavigateTab?: (tab: string) => void;
}

export const AccountLoyaltyTab: React.FC<AccountLoyaltyTabProps> = ({
  loyalty,
  onNavigateTab
}) => {
  const currentXp = loyalty?.currentXp ?? 0;
  const lifetimeXp = loyalty?.lifetimeXp ?? 0;
  const tierInfo: LoyaltyTierInfo = getLoyaltyTierInfo(currentXp);
  const transactions = loyalty?.transactions || [];

  // Tier color styling
  const getTierAccent = (tier: string) => {
    switch (tier) {
      case 'platinum':
        return {
          gradient: 'from-cyan-500/20 via-blue-600/10 to-surface',
          border: 'border-cyan-400/40',
          text: 'text-cyan-300',
          badgeVariant: 'cyan' as const
        };
      case 'gold':
        return {
          gradient: 'from-amber-500/20 via-yellow-600/10 to-surface',
          border: 'border-amber-400/40',
          text: 'text-amber-300',
          badgeVariant: 'gold' as const
        };
      case 'silver':
        return {
          gradient: 'from-slate-400/20 via-slate-500/10 to-surface',
          border: 'border-slate-300/40',
          text: 'text-slate-200',
          badgeVariant: 'muted' as const
        };
      case 'bronze':
      default:
        return {
          gradient: 'from-amber-700/20 via-orange-800/10 to-surface',
          border: 'border-amber-600/40',
          text: 'text-amber-400',
          badgeVariant: 'warning' as const
        };
    }
  };

  const tierStyle = getTierAccent(tierInfo.tier);

  return (
    <div className="space-y-8 animate-fade-in" role="region" aria-label="Customer XP & Rewards Dashboard">
      {/* 1. HERO TIER PROGRESSION BANNER */}
      <div
        className={`p-6 sm:p-8 rounded-3xl border ${tierStyle.border} bg-gradient-to-br ${tierStyle.gradient} shadow-2xl space-y-6 relative overflow-hidden`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Badge variant={tierStyle.badgeVariant} className="text-[10px] font-mono uppercase tracking-widest">
                {tierInfo.badge}
              </Badge>
              <span className="text-xs font-mono text-foreground-subtle">
                LOUNGE GAMER LOYALTY
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold font-heading text-white">
              {tierInfo.name}
            </h2>
            <p className="text-xs sm:text-sm text-foreground-muted max-w-xl leading-relaxed">
              Experience Points (XP) track your verified playtime and snack orders. Climb from Bronze to Platinum to unlock complimentary perks, food discounts, and exclusive tournament slots.
            </p>
          </div>

          {/* Quick Balance Metric */}
          <div className="p-4 sm:p-5 rounded-2xl bg-surface/80 border border-border/80 backdrop-blur-md shrink-0 space-y-1 text-center md:text-right">
            <span className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold block">
              CURRENT XP BALANCE
            </span>
            <div className="text-3xl sm:text-4xl font-extrabold font-mono text-white">
              {currentXp} <span className="text-sm font-normal text-foreground-subtle">XP</span>
            </div>
            <div className="text-[11px] font-mono text-foreground-subtle">
              Lifetime: {lifetimeXp} XP
            </div>
          </div>
        </div>

        {/* Level Progression Bar */}
        <div className="space-y-2.5 pt-2 border-t border-border/60">
          <div className="flex justify-between items-center text-xs font-mono">
            <span className="text-foreground-subtle">
              {tierInfo.nextTierName ? (
                <>
                  Next Rank: <strong className="text-white">{tierInfo.nextTierName}</strong>
                </>
              ) : (
                <span className="text-status-success font-semibold">Maximum Rank Achieved</span>
              )}
            </span>
            <span className="text-brand-cyan font-bold">
              {tierInfo.nextTierThreshold !== null ? (
                <>{tierInfo.xpNeededForNext} XP Needed ({tierInfo.progressPercentage}%)</>
              ) : (
                '100% Elite Standing'
              )}
            </span>
          </div>

          <div
            className="w-full h-3 rounded-full bg-surface-subtle border border-border/70 p-0.5 overflow-hidden"
            role="progressbar"
            aria-valuenow={tierInfo.progressPercentage}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Tier progression to ${tierInfo.nextTierName || 'Maximum Level'}`}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-500 transition-all duration-700 shadow-sm"
              style={{ width: `${tierInfo.progressPercentage}%` }}
            />
          </div>

          <div className="flex justify-between items-center text-[11px] font-mono text-foreground-subtle">
            <span>{tierInfo.minXp} XP</span>
            <span>
              {tierInfo.nextTierThreshold !== null ? `${tierInfo.nextTierThreshold} XP` : '3,500+ XP'}
            </span>
          </div>
        </div>

        {/* Current Tier Perks Checklist */}
        <div className="pt-2">
          <span className="text-[11px] font-mono uppercase tracking-widest text-foreground-subtle block mb-2">
            Active Tier Benefits:
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {tierInfo.perks.map((perk, idx) => (
              <div
                key={idx}
                className="p-2.5 rounded-xl bg-surface-subtle/60 border border-border/60 flex items-center gap-2 text-xs text-foreground"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-status-success shrink-0" />
                <span className="text-[11px] font-medium leading-tight">{perk}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 2. ACTIVITY EARNINGS CHART */}
      <XpEarningChart
        transactions={transactions}
        currentBalance={currentXp}
        lifetimeXp={lifetimeXp}
      />

      {/* 3. HOW TO EARN ArenaOS XP (EXPLICIT ELIGIBILITY RULES) */}
      <div className="space-y-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-widest text-brand-primary font-semibold">
              AUTHORITATIVE RULES
            </span>
          </div>
          <h3 className="text-xl font-bold font-heading text-white">
            How to Earn Lounge XP
          </h3>
          <p className="text-xs text-foreground-muted">
            XP is non-cash status progression awarded server-side exclusively after completed, verified activities.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-2xl border border-border/80 bg-surface/90 space-y-3 flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="w-9 h-9 rounded-xl bg-brand-cyan/15 border border-brand-cyan/30 flex items-center justify-center text-brand-cyan">
                <Gamepad2 className="w-4 h-4" />
              </div>
              <h4 className="text-sm font-bold text-white">Gaming Sessions</h4>
              <p className="text-xs text-foreground-muted leading-relaxed">
                Earn <strong>1 XP per ₹10</strong> spent on PS5, PS4, or Pool table reservations.
              </p>
            </div>
            <div className="pt-2 border-t border-border/60 text-[10px] text-foreground-subtle">
              <Clock className="w-3 h-3 inline mr-1 text-brand-cyan" />
              Credited upon staff check-in at lounge.
            </div>
          </div>

          <div className="p-5 rounded-2xl border border-border/80 bg-surface/90 space-y-3 flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <UtensilsCrossed className="w-4 h-4" />
              </div>
              <h4 className="text-sm font-bold text-white">Food & Snacks</h4>
              <p className="text-xs text-foreground-muted leading-relaxed">
                Order Gamer Chow, rolls, momos, or burgers to earn XP proportional to verified food spend.
              </p>
            </div>
            <div className="pt-2 border-t border-border/60 text-[10px] text-foreground-subtle">
              <ShieldCheck className="w-3 h-3 inline mr-1 text-amber-400" />
              Requires completed kitchen fulfillment.
            </div>
          </div>

          <div className="p-5 rounded-2xl border border-border/80 bg-surface/90 space-y-3 flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="w-9 h-9 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400">
                <Users className="w-4 h-4" />
              </div>
              <h4 className="text-sm font-bold text-white">Friend Referrals</h4>
              <p className="text-xs text-foreground-muted leading-relaxed">
                Share your unique code. Earn XP when your referred friend completes their first lounge booking.
              </p>
            </div>
            <div className="pt-2 border-t border-border/60 text-[10px] text-foreground-subtle">
              <ShieldCheck className="w-3 h-3 inline mr-1 text-purple-400" />
              Self-referrals are strictly rejected.
            </div>
          </div>

          <div className="p-5 rounded-2xl border border-border/80 bg-surface/90 space-y-3 flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
                <Trophy className="w-4 h-4" />
              </div>
              <h4 className="text-sm font-bold text-white">Tournaments</h4>
              <p className="text-xs text-foreground-muted leading-relaxed">
                Participate in verified esports brackets and seasonal community cups for bonus ranking points.
              </p>
            </div>
            <div className="pt-2 border-t border-border/60 text-[10px] text-foreground-subtle">
              <Award className="w-3 h-3 inline mr-1 text-blue-400" />
              Subject to tournament rules & schedule.
            </div>
          </div>
        </div>
      </div>

      {/* 4. REWARDS STORE & REDEMPTIONS PROMPT */}
      <div className="p-6 sm:p-7 rounded-3xl border border-border/80 bg-surface/90 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-brand-primary" />
            <h4 className="text-base font-bold font-heading text-white">
              Redeem XP for Lounge Perks
            </h4>
          </div>
          <p className="text-xs text-foreground-muted max-w-lg leading-relaxed">
            Exchange your accumulated XP balance for complimentary Noob Fries, console extensions, or beverage vouchers in the official Rewards Store.
          </p>
        </div>

        {onNavigateTab && (
          <Button
            variant="outline"
            onClick={() => onNavigateTab('rewards')}
            className="gap-2 text-xs font-semibold self-start sm:self-auto shrink-0"
          >
            <span>Open Rewards Store</span>
            <ChevronRight className="w-4 h-4" />
          </Button>
        )}
      </div>

      {/* 5. AUDITED LEDGER ACTIVITY HISTORY */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <h3 className="text-base font-bold font-heading text-white">
              Recent XP Ledger Activity
            </h3>
            <p className="text-[11px] text-foreground-muted">
              Immutable server transaction log for your account.
            </p>
          </div>
          <span className="text-[11px] font-mono text-foreground-subtle">
            {transactions.length} Records
          </span>
        </div>

        {transactions.length > 0 ? (
          <div className="space-y-2">
            {transactions.map((t) => {
              const isPositive = t.xpChange > 0;
              const cleanRef = t.referenceId ? t.referenceId.substring(0, 8).toUpperCase() : null;

              return (
                <div
                  key={t.id}
                  className="p-4 rounded-2xl border border-border/60 bg-surface/80 flex items-center justify-between text-xs hover:border-border transition-colors"
                >
                  <div className="space-y-1">
                    <div className="font-semibold text-white flex items-center gap-2">
                      <span>{t.description}</span>
                      {cleanRef && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-subtle text-foreground-subtle">
                          Ref #{cleanRef}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[10px] text-foreground-subtle flex items-center gap-2">
                      <span className="capitalize">{t.actionType.replace('_', ' ')}</span>
                      <span>•</span>
                      <span>{formatDateDisplay(t.createdAt)}</span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className={`font-mono font-extrabold text-sm ${
                        isPositive ? 'text-status-success' : 'text-status-warning'
                      }`}
                    >
                      {isPositive ? `+${t.xpChange}` : t.xpChange} XP
                    </div>
                    <span className="text-[10px] font-mono text-foreground-subtle">
                      Verified
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-8 rounded-2xl border border-dashed border-border/80 bg-surface-subtle/30 text-center space-y-3">
            <div className="w-10 h-10 rounded-2xl bg-surface border border-border/80 flex items-center justify-center mx-auto text-foreground-subtle">
              <Sparkles className="w-5 h-5 text-amber-400" />
            </div>
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-white">No XP Ledger Entries Found</h4>
              <p className="text-xs text-foreground-muted max-w-sm mx-auto leading-relaxed">
                You haven't earned any XP yet. Book your first gaming session or grab snacks at the lounge to start leveling up!
              </p>
            </div>
            {onNavigateTab && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => onNavigateTab('bookings')}
                className="gap-1.5 text-xs font-semibold"
              >
                <span>Book a Gaming Session</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
