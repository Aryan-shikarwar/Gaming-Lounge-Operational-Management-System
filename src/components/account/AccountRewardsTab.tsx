import React, { useState } from 'react';
import {
  Gift,
  Copy,
  Check
} from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../ui/useToast';
import {
  redeemReward,
  type CustomerRewardItem,
  type RedemptionRecord
} from '../../services/rewardsService';
import { formatDateDisplay } from '../../lib/utils';

interface AccountRewardsTabProps {
  currentXp: number;
  lifetimeXp: number;
  tier: string;
  rewards: CustomerRewardItem[];
  redemptions: RedemptionRecord[];
  onRedeemSuccess: () => void;
}

export const AccountRewardsTab: React.FC<AccountRewardsTabProps> = ({
  currentXp,
  lifetimeXp,
  tier,
  rewards,
  redemptions,
  onRedeemSuccess
}) => {
  const { showToast } = useToast();
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [selectedReward, setSelectedReward] = useState<CustomerRewardItem | null>(null);
  const [isRedeeming, setIsRedeeming] = useState(false);

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    showToast({ type: 'info', title: 'Copied', message: `Voucher code ${code} copied to clipboard.` });
    setTimeout(() => setCopiedCode(null), 2500);
  };

  const handleConfirmRedeem = async () => {
    if (!selectedReward) return;
    setIsRedeeming(true);

    try {
      const res = await redeemReward(selectedReward.id);
      if (res.success) {
        showToast({
          type: 'success',
          title: 'Reward Redeemed!',
          message: `Voucher generated: ${res.voucherCode}. ${res.xpSpent} XP deducted.`
        });
        setSelectedReward(null);
        onRedeemSuccess();
      } else {
        showToast({
          type: 'error',
          title: 'Redemption Failed',
          message: res.message
        });
      }
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Error',
        message: err?.message || 'Failed to redeem reward.'
      });
    } finally {
      setIsRedeeming(false);
    }
  };

  return (
    <div className="space-y-8 animate-fade-in">
      {/* XP Balance Header Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-6 rounded-3xl border border-border/80 bg-surface/95 space-y-1">
          <span className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
            AVAILABLE XP
          </span>
          <div className="text-3xl font-extrabold font-mono text-white">
            {currentXp}
          </div>
          <p className="text-[11px] text-foreground-muted">
            Redeemable for lounge snacks, play time, and perks.
          </p>
        </div>

        <div className="p-6 rounded-3xl border border-border/80 bg-surface/95 space-y-1">
          <span className="text-[11px] font-mono uppercase tracking-widest text-brand-primary font-semibold">
            LIFETIME EARNED
          </span>
          <div className="text-3xl font-extrabold font-mono text-white">
            {lifetimeXp}
          </div>
          <p className="text-[11px] text-foreground-muted">
            Lifetime status progression across sessions.
          </p>
        </div>

        <div className="p-6 rounded-3xl border border-border/80 bg-surface/95 space-y-1">
          <span className="text-[11px] font-mono uppercase tracking-widest text-status-success font-semibold">
            TIER LEVEL
          </span>
          <div className="text-3xl font-extrabold font-heading uppercase text-white">
            {tier || 'Bronze'}
          </div>
          <p className="text-[11px] text-foreground-muted">
            Standing tier for priority booking and invitations.
          </p>
        </div>
      </div>

      {/* Rewards Catalog Store */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold font-heading text-white">
              Lounge Loyalty Store
            </h2>
            <p className="text-xs text-foreground-muted">
              Redeem your hard-earned match XP for verified treats and extra console minutes.
            </p>
          </div>
        </div>

        {rewards.length === 0 ? (
          <Card className="p-8 text-center border-border/60 bg-surface/60">
            <Gift className="w-10 h-10 text-foreground-muted mx-auto mb-3 opacity-50" />
            <h3 className="text-base font-bold text-white">No Rewards in Catalog</h3>
            <p className="text-xs text-foreground-muted max-w-md mx-auto mt-1">
              No rewards are currently configured in the database. Lounge management will announce unlockable snacks and passes soon.
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {rewards.map((r) => {
              const isEligible = currentXp >= r.xpCost;
              return (
                <Card
                  key={r.id}
                  className="p-5 border-border/70 flex flex-col justify-between hover:border-brand-primary/50 transition-colors"
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <Badge
                        variant={isEligible ? 'success' : 'warning'}
                        className="text-[10px] font-mono uppercase"
                      >
                        {isEligible ? 'Eligible' : `Needs ${r.xpCost - currentXp} XP`}
                      </Badge>
                      <span className="text-xs font-mono font-bold text-amber-300">
                        {r.xpCost} XP
                      </span>
                    </div>

                    <h3 className="text-base font-bold text-white mt-1">{r.title}</h3>
                    <p className="text-xs text-foreground-muted mt-1 mb-3 line-clamp-2">
                      {r.description}
                    </p>

                    <div className="text-[11px] font-mono text-foreground-subtle">
                      Category: <span className="text-foreground capitalize">{r.rewardType.replace(/_/g, ' ')}</span>
                      {r.stockLimit !== null && (
                        <span> • Left: <strong className="text-foreground">{r.stockLimit}</strong></span>
                      )}
                    </div>
                  </div>

                  <div className="border-t border-border/40 pt-3 mt-4">
                    <Button
                      variant={isEligible ? 'primary' : 'outline'}
                      size="sm"
                      disabled={!isEligible}
                      onClick={() => setSelectedReward(r)}
                      className="w-full text-xs font-semibold"
                    >
                      {isEligible ? `Redeem (${r.xpCost} XP)` : `Requires ${r.xpCost} XP`}
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Redemption History */}
      <div className="space-y-4 pt-6 border-t border-border/60">
        <h2 className="text-xl font-bold font-heading text-white">
          Your Redeemed Vouchers
        </h2>

        {redemptions.length === 0 ? (
          <div className="p-8 rounded-2xl border border-dashed border-border/60 text-center text-xs text-foreground-muted">
            You have not redeemed any vouchers yet. Redeem an eligible reward above to generate a voucher code!
          </div>
        ) : (
          <div className="space-y-3">
            {redemptions.map((red) => (
              <div
                key={red.id}
                className="p-4 rounded-2xl border border-border/70 bg-surface/90 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={red.status === 'active' ? 'success' : red.status === 'redeemed' ? 'blue' : 'warning'}
                      className="text-[10px] font-mono uppercase"
                    >
                      {red.status}
                    </Badge>
                    <span className="text-xs text-foreground-muted">
                      Issued: {formatDateDisplay(red.createdAt)}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-white">{red.rewardTitle}</h4>
                  <p className="text-[11px] font-mono text-foreground-subtle">
                    Expires: {formatDateDisplay(red.expiresAt)}
                  </p>
                </div>

                <div className="flex items-center gap-2 bg-surface-subtle p-2 rounded-xl border border-border/60 self-start sm:self-auto">
                  <span className="font-mono text-xs font-bold text-brand-cyan tracking-wider">
                    {red.voucherCode}
                  </span>
                  <button
                    onClick={() => handleCopyCode(red.voucherCode)}
                    aria-label="Copy voucher code"
                    className="p-1.5 text-foreground-muted hover:text-white transition-colors"
                  >
                    {copiedCode === red.voucherCode ? (
                      <Check className="w-3.5 h-3.5 text-status-success" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {selectedReward && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 bg-surface border-border/80 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-white">
              Confirm Reward Redemption
            </h3>

            <p className="text-xs text-foreground-muted">
              Are you sure you want to redeem <strong>{selectedReward.title}</strong>?
            </p>

            <div className="p-4 rounded-2xl bg-surface-subtle border border-border/60 space-y-2 text-xs font-mono">
              <div className="flex justify-between">
                <span className="text-foreground-subtle">Current XP:</span>
                <span className="text-white font-bold">{currentXp}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-foreground-subtle">XP Cost:</span>
                <span className="text-amber-400 font-bold">-{selectedReward.xpCost}</span>
              </div>
              <div className="flex justify-between border-t border-border/40 pt-2">
                <span className="text-foreground-subtle">Remaining XP:</span>
                <span className="text-brand-cyan font-bold">{currentXp - selectedReward.xpCost}</span>
              </div>
            </div>

            <p className="text-[11px] text-foreground-subtle">
              An opaque voucher code valid for 30 days will be credited to your account. Present this code at the lounge counter to claim.
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedReward(null)}
                disabled={isRedeeming}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleConfirmRedeem}
                disabled={isRedeeming}
                className="font-semibold"
              >
                {isRedeeming ? 'Deducting XP...' : 'Confirm & Redeem'}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
};
