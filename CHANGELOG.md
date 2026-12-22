# Changelog

What's new in each version of the game. Newest changes are at the top.

## [Unreleased]

### Improved

- **The bot thinks ahead.** Before it promotes a Pokémon, attaches its Energy, attacks or ends its turn, the bot now plays out
  your likely reply and changes its mind when another move clearly holds up better. It can take up to about 3 seconds over a
  move.
- **Alakazam Dudunsparce.** The bot picks its next Active Pokémon better: one that can attack right away, a charged Lillie's
  Clefairy ex against Mega Lucario ex, or Dudunsparce to draw when no Alakazam is in hand.
- **Basic Box.** The bot counts Teal Dance and a fuller Bench toward its Knock Outs, takes the Energy its attackers need with
  Crispin, and powers up a big attack instead of settling for Sob or Burst Roar.
- **Dragapult.** The bot plays Rosa's Encouragement or Crispin before it retreats, so it no longer misses a Phantom Dive it
  could have used that turn.
- **Ethan's Typhlosion.** The bot finds its Energy sooner, draws with Fezandipiti ex after each Knock Out, and no longer benches
  it when it would hand you your last 2 Prizes while something safer can fill the Bench.
- **Rocket's Honchkrow.** The bot goes and gets a Honchkrow with Team Rocket's Petrel and Poké Pad when it can attack that same
  turn, draws with Ariana before it switches with Giovanni, and no longer throws away the Supporters its attack needs.
- **Slowking.** The bot finds more of the turns where it can put a Pokémon on top of its deck and copy its attack for Prizes,
  and no longer throws those cards away first. A Confused Slowking steps out and back in before it attacks when it can.
- **Last stand.** With one Pokémon left that is about to be Knocked Out, the bot uses Boss's Orders to buy a turn instead of
  passing.

## [0.3.0] - 2026-12-07

### New

- **Rocket's Honchkrow.** A new opponent deck, played by the bot with a game plan of its own. It sets up with Team Rocket's
  Murkrow, saves Supporters to power Honchkrow's Rocket Feathers, and uses Giovanni, Transceiver, Roto-Stick, Miracle
  Headset and Brave Bangle to reach Knock Outs.

### Improved

- **Smarter bot decks.** The bot's plans for Dragapult, Mega Excadrill and N's Zoroark were tuned.
- **Attacks whose damage varies** now show in the Pokémon's popup what they would do right now, or the range when it is
  decided while attacking.
- **History log.** It now names the cards that are discarded, such as the Energy paid to retreat.

## [0.2.0] - 2026-12-04

### New

- **Every card now works.** The last cards that did nothing when played are built: all Trainers, attacks and Abilities in
  the card data now have their effects. That covers Energy that moves or attaches in new ways, Abilities that place or heal
  damage counters, Abilities that protect Pokémon, Abilities that change HP, Retreat Cost, attack costs and damage, Abilities
  that block attacks or stop the opponent playing Items, Tools or Pokémon, and a handful of one-off Abilities.
- **Hand and setup Abilities.** Abilities that work from your hand (such as Klinklang's) can be used from the hand, Cinderace
  can start in the Active Spot, and Eevee, Luxio and Eevee ex can evolve earlier or into more Pokémon, as their cards say.
- **Bot decks with their own plan.** The bot plays Alakazam and Zoroark decks with a game plan of their own, and its plans for
  existing decks were tuned.
- **Replay Menu**. Feed an exported game log to view it from both sides at any point.
- **See the bot's hand.** Turn on "Show bot's hand" in the game menu to see the cards the bot is holding, next to
  the End Turn button. It's meant for testing, so you can check why the bot plays the way it does. The setting is
  remembered next time you open the game.
- **Save a game's history.** The History panel has an Export button that downloads the whole game as a text file:
  the decks, who won, and everything that happened each turn. Handy for sharing a game or talking through the bot's
  moves.
- **Browse the bot decks in the deck builder.** All the opponents' decks are now in the deck builder's deck menu.
  You can look through them but not change them. To make your own version, click "Copy to my decks".
- **"Custom AI" badge.** In the opponent list, decks where the bot has its own game plan (Dragapult, Mega
  Excadrill and Mega Lucario so far) are marked, so you know which ones play smarter.
- **Turn indicator.** A label above the End Turn button shows whose turn it is ("Your turn" in blue, "Opponent" in
  amber) and the turn number.

### Changed

- **Dawn, Hilda and Adventure Lantern search in one go.** Like Secret Box, you now pick everything from a single
  search window (one of each kind the card asks for) instead of going through two or three searches in a row.
- **A consistent look everywhere.** The menu, Play screen, deck builder and pop-ups now look like the game board.
  The menu is smaller and tidier, you start a game with a "Battle" button, and the menu and log buttons on the board
  are toned down so End Turn stands out.
- **History is grouped by turn,** with the newest turn first, so it's easier to follow.
- **The "go first or second?" prompt** now looks like the game's other prompts.

### Fixed

- On short screens, such as a phone held sideways, the setup instructions no longer cover the card counts and the
  Ready button.

## [0.1.0] - 2026-12-02

The first release: play the Pokémon TCG in your browser against computer opponents.

### New

- **Full game rules**: setup and mulligans, attacking, Weakness and Resistance, Special Conditions, retreating,
  evolving, Knock Outs, Prize cards, winning, and sudden-death tiebreakers.
- **11 opponent decks** based on real tournament decks: Mega Rayquaza, Mega Excadrill, Alakazam Dudunsparce,
  Dragapult, Basic Box, Hydrapple, Mega Lopunny, Mega Lucario, Slowking, N Zoroark and Ethan's Typhlosion.
- **Every card in those decks works**, including tricky ones: searching your deck, choices for either player,
  effects that last into later turns, Pokémon Tools, Stadiums you can use, copying attacks, placing damage counters,
  and Special Energy.
- **Computer opponents** that plan their turns, work out how to take Prize cards, and avoid wasting cards. Mega
  Lucario, Mega Excadrill and Dragapult each have their own game plan. Dragapult was trained up to win about 60% of
  its games against Mega Lucario (from 51%).
- **Playing the game**: drag and drop cards, a carousel for searching your deck, clear prompts when you need to
  choose something, damage numbers and animations, a History log, a "Play again" button, and a layout for phones
  held upright.
- **For developers**: automated tests that play whole games bot against bot, a browser test, scripts to update the
  card data, a tool for tuning the bots, and automatic publishing to GitHub Pages.

[0.1.0]: https://github.com/c-crescent/ptcg-ai/releases/tag/v0.1.0
