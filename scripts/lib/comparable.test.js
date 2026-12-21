import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comparable, UNKNOWN } from '../../src/lib/comparable.js';

test('comparable: euro cents; no known rate sorts after every known price, no price last', () => {
  const rates = { EUR: 1, GBP: 0.8 };
  assert.equal(comparable(800, 'GBP', rates), 1000);
  assert.ok(comparable(100, 'GEL', rates) >= UNKNOWN);
  assert.ok(comparable(100, 'GEL', rates) > comparable(99999, 'GBP', rates));
  assert.equal(comparable(null, 'GBP', rates), Infinity);
  assert.equal(comparable(100, 'GEL', {}), 100, 'without rates, raw cents');
});
