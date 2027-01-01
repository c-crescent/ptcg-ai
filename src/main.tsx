import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { useGameStore } from './store/gameStore';
import { beginSearch } from './engine/actions';
import { setUpPage } from './ui/pageSetup';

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

setUpPage();
