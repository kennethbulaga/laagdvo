import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Compass, Plus } from '@phosphor-icons/react';
import { BrandMascot, Button, TactileCard } from '@/components/ui';
import { fetchPublishedEvents } from '@/lib/events-api';
import {
  EventAreaSchema,
  EventCategorySchema,
  type EventArea,
  type EventCategory,
  type EventRecord,
} from '@/lib/events-schema';
import {
  WHEN_FILTERS,
  matchesWhenFilter,
  type WhenFilter,
} from '@/lib/manila-time';
import { isSupabaseConfigured } from '@/lib/supabase';
import { EventListCard, EventListCardSkeleton } from './EventListCard';
import { FilterDock } from './FilterDock';
import { ViewSwitch, type HomeViewMode } from './ViewSwitch';

const DavaoMapView = lazy(() => import('./DavaoMapView'));

const VALID_WHEN = new Set<string>(WHEN_FILTERS.map((w) => w.value));
const PAGE_SIZE = 12;

function parseWhen(raw: string | null): WhenFilter {
  return raw && VALID_WHEN.has(raw) ? (raw as WhenFilter) : 'weekend';
}

function parseArea(raw: string | null): EventArea | 'all' {
  const res = EventAreaSchema.safeParse(raw);
  return res.success ? res.data : 'all';
}

function parseCategory(raw: string | null): EventCategory | 'all' {
  const res = EventCategorySchema.safeParse(raw);
  return res.success ? res.data : 'all';
}

function parseView(raw: string | null): HomeViewMode {
  return raw === 'map' ? 'map' : 'list';
}

export function HomePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [hoveredEventId, setHoveredEventId] = useState<number | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(min-width: 1024px)').matches
      : false,
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const when = parseWhen(searchParams.get('when'));
  const area = parseArea(searchParams.get('area'));
  const category = parseCategory(searchParams.get('cat'));
  const view = parseView(searchParams.get('view'));

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchPublishedEvents()
      .then((rows) => {
        if (!cancelled) setEvents(rows);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Could not load Davao events.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [when, area, category]);

  const updateParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (
      !value ||
      (key !== 'when' && value === 'all') ||
      (key === 'view' && value === 'list')
    ) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    setSearchParams(next, { replace: true });
  };

  const filteredEvents = useMemo(() => {
    const nowMs = Date.now();
    return events.filter((ev) => {
      if (area !== 'all' && ev.area !== area) return false;
      if (category !== 'all' && ev.category !== category) return false;
      return matchesWhenFilter(ev, when, nowMs);
    });
  }, [events, area, category, when]);

  const handleViewChange = (nextView: HomeViewMode) => {
    // Open mobile Map with no pin preselected so the Vaul sheet only opens on explicit tap
    setSelectedEventId(null);
    setHoveredEventId(null);
    updateParam('view', nextView);
  };

  const clearFilters = () => {
    const next = new URLSearchParams();
    if (view === 'map') next.set('view', 'map');
    next.set('when', 'all');
    setSearchParams(next, { replace: true });
  };

  const visibleEvents = filteredEvents.slice(0, visibleCount);
  const remainingCount = filteredEvents.length - visibleEvents.length;

  return (
    <div
      data-desktop-shell
      className="flex min-h-dvh flex-col bg-canvas lg:h-dvh lg:overflow-hidden"
    >
      {/* Color-blocked Mt. Apo Green Header matching Stitch HomeList */}
      <header className="sticky top-0 z-30 shrink-0 border-b-4 border-brand bg-brand-deep px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] lg:px-6">
        <div className="mx-auto flex w-full max-w-[1600px] items-center justify-between gap-3">
          <Link
            to="/"
            className="flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <BrandMascot size="md" />
            <div className="flex flex-col gap-0.5">
              <span className="font-allo-round text-xl font-black leading-none tracking-tight text-white">
                LaagDVO
              </span>
              <span className="inline-flex w-fit rounded-full bg-gold px-2 py-0.5 font-allo-stamp text-[10px] font-black uppercase leading-none text-ink-deep">
                Metro Davao
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            {!isSupabaseConfigured ? (
              <Link
                to="/admin"
                title="Using sample Davao data. Open the admin queue preview."
                className="hidden sm:inline-flex min-h-9 items-center rounded-full border-2 border-ink-deep bg-gold-pale px-3 font-allo-stamp text-[11px] font-black uppercase text-ink-deep"
              >
                Sample Data · Admin
              </Link>
            ) : null}

            <Link
              to="/submit"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border-2 border-brand-deep bg-canvas px-4 font-allo-round text-sm font-extrabold text-ink shadow-[0_3px_0_var(--color-brand-deep)] transition-[transform,box-shadow,background-color] duration-120 ease-[var(--ease-tactile)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-subtle active:translate-y-[2px] active:shadow-[0_1px_0_var(--color-brand-deep)] motion-reduce:transition-none motion-reduce:active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Plus size={18} weight="bold" aria-hidden="true" />
              <span>Submit</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main responsive container: Mobile single-pane, Desktop full-bleed independent scroll split */}
      <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col lg:min-h-0 lg:grid lg:grid-cols-[440px_1fr]">
        {/* Left pane (FilterDock + independently scrollable Event List on desktop; zero page-width shift) */}
        <div
          className={
            view === 'map'
              ? 'hidden lg:flex lg:min-h-0 lg:flex-col lg:border-r-2 lg:border-border-chunky'
              : 'flex flex-1 flex-col lg:min-h-0 lg:border-r-2 lg:border-border-chunky'
          }
        >
          <FilterDock
            when={when}
            area={area}
            category={category}
            count={filteredEvents.length}
            onWhenChange={(w) => updateParam('when', w)}
            onAreaChange={(a) => updateParam('area', a)}
            onCategoryChange={(c) => updateParam('cat', c)}
          />

          <main className="flex-1 px-4 py-4 pb-28 lg:overflow-y-auto lg:pb-8 tactile-scroller flex flex-col gap-3.5">
            {error ? (
              <TactileCard padding="md" className="border-danger bg-danger-pale">
                <p className="font-allo-round text-sm font-extrabold text-danger-deep">
                  {error}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => window.location.reload()}
                >
                  Reload events
                </Button>
              </TactileCard>
            ) : loading ? (
              <>
                <EventListCardSkeleton />
                <EventListCardSkeleton />
                <EventListCardSkeleton />
              </>
            ) : filteredEvents.length === 0 ? (
              <TactileCard
                padding="lg"
                className="flex flex-col items-center gap-3 text-center"
              >
                <span className="inline-flex size-12 items-center justify-center rounded-2xl border-2 border-gold-deep border-b-4 bg-gold text-ink-deep">
                  <Compass size={26} weight="duotone" aria-hidden="true" />
                </span>
                <div className="flex flex-col gap-1">
                  <h2 className="font-allo-round text-lg font-extrabold text-ink">
                    No matching events in Metro Davao
                  </h2>
                  <p className="text-sm text-ink-secondary">
                    Clear your filters or switch to All to see upcoming and
                    recurring events.
                  </p>
                </div>
                <Button variant="primary" size="md" onClick={clearFilters}>
                  Show all events
                </Button>
              </TactileCard>
            ) : (
              <>
                {visibleEvents.map((event) => (
                  <EventListCard
                    key={event.id}
                    event={event}
                    selected={
                      isDesktop &&
                      (selectedEventId === event.id ||
                        hoveredEventId === event.id)
                    }
                    onMouseEnter={
                      isDesktop ? () => setHoveredEventId(event.id) : undefined
                    }
                    onMouseLeave={
                      isDesktop
                        ? () =>
                            setHoveredEventId((curr) =>
                              curr === event.id ? null : curr,
                            )
                        : undefined
                    }
                  />
                ))}
                {remainingCount > 0 ? (
                  <Button
                    variant="secondary"
                    size="md"
                    fullWidth
                    onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  >
                    Show more ({remainingCount} left)
                  </Button>
                ) : null}
              </>
            )}
          </main>
        </div>

        {/* Right pane (MapLibre Map — lazy-loaded on mobile when view === 'map', always rendered on lg:) */}
        <section
          aria-label="Metro Davao Map"
          className={
            view === 'map'
              ? 'relative flex h-[calc(100dvh-72px)] flex-col lg:h-full lg:min-h-0'
              : 'hidden lg:flex lg:h-full lg:min-h-0 lg:flex-col'
          }
        >
          {/* Compact mobile-only filter bar on top of Map View */}
          {view === 'map' ? (
            <div className="shrink-0 border-b-2 border-border-chunky bg-canvas px-3 py-2 lg:hidden">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar scroll-fade-x pb-0.5">
                {WHEN_FILTERS.map((item) => {
                  const active = when === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => updateParam('when', item.value)}
                      className={
                        active
                          ? 'shrink-0 min-h-9 cursor-pointer rounded-full border-2 border-brand-deep bg-brand px-3.5 font-allo-round text-xs font-extrabold text-ink-deep shadow-[0_3px_0_var(--color-brand-deep)] active:translate-y-[2px] active:shadow-[0_1px_0_var(--color-brand-deep)]'
                          : 'shrink-0 min-h-9 cursor-pointer rounded-full border-2 border-border-chunky bg-canvas px-3.5 font-allo-round text-xs font-extrabold text-ink shadow-[0_3px_0_var(--color-border-chunky)] active:translate-y-[2px] active:shadow-[0_1px_0_var(--color-border-chunky)]'
                      }
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="relative flex-1 min-h-0">
            {isDesktop || view === 'map' ? (
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center bg-subtle font-allo-round text-sm font-extrabold text-ink-secondary">
                    Loading Metro Davao map…
                  </div>
                }
              >
                <DavaoMapView
                  events={filteredEvents}
                  selectedEventId={selectedEventId}
                  hoveredEventId={hoveredEventId}
                  onSelectEvent={(ev) => setSelectedEventId(ev ? ev.id : null)}
                  onHoverEvent={isDesktop ? setHoveredEventId : undefined}
                  onSwitchToList={() => handleViewChange('list')}
                  isDesktopSplit={isDesktop}
                />
              </Suspense>
            ) : null}
          </div>
        </section>
      </div>

      {/* Mobile floating Deep Ink LIST | MAP switch */}
      <div className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-1/2 z-30 -translate-x-1/2 lg:hidden">
        <ViewSwitch view={view} onChange={handleViewChange} />
      </div>
    </div>
  );
}
