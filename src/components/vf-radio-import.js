import { resolve, handleOf } from '../lib/watch/radio.js';
import { syncTracks } from '../lib/watch/radio-tracks.js';
import { matchRadio } from '../lib/watch/radio-match.js';
import { fetchRelease } from '../lib/watch/discogs.js';
import { wantRecords } from '../lib/watch/wants.js';
import { add, load } from '../lib/watch/store.js';
import config from '../../data/watch.json' with { type: 'json' };
import { t, tn, formatNumber } from './i18n.js';
import { afterWatch } from './vf-toast.js';
import { radioRead, radioMatched, radioAdded, report } from '../lib/watch/sources.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// a page being left cancels its requests, which then look like "nothing found": such a search isn't finished
let leaving = false;
for (const event of ['beforeunload', 'pagehide']) addEventListener(event, () => { leaving = true; });
addEventListener('pageshow', () => { leaving = false; });
const page = () => document.querySelector('vf-watch-page');

/**
 * <vf-radio-import status="idle|loading|done|error">: a radio's tracks (radio.js) matched to records in stock (radio-match.js).
 * Each record goes into the watchlist as it is found, with the address of the track it was found for (store.js `p`: its
 * detail says so, with Listen); one removed by hand isn't added again. The tracks are kept in the browser (radio-tracks.js): a
 * radio read before is read again only for its new tracks. The reading is kept in sources.js: a search left before its end
 * starts again with the page (vf-watch-sources.js).
 */
export class VfRadioImport extends HTMLElement {
  connectedCallback() {
    this.form = this.querySelector('form');
    this.live = this.querySelector('output');
    this.progress = this.querySelector('vf-progress');
    this.form.addEventListener('submit', (e) => { e.preventDefault(); this.find(); });
  }

  /** Read a radio now (from the sources list): `handle` in the field, then the same steps as the form. */
  read(handle) {
    this.form.elements.handle.value = handle;
    return this.find();
  }

  step(done, total, label) {
    this.progress.hidden = done >= total;
    const bar = this.progress.querySelector('progress');
    bar.max = total;
    bar.value = done;
    this.progress.querySelector('label').textContent = label;
    // the radio's card on the page follows, for when the sheet is closed
    report('radio', 'loading', done, total, this.found);
  }

  async find() {
    const handle = handleOf(this.form.elements.handle.value);
    if (!handle || this.getAttribute('status') === 'loading') return;
    this.setAttribute('status', 'loading');
    this.found = 0;
    this.waiting = [];
    report('radio', 'loading');
    this.live.textContent = t('radio.reading', { handle });
    try {
      const { tracks } = await syncTracks(handle, await resolve(handle));
      if (!tracks.length) throw new Error('empty');
      radioRead(handle, tracks.length, tracks[0].uri);
      const linked = [];
      const known = new Set(Object.values(load().items).flatMap((it) => it.p || []));
      await matchRadio(tracks, {
        maxCandidates: config.radio.maxCandidates,
        concurrency: config.radio.concurrency,
        onFound: (m) => {
          // asked before, in a search left halfway: its record is in the list already
          if (m.ref) { if (!known.has(m.track.uri)) linked.push(m); }
          else this.keep(m.groups.map((g) => ({ key: g.key, title: g.title, fields: { p: [m.track.uri] } })));
        },
        onProgress: (done, total) => {
          if (done % config.radio.addEvery === 0) this.flush();
          this.step(done, total, t('radio.matching', { done: formatNumber(done), total: formatNumber(total) }));
        },
      });
      this.flush();
      // tracks with a Discogs link: the exact record, asked one at a time at the pace Discogs allows; it can take
      // minutes, so what the songs gave is shown before
      if (linked.length && this.found) page()?.refresh();
      for (const [i, m] of linked.entries()) {
        this.step(i, linked.length, t('radio.checking'));
        const want = await fetchRelease(m.ref);
        if (want) this.keep(wantRecords([want]).map((r) => ({ ...r, fields: { ...r.fields, p: [m.track.uri] } })));
        this.flush();
        if (i + 1 < linked.length) await wait(config.discogsPaceMs);
      }
      if (leaving) return;
      if (!navigator.onLine) throw new Error('offline');
      radioMatched(handle);
      this.setAttribute('status', 'done');
      const vars = { tracks: formatNumber(tracks.length) };
      this.live.textContent = this.found ? tn('radio.found', this.found, vars) : t('radio.none', vars);
    } catch (e) {
      this.setAttribute('status', 'error');
      this.live.textContent = t(e.message === 'empty' ? 'radio.empty' : 'radio.error', { handle });
    }
    this.progress.hidden = true;
    report('radio', this.getAttribute('status'));
    page()?.refresh();
  }

  /** Records found, added together a few tracks at a time: each write saves the whole list. */
  keep(records) { this.waiting.push(...records); }

  flush() {
    if (!this.waiting.length) return;
    const first = !this.found;
    const records = radioAdded(this.waiting);
    this.waiting = [];
    const n = add(records);
    this.found += new Set(records.map((r) => r.key)).size;
    if (n) afterWatch();
    // the first ones are shown at once; the rest when everything is in
    if (first && n) page()?.refresh();
  }
}
customElements.define('vf-radio-import', VfRadioImport);
