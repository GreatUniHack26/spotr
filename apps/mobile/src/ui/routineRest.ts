export const routineRestOptions = [undefined, ...Array.from({ length: 20 }, (_, index) => (index + 1) * 30)];

export function routineRestLabel(restSeconds: number | undefined, defaultSeconds: number) {
  const seconds = restSeconds ?? defaultSeconds;
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return restSeconds === undefined ? `Default (${time})` : time;
}
