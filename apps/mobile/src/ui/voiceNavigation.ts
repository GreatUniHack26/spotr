type RouteStack = { index?: number; routes: readonly { name: string; state?: RouteStack }[] };

/** Only unwind the Voice → Settings detour; never pop a newer workout and its draft. */
export function canReturnToVoice(state: RouteStack): boolean {
  const index = state.index ?? state.routes.length - 1;
  const current = state.routes[index];
  if (current?.state && state.routes[index - 1]?.name === 'voice') {
    let focused = current;
    while (focused.state) focused = focused.state.routes[focused.state.index ?? focused.state.routes.length - 1];
    return focused?.name === 'settings';
  }
  if (current?.state) return canReturnToVoice(current.state);
  return current?.name === 'settings' && state.routes[index - 1]?.name === 'voice';
}
