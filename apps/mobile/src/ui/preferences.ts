export type Preferences = { onboarded: boolean; feedbackEnabled: boolean; weightUnit: 'kg' | 'lb' };
export const defaultPreferences: Preferences = { onboarded: false, feedbackEnabled: true, weightUnit: 'kg' };

export function parsePreferences(value: string | null): Preferences {
  try {
    const saved: unknown = JSON.parse(value ?? 'null');
    if (!saved || typeof saved !== 'object') return { ...defaultPreferences };
    return {
      onboarded: 'onboarded' in saved && saved.onboarded === true,
      feedbackEnabled: !('feedbackEnabled' in saved) || saved.feedbackEnabled !== false,
      weightUnit: 'weightUnit' in saved && saved.weightUnit === 'lb' ? 'lb' : 'kg',
    };
  } catch {
    return { ...defaultPreferences };
  }
}
