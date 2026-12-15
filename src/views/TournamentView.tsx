import { useMemo, useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { OPPONENT_DECKS } from '../opponents';
import { hasCustomPlan } from '../ai/strategy/decks';
import { ROUND_NAMES, champion, currentRound, playerMatch, standing, type BestOf, type Tournament } from '../tournament/bracket';
import { useTournamentStore } from '../tournament/tournamentStore';

const POOL = OPPONENT_DECKS.filter((deck) => hasCustomPlan(deck.name)).map((deck) => ({
  name: deck.name,
  cards: deck.cards,
}));

/** One round's matches with their results: the game-end banner and the bracket both show it. */
export function RoundStatus({ t, round, simulating }: { t: Tournament; round: number; simulating: boolean }) {
  return (
    <div className="flex flex-col gap-1 text-left text-sm">
      <div className="ui-eyebrow text-amber-300">{ROUND_NAMES[round]}</div>
      {t.rounds[round].map((m, i) => {
        const name = (id: number) => t.entrants[id];
        const cell = (id: number) => (
          <span
            className={`min-w-0 flex-1 truncate ${
              m.winner === id ? 'font-bold text-amber-300' : m.winner !== null ? 'text-slate-500 line-through' : 'text-slate-200'
            } ${name(id).isPlayer ? 'underline decoration-sky-400' : ''}`}
          >
            {name(id).name}
          </span>
        );
        return (
          <div key={i} className="flex w-72 items-center gap-2 rounded border border-white/10 bg-black/30 px-2 py-1">
            {cell(m.a)}
            <span className="text-[10px] text-slate-500">
              {(t.bestOf ?? 1) > 1 && m.wins ? `${m.wins[0]}–${m.wins[1]}` : m.winner === null && simulating ? '…' : 'vs'}
            </span>
            {cell(m.b)}
          </div>
        );
      })}
    </div>
  );
}

/** The banner's line about where the player stands after the match just played. */
export function tournamentHeadline(t: Tournament, round: number, index: number, won: boolean): string {
  const match = t.rounds[round][index];
  if (match.winner === null) {
    const [a, b] = match.wins ?? [0, 0];
    return `Game ${a + b} ${won ? 'won' : 'lost'}. The ${ROUND_NAMES[round].toLowerCase()} is ${Math.max(a, b)}–${Math.min(a, b)} ${a === b ? '(level)' : ''}`.trim();
  }
  if (standing(t) === 'champion') return 'Tournament champion!';
  if (standing(t) === 'eliminated') return `Eliminated in the ${ROUND_NAMES[round]}`;
  return `${ROUND_NAMES[round]} won. Next: ${ROUND_NAMES[round + 1]}`;
}

function Bracket({ t, simulating }: { t: Tournament; simulating: boolean }) {
  const now = currentRound(t);
  return (
    <div className="flex flex-wrap gap-6">
      {t.rounds.map((matches, round) =>
        matches.length === 0 ? (
          <div key={round} className="flex flex-col gap-1">
            <div className="ui-eyebrow text-slate-600">{ROUND_NAMES[round]}</div>
            <div className="text-xs text-slate-600">To be decided</div>
          </div>
        ) : (
          <div key={round} className={now !== null && round !== now ? 'opacity-60' : ''}>
            <RoundStatus t={t} round={round} simulating={simulating && round === now} />
          </div>
        ),
      )}
    </div>
  );
}

export function TournamentView() {
  const savedDecks = useGameStore((s) => s.savedDecks);
  const { tournament: t, simulating, start, playNext, abandon } = useTournamentStore();
  const choices = useMemo(
    () => [
      ...[...savedDecks].sort((a, b) => a.name.localeCompare(b.name)).map((d) => ({ key: `s:${d.id}`, name: d.name, cards: d.cards, group: 'My decks' })),
      ...OPPONENT_DECKS.map((d) => ({ key: `b:${d.id}`, name: d.name, cards: d.cards, group: 'Bot decks' })),
    ],
    [savedDecks],
  );
  const [pick, setPick] = useState('');
  const [bestOf, setBestOf] = useState<BestOf>(1);
  const chosen = choices.find((c) => c.key === pick) ?? choices[0];
  const next = t ? playerMatch(t) : null;
  const status = t ? standing(t) : null;
  const me = t?.entrants.find((e) => e.isPlayer);
  const button = 'rounded-lg bg-amber-400 px-5 py-2 text-sm font-bold uppercase tracking-wide text-slate-950 shadow hover:bg-amber-300 disabled:opacity-40';

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <header>
        <div className="ui-eyebrow text-amber-300">Tournament</div>
        <h1 className="text-lg font-bold text-slate-100">Eight decks, single elimination</h1>
      </header>

      {!t ? (
        <section className="ui-panel flex max-w-md flex-col gap-3 p-4">
          <label className="text-sm text-slate-300">
            Your deck
            <select
              value={chosen?.key ?? ''}
              onChange={(e) => setPick(e.target.value)}
              className="mt-1 w-full rounded border border-white/15 bg-slate-900 p-2 text-slate-100"
            >
              {['My decks', 'Bot decks'].map((group) => (
                <optgroup key={group} label={group}>
                  {choices.filter((c) => c.group === group).map((c) => (
                    <option key={c.key} value={c.key}>{c.name}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-2 text-sm text-slate-300">
            Match length
            {([1, 3] as const).map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={bestOf === n}
                onClick={() => setBestOf(n)}
                className={`rounded border px-3 py-1 ${bestOf === n ? 'border-amber-400/60 bg-amber-400/10 text-amber-300' : 'border-white/15 text-slate-400 hover:bg-white/5'}`}
              >
                {n === 1 ? 'Single game' : 'Best of 3'}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500">
            Seven other decks are drawn at random from the decks with their own AI.
          </p>
          <button type="button" className={button} disabled={!chosen} onClick={() => chosen && start({ name: chosen.name, cards: chosen.cards }, POOL, bestOf)}>
            Start tournament
          </button>
        </section>
      ) : (
        <>
          <section className="ui-panel flex flex-wrap items-center gap-4 p-4">
            <div className="min-w-0 flex-1">
              <div className="text-sm text-slate-400">You play <b className="text-slate-100">{me?.name}</b></div>
              <div className="text-base font-bold text-slate-100">
                {status === 'champion'
                  ? 'You won the tournament!'
                  : status === 'eliminated'
                    ? champion(t) ? `Eliminated. ${champion(t)!.name} won.` : 'Eliminated. Finishing the bracket…'
                    : next ? `${ROUND_NAMES[next.round]}: vs ${t.entrants[next.match.a === me!.id ? next.match.b : next.match.a].name}` : 'Waiting…'}
              </div>
            </div>
            {status === 'playing' && (
              <button type="button" className={button} disabled={!next || simulating} onClick={playNext}>
                {simulating
                  ? 'Playing other matches…'
                  : (t.bestOf ?? 1) > 1 && next?.match.wins && next.match.wins[0] + next.match.wins[1] > 0
                    ? `Play game ${next.match.wins[0] + next.match.wins[1] + 1}`
                    : 'Play match'}
              </button>
            )}
            <button
              type="button"
              className={status === 'playing' ? 'rounded-lg border border-white/15 px-4 py-2 text-sm text-slate-300 hover:bg-white/5' : button}
              onClick={() => {
                if (status !== 'playing' || window.confirm('Abandon this tournament?')) abandon();
              }}
            >
              {status === 'playing' ? 'Abandon' : 'New tournament'}
            </button>
          </section>
          <section className="ui-panel p-4">
            <Bracket t={t} simulating={simulating} />
          </section>
        </>
      )}
    </div>
  );
}
