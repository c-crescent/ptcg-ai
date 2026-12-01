/** SM 274x381, MD 353x491, LG 460x640, FULL is the original 736x1024 file. */
export type CardImageSize = 'SM' | 'MD' | 'LG' | 'FULL';

/** Card data stores the full-size Limitless URL; derive the CDN thumbnail variants. */
export function cardImageUrl(url: string | undefined, size: CardImageSize): string | undefined {
  if (!url) return undefined;
  if (size === 'FULL') return url;
  return url.replace(/\.png$/i, `_${size}.png`);
}

const preloaded = new Map<string, HTMLImageElement>();

/**
 * Warm the image cache for a URL. The element is kept in memory so later uses are instant;
 * the card-image service worker (public/sw.js) persists the response across page loads.
 */
export function preloadCardImage(url: string | undefined): void {
  if (!url || preloaded.has(url) || typeof Image === 'undefined') return;
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  preloaded.set(url, img);
}

/** True once the image for this URL has fully loaded (and so can be shown without a delay). */
export function isCardImageLoaded(url: string | undefined): boolean {
  const img = url ? preloaded.get(url) : undefined;
  return Boolean(img && img.complete && img.naturalWidth > 0);
}

/** Fetch an image on demand (cached after the first call) and resolve when it is ready. */
export function loadCardImage(url: string): Promise<void> {
  preloadCardImage(url);
  const img = preloaded.get(url);
  if (!img || (img.complete && img.naturalWidth > 0)) return Promise.resolve();
  return new Promise((resolve) => {
    img.addEventListener('load', () => resolve(), { once: true });
    img.addEventListener('error', () => resolve(), { once: true });
  });
}
