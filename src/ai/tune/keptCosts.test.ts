import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { CARD_LIST } from '../../cards/data';
import { applyAction } from '../../engine/actions';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../../engine/testUtils';
import type { GameState } from '../../engine/types';
import { drawsOnly } from '../abilityKind';
import {
  evolvedIntoLoss,
  freeSearchPaid,
  gustedLeaver,
  healHeld,
  poffinLeft,
  ruinedBench,
  switchHeld,
  uselessFind,
} from './keptCosts';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!;
const id = (name: string) => named(name).id;
const FIGHTING = CARD_LIST.find(
  (c) => c.name === 'Fighting Energy' && c.subtypes?.includes('Basic'),
)!.id;

function table(active: string, hand: string[]): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state = withActive(state, 'bot', makeMon(named(active)));
  state = withBench(state, 'bot', [makeMon(named('Dunsparce'))]);
  state = withActive(
    state,
    'player',
    makeMon(named('Mega Lucario ex'), { energyCards: [FIGHTING, FIGHTING] }),
  );
  state = withBench(state, 'player', [
    makeMon(named('Mega Lucario ex'), { energyCards: [FIGHTING, FIGHTING] }),
  ]);
  return withHand(state, 'bot', hand.map(id));
}

describe('misplay checks: costs the turn could have kept', () => {
  it('sees a playable Buddy-Buddy Poffin paid as a cost, not a Pokégear or the last card', () => {
    const start = table('Buneary', ['Ultra Ball', 'Buddy-Buddy Poffin', 'Pokégear 3.0', 'Abra']);
    const left = withHand(start, 'bot', [id('Abra')]);
    expect(freeSearchPaid(start, left, 'bot', ['Buddy-Buddy Poffin'])).toBe('Buddy-Buddy Poffin');
    expect(freeSearchPaid(start, left, 'bot', ['Pokégear 3.0'])).toBeNull();
    expect(
      freeSearchPaid(start, withHand(start, 'bot', []), 'bot', ['Buddy-Buddy Poffin']),
    ).toBeNull();
    const full = withBench(
      left,
      'bot',
      [1, 2, 3].map(() => makeMon(named('Dunsparce'))),
    );
    expect(freeSearchPaid(start, full, 'bot', ['Buddy-Buddy Poffin'])).toBeNull();
  });

  it('sees a Basic benched into Risky Ruins with a Battle Cage in hand', () => {
    const bench = (hand: string[]) => {
      const state = { ...table('Buneary', hand), stadium: id('Risky Ruins') };
      const next = applyAction(state, {
        type: 'PlayBasicToBench',
        player: 'bot',
        cardId: id('Snorunt'),
      });
      expect(next).not.toBe(state);
      return ruinedBench(state, next, 'bot');
    };
    expect(bench(['Snorunt', 'Battle Cage'])).toBe('Snorunt, with Battle Cage in hand');
    expect(bench(['Snorunt', 'Abra'])).toBeNull();
  });

  it('sees a search take a Stadium in play, or a Poffin with a full Bench', () => {
    const take = (card: string, bench: number) => {
      const start = { ...table('Buneary', []), stadium: id('Risky Ruins') };
      const state = withBench(
        start,
        'bot',
        Array.from({ length: bench }, () => makeMon(named('Dunsparce'))),
      );
      state.players.bot.deck = [id(card)];
      return uselessFind(state, 'bot', [0]);
    };
    expect(take('Risky Ruins', 1)).toBe('Risky Ruins, already in play');
    expect(take('Battle Cage', 1)).toBeNull();
    expect(take('Buddy-Buddy Poffin', 5)).toBe('Buddy-Buddy Poffin, with a full Bench');
    expect(take('Buddy-Buddy Poffin', 4)).toBeNull();
  });

  it('sees the Active evolved into their last Prizes', () => {
    const evolve = (left: number) => {
      const state = table('Buneary', ['Mega Lopunny ex']);
      state.players.player.prizes = state.players.player.prizes.slice(0, left);
      const action = {
        type: 'Evolve',
        player: 'bot',
        cardId: id('Mega Lopunny ex'),
        target: 'active',
      } as const;
      const next = applyAction(state, action);
      expect(next).not.toBe(state);
      return evolvedIntoLoss(state, next, 'bot', action);
    };
    expect(evolve(3)).toBe('Mega Lopunny ex');
    expect(evolve(4)).toBeNull();
  });

  it("sees the Wally's Compassion that would have saved the Active", () => {
    const held = (damageCounters: number, hand: string[]) => {
      const state = table('Mega Froslass ex', hand);
      return healHeld(
        withActive(state, 'bot', makeMon(named('Mega Froslass ex'), { damageCounters })),
        'bot',
      );
    };
    expect(held(20, ["Wally's Compassion"])).toBe(id("Wally's Compassion"));
    expect(held(0, ["Wally's Compassion"])).toBeNull();
    expect(held(20, ['Abra'])).toBeNull();
  });

  it('counts Run Away Draw as a pure draw, not Trade', () => {
    const pure = (card: string) => drawsOnly(named(card).abilities![0]);
    expect(pure('Dudunsparce')).toBe(true);
    expect(pure("N's Zoroark ex")).toBe(false);
  });

  it('sees a Buddy-Buddy Poffin held behind a lone Pokemon that falls', () => {
    const alone = (hand: string[], deck: string, bench = 0) => {
      const state = withBench(
        table('Buneary', hand),
        'bot',
        Array.from({ length: bench }, () => makeMon(named('Dunsparce'))),
      );
      state.players.bot.deck = [id(deck)];
      return poffinLeft(state, 'bot');
    };
    expect(alone(['Buddy-Buddy Poffin'], 'Dwebble')).toBe('Buneary alone, Dwebble in the deck');
    expect(alone(['Buddy-Buddy Poffin'], 'Crustle')).toBeNull();
    expect(alone(['Buddy-Buddy Poffin'], 'Dwebble', 1)).toBeNull();
    expect(alone(['Abra'], 'Dwebble')).toBeNull();
  });

  it('sees a gust on a Pokemon that leaves by itself, and a paid retreat with Switch in hand', () => {
    const up = (card: string) =>
      gustedLeaver(withActive(table('Buneary', []), 'player', makeMon(named(card))), 'bot');
    expect(up('Dudunsparce')).toBe('Dudunsparce (Run Away Draw)');
    expect(up('Dunsparce')).toBeNull();
    expect(switchHeld(table('Buneary', ['Switch']), 'bot', 2)).toBe(true);
    expect(switchHeld(table('Buneary', ['Switch']), 'bot', 1)).toBe(false);
    expect(switchHeld(table('Buneary', ['Abra']), 'bot', 2)).toBe(false);
  });
});
