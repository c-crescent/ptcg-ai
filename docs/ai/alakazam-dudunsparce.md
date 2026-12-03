# Alakazam Dudunsparce: bot assumptions

From the bootstrap Q&A (2026-12-03). The deck list is `src/opponents/decks/Alakazam Dudunsparce.txt`. The plan is
`src/ai/strategy/alakazam.ts`. **Status** shows whether the current strategy schema covers each rule
(✅ in the plan, ⚠️ partly, ❌ needs new bot code).

## Core loop
| # | Assumption | Status |
|---|---|---|
| 1 | Main attacker: Alakazam (Powerful Hand, 20 per card in hand). Secondary attacker: Lillie's Clefairy ex. | ✅ |
| 2 | Turn-2 board: 2 Abra lines + 2 Dunsparce, but keep benching Abra past 2. Dudunsparce clears itself off the Bench (Run Away Draw), so the room comes back. | ✅ board |
| 3 | **Hoard the hand**: play only what setup or the Knock Out needs. There is no hand-size floor during setup, because the Psychic Draw evolutions refill the hand. | ❌ needs a hand-size (KO count) model |
| 4 | Rare Candy: use it right away, but only if the hand left afterwards still takes a KO. Prefer Kadabra when Kadabra's Super Psy Bolt (30) takes the KO itself (on Budew, for example). | ❌ |
| 5 | Run Away Draw: use it only when the hand is short of the KO count. | ❌ (depends on 3) |
| 6 | No KO this turn: dig with draw (Run Away Draw, Enriching, Psychic Draw) to reach the KO count, then attack. | ❌ (depends on 3) |
| 7 | Dudunsparce never attacks (Land Crush). | ✅ |

## Starting Active and pivoting
- Dunsparce starts Active. It evolves into Dudunsparce, and Run Away Draw clears it off the Active, so no Energy is spent retreating. ✅ setupActive
- Abra TWM (Teleporter): when no Dunsparce is there to pivot, Teleporter shuffles the Active Abra back into the deck so a Benched Pokémon comes up, again without paying a retreat. ⚠️

## Energy
- Telepathic Psychic Energy goes on Abra on turn 1 and fetches 2 Abra. ✅ attach
- Mist Energy goes on Alakazam. ✅ attach
- Enriching Energy goes on Dunsparce/Dudunsparce to draw 4, especially once an Alakazam already has its [P]. Run Away Draw shuffles Enriching back into the deck, so it can be drawn and played again. ✅ attach (partly)
- Hilda fetches Enriching early for the draw when an Alakazam already has Energy. ⚠️
- Night Stretcher is for getting an Energy back. ⚠️

## Supporters and Items
- Dawn and Hilda are both setup cards: each fetches whatever is missing. Dawn gets Alakazam-line pieces and Fezandipiti ex. Hilda gets Dudunsparce plus Enriching (or other Energy). Pick the targets that complete the setup fastest. ⚠️ generic search
- Boss's Orders: gust Prize-efficient targets (a 2-Prize ex, or a setup piece such as Budew, Dreepy or Drakloak), but only when the KO still happens after playing Boss (it costs 1 card, so 20 damage). ❌ (depends on 3)
- Sacred Ash: play it when 3 or more Alakazam-line pieces are in the discard pile. ❌ condition (count on discard exists, needs a selector for the line)
- Special Red Card: play it when the opponent has 3 or fewer Prizes left. ❌ (the `prizesLeft` condition isn't evaluated by the bot yet)

## Lillie's Clefairy ex and techs
- Clefairy ex: bench it early against [N] decks (Fairy Zone). Otherwise it's the backup attacker when Alakazam falls short. ⚠️ ([N]-matchup condition missing, so it is not gated yet)
- Lillie's Pearl goes on Clefairy ex. Genesect also takes a Tool (Pearl or Fan) to turn on ACE Nullifier. ✅ attach
- Genesect is always benched early. ✅ board
- Fezandipiti ex is benched only after a KO, for the draw. It never attacks. ✅
- Shaymin, Battle Cage and Nighttime Mine are matchup-gated: Shaymin vs damage snipers, Cage vs counter-placers, Mine vs Tera decks. Otherwise they stay in hand for size. ❌ needs matchup conditions
- Elgyem and Handheld Fan: no special rule given (Fan works as Genesect's Tool).

## Missing features to build
1. A **hand-size KO model**: the number of cards Powerful Hand needs (target HP ÷ 20, rounded up), with plays gated so the hand stays at or above it (rules 3–6 and Boss).
2. Matchup conditions: the opponent has [N] / Tera / snipe or counter-placement cards.
3. Evaluating `prizesLeft` (Special Red Card).
4. A Rare Candy vs Kadabra check (rule 4).
