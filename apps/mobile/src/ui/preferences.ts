export type Preferences = { onboarded: boolean; feedbackEnabled: boolean };
export const defaultPreferences: Preferences = { onboarded: false, feedbackEnabled: true };

export function parsePreferences(value: string | null): Preferences {
  try {
    const saved: unknown = JSON.parse(value ?? 'null');
    if (!saved || typeof saved !== 'object') return { ...defaultPreferences };
    return {
      onboarded: 'onboarded' in saved && saved.onboarded === true,
      feedbackEnabled: !('feedbackEnabled' in saved) || saved.feedbackEnabled !== false,
    };
  } catch {
    return { ...defaultPreferences };
  }
}
