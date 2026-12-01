import {
  abilityUnavailableReason,
  handAbilityName,
  handAbilityUnavailableReason,
  stadiumEffectName,
  stadiumEffectUnavailableReason,
} from '../engine/abilities';
import {
  applyAction,
  attackUnavailableReason,
  canAttack,
  canEvolve,
  canPayCost,
  canPlayTrainer,
  trainerKind,
  isBasicPokemon,
  other,
  type Action,
} from '../engine/actions';
import { CARD_DB } from '../cards/data';
import { remainingHp } from '../engine/damage';
import { attackCostOf, borrowedAttacks, declaredAttack, energyOn } from '../engine/passives';
import { heldAttachable } from '../engine/choice';
import { botChoicePicks, botTakesAddon, TRAINER_EFFECTS } from '../engine/effects';
import { picksFitModes, searchChoices, searchLimits, typeKey } from '../engine/search';
import type { GameState, PlayerId } from '../engine/types';

const BOT_HOLDS = new Set(['Switch', 'Energy Switch', "AZ's Tranquility", 'Surfer']);
/** Abilities the bot leaves alone for now: it would switch out and Poison its own Pokemon every turn. */
const BOT_HOLDS_ABILITIES = new Set(['Subjugating Chains']);

/** Who must act next: a player who has to choose a new Active Pokemon, otherwise whoever's turn it is. */
export function actingPlayer(state: GameState): PlayerId {
  if (state.pendingSearch) return state.pendingSearch.player;
  if (state.pendingChoice) return state.pendingChoice.player;
  if (state.pendingAttach) return state.pendingAttach.player;
  if (state.pendingConfirm) return state.pendingConfirm.player;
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
  // Valid cards in deck order; with a "different types" rule a card whose type is already taken is skipped.
  const picks: number[] = [];
  const types = new Set<string>();
  for (const choice of searchChoices(state, search)) {
    if (picks.length >= max) break;
    if (!choice.valid) continue;
    const type = typeKey(CARD_DB[choice.cardId]);
    if (search.distinct === 'type' && types.has(type)) continue;
    // "Basic Pokemon or Evolution Pokemon": a card must fit an alternative together with the earlier picks.
    const chosen = [...picks.map((i) => state.players[me].deck[i]), choice.cardId];
    if (!picksFitModes(search, chosen)) continue;
    types.add(type);
    picks.push(choice.index);
  }
  return { type: 'ResolveSearch', player: me, picks };
}

/**
 * The bot attaches held Energy cards to its Active Pokemon, one by one, and finishes when none are
 * left to attach.
 */
export function chooseAttachAction(state: GameState, me: PlayerId): Action | null {
  const held = state.pendingAttach;
  if (!held || held.player !== me) return null;
  const index = held.cards.findIndex((_, i) => heldAttachable(held, i));
  if (index >= 0) {
    return { type: 'ResolveAttach', player: me, card: index, target: held.fixedTarget ?? 'active' };
  }
  return { type: 'FinishAttach', player: me };
}

/**
 * Not Rapid Vernier (like Switch, it needs a plan), and Snow Sink only on a Stadium that isn't the bot's own.
 */
function botUsesAbility(state: GameState, me: PlayerId, key: string): boolean {
  if (key === 'Iron Leaves ex|Rapid Vernier') return false;
  if (key === 'Chien-Pao|Snow Sink') return state.stadiumOwner !== me;
  return true;
}

/**
 * The bot says yes to an optional Ability that triggers when it plays a Pokemon, and takes an attack's
 * add-on only when it is what finishes the Defending Pokemon.
 */
export function chooseConfirmAction(state: GameState, me: PlayerId): Action | null {
  const confirm = state.pendingConfirm;
  if (!confirm || confirm.player !== me) return null;
  // A second attack (Festival Lead) is always taken; an on-play Ability unless it would work against the bot.
  const yes =
    confirm.attack && !confirm.attack.again
      ? botTakesAddon(state, me, confirm.attack)
      : botUsesAbility(state, me, confirm.key);
  return { type: 'ResolveConfirm', player: me, yes };
}

/** The bot's answer to a choice (target, hand cards, Energy) it owes. */
export function chooseChoiceAction(state: GameState, me: PlayerId): Action | null {
  const choice = state.pendingChoice;
  if (!choice || choice.player !== me) return null;
  return { type: 'ResolveChoice', player: me, picks: botChoicePicks(state, choice) };
}

/**
 * Let the bot answer every deck search and choice it owes (used by the store, like its setup). An
 * effect can ask several questions in a row, so this repeats until nothing is pending for the bot.
 */
export function runBotSearch(state: GameState, me: PlayerId = 'bot'): GameState {
  let current = state;
  for (let guard = 0; guard < 12; guard += 1) {
    const action =
      chooseConfirmAction(current, me) ??
      chooseSearchAction(current, me) ??
      chooseChoiceAction(current, me) ??
      chooseAttachAction(current, me);
    if (!action) break;
    const next = applyAction(current, action);
    if (next === current) break;
    current = next;
  }
  return current;
}

/** Pick the Benched Pokemon to promote: one that can attack, then more Energy and HP. */
function promotionScore(state: GameState, me: PlayerId, index: number): number {
  const pokemon = state.players[me].bench[index];
  const energy = energyOn(state, pokemon);
  const bestAttack = (pokemon.card.attacks ?? []).reduce(
    (best, attack) =>
      canPayCost(energy, attackCostOf(state, pokemon, attack))
        ? Math.max(best, attack.damage)
        : best,
    0,
  );
  return (
    bestAttack * 10 +
    energy.length * 15 +
    remainingHp(pokemon, state) / 10 -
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
  if (state.pendingSearch || state.pendingChoice || state.pendingAttach || state.pendingConfirm) {
    return (
      chooseConfirmAction(state, me) ??
      chooseSearchAction(state, me) ??
      chooseChoiceAction(state, me) ??
      chooseAttachAction(state, me) ?? { type: 'EndTurn', player: me }
    );
  }
  if (state.phase === 'promotion') {
    // Only the players with a pending choice can act; anyone else just waits (a rejected no-op).
    return choosePromotion(state, me) ?? { type: 'EndTurn', player: me };
  }
  const player = state.players[me];
  const active = player.active;
  const opponentActive = state.players[other(me)].active;

  // Abilities that work from the hand (they are free, like the ones in play).
  for (const cardId of player.hand) {
    if (handAbilityName(cardId) && handAbilityUnavailableReason(state, me, cardId) === null) {
      return { type: 'UseAbilityFromHand', player: me, cardId };
    }
  }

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
      if (
        !BOT_HOLDS_ABILITIES.has(pokemon!.card.abilities![index].name) &&
        abilityUnavailableReason(state, me, target, index) === null
      ) {
        return { type: 'UseAbility', player: me, target, abilityIndex: index };
      }
    }
  }

  // The Stadium's effect, when there is one the bot can use (Community Center after a Supporter).
  // (Not Academy at Night: putting a card back is only worth it with a plan for the top of the deck.)
  if (
    stadiumEffectName(state) &&
    stadiumEffectName(state) !== 'Academy at Night' &&
    stadiumEffectUnavailableReason(state, me) === null
  ) {
    return { type: 'UseStadium', player: me };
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
  // Items and Supporters whose effect isn't implemented yet would just be thrown away.
  // (Switch and Energy Switch need a plan the bot doesn't have yet, so it keeps them.)
  const worthPlaying = (id: string) =>
    trainerKind(CARD_DB[id]) === 'Stadium' ||
    (CARD_DB[id].name in TRAINER_EFFECTS && !BOT_HOLDS.has(CARD_DB[id].name));
  const trainer = player.hand.find((id) => worthPlaying(id) && canPlayTrainer(state, me, id));
  if (trainer) {
    return { type: 'UseTrainer', player: me, cardId: trainer };
  }

  if (active && opponentActive && canAttack(state, me)) {
    // Its own attacks, then any it can borrow (Memory Helix); the highest printed damage wins.
    const attacks = [
      ...(active.card.attacks ?? []).flatMap((_, index) => {
        const own = declaredAttack(state, active, index);
        return own ? [own] : [];
      }),
      ...borrowedAttacks(state, active),
    ].filter(
      // Affordable, and not one it can't use this turn (Mega Brave two turns running).
      (entry) => attackUnavailableReason(state, me, entry.index, entry.benchSource) === null,
    );
    const best = attacks.reduce<(typeof attacks)[number] | null>(
      (found, entry) => (!found || entry.attack.damage > found.attack.damage ? entry : found),
      null,
    );
    if (best) {
      return {
        type: 'Attack',
        player: me,
        attackIndex: best.index,
        benchSource: best.benchSource,
      };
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
