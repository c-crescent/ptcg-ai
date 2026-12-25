import { CARD_DB } from '../cards/data';
import {
  abilityUnavailableReason,
  stadiumEffectName,
  stadiumEffectUnavailableReason,
} from '../engine/abilities';
import {
  applyAction,
  canAttachEnergy,
  canAttachTool,
  canEvolve,
  canPlayBasicToBench,
  canPlayTrainer,
  isAceSpecBlocked,
  isBasicPokemon,
  other,
  retreatUnavailableReason,
  type Action,
} from '../engine/actions';
import { remainingHp } from '../engine/damage';
import { stadiumName } from '../engine/helpers';
import { attackCostOf, energyFrom, energyOn, retreatCostOf } from '../engine/passives';
import { distinctKey, picksFitModes, searchChoices, searchLimits } from '../engine/search';
import type { GameState, PendingChoice, PlayerId, PokemonInPlay } from '../engine/types';
import { threatCards, unseenCards } from './knowledge';
import { handLockReason } from '../engine/lasting';
import { handWinsNextTurn } from './keepHand';
import { bestLine, lineMove } from './koPlan';
import { planFor, shortfall } from './plan';
import { prizeValue } from './prizeMap';
import { leavesByItself, usableAttacks, withAttachment } from './situation';
import { attackOutcome, compareOutcomes } from './outcome';
import { estimateAttackDamage } from '../engine/effects';
import { threatNextTurn, threatTo } from './threat';
import { because, quiet } from './why';

/**
 * The turns of a wall deck (`wall` in the plan: Crustle; docs/ai/crustle.md). It wins by not giving up the last Prizes: a
 * Pokemon that the opponent can't break stands in front, healed, until they are out of attackers or out of cards. So
 * its turns aren't built around Knock Outs like every other deck's, and the whole turn is decided here.
 */

type Spot = 'active' | number;
interface Placed {
  pokemon: PokemonInPlay;
  spot: Spot;
}

const LILLIES = "Lillie's Determination";
const BOSS = "Boss's Orders";
const PETREL = "Team Rocket's Petrel";
const HILDA = 'Hilda';
const ERI = 'Eri';
const XEROSIC = "Xerosic's Machinations";
const ICE_CREAM = 'Jumbo Ice Cream';
const RICE_BALL = 'Tasty Rice Ball';
const POFFIN = 'Buddy-Buddy Poffin';
const ULTRA_BALL = 'Ultra Ball';
const POKEGEAR = 'Pokégear 3.0';
const SWITCH = 'Switch';
const BALLOON = 'Air Balloon';
const CAPE = "Hero's Cape";
const GRASS = 'Growing Grass Energy';
const MIST = 'Mist Energy';
const SPIKY = 'Spiky Energy';
const FESTIVAL = 'Festival Grounds';
const LUMIOSE = 'Lumiose City';
const PRISM = 'Prism Tower';
const AZURILL = 'Azurill';

const CAPE_ID = Object.values(CARD_DB).find((card) => card.name === CAPE)!.id;

const nameOf = (id: string): string => CARD_DB[id].name;

/** Everything a decision of the turn reads, worked out once per position. */
class Board {
  readonly side;
  readonly theirs;
  readonly wall: string;
  readonly tank: string;
  readonly base: string;
  /** The tank stands in front: the opponent still has attackers that go through the wall. */
  readonly tankFirst: boolean;
  private readonly hits = new Map<string, number>();

  constructor(
    readonly state: GameState,
    readonly me: PlayerId,
  ) {
    const plan = planFor(state, me)!.wall!;
    this.side = state.players[me];
    this.theirs = state.players[other(me)];
    this.wall = plan.wall;
    this.tank = plan.tank;
    this.base = Object.values(CARD_DB).find((card) => card.name === plan.wall)!.evolvesFrom!;
    this.tankFirst = threatCards(state, me).some((card) => plan.tankAgainst.includes(card.name));
  }

  get mine(): Placed[] {
    return [
      ...(this.side.active ? [{ pokemon: this.side.active, spot: 'active' as Spot }] : []),
      ...this.side.bench.map((pokemon, spot) => ({ pokemon, spot: spot as Spot })),
    ];
  }

  held(name: string): string | undefined {
    return this.side.hand.find((id) => nameOf(id) === name);
  }

  count(name: string, ids: string[] = this.side.hand): number {
    return ids.filter((id) => nameOf(id) === name).length;
  }

  inPlay(...names: string[]): number {
    return this.mine.filter(({ pokemon }) => names.includes(pokemon.card.name)).length;
  }

  /** Their attackers attack twice a turn: Festival Lead with Festival Grounds in play. */
  get twice(): boolean {
    return (
      stadiumName(this.state) === FESTIVAL &&
      threatCards(this.state, this.me).some((card) =>
        card.abilities?.some((ability) => ability.name === 'Festival Lead'),
      )
    );
  }

  /** The most damage the opponent could do to it in front next turn, their evolutions counted. */
  hit(pokemon: PokemonInPlay): number {
    const key = `${pokemon.instanceId}|${pokemon.card.name}`;
    const known = this.hits.get(key);
    if (known !== undefined) return known;
    const worked = threatNextTurn(this.state, this.me, pokemon) * (this.twice ? 2 : 1);
    this.hits.set(key, worked);
    return worked;
  }

  holds(pokemon: PokemonInPlay): boolean {
    return this.hit(pokemon) < remainingHp(pokemon, this.state);
  }

  /** The Active falls next turn, and that is their last Prizes. */
  get losing(): boolean {
    const { active } = this.side;
    return (
      !!active && !this.holds(active) && prizeValue(this.state, active) >= this.theirPrizes
    );
  }

  /** Energy it is short of its cheapest attack that does damage (99: it has none). */
  short(pokemon: PokemonInPlay): number {
    const card = pokemon.card.name === this.base ? this.wallCard() : pokemon.card;
    const costs = (card.attacks ?? [])
      .filter((attack) => attack.damage > 0)
      .map((attack) =>
        shortfall(energyOn(this.state, pokemon), attackCostOf(this.state, pokemon, attack)),
      );
    return costs.length > 0 ? Math.min(...costs) : 99;
  }

  /**
   * How it stands at the end of this turn. Against Festival Lead's two attacks a charged Dwebble in front is the Crustle that
   * Ascension makes it: one Pokemon for both attacks, where two small ones would fall.
   */
  asFront(pokemon: PokemonInPlay): PokemonInPlay {
    const grows =
      this.twice &&
      pokemon.card.name === this.base &&
      this.state.turnNumber > 1 &&
      energyOn(this.state, pokemon).length > 0 &&
      this.count(this.wall, this.side.deck) > 0;
    return grows ? { ...pokemon, card: this.wallCard() } : pokemon;
  }

  private wallCard() {
    return Object.values(CARD_DB).find((card) => card.name === this.wall)!;
  }

  /** Prizes the opponent still has to take. */
  get theirPrizes(): number {
    return this.theirs.prizes.length;
  }

  /** The wall is up: the Active holds against anything they have next turn and can attack. */
  get standing(): boolean {
    const { active } = this.side;
    return !!active && this.holds(active) && this.short(active) === 0;
  }

  /** Whether optional draws and searches are still worth the cards they take off the deck (the deck race). */
  get mayDraw(): boolean {
    const mine = this.side.deck.length;
    if (mine <= 6) return false;
    if (this.stranded) return true;
    return !this.standing || mine >= this.theirs.deck.length + 4;
  }

  /** The wall in front is worth their last Prizes: anything behind it could only be brought up by Boss's Orders. */
  get lastStand(): boolean {
    const { active } = this.side;
    return (
      !this.tankFirst &&
      active?.card.name === this.wall &&
      this.theirPrizes <= prizeValue(this.state, active)
    );
  }

  /** The wall or its Basic is the Active. */
  get lineFront(): boolean {
    const { active } = this.side;
    return !!active && [this.wall, this.base].includes(active.card.name);
  }

  /** Places of the wall's line still to fill. */
  get lineShort(): number {
    if (this.lastStand) return 0;
    const wanted = this.tankFirst ? 1 : 2;
    // (Against the tank decks one of the line is enough, but never alone: one Knock Out would lose the game.)
    const alone = this.side.bench.length === 0 ? 1 : 0;
    return Math.max(alone, wanted - this.inPlay(this.wall, this.base));
  }

  /** Buddy-Buddy Poffin has something to bring: the wall's Basic, or any body for an Active that falls alone. */
  get poffinFinds(): boolean {
    if (this.lineShort === 0) return false;
    if (this.count(this.base, this.side.deck) > 0) return true;
    const { active, bench, deck } = this.side;
    // (Hero's Cape in hand may still make it hold.)
    if (!active || bench.length > 0 || this.held(CAPE) || this.holds(active)) return false;
    return this.count(AZURILL, deck) > 0;
  }

  /** An Active Dwebble that can only become Crustle this turn by Ascension: it came down this turn, or it is turn 2. */
  get freshFront(): boolean {
    const { active } = this.side;
    const { turnNumber } = this.state;
    return (
      active?.card.name === this.base &&
      turnNumber > 1 &&
      (turnNumber <= 2 || active.turnPlayed >= turnNumber)
    );
  }

  /** The Active Dwebble uses Ascension this turn: no Crustle to evolve it by hand, one left in the deck, and an Energy. */
  get ascends(): boolean {
    const { active, hand, deck } = this.side;
    if (active?.card.name !== this.base || this.state.turnNumber < 2) return false;
    if (this.count(this.wall, deck) === 0 || (!this.freshFront && this.held(this.wall)))
      return false;
    return (
      energyOn(this.state, active).length > 0 ||
      (!this.state.turnFlags.energyAttached &&
        hand.some((id) => CARD_DB[id].supertype === 'Energy'))
    );
  }

  /** No Basic in reach for a board that needs one: nothing comes before finding it. */
  get stranded(): boolean {
    if (this.lastStand) return false;
    return (
      (this.side.bench.length === 0 || this.inPlay(this.wall, this.base) === 0) &&
      !this.side.hand.some((id) => [this.base, POFFIN].includes(nameOf(id)))
    );
  }

  /**
   * Whether a tank may come down: a second one lost would end the game (3 Prizes each), and Boss's Orders reaches it on
   * the Bench too. (Two at once against Ethan's Typhlosion: 9% of 100 games won, against 23% with one.)
   */
  get mayBenchTank(): boolean {
    const tanks = this.mine.filter(({ pokemon }) => pokemon.card.name === this.tank).length;
    if (this.tankFirst) return tanks === 0 && this.theirPrizes > 3;
    const wallReady = this.mine.some(({ pokemon }) => pokemon.card.name === this.wall);
    // (Behind a Dwebble in front it is only 3 Prizes for Boss's Orders; one that would stand alone gets it in `wallStep`.)
    return tanks === 0 && this.theirPrizes > 3 && !wallReady && !this.lineFront;
  }
}

/** How well a Pokemon stands in front until the opponent's next turn is over. */
function frontScore(board: Board, { pokemon: now, spot }: Placed): number {
  const { state, side } = board;
  const pokemon = board.asFront(now);
  const name = pokemon.card.name;
  const prizes = prizeValue(state, pokemon);
  const holds = board.holds(pokemon);
  let score = holds ? 1000 : 0;
  if (!holds) score -= prizes >= board.theirPrizes ? 20000 : prizes * 250;
  // Damage it soaks for nothing.
  if (holds) score -= Math.min(300, board.hit(pokemon));
  const attaching =
    !state.turnFlags.energyAttached && side.hand.some((id) => CARD_DB[id].supertype === 'Energy');
  const short = board.short(pokemon) - (attaching ? 1 : 0);
  if (name === board.wall || name === board.tank) score += short <= 0 ? 300 : -60 * short;
  if (name === board.tank && board.tankFirst && holds) score += 200;
  if (name === board.wall && !board.tankFirst) score += 200;
  // The tank draws 2 a turn from the front.
  if (name === board.tank && board.mayDraw) score += 100;
  if (name === board.base) score -= 150;
  // The one there already keeps its place on a tie.
  return score + (spot === 'active' ? 1 : 0);
}

/** The most Prizes an attack takes now, the turn's Energy included. */
const prizesNow = (state: GameState, me: PlayerId): number =>
  Math.max(
    0,
    ...[state, ...withAttachment(state, me)].flatMap((at) =>
      usableAttacks(at, me).map((entry) => attackOutcome(at, me, entry).prizes),
    ),
  );

/**
 * The front Pokemon takes at least the Prizes it gives up, doesn't lose the game by falling, and this Benched one would take
 * fewer: it attacks instead of leaving. (Crustle vs N Zoroark seed 1005, turn 12: a hurt Crustle paid 3 Energy to get away
 * from Night Joker and the turn passed, with Superb Scissors there for 2 Prizes.)
 */
function takesItsWorth(board: Board, slot: number): boolean {
  const { state, me, side } = board;
  const front = side.active!;
  const taken = prizesNow(state, me);
  const given = prizeValue(state, front);
  if (taken === 0 || taken < given) return false;
  if (taken < side.prizes.length && given >= board.theirPrizes) return false;
  const bench = side.bench.map((pokemon, index) => (index === slot ? front : pokemon));
  const up = { ...state, players: { ...state.players, [me]: { ...side, active: side.bench[slot], bench } } };
  return prizesNow(up, me) < taken;
}

/** Moving the front Pokemon out when another should stand there: a retreat, Air Balloon, then Switch. */
function moveUp(board: Board): Action | null {
  const { state, me, side } = board;
  if (!side.active || side.bench.length === 0) return null;
  const now = frontScore(board, { pokemon: side.active, spot: 'active' });
  const [best] = side.bench
    .map((pokemon, index) => ({ index, score: frontScore(board, { pokemon, spot: index }) }))
    .sort((a, b) => b.score - a.score);
  const gain = best.score - now;
  if (gain > 100 && takesItsWorth(board, best.index)) return null;
  const cost = retreatCostOf(state, me, side.active).cost;
  // (A card before 2 or 3 Energy: they pay for the next attack.)
  const byCard = () => (gain > 150 ? leaveByCard(board, cost) : null);
  const card = cost >= 2 ? byCard() : null;
  if (card) return card;
  if (gain > 100 + 130 * cost && retreatUnavailableReason(state, me, best.index) === null)
    return because('wall: retreat for a better front', {
      type: 'Retreat',
      player: me,
      benchIndex: best.index,
      discardEnergy: cheapestEnergy(side.active, cost),
    } as Action);
  return cost < 2 ? byCard() : null;
}

/** Air Balloon or Switch from the hand, to get the Active out of the way. */
function leaveByCard(board: Board, cost: number): Action | null {
  const { state, me, side } = board;
  const balloon = board.held(BALLOON);
  if (
    balloon &&
    cost > 0 &&
    !state.turnFlags.retreated &&
    canAttachTool(state, me, balloon, 'active') &&
    cost - 2 <= energyOn(state, side.active!).length
  )
    return because('wall: Air Balloon to get out of the way', {
      type: 'AttachTool',
      player: me,
      cardId: balloon,
      target: 'active',
    } as Action);
  const swap = board.held(SWITCH);
  if (swap && canPlayTrainer(state, me, swap))
    return because('wall: Switch for a better front', {
      type: 'UseTrainer',
      player: me,
      cardId: swap,
    } as Action);
  return null;
}

/** Which Energy pays a retreat: Grass last. */
function cheapestEnergy(pokemon: PokemonInPlay, cost: number): number[] | undefined {
  if (cost === 0) return undefined;
  return pokemon.energyCards
    .map((id, index) => ({ index, keep: nameOf(id) === GRASS ? 1 : 0 }))
    .sort((a, b) => a.keep - b.keep || a.index - b.index)
    .slice(0, cost)
    .map((entry) => entry.index);
}

/** Their attacks work by an effect Mist Energy stops (Powerful Hand's damage counters). */
const effectAttackers = (board: Board): boolean =>
  threatCards(board.state, board.me).some((card) => card.name === 'Alakazam');

/** The turn's Energy: which one, and onto whom. */
export function wallAttach(
  board: Board,
  ids: string[] = board.side.hand,
  spots?: Spot[],
): Action | null {
  const { state, me, side } = board;
  const energy = [...new Set(ids.filter((id) => CARD_DB[id].supertype === 'Energy'))];
  if (energy.length === 0) return null;
  const onLine = (p: PokemonInPlay) => [board.wall, board.base].includes(p.card.name);
  const mistFirst = effectAttackers(board);
  // Ascension makes an Active Dwebble a Crustle this turn, before a Pokemon ex can Knock it Out.
  const mayAscend =
    !spots &&
    (!board.tankFirst || board.twice || board.inPlay(board.tank) === 0) &&
    state.turnNumber > 1 &&
    side.active?.card.name === board.base &&
    energyOn(state, side.active).length === 0 &&
    board.count(board.wall, side.deck) > 0;
  const options = board.mine.flatMap(({ pokemon, spot }) => {
    if (spots && !spots.includes(spot)) return [];
    const line = onLine(pokemon);
    if (!line && pokemon.card.name !== board.tank) return [];
    return energy.map((cardId) => {
      const name = nameOf(cardId);
      const count = energyOn(state, pokemon).length;
      const cost = (line ? wallCost : [...Array(3)].map(() => 'Colorless' as const)).slice();
      const before = shortfall(energyOn(state, pokemon), cost);
      const after = shortfall(
        [...energyOn(state, pokemon), ...energyFrom(state, pokemon, cardId)],
        cost,
      );
      let score = 0;
      // The one meant to stand in front first, then whoever is closest to attacking.
      if (line !== board.tankFirst) score += 200;
      if (spot === 'active') score += 120;
      if (after < before) score += 150 + 40 * count + (after === 0 ? 150 : 0);
      // (Past the attack's cost, only the wall in front gains from more: HP from Grass, counters from Spiky.)
      else score -= line && spot === 'active' && name !== MIST ? 200 : 350;
      // An attack that grows with the Energy on it (Myriad Leaf Shower) would now break it.
      if (spot === 'active' && board.holds(pokemon) && !holdsWith(board, pokemon, cardId))
        score -= 500;
      // It falls next turn all the same and can't attack: the Energy would fall with it.
      if (spot === 'active' && mayAscend) score += 1000;
      else if (spot === 'active' && !board.holds(pokemon) && after > 0 && side.bench.length > 0)
        score -= 400;
      if (name === GRASS) {
        const has = pokemon.energyCards.some((id) => nameOf(id) === GRASS);
        score += line ? (has ? 5 : 60) : -100;
      } else if (
        mistFirst &&
        name === MIST &&
        !pokemon.energyCards.some((id) => nameOf(id) === MIST)
      )
        score += 250;
      else if (name === SPIKY) score += line && !board.tankFirst ? 0 : 20;
      return { cardId, spot, score, helps: after < before };
    });
  });
  const [best] = options
    .filter(({ cardId, spot }) => canAttachEnergy(state, me, cardId, spot))
    .sort((a, b) => b.score - a.score);
  // (Held for the next one to come rather than thrown on a Pokemon with no use for it.)
  const spare = side.hand.filter((id) => CARD_DB[id].supertype === 'Energy').length >= 2;
  if (!best || (best.score < 0 && !(best.helps && spare))) return null;
  return { type: 'AttachEnergy', player: me, cardId: best.cardId, target: best.spot };
}

/** Whether the Active still holds next turn with this Energy on it. */
function holdsWith(board: Board, pokemon: PokemonInPlay, cardId: string): boolean {
  const { state, me, side } = board;
  const active = { ...pokemon, energyCards: [...pokemon.energyCards, cardId] };
  const then = { ...state, players: { ...state.players, [me]: { ...side, active } } };
  return threatNextTurn(then, me, active) < remainingHp(active, then);
}

const wallCost = ['Grass', 'Colorless', 'Colorless'] as ('Grass' | 'Colorless')[];

/** How much one of this card would heal the Active now. */
function heals(board: Board, name: string): number {
  if (name === ICE_CREAM) return 80;
  return 30 * (1 + board.count(RICE_BALL, board.side.discard));
}

/**
 * Healing, held until it counts: when what the hand can heal keeps the Active standing through the next hit, or when all
 * of the card's healing is used. Not spent on a tank in front only until the wall is up.
 */
function heal(board: Board, onlySaving = false): Action | null {
  const { state, me, side } = board;
  const { active } = side;
  if (!active?.damageCounters) return null;
  const damage = active.damageCounters * 10;
  const left = remainingHp(active, state);
  const usable = side.hand.filter(
    (id) => [ICE_CREAM, RICE_BALL].includes(nameOf(id)) && canPlayTrainer(state, me, id),
  );
  if (usable.length === 0) return null;
  const hit = board.hit(active);
  let total = 0;
  let balls = 0;
  for (const id of usable) {
    if (nameOf(id) === ICE_CREAM) total += 80;
    else {
      total += heals(board, RICE_BALL) + 30 * balls;
      balls += 1;
    }
  }
  const saves = hit >= left && left + Math.min(total, damage) > hit;
  const temporary =
    active.card.name === board.tank &&
    !board.tankFirst &&
    prizeValue(state, active) < board.theirPrizes &&
    !saves;
  const ranked = usable
    .map((id) => ({ id, amount: heals(board, nameOf(id)) }))
    .sort((a, b) => b.amount - a.amount);
  // (The smallest that does the job, and one that wastes nothing.)
  const enough = ranked
    .filter(({ amount }) => left + Math.min(amount, damage) > hit)
    .sort((a, b) => a.amount - b.amount)[0];
  const full = ranked.find(({ amount }) => amount <= damage);
  // (Falling for their last Prizes, held heals are worth nothing: `hit` is the worst they could do, not what they will.)
  const pick = saves
    ? (enough ?? ranked[0])
    : board.losing
      ? (full ?? ranked[0])
      : !temporary && hit < left
        ? full
        : undefined;
  if (onlySaving && !saves) return null;
  return pick
    ? because('wall: heal', { type: 'UseTrainer', player: me, cardId: pick.id } as Action)
    : null;
}

/**
 * A hurt tank about to leave the Active Spot is healed first: only the Active can be, and on the Bench it is still 3 Prizes for
 * Boss's Orders or damage counters. Not when the heal is for the one that comes up.
 */
function healLeaving(board: Board): Action | null {
  const { state, me, side } = board;
  const { active } = side;
  if (!active?.damageCounters || active.card.name !== board.tank) return null;
  if (side.bench.some((p) => p.card.name === board.wall && p.damageCounters > 0)) return null;
  const [pick] = side.hand
    .filter((id) => [ICE_CREAM, RICE_BALL].includes(nameOf(id)) && canPlayTrainer(state, me, id))
    .map((id) => ({ id, amount: heals(board, nameOf(id)) }))
    .filter(({ amount }) => amount <= active.damageCounters * 10)
    .sort((a, b) => b.amount - a.amount);
  return pick
    ? because('wall: heal before it leaves', {
        type: 'UseTrainer',
        player: me,
        cardId: pick.id,
      } as Action)
    : null;
}

/** An opposing card that damages the wall in front, or grows into one. */
function breaks(board: Board, pokemon: PokemonInPlay): number {
  const { state, me } = board;
  const them = other(me);
  const front =
    board.mine.find(({ pokemon: p }) => p.card.name === board.wall)?.pokemon ??
    ({
      ...board.side.active!,
      card: Object.values(CARD_DB).find((c) => c.name === board.wall)!,
    } as PokemonInPlay);
  const unseen = unseenCards(state, me) ?? [];
  const forms = [pokemon.card];
  for (let i = 0; i < forms.length; i += 1)
    for (const card of unseen)
      if (card.evolvesFrom === forms[i].name && !forms.includes(card)) forms.push(card);
  let most = 0;
  for (const card of forms)
    for (const attack of card.attacks ?? []) {
      const source = { ...pokemon, card };
      const at = {
        ...state,
        players: {
          ...state.players,
          [me]: { ...state.players[me], active: front },
          [them]: { ...state.players[them], active: source },
        },
      };
      most = Math.max(most, estimateAttackDamage(at, them, { attack, source }, 'active'));
    }
  return most;
}

/** What a Boss's Orders on this Benched Pokemon would take this turn: its Prizes, and a breaker gone. 0: no Knock Out. */
function gustValue(board: Board, slot: number): number {
  const { state, me } = board;
  const target = board.theirs.bench[slot];
  const taken = Math.max(
    0,
    ...[state, ...withAttachment(state, me)].flatMap((at) =>
      usableAttacks(at, me).map((entry) => attackOutcome(at, me, entry, slot).prizes),
    ),
  );
  if (taken === 0) return 0;
  if (taken >= board.side.prizes.length) return 10000;
  const harm = breaks(board, target);
  // (For the same Prizes, the one with the Energy to do that damage.)
  const near = harm >= 60 ? Math.min(12, 4 * energyOn(state, target).length) : 0;
  return taken * 60 + (harm >= 60 ? 70 : 0) + near;
}

/** The value of attacking their Active as it stands, on the same scale. */
function activeValue(board: Board): number {
  const { state, me, theirs } = board;
  const taken = prizesNow(state, me);
  if (taken === 0 || !theirs.active) return 0;
  return taken * 60 + (breaks(board, theirs.active) >= 60 ? 70 : 0);
}

/** A Benched Pokemon of theirs that would sit in front doing nothing: can't hurt the Active, can't pay its retreat. */
function trapSlot(board: Board): number | null {
  const { state, me, side, theirs } = board;
  const { active } = side;
  if (!active || !theirs.active) return null;
  const threatNow = threatTo(state, me, active, { activeOnly: true });
  if (threatNow === 0) return null;
  const them = other(me);
  const found = theirs.bench
    .map((pokemon, slot) => ({
      slot,
      stuck: retreatCostOf(state, them, pokemon).cost - energyOn(state, pokemon).length,
      hurts: threatTo(
        { ...state, players: { ...state.players, [them]: { ...theirs, active: pokemon } } },
        me,
        active,
        { activeOnly: true },
      ),
    }))
    .filter(({ slot }) => !leavesByItself(state, theirs.bench[slot]))
    .filter(({ stuck, hurts }) => stuck >= 1 && hurts < threatNow && hurts <= 30)
    .sort((a, b) => a.hurts - b.hurts || b.stuck - a.stuck);
  return found[0]?.slot ?? null;
}

/** Whom Boss's Orders brings up. */
function gustSlot(board: Board): { slot: number; score: number } | null {
  if (board.theirs.bench.length === 0) return null;
  const now = activeValue(board);
  const [best] = board.theirs.bench
    .map((_, slot) => ({ slot, value: gustValue(board, slot) }))
    .sort((a, b) => b.value - a.value);
  if (best.value > now + 20)
    return { slot: best.slot, score: best.value >= 10000 ? 10000 : 40 + best.value - now };
  const trap = now === 0 ? trapSlot(board) : null;
  return trap === null ? null : { slot: trap, score: board.stranded ? 30 : 62 };
}

/** How much a Trainer from the deck is wanted (Team Rocket's Petrel, Pokégear 3.0), or in hand is worth playing. */
function supporterScore(board: Board, name: string, inHand: boolean): number {
  const { side, theirs } = board;
  const others = side.hand.length - (inHand ? 1 : 0);
  const aged = board.mine.filter(({ pokemon }) => pokemon.card.name === board.base).length;
  const lineIncomplete = board.inPlay(board.wall) === 0;
  const noEnergy = !side.hand.some((id) => CARD_DB[id].supertype === 'Energy');
  const needsEnergy = board.mine.some(
    ({ pokemon }) =>
      [board.wall, board.base, board.tank].includes(pokemon.card.name) && board.short(pokemon) > 0,
  );
  switch (name) {
    case BOSS:
      return gustSlot(board)?.score ?? 0;
    case HILDA: {
      // (Ascension fetches the lone Dwebble's Crustle itself: then Petrel for a Bench comes first.)
      const benchFirst =
        board.ascends &&
        board.short(side.active!) > 1 &&
        side.bench.length === 0 &&
        !!board.held(PETREL) &&
        board.poffinFinds;
      const evolves =
        !benchFirst &&
        aged > 0 &&
        !board.held(board.wall) &&
        board.count(board.wall, side.deck) > 0;
      return (evolves ? 95 : 0) + (noEnergy && needsEnergy ? 50 : 0) + (evolves ? 0 : 5);
    }
    case LILLIES: {
      if (inHand && handWinsNextTurn(board.state, board.me)) return 0;
      // Late, a big hand goes back into the deck: cards for the deck race.
      if (side.deck.length <= 8 && others >= 7) return 85;
      if (!board.mayDraw) return 0;
      const incomplete = lineIncomplete || (noEnergy && needsEnergy);
      const kept = side.hand.filter((id) => [ICE_CREAM, RICE_BALL].includes(nameOf(id))).length;
      if (board.stranded) return 86;
      return (incomplete ? 82 : 45) - 6 * Math.max(0, others - 3) - (board.standing ? 8 * kept : 0);
    }
    case PETREL: {
      const best = bestTrainer(board, side.deck);
      return best ? Math.min(90, best.score - 12) : 0;
    }
    case XEROSIC:
      if (theirs.hand.length < 6) return 0;
      return (effectAttackers(board) ? 110 : 50) + 3 * (theirs.hand.length - 6);
    case ERI:
      return theirs.hand.length >= 5
        ? 48 + Math.min(8, theirs.hand.length - 5)
        : theirs.hand.length >= 3
          ? 20
          : 0;
    default:
      return 0;
  }
}

/** The Trainer in these cards the board needs most (what Petrel takes). */
function bestTrainer(board: Board, ids: string[]): { id: string; score: number } | null {
  const scored = [...new Set(ids)]
    .filter((id) => CARD_DB[id].supertype === 'Trainer')
    .map((id) => ({ id, score: trainerWant(board, nameOf(id)) }))
    .sort((a, b) => b.score - a.score);
  return scored[0]?.score > 0 ? scored[0] : null;
}

function trainerWant(board: Board, name: string): number {
  const want = trainerValue(board, name);
  const item = Object.values(CARD_DB)
    .find((card) => card.name === name)
    ?.subtypes?.includes('Item');
  // (Under an Item lock it could only be played next turn.)
  return item && handLockReason(board.state, board.me, 'Item') !== null ? Math.min(20, want) : want;
}

function trainerValue(board: Board, name: string): number {
  const { state, side } = board;
  const { active } = side;
  if (board.held(name) && ![ICE_CREAM, RICE_BALL].includes(name)) return 0;
  const damage = (active?.damageCounters ?? 0) * 10;
  const inDanger = !!active && board.hit(active) >= remainingHp(active, state);
  switch (name) {
    case POFFIN:
      return board.poffinFinds ? 100 : 0;
    case ULTRA_BALL: {
      const aged = board.inPlay(board.base) > 0 && board.inPlay(board.wall) === 0;
      return aged && !board.held(board.wall) && board.count(board.wall, side.deck) > 0 ? 95 : 10;
    }
    case CAPE:
      if (isAceSpecBlocked(state, board.me, CAPE_ID)) return 0;
      return capeTarget(board) !== null && !board.ascends ? 75 : 30;
    case ICE_CREAM:
    case RICE_BALL: {
      if (!active) return 0;
      const amount = Math.min(damage, heals(board, name));
      const useful = name === RICE_BALL || energyOn(state, active).length >= 3;
      if (!useful) return 5;
      const saves = inDanger && remainingHp(active, state) + amount > board.hit(active);
      return (saves ? 92 : 25) + amount / 10;
    }
    case SWITCH:
    case BALLOON:
      return active &&
        active.card.name === board.tank &&
        !board.tankFirst &&
        board.inPlay(board.wall) > 0
        ? 80
        : 8;
    case HILDA:
      return board.inPlay(board.wall) === 0 && board.inPlay(board.base) > 0 ? 70 : 28;
    case BOSS:
      return 40;
    case LILLIES:
      return side.hand.length <= 3 && board.mayDraw ? 72 : 26;
    case XEROSIC:
      return effectAttackers(board) ? 50 : 22;
    case ERI:
      return 24;
    case LUMIOSE:
      return board.lineShort > 0 ? 30 : 0;
    case POKEGEAR:
      return 6;
    default:
      return 4;
  }
}

/**
 * Who wears Hero's Cape: the one that stands in front. `shuffledElse`: kept in hand it goes back into the deck this turn.
 * (That alone puts it only on a tank worth their last Prizes. On an early Mega Kangaskhan ex that held anyway it was
 * 18.9 ± 3.2 points worse than letting it go back for a Crustle.)
 */
function capeTarget(board: Board, shuffledElse = false): Spot | null {
  const name = board.tankFirst ? board.tank : board.wall;
  const found = board.mine
    .filter(({ pokemon }) => pokemon.card.name === name && pokemon.tools.length === 0)
    .sort(
      (a, b) =>
        b.pokemon.energyCards.length - a.pokemon.energyCards.length ||
        Number(b.spot === 'active') - Number(a.spot === 'active'),
    )[0];
  if (found) return found.spot;
  const { active } = board.side;
  if (board.tankFirst || !active || active.tools.length > 0 || board.inPlay(board.wall) > 0)
    return null;
  // The Dwebble that becomes Crustle this turn; a tank it saves, with no Crustle to come or worth their last Prizes.
  if (board.ascends) return 'active';
  if (active.card.name !== board.tank) return null;
  const last = prizeValue(board.state, active) >= board.theirPrizes;
  const saved =
    !board.holds(active) && board.hit(active) < remainingHp(active, board.state) + 100;
  return (saved && (last || board.inPlay(board.base) === 0)) || (shuffledElse && last)
    ? 'active'
    : null;
}

const trainer = (board: Board, name: string, rule: string): Action | null => {
  const cardId = board.held(name);
  return cardId && canPlayTrainer(board.state, board.me, cardId)
    ? because(`wall: ${rule}`, { type: 'UseTrainer', player: board.me, cardId } as Action)
    : null;
};

/** The Supporter worth the turn, if any. */
function supporter(board: Board): { id: string; name: string; score: number } | null {
  const { state, me, side } = board;
  if (state.turnFlags.supporterPlayed) return null;
  const [best] = [...new Set(side.hand)]
    .filter((id) => CARD_DB[id].subtypes?.includes('Supporter') && canPlayTrainer(state, me, id))
    .map((id) => ({ id, name: nameOf(id), score: supporterScore(board, nameOf(id), true) }))
    .sort((a, b) => b.score - a.score);
  return best && best.score > 20 ? best : null;
}

/** A Stadium worth putting down: their Stadium replaced, or one that helps. */
function stadium(board: Board): Action | null {
  const { state, me, side } = board;
  const theirs = !!state.stadium && state.stadiumOwner !== me;
  const festival = threatCards(state, me).some((card) =>
    card.abilities?.some((ability) => ability.name === 'Festival Lead'),
  );
  const conditions = threatCards(state, me).some((card) =>
    card.attacks?.some((attack) =>
      /is now (Asleep|Burned|Confused|Paralyzed|Poisoned)/.test(attack.text ?? ''),
    ),
  );
  const pick = side.hand.find((id) => {
    if (!CARD_DB[id].subtypes?.includes('Stadium') || !canPlayTrainer(state, me, id)) return false;
    if (nameOf(id) === FESTIVAL) return !festival && (theirs || (conditions && !state.stadium));
    if (nameOf(id) === LUMIOSE) {
      const finds = board.count(board.base, side.deck) > 0 || side.bench.length === 0;
      return theirs || (!state.stadium && board.lineShort > 0 && finds);
    }
    return nameOf(id) === PRISM && theirs;
  });
  return pick
    ? because('wall: Stadium', { type: 'UseTrainer', player: me, cardId: pick } as Action)
    : null;
}

/** The next move of a wall deck's turn. */
export function wallStep(state: GameState, me: PlayerId): Action {
  const board = new Board(state, me);
  const { side } = board;
  const { active } = side;
  // The Knock Out that ends the game.
  const winning = bestLine(state, me);
  if (winning && winning.prizes >= side.prizes.length) {
    const move = lineMove(state, me);
    if (move) return because('wall: the last Prizes', move);
  }
  // Dwebble becomes Crustle whenever it can.
  const wallId = board.held(board.wall);
  if (wallId)
    for (const { spot } of board.mine)
      if (canEvolve(state, me, wallId, spot))
        return because('wall: evolve', {
          type: 'Evolve',
          player: me,
          cardId: wallId,
          target: spot,
        } as Action);

  for (const cardId of board.lastStand ? [] : new Set(side.hand)) {
    if (!isBasicPokemon(CARD_DB[cardId]) || !canPlayBasicToBench(state, me, cardId)) continue;
    const name = nameOf(cardId);
    const wanted =
      name === board.base
        ? board.inPlay(board.wall, board.base) < 3
        : name === board.tank
          ? board.mayBenchTank
          : false;
    if (wanted)
      return because('wall: bench', { type: 'PlayBasicToBench', player: me, cardId } as Action);
  }

  if (board.poffinFinds) {
    const poffin = trainer(board, POFFIN, 'Poffin for the line');
    if (poffin) return poffin;
  }

  const errand =
    active?.card.abilities?.findIndex((ability) => ability.name === 'Run Errand') ?? -1;
  const mayDraw =
    errand >= 0 && board.mayDraw && abilityUnavailableReason(state, me, 'active', errand) === null;
  const draw = (): Action =>
    because('wall: Run Errand', {
      type: 'UseAbility',
      player: me,
      target: 'active',
      abilityIndex: errand,
    } as Action);
  // (After a Lillie's Determination this turn plays: she would shuffle the 2 cards away.)
  if (mayDraw && supporter(board)?.name !== LILLIES) return draw();

  const best = supporter(board);
  // About to lose, Pokégear 3.0 looks for the Boss's Orders that stalls before another Supporter is played.
  if (board.losing && !state.turnFlags.supporterPlayed && !board.held(BOSS)) {
    const gear = trainer(board, POKEGEAR, 'Pokégear, about to lose');
    if (gear) return gear;
  }
  // Searches come before the Energy and the heals they may find; the hand goes away last (Lillie's).
  if (best && [PETREL, HILDA].includes(best.name) && best.score >= 45)
    return because(`wall: ${best.name}`, {
      type: 'UseTrainer',
      player: me,
      cardId: best.id,
    } as Action);
  if (
    !state.turnFlags.supporterPlayed &&
    (!best || best.score < 60) &&
    board.side.deck.length > 6
  ) {
    const gear = state.turnNumber > 1 ? trainer(board, POKEGEAR, 'Pokégear for a Supporter') : null;
    if (gear) return gear;
  }
  const lineWaits =
    board.inPlay(board.base) > (board.ascends ? 1 : 0) &&
    !board.held(board.wall) &&
    board.count(board.wall, side.deck) > 0;
  if (
    (lineWaits || (board.lineShort > 0 && board.count(board.base, side.deck) > 0)) &&
    side.hand.length >= 4
  ) {
    const ball = trainer(board, ULTRA_BALL, 'Ultra Ball for the line');
    if (ball) return ball;
  }

  const cape = board.held(CAPE);
  const wearer = cape ? capeTarget(board, best?.name === LILLIES) : null;
  if (cape && wearer !== null && canAttachTool(state, me, cape, wearer))
    return because("wall: Hero's Cape", {
      type: 'AttachTool',
      player: me,
      cardId: cape,
      target: wearer,
    } as Action);

  // A Crustle ready to attack that healing keeps standing stays: leaving would cost its Energy and the attack.
  if (active?.card.name === board.wall && board.short(active) <= 0) {
    const kept = heal(board, true);
    if (kept) return kept;
  }

  const up = state.turnNumber > 1 && quiet(() => moveUp(board));
  if (up) return healLeaving(board) ?? (mayDraw ? draw() : moveUp(board)!);

  const attach = state.turnFlags.energyAttached ? null : wallAttach(board);
  // Hilda, when she comes after this Energy anyway: she may find the one that is missing.
  if (attach?.type === 'AttachEnergy' && board.held(HILDA)) {
    const then = applyAction(state, attach);
    if (then !== state && supporter(new Board(then, me))?.name === HILDA) {
      const first = trainer(board, HILDA, HILDA);
      if (first) return first;
    }
  }
  if (attach) return because('wall: Energy', attach);

  const healed = heal(board);
  if (healed) return healed;

  const place = stadium(board);
  if (place) return place;

  if (best)
    return because(`wall: ${best.name}`, {
      type: 'UseTrainer',
      player: me,
      cardId: best.id,
    } as Action);
  if (mayDraw) return draw();

  // The attack that takes the most; else a turn that would end anyway fetches a Basic with Lumiose City.
  const [attack] = usableAttacks(state, me)
    .map((entry) => ({ ...entry, outcome: attackOutcome(state, me, entry) }))
    .sort((a, b) => compareOutcomes(b.outcome, a.outcome) || b.attack.damage - a.attack.damage);
  const useful =
    attack &&
    (active!.card.name !== AZURILL || side.bench.length > 0) &&
    (active!.card.name !== board.base || board.count(board.wall, side.deck) > 0);
  const lumiose =
    stadiumEffectName(state) === LUMIOSE && stadiumEffectUnavailableReason(state, me) === null;

  // Never alone in front: anything goes down rather than lose to one Knock Out.
  if (side.bench.length === 0 && !board.lastStand)
    for (const name of [AZURILL, board.tank]) {
      const holds = !!active && board.holds(active);
      // (One brought up by Boss's Orders would be their last Prizes.)
      if (name === board.tank && board.theirPrizes <= 3 && holds) continue;
      const cardId = board.held(name);
      if (!cardId || !canPlayBasicToBench(state, me, cardId)) continue;
      // No Mega Kangaskhan ex behind a Crustle that holds next turn, however many Prizes they need
      if (name === board.tank && !board.tankFirst && active?.card.name === board.wall && holds)
        continue;
      // Lumiose City fetches a Dwebble instead.
      if (
        name === board.tank &&
        !board.tankFirst &&
        lumiose &&
        !useful &&
        board.count(board.base, side.deck) > 0
      )
        break;
      return because('wall: bench, not to stand alone', {
        type: 'PlayBasicToBench',
        player: me,
        cardId,
      } as Action);
    }

  if (useful)
    return because('wall: attack', {
      type: 'Attack',
      player: me,
      attackIndex: attack.index,
      benchSource: attack.benchSource,
    } as Action);
  // (With no Dwebble left it would add a Mega Kangaskhan ex: only for one that is alone.)
  if (
    lumiose &&
    !board.lastStand &&
    (side.bench.length === 0 ||
      (board.lineShort > 0 && board.count(board.base, side.deck) > 0))
  )
    return because('wall: Lumiose City, the turn is over anyway', {
      type: 'UseStadium',
      player: me,
    } as Action);
  return because('wall: end the turn', { type: 'EndTurn', player: me } as Action);
}

/** What a wall deck takes from a deck search. */
export function wallSearch(state: GameState, me: PlayerId): Action | null {
  const search = state.pendingSearch;
  if (!search || search.player !== me || search.deckOwner) return null;
  const board = new Board({ ...state, pendingSearch: null }, me);
  const { side } = board;
  const { max } = searchLimits(state, search);
  const picks: number[] = [];
  const picked = (name: string) => picks.filter((i) => nameOf(side.deck[i]) === name).length;
  const want = (id: string): number => {
    const card = CARD_DB[id];
    const { name } = card;
    if (card.supertype === 'Pokemon') {
      // The last Crustle stays in the deck for the Active Dwebble's Ascension.
      const forAscension =
        board.freshFront &&
        (board.ascends || search.source === HILDA) &&
        search.destination === 'hand' &&
        board.count(board.wall, side.deck) - picked(name) <= 1;
      if (name === board.wall && forAscension) return 0;
      if (name === board.wall)
        return board.inPlay(board.base) > board.count(board.wall) + picked(name) ? 100 : 40;
      if (name === board.base)
        return 80 - 20 * (board.inPlay(board.base, board.wall) + picked(name) + board.count(name));
      if (name === board.tank) return board.mayBenchTank && !board.held(name) ? 45 : 2;
      if (
        name === AZURILL &&
        search.source === LUMIOSE &&
        side.bench.length === 0 &&
        !board.tankFirst
      )
        return 3; // before a Mega Kangaskhan ex, when no Dwebble is left
      if (name === AZURILL && search.source === POFFIN && side.bench.length === 0)
        return picked(board.base) === 0 ? 3 : 0; // no Dwebble left: a body for the Bench
      return search.destination === 'bench' ? 0 : 1;
    }
    if (card.supertype === 'Energy') {
      const grass = board.mine.some(
        ({ pokemon }) =>
          [board.wall, board.base].includes(pokemon.card.name) &&
          !pokemon.energyCards.some((e) => nameOf(e) === GRASS),
      );
      if (name === GRASS) return grass && !board.held(GRASS) ? 60 : 20;
      if (name === MIST) return effectAttackers(board) && !board.held(MIST) ? 90 : 30;
      return 32;
    }
    return search.source === PETREL
      ? trainerWant(board, name)
      : 1 + supporterScore(board, name, false);
  };
  const choices = searchChoices(state, search).filter((choice) => choice.valid);
  while (picks.length < max) {
    const [next] = choices
      .filter(
        ({ index }) =>
          !picks.includes(index) &&
          picksFitModes(
            search,
            [...picks, index].map((i) => side.deck[i]),
          ) &&
          (!search.distinct ||
            !picks.some(
              (i) =>
                distinctKey(CARD_DB[side.deck[i]], search) ===
                distinctKey(CARD_DB[side.deck[index]], search),
            )),
      )
      .map(({ index, cardId }) => ({ index, value: want(cardId) }))
      .sort((a, b) => b.value - a.value);
    if (!next || (next.value <= 0 && picks.length >= searchLimits(state, search).min)) break;
    picks.push(next.index);
  }
  return because(`wall: search ${search.source}`, {
    type: 'ResolveSearch',
    player: me,
    picks,
  } as Action);
}

/** A wall deck's answer to a choice, or null to leave it to the shared rules. */
export function wallChoice(state: GameState, me: PlayerId, choice: PendingChoice): number[] | null {
  const board = new Board({ ...state, pendingChoice: null }, me);
  const { side } = board;
  if (choice.handler === 'bossOrders') {
    // (The Supporter has been played: the same reading that chose it.)
    const slot = gustSlot(board)?.slot;
    const index = choice.options.findIndex((o) => o.kind === 'pokemon' && o.slot === slot);
    return index >= 0 ? [index] : null;
  }
  if (choice.handler === 'switchOwn') {
    const scored = choice.options
      .map((option, index) => ({
        index,
        score:
          option.kind === 'pokemon' && typeof option.slot === 'number'
            ? frontScore(board, { pokemon: side.bench[option.slot], spot: option.slot })
            : -Infinity,
      }))
      .sort((a, b) => b.score - a.score);
    return [scored[0].index];
  }
  if (choice.handler === 'ultraBallDiscard') {
    const give = (id: string): number => {
      const name = nameOf(id);
      // The first Rice Balls make the later ones heal more.
      if (name === RICE_BALL) return 90 - 45 * board.count(RICE_BALL, side.discard);
      if ([PRISM, FESTIVAL, LUMIOSE].includes(name)) return 80;
      if (name === AZURILL) return 85;
      if (name === board.tank) return board.mayBenchTank ? 20 : 88;
      if (name === POFFIN) return board.lineShort > 0 ? 0 : 75;
      if (name === board.wall || name === board.base || name === CAPE || name === GRASS) return 0;
      if (board.count(name) > 1) return 55;
      return CARD_DB[id].supertype === 'Energy' ? 10 : 35;
    };
    return choice.options
      .map((option, index) => ({ index, score: option.kind === 'hand' ? give(option.cardId) : -1 }))
      .sort((a, b) => b.score - a.score)
      .slice(0, choice.min)
      .map((entry) => entry.index);
  }
  return null;
}

/** Who goes up after a Knock Out. */
export function wallPromotion(state: GameState, me: PlayerId): number {
  // (Read as the bot's own turn to come: an Energy in hand can still go on.)
  const board = new Board(
    { ...state, turnFlags: { ...state.turnFlags, energyAttached: false } },
    me,
  );
  return board.side.bench
    .map((pokemon, index) => ({ index, score: frontScore(board, { pokemon, spot: index }) }))
    .sort((a, b) => b.score - a.score)[0].index;
}

/** Where an Energy an effect attaches goes (Azurill). */
export function wallHeld(state: GameState, me: PlayerId): Action | null {
  const held = state.pendingAttach;
  if (!held || held.player !== me) return null;
  const board = new Board({ ...state, pendingAttach: null }, me);
  const spots = board.mine
    .map(({ spot }) => spot)
    .filter((spot) => !held.benchOnly || spot !== 'active');
  const found = wallAttach(board, held.cards, spots);
  if (found?.type !== 'AttachEnergy') return null;
  return {
    type: 'ResolveAttach',
    player: me,
    card: held.cards.indexOf(found.cardId),
    target: found.target,
  };
}

/** Whether this side's plan is a wall deck's. */
export const isWallDeck = (state: GameState, me: PlayerId): boolean => !!planFor(state, me)?.wall;
