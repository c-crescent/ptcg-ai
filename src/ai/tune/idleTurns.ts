import { CARD_DB } from '../../cards/data';
import { applyAction, canPlayTrainer, freshTurnFlags, type Action } from '../../engine/actions';
import { remainingHp } from '../../engine/damage';
import { estimateAttackDamage } from '../../engine/effects';
import { isBasicEnergy } from '../../engine/helpers';
import { retreatCostOf } from '../../engine/passives';
import type { GameState, PlayerId } from '../../engine/types';
import { dancesLeft } from '../dance';
import { planFor } from '../plan';

const isGrass = (id: string) => CARD_DB[id].name === 'Grass Energy';

/** At the end of the turn: what would still have fed a Teal Dance, or null. (Not with 5 cards or fewer to draw from.) */
export function danceLeft(state: GameState, me: PlayerId): string | null {
  const { hand, discard, deck } = state.players[me];
  if (deck.length <= 5 || dancesLeft(state, me) === 0) return null;
  if (hand.some(isGrass)) return 'Grass Energy in hand';
  const plan = planFor(state, me);
  const heldByPlan = !!plan?.recover || !!plan?.uses?.some((rule) => rule.card === 'Night Stretcher');
  // (Bug Catching Set looks at the top 7, and the bot leaves it for later when they hold nothing for this turn.)
  const finder = hand.find(
    (id) =>
      canPlayTrainer(state, me, id) &&
      ((CARD_DB[id].name === 'Bug Catching Set' && deck.slice(0, 7).some(isGrass)) ||
        // (Not one the deck's plan holds for something else: Hydrapple Meganium's, for a Pokemon.)
        (CARD_DB[id].name === 'Night Stretcher' && !heldByPlan && discard.some(isGrass))),
  );
  return finder ? `${CARD_DB[finder].name} in hand` : null;
}

/** Less isn't an attack to go up for: Bulbasaur's 10, Celebi's 30. */
const REAL_ATTACK = 50;

/** The Benched Pokemon (by name) that Knocks Out their Active next turn, where the one promoted can't attack or leave for free. */
export function slowPromotion(state: GameState, me: PlayerId, promoted: number): string | null {
  const side = state.players[me];
  const foe = state.players[me === 'player' ? 'bot' : 'player'].active;
  if (!foe || !side.bench[promoted]) return null;
  /** Its best damage next turn, with the Energy on it and up to one from the hand. */
  const hits = (index: number): number => {
    const pokemon = side.bench[index];
    const fed = [null, ...new Set(side.hand.filter(isBasicEnergy))].map((id) => {
      const active = id ? { ...pokemon, energyCards: [...pokemon.energyCards, id] } : pokemon;
      const next: GameState = {
        ...state,
        phase: 'main',
        turn: me,
        pendingPromotions: [],
        turnFlags: freshTurnFlags(),
        players: {
          ...state.players,
          [me]: { ...side, active, bench: side.bench.filter((_, i) => i !== index) },
        },
      };
      return Math.max(
        0,
        ...(active.card.attacks ?? []).map((attack, attackIndex) => {
          const move: Action = { type: 'Attack', player: me, attackIndex };
          return applyAction(next, move) === next
            ? 0
            : estimateAttackDamage(next, me, { attack, source: active }, 'active');
        }),
      );
    });
    return Math.max(...fed);
  };
  const up = side.bench[promoted];
  if (hits(promoted) >= REAL_ATTACK || retreatCostOf(state, me, up).cost === 0) return null;
  const ready = side.bench.findIndex((_, i) => i !== promoted && hits(i) >= remainingHp(foe, state));
  return ready < 0 ? null : `${up.card.name} went up, not ${side.bench[ready].card.name}`;
}
