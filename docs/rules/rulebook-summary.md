# Pokémon TCG rules: working summary

Source: the official web rulebook, `asc_rulebook_en.pdf` in the repo root (44 pages, "Last updated February 2026").
The PDF is git-ignored. This file is a **summary for implementers**, written from a text-only extraction of the
PDF (diagrams and card art were not seen). When this file and the PDF disagree, the PDF wins. When this file
and the **Clarifications** section disagree, the Clarifications win (they are the project owner's decisions).

Page references are PDF page numbers (`p.N`).

---

## 1. Clarifications from the project owner

> Decisions that override or refine the rulebook. Add new ones at the bottom; never delete without asking.

_None yet._

---

## 2. How to win (p.3, p.8, p.21)

A player wins by any of:
1. Taking all of their Prize cards.
2. Knocking Out all of the opponent's Pokémon in play (the opponent has no Pokémon left, e.g. no Benched Pokémon
   to replace a Knocked Out Active).
3. The opponent has no card to draw at the **beginning of their turn**.

- Being unable to draw because a **card effect** told you to draw is *not* a loss. Draw what you can and continue.
- **Both players can win at the same time** (e.g. one takes their last Prize while the other has no Bench to
  replace their Active). Then play a **tiebreaker game**: full setup again (6 Prizes, coin flip); the first player
  to take a Prize card (or otherwise have fewer Prizes remaining) wins. If you won in *two* ways and the
  opponent in only one, you win outright.

## 3. Zones (p.7)

- **Active Spot**: exactly one Active Pokémon per player. Only the Active Pokémon attacks. A player must always have one.
- **Bench**: up to **5** Pokémon (some card effects may raise this; the owner expects up to 8). Every in-play
  Pokémon that isn't Active must be on the Bench.
- **Hand**: 7 cards at start, hidden from the opponent.
- **Deck**: 60 cards, order unknown to everyone; counts are public.
- **Prize cards**: 6 cards set aside face down from the top of the deck during setup. Taking a Prize puts it into hand.
- **Discard pile**: face up, public. Knocked Out Pokémon and all attached cards go here.
- **Lost Zone**: out of the game for good (not recoverable, not playable).
- The in-play area is shared; each player has their own Active and Bench sections.

## 4. Setup (p.8, p.18)

1. Coin flip; the winner chooses who goes first.
2. Each player shuffles their 60-card deck and draws 7.
3. Each player must have a Basic Pokémon: put one face down as Active, and up to 5 more face down on the Bench.
4. **Mulligan** (no Basic in the opening hand): reveal the hand, shuffle it back, draw 7 again; repeat.
   - Both players mulligan: both reveal, then start over as normal.
   - Only one player mulligans: that player waits until the other has finished setting up, then mulligans until
     they have a Basic. After that, the other player may **draw one card per extra mulligan** the opponent took, and
     may bench any Basic Pokémon drawn this way.
5. Put the top 6 cards of the deck aside face down as Prizes.
6. Both players flip their Active and Benched Pokémon face up; the game begins.

## 5. Turn structure (p.9-15)

1. **Draw** a card (no card to draw = lose).
2. **Actions, in any order:**
   - A. Put Basic Pokémon from hand onto the Bench (any number, while there is room).
   - B. Evolve Pokémon (any number).
   - C. Attach **one** Energy card from hand to one of your Pokémon (once per turn).
   - D. Play Trainer cards (any number of Items and Pokémon Tools; **one Supporter** and **one Stadium** per turn).
   - E. Retreat the Active Pokémon (**once per turn**).
   - F. Use Abilities (any number; they are not attacks, so you can still attack afterwards).
3. **Attack**, then the turn ends. (Attacking ends the turn; do everything else first.)
4. **Pokémon Checkup** between turns.

First-turn restrictions:
- The **first player skips the attack step** on their first turn.
- **Neither player can evolve** a Pokémon on that player's first turn (unless a card says so).
- The **first player cannot play a Supporter** on their first turn.

### Evolution (p.11)
- Play an Evolution card from hand on top of the Pokémon it "Evolves from"; the Pokémon must have been in play
  **since the start of your turn** (not newly played this turn).
- A Pokémon cannot evolve twice in one turn, and cannot evolve on the turn it entered play.
- Works for Active or Benched Pokémon.
- The evolved Pokémon **keeps** attached cards and damage counters; it **loses** Special Conditions and
  effects of attacks.
- It cannot use the attacks/Abilities of its previous stage unless a card says so.
- The "Evolves from" name must match exactly (see names, section 9).

### Trainers (p.12)
- Do what the card says, obey the rule printed on it; most are discarded afterwards.
- **Supporter**: one per turn. **Item** and **Pokémon Tool**: unlimited. A Tool is attached to a Pokémon;
  **one Tool per Pokémon**.
- **Stadium**: stays in play; only one Stadium in play at a time (shared between both players); a new one
  **discards the old one** and ends its effects; you cannot play a Stadium with the **same name** as the one
  in play; one Stadium per turn.

### Retreat (p.12)
- Discard Energy from the Active Pokémon equal to its Retreat Cost (no cost listed = free), then swap with a
  Benched Pokémon. Damage and attached cards stay with each Pokémon.
- **Asleep or Paralyzed Pokémon cannot retreat.**
- Moving to the Bench (retreat or otherwise) clears Special Conditions and attack effects.
- You may still attack with the new Active Pokémon after retreating.

### Attacking (p.13-14, p.19-20)
Steps: (A) check you have the Energy and announce the attack; (B) apply effects that alter or cancel it;
(C) if Confused, flip for it (tails: attack fails, 3 damage counters on the attacker); (D) make required choices;
(E) do what the attack requires (e.g. coin flips); (F) apply pre-damage effects, deal damage, then other effects.

- Energy cost: typed Energy must match exactly; Colorless can be paid with any Energy; a cost of 0 needs nothing.
- Anything on the card that is not an Ability or similar is an attack (even one that deals no damage).

**Damage calculation order:**
1. Base damage (apply ×, −, + from the attack text). Attacks that "place damage counters" skip all later steps.
2. Effects on the attacker (Trainer cards, earlier attack effects such as "+40 before Weakness"). Stop if base
   damage is 0.
3. Add the defender's **Weakness** if it applies (usually ×2).
4. Subtract the defender's **Resistance** if it applies (usually −30).
5. Effects on the defender (Trainer/Energy cards, Abilities such as "takes 20 less damage").
6. Place 1 damage counter per 10 damage. Damage ≤ 0 places none.

- Weakness and Resistance apply **only to the Active Pokémon**, never to the Bench.
- Dual-type attackers: Weakness is checked against either type, then Resistance.

**Knock Out:** a Pokémon with damage ≥ HP is Knocked Out. It and all attached cards go to its owner's discard pile.
The opponent takes Prize card(s) (see section 8). The owner chooses a new Active from the Bench; if they cannot,
the opponent wins. An attack can hit several Pokémon (even the attacker), so check every affected Pokémon.

## 6. Pokémon Checkup (p.15)

Happens after each turn, in this order: **Poisoned → Burned → Asleep → Paralyzed**. Ability/Trainer effects that
say "between turns" or "during Pokémon Checkup" are also applied here: either all Special Conditions first and
then other effects, or the reverse, but **never interleaved**. After both players' checks, Pokémon with no HP
left are Knocked Out (replacement Active chosen; the opponent takes Prizes). Then the next turn starts.

## 7. Special Conditions (p.15-16)

Only an **Active** Pokémon can have them. Moving to the Bench or evolving removes all of them.

| Condition | Effect |
|---|---|
| **Asleep** | Cannot attack or retreat. At checkup, flip a coin: heads, it wakes up. |
| **Burned** | At checkup, place **2** damage counters, then flip: heads, recovers. |
| **Poisoned** | At checkup, place **1** damage counter. Stays until removed. |
| **Paralyzed** | Cannot attack or retreat. Recovers at checkup **after its owner's next turn**. |
| **Confused** | Before attacking, flip a coin: tails, the attack fails and the Pokémon puts **3** damage counters on itself. Not checked at checkup. |

- Asleep, Confused and Paralyzed are mutually exclusive: the most recent of those replaces the others.
- Burned and Poisoned are independent markers and stack with the others (e.g. Burned + Paralyzed + Poisoned).
- A Pokémon can't be Burned or Poisoned twice; a new one replaces the old.
- Only Asleep and Paralyzed prevent retreating.

## 8. Prize values when Knocked Out (p.23, p.26-39, p.42-43)

| Pokémon | Prizes the **opponent** takes |
|---|---|
| Ordinary Pokémon | 1 |
| Pokémon ex (includes Tera ex) | 2 |
| **Mega Evolution Pokémon ex** | **3** |
| Pokémon V, VSTAR, -EX, -GX | 2 |
| VMAX, TAG TEAM, V-UNION | 3 |

## 9. Names, decks and card classes

**Names (p.21):** an owner or form prefix is part of the name (Alolan Meowth ≠ Meowth ≠ Rocket's Meowth;
Iono's Tadbulb ≠ Tadbulb). The "ex" suffix is part of the name (Miraidon ≠ Miraidon ex). A card level is not.
Evolution requires an **exact** "Evolves from" name match.

**Deck building (p.22):** exactly **60** cards; at most **4** cards of the same name (Basic Energy excepted); at
least **1 Basic Pokémon**. Extra limits: **one ACE SPEC** card per deck (total, not per name); **one Radiant**
Pokémon; **one of each Prism Star** card.

**"Up to" vs "any amount" (p.21):**
- "Up to X" in an *attack* effect: any number from 0 to X.
- "Up to X" in a Trainer/Ability effect: any number from 1 to X.
- Open-ended deck/discard searches for any card: must choose at least 1.
- "Any amount" / "any number": 0 is allowed.

**Drawing/looking at more cards than the deck has (p.21):** draw/look at what is there and continue.

**Mega Evolution Pokémon ex (p.23), relevant to the opponent decks:** no special play rules (unlike the old
Mega Evolution Pokémon-EX that ended the turn). They can be Basic, Stage 1 or Stage 2 and follow normal
evolution rules (e.g. Mega Gardevoir ex evolves from Kirlia; Mega Kangaskhan ex is a Basic). They count as
Pokémon ex for card effects. Knocked Out: 3 Prizes.

**Tera Pokémon ex (p.27):** all attack damage to them is prevented while they are on the Bench (both players'
attacks). 2 Prizes.

**Trainer's Pokémon (p.24):** the Trainer name is part of the name, so Iono's Bellibolt ex evolves only from
Iono's Tadbulb.

**Other mechanics (appendices 8-28)**, low priority until cards using them are needed: VSTAR/GX Power once per
game, V-UNION (four pieces on the Bench together), BREAK, Radiant, Fossils (Item cards played as Basic Pokémon),
Restored Pokémon (not Basic, only via their Fossil card), Prism Star (to Lost Zone instead of discard),
Technical Machines, Ancient Traits, Team Flare Hyper Gear, Team Plasma. Older -EX / Mega -EX / -GX content in the
rulebook is for reference only.

---

## 10. Current engine versus the rules (as of the bot pacing work)

Source of truth for the engine: `src/engine/` (`actions.ts` reducer, `damage.ts`, `types.ts`, `query.ts`).

**Implemented: setup (rulebook p.8, p.18)**, tested in `src/engine/setup.test.ts`:
- `createInitialState` returns a game in `phase: 'setup'`: coin flip (`setup.coinWinner`), shuffle, draw 7, mulligans
  resolved automatically, no Active/Bench/Prizes yet.
- `ChooseFirst` (coin winner only, once) sets `firstPlayer`. Nothing else is allowed before it.
- `SetActive`, `PlayBasicToBench` (max `benchLimit`), `ReturnToHand` place or take back Basics.
- `ConfirmSetup`: from `place` it needs an Active, sets aside 6 Prizes from the top of the deck, then goes to `bonus`
  (if the player is owed a mulligan bonus) or `ready`; from `bonus` it goes to `ready`. The Active is locked once
  Prizes are set.
- `DrawMulliganBonus`: once, in the `bonus` stage, up to `setup.bonusDraws[player]` cards (one per mulligan the
  opponent took beyond the player's own count); drawn Basics may then be benched.
- When both players are `ready`, `beginGame` runs: `phase: 'main'`, `turn = firstPlayer`, `setup = null`, and the
  first player **draws a card** (start of their turn).
- Bot: `chooseSetupAction` / `runBotSetup` in `src/ai/bot.ts` (goes first when it wins the flip; Active = a Basic with an
  attack, lowest Prize value, then highest HP; benches every other Basic). The store runs it automatically
  (`dispatch` after any setup action, and when a game is created) and plays the bot's turn if it goes first.
- UI: `BoardView` shows the choice buttons, Ready, Draw N and a short caption; the opponent's placements stay face
  down until the game starts.

**Implemented: turn structure (rulebook p.9-14)**, tested in `src/engine/turn.test.ts`:
- Rule predicates exported from `actions.ts` and shared by the reducer, the bot and the UI: `canAttack`,
  `canPlayTrainer`, `canAttachTool`, `trainerKind` (Item / Supporter / Stadium / Tool from `subtypes`).
- First turn: the player who goes first cannot attack on turn 1 (`turnNumber === 1`) and cannot play a Supporter;
  the second player can do both on turn 2.
- Trainers: any number of Items; **one Supporter per turn** (`turnFlags.supporterPlayed`); **one Stadium per turn**
  (`stadiumPlayed`) that cannot share a name with the Stadium in play. A Stadium goes into `state.stadium`
  with `stadiumOwner`; the one it replaces goes to its **owner's** discard pile.
- Pokemon Tools: `AttachTool` (Active or Bench). Attached Tools are a list, `PokemonInPlay.tools`, limited by
  `toolLimit(pokemon)` (1; a rare card effect that allows a second Tool would raise it). All of them go to the discard
  pile with their Pokemon when it is Knocked Out. Tools can't be played with `UseTrainer`.
- Attached Energy is stored as **cards** (`PokemonInPlay.energyCards`, card ids); `attachedEnergy(pokemon)` derives the
  types they provide for attack costs. When a Pokemon is Knocked Out, its Energy cards, Tool and the Pokemon all go
  to its owner's discard pile (rulebook p.14); paying a retreat cost moves the discarded Energy cards to the discard
  pile too (the first N attached are discarded; the player does not choose yet). Special Energy that provides
  several types or has effects is not modelled (every Energy card provides the single `provides` type).
**Implemented: evolution and Special Conditions (rulebook p.11, p.15-16, p.20)**, tested in
`src/engine/evolution.test.ts`, `status.test.ts` and `games.test.ts`:
- `Evolve` (`canEvolve`): the hand card's `evolvesFrom` must exactly equal the target's current card name; the target
  must have been in play since the start of the turn (`turnPlayed < turnNumber`, so not newly played and not
  just evolved); and **neither player can evolve on their own first turn** (turn numbers 1 and 2). The evolution goes
  on top (`card`), the old cards stay in `PokemonInPlay.evolvedFrom`; damage, Energy and Tool are kept and Special
  Conditions end. A Knocked Out Pokemon discards the whole stack.
- `src/engine/status.ts`: `applyStatus` (only the latest of Asleep/Confused/Paralyzed; Burned and Poisoned stack, no
  duplicates), `clearStatus`, `removeStatus`, `isImmobilized`, and `inflictStatus(state, player, status)`, the way card
  effects give a condition: it only ever lands on the player's **Active** Pokemon. **Nothing calls it yet** (attack
  effects are step 6). **Benched Pokemon never have conditions**: `clearBenchStatus` runs at the end of every
  `applyAction` (a guarantee on top of retreating/evolving clearing them), and the board only shows conditions on the
  Active Pokemon.
- Asleep and Paralyzed Pokemon cannot attack or retreat. Moving to the Bench (retreat) or evolving clears conditions.
- Confused: before attacking, flip; tails means the attack doesn't happen and the attacker takes 3 damage counters
  (it can Knock itself Out and the opponent takes a Prize). The failed attack still ends the turn.
- Pokemon Checkup runs after **every** turn (`pokemonCheckup`) for **both** players' Active Pokemon, in the order
  Poisoned (+1 counter), Burned (+2, flip to recover), Asleep (flip to wake), Paralyzed, then Knock Outs. Paralyzed
  recovers only at the checkup after its owner's own turn (the ending player's Pokemon), not at the opponent's.
- **Attacking now ends the turn** (rulebook p.13): `Attack` runs the checkup and passes the turn unless it won the game.
  `EndTurn` runs the same `finishTurn`.
- Bot: evolves whenever it can, then attaches Energy, benches, plays Trainers, and attacks last (since attacking ends
  the turn).
- UI: an Evolution card in the hand is picked up like Energy/Tools (click it, then click the Pokemon to evolve).
  The board shows no conditions, damage or attached cards (removed on request).

**Implemented: Knock Out, Prizes, winning (rulebook p.8, p.14, p.21)**, tested in `src/engine/knockout.test.ts`:
- Prizes taken = the Knocked Out card's `prizeValue` (Mega ex 3, ex 2, else 1; the top card of an evolved Pokemon
  counts), capped at the Prizes remaining. Prize cards go to the hand. The Pokemon, its evolution stack, Energy and
  Tool all go to its owner's discard pile.
- **Replacement Active is chosen by its owner**: after a Knock Out with Benched Pokemon the game enters
  `phase: 'promotion'` with the owner(s) in `pendingPromotions`, and nothing else can happen until each plays
  `Promote { benchIndex }`. After an attack's Knock Out the choice comes right after the attack, then the Pokemon
  Checkup runs; a Knock Out at the checkup pauses before the next turn starts (`promotionResume` says what to do
  next). If both Actives are Knocked Out at one checkup, both owners choose.
- Win conditions are decided together by `resolveWinners` after each Knock Out step: took the last Prize, or the
  opponent has no Pokemon left (no Active and no Bench), or the opponent could not draw at the **start of their
  turn**. (A card effect that draws more than the deck holds just draws what is left; it never loses.)
- **Both players winning at once** is a tie (`tie: true`, `winner: null`): a player who wins in more ways than the
  opponent still wins outright; equal ways is a tie.
- **Tiebreaker game** (`GameState.tiebreaker`): a full new game with the same decks (the store's `startTiebreaker`
  starts it automatically after a tie); the first player with fewer Prize cards remaining than the opponent wins.
- Bot: `choosePromotion` (prefers a Pokemon that can attack, then more Energy and HP), `actingPlayer(state)` (who
  must act: a pending promotion's owner, otherwise whoever's turn it is). The store runs the bot's promotion and
  setup choices automatically (`settle`).
- UI: during `promotion`, click a Benched Pokemon to make it the new Active; the caption says "Choose your new Active
  Pokemon." and End Turn is disabled.

**Implemented: Abilities framework and the Pokemon popup (rulebook p.12)**, tested in `src/engine/abilities.test.ts`:
- `src/engine/abilities.ts`: `UseAbility { target, abilityIndex }`; `abilityUnavailableReason(state, player, target,
  index)` returns why an Ability can't be used (or null). Generic rules: your own turn in the main phase; an
  Ability can be used once per turn (per Pokemon, or across all Pokemon when the text says "You can't use more than
  1 X Ability each turn"; tracked in `turnFlags.abilitiesUsed`); using one does not end the turn.
- **Only Abilities in the `IMPLEMENTATIONS` registry can be used**: Mega Kangaskhan ex *Run Errand* (draw 2, Active
  only), Fezandipiti ex *Flip the Script* (draw 3 if one of your Pokemon was Knocked Out during the opponent's
  last turn; `GameState.knockedOutTurn`), Lunatone *Lunar Cycle* (needs Solrock in play and a Basic Fighting Energy
  to discard, draw 3). Every other Ability is listed but unavailable with a reason: "Passive: always in effect",
  "Triggers when this Pokemon is played", or "Not implemented yet" (activated Abilities that need choices, e.g.
  Metal Maker, Golden Flame, Metallic Signal). Adding one = adding an entry to that registry.
- `attackUnavailableReason` and `retreatUnavailableReason` (in `actions.ts`) are the single source of truth for the
  reducer and the UI (not your turn, first-turn attack ban, Asleep/Paralyzed, already attacked/retreated, not enough
  Energy, ...). The bot also uses available Abilities before attacking.
- UI (`src/views/PokemonPopup.tsx`): clicking a Pokemon in play opens a popup with its card art (exactly the hover
  preview's size) on the left and, on the right, its HP/Energy/Tool/status, Abilities and attacks. Anything usable is a
  button; the rest are muted with the reason. Opponent's Pokemon open read-only. Esc, the backdrop or x closes it;
  using something closes it.
- **Retreat lives in your Active Pokemon's popup** (bottom right): choose which Benched Pokemon switches in, and, when
  more Energy is attached than the retreat cost, which Energy cards to discard (`Retreat { benchIndex, discardEnergy }`,
  indices into `energyCards`, exactly `cost` of them; omitted = the first attached, which is what the bot does). With
  exactly enough Energy there is nothing to choose and all of it is discarded. Picking too many or too few Energy is
  allowed but shown in red and keeps Retreat disabled. Bench popups no longer have a Retreat control, and clicking a
  Benched Pokemon no longer retreats directly. Tested in `src/engine/retreat.test.ts`. Selecting an Energy/Tool/Evolution card from the hand still attaches/evolves on
  the next Pokemon click, and setup/promotion clicks behave as before.

**Attached cards on the board (`PokemonUnit` in `BoardView.tsx`)**: a Pokemon is drawn with its attached cards tucked
underneath it: **Energy poke out to the left, Tools to the right**, one strip (0.2 card widths) per card, the first
attached nearest the Pokemon (a second Tool simply pokes out further right). Hovering a strip previews that card;
clicking it opens the details popup for the attached card (art, text, "attached to X"; no attacks or retreat), while
clicking the Pokemon itself opens the Pokemon's popup. While an Energy/Tool/Evolution card is selected from the hand,
or after a Knock Out, a click on a strip acts on the Pokemon instead. **Benches widen to fit**: the bench box grows by
one strip per attached card on the Bench (the larger of the two players' totals, so both rows and the board stay
aligned and centred). The Active spot keeps its card centred by reserving the same room on both sides. Wider
benches move the stadium (the hover preview's anchor) left, so on narrow windows the preview is a little smaller.

**Damage and conditions on the board (`src/ui/PokemonBadges.tsx`)**: each damaged Pokemon has a small red circle with white text
at the top left of its card showing the damage it has taken in HP (10 per damage counter; hidden at 0), and its Special
Conditions show along the bottom of the card art, in one row, left to right in the order applied, as colour-coded short
names: SLP (Asleep, indigo), BRN (Burned, orange), CNF (Confused, pink), PAR (Paralyzed, yellow), PSN (Poisoned, green). The Active Pokemon no longer has a
zone outline (the stadium zone keeps its outline).

**Drag and drop (`src/views/dragdrop.tsx`, rules in `src/views/dropActions.ts`)**: hand cards can be dragged (HTML5 drag and
drop): Energy and Tools onto one of your Pokemon (attach), an Evolution card onto a Pokemon it can evolve (evolve; only the
exact pre-evolution lights up), a Basic Pokemon onto your Bench (bench it; also when dropped on a benched Pokemon), and
during setup a Basic Pokemon onto the Active spot (make it the Active, replacing the current one), **Items and
Supporters onto the play zone**, and **Stadiums onto the Stadium zone** to play them. Valid targets get a faint
amber outline while dragging and a bright one under the pointer. What a drop does is decided by the same engine predicates
as the reducer (`canAttachEnergy`, `canAttachTool`, `canEvolve`, `canPlayBasicToBench`, `canSetActive`), so illegal drops
do nothing. Dragging is an alternative to the click flows, which all still work (click a Basic to bench it; click
Energy/Tool/Evolution then the Pokemon; click a Pokemon for its popup). Retreat is still done in the popup, not by
dragging. Tested in `src/views/dropActions.test.ts`.

**Play zone (`PlayZone` in `BoardView.tsx`)**: while you carry an Item or Supporter, a dashed amber zone appears
between your Active Pokemon (including the attached cards poking out of it) and the End Turn controls, sized from the measured
layout (about 134x218px at 1280x800, narrower as the Active collects attached cards, since it fills the gap). Dropping the card
there plays it (`UseTrainer`). If it can't be played right now (e.g. a second Supporter, a Supporter on the first player's
first turn) the zone says why and accepts nothing; this uses
`trainerUnavailableReason`, which `canPlayTrainer` is now derived from. The zone only exists during such a drag (dragging
Energy, Tools, Pokemon or Stadiums never shows it). Clicking an Item/Supporter/Stadium in the hand still plays it as before.
Tools are not play-zone cards (they attach to a Pokemon). While you carry a Stadium, the Stadium zone (`StadiumDropZone`)
shows the same dashed target over itself, with the reason when it can't be played (e.g. the same name as the one in play).

**Bot pacing (`src/store/gameStore.ts`)**: the bot waits `BOT_ACTION_DELAY_MS` (1000 ms) before **each** of its actions,
including ending its turn, and before choosing its replacement Active after a Knock Out (`resolveBotPromotions`), so its
play can be followed. The player's own actions, the Knock Out itself and the game's reactions are still immediate; the bot's
setup (done face down) is not delayed. While the bot acts the store is `busy` (End Turn disabled). One helper,
`afterChange`, decides what follows any state change: a tie starts the tiebreaker, a pending bot promotion is made, or the bot
takes its turn. The delay is a constant in the store, not part of the engine, so tests and the bot-vs-bot simulations run at
full speed.

- Per-turn flags (`energyAttached`, `attacked`, `retreated`, `supporterPlayed`, `stadiumPlayed`) reset every turn.
- Bot: only attacks when `canAttack` and only plays Trainers `canPlayTrainer` allows (a test runs 8 full games
  and fails if the bot ever picks an action the engine rejects).
- UI: Energy and Tools are picked up by clicking them in the hand (amber ring), then clicking the Pokemon to attach
  to (Active or Bench); clicking the card again or pressing Escape cancels. Items, Supporters and Stadiums play on
  click; clicking a benched Pokemon with nothing selected retreats to it.

**Implementation notes (decisions made while implementing; override in section 1 if wrong):**
- Opening Prizes are set aside when a player confirms (rulebook order: Active/Bench, then Prizes, then the mulligan
  bonus draw), so bonus cards come from below the Prizes.
- When both players mulligan, the counts cancel; only the difference gives a bonus draw.
- A player may decline the bonus draw by pressing Ready without drawing.
- The bot does not reveal anything; the player's own setup is not hidden from the (digital) opponent logic.
- Fewer/more than 5 Bench Pokemon: setup uses `benchLimit` (5 now; see section 3).

**Implemented: deck searches (groundwork for card effects)**, tested in `src/engine/search.test.ts`:
- A card effect starts a search with `beginSearch(state, PendingSearch)` (in `actions.ts`, called from inside the reducer).
  `GameState.pendingSearch` then blocks every action except `ResolveSearch { picks }` (positions in the deck, 0 = top).
- `PendingSearch`: `scope` (`all` = "search your deck", or `top` / `bottom` N cards), `filter` (supertype, subtype, name,
  type; cards that don't match are still shown but can't be taken), `min` / `max` ("up to"; clamped to the valid cards and,
  for the Bench, the free spots), `destination` (`hand`, `bench` = Basic Pokemon only, `discard`, `top`) and `rest`
  (`shuffle`, `bottom`, `keep` for the cards looked at and not taken). `src/engine/search.ts` has the pure helpers
  (`searchChoices`, `searchLimits`, `sortChoices`).
- Cards going to the hand are not named in the log; cards put on the Bench or in the discard pile are.
- The bot answers its own search at once (`runBotSearch`, called from the store's `settle`), taking valid cards in deck order.
- UI: `src/views/DeckSearchPopup.tsx`, a modal carousel. Valid cards come first, a divider, then the invalid ones greyed
  out (a top / bottom look keeps deck order and labels each card's position; a whole-deck search sorts by type and name so the
  shuffled order isn't shown). Click to select (over the limit is allowed but flagged red and blocks Confirm), "i" opens the card
  details, arrows / keyboard scroll, and Escape or "Take nothing" is only offered when the effect allows taking nothing.
- In dev, `__ptcg.search({...})` in the console opens a search (see `src/main.tsx`) since no card effect uses it yet.

**Card effects:** see `docs/card-effects.md` for what is implemented per deck and what blocks the rest.

**Still not implemented:** most Abilities (see above: only three are usable); Stadium *effects* (a Stadium can be played but does nothing); Tool *effects*;
anything that *inflicts* a Special Condition or applies other attack effects (attack text is not interpreted);
choosing which Prize card to
take (they are taken from the end of the pile, equivalent since they are face down and unknown).

**Wrong or simplified:**
- Trainer cards have no effects yet: Items and Supporters are discarded without doing anything (the engine only
  understands the tags `heal30` and `draw2`, which no card carries). This is step 6 below.
- The board shows attached Energy and Tools (strips), damage and Special Conditions on Pokemon (see the display note
  in section 10); it still shows no game-over message.
- Bot (`chooseAction`) never uses Abilities. Because Trainer cards do nothing yet, the bot discards its Items
  without ever fetching Energy, so bot-vs-player games can stall with no attacks until the decks run out.
- Attack effect text is not interpreted: an attack always does its printed base damage and nothing else, so
  e.g. "Rapid-Fire Combo 200+" (flip until tails, +50 per heads) always does exactly 200. The popup shows the real text.
- The UI shows no game-over, win/lose or tie message (the banner was removed on request); the engine sets
  `phase: 'game-over'`, `winner` / `tie`.

## 11. Card data (`src/cards/cards.json`)

Pipeline: `npm run fetch-cards` (Limitless -> `data/cards.json` + `cards.db`) and `npm run fetch-card-extras`
(TCGdex -> `data/card-extras.json`, cached and re-runnable) feed `npm run build-cards`
(`scripts/build-card-data.mjs`), which writes `src/cards/cards.json`. 1,117 cards. Tests: `src/cards/data.test.ts`.

**`CardDef` fields now available** (`src/engine/types.ts`): `id, name, supertype, subtypes, hp, type, weakness,
resistance, retreat, attacks, text, provides, imageUrl` plus:
- `evolvesFrom`: exact name of the card it evolves from. Present on every Stage 1/Stage 2 Pokemon and on Mega ex
  that evolve (a Mega ex evolves from whatever the base Pokemon evolves from, e.g. Mega Abomasnow ex from Snover).
  Basic Pokemon (including Basic Mega ex such as Mega Kangaskhan ex) have none. TCGdex lacks this on 30 cards from
  the newest sets (DLR, 30C); the fetch script fills them from other printings with the same name, accepting a value
  only if every printing agrees (`evolveFromSource` in `data/card-extras.json` records where it came from).
- `prizeValue` (Pokemon only): 3 for `Mega ... ex`, 2 for `... ex`/`... EX`, otherwise 1.
- `abilities`: `{ name, effect }[]`, every Ability on the card. Limitless' single ability is kept verbatim; TCGdex
  adds any extra or missing ones (energy symbols normalised to `[W]`, HTML stripped). `text` still contains them
  as `Name: effect`.
- `tags`: `ex`, `EX`, `Mega`, `Tera`, `ACE SPEC` (Pokemon, Trainers and Energy as applicable).

**Still missing:**
- Structured Trainer effects: only the free text exists, and the engine understands just the `heal30` and `draw2`
  tags. This belongs with the card-effects work (step 6 below), not the data pipeline.
- Attack damage modifiers (`30+`, `100x`) are reduced to the base number; the meaning is only in the attack text.
- 7 cards could not be fetched from either source and are absent from the data:
  M7-30 Mega Absol Z ex, M7-57 Mega Lucario Z ex, M7-60 Varoom, M7-61 Revavroom, M7-74 Bonding Sash,
  M7-75 Korrina's Determination, MP-143 Lida (see `data/cards.failures.json`). Retry `npm run fetch-cards` later.
- SP-296 Champions Festival has no TCGdex extras (set code not resolved); it is a Stadium and has all Limitless data.

## 12. Suggested implementation order

1. ~~**Card data:** add `evolvesFrom`, Prize value, Ability data and rule-box markers.~~ Done (section 11).
2. ~~**Setup:** coin flip, choosing Active and Bench, mulligans, Prize cards.~~ Done (section 10).
3. ~~**Turn structure:** first-turn restrictions, Supporter/Stadium limits, playing Stadiums and Tools.~~ Done (section 10).
4. ~~**Evolution, Special Conditions and Pokémon Checkup** (fix Paralysis timing, add Confused).~~ Done (section 10).
5. ~~**Win conditions:** Prize values, choosing a replacement Active, both-win tiebreaker.~~ Done (section 10).
6. **Card effects:** Abilities and Trainer effects through the `query` hook system, starting with the cards in
   the two opponent decks and the sample test deck (`docs/test-decks/sample.txt`).
