import { CARD_DB } from '../../cards/data';
import { remainingHp } from '../../engine/damage';
import { estimateAttackDamage } from '../../engine/effects';
import { other } from '../../engine/helpers';
import { handLockReason } from '../../engine/lasting';
import { attackCostOf, energyOn, retreatCostOf } from '../../engine/passives';
import type { GameState, PlayerId, PokemonInPlay } from '../../engine/types';
import { shortfall } from '../plan';
import { threatTo } from '../threat';

/** The names a net knows, by group: my deck's cards, and the Pokemon and Stadiums of the decks it has met. */
export interface Vocabulary {
  own: string[];
  foes: string[];
  stadiums: string[];
  /** My deck's cards by id, where the pool has other cards of the same names (ASC decks). */
  ids?: string[];
}

const ENERGY = [
  'Grass',
  'Fire',
  'Water',
  'Lightning',
  'Psychic',
  'Fighting',
  'Darkness',
  'Metal',
  'Colorless',
];
/** Remaining HP an opposing Benched Pokemon has at most, by bucket (the last holds the rest). */
const HP_STEPS = [30, 60, 90, 130, 200, 260];

const typesOf = (cost: readonly string[]) => cost as Parameters<typeof shortfall>[1];

/** The hardest attack each of these names can evolve into (its own counts too). */
function goals(names: string[], ids?: string[]): Map<string, ReturnType<typeof typesOf>> {
  const cards = ids
    ? ids.map((id) => CARD_DB[id])
    : Object.values(CARD_DB).filter((card) => names.includes(card.name));
  const out = new Map<string, ReturnType<typeof typesOf>>();
  for (const name of names) {
    const line = new Set([name]);
    for (let more = true; more;) {
      more = false;
      for (const card of cards)
        if (card.evolvesFrom && line.has(card.evolvesFrom) && !line.has(card.name)) {
          line.add(card.name);
          more = true;
        }
    }
    let most = -1;
    for (const card of cards)
      if (line.has(card.name))
        for (const attack of card.attacks ?? [])
          if (attack.damage > most) {
            most = attack.damage;
            out.set(name, typesOf(attack.cost));
          }
  }
  return out;
}

/** A position as the net reads it: the inputs that are not 0. */
export interface Inputs {
  at: number[];
  x: number[];
}

/**
 * Reads a position for `me`: every card I hold, have discarded and have in play by name, what my Pokemon carry, and
 * the opponent's board by name and by what an attack would take from it. Only what `me` can see: the opponent's hand and
 * both decks count as numbers of cards. Nothing here says what is good: that is the net's to learn.
 */
export class Reader {
  readonly size: number;
  private own = new Map<string, number>();
  private foes = new Map<string, number>();
  private stadiums = new Map<string, number>();
  private base: Record<string, number> = {};
  private goals: ReturnType<typeof goals>;

  constructor(vocabulary: Vocabulary) {
    vocabulary.own.forEach((name, i) => this.own.set(name, i));
    vocabulary.foes.forEach((name, i) => this.foes.set(name, i));
    vocabulary.stadiums.forEach((name, i) => this.stadiums.set(name, i));
    this.goals = goals(vocabulary.own, vocabulary.ids);
    const own = vocabulary.own.length;
    const foes = vocabulary.foes.length;
    let at = 0;
    const group = (name: string, size: number) => {
      this.base[name] = at;
      at += size;
    };
    group('flags', 80);
    group('hand', own);
    group('discard', own);
    group('bench', own);
    group('active', own);
    group('damage', own);
    group('ready', own);
    group('near', own);
    group('typed', own * ENERGY.length);
    group('paid', own);
    group('almost', own);
    group('foePlay', foes);
    group('foeActive', foes);
    group('foeEnergy', foes);
    group('foeList', foes);
    group('foeHp', (HP_STEPS.length + 1) * 3);
    group('stadium', vocabulary.stadiums.length * 2);
    this.size = at;
  }

  /** `turnOver`: my turn is over (or read as if it were). Otherwise my next turn is about to start. */
  read(state: GameState, me: PlayerId, turnOver: boolean): Inputs {
    const at: number[] = [];
    const x: number[] = [];
    const { base } = this;
    const put = (index: number, value: number) => {
      if (value !== 0) {
        at.push(index);
        x.push(value);
      }
    };
    const mine = state.players[me];
    const them = other(me);
    const theirs = state.players[them];
    const counts = (
      group: string,
      names: Map<string, number>,
      list: Iterable<string>,
      scale: number,
    ) => {
      const sums = new Map<number, number>();
      for (const name of list) {
        const i = names.get(name);
        if (i !== undefined) sums.set(i, (sums.get(i) ?? 0) + 1);
      }
      for (const [i, n] of sums) put(base[group] + i, n * scale);
    };
    const nameOf = (id: string) => CARD_DB[id]?.name ?? id;
    const cards = (group: string, list: string[]) => {
      const sums = new Map<number, number>();
      for (const id of list) {
        const i = this.own.get(nameOf(id));
        if (i !== undefined) sums.set(i, (sums.get(i) ?? 0) + 1);
      }
      for (const [i, n] of sums)
        put(base[group] + i, group === 'hand' ? (n > 1 ? 1 + (n - 1) * 0.5 : 1) : n * 0.5);
    };
    cards('hand', mine.hand);
    cards('discard', mine.discard);

    // My Pokemon: what each name has on it, and how far its attacks are.
    const foe = theirs.active;
    const foeHp = foe ? remainingHp(foe, state) : 0;
    let hitsNow = 0;
    let hitsNext = 0;
    const board = foe ? { ...state, turn: me } : state;
    const own = (p: PokemonInPlay, active: boolean) => {
      const i = this.own.get(p.card.name);
      if (i === undefined) return;
      put(base[active ? 'active' : 'bench'] + i, active ? 1 : 0.5);
      put(base.damage + i, (p.damageCounters * 10) / (p.card.hp ?? 100));
      for (const id of p.energyCards) {
        const type = ENERGY.indexOf(CARD_DB[id]?.provides ?? 'Colorless');
        put(base.typed + i * ENERGY.length + Math.max(0, type), 0.5);
      }
      const energy = energyOn(state, p);
      // (What it will attack with once evolved: Fire and Psychic on one Dreepy are worth more than on two.)
      const goal = this.goals.get(p.card.name);
      const missing = goal ? shortfall(energy, goal) : 9;
      if (missing === 0) put(base.paid + i, 0.5);
      else if (missing === 1) put(base.almost + i, 0.5);
      let best = 9;
      let most = 0;
      for (const attack of p.card.attacks ?? []) {
        const short = shortfall(energy, attackCostOf(state, p, attack));
        // (The attack that hits hardest is the one that counts as ready.)
        if (attack.damage >= most) {
          most = attack.damage;
          best = short;
        }
        if (foe && short <= 1) {
          const view = active
            ? board
            : { ...board, players: { ...board.players, [me]: { ...mine, active: p } } };
          const does = estimateAttackDamage(view, me, { attack, source: p }, 'active');
          if (short === 0) hitsNow = Math.max(hitsNow, does);
          hitsNext = Math.max(hitsNext, does);
        }
      }
      if (best === 0) put(base.ready + i, 0.5);
      else if (best === 1) put(base.near + i, 0.5);
    };
    if (mine.active) own(mine.active, true);
    for (const p of mine.bench) own(p, false);

    // Their board.
    const foeNames: string[] = [];
    let foeReach = 0;
    let foeEnergy = 0;
    const seeFoe = (p: PokemonInPlay, active: boolean) => {
      foeNames.push(p.card.name);
      const i = this.foes.get(p.card.name);
      if (i !== undefined && active) put(base.foeActive + i, 1);
      if (i !== undefined && p.energyCards.length)
        put(base.foeEnergy + i, p.energyCards.length * 0.4);
      foeEnergy += p.energyCards.length;
      const energy = energyOn(state, p);
      for (const attack of p.card.attacks ?? [])
        if (attack.damage > foeReach && shortfall(energy, attackCostOf(state, p, attack)) <= 1)
          foeReach = attack.damage;
      if (active) return;
      const hp = remainingHp(p, state);
      const step = HP_STEPS.findIndex((most) => hp <= most);
      const bucket = step < 0 ? HP_STEPS.length : step;
      put(base.foeHp + bucket * 3 + Math.min(3, p.card.prizeValue ?? 1) - 1, 0.5);
    };
    if (foe) seeFoe(foe, true);
    for (const p of theirs.bench) seeFoe(p, false);
    counts('foePlay', this.foes, foeNames, 0.5);
    const list = state.deckLists?.[them];
    if (list) for (const i of this.foesIn(list)) put(base.foeList + i, 0.5);

    if (state.stadium) {
      const i = this.stadiums.get(nameOf(state.stadium));
      if (i !== undefined) put(base.stadium + i * 2 + (state.stadiumOwner === me ? 0 : 1), 1);
    }

    // The rest, in numbers.
    let flag = base.flags;
    const next = (value: number) => {
      put(flag, value);
      flag += 1;
    };
    next(turnOver ? 1 : 0);
    const left = mine.prizes.length;
    const right = theirs.prizes.length;
    for (let n = 1; n <= 6; n += 1) next(left === n ? 1 : 0);
    for (let n = 1; n <= 6; n += 1) next(right === n ? 1 : 0);
    next((right - left) / 3);
    next(mine.hand.length / 6);
    next(theirs.hand.length / 6);
    next(theirs.hand.length >= 7 ? 1 : 0);
    next(mine.deck.length / 30);
    next(mine.deck.length <= 5 ? 1 : 0);
    next(theirs.deck.length / 30);
    next(Math.min(state.turnNumber, 16) / 8);
    next(state.turnNumber <= 2 ? 1 : 0);
    next(state.turnNumber <= 4 ? 1 : 0);
    next(mine.bench.length / 5);
    next(mine.bench.length === 0 ? 1 : 0);
    next(theirs.bench.length / 5);
    next(theirs.bench.length === 0 ? 1 : 0);
    next(foeEnergy / 4);
    next(foeReach / 200);
    next(handLockReason(state, them, 'Item') ? 1 : 0);
    next(handLockReason(state, them, 'Supporter') ? 1 : 0);
    next(handLockReason(state, me, 'Item') ? 1 : 0);
    if (foe) {
      const prize = foe.card.prizeValue ?? 1;
      next(foeHp / 200);
      next((foe.damageCounters * 10) / (foe.card.hp ?? 100));
      next(prize === 2 ? 1 : 0);
      next(prize >= 3 ? 1 : 0);
      next(hitsNow >= foeHp ? 1 : 0);
      next(hitsNow >= foeHp ? prize / 2 : 0);
      next(hitsNext >= foeHp ? 1 : 0);
      next(hitsNext >= foeHp ? prize / 2 : 0);
      next(Math.min(1, hitsNow / Math.max(10, foeHp)));
      next(Math.min(1, hitsNext / Math.max(10, foeHp)));
      next(hitsNow >= foeHp && prize >= left ? 1 : 0);
      next(foe.status.length ? 1 : 0);
      next(foe.status.includes('Asleep') || foe.status.includes('Paralyzed') ? 1 : 0);
      next(foe.energyCards.length / 3);
      next(foe.energyCards.length < retreatCostOf(state, them, foe).cost ? 1 : 0);
      next(foe.tools.length ? 1 : 0);
    } else {
      next(1);
      flag += 15;
    }
    if (mine.active) {
      const hp = remainingHp(mine.active, state);
      const prize = mine.active.card.prizeValue ?? 1;
      const threat = foe ? threatTo(state, me, mine.active) : 0;
      next(hp / 200);
      next(threat / 200);
      next(threat >= hp ? 1 : 0);
      next(threat >= hp ? prize / 2 : 0);
      next(threat >= hp && prize >= right ? 1 : 0);
      next(Math.min(1.5, threat / Math.max(10, hp)));
      next(mine.active.status.length ? 1 : 0);
      next(
        Math.max(0, retreatCostOf(state, me, mine.active).cost - mine.active.energyCards.length) /
          2,
      );
      next(prize / 2);
      next(mine.active.tools.length ? 1 : 0);
    } else {
      next(1);
      flag += 9;
    }
    // What a gust gives up, and what my Bench is worth to them.
    let reachable = 0;
    let gives = 0;
    let hurt = 0;
    for (const p of mine.bench) {
      const hp = remainingHp(p, state);
      if (hp <= foeReach) {
        reachable += 1;
        gives = Math.max(gives, p.card.prizeValue ?? 1);
      }
      hurt += p.damageCounters;
    }
    next(reachable / 3);
    next(gives / 2);
    next(gives >= right ? 1 : 0);
    next(hurt / 10);
    let foeHurt = 0;
    let worth = 0;
    for (const p of theirs.bench) {
      foeHurt += p.damageCounters;
      worth += p.card.prizeValue ?? 1;
    }
    next(foeHurt / 10);
    next(worth / 6);
    return { at, x };
  }

  private lists = new WeakMap<string[], number[]>();
  private foesIn(list: string[]): number[] {
    let known = this.lists.get(list);
    if (!known) {
      known = [...new Set(list.map((id) => this.foes.get(CARD_DB[id]?.name ?? '')))].filter(
        (i): i is number => i !== undefined,
      );
      this.lists.set(list, known);
    }
    return known;
  }
}
