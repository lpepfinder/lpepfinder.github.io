import config from '../../data/config.json' with { type: 'json' };
import { startAds } from './ads.js';
import { attrs, el } from './dom.js';

/**
 * <vf-ad slot-id="…">: one AdSense unit (Ad.astro), its room reserved by the CSS. It asks for its ad once, when it comes
 * near the screen, so a hidden or never reached unit asks for nothing, and a page reached by client-side navigation
 * gets its own. Moving the element would reload the ad: lists leave it where it is (vf-results.js).
 * status="blocked": no ad script, the unit takes no room (nor does one Google leaves unfilled).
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

  disconnectedCallback() { this.near?.disconnect(); }

  async ask() {
    this.asked = true;
    const ready = await startAds();
    if (!this.isConnected) return;
    if (!ready) { this.setAttribute('status', 'blocked'); return; }
    // the class is Google's: its script looks for it
    this.append(attrs(el('ins', { className: 'adsbygoogle' }), { 'data-ad-client': config.ads.adsenseClient, 'data-ad-slot': this.getAttribute('slot-id') }));
    (window.adsbygoogle ||= []).push({});
  }
}
customElements.define('vf-ad', VfAd);
