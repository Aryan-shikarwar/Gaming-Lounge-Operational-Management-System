/**
 * Outbox Processor Core Logic.
 * 
 * INVARIANTS:
 * 1. Bounded batch execution (default 20, max 50).
 * 2. Strict consent enforcement: missing preference record blocks external dispatch.
 * 3. Opted-out recipients are immediately suppressed.
 * 4. Templates must be active and approved (Meta WhatsApp rejects draft/unapproved templates).
 * 5. Retry backoff with exponential delay; transitions to dead_letter on terminal failure or max retries.
 * 6. Zero secret or PII exposure in logs; sanitizes all stored payloads.
 */

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import type {
  NotificationOutboxRecord,
  NotificationPreferenceRecord,
  NotificationTemplateRecord,
  NotificationPurpose
} from './types.ts';
import type { NotificationProvider } from './providers/types.ts';

export interface ProcessBatchOptions {
  batchSize?: number;
  channel?: string;
  provider?: NotificationProvider;
  baseBackoffSeconds?: number;
}

export interface BatchProcessingResult {
  success: boolean;
  batchSize: number;
  processed: number;
  dispatched: number;
  suppressed: number;
  failed: number;
  deadLettered: number;
  items: Array<{
    id: string;
    idempotencyKey: string;
    status: string;
    reason?: string;
  }>;
}

/**
 * Strips sensitive keys and authorization tokens from payload before persisting to audit logs.
 */
export function sanitizePayload(payload: Record<string, unknown> = {}): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  const sensitiveKeys = new Set([
    'password',
    'secret',
    'token',
    'access_token',
    'service_role_key',
    'raw_token',
    'raw_qr_token',
    'card_number',
    'cvv'
  ]);

  for (const [key, value] of Object.entries(payload)) {
    if (sensitiveKeys.has(key.toLowerCase()) || key.toLowerCase().includes('secret') || key.toLowerCase().includes('token')) {
      sanitized[key] = '[REDACTED]';
    } else if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      sanitized[key] = sanitizePayload(value as Record<string, unknown>);
    } else {
      sanitized[key] = value;
    }
  }

  return sanitized;
}

/**
 * Evaluates whether a recipient has provided valid, non-revoked consent for this channel and purpose.
 */
export function evaluateConsent(
  preference: NotificationPreferenceRecord | null | undefined,
  purpose: NotificationPurpose,
  channel: string = 'whatsapp'
): { eligible: boolean; suppressionReason?: string } {
  // Invariant 1: Missing preference record = NO consent for external channels
  if (!preference) {
    return {
      eligible: false,
      suppressionReason: 'CONSENT_MISSING'
    };
  }

  // Invariant 2: Explicit opt-out check
  if (preference.opt_out_timestamp) {
    return {
      eligible: false,
      suppressionReason: 'RECIPIENT_OPTED_OUT'
    };
  }

  if (preference.opt_out_channel === channel || preference.opt_out_channel === 'all') {
    return {
      eligible: false,
      suppressionReason: 'CHANNEL_OPTED_OUT'
    };
  }

  // Invariant 3: Channel-specific opt-ins
  if (channel === 'whatsapp') {
    if (purpose === 'marketing') {
      if (!preference.whatsapp_marketing_opt_in) {
        return {
          eligible: false,
          suppressionReason: 'MARKETING_CONSENT_MISSING'
        };
      }
    } else {
      // Transactional or Operational
      if (!preference.whatsapp_transactional_opt_in) {
        return {
          eligible: false,
          suppressionReason: 'TRANSACTIONAL_CONSENT_MISSING'
        };
      }
    }
  }

  return { eligible: true };
}

/**
 * Validates template eligibility.
 * For Meta WhatsApp, templates in 'draft', 'pending_approval', 'rejected', or 'disabled' cannot be sent.
 */
export function evaluateTemplateEligibility(
  template: NotificationTemplateRecord | null | undefined,
  channel: string = 'whatsapp'
): { eligible: boolean; failureReason?: string; isTerminal: boolean } {
  if (!template) {
    return {
      eligible: false,
      failureReason: 'TEMPLATE_NOT_FOUND',
      isTerminal: true
    };
  }

  if (!template.is_active) {
    return {
      eligible: false,
      failureReason: 'TEMPLATE_INACTIVE',
      isTerminal: true
    };
  }

  // Invariant: For WhatsApp channel, template MUST be Meta-approved
  if (channel === 'whatsapp') {
    if (template.approval_status !== 'approved') {
      return {
        eligible: false,
        failureReason: `TEMPLATE_NOT_APPROVED_${template.approval_status.toUpperCase()}`,
        isTerminal: true
      };
    }
  }

  return { eligible: true, isTerminal: false };
}

/**
 * Calculates exponential retry backoff timestamp.
 */
export function calculateNextRetry(
  currentRetryCount: number,
  baseBackoffSeconds: number = 60
): string {
  // backoff = base * 2^retry_count (e.g. 60s, 120s, 240s, 480s...)
  const multiplier = Math.pow(2, currentRetryCount);
  const delayMs = baseBackoffSeconds * 1000 * multiplier;
  return new Date(Date.now() + delayMs).toISOString();
}

/**
 * Processes a bounded batch of outbox notifications.
 */
export async function processOutboxBatch(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  provider: NotificationProvider,
  options: ProcessBatchOptions = {}
): Promise<BatchProcessingResult> {
  const batchSize = Math.min(Math.max(options.batchSize ?? 20, 1), 50);
  const targetChannel = options.channel ?? 'whatsapp';
  const baseBackoff = options.baseBackoffSeconds ?? 60;

  const result: BatchProcessingResult = {
    success: true,
    batchSize,
    processed: 0,
    dispatched: 0,
    suppressed: 0,
    failed: 0,
    deadLettered: 0,
    items: []
  };

  // 1. Attempt atomic dequeue via RPC if available (Candidate Migration 12)
  let outboxRows: NotificationOutboxRecord[] = [];
  let alreadyLocked = false;

  const { data: rpcRows, error: rpcErr } = await supabase.rpc('dequeue_notifications_batch', {
    p_batch_size: batchSize,
    p_channel: targetChannel
  });

  if (!rpcErr && Array.isArray(rpcRows)) {
    outboxRows = rpcRows as NotificationOutboxRecord[];
    alreadyLocked = true; // RPC has already atomically claimed rows via FOR UPDATE SKIP LOCKED and marked as processing
  } else {
    // Fallback query (when Candidate Migration 12 is pending authorization)
    const nowIso = new Date().toISOString();
    const { data: fallbackRows, error: fetchErr } = await supabase
      .from('notification_outbox')
      .select('*')
      .in('status', ['pending', 'failed'])
      .eq('channel', targetChannel)
      .lte('next_retry_at', nowIso)
      .order('created_at', { ascending: true })
      .limit(batchSize);

    if (fetchErr) {
      throw new Error(`Failed to query notification_outbox: ${fetchErr.message}`);
    }
    outboxRows = (fallbackRows || []) as NotificationOutboxRecord[];
  }

  if (outboxRows.length === 0) {
    return result;
  }

  for (const item of outboxRows) {
    // 2. Concurrency Guard: If not already claimed atomically by RPC, perform atomic lock verification
    if (!alreadyLocked) {
      const { data: claimedData, error: lockErr } = await supabase
        .from('notification_outbox')
        .update({
          status: 'processing',
          processed_at: new Date().toISOString()
        })
        .eq('id', item.id)
        .in('status', ['pending', 'failed'])
        .select('id');

      // SEC-17B-02: Must verify that rows were actually updated.
      // If claimedData is empty, another worker claimed this row first; skip immediately!
      if (lockErr || !claimedData || claimedData.length === 0) {
        continue;
      }
    }

    result.processed++;

    // 3. Fetch template
    const { data: templateRow } = await supabase
      .from('notification_templates')
      .select('*')
      .eq('id', item.template_id)
      .maybeSingle();

    const template = templateRow as NotificationTemplateRecord | null;
    const templateCheck = evaluateTemplateEligibility(template, targetChannel);

    if (!templateCheck.eligible) {
      // Suppress or dead-letter due to template unapproved / inactive
      await supabase
        .from('notification_outbox')
        .update({
          status: 'suppressed',
          error_code: templateCheck.failureReason,
          error_message: `Template cannot be dispatched: ${templateCheck.failureReason}`,
          processed_at: new Date().toISOString()
        })
        .eq('id', item.id);

      await supabase
        .from('notification_logs')
        .insert({
          outbox_id: item.id,
          idempotency_key: item.idempotency_key,
          provider: provider.name,
          recipient_phone: item.recipient_phone,
          user_id: item.user_id,
          template_code: template?.template_code || 'unknown',
          purpose: template?.purpose || 'transactional',
          delivery_status: 'suppressed',
          sanitized_payload: sanitizePayload(item.payload),
          attempt_count: item.retry_count + 1,
          error_code: templateCheck.failureReason,
          error_message: `Suppressed: ${templateCheck.failureReason}`,
          dispatched_at: new Date().toISOString()
        });

      result.suppressed++;
      result.items.push({
        id: item.id,
        idempotencyKey: item.idempotency_key,
        status: 'suppressed',
        reason: templateCheck.failureReason
      });
      continue;
    }

    // 4. Check recipient consent in notification_preferences
    let prefQuery = supabase.from('notification_preferences').select('*');
    if (item.user_id) {
      prefQuery = prefQuery.eq('user_id', item.user_id);
    } else if (item.recipient_phone) {
      prefQuery = prefQuery.eq('recipient_phone', item.recipient_phone);
    }

    const { data: prefRow } = await prefQuery.maybeSingle();
    const preference = prefRow as NotificationPreferenceRecord | null;
    const consentCheck = evaluateConsent(preference, template!.purpose, targetChannel);

    if (!consentCheck.eligible) {
      // Recipient has not consented or opted out
      await supabase
        .from('notification_outbox')
        .update({
          status: 'suppressed',
          error_code: consentCheck.suppressionReason,
          error_message: `Message suppressed by consent policy: ${consentCheck.suppressionReason}`,
          processed_at: new Date().toISOString()
        })
        .eq('id', item.id);

      await supabase
        .from('notification_logs')
        .insert({
          outbox_id: item.id,
          idempotency_key: item.idempotency_key,
          provider: provider.name,
          recipient_phone: item.recipient_phone,
          user_id: item.user_id,
          template_code: template!.template_code,
          purpose: template!.purpose,
          delivery_status: 'suppressed',
          sanitized_payload: sanitizePayload(item.payload),
          attempt_count: item.retry_count + 1,
          error_code: consentCheck.suppressionReason,
          error_message: `Suppressed: ${consentCheck.suppressionReason}`,
          dispatched_at: new Date().toISOString()
        });

      result.suppressed++;
      result.items.push({
        id: item.id,
        idempotencyKey: item.idempotency_key,
        status: 'suppressed',
        reason: consentCheck.suppressionReason
      });
      continue;
    }

    // 5. Recipient phone validation
    const recipientPhone = item.recipient_phone || preference?.recipient_phone;
    if (!recipientPhone || !recipientPhone.match(/^\+?[1-9][0-9]{9,14}$/)) {
      await supabase
        .from('notification_outbox')
        .update({
          status: 'dead_letter',
          error_code: 'INVALID_PHONE_FORMAT',
          error_message: 'Recipient phone missing or does not meet E.164 format.',
          processed_at: new Date().toISOString()
        })
        .eq('id', item.id);

      result.deadLettered++;
      result.items.push({
        id: item.id,
        idempotencyKey: item.idempotency_key,
        status: 'dead_letter',
        reason: 'INVALID_PHONE_FORMAT'
      });
      continue;
    }

    // 6. Dispatch message via provider
    const sendResult = await provider.sendTemplateMessage({
      toPhone: recipientPhone,
      templateCode: template!.template_code,
      metaTemplateName: template!.meta_template_name,
      locale: template!.locale,
      category: template!.category,
      headerType: template!.header_type,
      payload: item.payload,
      idempotencyKey: item.idempotency_key
    });

    const attemptCount = item.retry_count + 1;

    if (sendResult.success) {
      // Successful dispatch
      await supabase
        .from('notification_outbox')
        .update({
          status: 'dispatched',
          error_code: null,
          error_message: null,
          processed_at: new Date().toISOString()
        })
        .eq('id', item.id);

      await supabase
        .from('notification_logs')
        .insert({
          outbox_id: item.id,
          idempotency_key: item.idempotency_key,
          provider: provider.name,
          provider_message_id: sendResult.providerMessageId || null,
          recipient_phone: recipientPhone,
          user_id: item.user_id,
          template_code: template!.template_code,
          purpose: template!.purpose,
          delivery_status: 'dispatched',
          sanitized_payload: sanitizePayload(item.payload),
          attempt_count: attemptCount,
          dispatched_at: new Date().toISOString()
        });

      result.dispatched++;
      result.items.push({
        id: item.id,
        idempotencyKey: item.idempotency_key,
        status: 'dispatched'
      });
    } else {
      // Provider failure
      const isRetryable = Boolean(sendResult.retryable) && attemptCount < item.max_retries;

      if (isRetryable) {
        const nextRetry = calculateNextRetry(attemptCount, baseBackoff);
        await supabase
          .from('notification_outbox')
          .update({
            status: 'failed',
            retry_count: attemptCount,
            next_retry_at: nextRetry,
            error_code: sendResult.errorCode || 'PROVIDER_FAILURE',
            error_message: sendResult.errorMessage || 'Provider delivery failed'
          })
          .eq('id', item.id);

        await supabase
          .from('notification_logs')
          .insert({
            outbox_id: item.id,
            idempotency_key: item.idempotency_key,
            provider: provider.name,
            recipient_phone: recipientPhone,
            user_id: item.user_id,
            template_code: template!.template_code,
            purpose: template!.purpose,
            delivery_status: 'failed',
            sanitized_payload: sanitizePayload(item.payload),
            attempt_count: attemptCount,
            error_code: sendResult.errorCode,
            error_message: sendResult.errorMessage,
            failed_at: new Date().toISOString(),
            dispatched_at: new Date().toISOString()
          });

        result.failed++;
        result.items.push({
          id: item.id,
          idempotencyKey: item.idempotency_key,
          status: 'failed',
          reason: sendResult.errorCode
        });
      } else {
        // Terminal failure or exhausted max_retries -> dead_letter
        await supabase
          .from('notification_outbox')
          .update({
            status: 'dead_letter',
            retry_count: attemptCount,
            error_code: sendResult.errorCode || 'TERMINAL_FAILURE',
            error_message: sendResult.errorMessage || 'Terminal failure or max retries exceeded',
            processed_at: new Date().toISOString()
          })
          .eq('id', item.id);

        await supabase
          .from('notification_logs')
          .insert({
            outbox_id: item.id,
            idempotency_key: item.idempotency_key,
            provider: provider.name,
            recipient_phone: recipientPhone,
            user_id: item.user_id,
            template_code: template!.template_code,
            purpose: template!.purpose,
            delivery_status: 'failed',
            sanitized_payload: sanitizePayload(item.payload),
            attempt_count: attemptCount,
            error_code: sendResult.errorCode,
            error_message: sendResult.errorMessage,
            failed_at: new Date().toISOString(),
            dispatched_at: new Date().toISOString()
          });

        result.deadLettered++;
        result.items.push({
          id: item.id,
          idempotencyKey: item.idempotency_key,
          status: 'dead_letter',
          reason: sendResult.errorCode
        });
      }
    }
  }

  return result;
}
