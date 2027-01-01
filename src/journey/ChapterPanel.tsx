import { useMemo, useState } from 'react';
import { CARD_DB } from '../cards/data';
import { cardImageUrl } from '../cards/images';
import { rebuildGame } from '../store/savedGame';
import { DeckListModal } from '../ui/DeckListModal';
import type { JourneyTab } from './JourneyApp';
import { battleDeck, rivalOf, unlocked, whyNotPlayable, winCoins, winsOver } from './chapter';
import { useJourneyStore } from './journeyStore';
import { RIVALS, type Rival } from './rivals';
import { ConfirmDialog, Icon } from './parts';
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

  const [asking, setAsking] = useState<Rival | null>(null);
  const battle = (rival: Rival) => {
    if (!deck) return;
    if (unfinished) setAsking(rival);
    else battles.start(rival, deck);
  };
  // The one to beat now stands out; the others wait or can be battled again.
  const next = RIVALS.find((rival) => unlocked(save, rival) && winsOver(save, rival) === 0);

  return (
    <>
      {unfinished && <UnfinishedBattle battles={battles} />}
      <section className="ui-panel" aria-label="Rivals">
        <div className="flex flex-wrap items-end gap-x-3 gap-y-2 border-b border-white/10 p-4">
          <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1 text-sm sm:flex-row sm:items-center sm:gap-2">
            <span className="whitespace-nowrap font-bold">Your deck</span>
            <select
              value={deck?.id ?? ''}
              onChange={(event) => chooseBattleDeck(event.target.value)}
              className="ui-select min-h-11 w-full min-w-0 text-base sm:flex-1 sm:text-sm"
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
          <button type="button" onClick={() => go('decks')} className="ui-btn-secondary min-h-11">
            Edit decks
          </button>
          {!deck && (
            <p role="status" className="basis-full text-sm text-red-300">
              None of your decks can be played. Edit one until it has 60 cards that you own.
            </p>
          )}
        </div>
        <ul className="divide-y divide-white/10">
          {RIVALS.map((rival, i) => {
            const open = unlocked(save, rival);
            const wins = winsOver(save, rival);
            return (
              <li
                key={rival.id}
                aria-current={rival === next ? 'step' : undefined}
                className={`flex flex-wrap items-center gap-3 p-4 ${
                  rival === next ? 'bg-amber-400/10 shadow-[inset_3px_0_0_#fbbf24]' : ''
                }`}
              >
                <Portrait rival={rival} dim={!open} />
                <div className="min-w-0 flex-1 basis-28">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <h2 className="text-lg font-bold">{rival.name}</h2>
                    {rival.boss && <span className="ui-tag-amber">Boss</span>}
                    {rival === next && <span className="ui-tag-sky">Up next</span>}
                  </div>
                  <p className="text-sm text-slate-300">{rival.deck}</p>
                  <p className="text-sm text-slate-400">
                    {wins > 0 ? (
                      <span className="text-emerald-300">
                        <Icon name="check" className="mr-1 inline h-4 w-4 align-[-3px]" />
                        Beaten{wins > 1 ? ` ${wins} times` : ''}
                      </span>
                    ) : open ? (
                      'Not beaten yet'
                    ) : (
                      <>
                        <Icon name="lock" className="mr-1 inline h-4 w-4 align-[-3px]" />
                        {`Beat ${RIVALS[i - 1].name} first`}
                      </>
                    )}
                    {open &&
                      ` · a win pays ${winCoins(save, rival)} coins${wins > 0 ? '' : ' and a card'}`}
                  </p>
                </div>
                <div className="ml-auto flex gap-2">
                  <button
                    type="button"
                    onClick={() => setList(rival)}
                    aria-label={`Deck list of ${rival.name}`}
                    className="ui-btn-secondary min-h-11"
                  >
                    Deck list
                  </button>
                  {open && (
                    <button
                      type="button"
                      onClick={() => battle(rival)}
                      disabled={!deck}
                      aria-label={`${wins > 0 ? 'Rematch' : 'Battle'} ${rival.name}`}
                      className={`${wins > 0 || unfinished ? 'ui-btn-secondary' : 'ui-btn-primary'} min-h-11`}
                    >
                      {wins > 0 ? 'Rematch' : 'Battle'}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      {asking && deck && unfinished && (
        <ConfirmDialog
          title={`Battle ${asking.name} instead?`}
          confirm="Give up and battle"
          cancel="Go back"
          onConfirm={() => {
            setAsking(null);
            battles.start(asking, deck);
          }}
          onCancel={() => setAsking(null)}
        >
          You give up your unfinished battle against{' '}
          {rivalOf(unfinished.decks.journey)?.name ?? 'a rival'}. It pays nothing.
        </ConfirmDialog>
      )}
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
        onError={(event) => (event.currentTarget.style.visibility = 'hidden')}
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
  const [asking, setAsking] = useState(false);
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
          onClick={() => (playable ? setAsking(true) : discard())}
          className="ui-btn-secondary min-h-11"
        >
          {playable ? 'Give up' : 'Dismiss'}
        </button>
        {playable && (
          <button type="button" onClick={battles.resume} className="ui-btn-primary min-h-11">
            Resume
          </button>
        )}
      </div>
      {asking && (
        <ConfirmDialog
          title="Give up this battle?"
          confirm="Give up"
          cancel="Keep it"
          onConfirm={discard}
          onCancel={() => setAsking(false)}
        >
          It pays nothing, and you can&apos;t go back to it.
        </ConfirmDialog>
      )}
    </section>
  );
}
