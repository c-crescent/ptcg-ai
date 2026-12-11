# Dragapult bot vs Mega Garchomp Z, seed 3177510966 (lost, player won at turn 13)

Replay: `node scripts/replay.mjs <log> <turn>`. Status: OPEN = not fixed, no test yet.

| # | Turn | Misplay | Why it matters | Status |
|---|------|---------|----------------|--------|
| 1 | 8 | Dragapult ex active, hand held Crispin + Fire Energy. Played Boss's Orders (Gible) + Jet Headbutt 70 instead of Crispin -> Phantom Dive (200 + 6 counters, Boss and Crispin are both Supporters, so one or the other). | Gible KO = +1 Dragon in the player's discard, Dragon Avenger 300 -> 330 = exactly Dragapult ex's HP. Without it, ex survives and Phantom Dives next turn. KO of a 1-prize Gible also gave the player Garchomp's attacker back-up. | OPEN |
| 2 | 6 | Boss x2 in hand, Gabite (Water attached) on the bench and Mega Garchomp Z ex in the player's hand. Bot never gusted/targeted Gabite; Dragon Headbutt KO'd the active Gible and the player promoted Gabite and evolved. | Gabite is the only route to the deck's one attacker. Evolution-line denial is not in the target scoring. | OPEN |
| 3 | 6, 8, 10 | Bot KO'd Gible, Gible, Tatsugiri. Dragon Avenger = 30 x Dragon Pokemon in the player's *own* discard, so every Dragon KO'd feeds it. | Targeting should discount KOs of Dragon Pokemon against this attacker (value of the KO < prize value). | OPEN (needs a switch, effect on win rate unclear) |
| 4 | 2 | Ultra Ball discarded Buddy-Buddy Poffin + Meowth ex with one Dreepy in play, then Lillie's shuffled the hand away. Poffin should have benched 2 basics first. | Two fewer Dreepy by turn 4, Drakloak/Dragapult line a turn slower. | OPEN |
| 5 | 12 | Played Buddy-Buddy Poffin with no legal target ("took no cards"). | Wasted a card; harmless here. Turn 12 itself was lost (Garchomp one-shots anything). | OPEN, minor |

Not misplays: T4/T10 Crushing Hammer, T6 Munkidori Adrena-Brain KO of Tatsugiri, T10 Night Stretcher for Dragapult ex.
Next: fix 1 and 2 first (tuning-method step 3), test as rows in the Dragapult strategy test, verify with a 300-game paired batch vs Mega Garchomp Z.

## Update (owner's reading of the game)
Biggest misplay, turn 4/6: `tutorEvolution` (bot.ts) evolved only Benched Pokemon, before the general loop that tries the Active first, so the Active Dreepy holding Psychic + Fire stayed a Dreepy and died as a Drakloak with both Energy on turn 7. FIXED: it tries the Active too (ordered by `benchFirst`); test in dragapult.test.ts.
- Turn 12 Fezandipiti ex: `mayExpose` (needs.ts) blocked the 2-Prize Fez on their last Prize even though the Active falls anyway. FIXED (`activeFalls`); test.
- Turn 8 (#1): `energyForKnockOut: true` for Dragapult (was switch `dragapultCrispinKo`, now default). Replay turn 8 plays Crispin + Phantom Dive, Boss kept. NOT MEASURED.
- Turn 2 (#4): Buddy-Buddy Poffin kept from Ultra Ball while setting up (turn <= 3). Replay plays Poffin first. NOT MEASURED.
- #2, #3 (Gabite denial, Dragon feeding): not touched.
