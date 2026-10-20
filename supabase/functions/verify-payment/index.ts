// Supabase Edge Function: verify-payment
// Server-side cryptographic verification of Razorpay signatures and atomic digital ticket issuance.
// 
// INVARIANTS:
// 1. Client callback is only an INPUT, NEVER proof of payment.
// 2. Cryptographic signature is verified using HMAC-SHA256 with constant-time equality check.
// 3. Database mutations are 100% delegated to atomic RPC 'verify_payment_and_issue_ticket' via service-role.
// 4. Zero multi-step independent REST mutations over PostgREST.
// 5. Verification is strictly idempotent; repeated calls return the existing ticket.
// 6. Verification token is a 256-bit CSPRNG token; database stores only its SHA-256 hash.
// 7. Sanitized responses and safe CORS headers on all paths.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { crypto } from "https://deno.land/std@0.168.0/crypto/mod.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

/**
 * Constant-time byte-array comparison to protect against timing attacks.
 */
function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

serve(async (req: Request) => {
  // CORS Preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  // Method Enforcement
  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ success: false, paymentStatus: "failed", error_code: "METHOD_NOT_ALLOWED", message: "Only POST requests are permitted." }),
      { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  try {
    // 1. Safe Body Parsing & Field Validation
    let body: any;
    try {
      body = await req.json();
    } catch {
      return new Response(
        JSON.stringify({ success: false, paymentStatus: "failed", error_code: "INVALID_REQUEST_BODY", message: "Malformed JSON request body." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { bookingCode, razorpayOrderId, razorpayPaymentId, razorpaySignature, currency, amount } = body || {};

    if (!bookingCode || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return new Response(
        JSON.stringify({
          success: false,
          paymentStatus: "failed",
          error_code: "MISSING_REQUIRED_FIELDS",
          message: "Missing required verification fields: bookingCode, razorpayOrderId, razorpayPaymentId, razorpaySignature."
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Currency Guard: Only INR transactions are valid
    if (currency && currency !== "INR") {
      return new Response(
        JSON.stringify({
          success: false,
          paymentStatus: "failed",
          error_code: "INVALID_CURRENCY",
          message: "Only INR currency is accepted."
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Amount Guard: If amount is supplied, must be positive number
    if (amount !== undefined && amount !== null && (typeof amount !== "number" || isNaN(amount) || amount <= 0)) {
      return new Response(
        JSON.stringify({
          success: false,
          paymentStatus: "failed",
          error_code: "INVALID_AMOUNT",
          message: "Specified amount must be a positive number."
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 2. Gateway Secret Check
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const razorpayKeySecret = Deno.env.get("RAZORPAY_KEY_SECRET");

    if (!razorpayKeySecret) {
      return new Response(
        JSON.stringify({
          success: false,
          paymentStatus: "failed",
          error_code: "GATEWAY_UNCONFIGURED",
          message: "Payment gateway credentials are not yet configured in Supabase Vault."
        }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 3. Cryptographic HMAC-SHA256 Signature Computation
    const payload = `${razorpayOrderId}|${razorpayPaymentId}`;
    const keyData = new TextEncoder().encode(razorpayKeySecret);
    const messageData = new TextEncoder().encode(payload);

    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      keyData,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const signatureBuffer = await crypto.subtle.sign("HMAC", cryptoKey, messageData);
    const expectedSignature = Array.from(new Uint8Array(signatureBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    // Constant-time comparison to prevent timing side-channel attacks
    if (!constantTimeEquals(expectedSignature, razorpaySignature)) {
      return new Response(
        JSON.stringify({
          success: false,
          paymentStatus: "signature_mismatch",
          error_code: "INVALID_SIGNATURE",
          message: "Cryptographic payment signature validation failed. Transaction rejected."
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 4. Generate High-Entropy 256-bit CSPRNG Verification Token
    const rawBytes = new Uint8Array(32);
    crypto.getRandomValues(rawBytes);
    const verificationToken = Array.from(rawBytes).map((b) => b.toString(16).padStart(2, "0")).join("");

    // Compute SHA-256 hash for database storage (NEVER store plaintext in DB)
    const hashBuffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verificationToken));
    const tokenHash = Array.from(new Uint8Array(hashBuffer)).map((b) => b.toString(16).padStart(2, "0")).join("");

    const ticketReference = `ESPL-TCK-${Math.floor(1000 + Math.random() * 9000)}-PASS`;

    // 5. ATOMIC DATABASE TRANSACTION via service_role RPC 'verify_payment_and_issue_ticket'
    // Delegates payment state, booking confirmation, ticket issuance, event logging, and XP to one ACID transaction
    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const { data: rpcResult, error: rpcError } = await supabase.rpc("verify_payment_and_issue_ticket", {
      p_booking_code: bookingCode.trim(),
      p_provider_order_id: razorpayOrderId.trim(),
      p_provider_payment_id: razorpayPaymentId.trim(),
      p_provider_signature: razorpaySignature.trim(),
      p_token_hash: tokenHash,
      p_ticket_reference: ticketReference,
      p_idempotency_key: razorpayPaymentId.trim(),
      p_amount: amount !== undefined && amount !== null ? Number(amount) : null
    });

    if (rpcError) {
      return new Response(
        JSON.stringify({
          success: false,
          paymentStatus: "failed",
          error_code: "DATABASE_ERROR",
          message: "Authoritative database payment verification failed."
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!rpcResult.success) {
      return new Response(
        JSON.stringify({
          success: false,
          paymentStatus: "failed",
          error_code: rpcResult.error_code || "VERIFICATION_REJECTED",
          message: rpcResult.message || "Payment verification rejected by business rules."
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        paymentStatus: "paid",
        isDuplicate: rpcResult.is_duplicate || false,
        ticketReference: rpcResult.ticket_reference,
        verificationToken, // Returned strictly over TLS to client for QR generation
        awardedXp: rpcResult.awarded_xp || 0,
        message: rpcResult.message || "Payment successfully verified and digital pass issued."
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch {
    return new Response(
      JSON.stringify({ success: false, paymentStatus: "failed", error_code: "SERVER_ERROR", message: "Internal server error occurred." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
