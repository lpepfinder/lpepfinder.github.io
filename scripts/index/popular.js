import { artistOf, slugify } from '../lib/text.js';
import { albumKey, albumWords } from '../../src/lib/search/edition.js';
import { addToGroups } from '../../src/lib/search/group.js';
import { detectFormat } from '../../src/lib/search/format.js';
import { selectKey } from '../../src/lib/search/select-key.js';
import { splitTitle } from '../../src/lib/search/title.js';
import { comparable } from '../../src/lib/comparable.js';

/**
 * The records in the most shops today, for the home page: one per artist, each with a cover and a vinyl copy. Counted over
 * every copy in stock and grouped as the search groups them (album key), so the numbers are the search's own.
 *   [{ key, query, artist, title, shops, price, currency, images }]  key: the ?r= of its detail in the search for `query`
 * docs: records in the shape of catalog.js; shops: Map id -> shop; rates: euro rates; max: how many.
 */
export function popularRecords({ docs, shops, rates, max }) {
  const inStock = docs.filter((d) => d.available !== false);
  // two passes: a shop count for every album of the catalog would hold a million sets
  const keys = inStock.map((d) => albumKey(d.title));
  const copies = new Map();
  for (const k of keys) if (k) copies.set(k, (copies.get(k) || 0) + 1);
  const often = new Set([...copies].sort((a, b) => b[1] - a[1]).slice(0, max * 40).map(([k]) => k));
  const byAlbum = new Map();
  inStock.forEach((d, i) => {
    if (!often.has(keys[i])) return;
    if (!byAlbum.has(keys[i])) byAlbum.set(keys[i], []);
    byAlbum.get(keys[i]).push(d);
  });
  const countShops = (list) => new Set(list.map((d) => d.shop)).size;
  const albums = [...byAlbum.values()].map((list) => ({ list, shops: countShops(list) })).sort((a, b) => b.shops - a.shops);
  const artists = new Set();
  const out = [];
  for (const { list, shops: count } of albums) {
    if (out.length >= max) break;
    const records = list.map((d) => ({
      title: d.title, price: d.price, currency: d.currency || shops.get(d.shop)?.state?.currency || null, image: d.image || null,
      available: true, url: `${d.shop}${d.path}`, shop: { id: d.shop },
    }));
    const groups = new Map();
    addToGroups(groups, records, { by: albumKey });
    const group = [...groups.values()][0];
    const { artist, title } = splitTitle(group.title);
    const slug = artist && slugify(artistOf(group.title) || artist);
    const vinyl = group.offers.filter((o) => o.format && o.format !== 'cd' && o.format !== 'mc');
    const covers = pickCovers(vinyl);
    if (!slug || artists.has(slug) || !covers.length) continue;
    const value = (o) => comparable(o.price, o.currency, rates);
    const cheapest = group.offers.reduce((a, b) => (value(b) < value(a) ? b : a));
    if (cheapest.price == null) continue;
    artists.add(slug);
    out.push({ key: selectKey(group), query: albumWords(group.title).join(' '), artist, title, shops: count, price: cheapest.price, currency: cheapest.currency, images: covers });
  }
  return out;
}

/**
 * Shops' pictures of new copies (a used one is often a photo of the sleeve on a table), from a host that resizes them; one
 * per shop, the next ones shown when a shop has taken its picture down.
 */
function pickCovers(offers) {
  const score = (o) => (o.used ? 0 : 2) + (o.image.includes('cdn.shopify.com') ? 1 : 0);
  const best = offers.filter((o) => o.image && !detectFormat(o.title).grade).sort((a, b) => score(b) - score(a));
  return [...new Map(best.map((o) => [o.shop.id, o.image]).reverse()).values()].reverse().slice(0, 3);
}
