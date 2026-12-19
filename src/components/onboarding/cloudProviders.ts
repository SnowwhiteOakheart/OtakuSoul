import type { TranslationKey } from '../../i18n';
import type { LlmProviderType } from '../../types';

/** Cloud providers with a short note and where to get a key (`keyUrl`). */
export const CLOUD_PROVIDERS: { id: LlmProviderType; labelKey: TranslationKey; keyUrl?: string }[] = [
  { id: 'open_router', labelKey: 'settings.providerOpenRouter', keyUrl: 'https://openrouter.ai/keys' },
  { id: 'anthropic', labelKey: 'settings.providerAnthropic', keyUrl: 'https://console.anthropic.com/settings/keys' },
  { id: 'open_ai', labelKey: 'settings.providerOpenAi', keyUrl: 'https://platform.openai.com/api-keys' },
  { id: 'deep_seek', labelKey: 'settings.providerDeepSeek', keyUrl: 'https://platform.deepseek.com/api_keys' },
  { id: 'gemini', labelKey: 'settings.providerGemini', keyUrl: 'https://aistudio.google.com/apikey' },
  { id: 'mistral', labelKey: 'settings.providerMistral', keyUrl: 'https://console.mistral.ai/api-keys' },
  { id: 'custom', labelKey: 'settings.providerCustom' },
];
