import { useRef, useState } from 'react';
import { readSavedGame } from '../store/savedGame';
import { PageHeader } from '../ui/PageHeader';
import { ChapterPanel, type Battles } from './ChapterPanel';
import type { JourneyTab } from './JourneyApp';
import { ResultView } from './ResultView';
import { chapterCleared } from './chapter';
import { useJourneyStore } from './journeyStore';
import { SETS, SET_CARDS } from './pool';
import { backupFile, readBackup } from './save';

/** The chapter: its rivals, the result of the last battle, what there is to open and build, and the backup of the save. */
export function HomeView({ go, battles }: { go: (tab: JourneyTab) => void; battles: Battles }) {
  const save = useJourneyStore((s) => s.save)!;
  const set = SETS[0];
  const held = save.packs[set.code] ?? 0;
  const have = SET_CARDS[set.code].filter((card) => save.owned[card.id]).length;
  if (save.results.length > 0) {
    return <ResultView key={`${save.lastGame}-${save.results.length}`} battles={battles} />;
  }
  const rows: [string, string, JourneyTab, string][] = [
    [
      `${held} unopened pack${held === 1 ? '' : 's'}`,
      'Turn over 10 cards from each pack.',
      'shop',
      held > 0 ? 'Open packs' : 'Go to the shop',
    ],
    [
      `${have} of ${set.size} cards collected`,
      'The cards you own are in colour.',
      'collection',
      'See the collection',
    ],
    [
      `${save.decks.length} deck${save.decks.length === 1 ? '' : 's'}`,
      'Change your Battle Decks, or build your own.',
      'decks',
      'Build decks',
    ],
  ];
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader
        name="Chapter 1"
        title={set.name}
        detail={
          chapterCleared(save)
            ? 'You cleared this chapter. Chapter 2 is not here yet, but you can battle every rival again.'
            : 'Beat the four rivals, then Nemona.'
        }
      />
      <ChapterPanel go={go} battles={battles} />
      <div className="ui-panel divide-y divide-white/10">
        {rows.map(([title, detail, tab, label]) => (
          <div key={tab} className="flex items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <h2 className="font-bold">{title}</h2>
              <p className="text-sm text-slate-400">{detail}</p>
            </div>
            <button type="button" onClick={() => go(tab)} className="ui-btn-secondary min-h-10">
              {label}
            </button>
          </div>
        ))}
      </div>
      <BackupPanel />
    </div>
  );
}

/** Pick a backup file and hand over the save in it. */
export function RestoreButton({ hasSave }: { hasSave: boolean }) {
  const restore = useJourneyStore((s) => s.restore);
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ text: string; good: boolean } | null>(null);
  const read = async (file: File) => {
    const text = await file.text().catch(() => '');
    const backup = readBackup(text);
    if (typeof backup === 'string') {
      setMessage({ text: backup, good: false });
      return;
    }
    if (
      hasSave &&
      !window.confirm(
        'Replace your collection, coins, decks and progress with the ones in this backup?',
      )
    ) {
      return;
    }
    restore(backup);
    setMessage({ text: 'Your Journey is restored.', good: true });
  };
  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="ui-btn-secondary min-h-10"
      >
        Restore a backup
      </button>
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
          className={`text-sm ${message.good ? 'text-emerald-300' : 'text-red-300'}`}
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
        <button type="button" onClick={download} className="ui-btn-primary min-h-10">
          Download a backup
        </button>
        <RestoreButton hasSave />
        <button
          type="button"
          onClick={() => {
            if (
              window.confirm(
                'Start over? Your collection, coins, decks and progress are deleted. This cannot be undone.',
              )
            )
              start();
          }}
          className="ui-btn ml-auto min-h-10 text-red-300 shadow-none hover:bg-red-500/20"
        >
          Start over
        </button>
      </div>
    </section>
  );
}
