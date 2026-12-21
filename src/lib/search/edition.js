import words from '../../../data/edition-words.json' with { type: 'json' };
import { hash48, releaseWords } from './release-key.js';

/**
 * One row per record on the screen: the titles shops give to copies of one record ("DAVIS, MILES – KIND OF BLUE –
 * 180-GRAM / BLUE VINYL", "Miles Davis – Kind of Blue 2LP NEW") share an album key. Looser than the release key,
 * which saved watchlists and the ledger are built on and which must not change: this one is only for display.
 * The words are data (data/edition-words.json).
 */
const FORMATS = new Set(words.formats);
const COLOURS = new Set(words.colours);
const EXTRAS = new Set(words.extras);
const KEEP_TAIL = new Set(words.keepTail);
const BEFORE = new Set(words.beforeFormat);
const isFormat = (w) => FORMATS.has(w) || /^\d{0,2}x?(?:lps?|cds?|eps?|vinyls?)$/.test(w);
const isCount = (w) => /^\d{1,2}x?$/.test(w);
const describes = (w) => isFormat(w) || COLOURS.has(w) || EXTRAS.has(w) || isCount(w) || /^(?:19|20)\d\d$/.test(w);

/** Lower case, no accents, no brackets (also one cut off before it closed); sizes (12", 180 gram) as one format word. */
const clean = (title) => String(title || '').toLowerCase()
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, ' ')
  .replace(/(.{12,}?)\s[([{][^)\]}]*$/, '$1')
  .replace(/\b(?:7|10|12)\s?(?:"|”|″|''|-?\s?inch\b)/g, ' inch ')
  .replace(/\b1[4-8]0\s?-?\s?g(?:ra?m?s?)?\b/g, ' 180g ')
  .replace(/×/g, ' x ')
  .replace(/[’'`]/g, '');

const split = (s) => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** A part of a title that only describes the copy ("180-GRAM / WHITE VINYL"). Second in the title, a colour or a number may be the record's name ("Blue", "2 Remastered"). */
function onlyDescribes(s, i) {
  if (i === 0 || !s.every(describes)) return false;
  const discs = s.some((w) => /^(?:\d{0,2}x?(?:lps?|cds?)|vinyls?|vinyles?|x)$/.test(w));
  if (i === 1) return s.some(isFormat) && !s.some((w) => COLOURS.has(w)) && (discs || !s.some(isCount));
  return discs || !s.some((w) => isCount(w) || COLOURS.has(w));
}

/** The words that name the artist and the record, without what describes the copy. */
export function albumWords(title) {
  const segments = clean(title).split(/\s+[-–—|/•:]+\s+|\s*\|\s*/).map(split).filter((s) => s.length);
  const kept = segments.filter((s, i) => !onlyDescribes(s, i));
  const all = kept.flat();
  // the title ends at its first format word, once something is named before it
  const end = all.findIndex((w, i) => i >= 2 && isFormat(w));
  if (end < 0 || all.slice(end).some((w) => KEEP_TAIL.has(w))) return all;
  let to = end;
  // the number of discs goes with it ("2 x Vinyl", "2 LP"); any other number is the title's ("Longevity 2 – New EP")
  if (all[to - 1] === 'x' && isCount(all[to - 2] || '')) to -= 2;
  else if (/^(?:lps?|cds?)$/.test(all[to]) && isCount(all[to - 1])) to--;
  while (to > 2 && BEFORE.has(all[to - 1])) to--;
  return all.slice(0, to);
}

/** The album key of a title, whatever the order of its words ("Davis, Miles"), or null when too little is left. */
export function albumKey(title) {
  const kept = [...new Set(releaseWords(albumWords(title).join(' ')))].sort();
  return kept.length >= 2 ? hash48(kept.join(' ')) : null;
}
