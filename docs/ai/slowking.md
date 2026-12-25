# Slowking: bot assumptions

From the bootstrap Q&A (2026-12-09). The deck list is `src/opponents/decks/Slowking.txt`. The plan is
`src/ai/strategy/slowking.ts`. **Status**: ✅ in the plan, ⚠️ partly, ❌ needs new bot code. Measured vs Dragapult: see "Tuning vs Dragapult" below.

## Core loop
| # | Assumption | Status |
|---|---|---|
| 1 | Slowking is the main attacker: each turn a chosen Pokémon goes on top of the deck and Seek Inspiration copies it. Mega Kangaskhan ex is secondary. | ✅ attackers |
| 2 | Go first. | ✅ goFirst |
| 3 | Board: Kangaskhan Active, 2 Slowking lines, Latias ex. The 3rd Slowking takes a flex spot by default. | ✅ board, setupActive |
| 4 | Kangaskhan uses Run Errand, then retreats (free with Skyliner) once a Slowking can Seek Inspiration with a stacked target. A Benched Slowking can't retreat for free (Stage 1), so Kangaskhan doesn't come back in to attack. | ✅ `drawer`, `drawerLeaves` and `blindSeekUp`: only for a Seek with a target on top or a stack this turn |
| 5 | Copy targets: Kyurem (Trifrost 110 ×3), Metagross (Metallic Hammer 300), Zeraora (Thunder Raid 210 to a Benched ex), Annihilape SSP (Destined Fight: both Actives Knocked Out). They are never put into play. | ✅ Kyurem and Zeraora are `benchOnly: NEVER`; `src/ai/seek.ts` picks the target (most Prizes, then the order below) |
| 6 | Stacking: Academy at Night first (find the target with Poké Pad, Ultra Ball or Night Stretcher, then put it on top). Ciphermaniac's only when the target can't reach the hand, or there's no Stadium. | ✅ `stackMove` in `seek.ts`, as the last move before the attack (Ciphermaniac's is `never` in the plan; `seek.ts` plays it) |
| 6b | Academy at Night stays in hand until the turn it stacks, so the opponent's Stadium can't bump it first. Exception (owner, 2026-12-09): it is still played to replace the opponent's Stadium. Always holding it measured −7.0 ±2.6 vs Dragapult (Risky Ruins stays in play), the exception −2.0 ±2.2 (no clear change). | ✅ `uses: never` unless `stadiumOwner: opponent`; `seek.ts` plays it for the stack |
| 7 | Ciphermaniac's second card (drawn next turn): whatever the board is missing (Energy, Slowking or Slowpoke, Academy, a Supporter). | ⚠️ a fixed order: Academy, Slowking, Psychic Energy, Lillie's (`missing` in `seek.ts`) |
| 8 | Ciphermaniac's is never a Run Errand tutor. | ⚠️ `uses: only` with Slowking Active. The general `comboComing` (moves.ts) still makes a draw Ability wait for Ciphermaniac's and use it after |
| 9 | Seek Inspiration blind (nothing stacked) never brings a Slowking up from the Bench (owner, 2026-12-25). One already stuck in the Active Spot still attacks with it, but not into a top card known to be useless. | ✅ `blindSeekUp` in `seek.ts`, for every way up: free retreat, `drawerLeaves`, `hideDamaged`, Surfer. Exception (owner, same day): Surfer with Academy at Night at hand, whose draw can still find the target, only when desperate: they would win on the board otherwise (`idleSurfer`) |

## Turn order (stacking turns)
1. Draw: Lillie's, Surfer, Run Errand, Flip the Script.
2. Shuffle or search: Poké Pad, Ultra Ball, Secret Box, Sacred Ash, Telepathic Energy, Meowth ex, Night Stretcher.
3. Stack: Academy at Night or Ciphermaniac's.
4. Things that don't touch the deck: Wondrous Patch, Energy from hand, Powerglass, Switch.
5. Seek Inspiration.

Nothing draws or shuffles after the stack. One Supporter per turn: when the Knock Out needs Ciphermaniac's, don't play Lillie's that turn (decide the turn's Supporter before drawing).
⚠️ The stack comes after the rest of the turn's moves, and once the known top card is a copy target the bot attacks at once (`seekStacked`). Step 4 comes before the stack, which does the same thing because the stack doesn't draw. Lillie's and Surfer are held when only Ciphermaniac's can stack (`heldForStack`).

## Target choice
- With several Knock Outs, save Metagross: Kyurem or Zeraora first when they take the same Prizes. ✅
- Zeraora: only when Thunder Raid Knocks Out a Benched ex, best one that wins or takes 2+ Prizes. ✅ (only when it takes Prizes)
- Destined Fight: on any ex that Metagross can't Knock Out (more than 300 HP left), or when Metagross is Prized and nothing else Knocks it Out. Never when the Prize for Slowking wins the game for the opponent. ✅ (Metagross goes first on a Prize tie)
- Trifrost targets: Knock Outs first, then Pokémon brought within reach of next turn's attack (110, or 210 by Zeraora on a Benched ex). On a tie, the opponent's important pieces (Drakloak in Dragapult, Riolu in Mega Lucario). ✅ `copyTargetPicks` in `seek.ts`: Knock Outs by Prizes, then the opponent's attacker lines (main first, nearest stage first), then live Abilities, then least HP left
- Thunder Raid on a tie: Pokémon whose Abilities still work before dead ones (Fezandipiti > Latias > Clefairy > Meowth). ✅ read from the card text: used each turn > lasting effect on its side > lasting effect on ours > used only when played, or none

## Pokémon
- Flex Bench spots: Lillie's Clefairy ex only once Dragapult ex is Active (owner: it finishes Dragapult ex; benched from the Drakloak on it gave up more Prizes than it took). Ultra Ball finds it once a Drakloak or Dragapult ex is in play. Fezandipiti ex only on a turn Flip the Script works. Meowth ex only when the Knock Out needs a Supporter that isn't in hand. ✅ benchOnly (Meowth approximated as "no Ciphermaniac's or Surfer in hand")
- Starting Active: Kangaskhan. Otherwise not asked. ⚠️

## Energy and Tools
- Telepathic Psychic Energy first, on a Psychic Pokémon (it fetches 2 Basic Psychic Pokémon). Then Basic Psychic. Wondrous Patch brings Basic Psychic back. ✅ attach
- Boomerang Energy on the Slowking that copies Trifrost or Thunder Raid. ⚠️ on the Active Slowking
- Powerglass on the Active Slowking. ✅ attach

## Trainers
- Lillie's Determination early (8 cards at 6 Prizes). Secret Box on turns 1–2 finds it. ✅ uses, search
- Surfer when Slowking has to come in from the Bench. Otherwise Lillie's. ✅ `surferSlot` in `seek.ts`: Surfer when a Benched Slowking can then stack without a Supporter (what Surfer draws isn't counted), and Lillie's is held for it. Not seen yet in 40 smoke games (1 copy)
- Night Stretcher for copy targets, Sacred Ash for the Slowking line. Exception (owner, 2026-12-25): the Basic Psychic Energy when it is the one Energy a Slowking is missing to Seek this turn or next. ✅ `recover`, `seekEnergyBack` in `seek.ts`, Sacred Ash `uses`
- Ultra Ball and Secret Box never discard Slowking or Slowpoke. Copy targets and Basic Psychic Energy may go. ✅ keep, discard
- Secret Box: whenever it finds 2+ pieces this turn's plan needs. ⚠️ only for the stack (`boxRoute` in `seek.ts`): Academy, Poké Pad or Ultra Ball (Night Stretcher for a target in the discard pile), and Ciphermaniac's while the Supporter is unused. Never when the target is in hand (its discards could take it). While Slowking stacks, discards (Secret Box, Ultra Ball) keep Academy, Poké Pad, Ultra Ball, Night Stretcher, Ciphermaniac's and copy targets in hand (`keptForStack`). Otherwise the plan's Lillie's rule on turns 1–2

## Tuning vs Dragapult
Target 50% (the list wins about 60% between comparable human players). 300 paired games on the same seeds (seed 1000); each row is compared with the row above. Baseline 26.0%, 43.0% after the first 2026-12-09 session (+18.0 ±3.1 against its 25.0% start, `.tune/slk-base` vs `.tune/slk-f26`), 47.0% after part 2 (`slk-g16`), 51.3% after part 3 (`slk-h15`), 54.0% after part 4 (`slk-i4`; 50.0% on 500 fresh seeds), 56.3% after part 5 (`slk-j11`; 52.0% on 500 fresh seeds), now **57.0%** (`slk-k8`, see part 6; 51.8% on 500 fresh seeds).

| Change | Win | Paired diff | Read from |
|---|---|---|---|
| Energy is attached before a hand shuffle; Ultra Ball is played when this turn's attach lets Seek Inspiration attack | 26.7% | +0.7 ±1.7 | games 4, 6 |
| Academy at Night held until it stacks, or to replace the opponent's Stadium (rule 6b) | 24.7% | −2.0 ±2.2 | owner |
| A drawer that survives the next hit retreats only into a Pokémon that survives it too | 25.7% | +1.0 ±0.6 | game 10 |
| An Energy wasted on a doomed Active goes to a Benched attacker, shuffle or not | 25.0% | −0.7 ±0.5 | game 14 |

All kept (none measured clearly worse). Losses read so far: games 1, 4, 6–11, 13, 14; mostly Energy droughts, bad openings and Phantom Dive's Bench damage.

### Session 2026-12-09 (owner's guidance: Trifrost by turn 2–3, Kangaskhan maximised for draws)
The owner's game plan vs Dragapult: Trifrost early, Thunder Raid the Benched Fezandipiti ex or Meowth ex, then finish Dragapult ex with Lillie's Clefairy ex loaded by Wondrous Patch and the attachment (Fairy Zone makes it Weak; Metagross also Knocks it Out then).

`slk-f1` to `slk-f13`: 25.0% → 40.7% (+15.7 ±3.1). Each step was screened at 300 paired games and kept unless worse:
- Kangaskhan: Run Errand despite the threat (`drawerDespiteThreat`); promoted first while Latias ex is in play; the turn-1 retreat into the drawer whenever it is free; one Kangaskhan in play (108 of 144 Kangaskhan Knock Outs came after a Boss's Orders); Ultra Ball fetches Kangaskhan, then Latias ex.
- A drawer retreats into an open slot only when the Active is doomed or the slot survives and retreats for free; an Active Slowpoke isn't evolved into a Slowking stuck there with the drawer in hand (`stuckIfEvolved`).
- The known top card (Academy at Night, Ciphermaniac's) is tracked across turns (`PlayerState.stacked`); a stacked target is used before anything draws (`seekStacked`, `stackGuard`).
- Ciphermaniac's sets up next turn's Seek when this turn can't attack: the missing Energy on top, the target under it (`setupPlan`).
- A stacked Seek that takes more Prizes than the Knock Out line goes first (a Trifrost over a Tackle on Budew: `stackOverLine`); Surfer gets a stuck Active Slowking out into Kangaskhan (`surferUnstick`).
- The attach rules: Telepathic, then Boomerang on the Active Slowking, then Psychic, onto Slowking before Slowpoke; Wondrous Patch follows them.

| Change | Win | Paired diff | Read from |
|---|---|---|---|
| (from `slk-f13`) Lillie's Clefairy ex loaded first once Dragapult ex is in play | 38.7% | −2.0 ±1.4 (worse at 200) | owner; changed to the next row |
| Clefairy loaded after the Slowking that attacks | 40.0% | −0.7 ±0.5 | owner |
| Lillie's is held for any stack this turn (it shuffled Academy at Night and the target away) | 41.3% | +1.3 ±1.3 | game 50 |
| Metagross saved for 2+ Prizes or the last ones | 40.3% | −1.0 ±0.9 | owner; reverted (no Trifrost was there in game 104) |
| A drawer pivot counts a Slowpoke as the Slowking it evolves into (in hand or one Poké Pad away) | 42.0% | +0.7 ±0.5 | game 6 |
| Surfer from a stuck Active Slowking into a Benched one readied first by Wondrous Patch and the attachment | 42.3% | +0.3 ±0.3 | game 20 |
| The Knock Out search benches several Basics for Full Moon Rondo (`benchForKnockOut.upTo`) | 43.0% | +0.7 ±0.5 | game 40 (280 → 320 on Dragapult ex) |
| The Knock Out search plays Wondrous Patch (`patchStep`) | 44.0% | +1.0 ±0.6 | owner |
| A search finds Clefairy once a Drakloak or Dragapult ex is in play | 44.0% | 0.0 ±0.9 | idle-turn count |
| Clefairy as a board piece from the Drakloak on | 43.3% | −0.7 ±0.9 | replaced two rows down |
| A wasted Energy goes to the Benched main attacker before a secondary one (it went onto Kangaskhan) | 43.3% | 0.0 ±0.0 | game 31 |
| Clefairy stays in hand until Dragapult ex is Active (Clefairy Knock Outs 95 → 31), and is benched for the Knock Out | 43.0% | −0.3 ±2.1 | Prize count |
| One Latias ex in play | 41.0% | −3.5 ±1.5 at 200 | reverted: the second is the backup |

Where it stands (`slk-f26`): the opponent's Prizes come from Slowking (282 Knock Outs in 300 games), Slowpoke (171), Kangaskhan (134, 3 Prizes each) and Latias ex (131). Dragapult ex is Knocked Out 43 times in 300 games. Basic Psychic Energy is scarce in the discard pile (Telepathic is Special), so Wondrous Patch often has nothing to attach.

### Session 2026-12-09, part 2 (goal 55%; owner: Powerglass and Boomerang give the second Seek in a row; Energy is precious, none on Kangaskhan)
`slk-g0` 43.0% → `slk-g16` **47.0%**. Steps `g1`–`g9` (43.0% → 45.7%), each screened at 300 paired games and kept unless worse:
- A Prize tie also goes to the stacked Seek over the Knock Out line, from an Active Slowpoke that evolves first (`stackOverLine`).
- Powerglass goes on the Active Slowking just before a stacked Seek (`glassFirst`), so a Basic Psychic comes back after Trifrost or Thunder Raid.
- Boomerang Energy before Psychic for the Seek (`quietEnergy`, game 53); Boomerang onto the Active Slowking once Telepathic has nothing to fetch (`telepathicIdle`); Telepathic onto Latias ex or Clefairy while it still fetches Slowpoke.
- Powerglass and Boomerang Energy are discarded last (`keep`: 44 Powerglass discards in 300 games).
- A Switch from a Slowking that can't Seek or pay its retreat goes into Kangaskhan (`switchUnstick`).
- A drawer leaves only when the next turn's threat matters, counting the opponent's Benched Pokémon as what they may evolve into (`threatNextTurn`), and stays when Phantom Dive's counters would finish it on the Bench anyway.

| Change | Win | Paired diff | Read from |
|---|---|---|---|
| (from `slk-g9`) No Energy for Super Psy Bolt onto an Active Slowking whose stacked Seek beats it (`stackBeatsAttach`); wasted attachments 72 → 35 | 46.7% | +1.0 ±0.6 | game 14 |
| No Energy from the hand onto Kangaskhan (`noEnergy`; 0 attachments in 300 games, from about 80) | 47.0% | +0.3 ±0.9 | owner |
| A stranded opening Zeraora or Kyurem pays its retreat into Kangaskhan with the turn's Energy | 46.7% | −0.3 ±0.3 | game 158; reverted (Energy is precious; used in 3 games) |
| No Kangaskhan at all | 20.7% | −23 | my misreading of the owner; reverted |
| `drawerDespiteThreat: false` / Powerglass alone in `keep` | 45.0% / 45.0% | −0.7 / −0.7 | reverted |

Copy targets reach the board only as the opening Active (Zeraora or Kyurem as the only Basic): the bot never benches one (part 3: except behind a doomed lone Active). Limits left after part 2: Crushing Hammer ×4 against a 2-Energy Seek, the follow-up Seek after Trifrost (about 38% of the time), Kangaskhan as 25% of the opponent's Prizes (Boss's Orders after a Dive on the Active), Budew's Item lock.

### Session 2026-12-09, part 3 (goal 55%)
What decides the game: the first Seek by our turn 3 wins about 70% (160 of 300 games), on turn 4 37%, on turn 5 22%, later 4%. Our turn 3 starting with a Slowking with no Energy wins 46% (78 games), with 1 Energy 63%; most of the no-Energy ones lost it to Crushing Hammer or a Knock Out. Kangaskhan gives up the last Prizes in 75 of 157 losses (the usual losing order: Slowking, Latias ex, Kangaskhan: 6 Prizes in 3 Knock Outs). Seek whiffs are rare (about 80 of 620).

`slk-g16` 47.0% → `slk-h15` **51.3%** (300 paired games each, seed 1000; every row read in the games it changed):

| Change | Win | Paired diff | Read from |
|---|---|---|---|
| The turn's only Lillie's is kept through Ultra Ball and Secret Box on turns 1–3 while no Supporter is played (early Lillie's discards 18 → 3; the general "Lillie's while setting up" rule re-added, which naming Lillie's had replaced) | 47.0% | 0.0 ±0.5 | games 53, 59, 149 |
| Ultra Ball takes a Slowpoke before Latias ex with no Slowking line and no Telepathic anywhere | 47.7% | +0.7 ±0.5 | game 154 |
| Telepathic Psychic Energy kept (Special: Wondrous Patch and Powerglass never bring it back; 56 → 11 discarded) | 49.0% | +1.3 ±1.3 | game 60 |
| A lone Active the opponent Knocks Out next turn gets any Basic from the hand (`benchWhenAlone`: copy targets, Fezandipiti ex, Meowth ex; 8 of 14 bench-out losses had one; since 2026-12-11 every lone Active does, doomed or not, for every deck) | 49.0% | 0.0 ±0.0 | games 7, 91, 176 |
| An Active Slowking that can already Seek into a stack gets Boomerang, or the Energy goes to the Bench (`seekAttach`); the Energy the Seek still waits for is kept through discards (`keptForStack`) | 49.0% | 0.0 ±0.5 | game 6 (lost one Seek from the game, now wins) |
| Meowth ex only with no Supporter in hand and none played (its Supporter went unplayed in 17 of 45 uses) | 50.0% | +1.0 ±0.6 | game 95 |
| The last Energy in hand is kept ahead of Powerglass until the turn's attachment (the plan's `keep` now outranks the general last-Energy rule) | 50.3% | +0.3 ±0.7 | game 250 |
| Ciphermaniac's setup doesn't count a Telepathic in hand as next turn's Energy (its search shuffles the stack away; stacks used 120 → 125) | 50.7% | +0.3 ±0.3 | game 132 |
| Secret Box played and kept on turns 1–2 with no Supporter in hand (it finds Lillie's) | 51.3% | +0.7 ±0.7 | games 15, 17 |
| Tried: no Kangaskhan benched once its 3 Prizes win the game for them | 48.3% | −0.7 ±0.5 | reverted |
| Tried: no Psychic Energy discard preference | 49.0% | 0.0 ±0.7 | reverted (the discarded Psychic feeds Wondrous Patch: 315 reattachments in 300 games) |
| Tried: the drawer steps aside only into a 1-Prize Pokemon (not Latias ex) | 49.7% | −0.3 ±1.0 | reverted |
| Tried: our Stadium played before benching under their Risky Ruins (126 Ruins hits in 83 turns came before our own Academy at Night) | 49.7% | −1.7 ±0.9; −0.2 ±0.4 on 500 fresh seeds | reverted: the games changed only later, through the opponent's replies |

Fresh seeds (500 games, seed 5000): `slk-g16s` 44.6% → `slk-h15s` 48.2%, +3.6 ±1.4 paired, so the part 3 gain is not an artifact of the seed-1000 set; that set reads about 3 points high for this deck. Going second is the weak half: 39.6% against 56.8% going first.

Limits left: Crushing Hammer ×4 and Phantom Dive Knock Outs on the first charged Slowking; Budew's Item lock on turns 2–4; Kangaskhan and Latias ex as 5 of the opponent's 6 Prizes.

### Session 2026-12-09, part 4 (goal 55%)
Every change is now checked twice: 300 paired games on the tuning seeds (seed 1000), then 500 paired games on fresh seeds (seed 5000, `-s` labels), since the tuning set reads about 3 points high for this deck. What the games say: the first Seek on our turn 2 wins 76%, turn 3 65%, turn 4 45%, never 9% (35 games). Turn 3 without a Seek is mostly no Energy on the Slowking (Crushing Hammer: 28 of 58 had attached on both turns) or no Slowking to evolve. Losses end on Prizes 139 of 146 times; Latias ex and Kangaskhan are 5 of the 6.

`slk-h15` 51.3% (fresh 48.2%) → `slk-i4` **54.0%** (fresh **50.0%**):

| Change | Win | Paired diff | Fresh seeds | Read from |
|---|---|---|---|---|
| Opening Active: Kangaskhan, Latias ex, Slowpoke, then Fezandipiti ex / Lillie's Clefairy ex / Meowth ex, a copy target only as the only Basic (it went by HP, so Kyurem started ahead of a Slowpoke: Kyurem starts won 29%; copy-target starts 81 → 31) | 53.0% | +1.7 ±1.4 | +1.0 ±0.9 | opening table |
| Ciphermaniac's setup with a Slowpoke and no Slowking anywhere: a Slowking from the deck on top, the copy target under it, unless Lillie's is in hand (with Lillie's in hand it lost 3 of 23 games) | 54.0% | +1.0 ±0.7 | +0.8 ±0.7 | game 0 |
| Tried: Slowpoke ahead of Latias ex as the opening Active | 53.0% | 0.0 ±0.5 | | same games |
| Tried: Lillie's over any Ciphermaniac's setup at 5+ Prizes | 54.7% | +0.7 ±1.4 | +0.6 ±1.0 | reverted: within noise, and against the tested "Ciphermaniac's, not Lillie's" stack |
| Tried: Ciphermaniac's with nothing to stack (Item lock) tutors the board's missing card over a copy target | 54.3% | −0.3 ±1.2 | −1.2 ±0.9 | reverted (game 243) |
| Tried: Latias ex on the Bench only with Kangaskhan in play or in hand (Telepathic took it beside a Slowpoke 45 times with none around) | 50.3% | −3.7 ±1.8 | −3.6 ±1.2 | reverted: its free retreat (Slowpoke, an opening copy target) is worth its 2 Prizes before Kangaskhan comes |

### Session 2026-12-09, part 5 (goal 60%, the owner's real-play figure)
Read game by game (seeds 7000 and 8000, 40 games each), then scanned all 300 games of the tuning set for turns that end
idle. What the scans found at the start (`slk-j0`): 76 of 99 turns that ended with Ciphermaniac's the only Supporter in
hand, unplayed and with no attack, were in lost games; 30 of 36 such turns holding Surfer; 71 of 91 turns that ended
with an Energy in hand and no attachment.

`slk-j0` 54.0% (fresh `slk-j0s` 50.0%) → `slk-j11` **56.3%** (fresh `slk-j11s` **52.0%**): +2.3 ±1.9 and +2.0 ±1.3
paired, 20 games won that were lost and 13 the other way on the tuning set.

| Change | Win | Paired diff | Read from |
|---|---|---|---|
| Idle Ciphermaniac's (`idleCipher`): no other Supporter this turn, no Seek, no stack or setup to make: an Energy (none in hand), then the Slowking line's missing piece (Slowpoke with none in play, else Slowking), then Lillie's go on top | 55.3% | +1.3 ±1.6; fresh +0.8 ±1.2 | games 17, 28 of seed 7000 |
| Idle Surfer (`idleSurfer`): no attack, 4 cards or fewer in hand: into Kangaskhan while Run Errand is unused, else a Pokemon that attacks, else the fewest Prizes | 56.0% | +0.7 ±0.7 | scan |
| Secret Box on turns 1-2 with no Lillie's in hand (was: no Supporter at all; Ciphermaniac's and Surfer held it) | 55.7% | −0.3 ±0.7 | game 28 of seed 7000 |
| Idle Ciphermaniac's: Slowpoke first when none is in play, even with a Slowking in hand | 55.7% | 0.0 ±0.0 | game 1 of seed 8001 |
| Seek Inspiration's blind value is read from the deck only, not the Prizes (a player who searched knows them): Super Psy Bolt over a Seek with every copy target prized or discarded | 55.3% | −0.3 ±0.3 | game 21 of seed 7000 (four blind whiffs) |
| A Ciphermaniac's setup isn't blocked by a known target on top that can't be Seeked this turn (it is only drawn next turn) | 55.7% | +0.3 ±0.3 | game 201 |
| A doomed Active's Energy goes to a Benched Slowpoke when no Benched Slowking takes it (`unwasted` counts pre-evolutions of attackers, most HP left first) | 56.0% | +0.3 ±0.3 | game 79 |
| Idle Ciphermaniac's with 2 cards or fewer left in hand: Lillie's on top first | 56.3% | +0.3 ±0.3; fresh +0.4 ±0.4 | scan |
| Tried: `drawerPays` (a stranded opener pays its retreat into Kangaskhan) | 55.3% | −0.7 ±0.9; fresh 0.0 ±0.6 | reverted again (game 158; part 2 reverted it too) |
| Tried: Psychic Energy discarded first only with a Wondrous Patch in hand | 55.3% | −0.7 ±0.5 | reverted |
| Tried: on a Trifrost Knock Out tie, an Active Budew (Item lock) before the Dragapult line | 53.0% | −3.0 ±1.2 | reverted: the owner's Drakloak-first tie-break is worth more than lifting the lock |

What the losses look like now: going second 52.7%, first 59.3%. The first Seek by our turn 3 still decides most games
(about 70% wins, 25% from turn 5). When it misses turn 3, it is mostly a Slowking one Energy short (Crushing Hammer,
Budew's Item lock, an Energy drought) rather than a misplay; 6 losses had a ready Slowking stuck on the Bench behind an
Item-locked Active. The opponent's Prizes still come mostly from Benched ex: Latias ex Knocked Out on the Bench 100
times and Kangaskhan 76 times in 300 games (Phantom Dive's counters), against 11 and 26 in the Active Spot.

### Session 2026-12-09, part 6 (going second)
Going second won 52.7% against 59.3% going first. Read our first two turns of the 150 going-second games of the
tuning set (`slk-j12`, then `slk-k1`), losses first.

What decides them is Energy, not misplays. At the start of our second turn the best Slowpoke has no Energy in 88 of
150 games, though our first turn ended with Energy on a Slowpoke in 119: Crushing Hammer (4 in the list) took it. Those
88 won 42%, against 78% with the Energy still there. Our second turn is under Budew's Item lock in 69 of 150 (45% wins,
64% without). Attacking on our second turn won 77%, not attacking 46%.

`slk-j12` 56.3% (fresh `slk-j11s` 52.0%) → `slk-k8` **57.0%** (fresh 51.8%): +0.7 on the tuning set, −0.2 ±0.5 fresh.
Only a few games change; the fixes are kept as the correct plays.

| Change | Win | Paired diff | Read from |
|---|---|---|---|
| Telepathic onto Latias ex (no Slowpoke in play) without the 1-Energy cap: Wondrous Patch had already put a Psychic on it, and both Telepathic stayed in hand all turn | 56.7% | +0.3 ±0.3 | game 287 |
| `errandBall`: Ultra Ball for Kangaskhan, whatever it discards, when none is in play, the Active retreats into it for free, Run Errand is unused, no attack and no known top card (the kept Powerglass, Boomerang and Telepathic had blocked it) | 57.0% | +0.3 ±0.3 | game 85 |
| An idle Ciphermaniac's takes 2 cards even with no wanted card or copy target left in the deck (it took 1, an illegal answer, in seed 1064 of an experiment) | 57.0% | 0.0 | crash |
| Tried: Ultra Ball for Slowking over Kangaskhan when a Slowpoke already has Seek Inspiration's Energy (`kingBall`) | 56.0% | −0.7 ±0.5 | reverted: game 292's blind Seek missed where Kangaskhan's Run Errand led to a stacked one; restricted to Kangaskhan in play it never fired |
| Tried: a lone Active: Poké Pad takes a Slowpoke for the Bench first, idle Ciphermaniac's stacks one | 57.3% | +0.3 ±0.3; fresh −0.6 ±0.4 | reverted: game 66 of the fresh set took a Slowpoke over the Slowking with Ultra Ball about to bench Kangaskhan; the idle half never fired |
| Tried: basic Psychic before Telepathic once 2 Slowpokes are in play (Wondrous Patch brings a hammered basic back, never a Telepathic) | 53.3% | −3.7 ±1.7 | reverted: the owner's Telepathic first stands |

## Session 2026-12-18 (vs the baseline AIs: Mega Lucario, Mega Excadrill)
Read 40 games against each baseline AI (seed 7000), then 300 paired games on seed 1000: `slk-luc-base` 39.7% → `slk-luc-a` **40.7%**
(+1.0 ±0.6, 3 games lost → won), `slk-exc-base` 29.3% → `slk-exc-a` **29.3%** (0.0 ±0.5). Kept as correct plays; each
is a puzzle in `src/ai/puzzles/slowking.json`.

| Change | Read from |
|---|---|
| `kingNow`: Poké Pad (else Ultra Ball) for a Slowking when it turns a charged Slowpoke (Active, or Benched behind a free retreat) into a Seek into a stack this turn, before Ciphermaniac's sets up next turn instead | game 9 of `slk-exc0` (puzzle `slk-ball-for-king`) |
| A Telepathic that still fetches Slowpokes is kept ahead of Powerglass and Boomerang (Ultra Ball threw it away on turn 1 with Metagross) | game 4 of `slk-luc0` (`slk-telepathic-before-ball`) |
| Before a stacked Seek, the turn's Psychic (then Boomerang) Energy goes onto a Benched Slowking or Slowpoke short of 2 Energy (`benchLineAttach`); the attack used to come first | game 21 of `slk-exc0` (`slk-bench-energy-before-seek`) |

What the 300 games say:
- **Speed is not the gap vs Excadrill.** The first Seek came on our turn 2 in 145 of 300 games, and those still won only
  41% (turn 3: 27%). Seek whiffs are rare: 86 blind whiffs against 448 stacked Seeks (Kyurem 273, Annihilape 82,
  Metagross 69, Zeraora 24).
- **Mega Kangaskhan ex is most of the opponent's Prizes.** It was Knocked Out in 281 of 300 games vs Mega Excadrill (199
  from the Bench, after a gust; Maximum Drilling does 330 to its 300 HP) and 280 vs Mega Lucario (207 from the Bench):
  about 3 of the opponent's 6 Prizes per game.
- **The owner's Kangaskhan rule (2026-12-18): at most 2 a game, always searched while none is in play.** The cap is
  `setUpAtMost` (with a new general condition `{ noMoreOf: card }` for the search rule). It changed no game: no game had put
  down a third. "Always searched" is a `prefer` + `first` use rule: Ultra Ball goes first while no Kangaskhan is in
  play or in hand and one is in the deck. Before, it sat in hand on 54 such turns in 300 games vs Excadrill (game 17,
  turn 2: Secret Box went first and discarded it). Paired on seed 1000 against the step before: vs Mega Excadrill
  `slk-exc-b` 29.3% (0.0 ±1.5), vs Mega Lucario `slk-luc-b` **36.0% (−4.7 ±1.9, 23 won → lost, 9 lost → won)**. In the 23
  games it lost, Kangaskhan was Knocked Out 1.57 times a game (0.61 before) and Slowking attacked in 14 of them (all 23
  before): the Ultra Ball went to Kangaskhan instead of the Slowking line. Searching it first only once a Slowpoke or
  Slowking is in play still measured −2.7 ±1.3 vs Lucario (+0.7 vs Excadrill). Kept as the owner's rule.
  Against the owner's other picks (300 paired games, seed 1000, the rule off → on, the cap in both): vs Rocket's
  Honchkrow 47.0% → 47.0% (0.0 ±1.6, 12 ↔ 12), vs Dragapult 54.3% → 56.0% (+1.7 ±1.7, 11 won → lost, 16 lost → won).
  **The owner then kept it, but not against Fighting main attackers** (`{ not: { opponentMainType: 'Fighting' } }`, a new
  general condition read from the opponent's deck plan): off vs Mega Lucario and Cynthia's Garchomp, on vs every other
  deck with a plan (Mega Garchomp Z has none, so it stays on there). Vs Mega Lucario that is the rule-off games exactly
  (40.7%, `slk-luc-d`); vs Cynthia's Garchomp the rule measured 39.0% off → 39.7% on (+0.7 ±1.5), so turning it off
  there costs nothing measurable.
- Copied Metallic Hammer: 137 of 137 answered Yes and did 300 (113 Knock Outs; the other 24 hit a 340-HP Mega Excadrill ex).

## Tuning vs Rocket's Honchkrow (2026-12-18)

The owner: this should be a 70% matchup, it was 47.0% (`slk-hon-on`, 300 games, seed 1000), and "Slowking should be
able to Trifrost KOs the entire Murkrow bench very fast, leaving them with no attacker". Small batch `slk-hon0` (40
games, seed 7000, 27.5%) read game by game.

**Where the games are decided: a turn-2 Trifrost.** In `slk-hon-ball` (300 games), a Trifrost (a Seek Inspiration on a
Kyurem) on our second turn won 84% going first (43 games) and 62% going second (67); every other game won about 30%
(147 games had no Seek on our turn 2 at all). Why the going-first games had no turn-2 Seek (90 games): no Slowpoke in
play after turn 1 (24), a Slowpoke but no Slowking evolved on turn 2 (17), a Slowking short of Energy (44: 28 of them
had a Slowpoke with no Energy after turn 1), a ready Slowking that didn't Seek (5). Most of the Energy shortfall is no
Energy in hand on turn 2 (games 18, 50 of `slk-hon-b`), not a misplay.

Misplays fixed (puzzles in `puzzles/slowking.json`):
- `slk-ball-first-slowpoke` (`slk-hon0` game 19, turn 2): no Slowpoke in play, Ultra Ball and Slowking in hand. The
  Slowpoke search rule counted the Slowking in hand as a Slowpoke, so Ultra Ball would only take Meowth ex and was
  held; no Slowking came down. The rule now counts only Slowpoke and Telepathic in hand. Measured alone: 46.7%
  (−0.3 ±0.3, 1 game changed).
- `slk-hide-kanga` (`slk-hon0` game 13, turn 6): Mega Kangaskhan ex left Active with no attack, Latias ex's free retreat
  and Slowpokes on the Bench; Rocket Feathers (Ariana draws to 8: 300 damage) took 3 Prizes. `hideDamaged` (shared)
  now also hides an undamaged Active worth 2+ Prizes that can't attack when a one-shot attacker is coming
  (`oneShotComing` in `threat.ts`: Ethan's Typhlosion, Rocket's Honchkrow, the list `solar.ts` used), and it runs
  before `drawerLeaves`, so it goes behind a 1-Prize Pokemon rather than Latias ex.
- `slk-kyurem-stays-in-deck` (`slk-hon0` game 31, turn 2): Latias ex alone Active, Kyurem benched and then made Active,
  lost as a copy target. Cause: the lone-Active rule in `basicToBench` overrides `benchOnly` holds when the Active
  could be Knocked Out. The owner: copy targets never reach the Bench, so `benchOnly` rules take `strict: true`, which
  that rule respects; Kyurem and Zeraora are strict. Before, the rule benched a copy target in 6 (vs Honchkrow), 18
  (Excadrill), 40 (Lucario) and 6 (Dragapult) of 300 games; in `slk-hon-b` none.
- An Ultra Ball or Secret Box whose discard would take the hand's Energy before the turn's attachment now waits for the
  attachment (`costTakesEnergy` in `bot.ts`; `slk-hon-ball` game 22, turn 1: Secret Box threw away the Psychic and the
  Telepathic). No puzzle: the turn-1 no-Energy count went 28 → 26.

All together, `slk-hon-b` 46.7% vs `slk-hon-on` 47.0% (−0.3 ±2.5, 28 won → lost, 27 lost → won): flat, kept as correct
play. The hide fix alone was −1.7 ±2.1 (`slk-hon-ball` → `slk-hon-a`).

Tried and not kept: no Mega Kangaskhan ex searched or benched at all vs Honchkrow (`slk-hon-nokanga`): 42.7%, −4.0 ±2.7
against `slk-hon-ball`. Run Errand's draw is worth more than its 3 Prizes here.

Seen, not changed: going first on turn 2 with a charged Active Slowpoke (Telepathic + Psychic) and bare Slowpokes
Benched, both Slowkings evolved the Bench (`lineGuard`, the owner's "the one with the least Energy goes up") and the
Active used Dangle Tail (`slk-hon-b` game 4, move 20). A blind Seek with no copy target known on top is a guess, so it
isn't a clear misplay.

## Trifrost as early as possible (2026-12-18)

The owner: make sure the bot isn't missing lines to Trifrost on turn 2 or 3. Checked with a one-off scan (not kept):
at the start of each of the Slowking side's 2nd and 3rd turns in `slk-hon-b`, `slk-exc-c`, `slk-luc-d` and
`slk-drg-on` (300 games each), a search over every legal move (no draws: Lillie's, Surfer, Run Errand, Flip the
Script) for a Seek Inspiration on a copy target known on top, compared with the bot's own turn. Of about 2,400
positions, 49 had such a line the bot missed. The lines fixed, in `seek.ts` unless said:

- A known top card that isn't a copy target (a Lillie's that Ciphermaniac's put there) no longer stops `stackMove`: the
  stack's search shuffles it away anyway (`slk-hon-b` game 167 Seeked blind with Ciphermaniac's in hand and Kyurem
  worth 3 Prizes).
- Meowth ex fetches Ciphermaniac's for a copy target in the deck that Knocks Out, when no Ciphermaniac's is in hand
  (`meowthRoute`, the owner's "only for a Supporter the Knock Out needs"): Meowth ex from the hand, else Night Stretcher
  for one in the discard pile, else Ultra Ball for it. Last-Ditch Catch then takes Ciphermaniac's; the last open
  Bench spot is kept for it (`benchKeptForStack`), and Sacred Ash waits while Night Stretcher is to take it. 11 of the
  49 positions (Lillie's played with Meowth ex in hand, Kyurem in the deck).
- `seekPivot`: a Benched Slowking (or a Slowpoke with a Slowking in hand) behind an Active that retreats for free is
  readied and retreated into when its stack takes at least the Knock Out line's Prizes: Run Errand first while
  Kangaskhan is Active, then the evolution, Wondrous Patch and the Energy, then the retreat.
- The Energy that lets the Active Slowking Seek into the stack (`seekReady` in `seekAttach`): the plan put a second
  Boomerang onto a Slowking with one Boomerang (no Psychic for Seek), and the doomed-Active rule moved it to the Bench.
- `kingNow` (Poké Pad or Ultra Ball for the Slowking that Seeks) now also runs ahead of the Knock Out line and the
  turn's retreat when its stack takes at least the line's Prizes (after Run Errand's draw, which may bring the
  Slowking), and no planned retreat leaves an Active Slowking whose stack beats the line (`bot.ts`). Its Ultra Ball
  keeps the Energy and the stack's pieces (Meowth ex) out of the discards (`keptForStack`). It had dropped both copies
  of a Poké Pad from the hand it imagined (card ids are the card's, not the copy's), so it never saw the second Pad.
- `patched` (Wondrous Patch) assumed the Energy choice, which the engine skips with one Psychic Energy in the discard
  pile: it never readied a Benched Slowking that way (`surferPlan` too).
- A Secret Box or Ultra Ball that the stack starts with is played at once (`stackFetch`), before the hand thins
  below its discards, unless its discards would take the Energy the Seek still needs (`keepsEnergy`: then the
  attachment goes first, as before).

After: 16 misses left (of 49), all deeper or outside the owner's rules (Zeraora without a Knock Out, a copy target
tied with Super Psy Bolt, lines that discard a Pokemon to Ultra Ball for Night Stretcher to take back). The bot's own
stacked Seeks on those turns rose from 858 to 925 positions over the four matchups (`slk-luc-d` 183 → 211, `slk-hon-b`
242 → 263, `slk-exc-c` 238 → 247, `slk-drg-on` 195 → 204). Puzzles `slowking-*` in `src/ai/puzzles/slowking.json` keep
five of the fixed positions.

## Lines that need two routes together (2026-12-22)

40 games each vs the baseline AIs (Mega Lucario, Mega Excadrill; seed 1000), read game by game. Each rule in `seek.ts` knows
one route to a stacked Seek Inspiration, so turns that needed two of them together (Ultra Ball for Kyurem, whose Psychic
discard Wondrous Patch then attaches) were played as set-up turns, or Lillie's or Ultra Ball threw the pieces away. A one-off
scan (not kept) of the 300-game baselines with the search below found 62 such turns of 1,319 vs Mega Lucario and 70 of
1,483 vs Mega Excadrill. That count includes lines worth more Prizes than were left to take, so it is a little high.

`src/ai/seekLine.ts` searches the turn's fetches (up to 3), evolution, Wondrous Patch, attachment and switch on the real
engine. `keepSeekLine` steps in only when the usual move would lose Prizes such a line takes. It knows the bot's own deck, as
the search rules do, but not the order. It is left out inside look-ahead rollouts. About 4 ms a search, 0.23 s at worst (the 40-game batches).

| Tried | Result | Kept |
|---|---|---|
| `keepSeekLine`, Meowth ex and idle Surfer rows below, together: 300 paired games | vs Mega Lucario 44.7% → 49.3%, **+4.7 ±1.3** (1 game lost, 15 won). Vs Mega Excadrill 31.3% → 33.3%, +2.0 ±1.2, no clear change (4 lost, 10 won) | yes |
| Fixes from that run's lost games: a plain attack worth as many Prizes stands (games 216, 241 vs Mega Excadrill), the line is still followed while Secret Box's search is open (229, 240, 261), a target on top gives way to a line worth more (103, 136, 238), fewest fetches first | 300 paired games against the row above: vs Mega Lucario 49.3%, 0.0 ±0.5; vs Mega Excadrill 33.3% → 35.3%, +2.0 ±1.0, no clear change (2 lost, 8 won) | yes |
| **The whole session, final code**: 300 paired games | vs Mega Lucario 44.7% → 49.3%, **+4.7 ±1.3** (1 lost, 15 won). Vs Mega Excadrill 31.3% → 35.3%, **+4.0 ±1.4** (3 lost, 15 won). Without the reply look-ahead, not confirmed with it | yes |
| Meowth ex is no route to Ciphermaniac's under Team Rocket's Watchtower, which turns Last-Ditch Catch off (`catchReady`) | In the 300 games above. Ultra Ball had discarded Metagross and Academy at Night for it (game 27 vs Mega Excadrill) | yes |
| Idle Surfer over a Slowpoke's Dangle Tail or Tackle for no Prize, and before a blind Seek when a free retreat brings Slowking back (`idleSurfer`) | In the 300 games above | yes |

Puzzles: `slk-ball-patch-seek`, `slk-box-takes-patch`, `slk-box-before-retreat`, `slk-stretcher-takes-king`,
`slk-watchtower-no-catch`.

Seen, not changed: a free retreat out of the Active Spot before Ultra Ball finds Kangaskhan, so Run Errand can't be used that
turn (about 34 turns in 300 games vs Mega Lucario, 53 vs Mega Excadrill, many of those under Watchtower, where Run Errand is
off anyway), and a playable Wondrous Patch discarded to Ultra Ball (13 and 20 turns).

## Tuning vs Dragapult, again (2026-12-22)

Only vs Dragapult, on the code of the section above: 300 games (seed 1000) at 59.7% (70.7% going first, 48.7% second), about
the 60% the list wins between people. Read: the first 40 games, plus the turns a one-off scan (not kept) picked from all 300.

| Tried | Result | Kept |
|---|---|---|
| **All the rows below together**: 300 paired games, `slk22-drg-base` → `slk23-drg-a` | 59.7% → 59.7%, 0.0 ±0.7: 56 games played differently, 2 lost and 2 won. The first 40 games: no result changed. Without the reply look-ahead, not confirmed with it | yes, as the correct plays |
| A Confused Slowking (Munkidori's Mind Bend) steps out with Switch or Surfer behind a Pokémon that retreats for free, and back in cured, before the stacked Seek; a Confused attack counts half (`cured` in `seekLine.ts`) | 32 Confused Seeks in 300 games, 7 with the cure in hand (games 46, 272). Game 46 turned into a win | yes |
| The line search answers Switch, Surfer and Wondrous Patch itself: Switch played for the ready Slowking took Kangaskhan (games 117, 281) | It also plays a spare Wondrous Patch onto the Bench before the Seek, which it used to skip: most of the 56 games. The 2 lost ones (255, 295) made the same Seek for as many Prizes | yes |
| A copy target worth nothing on top (Zeraora with no Benched ex to Knock Out) is no stack (`seekStacked`) | Game 1: a Seek for nothing over a Tackle Knock Out on Budew | yes |
| Idle Surfer brings up a Slowking ready to Seek, not Kangaskhan, when Kangaskhan couldn't retreat back out (`idleSurfer`) | Game 35 | yes |
| A Benched Slowpoke evolves before an Active one that couldn't attack or retreat as Slowking, also with no free retreat in play yet (`idleIfEvolved` in `bot.ts`) | 20 Active evolutions with no attack that turn, 5 of those games won. Games 16, 230 (now a win) | yes |
| Secret Box is held when this turn's stacked Seek is already in hand and its discards would take a copy target (`costsTarget` in `bot.ts`). Added after the 300 games above | Game 295, turn 6: Annihilape, Kyurem and Metagross were discarded, and turn 10 had nothing to copy for the last Prize. (The game itself turned on turn 7, when the opponent's Lillie's didn't find the Munkidori that gave Kyurem a third Knock Out.) First 40 games: 2 played differently (34, 36), no result changed, 0.0. Not run on 300 games | yes |
| The turn's retreat saved for a ready Benched Slowking instead of bringing Kangaskhan in | Not built: in the turns read (games 2, 220) no copy target could be stacked, so the 2 cards were worth more than a blind Seek | no |

Puzzles: `slk-confused-steps-out`, `slk-confused-box`, `slk-switch-ready-king`, `slk-switch-king-ciphers`,
`slk-surfer-ready-king`, `slk-zeraora-no-ex`, `slk-evolve-bench-first`,
`slk-box-keeps-targets`.

What still loses: 9 of the 18 lost games of the first 40 had no attack before turn 4 (the digest's count; why
wasn't counted: opening hands, Budew's Item lock and Crushing Hammer all show up in the ones read).

## The five worst matchups of the standings (2026-12-24)

Against Dhelmise, Hydrapple Meganium, Mega Excadrill, N Zoroark and Mega Lopunny (Crustle left out, owner), on `de4a4dc`, seed
1000, without the reply look-ahead. Read: the lost games of 40 per opponent, plus one-off scans of all 200 (not kept).

The kept rows below together, 300 paired games per opponent (`sv-*` → `sv-*-all`):

| Opponent | Before | After | Paired |
|---|---|---|---|
| Mega Lopunny | 39.0% | 47.3% | **+8.3 ±2.0**, better (31 won, 6 lost) |
| Mega Excadrill | 35.3% | 37.7% | +2.3 ±1.6, no clear change |
| Dhelmise | 29.0% | 29.3% | +0.3 ±1.6, no clear change |
| Hydrapple Meganium | 29.7% | 28.7% | −1.0 ±1.7, no clear change |
| N Zoroark | 41.7% | 40.3% | −1.3 ±1.5, no clear change |

The 300 games were played with the rows as switches; the final code played 199 of the first 200 games move for move the same.

Each row alone: the 40 games per opponent, paired, and the audit (every changed play played on 8 times, all 200 games).

| Tried | Result | Kept |
|---|---|---|
| Destined Fight isn't copied into a Pokémon whose attached Energy prevents effects (Mist Energy): it does nothing and still Knocks Out Slowking (`destinedOutcome` in `seek.ts`) | Mega Lopunny +15.0 ±5.7 (6 won, 0 lost), no game changed against the others. 13 of 14 copies of it there had taken no Prize | yes, the whole gain |
| Secret Box waits for a missing Lillie's on turns 1–2 or a stacked Seek, not for 3 discards with Lillie's in hand | Dhelmise +2.5, Hydrapple −2.5, Excadrill 0, Zoroark −2.5, Lopunny +5.0 (all within ±3.6); audit +0.8 ±0.6 | yes |
| Poké Pad and Ultra Ball take a copy target only when Academy at Night can stack it this turn; else a Pokémon for the Bench (`stackSearch`) | Hydrapple +2.5, Excadrill −2.5 ±4.4, others 0; audit +0.7 ±0.5 | yes |
| A lone Active plays Lillie's, not Ciphermaniac's, to find a Basic (`stacksDeck`; shared, so Basic Box too, not measured there) | Hydrapple +2.5, Lopunny +2.5, others 0; audit +0.1 ±0.3 | yes, as the correct play |
| No Mega Kangaskhan ex under Team Rocket's Watchtower without an Academy at Night to replace it | Zoroark +2.5, others 0 | yes |
| The only Lillie's in hand is kept from discards on every turn, not only until turn 3 | 0 everywhere, 6 games changed | yes, as the correct play |
| Tried: the drawer retreats for free whenever its Knock Out would win them the game | Dhelmise −2.5, others 0; audit −0.4 ±0.3 | no: the 24 plays it changed gained nothing |
| Tried: Latias ex benched late, although it is 2 Prizes, to free a stuck Active worth their last Prizes | Zoroark −2.5, others 0; audit +0.1 ±0.5 (12 plays) | no: nothing gained for a rule in shared code |
| Tried: Energy onto Latias ex (Eon Blade) with no Slowking line in play | Excadrill −2.5, others 0; audit −0.1 ±0.2 | no: the 23 plays it changed gained nothing |

Puzzles: `slk-mist-no-destined`, `slk-box-waits`, `slk-pad-benched-king`, `slk-lone-lillie`, `slk-watchtower-no-kanga`.

What still loses: tempo, not the choice of attack. Slowking makes about 2 Seeks in 5 to 6 turns, and a stacked Seek nearly always
takes a Prize. In the 40-game batches the first Seek on our first two turns won 39 of 92, on the third 18 of 54, later 8 of 32,
and none of the 22 games without one. Against Hydrapple Meganium even the early ones won only 3 of 20 (Teal Mask Ogerpon ex
takes no Bench damage from Trifrost, and Myriad Leaf Shower Knocks Out a Slowking or Kangaskhan as its Energy grows).
Mega Kangaskhan ex Active with a free retreat fell to the next attack 15 times in 192, so leaving it there is mostly right.

## Misplay review: early game consistency (2026-12-25)

32 games, 8 each against Mega Lucario, Hydrapple Meganium, Mega Excadrill and Dhelmise (seed 23000, on `dea5165`), then the same
32 again with the fixes. Read: the opening turns of all 32, and 10 games to the end. Clear mistakes, so they are fixed whatever
the win rate says, and **the win rate was not measured** (11 wins of 32 before, 16 after: far too few to say anything).

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| Run Errand or Flip the Script drew cards that Lillie's Determination, already in hand, then shuffled away (about 12 turns) | `shuffleToCome` in `nextAbility`: an Ability that only draws (`drawsOnly`) waits for the Supporter. Shared | `slk-lillies-before-active-errand`, check `drawShuffled` | yes |
| The turn's Energy or Wondrous Patch went on a bare Slowpoke next to one that had 1, so neither could Seek once evolved (Dhelmise 6 T3 and 7 T4, Mega Lucario 6 T3) | `readiesEvolution` in `energyByRule` and the Wondrous Patch choice. Shared | `seek.test.ts`, check `splitEnergy` | yes |
| A third Energy (Boomerang) on a full Slowpoke next to a bare one (Mega Lucario 6 T5) | plan `attach` rules for Boomerang Energy, `upTo: 2` | `seek.test.ts` | yes |
| Poké Pad discarded to the turn's first Ultra Ball, not played first (Hydrapple 5 T2, Dhelmise 5 T2) | `saved` in `bot.ts`. Shared | `slk-pad-before-ball` | yes |
| A charged Slowpoke or Slowking went up with no real attack, next to a bare one (Mega Lucario 1 T4, 6 T5 and T7, Hydrapple 5 T4) | `drawerLeaves` prefers a bare 1-Prize Pokémon | `slk-drawer-leaves-bare` | yes |
| A blind Seek Inspiration from the Bench: 6 times in 5 games, no Prize taken | the owner: "never" (row 9 of the core loop) | `slk-no-blind-seek-from-bench` | yes |
| Seek Inspiration into a top card known to be useless (Hydrapple 7 T6) | `rankedAttacks` | `slk-no-seek-known-top` | yes |
| Lillie's Clefairy ex benched for a lone Active with Telepathic Psychic Energy in hand, which brings 2 Slowpoke (Mega Lucario 3 T2) | `energyFillsBench` | `slk-telepathic-fills-bench` | yes |
| Run Errand filled the hand first, so Surfer could draw nothing (Mega Excadrill 1 T4 and T6, 2 T7) | `surferBeforeErrand`: Surfer into Latias ex, Mega Kangaskhan ex back in for free, then Run Errand | `slk-surfer-before-errand` | yes |
| Tried: every draw Ability waits for the shuffling Supporter, not only pure draws | 78 of 380 games on all decks changed; Teal Dance, Recon Directive and Lunar Cycle use the hand or choose what they take | | no: only `drawsOnly` |
| Tried: Trifrost copied against a Benched Shaymin (Mega Lucario 1 T8) | Flower Curtain: 0 Prizes, so it was no misplay | | no |

The ruling also stops a charged Slowking from going up to shield a damaged Mega Kangaskhan ex, unless the game is lost otherwise.
The owner confirmed that (2026-12-25). Surfer with Academy at Night at hand was first left as an open exception; the owner limited it to
turns where they win on the board otherwise (test in `seek.test.ts`; `slk-surfer-ready-king` is such a turn).
`retreatSpent` flags this deck more often for it (1 before, 5 after in 20 games): those are the ruling, not misplays.
`upThenRetreated` can flag Latias ex after `surferBeforeErrand`, on purpose.

Left open, a judgement or not looked into:
- Ultra Ball for Mega Kangaskhan ex when the Active can't move into it and they have 2 Prizes left: it was gusted up for the game (Hydrapple 5 T8, after the fixes).
- Ultra Ball held on a turn with nothing else to do (Mega Lucario 5 T6).
- Surfer held at 5 or more cards although Academy at Night could thin the hand (Mega Lucario 7 T6 and T8).
- An idle Ciphermaniac's put Slowking and Lillie's on top, not a copy target (Hydrapple 7 T4). Why `setupPlan` didn't fire wasn't checked.

## Open, from the check of every deck (2026-12-25)

- A second Ultra Ball paid with Supporters although Codebreaking in hand would have stacked the Metagross (check seed 1000, game 9, turn 6,
  move 78): +2 ± 4 points in playouts.
- Sacred Ash for one Slowpoke and Fezandipiti ex, with two Slowpoke benched (game 16, turn 7, move 54): holding it is worth +6 ± 4.

## Night Stretcher for the missing Energy (2026-12-25)

The owner's answer to the case above from the check of every deck (Mega Lucario, seed 1019, turn 6): the Psychic Energy was worth
+19 ± 7 points in playouts of that turn. Win rate not measured.

| Change | Result | Kept |
|---|---|---|
| Night Stretcher takes the Psychic Energy when a Slowking in play lacks only that one to Seek this turn or next (`seekEnergyBack`). Not when the hand, Wondrous Patch or Powerglass brings it | 2 of 120 games changed (20 each against 6 decks). In seed 1019 it copied Metallic Hammer on turn 8 instead of passing. Puzzle `slk-stretcher-energy`, test in `seek.test.ts` | yes |
| The same for an Active that falls before it attacks next turn | Dragapult, seed 1001, turn 8: this turn's Energy went on the Bench anyway, and Wondrous Patch then found no Psychic in the discard pile | no: left out |
