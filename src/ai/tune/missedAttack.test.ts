import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { CARD_LIST } from '../../cards/data';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../../engine/testUtils';
import type { GameState, PokemonInPlay } from '../../engine/types';
import { crowdedOut, moverKnockOut, thrownAway } from './missedAttack';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!;
const DARK = CARD_LIST.find(
  (c) => c.name === 'Darkness Energy' && c.subtypes?.includes('Basic'),
)!.id;
const mon = (name: string, energy = 0, damageCounters = 0): PokemonInPlay =>
  makeMon(named(name), { energyCards: Array(energy).fill(DARK), damageCounters });

/** N Zoroark to end its turn against a Mega Lucario ex and a Budew. */
function ending(active: PokemonInPlay, bench: PokemonInPlay[], hand: string[] = []): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: 'N Zoroark', player: 'Mega Lucario' };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(
    state,
    'bot',
    hand.map((name) => (name === 'Darkness Energy' ? DARK : named(name).id)),
  );
  state = withActive(state, 'player', mon('Mega Lucario ex'));
  return withBench(state, 'player', [mon('Budew')]);
}

describe('misplay checks: a Prize or an attack that was there', () => {
  it('sees the Knock Out one Energy on Munkidori makes', () => {
    const seen = (damage: number, hand: string[]) =>
      moverKnockOut(ending(mon("N's Zoroark ex", 0, damage), [mon('Munkidori')], hand), 'bot');
    expect(seen(3, ['Darkness Energy'])?.falls.card.name).toBe('Budew');
    expect(seen(2, ['Darkness Energy'])).toBeNull();
    expect(seen(3, [])).toBeNull();
  });

  it('sees the card thrown away that finds what the attack copies', () => {
    const state = ending(mon("N's Zoroark ex", 2), [mon("N's Zoroark ex")]);
    state.players.bot.deck = [named("N's Zekrom").id, ...state.players.bot.deck];
    state.players.bot.discard = [named('Poké Pad').id, named('Buddy-Buddy Poffin').id];
    expect(thrownAway(state, 'bot', ['Poké Pad'])).toEqual({
      card: 'Poké Pad',
      brings: "N's Zekrom",
    });
    expect(thrownAway(state, 'bot', ['Buddy-Buddy Poffin'])).toBeNull();
  });

  it('sees the Bench space the attack needed', () => {
    const late = mon("N's Zorua");
    const bench = [mon("N's Zorua"), mon("N's Zorua"), mon('Munkidori'), mon('Munkidori'), late];
    const state = ending(mon("N's Zoroark ex", 2), bench, ["N's Zekrom"]);
    expect(crowdedOut(state, 'bot', [late.instanceId])).toEqual({
      took: ["N's Zorua"],
      from: ["N's Zekrom"],
    });
    expect(crowdedOut(state, 'bot', [])).toBeNull();
  });
});
