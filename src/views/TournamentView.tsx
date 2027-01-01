import { useEffect, useMemo, useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { deckProblem } from '../cards/deckRules';
import { SETTLED_DECKS, SETTLED_ASC_DECKS, type OpponentDeck } from '../opponents';
import { formatOf, type Format } from '../opponents/formats';
import { useFormatStore } from '../store/formatStore';
import { hasCustomPlan, hasTunedPlan } from '../ai/strategy/decks';
import {
  MATCH_CLOCK, SWISS_EVENTS, bestOfIn, champion, currentRound, deckBeside, displayName, isSwissRound, playerMatch, roundName, standing,
  type BestOf, type Match, type Tournament,
} from '../tournament/bracket';
import { isNextGame, useTournamentStore } from '../tournament/tournamentStore';
import { FormatSwitch } from '../ui/FormatSwitch';
import { DeckListModal } from '../ui/DeckListModal';
import { PageHeader } from '../ui/PageHeader';
import { UnfinishedGame } from '../ui/UnfinishedGame';
import { MyMatches, Pairings, PlayerName, Standings, roundProgress, swissEnding, swissLine } from './SwissEvent';

/** The opponents in every tournament: only decks with a game plan of their own (owner, 2026-12-24), none on trial (2026-12-31). */
const poolOf = (decks: OpponentDeck[]) =>
  decks.filter((deck) => hasCustomPlan(deck.name)).map((deck) => ({ name: deck.name, cards: deck.cards }));
const POOLS: Record<Format, ReturnType<typeof poolOf>> = { 'delta-reign': poolOf(SETTLED_DECKS), asc: poolOf(SETTLED_ASC_DECKS) };

/** The knockout's rounds with their number in the event; a round not reached yet has empty places. */
const knockout = (t: Tournament): { round: number; slots: (Match | null)[] }[] =>
  t.rounds.flatMap((matches, round) =>
    isSwissRound(t, round)
      ? []
      : [{ round, slots: matches.length > 0 ? matches : Array.from({ length: 2 ** (t.rounds.length - 1 - round) }, () => null) }],
  );

/** The whole bracket in small, for the game-end banner: the round just played is ringed in gold. */
export function MiniBracket({ t, round, simulating }: { t: Tournament; round: number; simulating: boolean }) {
  if (isSwissRound(t, round)) {
    return <div className="text-sm font-semibold tabular-nums text-slate-300">{swissLine(t)}</div>;
  }
  const series = bestOfIn(t, round) > 1;
  return (
    <div className="flex items-stretch gap-3 text-left">
      {knockout(t).map(({ round: r, slots }) => {
        return (
          <div key={r} className="flex flex-col">
            <div className={`mb-1 text-center text-[11px] font-bold uppercase tracking-wide ${r === round ? 'text-amber-300' : 'text-slate-400'}`}>
              {roundName(t, r)}
            </div>
            <div className="flex flex-1 flex-col justify-around gap-1">
              {slots.map((m, i) =>
                m === null ? (
                  <div key={i} className="h-[34px] w-32 rounded border border-dashed border-white/10" />
                ) : (
                  <div
                    key={i}
                    className={`w-32 overflow-hidden rounded border bg-black/40 text-[11px] leading-4 ${r === round ? 'border-amber-400/50' : 'border-white/10'}`}
                  >
                    {([m.a, m.b] as const).map((id, side) => {
                      const e = t.entrants[id];
                      const won = m.winner === id;
                      return (
                        <div key={id} className={`flex items-center gap-1 px-1.5 ${won ? 'bg-amber-400/20 font-bold text-amber-200' : m.winner !== null ? 'text-slate-400 line-through' : 'text-slate-200'}`}>
                          <span className={`min-w-0 flex-1 truncate ${e.isPlayer ? 'underline decoration-sky-400' : ''}`}>{displayName(t, id)}</span>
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
    const round_ = isSwissRound(t, round) ? 'match' : roundName(t, round).toLowerCase();
    const result = `Game ${a + b} ${won ? 'won' : 'lost'}. `;
    if (mine === theirs) return `${result}The ${round_} is level, ${mine}–${theirs}`;
    return `${result}You ${mine > theirs ? 'lead' : 'trail'} the ${round_} ${mine}–${theirs}`;
  }
  if (standing(t) === 'champion') return 'Tournament champion!';
  if (isSwissRound(t, round)) {
    // (The last round may still be going on elsewhere: then the cut isn't known yet.)
    const after = standing(t) === 'eliminated' ? ` ${swissEnding(t)}` : '';
    return `${roundName(t, round)} ${won ? 'won' : 'lost'}.${after}`;
  }
  if (standing(t) === 'eliminated') return `Eliminated in the ${roundName(t, round)}`;
  return `${roundName(t, round)} won. Next: ${roundName(t, round + 1)}`;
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
  const rounds = knockout(t).length;
  const series = bestOfIn(t, round) > 1;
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
            won ? 'font-bold text-amber-200' : lost ? 'text-slate-400 line-through' : 'font-semibold text-slate-100'
          }`}
        >
          <PlayerName t={t} id={id} stacked />
        </span>
        {e.isPlayer && (
          <span className="ui-tag-sky">You</span>
        )}
        {series && m.wins && (
          <span className={`w-4 text-right text-sm font-bold tabular-nums ${won ? 'text-amber-300' : 'text-slate-400'}`}>{m.wins[side]}</span>
        )}
      </div>
    );
  };
  return (
    <div
      className={`relative w-60 overflow-hidden rounded-lg border bg-black/40 shadow-lg ${
        mine ? 'border-amber-400/70' : 'border-white/15'
      } ${round > t.rounds.length - rounds ? 'before:absolute before:-left-6 before:top-1/2 before:h-px before:w-6 before:bg-amber-400/30' : ''}`}
    >
      {row(m.a, 0)}
      <div className="flex items-center gap-2 px-3">
        <span className="h-px flex-1 bg-white/10" />
        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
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
  const rounds = knockout(t);
  const first = rounds[0].round;
  const final = t.rounds.length - 1;
  return (
    // (A cut of 4 has no quarterfinals to make room for the trophy above the final.)
    <div className={`overflow-x-auto pb-2 ${rounds.length < 3 ? 'pt-16' : ''}`}>
      <div className="flex min-w-max items-stretch gap-x-12">
        {rounds.map(({ round, slots }) => {
          return (
            <div key={round} className="flex flex-col">
              <div className={`mb-3 ui-eyebrow text-center ${round === now ? 'text-amber-300' : ''}`}>
                {roundName(t, round)}
              </div>
              <div className="flex flex-1 flex-col justify-around gap-4">
                {slots.map((m, i) => {
                  const tile = m ? (
                    <MatchTile t={t} round={round} index={i} simulating={simulating && round === now} mine={next?.round === round && next.index === i} />
                  ) : (
                    <div className={`flex h-[4.5rem] w-60 items-center justify-center rounded-lg border border-dashed border-white/15 text-sm text-slate-400 ${round > first ? 'relative before:absolute before:-left-6 before:top-1/2 before:h-px before:w-6 before:bg-white/10' : ''}`}>
                      To be decided
                    </div>
                  );
                  // Every pair of matches meets in one match of the next round: a bracket joins them.
                  return round < final && i % 2 === 0 ? (
                    <div key={i} className="relative flex flex-1 flex-col justify-around gap-4">
                      {tile}
                      {slots[i + 1] ? (
                        <MatchTile t={t} round={round} index={i + 1} simulating={simulating && round === now} mine={next?.round === round && next.index === i + 1} />
                      ) : (
                        <div className="flex h-[4.5rem] w-60 items-center justify-center rounded-lg border border-dashed border-white/15 text-sm text-slate-400">To be decided</div>
                      )}
                      <div className="pointer-events-none absolute -right-6 top-[25%] h-1/2 w-6 rounded-r border-y border-r border-amber-400/30" />
                    </div>
                  ) : round < final ? null : (
                    <div key={i} className="relative">
                      <div className="absolute inset-x-0 bottom-full mb-4 flex flex-col items-center gap-1 text-amber-300">
                        <Trophy className="h-14 w-14 drop-shadow-[0_0_14px_rgba(251,191,36,0.6)]" />
                        {champ && <div className="text-center text-sm font-bold"><PlayerName t={t} id={champ.id} stacked /></div>}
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
  const { tournament: t, simulating, start, startSwiss, playNext, resume, drop, abandon } = useTournamentStore();
  useEffect(resume, [resume, t]);
  // The next game was started and left: it is resumed (or discarded) before it can be played anew.
  const started = useGameStore((s) => isNextGame(t, s.unfinished.match?.decks.match));
  const cardFormat = useFormatStore((s) => s.format);
  const pool = POOLS[cardFormat];
  /** Whether the field may be called decks with their own AI (owner, 2027-01-01: not before they are tuned). */
  const tuned = pool.every((deck) => hasTunedPlan(deck.name));
  // (ASC is played with its ten decks only, by the player too.)
  const choices = useMemo(
    () => [
      ...(cardFormat === 'asc' ? [] : [...savedDecks])
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((d) => ({ key: `s:${d.id}`, name: d.name, cards: d.cards, group: 'My decks' })),
      ...(cardFormat === 'asc' ? SETTLED_ASC_DECKS : SETTLED_DECKS).map((d) => ({ key: `b:${d.id}`, name: d.name, cards: d.cards, group: 'Bot decks' })),
    ],
    [savedDecks, cardFormat],
  );
  const [pick, setPick] = useState('');
  /** Players in the Swiss event, or the 8-deck knockout. */
  const [format, setFormat] = useState<number | 'knockout'>(SWISS_EVENTS[0].players);
  const [bestOf, setBestOf] = useState<BestOf>(3);
  const [clock, setClock] = useState(true);
  const [listOpen, setListOpen] = useState(false);
  const event = SWISS_EVENTS.find((e) => e.players === format);
  const chosen = choices.find((c) => c.key === pick) ?? choices[0];
  const problem = chosen ? deckProblem(chosen.cards) : null;
  const next = t ? playerMatch(t) : null;
  const status = t ? standing(t) : null;
  const me = t?.entrants.find((e) => e.isPlayer);
  const opponent = t && next ? t.entrants[next.match.a === me!.id ? next.match.b : next.match.a] : null;
  const played = next?.match.wins ? next.match.wins[0] + next.match.wins[1] : 0;
  const winner = t ? champion(t) : null;
  /** "TopdeckTofu (Dragapult)" */
  const named = (id: number) => (t ? [displayName(t, id), deckBeside(t, id) && `(${deckBeside(t, id)})`].filter(Boolean).join(' ') : '');
  const button = 'ui-btn-primary px-5 py-2.5 text-sm';

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader
        name="Tournament"
        title={t?.swiss ? 'Swiss championship' : t ? 'Championship bracket' : 'Set up a tournament'}
        detail={
          t
            ? [
                formatOf(t.entrants.find((e) => !e.isPlayer)!.name) === 'asc' && 'ASC format',
                t.swiss
                  ? `${t.entrants.length} players · ${t.swiss.rounds} Swiss rounds${t.swiss.cut ? ` · top ${t.swiss.cut}` : ''}`
                  : 'Eight decks · single elimination',
                (t.bestOf ?? 1) > 1 && 'best of 3',
              ]
                .filter(Boolean)
                .join(' · ')
            : undefined
        }
        icon={<Trophy className="h-10 w-10 shrink-0 text-amber-300" />}
      />

      {!t ? (
        <section className="ui-panel flex max-w-md flex-col gap-3 p-4">
          <FormatSwitch />
          <label className="text-sm text-slate-300">
            Your deck
            <select
              value={chosen?.key ?? ''}
              onChange={(e) => setPick(e.target.value)}
              className="ui-select mt-1 w-full"
            >
              {['My decks', 'Bot decks'].filter((group) => choices.some((c) => c.group === group)).map((group) => (
                <optgroup key={group} label={group}>
                  {choices.filter((c) => c.group === group).map((c) => (
                    <option key={c.key} value={c.key}>{c.name}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-300">
            Event
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value === 'knockout' ? 'knockout' : Number(e.target.value))}
              className="ui-select mt-1 w-full"
            >
              {SWISS_EVENTS.map((e) => (
                <option key={e.players} value={e.players}>
                  {e.players} players: {e.rounds} Swiss rounds{e.cut ? `, top ${e.cut}` : ''}
                </option>
              ))}
              <option value="knockout">Quick knockout: 8 players</option>
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
            {event ? 'Swiss matches' : 'Match length'}
            {([1, 3] as const).map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={bestOf === n}
                onClick={() => setBestOf(n)}
                className="ui-chip px-3 py-1.5"
              >
                {n === 1 ? 'Single game' : 'Best of 3'}
              </button>
            ))}
          </div>
          {event && (
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input type="checkbox" checked={clock} onChange={(e) => setClock(e.target.checked)} className="h-4 w-4 accent-amber-400" />
              Clock: {MATCH_CLOCK[bestOf] / 60_000} minutes per match
            </label>
          )}
          <p className="text-sm leading-relaxed text-slate-400">
            {event ? (
              <>
                {event.players > pool.length
                  ? `Every bot deck${tuned ? ' with its own AI' : ''} is in the field at least once.`
                  : `The other players all bring different bot decks${tuned ? ', each with its own AI' : ''}.`}
                {event.cut > 0 && ` The top ${event.cut} play a best-of-3 knockout${clock ? `, ${MATCH_CLOCK[3] / 60_000} minutes per match` : ''}.`}
                {clock && ' Your clock runs only while you have a decision to make. At zero you lose the match.'}
              </>
            ) : (
              `Seven other decks are drawn at random from the ${tuned ? 'decks with their own AI' : 'bot decks'}.`
            )}
          </p>
          <button type="button" className={button} disabled={!chosen || problem !== null} onClick={() => {
              if (!chosen) return;
              const deck = { name: chosen.name, cards: chosen.cards };
              if (event) startSwiss(deck, pool, { players: event.players, bestOf, clock });
              else start(deck, pool, bestOf);
            }}>
            Start tournament
          </button>
          {problem && (
            <p role="status" className="text-sm text-red-300">This deck can&apos;t be played. {problem}</p>
          )}
        </section>
      ) : (
        <>
          <UnfinishedGame slot="match" />
          <section className="ui-panel relative flex flex-wrap items-center gap-3 border-amber-400/40 p-4">
            <div className="min-w-0 flex-1 basis-64">
              <div className="text-sm text-slate-400">You play <b className="text-slate-100">{me?.name}</b></div>
              <div className="text-lg font-bold text-slate-100">
                {status === 'champion'
                  ? 'You won the tournament!'
                  : status === 'eliminated'
                    ? `${t.swiss ? swissEnding(t) : 'Eliminated.'} ${winner ? `${named(winner.id)} won.` : 'Finishing the event…'}`
                    : next && opponent
                      ? `${roundName(t, next.round)}: vs ${named(opponent.id)}`
                      : 'Waiting for the other matches…'}
              </div>
              {t.swiss && (
                <div className="text-sm tabular-nums text-slate-400">
                  {swissLine(t)}
                  {!next && !winner && ` · ${roundProgress(t)}`}
                </div>
              )}
            </div>
            {status === 'playing' && !started && (
              <button type="button" className={button} disabled={!next || (!t.swiss && simulating)} onClick={playNext}>
                {!next || (!t.swiss && simulating) ? 'Playing other matches…' : played > 0 ? `Play game ${played + 1}` : 'Play match'}
              </button>
            )}
            {opponent && (
              <button type="button" className="ui-btn-secondary py-2.5" onClick={() => setListOpen(true)}>
                Opponent&apos;s deck list
              </button>
            )}
            {t.swiss && status === 'playing' && (
              <button
                type="button"
                className="ui-btn-secondary py-2.5"
                onClick={() => {
                  if (window.confirm('Drop out? Your remaining rounds count as losses, and the event is played to its end.')) drop();
                }}
              >
                Drop out
              </button>
            )}
            <button
              type="button"
              className={status === 'playing' ? 'ui-btn-secondary py-2.5' : button}
              onClick={() => {
                if (status !== 'playing' || window.confirm('Abandon this tournament?')) abandon();
              }}
            >
              {status === 'playing' ? 'Abandon' : 'New tournament'}
            </button>
          </section>
          {(!t.swiss || t.rounds[t.swiss.rounds]?.length > 0) && (
            <section className="ui-panel p-4">
              <Bracket t={t} simulating={simulating} />
            </section>
          )}
          {t.swiss && (
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <Standings t={t} />
              <div className="flex min-w-0 flex-col gap-4">
                <MyMatches t={t} />
                <Pairings t={t} />
              </div>
            </div>
          )}
          {listOpen && opponent && (
            <DeckListModal name={named(opponent.id)} cards={opponent.cards} onClose={() => setListOpen(false)} />
          )}
        </>
      )}
    </div>
  );
}
