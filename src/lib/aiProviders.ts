import type { AiProviderKey, AiProviderProfile, AppSettings } from '../types';

export interface AiProviderMeta {
  key: AiProviderKey;
  label: string;
  defaultBase: string;
  defaultModel: string;
}

export const AI_PROVIDERS: readonly AiProviderMeta[] = [
  {
    key: 'deepseek',
    label: 'DeepSeek',
    defaultBase: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
  },
  {
    key: 'openai',
    label: 'OpenAI',
    defaultBase: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
  },
  {
    key: 'gemini',
    label: 'Gemini',
    defaultBase: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
  },
  {
    key: 'custom',
    label: '自定义',
    defaultBase: '',
    defaultModel: '',
  },
] as const;

export function getProviderMeta(key: AiProviderKey): AiProviderMeta {
  return AI_PROVIDERS.find((p) => p.key === key) ?? AI_PROVIDERS[0];
}

export function detectAiProvider(apiBase: string): AiProviderKey {
  const lower = (apiBase || '').toLowerCase();
  if (lower.includes('deepseek.com')) return 'deepseek';
  if (lower.includes('generativelanguage.googleapis.com')) return 'gemini';
  if (lower.includes('api.openai.com')) return 'openai';
  return 'custom';
}

export function getProviderProfile(
  settings: AppSettings,
  provider: AiProviderKey
): AiProviderProfile {
  const meta = getProviderMeta(provider);
  const stored = settings.aiProfiles?.[provider];
  if (stored) {
    return {
      apiBase: stored.apiBase || meta.defaultBase,
      apiKey: stored.apiKey ?? '',
      model: stored.model || meta.defaultModel,
    };
  }
  return {
    apiBase: meta.defaultBase,
    apiKey: '',
    model: meta.defaultModel,
  };
}

/**
 * Migrates legacy single-slot AI settings (aiApiBase/aiApiKey/aiModel) into
 * isolated per-provider profiles so unconfigured providers stay visibly blank.
 */
export function normalizeAiSettings(settings: AppSettings): AppSettings {
  const existingProfiles: Partial<Record<AiProviderKey, AiProviderProfile>> = {
    ...(settings.aiProfiles ?? {}),
  };

  let activeProvider: AiProviderKey =
    settings.aiProvider ??
    (settings.aiApiKey.trim() ? detectAiProvider(settings.aiApiBase) : 'deepseek');

  if (!existingProfiles[activeProvider] && settings.aiApiKey.trim()) {
    const meta = getProviderMeta(activeProvider);
    existingProfiles[activeProvider] = {
      apiBase: settings.aiApiBase || meta.defaultBase,
      apiKey: settings.aiApiKey,
      model: settings.aiModel || meta.defaultModel,
    };
  }

  // Only treat a custom non-OpenAI base URL as custom selection when explicitly edited without a key
  if (
    !settings.aiProvider &&
    !settings.aiApiKey.trim() &&
    settings.aiApiBase &&
    settings.aiApiBase !== 'https://api.openai.com/v1'
  ) {
    activeProvider = detectAiProvider(settings.aiApiBase);
    const meta = getProviderMeta(activeProvider);
    existingProfiles[activeProvider] = {
      apiBase: settings.aiApiBase || meta.defaultBase,
      apiKey: '',
      model: settings.aiModel || meta.defaultModel,
    };
  }

  const activeProfile = getProviderProfile(
    { ...settings, aiProfiles: existingProfiles },
    activeProvider
  );

  return {
    ...settings,
    aiProvider: activeProvider,
    aiProfiles: existingProfiles,
    aiApiBase: activeProfile.apiBase,
    aiApiKey: activeProfile.apiKey,
    aiModel: activeProfile.model,
  };
}

export function switchAiProvider(
  settings: AppSettings,
  nextProvider: AiProviderKey
): AppSettings {
  const normalized = normalizeAiSettings(settings);
  const currentProvider = normalized.aiProvider ?? 'deepseek';
  const nextProfiles: Partial<Record<AiProviderKey, AiProviderProfile>> = {
    ...(normalized.aiProfiles ?? {}),
    [currentProvider]: {
      apiBase: normalized.aiApiBase,
      apiKey: normalized.aiApiKey,
      model: normalized.aiModel,
    },
  };

  const nextProfile = getProviderProfile(
    { ...normalized, aiProfiles: nextProfiles },
    nextProvider
  );

  return {
    ...normalized,
    aiProvider: nextProvider,
    aiProfiles: nextProfiles,
    aiApiBase: nextProfile.apiBase,
    aiApiKey: nextProfile.apiKey,
    aiModel: nextProfile.model,
  };
}

export function updateActiveAiProfile(
  settings: AppSettings,
  patch: Partial<AiProviderProfile>
): AppSettings {
  const normalized = normalizeAiSettings(settings);
  const provider = normalized.aiProvider ?? 'deepseek';
  const updatedProfile: AiProviderProfile = {
    apiBase: patch.apiBase ?? normalized.aiApiBase,
    apiKey: patch.apiKey ?? normalized.aiApiKey,
    model: patch.model ?? normalized.aiModel,
  };

  return {
    ...normalized,
    aiProvider: provider,
    aiProfiles: {
      ...(normalized.aiProfiles ?? {}),
      [provider]: updatedProfile,
    },
    aiApiBase: updatedProfile.apiBase,
    aiApiKey: updatedProfile.apiKey,
    aiModel: updatedProfile.model,
  };
}
