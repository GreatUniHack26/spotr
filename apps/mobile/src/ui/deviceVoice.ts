/** Device voices can disappear after a preference is saved (for example in iOS Settings). */
export async function resolveDeviceVoiceIdentifier(
  identifier: string | null | undefined,
  available: () => Promise<readonly { identifier: string }[]>,
): Promise<string | null> {
  if (!identifier) return null;
  try { return (await available()).some(voice => voice.identifier === identifier) ? identifier : null; }
  catch { return null; }
}
