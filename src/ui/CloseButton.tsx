/** The ✕ that closes a popup or removes a row: the same drawn icon everywhere, not a text character. */
export function CloseIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      className={className}
      aria-hidden
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

export function CloseButton({
  onClick,
  label = 'Close',
  className = '',
}: {
  onClick: () => void;
  label?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`ui-icon-btn shadow-none ${className}`}
    >
      <CloseIcon />
    </button>
  );
}
