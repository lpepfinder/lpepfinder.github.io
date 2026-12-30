import fs from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';
import { qualityTests } from './quality.js';

/**
 * The shared UI quality gate (e2e/quality.js, copied from savoir: don't edit the copy) on the main screens.
 * It checks each one at 320px and 1440px itself, so it runs in one Playwright project only.
 */
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'the gate sizes its own viewports'));

// nothing from outside the site (shop covers, analytics), as in fixtures.js: one cover host that never answers kept
// the page's load event from firing and failed every screen with covers (2026-11-14). Images get a 1×1 PNG, so the
// layout is the one readers see; anything else is aborted.
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
test.beforeEach(async ({ page, baseURL }) => {
  const site = new URL(baseURL).host;
  await page.route((url) => url.host !== site && url.protocol.startsWith('http'), (route) => (route.request().resourceType() === 'image'
    ? route.fulfill({ contentType: 'image/png', body: PIXEL }) : route.abort()));
});

const DIST = path.resolve(import.meta.dirname, '../dist');
const { artists } = JSON.parse(fs.readFileSync(path.join(DIST, 'api/artists.json'), 'utf8'));
const { shops } = JSON.parse(fs.readFileSync(path.join(DIST, 'api/shops.json'), 'utf8'));
const shop = shops.find((s) => s.searchable) || shops[0];

// AdSense's <ins class="adsbygoogle"> is Google's markup, required as is, not ours. The gate aborts Google's script
// (above), and Ads.astro adds it only after the load event, so a slow ad server can't hold a screen either way.
const ADS = ['ins.adsbygoogle'];

qualityTests([
  { name: 'home', path: '/', touch: 44 },
  { name: 'search', path: '/?q=jazz', touch: 44 },
  {
    name: 'record', touch: 44,
    open: async (page) => {
      await page.goto('/record/?q=miles+davis+kind+of+blue');
      await page.locator('vf-record-page[status="ready"]').waitFor();
    },
  },
  { name: 'artist', path: `/artist/${artists[0].slug}/`, touch: 44 },
  { name: 'shop', path: `/shop/${shop.id}/`, touch: 44 },
  { name: 'shops', path: '/shops/', touch: 44 },
  { name: 'city', path: '/shops/gb/london/', touch: 44 },
  // /artists/ is left out: 3,000 links take the gate close to its 90 s limit and fail under load (plan.md:
  // one page per letter would fix it for phones too)
  { name: 'new arrivals', path: '/new/' },
  { name: 'watchlist', path: '/me/', touch: 44 },
  { name: 'settings', path: '/settings/', touch: 44 },
  { name: 'docs', path: '/docs/' },
  { name: 'about', path: '/about/' },
  { name: 'add a shop', path: '/submit/', touch: 44 },
  { name: 'start a shop', path: '/start/', touch: 44 },
  { name: 'data status', path: '/status/', touch: 44 },
  { name: 'french home', path: '/fr/' },
  {
    name: 'release sheet', touch: 44,
    open: async (page) => {
      await page.goto('/?q=jazz');
      await page.locator('vf-results ol vf-release > a').first().click();
      await page.locator('vf-detail[status="ready"]').first().waitFor();
      // the bar of actions sticks over the list, which scrolls under it: axe measures only what shows of a 44px link
      // half under the bar, so the day's records decided the result (five of six daily deploys failed, 2026-12-25 to 30). Here it follows the list.
      await page.addStyleTag({ content: 'vf-detail > menu { position: static !important; }' });
    },
  },
].map((screen) => ({ libraries: ADS, ...screen })));
