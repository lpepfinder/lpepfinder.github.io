import { thumb, absolute } from '../lib/thumb.js';
import { el } from './dom.js';

const EAGER = 4;

/** Record cover: a small lazy image, falling back once to the original (`width`: a bigger one, in pixels); <vf-cover> without one. */
export function cover(image, index, { width } = {}) {
  const src = thumb(image, width ? { width, safe: true } : {});
  if (!src) return el('vf-cover');
  const original = absolute(image);
  const eager = index < EAGER;
  const img = el('img', { src, alt: '', decoding: 'async', width: width || 56, height: width || 56, referrerPolicy: 'no-referrer', loading: eager ? 'eager' : 'lazy', fetchPriority: eager ? 'auto' : 'low' });
  if (src !== original) img.addEventListener('error', () => { img.src = original; }, { once: true });
  return img;
}
