import { CARD_DB } from '../cards/data';
import { MAX_COPIES, checkDeckRules, deckProblem } from '../cards/deckRules';
import { gainCards } from './packs';
import { isBasicEnergyCard, journeyCard } from './pool';
import { RIVALS, type Rival } from './rivals';
import type { BattleResult, JourneyDeck, JourneySave } from './save';

/** The chapter's progress: who can be battled, with what deck, and what a battle pays. */

/** Coins for the end of a battle. Conceding pays nothing. */
export const BATTLE_COINS = { firstWin: 300, firstBossWin: 500, rematchWin: 100, loss: 25 };

export const rivalOf = (id: string | undefined): Rival | undefined =>
  RIVALS.find((rival) => rival.id === id);

export const winsOver = (save: JourneySave, rival: Rival): number =>
  save.rivals[rival.id]?.wins ?? 0;

/**
 * The last rival still to beat before this one can be battled, or undefined when nobody is left. All the earlier ones count: a save
 * from before the order changed (Katy was second) may have beaten a later one already. Beaten rivals can always be battled
 * again.
 */
export const waitsFor = (save: JourneySave, rival: Rival): Rival | undefined =>
  winsOver(save, rival) > 0
    ? undefined
    : RIVALS.slice(0, RIVALS.indexOf(rival))
        .filter((one) => winsOver(save, one) === 0)
        .at(-1);

export const unlocked = (save: JourneySave, rival: Rival): boolean => !waitsFor(save, rival);

/** The first rival not beaten yet, or undefined when the chapter is cleared. */
export const nextRival = (save: JourneySave): Rival | undefined =>
  RIVALS.find((rival) => winsOver(save, rival) === 0);

/** What the next win against this rival pays. */
export const winCoins = (save: JourneySave, rival: Rival): number =>
  winsOver(save, rival) > 0
    ? BATTLE_COINS.rematchWin
    : rival.boss
      ? BATTLE_COINS.firstBossWin
      : BATTLE_COINS.firstWin;

/** Why a deck can't be taken into a battle, or null when it can. */
export function whyNotPlayable(save: JourneySave, deck: JourneyDeck): string | null {
  const problem = deckProblem(deck.cards) ?? checkDeckRules(deck.cards).issues[0];
  if (problem) return problem;
  const copies = new Map<string, number>();
  const named = new Map<string, number>();
  for (const id of deck.cards) {
    const card = CARD_DB[id];
    if (isBasicEnergyCard(card)) continue;
    copies.set(id, (copies.get(id) ?? 0) + 1);
    named.set(card.name, (named.get(card.name) ?? 0) + 1);
  }
  const many = [...named].find(([, count]) => count > MAX_COPIES);
  if (many) return `It has ${many[1]} ${many[0]}; a deck may have ${MAX_COPIES}.`;
  const missing = [...copies].reduce(
    (sum, [id, count]) => sum + Math.max(0, count - (save.owned[id] ?? 0)),
    0,
  );
  return missing > 0 ? `You are missing ${missing} of its cards.` : null;
}

/** The deck the player battles with: the one chosen last, or the first that can be played. */
export const battleDeck = (save: JourneySave): JourneyDeck | undefined =>
  save.decks.find((deck) => deck.id === save.battleDeck && !whyNotPlayable(save, deck)) ??
  save.decks.find((deck) => !whyNotPlayable(save, deck));

/** The cards a first win lets the player choose from: one of each in the rival's deck, Pokemon first as in the list. */
export const prizeCards = (rival: Rival): string[] =>
  [...new Set(rival.cards)].filter((id) => !isBasicEnergyCard(CARD_DB[id]));

/** The save after a battle: the record, the coins and the result to show. The same game never counts twice. */
export function finishBattle(
  save: JourneySave,
  battle: { game: string; rival: string; won: boolean; conceded: boolean },
): JourneySave {
  const rival = rivalOf(battle.rival);
  if (!rival || save.lastGame === battle.game) return save;
  const { wins = 0, losses = 0 } = save.rivals[rival.id] ?? {};
  const first = battle.won && wins === 0;
  const coins = battle.won ? winCoins(save, rival) : battle.conceded ? 0 : BATTLE_COINS.loss;
  const result: BattleResult = { rival: rival.id, won: battle.won, coins, choose: first };
  return {
    ...save,
    coins: save.coins + coins,
    lastGame: battle.game,
    rivals: {
      ...save.rivals,
      [rival.id]: battle.won ? { wins: wins + 1, losses } : { wins, losses: losses + 1 },
    },
    // (A card still to be chosen from an earlier win isn't lost when another battle ends.)
    results: [...save.results.filter((one) => one.choose), result],
  };
}

/** Take a card from the rival's deck for a first win, which closes its result. */
export function takePrize(save: JourneySave, cardId: string): JourneySave {
  const result = save.results[0];
  const rival = rivalOf(result?.rival);
  if (!result?.choose || !rival || !prizeCards(rival).includes(cardId) || !journeyCard(cardId))
    return save;
  const { owned, coins } = gainCards(save.owned, [cardId]);
  return { ...save, owned, coins: save.coins + coins, results: save.results.slice(1) };
}

export const chapterCleared = (save: JourneySave): boolean =>
  RIVALS.every((rival) => winsOver(save, rival) > 0);
