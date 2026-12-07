import { CARD_DB } from '../cards/data';
import { applyAction, canPlayTrainer, other, type Action } from '../engine/actions';
import { energyOn, retreatCostOf } from '../engine/passives';
import type { GameState, PendingChoice, PlayerId, PokemonInPlay } from '../engine/types';
import { bestPayable } from './moves';
import { usableAttacks } from './situation';
import { bestLine } from './koPlan';
import { lastingFirst } from './plan';

/** Team Rocket's cards that need their own handling: Giovanni, Miracle Headset, Supporters held as ammunition. */

export const GIOVANNI = "Team Rocket's Giovanni";

const after = (state: GameState, action: Action): GameState | null => {
  const next = applyAction(state, action);
  return next === state ? null : next;
};

export const TRANSCEIVER = "Team Rocket's Transceiver";

const isAmmo = (id: string) =>
  CARD_DB[id].name.includes('Team Rocket') && !!CARD_DB[id].subtypes?.includes('Supporter');

interface Reached {
  state: GameState;
  steps: Action[];
}

/** Transceiver played for the first Supporter of the deck that `wanted` accepts, or null. */
export function transceive(
  state: GameState,
  me: PlayerId,
  wanted: (name: string) => boolean = (name) => name !== GIOVANNI,
): Reached | null {
  const cardId = state.players[me].hand.find((id) => CARD_DB[id].name === TRANSCEIVER);
  if (!cardId) return null;
  const index = state.players[me].deck.findIndex((id) => isAmmo(id) && wanted(CARD_DB[id].name));
  if (index < 0) return null;
  const play: Action = { type: 'UseTrainer', player: me, cardId };
  const asked = after(state, play);
  const pick: Action = { type: 'ResolveSearch', player: me, picks: [index] };
  const next = asked && after(asked, pick);
  return next ? { state: next, steps: [play, pick] } : null;
}

/** Every Transceiver in hand, then Miracle Headset, played for more cards for Rocket Feathers. */
function reload(from: Reached, me: PlayerId): Reached {
  let { state, steps } = from;
  for (let found = transceive(state, me); found; found = transceive(state, me)) {
    state = found.state;
    steps = [...steps, ...found.steps];
  }
  const cardId = state.players[me].hand.find((id) => CARD_DB[id].name === 'Miracle Headset');
  const play: Action | null = cardId ? { type: 'UseTrainer', player: me, cardId } : null;
  const asked = play && after(state, play);
  if (play && asked?.pendingChoice) {
    const pick: Action = {
      type: 'ResolveChoice',
      player: me,
      picks: headsetPicks(asked.pendingChoice),
    };
    const next = after(asked, pick);
    if (next) return { state: next, steps: [...steps, play, pick] };
  }
  return { state, steps };
}

const giovanniInHand = (state: GameState, me: PlayerId) =>
  state.players[me].hand.find(
    (id) => CARD_DB[id].name === GIOVANNI && canPlayTrainer(state, me, id),
  );

/**
 * Every way Giovanni can be played now, from the hand or fetched by Transceiver, with and without reloading the
 * hand first: the position after both switches (and after the turn's Energy onto the new Active, if that is still
 * to come), the moves to it, and which of their Benched Pokemon was gusted.
 */
export function giovanniPlays(state: GameState, me: PlayerId): (Reached & { gusted: number })[] {
  const { players, turnFlags } = state;
  // (Cheap checks first: this is asked of every position the Knock Out search tries.)
  if (turnFlags.supporterPlayed || players[me].bench.length === 0) return [];
  if (players[other(me)].bench.length === 0) return [];
  const base = giovanniInHand(state, me)
    ? { state, steps: [] }
    : transceive(state, me, (name) => name === GIOVANNI);
  if (!base || !giovanniInHand(base.state, me)) return [];
  const full = reload(base, me);
  return [base, ...(full.steps.length > base.steps.length ? [full] : [])].flatMap((from) =>
    switched(from, me),
  );
}

function switched(from: Reached, me: PlayerId): (Reached & { gusted: number })[] {
  const cardId = giovanniInHand(from.state, me)!;
  const walk = (
    at: GameState,
    steps: Action[],
    gusted: number,
  ): (Reached & { gusted: number })[] => {
    const choice = at.pendingChoice;
    if (choice) {
      return choice.options.flatMap((option, index) => {
        const pick: Action = { type: 'ResolveChoice', player: me, picks: [index] };
        const next = after(at, pick);
        const slot = option.kind === 'pokemon' && typeof option.slot === 'number' ? option.slot : 0;
        // (The gust is the last question asked.)
        return next ? walk(next, [...steps, pick], slot) : [];
      });
    }
    const charged = lastingFirst(at.players[me].hand)
      .filter((id) => CARD_DB[id].supertype === 'Energy')
      .flatMap((id) => {
        const attach: Action = { type: 'AttachEnergy', player: me, cardId: id, target: 'active' };
        const next = after(at, attach);
        return next ? [{ state: next, steps: [...steps, attach], gusted }] : [];
      });
    // Brave Bangle on the new Active, for the 30 more a Knock Out on an ex may need.
    return [{ state: at, steps, gusted }, ...charged].flatMap((reached) => {
      const tool = reached.state.players[me].hand.find((id) => CARD_DB[id].name === 'Brave Bangle');
      if (!tool) return [reached];
      const wear: Action = { type: 'AttachTool', player: me, cardId: tool, target: 'active' };
      const next = after(reached.state, wear);
      return next ? [reached, { state: next, steps: [...reached.steps, wear], gusted }] : [reached];
    });
  };
  const play: Action = { type: 'UseTrainer', player: me, cardId };
  const asked = after(from.state, play);
  return asked ? walk(asked, [...from.steps, play], 0) : [];
}

const worth = (state: GameState, me: PlayerId): number => {
  const line = bestLine(state, me);
  return line ? line.prizes + (line.wins ? 10 : 0) : 0;
};

/**
 * What Transceiver takes when one Supporter makes a better Knock Out (Giovanni for a gust, or one more for Rocket
 * Feathers): its place in the deck, or null to leave the plan's search order to it.
 */
export function transceiverPick(state: GameState, me: PlayerId): number | null {
  const deck = state.players[me].deck;
  let best: number | null = null;
  // (Taking nothing is the mark to beat.)
  const none = after(state, { type: 'ResolveSearch', player: me, picks: [] });
  let most = none ? worth(none, me) : 0;
  const tried = new Set<string>();
  deck.forEach((id, index) => {
    if (!isAmmo(id) || tried.has(CARD_DB[id].name)) return;
    tried.add(CARD_DB[id].name);
    const next = after(state, { type: 'ResolveSearch', player: me, picks: [index] });
    const value = next ? worth(next, me) : 0;
    if (value > most) [best, most] = [index, value];
  });
  return best;
}

/**
 * Roto-Stick before the turn's Knock Out is chosen, when the Supporters it could find would make a better one. It
 * asks by what is left in the deck, never by the order of its cards.
 */
export function rotoStickFirst(state: GameState, me: PlayerId): Action | null {
  if (state.phase !== 'main' || state.turn !== me) return null;
  const side = state.players[me];
  const cardId = side.hand.find(
    (id) => CARD_DB[id].name === 'Roto-Stick' && canPlayTrainer(state, me, id),
  );
  if (!cardId) return null;
  // The most it could bring: 4, a Giovanni among them if the deck holds one.
  const hoped = side.deck
    .filter(isAmmo)
    .sort((a, b) => Number(CARD_DB[b].name === GIOVANNI) - Number(CARD_DB[a].name === GIOVANNI))
    .slice(0, 4);
  const hand = [...side.hand, ...hoped];
  const lucky = { ...state, players: { ...state.players, [me]: { ...side, hand } } };
  return worth(lucky, me) > worth(state, me) ? { type: 'UseTrainer', player: me, cardId } : null;
}

/** Lower is better to leave in the opponent's Active Spot: unable to attack, then unable to retreat. */
function threatening(state: GameState, owner: PlayerId, pokemon: PokemonInPlay): number {
  const energy = energyOn(state, pokemon).length;
  const { cost } = retreatCostOf(state, owner, pokemon);
  const attacks = Number(bestPayable(state, pokemon) >= 0);
  return attacks * 1000 + Number(energy >= cost) * 100 + energy * 10 - cost;
}

/**
 * Giovanni's two questions: the picks that lead to the best Knock Out. Without one, our Pokemon with the most
 * Energy comes up, and theirs least able to attack or get away.
 */
export function giovanniChoice(state: GameState, me: PlayerId, choice: PendingChoice): Action {
  const value = (at: GameState): number => {
    if (at.pendingChoice) {
      return Math.max(
        0,
        ...at.pendingChoice.options.map((_, index) => {
          const next = after(at, { type: 'ResolveChoice', player: me, picks: [index] });
          return next ? value(next) : 0;
        }),
      );
    }
    return worth(at, me);
  };
  const scores = choice.options.map((option, index) => {
    const next = after(state, { type: 'ResolveChoice', player: me, picks: [index] });
    const pokemon =
      option.kind === 'pokemon' && typeof option.slot === 'number'
        ? state.players[option.owner].bench[option.slot]
        : undefined;
    const tie = !pokemon
      ? 0
      : option.kind === 'pokemon' && option.owner === me
        ? pokemon.energyCards.length
        : -threatening(state, other(me), pokemon);
    return (next ? value(next) : 0) * 10000 + tie;
  });
  return { type: 'ResolveChoice', player: me, picks: [scores.indexOf(Math.max(...scores))] };
}

/**
 * Giovanni with no Knock Out: only to get a Porygon or Articuno that can't retreat out of the way of a Benched
 * Honchkrow.
 */
export function unstick(state: GameState, me: PlayerId): Action | null {
  const { active, bench } = state.players[me];
  const cardId = giovanniInHand(state, me);
  if (!cardId || !active || state.players[me].deck.length === 0) return null;
  if (!/^Team Rocket's (Porygon|Articuno)/.test(active.card.name)) return null;
  if (state.turnFlags.retreated || active.energyCards.length > 0) return null;
  return bench.some((p) => p.card.name === "Team Rocket's Honchkrow")
    ? { type: 'UseTrainer', player: me, cardId }
    : null;
}

/**
 * An Active Murkrow that wouldn't use Deceit even with the Energy: its Team Rocket's Energy goes to a Benched
 * Murkrow, out of the way of the next attack.
 */
export function benchedEnergy(state: GameState, me: PlayerId): Action | null {
  const { active, bench, hand } = state.players[me];
  if (active?.card.name !== "Team Rocket's Murkrow") return null;
  const cardId = hand.find((id) => CARD_DB[id].name === "Team Rocket's Energy");
  const target = bench.findIndex(
    (p) => p.card.name === "Team Rocket's Murkrow" && p.energyCards.length === 0,
  );
  if (!cardId || target < 0) return null;
  const charged = after(state, { type: 'AttachEnergy', player: me, cardId, target: 'active' });
  const deceits =
    !!charged && usableAttacks(charged, me).some((entry) => entry.attack.name === 'Deceit');
  return deceits ? null : { type: 'AttachEnergy', player: me, cardId, target };
}

/** Miracle Headset takes 2: Ariana (to draw) and Giovanni first, though any is ammunition. */
export function headsetPicks(choice: PendingChoice): number[] {
  const order = ['Ariana', 'Giovanni', 'Archer', 'Petrel', 'Proton'];
  // (Its options are cards in the discard pile; `label` is not needed.)
  return choice.options
    .map((option, index) => ({
      index,
      rank: order.findIndex(
        (short) => option.kind === 'discard' && CARD_DB[option.cardId]?.name.endsWith(short),
      ),
    }))
    .sort((a, b) => (a.rank + 1 || 9) - (b.rank + 1 || 9))
    .slice(0, choice.max)
    .map((entry) => entry.index);
}

/**
 * The user: Transceiver and Roto-Stick wait until after Ariana, who draws more with fewer cards in hand. Her card
 * id while she can go first (the bot also asks that she is the Supporter it means to play): not when the turn's Knock Out takes Giovanni, or needs her in hand.
 */
export function arianaFirst(state: GameState, me: PlayerId): string | null {
  const { hand } = state.players[me];
  const ariana = hand.find(
    (id) => CARD_DB[id].name === "Team Rocket's Ariana" && canPlayTrainer(state, me, id),
  );
  if (!ariana || spoilsKnockOut(state, me, ariana)) return null;
  const gusts = bestLine(state, me)?.steps.some(
    (step) => step.type === 'UseTrainer' && CARD_DB[step.cardId].name === GIOVANNI,
  );
  return gusts ? null : ariana;
}

/** Whether this card is one that waits for Ariana (see `arianaFirst`). */
export const waitsForAriana = (id: string): boolean =>
  CARD_DB[id].name === TRANSCEIVER || CARD_DB[id].name === 'Roto-Stick';

/**
 * The user: a Supporter is played every turn, except when it would cost a Knock Out of 2+ Prizes or the game
 * (Rocket Feathers counts it).
 */
export function spoilsKnockOut(state: GameState, me: PlayerId, cardId: string): boolean {
  const card = CARD_DB[cardId];
  if (!card.name.startsWith("Team Rocket's ") || !card.subtypes?.includes('Supporter'))
    return false;
  const line = bestLine(state, me);
  if (!line || (!line.wins && line.prizes < 2)) return false;
  const side = state.players[me];
  const hand = side.hand.slice();
  hand.splice(hand.indexOf(cardId), 1);
  const without = { ...state, players: { ...state.players, [me]: { ...side, hand } } };
  return (bestLine(without, me)?.prizes ?? 0) < line.prizes;
}
