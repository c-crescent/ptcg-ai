import { actingPlayer } from '../engine/acting';
import {
  recoverCard,
  trimPicks,
  trimWorthIt,
  vernierPicks,
  vernierPlay,
  vernierWorthIt,
} from './box';
import {
  arianaFirst,
  GIOVANNI,
  giovanniChoice,
  rotoStickFirst,
  spoilsKnockOut,
  TRANSCEIVER,
  transceiverPick,
  unstick,
  idleGiovanni,
  krowFinish,
  krowPick,
  factoryDraws,
  feathersEnergy,
  waitsForAriana,
  benchedEnergy,
  deceitEnergy,
  winningDraw,
  porygonFinish,
  porygonPick,
  porygonRecover,
  crowdsMurkrow,
  refillBench,
  refillPick,
  drainsDeck,
  evolveTargets,
  heldForGiovanni,
  guardedKrow,
} from './rocket';
import {
  abilityUnavailableReason,
  handAbilityName,
  handAbilityUnavailableReason,
  stadiumEffectName,
  stadiumEffectUnavailableReason,
} from '../engine/abilities';
import {
  applyAction,
  canAttachEnergy,
  canAttack,
  canEvolve,
  canPayCost,
  canPlayTrainer,
  trainerKind,
  isBasicPokemon,
  other,
  retreatUnavailableReason,
  type Action,
} from '../engine/actions';
import { ABILITY_NAMES, CARD_DB, BOT_CARDS } from '../cards/data';
import { allowedTutors, lineValue, tutoredWorth, tutorPick, tutorStep, tutors } from './tutorLine';
import { because, note, quiet, whyOn } from './why';
import { benchCounterDamage, benchHealSaves, disarmer, mistGuard, snipeFalls } from './matchup';
import {
  candyTarget,
  digAttachment,
  disarmStep,
  drawsAttached,
  handPromotion,
  idleOnLine,
  mayCandy,
  maySpend,
  mirrorMist,
  shelter,
  stepAside,
} from './handAttack';
import { oneShotNext, savedByHealing, threatNextTurn, threatTo } from './threat';
import { burnsFuel, keepFuel } from './fuel';
import { coinPivot } from './coinPivot';
import { beforeTheEnd, scoopChoice, tryChoice, tryForPrizes } from './tryPlays';
import { betterHome, idleEnergy, plainAttachment } from './idleEnergy';
import { reachPay, reachPicks, searchReaches } from './searchReach';
import { refrainDump, roomInHand } from './refrain';
import { isSneakDeck, sneakChoice, sneakPromotion, sneakSearch, sneakStep } from './sneak';
import { isWallDeck, wallChoice, wallHeld, wallPromotion, wallSearch, wallStep } from './wall';
import { remainingHp } from '../engine/damage';
import {
  abilitiesActive,
  attackCostOf,
  energyFrom,
  energyOn,
  heldTargetFits,
  paysEnergyCost,
  retreatCostOf,
} from '../engine/passives';
import { DISCARD_FROM_PLAY, isBasicEnergy, isBasicEnergyOfType } from '../engine/helpers';
import { FOSSILS } from '../engine/cards/fossils';
import { heldAttachable } from '../engine/choice';
import '../engine/cards/registry';
import { isLegendaryStadium } from '../engine/legendary';
import {
  botChoicePicks,
  botTakesAddon,
  estimateAttackDamage,
  rankTargets,
  TRAINER_EFFECTS,
} from '../engine/effects';
import { distinctKey, firstPicks, picksFitModes, searchChoices, searchLimits } from '../engine/search';
import type {
  EnergyType,
  CardDef,
  GameState,
  PlayerId,
  PokemonInPlay,
  ProvidedEnergy,
} from '../engine/types';
import {
  movableCounters,
  attackerEnergy,
  lastingFirst,
  attackerRank,
  boardSlots,
  boardWant,
  energyGoal,
  growsInto,
  neededLine,
  preEvolutions,
  hasEnergyToAttack,
  isLateGame,
  isLiability,
  noMoreOf,
  onePlanEach,
  planFor,
  rulesFor,
  reservations,
  shortfall,
  wastedOnActive,
  offType,
} from './plan';
import { abilityNeeded, mayBench, meowthWorthFetching } from './needs';
import { comboPicks } from './comboSearch';
import { underCap } from './energyCap';
import { blastPromotion, blastWaits, boxFindsTyphlosion, plansBlasts } from './buddyLines';
import { exp } from './exp';
import { handWinsNextTurn } from './keepHand';
import { evolveToSurvive, spendsAttacker, strikeAfterDraw, strikeFind, strikeStep } from './strike';
import { readyBeforeDraw } from './readyBeforeDraw';
import { candyBrings } from './candy';
import { cardToBurn, deadSource, isDeadCard } from './fodder';
import { dancesLeft, grassForDances } from './dance';
import { itemLockLooms } from './knowledge';
import { afterReply } from './lookahead';
import { hasPilot, pilotLead } from './pilot/lead';
import { linePromotion } from './linePromotion';
import { inRollout } from './rollout';
import { keepSeekLine } from './seekLine';
import { holds, matches } from './conditions';
import {
  accelerationScore,
  drawScore,
  keyAttackerFetched,
  keyAttackThisTurn,
  keyEnergy,
  keyPromotionScore,
  keyTargetOrder,
  accelerateBeforeDraw,
  keyAttackOverGust,
  keyShort,
  attachAfterDraw,
  keyReady,
  supporterAttacks,
} from './keyAttack';
import {
  bestLine,
  crispinStep,
  switchStep,
  candyStep,
  stretchStep,
  supporterStep,
  boxStep,
  patchStep,
  hitLine,
  knockOutNow,
  lineMove,
  routeChoice,
  fetchPicks,
  mainLine,
  janineFinds,
} from './koPlan';
import {
  COUNTER_MOVER,
  canSpare,
  forWally,
  healedOutlives,
  wallyKeepsKnockOut,
  mayEvolve,
  mayUseAbility,
  planPicks,
  energyByRule,
  moverEnergy,
  earlyLead,
  drawerSlot,
  idleSwap,
  retreatShortfall,
  retreatsFree,
  shouldStepBack,
  switchTarget,
  toolToAttach,
  wantedSwap,
  isTrapped,
  stuckIfEvolved,
} from './moves';
import { grassToActive, ripeningPick } from './ripening';
import { chargeFirst, finderPick, finderStep, finderWaits, pushComing, surgeTarget } from './finderLoop';
import {
  celebiStep,
  dawnUnderForest,
  feedActive,
  grassOffBulbasaur,
  ogerponPromotion,
  solarChoice,
  solarKnocksOut,
  solarPromotion,
  solarStep,
} from './solar';
import { pivotEnergy, pivotNeeds, pivotPromotion, pivotStep } from './pivot';
import { attackOutcome, bestCopy, compareOutcomes, knownTop, type Outcome } from './outcome';
import {
  glassFirst,
  stackBeatsAttach,
  seekAttach,
  benchKeptForStack,
  blindSeekUp,
  heldForStack,
  errandBall,
  idleCipher,
  kingNow,
  idleSurfer,
  seekPivot,
  seekStacked,
  stackGuard,
  stackOverLine,
  surferBeforeErrand,
  surferPrep,
  isTarget,
  stackChoice,
  stackReady,
  stackMove,
  stackFetch,
  stackSearch,
  TIE_BROKEN,
  copyTargetPicks,
} from './seek';
import { givesUpTheGame, isExposed, prizeValue } from './prizeMap';
import {
  DISCARD_COST,
  gustTarget,
  lastCardTakesPrizes,
  stallGust,
  stranded,
  purposesOf,
  judgeFirst,
  trainerPriority,
  trainersToPlay,
  usableAttacks,
} from './situation';
import {
  abilityKind,
  canFetch,
  neededCard,
  missingPiece,
  orderForNeed,
  worksOnlyActive,
  type AbilityKind,
} from './sequence';
import { drawsOnly } from './abilityKind';
import { punkUpAttach, punkUpWants } from './punkUp';
import type { DeckStrategy } from './strategy/types';

// (Brilliant Blender and Larry's Skill throw cards away: the bot has no plan for them yet.)
const BOT_HOLDS = new Set([
  'Switch',
  'Energy Switch',
  "AZ's Tranquility",
  'Surfer',
  'Brilliant Blender',
  "Larry's Skill",
  // Needs 2 copies and a swap the bot can't judge yet.
  'Transformation Tome',
  // Swaps Pokémon from its hand; the bot can't judge which are worth putting back.
  'Perrin',
  // Heals the player's Pokémon too, and Super Potion throws an Energy away: no plan for them yet.
  'Grisham',
  'Super Potion',
  // Only mills its own deck.
  'Hole-Digging Shovel',
  // Switching and gusting cards: the bot has no plan for them yet (like Switch and Surfer).
  'Pokémon Catcher',
  'Prime Catcher',
  // Played by tryPlays.ts alone, when they bring a Prize or save a Pokémon.
  'Counter Catcher',
  "Professor Turo's Scenario",
  'Penny',
  'Repel',
  'Scramble Switch',
  'Scoop Up Cyclone',
  'Dark Bell',
  "Team Rocket's Venture Bomb",
  "Team Rocket's Giovanni",
  "Lisia's Appeal",
  "Zinnia's Trust",
  // It may discard its own Tools, and nothing in its plans makes Poisoned Pokémon stay put.
  'Tool Scrapper',
  // Looks at the opponent's deck and benches from it: the bot's search answer reads only its own.
  'Accompanying Flute',
  // The Antique Fossils: a 60-HP wall on the Bench the bot has no plan for.
  ...FOSSILS,
  // Devolving its own Pokémon: no plan for it.
  'Strange Timepiece',
  "Roxie's Performance",
]);

/**
 * Hand-disruption and hand-reset cards the bot plays only when a simple rule says so (hand sizes with the card
 * itself already out of the hand). Cards not listed here are played whenever the rules allow.
 */
const BOT_PLAY_RULES: Record<string, (mine: number, theirs: number) => boolean> = {
  Harlequin: (mine, theirs) => mine <= 3 || theirs >= 6,
  Lucian: (mine) => mine <= 3,
  'Hand Trimmer': (mine, theirs) => theirs >= 7 && mine <= 5,
  'Meddling Memo': (_, theirs) => theirs >= 6,
  "Xerosic's Machinations": (_, theirs) => theirs >= 6,
  Carmine: (mine) => mine <= 4,
  Lacey: (mine) => mine <= 3,
  "Team Rocket's Archer": (mine) => mine <= 3,
};
/** Abilities the bot leaves alone for now: it would switch out and Poison its own Pokemon every turn. */
const BOT_HOLDS_ABILITIES = new Set([
  'Subjugating Chains',
  DISCARD_FROM_PLAY,
  // Knock out their own Pokémon, which gives the opponent a Prize card.
  'Overvolt Discharge',
  'Cursed Blast',
  // Swaps a card for an unknown one, and a free switch the bot has no plan for.
  'Evidence Gathering',
  'Sky Transport',
  'Torrential Whirlpool',
  // Scarlet & Violet (Journey Mode only, until its bot is built): damage on its own Pokémon, a hand put away, a turn ended.
  'Strange Behavior',
  'Psychic Embrace',
  'Nest Stash',
  'Dino Cry',
  // Puts counters on the user for a damage boost the bot's attack choice doesn't plan around.
  'Torrential Heart',
  // Move Energy around with no plan for it; Torrid Scales costs a card and Look for Prey needs a choice of card.
  'Bubble Gathering',
  'Fire Off',
  'Wash Out',
  'Happy Switch',
  'Solar Transfer',
  'Lustrous Assist',
  'Torrid Scales',
  'Look for Prey',
  // Each player draws: it helps the opponent as much.
  'Alluring Light',
  'Alluring Wings',
]);

/** Pokemon whose Ability is only worth it while they occupy a Bench space (the others work as they are played). */
const HOLDS_A_SPACE = new Set(['Shaymin']);

/**
 * A searched card that isn't a Pokemon: a Trainer by what the situation calls for (one already in hand
 * after the rest), anything else in between.
 */
function otherScore(state: GameState, me: PlayerId, cardId: string): number {
  if (CARD_DB[cardId].supertype !== 'Trainer') return 204.5;
  const held = state.players[me].hand.some((id) => CARD_DB[id].name === CARD_DB[cardId].name);
  // Judge ranks as Lillie's Determination does. With all 6 Prizes left that one draws 8, and into a hand of 4 or fewer Judge
  // only gives the opponent cards: 4 new ones each (Mega Lucario vs Dhelmise seeds 150000 and 150003, turn 2).
  const lesser =
    CARD_DB[cardId].name === 'Judge' &&
    state.players[me].prizes.length === 6 &&
    state.players[other(me)].hand.length <= 4;
  // (Only with a Judge left to find: Slowking, which has none, took Surfer instead.)
  const waits =
    CARD_DB[cardId].name === "Lillie's Determination" &&
    judgeFirst(state, me) &&
    state.players[me].deck.some((id) => CARD_DB[id].name === 'Judge');
  return 200 + (trainerPriority(state, me, cardId, false) ?? 9) + (held ? 20 : 0) + (lesser || waits ? 0.1 : 0);
}

/** A search Item not worth taking: the deck holds nothing it finds, or it is dead, so it would sit in the hand. */
function uselessSearch(state: GameState, me: PlayerId, plan: DeckStrategy, cardId: string) {
  const card = CARD_DB[cardId];
  // (The text: Rare Candy is tagged a search and finds nothing.)
  if (!card.subtypes?.includes('Item') || !/search your deck/i.test(card.text ?? '')) return false;
  if (isDeadCard(state, me, plan, card)) return true;
  const players = { ...state.players, [me]: { ...state.players[me], hand: [cardId] } };
  const after = applyAction(
    { ...state, pendingSearch: null, pendingChoice: null, playZone: null, players },
    { type: 'UseTrainer', player: me, cardId },
  );
  const search = after.pendingSearch;
  if (!search) return false;
  // (Onto a Bench with someone on it: only a Pokemon the board has a place for, or the bot keeps the Item in hand.)
  const onto = search.destination === 'bench' && state.players[me].bench.length > 0 && plan.board;
  const slots = onto ? boardSlots(plan, state, me) : null;
  return !searchChoices(after, search).some(
    (c) => c.valid && (!slots || boardWant(slots, CARD_DB[c.cardId]) !== null),
  );
}

/**
 * How much a plan wants a searched card (lower first): what the board is missing, then attackers, then cards
 * that aren't Pokemon, then other Pokemon; a liability late in the game last.
 */
function searchScore(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
  toHand: boolean,
  copy = 0,
  source = '',
): number {
  const card = CARD_DB[cardId];
  // A Trainer never searches for another copy of itself (Petrel for Petrel) while there is anything else.
  if (card.name === source) return 500;
  // A preference limited to some searches (`from`) counts only for those.
  const fromHere = (entry: { from?: string[] }) => !entry.from || entry.from.includes(source);
  // The key attack's own searches: an acceleration's Energy, a draw's pick (see keyAttack.ts).
  const keyed =
    accelerationScore(state, me, plan, cardId, source) ??
    (toHand ? drawScore(state, me, plan, cardId, source) : null);
  if (keyed !== null) return keyed;
  if (
    toHand &&
    plan.searchesWhenStranded &&
    state.turnNumber <= 2 &&
    isBasicPokemon(card) &&
    stranded(state, me)
  ) {
    const want = boardWant(boardSlots(plan, state, me), card, copy);
    if (want !== null) return want - 450;
  }
  const held = state.players[me].hand.some((id) => CARD_DB[id].name === card.name);
  // Not wanted at all (`upTo: 0`): last, so it is taken only when the search must take something.
  const refused = plan.priorities?.search?.some(
    (entry) =>
      entry.upTo === 0 &&
      fromHere(entry) &&
      matches(plan, entry.card, cardId) &&
      holds(state, me, plan, entry.when),
  );
  if (refused || (toHand && uselessSearch(state, me, plan, cardId))) return 600;
  // What the plan puts even before the card the turn is waiting on (Genesect ex, for Brock's Scouting).
  const first = (plan.priorities?.search ?? []).findIndex(
    (entry) =>
      entry.first &&
      fromHere(entry) &&
      matches(plan, entry.card, cardId) &&
      holds(state, me, plan, entry.when),
  );
  if (first >= 0 && !held) return first - 400;
  // A search by an Ability (Genesect ex's) follows `evolutionSearch` to the letter: ahead of the card the turn is
  // waiting on, and whether or not there is anything to evolve yet.
  const byAbility = ABILITY_NAMES.has(source);
  // (Champion's Call could take the Basic too; Metal Signal takes evolutions only.)
  const basicsToo = source === "Champion's Call";
  const preferredAt = () =>
    (plan.priorities?.search ?? []).findIndex(
      (entry) =>
        fromHere(entry) && matches(plan, entry.card, cardId) && holds(state, me, plan, entry.when),
    );
  // The one card the turn is waiting on comes before everything else. Between cards that all meet it (any
  // Energy), the plan's search order: Bubbly Water for a Froslass, not the Mist that comes first in the deck.
  // (One copy of an evolution: Ethan's Adventure took 3 Quilava for 2 Cyndaquil, and no Fire, vs Mega Excadrill.)
  // (Nor two Dipplin for the one Applin, whatever the plan: Traverse Time took both, Mega Lucario game 33.)
  const need = byAbility && plan.evolutionSearch ? null : neededCard(state, me, plan);
  const spare =
    copy > 0 &&
    !!card.evolvesFrom &&
    copy >=
      [state.players[me].active, ...state.players[me].bench].filter(
        (p) => p?.card.name === card.evolvesFrom,
      ).length;
  if (
    need?.finds(cardId) &&
    !(need.kind === 'evolution' && ((plan.evolutionSearch && copy > 0) || spare))
  ) {
    const at = preferredAt();
    return -300 + (at >= 0 ? at : 99) / 1000;
  }
  // Evolutions in the plan's order, each copy in hand or in play filling one of its places. Only once what it
  // evolves from is in play or in hand: otherwise the Basics come first and the evolution has nowhere to go.
  const side = state.players[me];
  const base = card.evolvesFrom;
  // (One Gible takes one Gabite: with a Gabite already held, the next find is a second Gible.)
  // (A Gabite held with no Gible in play or hand for it is no base: Hilda took Garchomp ex for one, not the Roserade that
  // the Roselia in play evolves into, Mega Lucario game 5 of seed 11000, turn 4.)
  // (Nor does Champion's Call need the Basic that a Poffin in hand brings: the Roserade, and Poffin's Roselia for it. Not one
  // that Petrel could fetch: it took Fighting Gong, or Lillie's Determination was played instead.)
  const poffin = (name: string): number => {
    if (!basicsToo || !side.hand.some((id) => CARD_DB[id].name === 'Buddy-Buddy Poffin')) return 0;
    const inDeck = side.deck.filter((id) => CARD_DB[id].name === name).length;
    return Math.min(2, inDeck, side.benchLimit - side.bench.length);
  };
  const basesOf = (name: string): number => {
    const inHand = side.hand.filter((id) => CARD_DB[id].name === name).length;
    const inPlay = [side.active, ...side.bench].filter((p) => p?.card.name === name).length;
    const below = BOT_CARDS.find((c) => c.name === name)?.evolvesFrom;
    return inPlay + (below ? Math.min(inHand, basesOf(below)) : inHand + poffin(name));
  };
  const bases = base ? basesOf(base) : 0;
  const hasBase = bases > side.hand.filter((id) => CARD_DB[id].name === card.name).length + copy;
  if (toHand && (hasBase || (byAbility && base)) && plan.evolutionSearch) {
    const have =
      side.hand.filter((id) => CARD_DB[id].name === card.name).length +
      // (A copy that has since evolved, a Gabite under a Garchomp ex, still fills its place.)
      [side.active, ...side.bench].filter(
        (p) =>
          !!p &&
          (p.card.name === card.name || p.evolvedFrom.some((id) => CARD_DB[id].name === card.name)),
      ).length;
    let seen = 0;
    const place = plan.evolutionSearch.findIndex(
      (name) => name === card.name && ++seen > have + copy,
    );
    // (An Ability that could take the Basic too, Champion's Call, leaves an evolution with nothing to go on for last: a
    // Gabite came with no Gible in play or hand, over a Gible or the Roserade for a Roselia in play, Alakazam Dudunsparce
    // game 4 of seed 11000, turn 11.)
    // (One for a Poffin's Basic after those that evolve something now: Garchomp ex on the Benched Gabite.)
    const later = base && bases - poffin(base) <= side.hand.filter((id) => id === cardId).length;
    if (place >= 0) return place - (!basicsToo || (hasBase && !later) ? 200 : hasBase ? 185 : 150);
  }
  // One more copy than there are Pokemon for it to evolve from (a 3rd Quilava for 2 Cyndaquil): a spare, behind the
  // turn's Energy (Mega Lucario game 20 turn 3).
  if (toHand && base && copy > 0 && !hasBase) return 250;
  // A Basic that an evolution held in hand is waiting on (two Gabite held, no Gible in play) takes that
  // evolution's place: the Gabite only count as set up once there is a Gible for each.
  if (
    toHand &&
    plan.evolutionSearch &&
    isBasicPokemon(card) &&
    side.bench.length < side.benchLimit
  ) {
    const count = (name: string) => side.hand.filter((id) => CARD_DB[id].name === name).length;
    const bases =
      count(card.name) +
      copy +
      [side.active, ...side.bench].filter((p) => p?.card.name === card.name).length;
    // (A tutor Ability takes the next evolution first; an Item's find should be one that can be played.)
    const place = plan.evolutionSearch.findIndex((name) => {
      const waiting = preEvolutions(name)[0] === card.name ? count(name) : 0;
      return waiting > bases || (!byAbility && waiting > 0 && waiting === bases);
    });
    if (place >= 0) return place - 200;
    // The first evolution still missing that has nothing to go on: its Basic, just behind that place.
    if (basicsToo && copy === 0 && bases === 0 && poffin(card.name) === 0) {
      const evolution = plan.evolutionSearch.findIndex(
        (name, i, all) =>
          preEvolutions(name)[0] === card.name &&
          BOT_CARDS.find((c) => c.name === name)?.evolvesFrom === card.name &&
          all.slice(0, i + 1).filter((other) => other === name).length >
            count(name) +
              [side.active, ...side.bench].filter(
                (p) =>
                  p?.card.name === name || p?.evolvedFrom.some((id) => CARD_DB[id].name === name),
              ).length,
      );
      if (evolution >= 0 && mayBench(state, me, plan, card)) return evolution - 199.5;
    }
  }
  // An Energy for the turn's attachment, with none in hand, just behind the first board pieces (`energyAfterBoard`).
  if (
    toHand &&
    plan.energyAfterBoard !== undefined &&
    card.supertype === 'Energy' &&
    !side.hand.some((id) => CARD_DB[id].supertype === 'Energy') &&
    attackerEnergy(
      {
        ...state,
        turnFlags: { ...state.turnFlags, energyAttached: false },
        players: { ...state.players, [me]: { ...side, hand: [cardId] } },
      },
      me,
      plan,
    ) !== null
  ) {
    return plan.energyAfterBoard + 0.5;
  }
  const preferred = preferredAt();
  if (preferred >= 0 && !held) return preferred - 100;
  // A Grass for each Teal Dance still to use (an Energy in play and a card drawn, now), behind the Ogerpon and evolutions the board
  // wants first: Bug Catching Set took Celebi and Tapu Bulu with two dances waiting and no Grass (Mega Venusaur vs Starmie
  // Froslass seed 170001, turn 4).
  if (source === 'Bug Catching Set' && card.name === 'Grass Energy' && copy < grassForDances(state, me))
    return 3;
  // (And one for the turn's attachment, before an evolution with nothing to evolve: a second Dipplin for the one Dipplin.
  // Hydrapple Meganium vs Mega Excadrill seed 240003, turn 6.)
  if (
    source === 'Bug Catching Set' &&
    card.name === 'Grass Energy' &&
    plan.grassEngine &&
    !state.turnFlags.energyAttached &&
    copy + side.hand.filter((id) => CARD_DB[id].name === 'Grass Energy').length <= dancesLeft(state, me)
  )
    return 90;
  // (Just behind the main attacker's next stages, with a stage of the line below in play or in hand: Mega Venusaur ex for the
  // Benched Bulbasaur, Mega Lucario seed 170003, turn 4.)
  if (
    source === 'Bug Catching Set' &&
    copy === 0 &&
    !held &&
    growsInto(plan, card.name)?.rank === 0 &&
    grassForDances(state, me) > 0
  ) {
    const mine = [side.active, ...side.bench].flatMap((p) => (p ? [p.card.name] : []));
    const has = [...mine, ...side.hand.map((id) => CARD_DB[id].name)];
    if (!mine.includes(card.name) && preEvolutions(card.name).some((name) => has.includes(name))) return 2.9;
  }
  if (card.supertype !== 'Pokemon') return otherScore(state, me, cardId);
  // Taken to the hand, so that playing it gets the Ability the plan needs.
  const inHand = state.players[me].hand.some((id) => CARD_DB[id].name === card.name);
  if (toHand && !inHand && abilityNeeded(state, me, plan, card.name)) return 50;
  if (
    isLateGame(state) &&
    isLiability(plan, card) &&
    !plan.neverHeldBack?.includes(card.name) &&
    givesUpTheGame(state, me, card)
  )
    return 1000;
  // A copy already in hand does the job.
  if (inHand) return 250;
  const heldCopies = toHand
    ? state.players[me].hand.filter((id) => CARD_DB[id].name === card.name).length
    : 0;
  const want = boardWant(boardSlots(plan, state, me), card, copy + heldCopies);
  // Meowth ex, to fetch the Supporter that sets up the next turn (after the board's key pieces).
  if (toHand && card.name === 'Meowth ex' && meowthWorthFetching(state, me)) return 2.5;
  // A Basic taken to the hand with no space on the Bench (counting the Basics already held) can't be played.
  const homeless =
    toHand &&
    !card.evolvesFrom &&
    side.bench.length + side.hand.filter((id) => isBasicPokemon(CARD_DB[id])).length >=
      side.benchLimit;
  if (homeless) return 400;
  // Stacking the deck (not to the hand): no more copies than the board has places for (not 2 Latias ex for 1).
  const places = boardSlots(plan, state, me).filter(
    (slot) => slot.card === card.name && slot.occupant === null,
  ).length;
  if (!toHand && places > 0 && copy >= places) return 250;
  if (want !== null) return want;
  const goal = growsInto(plan, card.name);
  // A Basic the plan keeps off the Bench for now (`benchOnly`) comes after one it would bench: Poké Pad took Shaymin
  // against a deck with no Bench attacks over a Drakloak or a 2nd Victini (Cynthia's Garchomp, 35 times in 300 games).
  if (!goal && !card.evolvesFrom && heldBack(state, me, plan, card)) return 350;
  if (!goal) return 300;
  // An evolution of a Pokemon already in play is the one to take first: it can be played this turn or next.
  const evolvesNow =
    !!card.evolvesFrom &&
    [side.active, ...side.bench].some((pokemon) => pokemon?.card.name === card.evolvesFrom);
  return (evolvesNow ? 90 : 100) + goal.rank;
}

/**
 * Whether taking one more of this Basic to the Bench would give the board more of it than it has places for
 * (a second Genesect ex when one place is free), counting what is already picked.
 */
function overfilled(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
  picks: number[],
  destination: string,
): boolean {
  const card = CARD_DB[cardId];
  if (card.supertype !== 'Pokemon') return false;
  if (destination !== 'bench' && destination !== 'hand') return false;
  const name = card.name;
  if (card.evolvesFrom) {
    // An evolution: as many as there are Pokemon in play for it to evolve from (less the ones already held).
    const ready = boardSlots(plan, state, me).filter(
      (slot) => slot.card === name && slot.occupant === card.evolvesFrom,
    ).length;
    if (ready === 0) return false;
    const taken = picks.filter((i) => CARD_DB[state.players[me].deck[i]].name === name).length;
    const held = state.players[me].hand.filter((id) => CARD_DB[id].name === name).length;
    return taken + held >= ready;
  }
  // (The places for a Basic: the slots whose line starts with it, Beldum for Metang.)
  const places = boardSlots(plan, state, me).filter((slot) =>
    [slot.card, ...preEvolutions(slot.card)].includes(name),
  );
  if (places.length === 0) return false; // not a piece of the board: judged by `mayBench`
  // (The Knock Out search benches up to `benchForKnockOut.upTo` of its cards: so many may be held, past the board's
  // places, a 2nd Victini for Victory Cheer.)
  const forKnockOut = plan.benchForKnockOut;
  const extra =
    forKnockOut?.cards.includes(name) && holds(state, me, plan, forKnockOut.when)
      ? Math.max(
          0,
          (forKnockOut.upTo ?? 1) -
            [state.players[me].active, ...state.players[me].bench].filter((p) => p?.card.name === name).length -
            places.filter((slot) => slot.occupant === null).length,
        )
      : 0;
  const free = places.filter((slot) => slot.occupant === null).length + extra;
  const taken = picks.filter(
    (index) => CARD_DB[state.players[me].deck[index]].name === name,
  ).length;
  // (A copy already in hand is a place taken, for a search that takes cards to the hand.)
  const held =
    destination === 'hand'
      ? state.players[me].hand.filter((id) => CARD_DB[id].name === name).length
      : 0;
  return taken + held >= free;
}

/** The Abilities that attach a Basic Grass Energy from the hand. */
const GRASS_ABILITIES = ['Teal Dance', 'Ripening Charge'];

/** One of these Abilities (by default, any that attaches a Grass from the hand) can be used now. */
function grassAbility(state: GameState, me: PlayerId, names = GRASS_ABILITIES): Action | null {
  const side = state.players[me];
  const targets: ('active' | number)[] = ['active', ...side.bench.map((_, index) => index)];
  for (const target of targets) {
    const pokemon = target === 'active' ? side.active : side.bench[target];
    const index = pokemon?.card.abilities?.findIndex((a) => names.includes(a.name)) ?? -1;
    if (index >= 0 && abilityUnavailableReason(state, me, target, index) === null) {
      return { type: 'UseAbility', player: me, target, abilityIndex: index };
    }
  }
  return null;
}

/**
 * The hand's only Grass goes on by Teal Dance, which draws a card (often the Grass for the attachment), rather than by the
 * turn's attachment: unless that gives the Active the attack it lacks and the dance wouldn't. (Hydrapple Meganium vs Mega
 * Lucario game 7, turn 2: the only Grass was attached to the first Ogerpon ex, and neither one danced.)
 */
function danceInstead(state: GameState, me: PlayerId, made: Action | null): Action | null {
  if (made?.type !== 'AttachEnergy' || CARD_DB[made.cardId].name !== 'Grass Energy') return null;
  const { active, hand } = state.players[me];
  if (hand.filter((id) => CARD_DB[id].name === 'Grass Energy').length > 1) return null;
  const dance = grassAbility(state, me, ['Teal Dance']);
  if (dance?.type !== 'UseAbility') return null;
  const readies = made.target === 'active' && !!active && !hasEnergyToAttack(state, active);
  return readies && dance.target !== 'active' ? null : dance;
}

/** Teal Mask Ogerpon ex in play with a Teal Dance left this turn, and no Grass in hand for it. */
const grassForDance = (state: GameState, me: PlayerId): boolean =>
  !state.players[me].hand.some((id) => CARD_DB[id].name === 'Grass Energy') && dancesLeft(state, me) > 0;

/**
 * How much Crispin should take this Energy among ones the plan ranks the same (0 to 9): a type an attacker in play
 * still misses with the Energy on it and in the hand, more when that completes its attack this turn, or a Grass for
 * Teal Dance. (Basic Box vs Mega Lucario game 10, turn 7: Clefairy ex with a Grass lacked a Psychic, and Crispin took
 * Grass and Lightning.)
 */
function crispinWant(state: GameState, me: PlayerId, plan: DeckStrategy, cardId: string): number {
  const side = state.players[me];
  const type = CARD_DB[cardId].provides as EnergyType;
  const held = side.hand.filter((id) => isBasicEnergy(id));
  let want = type === 'Grass' && grassForDance(state, me) ? 5 : 0;
  for (const pokemon of [side.active, ...side.bench]) {
    const goal = pokemon && energyGoal(state, plan, pokemon);
    if (!pokemon || !goal?.evolved) continue;
    const now = energyOn(state, pokemon);
    for (const cost of goal.costs) {
      const asks = cost.filter((c) => c === type).length;
      const has = [...now, ...held.map((id) => CARD_DB[id].provides)].filter(
        (t) => t === type,
      ).length;
      if (asks <= has) continue;
      // (Crispin attaches one, the turn's attachment another.)
      const left = shortfall([...now, type], cost) - (state.turnFlags.energyAttached ? 0 : 1);
      want = Math.max(want, (left <= 0 ? 6 : 1) + Math.max(0, 3 - goal.rank));
    }
  }
  return want;
}

/**
 * The Active would be Knocked Out next turn for the opponent's last Prizes, and evolved into this card, taken to the hand now, it
 * survives.
 */
function savesTheGame(state: GameState, me: PlayerId, cardId: string): boolean {
  const side = state.players[me];
  const { active } = side;
  if (!active || CARD_DB[cardId].evolvesFrom !== active.card.name) return false;
  const falls = (at: GameState) => threatTo(at, me, at.players[me].active!) >= remainingHp(at.players[me].active!, at);
  if (prizeValue(state, active) < state.players[other(me)].prizes.length || !falls(state)) return false;
  const held = { ...state, players: { ...state.players, [me]: { ...side, hand: [...side.hand, cardId] } } };
  const evolved = applyAction(held, { type: 'Evolve', player: me, cardId, target: 'active' });
  return evolved !== held && !falls(evolved);
}

/** What a search takes when no line asks for a card. */
const usualPicks = (state: GameState, me: PlayerId): number[] => {
  const usual = quiet(() => chooseSearchAction(state, me, false));
  return usual?.type === 'ResolveSearch' ? usual.picks : [];
};

/**
 * The picks of a Knock Out line, and what the search otherwise would take with the picks the line leaves free: Ethan's
 * Adventure took only the Typhlosion of the line, with two picks left and no Fire Energy for the turn (Dragapult seed
 * 200000, game 4, turn 5). Never a card that costs the line its Prizes (the deck's last card, Gladion's, plays alone).
 */
function withFreePicks(state: GameState, me: PlayerId, line: number[]): number[] {
  const search = state.pendingSearch!;
  const free = searchLimits(state, search).max - line.length;
  if (free <= 0) return line;
  const side = state.players[me];
  const toHand = search.destination === 'hand';
  // (To the hand: chosen as if the line's cards were held already.)
  const left = side.deck.map((_, index) => index).filter((index) => !toHand || !line.includes(index));
  const rest = quiet(() =>
    chooseSearchAction(
      toHand
        ? {
            ...state,
            pendingSearch: { ...search, max: free, min: 0 },
            players: {
              ...state.players,
              [me]: {
                ...side,
                deck: left.map((index) => side.deck[index]),
                hand: [...side.hand, ...line.map((index) => side.deck[index])],
              },
            },
          }
        : state,
      me,
      false,
    ),
  );
  if (rest?.type !== 'ResolveSearch') return line;
  const prizes = (picks: number[]) => {
    const taken = applyAction(state, { type: 'ResolveSearch', player: me, picks });
    return taken === state ? -1 : (bestLine(taken, me)?.prizes ?? 0);
  };
  const worth = prizes(line);
  let picks = line;
  for (const pick of rest.picks) {
    if (picks.length >= line.length + free) break;
    const more = [...picks, left[pick]];
    if (!line.includes(left[pick]) && prizes(more) >= worth) picks = more;
  }
  return picks;
}

/**
 * A search in the Knock Out line that ends with the deck's last card (Gladion's Final Battle): the find that goes from the hand
 * into play at once, so that the last card is still alone and the line takes as much, in the plan's order. (Poké Pad took nothing
 * with 2 places free on the Bench: Festival Lead vs Mega Excadrill seed 230000, turn 9.)
 */
function playedOutFind(state: GameState, me: PlayerId, lastCard: string): number[] | null {
  const plan = planFor(state, me);
  const search = state.pendingSearch!;
  if (!plan || (search.deckOwner ?? me) !== me || inRollout()) return null;
  const none = applyAction(state, { type: 'ResolveSearch', player: me, picks: [] });
  const ends = (at: GameState) => {
    const line = at === state ? null : bestLine(at, me);
    return line?.steps.some(
      (step) => step.type === 'UseTrainer' && CARD_DB[step.cardId].name === lastCard,
    )
      ? line
      : null;
  };
  const line = ends(none);
  if (!line) return null;
  const seen = new Set<string>();
  const finds = searchChoices(state, search).flatMap(({ cardId, index, valid }) => {
    const { name, supertype } = CARD_DB[cardId];
    if (!valid || supertype !== 'Pokemon' || seen.has(name)) return [];
    seen.add(name);
    return [{ cardId, index, score: searchScore(state, me, plan, cardId, true, 0, search.source) }];
  });
  finds.sort((a, b) => a.score - b.score);
  for (const { cardId, index } of finds) {
    const evolves = !!CARD_DB[cardId].evolvesFrom;
    const taken = applyAction(state, { type: 'ResolveSearch', player: me, picks: [index] });
    if (taken === state || taken.pendingSearch || taken.pendingChoice) continue;
    const spots = taken.players[me].bench.map((_, i) => i);
    const target = spots.find(
      (spot) => canEvolve(taken, me, cardId, spot) && mayEvolve(taken, me, plan, cardId, spot),
    );
    if (evolves && target === undefined) continue;
    const down = applyAction(
      taken,
      evolves
        ? { type: 'Evolve', player: me, cardId, target: target! }
        : { type: 'PlayBasicToBench', player: me, cardId },
    );
    if (down === taken || down.pendingSearch || down.pendingChoice) continue;
    const after = ends(down);
    const kept = ends(taken);
    if (
      after &&
      kept &&
      Math.min(after.prizes, kept.prizes) >= line.prizes &&
      (!line.wins || (after.wins && kept.wins))
    )
      return [index];
  }
  return null;
}

/**
 * The bot's answer to a deck search it owes: as many valid cards as it may, the Trainers the situation calls
 * for first, and with a plan the Pokemon it wants (otherwise deck order). A liability is not searched onto
 * the Bench late in the game.
 */
export function chooseSearchAction(
  state: GameState,
  me: PlayerId,
  forLines = true,
  takeBack = false,
): Action | null {
  const search = state.pendingSearch;
  if (!search || search.player !== me) return null;
  // Put them all back in the best order (Deduction Kit), as for a search that must take them.
  if (search.allOrNothing) {
    const all = { ...search, allOrNothing: undefined, min: search.max };
    return chooseSearchAction({ ...state, pendingSearch: all }, me, forLines);
  }
  // The Pokemon are chosen already (Janine's Secret Art): an Energy for each.
  if (search.attachEach) {
    return because<Action>(`search ${search.source}: one for each Pokemon chosen`, {
      type: 'ResolveSearch',
      player: me,
      picks: firstPicks(state, search),
    });
  }
  const walled = isWallDeck(state, me) ? wallSearch(state, me) : null;
  if (walled) return walled;
  const sneaked = isSneakDeck(state, me) ? sneakSearch(state, me) : null;
  if (sneaked) return sneaked;
  const stacking = stackSearch(state, me, search, searchChoices(state, search));
  if (stacking) return because(`search ${search.source}: stack a Seek target`, stacking);
  const fed = crispinStep(state, me);
  if (fed) return because(`search ${search.source}: Crispin`, fed);
  const customer = finderPick(state, me);
  if (customer)
    return because(`search ${search.source}: the Supporter of the turn`, {
      type: 'ResolveSearch',
      player: me,
      picks: customer,
    } as Action);
  // The Pokemon a Knock Out line fetched it for (Pecharunt ex for Subjugating Chains, see koPlan.ts)
  const forLine = forLines ? fetchPicks(state, me) : null;
  // (Secret Box takes one of each kind: the kinds the line leaves free are filled as the search otherwise would.)
  if (forLine && search.source === 'Secret Box') {
    const kind = (index: number) =>
      ['Item', 'Tool', 'Supporter', 'Stadium'].find((k) =>
        CARD_DB[state.players[me].deck[index]].subtypes?.includes(k),
      );
    const rest = chooseSearchAction(state, me, false);
    const used = new Set(forLine.map(kind));
    const free =
      rest?.type === 'ResolveSearch' ? rest.picks.filter((i) => !used.has(kind(i))) : [];
    // (Beside the deck's last card, Gladion's Final Battle, only what the line plays out before it: Poffin, not a second
    // Festival Grounds.)
    const last = planFor(state, me)?.lastCard;
    const prizes = (picks: number[]) => {
      const held = applyAction(state, { type: 'ResolveSearch', player: me, picks });
      return held === state ? 0 : (bestLine(held, me)?.prizes ?? 0);
    };
    const more = last
      ? free.reduce<number[]>(
          (kept, i) =>
            prizes([...forLine, ...kept, i]) >= prizes([...forLine, ...kept]) ? [...kept, i] : kept,
          [],
        )
      : free;
    const picks = [...forLine, ...more];
    const all: Action = { type: 'ResolveSearch', player: me, picks };
    if (more.length > 0 && applyAction(state, all) !== state)
      return because(`search ${search.source}: for the Knock Out line, and the rest`, all);
  }
  if (forLine) {
    const filled = withFreePicks(state, me, forLine);
    return because(
      `search ${search.source}: for the Knock Out line${filled.length > forLine.length ? ', and the rest' : ''}`,
      { type: 'ResolveSearch', player: me, picks: filled } as Action,
    );
  }
  const reaching = forLines ? reachPicks(state, me, () => usualPicks(state, me)) : null;
  if (reaching)
    return because(`search ${search.source}: attacks this turn (reachPicks)`, {
      type: 'ResolveSearch',
      player: me,
      picks: reaching,
    } as Action);
  const { max: most, min } = searchLimits(state, search);
  const max = search.source === 'Punk Up' ? Math.min(most, punkUpWants(state, me)) : most;
  // The deck's last card (Gladion's Final Battle) is the only one left in the hand: a find would stop it being played.
  const lastCard = planFor(state, me)?.lastCard;
  const hand = state.players[me].hand;
  // (Unless the find goes into play at once: a Basic on the Bench is 20 more damage and the next attacker.)
  if (lastCard && min === 0 && search.destination === 'hand') {
    const played = playedOutFind(state, me, lastCard);
    if (played)
      return because(`search ${search.source}: goes into play before the last card`, {
        type: 'ResolveSearch',
        player: me,
        picks: played,
      } as Action);
  }
  if (
    lastCard &&
    min === 0 &&
    search.destination === 'hand' &&
    hand.length === 1 &&
    CARD_DB[hand[0]].name === lastCard &&
    lastCardTakesPrizes(state, me, lastCard)
  ) {
    return because(`search ${search.source}: nothing, the last card plays alone`, {
      type: 'ResolveSearch',
      player: me,
      picks: [],
    } as Action);
  }
  // The attacker that attacks this turn (see strike.ts); what else the search may take, as it otherwise would.
  const planned = forLines ? planFor(state, me) : null;
  const strikes = planned ? strikeFind(state, me, planned) : null;
  if (strikes) {
    const { deck } = state.players[me];
    const usual = chooseSearchAction(state, me, false);
    const kind = (id: string) => CARD_DB[id].supertype;
    const picks = [
      ...strikes.map((id) => deck.indexOf(id)),
      ...(usual?.type === 'ResolveSearch' && max > strikes.length
        ? usual.picks.filter((i) => !strikes.some((id) => kind(id) === kind(deck[i])))
        : []),
    ];
    const take: Action = { type: 'ResolveSearch', player: me, picks };
    if (applyAction(state, take) !== state)
      return because(`search ${search.source}: attacks this turn (strikeFind)`, take);
  }
  // Taking nothing keeps a Knock Out line that ends with the deck's last card (Bug Catching Set played out for Gladion's:
  // Mega Lucario game 11 turn 10 took 2 cards and lost the Knock Out).
  if (lastCard && min === 0 && search.destination === 'hand') {
    const none = applyAction(state, { type: 'ResolveSearch', player: me, picks: [] });
    const line = none !== state ? bestLine(none, me) : null;
    if (
      line?.steps.some(
        (step) => step.type === 'UseTrainer' && CARD_DB[step.cardId].name === lastCard,
      )
    )
      return because(`search ${search.source}: nothing, keeps the last-card line`, {
        type: 'ResolveSearch',
        player: me,
        picks: [],
      } as Action);
  }
  // A tutor's find that makes this turn's best Knock Out (see tutorLine.ts).
  const tutored =
    forLines || !planFor(state, me)?.findersForKnockOut
      ? tutorPick(state, me, () => chooseSearchAction(state, me, false))
      : null;
  if (tutored !== null) {
    // (Hilda takes an evolution and an Energy: the kind the Knock Out leaves free, as the search otherwise would.)
    const { deck } = state.players[me];
    const kind = (index: number) => CARD_DB[deck[index]].supertype;
    const usual = max > tutored.length ? chooseSearchAction(state, me, false) : null;
    const rest =
      usual?.type === 'ResolveSearch'
        ? usual.picks.filter((i) => !tutored.some((taken) => kind(taken) === kind(i)))
        : [];
    const all: Action = { type: 'ResolveSearch', player: me, picks: [...tutored, ...rest] };
    return because(
      `search ${search.source}: tutor find for the Knock Out`,
      applyAction(state, all) === state ? { ...all, picks: tutored } : all,
    );
  }
  // A dead search played onto the Bench takes nothing. One to the hand (burned before a shuffle) still takes
  // the best card it finds: a card in hand is never worse than one left in the deck (a Hariyama for a Benched
  // Makuhita, a spare Energy), and a shuffle of the hand only puts it back.
  if (
    min === 0 &&
    search.destination !== 'hand' &&
    deadSource(state, me, planFor(state, me), search.source)
  ) {
    return because(`search ${search.source}: nothing, a dead search`, {
      type: 'ResolveSearch',
      player: me,
      picks: [],
    } as Action);
  }
  // Celebi finishes a line; the picks left over are chosen as if those cards were in hand already.
  const combo = forLines ? comboPicks(state, me) : null;
  if (combo) {
    const side = state.players[me];
    const left = side.deck.map((_, index) => index).filter((index) => !combo.includes(index));
    const rest =
      combo.length < max
        ? chooseSearchAction(
            {
              ...state,
              pendingSearch: { ...search, max: max - combo.length },
              players: {
                ...state.players,
                [me]: {
                  ...side,
                  deck: left.map((index) => side.deck[index]),
                  hand: [...side.hand, ...combo.map((index) => side.deck[index])],
                },
              },
            },
            me,
            false,
          )
        : null;
    const more = rest?.type === 'ResolveSearch' ? rest.picks.map((pick) => left[pick]) : [];
    return because<Action>(`search ${search.source}: finishes a line (comboPicks)`, {
      type: 'ResolveSearch',
      player: me,
      picks: [...combo, ...more],
    });
  }
  const toPorygon = porygonPick(state, me, search.source);
  if (toPorygon !== null) return { type: 'ResolveSearch', player: me, picks: [toPorygon] };
  const toKrow = krowPick(state, me, search.source);
  if (toKrow !== null) {
    return because<Action>(`search ${search.source}: on the way to Honchkrow (krowPick)`, {
      type: 'ResolveSearch',
      player: me,
      picks: [toKrow],
    });
  }
  if (search.source === TRANSCEIVER) {
    const index = transceiverPick(state, me);
    if (index !== null) return { type: 'ResolveSearch', player: me, picks: [index] };
  }
  // Valid cards in deck order; with a "different types" rule a card whose type is already taken is skipped.
  const picks: number[] = [];
  const types = new Set<string>();
  const plan = planFor(state, me);
  const choices = searchChoices(state, search);
  const toHand = search.destination === 'hand';
  // A free search (an Ability, with no cost but its use) takes all it may even for cards the board has no place
  // for yet: what leaves the deck is a dead card the next draw can't hit.
  const free = toHand && ABILITY_NAMES.has(search.source);
  // Last-Ditch Catch fetching the Boss the turn's Knock Out needs.
  const bossWanted =
    search.source === 'Last-Ditch Catch' &&
    bestLine(state, me, { fetching: true })?.source === 'boss';
  // The nth copy of a card among the choices (the plan's order counts copies).
  const copies = new Map<string, number>();
  const copyOf = new Map<number, number>();
  for (const choice of choices) {
    const n = copies.get(CARD_DB[choice.cardId].name) ?? 0;
    copies.set(CARD_DB[choice.cardId].name, n + 1);
    copyOf.set(choice.index, n);
  }
  // (Scored once per card and copy: the sort would otherwise score each card at every comparison.)
  const scores = new Map<string, number>();
  const score = (cardId: string, copy = 0) => {
    const key = `${cardId}|${copy}`;
    const known = scores.get(key);
    if (known !== undefined) return known;
    const value =
      bossWanted && CARD_DB[cardId].name === "Boss's Orders"
        ? -1000
        : plan
          ? searchScore(state, me, plan, cardId, toHand, copy, search.source)
          : CARD_DB[cardId].supertype === 'Pokemon'
            ? 204.5
            : otherScore(state, me, cardId);
    // (Too small to change the plan's order: only between Energy it ranks the same.)
    const tie =
      plan && !plan.keyAttack && search.source === 'Crispin'
        ? crispinWant(state, me, plan, cardId) / 1e5
        : 0;
    scores.set(key, value - tie);
    return value - tie;
  };
  // Before a shuffle of the hand, a Pokemon to play now comes first.
  const now = new Map<string, boolean>();
  // The turn's Energy goes on before the shuffle too. It counts as well when it gives the Active a better attack, and over
  // a Pokemon the board has no place for: Fighting Gong took a Makuhita, and the Energy for Mega Brave was a Knock Out of
  // N's Zoroark ex (Mega Lucario vs N Zoroark seed 150002, turn 9; vs Alakazam Dudunsparce seed 150002, turn 5).
  const ready = { ...state, pendingSearch: null, pendingChoice: null, playZone: null };
  // (Only a search that can find one: Poké Pad with no better Basic was shuffled away instead. Hydrapple Meganium vs Mega
  // Lucario seed 1007, turn 3.)
  const waitsForEnergy =
    !!plan &&
    toHand &&
    choices.some((c) => c.valid && CARD_DB[c.cardId].supertype === 'Energy') &&
    neededCard(state, me, plan)?.kind === 'energy';
  // (Not when the Active takes the Knock Out already: Fighting Gong left Lunatone in the deck for an unused Mega Brave.
  // Festival Lead vs Mega Lucario seed 1003, turn 5.)
  const facing = state.players[other(me)].active;
  const armed = waitsForEnergy && !!facing && hitsFor(ready, me) >= remainingHp(facing, ready);
  const arms = (cardId: string) => waitsForEnergy && !armed && strongerAttack(ready, me, cardId);
  const playable = (cardId: string) => {
    if (!plan) return false;
    if (CARD_DB[cardId].supertype === 'Energy') return arms(cardId);
    if (CARD_DB[cardId].supertype !== 'Pokemon') return false;
    if (waitsForEnergy && score(cardId) >= 300) return false;
    if (!now.has(cardId)) now.set(cardId, playableFromDeck(state, me, plan, cardId));
    return now.get(cardId)!;
  };
  const first = toHand && !free && !!plan && shuffleFirst(state, me);
  // Stranded (a lone Active, no Basic in hand): a Basic for the Bench before anything else (see `stranded`; Festival
  // Lead: a lone Applin that couldn't evolve yet saved Poké Pad for the Dipplin and attacked, then lost to a Bench-out,
  // Mega Lucario game 55 turn 2). (Not a search that stacks the deck.)
  const basicFirst = (toHand || search.destination === 'bench') && stranded(state, me);
  choices.sort(
    (a, b) =>
      (first ? Number(playable(b.cardId)) - Number(playable(a.cardId)) : 0) ||
      score(a.cardId, copyOf.get(a.index)) - score(b.cardId, copyOf.get(b.index)),
  );
  // (Only the first: the Active isn't alone any more after it. Ethan's Adventure took Pichu as its third card over the
  // only Fire Energy, Mega Lucario games 11, 25 and 35 turn 2.)
  const toFront = (index: number) => {
    if (index > 0) choices.unshift(...choices.splice(index, 1));
  };
  // (Nor when a Basic beside it wouldn't save the game: an evolution the lone Active takes now and survives with goes first. An
  // Ivysaur fell for the last Prize beside a new Ogerpon, with Mega Venusaur ex in the deck: Mega Lucario seed 170006, turn 11.)
  const saver = basicFirst && plan ? choices.findIndex((c) => c.valid && savesTheGame(ready, me, c.cardId)) : -1;
  if (saver >= 0) toFront(saver);
  else if (basicFirst) toFront(choices.findIndex((c) => c.valid && isBasicPokemon(CARD_DB[c.cardId])));
  else if (toHand && !free && plan && max === 1) toFront(tutorToPlayNow(state, me, plan, choices));
  // (The Dragapult ex for this turn's Phantom Dive before a Drakloak that draws one more: vs Mega Lopunny seed 3016,
  // turn 11, passed with a Drakloak that had Fire and Psychic.)
  if (toHand && max === 1 && plan?.keyAttack && keyAttackerFetched(state, me, plan))
    toFront(choices.findIndex((c) => c.valid && CARD_DB[c.cardId].name === plan.keyAttack!.pokemon));
  // A search preference's `upTo`: no more of it once that many are in play, held (a search to hand) or picked.
  const capped = (cardId: string) =>
    !!plan?.priorities?.search?.some((entry) => {
      if (entry.upTo === undefined || !matches(plan, entry.card, cardId)) return false;
      if (entry.from && !entry.from.includes(search.source)) return false;
      // (`upTo: 0` is "not at all while this holds".)
      if (entry.upTo === 0 && !holds(state, me, plan, entry.when)) return false;
      const side = state.players[me];
      const names = [
        ...[side.active, ...side.bench].flatMap((p) => (p ? [p.card.name] : [])),
        ...(toHand ? side.hand : []).map((id) => CARD_DB[id].name),
        ...picks.map((i) => CARD_DB[side.deck[i]].name),
      ];
      return names.filter((name) => name === CARD_DB[cardId].name).length >= entry.upTo;
    });
  // Secret Box doesn't take back an Item or Supporter it was just paid with while there is another of that kind: it
  // spent a pick on nothing (the checks on every deck, 2026-12-24: 5 of 380 games). Not a card the plan pays with on
  // purpose (Ethan's Adventure), nor a Stadium or Tool, often the deck's only one. Nor Ultra Ball: it finds any Pokemon,
  // and Fighting Gong in its place won 201 of 300 games played on to its 213 (Mega Lucario game 14, turn 1).
  const paid = !takeBack && search.source === 'Secret Box' ? state.players[me].discard.slice(-3) : [];
  const kindOf = (id: string) =>
    ['Item', 'Supporter'].find((kind) => CARD_DB[id].subtypes?.includes(kind));
  const sameCard = (id: string) => (other: string) => CARD_DB[other].name === CARD_DB[id].name;
  // Nor one that makes a better Knock Out with the other picks: Boss's Orders was paid, and with the Air Balloon of the
  // same search it was worth 2 Prizes (Dragapult against Mega Lucario game 16, turn 6).
  const takesPrizes = (id: string) => {
    const usual = quiet(() => chooseSearchAction(state, me, false, true));
    if (usual?.type !== 'ResolveSearch') return false;
    const lineWith = (picks: number[]) => {
      const held = applyAction(state, { type: 'ResolveSearch', player: me, picks });
      return held === state || held.pendingChoice || held.pendingSearch ? null : bestLine(held, me);
    };
    const line = lineWith(usual.picks);
    if (!line) return false;
    const without = lineWith(usual.picks.filter((i) => !sameCard(id)(state.players[me].deck[i])));
    return !without || line.prizes > without.prizes || (line.wins && !without.wins);
  };
  const takesBack = (id: string) =>
    paid.some(sameCard(id)) &&
    CARD_DB[id].name !== 'Ultra Ball' &&
    !!kindOf(id) &&
    !plan?.priorities?.discard?.some((entry) => matches(plan, entry.card, id)) &&
    choices.some(
      (c) => c.valid && kindOf(c.cardId) === kindOf(id) && !paid.some(sameCard(c.cardId)),
    ) &&
    !takesPrizes(id);
  // A second copy of a Supporter held or picked, while the search has another card to take: one is played a turn, and
  // Talon Hunt took two Cyrano, and two Judge (Mega Rayquaza vs N Zoroark seed 140000 and Mega Sharpedo seed 140002).
  const heldCard = (id: string) =>
    [...state.players[me].hand, ...picks.map((i) => state.players[me].deck[i])].some(sameCard(id));
  const secondSupporter = (id: string) =>
    ATTACK_SEARCHES.has(search.source) &&
    !!CARD_DB[id].subtypes?.includes('Supporter') &&
    heldCard(id) &&
    choices.some((c) => c.valid && !picks.includes(c.index) && !heldCard(c.cardId));
  // Why each card in the order was passed over, for the move's note (see why.ts).
  const skipped: string[] = [];
  const skip = (cardId: string, reason: string) => {
    if (whyOn() && skipped.length < 4) skipped.push(`${CARD_DB[cardId].name}: ${reason}`);
  };
  for (const choice of choices) {
    if (picks.length >= max) break;
    if (!choice.valid) continue;
    if (paid.length > 0 && takesBack(choice.cardId)) {
      skip(choice.cardId, 'just paid with it');
      continue;
    }
    // An attack's search takes one Supporter of a kind: next turn plays one (see `secondSupporter`).
    if (secondSupporter(choice.cardId)) {
      skip(choice.cardId, 'that Supporter is held already');
      continue;
    }
    // A Legendary Stadium needs both halves: never a second copy of the half already held or picked.
    if (
      toHand &&
      isLegendaryStadium(CARD_DB[choice.cardId]) &&
      [...state.players[me].hand, ...picks.map((i) => state.players[me].deck[i])].includes(
        choice.cardId,
      )
    ) {
      skip(choice.cardId, 'a second copy of the Legendary half');
      continue;
    }
    const unwanted =
      plan &&
      search.destination === 'bench' &&
      picks.length >= searchLimits(state, search).min &&
      (!mayBench(state, me, plan, CARD_DB[choice.cardId]) ||
        heldBack(state, me, plan, CARD_DB[choice.cardId]));
    if (unwanted) {
      skip(choice.cardId, 'not benched now (mayBench / heldBack)');
      continue;
    }
    if (
      plan &&
      !free &&
      picks.length >= searchLimits(state, search).min &&
      overfilled(state, me, plan, choice.cardId, picks, search.destination)
    ) {
      {
        skip(choice.cardId, 'overfilled');
        continue;
      }
    }
    if (plan && picks.length >= searchLimits(state, search).min && capped(choice.cardId)) {
      skip(choice.cardId, 'upTo cap reached');
      continue;
    }
    // The user: a Pokemon off the board plan leaves a Bench space for each board piece still missing.
    if (
      plan?.keyAttack &&
      search.destination === 'bench' &&
      picks.length >= searchLimits(state, search).min &&
      boardWant(boardSlots(plan, state, me), CARD_DB[choice.cardId]) === null &&
      state.players[me].benchLimit - state.players[me].bench.length - picks.length <=
        boardSlots(plan, state, me).filter((slot) => slot.occupant === null).length
    ) {
      {
        skip(choice.cardId, 'keeps Bench room for the board');
        continue;
      }
    }
    const type = distinctKey(CARD_DB[choice.cardId], search);
    if (type !== null && types.has(type)) {
      skip(choice.cardId, 'type already taken');
      continue;
    }
    // "Basic Pokemon or Evolution Pokemon": a card must fit an alternative together with the earlier picks.
    const chosen = [...picks.map((i) => state.players[me].deck[i]), choice.cardId];
    if (!picksFitModes(search, chosen)) {
      skip(choice.cardId, "doesn't fit the modes");
      continue;
    }
    if (type !== null) types.add(type);
    picks.push(choice.index);
  }
  // A free search has room left for what a cap held back (a third Dunsparce), rather than take nothing for it.
  for (const choice of free && plan ? choices : []) {
    if (picks.length >= max) break;
    if (!choice.valid || picks.includes(choice.index) || score(choice.cardId) >= 600) continue;
    const taken = [...picks.map((i) => state.players[me].deck[i]), choice.cardId];
    const type = distinctKey(CARD_DB[choice.cardId], search);
    if ((type !== null && types.has(type)) || !picksFitModes(search, taken)) continue;
    if (type !== null) types.add(type);
    picks.push(choice.index);
  }
  note(
    () =>
      `search ${search.source}: took ${picks.map((i) => CARD_DB[state.players[me].deck[i]]?.name ?? '?').join(', ') || 'nothing'}` +
      ` | order (best first) ${choices
        .filter((c) => c.valid)
        .slice(0, 6)
        .map((c) => `${CARD_DB[c.cardId].name} ${score(c.cardId, copyOf.get(c.index)).toFixed(0)}`)
        .join(', ')}` +
      (skipped.length ? ` | passed: ${skipped.join('; ')}` : ''),
  );
  // An attack's own search (Talon Hunt) leaves the hand small enough for the Active to live through their hand attack.
  const room =
    plan?.playsHandDown && toHand && min === 0 && ATTACK_SEARCHES.has(search.source) ? roomInHand(state, me) : null;
  if (room !== null && room < picks.length) picks.length = room;
  return { type: 'ResolveSearch', player: me, picks };
}

/** Attacks whose search ends the turn. */
const ATTACK_SEARCHES = new Set(['Talon Hunt']);

/** Energy in hand that the turn's manual attachment can still add, while an effect (Crispin) attaches another. */
const spareEnergy = (state: GameState, me: PlayerId): string[] =>
  state.turnFlags.energyAttached
    ? []
    : state.players[me].hand.filter((id) => CARD_DB[id].supertype === 'Energy');

/**
 * The bot attaches held Energy cards to its Active Pokemon, one by one, and finishes when none are
 * left to attach.
 */
export function chooseAttachAction(state: GameState, me: PlayerId): Action | null {
  const held = state.pendingAttach;
  if (!held || held.player !== me) return null;
  const walled = isWallDeck(state, me) ? wallHeld(state, me) : null;
  if (walled) return walled;
  const fed = crispinStep(state, me);
  if (fed) return fed;
  const surged = held.source === 'Sinister Surge' ? surgeTarget(state, me, held) : null;
  if (surged !== null) return { type: 'ResolveAttach', player: me, card: 0, target: surged };
  let index = held.cards.findIndex((_, i) => heldAttachable(held, i));
  // Of several held Energy (Crispin's), the one the attackers want most.
  const plan = planFor(state, me);
  if (plan && index >= 0 && !held.fixedTarget) {
    const attachable = held.cards.filter((_, i) => heldAttachable(held, i));
    const side = state.players[me];
    const wanted = (hand: string[]) =>
      attackerEnergy(
        {
          ...state,
          pendingAttach: null,
          turnFlags: { ...state.turnFlags, energyAttached: false },
          players: { ...state.players, [me]: { ...side, hand } },
        },
        me,
        plan,
        undefined,
        spareEnergy(state, me),
      );
    // Crispin's Grass goes to the hand for Teal Dance, one more Energy and a card, when the other one is of use too.
    const others = attachable.filter((id) => CARD_DB[id].name !== 'Grass Energy');
    const forDance =
      !plan.keyAttack &&
      held.source === 'Crispin' &&
      others.length > 0 &&
      others.length < attachable.length &&
      grassForDance(state, me);
    const best = (forDance ? wanted(others) : null) ?? wanted(attachable);
    // (Nor on the Pokemon that would dance, or with no attacker to want it: Basic Box vs Mega Lucario game 19 of the
    // checks on every deck, turn 8.)
    const onto = best && best.target !== 'active' ? side.bench[best.target] : side.active;
    const dances = !best || onto?.card.abilities?.some((ability) => ability.name === 'Teal Dance');
    const chosen = forDance && dances ? others[0] : best?.cardId;
    const at = held.cards.findIndex((id, i) => id === chosen && heldAttachable(held, i));
    if (at >= 0) index = at;
  }
  if (index >= 0 && held.allToOne) {
    // "Attach them to 1 of your Pokémon" (Azurill, Smoochum, ...): every card found goes to the Pokémon that needs
    // them most for an attack.
    const target = allToOneTarget(state, me, held);
    if (target === null) return { type: 'FinishAttach', player: me };
    return { type: 'ResolveAttach', player: me, card: index, target };
  }
  if (index >= 0 && (held.targetType || held.targetTypes || held.targetRule || held.targetPrefix)) {
    // Tail Generator: only Pokémon of one type; the Active one first, else the Benched one with the most Energy.
    const side = state.players[me];
    const fits = (pokemon: PokemonInPlay | null | undefined) =>
      !!pokemon && heldTargetFits(held, pokemon) && !(held.benchOnly && pokemon === side.active);
    if (held.source === 'Punk Up') return punkUpAttach(state, me, index);
    // (For some Pokémon only: toward an attack first, so it isn't all on one that has enough.)
    const planned = plan && held.targetPrefix ? attachTarget(state, me, held.cards[index]) : null;
    if (planned !== null && fits(planned === 'active' ? side.active : side.bench[planned]))
      return { type: 'ResolveAttach', player: me, card: index, target: planned };
    if (fits(side.active))
      return { type: 'ResolveAttach', player: me, card: index, target: 'active' };
    let best = -1;
    side.bench.forEach((pokemon, slot) => {
      if (
        fits(pokemon) &&
        (best < 0 || pokemon.energyCards.length > side.bench[best].energyCards.length)
      )
        best = slot;
    });
    if (best < 0) return { type: 'FinishAttach', player: me };
    return { type: 'ResolveAttach', player: me, card: index, target: best };
  }
  if (index >= 0 && held.benchOnly) {
    // Heavy Baton: the Benched Pokémon with the most Energy already (the one closest to attacking).
    const bench = state.players[me].bench;
    if (bench.length === 0) return { type: 'FinishAttach', player: me };
    let best = 0;
    bench.forEach((pokemon, slot) => {
      if (pokemon.energyCards.length > bench[best].energyCards.length) best = slot;
    });
    return { type: 'ResolveAttach', player: me, card: index, target: best };
  }
  if (index >= 0) {
    return {
      type: 'ResolveAttach',
      player: me,
      card: index,
      target: held.fixedTarget ?? attachTarget(state, me, held.cards[index]),
    };
  }
  return { type: 'FinishAttach', player: me };
}

/**
 * Where a search's Energy cards, all for 1 Pokémon (`allToOne`), go: the Pokémon an attack gets closest to being paid
 * for (a ready attack first, then the most Energy still missing from one that is filled), by the plan's own pick
 * when the deck has one, else the one with the most Energy already. Null when no Pokémon may take them.
 */
function allToOneTarget(
  state: GameState,
  me: PlayerId,
  held: NonNullable<GameState['pendingAttach']>,
): 'active' | number | null {
  const side = state.players[me];
  const cards = held.cards.filter((_, i) => heldAttachable(held, i));
  const spots = [
    ...(side.active && !held.benchOnly
      ? [{ pokemon: side.active, target: 'active' as const }]
      : []),
    ...side.bench.map((pokemon, target) => ({ pokemon, target })),
  ].filter(({ pokemon }) => heldTargetFits(held, pokemon));
  if (spots.length === 0) return null;
  const plan = planFor(state, me);
  if (plan && cards.length > 0 && retreatEnergyWanted(state, me, plan) === 0) {
    const planned = attackerEnergy(
      {
        ...state,
        pendingAttach: null,
        turnFlags: { ...state.turnFlags, energyAttached: false },
        players: { ...state.players, [me]: { ...side, hand: cards } },
      },
      me,
      plan,
      undefined,
      spareEnergy(state, me),
    );
    if (planned && spots.some(({ target }) => target === planned.target)) return planned.target;
  }
  const score = (pokemon: PokemonInPlay): number => {
    const now = energyOn(state, pokemon);
    const then = [...now, ...cards.flatMap((id) => energyFrom(state, pokemon, id))];
    // The attack the Energy gets closest to being paid: ready after this beats merely closer.
    let best = 0;
    for (const attack of pokemon.card.attacks ?? []) {
      const before = shortfall(now, attack.cost);
      const after = shortfall(then, attack.cost);
      if (after >= before) continue;
      best = Math.max(best, (after === 0 ? 100 : 0) + 10 * (before - after) - after);
    }
    return best * 100 + now.length;
  };
  return spots.reduce((top, spot) => (score(spot.pokemon) > score(top.pokemon) ? spot : top))
    .target;
}

/**
 * How many Energy a line of the rules (see `lines`) still wants on the Active to pay its retreat, for a set-up
 * attacker on the Bench to come up; 0 when no line applies.
 */
function retreatEnergyWanted(state: GameState, me: PlayerId, plan: DeckStrategy | null): number {
  if (!plan) return 0;
  const rules = rulesFor(plan);
  const applies = (rules.lines ?? []).some((line) => {
    const attach = line.steps.findIndex(
      (step) => step.move === 'attachEnergy' && step.to === 'active',
    );
    return (
      attach >= 0 &&
      line.steps.slice(attach + 1).some((step) => step.move === 'retreat') &&
      holds(state, me, plan, line.when)
    );
  });
  return applies ? retreatShortfall(state, me, plan) : 0;
}

/**
 * The Basic Energy that starts paying the retreat of an Active that never attacks, while a Benched attacker is ready:
 * the hand has all that is missing. (Dragapult game 114 of seed 1000: a gusted Thwackey sat Active for ten turns in
 * front of two Dipplin with Energy, and the Grass went on those as their second.)
 */
function stuckActiveEnergy(state: GameState, me: PlayerId, plan: DeckStrategy): string | null {
  const { active, bench, hand } = state.players[me];
  if (!active || state.turnFlags.energyAttached) return null;
  if (plan.noRetreat?.includes(active.card.name)) return null;
  if (growsInto(plan, active.card.name) || hasEnergyToAttack(state, active)) return null;
  const missing = retreatCostOf(state, me, active).cost - energyOn(state, active).length;
  const basics = hand.filter((id) => isBasicEnergy(id));
  if (missing <= 0 || basics.length < missing) return null;
  const ready = bench.some(
    (p) => growsInto(plan, p.card.name)?.name === p.card.name && hasEnergyToAttack(state, p),
  );
  return ready ? basics[0] : null;
}

/**
 * Where a held Energy (Metal Maker's, in any way you like) goes: toward an attacker, as the turn's own
 * attachment would, otherwise the Active.
 */
function attachTarget(state: GameState, me: PlayerId, cardId: string): 'active' | number {
  const plan = planFor(state, me);
  const side = state.players[me];
  if (plan && retreatEnergyWanted(state, me, plan) > 0) return 'active';
  const probe: GameState = {
    ...state,
    pendingAttach: null,
    turnFlags: { ...state.turnFlags, energyAttached: false },
    players: { ...state.players, [me]: { ...side, hand: [cardId] } },
  };
  // Nobody it brings closer to an attack: where it does something at all, rather than a second Fire on the Active.
  const useful = (): 'active' | number => {
    if (!idleEnergy(probe, me, 'active', cardId)) return 'active';
    const slot = side.bench.findIndex((_, index) => !idleEnergy(probe, me, index, cardId));
    return slot >= 0 ? slot : 'active';
  };
  if (!plan) return plainAttachment(probe, me, [cardId])?.target ?? useful();
  const wanted = attackerEnergy(probe, me, plan, undefined, spareEnergy(state, me));
  if (wanted) return wanted.target;
  // One no attack asks for (Darkness) goes where the plan's `attach` rules want it.
  const ruled = energyByRule(probe, me, plan);
  if (ruled?.type === 'AttachEnergy') return ruled.target;
  // (Crispin's spare Fighting went on Meowth ex, with two Teal Mask Benched: Basic Box vs Mega Lucario seed 91007, turn 4.)
  const spare = plan.manualAttach ? spareAttachment(probe, me, plan.manualAttach) : null;
  return spare?.type === 'AttachEnergy' ? spare.target : useful();
}

/**
 * Rapid Vernier only for a Knock Out, and Snow Sink on a Stadium that isn't the bot's own or to shed liabilities.
 */
function botUsesAbility(state: GameState, me: PlayerId, key: string): boolean {
  if (key === 'Iron Leaves ex|Rapid Vernier') {
    const found = planFor(state, me);
    return !!found?.vernier && vernierWorthIt(state, me, found);
  }
  // Heals all damage but discards the Energy: the bot keeps its Energy.
  if (key === 'Whimsicott|Wafting Heal') return false;
  // An on-play Ability follows the plan's `uses` rules too (Psychic Draw not into a deck-out).
  const plan = planFor(state, me);
  const card = BOT_CARDS.find((found) => found.name === key.split('|')[0]);
  if (plan && card) {
    const rules = (plan.uses ?? []).filter((rule) => matches(plan, rule.card, card.id));
    const allowed = rules.every((rule) =>
      rule.use === 'only'
        ? holds(state, me, plan, rule.when)
        : rule.use !== 'never' || !holds(state, me, plan, rule.when),
    );
    if (!allowed) return false;
  }
  if (key === 'Chien-Pao|Snow Sink') {
    return state.stadiumOwner !== me || (!!plan?.trimOwnStadium && trimWorthIt(state, me));
  }
  if (key === 'Hariyama|Heave-Ho Catcher') {
    return (
      bestLine(state, me, { heaved: true })?.source === 'heave' ||
      gustTarget({ ...state, pendingConfirm: null }, me) !== null
    );
  }
  return true;
}

/**
 * The bot says yes to an optional Ability that triggers when it plays a Pokemon, and takes an attack's
 * add-on only when it is what finishes the Defending Pokemon.
 */
export function chooseConfirmAction(state: GameState, me: PlayerId): Action | null {
  const confirm = state.pendingConfirm;
  if (!confirm || confirm.player !== me) return null;
  // Backtrack Badge: flip again when the coins came up mostly tails.
  if (confirm.key === 'Backtrack Badge' && state.badgeRedo) {
    return {
      type: 'ResolveConfirm',
      player: me,
      yes: state.badgeRedo.tails > state.badgeRedo.heads,
    };
  }
  // A second attack (Festival Lead) is always taken; an on-play Ability unless it would work against the bot.
  const yes =
    confirm.attack && !confirm.attack.again
      ? botTakesAddon(state, me, confirm.attack)
      : botUsesAbility(state, me, confirm.key);
  return { type: 'ResolveConfirm', player: me, yes };
}

/** The bot's answer to a choice (target, hand cards, Energy) it owes. */
/**
 * Janine's Secret Art: the Pokemon (up to 2) that get an Energy. The pair that gives the best Knock Out this turn
 * (the Active is Poisoned, which turns Binding Mochi on); else wherever the Energy is wanted most: attackers short of
 * Energy, main ones first, the Active only when it can't attack without it.
 */
function janinePicks(
  state: GameState,
  me: PlayerId,
  choice: NonNullable<GameState['pendingChoice']>,
): Action {
  const resolve = (picks: number[]): Action => ({ type: 'ResolveChoice', player: me, picks });
  const indices = choice.options.map((_, index) => index);
  const sets: number[][] = [
    ...indices.map((a) => [a]),
    ...indices.flatMap((a) => indices.filter((b) => b > a).map((b) => [a, b])),
  ];
  const prizesWith = (picks: number[]) => {
    const asked = applyAction(state, resolve(picks));
    if (!asked.pendingSearch) return 0;
    const next = applyAction(asked, {
      type: 'ResolveSearch',
      player: me,
      picks: firstPicks(asked, asked.pendingSearch),
    });
    if (next === asked || next.pendingChoice || next.pendingSearch) return 0;
    return bestLine(next, me)?.prizes ?? 0;
  };
  let best: number[] | null = null;
  let most = 0;
  for (const picks of sets) {
    const prizes = prizesWith(picks);
    if (prizes > most) [best, most] = [picks, prizes];
  }
  const plan = planFor(state, me);
  const wants = choice.options
    .map((option, index) => {
      if (option.kind !== 'pokemon') return null;
      const pokemon =
        option.slot === 'active' ? state.players[me].active : state.players[me].bench[option.slot];
      const goal = pokemon && plan ? energyGoal(state, plan, pokemon) : null;
      if (!pokemon || !plan || !goal || goal.short <= 0) return null;
      // (The Poison is the price for the Active: only when it can't attack otherwise.)
      if (option.slot === 'active' && hasEnergyToAttack(state, pokemon)) return null;
      return { index, rank: goal.rank, short: goal.short };
    })
    .filter((entry): entry is { index: number; rank: 0 | 1; short: number } => entry !== null)
    .sort((a, b) => a.rank - b.rank || b.short - a.short);
  const wanted = wants.map((entry) => entry.index);
  if (!best) return resolve(wanted.slice(0, 2));
  // One Energy made the Knock Out: the second is free for a Benched Pokemon that wants it (mr-mega-excadrill game 1,
  // turn 6: it was left in the deck), unless the Knock Out is lost by it.
  if (best.length === 1) {
    const second = wanted.find((index) => {
      const option = choice.options[index];
      return !best!.includes(index) && option.kind === 'pokemon' && option.slot !== 'active';
    });
    if (second !== undefined) {
      const both = [...best, second].sort((a, b) => a - b);
      if (prizesWith(both) >= most) return resolve(both);
    }
  }
  return resolve(best);
}

/**
 * The Pokemon the plan's `targets` for this attack pick for its chosen damage (Cruel Arrow: Drakloak first), the
 * one with the most Energy among equals. Null to leave the usual pick: no rule, none of them can be damaged, or
 * the usual one wins the game.
 */
function plannedTarget(state: GameState, me: PlayerId): number | null {
  const choice = state.pendingChoice!;
  const plan = planFor(state, me);
  const attacker = state.players[me].active?.card.name;
  const rule = plan?.attacks?.find(
    (entry) => entry.pokemon === attacker && entry.attack === choice.data?.attack,
  );
  if (!plan || !rule?.targets) return null;
  const slots = choice.options.flatMap((o) => (o.kind === 'pokemon' ? [o.slot] : []));
  const hits = rankTargets(state, me, slots, Number(choice.data?.damage ?? 0));
  const best = hits[0];
  if (best?.knockOut && (best.pokemon.card.prizeValue ?? 1) >= state.players[me].prizes.length) {
    return null;
  }
  for (const entry of rule.targets) {
    const found = hits
      .filter(
        (hit) =>
          hit.damage > 0 &&
          matches(plan, entry.card, hit.pokemon.card.id) &&
          (!entry.energized || hit.pokemon.energyCards.length > 0),
      )
      .sort((a, b) => b.pokemon.energyCards.length - a.pokemon.energyCards.length)[0];
    if (found) return slots.indexOf(found.slot);
  }
  return null;
}

/** A Supporter that shuffles the hand away to draw (Lillie's Determination). */
/** The first of the plan's spare Stadiums (`burnBeforeShuffle`) in hand that can be played now. */
const stadiumToBurn = (state: GameState, me: PlayerId, plan: DeckStrategy | null) => {
  for (const { card, when } of plan?.burnBeforeShuffle ?? []) {
    const id = state.players[me].hand.find((held) => CARD_DB[held].name === card);
    if (id && canPlayTrainer(state, me, id) && holds(state, me, plan!, when)) return id;
  }
  return undefined;
};

const shufflesHand = (id: string): boolean =>
  !!CARD_DB[id].subtypes?.includes('Supporter') && purposesOf(id).includes('shuffleDraw');

export function chooseChoiceAction(state: GameState, me: PlayerId, reach = true): Action | null {
  const choice = state.pendingChoice;
  if (!choice || choice.player !== me) return null;
  const walled = isWallDeck(state, me) ? wallChoice(state, me, choice) : null;
  if (walled) return { type: 'ResolveChoice', player: me, picks: walled };
  const sneaked = isSneakDeck(state, me) ? sneakChoice(state, me, choice) : null;
  if (sneaked) return { type: 'ResolveChoice', player: me, picks: sneaked };
  const aimed = tryChoice(state, me, answered(me)) ?? scoopChoice(state, me);
  if (aimed) return { type: 'ResolveChoice', player: me, picks: aimed };
  const stacking = stackChoice(state, me, choice);
  if (stacking) return stacking;
  const switching =
    switchStep(state, me) ??
    stretchStep(state, me) ??
    candyStep(state, me) ??
    supporterStep(state, me) ??
    boxStep(state, me) ??
    patchStep(state, me) ??
    solarChoice(state, me);
  if (switching) return switching;
  const paying = reach ? reachPay(state, me, (at) => chooseChoiceAction(at, me, false), (at) => usualPicks(at, me)) : null;
  if (paying) return paying;
  const recovering = planFor(state, me);
  // Its Energy for the Pokemon readied before a draw (see readyBeforeDraw.ts), as when it was played.
  if (
    choice.source === 'Night Stretcher' &&
    recovering &&
    state.players[me].hand.some(shufflesHand)
  ) {
    const ready = readyBeforeDraw(state, me, recovering);
    if (ready) return ready;
  }
  if (choice.source === 'Night Stretcher' && recovering?.recover) {
    const wanted = recoverCard({ ...state, pendingChoice: null }, me, recovering);
    const index = choice.options.findIndex((o) => o.kind === 'discard' && o.cardId === wanted);
    if (index >= 0) return { type: 'ResolveChoice', player: me, picks: [index] };
  }
  // A gust brings up the Pokemon it was played for.
  if (choice.handler === 'bossOrders' && choice.source !== GIOVANNI) {
    const heaved = choice.source === 'Heave-Ho Catcher';
    // (Boss's Orders has been played, so the line is read as before it.)
    const before = { ...state, turnFlags: { ...state.turnFlags, supporterPlayed: false } };
    const line = heaved
      ? bestLine(state, me, { heaved })
      : bestLine(before, me, { fetching: true });
    // A Boss's Orders played for the faster way to the win (see `routeChoice`), read as before it was played.
    const bossId = BOT_CARDS.find((card) => card.name === "Boss's Orders")?.id;
    const side = before.players[me];
    const routed =
      choice.source === "Boss's Orders" && bossId
        ? routeChoice(
            {
              ...before,
              pendingChoice: null,
              players: { ...before.players, [me]: { ...side, hand: [...side.hand, bossId] } },
            },
            me,
            { gusting: true },
          )
        : null;
    const slot =
      routed?.gust ??
      line?.gust ??
      gustTarget({ ...state, pendingChoice: null }, me)?.benchSlot ??
      (heaved ? undefined : (stallGust({ ...state, pendingChoice: null }, me) ?? undefined));
    const index = choice.options.findIndex(
      (option) => option.kind === 'pokemon' && option.slot === slot,
    );
    if (index >= 0) return { type: 'ResolveChoice', player: me, picks: [index] };
  }
  if (choice.handler === 'grandTree') {
    // The Knock Out that Grand Tree was used for comes first, then any Basic it costs nothing on.
    const slots = choice.options.map((option) => (option.kind === 'pokemon' ? option.slot : null));
    const { active, bench } = state.players[me];
    const knocksOut = slots.findIndex((slot) => {
      if (slot === null) return false;
      const basic = (slot === 'active' ? active! : bench[slot]).card.name;
      return treeKnocksOut(state, me, slot, basic);
    });
    const index =
      knocksOut >= 0
        ? knocksOut
        : slots.findIndex(
            (slot) =>
              slot !== null &&
              treeSlots(state, me).includes(slot) &&
              !treeWastes(state, me, slot),
          );
    if (index >= 0) return { type: 'ResolveChoice', player: me, picks: [index] };
  }
  if (choice.handler === 'janineSecretArt') return janinePicks(state, me, choice);
  if (choice.handler === 'attachFromDiscard' && choice.source === "N's PP Up") {
    // The plan's own pick (below), unless another one gives a better Knock Out (see koPlan.ts). (Taking the first one
    // that left a Knock Out put it on N's Zekrom, or on a Zoroark ex with its 2 Energy, whenever the Active already had
    // the Knock Out: misplay review, 2026-12-24.)
    const plan = planFor(state, me);
    const worth = choice.options.map((_, index) => {
      const next = applyAction(state, { type: 'ResolveChoice', player: me, picks: [index] });
      const line = next !== state && !next.pendingChoice ? bestLine(next, me) : null;
      return line ? line.prizes + (line.wins ? 10 : 0) : 0;
    });
    const most = Math.max(...worth);
    const own = plan ? planPicks(state, me, plan, choice)?.[0] : undefined;
    if (most > 0 && (own === undefined || worth[own] < most))
      return { type: 'ResolveChoice', player: me, picks: [worth.indexOf(most)] };
  }
  if (TIE_BROKEN.includes(choice.source) && ['trifrost', 'attackTarget'].includes(choice.handler)) {
    return { type: 'ResolveChoice', player: me, picks: copyTargetPicks(state, me, choice) };
  }
  if (choice.handler === 'attackTarget') {
    const index = plannedTarget(state, me);
    if (index !== null) return { type: 'ResolveChoice', player: me, picks: [index] };
  }
  if (choice.handler === 'copyAttack') {
    const attacks = choice.options.flatMap((option) => (option.kind === 'attack' ? [option] : []));
    const index = bestCopy({ ...state, pendingChoice: null }, me, attacks);
    return { type: 'ResolveChoice', player: me, picks: [index] };
  }
  if (choice.handler === 'subjugatingChains') {
    // Whoever comes in for the best Knock Out this turn (see `chained` in koPlan.ts), the fewest cards for it (the line that
    // used Chains; on a tie the first came in, an empty Zoroark ex that then had to retreat: mr-dragapult game 2, turn
    // 9), else the first.
    let pick = 0;
    let most = -1;
    let cheapest = Infinity;
    choice.options.forEach((_, index) => {
      const next = applyAction(state, { type: 'ResolveChoice', player: me, picks: [index] });
      if (next === state || next.pendingChoice) return;
      const line = bestLine(next, me);
      const prizes = line ? line.prizes + (line.wins ? 10 : 0) : 0;
      const cost = line?.cost ?? Infinity;
      if (prizes > most || (prizes === most && cost < cheapest))
        [pick, most, cheapest] = [index, prizes, cost];
    });
    // No Knock Out either way: the Pokemon the plan wants Active (see `planRetreat`).
    const plan = planFor(state, me);
    const wanted =
      most <= 0 && plan
        ? (wantedSwap({ ...state, pendingChoice: null }, me, plan) ?? fodderSlot(state, me, plan))
        : null;
    if (wanted !== null) {
      const index = choice.options.findIndex(
        (option) => option.kind === 'pokemon' && option.slot === wanted,
      );
      if (index >= 0) pick = index;
    }
    return { type: 'ResolveChoice', player: me, picks: [pick] };
  }
  if (choice.source === GIOVANNI) return giovanniChoice(state, me, choice);
  const plan = planFor(state, me);
  // Glass Trumpet attaches in the order picked: the plan's spare-Energy order (Mega Kangaskhan ex first).
  if (plan?.manualAttach && choice.handler === 'trumpetTargets') {
    const { spare } = plan.manualAttach;
    const rank = (index: number) => {
      const option = choice.options[index];
      const pokemon = option.kind === 'pokemon' && state.players[me].bench[option.slot as number];
      const at = pokemon ? spare.indexOf(pokemon.card.name) : -1;
      return at < 0 ? spare.length : at;
    };
    const picks = choice.options.map((_, index) => index).sort((a, b) => rank(a) - rank(b));
    return { type: 'ResolveChoice', player: me, picks: picks.slice(0, choice.max) };
  }
  if (plan?.drawer && choice.handler === 'azSwitch') {
    const slot = tranquilityTarget({ ...state, pendingChoice: null }, me, plan);
    const index = choice.options.findIndex(
      (option) => option.kind === 'pokemon' && option.slot === slot,
    );
    if (index >= 0) return { type: 'ResolveChoice', player: me, picks: [index] };
  }
  if (plan && choice.source === 'Energy Switch') {
    // (The card has left the hand: counted as still held.)
    const move = energySwitchMove({ ...state, pendingChoice: null }, me, plan, 1);
    const index = choice.options.findIndex((option) =>
      option.kind === 'energy'
        ? option.slot === move?.from && option.index === move.index
        : option.kind === 'pokemon' && option.slot === move?.to,
    );
    if (index >= 0) return { type: 'ResolveChoice', player: me, picks: [index] };
  }
  // Rare Candy for a hand attack goes on the Basic it was played for (see `candyTarget`).
  if (choice.handler === 'rareCandyTarget' && plan?.handAttack) {
    // (The Candy has left the hand: asked as if it were still there.)
    const candy = BOT_CARDS.find((card) => card.name === 'Rare Candy')!.id;
    const side = state.players[me];
    const before = {
      ...state,
      pendingChoice: null,
      players: { ...state.players, [me]: { ...side, hand: [...side.hand, candy] } },
    };
    const slot = candyTarget(before, me, plan) ?? 'active';
    const index = choice.options.findIndex(
      (option) => option.kind === 'pokemon' && option.slot === slot,
    );
    if (index >= 0) return { type: 'ResolveChoice', player: me, picks: [index] };
  }
  if (plan && choice.handler === 'ripeningCharge') {
    return { type: 'ResolveChoice', player: me, picks: ripeningPick(state, me, plan, choice) };
  }
  if (plan?.trimOwnStadium && choice.handler === 'benchTrim') {
    return { type: 'ResolveChoice', player: me, picks: trimPicks(state, me, choice) };
  }
  if (plan?.vernier && choice.handler === 'vernierEnergy') {
    return { type: 'ResolveChoice', player: me, picks: vernierPicks(state, me, choice) };
  }
  const planned = planPicks({ ...state, pendingChoice: null }, me, rulesFor(plan), choice, true);
  return { type: 'ResolveChoice', player: me, picks: planned ?? botChoicePicks(state, choice) };
}

/**
 * Let the bot answer every deck search and choice it owes (used by the store, like its setup). An
 * effect can ask several questions in a row, so this repeats until nothing is pending for the bot.
 */
export function runBotSearch(
  state: GameState,
  me: PlayerId = 'bot',
  record?: (action: Action) => void,
): GameState {
  let current = state;
  for (let guard = 0; guard < 12; guard += 1) {
    const action =
      chooseConfirmAction(current, me) ??
      chooseSearchAction(current, me) ??
      chooseChoiceAction(current, me) ??
      chooseAttachAction(current, me);
    if (!action) break;
    const next = applyAction(current, action);
    if (next === current) break;
    record?.(action);
    current = next;
  }
  return current;
}

/**
 * The Prizes this Benched Pokemon would take attacking as the Active, on the bot's next turn (a promotion
 * happens in the middle of the opponent's, so the turn is read as the bot's own).
 */
function prizesAsActive(state: GameState, me: PlayerId, index: number): number {
  const side = state.players[me];
  const bench = side.bench.slice();
  const [promoted] = bench.splice(index, 1);
  const at: GameState = {
    ...state,
    phase: 'main',
    turn: me,
    turnFlags: { ...state.turnFlags, attacked: false, attackUsed: undefined, damageBoosts: [] },
    players: { ...state.players, [me]: { ...side, active: promoted, bench } },
  };
  return Math.max(0, ...usableAttacks(at, me).map((entry) => attackOutcome(at, me, entry).prizes));
}

/**
 * Who to put in front when none of the Bench can attack: someone to sacrifice. The one easiest to replace
 * (most copies left in the deck and hand), then the less important attacker (the one lowest on the board,
 * a secondary one like Hariyama before the main line), and never a main attacker that is not ready: it would
 * give up its Prizes for nothing.
 */
function sacrifice(state: GameState, me: PlayerId, plan: DeckStrategy, pokemon: PokemonInPlay) {
  const { deck, hand } = state.players[me];
  const name = pokemon.card.name;
  // The only copy source on the Bench (N's Zekrom): the attacker that comes up next turn needs it there, so a copy left in
  // the deck doesn't make it the one to lose. (With a free retreat it comes back.)
  const onlySource =
    !!plan.shield?.guard.includes(name) &&
    attackerRank(plan, name) === null &&
    !retreatsFree(state, me, pokemon) &&
    state.players[me].bench.filter((p) => p.card.name === name).length === 1;
  const copies = onlySource
    ? 0
    : [...deck, ...hand].filter((id) => CARD_DB[id].name === name).length;
  const slot = (plan.board ?? []).findIndex((piece) => piece.card === name);
  const importance = slot >= 0 ? slot : (plan.board ?? []).length;
  const main = attackerRank(plan, name) === 0;
  // One of the last lines the deck needs goes after a Pokemon it can do without (Meowth ex, a liability at 1000000),
  // unless its evolution is in hand: it comes up to evolve.
  const needed =
    !hand.some((id) => CARD_DB[id].evolvesFrom === name) &&
    state.players[me].bench.some((other) => neededLine(state, me, plan, pokemon, other));
  return (
    copies * 1000 +
    importance * 10 -
    (main ? 500000 : 0) -
    (needed ? 2000000 : 0) -
    prizeValue(state, pokemon) * 1500
  );
}

/** The Energy in the deck that Hilda, Fighting Gong or Petrel (for the Gong) in hand finds next turn (`findersForKnockOut`). */
function energyToFind(state: GameState, me: PlayerId, plan: DeckStrategy): string[] {
  const { hand, deck } = state.players[me];
  const held = (name: string) =>
    !!plan.findersForKnockOut?.includes(name) && hand.some((id) => CARD_DB[id].name === name);
  const gong =
    held('Fighting Gong') ||
    (held("Team Rocket's Petrel") && deck.some((id) => CARD_DB[id].name === 'Fighting Gong'));
  if (!held('Hilda') && !gong) return [];
  return [...new Set(deck)].filter(
    (id) =>
      CARD_DB[id].supertype === 'Energy' && (held('Hilda') || CARD_DB[id].name === 'Fighting Energy'),
  );
}

/**
 * The attacks this Benched Pokemon could use on the bot's next turn, promoted: `sure` with what is attached plus
 * one Energy from the hand, otherwise counting on 1 more from each of the plan's `chargers` left on the Bench.
 */
function nextAttacks(state: GameState, me: PlayerId, plan: DeckStrategy, index: number) {
  const { bench, hand, deck } = state.players[me];
  const pokemon = bench[index];
  const energy = energyOn(state, pokemon);
  const attachments = [
    [],
    ...hand
      .filter((id) => CARD_DB[id].supertype === 'Energy')
      .map((id) => energyFrom(state, pokemon, id)),
    // (And one that a finder in hand brings, for a plan that counts on them: Hilda.)
    ...energyToFind(state, me, plan).map((id) => energyFrom(state, pokemon, id)),
  ];
  // shortcut: a Beldum that could evolve first isn't counted, nor is how much Energy is left to find.
  // (Counting it: one play in 20 games, -10 ±8, docs/ai/mega-excadrill.md.)
  const charges = deck.some((id) => CARD_DB[id].supertype === 'Energy')
    ? bench.filter((p, i) => i !== index && plan.chargers?.includes(p.card.name)).length
    : 0;
  return (pokemon.card.attacks ?? []).flatMap((attack) => {
    const cost = attackCostOf(state, pokemon, attack);
    const short = Math.min(...attachments.map((more) => shortfall([...energy, ...more], cost)));
    return short <= charges ? [{ damage: attack.damage, sure: short === 0 }] : [];
  });
}

/**
 * The state as it can be on the bot's next turn, for a promotion between turns: with this Benched Pokemon evolved into
 * a main attacker the hand holds, when that one should be able to attack. A Drilbur with Mega Excadrill ex in hand
 * attacks next turn from the Active Spot; a Metang promoted instead has to be paid out of it, with 2 Energy from Metal
 * Maker (tester's report, 2026-12-23; docs/ai/mega-excadrill.md).
 * shortcut: an evolution that a search would still have to find (Metallic Signal) isn't counted.
 */
function evolvedNextTurn(state: GameState, me: PlayerId, plan: DeckStrategy, index: number) {
  const side = state.players[me];
  const pokemon = side.bench[index];
  const into =
    state.turn !== me &&
    side.hand.find(
      (id) =>
        CARD_DB[id].evolvesFrom === pokemon.card.name && attackerRank(plan, CARD_DB[id].name) === 0,
    );
  if (!into) return state;
  // Promotes a Pokemon that evolves into a main attacker next turn as that attacker (no gain for Mega Lucario, 2026-12-24)
  if (!plan.promoteEvolving && !exp('promoteEvolving')) return state;
  const bench = side.bench.slice();
  bench[index] = { ...pokemon, card: CARD_DB[into] };
  const hand = side.hand.slice();
  hand.splice(hand.indexOf(into), 1);
  const evolved = { ...state, players: { ...state.players, [me]: { ...side, bench, hand } } };
  return nextAttacks(evolved, me, plan, index).length > 0 ? evolved : state;
}

/** A main attacker one Energy short, that Energy in hand or still to draw (`promoteNearlyReady`). */
function nearlyReady(state: GameState, me: PlayerId, plan: DeckStrategy, index: number): boolean {
  if (!plan.promoteNearlyReady || !holds(state, me, plan, plan.promoteNearlyReady)) return false;
  if (nextAttacks(state, me, plan, index).length > 0) return true;
  const pokemon = state.players[me].bench[index];
  return (pokemon.card.attacks ?? []).some(
    (attack) => shortfall(energyOn(state, pokemon), attackCostOf(state, pokemon, attack)) === 1,
  );
}

/**
 * Pick the Benched Pokemon to promote: one that can attack, then more Energy and HP. With a plan, of those
 * that take the most Prizes the one that gives up the fewest if it falls: the dear main attacker is held back
 * while a cheaper one does the same job.
 */
function promotionScore(now: GameState, me: PlayerId, index: number): number {
  const plan = planFor(now, me);
  const state = plan ? evolvedNextTurn(now, me, plan, index) : now;
  const pokemon = state.players[me].bench[index];
  const energy = energyOn(state, pokemon);
  const bestAttack = (pokemon.card.attacks ?? []).reduce(
    (best, attack) =>
      canPayCost(energy, attackCostOf(state, pokemon, attack))
        ? Math.max(best, attack.damage)
        : best,
    0,
  );
  const score =
    bestAttack * 10 +
    energy.length * 15 +
    remainingHp(pokemon, state) / 10 -
    (pokemon.card.prizeValue ?? 1) * 5;
  if (!plan) return score;
  const blast = blastPromotion(state, me, plan, index);
  if (blast !== null) return blast + score;
  // With so few Prizes left to the opponent that any Knock Out wins them the game, there is nothing to save:
  // whoever can hit hardest next turn goes up (damage that counts on a charger at half).
  const left = state.players[other(me)].prizes.length;
  if (state.players[me].bench.every((p) => prizeValue(state, p) >= left)) {
    const hits = nextAttacks(state, me, plan, index).map((a) => a.damage * (a.sure ? 1 : 0.5));
    if (hits.length > 0) {
      return 1e10 + prizesAsActive(state, me, index) * 1e8 + Math.max(...hits) * 10 + score;
    }
  }
  // The plan's own promotion order (`priorities.promote`) comes before everything but the endgame above.
  const preferred = (plan.priorities?.promote ?? []).findIndex(
    (rule) => matches(plan, rule.card, pokemon.card.id) && holds(state, me, plan, rule.when),
  );
  if (preferred >= 0) return 2e9 - preferred * 1e7 + score;
  // A deck that attacks with its hand: who gets it to the attack (see handAttack.ts).
  const forHand = handPromotion(state, me, plan, index, () =>
    state.players[me].bench.some((_, i) => prizesAsActive(state, me, i) > 0),
  );
  if (forHand !== null) return forHand + score;
  // A deck with walls for its key attacker decides by them (see keyAttack.ts).
  const keyed = keyPromotionScore(state, me, plan, pokemon);
  if (keyed !== null) return keyed + score;
  // The user: the drawer goes up to draw next turn, while it survives and can then retreat for free (or nothing
  // else could attack anyway).
  if (
    pokemon.card.name === plan.drawer &&
    abilitiesActive(state, pokemon) &&
    threatTo(state, me, pokemon) < remainingHp(pokemon, state) &&
    (retreatsFree(state, me, pokemon) ||
      !state.players[me].bench.some(
        (p, i) =>
          attackerRank(plan, p.card.name) !== null && nextAttacks(state, me, plan, i).length > 0,
      ))
  ) {
    return 1e9 + score;
  }
  const rank = attackerRank(plan, pokemon.card.name);
  const ready = rank !== null && hasEnergyToAttack(state, pokemon);
  // "Either the main attacker or someone with free retreat", then a ready secondary one.
  // A main attacker that should get there next turn counts as nearly ready (`promoteUnreadyMain`),
  // and so does one that evolves into it (`evolvedNextTurn`).
  const charged =
    !ready &&
    rank === 0 &&
    (((!!plan.promoteUnreadyMain || state !== now) &&
      nextAttacks(state, me, plan, index).length > 0) ||
      nearlyReady(state, me, plan, index));
  const bonus =
    ready && rank === 0
      ? 100000
      : retreatsFree(state, me, pokemon)
        ? 60000
        : charged
          ? 55000
          : ready
            ? 50000
            : 0;
  const stepsBack = shouldStepBack(state, me, plan, pokemon);
  const risk =
    (isLiability(plan, pokemon.card) ? (isExposed(state, me, plan, pokemon) ? 1000000 : 50) : 0) +
    (stepsBack ? 200000 : 0);
  // Prize mapping: the cheapest attacker among those that Knock Out the most goes first.
  const taken = prizesAsActive(state, me, index);
  const most = Math.max(...state.players[me].bench.map((_, i) => prizesAsActive(state, me, i)));
  const sparing =
    rank !== null && taken > 0 && taken === most
      ? 2000000 - prizeValue(state, pokemon) * 300000
      : 0;
  const sacrificed = ready || charged ? 0 : sacrifice(state, me, plan, pokemon);
  // (Outweighs any readiness bonus, not a Knock Out it makes from there: `sparing`.)
  // (A guarded Murkrow goes up after even the Porygon held for Giovanni.)
  const held =
    (heldForGiovanni(state, me, index) ? 150000 : 0) + (guardedKrow(state, me, index) ? 200000 : 0);
  return score + bonus - risk - held + sparing + sacrificed - lineGuard(state, me, plan, pokemon);
}

/**
 * For a deck with a key attack (Dragapult), what promotion weighs beyond the usual score, subtracted from it:
 * - a key attacker that can't attack yet goes in front as a wall while the opponent can't Knock it Out next turn
 *   (Dragapult ex's 320 HP soaks Aura Jab), ahead of single-Prize walls (+0.3 against Mega Lucario);
 * - Dreepy and Drakloak go in front last (the least Energy first), unless it becomes the key attacker this turn and attacks: Lucario
 *   Knocks Out whatever is Active, and a line lost there is a Dragapult ex that never comes (+0.4);
 * - a 2-Prize Pokemon that doesn't attack (Meowth ex, Fezandipiti ex) goes in front last of all (+0.4).
 */
function lineGuard(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  pokemon: PokemonInPlay,
): number {
  if (!plan.keyAttack) return 0;
  const key = plan.keyAttack.pokemon;
  const name = pokemon.card.name;
  if (name === key && threatTo(state, me, pokemon) + 30 < remainingHp(pokemon, state))
    return -1_200_000;
  if (attackerRank(plan, name) === null && (pokemon.card.prizeValue ?? 1) >= 2) return 4_000_000;
  if (!preEvolutions(key).includes(name)) return 0;
  const keyId = state.players[me].hand.find((id) => CARD_DB[id].name === key);
  const dives =
    !!keyId &&
    CARD_DB[keyId].evolvesFrom === name &&
    keyAttackThisTurn(state, me, plan, { ...pokemon, card: CARD_DB[keyId] });
  // The user: of those, the one with the least Energy goes up.
  return dives ? 0 : 3_000_000 + pokemon.energyCards.length * 1000;
}

/**
 * A card on the way to the key attacker (Drakloak) evolves a Benched Pokemon before an Active the opponent Knocks
 * Out next turn anyway, evolved or not.
 */
function benchFirst(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  cardId: string,
  targets: ('active' | number)[],
): ('active' | number)[] {
  const active = state.players[me].active;
  if (
    plan?.drawer &&
    active &&
    (stuckIfEvolved(state, me, cardId) || idleIfEvolved(state, me, active, cardId))
  ) {
    // A deck with a `drawer` keeps a Basic it can retreat out of in the Active Spot: the Bench evolves first.
    return [...targets.filter((t) => t !== 'active'), ...targets.filter((t) => t === 'active')];
  }
  if (!plan?.keyAttack || !active) return targets;
  if (!preEvolutions(plan.keyAttack.pokemon).includes(CARD_DB[cardId].name)) return targets;
  const evolved = { ...active, card: CARD_DB[cardId] };
  if (threatTo(state, me, evolved) < remainingHp(evolved, state)) return targets;
  return [...targets.filter((t) => t !== 'active'), ...targets.filter((t) => t === 'active')];
}

/**
 * The Active evolved into this card can't attack this turn, not even with the turn's Energy from the hand, nor pay its
 * retreat. Without the free retreat in play yet it was evolved ahead of the Bench (20 turns of slk22-drg-base, 5 won):
 * in game 16, turn 3, Lillie's then drew Latias ex and Mega Kangaskhan ex, with a Slowking stuck in front of them.
 */
function idleIfEvolved(
  state: GameState,
  me: PlayerId,
  active: PokemonInPlay,
  cardId: string,
): boolean {
  const evolved = { ...active, card: CARD_DB[cardId] };
  if (retreatCostOf(state, me, evolved).cost <= active.energyCards.length) return false;
  if (hasEnergyToAttack(state, evolved)) return false;
  if (state.turnFlags.energyAttached) return true;
  return !state.players[me].hand.some(
    (id) =>
      CARD_DB[id].supertype === 'Energy' &&
      hasEnergyToAttack(state, { ...evolved, energyCards: [...evolved.energyCards, id] }),
  );
}

/** The most damage an attack of the Active can pay for, with this Energy card attached or not. */
function strongerAttack(state: GameState, me: PlayerId, cardId: string): boolean {
  const active = state.players[me].active;
  if (!active) return false;
  // The damage it would really do, not the printed number: Fan Rotom's Assault Landing does nothing with no Stadium.
  const best = (energy: ReturnType<typeof energyOn>) =>
    Math.max(
      -1,
      ...(active.card.attacks ?? []).map((attack) =>
        canPayCost(energy, attackCostOf(state, active, attack))
          ? estimateAttackDamage(state, me, { attack, source: active }, 'active') || -1
          : -1,
      ),
    );
  const now = energyOn(state, active);
  return best([...now, ...energyFrom(state, active, cardId)]) > best(now);
}

/** The bot's choice of new Active after a Knock Out, or null if it has nothing to choose. */
export function choosePromotion(state: GameState, me: PlayerId): Action | null {
  if (state.phase !== 'promotion' || !state.pendingPromotions.includes(me)) return null;
  const bench = state.players[me].bench;
  if (bench.length === 0) return null;
  if (isWallDeck(state, me))
    return because('wall: promote', {
      type: 'Promote',
      player: me,
      benchIndex: wallPromotion(state, me),
    } as Action);
  if (isSneakDeck(state, me))
    return because('sneak: promote', {
      type: 'Promote',
      player: me,
      benchIndex: sneakPromotion(state, me),
    } as Action);
  // In the middle of its own turn, an Elgyem that came up to Slight Shift the opponent's attacker dry.
  const elgyem = state.turn === me ? disarmer(state, me) : null;
  if (elgyem !== null)
    return because('promote Elgyem to disarm', {
      type: 'Promote',
      player: me,
      benchIndex: elgyem,
    } as Action);
  // Mega Venusaur: after Scoop Up Cyclone, the attacker charged for this turn; else, in a deck with a `searcher`, an
  // Ogerpon that Knocks Out next turn goes up ahead of the plan's Celebi.
  const venusaurDeck = planFor(state, me)?.deck === 'Mega Venusaur';
  const charged = venusaurDeck ? solarPromotion(state, me) : null;
  if (charged !== null)
    return because('promote the charged attacker (solarPromotion)', {
      type: 'Promote',
      player: me,
      benchIndex: charged,
    } as Action);
  const own = planFor(state, me);
  const lined =
    own?.weighsReply || (own?.promotesForLine && state.turn !== me) ? linePromotion(state, me) : null;
  if (lined !== null)
    return because('promote for the best Knock Out line (linePromotion)', {
      type: 'Promote',
      player: me,
      benchIndex: lined,
    } as Action);
  const ogerpon = planFor(state, me)?.searcher ? ogerponPromotion(state, me) : null;
  if (ogerpon !== null)
    return because('promote Ogerpon (ogerponPromotion)', {
      type: 'Promote',
      player: me,
      benchIndex: ogerpon,
    } as Action);
  // A moved-up attacker (Mega Lopunny ex): whoever hits best now, or a pivot in front of it between turns.
  const plan = planFor(state, me);
  const pivot = plan ? pivotPromotion(state, me, plan) : null;
  if (pivot !== null)
    return because('promote the pivot (pivotPromotion)', {
      type: 'Promote',
      player: me,
      benchIndex: pivot,
    } as Action);
  // (Not one that can't attack next turn and whose Knock Out is the last Prizes they need, while another can go in front: a
  // bare Mega Froslass ex against 3 Prizes left. Mega Lopunny vs Mega Excadrill seed 190004, turn 8.)
  const loses = bench.map((p, index) => !!plan && !plan.finderLoop && losesInFront(state, me, plan, p, index));
  const spared = loses.some((lost) => !lost);
  let best = spared ? loses.indexOf(false) : 0;
  bench.forEach((_, index) => {
    if (spared && loses[index]) return;
    if (promotionScore(state, me, index) > promotionScore(state, me, best)) best = index;
  });
  note(
    () =>
      `promote (promotionScore): ${bench
        .map((p, index) => `${p.card.name} ${promotionScore(state, me, index).toFixed(1)}`)
        .join(', ')}`,
  );
  return { type: 'Promote', player: me, benchIndex: best };
}

/** Promoted between turns, it has no attack next turn, and their Knock Out of it then takes the last Prizes they need. */
const losesInFront = (
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  pokemon: PokemonInPlay,
  index: number,
): boolean =>
  state.turn !== me &&
  prizeValue(state, pokemon) > 1 &&
  prizeValue(state, pokemon) >= state.players[other(me)].prizes.length &&
  nextAttacks(evolvedNextTurn(state, me, plan, index), me, plan, index).length === 0 &&
  retreatCostOf(state, me, pokemon).cost > pokemon.energyCards.length &&
  threatTo(state, me, pokemon) >= remainingHp(pokemon, state);

/** Let the bot make any pending promotion choice (used by the store after every change). */
export function runBotPromotions(
  state: GameState,
  me: PlayerId = 'bot',
  record?: (action: Action) => void,
): GameState {
  let current = state;
  for (let guard = 0; guard < 5; guard += 1) {
    const action = choosePromotion(current, me);
    if (!action) break;
    const next = applyAction(current, action);
    if (next === current) break;
    record?.(action);
    current = next;
  }
  return current;
}

/** A Basic the plan keeps off the Bench until it is needed (Fezandipiti ex after a Knock Out, Skarmory late). */
export function heldBack(state: GameState, me: PlayerId, plan: DeckStrategy, card: CardDef): boolean {
  const rule = plan.benchOnly?.find((entry) => entry.card === card.name);
  if (!rule) return false;
  return !(
    (rule.needed && abilityNeeded(state, me, plan, card.name)) ||
    (rule.when && holds(state, me, plan, rule.when))
  );
}

/**
 * Chien-Pao waits for a Stadium worth discarding, Iron Leaves ex for its Knock Out (`vernierPlay` benches it), and
 * the last space of a wide Bench is Chien-Pao's.
 */
function boxHolds(state: GameState, me: PlayerId, plan: DeckStrategy, name: string): boolean {
  const { bench, benchLimit, hand, deck } = state.players[me];
  // Iron Leaves ex comes down only by `vernierPlay`, or onto an empty Bench with no other Basic to be had.
  if (plan.vernier && name === 'Iron Leaves ex') {
    const other = (id: string) =>
      CARD_DB[id].name === 'Ultra Ball' ||
      (isBasicPokemon(CARD_DB[id]) && CARD_DB[id].name !== name);
    return bench.length > 0 || hand.some(other);
  }
  if (bench.length === 0) return false;
  if (!plan.trimOwnStadium) return false;
  if (name === 'Chien-Pao') {
    const theirs = !!state.stadium && state.stadiumOwner !== me;
    return !theirs && !trimWorthIt(state, me, 1);
  }
  return (
    benchLimit > 5 &&
    bench.length === benchLimit - 1 &&
    [...hand, ...deck].some((id) => CARD_DB[id].name === 'Chien-Pao')
  );
}

/**
 * A lone Active needs a Bench, but not this Pokemon, worth the opponent's last Prizes (Fezandipiti ex at 2 left: a gust
 * wins), while another Basic is in hand or an Item to play (Buddy-Buddy Poffin) benches a board piece: Mega Lucario
 * games 7 turn 10 and 22 turn 11, lost to Boss's Orders with 2 Poffin in hand.
 */
function lastPrizesCanWait(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  cardId: string,
): boolean {
  const { hand, bench, deck } = state.players[me];
  const worth = (id: string) => CARD_DB[id].prizeValue ?? 1;
  if (state.phase !== 'main' || bench.length > 0 || worth(cardId) < 2) return false;
  if (state.players[other(me)].prizes.length > worth(cardId)) return false;
  const slots = boardSlots(plan, state, me);
  const piece = (id: string) =>
    isBasicPokemon(CARD_DB[id]) && worth(id) < worth(cardId) && boardWant(slots, CARD_DB[id]) !== null;
  return hand.some(
    (id) =>
      piece(id) ||
      (CARD_DB[id].subtypes?.includes('Item') &&
        /onto your Bench/i.test(CARD_DB[id].text ?? '') &&
        canPlayTrainer(state, me, id) &&
        deck.some((target) => piece(target) && canFetch(id, target))),
  );
}

/** The turn's Energy by the plan's rules is a Telepathic Psychic Energy that benches a Pokemon from the deck. */
function energyFillsBench(state: GameState, me: PlayerId, plan: DeckStrategy): boolean {
  if (state.turnFlags.energyAttached) return false;
  const attach = energyByRule(state, me, plan);
  if (attach?.type !== 'AttachEnergy') return false;
  if (CARD_DB[attach.cardId].name !== 'Telepathic Psychic Energy') return false;
  const attached = applyAction(state, attach);
  const { pendingSearch } = attached;
  return (
    !!pendingSearch &&
    searchChoices(attached, pendingSearch).some(
      ({ valid, cardId }) => valid && mayBench(state, me, plan, CARD_DB[cardId]),
    )
  );
}

/**
 * The Basic Pokemon card to bench, if any. With a plan: what the board is missing first, then one whose
 * Ability is needed; others only while that leaves room for the rest of the board; no liability late in the
 * game unless its Ability is needed or the Bench is empty.
 */
function basicToBench(state: GameState, me: PlayerId): string | undefined {
  const player = state.players[me];
  if (player.bench.length >= player.benchLimit) return undefined;
  // Slowking: the last spot waits for the Meowth ex that fetches the stack's Ciphermaniac's (see seek.ts).
  if (benchKeptForStack(state, me)) return undefined;
  const basics = player.hand.filter((id) => isBasicPokemon(CARD_DB[id]));
  const plan = planFor(state, me);
  if (!plan) return basics[0];
  const slots = boardSlots(plan, state, me);
  // Meowth ex does nothing but fetch a Supporter as it is played: it waits until that is needed.
  const spent = (id: string) =>
    CARD_DB[id].name === 'Meowth ex' &&
    state.phase === 'main' &&
    // (On the game's first turn there is no Supporter to use what it fetches: see the end of the turn.)
    (state.turnNumber === 1 ||
      // (Nor after the turn's Supporter: next turn it can be benched and what it fetches used at once.)
      (player.bench.length > 0 &&
        (state.turnFlags.supporterPlayed || !abilityNeeded(state, me, plan, CARD_DB[id].name))));
  // Nor to a lone Active while its Ability is off and the hand brings another Basic: it was 2 easy Prizes (Mega Rayquaza vs
  // N Zoroark seed 140003, turn 2: benched under Team Rocket's Watchtower with Ultra Ball and Cyrano in hand).
  const silenced = (id: string) =>
    CARD_DB[id].name === 'Meowth ex' &&
    state.phase === 'main' &&
    !abilitiesActive(state, { card: CARD_DB[id] } as PokemonInPlay) &&
    player.hand.some(
      (held) =>
        CARD_DB[held].name !== 'Meowth ex' &&
        (isBasicPokemon(CARD_DB[held]) ||
          (canPlayTrainer(state, me, held) &&
            player.deck.some(
              (found) =>
                CARD_DB[found].name !== 'Meowth ex' && isBasicPokemon(CARD_DB[found]) && canFetch(held, found),
            ))),
    );
  // A piece that isn't the main attacker's line waits while putting it down hands them the game (their route to their
  // last Prizes gets shorter than ours): a Knock Out line that needs it benches it itself (`lineMove`). zd-n300
  // game 16, turn 9: Dragapult at 2 Prizes, nothing to attack with, and Pecharunt ex went down as their gust target.
  // (Liabilities are judged by `mayBench`; a lone Active's Bench by the fallback below.)
  const handsOverTheGame = (id: string) =>
    player.bench.length > 0 &&
    isLateGame(state) &&
    !isLiability(plan, CARD_DB[id]) &&
    growsInto(plan, CARD_DB[id].name)?.rank !== 0 &&
    givesUpTheGame(state, me, CARD_DB[id]);
  const allowed = basics.filter(
    (id) =>
      !lastPrizesCanWait(state, me, plan, id) &&
      mayBench(state, me, plan, CARD_DB[id]) &&
      !isDeadCard(state, me, plan, CARD_DB[id]) &&
      !noMoreOf(state, me, plan, CARD_DB[id].name) &&
      !heldBack(state, me, plan, CARD_DB[id]) &&
      !crowdsMurkrow(state, me, id) &&
      !spent(id) &&
      !silenced(id) &&
      !boxHolds(state, me, plan, CARD_DB[id].name) &&
      !handsOverTheGame(id),
  );
  // A board piece leaves a Bench space for each piece ranked above it that is still missing and can still come (its
  // line in the hand or the deck): zd-s0 game 5, turn 4: Pecharunt ex took the last space, then Poké Pad found
  // N's Zekrom, Night Joker's copy source, with nowhere to put it.
  const coming = (slot: (typeof slots)[number]) =>
    [slot.card, ...preEvolutions(slot.card)].some((name) =>
      [...player.hand, ...player.deck].some((held) => CARD_DB[held].name === name),
    );
  const roomAfter = player.benchLimit - player.bench.length - 1;
  const crowds = (want: number) =>
    slots.filter((slot) => slot.occupant === null && slot.rank < want && coming(slot)).length >
    roomAfter;
  // (Not one whose evolution is in hand, with another space open: Applin and Dipplin sat in hand for five turns behind a third
  // Ogerpon ex and a Celebi still in the deck. Hydrapple Meganium vs Starmie Froslass seed 240007, turn 2.)
  const starts = (id: string) =>
    roomAfter > 0 && player.hand.some((held) => CARD_DB[held].evolvesFrom === CARD_DB[id].name);
  const wanted = allowed
    .flatMap((id) => {
      const want = boardWant(slots, CARD_DB[id]);
      return want === null || (crowds(want) && !starts(id)) ? [] : [{ id, want }];
    })
    .sort((a, b) => a.want - b.want);
  // Shaymin before the rest of the board when their next attack on the Bench would Knock Out a Pokemon it covers: Lunatone
  // and Riolu fell to Jetting Blow for the last Prizes with Shaymin in hand, a Makuhita benched in its place (Mega Lucario
  // vs Starmie Froslass seeds 150004, turn 9, and 150007, turn 8).
  const cover = allowed.find(
    (id) => CARD_DB[id].name === 'Shaymin' && abilityNeeded(state, me, plan, 'Shaymin') && snipeFalls(state, me),
  );
  if (cover) return cover;
  if (wanted.length > 0) return wanted[0].id;
  const toFill = slots.filter((slot) => slot.occupant === null).length;
  // A Pokemon whose Ability is only worth it while it sits there (Shaymin) must not take a space the board
  // still wants, nor the last one open: that space is for whatever the game throws up.
  const room = player.benchLimit - player.bench.length - toFill;
  const fits = (id: string) =>
    !HOLDS_A_SPACE.has(CARD_DB[id].name) || room >= 2 || player.bench.length === 0;
  // (Nor the space of a missing piece the hand brings this turn, itself or by a search Item: zb-s0 game 2, turn 5,
  // Meowth ex took the last one with a Poké Pad held for N's Zekrom, and a ready Zoroark ex had nothing to copy.)
  const brought = (slot: (typeof slots)[number]) =>
    player.hand.some((id) => isBasicPokemon(CARD_DB[id]) && CARD_DB[id].name === slot.card) ||
    player.deck.some(
      (target) =>
        CARD_DB[target].name === slot.card &&
        isBasicPokemon(CARD_DB[target]) &&
        player.hand.some(
          (id) =>
            CARD_DB[id].subtypes?.includes('Item') &&
            !(CARD_DB[id].name in DISCARD_COST) &&
            canPlayTrainer(state, me, id) &&
            canFetch(id, target),
        ),
    );
  const spaceTaken = (id: string) =>
    CARD_DB[id].name === 'Meowth ex' &&
    state.phase === 'main' &&
    slots.filter((slot) => slot.occupant === null && brought(slot)).length > roomAfter;
  const needed = allowed.find(
    (id) => abilityNeeded(state, me, plan, CARD_DB[id].name) && fits(id) && !spaceTaken(id),
  );
  if (needed) return needed;
  // The early lead (Budew), when it would be retreated into this turn (`earlyLead.bench`).
  const lead = plan.earlyLead?.bench && player.active ? plan.earlyLead.card : undefined;
  const leadId = lead && allowed.find((id) => CARD_DB[id].name === lead);
  if (leadId && !player.bench.some((p) => p.card.name === lead)) {
    const benched = applyAction(state, { type: 'PlayBasicToBench', player: me, cardId: leadId });
    if (earlyLead(benched, me, plan, benched.players[me].active!) !== null) return leadId;
  }
  // A deck that sets up all game benches these whenever there is room (see `keepBenching`).
  const restock = allowed.find((id) => plan.keepBenching?.includes(CARD_DB[id].name));
  if (restock) return restock;
  const spare = player.benchLimit - player.bench.length > toFill;
  const found = spare || player.bench.length === 0 ? allowed.find(fits) : undefined;
  // A lone Active: any Basic is benched rather than lose the game to one Knock Out, the fewest Prizes first
  // (Fezandipiti ex included; part of +0.6 for Dragapult against Mega Lucario, see `stranded`). This overrides the plan's
  // `benchOnly` holds (not a `strict` one), so only when their next attack (`threatNextTurn`)
  // could Knock the Active Out; otherwise the held Basic waits, and the rule is asked again each move and next turn
  // (Slowking benched Zeraora with a safe Active; the owner made it the default on 2026-12-15).
  if (!found && player.bench.length === 0 && state.phase === 'main') {
    const active = player.active;
    const safe = !!active && threatNextTurn(state, me, active) < remainingHp(active, state);
    if (safe) return undefined;
    // (Not with Telepathic Psychic Energy about to fill the Bench: Lillie's Clefairy ex went down beside the two Slowpokes
    // it then brought. Slowking vs Mega Lucario game 3, turn 2.)
    if (energyFillsBench(state, me, plan)) return undefined;
    // (Nor a held-back one ahead of an Item that fills the Bench with the board's: Fezandipiti ex went down with Precious
    // Trolley and a Poffin in hand, turn 1 vs Mega Lucario seed 210004. Nor ahead of a Dawn that finds one: Fezandipiti ex
    // went down first, was gusted up and gave 2 Prizes. Alakazam Dudunsparce vs Mega Lucario seed 220005, turn 2.)
    const filled = player.hand.some(
      (id) =>
        (CARD_DB[id].name === 'Dawn' ||
          (CARD_DB[id].subtypes?.includes('Item') && /onto your Bench/i.test(CARD_DB[id].text ?? ''))) &&
        canPlayTrainer(state, me, id) &&
        player.deck.some(
          (found) =>
            isBasicPokemon(CARD_DB[found]) && canFetch(id, found) && boardWant(slots, CARD_DB[found]) !== null,
        ),
    );
    return basics
      .filter((id) => !filled || !heldBack(state, me, plan, CARD_DB[id]))
      .filter((id) => !silenced(id) && !boxHolds(state, me, plan, CARD_DB[id].name))
      .filter((id) => !lastPrizesCanWait(state, me, plan, id))
      // (Not a `strict` hold: Slowking's copy targets never reach the Bench, the owner 2026-12-18.)
      .filter((id) => !plan.benchOnly?.some((rule) => rule.strict && rule.card === CARD_DB[id].name))
      // (The first turn's cover waits for the end of the turn: a Poffin may fill the Bench first.)
      .filter((id) => state.turnNumber !== 1 || CARD_DB[id].name !== 'Meowth ex')
      .sort((a, b) => (CARD_DB[a].prizeValue ?? 1) - (CARD_DB[b].prizeValue ?? 1))[0];
  }
  return found;
}

/**
 * The hand's only Energy onto a Benched Pokemon that it alone readies to attack: held instead. Attached now it gains
 * no turn (next turn's attachment readies it all the same) and is lost if a gust Knocks the Pokemon Out first (Festival
 * Lead vs Mega Lucario: 55 of 264 Energy put on a Benched Applin went that way). Not when the hand is about to be
 * shuffled away, nor when it holds more Energy (one is attached for free, the next turn's is still in hand). (Not the
 * Active on the first turn, though it can't attack yet either: held there it measured worse, -1.3 +/- 0.9.) Made the
 * default by the owner on 2026-12-10 (the `holdBenchEnergy` switch, 38.0% -> 40.3%): a single Energy no longer goes to a
 * Benched Applin as the 2026-12-09 pilot note had it; a spare one, with another in hand, still does. Only for plans with
 * `holdBenchEnergy` (measured for Festival Lead alone; N's Zoroark, Mega Lucario and others ready a Benched attacker on
 * purpose). Nor onto an Active that isn't an attacker or on the way to one and can't attack with it (game 37 turn 2: a
 * lone Shaymin got it and was Knocked Out; 0.0, 2 games of 300).
 */
function heldOffBench(
  state: GameState,
  me: PlayerId,
  action: Action | null,
  shuffling: boolean,
): boolean {
  if (shuffling || action?.type !== 'AttachEnergy') return false;
  // (A Special Energy that does something attached, Growing Grass's +20 HP, goes on now.)
  if (!CARD_DB[action.cardId].subtypes?.includes('Basic')) return false;
  const { hand, bench, active } = state.players[me];
  if (hand.filter((id) => CARD_DB[id].supertype === 'Energy').length !== 1) return false;
  if (action.target === 'active') {
    const plan = planFor(state, me);
    return (
      !!active &&
      !!plan &&
      growsInto(plan, active.card.name) === null &&
      !hasEnergyToAttack(state, { ...active, energyCards: [...active.energyCards, action.cardId] })
    );
  }
  const onto = bench[action.target];
  // (An Active that stays, can't attack and can't pay its retreat takes next turn's Energy for that: this one gains the turn.)
  if (
    active &&
    !hasEnergyToAttack(state, active) &&
    retreatCostOf(state, me, active).cost > energyOn(state, active).length &&
    threatNextTurn(state, me, active) < remainingHp(active, state)
  )
    return false;
  return (
    !!onto &&
    !hasEnergyToAttack(state, onto) &&
    hasEnergyToAttack(state, { ...onto, energyCards: [...onto.energyCards, action.cardId] })
  );
}

/**
 * The Active evolved into a Pokemon with no attack this turn whose Knock Out would be their last Prizes, where its own is not
 * (a Buneary into Mega Lopunny ex against 3 Prizes left: Mega Excadrill seed 190001, turn 8).
 */
function handsOverByEvolving(state: GameState, me: PlayerId, evolve: Action): boolean {
  const theirs = state.players[other(me)].prizes.length;
  const now = state.players[me].active;
  if (!now || prizeValue(state, now) >= theirs || state.players[me].bench.length === 0) return false;
  const next = applyAction(state, evolve);
  const { active, hand } = next.players[me];
  if (!active || prizeValue(next, active) < theirs) return false;
  if (threatTo(next, me, active) < remainingHp(active, next)) return false;
  const energies = next.turnFlags.energyAttached
    ? []
    : hand.filter((id) => CARD_DB[id].supertype === 'Energy');
  return (
    !hasEnergyToAttack(next, active) &&
    !energies.some((id) =>
      hasEnergyToAttack(next, { ...active, energyCards: [...active.energyCards, id] }),
    ) &&
    // (It leaves again with its free retreat.)
    retreatCostOf(next, me, active).cost > active.energyCards.length + Math.min(1, energies.length)
  );
}

/** An attachment onto a Pokemon the plan gives no Energy (`noEnergy`: Slowking's Kangaskhan): not made. */
function noEnergyFor(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  action: Action | null,
): boolean {
  if (!plan?.noEnergy || action?.type !== 'AttachEnergy') return false;
  const side = state.players[me];
  const onto = action.target === 'active' ? side.active : side.bench[action.target];
  return !!onto && plan.noEnergy.includes(onto.card.name);
}

function knockOutWith(state: GameState, me: PlayerId, cardId: string): boolean {
  const after = applyAction(state, { type: 'AttachEnergy', player: me, cardId, target: 'active' });
  return (
    after !== state &&
    usableAttacks(after, me).some((entry) => attackOutcome(after, me, entry).prizes > 0)
  );
}

/** The evolutions in hand in the order to make them: what the board wants, then toward an attacker. */
function evolutionOrder(state: GameState, me: PlayerId): string[] {
  const hand = state.players[me].hand;
  const plan = planFor(state, me);
  if (!plan) return hand;
  const slots = boardSlots(plan, state, me);
  const score = (id: string) =>
    boardWant(slots, CARD_DB[id]) ?? (growsInto(plan, CARD_DB[id].name) ? 100 : 200);
  return hand.slice().sort((a, b) => score(a) - score(b));
}

/**
 * Whether this search, held in `after`, finds a card that takes more Prizes this turn than `before` could: Poké Pad for the
 * N's Zekrom that Night Joker copies (N Zoroark against Mega Lucario game 19, turn 4), Ultra Ball for the Mega Lucario ex
 * the Active Riolu evolves into (Alakazam Dudunsparce game 4, turn 10).
 */
function findsKnockOut(before: GameState, after: GameState, me: PlayerId, cardId: string): boolean {
  const now = bestLine(before, me)?.prizes ?? 0;
  const better = (at: GameState) => (bestLine(at, me)?.prizes ?? 0) > now;
  if (better(after)) return true;
  let asked = applyAction(after, { type: 'UseTrainer', player: me, cardId });
  if (asked.pendingChoice) {
    const cost = quiet(() => chooseChoiceAction(asked, me));
    if (!cost) return false;
    asked = applyAction(asked, cost);
  }
  const search = asked.pendingSearch;
  if (!search || search.player !== me) return false;
  const tried = new Set<string>();
  return searchChoices(asked, search).some((choice) => {
    const { name } = CARD_DB[choice.cardId];
    if (!choice.valid || tried.has(name)) return false;
    tried.add(name);
    const taken = applyAction(asked, { type: 'ResolveSearch', player: me, picks: [choice.index] });
    if (taken === asked || taken.pendingSearch || taken.pendingChoice) return false;
    if (better(taken)) return true;
    // (Benched first: Subjugating Chains then brings up the N's Zoroark ex that copies it.)
    return better(applyAction(taken, { type: 'PlayBasicToBench', player: me, cardId: choice.cardId }));
  });
}

const lateSearches = new WeakMap<GameState, Map<string, boolean>>();

/**
 * Whether playing this search Item now would find only what can't be used this turn (Meowth ex that isn't
 * wanted yet, an evolution on the first turn...): then it is saved for next turn, when the same search finds
 * something it can play. Not against a deck that can lock Items out, where next turn's Ultra Ball may not
 * be playable at all.
 */
function searchForLater(state: GameState, me: PlayerId, plan: DeckStrategy | null, id: string) {
  const card = CARD_DB[id];
  if (!plan || !card.subtypes?.includes('Item') || !purposesOf(id).includes('search')) return false;
  if (inRollout()) return false;
  if (plan.searchesWhenStranded && stranded(state, me)) return false;
  const known = lateSearches.get(state)?.get(id);
  if (known !== undefined) return known;
  const worked = (() => {
    // (Next turn's Item lock doesn't matter when this hand is shuffled away first: Ultra Ball would pay for nothing.)
    const locked =
      itemLockLooms(state, me) && !(card.name in DISCARD_COST && shuffleFirst(state, me));
    let after = applyAction(state, { type: 'UseTrainer', player: me, cardId: id });
    if (after === state) return false;
    for (let guard = 0; guard < 8 && actingPlayer(after) === me; guard += 1) {
      if (!after.pendingSearch && !after.pendingChoice && !after.pendingAttach) break;
      const next = applyAction(
        after,
        quiet(() => greedyAction(after, me)),
      );
      if (next === after) return false;
      after = next;
    }
    const gained = after.players[me].hand.slice();
    const before = state.players[me].hand.slice();
    before.splice(before.indexOf(id), 1);
    for (const kept of before) {
      const index = gained.indexOf(kept);
      if (index >= 0) gained.splice(index, 1);
    }
    // (A search that finds nothing at all is saved too; a dead one is burned on its own, see `cardToBurn`.)
    const benched = after.players[me].bench.length > state.players[me].bench.length;
    // (Rare Candy, tagged a search, finds nothing: what it does is evolve.)
    const names = (side: GameState['players'][PlayerId]) =>
      [side.active, ...side.bench].map((p) => p?.card.name).join();
    const evolved = names(after.players[me]) !== names(state.players[me]);
    // (Nor is a search that finds nothing at all worth playing ahead of the lock.)
    if (locked) return !benched && !evolved && gained.length === 0;
    // (One search for another is no gain: Secret Box, the Supporter played, was paid with Fighting Gong and Ultra Ball for
    // a Poké Pad. Rocket's Honchkrow against Mega Lucario game 18, turn 2.)
    const searches = (cardId: string) =>
      !!CARD_DB[cardId].subtypes?.includes('Item') && purposesOf(cardId).includes('search');
    const left = after.players[me].hand.slice();
    const paidSearch = before.some((held) => {
      const index = left.indexOf(held);
      if (index >= 0) left.splice(index, 1);
      return index < 0 && searches(held);
    });
    // (But with an empty Bench it is, even for the one it was paid with: Secret Box, then Ultra Ball for Solrock. A lone
    // Genesect ended the turn on both. Mega Lucario mirror, seed 1014, turn 1.)
    const lone = state.players[me].bench.length === 0;
    const findsBasic = (c: string) =>
      searches(c) &&
      usableNow(after, me, plan, c) &&
      after.players[me].deck.some((d) => isBasicPokemon(CARD_DB[d]) && canFetch(c, d));
    if (lone && after.players[me].hand.some(findsBasic)) return false;
    return (
      !benched &&
      !evolved &&
      !gained.some(
        (found) =>
          usableNow(after, me, plan, found) &&
          !(paidSearch && searches(found) && !findsKnockOut(state, after, me, found)),
      )
    );
  })();
  lateSearches.set(state, (lateSearches.get(state) ?? new Map()).set(id, worked));
  return worked;
}

/**
 * A Supporter that shuffles the hand away is in hand and may still be played this turn: a search before it
 * should take a card to play now (the Venusaur log, 2026-12-08: Ultra Ball took an unplayable Mega Venusaur ex,
 * then Judge shuffled it away).
 */
function shuffleFirst(state: GameState, me: PlayerId): boolean {
  const ready = { ...state, pendingSearch: null, pendingChoice: null, playZone: null };
  return (
    !state.turnFlags.supporterPlayed &&
    state.players[me].hand.some(
      (id) => purposesOf(id).includes('shuffleDraw') && canPlayTrainer(ready, me, id),
    )
  );
}

/** Whether a deck card, once in hand, could be played this turn (read in the middle of the search). */
function playableFromDeck(state: GameState, me: PlayerId, plan: DeckStrategy, id: string) {
  const player = state.players[me];
  const ready = {
    ...state,
    pendingSearch: null,
    playZone: null,
    players: { ...state.players, [me]: { ...player, hand: [...player.hand, id] } },
  };
  return usableNow(ready, me, plan, id);
}

/**
 * When a search for one card would take an evolution that can't come down this turn: the choice that is an evolution
 * which can, and adds a usable tutor Ability (Drakloak's Recon Directive), or -1. Poké Pad and 2 Ultra Balls were held
 * for 4 turns for a Typhlosion with nothing to evolve from, next to a Dreepy waiting for Drakloak (Mega Lucario game 30).
 */
function tutorToPlayNow(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  choices: { cardId: string; valid: boolean }[],
): number {
  const top = choices.find((choice) => choice.valid);
  if (!top || !CARD_DB[top.cardId].evolvesFrom || playableFromDeck(state, me, plan, top.cardId))
    return -1;
  const player = state.players[me];
  const seen = new Map<string, boolean>();
  return choices.findIndex(({ cardId, valid }) => {
    if (!valid || !CARD_DB[cardId].evolvesFrom || !CARD_DB[cardId].abilities?.length) return false;
    if (!seen.has(cardId)) {
      // (As if it were the only card held: one already in hand needs no search.)
      const ready = {
        ...state,
        pendingSearch: null,
        playZone: null,
        players: { ...state.players, [me]: { ...player, hand: [cardId] } },
      };
      const held = player.hand.some((id) => CARD_DB[id].name === CARD_DB[cardId].name);
      seen.set(cardId, !held && tutorEvolution(ready, me, plan) !== null);
    }
    return seen.get(cardId)!;
  });
}

/** Whether a card just taken to the hand can be played (or used) this turn. */
function usableNow(state: GameState, me: PlayerId, plan: DeckStrategy, id: string): boolean {
  const card = CARD_DB[id];
  const player = state.players[me];
  if (card.supertype === 'Energy') {
    // (Past the turn's attachment, a Grass still goes on by Teal Dance or Ripening Charge.)
    return (
      !!player.active &&
      (!state.turnFlags.energyAttached ||
        (card.name === 'Grass Energy' && grassAbility(state, me) !== null))
    );
  }
  if (card.supertype === 'Trainer') {
    if (!canPlayTrainer(state, me, id)) return false;
    // (A Stadium or a Switch the bot wouldn't play is no use now: Secret Box paid with Ultra Ball, Fighting Gong and Meowth ex
    // for a second Ultra Ball and a Gravity Mountain that stayed in the hand. Mega Lucario vs Slowking seed 160001, turn 4.)
    if (trainerKind(card) === 'Stadium') return trainersToPlay(state, me, [id]).length > 0;
    return card.name !== 'Switch' || switchTarget(state, me, plan) !== null;
  }
  // (Talonflame ex comes down by its own Ability, Excited Dive, with nothing to evolve from: Ultra Ball was held as a
  // search for later when it would take Talonflame ex.)
  if (
    handAbilityName(id) &&
    handAbilityUnavailableReason(state, me, id) === null &&
    mayBench(state, me, plan, card) &&
    !heldBack(state, me, plan, card)
  )
    return true;
  if (card.evolvesFrom) {
    if (candyBrings(state, me, plan, id)) return true;
    return ['active' as const, ...player.bench.map((_, index) => index)].some(
      (target) => canEvolve(state, me, id, target) && mayEvolve(state, me, plan, id, target),
    );
  }
  const bench = basicToBench(state, me);
  return !!bench && CARD_DB[bench].name === card.name;
}

/**
 * A Basic the board wants is in the deck and a Supporter that shuffles the hand away is to be played: the hand is
 * lost anyway, so a search that finds the Basic may pay with any of it).
 */
function handLostAnyway(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  cardId: string,
): boolean {
  return (
    // (Ultra Ball must be payable without that Supporter, or nothing shuffles the hand away.)
    (CARD_DB[cardId].name !== 'Ultra Ball' ||
      state.players[me].hand.length - 2 >= DISCARD_COST['Ultra Ball']) &&
    missingPiece(state, me, plan) !== null &&
    // (This turn's Energy goes on first: the search must not pay with it.)
    (state.turnFlags.energyAttached ||
      !state.players[me].hand.some((id) => CARD_DB[id].supertype === 'Energy')) &&
    !state.turnFlags.supporterPlayed &&
    state.players[me].hand.some(
      (id) => purposesOf(id).includes('shuffleDraw') && canPlayTrainer(state, me, id),
    )
  );
}

/**
 * Kieran does something: it brings up a Pokemon the plan wants Active, or its damage is what Knocks Out the
 * Active (their ex or V only; not an attack that picks its target, like Cruel Arrow). Otherwise it is held.
 */
function kieranHelps(state: GameState, me: PlayerId, plan: DeckStrategy | null): boolean {
  if (plan && wantedSwap(state, me, plan, { trapped: isTrapped(state, me) }) !== null) return true;
  const played = applyAction(state, {
    type: 'UseTrainer',
    player: me,
    cardId: state.players[me].hand.find((id) => CARD_DB[id].name === 'Kieran')!,
  });
  // (With an empty Bench the damage is the only mode, and is taken without asking.)
  const modes = played.pendingChoice?.options.length;
  const boosted = modes
    ? applyAction(played, { type: 'ResolveChoice', player: me, picks: [modes - 1] })
    : played;
  const target = state.players[other(me)].active;
  const knocksOut = (at: GameState) =>
    !!target &&
    usableAttacks(state, me).some(
      (entry) => estimateAttackDamage(at, me, entry, 'active') >= remainingHp(target, state),
    );
  return !knocksOut(state) && knocksOut(boosted);
}

/** Larry's Skill throws the hand away: played only where the deck's plan says when. */
const plansLarry = (plan: DeckStrategy | null, name: string): boolean =>
  name === "Larry's Skill" && !!plan?.uses?.some((rule) => rule.card === name);

/** Whether this search (tried out on a copy) takes nothing that would go into play (`searchOnlyToUse`). */
function findsNothing(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  cardId: string,
): boolean {
  if (!plan?.searchOnlyToUse || !['Cyrano', 'Ultra Ball'].includes(CARD_DB[cardId].name)) {
    return false;
  }
  if (plan.searchesWhenStranded && stranded(state, me)) return false;
  // Finding nothing is the point of an Ultra Ball that empties the hand for the deck's last card (Gladion's).
  if (plan.lastCard && lastCardTakesPrizes(state, me, plan.lastCard)) return false;
  let after = applyAction(state, { type: 'UseTrainer', player: me, cardId });
  if (after === state) return false;
  for (let i = 0; i < 3; i += 1) {
    const action = quiet(() => chooseChoiceAction(after, me) ?? chooseSearchAction(after, me));
    if (!action) break;
    after = applyAction(after, action);
  }
  const before = [...state.players[me].hand];
  const side = after.players[me];
  const taken = side.hand.filter((id) => {
    const at = before.indexOf(id);
    if (at >= 0) before.splice(at, 1);
    return at < 0;
  });
  return !taken.some((id) => {
    if (!isBasicPokemon(CARD_DB[id])) return !heldBack(after, me, plan, CARD_DB[id]);
    // (As if it were the only Basic held.)
    const hand = side.hand.filter((x) => x === id || !isBasicPokemon(CARD_DB[x]));
    const only = { ...after, players: { ...after.players, [me]: { ...side, hand } } };
    return basicToBench(only, me) !== undefined;
  });
}

/** Proton with no Basic the bot would take is a card for Rocket Feathers, unless his play is what the Factory draws for. */
function emptyProton(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  cardId: string,
): boolean {
  if (plan?.deck !== "Rocket's Honchkrow" || CARD_DB[cardId].name !== "Team Rocket's Proton")
    return false;
  if (factoryDraws(state, me)) return false;
  const played = applyAction(state, { type: 'UseTrainer', player: me, cardId });
  if (!played.pendingSearch) return false;
  const picked = quiet(() => chooseSearchAction(played, me));
  return picked?.type === 'ResolveSearch' && picked.picks.length === 0;
}

/** Dawn or Hilda with nothing the bot would take: the turn's Supporter and a card of the hand for no card at all. */
function emptySearch(state: GameState, me: PlayerId, cardId: string): boolean {
  if (!['Dawn', 'Hilda'].includes(CARD_DB[cardId].name) || !canPlayTrainer(state, me, cardId)) return false;
  const played = applyAction(state, { type: 'UseTrainer', player: me, cardId });
  if (!played.pendingSearch) return false;
  const picked = quiet(() => chooseSearchAction(played, me));
  return picked?.type === 'ResolveSearch' && picked.picks.length === 0;
}

/** Paying for this search (Ultra Ball) would discard what the turn's Knock Out needs (Rocket Feathers' Supporters). */
function costsKnockOut(state: GameState, me: PlayerId, cardId: string): boolean {
  if (!(CARD_DB[cardId].name in DISCARD_COST)) return false;
  const now = bestLine(state, me)?.prizes ?? 0;
  if (now === 0) return false;
  let after = applyAction(state, { type: 'UseTrainer', player: me, cardId });
  if (after === state) return false;
  for (let i = 0; i < 3 && (after.pendingChoice || after.pendingSearch); i += 1) {
    const action = quiet(() => chooseChoiceAction(after, me) ?? chooseSearchAction(after, me));
    if (!action) break;
    after = applyAction(after, action);
  }
  return (bestLine(after, me)?.prizes ?? 0) < now;
}

/**
 * This Item's discard cost (Ultra Ball, Secret Box) would take an Energy while the turn's attachment is still to
 * make: the Energy goes on first (slk-hon-ball game 22, turn 1: Secret Box threw away the Psychic and the Telepathic,
 * and the Slowpoke had no Energy for a Slowking to attack on turn 2).
 */
function costTakesEnergy(state: GameState, me: PlayerId, id: string): boolean {
  if (state.turnFlags.energyAttached) return false;
  // (Iris's Fighting Spirit draws up to 6 as well: the Energy attached first is a card more. Hydrapple Meganium vs Mega
  // Excadrill seed 240001, turn 2.)
  if (!(CARD_DB[id].name in DISCARD_COST) && CARD_DB[id].name !== "Iris's Fighting Spirit") return false;
  if (!state.players[me].hand.some((card) => CARD_DB[card].supertype === 'Energy')) return false;
  return costOf(state, me, id).some((card) => CARD_DB[card].supertype === 'Energy');
}

/** With one copy of `gone` out of the hand, there are still cards to spare for this Item's cost. */
function payableWithout(state: GameState, me: PlayerId, plan: DeckStrategy, id: string, gone: string): boolean {
  const side = state.players[me];
  const hand = side.hand.slice();
  hand.splice(hand.indexOf(gone), 1);
  const less = { ...state, players: { ...state.players, [me]: { ...side, hand } } };
  return canPlayTrainer(less, me, id) && canSpare(less, me, rulesFor(plan)!, id);
}

/** The cards (ids) the bot would discard from the hand to play this Item (Ultra Ball, Secret Box). */
function costOf(state: GameState, me: PlayerId, id: string): string[] {
  const played = applyAction(state, { type: 'UseTrainer', player: me, cardId: id });
  const choice = played.pendingChoice;
  if (!choice || choice.player !== me) return [];
  const answer = quiet(() => greedyAction(played, me));
  if (answer.type !== 'ResolveChoice') return [];
  return answer.picks.flatMap((index) => {
    const option = choice.options[index];
    return option?.kind === 'hand' ? [option.cardId] : [];
  });
}

/** A free search Item among `spendable` that finds what this one with a discard cost would take. */
function freeBeforePaid(
  state: GameState,
  me: PlayerId,
  spendable: string[],
  paid: string,
): string | undefined {
  const free = spendable.filter(
    (id) =>
      !(CARD_DB[id].name in DISCARD_COST) &&
      !!CARD_DB[id].subtypes?.includes('Item') &&
      purposesOf(id).includes('search'),
  );
  if (free.length === 0) return undefined;
  // What the paid one takes, its cost answered as the bot does.
  let after = applyAction(state, { type: 'UseTrainer', player: me, cardId: paid });
  for (let guard = 0; guard < 4 && actingPlayer(after) === me; guard += 1) {
    if (!after.pendingSearch && !after.pendingChoice) break;
    const next = applyAction(after, quiet(() => greedyAction(after, me)));
    if (next === after) return undefined;
    after = next;
  }
  const left = after.players[me].deck.slice();
  const taken = state.players[me].deck.filter((id) => {
    const at = left.indexOf(id);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
  return taken.length === 1 ? free.find((id) => canFetch(id, taken[0])) : undefined;
}

/**
 * Secret Box with this turn's stacked Seek Inspiration already in hand, and a copy target among its discards: the later
 * Seeks need that target more (game 295 of slk23-drg-a, turn 6: Annihilape, Kyurem and Metagross went for a Powerglass
 * and a Night Stretcher that brought Kyurem back, and turn 10 had nothing left to copy for the last Prize). A Box the
 * stack itself needs is `stackFetch`'s, not held here.
 */
function costsTarget(state: GameState, me: PlayerId, id: string): boolean {
  if (CARD_DB[id].name !== 'Secret Box' || !canPlayTrainer(state, me, id)) return false;
  return !!stackReady(state, me) && costOf(state, me, id).some(isTarget);
}

/** A card the plan's `prefer` rule (with `first`) says to play now, ahead of the Bench and the free cards. */
function playsFirst(state: GameState, me: PlayerId, plan: DeckStrategy | null, id: string): boolean {
  return (
    !!plan?.uses?.some(
      (rule) =>
        rule.use === 'prefer' &&
        rule.first &&
        matches(plan, rule.card, id) &&
        holds(state, me, plan, rule.when),
    )
  );
}

/**
 * A Benched N's Pokemon that attacks, or evolves into one that does, is short of Energy for N's PP Up. With only an N's
 * Zekrom there, which Night Joker copies and which never attacks, the card waits in hand (the user, game log of
 * 2026-12-24: three were spent on it). A Knock Out line still plays it for what it needs (koPlan.ts).
 */
const ppUpHelps = (state: GameState, me: PlayerId, plan: DeckStrategy): boolean =>
  state.players[me].bench.some(
    (pokemon) =>
      pokemon.card.name.startsWith("N's ") && (energyGoal(state, plan, pokemon)?.short ?? 0) > 0,
  );

/**
 * The Trainers in hand the bot may play now: only ones the rules currently allow (Supporter/Stadium limits,
 * first-turn Supporter ban). Items and Supporters whose effect isn't implemented yet would just be thrown
 * away. (Switch and Energy Switch need a plan the bot doesn't have yet, so it keeps them.)
 */
function playableTrainers(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  set: boolean,
): string[] {
  // Rare Candy into a hand attacker: only for a Knock Out at once, and then always (see handAttack.ts). (Taken
  // as a search otherwise, it would wait for later.)
  const candy = (id: string) => !!plan?.handAttack && CARD_DB[id].name === 'Rare Candy';
  const worthPlaying = (id: string) => {
    if (candy(id)) return mayCandy(state, me, plan);
    // Switch waits until the plan has somewhere to go that retreating can't take it.
    if (CARD_DB[id].name === 'Switch') {
      const target = !set && plan ? switchTarget(state, me, plan) : null;
      return target !== null && !drawerStays(state, me, plan!, target);
    }
    if (CARD_DB[id].name === "AZ's Tranquility") {
      return !set && !!plan?.drawer && tranquilityTarget(state, me, plan) !== null;
    }
    if (CARD_DB[id].name === 'Night Stretcher' && plan?.recover) {
      return (
        recoverCard(state, me, plan) !== null &&
        !idleRecovery(state, me, plan, id) &&
        !findShuffledAway(state, me, plan, { type: 'UseTrainer', player: me, cardId: id })
      );
    }
    if (CARD_DB[id].name === 'Energy Switch') {
      return !!plan && energySwitchMove(state, me, plan) !== null;
    }
    // A second Special Red Card this turn swaps 3 unknown cards for 3 others, and into a hand of 2 or fewer it gives cards.
    if (
      CARD_DB[id].name === 'Special Red Card' &&
      (state.turnFlags.redCard || state.players[other(me)].hand.length < 3)
    )
      return false;
    if (CARD_DB[id].name === "Janine's Secret Art" && !janineFinds(state, me)) return false;
    if (CARD_DB[id].name === "N's PP Up" && plan && !ppUpHelps(state, me, plan)) return false;
    if (CARD_DB[id].name === 'Kieran' && !kieranHelps(state, me, plan)) return false;
    // Healing the Active takes its Energy back too: with a Knock Out set up, only a Benched Mega is healed.
    const { active } = state.players[me];
    if (
      CARD_DB[id].name === "Wally's Compassion" &&
      set &&
      active?.card.tags?.includes('Mega') &&
      active.damageCounters &&
      savedByHealing(state, me, { benchOnly: true }) === null
    )
      return false;
    // An Ultra Ball or Secret Box that empties the hand for the deck's last card (Gladion's): its discards are the point, the plan's
    // `uses` rule has said when, and what it finds doesn't matter.
    const emptiesHand =
      !!plan?.lastCard &&
      CARD_DB[id].name in DISCARD_COST &&
      lastCardTakesPrizes(state, me, plan.lastCard, true);
    // A card that costs discards waits until that many can be spared.
    if (
      !emptiesHand &&
      !canSpare(state, me, rulesFor(plan), id) &&
      !handLostAnyway(state, me, plan, id) &&
      // Ethan's Typhlosion: Secret Box for the search that brings the Typhlosion
      !(plansBlasts(plan) && CARD_DB[id].name === 'Secret Box' && boxFindsTyphlosion(state, me)) &&
      // (Phantom Dive this turn is worth any two cards: vs Mega Excadrill seed 3013, turn 8, the Ultra Ball waited and
      // Lillie's Determination shuffled it away.)
      !(CARD_DB[id].name === 'Ultra Ball' && plan?.keyAttack && keyAttackerFetched(state, me, plan))
    ) {
      return false;
    }
    if (!emptiesHand && !playsFirst(state, me, plan, id) && searchForLater(state, me, plan, id)) {
      return false;
    }
    if (findsNothing(state, me, plan, id)) return false;
    if (idleRecovery(state, me, plan, id)) return false;
    if (losesNextTurn(state, me, plan, id)) return false;
    if (emptyProton(state, me, plan, id)) return false;
    if (emptySearch(state, me, id)) return false;
    if (costsKnockOut(state, me, id)) return false;
    if (costsTarget(state, me, id)) return false;
    if (emptiesDeck(state, me, id)) return false;
    return (
      trainerKind(CARD_DB[id]) === 'Stadium' ||
      (CARD_DB[id].name in TRAINER_EFFECTS &&
        (!BOT_HOLDS.has(CARD_DB[id].name) || plansLarry(plan, CARD_DB[id].name)) &&
        // A plan with its own rule for the card says when, instead of the general one.
        (plan?.uses?.some((rule) => rule.card === CARD_DB[id].name) ||
          (BOT_PLAY_RULES[CARD_DB[id].name]?.(
            state.players[me].hand.length - 1,
            state.players[other(me)].hand.length,
          ) ??
            true)))
    );
  };
  return state.players[me].hand.filter(
    (id) =>
      worthPlaying(id) &&
      canPlayTrainer(state, me, id) &&
      !spoilsKnockOut(state, me, id) &&
      !drainsDeck(state, me, { type: 'UseTrainer', player: me, cardId: id }) &&
      (candy(id) || !isDeadCard(state, me, plan, CARD_DB[id])),
  );
}

/** The position after this Trainer, with what it asks answered as the bot would. */
function playedOut(state: GameState, me: PlayerId, cardId: string): GameState {
  let after = applyAction(state, { type: 'UseTrainer', player: me, cardId });
  for (let i = 0; i < 4 && (after.pendingChoice || after.pendingSearch); i += 1) {
    const action = quiet(() => chooseChoiceAction(after, me) ?? chooseSearchAction(after, me));
    const next = action ? applyAction(after, action) : after;
    if (next === after) break;
    after = next;
  }
  return after;
}

/**
 * Night Stretcher for a Basic that isn't benched this turn: held, it takes whatever is missing later (a Dreepy came to the hand
 * and stayed there: Ethan's Typhlosion vs Mega Excadrill seed 200000, turn 5).
 */
function idleRecovery(state: GameState, me: PlayerId, plan: DeckStrategy | null, id: string): boolean {
  // (A plan's `recover` list says what it is for; Hydrapple Meganium's Basics are for this turn as well. Mega Lucario seed
  // 240004, turn 7: an Ogerpon ex, then Lillie's Determination.)
  if (!plan || (plan.recover && !plan.grassEngine) || plan.handAttack || CARD_DB[id].name !== 'Night Stretcher')
    return false;
  if (itemLockLooms(state, me)) return false;
  const after = playedOut(state, me, id);
  if (after === state) return false;
  const left = state.players[me].hand.slice();
  left.splice(left.indexOf(id), 1);
  const taken = after.players[me].hand.find((held) => {
    const at = left.indexOf(held);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
  return !!taken && isBasicPokemon(CARD_DB[taken]) && basicToBench(after, me) === undefined;
}

/**
 * Ethan's Typhlosion: this Trainer shuffles away, pays with or uses up what the hand holds for the next turn, and the Active
 * won't be there to attack again: a Buddy Blast by a Benched Pokemon, or the last Prizes (`handWinsNextTurn`). Lillie's
 * Determination shuffled away Boss's Orders after Night Stretcher had gone for a Cyndaquil instead of the Fire Energy, and
 * nothing attacked for the last Prize: keeping them won 11 of 12 playouts instead of none (Dhelmise seed 200000, game 5,
 * turn 14). (`handWinsNextTurn` for every deck changed 1 play in 240 games, for the worse.)
 */
function losesNextTurn(state: GameState, me: PlayerId, plan: DeckStrategy | null, id: string): boolean {
  if (!plansBlasts(plan) || inRollout()) return false;
  const shuffles = purposesOf(id).includes('shuffleDraw');
  if (!shuffles && !(CARD_DB[id].name in DISCARD_COST) && !purposesOf(id).includes('recovery')) return false;
  const { active, hand } = state.players[me];
  if (!active || hand.length === 0) return false;
  const falls = !hasEnergyToAttack(state, active) || threatNextTurn(state, me, active) >= remainingHp(active, state);
  const left = hand.slice();
  left.splice(left.indexOf(id), 1);
  const blasts = falls && blastWaits(state, me);
  const wins = handWinsNextTurn(state, me, shuffles ? left : hand);
  if (!blasts && !wins) return false;
  const kept = shuffles
    ? { ...state, players: { ...state.players, [me]: { ...state.players[me], hand: [] } } }
    : playedOut(state, me, id);
  return (blasts && !blastWaits(kept, me)) || (wins && !handWinsNextTurn(kept, me));
}

/** The Trainers to play now, in order: by what the situation calls for, then toward the card the turn needs. */
function trainerOrder(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  set: boolean,
): string[] {
  const ordered = trainersToPlay(state, me, playableTrainers(state, me, plan, set));
  const needed = orderForNeed(state, me, plan, ordered);
  // Transceiver and Roto-Stick wait for Ariana only when she is the Supporter about to be played.
  const supporter = needed.find((id) => CARD_DB[id].subtypes?.includes('Supporter'));
  return supporter && supporter === arianaFirst(state, me)
    ? needed.filter((id) => !waitsForAriana(id))
    : needed;
}

/** Ariana's card id when she is this turn's planned Supporter and goes ahead of the items that wait for her. */
function arianaPlanned(state: GameState, me: PlayerId, plan: DeckStrategy | null): string | null {
  const ariana = arianaFirst(state, me);
  const supporter =
    ariana &&
    trainerOrder(state, me, plan, false).find((id) => CARD_DB[id].subtypes?.includes('Supporter'));
  return supporter === ariana ? ariana : null;
}

/**
 * A Trainer that leaves no card in our deck: the next turn's draw loses the game. (N Zoroark vs Rocket's Honchkrow seed
 * 1029, turn 14: Lillie's Determination drew the last cards, 1 Prize from winning.)
 */
function emptiesDeck(state: GameState, me: PlayerId, cardId: string): boolean {
  const { deck, hand } = state.players[me];
  if (!deck.length || deck.length + hand.length > 8) return false;
  // (Its own rule, which also sees Rocket Feathers win off the last cards: `drainsDeck`.)
  if (planFor(state, me)?.deck === "Rocket's Honchkrow") return false;
  const next = applyAction(state, { type: 'UseTrainer', player: me, cardId });
  if (next === state || next.players[me].deck.length > 0) return false;
  // (Every card is in hand then: drawn anyway when they win the game this turn.)
  return (bestLine(next, me)?.prizes ?? 0) < next.players[me].prizes.length;
}

/**
 * A draw Ability that leaves too few cards for the turns still needed: with an attack to make, one card for each Prize left
 * after this turn's Knock Out (up to 3); without one, the card of the next turn's draw. (Ethan's Typhlosion vs Dhelmise seed
 * 200000, game 1, turn 12: two Recon Directives and Flip the Script took the last 3 cards, and the next draw lost.) Not when
 * the turn wins, nor for one that shuffles cards back in (Run Away Draw).
 */
function drawsTooDeep(state: GameState, me: PlayerId, ability: { effect: string }): boolean {
  const { deck, prizes, active } = state.players[me];
  if (deck.length > 6 || abilityKind(ability) !== 'draw' || /shuffle/i.test(ability.effect)) return false;
  const count = Number(/draw (\d+) cards/i.exec(ability.effect)?.[1] ?? 1);
  const line = bestLine(state, me);
  if (line?.wins) return false;
  const attacks = !!line || (!!active && hasEnergyToAttack(state, active));
  const needed = attacks ? Math.min(3, prizes.length - (line?.prizes ?? 0)) : 1;
  return deck.length - count < Math.max(1, needed);
}

/** Whether this move is an Ability that draws for a discard from the hand (Trade). */
function isTrade(state: GameState, me: PlayerId, action: Action): boolean {
  if (action.type !== 'UseAbility') return false;
  const { active, bench } = state.players[me];
  const pokemon = action.target === 'active' ? active : bench[action.target];
  const ability = pokemon?.card.abilities?.[action.abilityIndex];
  return !!ability && /discard a card from your hand/i.test(ability.effect);
}

/** The Basic `basicToBench` puts down, when it fills a place of the plan's board. */
function pieceToBench(state: GameState, me: PlayerId): string | undefined {
  const plan = planFor(state, me);
  const id = plan ? basicToBench(state, me) : undefined;
  return id && boardWant(boardSlots(plan!, state, me), CARD_DB[id]) !== null ? id : undefined;
}

/**
 * A hand attacker's deck: the Dunsparce in hand goes down before the Active's Run Away Draw, so that it can come up. A
 * charged Kadabra came up instead, and paid its Energy to go back behind the Dunsparce benched right after (Alakazam
 * Dudunsparce vs Mega Lucario seed 220002, turn 3).
 */
function pivotToBench(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  ability: Action | null,
): string | undefined {
  if (!plan?.handAttack || ability?.type !== 'UseAbility' || ability.target !== 'active') return undefined;
  if (state.players[me].bench.some((p) => /Dunsparce/.test(p.card.name))) return undefined;
  // (As if it were the only Basic held.)
  const side = state.players[me];
  const hand = side.hand.filter((id) => CARD_DB[id].name === 'Dunsparce' || !isBasicPokemon(CARD_DB[id]));
  const pivot = basicToBench({ ...state, players: { ...state.players, [me]: { ...side, hand } } }, me);
  return pivot && maySpend(state, me, plan, pivot) ? pivot : undefined;
}

/** The Active has the Energy to attack and won't survive the opponent's next turn: more Energy on it is lost. */
const spentActive = (state: GameState, me: PlayerId): boolean => {
  const { active } = state.players[me];
  return (
    !!active &&
    hasEnergyToAttack(state, active) &&
    threatNextTurn(state, me, active) >= remainingHp(active, state)
  );
};

/**
 * The next Ability worth using, in the order of a turn: ones that search the deck (and any that do neither)
 * before ones that draw from it, so a draw sees the thinned deck; and a draw waits while a card that searches
 * is still to be played, unless it costs a discard (Trade). `gated: false` leaves that wait out (nothing else is
 * left to be played first).
 */
function nextAbility(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  { gated = true, onlyActive = false, only }: { gated?: boolean; onlyActive?: boolean; only?: 'active' | number } = {},
): Action | null {
  const player = state.players[me];
  const found: { action: Action; kind: AbilityKind; name: string }[] = [];
  // An Evolution search waits for the Basics it evolves from (Poffin, Trolley, a Basic in hand), so it sees them.
  const basicsComing =
    gated &&
    player.bench.length < player.benchLimit &&
    (basicToBench(state, me) !== null ||
      player.hand.some(
        (id) =>
          CARD_DB[id].subtypes?.includes('Item') &&
          player.deck.some(
            (target) =>
              isBasicPokemon(CARD_DB[target]) &&
              canFetch(id, target) &&
              /onto your Bench/i.test(CARD_DB[id].text ?? ''),
          ),
      ));
  const targets: ('active' | number)[] = ['active', ...player.bench.map((_, index) => index)];
  if (plan?.grassEngine && spentActive(state, me)) targets.push(targets.shift()!);
  for (const target of targets) {
    if (onlyActive && target !== 'active') continue;
    if (only !== undefined && target !== only) continue;
    const pokemon = target === 'active' ? player.active : player.bench[target];
    for (let index = 0; index < (pokemon?.card.abilities?.length ?? 0); index += 1) {
      const ability = pokemon!.card.abilities![index];
      if (
        !BOT_HOLDS_ABILITIES.has(ability.name) &&
        !(
          plan?.finderLoop &&
          ((ability.name === 'Sinister Surge' && surgeTarget(state, me) === null) ||
            // (`finderStep` uses it when its time has come.)
            (ability.name === 'Attract Customers' && gated) ||
            (ability.name === 'Adrena-Brain' &&
              ((gated && pushComing(state, me)) ||
                // (The first counter has to move: with only Hungry Jaws' last one to take, it did 120 instead of 270.)
                ![player.active, ...player.bench].some((p) => p && movableCounters(plan, p) > 0))))
        ) &&
        !(basicsComing && /search your deck for[^.]*Evolution/i.test(ability.effect)) &&
        (!onlyActive || worksOnlyActive(ability)) &&
        mayUseAbility(state, me, rulesFor(plan), pokemon!) &&
        !drawsTooDeep(state, me, ability) &&
        !burnsFuel(state, me, ability.name) &&
        !(
          gated &&
          abilityUnavailableReason(state, me, target, index) === null &&
          findShuffledAway(state, me, plan, { type: 'UseAbility', player: me, target, abilityIndex: index })
        ) &&
        // (An Active that shuffles itself away with nothing on the Bench loses the game: Run Away Draw, Teleporter.)
        !(
          target === 'active' &&
          player.bench.length === 0 &&
          /shuffle (this Pok[eé]mon|it and all attached)/i.test(ability.effect)
        ) &&
        abilityUnavailableReason(state, me, target, index) === null
      ) {
        found.push({
          action: { type: 'UseAbility', player: me, target, abilityIndex: index },
          kind: abilityKind(ability),
          name: ability.name,
        });
      }
    }
  }
  const drawFound = found.some((entry) => entry.kind === 'draw');
  const first = found.find(
    (entry) =>
      entry.kind !== 'draw' &&
      // Adrena-Brain waits for the turn's draw Abilities (Trade may draw the boost that makes a Knock Out with it)
      !(drawFound && entry.name === 'Adrena-Brain'),
  );
  if (first) return first.action;
  if (found.length === 0) return null;
  // What it draws would be shuffled away with the hand by the Supporter played next (Lillie's Determination, Judge): the
  // draw waits for it. Seen in 11 of 32 Slowking games (Run Errand). Only one that does nothing but draw: Trade, Lunar
  // Cycle and Teal Dance use a card of the hand that is about to go, and Recon Directive may find a better Supporter.
  // (Run Away Draw waits only for the best of them, see `handToGo`: before a Lucian its 3 cards may be the Lillie's
  // Determination or the Hilda to play instead.)
  const plain = found.filter(({ action, name }) => {
    if (action.type !== 'UseAbility') return false;
    const user = action.target === 'active' ? player.active : player.bench[action.target];
    const waits = drawsOnly(user!.card.abilities![action.abilityIndex]);
    return waits && (name !== 'Run Away Draw' || handToGo(state, me, plan));
  });
  // (Unfair Stamp shuffles the hand as well: 4 of 380 games on all decks drew with Flip the Script first.)
  if (gated && plain.length > 0 && (shuffleToCome(state, me, plan) || handToGo(state, me, plan)))
    return found.find((entry) => !plain.includes(entry))?.action ?? null;
  // With Boss's Orders held and their one attacker line on the Bench, draw before another Supporter is spent: the
  // draw may be what makes the Knock Out.
  const line = mainLine(state, me);
  if (
    !state.turnFlags.supporterPlayed &&
    player.hand.some((id) => CARD_DB[id].name === "Boss's Orders") &&
    state.players[other(me)].bench.some((p) => line.includes(p.card.name))
  ) {
    return found[0].action;
  }
  // Waiting for a search that will be played: an Item that searches, or the Supporter that will be played.
  const order = trainerOrder(state, me, plan, false);
  const supporter = order.find((id) => CARD_DB[id].subtypes?.includes('Supporter'));
  // (A search that costs discards doesn't hold the draw back: the draw gives it more to pay with.)
  const searches = (id: string) =>
    purposesOf(id).includes('search') && !(CARD_DB[id].name in DISCARD_COST);
  const searching =
    order.some((id) => CARD_DB[id].subtypes?.includes('Item') && searches(id)) ||
    (!!supporter && searches(supporter));
  // Trade (a draw that costs a discard) comes before any search: it also feeds the search's discards.
  const trade = found.find((entry) => isTrade(state, me, entry.action));
  if (trade) return trade.action;
  // The user: Crispin waits for Flip the Script (see `accelerateBeforeDraw`).
  const flip = found.find((entry) => {
    const at = entry.action.type === 'UseAbility' ? entry.action : null;
    const pokemon = at && (at.target === 'active' ? player.active : player.bench[at.target]);
    return pokemon?.card.abilities![at!.abilityIndex].name === 'Flip the Script';
  });
  if (
    flip &&
    supporter &&
    plan?.keyAttack?.accelerators?.includes(CARD_DB[supporter].name) &&
    !order.some((id) => CARD_DB[id].subtypes?.includes('Item') && searches(id)) &&
    !accelerateBeforeDraw(state, me, plan, 3)
  ) {
    return flip.action;
  }
  return !gated || !searching ? found[0].action : null;
}

/** The Ability this Pokemon can still use this turn, and the bot would before it attacks, lost if it evolves now. */
function abilityLostByEvolving(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  target: 'active' | number,
): Action | null {
  const { active, bench } = state.players[me];
  const pokemon = target === 'active' ? active : bench[target];
  if (!pokemon?.card.abilities?.length) return null;
  return nextAbility(state, me, plan, { gated: false, only: target });
}

/** The Stadium of a Knock Out line, when its next move benches a Basic under Risky Ruins and the line stands without waiting. */
function stadiumBeforeBench(state: GameState, me: PlayerId, move: Action): Action | null {
  if (!state.stadium || CARD_DB[state.stadium].name !== 'Risky Ruins') return null;
  const benches =
    move.type === 'PlayBasicToBench' ||
    (move.type === 'UseTrainer' && /onto your Bench/i.test(CARD_DB[move.cardId].text ?? ''));
  const line = benches ? bestLine(state, me) : null;
  const stadium = line?.steps.find(
    (step) => step.type === 'UseTrainer' && trainerKind(CARD_DB[step.cardId]) === 'Stadium',
  );
  if (!line || !stadium) return null;
  const after = applyAction(state, stadium);
  const still = after === state ? null : bestLine(after, me);
  return still && still.prizes >= line.prizes && (still.wins || !line.wins) ? stadium : null;
}

/** That Ability before a line's evolution (the line is found again after it), unless the line wins. */
function abilityBefore(state: GameState, me: PlayerId, plan: DeckStrategy | null, move: Action): Action | null {
  if (move.type !== 'Evolve' || bestLine(state, me)?.wins) return null;
  const lost = abilityLostByEvolving(state, me, plan, move.target);
  return lost && because("its Ability before the line's evolution", lost);
}

/** An Ability only the Active can use, before a move takes that Pokemon out of the Active Spot. */
function beforeLeaving(state: GameState, me: PlayerId, move: Action): Action {
  const leaves =
    move.type === 'Retreat' ||
    (move.type === 'UseTrainer' && CARD_DB[move.cardId].name === 'Switch') ||
    (move.type === 'AttachTool' &&
      move.target === 'active' &&
      !!bestLine(state, me)?.steps.some((step) => step.type === 'Retreat'));
  if (!leaves) return move;
  return nextAbility(state, me, planFor(state, me), { gated: false, onlyActive: true }) ?? move;
}

/**
 * A tutor Ability held for the deck's last card (Groove until after Gladion's) when nothing else is left to play and
 * other cards still are in the hand: the last card won't be played this turn, so the finds go now (Mega Excadrill game
 * 140 turn 5: three Grooves unused, and the Festival Grounds one finds Knocked Out the Metang).
 */
function releasedTutor(state: GameState, me: PlayerId, plan: DeckStrategy | null): Action | null {
  const { hand } = state.players[me];
  if (!plan?.lastCard || hand.length < 2) return null;
  if (!hand.some((id) => CARD_DB[id].name === plan.lastCard)) return null;
  return tutors(state, me)[0] ?? null;
}

/**
 * The Active's attack would draw the deck's last card (Rapid Draw's 2, twice with Festival Grounds), which loses the
 * next turn: a Benched Pokemon that hits without drawing comes up instead (Mega Lucario game 114 turn 13).
 */
function drawsOut(state: GameState, me: PlayerId): Action | null {
  const { deck, bench, active, prizes } = state.players[me];
  if (!active || deck.length > 4) return null;
  const twice =
    !!state.stadium &&
    CARD_DB[state.stadium].name === 'Festival Grounds' &&
    active.card.abilities?.some((ability) => ability.name === 'Festival Lead');
  /** The best attack that leaves a card in the deck, and whether one that draws it out wins now. */
  const hits = (view: GameState) =>
    usableAttacks(view, me).map((entry) => {
      const text = entry.attack.text ?? '';
      const draws = Number(/\bdraw (\d+) cards/i.exec(text)?.[1] ?? 0) * (twice ? 2 : 1);
      return { outcome: attackOutcome(view, me, entry), out: draws >= deck.length && draws > 0 };
    });
  const now = hits(state);
  if (now.length === 0 || now.some((hit) => !hit.out || hit.outcome.prizes >= prizes.length))
    return null;
  let best: { action: Action; outcome: (typeof now)[number]['outcome'] } | null = null;
  bench.forEach((_, benchIndex) => {
    if (retreatUnavailableReason(state, me, benchIndex) !== null) return;
    const action: Action = { type: 'Retreat', player: me, benchIndex };
    const view = applyAction(state, action);
    if (view === state) return;
    for (const { outcome, out } of hits(view)) {
      if (out || outcome.damage <= 0) continue;
      if (!best || compareOutcomes(outcome, best.outcome) > 0) best = { action, outcome };
    }
  });
  const found = best as { action: Action } | null;
  return found ? found.action : null;
}

/** An attack of the `drawer` worth staying Active for. */
const DRAWER_HIT = 150;

/** The most damage an attack of the Active does as things stand. */
const hitsFor = (state: GameState, me: PlayerId): number =>
  Math.max(0, ...usableAttacks(state, me).map((entry) => attackOutcome(state, me, entry).damage));

/** Whether this Benched Pokemon can attack once a retreat brings it up. */
function attacksOnceUp(state: GameState, me: PlayerId, benchIndex: number): boolean {
  const up = applyAction(state, { type: 'Retreat', player: me, benchIndex });
  return up !== state && usableAttacks(up, me).length > 0;
}

/** The same, for an attack that does real damage. */
function hitsOnceUp(state: GameState, me: PlayerId, benchIndex: number): boolean {
  const retreat: Action = { type: 'Retreat', player: me, benchIndex };
  const up = applyAction(state, payRetreat(state, retreat));
  if (up === state) return false;
  if (hitsFor(up, me) >= REAL_HIT) return true;
  // (Or once evolved from the hand: Makuhita into Hariyama for 210, where Solrock came up for 70. Mega Lucario vs Crustle
  // seed 1000, games 14 and 18.)
  const plan = planFor(up, me);
  return up.players[me].hand.some(
    (cardId) =>
      canEvolve(up, me, cardId, 'active') &&
      (!plan || mayEvolve(up, me, plan, cardId, 'active')) &&
      hitsFor(applyAction(up, { type: 'Evolve', player: me, cardId, target: 'active' }), me) >= REAL_HIT,
  );
}

/** An attack that is worth coming up for: more than a Basic's 10 to 40. */
const REAL_HIT = 50;

/**
 * The Active `drawer` hits hard now, and this one would hit less hard in its place, unless only this one lives through their
 * turn. Crispin and Energy Switch paid Kangaskhan's 200, and it retreated for Talon Hunt's 150, or left by Switch for a
 * Latias ex that can't attack (Mega Rayquaza vs N Zoroark seed 140005, turn 6; vs Mega Lucario seed 140003, turn 4).
 */
function drawerStays(state: GameState, me: PlayerId, plan: DeckStrategy, benchIndex: number): boolean {
  const { active, bench } = state.players[me];
  const now = hitsFor(state, me);
  if (active?.card.name !== plan.drawer || now < DRAWER_HIT) return false;
  const side = state.players[me];
  const up: GameState = {
    ...state,
    players: {
      ...state.players,
      [me]: { ...side, active: bench[benchIndex], bench: bench.map((p, i) => (i === benchIndex ? active! : p)) },
    },
  };
  const falls = (at: GameState) =>
    threatNextTurn(at, me, at.players[me].active!) >= remainingHp(at.players[me].active!, at);
  const then = hitsFor(up, me);
  return !bestLine(up, me) && then < now && (then < DRAWER_HIT || falls(up) || !falls(state));
}

/**
 * This Benched Pokemon would fall next turn for their last Prizes, for no Knock Out, and the Active lives through it. (Mega
 * Rayquaza vs N Zoroark seed 1005, turn 10: a Mega Kangaskhan ex with a new Hero's Cape left for a Talonflame ex that Rampaging
 * Thunder Knocked Out for the game.)
 */
function givesTheGame(state: GameState, me: PlayerId, benchIndex: number): boolean {
  const side = state.players[me];
  const { active, bench } = side;
  const falls = (at: GameState, pokemon: PokemonInPlay) =>
    threatNextTurn(at, me, pokemon) >= remainingHp(pokemon, at);
  if (!active || falls(state, active)) return false;
  const up: GameState = {
    ...state,
    players: {
      ...state.players,
      [me]: { ...side, active: bench[benchIndex], bench: bench.map((p, i) => (i === benchIndex ? active : p)) },
    },
  };
  return (
    prizeValue(up, bench[benchIndex]) >= state.players[other(me)].prizes.length &&
    falls(up, bench[benchIndex]) &&
    !bestLine(up, me)
  );
}

/** A retreat the plan calls for (see `wantedSwap`). `late`: as the turn's last move. */
function planRetreat(state: GameState, me: PlayerId, late = false): Action | null {
  const plan = planFor(state, me);
  if (!plan) return null;
  // Not on the first turn of the game, except to lead with the early Pokemon (Budew), even before it can attack.
  const active = state.players[me].active;
  // (Turn 1 too: a free retreat into the drawer to draw, or a paid one for a `drawerPays` deck.)
  const toDraw = drawerSlot(state, me, plan) !== null;
  if (state.turnNumber === 1 && !toDraw && !(active && earlyLead(state, me, plan, active) !== null))
    return null;
  // An Active that can shuffle itself away for free (Abra's Teleporter) does that instead of paying a retreat, or
  // when it can't retreat at all; the promotion then brings up the Pokemon wanted.
  const teleport =
    active?.card.abilities?.findIndex((ability) => ability.name === 'Teleporter') ?? -1;
  if (
    teleport >= 0 &&
    state.players[me].bench.length > 0 &&
    abilityUnavailableReason(state, me, 'active', teleport) === null &&
    wantedSwap(state, me, plan, { trapped: isTrapped(state, me) }) !== null
  ) {
    return { type: 'UseAbility', player: me, target: 'active', abilityIndex: teleport };
  }
  const benchIndex = wantedSwap(state, me, plan);
  if (benchIndex === null) return null;
  const idleSwapIn =
    active!.card.name === plan.drawer && !attacksOnceUp(state, me, benchIndex);
  if (drawerStays(state, me, plan, benchIndex)) return null;
  if (givesTheGame(state, me, benchIndex)) return null;
  // The drawer steps aside for a Pokemon with no attack only as the turn's last move, so that an attacker readied later
  // (Crispin, Energy Switch, a Talonflame ex found) still has the retreat, and not at all while it hits hard itself.
  // (Mega Rayquaza vs N Zoroark game 5, turn 10; vs Mega Sharpedo game 0, turn 7.)
  if (idleSwapIn && (!late || hitsFor(state, me) >= DRAWER_HIT)) return null;
  // Nor does any deck with a key attack swap in a Pokemon that won't attack before the rest of the turn is played: the
  // turn may still bring the key attacker its Energy, and it needs the retreat (Dragapult vs Alakazam seed 52002, turn
  // 9: Budew went into Munkidori, then Night Stretcher made a Dragapult ex that could have dived for the last Prizes).
  // (Nor a deck with a `drawer`, but into the drawer itself: Latias ex left for an empty Slowpoke before Ultra Ball found
  // Mega Kangaskhan ex, and Run Errand had no retreat left. Slowking game 17 of the checks on every deck.)
  const intoDrawer = state.players[me].bench[benchIndex].card.name === plan.drawer;
  if (
    !late &&
    (plan.keyAttack || (plan.drawer && !intoDrawer)) &&
    !attacksOnceUp(state, me, benchIndex)
  )
    return null;
  // The drawer comes up after the Supporter that would shuffle its 2 cards away (Slowking game 2, turn 3: Lillie's then
  // brought the Slowking for a stacked Seek, and the retreat was spent).
  // (Not with a Wondrous Patch in hand for the Active: it takes a Benched Pokemon, and the Supporter would shuffle it
  // away. Slowking game 7, turn 10: it went on Latias ex with the only Slowpoke still Active.)
  if (!late && plan.drawer && intoDrawer && shuffleFirst(state, me) && !patchForActive(state, me, plan))
    return null;
  // Nor does it leave before that Supporter with its draw unused (see `nextAbility`).
  if (
    !late &&
    active!.card.name === plan.drawer &&
    nextAbility(state, me, plan, { gated: false, onlyActive: true }) !== null &&
    shuffleToCome(state, me, plan)
  )
    return null;
  // Not ahead of the Supporter that brings the key attack this turn (Crispin): with its Energy on, the swap is
  // into the key attacker (game dpz-base 50, turn 5: Budew went into Munkidori, then Crispin gave the Benched
  // Dragapult ex its Fire and Psychic, and nothing could come up to Phantom Dive).
  if (benchedKeyAccelerated(state, me, plan)) return null;
  if (accelerationFirst(state, me, plan, benchIndex)) return null;
  // Subjugating Chains (Pecharunt ex) swaps a Benched Darkness Pokemon in for free: used for the swap the plan
  // wants when a retreat would cost Energy or can't be paid. (The choice then takes the same Pokemon.)
  const chains = chainsAction(state, me, benchIndex);
  const canRetreat = retreatUnavailableReason(state, me, benchIndex) === null;
  const paid = retreatCostOf(state, me, active!).cost > 0;
  if (chains && (!canRetreat || paid)) return chains;
  if (!canRetreat) return null;
  // A paid retreat waits for the turn's draw Supporter: what it draws can change the swap (zd-s0 game 26, turn 11:
  // a Thunder-locked Zoroark ex paid 2 Energy to retreat into Budew, then Lillie's Determination drew the Energy
  // that readied the Benched Zoroark ex for a Knock Out).
  if (paid && drawSupporterToCome(state, me, plan)) return null;
  return { type: 'Retreat', player: me, benchIndex };
}

/** Wondrous Patch can be played, and the Active is on the way to a main attacker that no Benched Pokemon is. */
function patchForActive(state: GameState, me: PlayerId, plan: DeckStrategy): boolean {
  const { active, bench, hand } = state.players[me];
  const grows = (name: string) => growsInto(plan, name)?.rank === 0;
  return (
    !!active &&
    active.card.type === 'Psychic' &&
    grows(active.card.name) &&
    !bench.some((p) => grows(p.card.name)) &&
    hand.some((id) => CARD_DB[id].name === 'Wondrous Patch' && canPlayTrainer(state, me, id))
  );
}

let tryingFind = false;
const shuffledFinds = new WeakMap<GameState, Map<string, boolean>>();

/**
 * What this find brings (a tutor Ability such as Boom Boom Groove, or Night Stretcher) is still in the hand when the turn's
 * Supporter shuffles it away: played on as the bot would. The Ability waits for the Supporter and then finds a card to keep; the
 * Night Stretcher goes back into the deck unspent. (Festival Lead vs Mega Lucario seed 230004, turns 5 and 9: three Grooves and a
 * Night Stretcher, then Lillie's Determination.)
 */
function findShuffledAway(state: GameState, me: PlayerId, plan: DeckStrategy | null, use: Action): boolean {
  if (tryingFind || !plan || inRollout() || !shuffleFirst(state, me)) return false;
  const known = shuffledFinds.get(state) ?? new Map<string, boolean>();
  shuffledFinds.set(state, known);
  const key = JSON.stringify(use);
  if (known.has(key)) return known.get(key)!;
  tryingFind = true;
  try {
    const lost = quiet(() => {
      if (!shuffleToCome(state, me, plan)) return false;
      const count = (ids: string[], id: string) => ids.filter((x) => x === id).length;
      let at = applyAction(state, use);
      const search = at.pendingSearch;
      const single =
        search?.player === me &&
        search.destination === 'hand' &&
        search.max === 1 &&
        (search.deckOwner ?? me) === me &&
        // (Not a look at the top of the deck, Recon Directive: what is there isn't known.)
        search.scope.kind !== 'top';
      if (at === state || !(single || at.pendingChoice?.handler === 'discardToHand')) return false;
      const next = applyAction(at, greedyAction(at, me));
      if (next === at || next.pendingSearch || next.pendingChoice) return false;
      const found = next.players[me].hand.find(
        (id) => count(next.players[me].hand, id) > count(at.players[me].hand, id),
      );
      // (The last copy goes back into the deck on purpose, where every search finds it.)
      if (!found || (!single && !state.players[me].deck.includes(found))) return false;
      at = next;
      const held = count(state.players[me].hand, found);
      for (let step = 0; step < 20; step += 1) {
        const move = greedyAction(at, me);
        if (move.type === 'Attack' || move.type === 'EndTurn') return false;
        if (move.type === 'UseTrainer' && shufflesHand(move.cardId))
          return count(at.players[me].hand, found) > held;
        const after = applyAction(at, move);
        if (after === at || after.phase !== 'main' || after.turn !== me) return false;
        at = after;
      }
      return false;
    });
    known.set(key, lost);
    return lost;
  } finally {
    tryingFind = false;
  }
}

/** The Supporter the bot plays next this turn shuffles the hand away. */
function shuffleToCome(state: GameState, me: PlayerId, plan: DeckStrategy | null): boolean {
  if (!shuffleFirst(state, me)) return false;
  const next = trainerOrder(state, me, plan, false).find((id) =>
    CARD_DB[id].subtypes?.includes('Supporter'),
  );
  return !!next && purposesOf(next).includes('shuffleDraw') && maySpend(state, me, plan, next);
}

/**
 * The hand is about to be shuffled away: by the turn's Supporter, or by Unfair Stamp. (Not by a Judge with a Lillie's
 * Determination left to find: that one draws more.)
 */
function handToGo(state: GameState, me: PlayerId, plan: DeckStrategy | null): boolean {
  const named = (ids: string[], name: string) => ids.some((id) => CARD_DB[id].name === name);
  if (named(trainerOrder(state, me, plan, false), 'Unfair Stamp')) return true;
  const { hand, deck } = state.players[me];
  const lillies = "Lillie's Determination";
  return (named(hand, lillies) || !named(deck, lillies)) && shuffleToCome(state, me, plan);
}

/** A draw Supporter the bot will still play this turn (none played yet, and the plan lets it play this one). */
function drawSupporterToCome(state: GameState, me: PlayerId, plan: DeckStrategy): boolean {
  if (state.turnFlags.supporterPlayed || state.turnNumber === 1) return false;
  const draws = (id: string) =>
    !!CARD_DB[id].subtypes?.includes('Supporter') &&
    purposesOf(id).some((x) => x === 'draw' || x === 'shuffleDraw');
  if (!state.players[me].hand.some(draws)) return false;
  return trainerOrder(state, me, plan, false).some(
    (id) => draws(id) && maySpend(state, me, plan, id),
  );
}

/**
 * A Supporter in hand that brings the key attack this turn (Crispin, Rosa's Encouragement), for the Active or a Benched
 * key attacker, one that evolves into it this turn included: the turn's retreat waits for it.
 */
function accelerationFirst(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  benchIndex: number,
): boolean {
  const key = plan.keyAttack;
  if (!key || state.turnFlags.supporterPlayed) return false;
  const player = state.players[me];
  if (keyReady(state, me, plan, player.bench[benchIndex])) return false;
  const evolveId = player.hand.find((id) => CARD_DB[id].name === key.pokemon);
  // The board with each Benched Pokemon that can evolve into the key attacker as it.
  const evolved = {
    ...state,
    players: {
      ...state.players,
      [me]: {
        ...player,
        bench: player.bench.map((pokemon, index) =>
          evolveId && canEvolve(state, me, evolveId, index)
            ? { ...pokemon, card: CARD_DB[evolveId] }
            : pokemon,
        ),
      },
    },
  };
  // Crispin's Energy comes from the deck: not while a type it still needs is neither there nor in the hand.
  const basics = [...player.deck, ...player.hand].filter(isBasicEnergy);
  const found = [player.active, ...evolved.players[me].bench].some(
    (pokemon) =>
      pokemon?.card.name === key.pokemon && keyShort(state, me, plan, basics, pokemon) === 0,
  );
  return player.hand.some((id) =>
    key.accelerators?.includes(CARD_DB[id].name)
      ? found && supporterAttacks(evolved, me, plan, id)
      : supporterAttacks(state, me, plan, id),
  );
}

/**
 * An acceleration Supporter (Crispin) in hand, still playable, and a Benched key attacker it completes with the turn's
 * attachment (2 short at most, 1 once the attachment is made).
 */
function benchedKeyAccelerated(state: GameState, me: PlayerId, plan: DeckStrategy): boolean {
  const key = plan.keyAttack;
  if (!key?.accelerators?.length || state.turnFlags.supporterPlayed) return false;
  const player = state.players[me];
  const accelerator = player.hand.some(
    (id) => key.accelerators!.includes(CARD_DB[id].name) && canPlayTrainer(state, me, id),
  );
  if (!accelerator) return false;
  const most = state.turnFlags.energyAttached ? 1 : 2;
  return player.bench.some((pokemon) => {
    if (pokemon.card.name !== key.pokemon) return false;
    const short = keyShort(state, me, plan, [], pokemon);
    return short !== null && short > 0 && short <= most;
  });
}

/**
 * A damaged 3-Prize Pokemon they can Knock Out, taking no Prize by staying, retreats behind a 1-Prize one (one that
 * can leave for free first, so it comes back up). Against an attacker that Knocks Out anything (`oneShotComing`), so
 * does an undamaged one worth 2 Prizes or more that can't attack (slk-hon0 game 13, turn 6: Rocket Feathers took a
 * full-HP Mega Kangaskhan ex left Active, 3 Prizes, with Slowpokes on the Bench and Latias ex's free retreat), once
 * that attacker is in play or a Stage away (Hydrapple Meganium vs Ethan's Typhlosion: an Ogerpon ex paid a Grass on turn
 * 1 to hide behind the only Chikorita from a lone Cyndaquil).
 */
function hideDamaged(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  const { active, bench } = state.players[me];
  if (!active || knockOutNow(state, me)) return null;
  const prizes = prizeValue(state, active);
  // (Mega Sharpedo ex is damaged on purpose, and nothing hides when any Knock Out ends the game.)
  if (
    plan.finderLoop &&
    state.players[other(me)].prizes.length <= 1
  )
    return null;
  const doomed =
    !!active.damageCounters &&
    prizes >= 3 &&
    threatTo(state, me, active) >= remainingHp(active, state);
  const oneShot = prizes >= 2 && usableAttacks(state, me).length === 0 && oneShotNext(state, me);
  if (!doomed && !oneShot) return null;
  // A big hit is worth more than the turn hiding costs (basic-box: 200 in hand, given up to pass behind Passimian).
  if (doomed && usableAttacks(state, me).some((e) => attackOutcome(state, me, e).damage >= 150))
    return null;
  const escapes = (p: PokemonInPlay) =>
    Number(!!p.card.abilities?.some((a) => a.name === 'Run Away Draw' || a.name === 'Teleporter'));
  const [front] = bench
    .map((pokemon, index) => ({ pokemon, index }))
    .filter(
      ({ pokemon, index }) =>
        prizeValue(state, pokemon) === 1 &&
        !(plan.keepsFirstLine && startsFirstLine(state, me, plan, pokemon)) &&
        // (The user: Meowth ex falls before one of the only two N's Zorua; game log of 2026-12-24, turn 4.)
        !neededLine(state, me, plan, pokemon, active) &&
        !blindSeekUp(state, me, index) &&
        retreatUnavailableReason(state, me, index) === null,
    )
    .sort(
      (a, b) =>
        escapes(b.pokemon) - escapes(a.pokemon) ||
        // (One that then attacks for real, not a bare one: Solrock had its Energy, and Makuhita came up to pass.)
        Number(hitsOnceUp(state, me, b.index)) - Number(hitsOnceUp(state, me, a.index)) ||
        sacrifice(state, me, plan, b.pokemon) - sacrifice(state, me, plan, a.pokemon),
    );
  return front ? { type: 'Retreat', player: me, benchIndex: front.index } : null;
}

/**
 * Their Knock Out of the Active next turn is their last Prizes, and it has no attack this turn: it retreats into a Pokemon
 * that survives, or whose Knock Out doesn't end the game, one that attacks first, then the one with the most HP to spare.
 * The turn's Energy pays when the retreat can't be paid yet: `attaching` returns that attachment. (Dragapult mirror
 * seeds 6000, 6004, 6009, 6034 and 6039: Munkidori or Meowth ex passed in front of a Dragapult ex on its last Prize, with a
 * healthy Fezandipiti ex on the Bench.)
 */
function lastStand(state: GameState, me: PlayerId, plan: DeckStrategy, attaching: boolean): Action | null {
  const { active, bench, hand } = state.players[me];
  const theirs = state.players[other(me)].prizes.length;
  if (!active || plan.wall || state.turnNumber === 1 || usableAttacks(state, me).length > 0) return null;
  const loses = (pokemon: PokemonInPlay) =>
    prizeValue(state, pokemon) >= theirs && threatTo(state, me, pokemon) >= remainingHp(pokemon, state);
  if (!loses(active)) return null;
  const spare = (pokemon: PokemonInPlay) =>
    remainingHp(pokemon, state) - threatTo(state, me, pokemon);
  const given = (pokemon: PokemonInPlay) => (spare(pokemon) > 0 ? 0 : prizeValue(state, pokemon));
  const into = (at: GameState): Action | null => {
    const [front] = bench
      .map((pokemon, index) => ({ pokemon, index }))
      .filter((b) => !loses(b.pokemon) && retreatUnavailableReason(at, me, b.index) === null)
      .sort(
        (a, b) =>
          Number(hitsOnceUp(at, me, b.index)) - Number(hitsOnceUp(at, me, a.index)) ||
          // (Of those that fall all the same, the fewest Prizes: not Dudunsparce ex with a Dunsparce beside it. Mega
          // Lopunny vs Mega Excadrill seed 190004, turn 9.)
          given(a.pokemon) - given(b.pokemon) ||
          spare(b.pokemon) - spare(a.pokemon),
      );
    return front ? { type: 'Retreat', player: me, benchIndex: front.index } : null;
  };
  const now = into(state);
  if (!attaching || now || state.turnFlags.energyAttached) return attaching ? null : now;
  // (Not the key attack's own Energy with another in hand.)
  const energy = hand
    .filter((id) => CARD_DB[id].supertype === 'Energy' && canAttachEnergy(state, me, id, 'active'))
    .sort((a, b) => Number(keyEnergy(plan, a)) - Number(keyEnergy(plan, b)));
  for (const cardId of energy) {
    const attach: Action = { type: 'AttachEnergy', player: me, cardId, target: 'active' };
    const paid = applyAction(state, attach);
    // (An attack it pays for is the usual rules' business.)
    if (!paid.pendingSearch && usableAttacks(paid, me).every((e) => attackOutcome(paid, me, e).prizes === 0) && into(paid))
      return attach;
  }
  return null;
}

/**
 * An attacker they Knock Out next turn makes way for a fresh one on the Bench that attacks as well this turn and
 * survives: the attack is the same, and the damaged one's Prizes are off the front (Dragapult misplay review,
 * 2026-12-24: three lost games, two with the opponent on their last Prize; then Mega Excadrill, Hydrapple Meganium,
 * Cynthia's Garchomp and Mega Lucario in the checks on every deck). Only one worth 2 Prizes or more, and a retreat of 2
 * or more is paid only for a 3-Prize one or when its Knock Out ends the game (that Energy would fall with it anyway).
 * A plan opts out with an empty `swapWhenDamaged`: N's Zoroark ex, where stepping back measured no better.
 */
function freshCopy(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  const side = state.players[me];
  const { active } = side;
  if (!active || attackerRank(plan, active.card.name) === null || plan.wall) return null;
  if (plan.swapWhenDamaged?.length === 0) return null;
  const worth = prizeValue(state, active);
  if (worth < 2) return null;
  const ends = worth >= state.players[other(me)].prizes.length;
  if (retreatCostOf(state, me, active).cost > 1 && worth < 3 && !ends) return null;
  const best = (at: GameState) =>
    usableAttacks(at, me)
      .map((entry) => ({
        outcome: attackOutcome(at, me, entry),
        damage: estimateAttackDamage(at, me, entry, 'active'),
      }))
      .sort((a, b) => compareOutcomes(b.outcome, a.outcome))[0];
  const now = best(state);
  if (!now || now.outcome.prizes >= side.prizes.length) return null;
  // What is left to hit back once this attack has Knocked Out their Active.
  const foe = state.players[other(me)];
  const falls = !!foe.active && now.damage >= remainingHp(foe.active, state);
  const reply = falls
    ? { ...state, players: { ...state.players, [other(me)]: { ...foe, active: null } } }
    : state;
  const survives = (pokemon: PokemonInPlay) =>
    threatNextTurn(reply, me, pokemon) < remainingHp(pokemon, state);
  // (With the game at stake, the estimate gets room for a boost from their hand: Premium Power Pro made Aura Jab 160, and
  // an Ogerpon ex with 140 HP left fell for the last 2 Prizes. Hydrapple Meganium game 15 of the checks on every deck.)
  const room = ends ? 30 : 0;
  if (threatNextTurn(reply, me, active) + room < remainingHp(active, state)) return null;
  for (const [benchIndex, pokemon] of side.bench.entries()) {
    if (pokemon.card.name !== active.card.name) continue;
    // (When the Knock Out of either ends the game, the one with more HP left stands.)
    const sturdier = ends && remainingHp(pokemon, state) > remainingHp(active, state);
    if (!survives(pokemon) && !sturdier) continue;
    if (retreatUnavailableReason(state, me, benchIndex) !== null) continue;
    const retreat: Action = { type: 'Retreat', player: me, benchIndex };
    const up = applyAction(state, payRetreat(state, retreat));
    const then = up === state ? undefined : best(up);
    if (!then) continue;
    // (The same Prizes are enough: more damage on a Pokemon Knocked Out either way is nothing.)
    const prizes = then.outcome.prizes - now.outcome.prizes;
    if (prizes > 0 || (prizes === 0 && (now.outcome.prizes > 0 || then.outcome.damage >= now.outcome.damage)))
      return retreat;
  }
  return null;
}

/** The plan's own rule for Wally's Compassion holds (Mega Lopunny: 150 damage or more). */
const planAllowsWally = (state: GameState, me: PlayerId, plan: DeckStrategy | null): boolean =>
  !plan?.uses?.some(
    (rule) =>
      rule.card === "Wally's Compassion" && rule.use === 'only' && !holds(state, me, plan, rule.when),
  );

/** On the way to an attacker that isn't in play yet (Chikorita before the first Meganium). */
const startsFirstLine = (
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  pokemon: PokemonInPlay,
) => {
  const { active, bench } = state.players[me];
  const goal = growsInto(plan, pokemon.card.name)?.name;
  return !!goal && ![active, ...bench].some((p) => p?.card.name === goal);
};

/** The Bench slot of the `shield` fodder, when the Active is one it should go up for. */
function fodderSlot(state: GameState, me: PlayerId, plan: DeckStrategy): number | null {
  const { active, bench } = state.players[me];
  if (!active || !plan.shield?.guard.includes(active.card.name)) return null;
  const fodder = bench.flatMap((pokemon, index) =>
    pokemon.card.name === plan.shield!.fodder && !neededLine(state, me, plan, pokemon, active)
      ? [{ index, energy: pokemon.energyCards.length }]
      : [],
  );
  // (The one with the least Energy to lose.)
  return fodder.sort((a, b) => a.energy - b.energy || a.index - b.index)[0]?.index ?? null;
}

/** Subjugating Chains from a Benched Pecharunt ex, when it can bring that Benched Pokemon in. */
function chainsAction(state: GameState, me: PlayerId, benchIndex: number): Action | null {
  const { bench } = state.players[me];
  const target = bench[benchIndex];
  if (!target || target.card.type !== 'Darkness' || target.card.name === 'Pecharunt ex')
    return null;
  const front = state.players[me].active;
  const own = front?.card.abilities?.findIndex((a) => a.name === 'Subjugating Chains') ?? -1;
  if (
    planFor(state, me)?.finderLoop &&
    own >= 0 &&
    abilityUnavailableReason(state, me, 'active', own) === null
  )
    return { type: 'UseAbility', player: me, target: 'active', abilityIndex: own };
  for (let slot = 0; slot < bench.length; slot += 1) {
    if (slot === benchIndex) continue;
    const index =
      bench[slot].card.abilities?.findIndex((a) => a.name === 'Subjugating Chains') ?? -1;
    if (index >= 0 && abilityUnavailableReason(state, me, slot, index) === null) {
      return { type: 'UseAbility', player: me, target: slot, abilityIndex: index };
    }
  }
  return null;
}

/**
 * Greedy bot. Attacking ends the turn, so it develops first (evolve, use Abilities, attach Energy,
 * bench Basics, play Trainers), then attacks with the affordable attack that does the most, otherwise passes.
 * Deterministic given the state. `chooseAction` is what plays: the greedy move, or in a live game (and in self-play with
 * the `replyLookahead` switch) a better one for a few decisions (lookahead.ts). In a live game the self-taught pilot of a
 * deck that has one goes first (pilot/lead.ts), and the look-ahead is left out.
 */
export function chooseAction(state: GameState, me: PlayerId): Action {
  const led = pilotLead(state, me);
  if (led) return led;
  return onePlanEach(() => {
    const usual = greedyAction(state, me);
    return hasPilot(state, me) ? usual : afterReply(state, me, usual);
  });
}

/**
 * The retreat that keeps the game going: the Active is worth all their remaining Prizes and falls next turn, and the
 * attack doesn't win first (`retreatLastPrizes`).
 */
function stepOut(state: GameState, me: PlayerId, action: Action): Action | null {
  const plan = planFor(state, me);
  const { active, bench } = state.players[me];
  const left = state.players[other(me)].prizes.length;
  if (!plan?.retreatLastPrizes || !active || state.phase !== 'main') return null;
  if (prizeValue(state, active) < left) return null;
  if (threatTo(state, me, active) < remainingHp(active, state)) return null;
  if (action.type === 'Attack' && applyAction(state, action).winner === me) return null;
  // The Active worth their last Prizes attacks rather than step out (it doesn't give up a 250 hit to save itself)
  if (action.type === 'Attack') return null;
  // (The one that stands up best to them, of those they can't end it with.)
  const spare = (pokemon: PokemonInPlay) =>
    remainingHp(pokemon, state) - threatTo(state, me, pokemon);
  const index = bench
    .map((pokemon, i) => ({ pokemon, i }))
    .filter(
      ({ pokemon, i }) =>
        prizeValue(state, pokemon) < left && retreatUnavailableReason(state, me, i) === null,
    )
    .sort((a, b) => spare(b.pokemon) - spare(a.pokemon))[0]?.i;
  if (index === undefined) return null;
  return payRetreat(state, { type: 'Retreat', player: me, benchIndex: index });
}

/** The bot's own questions of a card just played, answered as it would (null when it doesn't come to rest). */
function settle(state: GameState, me: PlayerId): GameState | null {
  let at = state;
  for (let i = 0; i < 12; i++) {
    if (!at.pendingChoice && !at.pendingSearch && !at.pendingConfirm && !at.pendingAttach)
      return at;
    const next = applyAction(at, pickAction(at, me));
    if (next === at) return null;
    at = next;
  }
  return null;
}

export function greedyAction(state: GameState, me: PlayerId): Action {
  const refill = porygonRecover(state, me) ?? refillPick(state, me);
  if (refill) return because('refill the Bench (porygonRecover / refillPick)', refill);
  // An Active the plan never retreats sees the turn's retreat as already made, so no move below offers one.
  const plan = planFor(state, me);
  const active = state.players[me].active;
  const frozen =
    !!active && !!plan?.noRetreat?.includes(active.card.name) && !state.turnFlags.retreated;
  // (Slowking: not a move that loses this turn's stacked Seek Inspiration, see seekLine.ts.)
  const action = keepSeekLine(
    state,
    me,
    underCap(
      state,
      me,
      pickAction(
        frozen ? { ...state, turnFlags: { ...state.turnFlags, retreated: true } } : state,
        me,
      ),
      (held) => pickAction(held, me),
    ),
  );
  const held = keepFuel(state, me, action, (kept) => pickAction(kept, me));
  if (held !== action) return because('instead: the Energy stays in hand for the Knock Out (keepFuel)', held);
  const fed = feedActive(state, me, action);
  if (fed) return because('instead: the Grass that gives the Active its attack (feedActive)', fed);
  if (action.type === 'Attack' || action.type === 'EndTurn') {
    const back = stepOut(state, me, action);
    if (back)
      return because('instead: step out, the Active is worth their last Prizes (stepOut)', back);
  }
  // Before the turn ends: an empty Bench loses to one Knock Out (not asked when the attack wins).
  if (action.type === 'Attack' || action.type === 'EndTurn') {
    const next = applyAction(state, action);
    const filling = next.winner === me ? null : refillBench(state, me);
    if (filling)
      return because('instead: an empty Bench loses to one Knock Out (refillBench)', filling);
    const down = refrainDump(
      state,
      me,
      action,
      (id) => attachTarget(state, me, id),
      (at) => settle(at, me),
    );
    if (down)
      return because('instead: play the hand down under their hand attack (refrainDump)', down);
  }
  if (action.type === 'Retreat' && !action.discardEnergy) return payRetreat(state, action);
  if (action.type === 'UseAbility' && action.target === 'active')
    return (
      because('instead: Energy on the hand attacker first (powerFirst)', powerFirst(state, me)) ??
      action
    );
  return action;
}

/**
 * Before an Ability shuffles the Active away (Run Away Draw), this turn's Energy goes onto a Benched hand attacker
 * (Alakazam) that has none, so it can be the one to come up and attack.
 */
export function powerFirst(state: GameState, me: PlayerId): Action | null {
  const plan = planFor(state, me);
  const side = state.players[me];
  if (!plan?.handAttack || state.turnFlags.energyAttached || !side.active) return null;
  if (!side.active.card.abilities?.some((ability) => ability.name === 'Run Away Draw')) return null;
  const index = side.bench.findIndex(
    (pokemon) => pokemon.card.name === plan.handAttack!.pokemon && pokemon.energyCards.length === 0,
  );
  if (index < 0) return null;
  const cardId =
    side.hand.find((id) => isBasicEnergyOfType(id, 'Psychic')) ??
    side.hand.find((id) => CARD_DB[id].name === 'Telepathic Psychic Energy');
  if (!cardId) return null;
  const attach: Action = { type: 'AttachEnergy', player: me, cardId, target: index };
  return applyAction(state, attach) === state ? null : attach;
}

/**
 * A retreat pays with Basic Energy first, Psychic before the other types (Night Stretcher and the like get it back
 * later), and keeps Special Energy on when it can.
 */
/**
 * Grand Tree evolves from the deck, so a last-stage Pokemon whose Ability needs playing from the hand (Hariyama's
 * Heave-Ho Catcher) loses it for good: the bot doesn't evolve that Basic this way, unless that makes a Knock Out.
 */
function treeWastes(state: GameState, me: PlayerId, slot: 'active' | number): boolean {
  const { active, bench } = state.players[me];
  const basic = (slot === 'active' ? active! : bench[slot]).card.name;
  const stage1 = state.players[me].deck
    .map((id) => CARD_DB[id])
    .filter((card) => card.evolvesFrom === basic);
  return (
    stage1.length > 0 &&
    stage1.every(
      (card) =>
        card.abilities?.some((a) => /from your hand to evolve/i.test(a.effect)) &&
        !BOT_CARDS.some((next) => next.evolvesFrom === card.name),
    ) &&
    !treeKnocksOut(state, me, slot, basic)
  );
}

/**
 * Whether evolving this Basic with Grand Tree makes a better Knock Out (a win, or more Prizes) than there is now. Not with the evolution in hand (that way keeps
 * the Ability).
 */
function treeKnocksOut(
  state: GameState,
  me: PlayerId,
  slot: 'active' | number,
  basic: string,
): boolean {
  const { hand, deck } = state.players[me];
  const evolves = (id: string) => CARD_DB[id].evolvesFrom === basic;
  if (hand.some(evolves)) return false;
  // As things stand once the Stadium is used and this Basic is chosen (asked at either step).
  let next = state.pendingChoice ? state : applyAction(state, { type: 'UseStadium', player: me });
  if (next.pendingChoice) {
    const pick = next.pendingChoice.options.findIndex(
      (option) => option.kind === 'pokemon' && option.slot === slot,
    );
    if (pick < 0) return false;
    next = applyAction(next, { type: 'ResolveChoice', player: me, picks: [pick] });
  }
  next = applyAction(next, { type: 'ResolveSearch', player: me, picks: [deck.findIndex(evolves)] });
  // (The Stage 2 search that follows finds nothing for a last stage.)
  if (next.pendingSearch) {
    next = applyAction(next, { type: 'ResolveSearch', player: me, picks: [] });
  }
  const before = { ...state, pendingChoice: null };
  if (next.pendingSearch) return false;
  const now = bestLine(before, me);
  const then = bestLine(next, me);
  return !!then && ((then.wins && !now?.wins) || then.prizes > (now?.prizes ?? 0));
}

/** Where the Basics Grand Tree could evolve now are. */
function treeSlots(state: GameState, me: PlayerId): ('active' | number)[] {
  const { active, bench, deck } = state.players[me];
  return [active, ...bench].flatMap((p, index) =>
    p &&
    p.evolvedFrom.length === 0 &&
    p.turnPlayed < state.turnNumber &&
    deck.some((id) => CARD_DB[id].evolvesFrom === p.card.name)
      ? [index === 0 ? ('active' as const) : index - 1]
      : [],
  );
}

/** Whether some Basic in play is worth Grand Tree. */
const treeWorthIt = (state: GameState, me: PlayerId): boolean =>
  treeSlots(state, me).some((slot) => !treeWastes(state, me, slot));

/** Grand Tree ahead of the Knock Out already there, when evolving first makes a better one. */
function treeFirst(state: GameState, me: PlayerId): Action | null {
  if (stadiumEffectName(state) !== 'Grand Tree') return null;
  if (stadiumEffectUnavailableReason(state, me) !== null) return null;
  const { active, bench } = state.players[me];
  const better = treeSlots(state, me).some((slot) =>
    treeKnocksOut(state, me, slot, (slot === 'active' ? active! : bench[slot]).card.name),
  );
  return better ? { type: 'UseStadium', player: me } : null;
}

/** Stadium effects the bot never uses: they lose cards (Prism Tower, Mystery Garden), end the turn (Lumiose City) or move the Active (Surfing Beach). */
const BOT_SKIPS_STADIUM = new Set([
  'Academy at Night',
  'Prism Tower',
  'Mystery Garden',
  'Lumiose City',
  'Surfing Beach',
]);

/** An Energy the plan's key attack needs (none without a key attack). */
const isKeyEnergy = (plan: DeckStrategy | null, cardId: string): boolean =>
  !!plan?.keyAttack && keyEnergy(plan, cardId);

/** Whether the plan reserves this Energy for that Pokemon. */
const keptFor = (plan: DeckStrategy | null, cardId: string, pokemonId: string): boolean =>
  reservations(plan).some(
    (rule) => matches(plan!, rule.card!, cardId) && matches(plan!, rule.to, pokemonId),
  );

/**
 * Whether the plan still holds this Energy back in hand for whom it names: not once one of them in play has the
 * `upTo` it asks for (the board wants one Munkidori, and it has its Darkness). Game dg-s0-exc 9, turn 14: an Active
 * Munkidori with one Darkness ended the turn with a second in hand, a Colorless short of Mind Bend.
 */
const reservedInHand = (
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  cardId: string,
): boolean =>
  reservations(plan).some((rule) => {
    if (!matches(plan!, rule.card!, cardId)) return false;
    const { active, bench } = state.players[me];
    const filled = [active, ...bench].some(
      (p) =>
        !!p &&
        rule.upTo !== undefined &&
        matches(plan!, rule.to, p.card.id) &&
        p.energyCards.filter((id) => matches(plan!, rule.card!, id)).length >= rule.upTo,
    );
    return !filled;
  });

export function payRetreat(state: GameState, action: Action & { type: 'Retreat' }): Action {
  const active = state.players[action.player].active;
  if (!active) return action;
  const cost = retreatCostOf(state, action.player, active).cost;
  if (cost <= 0) return action;
  // (An Energy the deck's key attack needs goes last: a Fire or Psychic paid is a Phantom Dive short.)
  const plan = planFor(state, action.player);
  // One the plan keeps on this Pokemon (Darkness on Munkidori, for Adrena-Brain) goes after any other, but only as many
  // as it asks for: a Psychic paid with two Darkness on it (Dragapult vs Mega Excadrill seed 52000, turn 9).
  const keeps = new Set<number>();
  for (const rule of reservations(plan)) {
    if (!matches(plan!, rule.to, active.card.id)) continue;
    active.energyCards
      .map((id, index) => ({ id, index }))
      .filter(({ id }) => matches(plan!, rule.card!, id))
      .slice(0, rule.upTo ?? active.energyCards.length)
      .forEach(({ index }) => keeps.add(index));
  }
  const rank = (index: number) => {
    const cardId = active.energyCards[index];
    if (keeps.has(index)) return 6;
    const key = isKeyEnergy(plan, cardId) ? 3 : 0;
    if (!isBasicEnergy(cardId)) return key + 2;
    return key + (isBasicEnergyOfType(cardId, 'Psychic') ? 0 : 1);
  };
  const order = active.energyCards
    .map((_, index) => index)
    .sort((a, b) => rank(a) - rank(b) || a - b);
  const chosen: number[] = [];
  let total = 0;
  for (const index of order) {
    if (total >= cost) break;
    chosen.push(index);
    total += energyFrom(state, active, active.energyCards[index]).length;
  }
  if (!paysEnergyCost(state, active, chosen, cost)) return action;
  return { ...action, discardEnergy: chosen };
}

/** A free play that may turn the turn into a Knock Out: an Ability, or a search Item that costs nothing. */
const freeFirst = (state: GameState, me: PlayerId, plan: DeckStrategy | null): boolean =>
  nextAbility(state, me, plan, { gated: false }) !== null ||
  trainerOrder(state, me, plan, false).some(
    (id) => CARD_DB[id].subtypes?.includes('Item') && !(CARD_DB[id].name in DISCARD_COST),
  );

/** How either side answers on a copy: promotions and questions, for `tryPlays.ts`. */
const answered =
  (me: PlayerId) =>
  (state: GameState): Action | null =>
    quiet(() => {
      const who = actingPlayer(state) ?? other(me);
      if (state.phase === 'promotion') return choosePromotion(state, who);
      if (!state.pendingChoice && !state.pendingSearch && !state.pendingAttach && !state.pendingConfirm)
        return null;
      return pickAction(state, who);
    });

function pickAction(state: GameState, me: PlayerId): Action {
  if (state.pendingSearch || state.pendingChoice || state.pendingAttach || state.pendingConfirm) {
    return (
      because('confirm', chooseConfirmAction(state, me)) ??
      chooseSearchAction(state, me) ??
      because(
        `choice ${state.pendingChoice?.handler ?? ''} (${state.pendingChoice?.source ?? ''})`,
        chooseChoiceAction(state, me),
      ) ??
      because('held attachment', chooseAttachAction(state, me)) ?? { type: 'EndTurn', player: me }
    );
  }
  if (state.phase === 'promotion') {
    // Only the players with a pending choice can act; anyone else just waits (a rejected no-op).
    return choosePromotion(state, me) ?? { type: 'EndTurn', player: me };
  }
  if (isWallDeck(state, me)) return wallStep(state, me);
  if (isSneakDeck(state, me)) return sneakStep(state, me);
  // A copy target on top of the deck: Seek Inspiration before anything draws or shuffles it away (see seek.ts).
  const stacked = seekStacked(state, me);
  if (stacked) return because('Seek copy target stacked on top (seekStacked)', stacked);

  const player = state.players[me];
  const active = player.active;

  const plan = planFor(state, me);
  // Next turn's copy target is stacked under the card drawn next turn: nothing draws or shuffles it away.
  if (stackGuard(state, me))
    return because('copy target stacked: attack now (stackGuard)', finalAttack(state, me, plan));

  const tried = tryForPrizes(state, me, answered(me));
  if (tried) return because('takes more Prizes when tried out (tryForPrizes)', tried);

  // Mega Venusaur ex moves the Energy to the turn's attacker before anything reads the board (see solar.ts).
  const solar = solarStep(state, me);
  if (solar) return because('Solar Transfer to the attacker (solarStep)', solar);
  const celebi = celebiStep(state, me);
  if (celebi && !(plan?.searcher?.afterFreePlays && freeFirst(state, me, plan)))
    return because('Celebi step (celebiStep)', celebi);

  const dawn = bestLine(state, me)?.wins ? null : dawnUnderForest(state, me);
  if (dawn)
    return because('Dawn for a line that evolves at once (dawnUnderForest)', {
      type: 'UseTrainer',
      player: me,
      cardId: dawn,
    } as Action);

  const finder = finderStep(state, me, plan, () => handToGo(state, me, plan));
  if (finder) return finder;

  const finish = porygonFinish(state, me);
  if (finish) return because('Porygon finish (porygonFinish)', finish);

  const hopeful = winningDraw(state, me);
  if (hopeful) return because('Giovanni, and the Factory may draw the win (winningDraw)', hopeful);

  const krow = krowFinish(state, me);
  if (krow) return because('Honchkrow by Petrel and Poke Pad (krowFinish)', krow);

  const stick = arianaPlanned(state, me, plan) ? null : rotoStickFirst(state, me);
  if (stick) return because('Roto-Stick first (rotoStickFirst)', stick);

  // (Between as many Prizes, it Knocks Out the Active in front and saves the Meowth ex that would fetch Boss's Orders:
  // the ready Zoroark ex stayed in play for a Benched Meowth ex. Basic Box vs N Zoroark seed 91001, turn 8.)
  const lineWorth = () => {
    const line = bestLine(state, me);
    return line ? line.prizes - (line.source === 'meowth' && !line.wins ? 0.5 : 0) : 0;
  };
  const leaves = vernierPlay(state, me, plan, lineWorth);
  if (leaves) return because('Vernier play (vernierPlay)', leaves);

  const tree = treeFirst(state, me);
  if (tree) return because('Grand Tree first (treeFirst)', tree);

  // The best Knock Out of the turn, before anything is spent or discarded that it needs.
  const drawing = plan ? drawThenSwitch(state, me, plan) : null;
  if (drawing) return because('draw, then switch for the Knock Out (drawThenSwitch)', drawing);
  // Slowking: a stacked Seek Inspiration that takes more Prizes than the Knock Out line goes ahead of it.
  const linePrizes = bestLine(state, me)?.prizes ?? 0;
  const over = stackOverLine(state, me, linePrizes);
  if (over && over !== true)
    return because('stacked Seek beats the Knock Out line (stackOverLine)', over);
  const fetching = over ? stackFetch(state, me) : null;
  if (fetching) return because("the stack's Secret Box or Ultra Ball while the hand pays (stackFetch)", fetching);
  const surfing = over ? null : surferPrep(state, me, linePrizes);
  if (surfing) return because('Surfer prep (surferPrep)', surfing);
  const seekUp = over ? null : seekPivot(state, me, linePrizes);
  if (seekUp) return because('Benched Slowking up to Seek into the stack (seekPivot)', seekUp);
  // The Slowking that Seeks into this turn's stack, fetched ahead of a smaller Knock Out line and the turn's retreat
  // (game 195 of slk-hon-b: Eon Blade for 1 Prize, Kyurem one Ultra Ball and Ciphermaniac's away).
  const kingFirst = over ? null : kingNow(state, me, linePrizes);
  if (kingFirst) return because('Slowking fetched to Seek this turn, ahead of the line (kingNow)', kingFirst);
  // An evolution that adds a tutor (a Benched Grookey into Thwackey) goes before one is used, so the lookahead sees them
  // all (Mega Lucario game 7 turn 10: three Grooves, one at a time, took Thwackey, Thwackey, Air Balloon; Seaking and
  // Festival Grounds Knock Out the Mega Lucario ex).
  const another = over || !plan ? null : tutorEvolution(state, me, plan);
  if (another) return because('evolve to add a tutor (tutorEvolution)', another);
  // A tutor (Boom Boom Groove) whose finds make a better Knock Out goes first (see tutorLine.ts).
  const tutor = over ? null : tutorStep(state, me);
  if (tutor) return because('tutor finds a better Knock Out (tutorStep)', tutor);
  // Multi-turn prize mapping: a faster way to the win than the Knock Out line, by a gust or on the Active.
  const routed = over ? null : routeChoice(state, me);
  const boss =
    routed?.gust != null ? player.hand.find((id) => CARD_DB[id].name === "Boss's Orders") : null;
  if (boss)
    return because('gust for the faster route to the win (routeChoice)', {
      type: 'UseTrainer',
      player: me,
      cardId: boss,
    } as Action);
  const toKnockOut = over || routed ? null : lineMove(state, me);
  if (toKnockOut) {
    const ariana =
      toKnockOut.type === 'UseTrainer' && waitsForAriana(toKnockOut.cardId)
        ? arianaPlanned(state, me, plan)
        : null;
    if (ariana)
      return because('Ariana before the Knock Out line', {
        type: 'UseTrainer',
        player: me,
        cardId: ariana,
      } as Action);
    // Draw first: a free draw Ability (Trade) before an Item search in the line sees the card it would find.
    if (
      toKnockOut.type === 'UseTrainer' &&
      CARD_DB[toKnockOut.cardId].subtypes?.includes('Item') &&
      purposesOf(toKnockOut.cardId).includes('search')
    ) {
      const draw = nextAbility(state, me, plan, { gated: false });
      if (draw?.type === 'UseAbility') {
        const at = draw.target === 'active' ? player.active : player.bench[draw.target];
        if (at && abilityKind(at.card.abilities![draw.abilityIndex]) === 'draw')
          return because("draw Ability before the line's search", draw);
      }
    }
    // Nor is a gust that doesn't win chosen before the Teal Dances are done: each adds an Energy and a card, and may reach a dearer
    // target (Boss's Orders took an Abra with a Benched Fezandipiti ex one dance and an attachment away: Mega Venusaur vs
    // Alakazam Dudunsparce seed 170001, turn 6).
    if (toKnockOut.type === 'UseTrainer' && CARD_DB[toKnockOut.cardId].name === "Boss's Orders") {
      const dance = nextAbility(state, me, plan, { gated: false });
      const now = bestLine(state, me);
      if (dance?.type === 'UseAbility' && now && !now.wins && isTealDance(state, me, dance)) {
        const after = bestLine(applyAction(state, dance), me);
        if (after && after.prizes >= now.prizes) return because('Teal Dance before the gust is chosen', dance);
      }
    }
    const ground = stadiumBeforeBench(state, me, toKnockOut);
    if (ground) return because("the line's Stadium before a Basic goes into Risky Ruins", ground);
    const early = abilityBefore(state, me, plan, toKnockOut);
    if (early) return early;
    const free = plan && spendsBoost(toKnockOut) ? freeBeforeBoost(state, me, plan) : null;
    if (free) return because('a free find or evolution before the boost (freeBeforeBoost)', free);
    const charge = chargeFirst(state, me, toKnockOut);
    if (charge) return charge;
    const swap = coinPivot(state, me);
    if (swap) return because('Coin Bonus from two Actives (coinPivot)', swap);
    return because('Knock Out line (lineMove)', beforeLeaving(state, me, toKnockOut));
  }
  const hit = over || routed ? null : hitLine(state, me);
  if (hit) {
    // (What the draw finds may be a Knock Out.)
    const draw = nextAbility(state, me, plan, { gated: false });
    const from =
      draw?.type === 'UseAbility' &&
      (draw.target === 'active' ? player.active : player.bench[draw.target]);
    // (Not a Teal Dance with the Grass that pays the hit's retreat: Mega Excadrill game 60, turn 7 of seed 5000, passed
    // with a Chikorita in front of two charged Ogerpon ex. Nor, once the turn's Supporter is spent on it, with the one
    // Crispin fetched for Kangaskhan's third Energy: Basic Box vs Mega Excadrill seed 91001, turn 4.)
    const leavesGrass =
      plan?.grassEngine || (plan?.switchForKnockOut && state.turnFlags.supporterPlayed);
    const breaks = (move: Action) => {
      const next = applyAction(state, move);
      return !bestLine(next, me) && !hitLine(next, me);
    };
    // The Basics in hand the plan benches anyway come down before the line spends an Ultra Ball or a Meowth ex: they may
    // bring a cheaper line (Teal Dance's Grass and an Energy Switch: Basic Box vs Mega Lucario game 7 of the checks,
    // turn 4) or a Knock Out (a Clefairy ex, vs Dragapult seed 91002, turn 9).
    const spends =
      (hit[0].type === 'UseTrainer' && CARD_DB[hit[0].cardId].name === 'Ultra Ball') ||
      (hit[0].type === 'PlayBasicToBench' && CARD_DB[hit[0].cardId].name === 'Meowth ex');
    const basic = spends ? basicToBench(state, me) : undefined;
    if (basic && CARD_DB[basic].name !== 'Meowth ex') {
      const bench: Action = { type: 'PlayBasicToBench', player: me, cardId: basic };
      if (!breaks(bench)) return because('bench a Basic before the big hit', bench);
    }
    // Flip the Script before the line spends the turn's Energy: it drew the Crispin that made a Knock Out for 3 Prizes with the
    // Energy just put on Talonflame ex (Mega Rayquaza vs Mega Lucario seed 140000, turn 11).
    const flips = basicToBench(state, me);
    if (flips && CARD_DB[flips].name === 'Fezandipiti ex' && abilityNeeded(state, me, plan!, 'Fezandipiti ex')) {
      const bench: Action = { type: 'PlayBasicToBench', player: me, cardId: flips };
      if (!breaks(bench)) return because('Fezandipiti ex before the big hit', bench);
    }
    if (
      draw &&
      from &&
      abilityKind(from.card.abilities![draw.abilityIndex]) === 'draw' &&
      !(leavesGrass && breaks(draw))
    )
      return because('draw Ability before the big hit', draw);
    const early = abilityBefore(state, me, plan, hit[0]);
    if (early) return early;
    const charge = chargeFirst(state, me, hit[0]);
    if (charge) return charge;
    return because('big hit (hitLine)', beforeLeaving(state, me, hit[0]));
  }
  const set = knockOutNow(state, me); // set up for one: don't move or heal it away

  // An Active that would fall after its Knock Out is healed first, when it takes the same Prizes all the same.
  const kept = set ? wallyKeepsKnockOut(state, me) : null;
  // (Below the damage the plan asks for only where the owner allows it, and only when the heal saves the Active.)
  const belowRule = () => !!plan?.healsToKeepAttacker && healedOutlives(state, me);
  if (kept !== null && (planAllowsWally(state, me, plan) || belowRule()))
    return because('heal, then the same Knock Out (wallyKeepsKnockOut)', {
      type: 'UseTrainer',
      player: me,
      cardId: kept,
    } as Action);

  // Ultra Ball or Cyrano, before one or the turn's Energy spends what the attack needs (see searchReach.ts).
  const ask = (cardId: string, from = state) => {
    const asked = applyAction(from, { type: 'UseTrainer', player: me, cardId });
    const paid = asked.pendingChoice ? quiet(() => chooseChoiceAction(asked, me)) : null;
    return paid ? applyAction(asked, paid) : asked;
  };
  const reaching = set || over ? null : searchReaches(state, me, ask, (at) => usualPicks(at, me));
  if (reaching) {
    // (A free draw first: Ultra Ball discarded a Cyrano and a Mega Kangaskhan ex before Run Errand. Mega Rayquaza vs Mega
    // Lucario, check game 0, turn 3.)
    const draw = nextAbility(state, me, plan, { gated: false });
    const from = draw?.type === 'UseAbility' && (draw.target === 'active' ? player.active : player.bench[draw.target]);
    if (draw && from && abilityKind(from.card.abilities![draw.abilityIndex]) === 'draw')
      return because('draw Ability before the search that attacks', draw);
    return because('its find attacks this turn (searchReaches)', {
      type: 'UseTrainer',
      player: me,
      cardId: reaching,
    } as Action);
  }

  // No Knock Out, but a main attacker can hit this turn while the Active can't (see strike.ts).
  const strike = plan && !set && over !== true ? strikeStep(state, me, plan) : null;
  const beforeStrike = strike && abilityBefore(state, me, plan, strike);
  if (beforeStrike) return beforeStrike;
  if (strike)
    return because('an attacker for this turn (strikeStep)', beforeLeaving(state, me, strike));

  // A hand attacker Candied on the Bench comes up for its Knock Out (see handAttack.ts).
  const aside = set ? null : stepAside(state, me, plan);
  if (aside) return because('hand attacker steps up (stepAside)', aside);

  // Abilities that work from the hand (they are free, like the ones in play).
  for (const cardId of player.hand) {
    if (
      handAbilityName(cardId) &&
      handAbilityUnavailableReason(state, me, cardId) === null &&
      (!plan ||
        (mayBench(state, me, plan, CARD_DB[cardId]) && !heldBack(state, me, plan, CARD_DB[cardId])))
    ) {
      return because('Ability from the hand', {
        type: 'UseAbilityFromHand',
        player: me,
        cardId,
      } as Action);
    }
  }

  const safer = plan && !set ? evolveToSurvive(state, me, plan) : null;
  if (safer) return because('evolves to live through their attack (evolveToSurvive)', safer);

  // Evolve anything that can evolve (Active first, then the Bench).
  const targets: ('active' | number)[] = ['active', ...player.bench.map((_, index) => index)];
  for (const cardId of evolutionOrder(state, me)) {
    for (const target of benchFirst(
      state,
      me,
      plan,
      cardId,
      keyTargetOrder(
        state,
        me,
        plan,
        cardId,
        evolveTargets(state, me, cardId, targets, arianaPlanned(state, me, plan) !== null),
      ),
    )) {
      if (
        canEvolve(state, me, cardId, target) &&
        (!plan || mayEvolve(state, me, plan, cardId, target)) &&
        // (The last Snorunt for a Mega Froslass ex isn't spent on a Froslass, see strike.ts.)
        !(plan && spendsAttacker(state, me, plan, cardId, target)) &&
        maySpend(state, me, plan, cardId)
      ) {
        const evolve: Action = { type: 'Evolve', player: me, cardId, target };
        // An Active set up for a Knock Out isn't evolved out of it (a Zorua Chained in with Binding Mochi becomes
        // a Zoroark ex that can't attack yet)
        // (Mega Venusaur ex takes the Knock Out with the Bench's Grass: `solarKnocksOut`.)
        if (target === 'active' && set) {
          const next = applyAction(state, evolve);
          if (!knockOutNow(next, me) && !solarKnocksOut(next, me)) continue;
        }
        if (target === 'active' && handsOverByEvolving(state, me, evolve)) continue;
        // Its Ability first, which the evolution doesn't have: Metang into Metagross ahead of its Metal Maker left Maximum
        // Drilling at 200 on a Mega Starmie ex that fell to 330 (Mega Excadrill vs Starmie Froslass seed 210005, turn 6).
        // It waits for the turn's searches as always, unless the hand is about to be shuffled away.
        const lost = abilityLostByEvolving(state, me, plan, target);
        if (lost && (shuffleToCome(state, me, plan) || handToGo(state, me, plan))) return because('its Ability before it evolves', lost);
        if (lost) continue;
        return because('evolve (evolutionOrder)', evolve);
      }
    }
  }

  // A Benched attacker that hits harder moved up this turn (Gale Thrust) comes up, before a draw spends the Active.
  const pivot = plan ? pivotStep(state, me, plan) : null;
  // A damaged Mega about to be brought back up is healed on the Bench first: its one Energy goes back on.
  if (pivot?.type === 'UseAbility' && !state.turnFlags.energyAttached) {
    const saved = savedByHealing(state, me, { benchOnly: true });
    const waiting = typeof saved === 'number' ? state.players[me].bench[saved] : null;
    const heal = waiting && waiting.energyCards.length <= 1 ? forWally(state, me) : null;
    if (heal) return because('heal the Benched Mega before it comes up (forWally)', heal);
  }
  // (The Tool that makes that retreat cheaper first: Mega Lopunny ex paid its only Mist Energy with the Air Balloon in
  // hand, and got it on the Bench. Mega Lopunny game 5 of the checks on every deck, turn 4.)
  if (pivot?.type === 'Retreat') {
    const tool = toolToAttach(state, me, plan!);
    const cost = (view: GameState) => retreatCostOf(view, me, view.players[me].active!).cost;
    if (
      tool?.type === 'AttachTool' &&
      tool.target === 'active' &&
      cost(applyAction(state, tool)) < cost(state)
    )
      return because('the Tool that frees the pivot (toolToAttach)', tool);
  }
  // Run Away Draw as the pivot waits for the Supporter that would shuffle its 3 cards away: the attacker gets the Energy it
  // needs on the Bench, the Supporter is played, then the draw brings it up (Mega Lucario seed 190002, turn 9).
  // (Not with a gust in hand: the attacker may Knock Out a Benched Pokemon with it, once it is up.)
  const gusts = state.players[me].hand.some(
    (id) => purposesOf(id).includes('gust') && canPlayTrainer(state, me, id),
  );
  const pivotWaits = pivot?.type === 'UseAbility' && !gusts && handToGo(state, me, plan);
  const needs = pivotWaits ? pivotNeeds(state, me, plan!) : null;
  if (needs && needs !== 'nothing')
    return because('the Energy of the pivot, before the hand is shuffled (pivotNeeds)', needs);
  if (pivot && !needs)
    return because('pivot to a harder hitter (pivotStep)', beforeLeaving(state, me, pivot));
  const pivotAttach = plan ? pivotEnergy(state, me, plan) : null;
  if (pivotAttach) return because('the Energy the pivot counted on (pivotEnergy)', pivotAttach);

  // Use any Ability that is available (they are free: using one does not end the turn). A draw waits for
  // the searches still to play; the one before the attack leaves that out.
  const surf = surferBeforeErrand(state, me);
  if (surf) return because('Surfer while the hand is small, then Run Errand (surferBeforeErrand)', surf);
  // (Not with the draw about to be shuffled away.)
  const toOther = shuffleToCome(state, me, plan) || handToGo(state, me, plan) ? null : coinPivot(state, me);
  if (toOther) return because('Coin Bonus from two Actives (coinPivot)', toOther);
  const ability = nextAbility(state, me, plan);
  // A board piece goes down before Trade draws: the Knock Out lines its discard is judged by then see it there
  // (zry-s0 game 15, turn 4: N's Zekrom still in hand, so no line, and Trade threw away the Energy's Janine).
  const piece =
    ability?.type === 'UseAbility' && isTrade(state, me, ability)
      ? pieceToBench(state, me)
      : pivotToBench(state, me, plan, ability);
  if (piece)
    return because('a Basic before the draw (pieceToBench, pivotToBench)', {
      type: 'PlayBasicToBench',
      player: me,
      cardId: piece,
    } as Action);
  // Crispin goes before Adrena-Brain when it brings Phantom Dive: the counters are placed knowing its 6 on the Bench (N's
  // Zorua fell to 6 + 1 for a second Prize, N Zoroark seed 52002, turns 5, 7 and 9).
  if (plan && ability?.type === 'UseAbility' && keyAttackOverGust(state, me, plan)) {
    const user = ability.target === 'active' ? active : player.bench[ability.target as number];
    const accelerator = player.hand.find(
      (id) =>
        plan.keyAttack?.accelerators?.includes(CARD_DB[id].name) &&
        supporterAttacks(state, me, plan, id) &&
        maySpend(state, me, plan, id),
    );
    const moves = user?.card.abilities?.[ability.abilityIndex];
    if (moves && COUNTER_MOVER.test(moves.effect) && accelerator)
      return because('the key attack before its counters are placed (keyAttackOverGust)', {
        type: 'UseTrainer',
        player: me,
        cardId: accelerator,
      } as Action);
  }
  const fed = grassToActive(state, me, plan, ability);
  if (fed) return because("the Active's attack before an Ability takes the Grass (grassToActive)", fed);
  if (ability) return because('Ability (nextAbility)', ability);

  // The Stadium's effect, when there is one the bot can use (Community Center after a Supporter).
  // (Not Academy at Night: putting a card back is only worth it with a plan for the top of the deck.)
  // (Nor the ones that cost cards or the turn, or move the Active Pokémon about: see BOT_SKIPS_STADIUM.)
  if (
    stadiumEffectName(state) &&
    !BOT_SKIPS_STADIUM.has(stadiumEffectName(state)!) &&
    (stadiumEffectName(state) !== 'Grand Tree' || treeWorthIt(state, me)) &&
    stadiumEffectUnavailableReason(state, me) === null &&
    !drainsDeck(state, me, { type: 'UseStadium', player: me })
  ) {
    return because('Stadium effect', { type: 'UseStadium', player: me } as Action);
  }

  const heal = !set ? forWally(state, me) : null;
  if (heal) return because('heal (forWally)', heal);

  const tool = plan ? toolToAttach(state, me, plan) : null;
  if (tool && tool.type === 'AttachTool' && maySpend(state, me, plan, tool.cardId))
    return because('Tool (toolToAttach)', tool);

  // The turn's one manual attachment is kept for last, like the Supporter, so every other option is seen
  // first. It goes early only when something depends on it: a Knock Out being set up, a retreat that needs it
  // paid for, or a Supporter about to shuffle it away with the rest of the hand.
  // The hand is hoarded for a hand attack (see handAttack.ts), except for the Energy the Active can't attack without.
  // Which branch chose the attachment, for the move's note (see why.ts): set by the branch, read where it is made.
  let attachRule = '';
  const RULED = 'plan attach rule (energyByRule)';
  const tagged = (rule: string, action: Action | null): Action | null => {
    attachRule = rule;
    return action;
  };
  const chosenAttachment = (more: 'turn' | 'none'): Action | null => {
    const stand = plan ? lastStand(state, me, plan, true) : null;
    if (stand) return tagged('pays the retreat that saves the game (lastStand)', stand);
    // Digging for a Powerful Hand Knock Out: Enriching Energy draws 4.
    const dig = digAttachment(state, me, plan, more);
    if (dig) return tagged('Enriching Energy dig (digAttachment)', dig);
    // Mist Energy onto a Benched Pokemon Phantom Dive could Knock Out, unless the Active needs this Energy to attack.
    const guard = active && hasEnergyToAttack(state, active) ? mistGuard(state, me, plan) : null;
    if (guard) return tagged('Mist Energy guard (mistGuard)', guard);
    const mirror = mirrorMist(state, me, plan);
    if (mirror) return tagged('Mist Energy in the mirror (mirrorMist)', mirror);
    let found = attachmentFor(state);
    // Ignition Energy is gone at the end of the turn: only for the attack made now. Another Energy may still go on.
    if (
      found?.type === 'AttachEnergy' &&
      CARD_DB[found.cardId].name === IGNITION &&
      !ignitionPays(state, me, plan, found)
    ) {
      const hand = player.hand.filter((id) => CARD_DB[id].name !== IGNITION);
      found = attachmentFor({
        ...state,
        players: { ...state.players, [me]: { ...player, hand } },
      });
    }
    // A Benched one takes it when no other Energy has a use.
    if (!found) {
      const benched = mirrorMist(state, me, plan, true);
      if (benched) return tagged('Mist Energy in the mirror (mirrorMist)', benched);
    }
    if (!found || found.type !== 'AttachEnergy' || !active) return found;
    const needed = found.target === 'active' && !hasEnergyToAttack(state, active);
    return maySpend(state, me, plan, found.cardId, needed) ? found : null;
  };
  const attachmentFor = (state: GameState): Action | null => {
    const player = state.players[me];
    if (!active || state.turnFlags.energyAttached) return null;
    // The turn's Energy pays the retreat when it is the last one needed, so a set-up attacker can come up.
    // (Not an Energy the key attack needs while another will do: Fire or Psychic is a Phantom Dive short.)
    const toRetreat = lastingFirst(player.hand)
      .filter((id) => CARD_DB[id].supertype === 'Energy')
      .sort((a, b) => Number(isKeyEnergy(plan, a)) - Number(isKeyEnergy(plan, b)))[0];
    // (Nor when Subjugating Chains brings it up for free.)
    if (toRetreat && !pushComing(state, me) && retreatEnergyWanted(state, me, plan) === 1) {
      return tagged('last Energy for the retreat', {
        type: 'AttachEnergy',
        player: me,
        cardId: toRetreat,
        target: 'active',
      } as Action);
    }
    // One short of the retreat to the drawer, with nothing to attack with: the Energy pays it.
    if (
      toRetreat &&
      plan?.drawerPays &&
      retreatCostOf(state, me, active).cost - energyOn(state, active).length === 1 &&
      drawerSlot(state, me, plan, true) !== null
    ) {
      return tagged('pays the retreat to the drawer', {
        type: 'AttachEnergy',
        player: me,
        cardId: toRetreat,
        target: 'active',
      } as Action);
    }
    // (Nor when Chains brings the attacker up: Tatsugiri got the Energy Munkidori could use, Mega Sharpedo vs Mega Lucario
    // seed 130004, turn 7. An Active Munkidori still gets it: it turns Adrena-Brain on.)
    const mayWait = !active.card.abilities?.some((entry) => COUNTER_MOVER.test(entry.effect));
    const toLeave =
      plan && !(mayWait && pushComing(state, me)) ? stuckActiveEnergy(state, me, plan) : null;
    if (toLeave) {
      return tagged('pays the way out for a ready attacker', {
        type: 'AttachEnergy',
        player: me,
        cardId: toLeave,
        target: 'active',
      } as Action);
    }
    const deceit = deceitEnergy(state, me);
    if (deceit) return tagged('Energy for Deceit, no Supporter in hand (deceitEnergy)', deceit);
    const feathers = feathersEnergy(state, me);
    if (feathers) return tagged('Energy for Rocket Feathers before Ariana draws (feathersEnergy)', feathers);
    const safe = benchedEnergy(state, me);
    if (safe) return tagged('Energy to the Bench, safe (benchedEnergy)', safe);
    const toAttacker = plan
      ? attackerEnergy(state, me, plan, (cardId) => knockOutWith(state, me, cardId))
      : null;
    // An attachment that gives the Active a stronger attack this turn (Phantom Dive over Jet Headbutt) comes
    // before the Energy the plan reserves for an Ability (Darkness for Munkidori).
    if (
      toAttacker &&
      toAttacker.target === 'active' &&
      strongerAttack(state, me, toAttacker.cardId) &&
      !stackBeatsAttach(state, me, toAttacker.cardId)
    ) {
      return tagged('a stronger attack now', {
        type: 'AttachEnergy',
        player: me,
        ...toAttacker,
      } as Action);
    }
    const mover = plan ? moverEnergy(state, me, plan) : null;
    if (mover) return tagged('turns on an Ability that Knocks Out (moverEnergy)', mover);
    const byRule = plan ? energyByRule(state, me, plan) : null;
    if (byRule) return tagged(RULED, byRule);
    if (toAttacker)
      return tagged('to an attacker (attackerEnergy)', {
        type: 'AttachEnergy',
        player: me,
        ...toAttacker,
      } as Action);
    if (plan?.manualAttach)
      return tagged('plan manualAttach', spareAttachment(state, me, plan.manualAttach));
    // (An Energy the plan reserves for a Pokemon's Ability, like Darkness for Munkidori, isn't thrown on the Active.)
    // (Nor, for a deck with a key attack, an Energy that attack needs onto a Pokemon that isn't one of its
    // attackers: Fire on Budew is a Fire short for Phantom Dive. It waits in hand.)
    if (!plan) {
      const plain = plainAttachment(
        state,
        me,
        player.hand.filter((id) => CARD_DB[id].supertype === 'Energy'),
      );
      if (plain)
        return tagged('to who it helps (plainAttachment)', {
          type: 'AttachEnergy',
          player: me,
          ...plain,
        } as Action);
    }
    const spareCards = player.hand.filter(
      (id) =>
        CARD_DB[id].supertype === 'Energy' &&
        !(plan?.handAttack && drawsAttached(id)) &&
        !reservedInHand(state, me, plan, id) &&
        !(plan?.keyAttack && keyEnergy(plan, id) && !energyGoal(state, plan, active)) &&
        !(plan && offType(state, plan, active, id)) &&
        !(plan && keyEnergy(plan, id) && wastedOnActive(state, me, plan, id)),
    );
    // One the Active has a use for before one it hasn't.
    const energyCard =
      spareCards.find((id) => !idleEnergy(state, me, 'active', id)) ?? spareCards[0];
    if (energyCard && hasEnergyToAttack(state, active)) {
      // The Active can already attack: the Energy goes to a Benched Pokemon it finishes an attack for.
      const slot = player.bench.findIndex(
        (p) =>
          !hasEnergyToAttack(state, p) &&
          hasEnergyToAttack(state, { ...p, energyCards: [...p.energyCards, energyCard] }),
      );
      if (slot >= 0)
        return tagged('finishes a Benched attack', {
          type: 'AttachEnergy',
          player: me,
          cardId: energyCard,
          target: slot,
        } as Action);
    }
    // (Nor onto a hand attacker's line that has what it needs: the card is worth more in hand. See `idleOnLine`.)
    const idle = (target: 'active' | number) =>
      !!energyCard &&
      (idleOnLine(state, me, plan, {
        type: 'AttachEnergy',
        player: me,
        cardId: energyCard,
        target,
      }) ||
        // (Nor where it does nothing: a second Fire on a Dragapult ex. See idleEnergy.ts.)
        idleEnergy(state, me, target, energyCard));
    // Not onto an Active that isn't one of the plan's attackers while one waits on the Bench.
    if (energyCard && plan && attackerRank(plan, active.card.name) === null) {
      const slot = player.bench
        .map((p, index) => ({ index, rank: attackerRank(plan, p.card.name) }))
        .filter((entry) => entry.rank !== null && !idle(entry.index))
        .sort((a, b) => a.rank! - b.rank!)[0]?.index;
      if (slot !== undefined) {
        return tagged('to a Benched attacker', {
          type: 'AttachEnergy',
          player: me,
          cardId: energyCard,
          target: slot,
        } as Action);
      }
    }
    return tagged(
      'to the Active',
      energyCard && !idle('active')
        ? { type: 'AttachEnergy', player: me, cardId: energyCard, target: 'active' }
        : null,
    );
  };
  const swap = plan && state.turnNumber !== 1 ? wantedSwap(state, me, plan) : null;
  const spendable = trainerOrder(state, me, plan, set).filter(
    (id) => maySpend(state, me, plan, id) && !heldForStack(state, me, id),
  );
  const next = spendable[0];
  const attachNow =
    set ||
    (swap !== null && retreatUnavailableReason(state, me, swap) !== null) ||
    (!!next &&
      purposesOf(next).includes('shuffleDraw') &&
      !(plan && attachAfterDraw(state, me, plan))) ||
    // Ariana draws up to a hand size: a card out of the hand first is a card more.
    (!!next && CARD_DB[next].name === "Team Rocket's Ariana") ||
    (!!next && costTakesEnergy(state, me, next));
  const attachment = (more: 'turn' | 'none' = 'none'): Action | null => {
    const shuffling = !!next && purposesOf(next).includes('shuffleDraw');
    // shortcut: a blocked pick (an ACE SPEC Energy under Genesect's ACE Nullifier) skips the attachment instead of
    // trying the next Energy; upgrade if a deck leans on ACE SPEC Energy against Genesect.
    const picked = chosenAttachment(more);
    const found =
      picked?.type === 'AttachEnergy' && !canAttachEnergy(state, me, picked.cardId, picked.target)
        ? null
        : picked;
    const made = plan?.noWastedEnergy ? unwasted(state, me, plan, found, shuffling) : found;
    // Never onto a Pokemon the plan gives no Energy (Slowking's Kangaskhan).
    if (noEnergyFor(state, me, plan, made)) return null;
    const off = made && grassOffBulbasaur(state, me, made);
    if (off) return off;
    const dance = danceInstead(state, me, made);
    if (dance) return dance;
    if (plan?.holdBenchEnergy && heldOffBench(state, me, made, shuffling)) return null;
    // The turn's Energy waits for a draw that may bring the one an attacker needs now (see strike.ts).
    if (
      made &&
      plan &&
      shuffling &&
      more === 'turn' &&
      attachRule !== RULED &&
      strikeAfterDraw(state, me, plan)
    )
      return null;
    // Not onto an Active Slowking whose stacked Seek discards it anyway (Boomerang instead, or the Bench).
    const seeking = seekAttach(state, me, made);
    return seeking === undefined ? made : seeking;
  };
  // The Basics in hand go down before an attachment made ahead of a shuffle, so the Energy can go to one of them
  // (Solrock) instead of a Pokemon that is Active only for now (Lunatone).
  const basic = basicToBench(state, me);
  const benchBasic = !!basic && maySpend(state, me, plan, basic);
  const firstCard = spendable.find((id) => playsFirst(state, me, plan, id));
  // A free search its discards would take goes before it (Ultra Ball threw away the Poké Pad that finds the Slowpoke:
  // Slowking vs Hydrapple Meganium game 5, turn 2).
  const paidWith = firstCard ? costOf(state, me, firstCard) : [];
  const saved = spendable.find(
    (id) =>
      paidWith.includes(id) &&
      !(CARD_DB[id].name in DISCARD_COST) &&
      !!CARD_DB[id].subtypes?.includes('Item') &&
      purposesOf(id).includes('search'),
  );
  if (saved)
    return because('a free search before the card it would pay for (playsFirst)', {
      type: 'UseTrainer',
      player: me,
      cardId: saved,
    } as Action);
  if (firstCard)
    return because('plan plays it first (playsFirst)', {
      type: 'UseTrainer',
      player: me,
      cardId: firstCard,
    } as Action);
  // A Benched Pokemon that could evolve and attack this turn comes up with its Energy before the hand is shuffled away.
  // (Asked before Night Stretcher goes for something else too: the line may need it.)
  const drawNext =
    !!next &&
    (shufflesHand(next) || (CARD_DB[next].name === 'Night Stretcher' && spendable.some(shufflesHand)));
  if (plan && !set && !benchBasic && drawNext) {
    const ready = readyBeforeDraw(state, me, plan);
    if (ready) return because('ready an attacker before the draw (readyBeforeDraw)', ready);
  }
  const soon =
    attachNow && !benchBasic
      ? attachment('turn')
      : digAttachment(state, me, plan, benchBasic ? 'basic' : 'turn');
  // With no attacker in play, the plan's spare Energy waits for the search that can bring one (Cyrano finds Talonflame ex).
  // It goes on before a hand shuffle all the same: the shuffle would take it.
  const waits =
    !!soon &&
    attachRule === 'plan manualAttach' &&
    !set &&
    !!plan &&
    !(next && purposesOf(next).includes('shuffleDraw')) &&
    ![active, ...player.bench].some((p) => p && attackerRank(plan, p.card.name) !== null);
  // Nor onto an Active that is no attacker and still can't attack, ahead of a search that costs discards, with a second
  // Energy in hand: Secret Box's Poffin brought two N's Zorua after the Energy had gone on Meowth ex (game log of
  // 2026-12-24, turn 4). What is left of the hand is attached later in the turn.
  const idleActive =
    !!soon &&
    soon.type === 'AttachEnergy' &&
    attachRule === 'to the Active' &&
    !!plan &&
    !!next &&
    !!active &&
    CARD_DB[next].name in DISCARD_COST &&
    growsInto(plan, active.card.name) === null &&
    !strongerAttack(state, me, soon.cardId) &&
    player.hand.filter((id) => CARD_DB[id].supertype === 'Energy').length -
      costOf(state, me, next).filter((id) => CARD_DB[id].supertype === 'Energy').length >
      0;
  // Nor onto a Benched one ahead of a free search, when the hurry was only for the Active's retreat: Poké Pad then found the
  // Lunatone, and the Energy that would have paid Meowth ex's retreat into Solrock's Knock Out was on Makuhita (Mega Lucario
  // vs Mega Excadrill seed 160002, turn 5).
  const pads =
    attachNow &&
    !!soon &&
    soon.type === 'AttachEnergy' &&
    soon.target !== 'active' &&
    !set &&
    !!next &&
    !!CARD_DB[next].subtypes?.includes('Item') &&
    purposesOf(next).includes('search') &&
    !(CARD_DB[next].name in DISCARD_COST);
  if (pads)
    return because('a free search before the Energy goes on the Bench', {
      type: 'UseTrainer',
      player: me,
      cardId: next,
    } as Action);
  // Nor, for a deck with big hits to set up, ahead of a paid search when it gives no attack and more Energy stays in hand: two
  // Ultra Balls found Latias ex and Talonflame ex after the Grass had gone on Mega Kangaskhan ex, and Crispin alone didn't
  // pay for Talon Hunt (Basic Box vs Mega Sharpedo seed 92005, turn 4).
  // (Not when it saves an Energy from being discarded, nor when it can pay the Active's retreat into the drawer: Passimian
  // stayed in front of the Mega Kangaskhan ex that Ultra Ball found, and its 2 cards weren't drawn. Basic Box vs Mega
  // Lucario check game 17, turn 2.)
  const paysDrawer = soon?.type === 'AttachEnergy' && soon.target === 'active' && active?.card.name !== plan?.drawer;
  const energies = (ids: string[]) => ids.filter((id) => CARD_DB[id].supertype === 'Energy').length;
  const beforeHit =
    !!soon &&
    soon.type === 'AttachEnergy' &&
    !!plan?.hitLine &&
    !(plan.drawerPays && paysDrawer) &&
    !!next &&
    CARD_DB[next].name in DISCARD_COST &&
    !strongerAttack(state, me, soon.cardId) &&
    energies(player.hand) > energies(costOf(state, me, next)) &&
    energies(costOf(applyAction(state, soon), me, next)) >= energies(costOf(state, me, next));
  const early = waits || idleActive || beforeHit ? null : soon;
  if (early) return because(`attach early (${attachRule || 'Enriching dig'})`, early);

  if (benchBasic)
    return because('bench a Basic (basicToBench)', {
      type: 'PlayBasicToBench',
      player: me,
      cardId: basic!,
    } as Action);

  // A retreat comes first, so what a gust or a boost is for is judged with the Pokemon that will attack.
  // Elgyem + Nighttime Mine: with no Knock Out to set up, Elgyem comes up (or stays) to Slight Shift the
  // opponent's Tera attacker out of Energy for its attack.
  const disarm = set ? null : disarmStep(state, me, plan);
  if (disarm) return because('Elgyem disarm (disarmStep)', disarm);
  // Kadabra with no Knock Out of its own goes back to the Bench to evolve (see `shelter`): once the draws and searches are
  // done, below. Before them, the Dunsparce it paid its Energy for evolved, left by Run Away Draw and brought it back up
  // (Alakazam Dudunsparce vs Mega Lucario seed 220000, turn 3).
  const sheltered = set ? null : shelter(state, me, plan);
  const holding =
    active?.card.name === 'Elgyem' && !!plan && holds(state, me, plan, { disarms: true });
  // (Not away from an Active Slowking whose stacked Seek beats the line: game 171 of slk-luc-d retreated it into
  // Kangaskhan for Run Errand, and nothing attacked.)
  // (Nor away from a finder that waits for the hand to be shuffled away: `finderWaits`.)
  const finding = finderWaits(state, me, () => handToGo(state, me, plan));
  const retreat = set || holding || finding || over === true || sheltered ? null : planRetreat(state, me);
  const charge = retreat && chargeFirst(state, me, retreat);
  if (charge) return charge;
  if (retreat) return because('retreat (planRetreat)', beforeLeaving(state, me, retreat));
  const stuck = set || sheltered ? null : unstick(state, me);
  if (stuck) return because('unstick the Active (unstick)', stuck);

  const trainer = spendable[0];
  // A dead Item is burned before a Supporter that might shuffle the hand away (or when nothing else is left).
  // The user: with the hand about to be shuffled away, a free search is played first even if it finds nothing.
  const lost =
    plan?.keyAttack && trainer && purposesOf(trainer).includes('shuffleDraw')
      ? player.hand.find(
          (id) =>
            CARD_DB[id].subtypes?.includes('Item') &&
            purposesOf(id).includes('search') &&
            !(CARD_DB[id].name in DISCARD_COST) &&
            canPlayTrainer(state, me, id),
        )
      : null;
  const burn =
    lost ??
    (!trainer || CARD_DB[trainer].subtypes?.includes('Supporter')
      ? cardToBurn(state, me, plan)
      : null);
  if (burn && maySpend(state, me, plan, burn))
    return because('burn a dead card (cardToBurn)', {
      type: 'UseTrainer',
      player: me,
      cardId: burn,
    } as Action);
  // (The user, game log of 2026-12-24, turn 8: a Stadium for the turn's Stadium play before Lillie's Determination.)
  const spareStadium =
    trainer && shufflesHand(trainer) ? stadiumToBurn(state, me, plan) : undefined;
  if (spareStadium)
    return because('a spare Stadium before the hand is shuffled away (burnBeforeShuffle)', {
      type: 'UseTrainer',
      player: me,
      cardId: spareStadium,
    } as Action);
  // A free search goes before a paid one that would take a card the free one finds too: Ultra Ball took a Munkidori for an
  // Unfair Stamp and a Toxel, and Lillie's Determination shuffled the Poké Pad away (Mega Sharpedo vs
  // Mega Lucario seed 130007, turn 2).
  const freeSearch =
    trainer && CARD_DB[trainer].subtypes?.includes('Item') && CARD_DB[trainer].name in DISCARD_COST
      ? freeBeforePaid(state, me, spendable, trainer)
      : undefined;
  if (freeSearch)
    return because('a free search before the paid one (freeBeforePaid)', {
      type: 'UseTrainer',
      player: me,
      cardId: freeSearch,
    } as Action);
  // Nor does a paid search take a free one that is playable now, when it can still be paid without it: Ultra Ball gave up a
  // Buddy-Buddy Poffin with three places on the Bench (Mega Lopunny vs Starmie Froslass and Dragapult seeds 190004, turn 3).
  const costly = trainer && CARD_DB[trainer].name in DISCARD_COST ? costOf(state, me, trainer) : [];
  const spent = spendable.find(
    (id) =>
      costly.includes(id) &&
      !(CARD_DB[id].name in DISCARD_COST) &&
      !!CARD_DB[id].subtypes?.includes('Item') &&
      purposesOf(id).includes('search') &&
      !!plan &&
      payableWithout(state, me, plan, trainer!, id),
  );
  if (spent)
    return because('a free search before the card it would pay for', {
      type: 'UseTrainer',
      player: me,
      cardId: spent,
    } as Action);
  // The search Supporter that would pay for an Ultra Ball goes first: Team Rocket's Petrel, just found, was discarded for a
  // Pecharunt ex, and the turn had no Supporter (Mega Sharpedo vs Mega Lucario seed 130005, turn 4). (Not with a draw
  // Supporter in hand: Dawn took the place of Lillie's Determination, -12 points in playouts, Mega Venusaur vs Mega
  // Lucario seeds 1008 and 1012; Petrel took a Lillie's it couldn't play and the Judge paid, -12, Mega Sharpedo seed 1001.)
  const finds =
    trainer && CARD_DB[trainer].name in DISCARD_COST
      ? spendable.find((id) => CARD_DB[id].subtypes?.includes('Supporter'))
      : undefined;
  const draws = state.players[me].hand.some(
    (id) =>
      id !== finds &&
      !!CARD_DB[id].subtypes?.includes('Supporter') &&
      purposesOf(id).some((x) => x === 'draw' || x === 'shuffleDraw') &&
      canPlayTrainer(state, me, id),
  );
  // (Not when the Ultra Ball is for a Meowth ex, whose Supporter the turn then couldn't play: Cyrano took a second Clefairy
  // with a Mega Kangaskhan ex waiting for Crispin. Basic Box vs Mega Venusaur seed 92001, turn 2.)
  const catches =
    !!plan?.neverHeldBack?.includes('Meowth ex') &&
    !!trainer &&
    !!plan.priorities?.search?.some(
      (rule) =>
        rule.card === 'Meowth ex' &&
        rule.first &&
        rule.from?.includes(CARD_DB[trainer].name) &&
        (!rule.when || holds(state, me, plan, rule.when)),
    );
  if (finds && !draws && !catches && purposesOf(finds).includes('search') && costOf(state, me, trainer).includes(finds))
    return because('the Supporter before the search it would pay for', {
      type: 'UseTrainer',
      player: me,
      cardId: finds,
    } as Action);
  if (trainer) {
    note(() => `Trainers in order: ${spendable.map((id) => CARD_DB[id].name).join(' > ')}`);
    return because(
      'Trainer (trainerOrder)',
      beforeLeaving(state, me, { type: 'UseTrainer', player: me, cardId: trainer }),
    );
  }

  const spare = idleGiovanni(state, me);
  if (spare) return because('Giovanni with nothing else to play (idleGiovanni)', spare);

  // Nothing is left to wait for: a draw that was held back goes before the attack.
  const held = nextAbility(state, me, plan, { gated: false });
  if (held) return because('held-back draw Ability before the attack', held);
  const freed = releasedTutor(state, me, plan);
  if (freed) return because('held tutor, the last card cannot be played (releasedTutor)', freed);

  if (sheltered)
    return because('back to the Bench to evolve (shelter)', beforeLeaving(state, me, sheltered));

  const last = attachment();
  if (last) return because(`attach (${attachRule})`, last);

  const resort = plan ? lastResortHit(state, me, plan) : null;
  if (resort) return because('last resort evolution, nothing else attacks (lastResortHit)', resort);

  const idle = plan ? idleSwap(state, me, plan) : null;
  if (idle !== null && retreatUnavailableReason(state, me, idle) === null) {
    return because(
      'idle swap (idleSwap)',
      beforeLeaving(state, me, { type: 'Retreat', player: me, benchIndex: idle }),
    );
  }

  const dry = plan ? drawsOut(state, me) : null;
  if (dry) return because('attack without drawing the deck out (drawsOut)', beforeLeaving(state, me, dry));

  const fresh = plan ? freshCopy(state, me, plan) : null;
  if (fresh) return because('a fresh copy makes the same attack (freshCopy)', beforeLeaving(state, me, fresh));

  // (Hiding first: it goes behind a 1-Prize Pokemon, where the drawer might step aside for a 2-Prize one.)
  const hide = plan ? hideDamaged(state, me, plan) : null;
  if (hide) return because('hide the Active behind a 1-Prize one (hideDamaged)', beforeLeaving(state, me, hide));

  const leaving = set || holding || over === true ? null : planRetreat(state, me, true);
  if (leaving) return because('retreat last (planRetreat)', beforeLeaving(state, me, leaving));

  const out = plan ? drawerLeaves(state, me, plan) : null;
  if (out) return because('drawer leaves (drawerLeaves)', out);

  // (After the rules above, which know their decks: only where the bot would pass.)
  const stand = plan ? lastStand(state, me, plan, false) : null;
  if (stand)
    return because('out of a Knock Out that loses the game (lastStand)', beforeLeaving(state, me, stand));

  const fodder = plan && usableAttacks(state, me).length === 0 ? fodderSlot(state, me, plan) : null;
  const shielding = fodder === null ? null : chainsAction(state, me, fodder);
  if (shielding) return because('Chains a fodder Pokemon up (fodderSlot)', shielding);

  // A Slowking fetched now when it Seeks into a stack this turn (see seek.ts), ahead of next turn's setup.
  const king = kingNow(state, me);
  if (king) return because('Slowking fetched to Seek this turn (kingNow)', king);
  // Slowking's copy target goes on top as the last move before the attack (see seek.ts).
  const stack = stackMove(state, me);
  if (stack) return because('stack the Seek target (stackMove)', stack);
  const errand = errandBall(state, me);
  if (errand) return because('Errand-Running Ball (errandBall)', errand);
  const surfer = player.hand.find((id) => CARD_DB[id].name === 'Surfer');
  if (surfer && idleSurfer(state, me) !== null)
    return because('idle Surfer', { type: 'UseTrainer', player: me, cardId: surfer } as Action);
  const idleStack = idleCipher(state, me);
  if (idleStack) return because('idle Cipher stack (idleCipher)', idleStack);

  const final = finalAttack(state, me, plan);
  const before = plan?.tries ? quiet(() => beforeTheEnd(state, me, final, answered(me))) : null;
  return before ? because('before the turn ends (beforeTheEnd)', before) : final;
}

const isTealDance = (state: GameState, me: PlayerId, action: Action & { type: 'UseAbility' }): boolean => {
  const side = state.players[me];
  const from = action.target === 'active' ? side.active : side.bench[action.target];
  return from?.card.abilities?.[action.abilityIndex]?.name === 'Teal Dance';
};

const spendsBoost = (action: Action): boolean =>
  action.type === 'UseTrainer' &&
  !!CARD_DB[action.cardId].subtypes?.includes('Item') &&
  purposesOf(action.cardId).includes('boost');

/**
 * What costs no card and may make a Knock Out line's boost unnecessary, before the boost is played: an evolution from the
 * hand that makes the line cheaper (Roserade's 30 more), then a tutor Ability. (Premium Power Pro was played, and
 * Champion's Call then brought the two Roserade that Knocked Out without it: Alakazam Dudunsparce game 6 of seed 11000,
 * turn 5.) Not for a hand that has to stay as it is (Gladion's last card, Powerful Hand).
 */
function freeBeforeBoost(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  if (plan.lastCard || plan.handAttack || inRollout()) return null;
  const line = bestLine(state, me);
  if (!line) return null;
  const side = state.players[me];
  for (const cardId of new Set(side.hand)) {
    for (const target of ['active' as const, ...side.bench.map((_, i) => i)]) {
      if (!canEvolve(state, me, cardId, target)) continue;
      if (!mayEvolve(state, me, plan, cardId, target)) continue;
      const evolve: Action = { type: 'Evolve', player: me, cardId, target };
      const next = bestLine(applyAction(state, evolve), me);
      if (next && next.prizes >= line.prizes && (next.wins || !line.wins) && next.cost < line.cost)
        return evolve;
    }
  }
  return allowedTutors(state, me)[0] ?? null;
}

/**
 * The Active evolves into an `evolveLastResort` card (Dudunsparce ex) with the turn otherwise played and no real attack in
 * it, when that one hits for real with the Energy already there. Not when losing it would lose the game. (The owner: when
 * nothing better is available. For a Knock Out see `lineWithLastResort` in koPlan.ts.)
 */
function lastResortHit(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  if (!plan.evolveLastResort || hitsFor(state, me) >= REAL_HIT) return null;
  const cardId = state.players[me].hand.find(
    (id) => plan.evolveLastResort!.includes(CARD_DB[id].name) && canEvolve(state, me, id, 'active'),
  );
  if (!cardId) return null;
  const evolve: Action = { type: 'Evolve', player: me, cardId, target: 'active' };
  const next = applyAction(state, evolve);
  const { active } = next.players[me];
  if (!active || hitsFor(next, me) < LAST_RESORT_HIT) return null;
  const falls = threatTo(next, me, active) >= remainingHp(active, next);
  return falls && prizeValue(next, active) >= state.players[other(me)].prizes.length ? null : evolve;
}

/** What a last-resort evolution has to do to be worth its 2 Prizes without a Knock Out: Tenacious Tail into two ex. */
const LAST_RESORT_HIT = 120;

/** An evolution from the hand that adds a usable tutor Ability (see `tutors`), or null. */
function tutorEvolution(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  const side = state.players[me];
  const count = tutors(state, me).length;
  // (Not one that loses this turn's Knock Out: the Gible with the Energy evolved, whose Rock Hurl ignores the Resistance
  // that saves an Abra from Dragonslice, with Rare Candy and Garchomp ex in hand too. Alakazam Dudunsparce game 2 of seed
  // 11000, turn 5.)
  const line = bestLine(state, me);
  const breaks = (evolve: Action) =>
    !!line && tutoredWorth(applyAction(state, evolve), me) < lineValue(line);
  for (const cardId of side.hand) {
    if (!CARD_DB[cardId].evolvesFrom || !CARD_DB[cardId].abilities?.length) continue;
    // The Active too, ordered as the general evolve loop does (it holds the Energy; a Drakloak there is not lost to a
    // hit a Dreepy survives no better).
    const spots: ('active' | number)[] = ['active', ...side.bench.map((_, index) => index)];
    for (const target of benchFirst(state, me, plan, cardId, spots)) {
      if (!canEvolve(state, me, cardId, target) || !mayEvolve(state, me, plan, cardId, target)) continue;
      if (!maySpend(state, me, plan, cardId)) continue;
      const evolve: Action = { type: 'Evolve', player: me, cardId, target };
      if (tutors(applyAction(state, evolve), me).length > count && !breaks(evolve)) return evolve;
    }
  }
  return null;
}

/** Greedy Fang's 2 cards bring the hand to where Resentful Refrain Knocks Out the Active (it doesn't without them). */
function drawsIntoRefrain(state: GameState, me: PlayerId): boolean {
  const room = roomInHand(state, me);
  return room !== null && room < 2;
}

interface RankedAttack {
  entry: ReturnType<typeof usableAttacks>[number];
  outcome: Outcome;
}

/**
 * The Active's own attacks and any it can borrow (Memory Helix), best first: the one that takes the most Prizes, then
 * one the plan prefers just now, then the most damage (the printed number settles a tie).
 */
function rankedAttacks(state: GameState, me: PlayerId, plan: DeckStrategy | null) {
  return usableAttacks(state, me)
    .map((entry) => {
      const outcome = attackOutcome(state, me, entry);
      const preferred = !!plan?.attacks?.some(
        (rule) =>
          rule.use === 'prefer' &&
          (!rule.onKnockOut || outcome.prizes > 0) &&
          rule.pokemon === entry.source.card.name &&
          rule.attack === entry.attack.name &&
          holds(state, me, plan, rule.when) &&
          !(plan.finderLoop && drawsIntoRefrain(state, me)),
      );
      return { entry, outcome, preferred };
    })
    // (Seek Inspiration into a top card known to copy nothing only throws away the next draw: Ciphermaniac's had put
    // Lillie's Determination there. Slowking vs Hydrapple Meganium, turn 6.)
    .filter(
      ({ entry, outcome }) =>
        entry.attack.name !== 'Seek Inspiration' ||
        outcome.prizes > 0 ||
        outcome.damage > 0 ||
        !knownTop(state, me),
    )
    .sort(
      (a, b) =>
        b.outcome.prizes - a.outcome.prizes ||
        Number(b.preferred) - Number(a.preferred) ||
        // (The same Knock Out without the attack that can't be used next turn: Mega Brave on a Dunsparce, where Aura Jab did
        // it too and moved Energy. Mega Lucario vs Alakazam Dudunsparce seed 150001, turn 8.)
        (sameKnockOut(state, me, a, b) ? Number(locksItself(a)) - Number(locksItself(b)) : 0) ||
        compareOutcomes(b.outcome, a.outcome) ||
        b.entry.attack.damage - a.entry.attack.damage,
    );
}

/** An attack that rules itself out for the attacker's next turn (Mega Brave). */
const locksItself = ({ entry }: { entry: { attack: { text?: string } } }): boolean =>
  /During your next turn, this Pok.mon can't (?:use|attack)/i.test(entry.attack.text ?? '');

/** Both of the Active's own attacks Knock Out the opponent's Active, for the same Prizes. */
function sameKnockOut(state: GameState, me: PlayerId, ...both: RankedAttack[]): boolean {
  const target = state.players[other(me)].active;
  return (
    !!target &&
    both[0].outcome.prizes > 0 &&
    both[0].outcome.prizes === both[1].outcome.prizes &&
    both.every(
      ({ entry }) =>
        entry.benchSource === undefined &&
        estimateAttackDamage(state, me, entry, 'active') >= remainingHp(target, state),
    )
  );
}

/** The turn's attack (the best one), or the end of the turn: the last move of every turn. */
function finalAttack(state: GameState, me: PlayerId, plan: DeckStrategy | null): Action {
  const player = state.players[me];
  const active = player.active;
  const opponentActive = state.players[other(me)].active;
  if (active && opponentActive && canAttack(state, me)) {
    const ranked = rankedAttacks(state, me, plan);
    const best = ranked[0]?.entry;
    note(() =>
      ranked.length
        ? `attacks: ${ranked
            .map(
              ({ entry, outcome, preferred }) =>
                `${entry.attack.name}${entry.benchSource !== undefined ? ' (Bench)' : ''} ${outcome.prizes}P${preferred ? ' preferred' : ''}`,
            )
            .join(' > ')}`
        : 'no usable attack',
    );
    const burn = plan?.burnBeforeDraw;
    const spare =
      best &&
      burn &&
      !best.benchSource &&
      best.attack.name === burn.attack &&
      player.hand.length < burn.drawsTo
        ? player.hand.find(
            (id) =>
              burn.cards.includes(CARD_DB[id].name) &&
              canPlayTrainer(state, me, id) &&
              holds(state, me, plan, burn.when),
          )
        : undefined;
    if (spare)
      return because('burn a card before the drawing attack (burnBeforeDraw)', {
        type: 'UseTrainer',
        player: me,
        cardId: spare,
      } as Action);
    // Slowking: Powerglass goes on before Seek Inspiration, to refill after a copied Trifrost (see seek.ts).
    const glass =
      best && !best.benchSource && best.attack.name === 'Seek Inspiration'
        ? glassFirst(state, me)
        : null;
    if (glass) return because('Powerglass before Seek Inspiration', glass);
    if (best) {
      note('attack (finalAttack: most Prizes, then preferred, then outcome)');
      return {
        type: 'Attack',
        player: me,
        attackIndex: best.index,
        benchSource: best.benchSource,
      };
    }
  }

  // The first turn's last move: Meowth ex held back above goes down when the Active would be alone.
  const cover =
    state.turnNumber === 1 && state.players[me].bench.length === 0
      ? state.players[me].hand.find((id) => CARD_DB[id].name === 'Meowth ex')
      : undefined;
  if (cover)
    return because('Meowth ex so the Active is not alone', {
      type: 'PlayBasicToBench',
      player: me,
      cardId: cover,
    } as Action);

  return because('end the turn: nothing left', { type: 'EndTurn', player: me } as Action);
}

/**
 * The attachment chosen, moved to the Bench when it would die with an Active that still couldn't attack or retreat,
 * and made anyway when the hand is about to be shuffled away (`noWastedEnergy`).
 */
function unwasted(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy,
  found: Action | null,
  shuffling: boolean,
): Action | null {
  const { active, bench, hand } = state.players[me];
  if (!active || state.turnFlags.energyAttached) return found;
  const keeper = (plan.manualAttach?.spare ?? [])
    .map((name) => bench.findIndex((p) => p.card.name === name))
    .find((index) => index >= 0);
  if (found?.type === 'AttachEnergy' && found.target === 'active') {
    const armed = { ...active, energyCards: [...active.energyCards, found.cardId] };
    const wasted =
      threatTo(state, me, active) >= remainingHp(active, state) &&
      !hasEnergyToAttack(state, armed) &&
      retreatCostOf(state, me, active).cost > energyOn(state, armed).length;
    if (!wasted) return found;
    // Onto a Benched attacker (or the keeper): it attacks sooner than with the Energy kept in hand. The main attacker
    // first (it went onto a Benched Mega Kangaskhan ex ahead of the Slowking that attacks next), then one that
    // evolves into it, most HP left first (a Benched Slowpoke: held, the Energy left the next Slowking a turn short of
    // Seek Inspiration, game 79).
    const { cardId } = found;
    const stray = (index: number) => Number(betterHome(state, me, index, cardId) !== null);
    const attacker =
      bench
        .map((p, index) => ({ index, p, line: growsInto(plan, p.card.name) }))
        .filter(
          (entry) =>
            entry.line !== null &&
            !plan.noEnergy?.includes(entry.p.card.name) &&
            !plan.noEnergy?.includes(entry.line.name),
        )
        .sort(
          (a, b) =>
            // (One with no use for it last, while another is short: a Zoroark ex ready for Night Joker got a 3rd Darkness
            // beside a Zorua with none. N Zoroark game 9 of the checks on every deck, turn 6.)
            stray(a.index) - stray(b.index) ||
            a.line!.rank - b.line!.rank ||
            Number(b.line!.name === b.p.card.name) - Number(a.line!.name === a.p.card.name) ||
            remainingHp(b.p, state) - remainingHp(a.p, state),
        )[0]?.index ?? -1;
    const target = attacker >= 0 ? attacker : keeper;
    if (target === undefined) return shuffling ? found : null;
    return { ...found, target };
  }
  // An Energy with nowhere to go: the least wanted first, onto an Active still short of its retreat.
  const least = ['Fighting Energy', 'Water Energy', 'Psychic Energy', 'Grass Energy'];
  const rank = (id: string) => (least.indexOf(CARD_DB[id].name) + 5) % 5;
  // (Not Ignition Energy, discarded this turn: shuffled back, it can be drawn again. It went on a Munkidori or Yveltal
  // before Lillie's in 5 of 40 Starmie Froslass games.)
  const cardId = hand
    .filter((id) => CARD_DB[id].supertype === 'Energy' && CARD_DB[id].name !== IGNITION)
    .sort((a, b) => rank(a) - rank(b))[0];
  if (found || !cardId) return found;
  const toRetreat =
    bench.length > 0 &&
    isBasicEnergy(cardId) &&
    retreatCostOf(state, me, active).cost > energyOn(state, active).length &&
    threatTo(state, me, active) < remainingHp(active, state);
  if (!toRetreat && !shuffling) return null;
  const target = toRetreat ? 'active' : (keeper ?? 'active');
  // A key attack's Energy on a Pokemon that never uses it is lost for good: better shuffled back.
  const holder = target === 'active' ? active : bench[target];
  if (!toRetreat && offType(state, plan, holder, cardId)) return null;
  // Nor onto an Active that falls next turn and still couldn't attack: it is lost with it, and what the shuffle draws may
  // be a better home this turn (Spiritomb against Mega Lucario ex, Judge then drew a Gible: game 5 of seed 11000, turn 6).
  if (
    target === 'active' &&
    threatTo(state, me, active, { locks: true }) >= remainingHp(active, state) &&
    !strongerAttack(state, me, cardId)
  )
    return null;
  // Nor one the plan reserves (Darkness) onto a Pokemon it isn't for: shuffled back, it can still reach its user.
  const reserved = reservations(plan).some((rule) => matches(plan, rule.card!, cardId));
  if (!toRetreat && reserved && !keptFor(plan, cardId, holder.card.id)) return null;
  // Nor one that does nothing there: in the deck it can still be drawn for a Pokemon that needs it.
  if (!toRetreat && idleEnergy(state, me, target, cardId)) return null;
  const attach: Action = { type: 'AttachEnergy', player: me, cardId, target };
  return applyAction(state, attach) === state ? null : attach;
}

/** The turn's Energy when it helps no attacker: onto `spare`, best first (see `manualAttach`). */
function spareAttachment(
  state: GameState,
  me: PlayerId,
  { first, spare, flood }: NonNullable<DeckStrategy['manualAttach']>,
): Action | null {
  const { hand, active, bench } = state.players[me];
  const energy = hand.filter((id) => CARD_DB[id].supertype === 'Energy');
  const cardId = energy.find((id) => CARD_DB[id].name === first) ?? energy[0];
  if (!cardId) return null;
  const spots = [active, ...bench];
  // One that has all its attacks paid and does no more for another comes last: a fourth Energy went on the Active
  // Kangaskhan, and fell with it, with an empty Teal Mask Benched (Basic Box vs N Zoroark seed 91004, turn 5).
  const loaded = (p: PokemonInPlay) =>
    (p.card.attacks ?? []).every(
      (a) =>
        shortfall(energyOn(state, p), attackCostOf(state, p, a)) === 0 &&
        !/for each Energy attached to/i.test(a.text ?? ''),
    );
  for (const full of [false, true]) {
    for (const name of spare) {
      const index = spots.findIndex((p) => p?.card.name === name && loaded(p) === full);
      const target = index === 0 ? 'active' : index - 1;
      if (index >= 0 && canAttachEnergy(state, me, cardId, target)) {
        // (Off an Active that has all it needs and falls next turn, where an Energy Switch in hand can still move it on.
        // Basic Box vs Mega Lucario game 18 of the checks on every deck, turn 5: Torrential Pump was one short later.)
        const kept =
          full && index === 0 && threatTo(state, me, active!) >= remainingHp(active!, state)
            ? shelteredEnergy(state, me, cardId)
            : null;
        return { type: 'AttachEnergy', player: me, cardId, target: kept ?? target };
      }
    }
  }
  // (Many held and nobody to take one.)
  const last = flood && energy.length >= flood.held ? energy.find((id) => CARD_DB[id].name === flood.card) : undefined;
  if (last) {
    const index = spots.findIndex((p) => p?.card.name === flood!.to);
    const target = index === 0 ? 'active' : index - 1;
    if (index >= 0 && canAttachEnergy(state, me, last, target))
      return { type: 'AttachEnergy', player: me, cardId: last, target };
  }
  return null;
}

/** With an Energy Switch in hand, the Benched Pokemon with the most HP left that may hold this Energy until it is moved. */
function shelteredEnergy(state: GameState, me: PlayerId, cardId: string): number | null {
  const { bench, hand } = state.players[me];
  if (!hand.some((id) => CARD_DB[id].name === 'Energy Switch')) return null;
  const noEnergy = planFor(state, me)?.noEnergy ?? [];
  const homes = bench
    .map((p, index) => ({ index, name: p.card.name, hp: remainingHp(p, state) }))
    .filter(({ index, name }) => !noEnergy.includes(name) && canAttachEnergy(state, me, cardId, index))
    .sort((a, b) => b.hp - a.hp);
  return homes[0]?.index ?? null;
}

/** Whether the Active's best attack this turn takes fewer Prizes or does less without this Energy of its. */
function weakensActive(state: GameState, me: PlayerId, index: number): boolean {
  const side = state.players[me];
  const best = (at: GameState) =>
    usableAttacks(at, me)
      .map((entry) => attackOutcome(at, me, entry))
      .sort((a, b) => b.prizes - a.prizes || b.damage - a.damage)[0] ?? { prizes: 0, damage: 0 };
  const now = best(state);
  const active = side.active!;
  const left = best({
    ...state,
    players: {
      ...state.players,
      [me]: {
        ...side,
        active: { ...active, energyCards: active.energyCards.filter((_, i) => i !== index) },
      },
    },
  });
  return left.prizes < now.prizes || left.damage < now.damage;
}

/**
 * The Energy for Energy Switch to move: toward an attacker that the Switches in hand (and the turn's attachment, if
 * still to come) can bring its attack, never off an attacker that has its own, nor off an Active whose attack this turn
 * would do less. The Active first, then by rank.
 */
export function energySwitchMove(state: GameState, me: PlayerId, plan: DeckStrategy, held = 0) {
  const { active, bench, hand } = state.players[me];
  if (!plan.energySwitch || !active || state.turnNumber === 1) return null;
  const switches = held + hand.filter((id) => CARD_DB[id].name === 'Energy Switch').length;
  const byHand =
    !state.turnFlags.energyAttached && hand.some((id) => CARD_DB[id].supertype === 'Energy')
      ? 1
      : 0;
  const spots = [
    { pokemon: active, slot: 'active' as const },
    ...bench.map((pokemon, slot) => ({ pokemon, slot })),
  ];
  // (Not toward an attack that does no damage: Teal Mask's Grass went to Raging Bolt ex, for Burst Roar.)
  const short = (pokemon: PokemonInPlay, energy: ProvidedEnergy[]) =>
    Math.min(
      ...(pokemon.card.attacks ?? [])
        .filter((a, _, all) => (a.damage ?? 0) > 0 || all.every((other) => !other.damage))
        .map((a) => shortfall(energy, attackCostOf(state, pokemon, a))),
    );
  // (Not a second copy while one already has its attack.)
  const targets = spots
    .filter(
      ({ pokemon, slot }) =>
        attackerRank(plan, pokemon.card.name) !== null &&
        (!plan.switchOnto || plan.switchOnto.includes(pokemon.card.name)) &&
        (slot === 'active' ||
          !spots.some(
            (s) => s.pokemon.card.name === pokemon.card.name && hasEnergyToAttack(state, s.pokemon),
          )),
    )
    .sort(
      (a, b) =>
        Number(b.slot === 'active') - Number(a.slot === 'active') ||
        attackerRank(plan, a.pokemon.card.name)! - attackerRank(plan, b.pokemon.card.name)!,
    );
  const quietly = { ...state, pendingChoice: null };
  for (const to of targets) {
    const now = energyOn(state, to.pokemon);
    const missing = short(to.pokemon, now);
    if (missing <= byHand || missing - byHand > switches) continue;
    const movable: { from: 'active' | number; index: number }[] = [];
    let held = now;
    for (const from of spots) {
      if (from === to || spots.length < 2) continue;
      // (One of the `switchOnto` attackers keeps what it has.)
      if (plan.switchOnto?.includes(from.pokemon.card.name)) continue;
      if (attackerRank(plan, from.pokemon.card.name) !== null) {
        if (hasEnergyToAttack(state, from.pokemon)) continue;
        // (Nor one as near its attack as this one gets: a Lightning went from one Talonflame ex to the other, bare one.
        // Mega Rayquaza vs Mega Lucario seed 140000, turn 3.)
        if (missing - 1 >= short(from.pokemon, energyOn(state, from.pokemon))) continue;
      }
      // (Nor off an Active that Knocks Out with it now: a Kangaskhan ex lost its attack on a gusted Meowth ex.)
      if (from.slot === 'active' && knockOutNow(quietly, me)) continue;
      from.pokemon.energyCards.forEach((id, k) => {
        const more = [...held, ...energyFrom(state, to.pokemon, id)];
        if (short(to.pokemon, more) >= short(to.pokemon, held)) return;
        if (from.slot === 'active' && weakensActive(quietly, me, k)) return;
        held = more;
        movable.push({ from: from.slot, index: k });
      });
    }
    // (All that the attack lacks has to be there to move: a Fire went onto a bare Mega Rayquaza ex with the other two
    // Energy nowhere. Mega Rayquaza vs N Zoroark seed 140005, turn 4.)
    if (movable.length > 0 && short(to.pokemon, held) <= byHand) return { ...movable[0], to: to.slot };
  }
  return null;
}

/**
 * Where AZ's Tranquility takes the Active: to the `drawer` (Kangaskhan) to draw and then retreat for free, else,
 * to heal out of reach of their Bench damage, to a ready attacker (or anyone, from an Active that can't attack).
 */
function tranquilityTarget(state: GameState, me: PlayerId, plan: DeckStrategy): number | null {
  const { active, bench } = state.players[me];
  if (!active) return null;
  const ready = (p: PokemonInPlay) =>
    attackerRank(plan, p.card.name) !== null && hasEnergyToAttack(state, p);
  const drawer = bench.findIndex((p) => p.card.name === plan.drawer);
  const draws =
    drawer >= 0 &&
    !state.turnFlags.retreated &&
    !state.turnFlags.abilitiesUsed.includes('name:Run Errand') &&
    retreatCostOf(state, me, bench[drawer]).cost === 0 &&
    [active, ...bench].some(ready);
  if (draws) return drawer;
  if (!benchHealSaves(state, me)) return null;
  const attacker = bench.findIndex(ready);
  if (attacker >= 0) return attacker;
  return ready(active) || bench.length === 0 ? null : Math.max(0, drawer);
}

/**
 * The turn's last move: the `drawer`, done drawing and with no attack, retreats for free rather than stay to be
 * worn down (it would be dragged back up from the Bench for 3 Prizes). Who goes up is picked as for a promotion.
 */
function drawerLeaves(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  const { active, bench } = state.players[me];
  // What hits it next turn counts their evolutions too: a Drakloak that becomes Dragapult ex Phantom Dives the
  // Kangaskhan that stayed (83 of 174 Dives into an Active Kangaskhan came from a Dragapult ex evolved that turn).
  if (!active || active.card.name !== plan.drawer) return null;
  if (2 * threatNextTurn(state, me, active) < remainingHp(active, state)) return null;
  if (usableAttacks(state, me).length > 0 || retreatCostOf(state, me, active).cost > 0) return null;
  const spare = (p: PokemonInPlay) => remainingHp(p, state) - threatNextTurn(state, me, p);
  const survives = (p: PokemonInPlay) => spare(p) > 0;
  // (Nor for one with less to spare when its Knock Out would be their last Prizes: a Mega Rayquaza ex 30 HP over Rampaging
  // Thunder came up for a Mega Kangaskhan ex 140 over it, and Adrena-Brain moves 30. vs N Zoroark seed 1005, turn 10.)
  const theirPrizes = state.players[other(me)].prizes.length;
  const riskier = (p: PokemonInPlay) =>
    prizeValue(state, p) >= theirPrizes && spare(p) < spare(active);
  // A drawer that holds out steps aside only for a Pokemon that holds out too (not a powered-up Slowpoke), and that
  // retreats back out for free, so the drawer draws again next turn (not into a Slowking stuck behind 3 Energy).
  // A drawer their Bench counters Knock Out anyway (Phantom Dive's 60 on a Kangaskhan with 30 left) saves nothing by
  // stepping aside: only a Pokemon that holds out goes up, not one that gives a Prize more (game 172).
  const benchDoomed = remainingHp(active, state) <= benchCounterDamage(state, me);
  const open = bench.flatMap((p, i) =>
    retreatUnavailableReason(state, me, i) === null &&
    // (Nor may one that falls too be riskier: a Mega Kangaskhan ex with 300 HP left made way for a bare Passimian with one
    // Prize left to them. Basic Box vs Mega Lopunny seed 92000, turn 9.)
    ((!survives(active) && !benchDoomed && !riskier(p)) ||
      (survives(p) && (benchDoomed || (retreatCostOf(state, me, p).cost === 0 && !riskier(p)))))
      ? [i]
      : [],
  );
  // (Nor a Slowking that could only Seek Inspiration blind, see `blindSeekUp`.)
  const free = open.filter((i) => !blindSeekUp(state, me, i));
  if (free.length === 0) return null;
  const best = free.reduce((a, i) =>
    promotionScore(state, me, i) > promotionScore(state, me, a) ? i : a,
  );
  // A main attacker's line charged for a later turn stays back when it can't hit for real now, with a bare 1-Prize
  // Pokemon to go up instead: its Energy fell with it (Slowking vs Mega Lucario game 1, turn 4: a Slowpoke with 2 Energy
  // came up for Tackle).
  const front = bench[best];
  const bare = free
    .filter((i) => !bench[i].energyCards.length && prizeValue(state, bench[i]) === 1)
    .sort((a, b) => Number(!!bench[a].card.evolvesFrom) - Number(!!bench[b].card.evolvesFrom));
  if (
    bare.length > 0 &&
    front.energyCards.length > 0 &&
    growsInto(plan, front.card.name)?.rank === 0 &&
    !hitsOnceUp(state, me, best)
  )
    return { type: 'Retreat', player: me, benchIndex: bare[0] };
  return { type: 'Retreat', player: me, benchIndex: best };
}

/**
 * Holding Switch: retreat for free to the `drawer`, use its draw, and Switch the attacker back (see `beforeLeaving`
 * and `switchTarget`). Only with an attacker to bring back, and when the turn's Knock Out line needs no Switch.
 */
function drawThenSwitch(state: GameState, me: PlayerId, plan: DeckStrategy): Action | null {
  const { active, bench, hand } = state.players[me];
  if (!plan.drawer || !active || active.card.name === plan.drawer) return null;
  if (state.turnNumber === 1 || state.turnFlags.abilitiesUsed.includes('name:Run Errand')) {
    return null;
  }
  const index = bench.findIndex((p) => p.card.name === plan.drawer);
  if (index < 0 || !abilitiesActive(state, bench[index])) return null;
  if (retreatCostOf(state, me, active).cost > 0) return null;
  if (retreatUnavailableReason(state, me, index) !== null) return null;
  const switcher = hand.find((id) => CARD_DB[id].name === 'Switch');
  if (!switcher || !canPlayTrainer(state, me, switcher)) return null;
  const line = bestLine(state, me);
  const switches = line?.steps.some((s) => s.type === 'UseTrainer' && s.cardId === switcher);
  const attacker = [active, ...bench].some(
    (p) => attackerRank(plan, p.card.name) !== null && hasEnergyToAttack(state, p),
  );
  return !switches && attacker ? { type: 'Retreat', player: me, benchIndex: index } : null;
}

/** Whether, after this attachment, the Active has an attack that does damage. */
const IGNITION = 'Ignition Energy';

/**
 * Whether Ignition Energy, attached now, pays for this turn's attack: onto an Active Evolution Pokemon whose best attack
 * then does something and couldn't be paid without it. (A Mega Starmie ex with a Water got it for Nebula Beam and then
 * used Jetting Blow, which the Water pays: 4 of 13 attachments in 40 games.)
 */
function ignitionPays(
  state: GameState,
  me: PlayerId,
  plan: DeckStrategy | null,
  attach: Action & { type: 'AttachEnergy' },
): boolean {
  const { active } = state.players[me];
  if (attach.target !== 'active' || !active?.card.evolvesFrom || state.turnNumber === 1) return false;
  // (An attack that would do nothing: Rocket Feathers with no Supporter to discard.)
  // (Ariana draws them next.)
  if (feathersEnergy(state, me)?.type === 'AttachEnergy') return true;
  if (!hitsWith(state, me, attach)) return false;
  const best = rankedAttacks(applyAction(state, attach), me, plan)[0]?.entry;
  return (
    !!best &&
    !usableAttacks(state, me).some(
      (entry) => entry.index === best.index && entry.benchSource === best.benchSource,
    )
  );
}

function hitsWith(state: GameState, me: PlayerId, attach: Action): boolean {
  const next = applyAction(state, attach);
  return usableAttacks(next, me).some(
    (entry) => estimateAttackDamage(next, me, entry, 'active') > 0,
  );
}

/** Prefer a Basic that gives up fewer Prizes, then the one with the most HP. */
function activeScore(cardId: string): number {
  const card = CARD_DB[cardId];
  const hasAttack = (card.attacks?.length ?? 0) > 0 ? 1 : 0;
  return hasAttack * 100000 - (card.prizeValue ?? 1) * 1000 + (card.hp ?? 0);
}

/**
 * The bot's next setup step, or null when it has nothing to do right now (waiting for the
 * opponent's first-player choice, or already ready). Setup is bookkeeping, so this never searches.
 */
export function chooseSetupAction(state: GameState, me: PlayerId): Action | null {
  const setup = state.setup;
  if (state.phase !== 'setup' || !setup) return null;

  if (state.firstPlayer === null) {
    if (setup.coinWinner !== me) return null;
    const goFirst = planFor(state, me)?.goFirst ?? true;
    return { type: 'ChooseFirst', player: me, first: goFirst ? me : other(me) };
  }

  const stage = setup.stage[me];
  if (stage === 'ready') return null;
  const player = state.players[me];

  if (stage === 'bonus' && setup.bonusDraws[me] > 0) {
    return { type: 'DrawMulliganBonus', player: me, count: setup.bonusDraws[me] };
  }

  const basics = player.hand.filter((id) => isBasicPokemon(CARD_DB[id]));
  if (stage === 'place' && !player.active) {
    const plan = planFor(state, me);
    const preferred = plan?.priorities?.setupActive
      ?.filter((entry) => holds(state, me, plan, entry.when))
      .flatMap((entry) => basics.filter((id) => matches(plan, entry.card, id)))[0];
    const best = preferred ?? basics.reduce((a, b) => (activeScore(b) > activeScore(a) ? b : a));
    return { type: 'SetActive', player: me, cardId: best };
  }
  // Nothing is benched blind: the Bench is judged in the first turn, with a card drawn (and, going second, the
  // opponent's first turn seen), when the dead cards, spare pieces and the Pokemon whose Ability waits for the
  // right moment can all be told apart.
  return { type: 'ConfirmSetup', player: me };
}

export { actingPlayer };

/** Run every setup step the bot can take right now (used when a game is created). */
export function runBotSetup(
  state: GameState,
  me: PlayerId = 'bot',
  record?: (action: Action) => void,
): GameState {
  let current = state;
  for (let guard = 0; guard < 60; guard += 1) {
    const action = chooseSetupAction(current, me);
    if (!action) break;
    const next = applyAction(current, action);
    if (next === current) break;
    record?.(action);
    current = next;
  }
  return current;
}
