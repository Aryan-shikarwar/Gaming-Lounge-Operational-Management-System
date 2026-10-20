import React, { useState } from 'react';
import {
  X,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ShieldCheck,
  RefreshCw,
  User,
  Monitor,
  Gamepad2,
  Phone,
  ArrowRight
} from 'lucide-react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { Input } from '../ui/Input';
import { formatTimeDisplay } from '../../lib/utils';
import {
  type ActiveSessionItem,
  type CheckoutSessionResult,
  checkoutStationSession,
  maskPhoneNumber
} from '../../services/adminService';

export interface CheckoutConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: ActiveSessionItem | null;
  onCheckoutComplete?: (result: CheckoutSessionResult) => void;
}

export const CheckoutConfirmModal: React.FC<CheckoutConfirmModalProps> = ({
  isOpen,
  onClose,
  session,
  onCheckoutComplete
}) => {
  const [staffNotes, setStaffNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [result, setResult] = useState<CheckoutSessionResult | null>(null);

  if (!isOpen || !session) return null;

  const handleCheckout = async () => {
    setIsSubmitting(true);
    setResult(null);

    const res = await checkoutStationSession({
      stationId: session.stationId,
      bookingId: session.bookingId,
      staffNotes: staffNotes.trim() || undefined
    });

    setIsSubmitting(false);
    setResult(res);

    if (res.success) {
      onCheckoutComplete?.(res);
    }
  };

  const handleModalClose = () => {
    if (isSubmitting) return;
    setStaffNotes('');
    setResult(null);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in"
      onClick={handleModalClose}
    >
      <div
        className="relative w-full max-w-lg bg-surface border border-border/80 rounded-3xl shadow-2xl overflow-hidden text-foreground"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Accent Strip */}
        <div className="h-1.5 w-full bg-gradient-to-r from-brand-cyan via-brand-primary to-brand-magenta" />

        {/* Close Button */}
        <button
          type="button"
          onClick={handleModalClose}
          aria-label="Close checkout modal"
          disabled={isSubmitting}
          className="absolute top-4 right-4 p-2 text-foreground-subtle hover:text-foreground rounded-xl hover:bg-surface-elevated transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="p-6 sm:p-7 space-y-5">
          {/* Header */}
          <div className="space-y-1">
            <span className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
              COUNTER OPERATIONS • SESSION LIFECYCLE
            </span>
            <h2 id="checkout-modal-title" className="text-xl sm:text-2xl font-bold font-heading text-foreground">
              End Gaming Session & Free Bay
            </h2>
            <p className="text-xs text-foreground-subtle leading-relaxed">
              Verify customer play duration, inspect returned hardware and peripherals, and restore the station to available capacity.
            </p>
          </div>

          {/* Session Overview Card */}
          <div className="p-4 rounded-2xl bg-surface-subtle border border-border/60 space-y-3 text-xs">
            {/* Station Identity Row */}
            <div className="flex items-center justify-between border-b border-border/40 pb-2.5">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-brand-cyan/15 border border-brand-cyan/30 text-brand-cyan flex items-center justify-center">
                  <Monitor className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-mono font-bold text-sm text-foreground flex items-center gap-1.5">
                    <span>{session.stationCode}</span>
                    <span className="text-foreground-subtle font-normal">({session.stationName})</span>
                  </div>
                  <div className="text-[11px] text-foreground-subtle font-mono">
                    {session.categoryName}
                  </div>
                </div>
              </div>

              <Badge
                variant={session.isOverdue ? 'warning' : 'blue'}
                className="font-mono text-[10px] uppercase tracking-wider"
              >
                {session.isOverdue ? 'SESSION OVERDUE' : 'ACTIVE IN PLAY'}
              </Badge>
            </div>

            {/* Player & Booking Info */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="space-y-0.5">
                <div className="text-[11px] text-foreground-subtle flex items-center gap-1">
                  <User className="w-3 h-3 text-brand-cyan" />
                  <span>Player Name</span>
                </div>
                <div className="font-semibold text-foreground truncate">{session.guestName}</div>
              </div>

              <div className="space-y-0.5">
                <div className="text-[11px] text-foreground-subtle flex items-center gap-1">
                  <Phone className="w-3 h-3 text-brand-cyan" />
                  <span>Contact (Masked)</span>
                </div>
                <div className="font-mono text-foreground">{maskPhoneNumber(session.guestPhone)}</div>
              </div>

              <div className="space-y-0.5">
                <div className="text-[11px] text-foreground-subtle">Booking Reference</div>
                <div className="font-mono font-semibold text-foreground truncate">{session.bookingCode}</div>
              </div>

              <div className="space-y-0.5">
                <div className="text-[11px] text-foreground-subtle">Purchased Duration</div>
                <div className="font-mono font-semibold text-foreground">{session.durationMinutes} Minutes</div>
              </div>
            </div>

            {/* Timing Progress Banner */}
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/40 text-[11px] font-mono">
              <div className="flex justify-between">
                <span className="text-foreground-subtle">Check-in:</span>
                <span className="text-foreground font-semibold">{formatTimeDisplay(session.checkedInAt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-foreground-subtle">Scheduled End:</span>
                <span className="text-foreground font-semibold">{formatTimeDisplay(session.endTime)}</span>
              </div>
            </div>

            {/* Authoritative Overdue or Remaining Banner */}
            <div
              className={`p-3 rounded-xl border flex items-center justify-between text-xs font-mono ${
                session.isOverdue
                  ? 'bg-status-warning/15 border-status-warning/40 text-status-warning font-bold'
                  : 'bg-brand-cyan/10 border-brand-cyan/30 text-brand-cyan'
              }`}
            >
              <div className="flex items-center gap-2">
                {session.isOverdue ? (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                ) : (
                  <Clock className="w-4 h-4 shrink-0" />
                )}
                <span>{session.isOverdue ? 'Session Exceeded Purchased Time' : 'Time Status'}</span>
              </div>
              <span className="font-bold text-sm">{session.formattedRemaining}</span>
            </div>
          </div>

          {/* Peripheral Check Reminder */}
          <div className="p-3 rounded-xl bg-surface border border-border/50 text-[11px] text-foreground-subtle flex items-start gap-2.5">
            <Gamepad2 className="w-4 h-4 text-brand-primary shrink-0 mt-0.5" />
            <span className="leading-relaxed">
              <strong className="text-foreground font-medium">Lounge Floor Protocol:</strong> Inspect DualSense / DualShock controllers, steering wheel rigs, and headsets for physical condition before finalizing checkout.
            </span>
          </div>

          {/* Optional Staff Notes */}
          {!result?.success && (
            <div className="space-y-1.5">
              <label htmlFor="staff-checkout-notes" className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-brand-cyan" />
                <span>Attendant Operational Notes (Optional)</span>
              </label>
              <Input
                id="staff-checkout-notes"
                value={staffNotes}
                onChange={(e) => setStaffNotes(e.target.value)}
                placeholder="e.g. Returned with 2 controllers in good condition; headset checked..."
                className="text-xs"
                disabled={isSubmitting}
              />
            </div>
          )}

          {/* Feedback & Result Banner */}
          {result && (
            <div
              className={`p-4 rounded-2xl border text-xs space-y-1.5 animate-fade-in ${
                result.success
                  ? 'bg-status-success/15 border-status-success/40 text-emerald-300'
                  : 'bg-status-error/15 border-status-error/40 text-red-300'
              }`}
            >
              <div className="flex items-center gap-2 font-bold text-sm">
                {result.success ? (
                  <CheckCircle2 className="w-4 h-4 text-status-success shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-status-error shrink-0" />
                )}
                <span>{result.success ? 'Session Successfully Completed' : 'Checkout Request Rejected'}</span>
              </div>
              <p className="leading-relaxed text-[11px]">{result.message}</p>
              {result.success && result.actualDurationMinutes !== undefined && (
                <div className="pt-1.5 border-t border-emerald-500/30 flex justify-between text-[11px] font-mono text-emerald-200">
                  <span>Purchased: {result.durationMinutes || session.durationMinutes}m</span>
                  <span>Actual Duration: {result.actualDurationMinutes}m</span>
                </div>
              )}
            </div>
          )}

          {/* Action Buttons */}
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-end gap-2.5">
            {!result?.success ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={handleModalClose}
                  disabled={isSubmitting}
                  className="w-full sm:w-auto text-xs"
                >
                  Cancel
                </Button>

                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  disabled={isSubmitting}
                  onClick={handleCheckout}
                  className="w-full sm:w-auto text-xs font-semibold gap-2 py-2.5 shadow-lg shadow-brand-cyan/20"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Releasing Station in Database...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Confirm Check-Out & Free {session.stationCode}</span>
                      <ArrowRight className="w-3.5 h-3.5 ml-1" />
                    </>
                  )}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={handleModalClose}
                className="w-full text-xs font-semibold"
              >
                Done
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
