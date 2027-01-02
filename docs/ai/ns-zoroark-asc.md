# N's Zoroark (ASC format)

One of the ASC format's ten decks, not the Delta Reign deck N Zoroark ([its notes](n-zoroark.md)). Tuned only against the other nine ASC
decks (owner, 2027-01-01), without the look-ahead. The benchmark is [Gholdengo Lunatone](gholdengo-lunatone.md).

The owner gave no game plan for this deck. The plan (`src/ai/strategy/asc/nsZoroark.ts`) is Claude's: Trade draws, Night Joker copies a
Benched N's Zekrom. It takes over the Delta Reign plan's rules that fit this list.

## Misplays fixed (read from games, 2027-01-02)

- Trade threw away the Night Stretcher, Poké Pad or Ultra Ball that would have found N's Zekrom, and a charged Zoroark ex passed with
  nothing to copy.
- N's Zekrom was benched beside a lone Active with Buddy-Buddy Poffin in hand, then dragged up, and it can't pay its retreat.
- A third Zorua or Munkidori took the Bench space of the Zekrom or Pecharunt ex that the attack needed.
- Cyrano was played before the Poffin that brings the Zorua, so it took fewer Zoroark ex.
- Night Stretcher was spent with nothing to build.
- Iono stayed in hand while no Zoroark ex was out and none could come.

## What was tried

468 paired games each (52 an opponent), seed 640000, `quick=1`.

| Idea | Change | Kept |
|---|---|---|
| The plan as first written | 67.7 % | |
| The fixes above, together | 70.7 %, +3.0 ± 1.9 | yes |
| ... and Poffin and the last draw Supporter kept through Trade during setup | −0.6 ± 0.7 | no: level |
