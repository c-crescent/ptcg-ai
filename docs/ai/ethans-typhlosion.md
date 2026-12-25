# Ethan's Typhlosion bot

Status: the plan is `src/ai/strategy/ethansTyphlosion.ts` (see "What was built"). Tuned against Cynthia's Garchomp
(2026-12-15), Mega Lucario and Mega Excadrill (2026-12-22), and its five worst matchups (2026-12-24).

## How the deck plays (the owner, 2026-12-15)

### Gameplan

- **Damage**: Buddy Blast (Typhlosion, 1 [R]) does 40, plus 60 for each Ethan's Adventure in the discard pile. It's
  the attack nearly every turn. Steam Artillery (flat 160 for [R][R][C]) is not a plan.
- **Engine**: Quilava's Bonded by the Journey fetches one Ethan's Adventure each turn. Play an Adventure every turn to
  build up the discard count.
- **Evolving**: always get at least one Quilava on the board for the engine. Rare Candy only for the 2nd/3rd
  Typhlosion, or when behind on tempo (see the follow-up rulings).
- **Turn order**: go second. Ethan's Pichu starts Active (free retreat, Zapping Draw). The Cyndaquils go on the Bench.
- **Bench build order**: 2 Typhlosion lines > 1st Dreepy > 3rd Typhlosion line > 2nd Dreepy. Victini, Shaymin and
  Fezandipiti ex are situational (below).

### Adventures

- **Discard fodder**: when paying Ultra Ball (2) or Secret Box (3), discard spare Ethan's Adventures first (each is
  +60). Keep one in hand to play for the search.
- **Always play them**: every Adventure in hand gets played, even when it finds nothing. The discard count is what
  matters.
- **What Adventure takes**: whatever evolves next turn first (Quilava for a Benched Cyndaquil, Typhlosion for a
  Quilava), then Cyndaquil while there are fewer than 2 lines, then a Fire Energy if there's none in hand.

### Energy and the Active spot

- **Energy** (only 5 Fire): one on each Cyndaquil/Quilava/Typhlosion line, Active first, so any of them can Buddy
  Blast. Never more than one on an Ethan's Pokémon, not even to pay a retreat (the owner, 2026-12-25). A front Quilava that
  falls next turn leaves it to the Benched line.
- **Pivot**: Pichu stays Active until a Typhlosion is ready, then retreats for free. Kieran's switch is the fallback.
- **Early attacks**: Pichu uses Zapping Draw when Active. Cyndaquil uses Ember only when its 30 Knocks Out (it discards
  an Energy).

### Support Pokémon

- **Victini**: on the Bench only against decks whose attackers are ex / Mega. Not against single-Prize decks.
  Not under Risky Ruins, unless a Knock Out needs it (the owner, 2026-12-25).
- **Shaymin**: only against decks that damage the Bench with attacks (Dragapult, Fezandipiti snipes, ...), and early,
  before the Cyndaquils get picked off.
- **Fezandipiti ex**: bench it on the turn after one of ours was Knocked Out, to draw 3 with Flip the Script. Cruel
  Arrow only to take a game-ending Prize.

### Items, Supporters, Stadiums

- **Brave Bangle**: on the attacking Typhlosion when the opponent's attackers are ex.
- **Kieran**: +30 only when it makes a Knock Out. Otherwise it's the switch.
- **Boss's Orders**: for a 2-Prize Knock Out (a Benched ex or support engine) when it wins the race. Save one for the
  last Prizes.
- **Special Red Card**: when the opponent has 3 or fewer Prize cards left and a big hand.
- **Redeemable Ticket**: when key cards (Typhlosion, Rare Candy, Adventure) are Prized, and **only once no Ethan's
  Adventure is left in the deck** (so the new Prizes can't hide one).
- **Lillie's Determination**: when the hand is dead (it can't advance the board or attack). Play Adventures, Items and
  Energy first so they aren't shuffled away.
- **Stadiums**:
  - Battle Cage against decks that put damage counters on the Bench.
  - Team Rocket's Watchtower against decks that rely on a [C] Ability (e.g. Lopunny, Dudunsparce).
  - Gravity Mountain only when the -30 HP on an opposing Stage 2 ex makes a Knock Out. It's also -30 on our
    Typhlosion (170 → 140), so not when that puts ours in Knock Out range.
  - Any of them to discard an opposing Stadium that helps the opponent.

### Rebuilding

- **Keep a second attacker ready**: before the first Typhlosion goes down, have a second one in play, or a Quilava with
  Typhlosion in hand. Recovery (Night Stretcher ×2, Lana's Aid, Sacred Ash) fills in behind.

## Follow-up rulings (the owner, 2026-12-15)

- **Pichu stays Active** until a Typhlosion can attack, even when something sturdier is on the Bench.
- **Gravity Mountain** is for the opponent's Stage 2 ex. Don't play it when the -30 puts one of our Typhlosion
  in the opponent's Knock Out range.
- **Third line stays Quilava** once 2 Typhlosion are in play, to keep the Adventure search going.
  It evolves too once no Adventure is left in the deck (2026-12-25).
- **Thin the deck early**: use as many Adventure searches as possible early (every Quilava's ability, every
  Adventure in hand).
- **Rare Candy early ("behind on tempo")**: only when the Typhlosion it makes can Knock Out the opposing Active
  with Buddy Blast this turn, and the opponent has 2 or more fewer Prize cards left than we do.
  Also for the 1st Typhlosion when no Quilava can be had (added 2026-12-22).

## What was built (2026-12-15)

The plan is `src/ai/strategy/ethansTyphlosion.ts` (tests in `src/ai/ethansTyphlosion.test.ts`). It goes second,
starts Pichu, benches 2 Typhlosion lines > Dreepy > a 3rd line (kept a Quilava) > Dreepy, takes Victini only when
the opponent's main attackers are ex and Shaymin only against bench snipers, puts one Fire Energy per line (Active
first) and Brave Bangle on Typhlosion against ex decks. Ultra Ball and Secret Box discard spare Adventures first,
then a spare Fire, and keep Typhlosion, Quilava and Rare Candy. Adventure takes Cyndaquil while fewer than 2 lines
are in play and at most one Fire Energy. Rare Candy waits for a Quilava in play, unless we're 2+ Prizes behind
and it Knocks Out. Redeemable Ticket waits for no Adventure left in the deck and a key card Prized. Ember only
when it takes a Prize. Gravity Mountain against an opposing Stage 2 ex, or for a Knock Out.

One new piece of the plan format: the `count` condition reads the `'prizes'` zone (the bot's own Prize cards).

**Ethan's Adventure is a Supporter.** "An Adventure every turn" means no other Supporter that turn: Boss's Orders,
Lillie's Determination, Kieran and Lana's Aid all compete with it. The plan plays Adventure first unless a gust
makes a Knock Out this turn and a Boss's Orders is in hand.

Not built yet: Kieran's +30 only for a Knock Out (the Knock Out search now plays it, but the general strategy still
plays it at other times), Special Red Card's "3 or fewer Prizes" half (it checks a hand of
6+ only), the Gravity Mountain self-range check, Lillie's only on a dead hand, and saving one Boss's Orders. The
general strategy plays those cards meanwhile.

## Damage mods vs Cynthia's Garchomp (2026-12-15)

Tuning request: damage mods on top of Buddy Blast, and Adventures into the discard early. Read 20 games (seed 1000)
with `tuning-method`, then verified on 300.

The math: Garchomp ex has 330 HP (400 with Cynthia's Power Weight), and 300 under Gravity Mountain. Buddy Blast does
40 + 60 per Adventure in the discard, 280 at most with the deck's 4. Brave Bangle adds 30, Kieran 30, and each Victini
10 (Victory Cheer stacks). So 4 Adventures + Bangle + 2 Victini is 330, and Gravity Mountain buys 30 more.

Misplays found and fixed:

- **The Knock Out search played too few mods** (`koPlan.ts` `extras`). It never tried Kieran's damage mode, only
  ever tried the first Stadium in hand, and never counted an Adventure played this turn (+60 at once). Now:
  - each boost sequence opens with one Stadium, each Stadium in its own sequence and before the no-Stadium one;
  - each sequence ends with one Supporter, either a boost one (Kieran, answered with its damage mode) or one in the
    plan's new `knockOutSupporters` (Adventure, whose search takes nothing).
  - Game 12 turn 15: 1 Prize left against an unweighted Garchomp ex. The bot played Lillie's Determination and hit
    for 230. Gravity Mountain + Adventure was the win. Kept as puzzle `garchomp-g12-t15-lethal`.
- **A boost Supporter after Boss's Orders.** The search counted a gust by Boss's Orders together with a Kieran
  boost, which is two Supporters in one turn. It now drops Boss's Orders as the gust when the boost took the
  Supporter. Game 284 turn 11 of the verify run: Boss's Orders, then no Kieran, 290 into 300.
- **No 2nd Victini.** `benchForKnockOut: Victini, upTo 2` against ex attackers. The search now also benches what
  Buddy-Buddy Poffin, Poké Pad or Ultra Ball fetch (`fetchedBenchers`). A pending search takes the picks that make
  a better Knock Out line than not taking them (`fetchPicks`, which replaced `fetchesLine`; it also takes two of a
  name).
- **Adventure held for a gust with no gust in hand.** The `first` rule's "a gust Knocks Out" now also needs Boss's
  Orders in hand (game 12).
- **Ultra Ball discarded Brave Bangle and Gravity Mountain** for a Drakloak (game 17 turn 4). Both are now `keep`:
  Bangle against ex attackers, Gravity Mountain against a Stage 2 ex.

Verify, 300 games paired on seeds 1000+, `ty-gar-base300` → `ty-gar-new300b`: **26.3% → 29.7%, +3.3 ±2.3**
(18 won→lost, 28 lost→won). The direction is positive, but the result is not a clear change. `searchedThenDiscarded`
went from 65 to 53 per 100 games, and `gustNoPrize` stayed at 0.

Then the four left open (same day, `ty-gar-new300b` → `ty-gar-fix4b`, 300 paired games):

- **Shaymin from Poké Pad.** A Basic the plan keeps off the Bench for now (`benchOnly` whose `when` fails) is now
  searched after one it would bench (`searchScore`: 350, behind the plain 300). A `benchForKnockOut` card may be held
  up to its `upTo`, past the board's places (`overfilled`). Poké Pad took Shaymin 19 times in 300 games (was 35) and
  Victini 48 times (was 33).
- **Secret Box in the Knock Out search** (`koPlan.ts` `boxed`, `boxPickSets`). It plays the Box with the plan's
  discards (Adventures first), takes each Stadium in the deck (one line each), the plan's Knock Out Supporter (else a
  boost one), a damage Tool and a boost Item, and `extras` plays them. The real search takes the line's picks
  (`fetchPicks`), and `chooseSearchAction` fills the kinds the line leaves free as it otherwise would. Played for a
  Knock Out 21 times in 300 games.
- **Spare Adventures to Secret Box.** A `prefer` rule plays Secret Box with 2+ Adventures in hand (`canSpare` then
  gives up anything but the kept cards). Turns that ended with a spare Adventure and a playable Secret Box went from
  5 to 0.
- **Recon Directive's pick for the Knock Out** (`tutorLine.ts` `tutorPick`). A search that must take a card (1 of the
  top 2) made `tutorPick` give up, because taking nothing was illegal. It now weighs the picks against each other and
  chooses only when one is worth more than another. Puzzle `garchomp-g284-t11-recon-bangle`: Brave Bangle over
  Buddy-Buddy Poffin for a 320 into 300 Knock Out.

Verify: `ty-gar-new300b` → `ty-gar-fix4b`: **29.7% → 31.3%, +1.7 ±0.9** (1 won→lost, 6 lost→won). Against the
day's baseline, `ty-gar-base300` → `ty-gar-fix4b`: **26.3% → 31.3%, +5.0 ±2.3, better**.

## Game by game vs Mega Lucario and Mega Excadrill (2026-12-22)

Read 40 games of each (`ty-luc0` 22.5%, `ty-exc0` 87.5%, seeds 1000+) with `tuning-method`, fixed what was misplayed, then
verified on 300 paired games each, look-ahead off:

| opponent | before | after | paired difference | won→lost / lost→won |
|---|---|---|---|---|
| Mega Lucario (`ty-luc-base300` → `ty-luc-new300`) | 27.0% | 30.7% | +3.7 ±2.0, no clear change | 12 / 23 (2 of the new games are draws) |
| Mega Excadrill (`ty-exc-base300` → `ty-exc-new300`) | 77.0% | 85.0% | +8.0 ±2.0, better | 7 / 31 |

The fixes were measured together, not one by one. Each has a puzzle:

| Misplay | Fix | Kept |
|---|---|---|
| With a lone Active, Adventure took Cyndaquil ×2 and a Pichu over the only Fire (Lucario games 11, 25, 35): every Basic was sorted ahead of everything else | Only the first Basic goes ahead, the Active isn't alone after it (`chooseSearchAction`, shared). Puzzle `ty-fire-over-pichu` | yes |
| Adventure took 3 Quilava, then 2 Typhlosion and a Cyndaquil, with no Fire in play or hand; first attack on turn 9 (Excadrill game 16) | Plan: with no Fire in hand or on a line, Adventure takes one first. Puzzle `ty-fire-over-third-quilava` | yes |
| Adventure took a 3rd Quilava with 2 Cyndaquil in play over a Fire for the second line (Lucario game 20, Excadrill game 35) | A copy with nothing to evolve from is a spare; only one copy counts as the card the turn waits on (`searchScore`, shared). Puzzle `ty-fire-over-spare-quilava` | yes |
| Fezandipiti ex sat in hand through three Knock Outs (Lucario game 18): the general rule wants a hand of 3 or fewer | `flipWithAnyHand` in the plan (the owner's rule: bench it the turn after a Knock Out). Flip the Script used 32 → 42 times in the 80 games. Puzzle `ty-flip-the-script` | yes |
| Fezandipiti ex benched next to a lone Active with the opponent at 2 Prizes and 2 Poffin in hand, then gusted for the game (Lucario games 7, 22) | `lastPrizesCanWait` (shared): another Basic or a Poffin fills the Bench first. Puzzle `ty-no-fez-at-two` | yes |
| Poké Pad and 2 Ultra Ball held for 4 turns for a Typhlosion with nothing to evolve from, a Dreepy waiting for Drakloak (Lucario game 30) | `tutorToPlayNow` (shared): the search takes the draw or search evolution that comes down now. Puzzle `ty-pad-for-drakloak` | yes |
| Rare Candy and Typhlosion in hand all game with no way to a Quilava, while Solrock took 70 HP Basics one by one (Lucario games 10, 11, 38). The Rare Candy rule forbade the play | Default since the owner's ruling (2026-12-22): Rare Candy for the 1st Typhlosion when no Quilava can be had (`quilavaInReach`): none in hand, no search in hand with one in the deck, no recovery card with one in the discard pile, no Drakloak or Fezandipiti ex draw left this turn | yes: as a switch with a looser check, audit +0.3 ±0.3 (Lucario) and +1.6 ±1.6 (Excadrill); as built, no result changed in 40 paired games of each |

Not checked: the shared fixes against other decks' matchups (only the tests and puzzles), and the look-ahead run.

What is left against Mega Lucario: most of its losses are never ahead (93 of 206) or have no attack before turn 4 (40). Solrock's
70 takes a Cyndaquil, Dreepy or Pichu a turn from turn 2, and a Mega Lucario ex (340 HP) takes two Buddy Blasts.

## The five worst matchups (2026-12-24)

Dhelmise, Starmie Froslass, Mega Lucario, Dragapult and Festival Lead (Crustle left out). Read 40 games of each (seeds 1000+),
nine ideas behind switches, each priced on the same 40 games with 16 playouts a changed play, then the five kept ones together on
300 paired games an opponent, look-ahead off:

| opponent | before | after | paired difference |
|---|---|---|---|
| Dhelmise | 22.7% | 24.7% | +2.0 ± 1.2 |
| Starmie Froslass | 19.0% | 21.3% | +2.3 ± 1.2 |
| Mega Lucario | 30.0% | 34.0% | +4.0 ± 1.3 |
| Dragapult | 28.7% | 31.7% | +3.0 ± 1.4 |
| Festival Lead | 42.3% | 43.0% | +0.7 ± 1.8 |
| all | | | +2.4 ± 0.6 (+1.8 ± 0.7 on the seeds the pricing didn't use) |

The main leak: 153 of the 703 promotions sent up a Dreepy, Drakloak, Victini, Shaymin, Pichu or Fezandipiti ex and the next turn
had no real attack, often with a Typhlosion that could have made one. Between turns the promotion score asks whether a Pokemon can
attack "this turn", which reads the opponent's Energy attachment as ours, so a Quilava or Typhlosion that needed its Fire Energy from
the hand counted as unable to. Dragapult's plan uses the same check (`keyAttackThisTurn`): not changed, not measured.

"Raw" is the difference in win rate over the 200 games, "audit" the same from the playouts. The code is in `buddyLines.ts` and
`koPlan.ts`, for this deck only.

| Idea | Raw | Audit | Kept |
|---|---|---|---|
| The Benched line that can Buddy Blast next turn, from what is in hand or can be searched, is promoted (`blastPromotion`). Puzzles `ty-promote-quilava`, `ty-promote-not-victini` | +3.5 ± 1.5 | +3.1 ± 0.9 | yes |
| Who is promoted between turns, by the Knock Out line each would have (`promotesForLine`, half of `weighsReply`) | +2.5 ± 1.1 | +1.7 ± 0.7 | yes |
| Night Stretcher and Lana's Aid take back the Typhlosion or Fire Energy that makes a Knock Out this turn. Puzzle `ty-lanas-aid-for-the-win` (Dhelmise game 17, a missed win) | +1.0 ± 0.7 | +1.1 ± 0.7 | yes |
| Kieran's switch brings a ready Typhlosion past an Active that can't pay its retreat, for a Knock Out. Puzzle `ty-kieran-past-drakloak` | +0.5 ± 0.5 | +0.1 ± 0.2 | yes: the right play, few cases |
| Our Stadiums aren't discarded against a deck with Festival Grounds. Puzzle `ty-keep-watchtower` | +0.5 ± 0.5 | 0.0 ± 0.2 | yes: the right play, measures flat |
| A bare Typhlosion that still has to draw its Fire Energy promoted over a wall | -1.0 ± 1.0 | +0.8 ± 0.5 | no: no clear gain |
| No Boss's Orders onto their one attacker line for the Prizes the Active gives while an Adventure can be played | +0.5 ± 0.9 | +0.3 ± 0.3 | no: too little to go against the owner's rule (`denies` in `koPlan.ts`) |
| `hitLine`: with no Knock Out, Energy and a retreat go to the biggest hit | 0.0 ± 1.2 | -0.6 ± 0.4 | no |
| With Rare Candy in hand a search takes a Typhlosion for the second Cyndaquil before a second Quilava | 0.0 ± 0.0 | +0.1 ± 0.1 | no: no result changed in 200 games |

## Two missed wins with Secret Box (2026-12-25)

Both against Mega Lucario, seed 1000, found by the misplay checks. Built in the Knock Out search (`koPlan.ts`), for this deck only.

| Missed win | Fix | Puzzle | Kept |
|---|---|---|---|
| Game 16, turn 13: a Quilava Active with its Energy, three Typhlosion in the discard pile, none in the deck. Secret Box (keeping the Poké Pad) for Sacred Ash and Kieran, Sacred Ash, Poké Pad for a Typhlosion, evolve, Brave Bangle, Kieran: 350 into 340 | `evolvedFromDeck`: Poké Pad or Ultra Ball for the attacker a Pokémon in play evolves into, after Sacred Ash when every copy is in the discard pile. `boxFinders`: Secret Box takes Night Stretcher, Poké Pad or Sacred Ash for it. `boxed` and `boxStep` keep the finder out of the discards | `typhlosion-box-ash-wins` | yes |
| Game 14, turn 9: two Ethan's Adventure in hand; one was played, and hit for 320 into 340 | `boxed` also tries paying with every Adventure, which leaves the Supporter for Kieran: 350 | `typhlosion-box-both-adventures-wins` | yes |

Smoke check, 20 paired games each: Mega Lucario 30% to 35% (1 lost game won), Mega Excadrill 90% both. The win rate wasn't measured further.

## Misplay review (2026-12-25)

32 games (seed 200000, 8 each: Mega Lucario, Dhelmise, Dragapult, Mega Excadrill), all read, all replayed after the fixes with the first
changed turn of each read. Then 20 games of every deck with a plan against Mega Lucario (seed 1000), before and after. Look-ahead off.
Win rate not measured: these are clear mistakes. Puzzle names start with `typhlosion-`.

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| In a Knock Out line, a search took only the card the line needed (Ethan's Adventure left the Fire Energy) | `withFreePicks`, every deck | `adventure-fills-its-picks`, check `pickLeft` | yes |
| Sacred Ash for 1 or 2 Pokémon (7 times in 32 games), or after the search that needed them | the plan: from 3 Pokémon in the discard pile, and first | `sacred-ash-one-card`, check `fewReturned` | yes |
| Basics benched into Risky Ruins with Battle Cage or Team Rocket's Watchtower in hand (4) | the plan's Stadium rules | `stadium-before-basics`, check `ruinedBench` | yes |
| Lillie's Determination, a recovery card or a discard cost used up next turn's Buddy Blast or last Prizes, with the Active about to fall | `losesNextTurn`, `keepHand.ts`. Dhelmise game 5, turn 14: 0 to 11 of 12 playouts. For next turn's Buddy Blast: +1.8 ± 1.2 in the audit | `keeps-the-winning-hand` | yes |
| Ethan's Pichu benched once a Quilava or Typhlosion was in play | the plan's `benchOnly` | `no-late-pichu` | yes |
| Secret Box held although it finds the missing Typhlosion | `boxFindsTyphlosion` | `secret-box-for-typhlosion` | yes: rare, 0.0 in the audit |
| Draw Abilities took the last cards of the deck, and the next draw lost the game | `drawsTooDeep`, every deck | `leaves-cards-in-the-deck`, check `emptiedDeck` | yes |
| Night Stretcher for a Basic that stayed in the hand | `idleRecovery`, every deck without its own `recover` list | `idle-night-stretcher`, check `recoveredIdle` | yes |
| Lana's Aid counted as playable beside another Supporter when looking for next turn's Buddy Blast | `blastsNextTurn` | unit test | yes |
| Night Stretcher took a Cyndaquil with the turn's Energy still to attach, none in hand, and Ultra Ball there for a Cyndaquil (check game 14, turn 11) | `stretchesFire`: +12.5 ± 3.5 points in playouts of that turn. Changes that turn only, in 20 check games and the 32 | `stretcher-for-the-fire` | yes |
| The first Battle Cage rule replaced the general one, and the Cage was played on turns 1 and 2 for nothing | the general rule repeated in the plan | | no |
| Poké Pad takes a Basic it can bench now | | -0.3 ± 0.8 in the audit | no |
| `handWinsNextTurn` for every deck | | 1 changed play in 240 games, for the worse | no |

Suspects that were level when played out, and not built: Poké Pad held with an empty Bench; Secret Box paid with a Brave Bangle and taking
one; Fezandipiti ex paid to Ultra Ball; Lillie's Determination on a big hand; Lana's Aid shuffled away in a lost game; Fezandipiti ex benched
at their last Prize.

Changed turns of this deck in the every-deck check: 15 of 20 games, none clearly worse. The two that looked worse were played out: no Secret
Box for Boss's Orders on a Riolu (game 19, turn 14) is level (+8 ± 8 points), and Sacred Ash before a Night Stretcher for a Cyndaquil (game 1,
turn 8) is level.

Open, with the owner: Boss's Orders on a Dreepy with Budew in front; Ultra Ball for Fezandipiti ex; Lana's Aid or Secret Box paid to
Ultra Ball.

## The owner's answers (2026-12-25)

Built as rulings, so win rate not measured. Checked on the same 32 games (seed 200000) and 20 against Mega Lucario (seed 1000), the first
changed turn of each read. Puzzle names start with `typhlosion-`.

| Ruling | Built | Puzzle | Kept |
|---|---|---|---|
| The Quilava evolves once the last Ethan's Adventure is gone | the plan's `board`: the third line is a Typhlosion with no Adventure in the deck | `evolves-after-the-last-adventure` | yes |
| Never more than 1 Energy on an Ethan's Pokémon | `energyCap` in the plan (`energyCap.ts`), asked of the final move, the Knock Out search and the look-ahead. A bare Benched one of the line takes the Energy, else it stays in hand | `one-energy` | yes |
| No Fire Energy on a front Quilava that falls next turn, when a Benched one of the line has none | `notOnFalling` in `energyCap`. A front Cyndaquil too: Ember is only for a Knock Out. Not when the Energy takes a Knock Out or the Quilava evolves this turn | `no-fire-on-the-falling-quilava` | yes |
| No Victini under Risky Ruins without a Knock Out that needs it | the plan's `board` and `benchOnly`. A lone Active about to fall still gets one | `no-victini-under-risky-ruins` | yes |
