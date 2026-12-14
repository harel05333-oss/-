// Turns the video link the coach pastes into something the app can play inline.

export type VideoLink =
  | { kind: 'file'; url: string }
  | { kind: 'youtube'; id: string; embed: string }
  | { kind: 'vimeo'; id: string; embed: string }
  | { kind: 'other'; url: string };

/** YouTube embeds play muted on a loop; youtube-nocookie avoids tracking cookies. */
function youtubeEmbed(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&loop=1&playlist=${id}&playsinline=1&rel=0&modestbranding=1`;
}

function vimeoEmbed(id: string, hash?: string): string {
  return `https://player.vimeo.com/video/${id}?${hash ? `h=${hash}&` : ''}autoplay=1&muted=1&loop=1&playsinline=1&title=0&byline=0&portrait=0`;
}

export function parseVideoLink(raw: string): VideoLink {
  const url = raw.trim();
  if (/\.(mp4|m3u8|mov|webm)(\?|#|$)/i.test(url)) return { kind: 'file', url };
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { kind: 'other', url };
  }
  const host = u.hostname.replace(/^www\.|^m\./, '');
  const path = u.pathname.split('/').filter(Boolean);
  const ytId = (s: string | null | undefined) => (s && /^[\w-]{11}$/.test(s) ? s : null);

  if (host === 'youtu.be') {
    const id = ytId(path[0]);
    if (id) return { kind: 'youtube', id, embed: youtubeEmbed(id) };
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id = ytId(u.searchParams.get('v')) ?? (['embed', 'shorts', 'live', 'v'].includes(path[0]) ? ytId(path[1]) : null);
    if (id) return { kind: 'youtube', id, embed: youtubeEmbed(id) };
  }
  if (host === 'vimeo.com' && /^\d+$/.test(path[0] ?? '')) {
    const hash = u.searchParams.get('h') ?? (path[1] && /^[0-9a-f]+$/i.test(path[1]) ? path[1] : undefined);
    return { kind: 'vimeo', id: path[0], embed: vimeoEmbed(path[0], hash) };
  }
  if (host === 'player.vimeo.com' && path[0] === 'video' && /^\d+$/.test(path[1] ?? '')) {
    return { kind: 'vimeo', id: path[1], embed: vimeoEmbed(path[1], u.searchParams.get('h') ?? undefined) };
  }
  return { kind: 'other', url };
}
