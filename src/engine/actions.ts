import './cards/registry';
import { cloneState } from './clone';
import { burnBonus, checkupCounters, poisonBonus } from './checkup';
import { attackDamageDetail, dealAttackDamage, isKnockedOut } from './damage';
import {
  discardStadium,
  flipCoinLogged,
  healDamage,
  isBasicPokemon,
  log,
  other,
  stadiumName,
  inPlay,
  takePrizes,
} from './helpers';
import {
  attackBlock,
  attackCoinGate,
  energyFromHandBlocked,
  handLockReason,
  pruneEffects,
  retreatBlock,
  namedAttackBlock,
} from './lasting';
import { isTechnicalMachine, legacyReduction, prizeReduction, toolsActive, workingTools } from './tools';
import { halvesOf, isLegendaryStadium } from './legendary';
import {
  aceSpecLocked,
  attackCostOf,
  attackLockReason,
  attacksFirstTurn,
  evolvesEarly,
  rainbowDna,
  playLockReason,
  BENCH_LIMIT,
  benchLimitOf,
  canAttackTwice,
  declaredAttack,
  defaultEnergyPayment,
  energyOn,
  onPutOnBench,
  paysEnergyCost,
  retreatCostOf,
  noteActiveHit,
  abilityWorking,
  effectiveHp,
  handReturnBlocked,
  heldTargetFits,
} from './passives';
import {
  abilityExtraPrizes,
  abilityPrizeReduction,
  explodingNeedles,
  faintingSpell,
  knockOutAbilities,
} from './koAbilities';
import {
  hasTag,
  isBasicEnergy,
  isBasicEnergyOfType,
  isItemPokemon,
  removeFromPlay,
} from './helpers';
import { mulberry32Step, shuffle } from './rng';
import { CARD_DB, buildDeck } from '../cards/data';
import { deckProblem } from '../cards/deckRules';
import {
  abilityUnavailableReason,
  activateAbility,
  activateStadiumEffect,
  stadiumEffectUnavailableReason,
  answerOnPlayAbility,
  offerOnPlayAbility,
  offerMoveAbilities,
  handAbilityUnavailableReason,
  activateHandAbility,
} from './abilities';
import {
  clearBenchStatus,
  clearStatus,
  keptWhenEvolving,
  isImmobilized,
  removeStatus,
  recoverUnderFestival,
} from './status';
import {
  beginSearch,
  isValidPick,
  picksAreDistinct,
  picksFitModes,
  searchChoices,
  searchLimits,
  searchWindow,
} from './search';
import {
  applyChoice,
  askBenchTrim,
  askPowerglass,
  ATTACK_EFFECTS,
  ATTACK_PICKS,
  SEARCH_HOOKS,
  beginEvolveChoice,
  deckSearch,
  placeDamageCounters,
  evolveInPlay,
  type AttackContext,
  type AttackEffect,
  darkestImpulse,
  onActivePokemonDamaged,
  popQueuedChoice,
  TRAINER_EFFECTS,
  onEnergyAttachedFromHand,
  swirlingProse,
} from './effects';
import { fossilForm } from './cards/fossils';
import { heldAttachable, validPicks, paysChoiceCost } from './choice';

export { beginSearch, isBasicPokemon, other };
import type {
  CardDef,
  EnergyType,
  GameState,
  KoTrigger,
  PendingAttach,
  PendingChoice,
  PlayerId,
  PlayerState,
  PokemonInPlay,
  SearchFollowUp,
  SetupState,
  TurnFlags,
  Attack,
  AttackRef,
  PendingConfirm,
  ProvidedEnergy,
} from './types';

const HAND_SIZE = 7;
const PRIZE_COUNT = 6;

export type Action =
  | { type: 'PlayBasicToBench'; player: PlayerId; cardId: string }
  | { type: 'AttachEnergy'; player: PlayerId; cardId: string; target: 'active' | number }
  | { type: 'UseTrainer'; player: PlayerId; cardId: string }
  | { type: 'AttachTool'; player: PlayerId; cardId: string; target: 'active' | number }
  | { type: 'UseAbility'; player: PlayerId; target: 'active' | number; abilityIndex: number }
  // An Ability that works while the Pokemon is in the hand (Talonflame ex's Excited Dive)
  | { type: 'UseAbilityFromHand'; player: PlayerId; cardId: string }
  // The effect of the Stadium in play (Community Center), once during each player's turn
  | { type: 'UseStadium'; player: PlayerId }
  | { type: 'Evolve'; player: PlayerId; cardId: string; target: 'active' | number }
  // After a Knock Out (rulebook p.14): the owner chooses a new Active Pokemon from the Bench
  | { type: 'Promote'; player: PlayerId; benchIndex: number }
  | {
      type: 'Attack';
      player: PlayerId;
      attackIndex: number;
      /** The attack is this one of the Benched Pokemon in that slot (Memory Helix). */
      benchSource?: number;
      /** The answer to the attack's optional add-on (asked first when the attack has one). */
      addon?: boolean;
      /** The answer to the attack's own question before it (AttackEffect.picks): indices into its options. */
      picks?: number[];
    }
  | {
      type: 'Retreat';
      player: PlayerId;
      benchIndex: number;
      /**
       * Which attached Energy cards pay the retreat cost, as indices into the Active Pokemon's
       * `energyCards`. Exactly as many as the retreat cost. Omitted: the first ones attached.
       */
      discardEnergy?: number[];
    }
  | { type: 'EndTurn'; player: PlayerId }
  /** `reason: 'time'`: the player's match clock ran out (src/tournament/clock.ts). */
  | { type: 'Concede'; player: PlayerId; reason?: 'time' }
  // Setup (rulebook p.8, p.18)
  | { type: 'ChooseFirst'; player: PlayerId; first: PlayerId }
  | { type: 'SetActive'; player: PlayerId; cardId: string }
  | { type: 'ReturnToHand'; player: PlayerId; target: 'active' | number }
  | { type: 'DrawMulliganBonus'; player: PlayerId; count: number }
  // Answers a deck search (see beginSearch): positions in the deck of the cards to take
  | { type: 'ResolveSearch'; player: PlayerId; picks: number[] }
  // Answers a pending choice of Pokemon / cards (see engine/choice.ts): indices into its options
  | { type: 'ResolveChoice'; player: PlayerId; picks: number[] }
  // Attaches one of the Energy cards a search held (Crispin); the others go to the hand
  | {
      type: 'ResolveAttach';
      player: PlayerId;
      card: number;
      target: 'active' | number;
      /** More held cards attached to the same Pokemon in the same action ("any number" effects only). */
      others?: number[];
    }
  // Ends an attach-any-number effect (Metal Maker) early; the cards not attached go where it says
  | { type: 'FinishAttach'; player: PlayerId }
  // Yes / no for an optional Ability that triggers when a Pokemon is played (Last-Ditch Catch)
  | { type: 'ResolveConfirm'; player: PlayerId; yes: boolean }
  | { type: 'ConfirmSetup'; player: PlayerId };

function emptyPlayer(id: PlayerId): PlayerState {
  return {
    id,
    deck: [],
    hand: [],
    discard: [],
    prizes: [],
    active: null,
    bench: [],
    benchLimit: BENCH_LIMIT,
  };
}

export function freshTurnFlags(): TurnFlags {
  return {
    energyAttached: false,
    attacked: false,
    retreated: false,
    supporterPlayed: false,
    stadiumPlayed: false,
    abilitiesUsed: [],
  };
}

function makePokemon(card: CardDef, state: GameState): PokemonInPlay {
  const pokemon: PokemonInPlay = {
    instanceId: `mon-${state.instanceCounter}`,
    card,
    damageCounters: 0,
    energyCards: [],
    evolvedFrom: [],
    status: [],
    turnPlayed: state.turnNumber,
    tools: [],
    effects: [],
  };
  state.instanceCounter += 1;
  return pokemon;
}

export interface NewGameOptions {
  playerDeck?: string[];
  botDeck?: string[];
  /** A tiebreaker game after both players won at once: the first Prize taken wins. */
  tiebreaker?: boolean;
  deckNames?: GameState['deckNames'];
  /** Open deck lists (the default): each side's list is known to the other, and to the bot. */
  openDeckLists?: boolean;
  /**
   * Who chooses who goes first, in place of the coin flip: in a match of several games, the loser of the
   * previous game (rulings.md, "Best of 3: who goes first").
   */
  firstChooser?: PlayerId;
}

/** Use the supplied deck if it can be played (the views only offer those), otherwise fall back to the starter. */
function resolveDeck(candidate?: string[]): string[] {
  if (!candidate || deckProblem(candidate)) return buildDeck();
  return candidate.filter((id) => id in CARD_DB);
}

export function createInitialState(seed: number, options: NewGameOptions = {}): GameState {
  const state: GameState = {
    players: { player: emptyPlayer('player'), bot: emptyPlayer('bot') },
    turn: 'player',
    turnNumber: 1,
    phase: 'setup',
    winner: null,
    log: [],
    instanceCounter: 0,
    rngState: seed >>> 0,
    seed,
    deckNames: options.deckNames,
    turnFlags: freshTurnFlags(),
    stadium: null,
    stadiumPartner: null,
    stadiumOwner: null,
    firstPlayer: null,
    setup: null,
    knockedOutTurn: { player: null, bot: null },
    tie: false,
    tiebreaker: options.tiebreaker ?? false,
    pendingPromotions: [],
    promotionResume: null,
    pendingSearch: null,
    pendingChoice: null,
    pendingAttach: null,
    pendingConfirm: null,
    playZone: null,
  };

  // 1) Coin flip: the winner chooses who goes first (see ChooseFirst).
  const [flip, nextRng] = mulberry32Step(state.rngState);
  state.rngState = nextRng;
  // (The flip is made even when the loser of the last game chooses, so the rest of the game's randomness is the same.)
  const coinWinner: PlayerId = options.firstChooser ?? (flip < 0.5 ? 'player' : 'bot');
  log(
    state,
    options.firstChooser
      ? `${coinWinner} lost the last game and chooses who goes first.`
      : `${coinWinner} won the coin flip.`,
  );

  // 2) The decks are set down; the hands are drawn once the coin flip's winner has chosen who goes first
  //    (rulebook p.18: flip, choose, then shuffle and draw 7). See ChooseFirst and dealOpeningHands.
  const decks: Record<PlayerId, string[]> = {
    player: resolveDeck(options.playerDeck),
    bot: resolveDeck(options.botDeck),
  };
  if (options.openDeckLists !== false)
    // Frozen: copies of the game share it (see cloneState).
    state.deckLists = Object.freeze({
      player: Object.freeze([...decks.player]),
      bot: Object.freeze([...decks.bot]),
    }) as Record<PlayerId, string[]>;
  state.players.player.deck = decks.player;
  state.players.bot.deck = decks.bot;

  state.setup = {
    coinWinner,
    ...(options.firstChooser ? { loserChooses: true } : {}),
    mulligans: { player: 0, bot: 0 },
    stage: { player: 'place', bot: 'place' },
    bonusDraws: { player: 0, bot: 0 },
  };
  return state;
}

/**
 * Setup shortcut: when the opening hand (after mulligans) has exactly one Basic Pokemon, there is no choice to make,
 * so it is placed as the Active Pokemon at once. It can still be taken back into the hand.
 */
function autoPlaceOnlyBasic(state: GameState, id: PlayerId): void {
  const player = state.players[id];
  if (player.active) return;
  const basics = player.hand.filter((cardId) => isBasicPokemon(CARD_DB[cardId]));
  if (basics.length !== 1) return;
  player.hand.splice(player.hand.indexOf(basics[0]), 1);
  player.active = makePokemon(CARD_DB[basics[0]], state);
  log(
    state,
    `${id} had only one Basic Pokémon and placed ${player.active.card.name} as the Active Pokémon.`,
  );
}

function hasBasicInHand(player: PlayerState): boolean {
  return player.hand.some((id) => isBasicPokemon(CARD_DB[id]));
}

/**
 * Deal 7 cards to each player and resolve mulligans (rulebook p.18): a player with no Basic
 * Pokemon reveals their hand, shuffles it into the deck and draws 7 again until they have one.
 * When both players need a mulligan they simply both start over, so only the difference between
 * their counts matters for the bonus draw.
 */
function dealOpeningHands(state: GameState): Record<PlayerId, number> {
  const ids: PlayerId[] = ['player', 'bot'];
  const mulligans: Record<PlayerId, number> = { player: 0, bot: 0 };
  for (const id of ids) {
    const player = state.players[id];
    player.deck = shuffle(player.deck, state);
    player.hand = player.deck.splice(0, HAND_SIZE);
  }
  // resolveDeck guarantees a Basic Pokemon, so this ends; the cap only guards against bad data.
  for (let round = 0; round < 500; round += 1) {
    const needing = ids.filter((id) => !hasBasicInHand(state.players[id]));
    if (needing.length === 0) break;
    for (const id of needing) {
      const player = state.players[id];
      log(state, `${id} has no Basic Pokémon and takes a mulligan.`);
      player.deck = shuffle([...player.deck, ...player.hand], state);
      player.hand = player.deck.splice(0, HAND_SIZE);
      mulligans[id] += 1;
    }
  }
  return mulligans;
}

export function canPayCost(energy: ProvidedEnergy[], cost: EnergyType[]): boolean {
  const pool = energy.slice();
  const typed = cost.filter((type) => type !== 'Colorless');
  const colorlessNeeded = cost.length - typed.length;
  for (const type of typed) {
    // Its own type first, so an Energy of every type is kept for what nothing else can pay.
    const exact = pool.indexOf(type);
    const either =
      type === 'Psychic' || type === 'Darkness' ? pool.indexOf('PsychicOrDarkness') : -1;
    const index = exact >= 0 ? exact : either >= 0 ? either : pool.indexOf('Any');
    if (index === -1) return false;
    pool.splice(index, 1);
  }
  return pool.length >= colorlessNeeded;
}

/**
 * Draw cards. Only the draw at the start of a turn loses the game when the deck is empty
 * (rulebook p.21); a card effect that asks for more cards than are left just draws what is there.
 */
function drawCards(
  state: GameState,
  player: PlayerState,
  count: number,
  options: { loseIfEmpty?: boolean } = {},
): void {
  for (let i = 0; i < count; i += 1) {
    const card = player.deck.shift();
    if (card === undefined) {
      if (options.loseIfEmpty) {
        state.winner = other(player.id);
        state.phase = 'game-over';
        log(state, `${player.id} has no cards left to draw and loses.`);
      }
      return;
    }
    player.hand.push(card);
  }
}

/** The Prize cards taken for a Knocked Out Pokemon: its value, less what Lillie's Pearl takes off for an attack. */
function prizesFor(
  state: GameState,
  pokemon: PokemonInPlay,
  byAttack: boolean,
  owner: PlayerId,
): number {
  const fewer = byAttack
    ? prizeReduction(state, pokemon, owner) + abilityPrizeReduction(state, pokemon, owner)
    : 0;
  const prizes = knockOutPrizes(state, pokemon, byAttack, owner);
  if (byAttack && legacyReduction(state, pokemon, owner) > 0) {
    // "This effect of your Legacy Energy can't be applied more than once per game."
    (state.legacyUsed ??= {})[owner] = true;
  }
  if (fewer > 0)
    log(
      state,
      `${pokemon.card.name}: ${fewer} fewer Prize card (Lillie's Pearl, Legacy Energy or Legendary Summit).`,
    );
  return prizes;
}

/** The Prize cards a Knock Out of this Pokemon would give as things stand (reads only; the bot plans with it). */
export function knockOutPrizes(
  state: GameState,
  pokemon: PokemonInPlay,
  byAttack = true,
  owner?: PlayerId,
): number {
  const value = (pokemon.card.prizeValue ?? 1) + (byAttack ? (pokemon.extraPrizes ?? 0) : 0);
  return byAttack
    ? Math.max(
        0,
        value -
          prizeReduction(state, pokemon, owner) -
          abilityPrizeReduction(state, pokemon, owner),
      )
    : value;
}

/**
 * Remember a Knock Out and when it was. One during Pokemon Checkup is between turns: it is in nobody's turn, so it has
 * no turn number and doesn't count for "Knocked Out during your opponent's last turn" (Flip the Script).
 */
function noteKnockOut(
  state: GameState,
  owner: PlayerId,
  pokemon: PokemonInPlay,
  byDamage: boolean,
  inCheckup: boolean,
): void {
  if (!inCheckup) state.knockedOutTurn[owner] = state.turnNumber;
  state.knockedOutNames = [
    ...(state.knockedOutNames ?? []),
    {
      player: owner,
      name: pokemon.card.name,
      ...(pokemon.card.type ? { type: pokemon.card.type } : {}),
      ...(inCheckup ? {} : { turn: state.turnNumber }),
      ...(byDamage ? { byAttack: true } : {}),
    },
  ];
}

/** "Knocked Out by damage from an attack": the damage took its last HP, not counters or another effect of the attack. */
const knockedOutByDamage = (pokemon: PokemonInPlay): boolean =>
  !!pokemon.fatalDamage && !pokemon.knockedOutByEffect;

/**
 * Durable Body: a Pokemon that would be Knocked Out by damage from an attack flips a coin; on heads it stays
 * with 10 HP left. Returns true when it was saved.
 */
function durableBodySaves(state: GameState, pokemon: PokemonInPlay): boolean {
  if (!isKnockedOut(pokemon, state) || !knockedOutByDamage(pokemon)) return false;
  // Durable Body, Tenacious Body: the same coin flip.
  const name = ['Durable Body', 'Tenacious Body'].find((n) => abilityWorking(state, pokemon, n));
  if (!name) return false;
  if (flipCoinLogged(state) !== 'heads') return false;
  pokemon.damageCounters = Math.max(0, Math.floor((effectiveHp(state, pokemon) - 10) / 10));
  delete pokemon.fatalDamage;
  log(state, `${pokemon.card.name}'s ${name}: it is not Knocked Out and has 10 HP left.`);
  return true;
}

/**
 * Knock Out the Active Pokemon if it has no HP left (rulebook p.14): it and everything attached go
 * to the discard pile and the opponent takes Prize cards (its `prizeValue`: Mega ex 3, ex 2, else 1).
 * If the owner still has Benched Pokemon they must choose a new Active; that choice is queued in
 * `pendingPromotions`. Win conditions are checked afterwards by `resolveWinners`.
 */
/**
 * Tools that act when their holder is Knocked Out by damage from an attack (Amulet of Hope, Heavy Baton) are
 * queued here, before the Pokémon's cards go to the discard pile; they run once the attack has resolved.
 */
function queueKoTriggers(
  state: GameState,
  victimId: PlayerId,
  pokemon: PokemonInPlay,
  byDamage: boolean,
  active: boolean,
): { cardToHand: boolean } {
  if (!byDamage) return { cardToHand: false };
  const tools = workingTools(state, pokemon);
  const own = state.players[victimId];
  // Diver's Catch (Huntail): when one of your [W] Pokémon is Knocked Out, its Basic [W] Energy go to your hand instead
  // of the discard pile ("you may": always taken, see rulings.md).
  if (
    pokemon.card.type === 'Water' &&
    !handReturnBlocked(state, pokemon) &&
    inPlay(state, victimId).some((found) => abilityWorking(state, found, "Diver's Catch"))
  ) {
    const water = pokemon.energyCards.filter((id) => isBasicEnergyOfType(id, 'Water'));
    if (water.length > 0) {
      pokemon.energyCards = pokemon.energyCards.filter((id) => !water.includes(id));
      own.hand.push(...water);
      log(
        state,
        `Diver's Catch: ${victimId} put ${water.length} Basic Water Energy into their hand.`,
      );
    }
  }
  // Infinite Shadow (Gengar): it goes to your hand instead of the discard pile (its attached cards are discarded).
  const cardToHand =
    abilityWorking(state, pokemon, 'Infinite Shadow') && !handReturnBlocked(state, pokemon);
  if (cardToHand) {
    own.hand.push(pokemon.card.id);
    log(state, `Infinite Shadow: ${victimId} put ${pokemon.card.name} into their hand.`);
  }
  if (abilityWorking(state, pokemon, 'Final Chain')) {
    (state.koTriggers ??= []).push({ kind: 'finalChain', player: victimId });
  }
  if (tools.includes('Amulet of Hope')) {
    (state.koTriggers ??= []).push({ kind: 'amulet', player: victimId });
  }
  if (
    active &&
    tools.includes('Heavy Baton') &&
    state.players[victimId].bench.length > 0 &&
    retreatCostOf(state, victimId, pokemon).cost === 4
  ) {
    const basics = pokemon.energyCards.filter(isBasicEnergy);
    if (basics.length > 0) {
      pokemon.energyCards = pokemon.energyCards.filter((id) => !basics.includes(id));
      (state.koTriggers ??= []).push({ kind: 'baton', player: victimId, cards: basics });
      // They stay with the Pokémon's owner until moved: the held cards, not the discard pile.
    }
  }
  // Exp. Share: a Basic Energy of the Knocked Out Active Pokémon may move to each Benched holder.
  const basics = pokemon.energyCards.filter(isBasicEnergy);
  const holders = own.bench.filter((benched) =>
    workingTools(state, benched).includes('Exp. Share'),
  );
  if (active && state.turn !== victimId && basics.length > 0 && holders.length > 0) {
    (state.koTriggers ??= []).push({
      kind: 'expShare',
      player: victimId,
      cards: basics,
      holders: holders.map((holder) => holder.instanceId),
    });
  }
  return { cardToHand };
}

/** Exp. Share of the next holder: its player may take one of the Energy out of the discard pile onto it. */
function beginExpShare(
  state: GameState,
  trigger: Extract<KoTrigger, { kind: 'expShare' }>,
  then: PendingAttach['then'],
): void {
  const owner = state.players[trigger.player];
  const [holder, ...rest] = trigger.holders;
  // What an earlier holder (or Heavy Baton) took is no longer in the discard pile.
  const cards: string[] = [];
  for (const id of trigger.cards) {
    const at = owner.discard.lastIndexOf(id);
    if (at < 0) continue;
    owner.discard.splice(at, 1);
    cards.push(id);
  }
  const slot = owner.bench.findIndex((benched) => benched.instanceId === holder);
  if (rest.length > 0) (state.koTriggers ??= []).unshift({ ...trigger, holders: rest });
  if (slot < 0 || cards.length === 0) {
    owner.discard.push(...cards);
    return;
  }
  state.pendingAttach = {
    player: trigger.player,
    source: 'Exp. Share',
    cards,
    filter: { supertype: 'Energy', subtype: 'Basic' },
    count: 'one',
    leftover: 'discard',
    used: [],
    fixedTarget: slot,
    optional: true,
    then,
  };
}

/** Start the next queued Knock Out Tool effect, if any; true while one is waiting for an answer. */
function runKoTrigger(state: GameState, attackerId: PlayerId): boolean {
  while (state.koTriggers && state.koTriggers.length > 0) {
    const trigger = state.koTriggers.shift()!;
    const then = { kind: 'afterAttack' as const, player: attackerId };
    if (trigger.kind === 'finalChain') {
      beginSearch(
        state,
        deckSearch(trigger.player, 'Final Chain', {
          filter: {},
          max: 1,
          destination: 'hand',
          then,
        }),
      );
    } else if (trigger.kind === 'amulet') {
      beginSearch(
        state,
        deckSearch(trigger.player, 'Amulet of Hope', {
          filter: {},
          max: 3,
          destination: 'hand',
          then,
        }),
      );
    } else if (trigger.kind === 'expShare') {
      beginExpShare(state, trigger, then);
    } else {
      state.pendingAttach = {
        player: trigger.player,
        source: 'Heavy Baton',
        cards: trigger.cards,
        filter: { supertype: 'Energy', subtype: 'Basic' },
        count: 'any',
        leftover: 'discard',
        used: [],
        limit: 3,
        benchOnly: true,
        optional: true,
        then,
      };
    }
    if (state.pendingSearch || state.pendingAttach) return true;
  }
  return false;
}

function resolveKnockOut(
  state: GameState,
  victimId: PlayerId,
  attackerId: PlayerId,
  /** During an attack of the opponent's Pokemon; `knockedOutByDamage` says whether its damage did it. */
  byAttack = false,
  inCheckup = false,
): boolean {
  const victim = state.players[victimId];
  if (!victim.active || !isKnockedOut(victim.active, state)) return false;
  if (byAttack && durableBodySaves(state, victim.active)) return false;

  const knockedOut = victim.active;
  const byDamage = byAttack && knockedOutByDamage(knockedOut);
  log(state, `${knockedOut.card.name} was knocked out!`);
  const { cardToHand } = queueKoTriggers(state, victimId, knockedOut, byDamage, true);
  victim.discard.push(...knockedOut.evolvedFrom, ...(cardToHand ? [] : [knockedOut.card.id]));
  // Everything attached goes to the discard pile with it.
  victim.discard.push(...knockedOut.energyCards);
  victim.discard.push(...knockedOut.tools);
  // Prize cards and Abilities are judged with it still in play: Mega Gengar ex counts for itself, and Abilities that
  // are switched off (Midnight Fluttering) stay off.
  const prizes = prizesFor(state, knockedOut, byDamage, victimId);
  const abilities = byDamage ? knockOutAbilities(state, knockedOut) : [];
  victim.active = null;
  noteKnockOut(state, victimId, knockedOut, byDamage, inCheckup);

  // Briar: 1 more Prize card when a Tera Pokemon's attack damage did this.
  const briar =
    byDamage && state.turnFlags.briar && state.turnFlags.teraHit === knockedOut.instanceId ? 1 : 0;
  if (briar) log(state, `Briar: ${attackerId} takes 1 more Prize card.`);
  takePrizes(
    state,
    attackerId,
    prizes + briar + abilityExtraPrizes(state, attackerId, knockedOut, byDamage, true),
  );
  if (abilities.includes('Fainting Spell')) faintingSpell(state, attackerId);
  if (abilities.includes('Exploding Needles')) explodingNeedles(state, attackerId);
  if (victim.bench.length > 0 && !state.pendingPromotions.includes(victimId)) {
    state.pendingPromotions.push(victimId);
  }
  return true;
}

/**
 * Knock Out Benched Pokemon that have no HP left (an attack that hits the Bench): each goes to the
 * discard pile with everything attached and the opponent takes its Prize cards.
 */
function resolveBenchKnockOuts(
  state: GameState,
  victimId: PlayerId,
  attackerId: PlayerId,
  byAttack = false,
  inCheckup = false,
): boolean {
  const victim = state.players[victimId];
  let knockedOut = false;
  for (let index = victim.bench.length - 1; index >= 0; index -= 1) {
    const pokemon = victim.bench[index];
    if (!isKnockedOut(pokemon, state)) continue;
    if (byAttack && durableBodySaves(state, pokemon)) continue;
    knockedOut = true;
    const byDamage = byAttack && knockedOutByDamage(pokemon);
    log(state, `${pokemon.card.name} was knocked out!`);
    const { cardToHand } = queueKoTriggers(state, victimId, pokemon, byDamage, false);
    victim.discard.push(
      ...pokemon.evolvedFrom,
      ...(cardToHand ? [] : [pokemon.card.id]),
      ...pokemon.energyCards,
      ...pokemon.tools,
    );
    const prizes = prizesFor(state, pokemon, byDamage, victimId);
    const abilities = byDamage ? knockOutAbilities(state, pokemon) : [];
    victim.bench.splice(index, 1);
    noteKnockOut(state, victimId, pokemon, byDamage, inCheckup);
    takePrizes(
      state,
      attackerId,
      prizes + abilityExtraPrizes(state, attackerId, pokemon, byDamage, false),
    );
    if (abilities.includes('Fainting Spell')) faintingSpell(state, attackerId);
  }
  return knockedOut;
}

/** Knock Outs after an attack's effects: Active and Benched Pokemon of both players. */
function resolveAttackKnockOuts(state: GameState, attackerId: PlayerId): void {
  const opponentId = other(attackerId);
  resolveKnockOut(state, opponentId, attackerId, true);
  resolveKnockOut(state, attackerId, opponentId); // an attack can hurt its own user
  resolveBenchKnockOuts(state, opponentId, attackerId, true);
  resolveBenchKnockOuts(state, attackerId, opponentId);
  // (One that is still in play after all, healed or with its counters moved, starts afresh.)
  for (const pokemon of [...inPlay(state, 'player'), ...inPlay(state, 'bot')])
    delete pokemon.fatalDamage;
  delete state.attacking;
}

/**
 * State-based Knock Outs, checked after every action: a Pokemon (Active or Benched, either player's)
 * whose damage reaches its HP is Knocked Out at once, whatever lowered the HP (Gravity Mountain
 * arriving, an effect ending). The opponent takes the Prize cards and a replacement Active is chosen
 * by the owner; the turn carries on afterwards.
 */
function settleKnockOuts(state: GameState): void {
  if (state.phase === 'game-over' || state.phase === 'setup') return;
  // Team Rocket's Energy on anything but a Team Rocket's Pokemon (put there by an effect) is discarded.
  for (const side of Object.values(state.players)) {
    for (const pokemon of inPlay(state, side.id)) {
      if (pokemon.card.name.startsWith("Team Rocket's ")) continue;
      const gone = pokemon.energyCards.filter((id) => CARD_DB[id]?.name === "Team Rocket's Energy");
      if (gone.length === 0) continue;
      pokemon.energyCards = pokemon.energyCards.filter((id) => !gone.includes(id));
      side.discard.push(...gone);
      log(state, `Team Rocket's Energy was discarded from ${pokemon.card.name}.`);
    }
  }
  let any = false;
  for (const victim of ['player', 'bot'] as const) {
    const taker = other(victim);
    if (resolveKnockOut(state, victim, taker)) any = true;
    if (resolveBenchKnockOuts(state, victim, taker)) any = true;
  }
  if (!any) return;
  if (resolveWinners(state)) return;
  if (state.pendingPromotions.length > 0 && state.phase !== 'promotion') {
    pauseForPromotion(state, { kind: 'continue', player: state.turn });
  }
}

/**
 * An Item or Supporter that is still waiting for choices stays in the play zone; once nothing is
 * pending any more it goes to its owner's discard pile.
 */
function settlePlayZone(state: GameState): void {
  if (
    !state.playZone ||
    state.pendingSearch ||
    state.pendingChoice ||
    state.pendingAttach ||
    state.pendingConfirm
  ) {
    return;
  }
  state.players[state.playZone.player].discard.push(state.playZone.cardId);
  state.playZone = null;
}

/** End a held-cards effect: the cards that were not attached go to the hand or the bottom of the deck. */
function finishAttach(state: GameState, held: PendingAttach): void {
  const owner = state.players[held.player];
  const others = held.cards.filter((_, index) => !held.used.includes(index));
  if (held.leftover === 'hand') {
    owner.hand.push(...others);
    if (others.length > 0) {
      log(
        state,
        `${held.player} put ${others.map((id) => CARD_DB[id].name).join(', ')} into their hand.`,
      );
    }
  } else if (held.leftover === 'discard') {
    owner.discard.push(...others);
  } else if (held.leftover === 'shuffle') {
    // "Shuffle the other cards back into your deck."
    owner.deck = shuffle([...owner.deck, ...others], state);
    log(state, `${held.player} shuffled the other cards back into their deck.`);
  } else {
    // "Shuffle the other cards and put them on the bottom of your deck."
    owner.deck.push(...shuffle(others, state));
    log(state, `${held.player} put ${others.length} cards on the bottom of their deck.`);
  }
  state.pendingAttach = null;
  const next = state.koTriggers?.[0];
  if (held.source === 'Exp. Share' && next?.kind === 'expShare' && next.player === held.player) {
    next.cards = others;
  }
  continueAfter(state, held.then);
}

/** Attach one held Energy card to one of the player's Pokemon (and end the effect when it is done). */
function resolveAttach(
  state: GameState,
  player: PlayerId,
  cardIndex: number,
  target: 'active' | number,
): boolean {
  const held = state.pendingAttach;
  if (!held || held.player !== player || !heldAttachable(held, cardIndex)) return false;
  const owner = state.players[player];
  if (held.benchOnly && target === 'active') return false;
  const pokemon = target === 'active' ? owner.active : owner.bench[target];
  if (!pokemon) return false;
  if (!heldTargetFits(held, pokemon)) return false;
  // "Attach them to 1 of your Pokemon": the one picked gets every card that was found.
  const indices = held.allToOne
    ? held.cards.flatMap((_, index) => (heldAttachable(held, index) ? [index] : []))
    : [cardIndex];
  for (const index of indices) {
    const cardId = held.cards[index];
    pokemon.energyCards.push(cardId);
    held.used.push(index);
    log(state, `${player} attached ${CARD_DB[cardId].name} to ${pokemon.card.name}.`);
    if (held.fromHand) onEnergyAttachedFromHand(state, player, pokemon, cardId);
    if (held.attachCounters) {
      placeDamageCounters(
        state,
        player,
        player,
        target,
        pokemon,
        held.attachCounters,
        null,
        held.source,
      );
    }
  }
  const more = held.cards.some((_, index) => heldAttachable(held, index));
  const full = held.limit !== undefined && held.used.length >= held.limit;
  if (held.count === 'one' || held.allToOne || !more || full) finishAttach(state, held);
  return true;
}

/** Stop attaching early (only for "any number" effects). */
function stopAttach(state: GameState, player: PlayerId): boolean {
  const held = state.pendingAttach;
  if (!held || held.player !== player || (held.count !== 'any' && !held.optional)) return false;
  finishAttach(state, held);
  return true;
}

/** Apply a player's answer to the pending choice. Returns false (changing nothing) if it is illegal. */
function resolveChoice(state: GameState, player: PlayerId, picks: number[]): boolean {
  const choice = state.pendingChoice;
  if (!choice || choice.player !== player || !validPicks(choice, picks)) return false;
  if (choice.energyCost && picks.length > 0 && !paysChoiceCost(state, choice, picks)) return false;
  state.pendingChoice = null;
  applyChoice(state, choice, picks);
  continueAfter(state, choice.then);
  return true;
}

/**
 * The effect that was waiting on this answer may have asked its next question (it inherits the
 * attack continuation); once nothing is pending the attack's turn can end.
 */
function continueAfter(state: GameState, then: PendingChoice['then']): void {
  popQueuedChoice(state); // a choice that was started while another was pending comes next
  const next = state.pendingChoice ?? state.pendingSearch ?? state.pendingAttach;
  if (next) {
    next.then ??= then;
    return;
  }
  if (then?.kind === 'afterAttack') finishAttackStep(state, then.player);
  else if (then?.kind === 'afterTrim') afterAttack(state, then.player);
  else if (then?.kind === 'endTurn') finishTurn(state, then.player);
  else if (then?.kind === 'search') beginSearch(state, then.search);
}

const attackKey = (cardName: string, attack: Attack): string => `${cardName}|${attack.name}`;

/** What an attack effect is told, or null when there is no Active Pokemon on both sides. */
function attackContext(
  state: GameState,
  player: PlayerId,
  attack: Attack,
  addon: boolean,
  picks?: number[],
): AttackContext | null {
  const opponent = other(player);
  const attacker = state.players[player].active;
  const defender = state.players[opponent].active;
  return attacker && defender
    ? { state, player, opponent, attacker, defender, attack, addon, picks }
    : null;
}

function askAddon(
  state: GameState,
  player: PlayerId,
  attack: Attack,
  prompt: string,
  ref: NonNullable<PendingConfirm['attack']>,
): void {
  state.pendingConfirm = { player, source: attack.name, prompt, key: '', slot: 0, attack: ref };
}

/** Backtrack Badge: once during your turn, the [C] Pokémon it is attached to may flip an attack's coins again. */
function badgeAvailable(state: GameState, player: PlayerId): boolean {
  const active = state.players[player].active;
  return (
    !!active &&
    !state.turnFlags.badgeUsed &&
    active.card.type === 'Colorless' &&
    workingTools(state, active).includes('Backtrack Badge')
  );
}

/** Answer to the Backtrack Badge question. Yes: put the game back to before the attack and play it again. */
function answerBacktrackBadge(state: GameState, yes: boolean): void {
  const redo = state.badgeRedo;
  state.pendingConfirm = null;
  state.badgeRedo = undefined;
  if (!redo) return;
  if (!yes) {
    finishAttackStep(state, redo.player);
    return;
  }
  // The same game with the coins to be flipped again: the random numbers and the flips shown carry on.
  const { rngState, coinFlips } = state;
  for (const key of Object.keys(state)) delete (state as unknown as Record<string, unknown>)[key];
  Object.assign(state, redo.snapshot, { rngState, coinFlips });
  state.turnFlags.badgeUsed = true;
  log(state, `${redo.player} used Backtrack Badge: the coin flips are ignored and flipped again.`);
  const active = state.players[redo.player].active;
  const declared =
    active && declaredAttack(state, active, redo.attack.index, redo.attack.benchSource);
  if (!active || !declared) return;
  const effect =
    ATTACK_EFFECTS[attackKey(declared.tool ?? declared.source.card.name, declared.attack)];
  performAttack(state, redo.player, declared.attack, effect, redo.attack.addon, {
    index: redo.attack.index,
    benchSource: redo.attack.benchSource,
    picks: redo.attack.picks,
  });
}

/** Carry an attack out: its damage, then its effects. Its add-on has been decided and paid for. */
function performAttack(
  state: GameState,
  player: PlayerId,
  attack: Attack,
  effect: AttackEffect | undefined,
  addon: boolean,
  /** The declared attack, when Backtrack Badge may offer to flip its coins again, and the answer to its question. */
  declared?: { index: number; benchSource?: number; picks?: number[] },
): void {
  const snapshot = declared && badgeAvailable(state, player) ? cloneState(state) : null;
  const flipsBefore = state.coinFlips?.length ?? 0;
  const context = attackContext(state, player, attack, addon, declared?.picks);
  if (context) {
    const { attacker, defender } = context;
    attacker.attackedTurn = state.turnNumber;
    state.attacking = { instanceId: attacker.instanceId, cardId: attacker.card.id };
    // An attack whose question was never asked (a copied one) takes the answer the bot would give.
    if (effect?.picks && context.picks === undefined) {
      context.picks = effect.picks(context)?.bot ?? [];
    }
    effect?.before?.(context);
    // Some attacks do not simply deal their printed damage (coin flips, bonuses for Energy, ...).
    const base = {
      ...attack,
      ...(effect?.damage ? { damage: effect.damage(context) } : {}),
      ...(effect?.ignoreDefenderEffects ? { ignoreDefenderEffects: true } : {}),
      ...(effect?.ignoreWeakness ? { ignoreWeakness: true } : {}),
      ...(effect?.ignoreResistance ? { ignoreResistance: true } : {}),
      ...(effect?.ignoreWeaknessAndResistance
        ? { ignoreWeakness: true, ignoreResistance: true }
        : {}),
    };
    const { damage, berries } = attackDamageDetail(base, attacker, defender, state);
    dealAttackDamage(state, other(player), defender, damage, berries);
    if (damage > 0) {
      state.attackHits = [...(state.attackHits ?? []), { instanceId: defender.instanceId, damage }];
      log(state, `${attacker.card.name} used ${attack.name} for ${damage} damage.`);
      // Tools that act on this damage (Handheld Fan, Lucky Helmet) wait for the rest of the attack.
      state.damagedByAttack = { attacker: attacker.instanceId, defender: defender.instanceId };
      noteActiveHit(state, attacker, defender);
    } else {
      log(state, `${attacker.card.name} used ${attack.name}.`);
    }
    effect?.after?.(context);
  }
  const flips = (state.coinFlips ?? []).slice(flipsBefore);
  if (snapshot && declared && flips.length > 0 && !state.pendingChoice && !state.pendingSearch) {
    const heads = flips.filter((flip) => flip === 'heads').length;
    delete snapshot.badgeRedo;
    state.badgeRedo = {
      snapshot,
      player,
      attack: { ...declared, addon },
      heads,
      tails: flips.length - heads,
    };
    state.pendingConfirm = {
      player,
      source: 'Backtrack Badge',
      prompt: `The coin flips were ${heads} heads and ${flips.length - heads} tails. Ignore the results and flip again?`,
      key: 'Backtrack Badge',
      slot: 'active',
    };
    return;
  }
  finishAttackStep(state, player);
}

/** Use the attack a copying attack chose, as this attack: "this Pokemon" is the one copying. */
function performCopiedAttack(
  state: GameState,
  player: PlayerId,
  ref: AttackRef,
  addon?: boolean,
): void {
  const card = CARD_DB[ref.cardId];
  const attack = card.attacks![ref.attackIndex];
  const effect = ATTACK_EFFECTS[attackKey(card.name, attack)];
  const context = attackContext(state, player, attack, addon === true);
  if (context && effect?.addon) {
    if (addon === undefined && effect.addon.available(context)) {
      askAddon(state, player, attack, effect.addon.prompt, { index: 0, copied: ref });
      return;
    }
    if (addon && effect.addon.available(context)) effect.addon.pay(context);
  }
  performAttack(state, player, attack, effect, addon === true);
}

/**
 * One step of an attack is done. It may still be asking something (the turn waits), or have chosen
 * another attack to use; otherwise the attack is over. Attacking ends the turn (rulebook p.13).
 */
function finishAttackStep(state: GameState, player: PlayerId): void {
  const waiting = state.pendingChoice ?? state.pendingSearch ?? state.pendingAttach;
  if (waiting) {
    // Knock Outs wait too: they are all resolved together once the attack has fully resolved. With searches
    // chained one after another it is the last of them that ends the attack.
    let last: { then?: SearchFollowUp } = waiting;
    while (last.then?.kind === 'search') last = last.then.search;
    last.then ??= { kind: 'afterAttack', player };
    return;
  }
  const copied = state.copiedAttack;
  if (copied) {
    state.copiedAttack = null;
    performCopiedAttack(state, player, copied);
    return;
  }
  concludeAttack(state, player);
}

/** Put back the Energy an attack discarded from a Pokemon that is still in play (Boomerang Energy). */
function returnEnergy(state: GameState): void {
  for (const { instanceId, cardId, toHand } of state.returningEnergy ?? []) {
    if (toHand) {
      // Nitro Fire Energy: into the hand, whether or not the Pokemon is still in play.
      const side = state.players[toHand];
      const at = side.discard.lastIndexOf(cardId);
      if (at >= 0) {
        side.discard.splice(at, 1);
        side.hand.push(cardId);
        log(state, `${CARD_DB[cardId].name} was put into ${toHand}'s hand.`);
      }
      continue;
    }
    for (const owner of Object.values(state.players)) {
      const pokemon = inPlay(state, owner.id).find((p) => p.instanceId === instanceId);
      const index = owner.discard.lastIndexOf(cardId);
      if (!pokemon || index < 0) continue;
      owner.discard.splice(index, 1);
      pokemon.energyCards.push(cardId);
      log(state, `${CARD_DB[cardId].name} returned to ${pokemon.card.name}.`);
    }
  }
  state.returningEnergy = [];
}

/**
 * An attack and its own effects are done. Now the Tools that act on its damage, then (once they have been
 * answered) the Knock Outs and the end of the turn.
 */
function concludeAttack(state: GameState, attackerId: PlayerId): void {
  // Boomerang Energy comes back after the attack's effects and before Tools look at the damage, so Handheld
  // Fan can move it.
  returnEnergy(state);
  state.spentVoltaic = null;
  const hit = state.damagedByAttack;
  state.damagedByAttack = null;
  if (hit) {
    const find = (owner: PlayerId, id: string) =>
      inPlay(state, owner).find((pokemon) => pokemon.instanceId === id) ?? null;
    const defender = find(other(attackerId), hit.defender);
    if (defender) {
      onActivePokemonDamaged(state, attackerId, find(attackerId, hit.attacker), defender);
    }
    if (state.pendingChoice) {
      state.pendingChoice.then ??= { kind: 'afterAttack', player: attackerId };
      return;
    }
  }
  resolveAttackKnockOuts(state, attackerId);
  if (!resolveWinners(state) && runKoTrigger(state, attackerId)) return;
  afterAttack(state, attackerId);
}

/** How many of the rulebook's win conditions this player currently satisfies (p.8, p.21). */
function winConditions(state: GameState, id: PlayerId): number {
  const me = state.players[id];
  const opponent = state.players[other(id)];
  let count = 0;
  if (me.prizes.length === 0) count += 1; // took the last Prize card
  if (!opponent.active && opponent.bench.length === 0) count += 1; // opponent has no Pokemon left
  // Tiebreaker game: the first player with fewer Prize cards remaining than the other wins.
  if (state.tiebreaker && me.prizes.length < opponent.prizes.length) count += 1;
  return count;
}

/**
 * Decide the game if anyone has won. A player who wins in more ways than the opponent wins
 * outright; if both win the same number of ways the game is a tie (winner null) and a tiebreaker
 * game is played (rulebook p.21). Returns true when the game is over.
 */
function resolveWinners(state: GameState): boolean {
  if (state.phase === 'game-over') return true;
  const player = winConditions(state, 'player');
  const bot = winConditions(state, 'bot');
  if (player === 0 && bot === 0) return false;
  state.phase = 'game-over';
  state.pendingPromotions = [];
  state.promotionResume = null;
  if (player === bot) {
    state.tie = true;
    state.winner = null;
    log(state, 'Both players won at the same time: tiebreaker game.');
  } else {
    state.winner = player > bot ? 'player' : 'bot';
    log(state, `${state.winner} wins!`);
  }
  return true;
}

/**
 * A card effect (Scoop Up Cyclone, Teleporter) that took a Pokemon away without a Knock Out: a player left with no
 * Pokemon in play loses, one with no Active Pokemon but a Bench chooses a new one.
 */
function settleEmptiedBoard(state: GameState): void {
  if (state.phase !== 'main') return;
  const empty = Object.values(state.players).some(
    (side) => !side.active && side.bench.length === 0,
  );
  if (!empty && state.pendingPromotions.length === 0) return;
  if (resolveWinners(state)) return;
  if (state.pendingPromotions.length > 0) {
    pauseForPromotion(state, { kind: 'continue', player: state.turn });
  }
}

/**
 * Pokemon Checkup (rulebook p.15), run after every turn for BOTH players' Active Pokemon, in this
 * order: Poisoned, Burned, Asleep, Paralyzed. Knock Outs are resolved afterwards. `endingPlayer`
 * just finished their turn: their Pokemon are checked first, and only their Paralyzed Pokemon
 * recover (a Pokemon recovers after its owner's next turn).
 */
function pokemonCheckup(state: GameState, endingPlayer: PlayerId): void {
  recoverUnderFestival(state); // an attack may just have given Energy to a Pokemon with a condition
  const order: PlayerId[] = [endingPlayer, other(endingPlayer)];
  const actives = () =>
    order.flatMap((id) => {
      const pokemon = state.players[id].active;
      return pokemon ? [{ id, pokemon }] : [];
    });

  // Only announce the checkup when there is something to check (a Special Condition in play).
  if (actives().some(({ pokemon }) => pokemon.status.length > 0)) log(state, 'Pokémon Checkup.');

  for (const { id, pokemon } of actives()) {
    if (pokemon.status.includes('Poisoned')) {
      // Perilous Jungle: 2 more damage counters on each Poisoned non-[D] Pokemon.
      const jungle =
        stadiumName(state) === 'Perilous Jungle' && pokemon.card.type !== 'Darkness' ? 2 : 0;
      // Poison Fang, Pernicious Poison: more damage counters than the usual 1.
      const counters = (pokemon.poisonCounters ?? 1) + jungle;
      pokemon.damageCounters += counters;
      log(state, `${id}'s ${pokemon.card.name} is hurt by poison (${counters * 10} damage).`);
      poisonBonus(state, id, pokemon);
    }
  }
  for (const { id, pokemon } of actives()) {
    if (pokemon.status.includes('Burned')) {
      pokemon.damageCounters += 2;
      log(state, `${id}'s ${pokemon.card.name} is hurt by its burn (20 damage).`);
      burnBonus(state, id, pokemon);
      if (flipCoinLogged(state) === 'heads') {
        removeStatus(pokemon, 'Burned');
        log(state, `${id}'s ${pokemon.card.name} recovered from its burn.`);
      } else {
        log(state, `${id}'s ${pokemon.card.name} is still burned.`);
      }
    }
  }
  for (const { id, pokemon } of actives()) {
    if (pokemon.status.includes('Asleep')) {
      if (flipCoinLogged(state) === 'heads') {
        removeStatus(pokemon, 'Asleep');
        log(state, `${id}'s ${pokemon.card.name} woke up.`);
      } else {
        log(state, `${id}'s ${pokemon.card.name} is still asleep.`);
      }
    }
  }
  for (const { id, pokemon } of actives()) {
    if (id === endingPlayer && pokemon.status.includes('Paralyzed')) {
      removeStatus(pokemon, 'Paralyzed');
      log(state, `${id}'s ${pokemon.card.name} is no longer paralyzed.`);
    }
  }

  checkupCounters(state);
  // Active and Benched alike (Freezing Shroud, Sand Stream), before the next turn begins.
  for (const id of order) resolveKnockOut(state, id, other(id), false, true);
  for (const id of order) resolveBenchKnockOuts(state, id, other(id), false, true);
}

/** The opponent's turn begins: it passes to them, flags reset, and they draw a card. */
function startNextTurn(state: GameState, endedPlayer: PlayerId): void {
  const opponentId = other(endedPlayer);
  state.turn = opponentId;
  state.turnNumber += 1;
  state.turnFlags = freshTurnFlags();
  pruneEffects(state); // lasting attack effects whose last turn was the one that just ended
  log(state, `${opponentId}'s turn.`);
  drawCards(state, state.players[opponentId], 1, { loseIfEmpty: true });
}

/** Wait for the players in `pendingPromotions` to choose, then carry on with `resume`. */
function pauseForPromotion(
  state: GameState,
  resume: { kind: 'checkup' | 'nextTurn' | 'continue'; player: PlayerId },
): void {
  state.phase = 'promotion';
  state.promotionResume = resume;
}

/**
 * After an attack's Knock Outs (or a Confused Pokemon hurting itself): decide the game, let the
 * owner choose a new Active, then go on to Pokemon Checkup (rulebook p.14).
 */
function afterAttack(state: GameState, attackerId: PlayerId): void {
  if (resolveWinners(state)) return;
  // The Knock Outs are done: a player who lost their last Tera Pokemon cuts their Bench before anything else.
  if (trimBenches(state, state.turn)) {
    state.pendingChoice!.then = { kind: 'afterTrim', player: attackerId };
    return;
  }
  if (state.pendingPromotions.length > 0) {
    pauseForPromotion(state, { kind: 'checkup', player: attackerId });
    return;
  }
  endAfterAttack(state, attackerId);
}

/** The attack is settled: ask about a second one (Festival Lead), otherwise the turn ends. */
function endAfterAttack(state: GameState, attackerId: PlayerId): void {
  if (!offerSecondAttack(state, attackerId)) finishTurn(state, attackerId);
}

/**
 * Festival Lead: ask at once whether to use the same attack again. Nothing else can be done in between, and
 * only if the Pokemon that attacked is still the Active one and could use it.
 */
function offerSecondAttack(state: GameState, player: PlayerId): boolean {
  const { attackUsed: used, secondAttack, attacked } = state.turnFlags;
  const active = state.players[player].active;
  if (!used || secondAttack || !active || active.instanceId !== used.instanceId) return false;
  if (!canAttackTwice(state, active) || !state.players[other(player)].active) return false;
  state.turnFlags.attacked = false;
  const unavailable = attackUnavailableReason(state, player, used.index, used.benchSource);
  state.turnFlags.attacked = attacked;
  const attack = declaredAttack(state, active, used.index, used.benchSource)?.attack;
  if (unavailable !== null || !attack) return false;
  state.pendingConfirm = {
    player,
    source: attack.name,
    prompt: 'Festival Lead: this Pokémon may use the attack a second time. If not, your turn ends.',
    key: '',
    slot: 'active',
    attack: { index: used.index, benchSource: used.benchSource, again: true },
  };
  return true;
}

/**
 * Mark a Pokemon that this action moved from the Bench to the Active Spot during its owner's own turn
 * (retreating, a switch, a promotion). The opponent's turn and the Pokemon Checkup don't count.
 */
function noteMoveToActive(before: GameState, after: GameState): void {
  if (before.turn !== after.turn || before.promotionResume?.kind === 'nextTurn') return;
  const now = after.players[after.turn].active;
  if (now && before.players[after.turn].bench.some((p) => p.instanceId === now.instanceId)) {
    now.movedActiveTurn = after.turnNumber;
  }
}

/** Set each player's Bench capacity from what is in play. */
function updateBenchLimits(state: GameState): void {
  for (const id of ['player', 'bot'] as const)
    state.players[id].benchLimit = benchLimitOf(state, id);
}

/**
 * A Bench holding more than its capacity is cut down by its owner (Area Zero Underdepths leaving, or their
 * last Tera Pokemon leaving), `first` before the other. Asks the first such player; true if it asked.
 */
function trimBenches(state: GameState, first: PlayerId): boolean {
  updateBenchLimits(state);
  if (state.phase === 'game-over' || state.phase === 'setup') return false;
  for (const player of [first, other(first)]) {
    const { bench, benchLimit } = state.players[player];
    if (bench.length > benchLimit) {
      askBenchTrim(state, player, bench.length - benchLimit);
      return true;
    }
  }
  return false;
}

/**
 * End `player`'s turn: Pokemon Checkup (and its Knock Outs), then the opponent's turn begins.
 * If a Knock Out at the checkup needs a replacement Active, pause until it is chosen.
 */
function finishTurn(state: GameState, player: PlayerId): void {
  // "At the end of your turn" comes before the Pokemon Checkup.
  if (!state.turnFlags.powerglassAsked) {
    state.turnFlags.powerglassAsked = true;
    askPowerglass(state, player);
    if (state.pendingChoice) {
      state.pendingChoice.then = { kind: 'endTurn', player };
      return;
    }
  }
  // Ignition Energy: "discard it at the end of your turn."
  for (const pokemon of inPlay(state, player)) {
    const gone = pokemon.energyCards.filter((id) => CARD_DB[id]?.name === 'Ignition Energy');
    if (gone.length === 0) continue;
    pokemon.energyCards = pokemon.energyCards.filter((id) => !gone.includes(id));
    state.players[player].discard.push(...gone);
    log(state, `${gone.length} Ignition Energy was discarded from ${pokemon.card.name}.`);
  }
  // The Technical Machines: "discard it at the end of your turn" (not while Jamming Tower switches Tools off).
  if (toolsActive(state)) {
    for (const pokemon of inPlay(state, player)) {
      const used = pokemon.tools.filter(isTechnicalMachine);
      if (used.length === 0) continue;
      pokemon.tools = pokemon.tools.filter((id) => !isTechnicalMachine(id));
      state.players[player].discard.push(...used);
      log(state, `${used.map((id) => CARD_DB[id].name).join(', ')} was discarded from ${pokemon.card.name}.`);
    }
  }
  // Intense Kiss, Corrosive Sludge: "At the end of your opponent's next turn, discard the Defending Pokémon".
  for (const pokemon of inPlay(state, player)) {
    const due = (pokemon.effects ?? []).some(
      (effect) =>
        effect.kind === 'discardAtEndOfTurn' &&
        effect.from <= state.turnNumber &&
        state.turnNumber <= effect.until,
    );
    if (due) removeFromPlay(state, player, pokemon, 'discard');
  }
  pokemonCheckup(state, player);
  if (resolveWinners(state)) return;
  if (state.pendingPromotions.length > 0) {
    pauseForPromotion(state, { kind: 'nextTurn', player });
    return;
  }
  startNextTurn(state, player);
}

/** Whether the player has both halves of this Legendary Stadium in their hand. */
function legendaryPairInHand(state: GameState, player: PlayerId, cardId: string): boolean {
  const halves = halvesOf(cardId);
  if (!halves) return false;
  const hand = state.players[player].hand;
  return hand.includes(halves[0]) && hand.includes(halves[1]);
}

export type TrainerKind = 'Item' | 'Supporter' | 'Stadium' | 'Tool';

export function trainerKind(card: CardDef): TrainerKind {
  const subtypes = card.subtypes ?? [];
  if (subtypes.includes('Supporter')) return 'Supporter';
  if (subtypes.includes('Stadium')) return 'Stadium';
  if (subtypes.includes('Tool')) return 'Tool';
  return 'Item';
}

/**
 * Whether this player can attack right now (rulebook p.9, p.13). The player who goes first skips
 * the attack step of their first turn, which is always turn number 1.
 */
export function canAttack(state: GameState, player: PlayerId): boolean {
  const active = state.players[player].active;
  return (
    state.phase === 'main' &&
    state.turn === player &&
    !state.turnFlags.attacked &&
    (state.turnNumber !== 1 || firstTurnAttackExists(state, player)) &&
    active !== null &&
    !isImmobilized(active) && // Asleep and Paralyzed Pokemon cannot attack
    attackBlock(state, active) === null && // nor one under "can't attack" (Eon Blade)
    attackLockReason(state, player, active) === null
  );
}

/** "If you go first, you can use this attack during your first turn" (Quick Gift, Precocious Evolution, ...). */
function isFirstTurnAttack(
  state: GameState,
  player: PlayerId,
  attackIndex: number,
  benchSource?: number,
): boolean {
  const active = state.players[player].active;
  const declared = active ? declaredAttack(state, active, attackIndex, benchSource) : null;
  if (active && declared && attacksFirstTurn(state, active)) return true;
  return declared
    ? ATTACK_EFFECTS[`${declared.tool ?? declared.source.card.name}|${declared.attack.name}`]
        ?.firstTurn === true
    : false;
}

function firstTurnAttackExists(state: GameState, player: PlayerId): boolean {
  return [0, 1, 2, 3].some((index) => isFirstTurnAttack(state, player, index));
}

/** Why this player cannot use that attack right now, or null if they can (rulebook p.9, p.13, p.15). */
export function attackUnavailableReason(
  state: GameState,
  player: PlayerId,
  attackIndex: number,
  benchSource?: number,
): string | null {
  if (state.phase !== 'main' || state.turn !== player) return 'Not your turn';
  if (state.turnNumber === 1 && !isFirstTurnAttack(state, player, attackIndex, benchSource))
    return "The first player can't attack on their first turn";
  const active = state.players[player].active;
  if (!active) return 'No Active Pokémon';
  if (isImmobilized(active)) {
    return `${active.status.includes('Asleep') ? 'Asleep' : 'Paralyzed'} Pokémon can't attack`;
  }
  const blocked = attackBlock(state, active) ?? attackLockReason(state, player, active);
  if (blocked) return blocked;
  if (state.turnFlags.attacked) return 'Already attacked this turn';
  const declared = declaredAttack(state, active, attackIndex, benchSource);
  if (!declared) return 'No such attack';
  const { attack } = declared;
  const named = namedAttackBlock(state, active, attack.name);
  if (named) return named;
  const own = ATTACK_EFFECTS[
    // (Memory Helix: the effect is keyed by the Pokemon it is borrowed from.)
    attackKey(declared.tool ?? declared.source.card.name, attack)
  ]?.unavailable?.(state, player);
  if (own) return own;
  if (!canPayCost(energyOn(state, active), attackCostOf(state, active, attack))) {
    return 'Not enough Energy';
  }
  return null;
}

/** Why this player cannot retreat to that Benched Pokemon right now, or null if they can (p.12). */
export function retreatUnavailableReason(
  state: GameState,
  player: PlayerId,
  benchIndex: number,
): string | null {
  if (state.phase !== 'main' || state.turn !== player) return 'Not your turn';
  if (state.turnFlags.retreated) return 'Already retreated this turn';
  const owner = state.players[player];
  const active = owner.active;
  if (!active || !owner.bench[benchIndex]) return 'Nothing to switch with';
  if (isItemPokemon(active.card)) return `${active.card.name} can't retreat`;
  if (isImmobilized(active)) {
    return `${active.status.includes('Asleep') ? 'Asleep' : 'Paralyzed'} Pokémon can't retreat`;
  }
  const stuck = retreatBlock(state, active);
  if (stuck) return stuck;
  const cost = retreatCostOf(state, player, active).cost;
  if (energyOn(state, active).length < cost) return `Needs ${cost} Energy to retreat`;
  return null;
}

/**
 * Whether this hand card can evolve that Pokemon right now (rulebook p.11):
 *  - it is an Evolution card whose "Evolves from" name exactly matches the target's current card;
 *  - the target has been in play since the start of this turn (not newly played or just evolved);
 *  - neither player may evolve on that player's first turn (turn 1 and turn 2).
 */
export function canEvolve(
  state: GameState,
  player: PlayerId,
  cardId: string,
  target: 'active' | number,
): boolean {
  if (state.phase !== 'main' || state.turn !== player) return false;
  const owner = state.players[player];
  if (!owner.hand.includes(cardId)) return false;
  const card = CARD_DB[cardId];
  if (!card || card.supertype !== 'Pokemon' || !card.evolvesFrom) return false;
  if (handLockReason(state, player, 'evolve')) return false;
  if (playLockReason(state, player, card)) return false;
  const pokemon = target === 'active' ? owner.active : owner.bench[target];
  if (!pokemon) return false;
  if (pokemon.card.name !== card.evolvesFrom && !rainbowDna(state, pokemon, card)) return false;
  // Boosted Evolution, Fighting Roar: it may evolve on the first turn and the turn it was played.
  if (evolvesEarly(state, player, pokemon)) return true;
  if (state.turnNumber <= 2) return false;
  // Forest of Vitality: a [G] Pokemon may evolve into a [G] Pokemon the turn it was played (or evolved), after
  // each player's first turn, which is ruled out above.
  const forest =
    stadiumName(state) === 'Forest of Vitality' &&
    pokemon.card.type === 'Grass' &&
    card.type === 'Grass';
  return forest || pokemon.turnPlayed < state.turnNumber;
}

/**
 * Why this player cannot play this Trainer card from hand with UseTrainer right now, or null if they
 * can (rulebook p.12): Items any number of times; one Supporter per turn, never by the first player on
 * their first turn; one Stadium per turn, not one with the same name as the Stadium in play. Pokemon
 * Tools are attached with AttachTool instead.
 */
/** Genesect's ACE Nullifier stops the opponent playing, attaching or using ACE SPEC cards from their hand. */
export function isAceSpecBlocked(state: GameState, player: PlayerId, cardId: string): boolean {
  const card = CARD_DB[cardId];
  return Boolean(card) && hasTag(card, 'ACE SPEC') && aceSpecLocked(state, player);
}

/**
 * Quaking Fist: a Trainer card used from the hand needs heads. On tails it is discarded instead (it was taken from the
 * hand already), and counts as the turn's Supporter or Stadium. Returns true when that happened.
 */
function trainerFlipFails(state: GameState, player: PlayerId, card: CardDef): boolean {
  const locked = handLockReason(state, player, 'trainerFlip');
  if (!locked || flipCoinLogged(state) === 'heads') return false;
  state.players[player].discard.push(card.id);
  if (trainerKind(card) === 'Supporter') {
    state.turnFlags.supporterPlayed = true;
    state.turnFlags.supporterName = card.name;
  }
  if (trainerKind(card) === 'Stadium') state.turnFlags.stadiumPlayed = true;
  log(
    state,
    `${player} flipped tails: ${card.name} was discarded instead (${locked.replace(/.*\(|\)$/g, '')}).`,
  );
  return true;
}

export function trainerUnavailableReason(
  state: GameState,
  player: PlayerId,
  cardId: string,
): string | null {
  if (state.phase !== 'main' || state.turn !== player) return 'Not your turn';
  if (!state.players[player].hand.includes(cardId)) return 'Not in your hand';
  const card = CARD_DB[cardId];
  if (!card || card.supertype !== 'Trainer') return 'Not a Trainer card';
  if (isAceSpecBlocked(state, player, cardId)) return "Can't play ACE SPEC cards (ACE Nullifier)";
  const kind = trainerKind(card);
  const forbidden = playLockReason(state, player, card);
  if (forbidden) return forbidden;
  if (kind === 'Item' || kind === 'Supporter' || kind === 'Stadium') {
    const locked = handLockReason(state, player, kind);
    if (locked) return locked;
  }
  let reason: string | null;
  switch (trainerKind(card)) {
    case 'Item':
      reason = null;
      break;
    case 'Supporter':
      if (state.turnNumber === 1 && !TRAINER_EFFECTS[card.name]?.firstTurnSupporter) {
        reason = "The first player can't play a Supporter on their first turn";
      } else {
        reason = state.turnFlags.supporterPlayed ? 'Already played a Supporter this turn' : null;
      }
      break;
    case 'Stadium':
      if (state.turnFlags.stadiumPlayed) reason = 'Already played a Stadium this turn';
      else if (stadiumName(state) === card.name) {
        reason = 'A Stadium with the same name is already in play';
      } else if (isLegendaryStadium(card) && !legendaryPairInHand(state, player, cardId)) {
        // Legendary Stadiums are played as a pair: both halves, from the hand, at once.
        reason = 'You need both halves of this Legendary Stadium in your hand';
      } else {
        reason = null;
      }
      break;
    case 'Tool':
      return 'Attach a Tool to a Pokémon instead';
  }
  // "You can use this card only if ...": the card's own conditions.
  return reason ?? TRAINER_EFFECTS[card.name]?.unavailable?.(state, player) ?? null;
}

/** Whether this player can play this Trainer card from hand with UseTrainer right now. */
export function canPlayTrainer(state: GameState, player: PlayerId, cardId: string): boolean {
  return trainerUnavailableReason(state, player, cardId) === null;
}

/**
 * How many Pokemon Tools a Pokemon can have attached (rulebook p.12: one). A rare card effect can
 * allow a second, which is why attached Tools are a list; none of the cards implemented raise it yet.
 */
export function toolLimit(pokemon: PokemonInPlay): number {
  void pokemon; // card effects that grant extra Tool slots will look at the Pokemon here
  return 1;
}

/** Whether this player can attach this Pokemon Tool to that Pokemon right now. */
export function canAttachTool(
  state: GameState,
  player: PlayerId,
  cardId: string,
  target: 'active' | number,
): boolean {
  if (state.phase !== 'main' || state.turn !== player) return false;
  const owner = state.players[player];
  if (!owner.hand.includes(cardId)) return false;
  const card = CARD_DB[cardId];
  if (!card || card.supertype !== 'Trainer' || trainerKind(card) !== 'Tool') return false;
  if (isAceSpecBlocked(state, player, cardId) || playLockReason(state, player, card)) return false;
  const pokemon = target === 'active' ? owner.active : owner.bench[target];
  return Boolean(pokemon) && pokemon!.tools.length < toolLimit(pokemon!);
}

/** Whether this player can attach this Energy card from hand to that Pokemon right now (once per turn). */
export function canAttachEnergy(
  state: GameState,
  player: PlayerId,
  cardId: string,
  target: 'active' | number,
): boolean {
  if (isAceSpecBlocked(state, player, cardId)) return false;
  if (state.phase !== 'main' || state.turn !== player || state.turnFlags.energyAttached)
    return false;
  const owner = state.players[player];
  if (!owner.hand.includes(cardId) || CARD_DB[cardId]?.supertype !== 'Energy') return false;
  const pokemon = target === 'active' ? owner.active : owner.bench[target];
  // Team Rocket's Energy can only be attached to a Team Rocket's Pokemon.
  if (
    CARD_DB[cardId].name === "Team Rocket's Energy" &&
    !pokemon?.card.name.startsWith("Team Rocket's ")
  ) {
    return false;
  }
  return Boolean(pokemon) && !energyFromHandBlocked(state, pokemon!);
}

/** Hero's Spirit (Palafin ex): it is put into play only with Palafin's Zero to Hero. */
const onlyByEffect = (card: CardDef): boolean =>
  (card.abilities ?? []).some((ability) => ability.name === "Hero's Spirit");

/**
 * Whether this player can put this Basic Pokemon from hand onto their Bench right now: during their
 * turn, or while they are placing their Bench during setup; and only while there is room.
 */
export function canPlayBasicToBench(state: GameState, player: PlayerId, cardId: string): boolean {
  const inMain = state.phase === 'main' && state.turn === player;
  if (!inMain && !activeSetup(state, player)) return false;
  const owner = state.players[player];
  const card = CARD_DB[cardId];
  return (
    owner.hand.includes(cardId) &&
    Boolean(card) &&
    isBasicPokemon(card) &&
    !onlyByEffect(card) &&
    owner.bench.length < owner.benchLimit &&
    !playLockReason(state, player, card)
  );
}

/** Whether this player can make this Basic Pokemon their Active during setup (before Prizes are set). */
export function canSetActive(state: GameState, player: PlayerId, cardId: string): boolean {
  if (activeSetup(state, player)?.stage[player] !== 'place') return false;
  const card = CARD_DB[cardId];
  // Explosiveness (Cinderace): it may be put face down in the Active Spot while setting up.
  const explosive = (card?.abilities ?? []).some((ability) => ability.name === 'Explosiveness');
  return (
    state.players[player].hand.includes(cardId) &&
    Boolean(card) &&
    ((isBasicPokemon(card) && !onlyByEffect(card)) || explosive)
  );
}

/** The setup state, if this player may place cards right now (after the first-player choice). */
function activeSetup(state: GameState, player: PlayerId): SetupState | null {
  if (state.phase !== 'setup' || state.firstPlayer === null || !state.setup) return null;
  return state.setup.stage[player] === 'ready' ? null : state.setup;
}

/** Both players are ready: the game begins and the first player takes their first turn. */
function beginGame(state: GameState): void {
  const first = state.firstPlayer ?? 'player';
  state.phase = 'main';
  state.turn = first;
  state.turnNumber = 1;
  state.turnFlags = freshTurnFlags();
  state.setup = null;
  log(state, `${first} goes first.`);
  drawCards(state, state.players[first], 1, { loseIfEmpty: true });
}

const SEARCH_DESTINATION_TEXT = {
  hand: 'to their hand',
  bench: 'to the Bench',
  discard: 'to the discard pile',
  top: 'on top of their deck',
  hold: 'from their deck',
  attach: 'from their deck to attach',
  evolve: 'from their deck to evolve a Pokémon',
  swap: 'from their deck',
} as const;

/** Apply a player's answer to the pending search. Returns false (changing nothing) if it is illegal. */
function resolveSearch(state: GameState, player: PlayerId, picks: number[]): boolean {
  const search = state.pendingSearch;
  if (!search || search.player !== player) return false;
  // (Accompanying Flute looks at the opponent's deck and benches from it for them.)
  const deckOwner = search.deckOwner ?? player;
  const owner = state.players[deckOwner];
  const window = searchWindow(owner.deck.length, search.scope);
  const { min, max } = searchLimits(state, search);
  const unique = new Set(picks);
  if (unique.size !== picks.length || picks.length < min || picks.length > max) return false;
  if (search.allOrNothing && picks.length > 0 && picks.length < max) return false;
  if (!picksAreDistinct(state, search, picks)) return false;
  if (
    !picksFitModes(
      search,
      picks.map((index) => owner.deck[index]),
    )
  )
    return false;
  if (!picks.every((i) => window.includes(i) && isValidPick(CARD_DB[owner.deck[i]], search))) {
    return false;
  }

  const taken = picks.map((i) => owner.deck[i]);
  const looked = window.filter((i) => !unique.has(i)).map((i) => owner.deck[i]);
  owner.deck = owner.deck.filter((_, i) => !unique.has(i));

  if (search.destination === 'hand') owner.hand.push(...taken);
  else if (search.destination === 'discard') owner.discard.push(...taken);
  else if (search.destination === 'top') owner.deck.unshift(...taken);
  else if (search.destination === 'hold') {
    // Two cards are held for the effect to place; one card just goes to the hand.
    if (taken.length >= 2) {
      state.pendingAttach = {
        player,
        source: search.source,
        cards: taken,
        filter: {},
        count: 'one',
        leftover: 'hand',
        used: [],
        then: search.then,
      };
    } else {
      owner.hand.push(...taken);
    }
  } else if (search.destination === 'swap') {
    // The cards are handed to the search's hook below (Palafin's Zero to Hero).
  } else if (search.destination === 'evolve' && search.attachTo !== undefined) {
    // The Pokemon is already chosen (Grand Tree): evolve it, and stop a follow-up search if nothing was found.
    for (const cardId of taken) evolveInPlay(state, player, search.attachTo, cardId, search.source);
    // (Evo-Powder's next search is for another Pokemon and still comes.)
    if (
      taken.length === 0 &&
      search.then?.kind === 'search' &&
      search.then.search.attachTo === search.attachTo
    )
      search.then = undefined;
  } else if (search.destination === 'evolve') {
    for (const cardId of taken)
      beginEvolveChoice(state, player, search.source, cardId, search.then);
  } else if (search.destination === 'attach') {
    const target =
      search.attachTo === undefined
        ? null
        : search.attachTo === 'active'
          ? owner.active
          : owner.bench[search.attachTo];
    if (search.attachEach) {
      taken.forEach((cardId, i) => {
        const slot = search.attachEach![i];
        const pokemon = slot === 'active' ? owner.active : owner.bench[slot];
        if (!pokemon) return;
        pokemon.energyCards.push(cardId);
        log(state, `${player} attached ${CARD_DB[cardId].name} to ${pokemon.card.name}.`);
      });
    } else if (target && search.attachTool) {
      // Farfetch'd's Impromptu Carrier: the Tool found goes on the Pokémon.
      target.tools.push(...taken);
      log(
        state,
        `${player} attached ${taken.map((id) => CARD_DB[id].name).join(', ')} to ${target.card.name}.`,
      );
    } else if (target) {
      target.energyCards.push(...taken);
      log(
        state,
        `${player} attached ${taken.map((id) => CARD_DB[id].name).join(', ')} to ${target.card.name}.`,
      );
    } else if (taken.length > 0) {
      // No Pokemon named yet: held for the player to place, one card by one.
      state.pendingAttach = {
        player,
        source: search.source,
        cards: taken,
        filter: {},
        count: taken.length > 1 && !search.attachOne ? 'any' : 'one',
        leftover: 'hand',
        used: [],
        ...(search.attachRule ? { targetRule: search.attachRule } : {}),
        ...(search.attachBench ? { benchOnly: true } : {}),
        ...(search.attachType ? { targetType: search.attachType } : {}),
        ...(search.attachTypes ? { targetTypes: search.attachTypes } : {}),
        ...(search.attachPrefix ? { targetPrefix: search.attachPrefix } : {}),
        ...(search.attachOne ? { allToOne: true } : {}),
        ...(search.attachCounters ? { attachCounters: search.attachCounters } : {}),
        then: search.then,
      };
    }
  } else {
    for (const cardId of taken) {
      // Fossil Quarry puts Antique Items on the Bench as the Pokémon they are in play.
      const found = CARD_DB[cardId];
      const benched = makePokemon(found.supertype === 'Trainer' ? fossilForm(found) : found, state);
      owner.bench.push(benched);
      onPutOnBench(state, deckOwner, benched);
    }
  }

  if (search.rest === 'bottom') {
    // The cards that were looked at and not taken go to the bottom, in the order they were.
    for (const cardId of looked) owner.deck.splice(owner.deck.lastIndexOf(cardId), 1);
    owner.deck.push(...looked);
  } else if (search.rest === 'shuffleBottom' || search.rest === 'discard') {
    // "Shuffle the other cards and put them on the bottom" / "Discard the other cards".
    for (const cardId of looked) owner.deck.splice(owner.deck.lastIndexOf(cardId), 1);
    if (search.rest === 'discard') {
      owner.discard.push(...looked);
      if (looked.length > 0) {
        log(state, `${player} discarded ${looked.map((id) => CARD_DB[id].name).join(', ')}.`);
      }
    } else {
      owner.deck.push(...shuffle(looked, state));
    }
  } else if (search.rest === 'shuffle') {
    // "Shuffle your deck, then put those cards on top of it": the cards put there stay there.
    const onTop = search.destination === 'top' ? taken.length : 0;
    owner.deck = [...owner.deck.slice(0, onTop), ...shuffle(owner.deck.slice(onTop), state)];
  }
  if (search.destination === 'top' && taken.length > 0) {
    owner.stacked = { deck: owner.deck.slice(), count: taken.length };
  }

  // What went to the hand stays hidden; cards put into play or the discard pile are public.
  const count = taken.length;
  let message = `${player} took ${count === 0 ? 'no cards' : `${count} card${count === 1 ? '' : 's'}`}`;
  if (count > 0) message += ` ${SEARCH_DESTINATION_TEXT[search.destination]}`;
  if (
    count > 0 &&
    (search.reveal || search.destination === 'bench' || search.destination === 'discard')
  ) {
    message += `: ${taken.map((id) => CARD_DB[id].name).join(', ')}`;
  }
  log(state, `${message}.`);
  if (search.rest === 'shuffle') log(state, `${player} shuffled their deck.`);
  state.pendingSearch = null;
  if (search.hook && taken.length > 0) SEARCH_HOOKS[search.hook]?.(state, player, taken, search);
  // Held cards carry the follow-up with them until they are placed.
  if (state.pendingAttach) return true;
  if (search.then?.kind === 'search') {
    const following = search.then.search;
    if (following.skipIfNone && !searchChoices(state, following).some((choice) => choice.valid)) {
      state.pendingSearch = following;
      return resolveSearch(state, player, []); // (Its shuffle and what follows it still happen.)
    }
    beginSearch(state, following);
  } else if (search.then?.kind === 'afterAttack') finishAttackStep(state, search.then.player);
  else if (search.then?.kind === 'endTurn') finishTurn(state, search.then.player); // "Your turn ends" (Boxed Order)
  return true;
}

function concede(state: GameState, player: PlayerId, reason?: 'time'): GameState {
  if (state.phase === 'game-over') return state;
  const next = cloneState(state);
  next.pendingSearch = null;
  next.pendingChoice = null;
  next.pendingAttach = null;
  next.pendingConfirm = null;
  next.winner = other(player);
  next.phase = 'game-over';
  log(next, `${player} ${reason === 'time' ? 'ran out of time' : 'conceded'}.`);
  return next;
}

export function applyAction(state: GameState, action: Action): GameState {
  // A player may concede (or run out of time) at any moment, also with a search or a choice still open. Nothing
  // is settled afterwards: a Knock Out that was waiting for the answer must not change who won.
  if (action.type === 'Concede') return concede(state, action.player, action.reason);
  // A pending deck search or choice blocks everything except its answer.
  if (state.pendingSearch && action.type !== 'ResolveSearch') return state;
  if (state.pendingChoice && action.type !== 'ResolveChoice') return state;
  if (state.pendingConfirm && action.type !== 'ResolveConfirm') return state;
  if (state.pendingAttach && action.type !== 'ResolveAttach' && action.type !== 'FinishAttach') {
    return state;
  }
  const next = cloneState(state);

  switch (action.type) {
    case 'PlayBasicToBench': {
      if (!canPlayBasicToBench(next, action.player, action.cardId)) return state;
      const player = next.players[action.player];
      const card = CARD_DB[action.cardId];
      player.hand.splice(player.hand.indexOf(action.cardId), 1);
      player.bench.push(makePokemon(card, next));
      log(next, `${action.player} benched ${card.name}.`);
      onPutOnBench(next, action.player, player.bench[player.bench.length - 1]);
      offerOnPlayAbility(next, action.player, player.bench.length - 1);
      break;
    }

    case 'AttachEnergy': {
      if (!canAttachEnergy(next, action.player, action.cardId, action.target)) return state;
      const player = next.players[action.player];
      const card = CARD_DB[action.cardId];
      const target = action.target === 'active' ? player.active : player.bench[action.target];
      if (!target) return state;
      player.hand.splice(player.hand.indexOf(action.cardId), 1);
      target.energyCards.push(card.id);
      next.turnFlags.energyAttached = true;
      log(next, `${action.player} attached ${card.name} to ${target.card.name}.`);
      onEnergyAttachedFromHand(next, action.player, target, card.id);
      break;
    }

    case 'UseTrainer': {
      if (!canPlayTrainer(next, action.player, action.cardId)) return state;
      const player = next.players[action.player];
      const card = CARD_DB[action.cardId];
      player.hand.splice(player.hand.indexOf(action.cardId), 1);
      if (trainerFlipFails(next, action.player, card)) break;

      if (trainerKind(card) === 'Stadium') {
        // A Stadium stays in play; the one it replaces (both halves of a Legendary Stadium) goes to its
        // owner's discard pile.
        discardStadium(next);
        const halves = halvesOf(card.id);
        if (halves) {
          // The other half leaves the hand too: the two cards are played together as one Stadium.
          const partner = halves[0] === card.id ? halves[1] : halves[0];
          player.hand.splice(player.hand.indexOf(partner), 1);
          next.stadium = halves[0];
          next.stadiumPartner = halves[1];
        } else {
          next.stadium = card.id;
          next.stadiumPartner = null;
        }
        next.stadiumOwner = action.player;
        next.turnFlags.stadiumPlayed = true;
        log(
          next,
          halves
            ? `${action.player} played both halves of the Legendary Stadium ${card.name}.`
            : `${action.player} played the Stadium ${card.name}.`,
        );
        break;
      }

      next.lastPlayed = {
        seq: (state.lastPlayed?.seq ?? 0) + 1,
        player: action.player,
        cardId: card.id,
      };
      if (trainerKind(card) === 'Supporter') {
        next.turnFlags.supporterPlayed = true;
        next.turnFlags.supporterName = card.name;
      }
      // The card waits in the play zone until its effect (and every choice it needs) is finished.
      next.playZone = { player: action.player, cardId: card.id };
      const effect = TRAINER_EFFECTS[card.name];
      if (effect) {
        log(next, `${action.player} played ${card.name}.`);
        effect.play(next, action.player, card.name);
        if (effect.endsTurn) finishTurn(next, action.player);
      } else if (card.effect === 'heal30' && player.active) {
        healDamage(next, player.active, 30);
        log(next, `${action.player} used ${card.name}.`);
      } else if (card.effect === 'draw2') {
        drawCards(next, player, 2);
        log(next, `${action.player} used ${card.name}.`);
      } else {
        log(next, `${action.player} played ${card.name} (its effect is not implemented yet).`);
      }
      break;
    }

    case 'AttachTool': {
      if (!canAttachTool(next, action.player, action.cardId, action.target)) return state;
      const player = next.players[action.player];
      const target = action.target === 'active' ? player.active : player.bench[action.target];
      if (!target) return state;
      player.hand.splice(player.hand.indexOf(action.cardId), 1);
      if (trainerFlipFails(next, action.player, CARD_DB[action.cardId])) break;
      target.tools.push(action.cardId);
      log(next, `${action.player} attached ${CARD_DB[action.cardId].name} to ${target.card.name}.`);
      break;
    }

    case 'Retreat': {
      if (retreatUnavailableReason(next, action.player, action.benchIndex) !== null) return state;
      const player = next.players[action.player];
      const active = player.active;
      const incoming = player.bench[action.benchIndex];
      if (!active || !incoming) return state;
      const cost = retreatCostOf(next, action.player, active).cost;
      // The retreat cost is paid by discarding attached Energy cards: the ones the player chose, or
      // (when no choice was given) the first ones attached.
      const chosen = action.discardEnergy ?? defaultEnergyPayment(next, active, cost);
      if (!paysEnergyCost(next, active, chosen, cost)) return state;
      const paid = chosen.map((index) => active.energyCards[index]);
      player.discard.push(...paid);
      active.energyCards = active.energyCards.filter((_, index) => !chosen.includes(index));
      clearStatus(active); // moving to the Bench ends Special Conditions
      player.bench.splice(action.benchIndex, 1);
      player.active = incoming;
      player.bench.push(active);
      next.turnFlags.retreated = true;
      log(
        next,
        `${action.player} retreated to ${incoming.card.name}${paid.length ? ` (discarded ${paid.map((id) => CARD_DB[id].name).join(', ')})` : ''}.`,
      );
      swirlingProse(next, action.player);
      break;
    }

    case 'Attack': {
      const { attackIndex, benchSource } = action;
      if (attackUnavailableReason(next, action.player, attackIndex, benchSource) !== null) {
        return state;
      }
      const player = next.players[action.player];
      const opponentId = other(action.player);
      const attacker = player.active;
      if (!attacker || !next.players[opponentId].active) return state;
      const declared = declaredAttack(next, attacker, attackIndex, benchSource);
      if (!declared) return state;
      const { attack } = declared;

      const effect = ATTACK_EFFECTS[attackKey(declared.tool ?? declared.source.card.name, attack)];
      const context = attackContext(next, action.player, attack, action.addon === true)!;
      // An optional add-on ("you may discard 3 Energy and do 150 more damage"): ask before anything happens.
      if (effect?.addon && action.addon === undefined && effect.addon.available(context)) {
        askAddon(next, action.player, attack, effect.addon.prompt, {
          index: attackIndex,
          benchSource,
        });
        return next;
      }
      if (effect?.addon && action.addon === true && !effect.addon.available(context)) return state;
      // The attack's own question before it ("discard up to 2 Energy ... 120 damage for each"): asked now, and
      // answered by a ResolveChoice that declares the attack again with the picks.
      if (effect?.picks) {
        const question = effect.picks(context);
        if (action.picks === undefined && question) {
          next.pendingChoice = {
            player: action.player,
            source: attack.name,
            prompt: question.prompt,
            options: question.options,
            min: question.min,
            max: question.max,
            handler: ATTACK_PICKS,
            data: {
              index: attackIndex,
              ...(benchSource === undefined ? {} : { benchSource }),
              ...(action.addon === undefined ? {} : { addon: action.addon ? 1 : 0 }),
              bot: question.bot.join('|'),
            },
          };
          return next;
        }
        if (action.picks !== undefined) {
          const asked = question ?? { options: [], min: 0, max: 0 };
          const picks = action.picks;
          const valid =
            picks.length >= Math.min(asked.min, asked.options.length) &&
            picks.length <= asked.max &&
            new Set(picks).size === picks.length &&
            picks.every(
              (pick) => Number.isInteger(pick) && pick >= 0 && pick < asked.options.length,
            );
          if (!valid) return state;
        }
      }

      next.turnFlags.attacked = true;
      next.turnFlags.teraHit = undefined;

      // A Confused Pokemon must flip first: tails and the attack doesn't happen, and it puts
      // 3 damage counters on itself (rulebook p.16, p.20).
      if (attacker.status.includes('Confused') && flipCoinLogged(next) === 'tails') {
        attacker.damageCounters += 3;
        log(next, `${action.player}'s ${attacker.card.name} is confused and hurt itself.`);
        resolveKnockOut(next, action.player, opponentId);
        afterAttack(next, action.player);
        break;
      }

      // Sand Attack: the Pokemon must flip a coin to attack. Tails and the attack doesn't happen (its Energy stays
      // attached, its add-on is not paid, and the turn ends as for any attack).
      const gate = attackCoinGate(next, attacker);
      if (gate && flipCoinLogged(next) === 'tails') {
        log(
          next,
          `${action.player}'s ${attacker.card.name} flipped tails: its attack didn't happen (${gate}).`,
        );
        afterAttack(next, action.player);
        break;
      }

      // The attack goes ahead, so the add-on is paid now (a failed Confusion flip costs nothing).
      if (effect?.addon && action.addon === true) effect.addon.pay(context);

      next.turnFlags.attackUsed = {
        instanceId: attacker.instanceId,
        index: attackIndex,
        benchSource,
      };
      next.attackLog = [
        ...(next.attackLog ?? []).filter((entry) => entry.turn >= next.turnNumber - 3),
        { player: action.player, name: attack.name, turn: next.turnNumber },
      ];
      next.lastAttack = {
        seq: (state.lastAttack?.seq ?? 0) + 1,
        player: action.player,
        name: attack.name,
      };

      performAttack(next, action.player, attack, effect, action.addon === true, {
        index: attackIndex,
        benchSource,
        picks: action.picks,
      });
      break;
    }

    case 'EndTurn': {
      if (next.phase !== 'main' || next.turn !== action.player) return state;
      finishTurn(next, action.player);
      break;
    }

    case 'UseAbility': {
      if (
        abilityUnavailableReason(next, action.player, action.target, action.abilityIndex) !== null
      ) {
        return state;
      }
      activateAbility(next, action.player, action.target, action.abilityIndex);
      // An Ability that shuffles the Active Pokemon away (Teleporter) leaves its owner to promote, or, with
      // nothing on the Bench, with no Pokemon in play: they lose.
      if (
        !resolveWinners(next) &&
        next.pendingPromotions.length > 0 &&
        next.phase !== 'promotion'
      ) {
        pauseForPromotion(next, { kind: 'continue', player: next.turn });
      }
      break;
    }

    case 'UseStadium': {
      if (stadiumEffectUnavailableReason(next, action.player) !== null) return state;
      activateStadiumEffect(next, action.player);
      break;
    }

    case 'UseAbilityFromHand': {
      if (handAbilityUnavailableReason(next, action.player, action.cardId) !== null) return state;
      activateHandAbility(next, action.player, action.cardId);
      break;
    }

    case 'Evolve': {
      if (!canEvolve(next, action.player, action.cardId, action.target)) return state;
      const player = next.players[action.player];
      const pokemon = action.target === 'active' ? player.active : player.bench[action.target];
      if (!pokemon) return state;
      const card = CARD_DB[action.cardId];
      player.hand.splice(player.hand.indexOf(action.cardId), 1);
      // The evolution goes on top; the old card stays underneath. Energy, Tool and damage stay;
      // Special Conditions end. It counts as newly in play, so it can't evolve again this turn.
      pokemon.evolvedFrom.push(pokemon.card.id);
      log(next, `${action.player} evolved ${pokemon.card.name} into ${card.name}.`);
      pokemon.card = card;
      pokemon.turnPlayed = next.turnNumber;
      // The new card didn't move to the Active Spot, even if the one under it did.
      pokemon.movedActiveTurn = undefined;
      clearStatus(pokemon, keptWhenEvolving(next, action.player));
      darkestImpulse(next, action.player, pokemon);
      offerOnPlayAbility(next, action.player, action.target, 'evolve');
      break;
    }

    case 'ResolveConfirm': {
      const confirm = next.pendingConfirm;
      if (!confirm || confirm.player !== action.player) return state;
      if (confirm.attack?.again) {
        next.pendingConfirm = null;
        if (action.yes) {
          next.turnFlags.attacked = false;
          next.turnFlags.secondAttack = true;
          log(next, `${action.player} attacks again (Festival Lead).`);
          const again = applyAction(next, {
            type: 'Attack',
            player: action.player,
            attackIndex: confirm.attack.index,
            benchSource: confirm.attack.benchSource,
          });
          if (again !== next) return again;
        }
        finishTurn(next, action.player);
        break;
      }
      if (confirm.attack?.copied) {
        next.pendingConfirm = null;
        performCopiedAttack(next, action.player, confirm.attack.copied, action.yes);
        break;
      }
      if (confirm.attack) {
        // The answer to an attack's add-on: carry the attack out now, with or without it.
        next.pendingConfirm = null;
        return applyAction(next, {
          type: 'Attack',
          player: action.player,
          attackIndex: confirm.attack.index,
          benchSource: confirm.attack.benchSource,
          addon: action.yes,
        });
      }
      if (confirm.key === 'Backtrack Badge' && next.badgeRedo) {
        answerBacktrackBadge(next, action.yes);
        break;
      }
      answerOnPlayAbility(next, confirm, action.yes);
      break;
    }

    case 'FinishAttach': {
      if (!stopAttach(next, action.player)) return state;
      break;
    }

    case 'ResolveAttach': {
      const cards = [action.card, ...(action.others ?? [])];
      const held = next.pendingAttach;
      // Several at once: only where several may be attached, each once, and within the limit.
      if (
        cards.length > 1 &&
        (!held ||
          held.count !== 'any' ||
          new Set(cards).size !== cards.length ||
          (held.limit !== undefined && held.used.length + cards.length > held.limit))
      ) {
        return state;
      }
      // Each card in turn; any that can't be attached rejects the whole action (`next` is a copy).
      if (!cards.every((card) => resolveAttach(next, action.player, card, action.target)))
        return state;
      break;
    }

    case 'ResolveChoice': {
      const asked = next.pendingChoice;
      if (asked?.handler === ATTACK_PICKS) {
        // The answer to an attack's question: declare the attack again with it.
        if (asked.player !== action.player || !validPicks(asked, action.picks)) return state;
        next.pendingChoice = null;
        const { index, benchSource, addon } = asked.data ?? {};
        return applyAction(next, {
          type: 'Attack',
          player: action.player,
          attackIndex: Number(index),
          ...(benchSource === undefined ? {} : { benchSource: Number(benchSource) }),
          ...(addon === undefined ? {} : { addon: addon === 1 }),
          picks: action.picks,
        });
      }
      if (!resolveChoice(next, action.player, action.picks)) return state;
      break;
    }

    case 'ResolveSearch': {
      if (!resolveSearch(next, action.player, action.picks)) return state;
      break;
    }

    case 'Promote': {
      if (next.phase !== 'promotion' || !next.pendingPromotions.includes(action.player))
        return state;
      const player = next.players[action.player];
      const [chosen] = player.bench.splice(action.benchIndex, 1);
      if (!chosen) return state;
      player.active = chosen;
      next.pendingPromotions = next.pendingPromotions.filter((id) => id !== action.player);
      log(next, `${action.player} chose ${chosen.card.name} as the new Active Pokémon.`);
      if (next.pendingPromotions.length === 0 && next.promotionResume) {
        const resume = next.promotionResume;
        next.promotionResume = null;
        next.phase = 'main';
        if (resume.kind === 'checkup') endAfterAttack(next, resume.player);
        else if (resume.kind === 'nextTurn') startNextTurn(next, resume.player);
        // 'continue': a Knock Out in the middle of a turn; the turn simply goes on.
      }
      break;
    }

    case 'ChooseFirst': {
      if (next.phase !== 'setup' || next.firstPlayer !== null || !next.setup) return state;
      if (next.setup.coinWinner !== action.player) return state;
      next.firstPlayer = action.first;
      log(
        next,
        `${action.player} chose to go ${action.first === action.player ? 'first' : 'second'}.`,
      );
      // Then both players shuffle and draw 7, with mulligans. The player with fewer mulligans may draw one extra
      // card per mulligan the opponent took more.
      const mulligans = dealOpeningHands(next);
      next.setup = {
        ...next.setup,
        mulligans,
        bonusDraws: {
          player: Math.max(0, mulligans.bot - mulligans.player),
          bot: Math.max(0, mulligans.player - mulligans.bot),
        },
      };
      autoPlaceOnlyBasic(next, 'player');
      break;
    }

    case 'SetActive': {
      if (!canSetActive(next, action.player, action.cardId)) return state;
      const player = next.players[action.player];
      const card = CARD_DB[action.cardId];
      player.hand.splice(player.hand.indexOf(action.cardId), 1);
      // Swapping the Active: the previous one goes back to the hand.
      if (player.active) player.hand.push(player.active.card.id);
      player.active = makePokemon(card, next);
      break;
    }

    case 'ReturnToHand': {
      const setup = activeSetup(next, action.player);
      if (!setup) return state;
      const player = next.players[action.player];
      if (action.target === 'active') {
        // The Active is locked in once prizes have been set aside.
        if (setup.stage[action.player] !== 'place' || !player.active) return state;
        player.hand.push(player.active.card.id);
        player.active = null;
      } else {
        const benched = player.bench[action.target];
        if (!benched) return state;
        player.hand.push(benched.card.id);
        player.bench.splice(action.target, 1);
      }
      break;
    }

    case 'DrawMulliganBonus': {
      const setup = activeSetup(next, action.player);
      if (!setup || setup.stage[action.player] !== 'bonus') return state;
      const allowed = setup.bonusDraws[action.player];
      const count = Math.min(action.count, allowed, next.players[action.player].deck.length);
      if (count < 1) return state;
      const player = next.players[action.player];
      player.hand.push(...player.deck.splice(0, count));
      setup.bonusDraws[action.player] = 0;
      log(
        next,
        `${action.player} drew ${count} extra card${count === 1 ? '' : 's'} for the opponent's mulligans.`,
      );
      break;
    }

    case 'ConfirmSetup': {
      const setup = activeSetup(next, action.player);
      if (!setup) return state;
      const player = next.players[action.player];
      if (setup.stage[action.player] === 'place') {
        if (!player.active) return state;
        player.prizes = player.deck.splice(0, PRIZE_COUNT);
        setup.stage[action.player] = setup.bonusDraws[action.player] > 0 ? 'bonus' : 'ready';
      } else {
        setup.bonusDraws[action.player] = 0;
        setup.stage[action.player] = 'ready';
      }
      if (setup.stage.player === 'ready' && setup.stage.bot === 'ready') beginGame(next);
      break;
    }
  }

  // Knock Outs are checked once an effect has fully resolved: while it is still asking questions (Phantom
  // Dive's counters, Adrena-Brain), a Pokemon at 0 HP stays in play, and everything that fell is Knocked Out
  // together afterwards (Prize cards included).
  const idle = () =>
    !next.pendingChoice && !next.pendingSearch && !next.pendingAttach && !next.pendingConfirm;
  noteMoveToActive(state, next);
  updateBenchLimits(next);
  // When Area Zero Underdepths leaves play, the player who played it discards first.
  const leaving = stadiumName(state) === 'Area Zero Underdepths' && next.stadium !== state.stadium;
  const first = (leaving && state.stadiumOwner) || next.turn;
  // A change of Stadium is completed, its Bench discards included, before Knock Outs are checked.
  if (idle() && next.stadium !== state.stadium) trimBenches(next, first);
  if (idle()) settleKnockOuts(next);
  if (idle()) settleEmptiedBoard(next);
  if (idle()) trimBenches(next, first);
  if (idle()) offerMoveAbilities(state, next);
  settlePlayZone(next);
  clearBenchStatus(next); // Benched Pokemon never keep Special Conditions
  recoverUnderFestival(next);
  return next;
}
