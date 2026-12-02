# Dragapult AI tuning

Harness: `TUNE=1 TUNE_N=500 npx vitest run src/ai/tune/tune` (Dragapult vs Mega Lucario and Mega Excadrill, 500 games each,
half going first, seats alternating, fixed seeds). Not part of `npm test`.

## Results so far (win % vs Lucario / vs Excadrill, n=500 each, about ±4 points)

| Step | Lucario | Excadrill | Kept |
|---|---|---|---|
| Baseline: empty stub (plays plainly) | 11.6 | 6.8 | |
| v1: board (Dragapult ex, Munkidori, Dragapult ex), attackers, Fezandipiti only when needed, opening search | 36.6 | 34.4 | yes |
| Phantom Dive counters: take the most Prizes the counters left can Knock Out (`counterPick`) | 36.6 | 34.8 | yes (neutral, sound) |
| Attach rules for Energy (new: `energyByRule`): Darkness only to Munkidori; Energy of an attack's type before Colorless filler | 42.0 | 40.0 | yes |
| Never play Risky Ruins | 34.6 | 32.2 | **no, reverted** (-7 / -8) |
| Guide: Budew leads (Itchy Pollen) | 43.4 | 41.2 | yes (+1.4 / +1.2, within noise, agrees with the guide) |
| Unfair Stamp only from turn 4 (misread of the guide) | 39.0 | 40.6 | no, reverted (-4.4 / -0.6) |
| Guide, as clarified by the user: Stamp allowed early while setting up (its draw helps), held back only when set up and early | 43.4 | 41.2 | yes (neutral, matches the guide) |
| Hold a reserved Energy (Darkness) back from the Active when nothing else wants it | 43.2 | 41.6 | yes (neutral, sound) |
| Crispin and Rosa `prefer` unconditionally (needed new `prefer` support for Trainers) | 39.4 | 36.4 | **no** (-3.8 / -4.8): ahead of Lillie's while building |
| The user's order: Lillie's first while setting up, Crispin once set up, Rosa when Dragapult ex is out and Energy is in the discard | 43.4 | 40.8 | yes (neutral, matches the order given) |
| **Round 2** (the user's list, in order) | | | |
| 1. Munkidori: counters onto what they Knock Out (the Active counting the attack to come), taken from the Pokemon most worth saving | 42.6 | 41.8 | yes (neutral, sound; Adrena-Brain already fired in over half the games) |
| 1b. A second Munkidori on the board (my idea; the guide says it only for the mirror) | 37.0 | 37.2 | **no** (-5.6 / -4.6) |
| 2. Night Stretcher picks (it took the first card in the discard): the Energy an attacker waits on when none is in hand, else the Pokemon the board wants | 41.8 | 43.6 | yes (-0.8 / +1.8) |
| 3. Crushing Hammer picks the Energy whose loss stops an attack, then the biggest Prize Pokemon, Active first | 42.4 | 43.0 | yes (neutral) |
| 3b. Crushing Hammer played before the rest of the turn (each later move is chosen knowing the flip) | 42.8 | 43.4 | yes (neutral) |
| 4. Crispin also when an evolved attacker is short of Energy | 43.6 | 41.4 | no (+0.8 / -2.0); kept the user's order |
| 4b. Crispin also when the Active can't attack | 42.8 | 43.4 | no change; kept the user's order |
| 5. Boss's Orders for Energy denial (`gustToStall`): with no Prize to gust for, bring up what can't pay its retreat | 41.8 | 43.8 | yes (neutral; Boss played ~2x as often) |
| 6. Fezandipiti ex as a secondary attacker (Cruel Arrow) | 41.6 | 44.2 | yes (neutral; Cruel Arrow used 3 times in 400 games) |
| **Round 3** (the user's instructions) | | | |
| Up to 3 Dreepy lines to Drakloak early (for Recon Directive draws), then Munkidori | 46.4 | 44.8 | yes (+4.8 / +0.6) |
| Only 1 Budew a game | 45.8 | 42.4 | held back pending the user (-0.6 / -2.4) |
| An Energy for the turn's attachment ranks just behind the 3 Drakloaks in searches (`energyAfterBoard`) | 44.6 | 44.8 | kept with the next row (neutral alone) |
| Retreat into Budew early, for at most 1 Energy (`earlyLead`), even on the first turn | 47.0 | 46.6 | yes (+2.4 / +1.8 over the row above) |
| Early search order: 2 Dreepy, then Budew | 43.4 | 45.8 | **held back pending the user** (-4.2 / -1.2) |
| ... only Budew, once 2 Dreepy lines are in play | 45.4 | 45.2 | no (-2.2 / -1.8) |
| After a Knock Out, Ultra Ball for Fezandipiti ex (needed the `knockedOutLastTurn` condition, which the bot couldn't read) | 47.6 | 49.6 | yes (+0 / +2.6) |
| Search order: 2 Dreepy, 1 Drakloak for next turn (not with Lillie's or Judge in hand), then the first Budew | 42.6 | 49.6 | Budew entry held back (-5.0 / 0) |
| ... the same without the Budew entry | 45.8 | 50.6 | yes (-1.8 / +1.0, neutral) |
| Budew in the search order only for Poffin and Poké Pad (new `from` on search preferences; before, a preference applied to every search, Ultra Ball and Recon Directive included) | 43.6 | 50.0 | no (-2.2 / -0.6) |
| ... only for Poffin | 45.2 | 50.8 | yes (neutral) |
| **Round 4** (Energy through Drakloak and Crispin, the user's answers; new `keyAttack` in keyAttack.ts) | | | |
| Recon Directive keeps the Energy that brings Phantom Dive this turn first; Dragapult ex only if it can attack, else a Supporter. Crispin takes the missing type and attaches it to the attacker; second Energy Psychic if Dragapult ex can be KO'd next turn, else Darkness with another acceleration card in hand, else Psychic. Crispin also preferred when it brings Phantom Dive this turn with a Drakloak left | 45.2 | 51.6 | yes (0 / +0.8) |
| ... plus: evolve into Dragapult ex only when it can Phantom Dive that turn | 43.2 | 49.0 | no (-2.0 / -2.6) |
| ... instead: hold back only the last Drakloak unless Dragapult ex can Phantom Dive that turn (the user's option 2) | 46.4 | 51.2 | yes (+1.2 / -0.4) |
| Turns 1-2 while setting up with no Lillie's in hand: Ultra Ball for Meowth ex, benched, Last-Ditch Catch takes Lillie's Determination (the user's) | 46.0 | 53.2 | yes (-0.4 / +2.0; Meowth benched in ~35% of games) |
| The user's discard order: Ultra Ball, late Poffin, Judge, Dudunsparce ex, a second Budew, a spare Risky Ruins, Lillie's once set up, Crispin with no Energy in the deck, late Poké Pad, Crushing Hammer against Energy acceleration (Metang); kept: one early Dragapult ex at most, Energy, early Dreepy and Drakloak, Rosa's, Crispin, Lillie's while setting up (new: `keep` is read for discards) | 47.2 | 51.2 | yes (+1.2 / -2.0, within noise) |

## Behaviours learned (what the bot does now, and why)

- **Two Dragapult ex lines, Munkidori between them.** The empty stub won 11.6% / 6.8%; the board and attackers alone took it to 36.6% / 34.4%. Most of the gain is simply building the line.
- **Energy goes to the type an attack asks for first.** A Darkness or off-type Energy on Dragapult ex fills only Jet Headbutt's Colorless and leaves Phantom Dive out of reach (+5 points).
- **Darkness is kept for Munkidori.** It is attached there by `attach` rules (new for Energy) and never thrown on the Active.
- **Phantom Dive counters aim at the most Prizes the counters left can Knock Out**, finishing one before starting another.
- **Budew leads** when it is in the opening hand (Itchy Pollen), then Dreepy.
- **Supporter order** (the user's): Lillie's while setting up, Crispin once set up, Rosa when Dragapult ex is in play.
- **Risky Ruins is played** (never playing it cost 7 to 8 points), as the guide says.

- **Munkidori** moves counters to Knock Outs, counting the attack still to come on the Active.
- **Night Stretcher** brings back the Energy the attacker waits on, else the board's next Pokemon.
- **Crushing Hammer** goes first in the turn and hits the Energy that stops an attack.
- **Boss's Orders** strands a Pokemon that can't pay its retreat when there is no Prize to gust for (guide).

## Still open
About 60% of losses never use Phantom Dive: roughly half never reach Dragapult ex, the rest reach it without a Fire and a Psychic. Only 8 Energy are in the deck, so the next levers are Night Stretcher for Energy, Crispin timing and Munkidori's use of damage. Crushing Hammer, Boss's Orders as Energy denial and Fezandipiti's Cruel Arrow are untested.

## The guide (source of truth; given by the user, quoted in full)

This deck looks very simple but it has a wide variety of game plans. The core of the deck is the Dragapult line; Drakloak's Recon Directive ability filters through your deck and Dragapult's Phantom Dive is one of the most powerful attacks in the format, setting up spread damage and multiple knockouts. The cards in the Dragapult deck are so efficient that you have a ton of deck space to play many luxury cards, which has resulted in the default version of Dragapult ex playing four copies of Crushing Hammer. Crushing Hammer looks a little strange when it's a flip card, but many decks in the current format rely heavily on their attachments for turn and hitting an early Crushing Hammer heads will reliably buy you a whole turn against the aggressive decks. Crushing Hammer also allows you to have an alternate win condition of resource denial and to sometimes act as a control deck. This deck is one of the best users of Budew's Itchy Pollen, which prevents Items and slows down the opponent in the early game.

Dragapult ex (TWM-130)

Crushing Hammer (POR-71)

Budew (PRE-4)

Because of the Fire and Psychic cost of Phantom Dive, you're incentivized to play Energy acceleration Supporter cards like Crispin and Rosa's Encouragement in this deck. This gives you the extra attachments to take advantage of Munkidori's Adrena-Brain, which is arguably the strongest card in the format. There are several scary Stadium cards in the format like Battle Cage, Legendary Pyroduct and Nighttime Mine, but your counter Stadium Risky Ruins also doubles as your win condition since it damages your Pokémon when they come into play, enabling you to move the damage over with Munkidori. This deck also has the room for a 1/1 line of Dudunsparce with Run Away Draw, which both is extra draw power and is a way to win in stalled game states since you can continuously loop a Pokémon coming into play to add an extra 20 damage to your opponents board.

Night Stretcher (ASC-196)

Meowth ex (POR-62)

Fezandipiti ex (ASC-142)

The rest of the cards in this deck all have the goal of enabling your game plan. Three Night Stretchers recover Pokémon and Energy to rebuild your setup against early knockouts, Meowth ex and Fezandipiti ex get you out of mediocre hands, and you have the 11 Pokémon Search Items to set up your board.

One of the most underrated aspects of this deck is the flexibility of attackers. There are many scenarios across different matchups where you can attack with Munkidori's Mind Bend or Fezandipiti's Cruel Arrow, and some matchups where Cruel Arrow is your primary game plan to avoid losing to Lillie's Clefairy ex's Fairy Zone ability. Boss's Orders is both used as aggression but also as an Energy denial card, as you can sometimes Boss up an opposing Meowth ex to deny your opponents next attachment, acting as an additional Crushing Hammer heads.

Unfair Stamp (TWM-165)
Judge (POR-76)

This deck is also one of the best users of Unfair Stamp in the current format. You primarily play with a single-Prize board in the early game, and the opponent KOing Budew often results in them getting Unfair Stamped. This deck combines multiple pieces of disruption together with Crushing Hammer, Unfair Stamp and Boss's Orders alongside Phantom Dive on something like a Fezandipiti or Latias ex without taking a KO, forcing the opponent to find multiple cards to KO the Dragapult without the assistance of Flip the Script. If your opponent just hits the Dragapult without taking the knockout, you often win the game immediately thanks to having so much damage to move over to their side with Munkidori. Judge also functions as another disruption card for this deck. While Judge is not as good as Special Red Card in the aggressive matchups, it's often for breaking stalemates where both players are building cards in hand and you want to initiate without fear of retaliation from a potential Unfair Stamp and Crushing Hammers. There are several lists of this deck that also have Special Red Card alongside Unfair Stamp and Judge, but I don't think that Special Red Card is currently necessary.

The only real card slot is flexible in this deck is the third copy of Darkness Energy. There are many options to play in this slot, including Dudunsparce ex to answer Big Basic decks, Special Red Card as extra disruption, Jamming Tower as an extra Stadium bump and Psychic Energy to use Mind Bend more often. However, I like Darkness Energy since it's slightly better in the Dragapult mirror match, which is very important in the current format. Having more Munkidori than your opponent in that matchup is very important to control the damage in play and you can often win from multiple Prize cards down by having more access to Adrena-Brain throughout the game.

Dragapult ex is very popular right now, which has resulted in many of the other decks warping their strategy around countering it. Even though its internal game plan is so flexible, many of the decks you play against will feel like difficult matchups but even the seemingly difficult matchups like Basic Box, Hide & Sneak and Crustle are all very doable with the right game plan. When playing this deck, it's very important to be open minded about your decisions. Just because you're able to use Phantom Dive doesn't mean that it's correct to do so, and just because you're able to play Unfair Stamp doesn't mean that it's the best turn for it. You ideally want to play Unfair Stamp on a turn where you force your opponent to draw multiple cards for their ideal turn. Playing Unfair Stamp in the early game just to use Itchy Pollen is usually very weak as your opponent has multiple turns to draw out of the two cards, and this often turns into five cards by the time they need to play any cards to KO a potential Dragapult ex.

Despite Dragapult's reputation as not being fun to play against, it has produced some of the most interesting and dynamic games I've played in the current format. Regardless of which side is using Phantom Dive, the game will usually be interesting and have a ton of decisions to it, and I'm excited to see where this deck goes for the rest of its longevity in the Standard format!