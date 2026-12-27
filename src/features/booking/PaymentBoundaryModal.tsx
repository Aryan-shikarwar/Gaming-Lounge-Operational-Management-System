import React, { useState } from 'react';
import { CreditCard, ShieldCheck, RefreshCw, Info, AlertCircle, Loader2, CheckCircle2 } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { formatINR } from '../../lib/utils';
import { PaymentBoundaryService, type PaymentOrderResponse } from '../../services/paymentBoundaryService';
import { bypassPaymentAndConfirmBooking, type BookingDetails } from '../../services/bookingDomainService';
import { useToast } from '../../components/ui/useToast';
import { isSupabaseConfigured } from '../../lib/supabase/client';

export interface PaymentBoundaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  booking: BookingDetails;
  paymentOrder: PaymentOrderResponse | null;
  onStatusUpdated?: (booking: BookingDetails) => void;
}

export const PaymentBoundaryModal: React.FC<PaymentBoundaryModalProps> = ({
  isOpen,
  onClose,
  booking,
  paymentOrder,
  onStatusUpdated
}) => {
  const { showToast } = useToast();
  const [isChecking, setIsChecking] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleCheckStatus = async () => {
    setIsChecking(true);
    setErrorMessage(null);
    const result = await PaymentBoundaryService.checkPaymentStatus(
      booking.bookingCode,
      booking.guestPhone
    );
    setIsChecking(false);

    if (result.booking) {
      onStatusUpdated?.(result.booking);
      if (result.isPaid) {
        showToast({
          type: 'success',
          title: 'Payment Confirmed',
          message: 'Authoritative server reports payment complete. Your digital ticket is issued.'
        });
        onClose();
        return;
      }
    }

    showToast({
      type: 'info',
      title: 'Payment Status Verified',
      message: 'Authoritative server status: Booking hold is active, payment is currently pending.'
    });
  };

  const handleLaunchPayment = async () => {
    if (isProcessing || isVerifying) return;
    setErrorMessage(null);

    // If live Razorpay key is present and SDK is available on window
    const razorpayKey = paymentOrder?.keyId;
    const RazorpayConstructor = typeof window !== 'undefined' ? (window as unknown as { Razorpay: new (options: Record<string, unknown>) => { open: () => void; on: (event: string, callback: (response: unknown) => void) => void } }).Razorpay : null;

    if (razorpayKey && RazorpayConstructor) {
      try {
        setIsProcessing(true);
        const rzp = new RazorpayConstructor({
          key: razorpayKey,
          amount: Math.round(booking.totalAmount * 100),
          currency: 'INR',
          name: 'ArenaOS Gaming Lounge',
          description: `${booking.categoryName} Reservation (${booking.durationMinutes}m)`,
          order_id: paymentOrder.gatewayOrderId,
          prefill: {
            name: booking.guestName,
            contact: booking.guestPhone
          },
          theme: {
            color: '#00F0FF'
          },
          handler: async (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
            setIsProcessing(false);
            setIsVerifying(true);
            setVerificationMessage('Cryptographically verifying payment with server authority...');

            // Submit signature as input to server verification
            await PaymentBoundaryService.verifyPayment({
              bookingCode: booking.bookingCode,
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature
            });

            // Start bounded status polling to wait for authoritative backend transaction
            const pollResult = await PaymentBoundaryService.pollBookingPaymentStatus(
              booking.bookingCode,
              booking.guestPhone,
              {
                onAttempt: (attempt, max) => {
                  setVerificationMessage(`Verifying payment authority with server (${attempt}/${max})...`);
                }
              }
            );

            setIsVerifying(false);
            setVerificationMessage(null);

            if (pollResult.isConfirmed && pollResult.booking) {
              showToast({
                type: 'success',
                title: 'Payment Confirmed',
                message: 'Server verification successful! Digital ticket has been issued.'
              });
              onStatusUpdated?.(pollResult.booking);
              onClose();
            } else {
              setErrorMessage(pollResult.message);
            }
          },
          modal: {
            ondismiss: () => {
              setIsProcessing(false);
              showToast({
                type: 'info',
                title: 'Checkout Dismissed',
                message: 'Your slot reservation remains held for 10 minutes.'
              });
            }
          }
        });

        rzp.open();
      } catch (err: unknown) {
        setIsProcessing(false);
        const msg = err instanceof Error ? err.message : 'Failed to launch payment checkout.';
        setErrorMessage(msg);
      }
      return;
    }

    // Never turn a missing gateway/SDK into a successful payment. Keep the booking pending.
    setIsProcessing(false);
    setErrorMessage('Razorpay checkout is unavailable. No payment was attempted; your booking remains pending.');
  };

  const handleBypassPayment = async () => {
    setIsProcessing(true);
    setErrorMessage(null);
    const res = await bypassPaymentAndConfirmBooking(booking.bookingCode, booking.guestPhone);
    setIsProcessing(false);

    if (res.success && res.booking) {
      showToast({
        type: 'success',
        title: 'Preview Pass Activated',
        message: 'Preview payment simulated. No real payment was taken.'
      });
      onStatusUpdated?.(res.booking);
      onClose();
    } else {
      setErrorMessage(res.message || 'Failed to confirm booking.');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={isVerifying ? () => {} : onClose}
      title="Payment Gateway Boundary"
      description="Secure checkout and server-verified payment processing for lounge reservations."
      size="md"
    >
      <div className="space-y-5 p-6 text-foreground">
        {/* Order Details Header */}
        <div className="p-4 rounded-xl bg-surface-subtle border border-border/60 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-foreground-subtle uppercase tracking-wider">
              Booking Ref
            </span>
            <span className="font-mono text-xs font-bold text-brand-cyan">
              {booking.bookingCode}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-foreground-subtle">Experience:</span>
            <span className="font-semibold text-foreground">
              {booking.categoryName} ({booking.durationMinutes}m)
            </span>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-foreground-subtle">Customer:</span>
            <span className="font-semibold text-foreground">{booking.guestName}</span>
          </div>

          <div className="border-t border-border/40 pt-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">Authoritative Amount</span>
            <span className="text-lg font-bold font-mono text-brand-cyan">
              {formatINR(booking.totalAmount)}
            </span>
          </div>
        </div>

        {/* Verification In-Flight Banner */}
        {isVerifying && (
          <div className="p-4 rounded-xl bg-brand-cyan/10 border border-brand-cyan/40 text-xs space-y-2 animate-pulse">
            <div className="flex items-center gap-2 text-brand-cyan font-bold font-mono">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Verifying Payment Authenticity...</span>
            </div>
            <p className="text-foreground-subtle leading-relaxed">
              {verificationMessage || 'Server is cryptographically validating payment signature and issuing your digital pass. Please do not close this window.'}
            </p>
          </div>
        )}

        {/* Error Notice */}
        {errorMessage && (
          <div className="p-4 rounded-xl bg-status-error/10 border border-status-error/30 text-status-error text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Verification Alert</span>
            </div>
            <p className="text-[11px] leading-relaxed">{errorMessage}</p>
          </div>
        )}

        {/* Gateway State Notice */}
        {!isVerifying && (
          <div className="p-4 rounded-xl bg-brand-primary/10 border border-brand-primary/30 space-y-2">
            <div className="flex items-center gap-2 text-brand-primary text-xs font-bold font-heading">
              <CreditCard className="w-4 h-4 shrink-0" />
              <span>Razorpay Integration Boundary (Production Architecture)</span>
            </div>
            <p className="text-xs text-foreground-subtle leading-relaxed">
              {paymentOrder?.message ||
                'Payment processing boundary is connected. In accordance with strict platform security rules, client-side code never fakes payment success.'}
            </p>
            <div className="flex items-center gap-1.5 pt-1 text-[11px] font-mono text-foreground-subtle">
              <ShieldCheck className="w-3.5 h-3.5 text-status-success shrink-0" />
              <span>Server-Authoritative • Zero Client Tampering • Strict Idempotency</span>
            </div>
          </div>
        )}

        {/* Offline / On-Arrival Option */}
        <div className="p-3.5 rounded-xl bg-brand-gold/10 border border-brand-gold/30 text-brand-gold text-xs flex items-start gap-2.5">
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold">Counter Check-In & UPI Available</div>
            <p className="text-[11px] text-foreground-subtle leading-relaxed">
              You may also complete payment directly at the lounge reception via UPI QR / Cash upon arrival. Your slot reservation remains held for 10 minutes.
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="space-y-2.5 pt-2">
          {/* Local preview simulation only; never shown with a connected backend. */}
          {!isSupabaseConfigured() && (
            <Button
              variant="primary"
              className="w-full justify-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-bold py-3 shadow-lg shadow-emerald-950/30"
              disabled={isProcessing || isVerifying}
              onClick={handleBypassPayment}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isProcessing ? 'Simulating...' : 'Simulate Payment (Preview Only)'}</span>
            </Button>
          )}

          {paymentOrder?.isLiveGatewayReady ? (
            <Button
              variant="outline"
              className="w-full justify-center gap-2"
              disabled={isProcessing || isVerifying}
              onClick={handleLaunchPayment}
            >
              <CreditCard className="w-4 h-4" />
              <span>{isProcessing ? 'Opening Gateway...' : 'Pay with Razorpay'}</span>
            </Button>
          ) : null}

          <Button
            variant="outline"
            className="w-full justify-center gap-2"
            disabled={isChecking || isVerifying}
            onClick={handleCheckStatus}
          >
            <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin' : ''}`} />
            <span>{isChecking ? 'Checking Server State...' : 'Check Server Payment Status'}</span>
          </Button>

          <Button
            variant="ghost"
            className="w-full justify-center text-xs"
            disabled={isVerifying}
            onClick={onClose}
          >
            Back to Digital Pass Hold
          </Button>
        </div>
      </div>
    </Modal>
  );
};
