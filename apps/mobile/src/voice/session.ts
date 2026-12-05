/** Only explicit, whole-utterance answers can resolve a pending save. */
export function confirmationReply(text: string): 'confirm' | 'discard' | null {
  const reply = text.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim().replace(/\s+/g, ' ');
  if (['yes', 'yes please', 'confirm', 'correct', 'save it', 'thats right'].includes(reply)) return 'confirm';
  if (['no', 'no thanks', 'cancel', 'discard', 'discard it', 'dont save', 'no discard it'].includes(reply)) return 'discard';
  return null;
}

export class RealtimeSessionExpiredError extends Error {}

/** Renew only the known server limit, not network/permission/auth failures. */
export function shouldRenewSession(error: Error | undefined, continuous: boolean, connectedAt: number, now = Date.now()) {
  return continuous && error instanceof RealtimeSessionExpiredError && now - connectedAt >= 240_000;
}
