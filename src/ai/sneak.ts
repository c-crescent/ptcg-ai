import { CARD_DB } from '../cards/data';
import {
  abilityUnavailableReason,
  stadiumEffectName,
  stadiumEffectUnavailableReason,
} from '../engine/abilities';
import {
  applyAction,
  canAttachEnergy,
  canEvolve,
  canPlayBasicToBench,
  canPlayTrainer,
  isBasicPokemon,
  other,
  retreatUnavailableReason,
  type Action,
} from '../engine/actions';
import { cloneState } from '../engine/clone';
import { remainingHp } from '../engine/damage';
import { estimateAttackDamage } from '../engine/effects';
import { retreatCostOf } from '../engine/passives';
import { searchChoices, searchLimits } from '../engine/search';
import type { GameState, PendingChoice, PlayerId, PokemonInPlay } from '../engine/types';
import { threatCards } from './knowledge';
import { hasEnergyToAttack, planFor } from './plan';
import { prizeValue } from './prizeMap';
import { inRollout } from './rollout';
import { usableAttacks } from './situation';
import { threatNextTurn } from './threat';
import { because, note } from './why';

/**
 * The turns of the Hide 'n' Sneak deck (`sneak` in the plan: Dhelmise; docs/ai/dhelmise.md). Its attacks depend on how many
 * Pokemon with that Ability lie in its own discard pile, which the shared Knock Out search never plans for: discards are
 * the last thing it spends. So the whole turn is decided here. `bestTurn` tries the moves whose result is known (a Pokemon
 * benched, a search, the turn's Energy, a discard) for the best attack they lead to; everything that draws or fills the
 * discard pile goes first, as long as that attack is still there after it.
 */

type Spot = 'active' | number;

const DHELMISE = 'Dhelmise';
const SHUPPET = 'Shuppet';
const BANETTE = 'Banette';
const POLTCHAGEIST = 'Poltchageist';
const SINISTCHA = 'Sinistcha';
const DUNSPARCE = 'Dunsparce';
const DUDUNSPARCE = 'Dudunsparce';
const DUDUNSPARCE_EX = 'Dudunsparce ex';
const CLEFAIRY = "Lillie's Clefairy ex";
const LATIAS = 'Latias ex';
const URSALUNA = 'Bloodmoon Ursaluna ex';
const LILLIES = "Lillie's Determination";
const BOSS = "Boss's Orders";
const EXPLORER = "Explorer's Guidance";
const GWYNN = 'Gwynn';
const PAD = 'Poké Pad';
const ULTRA_BALL = 'Ultra Ball';
const STRETCHER = 'Night Stretcher';
const POKEGEAR = 'Pokégear 3.0';
const PRISM = 'Prism Tower';
const TELEPATHIC = 'Telepathic Psychic Energy';
const PSYCHIC = 'Psychic Energy';
const LEGACY = 'Legacy Energy';
const ENERGY = [TELEPATHIC, PSYCHIC, LEGACY];

/** What Vengeful Anchor and Matcha Spin ask for in the discard pile. */
const ANCHOR = 4;
const SPIN = 6;

const EVOLVES_FROM: Record<string, string | undefined> = {
  [BANETTE]: SHUPPET,
  [SINISTCHA]: POLTCHAGEIST,
};

const nameOf = (id: string): string => CARD_DB[id].name;
const sneaks = (id: string): boolean =>
  !!CARD_DB[id].abilities?.some((ability) => ability.name === "Hide 'n' Sneak");

/** A card of no use, standing for one drawn unseen. */
const BLANK = Object.keys(CARD_DB).find((id) => CARD_DB[id].subtypes?.includes('Stage 2'))!;

/** Everything a decision of the turn reads. */
class Board {
  readonly side;
  readonly theirs;
  /** Hide 'n' Sneak Pokemon in the discard pile. */
  readonly count: number;

  constructor(
    readonly state: GameState,
    readonly me: PlayerId,
  ) {
    this.side = state.players[me];
    this.theirs = state.players[other(me)];
    this.count = this.side.discard.filter(sneaks).length;
  }

  get mine(): { pokemon: PokemonInPlay; spot: Spot }[] {
    return [
      ...(this.side.active ? [{ pokemon: this.side.active, spot: 'active' as Spot }] : []),
      ...this.side.bench.map((pokemon, spot) => ({ pokemon, spot: spot as Spot })),
    ];
  }

  get foes(): PokemonInPlay[] {
    return [...(this.theirs.active ? [this.theirs.active] : []), ...this.theirs.bench];
  }

  held(name: string): string | undefined {
    return this.side.hand.find((id) => nameOf(id) === name);
  }

  inHand(...names: string[]): number {
    return this.side.hand.filter((id) => names.includes(nameOf(id))).length;
  }

  inPlay(...names: string[]): number {
    return this.mine.filter(({ pokemon }) => names.includes(pokemon.card.name)).length;
  }

  inDeck(...names: string[]): number {
    return this.side.deck.filter((id) => names.includes(nameOf(id))).length;
  }

  get room(): number {
    return this.side.benchLimit - this.side.bench.length;
  }

  /** Prizes the opponent has taken. */
  get taken(): number {
    return 6 - this.theirs.prizes.length;
  }

  get theirEx(): number {
    return this.foes.filter((p) => p.card.tags?.includes('ex')).length;
  }

  get dragons(): boolean {
    return threatCards(this.state, this.me).some(
      (card) => card.type === 'Dragon' && (card.prizeValue ?? 1) > 1,
    );
  }

  /** The Active can't leave for free and isn't what should attack: Latias ex lets it (the owner's rule). */
  get stuck(): boolean {
    const { active } = this.side;
    if (!active || this.inPlay(LATIAS) > 0 || !isBasicPokemon(active.card)) return false;
    // (The owner named Shuppet and Bloodmoon Ursaluna ex. A Dunsparce leaves by Run Away Draw.)
    if (![SHUPPET, URSALUNA].includes(active.card.name)) return false;
    return retreatCostOf(this.state, this.me, active).cost > 0;
  }

  /** Attackers that have their Energy. */
  get armed(): number {
    return this.mine.filter(
      ({ pokemon }) =>
        [DHELMISE, BANETTE].includes(pokemon.card.name) && hasEnergyToAttack(this.state, pokemon),
    ).length;
  }

  /** Nothing in hand draws: the Dunsparce line is the way on. */
  get dry(): boolean {
    return this.inHand(GWYNN, EXPLORER, LILLIES, POKEGEAR) === 0;
  }

  get mayDraw(): boolean {
    return this.side.deck.length > 7;
  }

  /** They win next turn unless something is drawn. */
  get lost(): boolean {
    return this.theirs.prizes.length === 1 && this.side.deck.length > 0;
  }
}

/** Telepathic Psychic Energy in hand can still go on this turn and put a Dhelmise on the Bench. */
const telepathicBrings = (board: Board): boolean =>
  !board.state.turnFlags.energyAttached &&
  board.room > 0 &&
  !!board.held(TELEPATHIC) &&
  board.inDeck(DHELMISE) > 0 &&
  board.mine.some(({ pokemon }) => pokemon.card.type === 'Psychic');

/** How much Matcha Spin would do for this side: Pokemon it Knocks Out or brings into reach of Vengeful Anchor. */
function spinWorth(board: Board): number {
  let worth = 0;
  for (const foe of board.foes) {
    const hp = remainingHp(foe, board.state);
    if (hp <= 40) worth += 100 * prizeValue(board.state, foe);
    else if (hp > 170 && hp <= 210) worth += 30 * prizeValue(board.state, foe);
    else worth += 6 * prizeValue(board.state, foe);
  }
  return worth;
}

/**
 * How much one more of this card is worth, with `have` of it in hand already (100: about a Prize). What a search takes and
 * what a discard keeps are read off the same scale.
 */
function worth(board: Board, name: string, have: number): number {
  const { state, side } = board;
  const mayPlay = !state.turnFlags.supporterPlayed;
  switch (name) {
    case DHELMISE: {
      const all = board.inPlay(DHELMISE) + have;
      // (Without one there is nothing to attack with: worth any two cards.)
      return [125, 70, 40, 15][all] ?? 5;
    }
    case TELEPATHIC:
    case PSYCHIC:
    case LEGACY: {
      const energy = board.inHand(...ENERGY) - board.inHand(name) + have;
      const waiting = board.armed === 0 ? 90 : board.armed === 1 ? 70 : 45;
      return energy === 0 ? waiting + (name === TELEPATHIC ? 3 : 0) : energy === 1 ? 50 : 30;
    }
    case SHUPPET:
    case POLTCHAGEIST:
    case BANETTE:
    case SINISTCHA: {
      const from = EVOLVES_FROM[name];
      const line = from ? board.inPlay(from) > have : false;
      if (name === BANETTE && line && board.count < ANCHOR) return 48;
      const spinning = board.count >= SPIN - 2 && board.inPlay(SINISTCHA) === 0;
      if (name === SINISTCHA && line && spinning) return 30 + Math.min(50, spinWorth(board) / 3);
      if (name === POLTCHAGEIST && spinning && have === 0 && board.inPlay(name) === 0) return 28;
      if (side.bench.length === 0 && !from && have === 0) return 50;
      // (Without Gwynn to feed, it goes to the discard pile before a dead Pokemon ex does.)
      if (board.count < ANCHOR) return board.held(GWYNN) ? 4 : 2;
      return board.count < SPIN ? 8 : 12;
    }
    case DUNSPARCE:
      if (board.inPlay(DUNSPARCE, DUDUNSPARCE, DUDUNSPARCE_EX) + have > 0) return 9;
      return 42 + (board.dry ? 20 : 0) + (board.inHand(DUDUNSPARCE) > 0 ? 10 : 0);
    case DUDUNSPARCE:
      return board.inPlay(DUNSPARCE) > have
        ? 52 + (side.hand.length <= 3 ? 20 : 0) + (board.dry ? 20 : 0)
        : have === 0
          ? 22
          : 7;
    case DUDUNSPARCE_EX:
      if (have > 0 || board.inPlay(DUDUNSPARCE_EX) > 0) return 5;
      if (board.theirEx < 4) return 10;
      return board.inPlay(DUNSPARCE) > 0 ? 75 : 40;
    case CLEFAIRY:
      return have === 0 && board.inPlay(CLEFAIRY) === 0 && board.dragons ? 45 : 3;
    case LATIAS:
      return have === 0 && board.stuck ? 72 : board.inPlay(LATIAS) > 0 ? 3 : 20;
    case URSALUNA:
      return have > 0 || board.inPlay(URSALUNA) > 0 ? 3 : board.taken >= 3 ? 62 : 18;
    case GWYNN:
      return have > 0 ? 25 : board.count < ANCHOR ? 60 : 48;
    case EXPLORER:
      return have > 0 ? 25 : board.count < ANCHOR ? 58 : 42;
    case LILLIES:
      return have > 0 ? 20 : side.hand.length <= 3 ? 58 : 40;
    case BOSS:
      return have > 0 ? 18 : board.count >= ANCHOR ? 46 : 26;
    case PAD:
      return 36;
    case ULTRA_BALL:
      return 34;
    case STRETCHER:
      return side.discard.some((id) => [DHELMISE, PSYCHIC].includes(nameOf(id))) ? 40 : 16;
    case POKEGEAR:
      return mayPlay ? 20 : 12;
    case PRISM:
      return stadiumEffectName(state) === PRISM ? 5 : have > 0 ? 6 : 26;
    default:
      return 10;
  }
}

/** The cards of the hand with what each is worth keeping, a second copy judged after the first. */
function keeping(
  board: Board,
  hand: string[],
  bodyComes = false,
): { id: string; index: number; value: number }[] {
  const seen = new Map<string, number>();
  // (Telepathic Psychic Energy is the Energy to keep while it still brings a Dhelmise.)
  const first = board.inDeck(DHELMISE) > 0 && board.room > 0 ? TELEPATHIC : '';
  const order = hand.map((_, index) => index);
  if (first)
    order.sort((a, b) => Number(nameOf(hand[b]) === first) - Number(nameOf(hand[a]) === first));
  const values: { id: string; index: number; value: number }[] = [];
  for (const index of order) values[index] = keep(hand[index], index);
  return values;

  function keep(id: string, index: number) {
    const name = nameOf(id);
    const key = ENERGY.includes(name) ? PSYCHIC : name;
    const have = seen.get(key) ?? 0;
    seen.set(key, have + 1);
    if (id === BLANK) return { id, index, value: 30 };
    // (`worth` counts the Energy in hand itself.)
    const value = ENERGY.includes(name)
      ? ([90, 55, 30][have] ?? 20)
      : bodyComes && [SHUPPET, POLTCHAGEIST].includes(name)
        ? Math.min(worth(board, name, have), 12)
        : worth(board, name, have);
    return { id, index, value };
  }
}

/** Ultra Ball finds a Basic for an empty Bench: no Hide 'n' Sneak Pokemon has to be kept as the body. */
const ballBringsBody = (board: Board): boolean =>
  board.side.bench.length === 0 && board.inDeck(DHELMISE, DUNSPARCE) > 0;

/** How little the two cheapest cards of the hand are worth (what a discard of 2 costs), without this one. */
function discardCost(board: Board, played?: string): number {
  const hand = board.side.hand.slice();
  if (played) hand.splice(hand.indexOf(played), 1);
  const values = keeping(board, hand, played !== undefined && ballBringsBody(board))
    .map((entry) => entry.value)
    .sort((a, b) => a - b);
  return values.length < 2 ? Infinity : values[0] + values[1];
}

/** What putting this many more Hide 'n' Sneak Pokemon into the discard pile is worth. */
function fillWorth(board: Board, added: number): number {
  let value = 0;
  for (let count = board.count + 1; count <= board.count + added; count += 1)
    value += count < ANCHOR ? 14 : count === ANCHOR ? 35 : count <= SPIN ? 6 : 0;
  return value;
}

/** The hand cards a discard gives up: the least worth keeping. */
function givenUp(state: GameState, me: PlayerId, choice: PendingChoice): number[] {
  const board = new Board({ ...state, pendingChoice: null }, me);
  const values = keeping(
    board,
    board.side.hand,
    choice.handler === 'ultraBallDiscard' && ballBringsBody(board),
  );
  // The Hide 'n' Sneak Pokemon go first when that brings the four discards this turn.
  const now = filling(board);
  const paid = Math.min(now.fodder, choice.max);
  const four =
    now.need > 0 &&
    paid > 0 &&
    board.inPlay(DHELMISE) > 0 &&
    wayToFour({ ...now, need: now.need - paid, fodder: now.fodder - paid }) !== null;
  const score = (index: number) => {
    const option = choice.options[index];
    if (option.kind !== 'hand') return Infinity;
    if (four && sneaks(board.side.hand[option.index])) return -1;
    return values[option.index]?.value ?? 0;
  };
  const picks = choice.options.map((_, index) => index).sort((a, b) => score(a) - score(b));
  // Gwynn takes one or two: the second only when it is worth less than the 3 cards it draws.
  const least = Math.max(choice.min, picks.filter((index) => score(index) < 60).length);
  return picks.slice(0, Math.min(choice.max, least));
}

// ---- the best attack of the turn -----------------------------------------------------------------------------------

interface Turn {
  value: number;
  steps: Action[];
  /** The attack at the end of the steps takes this many Prizes. */
  prizes: number;
  text: string;
}

/** What a Knock Out that loses the game costs. */
const LOSES = 500;

/** What it costs to leave this Pokemon in front for their turn. */
function exposure(root: Root, state: GameState, pokemon: PokemonInPlay): number {
  const prizes = prizeValue(state, pokemon);
  const key = `${pokemon.card.id}|${pokemon.damageCounters}|${pokemon.energyCards.length}`;
  let threat = root.threats.get(key);
  if (threat === undefined) {
    threat = threatNextTurn(state, root.me, pokemon);
    root.threats.set(key, threat);
  }
  const left = state.players[other(root.me)].prizes.length;
  const hp = remainingHp(pokemon, state);
  // (They may find more than is on the board: a Pokemon ex in front is never quite safe.)
  if (threat < hp) {
    const share = 0.5 * (0.4 + (0.6 * threat) / hp);
    return prizes > 1 ? (prizes >= left ? 100 : 22 * prizes) * share : 0;
  }
  // (Their last Prizes, or the only Pokemon in play.)
  if (prizes >= left || state.players[root.me].bench.length === 0) return LOSES;
  const count = state.players[root.me].discard.filter(sneaks).length;
  const filled = count < ANCHOR && sneaks(pokemon.card.id) ? 12 : 0;
  return 22 * prizes + 12 * pokemon.energyCards.length - filled;
}

interface Root {
  me: PlayerId;
  threats: Map<string, number>;
  nodes: number;
  limit: number;
}

/** The best attack from this position with the turn's Energy, a retreat and Boss's Orders. */
function attackNow(root: Root, state: GameState): Turn {
  const { me } = root;
  const side = state.players[me];
  const foe = state.players[other(me)];
  let best: Turn = { value: -Infinity, steps: [], prizes: 0, text: 'no attack' };
  const consider = (turn: Turn) => {
    if (turn.value > best.value) best = turn;
  };
  if (!side.active || !foe.active) return best;
  const canHit = state.turnNumber > 1;
  const boss =
    canHit && !state.turnFlags.supporterPlayed
      ? side.hand.find((id) => nameOf(id) === BOSS && canPlayTrainer(state, me, id))
      : undefined;
  const energies = state.turnFlags.energyAttached
    ? []
    : [
        ...new Map(
          side.hand.filter((id) => ENERGY.includes(nameOf(id))).map((id) => [nameOf(id), id]),
        ).values(),
      ];
  const spots: Spot[] = ['active', ...side.bench.map((_, index) => index)];
  for (const spot of spots) {
    let from = state;
    const before: Action[] = [];
    let cost = 0;
    if (spot !== 'active') {
      if (retreatUnavailableReason(state, me, spot) !== null) continue;
      const pay = retreatCostOf(state, me, side.active).cost;
      const retreat: Action = {
        type: 'Retreat',
        player: me,
        benchIndex: spot,
        ...(pay > 0 ? { discardEnergy: cheapest(side.active, pay) } : {}),
      };
      from = applyAction(state, retreat);
      if (from === state || from.phase !== 'main') continue;
      before.push(retreat);
      cost += 18 * pay + 1;
    }
    const front = from.players[me].active!;
    const danger = exposure(root, from, front);
    // Not attacking: only who is left in front counts.
    consider({ value: -danger - cost - 4, steps: before, prizes: 0, text: 'no attack' });
    if (!canHit) continue;
    const powered: { state: GameState; attach: Action | null; cost: number }[] = [];
    if (usableAttacks(from, me, false).length > 0)
      powered.push({ state: from, attach: null, cost: 0 });
    // (More Energy only for an attack that lacks it.)
    if ((front.card.attacks ?? []).length > 1 || powered.length === 0)
      for (const cardId of energies) {
        if (!canAttachEnergy(state, me, cardId, spot)) continue;
        const active = { ...front, energyCards: [...front.energyCards, cardId] };
        const armed = {
          ...from,
          players: { ...from.players, [me]: { ...from.players[me], active } },
        };
        if (usableAttacks(armed, me, false).length === 0) continue;
        powered.push({
          state: armed,
          attach: { type: 'AttachEnergy', player: me, cardId, target: spot },
          cost: energyCost(state, me, cardId, front),
        });
      }
    for (const { state: at, attach, cost: spent } of powered)
      for (const entry of usableAttacks(at, me, false)) {
        const steps = (gust: Action | null): Action[] => [
          ...(attach ? [attach] : []),
          ...(gust ? [gust] : []),
          ...before,
          {
            type: 'Attack',
            player: me,
            attackIndex: entry.index,
            benchSource: entry.benchSource,
          } as Action,
        ];
        const extra =
          entry.attack.name === 'Puppet Pull'
            ? 14
            : /can't attack/.test(entry.attack.text ?? '')
              ? -10
              : 0;
        const rest = extra - danger - cost - spent;
        if (entry.attack.damage === 0 && !entry.attack.damageSuffix) {
          const hit = spread(at, me, entry.index);
          consider({
            value: hit.value + rest,
            prizes: hit.prizes,
            steps: steps(null),
            text: `${entry.attack.name} ${hit.prizes}P`,
          });
          continue;
        }
        const targets: Spot[] = ['active', ...(boss ? foe.bench.map((_, index) => index) : [])];
        for (const target of targets) {
          const victim = target === 'active' ? foe.active : foe.bench[target];
          const damage = estimateAttackDamage(at, me, entry, target);
          const hp = remainingHp(victim, at);
          const prizes = damage >= hp ? prizeValue(at, victim) : 0;
          const wins =
            prizes >= side.prizes.length ||
            (prizes > 0 && foe.bench.length === 0 && target === 'active');
          consider({
            value:
              (wins ? 10000 : 0) +
              (prizes > 0
                ? 100 * prizes + 6 * victim.energyCards.length
                : (50 * prizeValue(at, victim) * damage) / hp) +
              rest -
              (target === 'active' ? 0 : prizes > 0 ? 12 : 45),
            prizes,
            steps: steps(
              target === 'active' ? null : { type: 'UseTrainer', player: me, cardId: boss! },
            ),
            text: `${entry.attack.name} on ${victim.card.name} ${damage}/${hp}`,
          });
        }
      }
  }
  return best;
}

/** What this Energy on this Pokemon gives up: Telepathic's search on a Pokemon it doesn't work for. */
function energyCost(state: GameState, me: PlayerId, cardId: string, onto: PokemonInPlay): number {
  const name = nameOf(cardId);
  // Seven Energy in the deck: one on a Pokemon that only scratches is one attack of Dhelmise's less.
  const wasted = [DHELMISE, BANETTE, URSALUNA, DUDUNSPARCE_EX].includes(onto.card.name) ? 0 : 14;
  if (name === TELEPATHIC) {
    const side = state.players[me];
    const finds =
      onto.card.type === 'Psychic' &&
      side.bench.length < side.benchLimit &&
      side.deck.some((id) => nameOf(id) === DHELMISE);
    return finds ? 0 : 5 + wasted;
  }
  if (name === LEGACY) return onto.card.name === DHELMISE ? 1 : 4 + wasted;
  return 2 + wasted;
}

const cheapest = (pokemon: PokemonInPlay, cost: number): number[] =>
  pokemon.energyCards
    .map((id, index) => ({ index, keep: nameOf(id) === LEGACY ? 1 : 0 }))
    .sort((a, b) => a.keep - b.keep)
    .slice(0, cost)
    .map((entry) => entry.index);

/** An attack that only places damage counters, played out. */
function spread(state: GameState, me: PlayerId, attackIndex: number) {
  const them = other(me);
  const before = state.players[them];
  const next = applyAction(state, { type: 'Attack', player: me, attackIndex });
  if (next === state) return { value: 0, prizes: 0 };
  const prizes = state.players[me].prizes.length - next.players[me].prizes.length;
  if (next.winner === me) return { value: 10000, prizes };
  let value = 100 * prizes;
  const left = new Map(
    [next.players[them].active, ...next.players[them].bench].flatMap((p) =>
      p ? [[p.instanceId, p] as const] : [],
    ),
  );
  for (const foe of [before.active, ...before.bench]) {
    const now = foe && left.get(foe.instanceId);
    if (!foe || !now) continue;
    const hp = remainingHp(foe, state);
    const after = remainingHp(now, next);
    const dealt = hp - after;
    if (dealt <= 0) continue;
    const pays = prizeValue(state, foe);
    value += (24 * pays * dealt) / hp;
    if (hp > 170 && after <= 170) value += 22 * pays;
  }
  return { value, prizes };
}

/** The same position reached in another order is tried once. */
const keyOf = (state: GameState, me: PlayerId): string => {
  const side = state.players[me];
  const mon = (p: PokemonInPlay | null) =>
    p ? `${p.card.id}:${p.energyCards.join('+')}:${p.damageCounters}` : '-';
  return [
    side.hand.slice().sort().join(','),
    mon(side.active),
    side.bench.map(mon).sort().join('/'),
    side.discard.filter(sneaks).length,
    JSON.stringify(state.turnFlags),
    state.stadium,
  ].join('|');
};

/** The position with blanks for the cards that weren't in this hand before. */
function unseen(before: string[], state: GameState, me: PlayerId): GameState {
  const next = cloneState(state);
  const known = before.slice();
  next.players[me].hand = next.players[me].hand.map((id) => {
    const at = known.indexOf(id);
    if (at < 0) return BLANK;
    known.splice(at, 1);
    return id;
  });
  return next;
}

/** What a move leads to once its own questions are answered; cards drawn by it are blanks. */
function settle(root: Root, state: GameState, action: Action, find?: string[]): GameState | null {
  const { me } = root;
  const handBefore = state.players[me].hand;
  let next = applyAction(state, action);
  if (next === state) return null;
  for (let guard = 0; guard < 4 && (next.pendingChoice || next.pendingSearch); guard += 1) {
    const at = next;
    if (next.pendingChoice) {
      const choice = next.pendingChoice;
      if (choice.player !== me) return null;
      const picks = ['ultraBallDiscard', 'gwynnDiscard', 'prismTower'].includes(choice.handler)
        ? givenUp(next, me, choice)
        : find
          ? choice.options.flatMap((option, index) =>
              option.kind === 'discard' && nameOf(option.cardId) === find[0] ? [index] : [],
            )
          : [];
      if (picks.length < choice.min) return null;
      next = applyAction(next, {
        type: 'ResolveChoice',
        player: me,
        picks: picks.slice(0, choice.max),
      });
    } else {
      const search = next.pendingSearch!;
      const picks: number[] = [];
      for (const name of find ?? []) {
        const found = searchChoices(next, search).find(
          (c) => c.valid && nameOf(c.cardId) === name && !picks.includes(c.index),
        );
        if (found) picks.push(found.index);
      }
      if (picks.length < search.min || (find?.length && picks.length === 0)) return null;
      next = applyAction(next, { type: 'ResolveSearch', player: me, picks });
    }
    if (next === at) return null;
  }
  if (next.pendingChoice || next.pendingSearch || next.pendingAttach || next.phase !== 'main')
    return null;
  // Cards drawn are not known: blanks in their place.
  const drew =
    action.type === 'UseStadium' ||
    action.type === 'UseAbility' ||
    (action.type === 'UseTrainer' && nameOf(action.cardId) === GWYNN);
  if (drew) next = unseen(handBefore, next, me);
  return next;
}

/** Moves with a known result that can lead to a better attack this turn, with what each costs. */
function enablers(
  root: Root,
  state: GameState,
): { next: GameState; steps: Action[]; cost: number }[] {
  const { me } = root;
  const board = new Board(state, me);
  const { side } = board;
  const found: { next: GameState; steps: Action[]; cost: number }[] = [];
  const add = (action: Action, cost: number, find?: string[]) => {
    const next = settle(root, state, action, find);
    if (next) found.push({ next, steps: [action], cost });
  };
  const left = board.theirs.prizes.length;
  const exposed = (name: string) =>
    [CLEFAIRY, LATIAS, URSALUNA].includes(name) ? (left === 2 ? 60 : left === 1 ? 0 : 20) : 0;
  const lineup = [LATIAS, URSALUNA, ...(board.dragons ? [CLEFAIRY] : [])].filter(
    (name) => board.inPlay(name) === 0,
  );
  const distinct = [...new Map(side.hand.map((id) => [nameOf(id), id])).values()];
  const wanted = [DHELMISE, ...lineup];
  for (const cardId of distinct) {
    const name = nameOf(cardId);
    const card = CARD_DB[cardId];
    if (isBasicPokemon(card)) {
      if (
        (wanted.includes(name) || side.bench.length === 0) &&
        canPlayBasicToBench(state, me, cardId)
      )
        add({ type: 'PlayBasicToBench', player: me, cardId }, 1 + exposed(name));
      continue;
    }
    if (card.supertype === 'Pokemon') {
      const done = new Set<string>();
      for (const { pokemon, spot } of board.mine) {
        const key = `${pokemon.energyCards.length}|${spot === 'active'}`;
        if (done.has(key) || !canEvolve(state, me, cardId, spot)) continue;
        done.add(key);
        add({ type: 'Evolve', player: me, cardId, target: spot }, name === DUDUNSPARCE_EX ? 14 : 2);
      }
      continue;
    }
    const evolutions = [BANETTE, SINISTCHA, DUDUNSPARCE_EX].filter((evolution) =>
      board.mine.some(({ spot }) => {
        const id = side.deck.find((c) => nameOf(c) === evolution);
        return !!id && canEvolve(withCard(state, me, id), me, id, spot);
      }),
    );
    if (name === ULTRA_BALL && canPlayTrainer(state, me, cardId)) {
      for (const target of [
        ...wanted.filter((n) => !board.held(n)),
        ...evolutions.filter((n) => !board.held(n)),
      ])
        if (board.inDeck(target) > 0) add({ type: 'UseTrainer', player: me, cardId }, 6, [target]);
    } else if (name === PAD && canPlayTrainer(state, me, cardId)) {
      for (const target of [DHELMISE, ...evolutions])
        if (target !== DUDUNSPARCE_EX && !board.held(target) && board.inDeck(target) > 0)
          add({ type: 'UseTrainer', player: me, cardId }, 3, [target]);
    } else if (name === STRETCHER && canPlayTrainer(state, me, cardId)) {
      for (const target of [
        DHELMISE,
        PSYCHIC,
        ...lineup,
        ...[BANETTE, SINISTCHA].filter((n) => board.inPlay(EVOLVES_FROM[n]!) > 0),
      ])
        if (!board.held(target) && side.discard.some((id) => nameOf(id) === target))
          add({ type: 'UseTrainer', player: me, cardId }, 8, [target]);
    } else if (name === GWYNN && canPlayTrainer(state, me, cardId)) {
      if (board.count < SPIN) add({ type: 'UseTrainer', player: me, cardId }, 0);
    } else if (name === PRISM && canPlayTrainer(state, me, cardId)) {
      add({ type: 'UseTrainer', player: me, cardId }, 2);
    } else if (name === TELEPATHIC && !state.turnFlags.energyAttached && board.room > 0) {
      const done = new Set<string>();
      for (const { pokemon, spot } of board.mine) {
        const key = `${pokemon.card.name}|${spot === 'active'}`;
        if (pokemon.card.type !== 'Psychic' || pokemon.energyCards.length > 0 || done.has(key))
          continue;
        done.add(key);
        for (const target of wanted.filter((n) => n !== URSALUNA))
          if (board.inDeck(target) > 0)
            add({ type: 'AttachEnergy', player: me, cardId, target: spot }, 1 + exposed(target), [
              target,
            ]);
      }
    }
  }
  // Run Away Draw takes a stuck Dudunsparce out of the Active Spot.
  if (
    side.active?.card.name === DUDUNSPARCE &&
    side.bench.length > 0 &&
    side.deck.length >= 4 &&
    abilityUnavailableReason(state, me, 'active', 0) === null
  ) {
    const ability: Action = { type: 'UseAbility', player: me, target: 'active', abilityIndex: 0 };
    const left = applyAction(state, ability);
    if (left !== state && left.phase === 'promotion')
      side.bench.forEach((_, benchIndex) => {
        const promote: Action = { type: 'Promote', player: me, benchIndex };
        const next = applyAction(left, promote);
        if (next !== left && next.phase === 'main')
          found.push({ next: unseen(side.hand, next, me), steps: [ability, promote], cost: 0 });
      });
  }
  if (
    stadiumEffectName(state) === PRISM &&
    stadiumEffectUnavailableReason(state, me) === null &&
    board.count < SPIN &&
    side.hand.filter(sneaks).length > 0
  )
    add({ type: 'UseStadium', player: me }, 0);
  return found;
}

const withCard = (state: GameState, me: PlayerId, id: string): GameState => ({
  ...state,
  players: {
    ...state.players,
    [me]: { ...state.players[me], hand: [...state.players[me].hand, id] },
  },
});

/**
 * Latias ex frees the retreat, so the turn's Energy stays on a Benched Dhelmise: the next attacker is ready. (Worth what
 * `exposure` counts for an Energy lost. Without it, Telepathic Psychic Energy paid a stuck Active's retreat instead of
 * finding her: puzzle `dh-latias-keeps-the-energy`. Only for that: when the attack is there anyway, `spareEnergy` attaches
 * after the draws, and counting it here made it go before Gwynn.)
 */
function energyKept(before: GameState, next: GameState, me: PlayerId, turn: Turn): number {
  if (turn.steps[turn.steps.length - 1]?.type !== 'Attack') return 0;
  if (before.turnFlags.energyAttached || !next.turnFlags.energyAttached) return 0;
  const latias = (state: GameState) => state.players[me].bench.some((p) => p.card.name === LATIAS);
  if (latias(before) || !latias(next)) return 0;
  const retreat = turn.steps.find((step) => step.type === 'Retreat');
  if (retreat?.type !== 'Retreat') return 0;
  const had = new Map(
    before.players[me].bench.map((p) => [p.instanceId, p.energyCards.length] as const),
  );
  return next.players[me].bench.some(
    (p, index) =>
      index !== retreat.benchIndex &&
      p.card.name === DHELMISE &&
      p.energyCards.length > (had.get(p.instanceId) ?? 0),
  )
    ? 12
    : 0;
}

/** The best attack the turn can come to, over what is known: a search over `enablers`, breadth first. */
function bestTurn(
  state: GameState,
  me: PlayerId,
  limit: number,
  threats = new Map<string, number>(),
) {
  const root: Root = { me, threats, nodes: 0, limit: inRollout() ? Math.ceil(limit / 3) : limit };
  let best = attackNow(root, state);
  const seen = new Set([keyOf(state, me)]);
  let level: { state: GameState; steps: Action[]; cost: number }[] = [
    { state, steps: [], cost: 0 },
  ];
  for (let depth = 0; depth < 5 && level.length > 0; depth += 1) {
    const reached: typeof level & { value?: number }[] = [];
    for (const node of level) {
      if (root.nodes >= root.limit) break;
      for (const { next, steps, cost } of enablers(root, node.state)) {
        const key = keyOf(next, me);
        if (seen.has(key)) continue;
        seen.add(key);
        root.nodes += 1;
        const at = { state: next, steps: [...node.steps, ...steps], cost: node.cost + cost };
        const turn = attackNow(root, next);
        const value = turn.value - at.cost + energyKept(state, next, me, turn);
        if (value > best.value + 0.5)
          best = { ...turn, value, steps: [...at.steps, ...turn.steps] };
        reached.push(at);
        if (root.nodes >= root.limit) break;
      }
    }
    level = reached;
  }
  return best;
}

// ---- the turn ------------------------------------------------------------------------------------------------------

const LIMIT = 60;

/** The Basics this board wants on the Bench now, best first. */
function benchWant(board: Board, name: string, bare = board.side.bench.length === 0): number {
  switch (name) {
    case DHELMISE:
      return board.inPlay(DHELMISE) < 3 ? 90 - 15 * board.inPlay(DHELMISE) : 0;
    case DUNSPARCE:
      return board.inPlay(DUNSPARCE, DUDUNSPARCE) < 2 && board.room >= 2 ? 50 : bare ? 40 : 0;
    case SHUPPET:
      // (The owner: never early, unless there is no other play. It belongs in the discard pile.)
      return bare ? 45 : 0;
    case POLTCHAGEIST: {
      if (bare) return 46;
      const ready = board.count >= ANCHOR && board.inPlay(POLTCHAGEIST, SINISTCHA) === 0;
      return ready && board.room >= 2 && board.inHand(SINISTCHA) + board.inDeck(SINISTCHA) > 0
        ? 34
        : 0;
    }
    case LATIAS:
      return board.stuck && board.theirs.prizes.length > 2 ? 60 : bare ? 1 : 0;
    case URSALUNA:
      return bare ? 5 : 0;
    default:
      return bare ? 1 : 0;
  }
}

/** Which Supporter helps most when none is needed for the attack. */
function supporterScore(board: Board, name: string): number {
  const { side } = board;
  const hand = side.hand.length - 1;
  const short = board.count < ANCHOR;
  // Lillie's Determination shuffles the hand back first, so it never runs the deck out.
  if (name === LILLIES ? side.deck.length + hand < 11 : !board.mayDraw && !board.lost) return 0;
  switch (name) {
    case GWYNN: {
      const plain = keeping(board, side.hand).filter(
        ({ id }) => CARD_DB[id].supertype === 'Pokemon' && !CARD_DB[id].tags?.includes('ex'),
      );
      const cheap = plain.filter(({ value }) => value < 60);
      const count = Math.min(2, cheap.length);
      if (count === 0 || side.deck.length < 3 * count + (board.lost ? 0 : 4)) return 0;
      const filled = Math.min(2, cheap.filter(({ id }) => sneaks(id)).length);
      return 30 * count + (short ? 18 : 6) * filled;
    }
    case EXPLORER:
      // (They win next turn: a small deck no longer matters.)
      if (side.deck.length < 14 && !(board.lost && side.deck.length > 6)) return 0;
      return 44 + (short ? 22 : 0);
    case LILLIES: {
      const draws = side.prizes.length === 6 ? 8 : 6;
      // (Supporters go one a turn, so a hand full of them is worth little.)
      const kept = keeping(board, side.hand)
        .filter(({ id }) => nameOf(id) !== LILLIES)
        .reduce(
          (sum, { id, value }) =>
            sum + (CARD_DB[id].subtypes?.includes('Supporter') ? 4 : Math.max(0, value - 20)),
          0,
        );
      const alone = side.bench.length === 0 && !side.hand.some((id) => isBasicPokemon(CARD_DB[id]));
      const score = 11 * draws - 0.4 * kept - (hand > draws ? 10 : 0);
      return Math.max(score, side.deck.length + hand > 12 ? 18 : 0) + (alone ? 60 : 0);
    }
    default:
      return 0;
  }
}

function supporter(board: Board): { id: string; name: string; score: number } | null {
  if (board.state.turnFlags.supporterPlayed) return null;
  const [best] = [...new Set(board.side.hand)]
    .filter(
      (id) =>
        CARD_DB[id].subtypes?.includes('Supporter') && canPlayTrainer(board.state, board.me, id),
    )
    .map((id) => ({ id, name: nameOf(id), score: supporterScore(board, nameOf(id)) }))
    .sort((a, b) => b.score - a.score);
  return best && best.score > 15 ? best : null;
}

/** The Supporter of the turn is Lillie's Determination: what is still in hand then is shuffled away. */
const shuffleComes = (board: Board): boolean => supporter(board)?.name === LILLIES;

const evolvesNow = (board: Board, name: string): boolean => {
  const { state, me } = board;
  const id = [...board.side.hand, ...board.side.deck].find((card) => nameOf(card) === name);
  return !!id && board.mine.some(({ spot }) => canEvolve(withCard(state, me, id), me, id, spot));
};

/** A card found now is played this turn, before a shuffle. */
function playedNow(board: Board, name: string): boolean {
  if (ENERGY.includes(name))
    return !board.state.turnFlags.energyAttached && board.inHand(...ENERGY) === 0;
  if ([BANETTE, SINISTCHA].includes(name))
    return (
      (name === BANETTE ? board.count < ANCHOR : board.count >= SPIN) && evolvesNow(board, name)
    );
  if ([DUDUNSPARCE, DUDUNSPARCE_EX].includes(name)) return evolvesNow(board, name);
  return board.room > 0 && benchWant(board, name) > 0;
}

/** `worth` for a card a search finds, `have` of it in hand: less for one with no use from there. */
function findWorth(board: Board, name: string, have: number): number {
  const value = worth(board, name, have);
  if (board.held(GWYNN) && name === DUDUNSPARCE && !evolvesNow(board, name)) {
    // Gwynn would discard it at once.
    const best = supporter(board)?.name;
    const others = board.side.hand.filter(sneaks).length;
    if ((best === GWYNN || (!best && gwynnWith(board))) && others < 2) return Math.min(value, 12);
  }
  return !playedNow(board, name) && shuffleComes(board) ? Math.min(value, 12) : value;
}

/** The most wanted card a search could take from these. */
function mostWanted(board: Board, ids: string[]): { name: string; value: number } | null {
  const [best] = [...new Set(ids.map(nameOf))]
    .map((name) => ({ name, value: findWorth(board, name, board.inHand(name)) }))
    .sort((a, b) => b.value - a.value);
  return best ?? null;
}

/** What a turn can fill the discard pile with: counts of cards in hand, and what may still be used. */
interface Filling {
  /** Hide 'n' Sneak Pokemon still wanted in the discard pile. */
  need: number;
  /** Those in hand. */
  fodder: number;
  /** Other cards a discard may take. */
  junk: number;
  pads: number;
  balls: number;
  tower: boolean;
  gwynn: boolean;
}

/** Gwynn can be played this turn, if need be once a search has found her a Pokemon to discard. */
function gwynnWith(board: Board): boolean {
  const { state, me, side } = board;
  const gwynn = board.held(GWYNN);
  if (!gwynn) return false;
  if (canPlayTrainer(state, me, gwynn)) return true;
  const found = side.deck.find(sneaks);
  return !!found && canPlayTrainer(withCard(state, me, found), me, gwynn);
}

function filling(board: Board): Filling {
  const { state, me, side } = board;
  const plays = (name: string): number => {
    const id = board.held(name);
    return id && canPlayTrainer(state, me, id) ? board.inHand(name) : 0;
  };
  const gwynn = gwynnWith(board) && side.deck.length >= 10;
  return {
    need: ANCHOR - board.count,
    fodder: side.hand.filter(sneaks).length,
    junk: keeping(board, side.hand).filter(
      ({ id, value }) =>
        !sneaks(id) &&
        ![PAD, ULTRA_BALL].includes(nameOf(id)) &&
        !(gwynn && nameOf(id) === GWYNN) &&
        value < 60,
    ).length,
    pads: plays(PAD),
    balls: plays(ULTRA_BALL),
    tower:
      stadiumEffectName(state) === PRISM &&
      stadiumEffectUnavailableReason(state, me) === null &&
      side.deck.length > 6,
    gwynn,
  };
}

/**
 * The first card of the shortest way to four Hide 'n' Sneak Pokemon in the discard pile this turn, from the cards in hand
 * alone; '' when they are there, null when they can't be. Cards that draw come first among equals.
 */
function wayToFour(start: Filling): string | null {
  if (start.need <= 0) return '';
  let level: { at: Filling; first: string }[] = [{ at: start, first: '' }];
  while (level.length > 0) {
    const following: typeof level = [];
    for (const { at, first } of level) {
      const go = (name: string, change: Partial<Filling>) =>
        following.push({ at: { ...at, ...change }, first: first || name });
      const two = Math.min(2, at.fodder);
      const paid = { need: at.need - two, fodder: at.fodder - two, junk: at.junk - (2 - two) };
      if (at.gwynn && two > 0) go(GWYNN, { ...paid, junk: at.junk, gwynn: false });
      if (at.tower && two > 0 && paid.junk >= 0) go(PRISM, { ...paid, tower: false });
      if (at.balls > 0 && paid.junk >= 0)
        go(ULTRA_BALL, { ...paid, fodder: paid.fodder + 1, balls: at.balls - 1 });
      if (at.pads > 0) go(PAD, { fodder: at.fodder + 1, pads: at.pads - 1 });
    }
    const done = following.find(({ at }) => at.need <= 0);
    if (done) return done.first;
    level = following;
  }
  return null;
}

/** Moves that build the board or draw, in order; the first that leaves the turn's attack as good is made. */
function* developments(board: Board, plan: Turn): Generator<{ rule: string; action: Action }> {
  const { state, me, side } = board;
  const move = (rule: string, action: Action) => ({ rule, action });
  const play = (cardId: string): Action => ({ type: 'UseTrainer', player: me, cardId });

  // Draw first: Run Away Draw.
  const dud = board.held(DUDUNSPARCE);
  if (dud && board.mayDraw)
    for (const { spot } of board.mine)
      if (canEvolve(state, me, dud, spot))
        yield move('evolve to draw', { type: 'Evolve', player: me, cardId: dud, target: spot });
  if (side.deck.length > 6 || (board.lost && side.deck.length > 2))
    for (const { pokemon, spot } of board.mine) {
      if (pokemon.card.name !== DUDUNSPARCE || side.bench.length === 0) continue;
      if (abilityUnavailableReason(state, me, spot, 0) === null)
        yield move('Run Away Draw', {
          type: 'UseAbility',
          player: me,
          target: spot,
          abilityIndex: 0,
        });
    }

  const basics = [...new Set(side.hand)]
    .filter((id) => isBasicPokemon(CARD_DB[id]) && canPlayBasicToBench(state, me, id))
    .map((id) => ({ id, want: benchWant(board, nameOf(id)) }))
    .filter((entry) => entry.want > 0)
    .sort((a, b) => b.want - a.want);
  // Gwynn needs a Pokemon to discard: with no Energy for an attacker, her last one isn't benched first.
  const gwynnNeeds = (id: string): boolean => {
    if (state.turnFlags.supporterPlayed || side.bench.length === 0 || !board.held(GWYNN))
      return false;
    if (board.armed > 0 || board.inHand(...ENERGY) > 0 || side.deck.length < 7) return false;
    if (board.inPlay(DHELMISE) === 0) return false;
    const plain = keeping(board, side.hand).filter(
      (entry) =>
        CARD_DB[entry.id].supertype === 'Pokemon' &&
        !CARD_DB[entry.id].tags?.includes('ex') &&
        entry.value < 60,
    );
    return plain.length === 1 && plain[0].id === id;
  };
  // (One that would only be a body for an empty Bench waits for the turn's draws.)
  for (const { id, want } of basics)
    if (want >= 30 && want !== 45 && want !== 46 && want !== 40 && !gwynnNeeds(id))
      yield move('bench', { type: 'PlayBasicToBench', player: me, cardId: id });

  // A Stadium of theirs goes, and Prism Tower pays with Hide 'n' Sneak Pokemon.
  const tower = board.held(PRISM);
  if (tower && canPlayTrainer(state, me, tower) && stadiumEffectName(state) !== PRISM)
    yield move('Prism Tower', play(tower));

  // (Boss's Orders for the attack is the turn's Supporter: nothing is shuffled away.)
  const gusts = plan.steps.some(
    (step) => step.type === 'UseTrainer' && nameOf(step.cardId) === BOSS,
  );
  const drawer = supporter(board);
  const best = gusts && drawer?.name === LILLIES ? null : drawer;
  const fodder = side.hand.filter(sneaks).length;
  const short = board.count < ANCHOR;

  // (The owner: the first four discards come first.)
  const way = board.inPlay(DHELMISE) > 0 ? wayToFour(filling(board)) : null;
  if (way === PRISM)
    yield move('Prism Tower: toward four discards', { type: 'UseStadium', player: me });
  else if (way) yield move(`${way}: toward four discards`, play(board.held(way)!));

  // Gwynn has nothing to discard and no other Supporter does as well: a search feeds her.
  const gwynnWaits =
    fodder === 0 &&
    (!best || (best.name !== GWYNN && best.score < 50)) &&
    side.deck.length >= 10 &&
    gwynnWith(board);
  const pad = board.held(PAD);
  if (pad && canPlayTrainer(state, me, pad)) {
    const plain = side.deck.filter(
      (id) => CARD_DB[id].supertype === 'Pokemon' && (CARD_DB[id].prizeValue ?? 1) === 1,
    );
    const want = mostWanted(board, plain);
    const feeds = short && fodder < 2 && (best?.name === GWYNN || gwynnWaits);
    if (feeds || (want && want.value >= 40)) yield move('Poké Pad', play(pad));
  }
  const ball = board.held(ULTRA_BALL);
  // (Gwynn draws 3 for each Pokemon she discards, so she takes them first and Ultra Ball pays with what comes.)
  const gwynnFirst = best?.name === GWYNN && fodder > 0 && fodder < 4;
  if (ball && canPlayTrainer(state, me, ball) && !gwynnFirst) {
    const want = mostWanted(
      board,
      side.deck.filter((id) => CARD_DB[id].supertype === 'Pokemon'),
    );
    const cost = discardCost(board, ball);
    const fills = fillWorth(board, Math.min(2, fodder));
    // (With no Supporter to play, it is the way out of a bad hand.)
    const spare = best && best.score >= 50 ? 40 : 15;
    const value = Math.max(want?.value ?? 0, short && gwynnWaits ? 62 : 0);
    if (want && value + fills > cost + spare) yield move('Ultra Ball', play(ball));
  }
  const stretcher = board.held(STRETCHER);
  if (stretcher && canPlayTrainer(state, me, stretcher)) {
    const want = recovery(board);
    if (want && want.value >= 65) yield move('Night Stretcher', play(stretcher));
  }

  // The Supporter; Gwynn's discards go to her rather than to Prism Tower when there are only two.
  const tolls =
    stadiumEffectName(state) === PRISM &&
    stadiumEffectUnavailableReason(state, me) === null &&
    side.deck.length > 6;
  const toll = discardCost(board);
  const limit = short ? 34 : board.count < SPIN ? 26 : 18;
  if (tolls && toll <= limit && !(best?.name === GWYNN && fodder < 4))
    yield move('Prism Tower: discard 2, draw 1', { type: 'UseStadium', player: me });
  if (!state.turnFlags.supporterPlayed && (!best || best.score < 50) && state.turnNumber > 1) {
    const gear = board.held(POKEGEAR);
    if (gear && canPlayTrainer(state, me, gear)) yield move('Pokégear', play(gear));
  }
  // The turn's Energy goes on before Lillie's Determination shuffles it away.
  if (best && best.name === LILLIES) {
    const attach = spareEnergy(board);
    if (attach) yield move('Energy before the shuffle', attach);
    if (tolls && toll <= limit + 20)
      yield move('Prism Tower before the shuffle', { type: 'UseStadium', player: me });
  }
  if (best) yield move(best.name, play(best.id));

  for (const evolution of [BANETTE, SINISTCHA]) {
    const cardId = board.held(evolution);
    if (!cardId || (evolution === BANETTE ? board.count >= ANCHOR : board.count < SPIN)) continue;
    for (const { spot } of board.mine)
      if (canEvolve(state, me, cardId, spot))
        yield move('evolve', { type: 'Evolve', player: me, cardId, target: spot });
  }
  const attach = spareEnergy(board);
  if (attach) yield move('Energy for the next attacker', attach);
  // (The turn already brings a one-Prize body for the empty Bench: no Pokemon ex goes down in its place.)
  const bodyPlanned =
    side.bench.length === 0 &&
    plan.steps.some(
      (step) => step.type === 'PlayBasicToBench' && (CARD_DB[step.cardId].prizeValue ?? 1) === 1,
    );
  for (const { id } of basics)
    if (!bodyPlanned || (CARD_DB[id].prizeValue ?? 1) === 1)
      yield move('bench', { type: 'PlayBasicToBench', player: me, cardId: id });
}

/** What Night Stretcher would take back: never a Hide 'n' Sneak Pokemon the attacks still count on. */
function recovery(board: Board): { id: string; value: number } | null {
  const [best] = [...new Set(board.side.discard)]
    .filter(
      (id) =>
        (CARD_DB[id].supertype === 'Pokemon' || nameOf(id) === PSYCHIC) &&
        !(sneaks(id) && (board.count <= ANCHOR || board.count === SPIN)),
    )
    .map((id) => ({ id, value: findWorth(board, nameOf(id), board.inHand(nameOf(id))) }))
    .sort((a, b) => b.value - a.value);
  return best ?? null;
}

/** The turn's Energy when this turn's attack doesn't need it: the Dhelmise that attacks next. */
function spareEnergy(board: Board): Action | null {
  const { state, me, side } = board;
  if (state.turnFlags.energyAttached) return null;
  const ids = [...new Set(side.hand.filter((id) => ENERGY.includes(nameOf(id))))];
  const options = ids.flatMap((cardId) =>
    board.mine.flatMap(({ pokemon, spot }) => {
      if (!canAttachEnergy(state, me, cardId, spot) || hasEnergyToAttack(state, pokemon)) return [];
      const name = pokemon.card.name;
      const base =
        name === DHELMISE
          ? 60
          : name === BANETTE && board.count < ANCHOR
            ? 40
            : name === SHUPPET && board.count < ANCHOR
              ? 25
              : name === SINISTCHA && board.count >= SPIN
                ? 30
                : name === URSALUNA && board.taken >= 2
                  ? 28
                  : name === DUDUNSPARCE_EX && board.theirEx >= 3
                    ? 35
                    : 0;
      const finds =
        nameOf(cardId) === TELEPATHIC &&
        pokemon.card.type === 'Psychic' &&
        board.room > 0 &&
        board.inDeck(DHELMISE) > 0;
      // (A first Dhelmise is worth an Energy on whatever Psychic Pokemon stands there.)
      const fetches = finds ? (board.inPlay(DHELMISE) === 0 ? 45 : 8) : 0;
      const keeps = nameOf(cardId) === LEGACY ? -6 : 0;
      // (Of two alike, the one that lasts longer.)
      const hurt = pokemon.damageCounters > 0 ? -3 : 0;
      return [{ cardId, spot, score: base + fetches + keeps + (base > 0 ? hurt : 0) }];
    }),
  );
  const [best] = options.sort((a, b) => b.score - a.score);
  if (!best || best.score < 25) return null;
  return { type: 'AttachEnergy', player: me, cardId: best.cardId, target: best.spot };
}

/** The position after a development, with what it draws unseen; null when it can't be read. */
function developed(root: Root, state: GameState, action: Action): GameState | null {
  const { me } = root;
  if (action.type === 'UseTrainer') {
    const name = nameOf(action.cardId);
    const card = CARD_DB[action.cardId];
    if (card.subtypes?.includes('Supporter')) {
      const next = cloneState(state);
      const side = next.players[me];
      side.hand.splice(side.hand.indexOf(action.cardId), 1);
      next.turnFlags.supporterPlayed = true;
      if (name === LILLIES) side.hand = [];
      return name === GWYNN ? settle(root, state, action) : next;
    }
    if (name === PAD || name === POKEGEAR || name === STRETCHER) {
      const next = cloneState(state);
      const side = next.players[me];
      side.hand.splice(side.hand.indexOf(action.cardId), 1);
      return next;
    }
    if (name === ULTRA_BALL) {
      const board = new Board(state, me);
      const [target] = [
        ...new Set(board.side.deck.filter((id) => CARD_DB[id].supertype === 'Pokemon').map(nameOf)),
      ].sort((a, b) => findWorth(board, b, board.inHand(b)) - findWorth(board, a, board.inHand(a)));
      return target ? settle(root, state, action, [target]) : null;
    }
  }
  if (action.type === 'UseAbility') {
    // Run Away Draw: the Pokemon leaves; from the Active Spot the promotion is asked after it.
    const next = applyAction(state, action);
    if (next === state) return null;
    if (next.phase === 'promotion') return { ...state, players: next.players };
    return settle(root, state, action);
  }
  if (action.type === 'AttachEnergy') {
    const next = applyAction(state, action);
    if (next === state) return null;
    return next.pendingSearch
      ? applyAction(next, { type: 'ResolveSearch', player: me, picks: [] })
      : next;
  }
  return settle(root, state, action);
}

/** What a move may cost the turn's value beyond the usual, for what the value doesn't count. */
function allowance(board: Board, next: GameState, action: Action): number {
  // The first Dhelmise is worth an Energy on whoever stands in front.
  if (
    action.type === 'AttachEnergy' &&
    nameOf(action.cardId) === TELEPATHIC &&
    board.inPlay(DHELMISE) === 0 &&
    telepathicBrings(board)
  )
    return 60;
  // Run Away Draw of the only Benched Pokemon: one of the 3 cards is most often a Basic.
  if (action.type === 'UseAbility' && next.players[board.me].bench.length === 0) return LOSES;
  // (`exposure` counts a Hide 'n' Sneak Pokemon in front as less until the pile has four: not a reason to stay at three.)
  const filled = next.players[board.me].discard.filter(sneaks).length;
  if (board.count < ANCHOR && filled >= ANCHOR) return 12;
  return 0;
}

/** The next move of the turn. */
export function sneakStep(state: GameState, me: PlayerId): Action {
  const threats = new Map<string, number>();
  const board = new Board(state, me);
  const plan = bestTurn(state, me, LIMIT, threats);
  note(
    () => `sneak: ${board.count} in the discard pile, best ${plan.value.toFixed(0)} (${plan.text})`,
  );
  const root: Root = { me, threats, nodes: 0, limit: 0 };
  if (plan.value < 5000)
    for (const { rule, action } of developments(board, plan)) {
      if (action.type === 'UseAbility' && action.target === 'active') {
        // The Active leaves: whoever comes up must do at least as well.
        const left = applyAction(state, action);
        if (left === state) continue;
        const next = unseen(board.side.hand, left, me);
        const value = Math.max(
          ...next.players[me].bench.map((_, index) => promoted(next, me, index, threats, true)),
        );
        if (value < plan.value - 8) continue;
        return because(`sneak: ${rule}`, action);
      }
      const next = developed(root, state, action);
      if (!next || next === state) continue;
      const value = bestTurn(next, me, LIMIT, threats).value;
      if (value < plan.value - 8 - allowance(board, next, action)) continue;
      return because(`sneak: ${rule}`, action);
    }
  const [step] = plan.steps;
  if (step)
    return because(`sneak: ${step.type === 'Attack' ? 'attack' : 'toward the attack'}`, step);
  return because('sneak: end the turn', { type: 'EndTurn', player: me } as Action);
}

/** What the turn comes to with this Benched Pokemon in front. */
function promoted(
  state: GameState,
  me: PlayerId,
  index: number,
  threats: Map<string, number>,
  sameTurn = false,
): number {
  const next = cloneState(state);
  const side = next.players[me];
  const [front] = side.bench.splice(index, 1);
  side.active = front;
  next.phase = 'main';
  next.pendingPromotions = [];
  if (!sameTurn) {
    next.turn = me;
    next.turnNumber = Math.max(2, state.turnNumber + 1);
    next.turnFlags = {
      ...next.turnFlags,
      energyAttached: false,
      attacked: false,
      retreated: false,
      supporterPlayed: false,
      stadiumPlayed: false,
      abilitiesUsed: [],
    };
  }
  return bestTurn(next, me, 24, threats).value - 4 * (front.card.prizeValue ?? 1);
}

/** Who goes up after a Knock Out: whoever the coming turn does most with. */
export function sneakPromotion(state: GameState, me: PlayerId): number {
  const threats = new Map<string, number>();
  const sameTurn = state.turn === me;
  const scored = state.players[me].bench
    .map((pokemon, index) => ({
      index,
      score:
        promoted(state, me, index, threats, sameTurn) -
        6 * retreatCostOf(state, me, pokemon).cost * (hasEnergyToAttack(state, pokemon) ? 0 : 1),
    }))
    .sort((a, b) => b.score - a.score);
  note(
    () =>
      `promote: ${scored.map((s) => `${state.players[me].bench[s.index].card.name} ${s.score.toFixed(0)}`).join(', ')}`,
  );
  return scored[0].index;
}

/** What the deck takes from a search. */
export function sneakSearch(state: GameState, me: PlayerId): Action | null {
  const search = state.pendingSearch;
  if (!search || search.player !== me || search.deckOwner) return null;
  const board = new Board({ ...state, pendingSearch: null }, me);
  const { side } = board;
  const { min, max } = searchLimits(state, search);
  const benching = search.destination === 'bench';
  const choices = searchChoices(state, search).filter((choice) => choice.valid);
  const threats = new Map<string, number>();
  // One more Hide 'n' Sneak Pokemon in hand brings the four discards into reach this turn.
  const now = filling(board);
  const completes =
    state.phase === 'main' &&
    now.need > 0 &&
    board.inPlay(DHELMISE) > 0 &&
    wayToFour(now) === null &&
    wayToFour({ ...now, fodder: now.fodder + 1 }) !== null;
  const worthOf = (cardId: string, picks: number[]): number => {
    const name = nameOf(cardId);
    const same = picks.filter((index) => nameOf(side.deck[index]) === name).length;
    if (benching) return benchWant(board, name, side.bench.length + picks.length === 0) - 45 * same;
    const energy = ENERGY.includes(name)
      ? picks.filter((index) => ENERGY.includes(nameOf(side.deck[index]))).length
      : same;
    const rate = search.source === 'Puppet Pull' ? worth : findWorth;
    const value = rate(board, name, board.inHand(name) + energy);
    // Poké Pad or Ultra Ball for Gwynn: something to discard.
    const feeds =
      sneaks(cardId) &&
      board.count < ANCHOR &&
      side.hand.filter(sneaks).length < 2 &&
      !state.turnFlags.supporterPlayed &&
      !!board.held(GWYNN);
    if (completes && sneaks(cardId) && [PAD, ULTRA_BALL].includes(search.source))
      return value + 150;
    if (feeds && [PAD, ULTRA_BALL].includes(search.source)) return value + 40;
    // Explorer's Guidance discards what it doesn't take.
    if (search.source === EXPLORER && sneaks(cardId))
      return value - fillWorth(board, 1) - (board.count < ANCHOR ? 15 : 0);
    return value;
  };
  // Puppet Pull's search ends the turn: only what the card is worth later counts. The rest may make this turn's attack.
  const during = !search.then && state.phase === 'main' && search.source !== 'Puppet Pull';
  // A Pokemon ex on the Bench is 2 easy Prizes, and Shuppet belongs in the discard pile: only for a better attack.
  const left = board.theirs.prizes.length;
  const spends = (index: number): number => {
    const name = nameOf(side.deck[index]);
    // (On their last Prize every Knock Out costs the same.)
    if (!benching || side.bench.length === 0 || left === 1) return 0;
    if (name === CLEFAIRY || (name === LATIAS && !board.stuck)) return left === 2 ? 60 : 20;
    return [SHUPPET, POLTCHAGEIST].includes(name) && benchWant(board, name) === 0 ? 10 : 0;
  };
  const reaches = (picks: number[]): number => {
    if (!during) return 0;
    const next = applyAction(state, { type: 'ResolveSearch', player: me, picks });
    if (next === state || next.pendingSearch || next.pendingChoice || next.phase !== 'main')
      return 0;
    return bestTurn(next, me, 24, threats).value;
  };
  const byName = [...new Map(choices.map((c) => [nameOf(c.cardId), c])).values()]
    .map((c) => ({ ...c, value: worthOf(c.cardId, []) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, max === 1 ? 12 : 6);
  const sets: { picks: number[]; value: number }[] = [];
  if (min === 0) sets.push({ picks: [], value: 0 });
  for (const first of max > 0 ? byName : []) {
    if (min <= 1) sets.push({ picks: [first.index], value: first.value });
    if (max < 2) continue;
    for (const second of choices) {
      if (second.index === first.index) continue;
      if (choices.find((c) => c.index !== first.index && c.cardId === second.cardId) !== second)
        continue;
      const value = worthOf(second.cardId, [first.index]);
      if (
        benching &&
        value <= 0 &&
        nameOf(second.cardId) !== LATIAS &&
        !(nameOf(second.cardId) === CLEFAIRY && board.dragons)
      )
        continue;
      // (Beside another Pokemon the first is no longer the body of an empty Bench.)
      const beside = benching ? benchWant(board, nameOf(first.cardId), false) : first.value;
      sets.push({ picks: [first.index, second.index], value: beside + value });
    }
  }
  const ranked = sets
    .sort((a, b) => b.value - a.value)
    .slice(0, max === 1 ? 14 : 12)
    .map((set) => ({
      ...set,
      total:
        0.6 * set.value +
        reaches(set.picks) -
        set.picks.reduce((sum, index) => sum + spends(index), 0),
    }))
    .sort((a, b) => b.total - a.total);
  note(
    () =>
      `search ${search.source}: ${ranked
        .slice(0, 4)
        .map(
          (set) =>
            `${set.picks.map((i) => nameOf(side.deck[i])).join('+') || 'nothing'} ${set.total.toFixed(0)}`,
        )
        .join(', ')}`,
  );
  return because(`sneak: search ${search.source}`, {
    type: 'ResolveSearch',
    player: me,
    picks: ranked[0]?.picks ?? [],
  } as Action);
}

/** The deck's answer to a choice, or null to leave it to the shared rules. */
export function sneakChoice(
  state: GameState,
  me: PlayerId,
  choice: PendingChoice,
): number[] | null {
  if (['ultraBallDiscard', 'gwynnDiscard', 'prismTower'].includes(choice.handler))
    return givenUp(state, me, choice);
  if (choice.handler === 'bossOrders' || choice.source === STRETCHER) {
    const threats = new Map<string, number>();
    const board = new Board({ ...state, pendingChoice: null }, me);
    const wanted = choice.source === STRETCHER ? recovery(board) : null;
    const seen = new Set<string>();
    const scored = choice.options.flatMap((option, index) => {
      if (option.kind === 'discard') {
        const name = nameOf(option.cardId);
        if (seen.has(name)) return [];
        seen.add(name);
      }
      const next = applyAction(state, { type: 'ResolveChoice', player: me, picks: [index] });
      if (next === state) return [];
      const own =
        option.kind === 'discard'
          ? 0.6 * findWorth(board, nameOf(option.cardId), board.inHand(nameOf(option.cardId))) +
            (option.cardId === wanted?.id ? 1 : 0) -
            // (The attacks count on it in the discard pile: only for an attack it makes possible.)
            (sneaks(option.cardId) && board.count <= ANCHOR ? 40 : 0)
          : 0;
      return [{ index, score: bestTurn(next, me, 24, threats).value + own }];
    });
    const [best] = scored.sort((a, b) => b.score - a.score);
    return best ? [best.index] : null;
  }
  return null;
}

/** Whether this side's plan is the Hide 'n' Sneak deck's. */
export const isSneakDeck = (state: GameState, me: PlayerId): boolean => !!planFor(state, me)?.sneak;
