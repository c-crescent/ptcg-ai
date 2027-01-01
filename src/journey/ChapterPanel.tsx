import { useMemo, useState } from 'react';
import { CARD_DB } from '../cards/data';
import { cardImageUrl } from '../cards/images';
import { rebuildGame } from '../store/savedGame';
import { DeckListModal } from '../ui/DeckListModal';
import type { JourneyTab } from './JourneyApp';
import { battleDeck, rivalOf, unlocked, whyNotPlayable, winCoins, winsOver } from './chapter';
import { useJourneyStore } from './journeyStore';
import { RIVALS, type Rival } from './rivals';
import type { JourneyDeck } from './save';

/** What opens the board (JourneyApp.tsx). */
export interface Battles {
  start: (rival: Rival, deck: JourneyDeck) => void;
  resume: () => void;
}

/** The rivals of the chapter, the deck to battle them with, and the battle left unfinished. */
export function ChapterPanel({ go, battles }: { go: (tab: JourneyTab) => void; battles: Battles }) {
  const save = useJourneyStore((s) => s.save)!;
  const unfinished = useJourneyStore((s) => s.unfinished);
  const chooseBattleDeck = useJourneyStore((s) => s.chooseBattleDeck);
  const [list, setList] = useState<Rival | null>(null);
  const deck = battleDeck(save);

  const battle = (rival: Rival) => {
    if (!deck) return;
    if (
      unfinished &&
      !window.confirm(
        `Give up your unfinished battle against ${rivalOf(unfinished.decks.journey)?.name ?? 'a rival'} and start a new one?`,
      )
    )
      return;
    battles.start(rival, deck);
  };

  return (
    <>
      {unfinished && <UnfinishedBattle battles={battles} />}
      <section className="ui-panel" aria-label="Rivals">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-white/10 p-4">
          <label className="flex min-w-0 flex-1 basis-64 items-center gap-2 text-sm">
            <span className="whitespace-nowrap font-bold">Your deck</span>
            <select
              value={deck?.id ?? ''}
              onChange={(event) => chooseBattleDeck(event.target.value)}
              className="ui-select min-h-10 min-w-0 flex-1"
            >
              {!deck && <option value="">None can be played yet</option>}
              {save.decks.map((one) => {
                const problem = whyNotPlayable(save, one);
                return (
                  <option key={one.id} value={one.id} disabled={problem !== null}>
                    {one.name}
                    {problem ? ` (${problem.replace(/\.$/, '')})` : ''}
                  </option>
                );
              })}
            </select>
          </label>
          <button type="button" onClick={() => go('decks')} className="ui-btn-secondary min-h-10">
            Edit decks
          </button>
        </div>
        <ul className="divide-y divide-white/10">
          {RIVALS.map((rival, i) => {
            const open = unlocked(save, rival);
            const wins = winsOver(save, rival);
            return (
              <li key={rival.id} className="flex flex-wrap items-center gap-3 p-4">
                <Portrait rival={rival} dim={!open} />
                <div className="min-w-0 flex-1 basis-40">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <h2 className="text-lg font-bold">{rival.name}</h2>
                    {rival.boss && <span className="ui-eyebrow text-amber-300">Boss</span>}
                  </div>
                  <p className="text-sm text-slate-300">{rival.deck}</p>
                  <p className="text-sm text-slate-400">
                    {wins > 0 ? (
                      <span className="text-emerald-300">
                        Beaten{wins > 1 ? ` ${wins} times` : ''}
                      </span>
                    ) : open ? (
                      'Not beaten yet'
                    ) : (
                      `Beat ${RIVALS[i - 1].name} first`
                    )}
                    {open &&
                      ` · a win pays ${winCoins(save, rival)} coins${wins > 0 ? '' : ' and a card'}`}
                  </p>
                </div>
                <div className="ml-auto flex gap-2">
                  <button
                    type="button"
                    onClick={() => setList(rival)}
                    aria-label={`${rival.name}'s deck list`}
                    className="ui-btn-secondary min-h-10"
                  >
                    Deck list
                  </button>
                  <button
                    type="button"
                    onClick={() => battle(rival)}
                    disabled={!open || !deck}
                    aria-label={`Battle ${rival.name}`}
                    className={`${wins > 0 ? 'ui-btn-secondary' : 'ui-btn-primary'} min-h-10`}
                  >
                    {wins > 0 ? 'Rematch' : 'Battle'}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      {list && (
        <DeckListModal
          name={`${list.name}: ${list.deck}`}
          cards={list.cards}
          onClose={() => setList(null)}
        />
      )}
    </>
  );
}

/** The art of the rival's own Trainer card. */
export function Portrait({ rival, dim = false }: { rival: Rival; dim?: boolean }) {
  return (
    <span
      aria-hidden
      className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-white/20 bg-slate-800"
    >
      <img
        src={cardImageUrl(CARD_DB[rival.portrait].imageUrl, 'MD')}
        alt=""
        className={`absolute left-1/2 top-0 w-[180%] max-w-none -translate-x-1/2 -translate-y-[15%] ${
          dim ? 'opacity-50 grayscale' : ''
        }`}
      />
    </span>
  );
}

function UnfinishedBattle({ battles }: { battles: Battles }) {
  const saved = useJourneyStore((s) => s.unfinished)!;
  const discard = useJourneyStore((s) => s.discardUnfinished);
  const playable = useMemo(() => rebuildGame(saved) !== null, [saved]);
  const { decks, turn } = saved;
  return (
    <section
      aria-label="Unfinished battle"
      className="ui-panel flex flex-wrap items-center gap-3 border-amber-400/40 p-4"
    >
      <div className="min-w-0 flex-1 basis-56">
        <div className="ui-eyebrow text-amber-300">Unfinished battle</div>
        <div className="font-bold">
          {decks.savedDeckName ?? 'Your deck'} vs {decks.botName ?? 'a rival'}
          <span className="font-normal text-slate-400">
            {' '}
            · {turn === 0 ? 'setup' : `turn ${turn}`}
          </span>
        </div>
        {!playable && (
          <p role="status" className="text-sm text-red-300">
            This battle can&apos;t be resumed: the game was updated since. Start it again.
          </p>
        )}
      </div>
      <div className="ml-auto flex gap-2">
        <button
          type="button"
          onClick={() => {
            if (!playable || window.confirm('Give up this battle? It pays nothing.')) discard();
          }}
          className="ui-btn-secondary min-h-10"
        >
          {playable ? 'Give up' : 'Dismiss'}
        </button>
        {playable && (
          <button type="button" onClick={battles.resume} className="ui-btn-primary min-h-10">
            Resume
          </button>
        )}
      </div>
    </section>
  );
}
