import { it } from 'vitest';
import { applyAction, createInitialState } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import type { GameState, PlayerId } from '../../engine/types';
import { OPPONENT_DECKS } from '../../opponents';
import { actingPlayer, chooseAction, runBotSetup } from '../bot';
import { env } from './harness';

// Night Stretcher in Dragapult vs Mega Lucario: when it is played, what it takes back, whether that card is used
// the same turn, and what was in the discard pile it could have taken instead.
// STRETCH=1 [STRETCH_N=500] [STRETCH_SEED=1000] npx vitest run src/ai/tune/stretcher
const d = (n: string) => OPPONENT_DECKS.find((x) => x.name === n)!.cards;
const NS = 'Night Stretcher';

it.skipIf(!env.STRETCH)('night stretcher', () => {
  const n = Number(env.STRETCH_N ?? 500);
  const base = Number(env.STRETCH_SEED ?? 1000);
  const t: Record<string, number> = {};
  const inc = (k: string, by = 1) => (t[k] = (t[k] ?? 0) + by);
  for (let i = 0; i < n; i++) {
    const first = i % 2 === 0;
    const seat: PlayerId = (i >> 1) % 2 === 0 ? 'player' : 'bot';
    const them: PlayerId = seat === 'player' ? 'bot' : 'player';
    let s: GameState = createInitialState(base + i, {
      playerDeck: seat === 'player' ? d('Dragapult') : d('Mega Lucario'),
      botDeck: seat === 'bot' ? d('Dragapult') : d('Mega Lucario'),
      deckNames: { [seat]: 'Dragapult', [them]: 'Mega Lucario' } as Partial<Record<PlayerId, string>>,
    });
    s = applyAction(s, { type: 'ChooseFirst', player: s.setup!.coinWinner, first: first ? seat : them });
    s = runBotSetup(runBotSetup(s, 'player'), 'bot');
    let ourTurn = 0;
    let lastKey = '';
    let lostLast = false; // one of ours was Knocked Out during their last turn
    let koThisTheirTurn = false;
    let pending: { taken: string | null; turn: number; tag: string } | null = null;
    const played: string[] = [];
    let fezChances = 0;
    for (let k = 0; s.phase !== 'game-over' && k < 4000; k++) {
      const key = `${s.turn}:${s.turnNumber}`;
      if (key !== lastKey) {
        lastKey = key;
        if (s.turn === seat) {
          ourTurn++;
          lostLast = koThisTheirTurn;
          koThisTheirTurn = false;
          const me = s.players[seat];
          const names = (ids: string[]) => ids.map((id) => CARD_DB[id].name);
          if (
            lostLast &&
            names(me.hand).includes(NS) &&
            names(me.discard).includes('Fezandipiti ex') &&
            ![me.active, ...me.bench].some((p) => p?.card.name === 'Fezandipiti ex')
          )
            fezChances++;
        } else {
          koThisTheirTurn = false;
        }
      }
      const who = actingPlayer(s);
      const a = chooseAction(s, who);
      const before = s;
      // Turn end: was the card taken back used?
      if (who === seat && pending && (a.type === 'EndTurn' || a.type === 'Attack')) {
        const still = s.players[seat].hand.filter((id) => CARD_DB[id].name === pending!.taken).length;
        inc(`taken ${pending.tag} -> ${still > 0 ? 'still in hand at turn end' : 'used this turn'}`);
        pending = null;
      }
      if (who === seat && a.type === 'UseTrainer' && CARD_DB[a.cardId].name === NS) {
        const disc = s.players[seat].discard.map((id) => CARD_DB[id]);
        const pokemon = [...new Set(disc.filter((c) => c.supertype === 'Pokemon').map((c) => c.name))].sort();
        const energy = [...new Set(disc.filter((c) => c.supertype === 'Energy').map((c) => c.name.replace(' Energy', '')))].sort();
        inc(`play on our turn ${Math.min(ourTurn, 6)}${lostLast ? ' (after losing a Pokemon)' : ''}`);
        played.push(`${pokemon.join('/')}|${energy.join('/')}`);
        pending = { taken: null, turn: ourTurn, tag: '' };
        const handBefore = s.players[seat].hand.slice();
        s = applyAction(s, a);
        // Resolve the choice (the bot's own), then see what came to hand.
        for (let j = 0; j < 5 && s.pendingChoice && actingPlayer(s) === seat; j++) s = applyAction(s, chooseAction(s, seat));
        const gained = s.players[seat].hand.filter((id) => !handBefore.includes(id));
        const name = gained.length ? CARD_DB[gained[0]].name : '(nothing)';
        pending.taken = name;
        const hadFez = pokemon.includes('Fezandipiti ex');
        const hadDrag = pokemon.includes('Dragapult ex');
        const tag = `${name}${lostLast ? ' after KO' : ''}`;
        pending.tag = tag;
        inc(`took ${tag}`);
        if (hadFez && name !== 'Fezandipiti ex') inc(`Fez in discard, took ${name}${lostLast ? ' (after KO)' : ''}`);
        if (hadDrag && name !== 'Dragapult ex') inc(`Dragapult ex in discard, took ${name}`);
        continue;
      }
      s = applyAction(s, a);
      if (before.turn === them) {
        const was = [before.players[seat].active, ...before.players[seat].bench].filter((x) => !!x).length;
        const now = [s.players[seat].active, ...s.players[seat].bench].filter((x) => !!x).length;
        if (now < was && s.players[seat].discard.length > before.players[seat].discard.length) koThisTheirTurn = true;
      }
    }
    const won = s.winner === seat;
    const me = s.players[seat];
    const where = (zone: string[]) => zone.filter((id) => CARD_DB[id].name === NS).length;
    const unused = where(me.hand) + where(me.deck) + where(me.prizes);
    inc(`${won ? 'W' : 'L'} games`);
    inc(`${won ? 'W' : 'L'} Night Stretcher played`, played.length);
    inc(`${won ? 'W' : 'L'} Night Stretcher discarded without play`, where(me.discard) - played.length);
    inc(`${won ? 'W' : 'L'} Night Stretcher never played (hand/deck/prizes at end)`, unused);
    inc(`Fez chances (Fez KO'd earlier, a Pokemon lost last turn, Stretcher in hand, no Fez in play)`, fezChances);
  }
  for (const [k, v] of Object.entries(t).sort()) console.log('NS', k, v);
}, 900000);
