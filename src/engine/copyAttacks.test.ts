import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction, attackUnavailableReason, type Action } from './actions';
import { chooseAction } from '../ai/bot';
import { CARD_LIST } from '../cards/data';
import {
  advanceTo,
  basicEnergyOf,
  cardNamed,
  energyFor,
  mainState,
  makeMon,
  withActive,
  withBench,
} from './testUtils';
import type { CardDef, GameState, PokemonInPlay } from './types';
import { eachRow } from '../eachRow';

const psychic = basicEnergyOf('Psychic')!.id;
const dark = basicEnergyOf('Darkness')!.id;
const metal = basicEnergyOf('Metal')!.id;
const plain: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  weakness: undefined,
  resistance: undefined,
  abilities: undefined,
  tags: undefined,
};
const mon = (name: string, attack?: string, extra: Partial<PokemonInPlay> = {}) =>
  makeMon(cardNamed(name, attack), extra);

/** The player's turn 4: `active` against a sturdy defender, with that Bench. */
function game(active: PokemonInPlay, bench: PokemonInPlay[] = [], defender = plain): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  state = withActive(state, 'player', active);
  state = withBench(state, 'player', bench);
  state = withActive(state, 'bot', makeMon(defender));
  return withBench(state, 'bot', [makeMon(plain)]);
}
const act = (state: GameState, action: Action) => {
  const next = applyAction(state, action);
  expect(next).not.toBe(state);
  return next;
};
const attack = (state: GameState, attackIndex = 0, benchSource?: number) =>
  act(state, { type: 'Attack', player: 'player', attackIndex, benchSource });
/** Pick the offered attack with this name. */
const choose = (state: GameState, name: string) => {
  const options = state.pendingChoice!.options;
  const index = options.findIndex(
    (o) =>
      o.kind === 'attack' &&
      CARD_LIST.find((c) => c.id === o.cardId)!.attacks![o.attackIndex].name === name,
  );
  expect(index).toBeGreaterThanOrEqual(0);
  return act(state, { type: 'ResolveChoice', player: 'player', picks: [index] });
};
const dealt = (state: GameState) => state.players.bot.active!.damageCounters * 10;

describe("Night Joker (N's Zoroark ex)", () => {
  const zoroark = () => mon("N's Zoroark ex", 'Night Joker', { energyCards: [dark, dark] });
  const zekrom = () => mon("N's Zekrom", 'Shred');

  it("uses a Benched N's Pokémon's attack for Night Joker's cost, as a Darkness attack", () => {
    const weak = { ...plain, weakness: 'Darkness' as const };
    const asked = attack(game(zoroark(), [zekrom()], weak));
    expect(asked.pendingChoice!.options).toHaveLength(2);
    expect(asked.turn).toBe('player');
    const done = choose(asked, 'Shred');
    expect(dealt(done)).toBe(140);
    expect(done.turn).toBe('bot');
  });

  it('does not ask when there is one attack, and does nothing with none', () => {
    expect(dealt(attack(game(zoroark(), [mon("N's Zorua")])))).toBe(20);
    const none = attack(game(zoroark(), [mon('Solrock')]));
    expect(dealt(none)).toBe(0);
    expect(none.turn).toBe('bot');
  });

  it('the bot picks the biggest attack', () => {
    const state = game(zoroark(), [mon("N's Zorua"), zekrom()]);
    const asked = attack(state);
    const answer = chooseAction(asked, 'player');
    expect(answer.type).toBe('ResolveChoice');
    expect(dealt(applyAction(asked, answer))).toBe(250);
  });
});

describe('Seek Inspiration (Slowking)', () => {
  const slowking = (extra: string[] = []) =>
    mon('Slowking', 'Seek Inspiration', {
      energyCards: [...energyFor(['Psychic', 'Colorless']), ...extra],
    });
  const seek = (top: CardDef, extra: string[] = [], bench: PokemonInPlay[] = []) => {
    const state = game(slowking(extra), bench);
    state.players.player.deck.unshift(top.id);
    const index = state.players.player.active!.card.attacks!.findIndex(
      (a) => a.name === 'Seek Inspiration',
    );
    return attack(state, index);
  };

  it('"this Pokémon" in the copied attack is Slowking', () => {
    const done = choose(seek(cardNamed('Annihilape', 'Tantrum')), 'Tantrum');
    expect(dealt(done)).toBe(130);
    expect(done.players.player.active!.status).toEqual(['Confused']);
    expect(done.players.player.discard).toContain(cardNamed('Annihilape', 'Tantrum').id);
  });

  it('the top card is only discarded', () =>
    eachRow(
      [
        ['a Pokémon with a Rule Box', cardNamed('Latias ex', 'Eon Blade')],
        ['an Energy', basicEnergyOf('Fire')!],
      ],
      (_, top) => {
        const done = seek(top);
        expect(done.players.player.discard).toContain(top.id);
        expect(dealt(done)).toBe(0);
        expect(done.turn).toBe('bot');
      },
    ));

  it('a copied attack may ask its own question before the turn ends', () => {
    const asked = choose(seek(cardNamed('Slowpoke', 'Dangle Tail')), 'Dangle Tail');
    // The Slowpoke just discarded is the only Pokémon there, so it comes straight back.
    expect(asked.players.player.hand).toContain(cardNamed('Slowpoke', 'Dangle Tail').id);
    expect(asked.turn).toBe('bot');
  });

  it("asks about a copied attack's add-on, and pays it with Slowking's Energy", () => {
    const hammer = cardNamed('Metagross', 'Metallic Hammer');
    const asked = choose(seek(hammer, [metal, metal, metal]), 'Metallic Hammer');
    expect(asked.pendingConfirm).toMatchObject({ source: 'Metallic Hammer' });
    const yes = act(asked, { type: 'ResolveConfirm', player: 'player', yes: true });
    expect(dealt(yes)).toBe(300);
    expect(yes.players.player.active!.energyCards).toHaveLength(2);
    expect(yes.turn).toBe('bot');
    const no = act(asked, { type: 'ResolveConfirm', player: 'player', yes: false });
    expect(dealt(no)).toBe(150);
    // The bot answers it too.
    expect(chooseAction(asked, 'player').type).toBe('ResolveConfirm');
  });

  it('Metallic Hammer with 1 or 2 Metal Energy: yes still adds 150 and discards what there is', () =>
    eachRow([0, 1, 2], (count) => {
      const extra = Array.from({ length: count }, () => metal);
      const asked = choose(
        seek(cardNamed('Metagross', 'Metallic Hammer'), extra),
        'Metallic Hammer',
      );
      expect(asked.pendingConfirm).toMatchObject({ source: 'Metallic Hammer' });
      // With no Metal Energy (the Slowking deck has none) the 150 more is free: the bot always takes it.
      if (count === 0)
        expect(chooseAction(asked, 'player')).toMatchObject({ type: 'ResolveConfirm', yes: true });
      const done = act(asked, { type: 'ResolveConfirm', player: 'player', yes: true });
      expect(dealt(done)).toBe(300);
      expect(done.players.player.active!.energyCards).toEqual(energyFor(['Psychic', 'Colorless']));
      expect(done.players.player.discard.filter((id) => id === metal)).toHaveLength(count);
    }));

  it('the bot takes the extra damage when it costs nothing', () => {
    const asked = choose(seek(cardNamed('Metagross', 'Metallic Hammer')), 'Metallic Hammer');
    expect(chooseAction(asked, 'player')).toMatchObject({ type: 'ResolveConfirm', yes: true });
  });

  it("a copied Trifrost discards Slowking's own Energy", () => {
    const done = seek(cardNamed('Kyurem', 'Trifrost')); // its only attack: not asked
    expect(done.players.player.active!.energyCards).toEqual([]);
    expect(dealt(done)).toBe(110); // two opposing Pokémon: both are hit without asking
    expect(done.players.bot.bench[0].damageCounters).toBe(11);
    expect(done.turn).toBe('bot');
  });

  it('another Seek Inspiration discards another card', () => {
    const state = game(slowking());
    const king = cardNamed('Slowking', 'Seek Inspiration');
    state.players.player.deck.unshift(king.id, cardNamed('Annihilape', 'Tantrum').id);
    let done = choose(attack(state), 'Seek Inspiration');
    done = choose(done, 'Tantrum');
    expect(dealt(done)).toBe(130);
  });
});

describe('Memory Helix (Mew ex)', () => {
  const mew = (energyCards: string[]) => mon('Mew ex', 'Teleportation Burst', { energyCards });

  it("uses a Benched Pokémon's attack, paying that attack's cost", () => {
    const metagross = mon('Metagross', 'Metallic Hammer');
    const index = metagross.card.attacks!.findIndex((a) => a.name === 'Metallic Hammer');
    const poor = game(mew([psychic]), [metagross]);
    expect(attackUnavailableReason(poor, 'player', index, 0)).toBe('Not enough Energy');
    const rich = game(mew([metal, metal, metal, metal]), [metagross]);
    // The borrowed attack's add-on is asked as usual.
    const asked = attack(rich, index, 0);
    const done = act(asked, { type: 'ResolveConfirm', player: 'player', yes: true });
    expect(dealt(done)).toBe(300);
    expect(done.players.player.active!.card.name).toBe('Mew ex');
    expect(done.turn).toBe('bot');
  });

  it('is only for Mew', () => {
    const state = game(mon('Solrock', undefined, { energyCards: [psychic] }), [mew([])]);
    expect(
      applyAction(state, { type: 'Attack', player: 'player', attackIndex: 0, benchSource: 0 }),
    ).toBe(state);
  });

  it('the bot borrows the bigger attack', () => {
    const state = game(mew([dark, dark, dark]), [mon('Genesect', 'Magnetic Blast')]);
    state.players.player.active!.energyCards = [metal, psychic, psychic];
    state.players.player.hand = [];
    state.turnFlags.energyAttached = true;
    expect(chooseAction(state, 'player')).toMatchObject({ type: 'Attack', benchSource: 0 });
  });
});
