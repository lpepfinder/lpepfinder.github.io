import { adsBefore } from '../lib/ad-rows.js';
import { el } from './dom.js';

/**
 * The rows of a list drawn in the browser, with ads among them (ad-rows.js). The page gives the <ol> one ad row, hidden
 * and empty (Ad.astro, place "list"): the model of the others; without it the list has no ads. An ad row stays where it
 * is while rows come and go (moved or added again, its ad would reload), and shows once a record follows it.
 */
export class AdList {
  constructor(list) {
    this.list = list;
    this.ads = [...list.querySelectorAll(':scope > li:has(> vf-ad)')];
    this.model = this.ads[0]?.cloneNode(true);
    this.count = 0;
  }

  /** Remove every record. */
  clear() {
    for (const li of [...this.list.children]) if (!this.ads.includes(li)) li.remove();
    for (const li of this.ads) li.hidden = true;
    this.count = 0;
  }

  /** Append records: <li> elements, or what goes in one. */
  add(rows) {
    for (const row of rows) {
      const ads = this.model ? adsBefore(this.count) : 0;
      while (this.ads.length < ads) {
        const li = this.model.cloneNode(true);
        this.list.append(li);
        this.ads.push(li);
      }
      if (ads) this.ads[ads - 1].hidden = false;
      this.list.insertBefore(row.localName === 'li' ? row : el('li', {}, row), this.ads[ads] || null);
      this.count++;
    }
  }
}
