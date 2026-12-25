import {
  applyAction,
  canAttachEnergy,
  canPlayBasicToBench,
  canPlayTrainer,
  retreatUnavailableReason,
  type Action,
} from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import { remainingHp } from '../../engine/damage';
import { estimateAttackDamage } from '../../engine/effects';
import { isTera, retreatCostOf } from '../../engine/passives';
import type { GameState, PlayerId, PokemonInPlay } from '../../engine/types';
import { actingPlayer, greedyAction } from '../bot';
import { canFetch } from '../canFetch';
import { matches } from '../conditions';
import { betterHome, idleEnergy } from '../idleEnergy';
import { drawsOnly } from '../abilityKind';
import { readiesEvolution } from '../moves';
import { hasEnergyToAttack, planFor } from '../plan';
import { DISCARD_COST, purposesOf, usableAttacks } from '../situation';
import { threatNextTurn } from '../threat';
import { actionText, inPlayOf, type StartOptions } from './gameReplay';
import { crowdedOut, moverKnockOut, thrownAway } from './missedAttack';
import { deadFind, evolvedAway } from './lostValue';
import { hardest, lockedForNothing, mutedAbility, twinEnergy, twinSupporter, uncurtained } from './idleMoves';
import { danceLeft, slowPromotion, toBench, unfedAttack } from './idleTurns';
import { aceSpecPaid, fetchMissed, lesserGust, nothingHeld } from './lesserPicks';
import { suspects, type Suspect } from './leftovers';
import {
  evolvedIntoLoss,
  falls,
  freeSearchPaid,
  gustedLeaver,
  healHeld,
  poffinLeft,
  ruinedBench,
  switchHeld,
  uselessFind,
} from './keptCosts';
import { createInitialState } from '../../engine/actions';

/**
 * Misplay counters: plays a recorded game back and flags moves that are likely mistakes, with no win-rate noise. Each
 * kind has a weight (how sure a flag is to be a real misplay, and how much it costs): the digest
 * (scripts/tune-digest.mjs) counts them per 100 games and lists the heaviest turns of the lost games to read.
 *
 * A flag is a lead, not a verdict: an unattached Energy can be a plan holding it back. Add a kind here when a misplay
 * found by reading games can be told from the moves alone, so the next deck gets checked for it too.
 */
export const KINDS = {
  missedWin: { weight: 10, about: 'another attack this turn won the game' },
  missedKO: { weight: 5, about: 'another attack (or attacking at all) took more Prizes this turn' },
  deckOut: { weight: 5, about: 'lost by drawing from an empty deck' },
  benchOut: { weight: 3, about: 'lost with no Pokemon left to promote' },
  leftAlone: {
    weight: 6,
    about: 'ended a turn with an empty Bench and a Basic in hand that could go down, and lost with no Pokemon left to promote',
  },
  overkill: { weight: 3, about: 'damage put on a Pokemon already at 0 HP' },
  idleRetreat: {
    weight: 2,
    about:
      "paid Energy to retreat, ended the turn without attacking, and the opponent's next turn couldn't have Knocked Out the Pokemon that left",
  },
  gustNoPrize: { weight: 2, about: "played a gust (Boss's Orders...) and took no Prize that turn" },
  searchedThenDiscarded: { weight: 2, about: 'discarded a card it searched for the same turn' },
  missedMover: {
    weight: 3,
    about:
      "an Ability that moves damage counters (Adrena-Brain) could Knock Out a Pokemon, ready or one Energy from the hand away, and it didn't",
  },
  thrownAway: {
    weight: 3,
    about: 'no attack this turn, and a card paid as a cost would have brought the Pokemon for one',
  },
  crowdedOut: {
    weight: 3,
    about:
      'no attack this turn: something benched this turn took the space of a Pokemon in hand that would have given one',
  },
  upThenRetreated: {
    weight: 2,
    about: 'brought a Pokemon up with a card or an Ability, then retreated it the same turn',
  },
  promotedThenPaid: {
    weight: 2,
    about:
      'chose the new Active in its own turn (after Run Away Draw), then paid Energy to retreat it to a Pokemon that was on the Bench to choose',
  },
  emptySupporter: {
    weight: 2,
    about: 'played a Supporter that searches the deck and took nothing (not one the deck wants in its discard pile, nor with a Stadium used that turn, like Team Rocket\'s Factory)',
  },
  passWithAttack: { weight: 1, about: 'ended the turn with an attack available' },
  wornAttacker: {
    weight: 3,
    about:
      'attacked with a Pokemon worth 2 Prizes or more that their next attack Knocked Out, with a copy on the Bench that could make the same attack and would have survived',
  },
  retreatSpent: {
    weight: 2,
    about:
      'retreated into a Pokemon with no attack and ended the turn, while another on the Bench had the Energy to attack',
  },
  wastedCounters: {
    weight: 1,
    about:
      "moved damage counters onto their Active, which the turn's attack Knocked Out without them (not against a deck that moves counters back)",
  },
  discardedThenSearched: {
    weight: 1,
    about: 'searched the deck for a card it had discarded as a cost the same turn',
  },
  idleEnergy: {
    weight: 1,
    about:
      'attached an Energy that only pays (Basic, Neo Upper, Ignition), from the hand or from the deck by a card, that did nothing for the Pokemon it went on',
  },
  strayEnergy: {
    weight: 2,
    about:
      'put a Basic Energy, from the hand or by a card, on a Pokemon with no use for it while an attacker in play was short of one',
  },
  costlyRetreat: {
    weight: 2,
    about:
      'paid Energy to retreat with a card in hand that would have made the retreat free (Latias ex, Air Balloon)',
  },
  drawShuffled: {
    weight: 2,
    about:
      'drew with an Ability that does nothing else, then shuffled every card it drew back with a draw Supporter that was already in hand',
  },
  splitEnergy: {
    weight: 2,
    about:
      "the turn's Energy left a Pokemon short of its evolution's attack, with a copy of it in play that it would have made ready",
  },
  deadFind: {
    weight: 2,
    about:
      'searched the deck for an evolution with nothing to evolve, while the search could have taken one that had, or its Basic',
  },
  paidForFree: {
    weight: 2,
    about:
      'paid cards from the hand to search for a card (Ultra Ball), with a free search Item in hand that finds it too and was not played that turn',
  },
  supporterPaid: {
    weight: 2,
    about: 'discarded a draw or search Supporter as a cost, and played no Supporter that turn',
  },
  evolvedAway: {
    weight: 4,
    about: "evolved a Pokemon whose attack was the turn's Knock Out, and took fewer Prizes",
  },
  noAttachment: { weight: 1, about: 'ended the turn with no Energy attached while one could be' },
  supporterLeft: {
    weight: 1,
    about: 'ended the turn with no Supporter played while a draw Supporter could be',
  },
  readiedThenLeft: {
    weight: 3,
    about:
      'an Active that could attack for 150 or more left for one that did less, and no Prize was taken that turn',
  },
  twinEnergy: {
    weight: 2,
    about:
      'moved an Energy (Energy Switch) to a Pokemon that still could not attack, from one that was as near its own attack',
  },
  secondSupporter: {
    weight: 1,
    about: "an attack's search took a Supporter with a copy of it held or taken, while it could have taken another card",
  },
  mutedAbility: {
    weight: 2,
    about: 'benched Meowth ex while its Ability was switched off, with something else on the Bench',
  },
  lockedForNothing: {
    weight: 2,
    about:
      "Knocked Out the Active with an attack that can't be used next turn (Mega Brave), where another took the same Prizes",
  },
  uncurtained: {
    weight: 2,
    about:
      'ended the turn with Shaymin in hand and a space for it, and a Benched Pokemon that falls to their next attack on the Bench',
  },
  danceLeft: {
    weight: 1,
    about: 'ended the turn with a Teal Dance to use and a Grass for it, in hand or found by a card in hand that costs nothing',
  },
  slowPromotion: {
    weight: 3,
    about:
      'after a Knock Out, promoted a Pokemon with no attack for 50 or more and a retreat to pay, while another on the Bench Knocked Out their Active with its Energy and one from the hand, and took no Prize next turn',
  },
  lesserGust: {
    weight: 3,
    about:
      'brought up and Knocked Out a Pokemon with a gust, and left one as easy to Knock Out that had 2 Energy more and evolves into a big one',
  },
  fetchMissed: {
    weight: 2,
    about:
      "ended the turn with 2 cards or fewer and no Supporter in hand: the turn's Energy went on the Bench, and on the Active it paid for an attack that searches or draws",
  },
  aceSpecPaid: {
    weight: 2,
    about:
      'discarded an ACE SPEC card as a cost with another Item, Tool or Stadium in hand that the plan does not hold on to, or a Basic with no Bench space left',
  },
  activeUnfed: {
    weight: 2,
    about:
      "ended the turn without an attack: the Energy put on the Bench from the hand (the turn's attachment, Ripening Charge, Teal Dance) would have given the Active one for 90 or more, or one that searches the deck",
  },
  benchedToLose: {
    weight: 5,
    about:
      'benched a Pokemon that was Knocked Out on the Bench the next turn for the last Prizes, which the opponent did not have without it',
  },
  freeSearchPaid: {
    weight: 2,
    about: 'discarded a free Item that benches Pokemon (Buddy-Buddy Poffin) as a cost, with 3 Bench places free and another card left to pay with',
  },
  ruinedBench: {
    weight: 2,
    about: "benched a Basic into Risky Ruins' damage counters with another Stadium in hand to play first",
  },
  evolvedIntoLoss: {
    weight: 3,
    about:
      "evolved the Active into a Pokemon worth the opponent's last Prizes, which it was not before, ended the turn without attacking, and their next attack takes it",
  },
  healHeld: {
    weight: 3,
    about:
      "attacked with a Pokemon that their next attack Knocks Out, with a Wally's Compassion in hand that would have saved it for the same Prizes",
  },
  paidSwap: {
    weight: 2,
    about:
      'paid Energy to retreat a Pokemon that was not in danger and could take as many Prizes itself as the one that came up',
  },
  pickLeft: {
    weight: 2,
    about:
      'a search took fewer cards than it may and left a Basic Energy, with none in hand, and the turn ended with no Energy attached',
  },
  fewReturned: {
    weight: 1,
    about:
      'played Sacred Ash (up to 5 Pokemon) for 1 or 2, and searched for none of them that turn, or took fewer Energy with Energy Recycler than it could',
  },
  abilityLost: {
    weight: 3,
    about: 'evolved a Pokemon with a draw, search or Energy Ability (Metal Maker) that it could still have used first',
  },
  redCardAgain: {
    weight: 2,
    about: 'played Special Red Card into the 3 cards another one had just left them, or into 2 or fewer',
  },
  emptySearcher: {
    weight: 2,
    about: 'benched a Pokemon worth 2 Prizes whose search Ability (Metallic Signal) had nothing to find',
  },
  attackUnpaid: {
    weight: 4,
    about: 'put an Energy on the Bench that would have paid for an attack by the Active, which made none that turn',
  },
  gustUnneeded: {
    weight: 2,
    about: "Boss's Orders for a Pokemon that the attack picked and could Knock Out on the Bench (Cruel Arrow)",
  },
  emptiedDeck: {
    weight: 4,
    about: "a draw Ability took the deck's last card, and the turn ended without winning",
  },
  recoveredIdle: {
    weight: 1,
    about: 'Night Stretcher took back a Basic that was still in the hand at the end of the turn',
  },
  findShuffled: {
    weight: 2,
    about:
      'took a card with a search Ability (Boom Boom Groove) or Night Stretcher, then shuffled it back unplayed with a draw Supporter that was already in hand',
  },
  poffinLeft: {
    weight: 4,
    about:
      'left a lone Pokemon that their next attack Knocks Out, with a playable Buddy-Buddy Poffin in hand and a Basic for it in the deck',
  },
  gustedLeaver: {
    weight: 2,
    about:
      'brought up a Pokemon that leaves the Active Spot by its own Ability (Run Away Draw, Teleporter), and took no Prize',
  },
  switchHeld: {
    weight: 2,
    about: 'paid 2 or more Energy to retreat with a playable Switch in hand',
  },
  uselessFind: {
    weight: 2,
    about: 'searched the deck for the Stadium already in play, or for an Item that benches Pokemon (Buddy-Buddy Poffin) with a full Bench',
  },
} as const;

export type MisplayKind = keyof typeof KINDS;

export interface Flag {
  kind: MisplayKind;
  /** The move the flag is about (for a turn's end: its last move). */
  move: number;
  /** The first move of that turn. */
  turnStart: number;
  turn: number;
  player: PlayerId;
  detail: string;
}

const prizesTaken = (state: GameState, p: PlayerId) => 6 - state.players[p].prizes.length;
const opponentOf = (p: PlayerId): PlayerId => (p === 'player' ? 'bot' : 'player');

/** The card in hand that, played first, would have made this retreat free. */
function freesRetreat(state: GameState, me: PlayerId): string | null {
  const free = (action: Action) => {
    const next = applyAction(state, action);
    const { active } = next.players[me];
    return next !== state && !!active && retreatCostOf(next, me, active).cost === 0;
  };
  for (const cardId of new Set(state.players[me].hand)) {
    const card = CARD_DB[cardId];
    const frees = card.subtypes?.includes('Tool')
      ? free({ type: 'AttachTool', player: me, cardId, target: 'active' })
      : canPlayBasicToBench(state, me, cardId) &&
        free({ type: 'PlayBasicToBench', player: me, cardId });
    if (frees) return card.name;
  }
  return null;
}

/** Plays `first` and then the bot for both sides until the opponent's turn starts: the Prizes it took, and the winner. */
function playOut(
  state: GameState,
  me: PlayerId,
  first: Action,
): { prizes: number; won: boolean } | null {
  let s = applyAction(state, first);
  if (s === state) return null;
  for (let i = 0; i < 80 && s.phase !== 'game-over'; i += 1) {
    if (s.turn !== me && s.phase === 'main' && !s.pendingChoice && !s.pendingSearch) break;
    const next = applyAction(s, greedyAction(s, actingPlayer(s)));
    if (next === s) break;
    s = next;
  }
  return { prizes: prizesTaken(s, me) - prizesTaken(state, me), won: s.winner === me };
}

/** The attacks the Active could make now, played out: the most Prizes, and whether one wins. */
function attackOptions(state: GameState, me: PlayerId) {
  const active = state.players[me].active;
  const out: { name: string; prizes: number; won: boolean }[] = [];
  active?.card.attacks?.forEach((attack, attackIndex) => {
    const result = playOut(state, me, { type: 'Attack', player: me, attackIndex });
    if (result) out.push({ name: attack.name, ...result });
  });
  return out;
}

/** Every one of these cards is still there (copies counted). */
function hasAll(hand: string[], cards: string[]): boolean {
  const left = hand.slice();
  return cards.every((id) => {
    const at = left.indexOf(id);
    if (at >= 0) left.splice(at, 1);
    return at >= 0;
  });
}

/** The board with this Benched Pokemon as the Active, and the Active in its place. */
function inFront(state: GameState, me: PlayerId, pokemon: PokemonInPlay): GameState {
  const side = state.players[me];
  const bench = side.bench.map((p) => (p === pokemon ? side.active! : p));
  return { ...state, players: { ...state.players, [me]: { ...side, active: pokemon, bench } } };
}

/** The damage this Benched Pokemon would do as the Active with each attack it could use (of that number only). */
function hitsFromFront(
  state: GameState,
  me: PlayerId,
  pokemon: PokemonInPlay,
  attackIndex?: number,
): { damage: number; text: string }[] {
  if (!state.players[me].active) return [];
  const board = inFront(state, me, pokemon);
  return (pokemon.card.attacks ?? []).flatMap((attack, index) =>
    (attackIndex === undefined || attackIndex === index) &&
    applyAction(board, { type: 'Attack', player: me, attackIndex: index }) !== board
      ? [
          {
            damage: estimateAttackDamage(board, me, { attack, source: pokemon }, 'active'),
            text: attack.text ?? '',
          },
        ]
      : [],
  );
}

/** An attack worth staying for: not one for 10 or nothing, unless it uses another attack (Seek Inspiration). */
const worthwhile = (hit: { damage: number; text: string }): boolean =>
  hit.damage >= 30 || /use it as this attack/i.test(hit.text);

function energyCouldGo(state: GameState, me: PlayerId): string | null {
  const side = state.players[me];
  const targets: ('active' | number)[] = ['active', ...side.bench.map((_, i) => i)];
  for (const id of side.hand) {
    if (CARD_DB[id].supertype !== 'Energy') continue;
    if (targets.some((t) => canAttachEnergy(state, me, id, t))) return CARD_DB[id].name;
  }
  return null;
}

/** An Ability that moves counters onto the other side (Adrena-Brain): counters left on the Bench can come back. */
const MOVES_COUNTERS = /move .*damage counters from 1 of your Pok.mon to 1 of your opponent's/;
const movesCounters = (state: GameState, p: PlayerId): boolean => {
  const { hand, deck, discard, prizes } = state.players[p];
  const cards = [...hand, ...deck, ...discard, ...prizes].map((id) => CARD_DB[id]);
  return [...cards, ...inPlayOf(state, p).map((x) => x.card)].some((card) =>
    card.abilities?.some((ability) => MOVES_COUNTERS.test(ability.effect)),
  );
};

const countNames = (ids: string[]) => {
  const out = new Map<string, number>();
  for (const id of ids) out.set(CARD_DB[id].name, (out.get(CARD_DB[id].name) ?? 0) + 1);
  return out;
};

/** The cards (by name) that left `p`'s hand for the discard pile between two states. */
function handToDiscard(before: GameState, after: GameState, p: PlayerId): string[] {
  const handWas = countNames(before.players[p].hand);
  const handNow = countNames(after.players[p].hand);
  const pileWas = countNames(before.players[p].discard);
  const pileNow = countNames(after.players[p].discard);
  const out: string[] = [];
  for (const [card, n] of handWas) {
    const left = n - (handNow.get(card) ?? 0);
    const added = (pileNow.get(card) ?? 0) - (pileWas.get(card) ?? 0);
    for (let i = 0; i < Math.min(left, added); i += 1) out.push(card);
  }
  return out;
}

/**
 * A card found again after it was paid as a cost, with nothing lost by it: the plan pays with it on purpose, or it is a
 * Stadium or Tool for Secret Box's own pick of that kind with no other one left in the deck, or the Ultra Ball that
 * finds what another Item can't (see `takesBack` in bot.ts).
 */
function paidOnPurpose(state: GameState, p: PlayerId, id: string): boolean {
  const plan = planFor(state, p);
  if (plan?.priorities?.discard?.some((entry) => matches(plan, entry.card, id))) return true;
  if (state.pendingSearch?.source !== 'Secret Box') return false;
  const { name, subtypes } = CARD_DB[id];
  if (name === 'Ultra Ball') return true;
  const kind = ['Stadium', 'Tool'].find((k) => subtypes?.includes(k));
  return (
    !!kind &&
    !state.players[p].deck.some(
      (other) => CARD_DB[other].name !== name && CARD_DB[other].subtypes?.includes(kind),
    )
  );
}

/**
 * The misplays of a whole game. `who` limits the scan to one side (both when left out). Plays the bot to judge
 * alternatives, so run it on the build that played the game: another build may play them differently.
 */
export function scanGame(
  seed: number,
  options: StartOptions,
  moves: Action[],
  who?: PlayerId,
): { flags: Flag[]; final: GameState } {
  const flags: Flag[] = [];
  let state = createInitialState(seed, options);
  let turnStart = 0;
  let turnKey = '';
  let searched: string[] = [];
  // A retreat this turn that cost Energy: its move, and the Pokemon that went to the Bench.
  let paidRetreat: { move: number; id: string } | null = null;
  // Such a retreat with no attack after it, judged at the end of the opponent's next turn: a pivot that shelters a
  // Pokemon (Kadabra behind a Dunsparce, to evolve next turn) is not flagged, so it is flagged only when the
  // Pokemon that left the Active Spot was in no danger, both by the threat model at the end of the turn and by the
  // attack the opponent actually made next (Solar Transfer can power an Ogerpon the threat model counts as short).
  let idle: (Omit<Flag, 'kind' | 'detail'> & { id: string; name: string; danger: boolean }) | null =
    null;
  const settleIdle = () => {
    if (idle && !idle.danger) {
      const { move, turnStart: start, turn, player, name } = idle;
      flags.push({
        kind: 'idleRetreat',
        move,
        turnStart: start,
        turn,
        player,
        detail: `${name} was in no danger`,
      });
    }
    idle = null;
  };
  // The cards paid as a cost this turn, the Pokemon benched, and the one an effect brought up.
  let paid: string[] = [];
  // Flags kept until the turn passes: not made when the hand was shuffled away after, or the turn won the game.
  // (An Item from Secret Box counts either way: another Item could have been picked and played first.)
  let takenBack: { flag: Flag; boxItem: boolean }[] = [];
  let swapped: Flag[] = [];
  const settleTurn = () => {
    for (const { flag: found } of takenBack)
      if (found.kind !== 'deadFind' || state.phase !== 'game-over') flags.push(found);
    if (state.phase !== 'game-over') flags.push(...swapped);
    takenBack = [];
    swapped = [];
  };
  let benchedNow: string[] = [];
  // Who was in play as this turn began, and the Pokemon the other side benched in the turn before (see `benchedToLose`).
  let opening: GameState | null = null;
  let benchedBefore: { id: string; move: number; turnStart: number; turn: number }[] = [];
  let benchedThis: typeof benchedBefore = [];
  let broughtUp: string | null = null;
  // The new Active chosen in the middle of the turn, and who else could have been (see `promotedThenPaid`).
  let chosen: { id: string; others: string[] } | null = null;
  // What free Abilities drew this turn with a hand-shuffling Supporter already held (see `drawShuffled`).
  let drawn: { move: number; name: string; cards: string[]; held: string[] }[] = [];
  // The cards a search Ability or Night Stretcher took with such a Supporter already held (see `findShuffled`).
  let finds: { move: number; name: string; card: string; copies: number; held: string[] }[] = [];
  let finder: string | null = null;
  // The Knock Out by moved counters seen this turn: the first move it was there at.
  let energised: string | null = null; // the Pokemon the turn's Energy went on
  let mover: {
    move: number;
    turn: number;
    id: string;
    player: PlayerId;
    turnStart: number;
    energy: boolean;
    prizes: number;
    detail: string;
  } | null = null;
  // A gust played this turn: flagged when the turn passes with no Prize taken.
  let gust: { at: Omit<Flag, 'kind' | 'detail'>; card: string; prizes: number } | null = null;
  // The Pokemon a gust brought up in place of a better one (see `lesserGust`), and the attack the turn's Energy missed.
  let lesser: { flag: Flag; id: string } | null = null;
  let fetch: { move: number; attack: string } | null = null;
  const settleGust = () => {
    if (lesser && state.phase !== 'game-over') {
      const { id, flag: found } = lesser;
      const foe = opponentOf(found.player);
      if (!inPlayOf(state, foe).some((x) => x.instanceId === id)) flags.push(found);
    }
    lesser = null;
    if (gust && prizesTaken(state, gust.at.player) === gust.prizes)
      flags.push({ kind: 'gustNoPrize', detail: gust.card, ...gust.at });
    gust = null;
  };
  // An evolution that took the turn's Knock Out out of reach: flagged when the turn takes fewer Prizes than that.
  let evolved: { at: Omit<Flag, 'kind'>; prizes: number } | null = null;
  const settleEvolved = () => {
    if (evolved && prizesTaken(state, evolved.at.player) < evolved.prizes)
      flags.push({ kind: 'evolvedAway', ...evolved.at });
    evolved = null;
  };
  // Damage counters an Ability put on their Active this turn, before the attack: on whom, how many, the first move.
  let moved: { id: string; counters: number; move: number } | null = null;
  // The attack of this turn, while a copy on the Bench could have made it (see `wornAttacker`): judged by the reply.
  let worn: (Omit<Flag, 'kind' | 'detail'> & { id: string; name: string; fresh: string[] }) | null =
    null;
  // Energy put where it does nothing this turn: flagged once the turn has passed without winning the game, and with
  // `forAttack` (Ignition Energy, or a Pokemon that couldn't attack yet) only when the Pokemon didn't attack with it.
  let idles: { flag: Flag; id?: string; forAttack: boolean }[] = [];
  const settleIdles = (won: PlayerId | null) => {
    for (const { flag: found, id, forAttack } of idles)
      if (won !== found.player && !(forAttack && id === attacker)) flags.push(found);
    idles = [];
  };
  // (Judged once the turn has passed: an attack that asks something, like Night Joker, takes its Prize after.)
  let attacker: string | null = null;
  const settleMover = () => {
    if (mover) {
      const { energy, prizes, id, player, ...at } = mover;
      const still = inPlayOf(state, opponentOf(player)).find((x) => x.instanceId === id);
      // (With the turn's Energy on the Pokemon that then took a Prize, there was no Prize to gain by it.)
      const traded = energy && prizesTaken(state, player) > prizes && energised === attacker;
      if (still && !traded && state.phase !== 'game-over')
        flags.push({ kind: 'missedMover', player, ...at });
    }
    mover = null;
  };
  // The last card with a discard cost played this turn, the free searches that would have done, the Supporters paid.
  let bought: GameState | null = null;
  let free: { card: string; move: number; detail: string }[] = [];
  let supporters: { move: number; detail: string }[] = [];
  // The Energy put on the Bench from the hand this turn (see `activeUnfed`).
  let benchFed: ReturnType<typeof toBench>[] = [];
  // A promotion between turns that left a ready attacker on the Bench: flagged when that player's next turn takes no Prize.
  let slow: { flag: Flag; prizes: number } | null = null;
  // An Active that could hit hard and left this turn (see `readiedThenLeft`).
  // A retreat paid with Energy by a Pokemon that had a Knock Out itself (see `paidSwap`), and an evolution into the last
  // Prizes (`evolvedIntoLoss`): judged at the end of the turn.
  let swap: { move: number; name: string; prizes: number; before: number } | null = null;
  let risky: { move: number; name: string } | null = null;
  let armedOut: { move: number; name: string; damage: number; prizes: number } | null = null;
  /** By side, the turn it last ended with an empty Bench and a Basic to bench. */
  const alone: Partial<Record<PlayerId, Flag>> = {};
  // What a move of this turn left unused, judged at the end of it (see leftovers.ts).
  let leftovers: { move: number; suspect: Suspect; searches: number }[] = [];
  const watch = (p: PlayerId) => !who || who === p;
  const flag = (kind: MisplayKind, move: number, player: PlayerId, detail: string) =>
    flags.push({ kind, move, turnStart, turn: state.turnNumber, player, detail });

  for (let m = 0; m < moves.length; m += 1) {
    const action = moves[m];
    const key = `${state.turn}:${state.turnNumber}`;
    if (state.phase === 'main' && key !== turnKey) {
      if (slow && state.turn !== slow.flag.player && state.turnNumber > slow.flag.turn) {
        if (prizesTaken(state, slow.flag.player) === slow.prizes) flags.push(slow.flag);
        slow = null;
      }
      turnKey = key;
      turnStart = m;
      opening = state;
      benchedBefore = benchedThis;
      benchedThis = [];
      searched = [];
      paidRetreat = null;
      moved = null;
      if (worn && state.turn === worn.player) worn = null;
      settleTurn();
      paid = [];
      bought = null;
      free = [];
      supporters = [];
      benchFed = [];
      armedOut = null;
      swap = null;
      risky = null;
      benchedNow = [];
      broughtUp = null;
      chosen = null;
      drawn = [];
      finds = [];
      leftovers = [];
      settleMover();
      settleIdles(null);
      energised = null;
      fetch = null;
      attacker = null;
      settleGust();
      settleEvolved();
      if (idle && state.turn === idle.player) settleIdle();
    }
    const p = action.player;
    const mine = state.phase === 'main' && p === state.turn && watch(p);
    const ending =
      mine &&
      (action.type === 'EndTurn' || action.type === 'Attack') &&
      !state.pendingChoice &&
      !state.pendingSearch &&
      !state.pendingAttach &&
      !state.pendingConfirm;

    // (Asked where the Energy of the turn goes, and at the end of it.)
    if (mine && !mover && (ending || action.type === 'AttachEnergy')) {
      const seen = moverKnockOut(state, p);
      if (seen)
        mover = {
          move: m,
          turn: state.turnNumber,
          player: p,
          turnStart,
          energy: seen.energy,
          prizes: prizesTaken(state, p),
          id: seen.falls.instanceId,
          detail: `${seen.mover.card.name}${seen.energy ? ' with one Energy' : ''} Knocks Out ${seen.falls.card.name}`,
        };
    }
    if (action.type === 'Promote' && state.phase === 'promotion' && state.turn !== p && watch(p)) {
      const detail = slowPromotion(state, p, action.benchIndex);
      if (detail)
        slow = {
          flag: { kind: 'slowPromotion', move: m, turnStart, turn: state.turnNumber, player: p, detail },
          prizes: prizesTaken(state, p),
        };
    }
    if (mine) benchFed.push(toBench(state, p, action));
    if (ending) {
      attacker = action.type === 'Attack' ? (state.players[p].active?.instanceId ?? null) : null;
      if (action.type === 'EndTurn' && state.turnNumber > 1) {
        const lost = thrownAway(state, p, paid);
        if (lost) flag('thrownAway', m, p, `${lost.card}, which brings ${lost.brings}`);
        const crowd = crowdedOut(state, p, benchedNow);
        if (crowd)
          flag(
            'crowdedOut',
            m,
            p,
            `${crowd.took.join(', ')} benched, ${crowd.from.join(', ')} held`,
          );
      }
      const attacks = attackOptions(state, p);
      const unfed =
        action.type === 'EndTurn' && state.turnNumber > 1 && !attacks.length && !planFor(state, p)?.wall
          ? unfedAttack(state, p, benchFed)
          : null;
      if (unfed) flag('activeUnfed', m, p, unfed);
      const played = playOut(state, p, action);
      const out = armedOut as { move: number; name: string; damage: number; prizes: number } | null;
      if (out && prizesTaken(state, p) + (played?.prizes ?? 0) === out.prizes && !played?.won) {
        const does = action.type === 'Attack' ? hardest(state, p) : 0;
        if (does < out.damage) flag('readiedThenLeft', out.move, p, `${out.name} for ${out.damage}, then ${does}`);
      }
      const best = attacks.reduce<(typeof attacks)[number] | null>(
        (a, b) => (!a || b.prizes > a.prizes || (b.won && !a.won) ? b : a),
        null,
      );
      const what = actionText(state, action);
      const paidFor = swap as { move: number; name: string; prizes: number; before: number } | null;
      if (
        paidFor &&
        !played?.won &&
        prizesTaken(state, p) + (played?.prizes ?? 0) <= paidFor.before + paidFor.prizes
      )
        flag('paidSwap', paidFor.move, p, `${paidFor.name} took ${paidFor.prizes} itself`);
      const grown = risky as { move: number; name: string } | null;
      const front = state.players[p].active;
      if (grown && action.type === 'EndTurn' && front?.card.name === grown.name && falls(state, p, front))
        flag('evolvedIntoLoss', grown.move, p, grown.name);
      const heal = action.type === 'Attack' && !played?.won ? healHeld(state, p) : null;
      if (heal) {
        const healed = playOut(state, p, { type: 'UseTrainer', player: p, cardId: heal });
        if (healed && healed.prizes >= (played?.prizes ?? 0) && healed.prizes > 0)
          flag('healHeld', m, p, `${front!.card.name}, ${front!.damageCounters * 10} damage`);
      }
      if (!played?.won) {
        const left = poffinLeft(state, p);
        if (left) flag('poffinLeft', m, p, left);
        const leaver = gust && prizesTaken(state, p) + (played?.prizes ?? 0) === gust.prizes;
        if (gust && leaver) {
          const up = gustedLeaver(state, p);
          if (up) flag('gustedLeaver', gust.at.move, p, up);
        }
      }
      const locked =
        action.type === 'Attack' && !played?.won ? lockedForNothing(state, p, action) : null;
      if (locked) flag('lockedForNothing', m, p, locked);
      const dance = !played?.won && state.turnNumber > 1 ? danceLeft(state, p) : null;
      if (dance) flag('danceLeft', m, p, dance);
      if (!played?.won && uncurtained(state, p)) flag('uncurtained', m, p, 'Shaymin held');
      if (played && best) {
        if (best.won && !played.won) flag('missedWin', m, p, `${best.name} wins; played ${what}`);
        else if (best.prizes > played.prizes)
          flag(
            'missedKO',
            m,
            p,
            `${best.name} takes ${best.prizes}; played ${what} (${played.prizes})`,
          );
      }
      const fetching = fetch as { move: number; attack: string } | null;
      if (action.type === 'EndTurn' && fetching && nothingHeld(state, p))
        flag('fetchMissed', fetching.move, p, fetching.attack);
      if (action.type === 'EndTurn' && attacks.length && !(best && best.prizes > 0))
        flag('passWithAttack', m, p, `could use ${attacks.map((a) => a.name).join(', ')}`);
      const left: PokemonInPlay | null | undefined =
        paidRetreat && state.players[p].bench.find((x) => x.instanceId === paidRetreat!.id);
      if (action.type === 'EndTurn' && paidRetreat && left)
        idle = {
          move: paidRetreat.move,
          turnStart,
          turn: state.turnNumber,
          player: p,
          id: left.instanceId,
          name: left.card.name,
          danger: threatNextTurn(state, p, left) >= remainingHp(left, state),
        };
      if (
        action.type === 'EndTurn' &&
        state.turnFlags.retreated &&
        state.turnNumber > 1 &&
        !attacks.length &&
        !planFor(state, p)?.wall
      ) {
        const armed = state.players[p].bench.find((x) =>
          hitsFromFront(state, p, x).some(worthwhile),
        );
        if (armed) flag('retreatSpent', m, p, `${armed.card.name} was ready on the Bench`);
      }
      if (action.type === 'Attack' && action.benchSource === undefined) {
        const active: PokemonInPlay | null = state.players[p].active;
        const bench: PokemonInPlay[] = state.players[p].bench;
        const attack = active?.card.attacks?.[action.attackIndex];
        const foe = state.players[opponentOf(p)].active;
        if (active && attack && foe && moved?.id === foe.instanceId) {
          const damage = estimateAttackDamage(state, p, { attack, source: active }, 'active');
          const elsewhere = state.players[opponentOf(p)].bench.length > 0;
          if (
            elsewhere &&
            !played?.won &&
            damage >= remainingHp(foe, state) + moved.counters * 10 &&
            !movesCounters(state, opponentOf(p))
          )
            flag('wastedCounters', moved.move, p, `${moved.counters} on ${foe.card.name}`);
        }
        // (The same Knock Out, or as much damage.)
        const does =
          active && attack
            ? estimateAttackDamage(state, p, { attack, source: active }, 'active')
            : 0;
        const enough = Math.min(does, foe ? remainingHp(foe, state) : 0);
        const fresh: PokemonInPlay[] = bench.filter(
          (x) =>
            x.card.name === active?.card.name &&
            hitsFromFront(state, p, x, action.attackIndex).some((hit) => hit.damage >= enough),
        );
        const leaves = bench.some((_, i) => retreatUnavailableReason(state, p, i) === null);
        if (
          active &&
          fresh.length > 0 &&
          leaves &&
          (active.card.prizeValue ?? 1) >= 2 &&
          !played?.won
        )
          worn = {
            move: m,
            turnStart,
            turn: state.turnNumber,
            player: p,
            id: active.instanceId,
            name: active.card.name,
            fresh: fresh.map((x) => x.instanceId),
          };
      }
      if (!played?.won)
        for (const { move, suspect, searches } of leftovers)
          if (suspect.test(state, searched.slice(searches))) flag(suspect.kind, move, p, suspect.detail);
      // (A deck that attacks from its discard pile pays on purpose: Dhelmise's Ultra Ball before Poké Pad.)
      if (!played?.won && !planFor(state, p)?.sneak) {
        for (const entry of free) flag('paidForFree', entry.move, p, entry.detail);
        // (Not when the turn took 2 Prizes or more: the search found the attacker for it.)
        if (!state.turnFlags.supporterPlayed && (played?.prizes ?? 0) < 2)
          for (const entry of supporters) flag('supporterPaid', entry.move, p, entry.detail);
      }
      const body =
        state.players[p].bench.length === 0 &&
        state.players[p].hand.find(
          (id) =>
            canPlayBasicToBench(state, p, id) &&
            // (Slowking's copy targets never go down, by its plan.)
            !planFor(state, p)?.benchOnly?.some((rule) => rule.strict && rule.card === CARD_DB[id].name),
        );
      alone[p] = body
        ? { kind: 'leftAlone', move: m, turnStart, turn: state.turnNumber, player: p, detail: `${CARD_DB[body].name} in hand` }
        : undefined;
      if (!state.turnFlags.energyAttached) {
        const energy = energyCouldGo(state, p);
        if (energy) flag('noAttachment', m, p, `${energy} in hand`);
      }
      if (!state.turnFlags.supporterPlayed && state.players[p].deck.length > 5) {
        const supporter = state.players[p].hand.find(
          (id) =>
            CARD_DB[id].subtypes?.includes('Supporter') &&
            purposesOf(id).some((x) => x === 'draw' || x === 'shuffleDraw') &&
            canPlayTrainer(state, p, id),
        );
        if (supporter) flag('supporterLeft', m, p, `${CARD_DB[supporter].name} in hand`);
      }
    }

    if (
      mine &&
      action.type === 'AttachEnergy' &&
      idleEnergy(state, p, action.target, action.cardId)
    )
      idles.push({
        flag: {
          kind: 'idleEnergy',
          move: m,
          turnStart,
          turn: state.turnNumber,
          player: p,
          detail: actionText(state, action),
        },
        id: (action.target === 'active'
          ? state.players[p].active
          : state.players[p].bench[action.target]
        )?.instanceId,
        forAttack: CARD_DB[action.cardId].name === 'Ignition Energy',
      });
    if (mine && (action.type === 'AttachEnergy' || action.type === 'ResolveAttach')) {
      const card =
        action.type === 'AttachEnergy' ? action.cardId : state.pendingAttach?.cards[action.card];
      // (Nor Sinister Surge's, which goes on a Mega Sharpedo ex for its 2 damage counters.)
      const surge =
        action.type === 'ResolveAttach' && state.pendingAttach?.source === 'Sinister Surge';
      const other = !surge && card && betterHome(state, p, action.target, card);
      const onto =
        action.target === 'active'
          ? state.players[p].active
          : state.players[p].bench[action.target];
      // (Not one that then attacked with it: a Meganium charged for a Knock Out.)
      if (other && onto)
        idles.push({
          flag: {
            kind: 'strayEnergy',
            move: m,
            turnStart,
            turn: state.turnNumber,
            player: p,
            detail: `${actionText(state, action)}, ${other} was short`,
          },
          id: onto.instanceId,
          forAttack: !hasEnergyToAttack(state, onto),
        });
    }
    if (mine && action.type === 'UseTrainer' && purposesOf(action.cardId).includes('shuffleDraw')) {
      takenBack = takenBack.filter((found) => found.boxItem);
      for (const draw of drawn)
        if (draw.held.includes(action.cardId) && hasAll(state.players[p].hand, draw.cards))
          flag('drawShuffled', draw.move, p, `${draw.name}, then ${CARD_DB[action.cardId].name}`);
      drawn = [];
      for (const found of finds)
        if (
          found.held.includes(action.cardId) &&
          state.players[p].hand.filter((id) => id === found.card).length >= found.copies
        )
          flag(
            'findShuffled',
            found.move,
            p,
            `${found.name}: ${CARD_DB[found.card].name}, then ${CARD_DB[action.cardId].name}`,
          );
      finds = [];
    }
    if (mine && action.type === 'AttachEnergy') {
      const { active, bench } = state.players[p];
      const onto = action.target === 'active' ? active : bench[action.target];
      const plan = planFor(state, p);
      const readies = (x: PokemonInPlay) =>
        !!plan && readiesEvolution(state, p, plan, x, action.cardId);
      if (
        onto &&
        !readies(onto) &&
        [active, ...bench].some(
          (x, i) =>
            !!x &&
            x !== onto &&
            x.card.name === onto.card.name &&
            readies(x) &&
            canAttachEnergy(state, p, action.cardId, i === 0 ? 'active' : i - 1),
        )
      )
        flag('splitEnergy', m, p, actionText(state, action));
    }
    if (mine && action.type === 'UseTrainer') {
      const { name } = CARD_DB[action.cardId];
      if (name in DISCARD_COST) bought = state;
      free = free.filter((entry) => entry.card !== name);
    }
    if (mine && bought && action.type === 'ResolveSearch' && action.picks.length === 1) {
      const start = bought;
      const took = state.players[p].deck[action.picks[0]];
      const paying = (state.pendingSearch?.source ?? '') in DISCARD_COST;
      const other = start.players[p].hand.find(
        (id) =>
          paying &&
          !(CARD_DB[id].name in DISCARD_COST) &&
          !!CARD_DB[id].subtypes?.includes('Item') &&
          purposesOf(id).includes('search') &&
          // (Tera Orb is checked here alone: `canFetch` knowing it made Mega Venusaur play it, then Dawn over Lillie's
          // Determination, 15.2 ± 4.0 points worse in playouts.)
          (canFetch(id, took) || (CARD_DB[id].name === 'Tera Orb' && isTera(CARD_DB[took]))) &&
          canPlayTrainer(start, p, id),
      );
      if (other)
        free.push({
          card: CARD_DB[other].name,
          move: m,
          detail: `${CARD_DB[took].name}, with ${CARD_DB[other].name} in hand`,
        });
    }
    if (mine && action.type === 'AttachEnergy') {
      const attack = fetchMissed(state, p, action);
      if (attack) fetch = { move: m, attack };
    }
    if (mine && action.type === 'ResolveChoice') {
      const found = lesserGust(state, p, action.picks);
      if (found)
        lesser = {
          flag: {
            kind: 'lesserGust',
            move: m,
            turnStart,
            turn: state.turnNumber,
            player: p,
            detail: found.detail,
          },
          id: found.id,
        };
    }
    if (mine && action.type === 'UseTrainer' && purposesOf(action.cardId).includes('gust'))
      gust ??= {
        at: { player: p, move: m, turnStart, turn: state.turnNumber },
        card: CARD_DB[action.cardId].name,
        prizes: prizesTaken(state, p),
      };
    if (mine && action.type === 'Evolve' && !evolved) {
      const prizes = evolvedAway(state, p, action);
      if (prizes)
        evolved = {
          at: {
            move: m,
            turnStart,
            turn: state.turnNumber,
            player: p,
            detail: `${actionText(state, action)}, ${prizes} Prize${prizes > 1 ? 's' : ''} in reach`,
          },
          prizes: Math.min(6, prizesTaken(state, p) + prizes),
        };
    }
    if (mine && action.type === 'ResolveSearch' && state.turnFlags.attacked) {
      const twin = twinSupporter(state, p, action.picks);
      if (twin) flag('secondSupporter', m, p, twin);
    }
    if (mine && action.type === 'ResolveSearch' && state.pendingSearch?.destination === 'hand') {
      const dead = deadFind(state, p, action.picks);
      if (dead)
        takenBack.push({
          flag: {
            kind: 'deadFind',
            move: m,
            turnStart,
            turn: state.turnNumber,
            player: p,
            detail: `${dead.took}, not ${dead.over}`,
          },
          boxItem: false,
        });
    }
    if (mine && action.type === 'ResolveSearch' && state.pendingSearch?.destination === 'hand')
      for (const i of action.picks) {
        const name = CARD_DB[state.players[p].deck[i]]?.name ?? '?';
        searched.push(name);
        if (paid.includes(name) && !paidOnPurpose(state, p, state.players[p].deck[i]))
          takenBack.push({
            flag: {
              kind: 'discardedThenSearched',
              move: m,
              turnStart,
              turn: state.turnNumber,
              player: p,
              detail: name,
            },
            boxItem:
              state.pendingSearch?.source === 'Secret Box' &&
              !!CARD_DB[state.players[p].deck[i]].subtypes?.includes('Item'),
          });
      }
    const reply = worn && p !== worn.player && action.type === 'Attack' ? worn : null;
    if (reply && action.type === 'Attack') {
      const target = state.players[reply.player].active;
      const source =
        action.benchSource === undefined
          ? state.players[p].active
          : state.players[p].bench[action.benchSource];
      const attack = source?.card.attacks?.[action.attackIndex];
      if (target?.instanceId === reply.id && source && attack) {
        const damage = estimateAttackDamage(state, p, { attack, source }, 'active');
        // (Every attack they could pay for, on the board as it is now: after their Stadium and their Energy.)
        const spared = state.players[reply.player].bench.find((x) => {
          if (!reply.fresh.includes(x.instanceId)) return false;
          const board = inFront(state, reply.player, x);
          return usableAttacks(board, p).every(
            (entry) => estimateAttackDamage(board, p, entry, 'active') < remainingHp(x, board),
          );
        });
        if (damage >= remainingHp(target, state) && spared) {
          const { move, turnStart: start, turn, player, name } = reply;
          flags.push({
            kind: 'wornAttacker',
            move,
            turnStart: start,
            turn,
            player,
            detail: `${name} fell to ${damage}, the fresh one had ${remainingHp(spared, state)} HP`,
          });
        }
      }
      worn = null;
    }

    if (idle && action.type === 'Attack' && p === opponentOf(idle.player) && p === state.turn) {
      const mineNow = state.players[idle.player];
      const left = [mineNow.active, ...mineNow.bench].find((x) => x?.instanceId === idle!.id);
      const source =
        action.benchSource === undefined
          ? state.players[p].active
          : state.players[p].bench[action.benchSource];
      const attack = source?.card.attacks?.[action.attackIndex];
      if (left && source && attack) {
        const board = {
          ...state,
          players: { ...state.players, [idle.player]: { ...mineNow, active: left } },
        };
        if (
          estimateAttackDamage(board, p, { attack, source }, 'active') >= remainingHp(left, state)
        )
          idle.danger = true;
      }
    }

    if (mine && action.type === 'AttachEnergy') {
      const side = state.players[p];
      const onto = action.target === 'active' ? side.active : side.bench[action.target];
      energised = onto?.instanceId ?? null;
    }
    const before = state;
    const next = applyAction(state, action);
    if (next === state)
      throw new Error(
        `move ${m} (${actionText(state, action)}) is rejected: the engine has changed`,
      );
    if (mine)
      for (const { instanceId: id } of next.players[p].bench)
        if (!inPlayOf(state, p).some((x) => x.instanceId === id))
          benchedThis.push({ id, move: m, turnStart, turn: state.turnNumber });
    state = next;

    if (mine)
      for (const suspect of suspects(before, state, p, action))
        leftovers.push({ move: m, suspect, searches: searched.length });

    if (mine && action.type === 'UseAbility') {
      const was = before.players[p];
      const user = action.target === 'active' ? was.active : was.bench[action.target];
      const ability = user?.card.abilities?.[action.abilityIndex];
      const cards = state.players[p].hand.slice();
      const lost = was.hand.some((id) => {
        const at = cards.indexOf(id);
        if (at >= 0) cards.splice(at, 1);
        return at < 0;
      });
      const held = was.hand.filter(
        (id) => purposesOf(id).includes('shuffleDraw') && canPlayTrainer(before, p, id),
      );
      if (ability && drawsOnly(ability) && !lost && cards.length && held.length)
        drawn.push({ move: m, name: ability.name, cards, held });
    }
    // (Played, or paid: another copy that comes to the hand later isn't this one.)
    if (mine) finds = finds.filter((found) => state.players[p].hand.filter((id) => id === found.card).length >= found.copies);
    if (mine && (action.type === 'UseAbility' || action.type === 'UseTrainer')) {
      const search = state.pendingSearch;
      // (Not a look at the top of the deck, Recon Directive: what is there isn't known.)
      finder =
        action.type === 'UseAbility' && search?.destination === 'hand' && search.scope.kind !== 'top'
          ? search.source
          : action.type === 'UseTrainer' && state.pendingChoice?.handler === 'discardToHand'
            ? CARD_DB[action.cardId].name
            : null;
    } else if (mine && finder && (action.type === 'ResolveSearch' || action.type === 'ResolveChoice')) {
      const was = before.players[p].hand;
      const count = (hand: string[], id: string) => hand.filter((x) => x === id).length;
      const card = state.players[p].hand.find((id) => count(state.players[p].hand, id) > count(was, id));
      const held = was.filter(
        (id) => purposesOf(id).includes('shuffleDraw') && !state.turnFlags.supporterPlayed,
      );
      if (card && held.length)
        finds.push({ move: m, name: finder, card, copies: count(state.players[p].hand, card), held });
      finder = null;
    }
    if (mine && action.type === 'ResolveSearch' && before.pendingSearch?.destination === 'hand') {
      const useless = uselessFind(before, p, action.picks);
      if (useless) flag('uselessFind', m, p, useless);
    }

    if (mine && action.type !== 'AttachEnergy' && action.type !== 'Attack') {
      // Energy attached by a card, an Ability or an attack, judged on the Pokemon as it was.
      const { active, bench } = before.players[p];
      [active, ...bench].forEach((was, index) => {
        const now = was && inPlayOf(state, p).find((x) => x.instanceId === was.instanceId);
        if (!was || !now || now.energyCards.length !== was.energyCards.length + 1) return;
        const kept = [...was.energyCards];
        const added = now.energyCards.find((id) => {
          const at = kept.indexOf(id);
          if (at >= 0) kept.splice(at, 1);
          return at < 0;
        });
        // (Sinister Surge's goes on a Mega Sharpedo ex for its 2 damage counters.)
        if (before.pendingAttach?.source === 'Sinister Surge') return;
        if (!added || !idleEnergy(before, p, index === 0 ? 'active' : index - 1, added)) return;
        // (From the discard pile it is free: Mega Lucario ex's Aura Jab puts up to 3 wherever there is room.)
        if (state.players[p].discard.length >= before.players[p].discard.length)
          idles.push({
            flag: {
              kind: 'idleEnergy',
              move: m,
              turnStart,
              turn: before.turnNumber,
              player: p,
              detail: `${CARD_DB[added].name} -> ${was.card.name}, by a card`,
            },
            forAttack: false,
          });
      });
      const front = before.players[opponentOf(p)].active;
      const then = state.players[opponentOf(p)].active;
      if (
        action.type === 'ResolveChoice' &&
        front &&
        then?.instanceId === front.instanceId &&
        then.damageCounters > front.damageCounters &&
        !before.turnFlags.attacked
      ) {
        const counters = then.damageCounters - front.damageCounters;
        const earlier = moved as { id: string; counters: number; move: number } | null;
        moved =
          earlier?.id === front.instanceId
            ? { ...earlier, counters: earlier.counters + counters }
            : { id: front.instanceId, counters, move: m };
      }
    }
    if (mine && action.type === 'PlayBasicToBench' && mutedAbility(before, p, action.cardId))
      flag('mutedAbility', m, p, CARD_DB[action.cardId].name);
    // (Not Solar Transfer, which can go again: Mega Venusaur's checks.)
    const moving = before.pendingChoice?.handler === 'energySwitchTarget' ? before.pendingChoice : null;
    if (mine && action.type === 'ResolveChoice' && moving?.source === 'Energy Switch') {
      const twin = twinEnergy(before, state, p);
      if (twin) flag('twinEnergy', m, p, twin);
    }
    if (mine && before.players[p].active && state.players[p].active) {
      const was = before.players[p].active!;
      if (state.players[p].active!.instanceId !== was.instanceId) {
        const damage = state.players[p].bench.some((x) => x.instanceId === was.instanceId)
          ? hardest({ ...before, pendingChoice: null }, p)
          : 0;
        // (Up again, or a harder hitter: the last one to leave counts only when it hit hardest.)
        if (damage >= 150 && !(armedOut && armedOut.damage > damage))
          armedOut = { move: m, name: was.card.name, damage, prizes: prizesTaken(before, p) };
      }
    }
    if (mine) {
      const ruined = ruinedBench(before, state, p);
      if (ruined) flag('ruinedBench', m, p, ruined);
      const grown = evolvedIntoLoss(before, state, p, action);
      if (grown) risky = { move: m, name: grown };
    }
    if (mine && action.type === 'PlayBasicToBench')
      for (const now of state.players[p].bench)
        if (!before.players[p].bench.some((x) => x.instanceId === now.instanceId))
          benchedNow.push(now.instanceId);
    if (mine) {
      const was = before.players[p].active?.instanceId;
      const now = state.players[p].active;
      if (action.type === 'Retreat') {
        if (broughtUp && broughtUp === was)
          swapped.push({
            kind: 'upThenRetreated',
            move: m,
            turnStart,
            turn: state.turnNumber,
            player: p,
            detail: before.players[p].active!.card.name,
          });
        broughtUp = null;
      } else if (now && was && now.instanceId !== was) broughtUp = now.instanceId;
      // (Up to use its Ability, like Kangaskhan's Run Errand.)
      else if (action.type === 'UseAbility' && action.target === 'active') broughtUp = null;
    }
    if (action.type === 'Promote' && p === before.turn && watch(p))
      chosen = {
        id: state.players[p].active?.instanceId ?? '',
        others: state.players[p].bench.map((x) => x.instanceId),
      };
    // (Not one that came up to use its Ability, like Run Errand.)
    if (mine && action.type === 'UseAbility' && action.target === 'active') chosen = null;
    if (mine && action.type === 'Retreat' && chosen) {
      const left = before.players[p].active!;
      const paid = state.players[p].discard.length - before.players[p].discard.length;
      const up = state.players[p].active!;
      if (left.instanceId === chosen.id && paid > 0 && chosen.others.includes(up.instanceId))
        swapped.push({
          kind: 'promotedThenPaid',
          move: m,
          turnStart,
          turn: state.turnNumber,
          player: p,
          detail: `${left.card.name}, then ${up.card.name}`,
        });
      chosen = null;
    }
    // (Team Rocket's Factory draws after a Team Rocket's Supporter, empty or not: Proton is played for that.)
    if (mine && action.type === 'UseStadium') swapped = swapped.filter((x) => x.kind !== 'emptySupporter');
    if (mine && action.type === 'ResolveSearch' && action.picks.length === 0) {
      const played = moves[m - 1];
      const source =
        played?.type === 'UseTrainer' &&
        CARD_DB[played.cardId].subtypes?.includes('Supporter') &&
        // (Ethan's Adventure counts for Buddy Blast in the discard pile.)
        !paidOnPurpose(before, p, played.cardId)
          ? CARD_DB[played.cardId].name
          : undefined;
      if (source && before.pendingSearch?.destination === 'hand')
        swapped.push({
          kind: 'emptySupporter',
          move: m,
          turnStart,
          turn: state.turnNumber,
          player: p,
          detail: source,
        });
    }
    if (mine && action.type === 'Retreat') {
      const was = before.players[p].active?.energyCards.length ?? 0;
      const moved: PokemonInPlay | undefined = state.players[p].bench.find(
        (x) => x.instanceId === before.players[p].active?.instanceId,
      );
      const frees = moved && moved.energyCards.length < was && freesRetreat(before, p);
      if (frees) flag('costlyRetreat', m, p, `${frees} in hand`);
      if (moved && moved.energyCards.length < was) {
        if (switchHeld(before, p, was - moved.energyCards.length))
          flag('switchHeld', m, p, `${moved.card.name}, ${was - moved.energyCards.length} Energy`);
        paidRetreat = { move: m, id: moved.instanceId };
        const took = Math.max(0, ...attackOptions(before, p).map((x) => x.prizes));
        if (took > 0 && !falls(before, p, before.players[p].active!))
          swap = { move: m, name: moved.card.name, prizes: took, before: prizesTaken(before, p) };
      }
    }
    if (mine && action.type === 'ResolveChoice') {
      const ace = aceSpecPaid(before, p, handToDiscard(before, state, p));
      if (ace) flag('aceSpecPaid', m, p, ace);
      const gone = bought && freeSearchPaid(bought, state, p, handToDiscard(before, state, p));
      if (gone) flag('freeSearchPaid', m, p, gone);
      for (const card of handToDiscard(before, state, p)) {
        paid.push(card);
        const start = bought;
        const supporter =
          start &&
          !start.turnFlags.supporterPlayed &&
          start.players[p].hand.find(
            (id) =>
              CARD_DB[id].name === card &&
              !!CARD_DB[id].subtypes?.includes('Supporter') &&
              purposesOf(id).some((x) => ['draw', 'shuffleDraw', 'search'].includes(x)) &&
              canPlayTrainer(start, p, id),
          );
        if (supporter) supporters.push({ move: m, detail: card });
        const at = searched.indexOf(card);
        if (at < 0) continue;
        searched.splice(at, 1);
        flag('searchedThenDiscarded', m, p, card);
      }
    }
    if (before.phase === 'main' && watch(before.turn)) {
      const foe = opponentOf(before.turn);
      for (const was of inPlayOf(before, foe)) {
        if (remainingHp(was, before) > 0) continue;
        const now = inPlayOf(state, foe).find((x) => x.instanceId === was.instanceId);
        if (now && now.damageCounters > was.damageCounters)
          flag(
            'overkill',
            m,
            before.turn,
            `${(now.damageCounters - was.damageCounters) * 10} more on ${was.card.name}`,
          );
      }
    }
  }
  settleGust();
  settleEvolved();
  settleTurn();
  settleIdles(state.phase === 'game-over' ? state.winner : null);
  if (state.phase !== 'game-over') settleIdle();

  if (state.phase === 'game-over' && state.winner) {
    const loser = opponentOf(state.winner);
    if (watch(loser) && prizesTaken(state, state.winner) < 6) {
      const last = moves.length - 1;
      const kind: MisplayKind =
        state.players[loser].deck.length === 0 && state.players[loser].active
          ? 'deckOut'
          : 'benchOut';
      flags.push({
        kind,
        move: last,
        turnStart,
        turn: state.turnNumber,
        player: loser,
        detail: '',
      });
      if (kind === 'benchOut' && alone[loser]) flags.push(alone[loser]);
    }
    // (The Prizes that fell with it are what the winner lacked: opening is the board their last turn began with.)
    const start = opening as GameState | null;
    if (watch(loser) && start && start.turn === state.winner && inPlayOf(state, loser).length > 0) {
      const worth = (x: PokemonInPlay) => x.card.prizeValue ?? 1;
      const fell = inPlayOf(start, loser).filter(
        (x) => !inPlayOf(state, loser).some((y) => y.instanceId === x.instanceId),
      );
      const spare = fell.reduce((sum, x) => sum + worth(x), 0) - start.players[state.winner].prizes.length;
      const cause = fell.find(
        (x) =>
          worth(x) > spare &&
          x.instanceId !== start.players[loser].active?.instanceId &&
          benchedBefore.some((b) => b.id === x.instanceId),
      );
      const by = benchedBefore.find((b) => b.id === cause?.instanceId);
      if (cause && by && fell.length > 1)
        flags.push({
          kind: 'benchedToLose',
          move: by.move,
          turnStart: by.turnStart,
          turn: by.turn,
          player: loser,
          detail: cause.card.name,
        });
    }
  }
  return { flags, final: state };
}
