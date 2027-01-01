import {
  type ComponentType,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { CARD_DB } from '../cards/data';
import { cardImageUrl } from '../cards/images';
import { Portrait, type Battles } from './ChapterPanel';
import { BATTLE_DECKS } from './battleDecks';
import { CollectionView } from './CollectionView';
import { HomeView, RestoreButton } from './HomeView';
import { JourneyDecks } from './JourneyDecks';
import { useJourneyStore } from './journeyStore';
import { Icon } from './parts';
import { SETS } from './pool';
import { RIVALS } from './rivals';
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

/** The screen is part of the address (`#shop`), so Back, reloading and bookmarks keep it. */
const tabOfAddress = (): JourneyTab =>
  TABS.find(([id]) => `#${id}` === window.location.hash)?.[0] ?? 'home';
const BATTLE = '#battle';
const goTo = (tab: JourneyTab): void => {
  if (tab !== tabOfAddress()) window.location.hash = tab;
};
const onAddress = (changed: () => void) => {
  window.addEventListener('hashchange', changed);
  return () => window.removeEventListener('hashchange', changed);
};

/** Journey Mode: a page of its own (`/journey/`), reached only by its address. */
export function JourneyApp() {
  const save = useJourneyStore((s) => s.save);
  const notSaved = useJourneyStore((s) => s.notSaved);
  const tab = useSyncExternalStore(onAddress, tabOfAddress);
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
          if (!begun) {
            readUnfinished();
            return;
          }
          setBoard({ Screen: battle.BattleScreen });
          window.location.hash = BATTLE; // Back leaves the board (BattleScreen.tsx) instead of the page.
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
    if (window.location.hash === BATTLE) window.history.back();
  }, [readUnfinished]);
  // Each screen starts at its top. (In braces: scrollTo returns a promise in newer browsers, which isn't a clean-up.)
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, board]);
  useEffect(() => {
    const label = TABS.find(([id]) => id === tab)![1];
    document.title = tab === 'home' ? 'PTCG AI: Journey' : `${label} · PTCG AI: Journey`;
  }, [tab]);
  const unopened = Object.values(save?.packs ?? {}).reduce((sum, count) => sum + count, 0);
  return (
    <div className="relative min-h-full bg-ink text-slate-100">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_15%_8%,rgba(245,158,11,0.10),transparent_42%),radial-gradient(circle_at_85%_85%,rgba(56,189,248,0.10),transparent_45%)]" />
      <div className="relative">
        {save && board ? (
          <board.Screen onLeave={leave} />
        ) : save ? (
          <>
            <header className="sticky top-0 z-30 border-b border-white/10 bg-surface/95 sm:px-4 md:px-8">
              <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-1 sm:gap-3">
                <nav aria-label="Journey" className="flex h-full flex-1 sm:gap-2">
                  {TABS.map(([id, label]) => (
                    <a
                      key={id}
                      href={`#${id}`}
                      aria-current={tab === id ? 'page' : undefined}
                      className={`relative flex flex-1 touch-manipulation flex-col items-center justify-center gap-0.5 border-b-2 text-xs font-bold transition-colors -outline-offset-2 sm:flex-none sm:flex-row sm:gap-2 sm:px-3 sm:text-sm ${
                        tab === id
                          ? 'border-amber-400 text-slate-100'
                          : 'border-transparent text-slate-400 hover:text-slate-200 active:bg-white/5'
                      }`}
                    >
                      <Icon
                        name={id}
                        className={tab === id ? 'h-5 w-5 text-amber-300' : 'h-5 w-5'}
                      />
                      {label}
                      {id === 'shop' && unopened > 0 && (
                        <span className="absolute left-1/2 top-1 ml-1.5 min-w-[18px] rounded-full bg-amber-400 px-1 text-center text-[11px] font-bold leading-[18px] text-slate-950 sm:static sm:ml-0">
                          {unopened > 99 ? '99+' : unopened}
                          <span className="sr-only"> unopened packs</span>
                        </span>
                      )}
                    </a>
                  ))}
                </nav>
                <span className="flex min-w-[4.5rem] flex-col items-center justify-center whitespace-nowrap border-l border-white/10 px-2 text-sm font-bold tabular-nums leading-tight text-amber-300 sm:flex-row sm:gap-1.5 sm:border-0 sm:px-0">
                  {save.coins.toLocaleString('en-US')}
                  <span className="text-xs font-normal text-slate-300 sm:text-sm">coins</span>
                </span>
              </div>
            </header>
            <main className={`px-4 md:px-8 ${tab === 'decks' ? 'py-3' : 'py-5'}`}>
              <div className={tab === 'decks' ? '' : 'mx-auto max-w-6xl'}>
                {tab === 'home' && <HomeView go={goTo} battles={battles} />}
                {tab === 'shop' && <ShopView go={goTo} />}
                {tab === 'collection' && <CollectionView />}
              </div>
              {tab === 'decks' && <JourneyDecks />}
            </main>
          </>
        ) : (
          <StartView />
        )}
      </div>
      {(opening !== 'no' || notSaved) && (
        <div className="fixed inset-x-4 bottom-4 z-[60] mx-auto max-w-lg space-y-2 text-sm">
          {opening !== 'no' && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-lg border border-white/20 bg-slate-950 p-3"
            >
              {opening === 'yes'
                ? 'Setting up the board…'
                : "The board didn't load. Check your connection, then reload the page and try again."}
              {opening === 'failed' && (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="ui-btn-secondary min-h-11"
                >
                  Reload
                </button>
              )}
            </div>
          )}
          {notSaved && (
            <div
              role="alert"
              className="rounded-lg border border-red-400/60 bg-slate-950 p-3 text-red-200"
            >
              Your browser could not save this: its storage is full or blocked. Download a backup on
              the Journey tab before you close this page, or the change is lost.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function StartView() {
  const start = useJourneyStore((s) => s.start);
  const unreadable = useJourneyStore((s) => s.unreadable);
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-5 p-4">
      <div>
        <div className="ui-eyebrow text-amber-300">PTCG AI</div>
        <h1 className="text-3xl font-bold">Journey Mode</h1>
      </div>
      <p className="text-slate-300">
        Collect cards and build your decks from what you find, set by set. Chapter 1 is Scarlet
        &amp; Violet: beat four rivals, then Nemona.
      </p>
      <div className="flex gap-2">
        {RIVALS.map((rival) => (
          <Portrait key={rival.id} rival={rival} />
        ))}
      </div>
      {unreadable && (
        <p role="alert" className="text-sm text-red-300">
          Your saved Journey can&apos;t be read. Restore a backup if you have one. If you start a
          new Journey, the old data is kept aside in this browser.
        </p>
      )}
      <section className="ui-panel p-4">
        <h2 className="font-bold">You start with</h2>
        <ul className="mt-3 grid grid-cols-3 gap-3 text-center text-sm">
          {BATTLE_DECKS.map((deck) => (
            <li key={deck.id}>
              <StartPicture src={cardImageUrl(CARD_DB[deck.cards[0]].imageUrl, 'SM')} />
              <div className="mt-2 font-semibold">{deck.name}</div>
              <div className="text-slate-400">{deck.cards.length} cards</div>
            </li>
          ))}
          <li>
            <StartPicture src={`${import.meta.env.BASE_URL}card-back.png`} />
            <div className="mt-2 font-semibold">{STARTING_PACKS} packs</div>
            <div className="text-slate-400">{SETS[0].name}</div>
          </li>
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

function StartPicture({ src }: { src?: string }) {
  return (
    <div className="mx-auto aspect-[5/7] w-full max-w-28 overflow-hidden rounded-md bg-slate-800">
      <img
        src={src}
        alt=""
        onError={(event) => (event.currentTarget.style.visibility = 'hidden')}
        className="h-full w-full object-cover"
      />
    </div>
  );
}
