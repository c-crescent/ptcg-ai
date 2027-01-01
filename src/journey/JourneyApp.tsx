import { type ComponentType, useCallback, useLayoutEffect, useMemo, useState } from 'react';
import type { Battles } from './ChapterPanel';
import { BATTLE_DECKS } from './battleDecks';
import { CollectionView } from './CollectionView';
import { HomeView, RestoreButton } from './HomeView';
import { JourneyDecks } from './JourneyDecks';
import { useJourneyStore } from './journeyStore';
import { STARTING_PACKS } from './save';
import { ShopView } from './ShopView';

type Board = ComponentType<{ onLeave: () => void }>;

export type JourneyTab = 'home' | 'shop' | 'collection' | 'decks';
const TABS: [JourneyTab, string][] = [
  ['home', 'Journey'],
  ['shop', 'Shop'],
  ['collection', 'Collection'],
  ['decks', 'Decks'],
];

/** Journey Mode: a page of its own (`/journey/`), reached only by its address. */
export function JourneyApp() {
  const save = useJourneyStore((s) => s.save);
  const notSaved = useJourneyStore((s) => s.notSaved);
  const [tab, setTab] = useState<JourneyTab>('home');
  const readUnfinished = useJourneyStore((s) => s.readUnfinished);
  const [board, setBoard] = useState<{ Screen: Board } | null>(null);
  const [opening, setOpening] = useState<'no' | 'yes' | 'failed'>('no');
  // The board comes with the first battle: it is most of the main game, which the other screens don't need.
  const battles = useMemo<Battles>(() => {
    const enter = (begin: (battle: typeof import('./BattleScreen')) => boolean) => {
      setOpening('yes');
      void import('./BattleScreen').then(
        (battle) => {
          const begun = begin(battle);
          setOpening('no');
          if (begun) setBoard({ Screen: battle.BattleScreen });
          else readUnfinished();
        },
        () => setOpening('failed'),
      );
    };
    return {
      start: (rival, deck) =>
        enter((battle) => {
          battle.startBattle(rival, deck);
          return true;
        }),
      resume: () => enter((battle) => battle.resumeBattle()),
    };
  }, [readUnfinished]);
  const leave = useCallback(() => {
    readUnfinished();
    setBoard(null);
    setTab('home');
  }, [readUnfinished]);
  // Each screen starts at its top. (In braces: scrollTo returns a promise in newer browsers, which isn't a clean-up.)
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, board]);
  return (
    <div className="relative min-h-full bg-ink text-slate-100">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_15%_8%,rgba(245,158,11,0.10),transparent_42%),radial-gradient(circle_at_85%_85%,rgba(56,189,248,0.10),transparent_45%)]" />
      <div className="relative">
        {save && board ? (
          <board.Screen onLeave={leave} />
        ) : save ? (
          <>
            <header className="sticky top-0 z-30 flex h-12 items-center justify-between gap-3 border-b border-white/10 bg-surface/95 px-4 md:px-8">
              <nav role="tablist" aria-label="Journey" className="flex h-full gap-3 sm:gap-6">
                {TABS.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    onClick={() => setTab(id)}
                    className="ui-tab h-full touch-manipulation !tracking-normal sm:!tracking-[0.16em]"
                  >
                    {label}
                  </button>
                ))}
              </nav>
              <span className="whitespace-nowrap text-sm font-bold tabular-nums text-amber-300">
                {save.coins.toLocaleString('en-US')}
                <span className="font-normal text-slate-300"> coins</span>
              </span>
            </header>
            <main className={`px-4 md:px-8 ${tab === 'decks' ? 'py-3' : 'py-5'}`}>
              {tab === 'home' && <HomeView go={setTab} battles={battles} />}
              {tab === 'shop' && <ShopView />}
              {tab === 'collection' && <CollectionView />}
              {tab === 'decks' && <JourneyDecks />}
            </main>
          </>
        ) : (
          <StartView />
        )}
      </div>
      {opening !== 'no' && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-4 z-[60] mx-auto flex max-w-lg items-center justify-between gap-3 rounded-lg border border-white/20 bg-slate-950 p-3 text-sm"
        >
          {opening === 'yes'
            ? 'Setting up the board…'
            : "The board didn't load. Check your connection, then reload the page and try again."}
          {opening === 'failed' && (
            <button type="button" onClick={() => setOpening('no')} className="ui-btn-secondary">
              OK
            </button>
          )}
        </div>
      )}
      {notSaved && (
        <div
          role="alert"
          className="fixed inset-x-4 bottom-4 z-[60] mx-auto max-w-lg rounded-lg border border-red-400/60 bg-slate-950 p-3 text-sm text-red-200"
        >
          Your browser could not save this: its storage is full or blocked. Download a backup on the
          Journey tab before you close this page, or the change is lost.
        </div>
      )}
    </div>
  );
}

function StartView() {
  const start = useJourneyStore((s) => s.start);
  const unreadable = useJourneyStore((s) => s.unreadable);
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 p-4">
      <div>
        <div className="ui-eyebrow text-amber-300">PTCG AI</div>
        <h1 className="text-3xl font-bold">Journey Mode</h1>
      </div>
      <p className="text-slate-300">
        Collect cards and build your decks from what you find, set by set. Chapter 1 is Scarlet
        &amp; Violet.
      </p>
      {unreadable && (
        <p role="alert" className="text-sm text-red-300">
          Your saved Journey can&apos;t be read. Restore a backup if you have one. If you start a
          new Journey, the old data is kept aside in this browser.
        </p>
      )}
      <section className="ui-panel p-4">
        <h2 className="font-bold">You start with</h2>
        <ul className="mt-1 list-inside list-disc text-sm text-slate-300">
          {BATTLE_DECKS.map((deck) => (
            <li key={deck.id}>
              {deck.name} ({deck.cards.length} cards)
            </li>
          ))}
          <li>{STARTING_PACKS} Scarlet &amp; Violet packs</li>
        </ul>
      </section>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={start} className="ui-btn-primary min-h-11 px-5">
          Start your Journey
        </button>
        <RestoreButton hasSave={false} />
      </div>
    </main>
  );
}
