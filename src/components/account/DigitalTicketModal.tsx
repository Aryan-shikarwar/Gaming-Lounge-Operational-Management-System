import React from 'react';
import { X, Calendar, Clock, MapPin, ShieldCheck, AlertCircle } from 'lucide-react';
import { QrCodeView } from '../ui/QrCodeView';
import { Badge } from '../ui/Badge';
import { formatDateDisplay, formatTimeDisplay } from '../../lib/utils';
import type { CustomerBookingRecord } from '../../services/customerAccountService';
import { ARENAOS_BUSINESS_INFO } from '../../config/arenaosData';

export interface DigitalTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
  booking: CustomerBookingRecord | null;
}

export const DigitalTicketModal: React.FC<DigitalTicketModalProps> = ({
  isOpen,
  onClose,
  booking
}) => {
  if (!isOpen || !booking) return null;

  const isConfirmed = booking.status === 'confirmed';
  const isCheckedIn = booking.status === 'checked_in' || booking.status === 'in_progress';
  const isEligible = isConfirmed || isCheckedIn;
  const hasTicket = Boolean(booking.ticket);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ticket-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in"
    >
      <div
        className="relative w-full max-w-lg bg-surface border border-border/80 rounded-3xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Accent Strip */}
        <div className="h-2 w-full bg-gradient-to-r from-brand-cyan via-brand-primary to-status-success" />

        {/* Close Button */}
        <button
          onClick={onClose}
          aria-label="Close digital ticket"
          className="absolute top-4 right-4 p-2 text-foreground-muted hover:text-white rounded-lg hover:bg-white/5 transition-colors z-10"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="p-6 sm:p-8 space-y-6">
          {/* Header */}
          <div className="border-b border-border/60 pb-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
                LOUNGE VERIFIED PASS
              </span>
              <Badge variant={isCheckedIn ? 'blue' : 'success'} className="font-mono text-xs">
                {isCheckedIn ? 'IN SESSION' : 'VALID PASS'}
              </Badge>
            </div>
            <h2 id="ticket-modal-title" className="text-2xl font-bold font-heading text-white mt-1">
              {booking.categoryName}
            </h2>
            <div className="font-mono text-xs text-foreground-subtle mt-0.5">
              Code: <span className="text-white font-semibold">{booking.bookingCode}</span>
            </div>
          </div>

          {/* QR Code Presentation */}
          {isEligible && hasTicket ? (
            <div className="p-6 rounded-2xl bg-surface-subtle/80 border border-border/60 flex flex-col items-center text-center space-y-4">
              <div className="text-[11px] font-mono uppercase tracking-wider text-brand-cyan font-bold">
                SCAN AT LOUNGE DESK
              </div>

              {booking.ticket?.tokenHash ? (
                <QrCodeView
                  value={`arenaos:token:${booking.ticket.tokenHash}`}
                  ticketReference={booking.ticket.ticketReference}
                  size={190}
                />
              ) : (
                <div className="p-6 text-center space-y-2">
                  <ShieldCheck className="w-8 h-8 text-foreground-subtle mx-auto opacity-50" />
                  <p className="text-xs text-foreground-subtle">
                    Pass issued. Reference: {booking.ticket?.ticketReference}
                  </p>
                </div>
              )}

              <p className="text-[11px] text-foreground-subtle max-w-xs leading-relaxed">
                Present the pass to authorized venue staff when you arrive. Use the booking reference if QR scanning is unavailable.
              </p>
            </div>
          ) : (
            <div className="p-6 rounded-2xl bg-surface-subtle border border-border/60 text-center space-y-2">
              <AlertCircle className="w-8 h-8 text-status-warning mx-auto" />
              <div className="text-sm font-semibold text-foreground">
                Digital Ticket Unavailable
              </div>
              <p className="text-xs text-foreground-subtle">
                {booking.status === 'pending' || booking.status === 'payment_pending'
                  ? 'Digital passes are generated automatically once payment has been confirmed by the server.'
                  : `This reservation is in state: ${booking.status}. No active ticket available.`}
              </p>
            </div>
          )}

          {/* Session Details */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-surface-subtle/60 border border-border/40">
              <div className="flex items-center gap-1.5 text-foreground-subtle mb-1">
                <Calendar className="w-3.5 h-3.5 text-brand-cyan" />
                <span>Date</span>
              </div>
              <div className="font-semibold text-white font-mono">
                {formatDateDisplay(booking.startTime)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-subtle/60 border border-border/40">
              <div className="flex items-center gap-1.5 text-foreground-subtle mb-1">
                <Clock className="w-3.5 h-3.5 text-brand-primary" />
                <span>Slot Window</span>
              </div>
              <div className="font-semibold text-white font-mono">
                {formatTimeDisplay(booking.startTime)} ({booking.durationMinutes}m)
              </div>
            </div>
          </div>

          {/* Station / Location Banner */}
          <div className="p-3.5 rounded-xl bg-surface-subtle/40 border border-border/40 flex items-center gap-2.5 text-xs text-foreground-subtle">
            <MapPin className="w-4 h-4 text-brand-cyan shrink-0" />
            <div>
              <span className="text-white font-medium">
                {booking.checkIn?.stationName
                  ? `Assigned: ${booking.checkIn.stationName}`
                  : 'Station will be assigned by lounge staff'}
              </span>
              <p className="text-[11px] text-foreground-subtle mt-0.5">
                {ARENAOS_BUSINESS_INFO.isAddressConfirmed ? ARENAOS_BUSINESS_INFO.fullAddress : 'Venue address not configured in this demo'}
              </p>
            </div>
          </div>

          <div className="text-center">
            <button
              onClick={onClose}
              className="text-xs font-semibold text-foreground-muted hover:text-white transition-colors"
            >
              Done / Close Pass
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
