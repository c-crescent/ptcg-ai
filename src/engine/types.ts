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

/**
 * What one Energy provides: a type, 'Any' for one that counts as every type (Prism Energy on a Basic), or
 * 'PsychicOrDarkness' for one that counts as [P] or [D] (Team Rocket's Energy provides two of them).
 */
export type ProvidedEnergy = EnergyType | 'Any' | 'PsychicOrDarkness';

export type Supertype = 'Pokemon' | 'Trainer' | 'Energy';

export type StatusCondition = 'Asleep' | 'Burned' | 'Confused' | 'Paralyzed' | 'Poisoned';

export interface Attack {
  name: string;
  cost: EnergyType[];
  damage: number;
  /** The printed mark after the damage when it isn't fixed (for display only). */
  damageSuffix?: '+' | '×' | '-';
  text?: string;
  ignoreWeakness?: boolean;
  ignoreResistance?: boolean;
  /** "This attack's damage isn't affected by any effects on the Defending Pokemon" (Destructive Drill). */
  ignoreDefenderEffects?: boolean;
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
  /** A Pokémon Tool's attack: its holder can use it (Core Memory, Mega Rayquaza Cap). */
  grantedAttack?: Attack;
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
  /** What Journey Mode's packs go by; promos have none. */
  rarity?: 'Common' | 'Uncommon' | 'Rare' | 'Double Rare';
  /** Only in Journey Mode: the main game's deck builder and imports leave it out. */
  journeyOnly?: boolean;
  /** Only in the main game's ASC format: its decks have it, the deck builder and imports leave it out. */
  ascOnly?: boolean;
  imageUrl?: string;
}

/** Which part of the deck a search may look at. */
export type SearchScope =
  /** "Search your deck": every card. */
  | { kind: 'all' }
  /** "Look at the top N cards of your deck". */
  | { kind: 'top'; count: number }
  /** "Look at the bottom N cards of your deck". */
  | { kind: 'bottom'; count: number };

/** Which cards a search may take. Every field that is set must match; `{}` matches any card. */
export interface CardFilter {
  supertype?: Supertype;
  /** e.g. 'Basic', 'Stage 1', 'Item', 'Supporter', 'Stadium', 'Tool', 'Special'. */
  subtype?: string;
  /** Exact card name. */
  name?: string;
  /** Any card but the one with this name (Transformative Start: "except any Ditto"). */
  notName?: string;
  /** A Pokemon's type, or the type an Energy card provides. */
  type?: EnergyType;
  /** A Pokemon with at most this much HP. */
  maxHp?: number;
  /** The card name contains this text, e.g. "Team Rocket". */
  nameIncludes?: string;
  /** A rule-box marker from `CardDef.tags`: 'ex', 'Mega', 'Tera', 'ACE SPEC'. */
  tag?: string;
  /** true: only Evolution Pokemon (they evolve from something). */
  evolution?: boolean;
  /** true: only Pokemon without a Rule Box (no ex, Mega, Tera, V ...). */
  noRuleBox?: boolean;
  /** A Pokemon that evolves from the Pokemon of this name. */
  evolvesFrom?: string;
  /** A Pokemon with this Resistance (Chirp: "Pokémon with [F] Resistance"). */
  resistance?: EnergyType;
  /** true: only Pokemon with no Abilities. */
  noAbilities?: boolean;
  /** At least one of these must also match: "any combination of [G] Pokemon and Basic [G] Energy". */
  anyOf?: CardFilter[];
}

/** Where the cards a search takes go. */
/**
 * Where the cards a search takes go. 'hold': the cards are kept aside for the effect to place (see
 * PendingAttach); with fewer than 2 cards found they just go to the hand. 'attach': the cards found are attached
 * (Energy Coin, Misty's Vitality): all to the Pokemon in `attachTo`, or, when that is not set, held for the player
 * to place. 'evolve': the card found is put onto one of the player's Pokemon that it evolves from (Salvatore).
 */
export type SearchDestination =
  | 'hand'
  | 'bench'
  | 'discard'
  | 'top'
  | 'hold'
  | 'attach'
  | 'evolve'
  /** The cards found go to the search's `hook` and nowhere else (Palafin's Zero to Hero swaps the Pokémon). */
  | 'swap';

/**
 * A card effect that is waiting for a player to choose cards from their own deck (see
 * engine/search.ts). Nothing else can happen until it is resolved with `ResolveSearch`.
 */
export interface PendingSearch {
  player: PlayerId;
  /** The card or Ability doing the search, for the title and the log, e.g. "Ultra Ball". */
  source: string;
  scope: SearchScope;
  /** Cards that do not match are still shown, but cannot be chosen. */
  filter: CardFilter;
  /** How many cards may be taken: at least `min`, at most `max` (an upper bound, "up to"). */
  min: number;
  max: number;
  destination: SearchDestination;
  /** The deck being looked at, when it is not the searching player's own (Accompanying Flute: the opponent's). */
  deckOwner?: PlayerId;
  /** With destination 'attach': the Pokemon (Active or Bench slot) every card found is attached to. */
  attachTo?: 'active' | number;
  /** With destination 'attach': one card for each of these Pokemon, in this order (Janine's Secret Art). */
  attachEach?: ('active' | number)[];
  /** With destination 'attach': damage counters placed on a Pokemon that gets Energy this way (Sinister Surge). */
  attachCounters?: number;
  /** A follow-up search left out when the deck, which the player has just seen, has nothing for it. */
  skipIfNone?: boolean;
  /** All `max` cards or none, nothing in between (Deduction Kit: put all of them back in order, or none). */
  allOrNothing?: boolean;
  /** With destination 'attach' and no `attachTo`: which Pokemon the cards may go on. */
  attachRule?: AttachRule;
  /** With destination 'attach' and no `attachTo`: only the Benched Pokemon may get them (Turbo Flare). */
  attachBench?: boolean;
  /**
   * With destination 'attach' and no `attachTo`: "attach them to 1 of your Pokémon": the player picks one Pokémon
   * after the search and every card found goes on it. `attachType` limits the Pokémon to one type (Shaymin).
   */
  attachOne?: boolean;
  attachType?: EnergyType;
  /** With destination 'attach' and no `attachTo`: the Pokémon must be of one of these types (X-Boot: [P] and [M]). */
  attachTypes?: EnergyType[];
  /** With destination 'attach' and no `attachTo`: the Pokémon's name must start with this (Marnie's Pokémon). */
  attachPrefix?: string;
  /** With destination 'attach': the cards are Pokémon Tools and go on the Pokémon in `attachTo` (Farfetch'd). */
  attachTool?: boolean;
  /** With destination 'bench': any Pokémon may go onto the Bench, not only a Basic one (Ninjask's Cast-Off Shell). */
  benchAny?: boolean;
  /** A hook (SEARCH_HOOKS) run once the cards taken are placed, when any were: "If you attached Energy in this way". */
  hook?: string;
  /** What happens to the cards that were looked at and not taken. */
  rest: 'shuffle' | 'bottom' | 'shuffleBottom' | 'discard' | 'keep';
  /** "Reveal them": the cards taken are named in the log (the opponent sees them). */
  reveal?: boolean;
  /**
   * No two cards taken may share a key. `type`: "... of different types" (Energy: the type it
   * provides). `trainerKind`: one of each kind of Trainer (Item, Tool, Supporter, Stadium). `oneEach`: at most one
   * card for each entry of `filter.anyOf` ("a Basic, a Stage 1 and a Stage 2 Pokemon"), all in one panel. A card
   * counts for the first entry it matches, so the entries should not overlap.
   */
  distinct?: 'type' | 'trainerKind' | 'oneEach';
  /**
   * "Up to 2 Basic Pokemon or 1 Evolution Pokemon": alternatives. Everything taken must fit one of them
   * (the cards that match it, at most its `max`); `filter` still has to match every card.
   */
  modes?: { label: string; filter: CardFilter; max: number }[];
  /** What happens once this search is answered. */
  then?: SearchFollowUp;
}

/** Something that continues after a deck search is answered. */
export type SearchFollowUp =
  /** The turn was about to go on after an attack when a Bench had to be cut down first (Area Zero). */
  | { kind: 'afterTrim'; player: PlayerId }
  /** The turn was ending when a card asked something (Powerglass): carry on ending it. */
  | { kind: 'endTurn'; player: PlayerId }
  /** An attack's effect was waiting on the search: the attack's turn can now end. */
  | { kind: 'afterAttack'; player: PlayerId }
  /** Another search follows (e.g. "a Basic R Energy and a Basic L Energy": one search each). */
  | { kind: 'search'; search: PendingSearch };

/** One thing a player may pick in a PendingChoice. */
export type ChoiceOption =
  /** A Pokemon in play (either side's Active or a Benched one). */
  | { kind: 'pokemon'; owner: PlayerId; slot: 'active' | number }
  /** A card in the chooser's hand. */
  | { kind: 'hand'; cardId: string; index: number }
  /** A card in a discard pile (the pile is opened for the choice). */
  | { kind: 'discard'; owner: PlayerId; cardId: string; index: number }
  /** An Energy card attached to a Pokemon. */
  | { kind: 'energy'; owner: PlayerId; slot: 'active' | number; index: number; cardId: string }
  /** A Pokemon Tool attached to a Pokemon. */
  | { kind: 'tool'; owner: PlayerId; slot: 'active' | number; index: number; cardId: string }
  /** The Stadium in play (both halves of a Legendary Stadium are the one option). */
  | { kind: 'stadium'; cardId: string }
  /** An attack printed on a card, for a copying attack (Night Joker) to use. */
  | { kind: 'attack'; cardId: string; attackIndex: number }
  /** One of the things a card lets you "choose 1" of. */
  | { kind: 'mode'; label: string };

/** An attack printed on a card. */
export interface AttackRef {
  cardId: string;
  attackIndex: number;
}

/**
 * A card effect that is waiting for a player to pick Pokemon, hand cards or attached Energy (see
 * engine/choice.ts). Like a deck search it blocks everything else until `ResolveChoice` answers it.
 * `handler` names the function (effects.ts) that carries the effect out, and `data` carries what
 * earlier steps of the same effect already decided.
 */
export interface PendingChoice {
  player: PlayerId;
  /** The card or Ability that asks, for the panel title. */
  source: string;
  prompt: string;
  options: ChoiceOption[];
  min: number;
  max: number;
  handler: string;
  data?: Record<string, string | number>;
  /**
   * The options are one Pokemon's attached Energy and either none are picked, or ones that pay this much Energy
   * (see paysEnergyCost).
   */
  energyCost?: number;
  /** The label of the button that finishes an "up to" choice early (default: Skip when nothing is picked). */
  doneLabel?: string;
  /** What happens once the effect is finished (an attack's turn ends after its choices). */
  then?: SearchFollowUp;
}

/**
 * Cards a card effect took from the deck and holds while the player attaches Energy from among them to
 * their Pokemon (Crispin: attach one, the other goes to the hand; Metal Maker: attach any number of the
 * Basic Metal Energy found, the rest are shuffled to the bottom of the deck). Like a search or a choice
 * it blocks everything else until it is answered (`ResolveAttach`, and `FinishAttach` to stop early).
 */
export interface PendingAttach {
  player: PlayerId;
  source: string;
  /** Every card held, in the order they are shown. */
  cards: string[];
  /** Which of them may be attached; the others are shown but cannot be picked. */
  filter: CardFilter;
  /** 'one': exactly one is attached and the effect ends; 'any': one by one until done or none are left. */
  count: 'one' | 'any';
  /** Where the cards that are not attached go when the effect ends. */
  leftover: 'hand' | 'bottom' | 'shuffle' | 'discard';
  /** Indices (into `cards`) already attached. */
  used: number[];
  /** Attach to this Pokemon of the player's (Active or Bench slot) without asking which. */
  fixedTarget?: 'active' | number;
  /** The player may stop without attaching anything (a search of a hidden zone can always fail). */
  optional?: boolean;
  /** At most this many cards are attached (Heavy Baton: up to 3), then the effect ends. */
  limit?: number;
  /** Only the Benched Pokemon may be chosen (Heavy Baton). */
  benchOnly?: boolean;
  /** Only Pokemon of this type may be chosen (Tail Generator: "your [L] Pokémon"). */
  targetType?: EnergyType;
  /** Only Future Pokemon (Peak Acceleration), Tera Pokemon (Prism Charge) or Basic Pokemon (Dino Cry) may be chosen. */
  targetRule?: AttachRule;
  /** Only Pokemon of one of these types (X-Boot: "your [P] Pokémon and [M] Pokémon"). */
  targetTypes?: EnergyType[];
  /** Only Pokemon whose name starts with this ("your Iono's Pokémon", "your Marnie's Pokémon"). */
  targetPrefix?: string;
  /** The cards came from the player's hand: each one attached counts as "an Energy card attached from your hand". */
  fromHand?: boolean;
  /** Every card goes onto the one Pokemon that is picked (a search for "attach them to 1 of your Pokemon"). */
  allToOne?: boolean;
  /** Damage counters placed on a Pokemon for each card attached to it (Sinister Surge). */
  attachCounters?: number;
  then?: SearchFollowUp;
}

/** A restriction on the Pokemon an Energy card may be attached to by an effect. */
export type AttachRule = 'future' | 'tera' | 'basic';

/** What a Tool does when its holder is Knocked Out by damage from an attack; it waits for the attack to finish. */
export type KoTrigger =
  /** Amulet of Hope: search the deck for up to 3 cards. */
  | { kind: 'amulet'; player: PlayerId }
  /** Final Chain (Pecharunt): search the deck for a card. */
  | { kind: 'finalChain'; player: PlayerId }
  /** Heavy Baton: these Basic Energy (taken off the Knocked Out Pokemon) can move to the Bench, up to 3. */
  | { kind: 'baton'; player: PlayerId; cards: string[] }
  /**
   * Exp. Share: one of these Basic Energy (already in the discard pile) can move to each of these Benched holders
   * (by `instanceId`), one holder after another.
   */
  | { kind: 'expShare'; player: PlayerId; cards: string[]; holders: string[] };

/**
 * An optional effect waiting for a yes / no (an Ability that triggers when a Pokemon is played: "you
 * may use this Ability"). Blocks everything else until `ResolveConfirm` answers it.
 */
export interface PendingConfirm {
  player: PlayerId;
  /** The Ability's name. */
  source: string;
  /** The Ability's text, shown with the question. */
  prompt: string;
  /** Registry key of the Ability (see abilities.ts). */
  key: string;
  /** Where the Pokemon that was played (or evolved) is: its Bench slot, or the Active Spot. */
  slot: 'active' | number;
  /**
   * Set when the question is an optional add-on of an attack ("you may discard 3 Energy ... do 150 more
   * damage"): the attack waits for the answer, then is carried out with or without the add-on.
   */
  attack?: {
    /** The declared attack: its position on the card it is printed on... */
    index: number;
    /** ...which is a Benched Pokemon's when it is borrowed (Memory Helix). */
    benchSource?: number;
    /** Set instead for an attack that a copying attack chose; it is already under way. */
    copied?: AttackRef;
    /** The question is whether to use that attack a second time (Festival Lead). */
    again?: boolean;
  };
}

/** A Trainer card that has been played and is waiting for its effect to finish before it is discarded. */
export interface PlayZoneCard {
  player: PlayerId;
  cardId: string;
}

/** Whose attacks a `preventDamageFrom` effect stops: Basic, Evolution, Pokemon ex, Pokemon with an Ability, Basic non-[C]. */
export type DamageSource = 'basic' | 'evolution' | 'ex' | 'ability' | 'basicNonColorless';

/**
 * An effect of an attack that lasts until a later turn ("during your opponent's next turn, this
 * Pokemon takes 30 less damage", "this Pokemon can't attack during your next turn"). It sits on the
 * Pokemon, is in force from the start of turn `from` through the end of turn `until` (turn numbers
 * count every player's turn), and ends early when the Pokemon moves to the Bench or evolves.
 */
export type PokemonEffect = (
  | { kind: 'damageReduction'; amount: number }
  | { kind: 'cantAttack' }
  /** "This Pokemon can't use <attack> during your next turn." */
  | { kind: 'cantUseAttack'; attack: string }
  /** Growl: attacks used by this Pokemon do less damage (before Weakness and Resistance). */
  | { kind: 'weakened'; amount: number }
  | { kind: 'cantRetreat' }
  /** Acerola's Mischief: all damage and effects of attacks by the opponent's Pokemon ex are prevented. */
  | { kind: 'preventFromEx' }
  /** Dunsparce's Dig: all damage from and effects of attacks done to this Pokemon are prevented. */
  | { kind: 'preventAll' }
  /**
   * Coated Attack, Flashing Barrier, Crown Opal, C.O.D.E.: Protect, Psy Protection: damage from attacks by the opponent's
   * Pokemon of this kind is prevented (effects still apply). `futureOnly`: it protects every one of the owner's Future
   * Pokemon, not the carrier; `whileActive`: and only while the carrier is the owner's Active Pokemon.
   */
  | {
      kind: 'preventDamageFrom';
      by: DamageSource;
      futureOnly?: boolean;
      whileActive?: boolean;
    }
  /** Shell Smack, Chaos Crawler: all damage from attacks done to this Pokemon is prevented (effects still apply). */
  | { kind: 'preventDamage' }
  /** Vibrava's Screech, Stunfisk's Pouncing Trap: attacks do this much more damage to this Pokemon (after Weakness and Resistance). */
  | { kind: 'extraDamageTaken'; amount: number }
  /** Metal Defender: this Pokemon has no Weakness. */
  | { kind: 'noWeakness' }
  /** Sand Attack: when this Pokemon tries to attack, its owner flips a coin; tails and the attack doesn't happen. */
  | { kind: 'attackCoinGate' }
  /** Drum Beating: this Pokemon's attacks cost this many [C] more. */
  | { kind: 'attackCostUp'; amount: number }
  /** Drum Beating: this Pokemon's Retreat Cost is this many [C] more. */
  | { kind: 'retreatCostUp'; amount: number }
  /** Echoed Voice, Mochi Rush, Rowdy Hammer: this Pokemon's attacks (only `attack`, when given) do more damage (before Weakness and Resistance). */
  | { kind: 'attackBoost'; amount: number; attack?: string }
  /** Intense Kiss: at the end of the turn it is in force, the Pokemon and all attached cards are discarded. */
  | { kind: 'discardAtEndOfTurn' }
  /** Cursed Roots: Energy can't be attached from its owner's hand to this Pokemon. */
  | { kind: 'noEnergyFromHand' }
  /**
   * Ready to Ram, Repulsor Axe, Shellnado Spin, Strong Bash: if this Pokemon is damaged by an attack (even if it is
   * Knocked Out), that many damage counters go on the Attacking Pokemon; 'damageDone': one for each 10 damage done.
   */
  | { kind: 'retaliate'; counters: number | 'damageDone' }
) & {
  source: string;
  from: number;
  until: number;
  /**
   * The effect stays when the Pokemon moves to the Bench or evolves. Effects of attacks go away then;
   * effects of Trainer cards (Acerola's Mischief) do not.
   */
  keeps?: boolean;
};

/**
 * A lasting effect of a Trainer on a whole side, which also covers Pokemon that arrive later (Iron Defender, Roxie's
 * Performance). Turns are counted as in PokemonEffect; `pruneEffects` drops them when over.
 */
export type SideEffect =
  /** Iron Defender: this player's Pokemon of this type take less damage from attacks. */
  (
    | { kind: 'typeReduction'; type: EnergyType; amount: number }
    /** Roxie's Performance: this player's Poisoned Pokemon can't retreat. */
    | { kind: 'poisonedCantRetreat' }
    /**
     * This player can't play these from their hand (Itchy Pollen: Items, Scream: Supporters, Scorching Earth: Stadiums,
     * Evolution Jammer: Pokemon to evolve), or (Quaking Fist, 'trainerFlip') flips a coin for each Trainer card they
     * try to use from their hand: tails, it is discarded instead.
     */
    | { kind: 'handLock'; lock: HandLock }
  ) & { player: PlayerId; source: string; from: number; until: number };

export type HandLock = 'Item' | 'Supporter' | 'Stadium' | 'evolve' | 'trainerFlip';

export interface PokemonInPlay {
  instanceId: string;
  card: CardDef;
  /** Damage is counter-based: damage in HP = damageCounters * 10. */
  damageCounters: number;
  /** Attached Energy cards (card ids), in the order attached. What they provide: energyOn() in passives.ts. */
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
  /** Attack effects that last until a later turn (see PokemonEffect). */
  effects?: PokemonEffect[];
  /** The turn in which it moved from the Bench to the Active Spot during its owner's turn (Gale Thrust). */
  movedActiveTurn?: number;
  /** The turn in which it was last healed (Lively Cutter). */
  healedTurn?: number;
  /** The turn in which it last used an attack (Unrelenting Onslaught: "used an attack during your last turn"). */
  attackedTurn?: number;
  /** Prize cards its Knock Out gives on top of the usual (Mysterious Signal). */
  extraPrizes?: number;
  /**
   * Damage from the attack being carried out took its last HP: only then is it "Knocked Out by damage from an attack"
   * (not by damage counters the attack placed, as Powerful Hand does).
   */
  fatalDamage?: boolean;
  /** An effect Knocked it Out (Destined Fight): it is not "Knocked Out by damage from an attack". */
  knockedOutByEffect?: boolean;
  /** Poisoned for more than the usual 1 damage counter at each Pokemon Checkup (Poison Fang 2, Pernicious Poison 16). */
  poisonCounters?: number;
  /** Damage from attacks this Pokemon took in one turn (Juggernaut Horn: "damaged by an attack during your opponent's last turn"). */
  attackDamageTaken?: { turn: number; amount: number };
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
  /** Bench capacity right now (benchLimitOf in passives.ts), refreshed after every action. */
  benchLimit: number;
  /**
   * The cards this player last put on top of their deck (Academy at Night, Ciphermaniac's Codebreaking): the deck
   * as it was then, and how many of its top cards they chose. Read by `knownTop` (ai/outcome.ts), which trusts it
   * only while the deck is that deck minus cards drawn from the top (a shuffle or any other change ends it).
   */
  stacked?: { deck: string[]; count: number };
  /** This player has looked through their whole deck this game, so they can work out which cards are Prized. */
  searchedDeck?: boolean;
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
  /** No coin flip: `coinWinner` lost the previous game of the match and chooses instead. */
  loserChooses?: boolean;
  /** Mulligans each player took while drawing their opening hand. */
  mulligans: Record<PlayerId, number>;
  stage: Record<PlayerId, SetupStage>;
  /** Extra cards a player may still draw because the opponent took more mulligans. */
  bonusDraws: Record<PlayerId, number>;
}

export interface DamageBoost {
  source: string;
  amount: number;
  /** Only for your Pokemon of this type. */
  fromType?: EnergyType;
  /** Only against an Active Pokemon ex, or an ex or V. */
  against?: 'ex' | 'exOrV';
  /** Only for your Pokemon without a Rule Box (Gladion's Final Battle). */
  noRuleBox?: boolean;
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
  /** The attack declared this turn, by the Pokemon that used it. */
  attackUsed?: { instanceId: string; index: number; benchSource?: number };
  /** The second attack (Festival Lead) is the one being made. */
  secondAttack?: boolean;
  /** The name of the Supporter played from the hand this turn (Team Rocket's Factory). */
  supporterName?: string;
  /** Backtrack Badge has been used this turn. */
  badgeUsed?: boolean;
  /** "During this turn, attacks used by your Pokemon do more damage": one for each card played. */
  damageBoosts?: DamageBoost[];
  /** Pokémon that put 5 damage counters on themselves with Torrential Heart this turn (by instance id). */
  torrentialHeart?: string[];
  /** Special Red Card was played: the opponent holds the 3 cards it left them. */
  redCard?: boolean;
  /** Briar was played. */
  briar?: boolean;
  /** The Pokemon a Tera Pokemon's attack has just damaged in the Active Spot (Briar). */
  teraHit?: string;
  /** Powerglass has had its say at the end of this turn. */
  powerglassAsked?: boolean;
}

export interface GameState {
  /** Prize cards taken, by turn (Settle the Score: "Prize cards your opponent took during their last turn"). */
  prizeLog?: readonly Readonly<{ player: PlayerId; turn: number; count: number }>[];
  /** The latest attack that was used (for the board's animations); `seq` counts attacks so a repeat is noticed. */
  lastAttack?: { seq: number; player: PlayerId; name: string };
  /**
   * Every time an attack damaged a Pokemon, in order: the board shows the number on it, even when it is Knocked Out in
   * the same step. (Not damage counters an effect places, nor what an attacker does to itself.)
   */
  attackHits?: readonly Readonly<{ instanceId: string; damage: number }>[];
  /** The Pokemon using the attack being resolved: it may have moved to the Bench or left play since. Gone after its Knock Outs. */
  attacking?: { instanceId: string; cardId: string };
  /** Tool effects of Pokemon Knocked Out by the attack being resolved, waiting their turn. */
  koTriggers?: KoTrigger[];
  /**
   * Backtrack Badge: the game as it was just before the attack that is waiting for the answer "flip again?" (the
   * attack has already been carried out, its coin flips included). Yes puts this back and plays the attack again.
   */
  badgeRedo?: {
    snapshot: Omit<GameState, 'badgeRedo'>;
    player: PlayerId;
    attack: { index: number; benchSource?: number; addon: boolean; picks?: number[] };
    heads: number;
    tails: number;
  };
  /** Lasting effects of Trainers on a whole side (see SideEffect). */
  sideEffects?: SideEffect[];
  /** Every Pokemon Knocked Out this game, in order (the bot counts its own). `byAttack`: Knocked Out by damage from an attack (Retaliate and the like read the opponent's last turn). No `turn`: Knocked Out in Pokemon Checkup, between turns. */
  knockedOutNames?: readonly Readonly<{
    player: PlayerId;
    name: string;
    turn?: number;
    byAttack?: boolean;
    /** Its type (Avenging Knuckle: "your [F] Pokémon"). */
    type?: EnergyType;
  }>[];
  /** The attacks that were used lately (the last few turns only), for "used X during your last turn" (Chaos Crawler). */
  attackLog?: readonly Readonly<{ player: PlayerId; name: string; turn: number }>[];
  /** Which opponent deck each player brought, when known: the bot plays by its strategy. */
  deckNames?: Partial<Record<PlayerId, string>>;
  /**
   * Each player's 60 cards as listed before the game: open deck lists, which both players see in a
   * competitive game, so the bot plays by what the opponent can still have. Left out when lists are closed.
   */
  deckLists?: Record<PlayerId, string[]>;
  /** The seed the game was created with: it tells the board a new game started (for the setup animations). */
  seed?: number;
  /** Every logged coin flip of the game, in order (for the board's coin animation). */
  coinFlips?: readonly ('heads' | 'tails')[];
  /** How many times each player's hand was shuffled into their deck (the board then shows every card of it leaving). */
  handShuffles?: Partial<Record<PlayerId, number>>;
  /** The same for a whole hand discarded (Carmine). */
  handDiscards?: Partial<Record<PlayerId, number>>;
  /** The latest Item or Supporter that was played (for the board's animation of it arriving in the play zone). */
  lastPlayed?: { seq: number; player: PlayerId; cardId: string };
  /** The latest Ability or Stadium effect that was used (for the board's animation). */
  lastAbility?: {
    seq: number;
    player: PlayerId;
    name: string;
    instanceId?: string;
    stadium?: boolean;
  };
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
  /**
   * The other half of a Legendary Stadium (`stadium` is then its left half, this its right half); null for
   * an ordinary Stadium. The two cards are one Stadium: they arrive together and are discarded together.
   */
  stadiumPartner: string | null;
  /** Who played the Stadium in play; it goes to their discard pile when replaced. */
  stadiumOwner: PlayerId | null;
  /** Who takes the first turn; null until the coin-flip winner has chosen. */
  firstPlayer: PlayerId | null;
  /** Pre-game setup progress; null once the game has begun. */
  setup: SetupState | null;
  /** The turn number in which each player's Pokemon were last Knocked Out during a turn, not in Pokemon Checkup (null = never). */
  knockedOutTurn: Record<PlayerId, number | null>;
  /** Both players won at the same time: the game ended in a tie (winner is null). */
  tie: boolean;
  /** This is a tiebreaker game: the first player to take a Prize card wins (rulebook p.21). */
  tiebreaker: boolean;
  /** Players who must choose a new Active Pokemon from their Bench (phase 'promotion'). */
  pendingPromotions: PlayerId[];
  /** What to do once every pending promotion is done. */
  promotionResume: { kind: 'checkup' | 'nextTurn' | 'continue'; player: PlayerId } | null;
  /** The attack in progress damaged this Pokemon: Tools that act on that wait until the attack is done. */
  damagedByAttack?: { attacker: string; defender: string } | null;
  /** The attack a copying attack chose, about to be carried out. */
  copiedAttack?: AttackRef | null;
  /** The Legacy Energy effect (1 fewer Prize card) has been used by this player this game. */
  legacyUsed?: Partial<Record<PlayerId, boolean>>;
  /** Energy an attack discarded that comes back after it (Boomerang Energy, or to the hand: Nitro Fire Energy). */
  returningEnergy?: { instanceId: string; cardId: string; toHand?: PlayerId }[];
  /** The Voltaic Lightning Energy the attack being used discarded from its Pokemon: it still adds to that attack's damage. */
  spentVoltaic?: { instanceId: string; count: number } | null;
  /** A deck search waiting for its player to choose (see PendingSearch). */
  pendingSearch: PendingSearch | null;
  /** A choice of Pokemon / cards waiting for its player (see PendingChoice). */
  pendingChoice: PendingChoice | null;
  /** Further choices started while one is pending; they are asked one after another. */
  choiceQueue?: PendingChoice[];
  /** Held Energy cards waiting to be attached (see PendingAttach). */
  pendingAttach: PendingAttach | null;
  /** An optional effect waiting for yes / no (see PendingConfirm). */
  pendingConfirm: PendingConfirm | null;
  /**
   * An Item or Supporter whose effect still needs choices (a search, a target, ...) stays here, in the
   * play zone beside the Active Pokemon, until the effect finishes; then it goes to the discard pile.
   */
  playZone: PlayZoneCard | null;
}
