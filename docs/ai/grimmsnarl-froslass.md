# Grimmsnarl Froslass (ASC format)

Not tuned: only the plan was fixed (2027-01-02). The owner has given no game plan for this deck, so the reasons below are ours. The
pilot's training was stopped at the owner's word, before the graded turns, and the deck stays in `UNTUNED`.

## Misplays fixed (read from games)

- Punk Up put 4 or 5 Darkness Energy on one Marnie's Grimmsnarl ex, and the next one came with none left in the deck (seed 7101,
  turns 12 and 16). `src/ai/punkUp.ts` now gives each Marnie's Pokémon the 2 that Shadow Bullet costs and leaves the rest in the deck.
- Secret Box waited in hand for three turns next to two Boss's Orders and a Super Rod (seed 7101, turns 6 to 10). During setup it is now
  paid with anything the plan doesn't keep.

## What was tried

468 paired games each (52 an opponent, the other nine ASC decks), seed 640000, `quick=1`, without the look-ahead. Measured on commit
a730097; the other decks' plans have changed since.

| Idea | Change | Kept |
|---|---|---|
| The plan as first written | 65.1 % | |
| Punk Up: 2 Energy for each Marnie's Pokémon | +6.1 ± 1.6 | yes |
| ... and Secret Box preferred during setup | 72.2 %, +7.2 ± 1.8 against the first plan | yes |
| Arven takes Bravery Charm rather than Technical Machine: Devolution | −0.4 ± 0.7 | no: level |

Not measured: `searchesForCandy` (the deck finds its Grimmsnarl ex with Spikemuth Gym, and plays one Rare Candy), and going second (these
batches fix who goes first: 73.9 % first, 70.5 % second).
