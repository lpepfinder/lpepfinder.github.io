import { test } from 'node:test';
import assert from 'node:assert/strict';
import { albumKey } from '../../src/lib/search/edition.js';
import { addToGroups } from '../../src/lib/search/group.js';
import { releaseKey } from '../../src/lib/search/release-key.js';

const same = (...titles) => assert.equal(new Set(titles.map(albumKey)).size, 1, titles.join(' | '));
const differ = (a, b) => assert.notEqual(albumKey(a), albumKey(b), `${a} | ${b}`);

test('album key: the same record, however a shop writes its title', () => {
  same('Radiohead – A Moon Shaped Pool', 'RADIOHEAD A Moon Shaped Pool – 180G Vinyl 2LP - Album', 'Radiohead ‎– A Moon Shaped Pool 2 × Vinyle, LP, Album 180g',
    'RADIOHEAD – A MOON SHAPED POOL – 2xLP / 180-GRAM / WHITE VINYL (GATEFOLD)', 'Radiohead – A Moon Shaped Pool CD NEW', 'CD - Radiohead - A Moon Shaped Pool');
  same('Miles Davis – Kind Of Blue', 'DAVIS, MILES – KIND OF BLUE – 180-GRAM / COLOR VINYL', 'Kind Of Blue - Davis, Miles', 'Miles Davis – Kind Of Blue (180 Gram Vinyl, Deluxe Gatefold Edition) [Import] (L');
  same('Aphex Twin – Cheetah EP', 'Aphex Twin – Cheetah - new vinyl', 'Aphex Twin – Cheetah 12-inch EP');
});

test('album key: other records stay apart', () => {
  differ('Joni Mitchell – Blue', 'Joni Mitchell – Clouds');
  differ('DJ Slugo - Longevity 2 - New 12" EP Record 2026', 'DJ Slugo - Longevity - New LP Record 2025');
  differ('Led Zeppelin – 2 Remastered', 'Led Zeppelin – Led Zeppelin');
  differ('Queen – Greatest Hits LP Vol. 2', 'Queen – Greatest Hits LP');
  differ('Weezer – Weezer Blue Album', 'Weezer – Weezer Green Album');
  assert.equal(albumKey('LP'), null);
});

test('grouped by album, the watch key is the most common release key, and every one is known', () => {
  const groups = new Map();
  const titles = ['Radiohead – Kid A 2 x Vinyle, LP, Album', 'Radiohead – Kid A', 'RADIOHEAD - KID A (LP)'];
  addToGroups(groups, titles.map((title, i) => ({ title, url: `https://s/${i}`, shop: { id: `s${i}` } })), { by: albumKey });
  const [g, ...others] = groups.values();
  assert.equal(others.length, 0);
  assert.equal(g.watchKey, releaseKey('Radiohead – Kid A'));
  assert.ok(g.keys.has(releaseKey(titles[0])));
});
