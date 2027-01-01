import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { ASC_ONLY_CARDS, BOT_CARDS, CARD_DB, CARD_LIST, isMainGameCard } from './data';
import { deckListText, parseDeckList, readDeckList } from './decklist';
import { ASC_DECKS, OPPONENT_DECKS, SETTLED_ASC_DECKS } from '../opponents';
import { eachRow } from '../eachRow';

const names = (text: string) => parseDeckList(text).map((id) => CARD_DB[id].name);

describe('deck list import', () => {
  it('takes the listed printing when it is in the data', () => {
    expect(readDeckList('2 Abra TWM 80')).toEqual({
      cards: ['TWM-80', 'TWM-80'],
      substitutions: [],
      unmatched: [],
    });
  });

  it('substitutes a card of the same name for a missing printing', () => {
    const result = readDeckList('3 Ultra Ball MEG 131');
    expect(result.cards.map((id) => CARD_DB[id].name)).toEqual(Array(3).fill('Ultra Ball'));
    expect(result.substitutions).toEqual([
      { line: '3 Ultra Ball MEG 131', id: result.cards[0], guessed: false },
    ]);
    expect(result.unmatched).toEqual([]);
  });

  it('says when the substitute is a guess between different cards of one name', () => {
    const [substitution] = readDeckList('1 Abra XYZ 999').substitutions;
    expect(substitution.guessed).toBe(true);
    // The requested set wins when it has a card of that name.
    expect(readDeckList('1 Abra TWM 999').cards).toEqual(['TWM-80']);
  });

  it('trusts the name over a number that belongs to another card', () => {
    expect(names('1 Ultra Ball TWM 80')).toEqual(['Ultra Ball']);
  });

  it('reads each line format', () =>
    eachRow(
      [
        ['1 Poke Pad POR 81', 'Poké Pad'],
        ['1 boss’s  orders MEG 114', "Boss's Orders"],
        ['1 Basic {D} Energy MEE 7', 'Darkness Energy'],
        ['1 Basic Fire Energy', 'Fire Energy'],
        ['1x Ultra Ball', 'Ultra Ball'],
        ['1 x Ultra Ball SVI 196', 'Ultra Ball'],
        ['* 1 Ultra Ball SVI 196', 'Ultra Ball'],
        ['1 Ultra Ball (SVI 196)', 'Ultra Ball'],
        ['1 Ultra Ball svi 0196 PH', 'Ultra Ball'],
        ['1 Fezandipiti ex PR-SV 123', 'Fezandipiti ex'],
      ],
      (line, name) => {
        expect(names(line)).toEqual([name]);
      },
    ));

  it('a PR-SV promo line finds the SVP printing, not another card of that name', () => {
    expect(parseDeckList('1 Pecharunt PR-SV 149')).toEqual(['SVP-149']);
  });

  it('ignores headers and reports the card lines it could not place', () => {
    const result = readDeckList(
      '﻿Pokémon: 1\r\n1 Abra TWM 80\r\n\r\nTrainer (1)\r\n1 Not A Card ABC 1\r\nTotal Cards: 2',
    );
    expect(result.cards).toEqual(['TWM-80']);
    expect(result.unmatched).toEqual(['1 Not A Card ABC 1']);
  });

  it('finds every card of the data by its own name and printing, and after an export', () => {
    const ids = CARD_LIST.map((card) => card.id);
    for (const card of CARD_LIST) {
      const [set, number] = card.id.split(/-(.*)/);
      expect(parseDeckList(`1 ${card.name} ${set} ${number}`)).toEqual([card.id]);
    }
    expect(parseDeckList(deckListText(ids)).sort()).toEqual([...ids].sort());
  });

  it('takes no more than a deck of one card from a line (a mistyped quantity)', () => {
    expect(parseDeckList('999999999 Lightning Energy')).toHaveLength(60);
  });

  // A deck that is not 60 cards can't be played.
  it('imports all 60 cards of every deck, guessing none', () =>
    eachRow(
      OPPONENT_DECKS.map((deck) => [deck.name, deck.deckList]),
      (_, deckList) => {
        const result = readDeckList(deckList);
        expect(result.unmatched).toEqual([]);
        expect(result.substitutions.filter((substitution) => substitution.guessed)).toEqual([]);
        expect(result.cards).toHaveLength(60);
      },
    ));

  it('imports the ten ASC decks card for card, and keeps their own cards out of the main game', () => {
    expect(SETTLED_ASC_DECKS).toHaveLength(10);
    for (const { name, deckList, cards } of SETTLED_ASC_DECKS) {
      const result = readDeckList(deckList, BOT_CARDS);
      expect(result.unmatched, name).toEqual([]);
      expect(result.substitutions.filter((one) => one.guessed), name).toEqual([]);
      expect(cards, name).toHaveLength(60);
    }
    for (const card of ASC_ONLY_CARDS) expect(isMainGameCard(card.id), card.id).toBe(false);
    expect(CARD_LIST.some((card) => card.ascOnly)).toBe(false);
  });

  it('has no deck name in both formats: the name finds the plan and the format', () => {
    const names = [...OPPONENT_DECKS, ...ASC_DECKS].map((deck) => deck.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
