import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { 
  Calendar, 
  Clock, 
  MapPin, 
  ShieldCheck, 
  XCircle, 
  AlertCircle,
  CreditCard,
  ChevronRight,
  ArrowLeft,
  RotateCcw,
  Sparkles,
  Navigation,
  HelpCircle,
  CheckCircle2
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { BookingHoldTimer } from './BookingHoldTimer';
import { XpPreviewBadge } from './XpPreviewBadge';
import { QrCodeView } from '../../components/ui/QrCodeView';
import { PaymentBoundaryModal } from './PaymentBoundaryModal';
import { cancelPendingBooking, bypassPaymentAndConfirmBooking, type BookingDetails } from '../../services/bookingDomainService';
import { PaymentBoundaryService, type PaymentOrderResponse } from '../../services/paymentBoundaryService';
import { formatINR } from '../../lib/utils';
import { useToast } from '../../components/ui/useToast';
import { ARENAOS_BUSINESS_INFO } from '../../config/arenaosData';
import { isSupabaseConfigured } from '../../lib/supabase/client';

interface BookingConfirmedPassProps {
  booking: BookingDetails;
  onRefresh?: () => void;
  onNewBooking?: () => void;
}

export const BookingConfirmedPass: React.FC<BookingConfirmedPassProps> = ({
  booking,
  onRefresh,
  onNewBooking
}) => {
  const { showToast } = useToast();
  const [updatedBooking, setUpdatedBooking] = useState<BookingDetails | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [isForceExpired, setIsForceExpired] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentOrder, setPaymentOrder] = useState<PaymentOrderResponse | null>(null);
  const [isInitializingPayment, setIsInitializingPayment] = useState(false);

  const currentBooking = updatedBooking || booking;
  const isExpiredLocal = isForceExpired || currentBooking.isHoldExpired;

  const formatDate = (isoStr: string) => {
    try {
      const d = new Date(isoStr);
      return d.toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      });
    } catch {
      return isoStr;
    }
  };

  const formatTime = (isoStr: string) => {
    try {
      const d = new Date(isoStr);
      return d.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      });
    } catch {
      return isoStr;
    }
  };

  const handleCancel = async () => {
    if (!window.confirm('Are you sure you want to cancel this reservation hold?')) return;
    setIsCancelling(true);
    const res = await cancelPendingBooking(booking.bookingCode, booking.guestPhone);
    setIsCancelling(false);

    if (res.success) {
      showToast({
        type: 'info',
        title: 'Reservation Cancelled',
        message: 'Your slot hold has been released.'
      });
      onRefresh?.();
    } else {
      showToast({
        type: 'error',
        title: 'Cancellation Failed',
        message: res.message
      });
    }
  };

  const handleOpenPaymentBoundary = async () => {
    if (isExpiredLocal || booking.status === 'expired') {
      showToast({
        type: 'error',
        title: 'Reservation Hold Expired',
        message: 'The 10-minute hold on this slot has expired. Please select a new slot.'
      });
      return;
    }

    setIsInitializingPayment(true);
    const result = await PaymentBoundaryService.createPaymentOrder({
      bookingId: booking.bookingId,
      bookingCode: booking.bookingCode,
      amount: booking.totalAmount,
      currency: 'INR',
      customerName: booking.guestName,
      customerPhone: booking.guestPhone
    });
    setIsInitializingPayment(false);

    if (result.success && result.order) {
      setPaymentOrder(result.order);
      setIsPaymentModalOpen(true);
    } else {
      showToast({
        type: 'error',
        title: 'Payment Gateway Error',
        message: 'Unable to initialize checkout handoff. Please try again.'
      });
    }
  };

  const handleBypassPaymentAndConfirm = async () => {
    setIsInitializingPayment(true);
    const res = await bypassPaymentAndConfirmBooking(currentBooking.bookingCode, currentBooking.guestPhone);
    setIsInitializingPayment(false);

    if (res.success && res.booking) {
      showToast({
        type: 'success',
        title: 'Preview Pass Activated',
        message: 'Preview payment simulated. No real payment was taken.'
      });
      setUpdatedBooking(res.booking);
      onRefresh?.();
    } else {
      showToast({
        type: 'error',
        title: 'Confirmation Failed',
        message: res.message || 'Could not confirm booking.'
      });
    }
  };

  const isPending = (currentBooking.status === 'pending' || currentBooking.status === 'payment_pending') && !isExpiredLocal;
  const isCancelled = currentBooking.status === 'cancelled';
  const isExpired = currentBooking.status === 'expired' || isExpiredLocal;
  const isConfirmed = currentBooking.status === 'confirmed';
  const isCheckedIn = currentBooking.status === 'checked_in' || currentBooking.status === 'in_progress';
  const isCompleted = currentBooking.status === 'completed';

  return (
    <div className="max-w-xl mx-auto space-y-6">
      {/* PASS CONTAINER */}
      <Card
        variant="interactive"
        className="relative overflow-hidden border-border/80 bg-surface/95 backdrop-blur-md shadow-2xl rounded-3xl"
      >
        {/* Top Accent Strip */}
        <div
          className={`h-2.5 w-full ${
            isPending
              ? 'bg-gradient-to-r from-brand-cyan to-brand-primary'
              : isConfirmed || isCheckedIn
              ? 'bg-gradient-to-r from-status-success to-brand-cyan'
              : isCancelled || isExpired
              ? 'bg-status-error/80'
              : 'bg-border'
          }`}
        />

        <div className="p-5 sm:p-8 space-y-6">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-5">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
                LOUNGE DIGITAL PASS
              </div>
              <h2 className="text-xl sm:text-2xl font-bold font-heading text-foreground mt-0.5 tracking-wide">
                {currentBooking.categoryName}
              </h2>
            </div>
            <div className="text-right">
              {isPending && currentBooking.status === 'payment_pending' && (
                <Badge variant="blue" className="font-mono text-xs">
                  PAYMENT PENDING • VERIFYING
                </Badge>
              )}
              {isPending && currentBooking.status === 'pending' && (
                <Badge variant="warning" className="font-mono text-xs">
                  HOLD ACTIVE • UNPAID
                </Badge>
              )}
              {isConfirmed && (
                <Badge variant="success" className="font-mono text-xs">
                  CONFIRMED PASS
                </Badge>
              )}
              {isCheckedIn && (
                <Badge variant="blue" className="font-mono text-xs">
                  CHECKED IN • IN SESSION
                </Badge>
              )}
              {isCompleted && (
                <Badge variant="muted" className="font-mono text-xs">
                  COMPLETED
                </Badge>
              )}
              {isCancelled && (
                <Badge variant="warning" className="font-mono text-xs">
                  CANCELLED
                </Badge>
              )}
              {isExpired && (
                <Badge variant="muted" className="font-mono text-xs">
                  HOLD EXPIRED
                </Badge>
              )}
              <div className="font-mono text-xs text-foreground-subtle mt-1.5 font-bold tracking-wider">
                {currentBooking.bookingCode}
              </div>
            </div>
          </div>

          {/* 10-Minute Hold Timer Banner (for Pending Unpaid Bookings) */}
          {isPending && currentBooking.holdExpiresAt && (
            <BookingHoldTimer
              holdExpiresAt={currentBooking.holdExpiresAt}
              onExpired={() => {
                setIsForceExpired(true);
                onRefresh?.();
              }}
            />
          )}

          {/* Expired / Cancelled Banner */}
          {(isExpired || isCancelled) && (
            <div className="p-4 rounded-2xl bg-surface-subtle border border-border/60 text-xs text-foreground-subtle space-y-2">
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <AlertCircle className="w-4 h-4 text-status-error" />
                <span>
                  {isCancelled ? 'Booking Cancelled by Customer' : 'Reservation Hold Expired'}
                </span>
              </div>
              <p className="leading-relaxed">
                {isCancelled
                  ? 'This booking hold was cancelled and the time slot was released.'
                  : 'The 10-minute hold window for this reservation has expired. The time slot has been returned to available capacity.'}
              </p>
            </div>
          )}

          {/* DIGITAL TICKET QR CODE SECTION (CONFIRMED PASSES ONLY) */}
          {isConfirmed && (
            <div className="p-6 rounded-2xl bg-surface-subtle/70 border border-border/60 flex flex-col items-center text-center space-y-4">
              <div className="text-xs font-mono font-semibold text-brand-cyan uppercase tracking-wider">
                DIGITAL ENTRY TICKET
              </div>

              {currentBooking.verificationToken ? (
                /* High-entropy server-issued verified ticket credential */
                <QrCodeView
                  value={`arenaos:token:${currentBooking.verificationToken}`}
                  ticketReference={currentBooking.ticketReference || currentBooking.bookingCode}
                  size={180}
                />
              ) : (
                /* Payment is not yet verified or real ticket has not been issued by server */
                <div className="p-6 rounded-2xl bg-surface border border-border/60 text-center space-y-2 max-w-sm">
                  <ShieldCheck className="w-8 h-8 text-foreground-subtle mx-auto opacity-50" />
                  <div className="text-xs font-semibold text-foreground">
                    Digital Ticket Awaiting Payment Confirmation
                  </div>
                  <p className="text-[11px] text-foreground-subtle leading-relaxed">
                    Cryptographic QR pass will appear here automatically once server-side payment verification is finalized.
                  </p>
                  {currentBooking.ticketReference && (
                    <div className="text-xs font-mono text-brand-cyan font-bold pt-1">
                      Reference: {currentBooking.ticketReference}
                    </div>
                  )}
                </div>
              )}

              <div className="text-[11px] text-foreground-subtle max-w-sm leading-relaxed border-t border-border/40 pt-3">
                Scan at the lounge reception desk upon arrival. Arrive 10 minutes before your scheduled start time. Screenshot or bookmark this pass for offline presentation.
              </div>
            </div>
          )}

          {/* Core Booking Metrics Grid */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 py-1 text-xs">
            <div className="p-3.5 rounded-xl bg-surface-subtle/80 border border-border/40">
              <div className="flex items-center gap-1.5 text-foreground-subtle mb-1">
                <Calendar className="w-3.5 h-3.5 text-brand-cyan" />
                <span>Date</span>
              </div>
              <div className="font-semibold text-foreground font-mono text-xs sm:text-sm">
                {formatDate(currentBooking.startTime)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-subtle/80 border border-border/40">
              <div className="flex items-center gap-1.5 text-foreground-subtle mb-1">
                <Clock className="w-3.5 h-3.5 text-brand-primary" />
                <span>Time & Duration</span>
              </div>
              <div className="font-semibold text-foreground font-mono text-xs sm:text-sm">
                {formatTime(currentBooking.startTime)} ({currentBooking.durationMinutes}m)
              </div>
            </div>
          </div>

          {/* Player & Station Details */}
          <div className="p-4 rounded-xl bg-surface-subtle/40 border border-border/40 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-foreground-subtle">Reserved Player:</span>
              <span className="font-semibold text-foreground">{currentBooking.guestName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-foreground-subtle">Contact Phone:</span>
              <span className="font-mono text-foreground font-medium">{currentBooking.guestPhone}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-foreground-subtle">Station Bay:</span>
              <span className="font-mono text-brand-cyan">
                {currentBooking.assignedStationName || 'Allocated at Physical Check-in'}
              </span>
            </div>
          </div>

          {/* Itemized Price Summary */}
          <div className="space-y-2 border-t border-border/60 pt-4 text-xs font-mono">
            <div className="flex justify-between text-foreground-subtle">
              <span>{currentBooking.categoryName} ({currentBooking.durationMinutes}m)</span>
              <span>{formatINR(currentBooking.baseStationAmount)}</span>
            </div>
            {currentBooking.addonsAmount > 0 && (
              <div className="flex justify-between text-foreground-subtle">
                <span>Peripherals & Add-ons</span>
                <span>{formatINR(currentBooking.addonsAmount)}</span>
              </div>
            )}
            {currentBooking.foodAmount > 0 && (
              <div className="flex justify-between text-foreground-subtle">
                <span>Gamer Chow (Food & Snacks)</span>
                <span>{formatINR(currentBooking.foodAmount)}</span>
              </div>
            )}
            <div className="flex justify-between items-center border-t border-border/60 pt-3 text-sm font-bold text-foreground">
              <span>Total Payable</span>
              <span className="text-brand-cyan text-base font-mono">{formatINR(currentBooking.totalAmount)}</span>
            </div>
          </div>

          {/* Loyalty XP Preview / Earned Badge */}
          <div className="flex justify-between items-center pt-1">
            <span className="text-xs font-mono text-foreground-subtle">ArenaOS Loyalty XP:</span>
            {isConfirmed ? (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-status-success/10 border border-status-success/30 text-status-success text-xs font-mono font-semibold">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Earned upon check-in</span>
              </div>
            ) : (
              <XpPreviewBadge amount={currentBooking.totalAmount} />
            )}
          </div>

          {/* Venue & Physical Check-in Location Info */}
          <div className="p-3.5 rounded-xl bg-brand-primary/5 border border-brand-primary/20 text-xs space-y-2 text-foreground-subtle">
            <div className="flex items-center gap-1.5 text-foreground font-medium">
              <MapPin className="w-3.5 h-3.5 text-brand-primary shrink-0" />
              <span>ArenaOS Lounge Location</span>
            </div>
            {ARENAOS_BUSINESS_INFO.isAddressConfirmed ? (
              <>
                <p className="leading-relaxed text-[11px]">{ARENAOS_BUSINESS_INFO.fullAddress}</p>
                <a
                  href={ARENAOS_BUSINESS_INFO.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface border border-border/60 text-[11px] font-medium text-brand-cyan hover:bg-white/5 transition-colors"
                  aria-label="Get directions to the ArenaOS venue on Google Maps"
                >
                  <Navigation className="w-3 h-3" />
                  <span>Get Directions</span>
                </a>
              </>
            ) : (
              <p className="leading-relaxed text-[11px]">
                Venue address has not been configured for this demo. Check the venue details before travelling.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Link
                to="/contact"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface border border-border/60 text-[11px] font-medium text-foreground-subtle hover:text-foreground transition-colors"
                aria-label="Contact ArenaOS support"
              >
                <HelpCircle className="w-3 h-3" />
                <span>Help & Support</span>
              </Link>
            </div>
          </div>

          {/* Interactive CTAs */}
          <div className="pt-2 space-y-3">
            {isPending && (
              <div className="space-y-2">
                {!isSupabaseConfigured() && <Button
                  variant="primary"
                  className="w-full justify-center gap-2 py-3 font-semibold tracking-wide bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white shadow-lg shadow-emerald-950/30"
                  disabled={isInitializingPayment || isExpired}
                  onClick={handleBypassPaymentAndConfirm}
                >
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Simulate Payment (Preview Only)</span>
                  <ChevronRight className="w-4 h-4 ml-auto" />
                </Button>}

                <Button
                  variant="outline"
                  className="w-full justify-center gap-2 text-xs"
                  disabled={isInitializingPayment || isExpired}
                  onClick={handleOpenPaymentBoundary}
                >
                  <CreditCard className="w-4 h-4" />
                  <span>
                    {isInitializingPayment
                      ? 'Initializing Gateway...'
                      : 'Payment Gateway Options (Razorpay)'}
                  </span>
                </Button>

                <div className="text-[11px] text-center text-status-success font-mono font-medium">
                  {!isSupabaseConfigured() ? 'Preview simulation only • no real payment is taken' : 'Payment confirmation requires verified gateway processing'}
                </div>
              </div>
            )}

            {isConfirmed && (
              <div className="p-4 rounded-xl bg-status-success/10 border border-status-success/30 text-center space-y-1.5">
                <ShieldCheck className="w-6 h-6 text-status-success mx-auto" />
                <div className="font-semibold text-foreground text-sm">Pass Active & Confirmed</div>
                <p className="text-xs text-foreground-subtle">
                  Present your digital ticket above at the ArenaOS lounge reception desk.
                </p>
              </div>
            )}

            {/* Secondary Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              {isPending && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-status-error hover:bg-status-error/10 text-xs"
                  disabled={isCancelling}
                  onClick={handleCancel}
                >
                  <XCircle className="w-3.5 h-3.5 mr-1.5" />
                  <span>{isCancelling ? 'Cancelling...' : 'Release Slot (Cancel)'}</span>
                </Button>
              )}

              {(isExpired || isCancelled) && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={onNewBooking}
                  className="w-full justify-center"
                >
                  Book Another Slot
                </Button>
              )}

              <div className="flex items-center gap-2 ml-auto">
                <Link to="/" className="text-xs text-foreground-subtle hover:text-foreground inline-flex items-center gap-1">
                  <ArrowLeft className="w-3 h-3" />
                  <span>Home</span>
                </Link>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onRefresh}
                  className="text-xs text-foreground-subtle hover:text-foreground inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Refresh Status</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Payment Gateway Boundary Modal */}
      <PaymentBoundaryModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        booking={currentBooking}
        paymentOrder={paymentOrder}
        onStatusUpdated={(updated) => {
          setUpdatedBooking(updated);
          onRefresh?.();
          if (updated.status === 'confirmed') {
            setIsPaymentModalOpen(false);
          }
        }}
      />
    </div>
  );
};
