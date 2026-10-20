/**
 * ESPL Platform Notification Delivery System — Shared Types
 * 
 * Defines data structures and contracts for:
 * - Outbox queue items
 * - Notification preferences & consent states
 * - Notification templates & approval states
 * - Notification delivery logs
 * - Provider interfaces & send results
 * - Webhook payloads & status events
 */

export type NotificationChannel = 'whatsapp' | 'in_app' | 'sms' | 'email';

export type NotificationPurpose = 'transactional' | 'marketing' | 'operational' | 'security';

export type NotificationCategory = 'utility' | 'marketing' | 'authentication';

export type TemplateApprovalStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'paused'
  | 'disabled';

export type OutboxStatus =
  | 'pending'
  | 'processing'
  | 'dispatched'
  | 'failed'
  | 'suppressed'
  | 'dead_letter';

export type DeliveryStatus =
  | 'dispatched'
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed'
  | 'undeliverable'
  | 'suppressed';

export type ConsentSource =
  | 'booking_checkout'
  | 'account_portal'
  | 'tournament_registration'
  | 'kds_order'
  | 'admin_recorded'
  | 'inbound_message';

export interface NotificationPreferenceRecord {
  id: string;
  user_id: string | null;
  recipient_phone: string | null;
  whatsapp_transactional_opt_in: boolean;
  whatsapp_marketing_opt_in: boolean;
  in_app_opt_in: boolean;
  sms_opt_in: boolean;
  email_opt_in: boolean;
  consent_source: ConsentSource;
  consent_timestamp: string;
  opt_out_timestamp: string | null;
  opt_out_channel: string | null;
  opt_out_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationTemplateRecord {
  id: string;
  template_code: string;
  provider: 'meta_whatsapp' | 'in_app' | 'mock' | 'twilio_sms' | 'email';
  channel: NotificationChannel;
  purpose: NotificationPurpose;
  category: NotificationCategory;
  meta_template_name: string;
  locale: string;
  approval_status: TemplateApprovalStatus;
  header_type: 'none' | 'text' | 'image' | 'document' | 'video';
  body_template: string;
  permitted_variables: string[];
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface NotificationOutboxRecord {
  id: string;
  idempotency_key: string;
  event_type: string;
  recipient_phone: string | null;
  user_id: string | null;
  channel: NotificationChannel;
  template_id: string;
  payload: Record<string, unknown>;
  status: OutboxStatus;
  retry_count: number;
  max_retries: number;
  next_retry_at: string;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  processed_at: string | null;
}

export interface NotificationLogRecord {
  id: string;
  outbox_id: string | null;
  idempotency_key: string;
  provider: string;
  provider_message_id: string | null;
  provider_event_id: string | null;
  recipient_phone: string | null;
  user_id: string | null;
  template_code: string;
  purpose: NotificationPurpose;
  delivery_status: DeliveryStatus;
  sanitized_payload: Record<string, unknown>;
  attempt_count: number;
  dispatched_at: string;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
  failed_at: string | null;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}
