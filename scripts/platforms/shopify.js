import { get as getPage, getJson } from '../lib/http.js';
import { sleep } from '../lib/pool.js';
import { decodeEntities, displayTitle } from '../lib/text.js';
import { keepProduct, musicRatio } from './filter.js';
import { shipsTo } from './ships-to.js';

const PAGE_SIZE = 250;

/**
 * Shopify prices follow the visitor's market (a US runner gets USD from a Japanese shop).
 * The localization cookie pins the shop's home country, so prices come in its own currency.
 */
const market = (country) => (/^[A-Z]{2}$/.test(country || '') ? { headers: { cookie: `localization=${country}` } } : {});

/**
 * The currency the shop actually serves us, from its home page (every Shopify theme gets `Shopify.currency = {"active": …}`)
 * with the same cookie as the catalog: some shops ignore the localization cookie and answer a US runner in USD ("53.00"
 * for a ¥5,300 LP). Records are labelled with it, so a price is never shown in the wrong currency. Null when the page
 * doesn't say. Not /cart.js, which most shops' robots.txt disallows; the check already asked whether "/" is allowed.
 */
export async function servedCurrency(origin, country, get = getPage) {
  const res = await get(`${origin}/`, { accept: 'text/html', ...market(country) });
  if (!res.ok) return null;
  const html = await res.text().catch(() => '');
  return /Shopify\.currency\s*=\s*\{[^}]*"active"\s*:\s*"([A-Z]{3})"/.exec(html)?.[1] || null;
}
const text = (p) => [p.title, p.product_type, p.vendor, ...(Array.isArray(p.tags) ? p.tags : [p.tags])].join(' ');

/** Shop metadata and a catalog sample. */
export async function probe(origin) {
  const meta = await getJson(`${origin}/meta.json`);
  const sample = await getJson(`${origin}/products.json?limit=100`, market(meta.data?.country));
  if (!sample.ok) return { ok: false, reason: `products_json_${sample.status || sample.error}` };
  const products = sample.data.products || [];
  return {
    ok: true,
    name: meta.data?.name || null,
    city: meta.data?.city || null,
    country: meta.data?.country || null,
    currency: meta.data?.currency || null,
    // countries the shop ships to ([] when unknown), see ships-to.js
    shipsTo: shipsTo(meta.data?.ships_to_countries),
    // shops often put the artist in `vendor` and only the album in `title`
    musicRatio: musicRatio(products.map((p) => [displayTitle(p.title, p.vendor), text(p)])),
    sampleSize: products.length,
  };
}

function toRecord(p) {
  const available = !!p.variants?.some((v) => v.available);
  // price of the cheapest variant on sale, or of any variant when sold out
  const prices = (p.variants || []).filter((v) => v.available || !available).map((v) => parseFloat(v.price)).filter((n) => n > 0);
  return {
    available,
    title: decodeEntities(p.title).trim(),
    vendor: p.vendor || null,
    type: p.product_type || null,
    price: prices.length ? Math.round(Math.min(...prices) * 100) : null,
    path: `/products/${p.handle}`,
    // catalog numbers and tags: searchable, not shown
    extra: [...new Set([...(p.variants || []).map((v) => v.sku), ...(Array.isArray(p.tags) ? p.tags : [])].filter(Boolean))].join(' ').slice(0, 200) || null,
    image: p.images?.[0]?.src?.replace(/^https?:/, '') || null,
    updated: p.updated_at || p.published_at || null,
    // the day the shop added it: "new in the shop" without waiting for our own history (new-arrivals.js)
    created: (p.created_at || p.published_at || '').slice(0, 10) || null,
  };
}

/**
 * Page through one products.json list. Returns true when it stopped at the
 * platform limit (25k products per list) rather than at the end of the list.
 */
async function* list(url, opts, seen, budget, firstIsFatal) {
  const pin = market(opts.country);
  const { maxPages, delayMs, inStockOnly, deadline, strict } = opts;
  for (let page = 1; page <= maxPages; page++) {
    if (Date.now() > deadline || budget.left-- <= 0) return false;
    const res = await getJson(`${url}?limit=${PAGE_SIZE}&page=${page}`, { retries: 4, ...pin });
    if (!res.ok) {
      if (page === 1 && firstIsFatal) throw new Error(`products_json_${res.status || res.error}`);
      return page > maxPages - 1 || res.status === 400; // Shopify answers 400 past the limit
    }
    const products = res.data.products || [];
    for (const p of products) {
      if (seen.has(p.handle)) continue;
      seen.add(p.handle);
      if (inStockOnly && !p.variants?.some((v) => v.available)) continue;
      if (!keepProduct(p.title, text(p), strict)) continue;
      yield toRecord(p);
    }
    if (products.length < PAGE_SIZE) return false;
    await sleep(delayMs);
  }
  return true;
}

/** Records of a list labelled with the served currency; returns what the list returns (capped or not). */
async function* withCurrency(records, currency) {
  if (!currency) return yield* records;
  for (;;) {
    const next = await records.next();
    if (next.done) return next.value;
    yield { ...next.value, currency };
  }
}

/** Yield in-stock music products: the main list, then collections when the main list is capped. */
export async function* crawl(shop, opts) {
  const seen = new Set();
  const budget = { left: opts.maxRequests ?? Infinity };
  const currency = await servedCurrency(shop.url, opts.country);
  budget.left--;
  const capped = yield* withCurrency(list(`${shop.url}/products.json`, opts, seen, budget, true), currency);
  if (!capped) return;
  for (let page = 1; page <= 40 && budget.left > 0 && Date.now() < opts.deadline; page++) {
    const res = await getJson(`${shop.url}/collections.json?limit=250&page=${page}`, { retries: 4, ...market(opts.country) });
    const collections = res.ok ? res.data.collections || [] : [];
    budget.left--;
    for (const c of collections.sort((a, b) => (b.products_count || 0) - (a.products_count || 0))) {
      if (c.products_count === 0) continue;
      yield* withCurrency(list(`${shop.url}/collections/${c.handle}/products.json`, opts, seen, budget, false), currency);
    }
    if (collections.length < 250) return;
  }
}
