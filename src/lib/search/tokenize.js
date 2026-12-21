/**
 * Shared by the index builder (Node) and the search component (browser):
 * both sides must split text into the same tokens.
 */
export const STOPWORDS = new Set([
  'the', 'and', 'of', 'a', 'an', 'in', 'on', 'to', 'for', 'by', 'with',
  'lp', 'vinyl', 'new', 'used', 'sealed',
  'le', 'la', 'les', 'de', 'des', 'du', 'et', 'der', 'die', 'das', 'und', 'el', 'los', 'il', 'di',
]);

export const normalize = (s) => String(s || '')
  .normalize('NFKD')
  .replace(/[̀-ͯ]/g, '')
  .toLowerCase()
  .replace(/[’'`]/g, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();

/** Names of short parts, at least one a single letter, written with signs between them: "C/FE", "R.E.M.", "R&B", "a-ha". */
const INITIALS = /(?<![\p{L}\p{N}])\p{L}{1,2}(?:[/&.\-+]\p{L}{1,2}){1,5}(?![\p{L}\p{N}])/gu;
const initials = (s) => (String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(INITIALS) || [])
  .map((m) => m.split(/[^\p{L}]/u)).filter((parts) => parts.some((p) => p.length === 1));

/**
 * Unique tokens of 2+ characters, stopwords removed. Catalog numbers written
 * with a space or dash ("UR-001", "AX 001") also give the joined form ("ur001"), and so do initials ("C/FE" gives
 * "cfe", "R.E.M." gives "rem"): their single letters are no tokens. In a search (`query`) initials give only the
 * joined form, so "R.E.M." finds "REM" too, and "C/FE" isn't a search for "fe".
 */
export function tokenize(s, { query = false } = {}) {
  const out = new Set();
  const joined = initials(s);
  // first in a search: its last word is matched by its beginning while someone types
  if (query) for (const parts of joined) {
    s = String(s).replace(new RegExp(parts.join('[/&.\\-+]'), 'iu'), ' ');
    out.add(parts.join(''));
  }
  const words = normalize(s).split(' ');
  words.forEach((t, i) => {
    if (t.length >= 2 && !STOPWORDS.has(t)) out.add(t);
    const next = words[i + 1];
    if (next && /^\p{L}{1,6}$/u.test(t) && /^\d{1,6}$/.test(next)) out.add(t + next);
    if (/^\p{L}{1,6}\d{1,6}$/u.test(t)) out.add(t);
  });
  for (const parts of joined) out.add(parts.join(''));
  return [...out];
}

/** Index shard for a token: its first three characters. */
export const shardKey = (token) => token.slice(0, 3);

/** File-system and URL safe shard file name. */
export const shardFile = (key) => [...key].map((c) => (/[a-z0-9]/.test(c) ? c : '_' + c.codePointAt(0).toString(36))).join('');
