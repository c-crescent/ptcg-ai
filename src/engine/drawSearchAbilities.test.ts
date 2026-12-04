import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, type Action } from './actions';
import { abilityUnavailableReason } from './abilities';
import { chooseAction } from '../ai/bot';
import { CARD_DB } from '../cards/data';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  mainState,
  makeMon,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState, PlayerId, PokemonInPlay } from './types';
import { eachRow } from '../eachRow';

const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  abilities: undefined,
  tags: undefined,
  attacks: [{ name: 'Hit', cost: [], damage: 999 }],
};
const withAbility = (name: string, ability?: string): CardDef =>
  CARD_LIST.find(
    (c) => c.name === name && (c.abilities ?? []).some((a) => !ability || a.name === ability),
  ) ?? cardNamed(name);
const energy = (type: Parameters<typeof basicEnergyOf>[0]) => basicEnergyOf(type)!.id;
const mon = (name: string, ability: string, extra: Partial<PokemonInPlay> = {}) =>
  makeMon(withAbility(name, ability), { turnPlayed: 1, ...extra });

/** The player's turn 4: `holder` on the Active Spot (or the Bench), a plain bench, and these cards. */
function game(
  holder: PokemonInPlay,
  { onBench = false, hand, deck }: { onBench?: boolean; hand?: string[]; deck?: string[] } = {},
): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', onBench ? makeMon(plain) : holder);
  state = withBench(state, 'player', onBench ? [holder] : [makeMon(plain)]);
  state = withActive(state, 'bot', makeMon(plain));
  if (hand) state.players.player.hand = hand;
  if (deck) state.players.player.deck = deck;
  return state;
}
const act = (state: GameState, action: Action) => {
  const next = applyAction(state, action);
  expect(next).not.toBe(state);
  return next;
};
const slotOf = (state: GameState, holder: PokemonInPlay): 'active' | number =>
  state.players.player.active === holder ? 'active' : state.players.player.bench.indexOf(holder);
const use = (state: GameState, ability: string) => {
  const side = state.players.player;
  const holders = [side.active!, ...side.bench];
  const holder = holders.find((p) => (p.card.abilities ?? []).some((a) => a.name === ability))!;
  const index = holder.card.abilities!.findIndex((a) => a.name === ability);
  return act(state, {
    type: 'UseAbility',
    player: 'player',
    target: slotOf(state, holder),
    abilityIndex: index,
  });
};
const reason = (state: GameState, ability: string, bench = false) => {
  const side = state.players.player;
  const holder = [side.active!, ...side.bench].find((p) =>
    (p.card.abilities ?? []).some((a) => a.name === ability),
  )!;
  void bench;
  return abilityUnavailableReason(
    state,
    'player',
    slotOf(state, holder),
    holder.card.abilities!.findIndex((a) => a.name === ability),
  );
};
/** Let the bot answer whatever the player is asked, until nothing is pending. */
function settle(state: GameState, who: PlayerId = 'player'): GameState {
  let next = state;
  for (
    let i = 0;
    i < 10 && (next.pendingSearch || next.pendingChoice || next.pendingConfirm);
    i++
  ) {
    next = applyAction(next, chooseAction(next, who));
  }
  return next;
}
const deckOf = (...types: string[]) => [...types, ...Array(10).fill(cardNamed('Solrock').id)];

describe('draw Abilities', () => {
  it('Toucannon, Chandelure, Frosmoth: 1 card each, Frosmoth only from the Active Spot', () =>
    eachRow(
      [
        ['Toucannon', 'Aerial Draw', 1, 0],
        ['Chandelure', 'Alluring Light', 1, 1],
        ['Frosmoth', 'Alluring Wings', 1, 1],
      ],
      (name, ability, mine, theirs) => {
        const state = game(mon(name, ability));
        const before = [state.players.player.hand.length, state.players.bot.hand.length];
        const done = use(state, ability);
        expect(done.players.player.hand.length).toBe(before[0] + mine);
        expect(done.players.bot.hand.length).toBe(before[1] + (theirs ? 1 : 0));
        expect(reason(done, ability)).toBe('Already used this turn');
      },
    ) ??
    expect(
      reason(game(mon('Frosmoth', 'Alluring Wings'), { onBench: true }), 'Alluring Wings'),
    ).toMatch(/Active/));

  it('draw until N after the cost: Delphox (Fire from hand), Kilowattrel (its own Lightning), Shadowy Envoy', () => {
    const fire = energy('Fire');
    const delphox = game(mon('Delphox', 'Flaring Magic'), { hand: [fire, plain.id] });
    expect(
      reason(game(mon('Delphox', 'Flaring Magic'), { hand: [plain.id] }), 'Flaring Magic'),
    ).toMatch(/Fire/);
    const done = use(delphox, 'Flaring Magic');
    expect(done.players.player.hand).toHaveLength(7);
    expect(done.players.player.discard).toContain(fire);

    const lightning = energy('Lightning');
    const kilo = game(
      mon("Iono's Kilowattrel", 'Flashing Draw', { energyCards: [lightning, energy('Fire')] }),
      { hand: [plain.id] },
    );
    const drawn = use(kilo, 'Flashing Draw');
    expect(drawn.players.player.hand).toHaveLength(6);
    expect(drawn.players.player.active!.energyCards).toEqual([energy('Fire')]);
    expect(reason(game(mon("Iono's Kilowattrel", 'Flashing Draw')), 'Flashing Draw')).toMatch(
      /Lightning/,
    );

    const crobat = game(mon('Crobat', 'Shadowy Envoy'), { hand: [plain.id] });
    expect(reason(crobat, 'Shadowy Envoy')).toMatch(/Janine/);
    crobat.turnFlags.supporterName = "Janine's Secret Art";
    expect(use(crobat, 'Shadowy Envoy').players.player.hand).toHaveLength(8);
  });

  it('Reconstitute: discard 2, then draw 1; Deep Sea Draw: draw 1, may bottom a card; the bot answers', () => {
    const porygon = game(mon("Team Rocket's Porygon-Z", 'Reconstitute'), {
      hand: [plain.id, energy('Fire'), cardNamed('Solrock').id],
    });
    const asked = use(porygon, 'Reconstitute');
    expect(asked.pendingChoice).toMatchObject({ min: 2, max: 2 });
    const done = settle(asked);
    expect(done.players.player.hand).toHaveLength(2);
    expect(done.players.player.discard.length).toBe(porygon.players.player.discard.length + 2);
    expect(
      reason(
        game(mon("Team Rocket's Porygon-Z", 'Reconstitute'), { hand: [plain.id] }),
        'Reconstitute',
      ),
    ).toMatch(/2 cards/);

    const jellicent = game(mon('Jellicent', 'Deep Sea Draw'), { hand: [plain.id] });
    const drew = use(jellicent, 'Deep Sea Draw');
    expect(drew.players.player.hand).toHaveLength(2);
    expect(drew.pendingChoice).toMatchObject({ min: 0, max: 1 });
    const bottom = act(drew, { type: 'ResolveChoice', player: 'player', picks: [0] });
    expect(bottom.players.player.hand).toHaveLength(1);
    expect(bottom.players.player.deck.at(-1)).toBe(plain.id);
    expect(settle(drew).players.player.hand).toHaveLength(2);
  });

  it('Snack Seek keeps or discards the top card', () => {
    const state = game(mon('Morpeko', 'Snack Seek'), { deck: deckOf(energy('Fire')) });
    const asked = use(state, 'Snack Seek');
    const keep = act(asked, { type: 'ResolveChoice', player: 'player', picks: [1] });
    expect(keep.players.player.deck[0]).toBe(energy('Fire'));
    const gone = act(asked, { type: 'ResolveChoice', player: 'player', picks: [0] });
    expect(gone.players.player.discard).toContain(energy('Fire'));
    expect(gone.players.player.deck).toHaveLength(state.players.player.deck.length - 1);
    expect(settle(asked).pendingChoice).toBeFalsy();
  });

  it("Distorted Future and Grand Wing change the opponent's hand", () => {
    const hand = [plain.id, energy('Fire'), energy('Water'), energy('Grass')];
    const future = game(mon('Gothitelle', 'Distorted Future'));
    future.players.bot.hand = hand;
    const a = use(future, 'Distorted Future');
    expect(a.players.bot.hand).toHaveLength(3);
    expect(a.players.bot.deck.length).toBe(future.players.bot.deck.length + 1);

    const wing = game(mon('Vivillon', 'Grand Wing'));
    wing.players.bot.hand = hand;
    const b = use(wing, 'Grand Wing');
    expect(b.players.bot.hand).toHaveLength(4);
    expect(b.players.bot.deck.length).toBe(wing.players.bot.deck.length);
    // The old hand was put on the bottom, shuffled (the 4 drawn came off the top).
    expect([...b.players.bot.deck.slice(-4)].sort()).toEqual([...hand].sort());
  });
});

describe('search Abilities', () => {
  it('each opens a search for the right cards, and the bot takes what it finds', () =>
    eachRow(
      [
        [
          'Aromatisse',
          'Scent Collection',
          [energy('Psychic'), energy('Psychic'), energy('Psychic')],
          2,
        ],
        ["Cynthia's Gabite", "Champion's Call", [cardNamed("Cynthia's Gible").id], 1],
        ["Erika's Tangela", 'Gathering of Blossoms', [cardNamed("Erika's Vileplume ex").id], 1],
        ['Mamoswine ex', 'Mammoth Hauler', [cardNamed('Solrock').id], 1],
        ['Sawsbuck', 'Changing Seasons', [cardNamed('Jamming Tower').id], 1],
        ['Crobat', 'Nighttime Maneuvers', [cardNamed('Solrock').id], 0],
      ],
      (name, ability, deck, hand) => {
        const state = game(mon(name, ability), { deck: deckOf(...deck), hand: [] });
        const asked = use(state, ability);
        expect(asked.pendingSearch).toMatchObject({ source: ability });
        const done = settle(asked);
        expect(done.pendingSearch).toBeFalsy();
        expect(done.players.player.hand).toHaveLength(hand);
        if (name === 'Crobat')
          expect(done.players.player.deck.length).toBe(state.players.player.deck.length);
      },
    ));

  it('Call a Buddy needs an empty hand, Boom Boom Groove a Festival Lead Active Pokémon', () => {
    const silvally = game(mon('Silvally', 'Call a Buddy'), { hand: [plain.id] });
    expect(reason(silvally, 'Call a Buddy')).toMatch(/hand/);
    silvally.players.player.hand = [];
    expect(use(silvally, 'Call a Buddy').pendingSearch).toBeTruthy();
    const thwackey = game(mon('Thwackey', 'Boom Boom Groove'), { onBench: true });
    expect(reason(thwackey, 'Boom Boom Groove')).toMatch(/Festival Lead/);
    thwackey.players.player.active = makeMon({
      ...plain,
      abilities: [{ name: 'Festival Lead', effect: '' }],
    });
    expect(use(thwackey, 'Boom Boom Groove').pendingSearch).toBeTruthy();
  });

  it('Gentle Fin puts a small Basic from the discard pile onto the Bench', () => {
    const small = { ...plain, hp: 70, name: 'Small' };
    void small;
    const state = game(mon('Alomomola', 'Gentle Fin'), {});
    expect(reason(state, 'Gentle Fin')).toMatch(/70 HP/);
    const target = CARD_LIST.find(
      (c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic') && (c.hp ?? 999) <= 70,
    )!;
    state.players.player.discard = [target.id, cardNamed('Solrock').id];
    const asked = use(state, 'Gentle Fin');
    const done = settle(asked);
    expect(done.players.player.bench.some((p) => p.card.id === target.id)).toBe(true);
    expect(done.players.player.discard).toEqual([cardNamed('Solrock').id]);
  });
});

describe('Abilities when played or evolved', () => {
  const yes = (state: GameState) =>
    act(state, { type: 'ResolveConfirm', player: 'player', yes: true });
  function evolveState(evolution: string, base: string, ability: string) {
    const state = game(makeMon(cardNamed(base), { turnPlayed: 1 }));
    const id = withAbility(evolution, ability).id;
    state.players.player.hand = [id];
    return { state, id };
  }
  const evolve = (state: GameState, cardId: string) =>
    act(state, { type: 'Evolve', player: 'player', cardId, target: 'active' });

  it('Greedy Order, Cast-Off Shell, Jewel Seeker on evolving', () => {
    const sandwich = cardNamed("Arven's Sandwich").id;
    const greedent = evolveState("Arven's Greedent", "Arven's Skwovet", 'Greedy Order');
    greedent.state.players.player.discard = [sandwich, sandwich, sandwich];
    const got = settle(yes(evolve(greedent.state, greedent.id)));
    expect(got.players.player.hand.filter((id) => id === sandwich)).toHaveLength(2);

    const ninjask = evolveState('Ninjask', 'Nincada', 'Cast-Off Shell');
    ninjask.state.players.player.deck = deckOf(cardNamed('Shedinja').id);
    const benched = settle(yes(evolve(ninjask.state, ninjask.id)));
    expect(benched.players.player.bench.some((p) => p.card.name === 'Shedinja')).toBe(true);

    const noctowl = evolveState('Noctowl', 'Hoothoot', 'Jewel Seeker');
    noctowl.state.players.player.deck = deckOf(
      cardNamed('Jamming Tower').id,
      cardNamed('Jamming Tower').id,
    );
    // No Tera Pokémon in play: not offered.
    expect(evolve(noctowl.state, noctowl.id).pendingConfirm).toBeFalsy();
    const tera = CARD_LIST.find((c) => c.tags?.includes('Tera') && c.subtypes?.includes('Basic'))!;
    noctowl.state.players.player.bench = [makeMon(tera)];
    const found = settle(yes(evolve(noctowl.state, noctowl.id)));
    expect(
      found.players.player.hand.filter((id) => id === cardNamed('Jamming Tower').id),
    ).toHaveLength(2);
  });

  it('Dig Dig Dig discards up to 3 Basic Fighting Energy from the deck', () => {
    const state = game(plain && makeMon(plain));
    const drilbur = withAbility('Drilbur', 'Dig Dig Dig');
    state.players.player.hand = [drilbur.id];
    state.players.player.deck = deckOf(...Array(4).fill(energy('Fighting')));
    const asked = act(state, { type: 'PlayBasicToBench', player: 'player', cardId: drilbur.id });
    const done = settle(yes(asked));
    expect(done.players.player.discard.filter((id) => id === energy('Fighting'))).toHaveLength(3);
  });
});

describe('Final Chain (Pecharunt)', () => {
  it('Knocked Out by an attack: search the deck for a card, then the turn goes on', () => {
    let state = structuredClone(advanceTo(mainState('bot'), 4));
    state = withActive(state, 'player', makeMon(plain));
    state = withBench(state, 'player', [makeMon(plain)]);
    state = withActive(state, 'bot', mon('Pecharunt', 'Final Chain'));
    state = withBench(state, 'bot', [makeMon(plain)]);
    state.players.bot.deck = deckOf(cardNamed('Solrock').id);
    const handBefore = state.players.bot.hand.length;
    const hit = act(state, { type: 'Attack', player: 'player', attackIndex: 0 });
    expect(hit.pendingSearch).toMatchObject({ source: 'Final Chain', player: 'bot' });
    const searched = settle(hit, 'bot');
    // The Knocked Out Active is replaced, then the turn passes.
    expect(searched.pendingPromotions).toContain('bot');
    const done = applyAction(searched, chooseAction(searched, 'bot'));
    // The card found, and the draw at the start of the bot's turn.
    expect(done.players.bot.hand.length).toBe(handBefore + 2);
    expect(done.turn).toBe('bot');
  });
});
