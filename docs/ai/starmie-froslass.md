# Starmie Froslass

The list is Pablo Gutiérrez Ruiz's (110th at Regional Gdańsk, 2026-10-31, https://limitlesstcg.com/decks/list/31140), card for card.
Planned by Claude, reviewed by the owner (2026-12-24):

- Mega Starmie ex usually attacks early, and a Snorunt on the Bench is an important threat (Mega Froslass ex).
- The bot goes first.
- Legacy Energy goes onto whoever is attacking. It pays for the Megas' main attacks, and saving it is wrong.
- Lucian can also force a large hand (6 cards on heads, 3 on tails) when the opponent plays theirs down to avoid Resentful Refrain.

The plan is `src/ai/strategy/starmieFroslass.ts`, the test positions `src/ai/starmieFroslass.test.ts`.

## What the shared bot learned for it

- **Freezing Shroud** (`shroudDamage`): the 10 at the next Checkup counts when an attack's Knock Outs are counted (`outcome.ts`) and
  when a chosen target is picked (`rankTargets`). A Pokémon the Shroud finishes by itself is picked last.
- **Adrena-Brain with Jetting Blow** (`counterForSnipe` in `moves.ts`): the counters go where they, the attack's 50 and the Shroud
  together take the most Prizes.
- **Larry's Skill** is played, but only where a plan has a `uses` rule for it. It doesn't count as a Supporter to set up with, so
  Meowth ex still comes down when it is the only one in hand.
- **Meowth ex for Salvatore** (`firstMega.ts`, conditions `salvatoreAttacksWith` and `meowthFindsSalvatore`): the owner's rule. With no
  Mega in play yet, Meowth ex (from the hand or by Ultra Ball) fetches him when the Mega he finds attacks this turn for 100 or more:
  the Energy attached or in hand, and the Pokémon Active or able to come up. Not when the Mega can come down without him.
- **Crispin** (`crispinStep` in `koPlan.ts`): a Knock Out line that searched the deck before Crispin named deck places that had
  shifted, and the move was rejected (seed 60031, against Alakazam Dudunsparce).

- **Readying Staryu before Lillie's** (`readyBeforeDraw.ts`, the switch `readyBeforeDraw`, off): see "The owner's game" below.

## Win rates

The current matchup win rates are in `tournament-standings.md`. The first version averaged 57.5% over 1700 games
(seed 60000, 17 opponents): 60.7% going first, 54.2% going second. No Mega attacked in 147 of them.

## What was tried

The six decks of the first batches (Mega Lucario, Mega Excadrill, Dragapult, Hydrapple Meganium, N Zoroark, Basic Box; 40 games each,
seed 1000): empty plan 24.6% on average, the reviewed plan 53.3%, with the Shroud and Adrena-Brain work 51.7% (no clear change).

The rest is against the first four of those decks, paired with the version before it. An error of ±1 to ±3 means most of these prove
little.

| Idea | Result | Kept |
|---|---|---|
| Hold only the last Water or Legacy Energy from Ultra Ball's cost, not every Energy and Mega (seed 3000, 400 games) | +1.3 ± 0.7 | yes |
| That, and Ultra Ball for Meowth ex, for Lillie's Determination, in a hand with no Supporter | +3.3 ± 1.1 | yes |
| Mew ex benched when it borrows a Knock Out | +0.8 ± 0.4 | yes |
| Larry's Skill from a hand of 5 or fewer that can't attack (seed 5000, 240 games) | +0.4 ± 0.4 | yes |
| The same from a hand of 7 or fewer | 0.0 ± 0.6 | no |
| Legacy Energy ahead of every other Energy, even as an attacker's third | -1.0 ± 0.5 | no: it goes on the attacker as any Energy does |
| 3 Energy wanted on each Mega; gust to stall; `searchesWhenStranded` | 0.0, same games | no |
| `hitLine`; `spreadEnergy` for Pokémon still to evolve; `holdBenchEvolution` for Mega Froslass ex | 0.0 ± 0.7; +0.3 ± 0.6; -0.3 ± 0.7 | no |
| Without `weighsReply`; without `promoteEvolving` | -0.8 ± 0.7; 0.0 ± 0.4 | no |
| Ultra Ball preferred while no Mega is in play | 0.0 ± 0.8 | no |
| A damaged Mega attacks instead of hiding behind a 1-Prize Pokémon | 0.0, same games | no |
| No Froslass on the board; Froslass always | -2.9 ± 2.3; +0.8 ± 2.4 | no |
| A second Snorunt before the second Munkidori | +2.9 ± 2.7 on seed 5000, -3.0 ± 2.1 on seed 7000 (400 games) | no |
| That, with Froslass always | -1.5 ± 2.2 on seed 7000 | no |
| One Munkidori | -2.1 ± 1.6 | no |
| Budew in front on no turn; on 3 turns | 0.0 ± 1.0; 0.0, same games | no |
| Snorunt or Staryu as the starting Active | -1.7 ± 1.4 | no |
| Any number of Megas | 0.0, same games | no |

## Where it differs from the reviewed plan

- The board has a second Snorunt only as a Froslass, once the opponent has 2 Pokémon with an Ability in play. The plan had one
  before the second Munkidori in every game; that measured no better.
- Wally's Compassion is played on a Mega with 150 damage or more, not by whether it then survives the next hit.

## Meowth ex for Salvatore, measured

Those 1700 games again, with the rule: 57.5% before and after (0.0 ± 0.6; first 60.7 → 59.9, second 54.2 → 55.1). Meowth ex was
followed by Salvatore and an attack the same turn in 77 games, up from 1, and never without the attack. Going second, a Mega attacked
on the first turn in 36 of 850 games, up from 15. Kept: the owner asked for it, and it costs nothing.

## The owner's game (2026-12-24, seed 2777269632, against Festival Lead)

Turn 3: Snorunt {Water} Active, Staryu on the Bench, Lillie's Determination, Darkness and Night Stretcher in hand. The bot put the
Darkness on Snorunt and attacked with Mega Froslass ex for 1 Prize. Retreat, Night Stretcher for the Water, Water on Staryu, then
Lillie's draws the same 8 cards and Mega Starmie ex takes 2. Each line played out 200 times from that position (hidden cards dealt
again, no look-ahead):

| Line | A Mega attacks that turn | Win rate | Against the game's |
|---|---|---|---|
| As played | 70 | 63.5 | |
| Lillie's with the Darkness still in hand | 90 | 66.5 | +3.0 ± 4.4 |
| Staryu readied first | 111 | 74.5 | +11.0 ± 4.0 |

- **Darkness is `strict`** in the plan's `attach`: no longer attached toward Absolute Snow or Nebula Beam (it may still go on by a
  Knock Out line). The reservation alone didn't bind a plan with no `keyAttack`. Not measured over whole games. Puzzle
  `starmie-darkness-kept-for-munkidori`.
- **`readyBeforeDraw`** (switch, shared code, off; to be measured by the owner): before a Supporter that shuffles the hand away, a
  Benched Pokemon whose evolution is in the deck comes up with its Energy when it would then hit better than the Active could.
  Puzzle `starmie-ready-before-lillies`, open while the switch is off. It is rare: 4 changed plays in 40 games (Mega Lucario, Mega
  Excadrill; seed 1000), +0.2 ± 0.2 by the audit, which proves little.
- Left as it is: on turn 1, going first, the Water went on Snorunt for "a stronger attack now", though nothing can attack. On Staryu
  instead it won 72.5, no clear difference from readying it on turn 3.

## Ignition Energy (2026-12-24)

It pays all of Nebula Beam, and nothing of Resentful Refrain (Water). In 40 games (Mega Lucario, Mega Excadrill; seed 1000) 9 of its
13 attachments did nothing before it was discarded: 5 on a Munkidori or Yveltal ahead of a hand shuffle, 4 on a Mega that then used
an attack it could pay already. Fixed in shared code (`ignitionPays`, `unwasted` in `bot.ts`, `idleEnergy.ts`): only onto an Active
Evolution whose best attack needs it; otherwise another Energy goes on, or it is shuffled back. The same games after: 8 attachments,
1 wasted (a Knock Out line planned Nebula Beam, then Adrena-Brain made Jetting Blow better). In 20 Rocket's Honchkrow games every
one that led to an attack was needed. The win rate wasn't measured. Knock Out lines and `readyBeforeDraw` may still pay a Basic's retreat with it.

## Attacks the bot missed (2026-12-24, vs Mega Lucario and Mega Excadrill)

Read from 40 games per opponent (seed 1000). In 5 of the 55 lost games no attack came before turn 4, often with one in hand: the
Knock Out search only sees turns that take a Prize, and the board's Snorunt kept Mega Froslass ex in hand otherwise. The fixes are
in shared code (`src/ai/strike.ts`), for plans whose main attackers are Megas, not for ones with turns of their own (`keyAttack`,
`handAttack`, `movedUpAttackers`, `finderLoop`).

300 paired games each, this deck's side only, seed 1000, no look-ahead (live games use it, so the gain there can be smaller):

| Opponent | Before | After | Difference |
|---|---|---|---|
| Mega Lucario | 45.7 | 52.7 | +7.0 ± 2.3 (35 games won that were lost, 14 the other way) |
| Mega Excadrill | 33.0 | 41.7 | +8.7 ± 1.9 (30 and 4) |

Each alone, by the audit of the 80 small-batch games:

| Idea | Result | Kept |
|---|---|---|
| A Mega that can attack this turn does, when the Active can't do 100: the Energy, the evolution (Ultra Ball fetches it) and the retreat (`strikeStep`) | +3.4 ± 1.6 | yes |
| The same with Hilda for the Mega and its Energy | 1 more win against each, no loss (with the rest on) | yes |
| The last Snorunt, an Active one or one with Energy isn't made a Froslass while no Mega is in play (`spendsAttacker`) | +2.1 ± 1.4 | yes |
| The turn's Energy waits for Lillie's Determination when what she may draw gives the attack (`strikeAfterDraw`) | +0.4 ± 0.3 (3 plays) | yes |
| No retreat into Budew when the Active hits for 100 itself | -0.1 ± 0.1 (1 play) | yes: a Boss's Orders was wasted |
| The first also for main attackers that aren't Megas | broke tests of N Zoroark and Rocket's Honchkrow | no |

Puzzles: the seven `starmie-…` ones added that day. The other Mega decks play by the same rule now; their win rates weren't measured.

## Misplay review (2026-12-25)

32 games on d1c12a9, 8 each against Mega Lucario, Mega Excadrill, Dragapult and N Zoroark (seeds 250000 to 250007), all read. The
same games were played again after the fixes, and the first changed turn of all 23 that changed was read. Win rate not measured (16
of 32 before, 20 of 32 after, which says nothing at this size). A game takes about 1.6 times as long to compute as before.

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| Hilda or Poké Pad in hand would have taken a Knock Out this turn, and wasn't played for it | `findersForKnockOut`, and Munkidori in `benchForKnockOut` | `sf-pad-munkidori-wins`, `sf-hilda-knocks-out` | yes |
| Ultra Ball for Meowth ex would have fetched the Boss's Orders that wins | `helpersFor` and `helped` (koPlan.ts), `switchForKnockOut` decks, only for the win | `sf-ball-meowth-boss-wins` | yes |
| A Mega without Energy passed, with Meowth ex or Ultra Ball in hand and Crispin or Hilda in the deck (+11.1 ± 3.2 in playouts) | `meowthForEnergy` (strike.ts), not at the opponent's last 2 Prizes | `sf-ball-meowth-crispin`, unit test | yes |
| Crispin's Energy, or an Ignition Energy, went on Mew ex or a Mega that needed none, with another Mega a Water away from an attack (+20.0 ± 7.0 and +18.3 ± 6.0) | `linesReady`, and Darkness kept for Munkidori counts as wasted elsewhere (koPlan.ts) | `sf-crispin-to-bare-mega`, `sf-crispin-water-on-starmie`, `sf-no-ignition-on-beldum`, `sf-crispin-not-on-mew` | yes |
| The turn's Water went on a Mega that had its attack paid, with a bare one on the Bench | `spreadEnergy: 'evolved'`; Legacy Energy still goes on whoever attacks | unit test | yes |
| Hilda took a third Darkness with two in hand | `search` in the plan | `sf-no-third-darkness` | yes |
| A Snorunt benched for Dragapult's last Prize: two Phantom Dives in one turn were counted, so a Munkidori "fell anyway" (-40.0 ± 6.3) | `placedNext` (matchup.ts), every deck | `sf-no-snorunt-for-last-prize`, check `benchedToLose` | yes |
| Lillie's Determination shuffled away the Mega Froslass ex that would have kept the Active Snorunt alive (+8.0 ± 6.3) | `evolvesToSurvive` (strike.ts) | `sf-evolve-before-lillies`, unit test | yes |
| Hilda for a second Mega Starmie ex instead of attacking while Confused | -32.9 ± 6.1 in playouts | none | no |
| Darkness kept off Mega Starmie ex always, instead of paying toward its retreat | -7.0 ± 3.5, 0.0 ± 2.4, -2.0 ± 3.5 in three turns | none | no |
| Water on a Benched Staryu instead of a Snorunt that attacks with Chilly | +1.7 to +8.3, each within 1.3 times its error, in four turns | none | no |
| Night Stretcher for the Darkness a damaged Munkidori needs | +3.0 ± 1.7 in a game 97% won | none | no |
| A bare Snorunt that isn't in danger evolves with nothing on the Bench but Budew | +3.0 ± 2.2 in a game 1% won | none | no |
| Mind Bend instead of coming up with Mega Starmie ex for the same Knock Out | +6.2 ± 6.8 against Mega Lucario, -33.7 ± 6.0 Dragapult, -14.8 ± 6.9 N Zoroark | none | no |

Suspects dropped: Risky Ruins before its own Basic and a retreat into Budew against Mega Excadrill (both level in playouts); four
turns in lost positions where nothing changed the result; Meowth ex while Team Rocket's Watchtower switches it off; Mew ex attacking
with Legacy Energy. Energy going to the wrong Mega has no check for every deck: it gave too many false alarms, so the puzzles are the check.

## Left open

- Mega Excadrill Knocks Out a Mega each turn from its first attack, and both Megas are fed to it one after the other.
- Watchtower (Mega Excadrill, Ethan's Typhlosion, N Zoroark) switches Meowth ex off, so a hand with no Supporter stays stuck.
- Dragapult takes the Benched Snorunt and Staryu before they evolve.
