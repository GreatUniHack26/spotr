import type { RestDuration } from '../restTimer';
import { isCloudVoiceId, type CloudVoiceId } from './assistantVoices.ts';

export type Preferences = { onboarded: boolean; feedbackEnabled: boolean; hapticsEnabled: boolean; weightUnit: 'kg' | 'lb'; deviceVoiceIdentifier: string | null; activated: boolean; restSeconds: RestDuration; cloudVoiceId: CloudVoiceId | null };
export const defaultPreferences: Preferences = { onboarded: false, feedbackEnabled: true, hapticsEnabled: true, weightUnit: 'kg', deviceVoiceIdentifier: null, activated: false, restSeconds: 90, cloudVoiceId: null };

export function shouldRequireActivation(platform: string, apiUrl?: string) {
  return platform === 'ios' && !!apiUrl?.trim();
}

export function canFinishOnboarding(preferences: Preferences | null, activationRequired: boolean) {
  return !!preferences && (!activationRequired || preferences.activated);
}

export function canOpenWorkout(preferences: Preferences | null, activationRequired: boolean) {
  return !!preferences?.onboarded && canFinishOnboarding(preferences, activationRequired);
}

export function parseOnboardingStep(value: string | null) {
  const step = Number(value);
  return Number.isInteger(step) && step >= 1 && step <= 8 ? step : 1;
}

export function resolveOnboardingStep(parameter: string | undefined, preferences: Preferences | null, activationRequired: boolean, resumeStage = 1) {
  const lastStep = activationRequired ? 9 : 8;
  const stage = preferences?.onboarded ? 1 : parseOnboardingStep(String(resumeStage));
  const number = parameter === undefined ? stage + (activationRequired && stage > 1 ? 1 : 0) : Number(parameter);
  const requested = Number.isInteger(number) && number >= 1 && number <= lastStep ? number : 1;
  const step = activationRequired && !preferences?.activated ? Math.min(requested, 2) : requested;
  return { step, lastStep, setupStep: activationRequired && step > 2 ? step - 1 : step, activationStep: activationRequired && step === 2 };
}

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
      activated: 'activated' in saved && saved.activated === true,
      cloudVoiceId: 'cloudVoiceId' in saved && isCloudVoiceId(saved.cloudVoiceId) ? saved.cloudVoiceId : null,
      restSeconds: 'restSeconds' in saved && (saved.restSeconds === 60 || saved.restSeconds === 120) ? saved.restSeconds : defaultPreferences.restSeconds,
    };
  } catch {
    return { ...defaultPreferences };
  }
}
