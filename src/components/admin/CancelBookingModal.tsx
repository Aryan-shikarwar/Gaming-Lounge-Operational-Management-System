import React, { useState } from 'react';
import {
  X,
  AlertTriangle,
  RefreshCw,
  CalendarX,
  User,
  ShieldAlert
} from 'lucide-react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { formatTimeDisplay, formatINR } from '../../lib/utils';
import {
  type AdminBookingItem,
  cancelBooking,
  maskPhoneNumber
} from '../../services/adminService';

export interface CancelBookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  booking: AdminBookingItem | null;
  onCancellationComplete?: (bookingCode: string) => void;
}

export const CancelBookingModal: React.FC<CancelBookingModalProps> = ({
  isOpen,
  onClose,
  booking,
  onCancellationComplete
}) => {
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !booking) return null;

  const isActiveSession = ['checked_in', 'in_progress'].includes(booking.status);
  const isCompleted = booking.status === 'completed';

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      setErrorMessage('Please provide an administrative cancellation reason.');
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);

    const result = await cancelBooking(booking.id, reason.trim());
    setIsSubmitting(false);

    if (result.success) {
      setReason('');
      onClose();
      if (onCancellationComplete) {
        onCancellationComplete(booking.bookingCode);
      }
    } else {
      setErrorMessage(result.error || 'Failed to cancel reservation.');
    }
  };

  const handleModalClose = () => {
    if (isSubmitting) return;
    setReason('');
    setErrorMessage(null);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in"
      onClick={handleModalClose}
    >
      <div
        className="relative w-full max-w-md bg-surface border border-border/80 rounded-3xl shadow-2xl overflow-hidden text-foreground"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Accent Bar */}
        <div className="h-1.5 w-full bg-gradient-to-r from-status-error via-amber-500 to-status-error" />

        {/* Close Button */}
        <button
          type="button"
          onClick={handleModalClose}
          aria-label="Close cancel modal"
          disabled={isSubmitting}
          className="absolute top-4 right-4 p-2 text-foreground-subtle hover:text-foreground rounded-xl hover:bg-surface-elevated transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-status-error/10 border border-status-error/30 text-status-error flex items-center justify-center shrink-0">
              <CalendarX className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-mono uppercase tracking-widest text-status-error font-semibold">
                RESERVATION CANCELLATION
              </div>
              <h3 id="cancel-modal-title" className="text-lg font-bold font-heading text-foreground">
                Cancel Booking {booking.bookingCode}
              </h3>
            </div>
          </div>

          {/* Booking Summary Box */}
          <div className="p-3.5 rounded-2xl bg-surface-subtle border border-border/60 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-foreground flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-brand-cyan" />
                <span>{booking.guestName}</span>
              </span>
              <span className="font-mono text-foreground-subtle text-[11px]">
                {maskPhoneNumber(booking.guestPhone)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-foreground-subtle pt-1 border-t border-border/40">
              <div>
                <span className="text-foreground-subtle/80 block">Experience</span>
                <span className="text-foreground font-semibold">{booking.categoryName}</span>
              </div>
              <div>
                <span className="text-foreground-subtle/80 block">Start Time</span>
                <span className="text-foreground">{formatTimeDisplay(booking.startTime)}</span>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono pt-1">
              <span>Total Value: <strong className="text-foreground">{formatINR(booking.totalAmount)}</strong></span>
              <Badge variant={booking.status === 'confirmed' ? 'success' : 'muted'} className="text-[10px] py-0">
                {booking.status.toUpperCase()}
              </Badge>
            </div>
          </div>

          {/* Active Session Invariant Block */}
          {isActiveSession ? (
            <div className="p-3.5 rounded-2xl bg-status-error/10 border border-status-error/40 space-y-2 text-xs">
              <div className="flex items-center gap-2 text-status-error font-bold">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Active Session Cannot Be Cancelled</span>
              </div>
              <p className="text-[11px] text-foreground-subtle leading-relaxed">
                This booking is currently <strong>{booking.status.toUpperCase()}</strong> and occupying physical station <strong>{booking.stationCode || 'Bay'}</strong>. You must navigate to <strong>Station Inventory</strong> and perform an authorized <strong>Session Check-Out</strong> to inspect hardware and free the station.
              </p>
              <div className="pt-1">
                <Button variant="outline" size="sm" onClick={handleModalClose} className="w-full text-xs">
                  Return to Management
                </Button>
              </div>
            </div>
          ) : isCompleted ? (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-xs text-foreground-subtle space-y-1">
              <div className="flex items-center gap-2 text-amber-400 font-bold">
                <AlertTriangle className="w-4 h-4" />
                <span>Session Already Completed</span>
              </div>
              <p className="text-[11px]">This reservation was already completed and cannot be marked cancelled.</p>
            </div>
          ) : (
            <form onSubmit={handleConfirmCancel} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="cancellation-reason" className="text-xs font-semibold text-foreground flex items-center justify-between">
                  <span>Administrative Reason</span>
                  <span className="text-[10px] text-status-error font-mono">* Required for Audit</span>
                </label>
                <textarea
                  id="cancellation-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Customer called to cancel due to rain; No-show after 15m grace; Rescheduling..."
                  rows={3}
                  disabled={isSubmitting}
                  className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border text-foreground text-xs focus:outline-none focus:ring-2 focus:ring-status-error font-mono resize-none"
                  required
                />
              </div>

              {/* Policy Reminder */}
              <div className="p-3 rounded-xl bg-surface-subtle/60 border border-border/40 text-[11px] text-foreground-subtle leading-relaxed">
                <span className="font-semibold text-foreground">Audit Notice: </span>
                Cancellation is non-destructive. Historical records and timestamps are preserved in the immutable audit log. Capacity will immediately be restored for customer booking.
              </div>

              {errorMessage && (
                <div className="p-2.5 rounded-xl bg-status-error/10 border border-status-error/40 text-xs text-status-error flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleModalClose}
                  disabled={isSubmitting}
                  className="text-xs"
                >
                  Keep Reservation
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={isSubmitting || !reason.trim()}
                  className="text-xs font-semibold bg-status-error hover:bg-status-error/90 text-white gap-1.5"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Cancelling...</span>
                    </>
                  ) : (
                    <span>Confirm Cancellation</span>
                  )}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
