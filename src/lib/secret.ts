/* Secret friend: Secret Santa and the same game for other events. */

export type SecretTheme = 'santa' | 'women' | 'valentine' | 'easter' | 'independence' | 'kindness' | 'custom';
export type SecretMode = 'gift' | 'kind';

export interface ThemeInfo {
  id: SecretTheme;
  name: string;
  /** What the secret giver is called. */
  giver: string;
  /** Short line for the picker. */
  when: string;
  bg: string;
  accent: string;
  onAccent: string;
  soft: string;
  softText: string;
  icon: 'gift' | 'heart' | 'flower' | 'egg' | 'flag' | 'star';
  mode: SecretMode;
  budget: number;
}

export const THEMES: Record<SecretTheme, ThemeInfo> = {
  santa: { id: 'santa', name: 'Secret Santa', giver: 'Santa', when: 'Christmas', bg: 'linear-gradient(170deg, #7F1D1D, #3B0D0D 75%)', accent: '#FCD34D', onAccent: '#3D2A00', soft: '#FDE2E2', softText: '#7F1D1D', icon: 'gift', mode: 'gift', budget: 10000 },
  women: { id: 'women', name: "Women's Day secret friend", giver: 'secret friend', when: '8 March', bg: 'linear-gradient(170deg, #9D174D, #4A0D2A 75%)', accent: '#F9A8D4', onAccent: '#500724', soft: '#FCE7F3', softText: '#9D174D', icon: 'flower', mode: 'gift', budget: 10000 },
  valentine: { id: 'valentine', name: 'Secret Valentine', giver: 'Valentine', when: '14 February, friendly', bg: 'linear-gradient(170deg, #BE123C, #4C0519 75%)', accent: '#FDA4AF', onAccent: '#4C0519', soft: '#FFE4E6', softText: '#9F1239', icon: 'heart', mode: 'gift', budget: 5000 },
  easter: { id: 'easter', name: 'Easter Bunny', giver: 'Bunny', when: 'Easter', bg: 'linear-gradient(170deg, #6D28D9, #2E1065 75%)', accent: '#FDE68A', onAccent: '#422006', soft: '#EDE9FE', softText: '#5B21B6', icon: 'egg', mode: 'gift', budget: 5000 },
  independence: { id: 'independence', name: 'Independence Day friend', giver: 'secret friend', when: '26 June', bg: 'linear-gradient(170deg, #166534, #052E16 75%)', accent: '#FCA5A5', onAccent: '#450A0A', soft: '#DCFCE7', softText: '#166534', icon: 'flag', mode: 'gift', budget: 10000 },
  kindness: { id: 'kindness', name: 'Kindness Week', giver: 'secret friend', when: 'Any time, no money', bg: 'linear-gradient(170deg, #0E7C66, #052E26 75%)', accent: '#99F6E4', onAccent: '#042F2E', soft: '#D7EFE8', softText: '#0A5E4D', icon: 'star', mode: 'kind', budget: 0 },
  custom: { id: 'custom', name: 'Secret friend', giver: 'secret friend', when: 'Your own event', bg: 'linear-gradient(170deg, #1E3A8A, #0B1338 75%)', accent: '#93C5FD', onAccent: '#0B1338', soft: '#DBEAFE', softText: '#1E3A8A', icon: 'gift', mode: 'gift', budget: 10000 },
};

export const THEME_ORDER: SecretTheme[] = ['santa', 'women', 'valentine', 'easter', 'independence', 'kindness', 'custom'];

export function themeOf(id: string): ThemeInfo {
  return THEMES[(id as SecretTheme) in THEMES ? (id as SecretTheme) : 'custom'];
}

/**
 * One big circle: everyone gives to the next person, so nobody gets themselves
 * and the reveal shows a single loop. Pure, for the server and the tests.
 */
export function drawCircle(members: string[], rnd: () => number = Math.random): Record<string, string> {
  const x = [...members];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  const out: Record<string, string> = {};
  x.forEach((u, i) => (out[u] = x[(i + 1) % x.length]));
  return out;
}

/** The reveal order: follows the circle from the first giver. */
export function circleOrder(pairs: { from: string; to: string }[]): string[] {
  if (!pairs.length) return [];
  const next = new Map(pairs.map((p) => [p.from, p.to]));
  const out = [pairs[0].from];
  while (out.length < pairs.length) {
    const n = next.get(out[out.length - 1]);
    if (!n || out.includes(n)) break;
    out.push(n);
  }
  return out;
}
