type ForegroundWorkoutShortcut = {
  addListener(name: 'onStartWorkoutIntent', notify: () => void): { remove(): void };
  consumeStartWorkoutIntent(): Promise<boolean>;
};

export function observeForegroundWorkoutShortcut(
  bridge: ForegroundWorkoutShortcut,
  mode: 'wait' | 'discard' | 'start',
  start: () => void | Promise<void>,
) {
  if (mode === 'wait') return;
  function consume() {
    void bridge.consumeStartWorkoutIntent().then(requested => {
      if (requested && mode === 'start') return start();
    }).catch(() => {});
  }
  const listener = bridge.addListener('onStartWorkoutIntent', consume);
  consume();
  return () => listener.remove();
}
