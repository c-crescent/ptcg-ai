# Pokémon TCG rules: working summary

Source: the official web rulebook, `asc_rulebook_en.pdf` in the repo root (44 pages, "Last updated February 2026").
The PDF is git-ignored. This file is a **summary for implementers**, written from a text-only extraction of the
PDF (diagrams and card art were not seen). When this file and the PDF disagree, the PDF wins. When this file
and `rulings.md` disagree, `rulings.md` wins (it holds the owner's decisions and official rulings).

Page references are PDF page numbers (`p.N`).

---

## 1. Clarifications and rulings

Moved to [`rulings.md`](rulings.md): the owner's decisions and the official rulings, with their sources.

---

## 2. How to win (p.3, p.8, p.21)

A player wins by any of:
1. Taking all of their Prize cards.
2. Knocking Out all of the opponent's Pokémon in play (the opponent has no Pokémon left, e.g. no Benched Pokémon
   to replace a Knocked Out Active).
3. The opponent has no card to draw at the **beginning of their turn**.

- Being unable to draw because a **card effect** told you to draw is *not* a loss. Draw what you can and continue.
- **Both players can win at the same time** (e.g. one takes their last Prize while the other has no Bench to
  replace their Active). Then play a **tiebreaker game**: full setup again (6 Prizes, coin flip); the first player
  to take a Prize card (or otherwise have fewer Prizes remaining) wins. If you won in *two* ways and the
  opponent in only one, you win outright.

## 3. Zones (p.7)

- **Active Spot**: exactly one Active Pokémon per player. Only the Active Pokémon attacks. A player must always have one.
- **Bench**: up to **5** Pokémon (some card effects may raise this; the owner expects up to 8). Every in-play
  Pokémon that isn't Active must be on the Bench.
- **Hand**: 7 cards at start, hidden from the opponent.
- **Deck**: 60 cards, order unknown to everyone; counts are public.
- **Prize cards**: 6 cards set aside face down from the top of the deck during setup. Taking a Prize puts it into hand.
- **Discard pile**: face up, public. Knocked Out Pokémon and all attached cards go here.
- **Lost Zone**: out of the game for good (not recoverable, not playable).
- The in-play area is shared; each player has their own Active and Bench sections.

## 4. Setup (p.8, p.18)

1. Coin flip; the winner chooses who goes first.
2. Each player shuffles their 60-card deck and draws 7.
3. Each player must have a Basic Pokémon: put one face down as Active, and up to 5 more face down on the Bench.
4. **Mulligan** (no Basic in the opening hand): reveal the hand, shuffle it back, draw 7 again; repeat.
   - Both players mulligan: both reveal, then start over as normal.
   - Only one player mulligans: that player waits until the other has finished setting up, then mulligans until
     they have a Basic. After that, the other player may **draw one card per extra mulligan** the opponent took, and
     may bench any Basic Pokémon drawn this way.
5. Put the top 6 cards of the deck aside face down as Prizes.
6. Both players flip their Active and Benched Pokémon face up; the game begins.

## 5. Turn structure (p.9-15)

1. **Draw** a card (no card to draw = lose).
2. **Actions, in any order:**
   - A. Put Basic Pokémon from hand onto the Bench (any number, while there is room).
   - B. Evolve Pokémon (any number).
   - C. Attach **one** Energy card from hand to one of your Pokémon (once per turn).
   - D. Play Trainer cards (any number of Items and Pokémon Tools; **one Supporter** and **one Stadium** per turn).
   - E. Retreat the Active Pokémon (**once per turn**).
   - F. Use Abilities (any number; they are not attacks, so you can still attack afterwards).
3. **Attack**, then the turn ends. (Attacking ends the turn; do everything else first.)
4. **Pokémon Checkup** between turns.

First-turn restrictions:
- The **first player skips the attack step** on their first turn.
- **Neither player can evolve** a Pokémon on that player's first turn (unless a card says so).
- The **first player cannot play a Supporter** on their first turn.

### Evolution (p.11)
- Play an Evolution card from hand on top of the Pokémon it "Evolves from"; the Pokémon must have been in play
  **since the start of your turn** (not newly played this turn).
- A Pokémon cannot evolve twice in one turn, and cannot evolve on the turn it entered play.
- Works for Active or Benched Pokémon.
- The evolved Pokémon **keeps** attached cards and damage counters; it **loses** Special Conditions and
  effects of attacks.
- It cannot use the attacks/Abilities of its previous stage unless a card says so.
- The "Evolves from" name must match exactly (see names, section 9).

### Trainers (p.12)
- Do what the card says, obey the rule printed on it; most are discarded afterwards.
- **Supporter**: one per turn. **Item** and **Pokémon Tool**: unlimited. A Tool is attached to a Pokémon;
  **one Tool per Pokémon**.
- **Stadium**: stays in play; only one Stadium in play at a time (shared between both players); a new one
  **discards the old one** and ends its effects; you cannot play a Stadium with the **same name** as the one
  in play; one Stadium per turn.

### Retreat (p.12)
- Discard Energy from the Active Pokémon equal to its Retreat Cost (no cost listed = free), then swap with a
  Benched Pokémon. Damage and attached cards stay with each Pokémon.
- **Asleep or Paralyzed Pokémon cannot retreat.**
- Moving to the Bench (retreat or otherwise) clears Special Conditions and attack effects.
- You may still attack with the new Active Pokémon after retreating.

### Attacking (p.13-14, p.19-20)
Steps: (A) check you have the Energy and announce the attack; (B) apply effects that alter or cancel it;
(C) if Confused, flip for it (tails: attack fails, 3 damage counters on the attacker); (D) make required choices;
(E) do what the attack requires (e.g. coin flips); (F) apply pre-damage effects, deal damage, then other effects.

- Energy cost: typed Energy must match exactly; Colorless can be paid with any Energy; a cost of 0 needs nothing.
- Anything on the card that is not an Ability or similar is an attack (even one that deals no damage).

**Damage calculation order:**
1. Base damage (apply ×, −, + from the attack text). Attacks that "place damage counters" skip all later steps.
2. Effects on the attacker (Trainer cards, earlier attack effects such as "+40 before Weakness"). Stop if base
   damage is 0.
3. Add the defender's **Weakness** if it applies (usually ×2).
4. Subtract the defender's **Resistance** if it applies (usually −30).
5. Effects on the defender (Trainer/Energy cards, Abilities such as "takes 20 less damage").
6. Place 1 damage counter per 10 damage. Damage ≤ 0 places none.

- Weakness and Resistance apply **only to the Active Pokémon**, never to the Bench.
- Dual-type attackers: Weakness is checked against either type, then Resistance.

**Knock Out:** a Pokémon with damage ≥ HP is Knocked Out. It and all attached cards go to its owner's discard pile.
The opponent takes Prize card(s) (see section 8). The owner chooses a new Active from the Bench; if they cannot,
the opponent wins. An attack can hit several Pokémon (even the attacker), so check every affected Pokémon.

## 6. Pokémon Checkup (p.15)

Happens after each turn, in this order: **Poisoned → Burned → Asleep → Paralyzed**. Ability/Trainer effects that
say "between turns" or "during Pokémon Checkup" are also applied here: either all Special Conditions first and
then other effects, or the reverse, but **never interleaved**. After both players' checks, Pokémon with no HP
left are Knocked Out (replacement Active chosen; the opponent takes Prizes). Then the next turn starts.

## 7. Special Conditions (p.15-16)

Only an **Active** Pokémon can have them. Moving to the Bench or evolving removes all of them.

| Condition | Effect |
|---|---|
| **Asleep** | Cannot attack or retreat. At checkup, flip a coin: heads, it wakes up. |
| **Burned** | At checkup, place **2** damage counters, then flip: heads, recovers. |
| **Poisoned** | At checkup, place **1** damage counter. Stays until removed. |
| **Paralyzed** | Cannot attack or retreat. Recovers at checkup **after its owner's next turn**. |
| **Confused** | Before attacking, flip a coin: tails, the attack fails and the Pokémon puts **3** damage counters on itself. Not checked at checkup. |

- Asleep, Confused and Paralyzed are mutually exclusive: the most recent of those replaces the others.
- Burned and Poisoned are independent markers and stack with the others (e.g. Burned + Paralyzed + Poisoned).
- A Pokémon can't be Burned or Poisoned twice; a new one replaces the old.
- Only Asleep and Paralyzed prevent retreating.

## 8. Prize values when Knocked Out (p.23, p.26-39, p.42-43)

| Pokémon | Prizes the **opponent** takes |
|---|---|
| Ordinary Pokémon | 1 |
| Pokémon ex (includes Tera ex) | 2 |
| **Mega Evolution Pokémon ex** | **3** |
| Pokémon V, VSTAR, -EX, -GX | 2 |
| VMAX, TAG TEAM, V-UNION | 3 |

## 9. Names, decks and card classes

**Names (p.21):** an owner or form prefix is part of the name (Alolan Meowth ≠ Meowth ≠ Rocket's Meowth;
Iono's Tadbulb ≠ Tadbulb). The "ex" suffix is part of the name (Miraidon ≠ Miraidon ex). A card level is not.
Evolution requires an **exact** "Evolves from" name match.

**Deck building (p.22):** exactly **60** cards; at most **4** cards of the same name (Basic Energy excepted); at
least **1 Basic Pokémon**. Extra limits: **one ACE SPEC** card per deck (total, not per name); **one Radiant**
Pokémon; **one of each Prism Star** card.

**"Up to" vs "any amount" (p.21):**
- "Up to X" in an *attack* effect: any number from 0 to X.
- "Up to X" in a Trainer/Ability effect: any number from 1 to X.
- Open-ended deck/discard searches for any card: must choose at least 1.
- "Any amount" / "any number": 0 is allowed.

**Drawing/looking at more cards than the deck has (p.21):** draw/look at what is there and continue.

**Mega Evolution Pokémon ex (p.23), relevant to the opponent decks:** no special play rules (unlike the old
Mega Evolution Pokémon-EX that ended the turn). They can be Basic, Stage 1 or Stage 2 and follow normal
evolution rules (e.g. Mega Gardevoir ex evolves from Kirlia; Mega Kangaskhan ex is a Basic). They count as
Pokémon ex for card effects. Knocked Out: 3 Prizes.

**Tera Pokémon ex (p.27):** all attack damage to them is prevented while they are on the Bench (both players'
attacks). 2 Prizes.

**Trainer's Pokémon (p.24):** the Trainer name is part of the name, so Iono's Bellibolt ex evolves only from
Iono's Tadbulb.

**Other mechanics (appendices 8-28)**, low priority until cards using them are needed: VSTAR/GX Power once per
game, V-UNION (four pieces on the Bench together), BREAK, Radiant, Fossils (Item cards played as Basic Pokémon),
Restored Pokémon (not Basic, only via their Fossil card), Prism Star (to Lost Zone instead of discard),
Technical Machines, Ancient Traits, Team Flare Hyper Gear, Team Plasma. Older -EX / Mega -EX / -GX content in the
rulebook is for reference only.

---

## 10. Card data (`src/cards/cards.json`)

Pipeline: `npm run fetch-cards` (Limitless -> `data/cards.json` + `cards.db`) and `npm run fetch-card-extras`
(TCGdex -> `data/card-extras.json`, cached and re-runnable) feed `npm run build-cards`
(`scripts/build-card-data.mjs`), which writes `src/cards/cards.json`. 1,121 cards. Tests: `src/cards/data.test.ts`.

**`CardDef` fields now available** (`src/engine/types.ts`): `id, name, supertype, subtypes, hp, type, weakness,
resistance, retreat, attacks, text, provides, imageUrl` plus:
- `evolvesFrom`: exact name of the card it evolves from. Present on every Stage 1/Stage 2 Pokemon and on Mega ex
  that evolve (a Mega ex evolves from whatever the base Pokemon evolves from, e.g. Mega Abomasnow ex from Snover).
  Basic Pokemon (including Basic Mega ex such as Mega Kangaskhan ex) have none. TCGdex lacks this on 30 cards from
  the newest sets (DLR, 30C); the fetch script fills them from other printings with the same name, accepting a value
  only if every printing agrees (`evolveFromSource` in `data/card-extras.json` records where it came from).
- `prizeValue` (Pokemon only): 3 for `Mega ... ex`, 2 for `... ex`/`... EX`, otherwise 1.
- `abilities`: `{ name, effect }[]`, every Ability on the card. Limitless' single ability is kept verbatim; TCGdex
  adds any extra or missing ones (energy symbols normalised to `[W]`, HTML stripped). `text` still contains them
  as `Name: effect`.
- `tags`: `ex`, `EX`, `Mega`, `Tera`, `ACE SPEC` (Pokemon, Trainers and Energy as applicable).

**Still missing:**
- 7 cards could not be fetched from either source and are absent from the data:
  M7-30 Mega Absol Z ex, M7-57 Mega Lucario Z ex, M7-60 Varoom, M7-61 Revavroom, M7-74 Bonding Sash,
  M7-75 Korrina's Determination, MP-143 Lida (see `data/cards.failures.json`). Retry `npm run fetch-cards` later.
- SP-296 Champions Festival has no TCGdex extras (set code not resolved); it is a Stadium and has all Limitless data.
