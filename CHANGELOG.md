# Changelog

All notable changes to this project are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- **"Show bot's hand"** in the game menu (testing aid, remembered between visits): the bot's hand face up in a
  the empty space right of the End Turn button, to check its decisions.
- **Export the history log**: an Export button in the History panel downloads the game as a text file (seed,
  deck names, winner, then every turn), to share test games and discuss the bot's play.
- **Turn indicator** above End Turn: "Your turn" (blue) or "Opponent" (amber) with the turn number.
- **Shared UI styles** taken from the play board (panels, card zones, section labels, buttons, icon buttons, inputs,
  list rows) in `src/index.css`, with `ink` and `surface` colours in the Tailwind config.

### Changed

- **History log grouped by turn**: "Setup", then "Turn N — You / Opponent" headings, newest turn first.
- **Interface restyled around the play board**: the menu, Play screen, deck builder and popups use the board's
  panels, buttons and text sizes. The menu is a compact sidebar, the Play screen has a "Battle" button, and the
  corner menu and log buttons are quiet icon buttons so End Turn stands out.
- **Coin-flip prompt** ("go first or second") matches the other prompt bars.

### Fixed

- Setup instructions no longer overflow onto the pile counts and the Ready button on short (landscape phone)
  screens.

## [0.1.0] - 2026-12-02

The first versioned release: a playable Pokémon TCG game in the browser against bot opponents.

### Added

- **Game and rules engine**: a pure, deterministic rules engine (setup, mulligans, turns, attacks, Weakness and
  Resistance, Special Conditions and the Checkup, retreat, evolution, Knock Outs, Prize cards and win conditions,
  tiebreakers).
- **Card effects** for every card in the 11 opponent decks: deck searches, choices for either player, effects that
  last until a later turn, passive modifiers, Pokémon Tools, activated and Legendary Stadiums, copied attacks, attacks
  that damage chosen Pokémon, damage counters, Special Energy (Prism, Growing Grass, Boomerang, and others),
  Area Zero Underdepths and Abilities switched off.
- **Opponent decks** (11), taken from tournament lists: Mega Rayquaza, Mega Excadrill, Alakazam Dudunsparce,
  Dragapult, Basic Box, Hydrapple, Mega Lopunny, Mega Lucario, Slowking, N Zoroark and Ethan's Typhlosion.
- **Ethan's Typhlosion** deck with its effects: Ember, Bonded by the Journey, Buddy Blast, Zapping Draw, Victory
  Cheer, Ethan's Adventure, Redeemable Ticket and Brave Bangle. It plays with the generic bot for now.
- **Bot**: a generic strategy (prize mapping, sequencing, dead-card handling, open deck lists) that runs in a Web
  Worker, with a main-thread fallback. Deck-specific plans for Mega Lucario, Mega Excadrill and Dragapult; the
  Dragapult plan was tuned against Mega Lucario from 51.1% to about 60% wins.
- **Interface**: drag and drop, deck search carousel, prompt bars for choices, damage display and animations, bot
  animation delay, History log (coin flips, Checkups), game menu with Play again, and a layout for portrait screens.
- **Tooling**: Vitest test suite with bot-vs-bot games, headless smoke test, card-data build scripts, a parallel
  self-play runner for matchup tuning, GitHub Actions and GitHub Pages deployment.

[0.1.0]: https://github.com/c-crescent/ptcg-ai/releases/tag/v0.1.0
