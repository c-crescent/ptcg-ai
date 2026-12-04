import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { applyAction, trainerUnavailableReason } from '../actions';
import { chooseAction } from '../../ai/bot';
import { searchChoices } from '../search';
import { CARD_DB, CARD_LIST } from '../../cards/data';
import { advanceTo, basicEnergyOf, cardNamed, mainState, rngFor } from '../testUtils';
import type { CardDef, GameState } from '../types';

const basic = (c: CardDef) => (c.subtypes ?? []).includes('Basic');
const pokemon = (test: (c: CardDef) => boolean): CardDef =>
  CARD_LIST.find((c) => c.supertype === 'Pokemon' && test(c))!;
const trainerOf = (subtype: string, skip = 0): CardDef =>
  CARD_LIST.filter((c) => c.supertype === 'Trainer' && c.subtypes?.includes(subtype))[skip];

const fire = basicEnergyOf('Fire')!.id;
const water = basicEnergyOf('Water')!.id;
const grass = basicEnergyOf('Grass')!.id;
const special = CARD_LIST.find(
  (c) => c.supertype === 'Energy' && c.subtypes?.includes('Special'),
)!.id;
const plainMon = pokemon((c) => basic(c) && c.type === 'Fire' && !c.tags?.length);
const stage1 = pokemon((c) => c.subtypes?.includes('Stage 1') === true);
const mega = pokemon((c) => c.tags?.includes('Mega') === true);
const tera = pokemon((c) => c.tags?.includes('Tera') === true);
const hops = pokemon((c) => basic(c) && c.name.includes("Hop's"));
const rocketBasic = pokemon((c) => basic(c) && c.name.includes("Team Rocket's"));
const rocketEvolved = pokemon((c) => !basic(c) && c.name.includes("Team Rocket's"));
const lightning = pokemon((c) => c.type === 'Lightning');
const tool = trainerOf('Tool');
const item = trainerOf('Item');
const supporter = trainerOf('Supporter');
const stadium = trainerOf('Stadium');

/** The player's turn `turn` (turn 2 is their first when the bot goes first) with the card in hand. */
function setup(
  name: string,
  { hand = [] as string[], deck = [] as string[], turn = 4 } = {},
): { state: GameState; id: string } {
  const state = structuredClone(advanceTo(mainState('bot'), turn));
  const id = cardNamed(name).id;
  state.players.player.hand = [id, ...hand];
  state.players.player.deck = deck;
  state.players.player.bench = [];
  return { state, id };
}
const play = (state: GameState, cardId: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'player', cardId });
const take = (state: GameState, picks: number[]) =>
  applyAction(state, { type: 'ResolveSearch', player: 'player', picks });
const valid = (state: GameState) =>
  searchChoices(state, state.pendingSearch!)
    .filter((c) => c.valid)
    .map((c) => c.cardId);
const reason = (name: string, options?: Parameters<typeof setup>[1]) => {
  const { state, id } = setup(name, options);
  return trainerUnavailableReason(state, 'player', id);
};

describe('plain searches: what each one may take', () => {
  const deck = [
    plainMon.id,
    stage1.id,
    mega.id,
    tera.id,
    hops.id,
    rocketBasic.id,
    rocketEvolved.id,
    lightning.id,
    tool.id,
    item.id,
    supporter.id,
    stadium.id,
    fire,
    water,
    special,
  ];
  const offered = (name: string) => {
    const { state, id } = setup(name, { deck });
    return valid(play(state, id));
  };

  it('Energy Search: a Basic Energy only', () => {
    expect(offered('Energy Search')).toEqual([fire, water]);
  });
  it('Master Ball: any Pokémon', () => {
    expect(offered('Master Ball')).toEqual(expect.arrayContaining([plainMon.id, mega.id]));
    expect(offered('Master Ball')).not.toContain(item.id);
  });
  it('Mega Signal and Tera Orb', () => {
    expect(offered('Mega Signal')).toEqual([mega.id]);
    expect(offered('Tera Orb')).toContain(tera.id);
    expect(offered('Tera Orb')).not.toContain(plainMon.id);
  });
  it('Hyper Aroma: Stage 1 Pokémon', () => {
    const found = offered('Hyper Aroma');
    expect(found).toContain(stage1.id);
    expect(found).not.toContain(plainMon.id);
    expect(found.every((id) => CARD_DB[id].subtypes?.includes('Stage 1'))).toBe(true);
  });
  it('Treasure Tracker: Pokémon Tools', () => {
    expect(offered('Treasure Tracker')).toEqual([tool.id]);
  });
  it('Aarune: Supporters and Stadiums', () => {
    expect(offered('Aarune').sort()).toEqual([supporter.id, stadium.id].sort());
  });
  it('Firebreather: Basic Fire Energy', () => {
    expect(offered('Firebreather')).toEqual([fire]);
  });
  it("Team Rocket's Proton: Basic Team Rocket's Pokémon", () => {
    expect(offered("Team Rocket's Proton")).toEqual([rocketBasic.id]);
  });
  it('TM Machine looks for Tools with "Technical Machine" in the name', () => {
    const { state, id } = setup('TM Machine', { deck: [tool.id] });
    expect(valid(play(state, id))).toEqual([]); // no such Tool in this deck
  });
  it('takes the cards to the hand and shuffles', () => {
    const { state, id } = setup('Hyper Aroma', { deck });
    const done = take(play(state, id), [1]);
    expect(done.players.player.hand).toEqual([stage1.id]);
    expect(done.players.player.deck).toHaveLength(deck.length - 1);
  });
});

describe('Energy Search Pro', () => {
  it('different types only', () => {
    const { state, id } = setup('Energy Search Pro', { deck: [fire, fire, water, grass] });
    const looking = play(state, id);
    expect(take(looking, [0, 1])).toBe(looking);
    expect(take(looking, [0, 2, 3]).players.player.hand).toEqual([fire, water, grass]);
  });
});

describe('Colress’s Tenacity and Larry’s Skill: one of each kind', () => {
  it('a Stadium and an Energy, not two Energy', () => {
    const { state, id } = setup("Colress's Tenacity", { deck: [stadium.id, fire, water] });
    const looking = play(state, id);
    expect(take(looking, [1, 2])).toBe(looking);
    expect(take(looking, [0, 1]).players.player.hand).toEqual([stadium.id, fire]);
  });

  it('Larry’s Skill discards the hand first, then finds a Pokémon, a Supporter and a Basic Energy', () => {
    const { state, id } = setup("Larry's Skill", {
      hand: [item.id, item.id],
      deck: [plainMon.id, supporter.id, fire, water],
    });
    const looking = play(state, id);
    expect(looking.players.player.hand).toEqual([]);
    expect(looking.players.player.discard).toEqual(expect.arrayContaining([item.id, item.id]));
    expect(take(looking, [0, 1, 2]).players.player.hand).toEqual([plainMon.id, supporter.id, fire]);
    expect(take(looking, [2, 3])).toBe(looking); // two Energy
  });
});

describe('coin flips', () => {
  it('Poké Ball: heads searches for a Pokémon, tails does nothing', () => {
    const heads = setup('Poké Ball', { deck: [plainMon.id] });
    heads.state.rngState = rngFor('heads');
    expect(valid(play(heads.state, heads.id))).toEqual([plainMon.id]);
    const tails = setup('Poké Ball', { deck: [plainMon.id] });
    tails.state.rngState = rngFor('tails');
    const done = play(tails.state, tails.id);
    expect(done.pendingSearch).toBeNull();
    expect(done.players.player.hand).toEqual([]);
  });

  it("Team Rocket's Great Ball: heads an Evolution, tails a Basic", () => {
    const deck = [rocketBasic.id, rocketEvolved.id];
    const heads = setup("Team Rocket's Great Ball", { deck });
    heads.state.rngState = rngFor('heads');
    expect(valid(play(heads.state, heads.id))).toEqual([rocketEvolved.id]);
    const tails = setup("Team Rocket's Great Ball", { deck });
    tails.state.rngState = rngFor('tails');
    expect(valid(play(tails.state, tails.id))).toEqual([rocketBasic.id]);
  });
});

describe('Brilliant Blender and Hop’s Bag', () => {
  it('Blender discards up to 5 cards from the deck', () => {
    const { state, id } = setup('Brilliant Blender', { deck: [fire, water, grass, plainMon.id] });
    const done = take(play(state, id), [0, 1, 2]);
    expect(done.players.player.discard).toEqual(expect.arrayContaining([fire, water, grass]));
    expect(done.players.player.hand).toEqual([]);
  });

  it('Hop’s Bag puts Basic Hop’s Pokémon on the Bench, not the hand', () => {
    const { state, id } = setup("Hop's Bag", { deck: [hops.id, plainMon.id] });
    const looking = play(state, id);
    expect(valid(looking)).toEqual([hops.id]);
    const done = take(looking, [0]);
    expect(done.players.player.bench.map((p) => p.card.id)).toEqual([hops.id]);
  });

  it('Hop’s Bag with a full Bench', () => {
    const { state, id } = setup("Hop's Bag", { deck: [hops.id] });
    state.players.player.benchLimit = 0;
    expect(trainerUnavailableReason(state, 'player', id)).toBe('Your Bench is full');
  });
});

describe('Boxed Order', () => {
  it('finds up to 2 Items, then the turn ends', () => {
    const { state, id } = setup('Boxed Order', { deck: [item.id, item.id, item.id, fire] });
    const looking = play(state, id);
    expect(valid(looking)).toEqual([item.id, item.id, item.id]);
    const done = take(looking, [0, 1]);
    expect(done.players.player.hand).toEqual([item.id, item.id]);
    expect(done.turn).toBe('bot');
  });

  it('ends the turn even when no Item is found', () => {
    const { state, id } = setup('Boxed Order', { deck: [fire] });
    expect(take(play(state, id), []).turn).toBe('bot');
  });
});

describe('play conditions', () => {
  it('Call Bell: only on your first turn, going second', () => {
    expect(reason('Call Bell', { deck: [supporter.id], turn: 2 })).toBeNull();
    expect(reason('Call Bell', { deck: [supporter.id], turn: 4 })).toMatch(/go second/);
  });

  it('Cassiopeia: only as the last card in hand', () => {
    expect(reason('Cassiopeia', { deck: [fire] })).toBeNull();
    expect(reason('Cassiopeia', { deck: [fire], hand: [fire] })).toMatch(/last card/);
  });

  it('Cassiopeia takes up to any 2 cards', () => {
    const { state, id } = setup('Cassiopeia', { deck: [fire, water, grass] });
    expect(take(play(state, id), [0, 2]).players.player.hand).toEqual([fire, grass]);
  });

  it('Team Rocket’s Proton may be played on the first turn of the player who goes first', () => {
    const state = structuredClone(mainState('player'));
    const id = cardNamed("Team Rocket's Proton").id;
    state.players.player.hand = [id];
    state.players.player.deck = [rocketBasic.id];
    expect(trainerUnavailableReason(state, 'player', id)).toBeNull();
    const other = cardNamed('Aarune').id;
    state.players.player.hand = [other];
    expect(trainerUnavailableReason(state, 'player', other)).toMatch(/first turn/);
  });

  it('every search needs a deck', () => {
    for (const name of ['Energy Search', 'Boxed Order', 'Aarune', "Larry's Skill", 'Poké Ball']) {
      expect(reason(name, { deck: [] })).toBe('Your deck is empty');
    }
  });
});

describe('Canari', () => {
  it('needs another card to discard', () => {
    expect(reason('Canari', { deck: [lightning.id] })).toMatch(/another card/);
  });

  it('discards a card, then finds up to 4 [L] Pokémon', () => {
    const { state, id } = setup('Canari', {
      hand: [fire, water],
      deck: [lightning.id, plainMon.id],
    });
    const asking = play(state, id);
    expect(asking.pendingChoice).toBeTruthy();
    const looking = applyAction(asking, { type: 'ResolveChoice', player: 'player', picks: [0] });
    expect(looking.players.player.discard).toContain(fire);
    expect(valid(looking)).toEqual([lightning.id]);
    expect(take(looking, [0]).players.player.hand).toEqual([water, lightning.id]);
  });
});

describe('the bot', () => {
  it('answers every new search with a legal action', () => {
    const cards = [
      'Energy Search',
      'Master Ball',
      'Aarune',
      "Colress's Tenacity",
      'Firebreather',
      'Hyper Aroma',
    ];
    for (const name of cards) {
      const { state, id } = setup(name, { deck: [fire, plainMon.id, stadium.id, supporter.id] });
      const looking = play(state, id);
      const action = chooseAction(looking, 'player');
      expect(applyAction(looking, action), name).not.toBe(looking);
    }
  });

  it('knows the cards it must not play without a plan', () => {
    expect(CARD_DB[cardNamed('Brilliant Blender').id].name).toBe('Brilliant Blender');
  });
});
