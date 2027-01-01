import { forgetCardImage } from '../cards/images';

/** What both pages (the main game and Journey Mode) set up once: the card image cache and the scrollbars. */
export function setUpPage(): void {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
        // If registration fails, card images still use the CDN's HTTP cache.
      });
    });
  }

  // (Error events don't bubble either, so they are caught on the way down too.)
  document.addEventListener(
    'error',
    (event) => {
      if (event.target instanceof HTMLImageElement) forgetCardImage(event.target.src);
    },
    { capture: true },
  );

  // Lists with .scroll-autohide show their scrollbar only while they are scrolling (scroll events don't bubble,
  // so they are caught on the way down).
  const scrollTimers = new WeakMap<Element, ReturnType<typeof setTimeout>>();
  document.addEventListener(
    'scroll',
    (event) => {
      const el = event.target;
      if (!(el instanceof Element) || !el.classList.contains('scroll-autohide')) return;
      el.setAttribute('data-scrolling', '');
      clearTimeout(scrollTimers.get(el));
      scrollTimers.set(
        el,
        setTimeout(() => el.removeAttribute('data-scrolling'), 800),
      );
    },
    { capture: true, passive: true },
  );
}
