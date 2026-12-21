import test from 'node:test';
import assert from 'node:assert/strict';
import { servedCurrency } from './shopify.js';

test('served currency: from the home page, with the market cookie; null when the page says nothing usable', async () => {
  const calls = [];
  const page = (html) => async (url, opts) => { calls.push([url, opts.headers?.cookie]); return { ok: true, text: async () => html }; };
  assert.equal(await servedCurrency('https://shop.jp', 'JP', page('<script>Shopify.currency = {"active":"USD","rate":"0.0067"};</script>')), 'USD');
  assert.deepEqual(calls, [['https://shop.jp/', 'localization=JP']]);
  assert.equal(await servedCurrency('https://shop.jp', 'JP', async () => ({ ok: false, status: 429 })), null);
  assert.equal(await servedCurrency('https://shop.jp', 'JP', page('Shopify.currency = {"active":"yen"}')), null);
  assert.equal(await servedCurrency('https://shop.jp', 'JP', page('<p>One moment…</p>')), null);
});
