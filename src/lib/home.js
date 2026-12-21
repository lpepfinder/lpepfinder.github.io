import config from '../../data/config.json' with { type: 'json' };
import { catalog } from './catalog.js';
import { newArrivals } from './new-arrivals.js';
import { albumKey, albumWords } from './search/edition.js';
import { detectFormat } from './search/format.js';
import { splitTitle } from './search/title.js';
import { artistOf, slugify } from '../../scripts/lib/text.js';

const NOT_VINYL = new Set(['cd', 'mc']);
/** Not an artist people look for: "Various Artists", "Soundtrack". */
const COMPILATION = /^(?:various|va$|soundtrack|ost$)/;
/** A caption without what describes the copy: "Wallop | NEW", "Greatest Hits 4LP", "Legend (180g) [Vinyl]". */
export function plain(title) {
  const short = title.replace(/\s*[([{][^)\]}]*[)\]}]?/g, '').split(/\s+[|/]\s+/)[0]
    .replace(/\s+[–-]\s+(?:m|nm|ex|vg|g)\+*$/i, '')
    .replace(/(?:[\s,–-]+(?:\d{0,2}\s?x?\s?(?:lps?|eps?)|1\d0\s?gr?(?:ams?)?\.?|vinyl|records?|album|new|sealed|for sale|(?:7|10|12)(?:"|”|''|\s?inch)))+$/i, '').trim();
  return short || title;
}

/**
 * The home page's shelves: { popular, fresh } (Shelf.astro). Fresh: new arrivals on vinyl, with a cover, a price and an
 * artist, those of the artists in the most shops first (the order of the artist pages); one per shop, artist and album.
 */
export function homeShelves() {
  const max = config.seo.homeRecords;
  const { popular, shopsById, artists } = catalog();
  const known = new Map(artists.map((a, i) => [a.slug, i]));
  const albums = new Set(popular.map((r) => albumKey(`${r.artist} - ${r.title}`)));
  const shops = new Set();
  const names = new Set();
  const candidates = newArrivals().all(Infinity).records.flatMap((r) => {
    const { artist, title } = splitTitle(r.title);
    const { format, used } = detectFormat(r.title);
    const slug = slugify(artistOf(r.title) || artist);
    if (!artist || artist.includes('|') || COMPILATION.test(slug) || !known.has(slug) || !format || NOT_VINYL.has(format) || used || !r.image || r.price == null) return [];
    return [{ r, artist, title, slug, album: albumKey(r.title) }];
  }).sort((a, b) => known.get(a.slug) - known.get(b.slug));
  const fresh = [];
  for (const { r, artist, title, slug, album } of candidates) {
    if (fresh.length >= max) break;
    if (!album || albums.has(album) || shops.has(r.shop) || names.has(slug)) continue;
    albums.add(album); shops.add(r.shop); names.add(slug);
    fresh.push({ query: albumWords(r.title).join(' '), artist, title: plain(title), images: [r.image], price: r.price, currency: r.currency, shopName: shopsById.get(r.shop)?.name || r.shop });
  }
  return { popular: popular.map((r) => ({ ...r, title: plain(r.title) })), fresh };
}
