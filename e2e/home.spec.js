import { test, expect } from './fixtures.js';

test('home: a record on the shelf opens with its shops; Back returns home', async ({ page }) => {
  await page.goto('/');
  const card = page.locator('section[aria-labelledby="home-popular"] vf-dig-card > a').first();
  test.skip(!await card.count(), 'an index without popular records');
  const title = await card.locator('vf-title').innerText();
  await card.click();
  await expect(page.locator('vf-detail[status="ready"]')).toBeVisible();
  await expect(page.locator('#detail-title')).toContainText(title.split(' ')[0], { ignoreCase: true });
  expect(await page.locator('vf-detail vf-offer').count()).toBeGreaterThan(1);
  await page.goBack();
  await expect(card).toBeVisible();
});
