import React from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  Clock,
  ShieldCheck
} from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import {
  type MembershipPlanRow,
  type CustomerMembershipStatus
} from '../../services/membershipService';
import { formatDateDisplay } from '../../lib/utils';

interface AccountMembershipTabProps {
  status: CustomerMembershipStatus | null;
  availablePlans: MembershipPlanRow[];
}

export const AccountMembershipTab: React.FC<AccountMembershipTabProps> = ({
  status,
  availablePlans
}) => {
  const hasActive = status?.hasActiveMembership && status.membership;

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Active Membership Status Card */}
      <div>
        <h2 className="text-xl font-bold font-heading text-white mb-1">
          ESPL PRO & Pass Standing
        </h2>
        <p className="text-xs text-foreground-muted mb-4">
          Pre-paid gaming bundles and lounge club membership status.
        </p>

        {hasActive ? (
          <Card className="p-6 sm:p-8 border-brand-primary/50 bg-gradient-to-br from-surface via-surface-subtle to-surface shadow-xl space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant="blue" className="text-[10px] font-mono uppercase">
                    ACTIVE MEMBERSHIP
                  </Badge>
                  <span className="text-xs font-mono text-status-success font-semibold">
                    ● Verified
                  </span>
                </div>
                <h3 className="text-2xl font-bold font-heading text-white">
                  {status.membership?.planName}
                </h3>
                {status.membership?.description && (
                  <p className="text-xs text-foreground-muted">{status.membership.description}</p>
                )}
              </div>

              <div className="flex items-center gap-4 text-center">
                <div className="p-4 rounded-2xl bg-surface border border-border/60 min-w-[120px]">
                  <div className="text-[10px] font-mono text-brand-cyan uppercase font-semibold">
                    HOURS LEFT
                  </div>
                  <div className="text-2xl font-bold font-mono text-white mt-0.5">
                    {status.membership?.hoursRemaining}h
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-surface border border-border/60 min-w-[120px]">
                  <div className="text-[10px] font-mono text-status-warning uppercase font-semibold">
                    DAYS REMAINING
                  </div>
                  <div className="text-2xl font-bold font-mono text-white mt-0.5">
                    {status.membership?.daysRemaining}d
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-mono text-foreground-subtle border-t border-border/40 pt-4">
              <div>
                Activation Date: <strong className="text-foreground">{formatDateDisplay(status.membership!.startDate)}</strong>
              </div>
              <div>
                Valid Until: <strong className="text-foreground">{formatDateDisplay(status.membership!.endDate)}</strong>
              </div>
            </div>
          </Card>
        ) : (
          <Card className="p-8 text-center border-border/60 bg-surface/60">
            <Award className="w-10 h-10 text-foreground-muted mx-auto mb-3 opacity-50" />
            <h3 className="text-base font-bold text-white">No Active Membership Pass</h3>
            <p className="text-xs text-foreground-muted max-w-md mx-auto mt-1 mb-2">
              You are currently playing on standard pay-per-session rates. Pre-paid passes and monthly club subscriptions offer discounted hourly rates and priority console booking.
            </p>
          </Card>
        )}
      </div>

      {/* Available Plans Section */}
      <div className="space-y-4 pt-6 border-t border-border/60">
        <div>
          <h2 className="text-xl font-bold font-heading text-white">
            Available Pass & Membership Options
          </h2>
          <p className="text-xs text-foreground-muted">
            Official pass plans configured by ESPL lounge management.
          </p>
        </div>

        {availablePlans.length === 0 ? (
          <div className="p-8 rounded-2xl border border-dashed border-border/60 text-center text-xs text-foreground-muted">
            Pass plans are currently being scheduled by lounge management. Inquire with front desk staff for customized clan packages.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {availablePlans.map((plan) => (
              <Card
                key={plan.id}
                className="p-6 border-border/70 flex flex-col justify-between hover:border-brand-primary/50 transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <Badge variant="blue" className="text-[10px] font-mono uppercase">
                      {plan.duration_days} DAYS
                    </Badge>
                    <span className="text-xl font-black font-mono text-white">
                      ₹{plan.price}
                    </span>
                  </div>

                  <h3 className="text-lg font-bold text-white mt-1">{plan.name}</h3>
                  {plan.description && (
                    <p className="text-xs text-foreground-muted mt-2 mb-4 line-clamp-3">
                      {plan.description}
                    </p>
                  )}

                  <div className="space-y-2 text-xs text-foreground-muted border-t border-border/40 pt-4">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-brand-cyan shrink-0" />
                      <span>{plan.included_hours} Hours Included Gaming</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-brand-primary shrink-0" />
                      <span>Valid across PlayStation and Pool</span>
                    </div>
                  </div>
                </div>

                <div className="pt-6 border-t border-border/40 mt-6">
                  <Link to="/contact" className="w-full">
                    <Button variant="secondary" size="sm" className="w-full text-xs font-semibold">
                      Inquire at Front Desk
                    </Button>
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
