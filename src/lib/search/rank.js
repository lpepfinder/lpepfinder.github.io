/**
 * Ranking on the client. Doc ids are in title order (artist first), so the
 * records of one artist sit in a few neighbouring chunks.
 */

/** Ids from the chunks with the most matches: at least `min` ids, then up to maxIds or maxChunks. */
export function pickWindow(ids, docsPerChunk, { min = 30, maxIds = 1500, maxChunks = 24 } = {}) {
  const byChunk = new Map();
  for (const id of ids) {
    const c = Math.floor(id / docsPerChunk);
    if (!byChunk.has(c)) byChunk.set(c, []);
    byChunk.get(c).push(id);
  }
  const chunks = [...byChunk.values()].sort((a, b) => b.length - a.length);
  const window = [];
  for (const [i, list] of chunks.entries()) {
    if (window.length >= maxIds || (i >= maxChunks && window.length >= min)) break;
    window.push(...list);
  }
  return window.sort((a, b) => a - b);
}

/**
 * Order loaded docs record by record: every copy of an album together, so the first page shows different albums, each
 * with all its shops. Albums whose title starts with the query come first, then those with the exact phrase, then the
 * rest (all words, any order); inside each tier, those in the most shops first. Sold-out copies come after everything
 * in stock. docs: [{ id, shop, title, soldOut }] in id order; phrase: normalized query; albumOf: title -> key or null.
 */
export function rankAlbums(docs, phrase, normalize, albumOf) {
  const order = (list) => {
    const albums = new Map();
    for (const d of list) {
      const t = normalize(d.title);
      const tier = !phrase ? 2 : t.startsWith(phrase) ? 0 : t.includes(phrase) ? 1 : 2;
      const key = albumOf(d.title) ?? d.id;
      const a = albums.get(key) || { tier, shops: new Set(), ids: [] };
      a.tier = Math.min(a.tier, tier);
      a.shops.add(d.shop);
      a.ids.push(d.id);
      albums.set(key, a);
    }
    return [...albums.values()].sort((a, b) => a.tier - b.tier || b.shops.size - a.shops.size).flatMap((a) => a.ids);
  };
  return [...order(docs.filter((d) => !d.soldOut)), ...order(docs.filter((d) => d.soldOut))];
}
