import { CARD_DB, CARD_LIST } from '../cards/data';
import {
  canAttachEnergy,
  canPayCost,
  canPlayTrainer,
  retreatUnavailableReason,
} from '../engine/actions';
import { estimateAttackDamage } from '../engine/effects';
import { isBasicPokemon } from '../engine/helpers';
import { attackBlock } from '../engine/lasting';
import { attackCostOf, energyOn } from '../engine/passives';
import type { GameState, PlayerId, PokemonInPlay } from '../engine/types';

/**
 * Salvatore for the first Mega attack. He evolves a Pokemon put into play this turn, so a Mega Evolution can attack
 * a turn sooner, on the second player's first turn too. The owner (2026-12-24): Meowth ex fetches him when that gets
 * to the first Mega attack, with the Energy ready too.
 */

const SALVATORE = 'Salvatore';
/** Less than this isn't worth a turn's Supporter (Resentful Refrain into 1 card). */
const WORTH = 100;

const isMega = (cardId: string) => !!CARD_DB[cardId].tags?.includes('Mega');

/** Whether the Active of this board, just evolved, does `WORTH` damage with its Energy and the turn's attachment. */
function strikes(board: GameState, me: PlayerId): boolean {
  const side = board.players[me];
  const active = side.active!;
  if (attackBlock(board, active) !== null) return false;
  const loads = [
    active,
    ...side.hand
      .filter((id) => canAttachEnergy(board, me, id, 'active'))
      .map((id) => ({ ...active, energyCards: [...active.energyCards, id] })),
  ];
  return loads.some((pokemon) => {
    const armed = { ...board, players: { ...board.players, [me]: { ...side, active: pokemon } } };
    return (pokemon.card.attacks ?? []).some(
      (attack) =>
        canPayCost(energyOn(armed, pokemon), attackCostOf(armed, pokemon, attack)) &&
        estimateAttackDamage(armed, me, { attack, source: pokemon }, 'active') >= WORTH,
    );
  });
}

/**
 * The Mega Evolutions in the deck that Salvatore would put onto a Pokemon that then attacks this turn: with the Energy
 * attached or in hand, and Active or able to come up. None once a Mega is in play: this is about the first attack.
 */
export function salvatoreAttackers(state: GameState, me: PlayerId): Set<string> {
  const found = new Set<string>();
  const side = state.players[me];
  if (state.turn !== me || state.turnNumber === 1 || !side.active) return found;
  if ([side.active, ...side.bench].some((p) => isMega(p.card.id))) return found;
  const megas = [...new Set(side.deck)].filter(
    (id) => isMega(id) && !CARD_DB[id].abilities?.length,
  );
  // (A Basic in hand goes down first, with a space left for Meowth ex.)
  const held =
    side.bench.length + 2 <= side.benchLimit
      ? [...new Set(side.hand)].filter((id) => isBasicPokemon(CARD_DB[id]))
      : [];
  for (const id of megas) {
    const mega = CARD_DB[id];
    const evolve = (pokemon: PokemonInPlay): PokemonInPlay => ({ ...pokemon, card: mega });
    const board = (active: PokemonInPlay, bench: PokemonInPlay[]): GameState => ({
      ...state,
      pendingSearch: null,
      players: { ...state.players, [me]: { ...side, active, bench } },
    });
    const comesUp = (bench: PokemonInPlay[], index: number) => {
      const before = board(side.active!, bench);
      if (retreatUnavailableReason(before, me, index) !== null) return false;
      const rest = bench.map((p, i) => (i === index ? side.active! : p));
      return strikes(board(evolve(bench[index]), rest), me);
    };
    const ready =
      (side.active.card.name === mega.evolvesFrom &&
        strikes(board(evolve(side.active), side.bench), me)) ||
      side.bench.some((p, i) => p.card.name === mega.evolvesFrom && comesUp(side.bench, i)) ||
      held.some((basic) => {
        if (CARD_DB[basic].name !== mega.evolvesFrom) return false;
        const down: PokemonInPlay = {
          ...side.active!,
          instanceId: 'to-bench',
          card: CARD_DB[basic],
          energyCards: [],
          tools: [],
          damageCounters: 0,
        };
        return comesUp([...side.bench, down], side.bench.length);
      });
    if (ready) found.add(mega.name);
  }
  return found;
}

/**
 * Meowth ex, benched now, finds the Salvatore that gives the first Mega attack this turn. Not with him in hand, nor
 * when a Pokemon that may evolve anyway has its Mega in hand, or a card there that finds it (Ultra Ball, Hilda).
 */
export function meowthFindsSalvatore(state: GameState, me: PlayerId): boolean {
  const side = state.players[me];
  const named = (name: string) => side.hand.find((id) => CARD_DB[id].name === name);
  if (state.turnFlags.supporterPlayed || side.bench.length >= side.benchLimit) return false;
  if (state.turnFlags.abilitiesUsed.includes('group:Last-Ditch') || named(SALVATORE)) return false;
  if (!side.deck.some((id) => CARD_DB[id].name === SALVATORE)) return false;
  const salvatore = CARD_LIST.find((card) => card.name === SALVATORE)!.id;
  const holding = {
    ...state,
    pendingSearch: null,
    players: { ...state.players, [me]: { ...side, hand: [...side.hand, salvatore] } },
  };
  const attackers = salvatoreAttackers(state, me);
  if (attackers.size === 0) return false;
  // (With his Pokemon still in hand he can't be played yet: only what locks Supporters matters then.)
  const waits = [side.active, ...side.bench].every(
    (p) => ![...attackers].some((name) => evolvesInto(p, name)),
  );
  if (!waits && !canPlayTrainer(holding, me, salvatore)) return false;
  const settled = [side.active, ...side.bench].some(
    (p) =>
      state.turnNumber > 2 &&
      !!p &&
      p.turnPlayed < state.turnNumber &&
      [...attackers].some((name) => evolvesInto(p, name)),
  );
  return !(
    settled &&
    (side.hand.some((id) => attackers.has(CARD_DB[id].name)) ||
      ['Ultra Ball', 'Hilda'].some((name) => {
        const id = named(name);
        return !!id && canPlayTrainer(state, me, id);
      }))
  );
}

const evolvesInto = (pokemon: PokemonInPlay | null, name: string): boolean =>
  CARD_LIST.some((card) => card.name === name && card.evolvesFrom === pokemon?.card.name);
