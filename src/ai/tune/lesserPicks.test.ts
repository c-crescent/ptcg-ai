import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { CARD_LIST } from '../../cards/data';
import { applyAction, type Action } from '../../engine/actions';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../../engine/testUtils';
import type { GameState } from '../../engine/types';
import { aceSpecPaid, fetchMissed, lesserGust, nothingHeld } from './lesserPicks';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!;
const id = (name: string) => named(name).id;
const FIGHTING = CARD_LIST.find(
  (c) => c.name === 'Fighting Energy' && c.subtypes?.includes('Basic'),
)!.id;

function table(hand: string[]): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state = withActive(state, 'bot', makeMon(named("Team Rocket's Murkrow")));
  state = withBench(state, 'bot', [makeMon(named("Team Rocket's Murkrow"))]);
  return withHand(state, 'bot', hand.map(id));
}
const played = (state: GameState, card: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: id(card) });

describe('misplay checks: the lesser of two picks', () => {
  it('sees the charged Riolu left on the Bench for a Makuhita', () => {
    const left = (energy: number, active = "Team Rocket's Murkrow") => {
      let state = withActive(table(["Boss's Orders"]), 'bot', makeMon(named(active)));
      state = withActive(state, 'player', makeMon(named('Solrock')));
      state = withBench(state, 'player', [
        makeMon(named('Makuhita')),
        makeMon(named('Riolu'), { energyCards: Array<string>(energy).fill(FIGHTING) }),
      ]);
      return lesserGust(played(state, "Boss's Orders"), 'bot', [0])?.detail;
    };
    expect(left(2)).toBe('Makuhita, not Riolu');
    expect(left(1)).toBeUndefined();
    // Crustle is safe from Mega Lucario ex, not from Hariyama.
    expect(left(2, 'Crustle')).toBeUndefined();
  });

  it('sees the Deceit missed by an Energy on the Bench', () => {
    const state = table(["Team Rocket's Energy"]);
    const attach: Action & { type: 'AttachEnergy' } = {
      type: 'AttachEnergy',
      player: 'bot',
      cardId: id("Team Rocket's Energy"),
      target: 0,
    };
    expect(fetchMissed(state, 'bot', attach)).toBe('Deceit');
    expect(fetchMissed(state, 'bot', { ...attach, target: 'active' })).toBeNull();
    expect(nothingHeld(state, 'bot')).toBe(true);
    expect(nothingHeld(table(["Team Rocket's Ariana"]), 'bot')).toBe(false);
  });

  it('sees an ACE SPEC paid with another Item in hand', () => {
    const paid = (...rest: string[]) =>
      aceSpecPaid(played(table(['Ultra Ball', 'Miracle Headset', ...rest]), 'Ultra Ball'), 'bot', [
        'Miracle Headset',
        rest[0],
      ]);
    expect(paid('Riolu', 'Roto-Stick')).toBe('Miracle Headset, with Roto-Stick in hand');
    expect(paid('Riolu', 'Riolu')).toBeNull();
  });
});
