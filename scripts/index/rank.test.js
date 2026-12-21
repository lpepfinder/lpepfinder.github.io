import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickWindow, rankAlbums } from '../../src/lib/search/rank.js';
import { albumKey } from '../../src/lib/search/edition.js';
import { detectFormat } from '../../src/lib/search/format.js';
import { normalize } from '../lib/text.js';

test('pickWindow takes the densest chunks first', () => {
  // chunk 0: 1 id, chunk 5: 3 ids, chunk 9: 2 ids (10 docs per chunk)
  const ids = [3, 50, 51, 52, 90, 91];
  assert.deepEqual(pickWindow(ids, 10, { min: 3, maxChunks: 1 }), [50, 51, 52]);
  assert.deepEqual(pickWindow(ids, 10, { min: 4, maxChunks: 1 }), [50, 51, 52, 90, 91]);
  assert.deepEqual(pickWindow(ids, 10, { min: 1, maxIds: 200, maxChunks: 9 }), ids);
});

const rank = (docs, q) => rankAlbums(docs, normalize(q), normalize, albumKey);

test('rankAlbums: one album after the other, the one in the most shops first, titles that start with the query on top', () => {
  const docs = [
    { id: 1, shop: 0, title: 'A tribute to Miles Davis' },
    { id: 2, shop: 0, title: 'Miles Davis – Bitches Brew' },
    { id: 3, shop: 0, title: 'Davis, Miles – Kind of Blue [Vinyl]' },
    { id: 4, shop: 1, title: 'Miles Davis – Kind of Blue (LP)' },
    { id: 5, shop: 1, title: 'Miles Davis – Tutu' },
  ];
  assert.deepEqual(rank(docs, 'miles davis'), [3, 4, 2, 5, 1]);
});

test('rankAlbums puts sold-out records after every record in stock', () => {
  const docs = [
    { id: 1, shop: 0, title: 'Kraftwerk – Autobahn', soldOut: true },
    { id: 2, shop: 1, title: 'Neu! – Neu!' },
    { id: 3, shop: 1, title: 'Kraftwerk – Computerwelt' },
  ];
  assert.deepEqual(rank(docs, 'kraftwerk'), [3, 2, 1]);
});

test('rankAlbums ranks the exact phrase above words in any order', () => {
  const docs = [
    { id: 1, shop: 'a', title: 'Blue Kind of Nights' },
    { id: 2, shop: 'b', title: 'Miles Davis - Kind of Blue' },
  ];
  assert.deepEqual(rank(docs, 'kind of blue'), [2, 1]);
});

test('detectFormat reads common title conventions', () => {
  assert.equal(detectFormat('Aphex Twin – Selected Ambient Works Volume II [3xCD]').format, 'cd');
  assert.equal(detectFormat('Phil Collins – Testify [2xLP]').format, '2lp');
  assert.equal(detectFormat('Riversun – I See You [LP]').format, 'lp');
  assert.equal(detectFormat('Burial – Untrue 12"').format, '12');
  assert.equal(detectFormat('Prince – Kiss (7 inch)').format, '7');
  assert.equal(detectFormat('Sun Ra – Lanquidity (cassette)').format, 'mc');
  assert.equal(detectFormat('Kraftwerk – Autobahn').format, null);
  assert.equal(detectFormat('Can – Tago Mago (LP, used)').used, true);
  assert.equal(detectFormat('Can – Tago Mago (LP)').used, false);
});
