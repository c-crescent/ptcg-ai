# Alakazam Dudunsparce: bot assumptions

From the bootstrap Q&A (2026-12-03). The deck list is `src/opponents/decks/Alakazam Dudunsparce.txt`. The plan is
`src/ai/strategy/alakazam.ts`. **Status** shows whether the current strategy schema covers each rule
(✅ in the plan, ⚠️ partly, ❌ needs new bot code).

## Core loop
| # | Assumption | Status |
|---|---|---|
| 1 | Main attacker: Alakazam (Powerful Hand, 20 per card in hand). Secondary attacker: Lillie's Clefairy ex. | ✅ |
| 2 | Turn-2 board: 2 Abra lines + 2 Dunsparce, but keep benching Abra past 2. Dudunsparce clears itself off the Bench (Run Away Draw), so the room comes back. | ✅ board |
| 3 | **Hoard the hand**: play only what setup or the Knock Out needs. There is no hand-size floor during setup, because the Psychic Draw evolutions refill the hand. | ✅ `handAttack` + `handAttack.ts`: the floor holds once an Alakazam is in play **and** the hand reaches the KO count, or else the count for a 2-hit KO (see below) |
| 4 | Rare Candy: use it right away, but only if the hand left afterwards still takes a KO. Prefer Kadabra when Kadabra's Super Psy Bolt (30) takes the KO itself (on Budew, for example). | ✅ `mayCandy` (see below) |
| 5 | Run Away Draw: use it only when the hand is short of the KO count. | ✅ `handShortOfKnockOut` (also allowed while setting up) |
| 6 | No KO this turn: dig with draw (Run Away Draw, Enriching, Psychic Draw) to reach the KO count, then attack. | ✅ digging (see below) |
| 7 | Dudunsparce never attacks (Land Crush). | ✅ |

## Starting Active and pivoting
- Dunsparce starts Active. It evolves into Dudunsparce, and Run Away Draw clears it off the Active, so no Energy is spent retreating. ✅ setupActive
- Abra TWM (Teleporter): when no Dunsparce is there to pivot, Teleporter shuffles the Active Abra back into the deck so a Benched Pokémon comes up, again without paying a retreat. ✅
  - **Fix:** before this, the general bot used Teleporter whenever it was free, throwing the Abra away every turn it was Active. A "never" use rule now stops that.
  - **Pivot:** when the bot wants to swap its Active and the Active has Teleporter, `planRetreat` uses it instead of a paid retreat. It also does so when the Abra can't retreat at all. The promotion then brings up the wanted Pokémon. Rare Candy on a Benched Abra still uses it too (`stepAside`).
  - **1,000 games:** Mega Excadrill 37.9 (from 33.9), Mega Lucario 48.5 (43.2), Dragapult 42.0 (37.3). A real gain on all three: the biggest single change so far.

## Energy
- Telepathic Psychic Energy goes on Abra on turn 1 and fetches 2 Abra. ✅ attach
- Mist Energy goes on Alakazam. ✅ corrected by the user. Mist provides [C], so it's never Alakazam's first Energy (Powerful Hand costs [P]). The rules:
  - On an Alakazam that has its [P], only against Alakazam decks: Mist blocks the mirror's Powerful Hand counters, which are an attack effect.
  - Otherwise on Clefairy ex as the [C] of Full Moon Rondo.
  - Otherwise on a Benched Pokémon that Phantom Dive (6 counters, from Dragapult ex or Drakloak in play) could knock out. `mistGuard` in `matchup.ts` picks the attackers' lines first, then the most HP left. It skips this when the Active needs the attachment to attack.
  - Not against Munkidori's Adrena-Brain: that's an Ability, and Mist only stops attack effects.
  - 1,000 games: Mega Excadrill 32.7 (from 32.1), Mega Lucario 40.1 (38.0), Dragapult 36.1 (34.7). All slightly up, each within noise.
- Enriching Energy goes on Dunsparce/Dudunsparce to draw 4, especially once an Alakazam already has its [P]. Run Away Draw shuffles Enriching back into the deck, so it can be drawn and played again. ✅ attach (partly)
- Hilda fetches Enriching early for the draw when an Alakazam already has Energy. ✅ search priority `first` from Hilda, using the `energyOn` condition (now evaluated). The Evolution beside it follows the board, so it takes Dudunsparce when a Dunsparce is in play. 200-game results: Mega Excadrill 30.0, Mega Lucario 37.5, Dragapult 34.5, within noise of the baseline. Hilda's Energy, refined by the user:
  - **No way to an Alakazam yet:** no Alakazam or Kadabra in play and no Rare Candy in hand. With fewer than 3 of the Abra line in play, Hilda takes Telepathic Psychic Energy first (it benches 2 more Abra).
  - **Enough Abra out:** 3 of the line in play, or fewer once the deck has no Abra left to make 3. Hilda takes Enriching Energy first, to draw into the rest of the board. An Alakazam with Energy also still triggers it.
  - **Results (200 games):** Mega Excadrill 30.0, Mega Lucario 35.5, Dragapult 35.0. Within noise.
- **The Abra line gets one Energy that pays for Powerful Hand, and no spare (2026-12-23, a tester's report).** Enriching ([C]) went on Abra or Kadabra, which then needed a second Energy for [P]. Four causes, all fixed:
  - Enriching was attached before a Dunsparce in hand was benched. It now waits for the Bench, and for the rest of the turn when only the line is in play (`digAttachment`).
  - With only the line in play it goes there as a last resort: at the end of a setup turn, with no [P] in hand for the line, or when its draw reaches a Knock Out. This narrows the 2026-12-03 rule below.
  - The Knock Out search put it on an Active Alakazam that had its [P], with a Dunsparce on the Bench (`energyTargets` in `koPlan.ts`).
  - Telepathic went on an Abra that had Energy before a Kadabra or Alakazam without. It still goes on as a second Energy when all have one and more Abra are wanted.
  - A spare Energy stays in hand (20 damage), unless the opponent can still discard Energy (Crushing Hammer; `energyRemovalLooms`).
  - Same 80 seeds (20 games each against Mega Lucario, Mega Excadrill, Dragapult and N Zoroark), without the look-ahead: Enriching on the line 28 times before, 3 after (each for a Knock Out); an Energy on one of the line that already had one 16 times before, 2 after. Wins 51 before, 53 after: too few games to say more than "not clearly worse".
- Enriching Energy without a Dunsparce line in play (user's call): while setting up, or on a hand of 3 or fewer, it goes on anything but Alakazam. Order: Clefairy ex (Full Moon Rondo uses the [C]), Abra, Kadabra, Genesect, then the rest. Attach rules are tried in order, so Telepathic → Abra and Enriching → Dunsparce/Dudunsparce still come first. 200 games: Mega Excadrill 29.5, Mega Lucario 34.5, Dragapult 34.5. Each step is within noise, but Mega Lucario has drifted from 39.0 to 34.5 over the last three changes. Checked at 1,000 games on the same seeds: before the three changes 39.1%, after them 38.0% (±1.5 each, so a difference of 1.1 ± 2.1). There's no regression. The 200-game drift was noise.
- Wondrous Patch goes on a Benched Alakazam or Clefairy ex (user's rule). ✅ It's played only when a Benched Alakazam has no [P] or a Benched Clefairy ex has fewer than 2 Energy. The pick (`planPicks`, general) goes to an attacker that's already evolved and short of Energy, main attacker first, so Alakazam comes before Clefairy ex. It never goes to an Abra or Kadabra on the way. Note that the deck has only 2 Basic Psychic Energy for it to find. 1,000 games: Mega Excadrill 33.9, Mega Lucario 43.2, Dragapult 37.3.
- Night Stretcher recovers Psychic Energy or Alakazam pieces (user's rule). ✅ It's played only when one of them is in the discard pile. It takes Psychic Energy when an Alakazam in play has no [P] and none is in hand. Otherwise it takes the next piece: Alakazam (with a Kadabra in play or Rare Candy in hand), then Kadabra (with an Abra in play), then Abra, then Psychic Energy. It only returns *Basic* Energy, so Telepathic, Enriching and Mist can't be recovered. 1,000 games: Mega Excadrill 32.8, Mega Lucario 42.0, Dragapult 36.1, within noise of the Mist fix (32.7 / 40.1 / 36.1).

## Supporters and Items
- Dawn and Hilda are both setup cards: each fetches whatever is missing. Dawn gets Alakazam-line pieces and Fezandipiti ex. Hilda gets Dudunsparce plus Enriching (or other Energy). Pick the targets that complete the setup fastest. ⚠️ generic search
- Boss's Orders: gust Prize-efficient targets (a 2-Prize ex, or a setup piece such as Budew, Dreepy or Drakloak), but only when the KO still happens after playing Boss (it costs 1 card, so 20 damage). ✅ the Knock Out search (`koPlan.ts`) plays Boss on a copy of the game, so the smaller hand is counted. Prize-efficient target choice is the general one
- Sacred Ash: play it when 3 or more Alakazam-line pieces are in the discard pile. ✅ use rule. When there are more than 5 Pokémon to choose from, it shuffles back the attackers' lines first: main (Abra, Kadabra, Alakazam), then secondary, then the rest. That pick order is general bot code (`planPicks`).
- Special Red Card: play it when the opponent has 3 or fewer Prizes left. ✅ the `prizesLeft` condition is now evaluated. Added rule: only into an opponent's hand of 4 or more, since below that, drawing 3 is no loss to them. It is still subject to the hand floor. Self-play results were unchanged (27/32/29/66 of 80).

## Lillie's Clefairy ex and techs
- Clefairy ex: bench it early against [N] decks (Fairy Zone). Otherwise it's the backup attacker when Alakazam falls short. ✅ see Matchup checks. Clefairy ex is Weak to Metal, so it stays off the Bench against Mega Excadrill unless there's a Pearl to attach (user's ruling).
- Lillie's Pearl goes on Clefairy ex. Genesect also takes a Tool (Pearl or Fan) to turn on ACE Nullifier. ✅ attach
- Genesect (user's rules, 2026-12-03). ✅ It's benched, and kept on the board, only while ACE Nullifier can work:
  - **The opponent hasn't used their ACE SPEC.** The `opponentAceSpecUsed` condition looks for an ACE SPEC in their discard pile or attached in play.
  - **There's a Tool it can take:** Handheld Fan, or a Pearl it may take.
  - **Tools:** Handheld Fan goes on Genesect first. A Pearl goes on it only where Clefairy ex won't attack (no big Pokémon Weak to [P]: so not Dragapult, Mega Lucario or Slowking), or when there's another Pearl for Clefairy (two in hand, or one already on it).
  - **Engine change:** the `count` condition's "in play" zone now includes attached Tools.
  - **1,000 games:** Mega Excadrill 42.5 (from 38.7), Mega Lucario 48.2 (47.7), Dragapult 43.9 (42.8). Mega Excadrill's +3.8 is at the threshold.
- Fezandipiti ex is benched only after a KO, for the draw. It never attacks. ✅
- Shaymin, Battle Cage and Nighttime Mine are matchup-gated: Shaymin vs damage snipers, Cage vs counter-placers, Mine vs Tera decks. Otherwise they stay in hand for size. ✅ see Matchup checks
- Handheld Fan: no special rule given (it works as Genesect's Tool).
- Elgyem (built 2026-12-03): benched only against Tera decks, and it gets 1 Psychic Energy once an Alakazam has its
  own. With Nighttime Mine in play, Tera attacks cost [C] more. When Alakazam and Clefairy ex have no Knock Out,
  and moving one Energy off the opponent's Tera Active takes away the strongest attack it can pay for (Phantom Dive
  down to Jet Headbutt, or Jet Headbutt down to nothing), Elgyem comes up and uses Slight Shift. It comes up
  through Teleporter, Run Away Draw or a retreat, and the promotion picks it in the middle of the bot's own turn.
  It does nothing through Mist Energy. The Energy goes to the Pokemon least able to use it. Self-play against
  Dragapult: 41.9 (was 42.3, within noise). It came up in only 6 of 1000 games, because it needs the Mine in
  play, a charged Elgyem on the Bench, and a disarmable Active together.

## Hand-size KO count (built 2026-12-03)
- KO count = HP left on the opponent's Active ÷ 20, rounded up. Damage counters ignore Weakness, Resistance and reduction.
- Once an Alakazam is in play, a card that doesn't refill the hand is played only if the hand stays at or above the KO count. That covers Basics, Items, Tools, Energy and evolutions without Psychic Draw. Always allowed: draw and search-to-hand Trainers, Enriching Energy, Psychic Draw evolutions, and the Energy the Active can't attack without.
- **Tuning finding:** gating while the hand is *below* the count lost games against Mega Lucario (27 → 17 wins of 80 in self-play). Its 340 HP needs 17 cards, so the bot stopped developing. The floor then held only while the KO was in hand. Self-play results, 80 games each, before → after: Mega Lucario 27 → 26, Dragapult 28 → 33, Mega Excadrill 24 → 26, Basic Box 63 → 64.
- **2HKO tier** (user rule: "aim for the 2HKO but not too much more, to play around Judge"): when the hand can't reach the KO count but reaches half of it (rounded up), it holds exactly that many. Below both, nothing is held (`handFloor`). Self-play, 80 games each: Mega Lucario 25, Dragapult 32, Mega Excadrill 27, Basic Box 66 wins. That's the same as the previous version, within noise.

## Rare Candy vs Kadabra (built 2026-12-03)
- `mayCandy` lets Rare Candy into Alakazam be played only when all of these hold:
  - the Active is an Abra that has been in play since before this turn;
  - it can pay Powerful Hand, using this turn's Energy attachment if needed;
  - the hand left afterwards reaches the KO count: hand − Candy − Alakazam + 3 from Psychic Draw, minus the Energy if one is needed.
- If Kadabra is in hand and Super Psy Bolt (30, doubled against Psychic Weakness) knocks out the Active, the bot evolves into Kadabra instead.
- Otherwise the Candy waits, and the line evolves through Kadabra (drawing at each step).
- The Candy goes on the Active Abra. Before this, the general bot treated Rare Candy as a search Item and held it "for later". For hand-attack decks, `mayCandy` alone now decides.
- Self-play, 80 games each: Mega Lucario 27, Dragapult 32, Mega Excadrill 30, Basic Box 67 wins. The previous version had 25 / 32 / 27 / 66.
- **Benched Abra** (user rule: "if the Active can easily retreat, like (Du)dunsparce or Abra TWM, Candy on a Bench Abra"): when the Active Abra doesn't qualify, `candyTarget` tries Benched Abra, most Energy first. A Benched Abra qualifies if the Active can step aside without spending a hand card: Run Away Draw (draws 3 more, counted toward the hand), Teleporter, or a retreat it can pay. After the Candy, `stepAside` moves the Active out of the way, and the promotion brings Alakazam up for the KO.
- Self-play with the Bench rule, 80 games each: Mega Lucario 27, Dragapult 32, Mega Excadrill 29, Basic Box 66. Unchanged, within noise.

## Missing features to build
1. Matchup conditions: the opponent has [N] / Tera / snipe or counter-placement cards.

## Setting up all game (2026-12-03)
User's instruction: Run Away Draw, Teleporter and recovery keep freeing the Bench, so the deck is always setting up, to draw more and do more damage.
- **Setup flag:** `settingUp` was already on for 100% of the bot's turns through turn 10 (probe over 180 games). The board (3 Alakazam lines, 2 Dudunsparce, Genesect, sometimes Clefairy ex) is rarely all in play, and Run Away Draw keeps reopening Dudunsparce's places. So nothing that keys on it turns off.
- **Where building did stop:** on 22% of turns the bot ended with Bench room and an Abra or Dunsparce in hand. The hand floor accounted for only some of those; 182 holds had no floor reason. They were all Dunsparce, kept off the Bench by two general rules:
  1. Open places are reserved for missing board pieces, so no "extra" Dunsparce goes down.
  2. Late in the game, a 70-HP non-attacker is a liability (an easy gust target).
- **`keepBenching: ['Abra', 'Dunsparce']`:** these are benched whenever there's room, under the hand floor, beyond what the board asks for. This handles (1).
- **Late-game Dunsparce, (2), not changed yet:** bypassing the liability rule cut the unexplained holds from 182 to 2 and raised the average Bench from 3.75 to 4.08. 1,000 games:

  | Variant | Mega Excadrill | Mega Lucario | Dragapult |
  |---|---|---|---|
  | Before | 37.9 | 48.5 | 42.0 |
  | `keepBenching` only (committed) | 38.7 | 47.7 | 42.8 |
  | plus late-game Dunsparce | 36.2 | 46.7 | 42.5 |

  The late-game part costs about 2 points against Mega Excadrill and Mega Lucario. That's within noise, but it matches the liability rule's reason.
- **User's decision:** bench Dunsparce late only while the opponent has more than 2 Prizes left (`keepBenchingLateAbove: 2`). The check that benching doesn't lose the game stays. 1,000 games, after the Genesect rules: Mega Excadrill 39.3 (from 42.5), Mega Lucario 49.2 (48.2), Dragapult 42.9 (43.9). Mega Excadrill's −3.2 is just under the noise threshold. Mega Excadrill has Mega Skarmory ex and Boss's Orders to snipe or gust a Benched Dunsparce for its Prizes, so it's the matchup to watch.
- **Refined by the user:** against decks that hit the Bench themselves, the threshold is higher: more than **3** Prizes. That covers attack damage to the Bench (`benchSnipers`: Mega Skarmory ex in Mega Excadrill, and Basic Box, Mega Lopunny, Slowking) and Dragapult ex's Phantom Dive. Elsewhere it stays at more than 2. The setting is now `keepBenchingLate: [{ above, when }]`, where the first entry that holds applies. 1,000 games: Mega Excadrill 42.4 (back from 39.3), Mega Lucario 49.2, Dragapult 42.3.

## Digging for the KO (built 2026-12-03)
- `drawsToCome` counts the cards the hand can still gain this turn, net of what's played for them:
  - Run Away Draw: +3 each;
  - Enriching Energy as the turn's attachment: +3;
  - an evolution with Psychic Draw onto something it can evolve: Kadabra +1, Alakazam +2;
  - the best Supporter: Dawn +2, Hilda +1.
- **Digging** is on when the hand is below the KO count but that gain reaches it. While digging:
  - the floor is the full KO count, so only cards that refill the hand are played on the way;
  - the turn's attachment goes early, to Enriching Energy, on a Dunsparce/Dudunsparce first, or on anything but Alakazam.
- Run Away Draw and Psychic Draw evolutions already dug before this, through the earlier rules.
- Tests cover a KO reached through each of Run Away Draw, Enriching, a Kadabra evolution and Dawn.
- Self-play, 80 games each: Mega Lucario 32, Dragapult 25, Mega Excadrill 22, Basic Box 66, N Zoroark 63, Hydrapple 44, Slowking 69. That's within noise of the previous version.

## Matchup checks (built 2026-12-03)
- **Clefairy ex:** benched early when the opponent's big Pokémon are Weak to [P]: Dragons through Fairy Zone, or by their own Weakness (Dragapult, Mega Lucario and Slowking among the 11 decks), or once an Alakazam is in play and the hand is short of the KO. `buildMainFirst` keeps Alakazam the main attacker.
- **Shaymin:** benched when an opposing attack damages Benched Pokémon without a Rule Box (`benchSnipers`: Ogerpon ex, Cacturne, Kyurem, Skarmory ex). Fezandipiti ex counts only once it is in play with Energy. Zeraora doesn't count, because it only hits Benched Pokémon ex.
- **Nighttime Mine:** played against Tera decks (Dragapult, Basic Box, Hydrapple), or to replace Pyroduct, Watchtower, Risky Ruins, Forest of Vitality, Area Zero Underdepths, Academy at Night or N's Castle. Gravity Mountain was not picked, so it isn't replaced.
- **Battle Cage:** played when Phantom Dive or Adrena-Brain could knock out a Benched Pokémon next turn (`benchCountersThreaten`), but not against Tera decks ("Mine always vs Tera"). Also played to replace a harmful Stadium when no Mine is in hand.

### Self-play: the holding-back rules cost games
80 games per matchup, wins (before matchup rules → with all of them):

| Opponent | Before | All rules | Clefairy + Shaymin benched freely (Stadium rules kept) |
|---|---|---|---|
| Mega Lucario | 27 | 24 | 30 |
| Dragapult | 32 | 25 | 28 |
| Mega Excadrill | 29 | 21 | 26 |
| Basic Box | 66 | 67 | 66 |
| N Zoroark | 66 | 65 | 70 |
| Hydrapple | 43 | 40 | 42 |

Ablation: removing only the Clefairy hold recovers Mega Excadrill (21 → 26) and Mega Lucario (24 → 30). Removing only the Shaymin hold recovers Dragapult by about 3. The Stadium rules and `buildMainFirst` alone change nothing against Dragapult. Holding Clefairy ex back is what loses, not benching it. Likely reasons: it's a 190 HP Basic that can attack, and it carries Lillie's Pearl. Shaymin: the user's ruling is that it matters only where it blocks Bench damage (Mega Skarmory ex in Mega Excadrill, and the other snipers). The rule stays as it is, and against Mega Excadrill it is already benched. The Dragapult difference (about 3 of 80) is read as noise. Clefairy ex, middle ground (user's choice): it is also benched, as a board piece, when Lillie's Pearl is in hand, but only if the hand floor allows. Benching it or attaching the Pearl never costs a Powerful Hand KO. Self-play, 80 games each: Mega Lucario 23, Dragapult 26, Mega Excadrill 23, Basic Box 68, N Zoroark 66, Hydrapple 41. That is about the same as the full hold, and still below benching it freely (30 / 28 / 26 against the first three). With only 2 Pearls, the condition rarely comes up.

Clefairy ex against Psychic Weakness (user's addition): the early bench now covers any opponent whose big Pokémon (ex or Stage 2) are Weak to [P], not just Dragons. That means Dragons through Fairy Zone (Dragapult ex), plus Mega Lucario ex and Annihilape (Slowking) through their own Weakness. Full Moon Rondo is attack damage, so it doubles. Powerful Hand places damage counters, which ignore Weakness. A new card selector, `weakness`, makes this possible. Self-play, 80 games each: Mega Lucario 31 (was 23; free benching gave 30), Dragapult 26, Mega Excadrill 23, Basic Box 68, N Zoroark 66, Hydrapple 41, Slowking 69 (no earlier measurement).

## Q&A from the user's game against Dragapult (2026-12-03, seed 3202539158, `logs/alakazam/`)
The bot replayed every decision of the user's won game. It disagreed with 29 of 50. About 17 of those were only a different order, which leaves 12 differences in strategy. The user's reasons:

1. **Holding the second Buddy-Buddy Poffin on turn 1:** against a slow opponent, a Poffin is worth more later. Played then, it would have brought out only 1 more Basic, or else been 20 damage kept in hand.
2. **The order of the Stadium, Telepathic and Hilda:** both are searches, so the order doesn't matter.
3. **Hilda for Dudunsparce + Psychic Energy:** to Run Away Draw that turn. A Rare Candy + Alakazam off it attacks that turn.
4. **Promoting Abra over Dunsparce:** more draws are still to come to find Candy + Alakazam, and Teleporter gets Abra out of the Active Spot.
5. **Holding Poké Pad:** it is a flexible search for whichever of Dudunsparce and Alakazam isn't drawn.
6. **Genesect + Lillie's Pearl:** to play around Unfair Stamp, which would have crippled the position (ACE Nullifier).
7. **Run Away Draw with Alakazam ready:** the bot's play (keeping Dudunsparce) was probably better.
8. **Poffin for one Basic:** probably the Bench was full.
9. **Boss's Orders on Fezandipiti ex:** another Knock Out would give the opponent 3 more draws (Flip the Script), so Fezandipiti ex is a priority. Meowth ex would be left alone. **The Benched Kadabra is kept unevolved** in case the opponent plays Judge: the Alakazam evolution and its Psychic Draw rebuild the hand next turn.
10. **Lillie's Clefairy ex with Energy:** the backup attacker in case of Judge.
11. **Evolving the Dunsparce with 20 damage:** a misplay. The one with 40 should evolve (the bot was right).
12. **Not evolving the second Alakazam on turn 11:** the same as 9.

**Bug found from item 9:** the bot never played Boss's Orders for a Powerful Hand Knock Out. Its damage estimate (`estimateAttackDamage`) counted only attack damage, and Powerful Hand places counters in an `after` hook, so every gusted target read as 0. Fixed with an `AttackEffect.counters` estimate, and `koPlan` takes the gust card out of the hand for gust lines. Screened at 1000 games: Mega Lucario 56.4 → 58.7 (better), Mega Excadrill 61.4 → 59.2 (worse), Dragapult 49.9 → 50.7 (no clear change).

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

Priced and left out: Dudunsparce with an Alakazam in hand (−2.7 ± 1.8, −0.4 ± 3.4), Clefairy ex over Kadabra with an
Alakazam in hand (−1.0 ± 2.4), Clefairy ex with no Energy (+1.2 ± 2.6), Dudunsparce at their last Prize (−8.9 ± 5.6, +9.1 ± 4.1).

300 paired games on fresh seeds (30000+), and once more with `replyLookahead` on for both sides:

| Matchup | Before | After | Difference | won→lost / lost→won | Difference with the look-ahead |
|---|---|---|---|---|---|
| Mega Excadrill | 50.7 | 52.3 | +1.7 ± 0.9 | 1 / 6 | +2.0 ± 1.0 (2 / 8) |
| Mega Lucario | 61.0 | 62.3 | +1.3 ± 0.8 | 1 / 5 | −0.7 ± 1.1 (6 / 4) |

So against Mega Lucario the live bot, which looks ahead, already had it. Puzzles: `alk-promote-*`.

## Testing
Focus on the three built opponents: Mega Excadrill, Mega Lucario and Dragapult. The standard check is **1,000 games each** on the same seeds (1000+), in parallel:

```bash
for o in "Mega Excadrill" "Mega Lucario" "Dragapult"; do PAR_DECK="Alakazam Dudunsparce" PAR_OPP="$o" node scripts/tune-par.mjs 1000 1000 4 "alakazam-${o// /_}" | tail -1; done
```

Each matchup takes about 1 minute. The standard error is about ±1.5 points, so the difference between two runs has an error of about ±2.1, and changes of about 4 points or more are real. 200 games (±3.3) proved too noisy: Mega Lucario seemed to slide from 39.0 to 34.5, but at 1,000 games the change was 39.1 → 38.0.

To compare against an earlier commit, run the same command in a `git worktree` of it (link `node_modules`).

Baseline (2026-12-03, after the Hilda and Enriching rules), 1,000 games each:

| Opponent | Win % | Going first | Going second | Prizes taken | Prizes given |
|---|---|---|---|---|---|
| Mega Excadrill | 32.1 | 37.6 | 26.6 | 2.67 | 4.06 |
| Mega Lucario | 38.0 | 38.4 | 37.6 | 3.15 | 3.68 |
| Dragapult | 34.7 | 37.0 | 32.4 | 3.03 | 3.55 |

## Decklist change (2026-12-04)

Out: Elgyem, Handheld Fan, 3 Nighttime Mine, Mist Energy, 1 Psychic Energy, the TWM Abra. In: 4th Abra, 2nd Lillie's Clefairy ex, 4th Hilda, 3rd Wondrous Patch, 3 Battle Cage (was 1), Air Balloon.

- The Elgyem, Mist Energy, Handheld Fan and Nighttime Mine rules above are removed (the strategy validator rejects cards not in the deck); the sections that describe them are history. (Mist Energy has since come back, 1 copy, and its rules in "Energy" with it.)
- **Air Balloon** is Genesect's Tool for ACE Nullifier (it counts in the bench gate, and goes on before a Pearl). It also goes on the Active when an attacker waits on the Bench and the Active can't pay the retreat.
- **Battle Cage:** played when Phantom Dive or Adrena-Brain could Knock Out a Benched Pokémon (now against Tera decks too), or to replace one of their harmful Stadiums.
- Once enough Abra are out, basic Psychic Energy is attached before Telepathic, so basics reach the discard pile for Wondrous Patch.
- Special Red Card only into a hand of 6 or more (was 4).
- Unchanged by decision: Abra target stays 3, Clefairy ex stays the backup attacker, Hilda keeps its priority.
- Boss's Orders is played only once the board is set up (`settingUp: false`), or, since 2026-12-24, past an Active that Powerful Hand does nothing to (below).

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
