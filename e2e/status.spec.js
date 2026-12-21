import fs from 'node:fs';
import path from 'node:path';
import { test, expect, mark, marked } from './fixtures.js';
import en from '../data/i18n/en.json' with { type: 'json' };
import { filterShops, sortShops, unpack } from '../src/lib/status-shops.js';

const file = path.resolve(import.meta.dirname, '../dist/status/shops.json');
const shops = JSON.parse(fs.readFileSync(file, 'utf8')).shops.map(unpack);
const count = (n) => (n === 1 ? en.statusPage.count.one : en.statusPage.count.other.replace('{count}', new Intl.NumberFormat('en').format(n)));
const rows = 'vf-status-shops li';

test('find a shop by name, open its page, and Back returns to the same view', async ({ page }) => {
  await page.goto('/status/');
  await expect(page.locator('vf-status-shops output')).toHaveText(count(shops.length));
  const shop = shops.find((s) => s.page && s.records && filterShops(shops, { q: s.name }).length === 1);
  await page.getByLabel(en.statusPage.find).fill(shop.name);
  await expect(page.locator('vf-status-shops output')).toHaveText(count(1));
  await page.locator(`${rows} a`).click();
  await expect(page).toHaveURL(new RegExp(`/shop/${shop.id}/$`));
  await page.goBack();
  await expect(page.getByLabel(en.statusPage.find)).toHaveValue(shop.name);
  await expect(page.locator(rows)).toHaveCount(1);
});

test('filters and order combine, are kept in the address, and clear', async ({ page }) => {
  const { country } = shops.find((s) => s.state === 'dead' && s.country);
  await page.goto('/status/');
  await page.locator('vf-status-shops select[name="country"]').selectOption(country);
  await page.locator('vf-status-shops select[name="state"]').selectOption('dead');
  await page.locator('vf-status-shops select[name="sort"]').selectOption('name');
  const found = sortShops(filterShops(shops, { country, state: 'dead' }), 'name', 'en');
  await expect(page.locator('vf-status-shops output')).toHaveText(count(found.length));
  await expect(page.locator(`${rows} strong`).first()).toHaveText(found[0].name);
  // a dead shop says why in words
  await expect(page.locator(`${rows} vf-status`).first()).toHaveText(en.statusReason[found[0].reason]);
  await expect(page).toHaveURL(new RegExp(`country=${country}&state=dead&sort=name`));
  await page.reload();
  await expect(page.locator('vf-status-shops output')).toHaveText(count(found.length));
  await page.getByRole('button', { name: en.statusPage.reset }).click();
  await expect(page).toHaveURL(/\/status\/$/);
  await expect(page.locator('vf-status-shops output')).toHaveText(count(shops.length));
});

test('a breakdown row shows the shops it counts, in place; Back undoes it', async ({ page }) => {
  await page.goto('/status/');
  await mark(page);
  const row = page.locator('vf-status-breakdowns a[href="/status/?state=blocked#shops"]');
  const n = Number(await row.locator('data').getAttribute('value'));
  await row.click();
  await expect(page.locator('vf-status-shops output')).toHaveText(count(n));
  await expect(page.locator('vf-status-shops h2')).toBeFocused();
  await expect(page.locator('vf-status-shops h2')).toBeInViewport();
  await page.goBack();
  await expect(page.locator('vf-status-shops output')).toHaveText(count(shops.length));
  expect(await marked(page)).toBe(true);
});

test('every breakdown link counts what it shows', async ({ page }) => {
  await page.goto('/status/');
  const links = await page.locator('vf-status-breakdowns li a[href^="/status/?"]').evaluateAll((all) => all.map((a) => [a.getAttribute('href'), Number(a.querySelector('data').value)]));
  expect(links.length).toBeGreaterThan(0);
  for (const [href, n] of links) expect(filterShops(shops, Object.fromEntries(new URL(href, 'http://x').searchParams)).length, href).toBe(n);
});

test('show more adds a page and moves the focus to its first shop', async ({ page }) => {
  await page.goto('/status/');
  const size = await page.locator(rows).count();
  await page.getByRole('button', { name: en.statusPage.more }).click();
  await expect(page.locator(rows)).toHaveCount(2 * size);
  await expect(page.locator(rows).nth(size).locator('a')).toBeFocused();
  // no shop twice
  const names = await page.locator(`${rows} a`).evaluateAll((a) => a.map((x) => x.href));
  expect(new Set(names).size).toBe(names.length);
});

test('nothing found and a list that does not load say so', async ({ page }) => {
  await page.route('**/status/shops.json', (route) => route.abort());
  await page.goto('/status/?q=zzzzqq');
  await expect(page.locator('vf-status-shops output')).toHaveText(en.statusPage.error);
  await page.unroute('**/status/shops.json');
  await page.getByLabel(en.statusPage.find).fill('zzzzqqq');
  await expect(page.locator('vf-status-shops output')).toHaveText(en.statusPage.none);
  await expect(page.locator(rows)).toHaveCount(0);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the first shops, the breakdowns and a way to every shop are there', async ({ page }) => {
    await page.goto('/status/');
    await expect(page.locator(`${rows} a`).first()).toBeVisible();
    await expect(page.locator('vf-status-shops form')).toBeHidden();
    await expect(page.locator('vf-status-shops noscript a[href="/shops/"]')).toBeVisible();
    await expect(page.locator('vf-status-breakdowns a[href^="/shops/"]').first()).toBeVisible();
  });
});
