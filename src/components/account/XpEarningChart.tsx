import React, { useState, useId } from 'react';
import {
  Gamepad2,
  UtensilsCrossed,
  Users,
  Trophy,
  HelpCircle,
  TrendingUp,
  CheckCircle2,
  Clock,
  Sparkles
} from 'lucide-react';
import type { CustomerLoyaltyTransaction } from '../../services/customerAccountService';
import {
  aggregateXpTransactions,
  type XpActivityBreakdown
} from '../../services/loyaltyPreviewService';

interface XpEarningChartProps {
  transactions: CustomerLoyaltyTransaction[];
  currentBalance: number;
  lifetimeXp: number;
}

export const XpEarningChart: React.FC<XpEarningChartProps> = ({
  transactions,
  currentBalance,
  lifetimeXp
}) => {
  const chartId = useId();
  const [periodFilter, setPeriodFilter] = useState<number | null>(null); // null = All Time, 30 = 30d, 90 = 90d
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);

  const breakdown: XpActivityBreakdown = aggregateXpTransactions(transactions, periodFilter);
  const hasCreditedData = breakdown.totalCreditedXp > 0;

  // Icon selector
  const getCategoryIcon = (key: string) => {
    switch (key) {
      case 'gaming':
        return <Gamepad2 className="w-4 h-4 text-brand-cyan" />;
      case 'food':
        return <UtensilsCrossed className="w-4 h-4 text-amber-400" />;
      case 'referrals':
        return <Users className="w-4 h-4 text-purple-400" />;
      case 'events':
        return <Trophy className="w-4 h-4 text-blue-400" />;
      default:
        return <Sparkles className="w-4 h-4 text-emerald-400" />;
    }
  };

  return (
    <div
      className="p-6 sm:p-7 rounded-3xl border border-border/80 bg-surface/95 shadow-xl space-y-6"
      role="region"
      aria-labelledby={`${chartId}-heading`}
    >
      {/* Header & Filter Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
              ACTIVITY METRICS
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-surface-subtle border border-border/70 text-foreground-subtle font-mono">
              AUDITED LEDGER
            </span>
          </div>
          <h3 id={`${chartId}-heading`} className="text-xl font-bold font-heading text-white">
            XP Earnings by Activity
          </h3>
          <p className="text-xs text-foreground-muted">
            Comparison of experience points credited from verified visits, orders, and community referrals.
          </p>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-surface-subtle border border-border/70 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setPeriodFilter(null)}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-all ${
              periodFilter === null
                ? 'bg-brand-primary text-white shadow-sm'
                : 'text-foreground-subtle hover:text-white'
            }`}
          >
            All Time
          </button>
          <button
            type="button"
            onClick={() => setPeriodFilter(90)}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-all ${
              periodFilter === 90
                ? 'bg-brand-primary text-white shadow-sm'
                : 'text-foreground-subtle hover:text-white'
            }`}
          >
            Last 90d
          </button>
          <button
            type="button"
            onClick={() => setPeriodFilter(30)}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-all ${
              periodFilter === 30
                ? 'bg-brand-primary text-white shadow-sm'
                : 'text-foreground-subtle hover:text-white'
            }`}
          >
            Last 30d
          </button>
        </div>
      </div>

      {/* Summary KPI Strip (Strictly Separating Credited, Balance & Projected) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-surface-subtle/80 border border-border/60 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono text-foreground-subtle uppercase">
              Credited in Period
            </span>
            <CheckCircle2 className="w-3.5 h-3.5 text-status-success" />
          </div>
          <div className="text-2xl font-bold font-mono text-white">
            +{breakdown.totalCreditedXp} <span className="text-xs font-normal text-foreground-subtle">XP</span>
          </div>
          <p className="text-[10px] text-foreground-muted">
            Verified backend ledger transactions in this timeframe.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-surface-subtle/80 border border-border/60 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono text-foreground-subtle uppercase">
              Current Available Balance
            </span>
            <TrendingUp className="w-3.5 h-3.5 text-brand-cyan" />
          </div>
          <div className="text-2xl font-bold font-mono text-brand-cyan">
            {currentBalance} <span className="text-xs font-normal text-foreground-subtle">XP</span>
          </div>
          <p className="text-[10px] text-foreground-muted">
            Active spendable balance for seasonal rank & rewards.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-surface-subtle/80 border border-border/60 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono text-foreground-subtle uppercase">
              Lifetime Earned
            </span>
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-amber-300">
            {lifetimeXp} <span className="text-xs font-normal text-foreground-subtle">XP</span>
          </div>
          <p className="text-[10px] text-foreground-muted">
            Cumulative total earned across all past visits.
          </p>
        </div>
      </div>

      {/* Screen Reader Table Summary */}
      <table className="sr-only">
        <caption>XP Earnings Breakdown by Activity</caption>
        <thead>
          <tr>
            <th scope="col">Activity Category</th>
            <th scope="col">XP Credited</th>
            <th scope="col">Percentage</th>
            <th scope="col">Completed Transactions</th>
          </tr>
        </thead>
        <tbody>
          {breakdown.categories.map((c) => (
            <tr key={c.categoryKey}>
              <th scope="row">{c.title}</th>
              <td>{c.xp} XP</td>
              <td>{c.percentage}%</td>
              <td>{c.count} transactions</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Visual Chart & Categories */}
      {hasCreditedData ? (
        <div className="space-y-6">
          {/* Multi-Segment Proportion Bar */}
          <div className="space-y-2">
            <div className="flex justify-between items-center text-xs font-mono text-foreground-subtle">
              <span>Activity Proportion</span>
              <span>{breakdown.totalCreditedXp} XP Total</span>
            </div>
            <div
              className="w-full h-4 rounded-full bg-surface-subtle overflow-hidden flex border border-border/70 p-0.5 gap-0.5"
              role="progressbar"
              aria-valuenow={100}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Activity breakdown distribution"
            >
              {breakdown.categories
                .filter((c) => c.percentage > 0)
                .map((c) => (
                  <div
                    key={c.categoryKey}
                    style={{
                      width: `${c.percentage}%`,
                      backgroundColor: c.color
                    }}
                    className="h-full rounded-sm transition-all duration-300 relative group cursor-pointer"
                    onMouseEnter={() => setHoveredCategory(c.categoryKey)}
                    onMouseLeave={() => setHoveredCategory(null)}
                    title={`${c.title}: ${c.xp} XP (${c.percentage}%)`}
                  />
                ))}
            </div>
          </div>

          {/* Activity Category Breakdown Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {breakdown.categories.map((cat) => {
              const isHovered = hoveredCategory === cat.categoryKey;
              return (
                <div
                  key={cat.categoryKey}
                  onMouseEnter={() => setHoveredCategory(cat.categoryKey)}
                  onMouseLeave={() => setHoveredCategory(null)}
                  className={`p-4 rounded-2xl border transition-all ${
                    isHovered
                      ? 'border-brand-primary/60 bg-surface-elevated/90 shadow-lg'
                      : 'border-border/60 bg-surface-subtle/50 hover:border-border'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-8 h-8 rounded-xl flex items-center justify-center border border-border/80"
                        style={{ backgroundColor: `${cat.color}15` }}
                      >
                        {getCategoryIcon(cat.categoryKey)}
                      </div>
                      <div>
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <span>{cat.title}</span>
                          {cat.percentage > 0 && (
                            <span className="text-[10px] font-mono font-normal text-foreground-subtle">
                              ({cat.percentage}%)
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-foreground-muted mt-0.5 line-clamp-1">
                          {cat.description}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-sm font-extrabold font-mono text-white">
                        +{cat.xp} <span className="text-[10px] font-normal text-foreground-subtle">XP</span>
                      </div>
                      <div className="text-[10px] font-mono text-foreground-subtle">
                        {cat.count} {cat.count === 1 ? 'event' : 'events'}
                      </div>
                    </div>
                  </div>

                  {/* Micro Progress Bar */}
                  <div className="mt-3 w-full bg-surface-elevated h-1.5 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${cat.percentage}%`,
                        backgroundColor: cat.color
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Explanatory Empty State with Activity Preview */
        <div className="space-y-5">
          <div className="p-6 rounded-2xl border border-dashed border-border/80 bg-surface-subtle/30 text-center space-y-3">
            <div className="w-10 h-10 rounded-2xl bg-brand-cyan/10 border border-brand-cyan/30 flex items-center justify-center mx-auto text-brand-cyan">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-white">No XP Ledger History In Selected Period</h4>
              <p className="text-xs text-foreground-muted max-w-md mx-auto leading-relaxed">
                You haven't completed any verified activities during this timeframe. Complete your first console session or snack order to generate audited XP metrics!
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface border border-border/80 text-[11px] font-mono text-foreground-subtle">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              <span>Projected actions will credit automatically upon check-in</span>
            </div>
          </div>

          {/* Illustrative Earning Potential Guide */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono text-foreground-subtle">
              <span className="uppercase">Lounge Earning Potential Guide</span>
              <span className="text-[10px] text-brand-cyan font-sans flex items-center gap-1">
                <HelpCircle className="w-3 h-3" /> Standard Rates
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {breakdown.categories.map((cat) => (
                <div
                  key={cat.categoryKey}
                  className="p-3.5 rounded-xl border border-border/60 bg-surface-subtle/40 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-7 h-7 rounded-lg flex items-center justify-center border border-border/80"
                      style={{ backgroundColor: `${cat.color}15` }}
                    >
                      {getCategoryIcon(cat.categoryKey)}
                    </div>
                    <div>
                      <div className="font-semibold text-white text-xs">{cat.title}</div>
                      <div className="text-[10px] text-foreground-muted">{cat.description}</div>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-brand-cyan whitespace-nowrap">
                    1 XP / ₹10
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Safety Notice Disclosing Server Boundary */}
      <div className="p-3 rounded-xl bg-surface-subtle/60 border border-border/50 text-[11px] text-foreground-subtle flex items-start gap-2">
        <Clock className="w-3.5 h-3.5 text-brand-cyan shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-white">Authoritative Verification:</strong> XP is calculated and awarded exclusively by server-side lounge transactions. Previews represent non-binding estimates and are credited only after your visit or order is completed and verified at the front desk.
        </p>
      </div>
    </div>
  );
};
