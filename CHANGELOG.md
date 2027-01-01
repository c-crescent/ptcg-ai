# Changelog

What's new in each version of the game. Newest changes are at the top.

## [Unreleased]

### New

- **The ASC format.** A switch on the Play and Tournament screens goes back to the format before Delta Reign, last played at Regional
  Orlando 2026. You and the bot each play one of ten decks from that event: Charizard Pidgeot, Dragapult Dusknoir, Froslass Munkidori,
  Gardevoir, Gholdengo Lunatone, Grimmsnarl Froslass, Joltik Box, Mega Absol Box, N's Zoroark and Raging Bolt Ogerpon. The bot has a
  game plan of its own for each. Your own decks stay in Delta Reign.

### Changed

- **Everything is easier to read.** Small and faint text is larger and brighter on every screen. In a Pokémon's popup, attacks and
  Abilities you can't use right now are no longer dimmed, so you can read your opponent's cards as easily as your own.
- **One look on every screen.** Headings, buttons, tabs, menus, lists and close buttons are now the same everywhere, the Tournament
  screen included. The control you are on with the keyboard has a gold outline.

### Fixed

- **Phones held sideways:** a Pokémon's popup shows its Abilities and attacks (they had no room), and End Turn fits its button.
- **Attaching several Energy:** the prompt's text is no longer squeezed into a narrow column, and on a phone held sideways it no
  longer runs off the left of the screen.
- **Deck editor:** the card counter no longer covers Undo while you rename a deck.
- **Log:** "Each player shuffled their hand" no longer reads "Each You".
- **The bot playing Basic Box no longer stops to think.** With an Ultra Ball in hand it could take a minute over one move. It plays the
  same moves, now in a few seconds at most.
- **Basic Box makes fewer silly moves.** It uses Passimian to get through Crustle, where its other attackers do no damage, keeps Cyrano
  for turn 2, looks for its attackers before it attaches Energy, and doesn't offer a weaker Pokémon for the last Prize.
- **Dhelmise wastes less Energy.** With the wrong Pokémon stuck in front, the bot finds Latias ex for a free retreat instead of
  discarding the Energy it just attached.
- **Vibrava:** Sand Spray costs 1 Grass and 1 Fighting Energy, as printed.

## [0.6.0] - 2026-12-25

### New

- **Swiss tournaments.** Play an event like a real one: 32 players, 5 Swiss rounds, then a best-of-3 knockout of the top 8. There
  are 16 and 8 player events too. The Tournament screen shows the standings, the pairings and your matches, and the other matches
  are played while you play yours. With 32 players every bot deck with a game plan of its own is in the field at
  least once; the smaller events have no repeats. The other players go by gamer tags,
  with their deck beside it. You can drop out and still see who wins. The 8-deck
  knockout is still there as the quick option.
- **A match clock.** In a Swiss event you have 25 minutes for a best of 3, or 20 for a single game. As in Pokémon TCG Live, your
  time runs only while you have a decision to make, and at zero you lose the match. You can switch it off when you start.
- **Concede.** The game menu on the board has a Concede button. In a Swiss event, giving up an unfinished game also counts as a
  loss.
- **Your opponent's deck list.** In a tournament you can open it from the Tournament screen and from the game menu.
- **Resume a game.** Reload or close the page in the middle of a game and it is still there: the Play screen, or the Tournament
  screen for a tournament game, offers to resume it at the same move, even on the bot's turn. Watching a replay or opening
  another screen no longer costs you the game either.
- **Match history.** Every game you play is kept in your browser, with your win rates by deck, by matchup and by going first or
  second. Watch any of them as a replay, or export them all to a file and import it on another device. It is on the History
  screen, which replaces Replay; exported logs still open there, under From a log.
- **Tournament.** Take your deck into an 8-player knockout bracket against bot decks that have a game plan of their own.
  Matches are a single game or best of 3, and the other matches are played alongside yours. In a best of 3, the loser of the
  last game chooses who goes first in the next.
- **New opponent deck: Mega Sharpedo.** Mega Sharpedo ex steps back into Tatsugiri to find a Supporter, then Pecharunt ex brings it
  up again, Poisoned, to hit for 270 or more. It has a game plan of its own, so it also joins the tournament.
- **New opponent deck: Starmie Froslass.** Mega Starmie ex attacks early for one Energy and also hits the Bench, while Snorunt
  threatens to become Mega Froslass ex, which hits harder the more cards you hold. It has a game plan of its own, so it also
  joins the tournament.
- **New opponent deck: Dhelmise.** The bot fills its own discard pile with Hide 'n' Sneak Pokémon, then hits for 170 every turn
  with Dhelmise, which needs only one Energy and gives up only 1 Prize. It has a game plan of its own, so it also joins the
  tournament.
- **New opponent deck: Crustle.** A wall deck: Crustle takes no damage from Pokémon ex, and the bot heals it and holds on until
  you run out of attackers or cards. It has a game plan of its own, so it also joins the tournament.
- **New opponent deck: Hydrapple Meganium.** Meganium doubles your opponent's Grass Energy, and Hydrapple ex and Teal Mask
  Ogerpon ex turn it into one-hit Knock Outs. It has a game plan of its own, so it also joins the tournament.
- **Ethan's Typhlosion has its own plan.** The bot now plays this deck with a game plan of its own.

### Improved

- **Starmie Froslass finds more attacks.** The bot uses Hilda, Poké Pad and Ultra Ball for the card that attacks or Knocks Out this turn,
  and spreads its Energy so that a second Mega is ready to attack. It also evolves a Snorunt in danger before Lillie's Determination
  shuffles its Mega Froslass ex away.
- **Fewer easy last Prizes against Dragapult.** The bot no longer benches a Pokémon that Phantom Dive would Knock Out to win the game.
- **Hydrapple Meganium wastes less.** It gives its last Grass Energy to the Active Pokémon when that means an attack, plays Forest of
  Vitality before benching Pokémon into Risky Ruins, and uses Tera Orb for Teal Mask Ogerpon ex instead of discarding it to Ultra Ball.
- **Better cards to discard.** When a search asks for a discard, the bot gives up Pokémon it has no room for first, and keeps an Unfair
  Stamp or a Meowth ex it can still use this turn.
- **Festival Lead wastes less.** On the way to Gladion's Final Battle, its searches bring one more Pokémon into play. It plays Festival
  Grounds before benching Pokémon into Risky Ruins, and it no longer lets Lillie's Determination shuffle away a card that Boom Boom
  Groove just found.
- **Ethan's Typhlosion wastes less.** It takes every card Ethan's Adventure offers, saves Sacred Ash until enough Pokémon can go back, and
  plays its Stadium before benching Pokémon into Risky Ruins. It keeps a hand that attacks or wins next turn,
  and never puts a second Energy on an Ethan's Pokémon.
- **The bot no longer draws its last cards.** With few cards left in the deck, it stops using Abilities that draw when the game isn't won yet.
- **Judge into a big hand.** Bots that hold both now play Judge rather than Lillie's Determination when you have 10 or more cards in
  hand, or 7 or more with an Alakazam deck.
- **Mega Lucario wastes less.** It Knocks Out with Aura Jab when that is enough, so its Energy comes back and Mega Brave stays ready. It
  puts Shaymin down before Mega Starmie ex can hit the Bench, plays its hand down before Resentful Refrain, and no longer pays for Secret
  Box to find cards it can't use.
- **Fewer obvious mistakes, mostly with Dragapult.** The bot moves Munkidori's damage counters to the Bench when its attack Knocks
  Out your Active anyway, sends up a fresh Dragapult ex when the damaged one would be Knocked Out, and keeps Budew in front until
  the rest of its turn is played. It no longer pays for Ultra Ball with the Lillie's Determination it is about to play, or puts
  Crispin's Energy where it does nothing.
- **Dragapult attacks with Phantom Dive when it can.** With Crispin in hand, the bot no longer plays Boss's Orders for a small Jet
  Headbutt instead, unless that wins the game. It places Munkidori's counters after Crispin, so they can add a Knock Out.
- **Damaged attackers step back.** With a fresh copy ready on the Bench, more decks send it up to make the same attack, mostly Mega
  Excadrill and Hydrapple Meganium. Mega Lopunny no longer brings up a Pokémon that can't attack.
- **Dragapult finds more Phantom Dives.** Night Stretcher takes back the Energy that Crispin couldn't find, and an Ultra Ball that
  brings the Dragapult ex for this turn's attack is taken and played first. Dudunsparce ex comes down only to take 2 Prizes or when
  the bot has nothing better.
- **Dragapult: Phantom Dive over Mind Bend.** Munkidori makes way for a ready Dragapult ex, unless the opposing Active would Knock
  it Out and survive Phantom Dive (Mega Excadrill ex, Mega Rayquaza ex).
- **A last stand.** When a Knock Out of the Active Pokémon would lose the game, a bot that can't attack retreats into one that
  survives, instead of passing.
- **No more passing with Lillie's Determination in hand.** A bot with no attack this turn and nothing useful to hold on to now draws a
  new hand.
- **Dragapult wastes less.** The bot no longer puts Munkidori's damage counters on Pokémon they can't land on (Hide 'n' Sneak, or the
  Bench under Battle Cage), and plays more of its hand down before Mega Froslass ex can punish it.
- **Alakazam Dudunsparce against its hardest matchups.** The bot no longer attacks with Powerful Hand into a Pokémon it does nothing
  to (Mist Energy, Repelling Veil, Hide 'n' Sneak). It uses Boss's Orders or Lillie's Clefairy ex instead, and sends up an Alakazam
  that is ready to attack ahead of a Kadabra. Against another Alakazam deck it protects its own Alakazam with Mist Energy.
- **The bots stop piling Energy where it does nothing.** A second Fire Energy no longer goes on a Dragapult ex that needs a
  Psychic: the bot keeps it for a Pokémon that can use it. Mega Garchomp Z also feeds its Gible line now, not whatever Pokémon
  is Active.
- **Alakazam Dudunsparce attaches Energy more sensibly.** The bot puts Enriching Energy on its Dunsparce line and keeps spare
  Energy in hand, where it adds damage, instead of doubling up on Abra, Kadabra and Alakazam.
- **Hydrapple Meganium against Rocket's Honchkrow.** The bot attacks with Hydrapple ex and with Meganium, which gives up only 1
  Prize, ahead of Teal Mask Ogerpon ex, and no longer hides behind the Pokémon it needs to evolve into them.
- **Celebi searches for whole combos.** With Traverse Time the bot takes the cards that finish an evolution line on its next turn,
  counting what it holds, in Hydrapple Meganium and Mega Venusaur.
- **The bot thinks ahead.** Before it promotes a Pokémon, attaches its Energy, attacks or ends its turn, the bot now plays out
  your likely reply and changes its mind when another move clearly holds up better. It can take up to about 3 seconds over a
  move.
- **Mega Excadrill.** After a Knock Out, the bot sends up the Drilbur that evolves and attacks on its next turn, instead of a
  Beldum or Metang that it then has to pay Energy to retreat.
- **Alakazam Dudunsparce.** The bot picks its next Active Pokémon better: one that can attack right away, a charged Lillie's
  Clefairy ex against Mega Lucario ex, or Dudunsparce to draw when no Alakazam is in hand.
- **Basic Box.** The bot counts Teal Dance and a fuller Bench toward its Knock Outs, takes the Energy its attackers need with
  Crispin, and powers up a big attack instead of settling for Sob or Burst Roar.
- **Basic Box, again.** The bot readies its next attacker while Mega Kangaskhan ex is fighting, finds Crispin or a free retreat
  when that brings an attack, and attacks with Latias ex, or puts Energy on it, only to win the game.
- **Dragapult.** The bot plays Rosa's Encouragement or Crispin before it retreats, so it no longer misses a Phantom Dive it
  could have used that turn. It also cuts down a big Alakazam hand with Unfair Stamp or Judge, and wastes less Energy.
- **Ethan's Typhlosion.** The bot finds its Energy sooner, draws with Fezandipiti ex after each Knock Out, and no longer benches
  it when it would hand you your last 2 Prizes while something safer can fill the Bench.
- **Mega Sharpedo.** The bot readies its attacker before bringing it up, uses the Poison to power up the next Hungry Jaws, and
  lets Toxtricity take a Knock Out when losing Mega Sharpedo ex would lose the game.
- **Rocket's Honchkrow.** The bot goes and gets a Honchkrow with Team Rocket's Petrel and Poké Pad when it can attack that same
  turn, draws with Ariana before it switches with Giovanni, and no longer throws away the Supporters its attack needs.
- **Slowking.** The bot finds more of the turns where it can put a Pokémon on top of its deck and copy its attack for Prizes,
  and no longer throws those cards away first. A Confused Slowking steps out and back in before it attacks when it can.
  It no longer copies Destined Fight into a Pokémon with Mist Energy, which only Knocked Out its own Slowking.
- **Festival Lead.** The bot gets Shaymin out early against decks that hit the Bench, such as Slowking and Starmie Froslass, and
  keeps filling its Bench when Rabsca shields it from Dragapult ex. It takes up to 3 cards back with Lana's Aid, and no longer
  discards its Buddy-Buddy Poffin or Poké Pad for Secret Box.
- **Mega Rayquaza, again.** The bot plays Cyrano or Ultra Ball first when what it finds can attack that same turn, gets more out of
  Ethan's Ho-Oh ex's Golden Flame, and no longer pulls back a Mega Kangaskhan ex that is ready to hit.
- **Mega Rayquaza.** The bot attacks on many more turns: it draws with Mega Kangaskhan ex before it retreats, holds its Energy
  until Talonflame ex is found, and moves Energy with Energy Switch to turn an attack on. It also keeps a smaller hand against
  Mega Froslass ex.
- **Mega Sharpedo.** Against Festival Lead the bot attacks with Toxtricity first and replaces Festival Grounds with Team Rocket's
  Watchtower. It keeps its hand small against Mega Froslass ex.
- **Basic Box.** The bot plays its hand down before Mega Froslass ex can attack for it, finds Meowth ex with Ultra Ball to get
  Crispin for Mega Kangaskhan ex, and no longer takes an attacker's Energy away with Energy Switch. No bot hides a damaged
  Pokémon that could still land a big hit.
- **N Zoroark keeps its two Zoroark ex lines.** Meowth ex is left to be Knocked Out before one of the first two N's Zorua, Secret Box
  keeps the second Zoroark ex, and the turn's Energy waits for the Zorua it finds. N's PP Up is no longer spent on N's Zekrom. A spare
  Stadium is played before Lillie's Determination shuffles the hand away.
- **N Zoroark.** The bot finds the card a Knock Out is missing more often: N's Zekrom with Ultra Ball, or Janine's Secret Art,
  Meowth ex and N's PP Up when they complete the attack. Trade no longer discards cards a Knock Out needs, the Bench is set up
  earlier with room for N's Zekrom, and a paid retreat waits until the bot has drawn. It also plays Judge when 4 new cards
  would do more for its board than the hand it holds.
- **Festival Lead uses its second attack better.** The bot goes for a one-hit Knock Out when the second attack then takes another Prize,
  and pays for Secret Box with its dead cards to play Gladion's Final Battle.
- **Ethan's Typhlosion finds more winning turns.** It plays Secret Box and Sacred Ash to bring back a Typhlosion that attacks this turn,
  and pays with both Ethan's Adventure when Kieran makes the Knock Out.
- **Secret Box.** The bot no longer takes back an Item or Supporter it just discarded to pay for the card (Ultra Ball aside).
- **N Zoroark makes fewer silly moves.** N's PP Up goes to a N's Zoroark ex that needs the Energy, not to N's Zekrom or one that
  is already powered. The bot takes the Knock Out that Munkidori is one Energy away from, keeps the cards that find what its
  attack copies, and brings up a healthy attacker instead of a nearly beaten one.
- **N Zoroark against its hardest matchups.** The bot keeps the last Bench space for N's Zekrom, sends up a N's Zoroark ex that
  is one Energy short, and finishes charging every N's Zoroark ex before Pecharunt ex. No bot plays a card that draws its last
  cards and loses it the game.
- **Festival Lead.** The bot uses Boom Boom Groove more often, by finding Thwackey with Poké Pad and by no longer waiting for a
  Gladion's Final Battle it can't play. It also gets its last Dipplin back for a waiting Applin.
- **Mega Excadrill.** When every Drilbur or Mega Excadrill ex is in the Prize cards, the bot attacks with Genesect ex, Metagross
  and Fezandipiti ex until it gets one back. Genesect ex also attacks whenever it has the Energy.
- **Cynthia's Garchomp.** The bot finds Energy for a Garchomp ex that has none, spreads Energy over its Gible and Gabite, and
  gets a second Pokémon into play sooner when it has only one.
- **Mega Venusaur.** Solar Transfer counts the Grass Energy still to come this turn, and no longer piles Energy on a Venusaur
  that could be Knocked Out in one hit.
  The bot evolves its last Bulbasaur again instead of holding Ivysaur in hand, gives the Active Teal Mask Ogerpon ex the Grass
  it is missing to attack, and brings Celebi up only when the Active Pokémon has no good attack.
- **Mega Garchomp Z.** The deck list was updated.
- **All bot decks.** When it can take a Knock Out, the bot now checks whether another target would win the game in fewer attacks,
  such as damaging a Pokémon worth 3 Prizes instead of Knocking Out one worth 1.
- **Mega decks attack sooner.** The bot evolves into a Mega Evolution, or finds one with Ultra Ball or Hilda, when that lets it
  attack this turn, even without a Knock Out.
- **Crustle.** The bot evolves an Active Dwebble with Ascension sooner, and no longer benches a Mega Kangaskhan ex, or anything at
  your last Prize, where it would only be a target for Boss's Orders. It also uses its healing before it retreats or loses, finds a
  second Pokémon before its only one falls, and saves Hero's Cape for Crustle.
- **Against Mega Froslass ex.** The bot plays cards from its hand before its turn ends, when that keeps its Active Pokémon from
  being Knocked Out by Resentful Refrain.
- **Last stand.** With one Pokémon left that is about to be Knocked Out, the bot uses Boss's Orders to buy a turn instead of
  passing.
- **Searches show you the deck.** Sinister Surge and Janine's Secret Art now let you pick the Energy yourself. Deduction Kit
  shows its 3 cards before you decide what to do with them, and Trembling Wings shows the card it looks at.
- **Importing a deck** now names the lines no card was found for, and lets you import the rest. A deck that can't be played,
  because it doesn't have 60 cards or has no Basic Pokémon, can't start a game.

### Fixed

- **The bot sees Night Joker coming.** Every bot deck now counts what N's Zoroark ex can copy from its Bench, so it no longer leaves a
  hurt Pokémon in front of it as if it did no damage.
- **Voltaic Lightning Energy** keeps its 20 more damage when the attack discards it, such as Mega Manectric ex's Riotous
  Blasting and Mega Eelektross ex's Disaster Shock.
- **Your hand stays in order.** Playing one of several copies of a card no longer moves the other cards in your hand.
- **Adrena-Brain** moves its damage counters to only 1 of your opponent's Pokémon, as the card says.
- **Damage counters are not damage from an attack.** A Pokémon Knocked Out by counters an attack places, such as Powerful
  Hand's, no longer sets off cards that need a Knock Out "by damage from an attack", such as Fainting Spell or Heavy Baton.
- **Knock Outs during Pokémon Checkup** count as happening between turns, so they no longer turn on cards such as Flip the
  Script or Unfair Stamp. Benched Pokémon Knocked Out there now leave play before the next player draws.
- **Searching is always allowed** while your deck has cards, even when it holds nothing to find. Before, Janine's Secret Art and
  Grand Tree gave away what was left in your deck.
- Taking nothing for one Pokémon with Evo-Powder no longer skips its other searches.
- The game no longer hangs on the Energy Switch prompt after a Pokémon has changed places, or when the bot tries a move the
  rules don't allow.
- Saving a deck no longer drops decks saved in another tab, and the game tells you when a deck couldn't be saved.
- A card image that failed to load is no longer remembered as broken.

<!-- Versions 0.3.1 to 0.5.14 were written afterwards from the commit history. Each number and date comes from the commit that
changed the version in package.json. Guessed boundaries: work committed between two version changes is listed under the later one.
This affects 0.3.1, 0.4.0, 0.4.3, 0.5.0, 0.5.2, 0.5.5, 0.5.7, 0.5.9, 0.5.12 and 0.5.13. Work between 0.5.14 and 0.6.0 is under 0.6.0. -->

## [0.5.14] - 2026-12-11

### New

- **Mega Garchomp Z.** A new opponent deck, built around Mega Garchomp Z ex and other cards from a Japanese set that isn't out
  in English yet. The bot plays it without a game plan of its own.

## [0.5.13] - 2026-12-11

### Improved

- **Dragapult.** The bot gets to Phantom Dive more often with Crispin, counts its Bench damage when choosing targets, stops
  paying Fire or Psychic Energy to retreat without need, and puts Energy on the Pokémon closest to becoming Dragapult ex.
- **Festival Lead.** The bot finds the Basic Pokémon and evolutions it is missing sooner.

## [0.5.12] - 2026-12-11

### Improved

- **Festival Lead.** The bot plays its hand out before Gladion's Final Battle, and picks what Boom Boom Groove fetches
  by the Knock Out it leads to.
- **Coin tosses** are about a second shorter.

### Fixed

- The game no longer gets stuck, with its prompts missing, after an animation fails.

## [0.5.11] - 2026-12-09

### Improved

- **Festival Lead.** The bot sets up two Applin lines, gets Energy onto its Benched Applin, and holds Lana's Aid until it can
  take back 3 cards.

## [0.5.10] - 2026-12-09

### New

- **Festival Lead.** A new opponent deck, played by the bot with a game plan of its own.

## [0.5.9] - 2026-12-09

### Improved

- **Slowking.** The bot draws more with Mega Kangaskhan ex, puts Pokémon on top of its deck for Seek Inspiration to copy and
  remembers them, and keeps the cards that attack needs.

### Fixed

- **Call for Family** now works for Toxel and eight other Pokémon, and **Psychic** for Alakazam, Beheeyem and Rabsca.
- Importing a deck now finds Scarlet & Violet promo cards listed as PR-SV or PRSV.

## [0.5.8] - 2026-12-09

### Improved

- **Grand Tree.** The bot chooses better what to evolve with it.
- **Mega Lopunny.** The bot benches Fan Rotom on turn 1 to use Fan Call.

### Fixed

- The game no longer freezes when Grand Tree brings out a Pokémon whose Ability only works when it evolves from the hand.

## [0.5.7] - 2026-12-09

### New

- **Slowking has its own plan.** The bot now plays this deck with a game plan of its own.

### Improved

- **All bot decks.** Energy that would be wasted on an Active Pokémon about to be Knocked Out goes to a Benched attacker.

## [0.5.6] - 2026-12-09

### Improved

- **Mega Lopunny.** The bot moves a damaged Mega Evolution Pokémon out of danger, heals with Wally's Compassion without undoing
  an attack, and never discards Hero's Cape.

## [0.5.5] - 2026-12-09

### Improved

- **N Zoroark.** The bot counts Binding Mochi, Adrena-Brain and Pecharunt ex's Subjugating Chains when it looks for a Knock Out.

## [0.5.4] - 2026-12-08

### New

- **Mega Lopunny has its own plan.** The bot moves Mega Lopunny ex up from the Bench each turn for a stronger Gale Thrust.

## [0.5.3] - 2026-12-08

### Improved

- **All bot decks.** Every deck now shares the basics: when to bench Fezandipiti ex, what to discard after setting up, when to
  play Night Stretcher, Judge and Special Red Card, and not wasting Energy or searches.

## [0.5.2] - 2026-12-08

### Improved

- **All bot decks.** Before shuffling its hand away, the bot searches for a Pokémon it can play right now.
- **Mega Venusaur.** The bot no longer moves Energy back and forth with Solar Transfer.

### Fixed

- A coin toss no longer shows its result before the coin lands.

## [0.5.1] - 2026-12-08

### New

- **Mega Venusaur.** A new opponent deck, played by the bot with a game plan of its own.

### Changed

- **Hydrapple** is no longer one of the opponent decks.

## [0.5.0] - 2026-12-08

### New

- **Cynthia's Garchomp.** A new opponent deck, played by the bot with a game plan of its own.

### Improved

- **Mega Lucario.** The bot uses Aura Jab only when the Energy it moves is needed, and holds on to the cards its attackers need.
- **Dragapult.** The bot stalls with Budew and Munkidori instead of giving up Pokémon it still needs.
- **Basic Box.** Against Mega Rayquaza, the bot builds up Raging Bolt ex to take Knock Outs.
- **Faster bot.** The bot works out its moves in less time.

## [0.4.3] - 2026-12-08

### Changed

- **New bot deck lists.** Most opponent decks have updated lists, and the bot's plans follow them. The short taglines under the
  deck names are gone.

### Improved

- **Dragapult.** The bot protects its Bench better and draws before it evolves.

## [0.4.2] - 2026-12-07

### Improved

- **Stadiums** are used by clicking their text, like a Pokémon's Ability.
- **The mouse wheel** scrolls the card search and, in the upright layout, your hand.
- **Drawing a new hand** now animates every card, including ones you had before.

## [0.4.1] - 2026-12-07

### New

- **Basic Box has its own plan.** The bot picks its attackers and Energy to suit the deck it is facing.

## [0.4.0] - 2026-12-07

### New

- **Mega Rayquaza has its own plan.** The bot sets up Talonflame ex, then powers up Mega Rayquaza ex. The deck list was updated
  too.

### Improved

- **N Zoroark.** The bot finds Knock Outs that use Subjugating Chains to bring up a Benched attacker.
- **All bot decks.** The bot uses Boss's Orders to Knock Out your only main attacker when it can.
- **Opponent list.** Decks with the "Custom AI" badge now come first.

## [0.3.2] - 2026-12-07

### Improved

- **Phones held upright.** When a card asks you to choose an attached Energy or Tool, the choices are shown full size, and you can
  tap the cards attached to a Pokémon.

## [0.3.1] - 2026-12-07

### Improved

- **Rocket's Honchkrow.** The bot keeps its Bench filled, finishes Knock Outs with Porygon2, stops drawing before its deck runs
  out, and times Brave Bangle and its Supporters better.
- **Dragapult.** An Active Pokémon with nothing to do makes way for Budew.

### Fixed

- **Dynamotor** (Eelektrik) attaches only Basic Lightning Energy, as the card says.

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
