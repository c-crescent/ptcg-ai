import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction } from '../engine/actions';
import { ATTACK_EFFECTS } from '../engine/effects';
import { CARD_DB, CARD_LIST } from '../cards/data';
import {
  advanceTo,
  cardNamed,
  energyFor,
  mainState,
  makeMon,
  withActive,
  withBench,
  withHand,
} from '../engine/testUtils';
import type { CardDef, GameState, PokemonInPlay } from '../engine/types';
import { actingPlayer, chooseAction } from './bot';
import { attackOutcome } from './outcome';
import { usableAttacks } from './situation';
import { threatTo } from './threat';
import { eachRow } from '../eachRow';

const dummy = (hp: number, prizeValue = 1, tags?: string[]): PokemonInPlay =>
  makeMon({
    ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
    hp,
    prizeValue,
    tags,
    weakness: undefined,
    resistance: undefined,
    abilities: undefined,
    attacks: [],
  } as CardDef);

/** `name` Active with the Energy for `attack`, on the bot's turn. */
function game(
  name: string,
  attack: string,
  theirActive: PokemonInPlay,
  theirBench: PokemonInPlay[],
  bench: PokemonInPlay[] = [dummy(100)],
): GameState {
  const card = cardNamed(name, attack);
  const cost = card.attacks!.find((a) => a.name === attack)!.cost;
  let state = structuredClone(advanceTo(mainState('bot'), 3));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state = withActive(state, 'bot', makeMon(card, { energyCards: energyFor(cost) }));
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', []);
  state = withActive(state, 'player', theirActive);
  state = withBench(state, 'player', theirBench);
  state.turnFlags.energyAttached = true;
  return state;
}
const outcome = (state: GameState, attack: string) =>
  attackOutcome(
    state,
    'bot',
    usableAttacks(state, 'bot').find((e) => e.attack.name === attack)!,
  );

/** Let the bot attack and answer what the attack asks; the Prizes it took. */
function play(state: GameState): number {
  let current = applyAction(state, chooseAction(state, 'bot'));
  expect(current).not.toBe(state);
  while (current.pendingChoice) {
    current = applyAction(current, chooseAction(current, actingPlayer(current)));
  }
  return state.players.bot.prizes.length - current.players.bot.prizes.length;
}

describe('chosen damage', () => {
  const chosen = Object.keys(ATTACK_EFFECTS).filter((key) => ATTACK_EFFECTS[key].chosen);

  it('is described for every attack that picks its targets', () => {
    expect(chosen.map((key) => key.split('|')[1]).sort()).toEqual([
      'Aqua Split',
      'Aura Sphere',
      'Aura Sphere',
      'Blizzard',
      'Blizzard Burst',
      "Bug's Cannon",
      'Chilling Wings',
      'Crimson Blaster',
      'Cruel Arrow',
      'Dirty Beam',
      'Dual Bolt',
      'Dual Tail',
      'Explosion Y',
      'Feather Shot',
      'Flamebody Cannon',
      'Frost Bullet',
      'Garnet Volley',
      'Ground Crasher',
      'Hazardous Greed',
      'Hydro Jet',
      'Inferno Kick Flurry',
      'Insta-Strike',
      'Jetting Blow',
      'Lightning Laser',
      'Linear Attack',
      'Linear Attack',
      'Magical Bullet',
      'Mirage Barrage',
      'Obsidian',
      'Piercing Drill',
      'Psyspear',
      'Quick Dive',
      'Roaring Scream',
      'Severe Squall',
      'Shadow Bullet',
      'Skill Dive',
      'Sky Wave',
      'Sonic Peridot',
      'Sonic Ripper',
      'Spinning Tail',
      'Spit Shot',
      'Split Bomb',
      'Super Sandstorm',
      'Targeted Dive',
      'Thunder Raid',
      'Thunderburst Storm',
      'Torrential Pump',
      'Trifrost',
      'Triple Laser',
      'Twin Shotels',
      'Wide Blast',
    ]);
  });

  // These only reach a target under a condition the board here doesn't meet (extra Energy, [W] Energy, a small
  // deck, a Benched Pokémon with damage counters, a Stadium, Prize cards taken): targets.test.ts plays them.
  // (Roaring Scream counts the damage counters on Scream Tail: engine/cards/asc.test.ts.)
  const conditional = [
    'Ground Crasher',
    'Blizzard Burst',
    'Super Sandstorm',
    'Psyspear',
    'Hazardous Greed',
    'Hydro Jet',
    'Piercing Drill',
    'Magical Bullet',
    'Roaring Scream',
  ];

  it('for each chosen-target attack, the estimate is what happens when it is used', () =>
    eachRow(
      chosen.filter((key) => !conditional.includes(key.split('|')[1])),
      (key) => {
        const [name, attack] = key.split('|');
        // Frail Pokémon ex on the Bench, so every one the attack reaches is Knocked Out.
        const frail = () => dummy(10, 2, ['ex']);
        const state = game(name, attack, dummy(990), [frail(), frail(), frail(), dummy(990)]);
        state.players.bot.prizes = [
          ...state.players.bot.prizes,
          ...state.players.bot.deck.slice(0, 6),
        ];
        const expected = outcome(state, attack).prizes;
        expect(expected).toBeGreaterThan(0);
        // Only this attack, so the bot uses it.
        state.players.bot.active!.card = {
          ...state.players.bot.active!.card,
          attacks: state.players.bot.active!.card.attacks!.filter((a) => a.name === attack),
        };
        expect(play(state)).toBe(expected);
      },
    ));

  it('no Weakness for the attacks that say so: the estimate for their Active Pokémon is what happens', () => {
    const noWeakness = chosen.filter((key) => ATTACK_EFFECTS[key].chosen?.noWeakness);
    expect(noWeakness.map((key) => key.split('|')[1]).sort()).toEqual([
      'Severe Squall',
      'Sonic Peridot',
      'Twin Shotels',
    ]);
    eachRow(noWeakness, (key) => {
      const [name, attack] = key.split('|');
      const type = cardNamed(name, attack).type;
      const amount = ATTACK_EFFECTS[key].chosen!.damage as number;
      // Weak to the attacker, with HP that only Weakness (double) would Knock Out.
      const state = game(name, attack, dummy(amount + 10, 1, ['ex']), [dummy(990)]);
      state.players.bot.prizes = [
        ...state.players.bot.prizes,
        ...state.players.bot.deck.slice(0, 6),
      ];
      state.players.player.active!.card = { ...state.players.player.active!.card, weakness: type };
      expect(outcome(state, attack).prizes).toBe(0);
      state.players.bot.active!.card = {
        ...state.players.bot.active!.card,
        attacks: state.players.bot.active!.card.attacks!.filter((a) => a.name === attack),
      };
      expect(play(state)).toBe(0);
    });
  });

  it('takes the Pokémon worth the most Prizes among those it can Knock Out', () => {
    const state = game('Cacturne', 'Linear Attack', dummy(990), [dummy(20, 1), dummy(30, 2)]);
    expect(outcome(state, 'Linear Attack')).toEqual({ prizes: 2, damage: 30 });
    expect(play(state)).toBe(2);
  });

  it('needs no gust for what it already reaches', () => {
    const state = game('Cacturne', 'Linear Attack', dummy(990), [dummy(30, 2)]);
    state.players.bot.prizes = state.players.bot.prizes.slice(0, 2);
    state.players.bot.hand = [cardNamed("Boss's Orders").id];
    expect(chooseAction(state, 'bot').type).toBe('Attack');
  });
});

describe('copied attacks', () => {
  const zekrom = makeMon(cardNamed("N's Zekrom"));
  const strongest = Math.max(...zekrom.card.attacks!.map((a) => a.damage));

  it('Night Joker is worth the best attack it can copy', () => {
    const state = game("N's Zoroark ex", 'Night Joker', dummy(990), [], [zekrom]);
    expect(outcome(state, 'Night Joker').damage).toBe(strongest);
    expect(outcome({ ...state, players: structuredClone(state.players) }, 'Night Joker')).toEqual(
      outcome(state, 'Night Joker'),
    );
    const none = game("N's Zoroark ex", 'Night Joker', dummy(990), [], [dummy(100)]);
    expect(outcome(none, 'Night Joker').damage).toBe(0);
  });

  it('Night Joker threatens with the best attack it can copy, and with nothing when it has none', () => {
    const mine = dummy(990);
    const facing = (beside: PokemonInPlay) => {
      const state = game("N's Zoroark ex", 'Night Joker', mine, [], [beside]);
      return threatTo(state, 'player', mine);
    };
    expect(facing(zekrom)).toBe(strongest);
    expect(facing(dummy(100))).toBe(0);
  });

  it('copies the attack that gets the most, not the highest printed number', () => {
    // Printed 0, but Knocks Out a 2-Prizer on the Bench.
    const sniper = makeMon(cardNamed('Cacturne', 'Linear Attack'));
    let state = game("N's Zoroark ex", 'Night Joker', dummy(990), [dummy(30, 2)], [dummy(100)]);
    sniper.card = { ...sniper.card, name: 'Cacturne' };
    const attack = state.players.bot.active!.card.attacks!.findIndex(
      (a) => a.name === 'Night Joker',
    );
    state = applyAction(state, { type: 'Attack', player: 'bot', attackIndex: attack });
    state.pendingChoice = {
      player: 'bot',
      source: 'Night Joker',
      prompt: '',
      handler: 'copyAttack',
      min: 1,
      max: 1,
      options: [
        { kind: 'attack', cardId: zekrom.card.id, attackIndex: 0 },
        {
          kind: 'attack',
          cardId: sniper.card.id,
          attackIndex: sniper.card.attacks!.findIndex((a) => a.name === 'Linear Attack'),
        },
      ],
    };
    expect(chooseAction(state, 'bot')).toMatchObject({ picks: [1] });
  });

  it('Seek Inspiration is judged without looking at the top card', () => {
    const state = game('Slowking', 'Seek Inspiration', dummy(990), []);
    const hitter = cardNamed("N's Zekrom").id;
    const energy = cardNamed('Judge').id;
    const judged = (deck: string[]) => {
      state.players.bot.deck = deck;
      state.players.bot.prizes = [];
      return outcome(state, 'Seek Inspiration').damage;
    };
    const half = judged([hitter, energy]);
    expect(judged([energy, hitter])).toBe(half);
    expect(half).toBeCloseTo(judged([hitter]) / 2);
    expect(judged([energy])).toBe(0);
    expect(CARD_DB[hitter].tags ?? []).not.toContain('ex');
  });
});
