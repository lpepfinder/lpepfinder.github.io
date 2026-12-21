import config from '../../data/config.json' with { type: 'json' };
import { SearchClient } from '../lib/search/client.js';
import { findRecord, moreBy, recordHref } from '../lib/search/record.js';
import { groupView } from '../lib/search/group.js';
import { selectKey } from '../lib/search/select-key.js';
import { splitTitle } from '../lib/search/title.js';
import { thumb } from '../lib/thumb.js';
import { t, tn, localPath } from './i18n.js';
import { el, listen, unlisten } from './dom.js';
import { price } from './price.js';
import { region, rates, comparable, CURRENCY_EVENT } from './viewer.js';
import { shareLink } from './share.js';
import './vf-detail.js';
import './vf-shelf.js';

/**
 * <vf-record-page status="loading|ready|missing|error">: the page of one record (record.astro), from its address: ?q= the words
 * that name it, ?r= its key. The record as the search's detail shows it (<vf-detail>), its ad once it is there, and more by
 * the artist, each with its own page.
 */
export class VfRecordPage extends HTMLElement {
  disconnectedCallback() { unlisten(this); }

  async connectedCallback() {
    // after client-side navigation, the new page's elements upgrade parent first: ready the ones used here
    customElements.upgrade(this);
    this.detail = this.querySelector('vf-detail');
    this.live = this.querySelector(':scope > output');
    this.detail.addEventListener('share', async () => { if (await shareLink(location.href, document.title)) this.live.textContent = t('results.linkCopied'); });
    listen(this, window, CURRENCY_EVENT, () => { if (this.group) this.draw(); });
    const params = new URLSearchParams(location.search);
    const query = params.get('q')?.trim();
    try {
      this.client = new SearchClient();
      const [table, group] = await Promise.all([rates(), query ? findRecord(this.client, query, params.get('r')) : null]);
      if (!this.isConnected) return;
      this.rates = table;
      if (!group) return this.missing(query);
      this.group = group;
      this.draw();
      this.status = 'ready';
      this.live.textContent = '';
      const { artist, title } = splitTitle(group.title);
      document.title = `${[artist, title].filter(Boolean).join(' – ')} · ${config.name}`;
      if (artist) await this.more(artist);
    } catch (err) {
      console.error(err);
      // the record is there, only more by the artist failed
      if (this.group) return;
      this.live.textContent = t('indexError');
      this.status = 'error';
    }
  }

  set status(value) {
    this.setAttribute('status', value);
    this.setAttribute('aria-busy', String(value === 'loading'));
  }

  sort() { return { country: region, near: true, value: (o) => comparable(o.price, o.currency, this.rates) }; }

  draw() {
    const sort = this.sort();
    this.detail.view = { group: this.group, view: groupView(this.group, { formats: new Set() }, sort), rates: this.rates, value: sort.value, checked: this.client.meta?.builtAt, search: localPath('/') };
  }

  missing(query) {
    const empty = this.querySelector('vf-empty');
    if (query) empty.querySelector('a').setAttribute('href', `${localPath('/')}?${new URLSearchParams({ q: query })}`);
    empty.hidden = false;
    this.live.textContent = empty.querySelector('h1').textContent;
    this.status = 'missing';
  }

  async more(artist) {
    const groups = await moreBy(this.client, artist, this.group, config.seo.homeRecords);
    if (!groups.length || !this.isConnected) return;
    const section = this.querySelector(':scope > section');
    section.querySelector('h2').textContent = t('record.more', { artist });
    section.querySelector('header a').href = `${localPath('/')}?${new URLSearchParams({ q: artist })}`;
    section.querySelector('ol').replaceChildren(...groups.map((g) => el('li', {}, this.card(g))));
    section.querySelector('vf-shelf').covers();
    section.hidden = false;
  }

  card(group) {
    const v = groupView(group, { inStock: true, formats: new Set() }, this.sort());
    const [src, ...others] = [...new Set(group.offers.filter((o) => o.image).sort((a, b) => a.used - b.used).map((o) => thumb(o.image, { width: 400, safe: true })))].slice(0, 3);
    const img = el('img', { src, alt: '', width: 400, height: 400, decoding: 'async', loading: 'lazy', referrerPolicy: 'no-referrer' });
    img.dataset.others = JSON.stringify(others);
    const cost = price(v.cheapest.price, v.cheapest.currency, this.rates, { from: v.shops > 1 });
    cost.querySelector('small')?.remove();
    return el('vf-dig-card', {}, el('a', { href: recordHref(localPath('/record/'), { title: group.title, key: selectKey(group) }) },
      img, el('vf-title', { textContent: splitTitle(group.title).title }), cost,
      el('vf-shop', { textContent: v.shops > 1 ? tn('results.shops', v.shops) : v.cheapest.shop.name })));
  }
}
customElements.define('vf-record-page', VfRecordPage);
