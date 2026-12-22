import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { forgetCardImage } from './cards/images';
import { useGameStore } from './store/gameStore';
import { beginSearch } from './engine/actions';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// Dev only: lets you drive the game from the console, e.g. to open a deck search before any card
// effect uses it: __ptcg.search({ player: 'player', source: 'Ultra Ball', scope: { kind: 'all' }, ... }).
if (import.meta.env.DEV) {
  (window as unknown as { __ptcg: unknown }).__ptcg = {
    store: useGameStore,
    search: (request: Parameters<typeof beginSearch>[1]) => {
      const state = structuredClone(useGameStore.getState().state);
      beginSearch(state, request);
      useGameStore.setState({ state });
    },
  };
}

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
