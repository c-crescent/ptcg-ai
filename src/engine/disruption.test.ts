import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { eachRow } from '../eachRow';
import { applyAction, canAttachEnergy, canEvolve, trainerUnavailableReason } from './actions';
import { chooseAction } from '../ai/bot';
import { CARD_LIST } from '../cards/data';
import { searchChoices } from './search';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed as named,
  energyFor,
  mainState,
  makeMon,
  nextTurn,
  rngFor,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState } from './types';

/** Batch N: attacks on the opponent's hand and deck, and on the top of the attacker's own deck. */

const wall = (overrides: Partial<CardDef> = {}): CardDef => ({
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && (c.hp ?? 0) >= 340)!,
  type: 'Colorless',
  abilities: undefined,
  weakness: undefined,
  resistance: undefined,
  tags: [],
  subtypes: ['Basic'],
  prizeValue: 1,
  hp: 900,
  ...overrides,
});
type Tweak = (state: GameState) => void;

const E = (type: 'Fire' | 'Water' | 'Grass' | 'Lightning') => basicEnergyOf(type)!.id;
const basic = named('Solrock').id;
const item = named('Poké Ball').id;
const tool = named('Air Balloon').id;
const judge = named('Judge').id;
const stadium = named('Community Center').id;
const me = (s: GameState) => s.players.player;
const foe = (s: GameState) => s.players.bot;
const dealt = (state: GameState) => state.attackHits?.[0]?.damage ?? 0;
const filler = (n: number) => Array.from({ length: n }, () => E('Fire'));

function setup(key: string, tweak?: Tweak, turn = 4): { state: GameState; index: number } {
  const [cardName, attackName] = key.split('|');
  const card = named(cardName, attackName);
  const index = card.attacks!.findIndex((a) => a.name === attackName);
  let state = structuredClone(advanceTo(mainState('bot'), turn));
  state = withActive(
    state,
    'player',
    makeMon(card, { energyCards: energyFor(card.attacks![index].cost) }),
  );
  state = withBench(state, 'player', [makeMon(named('Solrock'))]);
  state = withActive(state, 'bot', makeMon(wall()));
  state = withBench(state, 'bot', [makeMon(named('Solrock'))]);
  me(state).deck = filler(20);
  foe(state).deck = filler(20);
  me(state).hand = [];
  foe(state).hand = [item, E('Water'), basic];
  me(state).discard = [];
  foe(state).discard = [];
  tweak?.(state);
  return { state, index };
}
const attackWith = (key: string, tweak?: Tweak, turn?: number) => {
  const { state, index } = setup(key, tweak, turn);
  return applyAction(state, { type: 'Attack', player: 'player', attackIndex: index });
};
const choose = (state: GameState, picks: number[]) =>
  applyAction(state, { type: 'ResolveChoice', player: state.pendingChoice!.player, picks });
const heads = (state: GameState) => (state.coinFlips ?? []).filter((f) => f === 'heads').length;

describe('The top of a deck', () => {
  it("discards N of the opponent's cards", () =>
    eachRow(
      [
        ['Deino|Stomp Off', 1],
        ['Drilbur|Burrow', 1],
        ['Gurdurr|Hammer Arm', 1],
        ['Sizzlipede|Controlled Burn', 1],
        ['Spiritomb|Mountain Breaker', 1],
        ["Team Rocket's Larvitar|Mountain Munch", 1],
        ['Great Tusk|Land Collapse', 1],
        ['Mega Heracross ex|Mountain Ramming', 2],
        ['Tyranitar|Cracking Stomp', 2],
        ['Zweilous|Stomp Off', 2],
        ['Hydreigon ex|Crashing Headbutt', 3],
        ['Mega Scrafty ex|Outlaw Leg', 1],
        ['Scovillain ex|Two-Headed Crushing', 1],
      ] as [string, number][],
      (key, count) => {
        const done = attackWith(key);
        expect(foe(done).deck).toHaveLength(20 - count - 1); // and the card drawn for their turn
        const random = /^(Mega Scrafty|Scovillain)/.test(key) ? 1 : 0;
        expect(foe(done).discard).toHaveLength(count + random);
      },
    ));

  it('Land Collapse: 3 more after an Ancient Supporter; coins for Maushold and Tyrantrum', () => {
    const tusk = attackWith('Great Tusk|Land Collapse', (s) => {
      s.turnFlags.supporterName = "Explorer's Guidance";
    });
    expect(foe(tusk).discard).toHaveLength(4);
    for (let seed = 1; seed <= 4; seed += 1) {
      const maus = attackWith('Maushold|Gnaw Together', (s) => {
        me(s).bench.push(makeMon(named('Maushold')));
        s.rngState = seed * 7919;
      });
      expect(maus.coinFlips?.length).toBe(2); // one coin for each Maushold in play
      expect(foe(maus).discard).toHaveLength(2 * heads(maus));
      const tyrantrum = attackWith('Tyrantrum|Wreak Havoc', (s) => {
        s.rngState = seed * 7919;
      });
      expect(foe(tyrantrum).discard).toHaveLength(heads(tyrantrum));
    }
  });

  it('discards N of your own', () =>
    eachRow(
      [
        ['Haxorus|Dragon Pulse', 3],
        ['Wo-Chien|Entangling Whip', 3],
        ['Salamence ex|Dragon Pulse', 2],
        ['Gible|Dragon Pulse', 1],
        ['Gabite|Dragon Pulse', 2],
      ] as [string, number][],
      (key, count) => {
        expect(me(attackWith(key)).deck).toHaveLength(20 - count);
      },
    ));

  it('Hammer-lanche and Destructo-Press count what they find', () => {
    const lanche = attackWith('Mega Abomasnow ex|Hammer-lanche', (s) => {
      me(s).deck = [E('Water'), E('Fire'), E('Water'), item, E('Grass'), E('Fire'), E('Water')];
    });
    expect(dealt(lanche)).toBe(200);
    expect(me(lanche).deck).toEqual([E('Water')]);
    const iron = named('Iron Thorns').id;
    const press = attackWith('Iron Thorns|Destructo-Press', (s) => {
      me(s).deck = [iron, E('Fire'), named('Prime Catcher').id, basic, E('Water'), E('Grass')];
    });
    expect(dealt(press)).toBe(140);
    expect(me(press).discard).toEqual(expect.arrayContaining([iron, named('Prime Catcher').id]));
    expect(me(press).deck).toHaveLength(4);
  });

  it('looks at the top of a deck: bench Pokémon, attach Energy, discard, reorder', () => {
    const gate = attackWith('Reuniclus|Summoning Gate', (s) => {
      me(s).deck = [basic, E('Fire'), basic, ...filler(10)];
    });
    expect(searchChoices(gate, gate.pendingSearch!)).toHaveLength(8);
    const benched = applyAction(gate, { type: 'ResolveSearch', player: 'player', picks: [0, 2] });
    expect(me(benched).bench).toHaveLength(3);
    eachRow(['Mega Delphox ex|Trick Portal', 'Tatsugiri ex|Cinnabar Lure'], (key) => {
      expect(attackWith(key).pendingSearch?.scope).toMatchObject({ kind: 'top' });
    });
    const rain = attackWith('Lapras ex|Larimar Rain');
    expect(rain.pendingAttach).toMatchObject({ count: 'any', leftover: 'shuffle' });
    expect(rain.pendingAttach!.cards).toHaveLength(20);
    const dig = attackWith('Rockruff|Dig It Up', (s) => {
      me(s).deck = [item, ...filler(3)];
    });
    expect(
      applyAction(dig, { type: 'ResolveSearch', player: 'player', picks: [0] }).players.player
        .discard,
    ).toEqual([item]);
    const eye = attackWith('Gothorita|Fortunate Eye', (s) => {
      foe(s).deck = [item, basic, E('Water'), judge, tool, ...filler(3)];
    });
    expect(eye.pendingSearch).toMatchObject({ deckOwner: 'bot', min: 5, max: 5 });
    const ordered = applyAction(eye, {
      type: 'ResolveSearch',
      player: 'player',
      picks: [4, 3, 2, 1, 0],
    });
    // Tool went on top, and the opponent drew it for their turn.
    expect(foe(ordered).hand.at(-1)).toBe(tool);
    expect(foe(ordered).deck.slice(0, 4)).toEqual([judge, E('Water'), basic, item]);
  });

  it("Haughty Order uses an attack of a Pokémon in the opponent's top 10, or none", () => {
    const asked = attackWith("Team Rocket's Persian ex|Haughty Order", (s) => {
      foe(s).deck = [named('Gurdurr', 'Hammer Arm').id, ...filler(12)];
    });
    expect(asked.pendingChoice?.options.length).toBeGreaterThan(0);
    expect(foe(asked).deck).toHaveLength(13);
    const pick = asked.pendingChoice!.options.findIndex(
      (o) =>
        o.kind === 'attack' &&
        named('Gurdurr', 'Hammer Arm').attacks![o.attackIndex].name === 'Hammer Arm',
    );
    const used = choose(asked, [pick]);
    expect(used.turn).toBe('bot');
    expect(foe(used).discard).toHaveLength(1); // Hammer Arm discarded the top card
    expect(choose(asked, []).turn).toBe('bot');
  });
});

describe("The opponent's hand", () => {
  it('a random card: discarded, or shuffled into the deck', () => {
    eachRow(
      [
        'Espeon ex|Psych Out',
        'Gourgeist ex|Ghostly Touch',
        'Scraggy|Knock Off',
        "Team Rocket's Chingling|Chiming Commotion",
        'Tyranitar ex|Tyrannical Crush',
      ],
      (key) => {
        const done = attackWith(key);
        expect(foe(done).hand).toHaveLength(3); // 2, and the card drawn for their turn
        expect(foe(done).discard).toHaveLength(1);
      },
    );
    eachRow(
      ['Aipom|Astonish', 'Snorunt|Astonish', "Team Rocket's Meowth|Paw-cket Pilfer"],
      (key) => {
        const done = attackWith(key);
        expect(foe(done).hand).toHaveLength(3);
        expect(foe(done).deck).toHaveLength(20);
      },
    );
  });

  it('revealed, and a card chosen from it', () => {
    eachRow(['Hoothoot|Silent Wing', 'Shinx|Curiosity'], (key) => {
      expect(attackWith(key).log.some((line) => line.includes('revealed their hand'))).toBe(true);
    });
    eachRow(['Luxray ex|Piercing Gaze', 'Mega Absol ex|Claw of Darkness'], (key) => {
      const done = choose(attackWith(key), [1]);
      expect(foe(done).hand.slice(0, 2)).toEqual([item, basic]);
      expect(foe(done).discard).toEqual([E('Water')]);
    });
    const swipe = choose(attackWith("N's Purrloin|Thieving Swipe"), [0]);
    expect(foe(swipe).deck.at(-1)).toBe(item);
    const pull = attackWith('Lickitung|Tongue Pull', (s) => {
      foe(s).hand = [basic, item, basic];
    });
    expect(pull.pendingChoice).toMatchObject({ min: 0, max: 2 });
    expect(foe(choose(pull, [0, 1])).bench).toHaveLength(3);
    const crush = attackWith('Rotom|Crushing Pulse', (s) => {
      foe(s).hand = [item, tool, judge, basic];
    });
    expect(foe(crush).hand.slice(0, 2)).toEqual([judge, basic]);
  });

  it('damage for what is there', () => {
    const hand = (s: GameState) => (foe(s).hand = [item, judge, tool, basic, E('Water')]);
    expect(dealt(attackWith('Whimsicott ex|Wondrous Cotton', hand))).toBe(150);
    expect(dealt(attackWith('Chandelure|Mind Ruler', hand))).toBe(150);
  });

  it("Look-Alike Show uses a Supporter's effect from there", () => {
    const asked = attackWith('Mr. Mime|Look-Alike Show', (s) => {
      foe(s).hand = [judge, item];
      me(s).hand = [item, item, item, item, item, item];
    });
    expect(asked.pendingChoice?.options).toEqual([{ kind: 'mode', label: 'Judge' }]);
    const done = choose(asked, [0]);
    expect(me(done).hand).toHaveLength(4); // Judge: both players shuffle and draw 4
    expect(foe(done).hand).toHaveLength(5); // and the card drawn for their turn
    expect(foe(done).discard).not.toContain(judge); // the card stays theirs
  });

  it('the opponent chooses what goes', () => {
    const words = attackWith('Banette|Cursed Words', (s) => {
      foe(s).hand = [item, judge, basic, tool, E('Water')];
    });
    expect(words.pendingChoice).toMatchObject({ player: 'bot', min: 3, max: 3 });
    const shuffled = applyAction(words, chooseAction(words, 'bot'));
    expect(foe(shuffled).hand).toHaveLength(3);
    expect(foe(shuffled).deck).toHaveLength(22);
    const scorch = attackWith('Salazzle|Sudden Scorching');
    expect(scorch.pendingChoice?.min).toBe(1);
    const evolved = attackWith('Salazzle|Sudden Scorching', (s) => {
      foe(s).hand.push(judge, tool); // more than 3, or the choice would answer itself
      me(s).active!.evolvedFrom = [named('Salandit').id];
      me(s).active!.turnPlayed = s.turnNumber;
    });
    expect(evolved.pendingChoice?.min).toBe(3);
    const hacking = attackWith("Team Rocket's Porygon|Hacking", (s) => {
      me(s).hand = [item, judge];
    });
    expect(hacking.pendingChoice?.player).toBe('player');
    const theirTurn = choose(hacking, [0]);
    expect(me(theirTurn).discard).toContain(item);
    expect(theirTurn.pendingChoice?.player).toBe('bot');
    const done = applyAction(theirTurn, chooseAction(theirTurn, 'bot'));
    expect(foe(done).discard).toEqual([E('Water')]); // the bot gives up its Energy first
    expect(attackWith("Team Rocket's Porygon|Hacking").pendingChoice).toBeNull(); // nothing to discard
  });
});

describe("The opponent's Pokémon", () => {
  it('Upthrusting Horns: 2 Energy of an Active Stage 2 into the hand, if the player wants', () => {
    const load = (stage: string) => (s: GameState) => {
      foe(s).active!.card = wall({ subtypes: [stage] });
      foe(s).active!.energyCards = [E('Water'), E('Grass'), E('Fire')];
    };
    const asked = attackWith('Paldean Tauros|Upthrusting Horns', load('Stage 2'));
    expect(asked.pendingChoice?.energyCost).toBe(2);
    const done = choose(asked, [0, 2]);
    expect(foe(done).active!.energyCards).toEqual([E('Grass')]);
    expect(foe(done).hand).toEqual(expect.arrayContaining([E('Water'), E('Fire')]));
    expect(choose(asked, []).players.bot.active!.energyCards).toHaveLength(3);
    expect(
      attackWith('Paldean Tauros|Upthrusting Horns', load('Stage 1')).pendingChoice,
    ).toBeNull();
  });

  it('Mystical Eyes devolves one of them', () => {
    const asked = attackWith('Espathra|Mystical Eyes', (s) => {
      foe(s).bench[0] = makeMon(named('Gurdurr'), { evolvedFrom: [named('Timburr').id] });
    });
    const done = asked.pendingChoice ? choose(asked, [0]) : asked; // one option: answered by itself
    expect(foe(done).bench[0].card.name).toBe('Timburr');
    expect(foe(done).hand).toContain(named('Gurdurr').id);
  });
});

describe('During their next turn', () => {
  /** The opponent's turn after the attack, with these cards in hand. */
  const theirTurn = (key: string, hand: string[], tweak?: Tweak, turn?: number) => {
    const state = structuredClone(attackWith(key, tweak, turn));
    expect(state.turn).toBe('bot');
    foe(state).hand = hand;
    return state;
  };
  const why = (state: GameState, id: string) => trainerUnavailableReason(state, 'bot', id);

  it('no Items, Supporters or Stadiums from the hand', () => {
    eachRow(['Frillish|Oceanic Gloom', 'Galvantula ex|Fulgurite'], (key) => {
      const state = theirTurn(key, [item, judge]);
      expect(why(state, item)).toMatch(/Item/);
      expect(why(state, judge)).toBeNull();
      expect(why(nextTurn(nextTurn(state)), item)).toBeNull(); // only for that turn
    });
    expect(me(attackWith('Galvantula ex|Fulgurite')).active!.energyCards).toEqual([]);
    expect(attackWith('Scream Tail ex|Scream').turn).toBe('player'); // not on turn 4
    const scream = theirTurn('Scream Tail ex|Scream', [judge, item], undefined, 2);
    expect(why(scream, judge)).toMatch(/Supporter/);
    expect(why(scream, item)).toBeNull();
    const own = (s: GameState) => {
      s.stadium = stadium;
      s.stadiumOwner = 'bot';
    };
    const earth = theirTurn('Chi-Yu|Scorching Earth', [stadium], own);
    expect(earth.stadium).toBeNull();
    expect(why(earth, stadium)).toMatch(/Stadium/);
    const mine = attackWith('Chi-Yu|Scorching Earth', (s) => {
      own(s);
      s.stadiumOwner = 'player';
    });
    expect(mine.stadium).toBe(stadium);
  });

  it('no evolving from the hand, no Energy from the hand to the Defending Pokémon', () => {
    const gurdurr = named('Gurdurr').id;
    const jam = theirTurn('Bronzong|Evolution Jammer', [gurdurr], (s) => {
      foe(s).bench[0] = makeMon(named('Timburr'));
    });
    expect(canEvolve(jam, 'bot', gurdurr, 0)).toBe(false);
    const roots = theirTurn('Trevenant|Cursed Roots', [E('Water')]);
    expect(canAttachEnergy(roots, 'bot', E('Water'), 'active')).toBe(false);
    expect(canAttachEnergy(roots, 'bot', E('Water'), 0)).toBe(true);
  });

  it('Quaking Fist: a Trainer needs heads, tails discards it instead', () => {
    for (const flip of ['heads', 'tails'] as const) {
      const state = theirTurn('Seismitoad|Quaking Fist', [judge]);
      state.rngState = rngFor(flip);
      const done = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: judge });
      expect(foe(done).hand).toHaveLength(flip === 'heads' ? 4 : 0);
      expect(done.turnFlags.supporterPlayed).toBe(true);
    }
  });
});
