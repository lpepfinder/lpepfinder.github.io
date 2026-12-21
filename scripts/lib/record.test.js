import test from 'node:test';
import assert from 'node:assert/strict';
import { findRecord, moreBy, recordHref } from '../../src/lib/search/record.js';
import { releaseKey } from '../../src/lib/search/release-key.js';

const titles = ['Miles Davis - Kind Of Blue (LP, 180g)', 'Miles Davis – Kind of Blue', 'Miles Davis - Bitches Brew', 'Miles Davis - Kind Of Blue 2LP'];
const docs = titles.map((title, i) => ({ title, url: `https://s${i}.example/p`, price: 1000 + i, currency: 'EUR', available: true, image: 'https://x.example/a.jpg', shop: { id: `s${i}`, name: `S${i}`, country: 'DE' } }));
const client = (words = docs) => ({
  match: async (q) => words.flatMap((d, i) => (q.toLowerCase().split(' ').every((w) => d.title.toLowerCase().includes(w)) ? [i] : [])),
  rows: async (ids) => ids.map((i) => [0, words[i].title]),
  rank: async (ids) => ids,
  records: async (ids) => ids.map((i) => words[i]),
});

test('findRecord gathers every copy of a record, however shops write it', async () => {
  const g = await findRecord(client(), 'miles davis kind of blue', releaseKey(titles[1]));
  assert.deepEqual(g.offers.map((o) => o.shop.id).sort(), ['s0', 's1', 's3']);
  assert.equal((await findRecord(client(), 'miles davis kind of blue')).offers.length, 3, 'without a key: the first record found');
});

test('findRecord is null when no shop has the record', async () => {
  assert.equal(await findRecord(client(), 'nothing here', 'abc'), null);
  assert.equal(await findRecord(client(), 'miles davis', 'ffffffffffff'), null, 'another record is not shown in its place');
});

test('moreBy lists the other records of the artist', async () => {
  const c = client();
  const g = await findRecord(c, 'miles davis kind of blue', releaseKey(titles[1]));
  assert.deepEqual((await moreBy(c, 'miles davis', g, 12)).map((x) => x.title), ['Miles Davis - Bitches Brew']);
});

test('recordHref names the record by its words and key', () => {
  assert.equal(recordHref('/record/', { title: titles[0], key: 'k' }), '/record/?q=miles+davis+kind+of+blue&r=k');
  assert.equal(recordHref('/fr/record/', { query: 'a b' }), '/fr/record/?q=a+b');
});
