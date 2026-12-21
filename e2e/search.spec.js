import { test, expect, mark, marked, search, isPhone } from './fixtures.js';

/** A word found in any catalog of records. */
const QUERY = 'jazz';

test('search, open a record, Back closes it and keeps the results', async ({ page }, testInfo) => {
  await page.goto('/');
  await mark(page);
  await search(page, QUERY);
  await expect(page).toHaveURL(/[?&]q=jazz/);
  const rows = page.locator('vf-results ol vf-release');
  const count = await rows.count();

  const first = page.locator('vf-results ol vf-release > a').first();
  await first.click();
  await expect(page).toHaveURL(/[?&]r=[0-9a-f]+/);
  const sheet = page.locator('vf-sheet[name="release"]');
  await expect(sheet).toHaveAttribute('open');
  await expect(sheet.locator('vf-detail')).toHaveAttribute('status', 'ready');
  await expect(sheet.locator('vf-detail h2')).toBeVisible();
  await expect(rows.first()).toHaveAttribute('aria-current', 'true');

  await page.goBack();
  await expect(page).not.toHaveURL(/[?&]r=/);
  await expect(page).toHaveURL(/[?&]q=jazz/);
  await expect(page.locator('vf-results ol vf-release[aria-current]')).toHaveCount(0);
  // a phone closes the sheet; the desktop pane stays docked, back to previewing the first result
  if (isPhone(testInfo)) await expect(sheet).not.toHaveAttribute('open');
  else await expect(sheet).toHaveAttribute('docked');
  await expect(page.locator('vf-results')).toHaveAttribute('status', 'done');
  await expect(rows).toHaveCount(count);
  expect(await marked(page), 'Back reloaded the page').toBe(true);
});

test('a country named in the search links to its page, in the reader language or in English', async ({ page }) => {
  await page.goto('/fr/');
  await search(page, 'germany');
  const link = page.locator('vf-places a[href="/fr/shops/de/"]');
  await expect(link).toBeVisible();
  await expect(link).toContainText('Allemagne');
  await link.click();
  await expect(page).toHaveURL(/\/fr\/shops\/de\/$/);
});

test('a city named in the search, in a local spelling, links to its page in the reader language', async ({ page }) => {
  await page.goto('/de/');
  await search(page, 'wien');
  const link = page.locator('vf-places a[href="/de/shops/at/vienna/"]');
  await expect(link).toBeVisible();
  await expect(link).toContainText('Wien');
});

test('an artist named in the search links to the artist page', async ({ page }) => {
  await page.goto('/');
  await search(page, 'pink floyd');
  await expect(page.locator('vf-places a[href="/artist/pink-floyd/"]')).toBeVisible();
});

test('a page of results holds a page of releases, and Show more adds another: no batch of copies is skipped', async ({ page }) => {
  await page.goto('/');
  await search(page, 'jazz');
  const settled = () => expect(page.locator('vf-search')).toHaveAttribute('status', 'done');
  await settled();
  const per = Number(await page.locator('vf-search').getAttribute('releases-per-page')) || 24;
  const rows = page.locator('vf-results ol vf-release');
  expect(await rows.count()).toBeGreaterThanOrEqual(per);
  const before = await rows.count();
  await page.locator('vf-results button[name="more"]').click();
  await expect.poll(() => rows.count()).toBeGreaterThanOrEqual(before + per);
});

test('an artist search shows different albums, one row each', async ({ page }) => {
  await page.goto('/');
  await search(page, 'radiohead');
  await expect(page.locator('vf-search')).toHaveAttribute('status', 'done');
  const titles = (await page.locator('vf-results ol vf-release vf-title').allInnerTexts()).slice(0, 8).map((x) => x.toLowerCase().trim());
  expect(new Set(titles).size, titles.join(' | ')).toBe(titles.length);
  // the best stocked albums change from day to day: most of the known ones are there
  const known = ['ok computer', 'in rainbows', 'kid a', 'bends', 'pablo honey', 'hail to the thief', 'amnesiac', 'moon shaped pool', 'king of limbs'];
  expect(known.filter((album) => titles.some((x) => x.includes(album))).length, titles.join(' | ')).toBeGreaterThanOrEqual(4);
});

test('a row says how many shops have the record, not cut off by its formats', async ({ page }) => {
  for (const q of ['radiohead', 'jazz', 'miles davis']) {
    await page.goto('/');
    await search(page, q);
    const cut = await page.locator('vf-results ol vf-release vf-meta').evaluateAll((all) => all.filter((m) => {
      // a single copy names its shop, and a long name may end in "…"
      if (m.closest('vf-release').getAttribute('offers') === '1') return false;
      const first = m.querySelector('span');
      return first.getBoundingClientRect().left < m.getBoundingClientRect().left - 1 || first.scrollWidth > first.clientWidth;
    }).length);
    expect(cut, q).toBe(0);
  }
});
