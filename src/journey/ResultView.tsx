import { useState } from 'react';
import { CARD_DB } from '../cards/data';
import { CardTile } from '../ui/cardParts';
import { usePortrait } from '../ui/usePortrait';
import { CardDialog } from './CollectionView';
import { Portrait, type Battles } from './ChapterPanel';
import type { JourneyTab } from './JourneyApp';
import { battleDeck, chapterCleared, prizeCards, rivalOf, unlocked } from './chapter';
import { useJourneyStore } from './journeyStore';
import { RIVALS } from './rivals';

/** The end of a battle: the coins, and for a first win a card of the rival's deck to choose. */
export function ResultView({ go, battles }: { go: (tab: JourneyTab) => void; battles: Battles }) {
  const save = useJourneyStore((s) => s.save)!;
  const closeResult = useJourneyStore((s) => s.closeResult);
  const phone = usePortrait();
  const [picked, setPicked] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const result = save.results[0];
  const rival = rivalOf(result.rival)!;
  const deck = battleDeck(save);
  const next = RIVALS[RIVALS.indexOf(rival) + 1];
  const news = !(result.won && result.choose)
    ? null
    : rival.boss && chapterCleared(save)
      ? 'You cleared Chapter 1!'
      : next && unlocked(save, next)
        ? `${next.name} is ready to battle you now.`
        : null;
  const again = deck && (
    <button
      type="button"
      onClick={() => {
        closeResult();
        battles.start(rival, deck);
      }}
      className={`${result.won ? 'ui-btn-secondary' : 'ui-btn-primary'} min-h-11`}
    >
      {result.won ? 'Battle again' : 'Try again'}
    </button>
  );
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <section className="ui-panel flex items-center gap-4 p-4">
        <Portrait rival={rival} />
        <div role="status" className="min-w-0">
          <h1 className={`text-2xl font-bold ${result.won ? 'text-amber-300' : ''}`}>
            {result.won ? `You beat ${rival.name}` : `${rival.name} won`}
          </h1>
          <p className="text-slate-300">
            {result.coins > 0
              ? `You get ${result.coins} coins.`
              : 'You conceded, so there are no coins.'}
            {news ? ` ${news}` : ''}
          </p>
        </div>
      </section>
      {result.choose ? (
        <section className="ui-panel p-4">
          <h2 className="font-bold">Choose a card from {rival.name}&apos;s deck</h2>
          <p className="text-sm text-slate-400">
            New cards are marked; the number is how many you own.
          </p>
          <div
            className={`mt-3 grid gap-2 ${
              phone
                ? 'grid-cols-[repeat(auto-fill,minmax(88px,1fr))]'
                : 'grid-cols-[repeat(auto-fill,minmax(110px,1fr))]'
            }`}
          >
            {prizeCards(rival).map((id) => (
              <div
                key={id}
                className={`min-w-0 rounded-lg ${picked === id ? 'ring-4 ring-amber-300' : ''}`}
              >
                <CardTile
                  card={CARD_DB[id]}
                  badge={save.owned[id] ? `×${save.owned[id]}` : 'New'}
                  active={picked === id}
                  touch={phone}
                  onClick={() => setPicked(id)}
                />
              </div>
            ))}
          </div>
          <div className="sticky bottom-0 -mx-4 -mb-4 mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 bg-surface p-4">
            <button
              type="button"
              disabled={!picked}
              onClick={() => picked && closeResult(picked)}
              className="ui-btn-primary min-h-11"
            >
              {picked ? `Take ${CARD_DB[picked].name}` : 'Take a card'}
            </button>
            {picked && (
              <button
                type="button"
                onClick={() => setShown(picked)}
                className="ui-btn-secondary min-h-11"
              >
                Read the card
              </button>
            )}
          </div>
        </section>
      ) : (
        <div className="flex flex-wrap gap-2">
          {again && !result.won && again}
          <button
            type="button"
            onClick={() => closeResult()}
            className={`${result.won || !again ? 'ui-btn-primary' : 'ui-btn-secondary'} min-h-11`}
          >
            {result.won ? 'Continue' : 'Back to the rivals'}
          </button>
          {again && result.won && again}
          {!result.won && (
            <button
              type="button"
              onClick={() => {
                closeResult();
                go('decks');
              }}
              className="ui-btn-secondary min-h-11"
            >
              Change your deck
            </button>
          )}
        </div>
      )}
      {shown && (
        <CardDialog
          card={CARD_DB[shown]}
          count={save.owned[shown] ?? 0}
          onClose={() => setShown(null)}
        />
      )}
    </div>
  );
}
