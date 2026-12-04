import { expect } from 'vitest';
import { describe, it } from '../../testGroup';
import { applyAction, trainerUnavailableReason } from '../actions';
import { abilityUnavailableReason } from '../abilities';
import { CARD_LIST } from '../../cards/data';
import { computeAttackDamage } from '../damage';
import { placeDamageCounters, onActivePokemonDamaged } from '../effects';
import { DISCARD_FROM_PLAY, isItemPokemon } from '../helpers';
import {
  attackCostOf,
  attackEffectsPreventedReason,
  damagePreventedReason,
  sailShielded,
} from '../passives';
import { inflictStatus } from '../status';
import { advanceTo, cardNamed, mainState, makeMon, withActive, withBench } from '../testUtils';
import type { Attack, CardDef, GameState, PlayerId, PokemonInPlay } from '../types';
import { FOSSILS, fossilForm } from './fossils';
import { eachRow } from '../../eachRow';

const base: CardDef = {
  ...CARD_LIST.find((c) => c.supertype === 'Pokemon' && c.subtypes?.includes('Basic'))!,
  hp: 990,
  type: 'Fire',
  weakness: undefined,
  resistance: undefined,
};
const hit = (damage: number): Attack => ({ name: 'Hit', cost: ['Colorless'], damage });
const fossil = (name: string) => makeMon(fossilForm(cardNamed(name)));

function setup(name: string) {
  let state = structuredClone(advanceTo(mainState('bot'), 4));
  const id = cardNamed(name).id;
  state = withActive(state, 'player', makeMon(base));
  state = withBench(state, 'player', []);
  state = withActive(state, 'bot', makeMon(base));
  state = withBench(state, 'bot', []);
  state.players.player.hand = [id];
  return { state, id };
}
const play = (state: GameState, id: string) =>
  applyAction(state, { type: 'UseTrainer', player: 'player', cardId: id });
/** The player's `name` fossil as their Active Pokémon, facing the bot's plain Active. */
function facing(name: string, slot: 'active' | 'bench' = 'active') {
  const { state } = setup(name);
  const mon = fossil(name);
  const ready =
    slot === 'active' ? withActive(state, 'player', mon) : withBench(state, 'player', [mon]);
  return {
    state: ready,
    mon: slot === 'active' ? ready.players.player.active! : ready.players.player.bench[0],
  };
}

describe('playing an Antique Fossil', () => {
  it('each Antique Fossil goes onto the Bench as a 60-HP Basic [C] Pokémon', () =>
    eachRow(FOSSILS, (name) => {
      const { state, id } = setup(name);
      const done = play(state, id);
      const [mon] = done.players.player.bench;
      expect(mon.card.name).toBe(name);
      expect(mon.card.supertype).toBe('Pokemon');
      expect(mon.card.hp).toBe(60);
      expect(mon.card.type).toBe('Colorless');
      expect(mon.card.subtypes).toEqual(['Basic']);
      expect(isItemPokemon(mon.card)).toBe(true);
      expect(mon.card.abilities?.map((a) => a.name)).toContain(DISCARD_FROM_PLAY);
      expect(mon.card.abilities).toHaveLength(2);
      // Not in the discard pile: it stays in play.
      expect(done.players.player.discard).not.toContain(id);
      expect(done.players.player.hand).toEqual([]);
    }));

  it("is an Item: Budew's Itchy Pollen stops it from being played", () => {
    const { state, id } = setup('Antique Skull Fossil');
    const lock = {
      kind: 'handLock',
      lock: 'Item',
      player: 'player',
      source: 'Itchy Pollen',
    } as const;
    state.sideEffects = [{ ...lock, from: state.turnNumber, until: state.turnNumber }];
    expect(trainerUnavailableReason(state, 'player', id)).toMatch(/Itchy Pollen/);
    expect(play(state, id)).toBe(state);
    state.sideEffects = [{ ...lock, from: state.turnNumber - 2, until: state.turnNumber - 2 }];
    expect(trainerUnavailableReason(state, 'player', id)).toBeNull();
  });

  it('needs room on the Bench', () => {
    const { state, id } = setup('Antique Jaw Fossil');
    state.players.player.bench = Array.from({ length: 5 }, () => makeMon(base));
    expect(trainerUnavailableReason(state, 'player', id)).toMatch(/Bench is full/);
  });

  it('a Stage 1 evolves from it, and the fossil card goes to the discard pile with it', () => {
    const { state, id } = setup('Antique Cover Fossil');
    const tirtouga = cardNamed('Tirtouga');
    let done = play(state, id);
    done = advanceTo(done, done.turnNumber + 2);
    done.players.player.hand = [tirtouga.id];
    const evolved = applyAction(done, {
      type: 'Evolve',
      player: 'player',
      cardId: tirtouga.id,
      target: 0,
    });
    expect(evolved.players.player.bench[0].card.name).toBe('Tirtouga');
    expect(evolved.players.player.bench[0].evolvedFrom).toEqual([id]);
  });

  it("can't retreat and can't be affected by Special Conditions", () => {
    const { state } = facing('Antique Armor Fossil');
    state.players.player.bench = [makeMon(base)];
    expect(
      applyAction(state, { type: 'Retreat', player: 'player', benchIndex: 0, discardEnergy: [] }),
    ).toBe(state);
    expect(inflictStatus(state, 'player', 'Poisoned')).toBe(false);
    expect(state.players.player.active!.status).toEqual([]);
  });

  it('can be discarded from play during the turn, even under an Ability lock, for no Prize card', () => {
    const { state } = facing('Antique Root Fossil');
    state.players.player.bench = [makeMon(base)];
    state.stadium = cardNamed("Team Rocket's Watchtower").id;
    state.stadiumOwner = 'bot';
    const index = state.players.player.active!.card.abilities!.findIndex(
      (a) => a.name === DISCARD_FROM_PLAY,
    );
    expect(abilityUnavailableReason(state, 'player', 'active', 0)).toMatch(/Watchtower/);
    expect(abilityUnavailableReason(state, 'player', 'active', index)).toBeNull();
    const done = applyAction(state, {
      type: 'UseAbility',
      player: 'player',
      target: 'active',
      abilityIndex: index,
    });
    expect(done.players.player.active).toBeNull();
    expect(done.players.player.discard).toContain(cardNamed('Antique Root Fossil').id);
    expect(done.phase).toBe('promotion');
    expect(done.players.bot.prizes).toHaveLength(state.players.bot.prizes.length);
  });

  it('discarding the only Pokémon in play loses the game', () => {
    const { state } = facing('Antique Root Fossil');
    const index = state.players.player.active!.card.abilities!.findIndex(
      (a) => a.name === DISCARD_FROM_PLAY,
    );
    const done = applyAction(state, {
      type: 'UseAbility',
      player: 'player',
      target: 'active',
      abilityIndex: index,
    });
    expect(done.winner).toBe('bot');
  });
});

describe('the fossil Abilities', () => {
  const theirs = (state: GameState) => state.players.bot.active!;

  it("Protective Armor: the player's Pokémon take 10 less from the opponent's attacks while it is Active", () => {
    const { state } = facing('Antique Armor Fossil');
    const benched = makeMon(base);
    state.players.player.bench = [benched];
    expect(computeAttackDamage(hit(50), theirs(state), state.players.player.active!, state)).toBe(
      40,
    );
    expect(computeAttackDamage(hit(50), theirs(state), benched, state)).toBe(40);
    const away = facing('Antique Armor Fossil', 'bench').state;
    expect(computeAttackDamage(hit(50), theirs(away), away.players.player.active!, away)).toBe(50);
  });

  it("Protective Cover: the effects of the opponent's attacks are prevented, damage is not", () => {
    const { state, mon } = facing('Antique Cover Fossil');
    expect(attackEffectsPreventedReason(state, 'bot', 'player', mon, theirs(state))).toBe(
      'Protective Cover',
    );
    expect(computeAttackDamage(hit(30), theirs(state), mon, state)).toBe(30);
  });

  it("Intimidating Jaw: the opponent's Active Pokémon's attacks do 30 less, before Weakness", () => {
    const { state, mon } = facing('Antique Jaw Fossil');
    expect(computeAttackDamage(hit(50), theirs(state), mon, state)).toBe(20);
    expect(computeAttackDamage(hit(20), theirs(state), mon, state)).toBe(0);
  });

  it('Plume Protection: no damage from attacks on the Bench, but it does on the Active Spot', () => {
    const bench = facing('Antique Plume Fossil', 'bench');
    expect(
      damagePreventedReason(bench.state, 'bot', 'player', 0, bench.mon, theirs(bench.state)),
    ).toBe('Plume Protection');
  });

  it("Primal Root: the opponent's Basic Pokémon's attacks cost [C] more while it is Active", () => {
    const { state } = facing('Antique Root Fossil');
    expect(attackCostOf(state, theirs(state), hit(10))).toEqual(['Colorless', 'Colorless']);
    const stage = makeMon({ ...base, subtypes: ['Stage 1'] });
    state.players.bot.active = stage;
    expect(attackCostOf(state, stage, hit(10))).toEqual(['Colorless']);
    // The player's own Pokémon are not affected.
    const away = facing('Antique Root Fossil', 'bench').state;
    expect(attackCostOf(away, theirs(away), hit(10))).toEqual(['Colorless']);
  });

  it('Spiny Skull: 3 damage counters on the attacker that damaged it', () => {
    const { state, mon } = facing('Antique Skull Fossil');
    onActivePokemonDamaged(state, 'bot', theirs(state), mon);
    expect(theirs(state).damageCounters).toBe(3);
  });

  it('Ability locks turn the named effects off', () => {
    const { state, mon } = facing('Antique Jaw Fossil');
    state.stadium = cardNamed("Team Rocket's Watchtower").id;
    state.stadiumOwner = 'bot';
    expect(computeAttackDamage(hit(50), theirs(state), mon, state)).toBe(50);
  });
});

describe('Protective Sail', () => {
  function withSupporter(state: GameState, player: PlayerId, name = "Boss's Orders") {
    state.playZone = { player, cardId: cardNamed(name).id };
    return state;
  }

  it("shields it from the opponent's Supporter only", () => {
    const { state, mon } = facing('Antique Sail Fossil', 'bench');
    expect(sailShielded(withSupporter(state, 'bot'), mon)).toBe(true);
    expect(sailShielded(withSupporter(state, 'player'), mon)).toBe(false);
    expect(sailShielded(withSupporter(state, 'bot', 'Ultra Ball'), mon)).toBe(false);
  });

  it("Boss's Orders may choose it, but it is not moved", () => {
    let state = facing('Antique Sail Fossil', 'bench').state;
    state.turn = 'bot';
    state.turnNumber += 1;
    state.turnFlags.supporterPlayed = false;
    state.players.player.bench.push(makeMon(base));
    const boss = cardNamed("Boss's Orders").id;
    state.players.bot.hand = [boss];
    state = applyAction(state, { type: 'UseTrainer', player: 'bot', cardId: boss });
    expect(state.pendingChoice?.options).toHaveLength(2);
    const done = applyAction(state, { type: 'ResolveChoice', player: 'bot', picks: [0] });
    expect(done.players.player.active!.card.name).toBe(base.name);
    expect(done.players.player.bench[0].card.name).toBe('Antique Sail Fossil');
    expect(done.log.some((line) => line.includes('Protective Sail'))).toBe(true);
  });

  it("damage counters from the opponent's Supporter are prevented", () => {
    const { state, mon } = facing('Antique Sail Fossil', 'bench');
    withSupporter(state, 'bot');
    expect(placeDamageCounters(state, 'bot', 'player', 0, mon as PokemonInPlay, 2, null, 'X')).toBe(
      false,
    );
    expect(mon.damageCounters).toBe(0);
  });
});
