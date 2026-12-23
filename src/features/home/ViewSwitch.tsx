import { ListBullets, MapTrifold } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';

export type HomeViewMode = 'list' | 'map';

export interface ViewSwitchProps {
  view: HomeViewMode;
  onChange: (next: HomeViewMode) => void;
  className?: string;
}

/** Floating Deep Ink segmented LIST | MAP switch from Stitch designs. */
export function ViewSwitch({ view, onChange, className }: ViewSwitchProps) {
  return (
    <nav
      aria-label="Switch between list and map views"
      className={cn(
        'inline-flex items-center gap-1 rounded-full border-2 border-ink-deep border-b-[5px] bg-ink p-1 shadow-lg',
        className,
      )}
    >
      <button
        type="button"
        aria-pressed={view === 'list'}
        onClick={() => onChange('list')}
        className={cn(
          'inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 font-allo-round text-sm font-extrabold transition-colors duration-120',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf',
          view === 'list'
            ? 'border-2 border-ink-deep bg-canvas text-ink'
            : 'border-2 border-transparent text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10',
        )}
      >
        <ListBullets size={18} weight="bold" aria-hidden="true" />
        <span>LIST</span>
      </button>

      <button
        type="button"
        aria-pressed={view === 'map'}
        onClick={() => onChange('map')}
        className={cn(
          'inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 font-allo-round text-sm font-extrabold transition-colors duration-120',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf',
          view === 'map'
            ? 'border-2 border-ink-deep bg-canvas text-ink'
            : 'border-2 border-transparent text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10',
        )}
      >
        <MapTrifold size={18} weight="bold" aria-hidden="true" />
        <span>MAP</span>
      </button>
    </nav>
  );
}
