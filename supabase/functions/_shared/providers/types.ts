/**
 * Notification Provider Interface & Parameter Contracts
 */

export interface SendTemplateMessageParams {
  toPhone: string;
  templateCode: string;
  metaTemplateName: string;
  locale: string;
  category: 'utility' | 'marketing' | 'authentication';
  headerType?: 'none' | 'text' | 'image' | 'document' | 'video';
  payload: Record<string, unknown>;
  idempotencyKey: string;
}

export interface ProviderSendResult {
  success: boolean;
  provider: 'mock' | 'meta_whatsapp';
  providerMessageId?: string; // e.g. wamid.HBgL...
  isMock: boolean;
  status: 'dispatched' | 'failed';
  errorCode?: string;
  errorMessage?: string;
  retryable?: boolean;
  rawResponse?: Record<string, unknown>;
}

export interface NotificationProvider {
  readonly name: 'mock' | 'meta_whatsapp';
  sendTemplateMessage(params: SendTemplateMessageParams): Promise<ProviderSendResult>;
}
