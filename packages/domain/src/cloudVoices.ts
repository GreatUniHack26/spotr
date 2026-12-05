export const cloudVoices = [
  { id: 'cgSgspJ2msm6clMCkdW9', name: 'Jessica', description: 'Bright and warm' },
  { id: 'SAz9YHcvj6GT2YYXdXww', name: 'River', description: 'Calm and relaxed' },
  { id: 'bIHbv24MWmeRgasZH58o', name: 'Will', description: 'Relaxed and upbeat' },
  { id: 'iP95p4xoKVk53GoZ742B', name: 'Chris', description: 'Casual and down-to-earth' },
  { id: 'CwhRBWXzGAHq8TQ4Fs17', name: 'Roger', description: 'Laid-back and resonant' },
] as const;

export type CloudVoiceId = (typeof cloudVoices)[number]['id'];
export const defaultCloudVoiceId = cloudVoices[0].id;

export function isCloudVoiceId(value: unknown): value is CloudVoiceId {
  return cloudVoices.some(voice => voice.id === value);
}
