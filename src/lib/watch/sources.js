/**
 * Where the lists come from, and whether they are still up to date (docs/watchlist.md):
 *   discogs   { user, wants: { n, at }, collection: { n, at }, remote: { wants, collection }, checkedAt }
 *             n: records read at the last import; remote: the counts Discogs shows now (checked at most
 *             every config.discogsCheckHours, only for lists imported before, one light request each)
 *   radio     { handle, n, at, newest, remote, checkedAt, matchedAt, added }: the Radio4000 radio read last (radio.js); n tracks read at `at`,
 *             `matchedAt` when their records had all been looked for, `added` the keys of those added to the list, `newest` the newest track then, `remote` the
 *             newest track now (checked at most every config.discogsCheckHours, one light request)
 * Kept in localStorage ("vf.sources"); every access is guarded.
 */
import { fetchCounts } from './discogs.js';
import { resolve, newestTrack } from './radio.js';
import { load } from './store.js';
import config from '../../../data/watch.json' with { type: 'json' };

export const EVENT = 'vf-sources-change';
const KEY = () => 'vf.sources';
const HOUR = 36e5;
const DAY = 24 * HOUR;

export function sources() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY())); } catch {}
  return s || legacy();
}

/**
 * A list imported before sources were kept: its username and when its lists were read (the newest Discogs want
 * added, `ownedAt`). Its counts are unknown (n: null) until the first check, which sets them from Discogs.
 */
function legacy() {
  let user = '';
  try { user = localStorage.getItem('vf.discogs.user') || ''; } catch {}
  if (!user) return {};
  const list = load();
  const wants = Object.values(list.items).filter((it) => it.d);
  const discogs = { user, remote: {} };
  if (wants.length) discogs.wants = { n: null, at: `${wants.map((it) => it.a).sort().pop()}T00:00:00.000Z` };
  if (list.owned?.length && list.ownedAt) discogs.collection = { n: null, at: `${list.ownedAt}T00:00:00.000Z` };
  return { discogs };
}

function change(fn) {
  const s = sources();
  fn(s);
  try { localStorage.setItem(KEY(), JSON.stringify(s)); } catch {}
  dispatchEvent(new Event(EVENT));
  return s;
}

/** A Discogs list was read in full: `kind` "wants" or "collection", `n` records. */
export const imported = (kind, user, n) => change((s) => {
  const d = (s.discogs?.user === user ? s.discogs : null) || { user };
  d[kind] = { n, at: new Date().toISOString() };
  d.remote = { ...d.remote, [kind]: n };
  s.discogs = d;
});

/**
 * Stop following a list (`kind` "wants", "collection" or "radio"); its records are another matter (source.js forget).
 */
export const disconnect = (kind) => change((s) => {
  if (kind === 'radio') { delete s.radio; return; }
  if (!s.discogs) return;
  delete s.discogs[kind];
  if (s.discogs.remote) delete s.discogs.remote[kind];
  if (!s.discogs.wants && !s.discogs.collection) delete s.discogs;
});

/** Put back the sources as they were (Undo). */
export const restore = (saved) => change((s) => { for (const k of Object.keys(s)) delete s[k]; Object.assign(s, structuredClone(saved)); });

/**
 * What an import is doing now, per list, for the overview cards while its sheet is closed (in memory only):
 *   { wants|collection|radio: { status: "loading", done, total, n } }
 * A new status re-renders the cards (EVENT); a step only moves their progress bar (STEP, detail: kind).
 */
export const STEP = 'vf-sources-step';
const busy = {};
export const activity = () => busy;
export function report(kind, status, done = 0, total = 0, n = 0) {
  const was = busy[kind]?.status;
  if (status === 'loading') busy[kind] = { status, done, total, n };
  else delete busy[kind];
  dispatchEvent(was === busy[kind]?.status ? new CustomEvent(STEP, { detail: kind }) : new Event(EVENT));
}


/**
 * Ask Discogs for the current counts of the lists imported before (not more often than config.discogsCheckHours,
 * unless forced). Returns the sources; a failed check keeps the last known counts.
 */
export async function checkDiscogs({ force = false, signal } = {}) {
  const d = sources().discogs;
  if (!d?.user) return sources();
  if (!force && d.checkedAt && Date.now() - Date.parse(d.checkedAt) < config.discogsCheckHours * HOUR) return sources();
  const kinds = ['wants', 'collection'].filter((k) => d[k]);
  const counts = await fetchCounts(d.user, kinds, { signal }).catch(() => null);
  if (!counts) return sources();
  return change((s) => {
    if (s.discogs?.user !== d.user) return;
    s.discogs.remote = { ...s.discogs.remote, ...counts };
    for (const [kind, n] of Object.entries(counts)) if (s.discogs[kind] && s.discogs[kind].n == null) s.discogs[kind].n = n;
    s.discogs.checkedAt = new Date().toISOString();
  });
}

/**
 * The state of one Discogs list: "changed" (Discogs counts differ from the last import: `diff` more or fewer),
 * "old" (same count, but imported more than config.discogsStaleDays ago), "current", or null (never imported).
 */
export function freshness(kind, s = sources()) {
  const d = s.discogs;
  const list = d?.[kind];
  if (!list) return null;
  const remote = d.remote?.[kind];
  const diff = remote == null || list.n == null ? 0 : remote - list.n;
  if (diff) return { state: 'changed', diff, at: list.at, n: list.n, remote };
  if (Date.now() - Date.parse(list.at) > config.discogsStaleDays * DAY) return { state: 'old', diff: 0, at: list.at, n: list.n, remote };
  return { state: 'current', diff: 0, at: list.at, n: list.n, remote };
}

/** A radio's tracks were read: `n` tracks, `newest` the uri of the newest. Its records are still to be found (radioMatched). */
export const radioRead = (handle, n, newest) => change((s) => {
  const now = new Date().toISOString();
  const added = (s.radio?.handle === handle && s.radio.added) || [];
  s.radio = { handle, n, at: now, newest, remote: newest, checkedAt: now, added };
});

/** The records in stock for the radio's tracks were looked for, to the end. */
export const radioMatched = (handle) => change((s) => { if (s.radio?.handle === handle) s.radio.matchedAt = new Date().toISOString(); });

/** Records found for the radio, without those added before and removed by hand since; what is left is remembered as added. */
export function radioAdded(records) {
  const { items } = load();
  let out = [];
  change((s) => {
    if (!s.radio) return;
    const before = new Set(s.radio.added);
    out = records.filter((r) => !before.has(r.key) || items[r.key]);
    s.radio.added = [...new Set([...before, ...out.map((r) => r.key)])];
  });
  return out;
}

/**
 * When a radio's records had all been looked for, or null. One read before 2026-12-21 doesn't say: its records were chosen
 * by hand, so with some in the list it was finished.
 */
const matchedAt = (r) => r.matchedAt || (!r.added && Object.values(load().items).some((it) => it.p) ? r.at : null);

/** The handle of a radio whose search for records was left before its end (the page closed), or null. */
export function radioUnfinished(s = sources()) { return s.radio?.at && !matchedAt(s.radio) ? s.radio.handle : null; }

/** Whether the radio read before has tracks that reading didn't see. At most every config.discogsCheckHours unless forced. */
export async function checkRadio({ force = false, signal } = {}) {
  const r = sources().radio;
  const handle = r?.handle;
  if (!handle) return sources();
  if (!force && r?.handle === handle && r.checkedAt && Date.now() - Date.parse(r.checkedAt) < config.discogsCheckHours * HOUR) return sources();
  const uri = await resolve(handle).then(newestTrack).catch(() => undefined);
  if (signal?.aborted || uri === undefined) return sources();
  return change((s) => {
    if (s.radio?.handle !== handle) s.radio = { handle };
    s.radio.remote = uri;
    s.radio.checkedAt = new Date().toISOString();
  });
}

/**
 * "new" (its records never looked for to the end), "changed" (tracks added since), "old" (looked for more than
 * config.radio.staleDays ago: the shops have other records now), "current", or null (no radio, or no tracks).
 */
export function radioFreshness(s = sources()) {
  const r = s.radio;
  if (!r || (!r.at && !r.remote)) return null;
  const stale = Date.now() - Date.parse(matchedAt(r)) > config.radio.staleDays * DAY;
  const state = !r.at || !matchedAt(r) ? 'new' : r.remote && r.remote !== r.newest ? 'changed' : stale ? 'old' : 'current';
  return { state, handle: r.handle, n: r.n ?? null, at: r.at || null };
}
