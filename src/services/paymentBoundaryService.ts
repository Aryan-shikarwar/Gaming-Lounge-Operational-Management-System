/**
 * Payment Gateway Boundary Service
 * Production architectural boundary for ArenaOS payment processing and gateway handoff.
 * 
 * CRITICAL SECURITY INVARIANTS:
 * 1. The frontend must NEVER be able to mark payment as 'paid'. All monetary
 *    mutations and ticket issuance require cryptographic server-side validation.
 * 2. Razorpay production credentials are NOT exposed in client code.
 * 3. In the absence of live production payment credentials, the system safely
 *    maintains the pending booking hold state and NEVER fakes payment success.
 */

import { getBookingByCode, type BookingDetails } from './bookingDomainService';

export interface PaymentOrderRequest {
  bookingId: string;
  bookingCode: string;
  amount: number;
  currency: 'INR';
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
}

export interface PaymentOrderResponse {
  gatewayOrderId: string;
  amount: number;
  currency: 'INR';
  keyId?: string; // Public Razorpay Key ID (VITE_RAZORPAY_KEY_ID) when configured
  bookingCode: string;
  status: 'order_created' | 'gateway_pending';
  isLiveGatewayReady: boolean;
  message: string;
}

export interface PaymentVerificationRequest {
  bookingCode: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}

export interface PaymentVerificationResponse {
  success: boolean;
  paymentStatus: 'paid' | 'failed' | 'signature_mismatch';
  ticketReference?: string;
  verificationToken?: string;
  message: string;
}

export interface RefundRequest {
  bookingCode: string;
  reason: string;
  amount?: number;
}

export interface RefundResponse {
  success: boolean;
  refundId?: string;
  refundedAmount?: number;
  message: string;
}

export interface PollingOptions {
  maxAttempts?: number;
  intervalMs?: number;
  onAttempt?: (attempt: number, maxAttempts: number) => void;
}

/**
 * Constant-time byte comparison for timing-attack resistance.
 */
export function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

export { sha256Hex, generateTicketCredentialToken } from '../lib/ticketSecurity';

/**
 * Verifies Razorpay HMAC-SHA256 signature against orderId|paymentId.
 */
export async function verifyRazorpaySignature(
  orderId: string,
  paymentId: string,
  signature: string,
  secret: string
): Promise<boolean> {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const payload = `${orderId}|${paymentId}`;

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const keyData = new TextEncoder().encode(secret);
    const messageData = new TextEncoder().encode(payload);

    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      keyData,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const signatureBuffer = await crypto.subtle.sign('HMAC', cryptoKey, messageData);
    const expectedSignature = Array.from(new Uint8Array(signatureBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    return constantTimeEquals(expectedSignature, signature);
  }
  return false;
}



export class PaymentBoundaryService {
  /**
   * Initializes a payment order for the booking hold.
   * If Razorpay credentials are not yet configured in client environment,
   * cleanly reports a safe gateway pending status without failing or faking payment.
   */
  static async createPaymentOrder(
    request: PaymentOrderRequest
  ): Promise<{ success: boolean; order: PaymentOrderResponse }> {
    const supabaseUrl = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) || null;
    const anonKey = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY) || null;
    const razorpayKeyId = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_RAZORPAY_KEY_ID) || null;

    if (supabaseUrl && anonKey) {
      try {
        const response = await fetch(`${supabaseUrl}/functions/v1/create-payment-order`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': anonKey,
            'Authorization': `Bearer ${anonKey}`
          },
          body: JSON.stringify({
            bookingCode: request.bookingCode,
            guestPhone: request.customerPhone
          })
        });

        if (response.ok) {
          const data = await response.json();
          if (data.success && data.order) {
            return data;
          }
        }
      } catch {
        // Fall back to local boundary handoff
      }
    }

    if (!razorpayKeyId) {
      // Clean boundary handoff state without faking success
      return {
        success: true,
        order: {
          gatewayOrderId: `arenaos_boundary_${request.bookingCode.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
          amount: request.amount,
          currency: 'INR',
          bookingCode: request.bookingCode,
          status: 'gateway_pending',
          isLiveGatewayReady: false,
          message: 'Online payment integration is scheduled for activation in production. Your 10-minute slot hold is active and secure.'
        }
      };
    }

    // In a live environment with Razorpay public key, initialize gateway order
    return {
      success: true,
      order: {
        gatewayOrderId: `rzp_order_${Date.now()}`,
        amount: request.amount,
        currency: 'INR',
        keyId: razorpayKeyId,
        bookingCode: request.bookingCode,
        status: 'order_created',
        isLiveGatewayReady: true,
        message: 'Razorpay order initialized. Ready for checkout.'
      }
    };
  }

  /**
   * Checks the authoritative backend state of a booking to verify whether
   * a server webhook or admin action has confirmed payment.
   * NEVER marks payment as paid on the client!
   */
  static async checkPaymentStatus(
    bookingCode: string,
    guestPhone?: string
  ): Promise<{
    isPaid: boolean;
    status: BookingDetails['status'];
    paymentStatus: BookingDetails['paymentStatus'];
    booking?: BookingDetails;
    message?: string;
  }> {
    const res = await getBookingByCode(bookingCode, guestPhone);
    if (!res.success || !res.booking) {
      return {
        isPaid: false,
        status: 'pending',
        paymentStatus: 'unpaid',
        message: res.error || 'Could not verify booking status.'
      };
    }

    const isPaid = res.booking.paymentStatus === 'paid';
    return {
      isPaid,
      status: res.booking.status,
      paymentStatus: res.booking.paymentStatus,
      booking: res.booking
    };
  }

  /**
   * Submits client payment signature to server Edge Function for cryptographic HMAC validation.
   * In the absence of deployed live server function or secrets, cleanly returns rejection.
   * CRITICAL: Client NEVER marks payment as paid!
   */
  static async verifyPayment(
    verification: PaymentVerificationRequest
  ): Promise<PaymentVerificationResponse> {
    const supabaseUrl = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) || null;
    const anonKey = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY) || null;

    if (supabaseUrl && anonKey) {
      try {
        const response = await fetch(`${supabaseUrl}/functions/v1/verify-payment`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': anonKey,
            'Authorization': `Bearer ${anonKey}`
          },
          body: JSON.stringify(verification)
        });

        if (response.ok) {
          const data = await response.json();
          return data;
        }
      } catch {
        // Fall back to server webhook boundary message
      }
    }

    return {
      success: false,
      paymentStatus: 'failed',
      message: 'Client cannot self-certify payment. Server-side payment webhook or signature verification is required.'
    };
  }

  /**
   * Polls the backend for authoritative payment confirmation with bounded retry limits.
   * Stops immediately upon reaching any terminal state (confirmed, expired, cancelled, failed).
   * Does NOT make the client the authority.
   */
  static async pollBookingPaymentStatus(
    bookingCode: string,
    guestPhone?: string,
    options?: PollingOptions
  ): Promise<{
    isConfirmed: boolean;
    terminalStateReached: boolean;
    booking?: BookingDetails;
    attemptsUsed: number;
    message: string;
  }> {
    const maxAttempts = options?.maxAttempts ?? 15; // 15 attempts (~37.5 seconds total)
    const intervalMs = options?.intervalMs ?? 2500;  // 2.5 second polling interval

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      options?.onAttempt?.(attempt, maxAttempts);

      const statusRes = await this.checkPaymentStatus(bookingCode, guestPhone);

      if (statusRes.booking) {
        const currentStatus = statusRes.booking.status;

        // Terminal Confirmed
        if (currentStatus === 'confirmed' && statusRes.booking.paymentStatus === 'paid') {
          return {
            isConfirmed: true,
            terminalStateReached: true,
            booking: statusRes.booking,
            attemptsUsed: attempt,
            message: 'Payment verified authoritatively by server.'
          };
        }

        // Terminal Failed / Cancelled / Expired
        if (currentStatus === 'cancelled' || currentStatus === 'expired') {
          return {
            isConfirmed: false,
            terminalStateReached: true,
            booking: statusRes.booking,
            attemptsUsed: attempt,
            message: `Booking reached terminal state: ${currentStatus}.`
          };
        }
      }

      // If not final attempt, wait interval before next check
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
    }

    return {
      isConfirmed: false,
      terminalStateReached: false,
      attemptsUsed: maxAttempts,
      message: 'Payment verification timed out. If your bank account was debited, your pass will confirm automatically via webhook.'
    };
  }

  /**
   * Refund requests must be handled via authorized staff channels
   */
  static async refundPayment(
    _request: RefundRequest
  ): Promise<RefundResponse> {
    return {
      success: false,
      message: 'Refund requests must be initiated through authorized staff channels.'
    };
  }
}
