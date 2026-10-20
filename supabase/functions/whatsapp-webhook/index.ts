// Supabase Edge Function: whatsapp-webhook
// Server-side receiver for Meta WhatsApp Cloud API webhooks.
// 
// INVARIANTS:
// 1. GET Handshake: Strictly verified via hub.verify_token with constant-time equality check.
// 2. POST Callbacks: Cryptographically verified via X-Hub-Signature-256 HMAC-SHA256 over raw body.
// 3. Fails closed with 503 if WHATSAPP_APP_SECRET or WHATSAPP_WEBHOOK_VERIFY_TOKEN is missing.
// 4. Strict Deduplication via provider_event_id in notification_logs.
// 5. Inbound STOP/UNSUBSCRIBE executes authoritative service_record_guest_notification_opt_out.
// 6. Never sends outbound WhatsApp messages in response to callbacks.
// 7. Never logs authorization headers, access tokens, app secrets, or sensitive payload secrets.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  handleWebhookVerification,
  parseWebhookPayload,
  processWebhookEvents,
  verifyMetaHubSignature
} from "../_shared/webhookProcessor.ts";

serve(async (req: Request) => {
  const url = new URL(req.url);

  // 1. Meta Webhook Verification Handshake (GET)
  if (req.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const verifyToken = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");
    const serverVerifyToken = Deno.env.get("WHATSAPP_WEBHOOK_VERIFY_TOKEN");

    const result = handleWebhookVerification({
      mode,
      verifyToken,
      challenge,
      serverVerifyToken
    });

    return new Response(result.body, {
      status: result.statusCode,
      headers: { "Content-Type": "text/plain" }
    });
  }

  // 2. Reject unsupported HTTP methods
  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ error: "Method Not Allowed" }),
      { status: 405, headers: { "Content-Type": "application/json" } }
    );
  }

  // 3. Inbound POST Callbacks
  try {
    const signatureHeader = req.headers.get("x-hub-signature-256");
    const appSecret = Deno.env.get("WHATSAPP_APP_SECRET");

    if (!appSecret) {
      return new Response(
        JSON.stringify({ error: "WhatsApp app secret is not configured on the server." }),
        { status: 503, headers: { "Content-Type": "application/json" } }
      );
    }

    if (!signatureHeader) {
      return new Response(
        JSON.stringify({ error: "Missing X-Hub-Signature-256 header." }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      );
    }

    const rawBody = await req.text();

    // Cryptographic HMAC-SHA256 Signature Verification over Raw Payload
    const sigCheck = await verifyMetaHubSignature(rawBody, signatureHeader, appSecret);
    if (!sigCheck.valid) {
      return new Response(
        JSON.stringify({ error: `Invalid webhook signature: ${sigCheck.reason}` }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      );
    }

    // Parse and validate payload
    const parsed = parseWebhookPayload(rawBody);
    if (!parsed.valid || !parsed.values) {
      return new Response(
        JSON.stringify({ error: parsed.error || "Malformed webhook payload." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!supabaseUrl || !supabaseServiceKey) {
      return new Response(
        JSON.stringify({ error: "Database service credentials unconfigured." }),
        { status: 503, headers: { "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Process status updates and inbound messages safely
    const processResult = await processWebhookEvents(supabase, parsed.values);

    // Always acknowledge Meta with HTTP 200 to prevent webhook retries
    return new Response(
      JSON.stringify({
        success: true,
        summary: {
          statusesProcessed: processResult.statusesProcessed,
          messagesProcessed: processResult.messagesProcessed,
          optOutsTriggered: processResult.optOutsTriggered,
          duplicatesIgnored: processResult.duplicateCount
        }
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : "Internal webhook processing error";
    return new Response(
      JSON.stringify({ error: errorMsg }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
});
