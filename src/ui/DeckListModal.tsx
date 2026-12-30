import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CARD_DB } from '../cards/data';
import { CloseButton } from './CloseButton';

const GROUPS = [
  { supertype: 'Pokemon', title: 'Pokémon' },
  { supertype: 'Trainer', title: 'Trainers' },
  { supertype: 'Energy', title: 'Energy' },
];

/** A deck's cards with their counts, by kind: the opponent's list in a tournament. */
export function DeckListModal({ name, cards, onClose }: { name: string; cards: readonly string[]; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const counts = new Map<string, number>();
  for (const id of cards) counts.set(id, (counts.get(id) ?? 0) + 1);
  // (On the page itself: inside the board it would open under the hand and the prompts.)
  return createPortal(
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/70 p-3"
      onClick={(event) => event.target === event.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label={`Deck list: ${name}`}
    >
      <div className="ui-panel flex max-h-full w-full max-w-3xl flex-col overflow-hidden bg-surface">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
          <div className="min-w-0">
            <div className="ui-eyebrow text-amber-300">Deck list</div>
            <h2 className="truncate text-lg font-bold text-slate-100">{name}</h2>
          </div>
          <CloseButton onClick={onClose} />
        </div>
        <div className="grid gap-x-6 gap-y-4 overflow-y-auto p-4 sm:grid-cols-3">
          {GROUPS.map(({ supertype, title }) => {
            const rows = [...counts].filter(([id]) => CARD_DB[id]?.supertype === supertype);
            return (
              <section key={supertype}>
                <h3 className="ui-eyebrow mb-1">
                  {title} ({rows.reduce((sum, [, n]) => sum + n, 0)})
                </h3>
                <ul className="text-sm text-slate-200">
                  {rows.map(([id, n]) => (
                    <li key={id} className="flex gap-2 py-0.5">
                      <span className="w-5 shrink-0 text-right font-bold tabular-nums text-amber-300">{n}</span>
                      <span className="min-w-0">{CARD_DB[id].name}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
