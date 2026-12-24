import { useEffect, useMemo, useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { deckProblem } from '../cards/deckRules';
import { OPPONENT_DECKS } from '../opponents';
import { hasCustomPlan } from '../ai/strategy/decks';
import { ROUND_NAMES, champion, currentRound, playerMatch, standing, type BestOf, type Tournament } from '../tournament/bracket';
import { isNextGame, useTournamentStore } from '../tournament/tournamentStore';
import { UnfinishedGame } from '../ui/UnfinishedGame';

const POOL = OPPONENT_DECKS.filter((deck) => hasCustomPlan(deck.name)).map((deck) => ({
  name: deck.name,
  cards: deck.cards,
}));

/** The whole bracket in small, for the game-end banner: the round just played is ringed in gold. */
export function MiniBracket({ t, round, simulating }: { t: Tournament; round: number; simulating: boolean }) {
  const series = (t.bestOf ?? 1) > 1;
  return (
    <div className="flex items-stretch gap-3 text-left">
      {t.rounds.map((matches, r) => {
        const slots = matches.length > 0 ? matches : Array.from({ length: 4 >> r }, () => null);
        return (
          <div key={r} className="flex flex-col">
            <div className={`mb-1 text-center text-[9px] font-black uppercase tracking-[0.2em] ${r === round ? 'text-amber-300' : 'text-slate-500'}`}>
              {ROUND_NAMES[r]}
            </div>
            <div className="flex flex-1 flex-col justify-around gap-1">
              {slots.map((m, i) =>
                m === null ? (
                  <div key={i} className="h-[30px] w-32 rounded border border-dashed border-white/10" />
                ) : (
                  <div
                    key={i}
                    className={`w-32 overflow-hidden rounded border bg-black/40 text-[10px] leading-[14px] ${r === round ? 'border-amber-400/50' : 'border-white/10'}`}
                  >
                    {([m.a, m.b] as const).map((id, side) => {
                      const e = t.entrants[id];
                      const won = m.winner === id;
                      return (
                        <div key={id} className={`flex items-center gap-1 px-1.5 ${won ? 'bg-amber-400/20 font-bold text-amber-200' : m.winner !== null ? 'text-slate-600 line-through' : 'text-slate-200'}`}>
                          <span className={`min-w-0 flex-1 truncate ${e.isPlayer ? 'underline decoration-sky-400' : ''}`}>{e.name}</span>
                          {series && m.wins ? <span className="tabular-nums">{m.wins[side]}</span> : m.winner === null && simulating && r === round ? <span>…</span> : null}
                        </div>
                      );
                    })}
                  </div>
                ),
              )}
            </div>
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
    // The score from the player's side.
    const me = t.entrants.find((e) => e.isPlayer)!.id;
    const [a, b] = match.wins ?? [0, 0];
    const mine = match.a === me ? a : b;
    const theirs = match.a === me ? b : a;
    const round_ = ROUND_NAMES[round].toLowerCase();
    const result = `Game ${a + b} ${won ? 'won' : 'lost'}. `;
    if (mine === theirs) return `${result}The ${round_} is level, ${mine}–${theirs}`;
    return `${result}You ${mine > theirs ? 'lead' : 'trail'} the ${round_} ${mine}–${theirs}`;
  }
  if (standing(t) === 'champion') return 'Tournament champion!';
  if (standing(t) === 'eliminated') return `Eliminated in the ${ROUND_NAMES[round]}`;
  return `${ROUND_NAMES[round]} won. Next: ${ROUND_NAMES[round + 1]}`;
}

function Trophy({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M8 4h8v5a4 4 0 0 1-8 0z" fill="currentColor" fillOpacity="0.18" />
      <path d="M8 6H4v1a3 3 0 0 0 4 3M16 6h4v1a3 3 0 0 1-4 3M12 13v4M8 20h8M10 17h4" />
    </svg>
  );
}

/** A match in the bracket: two entrant rows, the winner lit in gold, the player's own match ringed. */
function MatchTile({ t, round, index, simulating, mine }: { t: Tournament; round: number; index: number; simulating: boolean; mine: boolean }) {
  const m = t.rounds[round][index];
  const series = (t.bestOf ?? 1) > 1;
  const row = (id: number, side: 0 | 1) => {
    const e = t.entrants[id];
    const won = m.winner === id;
    const lost = m.winner !== null && !won;
    return (
      <div
        className={`flex items-center gap-2 px-3 py-1.5 ${
          won ? 'bg-gradient-to-r from-amber-400/25 to-transparent' : ''
        }`}
      >
        <span className={`h-4 w-0.5 rounded-full ${won ? 'bg-amber-300' : e.isPlayer ? 'bg-sky-400' : 'bg-transparent'}`} />
        <span
          className={`min-w-0 flex-1 truncate text-sm ${
            won ? 'font-bold text-amber-200' : lost ? 'text-slate-600 line-through' : 'font-semibold text-slate-100'
          }`}
        >
          {e.name}
        </span>
        {e.isPlayer && (
          <span className="rounded bg-sky-400/20 px-1.5 text-[9px] font-black uppercase tracking-wider text-sky-300">You</span>
        )}
        {series && m.wins && (
          <span className={`w-4 text-right text-sm font-black tabular-nums ${won ? 'text-amber-300' : 'text-slate-500'}`}>{m.wins[side]}</span>
        )}
      </div>
    );
  };
  return (
    <div
      className={`relative w-60 overflow-hidden rounded-lg border bg-gradient-to-b from-slate-800/80 to-slate-950/90 shadow-lg ${
        mine ? 'border-amber-400/70 shadow-[0_0_22px_rgba(251,191,36,0.25)]' : 'border-white/10'
      } ${round > 0 ? 'before:absolute before:-left-6 before:top-1/2 before:h-px before:w-6 before:bg-amber-400/30' : ''}`}
    >
      {row(m.a, 0)}
      <div className="flex items-center gap-2 px-3">
        <span className="h-px flex-1 bg-white/10" />
        <span className="text-[9px] font-bold uppercase tracking-[0.25em] text-slate-600">
          {m.winner === null && simulating ? '…' : 'vs'}
        </span>
        <span className="h-px flex-1 bg-white/10" />
      </div>
      {row(m.b, 1)}
    </div>
  );
}

function Bracket({ t, simulating }: { t: Tournament; simulating: boolean }) {
  const now = currentRound(t);
  const next = playerMatch(t);
  const champ = champion(t);
  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex min-w-max items-stretch gap-x-12">
        {t.rounds.map((matches, round) => {
          const slots = matches.length > 0 ? matches : Array.from({ length: 4 >> round }, () => null);
          return (
            <div key={round} className="flex flex-col">
              <div className={`mb-3 text-center text-[11px] font-black uppercase tracking-[0.3em] ${round === now ? 'text-amber-300' : round === 2 ? 'text-amber-500/70' : 'text-slate-500'}`}>
                {ROUND_NAMES[round]}
              </div>
              <div className="flex flex-1 flex-col justify-around gap-4">
                {slots.map((m, i) => {
                  const tile = m ? (
                    <MatchTile t={t} round={round} index={i} simulating={simulating && round === now} mine={next?.round === round && next.index === i} />
                  ) : (
                    <div className={`flex h-[4.5rem] w-60 items-center justify-center rounded-lg border border-dashed border-white/10 text-xs uppercase tracking-widest text-slate-700 ${round > 0 ? 'relative before:absolute before:-left-6 before:top-1/2 before:h-px before:w-6 before:bg-white/10' : ''}`}>
                      To be decided
                    </div>
                  );
                  // Every pair of matches meets in one match of the next round: a bracket joins them.
                  return round < 2 && i % 2 === 0 ? (
                    <div key={i} className="relative flex flex-1 flex-col justify-around gap-4">
                      {tile}
                      {slots[i + 1] ? (
                        <MatchTile t={t} round={round} index={i + 1} simulating={simulating && round === now} mine={next?.round === round && next.index === i + 1} />
                      ) : (
                        <div className="flex h-[4.5rem] w-60 items-center justify-center rounded-lg border border-dashed border-white/10 text-xs uppercase tracking-widest text-slate-700">To be decided</div>
                      )}
                      <div className="pointer-events-none absolute -right-6 top-[25%] h-1/2 w-6 rounded-r border-y border-r border-amber-400/30" />
                    </div>
                  ) : round < 2 ? null : (
                    <div key={i} className="relative">
                      <div className="absolute inset-x-0 bottom-full mb-4 flex flex-col items-center gap-1 text-amber-300">
                        <Trophy className="h-14 w-14 drop-shadow-[0_0_14px_rgba(251,191,36,0.6)]" />
                        {champ && <div className="text-sm font-black uppercase tracking-widest">{champ.name}</div>}
                      </div>
                      {tile}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function TournamentView() {
  const savedDecks = useGameStore((s) => s.savedDecks);
  const { tournament: t, simulating, start, playNext, resume, abandon } = useTournamentStore();
  useEffect(resume, [resume, t]);
  // The next game was started and left: it is resumed (or discarded) before it can be played anew.
  const started = useGameStore((s) => isNextGame(t, s.unfinished.match?.decks.match));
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
  const problem = chosen ? deckProblem(chosen.cards) : null;
  const next = t ? playerMatch(t) : null;
  const status = t ? standing(t) : null;
  const me = t?.entrants.find((e) => e.isPlayer);
  const button = 'rounded-lg bg-gradient-to-b from-amber-300 to-amber-500 px-6 py-2.5 text-sm font-black uppercase tracking-widest text-slate-950 shadow-[0_0_22px_rgba(251,191,36,0.35)] transition hover:from-amber-200 hover:to-amber-400 disabled:opacity-40 disabled:shadow-none';

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <header className="flex items-center gap-4">
        <Trophy className="h-12 w-12 shrink-0 text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.5)]" />
        <div>
          <div className="ui-eyebrow text-amber-300">Tournament</div>
          <h1 className="bg-gradient-to-r from-amber-200 via-amber-300 to-amber-500 bg-clip-text text-2xl font-black uppercase tracking-[0.15em] text-transparent">
            Championship Bracket
          </h1>
          <div className="text-xs text-slate-500">Eight decks · single elimination{(t?.bestOf ?? 1) > 1 ? ' · best of 3' : ''}</div>
        </div>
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
          <button type="button" className={button} disabled={!chosen || problem !== null} onClick={() => chosen && start({ name: chosen.name, cards: chosen.cards }, POOL, bestOf)}>
            Start tournament
          </button>
          {problem && (
            <p role="status" className="text-xs text-red-300">This deck can&apos;t be played. {problem}</p>
          )}
        </section>
      ) : (
        <>
          <UnfinishedGame slot="match" />
          <section className="relative flex flex-wrap items-center gap-4 overflow-hidden rounded-xl border border-amber-400/30 bg-gradient-to-r from-amber-400/10 via-slate-900/60 to-slate-950/80 p-5 shadow-[0_0_40px_rgba(251,191,36,0.08)]">
            <div className="min-w-0 flex-1">
              <div className="text-sm text-slate-400">You play <b className="text-slate-100">{me?.name}</b></div>
              <div className="text-xl font-black text-slate-50">
                {status === 'champion'
                  ? 'You won the tournament!'
                  : status === 'eliminated'
                    ? champion(t) ? `Eliminated. ${champion(t)!.name} won.` : 'Eliminated. Finishing the bracket…'
                    : next ? `${ROUND_NAMES[next.round]}: vs ${t.entrants[next.match.a === me!.id ? next.match.b : next.match.a].name}` : 'Waiting…'}
              </div>
            </div>
            {status === 'playing' && !started && (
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
          <section className="rounded-xl border border-white/10 bg-gradient-to-b from-slate-900/70 to-slate-950/80 p-6">
            <Bracket t={t} simulating={simulating} />
          </section>
        </>
      )}
    </div>
  );
}
