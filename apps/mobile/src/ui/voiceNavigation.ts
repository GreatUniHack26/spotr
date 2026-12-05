type RouteStack = { routes: readonly { name: string; state?: RouteStack }[] };

/** Include retained screens, not only the focused route, to preserve the original caller. */
export function hasVoiceRoute(state: RouteStack): boolean {
  return state.routes.some(route => route.name === 'voice' || (route.state !== undefined && hasVoiceRoute(route.state)));
}
