import React, { useState, useEffect } from 'react';
import {
  Users,
  RefreshCw,
  AlertTriangle
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { getAllReferralsAdmin, type ReferralRow } from '../../services/referralService';
import { formatDateDisplay } from '../../lib/utils';

export const AdminReferralsPage: React.FC = () => {
  const [referrals, setReferrals] = useState<ReferralRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadReferrals = async () => {
    setIsLoading(true);
    const data = await getAllReferralsAdmin();
    setReferrals(data);
    setIsLoading(false);
  };

  useEffect(() => {
    let isMounted = true;
    getAllReferralsAdmin()
      .then((data) => {
        if (isMounted) {
          setReferrals(data || []);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        console.warn('Failed to load referrals:', err);
        if (isMounted) setIsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const registeredCount = referrals.filter((r) => r.status === 'registered').length;
  const qualifiedCount = referrals.filter((r) => r.status === 'qualified').length;
  const rewardedCount = referrals.filter((r) => r.status === 'rewarded').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-widest text-brand-primary font-semibold">
            PLAYER ACQUISITION & ADVOCACY
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-white mt-0.5">
            Referrals & Conversions Overview
          </h1>
          <p className="text-xs text-foreground-subtle mt-1">
            Monitor player referral links, registered invites, qualified bookings, and bonus distributions.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={loadReferrals} disabled={isLoading} className="text-xs gap-1.5">
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Program Status Notice */}
      <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-amber-300 font-medium">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
          <span>Referral Program Reward Configuration: <strong>[PENDING CLIENT CONFIRMATION]</strong></span>
        </div>
        <p className="text-foreground-muted text-[11px]">
          Referral tracking is active. Automated XP rewards will remain uncommitted until confirmed by ESPL lounge management.
        </p>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5 border-border/60">
          <div className="text-[10px] font-mono uppercase tracking-wider text-foreground-subtle">
            REGISTERED INVITES
          </div>
          <div className="text-2xl font-bold font-mono text-white mt-1">
            {registeredCount}
          </div>
          <div className="text-[11px] text-foreground-muted mt-1">
            Friends linked via unique referral codes
          </div>
        </Card>

        <Card className="p-5 border-border/60">
          <div className="text-[10px] font-mono uppercase tracking-wider text-brand-cyan">
            QUALIFIED VISITS
          </div>
          <div className="text-2xl font-bold font-mono text-white mt-1">
            {qualifiedCount}
          </div>
          <div className="text-[11px] text-foreground-muted mt-1">
            Referees with confirmed completed reservations
          </div>
        </Card>

        <Card className="p-5 border-border/60">
          <div className="text-[10px] font-mono uppercase tracking-wider text-status-success">
            REWARDED CONVERSIONS
          </div>
          <div className="text-2xl font-bold font-mono text-white mt-1">
            {rewardedCount}
          </div>
          <div className="text-[11px] text-foreground-muted mt-1">
            Conversions awarded bonus XP
          </div>
        </Card>
      </div>

      {/* Referrals Table / Empty State */}
      {isLoading ? (
        <div className="py-16 text-center text-xs text-foreground-muted font-mono">
          Loading referral records...
        </div>
      ) : referrals.length === 0 ? (
        <Card className="p-8 text-center border-border/60">
          <Users className="w-10 h-10 text-foreground-muted mx-auto mb-3 opacity-60" />
          <h3 className="text-base font-bold text-white">No Referrals Registered in Database</h3>
          <p className="text-xs text-foreground-muted max-w-md mx-auto mt-1">
            As players share their personal invite codes from their account command center, conversions will appear here.
          </p>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border/60 bg-surface">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-subtle text-[11px] uppercase font-mono text-foreground-subtle border-b border-border/60">
              <tr>
                <th className="px-4 py-3">Referral Code</th>
                <th className="px-4 py-3">Referrer ID</th>
                <th className="px-4 py-3">Referee ID</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3">Rewarded At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40 font-mono">
              {referrals.map((r) => (
                <tr key={r.id} className="hover:bg-white/5 transition-colors">
                  <td className="px-4 py-3 font-bold text-white">{r.referral_code}</td>
                  <td className="px-4 py-3 text-foreground-muted">{r.referrer_id.slice(0, 8)}...</td>
                  <td className="px-4 py-3 text-foreground-muted">{r.referee_id ? `${r.referee_id.slice(0, 8)}...` : 'Pending'}</td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={r.status === 'rewarded' ? 'success' : r.status === 'qualified' ? 'blue' : 'warning'}
                      className="text-[10px] uppercase"
                    >
                      {r.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-foreground-subtle">{formatDateDisplay(r.created_at)}</td>
                  <td className="px-4 py-3 text-foreground-subtle">
                    {r.rewarded_at ? formatDateDisplay(r.rewarded_at) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
