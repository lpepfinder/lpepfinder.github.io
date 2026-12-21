/**
 * The shops of /status/ as rows one can find, filter and sort: the logic shared by the page (built with the first
 * rows), its data file (/status/shops.json) and <vf-status-shops> in the browser. No server or DOM code here.
 */
import { byName } from './sort.js';

/** Columns of a row in /status/shops.json, in order (docs/data-formats.md). */
export const FIELDS = ['id', 'name', 'country', 'platform', 'state', 'reason', 'other', 'records', 'read', 'since', 'page'];
export const pack = (shop) => FIELDS.map((f) => shop[f] ?? 0);
export const unpack = (row) => Object.fromEntries(FIELDS.map((f, i) => [f, row[i] || null]));

/** What the page's address keeps; the empty value of each is the default. */
export const FILTERS = ['q', 'country', 'platform', 'state', 'sort'];

const fold = (s) => String(s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** `state` is a state ("dead") or one of its reasons ("dead.timeout"); every word of `q` is in the name or the domain. */
export function filterShops(shops, { q, country, platform, state }) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  return shops.filter((s) => (!country || s.country === country)
    && (!platform || s.platform === platform)
    && (!state || s.state === state || `${s.state}.${s.reason}` === state)
    && (!words.length || words.every((w) => `${fold(s.name)} ${s.id}`.includes(w))));
}

const text = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/** Orders: most records (default), read longest ago first (never read last), latest change of state, name A–Z. */
export function sortShops(shops, sort, lang) {
  const name = byName(lang, (s) => s.name);
  const most = (a, b) => (b.records || 0) - (a.records || 0) || name(a, b);
  const orders = {
    read: (a, b) => (a.read === null) - (b.read === null) || text(a.read || '', b.read || '') || most(a, b),
    changed: (a, b) => text(b.since || '', a.since || '') || name(a, b),
    name,
  };
  return [...shops].sort(orders[sort] || most);
}

/**
 * The texts of one row. `say` translates: { t, tn, day, country(code), platform(id) }. A shop with records says when
 * they were read, the others why they have none and since when; sorted by change, all say since when.
 */
export function rowText(s, say, sort) {
  const read = s.state === 'ok' && sort !== 'changed';
  const day = read ? s.read : s.since;
  return {
    name: s.name,
    // without a page of its own, a shop is told by its address
    place: [s.page ? null : s.id, s.country && say.country(s.country), s.platform && say.platform(s.platform)].filter((x) => x && x !== s.name).join(' · '),
    state: say.t(s.reason ? `statusReason.${s.reason}` : `status.${s.state}`) + (s.other ? ` (${s.other})` : ''),
    records: s.records ? say.tn('shopRecordsShort', s.records) : '',
    day,
    when: day ? say.t(read ? 'statusPage.read' : 'statusPage.since', { date: say.day(day) }) : '',
  };
}
