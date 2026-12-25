import { applyAction, other, type Action } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import { isBasicEnergy } from '../../engine/helpers';
import { searchChoices, searchLimits } from '../../engine/search';
import { abilityUnavailableReason } from '../../engine/abilities';
import { ATTACK_EFFECTS, estimateAttackDamage } from '../../engine/effects';
import { remainingHp } from '../../engine/damage';
import type { GameState, PlayerId } from '../../engine/types';
import { abilityKind } from '../abilityKind';
import { isBasicPokemon } from '../../engine/helpers';
import { hasEnergyToAttack, planFor } from '../plan';
import { usableAttacks } from '../situation';

// Checks found in the reviews of Ethan's Typhlosion and Mega Excadrill (2026-12-25): a card or an Ability used for less than it does. Each judges the board, not
// the bot's own rules, and most only at the end of the turn (`test`), when it shows what came of it. The counting is in
// misplays.ts.

export interface Suspect {
  kind:
    | 'pickLeft'
    | 'fewReturned'
    | 'emptiedDeck'
    | 'recoveredIdle'
    | 'abilityLost'
    | 'redCardAgain'
    | 'emptySearcher'
    | 'attackUnpaid'
    | 'gustUnneeded';
  detail: string;
  /** Whether it still holds at the end of the turn. `searched`: what the turn's searches took to the hand since. */
  test: (end: GameState, searched: string[]) => boolean;
}

const nameOf = (id: string) => CARD_DB[id].name;
const inPlay = (state: GameState, me: PlayerId, name: string) =>
  [state.players[me].active, ...state.players[me].bench].filter((p) => p?.card.name === name).length;
const count = (ids: string[], name: string) => ids.filter((id) => nameOf(id) === name).length;

/** What this move leaves unused, judged on the position before it and after it. */
export function suspects(before: GameState, after: GameState, me: PlayerId, action: Action): Suspect[] {
  const was = before.players[me];
  const now = after.players[me];
  const found: Suspect[] = [];

  // A search that could have taken an Energy as well, in a turn that ended with none attached.
  const search = before.pendingSearch;
  if (
    action.type === 'ResolveSearch' &&
    search?.destination === 'hand' &&
    !before.turnFlags.attacked &&
    !before.turnFlags.energyAttached &&
    action.picks.length < searchLimits(before, search).max &&
    !now.hand.some((id) => CARD_DB[id].supertype === 'Energy')
  ) {
    const energy = searchChoices(before, search).find(
      (choice) =>
        choice.valid &&
        !action.picks.includes(choice.index) &&
        isBasicEnergy(choice.cardId) &&
        applyAction(before, { ...action, picks: [...action.picks, choice.index] }) !== before,
    );
    if (energy)
      found.push({
        kind: 'pickLeft',
        detail: `${search.source}, ${nameOf(energy.cardId)} left`,
        test: (end) =>
          !end.turnFlags.energyAttached &&
          [end.players[me].active, ...end.players[me].bench].some((p) => p && p.energyCards.length === 0),
      });
  }

  // An Item that shuffles up to 5 Pokemon back, for 1 or 2, and none of them found again.
  if (action.type === 'UseTrainer' && nameOf(action.cardId) === 'Sacred Ash') {
    const back = was.discard.filter((id) => CARD_DB[id].supertype === 'Pokemon').map(nameOf);
    if (back.length <= 2 && was.deck.length > 5)
      found.push({
        kind: 'fewReturned',
        detail: `${nameOf(action.cardId)} for ${back.join(', ')}`,
        test: (_, searched) => !searched.some((name) => back.includes(name)),
      });
  }

  // The same for Energy Recycler, by what it was told to take (up to 5).
  const asked = before.pendingChoice;
  if (action.type === 'ResolveChoice' && asked?.source === 'Energy Recycler') {
    const most = Math.min(asked.max, asked.options.length);
    if (action.picks.length < most)
      found.push({
        kind: 'fewReturned',
        detail: `Energy Recycler took ${action.picks.length} of ${most}`,
        test: () => true,
      });
  }

  // An evolution that gives up a draw, search or Energy Ability that was still to be used this turn, and costs nothing.
  if (action.type === 'Evolve') {
    const from = action.target === 'active' ? was.active : was.bench[action.target];
    const into = CARD_DB[action.cardId];
    from?.card.abilities?.forEach((ability, index) => {
      if (
        /draw|look at the top|search your deck|attach/i.test(ability.effect) &&
        !/discard|shuffle this|shuffle it and all/i.test(ability.effect) &&
        !into.abilities?.some((other) => other.name === ability.name) &&
        abilityUnavailableReason(before, me, action.target, index) === null &&
        was.deck.length > 5
      )
        found.push({
          kind: 'abilityLost',
          detail: `${from.card.name}'s ${ability.name}, into ${into.name}`,
          test: () => true,
        });
    });
  }

  // Special Red Card into a hand it has just made, or one of 2 cards or fewer.
  if (action.type === 'UseTrainer' && nameOf(action.cardId) === 'Special Red Card') {
    const theirs = before.players[me === 'bot' ? 'player' : 'bot'].hand.length;
    if (before.turnFlags.redCard || theirs < 3)
      found.push({ kind: 'redCardAgain', detail: `into ${theirs} cards`, test: () => true });
  }

  // A Pokemon worth 2 Prizes benched (not onto an empty Bench) whose search Ability has nothing to find.
  if (action.type === 'PlayBasicToBench' && was.bench.length > 0 && (CARD_DB[action.cardId].prizeValue ?? 1) >= 2) {
    const slot = now.bench.length - 1;
    now.bench[slot]?.card.abilities?.forEach((ability, abilityIndex) => {
      const asks = applyAction(after, { type: 'UseAbility', player: me, target: slot, abilityIndex });
      if (asks === after || !asks.pendingSearch) return;
      if (!searchChoices(asks, asks.pendingSearch).some((option) => option.valid))
        found.push({
          kind: 'emptySearcher',
          detail: `${nameOf(action.cardId)}, ${ability.name} finds nothing`,
          test: () => true,
        });
    });
  }

  // An Energy put on the Bench that would have paid an attack for 50 or more by the Active, which then made none.
  const energy =
    action.type === 'AttachEnergy'
      ? action.cardId
      : action.type === 'ResolveAttach' && !before.pendingAttach?.benchOnly
        ? before.pendingAttach?.cards[action.card]
        : undefined;
  if (
    energy &&
    (action.type === 'AttachEnergy' || action.type === 'ResolveAttach') &&
    action.target !== 'active' &&
    was.active &&
    !hasEnergyToAttack(before, was.active)
  ) {
    const paid = applyAction(before, { ...action, target: 'active' } as Action);
    const { active } = paid.players[me];
    const attacks = (view: GameState) =>
      Math.max(
        0,
        ...usableAttacks({ ...view, pendingAttach: null }, me).map((entry) =>
          estimateAttackDamage(view, me, entry, 'active'),
        ),
      );
    const damage = paid === before ? 0 : attacks(paid);
    if (active && damage >= 50)
      found.push({
        kind: 'attackUnpaid',
        detail: `${active.card.name} for ${damage}`,
        test: (end) => end.players[me].active?.instanceId === active.instanceId && attacks(end) === 0,
      });
  }

  // A draw Ability that took the deck's last card.
  if (action.type === 'UseAbility' || action.type === 'ResolveSearch') {
    const user =
      action.type === 'UseAbility' ? (action.target === 'active' ? was.active : was.bench[action.target]) : null;
    const draws =
      action.type === 'UseAbility'
        ? abilityKind(user!.card.abilities![action.abilityIndex]) === 'draw'
        : search?.source === 'Recon Directive';
    if (draws && was.deck.length > 0 && now.deck.length === 0)
      found.push({
        kind: 'emptiedDeck',
        detail: `${was.deck.length} left before it`,
        test: (end) => end.players[me].deck.length === 0,
      });
  }

  // Night Stretcher for a Basic that stayed in the hand. (Not when one of that name was benched after it: the copy left in the
  // hand was drawn or searched later. A deck that attacks with its hand wants the card there.)
  const choice = before.pendingChoice;
  // Boss's Orders for a Pokemon that the attack, which picks its target (Cruel Arrow), Knocks Out on the Bench too.
  if (action.type === 'ResolveChoice' && choice?.source === "Boss's Orders") {
    const target = after.players[other(me)].active;
    if (target)
      found.push({
        kind: 'gustUnneeded',
        detail: target.card.name,
        // (`end` is the position the attack is made from.)
        test: (end) => {
          const foe = end.players[other(me)].active;
          const attacks = usableAttacks(end, me);
          return (
            foe?.instanceId === target.instanceId &&
            attacks.length > 0 &&
            attacks.every(({ attack, source }) => {
              const chosen = ATTACK_EFFECTS[`${source.card.name}|${attack.name}`]?.chosen;
              return (
                typeof chosen?.damage === 'number' &&
                (chosen.only?.(target) ?? true) &&
                chosen.damage >= remainingHp(foe, end)
              );
            })
          );
        },
      });
  }
  if (
    action.type === 'ResolveChoice' &&
    choice?.source === 'Night Stretcher' &&
    !planFor(before, me)?.handAttack
  ) {
    const option = choice.options[action.picks[0]];
    const id = option?.kind === 'discard' ? was.discard[option.index] : undefined;
    if (id && isBasicPokemon(CARD_DB[id])) {
      const held = count(now.hand, nameOf(id));
      found.push({
        kind: 'recoveredIdle',
        detail: nameOf(id),
        test: (end) =>
          count(end.players[me].hand, nameOf(id)) >= held &&
          inPlay(end, me, nameOf(id)) <= inPlay(after, me, nameOf(id)),
      });
    }
  }
  return found;
}
