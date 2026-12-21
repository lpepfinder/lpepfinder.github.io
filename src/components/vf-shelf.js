import { price } from './price.js';
import { rates, CURRENCY_EVENT } from './viewer.js';
import { el, listen, unlisten } from './dom.js';

/**
 * <vf-shelf>: a server-rendered shelf of covers (Shelf.astro); its prices are drawn again in the viewer's currency, and a cover that
 * doesn't load (a shop took its picture down) gives way to another shop's, then to the record outline of <vf-cover>.
 */
export class VfShelf extends HTMLElement {
  connectedCallback() {
    listen(this, window, CURRENCY_EVENT, () => this.draw());
    this.covers();
    this.draw();
  }

  disconnectedCallback() { unlisten(this); }

  /** Watch the covers: called again when the records are drawn in the browser. */
  covers() {
    for (const img of this.querySelectorAll('img')) {
      const others = JSON.parse(img.dataset.others || '[]');
      const next = () => { if (others.length) img.src = others.shift(); else img.replaceWith(el('vf-cover')); };
      img.addEventListener('error', next);
      if (img.complete && img.currentSrc && !img.naturalWidth) next();
    }
  }

  async draw() {
    const table = await rates();
    for (const tag of this.querySelectorAll('vf-price[cents]')) {
      const drawn = price(Number(tag.getAttribute('cents')), tag.getAttribute('currency'), table, { from: tag.hasAttribute('from') });
      const shop = drawn.querySelector('small');
      tag.title = shop?.textContent || '';
      tag.replaceChildren(drawn.querySelector('data'));
    }
  }
}
customElements.define('vf-shelf', VfShelf);
