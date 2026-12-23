import { applyAction, type Action } from '../engine/actions';
import { remainingHp } from '../engine/damage';
import { isTera } from '../engine/passives';
import type { GameState, PendingChoice, PlayerId } from '../engine/types';
import { bestLine } from './koPlan';
import { attackerRank, energyGoal, growsInto } from './plan';
import type { DeckStrategy } from './strategy/types';
import { threatNextTurn } from './threat';

/** What Ripening Charge heals from the Pokemon it puts the Energy on. */
const HEALED = 30;

/**
 * Where Hydrapple ex's Ripening Charge puts its Grass Energy, best first:
 *  1. whatever gives the best Knock Out this turn;
 *  2. an Active that the 30 healed keeps from being Knocked Out next turn;
 *  3. an attacker short of Energy (its line too), the Active only while it isn't about to be Knocked Out;
 *  4. a Tera Pokemon on the Bench, which attacks can't damage there; Syrup Storm counts the Energy anywhere.
 */
export function ripeningPick(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  choice: PendingChoice,
): number[] {
  const side = state.players[me];
  const clear = { ...state, pendingChoice: null };
  const prizes = choice.options.map((_, index) => {
    const next = applyAction(state, {
      type: 'ResolveChoice',
      player: me,
      picks: [index],
    } as Action);
    const line = next === state || next.pendingChoice ? null : bestLine(next, me);
    return line ? line.prizes + (line.wins ? 10 : 0) : 0;
  });
  const most = Math.max(...prizes);
  const active = side.active!;
  const threat = threatNextTurn(clear, me, active);
  const hp = remainingHp(active, clear);
  const doomed = threat >= hp;
  const saved = doomed && threat < hp + Math.min(HEALED, active.damageCounters * 10);
  const scored = choice.options.flatMap((option, index) => {
    if (option.kind !== 'pokemon') return [];
    const pokemon = option.slot === 'active' ? active : side.bench[option.slot];
    const front = option.slot === 'active';
    const short = energyGoal(clear, plan, pokemon)?.short ?? 0;
    const rank =
      attackerRank(plan, pokemon.card.name) ?? growsInto(plan, pokemon.card.name)?.rank ?? 2;
    const key = [
      prizes[index] === most ? 0 : 1,
      front && saved ? 0 : 1,
      front && doomed ? 1 : 0,
      short > 0 && rank < 2 ? 0 : 1,
      isTera(pokemon.card) ? 0 : 1,
      rank,
      pokemon.energyCards.length,
    ];
    return [{ index, key }];
  });
  scored.sort((a, b) => {
    const at = a.key.findIndex((value, i) => value !== b.key[i]);
    return at < 0 ? 0 : a.key[at] - b.key[at];
  });
  return [scored[0]?.index ?? 0];
}
