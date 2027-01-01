import { useRef, useState } from 'react';
import { CARD_DB } from '../cards/data';
import { cardImageUrl, preloadCardImage } from '../cards/images';
import { PageHeader } from '../ui/PageHeader';
import { CardDialog } from './CollectionView';
import type { JourneyTab } from './JourneyApp';
import { useJourneyStore } from './journeyStore';
import { PACK_PRICE, PACK_SIZE, SPARE_COINS, type Gained } from './packs';
import { ProgressBar } from './parts';
import { SETS, SET_CARDS } from './pool';

/** The shop, and the pack being opened. */
export function ShopView({ go }: { go: (tab: JourneyTab) => void }) {
  const save = useJourneyStore((s) => s.save)!;
  const openPackOf = useJourneyStore((s) => s.openPackOf);
  const [opening, setOpening] = useState<{ key: number; gained: Gained[] } | null>(null);
  const set = SETS[0];
  const held = save.packs[set.code] ?? 0;
  const have = SET_CARDS[set.code].filter((card) => save.owned[card.id]).length;
  const canOpen = held > 0 || save.coins >= PACK_PRICE;
  const label = held > 0 ? 'Open a pack' : `Buy and open · ${PACK_PRICE} coins`;

  const open = () => {
    const gained = openPackOf(set.code);
    if (!gained) return;
    for (const { id } of gained) preloadCardImage(cardImageUrl(CARD_DB[id].imageUrl, 'MD'));
    window.scrollTo(0, 0);
    setOpening((last) => ({ key: (last?.key ?? 0) + 1, gained }));
  };

  if (opening) {
    return (
      <PackOpening
        key={opening.key}
        gained={opening.gained}
        setName={set.name}
        again={canOpen ? { label: held > 0 ? `Open another · ${held} left` : label, open } : null}
        onDone={() => setOpening(null)}
      />
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader name="Shop" title="Packs" detail={`A pack has ${PACK_SIZE} cards.`} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="ui-panel flex items-center gap-4 p-4 sm:gap-6 sm:p-6">
          <span className="relative mr-2 w-24 shrink-0 sm:w-36" aria-hidden>
            {[2, 1, 0].map((depth) => (
              <img
                key={depth}
                src={`${import.meta.env.BASE_URL}card-back.png`}
                alt=""
                className={`w-full rounded-md shadow-lg ${depth > 0 ? 'absolute inset-0' : 'relative'}`}
                style={{ transform: `translate(${depth * 5}px, ${depth * -5}px)` }}
              />
            ))}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold sm:text-xl">{set.name}</h2>
            <p className="text-sm text-slate-300">
              6 Common, 3 Uncommon and 1 Rare. One Rare in six is a Double Rare.
            </p>
            <p className="mb-2 mt-3 text-sm text-slate-400">
              You have {have} of its {set.size} cards.
            </p>
            <ProgressBar value={have} max={set.size} label="Cards collected" />
            <button
              type="button"
              onClick={canOpen ? open : () => go('home')}
              className={`${canOpen ? 'ui-btn-primary' : 'ui-btn-secondary'} mt-4 min-h-11`}
            >
              {canOpen ? label : 'Battle for coins'}
            </button>
            <p className="mt-2 text-sm text-slate-400">
              {held > 0
                ? `${held} unopened pack${held === 1 ? '' : 's'}.`
                : canOpen
                  ? `You have ${save.coins.toLocaleString('en-US')} coins.`
                  : `A pack costs ${PACK_PRICE} coins: you need ${PACK_PRICE - save.coins} more.`}
            </p>
          </div>
        </section>
        <section className="ui-panel p-4">
          <h2 className="font-bold">Spare copies</h2>
          <p className="text-sm text-slate-400">
            You keep up to 4 copies of a card. Each one after that pays coins.
          </p>
          <dl className="mt-3 divide-y divide-white/10 text-sm">
            {Object.entries(SPARE_COINS).map(([rarity, coins]) => (
              <div key={rarity} className="flex justify-between py-1.5">
                <dt className="text-slate-300">{rarity}</dt>
                <dd className="font-bold tabular-nums text-amber-300">
                  {coins} <span className="font-normal text-slate-400">coins</span>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  );
}

/** The 10 cards of a pack, face down until they are turned over. They are in the collection already. */
function PackOpening({
  gained,
  setName,
  again,
  onDone,
}: {
  gained: Gained[];
  setName: string;
  again: { label: string; open: () => void } | null;
  onDone: () => void;
}) {
  const owned = useJourneyStore((s) => s.save?.owned) ?? {};
  const [turned, setTurned] = useState<ReadonlySet<number>>(new Set());
  const [shown, setShown] = useState<string | null>(null);
  // Cards turned all at once come one after the other; a single one turns at once.
  const [together, setTogether] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const done = turned.size === gained.length;
  const fresh = gained.filter((one) => one.isNew).length;
  const coins = gained.reduce((sum, one) => sum + one.coins, 0);
  return (
    <div className="space-y-4">
      <PageHeader
        name="Pack"
        title={setName}
        detail={
          done
            ? [`${fresh} new`, ...(coins > 0 ? [`${coins} coins from spare copies`] : [])].join(
                ' · ',
              )
            : 'Tap a card to turn it over.'
        }
      />
      <div className="mx-auto grid max-w-4xl grid-cols-3 gap-3 sm:grid-cols-5">
        {gained.map((one, index) => {
          const card = CARD_DB[one.id];
          const up = turned.has(index);
          return (
            <div key={index} className="min-w-0">
              <button
                type="button"
                onClick={() =>
                  up ? setShown(one.id) : setTurned((now) => new Set(now).add(index))
                }
                aria-label={
                  up
                    ? [
                        card.name,
                        card.rarity,
                        ...(one.isNew ? ['new'] : []),
                        ...(one.coins > 0 ? [`spare, ${one.coins} coins`] : []),
                      ].join(', ')
                    : `Turn over card ${index + 1}`
                }
                className={`block aspect-[5/7] w-full touch-manipulation rounded-md bg-slate-800 transition-transform hover:-translate-y-1 ${
                  up && card.rarity === 'Double Rare' ? 'ring-2 ring-amber-300' : ''
                }`}
              >
                {up ? (
                  <span
                    className="anim-reveal block h-full w-full motion-reduce:animate-none"
                    style={together ? { animationDelay: `${index * 60}ms` } : undefined}
                  >
                    <CardPicture id={one.id} />
                  </span>
                ) : (
                  <img
                    src={`${import.meta.env.BASE_URL}card-back.png`}
                    alt=""
                    className="h-full w-full rounded-md"
                  />
                )}
              </button>
              <div className="mt-1.5 flex h-5 items-center justify-center gap-1.5 text-xs text-slate-400">
                {up && (
                  <>
                    {one.isNew && <span className="ui-tag-sky">New</span>}
                    {one.coins > 0 && <span className="ui-tag-amber">+{one.coins} coins</span>}
                    {!one.isNew && one.coins === 0 && <span>{card.rarity}</span>}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div
        ref={bar}
        tabIndex={-1}
        className="sticky bottom-0 -mx-4 flex flex-wrap justify-center gap-2 border-t border-white/10 bg-surface p-3 outline-none sm:static sm:mx-0 sm:border-0 sm:bg-transparent"
      >
        {done ? (
          <>
            <button type="button" onClick={onDone} className="ui-btn-secondary min-h-11">
              Done
            </button>
            {again && (
              <button type="button" onClick={again.open} className="ui-btn-primary min-h-11">
                {again.label}
              </button>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={() => {
              setTogether(true);
              setTurned(new Set(gained.map((_, index) => index)));
              bar.current?.focus({ preventScroll: true }); // (This button goes away.)
            }}
            className="ui-btn-primary min-h-11"
          >
            Turn all over
          </button>
        )}
      </div>
      <p role="status" className="sr-only">
        {done ? `All turned over: ${fresh} new.` : ''}
      </p>
      {shown && (
        <CardDialog
          card={CARD_DB[shown]}
          count={owned[shown] ?? 0}
          onClose={() => setShown(null)}
        />
      )}
    </div>
  );
}

function CardPicture({ id }: { id: string }) {
  const card = CARD_DB[id];
  const [failed, setFailed] = useState(false);
  const src = cardImageUrl(card.imageUrl, 'MD');
  return src && !failed ? (
    <img
      src={src}
      alt={card.name}
      onError={() => setFailed(true)}
      className="h-full w-full rounded-md object-contain"
    />
  ) : (
    <span className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center text-sm font-semibold">
      {card.name}
      <span className="text-xs font-normal text-slate-400">{card.rarity}</span>
    </span>
  );
}
