import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenize } from '../../src/lib/search/tokenize.js';

test('catalog numbers match with or without a dash or space', () => {
  for (const q of ['UR-001', 'UR 001', 'ur001']) assert.ok(tokenize(q).includes('ur001'), q);
  assert.ok(tokenize('Axis AX-001').includes('ax001'));
});

test('label names keep "records"', () => {
  assert.deepEqual(tokenize('Axis Records'), ['axis', 'records']);
});

test('initials written with signs are one word, in titles and in searches', () => {
  assert.deepEqual(tokenize('C/FE', { query: true }), ['cfe']);
  assert.ok(tokenize('C/FE – Approaching The Gaz Giant').includes('cfe'));
  for (const q of ['R.E.M.', 'REM', 'r.e.m']) assert.deepEqual(tokenize(q, { query: true }), ['rem'], q);
  assert.ok(tokenize('R.E.M. - Murmur').includes('rem'));
  assert.deepEqual(tokenize('N.W.A straight', { query: true }), ['nwa', 'straight']);
  assert.deepEqual(tokenize('a-ha', { query: true }), ['aha']);
  assert.deepEqual(tokenize('AC/DC', { query: true }), ['ac', 'dc'], 'no single letter: two words, as before');
  assert.deepEqual(tokenize('Jay-Z', { query: true }), ['jay']);
});
