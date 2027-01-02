import type { EnergyType } from '../../engine/types';

/**
 * The data models for the bot's strategy: a general order of moves every deck follows, and what each deck
 * adds to it. Plain data (no functions), so it reads like the instructions it records; each entry has a
 * `note` for the instruction in the words it was given. Checked by `validate.ts`.
 *
 * Two rules hold throughout: lists are in order of preference (the first entry that applies wins), and an
 * entry with `when` is skipped unless that is true.
 *
 * What the bot reads so far: a deck's `goFirst`, `board`, `attackers`, `liabilities`, `swapWhenDamaged`,
 * `buildMainFirst`, `setUpAtMost`, `priorities.setupActive` / `search` / `discard`, `attach` (Tools), `uses`,
 * `attacks` ('prefer'), and the general `purposes`. `validate.ts` rejects a condition the bot can't work out
 * yet. The rest is recorded but not acted on.
 */

/** A card's name, as printed. */
export type CardName = string;

export type Side = 'me' | 'opponent';

export type CardKind =
  | 'Pokemon'
  | 'Basic Pokemon'
  | 'Evolution Pokemon'
  | 'Stage 2 Pokemon'
  | 'Trainer'
  | 'Item'
  | 'Supporter'
  | 'Stadium'
  | 'Tool'
  | 'Energy'
  | 'Basic Energy'
  | 'Special Energy';

/** What a card is for, so general rules can speak of "draw cards" without naming them. */
export type Purpose =
  | 'draw'
  | 'shuffleDraw' // gives up the hand to draw a new one
  | 'search'
  | 'recovery' // takes cards back from the discard pile
  | 'energy' // gets more Energy onto the board
  | 'gust' // brings an opposing Benched Pokemon Active
  | 'switch' // moves your own Active
  | 'heal'
  | 'disruption'
  | 'boost' // more damage this turn
  | 'prizes'; // changes which cards are your Prize cards (Redeemable Ticket)

/** Which cards are meant: one by name, a group the deck names (`role`), or by what they are. */
export type CardSelector =
  | CardName
  | CardName[]
  | { role: string }
  | { purpose: Purpose }
  | {
      kind?: CardKind;
      /** The Pokemon's type, or what the Energy provides. */
      type?: EnergyType;
      /** Pokemon ex or not. */
      ex?: boolean;
      /** A Pokemon's HP. */
      hp?: Range;
      /** A Pokemon with an Ability, or without. */
      ability?: boolean;
      /** A Tera Pokemon, or not. */
      tera?: boolean;
      /** A Pokemon with this printed Weakness. */
      weakness?: EnergyType;
      /** A Pokemon with an attack of this name: tells printings of one name apart (Applin's Find a Friend). */
      attack?: string;
    };

/** Inclusive; a missing end is open. */
export interface Range {
  min?: number;
  max?: number;
}

/**
 * Where to count cards. 'remaining' is the opponent's cards that could still matter, in play or not yet seen
 * (see `threatCards`): a card of theirs that is not in it is gone for the rest of the game.
 */
/**
 * `settled`: the Pokemon in play since before this turn (the ones that can evolve now). `prizes`: the bot's own Prize
 * cards, which it can work out from its list once it has searched its deck.
 */
export type Zone =
  | 'hand'
  | 'play'
  | 'active'
  | 'bench'
  | 'discard'
  | 'deck'
  | 'remaining'
  | 'settled'
  | 'prizes';

/** A question about the game, true or false. "me" is the bot and is the default side. */
export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  /**
   * An experiment switch, read only when the condition is checked: `{ exp: () => exp('name') }`. Put it last in an
   * `all` (and an `any`), so it is read only where it decides something (see the exp-switches skill).
   */
  | { exp: () => boolean }
  /**
   * How many such cards are in a zone. Without a range: at least one. `main`: only the opponent's main attackers
   * (by their deck's plan) count; all of them when their plan names none.
   */
  | ({ count: CardSelector; in: Zone; of?: Side; main?: boolean } & Range)
  /** The number of the bot's own turn (1 is its first). */
  | { turn: Range }
  | { goingFirst: boolean }
  /** Our Items can't be played this turn (Budew's Itchy Pollen). */
  | { itemsLocked: boolean }
  /** Whether the opponent's deck list is open (what `remaining` is only reliable with). */
  | { listKnown: boolean }
  /** Whether a draw is to be had this turn: a draw Ability that can be used, or a draw Item to play. */
  | { drawComing: boolean }
  /**
   * A copy of this card is in hand and, played as the only card left in it (Gladion's Final Battle), takes a Prize the
   * attack alone wouldn't.
   */
  | { lastCardTakesPrizes: CardName }
  /**
   * The cheapest Festival Lead Knock Out line (`bestKoLine`) lacks this card and nothing else from the deck: finding it
   * completes the line. Held pieces and Bench slots don't count.
   */
  | { koLineNeeds: CardName }
  /** As `lastCardTakesPrizes`, with a copy in the deck counting too (Secret Box can fetch it). */
  | { lastCardFindable: CardName }
  /** As many of this card are in play or have been Knocked Out this game as `setUpAtMost` allows: no more come down. */
  | { noMoreOf: CardName }
  /**
   * The Active has Festival Lead and a second attack would take a Prize the first doesn't: two hits Knock Out
   * the Active, or the first Knocks It Out and the second one the Pokemon the opponent promotes (Festival Grounds).
   */
  | { secondAttackAdds: boolean }
  /** Whether the opponent can attack twice in a turn: one of their cards (by their list) can use an attack again. */
  | { attacksTwice: boolean }
  /** Whether the bot is still setting up (the board is not complete, or nothing is ready to attack). */
  | { settingUp: boolean }
  /** The deck's key attack (`keyAttack`) is out of reach this turn, and an Energy-acceleration Supporter brings it. */
  | { accelerationAttacks: boolean }
  /**
   * The deck's key attack (`keyAttack`) is out of reach this turn, and a card taken back from the discard pile
   * (Night Stretcher) brings it: an Energy for the attachment, or the key attacker to evolve into.
   */
  | { recoveryAttacks: boolean }
  /** A Pokemon taken back from the discard pile would fill a place on the `board` this turn (see `boardRecovery`). */
  | { recoveryBuilds: boolean }
  /** The Prizes the Active's best attack takes now, with the Energy already attached (nothing from the hand). */
  | { attackTakes: Range }
  /** Whether the bot's Bench has a free space. */
  | { benchHasRoom: boolean }
  | { prizesLeft: Range; of?: Side }
  | { handSize: Range; of?: Side }
  /** Cards in hand a Gladion's Final Battle turn can't play: other Supporters, a Stadium already in play, Energy past the turn's attachment, Basics with no Bench space. */
  | { deadHand: Range }
  /** Judge's 4 new cards do more for the board than the hand: a dead hand (`newHandBetter`, deadHand.ts). */
  | { newHandBetter: boolean }
  /** How many cards Lana's Aid could take from the discard pile (Pokemon with no Rule Box, basic Energy). */
  | { lanaTargets: Range }
  | { benchSpace: Range; of?: Side }
  /** The Stadium in play; null for none. */
  | { stadium: CardName | null }
  /** Who played the Stadium in play; null for none. */
  | { stadiumOwner: Side | null }
  /** Energy attached to such a Pokemon in play (counting what it provides). */
  | { energyOn: CardSelector; of?: Side; type?: EnergyType; min?: number; max?: number }
  /** Damage on such a Pokemon in play, in HP. */
  | { damageOn: CardSelector; of?: Side; min?: number; max?: number }
  /**
   * What healing 30 from every Pokemon in play is worth (Picnic Basket): damage counters it takes off ours less those off
   * theirs, and 5 more when one of ours then lives through their next attack.
   */
  | { healAllWorth: Range }
  /** The bot has an attack, usable now, that Knocks Out one of these. */
  | { canKnockOut: 'active' | 'bench' | 'any' }
  /** Boss's Orders would take 2 or more Prizes, or the game, with the attack ready now (see `gustTarget`). */
  | { gustWouldKnockOut: boolean }
  /** The Active ex is within reach of their Bench damage, and AZ's Tranquility's 80 heals it out of it. */
  | { benchHealSaves: boolean }
  /** No attacker Knocks Out next turn without this card (Crispin, Energy Switch), and one does with it. */
  | { energySetsUpKnockOut: 'Crispin' | 'Energy Switch' }
  /** Whether this turn's manual Energy attachment has been made. */
  | { energyAttached: boolean }
  /** Whether this is the game's first turn, when no Supporter can be played. */
  | { openingTurn: boolean }
  /** Whether the bot has looked through its whole deck this game, and so knows which of its cards are Prized. */
  | { searchedDeck: boolean }
  /** Whether this turn's Supporter has been played. */
  | { supporterPlayed: boolean }
  /** Any of the bot's Pokemon was Knocked Out during the opponent's last turn. */
  | { knockedOutLastTurn: boolean }
  /** An attack of the bot's Active Pokemon is usable now. */
  | { canAttack: boolean }
  /** The most damage the Active can do this turn, with the turn's Energy from the hand if it isn't attached yet (1000 for a Knock Out). */
  | { hitsFor: Range }
  /** Salvatore, put to use this turn, gives the first Mega attack with one of these, its Energy ready (see `firstMega.ts`). */
  | { salvatoreAttacksWith: CardName[] }
  /** Meowth ex, benched now, would fetch the Salvatore that gives the first Mega attack this turn. */
  | { meowthFindsSalvatore: boolean }
  /** The opponent's main or secondary attacker (by their deck's plan) has HP in the range; true when their plan is unknown. */
  | { opponentMainHp: Range }
  /** One of the opponent's main attackers (by their deck's plan) is of this type; false when their plan is unknown. */
  | { opponentMainType: EnergyType }
  /** A copy of this Trainer is in hand and can be played now. */
  | { canPlay: CardName }
  /** The Pokemon's activated Ability can be used now. */
  | { abilityReady: CardName }
  /** One of the bot's Mega Evolution Pokemon ex is low, and healed fully the opponent couldn't KO it in a turn. */
  | { healWouldSave: boolean }
  /** The opponent's board could Knock Out one of the bot's Pokemon of this name next turn (see `threatTo`). */
  | { threatened: CardName }
  /** The game is late (see `LATE_GAME_PRIZES`). */
  | { late: boolean }
  /** A Benched attacker, or one on the way to being, is short of Energy. */
  | { benchNeedsEnergy: boolean }
  /**
   * A Benched Pokemon of these is at least `min` (default 1) Energy short of the attacks it or what it evolves into
   * (by the plan) uses: Riolu with none is 2 short of Mega Brave, Makuhita 3 of Wild Press.
   */
  | { benchShort: CardSelector; min?: number }
  /**
   * A set-up attacker waits on the Bench for the Active to step aside, and the Active can't pay the retreat for
   * want of Energy (`retreatShortfall`).
   */
  | { attackerWaiting: boolean }
  /** Something the opponent can have (in play, or in their open deck list and not yet seen) could Knock Out a new one of these in one attack, Energy aside. */
  | { opponentKnocksOut: CardName }
  /** The hand is short of the cards the deck's `handAttack` needs to Knock Out the opponent's Active. */
  | { handShortOfKnockOut: boolean }
  /** The opponent's Active prevents the effects of attacks (Mist Energy, Repelling Veil): the `handAttack` does nothing to it. */
  | { handAttackBlocked: boolean }
  /** Their Genesect with a Tool (ACE Nullifier) stops the bot's ACE SPEC cards. */
  | { aceSpecBlocked: boolean }
  /** The opponent has a Pokemon whose attack damages Benched Pokemon without a Rule Box (see `matchup.ts`). */
  | { benchSnipers: boolean }
  /** Torrential Pump would Knock Out their Active and a Benched Pokemon (see `box.ts`). */
  | { pumpDoubleKnockOut: boolean }
  /** Damage counters the opponent can place on the Bench next turn would Knock Out one of the bot's. */
  | { benchCountersThreaten: boolean }
  /**
   * The opponent has a Pokemon that places damage counters on the Bench (Dragapult ex, Drakloak, Munkidori), in play
   * or still to come (`remaining`): what Battle Cage stops.
   */
  | { benchCountersComing: boolean }
  /** The Knock Out search's best line this turn plays this Trainer (see `koPlan.ts`). */
  | { lineUses: CardName }
  /**
   * A copy of this card from the deck (for a search that is asking) gives the turn a Knock Out worth more Prizes:
   * held (a boost the Knock Out search plays), or played first, each way it can be (Rare Candy).
   */
  | { knocksOutWith: CardName }
  /** The Active Elgyem's Slight Shift leaves the opponent's Tera Active unable to attack under Nighttime Mine. */
  | { disarms: boolean }
  /**
   * The opponent's hand attack (their plan's `handAttack`, Alakazam's Powerful Hand) is in play or a Stage away, and
   * their hand holds 7 cards or more: shrinking it comes first.
   */
  | { handAttackLoaded: boolean }
  /** The opponent has used their ACE SPEC: it is in their discard pile or attached in play. */
  | { opponentAceSpecUsed: boolean };

/** The kinds of move a turn is made of. Ending the turn is what happens when none is left. */
export type MoveKind =
  | 'benchPokemon'
  | 'evolve'
  | 'useAbility' // in play, or from the hand
  | 'useStadium'
  | 'playItem'
  | 'playSupporter'
  | 'playStadium'
  | 'attachTool'
  | 'attachEnergy'
  | 'retreat'
  | 'attack';

/** One step of the order of play. */
export interface Step {
  move: MoveKind;
  /** Only these cards (for an Ability, the Pokemon that has it; for an attack, the attacker). */
  cards?: CardSelector;
  /** For an Energy attachment: where it goes. */
  to?: 'active' | 'bench';
  when?: Condition;
  note?: string;
}

/** "Prefer this card": used wherever the bot must pick between cards or Pokemon. */
export interface Preference {
  card: CardSelector;
  /**
   * Stop preferring it once this many are already where the choice leads (e.g. one Meganium in play). For a
   * search: take no more once that many are in play, held or picked.
   */
  upTo?: number;
  when?: Condition;
  /** Only one with Energy attached (an attack's `targets`). */
  energized?: boolean;
  /** For a search: before even the one card the turn is waiting on (see `neededCard`). */
  first?: boolean;
  /** For a search: only in searches by these cards or Abilities (their names), not in every one. */
  from?: CardName[];
  note?: string;
}

/** Where an Energy or a Pokemon Tool goes. */
export interface AttachRule {
  /** Which Energy or Tool (any, when left out). */
  card?: CardSelector;
  to: CardSelector;
  /** Only the Active, or only a Benched Pokemon. */
  spot?: 'active' | 'bench';
  /** No more than this much Energy (or this many Tools) on that Pokemon. */
  upTo?: number;
  when?: Condition;
  /**
   * False: only an attachment, not a reservation. Otherwise a rule's Energy is kept for whom it names all game,
   * whatever its `when` (Darkness for Munkidori; see `reservations` in plan.ts).
   */
  reserves?: boolean;
  /** Also keeps the Energy from the plan's attacker Energy picks on any other Pokemon, in a plan with no `keyAttack`. */
  strict?: boolean;
  note?: string;
}

/** When to play a card or use an Ability. A card with no rule is used whenever the order of play reaches it. */
export interface UseRule {
  card: CardSelector;
  /**
   * 'only' / 'never' limit it to / forbid it while `when` holds; 'prefer' puts it ahead of its alternatives and
   * 'fallback' behind them; 'forKnockOut' keeps it until playing it takes a Prize that wouldn't be taken.
   */
  use: 'only' | 'never' | 'prefer' | 'fallback' | 'forKnockOut';
  when?: Condition;
  /** For `prefer`: played before the Bench is filled and the free cards, not held back for what they would change. */
  first?: boolean;
  /**
   * For `never` on a tutor Ability: it is used all the same when its finds make a better Knock Out than the hand has
   * (`tutorStep`), and when nothing else is left to play.
   */
  yieldsToLine?: boolean;
  /** For `never` on a Pokemon's Ability: the Pokemon still evolves from the hand (otherwise the evolution is held too). */
  abilityOnly?: boolean;
  /** What to aim it at (its target Pokemon, or the cards it takes), best first. */
  targets?: Preference[];
  note?: string;
}

export interface AttackRule {
  pokemon: CardName;
  attack: string;
  use: 'only' | 'never' | 'prefer';
  when?: Condition;
  /** For `prefer`: counts only when the attack takes a Prize (a tie between attacks that Knock Out). */
  onKnockOut?: boolean;
  /** Which of the opponent's Pokemon to aim at, for attacks that choose. */
  targets?: Preference[];
  note?: string;
}

/** A sequence to carry out in order when it is possible, ahead of the usual order of play. */
export interface Line {
  name: string;
  when?: Condition;
  steps: Step[];
  note?: string;
}

/** The decisions that are lists of preferences. */
export interface Priorities {
  /** Which Basic Pokemon starts Active, and which join it on the Bench, during setup. */
  setupActive?: Preference[];
  setupBench?: Preference[];
  bench?: Preference[];
  evolve?: Preference[];
  /** What to take when searching the deck or recovering from the discard pile. */
  search?: Preference[];
  /** What to give up first when a card asks for discards. */
  discard?: Preference[];
  /** What to hold on to: discarded or shuffled away only when nothing else can be. */
  keep?: Preference[];
  /** Who becomes the new Active after a Knock Out, a retreat or a switch. */
  promote?: Preference[];
  /** Which opposing Pokemon to go after (gusts, chosen damage). */
  target?: Preference[];
}

/** What every deck follows. */
export interface GeneralStrategy {
  /** The order of a turn. */
  sequence: Step[];
  priorities: Priorities;
  attach: AttachRule[];
  uses: UseRule[];
  /** Sequences of moves that hold for every deck (a deck's own come first). */
  lines: Line[];
  /** What each card is for (for `{ purpose }` selectors). */
  purposes: Partial<Record<CardName, Purpose[]>>;
  /**
   * What every deck with a plan follows unless it says otherwise (`withDefaults` in plan.ts): an entry is left out
   * for a card the deck has entries of its own for in the same list.
   */
  defaults: {
    uses: UseRule[];
    benchOnly: NonNullable<DeckStrategy['benchOnly']>;
    attacks: AttackRule[];
    keep: Preference[];
    /** Search preferences, left out where the deck has its own for the same card from the same searches. */
    search: Preference[];
    attach: AttachRule[];
    earlyLead: NonNullable<DeckStrategy['earlyLead']>;
  };
}

/** One Pokemon of a deck's ideal board, and how many of it. */
export interface BoardPiece {
  card: CardName;
  /** 1 when left out. */
  count?: number;
  /** The piece is on the board only while this holds (a second Drilbur ahead of the third Beldum, say). */
  when?: Condition;
  note?: string;
}

export interface Lead {
  card: CardName;
  when: Condition;
  note?: string;
}

/** What one deck adds. Its entries come before the general ones. */
export interface DeckStrategy {
  /** The deck this one tries out a new bot for: same cards and plan. It stays out of tournaments (`isTrial`). */
  trialOf?: string;
  /** The deck's name: its file name in `src/opponents/decks/`. */
  deck: string;
  /** The game plan in a sentence or two (for readers; the bot doesn't use it). */
  plan?: string;
  goFirst?: boolean;
  /**
   * The cards the early game is built around, best first: while the board is being set up, the first of them
   * that isn't in hand but is still in the deck is searched for (and so is whatever finds it: a Supporter that
   * searches for it, the Item that finds that Supporter). Once one is in hand the search is over.
   */
  opening?: CardName[];
  /** The opening is only looked for while this holds (Proton: while there is a Murkrow left to find). */
  openingWhen?: Condition;
  /**
   * How much Energy a Pokemon should have before the bot looks elsewhere, best first (the first entry whose
   * `when` holds): its attack costs are the least it asks for, this is what it asks for beyond them.
   */
  energyBenchmarks?: {
    pokemon: CardName;
    total: number;
    when?: Condition;
    /** Energy beyond the attack costs is put there only while this holds (the `energyToBenchmark` switch). */
    extraWhen?: Condition;
    note?: string;
  }[];
  /**
   * The order a search that takes Evolution Pokemon to the hand (Genesect ex's Ability) wants them, a name once per
   * copy: ["Metang", "Mega Excadrill ex", "Metang"] is a first Metang, a first Excadrill, then a second Metang.
   * What is already in hand or in play fills its places in the order, so the search moves on to the next.
   */
  evolutionSearch?: CardName[];
  /**
   * Basics held back from the Bench until `when` holds (or their Ability is `needed`, see `needs.ts`). `strict`: not
   * even benched to keep a lone Active from losing the game to one Knock Out (Slowking's copy targets).
   */
  benchOnly?: { card: CardName; when?: Condition; needed?: boolean; strict?: boolean; note?: string }[];
  /** The ideal board by early to mid game, most important first (final forms: their lines are worked out). */
  board?: BoardPiece[];
  /** Pokemon whose Ability puts Energy on the board each turn (Metang's Metal Maker): about 1 from each. */
  chargers?: CardName[];
  /** A main attacker short of Energy is still promoted when next turn's Energy should let it attack. */
  promoteUnreadyMain?: boolean;
  /** While this holds, a main attacker one Energy short is promoted as nearly ready. */
  promoteNearlyReady?: Condition;
  /** A Pokemon that the hand evolves into a main attacker next turn is promoted as that attacker. */
  promoteEvolving?: boolean;
  /** A Supporter finder (Pokégear 3.0) isn't spent ahead of a hand-shuffling Supporter (Lillie's). */
  holdSupporterFinders?: boolean;
  /** While `when` holds, this attacker (or each of these) gets Energy first (only a Knock Out now by a main attacker goes ahead). */
  lead?: Lead | Lead[];
  /**
   * Attackers that hit harder the turn they move from the Bench to the Active Spot (Gale Thrust). The bot pivots
   * them up by a retreat or an escaping Ability (Run Away Draw, Teleporter), and between turns puts a pivot in
   * front of them (see `pivot.ts`).
   */
  movedUpAttackers?: CardName[];
  /** While this holds, they go up only for a Knock Out, not for the damage alone. */
  movedUpForKnockOut?: Condition;
  /**
   * Wally's Compassion is also played below the damage its `uses` rule asks for, on an Active Mega that takes the same Knock Out
   * once healed, would fall to the next attack as it is, and survives it healed (`wallyKeepsKnockOut`).
   */
  healsToKeepAttacker?: boolean;
  /**
   * A deck that wins by not being broken through (Crustle): its turns are played by `wallStep` (wall.ts). `wall` stands in
   * front, or `tank` while the opponent still has one of `tankAgainst`.
   */
  wall?: { wall: CardName; tank: CardName; tankAgainst: CardName[] };
  /**
   * Each turn the evolved `attacker` retreats for free into the `finder` (Tatsugiri's Attract Customers finds the
   * Supporter), and Subjugating Chains brings an attacker back up (`finderLoop.ts`).
   */
  finderLoop?: { attacker: CardName; finder: CardName };
  /** A deck whose attacks count the Hide 'n' Sneak Pokemon in its discard pile (Dhelmise): `sneakStep` plays its turns. */
  sneak?: boolean;
  /** Who does the attacking. */
  attackers?: { main: CardName[]; secondary?: CardName[] };
  /**
   * Pokemon not to leave where the opponent can take them late in the game. Left out, they are worked out:
   * not (becoming) an attacker, and 2 or more Prizes or 80 HP or less. An empty list means none.
   */
  liabilities?: CardName[];
  /**
   * Liabilities the deck runs on: benched for their Ability late in the game as early on, whatever Prizes they give up
   * (Meowth ex in Basic Box, most of which gives up 2 anyway). Still a liability for who is promoted or gets Energy.
   */
  neverHeldBack?: CardName[];
  /** Attackers to get out of the way once badly damaged, when a healthy copy can take over. */
  swapWhenDamaged?: CardName[];
  /** "Don't bother with a third": no more of these are set up once this many are or have been Knocked Out. */
  setUpAtMost?: Partial<Record<CardName, number>>;
  /**
   * Boss's Orders also denies Energy: with no Prize to gust for, it brings up a Benched Pokemon that can't pay
   * its retreat, so the opponent's attachment goes on retreating. Not while the key attack can be used (see `stallGust`).
   * A condition is read last, once a Pokemon to gust is found.
   */
  gustToStall?: boolean | Condition;
  /**
   * With `gustToStall`: while their Active snipes the Bench (Fezandipiti ex), gust up the Benched Pokemon with
   * the dearest retreat that doesn't, so the sniper is stuck behind it (see `stallGust`). A condition is read last.
   */
  gustOffSniper?: boolean | Condition;
  /** Fezandipiti ex is benched for Flip the Script after a Knock Out with a hand of any size, not only 3 or fewer. */
  flipWithAnyHand?: boolean;
  /**
   * Late in the game, a Pokemon worth the opponent's last Prizes is never benched for its Ability, whatever its
   * draw may bring (Fezandipiti ex with 2 Prizes left to them: a gust ends the game).
   */
  /** On unless set to false (`withDefaults` in plan.ts). */
  guardLastPrizes?: boolean;
  /**
   * With no attack to make and one of `guard` Active, Subjugating Chains brings the Benched `fodder` up as the
   * turn's last move, to be Knocked Out in its place.
   */
  shield?: { guard: CardName[]; fodder: CardName };
  /**
   * The attack the deck is built around (Phantom Dive), and what serves it (see `keyAttack.ts`): its attacker is
   * evolved into only when it can use it that turn; `draws` (Recon Directive) keep the Energy that brings it this
   * turn first; `accelerators` (Crispin) take the missing type first; `keepOne` is the drawing Pokemon to keep one
   * of in play when evolving.
   */
  keyAttack?: {
    pokemon: CardName;
    attack: string;
    draws?: string[];
    accelerators?: CardName[];
    /** Supporters that attach the key attack's Energy from the discard pile (Rosa's Encouragement). */
    fromDiscard?: CardName[];
    keepOne?: CardName;
    /**
     * A ready secondary attacker retreats into a Benched key attacker that can use the key attack this turn, unless their
     * Active can Knock it Out next turn and the key attack doesn't Knock that Active Out (see `keyOverSecondary`).
     */
    overSecondary?: boolean;
    /** Evolve into the key attacker only when it can use the key attack that turn. */
    evolveOnlyToAttack?: boolean;
    /** A Benched one evolves into the key attacker anyway while the opponent can snipe the Bench (Tera shields it). */
    evolveWhenSniped?: boolean;
    /**
     * Opposing Pokemon that Knock Out whatever stands in front without being seen coming (Alakazam's Powerful Hand,
     * counting a hand that evolves into it): with one in play, the key attacker does not evolve in front unless
     * it can use the key attack that turn (a 2-Prize Active would only give up its Prizes).
     */
    noExposeTo?: CardName[];
    /**
     * While no key attacker can attack, these go Active instead (best first), and the drawing Pokemon and an
     * unready key attacker are held back on the Bench (see `keyPromotionScore`).
     */
    walls?: CardName[];
    /** Damage counters the key attack spreads on the Bench (Phantom Dive: 6), for planning Abilities before it. */
    spread?: number;
  };
  /**
   * A Pokemon to retreat into early in the game for its attack (Budew's Itchy Pollen), while the bot's turn is
   * at most `turns` and the retreat costs at most `maxRetreat`, and the Active isn't one of `except`.
   * `whenIdle`: also later in the game, as the turn's last move (see `idleSwap`).
   * `untilKeyReady`: past `turns` too, while nothing in play can use the key attack this turn (see `keyWithinReach`).
   * `bench`: benched from the hand even when the board's slots leave no spare space, while the lead would be wanted.
   * `needsEnergy`: its attack costs an Energy (Jolting Charge), so only while that can be paid this turn.
   * `holdsLock`: the lead isn't retreated out of for a key attacker that can't use the key attack this turn (Budew
   * stays in front of a Dragapult ex that could only Jet Headbutt or soak the hit).
   */
  earlyLead?: {
    card: CardName;
    turns: number;
    maxRetreat: number;
    except?: CardName[];
    whenIdle?: boolean;
    bench?: boolean;
    untilKeyReady?: boolean;
    needsEnergy?: boolean;
    holdsLock?: boolean;
  };
  /**
   * Where an Energy for the turn's attachment ranks among the board's wants when searching or drawing to the
   * hand with none in hand: just behind the board piece of this rank (2 = after the first three).
   */
  energyAfterBoard?: number;
  /**
   * The turn's attachment: `first` is the Energy used when either would do, and one that helps no attacker goes only
   * on `spare` (best first), else stays in hand. `flood`: with none of `spare` out and `held` Energy or more in hand, this
   * one goes on `to`.
   */
  manualAttach?: {
    first: CardName;
    spare: CardName[];
    flood?: { card: CardName; to: CardName; held: number };
  };
  /** The strategy followed instead of this one while `when` holds. */
  later?: { when: Condition; plan: DeckStrategy };
  /**
   * The `drawer` is retreated into to draw even when the opponent could Knock it Out in two hits: their gusts
   * reach it on the Bench all the same.
   */
  drawerDespiteThreat?: boolean;
  /** The turn's Energy is attached to pay the Active's retreat to the `drawer`, from the first turn on. */
  drawerPays?: boolean;
  /** Cyrano and Ultra Ball are held when what they would take wouldn't be put into play now. */
  /** On unless set to false (`withDefaults` in plan.ts). */
  searchOnlyToUse?: boolean;
  /**
   * The turn's Energy isn't left on an Active about to be Knocked Out that still couldn't attack, and is attached
   * somewhere before a card shuffles the hand away.
   */
  /** On unless set to false (`withDefaults` in plan.ts). */
  noWastedEnergy?: boolean;
  /**
   * The hand's only Energy isn't put on a Benched Pokemon it alone readies to attack (`heldOffBench`): for a deck
   * that can't bring it up this turn and loses Benched attackers to gusts. Off for decks that swap the readied
   * Pokemon in at once (Subjugating Chains) or evolve it (Riolu).
   */
  holdBenchEnergy?: boolean;
  /**
   * Late in the game, a Pokemon whose Ability is needed is still benched when a Benched one worth as many Prizes is
   * there already.
   */
  drawAmongLiabilities?: boolean;
  /**
   * With nothing to Knock Out, Energy and a retreat go to the most damage on their Active, when the
   * Active as it stands does little (see `hitLine` in koPlan.ts). For an `energyForKnockOut` deck.
   */
  hitLine?: boolean;
  /**
   * Under a hand attack (Resentful Refrain) every deck plays its hand down with any card that can go (`refrainDump`). `true`:
   * its attack's own search (Talon Hunt) also takes fewer cards. `'discards'`: that, and the hand goes down by Golden Flame,
   * Blowtorch, Ultra Ball and Judge instead.
   */
  playsHandDown?: true | 'discards';
  /** Meowth ex, in hand or by Ultra Ball, for the Crispin or Hilda that lets a Mega attack this turn (`meowthEnergy` in strike.ts). */
  meowthForEnergy?: boolean;
  /**
   * The Knock Out search also plays Energy Switch, and Ultra Ball for the Meowth ex that fetches Crispin (or, for the win,
   * Boss's Orders).
   */
  switchForKnockOut?: boolean;
  /**
   * The Knock Out search also benches these Basics from the hand to bring them up and attack this turn, for a Knock
   * Out worth 2 or more Prizes (or the game), while `when` holds. `upTo` (default 1) benches several in a row: for an
   * attack that counts the Benched Pokemon (Full Moon Rondo). `minPrizes` (default 2) is the least Prizes a Knock Out
   * must take to bench for it: 1 for a deck that aims at a one-hit Knock Out of anything (Dipplin's Do the Wave).
   * `fill`: more Basics that only make up the numbers, for such an attack of a Pokemon already in play: one set of each
   * size is tried, `cards` first, and they get no Energy.
   * `hits`: a `hitLine` deck also benches one for a hit of at least this much, when the Active can do none (Passimian
   * into Crustle).
   */
  benchForKnockOut?: {
    cards: CardName[];
    when?: Condition;
    upTo?: number;
    minPrizes?: number;
    fill?: CardName[];
    hits?: number;
  };
  /**
   * Supporters the Knock Out search also plays for the damage they add, their search taking nothing (Ethan's
   * Adventure: Buddy Blast does 60 more for each one in the discard pile). Tried one at a time, like Kieran.
   */
  knockOutSupporters?: CardName[];
  /**
   * Trainers whose finds the Knock Out search tries, as it does a tutor Ability's (Hilda, Petrel, Fighting Gong): one is
   * played when what it finds takes more Prizes than the hand does (see `tutorLine.ts`). Also for who is promoted
   * (`linePromotion`).
   */
  findersForKnockOut?: CardName[];
  /** The Knock Out search also plays Rare Candy with a Stage 2 card in hand. */
  candyForKnockOut?: boolean;
  /**
   * A Stage 2 card that Rare Candy in hand brings down this turn counts as one to play now, so Ultra Ball and the like go for
   * it instead of waiting (`candyBrings` in candy.ts).
   */
  searchesForCandy?: boolean;
  /** An Active worth all their remaining Prizes, about to be Knocked Out, retreats unless its attack wins. */
  /** On unless set to false (`withDefaults` in plan.ts). */
  retreatLastPrizes?: boolean;
  /**
   * The Pokemon that comes up from the Bench to search (Celebi's Traverse Time) while no `until` is in play and there is
   * no Knock Out to take (`celebiStep` in solar.ts).
   */
  searcher?: {
    card: CardName;
    until: CardName;
    /** It comes up only once no Ability or free search Item is left that may turn the turn into a Knock Out. */
    afterFreePlays?: boolean;
  };
  /**
   * Of Knock Outs that take the same Prizes, the one whose attacker gives up the fewest to the opponent's next turn; the
   * same for who is promoted, by the Knock Out line each would have next turn (`linePromotion`).
   */
  weighsReply?: boolean;
  /** An Active that falls next turn evolves into the Mega in hand that would not (`evolveToSurvive` in strike.ts). */
  evolvesToSurvive?: boolean;
  /** Of Knock Out lines for the same Prizes, the one that leaves more main attackers with an attack paid for. */
  linesReady?: boolean;
  /** Only the second half of `weighsReply`, between turns: who is promoted after a Knock Out. */
  promotesForLine?: boolean;
  /** An Active in danger doesn't hide behind the start of an attacker's first line (`hideDamaged`). */
  keepsFirstLine?: boolean;
  /**
   * The lines of a main attacker the deck can't do without (2: two N's Zoroark ex): with no more than this many in
   * play, one still to evolve isn't given up in place of another Pokemon, even one worth more Prizes (`neededLine`).
   */
  keepsLines?: number;
  /**
   * A deck that puts several Grass Energy down a turn (Teal Dance, Ripening Charge): Knock Out lines play Night Stretcher
   * for the Grass those can still attach, Teal Dance leaves the Grass a big hit needs, and it goes on the Bench first
   * once the Active can attack and is about to be Knocked Out.
   */
  grassEngine?: boolean;
  /**
   * With a lone Active and no Basic in hand, a search Item is played even when what it finds can't be used at once, and
   * on the first two turns it takes the board's first Basic (not Meowth ex, which waits for a Supporter turn).
   */
  searchesWhenStranded?: boolean;
  /** Energy Switch outside a Knock Out line only powers these, and takes nothing off them. */
  switchOnto?: CardName[];
  /**
   * Night Stretcher is kept for these (the first that applies, with none in hand or play), a Basic Energy that
   * completes a `switchOnto` attacker's attack, or a Knock Out line.
   */
  recover?: { card: CardName; when?: Condition; copies?: number }[];
  /** Chien-Pao's Snow Sink discards our own Area Zero to shed liabilities (see `box.ts`). */
  trimOwnStadium?: boolean;
  /** Iron Leaves ex is held until Rapid Vernier takes a Knock Out or a needed switch (see `box.ts`). */
  vernier?: boolean;
  /** Energy Switch is played when it brings an attacker its attack (see `energySwitchMove`). */
  energySwitch?: boolean;
  /**
   * The Pokemon that draws from the Active Spot (Run Errand): retreated into for free when nothing can attack (see
   * `drawerSlot`), and what AZ's Tranquility brings up (see `tranquilityTarget`).
   */
  drawer?: CardName;
  /**
   * Pokemon that never take Energy from the hand (Slowking's Kangaskhan: it draws, the Slowkings attack, and
   * Energy is scarce). The Energy waits in hand instead.
   */
  noEnergy?: CardName[];
  /**
   * At most `upTo` Energy on each of `cards`, whatever for (see energyCap.ts). One of `notOnFalling` that falls next turn in the
   * Active Spot leaves the Energy to a Benched one of `fedFirst` that has none, unless it takes a Knock Out with it.
   */
  energyCap?: { cards: CardName[]; upTo: number; fedFirst: CardName[]; notOnFalling: CardName[] };
  /** Pokemon that never retreat while Active (Festival Lead's Dipplin: it stays up for Boom Boom Groove until Knocked Out). */
  noRetreat?: CardName[];
  /**
   * A Trainer playable only as the last card in the hand (Gladion's Final Battle). While playing it alone would take a
   * Prize, a search to the hand finding nothing is taken as the hand's last card (Ultra Ball), so it stays the only one.
   */
  lastCard?: CardName;
  /**
   * Items played just before this attack, which draws until the hand holds `drawsTo` cards, while the hand is
   * below that and `when` holds: each one played leaves the draw a card more to take.
   */
  burnBeforeDraw?: { attack: string; drawsTo: number; cards: CardName[]; when?: Condition };
  /**
   * Spare Stadiums, the first to go first, played just before a Supporter that shuffles the hand away: one dead card
   * less to draw again. The rest of the plan's rules for the card don't apply then.
   */
  burnBeforeShuffle?: { card: CardName; when?: Condition }[];
  /** The Knock Out search plays Crispin and Golden Flame: more Energy on the board (Storm Emerald counts it). */
  energyForKnockOut?: boolean;
  /**
   * Evolution cards played only for a Knock Out worth 2 Prizes or more, or when nothing better is there (a 2-Prize
   * evolution where a 1-Prize one does the job): see `lineWithLastResort` in koPlan.ts. Otherwise they stay in hand.
   */
  evolveLastResort?: CardName[];
  /**
   * Evolution cards kept in hand rather than played onto a Benched Pokemon while `when` holds (an unevolved
   * Kadabra and the Alakazam in hand rebuild the hand after a Judge). `active`: nor onto the Active.
   */
  holdBenchEvolution?: { card: CardName; when: Condition; active?: boolean; note?: string }[];
  /**
   * An attack that grows with the hand (Alakazam's Powerful Hand: `perCard` damage per card). Once its Pokemon is
   * in play the hand is hoarded down to the cards a Knock Out needs (see `handAttack.ts`).
   */
  handAttack?: { pokemon: CardName; attack: string; perCard: number };
  /**
   * Basics benched whenever there is room, beyond what the board asks for: the deck sets up all game (Alakazam:
   * Abra and Dunsparce, since Run Away Draw and Teleporter keep freeing the Bench). The hand floor still applies.
   */
  keepBenching?: CardName[];
  /**
   * Late in the game, `keepBenching` cards that are liabilities (an easy gust for Prizes) are still benched while the
   * opponent has more than `above` Prizes left: the first entry whose `when` holds. Left out: not late.
   */
  keepBenchingLate?: { above: number; when?: Condition; note?: string }[];
  /**
   * Energy goes to preparing a main attacker before arming a secondary one, unless that gets a Knock Out. On for a
   * deck with secondary attackers unless set to false (`withDefaults` in plan.ts).
   */
  buildMainFirst?: boolean;
  /**
   * Energy goes to an attacker still to evolve that has none for an attack yet before a second one on another that
   * can already pay one (a Gabite with an Energy waits behind a bare Gabite: Garchomp ex attacks for one Energy, and
   * the second one on an Active Gabite was lost with it). No `keyAttack` decks. `'evolved'`: evolved attackers too, but not for
   * Legacy Energy (Starmie Froslass).
   */
  spreadEnergy?: boolean | 'evolved';
  /**
   * The turn's Energy goes to a Benched attacker instead of an Active one that can already attack and falls next turn,
   * unless it brings a Knock Out (`spareForBench` in plan.ts).
   */
  spareEnergyBenched?: boolean;
  /**
   * Cards and Abilities the Knock Out search doesn't know: tried out on a copy and used when the turn then takes more
   * Prizes (`tryPlays.ts`). Psychic Embrace, the Technical Machines, Professor Turo's Scenario and Penny also have steps of
   * their own there.
   */
  tries?: string[];
  /** The attack that throws Basic Energy from the hand for its damage (Make It Rain): see `fuel.ts`. */
  fuelAttack?: string;
  /** Groups of the deck's cards by job, named as the instructions name them ("mainAttacker", "draw engine"). */
  roles?: Record<string, CardName[]>;
  lines?: Line[];
  /** Replaces the general order of play; leave out to follow it. */
  sequence?: Step[];
  priorities?: Priorities;
  attach?: AttachRule[];
  uses?: UseRule[];
  attacks?: AttackRule[];
}
