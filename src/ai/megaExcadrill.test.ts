import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, createInitialState } from '../engine/actions';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { OPPONENT_DECKS } from '../opponents';
import {
  advanceTo,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { CardDef, GameState, PokemonInPlay } from '../engine/types';
import { chooseAction, choosePromotion, chooseSetupAction } from './bot';
import { attackerEnergy, energyGoal, planFor } from './plan';
import { megaExcadrill } from './strategy/megaExcadrill';
import { usableAttacks } from './situation';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!.id;
const ENERGY = named('Metal Energy');
const mon = (name: string, energy = 0): PokemonInPlay =>
  makeMon(CARD_DB[named(name)], { energyCards: Array(energy).fill(ENERGY) });
const dummy = (hp = 990, extra: Partial<CardDef> = {}): PokemonInPlay =>
  makeMon({
    ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
    hp,
    weakness: undefined,
    resistance: undefined,
    abilities: undefined,
    attacks: [],
    ...extra,
  } as CardDef);

const deckOf = (name: string) => OPPONENT_DECKS.find((d) => d.name === name)!.cards;
/** The bot's turn (its `turn`th), playing Mega Excadrill, with the deck as it is in a game less what is held. */
function game(
  active: PokemonInPlay,
  bench: PokemonInPlay[],
  hand: string[],
  { turn = 2, theirs = dummy(), against = 'Mega Venusaur' } = {},
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 2 * turn - 1));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: 'Mega Excadrill' };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', hand);
  const held = [...hand, active.card.id, ...bench.map((p) => p.card.id)];
  const rest = deckOf('Mega Excadrill').slice();
  for (const id of held) rest.splice(rest.indexOf(id) >= 0 ? rest.indexOf(id) : rest.length, 1);
  state.players.bot.deck = rest;
  state = withActive(state, 'player', theirs);
  state = withBench(state, 'player', [dummy()]);
  state.deckLists = { player: deckOf(against), bot: deckOf('Mega Excadrill') };
  return state;
}

const PETREL = named("Team Rocket's Petrel");
const TROLLEY = named('Precious Trolley');
const POKEGEAR = named('Pokégear 3.0');
const BROCK = named("Brock's Scouting");
const POFFIN = named('Buddy-Buddy Poffin');

const taken = (state: GameState, names: string[]) => {
  let now = state;
  for (let i = 0; i < 6 && (now.pendingSearch || now.pendingChoice || now.pendingAttach); i += 1) {
    now = applyAction(now, chooseAction(now, 'bot'));
  }
  const gone = (zone: 'hand' | 'bench') =>
    names.filter((name) =>
      zone === 'hand'
        ? now.players.bot.hand.some((id) => CARD_DB[id].name === name)
        : now.players.bot.bench.some((p) => p.card.name === name),
    );
  return { hand: gone('hand'), bench: gone('bench'), state: now };
};

describe('the Mega Excadrill plan', () => {
  it('is written for cards the deck has', () => {
    expect(planFor(game(mon('Drilbur'), [], []), 'bot')).toMatchObject({
      deck: megaExcadrill.deck,
    });
  });

  it('plays Petrel to find Precious Trolley, and takes it', () => {
    let state = game(mon('Drilbur'), [mon('Beldum')], [PETREL, BROCK]);
    const action = chooseAction(state, 'bot');
    expect(action).toMatchObject({ type: 'UseTrainer', cardId: PETREL });
    state = applyAction(state, action);
    state = applyAction(state, chooseAction(state, 'bot'));
    expect(state.players.bot.hand.map((id) => CARD_DB[id].name)).toContain('Precious Trolley');
  });

  it('uses Pokégear to find the Petrel that finds the Trolley', () => {
    let state = game(mon('Drilbur'), [mon('Beldum')], [POKEGEAR]);
    // (A Petrel among the 7 cards it looks at.)
    const deck = state.players.bot.deck;
    deck.unshift(...deck.splice(deck.indexOf(PETREL), 1));
    state = applyAction(state, chooseAction(state, 'bot'));
    expect(state.pendingSearch).toBeTruthy();
    const found = taken(state, ["Team Rocket's Petrel", 'Judge', "Brock's Scouting"]);
    expect(found.hand).toContain("Team Rocket's Petrel");
  });

  it('puts Genesect ex, Beldum and Drilbur on the Bench with the Trolley', () => {
    const state = game(mon('Drilbur'), [mon('Beldum')], [TROLLEY]);
    const after = taken(applyAction(state, chooseAction(state, 'bot')), [
      'Genesect ex',
      'Beldum',
      'Drilbur',
      'Fezandipiti ex',
      'Mega Skarmory ex',
    ]);
    expect(after.bench).toEqual(expect.arrayContaining(['Genesect ex', 'Beldum']));
    expect(after.bench).not.toContain('Fezandipiti ex'); // after a Knock Out, not now
    expect(after.bench).not.toContain('Mega Skarmory ex'); // late, not now
    // No more Beldum than the board has places for (3), counting the one already in play.
    expect(
      after.state.players.bot.bench.filter((p) => p.card.name === 'Beldum').length,
    ).toBeLessThanOrEqual(3);
  });

  it("takes Genesect ex and one more with Brock's Scouting, not the Excadrill it would wait for", () => {
    const state = game(mon('Drilbur'), [mon('Beldum')], [BROCK]);
    const after = taken(applyAction(state, chooseAction(state, 'bot')), [
      'Genesect ex',
      'Mega Excadrill ex',
      'Beldum',
      'Drilbur',
    ]);
    expect(after.hand).toContain('Genesect ex');
    expect(after.hand).not.toContain('Mega Excadrill ex');
  });

  it('falls back to Poffin when the Trolley is gone, and Genesect finds Metang and Excadrill', () => {
    const noTrolley = game(mon('Drilbur'), [mon('Beldum')], [PETREL, POFFIN]);
    noTrolley.players.bot.deck = noTrolley.players.bot.deck.filter((id) => id !== TROLLEY);
    // Trolley is not to be had: Poffin is played (an Item, before the Supporter) rather than Petrel first.
    expect(chooseAction(noTrolley, 'bot')).toMatchObject({ type: 'UseTrainer', cardId: POFFIN });
    const signal = game(mon('Drilbur'), [mon('Genesect ex'), mon('Beldum')], []);
    const state = applyAction(signal, {
      type: 'UseAbility',
      player: 'bot',
      target: 0,
      abilityIndex: 0,
    });
    const found = taken(state, ['Mega Excadrill ex', 'Metang', 'Metagross']);
    expect(found.state.players.bot.hand.map((id) => CARD_DB[id].name)).toEqual([
      'Metang',
      'Metang',
    ]);
  });

  describe('Metal Maker pays the retreat', () => {
    const METAL = named('Metal Energy');
    /** Genesect ex in the way (no Energy), a ready Mega Excadrill ex and a Metang on the Bench; the top 4 are Energy. */
    const blocked = (hp = 150) => {
      const state = game(mon('Genesect ex'), [mon('Mega Excadrill ex', 3), mon('Metang')], [], {
        turn: 3,
        theirs: dummy(hp),
      });
      state.players.bot.deck = [METAL, METAL, METAL, METAL, ...state.players.bot.deck];
      return state;
    };

    it('puts the Energy it finds on the Active, to pay the retreat, and then retreats', () => {
      const used = applyAction(blocked(), {
        type: 'UseAbility',
        player: 'bot',
        target: 1,
        abilityIndex: 0,
      });
      let now = used;
      for (let i = 0; i < 8 && now.pendingAttach; i += 1)
        now = applyAction(now, chooseAction(now, 'bot'));
      expect(now.players.bot.active!.energyCards.length).toBe(2); // Genesect ex retreats for 2
      expect(
        now.players.bot.bench.find((p) => p.card.name === 'Mega Excadrill ex')!.energyCards,
      ).toHaveLength(5); // the other 2 go to the Excadrill, up to its benchmark of 5
      expect(chooseAction(now, 'bot')).toMatchObject({ type: 'Retreat', benchIndex: 0 });
    });

    it("pays the retreat with the turn's Energy when it is the last one needed", () => {
      const state = game(mon('Genesect ex', 1), [mon('Mega Excadrill ex', 3)], [METAL], {
        turn: 3,
        theirs: dummy(990),
      });
      expect(chooseAction(state, 'bot')).toMatchObject({
        type: 'AttachEnergy',
        cardId: METAL,
        target: 'active',
      });
    });

    it('sets the attacker up first, and pays the retreat with what is left', () => {
      const state = game(mon('Genesect ex'), [mon('Mega Excadrill ex', 1), mon('Metang')], [], {
        turn: 3,
        theirs: dummy(990),
      });
      state.players.bot.deck = [METAL, METAL, METAL, METAL, ...state.players.bot.deck];
      let now = applyAction(state, {
        type: 'UseAbility',
        player: 'bot',
        target: 1,
        abilityIndex: 0,
      });
      for (let i = 0; i < 8 && now.pendingAttach; i += 1) {
        now = applyAction(now, chooseAction(now, 'bot'));
      }
      const excadrill = now.players.bot.bench.find((p) => p.card.name === 'Mega Excadrill ex')!;
      expect(excadrill.energyCards.length).toBeGreaterThanOrEqual(2); // ready to attack
      expect(now.players.bot.active!.energyCards).toHaveLength(2); // the retreat
    });
  });

  describe('thinning before Metal Maker', () => {
    const METAL = named('Metal Energy');

    it('plays the searches before looking at the top of the deck with Metal Maker', () => {
      const state = game(mon('Beldum'), [mon('Metang'), mon('Genesect ex')], [TROLLEY, PETREL]);
      // The Item that searches goes first; Metal Maker (bench 0) is not used while it is in hand.
      expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseTrainer', cardId: TROLLEY });
    });

    it('uses Metal Maker once nothing is left to search with', () => {
      const state = game(mon('Beldum'), [mon('Metang'), mon('Genesect ex')], [METAL]);
      expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseAbility', target: 0 });
    });
  });

  describe('Kieran, with both choices weighed', () => {
    const KIERAN = named('Kieran');
    const play = (state: GameState) => {
      let now = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: KIERAN });
      for (let i = 0; i < 4 && now.pendingChoice; i += 1)
        now = applyAction(now, chooseAction(now, 'bot'));
      return now;
    };

    it('switches into a set-up Excadrill that waits behind a Metang that cannot retreat', () => {
      const state = game(mon('Metang'), [mon('Mega Excadrill ex', 3)], [KIERAN], {
        turn: 3,
        theirs: dummy(150),
      });
      expect(play(state).players.bot.active!.card.name).toBe('Mega Excadrill ex');
    });

    it('takes the damage when the Active is the one attacking', () => {
      const state = game(mon('Mega Excadrill ex', 3), [mon('Metang')], [KIERAN], {
        turn: 3,
        theirs: dummy(150),
      });
      const now = play(state);
      expect(now.players.bot.active!.card.name).toBe('Mega Excadrill ex');
    });
  });

  it('shuffles every Energy it may back with Energy Recycler, and waits for more than one', () => {
    const recycler = named('Energy Recycler');
    const facing = (discarded: number) => {
      const state = game(mon('Metang'), [mon('Genesect ex')], [recycler]);
      state.players.bot.discard = Array(discarded).fill(ENERGY);
      state.players.bot.deck = [...state.players.bot.deck.filter((id) => id !== ENERGY), ...Array(9).fill(ENERGY)];
      return state;
    };
    const played = (state: GameState) => {
      let now = state;
      for (let i = 0; i < 20 && now.turn === 'bot' && now.players.bot.hand.includes(recycler); i += 1)
        now = applyAction(now, chooseAction(now, 'bot'));
      while (now.pendingChoice) now = applyAction(now, chooseAction(now, 'bot'));
      return now.players.bot;
    };
    expect(played(facing(6)).discard.filter((id) => id === ENERGY)).toHaveLength(1);
    expect(played(facing(1)).hand).toContain(recycler);
  });

  it('keeps a Beldum in hand that Phantom Dive would make their last Prize, with the Active falling to it', () => {
    const state = game(mon('Fezandipiti ex'), [mon('Metang')], [named('Beldum')], {
      turn: 4,
      theirs: makeMon(CARD_DB[named('Dragapult ex')], {
        energyCards: [named('Fire Energy'), named('Psychic Energy')],
      }),
      against: 'Dragapult',
    });
    state.players.bot.active!.damageCounters = 5;
    state.stadium = named('Risky Ruins');
    state.stadiumOwner = 'player';
    const benches = (prizes: number) => {
      let now: GameState = structuredClone(state);
      now.players.player.prizes = now.players.player.prizes.slice(0, prizes);
      for (let i = 0; i < 20 && now.turn === 'bot'; i += 1) now = applyAction(now, chooseAction(now, 'bot'));
      return now.players.bot.bench.some((p) => p.card.name === 'Beldum');
    };
    expect(benches(6)).toBe(true);
    expect(benches(3)).toBe(false);
  });

  it('takes the third Beldum before the second Drilbur', () => {
    // One place left on the Bench.
    const state = game(
      mon('Genesect ex'),
      [mon('Beldum'), mon('Drilbur'), mon('Beldum'), mon('Fezandipiti ex')],
      [POFFIN],
    );
    const used = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: POFFIN });
    const bench = taken(used, []).state.players.bot.bench.map((p) => p.card.name);
    expect(bench.filter((name) => name === 'Beldum')).toHaveLength(3);
  });

  it('benches no second Genesect ex, unless the first can be Knocked Out or the Active is alone', () => {
    const GENESECT = named('Genesect ex');
    /** Whether it is benched, once the bot is past its searches. */
    const second = (bench: PokemonInPlay[], theirs?: PokemonInPlay) => {
      let state = game(mon('Genesect ex'), bench, [GENESECT], { theirs });
      for (let i = 0; i < 8; i += 1) {
        const action = chooseAction(state, 'bot');
        if (action.type === 'PlayBasicToBench' && action.cardId === GENESECT) return true;
        if (action.type === 'Attack' || action.type === 'EndTurn') break;
        state = applyAction(state, action);
      }
      return false;
    };
    const hitter = dummy(990, { attacks: [{ name: 'Smash', cost: [], damage: 300, text: '' }] });
    expect(second([mon('Beldum')], hitter)).toBe(true);
    expect(second([mon('Beldum')])).toBe(false);
    expect(second([])).toBe(true);
  });

  it('gives Fezandipiti ex its Energy first while they have a Dreepy line', () => {
    const target = (against: string) => {
      const state = game(
        mon('Drilbur'),
        [mon('Mega Excadrill ex'), mon('Fezandipiti ex')],
        [ENERGY],
        { against },
      );
      return attackerEnergy(state, 'bot', megaExcadrill)?.target;
    };
    expect(target('Dragapult')).toBe(1);
    expect(target('Mega Venusaur')).toBe(0);
  });

  it('aims Cruel Arrow at a Drakloak with Energy, then a Drakloak, then a Dreepy', () => {
    const aim = (bench: PokemonInPlay[]) => {
      let state = game(mon('Fezandipiti ex', 3), [], []);
      state = withBench(state, 'player', bench);
      state = applyAction(state, { type: 'Attack', player: 'bot', attackIndex: 0 });
      const action = chooseAction(state, 'bot');
      if (action.type !== 'ResolveChoice') return null;
      const option = state.pendingChoice!.options[action.picks[0]];
      return option.kind === 'pokemon' ? option.slot : null;
    };
    const weak = dummy(30);
    expect(aim([weak, mon('Dreepy'), mon('Drakloak'), mon('Drakloak', 1)])).toBe(2 + 1);
    expect(aim([weak, mon('Dreepy'), mon('Drakloak')])).toBe(2);
    expect(aim([weak, mon('Dreepy')])).toBe(1);
  });

  it('does not search for Petrel with Petrel', () => {
    let state = game(mon('Drilbur'), [mon('Beldum')], [PETREL]);
    state = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: PETREL });
    state = applyAction(state, chooseAction(state, 'bot'));
    const hand = state.players.bot.hand.map((id) => CARD_DB[id].name);
    expect(hand).toHaveLength(1);
    expect(hand).not.toContain("Team Rocket's Petrel");
  });

  it('takes with Petrel: an Item, or Boss when it takes the game', () => {
    const found = (active: PokemonInPlay, bench: PokemonInPlay[], without: string[] = []) => {
      let state = game(active, bench, [PETREL], { turn: 4 });
      // (Nothing of theirs for Watchtower to shut off.)
      state.deckLists!.player = Array(40).fill(ENERGY);
      state.players.bot.deck = state.players.bot.deck.filter(
        (id) => !without.includes(CARD_DB[id].name),
      );
      state = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: PETREL });
      state = applyAction(state, chooseAction(state, 'bot'));
      return state.players.bot.hand.map((id) => CARD_DB[id].name);
    };
    const full = () => [
      mon('Metang'),
      mon('Metang'),
      mon('Metang'),
      mon('Genesect ex'),
      mon('Drilbur'),
    ];
    expect(found(mon('Mega Excadrill ex', 3), full())).toEqual(['Pokégear 3.0']);
  });

  it('does not fetch Precious Trolley with one Bench space and a Poffin in hand', () => {
    const bench = [mon('Genesect ex'), mon('Metang'), mon('Metang'), mon('Drilbur')];
    let state = game(mon('Mega Excadrill ex', 4), bench, [PETREL, POFFIN], { turn: 4 });
    state = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: PETREL });
    state = applyAction(state, chooseAction(state, 'bot'));
    expect(state.players.bot.hand).not.toContain(TROLLEY);
  });

  it('holds Kieran unless its damage is what Knocks Out their ex', () => {
    const KIERAN = named('Kieran');
    const played = (attacker: PokemonInPlay, theirs: PokemonInPlay) => {
      const action = chooseAction(game(attacker, [], [KIERAN], { turn: 3, theirs }), 'bot');
      return action.type === 'UseTrainer' && action.cardId === KIERAN;
    };
    const theirEx = (hp = 220) => dummy(hp, { tags: ['ex'] });
    expect(played(mon('Mega Excadrill ex', 3), theirEx())).toBe(true);
    expect(played(mon('Mega Excadrill ex', 3), dummy(220, { tags: [] }))).toBe(false);
    // 230 is short of 300; 200 Knocks Out 200 without help.
    expect(played(mon('Mega Excadrill ex', 3), theirEx(300))).toBe(false);
    expect(played(mon('Mega Excadrill ex', 3), theirEx(200))).toBe(false);
    expect(played(mon('Fezandipiti ex', 3), theirEx())).toBe(false);
  });

  describe('promotion after a Knock Out', () => {
    const promoted = (prizes: number) => {
      const state = game(
        mon('Drilbur'),
        [mon('Metang'), mon('Mega Excadrill ex'), mon('Metang'), mon('Beldum')],
        [ENERGY],
        { turn: 3 },
      );
      state.players.player.prizes = state.players.player.prizes.slice(0, prizes);
      state.players.bot.active = null;
      const action = choosePromotion(
        { ...state, phase: 'promotion', pendingPromotions: ['bot'] },
        'bot',
      );
      return action?.type === 'Promote' ? action.benchIndex : null;
    };

    it('sends up the hardest hitter when any Knock Out wins them the game', () => {
      expect(promoted(1)).toBe(1);
    });

    it("sends up the unready Excadrill when next turn's Energy should let it attack", () => {
      expect(promoted(5)).toBe(1);
    });
  });

  describe('promotion with Mega Excadrill ex in hand', () => {
    const EXCADRILL = named('Mega Excadrill ex');
    /** Who goes up on the opponent's turn, by name. */
    const promoted = (bench: PokemonInPlay[], hand: string[]) => {
      const state = game(mon('Drilbur'), bench, hand, { turn: 3 });
      state.players.bot.active = null;
      const action = choosePromotion(
        { ...state, turn: 'player', phase: 'promotion', pendingPromotions: ['bot'] },
        'bot',
      );
      return action?.type === 'Promote' ? bench[action.benchIndex].card.name : null;
    };

    it('sends up the Drilbur that evolves and attacks next turn, not a Metang or Beldum', () => {
      expect(promoted([mon('Metang'), mon('Drilbur', 3), mon('Beldum')], [EXCADRILL])).toBe(
        'Drilbur',
      );
      expect(promoted([mon('Metang', 1), mon('Drilbur', 1)], [EXCADRILL, ENERGY])).toBe('Drilbur');
    });

    it('keeps the Drilbur back when it could not attack, or the Excadrill is not in hand', () => {
      expect(promoted([mon('Beldum'), mon('Drilbur')], [EXCADRILL])).toBe('Beldum');
      expect(promoted([mon('Beldum'), mon('Drilbur', 3)], [ENERGY])).toBe('Beldum');
    });

    it('does not send up a 2-Prize Pokemon to spare a Drilbur that could not attack', () => {
      expect(promoted([mon('Genesect ex'), mon('Drilbur')], [EXCADRILL])).toBe('Drilbur');
    });
  });

  describe('the starting Active', () => {
    const active = (hand: string[]) => {
      let state = createInitialState(7, {
        playerDeck: deckOf('Mega Venusaur'),
        botDeck: deckOf('Mega Excadrill'),
        deckNames: { player: 'Mega Venusaur', bot: 'Mega Excadrill' },
      });
      state = withHand(state, 'bot', hand.map(named));
      state.players.bot.active = null;
      const action = chooseSetupAction({ ...state, firstPlayer: 'bot' }, 'bot');
      return action?.type === 'SetActive' ? CARD_DB[action.cardId].name : null;
    };

    it('is Drilbur over the other Basics', () => {
      expect(active(['Beldum', 'Genesect ex', 'Drilbur', 'Fezandipiti ex'])).toBe('Drilbur');
    });

    it('is Beldum when there is no Drilbur', () => {
      expect(active(['Genesect ex', 'Beldum', 'Mega Skarmory ex'])).toBe('Beldum');
    });

    it('is an ex Pokemon only when nothing else is in the hand', () => {
      expect(active(['Genesect ex', 'Mega Skarmory ex'])).not.toBeNull();
    });
  });

  describe('thinning with free searches', () => {
    it("takes two cards with Genesect ex's search even when the board has no place for them", () => {
      // One Beldum and a Metang already held: both Metang places are taken, but the deck is thinned all the same.
      const state = game(mon('Genesect ex'), [mon('Beldum')], [named('Metang')]);
      // (Only Metang left to find among the evolutions.)
      state.players.bot.deck = state.players.bot.deck.filter(
        (id) => !['Mega Excadrill ex', 'Metagross'].includes(CARD_DB[id].name),
      );
      const before = state.players.bot.deck.length;
      const used = applyAction(state, {
        type: 'UseAbility',
        player: 'bot',
        target: 'active',
        abilityIndex: 0,
      });
      const after = taken(used, []).state;
      expect(after.players.bot.hand).toHaveLength(3);
      expect(after.players.bot.deck).toHaveLength(before - 2);
    });
  });

  describe('the Basics, in the order of the evolutions', () => {
    it('takes a Beldum and a Drilbur with Poffin, not two Beldum', () => {
      const state = applyAction(game(mon('Genesect ex'), [], [POFFIN]), {
        type: 'UseTrainer',
        player: 'bot',
        cardId: POFFIN,
      });
      expect(taken(state, ['Beldum', 'Drilbur']).bench.sort()).toEqual(['Beldum', 'Drilbur']);
    });

    it('takes the Basics before using Genesect ex to search for what evolves from them', () => {
      const state = game(mon('Genesect ex'), [], [POFFIN]);
      expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseTrainer', cardId: POFFIN });
    });

    it('searches for the evolutions once the Basics are out', () => {
      const state = game(mon('Genesect ex'), [mon('Beldum'), mon('Drilbur')], [POFFIN]);
      state.players.bot.benchLimit = 2;
      expect(chooseAction(state, 'bot')).toMatchObject({ type: 'UseAbility' });
    });
  });

  describe("Genesect ex's search order", () => {
    const search = (hand: string[], inPlay: PokemonInPlay[] = []) => {
      const state = game(
        mon('Drilbur'),
        [mon('Genesect ex'), mon('Beldum'), mon('Beldum'), mon('Beldum'), ...inPlay],
        hand.map(named),
      );
      const used = applyAction(state, {
        type: 'UseAbility',
        player: 'bot',
        target: 0,
        abilityIndex: 0,
      });
      const before = hand.slice();
      const after = taken(used, [
        'Mega Excadrill ex',
        'Metang',
        'Metagross',
      ]).state.players.bot.hand.map((id) => CARD_DB[id].name);
      for (const name of before) after.splice(after.indexOf(name), 1);
      return after
        .filter((name) => ['Mega Excadrill ex', 'Metang', 'Metagross'].includes(name))
        .sort();
    };

    it("takes Basics with Brock's Scouting, not an evolution with nothing to evolve from", () => {
      const state = applyAction(game(mon('Genesect ex'), [], [BROCK]), {
        type: 'UseTrainer',
        player: 'bot',
        cardId: BROCK,
      });
      const found = taken(state, ['Beldum', 'Drilbur', 'Metang', 'Metagross', 'Mega Excadrill ex']);
      expect([...found.hand, ...found.bench].sort()).toEqual(['Beldum', 'Drilbur']);
    });

    it('takes the first two Metang from an empty hand', () => {
      expect(search([])).toEqual(['Metang', 'Metang']);
    });

    it('moves on to the Excadrill and a second Metang when a Metang is held', () => {
      expect(search(['Metang'])).toEqual(['Mega Excadrill ex', 'Metang']);
    });

    it('takes the third Metang and second Excadrill after two Metang and an Excadrill', () => {
      expect(search(['Metang', 'Metang', 'Mega Excadrill ex'])).toEqual([
        'Mega Excadrill ex',
        'Metang',
      ]);
    });
  });

  it('evolves Beldum into Metang, then sends Metal Maker Energy to Excadrill', () => {
    const state = game(mon('Mega Excadrill ex', 1), [mon('Metang'), mon('Beldum')], [], {
      turn: 3,
    });
    const use = chooseAction(state, 'bot');
    expect(use).toMatchObject({ type: 'UseAbility', target: 0 });
    const after = taken(applyAction(state, use), []);
    // Whatever Metal Energy the top 4 held went to the Excadrill (the main attacker), not left on the Active by default.
    expect(after.state.players.bot.active!.card.name).toBe('Mega Excadrill ex');
    const hand = game(mon('Drilbur'), [mon('Beldum')], [named('Metang')], { turn: 2 });
    expect(chooseAction(hand, 'bot')).toMatchObject({ type: 'Evolve', target: 0 });
  });

  it('asks for 5 Energy on Excadrill against a deck with a big Pokémon, not against a small one', () => {
    const goal = (against: string) => {
      const state = game(mon('Mega Excadrill ex', 3), [], [], { against, turn: 3 });
      return energyGoal(state, megaExcadrill, state.players.bot.active!)!.short;
    };
    expect(goal('Mega Lucario')).toBe(2); // Mega Lucario ex: 340 HP
    {
      const small = game(mon('Mega Excadrill ex', 3), [], [], { turn: 3 });
      small.deckLists!.player = deckOf('Mega Excadrill').filter(
        (id) => (CARD_DB[id].hp ?? 0) <= 200,
      );
      expect(energyGoal(small, megaExcadrill, small.players.bot.active!)!.short).toBe(0);
    }
  });

  it("uses Genesect's Protect Charge when it has the Energy, whatever the opponent plays", () => {
    const state = game(mon('Genesect ex', 3), [], [], { against: 'Mega Lucario', turn: 3 });
    expect(usableAttacks(state, 'bot').map((entry) => entry.attack.name)).toContain(
      'Protect Charge',
    );
  });

  it('attacks with the others once a search shows every Drilbur is Prized', () => {
    const prized = (searched: boolean, name = 'Drilbur') => {
      const state = game(
        mon('Genesect ex'),
        [mon('Metang'), mon('Metang'), mon('Metang')],
        [ENERGY],
        { turn: 3 },
      );
      const bot = state.players.bot;
      bot.prizes = [
        ...bot.deck.filter((id) => CARD_DB[id].name === name),
        ...Array(4).fill(ENERGY),
      ];
      bot.deck = bot.deck.filter((id) => CARD_DB[id].name !== name);
      bot.searchedDeck = searched;
      return state;
    };
    const mains = (state: GameState) => planFor(state, 'bot')!.attackers!.main;
    expect(mains(prized(false))).toEqual(['Mega Excadrill ex']);
    expect(mains(prized(true, 'Mega Excadrill ex'))[0]).toBe('Genesect ex');
    const state = prized(true);
    expect(mains(state)[0]).toBe('Genesect ex');
    // Metallic Signal leaves the Excadrill that can't be played.
    const signal = applyAction(state, {
      type: 'UseAbility',
      player: 'bot',
      target: 'active',
      abilityIndex: 0,
    });
    const found = taken(signal, ['Metagross', 'Mega Excadrill ex']);
    expect(found.hand).toEqual(['Metagross']);
    expect(attackerEnergy(state, 'bot', planFor(state, 'bot')!)).toMatchObject({
      target: 'active',
    });
    state.players.bot.active = mon('Genesect ex', 3);
    expect(usableAttacks(state, 'bot').map((entry) => entry.attack.name)).toContain(
      'Protect Charge',
    );
    // A Prize gives a Drilbur back: Excadrill leads again.
    state.players.bot.hand.push(named('Drilbur'));
    expect(mains(state)).toEqual(['Mega Excadrill ex']);
  });
});
