import { CARD_DB } from '../cards/data';
import { applyAction, canPayCost, type Action } from '../engine/actions';
import { attackBlock } from '../engine/lasting';
import { attackCostOf, energyOn } from '../engine/passives';
import type { GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { exp } from './exp';
import { attackOutcome, compareOutcomes, type Outcome } from './outcome';
import { attackerRank } from './plan';
import type { DeckStrategy } from './strategy/types';

/**
 * Before a draw that shuffles the hand away (Lillie's Determination): a Benched Pokemon whose evolution is still in the
 * deck comes up and gets its Energy first, so it attacks this turn if the draw finds the evolution. Afterwards it is
 * too late: the Night Stretcher that gives the Energy is in the deck. (The owner's game, 2026-12-24: Snorunt {Water} in
 * front of a Staryu. Retreat, Night Stretcher for the Water, Water on Staryu, then Lillie's drew the Ultra Ball for
 * Mega Starmie ex: Jetting Blow for 2 Prizes, where Mega Froslass ex took 1.)
 */

const STRETCHER = 'Night Stretcher';
const NOTHING: Outcome = { prizes: 0, damage: 0 };
/** An Active that surely does this much needs no hope of a better draw. */
const ENOUGH = 100;
/** Retreat, Night Stretcher, its card and the attachment, in any order. */
const STEPS = 4;

const isBasicEnergy = (id: string) =>
  CARD_DB[id].supertype === 'Energy' && !!CARD_DB[id].subtypes?.includes('Basic');

/** The most the Active gets as this Pokemon, with the Energy on it. */
function hits(state: GameState, me: PlayerId, pokemon: PokemonInPlay): Outcome {
  if (attackBlock(state, pokemon) !== null) return NOTHING;
  const side = state.players[me];
  const board = { ...state, players: { ...state.players, [me]: { ...side, active: pokemon } } };
  return (pokemon.card.attacks ?? [])
    .filter((attack) => canPayCost(energyOn(board, pokemon), attackCostOf(board, pokemon, attack)))
    .map((attack) => attackOutcome(board, me, { attack, source: pokemon }))
    .reduce((top, next) => (compareOutcomes(next, top) > 0 ? next : top), NOTHING);
}

/** The most the Active gets this turn if the draw finds what it evolves into: one of the plan's attackers, in the deck. */
function hopes(state: GameState, me: PlayerId, plan: DeckStrategy): Outcome {
  const { active, deck } = state.players[me];
  if (!active || active.turnPlayed >= state.turnNumber) return NOTHING;
  return [...new Set(deck)]
    .map((id) => CARD_DB[id])
    .filter((card) => card.evolvesFrom === active.card.name && attackerRank(plan, card.name) !== null)
    .map((card) => hits(state, me, { ...active, card }))
    .reduce((top, next) => (compareOutcomes(next, top) > 0 ? next : top), NOTHING);
}

/** The preparations open here: retreats, Night Stretcher for a Basic Energy, and Energy onto the Active. */
function preparations(state: GameState, me: PlayerId): Action[] {
  const { hand, bench, discard } = state.players[me];
  const choice = state.pendingChoice;
  if (choice) {
    if (choice.source !== STRETCHER || choice.player !== me) return [];
    return choice.options.flatMap((option, index) =>
      option.kind === 'discard' && isBasicEnergy(discard[option.index])
        ? [{ type: 'ResolveChoice', player: me, picks: [index] } as Action]
        : [],
    );
  }
  const cards = [...new Set(hand)];
  const stretcher = discard.some(isBasicEnergy)
    ? cards.find((id) => CARD_DB[id].name === STRETCHER)
    : undefined;
  return [
    ...bench.map((_, benchIndex) => ({ type: 'Retreat', player: me, benchIndex }) as Action),
    ...(stretcher ? [{ type: 'UseTrainer', player: me, cardId: stretcher } as Action] : []),
    ...(state.turnFlags.energyAttached
      ? []
      : cards
          .filter((id) => CARD_DB[id].supertype === 'Energy')
          .map((cardId) => ({ type: 'AttachEnergy', player: me, cardId, target: 'active' }) as Action)),
  ];
}

/**
 * The next preparation, or null when none beats what the Active hopes for with an Energy from the hand. Asked again
 * after each one, the choice Night Stretcher opens too.
 */
export function readyBeforeDraw(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  const { active } = state.players[me];
  if (!active || state.turnNumber <= 2 || state.turnFlags.supporterPlayed) return null;
  const now = hits(state, me, active);
  if (now.prizes > 0 || now.damage >= ENOUGH) return null;
  // (Once the Pokemon is up, its attachment is part of the line too, not the usual rules' to place.)
  const begun = state.turnFlags.retreated;
  let best: { outcome: Outcome; first: Action | null } = { outcome: hopes(state, me, plan), first: null };
  const open = (from: GameState, first: Action | null, plain: boolean) =>
    preparations(from, me).flatMap((move) => {
      const next = applyAction(from, move);
      if (next === from) return [];
      return [{ state: next, first: first ?? move, plain: plain && move.type === 'AttachEnergy' }];
    });
  // An Energy from the hand onto the Active is the usual attachment: it only sets what the line has to beat.
  // (With Night Stretcher's choice open, one still in the hand is weighed as before it was played.)
  const asked = state.pendingChoice !== null;
  let level = [
    ...open(state, null, true),
    ...(asked ? open({ ...state, pendingChoice: null, playZone: null }, null, true) : []).filter(
      (spot) => spot.plain,
    ),
  ];
  for (let step = 0; step < STEPS && level.length > 0; step += 1) {
    for (const spot of [...level].sort((a, b) => Number(b.plain) - Number(a.plain))) {
      if (spot.state.pendingChoice) continue;
      const outcome = hopes(spot.state, me, plan);
      if (compareOutcomes(outcome, best.outcome) > 0)
        best = { outcome, first: spot.plain && !begun ? null : spot.first };
    }
    level = step + 1 < STEPS ? level.flatMap((spot) => open(spot.state, spot.first, spot.plain)) : [];
  }
  if (!best.first) return null;
  // Before Lillie's: retreat into (and power up) a Benched Pokémon whose evolution could attack this turn
  return exp('readyBeforeDraw') ? best.first : null;
}
