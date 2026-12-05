import { useSyncExternalStore } from 'react';

/**
 * True when the browser can run scroll-driven CSS animations (Safari 26+, Chrome 115+).
 * Those run in step with native scrolling; the motion-value fallback runs a frame behind
 * on iPhone. Always false during server rendering.
 */
export function useScrollTimelineSupport() {
  return useSyncExternalStore(noSubscribe, supported, () => false);
}

const noSubscribe = () => () => {};
const supported = () => typeof CSS !== 'undefined' && CSS.supports('animation-timeline: view()');
