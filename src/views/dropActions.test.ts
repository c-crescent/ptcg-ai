import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import {
  dropOnActiveSpot,
  dropOnBench,
  dropOnPlayZone,
  dropOnPokemon,
  dropOnStadium,
  isDraggable,
  isPlayZoneCard,
  isStadiumCard,
} from './dropActions';
import { createInitialState, isBasicPokemon } from '../engine/actions';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  apply,
  basicEnergyOf,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { CardDef, GameState } from '../engine/types';

const card = (name: string, basic?: boolean): CardDef =>
  CARD_LIST.find(
    (c) =>
      c.name === name &&
      c.supertype === 'Pokemon' &&
      (basic === undefined || isBasicPokemon(c) === basic),
  )!;
const charcadet = card('Charcadet', true);
const ceruledge = CARD_LIST.find(
  (c) => c.name === 'Ceruledge ex' && c.evolvesFrom === 'Charcadet',
)!;
const solrock = card('Solrock', true);
const fire = basicEnergyOf('Fire')!;
const tools = CARD_LIST.filter((c) => c.supertype === 'Trainer' && c.subtypes?.includes('Tool'));
// An Item whose effect needs no answer, so it is done (and discarded) as soon as it is played.
const item = CARD_LIST.find((c) => c.name === 'Iron Defender')!;

/** The player's turn 3: a Charcadet Active (in play since turn 1) and a Solrock on the Bench. */
function turn3(hand: string[]): GameState {
  let state = advanceTo(mainState('player'), 3);
  expect(state.turn).toBe('player');
  state = withActive(state, 'player', makeMon(charcadet));
  state = withBench(state, 'player', [makeMon(solrock), makeMon(charcadet)]);
  return withHand(state, 'player', hand);
}

describe('what can be picked up', () => {
  it('Energy, Pokemon (Basic and Evolution) and Tools; not other Trainers', () => {
    expect(isDraggable(fire.id)).toBe(true);
    expect(isDraggable(charcadet.id)).toBe(true);
    expect(isDraggable(ceruledge.id)).toBe(true);
    expect(isDraggable(tools[0].id)).toBe(true);
    // Every card in hand can be picked up; Items and Supporters go to the play zone, Stadiums to theirs.
    expect(isDraggable(item.id)).toBe(true);
    expect(isDraggable('NOT-A-CARD')).toBe(false);
  });
});

describe('dropping Energy and Tools on a Pokemon', () => {
  it('attaches Energy to the Active or to a Benched Pokemon', () => {
    const state = turn3([fire.id]);
    expect(dropOnPokemon('active')(state, fire.id)).toEqual({
      type: 'AttachEnergy',
      player: 'player',
      cardId: fire.id,
      target: 'active',
    });
    expect(dropOnPokemon(1)(state, fire.id)).toEqual({
      type: 'AttachEnergy',
      player: 'player',
      cardId: fire.id,
      target: 1,
    });
    expect(dropOnPokemon(5)(state, fire.id)).toBeNull(); // nothing there
  });

  it('is not allowed a second time in a turn, or for a card not in hand', () => {
    let state = turn3([fire.id, fire.id]);
    state = apply(state, {
      type: 'AttachEnergy',
      player: 'player',
      cardId: fire.id,
      target: 'active',
    });
    expect(dropOnPokemon('active')(state, fire.id)).toBeNull();
    expect(dropOnPokemon('active')(turn3([]), fire.id)).toBeNull();
  });

  it('attaches a Tool, but not to a Pokemon that already has one', () => {
    let state = turn3([tools[0].id, tools[1].id]);
    expect(dropOnPokemon(0)(state, tools[0].id)).toEqual({
      type: 'AttachTool',
      player: 'player',
      cardId: tools[0].id,
      target: 0,
    });
    state = apply(state, { type: 'AttachTool', player: 'player', cardId: tools[0].id, target: 0 });
    expect(dropOnPokemon(0)(state, tools[1].id)).toBeNull();
    expect(dropOnPokemon('active')(state, tools[1].id)).not.toBeNull();
  });

  it('only on your own turn', () => {
    const state = turn3([fire.id]);
    const theirs = { ...state, turn: 'bot' as const };
    expect(dropOnPokemon('active')(theirs, fire.id)).toBeNull();
  });
});

describe('dragging an Evolution card onto a Pokemon (evolving)', () => {
  it('evolves a Pokemon it evolves from: the Active or a Benched one', () => {
    const state = turn3([ceruledge.id]);
    expect(dropOnPokemon('active')(state, ceruledge.id)).toEqual({
      type: 'Evolve',
      player: 'player',
      cardId: ceruledge.id,
      target: 'active',
    });
    expect(dropOnPokemon(1)(state, ceruledge.id)).toEqual({
      type: 'Evolve',
      player: 'player',
      cardId: ceruledge.id,
      target: 1,
    });
  });

  it('only accepts the right pre-evolution (the exact "Evolves from" name)', () => {
    const state = turn3([ceruledge.id]);
    expect(dropOnPokemon(0)(state, ceruledge.id)).toBeNull(); // a Solrock is not a Charcadet
  });

  it('is refused for a Pokemon that came into play this turn, and on either first turn', () => {
    let state = turn3([ceruledge.id]);
    state = withBench(state, 'player', [makeMon(charcadet, { turnPlayed: state.turnNumber })]);
    expect(dropOnPokemon(0)(state, ceruledge.id)).toBeNull();

    let early = withActive(mainState('player'), 'player', makeMon(charcadet));
    early = withHand(early, 'player', [ceruledge.id]);
    expect(early.turnNumber).toBe(1);
    expect(dropOnPokemon('active')(early, ceruledge.id)).toBeNull();
  });

  it('does the same thing as the click-then-click flow: the drop yields the engine Evolve action', () => {
    const state = turn3([ceruledge.id]);
    const dropped = apply(state, dropOnPokemon('active')(state, ceruledge.id)!);
    const clicked = apply(state, {
      type: 'Evolve',
      player: 'player',
      cardId: ceruledge.id,
      target: 'active',
    });
    expect(dropped.players.player.active!.card.id).toBe(ceruledge.id);
    expect(dropped.players.player.active!.evolvedFrom).toEqual([charcadet.id]);
    expect(dropped.players.player.hand).toEqual(clicked.players.player.hand);
  });

  it('an Evolution card is never accepted by the Bench or the Active spot (it needs a Pokemon)', () => {
    const state = turn3([ceruledge.id]);
    expect(dropOnBench(state, ceruledge.id)).toBeNull();
    expect(dropOnActiveSpot(state, ceruledge.id)).toBeNull();
  });
});

describe('dropping a Basic Pokemon', () => {
  it('benches it during your turn while there is room', () => {
    const state = turn3([solrock.id]);
    expect(dropOnBench(state, solrock.id)).toEqual({
      type: 'PlayBasicToBench',
      player: 'player',
      cardId: solrock.id,
    });
    const full = withBench(
      state,
      'player',
      Array.from({ length: 5 }, () => makeMon(solrock)),
    );
    expect(dropOnBench(full, solrock.id)).toBeNull();
  });

  it('cannot go on the Active spot during the game (it is already taken)', () => {
    expect(dropOnActiveSpot(turn3([solrock.id]), solrock.id)).toBeNull();
  });

  it('during setup: onto the Bench, or onto the Active spot (replacing it)', () => {
    // A seed where the opening hand has several Basic Pokémon (a lone Basic is placed automatically).
    const basicCount = (s: ReturnType<typeof createInitialState>) =>
      s.players.player.hand.filter((id) => isBasicPokemon(CARD_LIST.find((c) => c.id === id)!))
        .length;
    // (The hands are drawn once who goes first is chosen.)
    const dealt = (seed: number) => {
      const fresh = createInitialState(seed);
      return apply(fresh, {
        type: 'ChooseFirst',
        player: fresh.setup!.coinWinner,
        first: 'player',
      });
    };
    let seed = 11;
    while (basicCount(dealt(seed)) < 2 && seed < 1000) seed += 1;
    const state = dealt(seed);
    expect(basicCount(state)).toBeGreaterThanOrEqual(2);
    const basic = state.players.player.hand.find((id) =>
      isBasicPokemon(CARD_LIST.find((c) => c.id === id)!),
    )!;
    expect(dropOnActiveSpot(state, basic)).toEqual({
      type: 'SetActive',
      player: 'player',
      cardId: basic,
    });
    expect(dropOnBench(state, basic)).toEqual({
      type: 'PlayBasicToBench',
      player: 'player',
      cardId: basic,
    });
    // Energy and Tools can't be dropped during setup.
    expect(dropOnPokemon('active')(state, fire.id)).toBeNull();
  });

  it('during setup nothing is accepted before the first-player choice, or once ready', () => {
    // (No hand is drawn before the choice: a Basic from the deck stands in for one.)
    const fresh = createInitialState(11);
    expect(fresh.players.player.hand).toEqual([]);
    const basic = fresh.players.player.deck.find((id) =>
      isBasicPokemon(CARD_LIST.find((c) => c.id === id)!),
    )!;
    expect(dropOnBench(fresh, basic)).toBeNull();
    expect(dropOnActiveSpot(fresh, basic)).toBeNull();
  });
});

describe('the play zone (Items, Supporters) and the Stadium zone', () => {
  const supporter = CARD_LIST.find(
    (c) => c.supertype === 'Trainer' && c.subtypes?.includes('Supporter'),
  )!;
  const supporter2 = CARD_LIST.find(
    (c) => c.supertype === 'Trainer' && c.subtypes?.includes('Supporter') && c.id !== supporter.id,
  )!;
  const stadium = CARD_LIST.find(
    (c) => c.supertype === 'Trainer' && c.subtypes?.includes('Stadium'),
  )!;
  const playAction = (cardId: string) => ({ type: 'UseTrainer', player: 'player', cardId });

  it('knows which cards belong there', () => {
    expect(isPlayZoneCard(item.id)).toBe(true);
    expect(isPlayZoneCard(supporter.id)).toBe(true);
    expect(isPlayZoneCard(stadium.id)).toBe(false);
    expect(isStadiumCard(stadium.id)).toBe(true);
    expect(isStadiumCard(item.id)).toBe(false);
    expect(isPlayZoneCard(tools[0].id)).toBe(false); // Tools attach to a Pokemon
    expect(isPlayZoneCard(fire.id)).toBe(false);
    expect(isPlayZoneCard(charcadet.id)).toBe(false);
  });

  it('plays an Item or a Supporter dropped there, as the click does', () => {
    const state = turn3([item.id, supporter.id]);
    expect(dropOnPlayZone(state, item.id)).toEqual(playAction(item.id));
    expect(dropOnPlayZone(state, supporter.id)).toEqual(playAction(supporter.id));
    const played = apply(state, dropOnPlayZone(state, item.id)!);
    expect(played.players.player.discard).toContain(item.id);
    expect(played.players.player.hand).not.toContain(item.id);
  });

  it('refuses a second Supporter in the same turn', () => {
    let state = turn3([supporter.id, supporter2.id]);
    state = apply(state, dropOnPlayZone(state, supporter.id)!);
    expect(dropOnPlayZone(state, supporter2.id)).toBeNull();
  });

  it('refuses a Supporter for the first player on turn 1, but not an Item', () => {
    const first = withHand(mainState('player'), 'player', [supporter.id, item.id]);
    expect(first.turnNumber).toBe(1);
    expect(dropOnPlayZone(first, supporter.id)).toBeNull();
    expect(dropOnPlayZone(first, item.id)).not.toBeNull();
  });

  it('plays a Stadium, but not one with the name of the Stadium already in play', () => {
    let state = turn3([stadium.id]);
    expect(dropOnStadium(state, stadium.id)).toEqual(playAction(stadium.id));
    state = apply(state, dropOnStadium(state, stadium.id)!);
    expect(state.stadium).toBe(stadium.id);
    state = withHand(advanceTo(state, 5), 'player', [stadium.id]);
    expect(dropOnStadium(state, stadium.id)).toBeNull();
  });

  it("each zone refuses the other one's cards", () => {
    const state = turn3([stadium.id, item.id]);
    expect(dropOnPlayZone(state, stadium.id)).toBeNull();
    expect(dropOnStadium(state, item.id)).toBeNull();
  });

  it('does not accept Energy, Pokemon or Tools, and only works on your own turn', () => {
    const state = turn3([fire.id, charcadet.id, tools[0].id, item.id]);
    expect(dropOnPlayZone(state, fire.id)).toBeNull();
    expect(dropOnPlayZone(state, charcadet.id)).toBeNull();
    expect(dropOnPlayZone(state, tools[0].id)).toBeNull();
    expect(dropOnPlayZone({ ...state, turn: 'bot' as const }, item.id)).toBeNull();
  });
});
