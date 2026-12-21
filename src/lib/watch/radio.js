/**
 * A Radio4000 radio's tracks, read in the browser. Public data, no login. Two kinds of radio, told apart by the name:
 * - a channel of radio4000.com, by its slug ("oskar"): Radio4000's public API (config.radio4000: its address and its
 *   public key, as published in github.com/radio4000/sdk)
 * - a radio of 4000.radio, by its atproto handle ("hwww.org": a domain, so it has a dot), radio.4000.track records
 *   (published lexicons: github.com/radio4000/r4atproto) in the radio's own PDS:
 *   handle -> DID (appview resolveHandle) -> PDS (DID document) -> com.atproto.repo.listRecords
 * A track: { title, url, discogsUrl } — discogsUrl is optional and, in practice, rare.
 */
import config from '../../../data/watch.json' with { type: 'json' };

export const COLLECTION = 'radio.4000.track';
const json = async (url, headers) => {
  const res = await fetch(url, headers && { headers });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
};

/** "oskar", "radio4000.com/oskar", "@hwww.org", "4000.radio/@hwww.org" or a bsky.app profile -> the channel's slug or the handle. */
export const handleOf = (input) => String(input || '').trim()
  .replace(/^(?:https?:\/\/)?(?:www\.)?(?:radio4000\.com|4000\.radio|bsky\.app)\//i, '').replace(/^https?:\/\/[^/]+\//i, '')
  .replace(/^profile\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '').toLowerCase();

/** A channel of radio4000.com: a slug has no dot, a handle is a domain. */
export const isChannel = (name) => !!name && !name.includes('.');
/** How a radio is named to people: "oskar", "@hwww.org". */
export const radioName = (name) => (isChannel(name) ? name : `@${name}`);

const CHANNEL = 'https://radio4000.com/';
const api = (path) => json(`${config.radio4000.api}/rest/v1/${path}`, { apikey: config.radio4000.publicKey });
const fromApi = (r, slug) => ({ rkey: r.id, uri: `${CHANNEL}${slug}/tracks/${r.id}`, title: r.title || '', url: r.url || '', discogsUrl: r.discogs_url || '' });
const channelTracks = (slug, more) => api(`channel_tracks?select=id,title,url,discogs_url&slug=eq.${encodeURIComponent(slug)}&${more}`);

/**
 * A slug or a handle -> { did, pds }, where its tracks are: for a channel of radio4000.com `did` is its address
 * ("https://radio4000.com/oskar") and there is no `pds`. Fails when there is no such radio.
 */
export async function resolve(handle) {
  if (isChannel(handle)) {
    const [channel] = await api(`channels?select=slug&slug=eq.${encodeURIComponent(handle)}`);
    if (!channel) throw new Error('404');
    return { did: `${CHANNEL}${channel.slug}`, pds: null };
  }
  const { did } = await json(`${config.atproto.appview}/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(handle)}`);
  return resolveDid(did);
}

/** A DID -> { did, pds } (its DID document). */
export async function resolveDid(did) {
  const doc = did.startsWith('did:web:')
    ? await json(`https://${did.slice(8)}/.well-known/did.json`)
    : await json(`${config.atproto.plcDirectory}/${did}`);
  const pds = doc.service?.find((s) => s.id.endsWith('#atproto_pds'))?.serviceEndpoint;
  if (!pds) throw new Error('no-pds');
  return { did, pds };
}

/**
 * The radio's tracks, newest first, at most `limit`; reading stops at the first track `stop(rkey)` says is
 * known already (radio-tracks.js keeps the rest). A track: { rkey, uri, title, url, discogsUrl }.
 */
export async function listTracks({ did, pds }, { limit = config.radio.maxTracks, stop = () => false } = {}) {
  const tracks = [];
  if (!pds) {
    const slug = did.slice(CHANNEL.length);
    const size = Math.min(limit, config.radio4000.pageSize);
    while (tracks.length < limit) {
      const page = await channelTracks(slug, `order=created_at.desc,id&limit=${size}&offset=${tracks.length}`);
      for (const r of page) {
        if (stop(r.id)) return tracks;
        tracks.push(fromApi(r, slug));
      }
      if (page.length < size) break;
    }
    return tracks.slice(0, limit);
  }
  let cursor = '';
  while (tracks.length < limit) {
    const page = await json(`${pds}/xrpc/com.atproto.repo.listRecords?repo=${did}&collection=${COLLECTION}&limit=100${cursor ? `&cursor=${cursor}` : ''}`);
    for (const r of page.records || []) {
      const rkey = r.uri.split('/').pop();
      if (stop(rkey)) return tracks;
      tracks.push({ rkey, uri: r.uri, title: r.value.title || '', url: r.value.url || '', discogsUrl: r.value.discogsUrl || '' });
    }
    cursor = page.cursor;
    if (!cursor || !page.records?.length) break;
  }
  return tracks.slice(0, limit);
}

/** One track by its address (at://… or https://radio4000.com/<slug>/tracks/<id>), from its radio: { uri, title, url, discogsUrl }. */
export async function getTrack(uri) {
  if (uri.startsWith(CHANNEL)) {
    const [slug, , id] = uri.slice(CHANNEL.length).split('/');
    const [r] = await channelTracks(slug, `id=eq.${encodeURIComponent(id)}`);
    if (!r) throw new Error('404');
    return fromApi(r, slug);
  }
  const [, did, , rkey] = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(uri) || [];
  if (!did) throw new Error('uri');
  const { pds } = await resolveDid(did);
  const r = await json(`${pds}/xrpc/com.atproto.repo.getRecord?repo=${did}&collection=${COLLECTION}&rkey=${rkey}`);
  return { uri, title: r.value?.title || '', url: r.value?.url || '', discogsUrl: r.value?.discogsUrl || '' };
}

/** The uri of the radio's newest track, or null: one light request, to tell whether tracks were added. */
export async function newestTrack({ did, pds }) {
  if (!pds) return (await listTracks({ did, pds }, { limit: 1 }))[0]?.uri || null;
  const page = await json(`${pds}/xrpc/com.atproto.repo.listRecords?repo=${did}&collection=${COLLECTION}&limit=1`);
  return page.records?.[0]?.uri || null;
}

/** A Discogs link -> { kind: "release" | "master", id }, or null. */
export function discogsRef(url) {
  const m = /discogs\.com\/(?:[a-z]{2}\/)?(?:[^/]+\/)?(release|master)\/(\d+)/i.exec(url || '');
  return m ? { kind: m[1].toLowerCase(), id: Number(m[2]) } : null;
}

/**
 * A YouTube video's id from a track's url (watch?v=, youtu.be/, shorts/, embed/, music.youtube.com), or null:
 * 11 characters of [A-Za-z0-9_-], so it can go into an embed address as it is.
 */
export function youtubeId(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  const id = host === 'youtu.be' ? u.pathname.slice(1)
    : host === 'youtube.com' || host === 'youtube-nocookie.com' ? (u.searchParams.get('v') || /^\/(?:shorts|embed|live)\/([^/?#]+)/.exec(u.pathname)?.[1])
    : null;
  return /^[\w-]{11}$/.test(id || '') ? id : null;
}

/** "Artist - Song (2019 Remaster)" -> { artist, song }, the song without bracketed versions; null without a separator. */
export function songOf(title) {
  const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(String(title || ''));
  if (!m) return null;
  const song = m[2].replace(/\s*[[(][^\])]*[\])]/g, '').trim();
  return song && m[1].trim() ? { artist: m[1].trim(), song } : null;
}
