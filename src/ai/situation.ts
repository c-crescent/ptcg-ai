import { keyAttacker, keyAttackOverGust, keyAttackThisTurn, supporterAttacks } from './keyAttack';
import { CARD_DB, BOT_CARDS } from '../cards/data';
import { isBasicEnergy, isBasicPokemon } from '../engine/helpers';
import { searchBreadth, stacksDeck } from './canFetch';
import {
  applyAction,
  attackUnavailableReason,
  canAttack,
  canPlayTrainer,
  other,
} from '../engine/actions';
import { handAttackLoaded, holds, matches } from './conditions';
import { savedByHealing } from './threat';
import { unseenCards } from './knowledge';
import { remainingHp } from '../engine/damage';
import { estimateAttackDamage } from '../engine/effects';
import {
  abilitiesOffReason,
  attackCostOf,
  borrowedAttacks,
  declaredAttack,
  energyOn,
  retreatCostOf,
  toolAttacks,
} from '../engine/passives';
import type { Attack, GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { attackOutcome } from './outcome';
import {
  attackerEnergy,
  boardSlots,
  hasEnergyToAttack,
  attackerRank,
  planFor,
  rulesFor,
  shortfall,
} from './plan';
import { targetEase } from './prizeMap';
import { routeChoice } from './koPlan';
import { snipes } from './matchup';
import { threatNextTurn } from './threat';
import { GENERAL_STRATEGY } from './strategy/general';
import type { Condition, DeckStrategy, Purpose } from './strategy/types';

/**
 * What the situation calls for, with or without a deck plan: whether setting up is still the job, whether a
 * gust takes the Prizes, and from that which Trainer to play or search for.
 */

export const purposesOf = (cardId: string): Purpose[] =>
  GENERAL_STRATEGY.purposes[CARD_DB[cardId].name] ?? [];

const isSupporter = (cardId: string) => CARD_DB[cardId].subtypes?.includes('Supporter') ?? false;

/** A hand this small is worth refilling. */
const SMALL_HAND = 4;

/**
 * Still setting up. With a plan: the ideal board has a gap or no attacker has its Energy; without: fewer
 * than 3 Pokemon in play, or none that can attack.
 */
export function settingUp(state: GameState, me: PlayerId): boolean {
  const { active, bench } = state.players[me];
  const inPlay = [active, ...bench].filter((p): p is PokemonInPlay => p !== null);
  const plan = planFor(state, me);
  if (!plan) return inPlay.length < 3 || !inPlay.some((p) => hasEnergyToAttack(state, p));
  const attacking = inPlay.some(
    (p) => attackerRank(plan, p.card.name) !== null && hasEnergyToAttack(state, p),
  );
  return !attacking || boardSlots(plan, state, me).some((slot) => slot.occupant !== slot.card);
}

/**
 * The attacks the Active can use now, its own and borrowed ones. `ruled`: only those the plan's `attacks` rules
 * allow (off when a rule's own condition asks about the attacks, which would ask the rule again).
 */
export function usableAttacks(state: GameState, me: PlayerId, ruled = true) {
  const active = state.players[me].active;
  if (!active) return [];
  const printed = active.card.attacks?.length ?? 0;
  const own = [...Array(printed + toolAttacks(state, active).length).keys()].flatMap((index) => {
    const found = declaredAttack(state, active, index);
    return found ? [found] : [];
  });
  const plan = planFor(state, me);
  // (The deck's `only` and `never` rules for an attack: Genesect ex's Protect Charge only against a deck that
  // can attack twice.)
  const allowed = (entry: { source: PokemonInPlay; attack: Attack }) =>
    (plan?.attacks ?? []).every(
      (rule) =>
        rule.pokemon !== entry.source.card.name ||
        rule.attack !== entry.attack.name ||
        rule.use === 'prefer' ||
        holds(state, me, plan!, rule.when) === (rule.use === 'only'),
    );
  return [...own, ...borrowedAttacks(state, active)].filter(
    (entry) =>
      attackUnavailableReason(state, me, entry.index, entry.benchSource) === null &&
      (!ruled || allowed(entry)),
  );
}

/**
 * Whether an attack Knocks this opposing Pokemon Out as the Active (a Benched one: once gusted up), counting
 * the attack's own bonuses. Chosen damage to other Pokemon is not counted.
 */
export function knocksOut(
  state: GameState,
  me: PlayerId,
  entry: ReturnType<typeof usableAttacks>[number],
  slot: 'active' | number,
): boolean {
  const opponent = state.players[other(me)];
  const target = slot === 'active' ? opponent.active : opponent.bench[slot];
  if (!target) return false;
  const damage = estimateAttackDamage(state, me, entry, slot);
  return damage > 0 && damage >= remainingHp(target, state);
}

/**
 * The opposing Benched Pokemon worth gusting up: with it Active the bot takes enough Prizes to win, or 2 or
 * more and more than it can without. Chosen damage counts, so no gust is spent on what an attack
 * can already reach. Null when there is none, or no attack to do it with.
 */
export function gustTarget(
  state: GameState,
  me: PlayerId,
): { benchSlot: number; wins: boolean } | null {
  if (!canAttack(state, me)) return null;
  const prizesLeft = state.players[me].prizes.length;
  // (With the turn's attachment still to make, each Energy in hand on the Active too: a Dragapult ex with Psychic
  // gusted a Riolu for Jet Headbutt, then the Fire went on for Phantom Dive, which takes that Riolu from the Bench
  // and puts 200 on the Mega Lucario ex instead; dpl-base 39, 42.)
  const boards = [state, ...withAttachment(state, me)];
  const value = (gust: 'active' | number) =>
    Math.max(
      0,
      ...boards.flatMap((board) =>
        usableAttacks(board, me).map((entry) => attackOutcome(board, me, entry, gust).prizes),
      ),
    );
  const now = value('active');
  if (now >= prizesLeft) return null; // already wins without it
  // Of gusts worth the same, the easier Pokemon by the prize map.
  const slots = state.players[other(me)].bench.map((_, benchSlot) => ({
    benchSlot,
    prizes: value(benchSlot),
  }));
  // Each gust is weighed on its own before the tie is broken: the easiest by the map was a damaged Solrock, not worth
  // a 1-Prize gust, and that dropped the gust onto the Riolu beside it (gc-luc-7 game 183, turn 6).
  const worth = ({ benchSlot, prizes }: { benchSlot: number; prizes: number }) => {
    if (prizes <= now) return false;
    if (prizes >= prizesLeft || prizes >= 2) return true;
    // A gust for 1 Prize when the Active can't be Knocked Out, onto a Pokemon on its way to evolve (Drakloak, Dreepy).
    // (Onto any Pokemon: rejected three times, `node scripts/tried.mjs "boss|gust" "1.prize|single prize"`.)
    const benched = state.players[other(me)].bench[benchSlot];
    return (
      now === 0 &&
      !!benched.card.subtypes?.some((t) => t === 'Basic' || t === 'Stage 1') &&
      BOT_CARDS.some((c) => c.evolvesFrom === benched.card.name)
    );
  };
  const worthy = slots.filter(worth);
  // (Nothing worth a gust: no tie worth breaking. The map is a costly read, so only then.)
  if (worthy.length === 0) return null;
  const ease = targetEase(state, me);
  // (Then the one that loses them more Energy: a bare Drakloak went up beside a charged one.)
  const energy = (slot: number) => state.players[other(me)].bench[slot].energyCards.length;
  const found = worthy.sort(
    (a, b) =>
      b.prizes - a.prizes ||
      ease(a.benchSlot) - ease(b.benchSlot) ||
      energy(b.benchSlot) - energy(a.benchSlot),
  )[0];
  return { benchSlot: found.benchSlot, wins: found.prizes >= prizesLeft };
}

/** The board after each Energy in hand is attached to the Active as the turn's attachment (none once it is made). */
export function withAttachment(state: GameState, me: PlayerId): GameState[] {
  if (state.turnFlags.energyAttached) return [];
  const ids = [
    ...new Set(state.players[me].hand.filter((id) => CARD_DB[id].supertype === 'Energy')),
  ];
  return ids
    .map((cardId) =>
      applyAction(state, { type: 'AttachEnergy', player: me, cardId, target: 'active' }),
    )
    .filter((next) => next !== state && next.pendingAttach === null && !next.pendingChoice);
}

/** A gust that takes no Prize but costs them a turn: for Energy denial, or to keep a lone Active alive. */
export function stallGust(state: GameState, me: PlayerId): number | null {
  return energyDenialGust(state, me) ?? lastStandGust(state, me);
}

/** An Ability that shuffles its own Pokemon away whenever its owner likes: brought up, it stalls nothing. */
export const leavesByItself = (state: GameState, pokemon: PokemonInPlay): boolean =>
  abilitiesOffReason(state, pokemon) === null &&
  !!pokemon.card.abilities?.some(({ name }) => ['Run Away Draw', 'Teleporter'].includes(name));

/**
 * A lone Active that their next attack Knocks Out loses the game: any Benched Pokemon that can't attack goes up in place
 * of an Active that can, the one furthest from attacking or leaving first.
 */
function lastStandGust(state: GameState, me: PlayerId): number | null {
  const { active, bench } = state.players[me];
  const side = state.players[other(me)];
  if (!active || bench.length > 0 || !side.active || !hasEnergyToAttack(state, side.active))
    return null;
  if (activeTakesPrizes(state, me)) return null;
  if (threatNextTurn(state, me, active) < remainingHp(active, state)) return null;
  const unpaid = (pokemon: PokemonInPlay) =>
    Math.max(0, retreatCostOf(state, other(me), pokemon).cost - pokemon.energyCards.length);
  const short = (pokemon: PokemonInPlay) =>
    Math.min(
      9,
      ...(pokemon.card.attacks ?? []).map((attack) =>
        shortfall(energyOn(state, pokemon), attackCostOf(state, pokemon, attack)),
      ),
    );
  const found = side.bench
    .map((pokemon, benchSlot) => ({ pokemon, benchSlot }))
    .filter(
      ({ pokemon }) =>
        !hasEnergyToAttack(state, pokemon) && unpaid(pokemon) > 0 && !leavesByItself(state, pokemon),
    )
    .sort(
      (a, b) =>
        Math.min(2, short(b.pokemon)) - Math.min(2, short(a.pokemon)) ||
        unpaid(b.pokemon) - unpaid(a.pokemon),
    )[0];
  return found?.benchSlot ?? null;
}

/**
 * A gust for Energy denial (the deck's `gustToStall`): with no Prize to take by a gust, and no key attack this turn,
 * the opposing Benched Pokemon that can't attack and can't pay its retreat, while their Active can attack, so
 * their next attachment goes on retreating instead of attacking. The dearest retreat first. Null for none.
 */
function energyDenialGust(state: GameState, me: PlayerId): number | null {
  const plan = planFor(state, me);
  if (!plan?.gustToStall) return null;
  const key = plan.keyAttack && keyAttacker(state, me, plan);
  if (key && keyAttackThisTurn(state, me, plan, key.pokemon)) return null;
  // Nor when the Active already takes a Prize as things stand (game dpz-base 12, turn 17: Boss's Orders pulled up a
  // Zekrom instead of a Jet Headbutt Knock Out on the Zoroark ex that won the game).
  if (activeTakesPrizes(state, me)) return null;
  const opponent = other(me);
  const side = state.players[opponent];
  if (!side.active || !hasEnergyToAttack(state, side.active)) return null;
  // (A condition, an experiment switch, is read last: once there is a Pokemon to gust.)
  const allowed = (flag: boolean | Condition | undefined) =>
    flag === true || (!!flag && holds(state, me, plan, flag));
  if (plan.gustOffSniper && snipes(side.active.card)) {
    const shield = side.bench
      .map((pokemon, benchSlot) => ({ pokemon, benchSlot }))
      .filter(({ pokemon }) => !snipes(pokemon.card))
      .sort(
        (a, b) =>
          retreatCostOf(state, opponent, b.pokemon).cost -
            retreatCostOf(state, opponent, a.pokemon).cost ||
          (b.pokemon.card.hp ?? 0) - (a.pokemon.card.hp ?? 0),
      )[0];
    if (shield && allowed(plan.gustOffSniper) && allowed(plan.gustToStall)) return shield.benchSlot;
  }
  // Not one that attacks after their next attachment anyway, as it is or evolved into a card they can still have:
  // Boss's Orders pulled up a bare Riolu, which Mega Lucario ex evolves from, Aura Jab for one Energy (puzzle
  // dragapult-boss-with-no-attack).
  const unseen = unseenCards(state, me) ?? [];
  const attacksSoon = (pokemon: PokemonInPlay) =>
    [pokemon.card, ...unseen.filter((card) => card.evolvesFrom === pokemon.card.name)].some(
      (card) => {
        const as = { ...pokemon, card };
        return (card.attacks ?? []).some(
          (attack) => shortfall(energyOn(state, as), attackCostOf(state, as, attack)) <= 1,
        );
      },
    );
  const found = side.bench
    .map((pokemon, benchSlot) => ({
      benchSlot,
      cost: retreatCostOf(state, opponent, pokemon).cost,
      pokemon,
    }))
    .filter(
      ({ pokemon, cost }) =>
        cost >= 2 &&
        pokemon.energyCards.length < cost &&
        !hasEnergyToAttack(state, pokemon) &&
        !attacksSoon(pokemon) &&
        !leavesByItself(state, pokemon),
    )
    .sort((a, b) => b.cost - a.cost)[0];
  return found && allowed(plan.gustToStall) ? found.benchSlot : null;
}

/** The most Prizes an attack the Active can use now takes. */
const prizesNow = (state: GameState, me: PlayerId): number =>
  Math.max(0, ...usableAttacks(state, me).map((entry) => attackOutcome(state, me, entry).prizes));
const activeTakesPrizes = (state: GameState, me: PlayerId): boolean => prizesNow(state, me) > 0;

/** Whether playing this card (every copy in hand: boosts add up) takes Prizes the bot wouldn't otherwise. */
function playingTakesPrizes(state: GameState, me: PlayerId, cardId: string): boolean {
  const prizes = (at: GameState) => prizesNow(at, me);
  const before = prizes(state);
  let after = state;
  for (let i = 0; i < 4; i += 1) {
    const next = applyAction(after, { type: 'UseTrainer', player: me, cardId });
    if (next === after) break;
    after = next;
    if (prizes(after) > before) return true;
  }
  return false;
}

/**
 * A card that can only be played as the last card in the hand (Gladion's Final Battle): whether, with the rest of the
 * hand gone, playing it takes a Prize the attack alone wouldn't. `fromDeck`: a copy in the deck counts too (what Secret
 * Box can fetch), and so does a Brave Bangle from the deck on the Active (Secret Box fetches one with it).
 */
export function lastCardTakesPrizes(
  state: GameState,
  me: PlayerId,
  name: string,
  fromDeck = false,
): boolean {
  const named = (cardId: string) => CARD_DB[cardId].name === name;
  const id =
    state.players[me].hand.find(named) ??
    (fromDeck ? state.players[me].deck.find(named) : undefined);
  if (!id) return false;
  // A Brave Bangle (in hand, or with a copy in the deck, which Secret Box fetches along with it) on a Pokemon with no Tool.
  const side = state.players[me];
  const isBangle = (cardId: string) => CARD_DB[cardId].name === 'Brave Bangle';
  const bangle = side.hand.find(isBangle) ?? (fromDeck ? side.deck.find(isBangle) : undefined);
  const active =
    side.active && bangle && side.active.tools.length === 0
      ? { ...side.active, tools: [bangle] }
      : side.active;
  // A Festival Grounds in hand is played first (it is a card the hand gets rid of before Gladion's).
  const groundsId = side.hand.find((cardId) => CARD_DB[cardId].name === 'Festival Grounds');
  const alone = (attacker: typeof active, bench: typeof side.bench): GameState => ({
    ...state,
    ...(groundsId ? { stadium: groundsId, stadiumOwner: me } : {}),
    pendingSearch: null,
    pendingChoice: null,
    pendingConfirm: null,
    players: { ...state.players, [me]: { ...side, hand: [id], active: attacker, bench } },
  });
  if (playingTakesPrizes(alone(active, side.bench), me, id)) return true;
  // A Benched attacker with its Energy that a free swap (Air Balloon) brings up first: the Active as it would be then.
  const plan = planFor(state, me);
  if (!plan || !side.active || attackerRank(plan, side.active.card.name) !== null) return false;
  return side.bench.some((candidate, index) => {
    if (attackerRank(plan, candidate.card.name) === null || !hasEnergyToAttack(state, candidate))
      return false;
    if (retreatCostOf(state, me, side.active!).cost > side.active!.energyCards.length) return false;
    const bench = side.bench.map((p, i) => (i === index ? side.active! : p));
    return playingTakesPrizes(
      alone(
        {
          ...candidate,
          tools: [...candidate.tools, ...(bangle && !candidate.tools.length ? [bangle] : [])],
        },
        bench,
      ),
      me,
      id,
    );
  });
}

/**
 * The bot's Bench is empty and no Basic Pokemon is in its hand: one Knock Out on the Active ends the game, so any
 * card that may find a Basic is worth playing. Every deck with a plan (first for Dragapult: +0.6 against Mega Lucario,
 * Bench-out losses 240 → 168 of 4000 games).
 */
export function stranded(state: GameState, me: PlayerId): boolean {
  const player = state.players[me];
  return (
    !!planFor(state, me) &&
    state.phase === 'main' &&
    player.bench.length === 0 &&
    !player.hand.some((id) => isBasicPokemon(CARD_DB[id]))
  );
}

/**
 * How much the situation calls for this Trainer, lower first, or null when it does nothing useful now (play:
 * keep it; search: take something else if there is anything). `inHand` says it is being played from there.
 */
export function trainerPriority(
  state: GameState,
  me: PlayerId,
  cardId: string,
  inHand: boolean,
): number | null {
  const priority = usualPriority(state, me, cardId, inHand);
  // Judge is wanted as much as Lillie's Determination then; `trainersToPlay` puts it first.
  if (priority === null || CARD_DB[cardId].name !== 'Judge' || !judgeFirst(state, me)) return priority;
  return Math.min(priority, usualPriority(state, me, LILLIES, inHand) ?? priority);
}

/** Where a card with a 'prefer' rule that holds ranks. */
const PREFERRED = 0.9;

/**
 * Judge goes before Lillie's Determination: into a hand this big it takes 6 or more cards off the opponent, against the 2 to 4
 * more that Lillie's draws. Or when Powerful Hand counts their cards. (The owner, 2026-12-25: Judge into a big hand should be a
 * rule. The two tied while setting up, and the order in the hand decided. From 6 cards on Judge is allowed, but first at 6
 * measured flat or worse: `basic-box-vs-mega-rayquaza.md`, `mega-sharpedo.md`.) Not before the other Supporters: Cyrano for the
 * attacker still goes first (Mega Rayquaza vs Mega Lucario seed 1013, turn 10). Nor for a lone Active, which digs for a Basic.
 */
export function judgeFirst(state: GameState, me: PlayerId): boolean {
  if (state.turnFlags.supporterPlayed || stranded(state, me)) return false;
  return state.players[other(me)].hand.length >= HUGE_HAND || handAttackLoaded(state, me);
}
const HUGE_HAND = 10;
const LILLIES = BOT_CARDS.find((card) => card.name === "Lillie's Determination")!.id;

function usualPriority(
  state: GameState,
  me: PlayerId,
  cardId: string,
  inHand: boolean,
): number | null {
  const player = state.players[me];
  const purposes = purposesOf(cardId);
  // Stranded (a lone Active, no Basic in hand): whatever may find a Basic comes first, whatever the rules say.
  if (
    stranded(state, me) &&
    !purposes.includes('energy') &&
    purposes.some(
      (purpose) => purpose === 'search' || purpose === 'draw' || purpose === 'shuffleDraw',
    ) &&
    // Not Ciphermaniac's, which finds it for next turn: played ahead of Lillie's, a lone Active fell for the game
    // (sk0-zor game 25, turn 2).
    !stacksDeck(cardId)
  ) {
    return purposes.includes('disruption') ? 0.85 : 0.8;
  }
  // Or takes a Basic back from the discard pile (game dpz-base 53, turn 6: a lone Dreepy held Night Stretcher with
  // Budew and Dunsparce in the discard, and was Knocked Out for the game).
  if (
    stranded(state, me) &&
    purposes.includes('recovery') &&
    // (Sacred Ash shuffles it into the deck: of no use to a lone Active while the deck still has a Basic to find. Alakazam
    // Dudunsparce vs Mega Lucario seed 1011, turn 6: gone for an Abra and a Dunsparce, and the turn passed.)
    (/into your hand/i.test(CARD_DB[cardId].text ?? '') ||
      !player.deck.some((id) => isBasicPokemon(CARD_DB[id]))) &&
    player.discard.some((id) => isBasicPokemon(CARD_DB[id]))
  ) {
    return 0.8;
  }
  // The deck's own rules for this card come first.
  const plan = planFor(state, me);
  const all = rulesFor(plan);
  // A deck's own 'prefer' wins over a general 'only' (Dragapult's Judge as a draw into a small hand, against the
  // general "only into a hand of 6+"); its own 'only' and 'never' still hold.
  const own = (plan?.uses ?? []).filter((rule) => matches(all, rule.card, cardId));
  if (
    own.some((rule) => rule.use === 'prefer' && holds(state, me, all, rule.when)) &&
    own.every(
      (rule) =>
        (rule.use !== 'only' || holds(state, me, all, rule.when)) &&
        (rule.use !== 'never' || !holds(state, me, all, rule.when)),
    )
  ) {
    return PREFERRED;
  }
  const rules = (all.uses ?? []).filter((rule) => matches(all, rule.card, cardId));
  for (const rule of rules) {
    if (rule.use === 'only' && !holds(state, me, all, rule.when)) return null;
    if (rule.use === 'never' && holds(state, me, all, rule.when)) return null;
    if (rule.use === 'forKnockOut' && inHand) {
      return playingTakesPrizes(state, me, cardId) ? 4 : null;
    }
  }
  // 'prefer': ahead of the usual order (after a gust and a saving heal), while its condition holds. A deck's
  // own 'prefer' comes before a general 'fallback' for the same card.
  if (rules.some((rule) => rule.use === 'prefer' && holds(state, me, all, rule.when))) return PREFERRED;
  if (rules.some((rule) => rule.use === 'fallback' && holds(state, me, all, rule.when))) return 8;
  // A heal that saves an attacker comes before anything else.
  if (plan && purposes.includes('heal') && savedByHealing(state, me)) return 0.5;
  if (purposes.length === 0) return 5;
  const building = settingUp(state, me);
  const ranked = purposes.flatMap((purpose): number[] => {
    switch (purpose) {
      case 'gust': {
        if (state.turnFlags.supporterPlayed) return [];
        if (
          plan &&
          CARD_DB[cardId].name === "Boss's Orders" &&
          keyAttackOverGust(state, me, plan) &&
          !gustTarget(state, me)?.wins
        )
          return [];
        // Multi-turn prize mapping (see `routeChoice`): no gust when hitting the Active is the faster way to win, and
        // a Boss's Orders when gusting is.
        const routed = routeChoice(state, me);
        if (routed?.gust === null) return [];
        if (routed && CARD_DB[cardId].name === "Boss's Orders") return [0];
        if (gustTarget(state, me)) return [0];
        return stallGust(state, me) !== null ? [STALL_GUST] : [];
      }
      case 'draw':
        return [building ? 1 : player.hand.length <= SMALL_HAND ? 3 : 6];
      case 'shuffleDraw': {
        // Not worth throwing a good hand away once set up.
        const small = player.hand.length - (inHand ? 1 : 0) <= SMALL_HAND;
        if (building) return [1];
        if (small) return [3];
        // (Unless the turn has no attack in it and the hand holds no evolution for the board: Dragapult mirror seed 52002,
        // turn 13, passed with Lillie's Determination among seven cards that did nothing.)
        if (inHand && !purposes.includes('disruption') && idleHand(state, me)) return [6];
        return inHand ? [] : [6];
      }
      case 'search':
        return [building ? 2 : 3];
      case 'energy': {
        const plan = planFor(state, me);
        const wanted = plan
          ? attackerEnergy(state, me, plan) !== null
          : !!player.active && !hasEnergyToAttack(state, player.active);
        return [wanted ? 2 : 5];
      }
      case 'boost':
        return canAttack(state, me) ? [4] : [];
      default:
        return [4];
    }
  });
  return ranked.length > 0 ? Math.min(...ranked) : null;
}

/** No attack this turn, and nothing in the hand that evolves a Pokemon in play. */
function idleHand(state: GameState, me: PlayerId): boolean {
  if (usableAttacks(state, me).length > 0) return false;
  const { active, bench, hand } = state.players[me];
  return !hand.some((id) =>
    [active, ...bench].some((p) => !!p && p.card.name === CARD_DB[id].evolvesFrom),
  );
}

/** Where a gust for Energy denial ranks among the turn's Trainers. */
const STALL_GUST = 2.5;

/** How many other cards a card makes its player discard. */
export const DISCARD_COST: Record<string, number> = {
  'Ultra Ball': 2,
  'Secret Box': 3,
  'Earthen Vessel': 1,
  'Superior Energy Retrieval': 2,
};
const costsDiscards = (cardId: string) => CARD_DB[cardId].name in DISCARD_COST;

/** Where a card goes by what it does to the hand: other Items, then one that shuffles it (Unfair Stamp), then Supporters. */
const handOrder = (cardId: string) =>
  isSupporter(cardId) ? 2 : purposesOf(cardId).includes('shuffleDraw') ? 1 : 0;

/** An Item that only finds a Supporter (Pokégear 3.0): "Search your deck for a Supporter", "You may reveal a Supporter". */
const findsOnlySupporter = (cardId: string) =>
  !!CARD_DB[cardId].subtypes?.includes('Item') &&
  /(Search your deck for|You may reveal) a Supporter card/i.test(CARD_DB[cardId].text ?? '');

/**
 * A Supporter finder played ahead of the turn's hand-shuffling Supporter (Lillie's Determination) is spent for
 * nothing: its Supporter can't be played this turn and goes back with the hand. Held, it goes back too and can be
 * drawn again. Not when a gust would take Prizes (it may find the Boss's Orders).
 */
function supporterFinderLost(state: GameState, me: PlayerId, hand: string[], cardId: string) {
  if (!planFor(state, me)?.holdSupporterFinders) return false;
  if (!findsOnlySupporter(cardId) || state.turnFlags.supporterPlayed) return false;
  const shuffler = hand.some(
    (id) =>
      isSupporter(id) &&
      purposesOf(id).includes('shuffleDraw') &&
      canPlayTrainer(state, me, id) &&
      trainerPriority(state, me, id, true) !== null,
  );
  return shuffler && !gustTarget(state, me);
}

/** The order to play Trainers in: Items first (a new hand would lose them), each by what is called for. */
export function trainersToPlay(state: GameState, me: PlayerId, hand: string[]): string[] {
  const plan = planFor(state, me);
  // The hand isn't shuffled away while it holds the Supporter that brings the key attack this turn.
  const holding =
    !!plan && state.players[me].hand.some((id) => supporterAttacks(state, me, plan, id));
  const first = judgeFirst(state, me);
  const judge = (cardId: string) => Number(!first || CARD_DB[cardId].name !== 'Judge');
  const breadth = (cardId: string) =>
    CARD_DB[cardId].subtypes?.includes('Item') && purposesOf(cardId).includes('search')
      ? searchBreadth(cardId, state.players[me].deck)
      : 0;
  return hand
    .filter((cardId) => !holding || !purposesOf(cardId).includes('shuffleDraw'))
    .filter((cardId) => !supporterFinderLost(state, me, hand, cardId))
    .flatMap((cardId) => {
      const priority = trainerPriority(state, me, cardId, true);
      return priority === null ? [] : [{ cardId, priority }];
    })
    .sort(
      (a, b) =>
        handOrder(a.cardId) - handOrder(b.cardId) ||
        // A free search may find what a paid one would have been spent on.
        Number(costsDiscards(a.cardId)) - Number(costsDiscards(b.cardId)) ||
        a.priority - b.priority ||
        // Of two searches wanted as much, the narrower first (Buddy-Buddy Poffin before Poké Pad, which is left for
        // the Drakloak: games dpz-base 17 and 29).
        breadth(a.cardId) - breadth(b.cardId) ||
        // Of two Supporters wanted as much (Cyrano and Lillie's while setting up), the one that keeps the hand.
        Number(purposesOf(a.cardId).includes('shuffleDraw')) -
          Number(purposesOf(b.cardId).includes('shuffleDraw')) ||
        judge(a.cardId) - judge(b.cardId),
    )
    .map((entry) => entry.cardId);
}

/**
 * Whether Crispin or Energy Switch is what lets an attacker Knock Out next turn: their Active (the Bench once that
 * is down), counting one attachment from the hand.
 * shortcut: one card at a time, a Knock Out needing both isn't seen.
 */
export function energySetsUpKnockOut(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  card: 'Crispin' | 'Energy Switch',
): boolean {
  const { active, bench, hand, deck } = state.players[me];
  const mine = [active, ...bench].flatMap((p) => (p ? [p] : []));
  const theirs = state.players[other(me)];
  const standing = theirs.active && remainingHp(theirs.active, state) > 0 ? theirs.active : null;
  const targets = standing ? [standing] : theirs.bench;
  const oneOfEach = (ids: string[]) => [...new Set(ids.filter((id) => isBasicEnergy(id)))];
  const held = oneOfEach(hand);
  const byHand = held.length > 0 ? held.map((id) => [id]) : [[]];

  const knocksOutWith = (attacker: PokemonInPlay, added: string[], from?: PokemonInPlay) =>
    (from ? from.energyCards : [null]).some((moved, index) => {
      const give = (p: PokemonInPlay) => {
        if (p === attacker) {
          const more = moved ? [...added, moved] : added;
          return { ...p, energyCards: [...p.energyCards, ...more] };
        }
        return p === from ? { ...p, energyCards: p.energyCards.filter((_, i) => i !== index) } : p;
      };
      return targets.some((target) => {
        const next: GameState = {
          ...state,
          phase: 'main',
          turn: me,
          pendingSearch: null,
          pendingChoice: null,
          turnFlags: { ...state.turnFlags, attacked: false, attackUsed: undefined },
          players: {
            ...state.players,
            [me]: {
              ...state.players[me],
              active: give(attacker),
              bench: mine.filter((p) => p !== attacker).map(give),
            },
            [other(me)]: { ...theirs, active: target },
          },
        };
        return usableAttacks(next, me).some((e) => knocksOut(next, me, e, 'active'));
      });
    });

  const attackers = mine.filter((p) => attackerRank(plan, p.card.name) !== null);
  if (attackers.some((a) => byHand.some((added) => knocksOutWith(a, added)))) return false;
  if (card === 'Energy Switch') {
    return attackers.some((a) =>
      mine.some((from) => from !== a && byHand.some((added) => knocksOutWith(a, added, from))),
    );
  }
  // Crispin attaches one type; with no Energy in hand the other is the turn's attachment.
  const found = oneOfEach(deck);
  return attackers.some((a) =>
    found.some((first) =>
      (held.length > 0 ? held : found.filter((id) => id !== first).concat('')).some((second) =>
        knocksOutWith(a, second ? [first, second] : [first]),
      ),
    ),
  );
}
