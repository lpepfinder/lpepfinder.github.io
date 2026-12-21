import config from '../../data/config.json' with { type: 'json' };

/**
 * Google's ad script (config.ads), added once per full page load, by the first page that carries ads: a content page
 * (<vf-app ads>, vf-app.js) or a search with results (vf-results.js). With ads.lazy it waits for the first
 * interaction, or ads.delayMs after the page load, then for an idle moment: it never delays the first paint or search.
 * Resolves true when the script runs, false when ads are off or blocked.
 */
let started = null;
export const startAds = () => (started ??= config.ads.enabled ? turn().then(load) : Promise.resolve(false));

const EVENTS = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
const idle = (fn) => ('requestIdleCallback' in window ? requestIdleCallback(fn) : setTimeout(fn));

const turn = () => new Promise((resolve) => {
  if (!config.ads.lazy) return resolve();
  const go = () => {
    EVENTS.forEach((e) => removeEventListener(e, go));
    idle(() => resolve());
  };
  EVENTS.forEach((e) => addEventListener(e, go, { once: true, passive: true }));
  const later = () => setTimeout(go, config.ads.delayMs);
  if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true });
});

const load = () => new Promise((resolve) => {
  document.head.append(Object.assign(document.createElement('script'), {
    src: `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${config.ads.adsenseClient}`,
    async: true, crossOrigin: 'anonymous', onload: () => resolve(true), onerror: () => resolve(false),
  }));
});
