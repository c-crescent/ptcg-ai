import { expect } from 'vitest';
import { describe, it } from '../testGroup';
import { applyAction } from '../engine/actions';
import { CARD_DB, CARD_LIST } from '../cards/data';
import { OPPONENT_DECKS } from '../opponents';
import { advanceTo, mainState, makeMon, withActive, withBench, withHand } from '../engine/testUtils';
import type { GameState, PokemonInPlay } from '../engine/types';
import { chooseAction, choosePromotion } from './bot';
import { planFor } from './plan';

const named = (name: string) => CARD_LIST.find((c) => c.name === name)!.id;
const mon = (name: string, over: Partial<PokemonInPlay> = {}) =>
  makeMon(CARD_DB[named(name)], { turnPlayed: 0, ...over });
const mist = { energyCards: [named('Mist Energy')] };

/** The bot's 3rd turn, Mega Lopunny against Mega Lucario ex (340 HP: no Knock Out), with an empty hand. */
function game(active: PokemonInPlay, bench: PokemonInPlay[]): GameState {
  let state = structuredClone(advanceTo(mainState('bot'), 5));
  while (state.turn !== 'bot') state = advanceTo(state, state.turnNumber + 1);
  state.deckNames = { bot: 'Mega Lopunny', player: 'Mega Lucario' };
  state = withActive(state, 'bot', active);
  state = withBench(state, 'bot', bench);
  state = withHand(state, 'bot', []);
  state.players.bot.deck = OPPONENT_DECKS.find((d) => d.name === 'Mega Lopunny')!.cards.slice(0, 30);
  state.turnFlags.energyAttached = true;
  return withActive(state, 'player', mon('Mega Lucario ex'));
}

describe('Mega Lopunny: Gale Thrust pivots', () => {
  it('brings the Active Lopunny back up through a Benched Dudunsparce', () => {
    // It attacked last turn: retreat for free (Air Balloon) into Dudunsparce, Run Away Draw, promote it again.
    const stuck = mon('Mega Lopunny ex', { ...mist, tools: [named('Air Balloon')] });
    let state = game(stuck, [mon('Buneary'), mon('Dudunsparce')]);
    const retreat = chooseAction(state, 'bot');
    expect(retreat).toMatchObject({ type: 'Retreat', benchIndex: 1 });
    state = applyAction(state, retreat);
    const draw = chooseAction(state, 'bot');
    expect(draw).toMatchObject({ type: 'UseAbility', target: 'active' });
    state = applyAction(state, draw);
    const back = state.players.bot.bench.findIndex((p) => p.card.name === 'Mega Lopunny ex');
    expect(choosePromotion(state, 'bot')).toMatchObject({ benchIndex: back });
  });

  it('never Teleports a lone Active Abra away (that loses the game)', () => {
    const state = game(mon('Abra', { card: CARD_DB['TWM-80'] }), []);
    expect(chooseAction(state, 'bot')).not.toMatchObject({ type: 'UseAbility' });
  });

  it('makes Froslass the main attacker only against Fighting mains', () => {
    const state = game(mon('Dudunsparce'), []);
    expect(planFor(state, 'bot')?.attackers?.main).toEqual(['Mega Froslass ex']);
    state.deckNames = { bot: 'Mega Lopunny', player: 'Mega Excadrill' };
    expect(planFor(state, 'bot')?.attackers?.main).toEqual(['Mega Lopunny ex', 'Mega Froslass ex']);
  });


  it('pivots Lopunny up for 230 and puts a pivot in front between turns', () => {
    // Run Away Draw from the Active, then Lopunny is promoted (its 230 beats Dudunsparce's Land Crush).
    const dudu = game(mon('Dudunsparce'), [mon('Dunsparce'), mon('Mega Lopunny ex', mist)]);
    const draw = chooseAction(dudu, 'bot');
    expect(draw).toMatchObject({ type: 'UseAbility', target: 'active' });
    const promoting = applyAction(dudu, draw);
    expect(choosePromotion(promoting, 'bot')).toMatchObject({ benchIndex: 1 });

    // Balloon swap: the Active Lopunny retreats for free into the Benched one.
    const ballooned = mon('Mega Lopunny ex', { ...mist, tools: [named('Air Balloon')] });
    const swap = game(ballooned, [mon('Buneary'), mon('Mega Lopunny ex', mist)]);
    expect(chooseAction(swap, 'bot')).toMatchObject({ type: 'Retreat', benchIndex: 1 });

    // Between turns, Dudunsparce goes in front of the waiting Lopunny, not Lopunny itself.
    const between = game(mon('Buneary'), [mon('Mega Lopunny ex', mist), mon('Dudunsparce')]);
    between.players.bot.active = null;
    between.phase = 'promotion';
    between.pendingPromotions = ['bot'];
    between.turn = 'player';
    expect(choosePromotion(between, 'bot')).toMatchObject({ benchIndex: 1 });

    // No Stadium: Assault Landing does nothing, so the Mist goes to the Benched Lopunny, not to Fan Rotom.
    const rotom = game(mon('Fan Rotom'), [mon('Mega Lopunny ex')]);
    rotom.turnFlags.energyAttached = false;
    rotom.players.bot.hand = [named('Mist Energy')];
    expect(chooseAction(rotom, 'bot')).toMatchObject({ type: 'AttachEnergy', target: 0 });
    // No Mega yet: the Mist readies the Benched Buneary.
    const early = game(mon('Fan Rotom'), [mon('Dunsparce'), mon('Buneary')]);
    early.turnFlags.energyAttached = false;
    early.players.bot.hand = [named('Mist Energy')];
    expect(chooseAction(early, 'bot')).toMatchObject({ type: 'AttachEnergy', target: 1 });
  });
});
