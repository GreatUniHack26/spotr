import { parseHevyRoutinePage, type ImportedRoutine } from '@spotr/domain';

export async function fetchHevyRoutines(apiKey: string, signal: AbortSignal, request = fetch) {
  const routines: ImportedRoutine[] = [];
  let pages = 1;
  for (let page = 1; page <= pages; page++) {
    let response: Response;
    try {
      response = await request(`https://api.hevyapp.com/v1/routines?page=${page}&pageSize=10`, {
        headers: { 'api-key': apiKey }, signal,
      });
    } catch {
      throw new Error('Could not reach Hevy. Check your connection and try again.');
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error('Hevy rejected the API key. Check that it is active and you have Hevy Pro.');
    }
    if (!response.ok) throw new Error('Could not load routines from Hevy. Try again.');
    const result = parseHevyRoutinePage(await response.json().catch(() => null));
    pages = result.pageCount;
    routines.push(...result.routines);
  }
  return routines;
}
