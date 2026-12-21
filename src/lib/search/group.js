import { normalize } from './tokenize.js';
import { releaseKey } from './release-key.js';
import { splitTitle } from './title.js';
import { detectFormat } from './format.js';

/**
 * Search results grouped by release: every copy of one record (same release key) across shops
 * is one group. Records without a key stay alone. Groups keep the order they first appeared
 * in, which is the rank order (diversified by shop) of the client.
 */

/** Formats a row names at most: with more, they would push out how many shops have the record (its detail has each copy's). */
export const MAX_FORMATS = 2;

/**
 * Add loaded records to `groups` (Map key → { key, watchKey, keys, offers }); returns the new groups and the ones that grew.
 * by: the key that makes a group, the release key, or albumKey (edition.js) where rows are shown to people.
 * Watchlists only know release keys: `keys` has all those of the group, watchKey is the most common one among the
 * records it was made from, and stays (rows, links and the ☆ are known by it).
 */
export function addToGroups(groups, records, { by = releaseKey } = {}) {
  const added = [];
  const grown = new Set();
  for (const r of records) {
    const watchKey = releaseKey(r.title);
    const key = by(r.title) || watchKey || `url:${r.url}`;
    let g = groups.get(key);
    if (!g) {
      g = { key, watchKey, keys: new Map(), offers: [] };
      groups.set(key, g);
      added.push(g);
    } else if (!added.includes(g)) grown.add(g);
    if (watchKey) g.keys.set(watchKey, (g.keys.get(watchKey) || 0) + 1);
    g.offers.push({ ...r, ...detectFormat(r.title) });
  }
  for (const g of added) for (const [k, n] of g.keys) if (n > (g.keys.get(g.watchKey) || 0)) g.watchKey = k;
  for (const g of added) g.title = plainTitle(g);
  return { added, grown: [...grown] };
}

/** The title a row shows: the shortest among those with the artist name most copies start with, else the first copy's. */
function plainTitle(g) {
  const byArtist = new Map();
  for (const { title } of g.offers) {
    const artist = splitTitle(title).artist.toLowerCase();
    if (artist) byArtist.set(artist, [...(byArtist.get(artist) || []), title]);
  }
  const titles = [...byArtist.values()].sort((a, b) => b.length - a.length)[0];
  return titles ? titles.reduce((a, b) => (b.length < a.length ? b : a)) : g.offers[0].title;
}

/**
 * Order of the copies: in stock first; then, with `near`, the viewer's country; then the cheapest
 * (value: comparable price); the viewer's country breaks ties.
 */
export function sortOffers(offers, { country = null, near = false, value }) {
  const local = (o) => Number(!!country && o.shop.country === country);
  return [...offers].sort((a, b) => (b.available - a.available)
    || (near ? local(b) - local(a) : 0)
    || value(a) - value(b)
    || local(b) - local(a));
}

/**
 * What one group shows with the current filters, or null when no copy is left.
 * filters: { inStock: bool, formats: Set of format ids (empty: all) }; sort: options of sortOffers.
 */
export function groupView(group, filters, sort) {
  let offers = group.offers;
  if (filters.inStock) offers = offers.filter((o) => o.available);
  if (filters.formats?.size) offers = offers.filter((o) => filters.formats.has(o.format));
  if (!offers.length) return null;
  offers = sortOffers(offers, sort);
  const inStock = offers.filter((o) => o.available);
  const pool = inStock.length ? inStock : offers;
  const cheapest = pool.reduce((a, b) => (sort.value(b) < sort.value(a) ? b : a));
  return {
    offers,
    cheapest,
    inStock: inStock.length,
    soldOut: offers.length - inStock.length,
    shops: new Set(offers.map((o) => o.shop.id)).size,
    formats: [...new Set(offers.map((o) => o.format).filter(Boolean))],
    local: inStock.some((o) => sort.country && o.shop.country === sort.country),
  };
}

/**
 * Groups in rank order; with `near`, those with a copy in stock in the viewer's country first, but never before a record
 * whose name starts with what was searched ("C/FE"): the viewer's country comes first inside each of the two.
 */
export function orderGroups(views, near, query = '') {
  if (!near) return views;
  const phrase = normalize(query);
  const place = (v) => (phrase && normalize(v.group?.title).startsWith(phrase) ? 0 : 2) + (v.local ? 0 : 1);
  return [...views].sort((a, b) => place(a) - place(b));
}

/** Totals for the count line: records (groups), copies and shops of what is shown. */
export function totals(views) {
  const shops = new Set();
  let copies = 0;
  for (const v of views) {
    copies += v.offers.length;
    for (const o of v.offers) shops.add(o.shop.id);
  }
  return { records: views.length, copies, shops: shops.size };
}
