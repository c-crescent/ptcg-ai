# Mega Lucario mirror: baseline (500 bot-vs-bot games)

Recorded 2026-12-02, after the early-game sequencing changes and the generic rules move. Seeds `g * 7919 + 13`,
`g` = 0..499; the games are deterministic, so a rerun gives the same games. Both sides play the Mega Lucario
deck with the Mega Lucario plan, and the coin winner goes first.

| | |
|---|---|
| Time | 73 s for 500 games (0.15 s per game) |
| Rejected actions | 0; every game finished |
| Winners | player 255, bot 245 (no side asymmetry) |
| First player wins | 55.2% |
| Length | mean 11.6 turns, median 12, range 2 to 22 |
| Ended by | prizes 448; loser out of Pokémon 52 |
| Attacks used | Aura Jab 2098, Mega Brave 1007, Cosmic Beam 701, Accelerating Stab 295, rest < 100 |

## Patterns that stand out

Win rates are per player-game (1000 of them). Most of them are correlations: a winning side also has more attacks, so
count-style measures (attacks, turns without an attack) are mostly consequences, not causes. The ones below are from
fixed early points or from comparable decisions.

1. **Promoting Lunatone.** After a Knock Out the bot promotes Lunatone over an attacker-type Pokémon on the Bench
   161 times; that side wins 15%. With a bench of no Energy anywhere, Lunatone over Solrock: 11% (8 of 73) against
   22% (39 of 176); over Makuhita: 13% (13 of 101) against 24% (15 of 63). Lunatone has the same HP and Prize value
   as Solrock, so the promotion score ties and Bench order decides.
2. **Energy attach skipped on Knock Out turns: not a problem.** It looked like 135 turns ending in an attack with a
   Fighting Energy still in hand, but the snapshot was taken after the attack, and taking a Prize card puts it in
   the hand. Read from the hand just before each attack: 0 of 4,236 attack turns.
3. **Second player starting Riolu.** 37% (n = 176), against 54% for the first player with the same start. 61% of those
   Riolu are Knocked Out by turn 4 (51% for other starts). Putting the first Energy on the Active Riolu as the second
   player: 38% (n = 156); the first player putting it on a benched Riolu: 70% (n = 122).
4. **Thin starts.** Ending the first turn with a bench of 0 or 1: first player 27% / 49%, second player 33% / 19%.
   All 14 games over by turn 6 are a lone Basic being Knocked Out. The coin winner always goes first, even with a
   one-Basic hand (coin winners with a bench of 1 or less after turn 1 win 45%, others 58%).
5. **Spare pieces filling the Bench in setup.** Shaymin is on the board after turn 1 in 116 player-games (the dead-card
   check is off during setup), a second Lunatone often is, and a Meowth ex benched by the end of turn 2 wins 40%
   (n = 141) against 52%.
6. **No Lunatone and Solrock pair by the end of turn 2:** 31% (n = 155), against 53%.

## By design, not problems

Holding Mega Lucario ex in hand while a Riolu waits (keeping a spare ready), holding Lillie's Determination while
the hand is good, and Solrock attacking while Mega Lucario ex is built.

## How to rerun

The recorder is a scratch script, not part of the repo: it plays the games with `chooseAction`, logging every action
and a board snapshot at each turn end.
