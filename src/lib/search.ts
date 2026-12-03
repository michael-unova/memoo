/** Lower case without accents, so "fete" finds "Fête" and "e" finds "é". */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** True when every word of the query appears in the text. */
export function matches(text: string, q: string): boolean {
  const t = fold(text);
  return fold(q)
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => t.includes(w));
}

/** Splits text into parts, marking the ones that match a word of the query. */
export function highlight(text: string, q: string): { text: string; hit: boolean }[] {
  const words = fold(q).split(/\s+/).filter((w) => w.length > 0);
  if (words.length === 0) return [{ text, hit: false }];
  const f = fold(text);
  const marks = new Array<boolean>(text.length).fill(false);
  for (const w of words) {
    let i = f.indexOf(w);
    while (i >= 0) {
      for (let k = i; k < i + w.length; k++) marks[k] = true;
      i = f.indexOf(w, i + w.length);
    }
  }
  const parts: { text: string; hit: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    const last = parts[parts.length - 1];
    if (last && last.hit === marks[i]) last.text += text[i];
    else parts.push({ text: text[i], hit: marks[i] });
  }
  return parts;
}
