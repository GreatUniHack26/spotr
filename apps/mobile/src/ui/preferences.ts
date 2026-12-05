import { isCloudVoiceId, type CloudVoiceId } from '@spotr/domain';
import type { RestDuration } from '../restTimer';

export type Preferences = { onboarded: boolean; feedbackEnabled: boolean; weightUnit: 'kg' | 'lb'; activated: boolean; restSeconds: RestDuration; cloudVoiceId: CloudVoiceId | null; cloud: boolean; handsFree: boolean };
export const defaultPreferences: Preferences = { onboarded: false, feedbackEnabled: true, weightUnit: 'kg', activated: false, restSeconds: 90, cloudVoiceId: null, cloud: true, handsFree: true };

export function shouldRequireActivation(platform: string, apiUrl?: string) {
  return platform === 'ios' && !!apiUrl?.trim();
}

export function canFinishOnboarding(preferences: Preferences | null, activationRequired: boolean) {
  return !!preferences && (!activationRequired || preferences.activated);
}

export function canOpenWorkout(preferences: Preferences | null, activationRequired: boolean) {
  return !!preferences?.onboarded && canFinishOnboarding(preferences, activationRequired);
}

export function resolveOnboardingStep(parameter: string | undefined, preferences: Preferences | null, activationRequired: boolean) {
  const lastStep = activationRequired ? 7 : 6;
  const number = Number(parameter);
  const requested = Number.isInteger(number) && number >= 1 && number <= lastStep ? number : 1;
  const step = activationRequired && !preferences?.activated ? Math.min(requested, 2) : requested;
  return {
    step, lastStep,
    setupStep: activationRequired && step > 2 ? step - 1 : step,
    activationStep: activationRequired && step === 2,
  };
}

export function parsePreferences(value: string | null): Preferences {
  try {
    const saved: unknown = JSON.parse(value ?? 'null');
    if (!saved || typeof saved !== 'object') return { ...defaultPreferences };
    return {
      onboarded: 'onboarded' in saved && saved.onboarded === true,
      feedbackEnabled: !('feedbackEnabled' in saved) || saved.feedbackEnabled !== false,
      weightUnit: 'weightUnit' in saved && saved.weightUnit === 'lb' ? 'lb' : 'kg',
      activated: 'activated' in saved && saved.activated === true,
      cloudVoiceId: 'cloudVoiceId' in saved && isCloudVoiceId(saved.cloudVoiceId) ? saved.cloudVoiceId : null,
      cloud: !('cloud' in saved) || saved.cloud !== false,
      handsFree: !('handsFree' in saved) || saved.handsFree !== false,
      restSeconds: 'restSeconds' in saved && (saved.restSeconds === 60 || saved.restSeconds === 120)
        ? saved.restSeconds : defaultPreferences.restSeconds,
    };
  } catch {
    return { ...defaultPreferences };
  }
}
