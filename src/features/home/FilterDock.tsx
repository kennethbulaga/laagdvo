import {
  CategoryMedallion,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui';
import {
  EVENT_AREA_LABELS,
  EVENT_CATEGORY_LABELS,
  EventAreaSchema,
  EventCategorySchema,
  type EventArea,
  type EventCategory,
} from '@/lib/events-schema';
import { WHEN_FILTERS, type WhenFilter } from '@/lib/manila-time';
import { cn } from '@/lib/utils';

export interface FilterDockProps {
  when: WhenFilter;
  area: EventArea | 'all';
  category: EventCategory | 'all';
  count: number;
  onWhenChange: (when: WhenFilter) => void;
  onAreaChange: (area: EventArea | 'all') => void;
  onCategoryChange: (category: EventCategory | 'all') => void;
}

const ALL_AREAS = EventAreaSchema.options;
const ALL_CATEGORIES = EventCategorySchema.options;

export function FilterDock({
  when,
  area,
  category,
  count,
  onWhenChange,
  onAreaChange,
  onCategoryChange,
}: FilterDockProps) {
  return (
    <section
      aria-label="Filter Davao events"
      className="border-b-2 border-border-chunky bg-subtle px-4 py-3.5 flex flex-col gap-3"
    >
      {/* Time Pills: edge-bleed horizontal scroll + fade on mobile, balanced wrap on sm+/desktop */}
      <div className="-mx-4 flex items-center gap-2 overflow-x-auto no-scrollbar scroll-fade-x px-4 pb-1 pt-0.5 sm:mx-0 sm:overflow-visible sm:px-0 sm:flex-wrap-balance">
        {WHEN_FILTERS.map((item) => {
          const active = when === item.value;
          return (
            <button
              key={item.value}
              type="button"
              aria-pressed={active}
              onClick={() => onWhenChange(item.value)}
              className={cn(
                'inline-flex shrink-0 cursor-pointer items-center justify-center min-h-10 rounded-full border-2 px-3.5 py-1.5',
                'font-allo-round text-sm font-extrabold whitespace-nowrap',
                'transition-[transform,box-shadow,background-color] duration-120 ease-[var(--ease-tactile)]',
                'active:translate-y-[2px] motion-reduce:transition-none motion-reduce:active:translate-y-0',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf focus-visible:ring-offset-1',
                active
                  ? 'bg-brand border-brand-deep text-ink-deep shadow-[0_3px_0_var(--color-brand-deep)] active:shadow-[0_1px_0_var(--color-brand-deep)]'
                  : 'bg-canvas border-border-chunky text-ink shadow-[0_3px_0_var(--color-border-chunky)] active:shadow-[0_1px_0_var(--color-border-chunky)] [@media(hover:hover)_and_(pointer:fine)]:hover:border-border-hover',
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Area Dropdown (shadcn Select) + Count */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex-1 min-w-0">
          <Select
            value={area}
            onValueChange={(value) => onAreaChange(value as EventArea | 'all')}
          >
            <SelectTrigger aria-label="Filter by Metro Davao Area">
              <SelectValue placeholder="All Metro Davao" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All Metro Davao</SelectItem>
                {ALL_AREAS.map((slug) => (
                  <SelectItem key={slug} value={slug}>
                    {EVENT_AREA_LABELS[slug]}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>

        <span className="shrink-0 min-w-[5rem] text-right px-1 font-allo-round text-sm font-extrabold text-ink-secondary tabular-nums">
          {count} {count === 1 ? 'event' : 'events'}
        </span>
      </div>

      {/* 6 Category Medallions: edge-bleed padding prevents active ring clipping on Market */}
      <div className="-mx-4 flex items-start gap-3 overflow-x-auto no-scrollbar scroll-fade-x px-5 py-2 sm:mx-0 sm:grid sm:grid-cols-6 sm:gap-1.5 sm:overflow-visible sm:px-1">
        {ALL_CATEGORIES.map((cat) => {
          const active = category === cat;
          const dimmed = category !== 'all' && !active;

          return (
            <button
              key={cat}
              type="button"
              aria-pressed={active}
              onClick={() => onCategoryChange(active ? 'all' : cat)}
              className={cn(
                'group flex shrink-0 cursor-pointer flex-col items-center gap-1.5 rounded-2xl p-0.5',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf focus-visible:ring-offset-1',
                dimmed && 'opacity-50',
              )}
            >
              <CategoryMedallion
                category={cat}
                size="md"
                className={cn(
                  'transition-transform duration-120 ease-[var(--ease-tactile)]',
                  'group-active:translate-y-[2px] motion-reduce:transition-none motion-reduce:group-active:translate-y-0',
                  active && 'ring-3 ring-ink-deep ring-offset-2 ring-offset-subtle',
                )}
              />
              <span className="font-allo-round text-[11px] font-extrabold text-ink">
                {EVENT_CATEGORY_LABELS[cat]}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
