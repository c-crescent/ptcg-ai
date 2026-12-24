# Roadmap

What the owner wants built next in the game itself, chosen on 2026-12-24 from a list of features missing for Standard play. Bot
work is tracked in `docs/ai/`. Drop an item when it ships (the changelog keeps it).

## Priorities

1. **Resume a game after a reload.** A refresh or a closed tab loses the game on the board, tournament games included.
2. **Match history and win rates.** Finished games are only kept when their log is exported by hand. Keep them all, with the
   record by deck, by matchup and by going first or second, and every game ready to replay.
3. **A tournament closer to a real one.** Swiss rounds with a top cut, a concede button, and a clock like Pokémon TCG Live's:
   each player has their own time, which runs only while they have a decision to make, and running out loses. It is tighter than
   a real event's, since nobody has to shuffle (owner, 2026-12-24). Deck lists are open both ways, as at real major events
   (owner, 2026-12-24): the bot already knows the player's, and the player gets a button to see the opponent's. Opponents are not
   drawn by their share of real events (owner, 2026-12-24). Default event: 32 players, 5 Swiss rounds, top 8 cut. **On hold:**
   not to be built until the owner has added more bots (owner, 2026-12-24).

1 and 2 share the saved recording of a game, so 1 comes first.

## Listed, not prioritised

- A full Standard legality check: imported decks with more than 4 copies of a card can start a game, and the four Japanese cards
  that aren't out in English yet (set `M7`) aren't marked.
- Practice tools: take back a move, play on from a turn of a replay, set up a position, test opening hands.
- Opponent decks for Dragapult Blaziken, Dhelmise and Talonflame Dusknoir.
- Card search by text, type, stage and set.
