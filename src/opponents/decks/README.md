# Opponent decks (handpicked)

This folder holds the curated opponent decks shown in the Play menu's opponent
selector. **One `.txt` file per deck.**

## Conventions

- **Filename = opponent deck name.** `charizard-ex.txt` → shows as `charizard-ex`.
  (Use hyphens/spaces; avoid characters that are awkward in filenames.)
- **Contents = a standard deck list**, the same format the app imports/exports:

  ```
  Pokémon: 20
  4 Abra TWM 80
  ...

  Trainer: 8
  4 Ultra Ball SVI 196
  ...

  Energy: 32
  10 Fire Energy SVE 2
  ...

  Total Cards: 60
  ```

- Each card line is `quantity Name SET number`. Section headers and
  `Total Cards: …` are ignored by the parser.
- A printing that isn't in the card data is replaced by a card of the same name
  (from the same set if there is one). Lines naming no known card are left out,
  and a deck that ends up short of 60 cards is replaced by the starter deck in
  a game. `npm test` fails if a deck here doesn't import all 60 cards, or if a
  substitute had to be guessed between different cards of one name.
- `asc/` has the ten decks of the ASC format, the owner's list. Both players pick from them, and a deck's name
  may not be used in both folders.
- Add or remove files to curate the list. No code changes needed.

## AI configuration (optional)

`ai-profiles.json` (in `src/opponents/`) is the master AI config. It holds a
list of entries, each with a `deckName` matching the deck filename (without
`.txt`). A deck with **no entry** uses the **standard AI**.

```json
{
  "version": 1,
  "decks": [
    {
      "deckName": "Mega Rayquaza",
      "profile": "standard",
      "instructions": [],
      "params": {}
    }
  ]
}
```

Fields are placeholders — the concrete AI parameters will be defined later:

- `deckName` — matches the deck filename (without `.txt`).
- `profile` — named AI behaviour (default `"standard"`).
- `instructions` — free-form notes/instructions for the AI.
- `params` — arbitrary tuning object.

## AI performance testing

- Never play test games with a deck that has no bot plan of its own, on either side (`hasCustomPlan` in
  `src/ai/strategy/decks.ts`; see `CLAUDE.md`).
- Current win rates: `docs/ai/tournament-standings.md`.

## Loading

`src/opponents/index.ts` is the master importer. It globs `decks/*.txt` at build
time and merges each deck with its AI override from `ai-profiles.json`,
exporting a typed `OPPONENT_DECKS` list.
