# Alakazam Dudunsparce

How the bot plays the deck, what was tried and what was kept. The deck list is `src/opponents/decks/Alakazam Dudunsparce.txt`,
the plan `src/ai/strategy/alakazam.ts`, and the hand-size rules `src/ai/handAttack.ts`. Current win rates are only in
`tournament-standings.md`, and `tuning-method` (the skill) says how to test a change. "User's rule" marks what the owner asked
for: don't change those without asking.

**The live bot** (2027-01-01) is this plan led by a self-taught pilot: 43.2 → 60.7 % against the 18 other decks (`pilot.md`). Self-play plays the
plan alone unless `selfTaughtPilot` is on, so the win rates below are the plan's.

## Core loop

- **Attackers:** Alakazam (Powerful Hand: 20 damage in counters per card in hand), then Lillie's Clefairy ex.
- **Board:** 2 Abra lines and 2 Dunsparce by turn 2, then more Abra. Dudunsparce clears itself away (Run Away Draw), so the Bench
  room comes back.
- **Hoard the hand:** play only what setup or the Knock Out needs (see "Hand size and the Knock Out").
- **No Knock Out this turn:** dig with draws to reach it, then attack.
- Dunsparce starts Active: it evolves and Run Away Draw clears it off without paying a retreat.
- Dudunsparce never attacks (Land Crush), nor does Fezandipiti ex.
- **Always setting up** (user's rule): Abra and Dunsparce are benched whenever there is room, under the hand floor
  (`keepBenching`). Late in the game only while the opponent has more than 2 Prizes left, or more than 3 against decks that hit
  the Bench (`benchSnipers`, Dragapult ex) (`keepBenchingLate`).

## Hand size and the Knock Out

- **KO count:** HP left on the opponent's Active ÷ 20, rounded up. Damage counters ignore Weakness, Resistance and reduction.
- **Floor** (`handFloor`), once an Alakazam is in play: a hand that reaches the KO count keeps it. One that reaches only half of it
  keeps that half, for a Knock Out in two attacks, and no more, to play around Judge (user's rule). Below both nothing is held,
  because building the board is worth more. Always allowed: draw and search Trainers, Enriching Energy, Psychic Draw evolutions,
  and the Energy the Active needs to attack.
- **Digging** (`drawsToCome`): when the draws still to come this turn reach the KO count (Run Away Draw +3, Enriching +3, Kadabra +1,
  Alakazam +2, Dawn +2, Hilda +1), only cards that refill the hand are played on the way.
- **Run Away Draw** only while setting up or when the hand is short of the Knock Out, and not into a deck-out.
- **Rare Candy** (`candyTarget`) only for a Knock Out this turn (user's rule), counting the hand left afterwards. It goes on the Active
  Abra, or on a Benched one when the Active can step aside without a hand card (`stepAside`). When Super Psy Bolt takes the
  Knock Out, the bot evolves into Kadabra instead.
- **A Benched Kadabra stays unevolved** while the Active Alakazam has the Knock Out in hand, unless Bench counters threaten it
  (user's rule, `holdBenchEvolution`): evolving it rebuilds the hand after a Judge.

## Energy

- **Telepathic Psychic** goes on Abra first, for 2 more Abra. Once enough Abra are out, basic Psychic goes on before it, so basics
  reach the discard pile for Wondrous Patch.
- **Enriching** goes on Dunsparce or Dudunsparce, which shuffles it back into the deck. With neither in play, while setting up or on a
  hand of 3 or fewer: Clefairy ex, Genesect, Fezandipiti ex (user's rule). The Abra line takes it only as a last resort
  (`digAttachment`): at the end of a setup turn with no [P] in hand for the line, or when its draw reaches a Knock Out.
- **The Abra line gets one Energy that pays for Powerful Hand, and no spare** (2026-12-23, a tester's report). A spare stays in hand as
  20 damage, unless the opponent can still discard Energy (`energyRemovalLooms`).
- **Mist** against Alakazam decks goes on an Alakazam that has its [P], the Active first (user's rule, `mirrorMist`): it stops their
  Powerful Hand. Only while the hand can spare the card. Elsewhere it goes on a Benched Pokémon that Phantom Dive could Knock Out
  (`mistGuard`), and on Clefairy ex when Powerful Hand is blocked.
  It doesn't stop Munkidori's Adrena-Brain, an Ability. It gives [C], so it never pays for Powerful Hand.
- **Wondrous Patch** only for a Benched Alakazam without [P] or a Benched Clefairy ex with fewer than 2 Energy (user's rule).
- **Night Stretcher** only for basic Psychic Energy or an Alakazam piece (user's rule): the Energy when an Alakazam has no [P] and none
  is in hand, else the next piece of the line.

## Trainers

- **Dawn and Hilda** fetch what the board is missing. Hilda's Energy (user's rule): Telepathic with no way to an Alakazam and too few
  Abra, Enriching once enough Abra are out or an Alakazam has its Energy.
- **Boss's Orders** only once the board is set up, or past an Active that Powerful Hand does nothing to. The Knock Out search
  (`koPlan.ts`) counts the card it costs. Fezandipiti ex is a good target: Flip the Script would give them 3 cards.
- **Special Red Card** once the opponent has 3 or fewer Prizes left, into a hand of 6 or more.
- **Sacred Ash** with 3 or more pieces of the Alakazam line in the discard pile.
- **Battle Cage** when Phantom Dive or Adrena-Brain could Knock Out a Benched Pokémon or is coming, or to replace one of the
  Stadiums in `theirStadium`.

## Clefairy ex, Genesect and Fezandipiti ex

- **Clefairy ex** is benched early against big Pokémon Weak to [P] (Dragons through Fairy Zone, Mega Lucario ex, Annihilape), where Full
  Moon Rondo does double. Also with Lillie's Pearl in hand (user's choice), when Alakazam falls short of the Knock Out, or when
  Powerful Hand is blocked. Never against a Metal deck, which it is Weak to: +5.6 against Mega Excadrill (1,000 games).
- **Genesect** is benched only while ACE Nullifier can work (user's rule): the opponent hasn't used their ACE SPEC, and there is a Tool
  for it. That is Handheld Fan first. Lillie's Pearl only where Clefairy ex won't attack, or with another Pearl for Clefairy ex.
- **Fezandipiti ex** is benched only after a Knock Out, to draw.

## Tried on 2026-12-03

Older builds and decklists, 1,000 games a matchup unless it says otherwise (±2.1 points between two runs).

| What was tried | Result | Kept |
|---|---|---|
| Hand floor held while the hand is still below the KO count | Mega Lucario 27 to 17 wins of 80 | no: 340 HP needs 17 cards, so the bot stopped developing |
| Clefairy ex held back unless the opponent has Dragons or Alakazam falls short | Mega Excadrill 26 to 21, Mega Lucario 30 to 24 wins of 80, against benching it freely | no: replaced by the rules above |
| Late-game Dunsparce benched at any Prize count | Mega Excadrill −2.5, Mega Lucario −1.0, Dragapult −0.3 | no: an easy gust target. The Prize limits above came out of it |
| Run Away Draw while setting up only with 20 or more cards in the deck | deck-out losses against Dragapult 53 to 10 | yes |
| Psychic Draw and Flip the Script only with 10 or more cards in the deck, except for a Knock Out | deck-out losses 27/7/10 to 2/1/0, no wins lost | yes |
| ... with 15 or 20 cards | cost wins | no |

## The user's game against Dragapult (2026-12-03, seed 3202539158)

The user's reasons where the bot would have played differently, beyond the rules above:

- Against a slow opponent, hold a second Buddy-Buddy Poffin on turn 1 when it would bring out only 1 Basic: it is worth more later, or 20 damage in hand.
- Hold Poké Pad: it finds whichever of Dudunsparce and Alakazam isn't drawn.
- Genesect with Lillie's Pearl plays around Unfair Stamp.
- Clefairy ex with Energy is the backup attacker in case of Judge.
- Two of the user's plays were probably mistakes, and the bot's were better: Run Away Draw with an Alakazam ready, and evolving the
  Dunsparce with less damage on it.

## Who is promoted (2026-12-22)

`handPromotion` in `handAttack.ts`, before the usual promotion score. That score likes Kadabra (30 damage from Super Psy
Bolt, 4 copies in the deck), about 1.5 times a game. The reply look-ahead kept correcting it, which looked like "Kadabra is
promoted too often". It isn't. Each promotion of Kadabra in 100 plain games, played on to the end against the other choices
(12 playouts each):

| Instead of Kadabra | vs Mega Excadrill | vs Mega Lucario |
|---|---|---|
| Dunsparce | −2.3 ± 2.2 | +1.2 ± 2.4 |
| Abra | −2.9 ± 2.8 | −16.5 ± 3.4 |
| Dudunsparce | +2.5 ± 3.6 | 0.0 (5 plays) |

With an Alakazam in hand Kadabra is the right one: it evolves and attacks. The rule goes where it isn't, and each part was
priced over all promotions of 300 plain games a matchup:

| Rule | vs Mega Excadrill | vs Mega Lucario |
|---|---|---|
| On our own turn (after Run Away Draw): whoever becomes a charged Alakazam this turn | +15.4 ± 6.3 (13 plays) | −2.1 ± 5.2 (4) |
| No Alakazam ready or in hand: Clefairy ex with Energy on it, in front of a big Pokémon Weak to [P] | not tried (none) | +15.8 ± 5.9 (30) |
| No Alakazam ready or in hand, nothing takes a Prize: Dudunsparce | +4.4 ± 1.8 (64) | −1.9 ± 3.0 (9) |

Priced and left out:

| Rule | vs Mega Excadrill | vs Mega Lucario | Kept |
|---|---|---|---|
| Promote Dudunsparce with an Alakazam in hand | −2.7 ± 1.8 | −0.4 ± 3.4 | no |
| Promote Clefairy ex over Kadabra with an Alakazam in hand | −1.0 ± 2.4 (matchup not noted) | | no |
| Promote Clefairy ex with no Energy | +1.2 ± 2.6 (matchup not noted) | | no |
| Promote Dudunsparce at their last Prize | −8.9 ± 5.6 | +9.1 ± 4.1 | no |

300 paired games on fresh seeds (30000+), and once more with `replyLookahead` on for both sides:

| Matchup | Before | After | Difference | won→lost / lost→won | Difference with the look-ahead |
|---|---|---|---|---|---|
| Mega Excadrill | 50.7 | 52.3 | +1.7 ± 0.9 | 1 / 6 | +2.0 ± 1.0 (2 / 8) |
| Mega Lucario | 61.0 | 62.3 | +1.3 ± 0.8 | 1 / 5 | −0.7 ± 1.1 (6 / 4) |

So against Mega Lucario the live bot, which looks ahead, already had it. Puzzles: `alk-promote-*`.

## The five worst matchups (2026-12-24)

Start: the deck standings of 2026-12-24 (`tournament-standings.md`; Crustle left out on the owner's word). 40 games per
opponent were read, the misplays fixed, then one paired 300-game batch played with all the kept changes together (seeds
30000+, main at a1743d0 against the same with the changes, no look-ahead, so the gain can be smaller live):

| Opponent | Before | After | Paired difference | won→lost / lost→won |
|---|---|---|---|---|
| Dhelmise | 29.7 | 43.3 | +13.7 ± 3.0 | 24 / 65 |
| Mega Lopunny | 23.7 | 36.3 | +12.7 ± 2.8 | 18 / 56 |
| Rocket's Honchkrow | 27.7 | 37.0 | +9.3 ± 3.3 | 35 / 63 |
| Mega Sharpedo | 29.3 | 38.0 | +8.7 ± 2.2 | 10 / 36 |
| Cynthia's Garchomp | 35.7 | 44.0 | +8.3 ± 2.6 | 18 / 43 |

**The main cause: Powerful Hand into a Pokémon it does nothing to.** Its damage counters are an effect of an attack, which
Mist Energy (Mega Lopunny), Rocky Fighting Energy (Cynthia's Garchomp), Repelling Veil (Rocket's Honchkrow: its Basic Team
Rocket's Pokémon) and Hide 'n' Sneak (Dhelmise) prevent. The bot counted a hand big enough and attacked for 0, turn after
turn. The new condition `handAttackBlocked` tells the plan.

Every idea. "Won / lost": the same 200 games (40 per opponent, seeds 50000+) with only that change, games it won / lost.
"Audit": points of win rate over the same games, each changed play played on 6 to 8 times.

| What it does | Won / lost | Audit | Kept |
|---|---|---|---|
| In front of a blocked Active (`handAttackBlocked`): no Knock Out count, no Rare Candy or step aside for one, Boss's Orders even while setting up (**narrows the "only once set up" rule**), Clefairy ex benched and charged up to 2 Energy | 22 / 5 | not run | yes |
| `hitLine`: with no Knock Out, Energy and a retreat are planned into the biggest hit | 5 / 2 | not run | yes |
| Rare Candy and the step aside need an Energy that pays [P], not any Energy | 2 / 0 | not run | yes |
| The Active doesn't step aside for a Benched Alakazam when it already takes the Knock Out. Dhelmise game 0 turn 13 | 4 / 2 | Dhelmise +7.9 ± 3.9, Sharpedo and Lopunny 0.0 (the other two not finished) | yes |
| Dunsparce never uses Trading Places: no damage, and it brings up a Pokémon worth more. Sharpedo game 7 | 7 / 5 | +2.9 ± 1.1 | yes |
| Between turns, an Alakazam that is charged, or whose [P] is in hand, is promoted before a Kadabra. Honchkrow game 12 turn 11 | 3 / 2 | +1.1 ± 0.9 | yes |
| An Abra about to take Rare Candy for a Knock Out doesn't evolve into Kadabra first. Honchkrow game 12 turn 17 | 2 / 3 | +1.1 ± 0.6 | yes |
| Rare Candy for the first Alakazam without a Knock Out, with no Kadabra in play or in hand | 3 / 2 | not run | no: about flat, and the owner's rule holds the Candy for a Knock Out |
| No search (Dawn, Hilda, Poké Pad, Poffin) with 10 cards or fewer in the deck and the Knock Out in hand | 10 / 7, then 3 / 4 on top of the kept rows | not run | no: flat |
| The Benched Alakazam's Energy counts in the hand needed for the Knock Out | 2 / 3 | not run | no: flat |
| Kadabra stays Active rather than paying a retreat to a pivot | 12 / 10 | not run | no: flat over 81 games changed |
| A Basic goes down at once when the Bench is empty (Clefairy ex, Fezandipiti ex) | 4 / 4 | +0.6 ± 0.5 | no: it went ahead of Buddy-Buddy Poffin |
| ... only as the turn's last move | 1 / 1 | +0.1 ± 0.2 | no: flat |
| Kadabra's Super Psy Bolt rather than ending the turn | 0 / 1 | 0.0 ± 0.1 | no: 21 plays, no gain |
| Clefairy ex benched as a host for Telepathic Psychic Energy | 0 / 0 | not run | no: 5 games changed |
| Run Away Draw for a Benched attacker that is ready | 0 / 0 | not run | no: 5 games changed |
| Sacred Ash with 8 cards or fewer in the deck | 0 / 0 | not run | no: 4 games changed |

- Other decks: every change is behind `handAttack`, which only this deck has. 40 games each of Mega Lucario against Mega
  Excadrill, Mega Sharpedo against Rocket's Honchkrow and N Zoroark against Dhelmise came out identical.
- Puzzles: `alk-blocked-gust`, `alk-no-step-aside-from-knock-out`, `alk-no-trading-places`, `alk-promote-ready-alakazam`.

## Misplay review (2026-12-25)

32 games (seed 220000, 8 each: Mega Lucario, Dragapult, Starmie Froslass, Mega Excadrill), all read, all replayed after the fixes with
the changed turns read. Look-ahead off. Win rate not measured: these are clear mistakes. (The same games were won before and after.)
Every puzzle fails on 310b674. Playouts are 100 games of the turn, new play against old.

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| Basics benched under Risky Ruins (2 damage counters each) with Battle Cage in hand (11 Pokémon in 32 games) | plan: Battle Cage goes first against Risky Ruins | `alk-cage-before-basics`; the check `ruinedBench` went from 11 to 0 | yes |
| Dawn or Hilda played with nothing to take (6) | `emptySearch` in `bot.ts`, only for these two | `alk-no-empty-dawn`, check `emptySupporter` | yes |
| Fezandipiti ex benched next to a lone Active although Dawn in hand finds an Abra or Dunsparce | `basicToBench` | `alk-dawn-before-fezandipiti` | yes |
| After Run Away Draw a Kadabra or Alakazam came up, then the turn's Energy paid its retreat to a Dunsparce that could have come up at once (2) | `handPromotion` promotes the pivot when nobody attacks this turn. Playouts 71 to 58, 80 to 59 | `alk-promote-the-pivot`, check `promotedThenPaid` | yes |
| ... also with a Kadabra whose Alakazam a search in hand finds this turn | | the attack was gone: now an exception, `alk-promote-kadabra-with-hilda` | no |
| Run Away Draw with a Dunsparce still in hand and none on the Bench, so no pivot could come up | `pivotToBench` | `alk-dunsparce-before-the-draw` | yes |
| The retreat into shelter before the turn's draws and searches, which then found the Knock Out or a better use of the Energy | `shelter` is the last thing before the turn's Energy | `alk-shelter-last` | yes |
| Sacred Ash for a lone Active: it fills the deck, not the Bench | the "stranded" shortcut in `situation.ts` only for cards that go into the hand, or with no Basic left in the deck, every deck | `alk-no-ash-for-a-lone-active` | yes |
| Hilda took Enriching Energy under ACE Nullifier, where it can't be attached | plan condition `aceSpecBlocked` (their Genesect with a Tool) | `alk-hilda-under-ace-nullifier` | yes |
| ... for any Genesect in play | | without a Tool it blocks nothing, and Hilda missed Enriching Energy | no |

Suspects played out and dropped (points of win rate for the other play):

| Suspect | Result | Kept |
|---|---|---|
| Don't spend the turn's Energy on an Active Kadabra only to retreat to Dunsparce | ending the turn -5 ± 9, Energy on Abra -3 ± 9 | no: level |
| Boss's Orders for 2 Prizes while still setting up | +2.5 ± 4.4, -12 ± 7, +4 ± 4, 0 | no: "only once set up" stays |
| Run Away Draw to bring up a ready Dudunsparce ex for a Knock Out | -18 ± 5.5, 0 | no: also flat before |
| Run Away Draw before Dawn at the last Prize | -28 ± 8 | no |
| Energy on a Benched Alakazam while Dudunsparce ex attacks | -12 ± 6 | no |
| Hilda takes [P] for an uncharged Active Alakazam instead of Enriching Energy | 44 to 56 | no: the owner's Enriching rule stays |

Harmless: an Active Dunsparce not evolved under Team Rocket's Watchtower, and Boss's Orders for a big Pokémon when 1 Prize wins.
Not tested: Wondrous Patch on Clefairy ex before Run Away Draw (Mega Lucario game 1, turn 14). The turns that need the owner's judgement
are in the review's list for the owner.
