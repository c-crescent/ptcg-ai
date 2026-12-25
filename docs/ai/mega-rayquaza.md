# Mega Rayquaza bot plan

Built in `src/ai/strategy/megaRayquaza.ts` (2026-12-07). Where the sections below differ, the later one wins.

## From the owner

- Shining Feathers: never, unless it Knocks Out a Pokémon (commonly Fire-weak).
- Golden Flame: only after the manual attachment.
- Ideal Pokémon order: Mega Kangaskhan ex > Latias ex > Talonflame ex > Ethan's Ho-Oh ex > Mega Rayquaza ex.
  Meowth ex to search when needed.

## Accepted defaults

- Go first. Start Mega Kangaskhan ex and keep it Active while it is safe.
- Bench the first Mega Rayquaza ex when held; the second only when it will attack. Fezandipiti ex only when needed.
- Attack with Talonflame ex first, then Mega Rayquaza ex once Storm Emerald takes Knock Outs.
- Take the bigger hit if it Knocks Out, otherwise Talon Hunt.
- Enough Energy on one attacker, then spread the rest.
- Energy Switch: to turn on an attack, or to save Energy from a Pokémon about to be Knocked Out.
- Legendary Pyroduct: against an Evolution Ability worth shutting off, or to replace their Stadium.
- Discard spare Fire Energy last.
- Retreat a badly damaged Mega, healing with AZ's Tranquility.
- Test against Mega Lucario and Mega Excadrill.

## Second round (owner)

- Manual Energy: Talonflame ex first, then Mega Rayquaza ex. Nothing else, except Kangaskhan in rare cases.
  Against small single-Prize decks (Talon Hunt Knocks Out), no Rayquaza on the Bench until the Talonflames are gone.
- Golden Flame: keep 1 Fire for the manual attachment if it is still to come.
- Energy Switch: to speed up attacks (Golden Flame onto Ho-Oh, then move to Talonflame / Rayquaza).
- Cyrano: Latias, Talonflame, Ho-Oh. Talon Hunt can find Rayquaza.
- Talon Hunt: Energy support for the next Knock Out, missing Pokémon, Pyroduct halves if relevant, Boss's Orders.
- Kangaskhan almost never attacks: Run Errand, retreat, attack.
- Blowtorch: harmful Stadiums, Hero's Cape, Legacy Energy; otherwise discard fodder.
- Defaults kept: Lightning by hand and by Crispin / Ruler's Roar; Cyrano, then Crispin, then Lillie's Determination;
  Boss's Orders only for a Knock Out; Unfair Stamp when legal; Judge and Special Red Card into 5+ cards.

## Third round (owner)

- No Crispin with no attacker (Talonflame ex, Mega Rayquaza ex) in play.
- Talon Hunt takes Crispin / Energy Switch only when it sets up the next Knock Out.
- AZ's Tranquility: to draw (swap to Kangaskhan, Run Errand, retreat) when there is no other Supporter to use, or to
  heal out of reach of Bench damage (Dragapult's 60).

## From the first game log (owner)

- Ciphermaniac's Codebreaking: stack what next turn needs, also after Run Errand; one copy of each missing Pokémon.
- Talon Hunt: the missing Pokémon (Ho-Oh, Rayquaza), not Meowth ex.
- Nothing able to attack and a free retreat: retreat to Kangaskhan and draw.
- Every deck: against one main attacker line, Boss's Orders to Knock that line Out (Charcadet) over a same-Prize
  Active (`mainLine` in `koPlan.ts`); draws go before another Supporter while it is held.

- Promote Kangaskhan to draw next turn (it survives and can retreat free).
- Crispin (and Golden Flame) for the Knock Out on the Active, rather than gusting for the same Prizes.

## From a sample game vs Dragapult

- One Talonflame ex, then Mega Rayquaza ex, then a second Talonflame ex.
- Holding Switch: retreat to Kangaskhan, Run Errand, Switch the attacker back.
- No Cyrano with nothing wanted to fetch; no two Crispin from one Talon Hunt.
- Golden Flame also before the manual attachment when no one can take it and a Lightning stays in hand (it only
  reaches a Benched Ho-Oh).

## From a second game vs Dragapult

- No Pyroduct searched while it is in play.
- Talon Hunt takes Crispin with no Pokémon missing and Rayquaza short, Knock Out or not.
- Never discard Mega Rayquaza ex; no Talonflame ex fetched while one waits on the Bench.
- Kangaskhan draws, then retreats when two hits like theirs would Knock it Out.
- Ultra Ball only for something wanted: a missing board piece, Fezandipiti ex after a Knock Out, or Meowth ex with no
  Supporter to play.

## Game-by-game tuning vs Mega Lucario and Mega Excadrill (2026-12-24)

Base 5d6dfa7, self-play without the reply look-ahead. 40 games per opponent read, then one paired 300-game batch with all
three changes together (seeds 1000+):

| Opponent       | Before | After | Paired difference            | won→lost / lost→won |
| -------------- | ------ | ----- | ---------------------------- | ------------------- |
| Mega Lucario   | 43.0   | 46.3  | +3.3 ± 2.0 (no clear change) | 13 / 23             |
| Mega Excadrill | 31.0   | 35.3  | +4.3 ± 2.0 (better)          | 12 / 25             |

Tried, with the 40-game results (Lucario / Excadrill, won→lost and lost→won):

| Idea                                                                                                                                                                                                            | Result                                                           | Kept              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ----------------- |
| Decklist: 2 left and 2 right halves of Legendary Pyroduct (DLR 94, 95). With 4 left halves it could never be played                                                                                             | same win rate in 40 games; played 10 and 26 times instead of 0   | yes               |
| Hero's Cape on Mega Rayquaza ex, else the Active Talonflame ex or Mega Kangaskhan ex. The plan had no rule, so it was never attached (measured with the old decklist; +7.5 ± 5.5 / +2.5 ± 2.5 with the new one) | +10.0 ± 4.8 / +5.0 ± 3.5 (0/4, 0/2)                              | yes               |
| Ultra Ball counts Talonflame ex as playable at once (Excited Dive). It was held as a search for later                                                                                                           | 0.0 / +5.0 ± 3.5 (0/0, 0/2); audit -0.9 ± 1.1 / -0.2 ± 0.4       | yes: a bug        |
| Only Meowth ex and Fezandipiti ex are liabilities, so Kangaskhan, Latias and Ho-Oh are still benched late                                                                                                       | 0.0 ± 6.2 / +2.5 ± 2.5 (3/3, 0/1); audit -3.3 ± 4.5 / +1.3 ± 1.0 | no: no gain shown |
| Any Pokemon may be benched once any Knock Out loses the game                                                                                                                                                    | -2.5 ± 2.5 / 0.0 (1/0, 0/0)                                      | no                |
| Fezandipiti ex after a Knock Out with any hand size (`flipWithAnyHand`)                                                                                                                                         | -2.5 ± 2.5 / +2.5 ± 2.5 (1/0, 0/1)                               | no                |
| Kangaskhan draws under threat (`drawerDespiteThreat`)                                                                                                                                                           | no result changed                                                | no                |
| A free retreater (Talonflame ex) may be promoted without Energy                                                                                                                                                 | no result changed; audit before 5d6dfa7: 0.0 ± 0.4 / -0.6 ± 0.4  | no                |
| Ultra Ball gives up any card when no Mega is in play or in hand                                                                                                                                                 | no game changed                                                  | no                |

## Misplay review (2026-12-25)

32 games, 8 each against Mega Lucario, Mega Sharpedo, Starmie Froslass and N Zoroark (seed 140000, commit `9fd2f30`), without the
look-ahead, and 32 more on seed 141000 after the first fixes. After each round the first changed turn of every game was read. Win
rate not measured: the few games won more or less here say nothing.

| Misplay | Fix | Puzzle or check | Kept |
|---|---|---|---|
| Cyrano, or Ultra Ball, that finds this turn's attack was discarded, or played after the Energy it needed was spent | `searchReach.ts`: it is played first and takes what attacks; Ultra Ball doesn't pay with Crispin, Energy Switch, Switch or Ho-Oh | `ray-cyrano-reaches-talon-hunt`, `ray-cyrano-before-ultra-ball`, `ray-cyrano-before-the-energy`, `ray-ball-before-crispin` | yes |
| ... and then Ultra Ball went before Run Errand, for a second attacker beside a charged one, or although Meowth ex could fetch Cyrano (checks, games 0, 3, 19) | a free draw first; an Active that hits for 150 counts; `cyranoByMeowth` | `ray-run-errand-before-the-ball`, `ray-charged-talonflame-needs-no-ball`, `ray-meowth-cyrano-before-the-ball` | yes |
| Active Ethan's Ho-Oh ex, or one in hand, not used for Golden Flame in a line | `steppedBack`, `flamerBenched` (`koPlan.ts`) | `ray-active-hooh-golden-flame`, `ray-hooh-from-hand-wins` | yes |
| Energy Switch between two Talonflame ex, or for an attack that stays out of reach | `energySwitchMove` needs progress on the source and enough Energy to finish | `ray-no-energy-switch-between-twins`, `ray-no-energy-switch-for-nothing`; `twinEnergy` | yes |
| A big hit's line spent the turn's Energy before Flip the Script drew | Fezandipiti ex is benched first | `ray-flip-before-the-energy` | yes |
| Meowth ex benched under Team Rocket's Watchtower | `silenced` in `basicToBench` | `ray-no-meowth-under-watchtower`; `mutedAbility` | yes |
| Ultra Ball and Meowth ex for a Supporter that waits, with a Knock Out for the Boss's Orders in hand; or for a bigger hit with one payable | `gustInstead`, `spends` in `hitLine` | `ray-no-ball-for-a-lillies-not-played` | yes |
| Kangaskhan readied for 200, then retreated or switched out for less | `drawerStays` | `ray-energy-for-kangaskhan-used`, `ray-no-switch-off-ready-kangaskhan`; `readiedThenLeft` | yes |
| Talon Hunt took two of one Supporter | `secondSupporter` | `ray-one-supporter-of-a-kind`, `ray-one-judge-from-talon-hunt`; `secondSupporter` | yes |
| Talon Hunt took no cards under Resentful Refrain, though the Prizes made the hand too big anyway | `roomInHand` counts the Prizes | `refrain.test.ts` | yes |
| Turn passed with Ultra Ball and two dead cards, Meowth ex stuck Active | Ultra Ball's `prefer` rule and `searchReach.ts` | `ray-ball-with-two-dead-cards` | yes |
| Five Fire Energy in hand and no attachment | `manualAttach.flood`: spare Fire on Ho-Oh | `ray-flood-on-hooh` | yes |

Looked at and left: Boss's Orders and Cyrano over Energy Switch from Talon Hunt (seed 140000 game 0, turn 9), hiding behind Meowth ex
(the two-hit rule), a second Energy on Kangaskhan as spare, Ho-Oh paying 2 Fire to retreat (the only line), Talon Hunt taking no
cards against Mega Froslass ex when that keeps the hand safe, Meowth ex taking an Energy late with no attacker in reach.

Answered by the owner on 2026-12-25: Night Joker counts as a threat, in every deck (`usedAs` in `threat.ts`; see `shared-switches.md`).
It closes `ray-hurt-kangaskhan-leaves`.

Open, for the owner: passing with Basics in hand once the opponent needs 1 Prize, and a 3-Prize Mega benched when they need 3.

## Game-by-game tuning vs its five worst matchups (2026-12-24)

Base 26d2597, self-play without the reply look-ahead, so the gain can be smaller live. 40 games per opponent read, then one
paired 300-game batch with all the kept changes together (seeds 1000+). The usual loss was a turn without an attack: the
retreat was spent, or the Energy placed, before the attacker was ready.

| Opponent           | Before | After | Paired difference            | won→lost / lost→won |
| ------------------ | ------ | ----- | ---------------------------- | ------------------- |
| Mega Sharpedo      | 28.3   | 33.3  | +5.0 ± 2.1 (better)          | 13 / 28             |
| Starmie Froslass   | 35.7   | 45.3  | +9.7 ± 2.9 (better)          | 24 / 53             |
| Hydrapple Meganium | 40.7   | 46.0  | +5.3 ± 2.0 (better)          | 10 / 26             |
| Mega Lopunny       | 30.0   | 39.3  | +9.3 ± 2.7 (better)          | 19 / 47             |
| N Zoroark          | 42.0   | 42.7  | +0.7 ± 2.4 (no clear change) | 24 / 26             |

N Zoroark's own tuning (f4728d4) came after this batch and isn't in it. Other decks touched by the shared code, 40 paired
games each: Basic Box 0.0 ± 3.6 vs Mega Lucario (1/1) and 0.0 vs Mega Excadrill (0/0); Slowking 0.0 (0/0) and +2.5 ± 2.5 (0/1).

Tried, with the 40-game results (Sharpedo sh, Starmie sf, Hydrapple hy, Lopunny lo, N Zoroark nz; won→lost/lost→won):

| Idea | Result | Kept |
| --- | --- | --- |
| `hitLine`: with no Knock Out, Energy and a retreat are planned into the biggest hit | sh +2.5 (0/1), sf +7.5 ± 5.5 (1/4), hy -5.0 ± 3.5 (2/0), lo -5.0 ± 6.1 (4/2), nz +2.5 (1/2) | yes, with the next row |
| `switchForKnockOut`: Energy Switch counts in those lines. Priced on top of `hitLine` | sh +5.0 ± 3.5 (0/2), sf +2.5 ± 7.6 (4/5), hy -2.5 ± 4.4 (2/1), lo +12.5 ± 8.2 (3/8) | yes |
| Those two, plus the next four rows, together | sh +7.5 ± 4.2 (0/3), sf +7.5 ± 7.5 (3/6), hy +2.5 ± 2.5 (0/1), lo +12.5 ± 8.9 (4/9), nz +10.0 ± 6.0 (1/5) | yes |
| Kangaskhan steps aside for a Pokemon that can't attack only as the turn's last move (`planRetreat`, shared: decks with a `drawer`) | in the row above; puzzle `ray-nz-run-errand-then-talonflame` | yes |
| ... and stays Active when its own attack does 150 or more | in the row above; puzzle `ray-sharpedo-charged-kangaskhan-stays` | yes |
| Energy Switch never takes Energy off an Active that Knocks Out with it (shared: decks with `energySwitch`) | alone, no result changed; puzzle `ray-starmie-energy-switch-keeps-the-knock-out` | yes: a bug |
| No Meowth ex searched under Team Rocket's Watchtower, which switches off Last-Ditch Catch | in the row above; puzzle `ray-sharpedo-no-meowth-under-watchtower` | yes: a bug |
| With no attacker in play, the spare Energy waits for the search that can bring one (Cyrano). Shared: decks with `manualAttach.spare` | sh 0 (0/0), sf +5.0 ± 3.5 (0/2), hy +2.5 ± 2.5 (0/1), lo 0.0 ± 3.6 (1/1), nz 0 | yes; puzzle `ray-lopunny-energy-waits-for-cyrano` |
| ... and for a hand shuffle too | sf +2.5 ± 6.7 (3/4), hy 0.0 ± 3.6 (1/1), lo -5.0 ± 5.0 (3/1) | no: the shuffle takes the Energy |
| Under Resentful Refrain, Golden Flame, Blowtorch, Ultra Ball and Judge play the hand down, and Talon Hunt takes fewer cards (`playsHandDown`) | sf +5.0 ± 6.1 (2/4), lo 0.0 ± 3.6 (1/1), others no change | yes: 78 of 89 Refrains read were Knock Outs |
| Latias ex benched for a Knock Out that needs the free retreat (`benchForKnockOut`, 1 Prize is enough) | 11 of 200 games changed, no result | yes: the right play |
| ... and for a big hit without a Knock Out | no result changed (measured with the row above) | no |
| No Boss's Orders past an Active that threatens a Knock Out, for the same Prizes (shared `chooseRoute`) | no game changed | no |
| Ethan's Ho-Oh ex as main attacker against Fire-weak Hydrapple Meganium (Shining Feathers does 320) | hy -10.0 ± 7.8 (7/3) | no: its 4 Fire come too late |

## Not built

- Tranquility only heals the Active: it doesn't retreat into a hurt Benched Pokémon first.
- Moving Energy off a doomed Pokémon (the owner's use for Energy Switch is acceleration).
