import { test, expect, search } from './fixtures.js';

test('home: a record on the shelf opens its own page, with its shops and more by the artist; Back returns home', async ({ page }) => {
  await page.goto('/');
  const card = page.locator('section[aria-labelledby="home-popular"] vf-dig-card > a').first();
  test.skip(!await card.count(), 'an index without popular records');
  const title = await card.locator('vf-title').innerText();
  await card.click();
  await expect(page).toHaveURL(/\/record\/\?q=/);
  await expect(page.locator('vf-record-page')).toHaveAttribute('status', 'ready');
  await expect(page.locator('main h1#detail-title')).toContainText(title.split(' ')[0], { ignoreCase: true });
  await expect(page).toHaveTitle(new RegExp(title.split(' ')[0].replace(/\W/g, '.'), 'i'));
  expect(await page.locator('vf-detail vf-offer').count()).toBeGreaterThan(1);
  await expect(page.locator('section[aria-labelledby="record-more"] vf-dig-card').first()).toBeVisible();
  await page.goBack();
  await expect(card).toBeVisible();
});

test('record page: the link shared from a search opens the same record', async ({ page, context }) => {
  await page.goto('/');
  await search(page, 'jazz');
  await page.locator('vf-results ol vf-release > a').first().click();
  const detail = page.locator('vf-results vf-detail[status="ready"]');
  const title = await detail.locator('#detail-title').innerText();
  // the link is taken from the clipboard, or from the share sheet on a phone
  await page.evaluate(() => {
    const keep = (url) => { window.shared = url; return Promise.resolve(); };
    Object.defineProperty(navigator, 'share', { configurable: true, value: ({ url }) => keep(url) });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: keep } });
  });
  await detail.locator('button[name="share"]').click();
  await expect.poll(() => page.evaluate(() => window.shared)).toContain('/record/?q=');
  const url = new URL(await page.evaluate(() => window.shared));
  const other = await context.newPage();
  await other.goto(url.pathname + url.search);
  await expect(other.locator('vf-record-page')).toHaveAttribute('status', 'ready');
  await expect(other.locator('#detail-title')).toHaveText(title);
});

test('record page: a record no shop has says so, and offers the search', async ({ page }) => {
  await page.goto('/record/?q=zzqx+nothing&r=ffffffffffff');
  await expect(page.locator('vf-record-page')).toHaveAttribute('status', 'missing');
  await expect(page.locator('vf-record-page vf-empty a')).toHaveAttribute('href', '/?q=zzqx+nothing');
  await expect(page.locator('vf-ad ins')).toHaveCount(0);
});
