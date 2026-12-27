import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight,
  Crosshair,
  MapPin,
  NavigationArrow,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import {
  GeolocateControl,
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { toast } from 'sonner';
import { Drawer } from 'vaul';
import {
  Button,
  CategoryChip,
  EventPoster,
  StickerBadge,
  buttonVariants,
} from '@/components/ui';
import {
  EVENT_AREA_LABELS,
  DAVAO_BOUNDS,
  buildGoogleMapsDirectionsHref,
  type EventCategory,
  type EventRecord,
} from '@/lib/events-schema';
import {
  formatEventSchedule,
  getPinPriorityTier,
  isFreeEntry,
  type PinPriorityTier,
} from '@/lib/manila-time';

setWorkerUrl(workerUrl);

const OPENFREEMAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

const PIN_STYLE: Record<
  EventCategory,
  { bg: string; border: string; fg: string; glyph: string }
> = {
  market: {
    bg: '#ff9600',
    border: '#cc7a00',
    fg: '#ffffff',
    glyph: 'M4 10h16l-1.5-5H5.5L4 10Zm1 0v9h14v-9M9 19v-5h6v5',
  },
  food: {
    bg: '#ff4b4b',
    border: '#cc3b3b',
    fg: '#ffffff',
    glyph: 'M8 4v7m-2-7v4a2 2 0 0 0 4 0V4m-2 7v9m8-16v16m0-16c2 2 2 6 0 8',
  },
  music: {
    bg: '#d946ef',
    border: '#a21caf',
    fg: '#ffffff',
    glyph: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm10-2a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  },
  sports: {
    bg: '#1cb0f6',
    border: '#1287bf',
    fg: '#ffffff',
    glyph: 'M14 5a2 2 0 1 0 0 .01M6 19l4-5 3 2 2 4m-5-6 2-4 4 2 3-2',
  },
  festival: {
    bg: '#ffc800',
    border: '#d9a700',
    fg: '#141414',
    glyph: 'M4 20 10 8l6 6-12 6Zm10-12 2-3m3 5 2-1m-4 5 3 1',
  },
  community: {
    bg: '#22c55e',
    border: '#16a34a',
    fg: '#141414',
    glyph: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7 1a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM4 19a5 5 0 0 1 10 0m1.5 0a4 4 0 0 1 5.5-3.5',
  },
};

function hasWebGL2Support(): boolean {
  if (typeof window === 'undefined' || !('WebGL2RenderingContext' in window)) {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}

function createPinElement(event: EventRecord): {
  root: HTMLButtonElement;
  label: HTMLSpanElement;
  circle: HTMLSpanElement;
  shadow: HTMLSpanElement;
} {
  const style = PIN_STYLE[event.category];
  const root = document.createElement('button');
  root.type = 'button';
  root.setAttribute('aria-label', `${event.title} at ${event.venue_name}`);
  root.className =
    'group relative flex flex-col items-center cursor-pointer focus-visible:outline-none';

  const label = document.createElement('span');
  label.textContent = event.title;
  label.className =
    'pin-label-enter mb-1.5 hidden max-w-[270px] truncate rounded-full border-2 border-[#2b2b2b] bg-white px-3 py-0.5 text-xs font-extrabold text-[#2b2b2b] shadow-[0_3px_0_#2b2b2b]';
  root.appendChild(label);

  const circle = document.createElement('span');
  circle.style.width = '42px';
  circle.style.height = '42px';
  circle.style.backgroundColor = style.bg;
  circle.style.borderColor = style.border;
  circle.style.color = style.fg;
  circle.className =
    'relative z-10 flex items-center justify-center rounded-full border-2 border-b-[5px] transition-[transform,box-shadow] duration-120 ease-[var(--ease-tactile)]';
  circle.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${style.glyph}"/></svg>`;
  root.appendChild(circle);

  // Cartographic ground contact shadow (maplibre-cartography) anchors pin to exact coordinate
  const shadow = document.createElement('span');
  shadow.setAttribute('aria-hidden', 'true');
  shadow.style.width = '22px';
  shadow.style.height = '7px';
  shadow.style.marginTop = '-2px';
  shadow.style.borderRadius = '9999px';
  shadow.style.background =
    'radial-gradient(closest-side, rgb(20 20 20 / 0.38), transparent)';
  root.appendChild(shadow);

  return { root, label, circle, shadow };
}

const TIER_RANK: Record<PinPriorityTier, number> = {
  recurring: 0,
  upcoming: 1,
  active: 2,
};

function applyPinVisualState(
  parts: {
    root: HTMLButtonElement;
    label: HTMLSpanElement;
    circle: HTMLSpanElement;
    shadow: HTMLSpanElement;
  },
  isSelected: boolean,
  isHovered: boolean,
  tier: PinPriorityTier,
): void {
  const active = isSelected || isHovered;
  const baseZ = tier === 'active' ? '25' : tier === 'upcoming' ? '15' : '10';
  const baseScale =
    tier === 'active'
      ? 'scale(1)'
      : tier === 'upcoming'
        ? 'scale(0.9)'
        : 'scale(0.88)';
  const baseOpacity =
    tier === 'active' ? '1' : tier === 'upcoming' ? '0.84' : '0.9';

  parts.root.setAttribute('aria-pressed', String(isSelected));
  parts.root.style.zIndex = isSelected ? '45' : isHovered ? '35' : baseZ;
  parts.root.style.opacity = active ? '1' : baseOpacity;
  parts.label.style.display = active ? 'inline-block' : 'none';
  parts.circle.style.transform = isSelected
    ? 'scale(1.22)'
    : isHovered
      ? 'scale(1.12)'
      : baseScale;
  parts.circle.style.boxShadow = isSelected
    ? '0 0 0 4px #ffffff, 0 0 0 8px #ffc800'
    : isHovered
      ? '0 0 0 3px #ffffff, 0 0 0 6px #2b2b2b'
      : '0 0 0 3px #ffffff';
  parts.shadow.style.width = active ? '28px' : tier === 'active' ? '22px' : '18px';
}

export interface DavaoMapViewProps {
  events: readonly EventRecord[];
  selectedEventId: number | null;
  hoveredEventId?: number | null;
  onSelectEvent: (event: EventRecord | null) => void;
  onHoverEvent?: (eventId: number | null) => void;
  onSwitchToList?: () => void;
  isDesktopSplit?: boolean;
}

export default function DavaoMapView({
  events,
  selectedEventId,
  hoveredEventId = null,
  onSelectEvent,
  onHoverEvent,
  onSwitchToList,
  isDesktopSplit = false,
}: DavaoMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<
    Map<
      number,
      {
        marker: Marker;
        parts: ReturnType<typeof createPinElement>;
        tier: PinPriorityTier;
      }
    >
  >(new Map());
  const onSelectRef = useRef(onSelectEvent);
  const onHoverRef = useRef(onHoverEvent);
  useEffect(() => {
    onSelectRef.current = onSelectEvent;
  }, [onSelectEvent]);
  useEffect(() => {
    onHoverRef.current = onHoverEvent;
  }, [onHoverEvent]);
  const [webglSupported] = useState<boolean>(() => hasWebGL2Support());
  const [mapError, setMapError] = useState<string | null>(null);

  const pinnedEvents = events.filter(
    (e): e is EventRecord & { lat: number; lng: number } =>
      e.lat !== null && e.lng !== null,
  );
  const selectedEvent =
    pinnedEvents.find((e) => e.id === selectedEventId) ?? null;

  useEffect(() => {
    if (!webglSupported || !containerRef.current || mapRef.current) return;

    const map = new MapLibreMap({
      container: containerRef.current,
      style: OPENFREEMAP_STYLE,
      center: [DAVAO_BOUNDS.center[0], DAVAO_BOUNDS.center[1]],
      zoom: 12.2,
      minZoom: 10,
      maxZoom: 17,
      maxBounds: [
        [DAVAO_BOUNDS.minLng, DAVAO_BOUNDS.minLat],
        [DAVAO_BOUNDS.maxLng, DAVAO_BOUNDS.maxLat],
      ],
      attributionControl: { compact: true },
    });

    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    const geolocate = new GeolocateControl({
      positionOptions: { enableHighAccuracy: true },
      fitBoundsOptions: { maxZoom: 15 },
      trackUserLocation: true,
    });
    geolocate.on('error', () => {
      toast.error(
        'Could not get your location. Check browser location permissions (requires HTTPS).',
      );
    });
    map.addControl(geolocate, 'top-right');
    map.on('click', () => {
      onSelectRef.current(null);
    });
    map.on('error', () => {
      setMapError('Map tiles could not load. Check your connection or switch to List view.');
    });

    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });
    resizeObserver.observe(containerRef.current);

    const markers = markersRef.current;
    mapRef.current = map;
    return () => {
      resizeObserver.disconnect();
      markers.forEach(({ marker }) => marker.remove());
      markers.clear();
      map.remove();
      mapRef.current = null;
    };
  }, [webglSupported]);

  const pinnedIdsKey = pinnedEvents.map((e) => e.id).join(',');

  // Reframe Davao camera cleanly when filter results change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (pinnedEvents.length === 0) {
      map.easeTo({
        center: [DAVAO_BOUNDS.center[0], DAVAO_BOUNDS.center[1]],
        zoom: 12,
        duration: 280,
      });
      return;
    }

    if (pinnedEvents.length === 1) {
      const only = pinnedEvents[0];
      if (only) {
        map.easeTo({ center: [only.lng, only.lat], zoom: 14, duration: 300 });
      }
      return;
    }

    const bounds = new LngLatBounds();
    for (const ev of pinnedEvents) {
      bounds.extend([ev.lng, ev.lat]);
    }
    map.fitBounds(bounds, {
      padding: { top: 84, right: 56, bottom: 180, left: 56 },
      maxZoom: 14.2,
      duration: 320,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinnedIdsKey]);

  // Mount/unmount markers only when filtered event set changes (avoids flicker on hover)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach(({ marker }) => marker.remove());
    markersRef.current.clear();

    // Mount in ascending priority: recurring -> far-future upcoming -> happening now / within 7 days
    const nowMs = Date.now();
    const orderedPins = [...pinnedEvents]
      .map((event) => ({ event, tier: getPinPriorityTier(event, nowMs) }))
      .sort((a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier]);

    for (const { event, tier } of orderedPins) {
      const parts = createPinElement(event);
      parts.root.addEventListener('mouseenter', () => {
        onHoverRef.current?.(event.id);
      });
      parts.root.addEventListener('mouseleave', () => {
        onHoverRef.current?.(null);
      });
      parts.root.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelectRef.current(event);
        map.easeTo({
          center: [event.lng, event.lat],
          duration: 280,
        });
      });

      const marker = new Marker({ element: parts.root, anchor: 'bottom' })
        .setLngLat([event.lng, event.lat])
        .addTo(map);
      markersRef.current.set(event.id, {
        marker,
        parts,
        tier,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinnedIdsKey]);

  // Update pin scale, halo, label, and z-index in place on hover/select without rebuilding DOM
  useEffect(() => {
    markersRef.current.forEach(({ parts, tier }, id) => {
      applyPinVisualState(
        parts,
        id === selectedEventId,
        id === hoveredEventId,
        tier,
      );
    });
  }, [selectedEventId, hoveredEventId, pinnedIdsKey]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    if (pinnedEvents.length > 1) {
      const bounds = new LngLatBounds();
      for (const ev of pinnedEvents) bounds.extend([ev.lng, ev.lat]);
      map.fitBounds(bounds, {
        padding: { top: 84, right: 56, bottom: 180, left: 56 },
        maxZoom: 14.2,
        duration: 300,
      });
      return;
    }
    map.easeTo({
      center: [DAVAO_BOUNDS.center[0], DAVAO_BOUNDS.center[1]],
      zoom: 12.2,
      duration: 300,
    });
  };

  if (!webglSupported) {
    return (
      <div className="flex h-full min-h-[380px] flex-col items-center justify-center gap-3 bg-subtle p-6 text-center">
        <span className="inline-flex size-12 items-center justify-center rounded-2xl border-2 border-gold-deep border-b-4 bg-gold text-ink-deep">
          <WarningCircle size={26} weight="duotone" aria-hidden="true" />
        </span>
        <h2 className="font-allo-round text-lg font-extrabold text-ink">
          Map requires WebGL2 on this browser
        </h2>
        <p className="max-w-xs text-sm text-ink-secondary">
          Your device or in-app browser does not support WebGL2 map rendering.
          All {events.length} Davao events are still available in List View.
        </p>
        {onSwitchToList ? (
          <Button variant="primary" size="md" onClick={onSwitchToList}>
            Back to List View
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="absolute inset-0 bg-subtle">
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="Interactive Davao events map"
      />

      {/* Solid counter pill (zero backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute left-3 top-3 z-10 flex items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-border-chunky border-b-4 bg-canvas px-3 py-1.5 font-allo-round text-xs font-extrabold text-ink tabular-nums">
          <MapPin size={15} weight="duotone" className="text-brand-deep" aria-hidden="true" />
          {pinnedEvents.length} pinned in Davao
        </span>
      </div>

      {/* Solid Recenter Davao button under top-right MapLibre zoom & geolocate controls */}
      <button
        type="button"
        onClick={handleRecenter}
        title="Recenter Davao map"
        aria-label="Recenter Davao map"
        className="absolute right-[10px] top-[116px] z-10 inline-flex size-[30px] cursor-pointer items-center justify-center rounded-lg border-2 border-border-chunky bg-canvas text-ink shadow-[0_2px_0_var(--color-border-chunky)] transition-[transform,box-shadow,background-color] duration-120 ease-[var(--ease-tactile)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-subtle active:translate-y-[1px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf"
      >
        <Crosshair size={16} weight="bold" aria-hidden="true" />
      </button>

      {mapError ? (
        <div className="absolute left-3 right-14 top-14 z-10 rounded-2xl border-2 border-danger bg-danger-pale px-3.5 py-2 text-xs font-bold text-danger-deep">
          {mapError}
        </div>
      ) : null}

      {/* Accessible text summary for screen readers (maplibre-cartography accessibility rule) */}
      <p className="sr-only" aria-live="polite">
        Showing {pinnedEvents.length} pinned events on the Davao map.
      </p>

      {/* Desktop inline selected-pin card (lifted above bottom-right MapLibre attribution) */}
      {isDesktopSplit && selectedEvent ? (
        <div className="absolute bottom-9 left-4 right-4 z-20 mx-auto max-w-md">
          <SelectedEventPreviewCard
            event={selectedEvent}
            onClose={() => onSelectEvent(null)}
          />
        </div>
      ) : null}

      {/* Mobile finger-tracked Vaul bottom drawer */}
      {!isDesktopSplit ? (
        <Drawer.Root
          open={Boolean(selectedEvent)}
          onOpenChange={(open) => {
            if (!open) onSelectEvent(null);
          }}
        >
          <Drawer.Portal>
            <Drawer.Overlay className="fixed inset-0 z-40 bg-ink-deep/30" />
            <Drawer.Content
              aria-describedby={undefined}
              className="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-lg rounded-t-[24px] border-2 border-b-0 border-border-chunky bg-canvas px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 outline-none"
            >
              <div
                className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-muted-surface"
                aria-hidden="true"
              />
              {selectedEvent ? (
                <>
                  <Drawer.Title className="sr-only">
                    {selectedEvent.title}
                  </Drawer.Title>
                  <SelectedEventPreviewCard
                    event={selectedEvent}
                    embedded
                    onClose={() => onSelectEvent(null)}
                  />
                </>
              ) : null}
            </Drawer.Content>
          </Drawer.Portal>
        </Drawer.Root>
      ) : null}
    </div>
  );
}

function SelectedEventPreviewCard({
  event,
  embedded = false,
  onClose,
}: {
  event: EventRecord;
  embedded?: boolean;
  onClose: () => void;
}) {
  const free = isFreeEntry(event.entry_fee);

  return (
    <article
      className={
        embedded
          ? 'flex flex-col gap-3.5'
          : 'flex flex-col gap-3.5 rounded-[20px] border-2 border-border-chunky border-b-[5px] bg-canvas p-4 shadow-lg'
      }
    >
      <div className="flex items-start gap-3.5">
        <div className="relative shrink-0">
          <div className="size-20 overflow-hidden rounded-2xl border-2 border-border-chunky bg-subtle">
            <EventPoster
              posterUrl={event.poster_url}
              title={event.title}
              category={event.category}
              iconSize={30}
            />
          </div>
          {free ? (
            <StickerBadge
              variant="gold"
              tilt="left"
              className="absolute -top-2 -left-2"
            >
              FREE!
            </StickerBadge>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <CategoryChip category={event.category} />
              {event.is_recurring ? (
                <span className="inline-flex items-center rounded-full border-2 border-gold-deep bg-gold-pale px-2 py-0.5 font-allo-stamp text-[11px] font-black uppercase text-ink-deep">
                  Recurring
                </span>
              ) : null}
            </div>
            <button
              type="button"
              data-vaul-no-drag
              onClick={onClose}
              aria-label="Close event preview"
              className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-border-chunky bg-subtle text-ink-secondary [@media(hover:hover)_and_(pointer:fine)]:hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf"
            >
              <X size={16} weight="bold" aria-hidden="true" />
            </button>
          </div>

          <h2 className="font-allo-round text-base font-extrabold leading-tight text-ink line-clamp-2">
            {event.title}
          </h2>
          <p className="font-allo-friendly text-xs font-semibold text-ink-secondary tabular-nums truncate">
            {formatEventSchedule(event)}
          </p>
          <p className="font-allo-friendly text-xs text-ink-muted truncate">
            {event.venue_name} · {EVENT_AREA_LABELS[event.area]}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <a
          href={buildGoogleMapsDirectionsHref(event)}
          target="_blank"
          rel="noopener noreferrer"
          data-vaul-no-drag
          aria-label={`Get directions to ${event.venue_name}`}
          className={buttonVariants({ variant: 'secondary', size: 'lg' })}
        >
          <NavigationArrow size={18} weight="bold" aria-hidden="true" />
          <span>Directions</span>
        </a>
        <Link
          to={`/events/${event.slug}`}
          data-vaul-no-drag
          className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl border-2 border-brand-deep bg-brand px-5 font-allo-round text-base font-extrabold text-ink-deep shadow-[0_4px_0_var(--color-brand-deep)] transition-[transform,box-shadow,background-color] duration-120 ease-[var(--ease-tactile)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-brand-light active:translate-y-[3px] active:shadow-[0_1px_0_var(--color-brand-deep)] motion-reduce:transition-none motion-reduce:active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf"
        >
          <span>View Details</span>
          <ArrowRight size={18} weight="bold" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
