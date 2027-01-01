import { CARD_DB } from '../cards/data';
import { knockOutPrizes, other } from '../engine/actions';
import { remainingHp } from '../engine/damage';
import '../engine/cards/registry';
import { ATTACK_EFFECTS, estimateAttackDamage, gustedView, rankTargets } from '../engine/effects';
import { canAttackTwice, hasRuleBox, shroudDamage } from '../engine/passives';
import type { Attack, GameState, PlayerId, PokemonInPlay } from '../engine/types';

/**
 * What an attack of the Active would get: the damage to the Active, damage to Pokemon it chooses, and for an
 * attack that copies another, what the copied one would get.
 */

export interface Outcome {
  prizes: number;
  /** Damage dealt, not counting any past a Pokemon's remaining HP. */
  damage: number;
}

const NOTHING: Outcome = { prizes: 0, damage: 0 };

/** Prizes first, then damage. */
export const compareOutcomes = (a: Outcome, b: Outcome): number =>
  a.prizes - b.prizes || a.damage - b.damage;

const best = (outcomes: Outcome[]): Outcome =>
  outcomes.reduce((found, next) => (compareOutcomes(next, found) > 0 ? next : found), NOTHING);

/** An attack as printed on `cardName`, used by the Active on the board as it is. */
/**
 * Attacks that put damage counters on the opponent's Benched Pokemon in any way you like, and how many. Without
 * them a gust for Jet Headbutt looked worth 1 Prize where Phantom Dive takes that Prize from the Bench and puts its
 * 200 on the Active (dpl-base 39, 42).
 */
const BENCH_COUNTERS: Record<string, number> = { 'Dragapult ex|Phantom Dive': 6 };

/** The most Prizes these counters Knock Out on the Bench (fewest counters on a tie), and the damage they do. */
function counterKnockOuts(
  state: GameState,
  bench: PokemonInPlay[],
  counters: number,
): { prizes: number; damage: number } {
  const need = bench.map((pokemon) => Math.ceil(remainingHp(pokemon, state) / 10));
  let best = { prizes: 0, used: 0 };
  for (let mask = 1; mask < 1 << bench.length; mask += 1) {
    let used = 0;
    let prizes = 0;
    bench.forEach((pokemon, i) => {
      if (!(mask & (1 << i))) return;
      used += need[i];
      // (Counters aren't damage: Lillie's Pearl and the like take nothing off.)
      prizes += knockOutPrizes(state, pokemon, false);
    });
    if (used > counters) continue;
    if (prizes > best.prizes || (prizes === best.prizes && used < best.used)) best = { prizes, used };
  }
  // (Counters left over still count as damage.)
  return { prizes: best.prizes, damage: 10 * counters };
}

function directOutcome(state: GameState, me: PlayerId, cardName: string, attack: Attack): Outcome {
  const opponent = state.players[other(me)];
  const attacker = state.players[me].active;
  if (!attacker || !opponent.active) return NOTHING;
  const dealt = new Map<PokemonInPlay, number>();
  const entry = { attack, source: { card: { name: cardName } } };
  dealt.set(opponent.active, estimateAttackDamage(state, me, entry, 'active', { addon: 'free' }));
  // Festival Lead with Festival Grounds in play: the second attack finishes off an Active the first leaves standing.
  const first = dealt.get(opponent.active)!;
  if (first < remainingHp(opponent.active, state) && canAttackTwice(state, attacker)) {
    dealt.set(opponent.active, 2 * first);
  }
  // An add-on that costs something is taken when it finishes the Active off.
  if (ATTACK_EFFECTS[`${cardName}|${attack.name}`]?.addon) {
    const full = estimateAttackDamage(state, me, entry, 'active');
    if (full >= remainingHp(opponent.active, state)) dealt.set(opponent.active, full);
  }

  const chosen = ATTACK_EFFECTS[`${cardName}|${attack.name}`]?.chosen;
  if (chosen) {
    const slots: ('active' | number)[] = [
      ...(chosen.from === 'any' ? ['active' as const] : []),
      ...opponent.bench.map((_, slot) => slot),
    ].filter((slot) => {
      const pokemon = slot === 'active' ? opponent.active! : opponent.bench[slot];
      return chosen.only?.(pokemon) ?? true;
    });
    for (const hit of rankTargets(
      state,
      me,
      slots,
      typeof chosen.damage === 'function' ? chosen.damage(state, attacker) : chosen.damage,
      chosen.noWeakness,
    ).slice(0, chosen.count)) {
      if (chosen.onlyToKnockOut && !hit.knockOut) continue;
      dealt.set(hit.pokemon, (dealt.get(hit.pokemon) ?? 0) + hit.damage);
    }
  }

  // Damage counters finish the Active off (Powerful Hand), not damage.
  const counting =
    !!ATTACK_EFFECTS[`${cardName}|${attack.name}`]?.counters &&
    attack.damage < remainingHp(opponent.active, state);
  let prizes = 0;
  let damage = 0;
  for (const [pokemon, amount] of dealt) {
    const left = remainingHp(pokemon, state);
    damage += Math.min(amount, left);
    const byDamage = !(counting && pokemon === opponent.active);
    if (amount > 0 && amount >= left) prizes += knockOutPrizes(state, pokemon, byDamage);
    // Freezing Shroud finishes it at the Checkup after the attack (not one it would have finished by itself).
    else if (amount > 0) {
      const drain = shroudDamage(state, pokemon);
      if (left > drain && amount + drain >= left) prizes += knockOutPrizes(state, pokemon, false);
    }
  }
  const counters = BENCH_COUNTERS[`${cardName}|${attack.name}`];
  if (counters) {
    const spread = counterKnockOuts(state, opponent.bench, counters);
    prizes += spread.prizes;
    damage += spread.damage;
  }
  // Knocked Out by the first of two attacks, the second hits whoever comes up: the Prizes it takes from every one of them
  // (Festival Lead against Mega Lucario game 9, turn 12: Gladion's Final Battle made it 4 Prizes, not 3).
  if (first >= remainingHp(opponent.active, state) && opponent.bench.length > 0 && canAttackTwice(state, attacker)) {
    prizes += Math.min(
      ...opponent.bench.map((pokemon, slot) => {
        const next = estimateAttackDamage(gustedView(state, me, slot), me, entry, 'active', { addon: 'free' });
        return next >= remainingHp(pokemon, state) ? knockOutPrizes(state, pokemon, true) : 0;
      }),
    );
  }
  return { prizes, damage };
}

const ofCard = (state: GameState, me: PlayerId, cardId: string, skip?: string): Outcome[] => {
  const card = CARD_DB[cardId];
  return (card.attacks ?? [])
    .filter((attack) => attack.name !== skip)
    .map((attack) => directOutcome(state, me, card.name, attack));
};

/**
 * The cards this player put on top of their deck that are still there, top first: known while the deck is the same
 * deck with only cards drawn from the top since (Ciphermaniac's second card is still known after the next draw).
 */
export function knownTopCards(state: GameState, me: PlayerId): string[] {
  const { deck, stacked } = state.players[me];
  if (!stacked) return [];
  const drawn = stacked.deck.length - deck.length;
  if (drawn < 0 || drawn >= stacked.count) return [];
  for (let i = 0; i < deck.length; i += 1) if (deck[i] !== stacked.deck[i + drawn]) return [];
  return stacked.deck.slice(drawn, stacked.count);
}

/** The card on top of this player's deck when they know it (see `knownTopCards`), on their own turn. */
export function knownTop(state: GameState, me: PlayerId): string | null {
  return state.turn === me ? (knownTopCards(state, me)[0] ?? null) : null;
}

/** What Seek Inspiration gets copying this card: its best attack, nothing for a Rule Box or a non-Pokemon. */
export function copyOutcome(state: GameState, me: PlayerId, cardId: string): Outcome {
  const card = CARD_DB[cardId];
  return card.supertype === 'Pokemon' && !hasRuleBox(card) ? best(ofCard(state, me, cardId)) : NOTHING;
}

/**
 * Seek Inspiration copies whatever is on top of the deck: the card the bot put there (`knownTop`), else the
 * average over its deck. Not over the Prizes too: a player who has searched their deck knows what is prized (game 21
 * of seed 7000 Seeked blind four times late, with every copy target in the discard pile or the Prizes, over Super
 * Psy Bolt).
 */
function seekOutcome(state: GameState, me: PlayerId): Outcome {
  const { deck } = state.players[me];
  const unseen = deck;
  if (deck.length === 0) return NOTHING;
  const top = knownTop(state, me);
  if (top) return copyOutcome(state, me, top);
  const known = new Map<string, Outcome>();
  const total = unseen.reduce(
    (sum, cardId) => {
      let found = known.get(cardId);
      if (!found) {
        const card = CARD_DB[cardId];
        found =
          card.supertype === 'Pokemon' && !hasRuleBox(card)
            ? best(ofCard(state, me, cardId))
            : NOTHING;
        known.set(cardId, found);
      }
      return { prizes: sum.prizes + found.prizes, damage: sum.damage + found.damage };
    },
    { prizes: 0, damage: 0 },
  );
  return { prizes: total.prizes / unseen.length, damage: total.damage / unseen.length };
}

/**
 * What this attack of the Active (its own, or borrowed) would get. `gust`: with that opposing Benched
 * Pokemon switched in first.
 */
export function attackOutcome(
  state: GameState,
  me: PlayerId,
  entry: { attack: Attack; source: PokemonInPlay },
  gust: 'active' | number = 'active',
): Outcome {
  const board = gust === 'active' ? state : gustedView(state, me, gust);
  const name = entry.source.card.name;
  if (name === "N's Zoroark ex" && entry.attack.name === 'Night Joker') {
    return best(
      board.players[me].bench
        .filter((pokemon) => pokemon.card.name.startsWith("N's "))
        .flatMap((pokemon) => ofCard(board, me, pokemon.card.id, entry.attack.name)),
    );
  }
  if (name === 'Slowking' && entry.attack.name === 'Seek Inspiration') {
    return seekOutcome(board, me);
  }
  if (name === 'Mew ex' && entry.attack.name === 'Genome Hacking') {
    const defender = board.players[other(me)].active;
    return defender ? best(ofCard(board, me, defender.card.id, entry.attack.name)) : NOTHING;
  }
  const outcome = directOutcome(board, me, name, entry.attack);
  // "If your opponent's Pokémon is Knocked Out by damage from this attack, take 1 more Prize card."
  return entry.attack.name === 'Amp You Very Much' && outcome.prizes > 0
    ? { ...outcome, prizes: outcome.prizes + 1 }
    : outcome;
}

/** Of the attacks a copying attack may use, the one that gets the most (as an index into them). */
export function bestCopy(
  state: GameState,
  me: PlayerId,
  options: { cardId: string; attackIndex: number }[],
): number {
  const outcomes = options.map(({ cardId, attackIndex }) =>
    directOutcome(state, me, CARD_DB[cardId].name, CARD_DB[cardId].attacks![attackIndex]),
  );
  // On a tie, the copy listed later is not taken: the list's order stands. N's Zoroark ex lists every Benched N's
  // Pokemon; a Zekrom attack goes first so that Scratch is never copied over Shred for the same result.
  const order = options
    .map((_, index) => index)
    .sort((a, b) => Number(isZorua(options[a].cardId)) - Number(isZorua(options[b].cardId)));
  return order.reduce(
    (found, index) => (compareOutcomes(outcomes[index], outcomes[found]) > 0 ? index : found),
    order[0],
  );
}

const isZorua = (cardId: string): boolean => CARD_DB[cardId].name === "N's Zorua";
