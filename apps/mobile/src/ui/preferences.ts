export type Preferences = { onboarded: boolean; feedbackEnabled: boolean; hapticsEnabled: boolean; weightUnit: 'kg' | 'lb'; deviceVoiceIdentifier: string | null };
export const defaultPreferences: Preferences = { onboarded: false, feedbackEnabled: true, hapticsEnabled: true, weightUnit: 'kg', deviceVoiceIdentifier: null };

export function parsePreferences(value: string | null): Preferences {
  try {
    const saved: unknown = JSON.parse(value ?? 'null');
    if (!saved || typeof saved !== 'object') return { ...defaultPreferences };
    return {
      onboarded: 'onboarded' in saved && saved.onboarded === true,
      feedbackEnabled: !('feedbackEnabled' in saved) || saved.feedbackEnabled !== false,
      hapticsEnabled: !('hapticsEnabled' in saved) || saved.hapticsEnabled !== false,
      weightUnit: 'weightUnit' in saved && saved.weightUnit === 'lb' ? 'lb' : 'kg',
      deviceVoiceIdentifier: 'deviceVoiceIdentifier' in saved && typeof saved.deviceVoiceIdentifier === 'string' && saved.deviceVoiceIdentifier.length <= 512 && saved.deviceVoiceIdentifier.trim() ? saved.deviceVoiceIdentifier : null,
    };
  } catch {
    return { ...defaultPreferences };
  }
}
