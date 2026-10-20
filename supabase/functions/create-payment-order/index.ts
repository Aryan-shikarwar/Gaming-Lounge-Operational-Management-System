// Supabase Edge Function: create-payment-order
// Server-side authoritative creation of Razorpay payment orders.
// 
// INVARIANTS:
// 1. Never trusts client-supplied payment amounts or currencies.
// 2. Authoritative amount is fetched directly from database booking row / initiate_payment_order contract.
// 3. Verifies that caller is authorized (authenticated owner, staff/admin, or verified guest phone).
// 4. Verifies that booking status is 'pending' and hold has not expired.
// 5. Returns public order details; secrets remain strictly in backend environment.
// 6. Safe CORS handling and sanitized error responses on all paths.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ success: false, error_code: "METHOD_NOT_ALLOWED", message: "Only POST requests are permitted." }),
      { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return new Response(
        JSON.stringify({ success: false, error_code: "INVALID_REQUEST_BODY", message: "Malformed JSON request body." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { bookingCode, guestPhone, currency } = body || {};

    if (!bookingCode || typeof bookingCode !== "string" || !bookingCode.trim()) {
      return new Response(
        JSON.stringify({ success: false, error_code: "INVALID_REQUEST", message: "bookingCode is required." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Currency Guard: Only INR transactions are accepted
    if (currency && currency !== "INR") {
      return new Response(
        JSON.stringify({ success: false, error_code: "INVALID_CURRENCY", message: "Only INR transactions are accepted." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Initialize Supabase Service Role client for authoritative server operation
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const razorpayKeyId = Deno.env.get("RAZORPAY_KEY_ID");
    const razorpayKeySecret = Deno.env.get("RAZORPAY_KEY_SECRET");

    if (!supabaseUrl || !supabaseServiceKey) {
      return new Response(
        JSON.stringify({ success: false, error_code: "DATABASE_ERROR", message: "Supabase service configuration is incomplete." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // 1. Authoritative Booking Fetch (Server-Side Price Authority)
    const { data: booking, error: bookingErr } = await supabase
      .from("bookings")
      .select("id, booking_code, total_amount, status, hold_expires_at, guest_phone, customer_id")
      .eq("booking_code", bookingCode.trim())
      .maybeSingle();

    if (bookingErr || !booking) {
      return new Response(
        JSON.stringify({ success: false, error_code: "BOOKING_NOT_FOUND", message: "Booking reference not found." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 2. Authorization Check (Matching initiate_payment_order rules)
    let isAuthorized = false;
    const authHeader = req.headers.get("Authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.replace("Bearer ", "");
      if (token && token !== Deno.env.get("SUPABASE_ANON_KEY")) {
        const { data: { user } } = await supabase.auth.getUser(token);
        if (user) {
          if (booking.customer_id && booking.customer_id === user.id) {
            isAuthorized = true;
          } else {
            const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
            if (profile && ["staff", "manager", "admin"].includes(profile.role)) {
              isAuthorized = true;
            }
          }
        }
      }
    }

    if (!isAuthorized && booking.guest_phone && guestPhone) {
      const cleanPhone = String(guestPhone).replace(/\D/g, "").slice(-10);
      const cleanBookingPhone = String(booking.guest_phone).replace(/\D/g, "").slice(-10);
      if (cleanPhone.length === 10 && cleanPhone === cleanBookingPhone) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return new Response(
        JSON.stringify({ success: false, error_code: "UNAUTHORIZED", message: "Unauthorized access to booking order. Verification required." }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 3. Status and Hold Expiration Validation
    if (booking.status !== "pending" && booking.status !== "payment_pending") {
      return new Response(
        JSON.stringify({ success: false, error_code: "INVALID_STATUS", message: `Booking in status '${booking.status}' cannot accept payments.` }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (booking.hold_expires_at && new Date(booking.hold_expires_at).getTime() < Date.now()) {
      return new Response(
        JSON.stringify({ success: false, error_code: "HOLD_EXPIRED", message: "The 10-minute hold for this booking has expired." }),
        { status: 410, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Authoritative amount in paise (1 INR = 100 paise) computed strictly from DB
    const amountInPaise = Math.round(Number(booking.total_amount) * 100);

    // 4. Safe Boundary State: If Razorpay credentials are not yet configured in production environment
    if (!razorpayKeyId || !razorpayKeySecret) {
      return new Response(
        JSON.stringify({
          success: true,
          order: {
            gatewayOrderId: `espl_boundary_${booking.booking_code.toLowerCase().replace(/[^a-z0-9]/g, "_")}`,
            amount: Number(booking.total_amount),
            currency: "INR",
            bookingCode: booking.booking_code,
            status: "gateway_pending",
            isLiveGatewayReady: false,
            message: "Razorpay credentials pending configuration in Supabase Vault."
          }
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 5. Create Razorpay Order via Gateway API
    const rzpAuthHeader = btoa(`${razorpayKeyId}:${razorpayKeySecret}`);
    const rzpResponse = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Authorization": `Basic ${rzpAuthHeader}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        amount: amountInPaise,
        currency: "INR",
        receipt: booking.booking_code,
        notes: {
          booking_code: booking.booking_code,
          platform: "espl_lounge"
        }
      })
    });

    if (!rzpResponse.ok) {
      return new Response(
        JSON.stringify({
          success: false,
          error_code: "GATEWAY_ERROR",
          message: "Failed to create payment order with payment gateway."
        }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const rzpOrder = await rzpResponse.json();

    // 6. Transition booking status to 'payment_pending' and update payment row
    await supabase
      .from("bookings")
      .update({ status: "payment_pending", updated_at: new Date().toISOString() })
      .eq("id", booking.id);

    await supabase
      .from("payments")
      .insert({
        booking_id: booking.id,
        provider: "razorpay",
        provider_order_id: rzpOrder.id,
        amount: Number(booking.total_amount),
        currency: "INR",
        status: "pending",
        metadata: { razorpay_order: rzpOrder }
      });

    return new Response(
      JSON.stringify({
        success: true,
        order: {
          gatewayOrderId: rzpOrder.id,
          amount: Number(booking.total_amount),
          currency: "INR",
          keyId: razorpayKeyId,
          bookingCode: booking.booking_code,
          status: "order_created",
          isLiveGatewayReady: true,
          message: "Razorpay order created successfully."
        }
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch {
    return new Response(
      JSON.stringify({ success: false, error_code: "SERVER_ERROR", message: "Internal server error occurred." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
