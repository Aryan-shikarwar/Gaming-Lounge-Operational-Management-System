/**
 * Provider Factory for Notification Delivery System.
 */

import type { NotificationProvider } from './types.ts';
import { MockNotificationProvider, type MockProviderOptions } from './mockProvider.ts';
import { WhatsAppCloudProvider, type WhatsAppCloudConfig } from './whatsappCloudProvider.ts';

export * from './types.ts';
export * from './mockProvider.ts';
export * from './whatsappCloudProvider.ts';

export interface ProviderFactoryConfig {
  providerName?: string;
  mockOptions?: MockProviderOptions;
  whatsappConfig?: WhatsAppCloudConfig;
  envGetter?: (key: string) => string | undefined;
}

/**
 * Returns the appropriate NotificationProvider implementation.
 * Defaults strictly to MockNotificationProvider unless explicitly configured.
 */
export function getNotificationProvider(config: ProviderFactoryConfig = {}): NotificationProvider {
  const getEnv = config.envGetter || ((k: string) => {
    if (typeof Deno !== 'undefined' && Deno?.env?.get) {
      return Deno.env.get(k);
    }
    if (typeof process !== 'undefined' && process?.env) {
      return process.env[k];
    }
    return undefined;
  });

  const providerName = config.providerName || getEnv('NOTIFICATION_PROVIDER') || 'mock';

  if (providerName === 'meta_whatsapp') {
    const waConfig: WhatsAppCloudConfig = config.whatsappConfig || {
      phoneNumberId: getEnv('WHATSAPP_PHONE_NUMBER_ID'),
      accessToken: getEnv('WHATSAPP_ACCESS_TOKEN'),
      apiVersion: getEnv('WHATSAPP_API_VERSION') || 'v21.0',
      baseUrl: getEnv('WHATSAPP_API_BASE_URL') || 'https://graph.facebook.com',
      dryRunOnly: getEnv('ALLOW_LIVE_WHATSAPP_DISPATCH') !== 'true'
    };
    return new WhatsAppCloudProvider(waConfig);
  }

  // Default: Mock Provider
  return new MockNotificationProvider(config.mockOptions);
}
