import { useRef, useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { buildTimeline, parseReplay, type ReplayTimeline } from '../ui/replaySession';
import type { PlayerId } from '../engine/types';

const HEADING = 'text-[11px] font-bold uppercase tracking-[0.2em]';

/** Replay screen: feed it an exported game log, choose the side to watch from, and open it on the board. */
export function ReplayView() {
  const startReplay = useGameStore((s) => s.startReplay);
  const [text, setText] = useState('');
  const [side, setSide] = useState<PlayerId>('player');
  const [error, setError] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<ReplayTimeline | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const load = (content: string) => {
    setText(content);
    try {
      const built = buildTimeline(parseReplay(content));
      setTimeline(built);
      setError(
        built.divergedAt !== null
          ? `Action ${built.divergedAt + 1} of ${built.data.actions.length} is not accepted by this version of the rules engine: the replay will stop there.`
          : null,
      );
    } catch (e) {
      setTimeline(null);
      setError(e instanceof Error ? e.message : 'The log could not be read.');
    }
  };

  const names = timeline?.data.options.deckNames;
  const label = (id: PlayerId) => (id === 'player' ? 'Player 1' : 'Player 2') + (names?.[id] ? ` — ${names[id]}` : '');
  const last = timeline ? timeline.states[timeline.states.length - 1] : null;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <header>
        <div className="ui-eyebrow text-amber-300">Replay</div>
        <h1 className="text-xl font-bold text-slate-100">Watch a recorded game</h1>
        <p className="mt-1 text-sm text-slate-400">
          Paste a log exported from the board (its <code>Replay:</code> line holds the game), or choose the file. The
          game is rebuilt from its seed and actions, and you can step through it by turn or by action.
        </p>
      </header>

      <section className="flex flex-col gap-2">
        <h2 className={`${HEADING} text-slate-400`}>Game log</h2>
        <textarea
          value={text}
          onChange={(e) => load(e.target.value)}
          rows={8}
          spellCheck={false}
          placeholder="PTCG game log …&#10;Replay: {…}"
          aria-label="Replay log"
          className="w-full resize-y rounded-lg border border-white/10 bg-black/30 p-2 font-mono text-xs text-slate-200 outline-none focus:border-amber-400/60"
        />
        <div className="flex items-center gap-2">
          <input
            ref={file}
            type="file"
            accept=".txt,.json,text/plain,application/json"
            className="hidden"
            onChange={async (e) => {
              const picked = e.target.files?.[0];
              e.target.value = '';
              if (picked) load(await picked.text());
            }}
          />
          <button type="button" className="ui-btn-primary" onClick={() => file.current?.click()}>
            Choose file…
          </button>
        </div>
        {error && (
          <p role="alert" className={`text-sm ${timeline ? 'text-amber-300' : 'text-rose-300'}`}>
            {error}
          </p>
        )}
      </section>

      {timeline && (
        <section className="flex flex-col gap-3">
          <h2 className={`${HEADING} text-slate-400`}>View from</h2>
          <p className="text-sm text-slate-300">
            {timeline.states.length - 1} actions
            {last && last.turnNumber ? `, ${timeline.turnAt[timeline.turnAt.length - 1]} turns` : ''}
            {last?.winner ? ` · ${label(last.winner)} wins` : ''}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row" role="radiogroup" aria-label="Side to view from">
            {(['player', 'bot'] as const).map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={side === id}
                onClick={() => setSide(id)}
                className={`ui-row flex-1 px-3 py-2.5 text-left ${side === id ? 'ui-row-active' : ''}`}
              >
                <span className={`block text-sm font-bold ${side === id ? 'text-amber-200' : 'text-slate-100'}`}>
                  {label(id)}
                </span>
                <span className="block text-xs text-slate-400">Their hand is shown; the other side stays hidden.</span>
              </button>
            ))}
          </div>
          <div>
            <button type="button" className="ui-btn-primary" onClick={() => startReplay(timeline, side)}>
              Start replay
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
