import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { CARD_DB } from '../../cards/data';
import { ASC_DECKS, OPPONENT_DECKS, botDeck } from '../../opponents';
import { UNTUNED } from './asc';
import { DECK_STRATEGIES, hasCustomPlan, hasTunedPlan } from './decks';
import { GENERAL_STRATEGY } from './general';
import type { DeckStrategy } from './types';
import { deckProblems, generalProblems } from './validate';

const namesIn = (deck: string) =>
  botDeck(deck)!.cards.map((id) => CARD_DB[id].name);

describe('the strategies written so far', () => {
  it('name only real cards in the general strategy', () => {
    expect(generalProblems(GENERAL_STRATEGY)).toEqual([]);
  });

  it('are one for each opponent deck, and name only its cards', () => {
    const decks = DECK_STRATEGIES.map((strategy) => strategy.deck);
    expect(decks.slice().sort()).toEqual([...OPPONENT_DECKS, ...ASC_DECKS].map((d) => d.name).sort());
    for (const strategy of DECK_STRATEGIES) {
      expect(deckProblems(strategy, namesIn(strategy.deck))).toEqual([]);
    }
  });
});

describe('the "Custom AI" badge', () => {
  it('is left off exactly the decks listed as untuned, which are all real ones', () => {
    for (const deck of UNTUNED) {
      expect(hasCustomPlan(deck), deck).toBe(true);
      expect(hasTunedPlan(deck), deck).toBe(false);
    }
    expect(hasTunedPlan('Mega Lucario')).toBe(true);
  });
});

describe('what the check catches', () => {
  const sound: DeckStrategy = {
    deck: 'Slowking',
    roles: { attacker: ['Slowking'] },
    lines: [
      {
        name: 'set the top card, then copy it',
        when: { count: 'Slowking', in: 'active' },
        steps: [
          { move: 'playSupporter', cards: "Ciphermaniac's Codebreaking" },
          { move: 'attack' },
        ],
      },
    ],
    attach: [{ to: { role: 'attacker' }, upTo: 2 }],
    // The opponent's side may be any card at all.
    priorities: { target: [{ card: 'Mega Lucario ex' }] },
    uses: [{ card: 'Switch', use: 'only', when: { count: 'Dreepy', in: 'bench', of: 'opponent' } }],
    attacks: [{ pokemon: 'Kyurem', attack: 'Trifrost', use: 'prefer' }],
  };

  it('accepts a strategy that is sound', () => {
    expect(deckProblems(sound, namesIn('Slowking'))).toEqual([]);
  });

  it('reports a misspelling, a card from another deck, an unknown role and a wrong attack', () => {
    const wrong: DeckStrategy = {
      deck: 'Slowking',
      priorities: { search: [{ card: 'Slow King' }, { card: 'Mega Lucario ex' }] },
      attach: [{ to: { role: 'attacker' } }],
      attacks: [{ pokemon: 'Slowking', attack: 'Trifrost', use: 'prefer' }],
    };
    expect(deckProblems(wrong, namesIn('Slowking'))).toEqual([
      'priorities.search[0]: no card is called "Slow King"',
      'priorities.search[1]: "Mega Lucario ex" is not in the deck',
      'attach[0]: no role is called "attacker"',
      'attacks[0]: Slowking has no attack "Trifrost"',
    ]);
  });
});
