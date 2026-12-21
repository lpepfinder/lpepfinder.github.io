import path from 'node:path';
import config from '../../data/config.json' with { type: 'json' };
import reasons from '../../data/status-reasons.json' with { type: 'json' };
import { readJson } from '../../scripts/lib/json.js';
import { DATA, GENERATED, PUBLIC, files } from '../../scripts/lib/paths.js';
import fs from 'node:fs';
import { catalog } from './catalog.js';

const rules = reasons.rules.map((r) => ({ id: r.id, re: new RegExp(r.pattern) }));
/** Plain-language reason (i18n statusReason.<id>) for a code of the check (data/status-reasons.json). */
const reasonOf = (code) => rules.find((r) => r.re.test(String(code || '')))?.id || reasons.fallback;
/** States in the order they are shown: the good one, then those with the most to say. */
export const STATES = ['ok', 'empty', 'listed', 'blocked', 'dead', 'moved', 'not-music', 'duplicate', 'unchecked'];

let cached;

/**
 * Every shop as /status/ shows it (fields: status-shops.js). The daily check says whether a catalog *can* be read
 * in one go; the state here says whether we *have* the shop's records: a "listed" shop read page by page by the
 * site crawler is "ok", and a readable one that gave no records is "empty", with the reason from the crawl.
 */
export function statusShops() {
  if (cached) return cached;
  const c = catalog();
  // the day of each shop's last successful reading, from the index (docs/data-formats.md)
  const read = new Map(readJson(path.join(PUBLIC, 'search/shops.json'), []).map((s) => [s[0], s[5]]));
  const crawl = readJson(files.crawlReport, {}).shops || {};
  const pages = new Set(c.visible.map((s) => s.id));
  const describe = (s) => {
    if (pages.has(s.id) && s.records) return { state: 'ok' };
    if (s.status === 'ok' || (s.status === 'listed' && read.get(s.id))) {
      return { state: 'empty', reason: crawl[s.id]?.error ? 'readFailed' : crawl[s.id]?.skipped ? 'waiting' : 'noRecords' };
    }
    if (['listed', 'blocked', 'dead'].includes(s.status)) return { state: s.status, reason: reasonOf(s.reason) };
    // same_as_<shop>, redirects_to_<host>
    return { state: s.status, other: s.reason?.match(/^(?:same_as|redirects_to)_(.+)$/)?.[1] };
  };
  cached = c.shops.map((s) => ({
    id: s.id, name: s.name, country: s.country,
    platform: s.platform && s.platform !== 'unknown' ? s.platform : null,
    ...describe(s),
    records: pages.has(s.id) ? s.records : 0,
    read: read.get(s.id) || null,
    since: (s.deadSince || s.history.at(-1)?.at || '').slice(0, 10) || null,
    page: pages.has(s.id) ? 1 : 0,
  }));
  return cached;
}

/** [[value, shops]], most shops first, of a field ("country"); shops without one are left out. */
export const countBy = (shops, field) => [...shops.reduce((m, s) => (s[field] ? m.set(s[field], (m.get(s[field]) || 0) + 1) : m), new Map())]
  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

/** The weekly snapshots in git (data/stats, scripts/stats), newest first, at most config.status.weeks. */
export function statusWeeks() {
  const dir = path.join(DATA, 'stats');
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => readJson(path.join(dir, f)))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, config.status.weeks);
}
