import { useEffect, useMemo, useRef, useState } from 'react';
import { waitForAnimations } from '../ui/animationQueue';
import type { PlayerId } from '../engine/types';
import { BOT_ACTION_DELAY_MS, useGameStore } from '../store/gameStore';
import { formatLogLine } from '../ui/historyLog';
import { usePortrait } from '../ui/usePortrait';
import { flipLine, stepLines, turnJump, type ReplayTimeline } from '../ui/replaySession';

/** The space the bar takes above the board where it isn't in the phone's top bar (the desktop's board starts below it). */
export const REPLAY_BAR_HEIGHT = '2.5rem';
/** A small control icon: filled shapes, or (stroke) lines. */
function Icon({ d, stroke = false }: { d: string; stroke?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-3.5 w-3.5"
      fill={stroke ? 'none' : 'currentColor'}
      stroke="currentColor"
      strokeWidth={stroke ? 3 : 2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={d} />
    </svg>
  );
}

const STEP_BTN = 'ui-icon-btn w-auto gap-1 px-1.5 text-xs sm:px-2 font-bold disabled:opacity-40';
/** The pause between actions while playing: the bot's own pace in a game, so the board settles between them. */
const PLAY_MS = BOT_ACTION_DELAY_MS;

/**
 * The replay's controls, floating over the top of the board: back and forward by turn or by action, a slider over
 * the whole game, auto-play, and what the action just shown did. (Left/right arrow keys step; with Shift, by turn.)
 */
export function ReplayBar() {
  const session = useGameStore((s) => s.replaySession);
  const setStep = useGameStore((s) => s.setReplayStep);
  const flipSide = useGameStore((s) => s.flipReplaySide);
  const exit = useGameStore((s) => s.exitReplay);
  const playing = useGameStore((s) => s.replayPlaying);
  const setPlaying = useGameStore((s) => s.setReplayPlaying);
  const step = session?.step ?? 0;
  const last = session ? session.timeline.states.length - 1 : 0;
  const stepRef = useRef(step);
  stepRef.current = step;
  // Phones: the seek bar is a button that opens downwards. Wide screens: it stays in the row.
  const portrait = usePortrait();
  const [seekOpen, setSeekOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  // The seek panel closes on a click anywhere else, or Escape.
  useEffect(() => {
    if (!seekOpen) return;
    const onDown = (event: PointerEvent) => {
      if (!barRef.current?.contains(event.target as Node)) setSeekOpen(false);
    };
    const onEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSeekOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onEsc);
    };
  }, [seekOpen]);

  const timeline = session?.timeline;
  const go = (to: number) => {
    setPlaying(false);
    setStep(to);
  };
  const turn = (direction: 1 | -1) => {
    if (timeline) go(turnJump(timeline, stepRef.current, direction));
  };

  useEffect(() => {
    if (!playing) return;
    if (step >= last) {
      setPlaying(false);
      return;
    }
    // Each action gets its pause, and the board's animations for it finish first.
    let cancelled = false;
    const timer = setTimeout(async () => {
      await waitForAnimations();
      if (!cancelled) setStep(stepRef.current + 1);
    }, PLAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [playing, step, last, setStep, setPlaying]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      setPlaying(false);
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      if (event.shiftKey) {
        if (timeline) setStep(turnJump(timeline, stepRef.current, direction));
      } else setStep(stepRef.current + direction);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [timeline, setStep, setPlaying]);

  if (!session || !timeline) return null;
  const lines = stepLines(timeline, step).map((line) =>
    formatLogLine(session.side === 'player' ? line : flipLine(line)),
  );
  const turnNo = timeline.turnAt[step];
  const stopped =
    timeline.divergedAt !== null && step === last
      ? `Replay stops here: action ${timeline.divergedAt + 1} is not accepted by this version of the rules engine.`
      : null;

  return (
    // In the top row, between the menu button (left) and the Log button (right).
    <div
      className="pointer-events-none fixed inset-x-0 top-1 z-50 flex justify-center pl-11 pr-16"
      role="group"
      aria-label="Replay controls"
    >
      <div ref={barRef} className="pointer-events-auto relative w-full max-w-[44rem]">
        <div className="flex w-full items-center gap-1">
          <button
            type="button"
            className={STEP_BTN}
            onClick={() => turn(-1)}
            disabled={step === 0}
            title="Previous turn (Shift+←)"
          >
            <Icon d="M6 5v14M19 5L9 12l10 7z" />
            <span className="hidden sm:inline">Turn</span>
          </button>
          <button
            type="button"
            className={STEP_BTN}
            onClick={() => go(step - 1)}
            disabled={step === 0}
            title="Previous action (←)"
          >
            <Icon d="M15 5l-8 7 8 7z" />
          </button>
          <button
            type="button"
            className={`${STEP_BTN} ${playing ? 'border-amber-400/60 text-amber-300' : ''}`}
            onClick={() => setPlaying(step >= last ? false : !playing)}
            disabled={step >= last}
            title={playing ? 'Pause' : 'Play'}
          >
            {playing ? <Icon d="M8 5v14M16 5v14" stroke /> : <Icon d="M7 4l13 8-13 8z" />}
          </button>
          <button
            type="button"
            className={STEP_BTN}
            onClick={() => go(step + 1)}
            disabled={step >= last}
            title="Next action (→)"
          >
            <Icon d="M9 5l8 7-8 7z" />
          </button>
          <button
            type="button"
            className={STEP_BTN}
            onClick={() => turn(1)}
            disabled={step >= last}
            title="Next turn (Shift+→)"
          >
            <span className="hidden sm:inline">Turn</span>
            <Icon d="M18 5v14M5 5l10 7-10 7z" />
          </button>
          {portrait ? (
            <button
              type="button"
              className={`${STEP_BTN} min-w-0 flex-1 justify-center ${seekOpen ? 'border-amber-400/60 text-amber-300' : ''}`}
              onClick={() => setSeekOpen((open) => !open)}
              aria-expanded={seekOpen}
              title="Seek through the game"
            >
              <span className="truncate tabular-nums">
                <span className="font-bold uppercase text-amber-300">
                  {turnNo === 0 ? 'Setup' : `T${turnNo}`}
                </span>{' '}
                {step}/{last}
              </span>
              <Icon d={seekOpen ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} stroke />
            </button>
          ) : (
            <>
              <input
                type="range"
                min={0}
                max={last}
                value={step}
                onChange={(e) => go(Number(e.target.value))}
                aria-label="Action"
                className="mx-1 min-w-0 flex-1 accent-amber-400"
              />
              <span className="shrink-0 text-[11px] tabular-nums text-slate-300">
                <span className="font-bold uppercase text-amber-300">
                  {turnNo === 0 ? 'Setup' : `T${turnNo}`}
                </span>{' '}
                {step}/{last}
              </span>
              <button
                type="button"
                className={STEP_BTN}
                onClick={flipSide}
                title={`View from the other side (now seen from ${session.side === 'player' ? 'player 1' : 'player 2'})`}
              >
                Side
              </button>
            </>
          )}
          <button
            type="button"
            className={STEP_BTN}
            onClick={exit}
            title="Back to the replay screen"
          >
            <Icon d="M6 6l12 12M18 6L6 18" stroke />
          </button>
        </div>
        {portrait && seekOpen && (
          <div className="ui-panel absolute inset-x-0 top-full mt-1 flex flex-col gap-1 bg-surface/95 px-3 py-2">
            <input
              type="range"
              min={0}
              max={last}
              value={step}
              onChange={(e) => go(Number(e.target.value))}
              aria-label="Action"
              className="w-full accent-amber-400"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                Seen from {session.side === 'player' ? 'player 1' : 'player 2'}
              </span>
              <button
                type="button"
                className={STEP_BTN}
                onClick={flipSide}
                title="View from the other side"
              >
                Switch side
              </button>
            </div>
            <div className="text-[11px] leading-snug text-slate-400">
              {lines.slice(-2).map(({ who, text }, i) => (
                <div
                  key={i}
                  className={
                    who === 'player' ? 'text-sky-300' : who === 'bot' ? 'text-amber-300' : ''
                  }
                >
                  {text}
                </div>
              ))}
              {stopped && <div className="text-rose-300">{stopped}</div>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** What an action did, in words: the log lines it added (as seen from `side`), or its type when it logged nothing. */
function actionText(
  timeline: ReplayTimeline,
  step: number,
  side: PlayerId,
): { who: 'player' | 'bot' | null; text: string } {
  const lines = stepLines(timeline, step).map((line) =>
    formatLogLine(side === 'player' ? line : flipLine(line)),
  );
  if (lines.length === 0) {
    const action = timeline.data.actions[step - 1];
    const mine = (action as { player?: PlayerId }).player;
    return { who: mine ? (mine === side ? 'player' : 'bot') : null, text: action.type };
  }
  return { who: lines[0].who, text: lines.map((l) => l.text).join(' ') };
}

/** The "Actions" tab of the log: every action of the replay, grouped by turn; a click jumps to the position after it. */
export function ReplayActions() {
  const session = useGameStore((s) => s.replaySession);
  const setStep = useGameStore((s) => s.setReplayStep);
  const setPlaying = useGameStore((s) => s.setReplayPlaying);
  const current = useRef<HTMLLIElement>(null);
  const step = session?.step ?? 0;
  const timeline = session?.timeline;
  const side = session?.side ?? 'player';
  const rows = useMemo(() => {
    if (!timeline) return [];
    return timeline.data.actions.slice(0, timeline.states.length - 1).map((_, index) => ({
      step: index + 1,
      turn: timeline.turnAt[index + 1],
      ...actionText(timeline, index + 1, side),
    }));
  }, [timeline, side]);
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest' });
  }, [step]);
  if (!timeline) return null;
  return (
    <ol className="min-h-0 flex-1 overflow-y-auto px-1 py-1" aria-label="Actions">
      {rows.map((row, i) => (
        <li key={row.step} ref={row.step === step ? current : undefined}>
          {(i === 0 || rows[i - 1].turn !== row.turn) && (
            <h3 className="mt-1 border-b border-white/10 px-2 pb-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
              {row.turn === 0 ? 'Setup' : `Turn ${row.turn}`}
            </h3>
          )}
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setStep(row.step);
            }}
            aria-current={row.step === step ? 'step' : undefined}
            className={`flex w-full gap-2 rounded px-2 py-0.5 text-left text-xs leading-snug hover:bg-white/10 ${
              row.step === step ? 'bg-amber-400/15 ring-1 ring-amber-400/50' : ''
            } ${row.who === 'player' ? 'text-sky-300' : row.who === 'bot' ? 'text-amber-300' : 'text-slate-400'}`}
          >
            <span className="w-7 shrink-0 text-right tabular-nums text-slate-500">{row.step}</span>
            <span className="min-w-0">{row.text}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
