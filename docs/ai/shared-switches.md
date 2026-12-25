# What was settled across decks

## Ideas that keep coming back

Tried in more than one deck, or in shared code. Not to be tried again unless the reason in the last column no longer holds: name what
is different in the note. `node scripts/tried.mjs <words>` finds the rows behind these, and everything tried in one deck only.

| Idea | Where it was measured | Kept |
|---|---|---|
| Boss's Orders for a 1-Prize Knock Out when the Active can't be Knocked Out | N Zoroark -3.7 ± 1.5; Dragapult -3.0 ± 0.5 (Riolu only), -1.3 ± 0.5 | no: the Supporter is worth more as a draw |
| Never benching Meowth ex, to save its 2 Prizes | Dragapult -2.1 ± 0.6 and -2.0 | no: the Lillie's Determination it finds is worth more |
| No Mega Kangaskhan ex, to save its 3 Prizes | Slowking -23, and -4.0 ± 2.7 against Rocket's Honchkrow only | no: its draws are worth more. Holding it back late is a rule of its own (`kangOk` in Basic Box, `wall.ts`) |
| Fezandipiti ex benched with a hand of any size (`flipWithAnyHand`) | N Zoroark alternative +0.5 ± 0.7, +0.3 ± 0.9; Hydrapple Meganium +0.4 ± 1.0; Mega Rayquaza -2.5 ± 2.5, +2.5 ± 2.5; Dragapult 53.6 → 53.4 | no, except Ethan's Typhlosion (the owner's rule) |
| No Energy on an Active that falls next turn; it goes to the Bench | N Zoroark +0.9, +0.6, 0.0, -0.9 by opponent; Mega Sharpedo audit -0.9 ± 0.5 | no for those two. Cynthia's Garchomp has it (`spareEnergyBenched`, +0.3 ± 0.2) |
| A main attacker doesn't come up when it falls next turn for little in return | Cynthia's Garchomp 0.0 ± 0.0; Mega Sharpedo audit -0.1 ± 1.1 | no |
| Ultra Ball played more freely while setting up | Dhelmise -5.0 ± 2.9; Festival Lead -1.0 ± 1.4 and -3.8 ± 3.8; Starmie Froslass 0.0 ± 0.8 | no: its cost takes the cards the turn needs |
| Unfair Stamp only at a chosen moment (a big hand, a Knock Out) | Dragapult -1.2 ± 0.4; Mega Sharpedo -1.7 ± 1.2 | no: its own draw is worth playing. Not into a hand of 3 or fewer (Mega Sharpedo, 0.0 ± 0.2) |
| `hitLine` in a plan that lacks it | Starmie Froslass 0.0 ± 0.7; N Zoroark +1.9, -1.3, -1.5 by opponent; Ethan's Typhlosion 0.0 ± 1.2, audit -0.6 ± 0.4 | no for those three. On in Basic Box, Mega Rayquaza, Mega Sharpedo, Hydrapple Meganium and Alakazam Dudunsparce (5 games won, 2 lost of 200: its Clefairy ex hits what Powerful Hand can't) |
| `promoteEvolving` in a plan that lacks it | Mega Lucario 0.0 ± 0.0 (5 plays); Starmie Froslass without it 0.0 ± 0.4 | no for Mega Lucario. On in Mega Excadrill, Mega Sharpedo, Starmie Froslass; the other decks are open |
| A wide search for emptying the hand before Gladion's Final Battle | Festival Lead -1.7 ± 1.6, 4.5 times slower | no |
| Asking the look-ahead where the turn's Energy goes, or whether to bench a Basic | all decks, `lookahead.md` | no |

## Settled switches


Results of experiment switches that applied to every deck, settled 2026-12-23. Paired self-play, look-ahead off, the switch on for the
deck's side only. Points of win rate, pooled over the matchups.

| Switch | What it did | Result | Kept |
|---|---|---|---|
| `refrainDump` | Plays the hand down before the turn ends, so Mega Froslass ex's Resentful Refrain can't Knock Out the Active (`refrain.ts`) | vs Mega Lopunny: +0.8 ± 0.3 (900 games, 8 won, 1 lost). Mega Lucario +1.3 ± 0.7, Mega Excadrill +1.3 ± 0.7, Dragapult -0.3 ± 0.3 | yes |
| `refrainHoldDraw` | Held back a draw card that would leave too many cards for Resentful Refrain | vs Mega Lopunny: -0.6 ± 0.4 (900 games, 5 won, 10 lost) | no |
| `routeTurns` with `routeTurnsAll` | Aims the attack, or a Boss's Orders, by the fewest attacks to win instead of the most Prizes now, in every deck (`koPlan.ts` `routeChoice`) | Mega Lucario and Mega Excadrill against both: +0.4 ± 0.1 (5200 games, 33 won, 14 lost). Other decks not measured | yes |
| `routeTurnsIdle` | The same with no Knock Out line | -0.1 ± 0.3 on top of the two above (1200 games, 4 won, 5 lost) | no |

`routeTurns` alone reached only Mega Garchomp Z, the one deck without its own plan: +0.2 ± 0.2 (600 games).

## Energy that does nothing where it goes (2026-12-24, a tester's report)

"The bot attaching 2 Fire Energies to a Dragapult." With no attacker short of the Energy in hand, `chooseAction`'s fallback
put any spare one on the Active, used or not. `idleEnergy.ts` now judges it: a Basic Energy is idle when no attack of the
Pokemon (or of what it evolves into in this deck) gets closer to being paid, no attack or Ability makes use of more, and it
doesn't go toward the Active's retreat. An idle one stays in hand, also ahead of a shuffle, and the look-ahead can't pick it.
A deck without a plan (Mega Garchomp Z) uses `plainAttachment` instead: the Pokemon that grows into the biggest attacker the
Energy helps.

Counted over the same 20 games a deck against Mega Lucario (seed 1000, no look-ahead), hand attachments that brought no
attack closer and had no other use: Mega Garchomp Z 41 -> 9 (all 9 pay a retreat), Dragapult 4 -> 1 (a second Darkness on an Active Munkidori,
so a retreat doesn't take the one Adrena-Brain needs). Kept on purpose: what a
plan's own `attach` and `manualAttach` rules ask for (Festival Lead, Basic Box, Mega Rayquaza), Crustle's wall (`wall.ts`) and
the Alakazam line's spare against a deck that discards Energy (`idleOnLine`). The win rate wasn't measured. The digest
counts these as `idleEnergy` (`misplays.ts`).

## What the misplay checks found on every deck (2026-12-24)

380 games (20 a deck against Mega Lucario, seed 1000, commit 91ba988), 60 flags read, 19 real. The fixes below are clear mistakes: the
win rate was not measured. The same 8 decks played again: 14 flags of these kinds before, with the checks narrowed, 1 after (a false
alarm, Mega Lucario game 14).

| Misplay (deck, game, turn) | Fix | Puzzle | Kept |
|---|---|---|---|
| A damaged attacker stayed in front with a fresh copy that takes the same Prizes: Mega Excadrill 3, 4 and 10, Hydrapple Meganium 15, Cynthia's Garchomp 10, Mega Lucario 11 | `freshCopy` for every plan's attackers, not only a key attacker. A retreat of 2 or more only for a 3-Prize one, or when its Knock Out ends the game. N's Zoroark ex opts out (`swapWhenDamaged: []`, measured -0.3 ± 0.6) | `excadrill-fresh-copy-attacks`, `hydrapple-fresh-ogerpon-attacks` | yes |
| After Run Away Draw no Pokemon seemed able to attack, and one with no Energy came up (Mega Lopunny 6, turn 11) | `movedUp` in `pivot.ts` reads the board as the main phase | `lopunny-returns-after-run-away-draw` | yes |
| A Pokemon pivoted up for an attack, and the Energy it needed went on the Bench (Mega Lopunny 13, turn 8) | `pivotEnergy` in `pivot.ts` | `lopunny-pivot-energy` | yes |
| The free retreat went into an empty Slowpoke before Ultra Ball found Mega Kangaskhan ex (Slowking 17, turn 2) | `planRetreat`: decks with a `drawer` wait too | `slowking-latias-keeps-retreat` | yes |
| Run Errand's 2 cards shuffled away by the Lillie's Determination played next (Slowking 2, turn 3) | `planRetreat`: into the drawer after that Supporter | `slowking-lillies-before-errand` | yes |
| Hid behind a bare Makuhita with a ready Solrock on the Bench (Mega Lucario 16, turn 7) | `hideDamaged` prefers a 1-Prize Pokemon that then attacks for 50 or more | `lucario-hides-behind-solrock` | yes |
| A second Grass on an Applin or a Seaking that needs one (Festival Lead 0, turn 5; 14, turn 9) | the plan's `attach` rules stop at what the attack costs | `festival-no-second-grass-on-seaking` | yes |

Two of these fixes made a new misplay, found by comparing the same games before and after:

| Misplay (deck, game, turn) | Fix | Puzzle | Kept |
|---|---|---|---|
| Hid behind Solrock (70), not Makuhita with Hariyama in hand (210) (Mega Lucario against Crustle, 14 and 18) | `hitsOnceUp` counts an evolution in hand | `lucario-hide-behind-hariyama` | yes |
| The retreat into Mega Kangaskhan ex waited for Lillie's Determination, so Wondrous Patch went on Latias ex with the only Slowpoke Active (Slowking 7, turn 10) | `planRetreat` doesn't wait with a Wondrous Patch in hand for the Active (`patchForActive`) | `slk-retreat-before-patch` | yes |

Left as they are, a judgement each: a threatened Latias ex retreats into an empty Slowpoke and not into Mega Kangaskhan ex for 2 cards
(Slowking 0 and 17, turn 2: the 2-Prize Pokemon hides behind a 1-Prize one, on purpose), and a ready Slowking comes up for a blind
Seek Inspiration over those 2 cards (Slowking 2, turn 3; `slowking.md` found the cards worth more in the two turns it read). The owner settled the
second on 2026-12-25: never up from the Bench for a blind Seek.

## Secret Box doesn't take back what it was paid with (2026-12-24)

From the misplay checks on every deck (20 games each against Mega Lucario, seed 1000). Fixed as a misplay; win rate not measured.

| Change | Result | Kept |
|---|---|---|
| Secret Box passes over an Item or Supporter it was just paid with when another of that kind is in the deck (`bot.ts` `takesBack`). Not Ultra Ball, a card the plan discards on purpose, a Stadium or a Tool | 100 games played on, old pick against new, from positions in N Zoroark, Festival Lead, Mega Lucario and Ethan's Typhlosion: no difference beyond the error, except N Zoroark game 18, which has its own rule too (+5 ± 3) | yes, on the reading: the pick was spent on nothing |
| The same for Ultra Ball | Mega Lucario game 14, turn 1, Fighting Gong in its place: 59 wins against 74 of 100, then 201 against 213 of 300 new ones (-4 ± 4) | no: it isn't a clear misplay, it finds any Pokémon |
| The rule gives way when the paid card makes a better Knock Out with the other picks: Boss's Orders with the Air Balloon of the same search took 2 Prizes (Dragapult against Mega Lucario game 16, turn 6) | puzzle `lucario-box-takes-the-boss-back` | yes |
| Secret Box isn't played to trade one search for another: with the Supporter used, it paid Fighting Gong and Ultra Ball for a Poké Pad (Rocket's Honchkrow against Mega Lucario game 18, turn 2; `searchForLater`) | puzzle `lucario-no-box-for-another-search` | yes |
| That rule gives way when the search it finds brings a better Knock Out this turn (`findsKnockOut`): without this, two Knock Outs were lost (N Zoroark game 19, turn 4; Alakazam Dudunsparce game 4, turn 10) | puzzles `zoro-box-pad-brings-zekrom`, `lucario-box-ball-brings-mega` | yes |

## From the Slowking review: draws before a shuffle, Energy on one line (2026-12-25)

Shared rules from `slowking.md`, "Misplay review: early game consistency". Checked on every deck with a plan (20 games each against
Mega Lucario, seed 1000): 39 of 380 games differ, and the first changed turn of each was read. Win rate not measured.

| Change | Result | Kept |
|---|---|---|
| An Ability that only draws (Run Errand, Flip the Script; `drawsOnly` in `abilityKind.ts`) waits when a planned Lillie's Determination or Judge would shuffle its cards away | Changes Dragapult, N Zoroark, Mega Sharpedo, Hydrapple Meganium, Mega Rayquaza, Ethan's Typhlosion and Slowking | yes |
| The same for every draw Ability | 78 of 380 games changed. Teal Dance and Lunar Cycle pay from the hand, Recon Directive chooses | no: they are worth more before the shuffle |
| Of the Pokémon an `attach` rule names, one with Energy on it that this one readies for the main attacker it evolves into comes before one that only gets its own small attack, but not before a main attacker it readies (`energyByRule`) | The first version put the pre-evolution first: Energy went on a Quilava next to a finished Typhlosion (Ethan's Typhlosion game 12, turn 5) | yes, with that exception |
| A free search Item is played before the first Ultra Ball or Secret Box that would discard it | puzzle `slk-pad-before-ball` | yes |

New checks in `misplays.ts`: `drawShuffled` and `splitEnergy`. Real cases left open: Crustle's own turn code (`wall.ts`) plays Run
Errand before Lillie's Determination (3 in 20 games), and Dragapult splits Energy over two Drakloak (game 17, turn 4).

## From the Mega Rayquaza review: searches that attack, and what they cost (2026-12-25)

Shared rules from `mega-rayquaza.md`, "Misplay review". Checked on every deck with a plan (20 games each against Mega Lucario, seed
1000): only Mega Rayquaza, Basic Box, N Zoroark and one opponent turn changed. Win rate not measured.

| Change | Result | Kept |
|---|---|---|
| Cyrano or Ultra Ball is played first when its find attacks this turn (`searchReach.ts`, `switchForKnockOut` decks) | Basic Box and Mega Rayquaza attack on turn 2 more often | yes |
| The same without looking whether the Active hits already, whether Meowth ex fetches Cyrano, or whether the plan benches the find | 4 of 16 changed turns worse | no |
| No Meowth ex for a Supporter when the Boss's Orders in hand has a Knock Out (`gustInstead`) | N Zoroark game 14, turn 7: +18.7 ± 5.6 points in playouts of that turn | yes |

## From the Mega Lucario review: equal attacks, snipes and wasted searches (2026-12-25)

Shared rules from `mega-lucario.md`, "Misplay review". Win rate not measured.

| Change | Result | Kept |
|---|---|---|
| At the same Prizes and preference, the attack that doesn't lock itself for next turn (`rankedAttacks`) | Aura Jab over Mega Brave in 5 of 32 games | yes |
| Lillie's Determination fetched before Judge at 6 own Prizes against 4 cards or fewer (`otherScore`) | narrower than the rejected "Lillie's over Judge" (`mega-lucario.md`) | yes |
| The turn's Energy counts as playable for a search ahead of a hand shuffle, when it makes a bigger attack | 3 of 32 games | yes |
| Shaymin first onto the Bench, and no Energy onto a Benched Pokemon that falls, under a snipe (`snipeFalls`, `snipedNext` in `matchup.ts`: Jetting Blow with Munkidori's 30) | 3 and 2 of 32 games, all against Starmie Froslass | yes |
| A free search for the Energy goes before the boosts (`freeBeforeBoost`) | -42 ± 10 points on a Mega Excadrill turn, -13 ± 11 on a Basic Box one: the boosts buy a Knock Out by Aura Jab, which the first rule here now prefers | no |
| A Stadium or Switch the bot wouldn't play is no reason to play a search (`usableNow`) | Secret Box held in 2 of 24 games | yes |
| The Energy hurried for a retreat waits for free searches unless it goes on the Active | 1 of 24 games | yes |
| The same, without playing that search at once, or for a search that can't find Energy | 5 changed turns worse in the every-deck check: the Energy went on Fezandipiti ex with Buddy-Buddy Poffin in hand, and Poké Pad was shuffled away (-20.6 ± 5.2 points on a Crustle turn, -42 ± 12 on a Mega Excadrill one). The search is now played first, and only one that finds Energy waits for it | no |
| The cost of removing the Energy search before boosts | On a 1-Prize Knock Out by Solrock, Premium Power Pro goes where Fighting Gong, the evolution and Aura Jab would do (N Zoroark game 6, turn 4: -3.3 ± 1.7) | yes: small, accepted |
| The Energy ahead of a shuffle also when the Active takes the Knock Out already | Fighting Gong left Lunatone in the deck for a Mega Brave it didn't use (-4.2 ± 2.5) | no |
| Secret Box held when it finds only another search, also with an empty Bench | A lone Genesect ended turn 1 on Secret Box and Ultra Ball (-27.6 ± 5.7); an empty Bench is now the exception (`searchForLater`) | no |
| Lunar Cycle keeps the only Energy when it pays for a bigger attack without a Knock Out | -9.2 ± 3.5 points on a Starmie Froslass turn, level on a Dragapult one (-4 ± 8) | no |

New checks in `misplays.ts`: `lockedForNothing` and `uncurtained`.

## From the Mega Venusaur review: free looks, Teal Dances, promotions (2026-12-25)

| Rule | Measured | Kept |
|---|---|---|
| Bug Catching Set before a search that discards (`orderForNeed`). Not the rejected "free search only among the cost" (`mega-sharpedo.md`): it goes first because it may find what Ultra Ball would | Every-deck check: Hydrapple Meganium 3 turns better, 1 the same, 1 worse; Festival Lead 1 better (+14.0 ± 5.3 points in playouts), 1 the same | yes |
| Bug Catching Set and Night Stretcher count the Teal Dances still to feed (`dance.ts`; a plan's own `recover` list still decides Night Stretcher) | seen in all 4 matchups | yes |
| Teal Dances before the gust of a Knock Out line is chosen | 1 Prize → 2 in the puzzle | yes |
| A lone Active evolves to survive the last Prize rather than bench a Basic (`savesTheGame`) | 1 of 32 games | yes |

New checks in `misplays.ts`: `danceLeft` and `slowPromotion`.

## The hand under Resentful Refrain, in every deck (the owner, 2026-12-25)

| Change | Result | Kept |
|---|---|---|
| Every deck plays its hand down with any card that can go (Stadiums, Tools, Items, Pokémon ex, Judge), not only the decks with `playsHandDown` (`refrainDump`) | An owner rule; win rate not measured. Before, Mega Venusaur, Hydrapple Meganium, Mega Lopunny and others used only Basics, evolutions and Energy | yes |
| Only for an Active worth 2 or more Prizes, or the last Prize they need. A 1-Prize Pokémon falls anyway, so the hand stays | The owner. Also takes away the free moves that 1-Prize Pokémon got before | yes |
| Not with a Pokémon ex benched that is worth as much as the Active (not for Basic Box, whose +2.5 was measured with them) | Crustle benched two Mega Kangaskhan ex, N Zoroark a Pecharunt ex | yes |
| An HP Tool goes only where the plan's rules name | Cynthia's Power Weight went on Roserade, against an owner rule. The same for every Tool: Ultra Ball then discarded the Air Balloon (Mega Venusaur, game 17) | yes, for HP Tools |
| Not on turn 1: a Snorunt can't evolve on their first turn | Fezandipiti ex went on the Bench for nothing (Hydrapple Meganium, game 4) | yes |

## From the Mega Lopunny review: draws before a shuffle, free searches, healing (2026-12-25)

Details in `mega-lopunny.md`. 380 games on every deck with a plan against Mega Lucario (seed 1000), before and after: 52 games changed, then
17 by the corrections. The first changed turn of each was read. Win rate not measured.

| Change | Result | Kept |
|---|---|---|
| Run Away Draw waits for a planned Lillie's Determination too (`drawsOnly`), but not for Lucian or Judge (`handToGo`) | Waiting for Lucian was worse: the 3 cards may be the Supporter to play instead | yes |
| Flip the Script and Run Errand also wait for a planned Unfair Stamp | 8 games changed (Hydrapple Meganium, Basic Box, Dragapult, Mega Sharpedo), none worse | yes |
| A free search Item is played before any card it would pay for, not only before the first Ultra Ball or Secret Box of the Trainer order | Mega Lucario plays Fighting Gong, Dragapult Poké Pad and Poffin before Ultra Ball | yes |
| Wally's Compassion first when the healed Active takes the same Knock Out and would otherwise fall (`wallyKeepsKnockOut`) | Not where the plan's own rule for the card forbids it | yes |
| Between promotions, not the one whose fall loses the game (`losesInFront`) | Mega Venusaur promotes the Mega that survives | yes |

New checks in `misplays.ts`: `freeSearchPaid`, `ruinedBench`, `evolvedIntoLoss`, `healHeld`, `paidSwap`. Real cases left open:
Starmie Froslass pays Buddy-Buddy Poffin to Ultra Ball inside a Knock Out line (check games 9 and 12), and Hydrapple Meganium flips before
Lillie's Determination inside one (game 9, turn 8).

## From the Ethan's Typhlosion review: free picks, idle recovery, the last cards of the deck (2026-12-25)

Details in `ethans-typhlosion.md`. 380 games on every deck with a plan against Mega Lucario (seed 1000), before and after. The first changed
turn of each was read. Win rate not measured.

| Change | Result | Kept |
|---|---|---|
| A search inside a Knock Out line fills its free picks as the usual search would (`withFreePicks`) | Festival Lead and Mega Rayquaza take 2 and 3 cards instead of 1 | yes |
| Night Stretcher waits when it would take a Basic that isn't benched this turn (`idleRecovery`). Not for plans with a `recover` list or `handAttack`, nor with Item lock coming | N Zoroark, Mega Venusaur and Starmie Froslass, none worse | yes |
| With 6 or fewer cards in the deck, a draw Ability leaves enough for the turns still needed (`drawsTooDeep`) | Mega Lucario against Rocket's Honchkrow, game 10, turn 12: +27 ± 6 points | yes |
| A hand that wins next turn isn't shuffled away or paid (`handWinsNextTurn`), for every deck | 1 changed play in 240 games of 6 decks, for the worse | no: only Ethan's Typhlosion |

New checks (`leftovers.ts`): `pickLeft`, `fewReturned`, `emptiedDeck`, `recoveredIdle`.

## From the Festival Lead review: finds before a shuffle, Risky Ruins inside a line (2026-12-25)

Misplay fixes, win rate not measured. In bot.ts and moves.ts, for every deck:

- `findShuffledAway`: a tutor Ability waits when the Supporter in hand would shuffle its find away this turn (Night Stretcher too, for
  plans with `recover`). Not a look at the top of the deck (Recon Directive).
- `stadiumBeforeBench`: a Knock Out line plays its Stadium before it benches a Basic under Risky Ruins.
- `withLastEnergy`: a recovery card takes a Basic Energy when the deck has none left and an attacker lacks one.

New checks in `misplays.ts`: `findShuffled`, `uselessFind` (searches for one card only).

## From the Hydrapple Meganium review: what pays for a search, the only Energy (2026-12-25)

Misplay fixes, win rate not measured. In bot.ts, moves.ts and canFetch.ts, for every deck:

- `discardScore`: a Basic with no Bench space pays before a Trainer that does something, and after one that can't be played (a
  Buddy-Buddy Poffin too). It is no reason to play the search (`canSpare`). Unfair Stamp doesn't pay the turn it can be played, and
  Meowth ex doesn't while it can be benched, the turn's Supporter is to come and the hand has no shuffle-draw Supporter.
- `canSpare` (`lastStage`): a search that evolves the line isn't paid with the only copy of an evolution the plan keeps.
- `basicToBench` (`starts`): a Basic whose evolution is in hand doesn't wait for pieces still in the deck while another space is open.
- `costTakesEnergy`: the turn's Energy goes on before Iris's Fighting Spirit too.

New check in `misplays.ts`: `activeUnfed` (Energy put on the Bench would have given the Active an attack). `aceSpecPaid` also counts a
Basic kept behind a full Bench.

What the every-deck check (380 games against Mega Lucario) corrected:

| Rule | What went wrong | Kept |
|---|---|---|
| Meowth ex never pays while the Supporter is to come | It was held back late in the game as well, so it could neither pay nor be benched (Mega Lucario vs Dhelmise game 0 and vs Mega Sharpedo game 1) | yes, only while `mayBench` allows it |
| A Basic behind a full Bench pays, and makes Ultra Ball affordable | Ultra Ball for a Mega Lucario ex with no Riolu, paid with Wally's Compassion (N Zoroark game 18) | yes, for what pays only |
| The same Basic ahead of a Poffin that can't be played | It became a target for Lana's Aid, which was spent on it (Festival Lead game 17) | yes, after the Poffin |
| `canFetch` understands "a Tera Pokémon" (Tera Orb) | Mega Venusaur played Tera Orb, then Dawn over Lillie's Determination: -15.2 ± 4.0 in playouts (game 8, turn 3), and -3.8 ± 3.6 in game 17 | no, only in the check `paidForFree` |

## From the Starmie Froslass review: one Phantom Dive a turn, Meowth ex for the win (2026-12-25)

Misplay fixes, win rate not measured.

- `placedNext` (matchup.ts), every deck: the counters the opponent can put on the Bench next turn are one Phantom Dive, however many
  Dragapult ex are in play, and each Adrena-Brain. Not that of a Munkidori with no Darkness Energy and no damage on its side to move
  (puzzle `luc-hariyama-waits-for-its-gust`).
- `helpersFor` (koPlan.ts), `switchForKnockOut` decks (Basic Box, Mega Rayquaza and Starmie Froslass): Ultra Ball finds Meowth ex for
  the Boss's Orders that wins the game.
- `reservedElsewhere` (koPlan.ts): in a Knock Out line, Crispin's Energy on a Pokémon a `strict` rule keeps it from counts as wasted.

New check in `misplays.ts`: `benchedToLose` (benched, then Knocked Out on the Bench for the last Prizes). It can't tell when another
Pokémon would have fallen instead.

What the every-deck check (380 games against Mega Lucario) and 8 games of each deck against Dragapult (seed 260000) found:

| Rule | What went wrong | Kept |
|---|---|---|
| `placedNext` counted every Munkidori | Mega Lucario's Hariyama evolved without its gust to save a Makuhita from a Munkidori with nothing to move: -6 ± 3 in 428 playouts (Dragapult check game 18, turn 4) | yes, for a Munkidori with a Darkness Energy or damage to move |
| `placedNext` counts one Phantom Dive | Hariyama saved a Makuhita (+8 ± 3, check game 6, turn 4), Grookey and N's Zorua stayed off the Bench for the last Prizes, Mega Sharpedo: +45.0 ± 6.6 and +21.3 ± 6.0 in two turns, -6.9 ± 4.3 in one (seed 260001, turn 6, open) | yes |

## Night Joker is a threat (2026-12-25, the owner)

A bug fix for every deck, with no switch: the bot read N's Zoroark ex as 0 damage, because Night Joker prints none. Win rate not
measured.

| Change | Result | Kept |
|---|---|---|
| `threatTo` and `couldKnockOut` count the best attack Night Joker can copy from the N's Pokémon beside it (`usedAs`, threat.ts), and so does the opponent's Prize route (prizeMap.ts) | 8 games a deck against N Zoroark (seed 1000): 54 of 152 games changed, the first changed turn of all read. Most were better (a fresh Mega goes up instead of a hurt one, no Energy on an Active that falls) or as good | yes |
| The same for the bot's own Prize route | N Zoroark gusted a bare Slowpoke instead of hitting the charged Slowking (vs Slowking seed 1006, turn 10) | no |
| Leave out a Zoroark ex that Rampaging Thunder stops next turn | Subjugating Chains ends the lock and N's PP Up readies the next one: Mega Kangaskhan ex stayed Active and fell (`ray-hurt-kangaskhan-leaves`) | no |
| Crustle attacks instead of leaving when it takes the Prizes it gives up (`takesItsWorth`, wall.ts) | A hurt Crustle paid 3 Energy to retreat with Superb Scissors there for 2 Prizes (seed 1005, turn 12) | yes |
| No retreat from an Active that holds into one that falls for the last Prizes (`givesTheGame`), and a `drawer` stays when the other has less to spare there (bot.ts) | Mega Kangaskhan ex with a new Hero's Cape left for Talonflame ex, then for Mega Rayquaza ex 30 HP over the hit (seed 1005, turn 10) | yes |

The learned eval's `activeSafe` feature uses `threatTo` and changes with it; the eval was not refitted.

Open, from the check on 013c63d (N Zoroark vs Starmie Froslass seed 1003, turn 3): N Zoroark passes with Ultra Ball, N's PP Up and
Janine's Secret Art in hand, because Cyrano goes first and takes no N's Zekrom. Ultra Ball for N's Zekrom would Knock Out the Active
Munkidori. It used to find it only because `placedNext` counted Munkidori with nothing to move, so N's Zorua looked in danger.

## Judge into a big hand (the owner, 2026-12-25)

The owner: this should already be a rule. It was, but it tied. "Judge first when Powerful Hand counts their cards" (`handAttackLoaded`,
7 or more) and "Lillie's Determination while setting up" ranked the same, so the order in the hand decided (Mega Lucario vs Alakazam
Dudunsparce seed 150004, turn 7: Lillie's into 20 cards). Now `judgeFirst` in `situation.ts`, for every deck with Judge. Win rate not measured.
In 40 games of Mega Lucario (seed 150000, Alakazam Dudunsparce and N Zoroark) it changed 5, all against Alakazam and all read as right.

| Change | Result | Kept |
|---|---|---|
| Against Alakazam with 7 or more cards in hand, Judge before Lillie's Determination | the tie above | yes, puzzle `lucario-judge-into-powerful-hand` |
| Against any deck with 10 or more cards in hand, Judge just before Lillie's Determination, played or searched for. A deck's own `only` rule for Judge still holds (N Zoroark and Mega Sharpedo keep theirs) | wider than the rule it replaces, narrower than the "first at 6" rejected for Basic Box and Mega Sharpedo | yes, owner rule |
| Judge a little ahead of whatever ranks with Lillie's | Every-deck check of 0ed9728, 18 of 380 games changed: it also passed Cyrano, which Mega Rayquaza's plan wants first (seed 1013, turn 10), and Secret Box took Judge for next turn with the Supporter played (Mega Lucario vs Crustle seed 1002, turn 2). Now only a tie-break against Lillie's, for this turn's Supporter | no |

## From the Crustle review: a crash, a gust that leaves, two attacks a turn (2026-12-25)

| Change | Result | Kept |
|---|---|---|
| Two decks whose plans ask for each other's plan no longer ask in circles (`currentPlan`, plan.ts: a side asked for again while its plan is being decided answers with its first plan) | Mega Lopunny against Mega Lopunny crashed on the first plan it read (`RangeError`) from the first version of its plan (511f2d3, 2026-12-08), not since the Mega Sharpedo review: its `later` asks whether the other side's main attackers are Fighting. It needs a `later` on both sides that asks for the other's plan (`main`, `opponentMainType`, `opponentMainHp`, `handAttackLoaded`), and only Mega Lopunny has one. Unseen because self-play and the standings leave mirrors out, and `simulateGame` settled the tournament's crashed matches by the seed without a word (it now logs them). First fixed for `main` alone (2c08380), then for all four. 912 games over all 190 pairs, mirrors included: no crash; 209 of them replayed on the first fix, all the same | yes |
| Boss's Orders to stall doesn't bring up a Pokémon that leaves by itself (`leavesByItself` in `stallGust`: Run Away Draw, Teleporter, unless their Abilities are off) | Three decks did against Mega Lopunny in 144 games (check `gustedLeaver`). Mega Lucario now takes Fan Rotom, Cynthia's Garchomp keeps the card (`luc-no-stall-gust-on-dudunsparce`, `garch-no-stall-gust-on-dudunsparce`) | yes |

Open, not built: `threatTo` counts one of the two attacks a Festival Lead Pokémon makes with Festival Grounds in play. Only Crustle's `wall.ts`
doubles it. It would change every deck against Festival Lead, so it needs a measured switch.
