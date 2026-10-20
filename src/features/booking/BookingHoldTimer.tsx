import React, { useEffect, useState } from 'react';
import { Clock, AlertTriangle } from 'lucide-react';

interface BookingHoldTimerProps {
  holdExpiresAt: string;
  onExpired?: () => void;
}

export const BookingHoldTimer: React.FC<BookingHoldTimerProps> = ({ holdExpiresAt, onExpired }) => {
  const [secondsLeft, setSecondsLeft] = useState<number>(() => {
    const target = new Date(holdExpiresAt).getTime();
    return Math.max(0, Math.floor((target - Date.now()) / 1000));
  });

  useEffect(() => {
    const interval = setInterval(() => {
      const target = new Date(holdExpiresAt).getTime();
      const remaining = Math.max(0, Math.floor((target - Date.now()) / 1000));
      setSecondsLeft(remaining);

      if (remaining <= 0) {
        clearInterval(interval);
        onExpired?.();
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [holdExpiresAt, onExpired]);

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const formatted = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  const isUrgent = secondsLeft > 0 && secondsLeft <= 120;
  const isWarning = secondsLeft > 120 && secondsLeft <= 300;
  const isExpired = secondsLeft <= 0;

  if (isExpired) {
    return (
      <div className="flex items-center gap-2 p-3 rounded-xl bg-status-error/10 border border-status-error/30 text-status-error text-xs font-mono font-medium animate-pulse">
        <AlertTriangle className="w-4 h-4 shrink-0 text-status-error" />
        <span>Reservation hold has expired. The time slot has been returned to available capacity.</span>
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-between p-3 rounded-xl border text-xs font-mono transition-colors ${
        isUrgent
          ? 'bg-status-error/10 border-status-error/40 text-status-error'
          : isWarning
          ? 'bg-brand-gold/10 border-brand-gold/40 text-brand-gold'
          : 'bg-brand-cyan/10 border-brand-cyan/30 text-brand-cyan'
      }`}
    >
      <div className="flex items-center gap-2">
        <Clock className={`w-4 h-4 shrink-0 ${isUrgent ? 'animate-spin' : ''}`} />
        <span>Temporary 10-Minute Hold</span>
      </div>
      <div className="font-bold text-sm tracking-wider font-mono">
        {formatted}
      </div>
    </div>
  );
};
