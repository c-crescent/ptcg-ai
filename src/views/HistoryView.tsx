import { useEffect, useMemo, useRef, useState } from 'react';
import { useGameStore } from '../store/gameStore';
import {
  historyFile,
  played,
  rates,
  ratesBy,
  readHistoryFile,
  type EndReason,
  type GameResult,
  type GameSummary,
  type Rates,
  type Tally,
} from '../history/gameRecord';
import { useHistoryStore } from '../history/historyStore';
import { ROUND_NAMES } from '../tournament/bracket';
import { buildTimeline } from '../ui/replaySession';
import { ReplayView } from './ReplayView';

const HEADING = 'text-[11px] font-bold uppercase tracking-[0.2em]';
const PAGE = 50;

const RESULT: Record<GameResult, { label: string; className: string }> = {
  win: { label: 'Win', className: 'bg-emerald-400/15 text-emerald-300' },
  loss: { label: 'Loss', className: 'bg-red-500/20 text-red-300' },
  tie: { label: 'Tie', className: 'bg-white/10 text-slate-300' },
  unfinished: { label: 'Unfinished', className: 'bg-white/5 text-slate-500' },
};

/** Why the game ended, from the player's side. */
const REASON: Record<EndReason, { win: string; loss: string }> = {
  prizes: { win: 'You took your last Prize', loss: 'They took their last Prize' },
  'no-pokemon': { win: 'They had no Pokémon left', loss: 'You had no Pokémon left' },
  'deck-out': { win: 'They had no cards to draw', loss: 'You had no cards to draw' },
  effect: { win: 'Your attack won the game', loss: 'Their attack won the game' },
  conceded: { win: 'They conceded', loss: 'You conceded' },
  time: { win: 'They ran out of time', loss: 'You ran out of time' },
};

const percent = (tally: Tally): string =>
  played(tally) === 0 ? '–' : `${Math.round((100 * tally.wins) / played(tally))}%`;

/** A win rate with the games behind it. */
function Rate({ tally }: { tally: Tally }) {
  return (
    <span className="whitespace-nowrap tabular-nums">
      <span className="font-bold text-slate-100">{percent(tally)}</span>
      {played(tally) > 0 && <span className="text-xs text-slate-500"> of {played(tally)}</span>}
    </span>
  );
}

function RateTile({ label, tally }: { label: string; tally: Tally }) {
  return (
    <div className="ui-panel px-4 py-3">
      <div className="text-xs text-slate-400">{label}</div>
      <div className="text-2xl font-black tabular-nums text-slate-100">{percent(tally)}</div>
      <div className="text-xs tabular-nums text-slate-500">
        {tally.wins}–{tally.losses}
      </div>
    </div>
  );
}

function RateTable({ title, rows }: { title: string; rows: { name: string; rates: Rates }[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="ui-panel min-w-0 p-3">
      <h2 className={`${HEADING} mb-2 px-1 text-slate-400`}>{title}</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm text-slate-300">
          <thead className="text-xs text-slate-500">
            <tr>
              <th className="px-1 py-1 font-normal">Deck</th>
              <th className="px-1 py-1 font-normal">Win rate</th>
              <th className="px-1 py-1 font-normal">Going first</th>
              <th className="px-1 py-1 font-normal">Going second</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name} className="border-t border-white/10">
                <td className="px-1 py-1.5 font-semibold text-slate-100">{row.name}</td>
                <td className="px-1 py-1.5"><Rate tally={row.rates.all} /></td>
                <td className="px-1 py-1.5"><Rate tally={row.rates.first} /></td>
                <td className="px-1 py-1.5"><Rate tally={row.rates.second} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });
const moment = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function details(game: GameSummary): string {
  const { result, reason, prizesLeft, tournament } = game;
  return [
    reason && (result === 'win' || result === 'loss') ? REASON[reason][result] : null,
    `Prizes left ${prizesLeft.me}–${prizesLeft.opponent}`,
    `${game.turns} ${game.turns === 1 ? 'turn' : 'turns'}`,
    game.wentFirst ? 'went first' : 'went second',
    tournament ? `Tournament ${(tournament.stage ?? ROUND_NAMES[tournament.round] ?? '').toLowerCase()}`.trim() : null,
    game.tiebreaker ? 'tiebreaker' : null,
    game.peeked ? "bot's hand shown" : null,
    moment(game.date),
  ]
    .filter(Boolean)
    .join(' · ');
}

function GameRow({ game, onWatch, onDelete }: { game: GameSummary; onWatch: () => void; onDelete: () => void }) {
  const result = RESULT[game.result];
  return (
    <li className="ui-row flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 sm:flex-nowrap">
      <span className={`w-20 shrink-0 rounded-full px-2 py-0.5 text-center text-xs font-bold ${result.className}`}>
        {result.label}
      </span>
      <div className="order-last min-w-0 basis-full sm:order-none sm:flex-1 sm:basis-auto">
        <div className="text-sm font-bold text-slate-100">
          {game.deck.name} <span className="font-normal text-slate-500">vs</span> {game.opponent.name}
        </div>
        <div className="text-xs text-slate-400">{details(game)}</div>
      </div>
      <button type="button" className="ui-btn-option ml-auto px-2.5 py-1 text-xs" onClick={onWatch}>
        Watch
      </button>
      <button
        type="button"
        className="ui-icon-btn h-7 w-7 shadow-none"
        aria-label={`Delete the game against ${game.opponent.name} from ${moment(game.date)}`}
        title="Delete"
        onClick={onDelete}
      >
        ✕
      </button>
    </li>
  );
}

function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-slate-400">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="max-w-full rounded border border-white/15 bg-slate-900 p-2 text-sm text-slate-100"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const namesOf = (games: GameSummary[], key: 'deck' | 'opponent') =>
  [...new Set(games.map((game) => game[key].name))]
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({ value: name, label: name }));

function Games() {
  const { games, loaded, notStored, load, add, remove, replayOf, records } = useHistoryStore();
  const [deck, setDeck] = useState('');
  const [list, setList] = useState('');
  const [opponent, setOpponent] = useState('');
  const [skipPeeked, setSkipPeeked] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void load();
  }, [load]);

  const hasGames = games.length > 0;
  useEffect(() => {
    // Ask the browser not to clear the games when it runs short of space.
    if (hasGames) navigator.storage?.persist?.().catch(() => {});
  }, [hasGames]);

  /** The lists the chosen deck was played with, newest first (it was edited in between). */
  const lists = useMemo(() => {
    const last = new Map<string, string>();
    for (const game of games) {
      if (game.deck.name === deck && !last.has(game.deck.list)) last.set(game.deck.list, game.date);
    }
    return [...last];
  }, [games, deck]);

  const filtered = useMemo(
    () =>
      games.filter(
        (game) =>
          (!deck || game.deck.name === deck) &&
          (!list || game.deck.list === list) &&
          (!opponent || game.opponent.name === opponent) &&
          !(skipPeeked && game.peeked),
      ),
    [games, deck, list, opponent, skipPeeked],
  );
  const total = useMemo(() => rates(filtered), [filtered]);

  const failed = (error: unknown, text: string) =>
    setMessage({ text: error instanceof Error && error.message ? `${text} ${error.message}` : text, bad: true });

  const watchGame = async (game: GameSummary) => {
    setMessage(null);
    try {
      const replay = await replayOf(game.id);
      if (!replay) throw new Error('Its recording is missing.');
      const timeline = buildTimeline(replay);
      const end = timeline.states[timeline.states.length - 1];
      const same =
        timeline.divergedAt === null &&
        end.turnNumber === game.turns &&
        end.players.player.prizes.length === game.prizesLeft.me &&
        end.players.bot.prizes.length === game.prizesLeft.opponent;
      if (
        !same &&
        !window.confirm(
          'The rules have changed since this game was played, so its replay no longer goes the way the game did. Watch it anyway?',
        )
      ) {
        return;
      }
      useGameStore.getState().startReplay(timeline, 'player');
    } catch (error) {
      failed(error, 'This game could not be opened.');
    }
  };

  const deleteOne = async (game: GameSummary) => {
    if (!window.confirm(`Delete this game against ${game.opponent.name}? This cannot be undone.`)) return;
    try {
      await remove(game.id);
    } catch (error) {
      failed(error, 'The game could not be deleted.');
    }
  };

  const exportAll = async () => {
    try {
      const url = URL.createObjectURL(new Blob([historyFile(await records())], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `ptcg-history-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      failed(error, 'The history could not be exported.');
    }
  };

  const importFile = async (picked: File) => {
    try {
      const { games: read, skipped } = readHistoryFile(await picked.text());
      const added = await add(read);
      const parts = [`${added} ${added === 1 ? 'game' : 'games'} added.`];
      if (read.length > added) parts.push(`${read.length - added} already here.`);
      if (skipped > 0) parts.push(`${skipped} could not be read.`);
      setMessage({ text: parts.join(' '), bad: false });
    } catch (error) {
      failed(error, 'Nothing was imported.');
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        {hasGames && (
          <>
            <Select
              label="Your deck"
              value={deck}
              options={[{ value: '', label: 'All decks' }, ...namesOf(games, 'deck')]}
              onChange={(value) => {
                setDeck(value);
                setList('');
              }}
            />
            {lists.length > 1 && (
              <Select
                label="Version of the list"
                value={list}
                options={[
                  { value: '', label: 'All versions' },
                  ...lists.map(([key, date], index) => ({
                    value: key,
                    label: index === 0 ? 'Latest' : `Last played ${day(date)}`,
                  })),
                ]}
                onChange={setList}
              />
            )}
            <Select
              label="Opponent"
              value={opponent}
              options={[{ value: '', label: 'All opponents' }, ...namesOf(games, 'opponent')]}
              onChange={setOpponent}
            />
            {games.some((game) => game.peeked) && (
              <label className="flex items-center gap-2 py-2 text-sm text-slate-300">
                <input
                  type="checkbox"
                  checked={skipPeeked}
                  onChange={(event) => setSkipPeeked(event.target.checked)}
                />
                Leave out games with the bot&apos;s hand shown
              </label>
            )}
          </>
        )}
        <div className="flex gap-2 sm:ml-auto">
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            aria-label="History file"
            className="hidden"
            onChange={(event) => {
              const picked = event.target.files?.[0];
              event.target.value = '';
              if (picked) void importFile(picked);
            }}
          />
          <button type="button" className="ui-btn-secondary" onClick={() => file.current?.click()}>
            Import
          </button>
          <button type="button" className="ui-btn-secondary" disabled={!hasGames} onClick={() => void exportAll()}>
            Export
          </button>
        </div>
      </div>

      {message && (
        <p role="status" className={`text-sm ${message.bad ? 'text-red-300' : 'text-emerald-300'}`}>
          {message.text}
        </p>
      )}
      {notStored && (
        <p role="alert" className="text-sm text-red-300">
          Your browser could not store the match history: its storage is full or blocked. Games not stored are lost when
          you close this page, unless you export them.
        </p>
      )}

      {!hasGames ? (
        <div className="rounded-lg border border-dashed border-white/15 p-6 text-center text-sm text-slate-400">
          {loaded ? 'No games yet. Every game you play is kept here, in this browser.' : 'Loading…'}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <RateTile label="Win rate" tally={total.all} />
            <RateTile label="Going first" tally={total.first} />
            <RateTile label="Going second" tally={total.second} />
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {!deck && <RateTable title="By your deck" rows={ratesBy(filtered, 'deck')} />}
            {!opponent && <RateTable title="By opponent" rows={ratesBy(filtered, 'opponent')} />}
          </div>
          <section>
            <h2 className={`${HEADING} mb-2 text-slate-400`}>Games ({filtered.length})</h2>
            <ul className="flex flex-col gap-2">
              {filtered.slice(0, shown).map((game) => (
                <GameRow
                  key={game.id}
                  game={game}
                  onWatch={() => void watchGame(game)}
                  onDelete={() => void deleteOne(game)}
                />
              ))}
            </ul>
            {filtered.length > shown && (
              <button type="button" className="ui-btn-secondary mt-3" onClick={() => setShown(shown + PAGE)}>
                Show more
              </button>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/** Match history: the games played in this browser with their win rates, and replays of exported logs. */
export function HistoryView() {
  const [tab, setTab] = useState<'games' | 'log'>('games');
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="ui-eyebrow text-amber-300">History</div>
          <h1 className="text-xl font-bold text-slate-100">Your games</h1>
        </div>
        <div role="tablist" aria-label="History" className="flex h-8 gap-4">
          {(
            [
              ['games', 'Played games'],
              ['log', 'From a log'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`whitespace-nowrap border-b-2 transition-colors ${HEADING} ${
                tab === id
                  ? 'border-amber-400 text-slate-100'
                  : 'border-transparent text-slate-500 hover:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>
      {tab === 'games' ? <Games /> : <ReplayView />}
    </div>
  );
}
