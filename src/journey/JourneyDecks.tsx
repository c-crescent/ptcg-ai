import { useMemo } from 'react';
import { DeckBuilder } from '../views/DeckBuilder';
import { BATTLE_DECKS } from './battleDecks';
import { ownedOf, useJourneyStore } from './journeyStore';
import { JOURNEY_POOL } from './pool';

/** The Journey's deck builder: the main game's screen over the player's own cards and decks. */
export function JourneyDecks() {
  const store = useJourneyStore();
  const { save } = store;
  const owned = useMemo(() => ownedOf(save), [save]);
  return (
    <DeckBuilder
      builder={{
        ...store,
        savedDecks: save?.decks ?? [],
        cards: JOURNEY_POOL,
        botDecks: BATTLE_DECKS,
        readOnlyLabel: { group: 'As sold · read-only', tag: 'As sold · read-only' },
        owned,
      }}
      height={{ wide: 'lg:h-[calc(100vh-6.5rem)]', portrait: 'h-[calc(100dvh-7.5rem)]' }}
    />
  );
}
