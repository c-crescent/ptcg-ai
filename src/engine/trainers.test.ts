import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, trainerUnavailableReason } from './actions';
import { searchChoices } from './search';
import { CARD_DB, CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState } from './types';
import { eachRow } from '../eachRow';

const grass = basicEnergyOf('Grass')!;
const fighting = basicEnergyOf('Fighting')!;
const fire = basicEnergyOf('Fire')!;
const pokemonWhere = (test: (card: CardDef) => boolean): CardDef =>
  CARD_LIST.find((card) => card.supertype === 'Pokemon' && test(card))!;
const basic = (card: CardDef) => (card.subtypes ?? []).includes('Basic');
const plain = pokemonWhere((c) => basic(c) && c.type === 'Fire' && !c.tags?.length);
const exMon = pokemonWhere((c) => basic(c) && Boolean(c.tags?.includes('ex')));

/** The player's turn 4 with the card in hand (plus `hand`) and the given deck and discard pile. */
function setup(
  name: string,
  { hand = [] as string[], deck = [] as string[], discard = [] as string[] } = {},
) {
  const state = structuredClone(advanceTo(mainState('bot'), 4));
  const player = state.players.player;
  const id = cardNamed(name).id;
  player.hand = [id, ...hand];
  player.deck = deck;
  player.discard = discard;
  return { state, id };
}
const play = (state: GameState, cardId: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'player', cardId });
const search = (state: GameState, picks: number[]) =>
  applyAction(state, { type: 'ResolveSearch', player: 'player', picks });
const choose = (state: GameState, picks: number[]) =>
  applyAction(state, { type: 'ResolveChoice', player: 'player', picks });
const valid = (state: GameState) =>
  searchChoices(state, state.pendingSearch!)
    .filter((choice) => choice.valid)
    .map((choice) => choice.cardId);
const unavailable = (name: string, options?: Parameters<typeof setup>[1]) => {
  const { state, id } = setup(name, options);
  state.players.player.bench = [];
  return trainerUnavailableReason(state, 'player', id);
};

describe('looking at and searching the deck', () => {
  it('Pokégear 3.0: a Supporter among the top 7 only', () => {
    const judge = cardNamed('Judge').id;
    const surfer = cardNamed('Surfer').id;
    const deck = [judge, ...Array(6).fill(fire.id), surfer];
    const { state, id } = setup('Pokégear 3.0', { deck });
    const looking = play(state, id);
    expect(valid(looking)).toEqual([judge]);
    expect(search(looking, [0]).players.player.hand).toEqual([judge]);
  });

  it('Bug Catching Set: up to 2 of Grass Pokémon and basic Grass Energy, in any mix', () => {
    const bug = pokemonWhere((c) => c.type === 'Grass');
    const deck = [bug.id, grass.id, fire.id, plain.id];
    const { state, id } = setup('Bug Catching Set', { deck });
    const looking = play(state, id);
    expect(valid(looking)).toEqual([bug.id, grass.id]);
    expect(search(looking, [0, 1]).players.player.hand).toEqual([bug.id, grass.id]);
  });

  it('Fighting Gong: a basic Fighting Energy or a Basic Fighting Pokémon', () => {
    const fighter = pokemonWhere((c) => basic(c) && c.type === 'Fighting');
    const evolved = pokemonWhere((c) => !basic(c) && c.type === 'Fighting');
    const { state, id } = setup('Fighting Gong', {
      deck: [fighter.id, evolved.id, fighting.id, fire.id],
    });
    expect(valid(play(state, id))).toEqual([fighter.id, fighting.id]);
  });

  it("Ciphermaniac's Codebreaking: exactly 2 cards stay on top, in the order chosen", () => {
    const deck = [fire.id, grass.id, fighting.id, plain.id, exMon.id];
    for (let rngState = 1; rngState <= 20; rngState += 1) {
      const { state, id } = setup("Ciphermaniac's Codebreaking", { deck });
      state.rngState = rngState;
      const looking = play(state, id);
      expect(search(looking, [0])).toBe(looking); // two, when there are two to take
      const done = search(looking, [3, 1]);
      expect(done.players.player.deck.slice(0, 2)).toEqual([plain.id, grass.id]);
      expect([...done.players.player.deck].sort()).toEqual([...deck].sort());
    }
  });

  it('Secret Box: discard 3, then one search for an Item, a Tool, a Supporter and a Stadium', () => {
    const wanted = ['Ultra Ball', 'Powerglass', 'Judge', 'Battle Cage'].map((n) => cardNamed(n).id);
    const extraItem = cardNamed('Energy Retrieval').id;
    expect(unavailable('Secret Box', { hand: [fire.id, fire.id] })).toContain('3 other cards');
    const { state, id } = setup('Secret Box', {
      hand: [fire.id, fire.id, fire.id],
      deck: [...wanted, extraItem],
    });
    let now = play(state, id);
    if (now.pendingChoice) now = choose(now, [0, 1, 2]);
    expect(now.pendingSearch?.distinct).toBe('trainerKind');
    expect([...valid(now)].sort()).toEqual([...wanted, extraItem].sort());
    const deck = now.players.player.deck;
    // Two Items at once is refused.
    expect(
      search(now, [deck.indexOf(wanted[0]), deck.indexOf(extraItem)]).pendingSearch,
    ).not.toBeNull();
    now = search(
      now,
      wanted.map((cardId) => deck.indexOf(cardId)),
    );
    expect(now.pendingSearch).toBeNull();
    expect([...now.players.player.hand].sort()).toEqual([...wanted].sort());
    expect(now.players.player.discard).toContain(id);
  });
});

describe('taking cards back from the discard pile', () => {
  it('Energy Retrieval: up to 2 basic Energy', () => {
    const { state, id } = setup('Energy Retrieval', { discard: [fire.id, plain.id, grass.id] });
    const asking = play(state, id);
    expect(asking.pendingChoice!.options).toHaveLength(2);
    const done = choose(asking, [0, 1]);
    expect(done.players.player.hand).toEqual([fire.id, grass.id]);
    expect(done.players.player.discard).toEqual([plain.id, id]);
  });

  it("Lana's Aid: up to 3, but no Pokémon with a Rule Box", () => {
    const { state, id } = setup("Lana's Aid", { discard: [plain.id, exMon.id, grass.id] });
    const asking = play(state, id);
    expect(asking.pendingChoice!.options.map((o) => o.kind === 'discard' && o.cardId)).toEqual([
      plain.id,
      grass.id,
    ]);
    expect(choose(asking, [0, 1]).players.player.hand).toEqual([plain.id, grass.id]);
  });

  it("N's PP Up: attaches only to a Benched N's Pokémon", () => {
    const zorua = cardNamed("N's Zorua");
    expect(unavailable("N's PP Up", { discard: [fire.id] })).toContain('Benched');
    const setupState = setup("N's PP Up", { discard: [fire.id] });
    const state = withBench(setupState.state, 'player', [makeMon(plain), makeMon(zorua)]);
    const done = play(state, setupState.id); // one Energy, one target: nothing to ask
    expect(done.players.player.bench[1].energyCards).toEqual([fire.id]);
    expect(done.players.player.discard).toEqual([setupState.id]);
  });
});

describe('switching and healing', () => {
  const withBoard = (name: string, active: ReturnType<typeof makeMon>, hand: string[] = []) => {
    const made = setup(name, { hand, deck: Array(10).fill(grass.id) });
    let state = withActive(made.state, 'player', active);
    state = withBench(state, 'player', [makeMon(plain)]);
    return { state, id: made.id };
  };

  it("AZ's Tranquility: heals 80 only from a Pokémon ex moved to the Bench", () => {
    for (const [card, left] of [
      [exMon, 0],
      [plain, 5],
    ] as const) {
      const { state, id } = withBoard("AZ's Tranquility", makeMon(card, { damageCounters: 5 }));
      const done = play(state, id);
      expect(done.players.player.active!.card.id).toBe(plain.id);
      expect(done.players.player.bench[0].damageCounters).toBe(left);
    }
  });

  it('Surfer: switches, then draws up to 5 cards in hand', () => {
    const { state, id } = withBoard('Surfer', makeMon(exMon), [fire.id, fire.id]);
    const done = play(state, id);
    expect(done.players.player.active!.card.id).toBe(plain.id);
    expect(done.players.player.hand).toHaveLength(5);
  });

  it("Wally's Compassion: heals a damaged Mega ex completely and returns its Energy", () => {
    const mega = pokemonWhere((c) => Boolean(c.tags?.includes('Mega')));
    const healthy = withBoard("Wally's Compassion", makeMon(mega));
    expect(trainerUnavailableReason(healthy.state, 'player', healthy.id)).toContain('damaged');
    const { state, id } = withBoard(
      "Wally's Compassion",
      makeMon(mega, { damageCounters: 12, energyCards: [fire.id, grass.id] }),
    );
    const done = play(state, id);
    expect(done.players.player.active!.damageCounters).toBe(0);
    expect(done.players.player.active!.energyCards).toEqual([]);
    expect(done.players.player.hand.map((cardId) => CARD_DB[cardId].name)).toEqual([
      fire.name,
      grass.name,
    ]);
  });
});

describe('an Ability that removes the only Pokémon', () => {
  it('Run Away Draw with an empty Bench loses the game', () => {
    const { state } = setup('Judge', { deck: Array(10).fill(grass.id) });
    const dudunsparce = CARD_LIST.find((c) =>
      c.abilities?.some((a) => a.name === 'Run Away Draw'),
    )!;
    let board = withActive(state, 'player', makeMon(dudunsparce));
    board = withBench(board, 'player', []);
    const done = applyAction(board, {
      type: 'UseAbility',
      player: 'player',
      target: 'active',
      abilityIndex: 0,
    });
    expect(done.phase).toBe('game-over');
    expect(done.winner).toBe('bot');
  });
});

describe('Blowtorch: picking a Tool, a Special Energy or the Stadium', () => {
  const tool = cardNamed('Air Balloon').id;
  const special = cardNamed('Mist Energy').id;
  const stadium = cardNamed('Battle Cage').id;

  const board = (stadiumOwner: 'player' | 'bot' | null = 'bot') => {
    const made = setup('Blowtorch', { hand: [fire.id] });
    const state = withActive(
      made.state,
      'bot',
      makeMon(plain, { tools: [tool], energyCards: [fire.id, special] }),
    );
    state.players.bot.discard = [];
    state.stadium = stadiumOwner ? stadium : null;
    state.stadiumOwner = stadiumOwner;
    return { state, id: made.id };
  };

  it('offers the opposing Tool and Special Energy and the Stadium, not basic Energy', () => {
    const { state, id } = board();
    const asking = play(state, id);
    expect(asking.pendingChoice!.options.map((o) => o.kind)).toEqual(['tool', 'energy', 'stadium']);
    expect(asking.players.player.discard).toEqual([fire.id]); // the cost
  });

  it('discards the one picked', () => {
    const { state, id } = board();
    const asking = play(state, id);
    expect(choose(asking, [0]).players.bot.active!.tools).toEqual([]);
    expect(choose(asking, [1]).players.bot.active!.energyCards).toEqual([fire.id]);
    const noStadium = choose(asking, [2]);
    expect(noStadium.stadium).toBeNull();
    expect(noStadium.players.bot.discard).toEqual([stadium]);
    expect(noStadium.players.player.discard).toContain(id);
  });

  it('needs Fire Energy in hand and something to discard', () => {
    const noFire = board();
    noFire.state.players.player.hand = [noFire.id];
    expect(trainerUnavailableReason(noFire.state, 'player', noFire.id)).toContain('Fire Energy');
    const { state, id } = board(null);
    state.players.bot.active = makeMon(plain);
    state.players.bot.bench = [];
    expect(trainerUnavailableReason(state, 'player', id)).toContain('No Stadium');
  });
});

describe("cards that could do nothing can't be played", () => {
  const reason = (name: string, prepare: (state: GameState) => void) => {
    const state = structuredClone(advanceTo(mainState('bot'), 4));
    const id = cardNamed(name).id;
    state.players.player.hand = [id, cardNamed('Solrock').id, cardNamed('Lunatone').id];
    prepare(state);
    return trainerUnavailableReason(state, 'player', id);
  };

  it('is not playable with an empty deck', () =>
    eachRow(
      [
        'Pokégear 3.0',
        'Bug Catching Set',
        'Fighting Gong',
        'Poké Pad',
        'Ultra Ball',
        'Cyrano',
        'Buddy-Buddy Poffin',
      ],
      (name) => {
        expect(reason(name, (s) => (s.players.player.deck = []))).toBe('Your deck is empty');
        expect(reason(name, () => {})).toBeNull();
      },
    ));

  it('Buddy-Buddy Poffin and Precious Trolley are not playable with a full Bench', () =>
    eachRow(['Buddy-Buddy Poffin', 'Precious Trolley'], (name) => {
      const full = (s: GameState) => {
        s.players.player.bench = Array.from({ length: 5 }, () => makeMon(cardNamed('Solrock')));
      };
      expect(reason(name, full)).toBe('Your Bench is full');
    }));

  it("Crushing Hammer with no Energy on the opponent's Pokémon", () => {
    const bare = (s: GameState) => (s.players.bot.active!.energyCards = []);
    expect(reason('Crushing Hammer', bare)).toBe("Your opponent's Pokémon have no Energy");
  });
});

describe("Janine's Secret Art", () => {
  const dark = basicEnergyOf('Darkness')!;
  const darkMon = () => makeMon(pokemonWhere((c) => basic(c) && c.type === 'Darkness'));
  const prepare = (deck: string[], bench = [darkMon(), darkMon(), makeMon(plain)]) => {
    const { state, id } = setup("Janine's Secret Art", { deck });
    state.players.player.active = darkMon();
    state.players.player.bench = bench;
    return { state, id };
  };

  it('attaches a Basic Darkness Energy from the deck to up to 2 Darkness Pokémon', () => {
    const { state, id } = prepare([dark.id, dark.id, dark.id, fire.id]);
    const asked = play(state, id);
    expect(asked.pendingChoice!.options).toHaveLength(3); // the Active and 2 Benched [D]; not the Fire one
    const looking = choose(asked, [1, 2]);
    expect(looking.pendingSearch).toMatchObject({ max: 2, scope: { kind: 'all' } }); // the deck is shown
    const search = (picks: number[]) =>
      applyAction(looking, { type: 'ResolveSearch', player: 'player', picks });
    expect(search([3])).toBe(looking); // not the Fire Energy
    // Only 1 found: it goes to the Pokémon chosen first.
    expect(search([1]).players.player.bench.map((p) => p.energyCards.length)).toEqual([1, 0, 0]);
    const done = search([0, 2]);
    expect(done.players.player.bench[0].energyCards).toEqual([dark.id]);
    expect(done.players.player.bench[1].energyCards).toEqual([dark.id]);
    expect(done.players.player.deck).toHaveLength(2);
    expect(done.players.player.active!.status).not.toContain('Poisoned');
  });

  it('Poisons the Active Pokémon when it gets the Energy', () => {
    const { state, id } = prepare([dark.id, dark.id]);
    const looking = choose(play(state, id), [0]);
    const search = (picks: number[]) =>
      applyAction(looking, { type: 'ResolveSearch', player: 'player', picks });
    expect(search([]).players.player.active!.status).not.toContain('Poisoned'); // found nothing
    const done = search([0]);
    expect(done.players.player.active!.energyCards).toEqual([dark.id]);
    expect(done.players.player.active!.status).toContain('Poisoned');
  });

  it('cannot be played with no Darkness Pokémon or an empty deck, but can when no Energy is left in it', () => {
    const none = prepare([dark.id]);
    none.state.players.player.active = makeMon(plain);
    none.state.players.player.bench = [makeMon(plain)];
    expect(trainerUnavailableReason(none.state, 'player', none.id)).not.toBeNull();
    const noEnergy = prepare([fire.id]);
    // The deck is private: finding nothing in it is for the player to see.
    expect(trainerUnavailableReason(noEnergy.state, 'player', noEnergy.id)).toBeNull();
    const looking = choose(play(noEnergy.state, noEnergy.id), [1]);
    expect(looking.pendingSearch).not.toBeNull();
    const done = applyAction(looking, { type: 'ResolveSearch', player: 'player', picks: [] });
    expect(done.pendingSearch).toBeNull();
    expect(done.players.player.deck).toEqual([fire.id]);
    const empty = prepare([]);
    expect(trainerUnavailableReason(empty.state, 'player', empty.id)).toBe('Your deck is empty');
  });
});
