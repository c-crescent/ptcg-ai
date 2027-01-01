import { CARD_DB, BOT_CARDS } from '../cards/data';
import { abilityUnavailableReason } from '../engine/abilities';
import { applyAction, canAttachEnergy, canPlayTrainer, other } from '../engine/actions';
import { handLockReason } from '../engine/lasting';
import { abilityKind } from './abilityKind';
import { pumpDoubleKnockOut } from './box';
import type { CardDef, GameState, PlayerId } from '../engine/types';
import { retreatShortfall } from './moves';
import { benchNeedsEnergy, boardRecovery, energyGoal, isLateGame, noMoreOf, planFor } from './plan';
import {
  energySetsUpKnockOut,
  gustTarget,
  lastCardTakesPrizes,
  settingUp,
  usableAttacks,
} from './situation';
import { attackOutcome } from './outcome';
import { bestLine } from './koPlan';
import { bestKoLine } from './strategy/festivalLines';
import { listKnown, threatCards, unseenCards } from './knowledge';
import { meowthFindsSalvatore, salvatoreAttackers } from './firstMega';
import { handAttackBlocked, handShort } from './handAttack';
import { newHandBetter } from './deadHand';
import {
  benchCountersComing,
  benchCountersThreaten,
  benchHealSaves,
  benchSnipers,
  disarms,
  opponentAceSpecUsed,
} from './matchup';
import { aceSpecLocked, isTera } from '../engine/passives';
import { isBasicPokemon } from '../engine/helpers';
import { couldKnockOut, savedByHealing, threatTo } from './threat';
import { remainingHp } from '../engine/damage';
import { estimateAttackDamage, isRetrievableByLana } from '../engine/effects';
import { accelerationAttacks, keyRecovery } from './keyAttack';
import { GENERAL_STRATEGY } from './strategy/general';
import type { CardKind, CardSelector, Condition, DeckStrategy, Range } from './strategy/types';

/** Whether a card is one a selector means, and whether a condition of a strategy holds. */

const KINDS: Record<CardKind, (card: CardDef) => boolean> = {
  Pokemon: (c) => c.supertype === 'Pokemon',
  'Basic Pokemon': (c) => c.supertype === 'Pokemon' && !c.evolvesFrom,
  'Evolution Pokemon': (c) => c.supertype === 'Pokemon' && !!c.evolvesFrom,
  'Stage 2 Pokemon': (c) => c.supertype === 'Pokemon' && !!c.subtypes?.includes('Stage 2'),
  Trainer: (c) => c.supertype === 'Trainer',
  Item: (c) => !!c.subtypes?.includes('Item'),
  Supporter: (c) => !!c.subtypes?.includes('Supporter'),
  Stadium: (c) => !!c.subtypes?.includes('Stadium'),
  Tool: (c) => !!c.subtypes?.includes('Tool'),
  Energy: (c) => c.supertype === 'Energy',
  'Basic Energy': (c) => c.supertype === 'Energy' && !!c.subtypes?.includes('Basic'),
  'Special Energy': (c) => c.supertype === 'Energy' && !c.subtypes?.includes('Basic'),
};

export function matches(plan: DeckStrategy, selector: CardSelector, cardId: string): boolean {
  const card = CARD_DB[cardId];
  if (typeof selector === 'string') return card.name === selector;
  if (Array.isArray(selector)) return selector.includes(card.name);
  if ('role' in selector) return !!plan.roles?.[selector.role]?.includes(card.name);
  if ('purpose' in selector) {
    return !!GENERAL_STRATEGY.purposes[card.name]?.includes(selector.purpose);
  }
  const type = card.provides ?? card.type;
  return (
    (!selector.kind || KINDS[selector.kind](card)) &&
    (!selector.type || type === selector.type) &&
    (selector.ex === undefined || !!card.tags?.includes('ex') === selector.ex) &&
    (selector.hp === undefined ||
      (card.hp !== undefined &&
        (selector.hp.min === undefined || card.hp >= selector.hp.min) &&
        (selector.hp.max === undefined || card.hp <= selector.hp.max))) &&
    (selector.ability === undefined || !!card.abilities?.length === selector.ability) &&
    (selector.tera === undefined || isTera(card) === selector.tera) &&
    (selector.weakness === undefined || card.weakness === selector.weakness) &&
    (selector.attack === undefined || !!card.attacks?.some((a) => a.name === selector.attack))
  );
}

/**
 * The most damage the Active can do this turn, with the turn's Energy from the hand if it isn't attached yet. (A Knock Out
 * counts as 1000: damage past the HP left isn't counted.)
 */
function hitThisTurn(state: GameState, me: PlayerId): number {
  const { hand } = state.players[me];
  const views = [
    state,
    ...[...new Set(hand)]
      .filter((id) => canAttachEnergy(state, me, id, 'active'))
      .map((cardId) => applyAction(state, { type: 'AttachEnergy', player: me, cardId, target: 'active' })),
  ];
  return Math.max(
    0,
    ...views.flatMap((view) =>
      usableAttacks(view, me).map((entry) => {
        const { prizes, damage } = attackOutcome(view, me, entry);
        return prizes > 0 ? 1000 : damage;
      }),
    ),
  );
}

const within = (value: number, { min, max }: Range): boolean =>
  (min === undefined || value >= min) && (max === undefined || value <= max);

/** The conditions `holds` can work out (`validate.ts` rejects the others). */
export const SUPPORTED = [
  'all',
  'any',
  'not',
  'exp',
  'count',
  'turn',
  'late',
  'benchNeedsEnergy',
  'benchShort',
  'attackerWaiting',
  'opponentKnocksOut',
  'handSize',
  'deadHand',
  'newHandBetter',
  'lanaTargets',
  'benchSpace',
  'prizesLeft',
  'energyOn',
  'benchSnipers',
  'pumpDoubleKnockOut',
  'opponentAceSpecUsed',
  'benchCountersThreaten',
  'benchCountersComing',
  'lineUses',
  'knocksOutWith',
  'disarms',
  'handShortOfKnockOut',
  'handAttackBlocked',
  'aceSpecBlocked',
  'abilityReady',
  'healWouldSave',
  'threatened',
  'listKnown',
  'goingFirst',
  'attacksTwice',
  'secondAttackAdds',
  'lastCardTakesPrizes',
  'lastCardFindable',
  'koLineNeeds',
  'settingUp',
  'benchHasRoom',
  'drawComing',
  'knockedOutLastTurn',
  'supporterPlayed',
  'openingTurn',
  'searchedDeck',
  'accelerationAttacks',
  'recoveryAttacks',
  'recoveryBuilds',
  'attackTakes',
  'energyAttached',
  'benchHealSaves',
  'energySetsUpKnockOut',
  'stadium',
  'canKnockOut',
  'gustWouldKnockOut',
  'stadiumOwner',
  'damageOn',
  'healAllWorth',
  'canAttack',
  'hitsFor',
  'salvatoreAttacksWith',
  'meowthFindsSalvatore',
  'itemsLocked',
  'canPlay',
  'opponentMainHp',
  'opponentMainType',
  'handAttackLoaded',
  'noMoreOf',
];

/**
 * Whether a draw is to be had this turn that cards put on top of the deck would feed: a draw Ability that can
 * be used, or a draw Item to play. (A Supporter can't join in with another, and one that shuffles the hand
 * into the deck would scramble them.)
 */
export function drawComing(state: GameState, me: PlayerId): boolean {
  const side = state.players[me];
  const ability = [side.active, ...side.bench].some((pokemon, index) =>
    (pokemon?.card.abilities ?? []).some(
      (found, which) =>
        abilityKind(found) === 'draw' &&
        abilityUnavailableReason(state, me, index === 0 ? 'active' : index - 1, which) === null,
    ),
  );
  return (
    ability ||
    side.hand.some(
      (id) =>
        CARD_DB[id].subtypes?.includes('Item') &&
        GENERAL_STRATEGY.purposes[CARD_DB[id].name]?.includes('draw') &&
        canPlayTrainer(state, me, id),
    )
  );
}

/** "May use an attack it has twice" (Festival Lead), or an attack that is used again. */
const TWICE = /attack it has twice|use this attack again|attack again/i;

/** Whether a card the opponent can still have (or has in play) lets it attack twice in a turn. */
function attacksTwice(state: GameState, me: PlayerId): boolean {
  return threatCards(state, me).some(
    (card) =>
      card.abilities?.some((ability) => TWICE.test(ability.effect)) ||
      card.attacks?.some((attack) => TWICE.test(attack.text ?? '')),
  );
}

/** The opponent's hand for `handAttackLoaded`: Powerful Hand's 2 counters a card, 14 cards one-shot a Dragapult ex. */
const LOADED_HAND = 7;

/**
 * The opponent's hand attack (their plan's `handAttack`: Alakazam's Powerful Hand) is in play or a Stage away (Kadabra
 * in play), and their hand holds `LOADED_HAND` cards or more.
 */
export function handAttackLoaded(state: GameState, me: PlayerId): boolean {
  const name = planFor(state, other(me))?.handAttack?.pokemon;
  if (!name) return false;
  const side = state.players[other(me)];
  if (side.hand.length < LOADED_HAND) return false;
  const from = BOT_CARDS.find((card) => card.name === name)?.evolvesFrom;
  return [side.active, ...side.bench].some(
    (pokemon) => !!pokemon && (pokemon.card.name === name || pokemon.card.name === from),
  );
}

/**
 * Festival Lead: a second attack takes a Prize the first doesn't. The best attack the Active has now (the Energy is
 * attached): twice its damage Knocks Out the Active, or once Knocks it Out and the Pokemon the opponent promotes
 * (the one with the most HP left) takes the second too. Weakness on the promoted one is not counted.
 */
function secondAttackAdds(state: GameState, me: PlayerId): boolean {
  const active = state.players[me].active;
  const target = state.players[other(me)].active;
  if (!active || !target || !active.card.abilities?.some((a) => a.name === 'Festival Lead'))
    return false;
  const damage = Math.max(
    0,
    ...usableAttacks(state, me, false).map((entry) =>
      estimateAttackDamage(state, me, entry, 'active'),
    ),
  );
  const left = remainingHp(target, state);
  if (damage <= 0) return false;
  if (damage < left) return 2 * damage >= left;
  const bench = state.players[other(me)].bench;
  return bench.length > 0 && damage >= Math.max(...bench.map((p) => remainingHp(p, state)));
}

/** Whether a Pokemon of this name can use its activated Ability now. */
function abilityReady(state: GameState, me: PlayerId, name: string): boolean {
  const { active, bench } = state.players[me];
  return [active, ...bench].some((pokemon, index) => {
    if (pokemon?.card.name !== name) return false;
    const target = index === 0 ? 'active' : index - 1;
    return (pokemon.card.abilities ?? []).some(
      (_, ability) => abilityUnavailableReason(state, me, target, ability) === null,
    );
  });
}

export function holds(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  when: Condition | undefined,
): boolean {
  if (!when) return true;
  if ('all' in when) return when.all.every((part) => holds(state, me, plan, part));
  if ('any' in when) return when.any.some((part) => holds(state, me, plan, part));
  if ('not' in when) return !holds(state, me, plan, when.not);
  if ('exp' in when) return when.exp();
  if ('turn' in when) return within(Math.ceil(state.turnNumber / 2), when.turn);
  if ('late' in when) return isLateGame(state) === when.late;
  if ('benchNeedsEnergy' in when) {
    return benchNeedsEnergy(state, me, plan) === when.benchNeedsEnergy;
  }
  if ('benchShort' in when) {
    return state.players[me].bench.some(
      (pokemon) =>
        matches(plan, when.benchShort, pokemon.card.id) &&
        (energyGoal(state, plan, pokemon)?.short ?? 0) >= (when.min ?? 1),
    );
  }
  if ('opponentKnocksOut' in when) {
    const card = BOT_CARDS.find(
      (c) => c.name === when.opponentKnocksOut && c.supertype === 'Pokemon',
    );
    return !!card && couldKnockOut(state, me, card);
  }
  if ('attackerWaiting' in when) {
    return retreatShortfall(state, me, plan) > 0 === when.attackerWaiting;
  }
  if ('deadHand' in when) {
    const side = state.players[me];
    let gladion = false;
    let energyLeft = state.turnFlags.energyAttached ? 0 : 1;
    // A Basic with no Bench space left for it is as dead as a spare Supporter (Festival Lead game, 2026-12-11 turn 6: a
    // full Bench left Shaymin and Applin in the hand, and Secret Box's 3 discards looked one short).
    let benchLeft = Math.max(0, side.benchLimit - side.bench.length);
    const dead = side.hand.filter((id) => {
      const card = CARD_DB[id];
      if (card.supertype === 'Pokemon') return isBasicPokemon(card) && benchLeft-- <= 0;
      if (card.supertype === 'Energy') return energyLeft-- <= 0;
      if (card.supertype !== 'Trainer') return false;
      if (card.subtypes?.includes('Stadium'))
        return state.stadium !== null && CARD_DB[state.stadium].name === card.name;
      if (!card.subtypes?.includes('Supporter')) return false;
      // The first Gladion's is this turn's Supporter; a second one is dead.
      if (card.name === "Gladion's Final Battle" && !gladion) {
        gladion = true;
        return false;
      }
      return true;
    });
    return within(dead.length, when.deadHand);
  }
  if ('newHandBetter' in when) return newHandBetter(state, me) === when.newHandBetter;
  if ('handSize' in when) {
    const side = when.of === 'opponent' ? other(me) : me;
    return within(state.players[side].hand.length, when.handSize);
  }
  if ('lanaTargets' in when) {
    return within(state.players[me].discard.filter(isRetrievableByLana).length, when.lanaTargets);
  }
  if ('benchSpace' in when) {
    const side = state.players[when.of === 'opponent' ? other(me) : me];
    return within(side.benchLimit - side.bench.length, when.benchSpace);
  }
  if ('opponentAceSpecUsed' in when)
    return opponentAceSpecUsed(state, me) === when.opponentAceSpecUsed;
  if ('disarms' in when) return disarms(state, me) === when.disarms;
  if ('benchSnipers' in when) return benchSnipers(state, me) === when.benchSnipers;
  if ('lineUses' in when) {
    // The Knock Out search's best line plays this card (a Trainer).
    return (
      bestLine(state, me)?.steps.some(
        (step) => step.type === 'UseTrainer' && CARD_DB[step.cardId].name === when.lineUses,
      ) ?? false
    );
  }
  if ('knocksOutWith' in when) return knocksOutWith(state, me, when.knocksOutWith);
  if ('benchCountersComing' in when)
    return benchCountersComing(state, me) === when.benchCountersComing;
  if ('benchCountersThreaten' in when) {
    return benchCountersThreaten(state, me) === when.benchCountersThreaten;
  }
  if ('energyOn' in when) {
    // Some such Pokemon in play has Energy in the range (by cards attached, or of the type asked).
    const side = state.players[when.of === 'opponent' ? other(me) : me];
    return [side.active, ...side.bench].some((pokemon) => {
      if (!pokemon || !matches(plan, when.energyOn, pokemon.card.id)) return false;
      const energy = pokemon.energyCards.filter(
        (id) => !when.type || (CARD_DB[id].provides ?? CARD_DB[id].type) === when.type,
      ).length;
      return within(energy, { min: when.min ?? 1, max: when.max });
    });
  }
  if ('prizesLeft' in when) {
    const side = when.of === 'opponent' ? other(me) : me;
    return within(state.players[side].prizes.length, when.prizesLeft);
  }
  if ('handShortOfKnockOut' in when) return handShort(state, me, plan) === when.handShortOfKnockOut;
  if ('handAttackBlocked' in when)
    return handAttackBlocked(state, me, plan) === when.handAttackBlocked;
  if ('aceSpecBlocked' in when) return aceSpecLocked(state, me) === when.aceSpecBlocked;
  if ('attackTakes' in when) {
    // The Prizes the Active's best attack takes now, with the Energy already attached (nothing from the hand).
    const prizes = Math.max(
      0,
      ...usableAttacks(state, me, false).map((entry) => attackOutcome(state, me, entry).prizes),
    );
    return within(prizes, when.attackTakes);
  }
  if ('accelerationAttacks' in when) {
    return accelerationAttacks(state, me, plan) === when.accelerationAttacks;
  }
  if ('recoveryAttacks' in when)
    return (keyRecovery(state, me, plan) !== null) === when.recoveryAttacks;
  if ('recoveryBuilds' in when)
    return (boardRecovery(state, me, plan) !== null) === when.recoveryBuilds;
  if ('benchHealSaves' in when) return benchHealSaves(state, me) === when.benchHealSaves;
  if ('energySetsUpKnockOut' in when) {
    return energySetsUpKnockOut(state, me, plan, when.energySetsUpKnockOut);
  }
  if ('energyAttached' in when) return state.turnFlags.energyAttached === when.energyAttached;
  if ('openingTurn' in when) return (state.turnNumber === 1) === when.openingTurn;
  if ('searchedDeck' in when) return !!state.players[me].searchedDeck === when.searchedDeck;
  if ('supporterPlayed' in when) return state.turnFlags.supporterPlayed === when.supporterPlayed;
  if ('knockedOutLastTurn' in when) {
    const last = state.knockedOutTurn[me];
    return (last !== null && last === state.turnNumber - 1) === when.knockedOutLastTurn;
  }
  if ('opponentMainHp' in when) {
    // The opponent's main or secondary attacker, by their deck's plan: HP in the range. No plan: assumed so.
    const attackers = planFor(state, other(me))?.attackers;
    const names = [...(attackers?.main ?? []), ...(attackers?.secondary ?? [])];
    if (names.length === 0) return true;
    return BOT_CARDS.some(
      (card) =>
        card.supertype === 'Pokemon' &&
        names.includes(card.name) &&
        within(card.hp ?? 0, when.opponentMainHp),
    );
  }
  if ('opponentMainType' in when) {
    // One of the opponent's main attackers, by their deck's plan, is of this type. No plan: not known, so false.
    const main = planFor(state, other(me))?.attackers?.main ?? [];
    return BOT_CARDS.some(
      (card) =>
        card.supertype === 'Pokemon' && main.includes(card.name) && card.type === when.opponentMainType,
    );
  }
  if ('canPlay' in when) {
    return state.players[me].hand.some(
      (id) => CARD_DB[id].name === when.canPlay && canPlayTrainer(state, me, id),
    );
  }
  if ('abilityReady' in when) return abilityReady(state, me, when.abilityReady);
  if ('pumpDoubleKnockOut' in when)
    return pumpDoubleKnockOut(state, me) === when.pumpDoubleKnockOut;
  if ('healWouldSave' in when) return (savedByHealing(state, me) !== null) === when.healWouldSave;
  if ('threatened' in when) {
    const side = state.players[me];
    return [side.active, ...side.bench].some(
      (p) => p?.card.name === when.threatened && threatTo(state, me, p) >= remainingHp(p, state),
    );
  }
  if ('benchHasRoom' in when) {
    const side = state.players[me];
    return side.bench.length < side.benchLimit === when.benchHasRoom;
  }
  if ('settingUp' in when) return settingUp(state, me) === when.settingUp;
  if ('salvatoreAttacksWith' in when) {
    const attackers = salvatoreAttackers(state, me);
    return when.salvatoreAttacksWith.some((name) => attackers.has(name));
  }
  if ('meowthFindsSalvatore' in when)
    return meowthFindsSalvatore(state, me) === when.meowthFindsSalvatore;
  if ('canAttack' in when) return usableAttacks(state, me).length > 0 === when.canAttack;
  if ('hitsFor' in when) return within(hitThisTurn(state, me), when.hitsFor);
  if ('gustWouldKnockOut' in when)
    return (gustTarget(state, me) !== null) === when.gustWouldKnockOut;
  if ('canKnockOut' in when) {
    // A Knock Out this turn by the best line (see koPlan.ts): on the Active, or on a Benched Pokemon gusted up.
    const line = bestLine(state, me);
    if (!line) return false;
    if (when.canKnockOut === 'any') return true;
    return (line.gust === null) === (when.canKnockOut === 'active');
  }
  if ('damageOn' in when) {
    // Some such Pokemon in play has damage (in HP) in the range: at least 10 when no range is given.
    const side = state.players[when.of === 'opponent' ? other(me) : me];
    return [side.active, ...side.bench].some(
      (pokemon) =>
        !!pokemon &&
        matches(plan, when.damageOn, pokemon.card.id) &&
        within(pokemon.damageCounters * 10, { min: when.min ?? 10, max: when.max }),
    );
  }
  if ('healAllWorth' in when) {
    const healed = (side: GameState['players'][PlayerId]) =>
      [side.active, ...side.bench].reduce((sum, p) => sum + Math.min(3, p?.damageCounters ?? 0), 0);
    const { active, bench } = state.players[me];
    const saves = [active, ...bench].some((p) => {
      if (!p?.damageCounters) return false;
      const threat = threatTo(state, me, p);
      const hp = remainingHp(p, state);
      return threat >= hp && threat < hp + 10 * Math.min(3, p.damageCounters);
    });
    const worth = healed(state.players[me]) - healed(state.players[other(me)]) + (saves ? 5 : 0);
    return within(worth, when.healAllWorth);
  }
  if ('stadiumOwner' in when) {
    const owner = state.stadium ? state.stadiumOwner : null;
    const side = owner === null ? null : owner === me ? 'me' : 'opponent';
    return side === when.stadiumOwner;
  }
  if ('stadium' in when)
    return (state.stadium ? CARD_DB[state.stadium].name : null) === when.stadium;
  if ('attacksTwice' in when) return attacksTwice(state, me) === when.attacksTwice;
  if ('handAttackLoaded' in when) return handAttackLoaded(state, me) === when.handAttackLoaded;
  if ('koLineNeeds' in when) {
    const finds = bestKoLine(state, me)?.missing.filter((m) => m.from === 'deck');
    return finds?.length === 1 && finds[0].card === when.koLineNeeds;
  }
  if ('noMoreOf' in when) return noMoreOf(state, me, plan, when.noMoreOf);
  if ('lastCardFindable' in when)
    return lastCardTakesPrizes(state, me, when.lastCardFindable, true);
  if ('lastCardTakesPrizes' in when)
    return lastCardTakesPrizes(state, me, when.lastCardTakesPrizes);
  if ('secondAttackAdds' in when) return secondAttackAdds(state, me) === when.secondAttackAdds;
  if ('itemsLocked' in when)
    return (handLockReason(state, me, 'Item') !== null) === when.itemsLocked;
  if ('goingFirst' in when) return (state.firstPlayer === me) === when.goingFirst;
  if ('drawComing' in when) return drawComing(state, me) === when.drawComing;
  if ('listKnown' in when) return listKnown(state, me) === when.listKnown;
  if ('count' in when) {
    const side = state.players[when.of === 'opponent' ? other(me) : me];
    const zone = (): readonly string[] => {
      switch (when.in) {
        case 'hand':
          return side.hand;
        case 'discard':
          return side.discard;
        case 'deck':
          return side.deck;
        case 'prizes':
          return side.prizes;
        // (In play: the Pokemon and the Tools attached to them.)
        case 'play':
          return [side.active, ...side.bench].flatMap((p) => (p ? [p.card.id, ...p.tools] : []));
        case 'active':
          return side.active ? [side.active.card.id] : [];
        case 'bench':
          return side.bench.map((p) => p.card.id);
        case 'settled':
          return [side.active, ...side.bench].flatMap((p) =>
            p && p.turnPlayed < state.turnNumber ? [p.card.id] : [],
          );
        case 'remaining':
          return when.of === 'opponent' ? threatCards(state, me).map((c) => c.id) : [];
      }
    };
    const bound = { min: when.min ?? (when.max === undefined ? 1 : 0), max: when.max };
    if (when.in === 'remaining' && when.of === 'opponent' && !when.main) {
      return within(remainingCount(state, me, plan, when.count), bound);
    }
    const mains = when.main ? planFor(state, other(me))?.attackers?.main : undefined;
    const count = zone().filter(
      (id) => matches(plan, when.count, id) && (!mains?.length || mains.includes(CARD_DB[id].name)),
    ).length;
    return within(count, bound);
  }
  return false;
}

/**
 * How many of the opponent's `threatCards` a selector means, without building the list: Basic Box asks it of every
 * position its Knock Out search tries (its matchup plans, `vsRayquaza`).
 */
function remainingCount(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  selector: CardSelector,
): number {
  const side = state.players[other(me)];
  let count = 0;
  for (const pokemon of [side.active, ...side.bench]) {
    if (pokemon && matches(plan, selector, pokemon.card.id)) count += 1;
  }
  const unseen = unseenCards(state, me);
  if (!unseen) {
    return count + side.discard.filter((id) => CARD_DB[id] && matches(plan, selector, id)).length;
  }
  // (The unseen lists are shared by the positions of a game, and a selector means the same of a list each time; a role
  // depends on the plan, so it isn't kept.)
  const keep = typeof selector === 'string' || Array.isArray(selector) || !('role' in selector);
  let counts = keep ? unseenCounts.get(unseen) : undefined;
  const known = counts?.get(selector);
  if (known !== undefined) return count + known;
  const found = unseen.filter((card) => matches(plan, selector, card.id)).length;
  if (keep) {
    if (!counts) unseenCounts.set(unseen, (counts = new Map()));
    counts.set(selector, found);
  }
  return count + found;
}

const unseenCounts = new WeakMap<readonly CardDef[], Map<CardSelector, number>>();

/** See the `knocksOutWith` condition. The search that asks is set aside, so the turn goes on as after it. */
function knocksOutWith(state: GameState, me: PlayerId, name: string): boolean {
  const side = state.players[me];
  const at = side.deck.findIndex((id) => CARD_DB[id].name === name);
  if (at < 0) return false;
  const prizes = (s: GameState) => bestLine(s, me)?.prizes ?? 0;
  const base: GameState = { ...state, pendingSearch: null };
  const now = prizes(base);
  const cardId = side.deck[at];
  const held: GameState = {
    ...base,
    players: {
      ...base.players,
      [me]: { ...side, deck: side.deck.filter((_, i) => i !== at), hand: [...side.hand, cardId] },
    },
  };
  if (prizes(held) > now) return true;
  const played = applyAction(held, { type: 'UseTrainer', player: me, cardId });
  if (played === held || played.pendingSearch) return false;
  const settled = (s: GameState) => !s.pendingChoice && !s.pendingSearch && prizes(s) > now;
  if (!played.pendingChoice) return settled(played);
  return played.pendingChoice.options.some((_, i) => {
    const next = applyAction(played, { type: 'ResolveChoice', player: me, picks: [i] });
    return next !== played && settled(next);
  });
}
