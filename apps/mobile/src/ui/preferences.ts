export type Preferences = { onboarded: boolean; feedbackEnabled: boolean; activated: boolean };
export const defaultPreferences: Preferences = { onboarded: false, feedbackEnabled: true, activated: false };

export function canFinishOnboarding(preferences: Preferences | null, activationRequired: boolean) {
  return !!preferences && (!activationRequired || preferences.activated);
}

export function canOpenWorkout(preferences: Preferences, activationRequired: boolean) {
  return preferences.onboarded && canFinishOnboarding(preferences, activationRequired);
}

export function resolveOnboardingStep(parameter: unknown, preferences: Preferences | null, activationRequired: boolean) {
  const lastStep = activationRequired ? 4 : 3;
  const requested = parameter === '2' ? 2 : parameter === '3' ? 3 : parameter === '4' && activationRequired ? 4 : 1;
  return {
    step: activationRequired && !preferences?.activated ? Math.min(requested, 2) : requested,
    lastStep,
  };
}

export function parsePreferences(value: string | null): Preferences {
  try {
    const saved: unknown = JSON.parse(value ?? 'null');
    if (!saved || typeof saved !== 'object') return { ...defaultPreferences };
    return {
      onboarded: 'onboarded' in saved && saved.onboarded === true,
      feedbackEnabled: !('feedbackEnabled' in saved) || saved.feedbackEnabled !== false,
      activated: 'activated' in saved && saved.activated === true,
    };
  } catch {
    return { ...defaultPreferences };
  }
}
