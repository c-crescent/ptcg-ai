import { useRef, useState } from 'react';
import { readSavedGame } from '../store/savedGame';
import { PageHeader } from '../ui/PageHeader';
import { ChapterPanel, type Battles } from './ChapterPanel';
import type { JourneyTab } from './JourneyApp';
import { ResultView } from './ResultView';
import { chapterCleared, winsOver } from './chapter';
import { useJourneyStore } from './journeyStore';
import { ConfirmDialog, ProgressBar } from './parts';
import { SETS, SET_CARDS } from './pool';
import { RIVALS } from './rivals';
import { type Backup, backupFile, readBackup } from './save';

/** The chapter: its rivals, the result of the last battle, what there is to open and build, and the backup of the save. */
export function HomeView({ go, battles }: { go: (tab: JourneyTab) => void; battles: Battles }) {
  const save = useJourneyStore((s) => s.save)!;
  const set = SETS[0];
  const held = save.packs[set.code] ?? 0;
  const have = SET_CARDS[set.code].filter((card) => save.owned[card.id]).length;
  if (save.results.length > 0) {
    return <ResultView key={`${save.lastGame}-${save.results.length}`} go={go} battles={battles} />;
  }
  const beaten = RIVALS.filter((rival) => winsOver(save, rival) > 0).length;
  return (
    <div className="space-y-4">
      <div className="max-w-xl space-y-3">
        <PageHeader
          name="Chapter 1"
          title={set.name}
          detail={
            chapterCleared(save)
              ? 'You cleared this chapter. Chapter 2 is not here yet, but you can battle every rival again.'
              : 'Beat the four rivals, then Nemona.'
          }
        />
        <div className="flex items-center gap-3">
          <div className="flex-1">
            <ProgressBar value={beaten} max={RIVALS.length} label="Rivals beaten" />
          </div>
          <span className="text-sm tabular-nums text-slate-300">
            {beaten} of {RIVALS.length} beaten
          </span>
        </div>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <ChapterPanel go={go} battles={battles} />
        </div>
        <div className="grid min-w-0 gap-4 md:grid-cols-2 lg:grid-cols-1">
          <section className="ui-panel p-4">
            <h2 className="font-bold">
              {held > 0 ? `${held} unopened pack${held === 1 ? '' : 's'}` : 'No unopened packs'}
            </h2>
            <p className="text-sm text-slate-400">
              {held > 0
                ? 'There are 10 cards in each.'
                : 'Win battles for coins, then buy packs in the shop.'}
            </p>
            <button
              type="button"
              onClick={() => go('shop')}
              className="ui-btn-secondary mt-3 min-h-11 w-full"
            >
              {held > 0 ? 'Open packs' : 'Go to the shop'}
            </button>
          </section>
          <section className="ui-panel p-4">
            <h2 className="mb-2 font-bold">
              {have} of {set.size} cards collected
            </h2>
            <ProgressBar value={have} max={set.size} label="Cards collected" />
            <button
              type="button"
              onClick={() => go('collection')}
              className="ui-btn-secondary mt-4 min-h-11 w-full"
            >
              See the collection
            </button>
          </section>
          <div className="md:col-span-2 lg:col-span-1">
            <BackupPanel />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Pick a backup file and hand over the save in it. */
export function RestoreButton({ hasSave }: { hasSave: boolean }) {
  const restore = useJourneyStore((s) => s.restore);
  const input = useRef<HTMLInputElement>(null);
  const [asking, setAsking] = useState<Backup | null>(null);
  const [message, setMessage] = useState<{ text: string; good: boolean } | null>(null);
  const read = async (file: File) => {
    const text = await file.text().catch(() => '');
    const backup = readBackup(text);
    if (typeof backup === 'string') {
      setMessage({ text: backup, good: false });
      return;
    }
    setMessage(null);
    if (hasSave) setAsking(backup);
    else putBack(backup);
  };
  const putBack = (backup: Backup) => {
    setAsking(null);
    restore(backup);
    setMessage({ text: 'Your Journey is restored.', good: true });
  };
  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="ui-btn-secondary min-h-11"
      >
        Restore a backup
      </button>
      {asking && (
        <ConfirmDialog
          title="Replace your Journey?"
          confirm="Replace"
          cancel="Keep mine"
          onConfirm={() => putBack(asking)}
          onCancel={() => setAsking(null)}
        >
          Your collection, coins, decks and progress become the ones in this backup.
        </ConfirmDialog>
      )}
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-label="Backup file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void read(file);
        }}
      />
      {message && (
        <p
          role="status"
          className={`basis-full text-sm ${message.good ? 'text-emerald-300' : 'text-red-300'}`}
        >
          {message.text}
        </p>
      )}
    </>
  );
}

function BackupPanel() {
  const save = useJourneyStore((s) => s.save)!;
  const start = useJourneyStore((s) => s.start);
  const [asking, setAsking] = useState(false);
  const download = () => {
    const url = URL.createObjectURL(
      new Blob([backupFile({ save, game: readSavedGame('journey') })], {
        type: 'application/json',
      }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `ptcg-journey-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <section className="ui-panel p-4">
      <h2 className="font-bold">Backup</h2>
      <p className="text-sm text-slate-400">
        Your Journey is kept in this browser only. Download a backup to keep it safe, or to go on
        with it on another device.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={download} className="ui-btn-secondary min-h-11">
          Download a backup
        </button>
        <RestoreButton hasSave />
        <button
          type="button"
          onClick={() => setAsking(true)}
          className="ui-btn ml-auto min-h-11 text-red-300 shadow-none hover:bg-red-500/20"
        >
          Start over
        </button>
      </div>
      {asking && (
        <ConfirmDialog
          title="Start over?"
          confirm="Delete and start over"
          cancel="Keep my Journey"
          onConfirm={() => {
            setAsking(false);
            start();
          }}
          onCancel={() => setAsking(false)}
        >
          Your collection, coins, decks and progress are deleted. This cannot be undone.
        </ConfirmDialog>
      )}
    </section>
  );
}
