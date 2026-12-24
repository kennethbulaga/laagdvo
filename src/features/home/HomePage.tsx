import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  ArrowUpRight,
  Clock,
  Compass,
  Plus,
  SpeakerHigh,
  SpeakerSlash,
} from '@phosphor-icons/react';
import { BrandMascot, Button, TactileCard, buttonVariants } from '@/components/ui';
import { fetchPublishedEvents } from '@/lib/events-api';
import {
  EVENT_AREA_LABELS,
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
import { usePageMeta } from '@/lib/seo';
import {
  playOpen,
  playTap,
  toggleSoundMuted,
  useSoundMuted,
} from '@/lib/sounds';
import { EventListCard, EventListCardSkeleton } from './EventListCard';
import { FilterDock } from './FilterDock';
import { ViewSwitch, type HomeViewMode } from './ViewSwitch';

const DavaoMapView = lazy(() => import('./DavaoMapView'));

const VALID_WHEN = new Set<string>(WHEN_FILTERS.map((w) => w.value));
const PAGE_SIZE = 12;

const DAVAO_DATE_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Manila',
  weekday: 'short',
  month: 'short',
  day: 'numeric',
});
const DAVAO_TIME_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Manila',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

function formatDavaoNow(now: Date): string {
  return `${DAVAO_DATE_FMT.format(now)} · ${DAVAO_TIME_FMT.format(now)} PHT`;
}

function DavaoClockPill() {
  const [label, setLabel] = useState(() => formatDavaoNow(new Date()));

  useEffect(() => {
    const id = window.setInterval(() => {
      setLabel(formatDavaoNow(new Date()));
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div
      aria-label={`Current Davao time: ${label}`}
      className="hidden md:inline-flex items-center gap-1.5 rounded-full border-2 border-border-chunky bg-subtle px-3 py-1.5 font-allo-round text-xs font-extrabold text-ink-secondary tabular-nums whitespace-nowrap"
    >
      <Clock
        size={14}
        weight="bold"
        className="shrink-0 text-brand-deep"
        aria-hidden="true"
      />
      <span>{label}</span>
    </div>
  );
}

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
  usePageMeta({
    title: 'LaagDVO | Davao Events',
    description:
      'Find weekend markets, food fairs, gigs, runs, and recurring events in Davao City and Samal on a list or map, without creating an account.',
  });
  const [searchParams, setSearchParams] = useSearchParams();
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [hoveredEventId, setHoveredEventId] = useState<number | null>(null);
  const soundMuted = useSoundMuted();
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const listRef = useRef<HTMLElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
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
  }, [when, area, category, searchQuery]);

  // Keyboard shortcuts: '/' focuses search, 'Escape' clears selected map pin or search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if (e.key === '/' && !inField && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        if (document.activeElement === searchInputRef.current) {
          if (searchQuery) {
            setSearchQuery('');
          } else {
            searchInputRef.current?.blur();
          }
        } else if (selectedEventId !== null) {
          setSelectedEventId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchQuery, selectedEventId]);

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
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (area !== 'all' && ev.area !== area) return false;
      if (category !== 'all' && ev.category !== category) return false;
      if (!matchesWhenFilter(ev, when, nowMs)) return false;
      if (q) {
        const haystack =
          `${ev.title} ${ev.venue_name} ${EVENT_AREA_LABELS[ev.area]} ${ev.description}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [events, area, category, when, searchQuery]);

  // Desktop map pin -> scroll matching list card into view
  useEffect(() => {
    if (!isDesktop || selectedEventId === null) return;
    const idx = filteredEvents.findIndex((e) => e.id === selectedEventId);
    if (idx === -1) return;
    if (idx >= visibleCount) {
      setVisibleCount(idx + 1);
      return;
    }
    const cardEl = listRef.current?.querySelector<HTMLElement>(
      `[data-event-id="${selectedEventId}"]`,
    );
    cardEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [isDesktop, selectedEventId, filteredEvents, visibleCount]);

  const hasActiveFilters =
    when !== 'all' ||
    area !== 'all' ||
    category !== 'all' ||
    searchQuery.trim() !== '';

  const handleViewChange = (nextView: HomeViewMode) => {
    if (nextView !== view) playTap();
    // Open mobile Map with no pin preselected so the Vaul sheet only opens on explicit tap
    setSelectedEventId(null);
    setHoveredEventId(null);
    updateParam('view', nextView);
  };

  const clearFilters = () => {
    playTap();
    setSearchQuery('');
    setSelectedEventId(null);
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
      {/* Crisp white header with Mt. Apo Green logo tile & primary + Submit CTA */}
      <header className="sticky top-0 z-30 shrink-0 border-b-2 border-border-chunky bg-canvas px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] lg:px-5">
        <div className="flex w-full items-center justify-between gap-3">
          <Link
            to="/"
            className="flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf"
          >
            <BrandMascot size="md" />
            <div className="flex flex-col gap-0.5">
              <span className="font-allo-round text-xl font-black leading-none tracking-tight text-ink">
                LaagDVO
              </span>
              <span className="font-allo-friendly text-xs font-semibold leading-none text-ink-secondary">
                Davao &amp; Samal
              </span>
            </div>
          </Link>

          <DavaoClockPill />

          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={soundMuted ? 'Unmute UI sounds' : 'Mute UI sounds'}
              aria-pressed={soundMuted}
              title={soundMuted ? 'Sounds off' : 'Sounds on'}
              onClick={() => {
                const nowMuted = toggleSoundMuted();
                if (!nowMuted) playTap();
              }}
              className="inline-flex size-10 cursor-pointer items-center justify-center rounded-xl border-2 border-border-chunky bg-canvas text-ink-secondary shadow-[0_3px_0_var(--color-border-chunky)] transition-[transform,box-shadow,color] duration-120 ease-[var(--ease-tactile)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-ink active:translate-y-[2px] active:shadow-[0_1px_0_var(--color-border-chunky)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf"
            >
              {soundMuted ? (
                <SpeakerSlash size={18} weight="bold" aria-hidden="true" />
              ) : (
                <SpeakerHigh size={18} weight="bold" aria-hidden="true" />
              )}
            </button>

            <Link
              to="/submit"
              className={buttonVariants({ variant: 'primary', size: 'sm' })}
            >
              <Plus size={18} weight="bold" aria-hidden="true" />
              <span>Submit</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main responsive container: Mobile single-pane, Desktop full-bleed edge-to-edge split */}
      <div className="flex w-full flex-1 flex-col lg:min-h-0 lg:grid lg:grid-cols-[464px_1fr]">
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
            searchQuery={searchQuery}
            count={filteredEvents.length}
            totalCount={events.length}
            hasActiveFilters={hasActiveFilters}
            searchInputRef={searchInputRef}
            onWhenChange={(w) => updateParam('when', w)}
            onAreaChange={(a) => updateParam('area', a)}
            onCategoryChange={(c) => updateParam('cat', c)}
            onSearchChange={setSearchQuery}
            onResetFilters={clearFilters}
          />

          <main
            ref={listRef}
            className="flex-1 bg-subtle px-4 py-4 pb-28 lg:overflow-y-auto lg:pb-8 tactile-scroller flex flex-col gap-3.5"
          >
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
                    No matching events in Davao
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

            <footer className="mt-auto pt-3 pb-1 text-center font-allo-friendly text-xs text-ink-muted">
              Developed by{' '}
              <a
                href="https://kennethbulaga.co/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 font-semibold text-ink-secondary underline decoration-border-hover underline-offset-2 transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf rounded-sm"
              >
                <span>Kenneth Bulaga</span>
                <ArrowUpRight size={12} weight="bold" aria-hidden="true" />
              </a>
            </footer>
          </main>
        </div>

        {/* Right pane (MapLibre Map — lazy-loaded on mobile when view === 'map', always rendered on lg:) */}
        <section
          aria-label="Davao Map"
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
                      onClick={() => {
                        playTap();
                        updateParam('when', item.value);
                      }}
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
                    Loading Davao map…
                  </div>
                }
              >
                <DavaoMapView
                  events={filteredEvents}
                  selectedEventId={selectedEventId}
                  hoveredEventId={hoveredEventId}
                  onSelectEvent={(ev) => {
                    if (ev) playOpen();
                    setSelectedEventId(ev ? ev.id : null);
                  }}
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
