# Basic Box: tuning notes

The plan is `src/ai/strategy/basicBox.ts`. The Mega Rayquaza matchup has its own notes: `basic-box-vs-mega-rayquaza.md`.

## Game-by-game fixes vs Mega Lucario and Mega Excadrill (2026-12-22)

From 40 games against each (seed 1000): 45% and 25%. In most of the flagged turns the bot had the Energy in reach for a
Knock Out or a big hit and spent it elsewhere. The puzzles are in `src/ai/puzzles/basic-box.json`.

| Change | What was wrong | Result |
|---|---|---|
| Teal Dance in the Knock Out search (`danced`, `koPlan.ts`, `energyForKnockOut` decks) | The search never counted Teal Dance's Energy: vs Excadrill game 28 turn 7 (the win) and game 35 turn 6 (3 Prizes) went by | kept, 2 puzzles; in the 300-game total below |
| Basics benched for Full Moon Rondo (`benchForKnockOut.fill`) | Vs Lucario game 28 turn 5 and game 13 turn 6: benching the Basics in hand made the Knock Out on Mega Lucario ex. `fill` tries one set of each size and gives them no Energy, for speed (self-play about 1.3 times slower) | kept, 2 puzzles; in the 300-game total below |
| Crispin takes the types an attacker misses, and Grass for Teal Dance (`crispinWant`); the other Energy is attached and the Grass kept in hand for Teal Dance | All types scored the same, so they came in deck order: vs Lucario game 10 turn 7 took Grass and Lightning for a Clefairy ex short of a Psychic. Shared code, without a `keyAttack` only: Mega Rayquaza and Mega Garchomp Z also play Crispin and were not measured | kept, 1 puzzle; in the 300-game total below |
| Big hit (`hitLine`): with no Knock Out in reach, Energy and a retreat go to a 150+ hit | Sob for 20 or Burst Roar with 200 or more in reach, about one turn in 6 games | kept. Priced alone on the 80 games (`audit.mjs`, 98 changed plays): +4.1 ± 2.5 vs Lucario, +2.0 ± 0.9 vs Excadrill |

All four together, 300 paired games per opponent on the same seeds, without the look-ahead:

| Opponent | Before | After | Paired difference |
|---|---|---|---|
| Mega Lucario | 51.7 | 55.3 | +3.7 ± 2.3, no clear change (18 won→lost, 29 lost→won) |
| Mega Excadrill | 26.0 | 30.0 | +4.0 ± 1.8, better (8 won→lost, 20 lost→won) |

Not confirmed with the look-ahead on, which live games use.

## Game-by-game fixes vs its five worst matchups (2026-12-24)

Mega Lopunny, Dhelmise, Mega Excadrill, Starmie Froslass and Hydrapple Meganium (18% to 30% in the standings of `2d9bf13`).
Read 40 games against each (seed 1000, commit `de4a4dc`). With a first real attack by its own second turn the deck won
about 45%, later than that about 12%. Against the two Mega Froslass ex decks, Resentful Refrain took 82 Knock Outs in 80
games, about 17 of them on an undamaged Mega Kangaskhan ex with 6 or more cards in hand.

"40 games" is the change in win rate over those five batches (points, averaged; ±7 on each batch, so only a hint).
"Priced" is `audit.mjs`, 16 playouts, for the ones finished.

| Change | What was wrong | Kept | 40 games | Priced |
|---|---|---|---|---|
| The hand is played down with any card that can go before an attack or a pass (`playsHandDown: 'anyCard'`, `dumpLine` in `refrain.ts`): Stadium, Tools, Items, Pokemon ex, then Judge or Unfair Stamp | Only plain Basics and Energy went, which this deck hardly has | yes, puzzle `hand-down-before-refrain` | +2.5 (the two Froslass decks) | +2.0 ± 1.0 vs Lopunny, +2.3 ± 2.4 vs Starmie |
| A doomed Active that can do 150 or more attacks instead of hiding (`hideDamaged`, every deck) | It hid in 25 of 200 games, some with 200 damage ready, some paying 3 Energy | yes, 2 puzzles | +2.5 | +0.9 ± 0.7 Dhelmise, +0.3 ± 0.3 Excadrill, +1.1 ± 0.6 Hydrapple |
| The same, only when the retreat costs Energy | (part of the row above) | no, the wider rule does more | +1.0 | +0.5 ± 0.5, 0, +1.1 ± 0.6, +0.2 ± 0.2, +0.5 ± 0.5 |
| Ultra Ball takes Meowth ex, for Crispin, while Kangaskhan lacks Energy (`catchCrispin`) | It took Wellspring Mask or another Pokemon with nothing to attack with | yes, puzzle | +1.5 | - |
| Energy Switch takes nothing off an Active that would hit for less (`weakensActive`, `energySwitch` decks) | It undid the Knock Out it had just set up (vs Hydrapple games 3 and 7) | yes, puzzle | +0.5 | - |
| Of equal big hits, the attacker that won't fall next turn (`hitLine`) | The Kangaskhan with 70 HP left attacked with a fresh one a single Energy short | yes, test | +0.5 | - |
| Teal Dance leaves the Grass the big hit needs | vs Hydrapple game 0 turn 5 | no | -0.5 | - |
| Wellspring Mask doesn't lead the Energy once a Kangaskhan has some | Energy split between the two (7 games) | no | -0.5 | - |
| Ciphermaniac's Codebreaking takes Crispin and Grass while Kangaskhan is short | It took two Kangaskhan | no | 0.0 | - |
| No hiding behind a 1-Prize Pokemon that also falls when they need 1 Prize | - | no | 0.0 | - |

The five kept together, 300 paired games per opponent (seed 1000), without the look-ahead:

| Opponent | Base | Before | After | Paired difference |
|---|---|---|---|---|
| Mega Lopunny | `0e51222` | 23.7 | 32.7 | +9.0 ± 2.0, better (5 won→lost, 32 lost→won) |
| Starmie Froslass | `a1743d0` | 32.7 | 39.3 | +6.7 ± 2.7, better (23 won→lost, 43 lost→won) |
| Mega Excadrill | `a1743d0` | 31.0 | 33.7 | +2.7 ± 1.2, better (3 won→lost, 11 lost→won) |
| Hydrapple Meganium | `a1743d0` | 32.0 | 32.3 | +0.3 ± 1.5, no clear change (9 won→lost, 10 lost→won) |
| Dhelmise | `0e51222` | 33.0 | 32.7 | -0.3 ± 1.3, no clear change (8 won→lost, 7 lost→won) |

Also played on `0e51222` first: Starmie Froslass +7.7 ± 2.5, Mega Excadrill +3.3 ± 1.3, Hydrapple Meganium +1.7 ± 1.6.
On `0e51222` the hand was played down by both decks, on `a1743d0` only by Basic Box. Not confirmed with the look-ahead on,
which live games use.

Not measured: the other decks these shared rules reach. `hideDamaged` is every deck's, `hitLine` also Hydrapple
Meganium's, Mega Rayquaza's, Mega Sharpedo's and N Zoroark alt's, `energySwitchMove` also Mega Rayquaza's.

Seen and left alone: Latias ex can't attack the turn after Eon Blade and its Energy sits idle (vs Lopunny game 32 turn 5,
vs Dhelmise game 32 turn 5); a ready Kangaskhan went back for Latias ex and passed (vs Dhelmise game 8 turn 11).

## Misplay review: Energy for attackers across turns (2026-12-25)

32 games, 8 each against Mega Excadrill, N Zoroark, Dragapult and Mega Lucario (seed 91000, commit `dea5165`), without the
look-ahead. 16 read whole or nearly whole, 3 in part, all 32 counted with `card-uses.mjs`; after the fixes the same games were
played again and 12 of them read. Win rate not measured: 14 wins before and 17 after on the same 32 games says nothing.

What did change on those games: turns from turn 3 on without an attack that does damage, 36 of 127 before, 16 of 124 after;
attached Energy that was used later, 64% before, 77% after.

The owner's rulings (2026-12-25): with a Kangaskhan on its 3 Energy, the next Energy goes to the matchup's 2-Prize attacker
(Clefairy, Raging Bolt ex or Wellspring Mask), and a second Kangaskhan still waits until the first has 150 damage. Latias ex
is never an attacker, Clefairy is better for that: it gets no Energy (`noEnergy`), a Knock Out included, except for an attack
that wins the game (`chargesUnfed`). Meowth ex is a core engine piece and is never held back late in the game, since most of the
deck gives up 2 Prizes anyway (`neverHeldBack`). Paying Teal Mask's Grass on turn 2 so that Kangaskhan comes up and draws 2 is
right, and so is Glass Trumpet with only Meowth ex to take its Energy: don't raise either again.

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| Energy on Latias ex (25 attachments, 6 used later) | `noEnergy`, and no Knock Out or big-hit line charges it (`unfed`) | test in `basicBox.test.ts`; `strayEnergy` | yes, owner's rule |
| A fourth Energy on a loaded Active Kangaskhan, lost with it (vs N Zoroark games 4 turn 5, 2 turn 9) | `spareAttachment` takes a Pokemon that isn't loaded first; Clefairy is benched once Kangaskhan has 3 (`clefairyNext`) | `box-spare-not-on-loaded-kang`; `strayEnergy` | yes |
| Energy Switch from Teal Mask to Raging Bolt ex, where it only paid Burst Roar (vs Excadrill games 3 turn 6, 0 turn 11) | `energySwitchMove` ignores attacks that do no damage | `box-switch-not-for-burst-roar` | yes |
| Crispin's spare Energy on Meowth ex (vs Lucario game 7 turn 4) | `strays` in `crispined`, `attachTarget` | `box-crispin-not-on-meowth`; `strayEnergy` | yes |
| 3 Energy paid to retreat Kangaskhan with Latias ex in hand (vs Dragapult game 6 turn 9) | `helped` benches Latias ex first | `box-latias-before-paid-retreat`; `costlyRetreat` | yes |
| Ultra Ball not used for Latias ex, whose free retreat brought up a loaded Teal Mask for 2 Prizes (vs N Zoroark game 7 turn 10) | `helped`, `helpersFor` | `box-ball-latias-to-retreat` | yes |
| Turn passed with Meowth ex, or Ultra Ball for it, a Crispin away from an attack (vs Lucario game 2 turn 9, N Zoroark game 2 turn 5) | `meowthed` fetches Crispin for a `switchForKnockOut` deck, late in the game too (`neverHeldBack`) | `box-meowth-crispin-knock-out`, `box-meowth-crispin-big-hit` | yes |
| Turn passed with a playable Ultra Ball and nothing powered (vs Excadrill game 1 turns 2, 4 and 6, and 3 other games) | `stuck` in the plan | `box-ball-before-passing` | yes |
| Watchtower left in play with Chien-Pao in the deck, Run Errand off; Ultra Ball looked for a Meowth ex that Watchtower also switches off (vs N Zoroark game 7 turn 4: 2 Prizes were there) | `findChienPao`, and `catchCrispin` not under Watchtower | `box-chien-pao-against-watchtower` | yes |
| Bench not filled with Meowth ex for a 3-Prize Full Moon Rondo (vs Lucario game 6 turn 5) | `fill` widened; its Ability is declined in the line | `box-meowth-fills-the-bench` | yes |
| Teal Mask's Grass discarded to bring up Wellspring Mask for Sob's 20 (vs Excadrill game 1 turn 2) | `wantedSwap` pays no Energy for an attack of 20 or less (`hitLine` decks) | `box-no-grass-for-sob` | yes |
| Teal Dance took the Grass Crispin had just fetched for Kangaskhan's third Energy, and the turn passed (vs Excadrill game 1 turn 4, after the first fixes) | Teal Dance waits when it leaves no attack, once the turn's Supporter is spent. The wider rule was dropped on 2026-12-24 (table above, -0.5 on 40 games a deck, no puzzle): this one needs a spent Supporter and a turn that would end with no attack | `box-grass-for-the-hit` | yes |

Found by the check on every deck (20 games against Mega Lucario) and the replayed review games, all in shared code or this plan:

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| The big-hit line spent an Ultra Ball and a Meowth ex on Crispin, when Teal Dance and an Energy Switch paid for the same attack (game 7 turn 4) | Basics the plan benches anyway come down before such a line | `box-teal-dance-before-meowth` | yes |
| Crispin's Grass attached to Teal Mask, so Teal Dance missed its draw (game 19 turn 8, and 5 of the 32 review games) | The other Energy is attached when no attacker wants it | `box-crispin-leaves-grass` | yes |
| Ultra Ball gave up the Energy Switch that takes Teal Dance's Grass to Clefairy (game 6 turn 3) | `danceToClefairy` in `keep`. Kept for any Teal Mask in play, it stopped the turn 2 retreat for Kangaskhan's 2 cards: dropped | `box-ultra-ball-keeps-switch` | yes, the narrow one |
| A third Energy on an Active Clefairy that falls next turn (game 18 turn 5) | `shelteredEnergy`: with an Energy Switch in hand it waits on the Bench | `box-spare-energy-off-doomed` | yes |
| A third Energy on Clefairy, none on the Passimian just benched (game 3 turn 4) | `unwasted` asks `betterHome` first | `box-passimian-energy` | yes |
| Meowth ex for a gust on a Benched Pokemon, with Iron Leaves ex in hand to Knock Out the ready Zoroark ex for as many Prizes (vs N Zoroark game 1 turn 8, new with `neverHeldBack`) | `vernierPlay` wins that tie | `box-vernier-over-meowth-gust` | yes |

Open: in game 18 turn 5 the spare Lightning now waits on Meowth ex, so a Judge that takes the Energy Switch strands it. Benching the
Wellspring Mask in hand for it would avoid that, but the last two Bench spaces wait for the board's Teal Mask and second Clefairy.

The check on every deck, 20 games each against Mega Lucario, last on `91ba6c1`: no flag left that is a misplay, and of the 10 games
that changed with these last fixes 7 were better, 3 no different and none worse.

Looked at and left alone:

| Suspect | Why | Kept |
|---|---|---|
| Glass Trumpet with only Meowth ex to take its Energy (3 of 32 games in each run) | Energy Switch moves it on (vs Excadrill game 4 turn 9 did, the same turn), and the card had no better turn coming. The owner: correct | no change |
| Wellspring Mask gets the turn 2 Water ahead of Kangaskhan (vs Excadrill game 7) | The plan leads with it when Torrential Pump can take two Knock Outs (`pump`); not leading with it was tried on 2026-12-24 | no change |
| Teal Mask discards its Grass on turn 2 so that Kangaskhan can draw 2 (vs Excadrill game 7) | One Grass for two cards, no Latias ex in hand. The owner: correct | no change |
| Energy Switch from an empty-handed Teal Mask to Clefairy on turn 2 (vs Dragapult game 1, Lucario game 0) | Teal Dance refills Teal Mask next turn | no change |

Shared code: `energySwitchMove`, `helped`, `unfed` and `meowthed`'s Crispin also reach Mega Rayquaza (`energySwitch`,
`switchForKnockOut`); `spareAttachment` the `manualAttach` decks; `wantedSwap` the `hitLine` decks; the declined Ability every
`benchForKnockOut` deck.

Thinking time (2026-12-25): the reviews had made it up to 5 times slower (eight Crustle games 38 s, then 242 s; one move 66 s), as the
Ultra Ball lines and `searchReach.ts` asked `hitLine` of the same positions over and over. `hitLine` is now kept by position like
`bestLine`, both share one list of positions, and a position's plan is worked out once per decision (`onePlanEach`). Same moves in 84
games of 14 decks (9803 decisions), and as fast on the Crustle positions as before the reviews (61 s against 64 s).

## Second misplay review (2026-12-25)

Read whole: 32 games on seed 92000 against its four worst matchups, 8 each (Crustle 0 won, Mega Lopunny 1, Mega Venusaur 4, Mega
Sharpedo 5), except Crustle games 2 to 7, of which only the changed turns. After the fixes the same games give 2, 1, 5 and 6: too few to
measure a win rate, and no 300-game batch was played. The 32 games of seed 91000 (Mega Excadrill, N Zoroark, Dragapult, Mega Lucario)
went from 16 won to 15; every first turn that changed there was read, and none was worse.

| Misplay | Fix | Check | Kept |
|---|---|---|---|
| Attacks for no damage into Crustle, up to 7 turns a game: it takes none from a Pokemon ex, and Passimian was never used | `wallBreaking`: Passimian waits in the hand for the turn it hits (`benchForKnockOut.hits`), and Night Stretcher brings it back first | `box-passimian-into-crustle` | yes |
| Mega Kangaskhan ex with 300 HP made way for a bare Passimian with one Prize left to them (vs Mega Lopunny game 0, turn 9) | `drawerLeaves` never leaves for a riskier one, also when the drawer may fall | `box-kang-stays-for-last-prize` | yes |
| A 1-Prize Chien-Pao retreated for free into Wellspring Mask for Sob's 20 (vs Mega Lopunny game 5, turn 6) | `wantedSwap`: not for 20 when it puts up more Prizes | `box-no-swap-for-sob` | yes |
| Ultra Ball gave up Cyrano on turn 1, and turn 2 had no Supporter (seed 92002 in 4 matchups) | `keep` Cyrano on turn 1 | `box-turn-one-keeps-cyrano` | yes |
| Ultra Ball gave up the Grass that Teal Dance needs (vs Mega Sharpedo game 7, turn 2) | `keep` Grass with Teal Mask in hand, in play or about to come | `box-ultra-ball-keeps-grass` | yes |
| Night Stretcher brought back Mega Kangaskhan ex with 3 Prizes left to them (vs Mega Venusaur games 1 and 5) | Not in `prizeMapped`'s `recover` | `box-no-kang-back-at-three` | yes |
| A second Mega Kangaskhan ex took the last Bench space, and the turn ended on 3 Ultra Balls (vs Mega Venusaur game 3, turn 8) | `meowthFirst`: Meowth ex for Crispin has that space | `box-meowth-before-second-kang` | yes |
| Cyrano for a second Clefairy while Mega Kangaskhan ex had no Energy (vs Mega Venusaur game 1, turn 2) | Not "the Supporter before the search it would pay for" when the search is for Meowth ex | `box-ultra-ball-before-cyrano` | yes |
| The turn's Energy went on Mega Kangaskhan ex before two Ultra Balls found Talonflame ex, one Energy short of Talon Hunt (vs Mega Sharpedo game 5, turn 4) | It waits for a paid search when it gives no attack and saves no Energy from the discard | `box-ultra-ball-before-energy` | yes |
| Talon Hunt took Wellspring Mask and Unfair Stamp on turn 3, and no Boss's Orders with one Prize left (vs Mega Venusaur game 7) | Search rules for Talon Hunt: Boss's Orders for the last 2 Prizes, Crispin and Energy Switch for the next attack | `box-talon-hunt-takes-boss` | yes |
| Passimian as the main attacker against Crustle, benched early | Boss's Orders took it off the Bench and Kangaskhan lost its Energy: 0 of 8 won | | no |

The check on every deck (380 games against Mega Lucario, 10 changed, all read): 3 better, 6 no different, 1 worse. The worse one is
corrected: the Energy no longer waits for Ultra Ball when it can pay the Active's retreat into Mega Kangaskhan ex
(`box-energy-pays-into-drawer`). The waiting Energy also reaches Hydrapple Meganium, Mega Rayquaza and Mega Sharpedo (`hitLine`).

Looked at and left alone:

- Night Stretcher for an Energy when the turn's attachment is open and none is in hand (vs Mega Lopunny game 5, turn 6): the same
  question as the open point below.
- The Knock Out search doesn't see Ultra Ball for Meowth ex for a Crispin that readies a Benched Raging Bolt ex (vs Mega Venusaur game
  0, turn 7): one case in 32 games, and a deeper search costs thinking time.
- Mega Kangaskhan ex at full HP steps aside for a 2-Prize Pokemon that falls next turn (vs Mega Lopunny games 3 and 4).
- A fifth Pokemon ex on the Bench against Dudunsparce ex, whose Tenacious Tail does 60 for each (vs Mega Lopunny game 2, turn 3).

## Open, from the check of every deck (2026-12-25)

- Two Night Stretchers in hand, a Grass Energy in the discard pile and Teal Dance unused before the attack (check seed 1000, game 14, turn 5): one could
  have fed the dance, +3 ± 3 points in 34 playouts. Old behaviour: the plan's `recover` list keeps Night Stretcher for an attacker or key Energy.
