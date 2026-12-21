import config from '../data/config.json' with { type: 'json' };
import { test, expect, search } from './fixtures.js';
import { wantsFromSite, discogsPage, startWantlist } from './wants.js';
import en from '../data/i18n/en.json' with { type: 'json' };

/** Google's script is mocked: it counts its loads and the units it is asked to fill. */
const GOOGLE = /pagead2\.googlesyndication\.com/;
const slots = config.ads.slots;
test.skip(!config.ads.enabled, 'ads are off');

test.beforeEach(async ({ page }) => {
  page.adLoads = 0;
  await page.route(GOOGLE, (route) => { page.adLoads++; return route.fulfill({ contentType: 'text/javascript', body: '' }); });
});
const touch = (page) => page.mouse.wheel(0, 50);

for (const path of ['/settings/', '/me/', '/status/', '/404.html']) {
  test(`no ads on a page without content: ${path}`, async ({ page }) => {
    await page.goto(path);
    await touch(page);
    await page.waitForTimeout(config.ads.delayMs + 500);
    expect(page.adLoads).toBe(0);
  });
}

test('a search with results starts the ads, once', async ({ page }) => {
  await page.goto('/');
  await search(page, 'jazz');
  await touch(page);
  await expect.poll(() => page.adLoads).toBe(1);
  await search(page, 'blue');
  await touch(page);
  expect(page.adLoads).toBe(1);
});

test('the ad row keeps its place, and its ad, through searches', async ({ page }) => {
  test.skip(!slots.list, 'no list unit yet');
  await page.goto('/');
  await search(page, 'jazz');
  const place = () => page.locator('vf-results ol').evaluate((ol) => [...ol.children].findIndex((li) => li.querySelector('vf-ad')));
  expect(await place()).toBe(config.ads.listAfter);
  await page.locator('vf-results vf-ad').first().scrollIntoViewIfNeeded();
  await expect(page.locator('vf-results li:first-child ~ li vf-ad ins').first()).toBeAttached();
  await page.locator('vf-results ins').first().evaluate((ins) => { window.__ins = ins; });
  await search(page, 'blue');
  expect(await place()).toBe(config.ads.listAfter);
  expect(await page.locator('vf-results ins').first().evaluate((ins) => ins === window.__ins)).toBe(true);
});

test('more ads as more records load, at a regular distance; a new search starts over', async ({ page }) => {
  test.skip(!slots.list, 'no list unit yet');
  await page.goto('/');
  await search(page, 'jazz');
  await expect(page.locator('vf-search')).toHaveAttribute('status', 'done');
  const { listAfter, listEvery, listMax } = config.ads;
  const state = () => page.locator('vf-results ol').evaluate((ol) => {
    let rows = 0;
    const at = [];
    for (const li of ol.children) if (li.querySelector('vf-ad')) { if (!li.hidden) at.push(rows); } else rows++;
    return { rows, at };
  });
  const expected = (rows) => Array.from({ length: listMax }, (_, k) => listAfter + k * listEvery).filter((n) => n < rows);
  const first = await state();
  expect(first.at).toEqual(expected(first.rows));
  await page.locator('vf-results button[name="more"]').click();
  await expect.poll(async () => (await state()).rows).toBeGreaterThan(first.rows);
  await expect.poll(async () => { const s = await state(); return s.at.length === expected(s.rows).length; }).toBe(true);
  const second = await state();
  expect(second.at).toEqual(expected(second.rows));
  await search(page, 'kraftwerk autobahn');
  await expect.poll(async () => { const s = await state(); return JSON.stringify(s.at) === JSON.stringify(expected(s.rows)); }).toBe(true);
});

test('each page reached by client-side navigation asks for its own ad', async ({ page }) => {
  test.skip(!slots.end, 'no end unit yet');
  await page.goto('/shops/gb/london/');
  await page.locator('vf-ad').last().scrollIntoViewIfNeeded();
  await expect(page.locator('vf-ad ins')).toHaveCount(1);
  await page.locator('main nav a[href="/shops/gb/"]').first().click();
  await expect(page).toHaveURL(/\/shops\/gb\/$/);
  await expect(page.locator('vf-ad ins')).toHaveCount(0);
  await page.locator('vf-ad').last().scrollIntoViewIfNeeded();
  await expect(page.locator('vf-ad ins')).toHaveCount(1);
  expect(page.adLoads).toBe(1);
  expect(await page.evaluate(() => window.adsbygoogle.length)).toBe(2);
});

test('a record\'s detail has an ad after its shops, only once a record is shown', async ({ page }) => {
  test.skip(!slots.detail, 'no detail unit yet');
  await page.goto('/?q=radiohead');
  await page.locator('vf-results ol vf-release > a').first().click();
  const detail = page.locator('vf-detail[status="ready"]');
  await detail.waitFor();
  const ad = page.locator('vf-detail-pane > vf-ad');
  await ad.scrollIntoViewIfNeeded();
  await expect(ad.locator('ins')).toBeAttached();
  // apart from the links that leave for a shop
  const gap = await page.evaluate(() => {
    const box = (s) => document.querySelector(s).getBoundingClientRect();
    return box('vf-detail-pane > vf-ad').top - Math.max(...[...document.querySelectorAll('vf-detail vf-offer')].map((o) => o.getBoundingClientRect().bottom));
  });
  expect(gap).toBeGreaterThan(24);
});

test('Me: ads among the records in stock of a list, none on an empty one', async ({ page }) => {
  test.skip(!slots.list, 'no list unit yet');
  const count = config.ads.listAfter + 4;
  await page.route('https://api.discogs.com/**', (route) => route.fulfill({ json: discogsPage(wantsFromSite(count)) }));
  await page.goto('/me/');
  await expect(page.locator('vf-ad:visible')).toHaveCount(0);
  const start = await startWantlist(page, 'e2e-ads');
  await expect(start).toHaveAttribute('status', 'done');
  await page.keyboard.press('Escape');
  await expect(page.locator('vf-watch-page')).toHaveAttribute('status', 'done');
  const ships = page.locator('vf-watch-filters input[name="ships"]');
  if (await ships.isChecked()) await page.locator('vf-watch-filters label', { hasText: en.watchPage.filterShips }).click();
  await page.locator('vf-watch-filters select[name="sort"]').selectOption('title');
  const place = () => page.locator('vf-watch-hits section[name="rest"] ol').evaluate((ol) => [...ol.children].findIndex((li) => li.querySelector('vf-ad') && !li.hidden));
  await expect.poll(place).toBe(config.ads.listAfter);
});

test('home: one ad, among its records', async ({ page }) => {
  await page.goto('/');
  test.skip(!slots.end || !await page.locator('#home-popular').count(), 'no unit, or an index without popular records');
  const ad = page.locator('main > vf-ad');
  await ad.scrollIntoViewIfNeeded();
  await touch(page);
  await expect(ad.locator('ins')).toBeAttached();
  await search(page, 'jazz');
  await expect(ad).toBeHidden();
});

test('record page: one ad, after the shops that have the record', async ({ page }) => {
  await page.goto('/record/?q=miles+davis+kind+of+blue');
  await expect(page.locator('vf-record-page')).toHaveAttribute('status', 'ready');
  const ad = page.locator(`vf-record-page vf-ad[slot-id="${slots.detail}"]`);
  await expect(ad).toHaveCount(1);
  await ad.scrollIntoViewIfNeeded();
  await touch(page);
  await expect(ad.locator('ins')).toBeAttached();
});

/** Every layout shift not caused by a tap, added up as the browser scores it (web.dev/cls: over 0.1 is noticeable). */
const watchShifts = (page) => page.addInitScript(() => {
  window.__shift = 0;
  new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shift += e.value; }).observe({ type: 'layout-shift', buffered: true });
});
const shift = (page) => page.evaluate(() => window.__shift);

test('a search opened from a link draws its list in one go: nothing moves', async ({ page }) => {
  await watchShifts(page);
  // the links to an artist's page above the list come late
  await page.route('**/search/artists.json', async (route) => { await new Promise((r) => setTimeout(r, 700)); await route.continue(); });
  await page.goto('/?q=radiohead');
  await expect(page.locator('vf-search')).toHaveAttribute('status', 'done', { timeout: 30_000 });
  await page.waitForTimeout(300);
  expect(await shift(page)).toBeLessThan(0.05);
});

for (const answer of ['filled', 'unfilled', 'blocked']) {
  test(`an ad ${answer} while on screen moves nothing; without an ad its room goes once off screen`, async ({ page }) => {
    test.skip(!slots.end, 'no end unit yet');
    await page.route(GOOGLE, (route) => (answer === 'blocked' ? route.abort() : route.fulfill({ contentType: 'text/javascript', body: `setInterval(() => { for (const ins of document.querySelectorAll('ins:not([data-ad-status])')) ins.dataset.adStatus = '${answer}'; }, 100);` })));
    await watchShifts(page);
    await page.goto('/shops/gb/london/');
    const ad = page.locator('vf-ad').last();
    await ad.evaluate((a) => a.scrollIntoView({ block: 'center' }));
    const height = await ad.evaluate((a) => a.offsetHeight);
    if (answer === 'blocked') await expect(ad).toHaveAttribute('status', 'empty', { timeout: 10_000 });
    else await expect(ad.locator('ins')).toHaveAttribute('data-ad-status', answer, { timeout: 10_000 });
    await page.waitForTimeout(200);
    expect(await ad.evaluate((a) => a.offsetHeight)).toBe(height);
    expect(await shift(page)).toBeLessThan(0.01);
    await page.evaluate(() => scrollTo(0, 0));
    if (answer === 'filled') return;
    await page.evaluate(() => { document.querySelector('main').style.paddingBlockStart = '200vh'; });
    await expect(ad).toHaveAttribute('status', 'gone');
    await expect(ad).toBeHidden();
  });
}
