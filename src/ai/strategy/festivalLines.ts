import { CARD_DB } from '../../cards/data';
import { isBasicPokemon } from '../../engine/helpers';
import { remainingHp } from '../../engine/damage';
import type { GameState, PlayerId } from '../../engine/types';

/** Festival Lead Knock Out lines: what damage one turn reaches, from the card texts (docs/ai/festival-lead-ko-table.md). */

export type KoLine = {
  attacker: 'Dipplin' | 'Seaking';
  /** Benched Pokemon Do the Wave counts (Seaking's Rapid Draw ignores the Bench: 0). */
  bench: number;
  bangle: boolean;
  /** One Supporter a turn: Kieran and Gladion's never combine. */
  supporter: "Gladion's Final Battle" | 'Kieran' | null;
  grounds: boolean;
  /** Total damage to the Active: every hit gets every modifier, Festival Grounds makes two hits. */
  damage: number;
};

const MAX_BENCH = 5;

/** Pieces the line has to assemble (a rough cost: Bench cards, Bangle, the Supporter, Grounds, a Seaking to evolve into). */
const cost = (line: Omit<KoLine, 'damage'>) =>
  line.bench +
  +line.bangle +
  +!!line.supporter +
  +line.grounds +
  (line.attacker === 'Seaking' ? 2 : 0);

/**
 * Every line that Knocks Out an Active with `hp`, cheapest first. Brave Bangle and Kieran only add against an ex (Kieran
 * also a V); Gladion's adds against any Active. Dipplin and Seaking have no Rule Box, so all three apply to them.
 */
export function koLines(hp: number, ex: boolean): KoLine[] {
  const lines: KoLine[] = [];
  for (const attacker of ['Dipplin', 'Seaking'] as const) {
    for (const bench of attacker === 'Dipplin'
      ? Array.from({ length: MAX_BENCH + 1 }, (_, n) => n)
      : [0]) {
      for (const bangle of [false, true]) {
        for (const supporter of [null, "Gladion's Final Battle", 'Kieran'] as const) {
          for (const grounds of [false, true]) {
            const hit =
              (attacker === 'Dipplin' ? 20 * bench : 60) +
              (ex && bangle ? 30 : 0) +
              (ex && supporter === 'Kieran' ? 30 : 0) +
              (supporter === "Gladion's Final Battle" ? 80 : 0);
            const line = { attacker, bench, bangle, supporter, grounds };
            // A modifier that adds nothing (Bangle or Kieran on a non-ex) is not a piece worth fetching.
            if ((!ex && (bangle || supporter === 'Kieran')) || hit * (grounds ? 2 : 1) < hp)
              continue;
            lines.push({ ...line, damage: hit * (grounds ? 2 : 1) });
          }
        }
      }
    }
  }
  return lines.sort((a, b) => cost(a) - cost(b) || a.damage - b.damage);
}

/** A piece a line still lacks: `hand` it is held (play or attach it), `deck` it must be found, `bench` is Bench slots to fill. */
export type Missing = {
  card: string;
  piece: 'attacker' | 'bangle' | 'supporter' | 'grounds' | 'bench';
  from: 'hand' | 'deck';
  count: number;
};

export type PlannedLine = { line: KoLine; missing: Missing[]; finds: number };

const GROUNDS = 'Festival Grounds';
const BANGLE = 'Brave Bangle';
const POFFIN = 'Buddy-Buddy Poffin';

/**
 * The cheapest line against the opponent's Active that the cards left can still complete, with what it lacks. `finds`
 * counts the pieces that must come out of the deck (the search cost); held pieces and Bench slots filled from the hand cost nothing.
 * Bench slots come from Basics in hand, then Poffin; a line that can't fill them, or whose attacker has no settled pre-evolution, is out.
 * Null when there is no opponent Active, or no line is possible (a piece is in no zone: Prized or discarded).
 */
export function bestKoLine(state: GameState, me: PlayerId): PlannedLine | null {
  const target = state.players[me === 'player' ? 'bot' : 'player'].active;
  if (!target) return null;
  const { hand, deck, active, bench } = state.players[me];
  const inPlay = [active, ...bench].filter((p) => p !== null);
  const names = (ids: string[]) => ids.map((id) => CARD_DB[id].name);
  const [inHand, inDeck] = [names(hand), names(deck)];
  const count = (zone: string[], name: string) => zone.filter((n) => n === name).length;
  const where = (name: string): 'hand' | 'deck' | null =>
    count(inHand, name) ? 'hand' : count(inDeck, name) ? 'deck' : null;
  const ex = target.card.tags?.includes('ex') ?? false;
  const settled = inPlay.filter((p) => p.turnPlayed < state.turnNumber);
  const basicsInHand = hand.filter((id) => isBasicPokemon(CARD_DB[id])).length;
  const smallBasicsInDeck = deck.filter(
    (id) => isBasicPokemon(CARD_DB[id]) && (CARD_DB[id].hp ?? 0) <= 70,
  ).length;

  let best: PlannedLine | null = null;
  for (const line of koLines(remainingHp(target, state), ex)) {
    const missing: Missing[] = [];
    let possible = true;
    const need = (piece: Missing['piece'], name: string, held: boolean) => {
      if (held) return;
      const from = where(name);
      if (from) missing.push({ card: name, piece, from, count: 1 });
      else possible = false;
    };
    const attacker = inPlay.find((p) => p.card.name === line.attacker);
    // Not in play: it comes out of hand or deck, and evolves from a Pokemon already settled in play (not one played this turn).
    const preEvolution = line.attacker === 'Dipplin' ? 'Applin' : 'Goldeen';
    if (!attacker && !settled.some((p) => p.card.name === preEvolution)) continue;
    need('attacker', line.attacker, !!attacker);
    // The Bangle is on the attacker, or in hand / deck (a Bangle on another Pokemon is not counted).
    need(
      'bangle',
      BANGLE,
      !line.bangle || !!attacker?.tools.some((id) => CARD_DB[id].name === BANGLE),
    );
    need('supporter', line.supporter ?? '', !line.supporter);
    need(
      'grounds',
      GROUNDS,
      !line.grounds || (state.stadium !== null && CARD_DB[state.stadium].name === GROUNDS),
    );
    // Bench slots: Basics already in hand first, then Poffin (2 Basics of 70 HP or less from the deck; a copy in hand costs
    // nothing, one in the deck is a find).
    let slots = line.bench - bench.length;
    const fromHand = Math.min(slots, basicsInHand);
    if (fromHand > 0)
      missing.push({ card: 'bench', piece: 'bench', from: 'hand', count: fromHand });
    slots -= fromHand;
    let poffinTargets = smallBasicsInDeck;
    for (const from of ['hand', 'deck'] as const) {
      if (slots <= 0 || poffinTargets <= 0) break;
      if (!(from === 'hand' ? count(inHand, POFFIN) : count(inDeck, POFFIN))) continue;
      const filled = Math.min(slots, 2, poffinTargets);
      missing.push({ card: POFFIN, piece: 'bench', from, count: filled });
      slots -= filled;
      poffinTargets -= filled;
    }
    if (slots > 0) continue;
    if (!possible) continue;
    const finds = missing.filter((m) => m.from === 'deck').length;
    if (
      !best ||
      finds < best.finds ||
      (finds === best.finds && missing.length < best.missing.length)
    ) {
      best = { line, missing, finds };
    }
  }
  return best;
}
