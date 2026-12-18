import React, { useState } from 'react';
import {
  Copy,
  Check,
  Share2,
  ShieldCheck
} from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../ui/useToast';
import {
  claimReferralCode,
  type CustomerReferralSummary
} from '../../services/referralService';
import { formatDateDisplay } from '../../lib/utils';

interface AccountReferralsTabProps {
  summary: CustomerReferralSummary | null;
  onRefresh: () => void;
}

export const AccountReferralsTab: React.FC<AccountReferralsTabProps> = ({
  summary,
  onRefresh
}) => {
  const { showToast } = useToast();
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Claim referral code form
  const [inputCode, setInputCode] = useState('');
  const [isClaiming, setIsClaiming] = useState(false);

  const referralCode = summary?.referralCode || 'LOUNGE-PLAYER';
  const referralLink = summary?.referralLink || `${window.location.origin}/book?ref=${referralCode}`;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(referralLink);
    setCopiedLink(true);
    showToast({ type: 'info', title: 'Link Copied', message: 'Referral link copied to clipboard!' });
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(referralCode);
    setCopiedCode(true);
    showToast({ type: 'info', title: 'Code Copied', message: `Code "${referralCode}" copied to clipboard!` });
    setTimeout(() => setCopiedCode(false), 2500);
  };

  const handleClaimCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputCode.trim()) return;

    setIsClaiming(true);
    const res = await claimReferralCode(inputCode);
    if (res.success) {
      showToast({ type: 'success', title: 'Referral Linked', message: res.message });
      setInputCode('');
      onRefresh();
    } else {
      showToast({ type: 'error', title: 'Link Failed', message: res.message });
    }
    setIsClaiming(false);
  };

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header Banner */}
      <div className="p-6 sm:p-8 rounded-3xl border border-border/80 bg-gradient-to-br from-surface via-surface-subtle to-surface shadow-xl space-y-6">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="blue" className="text-[10px] font-mono uppercase">
              PLAYER REFERRAL PROGRAM
            </Badge>
          </div>
          <h2 className="text-2xl font-bold font-heading text-white">
            Invite Friends & Squadmates
          </h2>
          <p className="text-xs text-foreground-muted max-w-xl">
            Give gaming friends your personal invite link. When they play their first session at the lounge, both of you earn exclusive XP standing.
          </p>
        </div>

        {/* Unique Code & Link Share Bar */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-surface border border-border/60 space-y-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-foreground-subtle">
              YOUR PERSONAL INVITE CODE
            </span>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-base font-extrabold text-white tracking-wider">
                {referralCode}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={handleCopyCode}
                className="text-xs gap-1.5"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-status-success" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCode ? 'Copied' : 'Copy'}</span>
              </Button>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-surface border border-border/60 space-y-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-foreground-subtle">
              SHAREABLE BOOKING LINK
            </span>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-brand-cyan truncate max-w-[200px] sm:max-w-[260px]">
                {referralLink}
              </span>
              <Button
                variant="primary"
                size="sm"
                onClick={handleCopyLink}
                className="text-xs gap-1.5 shrink-0 font-semibold"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Copied Link' : 'Copy Link'}</span>
              </Button>
            </div>
          </div>
        </div>

        {/* Program Status & XP Preview Notice */}
        <div className="p-4 sm:p-5 rounded-2xl bg-brand-cyan/5 border border-brand-cyan/20 space-y-2 text-xs text-foreground-subtle">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-brand-cyan shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-white">Program Status:</span>
                <span className="text-[10px] font-mono text-brand-cyan">Referral Reward Eligibility & XP Preview</span>
              </div>
              <p className="leading-relaxed mt-0.5">
                {summary?.rewardDescription || 'Referral reward rates are configurable in the Lounge Admin Control Center.'}
              </p>
              <div className="pt-1 text-[11px] text-foreground-muted">
                {summary?.isRewardConfigured
                  ? 'Complete this eligible activity: Invite friends who complete their first lounge booking to earn an estimated reward.'
                  : 'XP rewards for this activity have not been configured yet (pending lounge owner confirmation).'}
              </div>
            </div>
          </div>
          <div className="pt-2 border-t border-border/50 text-[10px] text-foreground-subtle flex items-center gap-1.5 font-mono">
            <span>• Previews are not a credit. Final XP is awarded only after the referee completes a verified physical session. Self-referrals strictly prohibited.</span>
          </div>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5 border-border/60">
          <div className="text-[10px] font-mono uppercase tracking-wider text-foreground-subtle">
            FRIENDS INVITED
          </div>
          <div className="text-3xl font-extrabold font-mono text-white mt-1">
            {summary?.totalReferred ?? 0}
          </div>
          <p className="text-[11px] text-foreground-muted mt-1">
            Players registered with your link
          </p>
        </Card>

        <Card className="p-5 border-border/60">
          <div className="text-[10px] font-mono uppercase tracking-wider text-brand-cyan">
            COMPLETED MATCHES
          </div>
          <div className="text-3xl font-extrabold font-mono text-white mt-1">
            {summary?.qualifiedCount ?? 0}
          </div>
          <p className="text-[11px] text-foreground-muted mt-1">
            Friends who completed a session
          </p>
        </Card>

        <Card className="p-5 border-border/60">
          <div className="text-[10px] font-mono uppercase tracking-wider text-status-success">
            BONUS REWARDS
          </div>
          <div className="text-3xl font-extrabold font-mono text-white mt-1">
            {summary?.rewardedCount ?? 0}
          </div>
          <p className="text-[11px] text-foreground-muted mt-1">
            Conversions credited with bonus XP
          </p>
        </Card>
      </div>

      {/* Invited Friends List */}
      <div className="space-y-4">
        <h3 className="text-lg font-bold font-heading text-white">
          Referred Friends History
        </h3>

        {!summary?.referrals || summary.referrals.length === 0 ? (
          <div className="p-8 rounded-2xl border border-dashed border-border/60 text-center text-xs text-foreground-muted">
            No friends have registered with your invite link yet. Share your code above to start tracking!
          </div>
        ) : (
          <div className="space-y-2">
            {summary.referrals.map((ref) => (
              <div
                key={ref.id}
                className="p-4 rounded-2xl border border-border/60 bg-surface/80 flex items-center justify-between text-xs font-mono"
              >
                <div>
                  <div className="font-bold text-white">{ref.refereeTag}</div>
                  <div className="text-[10px] text-foreground-subtle">
                    Joined: {formatDateDisplay(ref.createdAt)}
                  </div>
                </div>

                <Badge
                  variant={ref.status === 'rewarded' ? 'success' : ref.status === 'qualified' ? 'blue' : 'warning'}
                  className="text-[10px] uppercase font-mono"
                >
                  {ref.status}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Were you referred by a friend? */}
      <Card className="p-6 border-border/70 bg-surface/90 space-y-3">
        <h4 className="text-sm font-bold text-white">
          Were you referred by a friend?
        </h4>
        <p className="text-xs text-foreground-muted">
          If a lounge member shared their invite code with you, link it to your account here.
        </p>

        <form onSubmit={handleClaimCode} className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            required
            placeholder="Enter Friend's Code (e.g. LOUNGE-GAMER-123)"
            value={inputCode}
            onChange={(e) => setInputCode(e.target.value.toUpperCase())}
            className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white font-mono uppercase text-xs focus:border-brand-primary outline-none"
          />
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            disabled={isClaiming}
            className="text-xs font-semibold"
          >
            {isClaiming ? 'Linking...' : 'Link Referral Code'}
          </Button>
        </form>
      </Card>
    </div>
  );
};
