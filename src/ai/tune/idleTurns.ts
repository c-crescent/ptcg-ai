import { CARD_DB } from '../../cards/data';
import { applyAction, canPlayTrainer, freshTurnFlags, type Action } from '../../engine/actions';
import { remainingHp } from '../../engine/damage';
import { estimateAttackDamage } from '../../engine/effects';
import { isBasicEnergy } from '../../engine/helpers';
import { retreatCostOf } from '../../engine/passives';
import type { GameState, PlayerId } from '../../engine/types';
import { dancesLeft } from '../dance';
import { attackOutcome } from '../outcome';
import { planFor } from '../plan';
import { usableAttacks } from '../situation';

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

/** The Energy this move puts on a Benched Pokemon from the hand; `own`: by an Ability that only feeds its own Pokemon. */
export function toBench(state: GameState, me: PlayerId, action: Action): { cardId: string; own: boolean } | null {
  const side = state.players[me];
  const grass = side.hand.find(isGrass);
  if (action.type === 'AttachEnergy')
    return action.target === 'active' ? null : { cardId: action.cardId, own: false };
  if (action.type === 'UseAbility' && action.target !== 'active' && grass) {
    const ability = side.bench[action.target]?.card.abilities?.[action.abilityIndex];
    return ability?.name === 'Teal Dance' ? { cardId: grass, own: true } : null;
  }
  const choice = state.pendingChoice;
  if (action.type !== 'ResolveChoice' || choice?.handler !== 'ripeningCharge' || !grass) return null;
  const option = choice.options[action.picks[0]];
  return option?.kind === 'pokemon' && option.slot !== 'active' ? { cardId: grass, own: false } : null;
}

/** At the end of a turn without an attack: the Active's attack that Energy would have paid for on it, or null. */
export function unfedAttack(state: GameState, me: PlayerId, fed: ReturnType<typeof toBench>[]): string | null {
  const side = state.players[me];
  if (!side.active) return null;
  const free = fed.filter((e) => e && !e.own);
  // (Teal Dance's Grass could have been the turn's attachment, when there was none.)
  const own = state.turnFlags.energyAttached ? undefined : fed.find((e) => e?.own);
  const cards = [...free, ...(own ? [own] : [])].map((e) => e!.cardId);
  if (cards.length === 0) return null;
  const active = { ...side.active, energyCards: [...side.active.energyCards, ...cards] };
  const fuller = { ...state, players: { ...state.players, [me]: { ...side, active } } };
  const found = usableAttacks(fuller, me).find(
    (entry) =>
      attackOutcome(fuller, me, entry).damage >= 90 ||
      // (Celebi fed before a Teal Dance measured neutral: that one isn't flagged. Nor Toxel's Call for Family, for Basics alone.)
      (free.length > 0 && /search your deck(?!.*Bench)/i.test(entry.attack.text ?? '')),
  );
  return found ? `${active.card.name}'s ${found.attack.name}` : null;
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
