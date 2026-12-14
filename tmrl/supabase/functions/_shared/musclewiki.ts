// Pure helpers for the MuscleWiki function (no imports, so the app's tests can run them).

export const API = 'https://api.musclewiki.com';

/** The list inside a search response, whatever it is called. */
export function items(r: unknown): Record<string, unknown>[] {
  if (Array.isArray(r)) return r;
  const o = (r ?? {}) as Record<string, unknown>;
  for (const k of ['results', 'data', 'exercises', 'items']) if (Array.isArray(o[k])) return o[k] as Record<string, unknown>[];
  return [];
}

/** Every video link anywhere in an exercise's JSON, made absolute. */
export function videoLinks(x: unknown, out: string[] = []): string[] {
  if (typeof x === 'string') {
    if (/\/stream\/|\.(mp4|m3u8|webm|mov)(\?|$)/i.test(x)) out.push(x.startsWith('http') ? x : `${API}${x.startsWith('/') ? '' : '/'}${x}`);
  } else if (Array.isArray(x)) x.forEach((v) => videoLinks(v, out));
  else if (x && typeof x === 'object') Object.values(x).forEach((v) => videoLinks(v, out));
  return [...new Set(out)];
}

/** Front or side, male or female: the best match by the words in the link. */
export function pickVideo(links: string[], angle: string, gender: string): string | undefined {
  const score = (u: string) => {
    const l = u.toLowerCase();
    const female = l.includes('female');
    const male = !female && l.includes('male');
    return (l.includes(angle) ? 2 : 0) + ((gender === 'female' ? female : male) ? 1 : 0);
  };
  return [...links].sort((a, b) => score(b) - score(a))[0];
}

