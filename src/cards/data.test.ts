import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { CARD_LIST, damageLabel } from './data';
import type { CardDef } from '../engine/types';

const byName = (name: string): CardDef => {
  const card = CARD_LIST.find((candidate) => candidate.name === name);
  if (!card) throw new Error(`card not found: ${name}`);
  return card;
};

const pokemon = CARD_LIST.filter((card) => card.supertype === 'Pokemon');
const isEvolution = (card: CardDef) =>
  card.subtypes?.includes('Stage 1') || card.subtypes?.includes('Stage 2');

describe('card data', () => {
  it('gives every Stage 1 / Stage 2 Pokemon an evolvesFrom', () => {
    const missing = pokemon.filter((card) => isEvolution(card) && !card.evolvesFrom);
    expect(missing.map((card) => card.id)).toEqual([]);
  });

  it('never gives a Basic Pokemon an evolvesFrom', () => {
    const wrong = pokemon.filter((card) => card.subtypes?.includes('Basic') && card.evolvesFrom);
    expect(wrong.map((card) => card.id)).toEqual([]);
  });

  it('matches evolution lines from the rulebook examples', () => {
    expect(byName('Ceruledge ex').evolvesFrom).toBe('Charcadet');
    // Mega Evolution ex evolve from the base Pokemon's pre-evolution (rulebook p.23).
    expect(byName('Mega Abomasnow ex').evolvesFrom).toBe('Snover');
    // Some Mega Evolution ex are Basic and can be played directly.
    expect(byName('Mega Kangaskhan ex').evolvesFrom).toBeUndefined();
  });

  it('assigns Prize values: Mega ex 3, ex 2, others 1', () => {
    for (const card of pokemon) {
      const expected = /^Mega .+ ex$/.test(card.name) ? 3 : / (ex|EX)$/.test(card.name) ? 2 : 1;
      expect(card.prizeValue, card.id).toBe(expected);
    }
    expect(byName('Charcadet').prizeValue).toBe(1);
    expect(byName('Fezandipiti ex').prizeValue).toBe(2);
    expect(byName('Mega Abomasnow ex').prizeValue).toBe(3);
  });

  it('tags rule-box cards', () => {
    expect(byName('Ceruledge ex').tags).toEqual(expect.arrayContaining(['ex', 'Tera']));
    expect(byName('Mega Abomasnow ex').tags).toEqual(expect.arrayContaining(['Mega', 'ex']));
    expect(byName('Charcadet').tags).toBeUndefined();
    expect(CARD_LIST.some((card) => card.tags?.includes('ACE SPEC'))).toBe(true);
  });

  it('lists abilities and keeps them in the card text', () => {
    const fezandipiti = byName('Fezandipiti ex');
    expect(fezandipiti.abilities?.map((ability) => ability.name)).toEqual(['Flip the Script']);
    expect(fezandipiti.text).toContain('Flip the Script:');
    for (const card of CARD_LIST) {
      for (const ability of card.abilities ?? []) {
        expect(card.text, card.id).toContain(ability.name);
        expect(ability.effect, card.id).not.toMatch(/<[a-z/]|\{[A-Z]\}/i);
      }
    }
  });
});

describe('attack damage as printed', () => {
  const label = (card: string, attack: string) =>
    damageLabel(byName(card).attacks!.find((a) => a.name === attack)!);

  it('keeps the mark of damage that is not fixed, and the number the engine uses', () => {
    expect(label('Mega Excadrill ex', 'Maximum Drilling')).toBe('200+');
    expect(label('Mega Excadrill ex', 'Undermine')).toBe('90');
    expect(label('Aggron', 'Angry Slam')).toBe('50×');
    expect(byName('Aggron').attacks!.find((a) => a.name === 'Angry Slam')!.damage).toBe(50);
  });

  it('shows nothing for an attack with no damage', () => {
    expect(label('Kyurem', 'Trifrost')).toBeUndefined();
  });
});
