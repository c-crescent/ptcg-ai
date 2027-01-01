# Dragapult AI tuning

Harness: 500-game sweeps, today `PAR_DECK=Dragapult PAR_OPP="Mega Lucario" node scripts/tune-par.mjs 500 1000 10 <label>` (Dragapult vs Mega Lucario and Mega Excadrill, 500 games each,
half going first, seats alternating, fixed seeds). Not part of `npm test`. The one-off analysis tests named below (`kos.test.ts`,
`nodive.test.ts` and the like) are no longer in the repo.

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
| **Round 5: optimising for Mega Lucario** (1000 games, fresh seeds 50000+; Excadrill only checked) | | | |
| Fresh-seed baseline | 45.8 | - | (47.2 on the tuning seeds: no overfitting beyond noise) |
| H1: walls Active while no Dragapult ex can attack, no retreating into Drakloak or an unready Dragapult ex | 42.5 | - | no: the retreat restriction cost 3.3, the promotion walls alone were neutral (45.8) |
| F1: an attachment that gives the Active a stronger attack (Phantom Dive over Jet Headbutt) before the Darkness-to-Munkidori rule; F2: never evolve into Dudunsparce ex (since 2026-12-25 only as a last resort, `evolveLastResort`) | 47.1 | - | yes (+1.3) |
| H2: counters value a Pokemon that evolves into a bigger threat (Riolu) one Prize more; Munkidori's counters planned with the 6 Phantom Dive still to come (Riolu and Makuhita, 80 HP, fall to 3 + 6) | 48.3 | - | yes (+1.2; Riolu KOs per won game 0.96 to 1.16) |
| F3: evolve the Drakloak closest to Phantom Dive; F4: retreat into a Dragapult ex that can Phantom Dive over one that can't | 48.4 | - | yes (neutral, fixes seen misplays) |
| F5: Risky Ruins only after Dragapult's own Basics are benched | 48.4 | - | no (neutral; left out) |
| Overkill fix: counters land one at a time and Knock Outs come after, so a Pokemon already at 0 HP was still a target; 11% of all counters (28% of Phantom Dives) were wasted on one. Now none | 48.9 | - | yes (+0.5) |
| With no Knock Out this turn, spread counters to bring targets within Munkidori's reach (3) before stacking one | 48.9 | - | yes (neutral) |
| Crushing Hammer counts taking away the best attack (Mega Brave 270 down to Aura Jab 130) as stopping it, not only taking away every attack | 49.7 | - | yes (+0.8); of ~200 heads in 300 games 169 already hit Mega Lucario ex, so timing is fine |
| Munkidori moves damage off a Pokemon it saves from a Knock Out next turn (threat estimate) first | 49.6 | - | yes (neutral: a damaged Dragapult ex has usually taken 130+, which 30 can't undo) |
| No-dive losses, first three turns logged (nodive.test.ts): of 96 in 400 games, by the end of Dragapult's turn 3: 31 no Drakloak or Dragapult ex in play, 23 Drakloak but no Dragapult ex card, 18 game already over, 14 Dragapult ex short of Fire/Psychic, 10 Dragapult ex held in hand | - | - | analysis |
| A: no reserved Energy (Darkness) on the Dreepy line | (-1.1) | - | no: Darkness pays Jet Headbutt and retreats |
| B: with a key attack, Energy completes the attacker closest to its dearest attack before starting another (no Fire on one Drakloak and Psychic on the other); C: no Fire/Psychic on a non-attacker Active (Budew, Dunsparce, Meowth ex), it waits in hand | 49.8 | - | yes (neutral; stops the misplays seen) |
| Rosa's Encouragement picks (had none: first Energy, first Stage 2): the pair of discarded Energy and the Stage 2 that leave an attacker closest to its dearest attack, the Active first; Trading Places never used (the user: it wastes the attachment) | 50.8 | - | yes (+1.0); Rosa played in ~16% of games, always onto a Dragapult ex |
| Hand disruption (the user's): early Unfair Stamp only while the opponent has no evolved ex in play; from turn 4, Unfair Stamp only and Judge preferred when the Active takes 2+ Prizes with what is attached (new `attackTakes` condition) | 46.7 | - | **undone at the user's request**: Stamp early part 48.5, late part 49.1, Judge part no change |
| **Round 6: analysis** (500 games, tuning seeds 1000+; standout.test.ts, kos.test.ts) | | | |
| Baseline on the tuning seeds | 52.2 | - | (54.4 first / 50.0 second) |
| No Ultra Ball for Fezandipiti ex after a Knock Out (benched in 171 games, won 39.2%, Knocked Out for 2 Prizes in ~68% of them) | 53.2 | - | no change made (+1.0, noise): the 39% is a symptom (benched when behind) |
| ... and Fezandipiti ex never benched | 51.8 | - | no change made (-0.4) |
| No Ultra Ball for Meowth ex on turns 1-2 (Knocked Out for 2 Prizes in ~75% of the games it is benched) | 50.2 | - | no change made (-2.0): its Lillie's is worth the 2 Prizes |
| A damaged Active Dragapult ex in Knock Out range (`threatTo`, +30 for Premium Power Pro) steps back for a healthy benched one | 52.2-52.6 | - | no change made: only 14 such turns in 500 games had a healthy one with Fire and Psychic |
| **Round 6b: Night Stretcher** (the user's; 1000 games, fresh seeds 50000+; committed code 51.3, Excadrill 58.0 on 500) | | | |
| Before: played whenever the discard pile held anything (~1.6 a game), first-Energy-else-board pick; 166 of 253 Fire/Psychic taken back sat in hand at the end of the turn, Dudunsparce ex taken 17 times, Fezandipiti ex 17 | - | - | analysis (stretcher.test.ts) |
| Picks (new `keyRecovery`, `boardRecovery`, search preferences with `from: ['Night Stretcher']`): what brings Phantom Dive this turn (the Energy, or the Dragapult ex just Knocked Out onto a ready Drakloak), then Fezandipiti ex after a Knock Out, then a board piece playable this turn | 51.5 | - | yes (neutral) |
| Night Stretcher `only` for Phantom Dive this turn (`recoveryAttacks`), a board piece while setting up (`recoveryBuilds`), or Fezandipiti ex after a Knock Out with a small hand | 51.8 | 57.8 | yes (neutral, the user's rule): played ~0.8 a game; Dragapult ex taken back is played that turn 42 of 46 times, Fezandipiti ex 16 of 20 |
| ... "early" as turns 1-3 instead of setting up | 51.6 (n=500) | - | no |
| ... Fezandipiti ex with any hand size | 53.4 (n=500, vs 53.6) | - | no (it isn't benched with a big hand anyway) |
| (Fix: `boardRecovery` doesn't count a Dragapult ex for the last Drakloak while `evolveOnlyToAttack` holds it back: before, 30 of 55 sat in hand) | | | |
| **Round 6c: Jet Headbutt** (the user: it exposes Dragapult ex where holding for Phantom Dive is stronger) | | | |
| Jet Headbutt ~0.4 a game: after a retreat into Dragapult ex 90 times in 500, evolved Active 45, already Active 60; nearly always with one Fire or Psychic. Knocked Out on the next turn only 24 of 196 times | - | - | analysis (headbutt.test.ts) |
| Never retreat into a Dragapult ex that can't Phantom Dive this turn | 49.4 | - | **no, held back pending the user** (-2.4) |
| Never evolve the Active into a Dragapult ex that can't Phantom Dive this turn | 49.9 | - | **no, held back pending the user** (-1.9) |
| Both | 46.9 | - | **no** (-4.9): Dragapult ex in front soaks Aura Jab (320 HP) where Drakloak, Dreepy or Budew give up a Prize |
| Both, only when it could be Knocked Out next turn (`threatTo` +30) | 51.5-52.3 | - | not kept (neutral); pending the user |
| **Round 6d: tempo and multi-Knock Out turns** (1000 games, fresh seeds 50000+, current 51.8; tempo.test.ts) | | | |
| Phantom Dive on our turn 3 (the earliest without Rare Candy): 26% going first, 31% second; those games win 82% / 73%, the others 45% / 38%. By turn 4: 53% / 57% | - | - | analysis: the main gap |
| Phantom Dives by Prizes taken: 0: 12%, 1: 47%, 2: 22%, 3: 10%, 4: 8% (of 2069) | - | - | analysis: 3-4 Prize turns already happen |
| Rosa's Encouragement in hand with a Dragapult ex in play and Energy in the discard: blocked by its Prize condition 165 times, playable 106 | - | - | analysis |
| Lillie's Determination for 8 (6 Prizes left): Dragapult 1422 of 1891, Lucario 843 of 1585. Holding Knock Outs back feeds Lucario's 8 | - | - | analysis |
| Setup gust (the user's): Boss's Orders a benched 2+ Prize Pokemon that two Phantom Dives (+ Munkidori) Knock Out and that can't use its best attack next turn (Mega Lucario ex with no Energy), when Phantom Dive is ready | 51.7 | - | not kept (neutral): it fired on 23 turns in 500 games; 123 turns had a no-Energy Mega benched and Boss in hand, but Phantom Dive wasn't ready on most |
| ... ranked ahead of the other Supporters (+ a benched Dragapult ex that can dive after a retreat) | 51.7 | - | not kept (neutral): 36 gusts on such a Mega in 500 games |
| ... any Energy on the target | 50.6 | - | no |
| Budew early lead off (the user's round 3 rule) / only for a free retreat | 49.3 / 49.3 | - | no: the lead is worth +2.5; turn-3 dives unchanged (137/155 vs 130/153), so the paid retreat isn't what holds them back |

## Behaviours learned (what the bot does now, and why)

- **Two Dragapult ex lines, Munkidori between them.** The empty stub won 11.6% / 6.8%; the board and attackers alone took it to 36.6% / 34.4%. Most of the gain is simply building the line.
- **Energy goes to the type an attack asks for first.** A Darkness or off-type Energy on Dragapult ex fills only Jet Headbutt's Colorless and leaves Phantom Dive out of reach (+5 points).
- **Darkness is kept for Munkidori.** It is attached there by `attach` rules (new for Energy) and never thrown on the Active.
- **Phantom Dive counters aim at the most Prizes the counters left can Knock Out**, finishing one before starting another.
- **Budew leads** when it is in the opening hand (Itchy Pollen), then Dreepy.
- **Supporter order** (the user's): Lillie's while setting up, Crispin once set up, Rosa when Dragapult ex is in play.
- **Risky Ruins is played** (never playing it cost 7 to 8 points), as the guide says.

- **Munkidori** moves counters to Knock Outs, counting the attack still to come on the Active.
- **Night Stretcher** (the user's) is kept for Phantom Dive this turn (the missing Energy, or the Dragapult ex just Knocked Out), a board piece while setting up, or Fezandipiti ex after a Knock Out to draw again.
- **Crushing Hammer** goes first in the turn and hits the Energy that stops an attack.
- **Boss's Orders** strands a Pokemon that can't pay its retreat when there is no Prize to gust for and Phantom Dive is out of reach, setup included (guide; the user, 2026-12-07, seed 70101; not measured).
- **No hand shuffle (Unfair Stamp, Judge, Lillie's) while the hand holds the Rosa's or Crispin that brings Phantom Dive this turn** (Rosa's also for a Benched Dragapult ex, the turn's attachment paying the retreat); **among Dreepy and Drakloak the least Energy is promoted**; **Crispin waits for Flip the Script** unless the draw could take the last of a missing type (the user, 2026-12-07, seed 70102; not measured).
- **Fire and Psychic go only on a Pokemon with an attack asking for that type** (the user, 2026-12-07: no Fire on Munkidori; not measured).
- **Shielding the Bench** (the user, 2026-12-07; not measured): Budew is benched and retreated into until something can Phantom Dive this turn; a Benched Drakloak evolves into Tera Dragapult ex while the opponent can snipe; Boss's Orders puts a non-sniper in front of a sniping Active; a Drakloak uses Recon Directive before evolving into Dragapult ex.
- **Against Mega Rayquaza** (2026-12-07; 300 games, seeds 1000+, with the shielding changes above): 49.7% (51.3 first / 48.0 second). No Phantom Dive in 21% of games (those win 21%); a dive on our turn 3 wins 71%. Retreats discarded 218 Energy, 115 of them Fire or Psychic paid to retreat into Budew (`payRetreat` paid Psychic first). Setup (turn-3 probe, 300 games): 94 dove on turn 3; 80 began turn 3 with no Drakloak, 72 of them with a Dreepy in play; ~35 had a Drakloak and no Dragapult ex card; ~45 had Dragapult ex short of Fire or Psychic. Ultra Ball sat in hand on turn 2 next to an evolvable Dreepy (games 25, 157, 202): `canSpare` found no 2 cards in the discard order, and its search took Meowth ex, which then had no room, so the bot saved it. Three switches tried these (keep Fire/Psychic on retreats, Ultra Ball for the next stage, planned Phantom Dive counters); removed unmeasured. Also seen: Storm Emerald (300-500) Knocks Out Dragapult ex in one hit every turn; Phantom Dive puts all 6 counters on the Benched Mega Rayquaza ex, which only pays off when a second Dragapult ex can dive the turn after, and often none can.
- **Against Mega Lucario after its bot fixes (2026-12-08; 1000 games, seeds 1000+):** 50.3% (52.4 first / 48.2 second). No Phantom Dive in 174 games (3.4% won); a Benched Meowth ex gusted and Knocked Out in 27% of games (30.5% won, 57.7% otherwise). In the no-dive games Munkidori was Active on 149 turns but had a Psychic for Mind Bend on 44; on its idle turns the Psychic was in the deck 83 times of 117.
- **Stalling fixes (2026-12-08, paired 1000 games against Mega Lucario):** an exposed liability (Budew, Dunsparce) no longer retreats into a Pokemon that falls next turn too for as many Prizes (Budew into an Energy-less Dreepy, game 131), +0.1 ± 0.3 (`wantedSwap`, every deck); Budew never retreats into a Dragapult ex that can't Phantom Dive this turn (`earlyLead.holdsLock`), +0.5 ± 0.5, no-dive games 161 -> 150; a Psychic goes onto an Active Munkidori with Darkness unless a Dragapult ex with Fire needs it, +0.5 ± 0.4. Attach rules reserve their Energy whatever their `when`, so the Munkidori rule is `reserves: false` (reserved, it fell to 24%). Mega Excadrill not measured.

## Still open
- `splitEnergy` check (2026-12-25): Energy on a second Drakloak beside one a single Energy short of Phantom Dive (Mega Lucario game 17, turn 4, seed 1000).

About 60% of losses never use Phantom Dive: roughly half never reach Dragapult ex, the rest reach it without a Fire and a Psychic. Only 8 Energy are in the deck, so the next levers are Night Stretcher for Energy, Crispin timing and Munkidori's use of damage.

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
## Game-by-game fixes vs N Zoroark (2026-12-11): 47.7% → 53.3%

Small samples first: 30 of the 157 losses of a 300-game baseline (seed 1000, `dpz-base`) read turn by turn, each fix
checked on its game with `scripts/replay.mjs`, then a paired 300-game batch on the same seeds against the step before.

| Fix | Where | 300 games | Diff |
|---|---|---|---|
| Baseline | | 47.7 (50.0 first / 45.3 second) | |
| Energy for the key attack goes to the one fewest evolutions from it (Fire on the Benched Drakloak with Psychic, not the Active Dreepy with Psychic; game 0) | `plan.ts` `attackerEnergy` (shared) | 48.7 | +1.0 ± 0.6 |
| Psychic onto the Active Munkidori only while no Dragapult ex in play lacks one (was: unless one with Fire needs it, and always with 2 in hand; games 44, 46) | `dragapult.ts` `attach` | 50.0 | +1.3 ± 0.8 |
| No Boss's Orders for Energy denial when the Active's attack already takes a Prize (a winning Jet Headbutt passed up for a gust; game 12) | `situation.ts` `stallGust` (shared) | 50.3 | +0.3 ± 0.3 |
| A lone Active plays Night Stretcher for a Basic in the discard (bench-out with Budew in the discard; game 53) | `situation.ts` `trainerPriority` (shared) | 50.3 | 0.0 (correct play, kept) |
| No retreat ahead of Crispin that completes a Benched Dragapult ex; it retreats into it after (game 50: a turn-5 Phantom Dive) | `bot.ts` `planRetreat` (shared) | 51.0 | +0.7 ± 0.5 |
| Risky Ruins goes down before a Munkidori from the hand is benched (not with Budew in hand). The user: its counters on Munkidori are fuel, moved by Adrena-Brain so Phantom Dive Knocks Out 80-HP Benched Pokemon. 16 Munkidori in 300 games were benched with Ruins in hand; 115 of 369 benched took Ruins counters | `dragapult.ts` `uses` | 51.0 | 0.0 ± 0.5 (correct play, kept) |
| Of two searches wanted as much, the narrower first: Buddy-Buddy Poffin before Poké Pad, which is left for a Drakloak (games 17, 29: Pad took a Dreepy, and no Drakloak came on turn 4) | `situation.ts` `trainersToPlay`, `sequence.ts` `orderForNeed` (shared; `canFetch` moved to `canFetch.ts`) | 53.0 | +2.0 ± 1.7 (16 lost→won, 10 won→lost) |
| The user: against a deck with Munkidori, when the Active is Knocked Out and no more Benched Knock Outs are in reach, Phantom Dive's counters left over go on a Benched Pokemon already Knocked Out, leaving no damage for Adrena-Brain to move back (a 70-HP N's Zorua needs 7 counters, so Munkidori fuel decides Bench Knock Outs both ways) | `moves.ts` `counterPick` / `overloadPick` (shared) | 53.3 | +0.3 ± 0.3 (1 lost→won; rare, correct play, kept) |
| (Risky Ruins held while a Basic is in hand or a Supporter is still to play) | | 50.3 | −0.7 ± 2.1 / −0.7 ± 0.7 narrowed; **removed**. The user: Ruins damaging your own Munkidori is the point, it moves onto the Bench so Phantom Dive reaches 80-HP Pokemon |

Still seen in the 30 games, not fixed: Fezandipiti ex and Meowth ex benched (or Night Stretchered back) for draw when the
opponent is at 2-4 Prizes, then gusted for 2 (games 2, 6, 13, 17, 21, 37, 41); Phantom Dive counters go 6 on one Benched
Zoroark ex instead of N's Zekrom (130 HP, the Rampaging Thunder source) or setting up the next Prize (games 6, 12, 37, 50,
60), and 6 on one lets their Munkidori turn 30 of them into an exact 320 on Dragapult ex (game 37); Fire or Psychic
attached to the Active and then discarded to retreat into Budew (games 3, 61, 63).

## Game-by-game fixes vs Mega Lucario (2026-12-11): 49.3% → 51.0%

Small samples first: 30 of the 152 losses of a 300-game baseline (seed 1000, `dpl-base`, on top of the N Zoroark
fixes above) read turn by turn, each fix checked on its game with `scripts/replay.mjs`, then a paired 300-game batch on
the same seeds against the step before. Overall +1.7 ± 1.9 (18 lost→won, 13 won→lost).

| Fix | Where | 300 games | Diff |
|---|---|---|---|
| Baseline | | 49.3 (46.0 first / 52.7 second) | |
| The retreat into Budew isn't paid with a Fire or Psychic: not from the hand, nor from a Pokemon of the Dreepy line that survives next turn (one that falls anyway pays). The attachment that pays a retreat and `payRetreat` take other Energy first (game 28: Psychic attached to the Active Drakloak, then discarded for Budew; 41 such retreats in 300 games) | `moves.ts` `earlyLead` / `spareRetreat`, `bot.ts` (shared) | 49.0 | −0.3 ± 1.3 (correct play, kept; −1.0 before letting a doomed Drakloak pay, `dpl-f1` game 3) |
| A 2-Prize liability (Fezandipiti ex, Meowth ex) leaves the Active early when their next turn Knocks it Out, evolutions counted (Riolu into Mega Lucario ex): `threatNextTurn`. Not while Phantom Dive is in reach or Budew is in hand to bench first; of the rest, Budew, then the least invested (games 29, 33, 37: Knocked Out for 2 on turn 3) | `moves.ts` `wantedSwap` (shared) | 49.0 | 0.0 ± 0.8 (correct play, kept) |
| The turn's attachment waits for a draw Supporter when a Dragapult ex (or a Drakloak that can evolve, with one in hand or deck) is one Energy short and the deck holds it (game 0: Darkness on Munkidori before Lillie's drew the Fire) | `keyAttack.ts` `attachAfterDraw`, `bot.ts` (shared) | 48.7 | −0.3 ± 0.9 (correct play, kept) |
| Phantom Dive's 6 Bench counters count in attack outcomes (`outcome.ts`, best Prize subset), and `gustTarget` counts the turn's attachment from the hand (games 39, 42: Boss's Orders on a damaged Riolu for Jet Headbutt, then the Fire went on and Phantom Dive put its 200 on the Riolu; now Boss on Shaymin and the counters on Riolu, 2 Prizes) | `outcome.ts`, `situation.ts` (shared) | 49.3 | +0.7 ± 1.2 |
| Crispin counts as bringing the key attack for a Benched Dragapult ex the Active can retreat into (game 16: Munkidori with Darkness in front of a bare Dragapult ex played Lillie's) | `keyAttack.ts` `accelerationAttacks` (shared) | 51.0 | **+1.7 ± 0.7** (5 lost→won, 0 won→lost) |
| (Fezandipiti ex not benched for Flip the Script with a Lillie's or Judge in hand) | | 48.3 | −0.7 ± 0.8; **removed**: its 3 cards are played before Lillie's shuffles (game 55 drew the Fire for Drakloak) |

Still seen in the 30 games, not fixed: Meowth ex Knocked Out in ~30% of games (89 of 300) and Fezandipiti ex in ~15%,
nearly always benched for Last-Ditch Catch or Flip the Script and then gusted (Boss's Orders, Heave-Ho Catcher) for 2
(games 9, 21, 26, 30, 34, 39, 42, 47, 56). Whether the draw is worth the 2 Prizes is a value question (no Ultra Ball for
Meowth ex measured −2.0 in round 6), so it's left for a switch. Also: Ultra Ball for Meowth ex while a Dreepy waits for
its Drakloak (games 1, 47); a missed lethal with Boss's Orders + Jet Headbutt + Munkidori (game 50); Night Stretcher
for Fezandipiti ex over a Psychic (game 14).

## Game-by-game round, 2026-12-14 (vs Mega Excadrill and Mega Lucario)

Read 40 games of each (`dg-s0-exc`, `dg-s0-luc`, seed 20000: 42.5% and 60%) from the digest, fixed what the lost
games showed, each kept as a puzzle in `src/ai/puzzles/dragapult.json`. Verified on 300 paired games, seed 20000,
against commit 90a5f8c (`dg-base-*` → `dg-fix1-*`).

| Change | Where | Puzzle |
|---|---|---|
| A Pokemon the plan never evolves into (Dudunsparce ex) is a dead card: Ultra Ball gives it up before a spare Munkidori or Budew | `fodder.ts` `isDeadCard` (shared) | `dragapult-discard-dudunsparce-ex` |
| "One early Dragapult ex at most" kept: the last copy in hand on turns 1-3, not only once one is in the discard (Ultra Ball gave up the only Dragapult ex for two waiting Drakloak and kept Rosa's) | `strategy/dragapult.ts` `keep` | `dragapult-keep-dragapult-ex-early` |
| The stall gust (`gustToStall`) skips a Benched Pokemon that attacks after one attachment, as it is or evolved into a card they can still have (a bare Riolu: Mega Lucario ex, Aura Jab for one Energy) | `situation.ts` `stallGust` (shared) | `dragapult-boss-with-no-attack` |
| A reserved Energy (Darkness for Munkidori) leaves the hand once one of the Pokemon it is kept for holds its `upTo` (an Active Munkidori with Darkness held a second, a Colorless short of Mind Bend) | `bot.ts` `reservedInHand` (shared) | `dragapult-darkness-for-mind-bend` |

| | before | after | paired diff | flipped |
|---|---|---|---|---|
| vs Mega Excadrill | 44.0 | 45.0 | +1.0 ± 1.0 | 6 lost→won, 3 won→lost |
| vs Mega Lucario | 52.3 | 52.3 | 0.0 ± 1.5 | 10 / 10 |

Flat, kept (correct plays, every puzzle solved). "Ended the turn with an Energy still attachable" vs Excadrill: 52 → 28 per 100
games. Still seen, not fixed: the stall gust plays Boss's Orders in ~33 of 100 games vs Excadrill with no Prize
that turn (an owner rule; whether it pays is a value question for a switch); Darkness still held while no
Munkidori is in play and a bare Dragapult ex could use it for Jet Headbutt (`dg-s0-exc` game 16, turn 13).

### Round 2 (same day)

Read 40 more of each (`dg-s1-exc` 42.5%, `dg-s1-luc` 55%, seed 21000) and the 300 games of `dg-fix1` vs Excadrill.
Against Mega Excadrill, 41% of the lost games have no Phantom Dive at all (5% of the won ones), and 40 of those 67
never had a Dragapult ex in play: Fezandipiti ex's Cruel Arrow (100) Knocks Out each Drakloak (90 HP) the turn it
comes, so none lives to evolve (Drakloak Knocked Out on the Bench 0.8 times a game).

| Change | Where | Puzzle |
|---|---|---|
| While the opponent snipes the Bench, a search (Ultra Ball) that finds an evolution the main attacker's line can make this turn, which no card in hand makes, may give up what the plan keeps (Rosa's Encouragement) except its first entry: two Drakloak in one turn, so one lives | `moves.ts` `canSpare` / `evolvesLineNow` (shared) | `dragapult-two-drakloak-vs-sniper` |

Paired, 300 games, seed 20000: vs Mega Excadrill 45.0 → 45.7 (+0.7 ± 1.2; 8 lost→won, 6 won→lost); vs Mega Lucario
unchanged game for game (no sniper). Both rounds together vs Excadrill: 44.0 → 45.7 (+1.7 ± 1.6).

Switches for the owner (`strategy/dragapult.ts`, off = the plan as it was): `dgNoStallGust` (no Boss's Orders for Energy
denial at all) and `dgNoSniperGust` (no Boss's Orders on a big non-sniper behind Fezandipiti ex, the plain stall gust
stays). In 300 games vs Excadrill the stall gusts went 26 times on Mega Excadrill ex, which attacked the next turn 24
times, and 28 times on Genesect ex, retreated 16 times.

## Game-by-game round, 2026-12-22 (vs Mega Lucario and Mega Excadrill)

40 games of each (`dp-luc0` 57.5%, `dp-exc0` 50%, seed 40000), the lost ones read turn by turn. Each idea was priced with
`scripts/audit.mjs` on 100 more games of each, every changed play played out against the one it replaced.

| Change | Priced (points a game, both matchups) | Kept |
|---|---|---|
| The retreat waits for the Supporter that brings Phantom Dive this turn: Rosa's Encouragement for the Active or a Benched Dragapult ex, Crispin for a Benched Drakloak about to evolve (before: only Crispin, only a Dragapult ex already evolved). Not for a Crispin whose missing type is no longer in the deck. The last Benched Drakloak also evolves for Rosa's (`bot.ts` `accelerationFirst`, `keyAttack.ts` `keyEvolutionAllowed`) | +0.6 ± 0.4 | yes |
| A lone Active that falls next turn: Boss's Orders on a Pokemon that can't attack, whatever its retreat costs (`situation.ts` `lastStandGust`, every deck) | +0.1 ± 0.1 | yes (it only replaces a turn that loses the game) |
| Boss's Orders for 1 Prize on any Pokemon when the Active can't be Knocked Out | -1.3 ± 0.5 | no: the third time (n-zoroark.md -3.7, dragapult-vs-lucario-log.md -3.0) |
| At the opponent's last Prize, no Basic benched that would be the easiest Knock Out | -0.1 ± 0.1 | no |
| Fire or Psychic that completes a Dragapult ex or Drakloak before Darkness on Munkidori | 0.0 ± 0.3 | no |
| Night Stretcher doesn't take Fezandipiti ex with the opponent at 2 Prizes (it isn't benched then) | not priced: 1 game in 200 changed | no |

`dgNoStallGust` (no Boss's Orders for Energy denial) priced at -4.6 ± 2.2 vs Excadrill on 40 games and `dgNoSniperGust` at
-0.4 ± 0.3: the stall gust earns its card, though the digest flags it as a gust with no Prize. Both switches were removed
on 2026-12-23 and the gusts stay.

Paired, 300 games, seed 43000 (before → after):

| | plain | look-ahead on for both sides |
|---|---|---|
| vs Mega Lucario | 49.7 → 50.3, +0.7 ± 0.5 (2 lost→won, 0 won→lost) | 51.0 → 50.7, -0.3 ± 0.3 (0 lost→won, 1 won→lost) |
| vs Mega Excadrill | 50.7 → 51.0, +0.3 ± 0.3 (1 lost→won, 0 won→lost) | not run (stopped) |

Puzzles: `dragapult-rosa-before-retreat`, `dragapult-crispin-before-retreat`, `dragapult-last-stand-gust`.

## Game-by-game round, 2026-12-24 (its five worst matchups)

Dhelmise, Slowking, Starmie Froslass, Mega Lopunny and N Zoroark (Crustle left out at the owner's request). 40 games of each (seed
1000), the lost ones read, each idea behind its own switch and priced with `scripts/audit.mjs` on the same games, then the three best
together over 300 paired games of each. All without the look-ahead. "Priced" is points of win rate over the five matchups.

| Change | Priced | Kept |
|---|---|---|
| Adrena-Brain's counters aren't put where they are prevented: Hide 'n' Sneak (Poltchageist), the Bench under Battle Cage (`moves.ts` `counterTargets`, every deck with Munkidori) | +0.2 ± 0.1 (30 plays) | yes |
| The hand is played down against Resentful Refrain with Items, Stadiums, Pokemon ex and Judge too (`playsHandDown: 'anyCard'`) | +0.5 ± 0.3 (11 plays: Mega Lopunny +0.9 ± 0.7, Starmie Froslass +1.7 ± 1.3) | yes |
| Against Trifrost (110 to 3 Pokemon) no more Budew, Dunsparce or Munkidori benched once 2 Pokemon it Knocks Out are in play | Slowking +9.1 ± 4.3 on 40 games, but -0.3 ± 2.7 over 300 | no: the gain was luck of the first 40 games |
| A gust for damage counts on no second hit in front when the Pokemon retreats for free (Latias ex's Skyliner; `prizeMap.ts` `turnsToWin`) | -0.1 ± 0.2 (Slowking -0.6 ± 1.2) | no |
| `routeChoice` takes the Knock Out line's Prizes now when the attacker falls next turn | -0.3 ± 0.3 | no |
| No stall gust past a Darkness Active that Subjugating Chains (Pecharunt ex) brings straight back | N Zoroark -0.5 ± 0.5 (4 plays) | no |
| Crispin before the Energy that pays a retreat, also with no Drakloak in play, when it readies the Active Dragapult ex (N Zoroark game 1, turn 10) | -0.1 ± 0.1 (5 plays) | no |
| Fezandipiti ex as a secondary attacker against Dhelmise (Weakness, survives Vengeful Anchor) | Dhelmise +0.2 ± 0.5 (23 plays) | no: the second time (-0.3 vs Mega Lucario) |

300 paired games of each (seed 1000, before → after). The Trifrost rule was on too, but it acts against Slowking only; without it
nothing changes there, so the Slowking row is that rejected rule alone:

| vs | before → after | |
|---|---|---|
| Dhelmise | 25.0 → 26.0 | +1.0 ± 0.9 |
| Starmie Froslass | 48.7 → 48.3 | -0.3 ± 0.3 |
| Mega Lopunny | 56.0 → 56.7 | +0.7 ± 1.2 |
| N Zoroark | 46.0 → 46.0 | 0.0 ± 0.0 |
| Slowking (Trifrost rule, dropped) | 47.7 → 47.3 | -0.3 ± 2.7 |

Also fixed: the Slowking bot could answer Wondrous Patch's Energy question with a pick the engine rejects (`koPlan.ts` `patchStep`,
seed 1011, turn 9, reached with the Trifrost rule on).

## Misplay review, 2026-12-24

24 games read move by move (4 each vs Mega Lucario, N Zoroark, Alakazam Dudunsparce, Mega Excadrill, the mirror and Festival Lead;
seeds 52000 to 52003, commit c4fd4f0, no look-ahead). Every fix is a clear mistake, kept whatever the win rate says: the win rate was
not measured. The same 24 games were played again on the fixed build: the two `wastedCounters` flags left are false alarms (the attack
that Knocked Out came from cards drawn after the counters moved), the one `discardedThenSearched` isn't the Lillie's case, and the
other kinds are gone.

| Misplay (seed, turn) | Fix | Puzzle or check | Kept |
|---|---|---|---|
| A damaged Dragapult ex attacked and was Knocked Out with a fresh powered one on the Bench (Mega Lucario 52001 and 52003 turn 12, N Zoroark 52001 turn 10; all lost) | `freshCopy` in `bot.ts`, every deck whose key attacker retreats for 1 or less | `dragapult-fresh-copy-dives`, `wornAttacker` | yes |
| Budew retreated into a Munkidori that couldn't attack, and the Dragapult ex readied later in the turn couldn't come up (N Zoroark 52000 turn 9, mirror 52002 turn 7, Alakazam 52002 turn 9) | `planRetreat`: a swap into a Pokemon that can't attack waits until the turn's last move, every deck with a key attack | `dragapult-budew-waits-for-dragapult`, `retreatSpent` | yes |
| Adrena-Brain's counters on an Active the attack Knocks Out anyway (about 12 times in 24 games) | `adrenaPick`: to the Bench. Not against a deck with Munkidori, unless they add a Knock Out there (the owner's fuel rule) | `dragapult.test.ts`, `wastedCounters` | yes |
| Crispin took Darkness, not the Fire the Benched Dragapult ex lacked (Mega Lucario 52000 turn 9) | `accelerationScore` counts a Benched key attacker the Active can retreat into | `dragapult-crispin-fire-for-benched` | yes |
| Crispin's spare Energy where it does nothing: a second Fire on Dragapult ex (Festival Lead 52000 turn 9), a second Darkness on Munkidori (N Zoroark 52002 turn 11, Alakazam 52002 turn 7) | `koPlan.ts` `WASTE`: settles ties between Knock Out lines | `dragapult-crispin-no-second-fire`, `idleEnergy` (now also Energy a card brings from the deck) | yes |
| Fire or Psychic for a Colorless cost with a spare Darkness in hand (Mega Lucario and Mega Excadrill 52003 turn 6) | the same tie-break, `misplaces` lets a spare Darkness go | `dragapult-darkness-pays-colorless` | yes |
| A retreat paid with Psychic, two Darkness on Munkidori (Mega Excadrill 52000 turn 9) | `payRetreat` keeps only as many as the plan's rule asks for | `dragapult.test.ts` | yes |
| Lillie's Determination discarded to Ultra Ball for a Meowth ex that fetched another (N Zoroark, Alakazam, Mega Excadrill and mirror 52001, turn 2) | `planPicks` `drawsLater`, `handLostAnyway` | `dragapult-lillies-not-for-ultra-ball`, `discardedThenSearched` | yes |
| A search played for nothing ahead of an Item lock (N Zoroark 52001 and 52003 turn 2) | `searchForLater` | `dragapult-no-empty-poffin` | yes |
| Munkidori used Mind Bend with a Benched Dragapult ex ready to Phantom Dive (Mega Excadrill 52001, turns 6 and 8) | tried: a switch letting the ready secondary attacker retreat into it (`wantedSwap`) | changed none of 40 games (Mega Excadrill, Mega Lucario), so removed; built later the same day on the owner's rule, see below | no |

The owner, 2026-12-25: Phantom Dive is always better than Boss's Orders and Jet Headbutt, unless the gust takes the last Prize.

| Misplay (seed, turn) | Fix | Puzzle or check | Kept |
|---|---|---|---|
| Boss's Orders and Jet Headbutt with Crispin in hand for Phantom Dive (N Zoroark 52002, turns 5 and 7): "their one attacker line comes first" (`denies` in `koPlan.ts`) overruled it | `keyAttackOverGust` in `keyAttack.ts`: no Boss's Orders short of the last Prize while Crispin brings Phantom Dive | `dragapult-dive-over-gust-evolved`, `dragapult-dive-over-gust-zorua`, `dragapult.test.ts` | yes |
| Lillie's Determination and Jet Headbutt with Crispin in hand (same game, turn 9): Crispin didn't count without a Drakloak in play | `drawerLeft`: nothing evolves, so no Drakloak is given up | `dragapult-dive-over-lillies` | yes |
| Adrena-Brain's counters placed before Crispin, so not with Phantom Dive's 6 in mind | Crispin first (`bot.ts`): N's Zorua (70 HP) falls too, 2 Prizes on each of the three turns, not 1 | the same three puzzles | yes |

The owner's answers to the open list, 2026-12-25. Dudunsparce ex is for a 2-Prize Knock Out or when nothing better is available
(the "never" was written when few decks had the ex for Tenacious Tail). Checked on 300 games played on the old and the new build
(12 matchups, no look-ahead): 12 played differently, all Dragapult games, and the first changed turn of each was read. Win rate not
measured.

| Misplay (seed, turn) | Cause and fix | Puzzle or check | Kept |
|---|---|---|---|
| Dudunsparce ex although the plan said never (Mega Lucario and Mega Excadrill 52003, turn 6) | The Knock Out search tries every evolution in hand and never read that plan rule; only the ordinary evolution step did. Now `evolveLastResort`, and `lineWithLastResort` in `koPlan.ts` asks it: a line with it needs 2 Prizes and more than any other line, or, for 1 Prize, no other line, the draws used, Phantom Dive out of reach, and not the game lost with it. `lastResortHit` in `bot.ts`: also for a hit of 120 when nothing else attacks (once in the 300 games) | `dragapult-dive-over-dudunsparce-ex`, `dragapult-draw-before-dudunsparce-ex`, `dragapult.test.ts` | yes |
| Crispin, then not Night Stretcher for the Fire in the discard pile (Mega Excadrill 52002, turn 9) | `keyRecovery` counted a Benched Dragapult ex only with all its Energy on, not with the turn's attachment left. `keyReach` in `keyAttack.ts` does | `dragapult-crispin-then-stretcher` | yes |
| Recon Directive took Munkidori over Ultra Ball (N Zoroark 52000, turn 7) | `drawScore`: Ultra Ball first when its Dragapult ex dives this turn. Then two more gaps: Ultra Ball took a Drakloak instead (Mega Lopunny 3016, turn 11), or waited for spare cards until Lillie's shuffled it away (Mega Excadrill 3013, turn 8) | `dragapult-recon-ultra-ball`, `dragapult-ball-dive-over-drakloak`, `dragapult-ball-before-lillies` | yes |
| Lillie's Determination left unplayed (mirror 52002, turn 13) | An Energy on a Benched Dragapult ex made the board count as set up, and a set-up board doesn't shuffle away 5 cards or more, attack or not. It does now with no attack this turn and no evolution in hand for the board (`idleHand` in `situation.ts`, every deck) | `dragapult-lillies-dead-hand` | yes |

Seen and not fixed:

- Risky Ruins before its own Basics were benched (mirror 52002, turn 2; measured neutral before, F5 above).
- Judge shuffled away the Dragapult ex next turn needed (Alakazam 52001, turn 4).

Retracted: in that mirror turn the Fire on the Benched Dragapult ex was no mistake. The opponent had 4 Prizes left, not 1, and that
Fire won the game two turns later. Looking for the real thing in 240 games (six matchups, seed 6000) found it:

| Misplay (seed, turn) | Fix | Puzzle | Kept |
|---|---|---|---|
| Passed with an Active that falls for the opponent's last Prizes, and a Pokemon that survives one paid retreat away (mirror 6000, 6004, 6009, 6034 and 6039, N Zoroark 6030). All six still lost with the fix, five of them on the next turn by another Knock Out; 6009 lasted two turns more | `lastStand` in `bot.ts`, every deck: retreat into it, the turn's Energy pays if need be. After every other retreat rule, so only where the bot would pass | `dragapult-last-stand-retreats`, `dragapult-last-stand-energy-pays` | yes |

The owner, 2026-12-25: Mind Bend is sometimes better than Phantom Dive, to push back, stall or chip an attacker that Knocks Out
Dragapult ex easily (Mega Excadrill ex, Mega Rayquaza ex) when Phantom Dive doesn't Knock it Out. Against a Fezandipiti ex that
snipes the Bench, Boss's Orders on Mega Excadrill ex and Mind Bend buys time, but with Phantom Dive ready, dive into Fezandipiti ex.

| Misplay (seed, turn) | Fix | Puzzle or check | Kept |
|---|---|---|---|
| Mind Bend with a ready Dragapult ex benched and nothing to stall (Mega Rayquaza 8005 turn 8 and 8042 turn 11, N Zoroark 8013 turn 10): 3 of 240 games | `keyAttack.overSecondary`, `keyOverSecondary` in `moves.ts` | `dragapult-dive-over-mind-bend`, `dragapult.test.ts` | yes |

The Boss's Orders tactic was there already (`gustOffSniper`). In 60 games against Mega Excadrill and 60 against Mega Rayquaza the
bot held Boss's Orders for it on 4 turns: it played it on 3 and Crispin on the other.

Suspected and dropped: gusts that take no Prize (the owner's stall rule), a dead card burnt before a shuffle (harmless), a second
Darkness by hand on an Active Munkidori (kept on purpose, `shared-switches.md`).

## Misplays from a lost game vs Mega Garchomp Z, 2026-12-11 (seed 3177510966)

The owner's game. Fixed then, not measured: Crispin into Phantom Dive over Boss's Orders on a Gible (`energyForKnockOut`), Buddy-Buddy
Poffin kept from Ultra Ball while setting up, an Active Dreepy evolving as well as a Benched one (`tutorEvolution`), and
Fezandipiti ex benched on their last Prize when the Active falls anyway (`activeFalls`). Still open when written:

| Turn | Misplay | Why it matters |
|---|---|---|
| 6 | Two Boss's Orders in hand and never a gust on Gabite, with Mega Garchomp Z ex in the player's hand | Gabite is the only route to the deck's one attacker; target scoring doesn't count stopping an evolution line |
| 6, 8, 10 | Knocked Out Gible, Gible and Tatsugiri | Dragon Avenger does 30 for each Dragon Pokemon in the player's own discard pile, so each of those feeds it (needs a switch: effect on win rate unclear) |
| 12 | Buddy-Buddy Poffin played with nothing to find | Minor: a wasted card |

## Open, from the every-deck check after the Festival Lead review (2026-12-25)

Recon Directive took a Buddy-Buddy Poffin with a full Bench over a Boss's Orders and over a Risky Ruins with no Stadium in play (Mega
Lucario, check seed 1000, game 18, turn 7 and game 17, turn 6). Small: +5 ±6 and -2 ±8 for the other card on 64 playouts. Not built.

From the same check after the Hydrapple Meganium review: Unfair Stamp, no longer paid to Ultra Ball, is played after Meowth ex and shuffles away
the Lillie's Determination it just fetched (game 1, turn 4). Better than before all the same (+17 ± 7 in 96 playouts). Not built.

## The self-taught pilot (2026-12-31)

A net trained on self-play looks for better lines than this plan's and overrules it where one is worth clearly more. It is the
deck's live bot since 2027-01-01; self-play plays this plan alone unless `selfTaughtPilot` is on. How it works, the results and what was tried on the way, kept or not, are in [pilot.md](pilot.md).
