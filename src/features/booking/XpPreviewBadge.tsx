import React, { useEffect, useState } from 'react';
import { Sparkles, ShieldCheck, Clock } from 'lucide-react';
import {
  calculateBookingXpPreview,
  calculateFoodOrderXpPreview,
  type XpPreviewEstimate
} from '../../services/loyaltyPreviewService';

interface XpPreviewBadgeProps {
  amount: number;
  activityType?: 'booking' | 'food';
  showExplanation?: boolean;
}

export const XpPreviewBadge: React.FC<XpPreviewBadgeProps> = ({
  amount,
  activityType = 'booking',
  showExplanation = false
}) => {
  const [estimate, setEstimate] = useState<XpPreviewEstimate | null>(null);

  useEffect(() => {
    let isMounted = true;
    const fetchEstimate = activityType === 'food'
      ? calculateFoodOrderXpPreview(amount)
      : calculateBookingXpPreview(amount);

    fetchEstimate.then((res) => {
      if (isMounted) setEstimate(res);
    });

    return () => {
      isMounted = false;
    };
  }, [amount, activityType]);

  if (!estimate) {
    return null;
  }

  if (!estimate.isConfigured) {
    return (
      <div className="text-[11px] text-foreground-muted flex items-center gap-1.5 font-mono">
        <Clock className="w-3.5 h-3.5 text-amber-400" />
        <span>XP rewards for this activity have not been configured yet.</span>
      </div>
    );
  }

  if (estimate.estimatedXp <= 0) {
    return null;
  }

  return (
    <div className="space-y-1">
      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-primary/10 border border-brand-primary/30 text-brand-primary text-xs font-mono font-semibold">
        <Sparkles className="w-3.5 h-3.5 text-brand-primary animate-pulse" />
        <span>Complete this eligible activity to earn an estimated +{estimate.estimatedXp} XP</span>
        <span className="text-[10px] text-foreground-subtle hidden sm:inline">
          (₹{estimate.rateRupeesPerXp} = 1 XP)
        </span>
      </div>

      {showExplanation && (
        <p className="text-[10px] text-foreground-subtle flex items-center gap-1">
          <ShieldCheck className="w-3 h-3 text-status-success shrink-0" />
          <span>
            Preview only. XP is credited upon backend verification of completed session/fulfillment.
          </span>
        </p>
      )}
    </div>
  );
};
