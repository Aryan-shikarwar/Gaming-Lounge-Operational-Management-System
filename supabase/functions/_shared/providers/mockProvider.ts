/**
 * Mock Notification Provider for local development and automated testing.
 * 
 * INVARIANTS:
 * 1. Explicitly flagged as mock (isMock: true).
 * 2. Never treated as proof of actual WhatsApp delivery.
 * 3. Never makes outbound network calls.
 * 4. Supports simulation of retryable and terminal failures for test verification.
 */

import type { NotificationProvider, ProviderSendResult, SendTemplateMessageParams } from './types.ts';

export interface MockProviderOptions {
  /**
   * Mode to simulate specific behaviors in tests:
   * - 'success': normal mock success
   * - 'retryable_failure': simulates transient network / rate-limit failure
   * - 'terminal_failure': simulates non-retryable recipient/template error
   */
  mode?: 'success' | 'retryable_failure' | 'terminal_failure';
  customErrorCode?: string;
  customErrorMessage?: string;
}

export class MockNotificationProvider implements NotificationProvider {
  public readonly name = 'mock' as const;
  private mode: 'success' | 'retryable_failure' | 'terminal_failure';
  private customErrorCode?: string;
  private customErrorMessage?: string;
  private sentMessages: SendTemplateMessageParams[] = [];

  constructor(options: MockProviderOptions = {}) {
    this.mode = options.mode ?? 'success';
    this.customErrorCode = options.customErrorCode;
    this.customErrorMessage = options.customErrorMessage;
  }

  /**
   * Configure simulated behavior dynamically (useful for test suites).
   */
  public setMode(
    mode: 'success' | 'retryable_failure' | 'terminal_failure',
    errorCode?: string,
    errorMessage?: string
  ): void {
    this.mode = mode;
    this.customErrorCode = errorCode;
    this.customErrorMessage = errorMessage;
  }

  public getSentMessages(): readonly SendTemplateMessageParams[] {
    return [...this.sentMessages];
  }

  public clearSentMessages(): void {
    this.sentMessages = [];
  }

  public async sendTemplateMessage(params: SendTemplateMessageParams): Promise<ProviderSendResult> {
    this.sentMessages.push(params);

    if (this.mode === 'retryable_failure') {
      return {
        success: false,
        provider: 'mock',
        isMock: true,
        status: 'failed',
        retryable: true,
        errorCode: this.customErrorCode || 'SIMULATED_RATE_LIMIT',
        errorMessage: this.customErrorMessage || 'Simulated retryable provider rate-limit (HTTP 429).'
      };
    }

    if (this.mode === 'terminal_failure') {
      return {
        success: false,
        provider: 'mock',
        isMock: true,
        status: 'failed',
        retryable: false,
        errorCode: this.customErrorCode || 'SIMULATED_INVALID_RECIPIENT',
        errorMessage: this.customErrorMessage || 'Simulated terminal recipient rejection (non-retryable).'
      };
    }

    // Default: Mock success
    const mockMessageId = `mock_wamid_${globalThis.crypto.randomUUID().replace(/-/g, '')}`;

    return {
      success: true,
      provider: 'mock',
      providerMessageId: mockMessageId,
      isMock: true,
      status: 'dispatched',
      rawResponse: {
        mock: true,
        dispatched_at: new Date().toISOString(),
        to: params.toPhone,
        template: params.metaTemplateName
      }
    };
  }
}
