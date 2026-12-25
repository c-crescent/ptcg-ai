import { other } from '../engine/actions';
import { estimateAttackDamage } from '../engine/effects';
import { attackCostOf, effectiveHp, energyOn } from '../engine/passives';
import { remainingHp } from '../engine/damage';
import { namedAttackBlock } from '../engine/lasting';
import type { Attack, CardDef, GameState, PlayerId, PokemonInPlay } from '../engine/types';
import { threatCards, unseenCards } from './knowledge';
import { isDamaged, shortfall } from './plan';

/** What the opponent's board could do back. */

/** An attack that copies one of the Pokemon Benched beside it: "Choose 1 of your Benched N's Pokemon's attacks". */
const COPIES_BENCH = /Choose 1 of your Benched (.+?'s) Pok.mon's attacks/;

export interface Copied {
  attack: Attack;
  source: { card: CardDef };
}

/**
 * What an attack does once used: itself, or the attacks it may copy from these Pokemon (Night Joker prints 0 and hits for
 * the Rampaging Thunder of a Benched N's Zekrom: a Mega Kangaskhan ex with 50 HP left stayed Active for it. Mega Rayquaza
 * vs N Zoroark seed 140007, turn 4).
 */
export function usedAs(attack: Attack, card: CardDef, others: readonly CardDef[]): Copied[] {
  const whose = attack.text?.match(COPIES_BENCH)?.[1];
  if (!whose) return [{ attack, source: { card } }];
  return others
    .filter((other) => other.name.startsWith(`${whose} `))
    .flatMap((other) =>
      (other.attacks ?? [])
        .filter((copy) => copy.name !== attack.name)
        .map((copy) => ({ attack: copy, source: { card: other } })),
    );
}

/**
 * The most damage the opponent could do to this Pokemon as the Active in one turn, with any of their Pokemon
 * in play: attacks they have the Energy for, or are one Energy short of.
 */
export function threatTo(
  state: GameState,
  me: PlayerId,
  pokemon: PokemonInPlay,
  { activeOnly = false, locks = false } = {},
): number {
  const them = other(me);
  const { active, bench } = state.players[them];
  let most = 0;
  const next = { ...state, turnNumber: state.turnNumber + 1 };
  // (`activeOnly`: their Active alone, which attacks without a switch or a gust. `locks`: not an attack its last use rules
  // out next turn, like Mega Brave.)
  for (const attacker of activeOnly ? [active] : [active, ...bench]) {
    if (!attacker) continue;
    for (const attack of attacker.card.attacks ?? []) {
      if (locks && namedAttackBlock(next, attacker, attack.name)) continue;
      if (shortfall(energyOn(state, attacker), attackCostOf(state, attacker, attack)) > 1) continue;
      const board = {
        ...state,
        players: {
          ...state.players,
          [me]: { ...state.players[me], active: pokemon },
          [them]: { ...state.players[them], active: attacker },
        },
      };
      // (Beside it once it is Active: the Benched ones, and their Active when it comes up. A Zoroark ex that Rampaging Thunder
      // stops next turn counts: Subjugating Chains ends that, and N's PP Up readies the next one.)
      const beside = [active, ...bench].flatMap((p) => (p && p !== attacker ? [p.card] : []));
      for (const entry of usedAs(attack, attacker.card, beside)) {
        most = Math.max(most, estimateAttackDamage(board, them, entry, 'active'));
      }
    }
  }
  return most;
}

/**
 * `threatTo`, also counting their Pokemon in play evolved next turn into a card they can still have (Drakloak into
 * Dragapult ex: Phantom Dive's 200 on a Kangaskhan that stayed Active against a Drakloak).
 */
export function threatNextTurn(state: GameState, me: PlayerId, pokemon: PokemonInPlay): number {
  const them = other(me);
  const side = state.players[them];
  const unseen = unseenCards(state, me) ?? [];
  let most = threatTo(state, me, pokemon);
  side.bench.forEach((attacker, slot) => {
    for (const card of unseen) {
      if (card.evolvesFrom !== attacker.card.name) continue;
      const bench = side.bench.slice();
      bench[slot] = { ...attacker, card };
      const board = { ...state, players: { ...state.players, [them]: { ...side, bench } } };
      most = Math.max(most, threatTo(board, me, pokemon));
    }
  });
  if (side.active) {
    for (const card of unseen) {
      if (card.evolvesFrom !== side.active.card.name) continue;
      const board = {
        ...state,
        players: { ...state.players, [them]: { ...side, active: { ...side.active, card } } },
      };
      most = Math.max(most, threatTo(board, me, pokemon));
    }
  }
  return most;
}

/**
 * A Mega Evolution Pokemon ex of the bot's that is low and that healing would save: from full HP nothing on
 * the opponent's board could Knock it Out in one turn. As its place ('active' or a Bench slot), or null.
 */
export function savedByHealing(
  state: GameState,
  me: PlayerId,
  { benchOnly = false } = {},
): 'active' | number | null {
  const { active, bench } = state.players[me];
  // (`benchOnly`: healing the Active would take back the Energy it is about to Knock Out with.)
  const spots = [benchOnly ? null : active, ...bench];
  const index = spots.findIndex(
    (pokemon) =>
      !!pokemon?.card.tags?.includes('Mega') &&
      isDamaged(state, pokemon) &&
      threatTo(state, me, pokemon) < effectiveHp(state, pokemon),
  );
  return index < 0 ? null : index === 0 ? 'active' : index - 1;
}

/**
 * Whether the opponent could Knock Out a fresh one of this card in one attack, with any card they can still
 * have: in play, or not yet seen in their (open) deck list. Energy is not counted: over a game it will come.
 * Weakness doubles the damage, as the game does; effects that add damage are not counted.
 */
export function couldKnockOut(state: GameState, me: PlayerId, card: CardDef): boolean {
  const hp = card.hp ?? 0;
  const cards = threatCards(state, me);
  return cards.some((theirs) =>
    (theirs.attacks ?? []).flatMap((printed) => usedAs(printed, theirs, cards)).some(
      ({ attack }) => attack.damage * (card.weakness && theirs.type === card.weakness ? 2 : 1) >= hp,
    ),
  );
}

const HONCHKROW = "Team Rocket's Honchkrow";

/**
 * The attackers that can Knock Out almost anything in one hit, whatever its HP: Ethan's Typhlosion (Buddy Blast) and
 * Team Rocket's Honchkrow (Rocket Feathers, 60 for each Supporter discarded: Ariana draws them up to 8 cards first).
 * Their damage reads cards `threatTo` can't see, so it underestimates them. Add a deck's attacker here to treat it so.
 */
export const ONE_SHOTS = ["Ethan's Typhlosion", HONCHKROW];

/** What Rocket Feathers reaches: 5 of the up to 8 cards Ariana leaves in hand (Hydrapple ex's 330 HP is out of it). */
const FEATHERS_REACH = 300;

/** Team Rocket's Honchkrow is in play, or a Stage away, and Rocket Feathers could Knock Out this Pokemon next turn. */
export const feathersReach = (state: GameState, me: PlayerId, pokemon: PokemonInPlay): boolean => {
  const { active, bench } = state.players[other(me)];
  const near = [active, ...bench].some(
    (p) => p?.card.name === HONCHKROW || p?.card.name === "Team Rocket's Murkrow",
  );
  return (
    near &&
    remainingHp(pokemon, state) <= FEATHERS_REACH &&
    threatCards(state, me).some((card) => card.name === HONCHKROW)
  );
};

/** An attacker of `ONE_SHOTS` in the opponent's list (or, closed, seen). */
export const oneShotComing = (state: GameState, me: PlayerId): boolean =>
  threatCards(state, me).some((card) => ONE_SHOTS.includes(card.name));

/** One of them is in play, or a Stage away from it: it could attack next turn. */
export const oneShotNext = (state: GameState, me: PlayerId): boolean => {
  const { active, bench } = state.players[other(me)];
  const stages = threatCards(state, me).filter((card) => ONE_SHOTS.includes(card.name));
  return stages.some((card) =>
    [active, ...bench].some((p) => !!p && [card.name, card.evolvesFrom].includes(p.card.name)),
  );
};
