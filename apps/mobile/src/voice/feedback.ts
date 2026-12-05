export const voiceFeedback = {
  beep: { kind: 'tone' },
  check_me: { kind: 'tone' },
  confirmed: { kind: 'tone' },
  confirm: (command: string) => ({ kind: 'speech', text: `Confirm: ${command}?` } as const),
  confirmationReply: { kind: 'speech', text: 'Confirm or discard?' },
  exerciseChoice: { kind: 'speech', text: 'Which exercise?' },
  reask: { kind: 'speech', text: 'Say that again?' },
} as const;

export type VoiceFeedback = Exclude<
  typeof voiceFeedback[keyof typeof voiceFeedback], typeof voiceFeedback.confirm
> | ReturnType<typeof voiceFeedback.confirm>;

export type FeedbackSpeechOptions = { voiceIdentifier?: string | null };

export function localWebVoice<T extends { voiceURI: string; lang: string; localService: boolean }>(
  voices: readonly T[], identifier?: string | null,
) {
  return voices.find(voice => voice.localService && voice.voiceURI === identifier) ??
    voices.find(voice => voice.localService && voice.lang.startsWith('en'));
}
