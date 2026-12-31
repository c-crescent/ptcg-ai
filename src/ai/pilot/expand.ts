import { CARD_DB } from '../../cards/data';
import { abilityUnavailableReason, stadiumEffectUnavailableReason } from '../../engine/abilities';
import {
  applyAction,
  canAttachEnergy,
  canAttachTool,
  canEvolve,
  canPlayBasicToBench,
  canPlayTrainer,
  retreatUnavailableReason,
  type Action,
} from '../../engine/actions';
import { retreatCostOf } from '../../engine/passives';
import type { GameState, PlayerId, PokemonInPlay } from '../../engine/types';
import { usableAttacks } from '../situation';

/** A move and the position it leads to. */
export interface Step {
  action: Action;
  next: GameState;
}

/** At most this many answers to a question that takes several cards. */
const MOST_PICKS = 24;
/** At most this many are tried against the engine for it. */
const MOST_TRIED = 90;

const text = (p: PokemonInPlay | null | undefined): string =>
  p
    ? `${p.card.name}/${p.card.id}/${p.damageCounters}/${p.turnPlayed}/${p.energyCards.slice().sort()}/${p.tools}/${p.status}`
    : '';

/** Sets of `size` of these indices, one for each distinct set of keys (`allowed` sorted by key), until `most` are found. */
function sets(keys: string[], allowed: number[], size: number, most: number): number[][] {
  const out: number[][] = [];
  const walk = (from: number, taken: number[]) => {
    if (out.length >= most) return;
    if (taken.length === size) {
      out.push(taken);
      return;
    }
    for (let at = from; at < allowed.length; at += 1) {
      // (Of equal ones the first is taken first: the same set isn't found twice.)
      if (at > from && keys[allowed[at]] === keys[allowed[at - 1]]) continue;
      walk(at + 1, [...taken, allowed[at]]);
    }
  };
  walk(0, []);
  return out;
}

/**
 * Every answer worth telling apart that `me` can give to what the game asks now, with the position after it: a move of
 * the turn, a promotion, or the answer to a card's question. It knows the rules and nothing else: no deck, no plan.
 * (`ending`: with ending the turn.)
 */
export function expand(state: GameState, me: PlayerId, ending = true): Step[] {
  const out: Step[] = [];
  const add = (action: Action): boolean => {
    const next = applyAction(state, action);
    if (next === state) return false;
    out.push({ action, next });
    return true;
  };
  const side = state.players[me];
  const at = (owner: PlayerId, slot: 'active' | number) =>
    slot === 'active' ? state.players[owner].active : state.players[owner].bench[slot];

  if (state.pendingConfirm) {
    add({ type: 'ResolveConfirm', player: me, yes: true });
    add({ type: 'ResolveConfirm', player: me, yes: false });
    return out;
  }
  const answers = (
    keys: string[],
    fits: number[],
    min: number,
    max: number,
    make: (picks: number[]) => Action,
  ) => {
    const sorted = fits.sort((a, b) => (keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : a - b));
    for (let size = Math.min(max, sorted.length); size >= min; size -= 1)
      for (const picks of sets(keys, sorted, size, MOST_TRIED)) {
        if (out.length >= MOST_PICKS) return;
        add(make(picks));
      }
  };
  if (state.pendingSearch) {
    const search = state.pendingSearch;
    const deck = state.players[search.deckOwner ?? me].deck;
    const keys = deck.map((id) => CARD_DB[id]?.name ?? id);
    const make = (picks: number[]): Action => ({ type: 'ResolveSearch', player: me, picks });
    const known = new Map<string, boolean>();
    const fits = deck.flatMap((_, i) => {
      if (search.min > 1) return [i];
      let ok = known.get(keys[i]);
      if (ok === undefined) known.set(keys[i], (ok = applyAction(state, make([i])) !== state));
      return ok ? [i] : [];
    });
    answers(keys, fits, search.min, search.max, make);
    return out;
  }
  if (state.pendingChoice) {
    const choice = state.pendingChoice;
    const keys = choice.options.map((o) => {
      switch (o.kind) {
        case 'pokemon':
          return `${o.owner}${o.slot === 'active'}${text(at(o.owner, o.slot))}`;
        case 'mode':
          return o.label;
        case 'energy':
        case 'tool':
          return `${o.owner}${o.slot}${CARD_DB[o.cardId]?.name}`;
        default:
          return `${o.kind}${CARD_DB[o.cardId]?.name}${o.kind === 'attack' ? o.attackIndex : ''}`;
      }
    });
    answers(
      keys,
      keys.map((_, i) => i),
      choice.min,
      choice.max,
      (picks) => ({
        type: 'ResolveChoice',
        player: me,
        picks,
      }),
    );
    return out;
  }
  /** My Pokemon's places, one for each distinct Pokemon. */
  const places = (withActive: boolean) => {
    const seen = new Set<string>();
    const slots: ('active' | number)[] = [];
    if (withActive && side.active) slots.push('active');
    side.bench.forEach((p, i) => {
      const key = text(p);
      if (!seen.has(key)) {
        seen.add(key);
        slots.push(i);
      }
    });
    return slots;
  };
  if (state.pendingAttach) {
    const seen = new Set<string>();
    state.pendingAttach.cards.forEach((id, card) => {
      if (seen.has(CARD_DB[id]?.name)) return;
      seen.add(CARD_DB[id]?.name);
      for (const target of places(true)) add({ type: 'ResolveAttach', player: me, card, target });
    });
    add({ type: 'FinishAttach', player: me });
    return out;
  }
  if (state.phase === 'promotion') {
    for (const slot of places(false))
      add({ type: 'Promote', player: me, benchIndex: slot as number });
    return out;
  }
  const all = places(true);
  const names = new Set<string>();
  for (const cardId of side.hand) {
    const card = CARD_DB[cardId];
    if (!card || names.has(card.name)) continue;
    names.add(card.name);
    if (card.supertype === 'Energy') {
      for (const target of all)
        if (canAttachEnergy(state, me, cardId, target))
          add({ type: 'AttachEnergy', player: me, cardId, target });
    } else if (card.supertype === 'Trainer') {
      if (canPlayTrainer(state, me, cardId)) add({ type: 'UseTrainer', player: me, cardId });
      for (const target of all)
        if (canAttachTool(state, me, cardId, target))
          add({ type: 'AttachTool', player: me, cardId, target });
    } else {
      if (canPlayBasicToBench(state, me, cardId))
        add({ type: 'PlayBasicToBench', player: me, cardId });
      else if (card.evolvesFrom)
        for (const target of all)
          if (canEvolve(state, me, cardId, target))
            add({ type: 'Evolve', player: me, cardId, target });
      if (card.abilities?.length) add({ type: 'UseAbilityFromHand', player: me, cardId });
    }
  }
  for (const target of all)
    (at(me, target)!.card.abilities ?? []).forEach((_, abilityIndex) => {
      if (abilityUnavailableReason(state, me, target, abilityIndex) === null)
        add({ type: 'UseAbility', player: me, target, abilityIndex });
    });
  if (state.stadium && stadiumEffectUnavailableReason(state, me) === null)
    add({ type: 'UseStadium', player: me });
  for (const entry of usableAttacks(state, me, false))
    add({
      type: 'Attack',
      player: me,
      attackIndex: entry.index,
      ...(entry.benchSource !== undefined ? { benchSource: entry.benchSource } : {}),
    });
  const onto = places(false).filter(
    (i) => retreatUnavailableReason(state, me, i as number) === null,
  );
  if (onto.length && side.active) {
    // (The Energy that pays: every distinct set that the engine takes, fewest cards first.)
    const energy = side.active.energyCards;
    const keys = energy.map((id) => CARD_DB[id]?.name ?? id);
    const cost = retreatCostOf(state, me, side.active).cost;
    const sorted = keys.map((_, i) => i).sort((a, b) => (keys[a] < keys[b] ? -1 : 1));
    const pays: (number[] | undefined)[] = [];
    if (cost === 0) pays.push(undefined);
    for (let size = 1; size <= cost && pays.length === 0; size += 1)
      for (const discardEnergy of sets(keys, sorted, size, 12))
        if (
          applyAction(state, {
            type: 'Retreat',
            player: me,
            benchIndex: onto[0] as number,
            discardEnergy,
          }) !== state
        )
          pays.push(discardEnergy);
    for (const benchIndex of onto as number[])
      for (const discardEnergy of pays)
        add({
          type: 'Retreat',
          player: me,
          benchIndex,
          ...(discardEnergy ? { discardEnergy } : {}),
        });
  }
  if (ending) add({ type: 'EndTurn', player: me });
  return out;
}
