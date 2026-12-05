import type { Projection, WorkoutEvent } from '@spotr/domain';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { adjustRestTimer, restTimerAfterCommit, type RestDuration, type RestTimer } from '../restTimer';

export function useRestTimer(announceEnd: () => void) {
  const [timer, setTimer] = useState<RestTimer | null>(null);
  const current = useRef<RestTimer | null>(null);
  const announce = useRef(announceEnd);
  useEffect(() => { announce.current = announceEnd; }, [announceEnd]);

  function update(next: RestTimer | null) {
    current.current = next;
    setTimer(next);
  }

  useEffect(() => {
    if (!timer || timer.complete) return;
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
  }, [timer]);

  return {
    timer,
    afterCommit(event: WorkoutEvent, workout: Projection | null, duration: RestDuration) {
      update(restTimerAfterCommit(current.current, event, workout, duration, Date.now()));
    },
    adjust(direction: -1 | 1) {
      if (current.current) update(adjustRestTimer(current.current, direction, Date.now()));
    },
    skip() { update(null); },
  };
}
