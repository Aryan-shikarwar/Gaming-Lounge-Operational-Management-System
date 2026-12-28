/**
 * Payment Gateway Boundary Service
 * Payment order creation and verification are delegated to trusted server-side
 * Supabase Edge Functions. The browser never creates orders or marks a booking paid.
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
  keyId?: string;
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

export function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

export { sha256Hex, generateTicketCredentialToken } from '../lib/ticketSecurity';

export async function verifyRazorpaySignature(
  orderId: string,
  paymentId: string,
  signature: string,
  secret: string
): Promise<boolean> {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const payload = `${orderId}|${paymentId}`;

  if (typeof crypto === 'undefined' || !crypto.subtle) return false;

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

  return constantTimeEquals(expectedSignature, signature.toLowerCase());
}

export class PaymentBoundaryService {
  static async createPaymentOrder(
    request: PaymentOrderRequest
  ): Promise<{ success: boolean; order: PaymentOrderResponse }> {
    const supabaseUrl =
      (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) || null;
    const anonKey =
      (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY) || null;

    if (supabaseUrl && anonKey) {
      try {
        const response = await fetch(`${supabaseUrl}/functions/v1/create-payment-order`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: anonKey,
            Authorization: `Bearer ${anonKey}`
          },
          body: JSON.stringify({
            bookingCode: request.bookingCode,
            guestPhone: request.customerPhone
          })
        });

        if (response.ok) {
          const data = await response.json();
          if (data?.success && data?.order?.gatewayOrderId) return data;
        }
      } catch {
        // Keep the booking pending if trusted order creation is unavailable.
      }
    }

    return {
      success: false,
      order: {
        gatewayOrderId: '',
        amount: request.amount,
        currency: 'INR',
        bookingCode: request.bookingCode,
        status: 'gateway_pending',
        isLiveGatewayReady: false,
        message:
          'Server-side payment order creation is unavailable. No payment was attempted; your booking hold remains pending.'
      }
    };
  }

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

    return {
      isPaid: res.booking.paymentStatus === 'paid',
      status: res.booking.status,
      paymentStatus: res.booking.paymentStatus,
      booking: res.booking
    };
  }

  static async verifyPayment(
    verification: PaymentVerificationRequest
  ): Promise<PaymentVerificationResponse> {
    const supabaseUrl =
      (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) || null;
    const anonKey =
      (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY) || null;

    if (supabaseUrl && anonKey) {
      try {
        const response = await fetch(`${supabaseUrl}/functions/v1/verify-payment`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: anonKey,
            Authorization: `Bearer ${anonKey}`
          },
          body: JSON.stringify(verification)
        });

        if (response.ok) return await response.json();
      } catch {
        // The server verification boundary is unavailable; fail closed below.
      }
    }

    return {
      success: false,
      paymentStatus: 'failed',
      message:
        'Client cannot self-certify payment. Server-side payment verification is required.'
    };
  }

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
    const maxAttempts = Math.max(1, Math.min(options?.maxAttempts ?? 15, 30));
    const intervalMs = Math.max(250, Math.min(options?.intervalMs ?? 2500, 10000));

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      options?.onAttempt?.(attempt, maxAttempts);
      const statusRes = await this.checkPaymentStatus(bookingCode, guestPhone);

      if (statusRes.booking) {
        const currentStatus = statusRes.booking.status;
        if (currentStatus === 'confirmed' && statusRes.booking.paymentStatus === 'paid') {
          return {
            isConfirmed: true,
            terminalStateReached: true,
            booking: statusRes.booking,
            attemptsUsed: attempt,
            message: 'Payment verified by the server.'
          };
        }
        if (['cancelled', 'expired', 'no_show'].includes(currentStatus)) {
          return {
            isConfirmed: false,
            terminalStateReached: true,
            booking: statusRes.booking,
            attemptsUsed: attempt,
            message: `Booking reached terminal state: ${currentStatus}.`
          };
        }
      }

      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
    }

    return {
      isConfirmed: false,
      terminalStateReached: false,
      attemptsUsed: maxAttempts,
      message:
        'Payment verification timed out. Check the authoritative booking status before retrying.'
    };
  }

  static async refundPayment(
    _request: RefundRequest
  ): Promise<RefundResponse> {
    return {
      success: false,
      message: 'Refund requests must be initiated through authorized staff channels.'
    };
  }
}
