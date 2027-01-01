import { FORMATS } from '../opponents/formats';
import { useFormatStore } from '../store/formatStore';

/** The switch between the main game's formats. */
export function FormatSwitch({ className = '' }: { className?: string }) {
  const { format, setFormat } = useFormatStore();
  return (
    <div role="group" aria-label="Format" className={`flex items-center gap-2 ${className}`}>
      <span className="ui-eyebrow">Format</span>
      {FORMATS.map(({ id, name, title }) => (
        <button
          key={id}
          type="button"
          title={title}
          aria-pressed={format === id}
          onClick={() => setFormat(id)}
          className="ui-chip px-3 py-1.5"
        >
          {name}
        </button>
      ))}
    </div>
  );
}
