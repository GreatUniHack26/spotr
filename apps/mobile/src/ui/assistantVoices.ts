/** UI selection catalog. Voice transport is wired separately through CloudVoicePreview. */
export const cloudVoices = [
  { id: 'cgSgspJ2msm6clMCkdW9', name: 'Jessica', description: 'Bright and warm' },
  { id: 'SAz9YHcvj6GT2YYXdXww', name: 'River', description: 'Calm and relaxed' },
  { id: 'bIHbv24MWmeRgasZH58o', name: 'Will', description: 'Relaxed and upbeat' },
  { id: 'iP95p4xoKVk53GoZ742B', name: 'Chris', description: 'Casual and down-to-earth' },
  { id: 'CwhRBWXzGAHq8TQ4Fs17', name: 'Roger', description: 'Laid-back and resonant' },
] as const;
export type CloudVoiceId = (typeof cloudVoices)[number]['id'];
export const defaultCloudVoiceId = cloudVoices[0].id;
export const personas = [
  { id: 'spotr', name: 'Spotr', wakePhrase: 'hey spotr', cloudVoiceId: defaultCloudVoiceId },
  { id: 'coach', name: 'Coach', wakePhrase: 'hey coach', cloudVoiceId: cloudVoices[2].id },
  { id: 'river', name: 'River', wakePhrase: 'hey river', cloudVoiceId: cloudVoices[1].id },
] as const;
export type Persona = (typeof personas)[number];
export const defaultPersonaId = personas[0].id;
export function isCloudVoiceId(value: unknown): value is CloudVoiceId { return cloudVoices.some(voice => voice.id === value); }

/** Ali can bind the voice runtime without coupling the picker to its implementation. */
export type CloudVoicePreview = {
  previewCloudVoice(voiceId: CloudVoiceId): Promise<void>;
  stopVoicePreview(): void;
};
