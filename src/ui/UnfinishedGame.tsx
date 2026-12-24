import { useMemo } from 'react';
import { useGameStore } from '../store/gameStore';
import { rebuildGame, type GameSlot } from '../store/savedGame';
import { isNextGame, useTournamentStore } from '../tournament/tournamentStore';

/** The game left before its end, with the choice to carry on with it: nothing when there is none. */
export function UnfinishedGame({ slot }: { slot: GameSlot }) {
  const saved = useGameStore((s) => s.unfinished[slot]);
  const resumeGame = useGameStore((s) => s.resumeGame);
  const discardGame = useGameStore((s) => s.discardGame);
  const tournament = useTournamentStore((s) => s.tournament);
  const resumeMatch = useTournamentStore((s) => s.resumeGame);
  const forfeit = useTournamentStore((s) => s.forfeitGame);
  const playable = useMemo(() => saved !== null && rebuildGame(saved) !== null, [saved]);
  const inMatch = slot === 'match';
  if (!saved || (inMatch && !isNextGame(tournament, saved.decks.match))) return null;
  const { decks, turn } = saved;
  // A Swiss event has no second try at a game; one that can't be resumed is nobody's fault, and is played again.
  const counts = inMatch && playable && Boolean(tournament?.swiss);
  const discard = () => {
    if (counts) {
      if (window.confirm('Concede this game? It counts as a loss.')) forfeit();
      return;
    }
    const question = inMatch
      ? 'Discard this tournament game? You then play it again from its start.'
      : 'Discard this game? It is kept in your history as unfinished.';
    if (!playable || window.confirm(question)) discardGame(slot);
  };
  return (
    <section
      aria-label={inMatch ? 'Unfinished tournament game' : 'Unfinished game'}
      className="ui-panel flex flex-wrap items-center gap-3 border-amber-400/40 p-3"
    >
      <div className="min-w-0 flex-1 basis-56">
        <div className="ui-eyebrow text-amber-300">{inMatch ? 'Unfinished tournament game' : 'Unfinished game'}</div>
        <div className="text-sm font-bold text-slate-100">
          {decks.playerName ?? decks.savedDeckName ?? 'Your deck'} vs {decks.botName ?? 'the bot'}
          <span className="font-normal text-slate-400"> · {turn === 0 ? 'setup' : `turn ${turn}`}</span>
        </div>
        {!playable && (
          <p role="status" className="text-xs text-red-300">
            This game can&apos;t be resumed: the game was updated since, and its moves would now play out differently.
            {inMatch && ' Play it again from its start.'}
          </p>
        )}
      </div>
      <div className="ml-auto flex gap-2">
        <button type="button" onClick={discard} className="ui-btn-secondary">
          {counts ? 'Concede' : playable ? 'Discard' : 'Dismiss'}
        </button>
        {playable && (
          <button type="button" onClick={() => (inMatch ? resumeMatch() : resumeGame(slot))} className="ui-btn-primary">
            Resume
          </button>
        )}
      </div>
    </section>
  );
}
