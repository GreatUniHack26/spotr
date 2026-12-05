import { useEffect, useRef } from 'react';

export function useVoiceMeter(active: boolean, readLevel: () => number) {
  const level = useRef(0);
  const reader = useRef(readLevel);
  useEffect(() => { reader.current = readLevel; }, [readLevel]);
  useEffect(() => {
    level.current = 0;
    if (!active) return;
    const timer = setInterval(() => { level.current = reader.current(); }, 80);
    return () => { clearInterval(timer); level.current = 0; };
  }, [active]);
  return level;
}
