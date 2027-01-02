# Mega Absol Box (ASC format)

The owner asked for this deck to be tuned only against the other nine ASC decks (2027-01-01), on the steps of `pilot-new-deck.md`, and
gave no game plan for it. Everything below is our own reading of the list. All results are without the look-ahead. The benchmark is
[Gholdengo Lunatone](gholdengo-lunatone.md).

## How the bot plays it

- `src/ai/strategy/asc/megaAbsolBox.ts` is the plan.
- Mega Kangaskhan ex draws in front. Mega Absol ex attacks for 200 with Claw of Darkness.
- Technical Machine: Turbo Energize on whoever is in front charges the Benched Absol: 2 Darkness Energy in one attack.
- Munkidori moves damage off the Megas, and makes the 6 counters that Terminal Period Knocks Out with.
- Penny saves a damaged Mega, or takes a stuck one out of the front.

## Misplays fixed (read from 24 games against Raging Bolt Ogerpon, Gholdengo Lunatone and Dragapult Dusknoir, and 16 against N's Zoroark and Grimmsnarl Froslass)

- Arven fetched Turbo Energize, and the turn's Energy then went on the Bench: nobody in front could pay for its attack. It was later discarded.
- Terminal Period counted as an attack although it did nothing without 6 counters, so the deck didn't look for more: the bot passed 6
  turns with Lillie's Determination in hand and Absol one Energy short of Claw of Darkness.
- Mega Kangaskhan ex was sent in front, without Energy, when the opponent needed exactly its 3 Prizes.

## What was tried

468 paired games each (52 an opponent), seed 640000, `quick=1`.

| Idea | Change | Kept |
|---|---|---|
| The turn's Energy pays for Turbo Energize | +0.4 ± 1.8 alone | yes: level, and the misplay is clear |
| No Mega in front for the opponent's last 3 Prizes | +0.6 ± 0.9 alone | yes: the same |
| Lillie's Determination and Iono first when the Active can't hit for 90 | the three together 38.0 → 40.4 %, +2.4 ± 2.3 | yes |
| ... the three on commit 417d001 (stronger N's Zoroark) | 37.0 → 39.3 %, +2.4 ± 2.2 | yes |
| Lillie's Determination first when a hand of 6 has no Darkness Energy and no Boss's Orders | −0.4 ± 0.7 | no |
| Munkidori's Energy only after Absol has 3, not 2 | 0.0 ± 0.3 | no |
| Energy benchmark of 3 for Absol | no game changed | no |
| An Absol one Energy short is promoted as nearly ready | −0.7 points against without it | no |
| Kangaskhan benched on the first 2 turns only | 39.3 → 39.7 % | no: level |
