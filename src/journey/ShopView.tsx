import { useState } from 'react';
import { CARD_DB } from '../cards/data';
import { cardImageUrl, preloadCardImage } from '../cards/images';
import { PageHeader } from '../ui/PageHeader';
import { CardDialog } from './CollectionView';
import { useJourneyStore } from './journeyStore';
import { PACK_PRICE, PACK_SIZE, SPARE_COINS, type Gained } from './packs';
import { SETS, SET_CARDS } from './pool';

/** The shop, and the pack being opened. */
export function ShopView() {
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
      <section className="ui-panel flex max-w-xl flex-wrap items-center gap-4 p-4">
        <img
          src={`${import.meta.env.BASE_URL}card-back.png`}
          alt=""
          className="w-20 rounded-md shadow-lg"
        />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{set.name}</h2>
          <p className="text-sm text-slate-300">
            6 Common, 3 Uncommon and 1 Rare. One Rare in six is a Double Rare.
          </p>
          <p className="mt-1 text-sm text-slate-400">
            You have {have} of its {set.size} cards
            {held > 0 ? `, and ${held} unopened pack${held === 1 ? '' : 's'}` : ''}.
          </p>
          <button
            type="button"
            onClick={open}
            disabled={!canOpen}
            className="ui-btn-primary mt-3 min-h-10"
          >
            {label}
          </button>
          {!canOpen && (
            <p className="mt-2 text-sm text-slate-400">
              You need {PACK_PRICE - save.coins} more coins.
            </p>
          )}
        </div>
      </section>
      <p className="max-w-xl text-sm text-slate-400">
        You keep up to 4 copies of a card. Each spare copy pays coins: {SPARE_COINS.Common} for a
        Common, {SPARE_COINS.Uncommon} for an Uncommon, {SPARE_COINS.Rare} for a Rare and{' '}
        {SPARE_COINS['Double Rare']} for a Double Rare.
      </p>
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
                aria-label={up ? card.name : `Turn over card ${index + 1}`}
                className={`block aspect-[5/7] w-full touch-manipulation rounded-md bg-slate-800 transition-transform hover:-translate-y-1 ${
                  up && card.rarity === 'Double Rare' ? 'ring-2 ring-amber-300' : ''
                }`}
              >
                {up ? (
                  <CardPicture id={one.id} />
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
      <div className="flex flex-wrap justify-center gap-2">
        {done ? (
          <>
            <button type="button" onClick={onDone} className="ui-btn-secondary min-h-10">
              Done
            </button>
            {again && (
              <button type="button" onClick={again.open} className="ui-btn-primary min-h-10">
                {again.label}
              </button>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={() => setTurned(new Set(gained.map((_, index) => index)))}
            className="ui-btn-primary min-h-10"
          >
            Turn all over
          </button>
        )}
      </div>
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
