import { CARD_DB, CARD_LIST } from '../cards/data';
import { canPlayTrainer } from '../engine/actions';
import '../engine/cards/registry';
import { TRAINER_EFFECTS } from '../engine/effects';
import type { CardDef, GameState, PlayerId } from '../engine/types';
import { holds } from './conditions';
import { grassForDances } from './dance';
import { threatCards } from './knowledge';
import { abilityNeeded, HITS_BENCH } from './needs';
import { canFetch, missingPiece, neededCard } from './sequence';
import { DISCARD_COST, purposesOf, settingUp } from './situation';
import { hasTag, other } from '../engine/helpers';
import type { DeckStrategy } from './strategy/types';

/**
 * Dead cards. Every card is in the deck for a reason, but sometimes the reason is over: Buddy-Buddy Poffin
 * once the board is set up, Shaymin against a deck that can't hit the Bench. Such a card is fodder: it is
 * discarded first to pay for Ultra Ball and the like, and an Item that can be played for nothing is burned
 * (played, taking nothing) so that a shuffled hand doesn't bring it back later.
 */

const isItem = (card: CardDef) => !!card.subtypes?.includes('Item');

/** Whether a card the opponent can still have hits the Bench. */
const benchHitters = (state: GameState, me: PlayerId): boolean =>
  threatCards(state, me).some((card) =>
    card.attacks?.some((attack) => HITS_BENCH.test(attack.text ?? '')),
  );

/**
 * Pokemon that are dead when what they are for isn't going to come up (a card with no entry is never dead):
 * Shaymin's Flower Curtain against decks that can't hit the Bench (unless the board wants it), and Meowth ex once set up, with nothing for
 * its Ability to fetch the Boss for.
 */
const DEAD_POKEMON: Record<
  string,
  (state: GameState, me: PlayerId, plan: DeckStrategy | null) => boolean
> = {
  // (Not when the plan's board wants it now: Festival Lead's Shaymin is a body for Do the Wave's count.)
  Shaymin: (state, me, plan) =>
    !benchHitters(state, me) &&
    !plan?.board?.some((piece) => piece.card === 'Shaymin' && holds(state, me, plan, piece.when)),
  'Meowth ex': (state, me, plan) =>
    !!plan && !settingUp(state, me) && !abilityNeeded(state, me, plan, 'Meowth ex'),
};

/**
 * Whether this card's purpose is over. A search Item: the board is set up (`settingUp` is false) and no card
 * it could find is being waited on (see `neededCard`). A Pokemon with an entry in `DEAD_POKEMON`: by that.
 */
export function isDeadCard(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  card: CardDef,
): boolean {
  if (state.phase === 'setup') return false;
  // A Pokemon the plan evolves into only as a last resort (Dudunsparce ex for Dragapult): Ultra Ball kept it and gave up a
  // spare Munkidori and Budew instead (Dragapult vs Mega Lucario, puzzle dragapult-discard-dudunsparce-ex). Not once the
  // opponent has the 3 Pokemon ex that make its Tenacious Tail (60 for each) a 2-Prize Knock Out, with someone to evolve.
  if (card.supertype === 'Pokemon' && plan?.evolveLastResort?.includes(card.name)) {
    const mine = [state.players[me].active, ...state.players[me].bench];
    const foe = state.players[other(me)];
    const exes = [foe.active, ...foe.bench].filter((p) => p && hasTag(p.card, 'ex')).length;
    return exes < 3 || !mine.some((p) => p?.card.name === card.evolvesFrom);
  }
  if (card.supertype === 'Pokemon') return DEAD_POKEMON[card.name]?.(state, me, plan) ?? false;
  if (card.supertype === 'Trainer' && isItem(card) && purposesOf(card.id).includes('search')) {
    if (settingUp(state, me)) return false;
    // (Bug Catching Set finds the Grass for a Teal Dance: it was left in hand, or shuffled away, with dances to use. Mega
    // Venusaur vs Starmie Froslass seed 170005, turn 8; vs Mega Lucario seed 170004, turn 5.)
    if (card.name === 'Bug Catching Set' && grassForDances(state, me) > 0) return false;
    // (A search that can't find the card being waited on is dead too.)
    // (Nor while the board lacks a Basic it wants that the deck holds, a copy attacker.)
    if (missingPiece(state, me, plan)) return false;
    const need = neededCard(state, me, plan);
    return (
      !need ||
      !state.players[me].deck.some((target) => need.finds(target) && canFetch(card.id, target))
    );
  }
  return false;
}

/** The dead card behind a search that has just been played (it has left the hand), by its name. */
export function deadSource(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  source: string,
): boolean {
  const card = CARD_LIST.find((c) => c.name === source && c.supertype === 'Trainer');
  return !!card && isDeadCard(state, me, plan, card);
}

/** Whether a shuffle of the bot's hand into its deck is likely: it holds one, or the opponent has shown or runs one. */
export function handShuffleLikely(state: GameState, me: PlayerId): boolean {
  const shuffles = (id: string) => purposesOf(id).includes('shuffleDraw');
  return (
    state.players[me].hand.some(shuffles) ||
    threatCards(state, me).some((card) => shuffles(card.id))
  );
}

/**
 * A dead Item to burn now, or null: played for nothing, which only a free search can be (not one that costs
 * discards), when the rules allow it (Buddy-Buddy Poffin needs room on the Bench: keeping a space open is part
 * of the strategy) and only while a shuffle of the hand is likely.
 */
export function cardToBurn(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
): string | null {
  if (state.phase !== 'main' || state.turn !== me || !handShuffleLikely(state, me)) return null;
  return (
    state.players[me].hand.find((id) => {
      const card = CARD_DB[id];
      return (
        card.name in TRAINER_EFFECTS &&
        !(card.name in DISCARD_COST) &&
        isDeadCard(state, me, plan, card) &&
        canPlayTrainer(state, me, id)
      );
    }) ?? null
  );
}
