import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterShops, pack, rowText, sortShops, unpack } from '../../src/lib/status-shops.js';

const shop = (id, more = {}) => ({ id, name: id, country: null, platform: null, state: 'ok', reason: null, other: null, records: null, read: null, since: null, page: null, ...more });
const SHOPS = [
  shop('a.com', { name: 'The Zulu', country: 'DE', records: 5, read: '2026-12-01', since: '2026-11-06', page: 1 }),
  shop('b.com', { name: 'Café Disque', country: 'FR', records: 50, read: '2026-12-20', since: '2026-11-07', page: 1 }),
  shop('c.com', { name: 'Gone', country: 'DE', platform: 'wix', state: 'dead', reason: 'timeout', since: '2026-12-10' }),
];
const ids = (list) => list.map((s) => s.id).join(' ');

test('a row survives the trip through the data file', () => {
  for (const s of SHOPS) assert.deepEqual(unpack(JSON.parse(JSON.stringify(pack(s)))), s);
});

test('filters: words in name or domain without accents, country, software, state or one of its reasons', () => {
  assert.equal(ids(filterShops(SHOPS, {})), 'a.com b.com c.com');
  assert.equal(ids(filterShops(SHOPS, { q: 'disque CAFE' })), 'b.com');
  assert.equal(ids(filterShops(SHOPS, { q: 'c.com' })), 'c.com');
  assert.equal(ids(filterShops(SHOPS, { country: 'DE' })), 'a.com c.com');
  assert.equal(ids(filterShops(SHOPS, { country: 'DE', platform: 'wix' })), 'c.com');
  assert.equal(ids(filterShops(SHOPS, { state: 'dead' })), 'c.com');
  assert.equal(ids(filterShops(SHOPS, { state: 'dead.timeout' })), 'c.com');
  assert.equal(ids(filterShops(SHOPS, { state: 'dead.dns' })), '');
});

test('orders: most records, read longest ago (never read last), latest change, name', () => {
  assert.equal(ids(sortShops(SHOPS, '', 'en')), 'b.com a.com c.com');
  assert.equal(ids(sortShops(SHOPS, 'read', 'en')), 'a.com b.com c.com');
  assert.equal(ids(sortShops(SHOPS, 'changed', 'en')), 'c.com b.com a.com');
  assert.equal(ids(sortShops(SHOPS, 'name', 'en')), 'b.com c.com a.com');
});

test('a row says when its records were read, or why there are none', () => {
  const say = { t: (k, v) => (v ? `${k} ${v.date}` : k), tn: (k, n) => `${n}`, day: (d) => d, country: (c) => c, platform: (p) => p };
  const read = rowText(SHOPS[0], say);
  assert.equal(read.state, 'status.ok');
  assert.equal(read.when, 'statusPage.read 2026-12-01');
  assert.equal(rowText(SHOPS[0], say, 'changed').when, 'statusPage.since 2026-11-06');
  const gone = rowText(SHOPS[2], say);
  assert.equal(gone.state, 'statusReason.timeout');
  assert.equal(gone.place, 'c.com · DE · wix');
  assert.equal(gone.when, 'statusPage.since 2026-12-10');
});
