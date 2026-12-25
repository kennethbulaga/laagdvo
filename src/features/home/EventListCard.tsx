import { memo } from 'react';
import { Link } from 'react-router';
import {
  CategoryChip,
  EventPoster,
  StickerBadge,
  TactileCard,
} from '@/components/ui';
import { EVENT_AREA_LABELS, type EventRecord } from '@/lib/events-schema';
import {
  formatEventSchedule,
  getEventExpiryInfo,
  isEventOngoingNow,
  isFreeEntry,
} from '@/lib/manila-time';
import { cn } from '@/lib/utils';

export interface EventListCardProps {
  event: EventRecord;
  selected?: boolean;
  onHoverEvent?: (eventId: number | null) => void;
}

export const EventListCard = memo(function EventListCard({
  event,
  selected = false,
  onHoverEvent,
}: EventListCardProps) {
  const free = isFreeEntry(event.entry_fee);
  const ongoing = isEventOngoingNow(event);
  const expiry = getEventExpiryInfo(event);

  return (
    <Link
      to={`/events/${event.slug}`}
      data-event-id={event.id}
      onMouseEnter={onHoverEvent ? () => onHoverEvent(event.id) : undefined}
      onMouseLeave={onHoverEvent ? () => onHoverEvent(null) : undefined}
      className="block rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf focus-visible:ring-offset-2"
    >
      <TactileCard
        interactive
        className={cn(
          'flex items-start gap-3.5 p-3.5 overflow-visible',
          selected && 'border-brand-deep shadow-[0_4px_0_var(--color-brand-deep)]',
        )}
      >
        <div className="relative shrink-0">
          <div className="size-24 overflow-hidden rounded-2xl border-2 border-border-chunky bg-subtle">
            <EventPoster
              posterUrl={event.poster_url}
              title={event.title}
              category={event.category}
              iconSize={34}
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
          <div className="flex flex-wrap items-center gap-1.5">
            <CategoryChip category={event.category} />
            {event.is_recurring ? (
              <span className="inline-flex items-center rounded-full border-2 border-gold-deep bg-gold-pale px-2 py-0.5 font-allo-stamp text-[11px] font-black uppercase text-ink-deep">
                Recurring
              </span>
            ) : expiry?.urgent ? (
              <span className="inline-flex items-center rounded-full border-2 border-danger bg-danger-pale px-2 py-0.5 font-allo-stamp text-[11px] font-black uppercase text-danger-deep">
                {expiry.label}
              </span>
            ) : expiry?.label || ongoing ? (
              <span className="inline-flex items-center rounded-full border-2 border-brand-deep bg-brand-pale px-2 py-0.5 font-allo-stamp text-[11px] font-black uppercase text-ink-deep">
                {expiry?.label || 'Ongoing'}
              </span>
            ) : null}
          </div>

          <h2 className="font-allo-round text-[17px] font-extrabold leading-tight text-ink line-clamp-2 text-balance">
            {event.title}
          </h2>

          <p className="font-allo-friendly text-sm font-semibold text-ink-secondary tabular-nums truncate">
            {formatEventSchedule(event)}
          </p>

          <p className="font-allo-friendly text-xs text-ink-muted truncate">
            {event.venue_name} · {EVENT_AREA_LABELS[event.area]}
          </p>
        </div>
      </TactileCard>
    </Link>
  );
});

export function EventListCardSkeleton() {
  return (
    <TactileCard className="flex items-start gap-3.5 p-3.5">
      <div className="size-24 shrink-0 animate-pulse rounded-2xl bg-muted-surface" />
      <div className="flex min-w-0 flex-1 flex-col gap-2 py-1">
        <div className="h-5 w-24 animate-pulse rounded-full bg-muted-surface" />
        <div className="h-5 w-4/5 animate-pulse rounded-lg bg-muted-surface" />
        <div className="h-4 w-3/5 animate-pulse rounded-lg bg-subtle" />
        <div className="h-3.5 w-2/3 animate-pulse rounded-lg bg-subtle" />
      </div>
    </TactileCard>
  );
}
