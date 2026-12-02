import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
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
