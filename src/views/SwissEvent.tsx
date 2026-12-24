import {
  bestOfIn, currentRound, deckBeside, displayName, isSwissRound, playerMatch, roundName, standing, swissStandings,
  type Match, type Tournament,
} from '../tournament/bracket';

/** (Nobody has opponents before the first results.) */
const percent = (rate: number) => (rate === 0 ? '–' : `${(rate * 100).toFixed(1)}%`);

export function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
}

const meIn = (t: Tournament) => t.entrants.find((e) => e.isPlayer)!.id;

/** "2–1 · 6 points · 9th of 32": the player's place in the Swiss rounds, once they have a result. */
export function swissLine(t: Tournament): string {
  const rows = swissStandings(t);
  const place = rows.findIndex((row) => row.id === meIn(t));
  const { wins, losses, points } = rows[place];
  if (wins + losses === 0) return 'No match finished yet';
  return `${wins}–${losses} · ${points} points · ${ordinal(place + 1)} of ${rows.length}`;
}

/** How many matches of the round being played are over. */
export function roundProgress(t: Tournament): string {
  const round = currentRound(t);
  if (round === null) return '';
  const done = t.rounds[round].filter((m) => m.winner !== null).length;
  return `${done} of ${t.rounds[round].length} matches finished`;
}

/** An entrant's gamer tag with the deck in grey: after it, or under it (always with `stacked`, else on phones). */
export function PlayerName({ t, id, stacked = false }: { t: Tournament; id: number; stacked?: boolean }) {
  const deck = deckBeside(t, id);
  return (
    <>
      {displayName(t, id)}
      {deck && (
        <span className={`block truncate text-xs font-normal text-slate-500 ${stacked ? '' : 'sm:ml-2 sm:inline'}`}>{deck}</span>
      )}
    </>
  );
}

const HEADING = 'mb-2 text-xs font-bold uppercase tracking-[0.2em] text-slate-400';

/** Games won, seen from side `id`; a match lost on time or by leaving can end below the games needed. */
function score(match: Match, id: number): string {
  const [a, b] = match.wins ?? [0, 0];
  return match.a === id ? `${a}–${b}` : `${b}–${a}`;
}

/** The player's own matches, round by round. */
export function MyMatches({ t }: { t: Tournament }) {
  const me = meIn(t);
  const next = playerMatch(t);
  return (
    <section className="ui-panel p-4">
      <h2 className={HEADING}>Your matches</h2>
      <ol className="flex flex-col gap-1">
        {t.rounds.map((matches, round) => {
          const match = matches.find((m) => m.a === me || m.b === me);
          if (!match) return null;
          const won = match.winner === me;
          const open = match.winner === null;
          return (
            <li key={round} className={`flex items-center gap-3 rounded px-2 py-1 text-sm ${next?.round === round ? 'bg-amber-400/10' : ''}`}>
              <span className="w-28 shrink-0 text-slate-400">{roundName(t, round)}</span>
              <span className="min-w-0 flex-1 truncate font-semibold text-slate-100"><PlayerName t={t} id={match.a === me ? match.b : match.a} /></span>
              {match.wins && bestOfIn(t, round) > 1 && <span className="tabular-nums text-slate-400">{score(match, me)}</span>}
              <span className={`w-10 shrink-0 text-right text-xs font-bold ${open ? 'text-slate-500' : won ? 'text-emerald-300' : 'text-red-300'}`}>
                {open ? (next ? 'Next' : '') : won ? 'Win' : 'Loss'}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Every Swiss round's pairings, the round being played opened. */
export function Pairings({ t }: { t: Tournament }) {
  const now = currentRound(t);
  const me = meIn(t);
  const side = (match: Match, id: number) => (
    <span
      className={`min-w-0 flex-1 truncate ${
        match.winner === id ? 'font-bold text-amber-200' : match.winner === null ? 'text-slate-200' : 'text-slate-500'
      } ${id === me ? 'underline decoration-sky-400' : ''} ${id === match.b ? 'text-right' : ''}`}
    >
      <PlayerName t={t} id={id} stacked />
    </span>
  );
  return (
    <section className="ui-panel p-4">
      <h2 className={HEADING}>Pairings</h2>
      {t.rounds.map((matches, round) =>
        isSwissRound(t, round) && matches.length > 0 ? (
          <details key={`${round}-${round === now}`} open={round === now} className="border-t border-white/10 py-2 first-of-type:border-t-0">
            <summary className="cursor-pointer text-sm font-semibold text-slate-200">{roundName(t, round)}</summary>
            <ul className="mt-1 flex flex-col">
              {matches.map((match, i) => (
                <li key={i} className="flex items-center gap-2 py-0.5 text-xs">
                  {side(match, match.a)}
                  <span className="w-10 shrink-0 text-center tabular-nums text-slate-500">{match.wins ? score(match, match.a) : 'vs'}</span>
                  {side(match, match.b)}
                </li>
              ))}
            </ul>
          </details>
        ) : null,
      )}
    </section>
  );
}

/** The Swiss standings, with a line under the last place in the top cut. */
export function Standings({ t }: { t: Tournament }) {
  const rows = swissStandings(t);
  const me = meIn(t);
  const cut = t.swiss!.cut;
  return (
    <section className="ui-panel p-4">
      <h2 className={HEADING}>Standings</h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-500">
            <th className="w-8 font-normal">#</th>
            <th className="font-normal">Player</th>
            <th className="w-12 text-right font-normal">Record</th>
            <th className="hidden w-14 text-right font-normal sm:table-cell">Points</th>
            <th className="w-16 text-right font-normal" title="Opponents' win percentage: the first tiebreaker">
              Opp. win
            </th>
            <th className="hidden w-20 text-right font-normal sm:table-cell" title="Opponents' opponents' win percentage: the second tiebreaker">
              Their opp.
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={row.id}
              className={`tabular-nums ${row.id === me ? 'bg-sky-400/10 font-bold text-slate-50' : 'text-slate-300'} ${
                cut > 0 && i === cut - 1 ? 'border-b-2 border-amber-400/50' : 'border-b border-white/5'
              }`}
            >
              <td className="py-1 text-slate-500">{i + 1}</td>
              <td className="max-w-0 truncate py-1">
                <PlayerName t={t} id={row.id} />
                {row.id === me && <span className="ml-2 rounded bg-sky-400/20 px-1.5 text-[9px] font-black uppercase tracking-wider text-sky-300">You</span>}
              </td>
              <td className="text-right">{row.wins}–{row.losses}</td>
              <td className="hidden text-right sm:table-cell">{row.points}</td>
              <td className="text-right text-slate-400">{percent(row.opponents)}</td>
              <td className="hidden text-right text-slate-400 sm:table-cell">{percent(row.opponentsOpponents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {cut > 0 && <p className="mt-2 text-xs text-slate-500">The top {cut} go on to the knockout.</p>}
    </section>
  );
}

/** How a Swiss event ended for the player. */
export function swissEnding(t: Tournament): string {
  if (standing(t) === 'champion') return 'You won the tournament!';
  if (t.dropped) return 'You dropped out.';
  const me = meIn(t);
  const lost = t.rounds.findIndex((round, i) => !isSwissRound(t, i) && round.some((m) => m.winner !== null && m.winner !== me && (m.a === me || m.b === me)));
  if (lost !== -1) return `Eliminated in the ${roundName(t, lost).toLowerCase()}.`;
  const place = ordinal(swissStandings(t).findIndex((row) => row.id === me) + 1);
  return t.swiss!.cut > 0 ? `You finished ${place}, outside the top ${t.swiss!.cut}.` : `You finished ${place}.`;
}
