export type EnergyType =
  | 'Colorless'
  | 'Fire'
  | 'Water'
  | 'Grass'
  | 'Lightning'
  | 'Psychic'
  | 'Fighting'
  | 'Darkness'
  | 'Metal'
  | 'Dragon';

export type Supertype = 'Pokemon' | 'Trainer' | 'Energy';

export type StatusCondition = 'Asleep' | 'Burned' | 'Confused' | 'Paralyzed' | 'Poisoned';

export interface Attack {
  name: string;
  cost: EnergyType[];
  damage: number;
  text?: string;
  ignoreWeakness?: boolean;
  ignoreResistance?: boolean;
}

export interface CardDef {
  id: string;
  name: string;
  supertype: Supertype;
  subtypes?: string[];
  hp?: number;
  type?: EnergyType;
  weakness?: EnergyType;
  resistance?: EnergyType;
  retreat?: number;
  attacks?: Attack[];
  text?: string;
  /** For basic Energy cards: the energy produced when attached. */
  provides?: EnergyType;
  /** Tag consumed by the engine for Trainer effects. */
  effect?: string;
  /** Exact name of the Pokemon this evolves from (Stage 1 / Stage 2, and Mega ex that evolve). */
  evolvesFrom?: string;
  /** Prize cards the opponent takes when this Pokemon is Knocked Out (Pokemon only). */
  prizeValue?: number;
  /** Every Ability on the card, with its effect text. */
  abilities?: { name: string; effect: string }[];
  /** Rule-box and deck markers: 'ex', 'EX', 'Mega', 'Tera', 'ACE SPEC'. */
  tags?: string[];
  imageUrl?: string;
}

export interface PokemonInPlay {
  instanceId: string;
  card: CardDef;
  /** Damage is counter-based: damage in HP = damageCounters * 10. */
  damageCounters: number;
  /** Attached Energy cards (card ids), in the order attached. Types come from attachedEnergy(). */
  energyCards: string[];
  /** Cards this Pokemon evolved from (card ids, oldest first); discarded with it when Knocked Out. */
  evolvedFrom: string[];
  status: StatusCondition[];
  turnPlayed: number;
  /**
   * Attached Pokemon Tool cards (card ids, in the order attached). A Pokemon can normally hold only
   * one; `toolLimit()` is the rule that a rare card effect could raise.
   */
  tools: string[];
}

export type PlayerId = 'player' | 'bot';

export interface PlayerState {
  id: PlayerId;
  deck: string[];
  hand: string[];
  discard: string[];
  prizes: string[];
  active: PokemonInPlay | null;
  bench: PokemonInPlay[];
  /** Bench capacity — normally 5, some card effects raise it to 8. */
  benchLimit: number;
}

export type Phase =
  | 'setup'
  | 'main'
  /** A player must choose a new Active Pokemon (see GameState.pendingPromotions). */
  | 'promotion'
  | 'between-turns'
  | 'game-over';

/** Where a player is in the pre-game setup (rulebook p.8, p.18). */
export type SetupStage = 'place' | 'bonus' | 'ready';

export interface SetupState {
  /** Winner of the opening coin flip; chooses who goes first. */
  coinWinner: PlayerId;
  /** Mulligans each player took while drawing their opening hand. */
  mulligans: Record<PlayerId, number>;
  stage: Record<PlayerId, SetupStage>;
  /** Extra cards a player may still draw because the opponent took more mulligans. */
  bonusDraws: Record<PlayerId, number>;
}

export interface TurnFlags {
  energyAttached: boolean;
  attacked: boolean;
  retreated: boolean;
  /** One Supporter per turn. */
  supporterPlayed: boolean;
  /** One Stadium per turn. */
  stadiumPlayed: boolean;
  /** Per-turn limit keys of the Abilities already used this turn (see engine/abilities.ts). */
  abilitiesUsed: string[];
}

export interface GameState {
  players: Record<PlayerId, PlayerState>;
  turn: PlayerId;
  turnNumber: number;
  phase: Phase;
  winner: PlayerId | null;
  log: string[];
  instanceCounter: number;
  /** Mutable PRNG state so shuffles/flips are deterministic and replayable. */
  rngState: number;
  turnFlags: TurnFlags;
  /** Card id of the single Stadium currently in play (shared by both players). */
  stadium: string | null;
  /** Who played the Stadium in play; it goes to their discard pile when replaced. */
  stadiumOwner: PlayerId | null;
  /** Who takes the first turn; null until the coin-flip winner has chosen. */
  firstPlayer: PlayerId | null;
  /** Pre-game setup progress; null once the game has begun. */
  setup: SetupState | null;
  /** The turn number in which each player's Pokemon were last Knocked Out (null = never). */
  knockedOutTurn: Record<PlayerId, number | null>;
  /** Both players won at the same time: the game ended in a tie (winner is null). */
  tie: boolean;
  /** This is a tiebreaker game: the first player to take a Prize card wins (rulebook p.21). */
  tiebreaker: boolean;
  /** Players who must choose a new Active Pokemon from their Bench (phase 'promotion'). */
  pendingPromotions: PlayerId[];
  /** What to do once every pending promotion is done. */
  promotionResume: { kind: 'checkup' | 'nextTurn'; player: PlayerId } | null;
}
