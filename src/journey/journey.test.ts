import { beforeEach, describe as group, expect, it as test, vi } from 'vitest';
import { CARD_LIST, isMainGameCard } from '../cards/data';
import { checkDeckRules } from '../cards/deckRules';
import { readDeckList } from '../cards/decklist';
import { describe, it } from '../testGroup';
import { BATTLE_DECKS } from './battleDecks';
import {
  battleDeck,
  finishBattle,
  nextRival,
  prizeCards,
  takePrize,
  unlocked,
  waitsFor,
  whyNotPlayable,
} from './chapter';
import { PACK_PRICE, gainCards, openPack } from './packs';
import { JOURNEY_POOL, PROMO_CARDS, SET_CARDS, journeyCard } from './pool';
import { RIVALS, type Rival } from './rivals';
import { type JourneySave, SAVE_KEY, backupFile, newSave, parseSave, readBackup } from './save';

describe('Journey cards', () => {
  it('keeps the Journey-only cards out of the main game, its builder and its imports', () => {
    expect(CARD_LIST.some((card) => card.journeyOnly)).toBe(false);
    const list = '2 Nest Ball SVI 181\n1 Spidops ex SVI 19';
    expect(readDeckList(list).cards.every(isMainGameCard)).toBe(true);
    expect(readDeckList(list, JOURNEY_POOL).cards).toEqual(['SVI-181', 'SVI-181', 'SVI-19']);
  });
  it('has all 198 cards of Scarlet & Violet, each with its rarity', () => {
    expect(SET_CARDS.SVI.map((card) => card.id)).toEqual(
      Array.from({ length: 198 }, (_, index) => `SVI-${index + 1}`),
    );
    const count = (rarity: string) => SET_CARDS.SVI.filter((c) => c.rarity === rarity).length;
    expect(['Common', 'Uncommon', 'Rare', 'Double Rare'].map(count)).toEqual([105, 60, 21, 12]);
    expect(PROMO_CARDS).toHaveLength(3);
  });
  it('starts with two legal Battle Decks, which the player owns, and 5 packs', () => {
    const save = newSave();
    for (const deck of BATTLE_DECKS) {
      expect(deck.cards).toHaveLength(60);
      expect(checkDeckRules(deck.cards).issues).toEqual([]);
      for (const id of new Set(deck.cards)) {
        if (journeyCard(id)?.subtypes?.includes('Basic') && id.startsWith('SVE')) continue;
        expect(save.owned[id]).toBeGreaterThanOrEqual(deck.cards.filter((c) => c === id).length);
      }
    }
    expect(save.packs).toEqual({ SVI: 5 });
    expect(Object.values(save.owned).every((count) => count <= 4)).toBe(true);
    // Both decks have 4 Nemona (Uncommon) and 4 Youngster (Common): the second 4 are spare copies.
    expect(save.coins).toBe(4 * 10 + 4 * 5);
  });
});

describe('packs', () => {
  it('has 6 Common, 3 Uncommon and a Rare, all different, and every card can be found', () => {
    let seed = 1;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const found = new Set<string>();
    let double = 0;
    for (let i = 0; i < 1200; i++) {
      const pack = openPack('SVI', random);
      expect(new Set(pack).size).toBe(10);
      const rarities = pack.map((id) => journeyCard(id)!.rarity);
      expect(rarities.filter((r) => r === 'Common')).toHaveLength(6);
      expect(rarities.filter((r) => r === 'Uncommon')).toHaveLength(3);
      if (rarities[9] === 'Double Rare') double += 1;
      else expect(rarities[9]).toBe('Rare');
      pack.forEach((id) => found.add(id));
    }
    expect(found.size).toBe(198);
    expect(double / 1200).toBeGreaterThan(0.13);
    expect(double / 1200).toBeLessThan(0.2);
  });
  it('pays coins for a copy above 4, counting printings of the same card together', () => {
    const five = gainCards({}, Array(5).fill('SVI-19'));
    expect(five.owned['SVI-19']).toBe(4);
    expect(five.coins).toBe(50);
    // Two printings of Professor's Research: the first copy of each is always kept.
    const research = gainCards({ 'SVI-189': 4 }, ['SVI-190', 'SVI-190']);
    expect(research.owned['SVI-190']).toBe(1);
    expect(research.gained.map((one) => one.coins > 0)).toEqual([false, true]);
  });
});

describe('the save', () => {
  it('comes back from a backup file, and other files are refused', () => {
    const save = { ...newSave(), coins: 340 };
    expect(readBackup(backupFile({ save, game: null }))).toEqual({ save, game: null });
    // A battle left unfinished comes along, and nothing else that looks like a game.
    const decks = { player: [], bot: [], journey: 'rival-katy' };
    const game = {
      openedAt: 1,
      turn: 3,
      position: '',
      decks,
      replay: { id: 'a', seed: 1, options: {}, actions: [] },
    };
    expect(readBackup(backupFile({ save, game }))).toEqual({ save, game });
    const other = { ...game, decks: { player: [], bot: [] } };
    expect(readBackup(backupFile({ save, game: other }))).toEqual({ save, game: null });
    expect(readBackup('hello')).toMatch(/not a Journey backup/);
    expect(readBackup('{"kind":"other"}')).toMatch(/not a Journey backup/);
    expect(readBackup(backupFile({ save: { ...save, version: 2 as 1 }, game: null }))).toMatch(
      /newer version/,
    );
    expect(readBackup(backupFile({ save: { ...save, owned: 3 as never }, game: null }))).toMatch(
      /damaged/,
    );
    expect(parseSave({ ...save, coins: -5, owned: { 'SVI-1': 99, nope: 2 } })).toMatchObject({
      coins: 0,
      owned: { 'SVI-1': 4 },
    });
  });
  it('reads a save from before the rivals came', () => {
    const save = newSave();
    const old = { ...save, rivals: undefined, results: undefined };
    expect(parseSave(old)).toEqual(save);
  });
});

describe('the chapter', () => {
  const [youngster, miriam, arven, katy, nemona] = RIVALS;
  const end = (save: JourneySave, rival: Rival, game: string, won: boolean, conceded = false) =>
    finishBattle(save, { game, rival: rival.id, won, conceded });
  it('pays once for a battle, and opens the next rival', () => {
    const save = newSave();
    expect(RIVALS.map((rival) => unlocked(save, rival))).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
    const lost = end(save, youngster, 'a', false);
    expect(lost.coins - save.coins).toBe(25);
    expect(unlocked(lost, miriam)).toBe(false);
    expect(end(lost, youngster, 'b', false, true).coins).toBe(lost.coins);
    const won = end({ ...lost, results: [] }, youngster, 'c', true);
    expect(won.coins - lost.coins).toBe(300);
    expect(unlocked(won, miriam)).toBe(true);
    expect(end(won, youngster, 'c', true)).toBe(won);
    const again = end({ ...won, results: [] }, youngster, 'd', true);
    expect(again.coins - won.coins).toBe(100);
    expect(again.results[0].choose).toBe(false);
    expect(end(save, nemona, 'e', true).coins - save.coins).toBe(500);
  });
  it('goes on with a save in which Katy was the second rival', () => {
    expect(RIVALS.map((rival) => rival.name).join()).toBe('Youngster,Miriam,Arven,Katy,Nemona');
    const beat = (save: JourneySave, rival: Rival) => end(save, rival, rival.id, true);
    const open = (save: JourneySave) => RIVALS.filter((rival) => unlocked(save, rival));
    const old = beat(beat(newSave(), youngster), katy);
    expect(open(old)).toEqual([youngster, miriam, katy]);
    expect(nextRival(old)).toBe(miriam);
    expect(waitsFor(old, nemona)).toBe(arven);
    const on = beat(beat(old, miriam), arven);
    expect(nextRival(on)).toBe(nemona);
    expect(unlocked(on, nemona)).toBe(true);
  });
  it("gives a card of the rival's deck for the first win, kept until it is chosen", () => {
    let save = end(newSave(), youngster, 'a', true);
    expect(takePrize(save, 'SVI-81')).toBe(save);
    save = end(parseSave(JSON.parse(JSON.stringify(save)))!, youngster, 'b', false);
    expect(save.results.map((one) => one.choose)).toEqual([true, false]);
    const staraptor = 'SVI-150';
    const taken = takePrize(save, staraptor);
    expect(taken.owned[staraptor]).toBe((save.owned[staraptor] ?? 0) + 1);
    expect(taken.results).toHaveLength(1);
    expect(prizeCards(youngster).some((id) => id.startsWith('SVE'))).toBe(false);
  });
  it('lets only whole decks of owned cards into a battle', () => {
    const save = newSave();
    expect(save.decks.map((deck) => whyNotPlayable(save, deck))).toEqual([null, null]);
    const borrowed = { id: 'x', name: 'x', cards: [...nemona.cards] };
    expect(whyNotPlayable(save, borrowed)).toMatch(/missing/);
    const short = { ...save.decks[0], cards: save.decks[0].cards.slice(1) };
    expect(whyNotPlayable(save, short)).toMatch(/59/);
    expect(battleDeck({ ...save, decks: [short, save.decks[1]], battleDeck: short.id })).toBe(
      save.decks[1],
    );
  });
});

group('the Journey store', () => {
  const stored = new Map<string, string>();
  let full = false;
  const load = async () => {
    vi.resetModules();
    return (await import('./journeyStore')).useJourneyStore;
  };
  beforeEach(() => {
    stored.clear();
    full = false;
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (full) throw new Error('full');
        stored.set(key, value);
      },
    });
    return () => vi.unstubAllGlobals();
  });

  test('opens packs, builds decks from owned cards, and keeps it all after a reload', async () => {
    let store = await load();
    expect(store.getState().save).toBeNull();
    store.getState().start();
    for (let i = 0; i < 5; i++) expect(store.getState().openPackOf('SVI')).toHaveLength(10);
    expect(store.getState().save!.packs.SVI).toBe(0);

    // With no pack left, one is bought.
    store.setState({ save: { ...store.getState().save!, coins: PACK_PRICE } });
    stored.set(SAVE_KEY, JSON.stringify(store.getState().save));
    expect(store.getState().openPackOf('SVI')).toHaveLength(10);
    const { coins } = store.getState().save!;
    expect(coins).toBeLessThan(PACK_PRICE);
    expect(store.getState().openPackOf('SVI')).toBeNull();

    // No more copies than owned; Basic Energy is free; the main game's other cards don't exist here.
    store.getState().newDeck();
    for (let i = 0; i < 3; i++) store.getState().addCard('SVP-17');
    for (let i = 0; i < 9; i++) store.getState().addCard('SVE-6');
    store.getState().addCard(CARD_LIST.find((card) => !journeyCard(card.id))!.id);
    expect(store.getState().deck).toEqual(['SVP-17', ...Array(9).fill('SVE-6')]);
    store.getState().setDeckName('Mine');
    store.getState().saveDeck();
    const before = store.getState().save;

    store = await load();
    expect(store.getState().save).toEqual(before);
    expect(before!.decks.map((deck) => deck.name)).toEqual([
      'Lucario ex Battle Deck',
      'Ampharos ex Battle Deck',
      'Mine',
    ]);
  });

  test('sets unreadable data aside, and says when the browser refuses to save', async () => {
    stored.set(SAVE_KEY, '{broken');
    const store = await load();
    expect(store.getState().unreadable).toBe(true);
    store.getState().start();
    expect(stored.get(`${SAVE_KEY}.unreadable`)).toBe('{broken');
    full = true;
    store.getState().openPackOf('SVI');
    expect(store.getState().notSaved).toBe(true);
    store.getState().openPackOf('SVI');
    expect(store.getState().save!.packs.SVI).toBe(3);
  });
});
