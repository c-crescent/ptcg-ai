import { create } from 'zustand';
import type { Format } from '../opponents/formats';

const KEY = 'ptcg.format.v1';

function load(): Format {
  try {
    return localStorage.getItem(KEY) === 'asc' ? 'asc' : 'delta-reign';
  } catch {
    return 'delta-reign';
  }
}

/** The format picked on the Play and Tournament screens, kept in the browser. */
export const useFormatStore = create<{ format: Format; setFormat: (format: Format) => void }>(
  (set) => ({
    format: load(),
    setFormat: (format) => {
      try {
        localStorage.setItem(KEY, format);
      } catch {
        // storage blocked: the choice lasts for this session
      }
      set({ format });
    },
  }),
);
