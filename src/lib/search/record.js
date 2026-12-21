import { albumKey, albumWords } from './edition.js';
import { addToGroups } from './group.js';
import { releaseKey } from './release-key.js';
import { selectKey } from './select-key.js';
import { splitTitle } from './title.js';
import { normalize } from './tokenize.js';

/** Matches read for one record: its own words are the query, so even the best known ones have a few hundred copies. */
const MAX = 800;
/** Copies read when the record isn't known by its key: those ranked first. */
const FIRST = 90;

/** The address of a record's page: the words that name it, and its key (?r=) when known. */
export function recordHref(base, { query, title, key }) {
  return `${base}?${new URLSearchParams({ q: query || albumWords(title).join(' '), ...(key && { r: key }) })}`;
}

/**
 * Every copy of one record, as a group (group.js), or null: the record of `key`, or without one the first the query finds.
 * client: SearchClient. Its copies are all the matches with the same album key, so the page counts what the search counts.
 */
export async function findRecord(client, query, key) {
  const ids = await client.match(query);
  if (!ids.length) return null;
  const read = ids.slice(0, MAX);
  const titles = (await client.rows(read)).map((row) => row?.[1] || null);
  const albums = new Set(key ? titles.filter((x) => x && releaseKey(x) === key).map(albumKey) : []);
  if (!albums.size) {
    // a single copy without a release key, a key whose record left the shops, or no key at all
    const groups = new Map();
    addToGroups(groups, await client.records((await client.rank(ids, query)).slice(0, FIRST)), { by: albumKey });
    const all = [...groups.values()];
    const group = key ? all.find((g) => selectKey(g) === key) : all[0];
    if (!group) return null;
    if (group.key !== albumKey(group.title)) return group;
    albums.add(group.key);
  }
  albums.delete(null);
  const copies = read.filter((id, i) => titles[i] && (albums.has(albumKey(titles[i])) || (key && releaseKey(titles[i]) === key)));
  const groups = new Map();
  addToGroups(groups, await client.records(copies), { by: () => 'record' });
  return groups.get('record') || null;
}

/**
 * Other records of an artist, those most often in stock first, each with a cover: [group], at most `max`. Counted over the
 * titles, since the copies ranked first may all be of one record.
 */
export async function moreBy(client, artist, except, max) {
  const ids = (await client.match(artist)).slice(0, MAX);
  const rows = await client.rows(ids);
  const name = normalize(artist);
  const own = albumKey(except.title);
  const albums = new Map();
  ids.forEach((id, i) => {
    const title = rows[i]?.[1];
    const key = title && normalize(splitTitle(title).artist) === name && albumKey(title);
    if (!key || key === own || except.keys.has(releaseKey(title))) return;
    albums.set(key, [...(albums.get(key) || []), id]);
  });
  // twice as many as shown: some have no cover, or are sold out
  const often = [...albums.values()].sort((a, b) => b.length - a.length).slice(0, max * 2).flat();
  const groups = new Map();
  addToGroups(groups, (await client.records(often)).filter((r) => r.available), { by: albumKey });
  return [...groups.values()].filter((g) => g.offers.some((o) => o.image && o.price != null)).sort((a, b) => b.offers.length - a.offers.length).slice(0, max);
}
