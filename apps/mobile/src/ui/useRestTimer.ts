import type { Projection, WorkoutEvent } from '@spotr/domain';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { adjustRestTimer, restCompletionMs, restTimerAfterCommit, restoreRestTimer, type RestDuration, type RestTimer } from '../restTimer';
import { saveRestDeadline } from './storage';

export function useRestTimer(announceEnd: () => void) {
  const [timer, setTimer] = useState<RestTimer | null>(null);
  const current = useRef<RestTimer | null>(null);
  const announce = useRef(announceEnd);
  useEffect(() => { announce.current = announceEnd; }, [announceEnd]);

  const update = useCallback((next: RestTimer | null) => {
    if (current.current === next) return;
    current.current = next;
    setTimer(next);
    void saveRestDeadline(next && !next.complete ? JSON.stringify({ setId: next.setId, endsAt: next.endsAt }) : null).catch(() => {});
  }, []);

  const restore = useCallback((value: string | null, workout: Projection | null) => {
    if (value === null || current.current !== null) return;
    const saved = restoreRestTimer(value, workout, Date.now());
    if (saved) update(saved);
    else void saveRestDeadline(null).catch(() => {});
  }, [update]);

  useEffect(() => {
    if (!timer) return;
    if (timer.complete) {
      const timeout = setTimeout(() => { if (current.current === timer) update(null); }, restCompletionMs);
      return () => clearTimeout(timeout);
    }
    let timeout: ReturnType<typeof setTimeout>;
    function check() {
      clearTimeout(timeout);
      if (!timer || current.current !== timer) return;
      const remaining = timer.endsAt - Date.now();
      if (remaining > 0) {
        timeout = setTimeout(check, Math.min(remaining, 2_147_483_647));
      } else {
        update({ ...timer, complete: true });
        announce.current();
      }
    }
    check();
    const listener = AppState.addEventListener('change', status => { if (status === 'active') check(); });
    return () => { clearTimeout(timeout); listener.remove(); };
  }, [timer, update]);

  return {
    timer,
    restore,
    afterCommit(event: WorkoutEvent, workout: Projection | null, duration: RestDuration) {
      update(restTimerAfterCommit(current.current, event, workout, duration, Date.now()));
    },
    adjust(direction: -1 | 1) {
      if (current.current) update(adjustRestTimer(current.current, direction, Date.now()));
    },
    skip() { update(null); },
  };
}
