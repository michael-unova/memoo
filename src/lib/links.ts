export interface MusicLink {
  provider: 'spotify' | 'youtube';
  url: string;
  embedUrl: string;
  height: number;
}

/** Turns a Spotify or YouTube link into its official embed. Returns null for anything else. */
export function parseMusicLink(raw: string): MusicLink | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');

  if (host === 'open.spotify.com') {
    const parts = u.pathname.split('/').filter(Boolean).filter((p) => !p.startsWith('intl-'));
    const [kind, id] = parts;
    if (['track', 'album', 'playlist', 'episode', 'artist'].includes(kind) && id && /^[A-Za-z0-9]+$/.test(id)) {
      return {
        provider: 'spotify',
        url: `https://open.spotify.com/${kind}/${id}`,
        embedUrl: `https://open.spotify.com/embed/${kind}/${id}`,
        height: kind === 'track' || kind === 'episode' ? 152 : 352,
      };
    }
    return null;
  }

  let videoId: string | null = null;
  if (host === 'youtu.be') videoId = u.pathname.slice(1).split('/')[0] || null;
  else if (host === 'youtube.com' || host === 'music.youtube.com') {
    if (u.pathname === '/watch') videoId = u.searchParams.get('v');
    else if (u.pathname.startsWith('/shorts/') || u.pathname.startsWith('/embed/') || u.pathname.startsWith('/live/')) videoId = u.pathname.split('/')[2] ?? null;
  }
  if (videoId && /^[A-Za-z0-9_-]{6,20}$/.test(videoId)) {
    return {
      provider: 'youtube',
      url: `https://www.youtube.com/watch?v=${videoId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
      height: 200,
    };
  }
  return null;
}

export function findMusicLink(text: string): MusicLink | null {
  const matches = text.match(/https?:\/\/[^\s]+/g) ?? [];
  for (const m of matches) {
    const p = parseMusicLink(m.replace(/[),.!?]+$/, ''));
    if (p) return p;
  }
  return null;
}
