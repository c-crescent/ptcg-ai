import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { applyAction, trainerUnavailableReason } from '../actions';
import { chooseAction } from '../../ai/bot';
import { searchChoices } from '../search';
import { CARD_LIST } from '../../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  withActive,
  withBench,
} from '../testUtils';
import type { CardDef, GameState, PokemonInPlay } from '../types';

const basic = (c: CardDef) => (c.subtypes ?? []).includes('Basic');
/** A Basic Pokémon with a Stage 1 that has no Abilities, and one with an Ability. */
const plainEvolution = CARD_LIST.find(
  (c) =>
    c.supertype === 'Pokemon' &&
    c.evolvesFrom &&
    !(c.abilities ?? []).length &&
    CARD_LIST.some((b) => b.name === c.evolvesFrom && basic(b)),
)!;
const base = CARD_LIST.find((c) => c.name === plainEvolution.evolvesFrom && basic(c))!;
const abilityEvolution = CARD_LIST.find(
  (c) => c.supertype === 'Pokemon' && c.evolvesFrom === base.name && (c.abilities ?? []).length > 0,
);
const other = CARD_LIST.find(
  (c) => c.supertype === 'Pokemon' && basic(c) && c.name !== base.name && !c.tags?.length,
)!;
const fire = basicEnergyOf('Fire')!.id;

function setup(
  name: string,
  {
    active,
    bench = [],
    deck = [],
    discard = [],
    turn = 4,
  }: {
    active: (state: GameState) => PokemonInPlay;
    bench?: ((state: GameState) => PokemonInPlay)[];
    deck?: string[];
    discard?: string[];
    turn?: number;
  },
) {
  let state = structuredClone(advanceTo(mainState('bot'), turn));
  const id = cardNamed(name).id;
  state = withActive(state, 'player', active(state));
  state = withBench(
    state,
    'player',
    bench.map((make) => make(state)),
  );
  state.players.player.hand = [id];
  state.players.player.deck = deck;
  state.players.player.discard = discard;
  return { state, id };
}
const play = (state: GameState, cardId: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'player', cardId });
const take = (state: GameState, picks: number[]) =>
  applyAction(state, { type: 'ResolveSearch', player: 'player', picks });
const choose = (state: GameState, picks: number[]) =>
  applyAction(state, { type: 'ResolveChoice', player: 'player', picks });
const valid = (state: GameState) =>
  searchChoices(state, state.pendingSearch!)
    .filter((c) => c.valid)
    .map((c) => c.cardId);

describe('Salvatore', () => {
  const deck = [
    fire,
    plainEvolution.id,
    ...(abilityEvolution ? [abilityEvolution.id] : []),
    other.id,
  ];
  const fresh = (state: GameState) => makeMon(base, { turnPlayed: state.turnNumber });

  it('finds a card with no Abilities that evolves from a Pokémon in play, and evolves it', () => {
    const { state, id } = setup('Salvatore', {
      active: fresh,
      deck,
    });
    state.players.player.active!.energyCards = [fire];
    state.players.player.active!.damageCounters = 2;
    const looking = play(state, id);
    expect(valid(looking)).toEqual([plainEvolution.id]); // not the one with an Ability
    const done = take(looking, [1]);
    const active = done.players.player.active!;
    expect(active.card.id).toBe(plainEvolution.id);
    expect(active.evolvedFrom).toEqual([base.id]);
    expect(active.energyCards).toEqual([fire]);
    expect(active.damageCounters).toBe(2);
    expect(done.players.player.deck).toHaveLength(deck.length - 1);
    expect(done.pendingChoice).toBeNull();
  });

  it('works on a Pokémon put into play this turn, which a normal evolution could not', () => {
    const { state, id } = setup('Salvatore', { active: fresh, deck });
    expect(trainerUnavailableReason(state, 'player', id)).toBeNull();
  });

  it('asks which Pokémon when two can evolve', () => {
    const { state, id } = setup('Salvatore', {
      active: fresh,
      bench: [fresh],
      deck,
    });
    const asked = take(play(state, id), [1]);
    expect(asked.pendingChoice!.options).toHaveLength(2);
    const done = choose(asked, [1]);
    expect(done.players.player.bench[0].card.id).toBe(plainEvolution.id);
    expect(done.players.player.active!.card.id).toBe(base.id);
  });

  it("can't evolve a Pokémon that already evolved this turn", () => {
    const { state, id } = setup('Salvatore', {
      active: (s) =>
        makeMon(base, { turnPlayed: s.turnNumber, evolvedFrom: [cardNamed(base.name).id] }),
      deck,
    });
    expect(trainerUnavailableReason(state, 'player', id)).toMatch(/can evolve/);
  });

  it('finding nothing is allowed', () => {
    const { state, id } = setup('Salvatore', { active: fresh, deck });
    const done = take(play(state, id), []);
    expect(done.players.player.active!.card.id).toBe(base.id);
  });

  it('may be used on the second player’s first turn, on a Pokémon from setup', () => {
    const { state, id } = setup('Salvatore', {
      active: (s) => makeMon(base, { turnPlayed: s.turnNumber - 2 }),
      deck,
      turn: 2,
    });
    expect(trainerUnavailableReason(state, 'player', id)).toBeNull();
  });

  it('needs a deck', () => {
    const { state, id } = setup('Salvatore', { active: fresh, deck: [] });
    expect(trainerUnavailableReason(state, 'player', id)).toBe('Your deck is empty');
  });

  it('the bot answers the search and the choice', () => {
    const { state, id } = setup('Salvatore', { active: fresh, bench: [fresh], deck });
    let next = play(state, id);
    for (let i = 0; i < 2; i += 1) {
      const after = applyAction(next, chooseAction(next, 'player'));
      expect(after).not.toBe(next);
      next = after;
    }
    expect(next.pendingChoice ?? next.pendingSearch).toBeFalsy();
  });
});

describe("Ogre's Mask", () => {
  const teal = cardNamed('Teal Mask Ogerpon ex');
  const hearth = cardNamed('Hearthflame Mask Ogerpon ex');
  const wellspring = cardNamed('Wellspring Mask Ogerpon ex');

  const options = {
    active: () => makeMon(teal, { turnPlayed: 1, energyCards: [fire] }),
    discard: [hearth.id, other.id],
  };

  it('switches an Ogerpon ex from the discard pile with one in play, keeping everything on it', () => {
    // (One Ogerpon ex in the discard pile and one in play: both picks are forced.)
    const { state, id } = setup("Ogre's Mask", options);
    state.players.player.active!.damageCounters = 3;
    const next = play(state, id);
    const active = next.players.player.active!;
    expect(active.card.id).toBe(hearth.id);
    expect(active.energyCards).toEqual([fire]);
    expect(active.damageCounters).toBe(3);
    expect(active.turnPlayed).toBe(1);
    expect(next.players.player.discard).toContain(teal.id);
    expect(next.players.player.discard).not.toContain(hearth.id);
    expect(next.pendingChoice).toBeNull();
  });

  it('can switch a Benched Ogerpon ex', () => {
    const { state, id } = setup("Ogre's Mask", {
      ...options,
      active: () => makeMon(other),
      bench: [() => makeMon(teal)],
    });
    expect(play(state, id).players.player.bench[0].card.id).toBe(hearth.id);
  });

  it('asks when there is more than one choice', () => {
    const { state, id } = setup("Ogre's Mask", {
      ...options,
      bench: [() => makeMon(wellspring)],
      discard: [hearth.id, hearth.id],
    });
    const fromDiscard = play(state, id);
    expect(fromDiscard.pendingChoice!.options).toHaveLength(2); // both copies in the discard pile
    const inPlay = choose(fromDiscard, [0]);
    expect(inPlay.pendingChoice!.options).toHaveLength(2); // both Ogerpon ex in play
    const next = choose(inPlay, [1]);
    expect(next.players.player.bench[0].card.id).toBe(hearth.id);
    expect(next.players.player.active!.card.id).toBe(teal.id);
  });

  it('needs an Ogerpon ex in the discard pile and one in play', () => {
    const noneInDiscard = setup("Ogre's Mask", { ...options, discard: [other.id] });
    expect(trainerUnavailableReason(noneInDiscard.state, 'player', noneInDiscard.id)).toMatch(
      /discard pile/,
    );
    const noneInPlay = setup("Ogre's Mask", { ...options, active: () => makeMon(other) });
    expect(trainerUnavailableReason(noneInPlay.state, 'player', noneInPlay.id)).toMatch(/in play/);
  });

  it('the bot answers the choice', () => {
    const { state, id } = setup("Ogre's Mask", {
      ...options,
      bench: [() => makeMon(wellspring)],
      discard: [hearth.id, hearth.id],
    });
    const asked = play(state, id);
    expect(applyAction(asked, chooseAction(asked, 'player'))).not.toBe(asked);
  });
});
