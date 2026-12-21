import { test } from 'node:test';
import assert from 'node:assert/strict';
import { popularRecords } from './popular.js';

const image = '//cdn.shopify.com/x.jpg';
const doc = (shop, title, price = 2000, more = {}) => ({ shop, title, price, currency: 'EUR', path: `/p/${shop}`, image, available: true, ...more });

test('popularRecords: most shops first, one record per artist, vinyl with a cover, cheapest price', () => {
  const docs = [
    doc('a', 'Miles Davis – Kind of Blue (LP)'), doc('b', 'Davis, Miles – Kind of Blue [Vinyl]', 1500), doc('c', 'Miles Davis – Kind of Blue LP', 100, { available: false }),
    doc('a', 'Miles Davis – Tutu (LP)'),
    doc('a', 'Sade – Diamond Life LP'), doc('b', 'Sade – Diamond Life (LP)'), doc('c', 'Sade – Diamond Life [LP]', 900),
    doc('a', 'Metallica – Black Album Patch'),
    doc('a', 'Can – Tago Mago LP', 1000, { image: null }),
  ];
  const out = popularRecords({ docs, shops: new Map(), rates: { EUR: 1 }, max: 10 });
  assert.deepEqual(out.map((r) => [r.artist, r.title.slice(0, 12), r.shops, r.price]), [['Sade', 'Diamond Life', 3, 900], ['Miles Davis', 'Kind of Blue', 2, 1500]]);
  assert.ok(out.every((r) => r.key && r.query && r.images.length));
});
