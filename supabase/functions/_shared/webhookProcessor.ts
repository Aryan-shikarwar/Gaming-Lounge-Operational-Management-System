/**
 * WhatsApp Webhook Processor Core Logic.
 * 
 * INVARIANTS:
 * 1. Webhook GET handshake verified strictly with constant-time equality check.
 * 2. POST requests cryptographically verified with X-Hub-Signature-256 HMAC-SHA256.
 * 3. Malformed payloads safely rejected with HTTP 400.
 * 4. Deduplication via provider_event_id prevents duplicate status transitions.
 * 5. Inbound STOP/UNSUBSCRIBE calls verified server-only procedure service_record_guest_notification_opt_out.
 * 6. Never sends outbound messages from webhook callbacks.
 * 7. Zero logging of secrets, verification tokens, or app secrets.
 */

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { constantTimeEquals, verifyMetaHubSignature } from './crypto.ts';

export const OPT_OUT_KEYWORDS = new Set([
  'STOP',
  'UNSUBSCRIBE',
  'CANCEL',
  'QUIT',
  'END',
  'HALT',
  'OPTOUT',
  'OPT-OUT'
]);

/**
 * Strict monotonic status ranking to prevent out-of-order webhook delivery from downgrading message state.
 * dispatched (1) < sent (2) < delivered (3) < read (4) < terminal (5)
 */
export const DELIVERY_STATUS_RANK: Record<string, number> = {
  dispatched: 1,
  sent: 2,
  delivered: 3,
  read: 4,
  failed: 5,
  undeliverable: 5
};

export function resolveDeliveryStatusProgression(
  currentStatus: string,
  incomingStatus: string
): string {
  const currentRank = DELIVERY_STATUS_RANK[currentStatus] || 0;
  const newRank = DELIVERY_STATUS_RANK[incomingStatus] || 0;

  // Once a message enters terminal failed/undeliverable, do not overwrite with lower progression
  if (['failed', 'undeliverable'].includes(currentStatus)) {
    return currentStatus;
  }

  // Only advance status if incoming status has greater or equal rank
  if (newRank >= currentRank) {
    return incomingStatus;
  }

  // Retain existing higher-ranked status (e.g. keep 'delivered' if late 'sent' arrives)
  return currentStatus;
}

export interface WebhookHandshakeParams {
  mode: string | null;
  verifyToken: string | null;
  challenge: string | null;
  serverVerifyToken: string | null | undefined;
}

export interface WebhookStatusPayload {
  id: string; // provider message ID (wamid)
  status: 'sent' | 'delivered' | 'read' | 'failed';
  timestamp: string;
  recipient_id: string;
  errors?: Array<{ code: number; title: string; message?: string }>;
}

export interface WebhookMessagePayload {
  from: string; // phone number
  id: string; // wamid
  timestamp: string;
  type: string;
  text?: { body: string };
}

export interface WebhookChangeValue {
  messaging_product?: string;
  metadata?: {
    display_phone_number?: string;
    phone_number_id?: string;
  };
  statuses?: WebhookStatusPayload[];
  messages?: WebhookMessagePayload[];
}

export interface ProcessWebhookResult {
  success: boolean;
  duplicateCount: number;
  statusesProcessed: number;
  messagesProcessed: number;
  optOutsTriggered: number;
  errors: string[];
}

/**
 * Handles the Meta Webhook verification handshake (GET).
 */
export function handleWebhookVerification(params: WebhookHandshakeParams): {
  success: boolean;
  statusCode: number;
  body: string;
} {
  const { mode, verifyToken, challenge, serverVerifyToken } = params;

  if (!serverVerifyToken || !serverVerifyToken.trim()) {
    return {
      success: false,
      statusCode: 503,
      body: 'Webhook verification token unconfigured.'
    };
  }

  if (mode !== 'subscribe') {
    return {
      success: false,
      statusCode: 400,
      body: 'Invalid hub.mode.'
    };
  }

  if (!verifyToken || !challenge) {
    return {
      success: false,
      statusCode: 400,
      body: 'Missing verify_token or challenge.'
    };
  }

  // Constant-time token comparison
  const isValid = constantTimeEquals(verifyToken, serverVerifyToken);

  if (!isValid) {
    return {
      success: false,
      statusCode: 403,
      body: 'Verification token mismatch.'
    };
  }

  // Handshake verified: return challenge as plain text
  return {
    success: true,
    statusCode: 200,
    body: challenge
  };
}

/**
 * Parses and validates Meta Webhook POST payload.
 */
export function parseWebhookPayload(rawBody: string): {
  valid: boolean;
  error?: string;
  values?: WebhookChangeValue[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return { valid: false, error: 'Malformed JSON payload.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, error: 'Invalid payload structure.' };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const payload = parsed as any;

  if (payload.object !== 'whatsapp_business_account' && payload.object !== 'page') {
    return { valid: false, error: 'Unrecognized webhook object type.' };
  }

  if (!Array.isArray(payload.entry)) {
    return { valid: false, error: 'Missing or invalid entry array.' };
  }

  const values: WebhookChangeValue[] = [];
  for (const entry of payload.entry) {
    if (Array.isArray(entry.changes)) {
      for (const change of entry.changes) {
        if (change.value && typeof change.value === 'object') {
          values.push(change.value as WebhookChangeValue);
        }
      }
    }
  }

  return { valid: true, values };
}

/**
 * Normalizes phone number into E.164 format (+91XXXXXXXXXX).
 */
export function normalizeE164Phone(phone: string): string {
  const digits = phone.trim().replace(/\D/g, '');
  return `+${digits}`;
}

/**
 * Processes Meta Webhook events (statuses and inbound messages).
 */
export async function processWebhookEvents(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  values: WebhookChangeValue[]
): Promise<ProcessWebhookResult> {
  const result: ProcessWebhookResult = {
    success: true,
    duplicateCount: 0,
    statusesProcessed: 0,
    messagesProcessed: 0,
    optOutsTriggered: 0,
    errors: []
  };

  for (const val of values) {
    // 1. Process Status Events (sent, delivered, read, failed)
    if (Array.isArray(val.statuses)) {
      for (const status of val.statuses) {
        const providerMessageId = status.id;
        const providerEventId = `evt_${status.id}_${status.status}`;

        // Deduplication Check via provider_event_id in notification_logs
        const { data: existingEvent } = await supabase
          .from('notification_logs')
          .select('id')
          .eq('provider_event_id', providerEventId)
          .maybeSingle();

        if (existingEvent) {
          result.duplicateCount++;
          continue;
        }

        // Find existing delivery log for this message ID
        const { data: logEntry } = await supabase
          .from('notification_logs')
          .select('id, delivery_status')
          .eq('provider_message_id', providerMessageId)
          .maybeSingle();

        const eventTime = status.timestamp
          ? new Date(Number(status.timestamp) * 1000).toISOString()
          : new Date().toISOString();

        const updateData: Record<string, unknown> = {
          provider_event_id: providerEventId,
          updated_at: new Date().toISOString()
        };

        if (status.status === 'sent') updateData.sent_at = eventTime;
        if (status.status === 'delivered') updateData.delivered_at = eventTime;
        if (status.status === 'read') updateData.read_at = eventTime;
        if (status.status === 'failed') {
          updateData.failed_at = eventTime;
          if (Array.isArray(status.errors) && status.errors[0]) {
            updateData.error_code = `META_${status.errors[0].code}`;
            updateData.error_message = status.errors[0].title || status.errors[0].message || 'Delivery failed';
          }
        }

        if (logEntry) {
          // Monotonic State Progression: never downgrade status
          updateData.delivery_status = resolveDeliveryStatusProgression(
            logEntry.delivery_status,
            status.status
          );

          await supabase
            .from('notification_logs')
            .update(updateData)
            .eq('id', logEntry.id);
        } else {
          updateData.delivery_status = status.status;
          // If no log entry existed yet (e.g. edge case), insert one with event ID
          await supabase
            .from('notification_logs')
            .insert({
              idempotency_key: `wh_${providerEventId}`,
              provider: 'meta_whatsapp',
              provider_message_id: providerMessageId,
              provider_event_id: providerEventId,
              recipient_phone: status.recipient_id ? normalizeE164Phone(status.recipient_id) : null,
              template_code: 'webhook_status_event',
              purpose: 'transactional',
              delivery_status: status.status,
              attempt_count: 1,
              ...updateData
            });
        }

        result.statusesProcessed++;
      }
    }

    // 2. Process Inbound Messages (e.g. STOP / opt-out requests)
    if (Array.isArray(val.messages)) {
      for (const msg of val.messages) {
        result.messagesProcessed++;
        const providerEventId = `inbound_${msg.id}`;

        // Deduplication Check
        const { data: existingMsg } = await supabase
          .from('notification_logs')
          .select('id')
          .eq('provider_event_id', providerEventId)
          .maybeSingle();

        if (existingMsg) {
          result.duplicateCount++;
          continue;
        }

        const senderPhone = normalizeE164Phone(msg.from);

        if (msg.type === 'text' && msg.text?.body) {
          const bodyText = msg.text.body.trim().toUpperCase();

          if (OPT_OUT_KEYWORDS.has(bodyText)) {
            // Recipient sent STOP / UNSUBSCRIBE: execute verified service RPC
            const { error: rpcErr } = await supabase.rpc(
              'service_record_guest_notification_opt_out',
              {
                p_phone: senderPhone,
                p_channel: 'whatsapp',
                p_reason: 'inbound_stop'
              }
            );

            if (rpcErr) {
              result.errors.push(`Opt-out RPC failed for ${senderPhone}: ${rpcErr.message}`);
            } else {
              result.optOutsTriggered++;
            }

            // Record audit log for opt-out event
            await supabase
              .from('notification_logs')
              .insert({
                idempotency_key: `stop_${msg.id}`,
                provider: 'meta_whatsapp',
                provider_event_id: providerEventId,
                recipient_phone: senderPhone,
                template_code: 'inbound_opt_out',
                purpose: 'operational',
                delivery_status: 'delivered',
                sanitized_payload: { inbound_keyword: bodyText },
                attempt_count: 1,
                delivered_at: new Date().toISOString()
              });
          }
        }
      }
    }
  }

  return result;
}

export { verifyMetaHubSignature };
