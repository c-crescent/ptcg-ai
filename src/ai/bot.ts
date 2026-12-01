import { abilityUnavailableReason } from '../engine/abilities';
import {
  applyAction,
  attachedEnergy,
  canAttack,
  canEvolve,
  canPayCost,
  canPlayTrainer,
  isBasicPokemon,
  other,
  type Action,
} from '../engine/actions';
import { CARD_DB } from '../cards/data';
import { remainingHp } from '../engine/damage';
import { searchChoices, searchLimits } from '../engine/search';
import type { GameState, PlayerId } from '../engine/types';

/** Who must act next: a player who has to choose a new Active Pokemon, otherwise whoever's turn it is. */
export function actingPlayer(state: GameState): PlayerId {
  if (state.pendingSearch) return state.pendingSearch.player;
  if (state.phase === 'promotion' && state.pendingPromotions.length > 0) {
    return state.pendingPromotions[0];
  }
  return state.turn;
}

/**
 * The bot's answer to a deck search it owes: it takes as many valid cards as it may, in deck order
 * (a placeholder until card effects say what is worth fetching).
 */
export function chooseSearchAction(state: GameState, me: PlayerId): Action | null {
  const search = state.pendingSearch;
  if (!search || search.player !== me) return null;
  const { max } = searchLimits(state, search);
  const picks = searchChoices(state, search)
    .filter((choice) => choice.valid)
    .slice(0, max)
    .map((choice) => choice.index);
  return { type: 'ResolveSearch', player: me, picks };
}

/** Let the bot answer a pending deck search of its own (used by the store, like its setup). */
export function runBotSearch(state: GameState, me: PlayerId = 'bot'): GameState {
  const action = chooseSearchAction(state, me);
  return action ? applyAction(state, action) : state;
}

/** Pick the Benched Pokemon to promote: one that can attack, then more Energy and HP. */
function promotionScore(state: GameState, me: PlayerId, index: number): number {
  const pokemon = state.players[me].bench[index];
  const energy = attachedEnergy(pokemon);
  const bestAttack = (pokemon.card.attacks ?? []).reduce(
    (best, attack) => (canPayCost(energy, attack.cost) ? Math.max(best, attack.damage) : best),
    0,
  );
  return (
    bestAttack * 10 +
    energy.length * 15 +
    remainingHp(pokemon) / 10 -
    (pokemon.card.prizeValue ?? 1) * 5
  );
}

/** The bot's choice of new Active after a Knock Out, or null if it has nothing to choose. */
export function choosePromotion(state: GameState, me: PlayerId): Action | null {
  if (state.phase !== 'promotion' || !state.pendingPromotions.includes(me)) return null;
  const bench = state.players[me].bench;
  if (bench.length === 0) return null;
  let best = 0;
  bench.forEach((_, index) => {
    if (promotionScore(state, me, index) > promotionScore(state, me, best)) best = index;
  });
  return { type: 'Promote', player: me, benchIndex: best };
}

/** Let the bot make any pending promotion choice (used by the store after every change). */
export function runBotPromotions(state: GameState, me: PlayerId = 'bot'): GameState {
  let current = state;
  for (let guard = 0; guard < 5; guard += 1) {
    const action = choosePromotion(current, me);
    if (!action) break;
    const next = applyAction(current, action);
    if (next === current) break;
    current = next;
  }
  return current;
}

/**
 * Greedy bot. Attacking ends the turn, so it develops first (evolve, use Abilities, attach Energy,
 * bench Basics, play Trainers), then attacks with the strongest affordable attack, otherwise passes.
 * Deterministic given the state, so it is easy to test and can later be swapped for a searching AI.
 */
export function chooseAction(state: GameState, me: PlayerId): Action {
  if (state.pendingSearch) {
    return chooseSearchAction(state, me) ?? { type: 'EndTurn', player: me };
  }
  if (state.phase === 'promotion') {
    // Only the players with a pending choice can act; anyone else just waits (a rejected no-op).
    return choosePromotion(state, me) ?? { type: 'EndTurn', player: me };
  }
  const player = state.players[me];
  const active = player.active;
  const opponentActive = state.players[other(me)].active;

  // Evolve anything that can evolve (Active first, then the Bench).
  const targets: ('active' | number)[] = ['active', ...player.bench.map((_, index) => index)];
  for (const cardId of player.hand) {
    for (const target of targets) {
      if (canEvolve(state, me, cardId, target)) {
        return { type: 'Evolve', player: me, cardId, target };
      }
    }
  }

  // Use any Ability that is available (they are free: using one does not end the turn).
  for (const target of targets) {
    const pokemon = target === 'active' ? active : player.bench[target];
    for (let index = 0; index < (pokemon?.card.abilities?.length ?? 0); index += 1) {
      if (abilityUnavailableReason(state, me, target, index) === null) {
        return { type: 'UseAbility', player: me, target, abilityIndex: index };
      }
    }
  }

  if (active && !state.turnFlags.energyAttached) {
    const energyCard = player.hand.find((id) => CARD_DB[id].supertype === 'Energy');
    if (energyCard) {
      return { type: 'AttachEnergy', player: me, cardId: energyCard, target: 'active' };
    }
  }

  if (player.bench.length < player.benchLimit) {
    const basic = player.hand.find((id) => isBasicPokemon(CARD_DB[id]));
    if (basic) {
      return { type: 'PlayBasicToBench', player: me, cardId: basic };
    }
  }

  // Only Trainers the rules currently allow (Supporter/Stadium limits, first-turn Supporter ban).
  const trainer = player.hand.find((id) => canPlayTrainer(state, me, id));
  if (trainer) {
    return { type: 'UseTrainer', player: me, cardId: trainer };
  }

  if (active && opponentActive && canAttack(state, me)) {
    const attacks = active.card.attacks ?? [];
    let bestIndex = -1;
    let bestDamage = -1;
    attacks.forEach((attack, index) => {
      if (canPayCost(attachedEnergy(active), attack.cost) && attack.damage > bestDamage) {
        bestDamage = attack.damage;
        bestIndex = index;
      }
    });
    if (bestIndex >= 0) {
      return { type: 'Attack', player: me, attackIndex: bestIndex };
    }
  }

  return { type: 'EndTurn', player: me };
}

/** Prefer a Basic that gives up fewer Prizes, then the one with the most HP. */
function activeScore(cardId: string): number {
  const card = CARD_DB[cardId];
  const hasAttack = (card.attacks?.length ?? 0) > 0 ? 1 : 0;
  return hasAttack * 100000 - (card.prizeValue ?? 1) * 1000 + (card.hp ?? 0);
}

/**
 * The bot's next setup step, or null when it has nothing to do right now (waiting for the
 * opponent's first-player choice, or already ready). Setup is bookkeeping, so this never searches.
 */
export function chooseSetupAction(state: GameState, me: PlayerId): Action | null {
  const setup = state.setup;
  if (state.phase !== 'setup' || !setup) return null;

  if (state.firstPlayer === null) {
    return setup.coinWinner === me ? { type: 'ChooseFirst', player: me, first: me } : null;
  }

  const stage = setup.stage[me];
  if (stage === 'ready') return null;
  const player = state.players[me];

  if (stage === 'bonus' && setup.bonusDraws[me] > 0) {
    return { type: 'DrawMulliganBonus', player: me, count: setup.bonusDraws[me] };
  }

  const basics = player.hand.filter((id) => isBasicPokemon(CARD_DB[id]));
  if (stage === 'place' && !player.active) {
    const best = basics.reduce((a, b) => (activeScore(b) > activeScore(a) ? b : a));
    return { type: 'SetActive', player: me, cardId: best };
  }
  if (basics.length > 0 && player.bench.length < player.benchLimit) {
    return { type: 'PlayBasicToBench', player: me, cardId: basics[0] };
  }
  return { type: 'ConfirmSetup', player: me };
}

/** Run every setup step the bot can take right now (used when a game is created). */
export function runBotSetup(state: GameState, me: PlayerId = 'bot'): GameState {
  let current = state;
  for (let guard = 0; guard < 60; guard += 1) {
    const action = chooseSetupAction(current, me);
    if (!action) break;
    const next = applyAction(current, action);
    if (next === current) break;
    current = next;
  }
  return current;
}
