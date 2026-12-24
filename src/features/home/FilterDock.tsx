import type { RefObject } from 'react';
import { ArrowCounterClockwise, MagnifyingGlass, X } from '@phosphor-icons/react';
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
import { playTap } from '@/lib/sounds';
import { cn } from '@/lib/utils';

export interface FilterDockProps {
  when: WhenFilter;
  area: EventArea | 'all';
  category: EventCategory | 'all';
  searchQuery: string;
  count: number;
  totalCount: number;
  hasActiveFilters: boolean;
  searchInputRef?: RefObject<HTMLInputElement | null>;
  onWhenChange: (when: WhenFilter) => void;
  onAreaChange: (area: EventArea | 'all') => void;
  onCategoryChange: (category: EventCategory | 'all') => void;
  onSearchChange: (query: string) => void;
  onResetFilters: () => void;
}

const ALL_AREAS = EventAreaSchema.options;
const ALL_CATEGORIES = EventCategorySchema.options;

export interface WhenFilterPillsProps {
  when: WhenFilter;
  onChange: (when: WhenFilter) => void;
}

export function WhenFilterPills({ when, onChange }: WhenFilterPillsProps) {
  return (
    <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-fade-x px-4 pb-1 pt-0.5 sm:mx-0 sm:overflow-visible sm:px-0 sm:flex-wrap">
      {WHEN_FILTERS.map((item) => {
        const active = when === item.value;
        return (
          <button
            key={item.value}
            type="button"
            aria-pressed={active}
            onClick={() => {
              playTap();
              onChange(item.value);
            }}
            className={cn(
              'inline-flex shrink-0 cursor-pointer items-center justify-center min-h-10 rounded-full border-2 px-3.5 py-1.5 lg:px-3',
              'font-allo-round text-sm lg:text-[13px] font-extrabold whitespace-nowrap',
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
  );
}

export function FilterDock({
  when,
  area,
  category,
  searchQuery,
  count,
  totalCount,
  hasActiveFilters,
  searchInputRef,
  onWhenChange,
  onAreaChange,
  onCategoryChange,
  onSearchChange,
  onResetFilters,
}: FilterDockProps) {
  const showFraction = hasActiveFilters && totalCount > 0 && count !== totalCount;

  return (
    <section
      aria-label="Filter Davao events"
      className="border-b-2 border-border-chunky bg-canvas px-4 py-2.5 lg:py-3.5 flex flex-col gap-2 lg:gap-3"
    >
      {/* Time Pills: edge-bleed horizontal scroll on mobile, clean wrap on desktop */}
      <WhenFilterPills when={when} onChange={onWhenChange} />

      {/* Quick search input (client-side filter, '/' shortcut on desktop) */}
      <div className="relative flex items-center">
        <MagnifyingGlass
          size={16}
          weight="bold"
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 text-ink-muted"
        />
        <input
          ref={searchInputRef}
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search events or venues…"
          aria-label="Search Davao events or venues"
          className="w-full min-h-11 rounded-2xl border-2 border-border-chunky bg-canvas pl-9 pr-10 text-sm font-medium text-ink shadow-[0_3px_0_var(--color-border-chunky)] placeholder:text-ink-muted transition-[border-color,box-shadow] duration-120 ease-[var(--ease-tactile)] focus:border-gulf focus:shadow-[0_3px_0_var(--color-gulf)] focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {searchQuery ? (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="Clear search"
            className="absolute right-2 inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-ink-secondary hover:bg-muted-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf"
          >
            <X size={14} weight="bold" aria-hidden="true" />
          </button>
        ) : (
          <kbd className="pointer-events-none absolute right-3 hidden items-center rounded-md border border-border-chunky bg-canvas px-1.5 py-0.5 font-allo-crisp text-[11px] font-bold text-ink-muted lg:inline-flex">
            /
          </kbd>
        )}
      </div>

      {/* Area Dropdown (shadcn Select) + Count + Inline Reset */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex-1 min-w-0">
          <Select
            value={area}
            onValueChange={(value) => {
              playTap();
              onAreaChange(value as EventArea | 'all');
            }}
          >
            <SelectTrigger aria-label="Filter by Davao Area">
              <SelectValue placeholder="All Davao" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All Davao</SelectItem>
                {ALL_AREAS.map((slug) => (
                  <SelectItem key={slug} value={slug}>
                    {EVENT_AREA_LABELS[slug]}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span className="text-right px-1 font-allo-round text-sm font-extrabold text-ink-secondary tabular-nums whitespace-nowrap">
            {showFraction
              ? `${count} of ${totalCount}`
              : `${count} ${count === 1 ? 'event' : 'events'}`}
          </span>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border-2 border-border-chunky bg-canvas px-2.5 font-allo-round text-xs font-extrabold text-ink shadow-[0_2px_0_var(--color-border-chunky)] transition-[transform,box-shadow,background-color] duration-120 ease-[var(--ease-tactile)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-subtle active:translate-y-[1px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf"
            >
              <ArrowCounterClockwise size={13} weight="bold" aria-hidden="true" />
              <span>Reset</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* 6 Category Medallions: edge-bleed padding prevents active ring clipping on Market */}
      <div className="-mx-4 flex items-start gap-2.5 overflow-x-auto no-scrollbar scroll-fade-x px-4 py-1.5 lg:py-2 sm:mx-0 sm:grid sm:grid-cols-6 sm:gap-1.5 sm:overflow-visible sm:px-1">
        {ALL_CATEGORIES.map((cat) => {
          const active = category === cat;
          const dimmed = category !== 'all' && !active;

          return (
            <button
              key={cat}
              type="button"
              aria-pressed={active}
              onClick={() => {
                playTap();
                onCategoryChange(active ? 'all' : cat);
              }}
              className={cn(
                'group flex shrink-0 cursor-pointer flex-col items-center gap-1 lg:gap-1.5 rounded-2xl p-0.5',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf focus-visible:ring-offset-1',
                dimmed && 'opacity-50',
              )}
            >
              <CategoryMedallion
                category={cat}
                size="md"
                className={cn(
                  'transition-transform duration-120 ease-[var(--ease-tactile)]',
                  '[@media(hover:hover)_and_(pointer:fine)]:group-hover:-translate-y-0.5',
                  'group-active:translate-y-[2px] motion-reduce:transition-none motion-reduce:group-hover:translate-y-0 motion-reduce:group-active:translate-y-0',
                  active && 'medallion-pop ring-3 ring-ink-deep ring-offset-2 ring-offset-canvas',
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
