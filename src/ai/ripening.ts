import { applyAction, type Action } from '../engine/actions';
import { remainingHp } from '../engine/damage';
import { isBasicEnergyOfType } from '../engine/helpers';
import { isTera } from '../engine/passives';
import type { GameState, PendingChoice, PlayerId } from '../engine/types';
import { bestLine, hitLine } from './koPlan';
import { attackOutcome } from './outcome';
import { attackerRank, energyGoal, growsInto } from './plan';
import { usableAttacks } from './situation';
import type { DeckStrategy } from './strategy/types';
import { threatNextTurn } from './threat';

/** What Ripening Charge heals from the Pokemon it puts the Energy on. */
const HEALED = 30;

/** A hit worth the turn's Grass on a Pokemon that may fall with it. */
const REAL_HIT = 90;

/** The Active has an attack to make now: a real hit, or one that searches the deck (Traverse Time). */
const attacksNow = (state: GameState, me: PlayerId, searches = true): boolean =>
  usableAttacks(state, me).some(
    (entry) =>
      attackOutcome(state, me, entry).damage >= REAL_HIT ||
      (searches && /search your deck/i.test(entry.attack.text ?? '')),
  );

/** The turn's attachment to the Active with this Grass. */
const feed = (me: PlayerId, cardId: string): Action => ({ type: 'AttachEnergy', player: me, cardId, target: 'active' });

/**
 * For a `grassEngine` deck: the hand's only Grass gives the Active the attack it lacks, before `next` (Ripening Charge, a
 * Benched Teal Dance) puts it on another Pokemon and the turn is passed. Not Celebi's Traverse Time before a Teal Dance,
 * which draws a card: measured neutral. (Hydrapple Meganium misplay review, 2026-12-25.)
 */
export function grassToActive(state: GameState, me: PlayerId, plan: DeckStrategy | null, next: Action | null): Action | null {
  if (!plan?.grassEngine || next?.type !== 'UseAbility' || state.turnFlags.energyAttached) return null;
  const { active, bench, hand } = state.players[me];
  const user = next.target === 'active' ? active : bench[next.target];
  const name = user?.card.abilities?.[next.abilityIndex]?.name;
  if (name !== 'Ripening Charge' && name !== 'Teal Dance') return null;
  const grass = hand.filter((id) => isBasicEnergyOfType(id, 'Grass'));
  if (grass.length !== 1 || !active || usableAttacks(state, me).length > 0) return null;
  const dance = name === 'Teal Dance';
  if (dance && next.target === 'active' && attacksNow(applyAction(state, next), me)) return null;
  const made = feed(me, grass[0]);
  return attacksNow(applyAction(state, made), me, !dance) ? made : null;
}

/**
 * Where Hydrapple ex's Ripening Charge puts its Grass Energy, best first:
 *  1. whatever gives the best Knock Out this turn;
 *  2. whatever leaves an attack to make this turn, when another pick leaves none: the Active one or two Grass short, or
 *     the one that has to pay its retreat into a big hit (`hitLine`);
 *  3. an Active that the 30 healed keeps from being Knocked Out next turn;
 *  4. an attacker short of Energy (its line too), the Active only while it isn't about to be Knocked Out;
 *  5. a Tera Pokemon on the Bench, which attacks can't damage there; Syrup Storm counts the Energy anywhere.
 */
export function ripeningPick(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  choice: PendingChoice,
): number[] {
  const side = state.players[me];
  const clear = { ...state, pendingChoice: null };
  const given = choice.options.map((_, index) =>
    applyAction(state, { type: 'ResolveChoice', player: me, picks: [index] } as Action),
  );
  const attacks = given.map((next) => {
    if (next === state || next.pendingChoice) return false;
    if (attacksNow(next, me) || hitLine(next, me)) return true;
    const grass = next.players[me].hand.find((id) => isBasicEnergyOfType(id, 'Grass'));
    if (!grass || next.turnFlags.energyAttached) return false;
    return attacksNow(applyAction(next, feed(me, grass)), me);
  });
  const prizes = given.map((next) => {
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
      attacks[index] ? 0 : 1,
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
