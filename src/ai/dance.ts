import { CARD_DB, CARD_LIST } from '../cards/data';
import { abilityUnavailableReason } from '../engine/abilities';
import type { GameState, PlayerId } from '../engine/types';

const isGrass = (id: string) => CARD_DB[id].name === 'Grass Energy';

/** Teal Mask Ogerpon ex in play whose Teal Dance is still to use this turn, were there a Grass in hand for each. */
export function dancesLeft(state: GameState, me: PlayerId): number {
  const side = state.players[me];
  const mine = [side.active, ...side.bench];
  const named = (p: (typeof mine)[number]) =>
    p?.card.abilities?.findIndex((a) => a.name === 'Teal Dance') ?? -1;
  if (mine.every((p) => named(p) < 0)) return 0;
  const grass = CARD_LIST.find((card) => card.name === 'Grass Energy')!.id;
  const at: GameState = {
    ...state,
    phase: 'main',
    pendingSearch: null,
    pendingChoice: null,
    pendingAttach: null,
    players: { ...state.players, [me]: { ...side, hand: [...side.hand, grass] } },
  };
  return mine.filter((p, i) => {
    const index = named(p);
    return index >= 0 && abilityUnavailableReason(at, me, i === 0 ? 'active' : i - 1, index) === null;
  }).length;
}

/** How many Grass more than the hand holds the turn's Teal Dances could attach (each also draws a card). */
export const grassForDances = (state: GameState, me: PlayerId): number =>
  Math.max(0, dancesLeft(state, me) - state.players[me].hand.filter(isGrass).length);
