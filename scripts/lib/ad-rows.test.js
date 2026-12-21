import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adAt, adsBefore } from '../../src/lib/ad-rows.js';
import { config } from './config.js';

test('ads in a list: after the first rows, then at a regular distance, up to the limit', () => {
  const { listAfter, listEvery, listMax } = config.ads;
  const at = Array.from({ length: 1000 }, (_, i) => i).filter(adAt);
  assert.deepEqual(at, Array.from({ length: listMax }, (_, k) => listAfter + k * listEvery));
  assert.equal(adsBefore(listAfter - 1), 0);
  assert.equal(adsBefore(999), listMax);
});
