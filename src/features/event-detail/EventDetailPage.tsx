import type { CSSProperties } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  ArrowLeft,
  ArrowSquareOut,
  CalendarBlank,
  MagnifyingGlassPlus,
  MapPin,
  NavigationArrow,
  ShareNetwork,
  Ticket,
  X,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import {
  BrandMascot,
  Button,
  CategoryChip,
  EventPoster,
  SiteFooter,
  StickerBadge,
  TactileCard,
  buttonVariants,
} from '@/components/ui';
import { fetchEventBySlug, getCachedEventBySlug } from '@/lib/events-api';
import {
  EVENT_AREA_LABELS,
  buildGoogleMapsDirectionsHref,
  type EventRecord,
} from '@/lib/events-schema';
import {
  formatEventSchedule,
  getEventExpiryInfo,
  isEventOngoingNow,
  isFreeEntry,
} from '@/lib/manila-time';
import { buildEventJsonLd, usePageMeta } from '@/lib/seo';

function splitDescriptionParagraphs(text: string): string[] {
  const blocks = text
    .split(/\n+/)
    .map((b) => b.trim())
    .filter(Boolean);
  if (blocks.length > 1) return blocks;
  const single = blocks[0];
  if (!single || single.length < 120) return blocks;
  const sentences = single.split(
    /(?<=[.!?])(?<!\b(?:Brgy|St|Rd|Ave|Inc|Dr|Mr|Ms|No)\.)\s+(?=[A-Z₱"'])/,
  );
  return sentences.map((s) => s.trim()).filter(Boolean);
}

export function EventDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [event, setEvent] = useState<EventRecord | null>(() =>
    slug ? getCachedEventBySlug(slug) : null,
  );
  const [loading, setLoading] = useState(
    () => !(slug && getCachedEventBySlug(slug)),
  );
  const [error, setError] = useState<string | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const zoomDialogRef = useRef<HTMLDialogElement | null>(null);

  usePageMeta({
    title: event ? `${event.title} | LaagDVO` : 'Event Details | LaagDVO',
    description: event
      ? `${event.title} at ${event.venue_name}, ${EVENT_AREA_LABELS[event.area]} (${formatEventSchedule(event)}). ${event.description}`.slice(
          0,
          160,
        )
      : 'Event schedule, venue map pin, and original post link on LaagDVO.',
    image: event?.poster_url ?? undefined,
    ogType: event ? 'article' : 'website',
    jsonLd:
      event && typeof window !== 'undefined'
        ? buildEventJsonLd(
            event,
            `${window.location.origin}/events/${event.slug}`,
          )
        : null,
  });

  useEffect(() => {
    if (!slug) return;
    const cached = getCachedEventBySlug(slug);
    if (cached) {
      setEvent(cached);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchEventBySlug(slug)
      .then((found) => {
        if (!cancelled) setEvent(found);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Could not load event.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  // Native <dialog closedby="any"> modal + Safari light-dismiss fallback (modern-web-guidance)
  useEffect(() => {
    const dialog = zoomDialogRef.current;
    if (!dialog) return;

    if (zoomOpen && !dialog.open) {
      dialog.showModal();
    } else if (!zoomOpen && dialog.open) {
      dialog.close();
    }
  }, [zoomOpen]);

  useEffect(() => {
    const dialog = zoomDialogRef.current;
    if (!dialog) return;

    const onClose = () => setZoomOpen(false);
    dialog.addEventListener('close', onClose);

    // Fallback for browsers without HTMLDialogElement.closedBy (e.g. Safari)
    const supportsClosedBy = 'closedBy' in HTMLDialogElement.prototype;
    const onBackdropClick = (e: MouseEvent) => {
      if (supportsClosedBy || e.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= e.clientY &&
        e.clientY <= rect.top + rect.height &&
        rect.left <= e.clientX &&
        e.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    };
    dialog.addEventListener('click', onBackdropClick);

    return () => {
      dialog.removeEventListener('close', onClose);
      dialog.removeEventListener('click', onBackdropClick);
    };
  }, [event]);

  const handleShare = async () => {
    if (!event) return;
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${event.title} | LaagDVO`,
          text: `${event.title} at ${event.venue_name} (${formatEventSchedule(event)})`,
          url,
        });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.success('Event link copied!');
    } catch {
      toast.error('Could not share link');
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-canvas lg:bg-subtle">
      {/* Contextual Header matching Stitch EventDetail */}
      <header className="sticky top-0 z-20 border-b-2 border-border-chunky bg-canvas px-4 pb-3 pt-[max(0.75rem,var(--safe-top))] lg:px-6">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3 lg:max-w-5xl">
          <Link
            to="/"
            aria-label="Back to events"
            className={buttonVariants({ variant: 'secondary', size: 'icon' })}
          >
            <ArrowLeft size={20} weight="bold" aria-hidden="true" />
          </Link>

          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf"
          >
            <BrandMascot size="sm" />
            <span className="font-allo-round text-base font-black text-ink">
              LaagDVO
            </span>
          </Link>

          <Button
            variant="secondary"
            size="icon"
            aria-label="Share event"
            onClick={handleShare}
            disabled={!event}
          >
            <ShareNetwork size={20} weight="bold" aria-hidden="true" />
          </Button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 py-5 pb-12 lg:max-w-5xl lg:px-6 lg:py-8">
        {loading ? (
          <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(340px,420px)_1fr] lg:items-start lg:gap-8">
            <div className="aspect-square w-full animate-pulse rounded-[20px] bg-muted-surface" />
            <div className="flex flex-col gap-4">
              <div className="h-6 w-28 animate-pulse rounded-full bg-muted-surface" />
              <div className="h-8 w-4/5 animate-pulse rounded-xl bg-muted-surface" />
              <div className="h-44 w-full animate-pulse rounded-[20px] bg-canvas" />
            </div>
          </div>
        ) : error || !event ? (
          <TactileCard padding="lg" className="mx-auto flex max-w-md flex-col items-center gap-3 text-center">
            <h1 className="font-allo-round text-xl font-extrabold text-ink">
              {error ? 'Could not load this event' : 'Event not found'}
            </h1>
            <p className="text-sm text-ink-secondary">
              {error ?? 'It may have ended or been removed.'}
            </p>
            <Link to="/">
              <Button variant="primary">Back to Davao events</Button>
            </Link>
          </TactileCard>
        ) : (
          <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(340px,420px)_1fr] lg:items-start lg:gap-8">
            {/* Lead: Uncropped Square/Contain Poster Frame (sticky on desktop) */}
            <div
              className="choreo-item relative lg:sticky lg:top-24"
              style={
                {
                  '--choreo-delay': '0ms',
                  '--choreo-dur': '240ms',
                  '--choreo-y': '8px',
                } as CSSProperties
              }
            >
              <div
                className={`aspect-square w-full overflow-hidden rounded-[20px] border-2 border-border-chunky shadow-[0_4px_0_var(--color-border-chunky)] ${
                  event.poster_url ? 'bg-ink-deep' : 'bg-subtle'
                }`}
              >
                <EventPoster
                  posterUrl={event.poster_url}
                  title={event.title}
                  category={event.category}
                  iconSize={72}
                  className={event.poster_url ? 'object-contain' : undefined}
                />
              </div>

              {isFreeEntry(event.entry_fee) ? (
                <StickerBadge
                  variant="gold"
                  tilt="left"
                  className="absolute -top-2.5 left-3 px-3 py-1 text-sm"
                >
                  FREE!
                </StickerBadge>
              ) : null}

              {(() => {
                const expiry = getEventExpiryInfo(event);
                if (event.is_recurring) {
                  return (
                    <StickerBadge
                      variant="brand"
                      tilt="right"
                      className="absolute -top-2.5 right-3 px-3 py-1 text-sm"
                    >
                      RECURRING
                    </StickerBadge>
                  );
                }
                if (expiry?.urgent) {
                  return (
                    <StickerBadge
                      variant="danger"
                      tilt="right"
                      className="absolute -top-2.5 right-3 px-3 py-1 text-sm"
                    >
                      {expiry.label}
                    </StickerBadge>
                  );
                }
                if (expiry?.label || isEventOngoingNow(event)) {
                  return (
                    <StickerBadge
                      variant="brand"
                      tilt="right"
                      className="absolute -top-2.5 right-3 px-3 py-1 text-sm"
                    >
                      {expiry?.label || 'ONGOING'}
                    </StickerBadge>
                  );
                }
                return null;
              })()}

              <button
                type="button"
                onClick={() => setZoomOpen(true)}
                aria-label="Zoom event poster"
                className="absolute bottom-3 right-3 inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border-2 border-border-chunky bg-canvas px-3 py-1 font-allo-round text-xs font-extrabold text-ink shadow-[0_3px_0_var(--color-border-chunky)] transition-[transform,box-shadow] duration-120 ease-[var(--ease-tactile)] active:translate-y-[2px] active:shadow-[0_1px_0_var(--color-border-chunky)] motion-reduce:transition-none motion-reduce:active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf"
              >
                <MagnifyingGlassPlus size={16} weight="bold" aria-hidden="true" />
                <span>Zoom</span>
              </button>
            </div>

            {/* Right Column on Desktop: Title, Description, Schedule Card, and CTAs */}
            <div className="flex min-w-0 flex-col gap-5">
              {/* Support 1: Category, Title & Description */}
              <section
                className="choreo-item flex flex-col gap-2"
                style={
                  {
                    '--choreo-delay': '45ms',
                    '--choreo-dur': '220ms',
                    '--choreo-y': '6px',
                  } as CSSProperties
                }
              >
                <div className="flex flex-wrap items-center gap-2">
                  <CategoryChip category={event.category} />
                </div>

                <h1 className="font-allo-round text-2xl font-black leading-tight text-ink text-balance lg:text-3xl">
                  {event.title}
                </h1>
              </section>

              {/* Support 2: Structured Medallion Info Card + CTAs (settles together) */}
              <div
                className="choreo-item flex flex-col gap-5"
                style={
                  {
                    '--choreo-delay': '80ms',
                    '--choreo-dur': '200ms',
                    '--choreo-y': '4px',
                  } as CSSProperties
                }
              >
                <TactileCard padding="lg" className="flex flex-col gap-4">
                  <div className="flex items-start gap-3.5">
                    <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-2xl border-2 border-brand-deep border-b-4 bg-brand text-ink-deep">
                      <CalendarBlank size={22} weight="duotone" aria-hidden="true" />
                    </span>
                    <div className="flex min-w-0 flex-col">
                      <span className="font-allo-round text-xs font-extrabold uppercase tracking-wide text-ink-secondary">
                        Schedule
                      </span>
                      <span className="font-allo-friendly text-base font-bold text-ink tabular-nums">
                        {formatEventSchedule(event)}
                      </span>
                      {(() => {
                        const expiry = getEventExpiryInfo(event);
                        return expiry ? (
                          <span className="font-allo-friendly text-xs text-ink-muted tabular-nums">
                            {expiry.untilText}
                          </span>
                        ) : null;
                      })()}
                    </div>
                  </div>

                  <div className="h-0.5 w-full bg-subtle" />

                  <div className="flex items-start gap-3.5">
                    <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-2xl border-2 border-gulf-deep border-b-4 bg-gulf text-white">
                      <MapPin size={22} weight="duotone" aria-hidden="true" />
                    </span>
                    <div className="flex min-w-0 flex-col">
                      <span className="font-allo-round text-xs font-extrabold uppercase tracking-wide text-ink-secondary">
                        Venue &amp; Area
                      </span>
                      <span className="font-allo-friendly text-base font-bold text-ink">
                        {event.venue_name}
                      </span>
                      <span className="font-allo-friendly text-sm text-ink-secondary">
                        {EVENT_AREA_LABELS[event.area]}, Davao City
                      </span>
                    </div>
                  </div>

                  <div className="h-0.5 w-full bg-subtle" />

                  <div className="flex items-start gap-3.5">
                    <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-2xl border-2 border-gold-deep border-b-4 bg-gold text-ink-deep">
                      <Ticket size={22} weight="duotone" aria-hidden="true" />
                    </span>
                    <div className="flex min-w-0 flex-col">
                      <span className="font-allo-round text-xs font-extrabold uppercase tracking-wide text-ink-secondary">
                        Entrance
                      </span>
                      <span className="font-allo-friendly text-base font-bold text-ink tabular-nums">
                        {isFreeEntry(event.entry_fee)
                          ? 'Free Entrance'
                          : event.entry_fee}
                      </span>
                    </div>
                  </div>
                </TactileCard>

                {/* Primary & Secondary Action CTAs */}
                <div className="flex flex-col gap-3 sm:grid sm:grid-cols-2">
                  <a
                    href={buildGoogleMapsDirectionsHref(event)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonVariants({
                      variant: 'primary',
                      size: 'lg',
                      fullWidth: true,
                    })}
                  >
                    <NavigationArrow size={20} weight="bold" aria-hidden="true" />
                    <span>Get Directions</span>
                  </a>

                  <a
                    href={event.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonVariants({
                      variant: 'secondary',
                      size: 'lg',
                      fullWidth: true,
                    })}
                  >
                    <ArrowSquareOut size={20} weight="bold" aria-hidden="true" />
                    <span>View Source Post</span>
                  </a>
                </div>

                {event.description ? (
                  <TactileCard padding="lg" className="flex flex-col gap-2.5">
                    <h2 className="font-allo-round text-xs font-extrabold uppercase tracking-wide text-ink-secondary">
                      About
                    </h2>
                    <div className="flex max-w-[65ch] flex-col gap-2.5">
                      {splitDescriptionParagraphs(event.description).map(
                        (paragraph, idx) => (
                          <p
                            key={idx}
                            className="whitespace-pre-line font-allo-friendly text-[15px] leading-relaxed text-ink-secondary text-pretty"
                          >
                            {paragraph}
                          </p>
                        ),
                      )}
                    </div>
                  </TactileCard>
                ) : null}
              </div>
            </div>
          </div>
        )}

        <SiteFooter className="pt-6" />
      </main>

      {/* Native Top-Layer Poster Zoom Dialog with light-dismiss (closedby="any") */}
      {event ? (
        <dialog
          ref={zoomDialogRef}
          {...({ closedby: 'any' } as Record<string, string>)}
          aria-label={`${event.title} poster full screen`}
          className="poster-dialog m-auto w-[min(92vw,42rem)] max-h-[85dvh] overflow-visible rounded-[20px] border-2 border-white bg-transparent p-0 shadow-2xl"
        >
          <div className="relative overflow-hidden rounded-[20px] bg-canvas">
            <button
              type="button"
              onClick={() => zoomDialogRef.current?.close()}
              aria-label="Close zoom preview"
              className="absolute right-3 top-3 z-10 inline-flex size-11 cursor-pointer items-center justify-center rounded-2xl border-2 border-ink-deep border-b-4 bg-canvas text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf"
            >
              <X size={20} weight="bold" aria-hidden="true" />
            </button>
            <div className="flex max-h-[82dvh] w-full items-center justify-center bg-ink-deep">
              <EventPoster
                posterUrl={event.poster_url}
                title={event.title}
                category={event.category}
                iconSize={96}
                className="max-h-[82dvh] object-contain"
              />
            </div>
          </div>
        </dialog>
      ) : null}
    </div>
  );
}
