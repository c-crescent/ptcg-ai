import { CARD_DB } from '../cards/data';
import { abilitiesActive, hasRuleBox } from '../engine/passives';
import { other } from '../engine/actions';
import type { CardDef, GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { boardSlots, growsInto, isLateGame, isLiability } from './plan';
import { benchCounterDamage } from './matchup';
import { threatTo } from './threat';
import { remainingHp } from '../engine/damage';
import { givesUpTheGame } from './prizeMap';
import { meowthFindsSalvatore } from './firstMega';
import { holds } from './conditions';
import { gustTarget, purposesOf, settingUp } from './situation';
import type { DeckStrategy } from './strategy/types';

/**
 * When a Pokemon's Ability is needed to carry on with the game plan: then it is played even if it is a
 * liability late in the game. A card with no entry is never needed enough for that.
 */
type Need = (state: GameState, me: PlayerId, plan: DeckStrategy) => boolean;

const isSupporter = (id: string) => CARD_DB[id].subtypes?.includes('Supporter') ?? false;
/** A Supporter that helps set up: draws or searches (not Larry's Skill, which throws the hand away for it). */
const setsUp = (id: string) =>
  isSupporter(id) &&
  CARD_DB[id].name !== "Larry's Skill" &&
  purposesOf(id).some((p) => p === 'draw' || p === 'shuffleDraw' || p === 'search');
const gusts = (id: string) => isSupporter(id) && purposesOf(id).includes('gust');

const inPlayNamed = (state: GameState, me: PlayerId, name: string) =>
  [state.players[me].active, ...state.players[me].bench].some((p) => p?.card.name === name);

/** An attack that can damage Benched Pokemon of the other side (damage counters are something else). */
export const HITS_BENCH =
  /damage to (each of )?(\d of )?your opponent's (Benched )?Pokémon|damage to each of your opponent's|damage to each Benched Pokémon|damage to that Pokémon/;

const NEEDS: Record<string, Need> = {
  // Fan Call, first turn only: benched ahead of Poffin and Ultra Ball, whose searches are wider than its own.
  'Fan Rotom': (state, me) => state.turnNumber <= 2 && !inPlayNamed(state, me, 'Fan Rotom'),

  // Last-Ditch Catch fetches a Supporter: for one to set up with when there's none in hand, or the gust that
  // wins the game.
  'Meowth ex': (state, me) => {
    const { hand, deck } = state.players[me];
    if (state.turnFlags.supporterPlayed || state.turnNumber === 1) return false;
    if (state.turnFlags.abilitiesUsed.includes('group:Last-Ditch')) return false;
    const missing = (kind: (id: string) => boolean) => !hand.some(kind) && deck.some(kind);
    if (gustTarget(state, me)?.wins && missing(gusts)) return true;
    // Salvatore for the first Mega attack, whatever Supporter is in hand.
    if (meowthFindsSalvatore(state, me)) return true;
    return settingUp(state, me) && missing(setsUp) && !gustInstead(state, me);
  },

  // Flip the Script draws 3 after a Knock Out: needed with a small hand (3 or fewer besides it), or with the opponent on
  // their last Prize (any Knock Out wins for them, so the 2-Prize liability costs nothing: the user, game 3177510966).
  'Fezandipiti ex': (state, me, plan) =>
    state.knockedOutTurn[me] === state.turnNumber - 1 &&
    (!!plan.flipWithAnyHand ||
      state.players[me].hand.length - 1 <= 3 ||
      state.players[other(me)].prizes.length <= 1) &&
    state.players[me].deck.length > 0 &&
    !inPlayNamed(state, me, 'Fezandipiti ex'),

  // Flower Curtain: needed when the opponent can damage the Bench and there is something there to protect.
  Shaymin: (state, me, plan) => {
    const opponent = state.players[other(me)];
    const threat = [opponent.active, ...opponent.bench].some((p) =>
      p?.card.attacks?.some((attack) => HITS_BENCH.test(attack.text ?? '')),
    );
    if (!threat || inPlayNamed(state, me, 'Shaymin')) return false;
    const board = boardSlots(plan, state, me).map((slot) => slot.occupant);
    return state.players[me].bench.some(
      ({ card }) =>
        !hasRuleBox(card) && (growsInto(plan, card.name) !== null || board.includes(card.name)),
    );
  },
};

/**
 * A Boss's Orders in hand has a Knock Out to make: it is the turn's Supporter, and the one Meowth ex fetches would wait.
 * (Mega Rayquaza vs Mega Lucario seed 140005, turn 4: Ultra Ball and Meowth ex went for a Lillie's Determination.)
 */
const gustInstead = (state: GameState, me: PlayerId): boolean =>
  !state.turnFlags.supporterPlayed && state.players[me].hand.some(gusts) && gustTarget(state, me) !== null;

/**
 * Whether taking Meowth ex to the hand is worth a search: the board is still being set up, no Supporter that
 * sets up is in hand, one is in the deck for Last-Ditch Catch to fetch, and there is room to bench it. It
 * won't always be the best pick (the board's key pieces come first); it is one to weigh.
 */
export function meowthWorthFetching(state: GameState, me: PlayerId): boolean {
  const { hand, deck, bench, benchLimit } = state.players[me];
  const basics = hand.filter(
    (id) => CARD_DB[id].supertype === 'Pokemon' && !CARD_DB[id].evolvesFrom,
  );
  return (
    state.turnNumber !== 1 &&
    settingUp(state, me) &&
    !gustInstead(state, me) &&
    !inPlayNamed(state, me, 'Meowth ex') &&
    !hand.some((id) => CARD_DB[id].name === 'Meowth ex') &&
    !hand.some(setsUp) &&
    deck.some(setsUp) &&
    bench.length + basics.length < benchLimit
  );
}

/** Whether playing this Pokemon from the hand now gets an Ability the plan needs. */
export function abilityNeeded(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  name: string,
): boolean {
  if (!NEEDS[name]) return false;
  const { hand, deck } = state.players[me];
  // (The printing with the Ability: some of that name have none.)
  const cardId = [...hand, ...deck].find(
    (id) => CARD_DB[id].name === name && CARD_DB[id].abilities?.length,
  );
  // Not while something switches the Ability off.
  return (
    !!cardId &&
    abilitiesActive(state, { card: CARD_DB[cardId] } as PokemonInPlay) &&
    NEEDS[name](state, me, plan)
  );
}

/**
 * Whether a Pokemon card may be put into play: not a liability late in the game, unless its Ability is needed
 * and the opponent's prize map says exposing it doesn't lose the game (it doesn't shorten their route to
 * their last Prizes past the bot's own), or there would be nothing else to fall back on.
 */
export const mayBench = (
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  card: CardDef,
): boolean => !winsByCounters(state, me, card) && mayExpose(state, me, plan, card);

/**
 * Their bench counters (Phantom Dive) would Knock it Out next turn, and with it and one more Prize (the Active, or
 * a gust) they have all they need.
 */
const winsByCounters = (state: GameState, me: PlayerId, card: CardDef): boolean => {
  const reach = benchCounterDamage(state, me);
  const worth = card.prizeValue ?? 1;
  // (One on the Bench gives them that already, or the Active falls for the last Prize anyway: holding this one back saves
  // nothing. Dragapult game 0 turn 19 kept a Goldeen in hand behind a Thwackey Active with an Air Balloon.)
  if (
    state.players[me].bench.some(
      (p) => (p.card.prizeValue ?? 1) >= worth && remainingHp(p, state) <= reach,
    ) ||
    activeFalls(state, me)
  )
    return false;
  const ruins = !!state.stadium && CARD_DB[state.stadium].name === 'Risky Ruins' ? 20 : 0;
  // (The Prizes of an Active that falls to the attack count: Fezandipiti ex and a Beldum benched under Risky Ruins were
  // the last 3. Mega Excadrill vs Dragapult seed 210003, turn 8.)
  const { active } = state.players[me];
  const also =
    active && threatTo(state, me, active) >= remainingHp(active, state) ? (active.card.prizeValue ?? 1) : 1;
  return (
    state.players[me].bench.length > 0 &&
    state.players[other(me)].prizes.length <= worth + also &&
    !(!!state.stadium && CARD_DB[state.stadium].name === 'Battle Cage') &&
    (card.hp ?? 0) - ruins <= reach
  );
};

const mayExpose = (state: GameState, me: PlayerId, plan: DeckStrategy, card: CardDef): boolean =>
  !isLateGame(state) ||
  !isLiability(plan, card) ||
  !!plan.neverHeldBack?.includes(card.name) ||
  // A deck that sets up all game (`keepBenching`) still benches these late while the opponent is far enough from
  // their last Prizes (`keepBenchingLate`), unless that loses the game.
  (!!plan.keepBenching?.includes(card.name) &&
    state.players[other(me)].prizes.length >
      (plan.keepBenchingLate?.find((entry) => holds(state, me, plan, entry.when))?.above ??
        Infinity) &&
    !givesUpTheGame(state, me, card, { draws: !!card.abilities?.length })) ||
  state.players[me].bench.length === 0 ||
  (!!plan.drawAmongLiabilities &&
    abilityNeeded(state, me, plan, card.name) &&
    state.players[me].bench.some((p) => (p.card.prizeValue ?? 1) >= (card.prizeValue ?? 1))) ||
  (abilityNeeded(state, me, plan, card.name) &&
    !givesUpTheGame(state, me, card, { draws: !!card.abilities?.length }) &&
    // (Not when their last Prizes are in reach of the card: unless the Active falls to their next attack anyway, and
    // any Knock Out ends it.)
    !(
      plan.guardLastPrizes &&
      state.players[other(me)].prizes.length <= (card.prizeValue ?? 1) &&
      !activeFalls(state, me)
    ));

/** Their next attack Knocks the Active Out, and its Prizes are all they need. */
const activeFalls = (state: GameState, me: PlayerId): boolean => {
  const { active } = state.players[me];
  return (
    !!active &&
    state.players[other(me)].prizes.length <= (active.card.prizeValue ?? 1) &&
    threatTo(state, me, active) >= remainingHp(active, state)
  );
};
