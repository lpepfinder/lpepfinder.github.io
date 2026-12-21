import config from '../../data/config.json' with { type: 'json' };
import { startAds } from './ads.js';
import { attrs, el } from './dom.js';

/**
 * <vf-ad slot-id="…">: one AdSense unit (Ad.astro), its room reserved by the CSS. It asks for its ad once, when it comes
 * near the screen, so a hidden or never reached unit asks for nothing, and a page reached by client-side navigation
 * gets its own. Moving the element would reload the ad: lists leave it where it is (vf-results.js).
 * No ad (script blocked, or Google left the unit unfilled): status="empty" keeps the room, blank, while it is on screen,
 * then status="gone" takes it away, so what one is reading never jumps.
 */
export class VfAd extends HTMLElement {
  connectedCallback() {
    if (this.asked) return;
    this.near = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      this.near.disconnect();
      this.ask();
    }, { rootMargin: config.ads.nearMargin });
    this.near.observe(this);
  }

  disconnectedCallback() { this.near?.disconnect(); this.away?.disconnect(); }

  async ask() {
    this.asked = true;
    const ready = await startAds();
    if (!this.isConnected) return;
    if (!ready) { this.giveUp(); return; }
    // the class is Google's: its script looks for it
    const ins = attrs(el('ins', { className: 'adsbygoogle' }), { 'data-ad-client': config.ads.adsenseClient, 'data-ad-slot': this.getAttribute('slot-id') });
    new MutationObserver(() => { if (ins.dataset.adStatus === 'unfilled') this.giveUp(); }).observe(ins, { attributeFilter: ['data-ad-status'] });
    this.append(ins);
    (window.adsbygoogle ||= []).push({});
  }

  /** Take the room back once off screen. Above the screen, only where the browser holds the page still (scroll anchoring). */
  giveUp() {
    if (this.away) return;
    this.setAttribute('status', 'empty');
    this.away = new IntersectionObserver((entries) => {
      const { isIntersecting, boundingClientRect } = entries.at(-1);
      if (isIntersecting || (boundingClientRect.top < 0 && !CSS.supports('overflow-anchor', 'auto'))) return;
      this.away.disconnect();
      this.setAttribute('status', 'gone');
    });
    this.away.observe(this);
  }
}
customElements.define('vf-ad', VfAd);
