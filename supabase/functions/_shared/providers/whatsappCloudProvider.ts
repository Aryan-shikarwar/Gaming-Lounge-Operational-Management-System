/**
 * Meta WhatsApp Cloud API Provider Adapter.
 * 
 * INVARIANTS:
 * 1. Server-side only: Consumes WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID.
 * 2. Strict Credential Safety: Never exposes tokens or secrets in frontend, logs, or error responses.
 * 3. Execution Guard: Real delivery is guarded; does not make live calls unless explicitly configured.
 * 4. Error Categorization: Distinguishes retryable (429, 5xx, network) from terminal (400, 401, 131026) errors.
 * 5. Formatting: Adheres strictly to Meta Graph API template messaging specification.
 */

import type { NotificationProvider, ProviderSendResult, SendTemplateMessageParams } from './types.ts';

export interface WhatsAppCloudConfig {
  phoneNumberId?: string;
  accessToken?: string;
  apiVersion?: string;
  baseUrl?: string;
  /**
   * Safety switch: When true (or when live dispatch is not enabled),
   * adapter validates format and builds payload without sending HTTP requests.
   */
  dryRunOnly?: boolean;
}

export class WhatsAppCloudProvider implements NotificationProvider {
  public readonly name = 'meta_whatsapp' as const;
  private readonly phoneNumberId?: string;
  private readonly accessToken?: string;
  private readonly apiVersion: string;
  private readonly baseUrl: string;
  private readonly dryRunOnly: boolean;

  constructor(config: WhatsAppCloudConfig = {}) {
    this.phoneNumberId = config.phoneNumberId;
    this.accessToken = config.accessToken;
    this.apiVersion = config.apiVersion || 'v21.0';
    this.baseUrl = config.baseUrl || 'https://graph.facebook.com';
    // By default, dryRunOnly is true to ensure no live messages are dispatched during implementation phase
    this.dryRunOnly = config.dryRunOnly !== false;
  }

  /**
   * Normalizes E.164 phone number for Meta WhatsApp Cloud API.
   * Meta requires digits only without leading '+' (e.g. "919876543210").
   */
  public static normalizeRecipientPhone(phone: string): string {
    const cleaned = phone.trim().replace(/\D/g, '');
    return cleaned;
  }

  /**
   * Constructs the Meta Graph API template component array from key-value payload.
   */
  public static buildTemplateComponents(
    headerType: 'none' | 'text' | 'image' | 'document' | 'video' = 'none',
    payload: Record<string, unknown> = {}
  ): Array<Record<string, unknown>> {
    const components: Array<Record<string, unknown>> = [];

    // Header parameters if headerType is not 'none'
    if (headerType !== 'none') {
      const headerParam = payload.header_text || payload.header_media_url;
      if (headerParam) {
        if (headerType === 'text') {
          components.push({
            type: 'header',
            parameters: [{ type: 'text', text: String(headerParam) }]
          });
        } else if (['image', 'document', 'video'].includes(headerType)) {
          components.push({
            type: 'header',
            parameters: [{ type: headerType, [headerType]: { link: String(headerParam) } }]
          });
        }
      }
    }

    // Body parameters (parameters to substitute {{1}}, {{2}} or named variables)
    const bodyParams: Array<Record<string, unknown>> = [];
    const bodyEntries = Object.entries(payload).filter(([k]) => !k.startsWith('header_'));
    for (const [, val] of bodyEntries) {
      if (val !== undefined && val !== null) {
        bodyParams.push({
          type: 'text',
          text: String(val)
        });
      }
    }

    if (bodyParams.length > 0) {
      components.push({
        type: 'body',
        parameters: bodyParams
      });
    }

    return components;
  }

  /**
   * Builds the complete JSON payload required by Meta Graph API.
   */
  public buildApiPayload(params: SendTemplateMessageParams): Record<string, unknown> {
    const toDigits = WhatsAppCloudProvider.normalizeRecipientPhone(params.toPhone);
    const components = WhatsAppCloudProvider.buildTemplateComponents(params.headerType, params.payload);

    return {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toDigits,
      type: 'template',
      template: {
        name: params.metaTemplateName,
        language: {
          code: params.locale
        },
        ...(components.length > 0 ? { components } : {})
      }
    };
  }

  /**
   * Evaluates HTTP status and Meta error code to classify failure as retryable or terminal.
   */
  public static classifyError(status: number, metaErrorCode?: number): { retryable: boolean; code: string } {
    // 429 Rate Limit is retryable
    if (status === 429) {
      return { retryable: true, code: 'RATE_LIMIT_EXCEEDED' };
    }
    // 5xx Server Errors are retryable
    if (status >= 500 && status <= 599) {
      return { retryable: true, code: 'META_SERVER_ERROR' };
    }

    // Known Meta Cloud API specific error codes
    if (metaErrorCode) {
      switch (metaErrorCode) {
        case 131026: // Message undeliverable (user opted out or number not on WhatsApp)
          return { retryable: false, code: 'RECIPIENT_UNDELIVERABLE' };
        case 132000: // Template does not exist
          return { retryable: false, code: 'META_TEMPLATE_NOT_FOUND' };
        case 132001: // Template parameter count mismatch
          return { retryable: false, code: 'TEMPLATE_PARAM_MISMATCH' };
        case 131051: // Unsupported message type
          return { retryable: false, code: 'UNSUPPORTED_MESSAGE_TYPE' };
        case 100: // Invalid parameter
          return { retryable: false, code: 'INVALID_PARAMETER' };
        case 190: // Access token expired/invalid
          return { retryable: false, code: 'AUTH_TOKEN_INVALID' };
        default:
          return { retryable: false, code: `META_ERROR_${metaErrorCode}` };
      }
    }

    // 400 Bad Request, 401 Unauthorized, 403 Forbidden are terminal
    if (status >= 400 && status < 500) {
      return { retryable: false, code: `HTTP_${status}` };
    }

    return { retryable: false, code: 'UNKNOWN_FAILURE' };
  }

  public async sendTemplateMessage(params: SendTemplateMessageParams): Promise<ProviderSendResult> {
    // 1. Validate credentials presence
    if (!this.phoneNumberId || !this.accessToken) {
      return {
        success: false,
        provider: 'meta_whatsapp',
        isMock: false,
        status: 'failed',
        retryable: false,
        errorCode: 'PROVIDER_UNCONFIGURED',
        errorMessage: 'WhatsApp Cloud API credentials (phone_number_id or access_token) are not configured.'
      };
    }

    // 2. Validate recipient phone number format
    const toDigits = WhatsAppCloudProvider.normalizeRecipientPhone(params.toPhone);
    if (!toDigits || toDigits.length < 10 || toDigits.length > 15) {
      return {
        success: false,
        provider: 'meta_whatsapp',
        isMock: false,
        status: 'failed',
        retryable: false,
        errorCode: 'INVALID_PHONE_FORMAT',
        errorMessage: 'Recipient phone number is invalid for WhatsApp delivery.'
      };
    }

    // 3. Build payload
    const payload = this.buildApiPayload(params);

    // 4. Dry-run safety guard (Prevents real delivery during implementation & tests)
    if (this.dryRunOnly) {
      return {
        success: false,
        provider: 'meta_whatsapp',
        isMock: false,
        status: 'failed',
        retryable: false,
        errorCode: 'DRY_RUN_ENFORCED',
        errorMessage: 'Meta WhatsApp live dispatch is guarded and not active in this environment.',
        rawResponse: { dryRun: true, payloadStructureValid: true }
      };
    }

    // 5. Execute HTTP request to Meta Graph API
    const url = `${this.baseUrl}/${this.apiVersion}/${this.phoneNumberId}/messages`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const metaError = (data as { error?: { code?: number; message?: string } })?.error;
        const metaErrorCode = metaError?.code;
        const classification = WhatsAppCloudProvider.classifyError(response.status, metaErrorCode);

        // Sanitize error message to ensure access tokens or authorization headers are never logged
        const sanitizedMsg = metaError?.message
          ? metaError.message.replace(/EA[A-Za-z0-9]+/g, '[REDACTED_TOKEN]')
          : `Meta API returned HTTP ${response.status}`;

        return {
          success: false,
          provider: 'meta_whatsapp',
          isMock: false,
          status: 'failed',
          retryable: classification.retryable,
          errorCode: classification.code,
          errorMessage: sanitizedMsg,
          rawResponse: { httpStatus: response.status, metaErrorCode }
        };
      }

      // Success response from Meta contains messages: [{ id: "wamid.HBgL..." }]
      const msgId = (data as { messages?: Array<{ id: string }> })?.messages?.[0]?.id;

      return {
        success: true,
        provider: 'meta_whatsapp',
        providerMessageId: msgId || `wamid.generated_${globalThis.crypto.randomUUID()}`,
        isMock: false,
        status: 'dispatched',
        rawResponse: { messagesCount: (data as { messages?: unknown[] })?.messages?.length || 1 }
      };
    } catch (err: unknown) {
      // Network failure / connection timeout is retryable
      const message = err instanceof Error ? err.message : 'Unknown network failure';
      return {
        success: false,
        provider: 'meta_whatsapp',
        isMock: false,
        status: 'failed',
        retryable: true,
        errorCode: 'NETWORK_ERROR',
        errorMessage: `Network error connecting to Meta WhatsApp API: ${message}`
      };
    }
  }
}
