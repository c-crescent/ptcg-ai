# Mega Lucario: tuning notes

The plan is `src/ai/strategy/megaLucario.ts` (tests in `src/ai/megaLucario.test.ts`).

## Game-by-game session (2026-12-24): no change kept

Base 5d6dfa7, look-ahead off, the changes on for one side only. 40 games each against Mega Excadrill and in the mirror
(seed 120000) were played, a sample of the lost ones read turn by turn, and each idea priced on the same 80 games with
`audit.mjs`. The starred ideas were then run together, 300 paired games per opponent on seed 130000:

| Opponent | Before | After | Difference |
|---|---|---|---|
| Mega Excadrill | 71.0 | 67.3 | -3.7 ± 1.5, worse (5 lost→won, 16 won→lost) |
| Mega Lucario | 52.7 | 53.3 | +0.7 ± 1.8, no clear change (16 lost→won, 14 won→lost) |

The last two columns count, in those 600 games, the ones each idea was first to change (lost→won / won→lost), read from the
first move that differs. The starred ideas were not run on their own, so these only hint at which one cost the games.

| Idea | Audit, 80 games | vs Mega Excadrill | Mirror | Kept |
|---|---|---|---|---|
| * The Active Solrock gets the turn's Energy and attacks for 70, instead of a Benched Riolu or Mega Lucario ex and no attack | +1.2 ± 0.8 | 21 (1 / 4) | 62 (7 / 6) | no: the audit's gain did not hold |
| ... only with another Energy in hand | +1.0 ± 0.7 | not run | not run | no, a narrower form of the same |
| * Solrock promoted when it attacks next turn with one Energy, held or still to draw, over a Pokemon that can't attack | +0.8 ± 0.8 | 23 (2 / 6) | 38 (3 / 4) | no |
| ... only with the Energy in hand | +0.2 ± 0.5 | not run | not run | no |
| * A search takes Lillie's Determination over a Judge wanted only as a draw (today they tie and deck order decides, or Judge wins on a small hand) | +0.4 ± 0.2 | 18 (1 / 3) | 24 (5 / 4) | no: no gain seen |
| * Secret Box fetches Boss's Orders for a Knock Out on the Bench (mirror seed 120023 turn 10 missed one with 1 Prize left) | +0.5 ± 0.5 | about 21 (1 / 3) | about 17 (1 / 0) | no: no gain seen |
| * Lillie's Determination shuffles a big hand away when nothing can attack and no Energy is in hand (mirror seed 120035: 3 turns passed) | 0.0, 1 play | 1 or none | 1 or none | no: hardly ever fires. (Since 2026-12-25 every deck does it, Energy or not, when no card in hand evolves the board either: `idleHand`, from a Dragapult misplay) |
| `promoteEvolving` (existing switch) | 0.0 ± 0.0, 5 plays | not run | not run | no |
| Spare Basics in hand don't count as filling the Bench when a search looks for a board piece | -0.7 ± 0.8 | not run | not run | no |
| Meowth ex stays off the Bench against Fighting attackers (Weakness, 2 Prizes) | mirror only: +1.8 ± 2.1 | no play changed | not run | open: too little to tell |

## Open, from the check of every deck (2026-12-25)

- A Mega Lucario ex that would lose the game now steps back for a 1-Prize attacker with the same Knock Out, but before the turn's free
  searches: it paid 2 Energy, then Secret Box found an Air Balloon (check seed 1000, game 17, turn of move 90). No loss in 19 playouts.

## Misplay review (2026-12-25)

32 games read against its three worst matchups and N Zoroark (seed 150000, 8 each: Dhelmise, Starmie Froslass, Alakazam Dudunsparce,
N Zoroark), then 24 fresh ones on the fixed code (seed 160000, 6 each: Dhelmise, Starmie Froslass, Mega Excadrill, Slowking). The same 56
games were replayed after the last fix and the first changed turn of each was read. Look-ahead off. Win rate not measured: these are clear
mistakes. Rules that aren't in the plan file are shared code (`shared-switches.md`).

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| A search took Judge (draws 4) with 6 own Prizes left, where Lillie's Determination draws 8, then the Judge paid for Ultra Ball (6 of 32 games) | `otherScore`: Judge a little later, only at 6 own Prizes and with 4 cards or fewer in the opponent's hand. The general "Lillie's over Judge" above showed no gain; this is only where Lillie's draws twice as many and Judge takes nothing away | `lucario-meowth-lillies-at-six-prizes`, unit test | yes |
| Fighting Gong took a fifth Basic while the turn's Energy was missing and Lillie's Determination was about to go (3 games) | `chooseSearchAction`: the Energy counts as played before the shuffle when it makes a bigger attack | `lucario-gong-energy-before-lillies`, `lucario-gong-energy-not-fifth-basic` | yes |
| Mega Brave for a Knock Out that Aura Jab makes too: no Energy charged, and Mega Brave locked next turn (5 games) | `rankedAttacks`: at the same Prizes the attack that doesn't lock itself | `lucario-aura-jab-same-knock-out`, check `lockedForNothing`, unit test | yes |
| Shaymin held, or benched last, with a Benched Pokemon in reach of Jetting Blow (3 games) | `basicToBench`: Shaymin first when one falls (`snipeFalls`) | `lucario-shaymin-before-snipe`, check `uncurtained`, unit test | yes |
| Energy, by hand or by Aura Jab, onto a Benched Riolu that Jetting Blow Knocks Out next turn (2 games) | `snipedNext` in `attackerEnergy` and `auraJab` | `lucario-no-energy-on-sniped-riolu` | yes |
| Lunar Cycle discarded the only Energy, which would have paid Mega Brave (1 game) | Built in `mayUseAbility`, then removed: neither Mega Brave was a Knock Out, and in the every-deck check (Starmie Froslass game 8, turn 8) keeping the Energy measured -9.2 ± 3.5 points against three new cards | | no |
| Meowth ex took Boss's Orders with nothing able to attack (1 game) | the plan's boost and gust searches need an attack or an Energy in hand | `lucario-no-boss-without-an-attack` | yes |
| Two Premium Power Pro played, then Fighting Gong found the Energy that Knocks Out without them (1 game) | Built in `freeBeforeBoost`, then removed: with the Aura Jab rule above, the boosts buy a Knock Out by Aura Jab, 3 Energy and no lock. The Energy search first led to Mega Brave instead, -42 ± 10 points in the every-deck check (Mega Excadrill game 10, turn 6) | | no |
| Secret Box paid with Ultra Ball, Fighting Gong and Meowth ex for a second Ultra Ball, a Supporter it couldn't play and a Gravity Mountain that stayed in hand; and with 3 cards for a Switch, with 3 cards left in the deck (2 of 24 games) | `usableNow`: a Stadium or Switch the bot wouldn't play now is no find | `lucario-no-box-for-a-second-ultra-ball` | yes |
| The Energy went on a Benched Makuhita before two free Poke Pads; the Lunatone they found made Solrock's Knock Out, one Energy short (1 game) | an attachment hurried only for the Active's retreat waits for free searches unless it goes on the Active | `lucario-poke-pad-before-energy-on-makuhita` | yes |
| Resentful Refrain Knocked Out a Mega Lucario ex on 7 cards, two playable Premium Power Pro among them (2 games) | `playsHandDown: 'forMega'`: any card that can go, for an Active worth 2 or more Prizes | `lucario-hand-down-before-refrain`, `refrain.test.ts` | yes |
| ... for any Active (`'anyCard'`) | On turn 1 it paid Ultra Ball, an Energy and a Premium Power Pro to save a lone Riolu (Starmie Froslass game 4 of seed 160000) | | no |
| The Mega whose fall loses the game isn't sent up (`strike.ts`) | `planRetreat` brought it up anyway, and it is a judgement call | | no: a question for the owner |

Suspected and dropped: two gusts in one turn (it removed the charged N's Zoroark ex); Wally's Compassion paid to Secret Box; Poke Pad taking a
Hariyama with a full Bench; the Energy on an Active Makuhita before Fighting Gong; Solrock attacking instead of charging the Bench
(rejected above); a retreat paid before Air Balloon is found (open above); Gravity Mountain and Boss's Orders fetched by Secret Box and then
paid to Ultra Ball (free cards, the cheapest payment); Heave-Ho Catcher declined with no attack; `splitEnergy` and `retreatSpent` flags on
turns with nothing better.

### Open, from the every-deck check after the Mega Excadrill review (2026-12-25)

The new check `attackUnpaid` flags the turn's Energy put on a Benched Riolu while a Solrock is Active and could have hit for 70 with it.
Played out on five turns of the check games (seed 1000, against Mega Lucario), Energy on the Solrock instead:

| Turn | Difference in wins | |
|---|---|---|
| Game 14, turn 7: it retreated to the Solrock first, then attached to a fresh Riolu and ended the turn | +19.6 ± 3.5 points | misplay |
| Game 8, turn 3: 70 to a Riolu with 80 HP | +15.0 ± 3.3 | misplay |
| Game 9, turn 2: 70 to a Shaymin with 80 HP | +7.5 ± 3.0 | small |
| Game 13, turn 2: 70 to a Genesect | -3.3 ± 3.5 | right as played |
| Game 16, turn 3: the Riolu becomes the Mega Lucario ex in hand | -3.8 ± 3.1 | right as played |

The general rule is rejected above (+1.2 ± 0.8), so nothing is built. A narrower one would ask whether the 70 sets up a Knock Out.
