# The Journey bot (2027-01-01)

Journey Mode has a bot of its own (`src/journey/bot/`), apart from the main game's: a change to one can't weaken the other, and it
has no rules for single decks. It shares the engine, the list of legal moves (`src/ai/pilot/expand.ts`) and the guess at the hidden
cards (`deal` in `src/ai/pilot/search.ts`). Every deck has a short game plan in `plans.ts`: who attacks, which Pokemon are worth
having in play, who starts. The player's own decks have none.

## A plan for a new deck

Start with the short form in `plans.ts`: the archetype, the 3 or 4 attackers from best to worst, and who starts.

```ts
planFrom({
  deck: 'rival-…',
  plan: 'What the deck does, in a sentence.',
  archetype: 'fast', // or 'evolution': small attackers hold on until the big Evolution is there
  attackers: ['…', '…', '…'],
  start: ['…', '…'],
}),
```

Name an attacker with a single copy only if the deck is fine without it. Then play test games and read a few. Add `pieces`, `goFirst` or
`hand` only for a misplay seen there. The 7 decks of Chapter 1 keep their own numbers. There is no archetype yet for stall, spread damage or
attacks that grow with the discard pile or hand: see "Archetypes and flow goals" below.

## How it plays

1. **It plays its turn on** (`think.ts`) in every way that looks good, on 3 to 6 guesses at the hidden cards.
2. **The opponent answers** the best few first moves with a small search of their own.
3. **The position is a chance to win** (`value.ts`): Prizes left, the best attackers in play and how much Energy they still need,
   Knock Outs threatened by both sides, the hand. The weights are in `weights.json`.

It never looks at the opponent's hand, the Prizes or the order of a deck; lists are open in the Journey (owner decision), so it
knows what is in them. `LIVE` is the effort for a game on the board: 2 s at most for a decision with all cores busy.

## Test games

`node scripts/journey-games.mjs <label> games=7 a=all b=all` plays every pair, writes each game as text with the moves weighed, and
counts moves that look silly (`sillyMove` in `selfPlay.ts`; the turn is marked `[?? …]`). `try=` compares other numbers with the
ones in use. `scripts/journey-fit.mjs` fits the weights to how the games ended.

Win rates of the bot as shipped (`games=7 seed=110000`, 147 games, 7 a pair, so each pair is rough and the last column is within
about 15 points). All moves were legal and every game ended.

| | Lucario | Ampharos | Youngster | Katy | Miriam | Arven | Nemona | All |
|---|---|---|---|---|---|---|---|---|
| Lucario Battle Deck | - | 71% | 71% | 14% | 57% | 71% | 14% | 50% |
| Ampharos Battle Deck | 29% | - | 71% | 14% | 57% | 43% | 0% | 36% |
| Youngster | 29% | 29% | - | 14% | 14% | 0% | 0% | 14% |
| Katy | 86% | 86% | 86% | - | 86% | 86% | 14% | 74% |
| Miriam | 43% | 43% | 86% | 14% | - | 0% | 14% | 33% |
| Arven | 29% | 57% | 100% | 14% | 100% | - | 14% | 52% |
| Nemona | 86% | 100% | 100% | 86% | 86% | 86% | - | 90% |

Katy was the second rival then and Miriam the third. By these numbers the order is now Youngster, Miriam, Arven, Katy, Nemona
(owner, 2027-01-01).

## Misplays found by reading games, and their fix

| Misplay | Cause | Fix | Per 100 games |
|---|---|---|---|
| Ended the turn with a good attack ready | A threatened Knock Out counted for more than the Prize it takes | Prizes worth more, threats less | 122 → 18 |
| Left a stuck Pokemon of the opponent alone | The reply was played one move after another and missed "attach, retreat, attack" | The reply is a small search (`replyTurn`) | 18 → about 15, most of them ties or a standoff that pays |
| Kept the turn's Energy in hand | In a lost position nothing seemed to matter | Of moves too close to call, the Energy is attached (`sensible`) | 128 → 5 |
| Searched the deck for nothing | A shuffle changed the next draw, which looked like a gain | The next draw depends only on what is in the deck (`evenDraw`); a search that can find nothing isn't played | 15 → 4 |
| Played cards to flip a coin again | Each order of play had its own luck | The same luck for every move on one guess | not counted |

## Tried

Each game played twice, the change on one side and then the other (50% = no better), 84 to 168 games with every pair of decks.

| Change | Result | Kept |
|---|---|---|
| Threats worth about half | 51.8% ± 2.4, far fewer skipped attacks | yes |
| With it, Prizes worth more | 51.6% ± 2.2, fewer still | yes |
| Prizes worth half as much again, threats as they were | 49.2% ± 2.6 | no |
| The reply as a small search, against one move after another | the old way won 46.0% ± 2.6 | yes |
| Always hit when it can (`push` 0.1) | 42.9% ± 2.7: a stuck Pokemon in front is often worth leaving there | no, 0.01 for ties |
| Weights fitted to the games | 50.8% ± 3.3, twice the skipped attacks | no |
| `LIVE` effort against `QUICK` | 50.0% ± 3.9 (36 games): test games can use `QUICK` | yes |

## Archetypes and flow goals (2027-01-01, asked for by the owner)

Could a deck do with less than a plan of its own? Two ideas, tried on all 7 decks:

- **Archetype:** the deck only names its 3 or 4 attackers, best first, and who starts. Its type gives the numbers: `fast` 1.2, 1.15, 1 and
  0.7 for everybody else, `evolution` 1.3, 1.1, 1 and 0.75. No `pieces`.
- **Flow:** 2 or 3 goals one after another ("a full Bench", "one attacker ready", "the next one ready behind it"). Each was worth 0.25
  (`fast`) or 0.35 (`evolution`) once reached and a share of it on the way, and counted as reached once a later one was.

84 pairs of games a row against the plans in use (each seed played twice, with either deck using the change; 50% = no better). The
first five rows are on the same seeds (210001), so their errors are not independent.

| Change | Result | Kept |
|---|---|---|
| Archetype and flow instead of the plan | 45.8% ± 2.4 | no |
| The plan with the flow goals on top | 44.0% ± 2.4; attacked in 69% of its turns against 73% | no: some attacks discard Energy, and that undid "attacker ready" |
| ... only the goals about who is in play, none about being ready | 47.0% ± 2.4 | no |
| ... half the worth, fading with the Prizes, one Energy short counts as ready, and no goal resting on a card with one copy | 47.6% ± 2.8 | no |
| The archetype alone instead of the plan | 47.6% ± 1.9, then 50.6% ± 2.0 on new seeds (220001); 49.1% ± 1.4 together | yes, for new decks (`planFrom`, owner): level. The 7 decks keep their plans |

The goals add nothing the bot doesn't already count: the best four attackers, with their evolutions and the Energy they lack
(`attacker1` to `attacker4`), are the flow. These 7 decks all set up and hit. A deck that wins another way (stall, spread damage, an attack
that grows with the discard pile or hand) was not among them, and there something new to measure may still pay. For a new deck that sets up
and hits, naming the attackers in order and who starts is enough to begin with.

## Nemona (the boss)

75% of 48 games against the other six decks, then 90% of the 42 in the table. Changes to the plan alone, 40 games with and without, on the same seeds:

| Change | Result | Kept |
|---|---|---|
| Go first rather than second | won 42 of 48 first, 38 of 48 second | yes |
| Pawmot worth less (0.9) | -2.5 ± 6.6 | no |
| Pawmot worth more (1.6) | +5.0 ± 3.4, then -2.5 ± 2.5 on new seeds | no |
| Miraidon ex in play worth more (0.45) | -2.5 ± 4.3 | no |
