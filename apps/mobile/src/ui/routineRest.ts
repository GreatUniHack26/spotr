export const routineRestOptions = [undefined, ...Array.from({ length: 20 }, (_, index) => (index + 1) * 30)];

export function routineRestLabel(seconds?: number) {
  if (!seconds) return 'Off';
  const minutes = Math.floor(seconds / 60);
  return minutes ? `${minutes}min ${seconds % 60}s` : `${seconds}s`;
}
