import { FILTERS, filterShops, rowText, sortShops, unpack } from '../lib/status-shops.js';
import { t, tn, lang, countryName, formatDay } from './i18n.js';
import { attrs, listen, unlisten } from './dom.js';

/**
 * <vf-status-shops src="/status/shops.json" page-size="25">: find, filter and sort every shop on /status/. The page
 * is built with the first rows; the rest comes from `src` at the first use. The filters live in the address, so a
 * view can be linked: the page's breakdowns do ("/status/?platform=shopify#shops") and are followed in place.
 */
export class VfStatusShops extends HTMLElement {
  connectedCallback() {
    this.form = this.querySelector('form');
    this.list = this.querySelector('ol');
    this.more = this.querySelector('button[name="more"]');
    this.size = Number(this.getAttribute('page-size'));
    this.say = { t, tn, day: formatDay, country: countryName, platform: (id) => this.form.platform.querySelector(`[value="${CSS.escape(id)}"]`)?.text || id };
    let timer;
    this.form.addEventListener('focusin', () => this.load().catch(() => {}), { once: true });
    this.form.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (this.isConnected) { this.toUrl(); this.show(); } }, 150);
    });
    this.form.addEventListener('submit', (e) => e.preventDefault());
    this.form.addEventListener('reset', (e) => {
      e.preventDefault();
      this.follow(location.pathname);
      this.form.q.focus();
    });
    this.more.addEventListener('click', () => this.show(true));
    listen(this, this.closest('article'), 'click', (e) => {
      const a = e.target.closest('a[href^="/status/?"]');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      this.follow(a.href);
      const heading = this.querySelector('h2');
      heading.focus({ preventScroll: true });
      heading.scrollIntoView();
    });
    listen(this, window, 'vf-popstate', () => this.fromUrl());
    if (FILTERS.some((k) => new URLSearchParams(location.search).get(k))) this.fromUrl();
  }

  disconnectedCallback() { unlisten(this); }

  /** Every shop, fetched once; a failed try can be tried again. */
  load() {
    this.shops ??= fetch(this.getAttribute('src'))
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`http ${r.status}`))))
      .then((d) => d.shops.map(unpack))
      .catch((e) => { this.shops = null; throw e; });
    return this.shops;
  }

  follow(href) {
    if (new URL(href, location.href).href !== location.href) history.pushState(null, '', href);
    this.fromUrl();
  }

  fromUrl() {
    const params = new URLSearchParams(location.search);
    for (const k of FILTERS) {
      const field = this.form.elements[k];
      field.value = params.get(k) || '';
      // a value the menu doesn't have (an old link): everything
      if (field.selectedIndex === -1) field.value = '';
    }
    this.show();
  }

  toUrl() {
    const url = new URL(location.href);
    for (const k of FILTERS) {
      const value = this.form.elements[k].value.trim();
      if (value) url.searchParams.set(k, value); else url.searchParams.delete(k);
    }
    history.replaceState(history.state, '', url);
  }

  /** The first page of the shops that match, or (`next`) one more page, the focus on its first row. */
  async show(next = false) {
    const run = this.run = Symbol('run');
    const filters = Object.fromEntries(FILTERS.map((k) => [k, this.form.elements[k].value.trim()]));
    let shops;
    try { shops = await this.load(); } catch {
      if (run === this.run) this.announce(t('statusPage.error'));
      return;
    }
    // a later change took over while the shops were loading
    if (run !== this.run || !this.isConnected) return;
    const found = sortShops(filterShops(shops, filters), filters.sort, lang);
    const from = next ? this.list.children.length : 0;
    const rows = found.slice(from, from + this.size).map((s) => this.row(s, filters.sort));
    if (next) this.list.append(...rows); else this.list.replaceChildren(...rows);
    this.more.hidden = from + rows.length >= found.length;
    this.form.querySelector('button[type="reset"]').hidden = !Object.values(filters).some(Boolean);
    this.announce(found.length ? tn('statusPage.count', found.length) : t('statusPage.none'));
    if (next && rows[0]) (rows[0].querySelector('a') || attrs(rows[0], { tabindex: -1 })).focus();
  }

  announce(text) { this.querySelector('output').textContent = text; }

  row(shop, sort) {
    const li = this.querySelector('template').content.firstElementChild.cloneNode(true);
    const text = rowText(shop, this.say, sort);
    const name = li.querySelector('strong');
    if (shop.page) name.append(Object.assign(document.createElement('a'), { href: `/shop/${shop.id}/`, textContent: text.name }));
    else name.textContent = text.name;
    attrs(li.querySelector('data'), { value: shop.records || 0 }).textContent = text.records;
    li.querySelector('small').textContent = text.place;
    attrs(li.querySelector('vf-status'), { value: shop.state }).textContent = text.state;
    attrs(li.querySelector('time'), { datetime: text.day }).textContent = text.when;
    return li;
  }
}
customElements.define('vf-status-shops', VfStatusShops);
