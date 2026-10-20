// Supabase Edge Function: process-notification-outbox
// Background worker for processing pending outbox notifications.
// 
// INVARIANTS:
// 1. Strict Caller Authentication: Requires Bearer NOTIFICATION_WORKER_SECRET or CRON_SECRET.
// 2. Bounded Batch Size: Default 20, max 50 items.
// 3. Strict Consent Enforcement: Suppresses dispatch if recipient opted out or lacks consent.
// 4. Template Approval Check: Dispatches only Meta-approved templates.
// 5. Concurrency Safe: Optimistic locking on outbox status prevents double dispatch.
// 6. Zero Secret Logging: Never logs tokens, keys, or sensitive payload elements.
// 7. Sanitized Error Responses on all paths.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { processOutboxBatch } from "../_shared/outboxProcessor.ts";
import { getNotificationProvider } from "../_shared/providers/index.ts";
import { constantTimeEquals } from "../_shared/crypto.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export type AuthCheckResult = 
  | { authorized: true }
  | { authorized: false; status: 401; code: 'UNAUTHORIZED'; message: string }
  | { authorized: false; status: 503; code: 'CONFIG_UNCONFIGURED'; message: string };

export function verifyWorkerAuthorization(req: Request): AuthCheckResult {
  const workerSecret = Deno.env.get("NOTIFICATION_WORKER_SECRET")?.trim();
  const cronSecret = Deno.env.get("CRON_SECRET")?.trim();

  // Fail closed if no worker secrets are configured on the server
  if (!workerSecret && !cronSecret) {
    return {
      authorized: false,
      status: 503,
      code: "CONFIG_UNCONFIGURED",
      message: "Worker authentication secrets (NOTIFICATION_WORKER_SECRET or CRON_SECRET) are unconfigured. Worker fails closed."
    };
  }

  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return {
      authorized: false,
      status: 401,
      code: "UNAUTHORIZED",
      message: "Worker invocation rejected: Missing or malformed Bearer authorization header."
    };
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    return {
      authorized: false,
      status: 401,
      code: "UNAUTHORIZED",
      message: "Worker invocation rejected: Empty bearer token."
    };
  }

  // Validate strictly against dedicated worker secrets using constant-time comparison
  // Invariant SEC-17B-01: SUPABASE_SERVICE_ROLE_KEY must NEVER be accepted as worker bearer token
  if (workerSecret && constantTimeEquals(token, workerSecret)) {
    return { authorized: true };
  }
  if (cronSecret && constantTimeEquals(token, cronSecret)) {
    return { authorized: true };
  }

  return {
    authorized: false,
    status: 401,
    code: "UNAUTHORIZED",
    message: "Worker invocation rejected: Invalid authorization token."
  };
}

serve(async (req: Request) => {
  // CORS Preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  // Method Guard: Worker must strictly be POST
  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({
        success: false,
        error_code: "METHOD_NOT_ALLOWED",
        message: "Only POST requests are permitted."
      }),
      { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Caller Authorization Guard
  const authCheck = verifyWorkerAuthorization(req);
  if (!authCheck.authorized) {
    return new Response(
      JSON.stringify({
        success: false,
        error_code: authCheck.code,
        message: authCheck.message
      }),
      { status: authCheck.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  try {
    let body: any = {};
    if (req.headers.get("content-type")?.includes("application/json")) {
      try {
        body = await req.json();
      } catch {
        return new Response(
          JSON.stringify({
            success: false,
            error_code: "INVALID_REQUEST_BODY",
            message: "Malformed JSON request body."
          }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    const { batch_size, channel } = body || {};

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!supabaseUrl || !supabaseServiceKey) {
      return new Response(
        JSON.stringify({
          success: false,
          error_code: "SERVER_CONFIGURATION_ERROR",
          message: "Database service credentials are not configured."
        }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const provider = getNotificationProvider();

    const result = await processOutboxBatch(supabase, provider, {
      batchSize: typeof batch_size === "number" ? batch_size : undefined,
      channel: typeof channel === "string" ? channel : undefined
    });

    return new Response(
      JSON.stringify({
        success: true,
        summary: result
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : "Internal worker error";
    return new Response(
      JSON.stringify({
        success: false,
        error_code: "WORKER_EXECUTION_ERROR",
        message: errorMsg
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
