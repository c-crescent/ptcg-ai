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
