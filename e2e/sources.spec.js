import { test, expect } from './fixtures.js';
import { wantsFromSite, discogsPage, startWantlist } from './wants.js';
import en from '../data/i18n/en.json' with { type: 'json' };

const USER = 'e2e-sources';
const wants = wantsFromSite();

test('sources: a wantlist that changed on Discogs offers Resync, which brings it up to date', async ({ page }) => {
  // Discogs: the full list, but the one-record page that gives the count says 3 more
  let extra = 0;
  await page.route('https://api.discogs.com/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== `/users/${USER}/wants`) return route.fulfill({ status: 404, json: {} });
    const body = discogsPage(wants);
    if (url.searchParams.get('per_page') === '1') body.pagination.items += extra;
    return route.fulfill({ json: body });
  });
  await page.goto('/me/');
  const start = await startWantlist(page, USER);
  await expect(start).toHaveAttribute('status', 'done');
  await page.keyboard.press('Escape');

  const row = page.locator('vf-watch-sources vf-source[kind="wants"]');
  await expect(row).toHaveAttribute('state', 'current');
  await expect(row).toContainText(en.sources.current);
  await expect(row.locator('button[name="resync"]')).toHaveCount(0);

  // a day later, Discogs has 3 more wants
  extra = 3;
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('vf.sources'));
    s.discogs.checkedAt = new Date(Date.now() - 2 * 864e5).toISOString();
    localStorage.setItem('vf.sources', JSON.stringify(s));
  });
  await page.reload();
  await expect(row).toHaveAttribute('state', 'changed');
  await expect(row).toContainText(en.sources.more.other.replace('{count}', '3'));

  extra = 0;
  await row.locator('button[name="resync"]').click();
  await expect(page.locator('vf-sheet[name="discogs"]')).toHaveAttribute('open', '');
  await expect(row).toHaveAttribute('state', 'current');
});

test('sources: a radio read once shows its tracks, and offers Resync when tracks were added', async ({ page }) => {
  const HANDLE = 'e2e-radio.test';
  const DID = 'did:plc:e2eradio';
  const PDS = 'https://pds.e2e.test';
  let newest = `at://${DID}/radio.4000.track/2`;
  await page.route(/resolveHandle/, (r) => r.fulfill({ json: { did: DID } }));
  await page.route(`https://plc.directory/${DID}`, (r) => r.fulfill({ json: { id: DID, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }] } }));
  await page.route(`${PDS}/**`, (r) => {
    const one = new URL(r.request().url()).searchParams.get('limit') === '1';
    const records = [{ uri: newest, value: { title: 'Nobody Known - No Such Song', url: '' } }, { uri: `at://${DID}/radio.4000.track/1`, value: { title: 'Nobody Else - Nothing', url: '' } }];
    return r.fulfill({ json: { records: one ? records.slice(0, 1) : records } });
  });

  // a watchlist to start from
  await page.route('https://api.discogs.com/**', (route) => route.fulfill({ json: discogsPage(wants) }));
  await page.goto('/me/');
  const start = await startWantlist(page, USER);
  await expect(start).toHaveAttribute('status', 'done');
  await page.keyboard.press('Escape');

  // the radio never read, but known to have tracks (as for a signed-in DJ): offered
  await page.evaluate(([handle, uri]) => {
    const s = JSON.parse(localStorage.getItem('vf.sources'));
    s.radio = { handle, remote: uri, checkedAt: new Date().toISOString() };
    localStorage.setItem('vf.sources', JSON.stringify(s));
  }, [HANDLE, newest]);
  await page.reload();
  const row = page.locator('vf-watch-sources vf-source[kind="radio"]');
  await expect(row).toHaveAttribute('state', 'new');
  await expect(row).toContainText(en.sources.radioNew);

  await row.locator('button[name="resync"]').click();
  await expect(page.locator('vf-sheet[name="radio"]')).toHaveAttribute('open', '');
  await expect(page.locator('vf-sheet[name="radio"] vf-radio-import')).toHaveAttribute('status', 'done', { timeout: 30_000 });
  await expect(row).toHaveAttribute('state', 'current');
  await expect(row).toContainText(en.sources.tracks.other.replace('{count}', '2'));

  // a day later the radio has a new track
  newest = `at://${DID}/radio.4000.track/3`;
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('vf.sources'));
    s.radio.checkedAt = new Date(Date.now() - 2 * 864e5).toISOString();
    localStorage.setItem('vf.sources', JSON.stringify(s));
  });
  await page.reload();
  await expect(row).toHaveAttribute('state', 'changed');
  await expect(row).toContainText(en.sources.radioAdded);
});

test('radio: its records go in the list as they are found, a search left halfway goes on, one removed stays out', async ({ page }) => {
  const DID = 'did:plc:e2egroups';
  const PDS = 'https://pds.groups.test';
  // "Artist - Title" with words on both sides: "0 - 01" can't be searched as a song
  const songs = wantsFromSite(80).filter((w) => /^\p{L}{3,}.* - \p{L}{3,}/u.test(w.title)).slice(0, 4);
  const records = [
    { uri: `at://${DID}/radio.4000.track/1`, value: { title: 'Linked Artist - Linked Song', url: '', discogsUrl: 'https://www.discogs.com/release/123-x' } },
    ...songs.map((w, i) => ({ uri: `at://${DID}/radio.4000.track/${i + 2}`, value: { title: w.title, url: '' } })),
  ];
  await page.route(/resolveHandle/, (r) => r.fulfill({ json: { did: DID } }));
  await page.route(`https://plc.directory/${DID}`, (r) => r.fulfill({ json: { id: DID, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }] } }));
  await page.route(`${PDS}/**`, (r) => r.fulfill({ json: { records: new URL(r.request().url()).searchParams.get('limit') === '1' ? records.slice(0, 1) : records } }));
  // Discogs doesn't answer at first: the page is left before the end
  let answer = false;
  await page.route('https://api.discogs.com/**', (r) => (answer ? r.fulfill({ json: { id: 123, title: 'Linked Song', artists: [{ name: 'Linked Artist' }], labels: [] } }) : undefined));
  const items = () => page.evaluate(() => Object.entries(JSON.parse(localStorage.getItem('vf.watch.v1') || '{"items":{}}').items).map(([key, it]) => ({ key, title: it.t, tracks: it.p })));

  await page.goto('/me/');
  await page.locator('vf-source[kind="radio"] button[name="connect"]').click();
  const sheet = page.locator('vf-sheet[name="radio"] vf-radio-import');
  await sheet.locator('input[name="handle"]').fill('groups.test');
  await sheet.locator('button[type="submit"]').click();
  // found by the song's title: in the list at once, each with its track
  await expect.poll(async () => (await items()).length, { timeout: 30_000 }).toBeGreaterThan(0);
  for (const it of await items()) expect(it.tracks[0]).toContain(DID);

  // left before the end: the page goes on by itself, without a sheet
  await expect(page.locator('vf-sheet[name="radio"] vf-progress')).toContainText(en.radio.checking);
  answer = true;
  await page.reload();
  const card = page.locator('vf-watch-sources vf-source[kind="radio"]');
  await expect(card).toHaveAttribute('state', 'current', { timeout: 30_000 });
  await expect(page.locator('vf-sheet[name="radio"]')).not.toHaveAttribute('open');
  expect((await items()).some((it) => /Linked Song/.test(it.title))).toBe(true);
  await expect(page.locator('vf-watch-page')).not.toHaveAttribute('empty');

  // removed by hand, then synced again: it isn't added again
  const before = await items();
  const gone = before.find((it) => !/Linked Song/.test(it.title));
  await page.evaluate((key) => {
    const list = JSON.parse(localStorage.getItem('vf.watch.v1'));
    delete list.items[key];
    localStorage.setItem('vf.watch.v1', JSON.stringify(list));
    const s = JSON.parse(localStorage.getItem('vf.sources'));
    delete s.radio.matchedAt;
    localStorage.setItem('vf.sources', JSON.stringify(s));
  }, gone.key);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!JSON.parse(localStorage.getItem('vf.sources')).radio.matchedAt), { timeout: 30_000 }).toBe(true);
  expect((await items()).map((it) => it.key).sort()).toEqual(before.filter((it) => it !== gone).map((it) => it.key).sort());
});

test('sources: an import shows its progress on the card with the sheet closed; the ⋯ menu disconnects or removes a list, undone from the toast', async ({ page }) => {
  // Discogs answers once the test lets it, so the import is still running when the sheet closes
  let answer;
  const held = new Promise((resolve) => { answer = resolve; });
  await page.route('https://api.discogs.com/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== `/users/${USER}/wants`) return route.fulfill({ status: 404, json: {} });
    if (url.searchParams.get('per_page') !== '1') await held;
    return route.fulfill({ json: discogsPage(wants) });
  });
  await page.goto('/me/');
  await startWantlist(page, USER);
  const sheet = page.locator('vf-sheet[name="discogs"]');
  await page.keyboard.press('Escape');
  await expect(sheet).not.toHaveAttribute('open');

  // the import goes on: the card says so, and Show opens the sheet on it
  const card = page.locator('vf-watch-sources vf-source[kind="wants"]');
  await expect(card).toHaveAttribute('busy', 'loading');
  await expect(card.locator('vf-progress')).toContainText(en.sources.syncing);
  answer();
  await expect(card).not.toHaveAttribute('busy');
  await expect(card).toHaveAttribute('state', 'current');

  const all = page.locator('vf-watch-sources vf-source[kind="all"]');
  const watched = en.watchPage.summaryWatched.other.replace('{count}', String(wants.length));
  await expect(all).toContainText(watched);
  const toast = page.locator('vf-toast');

  // Disconnect: the list goes to "Add a list", its records stay; Undo brings it back
  await card.locator('vf-menu > button').click();
  await card.getByRole('button', { name: en.sources.disconnect }).click();
  await expect(toast).toContainText(en.sources.disconnected.replace('{name}', `Discogs wantlist · ${USER}`));
  // its records still have their card, without the list's menu; the wantlist can be added again
  await expect(card.locator('vf-menu')).toHaveCount(0);
  await expect(page.locator('vf-source[kind="add"] button[name="connect"][value="wants"]')).toHaveCount(1);
  await expect(all).toContainText(watched);
  await toast.getByRole('button', { name: en.watchPage.undo }).click();
  await expect(card).toHaveAttribute('state', 'current');

  // Remove its records: they leave the list; Undo puts them back
  await card.locator('vf-menu > button').click();
  await card.getByRole('button', { name: en.sources.forget }).click();
  await expect(toast).toContainText(en.sources.forgotten.other.replace('{count}', String(wants.length)).replace('{name}', `Discogs wantlist · ${USER}`));
  // nothing left: the start screen, with its one field
  await expect(page.locator('vf-watch-start input[name="user"]')).toBeVisible();
  await toast.getByRole('button', { name: en.watchPage.undo }).click();
  await expect(card).toHaveAttribute('state', 'current');
  await expect(all).toContainText(watched);
});
