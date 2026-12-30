import type { ReactNode } from 'react';

/** The top of every screen: its name in gold, a title, and optionally an icon, a line of detail and controls. */
export function PageHeader({
  name,
  title,
  detail,
  icon,
  children,
}: {
  name: string;
  title: string;
  detail?: string;
  icon?: ReactNode;
  /** Controls on the right (tabs). */
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {icon}
        <div className="min-w-0">
          <div className="ui-eyebrow text-amber-300">{name}</div>
          <h1 className="text-xl font-bold text-slate-100">{title}</h1>
          {detail && <div className="text-sm text-slate-400">{detail}</div>}
        </div>
      </div>
      {children}
    </header>
  );
}
